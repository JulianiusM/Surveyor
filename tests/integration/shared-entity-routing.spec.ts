
/**
 * Integrates shared entity route factories with real Express/Session HTTP, generated contracts and multipart storage.
 * Cases cover document/API address admission, scoped search, captured actors, reply preparation and request-upload
 * ownership while explicit feature callbacks keep persistence outside the component boundary. Named upload trees
 * and real middleware provide observable file/delivery effects; simulated completion is not evidence of ORM commit or rollback.
 */

import type {DriversAssignmentResultContract, MutationResultContract} from '../../src/types/shared/ApiSchemas';
import type {TestValueFactory, TestValueConsumer} from '../../src/types/tests/TestTypes';
import type {TestSharedEntityRoutingStage, SharedEntityRoutingSavedNameMime, SharedEntityRoutingCallsActorBody} from '../../src/types/tests/TestDomainTypes';
import type {ApiActor} from '../../src/types/server/ApiServerTypes';

import type {GuestFlow, GuestFlowOrganizerEntryReader} from '../../src/types/server/GuestFlowTypes';
import type {EntityBase} from '../../src/types/server/UserTypes';
import type {EntityType} from '../../src/types/shared/UtilityTypes';
import type {Request} from 'express';
import {afterEach, describe, expect, it, vi} from 'vitest';
import express from 'express';
import session from 'express-session';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs/promises';
import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';
import {attachAssignRoleRoutes, attachAssignRoutes} from '../../src/backend/middleware/assignFlowFactory';
import {createEntityHeaderUpdateRouter} from '../../src/backend/middleware/entityHeaderUpdateHandler';
import * as creation from '../../src/backend/controller/entity/creation';
import {createPreparedAccessApiRouter} from '../../src/backend/routes/api/v1/access';
import {
    createGuestFlow, createGuestFlowApiRouter, createGuestFlowRouter, createGuestFlowHeaderRouter,
    createGuestFlowGuestRouter, createPermissionResourceDocumentRouter, createPreparedOrdinaryApiRouter,
} from '../../src/backend/middleware/guestFlowFactory';
import {renderFrontendError} from '../../src/backend/middleware/frontendDocuments';
import {paramHandler} from '../../src/backend/middleware/paramHandler';
import {packingFlow} from '../../src/backend/routes/packingFlow';
import {activityFlow} from '../../src/backend/routes/activityFlow';
import {driversFlow} from '../../src/backend/routes/driversFlow';
import {eventFlow} from '../../src/backend/routes/eventFlow';
import {surveyFlow} from '../../src/backend/routes/surveyFlow';
import {ApiProblem} from '../../src/backend/modules/api/errors';
import {handleApiProblem} from '../../src/backend/modules/api/problem';
import settings from '../../src/backend/modules/settings';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {User} from '../../src/backend/modules/database/entities/user/User';
import {Guest} from '../../src/backend/modules/database/entities/user/Guest';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import * as users from '../../src/backend/modules/database/services/UserService';
import * as renderer from '../../src/backend/modules/frontendRenderer';
import * as permissionReading from '../../src/backend/modules/permissions/reading/reading';
import {prepareFileUploader} from '../../src/backend/modules/lib/files/fileCommons';
import {persistSession} from '../../src/backend/modules/lib/identity/session';
import {receiveApiUpload} from '../../src/backend/modules/api/transport';
import {createAccessLogger} from '../../src/backend/modules/lib/transport/http';
import {asyncHandler} from '../../src/backend/modules/lib/transport/asyncHandler';
import {APIError, ExpectedError} from '../../src/backend/modules/lib/errors';

const entityId = '84305c09-5386-47bc-b62d-520b8a8edbb2';
const itemId = '52a92e09-e6c5-47ce-9eea-6329be8415f4';
const cleanups: Array<TestValueFactory<Promise<void>>> = [];

/** Close registered fixtures in reverse creation order, then restore feature/settings/diagnostic spies. */
afterEach(async function disposeRoutingFixtures(): Promise<void> {
    for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
    vi.restoreAllMocks();
});

/** Exercise real HTTP, Session/context middleware, generated contracts and shared routing.
 * Feature persistence is an injected callback outside this component boundary. A supplied
 * captured actor represents prior ORM hydration; it makes no account/permission claim. */
