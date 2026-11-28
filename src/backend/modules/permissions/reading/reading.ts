/**
 * Coordinates current actor admission and ordinary permission reads before resource content is loaded.
 * Entry can reuse a complete ordinary mask after current actor and resource admission. Protected
 * output, discovery, and conclusive denial use fresh evidence. Projection callbacks consume the same
 * snapshot as their authorization, with independently allowed pairs for each information field.
 */

import type {EntityManager} from 'typeorm';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {PageEntryOutcomeContract} from '../../../../types/shared/ApiSchemas';
import type {
    CapturedPermissionReader,
    CapturedPermissionResourceRead,
    PermissionActorReadAction,
    PermissionActorSessionRead,
    PermissionOperationBlock,
    PermissionOperationGrantDenial,
    PermissionReadContext,
    PermissionResourceReadAction,
    PermissionResourceReadRequest,
    PermissionResourceReadSession,
    SessionLike,
    PermissionPair,
    PermissionRecipient,
    PermissionResourceReference,
    PreparedPermissionMask,
} from '../../../../types/server/PermissionTypes';
import type {PermissionCapabilityId} from '../../../../types/server/PermissionTypes';

import {APIError} from '../../lib/errors';
import {requireCurrentApiSession, requireSnapshotApiSession} from '../../api/session';
import {captureFrontendSessionIdentity} from '../../lib/identity/frontendSession';
import {archiveKey} from '../../archive/policy';
import {getArchiveSnapshot, getPreparedRootHeader} from '../../database/services/EntityLifecycleService';
import {RootIdentityScopeError} from '../../database/errors';
import {getProfileReferences, getProfilesByIds} from '../../database/services/UserService';
import {hasProfileResourceCommitment} from '../../database/services/overview/contributions';
import {normalizePermissionResource} from '../../database/services/permissions/PermissionStorageService';
import {PermissionStorageScopeError} from '../../database/errors';
import {PermissionReadAdmissionError} from '../../database/errors';
import {withPermissionReadSnapshot} from '../../database/services/permissions/reads/reading';
import {
    assertPermissionAdministrationControl, capturePermissionAdministrationSession, capturePermissionOperationActor,
    permissionAdministrationRecipient,
} from '../management/administration';
import {getPermissionOperation, getPermissionPairs} from '../catalogue/catalogue';
import {isPermissionManagementResponsibility} from '../catalogue/values';
import {getPreparedPermissions, getPreparedPermissionsOnManager} from '../evaluation/evaluator';
import {preparedPermissionsAllow} from '../evaluation/compilation';
import {sameUuid} from '../../../../common/lib/uuid';
import {samePermissionPair} from '../evaluation/resolution';

const ordinaryRead: PermissionPair = Object.freeze({capability: 'resource.read', responsibility: 'use'});

/**
 * Select the permission identity of a transport-admitted ordinary reader. An account without a
 * selected Profile has no Profile, Guest, Full-account, group or participation grants. Identified
 * requests keep their actual Profile and its applicable decisions through snapshot admission.
 */
export function ordinaryPermissionSession(actor: SessionLike): SessionLike;
export function ordinaryPermissionSession(actor: SessionLike, admission: ApiSessionAdmissionEvidence): PermissionResourceReadSession;
export function ordinaryPermissionSession(actor: SessionLike, admission?: ApiSessionAdmissionEvidence): PermissionResourceReadSession {
    return actor.profile ? admission ?? actor : {};
}

/**
 * Detach the requested resource and reader identities before a snapshot admission can wait.
 * Normalize the exact resource reference and freeze it together with captured actor/recipient scalars.
 * Structural capture throws on invalid identities; it neither proves current Profile control nor grants
 * resource access, both of which must be checked again on the admitted snapshot.
 */
