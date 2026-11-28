/**
 * Integrates document-feedback consumption with real ORM Session persistence, Express completion and identity owners.
 * Controlled HTTP milestones surround captured admission and durable notice consumption while actual login/logout/
 * Profile switch operations retain their store/transaction behavior. Separate feedback-only Sessions avoid repeating
 * unrelated credentials; native Pug and Vue-bootstrap projections exercise their own channels, redirects and delivery
 * failures. No browser hydration is run, and test query flags control only this fixture's explicit scheduling/output paths.
 */

import type {TestVoidCallback} from '../../src/types/tests/TestTypes';
import type {TestFrontendDocumentFeedbackPhase, FrontendDocumentFeedbackGatesPhaseArrived} from '../../src/types/tests/TestFrontendTypes';
import type {FrontendBootstrap} from '../../src/types/shared/FrontendTypes';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import session from 'express-session';
import flash from 'express-flash';
import {afterAll, beforeAll, describe, expect, it, vi, afterEach} from 'vitest';
afterEach(drainIntegrationDatabaseFixtures);
import {
    initializeIntegrationDatabase, closeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import * as userService from '../../src/backend/modules/database/services/UserService';
import {createSessionStore} from '../../src/backend/modules/database/services/identity/sessionStore';
import * as userController from '../../src/backend/controller/identity/authentication';
import * as profileController from '../../src/backend/controller/identity/profiles';
import {Session} from '../../src/backend/modules/database/entities/session/Session';
import {captureApiActor, prepareIdentityReply} from '../../src/backend/modules/api/session';
import {sendPreparedJson} from '../../src/backend/modules/api/transport';
import {persistSession, readStoredSession} from '../../src/backend/modules/lib/identity/session';
import {rotateFrontendSessionContext} from '../../src/backend/modules/lib/identity/frontendSession';
import {asyncHandler} from '../../src/backend/modules/lib/transport/asyncHandler';
import {
    bootstrap, applyPageEntry, flashPageNotice, renderNativeDocument, persistCompletedWorkflowFeedback,
    admitFrontendDocument,
} from '../../src/backend/middleware/frontendDocuments';

/** Actual HTTP milestones establish ordering without pausing a database writer or replacing its store. */
function deferred() {
    let resolve!: TestVoidCallback;
    const promise = new Promise<void>(function retainResolution(settle) { resolve = settle; });
    return {promise, resolve};
}

const gates = new Map<string, FrontendDocumentFeedbackGatesPhaseArrived>();
let listener: http.Server;
let origin = '';
let username = '';
let userId: number;
let profileId = '';
let views = '';
let switchTarget: Awaited<ReturnType<typeof userService.createProfile>> | undefined;

/** The channels are identical for real login and the server-owned feedback-only
 * fixture. No request field supplies an actor, generation or private link. */
function seedFeedback(req: express.Request, staged: express.Request['session']): void {
    flashPageNotice(req, {kind: 'success', messageKey: 'auth.loginDone'}, staged);
    const detached = {session: staged} as express.Request;
    req.flash.call(detached, 'frontend', 'auth.activated');
    req.flash.call(detached, 'frontend-link', JSON.stringify({context: staged.frontendContext,
        personalLink: 'https://example.invalid/private-feedback-fixture'}));
    req.flash.call(detached, 'legacy-native', 'Native fixture notice');
}

/** One configured store and real identity owners exercise their ordinary Express completion together. */
beforeAll(async function startFeedbackFixture() {
    await drainIntegrationDatabaseFixtures();

    /** Rebuild the guarded schema, persist the account and compose one real-store HTTP fixture with a named temporary native view. */
    await withIntegrationDatabaseFixture(async function prepareOwnedFixture() {
        await initializeIntegrationDatabase();
        username = `document-feedback-${randomUUID().slice(0, 8)}`;
        userId = await userService.registerUser(username, 'Document feedback', 'test-only-password', `${username}@example.invalid`);
        await userService.activateUser(userId);
        const account = await userService.getUserById(userId);
        profileId = account!.profiles[0].id;
        const app = express();
        views = await fs.mkdtemp(path.join(os.tmpdir(), 'surveyor-feedback-views-'));
        await fs.writeFile(path.join(views, 'native.pug'), 'each values, channel in messages\n  p= channel\n  each value in values\n    p= value\n');
        app.set('views', views);
        app.set('view engine', 'pug');
        app.use(express.json());
        app.use(session({secret: 'document-feedback-integration-only', resave: false, saveUninitialized: false,
            store: createSessionStore(AppDataSource.manager), cookie: {maxAge: 86_400_000}}));
        app.use(flash());

        /** Execute real account login and stage all feedback before identity completion, then adopt its completed Session/result. */
        app.post('/login', asyncHandler(async function login(req, res) {
            const actor = await captureApiActor(req);
            const completed = await userController.loginUserWithSession(req.body, req, {context: actor.context,

                /** Add fixture-selected channels to detached staging and prepare the declared public reply before commit. */
                prepareResult(staged) {
                    seedFeedback(req, staged);
                    return prepareIdentityReply(req, staged, 'loginIdentity');
                }});
            req.session = completed.session;
            sendPreparedJson(req, res, completed.result);
        }));

        /** Persist a fresh server-selected Session for consumption-only cases using the real account/store and ordinary save. */
        app.post('/seed-feedback', asyncHandler(async function seedFeedbackSession(req, res) {

            // These consumption-only cases need a fresh real persisted Session,
            // rather than repeating password validation with an unchanged account.
            const account = (await userService.getUserById(userId))!;
            req.session.auth = {user: account};
            req.session.profile = account.profiles.find(profile => profile.id === profileId)!;
            rotateFrontendSessionContext(req.session);
            seedFeedback(req, req.session);
            await persistSession(req.session);
            res.json({context: req.session.frontendContext});
        }));

        /** Complete actual scoped logout before adopting/delivering its prepared Session projection. */
        app.post('/logout', asyncHandler(async function logout(req, res) {
            const actor = await captureApiActor(req);
            const completed = await userController.logoutUserWithSession(req, {context: actor.context,
                prepareResult: staged => prepareIdentityReply(req, staged, 'logoutIdentity')});
            req.session = completed.session;
            sendPreparedJson(req, res, completed.result);
        }));

        /** Execute a real selected-Profile change with current captured scope and its precommit public reply. */
        app.post('/switch', asyncHandler(async function switchProfile(req, res) {
            const actor = await captureApiActor(req);
            const completed = await profileController.changeActiveProfileWithSession(req.body.profileId, req,
                {context: actor.context, prepareResult: staged => prepareIdentityReply(req, staged, 'switchIdentityProfile')});
            req.session = completed.session;
            sendPreparedJson(req, res, completed.result);
        }));

        /** Capture real authority, optionally hold before/after bootstrap consumption and select a controlled delivery outcome.
         * The gates never replace a store operation; redirect, render failure and dropped socket occur after actual bootstrap work. */
        app.get('/document', asyncHandler(async function document(req, res) {

            // Admission freezes the actor before the optional pre-consumption hold.
            // Neither gate mutates Session, persistence, the response or production owners.
            await captureApiActor(req);
            const gate = gates.get(String(req.query.gate));
            if (gate?.phase === 'before') { gate.arrived.resolve(); await gate.release.promise; }
            const state = await bootstrap(req);
            if (gate?.phase === 'after') { gate.arrived.resolve(); await gate.release.promise; }
            if (req.query.redirect) {
                await applyPageEntry(req, res, state, {kind: 'redirect', url: '/users/dashboard', notice: null});
                return;
            }
            if (req.query.fail) throw new Error('Controlled render failure');
            if (req.query.drop) { req.socket.destroy(); return; }
            res.json(state);
        }));

        /** Hold a captured native document before actual channel consumption/rendering through the shared Pug owner. */
        app.get('/native', asyncHandler(async function native(req, res) {
            await captureApiActor(req);
            const gate = gates.get(String(req.query.gate));
            if (gate) { gate.arrived.resolve(); await gate.release.promise; }
            await renderNativeDocument(req, res, 'native', {});
        }));

        /** Complete the retained ordinary logout, then optionally delay its bounded feedback continuation before redirect delivery. */
        app.post('/completed-logout', asyncHandler(async function completedLogout(req, res) {

            // Exercise the actual retained ordinary identity boundary separately
            // from its now guarded feedback-only continuation.
            await captureApiActor(req);
            await userController.logoutUserOidc(req.session);
            const gate = gates.get(String(req.query.gate));
            if (gate) { gate.arrived.resolve(); await gate.release.promise; }
            await persistCompletedWorkflowFeedback(req, {kind: 'success', messageKey: 'auth.logoutDone'});
            res.redirect('/users/login');
        }));
        app.use('/expiry', admitFrontendDocument);
        app.get('/expiry', (_req, res) => res.status(204).end());

        /** Project one fresh real captured actor for post-completion Session/ownership assertions without persisting hydrated relations. */
        app.get('/actor', asyncHandler(async function actor(req, res) {
            const captured = await captureApiActor(req);
            res.json({context: captured.context, userId: captured.auth?.user?.id ?? null, profileId: captured.profile?.id ?? null});
        }));

        /** Expose controlled rendering failure as500 after production consumption, without modifying feedback or identity state. */
        app.use(function failedFixture(_error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) {
            res.status(500).json({failed: true});
        });
        listener = http.createServer(app);
        const listening = Promise.withResolvers<void>();
        listener.once('error', listening.reject);
        try {
            listener.listen(0, '127.0.0.1', listening.resolve);
            await listening.promise;
        } finally {
            listener.off('error', listening.reject);
        }
        const address = listener.address();
        if (!address || typeof address === 'string') throw new Error('The feedback fixture has no listener port');
        origin = `http://127.0.0.1:${address.port}`;

    })();
});

/** Release every explicit HTTP gate, drain registered work and close the owned listener/database before checked view cleanup. */
afterAll(async function closeFeedbackFixture() {
    for (const gate of gates.values()) gate.release.resolve();
    await drainIntegrationDatabaseFixtures();
    try {
        if (listener?.listening) {
            listener.closeAllConnections();
            await new Promise<void>((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
        }
    } finally {
        try { await closeIntegrationDatabase(); }
        finally {

            // Remove only this fixture's checked temporary directory even if another teardown step rejects.
            if (views && path.dirname(views) === os.tmpdir() && path.basename(views).startsWith('surveyor-feedback-views-')) {
                await fs.rm(views, {recursive: true, force: true});
            }
        }
    }
});

/** The actor returns only signed server cookies; its SID locates actual persistence for assertions. */
async function loginActor(currentCookie?: string, accountName = username) {
    const response = await fetch(`${origin}/login`, {method: 'POST', headers: {'Content-Type': 'application/json', Connection: 'close',
            ...(currentCookie ? {Cookie: currentCookie} : {})}, body: JSON.stringify({username: accountName, password: 'test-only-password'})});
    expect(response.status).toBe(200);
    const cookie = response.headers.getSetCookie()[0]?.split(';')[0] ?? currentCookie!;
    const signed = decodeURIComponent(cookie.slice(cookie.indexOf('=') + 1));
    const sessionId = signed.slice(2, signed.lastIndexOf('.'));
    const reply = await response.json();
    return {cookie, sessionId, context: reply.session.context as string};
}

/** Seed a fresh real feedback-only Session and retain only its issued cookie/ID after verifying actual stored account/Profile/context. */
async function feedbackActor() {
    const response = await fetch(`${origin}/seed-feedback`, {method: 'POST', headers: {Connection: 'close'}});
    expect(response.status).toBe(200);
    const cookie = response.headers.getSetCookie()[0]!.split(';')[0]!;
    const signed = decodeURIComponent(cookie.slice(cookie.indexOf('=') + 1));
    const sessionId = signed.slice(2, signed.lastIndexOf('.'));
    const reply = await response.json();
    expect(await readStoredSession(createSessionStore(AppDataSource.manager), sessionId))
        .toMatchObject({auth: {user: {id: userId}}, profile: {id: profileId}, frontendContext: reply.context});
    return {cookie, sessionId, context: reply.context as string};
}

/** Register a uniquely keyed before/after HTTP-consumption gate; the enclosing case and file teardown own release. */
function hold(phase: TestFrontendDocumentFeedbackPhase) {
    const key = randomUUID();
    const gate = {phase, arrived: deferred(), release: deferred()};
    gates.set(key, gate);
    return {key, ...gate};
}

/** Send one actual fixture request with an optional server-issued cookie, keeping redirects explicit and transport connections short-lived. */
function request(target: string, cookie?: string, method = 'GET') {
    return fetch(`${origin}${target}`, {method, redirect: 'manual', headers: {Connection: 'close', ...(cookie ? {Cookie: cookie} : {})}});
}

/** Observe the actual request while waiting for its gate so early failure or response completion cannot strand arrival. */
async function requireDocumentArrival(arrived: Promise<void>, pending: ReturnType<typeof request>): Promise<void> {
    await Promise.race([arrived, pending.then(response => {
        throw new Error(`Document completed with ${response.status} before its expected fixture gate`);
    })]);
}

/** The store projection and a fresh HTTP capture must both retain the actual completed logout. */
async function expectLoggedOut(actor: Awaited<ReturnType<typeof loginActor>>, context: string) {
    const stored = await readStoredSession(createSessionStore(AppDataSource.manager), actor.sessionId);
    expect(stored?.frontendContext).toBe(context);
    expect(Boolean(stored?.auth || stored?.profile)).toBe(false);
    const fresh = await request('/actor', actor.cookie);
    expect(fresh.status).toBe(200);
    expect(await fresh.json()).toEqual({context, userId: null, profileId: null});
}

/** Register actual feedback/identity races and durable consumption outcomes across Vue, native and redirect delivery paths. */
describe('document feedback with real Session persistence', () => {

    /** Hold a document after it consumes login feedback, complete actual logout and then finish the earlier captured response.
     * Both stored/freshly captured authority must remain logged out even though that response retains its admitted old view. */
    it('cannot restore the former account when a notice-consuming document finishes after logout', withIntegrationDatabaseFixture(async () => {
        const actor = await loginActor();
        const gate = hold('after');
        const pending = request(`/document?gate=${gate.key}`, actor.cookie);
        try {
            await requireDocumentArrival(gate.arrived.promise, pending);
            const logout = await request('/logout', actor.cookie, 'POST');
            expect(logout.status).toBe(200);
            const completed = await logout.json();
            expect(completed.session.context).not.toBe(actor.context);
            await expectLoggedOut(actor, completed.session.context);
            gate.release.resolve();
            const document = await pending;
            const state = await document.json() as FrontendBootstrap;
            expect(state.session.activeProfile?.id).toBe(profileId);
            expect(state.pageNotice?.messageKey).toBe('auth.loginDone');
            await expectLoggedOut(actor, completed.session.context);
        } finally { gate.release.resolve(); await Promise.allSettled([pending]); }
    }));

    /** Logout after document actor capture but before durable feedback consumption, then release the held response.
     * Captured view context remains its own admission while obsolete feedback is omitted and persisted logout survives. */
    it('omits stale feedback when logout wins before consumption and preserves captured document authority', withIntegrationDatabaseFixture(async () => {
        const actor = await loginActor();
        const gate = hold('before');
        const pending = request(`/document?gate=${gate.key}`, actor.cookie);
        try {
            await requireDocumentArrival(gate.arrived.promise, pending);
            const logout = await request('/logout', actor.cookie, 'POST');
            const completed = await logout.json();
            gate.release.resolve();
            const document = await pending;
            expect(document.status).toBe(200);
            const state = await document.json() as FrontendBootstrap;
            expect(state.session.context).toBe(actor.context);
            expect(state.session.activeProfile?.id).toBe(profileId);
            expect(state.pageNotice).toBeUndefined();
            await expectLoggedOut(actor, completed.session.context);
        } finally { gate.release.resolve(); await Promise.allSettled([pending]); }
    }));

    /** Hold two real requests after loading the same Session generation and release them together toward consumption.
     * Exactly one response receives the notice, both retain the captured context and later actor capture stays unchanged. */
    it('consumes a same-generation notice once across two requests that loaded it together', withIntegrationDatabaseFixture(async () => {
        const actor = await loginActor();
        const first = hold('before');
        const second = hold('before');
        const requests = [request(`/document?gate=${first.key}`, actor.cookie), request(`/document?gate=${second.key}`, actor.cookie)];
        try {
            await Promise.all([requireDocumentArrival(first.arrived.promise, requests[0]!),
                requireDocumentArrival(second.arrived.promise, requests[1]!)]);
            first.release.resolve(); second.release.resolve();
            const states = await Promise.all(requests.map(async pending => await (await pending).json() as FrontendBootstrap));
            expect(states.filter(state => state.pageNotice?.messageKey === 'auth.loginDone')).toHaveLength(1);
            expect(states.every(state => state.session.context === actor.context)).toBe(true);
            const fresh = await request('/actor', actor.cookie);
            expect(await fresh.json()).toEqual({context: actor.context, userId, profileId});
        } finally { first.release.resolve(); second.release.resolve(); await Promise.allSettled(requests); }
    }));

    /** Complete a real selected-Profile switch while the old document waits on either side of consumption.
     * Old captured response/notice eligibility follows that phase, while a fresh request must retain the committed new selection/context. */
    it.each(['before', 'after'] as const)('retains a completed profile switch when the old feedback document waits %s consumption', withIntegrationDatabaseFixture(async phase => {
        const actor = await loginActor();
        const extraProfile = switchTarget ??= await userService.createProfile(userId, 'Feedback switch target');
        const gate = hold(phase);
        const pending = request(`/document?gate=${gate.key}`, actor.cookie);
        try {
            await requireDocumentArrival(gate.arrived.promise, pending);
            const switched = await fetch(`${origin}/switch`, {method: 'POST', headers: {'Content-Type': 'application/json',
                    Connection: 'close', Cookie: actor.cookie}, body: JSON.stringify({profileId: extraProfile.id})});
            expect(switched.status).toBe(200);
            const completion = await switched.json();
            expect(completion.session.context).not.toBe(actor.context);
            expect(completion.session.activeProfile.id).toBe(extraProfile.id);
            gate.release.resolve();
            const response = await pending;
            const state = await response.json() as FrontendBootstrap;
            expect(state.session.context).toBe(actor.context);
            expect(state.session.activeProfile?.id).toBe(profileId);
            expect(state.pageNotice?.messageKey).toBe(phase === 'before' ? undefined : 'auth.loginDone');
            const captured = await request('/actor', actor.cookie);
            expect(await captured.json()).toEqual({context: completion.session.context, userId, profileId: extraProfile.id});
        } finally { gate.release.resolve(); await Promise.allSettled([pending]); }
    }));

    /** Request a public bootstrap without feedback or prior cookie and compare real Session row counts.
     * Successful anonymous projection must not initialize persistent identity or issue a cookie merely to inspect absent channels. */
    it('leaves no-feedback public visits uninitialized and creates no cookie or Session row', withIntegrationDatabaseFixture(async () => {
        const before = await AppDataSource.getRepository(Session).count();
        const response = await request('/document');
        expect(response.status).toBe(200);
        expect(response.headers.getSetCookie()).toEqual([]);
        const state = await response.json() as FrontendBootstrap;
        expect(state.session.kind).toBe('anonymous');
        expect(await AppDataSource.getRepository(Session).count()).toBe(before);
    }));

    /** Redirect after source bootstrap consumption and follow the same generation to a document destination.
     * The carried notice must arrive once there and remain absent on the next actual request. */
    it('carries a consumed notice through a same-generation redirect and consumes it only at its destination', withIntegrationDatabaseFixture(async () => {
        const actor = await feedbackActor();
        const redirect = await request('/document?redirect=1', actor.cookie);
        expect(redirect.status).toBe(302);
        expect(redirect.headers.get('location')).toContain('/users/dashboard');
        const destination = await request('/document', actor.cookie);
        expect((await destination.json() as FrontendBootstrap).pageNotice?.messageKey).toBe('auth.loginDone');
        const repeat = await request('/document', actor.cookie);
        expect((await repeat.json() as FrontendBootstrap).pageNotice).toBeUndefined();
    }));

    /** Hold the redirecting source after notice consumption, complete logout and then deliver that old redirect.
     * Its continuation must not restore identity or carry obsolete feedback into the later fixture document request. */
    it('omits carried feedback when logout wins after its source document consumed the notice', withIntegrationDatabaseFixture(async () => {
        const actor = await loginActor();
        const gate = hold('after');
        const pending = request(`/document?gate=${gate.key}&redirect=1`, actor.cookie);
        try {
            await requireDocumentArrival(gate.arrived.promise, pending);
            const logout = await request('/logout', actor.cookie, 'POST');
            const completed = await logout.json();
            gate.release.resolve();
            expect((await pending).status).toBe(302);
            await expectLoggedOut(actor, completed.session.context);
            const destination = await request('/document', actor.cookie);
            expect((await destination.json() as FrontendBootstrap).pageNotice).toBeUndefined();
        } finally { gate.release.resolve(); await Promise.allSettled([pending]); }
    }));

    /** Fail only fixture rendering after actual durable bootstrap consumption.
     * A later successful document must find the notice absent instead of replaying feedback after delivery failure. */
    it('does not replay a durably consumed notice when subsequent rendering fails', withIntegrationDatabaseFixture(async () => {
        const actor = await feedbackActor();
        const failed = await request('/document?fail=1', actor.cookie);
        expect(failed.status).toBe(500);
        const next = await request('/document', actor.cookie);
        expect((await next.json() as FrontendBootstrap).pageNotice).toBeUndefined();
    }));

    /** Destroy the actual response socket after bootstrap consumption, then read a fresh document with the issued cookie.
     * Both notice and private link remain consumed despite uncertain transport delivery. */
    it('keeps consumed feedback durable when the connection drops before response delivery', withIntegrationDatabaseFixture(async () => {
        const actor = await feedbackActor();
        await expect(request('/document?drop=1', actor.cookie)).rejects.toThrow();
        const next = await request('/document', actor.cookie);
        const state = await next.json() as FrontendBootstrap;
        expect(state.pageNotice).toBeUndefined();
        expect(state.personalLink).toBeUndefined();
    }));

    /** Consume the fixture's frontend identity-feedback and private-link channels through actual bootstrap handling.
     * Compare the explicit first values with a repeat request where both channels are absent. */
    it('consumes all Vue channels once and binds private links to the captured generation', withIntegrationDatabaseFixture(async () => {
        const actor = await feedbackActor();
        const first = await request('/document', actor.cookie);
        const state = await first.json() as FrontendBootstrap;
        expect(state.identityFeedback).toBe('auth.activated');
        expect(state.personalLink).toBe('https://example.invalid/private-feedback-fixture');
        const second = await request('/document', actor.cookie);
        const repeat = await second.json() as FrontendBootstrap;
        expect(repeat.identityFeedback).toBeUndefined();
        expect(repeat.personalLink).toBeUndefined();
    }));

    /** Remove only the stored legacy metadata pair after login and read through real current admission/consumption.
     * Derived context must omit the old private link without persisting a metadata repair or losing the actual account. */
    it('retains legacy metadata without initializing it and discards links for an obsolete generation', withIntegrationDatabaseFixture(async () => {
        const actor = await loginActor();
        const repository = AppDataSource.getRepository(Session);
        const row = await repository.findOneByOrFail({id: actor.sessionId});
        const legacy = JSON.parse(row.json);
        delete legacy.frontendContext; delete legacy.frontendCsrfToken;
        await repository.update({id: actor.sessionId}, {json: JSON.stringify(legacy)});
        const response = await request('/document', actor.cookie);
        const state = await response.json() as FrontendBootstrap;
        expect(state.session.context).toBeTruthy();
        expect(state.session.context).not.toBe(actor.context);
        expect(state.personalLink).toBeUndefined();
        expect(state.pageNotice?.messageKey).toBe('auth.loginDone');
        const after = JSON.parse((await repository.findOneByOrFail({id: actor.sessionId})).json);
        expect(after.frontendContext).toBeUndefined();
        expect(after.frontendCsrfToken).toBeUndefined();
        expect(after.auth.user.id).toBe(userId);
    }));

    /** Render all seeded native channels and inspect actual cleared flash JSON before a repeat and anonymous visit.
     * Empty feedback must not rewrite stored identity, emit another channel or initialize a public Session. */
    it('renders every native channel once and does not dirty empty feedback on a repeat', withIntegrationDatabaseFixture(async () => {
        const actor = await feedbackActor();
        const first = await request('/native', actor.cookie);
        expect(first.status).toBe(200);
        const html = await first.text();
        for (const channel of ['frontend', 'frontend-notice', 'frontend-link', 'legacy-native']) expect(html).toContain(channel);
        const repository = AppDataSource.getRepository(Session);
        const before = await repository.findOneByOrFail({id: actor.sessionId});
        expect(JSON.parse(before.json).flash).toEqual({});
        const second = await request('/native', actor.cookie);
        expect(second.status).toBe(200);
        expect(await second.text()).toBe('');
        expect((await repository.findOneByOrFail({id: actor.sessionId})).json === before.json).toBe(true);
        const publicVisit = await request('/native');
        expect(publicVisit.headers.getSetCookie()).toEqual([]);
    }));

    /** Hold a captured native request before consumption, complete logout and release rendering.
     * Stale channels must render empty while real stored/freshly captured logout authority stays final. */
    it('omits stale native channels when a later identity has already committed', withIntegrationDatabaseFixture(async () => {
        const actor = await loginActor();
        const gate = hold('before');
        const pending = request(`/native?gate=${gate.key}`, actor.cookie);
        try {
            await requireDocumentArrival(gate.arrived.promise, pending);
            const logout = await request('/logout', actor.cookie, 'POST');
            const completed = await logout.json();
            gate.release.resolve();
            const response = await pending;
            expect(response.status).toBe(200);
            expect(await response.text()).toBe('');
            await expectLoggedOut(actor, completed.session.context);
        } finally { gate.release.resolve(); await Promise.allSettled([pending]); }
    }));

    /** Hold the ordinary logout's feedback continuation, complete a later real login and then release the old notice write.
     * The new generation/actor and its own login feedback must survive the delayed earlier workflow. */
    it('does not overwrite a subsequent login when completed ordinary logout queues its notice late', withIntegrationDatabaseFixture(async () => {
        const actor = await loginActor();
        const gate = hold('after');
        const pending = request(`/completed-logout?gate=${gate.key}`, actor.cookie, 'POST');
        try {
            await requireDocumentArrival(gate.arrived.promise, pending);
            const later = await loginActor(actor.cookie);
            gate.release.resolve();
            expect((await pending).status).toBe(302);
            const captured = await request('/actor', actor.cookie);
            expect(await captured.json()).toEqual({context: later.context, userId, profileId});
            const notice = await request('/document', actor.cookie);
            expect((await notice.json() as FrontendBootstrap).pageNotice?.messageKey).toBe('auth.loginDone');
        } finally { gate.release.resolve(); await Promise.allSettled([pending]); }
    }));

    /** Remove a real account and reject only expiry-notice SQL after ordinary identity logout using a temporary trigger.
     * Keep the redirect, bounded diagnostic and changed anonymous stored generation without rejected feedback or restored authority. */
    it('logs expiry-notice persistence failure without rejecting or restoring the completed logout', withIntegrationDatabaseFixture(async () => {
        const extraName = `expired-${randomUUID().slice(0, 8)}`;
        const extraId = await userService.registerUser(extraName, 'Expired actor', 'test-only-password', `${extraName}@example.invalid`);
        await userService.activateUser(extraId);
        const actor = await loginActor(undefined, extraName);
        await userService.deleteUser(extraId);
        const trigger = `feedback_${randomUUID().replaceAll('-', '')}`;
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        let triggerCreated = false;
        try {

            // The existing ordinary logout (legacy error flash included) commits
            // first. Only the later bounded expiry notice is refused by real SQL.
            await AppDataSource.query(`CREATE TRIGGER ${trigger} BEFORE UPDATE ON session FOR EACH ROW
                BEGIN IF NEW.json LIKE '%auth.sessionExpired%' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Controlled feedback failure'; END IF; END`);
            triggerCreated = true;
            const response = await request('/expiry', actor.cookie);
            expect(response.status).toBe(302);
            expect(log).toHaveBeenCalledWith('[frontend]', {code: 'WORKFLOW_FEEDBACK_UNAVAILABLE'});
            const stored = await readStoredSession(createSessionStore(AppDataSource.manager), actor.sessionId);
            expect(Boolean(stored?.auth || stored?.profile)).toBe(false);
            expect(stored?.frontendContext).toBeTruthy();
            expect(stored?.frontendContext).not.toBe(actor.context);
            const row = await AppDataSource.getRepository(Session).findOneByOrFail({id: actor.sessionId});
            expect(row.json.includes('auth.sessionExpired')).toBe(false);
        } finally {
            try { if (triggerCreated) await AppDataSource.query(`DROP TRIGGER ${trigger}`); }
            finally { log.mockRestore(); }
        }
    }));
});
