/**
 * Composes shared entity document, creation, detail, header and guest-identity transport from finite feature hooks.
 * The same flow supplies native documents and typed entry reads while each feature retains existence,
 * authorization, copy/creation policy and receipt timing. Upload ownership and identity completion
 * stay explicit; page reads neither create an identity nor consume Event registration capabilities.
 */

import type {GuestEntryContract, GuestRegistrationInputContract, MutationResultContract} from '../../types/shared/ApiSchemas';
import type {EntityDetailView, EntityRouteView, GuestFlow, GuestFlowConfig, GuestFlowCreateEntry, GuestFlowResponse, GuestFlowResourceEntry,
    GuestFlowSchemas, GuestFlowParsedInput, GuestFlowDocumentEntryReader, GuestFlowOrganizerEntryReader} from '../../types/server/GuestFlowTypes';
import {Router, type Request} from 'express';
import {getAccountPageEntry, registerGuestWithSession} from '../controller/userController';
import {safeFrontendReturn} from '../../common/lib/frontendIdentity';
import {captureApiActor, captureApiSessionAdmission, prepareGuestIdentityReplies, requireApiContext} from '../modules/api/session';
import type {ApiSessionAdmissionEvidence} from '../../types/server/ApiServerTypes';
import {ApiProblem} from '../modules/api/errors';
import {contractValidator} from '../modules/api/contracts';
import {
    decodeApiMultipartData, executePreparedJson, prepareValidatedJson, receiveApiUpload, sendPreparedJson,
    sendStoredApiBinary, sendValidatedJson, validateOperationRequest,
} from '../modules/api/transport';
import {asyncHandler} from '../modules/lib/transport/asyncHandler';
import {prepareFileUploader, removeImage} from '../modules/lib/files/fileCommons';
import {getResource} from '../modules/lib/util';
import settings from '../modules/settings';
import {renderFrontend} from '../modules/frontendRenderer';
import {applyPageEntry, bootstrap} from './frontendDocuments';
import {createHeaderHandler, createPermissionHeaderHandler} from './entityHeaderDownloadHandler';
import {paramHandler} from './paramHandler';
import {getIdentityAdmission} from './identityAdmission';
import type {ApiOperationId, ApiResponseBody, ApiSuccessStatus, PreparedApiJsonResponse} from '../../types/shared/ApiTypes';
import type {RegistrationEmailDelivery} from '../../types/server/IdentityTypes';

import type {SessionLike, PermissionResourceReference} from '../../types/server/PermissionTypes';

import {APIError} from '../modules/lib/errors';
import {ordinaryPermissionSession, readPermissionHeaderPath, readPermissionResourceEntry} from '../modules/permissions/reading/reading';
import type {EntityBase} from '../../types/server/UserTypes';
import type {EntityType} from '../../types/shared/UtilityTypes';


/** Keep the existing host-relative detail and guest paths and carry an Event token only as return context. */
function resourcePageUrl(type: EntityType, id: string, view: EntityRouteView, token?: string): string {
    const path = `/${type}/${encodeURIComponent(id)}${view === 'detail' ? '' : `/${view}`}`;
    return type === 'event' && token && contractValidator('EventDeadlineReturnToken')(token)
        ? `${path}?${new URLSearchParams({regToken: token})}` : path;
}

/** An existing browser Session can still be anonymous; only admitted identity distinguishes the guest handoff. */
function anonymousVisitor(actor: SessionLike): boolean {
    return !actor.auth?.user && !actor.auth?.guest && !actor.profile;
}

