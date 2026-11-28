/**
 * Executes atomic sparse local permission Save commands using authority captured before any submitted write.
 * Input/resource/session/target drafts are detached before discovery, old Group rosters contribute to
 * the shared identity lock plan, and the held snapshot supplies current canonical values and comparison
 * baselines. Personal headers, per-cell changes, Group maintenance and Event association consent have
 * distinct checks. Association admission precedes local writes so proposed grants cannot authorize it;
 * DBAL writers persist admitted changes and any later rejection rolls back earlier components together.
 */

import type {EntityManager} from 'typeorm';
import type {PermissionAdministrationSave, PermissionAdministrationSaveResult} from '../../../../types/server/PermissionTypes';
import type {PermissionPreparedLocalSave, PermissionPreparedPolicyEffect, PermissionPreparedLocalSaveAction} from '../../../../types/server/PermissionReviewTypes';
import {canonicalUuid, isUuidIdentity, uuidKey} from '../../../../common/lib/uuid';
import {generateUniqueId} from '../../lib/identity/generation';
import {ApiProblem} from '../../api/errors';
import {ProfileReferenceScopeError} from '../../database/errors';
import * as admin from '../../database/services/permissions/EntityAdminService';
import * as storage from '../../database/services/permissions/PermissionStorageService';
import {assertProfileReferenceScope} from '../../database/services/UserService';
import {assertPermissionPairs} from '../evaluation/resolution';
import {assertPermissionGroupName} from './policies';
import {capturePermissionAdministrationSession, capturePolicyTarget, withPermissionAdministration} from './administration';
import {preparePermissionLocalSave} from './planning';
import {preparePermissionAssociation, applyPreparedPermissionAssociation, capturePermissionAssociationChange} from '../../event/linkage';

/** Persist the exact already qualified/compiled local effects on the current admitted manager. */
export async function applyPreparedPermissionLocalSave(manager: EntityManager, plan: PermissionPreparedLocalSave): Promise<PermissionAdministrationSaveResult> {
    async function policy(effect: PermissionPreparedPolicyEffect): Promise<void> {
        if (effect.operation === 'remove') return admin.removePermissionPolicy(manager, plan.resource, effect.target);
        if (effect.parent) return storage.writePreparedPermissionPolicy(manager, effect.parent, effect.prepared);
        if (effect.target.kind === 'group') throw new TypeError('An existing Group parent is required');
        await admin.ensurePermissionPolicy(manager, plan.resource, effect.target, effect.prepared, effect.createdBy);
    }
    for (const effect of plan.policies) await policy(effect);
    const createdGroupIds: string[] = [];
    for (const effect of plan.groups) {
        if (effect.operation === 'delete') await storage.deletePermissionGroup(manager, plan.resource, effect.group.id);
        else if (effect.operation === 'create') {
            const group = await storage.createPermissionGroup(manager, plan.resource, effect.group.name, effect.prepared, effect.group.id);
            await storage.replacePermissionGroupMembers(manager, plan.resource, group.id, effect.group.memberProfileIds);
            createdGroupIds.push(group.id);
        } else {
            if (effect.policy) await policy(effect.policy);
            if (effect.name !== undefined) await storage.renamePermissionGroup(manager, plan.resource, effect.group.id, effect.name);
            if (effect.members !== undefined) await storage.replacePermissionGroupMembers(manager, plan.resource, effect.group.id, effect.members);
        }
    }
    return {createdGroupIds};
}

/**
 * Capture and atomically save the supplied policy, Group and optional Event-association draft.
 * Detach identities/cells/members before the first await, reject malformed/repeated targets, and discover
 * old Group members before shared identity/root lock admission. All components consume one pre-change
 * authority snapshot: association consent runs before local writes, then guarded policy/Group mutations
 * return created Group IDs. Any validation, conflict or persistence failure rejects the complete Save.
 */
