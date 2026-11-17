/**
 * Owns current admission and comparison baselines for local permission administration.
 * Captured Session/Profile scalars enter the shared identity/root lock coordinator, where current
 * control, complete effective authority and every local canonical policy are rechecked on one manager.
 * Inspection, positive maintenance and per-cell delegation remain separate decisions; Group roster
 * disclosure requires maintenance qualification. Deterministic responsibility/Group comparison tokens
 * support existing drafts while pure DBAL owners provide locking and persistence rather than business grants.
 */

import type {EntityManager} from 'typeorm';
import type {
    PermissionAdministrationAction,
    PermissionAdministrationContext,
    PermissionGroupEditBaseline,
    PermissionPolicyEditBaseline,
    PermissionPair,
    PermissionPairResult,
    PermissionPolicyTarget,
    PermissionRecipient,
    PermissionResourceReference,
    PermissionResponsibility,
    PermissionHistoricalDecision,
    PermissionStoredGroup,
    PermissionWriteOptions,
    SessionLike
} from '../../../../types/server/PermissionTypes';

import type {ProfileReferenceFact} from '../../../../types/server/UserTypes';

import {comparisonToken} from '../../api/transport';
import {APIError} from '../../lib/errors';
import {requireSessionProfileId} from '../../lib/identity/session';
import {isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import * as admin from '../../database/services/EntityAdminService';
import * as storage from '../../database/services/PermissionStorageService';
import {
    getPermissionManagementResponsibility, getPermissionPairs, readStoredPermissionPairs, PERMISSION_CATALOGUE,
} from '../catalogue/catalogue';
import {PERMISSION_MAX_COMPILED_BYTES, readCanonicalPolicy} from '../evaluation/compilation';
import {evaluatePermissionsOnManager} from '../evaluation/evaluator';
import {samePermissionPair, samePermissionPolicyTarget} from '../evaluation/resolution';
import {readCurrentPermissionDecisions} from './policies';
import {PERMISSION_AUDIENCES, PERMISSION_RESPONSIBILITY_DEFINITIONS} from '../catalogue/values';

// Management is declared by the catalogue's relationships, not by assuming every non-Use role manages others.
const managementResponsibilities: ReadonlySet<PermissionResponsibility> = new Set(
    Object.values(PERMISSION_RESPONSIBILITY_DEFINITIONS).map(definition => definition.management));

/**
 * Detach the admitted actor's Profile and account identity scalars before asynchronous discovery.
 * Require the existing session's Profile/account branch, validate UUIDs and positive safe User IDs, then
 * return frozen normalized scalars without copying mutable request state. Both supplied branches are
 * preserved structurally; existing admitted-actor branch selection and later current-control checks
 * remain separate, so this capture neither authenticates a client nor establishes mutation authority.
 */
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

/**
 * Derive the permission recipient from structurally captured existing Session identity.
 * Reuse the common scalar capture, then select fullAccount when the admitted session has a User branch,
 * otherwise guest, with its required Profile. The client cannot choose a command recipient through this
 * function, and current source-owned Profile control must still be validated after lock admission.
 */
export function permissionAdministrationRecipient(session: SessionLike): PermissionRecipient {
    const captured = capturePermissionAdministrationSession(session);
    return {profileId: captured.profile!.id, accountKind: captured.auth?.user ? 'fullAccount' : 'guest'};
}

/**
 * Require the supplied source-owned Profile facts to match the admitted Session's account control.
 * Find the selected logical Profile UUID and compare its User or Guest control branch, using User when
 * present in the admitted session. Missing/moved control throws 403; no supplied permission Allow,
 * creator identity or stale session Profile object substitutes for the current persistence facts.
 */
export function assertPermissionAdministrationControl(session: SessionLike, facts: readonly ProfileReferenceFact[]): void {
    const profile = facts.find(fact => sameUuid(fact.id, session.profile?.id));
    const controlled = session.auth?.user ? profile?.userId === session.auth.user.id
        : profile?.guestId !== null && sameUuid(profile?.guestId, session.auth?.guest?.id);
    if (!profile || !controlled) throw new APIError('Profile control changed', {}, 403);
}

/**
 * Evaluate every applicable pair from complete sources on the supplied held manager.
 * Use access context and the selected recipient, with independent=true only where the caller needs
 * independent source authority. Incomplete results become 503; complete results retain pair-level and
 * protected-owner evidence. Public point/cache facades do not enter this command authority path.
 */
export async function loadPermissionAuthority(manager: EntityManager, resource: PermissionResourceReference,
    recipient: PermissionRecipient, independent = false): Promise<readonly PermissionPairResult[]> {
    const request = {resource, recipient, context: 'access' as const, pairs: getPermissionPairs(resource.resourceType)};
    const complete = await evaluatePermissionsOnManager(manager, request, independent);
    if (complete.status !== 'complete') throw new APIError('Permission source incomplete', {}, 503);
    return complete.results;
}

/**
 * Test whether an effective Allow exists for the exact supplied capability/responsibility tuple.
 * Search the already evaluated results using the common pair comparator; another responsibility or
 * capability cannot substitute. This consumes complete admitted authority rather than validating a
 * recipient or evaluating a policy from submitted changes.
 */
export function permissionAuthorityAllows(results: readonly PermissionPairResult[], pair: PermissionPair): boolean {
    return results.some(result => samePermissionPair(result, pair) && result.effectiveValue === 'allow');
}

/**
 * Recognize protected-owner evidence already established by the shared complete evaluator.
 * Return true when any supplied pair result carries that evidence. Ordinary Allow values do not imply
 * ownership; callers must provide the current admitted result set and must not manufacture these facts
 * from creator metadata, a local row or the command's proposed grants.
 */
export function permissionAuthorityOwner(results: readonly PermissionPairResult[]): boolean {
    return results.some(result => result.protectedOwner);
}

/**
 * Decide whether current results permit inspection of local permission policies.
 * Protected ownership or an Allow in a catalogue-declared management responsibility qualifies, without
 * requiring corresponding business Use. This grants neither mutation nor the complete direct Group
 * roster: those actions have their own positive-basis and carried-decision checks.
 */
export function qualifiesPermissionInspection(results: readonly PermissionPairResult[]): boolean {
    return permissionAuthorityOwner(results) || results.some(result => managementResponsibilities.has(result.responsibility) && result.effectiveValue === 'allow');
}

/**
 * Require protected ownership or Use plus declared delegation on the same capability.
 * Search only current effective results and the catalogue's explicit management relationships. This
 * positive basis is required even for personal header changes and empty Groups, preventing an empty
 * carried-policy list from qualifying maintenance solely through vacuous per-cell checks.
 */
export function positiveMaintenanceBasis(results: readonly PermissionPairResult[]): boolean {
    return permissionAuthorityOwner(results) || results.some(result => result.responsibility === 'use'
        && result.effectiveValue === 'allow' && results.some(management => management.capability === result.capability
            && managementResponsibilities.has(management.responsibility) && management.effectiveValue === 'allow'));
}

/**
 * Qualify maintenance against its positive basis and every supplied carried decision.
 * Both current and proposed policies can be supplied by command callers, including explicit Deny and
 * administrative decisions. Return false if any cell lacks its exact Use/delegation authority; the draft
 * cannot remove a decision first to erase the obligation needed to maintain its enclosing Group.
 */
export function qualifiesPermissionMaintenance(results: readonly PermissionPairResult[], decisions: readonly PermissionPair[]): boolean {
    return positiveMaintenanceBasis(results) && permissionCellsAllowed(results, decisions);
}

/**
 * Apply the catalogue's per-cell delegation rule to all supplied capability/responsibility pairs.
 * Each pair requires effective Use on its capability and the management responsibility declared for
 * the edited responsibility. Empty lists satisfy this cell-only predicate, so maintenance callers must
 * separately require a positive basis; proposed values never create authority in the supplied results.
 */
function permissionCellsAllowed(results: readonly PermissionPairResult[], cells: readonly PermissionPair[]): boolean {
    return cells.every(pair => permissionAuthorityAllows(results, {...pair, responsibility: 'use'})
        && permissionAuthorityAllows(results, {...pair, responsibility: getPermissionManagementResponsibility(pair.responsibility)}));
}

/**
 * Reject a submitted set of actual cell effects unless every pair has current Use/delegation authority.
 * Consume the caller's pre-change results through the shared per-cell rule and throw 403 on failure.
 * This check neither computes which edits changed storage nor performs comparisons or persistence;
 * the admitted command owns those steps and cannot authorize later edits with newly written grants.
 */
export function requirePermissionCellAuthority(results: readonly PermissionPairResult[], cells: readonly PermissionPair[]): void {
    if (!permissionCellsAllowed(results, cells)) {
        throw new APIError('Permission change not allowed', {}, 403);
    }
}

/**
 * Admit one administration callback through the shared identity-owner and root transaction coordinator.
 * Capture resource, actor, anticipated Profile references and optional Event/Session lock inputs before
 * waiting. On the held manager require the current root, unchanged/held Event association, actual Profile
 * control and complete authority, then validate every local canonical policy and acceptance pair before
 * action. The callback owns feature decisions; its failure rolls back the shared managed transaction.
 */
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

/**
 * Build a deterministic edit comparison for existence and complete responsibility blocks of one target.
 * Validate canonical retained cells, order them by permanent pair identity and bind the target/resource
 * and admitted session through the existing comparison owner. Omitted responsibilities remain independent
 * conflict fields. This token is evidence for a later guarded command, not authority or a policy-history table.
 */
export function permissionPolicyComparison(resource: PermissionResourceReference, session: SessionLike,
    target: PermissionPolicyTarget, cells: readonly PermissionHistoricalDecision[], exists: boolean): string {

    // Materialize even empty current responsibility blocks so comparisons preserve conservative field boundaries.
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

/**
 * Build a whole-Group comparison over identity, name, logical member set and nested policy token.
 * Normalize/deduplicate/sort member UUIDs so storage order does not create a conflict. Bind the actual
 * resource and admitted session using the existing comparison owner. Callers must first qualify roster
 * disclosure; constructing or possessing this token does not itself grant inspection or maintenance.
 */
export function permissionGroupComparison(resource: PermissionResourceReference, session: SessionLike, group: PermissionStoredGroup): string {
    return comparisonToken(`permission-group-${resource.resourceType}`, uuidKey(resource.resourceId), session, {
        groupId: uuidKey(group.id), name: group.name, members: [...new Set(group.memberProfileIds.map(uuidKey))].sort(),
        policy: permissionPolicyComparison(resource, session, {kind: 'group', groupId: group.id}, group.decisions, true),
    });
}

/**
 * Read selected local editable values and responsibility comparisons through current administration admission.
 * Capture the target before waiting and include a personal target Profile in anticipated identity locks.
 * Inspection authority is required; a missing personal/audience header yields exists=false and empty cells,
 * while a missing Group is 404. Return active local values without inventing inherited edit values or authority.
 */
export function readPermissionPolicyEdit(resource: PermissionResourceReference, target: PermissionPolicyTarget,
    session: SessionLike): Promise<PermissionPolicyEditBaseline> {
    const captured = capturePolicyTarget(target);

    /**
     * Project one captured policy baseline after current inspection authority has been established.
     * Use the locked context to find the exact namespace/target, distinguish absent headers from absent
     * Groups, and return active cells plus comparisons over complete retained canonical decisions. The
     * manager is already held by the admission owner; this projection performs no separate read or write.
     */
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

/**
 * Read a complete Group maintenance baseline only after current carried-policy qualification.
 * Validate/capture groupId before waiting, admit the actor/resource through the shared lock owner, then
 * require inspection and Use/delegation for all active carried decisions. Return detached member and
 * historical decision arrays with a whole-Group token; a count-only policy inspection cannot authorize this roster.
 */
export function readPermissionGroupEdit(resource: PermissionResourceReference, groupId: string,
    session: SessionLike): Promise<PermissionGroupEditBaseline> {
    if (!isUuidIdentity(groupId)) throw new TypeError('Group UUID is required');
    const selectedId = uuidKey(groupId);

    /**
     * Disclose one actual Group's complete direct roster only after maintenance qualification.
     * Resolve the captured Group ID in the locked local access facts, reject missing Groups, and require
     * both inspection and current active carried-decision authority. Return detached roster/retained cells
     * with the Group token; no upstream Group provenance or member lookup outside this snapshot is introduced.
     */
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

/**
 * Detach one exact stored policy target while keeping audience, personal and Group namespaces distinct.
 * Accept only declared audiences or valid Profile/Group UUIDs and normalize the latter's logical form.
 * Invalid target kinds/identities throw before discovery. This storage-target capture is intentionally
 * stricter than opaque pure draft comparison and does not load the selected row or establish control.
 */
export function capturePolicyTarget(target: PermissionPolicyTarget): PermissionPolicyTarget {

    // Fixed audiences are symbolic identities; named personal/Group rows instead require actual UUID identities.
    if (target?.kind === 'audience') {
        if (!PERMISSION_AUDIENCES.includes(target.audience)) throw new TypeError('Invalid audience');
        return {kind: 'audience', audience: target.audience};
    }
    if (target?.kind !== 'personal' && target?.kind !== 'group') throw new TypeError('Invalid policy target');
    const id = target.kind === 'personal' ? target.profileId : target.groupId;
    if (!isUuidIdentity(id)) throw new TypeError('Invalid policy subject');
    return target.kind === 'personal' ? {kind: 'personal', profileId: uuidKey(id)} : {kind: 'group', groupId: uuidKey(id)};
}