/** Resolve ordinary Read before offering the shared identity entry for an anonymous visitor. */
export async function readPermissionPageEntry(resource: PermissionResourceReference, actor: SessionLike,
    admission?: ApiSessionAdmissionEvidence, regToken?: string): Promise<GuestFlowResourceEntry> {
    const type = resource.resourceType;
    try {
        const entry = await readPermissionResourceEntry({resource, session: ordinaryPermissionSession(actor)}, admission);

        // An authenticated visitor without a selected Profile still has only public Read,
        // but must keep the authenticated outcome instead of entering guest registration.
        if (entry.kind === 'denied' && entry.status === 403 && anonymousVisitor(actor)) {
            return {entry: {kind: 'redirect', url: resourcePageUrl(type, resource.resourceId, 'guest', regToken), notice: null}, guest: null};
        }
        return {entry, guest: null};
    } catch (error) {
        if (!(error instanceof APIError) || error.status !== 403 && error.status !== 404) throw error;
        return {entry: {kind: 'denied', status: error.status,
            messageKey: error.status === 404 ? `${type}.notFound` : 'api:errors.FORBIDDEN'}, guest: null};
    }
}

/** Share ordinary, explicit guest and authorized organizer entry across direct documents and browser navigation. */
function createPermissionResourceEntryReader<Type extends EntityType, Root extends EntityBase>(flow: GuestFlow<Type, Root>,
    organizerEntry?: GuestFlowOrganizerEntryReader): GuestFlowDocumentEntryReader {
    return async function readEntry(id, view, actor, admission, token) {
        if (view === 'guest') return flow.readResourceEntry(id, view, actor, token);

        // Anonymous organizers reach the identity offer only on ordinary Read denial. Signed-in organizers
        // retain their existing entry checks, while publicly readable Events still require coordination.
        if (view !== 'admin' || anonymousVisitor(actor)) {
            const resource = {resourceType: flow.config.entityType, resourceId: id};
            const ordinary = await readPermissionPageEntry(resource, actor, admission, token);
            if (view !== 'admin' || ordinary.entry.kind !== 'render') return ordinary;
        }
        if (!organizerEntry) throw new ApiProblem('FORBIDDEN');
        return organizerEntry(id, ordinaryPermissionSession(actor, admission));
    };
}

/**
 * Bind canonical entry, detail and header reads to one host's generated operations. Ordinary
 * content uses common permission admission. An explicit guest entry uses its existing minimal
 * guest projection, independently of the ordinary document and its data and write operations.
 */
export function createPreparedOrdinaryApiRouter<Type extends EntityType, Root extends EntityBase>(
    flow: GuestFlow<Type, Root>, organizerEntry?: GuestFlowOrganizerEntryReader): Router {
    const {entityType, parameter, operations, ordinaryDetail} = flow.config;
    const router = Router();
    const resourcePath = `/:${parameter}`;
    const readEntry = createPermissionResourceEntryReader(flow, organizerEntry);

    /** Admit the original actor and generated intent before running the same entry reader as documents. */
    router.get(`${resourcePath}/entry`, asyncHandler(async function getOrdinaryEntry(request, response) {
        const admission = captureApiSessionAdmission(request);
        const actor = await requireApiContext(request, response);
        validateOperationRequest(request, operations.resourceEntry.operation);
        const id = String(request.params[parameter]);

        const token = typeof request.query.regToken === 'string' ? request.query.regToken : undefined;
        const result = await readEntry(id, request.query.view as EntityRouteView, actor, admission, token);
        operations.resourceEntry.send(request, response, result);
    }));

    /** Admit direct detail independently and deliver only its feature owner's current view. */
    router.get(resourcePath, asyncHandler(async function getOrdinaryDetail(request, response) {
        const admission = captureApiSessionAdmission(request);
        await requireApiContext(request, response);
        validateOperationRequest(request, operations.detail.operation);
        if (request.query.view === 'admin') throw new ApiProblem('FORBIDDEN');
        const view = await ordinaryDetail(String(request.params[parameter]), admission, request.query);
        operations.detail.send(request, response, view);
    }));

    /** Apply the same ordinary Read to the confined header bytes. */
    router.get(`${resourcePath}/header`, asyncHandler(async function getOrdinaryHeader(request, response) {
        const admission = captureApiSessionAdmission(request);
        const actor = await requireApiContext(request, response);
        validateOperationRequest(request, operations.header);
        const resource = {resourceType: entityType, resourceId: String(request.params[parameter])};
        const storedPath = await readPermissionHeaderPath({resource, session: ordinaryPermissionSession(actor, admission)});
        await sendStoredApiBinary(request, response, operations.header, 200, settings.value.headerImgDir, storedPath);
    }));

    return router;
}

