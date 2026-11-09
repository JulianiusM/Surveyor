/** Own current management admission, delegation checks and edit comparisons for local permission administration. */

import type {EntityManager} from 'typeorm';
import type {
    PermissionAdministrationAction, PermissionAdministrationContext, PermissionGroupEditBaseline,
    PermissionPolicyEditBaseline, PermissionPair, PermissionPairResult, PermissionPolicyTarget,
    PermissionRecipient, PermissionResourceReference, PermissionResponsibility, PermissionHistoricalDecision,
    PermissionStoredGroup, PermissionWriteOptions, SessionLike,
} from '../../../types/PermissionTypes';

import type {ProfileReferenceFact} from '../../../types/UserTypes';

import {comparisonToken} from '../api/transport';
import {APIError} from '../lib/apiError';
import {requireSessionProfileId} from '../lib/session';
import {isUuidIdentity, sameUuid, uuidKey} from '../lib/util';
import * as admin from '../database/services/EntityAdminService';
import * as storage from '../database/services/PermissionStorageService';
import {
    getPermissionManagementResponsibility, getPermissionPairs, readStoredPermissionPairs, PERMISSION_CATALOGUE,
} from './catalogue';
import {PERMISSION_MAX_COMPILED_BYTES, readCanonicalPolicy} from './compilation';
import {evaluatePermissionsOnManager} from './evaluator';
import {samePermissionPair, samePermissionPolicyTarget} from './resolution';
import {readCurrentPermissionDecisions} from './policies';
import {PERMISSION_AUDIENCES, PERMISSION_RESPONSIBILITY_DEFINITIONS} from './values';

// Management is declared by the catalogue's relationships, not by assuming every non-Use role manages others.
const managementResponsibilities: ReadonlySet<PermissionResponsibility> = new Set(
    Object.values(PERMISSION_RESPONSIBILITY_DEFINITIONS).map(definition => definition.management));

/** Capture only the admitted identity scalars before any asynchronous discovery. */
export function capturePermissionAdministrationSession(session: SessionLike): SessionLike {

    // Validate the existing actor's scalar identities before asynchronous work can observe another active Profile.
    const profileId = requireSessionProfileId(session);
    if (!isUuidIdentity(profileId)) throw new TypeError('A Profile UUID is required');
    const userId = session.auth?.user?.id;
    const guestId = session.auth?.guest?.id;
    if (userId !== undefined && (!Number.isSafeInteger(userId) || userId <= 0)
        || guestId !== undefined && !isUuidIdentity(guestId)) throw new TypeError('Invalid admitted identity');

    // Retain immutable identity evidence only; no mutable request/session state is copied into command authority.
    return Object.freeze({profile: Object.freeze({id: uuidKey(profileId)}), auth: Object.freeze({
        ...(userId !== undefined ? {user: Object.freeze({id: userId})} : {}),
        ...(guestId !== undefined ? {guest: Object.freeze({id: uuidKey(guestId)})} : {}),
    })});
}

/** The existing admitted Session determines the branch; clients cannot submit one for a command. */
export function permissionAdministrationRecipient(session: SessionLike): PermissionRecipient {
    const captured = capturePermissionAdministrationSession(session);
    return {profileId: captured.profile!.id, accountKind: captured.auth?.user ? 'fullAccount' : 'guest'};
}

/** Revalidate admitted control against source-owned Profile facts, without taking a second identity path. */
export function assertPermissionAdministrationControl(session: SessionLike, facts: readonly ProfileReferenceFact[]): void {
    const profile = facts.find(fact => sameUuid(fact.id, session.profile?.id));
    const controlled = session.auth?.user ? profile?.userId === session.auth.user.id
        : profile?.guestId !== null && sameUuid(profile?.guestId, session.auth?.guest?.id);
    if (!profile || !controlled) throw new APIError('Profile control changed', {}, 403);
}

/** Evaluate the complete source on the held manager; public point/cache facades never enter commands. */
export async function loadPermissionAuthority(manager: EntityManager, resource: PermissionResourceReference,
    recipient: PermissionRecipient, independent = false): Promise<readonly PermissionPairResult[]> {
    const request = {resource, recipient, context: 'access' as const, pairs: getPermissionPairs(resource.resourceType)};
    const complete = await evaluatePermissionsOnManager(manager, request, independent);
    if (complete.status !== 'complete') throw new APIError('Permission source incomplete', {}, 503);
    return complete.results;
}

/** Consume only this exact independently resolved pair; another responsibility cannot substitute. */
export function permissionAuthorityAllows(results: readonly PermissionPairResult[], pair: PermissionPair): boolean {
    return results.some(result => samePermissionPair(result, pair) && result.effectiveValue === 'allow');
}

/** Protected ownership is source-validated by the shared evaluator, never inferred from an Allow. */
export function permissionAuthorityOwner(results: readonly PermissionPairResult[]): boolean {
    return results.some(result => result.protectedOwner);
}

