
/**
 * Integrates Profile migration, deactivation and account deletion through actual generated commands and initial documents.
 * Real account/guest login cookies, ORM ownership, Session staging and installed SSR graphs retain current authority;
 * token issuance, warm admission, preview and committed transfer/cleanup have separate observable effects. Mail templates
 * and recipients remain real while only delivery receipts are substituted. HTTP/bootstrap observations do not execute
 * browser hydration or external provider/SMTP behavior, and legacy metadata rows are explicit saved fixture inputs.
 */

import type {
    NormalizedPermissionChangeReviewContract,
    ProfileMigrationTokenContract,
    ProfileWorkflowCompletionContract,
    SessionViewContract,
} from '../../src/types/shared/ApiSchemas';
import type {TestWorkflowHttpMethod} from '../../src/types/tests/TestFrontendTypes';
import type {TestRestCallback} from '../../src/types/tests/TestTypes';
import type {FrontendProfileWorkflowsDocumentResponse as DocumentResponse, FrontendProfileWorkflowsHttpSubmission as HttpSubmission, FrontendProfileWorkflowsPreview as Preview, FrontendProfileWorkflowsActor as Actor} from '../../src/types/tests/TestIdentityTypes';
import type {SessionData} from 'express-session';
import type {FrontendBootstrap} from '../../src/types/shared/FrontendTypes';

import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {User} from '../../src/backend/modules/database/entities/user/User';
import {Guest} from '../../src/backend/modules/database/entities/user/Guest';
import {Session} from '../../src/backend/modules/database/entities/session/Session';
import * as userService from '../../src/backend/modules/database/services/UserService';
import mailer from '../../src/backend/modules/email';
import * as emailOwner from '../../src/backend/modules/email';
import settings from '../../src/backend/modules/settings';
import {decodeBootstrap} from '../../src/frontend/app/hydration/serializeBootstrap';
import {registerLocalAccount} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';
import {prepareFrontendSsrModules} from '../support/frontendRenderer';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {createTranslator} from '../../src/common/localization/translator';

let listener: http.Server | undefined;
let origin = '';

/** Keep only actual server cookies while using the same native Fetch boundary as the existing HTTP integration. */
function createHttpActor() {
    let cookie = '';

    /** Send one real request with this actor's issued cookies, selected encoding and explicit origin/evidence, then consume its body. */
    async function dispatch(method: TestWorkflowHttpMethod, target: string, submission?: HttpSubmission): Promise<DocumentResponse> {
        const headers = new Headers({Connection: 'close', ...submission?.headers});
        if (cookie) headers.set('Cookie', cookie);
        if (method !== 'GET') {
            headers.set('Origin', submission?.origin ?? origin);
            if (submission?.json !== undefined) headers.set('Content-Type', 'application/json');
            else if (submission?.fields) headers.set('Content-Type', 'application/x-www-form-urlencoded');
        }
        let body: string | URLSearchParams | undefined;
        if (submission?.json !== undefined) body = JSON.stringify(submission.json);
        else if (submission?.fields) body = new URLSearchParams(submission.fields);
        const response = await fetch(new URL(target, origin), {method, headers, redirect: 'manual', body});

        // Express owns all session creation, signatures and persistence. The fixture
        // merely returns its emitted cookie on later requests from this one actor.
        const received = response.headers.getSetCookie();
        if (received.length) cookie = received.map(function cookiePair(value) { return value.split(';')[0]; }).join('; ');
        return {status: response.status, headers: response.headers, text: await response.text()};
    }

    /** Read without a request body while preserving optional captured context/locale headers and this actor's cookie jar. */
    function get(target: string, headers?: Record<string, string>): Promise<DocumentResponse> { return dispatch('GET', target, {headers}); }

    /** Submit native form fields with an explicit origin; the real application retains parsing and route admission. */
    function post(target: string, fields: Record<string, string>, requestOrigin = origin): Promise<DocumentResponse> {
        return dispatch('POST', target, {fields, origin: requestOrigin});
    }

    /** Send generated POST fields with caller-held Session evidence and optional adverse origin, without manufacturing identity. */
    function postJson(target: string, body: unknown, headers: Record<string, string>, requestOrigin = origin): Promise<DocumentResponse> {
        return dispatch('POST', target, {json: body, headers, origin: requestOrigin});
    }

    /** Submit the account-deletion body's explicit confirmation using its real DELETE operation and captured evidence. */
    function deleteJson(target: string, body: unknown, headers: Record<string, string>): Promise<DocumentResponse> {
        return dispatch('DELETE', target, {json: body, headers});
    }

    /** Select a Profile through the actual PUT identity operation, retaining the same server-issued cookie actor. */
    function putJson(target: string, fields: Record<string, string>, headers: Record<string, string>): Promise<DocumentResponse> {
        return dispatch('PUT', target, {json: fields, headers});
    }

    /** Invoke a declared body-free POST such as deliberate token issuance with the actor's actual transport evidence. */
    function postEmpty(target: string, headers: Record<string, string>): Promise<DocumentResponse> {
        return dispatch('POST', target, {headers});
    }

    /** Locate only this actor's real persisted session for a legacy-format fixture;
     * no signature, Session object or authenticated request is manufactured here. */
    function sessionId(): string {
        const value = cookie.split('; ').find(pair => pair.startsWith('connect.sid='))?.slice('connect.sid='.length);
        const signed = value ? decodeURIComponent(value) : '';
        if (!signed.startsWith('s:') || signed.lastIndexOf('.') < 3) throw new Error('The actor has no signed server session cookie.');
        return signed.slice(2, signed.lastIndexOf('.'));
    }
    return {get, post, postJson, putJson, deleteJson, postEmpty, sessionId};
}

