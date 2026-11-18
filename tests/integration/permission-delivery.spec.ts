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
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {readPreparedPermissionOwnContributions} from '../../src/backend/controller/entity/access';
import {readPreparedPermissionOwnInvoiceProof} from '../../src/backend/controller/eventPoolController';
import {createSessionStore} from '../../src/backend/modules/database/services/UserService';
import type {NormalizedPermissionOwnContributionsContract} from '../../src/types/shared/ApiSchemas';
import {handleApiProblem} from '../../src/backend/modules/api/problem';
import {sendStoredApiBinary} from '../../src/backend/modules/api/transport';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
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
import settings from '../../src/backend/modules/settings';
import {persistIntegrationPermissionSession, persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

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
    app.post('/fixture-session/:profileId', asyncHandler(

        /**
         * Seed this owned server's real Session only for a Profile found in its supplied finite account roster.
         * Reject an unknown/nonaccount selection before assigning identity, then await the original Session save
         * before returning the empty successful response. This fixture route provides real cookie/store
         * evidence without replacing later actor rehydration or acting as a production authentication flow.
         */
        async (req, res) => {

            // Only this server-owned finite roster can be seeded; browser data never supplies account/controller facts.
            const profile = profiles.find(candidate => candidate.id === req.params.profileId);
            if (!profile?.user) { res.status(404).end(); return; }
            req.session.auth = {user: profile.user};
            req.session.profile = profile;
            await persistSession(req.session);
            res.status(204).end();
        }));

    // Bind prepared reads to the owned listener. Production action admission and binary delivery remain shared.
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
    async function cookie(profile: Profile): Promise<string> {
        const response = await fetch(`${origin}/fixture-session/${profile.id}`, {method: 'POST'});
        expect(response.status).toBe(204);
        const value = response.headers.get('set-cookie')?.split(';', 1)[0];
        if (!value) throw new Error('Fixture Session cookie missing');
        return value;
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
    return {origin, cookie, close};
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
