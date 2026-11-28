/**
 * Integrates retained Activity/Event document and PDF routes with real persisted account/guest Sessions.
 * Actual identity operations, captured audience relations and saved audience policies drive output admission;
 * the HTTP fixture observes media bytes and unchanged serialized identity before and after grant revocation.
 * Empty closed finance rows are fixture inputs, not evidence of settlement correctness or PDF layout fidelity.
 */

import type {RetainedOutputAuthorizationErrorStatusCode, RetainedOutputAuthorizationSid} from '../../src/types/tests/TestPermissionTypes';
import type {PermissionCell} from '../../src/types/server/PermissionTypes';
import type {NextFunction, Request, Response} from 'express';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {afterAll, afterEach, beforeAll, describe, expect, it} from 'vitest';
import express from 'express';
import session from 'express-session';
import flash from 'express-flash';
import http from 'node:http';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import * as userController from '../../src/backend/controller/identity/authentication';
import {captureApiActor} from '../../src/backend/modules/api/session';
import {asyncHandler} from '../../src/backend/modules/lib/transport/asyncHandler';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {Session} from '../../src/backend/modules/database/entities/session/Session';
import * as userService from '../../src/backend/modules/database/services/UserService';
import {createSessionStore} from '../../src/backend/modules/database/services/identity/sessionStore';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import * as invoiceService from '../../src/backend/modules/database/services/event/EventInvoiceService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import activityRouter from '../../src/backend/routes/activity';
import eventRouter from '../../src/backend/routes/event';
import {
    createActivityPlanWithSlot, createIntegrationEvent, persistIntegrationProfile,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

let server: http.Server;
let origin: string;
let owner: Profile;

/** Start the guarded schema and native output listener with real Session persistence and a separate resource owner. */
const prepareRetainedOutputFixture = withIntegrationDatabaseFixture(async () => {
    await initializeIntegrationDatabase();
    owner = await persistIntegrationProfile();
    const app = express();
    app.set('view engine', 'pug');
    app.set('views', path.resolve('src/backend/views'));
    app.use(express.json());
    app.use(session({secret: 'retained-output-real-identity-fixture', resave: false, saveUninitialized: false,
        store: createSessionStore(AppDataSource.manager)}));
    app.use(flash());

    // Exercise the real identity operations and serialized database-backed Session.

    /** Complete real account login, adopt its completed Session and return only the issued Session ID. */
    app.post('/login', asyncHandler(async function login(req, res) {

        // Native output rendering already initializes flash storage. Establish
        // that existing state before measuring request-local actor hydration.
        req.flash('fixture');
        const actor = await captureApiActor(req);
        const committed = await userController.loginUserWithSession(req.body, req,
            {context: actor.context, prepareResult: () => req.sessionID});
        req.session = committed.session;
        res.json({sid: req.sessionID});
    }));

    /** Reuse native guest login and ordinary middleware save; the submitted token is checked by its real owner. */
    app.post('/guest-login', asyncHandler(async function guestLogin(req, res) {
        req.flash('fixture');
        await userController.loginGuest(req.body.id, req.body.token, req.session);
        res.json({sid: req.sessionID});
    }));

    /** Hydrate an actor once for native output authorization without installing its ORM relations in Session JSON. */
    app.use(asyncHandler(async function captureOutputActor(req, _res, next) {
        await captureApiActor(req);
        next();
    }));
    app.use('/activity', activityRouter);
    app.use('/event', eventRouter);

    /** Expose native rejection status/code for assertions, leaving successful HTML/PDF rendering untouched. */
    app.use(function outputError(error: RetainedOutputAuthorizationErrorStatusCode, _req: Request, res: Response, _next: NextFunction) {
        res.status(error.status ?? 500).json({code: error.code ?? 'OUTPUT_REJECTED'});
    });

    // Route composition is complete before advertising the fixture's bound origin.
    server = http.createServer(app);
    const listening = Promise.withResolvers<void>();
    server.once('error', listening.reject);
    try {
        server.listen(0, '127.0.0.1', listening.resolve);
        await listening.promise;
    } finally {
        server.off('error', listening.reject);
    }
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing output fixture listener');
    origin = `http://127.0.0.1:${address.port}`;
});

// Expose a zero-argument suite hook to Vitest while retaining the tracked initializer's complete lifetime.
beforeAll(async () => { await prepareRetainedOutputFixture(); });

afterEach(drainIntegrationDatabaseFixtures);

/** Drain owned callbacks, then attempt listener and database teardown independently. */
afterAll(async () => {
    await drainIntegrationDatabaseFixtures();
    try {
        if (server?.listening) {
            server.closeAllConnections();
            await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
        }
    } finally {
        await closeIntegrationDatabase();
    }
});

/** Register the same native-output story for independent persisted account and guest identities. */
describe('retained outputs share captured identity and audience grants', () => {

    /**
     * Log in each actual identity kind, grant its audience access to another owner's native outputs and inspect delivery.
     * Require request-local hydration to preserve stored JSON, then revoke the same grants and require every route to deny.
     */
    for (const kind of ['account', 'guest'] as const) it(`admits ${kind} audience exports without writing hydrated relations into the Session`, withIntegrationDatabaseFixture(async () => {

        // Establish the real account or guest journey instead of placing a hydrated actor in request state.
        let login: Awaited<ReturnType<typeof fetch>>;
        if (kind === 'account') {
            const username = `output-${randomUUID()}`;
            const id = await userService.registerUser(username, 'Output viewer', 'initial-secret', `${username}@example.invalid`);
            await userService.activateUser(id);
            login = await fetch(`${origin}/login`, {method: 'POST', headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({username, password: 'initial-secret'})});
        } else {
            const guest = await userService.createGuest(`Output guest ${randomUUID()}`);
            login = await fetch(`${origin}/guest-login`, {method: 'POST', headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({id: guest.id, token: guest.token})});
        }

        // Retain middleware-issued cookie/ID and the original serialized identity before any output read.
        expect(login.status).toBe(200);
        const cookie = login.headers.get('set-cookie')!.split(';', 1)[0];
        const {sid} = await login.json() as RetainedOutputAuthorizationSid;
        const stored = (await AppDataSource.getRepository(Session).findOneByOrFail({id: sid})).json;
        const raw = JSON.parse(stored);
        expect(raw.profile.user).toBeUndefined();
        expect(raw.profile.guest).toBeUndefined();


        // Persist separate-owner resources and a closed empty pool, then grant only this identity's audience.
        const plan = await createActivityPlanWithSlot(owner.id);
        const event = await createIntegrationEvent(owner.id, 'Audience export Event');
        const poolId = await invoiceService.createPool(event, 'Saved empty ledger', undefined, 'EQUAL', false, true, false, [], false);
        const pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        pool.status = 'CLOSED';
        await AppDataSource.transaction(manager => invoiceService.savePool(pool, manager));
        const target = {kind: 'audience', audience: kind === 'account' ? 'fullAccount' : 'guest'} as const;
        const grants = [
            {resource: {resourceType: 'activity', resourceId: plan}, capabilities: ['resource.read', 'resource.export']},
            {resource: {resourceType: 'event', resourceId: event},
                capabilities: ['resource.read', 'resource.export', 'participants.read', 'event.configure']},
        ] as const;

        /** Change the same fixture audience on each resource under the native policy writer. */
        async function setAudiencePolicy(value: Exclude<PermissionCell['value'], 'deny'>) {
            for (const {resource, capabilities} of grants) {
                await withLockedPermissionWrite(resource, [], manager => writePermissionDecisions(manager, resource, target,
                    capabilities.map(capability => ({capability, responsibility: 'use', value}))));
            }
        }

        const outputs = [
            [`/activity/${plan}/export/schedule`, 'text/html'],
            [`/event/${event}/export/participants`, 'application/pdf'],
            [`/event/${event}/export/invoice-pools/${pool.id}/shares`, 'application/pdf'],
        ] as const;

        /** Drain every independent output body under the same grant state before advancing the fixture. */
        async function readOutputs() {
            const settled = await Promise.allSettled(outputs.map(async ([url, media]) => {
                const response = await fetch(origin + url, {headers: {Cookie: cookie}, redirect: 'manual'});
                return {url, media, response, bytes: Buffer.from(await response.arrayBuffer())};
            }));
            return settled.map(result => {
                if (result.status === 'rejected') throw result.reason;
                return result.value;
            });
        }

        // Admit real HTML/PDF output without issuing another Session cookie.
        await setAudiencePolicy('allow');
        for (const {url, media, response, bytes} of await readOutputs()) {
            expect(response.status, url).toBe(200);
            expect(response.headers.get('content-type')).toContain(media);
            expect(response.headers.get('cache-control')).toContain('no-store');
            expect(response.headers.get('set-cookie')).toBeNull();
            if (media === 'application/pdf') expect(bytes.subarray(0, 4).toString()).toBe('%PDF');
            else expect(bytes.toString()).toContain('Camp activity plan');
        }

        // Actor hydration is request-local; normal store touch may update expiry,
        // while the stored identity and original middleware object remain untouched.
        expect((await AppDataSource.getRepository(Session).findOneByOrFail({id: sid})).json).toBe(stored);


        // Later reads must observe revoked authority rather than retain an earlier output admission.
        await setAudiencePolicy('inherit');
        for (const {url, response} of await readOutputs()) expect(response.status, url).toBe(403);
    }), kind === 'account' ? 15_000 : undefined);
});