/** Admit the real persistence/application owners and wait for their pure renderer
 * infrastructure before opening the fixture listener, matching installed startup. */
async function prepareApplicationListener(rendererReady: Promise<void>): Promise<void> {
    await initializeIntegrationDatabase();

    // Replace only external delivery. Actual routing, account/profile decisions,
    // sessions and persistence remain intact, including deliberately retained partial failures.
    vi.spyOn(mailer, 'sendMigrationEmail').mockResolvedValue();
    vi.spyOn(mailer, 'sendDeletionEmail').mockResolvedValue();

    // Preserve real recipient/template preparation, replacing only the returned
    // external SMTP delivery receipt for committed migration/deletion operations.
    for (const method of ['prepareMigrationEmail', 'prepareDeletionEmail'] as const) {
        const prepare = emailOwner[method];
        vi.spyOn(emailOwner, method).mockImplementation(((...args: Parameters<typeof prepare>) => {
            (prepare as TestRestCallback<Parameters<typeof prepare>, unknown>)(...args);
            return {deliver: vi.fn().mockResolvedValue(true)};
        }) as typeof prepare);
    }
    const application = (await vi.importActual<typeof import('../../src/backend/app')>('../../src/backend/app')).default;

    // Module preparation is independent of persistence. Its failure must prevent
    // HTTP readiness while the shared hook still awaits both preparation branches.
    await rendererReady;
    listener = http.createServer(application);
    await new Promise<void>(function listenLocally(resolve) { listener!.listen(0, '127.0.0.1', resolve); });
    const address = listener.address();
    if (!address || typeof address === 'string') throw new Error('The workflow integration listener has no local port.');
    origin = `http://127.0.0.1:${address.port}`;
    vi.spyOn(settings, 'value', 'get').mockReturnValue({...settings.value, rootUrl: origin});
}

/** Keep compiler readiness in suite infrastructure and all actual actor/request
 * assertions under their existing deadlines. Await both branches before teardown. */
async function prepareApplicationInfrastructure(): Promise<void> {
    const rendererReady = prepareFrontendSsrModules(['ProfileWorkflowPage']);
    const preparation = await Promise.allSettled([prepareApplicationListener(rendererReady), rendererReady]);

    // A failed module lookup or database setup must not leave its independent
    // branch running when the suite closes its listener/session store/database.
    for (const result of preparation) if (result.status === 'rejected') throw result.reason;
}

/** Vitest parses hook parameters as fixtures. Keep its entry point argument-free
 * while the existing database owner tracks the entire real setup internally. */
beforeAll(async function prepareRealApplication(): Promise<void> {
    await withIntegrationDatabaseFixture(prepareApplicationInfrastructure)();
});

/** Drain registered work before clearing call observations, retaining installed delivery substitutions for the next case. */
afterEach(async () => {
    await drainIntegrationDatabaseFixtures();
    vi.clearAllMocks();
});
afterAll(async function retireRealApplication() {

    // A framework hook timeout does not stop its callback. Retain the complete
    // parallel preparation before closing its listener, spies or real database.
    await drainIntegrationDatabaseFixtures();
    if (listener) await new Promise<void>(function closeLocally(resolve, reject) {
        listener!.close(function closed(error) { if (error) reject(error); else resolve(); });
    });
    vi.restoreAllMocks();
    await closeIntegrationDatabase();
});

const compatibleAccounts = new Map<string, Promise<Awaited<ReturnType<typeof registerLocalAccount>>>>();

/** Compatible read/token cases reuse only committed accounts. Every actor still
 * logs in through the real application and receives a fresh stored cookie Session. */
async function accountActor(cohort?: string): Promise<Actor> {

    /** Persist and activate one real account for this compatible cohort; later calls still perform independent HTTP login. */
    async function createAccount() {
        const account = await registerLocalAccount('p1-workflow');
        await userService.activateUser(account.id);
        return account;
    }
    let preparing = cohort ? compatibleAccounts.get(cohort) : undefined;
    if (!preparing) {
        preparing = createAccount();
        if (cohort) compatibleAccounts.set(cohort, preparing);
    }
    const user = await preparing;
    const agent = createHttpActor();
    const anonymous = JSON.parse((await agent.get('/api/v1/session')).text) as SessionViewContract;
    expect((await agent.postJson('/api/v1/auth/login', {username: user.username, password: 'initial-secret'},
        {'X-Surveyor-Api-Compatibility': anonymous.deployment.apiCompatibility})).status).toBe(200);
    const profiles = await userService.getProfilesForUser(user.id);
    if (!profiles[0]) throw new Error('The registered account has no profile.');
    return {agent, username: user.username, userId: user.id, profileId: profiles[0].id};
}