/** Inspect local policies with any current delegation authority, without requiring business Use or granting mutation. */
export function qualifiesPermissionInspection(results: readonly PermissionPairResult[]): boolean {
    return permissionAuthorityOwner(results) || results.some(result => managementResponsibilities.has(result.responsibility) && result.effectiveValue === 'allow');
}

/** Personal entry and empty-group maintenance both require current Use plus matching delegation on one capability. */
export function positiveMaintenanceBasis(results: readonly PermissionPairResult[]): boolean {
    return permissionAuthorityOwner(results) || results.some(result => result.responsibility === 'use'
        && result.effectiveValue === 'allow' && results.some(management => management.capability === result.capability
            && managementResponsibilities.has(management.responsibility) && management.effectiveValue === 'allow'));
}

/** Every explicit current/proposed carried value counts, including Deny and masked administrative cells. */
export function qualifiesPermissionMaintenance(results: readonly PermissionPairResult[], decisions: readonly PermissionPair[]): boolean {
    return positiveMaintenanceBasis(results) && permissionCellsAllowed(results, decisions);
}

/** Apply the shared per-cell delegation rule to both standalone edits and carried group decisions. */
function permissionCellsAllowed(results: readonly PermissionPairResult[], cells: readonly PermissionPair[]): boolean {
    return cells.every(pair => permissionAuthorityAllows(results, {...pair, responsibility: 'use'})
        && permissionAuthorityAllows(results, {...pair, responsibility: getPermissionManagementResponsibility(pair.responsibility)}));
}

/** Check actual changes against pre-change authority, never against the proposed policy or membership. */
export function requirePermissionCellAuthority(results: readonly PermissionPairResult[], cells: readonly PermissionPair[]): void {
    if (!permissionCellsAllowed(results, cells)) {
        throw new APIError('Permission change not allowed', {}, 403);
    }
}

/** Reuse shared identity-owner and root lock coordination; callbacks receive only current transaction evidence. */
export function withPermissionAdministration<Result>(reference: PermissionResourceReference, input: SessionLike,
    profileIds: readonly string[], action: PermissionAdministrationAction<Result>, options?: PermissionWriteOptions): Promise<Result> {

    // Capture actor, resource and every anticipated identity reference before the shared lock owner can wait.
    const resource = storage.normalizePermissionResource(reference);
    const session = capturePermissionAdministrationSession(input);
    const recipient = permissionAdministrationRecipient(session);
    const writeOptions = options ? {...options,
        additionalEventIds: options.additionalEventIds?.map(id => {
            if (!isUuidIdentity(id)) throw new TypeError('Event UUID is required');
            return uuidKey(id);
        }), session: options.session ? {...options.session} : undefined} : undefined;
    const references = [...new Set([recipient.profileId!, ...profileIds].map(id => {
        if (!isUuidIdentity(id)) throw new TypeError('Profile UUID is required');
        return uuidKey(id);
    }))];

    // The existing identity/root coordinator supplies one held manager; callbacks cannot acquire a parallel authority snapshot.
    return admin.withLockedPermissionWrite(resource, references, async (manager, write) => {
        if (!write.root) throw new APIError('Resource not found', {}, 404);

        // Discovery may wait behind a relink. Never evaluate an unheld replacement Event.
        if ((write.initialEventId ?? null) !== (write.root.eventId ?? null)
            && !sameUuid(write.initialEventId, write.root.eventId)) throw new APIError('Event association changed', {}, 409);
        if (write.root.eventId && !write.parents.has(uuidKey(write.root.eventId))) throw new APIError('Event source unavailable', {}, 503);

        // Recheck current control and read complete effective authority before disclosing or changing any local policy.
        assertPermissionAdministrationControl(session, write.profileReferences);
        const current = {...resource, resourceId: write.root.id};
        const authority = await loadPermissionAuthority(manager, current, recipient);
        let access;
        try {
            access = await admin.readCurrentPermissionAccess(manager, current, PERMISSION_MAX_COMPILED_BYTES);

            // Canonical evidence for every local policy is validated before any mutation or disclosure.
            // A malformed unrelated stored header must not be interpreted as an empty editable policy.
            for (const policy of [...access.personal, ...access.audiences, ...access.groups]) {
                readCanonicalPolicy(current.resourceType, {version: 1, cells: policy.decisions});
            }
            readStoredPermissionPairs(current.resourceType, access.acceptedPairs);
            readStoredPermissionPairs('event', access.acceptedPairs);
        } catch (error) {
            throw new APIError('Permission source incomplete', {}, 503, {cause: error});
        }
        return action(manager, {resource: current, recipient, session, write, authority, access});
    }, writeOptions);
}

