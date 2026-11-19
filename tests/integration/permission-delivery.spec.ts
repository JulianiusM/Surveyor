/**
 * Exercises prepared permission-controlled private header/proof delivery through real HTTP and ORM sources.
 * An owned Express listener uses the configured database Session store, production actor capture, shared
 * normalized guards and existing private binary/problem transports. A finite fixture endpoint persists
 * only the preselected real account Profiles; it is not production login or an authority stub. Header
 * cases distinguish registered broad Event inheritance, named access and explicit anonymous child Read.
 * Proof cases retain only the actual invoice recipient after Event Read loss and reject recorder/owner
 * shortcuts. Exact bytes, no-store metadata, path confinement and private error bodies are asserted.
 * Owned temporary directories/settings/listeners and guarded database lifetime are restored after cases;
 * this controlled server exposes prepared handlers without activating later production routes or UI.
 */

import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import session from 'express-session';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import type {PermissionResourceReference, PermissionHeaderTarget, PermissionStoredDecision} from '../../src/types/server/PermissionTypes';

import {createPermissionHeaderHandler} from '../../src/backend/middleware/entityHeaderDownloadHandler';
import {createPreparedOrdinaryApiRouter} from '../../src/backend/middleware/guestFlowFactory';
import {createPreparedAccessApiRouter} from '../../src/backend/routes/api/v1/access';
import {activityFlow} from '../../src/backend/routes/activityFlow';
import {driversFlow} from '../../src/backend/routes/driversFlow';
import {createPreparedEventApiRouter} from '../../src/backend/routes/api/v1/events';
import {createPreparedEventDocumentRouter} from '../../src/backend/routes/event';
import {packingFlow} from '../../src/backend/routes/packingFlow';
import {surveyFlow} from '../../src/backend/routes/surveyFlow';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {apiCompatibility} from '../../src/backend/modules/api/deployment';
import {readFrontendSessionMetadata, rotateFrontendSessionContext} from '../../src/backend/modules/lib/identity/frontendSession';
import {readPreparedPermissionOwnContributions} from '../../src/backend/controller/entity/access';
import {readPreparedPermissionOwnInvoiceProof} from '../../src/backend/controller/eventPoolController';
import {createGuest, createSessionStore} from '../../src/backend/modules/database/services/UserService';
import type {EventCreatedRegistrationLinkContract, EventParticipantsContract, EventRegistrationDateBaselineContract, EventThingsToDoContract, FinanceViewContract,
    EventRegistrationReviewCommandContract, NormalizedPermissionAccessEditorContract, NormalizedPermissionChangeReviewContract,
    NormalizedPermissionOwnContributionsContract, PreparedEventRegistrationLinksContract} from '../../src/types/shared/ApiSchemas';