/** A guest link uses its existing HTTP login owner without supplying an account identity. */
async function guestActor(name = `P1 guest ${randomUUID().slice(0, 8)}`): Promise<Actor> {
    const guest = await userService.createGuest(name);
    const agent = createHttpActor();
    expect((await agent.get(`/guest/${guest.id}/login/${guest.token}`)).status).toBe(302);
    return {agent, username: guest.username, guestId: guest.id, profileId: guest.profile.id};
}

/** Decode the emitted document through the real exhaustive browser admission codec. */
async function documentState(html: string): Promise<FrontendBootstrap> {
    const value = /<script id="surveyor-frontend-state" type="application\/json">([^<]+)<\/script>/u.exec(html)?.[1];
    if (!value) throw new Error('The workflow document did not emit bootstrap state.');
    return decodeBootstrap(JSON.parse(value));
}

/** Read one actual admitted workflow document in English, require private no-store and decode its emitted bootstrap. */
async function workflowDocument(actor: Actor, suffix: string) {
    const response = await actor.agent.get('/users/' + suffix + '?locale=en');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    return {response, state: await documentState(response.text)};
}

/** JSON commands carry the same actual session evidence returned to the browser. */
function apiReceipt(state: Pick<FrontendBootstrap, 'session'>): Record<string, string> {
    if (!state.session.context || !state.session.csrfToken) throw new Error('A private workflow needs admitted session evidence.');
    return {'X-Surveyor-Context': state.session.context, 'X-CSRF-Token': state.session.csrfToken,
        'X-Surveyor-Api-Compatibility': state.session.deployment.apiCompatibility, 'X-Surveyor-Locale': state.session.locale};
}

/** Submit exact confirmation text to the appropriate read-only removal preview. */
function previewRemoval(actor: Actor, suffix: string, state: Pick<FrontendBootstrap, 'session'>, fields: Record<string, string>) {
    const path = suffix === 'account/delete' ? '/api/v1/account/deletion-review' : '/api/v1/profiles/current/deactivation-review';
    return actor.agent.postJson(path, fields, apiReceipt(state));
}

/** Read the held report in the original HTTP Session and select its exact generated acknowledgement. */
async function removalAcknowledgement(actor: Actor, suffix: string, state: Pick<FrontendBootstrap, 'session'>, fields: Record<string, string>) {
    const response = await previewRemoval(actor, suffix, state, fields);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const report = JSON.parse(response.text) as NormalizedPermissionChangeReviewContract;
    expect(contractValidator('NormalizedPermissionChangeReview')(report)).toBe(true);
    return {reviewToken: report.reviewToken, prospectiveGroupIds: report.prospectiveGroupIds};
}

/** Complete the current reviewed workflow once and deliver its semantic receipt. */
async function postWorkflow(actor: Actor, suffix: string, state: Pick<FrontendBootstrap, 'session'>, fields: Record<string, string>) {
    const acknowledgement = await removalAcknowledgement(actor, suffix, state, fields);
    const body = {...fields, acknowledgement};
    const response = suffix === 'account/delete'
        ? await actor.agent.deleteJson('/api/v1/account', body, apiReceipt(state))
        : await actor.agent.postJson('/api/v1/profiles/current/deactivate', body, apiReceipt(state));
    expect(response.status).toBe(200);
    return response;
}

/** Preview is a generated read-only operation; the existing business check still owns its limited result. */
function previewRequest(actor: Actor, state: Pick<FrontendBootstrap, 'session'>, token: string): Promise<DocumentResponse> {
    return actor.agent.postJson('/api/v1/profiles/migration/preview', {token}, apiReceipt(state));
}

/** Request the real token preview, require private successful delivery and parse its limited admitted/denied union. */
async function previewMigration(actor: Actor, state: Pick<FrontendBootstrap, 'session'>, token: string) {
    const response = await previewRequest(actor, state, token);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    return {response, preview: JSON.parse(response.text) as Preview};
}

/** Send only the exact bearer and receipt from the selected preview, under the receiver's actual Session. */
async function confirmMigration(actor: Actor, state: Pick<FrontendBootstrap, 'session'>, preview: Preview, expectedStatus = 200) {
    if (preview.kind !== 'preview') throw new Error('Expected admitted transfer consequences.');
    const {reviewToken, prospectiveGroupIds} = preview.consequences;
    const response = await actor.agent.postJson('/api/v1/profiles/migration/execute',
        {token: preview.token, acknowledgement: {reviewToken, prospectiveGroupIds}}, apiReceipt(state));
    expect(response.status).toBe(expectedStatus);
    return response;
}

