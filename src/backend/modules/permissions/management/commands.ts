/**
 * Executes atomic sparse local permission Save commands using authority captured before any submitted write.
 * Input/resource/session/target drafts are detached before discovery, old Group rosters contribute to
 * the shared identity lock plan, and the held snapshot supplies current canonical values and comparison
 * baselines. Personal headers, per-cell changes, Group maintenance and Event association consent have
 * distinct checks. Association admission precedes local writes so proposed grants cannot authorize it;
 * DBAL writers persist admitted changes and any later rejection rolls back earlier components together.
 */

import type {EntityManager} from 'typeorm';
import type {
    PermissionAdministrationAction,
    PermissionAdministrationSave,
    PermissionAdministrationSaveResult,
    PermissionGroupMutation,
    PermissionPolicyMutation,
    PermissionCell,
    PermissionPolicyTarget,
    PermissionHistoricalDecision
} from '../../../../types/server/PermissionTypes';

import {APIError} from '../../lib/errors';
import {isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {requireFieldComparison} from '../../api/transport';
import * as admin from '../../database/services/EntityAdminService';
import * as storage from '../../database/services/PermissionStorageService';
import {getPermissionPairs} from '../catalogue/catalogue';
import {compilePermissionPolicy, PERMISSION_MAX_COMPILED_BYTES} from '../evaluation/compilation';
import {assertPermissionPairs, samePermissionPair, samePermissionPolicyTarget} from '../evaluation/resolution';
import {mergePermissionPolicy, readCurrentPermissionDecisions, writePermissionPolicy} from './policies';
import {
    capturePermissionAdministrationSession,
    capturePolicyTarget,
    permissionGroupComparison,
    permissionPolicyComparison,
    positiveMaintenanceBasis,
    qualifiesPermissionInspection,
    qualifiesPermissionMaintenance,
    requirePermissionCellAuthority,
    withPermissionAdministration,
} from './administration';
import {applyPermissionAssociation, capturePermissionAssociationChange} from '../../event/linkage';

/**
 * Select only submitted cells whose explicit effect differs from the current retained policy.
 * Match exact capability/responsibility pairs through the common feature comparator and treat absence
 * as Inherit. Return the original changed-cell objects for later authorization, without mutating inputs,
 * merging omitted values or allowing a proposed grant to contribute current authority.
 */
function changedPolicyCells(current: readonly PermissionHistoricalDecision[], changes: readonly PermissionCell[]): readonly PermissionCell[] {
    return changes.filter(change => (current.find(cell => samePermissionPair(cell, change))?.value ?? 'inherit') !== change.value);
}

/**
 * Validate, compare and apply one local policy/header mutation against the locked pre-change context.
 * Resolve the exact target, compare touched responsibility blocks (all for removal), and separately
 * qualify personal header Add/Remove. Removal authorizes every active carried decision; cell edits
 * authorize actual changed pairs before the shared final compile/write. Missing targets, stale tokens
 * or denied effects reject the surrounding transaction rather than silently dropping part of the draft.
 */
async function applyPolicyMutation(manager: EntityManager, context: Parameters<PermissionAdministrationAction<void>>[1],
    mutation: PermissionPolicyMutation): Promise<void> {

    // Resolve the submitted namespace against the already held local policy snapshot; missing headers are not empty groups.
    const {resource, session, access, authority} = context;
    const target = mutation.target;
    if (mutation.entry && target.kind !== 'personal') throw new TypeError('Only personal entries support Add/Remove');
    const selected = target.kind === 'group' ? access.groups.find(group => sameUuid(group.id, target.groupId))
        : [...access.personal, ...access.audiences].find(policy => samePermissionPolicyTarget(policy.target, target));
    if (!selected && (target.kind === 'group' || target.kind === 'personal' && mutation.entry !== 'add')) {
        throw new APIError('Permission entry not found', {}, 404);
    }

    // Compare only the touched responsibilities, while whole-header removal compares every current responsibility.
    const current = selected?.decisions ?? [];
    const fields = mutation.entry === 'remove' ? [...new Set(getPermissionPairs(resource.resourceType).map(pair => pair.responsibility))]
        : [...new Set(mutation.changes.map(cell => cell.responsibility))];
    requireFieldComparison(mutation.editToken, permissionPolicyComparison(resource, session, target, current, !!selected), ['exists', ...fields]);

    // Header existence is separately managed; removal must authorize every stored active decision, including Deny.
    if (mutation.entry && !positiveMaintenanceBasis(authority)) throw new APIError('Personal entry change not allowed', {}, 403);
    if (mutation.entry === 'remove') {
        if (target.kind !== 'personal') throw new TypeError('Only personal entries support Remove');
        if (mutation.changes.length) throw new TypeError('Remove cannot also edit the entry');
        requirePermissionCellAuthority(authority, readCurrentPermissionDecisions(resource.resourceType, current));
        await admin.removePermissionPolicy(manager, resource, target);
        return;
    }

    // Authorize actual cell effects once, then compile only the final merged value through the shared policy writer.
    const changed = changedPolicyCells(current, mutation.changes);
    requirePermissionCellAuthority(authority, changed);
    if (!selected && target.kind === 'personal') {
        const merged = mergePermissionPolicy(resource.resourceType, {version: 1, cells: []}, mutation.changes);
        await admin.ensurePermissionPolicy(manager, resource, target, compilePermissionPolicy(resource.resourceType, merged.cells), session.auth?.user?.id);
    } else if (changed.length) {
        await writePermissionPolicy(manager, resource, target, mutation.changes);
    }
}

/**
 * Apply one Group creation, maintenance or policy-only edit using pre-change authority and baselines.
 * Creation qualifies the proposed carried policy before storing name/members. Existing maintenance
 * qualifies both current and proposed decisions, compares requested whole-Group fields, and keeps
 * deletion exclusive with edits. Policy-only changes use responsibility comparisons; name/membership
 * persistence follows authorized policy effects on the same manager, preserving atomic rollback.
 */
async function applyGroupMutation(manager: EntityManager, context: Parameters<PermissionAdministrationAction<void>>[1],
    mutation: PermissionGroupMutation): Promise<string | undefined> {
    const {resource, session, authority, access} = context;

    // A new group needs the same positive maintenance basis and carried-decision authority as an existing group.
    if (mutation.operation === 'create') {
        const proposed = mergePermissionPolicy(resource.resourceType, {version: 1, cells: []}, mutation.changes);
        if (!qualifiesPermissionMaintenance(authority, readCurrentPermissionDecisions(resource.resourceType, proposed.cells))) {
            throw new APIError('Group maintenance not allowed', {}, 403);
        }
        const group = await storage.createPermissionGroup(manager, resource, mutation.name, compilePermissionPolicy(resource.resourceType, proposed.cells));
        await storage.replacePermissionGroupMembers(manager, resource, group.id, mutation.members);
        return group.id;
    }

    // Hold the existing group and compare the maintenance fields as a unit; omitted name and membership stay untouched.
    const group = access.groups.find(candidate => sameUuid(candidate.id, mutation.groupId));
    if (!group) throw new APIError('Group not found', {}, 404);
    const fields = mutation.operation === 'delete' ? ['groupId', 'name', 'members', 'policy']
        : ['groupId', ...(mutation.name !== undefined ? ['name'] : []), ...(mutation.members !== undefined ? ['members'] : [])];
    if (mutation.operation === 'delete' || mutation.name !== undefined || mutation.members !== undefined) {

        // Check both current and proposed decisions so a draft cannot erase the authority needed for its own maintenance.
        const proposed = mergePermissionPolicy(resource.resourceType, {version: 1, cells: group.decisions}, mutation.changes ?? []);
        const carried = [...readCurrentPermissionDecisions(resource.resourceType, group.decisions),
            ...readCurrentPermissionDecisions(resource.resourceType, proposed.cells)];
        if (!qualifiesPermissionMaintenance(authority, carried)) throw new APIError('Group maintenance not allowed', {}, 403);
        requireFieldComparison(mutation.editToken, permissionGroupComparison(resource, session, group), fields);
    }

    // Whole-group deletion is exclusive with edits and remains in this transaction's atomic rollback boundary.
    if (mutation.operation === 'delete') {
        if (mutation.name !== undefined || mutation.members !== undefined || mutation.changes?.length) throw new TypeError('Delete cannot also update a group');
        await storage.deletePermissionGroup(manager, resource, group.id);
        return;
    }

    // Policy-only group edits use their responsibility token, not a privileged roster token.
    if (mutation.changes?.length) {
        if (mutation.name !== undefined || mutation.members !== undefined) {
            requireFieldComparison(mutation.editToken, permissionGroupComparison(resource, session, group), ['policy']);
            requirePermissionCellAuthority(authority, changedPolicyCells(group.decisions, mutation.changes));
            await writePermissionPolicy(manager, resource, {kind: 'group', groupId: group.id}, mutation.changes);
        } else await applyPolicyMutation(manager, context, {target: {kind: 'group', groupId: group.id}, changes: mutation.changes, editToken: mutation.editToken});
    }

    // Name and direct membership persistence follow the already authorized policy effects on the same manager.
    if (mutation.name !== undefined && mutation.name !== group.name) await storage.renamePermissionGroup(manager, resource, group.id, mutation.name);
    if (mutation.members !== undefined) await storage.replacePermissionGroupMembers(manager, resource, group.id, mutation.members);
}

/**
 * Capture and atomically save the supplied policy, Group and optional Event-association draft.
 * Detach identities/cells/members before the first await, reject malformed/repeated targets, and discover
 * old Group members before shared identity/root lock admission. All components consume one pre-change
 * authority snapshot: association consent runs before local writes, then guarded policy/Group mutations
 * return created Group IDs. Any validation, conflict or persistence failure rejects the complete Save.
 */
export async function savePermissionAdministration(input: PermissionAdministrationSave): Promise<PermissionAdministrationSaveResult> {

    // Detach every mutable draft identity and cell before discovery can yield to another request/session mutation.
    const resource = storage.normalizePermissionResource(input.resource);
    const session = capturePermissionAdministrationSession(input.session);
    const association = input.association ? capturePermissionAssociationChange(resource, input.association) : undefined;
    const policies = input.policies.map(mutation => ({...mutation, target: capturePolicyTarget(mutation.target), changes: mutation.changes.map(cell => ({...cell}))}));
    const groups = input.groups.map(mutation => ({...mutation,
        ...(mutation.members ? {members: mutation.members.map(id => {
            if (!isUuidIdentity(id)) throw new TypeError('Invalid member identity');
            return uuidKey(id);
        })} : {}), ...(mutation.changes ? {changes: mutation.changes.map(cell => ({...cell}))} : {})}));

    // Validate finite operations and unique target selection before planning any locks or observing target existence.
    const targets = new Set<string>();
    for (const policy of policies) {
        assertPermissionPairs(resource.resourceType, policy.changes);
        if (policy.entry !== undefined && !['add', 'remove'].includes(policy.entry)) throw new TypeError('Invalid personal entry operation');
        const key = JSON.stringify(policy.target);
        if (targets.has(key)) throw new TypeError('Repeated policy target');
        targets.add(key);
    }
    const groupIds = new Set<string>();
    for (const group of groups) {
        if (!['create', 'update', 'delete'].includes(group.operation)) throw new TypeError('Invalid group operation');
        if (group.operation === 'create' && (group.name === undefined || !Array.isArray(group.members))) throw new TypeError('Complete group creation is required');
        if (group.name !== undefined && (typeof group.name !== 'string' || !group.name.trim() || group.name.length > 255)) throw new TypeError('Invalid group name');
        assertPermissionPairs(resource.resourceType, group.changes ?? []);
        if (group.operation !== 'create') {
            if (!isUuidIdentity(group.groupId)) throw new TypeError('Invalid Group UUID');
            const id = uuidKey(group.groupId);
            if (groupIds.has(id) || targets.has(JSON.stringify({kind: 'group', groupId: id}))) throw new TypeError('Repeated group target');
            groupIds.add(id);
        }
    }

    // Discover the actual old roster before acquiring the shared identity-owner locks. A concurrent new member is rejected by
    // storage's existing unplanned-reference check instead of acquiring identity locks after the root.
    const [discovered] = groups.some(group => group.operation !== 'create')
        ? await admin.readPermissionAccess([resource], PERMISSION_MAX_COMPILED_BYTES) : [];
    const profileIds = [...policies.flatMap(policy => policy.target.kind === 'personal' ? [policy.target.profileId] : []),
        ...groups.flatMap(group => group.members ?? []),
        ...(discovered?.groups.filter(group => groupIds.has(uuidKey(group.id))).flatMap(group => group.memberProfileIds) ?? [])];
    return withPermissionAdministration(resource, session, profileIds, async (manager, context) => {
        const createdGroupIds: string[] = [];

        // Every policy/header/group mutator necessarily has management authority. Refuse earlier than target
        // existence or comparison diagnostics so an unqualified Profile cannot probe private local settings.
        if ((policies.length || groups.length) && !qualifiesPermissionInspection(context.authority)) {
            throw new APIError('Permission administration not allowed', {}, 403);
        }

        // All components consume the same pre-change authority and current baselines. Any rejection rolls
        // back earlier writes; nothing is silently dropped and compilation remains with the shared writer.
        // Association admission must precede local writes: its independent consent read must never see
        // grants/membership created by this Save. Later component rejection rolls back its consequences too.
        if (association) await applyPermissionAssociation(manager, context, association);
        for (const policy of policies) await applyPolicyMutation(manager, context, policy);
        for (const group of groups) {
            const id = await applyGroupMutation(manager, context, group);
            if (id) createdGroupIds.push(id);
        }
        return {createdGroupIds};
    }, association ? {additionalEventIds: [association.expectedEventId, association.eventId].filter((id): id is string => id !== null)} : undefined);
}