/** One deterministic responsibility block preserves the approved conservative conflict granularity. */
export function permissionPolicyComparison(resource: PermissionResourceReference, session: SessionLike,
    target: PermissionPolicyTarget, cells: readonly PermissionHistoricalDecision[], exists: boolean): string {
    const canonical = readCanonicalPolicy(resource.resourceType, {version: 1, cells});
    const values: Record<string, unknown> = {exists};
    for (const pair of getPermissionPairs(resource.resourceType)) {
        if (!Object.hasOwn(values, pair.responsibility)) values[pair.responsibility] = [];
    }

    // Canonical ordering is defined by permanent pair identities, not caller JSON order.
    const ordered = [...canonical.cells].sort((left, right) => PERMISSION_CATALOGUE.allocation(left.capability, left.responsibility)!.id
        - PERMISSION_CATALOGUE.allocation(right.capability, right.responsibility)!.id);
    for (const cell of ordered) if (Object.hasOwn(values, cell.responsibility)) {
        (values[cell.responsibility] as PermissionHistoricalDecision[]).push(cell);
    }
    const subject = target.kind === 'audience' ? target.audience : uuidKey(target.kind === 'personal' ? target.profileId : target.groupId);
    return comparisonToken(`permission-${resource.resourceType}-${target.kind}-${subject}`, uuidKey(resource.resourceId), session, values);
}

/** Compare the entire group membership set; only a manager qualified for its carried decisions may read this token. */
export function permissionGroupComparison(resource: PermissionResourceReference, session: SessionLike, group: PermissionStoredGroup): string {
    return comparisonToken(`permission-group-${resource.resourceType}`, uuidKey(resource.resourceId), session, {
        groupId: uuidKey(group.id), name: group.name, members: [...new Set(group.memberProfileIds.map(uuidKey))].sort(),
        policy: permissionPolicyComparison(resource, session, {kind: 'group', groupId: group.id}, group.decisions, true),
    });
}

/** Prepare selected local values for the existing draft/token mechanism, without upstream provenance. */
export function readPermissionPolicyEdit(resource: PermissionResourceReference, target: PermissionPolicyTarget,
    session: SessionLike): Promise<PermissionPolicyEditBaseline> {
    const captured = capturePolicyTarget(target);

    /** Keep local-policy inspection, selected values and responsibility comparison evidence together. */
    async function readBaseline(_manager: EntityManager, context: PermissionAdministrationContext): Promise<PermissionPolicyEditBaseline> {
        if (!qualifiesPermissionInspection(context.authority)) throw new APIError('Permission inspection not allowed', {}, 403);
        const selected = captured.kind === 'group' ? context.access.groups.find(group => sameUuid(group.id, captured.groupId))
            : [...context.access.personal, ...context.access.audiences].find(policy => samePermissionPolicyTarget(policy.target, captured));
        if (captured.kind === 'group' && !selected) throw new APIError('Group not found', {}, 404);
        const decisions = selected?.decisions ?? [];
        const active = readCurrentPermissionDecisions(context.resource.resourceType, decisions);
        return {target: captured, exists: !!selected, cells: active, editToken:
                permissionPolicyComparison(context.resource, context.session, captured, decisions, !!selected)};
    }
    return withPermissionAdministration(resource, session, captured.kind === 'personal' ? [captured.profileId] : [], readBaseline);
}

/** A complete maintenance baseline cannot be borrowed from the count-only local policy projection. */
export function readPermissionGroupEdit(resource: PermissionResourceReference, groupId: string,
    session: SessionLike): Promise<PermissionGroupEditBaseline> {
    if (!isUuidIdentity(groupId)) throw new TypeError('Group UUID is required');
    const selectedId = uuidKey(groupId);

    /** Count-only group inspection cannot qualify disclosure of the complete direct roster. */
    async function readBaseline(_manager: EntityManager, context: PermissionAdministrationContext): Promise<PermissionGroupEditBaseline> {
        if (!qualifiesPermissionInspection(context.authority)) throw new APIError('Group maintenance not allowed', {}, 403);
        const group = context.access.groups.find(candidate => sameUuid(candidate.id, selectedId));
        if (!group) throw new APIError('Group not found', {}, 404);
        if (!qualifiesPermissionMaintenance(context.authority, readCurrentPermissionDecisions(context.resource.resourceType, group.decisions))) {
            throw new APIError('Group maintenance not allowed', {}, 403);
        }
        return {...group, memberProfileIds: [...group.memberProfileIds], decisions: group.decisions.map(cell => ({...cell})),
            editToken: permissionGroupComparison(context.resource, context.session, group)};
    }
    return withPermissionAdministration(resource, session, [], readBaseline);
}

/** Detach exact target identities; other policy namespaces cannot be coerced into a named target. */
export function capturePolicyTarget(target: PermissionPolicyTarget): PermissionPolicyTarget {
    if (target?.kind === 'audience') {
        if (!PERMISSION_AUDIENCES.includes(target.audience)) throw new TypeError('Invalid audience');
        return {kind: 'audience', audience: target.audience};
    }
    if (target?.kind !== 'personal' && target?.kind !== 'group') throw new TypeError('Invalid policy target');
    const id = target.kind === 'personal' ? target.profileId : target.groupId;
    if (!isUuidIdentity(id)) throw new TypeError('Invalid policy subject');
    return target.kind === 'personal' ? {kind: 'personal', profileId: uuidKey(id)} : {kind: 'group', groupId: uuidKey(id)};
}