export function capturePermissionAdministrationSave(input: PermissionAdministrationSave): PermissionAdministrationSave {

    // Detach every mutable draft identity and cell before discovery can yield to another request/session mutation.
    const resource = storage.normalizePermissionResource(input.resource);
    const prepare = input.prepare;
    const session = capturePermissionAdministrationSession(input.session);
    const sessionEntry = input.sessionEntry && {...input.sessionEntry};
    const association = input.association ? capturePermissionAssociationChange(resource, input.association) : undefined;
    const policies = input.policies.map(mutation => ({...mutation, target: capturePolicyTarget(mutation.target), changes: mutation.changes.map(cell => ({...cell}))}));
    const groups = input.groups.map(mutation => ({...mutation,
        ...(mutation.operation === 'create' ? {groupId: mutation.groupId === undefined ? generateUniqueId() : canonicalUuid(mutation.groupId)} : {}),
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
        if (group.name !== undefined) assertPermissionGroupName(group.name);
        assertPermissionPairs(resource.resourceType, group.changes ?? []);
        if (group.operation !== 'create') {
            if (!isUuidIdentity(group.groupId)) throw new TypeError('Invalid Group UUID');
            const id = uuidKey(group.groupId);
            if (groupIds.has(id) || targets.has(JSON.stringify({kind: 'group', groupId: id}))) throw new TypeError('Repeated group target');
            groupIds.add(id);
        }
    }
    return {resource, session, sessionEntry, policies, groups, ...(association ? {association} : {}), ...(prepare ? {prepare} : {})};
}

/** Admit a detached command once, then share its qualified exact plan with preview or persistence. */
export async function withPreparedPermissionLocalSave<Result>(input: PermissionAdministrationSave,
    action: PermissionPreparedLocalSaveAction<Result>): Promise<Result> {
    const captured = capturePermissionAdministrationSave(input);
    const {resource, session, sessionEntry, policies, groups, association} = captured;
    const groupCandidateIds = groups.flatMap(group => group.members ?? []);
    const candidateProfileIds = [...policies.flatMap(policy => policy.target.kind === 'personal' ? [policy.target.profileId] : []),
        ...groupCandidateIds];
    const groupIds = groups.flatMap(group => group.operation === 'create' ? [] : [group.groupId]);
    const profileIds = await admin.readPermissionGroupRosterProfileIds(resource, groupIds);
    const additionalEventIds = association && [association.expectedEventId, association.eventId].filter((id): id is string => id !== null);
    return withPermissionAdministration(resource, session, profileIds, async (manager, context) => {
        const local = preparePermissionLocalSave(context, {policies, groups});

        // A restored roster can pass comparison while containing a member absent during lock discovery.
        // Reject this before assessment or writes so the existing draft can deliberately request a fresh review.
        const deletedMembers = local.groups.flatMap(effect => effect.operation === 'delete' ? effect.group.memberProfileIds : []);
        if (deletedMembers.length) {
            try {
                assertProfileReferenceScope(manager, deletedMembers);
            } catch (error) {
                if (error instanceof ProfileReferenceScopeError && error.reason === 'unplanned-profile') {
                    throw new ApiProblem('PRECONDITION_FAILED');
                }
                throw error;
            }
        }

        const plan = association ? Object.freeze({...local,
            association: await preparePermissionAssociation(manager, context, association)}) : local;

        // Only the current qualified plan can report a missing submitted Profile. Every present
        // candidate already participates in the same held identity scope as the strict roster.
        if (candidateProfileIds.length) {
            const held = new Set(context.write.profileReferences.map(profile => uuidKey(profile.id)));
            const missing = new Set(candidateProfileIds.filter(id => !held.has(id)));
            if (missing.size) {

                // The explicit Personal Add reports an unavailable target after qualification and comparison.
                // Group member failures keep their existing reference diagnostics, including a shared target.
                const personalAdds = new Set(policies.flatMap(({entry, target}) =>
                    entry === 'add' && target.kind === 'personal' ? [target.profileId] : []));
                if ([...missing].every(id => personalAdds.has(id)) && !groupCandidateIds.some(id => missing.has(id))) {
                    throw new ApiProblem('NOT_FOUND');
                }
                throw new ProfileReferenceScopeError('missing-profile');
            }
        }
        return action(manager, context, plan, captured);
    }, {session: sessionEntry, additionalEventIds, candidateProfileIds});
}

/** Commit the captured draft using one qualified plan and precommit result preparation. */
export function savePermissionAdministration(input: PermissionAdministrationSave): Promise<PermissionAdministrationSaveResult> {
    return withPreparedPermissionLocalSave(input, async (manager, context, plan, captured) => {

        // Association consent sees the unchanged graph. Local effects consume the exact qualified plan.
        if (plan.association) await applyPreparedPermissionAssociation(manager, context, plan.association);
        const result = await applyPreparedPermissionLocalSave(manager, plan);
        captured.prepare?.(result);
        return result;
    });
}
