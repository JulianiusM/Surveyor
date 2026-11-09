/** Admit actual actors and ordinary resource reads on coherent snapshots before any content or binary delivery callback. */

import type {EntityManager} from 'typeorm';
import type {
    CapturedPermissionReader, CapturedPermissionResourceRead, PermissionActorReadAction, PermissionReadContext,
    PermissionResourceReadAction, PermissionResourceReadRequest, SessionLike, PermissionPair, PermissionRecipient,
    PermissionResourceReference,
} from '../../../types/PermissionTypes';

import {APIError} from '../lib/apiError';
import {archiveKey} from '../archive/policy';
import {
    getArchiveSnapshot, getPreparedRootHeader, RootIdentityScopeError,
} from '../database/services/EntityLifecycleService';
import {getProfileReferences} from '../database/services/UserService';
import {normalizePermissionResource} from '../database/services/PermissionStorageService';
import {PermissionStorageScopeError} from '../database/services/PermissionStorageScopeError';
import {PermissionReadAdmissionError} from '../database/services/PermissionReadAdmissionError';
import {withPermissionReadSnapshot} from '../database/services/PermissionReadSnapshotService';
import {
    assertPermissionAdministrationControl, capturePermissionAdministrationSession,
    permissionAdministrationRecipient,
} from './administration';
import {getPermissionPairs} from './catalogue';
import {evaluatePermissionsOnManager} from './evaluator';
import {sameUuid} from '../lib/util';
import {samePermissionPair} from './resolution';

const ordinaryRead: PermissionPair = Object.freeze({capability: 'resource.read', responsibility: 'use'});

/** Capture exact identities before a read can wait; partial identity is never treated as anonymous permission. */
function captureResourceRead(request: PermissionResourceReadRequest): CapturedPermissionResourceRead {
    const resource = Object.freeze(normalizePermissionResource(request.resource));
    return Object.freeze({resource, ...captureReader(request.session)});
}

/** Share actor capture across point outputs and discovery; a partial identity is never anonymous. */
function captureReader(actor: SessionLike): CapturedPermissionReader {
    const identified = !!(actor.auth?.user || actor.auth?.guest || actor.profile);
    if (!identified) {
        return Object.freeze({session: Object.freeze({}),
            recipient: Object.freeze({accountKind: 'anonymous' as const, profileId: null})});
    }
    const session = capturePermissionAdministrationSession(actor);
    return Object.freeze({session, recipient: Object.freeze(permissionAdministrationRecipient(session))});
}

/** Compare one exact independently resolved capability/responsibility, without inventing prerequisite grants. */
export function permissionReadAllows(context: PermissionReadContext, pair: PermissionPair): boolean {
    return context.allowedPairs.some(allowed => samePermissionPair(allowed, pair));
}

/** Revalidate real Profile control and complete current resource sources before any source-content callback. */
async function readContext(manager: EntityManager, captured: CapturedPermissionResourceRead): Promise<PermissionReadContext> {
    try {
        await assertReaderControl(manager, captured);
        return await readSourceContext(manager, captured.resource, captured.recipient);
    } catch (error) {
        if (error instanceof APIError) throw error;
        throw new APIError('Resource read source unavailable', {}, 503, {cause: error});
    }
}

/** Revalidate source-owned control on the held snapshot without imposing ordinary resource entry. */
async function assertReaderControl(manager: EntityManager, captured: CapturedPermissionReader): Promise<void> {
    if (!manager.queryRunner?.isTransactionActive) throw new APIError('Resource read snapshot unavailable', {}, 503);
    if (captured.recipient.profileId !== null) {
        const facts = await getProfileReferences(manager, [captured.recipient.profileId]);
        assertPermissionAdministrationControl(captured.session, facts);
    }
}

/** Admit discovery identity before its authorized SQL, sharing point reads' snapshot/control owner. */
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

/** Read complete current sources for an actor already admitted on this held snapshot, without repeating identity admission. */
async function readSourceContext(manager: EntityManager, resource: PermissionResourceReference,
    recipient: PermissionRecipient): Promise<PermissionReadContext> {
    try {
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

/** Run one ordinary resource output on a fresh admitted snapshot, invoking its actual source owner only after Read.
 * This pre-cutover feature does not replace active legacy routes, add a fallback or grant administrative/retained entry. */
export function withPermissionResourceRead<Result>(request: PermissionResourceReadRequest,
    action: PermissionResourceReadAction<Result>): Promise<Result> {
    return withPermissionReadSnapshot(async (manager, captured) => {
        const context = await readContext(manager, captured);

        // Information projection remains the source owner's job, using independent allowed pairs on this same manager.
        // The callback's own validation errors remain its errors; no business rejection becomes a source absence.
        return action(manager, context);
    }, () => captureResourceRead(request)).catch(resourceReadFailure);
}

/** Binary delivery consumes this internal path only after current ordinary Read, including anonymous Everyone.
 * Header-edit authority and comparison baselines do not grant the bytes. No storage path belongs in a JSON DTO. */
export function readPermissionHeaderPath(request: PermissionResourceReadRequest): Promise<string> {
    return withPermissionResourceRead(request, async (manager, context) => {
        const header = await getPreparedRootHeader(manager, {type: context.resource.resourceType, id: context.resource.resourceId});
        if (!header) throw new APIError('No image available', {}, 404);
        return header;
    });
}

/** Keep snapshot/source infrastructure failure distinct from a denied resource and the output owner's own validation. */
function resourceReadFailure(error: unknown): never {
    if (error instanceof PermissionReadAdmissionError || error instanceof RootIdentityScopeError || error instanceof PermissionStorageScopeError
        || error && typeof error === 'object'
        && ('driverError' in error || 'name' in error && error.name === 'CannotExecuteNotConnectedError')) {
        throw new APIError('Resource read snapshot unavailable', {}, 503, {cause: error});
    }
    throw error;
}

/** Match the real child relationship without exposing content or treating incomplete physical identity as absence. */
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

/** Read one known Event attachment after Event Read, attachment-card Read and independent child Read on one snapshot.
 * This point adapter is not a collection filter: paginated discovery must authorize before counting or LIMIT. */
export function withPermissionEventAttachmentRead<Result>(eventRequest: PermissionResourceReadRequest,
    child: PermissionResourceReference, action: PermissionResourceReadAction<Result>): Promise<Result> {
    if (eventRequest.resource.resourceType !== 'event') throw new TypeError('An actual Event read request is required');
    const resource = Object.freeze(normalizePermissionResource(child));
    return withPermissionResourceRead(eventRequest, async function readAttachment(manager, eventContext) {
        if (!permissionReadAllows(eventContext, {capability: 'event.attachments.read', responsibility: 'use'})) {
            throw new APIError('Event attachment cards not allowed', {}, 403);
        }
        await requireEventAttachment(manager, eventContext.resource, resource);

        // Registration is source evidence, never another card prerequisite. The child's own Read is still mandatory.
        const childContext = await readSourceContext(manager, resource, eventContext.recipient);
        return action(manager, childContext);
    }).catch(resourceReadFailure);
}
