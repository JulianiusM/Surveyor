import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import session from 'express-session';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import type {PermissionResourceReference} from '../../src/types/PermissionPolicyTypes';
import type {PermissionHeaderTarget, PermissionStoredDecision} from '../../src/types/PermissionStorageTypes';
import {createPermissionHeaderHandler} from '../../src/backend/middleware/entityHeaderDownloadHandler';
import {captureApiActor} from '../../src/backend/modules/api/session';
import {handleApiProblem} from '../../src/backend/modules/api/problem';
import {sendStoredApiBinary} from '../../src/backend/modules/api/transport';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {EventInvoicePool} from '../../src/backend/modules/database/entities/event/EventInvoicePool';
import {EventInvoice} from '../../src/backend/modules/database/entities/event/EventInvoice';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/EntityAdminService';
import {readPermissionOwnInvoiceProof} from '../../src/backend/modules/invoice/reading';
import {asyncHandler} from '../../src/backend/modules/lib/asyncHandler';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/policies';
import settings from '../../src/backend/modules/settings';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture} from '../support/database';

const reading: PermissionStoredDecision = {capability: 'resource.read', responsibility: 'use', value: 'allow'};
let ownedDirectory: string;
let headerDirectory: string;
let proofDirectory: string;
let originalHeaderDirectory: string;
let originalProofDirectory: string;

/** Real roots carry no manufactured compatibility permissions or legacy admission. */
async function resource(owner: Profile, type: PermissionResourceReference['resourceType'], eventId?: string): Promise<PermissionResourceReference> {
    const row = await getRootRepository(AppDataSource.manager, type).save({id: randomUUID(), title: 'Private delivery fixture',
        description: 'Private delivery description', owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03',
        ...(eventId ? {event: {id: eventId}} : {})});
    return {resourceType: type, resourceId: row.id};
}

/** Fixture policy state is persisted by the actual canonical/compiled source owner. */
async function write(reference: PermissionResourceReference, target: PermissionHeaderTarget, cells: readonly PermissionStoredDecision[]): Promise<void> {
    await withLockedPermissionWrite(reference, target.kind === 'personal' ? [target.profileId] : [], manager =>
        writePermissionDecisions(manager, reference, target, cells));
}

/** Exercise real HTTP, stored Session admission, source permissions and existing binary transports.
 * The finite seed endpoint establishes only fixed fixture identities in MemoryStore. It is not an application
 * login, an authority stub or a production route, and every delivery rehydrates actual database ownership. */