/** Bind one generated operation to its exact result type for shared HTTP delivery. */
export function guestFlowResponse<Operation extends ApiOperationId, Status extends ApiSuccessStatus<NoInfer<Operation>>>(
    operation: Operation, status: Status): GuestFlowResponse<ApiResponseBody<Operation, Status>> {
    return {
        operation,

        /** Capture this operation's validated immutable reply at the feature-selected preparation point without sending it. */
        prepare(request, result) { return prepareValidatedJson(request, operation, status, result); },

        /** Deliver this operation's already authorized projection, retaining the shared validator and optional conditional-read ETag. */
        send(request, response, result, etag) { sendValidatedJson(request, response, operation, status, result, etag); },
    };
}

/**
 * Bind shared creation/guest/detail entry to one feature's existing reads and authority.
 * This flow creates no identities, writes no rows and changes no transaction boundary;
 * document delivery and client navigation consume exactly the same page composition.
 */
export function createGuestFlow<Type extends EntityType, Root extends EntityBase>(
    config: GuestFlowConfig<Type, Root>): GuestFlow<Type, Root> {

    /** Account-only entry admits the exact requested return before reading Event labels. */
    async function readCreateEntry(actor: SessionLike, returnTo?: unknown,
        eventId?: unknown, admission?: ApiSessionAdmissionEvidence): Promise<GuestFlowCreateEntry<GuestFlowSchemas[Type]['context']>> {
        if (config.readPreparedCreateEntry) {
            if (!admission) throw new ApiProblem('INTERNAL_ERROR');
            return config.readPreparedCreateEntry(admission, returnTo, eventId);
        }
        const target = safeFrontendReturn(returnTo ?? `/${config.entityType}/create`);
        const entry = getAccountPageEntry(actor, '/users/login', target);

        // The standalone Survey form owns its static creation context.
        if (entry.kind !== 'render') return {entry, context: null};
        if (!config.formContext) throw new ApiProblem('INTERNAL_ERROR');
        return {entry, context: config.formContext()};
    }

    /** Guest commands expose only the existing public identity and retain their ordinary read. */
    async function readGuestEntry(id: string): Promise<GuestEntryContract> {
        const root = await config.loadRoot(id);
        if (!root) throw new ApiProblem('NOT_FOUND');
        return {id: root.id, title: root.title};
    }

    /**
     * Preserve existence, public guest entry and protected page admission in that order.
     * Each feature retains its existing snapshot and controller authority; navigation
     * tokens are carried as opaque values and never consumed by a read.
     */
    async function readResourceEntry(id: string, view: EntityRouteView, actor: SessionLike,
        regToken?: string): Promise<GuestFlowResourceEntry> {
        return config.withRoot(id, /** Project entry admission without exposing a
         * missing root. Guest entry precedes linked-event policy; ordinary and
         * administration views retain their independent feature checks. */
            async function readEntry(root, manager): Promise<GuestFlowResourceEntry> {

                // Missing roots do not reveal an owner, title, settings or related rows.
                if (!root) return {entry: {kind: 'denied', status: 404, messageKey: `${config.entityType}.notFound`}, guest: null};
                const resourceId = config.detailAddress === 'stored' ? root.id : id;

                // Guest entry intentionally precedes linked-event admission. A current
                // profile returns to detail without registering or consuming a token.
                if (view === 'guest') {
                    return actor.profile ? {entry: {kind: 'redirect', url: resourcePageUrl(config.entityType, resourceId, 'detail', regToken), notice: null}, guest: null}
                        : {entry: {kind: 'render'}, guest: {id: config.guestAddress === 'stored' ? root.id : id, title: root.title}};
                }

                const admission = await config.pageAdmission(root, actor, manager);
                if (admission === 'guest') {
                    return {entry: {kind: 'redirect', url: resourcePageUrl(config.entityType, resourceId, 'guest', regToken), notice: null}, guest: null};
                }
                if (admission === 'event-registration-required') {
                    return {entry: {kind: 'denied', status: 400, messageKey: `${config.entityType}.eventRegistrationRequired`}, guest: null};
                }

                // Event administration retains its separate controller method grant.
                if (view === 'admin' && config.adminAdmission && !await config.adminAdmission(root, actor, manager)) {
                    return {entry: {kind: 'denied', status: 403, messageKey: 'api:errors.FORBIDDEN'}, guest: null};
                }
                return {entry: {kind: 'render'}, guest: null};
            });
    }

    return {config, readCreateEntry, readResourceEntry, readGuestEntry};
}

