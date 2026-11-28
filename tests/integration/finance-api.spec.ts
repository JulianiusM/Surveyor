/**
 * Exercises versioned Finance projection and command adapters through the actual native accounting operations and ORM.
 * Saved evidence, actor-specific pool eligibility, frozen signed balances, method/page/proof grants and Event scoping
 * remain separate; two real HTTP fixtures add generated decoding, Session/CSRF admission and multipart reception.
 * External SMTP alone is replaced. Direct actors and prepared predecessors are fixture inputs, not login/browser proof,
 * and pending calculation inputs must never be mistaken for applied shares or permission to disclose another payer.
 */

import type {TestVoidCallback} from '../../src/types/tests/TestTypes';
import type {FinanceViewContract} from '../../src/types/shared/ApiSchemas';
import type {Request, Router} from 'express';
import type {Event} from '../../src/backend/modules/database/entities/event/Event';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import type {PermissionCapabilityId, PermissionStoredDecision, SessionLike} from '../../src/types/server/PermissionTypes';
import {afterAll, beforeAll, beforeEach, describe, expect, it, vi, afterEach} from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import session from 'express-session';
import * as invoices from '../../src/backend/controller/event/finance';

import * as eventService from '../../src/backend/modules/database/services/event/EventService';
import * as invoiceService from '../../src/backend/modules/database/services/event/EventInvoiceService';
import * as adminService from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {createSessionStore} from '../../src/backend/modules/database/services/identity/sessionStore';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {readPermissionEventFinance, readPermissionEventInvoiceProof} from '../../src/backend/modules/invoice/reading/reading';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {captureApiActor, captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {decodeApiMultipartData} from '../../src/backend/modules/api/transport';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import settings from '../../src/backend/modules/settings';
import {handleApiProblem} from '../../src/backend/modules/api/problem';
import {createTranslator} from '../../src/common/localization/translator';
import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';
import mailer from '../../src/backend/modules/email';
import {createInvoiceSubmissionCase} from '../factories/invoiceFactory';
import {createIntegrationEvent, persistIntegrationPermissionSession, persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, initializeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let participant: Profile;
let other: Profile;
let editor: Profile;
let eventRouter: Router;
const proofPaths = new Set<string>();
const sendEmail = vi.spyOn(mailer, 'sendEmail').mockResolvedValue(undefined);
const originalEvidenceCase = 'reviews original evidence through shared operations and rejects a stale retroactive correction without replacing saved shares';
const retainedReviewStatesCase = 'retains all review states, original evidence and proof after retraction or participant close';
const frozenCalculationCase = 'reads frozen signed balances and lazy personal calculations without disclosing other payer contributions or recalculating';
let originalEvidenceInput: Awaited<ReturnType<typeof prepareOriginalEvidence>> | undefined;
let retainedReviewStatesInput: Awaited<ReturnType<typeof prepareReviewStates>> | undefined;
let frozenCalculationInput: Awaited<ReturnType<typeof prepareFrozenCalculation>> | undefined;

/** Supply the saved account/Profile to direct versioned admission without simulating a cookie or browser login. */
function actor(profile: Profile): SessionLike { return {profile, auth: {user: profile.user!}}; }

/** Adapt that same saved actor to the native operation's Session-shaped input, preserving its existing identity fields. */
function nativeActor(profile: Profile): Request['session'] { return actor(profile) as Request['session']; }

/** Prepare the same current actor and Session evidence as a mounted Finance request. */
async function financeActor(profile?: Profile) {
    const request = profile ? await persistIntegrationPermissionSession(profile) : {session: {}, headers: {}} as Request;
    const admission = captureApiSessionAdmission(request);
    return {actor: await captureApiActor(request), admission};
}

/** Read the same selected Finance audience as the mounted route on a stored Session. */
async function readFinance(eventId: string, profile: Profile, audience: FinanceViewContract['audience'] = 'participant', locale?: string) {
    const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(profile));
    return readPermissionEventFinance(eventId, admission, audience, locale);
}

/** Resolve the same named Event proof as the mounted route on a stored Session. */
async function readProof(eventId: string, poolId: string, invoiceId: number, profile: Profile) {
    const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(profile));
    return readPermissionEventInvoiceProof(eventId, poolId, invoiceId, admission);
}

/** Persist an owner Event and two independent participant registrations, returning the actual loaded root. */
async function eventFixture() {
    const id = await createIntegrationEvent(owner.id, 'Saved finance projection');
    await eventService.register(id, '2027-06-01', '2027-06-03', participant.id);
    await eventService.register(id, '2027-06-01', '2027-06-03', other.id);
    const event = (await eventService.getEventById(id))!;
    return {id, event};
}

/** Add a real assign-all equal-distribution pool to the Event fixture without calculating shares or submitting evidence. */
async function fixture() {
    const base = await eventFixture();
    await setParticipantEventRead(base.id, participant, 'allow');
    await setParticipantEventRead(base.id, other, 'allow');
    const poolId = await invoices.createInvoicePool(base.event, {name: 'Shared groceries', distribution: 'EQUAL', assignAll: true});
    return {...base, poolId};
}

/** Mount the canonical Event API with the configured database Session store and only the fixture's saved actors. */
async function openFinanceHttpFixture(profiles: readonly Profile[]) {
    const context = 'finance-http-context-12345678901234567890';
    const csrf = 'finance-http-csrf-12345678901234567890123';
    const app = express();
    app.use(express.json());
    app.use(session({store: createSessionStore(AppDataSource.manager), secret: 'finance-http-fixture',
        resave: false, saveUninitialized: false}));

    /** Save the selected real actor through the HTTP Session middleware and return its signed cookie. */
    app.post('/seed/:identity', function seedFinanceSession(req, res) {
        const profile = profiles.find(candidate => candidate.id === req.params.identity);
        if (!profile) { res.sendStatus(404); return; }
        req.session.profile = profile;
        req.session.auth = {user: profile.user!};
        req.session.frontendContext = context;
        req.session.frontendCsrfToken = csrf;
        res.sendStatus(204);
    });

    /** Add received proof files to the existing fixture cleanup after HTTP settlement. */
    app.use(function retainFinanceUpload(req, res, next) {
        res.once('finish', function captureFinanceProof() { if (req.file) proofPaths.add(req.file.path); });
        next();
    });
    app.use('/api/v1/events', eventRouter);
    app.use(handleApiProblem);
    const server = http.createServer(app);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing Finance HTTP listener');
    const origin = `http://127.0.0.1:${address.port}`;

    /** Return the actual emitted cookie and exact transport evidence for this seeded visit. */
    async function requestHeaders(profile: Profile) {
        const response = await fetch(`${origin}/seed/${profile.id}`, {method: 'POST'});
        expect(response.status).toBe(204);
        const cookie = response.headers.get('set-cookie')?.split(';', 1)[0];
        if (!cookie) throw new Error('Missing Finance session cookie');
        return {cookie, 'X-Surveyor-Context': context, 'X-CSRF-Token': csrf, 'X-Surveyor-Api-Compatibility': apiCompatibility};
    }

    /** Drain the fixture listener after the scenario has released its own held operations. */
    function close(): Promise<void> {
        return new Promise<void>((resolve, reject) => {
            server.close(error => error ? reject(error) : resolve());
            server.closeAllConnections();
        });
    }
    return {origin, requestHeaders, close};
}

/** Change a private or Everyone Event grant through the existing held permission writer. */
function setFinanceEventGrant(eventId: string, profile: Profile | null, capability: PermissionCapabilityId,
    value: PermissionStoredDecision['value']) {
    const resource = {resourceType: 'event', resourceId: eventId} as const;
    const header = profile ? {kind: 'personal', profileId: profile.id} as const : {kind: 'audience', audience: 'everyone'} as const;
    return adminService.withLockedPermissionWrite(resource, profile ? [profile.id] : [], manager =>
        writePermissionDecisions(manager, resource, header, [{capability, responsibility: 'use', value}]));
}

/** Set the participant's distinct ordinary Event Read prerequisite. */
function setParticipantEventRead(eventId: string, profile: Profile, value: PermissionStoredDecision['value']) {
    return setFinanceEventGrant(eventId, profile, 'resource.read', value);
}

/** Persist real evidence through the shared submission operation and retain only this fixture's proof for teardown. */
async function submit(event: Event, poolId: string, profile: Profile, description: string, amount = 40) {
    const proof = createInvoiceSubmissionCase({description, amount});
    await fs.mkdir(path.dirname(proof.proofPath), {recursive: true});
    await fs.writeFile(proof.proofPath, '%PDF-1.4 saved finance proof', {flag: 'wx'});
    proofPaths.add(proof.proofPath);
    await invoices.submitInvoice(event, poolId, {amount, description}, actor(profile),
        {path: proof.proofPath, originalname: proof.proofOriginalName, mimetype: proof.proofMimeType} as Express.Multer.File);

    // The saved audit row, rather than an invented adapter receipt, supplies the fixture identifier.
    return (await invoiceService.getPoolWithInvoices(poolId))!.invoices.find(row => row.description === description)!;
}

/** Persist the two untouched submitted receipts before timing their review and correction chain. */
async function prepareOriginalEvidence() {
    const base = await fixture();
    const invoice = await submit(base.event, base.poolId, participant, 'Immutable submitted receipt', 40);
    const rejected = await submit(base.event, base.poolId, other, 'Rejected original receipt', 9);
    const initial = (await invoiceService.getPoolWithInvoices(base.poolId))!;
    return {...base, invoice, rejected, initial};
}