function captureResourceRead(request: PermissionResourceReadRequest, admission?: ApiSessionAdmissionEvidence): CapturedPermissionResourceRead {
    const resource = Object.freeze(normalizePermissionResource(request.resource));
    const transported = 'sessionId' in request.session;
    const session = transported ? request.session.identity : request.session;
    const original = transported ? request.session : admission;

    // Recheck only an identified permission reader. Profile-less transport still uses Everyone without a Session query.
    if (session.profile && original) {
        const identity = captureFrontendSessionIdentity(original.identity);
        return Object.freeze({resource, ...captureReader(identity), admission: {...original, identity}});
    }
    return Object.freeze({resource, ...captureReader(transported ? {} : session)});
}

/**
 * Capture an anonymous or identified reader without converting partial identity into anonymity.
 * Only a completely absent account/Profile identity yields the frozen anonymous recipient. Any supplied
 * identity takes the shared administration capture path, requiring its Profile/account scalars; current
 * source control remains a later held-snapshot check rather than evidence copied from the session.
 */
function captureReader(actor: SessionLike): CapturedPermissionReader {

    // Complete absence is anonymous; any partial account/Profile identity must pass identified capture.
    const identified = !!(actor.auth?.user || actor.auth?.guest || actor.profile);
    if (!identified) {
        return Object.freeze({session: Object.freeze({}),
            recipient: Object.freeze({accountKind: 'anonymous' as const, profileId: null})});
    }
    const session = capturePermissionAdministrationSession(actor);
    return Object.freeze({session, recipient: Object.freeze(permissionAdministrationRecipient(session))});
}

/**
 * Test whether this admitted context contains an Allow for the exact requested permission pair.
 * Compare capability and responsibility through the shared tuple owner. No broader responsibility,
 * parent permission or other pair substitutes for it, and the context's originating admission remains
 * the caller's responsibility rather than something this membership test independently verifies.
 */
export function permissionReadAllows(context: PermissionReadContext, pair: PermissionPair): boolean {
    return context.allowedPairs.some(allowed => samePermissionPair(allowed, pair));
}

/** Advertise Access after ordinary Read and current Profile management both qualify. */
export function preparedAccessSettingsHint(context: PermissionReadContext) {
    return context.recipient.profileId && permissionReadAllows(context, ordinaryRead)
        && context.allowedPairs.some(pair => isPermissionManagementResponsibility(pair.responsibility))
        ? {preparedAccess: true as const} : {};
}

/**
 * Check the exact ordinary Use and additional Reads declared for this host operation.
 * An admitted point read and a complete mask from the same held snapshot supply equivalent pair evidence.
 * A grant can exist even when a concrete command needs an actor or saved relationship.
 */
export function permissionOperationGrantDenial(context: PermissionReadContext | PreparedPermissionMask,
    capability: PermissionCapabilityId): PermissionOperationGrantDenial | undefined {
    const operation = getPermissionOperation(context.resource.resourceType, capability);
    if (!operation?.contexts.includes('ordinary')) return 'use';

    /** Read the exact Use from the supplied point projection or the complete batch mask. */
    function allowsUse(required: PermissionCapabilityId): boolean {
        const pair = {capability: required, responsibility: 'use'} as const;
        return 'allowedPairs' in context ? permissionReadAllows(context, pair) : preparedPermissionsAllow(context, [pair]);
    }
    if (!operation.requiredReads.filter(requirement => requirement.context === 'ordinary')
        .every(requirement => requirement.capabilities.every(allowsUse))) return 'read';
    return allowsUse(capability) ? undefined : 'use';
}

/** Check whether all declared ordinary reads and the exact Use qualify for this host operation. */
export function permissionOperationGranted(context: PermissionReadContext | PreparedPermissionMask,
    capability: PermissionCapabilityId): boolean {
    return permissionOperationGrantDenial(context, capability) === undefined;
}