async function routingFixture(configure: TestValueConsumer<express.Express>, capturedActor?: ApiActor, uploads = false) {

    // Only upload scenarios allocate a named workspace tree; all fixtures retain their own MemoryStore and listener.
    const temporaryRoot = path.resolve('.temp');
    let directory: string | undefined;
    if (uploads) {
        await fs.mkdir(temporaryRoot, {recursive: true});
        directory = await fs.mkdtemp(path.join(temporaryRoot, 'surveyor-shared-routing-'));
    }
    const store = new session.MemoryStore();
    const app = express();
    const server = http.createServer(app);
    cleanups.push(dispose);


    // Preserve real parser/Session lifecycle and inject only a server-selected already-captured actor when requested.
    app.use(express.json());
    app.use(session({secret: 'shared-entity-routing-fixture', store, resave: false, saveUninitialized: false}));
    if (capturedActor) {

        // This server-owned fixture models an already hydrated actor. Browser
        // headers/body never select it, and production middleware is unchanged.
        app.use(function supplyCapturedActor(req, _res, next) {
            req.apiActor = capturedActor;
            next();
        });
    }

    // Configure actual origin/upload ownership before mounting the scenario's route components and error owner.
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('The routing fixture listener has no port.');
    const origin = `http://127.0.0.1:${address.port}`;
    vi.spyOn(settings, 'value', 'get').mockReturnValue({...settings.value, rootUrl: origin,
        ...(directory ? {headerImgDir: path.relative(process.cwd(), directory)} : {})});
    configure(app);
    app.use(handleApiProblem);

    /** Supply compatible same-origin request headers, preserving explicit per-request overrides for admission tests. */
    function headers(extra: Record<string, string> = {}) {
        return {Origin: origin, 'X-Surveyor-Api-Compatibility': apiCompatibility, 'X-Surveyor-Locale': 'en', ...extra};
    }

    /** Close owned infrastructure, then verify the exact workspace fixture before removal. */
    async function dispose(): Promise<void> {
        if (server.listening) {
            server.closeAllConnections();
            await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
        }
        await new Promise<void>((resolve, reject) => store.clear(error => error ? reject(error) : resolve()));
        if (directory) {
            const actualRoot = await fs.realpath(temporaryRoot);
            const actualDirectory = await fs.realpath(directory);
            if (path.dirname(actualDirectory) !== actualRoot || !path.basename(actualDirectory).startsWith('surveyor-shared-routing-')) {
                throw new Error('Refusing to remove an unexpected shared-routing fixture directory.');
            }
            await fs.rm(actualDirectory, {recursive: true, force: true});
        }
    }

    return {origin, headers, get directory() {
            if (!directory) throw new Error('This routing fixture did not admit uploads');
            return directory;
        }};
}

/** Real multipart reception writes these request-owned bytes inside the isolated upload directory. */
function imageUpload(): FormData {
    const form = new FormData();
    form.set('image', new Blob(['shared routing upload fixture'], {type: 'image/jpeg'}), 'fixture.jpg');
    return form;
}

/** Observe known document statuses without replacing any feature's read or API error handling. */
function documentRoutingError(error: unknown, _req: express.Request, res: express.Response, next: express.NextFunction): void {

    // Built E2E retains localized SSR; this HTTP fixture needs only the original
    // error status/message and forwards unexpected failures to the real API fallback.
    if (error instanceof ExpectedError) { res.status(error.status).json({message: error.message}); return; }
    next(error);
}