/** Create saved evidence only; the case itself performs every review, retraction and close. */
async function prepareReviewStates() {
    const base = await fixture();
    const retracted = await submit(base.event, base.poolId, participant, 'Withdrawn evidence');
    const accepted = await submit(base.event, base.poolId, participant, 'Corrected original', 40);
    const rejected = await submit(base.event, base.poolId, participant, 'Rejected evidence');
    const pending = await submit(base.event, base.poolId, participant, 'Pending evidence');
    return {...base, retracted, accepted, rejected, pending};
}

/** Establish the actual closed calculation before timing pending coverage and private frozen reads. */
async function prepareFrozenCalculation() {
    const base = await fixture();
    const own = await submit(base.event, base.poolId, participant, 'Saved calculation evidence', 40);
    await invoices.approveInvoice(base.event, base.poolId, String(own.id), {}, nativeActor(owner));
    await invoices.closePool(base.event, base.poolId, {sendEmails: false}, nativeActor(owner));
    const otherRegistration = (await eventService.getRegistrationFor(other.id, base.id))!;
    const ownRegistration = (await eventService.getRegistrationFor(participant.id, base.id))!;
    return {...base, otherRegistration, ownRegistration};
}

/** Track guarded schema/actor preparation and import the actual router after settings select its upload storage. */
beforeAll(async function prepareFinanceDatabase() {
    await drainIntegrationDatabaseFixtures();
    await withIntegrationDatabaseFixture(async function prepareOwnedFixture() {
        await initializeIntegrationDatabase();

        // Production selects settings before constructing routers and their upload
        // storage. Preserve that ordering so this HTTP fixture uses its isolated root.
        const routes = await vi.importActual<typeof import('../../src/backend/routes/api/v1/events.js')>(
            '../../src/backend/routes/api/v1/events.js');
        eventRouter = routes.default;
        owner = await persistIntegrationProfile({name: 'Finance organizer'});
        participant = await persistIntegrationProfile({name: 'Own payer'});
        other = await persistIntegrationProfile({name: 'Private other payer'});
        editor = await persistIntegrationProfile({name: 'Limited finance editor'});

    })();
}, 120_000);

/** Drain prior work and prepare only the selected story's real predecessor, keeping its operation assertions inside the case. */
beforeEach(async ({task}) => {
    await drainIntegrationDatabaseFixtures();
    originalEvidenceInput = undefined;
    retainedReviewStatesInput = undefined;
    frozenCalculationInput = undefined;

    // Prepare only the selected case's unchanged predecessor. The tracked hook
    // must settle before another case or teardown can touch its rows and proofs.
    if (task.name === originalEvidenceCase) originalEvidenceInput = await withIntegrationDatabaseFixture(prepareOriginalEvidence)();
    if (task.name === retainedReviewStatesCase) retainedReviewStatesInput = await withIntegrationDatabaseFixture(prepareReviewStates)();
    if (task.name === frozenCalculationCase) frozenCalculationInput = await withIntegrationDatabaseFixture(prepareFrozenCalculation)();
});
afterEach(drainIntegrationDatabaseFixtures);

/** Drain registered work and best-effort remove tracked proofs before database closure and SMTP-spy restoration. */
afterAll(async function closeFinanceDatabase() {
    await drainIntegrationDatabaseFixtures();
    await Promise.all([...proofPaths].map(file => fs.unlink(file).catch(() => undefined)));
    await closeIntegrationDatabase();
    sendEmail.mockRestore();
});