/**
 * Create the common document route surface for one configured entity. Feature
 * routers append only their own outputs/extensions; Vue remains the renderer.
 */
export function createGuestFlowRouter<Type extends EntityType, Root extends EntityBase>(flow: GuestFlow<Type, Root>,
    readDocumentEntry?: GuestFlowDocumentEntryReader): Router {
    const {config} = flow;
    const router = Router();

    // Every document address is admitted before a strict Root lookup. Packing
    // alone retains its existing preload; other features keep their own reads.
    paramHandler(config.parameter, router, config.document.preload ? config.loadRoot : undefined, config.entityType);

    /** Packing retains its preloaded canonical ID; other documents retain requested addressing. */
    function documentResourceId(request: Request): string {
        return config.document.preload ? getResource(request, config.entityType).id : String(request.params[config.parameter]);
    }

    /** Admit the account before seeding feature form data in the shared Vue document. */
    router.get('/create', asyncHandler(async function renderCreation(request, response) {

        // Bootstrap owns locale/feedback; the flow owns login/context composition.
        const admission = captureApiSessionAdmission(request);
        const state = await bootstrap(request);
        const form = await flow.readCreateEntry(await captureApiActor(request), request.originalUrl, request.query.eventId, admission);
        if (await applyPageEntry(request, response, state, form.entry)) return;
        config.document.seedCreate(state, form);
        await renderFrontend(response, request.originalUrl, state);
    }));

    /** Render a controller-authorized copy without creating an entity or identity. */
    router.get(`/:${config.parameter}/duplicate`, asyncHandler(/** Seed the document
     * from the feature's duplication grant and error adapter, without applying
     * account-only creation admission to this read. */
        async function renderDuplicate(request, response) {
            const admission = captureApiSessionAdmission(request);
            const state = await bootstrap(request);
            try {

                // Duplication has its own controller grant; it never inherits detail
                // admission or the account-only creation POST requirement.
                const result = await config.duplicate(documentResourceId(request), await captureApiActor(request), request.query.eventId, admission);
                config.document.seedDuplicate(state, result);
            } catch (error) {
                throw config.document.duplicateError ? config.document.duplicateError(error) : error;
            }
            if (config.document.duplicatePageEntry) state.pageEntry = {kind: 'render'};
            await renderFrontend(response, request.originalUrl, state);
        }));

    const views: Array<EntityRouteView> = config.document.admin ? ['detail', 'guest', 'admin'] : ['detail', 'guest'];
    for (const view of views) {
        const suffix = view === 'detail' ? '' : `/${view}`;

        /** Registered intent survives Express's equivalent case/slash spellings. */
        router.get(`/:${config.parameter}${suffix}`, asyncHandler(async function renderResource(request, response) {
            const admission = captureApiSessionAdmission(request);
            const state = await bootstrap(request);
            const token = typeof request.query.regToken === 'string' ? request.query.regToken : undefined;
            const actor = await captureApiActor(request);
            const id = documentResourceId(request);
            const result = readDocumentEntry ? await readDocumentEntry(id, view, actor, admission, token)
                : await flow.readResourceEntry(id, view, actor, token);

            // Event seeds its entry envelope; other entities seed only guest data.
            if (config.document.seedResource) config.document.seedResource(state, result);

            // An identity offer depends on the original actor, and may carry opaque Event return context.
            if (readDocumentEntry && view !== 'guest' && result.entry.kind === 'redirect') {
                response.set('Cache-Control', 'private, no-store');
                if (config.entityType === 'event' && token) response.set('Referrer-Policy', 'no-referrer');
            }
            if (await applyPageEntry(request, response, state, result.entry)) return;
            if (!config.document.seedResource) state.guestEntry = result.guest ?? undefined;
            await renderFrontend(response, request.originalUrl, state);
        }));
    }

    return router;
}