import {handleApiProblem} from '../../src/backend/modules/api/problem';
import {sendStoredApiBinary} from '../../src/backend/modules/api/transport';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {Guest} from '../../src/backend/modules/database/entities/user/Guest';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {EventInvoicePool} from '../../src/backend/modules/database/entities/event/EventInvoicePool';
import {EventInvoice} from '../../src/backend/modules/database/entities/event/EventInvoice';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {getPreparedRootHeader, getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/EntityAdminService';
import {readPermissionHeaderBaseline, savePermissionHeader} from '../../src/backend/modules/entityHeader';
import {persistSession} from '../../src/backend/modules/lib/identity/session';
import {asyncHandler} from '../../src/backend/modules/lib/transport/asyncHandler';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {readPermissionPolicyEdit} from '../../src/backend/modules/permissions/delivery/access';
import settings from '../../src/backend/modules/settings';
import {persistIntegrationPermissionSession, persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';
import {observeQuery, pauseAfterQuery, requireQueryAttempt} from '../support/queryScheduling';

const reading: PermissionStoredDecision = {capability: 'resource.read', responsibility: 'use', value: 'allow'};
let ownedDirectory: string;
let headerDirectory: string;
let proofDirectory: string;
let originalHeaderDirectory: string;
let originalProofDirectory: string;

/**
 * Persist a genuine requested root with the supplied owner and optional actual Event association.
 * Use the universal root repository and fresh identity while retaining fixed title/private description
 * and dates needed by the supported fixture hosts. Return only the permission reference; no compatibility
 * mask, synthetic evaluator result or general parent access is added.
 */
async function resource(owner: Profile, type: PermissionResourceReference['resourceType'], eventId?: string): Promise<PermissionResourceReference> {
    const row = await getRootRepository(AppDataSource.manager, type).save({id: randomUUID(), title: 'Private delivery fixture',
        description: 'Private delivery description', owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03',
        ...(eventId ? {event: {id: eventId}} : {})});
    return {resourceType: type, resourceId: row.id};
}

/**
 * Persist explicit personal/audience decisions through the existing canonical/compiled source writer.
 * Declare the target Profile only for personal policies and pass the held manager into the real decision operation.
 * The later HTTP handler still captures its own actor and reads current stored authority; fixture writes
 * never replace those checks or establish browser login.
 */
async function write(reference: PermissionResourceReference, target: PermissionHeaderTarget, cells: readonly PermissionStoredDecision[]): Promise<void> {
    await withLockedPermissionWrite(reference, target.kind === 'personal' ? [target.profileId] : [],

        /**
         * Persist the fixture's explicit target decisions through the supplied real locked transaction manager.
         * Personal Profile locks were declared before entry; audience targets need no invented Profile identifier.
         * Return the actual canonical/compiled write promise so fixture authority is stored atomically rather than
         * substituting later HTTP actor capture, qualification or source-reader results.
         */
        manager =>
            writePermissionDecisions(manager, reference, target, cells));
}

/**
 * Start an owned loopback Express server using the configured Session store and prepared delivery handlers.
 * The supplied fixed Profile roster alone may seed Session identity through the fixture POST; binary reads
 * then use production actor/source/transport owners. Return its origin, real cookie helper and closure.
 * The caller must await responses and close this listener; no production route, login or normalized cutover
 * is installed by this disposable server.
 */
async function deliveryServer(profiles: readonly Profile[]) {

    // Own one real Session store and listener; only the fixed Profile roster may seed identity for these delivery requests.
    const store = createSessionStore(AppDataSource.manager);
    const app = express();
    app.use(session({secret: 'permission-delivery-owned-fixture', resave: false, saveUninitialized: false, store}));
    app.use(express.json());
    app.post('/fixture-session/:profileId', asyncHandler(

        /**
         * Seed this owned server's real Session only for a Profile found in its supplied finite account roster.
         * Reject an unknown or uncontrolled selection before assigning identity, then await the original Session save
         * before returning the empty successful response. This fixture route provides real cookie/store
         * evidence without replacing later actor rehydration or acting as a production authentication flow.
         */
        async (req, res) => {

            // Only this server-owned finite roster can be seeded; browser data never supplies controller facts.
            const profile = profiles.find(candidate => candidate.id === req.params.profileId);
            if (!profile || (!profile.user && !profile.guest)) { res.status(404).end(); return; }
            req.session.auth = profile.user ? {user: profile.user} : {guest: profile.guest};
            if (req.query.withoutProfile !== '1') req.session.profile = profile;
            if (req.query.rotate === '1') rotateFrontendSessionContext(req.session);
            await persistSession(req.session);
            const {context, csrfToken} = readFrontendSessionMetadata(req.session, req.sessionID);
            if (context) res.set('X-Surveyor-Context', context);
            if (csrfToken) res.set('X-CSRF-Token', csrfToken);
            res.status(204).end();
        }));

    // Bind prepared reads to the owned listener. Production action admission and binary delivery remain shared.
    app.use('/api/v1', createPreparedAccessApiRouter());
    app.use('/events', createPreparedEventApiRouter());
    app.use('/event', createPreparedEventDocumentRouter());
    app.use('/activity-plans', createPreparedOrdinaryApiRouter(activityFlow));
    app.use('/packing-lists', createPreparedOrdinaryApiRouter(packingFlow));
    app.use('/drivers-lists', createPreparedOrdinaryApiRouter(driversFlow));
    app.use('/surveys', createPreparedOrdinaryApiRouter(surveyFlow));
    app.get('/packing/:headerId/header', createPermissionHeaderHandler('packing'));
    app.get('/contributions', asyncHandler(

        /** Deliver the real prepared contribution response from the request's configured Session. */
        async (req, res) => {
            const contributions = await readPreparedPermissionOwnContributions(captureApiSessionAdmission(req));
            res.set('Cache-Control', 'private, no-store').json(contributions);
        }));
    app.get('/contributions/pools/:poolId/invoices/:invoiceId/proof', asyncHandler(

        /**
         * Deliver the actual retained proof selected from the prepared view. The server rechecks current stored
         * Session, ownership and file confinement before the common private binary transport receives a path.
         */
        async (req, res) => {
            const proof = await readPreparedPermissionOwnInvoiceProof(
                {poolId: String(req.params.poolId), invoiceId: String(req.params.invoiceId)}, captureApiSessionAdmission(req));
            await sendStoredApiBinary(req, res, 'getEventInvoiceProof', 200, settings.value.invoiceDir, proof);
        }));
    app.use(handleApiProblem);

    // Allocate a loopback ephemeral listener and derive its actual origin rather than assuming a reusable application port.
    const server = http.createServer(app);
    await new Promise<void>(

        /**
         * Start the owned HTTP server on an ephemeral loopback port and resolve when its real listen callback fires.
         * The enclosing helper derives origin from server.address only after this Promise completes.
         * This executor preserves the existing listener startup behavior and adds no retry, synthetic port or separate error handling.
         */
        resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Delivery fixture listener missing');
    const origin = `http://127.0.0.1:${address.port}`;

    /**
     * POST the selected predeclared Profile to this owned server's finite Session fixture endpoint.
     * Require its actual successful response and return the Express Set-Cookie value for later HTTP requests.
     * Missing cookies reject rather than manufacturing a signed value; the seed remains distinct from a
     * production authentication flow and cannot select an arbitrary database identity.
     */
    async function seedSession(profile: Profile, withoutProfile = false) {
        const suffix = withoutProfile ? '?withoutProfile=1' : '';
        const response = await fetch(`${origin}/fixture-session/${profile.id}${suffix}`, {method: 'POST'});
        expect(response.status).toBe(204);
        const value = response.headers.get('set-cookie')?.split(';', 1)[0];
        const context = response.headers.get('x-surveyor-context');
        const csrfToken = response.headers.get('x-csrf-token');
        if (!value || !context || !csrfToken) throw new Error('Fixture Session transport evidence missing');
        return {cookie: value, context, csrfToken};
    }

    /** Return the actual cookie for existing fixtures which use a binary or retained-own transport. */
    async function cookie(profile: Profile): Promise<string> {
        return (await seedSession(profile)).cookie;
    }

    /**
     * Close this owned HTTP listener and its connections after the caller has awaited its response bodies.
     * Await server.close and let the guarded database fixture own Session rows and temporary-file cleanup.
     * The listener helper touches no unrelated process. The caller still owns fixture
     * cleanup and must not treat listener closure as proof that an interrupted response succeeded.
     */
    async function close(): Promise<void> {
        server.closeAllConnections();
        await new Promise<void>(

            /**
             * Await the owned listener's close after closing its connections and forward the actual closure error.
             * Database and Session lifetime stay with the integration fixture.
             */
            (resolve, reject) => server.close(

                /**
                 * Forward the actual listener-close completion into its surrounding Promise.
                 * Reject the supplied close error or acknowledge success without touching the database pool.
                 */
                error => error ? reject(error) : resolve()));
    }
    return {origin, cookie, seedSession, close};
}

/**
 * Consume the supplied actual HTTP response and require the exact independent expected Buffer.
 * Status must be success and Cache-Control private,no-store before byte equality is checked.
 * A returned filesystem path or empty response cannot stand in for delivered content; request and
 * body-read errors remain real test failures.
 */
async function expectBytes(response: Response, expected: Buffer): Promise<void> {
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(Buffer.from(await response.arrayBuffer())).toEqual(expected);
}

/**
 * Consume a rejected HTTP response and require its exact expected status and private Problem transport.
 * Inspect the complete body for absence of the supplied content sentinel, owned filesystem root and
 * escaped-file name. This guards both authority and confinement failures without exposing storage paths
 * or treating denial status alone as evidence that private bytes stayed hidden.
 */
async function expectDenied(response: Response, status: number, secret: string): Promise<void> {
    expect(response.status).toBe(status);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('content-type')).toContain('application/problem+json');
    const body = await response.text();
    expect(body).not.toContain(secret);
    expect(body).not.toContain(ownedDirectory);
    expect(body).not.toContain('outside-secret.bin');
}

/**
 * Register prepared normalized binary-delivery scenarios using actual private files, source rows and an owned loopback server.
 * The cases establish real Session cookies from a finite fixture roster, then require header or retained-own
 * invoice-proof bytes only through their qualified production guards and existing binary transport.
 * Surrounding hooks own the temporary directories and schema; each case closes its listener and no production route is activated.
 */
describe('staged normalized actual binary delivery', () => {
    /** Rotate the real stored Session after transport admits the same Profile and starts its ordinary read snapshot. */
    it('rejects a rotated stored Session before prepared ordinary HTTP reads reach Profile or resource sources', withIntegrationDatabaseFixture(async function staleOrdinarySession() {
        const owner = await persistIntegrationProfile();
        const event = await resource(owner, 'event');
        const eventPath = `/events/${event.resourceId}`;
        const paths = [`${eventPath}/entry?view=detail`, eventPath, `${eventPath}/header`, `${eventPath}/entry?view=admin`,
            `${eventPath}?view=admin`, `${eventPath}/participants`, `${eventPath}/things-to-do`, `${eventPath}/finance/organizer`];
        for (const [type, route] of [['activity', 'activity-plans'], ['drivers', 'drivers-lists'], ['packing', 'packing-lists'],
            ['survey', 'surveys']] as const) {
            const entity = await resource(owner, type);
            const detail = `/${route}/${entity.resourceId}`;
            paths.push(detail, `${detail}/header`);
            if (type === 'packing') paths.push(`/packing/${entity.resourceId}/header`);
        }
        await write(event, {kind: 'audience', audience: 'everyone'}, [reading]);
        const server = await deliveryServer([owner]);
        try {
            const current = await server.seedSession(owner);
            let context = current.context;
            for (const route of paths) {

                // The outer actor has passed when this real transaction starts. The first consistent read is still pending.
                const snapshot = pauseAfterQuery(statement => statement === 'START TRANSACTION');
                const pending = fetch(server.origin + route, {headers: {cookie: current.cookie, 'X-Surveyor-Context': context}});
                try {
                    await requireQueryAttempt(snapshot.reached, pending);
                    const rotated = await fetch(`${server.origin}/fixture-session/${owner.id}?rotate=1`,
                        {method: 'POST', headers: {cookie: current.cookie}});
                    expect(rotated.status).toBe(204);
                    const nextContext = rotated.headers.get('X-Surveyor-Context');
                    expect(nextContext).toBeTruthy();
                    expect(nextContext).not.toBe(context);
                    context = nextContext!;

                    // Observe only the resumed snapshot. The store read must reject before any other SELECT.
                    const selects: string[] = [];
                    const observation = observeQuery(statement => { if (/^SELECT\b/iu.test(statement)) selects.push(statement); return false; });
                    try {
                        snapshot.release();
                        const denied = await pending;
                        expect(await denied.clone().json()).toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
                        await expectDenied(denied, 409, 'Private delivery fixture');
                        expect(selects, route).toEqual([expect.stringContaining('FROM `session`')]);
                    } finally { observation.stop(); }
                } finally {
                    snapshot.release();
                    snapshot.stop();
                    await pending;
                }
            }

            // Everyone reads retain their query cost, including a transport-admitted account without a selected Profile.
            const unselected = await server.seedSession(owner, true);
            const everyoneHeaders: HeadersInit[] = [{}, {cookie: unselected.cookie, 'X-Surveyor-Context': unselected.context}];
            for (const requestHeaders of everyoneHeaders) {
                const snapshot = pauseAfterQuery(statement => statement === 'START TRANSACTION');
                const pending = fetch(server.origin + eventPath, {headers: requestHeaders});
                try {
                    await requireQueryAttempt(snapshot.reached, pending);
                    const storedSessions: string[] = [];
                    const observation = observeQuery(statement => {
                        if (/^SELECT\b.*FROM `session`/iu.test(statement)) storedSessions.push(statement);
                        return false;
                    });
                    try {
                        snapshot.release();
                        const response = await pending;
                        expect(response.status).toBe(200);
                        expect(await response.json()).toMatchObject({id: event.resourceId, registration: null});
                        expect(storedSessions).toEqual([]);
                    } finally { observation.stop(); }
                } finally {
                    snapshot.release();
                    snapshot.stop();
                    await pending;
                }
            }
        } finally { await server.close(); }
    }));

    /** Every other entity uses the same protected entry, detail and image route as Event. */
    it('applies the common Everyone Read to Activity, Drivers, Packing and Survey HTTP', withIntegrationDatabaseFixture(async function everyoneEntities() {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const roots = [['activity', 'activity-plans'], ['drivers', 'drivers-lists'], ['packing', 'packing-lists'],
            ['survey', 'surveys']] as const;
        const bytes = Buffer.from('common-permission-header-sentinel');
        const stored = path.relative(process.cwd(), path.join(headerDirectory, 'everyone.png'));
        await fs.writeFile(path.resolve(stored), bytes);
        const server = await deliveryServer([viewer]);
        try {
            const unselected = await server.seedSession(viewer, true);
            const profileless = {cookie: unselected.cookie, 'X-Surveyor-Context': unselected.context};
            for (const [type, route] of roots) {
                const entity = await resource(owner, type);
                const detail = `${server.origin}/${route}/${entity.resourceId}`;
                await getRootRepository(AppDataSource.manager, type).update(entity.resourceId, {headerImg: stored});
                await write(entity, {kind: 'audience', audience: 'profile'}, [reading]);
                for (const headers of [{}, profileless]) {
                    const entry = await fetch(`${detail}/entry?view=detail`, {headers});
                    expect(entry.status).toBe(200);
                    expect(await entry.json()).toMatchObject({entry: {kind: 'denied', status: 403}, guest: null});
                    await expectDenied(await fetch(detail, {headers}), 403, 'Private delivery fixture');
                    await expectDenied(await fetch(`${detail}/header`, {headers}), 403, 'Private delivery fixture');
                }

                await write(entity, {kind: 'audience', audience: 'everyone'}, [reading]);
                for (const headers of [{}, profileless]) {
                    const entry = await fetch(`${detail}/entry?view=detail`, {headers});
                    expect(entry.status).toBe(200);
                    expect(await entry.json()).toEqual({entry: {kind: 'render'}, guest: null});
                    const view = await fetch(detail, {headers});
                    expect(view.status).toBe(200);
                    const data = await view.json();
                    expect(data).toMatchObject({id: entity.resourceId, title: 'Private delivery fixture'});
                    expect(data).not.toHaveProperty('description');
                    await expectBytes(await fetch(`${detail}/header`, {headers}), bytes);
                }
            }

            // A manager can use the real prepared Activity Access route without permission to read its ordinary page.
            const activity = await resource(owner, 'activity');
            const description = {capability: 'description.read', responsibility: 'use', value: 'allow'} as const;
            const target = {kind: 'audience', audience: 'everyone'} as const;
            await write(activity, {kind: 'personal', profileId: viewer.id}, [description, {...description, responsibility: 'share'}]);
            await write(activity, target, [description]);
            const manager = await server.seedSession(viewer);
            const headers = {cookie: manager.cookie, 'X-Surveyor-Context': manager.context, 'X-CSRF-Token': manager.csrfToken,
                'X-Surveyor-Api-Compatibility': apiCompatibility};
            await expectDenied(await fetch(`${server.origin}/activity-plans/${activity.resourceId}`, {headers}), 403, 'Private delivery fixture');
            const access = `${server.origin}/api/v1/access/activity/${activity.resourceId}`;
            const drawer = await fetch(access, {headers});
            expect(drawer.status).toBe(200);
            expect(drawer.headers.get('cache-control')).toBe('private, no-store');
            const editor: NormalizedPermissionAccessEditorContract = await drawer.json();
            expect(editor.resource).toEqual(activity);
            const baseline = editor.policies.find(entry => entry.baseline.target.kind === 'audience'
                && entry.baseline.target.audience === 'everyone')!.baseline;
            expect(baseline.cells).toEqual([description]);

            // An audience-only edit verifies wire review and atomic Save without selecting SMTP recipients.
            const draft = {policies: [{target, changes: [{...description, value: 'inherit'}], editToken: baseline.editToken}], groups: []};
            const commandHeaders = {...headers, 'Content-Type': 'application/json'};
            const review = await fetch(access, {method: 'POST', headers: commandHeaders, body: JSON.stringify(draft)});
            expect(review.status).toBe(200);
            const reviewed: NormalizedPermissionChangeReviewContract = await review.json();
            expect(reviewed).toMatchObject({status: 'informational', audienceChanges: [
                {audience: 'everyone', pair: {capability: 'description.read', responsibility: 'use'}, before: 'allow', proposed: 'inherit'},
            ]});
            const acknowledgement = {reviewToken: reviewed.reviewToken, prospectiveGroupIds: reviewed.prospectiveGroupIds};
            const saved = await fetch(access, {method: 'PATCH', headers: commandHeaders, body: JSON.stringify({draft, acknowledgement})});
            expect(saved.status).toBe(200);
            expect(await saved.json()).toEqual({createdGroupIds: []});
            expect((await readPermissionPolicyEdit(activity, target, {profile: viewer, auth: {user: viewer.user}})).cells).toEqual([]);
        } finally {
            await server.close();
        }
    }));

    /** Mount the actual prepared Event handlers behind the configured Session store without changing live routing. */
    it('honors explicit Event Everyone at entry and direct detail without a Profile', withIntegrationDatabaseFixture(async function everyoneEvent() {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const event = await resource(owner, 'event');
        await AppDataSource.getRepository(EventRegistration).save({event: {id: event.resourceId}, profile: {id: viewer.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await AppDataSource.getRepository(EventInvoicePool).save({id: randomUUID(), event: {id: event.resourceId},
            name: 'Private delivery pool'});
        const server = await deliveryServer([viewer]);
        const detail = `${server.origin}/events/${event.resourceId}`;
        const target = {kind: 'audience', audience: 'everyone'} as const;
        try {
            const unselected = await server.seedSession(viewer, true);
            const selected = await server.seedSession(viewer);
            const account: HeadersInit = {cookie: unselected.cookie, 'X-Surveyor-Context': unselected.context};
            const identified: HeadersInit = {cookie: selected.cookie, 'X-Surveyor-Context': selected.context};
            for (const headers of [{}, account]) {
                const entry = await fetch(`${detail}/entry?view=detail`, {headers});
                expect(entry.status).toBe(200);
                expect(await entry.json()).toMatchObject({entry: {kind: 'denied', status: 403}, guest: null});
                const denied = await fetch(detail, {headers});
                expect(await denied.clone().json()).toMatchObject({code: 'FORBIDDEN'});
                await expectDenied(denied, 403, 'Private delivery fixture');
            }

            // The verified account without a selected Profile and the signed-out reader share only Everyone.
            await write(event, target, [reading]);
            for (const headers of [{}, account]) {
                const entry = await fetch(`${detail}/entry?view=detail`, {headers});
                expect(entry.status).toBe(200);
                expect(await entry.json()).toEqual({entry: {kind: 'render'}, guest: null});
                const response = await fetch(detail, {headers});
                expect(response.status).toBe(200);
                expect(response.headers.get('x-surveyor-context')).toBe(headers === account ? unselected.context : null);
                const view = await response.json();
                expect(view).toMatchObject({id: event.resourceId, registration: null, hasInvoicePools: false});
                expect(view).not.toHaveProperty('description');
                expect(view).not.toHaveProperty('registrationCount');
            }
            const admin = await fetch(`${detail}?view=admin`);
            expect(await admin.clone().json()).toMatchObject({code: 'FORBIDDEN'});
            await expectDenied(admin, 403, 'Private delivery fixture');

            // Never retry an identified Profile as Everyone merely because its exact Read is denied.
            await write(event, {kind: 'personal', profileId: viewer.id}, [{...reading, value: 'deny'}]);
            await expectDenied(await fetch(detail, {headers: identified}), 403, 'Private delivery fixture');
        } finally {
            await server.close();
        }
    }));

    /**
     * Drive the existing organizer, roster and Things to do URLs through the configured Session store.
     * The separately admitted reader's private rows and linked resources are persisted through their real owners.
     */
    it('binds Event organizer entry, filtered attendance and ordinary attachment cards to independent grants', withIntegrationDatabaseFixture(async function eventOperations() {
        const owner = await persistIntegrationProfile();
        const coordinator = await persistIntegrationProfile();
        const participant = await persistIntegrationProfile();
        const reader = await persistIntegrationProfile();
        const event = await resource(owner, 'event');
        const visible = await resource(owner, 'packing', event.resourceId);
        const hidden = await resource(owner, 'drivers', event.resourceId);
        const pool = await AppDataSource.getRepository(EventInvoicePool).save({
            id: randomUUID(), event: {id: event.resourceId}, name: 'Private organizer Finance fixture',
        });
        const registrations = await AppDataSource.getRepository(EventRegistration).save([
            {event: {id: event.resourceId}, profile: {id: coordinator.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'},
            {event: {id: event.resourceId}, profile: {id: participant.id}, arrivalDate: '2027-06-02', departureDate: '2027-06-03'},
        ]);
        const coordinatorPolicy = {kind: 'personal', profileId: coordinator.id} as const;
        const readerPolicy = {kind: 'personal', profileId: reader.id} as const;
        await write(event, coordinatorPolicy, [reading]);
        await write(event, readerPolicy, [reading, {capability: 'event.attachments.read', responsibility: 'use', value: 'allow'}]);
        await write(visible, readerPolicy, [reading]);
        const server = await deliveryServer([coordinator, reader]);
        const endpoint = `${server.origin}/events/${event.resourceId}`;
        try {
            const [current, other] = await Promise.all([server.seedSession(coordinator), server.seedSession(reader)]);
            const headers = {cookie: current.cookie, 'X-Surveyor-Context': current.context};
            const otherHeaders = {cookie: other.cookie, 'X-Surveyor-Context': other.context};
            const entry = await fetch(`${endpoint}/entry?view=admin`, {headers});
            expect(entry.status).toBe(200);
            expect(await entry.json()).toMatchObject({entry: {kind: 'denied', status: 403}, guest: null});
            await expectDenied(await fetch(`${endpoint}?view=admin`, {headers}), 403, 'Private delivery fixture');
            await expectDenied(await fetch(`${endpoint}/participants`, {headers: otherHeaders}), 403, participant.name);

            const own = await fetch(`${endpoint}/participants`, {headers});
            expect(own.status).toBe(200);
            const ownRoster: EventParticipantsContract = await own.json();
            expect(ownRoster.participants.map(row => row.id)).toEqual([String(registrations[0]!.id)]);
            expect(ownRoster.hiddenParticipantCount).toBe(1);

            // Coordination plus Attendance qualifies date editing and removal without granting participant count, contacts or diet.
            await write(event, coordinatorPolicy, [
                {capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'},
                {capability: 'event.attendance.read', responsibility: 'use', value: 'allow'},
            ]);
            const admittedEntry = await fetch(`${endpoint}/entry?view=admin`, {headers});
            expect(await admittedEntry.json()).toEqual({entry: {kind: 'render'}, guest: null});
            const detail = await fetch(`${endpoint}?view=admin`, {headers});
            expect(detail.status).toBe(200);
            const organizer = await detail.json();
            expect(organizer).toMatchObject({participationActions: {organizer: true, editAcceptedDates: true,
                removeRegistration: true, saveOwnRegistration: false, cancelOwnRegistration: true},
                information: {participants: true, attachments: false}});
            expect(organizer).not.toHaveProperty('registrationCount');
            expect(organizer).not.toHaveProperty('capabilities');
            const attendance = await fetch(`${endpoint}/participants`, {headers});
            expect(attendance.status).toBe(200);
            expect(attendance.headers.get('x-surveyor-context')).toBe(current.context);
            const roster: EventParticipantsContract = await attendance.json();
            const row = roster.participants.find(person => person.profileId === participant.id);
            expect(row).toEqual({id: String(registrations[1]!.id), profileId: participant.id, name: participant.name,
                arrivalDate: '2027-06-02', departureDate: '2027-06-03'});
            expect(roster).not.toHaveProperty('hiddenParticipantCount');

            // Attendance coordination alone never opens organizer Finance. Adding Configure admits the same actor without a legacy grant.
            const financeUrl = `${endpoint}/finance/organizer`;
            const commandHeaders = {...headers, 'X-CSRF-Token': current.csrfToken, 'X-Surveyor-Api-Compatibility': apiCompatibility,
                'Content-Type': 'application/json'};
            const poolCreate = {name: 'Configured pool', description: '', distribution: 'EQUAL', status: 'OPEN', isDefault: false,
                assignAll: true, subtractPersonalInvoices: false, sendCalculationEmails: false, roundUpShares: false, registrations: []};
            const createPool = () => fetch(`${endpoint}/finance/pools`, {method: 'POST', headers: commandHeaders, body: JSON.stringify(poolCreate)});
            await expectDenied(await fetch(financeUrl, {headers}), 403, pool.name);
            await expectDenied(await createPool(), 403, poolCreate.name);
            await expectDenied(await fetch(`${endpoint}/metadata`, {headers}), 403, 'Private delivery fixture');
            await write(event, coordinatorPolicy, [{capability: 'event.configure', responsibility: 'use', value: 'allow'},
                {capability: 'assignments.others.manage', responsibility: 'use', value: 'deny'}]);
            expect(await (await fetch(endpoint, {headers})).json()).toMatchObject({information: {organizerFinance: true},
                participationActions: {organizer: false}});
            const metadata = await fetch(`${endpoint}/metadata`, {headers});
            expect(metadata.status).toBe(200);
            expect(await metadata.json()).toMatchObject({id: event.resourceId,
                editableFields: expect.arrayContaining(['maxParticipants', 'bindingDeadline']), editToken: metadata.headers.get('etag')});
            const savedMetadata = await fetch(`${endpoint}/metadata`, {method: 'PATCH',
                headers: {...commandHeaders, 'If-Match': metadata.headers.get('etag')!}, body: JSON.stringify({maxParticipants: 1})});
            expect(savedMetadata.status).toBe(200);
            expect(await savedMetadata.json()).toMatchObject({values: {maxParticipants: 1}});
            const organizerFinance = await fetch(financeUrl, {headers});
            expect(organizerFinance.status).toBe(200);
            expect(organizerFinance.headers.get('cache-control')).toBe('private, no-store');
            expect(organizerFinance.headers.get('x-surveyor-context')).toBe(current.context);
            const finance: FinanceViewContract = await organizerFinance.json();
            expect(finance).toMatchObject({audience: 'organizer', registrationId: String(registrations[0]!.id),
                pools: [{id: pool.id, name: pool.name}]});
            expect(finance.participants?.find(person => person.id === String(registrations[1]!.id)))
                .toEqual({id: String(registrations[1]!.id), name: participant.name});
            const createdPool = await createPool();
            expect(createdPool.status).toBe(200);
            expect(await (await fetch(financeUrl, {headers})).json()).toMatchObject({pools: expect.arrayContaining([
                expect.objectContaining({name: poolCreate.name}),
            ])});

            // Participants without Attendance permits whole removal while withholding the date-edit control.
            await write(event, coordinatorPolicy, [
                {capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'},
                {capability: 'event.attendance.read', responsibility: 'use', value: 'deny'},
                {capability: 'participants.read', responsibility: 'use', value: 'allow'},
            ]);
            const directory = await fetch(`${endpoint}?view=admin`, {headers});
            expect(await directory.json()).toMatchObject({participationActions: {editAcceptedDates: false, removeRegistration: true}});

            for (const query of ['', '?view=detail']) {
                const cards = await fetch(`${endpoint}/things-to-do${query}`, {headers: otherHeaders});
                expect(cards.status).toBe(200);
                const data: EventThingsToDoContract = await cards.json();
                expect(data.items.map(card => card.id)).toEqual([visible.resourceId]);
                expect(JSON.stringify(data)).not.toContain(hidden.resourceId);
            }
            await expectDenied(await fetch(`${endpoint}/things-to-do?view=admin`, {headers: otherHeaders}), 403, hidden.resourceId);

            // The same coordinator needs independent root archival. The prepared routes use the real stored Session and feature writers.
            const archiveHeaders = {...headers, 'X-CSRF-Token': current.csrfToken, 'X-Surveyor-Api-Compatibility': apiCompatibility};
            await expectDenied(await fetch(`${endpoint}/archive`, {method: 'POST', headers: archiveHeaders}), 403, 'Private delivery fixture');
            await write(event, coordinatorPolicy, [{capability: 'resource.archive.manage', responsibility: 'use', value: 'allow'}]);
            const archived = await fetch(`${endpoint}/archive`, {method: 'POST', headers: archiveHeaders});
            expect(archived.status).toBe(200);
            expect(await archived.json()).toEqual({changed: true});
            const automatic = await fetch(`${endpoint}/automatic-archive`, {method: 'PUT',
                headers: {...archiveHeaders, 'Content-Type': 'application/json'}, body: JSON.stringify({paused: true})});
            expect(automatic.status).toBe(200);
            expect(await automatic.json()).toEqual({changed: true});
            const restored = await fetch(`${endpoint}/restore`, {method: 'POST', headers: archiveHeaders});
            expect(restored.status).toBe(200);
            expect(await restored.json()).toEqual({changed: true});
            const updated = await fetch(endpoint, {headers});
            expect(await updated.json()).toMatchObject({archive: {direct: false, autoArchivePaused: true}});
        } finally {
            await server.close();
        }
    }));

    /** Use real Sessions and exact HTTP evidence for one organizer date correction and the finite reviewed attendance actions. */
    it('commits prepared Event attendance only with current selected date and explicit review evidence', withIntegrationDatabaseFixture(async function eventAttendance() {
        const owner = await persistIntegrationProfile();
        const participant = await persistIntegrationProfile();
        const event = await resource(owner, 'event');
        await AppDataSource.getRepository(Event).update(event.resourceId, {maxParticipants: 1});
        const repository = AppDataSource.getRepository(EventRegistration);
        const other = await repository.save({event: {id: event.resourceId}, profile: {id: owner.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await write(event, {kind: 'personal', profileId: participant.id},
            [reading, {capability: 'self.contribute', responsibility: 'use', value: 'allow'}]);
        const server = await deliveryServer([owner, participant]);
        try {
            const organizer = await server.seedSession(owner);
            const own = await server.seedSession(participant);
            const ownHeaders = {cookie: own.cookie, 'X-Surveyor-Context': own.context, 'X-CSRF-Token': own.csrfToken,
                'X-Surveyor-Api-Compatibility': apiCompatibility, 'Content-Type': 'application/json'};
            const headers = {...ownHeaders, cookie: organizer.cookie, 'X-Surveyor-Context': organizer.context, 'X-CSRF-Token': organizer.csrfToken};
            const endpoint = `${server.origin}/events/${event.resourceId}`;
            const dateUrl = `${endpoint}/registrations/${other.id}/dates`;
            const reviewUrl = `${endpoint}/registration/review`;
            const unqualifiedView = await fetch(endpoint, {headers: ownHeaders});
            expect(unqualifiedView.status).toBe(200);
            expect(await unqualifiedView.json()).toMatchObject({isFull: true, registration: null,
                participationActions: {saveOwnRegistration: false}});
            await expectDenied(await fetch(dateUrl, {headers: ownHeaders}), 403, 'Private delivery fixture');
            const selected = await fetch(dateUrl, {headers});
            expect(selected.status).toBe(200);
            const baseline: EventRegistrationDateBaselineContract = await selected.json();
            expect(selected.headers.get('etag')).toBe(baseline.editToken);
            expect(baseline.values).toEqual({arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            const dates = {arrivalDate: '2027-06-02', departureDate: '2027-06-03'};
            expect((await fetch(dateUrl, {method: 'PATCH', headers, body: JSON.stringify(dates)})).status).toBe(428);
            const confirmDate = {method: 'PATCH', headers: {...headers, 'If-Match': baseline.editToken}, body: JSON.stringify(dates)};
            const savedDate = await fetch(dateUrl, confirmDate);
            expect(savedDate.status).toBe(200);
            const dateResult: EventRegistrationDateBaselineContract = await savedDate.json();
            expect(dateResult.values).toEqual(dates);
            expect(savedDate.headers.get('etag')).toBe(dateResult.editToken);
            expect((await fetch(dateUrl, confirmDate)).status).toBe(412);
            expect(await repository.findOneByOrFail({id: other.id})).toMatchObject(dates);

            /** Build the browser's exact explicit acknowledgement from the actual qualified preview response. */
            async function readReview(command: EventRegistrationReviewCommandContract, requestHeaders: HeadersInit) {
                const response = await fetch(reviewUrl, {method: 'POST', headers: requestHeaders, body: JSON.stringify(command)});
                expect(response.status).toBe(200);
                const report: NormalizedPermissionChangeReviewContract = await response.json();
                const {reviewToken, prospectiveGroupIds} = report;
                return {report, acknowledgement: {reviewToken, prospectiveGroupIds}};
            }

            const save: EventRegistrationReviewCommandContract = {kind: 'save', input: {...dates, dietary: []}};
            const full = await fetch(reviewUrl, {method: 'POST', headers: ownHeaders, body: JSON.stringify(save)});
            expect(full.status).toBe(403);
            expect(await full.json()).toMatchObject({code: 'EVENT_FULL'});
            await write(event, {kind: 'personal', profileId: participant.id},
                [{capability: 'event.overbooking.allow', responsibility: 'use', value: 'allow'}]);
            const qualifiedView = await fetch(endpoint, {headers: ownHeaders});
            expect(qualifiedView.status).toBe(200);
            expect(await qualifiedView.json()).toMatchObject({isFull: true, registration: null,
                participationActions: {saveOwnRegistration: true}});
            const {report, acknowledgement: saveAcknowledgement} = await readReview(save, ownHeaders);
            expect(report.warnings).toContain('event-overbooking');
            expect(report.eventCapacity).toEqual({limit: 1, currentDemand: 1, proposedDemand: 2});
            expect(await repository.count()).toBe(1);
            const forged = await fetch(reviewUrl, {method: 'PATCH', headers: ownHeaders,
                body: JSON.stringify({command: {kind: 'cancel'}, acknowledgement: saveAcknowledgement})});
            expect(forged.status).toBe(412);
            const saved = await fetch(reviewUrl, {method: 'PATCH', headers: ownHeaders,
                body: JSON.stringify({command: save, acknowledgement: saveAcknowledgement})});
            expect(saved.status).toBe(200);
            expect(await repository.count()).toBe(2);

            const cancel = {kind: 'cancel'} as const;
            await AppDataSource.getRepository(Event).update(event.resourceId, {bindingDeadline: '2000-01-01T12:00:00Z'});
            const closed = await fetch(endpoint, {headers: ownHeaders});
            expect(closed.status).toBe(200);
            const closedView = await closed.json();
            expect(closedView).toMatchObject({registration: {arrivalDate: dates.arrivalDate},
                participationActions: {cancelOwnRegistration: false}});
            expect(closedView.ownCancellationClosed).toEqual({ownerName: owner.name});
            expect(closedView).not.toHaveProperty('description');
            expect(JSON.stringify(closedView)).not.toContain(owner.user!.email);
            const cancelledAfterCutoff = await fetch(reviewUrl, {method: 'POST', headers: ownHeaders, body: JSON.stringify(cancel)});
            expect(cancelledAfterCutoff.status).toBe(403);
            expect(await cancelledAfterCutoff.json()).toMatchObject({code: 'EVENT_CANCELLATION_CLOSED'});
            expect(await repository.count()).toBe(2);

            await AppDataSource.getRepository(Event).update(event.resourceId, {bindingDeadline: null});
            const reopened = await fetch(endpoint, {headers: ownHeaders});
            expect(reopened.status).toBe(200);
            expect(await reopened.json()).not.toHaveProperty('ownCancellationClosed');
            const {acknowledgement: cancelAcknowledgement} = await readReview(cancel, ownHeaders);
            expect(await repository.count()).toBe(2);
            expect((await fetch(reviewUrl, {method: 'PATCH', headers: ownHeaders,
                body: JSON.stringify({command: cancel, acknowledgement: cancelAcknowledgement})})).status).toBe(200);
            expect(await repository.findOneByOrFail({id: other.id})).toMatchObject(dates);

            const remove = {kind: 'remove', registrationId: String(other.id)} as const;
            const {acknowledgement: removeAcknowledgement} = await readReview(remove, headers);
            expect(await repository.existsBy({id: other.id})).toBe(true);
            expect((await fetch(reviewUrl, {method: 'PATCH', headers,
                body: JSON.stringify({command: remove, acknowledgement: removeAcknowledgement})})).status).toBe(200);
            expect(await repository.existsBy({id: other.id})).toBe(false);

            await AppDataSource.getRepository(Event).update(event.resourceId, {bindingDeadline: '2000-01-01T12:00:00Z'});
            const withoutAttendance = await fetch(endpoint, {headers: ownHeaders});
            expect(withoutAttendance.status).toBe(200);
            expect(await withoutAttendance.json()).not.toHaveProperty('ownCancellationClosed');
        } finally {
            await server.close();
        }
    }));

    /** Exercise the canonical deadline-link paths against actual normalized coordination and stored Session identities. */
    it('binds prepared Event deadline link management without recipient history or inactive bearers', withIntegrationDatabaseFixture(async function eventDeadlineLinks() {
        const owner = await persistIntegrationProfile();
        const reader = await persistIntegrationProfile();
        const guest = await createGuest('Prepared link coordinator');
        const guestProfile = {...guest.profile, guest: await AppDataSource.getRepository(Guest).findOneByOrFail({id: guest.id})};
        const event = await resource(owner, 'event');
        const other = await resource(owner, 'event');
        await write(event, {kind: 'personal', profileId: reader.id}, [reading]);
        await write(event, {kind: 'personal', profileId: guestProfile.id},
            [reading, {capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'}]);
        const server = await deliveryServer([owner, reader, guestProfile]);
        try {
            const [issuer, outsider, coordinator] = await Promise.all([
                server.seedSession(owner), server.seedSession(reader), server.seedSession(guestProfile),
            ]);
            const links = `${server.origin}/events/${event.resourceId}/links`;
            const otherLinks = `${server.origin}/events/${other.resourceId}/links`;

            /** Supply this fixture actor's actual Session and mutation evidence to the native transport. */
            function headers(actor: typeof issuer) {
                return {cookie: actor.cookie, 'X-Surveyor-Context': actor.context, 'X-CSRF-Token': actor.csrfToken,
                    'X-Surveyor-Api-Compatibility': apiCompatibility};
            }
            await expectDenied(await fetch(links, {headers: headers(outsider)}), 403, 'Private delivery fixture');
            const initial = await fetch(links, {headers: headers(coordinator)});
            expect(initial.status).toBe(200);
            expect(await initial.json()).toEqual({projection: 'management', items: []});

            const input = {maxUses: 2};
            const limited = await fetch(links, {method: 'POST', body: JSON.stringify(input),
                headers: {...headers(coordinator), 'Content-Type': 'application/json'}});
            expect(limited.status).toBe(403);
            const issued = await fetch(links, {method: 'POST', body: JSON.stringify(input),
                headers: {...headers(issuer), 'Content-Type': 'application/json'}});
            expect(issued.status).toBe(200);
            const created: EventCreatedRegistrationLinkContract = await issued.json();
            const active = await fetch(links, {headers: headers(coordinator)});
            expect(active.status).toBe(200);
            expect(await active.json()).toEqual({projection: 'management',
                items: [{...created, expiresAt: null, remainingUses: 2, status: 'active'}]});

            const foreign = await fetch(`${otherLinks}/${created.id}`, {method: 'DELETE', headers: headers(issuer)});
            expect(foreign.status).toBe(404);
            const revokeUrl = `${links}/${created.id}`;
            const revoked = await fetch(revokeUrl, {method: 'DELETE', headers: headers(coordinator)});
            expect(revoked.status).toBe(200);
            expect(await revoked.json()).toEqual({changed: true});
            const repeated = await fetch(revokeUrl, {method: 'DELETE', headers: headers(coordinator)});
            expect(await repeated.json()).toEqual({changed: false});
            const inactive = await fetch(links, {headers: headers(coordinator)});
            expect(inactive.status).toBe(200);
            expect(inactive.headers.get('cache-control')).toBe('private, no-store');
            const projection: PreparedEventRegistrationLinksContract = await inactive.json();
            expect(projection).toEqual({projection: 'management',
                items: [{id: created.id, token: null, expiresAt: null, remainingUses: 2, status: 'revoked'}]});
            expect(JSON.stringify(projection)).not.toContain(created.token);

            // Issuance needs a current full account for attribution. The permission recipient can still be Everyone-only.
            await write(event, {kind: 'audience', audience: 'everyone'},
                [reading, {capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'}]);
            const unselected = await server.seedSession(owner, true);
            const openHeaders = {'X-Surveyor-Api-Compatibility': apiCompatibility, Origin: new URL(settings.value.rootUrl).origin,
                'Content-Type': 'application/json'};
            expect((await fetch(links, {method: 'POST', headers: openHeaders, body: JSON.stringify(input)})).status).toBe(403);
            const withoutProfile = await fetch(links, {method: 'POST', body: JSON.stringify(input),
                headers: {...headers(unselected), 'Content-Type': 'application/json'}});
            expect(withoutProfile.status).toBe(200);
            const newLink: EventCreatedRegistrationLinkContract = await withoutProfile.json();
            expect(newLink.id).not.toBe(created.id);
        } finally {
            await server.close();
        }
    }));

    beforeAll(

        /**
         * Initialize the guarded database, retain existing storage settings and allocate one owned temporary directory tree.
         * Select its header/proof children through the actual settings owner so binary handlers exercise real confinement.
         * Setup retains its original hook budget and native failures; no installed file or shared schema is replaced.
         */
        async () => {
            await withIntegrationDatabaseFixture(initializeIntegrationDatabase)();

            // Retain both existing storage settings before selecting the fixture-owned temporary header and proof roots.
            originalHeaderDirectory = settings.value.headerImgDir;
            originalProofDirectory = settings.value.invoiceDir;
            ownedDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'surveyor-permission-delivery-'));
            headerDirectory = path.join(ownedDirectory, 'headers');
            proofDirectory = path.join(ownedDirectory, 'proofs');
            await fs.mkdir(headerDirectory);
            await fs.mkdir(proofDirectory);
            settings.value.headerImgDir = path.relative(process.cwd(), headerDirectory);
            settings.value.invoiceDir = path.relative(process.cwd(), proofDirectory);
        }, 300_000);
    beforeEach(drainIntegrationDatabaseFixtures);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(

        /**
         * Drain tracked delivery work and restore both original storage-directory settings before datasource teardown.
         * Remove only this fixture's validated absolute temporary child, refusing an unexpected parent/name on Windows too.
         * The hook owns no unrelated path or server process, and native cleanup failures are not reported as a pass.
         */
        async () => {
            await drainIntegrationDatabaseFixtures();

            // Restore application storage selection before datasource closure and the separately guarded owned-directory removal.
            if (originalHeaderDirectory !== undefined) settings.value.headerImgDir = originalHeaderDirectory;
            if (originalProofDirectory !== undefined) settings.value.invoiceDir = originalProofDirectory;
            await closeIntegrationDatabase();
            if (!ownedDirectory) return;
            const resolved = path.resolve(ownedDirectory);

            // Only the absolute mkdtemp child owned by this fixture may be recursively removed, including on Windows.
            if (path.dirname(resolved) !== path.resolve(os.tmpdir()) || !path.basename(resolved).startsWith('surveyor-permission-delivery-')) {
                throw new Error('Refusing unsafe delivery fixture cleanup');
            }
            await fs.rm(resolved, {recursive: true, force: true});
        });

    /** Check the normalized editor's field admission, precommit response preparation and actual file lifetime. */
    it('keeps the current header on failed preparation and retires it only after a prepared replacement commits', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const editor = await persistIntegrationProfile();
        const packing = await resource(owner, 'packing');
        const request = await persistIntegrationPermissionSession(editor);
        const evidence = captureApiSessionAdmission(request);
        const ref = {type: 'packing', id: packing.resourceId} as const;

        // Stage three distinct files in the existing owned directory, following the upload owner's unique path convention.
        const current = path.join(headerDirectory, 'edit-current.png');
        const rejected = path.join(headerDirectory, 'edit-rejected.png');
        const replacement = path.join(headerDirectory, 'edit-replacement.png');
        await fs.writeFile(current, 'current header');
        await fs.writeFile(rejected, 'discarded header');
        await fs.writeFile(replacement, 'saved header');
        await getRootRepository(AppDataSource.manager, 'packing').update(packing.resourceId, {headerImg: current});

        // Header Edit without ordinary resource Read supplies neither the comparison nor the stored file path.
        await write(packing, {kind: 'personal', profileId: editor.id}, [{capability: 'resource.header.edit', responsibility: 'use', value: 'allow'}]);
        await expect(readPermissionHeaderBaseline('packing', packing.resourceId, evidence)).rejects.toMatchObject({status: 403});
        await write(packing, {kind: 'personal', profileId: editor.id}, [reading]);
        const baseline = await readPermissionHeaderBaseline('packing', packing.resourceId, evidence);
        expect(Object.keys(baseline)).toEqual(['editToken']);
        expect(baseline.editToken).not.toContain(current);

        // The existing image owner removes only the rejected upload after native transaction rollback.
        await expect(savePermissionHeader('packing', packing.resourceId, {path: rejected, mimetype: 'image/png'} as Express.Multer.File,
            baseline.editToken, evidence, () => { throw new Error('Header receipt failed'); })).rejects.toThrow('Header receipt failed');
        await vi.waitFor(async () => { await expect(fs.stat(rejected)).rejects.toMatchObject({code: 'ENOENT'}); });
        await expect(getPreparedRootHeader(AppDataSource.manager, ref)).resolves.toBe(current);
        await expect(fs.readFile(current, 'utf8')).resolves.toBe('current header');

        // A valid confirmation installs the replacement, whose bytes survive selection of the actual previous path for cleanup.
        await expect(savePermissionHeader('packing', packing.resourceId, {path: replacement, mimetype: 'image/png'} as Express.Multer.File,
            baseline.editToken, evidence)).resolves.toEqual({changed: true});
        await expect(getPreparedRootHeader(AppDataSource.manager, ref)).resolves.toBe(replacement);
        await vi.waitFor(async () => { await expect(fs.stat(current)).rejects.toMatchObject({code: 'ENOENT'}); });
        await expect(fs.readFile(replacement, 'utf8')).resolves.toBe('saved header');

        // A stale field baseline and a superseded Session generation each preserve the current reference.
        await expect(savePermissionHeader('packing', packing.resourceId, undefined, baseline.editToken, evidence)).rejects.toMatchObject({status: 412});
        const latest = await readPermissionHeaderBaseline('packing', packing.resourceId, evidence);
        request.session.frontendContext = randomUUID();
        await persistSession(request.session);
        await expect(savePermissionHeader('packing', packing.resourceId, undefined, latest.editToken, evidence)).rejects.toMatchObject({status: 409});
        await expect(getPreparedRootHeader(AppDataSource.manager, ref)).resolves.toBe(replacement);

        // Reuse the owned directory and mounted host to exercise the existing Event baseline, streaming upload and clear paths.
        const event = await resource(owner, 'event');
        await write(event, {kind: 'personal', profileId: editor.id},
            [reading, {capability: 'resource.header.edit', responsibility: 'use', value: 'allow'}]);
        const server = await deliveryServer([editor]);
        try {
            const current = await server.seedSession(editor);
            const headers = {cookie: current.cookie, 'X-Surveyor-Context': current.context, 'X-CSRF-Token': current.csrfToken,
                'X-Surveyor-Api-Compatibility': apiCompatibility};
            const url = `${server.origin}/events/${event.resourceId}/header`;
            const empty = await fetch(`${url}/edit-baseline`, {headers});
            expect(empty.status).toBe(200);
            const baselineBody = await empty.json();
            expect(baselineBody).toEqual({editToken: empty.headers.get('etag')});
            const bytes = Buffer.from('Event prepared header upload fixture');
            const image = new FormData();
            image.append('image', new Blob([bytes], {type: 'image/png'}), 'fixture.png');
            const uploaded = await fetch(url, {method: 'PUT', headers: {...headers, 'If-Match': baselineBody.editToken}, body: image});
            expect(uploaded.status).toBe(200);
            expect(await uploaded.json()).toEqual({changed: true});
            await expectBytes(await fetch(url, {headers}), bytes);

            const selected = await fetch(`${url}/edit-baseline`, {headers});
            expect(selected.status).toBe(200);
            const stored = await getPreparedRootHeader(AppDataSource.manager, {type: 'event', id: event.resourceId});
            expect(stored).toBeTruthy();
            const removed = await fetch(url, {method: 'DELETE', headers: {...headers, 'If-Match': selected.headers.get('etag')!}});
            expect(removed.status).toBe(200);
            expect(await removed.json()).toEqual({changed: true});
            await expectDenied(await fetch(url, {headers}), 404, bytes.toString());
            await vi.waitFor(async () => { await expect(fs.stat(stored!)).rejects.toMatchObject({code: 'ENOENT'}); });
        } finally {
            await server.close();
        }
    }));

    /** Run the actual document path with ordinary Read, Export and independently admitted attendance. */
    it('delivers the existing Event participant PDF only under prepared export authority', withIntegrationDatabaseFixture(async function eventParticipantPdf() {
        const owner = await persistIntegrationProfile();
        const reader = await persistIntegrationProfile();
        const participant = await persistIntegrationProfile();
        const event = await resource(owner, 'event');
        const everyone = {kind: 'audience', audience: 'everyone'} as const;
        const personal = {kind: 'personal', profileId: reader.id} as const;
        const exporting: PermissionStoredDecision = {capability: 'resource.export', responsibility: 'use', value: 'allow'};
        await AppDataSource.getRepository(EventRegistration).save({event: {id: event.resourceId}, profile: {id: participant.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await write(event, everyone, [reading]);
        await write(event, personal, [{capability: 'event.attendance.read', responsibility: 'use', value: 'allow'}]);
        const server = await deliveryServer([reader]);
        const url = `${server.origin}/event/${event.resourceId}/export/participants`;
        try {
            // Browser document links carry the real Session cookie without an API context header.
            const {cookie} = await server.seedSession(reader);
            await expectDenied(await fetch(url, {headers: {cookie}, redirect: 'manual'}), 403, participant.name);
            await write(event, personal, [exporting]);
            const attendance = await fetch(url, {headers: {cookie}, redirect: 'manual'});
            expect(attendance.status).toBe(200);
            expect(attendance.headers.get('content-type')).toBe('application/pdf');
            expect(attendance.headers.get('cache-control')).toBe('private, no-store');
            expect(Buffer.from(await attendance.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-');

            // Export cannot substitute for Read. A separate explicit Everyone Export needs no Profile or guest redirect.
            await write(event, personal, [{...reading, value: 'deny'}]);
            await expectDenied(await fetch(url, {headers: {cookie}, redirect: 'manual'}), 403, participant.name);
            await expectDenied(await fetch(url, {redirect: 'manual'}), 403, participant.name);
            await write(event, everyone, [exporting]);
            const publicExport = await fetch(url, {redirect: 'manual'});
            expect(publicExport.status).toBe(200);
            expect(publicExport.headers.get('content-type')).toBe('application/pdf');
            expect(publicExport.headers.get('cache-control')).toBe('private, no-store');
            expect(Buffer.from(await publicExport.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-');
        } finally {
            await server.close();
        }
    }));

    /**
     * Persist a real linked header, Event registration and accepted inheritance pair, then use actual stored Session cookies.
     * Broad Event Read admits the registrant while a nonregistrant needs its independent named source.
     * Revocation must reject before exposing an escaped path, whereas an authorized escaped request fails
     * confinement. Explicit anonymous child Read finally delivers exact private bytes without setting a cookie.
     */
    it('delivers linked header bytes only for qualified registrants/named sources and anonymous explicit Read', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const registrant = await persistIntegrationProfile();
        const nonregistrant = await persistIntegrationProfile();
        const event = await resource(owner, 'event');
        const packing = await resource(owner, 'packing', event.resourceId);
        const bytes = Buffer.from('private-header-byte-sentinel');
        const stored = path.relative(process.cwd(), path.join(headerDirectory, 'actual-header.png'));
        await fs.writeFile(path.resolve(stored), bytes);
        await getRootRepository(AppDataSource.manager, 'packing').update(packing.resourceId, {headerImg: stored});
        await AppDataSource.getRepository(EventRegistration).save({event: {id: event.resourceId}, profile: {id: registrant.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await AppDataSource.getRepository(PermissionAcceptance).save({...packing, capability: reading.capability, responsibility: reading.responsibility});
        await write(event, {kind: 'audience', audience: 'profile'}, [reading]);

        // Acquire real stored cookies through the finite Session fixture, then inspect exact private header bytes and denials.
        const server = await deliveryServer([registrant, nonregistrant]);
        try {
            const registeredCookie = await server.cookie(registrant);
            const otherCookie = await server.cookie(nonregistrant);
            const url = `${server.origin}/packing/${packing.resourceId}/header`;
            await expectBytes(await fetch(url, {headers: {Cookie: registeredCookie}}), bytes);
            await expectDenied(await fetch(url, {headers: {Cookie: otherCookie}}), 403, bytes.toString());
            await write(event, {kind: 'personal', profileId: nonregistrant.id}, [reading]);
            await expectBytes(await fetch(url, {headers: {Cookie: otherCookie}}), bytes);

            // Authority must fail before path evidence is disclosed; an independently authorized request still faces confinement.
            const escaped = path.join(settings.value.headerImgDir, '..', 'outside-secret.bin');
            await fs.writeFile(path.join(ownedDirectory, 'outside-secret.bin'), 'outside-private-byte-sentinel');
            await getRootRepository(AppDataSource.manager, 'packing').update(packing.resourceId, {headerImg: escaped});
            await write(event, {kind: 'personal', profileId: nonregistrant.id}, [{...reading, value: 'deny'}]);
            await expectDenied(await fetch(url, {headers: {Cookie: otherCookie}}), 403, 'outside-private-byte-sentinel');
            await expectDenied(await fetch(url, {headers: {Cookie: registeredCookie}}), 400, 'outside-private-byte-sentinel');

            await getRootRepository(AppDataSource.manager, 'packing').update(packing.resourceId, {headerImg: stored});

            // Anonymous explicit child Read requires neither a stored Session nor a newly issued cookie.
            await write(packing, {kind: 'audience', audience: 'everyone'}, [reading]);
            const anonymous = await fetch(url);
            expect(anonymous.headers.get('set-cookie')).toBeNull();
            await expectBytes(anonymous, bytes);
        } finally { await server.close(); }
    }));

    /**
     * Persist a real invoice proof attributed to one registration and a different recorder, then deny its recipient Event Read.
     * Only that retained-own recipient can receive the exact bytes; recorder, resource owner and anonymous
     * requests retain their distinct refusals. Replace the saved path with an escape and require private
     * confinement failure only after valid own-source admission, without leaking bytes or filesystem evidence.
     */
    it('delivers actual retained-own proof bytes after Event Read loss while rejecting recorder/registrant/owner shortcuts and escaped paths', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const participant = await persistIntegrationProfile();
        const recorder = await persistIntegrationProfile();
        const event = await resource(owner, 'event');
        const registrations = await AppDataSource.getRepository(EventRegistration).save([participant, recorder].map(profile =>
            ({event: {id: event.resourceId}, profile: {id: profile.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'})));
        const pool = await AppDataSource.getRepository(EventInvoicePool).save({id: randomUUID(), event: {id: event.resourceId}, name: 'Proof pool'});
        const bytes = Buffer.from('%PDF-1.7\nprivate-own-proof-byte-sentinel\n%%EOF');
        const stored = path.relative(process.cwd(), path.join(proofDirectory, 'actual-proof.pdf'));
        await fs.writeFile(path.resolve(stored), bytes);
        const invoice = await AppDataSource.getRepository(EventInvoice).save({pool: {id: pool.id}, registration: {id: registrations[0]!.id},
            recordedByProfile: {id: recorder.id}, amount: '12.34', description: 'Actual own proof', proofPath: stored, status: 'NEW'});
        await write(event, {kind: 'personal', profileId: participant.id}, [{...reading, value: 'deny'}]);

        // Retained-own proof admission uses the invoice recipient, independently of recorder identity or root ownership.
        const server = await deliveryServer([owner, participant, recorder]);
        try {
            const ownCookie = await server.cookie(participant);
            const recorderCookie = await server.cookie(recorder);
            const ownerCookie = await server.cookie(owner);
            // Navigate with only the references actually delivered for the retained invoice.
            const response = await fetch(`${server.origin}/contributions`, {headers: {Cookie: ownCookie}});
            expect(response.status).toBe(200);
            const {records} = await response.json() as NormalizedPermissionOwnContributionsContract;
            const retained = records.find(row => row.content.kind === 'own-invoice');
            expect(retained?.context).toMatchObject({mayOpen: false});
            expect(retained?.context).not.toHaveProperty('resource');
            expect(JSON.stringify(retained)).not.toContain(event.resourceId);
            expect(JSON.stringify(retained)).not.toContain(stored);
            if (retained?.content.kind !== 'own-invoice') throw new Error('Fixture own invoice missing');
            expect(retained.content.invoice.hasProof).toBe(true);
            const url = `${server.origin}/contributions/pools/${retained.content.invoice.poolId}/invoices/${retained.content.invoice.id}/proof`;
            const own = await fetch(url, {headers: {Cookie: ownCookie}});
            expect(own.headers.get('content-type')).toContain('application/octet-stream');
            await expectBytes(own, bytes);

            // A nonowner gets the same private result for the real reference and for a mismatched pool.
            const missing = `${server.origin}/contributions/pools/${randomUUID()}/invoices/${retained.content.invoice.id}/proof`;
            await expectDenied(await fetch(missing, {headers: {Cookie: recorderCookie}}), 404, bytes.toString());
            await expectDenied(await fetch(url, {headers: {Cookie: recorderCookie}}), 404, bytes.toString());
            await expectDenied(await fetch(url, {headers: {Cookie: ownerCookie}}), 404, bytes.toString());
            await expectDenied(await fetch(url), 401, bytes.toString());

            await fs.writeFile(path.join(ownedDirectory, 'outside-secret.bin'), 'outside-private-byte-sentinel');

            // Repeat the authority/confinement ordering with an escaped saved proof path and actual private error responses.
            await AppDataSource.getRepository(EventInvoice).update(invoice.id,
                {proofPath: path.join(settings.value.invoiceDir, '..', 'outside-secret.bin')});
            await expectDenied(await fetch(url, {headers: {Cookie: ownCookie}}), 400, 'outside-private-byte-sentinel');
            await expectDenied(await fetch(url, {headers: {Cookie: recorderCookie}}), 404, 'outside-private-byte-sentinel');
        } finally { await server.close(); }
    }));
});