/** Classify what the already granted command needs, using the caller's saved ownership comparison. */
export function permissionOperationBlockedReason(context: Pick<PermissionReadContext, 'resource' | 'recipient'>, capability: PermissionCapabilityId,
    owned = false): PermissionOperationBlock | undefined {
    const operation = getPermissionOperation(context.resource.resourceType, capability);
    if (operation?.requiredActor === 'fullAccount' && context.recipient.accountKind !== 'fullAccount') return 'fullAccount';
    if (operation?.requiredActor === 'profile' && context.recipient.profileId === null) return 'profile';
    if (operation?.requiredRelationship && !owned) return 'relationship';
}

/** Authorize an ordinary command only after both its grant and its declared prerequisites are satisfied. */
export function permissionOperationAllowed(context: PermissionReadContext | PreparedPermissionMask,
    capability: PermissionCapabilityId, owned = false): boolean {
    return permissionOperationGranted(context, capability) && !permissionOperationBlockedReason(context, capability, owned);
}

/**
 * Present Duplicate for an admitted normalized Settings or Overview read. Offer the account explanation
 * only after the exact Duplicate Use and its declared Reads qualify. The later creation request retains
 * its own account admission, and a denied source grant never becomes a prerequisite hint.
 */
export function permissionDuplicateAvailability(context: PermissionReadContext | PreparedPermissionMask) {
    if (!permissionOperationGranted(context, 'resource.duplicate')) return {duplicate: false};

    // Only the declared full-account prerequisite has a Duplicate action explanation.
    const blocker = permissionOperationBlockedReason(context, 'resource.duplicate');
    return {duplicate: blocker === undefined, ...(blocker === 'fullAccount' ? {duplicateRequiresAccount: true as const} : {})};
}

/**
 * Recheck captured reader control and resolve current ordinary resource access on the held manager.
 * Both steps complete before any source-content callback receives a context. Preserve deliberate API
 * denials/not-found results; wrap other admission/source defects as unavailable with their cause so
 * malformed evidence cannot turn into anonymous access, an empty policy or a missing resource.
 */
async function readContext(manager: EntityManager, captured: CapturedPermissionResourceRead): Promise<PermissionReadContext> {
    try {
        await assertResourceReader(manager, captured);
        return await readPermissionSourceContext(manager, captured.resource, captured.recipient);
    } catch (error) {
        if (error instanceof APIError) throw error;
        throw new APIError('Resource read source unavailable', {}, 503, {cause: error});
    }
}

/** Establish the original Profile Session as the first consistent read before checking current Profile control. */
async function assertResourceReader(manager: EntityManager, captured: CapturedPermissionResourceRead): Promise<void> {
    if (captured.admission) await requireSnapshotApiSession(manager, captured.admission);
    await assertReaderControl(manager, captured);
}

/**
 * Require an active snapshot transaction and revalidate identified readers against current Profile facts.
 * Use the supplied manager and captured recipient/Profile identity, then share the source-control check
 * with administration. Anonymous readers need no Profile lookup. This establishes actor control only;
 * it deliberately imposes no containing-resource Read prerequisite on discovery queries.
 */
async function assertReaderControl(manager: EntityManager, captured: CapturedPermissionReader): Promise<void> {
    if (!manager.queryRunner?.isTransactionActive) throw new APIError('Resource read snapshot unavailable', {}, 503);

    // Only identified readers have control facts to recheck; anonymous admission still requires the snapshot.
    if (captured.recipient.profileId !== null) {
        const facts = await getProfileReferences(manager, [captured.recipient.profileId]);
        assertPermissionAdministrationControl(captured.session, facts);
    }
}

/**
 * Admit the supplied reader on one fresh snapshot before invoking a discovery-query callback.
 * Capture session scalars before waiting, recheck current Profile control, and pass the held manager and
 * recipient to action without inventing a containing resource. A prepared request additionally checks its
 * original stored Session before any Profile or source read. Callback business errors remain theirs;
 * known snapshot/source infrastructure failures are translated through the shared unavailable boundary.
 */