/** Bind final normalized ordinary and organizer documents to the existing route and guest-entry owner. */
export function createPermissionResourceDocumentRouter<Type extends EntityType, Root extends EntityBase>(flow: GuestFlow<Type, Root>,
    organizerEntry?: GuestFlowOrganizerEntryReader): Router {
    const router = createGuestFlowRouter(flow, createPermissionResourceEntryReader(flow, organizerEntry));
    paramHandler('headerId', router, undefined, flow.config.entityType);
    router.get('/:headerId/header', createPermissionHeaderHandler(flow.config.entityType));
    return router;
}

/** Append shared header delivery after a domain's own document error adapter. */
export function createGuestFlowHeaderRouter<Type extends EntityType, Root extends EntityBase>(flow: GuestFlow<Type, Root>): Router {
    const router = Router();

    // Headers use a different parameter name but the same document UUID/404
    // boundary; the controller remains the sole reader and grant owner.
    paramHandler('headerId', router, undefined, flow.config.entityType);
    router.get('/:headerId/header', createHeaderHandler(flow.config.header));
    return router;
}

/**
 * Bind version-one creation and Duplicate to the same flow as the corresponding documents.
 * Shared transport retains input validation, upload ownership and prepared reply delivery.
 */
export function createPermissionCreationApiRouter<Type extends EntityType, Root extends EntityBase>(flow: GuestFlow<Type, Root>): Router {
    const {config} = flow;
    const router = Router();
    const operations = config.operations;
    const resourcePath = `/:${config.parameter}`;
    const upload = prepareFileUploader(settings.value.headerImgDir).single('image');

    /** Return the same account/form admission used by the document adapter. */
    router.get('/create-entry', asyncHandler(async function getCreateEntry(request, response) {

        // Context protection precedes generated query validation and public projection.
        const admission = captureApiSessionAdmission(request);
        const actor = await requireApiContext(request, response);
        validateOperationRequest(request, operations.createEntry.operation);
        operations.createEntry.send(request, response, await flow.readCreateEntry(actor, request.query.returnTo, request.query.eventId, admission));
    }));

    if (operations.createContext && config.readCreateContext) {
        const context = operations.createContext;
        const readContext = config.readCreateContext;

        /** Expose initial form definitions only to the existing account workflow. */
        router.get('/create-context', asyncHandler(async function getCreateContext(request, response) {

            // Preserve profile-first transport diagnostics before account business admission.
            const actor = await requireApiContext(request, response, true);
            validateOperationRequest(request, context.operation);
            context.send(request, response, readContext(actor));
        }));
    }

    if (operations.events && config.searchEvents) {
        const events = operations.events;
        const search = config.searchEvents;

        /** Delegate Event discovery to the feature's already authorized picker operation. */
        router.get('/events', asyncHandler(async function searchEvents(request, response) {

            // The existing operation validates scope/labels; the factory only delivers it.
            const admission = captureApiSessionAdmission(request);
            const actor = await requireApiContext(request, response, true);
            validateOperationRequest(request, events.operation);
            events.send(request, response, await search(request.query, actor, admission));
        }));
    }

    /** Preserve each controller's real image ownership and receipt/commit lifecycle. */
    router.post('/', asyncHandler(/** Admit creation before allocating uploads,
     * validate the complete multipart contract, and retain each feature's image
     * ownership and receipt stage through success or uncertain completion. */
        async function createResource(request, response) {

            // Reject nonaccounts before multipart processing allocates a temporary file.
            const admission = captureApiSessionAdmission(request);
            const actor = await requireApiContext(request, response, true);
            config.requireCreation(actor);
            let imageOwned = false;
            try {

                // Identity admission precedes disk writes. The generated operation
                // validates the entire multipart data object before domain parsing.
                await receiveApiUpload(request, response, upload);
                validateOperationRequest(request, operations.create.operation, body => decodeApiMultipartData(body, request.file));
                if (config.creation.imageOwnership === 'controller-entry') imageOwned = true;
                const input = (request.body as GuestFlowParsedInput<Type>).data;

                const {operationResult: result, prepared} = await executePreparedJson(
                    (data: GuestFlowSchemas[Type]['created']) => operations.create.prepare(request, data),
                    prepare => config.create(input, request.file, actor, {prepare}, admission));
                imageOwned = true;
                if (config.creation.location) response.location(`${config.apiPath}/${encodeURIComponent(result.id)}`);

                // Normalized creation prepares its reply before committing. Survey keeps its own delivery boundary.
                if (config.creation.receipt === 'controller') sendPreparedJson(request, response, prepared!);
                else operations.create.send(request, response, result);
            } finally {

                // Retain bytes after the configured controller entry or
                // successful return. Otherwise cleanup removes this request path;
                // the local flag does not establish rollback after uncertain persistence.
                if (!imageOwned && request.file) removeImage(request.file.path);
            }
        }));

    /** Duplicate reads use separate authorization before delivering copied form data. */
    router.get(`${resourcePath}/duplicate`, asyncHandler(async function getDuplicate(request, response) {
        const admission = captureApiSessionAdmission(request);
        const actor = await requireApiContext(request, response, config.profiles.duplicate);
        validateOperationRequest(request, operations.duplicate.operation);
        operations.duplicate.send(request, response, await config.duplicate(String(request.params[config.parameter]), actor,
            request.query.eventId, admission));
    }));
    return router;
}