async function deliveryServer(profiles: readonly Profile[]) {
    const store = new session.MemoryStore();
    const app = express();
    app.use(session({secret: 'permission-delivery-owned-fixture', resave: false, saveUninitialized: false, store}));
    app.post('/fixture-session/:profileId', asyncHandler(async (req, res) => {
        // Only this server-owned finite roster can be seeded; browser data never supplies account/controller facts.
        const profile = profiles.find(candidate => candidate.id === req.params.profileId);
        if (!profile?.user) { res.status(404).end(); return; }
        req.session.auth = {user: profile.user};
        req.session.profile = profile;
        await new Promise<void>((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
        res.status(204).end();
    }));
    app.get('/packing/:headerId/header', createPermissionHeaderHandler('packing'));
    app.get('/events/:eventId/pools/:poolId/invoices/:invoiceId/proof', asyncHandler(async (req, res) => {
        // Actor capture and the retained-own source guard both precede filesystem access and private binary delivery.
        const actor = await captureApiActor(req);
        const proof = await readPermissionOwnInvoiceProof(String(req.params.eventId), String(req.params.poolId), Number(req.params.invoiceId), actor);
        await sendStoredApiBinary(req, res, 'getEventInvoiceProof', 200, settings.value.invoiceDir, proof);
    }));
    app.use(handleApiProblem);
    const server = http.createServer(app);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Delivery fixture listener missing');
    const origin = `http://127.0.0.1:${address.port}`;

    /** Use Express's actual Session cookie and MemoryStore persistence; no signed-cookie shortcut is supplied. */
    async function cookie(profile: Profile): Promise<string> {
        const response = await fetch(`${origin}/fixture-session/${profile.id}`, {method: 'POST'});
        expect(response.status).toBe(204);
        const value = response.headers.get('set-cookie')?.split(';', 1)[0];
        if (!value) throw new Error('Fixture Session cookie missing');
        return value;
    }

    /** Drain this listener only after its awaited responses; no active request or Session writer survives teardown. */
    async function close(): Promise<void> {
        server.closeAllConnections();
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
        store.clear();
    }
    return {origin, cookie, close};
}

/** Require exact bytes and private transport metadata, rather than treating a returned storage path as delivery. */
async function expectBytes(response: Response, expected: Buffer): Promise<void> {
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(Buffer.from(await response.arrayBuffer())).toEqual(expected);
}

/** Error delivery must contain neither file contents nor filesystem paths, regardless of authority or path validity. */
async function expectDenied(response: Response, status: number, secret: string): Promise<void> {
    expect(response.status).toBe(status);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('content-type')).toContain('application/problem+json');
    const body = await response.text();
    expect(body).not.toContain(secret);
    expect(body).not.toContain(ownedDirectory);
    expect(body).not.toContain('outside-secret.bin');
}

describe('staged normalized actual binary delivery', () => {
    beforeAll(async () => {
        await withIntegrationDatabaseFixture(initializeIntegrationDatabase)();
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
    afterAll(async () => {
        await drainIntegrationDatabaseFixtures();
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
        const server = await deliveryServer([registrant, nonregistrant]);
        try {
            const registeredCookie = await server.cookie(registrant);
            const otherCookie = await server.cookie(nonregistrant);
            const url = `${server.origin}/packing/${packing.resourceId}/header`;
            await expectBytes(await fetch(url, {headers: {Cookie: registeredCookie}}), bytes);
            await expectDenied(await fetch(url, {headers: {Cookie: otherCookie}}), 403, bytes.toString());
            await write(event, {kind: 'personal', profileId: nonregistrant.id}, [reading]);
            await expectBytes(await fetch(url, {headers: {Cookie: otherCookie}}), bytes);

            const escaped = path.join(settings.value.headerImgDir, '..', 'outside-secret.bin');
            await fs.writeFile(path.join(ownedDirectory, 'outside-secret.bin'), 'outside-private-byte-sentinel');
            await getRootRepository(AppDataSource.manager, 'packing').update(packing.resourceId, {headerImg: escaped});
            await write(event, {kind: 'personal', profileId: nonregistrant.id}, [{...reading, value: 'deny'}]);
            await expectDenied(await fetch(url, {headers: {Cookie: otherCookie}}), 403, 'outside-private-byte-sentinel');
            await expectDenied(await fetch(url, {headers: {Cookie: registeredCookie}}), 400, 'outside-private-byte-sentinel');

            await getRootRepository(AppDataSource.manager, 'packing').update(packing.resourceId, {headerImg: stored});
            await write(packing, {kind: 'audience', audience: 'everyone'}, [reading]);
            const anonymous = await fetch(url);
            expect(anonymous.headers.get('set-cookie')).toBeNull();
            await expectBytes(anonymous, bytes);
        } finally { await server.close(); }
    }));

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
        const server = await deliveryServer([owner, participant, recorder]);
        try {
            const ownCookie = await server.cookie(participant);
            const recorderCookie = await server.cookie(recorder);
            const ownerCookie = await server.cookie(owner);
            const url = `${server.origin}/events/${event.resourceId}/pools/${pool.id}/invoices/${invoice.id}/proof`;
            const own = await fetch(url, {headers: {Cookie: ownCookie}});
            expect(own.headers.get('content-type')).toContain('application/octet-stream');
            await expectBytes(own, bytes);
            await expectDenied(await fetch(url, {headers: {Cookie: recorderCookie}}), 403, bytes.toString());
            await expectDenied(await fetch(url, {headers: {Cookie: ownerCookie}}), 403, bytes.toString());
            await expectDenied(await fetch(url), 401, bytes.toString());

            await fs.writeFile(path.join(ownedDirectory, 'outside-secret.bin'), 'outside-private-byte-sentinel');
            await AppDataSource.getRepository(EventInvoice).update(invoice.id,
                {proofPath: path.join(settings.value.invoiceDir, '..', 'outside-secret.bin')});
            await expectDenied(await fetch(url, {headers: {Cookie: ownCookie}}), 400, 'outside-private-byte-sentinel');
            await expectDenied(await fetch(url, {headers: {Cookie: recorderCookie}}), 403, 'outside-private-byte-sentinel');
        } finally { await server.close(); }
    }));
});