export function withPermissionActorRead<Result>(session: SessionLike | ApiSessionAdmissionEvidence,
    action: PermissionActorReadAction<Result>, sessionRead: PermissionActorSessionRead = 'locked'): Promise<Result> {
    return withCapturedPermissionActorRead(session, action, sessionRead, false);
}

/** Admit a command reader without a selected Profile under Everyone, retaining the original transport generation. */
export function withPermissionOperationActorRead<Result>(admission: ApiSessionAdmissionEvidence,
    action: PermissionActorReadAction<Result>, sessionRead: PermissionActorSessionRead = 'snapshot'): Promise<Result> {
    return withCapturedPermissionActorRead(admission, action, sessionRead, true);
}

function withCapturedPermissionActorRead<Result>(session: SessionLike | ApiSessionAdmissionEvidence,
    action: PermissionActorReadAction<Result>, sessionRead: PermissionActorSessionRead, allowProfileless: boolean): Promise<Result> {
    return withPermissionReadSnapshot(async (manager, {reader, admission}) => {

        // Check the original generation before a consistent Profile read pins the snapshot.
        if (admission) {
            if (sessionRead === 'snapshot') await requireSnapshotApiSession(manager, admission);
            else await requireCurrentApiSession(manager, admission);
        }

        // Discovery has no single containing resource; current Profile control still precedes every query callback.
        try { await assertReaderControl(manager, reader); }
        catch (error) {
            if (error instanceof APIError) throw error;
            throw new APIError('Resource read source unavailable', {}, 503, {cause: error});
        }
        return action(manager, reader.recipient, reader.session);
    }, () => {

        // Preserve the request's captured identity through queueing without accepting a later Session mutation.
        if ('sessionId' in session) {
            const admission = {...session, identity: captureFrontendSessionIdentity(session.identity)};
            const reader = allowProfileless ? capturePermissionOperationActor(admission) : captureReader(admission.identity);
            return {reader, admission};
        }
        return {reader: captureReader(session), admission: undefined};
    }).catch(resourceReadFailure);
}

/**
 * Resolve one actual resource's complete ordinary permission context for an already admitted actor.
 * Load the current canonical root identity and resolve its complete mask on the
 * same manager. Missing roots are 404, incomplete sources are 503 and absent ordinary Read is 403.
 * Return frozen independent allowed pairs; child access does not acquire a new prerequisite for parent Read.
 */
export async function readPermissionSourceContext(manager: EntityManager, resource: PermissionResourceReference,
    recipient: PermissionRecipient): Promise<PermissionReadContext> {
    const {context} = await loadPermissionSourceContext(manager, resource, recipient);
    if (!permissionReadAllows(context, ordinaryRead)) throw new APIError('Resource Read not allowed', {}, 403);
    return context;
}

/** Load the complete current mask and its root identity without admitting content. */
async function loadPermissionSourceContext(manager: EntityManager, resource: PermissionResourceReference,
    recipient: PermissionRecipient) {
    try {

        // Resolve current physical identity before asking permission sources for evidence.
        const actual = await requirePermissionReadRoot(manager, resource);
        const current = Object.freeze({...resource, resourceId: actual.id});

        // The manager-bound consumer uses the existing fresh dispatcher. Parent Read is not a prerequisite:
        // independently readable children remain readable, while malformed/dangling source evidence still fails.
        const result = await getPreparedPermissionsOnManager(manager, {resource: current, recipient});
        if (result.status !== 'complete') throw new APIError('Permission source unavailable', {}, 503);

        // Preserve pair independence for consumers that qualify a particular context on this snapshot.
        const allowedPairs = Object.freeze(getPermissionPairs(current.resourceType)
            .filter(pair => preparedPermissionsAllow(result.policy, [pair])));
        const context = Object.freeze({resource: current, recipient, allowedPairs});
        return {context, ownerId: actual.ownerId};
    } catch (error) {
        if (error instanceof APIError) throw error;
        throw new APIError('Resource read source unavailable', {}, 503, {cause: error});
    }
}

