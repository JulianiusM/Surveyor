/**
 * Coordinates current actor admission and ordinary permission reads before resource content is loaded.
 * Point reads, discovery identity admission, header bytes and known Event attachment reads share a
 * coherent manager-owned snapshot. Captured identities are rechecked against current Profile facts,
 * complete current permission sources must allow resource Read, and projection callbacks consume the
 * same snapshot with independently allowed pairs. This staged permission owner does not itself switch
 * legacy routes to normalized authorization; source DBALs supply facts and output owners decide disclosure.
 */

import type {EntityManager} from 'typeorm';
import type {
    CapturedPermissionReader,
    CapturedPermissionResourceRead,
    PermissionActorReadAction,
    PermissionReadContext,
    PermissionResourceReadAction,
    PermissionResourceReadRequest,
    SessionLike,
    PermissionPair,
    PermissionRecipient,
    PermissionResourceReference
} from '../../../../types/server/PermissionTypes';

import {APIError} from '../../lib/errors';
import {archiveKey} from '../../archive/policy';
import {getArchiveSnapshot, getPreparedRootHeader} from '../../database/services/EntityLifecycleService';
import {RootIdentityScopeError} from '../../database/errors';
import {getProfileReferences} from '../../database/services/UserService';
import {normalizePermissionResource} from '../../database/services/PermissionStorageService';
import {PermissionStorageScopeError} from '../../database/errors';
import {PermissionReadAdmissionError} from '../../database/errors';
import {withPermissionReadSnapshot} from '../../database/services/permissionReads/reading';
import {
    assertPermissionAdministrationControl, capturePermissionAdministrationSession,
    permissionAdministrationRecipient,
} from '../management/administration';
import {getPermissionPairs} from '../catalogue/catalogue';
import {evaluatePermissionsOnManager} from '../evaluation/evaluator';
import {sameUuid} from '../../../../common/lib/uuid';
import {samePermissionPair} from '../evaluation/resolution';

const ordinaryRead: PermissionPair = Object.freeze({capability: 'resource.read', responsibility: 'use'});

/**
 * Detach the requested resource and reader identities before a snapshot admission can wait.
 * Normalize the exact resource reference and freeze it together with captured actor/recipient scalars.
 * Structural capture throws on invalid identities; it neither proves current Profile control nor grants
 * resource access, both of which must be checked again on the admitted snapshot.
 */
function captureResourceRead(request: PermissionResourceReadRequest): CapturedPermissionResourceRead {
    const resource = Object.freeze(normalizePermissionResource(request.resource));
    return Object.freeze({resource, ...captureReader(request.session)});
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

/**
 * Recheck captured reader control and resolve current ordinary resource access on the held manager.
 * Both steps complete before any source-content callback receives a context. Preserve deliberate API
 * denials/not-found results; wrap other admission/source defects as unavailable with their cause so
 * malformed evidence cannot turn into anonymous access, an empty policy or a missing resource.
 */
async function readContext(manager: EntityManager, captured: CapturedPermissionResourceRead): Promise<PermissionReadContext> {
    try {
        await assertReaderControl(manager, captured);
        return await readSourceContext(manager, captured.resource, captured.recipient);
    } catch (error) {
        if (error instanceof APIError) throw error;
        throw new APIError('Resource read source unavailable', {}, 503, {cause: error});
    }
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
 * recipient to action without inventing a containing resource. Callback business errors remain theirs;
 * known snapshot/source infrastructure failures are translated through the shared unavailable boundary.
 */
export function withPermissionActorRead<Result>(session: SessionLike, action: PermissionActorReadAction<Result>): Promise<Result> {
    return withPermissionReadSnapshot(async (manager, captured) => {

        // Discovery has no single containing resource; current Profile control still precedes every query callback.
        try { await assertReaderControl(manager, captured); }
        catch (error) {
            if (error instanceof APIError) throw error;
            throw new APIError('Resource read source unavailable', {}, 503, {cause: error});
        }
        return action(manager, captured.recipient);
    }, () => captureReader(session)).catch(resourceReadFailure);
}

/**
 * Resolve one actual resource's complete ordinary permission context for an already admitted actor.
 * Load the current root, retain its proven stored UUID spelling, and evaluate all applicable pairs on the
 * same manager. Missing roots are 404, incomplete sources are 503 and absent ordinary Read is 403.
 * Return frozen independent allowed pairs; child access does not acquire a new prerequisite for parent Read.
 */
async function readSourceContext(manager: EntityManager, resource: PermissionResourceReference,
    recipient: PermissionRecipient): Promise<PermissionReadContext> {
    try {

        // Resolve existence and physical spelling from the root owner before asking permission sources for evidence.
        const reference = {type: resource.resourceType, id: resource.resourceId};
        const roots = await getArchiveSnapshot([reference], manager);
        const actual = roots.get(archiveKey(reference));
        if (!actual) throw new APIError('Resource not found', {}, 404);

        // Logical UUID equivalence identifies the resource; downstream source DBALs need its actual stored key
        // spelling on retained text schemas. Do not discard that already-proved physical identity.
        const current = Object.freeze({...resource, resourceId: actual.root.id});

        // The manager-bound consumer uses the existing fresh dispatcher. Parent Read is not a prerequisite:
        // independently readable children remain readable, while malformed/dangling source evidence still fails.
        const result = await evaluatePermissionsOnManager(manager, {resource: current, recipient,
            context: 'ordinary', pairs: getPermissionPairs(current.resourceType)});
        if (result.status !== 'complete') throw new APIError('Permission source unavailable', {}, 503);

        // Preserve pair independence in the callback projection, then impose this adapter's ordinary Read entry.
        const allowedPairs = Object.freeze(result.results.filter(pair => pair.effectiveValue === 'allow')
            .map(pair => Object.freeze({capability: pair.capability, responsibility: pair.responsibility})));
        const context = Object.freeze({resource: current, recipient, allowedPairs});
        if (!permissionReadAllows(context, ordinaryRead)) throw new APIError('Resource Read not allowed', {}, 403);
        return context;
    } catch (error) {
        if (error instanceof APIError) throw error;
        throw new APIError('Resource read source unavailable', {}, 503, {cause: error});
    }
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
        if (!permissionReadAllows(eventContext, {capability: 'event.attachments.read', responsibility: 'use'})) {
            throw new APIError('Event attachment cards not allowed', {}, 403);
        }
        await requireEventAttachment(manager, eventContext.resource, resource);

        // Registration is source evidence, never another card prerequisite. The child's own Read is still mandatory.
        const childContext = await readSourceContext(manager, resource, eventContext.recipient);
        return action(manager, childContext);
    }).catch(resourceReadFailure);
}