/** Bind the existing read and lifecycle owners for hosts that use them. */
export function createGuestFlowApiRouter<Type extends EntityType, Root extends EntityBase>(flow: GuestFlow<Type, Root>): Router {
    const {config} = flow;
    const operations = config.operations;
    const resourcePath = `/:${config.parameter}`;
    const router = Router();
    router.use(createPermissionCreationApiRouter(flow));

    /** Return only page admission and the intentionally public guest envelope. */
    router.get(`${resourcePath}/entry`, asyncHandler(async function getResourceEntry(request, response) {

        // Generated validation fixes intent and address before the shared snapshot read.
        const actor = await requireApiContext(request, response);
        validateOperationRequest(request, operations.resourceEntry.operation);
        const view = request.query.view as EntityRouteView;
        operations.resourceEntry.send(request, response, await flow.readResourceEntry(String(request.params[config.parameter]), view, actor,
            typeof request.query.regToken === 'string' ? request.query.regToken : undefined));
    }));

    /** Read protected detail through the feature controller before conditional delivery. */
    router.get(resourcePath, asyncHandler(async function getResource(request, response) {

        // Each operation declares its identity prerequisite; the method owner still
        // admits every private field before conditional delivery can produce a 304.
        const actor = await requireApiContext(request, response, config.profiles.detail);
        validateOperationRequest(request, operations.detail.operation);
        const result = await config.detail(String(request.params[config.parameter]), actor,
            request.query.view as EntityDetailView | undefined, request.query);
        operations.detail.send(request, response, result.data, result.etag);
    }));

    /** Serve only a controller-admitted stored image through the confined binary adapter. */
    router.get(`${resourcePath}/header`, asyncHandler(async function getHeader(request, response) {

        // Event's public method transport remains distinct from other profile-only reads.
        const actor = await requireApiContext(request, response, config.profiles.header);
        validateOperationRequest(request, operations.header);
        const storedPath = await config.header(String(request.params[config.parameter]), actor);
        await sendStoredApiBinary(request, response, operations.header, 200, settings.value.headerImgDir, storedPath);
    }));

    /** Delete through existing ownership/transaction operations and deliver their original receipt. */
    router.delete(resourcePath, asyncHandler(/** Delegate permanent deletion after
     * its own profile/input admission, preserving the feature-selected receipt
     * preparation stage instead of treating archival as deletion authority. */
        async function deleteResource(request, response) {

            // Desired lifecycle state and permanent deletion remain different operations.
            const actor = await requireApiContext(request, response, config.deletion.profile);
            validateOperationRequest(request, operations.remove.operation);

            // Existing Activity deletion prepares invariant bytes before business
            // admission; Drivers/Survey retain their controller-owned preparation.
            const {operationResult: result, prepared} = await executePreparedJson(
                (data: MutationResultContract) => operations.remove.prepare(request, data),
                function removeResource(prepare) {
                    if (config.deletion.receipt === 'before-command') prepare({changed: true});
                    return config.remove(String(request.params[config.parameter]), actor, prepare);
                });
            if (config.deletion.receipt === 'after-success') operations.remove.send(request, response, result);
            else sendPreparedJson(request, response, prepared!);
        }));

    return router;
}