/** Resolve the current root and its physical identity for both entry and protected output. */
async function requirePermissionReadRoot(manager: EntityManager, resource: PermissionResourceReference) {
    const reference = {type: resource.resourceType, id: resource.resourceId};
    const roots = await getArchiveSnapshot([reference], manager);
    const actual = roots.get(archiveKey(reference));
    if (!actual) throw new APIError('Resource not found', {}, 404);
    return actual.root;
}

/** Return ordinary entry or an independently qualified explanation for a current commitment. */
export async function readPermissionResourceEntry(request: PermissionResourceReadRequest,
    admission?: ApiSessionAdmissionEvidence): Promise<PageEntryOutcomeContract> {
    const captured = captureResourceRead(request, admission);
    if (captured.recipient.profileId !== null) {

        // Release current identity and existence admission before the shared cache may need its own snapshot.
        const root = await withPermissionReadSnapshot(async manager => {
            await assertResourceReader(manager, captured);
            return requirePermissionReadRoot(manager, captured.resource);
        }).catch(resourceReadFailure);
        const cached = await getPreparedPermissions({resource: {...captured.resource, resourceId: root.id},
            recipient: captured.recipient, context: 'ordinary'});
        if (cached.status !== 'complete') throw new APIError('Permission source unavailable', {}, 503);
        if (preparedPermissionsAllow(cached.policy, [ordinaryRead])) return {kind: 'render'};
    }

    // Public handoff and private commitment guidance require a conclusive, current Read result.
    return withPermissionReadSnapshot(async function readEntry(manager): Promise<PageEntryOutcomeContract> {

        // Only an actual ordinary Read denial for the current controlled reader can carry a referral.
        await assertResourceReader(manager, captured);
        const {context, ownerId} = await loadPermissionSourceContext(manager, captured.resource, captured.recipient);
        if (permissionReadAllows(context, ordinaryRead)) return {kind: 'render'};
        const {profileId} = context.recipient;
        const denied = {kind: 'denied' as const, status: 403, messageKey: 'api:errors.FORBIDDEN'};
        if (!profileId || !await hasProfileResourceCommitment(manager, profileId, context.resource)) return denied;

        // The owning Profile's display name is the whole referral. No account or contact row is loaded.
        const [owner] = await getProfilesByIds([ownerId], manager);
        return {...denied, commitment: {ownerName: owner?.name.trim() || null}};
    }).catch(resourceReadFailure);
}

/**
 * Run action only after the supplied resource and reader pass current ordinary Read on a fresh snapshot.
 * Capture before admission, recheck actor control, and deliver the same held manager plus independent
 * allowed pairs to the output owner. That owner still controls information projection and validation;
 * this adapter neither grants administration/retained entry nor changes which legacy routes are active.
 */
export function withPermissionResourceRead<Result>(request: PermissionResourceReadRequest,
    action: PermissionResourceReadAction<Result>): Promise<Result> {
    return withPermissionReadSnapshot(async (manager, captured) => {
        const context = await readContext(manager, captured);

        // Information projection remains the source owner's job, using independent allowed pairs on this same manager.
        // The callback's own validation errors remain its errors; no business rejection becomes a source absence.
        return action(manager, context);
    }, () => captureResourceRead(request)).catch(resourceReadFailure);
}

/**
 * Read the internal stored header path only after current ordinary resource Read is admitted.
 * The supplied request may represent an anonymous Everyone reader. The held DBAL lookup returns its
 * path for binary delivery or throws 404 when no image is present; editing authority and comparison
 * tokens cannot substitute for Read, and this path is not a public JSON projection.
 */