/** Register real routing/transport stories whose injected feature results deliberately exclude persistence guarantees. */
describe('shared entity routing components', () => {

    /**
     * Mount each actual document flow and the Packing API flow with observable feature-read boundaries.
     * Malformed UUIDs must stop before reads with document 404 versus generated API validation; valid case aliases
     * retain each parameter loader's own resource/context projection and missing-row behavior.
     */
    it('keeps malformed document Root addresses at 404 across actual flows while JSON retains generated validation', async () => {
        const enteredRead = vi.fn(() => { throw new Error('Malformed Root address reached a feature read'); });
        const load = vi.fn(async (id: string) => id.toLowerCase() === entityId ? {id: entityId, event: {id: itemId}} : null);

        /** Mount the real route registration while keeping feature persistence
         * outside this HTTP boundary and observable if syntax admission fails. */
        function mountFlow<Type extends EntityType, Root extends EntityBase>(app: express.Express,
            flow: GuestFlow<Type, Root>): void {
            vi.spyOn(flow.config, 'loadRoot').mockImplementation(enteredRead);
            vi.spyOn(flow.config, 'withRoot').mockImplementation(enteredRead);
            vi.spyOn(flow.config, 'duplicate').mockImplementation(enteredRead);
            vi.spyOn(flow.config, 'header').mockImplementation(enteredRead);

            // Reuse actual document/header composition, including Packing's
            // preloaded path and the other features' controller-owned reads.
            const router = createGuestFlowRouter(flow);
            router.use(createGuestFlowHeaderRouter(flow));
            app.use('/' + flow.config.entityType, router);
        }

        const fixture = await routingFixture(app => {
            mountFlow(app, packingFlow);
            mountFlow(app, activityFlow);
            mountFlow(app, driversFlow);
            mountFlow(app, eventFlow);
            mountFlow(app, surveyFlow);
            app.use('/api/v1/packing-lists', createGuestFlowApiRouter(packingFlow), createGuestFlowGuestRouter(packingFlow));

            // The actual Packing renderer remains covered by built E2E. This
            // fixture observes the shared known-error boundary without SSR.
            const loaded = express.Router();
            paramHandler('id', loaded, load, 'packing');
            loaded.get('/:id', (req: Request, res) => res.json(req.resource));
            app.use('/loaded', loaded);
            const scoped = express.Router();
            paramHandler('id', scoped, undefined, 'activity');
            scoped.get('/:id', (req, res) => res.json({id: req.params.id}));
            app.use('/scoped', scoped);
            app.use(documentRoutingError);
        });

        // One listener covers each actual host/route binding; no database/schema
        // setup or repeated component build is needed for malformed addresses.
        for (const host of ['packing', 'activity', 'drivers', 'event', 'survey']) {
            for (const suffix of ['', '/guest', '/duplicate', '/header']) {
                const response = await fetch(`${fixture.origin}/${host}/not-a-uuid${suffix}`);
                expect(response.status).toBe(404);
                expect(await response.json()).toEqual({message: `${host} not found`});
            }
        }
        for (const suffix of ['/entry?view=detail', '/guest']) {
            const response = await fetch(`${fixture.origin}/api/v1/packing-lists/not-a-uuid${suffix}`, {headers: fixture.headers()});
            expect(response.status).toBe(400);
            expect((await response.json()).code).toBe('VALIDATION_FAILED');
        }
        expect(enteredRead).not.toHaveBeenCalled();

        const uppercase = entityId.toUpperCase();
        const loaded = await fetch(`${fixture.origin}/loaded/${uppercase}`);
        expect(loaded.status).toBe(200);
        expect(await loaded.json()).toEqual({packing: {id: entityId, event: {id: itemId}}, event: {id: itemId}});
        const scoped = await fetch(`${fixture.origin}/scoped/${uppercase}`);
        expect(scoped.status).toBe(200);
        expect(await scoped.json()).toEqual({id: uppercase});
        const absent = await fetch(`${fixture.origin}/loaded/${itemId}`);
        expect(absent.status).toBe(404);
        expect(await absent.json()).toEqual({message: 'packing not found'});
        const malformed = await fetch(`${fixture.origin}/loaded/not-a-uuid`);
        expect(malformed.status).toBe(404);
        await malformed.arrayBuffer();
        expect(load.mock.calls).toEqual([[uppercase], [itemId]]);
    });

    /** Verify the same ordinary entry decision through real canonical HTTP adapters and existing Session middleware. */
    it('redirects only anonymous confirmed Read denials to each canonical guest document', async () => {
        const missingId = 'b3dec6e8-d20b-4e79-8ae3-180e6da6ffbe';
        const failedId = 'd7bc89ad-6184-4e5b-807f-c43fa73d0ba1';
        const uncontrolledId = '16f0a093-9ce5-4ec1-aeef-7439e8deb2fa';
        const context = 'fixture-anonymous-context';
        const refused = {kind: 'denied', status: 403, messageKey: 'api:errors.FORBIDDEN'} as const;
        const admittedRead = vi.spyOn(permissionReading, 'readPermissionResourceEntry').mockImplementation(async ({resource}) => {
            if (resource.resourceId === missingId) throw new APIError('Resource not found', {}, 404);
            if (resource.resourceId === failedId) throw new APIError('Private failure detail', {}, 503);
            if (resource.resourceId === uncontrolledId) throw new APIError('Profile control changed', {}, 403);
            return resource.resourceId === itemId ? {kind: 'render'} : refused;
        });
        vi.spyOn(packingFlow.config, 'loadRoot').mockResolvedValue(Object.assign(new PackingList(), {id: entityId}));
        vi.spyOn(users, 'getProfilesForUser').mockResolvedValue([]);
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(renderer, 'renderFrontend').mockImplementation(async (res, _url, state) => {
            res.json(state.eventEntry ?? {entry: state.pageEntry, guest: state.guestEntry ?? null});
        });

        /** Mount the same route factories as the release; only the held read and final renderer are controlled. */
        function mountFlow<Type extends EntityType, Root extends EntityBase>(app: express.Express,
            flow: GuestFlow<Type, Root>, apiBase: string, organizer?: GuestFlowOrganizerEntryReader): void {
            app.use(`/${flow.config.entityType}`, createPermissionResourceDocumentRouter(flow, organizer), renderFrontendError);
            app.use(`/api/v1/${apiBase}`, createPreparedOrdinaryApiRouter(flow, organizer));
        }

        const organizer = vi.fn<GuestFlowOrganizerEntryReader>(async () => ({entry: refused, guest: null}));
        const anonymous = await routingFixture(app => {
            mountFlow(app, packingFlow, 'packing-lists');
            mountFlow(app, driversFlow, 'drivers-lists');
            mountFlow(app, activityFlow, 'activity-plans');
            mountFlow(app, eventFlow, 'events', organizer);

            // Context by itself gives a valid existing anonymous Session generation, without a principal or Profile.
            app.get('/fixture/anonymous-context', asyncHandler(async function initializeAnonymous(req, res) {
                req.session.frontendContext = context;
                req.session.frontendCsrfToken = 'fixture-anonymous-csrf';
                await persistSession(req.session);
                res.sendStatus(204);
            }));
        });

        for (const [host, collection] of [['packing', 'packing-lists'], ['drivers', 'drivers-lists'],
            ['activity', 'activity-plans'], ['event', 'events']]) {
            const target = `/${host}/${entityId}/guest`;
            const document = await fetch(`${anonymous.origin}/${host}/${entityId}?locale=de`, {redirect: 'manual'});
            expect(document.status).toBe(302);
            expect(document.headers.get('Location')).toBe(`${target}?locale=de`);
            expect(document.headers.get('Cache-Control')).toBe('private, no-store');
            expect(document.headers.has('Set-Cookie')).toBe(false);
            const entry = await fetch(`${anonymous.origin}/api/v1/${collection}/${entityId}/entry?view=detail`,
                {headers: anonymous.headers()});
            expect(entry.status).toBe(200);
            expect(await entry.json()).toEqual({entry: {kind: 'redirect', url: target, notice: null}, guest: null});
            expect(entry.headers.has('Set-Cookie')).toBe(false);
        }

        const initialized = await fetch(`${anonymous.origin}/fixture/anonymous-context`);
        expect(initialized.status).toBe(204);
        const cookie = initialized.headers.get('Set-Cookie')?.split(';')[0];
        if (!cookie) throw new Error('Missing initialized anonymous Session cookie');
        const opaqueToken = 'Opaque +&/?#';
        const tokenQuery = new URLSearchParams({regToken: opaqueToken});
        const eventEntry = `/api/v1/events/${entityId}/entry?view=detail`;
        const existingSession = await fetch(`${anonymous.origin}${eventEntry}&${tokenQuery}`,
            {headers: anonymous.headers({Cookie: cookie, 'X-Surveyor-Context': context})});
        const eventGuest = `/event/${entityId}/guest?${tokenQuery}`;
        expect(await existingSession.json()).toEqual({entry: {kind: 'redirect', url: eventGuest, notice: null}, guest: null});
        expect(existingSession.headers.has('Set-Cookie')).toBe(false);
        const copiedEvent = await fetch(`${anonymous.origin}/event/${entityId}?${tokenQuery}&locale=de`,
            {headers: {Cookie: cookie}, redirect: 'manual'});
        expect(copiedEvent.status).toBe(302);
        expect(copiedEvent.headers.get('Location')).toBe(`${eventGuest}&locale=de`);
        expect(copiedEvent.headers.get('Cache-Control')).toBe('private, no-store');
        expect(copiedEvent.headers.get('Referrer-Policy')).toBe('no-referrer');
        expect(copiedEvent.headers.has('Set-Cookie')).toBe(false);
        expect(admittedRead.mock.calls.at(-1)?.[1]).toMatchObject({recognized: true, identity: {frontendContext: context}});

        const oversizedEvent = await fetch(`${anonymous.origin}/event/${entityId}?regToken=${'x'.repeat(257)}&locale=de`, {redirect: 'manual'});
        expect(oversizedEvent.status).toBe(302);
        expect(oversizedEvent.headers.get('Location')).toBe(`/event/${entityId}/guest?locale=de`);
        expect(oversizedEvent.headers.get('Referrer-Policy')).toBe('no-referrer');

        const publicEntry = {entry: {kind: 'render'}, guest: null};
        for (const [id, status, result] of [[itemId, 200, publicEntry],
            [missingId, 404, {entry: {kind: 'denied', status: 404, messageKey: 'event.notFound'}, guest: null}],
            [uncontrolledId, 403, {entry: refused, guest: null}]] as const) {
            const document = await fetch(`${anonymous.origin}/event/${id}?${tokenQuery}`, {redirect: 'manual'});
            expect(document.status).toBe(status);
            expect(await document.json()).toEqual(result);
            const entry = await fetch(`${anonymous.origin}/api/v1/events/${id}/entry?view=detail&${tokenQuery}`,
                {headers: anonymous.headers()});
            expect(entry.status).toBe(200);
            expect(await entry.json()).toEqual(result);
        }
        const failedDocument = await fetch(`${anonymous.origin}/event/${failedId}`, {redirect: 'manual'});
        expect(failedDocument.status).toBe(503);
        expect(await failedDocument.text()).not.toContain('Private failure detail');
        const failedEntry = await fetch(`${anonymous.origin}/api/v1/events/${failedId}/entry?view=detail`, {headers: anonymous.headers()});
        expect(failedEntry.status).toBe(500);
        expect(await failedEntry.json()).toMatchObject({code: 'INTERNAL_ERROR'});

        // A private Event's anonymous organizer visit needs the same identity entry. Public Read alone cannot admit organizer.
        const organizerDocument = await fetch(`${anonymous.origin}/event/${entityId}/admin?${tokenQuery}&locale=de`, {redirect: 'manual'});
        expect(organizerDocument.status).toBe(302);
        expect(organizerDocument.headers.get('Location')).toBe(`${eventGuest}&locale=de`);
        expect(organizerDocument.headers.get('Cache-Control')).toBe('private, no-store');
        expect(organizerDocument.headers.get('Referrer-Policy')).toBe('no-referrer');
        const organizerEntry = await fetch(`${anonymous.origin}/api/v1/events/${entityId}/entry?view=admin&${tokenQuery}`,
            {headers: anonymous.headers()});
        expect(await organizerEntry.json()).toEqual({entry: {kind: 'redirect', url: eventGuest, notice: null}, guest: null});
        const publicOrganizer = await fetch(`${anonymous.origin}/event/${itemId}/admin`, {redirect: 'manual'});
        expect(publicOrganizer.status).toBe(403);
        expect(await publicOrganizer.json()).toEqual({entry: refused, guest: null});
        const publicOrganizerEntry = await fetch(`${anonymous.origin}/api/v1/events/${itemId}/entry?view=admin`, {headers: anonymous.headers()});
        expect(await publicOrganizerEntry.json()).toEqual({entry: refused, guest: null});

        const signedIn: ApiActor = {context: null, auth: {user: Object.assign(new User(), {id: 7})}};
        const authenticated = await routingFixture(app => mountFlow(app, eventFlow, 'events'), signedIn);
        for (const profile of [undefined, Object.assign(new Profile(), {id: itemId})]) {
            if (profile) {
                signedIn.auth = {guest: Object.assign(new Guest(), {id: entityId})};
                signedIn.profile = profile;
            }
            const document = await fetch(`${authenticated.origin}/event/${entityId}?${tokenQuery}`, {redirect: 'manual'});
            expect(document.status).toBe(403);
            expect(await document.json()).toEqual({entry: refused, guest: null});
            const entry = await fetch(`${authenticated.origin}${eventEntry}&${tokenQuery}`, {headers: authenticated.headers()});
            expect(entry.status).toBe(200);
            expect(await entry.json()).toEqual({entry: refused, guest: null});
        }
    });

    /**
     * Receive real multipart files through production uploaders with authored extension/MIME controls.
     * Deliberate allocation and disk-stream failures must produce private-safe internal diagnostics, separately from
     * malformed/media input rejection; accepted bytes remain observable only in this fixture's upload directory.
     */
    it('classifies actual multipart/media rejection separately from failed storage and allocation', async () => {
        const diagnostics = vi.spyOn(console, 'error').mockImplementation(() => {});
        const fixture = await routingFixture(app => {
            const directory = settings.value.headerImgDir;
            const ordinary = prepareFileUploader(directory).single('image');

            // Replace the allocation hook alone; the production uploader still classifies the resulting error.
            const allocationFault = prepareFileUploader(directory, true, true,
                async () => { throw new Error('Private database allocation detail'); }).single('proof');

            // A directory at the actual allocated filename makes the real disk
            // stream fail without changing host permissions or a shared folder.
            const storageFault = prepareFileUploader(directory, true, true,
                async (_req, filename) => { await fs.mkdir(filename); }).single('proof');

            // Each handler retains actual multipart reception and Problem conversion before its inert feature result.
            for (const [route, upload] of [['/ordinary', ordinary], ['/allocation', allocationFault], ['/storage', storageFault]] as const) {
                app.post(route, asyncHandler(async function uploadFixture(req, res) {
                    await receiveApiUpload(req, res, upload);
                    res.json({changed: true});
                }));
            }

            const media = prepareFileUploader(directory, true, true).single('file');
            app.post('/media', asyncHandler(async function receiveReviewedMedia(req, res) {
                await receiveApiUpload(req, res, media);
                res.json({name: req.file?.filename, mime: req.file?.mimetype});
            }));
        }, undefined, true);

        // Cross extension and declared MIME without changing platform permissions or a shared upload root.
        for (const [filename, mime, status] of [
            ['image.JPG', 'image/jpeg', 200], ['image.png', 'image/png', 200], ['image.gif', 'image/gif', 200],
            ['proof.pdf', 'application/pdf', 200], ['image.svg', 'image/svg+xml', 400],
            ['forged.txt', 'image/png', 400], ['unknown.png', 'application/octet-stream', 400],
        ] as const) {
            const form = new FormData();
            form.set('file', new Blob(['retained upload bytes'], {type: mime}), filename);
            const result = await fetch(fixture.origin + '/media', {method: 'POST', body: form});
            expect(result.status, filename).toBe(status);
            if (status === 200) {
                const saved = await result.json() as SharedEntityRoutingSavedNameMime;
                expect(saved.mime).toBe(mime);
                expect(path.extname(saved.name)).toBe(path.extname(filename).toLowerCase());
                expect(await fs.readFile(path.join(fixture.directory, saved.name), 'utf8')).toBe('retained upload bytes');
            } else {
                expect(await result.json()).toMatchObject({code: 'UPLOAD_INVALID'});
            }
        }
        expect(await fs.readdir(fixture.directory)).toHaveLength(4);

        // Parser rejection and real storage failures have different status/category boundaries and privacy requirements.
        const malformed = await fetch(fixture.origin + '/ordinary', {method: 'POST',
            headers: {'Content-Type': 'multipart/form-data'}, body: 'Missing boundary'});
        expect(malformed.status).toBe(400);
        expect(await malformed.json()).toMatchObject({code: 'UPLOAD_INVALID'});
        for (const route of ['/allocation', '/storage']) {
            const form = new FormData();
            form.set('proof', new Blob(['fixture'], {type: 'application/pdf'}), 'fixture.pdf');
            const reply = await fetch(fixture.origin + route, {method: 'POST', body: form});
            expect(reply.status).toBe(500);
            const problem = await reply.json();
            expect(problem).toMatchObject({code: 'INTERNAL_ERROR', requestId: expect.any(String)});
            expect(JSON.stringify(problem)).not.toContain(fixture.directory);
            expect(JSON.stringify(problem)).not.toContain('Private database');
            expect(diagnostics).toHaveBeenCalledWith('[api]', expect.objectContaining({requestId: problem.requestId,
                category: 'UploadStorageError'}));
        }
        expect(JSON.stringify(diagnostics.mock.calls)).not.toContain(fixture.directory);
        expect(JSON.stringify(diagnostics.mock.calls)).not.toContain('Private database');

        expect((await fs.readdir(fixture.directory, {withFileTypes: true})).filter(entry => entry.isFile())).toHaveLength(4);
    });

    /**
     * Feed successful, provider-error and missing URLs through the actual access logger on real HTTP completion.
     * Require secret redaction while preserving method, nonsecret path/query spelling, status and elapsed-time diagnostics.
     */
    it('keeps full Morgan request diagnostics with only secrets redacted on success, error and missing routes', async () => {
        const logs: string[] = [];
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const fixture = await routingFixture(app => {
            app.use(createAccessLogger({stream: {write(value: string) { logs.push(value); }}}));
            app.get('/users/reset-password/:token', (_req, res) => { res.json({changed: true}); });
            app.get('/users/oidc/callback', (_req, _res, next) => { next(new Error('Controlled provider failure')); });
            app.use((_req, res) => { res.status(404).send('Missing'); });
        });

        // Observe completed Morgan output for each transport outcome rather than calling the formatter directly.
        for (const [route, expected] of [
            ['/users/reset-password/private?next=%2fevent%2Fpublic&locale=de',
                '/users/reset-password/[REDACTED]?next=%2fevent%2Fpublic&locale=de'],
            ['/users/oidc/callback?code=private-code&state=private-state&scope=openid',
                '/users/oidc/callback?code=[REDACTED]&state=[REDACTED]&scope=openid'],
            ['/guest/visible-id/login/private-cap/unmatched?retained=a+b',
                '/guest/visible-id/login/[REDACTED]/unmatched?retained=a+b'],
        ] as const) {
            const reply = await fetch(fixture.origin + route);
            await reply.text();
            await vi.waitFor(() => expect(logs.some(line => line.includes('GET ' + expected))).toBe(true));
        }
        expect(logs.join('')).not.toContain('private');
        expect(logs.join('')).toContain('200');
        expect(logs.join('')).toContain('500');
        expect(logs.join('')).toContain('404');
        expect(logs.every(line => line.includes(' ms'))).toBe(true);
    });

    /**
     * Send searches through the real scoped router/limiter with one explicit server-captured actor.
     * Changed context and undeclared identity selectors must stop before the injected projection or budget spending;
     * admitted searches preserve actor identity, decoded query and the shared remaining-count progression.
     */
    it('admits and validates scoped searches before spending the shared limiter budget', async () => {
        const actor: ApiActor = {context: null, auth: {user: Object.assign(new User(), {id: 7})},
            profile: Object.assign(new Profile(), {id: entityId, userId: 7})};
        const search = vi.spyOn(creation, 'searchPreparedCreationProfiles').mockResolvedValue([]);
        const fixture = await routingFixture(app => app.use('/api/v1', createPreparedAccessApiRouter()), actor);
        const url = `${fixture.origin}/api/v1/access/creation-profiles/packing`;
        const headers = fixture.headers({'Content-Type': 'application/json'});
        const body = JSON.stringify({query: 'Camp'});
        const first = await fetch(url, {method: 'POST', headers, body});
        expect(first.status).toBe(200);
        expect(await first.json()).toEqual([]);
        const remaining = Number(first.headers.get('ratelimit-remaining'));
        expect(first.headers.get('ratelimit-limit')).toBe('120');

        // Neither stale context nor an undeclared actor selector may spend the
        // admitted search budget or reach the scoped business projection.
        const changed = await fetch(url, {method: 'POST', headers: {...headers, 'X-Surveyor-Context': 'obsolete-context'}, body});
        expect(changed.status).toBe(409);
        expect((await changed.json()).code).toBe('SESSION_CONTEXT_CHANGED');
        expect(changed.headers.get('ratelimit-remaining')).toBeNull();
        const invalid = await fetch(url, {method: 'POST', headers, body: JSON.stringify({query: 'Camp', profileId: itemId})});
        expect(invalid.status).toBe(400);
        expect((await invalid.json()).code).toBe('VALIDATION_FAILED');
        expect(invalid.headers.get('ratelimit-remaining')).toBeNull();
        expect(search).toHaveBeenCalledTimes(1);


        // A later valid search alone consumes the next unit and reaches the same held-admission boundary.
        const accepted = await fetch(url, {method: 'POST', headers, body});
        expect(accepted.status).toBe(200);
        expect(await accepted.json()).toEqual([]);
        expect(Number(accepted.headers.get('ratelimit-remaining'))).toBe(remaining - 1);
        expect(search).toHaveBeenCalledTimes(2);
        for (const [type, admission, query] of search.mock.calls) {
            expect(type).toBe('packing');
            expect(admission).toMatchObject({sessionId: expect.any(String), identity: {}});
            expect(query).toBe('Camp');
        }
    });

    /**
     * Read the real anonymous Packing creation entry with submitted destination/Event hints.
     * Only the login return destination may be disclosed; no selected Event, authority context or Session cookie is created.
     */
    it('registers the real guest flow create-entry without creating a session or exposing Event context', async () => {
        const fixture = await routingFixture(app => app.use('/api/v1/packing-lists', createGuestFlowApiRouter(packingFlow)));
        const destination = `/packing/${entityId}/duplicate`;
        const query = new URLSearchParams({returnTo: destination, eventId: itemId});
        const response = await fetch(`${fixture.origin}/api/v1/packing-lists/create-entry?${query}`);
        expect(response.status).toBe(200);
        expect(response.headers.get('cache-control')).toBe('private, no-store');
        expect(response.headers.get('set-cookie')).toBeNull();
        expect(await response.json()).toEqual({entry: {kind: 'redirect',
                url: `/users/login?next=${encodeURIComponent(destination)}`,
                notice: {kind: 'info', messageKey: 'auth.accountRequired'}}, context: null, selectedEvent: null});
    });

    /**
     * Verify that transport cleans invalid multipart uploads and leaves an image handed to the controller
     * with that owner's existing commit and cleanup decisions.
     */
    it('cleans invalid creation uploads and leaves an admitted Activity image with its owner', async () => {
        const actor: ApiActor = {context: null, auth: {user: Object.assign(new User(), {id: 7})},
            profile: Object.assign(new Profile(), {id: entityId, userId: 7})};
        let calls = 0;
        let retainedPath: string | undefined;
        const flow = createGuestFlow({...activityFlow.config,

            /** Model a controller-owned failure after successful transport admission. */
            async create(_input, file, captured) {
                expect(captured).toBe(actor);
                calls++;
                retainedPath = file?.path;
                throw new ApiProblem('FORBIDDEN');
            },
        });
        const fixture = await routingFixture(app => app.use('/api/v1/activity-plans', createGuestFlowApiRouter(flow)), actor, true);
        const invalidForm = imageUpload();
        invalidForm.set('data', '{invalid json');
        const invalid = await fetch(`${fixture.origin}/api/v1/activity-plans`, {
            method: 'POST', headers: fixture.headers(), body: invalidForm});
        expect(invalid.status).toBe(400);
        await invalid.arrayBuffer();
        expect(calls).toBe(0);
        await expect.poll(() => fs.readdir(fixture.directory)).toEqual([]);


        // An admitted upload belongs to the configured controller, including when delivery fails.
        const form = imageUpload();
        form.set('data', JSON.stringify({title: 'Plan', description: '', startDate: '2026-10-26', endDate: '2026-10-26',
            eventId: null, slots: [], permissions: {policies: [], groups: []}}));
        const laterFailure = await fetch(`${fixture.origin}/api/v1/activity-plans`, {
            method: 'POST', headers: fixture.headers(), body: form});
        expect(laterFailure.status).toBe(403);
        expect((await laterFailure.json()).code).toBe('FORBIDDEN');
        expect(calls).toBe(1);
        expect(retainedPath).toBeDefined();
        expect(await fs.readFile(retainedPath!, 'utf8')).toBe('shared routing upload fixture');
    });

    /**
     * Exercise real role-assignment admission with stale context, an unknown identity field and a valid role command.
     * Rejected requests never enter the feature callback; success receives only decoded input and the captured anonymous actor.
     */
    it('rejects changed context and invalid assignment input before invoking a feature operation', async () => {
        const calls: Array<SharedEntityRoutingCallsActorBody> = [];
        const fixture = await routingFixture(app => {
            const router = express.Router();
            attachAssignRoleRoutes(router, {
                path: '/:planId/slots/:slotId/self-assignment', entityParameter: 'planId', itemParameter: 'slotId',
                requireProfile: false,
                command: {operation: 'setActivityAssignment', delivery: 'invariant', result: {changed: true},

                    /** Retain only the admitted actor/body, leaving assignment persistence outside this route-component fixture. */
                    async execute({actor, body}) { calls.push({actor, body}); }},
            });
            app.use('/api/v1/activity-plans', router);
        });
        const url = `${fixture.origin}/api/v1/activity-plans/${entityId}/slots/${itemId}/self-assignment`;
        const changed = await fetch(url, {method: 'PUT', headers: fixture.headers({'Content-Type': 'application/json',
                'X-Surveyor-Context': 'not-the-captured-context'}), body: JSON.stringify({assigned: 'invalid'})});
        expect((await changed.json()).code).toBe('SESSION_CONTEXT_CHANGED');
        expect(changed.status).toBe(409);
        expect(calls).toEqual([]);

        // Unknown identity fields must fail generated decoding before a domain
        // callback can treat submitted data as its captured server actor.
        const invalid = await fetch(url, {method: 'PUT', headers: fixture.headers({'Content-Type': 'application/json'}),
            body: JSON.stringify({assigned: true, profileId: itemId})});
        expect(invalid.status).toBe(400);
        expect((await invalid.json()).code).toBe('VALIDATION_FAILED');
        expect(calls).toEqual([]);


        // The invariant reply is fixed by the route declaration; no feature result or browser actor claim replaces it.
        const accepted = await fetch(url, {method: 'PUT', headers: fixture.headers({'Content-Type': 'application/json'}),
            body: JSON.stringify({assigned: true, role: 'Cook'})});
        expect(accepted.status).toBe(200);
        expect(await accepted.json()).toEqual({changed: true});
        expect(calls).toHaveLength(1);
        expect(calls[0]).toMatchObject({body: {assigned: true, role: 'Cook'}, actor: {context: null, profile: null}});
        expect(calls[0].actor.auth).toBeUndefined();
    });

    /**
     * Use the actual transactional-delivery adapter with an explicit actor and a feature completion counter.
     * Invalid reply preparation must reject before that counter advances; a valid retry preserves the same actor/result.
     * Completion here is a simulated callback boundary, without a database transaction or commit.
     */
    it('passes the captured profile and prepares Drivers replies before a feature reports successful completion', async () => {
        const actor: ApiActor = {context: null, auth: {user: Object.assign(new User(), {id: 7})},
            profile: Object.assign(new Profile(), {id: entityId, userId: 7})};
        const result: DriversAssignmentResultContract = {
            listId: entityId, itemId, selfAssigned: true, assignedCount: 1, maxAssignees: 2};
        const observedActors: ApiActor[] = [];
        let validReply = false;
        let completed = 0;
        const fixture = await routingFixture(app => {
            const router = express.Router();
            attachAssignRoutes(router, {
                path: '/:listId/items/:itemId/self-assignment', entityParameter: 'listId', itemParameter: 'itemId',
                requireProfile: true,
                assign: {operation: 'assignDriversItem', delivery: 'transaction',

                    /** Prepare the selected valid/invalid reply before acknowledging modeled feature completion. */
                    async execute(input, prepare) {
                        observedActors.push(input.actor);

                        // A controller transaction can still reject preparation.
                        // Completion here models that callback boundary, not a DB commit.
                        prepare(validReply ? result : {...result, listId: 'invalid-uuid'});
                        completed++;
                    }},
                unassign: {operation: 'unassignDriversItem', delivery: 'transaction',

                    /** Supply the matching removal receipt required by registration; this scenario invokes only assignment. */
                    async execute(_input, prepare) { prepare({...result, selfAssigned: false}); }},
            });
            app.use('/api/v1/drivers-lists', router);
        }, actor);
        const url = `${fixture.origin}/api/v1/drivers-lists/${entityId}/items/${itemId}/self-assignment`;
        const rejected = await fetch(url, {method: 'PUT', headers: fixture.headers()});
        expect(rejected.status).toBe(500);
        expect((await rejected.json()).code).toBe('INTERNAL_ERROR');
        expect(completed).toBe(0);
        expect(observedActors).toEqual([actor]);


        // Change only the modeled reply evidence; the same route/actor must now complete once.
        validReply = true;
        const accepted = await fetch(url, {method: 'PUT', headers: fixture.headers()});
        expect(accepted.status).toBe(200);
        expect(await accepted.json()).toEqual(result);
        expect(completed).toBe(1);
        expect(observedActors[1]).toBe(actor);
    });

    /**
     * Drive actual header upload preflight, controller rejection and acknowledged success followed by invalid reply delivery.
     * Bytes must not precede preflight, rejected-operation bytes are removed, and acknowledged completion retains its path.
     * This tests the adapter's local ownership flag; no injected hook establishes persistent image replacement or rollback.
     */
    it('keeps upload preflight, rejected-byte cleanup and successful image retention in the shared header routes', async () => {
        let stage: TestSharedEntityRoutingStage = 'preflight';
        let calls = 0;
        let acceptedPath: string | undefined;
        const fixture = await routingFixture(app => {
            const router = express.Router();
            createEntityHeaderUpdateRouter(router, {
                parameter: 'listId', uploadOperation: 'uploadPackingHeader', deleteOperation: 'deletePackingHeader',
                requireProfile: false,

                /** Reject the first stage before multipart reception; later stages pass this unchanged preflight boundary. */
                async admitUpload() { if (stage === 'preflight') throw new ApiProblem('FORBIDDEN'); },
                command: {receipt: 'after-write',

                    /** Observe the received path, reject the selected stage or acknowledge completion with deliberately invalid delivery evidence. */
                    async execute({file}) {
                        calls++;
                        acceptedPath = file?.path;
                        if (stage === 'reject-operation') throw new ApiProblem('FORBIDDEN');

                        // Deliberately invalid feature evidence exercises real response
                        // validation after the unchanged operation success boundary.
                        return {changed: 'invalid'} as unknown as MutationResultContract;
                    }},
            });
            app.use('/api/v1/packing-lists', router);
        }, undefined, true);
        const url = `${fixture.origin}/api/v1/packing-lists/${entityId}/header`;
        const denied = await fetch(url, {method: 'PUT', headers: fixture.headers(), body: imageUpload()});
        expect(denied.status).toBe(403);
        await denied.arrayBuffer();
        expect(calls).toBe(0);
        expect(await fs.readdir(fixture.directory)).toEqual([]);


        // The feature rejection happens after reception but before the adapter's success acknowledgement.
        stage = 'reject-operation';
        const rejected = await fetch(url, {method: 'PUT', headers: fixture.headers(), body: imageUpload()});
        expect(rejected.status).toBe(403);
        await rejected.arrayBuffer();
        expect(calls).toBe(1);
        await expect.poll(() => fs.readdir(fixture.directory)).toEqual([]);


        // A returned operation result transfers retention before later generated reply validation can fail.
        stage = 'completed-operation';
        const invalidReply = await fetch(url, {method: 'PUT', headers: fixture.headers(), body: imageUpload()});
        expect(invalidReply.status).toBe(500);
        expect((await invalidReply.json()).code).toBe('INTERNAL_ERROR');
        expect(calls).toBe(2);
        expect(acceptedPath).toBeDefined();
        expect(await fs.readFile(acceptedPath!, 'utf8')).toBe('shared routing upload fixture');
        expect(await fs.readdir(fixture.directory)).toHaveLength(1);
    });
});