/**
 * Register actual guest endpoints for one feature through the identity owner.
 * This is shared route creation and completion, not five copied wrappers in auth.
 */
export function createGuestFlowGuestRouter<Type extends EntityType, Root extends EntityBase>(flow: GuestFlow<Type, Root>): Router {
    const {config} = flow;
    const router = Router();
    const route = `/:${config.parameter}/guest`;

    /** Expose the public registration title after generated address/context validation. */
    router.get(route, asyncHandler(async function getGuestEntry(request, response) {

        // This read neither authenticates a guest nor creates a stored Session.
        await requireApiContext(request, response);
        validateOperationRequest(request, config.operations.guest.operation);
        config.operations.guest.send(request, response, await flow.readGuestEntry(String(request.params[config.parameter])));
    }));

    /** Complete the same guest identity transaction for every configured feature. */
    router.post(route, asyncHandler(/** Validate old-context evidence before public
     * title lookup, preserve the admitted destination/capability, and deliver the
     * identity owner's committed session and preprepared SMTP outcome. */
        async function registerGuest(request, response) {

            // Validate old-context evidence and the declared command before public title lookup.
            await requireApiContext(request, response);
            const operation = config.operations.registerGuest;
            validateOperationRequest(request, operation);
            const entry = await flow.readGuestEntry(String(request.params[config.parameter]));
            const body = request.body as GuestRegistrationInputContract;

            // All five entry flows share one client budget. Optional recovery mail
            // reserves its independent budget before identity/token writes begin.
            await getIdentityAdmission().guestCreation(request, response);
            if (body.email) await getIdentityAdmission().mail(request, response, body.email);
            const token = config.entityType === 'event' && typeof request.query.regToken === 'string'
                ? `?${new URLSearchParams({regToken: request.query.regToken})}` : '';
            const next = `/${config.entityType}/${entry.id}${token}`;

            /** Capture both SMTP outcomes before the existing identity transaction commits. */
            function prepareGuestReply(staged: Request['session'], personalLink: string): Record<RegistrationEmailDelivery, PreparedApiJsonResponse> {
                return prepareGuestIdentityReplies(request, staged, personalLink, operation);
            }

            // Only the existing identity operation creates/adopts Session state.
            // Returning to an Event never consumes a registration capability here.
            const committed = await registerGuestWithSession(body.username, body.email ?? undefined, request,
                {frontend: true, next, context: request.apiActor!.context, prepareResult: prepareGuestReply});
            request.session = committed.session;
            sendPreparedJson(request, response, committed.result);
        }));
    return router;
}