/** Read the current public Session projection through the actual actor cookie, requiring successful delivery before decoding. */
async function sessionOf(actor: Actor): Promise<SessionViewContract> {
    const response = await actor.agent.get('/api/v1/session');
    expect(response.status).toBe(200);
    return JSON.parse(response.text);
}

/** JSON stages consume the actual Session read and explicit issuance command;
 * initial-document rendering has its own route-entry witnesses below. */
async function issueMigrationToken(actor: Actor) {
    const state = {session: await sessionOf(actor)};
    const response = await actor.agent.postEmpty('/api/v1/profiles/migration/token', apiReceipt(state));
    expect(response.status).toBe(200);
    const result = JSON.parse(response.text) as ProfileMigrationTokenContract;
    expect(contractValidator('ProfileMigrationToken')(result)).toBe(true);
    expect((await userService.getProfileById(actor.profileId))!.migrationToken).toBe(result.token);
    return {state, token: result.token};
}

/** Register actual token, transfer and deletion journeys with independent identities or explicitly compatible committed account cohorts. */
describe('shared profile workflows through versioned SPA commands and initial document entry', () => {

    /** Compare native document token rotation, read-only warm entry and deliberate generated token issuance for account/guest owners.
     * Each result is checked against the actual saved token, without conflating document entry with a warm read. */
    it.each(['account', 'guest'] as const)('keeps document, warm and explicit token issuance distinct for %s', withIntegrationDatabaseFixture(async function ownsTokenStages(kind) {
        const actor = kind === 'account' ? await accountActor('nonconsuming-source') : await guestActor();
        const before = (await userService.getProfileById(actor.profileId))!.migrationToken;
        const first = await workflowDocument(actor, 'profile/migrate/request');
        expect(first.state.profileWorkflow?.kind).toBe('token');
        if (first.state.profileWorkflow?.kind !== 'token') throw new Error('Expected the migration token document.');
        const documentToken = first.state.profileWorkflow.token;
        expect(documentToken).not.toBe(before);
        expect((await userService.getProfileById(actor.profileId))!.migrationToken).toBe(documentToken);
        const admission = await actor.agent.get('/api/v1/profiles/workflow-entry?kind=token&returnTo=%2Fusers%2Fprofile%2Fmigrate%2Frequest',
            {'X-Surveyor-Context': first.state.session.context!});
        expect(admission.status).toBe(200);
        expect(JSON.parse(admission.text)).toEqual({entry: {kind: 'render'}});
        expect((await userService.getProfileById(actor.profileId))!.migrationToken).toBe(documentToken);
        const explicit = await issueMigrationToken(actor);
        expect(explicit.token).not.toBe(documentToken);

        // Initial-document GET deliberately rotates again; warm admission and the
        // explicit JSON command above keep their separate unchanged/changed oracles.
        const second = await workflowDocument(actor, 'profile/migrate/request');
        expect(second.state.profileWorkflow).not.toEqual(first.state.profileWorkflow);
        if (second.state.profileWorkflow?.kind !== 'token') throw new Error('Expected the second migration token document.');
        expect(second.state.profileWorkflow.token).not.toBe(explicit.token);
        expect(first.response.headers.get('location')).toBeNull();
        expect(first.response.text).not.toContain('/profile/migrate/show?token=');
    }));

    /** Preview a real account/guest migration capability as another logged-in account and compare the exact approved narrow fields.
     * Token ownership, recipient active selection and absence of cleanup mail remain unchanged by this read-only operation. */
    it.each(['account', 'guest'] as const)('previews explicit %s fields without transferring ownership or serializing private relations', withIntegrationDatabaseFixture(async function previewsOnly(kind) {
        const source = kind === 'account' ? await accountActor('nonconsuming-source') : await guestActor('Preview <b>source</b>');
        const recipient = await accountActor('nonconsuming-recipient');
        const sourceProfile = (await userService.getProfileById(source.profileId))!;
        const sourceAccount = source.userId ? await userService.getUserById(source.userId) : null;
        const owner = sourceAccount ? {kind: 'account', name: sourceAccount.name, username: sourceAccount.username, email: sourceAccount.email}
            : {kind: 'guest', username: source.username, email: null};
        const {token} = await issueMigrationToken(source);
        const entry = await workflowDocument(recipient, 'profile/migrate/show');
        expect(entry.state.profileWorkflow).toEqual({kind: 'entry'});
        const {preview} = await previewMigration(recipient, entry.state, token);
        expect((await recipient.agent.post('/users/profile/migrate/show', {token})).status).toBe(404);

        // Native preview may disclose these fields to a token holder. The adapter
        // must not broaden that projection to credentials or nested ORM relations.
        expect(preview.kind).toBe('preview');
        if (preview.kind !== 'preview') throw new Error('Expected a token-admitted preview.');
        expect(preview.profile).toEqual({id: source.profileId, name: sourceProfile.name, owner});
        expect(preview.token).toBe(token);
        expect(preview.consequences).toMatchObject({reviewToken: expect.stringMatching(/^"edit-[A-Za-z0-9_-]+"$/u), prospectiveGroupIds: []});
        expect(JSON.stringify(preview)).not.toMatch(/"(?:password|activationToken|resetToken|profiles|guestToken)"/u);
        const stored = await userService.getProfileById(source.profileId);
        expect(stored).toMatchObject(kind === 'account' ? {userId: source.userId, migrationToken: token}
            : {guestId: source.guestId, migrationToken: token});
        expect((await sessionOf(recipient)).activeProfile?.id).toBe(recipient.profileId);
        expect(mailer.sendMigrationEmail).not.toHaveBeenCalled();
        expect(mailer.sendDeletionEmail).not.toHaveBeenCalled();
    }));

    /** Compare invalid capability preview with account-only guest admission through actual document/API routes.
     * The limited denial and redirect leave both real principals and the recipient's selected Profile intact. */
    it('rejects an invalid preview token and account-only guest entry without changing either identity', withIntegrationDatabaseFixture(async function rejectsPreviewAdmission() {
        const recipient = await accountActor('nonconsuming-recipient');
        const guest = await guestActor();
        const entry = {state: {session: await sessionOf(recipient)}};
        const invalid = await previewMigration(recipient, entry.state, 'invalid-migration-token');
        expect(invalid.preview).toEqual({kind: 'denied', status: 401, messageKey: 'profile.invalidMigrationToken'});
        const response = await guest.agent.get('/users/profile/migrate/show');
        expect(response.status).toBe(302);
        expect(response.headers.get('location')).toContain('/users/login?next=');
        const guestDocument = await workflowDocument(guest, 'account/delete');
        expect((await previewRequest(guest, guestDocument.state, 'invalid-migration-token')).status).toBe(403);
        expect((await sessionOf(guest)).kind).toBe('guest');
        expect((await sessionOf(recipient)).activeProfile?.id).toBe(recipient.profileId);
    }));

    /** Transfer actual guest/last-account/retained-account ownership and compare the exact corresponding cleanup completion.
     * The used capability is consumed once while recipient selection remains its own existing Profile. */
    it.each([
        {owner: 'guest', key: 'profile.migrationCompletedGuestDeleted', suffix: 'Previous guest account permanently deleted!'},
        {owner: 'account-deleted', key: 'profile.migrationCompletedAccountDeleted', suffix: 'Previous user account permanently deleted!'},
        {owner: 'account-retained', key: 'profile.migrationCompleted', suffix: ''},
    ] as const)('executes the existing $owner transfer and reports its exact semantic cleanup notice', withIntegrationDatabaseFixture(async function executesTransfer(candidate) {
        const source = candidate.owner === 'guest' ? await guestActor() : await accountActor();
        if (candidate.owner === 'account-retained') await userService.createProfile(source.userId!, 'Remaining source profile');
        const recipient = await accountActor();
        const issued = await issueMigrationToken(source);
        const token = issued.token;
        const entry = {state: {session: await sessionOf(recipient)}};
        const {preview} = await previewMigration(recipient, entry.state, token);
        expect(preview.kind).toBe('preview');

        // The older loaded client receives the update signal before request validation.
        const endpoint = '/api/v1/profiles/migration/execute';
        const outdated = await recipient.agent.postJson(endpoint, {token}, {...apiReceipt(entry.state),
            'X-Surveyor-Api-Compatibility': 'v1-2026-11-23-normalized-permissions'});
        expect(outdated.status).toBe(409);
        expect(JSON.parse(outdated.text)).toMatchObject({code: 'CLIENT_UPDATE_REQUIRED'});

        // Neither a current request without confirmation nor another receiver's review executes the transfer.
        const unreviewed = await recipient.agent.postJson(endpoint, {token}, apiReceipt(entry.state));
        expect(unreviewed.status).toBe(400);
        expect(JSON.parse(unreviewed.text)).toMatchObject({code: 'VALIDATION_FAILED'});
        const otherRecipient = await accountActor();
        const otherEntry = {session: await sessionOf(otherRecipient)};
        const {preview: otherPreview} = await previewMigration(otherRecipient, otherEntry, token);
        const foreignReview = await confirmMigration(recipient, entry.state, otherPreview, 412);
        expect(JSON.parse(foreignReview.text)).toMatchObject({code: 'PRECONDITION_FAILED'});
        expect(await userService.getProfileById(source.profileId)).toMatchObject({userId: source.userId ?? null,
            guestId: source.guestId ?? null, migrationToken: token});
        expect(mailer.sendMigrationEmail).not.toHaveBeenCalled();
        const response = await confirmMigration(recipient, entry.state, preview);

        // The shared transfer commits previous-owner cleanup with its prepared
        // completion. Separate real-ORM cases exercise competing capabilities.
        const completion = JSON.parse(response.text) as ProfileWorkflowCompletionContract;
        expect(completion).toMatchObject({destination: '/users/profile/manage',
            resultingContext: entry.state.session.context, notice: {kind: 'success', messageKey: candidate.key}, redirect: null});
        expect(completion).not.toHaveProperty('message');

        // Retain the complete original notice, including the empty cleanup
        // suffix, through the key actually selected by the integrated command.
        expect(createTranslator('en').t(candidate.key)).toBe(`Migration successful. ${candidate.suffix}`);
        expect(await userService.getProfileById(source.profileId)).toMatchObject({userId: recipient.userId,
            guestId: null, migrationToken: null, migrationTokenExpiration: null, defaultForOwner: false});
        if (candidate.owner === 'guest') expect(await AppDataSource.getRepository(Guest).findOneBy({id: source.guestId!})).toBeNull();
        else {
            const previousOwner = await AppDataSource.getRepository(User).findOneBy({id: source.userId!});
            if (candidate.owner === 'account-retained') expect(previousOwner).not.toBeNull();
            else expect(previousOwner).toBeNull();
        }
        expect((await sessionOf(recipient)).activeProfile?.id).toBe(recipient.profileId);
        const invalid = await confirmMigration(recipient, entry.state, preview, 401);
        expect(JSON.parse(invalid.text)).toMatchObject({status: 401, code: 'TOKEN_INVALID'});
        expect((await sessionOf(recipient)).activeProfile?.id).toBe(recipient.profileId);
    }));

    /** Persist only a partial legacy metadata pair, then execute real transfer with the derived admitted context.
     * Completion/header/current Session agree without repairing or rotating those stored historical fields incidentally. */
    it('confirms transfer in the admitted derived context when a stored legacy metadata pair is partial', withIntegrationDatabaseFixture(async function preservesLegacyCompletionScope() {
        const source = await guestActor();
        const recipient = await accountActor();
        const repository = AppDataSource.getRepository(Session);
        const storedRow = await repository.findOneByOrFail({id: recipient.agent.sessionId()});
        const stored = JSON.parse(storedRow.json) as SessionData;
        const partialContext = 'partial-legacy-' + randomUUID();
        stored.frontendContext = partialContext;
        delete stored.frontendCsrfToken;

        // Change only the persisted fixture's historical metadata shape. All
        // subsequent admission, transfer and response delivery use the actual app.
        await repository.update(storedRow.id, {json: JSON.stringify(stored)});

        const issued = await workflowDocument(source, 'profile/migrate/request');
        if (issued.state.profileWorkflow?.kind !== 'token') throw new Error('Expected the issued migration token.');
        const entry = await workflowDocument(recipient, 'profile/migrate/show');
        expect(entry.state.session.context).toBeTypeOf('string');
        expect(entry.state.session.context).not.toBe(partialContext);
        const {preview} = await previewMigration(recipient, entry.state, issued.state.profileWorkflow.token);
        const response = await confirmMigration(recipient, entry.state, preview);
        const completion = JSON.parse(response.text) as ProfileWorkflowCompletionContract;
        expect(completion.resultingContext).toBe(entry.state.session.context);
        expect(response.headers.get('X-Surveyor-Context')).toBe(entry.state.session.context);
        expect((await sessionOf(recipient)).context).toBe(completion.resultingContext);
        expect(await userService.getProfileById(source.profileId)).toMatchObject({userId: recipient.userId});

        // Successful transport must not repair or rotate legacy metadata merely
        // to make its completion projection agree with the admitted actor.
        const after = JSON.parse((await repository.findOneByOrFail({id: storedRow.id})).json) as SessionData;
        expect(after.frontendContext).toBe(partialContext);
        expect(after.frontendCsrfToken).toBeUndefined();
    }));

    /** Reject only the prepared external delivery receipt after a real transfer/previous-owner cleanup.
     * Successful completion must retain the consumed token, recipient ownership and current Session despite that later failure. */
    it('confirms transfer and required cleanup despite a later external delivery failure', withIntegrationDatabaseFixture(async function confirmsCommittedTransfer() {
        const source = await accountActor();
        const recipient = await accountActor();
        const issued = await issueMigrationToken(source);
        const entry = {state: {session: await sessionOf(recipient)}};
        const {preview} = await previewMigration(recipient, entry.state, issued.token);
        const prepare = vi.mocked(emailOwner.prepareMigrationEmail).getMockImplementation()!;

        /** Retain real mail preparation and replace only the returned receipt's delivery promise with a controlled rejection. */
        vi.mocked(emailOwner.prepareMigrationEmail).mockImplementationOnce(function prepareFailedDelivery(...args) {
            prepare(...args);
            return {deliver: vi.fn().mockRejectedValue(new Error('Controlled external delivery failure'))};
        });
        const response = await confirmMigration(recipient, entry.state, preview);
        expect(JSON.parse(response.text)).toMatchObject({notice: {messageKey: 'profile.migrationCompletedAccountDeleted'}});
        expect(await userService.getProfileById(source.profileId)).toMatchObject({userId: recipient.userId, migrationToken: null});
        expect(await AppDataSource.getRepository(User).findOneBy({id: source.userId!})).toBeNull();
        expect((await sessionOf(recipient)).activeProfile?.id).toBe(recipient.profileId);
    }));

    /** Forge each authored context/CSRF/compatibility/origin class through real deactivation requests on a fresh Session.
     * Rejections must preserve saved ownership/account state and request no deletion notice. */
    it('rejects every read-only forged transport class before profile deactivation', withIntegrationDatabaseFixture(async function guardsJsonTransport() {
        const actor = await accountActor('transport-rejections');
        const state = {session: await sessionOf(actor)};
        const before = (await userService.getProfileById(actor.profileId))!;
        const fields = {name: before.name};
        const acknowledgement = await removalAcknowledgement(actor, 'profile/delete', state, fields);
        for (const boundary of ['context', 'csrf', 'compatibility', 'origin'] as const) {
            const headers = apiReceipt(state);
            let requestOrigin = origin;
            if (boundary === 'context') headers['X-Surveyor-Context'] = 'different-context';
            if (boundary === 'csrf') headers['X-CSRF-Token'] = 'different-csrf';
            if (boundary === 'compatibility') headers['X-Surveyor-Api-Compatibility'] = 'unsupported-compatibility';
            if (boundary === 'origin') requestOrigin = 'https://foreign.example.invalid';
            const response = await actor.agent.postJson('/api/v1/profiles/current/deactivate', {...fields, acknowledgement}, headers, requestOrigin);
            expect(response.status, boundary).toBe(boundary === 'csrf' || boundary === 'origin' ? 403 : 409);
            expect(await userService.getProfileById(actor.profileId), boundary).toMatchObject({userId: actor.userId, name: before.name});
            expect(await AppDataSource.getRepository(User).findOneBy({id: actor.userId!}), boundary).not.toBeNull();
            expect(mailer.sendDeletionEmail, boundary).not.toHaveBeenCalled();
        }
    }));

    /** Switch the real selected Profile, then submit deactivation with the formerly admitted context.
     * The stale command must reject before changing the earlier Profile/account or preparing deletion mail. */
    it('rejects a formerly admitted actor after a real selected-Profile switch', withIntegrationDatabaseFixture(async function guardsStoredActor() {
        const actor = await accountActor();
        const state = {session: await sessionOf(actor)};
        const before = (await userService.getProfileById(actor.profileId))!;
        const fields = {name: before.name};
        const acknowledgement = await removalAcknowledgement(actor, 'profile/delete', state, fields);
        const sibling = await userService.createProfile(actor.userId!, 'A newly selected profile');
        expect((await actor.agent.putJson('/api/v1/auth/profile', {profileId: sibling.id}, apiReceipt(state))).status).toBe(200);
        expect((await actor.agent.postJson('/api/v1/profiles/current/deactivate', {...fields, acknowledgement}, apiReceipt(state))).status).toBe(409);
        expect(await userService.getProfileById(actor.profileId)).toMatchObject({userId: actor.userId, name: before.name});
        expect(await AppDataSource.getRepository(User).findOneBy({id: actor.userId!})).not.toBeNull();
        expect(mailer.sendDeletionEmail).not.toHaveBeenCalled();
    }));

    /** Submit wrong Profile-name/account-username confirmation through each generated preview.
     * Require the specific private-safe400 problem and unchanged saved ownership rather than relying on response status alone. */
    it.each(['profile/delete', 'account/delete'] as const)('rejects wrong confirmation before shared mutation for %s',
        withIntegrationDatabaseFixture(async function retainsConfirmationFailure(suffix) {
            const actor = await accountActor();
            const document = await workflowDocument(actor, suffix);
            const field = suffix === 'profile/delete' ? 'name' : 'username';
            const value = 'Incorrect confirmation';
            const response = await previewRemoval(actor, suffix, document.state, {[field]: value});
            expect(response.status).toBe(400);
            expect(JSON.parse(response.text)).toMatchObject({
                code: suffix === 'profile/delete' ? 'PROFILE_DEACTIVATION_CONFIRMATION_INVALID' : 'ACCOUNT_DELETION_CONFIRMATION_INVALID',
                status: 400, params: {},
                detail: suffix === 'profile/delete'
                    ? 'Enter the active profile name exactly to confirm profile deactivation.'
                    : 'Enter your account username exactly to confirm account deletion.',
            });
            expect(response.text).not.toContain(value);
            expect(await userService.getProfileById(actor.profileId)).toMatchObject({userId: actor.userId});
            expect(await AppDataSource.getRepository(User).findOneBy({id: actor.userId!})).not.toBeNull();
        }));

    /** Deactivate the selected Profile while a saved sibling is the account default.
     * Ownership/default detaches but participation history stays; the actual Session selects the remaining default with a new context. */
    it('deactivates the selected profile and chooses the existing remaining default', withIntegrationDatabaseFixture(async function selectsRemainingDefault() {
        const actor = await accountActor();
        const sibling = await userService.createProfile(actor.userId!, 'Remaining default');
        await userService.updateProfileDefault(sibling.id, true);
        const document = await workflowDocument(actor, 'profile/delete');
        const fields = {name: document.state.session.activeProfile!.name};
        const missing = await actor.agent.postJson('/api/v1/profiles/current/deactivate', fields, apiReceipt(document.state));
        expect(missing.status).toBe(400);
        expect(await userService.getProfileById(actor.profileId)).toMatchObject({userId: actor.userId});
        const response = await postWorkflow(actor, 'profile/delete', document.state, fields);

        // Profile records remain as shared participation history. Only ownership,
        // personal default status and the active selection follow shared deletion.
        const completion = JSON.parse(response.text) as ProfileWorkflowCompletionContract;
        expect(contractValidator('ProfileWorkflowCompletion')(completion)).toBe(true);
        expect(completion).toMatchObject({destination: '/users/profile/manage', redirect: null,
            notice: {kind: 'success', messageKey: 'profile.deactivationCompleted'}});
        expect(completion).not.toHaveProperty('message');
        expect(completion.resultingContext).not.toBe(document.state.session.context);
        expect(createTranslator('en').t('profile.deactivationCompleted')).toBe('Profile successfully deactivated. ');
        expect(await userService.getProfileById(actor.profileId)).toMatchObject({userId: null, defaultForOwner: false});
        expect((await sessionOf(actor)).activeProfile?.id).toBe(sibling.id);
        expect(await AppDataSource.getRepository(User).findOneBy({id: actor.userId!})).not.toBeNull();
    }));

    /** Deactivate an account's last Profile and compare the actual account cleanup, detached history and anonymous Session.
     * The completion uses local sign-out and one deletion notice without claiming provider-delivery behavior. */
    it('completes final-profile deactivation with local sign-out while preserving the detached profile', withIntegrationDatabaseFixture(async function completesFinalProfile() {
        const actor = await accountActor();
        const document = await workflowDocument(actor, 'profile/delete');
        const response = await postWorkflow(actor, 'profile/delete', document.state,
            {name: document.state.session.activeProfile!.name});

        expect(JSON.parse(response.text)).toMatchObject({destination: '/', redirect: null,
            notice: {kind: 'success', messageKey: 'profile.deactivationCompletedAccountDeleted'}});
        expect(await AppDataSource.getRepository(User).findOneBy({id: actor.userId!})).toBeNull();
        expect(await userService.getProfileById(actor.profileId)).toMatchObject({userId: null});
        expect(mailer.sendDeletionEmail).toHaveBeenCalledOnce();
        expect((await sessionOf(actor)).kind).toBe('anonymous');
    }));

    /** Delete the admitted account/guest through its generated command and retain the exact semantic completion.
     * Reload current Session and actual User/Guest absence to verify loss of local authority separately from provider/mail delivery. */
    it.each(['account', 'guest'] as const)('deletes the admitted %s identity and clears its real HTTP authority',
        withIntegrationDatabaseFixture(async function deletesNativeAccount(kind) {
            const actor = kind === 'account' ? await accountActor() : await guestActor();
            const document = await workflowDocument(actor, 'account/delete');
            const fields = {username: actor.username};
            const missing = await actor.agent.deleteJson('/api/v1/account', fields, apiReceipt(document.state));
            expect(missing.status).toBe(400);
            expect((await sessionOf(actor)).activeProfile?.id).toBe(actor.profileId);

            // A newly controlled Profile changes the reviewed account scope even without a Session switch.
            if (actor.userId !== undefined) {
                const acknowledgement = await removalAcknowledgement(actor, 'account/delete', document.state, fields);
                const added = await userService.createProfile(actor.userId, 'Added after reviewing account deletion');
                const stale = await actor.agent.deleteJson('/api/v1/account', {...fields, acknowledgement}, apiReceipt(document.state));
                expect(stale.status).toBe(412);
                expect(await userService.getProfileById(added.id)).toMatchObject({userId: actor.userId});
            }

            const response = await postWorkflow(actor, 'account/delete', document.state, fields);

            // The original logout owner selects this destination. No provider or
            // mail-delivery guarantee is inferred from its local fixture result.
            const completion = JSON.parse(response.text) as ProfileWorkflowCompletionContract;
            expect(contractValidator('ProfileWorkflowCompletion')(completion)).toBe(true);
            expect(completion).toMatchObject({destination: '/', redirect: null,
                notice: {kind: 'success', messageKey: 'profile.accountDeleted'}});
            expect(completion).not.toHaveProperty('message');
            expect(completion.resultingContext).not.toBe(document.state.session.context);
            expect((await sessionOf(actor)).kind).toBe('anonymous');
            if (kind === 'account') expect(await AppDataSource.getRepository(User).findOneBy({id: actor.userId!})).toBeNull();
            else expect(await AppDataSource.getRepository(Guest).findOneBy({id: actor.guestId!})).toBeNull();
        }));
});