export function readPermissionHeaderPath(request: PermissionResourceReadRequest): Promise<string> {
    return withPermissionResourceRead(request, async (manager, context) => {

        // Resolve the internal byte source only inside admitted Read; no edit baseline is used as delivery authority.
        const header = await getPreparedRootHeader(manager, {type: context.resource.resourceType, id: context.resource.resourceId});
        if (!header) throw new APIError('No image available', {}, 404);
        return header;
    });
}

/**
 * Translate known read-admission, physical identity/storage and database connection failures to 503.
 * Retain the original error as cause so infrastructure unavailability stays distinguishable from absence
 * or denial. Every unclassified error is rethrown unchanged, including an output callback's own business
 * validation; this final boundary does not attempt a fallback read or broaden authority.
 */
function resourceReadFailure(error: unknown): never {
    if (error instanceof PermissionReadAdmissionError || error instanceof RootIdentityScopeError || error instanceof PermissionStorageScopeError
        || error && typeof error === 'object'
        && ('driverError' in error || 'name' in error && error.name === 'CannotExecuteNotConnectedError')) {
        throw new APIError('Resource read snapshot unavailable', {}, 503, {cause: error});
    }
    throw error;
}

/**
 * Require the actual child's current root to point to the admitted Event on the same manager.
 * Resolve the supplied child identity and compare its stored eventId with the Event's UUID identity.
 * Absent/unrelated children yield 404, while unexpected physical/source defects yield unavailable;
 * the relationship check reads no content and does not itself satisfy either resource's Read requirement.
 */
async function requireEventAttachment(manager: EntityManager, event: PermissionResourceReference,
    child: PermissionResourceReference): Promise<void> {
    try {
        const reference = {type: child.resourceType, id: child.resourceId};
        const roots = await getArchiveSnapshot([reference], manager);
        const actual = roots.get(archiveKey(reference));
        if (!actual || !sameUuid(actual.root.eventId, event.resourceId)) throw new APIError('Event attachment not found', {}, 404);
    } catch (error) {
        if (error instanceof APIError) throw error;
        throw new APIError('Event attachment source unavailable', {}, 503, {cause: error});
    }
}

/**
 * Admit a known child output under Event Read, Event attachment-card Read and independent child Read.
 * Require an actual Event request, capture the normalized child before waiting, then verify its stored
 * relationship on the Event's snapshot before invoking action with the child's own context. This point
 * adapter is not a paginated collection filter: discovery must authorize before its counts and LIMIT.
 */
export function withPermissionEventAttachmentRead<Result>(eventRequest: PermissionResourceReadRequest,
    child: PermissionResourceReference, action: PermissionResourceReadAction<Result>): Promise<Result> {
    if (eventRequest.resource.resourceType !== 'event') throw new TypeError('An actual Event read request is required');
    const resource = Object.freeze(normalizePermissionResource(child));
    return withPermissionResourceRead(eventRequest,

    /**
     * Continue an admitted Event read to one captured child using that same manager and recipient.
     * Require the Event's attachment-card pair, validate the actual relationship, then obtain the child's
     * independent ordinary Read context before action. Registration contributes source facts rather than
     * an additional card prerequisite; no child content is read before these checks complete.
     */
    async function readAttachment(manager, eventContext) {
        requirePermissionEventAttachmentCards(eventContext);
        await requireEventAttachment(manager, eventContext.resource, resource);

        // Registration is source evidence, never another card prerequisite. The child's own Read is still mandatory.
        const childContext = await readPermissionSourceContext(manager, resource, eventContext.recipient);
        return action(manager, childContext);
    }).catch(resourceReadFailure);
}

/** Require the Event's card information pair before ordinary attachment discovery or a scoped child action. */
export function requirePermissionEventAttachmentCards(context: PermissionReadContext): void {
    if (!permissionReadAllows(context, {capability: 'event.attachments.read', responsibility: 'use'})) {
        throw new APIError('Event attachment cards not allowed', {}, 403);
    }
}
