/**
 * Owns current admission and comparison baselines for local permission administration.
 * Captured Session/Profile scalars enter the shared identity/root lock coordinator, where current
 * control and complete applicable effective authority are rechecked on one manager. Genuine Access
 * inspection/Save separately validates its complete local canonical corpus on that same held scope.
 * Inspection, positive maintenance and per-cell delegation remain separate decisions; Group roster
 * disclosure requires maintenance qualification. Deterministic responsibility/Group comparison tokens
 * support existing drafts while pure DBAL owners provide locking and persistence rather than business grants.
 */

import type {EntityManager} from 'typeorm';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {
    CapturedPermissionReader,
    PermissionAdministrationAction,
    PermissionAdministrationContext,
    PermissionAccessStorage,
    PermissionAuthorityAction,
    PermissionAuthorityContext,
    PermissionPair,
    PermissionPairResult,
    PermissionOperationWriteOptions,
    PermissionReadContext,
    PermissionPolicyTarget,
    PermissionRecipient,
    PermissionResourceReference,
    PermissionHistoricalDecision,
    PermissionStoredGroup,
    PermissionWriteOptions,
    SessionLike
} from '../../../../types/server/PermissionTypes';

import type {ProfileReferenceFact} from '../../../../types/server/UserTypes';

import {comparisonToken} from '../../api/transport';
import {ApiProblem} from '../../api/errors';
import {requireLockedApiSessionGeneration} from '../../api/session';
import {APIError} from '../../lib/errors';
import {requireSessionProfileId} from '../../lib/identity/session';
import {captureFrontendSessionIdentity, readFrontendSessionMetadata} from '../../lib/identity/frontendSession';
import {isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import * as admin from '../../database/services/permissions/EntityAdminService';
import * as storage from '../../database/services/permissions/PermissionStorageService';
import {lockIdentityOwner} from '../../database/services/UserService';
import {
    getPermissionManagementResponsibility, getPermissionPairs, readStoredPermissionPairs, PERMISSION_CATALOGUE,
} from '../catalogue/catalogue';
import {PERMISSION_MAX_COMPILED_BYTES, readCanonicalPolicy} from '../evaluation/compilation';
import {evaluatePermissionsOnManager} from '../evaluation/evaluator';
import {samePermissionPair} from '../evaluation/resolution';
import {isPermissionManagementResponsibility, PERMISSION_AUDIENCES} from '../catalogue/values';

/**
 * Carry the original recognized API Session into the existing command lock sequence.
 * Permission comparisons still use business identity. The configured store separately checks the original
 * Session generation before Profile or root locks, even if the old Profile is still controlled by the same account.
 */
export function capturePermissionCommandAdmission(input: ApiSessionAdmissionEvidence) {
    if (!input.recognized) throw new ApiProblem('AUTH_REQUIRED');
    const evidence = Object.freeze({...input, identity: captureFrontendSessionIdentity(input.identity)});
    const sessionEntry: NonNullable<PermissionWriteOptions['session']> = {
        id: evidence.sessionId,
        validate: (_stored, manager) => requireLockedApiSessionGeneration(manager, evidence),
    };
    return {session: evidence.identity, sessionEntry};
}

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

/** Capture the selected, controlled candidate or the Everyone-only recipient and its current comparison scope. */
export function capturePermissionOperationActor(input: SessionLike | ApiSessionAdmissionEvidence): CapturedPermissionReader {
    const identity = 'sessionId' in input ? input.identity : input;
    if (identity.profile) {
        const session = capturePermissionAdministrationSession(identity);
        return Object.freeze({session, recipient: Object.freeze(permissionAdministrationRecipient(session))});
    }

    // Keep an authenticated Profile-less comparison tied to its original Session without adding any permission audience.
    const context = 'sessionId' in input ? readFrontendSessionMetadata(input.identity, input.sessionId).context
        : 'context' in input && typeof input.context === 'string' ? input.context : null;
    const session = Object.freeze({auth: context ? captureFrontendSessionIdentity(identity).auth : undefined,
        ...(context ? {context} : {})});
    return Object.freeze({session, recipient: Object.freeze({accountKind: 'anonymous' as const, profileId: null})});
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

/** Hold actual Profile control when selected; a Profile-less recipient has only Everyone authority. */
export function assertPermissionOperationActorControl(actor: CapturedPermissionReader, facts: readonly ProfileReferenceFact[]): void {
    if (actor.recipient.profileId !== null) assertPermissionAdministrationControl(actor.session, facts);
}

/**
 * Evaluate every applicable pair from complete sources on the supplied held manager.
 * Use access context and the selected recipient, with independent evaluation limited to the caller's
 * requested scope. Incomplete results become 503; complete results retain pair-level and
 * protected-owner evidence. Public point/cache facades do not enter this command authority path.
 */
export async function loadPermissionAuthority(manager: EntityManager, resource: PermissionResourceReference,
    recipient: PermissionRecipient, independent: boolean | readonly PermissionPair[] = false): Promise<readonly PermissionPairResult[]> {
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

/** Require current ordinary Read before a policy editor can inspect or change the local policy. */
export function requirePermissionAccessRead(results: readonly PermissionPairResult[]): void {
    if (!permissionAuthorityAllows(results, {capability: 'resource.read', responsibility: 'use'})) {
        throw new APIError('Resource Read not allowed', {}, 403);
    }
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
    return permissionAuthorityOwner(results) || results.some(result => isPermissionManagementResponsibility(result.responsibility) && result.effectiveValue === 'allow');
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
            && isPermissionManagementResponsibility(management.responsibility) && management.effectiveValue === 'allow'));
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
export function permissionCellsAllowed(results: readonly PermissionPairResult[], cells: readonly PermissionPair[]): boolean {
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
 * Project complete held applicable authority into the independent read/action context vocabulary.
 * Copy exact current Allow pairs only, retaining the already admitted resource and recipient. Feature
 * commands use this after actor/root coordination; it resolves no source and adds no ownership fact,
 * cache authority, disclosure permission or independent transaction.
 */
export function permissionAuthorityReadContext(context: PermissionAuthorityContext): PermissionReadContext {
    return {resource: context.resource, recipient: context.recipient,
        allowedPairs: context.authority.filter(pair => pair.effectiveValue === 'allow')
            .map(pair => ({capability: pair.capability, responsibility: pair.responsibility}))};
}

/**
 * Admit one authority callback through the shared identity-owner and root transaction coordinator.
 * Capture resource, actor, anticipated Profile references and optional Event/Session lock inputs before
 * waiting. On the held manager require the current root, unchanged/held Event association, actual Profile
 * control and complete applicable authority. Ordinary feature commands consume these facts without
 * reading unrelated canonical policies/Groups. The callback owns finite feature decisions; its failure
 * rolls back the shared managed transaction, and genuine Access composes its own full corpus below.
 */
export function withPermissionAuthority<Result>(reference: PermissionResourceReference, input: SessionLike,
    profileIds: readonly string[], action: PermissionAuthorityAction<Result>, options?: PermissionWriteOptions): Promise<Result> {
    const session = capturePermissionAdministrationSession(input);
    return withHeldPermissionAuthority(reference, {session, recipient: permissionAdministrationRecipient(session)}, profileIds, action, options);
}

/** Admit the actual actor through the same root transaction for an operation that may use Everyone. */
export function withPermissionOperationAuthority<Result>(reference: PermissionResourceReference,
    input: SessionLike | ApiSessionAdmissionEvidence, profileIds: readonly string[], action: PermissionAuthorityAction<Result>,
    options?: PermissionOperationWriteOptions): Promise<Result> {
    if (!('sessionId' in input)) {
        if (options?.requireFullAccount) throw new ApiProblem('AUTH_REQUIRED');
        return withHeldPermissionAuthority(reference, capturePermissionOperationActor(input), profileIds, action, options);
    }
    const evidence = Object.freeze({...input, identity: captureFrontendSessionIdentity(input.identity)});
    const actor = capturePermissionOperationActor(evidence);
    const issuer = options?.requireFullAccount ? actor.session.auth?.user?.id : undefined;
    if (options?.requireFullAccount && (issuer === undefined || !evidence.recognized)) throw new ApiProblem('FORBIDDEN');
    const session: PermissionWriteOptions['session'] = evidence.recognized || evidence.cookiePresent
        ? {id: evidence.sessionId, validate: validateAdmission} : undefined;
    return withHeldPermissionAuthority(reference, actor, profileIds, action, {additionalEventIds: options?.additionalEventIds, session});

    /** Lock an attributed issuer after the original Session and before any Profile or resource references. */
    async function validateAdmission(_stored: unknown, manager: EntityManager): Promise<void> {
        await requireLockedApiSessionGeneration(manager, evidence);
        if (issuer !== undefined && actor.recipient.profileId === null && !await lockIdentityOwner({userId: issuer}, manager)) {
            throw new ApiProblem('AUTH_REQUIRED');
        }
    }
}

/** Resolve complete current authority once on the shared held transaction, with actual Profile references only. */
function withHeldPermissionAuthority<Result>(reference: PermissionResourceReference, actor: CapturedPermissionReader,
    profileIds: readonly string[], action: PermissionAuthorityAction<Result>, options?: PermissionWriteOptions): Promise<Result> {

    // Capture actor, resource and every anticipated identity reference before the shared lock owner can wait.
    const resource = storage.normalizePermissionResource(reference);
    const {session, recipient} = actor;
    const writeOptions = options ? {...options,
        additionalEventIds: options.additionalEventIds?.map(id => {
            if (!isUuidIdentity(id)) throw new TypeError('Event UUID is required');
            return uuidKey(id);
        }), session: options.session ? {...options.session} : undefined} : undefined;
    const references = [...new Set((recipient.profileId === null ? profileIds : [recipient.profileId, ...profileIds]).map(id => {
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

        // Recheck current control and complete applicable authority before the feature callback can disclose or change state.
        assertPermissionOperationActorControl(actor, write.profileReferences);
        const current = {...resource, resourceId: write.root.id};
        const authority = await loadPermissionAuthority(manager, current, recipient);
        return action(manager, {resource: current, recipient, session, write, authority});
    }, writeOptions);
}

/**
 * Compose Access command planning and Save with current actor/root authority on the same locked manager.
 * Validate every local canonical policy, Group and acceptance pair before exposing the corpus to its
 * business callback. Ordinary actions use the authority entry directly; malformed Access data remains
 * unavailable for Access rather than being interpreted as an empty editable policy or partial roster.
 */
export function withPermissionAdministration<Result>(reference: PermissionResourceReference, input: SessionLike,
    profileIds: readonly string[], action: PermissionAdministrationAction<Result>, options?: PermissionWriteOptions): Promise<Result> {
    return withPermissionAuthority(reference, input, profileIds, async (manager, context) => {

        // Deny policy administration before loading its local corpus when ordinary Read is absent.
        requirePermissionAccessRead(context.authority);
        let access;
        try {
            access = await admin.readCurrentPermissionAccess(manager, context.resource, PERMISSION_MAX_COMPILED_BYTES);
            validatePermissionAccess(context.resource, access);
        } catch (error) {
            throw new APIError('Permission source incomplete', {}, 503, {cause: error});
        }
        return action(manager, {...context, access});
    }, options);
}

/** Validate the complete loaded local corpus before an Access read or write consumes canonical values. */
export function validatePermissionAccess(resource: PermissionResourceReference, access: PermissionAccessStorage): void {

    // A malformed unrelated header or acceptance selection cannot stand in for an empty editable policy.
    for (const policy of [...access.personal, ...access.audiences, ...access.groups]) {
        readCanonicalPolicy(resource.resourceType, {version: 1, cells: policy.decisions});
    }
    readStoredPermissionPairs(resource.resourceType, access.acceptedPairs);
    readStoredPermissionPairs('event', access.acceptedPairs);
}

/**
 * Build a deterministic edit comparison for existence and complete responsibility blocks of one target.
 * Validate canonical retained cells, order them by permanent pair identity and bind the target/resource
 * and admitted session through the existing comparison owner. Omitted responsibilities remain independent
 * conflict fields. This token is evidence for a later guarded command, not authority or a policy-history table.
 */
export function permissionPolicyComparison(resource: PermissionResourceReference, session: SessionLike,
    target: PermissionPolicyTarget, cells: readonly PermissionHistoricalDecision[], exists: boolean): string {
    return permissionPolicyToken(resource, session, target, exists, permissionResponsibilityBlocks(resource, cells));
}

/** Partition the validated current policy into complete, stably ordered responsibility blocks for comparisons. */
function permissionResponsibilityBlocks(resource: PermissionResourceReference, cells: readonly PermissionHistoricalDecision[]):
    Record<string, PermissionHistoricalDecision[]> {

    // Materialize even empty current responsibility blocks so comparisons preserve conservative field boundaries.
    const canonical = readCanonicalPolicy(resource.resourceType, {version: 1, cells});
    const responsibilities = new Set(getPermissionPairs(resource.resourceType).map(pair => pair.responsibility));
    const blocks = Object.fromEntries([...responsibilities].map(responsibility => [responsibility, [] as PermissionHistoricalDecision[]]));

    // Canonical ordering is defined by permanent pair identities, not caller JSON order.
    const ordered = [...canonical.cells].sort((left, right) => PERMISSION_CATALOGUE.allocation(left.capability, left.responsibility)!.id
        - PERMISSION_CATALOGUE.allocation(right.capability, right.responsibility)!.id);
    for (const cell of ordered) if (Object.hasOwn(blocks, cell.responsibility)) {
        blocks[cell.responsibility]!.push(cell);
    }
    return blocks;
}

/** Bind existence and the supplied complete blocks to the actor, resource and exact policy subject. */
function permissionPolicyToken(resource: PermissionResourceReference, session: SessionLike, target: PermissionPolicyTarget,
    exists: boolean, blocks: Record<string, PermissionHistoricalDecision[]>): string {
    const subject = target.kind === 'audience' ? target.audience : uuidKey(target.kind === 'personal' ? target.profileId : target.groupId);
    return comparisonToken(`permission-${resource.resourceType}-${target.kind}-${subject}`, uuidKey(resource.resourceId), session, {exists, ...blocks});
}

/** Keep policy responsibility field names independent of Group identity, name and membership fields. */
export function permissionGroupResponsibilityField(responsibility: string): string {
    return `policy:${responsibility}`;
}

/**
 * Build current Group comparison fields for metadata, membership, combined policy edits and deletion.
 * Update callers compare submitted fields and responsibilities. Deletion compares the whole policy as well
 * as the name and logical member set. The current actor's maintenance and roster checks remain independent.
 */
export function permissionGroupComparison(resource: PermissionResourceReference, session: SessionLike, group: PermissionStoredGroup): string {
    const blocks = permissionResponsibilityBlocks(resource, group.decisions);
    const groupId = uuidKey(group.id);

    // Reuse the same policy values for both each independent edit field and the complete deletion comparison.
    const policyFields = Object.fromEntries(Object.entries(blocks).map(([responsibility, block]) =>
        [permissionGroupResponsibilityField(responsibility), block]));
    return comparisonToken(`permission-group-${resource.resourceType}`, uuidKey(resource.resourceId), session, {
        groupId, name: group.name, members: [...new Set(group.memberProfileIds.map(uuidKey))].sort(),
        policy: permissionPolicyToken(resource, session, {kind: 'group', groupId}, true, blocks), ...policyFields,
    });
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