/** Register real persisted Finance adapter stories, with literal privacy/amount assertions and distinct HTTP transport witnesses. */
describe('versioned finance shared ownership and private saved projections', () => {

    /** Count actual pool hydration while changing submission state between participant reads.
     * Every request must obtain one fresh graph and current eligibility, retaining own history without mutating an earlier result. */
    it('loads one pool graph per read and refreshes participant eligibility between requests', withIntegrationDatabaseFixture(async () => {
        const {id, event, poolId} = await fixture();
        await submit(event, poolId, participant, 'Retained own invoice across reads');

        // Observe actual database dispatch without replacing repositories, rows
        // or transactions. A counter retains no pool payload or query parameters.
        const logger = AppDataSource.logger;
        const originalLogQuery = logger.logQuery;
        let poolLoads = 0;

        /** Count hydrated pool graphs, including the saved snapshot column. The normalized source check loads only pool identities. */
        const observe = vi.spyOn(logger, 'logQuery').mockImplementation(function countPoolLoads(query, parameters, runner) {
            if (/\bFROM\s+(?:`[^`]+`\.)?`event_invoice_pools`\s/iu.test(query) && /`calculation_snapshot`/u.test(query)) poolLoads++;
            originalLogQuery.call(logger, query, parameters, runner);
        });

        /** Read this saved Profile's fresh versioned projection and require exactly one real pool-graph dispatch for that request. */
        async function readParticipant(profile: Profile) {
            const before = poolLoads;
            const result = await readFinance(id, profile);
            expect(poolLoads - before).toBe(1);
            return result;
        }

        try {
            const open = await readParticipant(participant);
            expect(open.pools.find(pool => pool.id === poolId)).toMatchObject({status: 'OPEN', canSubmit: true});

            // A later request must observe the committed lifecycle change. Own
            // history retains its pool name without borrowing submission access.
            await invoices.changePoolSubmissionState(event, poolId,
                {status: 'ORGANIZER_ONLY', expectedRevision: open.pools[0].revision});
            const closed = await readParticipant(participant);
            expect(closed.invoices).toHaveLength(1);
            expect(closed.pools.find(pool => pool.id === poolId)).toMatchObject({status: 'ORGANIZER_ONLY', canSubmit: false,
                coverageChoices: [], coverageGroups: [], assignedCount: 0});
            expect((await readParticipant(other)).pools).toEqual([]);

            // Reopening is independently visible; no earlier request's graph or
            // actor-specific eligibility is cached or mutated by a later read.
            await invoices.changePoolSubmissionState(event, poolId,
                {status: 'OPEN', expectedRevision: closed.pools[0].revision});
            expect((await readParticipant(other)).pools.find(pool => pool.id === poolId))
                .toMatchObject({status: 'OPEN', canSubmit: true});
            expect(open.pools[0]).toMatchObject({status: 'OPEN', canSubmit: true});
            expect(closed.pools[0]).toMatchObject({status: 'ORGANIZER_ONLY', canSubmit: false});
        } finally {
            observe.mockRestore();
        }
    }));

    /** Preview real saved costs in German under the same authority as organizer Finance. */
    it('projects one localized reviewed calculation without writes under the organizer Finance grant', withIntegrationDatabaseFixture(async () => {
        const {id, event, poolId} = await fixture();
        await invoices.addOrganizerInvoice(event, poolId, {amount: 27.51, description: 'Preview source'}, nativeActor(owner));
        const before = (await invoiceService.getPoolWithInvoices(poolId))!;
        sendEmail.mockClear();
        await expect(invoices.previewEventFinancePool(id, poolId, await financeActor(participant))).rejects.toMatchObject({status: 403});
        await setParticipantEventRead(id, editor, 'allow');
        await expect(invoices.previewEventFinancePool(id, poolId, await financeActor(editor))).rejects.toMatchObject({status: 403});
        await setFinanceEventGrant(id, editor, 'event.configure', 'allow');
        const preview = await invoices.previewEventFinancePool(id, poolId, await financeActor(editor), 'de');
        const validate = contractValidator('FinancePreview');
        expect(validate(preview), JSON.stringify(validate.errors)).toBe(true);
        expect(preview.revision).toBe(before.calculationRevision);
        expect(preview.shares).toHaveLength(2);
        expect(preview.shares.map(row => row.baseShareAmount)).toEqual(['13.76', '13.76']);
        expect(preview.totals).toMatchObject({invoiceAmount: '27.51', allocatedBaseAmount: '27.52', roundingDifference: '0.01'});
        expect(preview.columns[0]).toMatchObject({key: 'baseShareAmount', label: 'Grundanteil'});
        expect(preview.calculation.title).toBe('Berechnungsübersicht');
        expect(JSON.stringify(preview)).not.toContain(participant.user!.email);
        expect(sendEmail).not.toHaveBeenCalled();

        expect((await readFinance(id, editor, 'organizer')).pools.some(pool => pool.id === poolId)).toBe(true);
        expect((await invoiceService.getPoolWithInvoices(poolId))!.shares).toEqual(before.shares);
        expect((await invoiceService.getPoolWithInvoices(poolId))!.calculationRevision).toBe(before.calculationRevision);
        const foreignId = await createIntegrationEvent(owner.id, 'Unrelated Event for Finance preview');
        await expect(invoices.previewEventFinancePool(foreignId, poolId, await financeActor(owner))).rejects.toMatchObject({status: 404});
        await setFinanceEventGrant(id, null, 'resource.read', 'allow');
        await setFinanceEventGrant(id, null, 'event.configure', 'allow');
        expect((await invoices.previewEventFinancePool(id, poolId, await financeActor())).revision).toBe(before.calculationRevision);
    }));

    /** Invalidate an old preview, calculate a fresh one and record both payment/refund settlement before pending local edits.
     * Rollback restores only pool inputs while retaining saved shares/payments; a later reviewed calculation carries signed credits once. */
    it('rejects stale previews, carries signed recorded transfers and restores only pool-local calculation inputs', withIntegrationDatabaseFixture(async () => {
        const {id, event, poolId} = await fixture();
        const cost = await submit(event, poolId, participant, 'Calculation source', 40);
        await invoices.approveInvoice(event, poolId, String(cost.id), {}, nativeActor(owner));
        const first = await invoices.previewEventFinancePool(id, poolId, await financeActor(owner));
        await invoices.updateEventFinanceSettings(id, poolId, {distribution: 'EQUAL', description: 'New input', sendCalculationEmails: false, roundUpShares: true}, await financeActor(owner));
        await expect(invoices.calculateEventFinancePool(id, poolId, {expectedRevision: first.revision, sendEmails: false}, await financeActor(owner), false))
            .rejects.toMatchObject({code: 'FINANCE_THE_PREVIEW_IS_OUT_OF_DATE_PREVIEW_THE_CALCULATION_409', status: 409});
        expect((await invoiceService.getPoolWithInvoices(poolId))!.shares).toEqual([]);

        // Only a newly reviewed revision can create the first applied ledger.
        const reviewed = await invoices.previewEventFinancePool(id, poolId, await financeActor(owner));
        sendEmail.mockClear();
        await invoices.calculateEventFinancePool(id, poolId, {expectedRevision: reviewed.revision, sendEmails: false}, await financeActor(owner), false);
        expect(sendEmail).not.toHaveBeenCalled();
        const saved = (await invoiceService.getPoolWithInvoices(poolId))!;
        const refund = saved.shares.find(row => Number(row.shareAmount) < 0)!;
        const payment = saved.shares.find(row => Number(row.shareAmount) > 0)!;
        await invoices.settleEventFinanceShare(id, poolId, String(refund.id), true, await financeActor(owner));
        await invoices.settleEventFinanceShare(id, poolId, String(payment.id), true, await financeActor(owner));
        await invoices.updateEventFinanceSettings(id, poolId, {distribution: 'EQUAL', description: 'Pending local edit', sendCalculationEmails: false, roundUpShares: false}, await financeActor(owner));
        const pending = (await invoiceService.getPoolWithInvoices(poolId))!;

        // A stale source calculation remains payable; recording/reversing uses its saved signed balance.
        await invoices.settleEventFinanceShare(id, poolId, String(payment.id), false, await financeActor(owner));
        await invoices.settleEventFinanceShare(id, poolId, String(payment.id), true, await financeActor(owner));
        expect((await invoiceService.getPoolWithInvoices(poolId))!.needsRecalculation).toBeTruthy();
        const restored = await invoices.rollbackEventFinancePool(id, poolId, {}, await financeActor(owner));
        expect(restored).toEqual({needsRecalculation: false, externalChanges: false});
        const afterRollback = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(afterRollback.description).toBe('New input');
        expect(afterRollback.shares.map(row => [row.id, row.shareAmount, row.isPaid])).toEqual(pending.shares.map(row => [row.id, row.shareAmount, row.isPaid]));
        const again = await invoices.previewEventFinancePool(id, poolId, await financeActor(owner));
        expect(again.shares.map(row => row.paymentCreditAmount).sort()).toEqual(['-20.00', '20.00']);
        await invoices.calculateEventFinancePool(id, poolId, {expectedRevision: again.revision, sendEmails: false}, await financeActor(owner), true);
        const recalculated = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(recalculated.shares.map(row => Number(row.shareAmount))).toEqual([0, 0]);
        expect(recalculated.shares.map(row => Number(row.paymentCreditAmount)).sort((a, b) => a - b)).toEqual([-20, 20]);
        expect(recalculated.status).toBe('CLOSED');
    }));

    /** Calculate with optional mail, reject a stale resend revision and notify again from the unchanged complete saved ledger.
     * PDF-data variants retain identical saved shares, while the personal view withholds organizer summary and another payer's email. */
    it('queues optional settlement notices from the complete saved ledger and preserves PDF snapshot privacy', withIntegrationDatabaseFixture(async () => {
        const {id, event, poolId} = await fixture();
        await invoices.addOrganizerInvoice(event, poolId, {amount: 28, description: 'Mail and output source'}, nativeActor(owner));
        const reviewed = await invoices.previewEventFinancePool(id, poolId, await financeActor(owner));
        sendEmail.mockClear();
        await invoices.calculateEventFinancePool(id, poolId, {expectedRevision: reviewed.revision, sendEmails: true}, await financeActor(owner), false);
        expect(sendEmail).toHaveBeenCalledTimes(2);
        const saved = (await invoiceService.getPoolWithInvoices(poolId))!;
        await expect(invoices.notifyEventFinancePool(id, poolId, {expectedRevision: reviewed.revision}, await financeActor(owner)))
            .rejects.toMatchObject({code: 'FINANCE_THE_SETTLEMENT_CHANGED_RELOAD_BEFORE_SENDING_EMAILS_409', status: 409});
        sendEmail.mockClear();
        expect(await invoices.notifyEventFinancePool(id, poolId, {}, await financeActor(owner))).toEqual({count: 2});
        expect(sendEmail).toHaveBeenCalledTimes(2);
        expect((await invoiceService.getPoolWithInvoices(poolId))!.shares).toEqual(saved.shares);

        // Both PDF variants use the existing complete saved rows, independent of any browser filtering.
        const full = await invoices.getInvoiceSharesPdfData(event, poolId, {example: 'true'});
        const compact = await invoices.getInvoiceSharesPdfData({...event, id: event.id.toUpperCase()}, poolId, {example: 'false'});
        expect(full.shares).toHaveLength(2);
        expect(compact.shares).toEqual(full.shares);
        expect(full.pdfOptions?.includeExampleCalculation).toBe(true);
        expect(compact.pdfOptions?.includeExampleCalculation).toBe(false);
        const personal = await readFinance(id, participant);
        expect(personal.pools[0].summary).toBeNull();
        expect(personal.pools[0].canRollback).toBeUndefined();
        expect(JSON.stringify(personal)).not.toContain(other.user!.email);
    }));

    /** Compose the actual organizer router with real Session/ORM/upload owners and exercise generated commands over HTTP.
     * Reject forged fields/CSRF/proof names, retain localized business failures, and compare saved creation/calculation/settlement effects.
     * Later public-method requests remain distinct from Profile-required recording, retroactive review and private reads. */
    it('uses generated closed command shapes, CSRF admission and optional proof bytes through the actual organizer HTTP adapter', withIntegrationDatabaseFixture(async () => {
        const {id, event} = await eventFixture();
        const {origin, requestHeaders, close} = await openFinanceHttpFixture([owner]);
        try {
            const headers = {...await requestHeaders(owner), 'X-Surveyor-Locale': 'de'};
            const input = {name: 'HTTP organizer input', distribution: 'EQUAL', status: 'OPEN', isDefault: false,
                assignAll: true, subtractPersonalInvoices: true, sendCalculationEmails: false, roundUpShares: false, registrations: []};
            const finance = `${origin}/api/v1/events/${id}/finance`;
            const endpoint = `${finance}/pools`;

            // Transport rejection precedes persistence, including unknown fields and absent CSRF proof.
            const noCsrf = await fetch(endpoint, {method: 'POST', headers: {...headers, 'X-CSRF-Token': '', 'Content-Type': 'application/json'},
                body: JSON.stringify(input)});
            expect(noCsrf.status).toBe(403);
            const forged = await fetch(endpoint, {method: 'POST', headers: {...headers, 'Content-Type': 'application/json'},
                body: JSON.stringify({...input, recordedByProfileId: other.id})});
            expect(forged.status).toBe(400);
            expect((await invoiceService.listPools(id)).map(pool => pool.name)).not.toContain(input.name);
            const created = await fetch(endpoint, {method: 'POST', headers: {...headers, 'Content-Type': 'application/json'}, body: JSON.stringify(input)});
            expect(created.status).toBe(200);
            expect(await created.json()).toEqual({changed: true});
            expect(created.headers.get('cache-control')).toBe('private, no-store');
            expect(created.headers.get('content-language')).toBe('de');
            const poolId = (await invoiceService.listPools(id)).find(pool => pool.name === input.name)!.id;

            // A valid empty allocation reaches the shared calculation rule,
            // rather than being mislabeled as malformed submitted form values.
            const emptyName = 'HTTP pool without assigned participants';
            const emptyCreated = await fetch(endpoint, {method: 'POST', headers: {...headers, 'Content-Type': 'application/json'},
                body: JSON.stringify({...input, name: emptyName, assignAll: false})});
            expect(emptyCreated.status).toBe(200);
            const empty = (await invoiceService.listPools(id)).find(pool => pool.name === emptyName)!;

            // The actual Finance diagnostics owner retains the exact English
            // and German Problem formatter basis. Both registered HTTP methods
            // still exercise their genuine no-assignment rejection here.
            for (const locale of ['de'] as const) {
                const localizedHeaders = {...headers, 'X-Surveyor-Locale': locale};
                const preview = await fetch(`${endpoint}/${empty.id}/preview`, {headers: localizedHeaders});
                const close = await fetch(`${endpoint}/${empty.id}/close`, {method: 'POST',
                    headers: {...localizedHeaders, 'Content-Type': 'application/json'},
                    body: JSON.stringify({expectedRevision: empty.calculationRevision, sendEmails: false})});
                for (const response of [preview, close]) {
                    expect(response.status).toBe(400);
                    expect(response.headers.get('content-language')).toBe(locale);
                    const problem = await response.json();
                    expect(contractValidator('Problem')(problem)).toBe(true);
                    expect(problem).toMatchObject({code: 'FINANCE_NO_PARTICIPANTS_ASSIGNED_TO_THIS_POOL_400',
                        messageKey: 'finance.noParticipantsAssignedToThisPool', params: {}, status: 400,
                        detail: createTranslator(locale).t('finance.noParticipantsAssignedToThisPool')});
                    expect(JSON.stringify(problem)).not.toContain(participant.user!.email);
                    expect(JSON.stringify(problem)).not.toContain(other.user!.email);
                }
            }
            const stillEmpty = (await invoiceService.getPoolWithInvoices(empty.id))!;
            expect(stillEmpty.status).toBe('OPEN');
            expect(stillEmpty.shares).toEqual([]);
            expect(stillEmpty.assignments).toEqual([]);

            // A browser-supplied proof filename cannot impersonate uploaded evidence.
            const forgedProof = new FormData();
            forgedProof.append('data', JSON.stringify({amount: '8', description: 'Untrusted filename'}));
            forgedProof.append('proof', 'forged.pdf');
            const rejected = await fetch(`${endpoint}/${poolId}/invoices/organizer`, {method: 'POST', headers, body: forgedProof});
            expect(rejected.status).toBe(400);
            const cost = new FormData();
            cost.append('data', JSON.stringify({amount: '8', description: 'Optional organizer proof saved'}));
            cost.append('proof', new Blob(['%PDF-1.4 HTTP organizer proof'], {type: 'application/pdf'}), 'organizer.pdf');
            const recorded = await fetch(`${endpoint}/${poolId}/invoices/organizer`, {method: 'POST', headers, body: cost});
            expect(recorded.status).toBe(200);
            expect(await recorded.json()).toEqual({changed: true});
            const pool = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(pool.invoices).toHaveLength(1);
            expect(pool.invoices[0]).toMatchObject({description: 'Optional organizer proof saved', proofOriginalName: 'organizer.pdf',
                recordedByProfileId: owner.id, recordedByName: owner.name, registrationId: null});
            expect(await eventService.getRegistrationFor(owner.id, id)).toBeNull();

            // Exercise all reviewed calculation transports against real middleware and persistence.
            const calculationPath = `${endpoint}/${poolId}`;
            const previewReply = await fetch(`${calculationPath}/preview`, {headers});
            expect(previewReply.status).toBe(200);
            const calculation = await previewReply.json();
            const jsonHeaders = {...headers, 'Content-Type': 'application/json'};
            const missingRevision = await fetch(`${calculationPath}/close`, {method: 'POST', headers: jsonHeaders,
                body: JSON.stringify({sendEmails: false})});
            expect(missingRevision.status).toBe(400);
            const closed = await fetch(`${calculationPath}/close`, {method: 'POST', headers: jsonHeaders,
                body: JSON.stringify({expectedRevision: calculation.revision, sendEmails: false})});
            expect(closed.status).toBe(200);
            expect(await closed.json()).toEqual({changed: true});
            const savedShares = (await invoiceService.getPoolWithInvoices(poolId))!.shares;
            const settled = await fetch(`${calculationPath}/shares/${savedShares[0].id}/settlement`, {method: 'POST', headers: jsonHeaders,
                body: JSON.stringify({isPaid: true})});
            expect(settled.status).toBe(200);
            expect(await settled.json()).toEqual({changed: true});

            // These existing actions have no mandatory revision or request body.
            const rolledBack = await fetch(`${calculationPath}/rollback`, {method: 'POST', headers});
            expect(rolledBack.status).toBe(200);
            expect(await rolledBack.json()).toEqual({needsRecalculation: false, externalChanges: false});
            const notified = await fetch(`${calculationPath}/notify`, {method: 'POST', headers});
            expect(notified.status).toBe(200);
            expect(await notified.json()).toEqual({count: 2});
            const freshPreview = await fetch(`${calculationPath}/preview`, {headers});
            const freshCalculation = await freshPreview.json();
            const recalculated = await fetch(`${calculationPath}/recalculate`, {method: 'POST', headers: jsonHeaders,
                body: JSON.stringify({expectedRevision: freshCalculation.revision, sendEmails: false})});
            expect(recalculated.status).toBe(200);

            // The live organizer gate needs both Event Read and Configure, independently of a selected Profile.
            // A cookie-free write still needs origin and compatibility evidence.
            const publicHeaders = {'X-Surveyor-Api-Compatibility': apiCompatibility, 'X-Surveyor-Locale': 'en',
                Origin: new URL(settings.value.rootUrl).origin};
            const publicInput = {...input, name: 'Anonymous public-grant pool'};
            const resource = {resourceType: 'event', resourceId: id} as const;
            const everyone = {kind: 'audience', audience: 'everyone'} as const;

            /** Grant only the selected Event Use through the canonical held policy writer. */
            function allowEveryone(capability: PermissionCapabilityId) {
                return adminService.withLockedPermissionWrite(resource, [], manager =>
                    writePermissionDecisions(manager, resource, everyone, [{capability, responsibility: 'use', value: 'allow'}]));
            }

            /** Send a cookie-free same-origin compatible command, adding JSON only when the selected operation has a body. */
            async function publicPost(path: string, body?: object): Promise<globalThis.Response> {
                return fetch(`${endpoint}${path}`, {method: 'POST', headers: body
                        ? {...publicHeaders, 'Content-Type': 'application/json'} : publicHeaders,
                    ...(body ? {body: JSON.stringify(body)} : {})});
            }
            expect((await publicPost('', publicInput)).status).toBe(403);
            await allowEveryone('resource.read');
            expect((await publicPost('', publicInput)).status).toBe(403);
            expect((await fetch(`${finance}/organizer`, {headers: publicHeaders})).status).toBe(403);
            for (const reference of [pool.invoices[0]!.id, 2147483647]) {
                expect((await fetch(`${endpoint}/${poolId}/invoices/${reference}/proof`, {headers: publicHeaders})).status).toBe(403);
            }
            const noContext = await fetch(endpoint, {method: 'POST', headers: {...headers,
                    'X-Surveyor-Context': '', 'Content-Type': 'application/json'}, body: JSON.stringify(publicInput)});
            expect(await noContext.json()).toMatchObject({code: 'CONTEXT_REQUIRED'});
            const wrongContext = await fetch(endpoint, {method: 'POST', headers: {...headers,
                    'X-Surveyor-Context': 'another-context-12345678901234567890', 'Content-Type': 'application/json'}, body: JSON.stringify(publicInput)});
            expect(await wrongContext.json()).toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
            const noOrigin = await fetch(endpoint, {method: 'POST', headers: {
                    'X-Surveyor-Api-Compatibility': apiCompatibility, 'Content-Type': 'application/json'}, body: JSON.stringify(publicInput)});
            expect(await noOrigin.json()).toMatchObject({code: 'CSRF_INVALID'});
            await allowEveryone('event.configure');
            const organizerView = await fetch(`${finance}/organizer`, {headers: publicHeaders});
            expect(organizerView.status).toBe(200);
            expect(await organizerView.json()).toMatchObject({audience: 'organizer'});
            expect((await publicPost('', publicInput)).status).toBe(200);
            const publicPoolId = (await invoiceService.listPools(id)).find(row => row.name === publicInput.name)!.id;
            expect((await publicPost(`/${publicPoolId}/settings`, {distribution: 'NIGHTS', description: 'Public method settings',
                sendCalculationEmails: false, roundUpShares: false})).status).toBe(200);
            const own = (await eventService.getRegistrationFor(participant.id, id))!;
            const second = (await eventService.getRegistrationFor(other.id, id))!;
            expect((await publicPost(`/${publicPoolId}/assignments`, {assignAll: false, isDefault: true, subtractPersonalInvoices: false,
                registrations: [String(own.id), String(second.id)], exemptions: [String(second.id)], participantFactors: {[own.id]: '0.0000', [second.id]: '1.2500'}})).status).toBe(200);
            expect((await publicPost(`/${publicPoolId}/adjustments`, {registrationId: String(own.id), amount: '-2.5',
                note: 'Public method rebate', subtractFromPool: false})).status).toBe(200);
            const adjusted = (await invoiceService.getPoolWithInvoices(publicPoolId))!;
            expect(adjusted).toMatchObject({description: 'Public method settings', distributionMethod: 'NIGHTS'});
            expect(adjusted.assignments.find(row => row.registrationId === own.id)?.factor).toBe(0);
            expect(adjusted.surcharges[0]).toMatchObject({amount: '-2.50', note: 'Public method rebate'});
            expect((await publicPost(`/${publicPoolId}/adjustments/${adjusted.surcharges[0].id}/remove`)).status).toBe(200);
            expect((await publicPost(`/${publicPoolId}/takeovers/manage`, {payerId: String(own.id), beneficiaries: [String(second.id)]})).status).toBe(200);
            const coverage = (await invoiceService.getPoolWithInvoices(publicPoolId))!;
            expect(coverage.takeovers).toEqual([expect.objectContaining({payerRegistrationId: own.id, beneficiaryRegistrationId: second.id})]);

            // Native acceptance, decline and manager closure require the method
            // grant alone; recorder entry and retroactive review require a profile.
            const accepted = await submit(event, publicPoolId, participant, 'Anonymous public-grant acceptance');
            const declined = await submit(event, publicPoolId, other, 'Anonymous public-grant decline');
            expect((await publicPost(`/${publicPoolId}/invoices/${accepted.id}/approve`, {correctedAmount: '30'})).status).toBe(200);
            expect((await publicPost(`/${publicPoolId}/invoices/${accepted.id}/organizer-close`)).status).toBe(200);
            expect((await publicPost(`/${publicPoolId}/invoices/${declined.id}/decline`, {rejectionReason: 'Anonymous method review'})).status).toBe(200);
            const reviewed = (await invoiceService.getPoolWithInvoices(publicPoolId))!;
            expect(reviewed.invoices.find(row => row.id === accepted.id)).toMatchObject({status: 'CLOSED', amount: '40.00', correctedAmount: '30.00'});
            expect(reviewed.invoices.find(row => row.id === declined.id)).toMatchObject({status: 'REJECTED', rejectionReason: 'Anonymous method review'});
            expect((await publicPost(`/${publicPoolId}/invoices/${accepted.id}/revise`, {confirmed: true,
                expectedRevision: reviewed.calculationRevision, correctedAmount: '29', correctedDescription: null})).status).toBe(401);
            expect((await publicPost(`/${publicPoolId}/invoices/${accepted.id}/reject-accepted`, {confirmed: true,
                expectedRevision: reviewed.calculationRevision, rejectionReason: 'A profile is required'})).status).toBe(401);
            expect((await publicPost(`/${publicPoolId}/takeovers`, {beneficiaries: []})).status).toBe(401);
            const anonymousExpense = new FormData();
            anonymousExpense.append('data', JSON.stringify({amount: '8', description: 'Profile required expense'}));
            expect((await fetch(`${endpoint}/${publicPoolId}/invoices/organizer`, {method: 'POST', headers: publicHeaders,
                body: anonymousExpense})).status).toBe(401);
            const participantView = await fetch(finance, {headers: publicHeaders});
            expect(participantView.status).toBe(401);
            expect(await participantView.json()).toMatchObject({code: 'AUTH_REQUIRED'});

            // A currently admitted organizer can retrieve the separate proof without needing a participant registration.
            const organizerProof = await fetch(`${endpoint}/${publicPoolId}/invoices/${accepted.id}/proof`, {headers: publicHeaders});
            expect(organizerProof.status).toBe(200);
            expect(organizerProof.headers.get('cache-control')).toBe('private, no-store');
            expect(await organizerProof.text()).toContain('%PDF-1.4 saved finance proof');
            expect((await publicPost(`/${publicPoolId}/submission-state`, {status: 'ORGANIZER_ONLY',
                expectedRevision: reviewed.calculationRevision})).status).toBe(200);
            expect((await invoiceService.getPoolWithInvoices(publicPoolId))!.status).toBe('ORGANIZER_ONLY');

        } finally {
            await close();
        }
    }), 30_000);

    /** Exercise the exact participant routes through stored Session, current Event permission and native Finance. */
    it('requires Event Read and an active Profile registration for prepared participant Finance routes', withIntegrationDatabaseFixture(async () => {
        const {id, event, poolId} = await fixture();
        const invoice = await submit(event, poolId, participant, 'Retained participant proof');
        const {origin, requestHeaders, close} = await openFinanceHttpFixture([participant, editor]);
        const endpoint = `${origin}/api/v1/events/${id}/finance`;
        const pool = `/pools/${poolId}`;
        const evidence = `${pool}/invoices/${invoice.id}`;

        try {
            const headers = await requestHeaders(participant);
            const revision = (await invoiceService.getPoolWithInvoices(poolId))!.calculationRevision;
            const retract = {method: 'POST', headers: {...headers, 'Content-Type': 'application/json'},
                body: JSON.stringify({confirmed: true, expectedRevision: revision})};

            // Registration alone cannot enter ordinary Finance, reach another payer's share or start a write.
            await setParticipantEventRead(id, participant, 'deny');
            const protectedRequests = [
                fetch(endpoint, {headers}),
                fetch(`${endpoint}${pool}/shares/1?audience=participant`, {headers}),
                fetch(`${endpoint}${pool}/invoices`, {method: 'POST', headers}),
                fetch(`${endpoint}${evidence}/close`, {method: 'POST', headers}),
                fetch(`${endpoint}${evidence}/retract`, retract),
                fetch(`${endpoint}${pool}/takeovers`, {method: 'POST', headers: {...headers, 'Content-Type': 'application/json'},
                    body: JSON.stringify({beneficiaries: []})}),
            ];
            for (const response of await Promise.all(protectedRequests)) {
                expect(await response.json()).toMatchObject({status: 403, code: 'FORBIDDEN'});
            }
            expect((await invoiceService.getPoolWithInvoices(poolId))!.calculationRevision).toBe(revision);

            // Event authority alone does not enter participant Finance, and an actual own proof remains independently available.
            await setParticipantEventRead(id, editor, 'allow');
            const unregistered = await fetch(endpoint, {headers: await requestHeaders(editor)});
            expect(await unregistered.json()).toMatchObject({status: 403, code: 'FORBIDDEN'});
            expect((await fetch(endpoint)).status).toBe(401);
            const proof = await fetch(`${endpoint}${evidence}/proof`, {headers});
            expect(proof.status).toBe(200);
            expect(Buffer.from(await proof.arrayBuffer()).toString()).toContain('%PDF');

            // Giving the registered Profile Read restores its own projection and original revision-checked mutation.
            await setParticipantEventRead(id, participant, 'allow');
            const visible = await fetch(endpoint, {headers});
            expect(visible.status).toBe(200);
            expect(await visible.json()).toMatchObject({audience: 'participant', invoices: [{id: String(invoice.id), status: 'NEW'}]});
            const retracted = await fetch(`${endpoint}${evidence}/retract`, retract);
            expect(retracted.status).toBe(200);
            expect(await retracted.json()).toEqual({changed: true});
            expect((await invoiceService.getInvoiceWithRegistration(poolId, invoice.id))?.status).toBe('RETRACTED');
        } finally {
            await close();
        }
    }), 30_000);

    /** Compare Read alone with organizer Finance authority for creation and Event-scoped settings and assignments. */
    it('requires organizer Finance authority for pool commands and bounds each pool to its Event', withIntegrationDatabaseFixture(async () => {
        const {id, event, poolId} = await fixture();
        const foreignId = await createIntegrationEvent(owner.id, 'Unrelated Event for Finance updates');
        const foreignEvent = (await eventService.getEventById(foreignId))!;
        const foreignPoolId = await invoices.createInvoicePool(foreignEvent,
            {name: 'Unrelated Finance pool', distribution: 'EQUAL', assignAll: true});
        const input = {name: 'Versioned organizer pool', distribution: 'NIGHTS', description: 'Separate saved settings',
            status: 'ORGANIZER_ONLY', assignAll: true, isDefault: false, subtractPersonalInvoices: true,
            roundUpShares: false, sendCalculationEmails: false};

        // Neither registration nor ordinary Event Read confers organizer Finance authority.
        await expect(invoices.createEventFinancePool(id, input, await financeActor(participant))).rejects.toMatchObject({status: 403});
        await setParticipantEventRead(id, editor, 'allow');
        await expect(invoices.createEventFinancePool(id, input, await financeActor(editor))).rejects.toMatchObject({status: 403});
        await setFinanceEventGrant(id, editor, 'event.configure', 'allow');
        const createdId = await invoices.createEventFinancePool(id, input, await financeActor(editor));
        const created = (await invoiceService.getPoolWithInvoices(createdId))!;
        expect(created).toMatchObject({name: input.name, description: input.description, status: 'ORGANIZER_ONLY', distributionMethod: 'NIGHTS'});
        expect([created.assignAll, created.isDefault, created.subtractPersonalInvoices, created.roundUpShares, created.sendCalculationEmails]
            .map(Boolean)).toEqual([true, false, true, false, false]);

        // Assign-all membership is derived from current Event registrations;
        // creation need not persist redundant explicit assignment rows.
        expect((await readFinance(id, owner, 'organizer')).pools.find(pool => pool.id === createdId)?.assignedCount).toBe(2);
        expect((await readFinance(id, editor, 'organizer')).pools.some(pool => pool.id === createdId)).toBe(true);
        expect((await invoices.admitEventFinanceOrganizer(id, await financeActor(editor))).id).toBe(event.id);
        await expect(invoices.admitEventFinanceOrganizer(id, await financeActor())).rejects.toMatchObject({status: 403});

        // The admitted Event remains the owner even when a valid pool ID belongs to another root.
        const foreignBefore = (await invoiceService.getPoolWithInvoices(foreignPoolId))!;
        await expect(invoices.updateEventFinanceSettings(id, foreignPoolId,
            {distribution: 'EQUAL', description: 'Forged cross-Event edit'}, await financeActor(owner))).rejects.toMatchObject({status: 404});
        await expect(invoices.updateEventFinanceAssignments(id, foreignPoolId,
            {assignAll: true, registrations: []}, await financeActor(owner))).rejects.toMatchObject({status: 404});
        expect((await invoiceService.getPoolWithInvoices(foreignPoolId))!.calculationRevision).toBe(foreignBefore.calculationRevision);

        // Submission access has its existing reviewed revision and never becomes financial reopening.
        const revision = (await invoiceService.getPoolWithInvoices(poolId))!.calculationRevision;
        await invoices.changeEventFinanceSubmissionState(id, poolId, {status: 'ORGANIZER_ONLY', expectedRevision: revision}, await financeActor(owner));
        await expect(invoices.changeEventFinanceSubmissionState(id, poolId,
            {status: 'OPEN', expectedRevision: revision}, await financeActor(owner))).rejects.toMatchObject({status: 409});
        expect((await invoiceService.getPoolWithInvoices(poolId))!.status).toBe('ORGANIZER_ONLY');
        await invoices.changeEventFinanceSubmissionState(id, poolId,
            {status: 'OPEN', expectedRevision: revision + 1}, await financeActor(owner));
        expect((await invoiceService.getPoolWithInvoices(poolId))!.status).toBe('OPEN');
    }));

    /** Review preseeded submitted evidence, calculate/settle it and challenge a stale retroactive correction after another saved edit.
     * Fresh correction/rejection changes effective history while preserving originals, proof, frozen shares and snapshot. */
    it(originalEvidenceCase, withIntegrationDatabaseFixture(async () => {
        if (!originalEvidenceInput) throw new Error('Original evidence preparation did not complete.');
        const {id, event, poolId, invoice, rejected, initial} = originalEvidenceInput;

        // Acceptance writes effective overrides while preserving proof and original submitted fields.
        await invoices.reviewEventFinanceInvoice(id, poolId, String(invoice.id), 'approve',
            {correctedAmount: 35, correctedDescription: 'Accepted effective receipt'}, await financeActor(owner));
        await invoices.reviewEventFinanceInvoice(id, poolId, String(rejected.id), 'decline',
            {rejectionReason: 'Paid outside this pool'}, await financeActor(owner));
        await expect(invoices.reviewEventFinanceInvoice(id, poolId, String(invoice.id), 'approve', {}, await financeActor(owner)))
            .rejects.toMatchObject({status: 409});
        await invoices.reviewEventFinanceInvoice(id, poolId, String(invoice.id), 'close', {}, await financeActor(owner));
        const closedInvoice = (await invoiceService.getPoolWithInvoices(poolId))!.invoices.find(row => row.id === invoice.id)!;
        expect(closedInvoice).toMatchObject({status: 'CLOSED', amount: '40.00', description: 'Immutable submitted receipt',
            correctedAmount: '35.00', correctedDescription: 'Accepted effective receipt', proofPath: invoice.proofPath});
        expect((await invoiceService.getPoolWithInvoices(poolId))!.invoices.find(row => row.id === rejected.id))
            .toMatchObject({status: 'REJECTED', amount: '9.00', description: 'Rejected original receipt', rejectionReason: 'Paid outside this pool'});
        expect((await invoiceService.getPoolWithInvoices(poolId))!.calculationRevision).toBeGreaterThan(initial.calculationRevision);

        // Calculation prepares the closed-pool input boundary; saved-output presentation is exercised separately.
        await invoices.closePool(event, poolId, {sendEmails: false}, nativeActor(owner));
        const calculated = (await invoiceService.getPoolWithInvoices(poolId))!;
        await invoices.markSharePaid(event, poolId, String(calculated.shares[0].id), true, nativeActor(owner));
        const saved = (await invoiceService.getPoolWithInvoices(poolId))!;
        const reviewed = {confirmed: true, expectedRevision: saved.calculationRevision,
            correctedAmount: 31, correctedDescription: 'Retroactive reviewed receipt'};
        await invoices.updateEventFinanceSettings(id, poolId, {distribution: 'EQUAL', description: 'Concurrent saved setting'}, await financeActor(owner));
        await expect(invoices.reviewEventFinanceInvoice(id, poolId, String(invoice.id), 'revise', reviewed, await financeActor(owner)))
            .rejects.toMatchObject({status: 409});
        const afterConflict = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(afterConflict.invoices.find(row => row.id === invoice.id)?.correctedAmount).toBe('35.00');
        await invoices.reviewEventFinanceInvoice(id, poolId, String(invoice.id), 'revise',
            {...reviewed, expectedRevision: afterConflict.calculationRevision}, await financeActor(owner));
        const revised = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(revised.invoices.find(row => row.id === invoice.id)).toMatchObject({amount: '40.00',
            description: 'Immutable submitted receipt', correctedAmount: '31.00', correctedDescription: 'Retroactive reviewed receipt',
            proofPath: invoice.proofPath, status: 'CLOSED'});
        await invoices.reviewEventFinanceInvoice(id, poolId, String(invoice.id), 'reject',
            {confirmed: true, expectedRevision: revised.calculationRevision, rejectionReason: 'Counted cost removed after review'}, await financeActor(owner));
        const final = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(Boolean(final.needsRecalculation)).toBe(true);
        expect(final.shares).toEqual(saved.shares);
        expect(final.calculationSnapshot).toEqual(saved.calculationSnapshot);
        expect(final.invoices.find(row => row.id === invoice.id)).toMatchObject({status: 'REJECTED', amount: '40.00',
            description: 'Immutable submitted receipt', proofPath: invoice.proofPath, rejectionReason: 'Counted cost removed after review'});
        expect(await readProof(id, poolId, invoice.id, participant)).toBeTruthy();
    }));

    /** Record both pool-only and participant-attributed organizer costs, rejecting foreign-Event attribution.
     * Recorder identity never manufactures attendance; personal history includes only the attributed cost with its own disclosure/actions. */
    it('keeps organizer recorder, attributed participant, pool cost and proof ownership distinct without creating attendance', withIntegrationDatabaseFixture(async () => {
        const {id, event, poolId} = await fixture();
        const registration = (await eventService.getRegistrationFor(participant.id, id))!;
        const foreignId = await createIntegrationEvent(owner.id, 'Unrelated Event for Finance attribution');
        await eventService.register(foreignId, '2027-06-01', '2027-06-03', participant.id);
        const foreignRegistration = (await eventService.getRegistrationFor(participant.id, foreignId))!;
        const admitted = await invoices.admitEventFinanceOrganizer(id, await financeActor(owner));
        await invoices.recordEventOrganizerInvoice(admitted, poolId,
            {amount: 18, description: 'Versioned shared pool-only expense'}, await financeActor(owner));
        await invoices.recordEventOrganizerInvoice(admitted, poolId,
            {amount: 6, description: 'Versioned participant-paid expense', registrationId: registration.id}, await financeActor(owner));
        await expect(invoices.recordEventOrganizerInvoice(admitted, poolId,
            {amount: 6, description: 'Foreign paid-by attribution', registrationId: foreignRegistration.id}, await financeActor(owner)))
            .rejects.toMatchObject({status: 400});
        expect(await eventService.getRegistrationFor(owner.id, id)).toBeNull();
        const stored = (await invoiceService.getPoolWithInvoices(poolId))!;
        const sharedId = stored.invoices.find(row => row.description === 'Versioned shared pool-only expense')!.id;
        const attributedId = stored.invoices.find(row => row.description === 'Versioned participant-paid expense')!.id;
        expect(stored.invoices.find(row => row.id === sharedId)).toMatchObject({status: 'APPROVED', registrationId: null,
            recordedByProfileId: owner.id, recordedByName: owner.name});
        expect(stored.invoices.find(row => row.id === attributedId)).toMatchObject({status: 'APPROVED', registrationId: registration.id,
            recordedByProfileId: owner.id, recordedByName: owner.name});
        const personal = await readFinance(id, participant);
        expect(personal.invoices.map(row => row.id)).toContain(String(attributedId));
        expect(personal.invoices.map(row => row.id)).not.toContain(String(sharedId));
        const attributed = personal.invoices.find(row => row.id === String(attributedId));
        expect(attributed).toMatchObject({recordedByName: owner.name,
            participantName: participant.name, canClose: true, canRetract: false});
        expect(attributed).not.toHaveProperty('participantEmail');
        expect(stored.invoices).toHaveLength(2);
        expect(event.id).toBe(admitted.id);
    }));

    /** Edit allocation/factors/exemptions, signed adjustments and organizer coverage after a real financial closure.
     * Valid current inputs become pending while saved shares/snapshot remain payable; invalid values and deletion retain those boundaries. */
    it('saves factors, exemptions, signed adjustments and pending organizer coverage independently of applied closed shares', withIntegrationDatabaseFixture(async () => {
        const {id, event, poolId} = await fixture();
        const registration = (await eventService.getRegistrationFor(participant.id, id))!;
        const otherRegistration = (await eventService.getRegistrationFor(other.id, id))!;
        await invoices.addOrganizerInvoice(event, poolId, {amount: 40, description: 'Saved cost before P8 edits'}, nativeActor(owner));
        await invoices.closePool(event, poolId, {sendEmails: false}, nativeActor(owner));
        const saved = (await invoiceService.getPoolWithInvoices(poolId))!;
        await invoices.recordEventOrganizerInvoice(await invoices.admitEventFinanceOrganizer(id, await financeActor(owner)), poolId,
            {amount: 4, description: 'Additional cost after financial closure'}, await financeActor(owner));

        // Per-form updates affect current allocation inputs only; a zero factor and exemption are separate choices.
        await invoices.updateEventFinanceAssignments(id, poolId, {assignAll: false, isDefault: true, subtractPersonalInvoices: false,
            registrations: [registration.id, otherRegistration.id], exemptions: [otherRegistration.id],
            participantFactors: {[registration.id]: 0, [otherRegistration.id]: 1.0001}}, await financeActor(owner));
        await invoices.addEventFinanceAdjustment(id, poolId, {registrationId: registration.id, amount: -3.25,
            note: 'Reviewed redistribution rebate', subtractFromPool: true}, await financeActor(owner));
        await invoices.addEventFinanceAdjustment(id, poolId, {registrationId: otherRegistration.id, amount: 2.5,
            note: 'Additional fixed charge', subtractFromPool: false}, await financeActor(owner));
        await invoices.updateEventFinanceTakeovers(id, poolId,
            {payerId: registration.id, beneficiaries: [otherRegistration.id]}, await financeActor(owner), true);
        const changed = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect([changed.assignAll, changed.isDefault, changed.subtractPersonalInvoices, changed.needsRecalculation].map(Boolean))
            .toEqual([false, true, false, true]);
        expect(changed.assignments.map(row => ({id: row.registrationId, factor: row.factor, isExempt: Boolean(row.isExempt)})))
            .toEqual(expect.arrayContaining([{id: registration.id, factor: 0, isExempt: false}, {id: otherRegistration.id, factor: 1.0001, isExempt: true}]));
        expect(changed.surcharges.map(row => ({...row, subtractFromPool: Boolean(row.subtractFromPool)}))).toEqual(expect.arrayContaining([
            expect.objectContaining({registrationId: registration.id, amount: '-3.25', subtractFromPool: true}),
            expect.objectContaining({registrationId: otherRegistration.id, amount: '2.50', subtractFromPool: false}),
        ]));
        expect(changed.shares).toEqual(saved.shares);
        expect(changed.calculationSnapshot).toEqual(saved.calculationSnapshot);
        const organizer = await readFinance(id, owner, 'organizer');
        expect(organizer.pools.find(row => row.id === poolId)).toMatchObject({coverageGroups: [], hasPendingTakeovers: true,
            pendingCoverageGroups: [{payerId: String(registration.id), beneficiaries: [{id: String(otherRegistration.id), name: other.name}]}]});

        // Invalid values cannot partially change current inputs; deletion retains the saved share boundary too.
        await expect(invoices.updateEventFinanceAssignments(id, poolId, {assignAll: false, registrations: [registration.id],
            participantFactors: {[registration.id]: 0.00001}}, await financeActor(owner))).rejects.toMatchObject({status: 400});
        await expect(invoices.addEventFinanceAdjustment(id, poolId, {registrationId: registration.id, amount: 0,
            note: 'Zero is invalid', subtractFromPool: true}, await financeActor(owner))).rejects.toMatchObject({status: 400});
        await invoices.removeEventFinanceAdjustment(id, poolId, String(changed.surcharges[0].id), await financeActor(owner));
        const afterDelete = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(afterDelete.surcharges).toHaveLength(1);
        expect(afterDelete.shares).toEqual(saved.shares);
        await expect(invoices.changeEventFinanceSubmissionState(id, poolId,
            {status: 'OPEN', expectedRevision: afterDelete.calculationRevision}, await financeActor(owner))).rejects.toMatchObject({status: 409});
    }), 15_000);

    /** Try forged participant payer selection, invalid reciprocal coverage and organizer-only reassignments on saved registrations.
     * Participant edits obey OPEN state and own payer identity, while authorized management may clear other payers' inputs. */
    it('enforces participant payer ownership, one-level coverage and OPEN state while retaining organizer reassignment authority', withIntegrationDatabaseFixture(async () => {
        const {id, event, poolId} = await fixture();
        const registration = (await eventService.getRegistrationFor(participant.id, id))!;
        const otherRegistration = (await eventService.getRegistrationFor(other.id, id))!;

        // The participant adapter never gains the organizer's payer selection through its body.
        await expect(invoices.updateEventFinanceTakeovers(id, poolId, {payerId: otherRegistration.id, beneficiaries: [registration.id]},
            await financeActor(participant), false)).rejects.toMatchObject({status: 403});
        await invoices.updateEventFinanceTakeovers(id, poolId, {beneficiaries: [otherRegistration.id]}, await financeActor(participant), false);
        await expect(invoices.updateEventFinanceTakeovers(id, poolId, {beneficiaries: [registration.id]}, await financeActor(other), false))
            .rejects.toMatchObject({status: 400});
        await expect(invoices.updateEventFinanceTakeovers(id, poolId, {payerId: registration.id, beneficiaries: []}, await financeActor(other), true))
            .rejects.toMatchObject({status: 403});

        // Managers may clear another payer's inputs and then establish the opposite valid relationship.
        await invoices.updateEventFinanceTakeovers(id, poolId, {payerId: registration.id, beneficiaries: []}, await financeActor(owner), true);
        await invoices.updateEventFinanceTakeovers(id, poolId, {payerId: otherRegistration.id, beneficiaries: [registration.id]}, await financeActor(owner), true);
        const planning = (await invoiceService.getPoolWithInvoices(poolId))!;
        await invoices.changeEventFinanceSubmissionState(id, poolId,
            {status: 'ORGANIZER_ONLY', expectedRevision: planning.calculationRevision}, await financeActor(owner));
        await expect(invoices.updateEventFinanceTakeovers(id, poolId, {beneficiaries: []}, await financeActor(other), false))
            .rejects.toMatchObject({status: 409});
        await invoices.updateEventFinanceTakeovers(id, poolId, {payerId: otherRegistration.id, beneficiaries: []}, await financeActor(owner), true);
        expect((await invoiceService.getPoolWithInvoices(poolId))!.takeovers).toEqual([]);
        expect(event.id).toBe(id);
    }));

    /** Hold a real pool closure while a participant HTTP upload passes its earlier OPEN snapshot and reaches waiting SQL.
     * Commit the closure first, then require the locked submission's precise conflict and absence of a saved invoice. */
    it('delivers a definite conflict when a pool closes after upload admission but before its locked submission', withIntegrationDatabaseFixture(async () => {
        const {event, poolId} = await fixture();
        await setParticipantEventRead(event.id, participant, 'allow');
        const {origin, requestHeaders, close} = await openFinanceHttpFixture([participant]);
        let release!: TestVoidCallback;
        const held = new Promise<void>(resolve => { release = resolve; });
        let acquired!: TestVoidCallback;
        const locked = new Promise<void>(resolve => { acquired = resolve; });
        let closing: Promise<void> | undefined;
        let submission: Promise<globalThis.Response> | undefined;
        try {
            const headers = {...await requestHeaders(participant), 'X-Surveyor-Locale': 'en'};

            // A real concurrent transaction stages closure under the same pool
            // lock. The upload's initial snapshot still sees its committed OPEN
            // state, then waits for this transaction before its final decision.

            /** Save closure on the held real manager and publish its milestone before awaiting the explicit commit release. */
            closing = invoiceService.withLockedPool(poolId, async function stagePoolClosure(manager, pool) {
                pool!.status = 'ORGANIZER_ONLY';
                await invoiceService.savePool(pool!, manager);
                acquired();
                await held;
            });
            await Promise.race([locked, closing]);
            const form = new FormData();
            form.append('data', JSON.stringify({amount: '12', description: 'Concurrent closed-pool upload'}));
            form.append('proof', new Blob(['%PDF-1.4 raced proof'], {type: 'application/pdf'}), 'race.pdf');
            submission = fetch(`${origin}/api/v1/events/${event.id}/finance/pools/${poolId}/invoices`, {
                method: 'POST', headers, body: form,
            });

            // Observe this account's actual waiting SQL before committing the
            // closure. No mocked repository, timing sleep or test-only backend
            // hook can substitute for reaching the production root lock.

            /** Inspect actual waiting query text on this schema, excluding this observer's own connection. */
            await expect.poll(async function submissionReachedRootLock() {
                const rows = await AppDataSource.query('SELECT COUNT(*) AS waiting FROM information_schema.PROCESSLIST '
                    + 'WHERE DB = DATABASE() AND ID <> CONNECTION_ID() AND INFO LIKE ?', [`%${poolId}%FOR UPDATE%`]);
                return Number(rows[0].waiting);
            }, {timeout: 10_000, interval: 50}).toBeGreaterThan(0);
            release();
            await closing;
            const response = await submission;
            expect(response.status).toBe(409);
            expect(await response.json()).toMatchObject({code: 'FINANCE_POOL_IS_CLOSED_FOR_INVOICE_SUBMISSIONS_409',
                messageKey: 'finance.poolIsClosedForInvoiceSubmissions', params: {}, status: 409});
            expect((await invoiceService.getPoolWithInvoices(poolId))!.invoices).toEqual([]);
        } finally {
            release();
            await closing?.catch(() => undefined);
            await submission?.catch(() => undefined);
            await close();
        }
    }), 30_000);

    /** Compare participant and organizer projections over own, other, attributed and pool-only invoices.
     * Preserve private history, separately qualified contact fields and the participant's independent own-proof path. */
    it('separates own history from organizer costs, attributed invoices and contact disclosure', withIntegrationDatabaseFixture(async () => {
        const {id, event, poolId} = await fixture();
        const own = await submit(event, poolId, participant, 'Own submitted evidence');
        await submit(event, poolId, other, 'PRIVATE other receipt description');
        await invoices.addOrganizerInvoice(event, poolId, {amount: 12, description: 'PRIVATE shared organizer cost'}, nativeActor(owner));
        const registration = (await eventService.getRegistrationFor(participant.id, id))!;
        const attributedId = await invoices.addOrganizerInvoice(event, poolId,
            {amount: 8, description: 'Attributed organizer evidence', registrationId: registration.id}, nativeActor(owner));

        const personal = await readFinance(id, participant);
        expect(contractValidator('FinanceView')(personal)).toBe(true);
        expect(personal.invoices.map(row => row.id)).toEqual(expect.arrayContaining([String(own.id), String(attributedId)]));
        expect(personal.invoices).toHaveLength(2);
        const attributed = personal.invoices.find(row => row.id === String(attributedId));
        expect(attributed).toMatchObject({organizerRecorded: true,
            recordedByName: owner.name, participantName: participant.name, proofUrl: null,
            canClose: true, canRetract: false});
        expect(attributed).not.toHaveProperty('participantEmail');
        expect(personal.pools[0]).toMatchObject({canSubmit: true, summary: null, calculation: null, exampleCalculation: null});
        for (const secret of ['PRIVATE', other.id, 'password', 'proofPath', 'recordedByProfileId']) {
            expect(JSON.stringify(personal)).not.toContain(secret);
        }
        const organizer = await readFinance(id, owner, 'organizer');
        expect(contractValidator('FinanceView')(organizer)).toBe(true);
        expect(organizer.invoices).toHaveLength(4);
        expect(organizer.pools[0].summary?.primary.length).toBeGreaterThan(0);
        expect(organizer.invoices.find(row => row.id === String(own.id))?.participantEmail).toBe(participant.user!.email);
        await expect(readFinance(id, editor)).rejects.toMatchObject({status: 403});
        expect(() => readPermissionEventFinance(id, {})).toThrow(expect.objectContaining({status: 401}));
        await setParticipantEventRead(id, editor, 'allow');
        await expect(readFinance(id, editor, 'organizer')).rejects.toMatchObject({status: 403});
        await expect(readProof(id, poolId, own.id, editor)).rejects.toMatchObject({status: 404});

        // A shared organizer grant admits the Finance view and foreign proof. Contact disclosure still requires its own grant.
        await setFinanceEventGrant(id, editor, 'event.configure', 'allow');
        const delegated = await readFinance(id, editor, 'organizer');
        const delegatedInvoice = delegated.invoices.find(row => row.id === String(own.id));
        expect(delegatedInvoice).toBeDefined();
        expect(delegatedInvoice).not.toHaveProperty('participantEmail');
        await expect(readProof(id, poolId, own.id, editor)).resolves.toBeTruthy();

        // The saved payer's proof survives loss of ordinary Finance admission.
        await setParticipantEventRead(id, participant, 'deny');
        await expect(readFinance(id, participant)).rejects.toMatchObject({status: 403});
        await expect(readProof(id, poolId, own.id, participant)).resolves.toBeTruthy();
    }));

    /** Review preseeded evidence into accepted/rejected/pending states and retract only the actual submitter's current row.
     * Personal close is idempotent for its owner, while other actors remain denied even after closure or retraction. */
    it(retainedReviewStatesCase, withIntegrationDatabaseFixture(async () => {
        if (!retainedReviewStatesInput) throw new Error('Review state evidence preparation did not complete.');
        const {id, event, poolId, retracted, accepted, rejected, pending} = retainedReviewStatesInput;
        await invoices.approveInvoice(event, poolId, String(accepted.id), {correctedAmount: 35, correctedDescription: 'Corrected saved'}, nativeActor(owner));
        await invoices.declineInvoice(event, poolId, String(rejected.id), {rejectionReason: 'Saved rejection reason'}, nativeActor(owner));
        const revision = (await readFinance(id, participant)).pools[0].revision;
        await expect(invoices.retractEventInvoice(id, poolId, String(retracted.id), {confirmed: true, expectedRevision: revision - 1}, await financeActor(participant)))
            .rejects.toMatchObject({status: 409, code: 'FINANCE_THE_POOL_CHANGED_RELOAD_AND_REVIEW_THE_INVOICE_AGAIN_409'});
        await invoices.retractEventInvoice(id, poolId, String(retracted.id), {confirmed: true, expectedRevision: revision}, await financeActor(participant));
        await expect(invoices.closeEventInvoice(id, poolId, String(accepted.id), await financeActor(other))).rejects.toMatchObject({status: 403});
        await invoices.closeEventInvoice(id, poolId, String(accepted.id), await financeActor(participant));
        await invoices.closeEventInvoice(id, poolId, String(accepted.id), await financeActor(participant));
        await expect(invoices.closeEventInvoice(id, poolId, String(accepted.id), await financeActor(other))).rejects.toMatchObject({status: 403});

        const personal = await readFinance(id, participant);
        expect(personal.invoices.find(row => row.id === String(retracted.id))).toMatchObject({status: 'RETRACTED', canRetract: false});
        expect(personal.invoices.find(row => row.id === String(accepted.id))).toMatchObject({status: 'CLOSED', amount: '40.00',
            description: 'Corrected original', correctedAmount: '35.00', correctedDescription: 'Corrected saved', canClose: false});
        expect(personal.invoices.find(row => row.id === String(rejected.id))).toMatchObject({status: 'REJECTED', rejectionReason: 'Saved rejection reason'});
        expect(personal.invoices.find(row => row.id === String(pending.id))).toMatchObject({status: 'NEW', canRetract: true});
        expect(await readProof(id, poolId, retracted.id, participant)).toBeTruthy();
        await expect(readProof(id, poolId, retracted.id, other)).rejects.toMatchObject({status: 404});
        await expect(invoices.retractEventInvoice(id, poolId, String(pending.id), {confirmed: true, expectedRevision: personal.pools[0].revision}, await financeActor(other)))
            .rejects.toMatchObject({status: 403});
    }), 20_000);

    /** Stage future coverage after a real calculation and read saved personal/organizer shares plus localized lazy breakdowns.
     * Frozen signed balances must stay unchanged, with personal breakdowns withholding other contributions and private share handles. */
    it(frozenCalculationCase, withIntegrationDatabaseFixture(async () => {
        if (!frozenCalculationInput) throw new Error('Frozen calculation preparation did not complete.');
        const {id, event, poolId, otherRegistration, ownRegistration} = frozenCalculationInput;

        // Pending future coverage must not rewrite the frozen payer rows or widen a personal history-only pool's roster.
        await invoices.updateTakeovers(event, poolId, {payerId: otherRegistration.id, beneficiaries: [ownRegistration.id]}, nativeActor(owner), true);
        const stored = (await invoiceService.getPoolWithInvoices(poolId))!;
        const personal = await readFinance(id, participant);
        expect(personal.shares).toHaveLength(1);
        expect(personal.shares[0]).toMatchObject({amount: '-20.00', status: 'refund', isPaid: false});
        const breakdown = await invoices.readEventFinanceBreakdown(id, poolId, personal.shares[0].id, await financeActor(participant), 'participant');
        const validate = contractValidator('FinanceBreakdown');
        expect(validate(breakdown), JSON.stringify(validate.errors)).toBe(true);
        expect(JSON.stringify(breakdown)).not.toContain(other.name);
        expect(breakdown.components.find(row => row.key === 'shareAmount')?.amount).toBe('-20.00');
        const german = await readFinance(id, participant, 'participant', 'de');
        expect(german.shares[0].caption).toBe('Zu erhaltende Erstattung');
        const germanBreakdown = await invoices.readEventFinanceBreakdown(id, poolId, personal.shares[0].id, await financeActor(participant), 'participant', 'de');
        expect(germanBreakdown.calculation.title).toBe('Berechnungserklärung');
        expect((await readFinance(id, participant)).shares[0].caption).toBe('Refund to receive');
        const organizer = await readFinance(id, owner, 'organizer');
        expect(organizer.shares).toHaveLength(2);
        expect(organizer.pools[0].calculation).toBeTruthy();
        expect(organizer.pools[0].exampleCalculation).toBeTruthy();
        expect(organizer.pools[0]).toMatchObject({hasPendingTakeovers: true, coverageKnown: true, coverageGroups: [],
            pendingCoverageGroups: [{payerId: String(otherRegistration.id), payerName: other.name,
                beneficiaries: [{id: String(ownRegistration.id), name: participant.name}]}]});
        expect(personal.pools[0]).toMatchObject({coverageKnown: false, coverageGroups: [], pendingCoverageGroups: [], assignedCount: 0, assignAll: false});
        const otherShare = organizer.shares.find(row => row.id !== personal.shares[0].id)!;
        await expect(invoices.readEventFinanceBreakdown(id, poolId, otherShare.id, await financeActor(participant), 'participant')).rejects.toMatchObject({status: 403});
        const afterRead = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(afterRead.calculationRevision).toBe(stored.calculationRevision);
        expect(afterRead.calculationSnapshot).toEqual(stored.calculationSnapshot);
        expect(afterRead.shares).toEqual(stored.shares);
        expect((await readFinance(id, participant)).pools[0].canSubmit).toBe(false);
    }));

    /** Compare default/explicit enrollment and OPEN-state submission choices using real registered participants.
     * These assertions cover eligibility and entry admission; multipart reception is exercised by the HTTP fixtures above. */
    it('keeps assignment/open-state submission eligibility and validates proof bytes with the generated multipart shape', withIntegrationDatabaseFixture(async () => {
        const {id, event, poolId: defaultPoolId} = await fixture();
        const registration = (await eventService.getRegistrationFor(participant.id, id))!;
        const otherRegistration = (await eventService.getRegistrationFor(other.id, id))!;
        await invoices.updateTakeovers(event, defaultPoolId, {beneficiaries: [otherRegistration.id]}, nativeActor(participant), false);
        expect((await readFinance(id, participant)).pools.find(row => row.id === defaultPoolId)).toMatchObject({assignedCount: 2, assignAll: true,
            coverageGroups: [{payerId: String(registration.id), payerName: participant.name,
                beneficiaries: [{id: String(otherRegistration.id), name: other.name}]}], pendingCoverageGroups: []});
        const poolId = await invoices.createInvoicePool(event, {name: 'Assigned only', distribution: 'EQUAL', registrations: [registration.id]});
        expect((await readFinance(id, participant)).pools.find(row => row.id === poolId)?.canSubmit).toBe(true);
        expect((await readFinance(id, other)).pools.find(row => row.id === poolId)).toBeUndefined();
        const revision = (await invoiceService.getPoolWithInvoices(poolId))!.calculationRevision;
        await invoices.changePoolSubmissionState(event, poolId, {status: 'ORGANIZER_ONLY', expectedRevision: revision});
        expect((await readFinance(id, participant)).pools.find(row => row.id === poolId)).toBeUndefined();
        await expect(invoices.admitEventFinanceParticipant(id, await financeActor(editor))).rejects.toMatchObject({status: 403});
    }));
});
