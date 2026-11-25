/**
 * Exercises confirmed corrections, retroactive rejection and submitter retraction with real persisted invoice history.
 * Guarded migration fixtures retain physical enum behavior; native commands preserve original evidence, proof bytes,
 * signed settlement credit and frozen calculations while current revisions/ownership serialize decisions. Only mail
 * delivery is replaced. The file does not establish browser confirmation or permission-admitted HTTP behavior.
 */

import * as invoiceOperations from '../../src/backend/modules/invoice/operations/invoiceOperations';
import * as poolOperations from '../../src/backend/modules/invoice/operations/poolOperations';
import type {Request} from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {afterAll, beforeAll, beforeEach, describe, expect, it, vi, afterEach} from 'vitest';
afterEach(drainIntegrationDatabaseFixtures);
import * as eventPoolController from '../../src/backend/controller/eventPoolController';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {AddInvoiceRetraction1789689600000} from '../../src/backend/migrations/1789689600000-AddInvoiceRetraction';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as invoiceService from '../../src/backend/modules/database/services/EventInvoiceService';
import * as eventService from '../../src/backend/modules/database/services/EventService';
import {readPermissionEventInvoiceProof} from '../../src/backend/modules/invoice/reading/reading';
import mailer from '../../src/backend/modules/email';
import settings from '../../src/backend/modules/settings';
import {
    createIntegrationEvent, persistIntegrationPermissionSession, persistIntegrationProfile, registerEventAttendance,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, initializeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';

let organizer: Profile;
let participant: Profile;
let other: Profile;
let sharedContext: Awaited<ReturnType<typeof createEventContext>>;
const proofs = new Set<string>();
const sendEmail = vi.spyOn(mailer, 'sendEmail').mockResolvedValue(undefined);

/** Supply a saved Profile to native ownership checks without fabricating a persisted login Session. */
const sessionFor = (profile: Profile) => ({profile} as Request['session']);

/** Track guarded schema setup, three actual actors and their shared registered Event context through settlement. */
beforeAll(async () => {
    await drainIntegrationDatabaseFixtures();
    await withIntegrationDatabaseFixture(async function prepareOwnedFixture() {
        await initializeIntegrationDatabase();
        organizer = await persistIntegrationProfile({name: 'History organizer'});
        participant = await persistIntegrationProfile({name: 'Invoice submitter'});
        other = await persistIntegrationProfile({name: 'Other participant'});
        sharedContext = await createEventContext();

    })();
}, 120_000);

/** Isolate notification observations while retaining the file's explicit successful SMTP replacement. */
beforeEach(() => sendEmail.mockClear());

/** Drain registered work, restore mail and best-effort unlink tracked proofs before datasource teardown. */
afterAll(async () => {
    await drainIntegrationDatabaseFixtures();
    sendEmail.mockRestore();
    await Promise.all([...proofs].map((proof) => fs.promises.unlink(proof).catch(() => undefined)));
    await closeIntegrationDatabase();
});

/** Persist the organizer's Event and two separate participant registrations, returning real IDs for later independent pools. */
async function createEventContext() {
    const eventId = await createIntegrationEvent(organizer.id, 'Invoice history changes');
    for (const profile of [participant, other]) {
        await registerEventAttendance(eventId, profile, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
    }
    const event = (await eventService.getEventById(eventId))!;
    const firstId = (await eventService.getRegistrationFor(participant.id, eventId))!.id;
    const secondId = (await eventService.getRegistrationFor(other.id, eventId))!.id;
    return {event, firstId, secondId};
}

/** Create a fresh pool, named proof bytes and a NEW participant invoice, retaining the path for file teardown.
 * Every scenario owns these history inputs while reusing only the saved Event/registration context. */
async function context() {
    const {event, firstId, secondId} = sharedContext;
    const poolId = await invoiceService.createPool(event.id, 'Shared costs', '', 'EQUAL', false, true, true, [], false);
    const proofPath = path.resolve(process.cwd(), settings.value.invoiceDir, `history-test-${randomUUID()}.pdf`);
    await fs.promises.mkdir(path.dirname(proofPath), {recursive: true});
    await fs.promises.writeFile(proofPath, '%PDF-1.4 retained history proof');
    proofs.add(proofPath);
    const invoiceId = await invoiceOperations.persistSubmittedInvoice(poolId, firstId, 100, 'Original participant purchase', {
        path: path.relative(process.cwd(), proofPath), originalName: 'original.pdf', mimeType: 'application/pdf',
    });
    return {event, poolId, invoiceId, firstId, secondId, proofPath};
}

/** Read this pool's current persisted calculation revision and pair it with explicit native confirmation for one command. */
async function confirmation(poolId: string) {
    return {confirmed: true, expectedRevision: (await invoiceService.getPoolWithInvoices(poolId))!.calculationRevision};
}

/** Register actual history/revision/ownership transitions, keeping saved financial evidence separate from later recalculation. */
describe('confirmed invoice revisions, rejection, and retraction', () => {

    // Complete this real down/up/repeated-up DDL and its recovery before later
    // workflow cases use the enum. Schema rehearsal has its own bounded budget.

    /** Rehearse down/up/repeated-up before RETRACTED history exists, retaining real closed invoice/share/payment/snapshot values.
     * Physical enum inspection confirms the upgraded status vocabulary without discarding financial evidence. */
    it('upgrades the status enum and safely downgrades before any invoices have been retracted', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, invoiceId} = await context();
        await invoiceOperations.acceptSavedInvoice(poolId, invoiceId);
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        const initial = (await invoiceService.getPoolWithInvoices(poolId))!;
        await poolOperations.recordShareSettlement(poolId, initial.shares[0].id, true);
        const before = (await invoiceService.getPoolWithInvoices(poolId))!;
        const runner = AppDataSource.createQueryRunner();
        const migration = new AddInvoiceRetraction1789689600000();
        await runner.connect();
        try {
            await migration.down(runner);
            await migration.up(runner);
            await migration.up(runner);
            const after = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(after.invoices).toEqual(before.invoices);
            expect(after.shares).toEqual(before.shares);
            expect(after.calculationRevision).toBe(before.calculationRevision);
            expect(after.calculationSnapshot).toEqual(before.calculationSnapshot);
            expect((await runner.getTable('event_invoices'))!.findColumnByName('status')!.enum).toContain('RETRACTED');
        } finally { await migration.up(runner); await runner.release(); }
    }), 120_000);

    /** Correct an approved/closed organizer cost, compare effective preview amounts, then reject the counted cost.
     * Original amount/description and recorder attribution remain saved separately from overrides and rejection history. */
    it.each(['APPROVED', 'CLOSED'] as const)('corrects and rejects %s organizer costs in an open pool while retaining originals', withIntegrationDatabaseFixture(async (status) => {
        const {event, poolId} = await context();
        const invoiceId = await invoiceOperations.persistOrganizerInvoice(poolId, organizer.id, 50, 'Original rental');
        if (status === 'CLOSED') await invoiceOperations.closeSavedInvoice(poolId, invoiceId);
        await eventPoolController.reviseInvoice(event, poolId, String(invoiceId), {
            ...await confirmation(poolId), correctedAmount: 30, correctedDescription: 'Corrected rental',
        }, sessionFor(organizer));
        const revised = (await invoiceService.getInvoiceWithRegistration(poolId, invoiceId))!;
        expect(revised).toMatchObject({status, amount: '50.00', description: 'Original rental', correctedAmount: '30.00', correctedDescription: 'Corrected rental', recordedByProfileId: organizer.id});
        const preview = await eventPoolController.previewPool(event, poolId);
        expect(preview.totals.invoiceAmount).toBe(30);
        expect(preview.shares.every((share) => share.baseShareAmount === 15 && share.invoiceCreditAmount === 0)).toBe(true);
        await eventPoolController.rejectAcceptedInvoice(event, poolId, String(invoiceId), {
            ...await confirmation(poolId), rejectionReason: 'Duplicate booking',
        }, sessionFor(organizer));
        expect((await invoiceService.getInvoiceWithRegistration(poolId, invoiceId))!).toMatchObject({
            status: 'REJECTED', amount: '50.00', correctedAmount: '30.00', correctedDescription: 'Corrected rental', rejectionReason: 'Duplicate booking',
        });
        expect((await invoiceService.getPoolWithInvoices(poolId))!.invoiceAmount).toBe(0);
    }));

    /** Settle a closed calculation, correct its accepted invoice, then recalculate and retroactively reject that invoice.
     * Independent signed-credit literals and retained original/proof evidence distinguish pending inputs from each applied ledger. */
    it('keeps signed paid credits through closed-invoice correction, rollback, rejection, and recalculation', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, invoiceId, firstId, secondId, proofPath} = await context();
        await invoiceOperations.acceptSavedInvoice(poolId, invoiceId);
        await invoiceOperations.closeSavedInvoice(poolId, invoiceId);
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        for (const share of (await invoiceService.getPoolWithInvoices(poolId))!.shares) await poolOperations.recordShareSettlement(poolId, share.id, true);
        const before = (await invoiceService.getPoolWithInvoices(poolId))!;
        await eventPoolController.reviseInvoice(event, poolId, String(invoiceId), {
            ...await confirmation(poolId), correctedAmount: 60, correctedDescription: 'Corrected receipt',
        }, sessionFor(organizer));
        const pending = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pending.needsRecalculation).toBeTruthy();
        expect(pending.shares).toEqual(before.shares);
        expect(pending.invoices[0]).toMatchObject({status: 'CLOSED', amount: '100.00', correctedAmount: '60.00'});
        expect((await eventPoolController.rollbackPoolChanges(event, poolId)).needsRecalculation).toBe(true);
        expect((await invoiceService.getInvoiceWithRegistration(poolId, invoiceId))!.correctedAmount).toBe('60.00');

        // Only deliberate recalculation replaces the frozen shares, carrying the already recorded signed transfers.
        await eventPoolController.recalculatePool(event, poolId, {sendEmails: false});
        const corrected = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(corrected.shares.find((share) => share.registrationId === firstId)).toMatchObject({paymentCreditAmount: -50, shareAmount: 20, invoiceCreditAmount: 60});
        expect(corrected.shares.find((share) => share.registrationId === secondId)).toMatchObject({paymentCreditAmount: 50, shareAmount: -20});
        await poolOperations.recordShareSettlement(poolId, corrected.shares.find((share) => share.registrationId === firstId)!.id, true);
        const beforeRejection = (await invoiceService.getPoolWithInvoices(poolId))!;
        await eventPoolController.rejectAcceptedInvoice(event, poolId, String(invoiceId), {
            ...await confirmation(poolId), rejectionReason: 'Receipt was refunded by the supplier',
        }, sessionFor(organizer));
        expect((await invoiceService.getPoolWithInvoices(poolId))!.shares).toEqual(beforeRejection.shares);
        await eventPoolController.recalculatePool(event, poolId, {sendEmails: false});
        const rejected = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(rejected.shares.find((share) => share.registrationId === firstId)).toMatchObject({paymentCreditAmount: -30, shareAmount: 30, invoiceCreditAmount: 0, baseShareAmount: 0});
        expect(rejected.shares.find((share) => share.registrationId === secondId)).toMatchObject({paymentCreditAmount: 50, shareAmount: -50});
        expect(rejected.shares.every((share) => !share.isPaid)).toBe(true);
        expect(rejected.invoices[0]).toMatchObject({status: 'REJECTED', amount: '100.00', correctedAmount: '60.00', description: 'Original participant purchase'});
        await expect(fs.promises.access(proofPath)).resolves.toBeUndefined();
    }));

    /** Challenge uncounted status, malformed/unconfirmed corrections, invalid amounts and stale reviewed revisions.
     * A fresh explicit null/null correction must restore original effective details while preserving submitted evidence. */
    it('requires explicit confirmation, current revision, valid fields, and counted status, and can restore original details', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, invoiceId} = await context();
        const correction = {correctedAmount: 80, correctedDescription: 'New accepted details'};
        await expect(eventPoolController.reviseInvoice(event, poolId, String(invoiceId), {...await confirmation(poolId), ...correction}, sessionFor(organizer))).rejects.toMatchObject({status: 409});
        await invoiceOperations.acceptSavedInvoice(poolId, invoiceId);
        const confirm = await confirmation(poolId);
        for (const body of [correction, {...confirm, ...correction, confirmed: false}, {...confirm, ...correction, confirmed: 'true'}, {...confirm, correctedAmount: 80}]) {
            await expect(eventPoolController.reviseInvoice(event, poolId, String(invoiceId), body, sessionFor(organizer))).rejects.toMatchObject({status: 400});
        }
        await expect(eventPoolController.rejectAcceptedInvoice(event, poolId, String(invoiceId), {...confirm, rejectionReason: ' '}, sessionFor(organizer))).rejects.toMatchObject({status: 400});
        for (const correctedAmount of [0, -1, 1.005, Number.NaN, 100000000]) {
            await expect(invoiceOperations.reviseSavedInvoice(poolId, invoiceId, {correctedAmount, correctedDescription: null}, confirm)).rejects.toMatchObject({status: 400});
        }
        await eventPoolController.reviseInvoice(event, poolId, String(invoiceId), {...confirm, ...correction}, sessionFor(organizer));
        await expect(eventPoolController.reviseInvoice(event, poolId, String(invoiceId), {...confirm, ...correction}, sessionFor(organizer))).rejects.toMatchObject({status: 409});
        await expect(eventPoolController.rejectAcceptedInvoice(event, poolId, String(invoiceId), {...confirm, rejectionReason: 'Stale decision'}, sessionFor(organizer))).rejects.toMatchObject({status: 409});
        await eventPoolController.reviseInvoice(event, poolId, String(invoiceId), {...await confirmation(poolId), correctedAmount: null, correctedDescription: null}, sessionFor(organizer));
        expect((await invoiceService.getInvoiceWithRegistration(poolId, invoiceId))!).toMatchObject({amount: '100.00', correctedAmount: null, correctedDescription: null});
    }));

    /** Race correction and retroactive rejection with the same real reviewed revision.
     * Exactly one decision advances history/revision and requests mail; the other must reject its now-stale evidence. */
    it('commits only one concurrent correction or retroactive rejection and notifies only that saved decision', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, invoiceId} = await context();
        await invoiceOperations.acceptSavedInvoice(poolId, invoiceId);
        const confirm = await confirmation(poolId);
        const outcomes = await Promise.allSettled([
            eventPoolController.reviseInvoice(event, poolId, String(invoiceId), {...confirm, correctedAmount: 80, correctedDescription: null}, sessionFor(organizer)),
            eventPoolController.rejectAcceptedInvoice(event, poolId, String(invoiceId), {...confirm, rejectionReason: 'Concurrent rejection'}, sessionFor(organizer)),
        ]);
        expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1);
        expect(outcomes.filter((outcome) => outcome.status === 'rejected')).toHaveLength(1);
        expect((await invoiceService.getPoolWithInvoices(poolId))!.calculationRevision).toBe(confirm.expectedRevision + 1);
        expect(sendEmail).toHaveBeenCalledOnce();
    }));

    /** Retract a submitter's NEW invoice in open and calculated pools after rejecting other real actors.
     * Retain original proof/history, applied shares and totals; repeated retraction or later ordinary review cannot revive it. */
    it.each(['OPEN', 'CLOSED'] as const)('retracts only the submitter\'s NEW invoice in a %s pool and preserves history and settlement', withIntegrationDatabaseFixture(async (status) => {
        const {event, poolId, invoiceId, proofPath} = await context();
        if (status === 'CLOSED') {
            await invoiceOperations.persistOrganizerInvoice(poolId, organizer.id, 40, 'Counted shared costs');
            await eventPoolController.closePool(event, poolId, {sendEmails: false});
            await poolOperations.recordShareSettlement(poolId, (await invoiceService.getPoolWithInvoices(poolId))!.shares[0].id, true);
        }
        const before = (await invoiceService.getPoolWithInvoices(poolId))!;
        const confirm = await confirmation(poolId);
        await expect(eventPoolController.retractInvoice(event, poolId, String(invoiceId), confirm, sessionFor(organizer))).rejects.toMatchObject({status: 403});
        await expect(eventPoolController.retractInvoice(event, poolId, String(invoiceId), confirm, sessionFor(other))).rejects.toMatchObject({status: 403});
        await eventPoolController.retractInvoice(event, poolId, String(invoiceId), confirm, sessionFor(participant));
        const after = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(after.shares).toEqual(before.shares);
        expect(after.needsRecalculation).toBe(before.needsRecalculation);
        expect(after.invoiceAmount).toBe(before.invoiceAmount);
        expect(after.calculationRevision).toBe(before.calculationRevision + 1);
        expect(after.invoices.find((invoice) => invoice.id === invoiceId)).toMatchObject({status: 'RETRACTED', amount: '100.00', description: 'Original participant purchase'});
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(participant));
        await expect(readPermissionEventInvoiceProof(event.id, poolId, invoiceId, admission)).resolves.toBe(proofPath);
        await expect(eventPoolController.retractInvoice(event, poolId, String(invoiceId), await confirmation(poolId), sessionFor(participant))).rejects.toMatchObject({status: 409});
        expect(await invoiceOperations.acceptSavedInvoice(poolId, invoiceId)).toBe(false);
        expect(await invoiceOperations.rejectSavedInvoice(poolId, invoiceId, 'Already retracted')).toBe(false);
        expect((await invoiceService.getPoolWithInvoices(poolId))!.calculationRevision).toBe(after.calculationRevision);
    }));

    /** Race initial approval with submitter retraction on the same NEW invoice and reviewed pool revision.
     * The single winning status must agree with totals/staleness and exactly one notification request. */
    it('resolves an approval-versus-retraction race without an invoice becoming both accepted and withdrawn', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, invoiceId} = await context();
        await invoiceOperations.persistOrganizerInvoice(poolId, organizer.id, 10, 'Counted shared costs');
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        const confirm = await confirmation(poolId);
        const outcomes = await Promise.allSettled([
            eventPoolController.approveInvoice(event, poolId, String(invoiceId), {}, sessionFor(organizer)),
            eventPoolController.retractInvoice(event, poolId, String(invoiceId), confirm, sessionFor(participant)),
        ]);
        expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1);
        expect(outcomes.filter((outcome) => outcome.status === 'rejected')).toHaveLength(1);
        const saved = (await invoiceService.getPoolWithInvoices(poolId))!;
        const invoice = saved.invoices.find((row) => row.id === invoiceId)!;
        expect(['APPROVED', 'RETRACTED']).toContain(invoice.status);
        expect(Boolean(saved.needsRecalculation)).toBe(invoice.status === 'APPROVED');
        expect(saved.invoiceAmount).toBe(invoice.status === 'APPROVED' ? 110 : 10);
        expect(saved.calculationRevision).toBe(confirm.expectedRevision + 1);
        expect(sendEmail).toHaveBeenCalledOnce();
    }));

    /** Reject invalid retraction evidence, persist a valid RETRACTED row and attempt the actual enum downgrade.
     * Lossy rollback must refuse while that saved history exists, and repeated upgrade must preserve the row. */
    it('rejects stale or unconfirmed retractions and blocks enum rollback while retracted history exists', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, invoiceId} = await context();
        const confirm = await confirmation(poolId);
        await expect(eventPoolController.retractInvoice(event, poolId, String(invoiceId), {...confirm, confirmed: false}, sessionFor(participant))).rejects.toMatchObject({status: 400});
        await expect(eventPoolController.retractInvoice(event, poolId, String(invoiceId), {...confirm, expectedRevision: confirm.expectedRevision + 1}, sessionFor(participant))).rejects.toMatchObject({status: 409});
        await eventPoolController.retractInvoice(event, poolId, String(invoiceId), confirm, sessionFor(participant));
        const before = await invoiceService.getInvoiceWithRegistration(poolId, invoiceId);
        const runner = AppDataSource.createQueryRunner();
        const migration = new AddInvoiceRetraction1789689600000();
        await runner.connect();
        try {
            await expect(migration.down(runner)).rejects.toThrow(/Cannot revert invoice retraction/);
            await migration.up(runner);
            expect(await invoiceService.getInvoiceWithRegistration(poolId, invoiceId)).toEqual(before);
        } finally { await runner.release(); }
    }));
});
