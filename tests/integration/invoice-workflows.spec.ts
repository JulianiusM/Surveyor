/**
 * Exercises native invoice evidence/review/retention and pool calculation/settlement workflows on actual ORM rows.
 * Historical migration stories retain physical definitions and existing ledgers; later cases distinguish current
 * inputs, applied snapshots, signed payments/refunds, participant allocation and staged coverage notices. Real SQL
 * schedules coordinate competing writers, while only external mail delivery is replaced. Literal accounting oracles
 * complement saved-row comparisons; seeded legacy snapshots are explicit fixture conditions, not installed-data inspection.
 */

import type {InvoiceWorkflowsInvoiceContext as InvoiceContext, InvoiceSubmissionCase} from '../../src/types/tests/TestInvoiceTypes';
import type {TestSqlQueryMatcher} from '../../src/types/tests/TestMigrationTypes';
import {purgeExpiredInvoices} from '../../src/backend/modules/invoice/proofs/retention';
import {savePoolTakeovers} from '../../src/backend/modules/invoice/operations/takeovers';
import {invoiceSettledShareImpact} from '../../src/backend/modules/invoice/calculation/coverage';
import * as invoiceOperations from '../../src/backend/modules/invoice/operations/invoiceOperations';
import * as poolOperations from '../../src/backend/modules/invoice/operations/poolOperations';
import {Request} from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {afterAll, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import * as eventPoolController from '../../src/backend/controller/eventPoolController';
import {AddInvoicePoolFactors1789344000000} from '../../src/backend/migrations/1789344000000-AddInvoicePoolFactors';
import {
    AddInvoiceSettlementSnapshots1789430400000,
} from '../../src/backend/migrations/1789430400000-AddInvoiceSettlementSnapshots';
import {AddInvoiceShareRounding1789516800000} from '../../src/backend/migrations/1789516800000-AddInvoiceShareRounding';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';

import {EventInvoicePool} from '../../src/backend/modules/database/entities/event/EventInvoicePool';
import {EventInvoiceShare} from '../../src/backend/modules/database/entities/event/EventInvoiceShare';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as invoiceService from '../../src/backend/modules/database/services/EventInvoiceService';
import * as eventService from '../../src/backend/modules/database/services/EventService';
import mailer from '../../src/backend/modules/email';
import {projectEventParticipants} from '../../src/backend/modules/lib/util';
import {createInvoiceSubmissionCase} from '../factories/invoiceFactory';
import {
    createIntegrationEvent, persistIntegrationProfile, registerEventAttendance,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';
import {observeQuery, pauseAfterQuery, requireQueryAttempt} from '../support/queryScheduling';

let organizer: Profile;
let participant: Profile;
let calculationSecond: Profile;
let calculationThird: Profile;
const proofPaths = new Set<string>();
const sendEmail = vi.spyOn(mailer, 'sendEmail').mockResolvedValue(undefined);
const concurrentAttendanceCase = 'serializes attendance and participant-factor edits without losing either change';
let concurrentAttendanceContext: Awaited<ReturnType<typeof createCalculationContext>> | undefined;

/** Create the actual pool with its first member and optional initial credit mode.
 * Ordinary callers still omit that input, exercising the creator's default;
 * signed-settlement fixtures choose their initial mode without rewriting allocation. */
async function createInvoiceContext(title: string, subtractPersonalInvoices?: boolean): Promise<InvoiceContext> {
    const eventId = await createIntegrationEvent(organizer.id, title);
    await registerEventAttendance(eventId, participant, {
        arrivalDate: '2027-06-01',
        departureDate: '2027-06-03',
    });
    const event = (await eventService.getEventById(eventId))!;
    const poolId = await eventPoolController.createInvoicePool(event, {
        name: `${title} pool`,
        description: 'Participant costs',
        distribution: 'EQUAL',
        assignAll: 'on',

        // Forward a deliberate mode only; undefined must retain the real
        // omitted-field default rather than becoming an explicit true value.
        ...(subtractPersonalInvoices === undefined ? {} : {subtractPersonalInvoices}),
    });
    return {event, poolId};
}

/** Create exclusively owned proof bytes and submit them through the native participant operation, returning its saved invoice ID.
 * Track only the newly written file; production input/proof validation, persistence and confirmation preparation remain intact. */
async function submitInvoice(context: InvoiceContext, submission: InvoiceSubmissionCase = createInvoiceSubmissionCase()): Promise<number> {
    await fs.promises.mkdir(path.dirname(submission.proofPath), {recursive: true});

    // Teardown owns only newly created fixtures, never an existing upload at an overridden path.
    await fs.promises.writeFile(submission.proofPath, '%PDF-1.4 integration proof', {flag: 'wx'});
    proofPaths.add(submission.proofPath);
    await eventPoolController.submitInvoice(
        context.event,
        context.poolId,
        {amount: submission.amount, description: submission.description},
        {profile: participant} as Request['session'],
        {
            path: submission.proofPath,
            originalname: submission.proofOriginalName,
            mimetype: submission.proofMimeType,
        } as Express.Multer.File,
    );
    const pool = await invoiceService.getPoolWithInvoices(context.poolId);
    return pool!.invoices[pool!.invoices.length - 1].id;
}

/** Keep schema and shared actor preparation owned through a framework hook failure. */
async function prepareInvoiceFixture(): Promise<void> {
    await initializeIntegrationDatabase();
    organizer = await persistIntegrationProfile({name: 'Invoice Organizer'});
    participant = await persistIntegrationProfile({name: 'Invoice Participant'});
    calculationSecond = await persistIntegrationProfile({name: 'Calculation second participant'});
    calculationThird = await persistIntegrationProfile({name: 'Calculation third participant'});
}

/** Run schema and shared-actor setup as one tracked operation, preserving its existing hook budget. */
beforeAll(async () => {
    await withIntegrationDatabaseFixture(prepareInvoiceFixture)();
}, 120_000);

/** Drain previous work, isolate mail observations and prepare only the concurrency story's genuinely calculated predecessor. */
beforeEach(async ({task}) => {
    await drainIntegrationDatabaseFixtures();
    sendEmail.mockClear();
    concurrentAttendanceContext = undefined;

    // Build this case's complete, genuinely calculated predecessor before timing its competing edits.
    // The tracked hook retains ownership if preparation outlives the framework hook budget.
    if (task.name === concurrentAttendanceCase) {
        await withIntegrationDatabaseFixture(async function prepareConcurrentAttendance() {
            concurrentAttendanceContext = await createCalculationContext('Concurrent attendance');
            await eventPoolController.closePool(concurrentAttendanceContext.event, concurrentAttendanceContext.poolId);
        })();
    }
});

/** Drain owned work and best-effort remove tracked proofs; nested finalizers retain database-close and mail-restoration attempts. */
afterAll(async () => {
    await drainIntegrationDatabaseFixtures();
    try {
        await Promise.all(Array.from(proofPaths).map((proofPath) => fs.promises.unlink(proofPath).catch(() => undefined)));
    } finally {
        try { await closeIntegrationDatabase(); }
        finally { sendEmail.mockRestore(); }
    }
});

/** Register actual migration refusal/upgrade rehearsals before later stories introduce unrelated schema fixture state. */
describe('historical finance migrations before unrelated fixture state', () => {

    /** Refuse factor downgrade with a current saved calculation, then repeat upgrade without changing paid shares or other pool evidence.
     * Compare complete reloaded ledgers as well as identities/flags so retry cannot silently reset settlement. */
    it('refuses factor rollback on current calculations and preserves closed shares and payments through upgrade retries', withIntegrationDatabaseFixture(async () => {
        const {poolId, event} = await createCalculationContext('Migration preservation');
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], []);
        await eventPoolController.closePool(event, poolId);
        const before = (await invoiceService.getPoolWithInvoices(poolId))!;
        await poolOperations.recordShareSettlement(poolId, before.shares[0].id, true);
        const paid = (await invoiceService.getPoolWithInvoices(poolId))!;
        const runner = AppDataSource.createQueryRunner();
        const migration = new AddInvoicePoolFactors1789344000000();
        await runner.connect();
        try {
            await expect(migration.down(runner)).rejects.toThrow(/Cannot revert/u);
            expect(await invoiceService.getPoolWithInvoices(poolId)).toEqual(paid);
            await migration.up(runner);
            await migration.up(runner);
            const after = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(after.status).toBe('CLOSED');
            expect(after.needsRecalculation).toBe(paid.needsRecalculation);
            expect(after.assignments.every((assignment) => assignment.factor === 1)).toBeTruthy();
            expect(after.shares.map((share) => share.id)).toEqual(before.shares.map((share) => share.id));
            expect(after.shares.find((share) => share.id === before.shares[0].id)!.isPaid).toBeTruthy();
            expect(after).toEqual(paid);
            expect(await AppDataSource.getRepository(EventInvoicePool).count()).toBeGreaterThan(0);
        } finally {
            try { await migration.up(runner); }
            finally { await runner.release(); }
        }
    }));

    /** Refuse snapshot downgrade with current settlement evidence and retain payments through repeated upgrade/recalculation.
     * Separately seed a genuine no-snapshot legacy baseline and require local-input rollback refusal without mutating that evidence. */
    it('retains current settlement evidence and rejects rollback of a deliberate migrated legacy baseline', withIntegrationDatabaseFixture(async () => {
        const {poolId, event, firstId} = await createCalculationContext('Settlement migration');
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], []);
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        const before = (await invoiceService.getPoolWithInvoices(poolId))!;
        const firstShareId = before.shares.find((share) => share.registrationId === firstId)!.id;
        await poolOperations.recordShareSettlement(poolId, firstShareId, true);
        const paid = (await invoiceService.getPoolWithInvoices(poolId))!;
        const runner = AppDataSource.createQueryRunner();
        const migration = new AddInvoiceSettlementSnapshots1789430400000();
        await runner.connect();
        try {
            await expect(migration.down(runner)).rejects.toThrow(/Cannot revert/u);
            expect(await invoiceService.getPoolWithInvoices(poolId)).toEqual(paid);
            await migration.up(runner);
            await migration.up(runner);
            const upgraded = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(upgraded.shares.map((share) => share.id)).toEqual(before.shares.map((share) => share.id));
            expect(upgraded.shares.find((share) => share.id === firstShareId)!.isPaid).toBeTruthy();
            expect(upgraded).toEqual(paid);

            await eventPoolController.recalculatePool(event, poolId, {sendEmails: false});
            await migration.up(runner);
            const recalculated = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(recalculated.shares.find((share) => share.registrationId === firstId)).toMatchObject({
                paymentCreditAmount: 50, shareAmount: 0,
            });
            expect(recalculated.calculationSnapshot).toBeTruthy();

            // A genuine post-upgrade legacy baseline has no historical snapshot. Construct that saved input directly,
            // without calculating and then discarding an actual pool's inputs, paid markers or credit evidence.
            const legacy = await createInvoiceContext('Migrated legacy snapshot baseline');
            const registration = (await eventService.getRegistrationFor(participant.id, legacy.event.id))!;
            await AppDataSource.getRepository(EventInvoicePool).update(legacy.poolId,
                {status: 'CLOSED', totalAmount: 50, invoiceAmount: 50});
            const shares = AppDataSource.getRepository(EventInvoiceShare);
            await shares.save(shares.create({pool: {id: legacy.poolId}, registration: {id: registration.id},
                baseShareAmount: 50, extraAmount: 0, invoiceCreditAmount: 0, paymentCreditAmount: 0,
                shareAmount: 50, isPaid: true, paidAt: new Date('2026-01-02T03:04:05Z')}));
            const legacyBefore = (await invoiceService.getPoolWithInvoices(legacy.poolId))!;
            expect(legacyBefore.calculationSnapshot).toBeNull();
            expect(legacyBefore.sendCalculationEmails).toBeTruthy();
            expect(legacyBefore.shares).toEqual([expect.objectContaining({paymentCreditAmount: 0,
                shareAmount: 50, paidAt: new Date('2026-01-02T03:04:05Z')})]);

            // Normalize only the driver's Boolean/numeric representation of the exact saved tinyint paid flag.
            expect(Number(legacyBefore.shares[0].isPaid)).toBe(1);
            await expect(eventPoolController.rollbackPoolChanges(legacy.event, legacy.poolId)).rejects.toThrow(/snapshot|previous/i);
            expect(await invoiceService.getPoolWithInvoices(legacy.poolId)).toEqual(legacyBefore);
        } finally {
            try { await migration.up(runner); }
            finally { await runner.release(); }
        }
    }));

    /** Round-trip the rounding migration around a deliberately older snapshot and compare one-time revision/staleness changes.
     * Saved shares remain intact until deliberate recalculation publishes the current setting and carried payment credit. */
    it('migrates rounding once without rewriting settlements or declaring a legacy snapshot current', withIntegrationDatabaseFixture(async () => {
        const {poolId, event, firstId} = await createCalculationContext('Rounding migration');
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], []);
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        const initial = (await invoiceService.getPoolWithInvoices(poolId))!;
        await poolOperations.recordShareSettlement(poolId, initial.shares.find(share => share.registrationId === firstId)!.id, true);
        const legacySnapshot = initial.calculationSnapshot!;
        delete legacySnapshot.settings.roundUpShares;
        await AppDataSource.getRepository(EventInvoicePool).update(poolId, {calculationSnapshot: legacySnapshot});
        const before = (await invoiceService.getPoolWithInvoices(poolId))!;
        const runner = AppDataSource.createQueryRunner();
        const migration = new AddInvoiceShareRounding1789516800000();
        await runner.connect();
        try {
            await migration.down(runner);
            await migration.up(runner);
            const firstUpgrade = (await invoiceService.getPoolWithInvoices(poolId))!;
            await migration.up(runner);
            const upgraded = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(upgraded.roundUpShares).toBeTruthy();
            expect(upgraded.needsRecalculation).toBeTruthy();
            expect(upgraded.calculationRevision).toBe(before.calculationRevision + 1);
            expect(upgraded.calculationRevision).toBe(firstUpgrade.calculationRevision);
            expect(upgraded.shares).toEqual(before.shares);
            expect(upgraded.calculationSnapshot).toEqual(legacySnapshot);

            const result = await eventPoolController.rollbackPoolChanges(event, poolId);
            expect(result.needsRecalculation).toBeTruthy();
            const rolledBack = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(rolledBack.roundUpShares).toBeTruthy();
            expect(rolledBack.shares).toEqual(before.shares);
            await eventPoolController.recalculatePool(event, poolId, {sendEmails: false});
            const recalculated = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(recalculated.needsRecalculation).toBeFalsy();
            expect(recalculated.calculationSnapshot!.settings.roundUpShares).toBe(true);
            expect(recalculated.shares.find(share => share.registrationId === firstId)).toMatchObject({paymentCreditAmount: 50, shareAmount: 0});
        } finally {
            try { await migration.up(runner); }
            finally { await runner.release(); }
        }
    }));
});

/** Register real participant submission/review/proof lifetimes, with SMTP substitution only at the delivery boundary. */
describe('invoice review and retention workflows', () => {

    /** Hold external confirmation mail and require the native submission to return its actual NEW invoice before delivery settles.
     * A bounded completion observation preserves failure while cleanup releases/drains any still-owned submission. */
    it('completes submission while the confirmation email is still pending', withIntegrationDatabaseFixture(async () => {
        const context = await createInvoiceContext('Slow confirmation');
        const delivery = Promise.withResolvers<void>();
        sendEmail.mockReturnValueOnce(delivery.promise);
        const submission = submitInvoice(context);
        let timeout: ReturnType<typeof setTimeout> | undefined;
        try {
            const invoiceId = await Promise.race([
                submission,
                new Promise<never>((_resolve, reject) => {
                    timeout = setTimeout(() => reject(new Error('Submission waited for the confirmation email')), 3000);
                }),
            ]);
            expect(await invoiceService.getInvoiceWithRegistration(context.poolId, invoiceId)).toMatchObject({status: 'NEW'});
        } finally {
            clearTimeout(timeout);

            // If a regression waits for mail, preserve the deadline failure but
            // release that owned side effect and settle SQL before another case.
            delivery.resolve();
            await Promise.allSettled([submission]);
        }
    }));

    /** Submit real proof/evidence and reload its NEW invoice, then inspect the confirmation requested from the external mail boundary.
     * Saved amount/description and independent recipient/receipt literals protect both history and message preparation. */
    it('confirms a participant invoice submission by email', withIntegrationDatabaseFixture(async () => {
        const context = await createInvoiceContext('Submission confirmation');
        const submission = createInvoiceSubmissionCase();

        const invoiceId = await submitInvoice(context, submission);
        const invoice = await invoiceService.getInvoiceWithRegistration(context.poolId, invoiceId);

        // Canary: a participant must receive confirmation and see the pending invoice in history immediately.
        expect(invoice).toMatchObject({status: 'NEW', amount: '48.75', description: submission.description});
        expect(sendEmail).toHaveBeenCalledWith(
            {name: participant.name, address: participant.user!.email},
            'Your invoice submitted',
            expect.objectContaining({
                heading: 'Your invoice was submitted',
                details: expect.arrayContaining([
                    {label: 'Your invoice', value: `#${invoiceId}`},
                    {label: 'Your submitted invoice amount', value: '48.75'},
                ]),
            }),
        );
    }));

    /** Approve a submitted invoice with separate amount/description corrections and reload effective pool totals.
     * Original evidence stays saved, while the notification reflects the actual accepted override. */
    it('accepts organizer corrections and emails the effective invoice amount', withIntegrationDatabaseFixture(async () => {
        const context = await createInvoiceContext('Accepted correction');
        const invoiceId = await submitInvoice(context);
        sendEmail.mockClear();

        await eventPoolController.approveInvoice(
            context.event,
            context.poolId,
            String(invoiceId),
            {correctedAmount: '44.25', correctedDescription: 'Personal item removed'},
            {profile: organizer} as Request['session'],
        );
        const pool = await invoiceService.getPoolWithInvoices(context.poolId);
        const invoice = pool!.invoices.find((row) => row.id === invoiceId);

        // Canary: corrections remain separate from submitted values and drive accepted pool totals.
        expect(invoice).toMatchObject({
            status: 'APPROVED',
            amount: '48.75',
            correctedAmount: '44.25',
            correctedDescription: 'Personal item removed',
        });
        expect(Number(pool!.invoiceAmount)).toBe(44.25);
        expect(sendEmail).toHaveBeenCalledWith(
            {name: participant.name, address: participant.user!.email},
            'Your invoice accepted',
            expect.objectContaining({
                heading: 'Your invoice was accepted',
                details: expect.arrayContaining([
                    {label: 'Your accepted invoice amount', value: '44.25'},
                    {label: 'Organizer correction to your invoice', value: 'Personal item removed'},
                ]),
            }),
        );
    }));

    /** Reject real submitted evidence and require saved rejection history plus continued access to its proof bytes.
     * The participant notification must carry the organizer's actual reason rather than deleting or replacing the original invoice. */
    it('retains a rejected invoice, its proof, and the organizer reason in history', withIntegrationDatabaseFixture(async () => {
        const context = await createInvoiceContext('Rejected invoice');
        const submission = createInvoiceSubmissionCase();
        const invoiceId = await submitInvoice(context, submission);
        sendEmail.mockClear();

        await eventPoolController.declineInvoice(
            context.event,
            context.poolId,
            String(invoiceId),
            {rejectionReason: 'The proof does not show a payment total.'},
            {profile: organizer} as Request['session'],
        );
        const invoice = await invoiceService.getInvoiceWithRegistration(context.poolId, invoiceId);

        // Canary: rejecting must be auditable instead of silently deleting participant data.
        expect(invoice).toMatchObject({
            status: 'REJECTED',
            rejectionReason: 'The proof does not show a payment total.',
        });
        await expect(fs.promises.access(submission.proofPath)).resolves.toBeUndefined();
        expect(sendEmail).toHaveBeenCalledWith(
            {name: participant.name, address: participant.user!.email},
            'Your invoice rejected',
            expect.objectContaining({
                heading: 'Your invoice needs attention',
                details: expect.arrayContaining([
                    {label: 'Why your invoice was rejected', value: 'The proof does not show a payment total.'},
                ]),
            }),
        );
    }));

    /** Create independent older/newer Event evidence and invoke actual retention at an explicit reference instant.
     * Only the expired invoice and its owned proof disappear; newer saved evidence remains readable. */
    it('deletes invoice records and proofs once the configured event retention window passes', withIntegrationDatabaseFixture(async () => {
        const expiredContext = await createInvoiceContext('Expired invoice');
        const retainedContext = await createInvoiceContext('Retained invoice');
        await eventService.updateEventDates(expiredContext.event.id, '2026-02-19', '2026-02-20');
        await eventService.updateEventDates(retainedContext.event.id, '2026-02-28', '2026-03-01');
        const expiredSubmission = createInvoiceSubmissionCase();
        const retainedSubmission = createInvoiceSubmissionCase();
        const expiredInvoiceId = await submitInvoice(expiredContext, expiredSubmission);
        const retainedInvoiceId = await submitInvoice(retainedContext, retainedSubmission);

        const deleted = await purgeExpiredInvoices(6, new Date('2026-08-27T12:00:00Z'));

        // Canary: retention is global and removes the database record and proof, but not newer invoices.
        expect(deleted).toBe(1);
        await expect(invoiceService.getInvoiceWithRegistration(expiredContext.poolId, expiredInvoiceId)).resolves.toBeNull();
        await expect(invoiceService.getInvoiceWithRegistration(retainedContext.poolId, retainedInvoiceId)).resolves.toBeTruthy();
        await expect(fs.promises.access(expiredSubmission.proofPath)).rejects.toThrow();
        await expect(fs.promises.access(retainedSubmission.proofPath)).resolves.toBeUndefined();
    }));
});

/** Prepare two real members and accepted costs for later financial commands.
 * The optional credit mode belongs to creation; factor and settlement changes
 * remain actual operations inside the case that exercises them. */
async function createCalculationContext(title: string, subtractPersonalInvoices?: boolean) {
    const context = await createInvoiceContext(title, subtractPersonalInvoices);
    await eventService.updateEventDates(context.event.id, '2027-06-01', '2027-06-05');
    context.event = (await eventService.getEventById(context.event.id))!;
    const second = calculationSecond;
    await registerEventAttendance(context.event.id, second, {
        arrivalDate: '2027-06-01', departureDate: '2027-06-05',
    });
    const firstId = (await eventService.getRegistrationFor(participant.id, context.event.id))!.id;
    const secondId = (await eventService.getRegistrationFor(second.id, context.event.id))!.id;
    const invoiceId = await prepareCalculationInvoice(context, 100);
    return {...context, firstId, secondId, invoiceId};
}

/** Persist the calculation's actual participant credit through the locked writer.
 * Calculation fixtures need stored attribution/status, not another filesystem
 * upload or submission email. The native submission/proof cases above retain
 * real mandatory-file admission, bytes, confirmation and retention witnesses. */
async function prepareCalculationInvoice(context: InvoiceContext, amount: number): Promise<number> {
    const registration = (await eventService.getRegistrationFor(participant.id, context.event.id))!;
    const invoiceId = await invoiceOperations.persistSubmittedInvoice(context.poolId, registration.id, amount, 'Shared groceries');
    await invoiceOperations.acceptSavedInvoice(context.poolId, invoiceId);
    return invoiceId;
}

/** Add a third real event member so reassignment can be tested without bypassing pool membership. */
async function createTakeoverContext(title: string) {
    const context = await createCalculationContext(title);

    // Registration uses the public attendance workflow and receives assign-all pool membership.
    const third = calculationThird;
    await registerEventAttendance(context.event.id, third, {
        arrivalDate: '2027-06-01', departureDate: '2027-06-03',
    });
    const thirdId = (await eventService.getRegistrationFor(third.id, context.event.id))!.id;
    return {...context, third, thirdId};
}

/** Register allocation-scope cleanup with real historical dependent rows and independently retained invoices/attendance. */
describe('pool assignment adjustment cleanup', () => {

    /** Seed historical out-of-scope dependents through real DBAL, then clear the final explicit allocation through the feature.
     * Empty membership must prune coverage/adjustments without falling back to all Event members or deleting invoice/attendance evidence. */
    it('prunes seeded stale takeovers and surcharges when the final explicit assignment is cleared', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, firstId, secondId, invoiceId} = await createCalculationContext('Final explicit allocation');
        await poolOperations.saveInvoicePoolAssignments(poolId, false, false, false, [firstId], []);
        await poolOperations.savePoolSurcharge(poolId, firstId, 8, 'Assigned member adjustment', true);

        // Reproduce historical stale dependents with real ORM rows. Ordinary business
        // admission correctly rejects adding these for the now unassigned second member.

        /** Persist only the deliberate stale dependency condition on the actual transaction manager, bypassing normal feature admission. */
        await AppDataSource.transaction(async function seedHistoricalAllocation(manager) {
            await invoiceService.insertTakeovers(poolId, [{payerId: firstId, beneficiaryId: secondId}], manager);
            await invoiceService.saveSurcharge(poolId, secondId, -3, 'Historical unassigned rebate', false, manager);
        });
        const seeded = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(seeded.assignments.map(assignment => assignment.registrationId)).toEqual([firstId]);
        expect(seeded.takeovers).toHaveLength(1);
        expect(seeded.surcharges).toHaveLength(2);

        // The empty explicit scope must remain empty, rather than fall back to all
        // event members. Allocation cleanup must not remove invoices or attendance.
        await poolOperations.saveInvoicePoolAssignments(poolId, false, false, false, [], []);
        const cleared = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(cleared.assignments).toEqual([]);
        expect(cleared.takeovers).toEqual([]);
        expect(cleared.surcharges).toEqual([]);
        expect(cleared.invoices.map(invoice => invoice.id)).toEqual([invoiceId]);
        expect((await eventService.getRegistrationsForEvent(event.id)).map(registration => registration.id).sort((left, right) => left - right))
            .toEqual([firstId, secondId].sort((left, right) => left - right));
    }));

    /** Reduce a real three-member allocation after coverage and signed adjustments have been saved.
     * Eligible dependent rows retain their physical identities/content; only removed-member dependents are pruned. */
    it('retains eligible adjustment rows and prunes only dependencies outside the new allocation', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, firstId, secondId, thirdId, invoiceId} = await createTakeoverContext('Retained explicit allocation');
        await poolOperations.saveInvoicePoolAssignments(poolId, false, false, false, [firstId, secondId, thirdId], []);
        await savePoolTakeovers(poolId, firstId, [secondId, thirdId], true);
        const retainedSurcharge = await poolOperations.savePoolSurcharge(poolId, firstId, 12.5, 'Retained member adjustment', true);
        await poolOperations.savePoolSurcharge(poolId, thirdId, -3.25, 'Removed member rebate', false);
        const seeded = (await invoiceService.getPoolWithInvoices(poolId))!;
        const retainedTakeover = seeded.takeovers.find(takeover => takeover.beneficiaryRegistrationId === secondId)!;
        expect(seeded.takeovers).toHaveLength(2);
        expect(seeded.surcharges).toHaveLength(2);

        // Reduce eligibility through the production operation. Retained records keep
        // their actual identities and saved content, rather than being reconstructed.
        await poolOperations.saveInvoicePoolAssignments(poolId, false, false, false, [firstId, secondId], []);
        const remaining = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(remaining.assignments.map(assignment => assignment.registrationId).sort((left, right) => left - right))
            .toEqual([firstId, secondId].sort((left, right) => left - right));
        expect(remaining.takeovers).toHaveLength(1);
        expect(remaining.takeovers[0]).toMatchObject({id: retainedTakeover.id,
            payerRegistrationId: firstId, beneficiaryRegistrationId: secondId});
        expect(remaining.surcharges).toHaveLength(1);
        expect(remaining.surcharges[0]).toMatchObject({id: retainedSurcharge.id,
            registrationId: firstId, amount: '12.50', note: 'Retained member adjustment'});
        expect(remaining.surcharges[0].subtractFromPool).toBeTruthy();
        expect(remaining.invoices.map(invoice => invoice.id)).toEqual([invoiceId]);
        expect((await eventService.getRegistrationsForEvent(event.id)).map(registration => registration.id))
            .toEqual(expect.arrayContaining([firstId, secondId, thirdId]));
    }));
});

/** Register coverage planning/application/rollback and known/unknown legacy provenance with actual committed ledgers. */
describe('staged takeover notifications', () => {

    /** Disable participant submissions and reject participant coverage at both adapter/locked feature boundaries.
     * Authorized organizer planning remains valid before first calculation and sends its immediate relationship notices once. */
    it('blocks participant coverage changes while participant invoices are disabled but immediately applies organizer planning edits', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, firstId, secondId} = await createCalculationContext('Organizer invoice coverage');
        const open = (await invoiceService.getPoolWithInvoices(poolId))!;
        await eventPoolController.changePoolSubmissionState(event, poolId, {
            status: 'ORGANIZER_ONLY', expectedRevision: open.calculationRevision,
        });
        sendEmail.mockClear();

        // Both the controller flow and the locked operation enforce participant access independently of UI visibility.
        await expect(eventPoolController.updateTakeovers(event, poolId, {payerId: firstId, beneficiaries: [secondId]},
            {profile: participant} as Request['session'], false)).rejects.toMatchObject({status: 409});
        await expect(savePoolTakeovers(poolId, firstId, [secondId], false)).rejects.toMatchObject({status: 409});
        expect((await invoiceService.getPoolWithInvoices(poolId))!.takeovers).toHaveLength(0);
        expect(sendEmail).not.toHaveBeenCalled();

        // An uncalculated pool has no applied calculation yet, so planning notices retain their immediate behavior.
        await eventPoolController.updateTakeovers(event, poolId, {payerId: firstId, beneficiaries: [secondId]},
            {profile: organizer} as Request['session'], true);
        expect(sendEmail).toHaveBeenCalledTimes(2);
        sendEmail.mockClear();
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        expect(sendEmail).not.toHaveBeenCalled();
        expect((await invoiceService.getPoolWithInvoices(poolId))!.status).toBe('CLOSED');
    }));

    /** Save open-pool coverage with duplicate beneficiary input, then repeat its equivalent request and calculate.
     * Only the first relationship change requests notices; the applied snapshot retains the same deduplicated pair without replay. */
    it('notifies open-pool edits immediately once and does not replay them at first calculation', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, firstId, secondId} = await createCalculationContext('Immediate coverage');
        sendEmail.mockClear();
        await eventPoolController.updateTakeovers(event, poolId, {
            payerId: firstId, beneficiaries: [secondId, secondId],
        }, {profile: participant} as Request['session'], false);
        expect(sendEmail).toHaveBeenCalledTimes(2);
        expect(sendEmail.mock.calls.every(call => call[1] === 'Your payment coverage changed')).toBe(true);
        const applied = (await invoiceService.getPoolWithInvoices(poolId))!;

        // Identical input is a no-op, including duplicate beneficiary values in a request.
        sendEmail.mockClear();
        await eventPoolController.updateTakeovers(event, poolId, {
            payerId: firstId, beneficiaries: [secondId],
        }, {profile: participant} as Request['session'], false);
        expect((await invoiceService.getPoolWithInvoices(poolId))!.calculationRevision).toBe(applied.calculationRevision);
        expect(sendEmail).not.toHaveBeenCalled();
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        expect(sendEmail).not.toHaveBeenCalled();
        expect((await invoiceService.getPoolWithInvoices(poolId))!.calculationSnapshot!.takeovers)
            .toEqual([{payerRegistrationId: firstId, beneficiaryRegistrationId: secondId}]);
    }));

    /** Stage repeated coverage edits after closure without replacing frozen shares/snapshot or requesting mail.
     * Recalculation must publish the final pair before notification observers reload it, and unchanged recalculation sends no repeat. */
    it('keeps closed edits pending and sends only the final applied delta after the calculation commits', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, firstId, secondId} = await createCalculationContext('Deferred coverage');
        await eventPoolController.updatePoolSettings(event, poolId, {distribution: 'EQUAL', sendCalculationEmails: false});
        await eventPoolController.closePool(event, poolId);
        const saved = (await invoiceService.getPoolWithInvoices(poolId))!;
        sendEmail.mockClear();

        // Several edits stay as pending inputs; none may replace the applied shares or snapshot.
        for (const beneficiaries of [[secondId], [], [secondId]]) {
            await eventPoolController.updateTakeovers(event, poolId, {payerId: firstId, beneficiaries},
                {profile: organizer} as Request['session'], true);
        }
        const pending = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pending.needsRecalculation).toBeTruthy();
        expect(pending.shares).toEqual(saved.shares);
        expect(pending.calculationSnapshot).toEqual(saved.calculationSnapshot);
        expect(pending.takeovers).toHaveLength(1);
        expect(sendEmail).not.toHaveBeenCalled();

        // Observe the public DBAL at the mail boundary: each recipient sees the committed snapshot.
        const observations: Promise<EventInvoicePool | null>[] = [];

        /** Begin a real public DBAL read at each external notification request and retain its snapshot for post-operation assertions. */
        function observeCommittedNotice(): Promise<void> {
            const observation = invoiceService.getPoolWithInvoices(poolId);
            observations.push(observation);

            // Observe early rejection immediately; the unchanged Promise remains the later assertion's actual outcome.
            void observation.catch(() => undefined);
            return Promise.resolve();
        }
        sendEmail.mockImplementation(observeCommittedNotice);
        try {
            await eventPoolController.recalculatePool(event, poolId, {}, {profile: organizer} as Request['session']);
            expect(sendEmail).toHaveBeenCalledTimes(2);
            expect(sendEmail.mock.calls.every(call => call[1] === 'Your payment coverage changed')).toBe(true);
            const deliveredSnapshots = await Promise.all(observations);
            for (const committed of deliveredSnapshots) {
                expect(committed!.needsRecalculation).toBeFalsy();
                expect(committed!.calculationSnapshot!.takeovers)
                    .toEqual([{payerRegistrationId: firstId, beneficiaryRegistrationId: secondId}]);
                expect(committed!.shares).toHaveLength(1);
                expect(committed!.shares[0]).toMatchObject({registrationId: firstId, baseShareAmount: 100});
            }
        } finally {

            // Every started read belongs to this case even when recalculation or a preceding assertion rejects.
            await Promise.allSettled(observations);
            sendEmail.mockResolvedValue(undefined);
        }

        // Recalculation without a new applied change must never send the same notices again.
        sendEmail.mockClear();
        await eventPoolController.recalculatePool(event, poolId);
        expect(sendEmail).not.toHaveBeenCalled();
    }));

    /** Stage equivalent remove/readd coverage and later roll back a real pending removal after recording settlement.
     * Neither no-op application nor rollback sends notices, and restoring inputs preserves current paid shares/snapshot. */
    it('does not notify remove-and-readd changes or rollback, and preserves current settlement records', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, firstId, secondId} = await createCalculationContext('Coverage rollback');
        await eventPoolController.updateTakeovers(event, poolId, {payerId: firstId, beneficiaries: [secondId]},
            {profile: organizer} as Request['session'], true);
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        sendEmail.mockClear();
        for (const beneficiaries of [[], [secondId], [secondId]]) {
            await eventPoolController.updateTakeovers(event, poolId, {payerId: firstId, beneficiaries},
                {profile: organizer} as Request['session'], true);
        }
        await eventPoolController.recalculatePool(event, poolId, {sendEmails: false});
        expect(sendEmail).not.toHaveBeenCalled();

        const calculated = (await invoiceService.getPoolWithInvoices(poolId))!;
        await poolOperations.recordShareSettlement(poolId, calculated.shares[0].id, true);
        await eventPoolController.updateTakeovers(event, poolId, {payerId: firstId, beneficiaries: []},
            {profile: organizer} as Request['session'], true);
        const pending = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pending.takeovers).toHaveLength(0);
        await eventPoolController.rollbackPoolChanges(event, poolId, {expectedRevision: pending.calculationRevision});
        const restored = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(restored.takeovers).toHaveLength(1);
        expect(restored.takeovers[0]).toMatchObject({payerRegistrationId: firstId, beneficiaryRegistrationId: secondId});
        expect(restored.shares).toEqual(pending.shares);
        expect(restored.shares[0].isPaid).toBeTruthy();
        expect(restored.calculationSnapshot).toEqual(calculated.calculationSnapshot);
        expect(restored.needsRecalculation).toBeFalsy();
        expect(sendEmail).not.toHaveBeenCalled();
    }));

    /** Remove, restore and finally reassign a beneficiary before recalculation, retaining only the final applied delta.
     * Old payer, new payer and beneficiary each receive one coherent relationship notice with the actual organizer attribution. */
    it('notifies final reassignment once per recipient without reporting intermediate staged responsibilities', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, firstId, secondId, thirdId, third} = await createTakeoverContext('Reassigned coverage');
        await eventPoolController.updateTakeovers(event, poolId, {payerId: firstId, beneficiaries: [secondId]},
            {profile: organizer} as Request['session'], true);
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        sendEmail.mockClear();

        // Remove, restore, and finally reassign the same beneficiary before applying any calculation.
        await eventPoolController.updateTakeovers(event, poolId, {payerId: firstId, beneficiaries: []},
            {profile: organizer} as Request['session'], true);
        await eventPoolController.updateTakeovers(event, poolId, {payerId: firstId, beneficiaries: [secondId]},
            {profile: organizer} as Request['session'], true);
        await eventPoolController.updateTakeovers(event, poolId, {payerId: thirdId, beneficiaries: [secondId]},
            {profile: organizer} as Request['session'], true);
        expect(sendEmail).not.toHaveBeenCalled();
        await eventPoolController.recalculatePool(event, poolId, {sendEmails: false}, {profile: organizer} as Request['session']);

        // Old payer, new payer, and beneficiary each receive one coherent message, even for reassignment.
        expect(sendEmail).toHaveBeenCalledTimes(3);
        const recipients = await eventService.getEventParticipantRows(event.id).then(projectEventParticipants);
        const beneficiary = recipients.find(row => Number(row.id) === secondId)!;
        expect(sendEmail.mock.calls.map(call => call[0].address).sort())
            .toEqual([participant.user!.email, third.user!.email, beneficiary.email].sort());
        const beneficiaryMessage = sendEmail.mock.calls.find(call => call[0].address === beneficiary.email)![2];
        expect(beneficiaryMessage).toMatchObject({
            details: expect.arrayContaining([{label: 'Your records updated by', value: organizer.name}]),
            sections: [{title: 'What changed for you', items: [
                    expect.stringContaining(third.name), expect.stringContaining(participant.name),
                ]}],
        });
        expect((await invoiceService.getPoolWithInvoices(poolId))!.calculationSnapshot!.takeovers)
            .toEqual([{payerRegistrationId: thirdId, beneficiaryRegistrationId: secondId}]);
    }));

    /** Change coverage after preview and reject recalculation using that old revision.
     * Saved shares/snapshot stay applied, current inputs remain pending and no speculative relationship notice is requested. */
    it('does not apply or notify staged coverage from an outdated preview', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, firstId, secondId} = await createCalculationContext('Stale coverage preview');
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        const preview = await eventPoolController.previewPool(event, poolId);
        const saved = (await invoiceService.getPoolWithInvoices(poolId))!;
        await eventPoolController.updateTakeovers(event, poolId, {payerId: firstId, beneficiaries: [secondId]},
            {profile: organizer} as Request['session'], true);
        sendEmail.mockClear();
        await expect(eventPoolController.recalculatePool(event, poolId, {expectedRevision: preview.revision, sendEmails: false}))
            .rejects.toThrow(/preview|changed/i);
        const rejected = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(rejected.shares).toEqual(saved.shares);
        expect(rejected.calculationSnapshot).toEqual(saved.calculationSnapshot);
        expect(rejected.needsRecalculation).toBeTruthy();
        expect(sendEmail).not.toHaveBeenCalled();
    }));

    /** Explicitly model an installation with saved shares but no historical snapshot, then apply current coverage.
     * The new snapshot records actual current pairs without inventing an earlier applied delta to notify. */
    it('establishes a legacy snapshot without guessing historic applied coverage or sending speculative notices', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, firstId, secondId} = await createCalculationContext('Legacy coverage');
        await eventPoolController.closePool(event, poolId, {sendEmails: false});

        // Simulate an installation predating snapshot provenance without changing its saved shares.
        await AppDataSource.getRepository(EventInvoicePool).update(poolId, {calculationSnapshot: null});
        await eventPoolController.updateTakeovers(event, poolId, {payerId: firstId, beneficiaries: [secondId]},
            {profile: organizer} as Request['session'], true);
        sendEmail.mockClear();
        await eventPoolController.recalculatePool(event, poolId, {sendEmails: false});
        expect((await invoiceService.getPoolWithInvoices(poolId))!.calculationSnapshot!.takeovers)
            .toEqual([{payerRegistrationId: firstId, beneficiaryRegistrationId: secondId}]);
        expect(sendEmail).not.toHaveBeenCalled();
    }));

    /** Remove only the older snapshot's explicit coverage list while retaining its numeric contribution provenance.
     * Both rollback and later recalculation must resolve those proved applied pairs, preserving shares and notifying only actual removal. */
    it('uses frozen contribution attribution when a legacy snapshot lacks its explicit takeover list', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, firstId, secondId} = await createCalculationContext('Legacy attributed coverage');
        await eventPoolController.updateTakeovers(event, poolId, {payerId: firstId, beneficiaries: [secondId]},
            {profile: organizer} as Request['session'], true);
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        const saved = (await invoiceService.getPoolWithInvoices(poolId))!;

        // Older numeric provenance still records which beneficiary's base belonged to this payer.
        const legacySnapshot = structuredClone(saved.calculationSnapshot)!;
        Reflect.deleteProperty(legacySnapshot, 'takeovers');
        await AppDataSource.getRepository(EventInvoicePool).update(poolId, {calculationSnapshot: legacySnapshot});
        sendEmail.mockClear();
        await eventPoolController.updateTakeovers(event, poolId, {payerId: firstId, beneficiaries: []},
            {profile: organizer} as Request['session'], true);
        expect(sendEmail).not.toHaveBeenCalled();
        expect((await invoiceService.getPoolWithInvoices(poolId))!.calculationSnapshot!.explanation)
            .toEqual(saved.calculationSnapshot!.explanation);

        // Rollback uses the same proved applied pairs, restores coverage silently, and retains saved shares.
        await eventPoolController.rollbackPoolChanges(event, poolId);
        const restored = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(restored.takeovers).toHaveLength(1);
        expect(restored.takeovers[0]).toMatchObject({payerRegistrationId: firstId, beneficiaryRegistrationId: secondId});
        expect(restored.shares).toEqual(saved.shares);
        expect(sendEmail).not.toHaveBeenCalled();
        await eventPoolController.updateTakeovers(event, poolId, {payerId: firstId, beneficiaries: []},
            {profile: organizer} as Request['session'], true);

        await eventPoolController.recalculatePool(event, poolId, {sendEmails: false});
        expect(sendEmail).toHaveBeenCalledTimes(2);
        const payerMessage = sendEmail.mock.calls.find(call => call[0].address === participant.user!.email)![2];
        expect(payerMessage).toMatchObject({sections: [{title: 'What changed for you', items: [
                    expect.stringContaining('no longer covering'),
                ]}]});
        expect((await invoiceService.getPoolWithInvoices(poolId))!.calculationSnapshot!.takeovers).toEqual([]);
    }));

    /** Remove both historical coverage sources from an explicit legacy snapshot and stage a current pair.
     * Rollback must refuse before mutation; a new calculation may establish current evidence without speculative historical notices. */
    it('does not guess applied coverage from a legacy snapshot that has neither saved coverage source', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, firstId, secondId} = await createCalculationContext('Legacy missing evidence');
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        const saved = (await invoiceService.getPoolWithInvoices(poolId))!;
        const legacySnapshot = structuredClone(saved.calculationSnapshot)!;
        Reflect.deleteProperty(legacySnapshot, 'takeovers');
        Reflect.deleteProperty(legacySnapshot, 'explanation');
        await AppDataSource.getRepository(EventInvoicePool).update(poolId, {calculationSnapshot: legacySnapshot});
        sendEmail.mockClear();
        await eventPoolController.updateTakeovers(event, poolId, {payerId: firstId, beneficiaries: [secondId]},
            {profile: organizer} as Request['session'], true);
        expect((await invoiceService.getPoolWithInvoices(poolId))!.shares).toEqual(saved.shares);

        // Unknown historic coverage cannot be safely restored. Reject before any rollback write or notification.
        await expect(eventPoolController.rollbackPoolChanges(event, poolId)).rejects.toMatchObject({status: 409});
        const rejected = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(rejected.takeovers).toHaveLength(1);
        expect(rejected.shares).toEqual(saved.shares);
        expect(rejected.calculationSnapshot).toEqual(legacySnapshot);
        expect(sendEmail).not.toHaveBeenCalled();
        await eventPoolController.recalculatePool(event, poolId, {sendEmails: false});
        expect((await invoiceService.getPoolWithInvoices(poolId))!.calculationSnapshot!.takeovers)
            .toEqual([{payerRegistrationId: firstId, beneficiaryRegistrationId: secondId}]);
        expect(sendEmail).not.toHaveBeenCalled();
    }));
});

/** Persist one Profile/registration per supplied stay length and an actual nights-based pool with an accepted fixed cost.
 * Return real registration IDs in input order so independent numeric literals can address distinct saved calculation classes. */
async function createRosterCalculationContext(title: string, nights: number[]) {
    const eventId = await createIntegrationEvent(organizer.id, title, nights.length);
    await eventService.updateEventDates(eventId, '2027-06-01', '2027-06-05');
    const registrationIds: number[] = [];
    for (let index = 0; index < nights.length; index++) {
        const profile = index === 0 ? participant : await persistIntegrationProfile({name: `Roster participant ${index}`});
        await registerEventAttendance(eventId, profile, {
            arrivalDate: '2027-06-01', departureDate: `2027-06-0${1 + nights[index]}`,
        });
        registrationIds.push((await eventService.getRegistrationFor(profile.id, eventId))!.id);
    }
    const event = (await eventService.getEventById(eventId))!;
    const poolId = await eventPoolController.createInvoicePool(event, {
        name: title, distribution: 'NIGHTS', assignAll: true, subtractPersonalInvoices: true,
    });
    const context = {event, poolId, registrationIds};
    await prepareCalculationInvoice(context, 1000);
    return context;
}

/** Register signed correcting-credit lifetimes and mandatory notices independently of optional bulk/coverage notifications. */
describe('retained settled share responsibility', () => {

    /** Exempt or cover a genuinely settled payer, preview/apply its signed correcting credit and settle the resulting transfer.
     * Literal positive/refund paths check marker cleanup, retained-versus-removed zero rows and repeated no-op silence. */
    it.each([
        {change: 'exempt', refunded: false, sendEmails: false},
        {change: 'covered', refunded: false, sendEmails: false},
        {change: 'covered', refunded: true, sendEmails: false},
    ])('keeps correcting credit after $change and clears it once settled (original refund=$refunded, bulk emails=$sendEmails)', withIntegrationDatabaseFixture(async (scenario) => {
        const {event, poolId, firstId, secondId} = await createCalculationContext('Retained settled responsibility', scenario.refunded);
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        let pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        const first = pool.shares.find(share => share.registrationId === firstId)!;
        expect(first.shareAmount).toBe(scenario.refunded ? -50 : 50);
        await poolOperations.recordShareSettlement(poolId, first.id, true);
        sendEmail.mockClear();

        /** Stage an allocation change through existing commands while the previous transfer stays applied. */
        async function stageChange(): Promise<void> {
            if (scenario.change === 'exempt') {
                await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], [firstId]);
            } else {
                await eventPoolController.updateTakeovers(event, poolId, {payerId: secondId, beneficiaries: [firstId]},
                    {profile: organizer} as Request['session'], true);
            }
        }

        // Pending edits and rollback cannot publish a changed financial responsibility or send its notice.
        await stageChange();
        expect(sendEmail).not.toHaveBeenCalled();
        await eventPoolController.rollbackPoolChanges(event, poolId);
        expect(sendEmail).not.toHaveBeenCalled();
        const restored = (await invoiceService.getPoolWithInvoices(poolId))!.shares.find(share => share.registrationId === firstId)!;
        expect(restored.shareAmount).toBe(first.shareAmount);
        expect(Boolean(restored.isPaid)).toBe(true);
        await stageChange();

        const preview = await eventPoolController.previewPool(event, poolId);
        expect(preview.settledRegistrationIds).toContain(firstId);
        expect(preview.shares.find(share => share.registrationId === firstId)).toMatchObject({
            paymentCreditAmount: first.shareAmount, shareAmount: -first.shareAmount, isPaid: false,
        });
        await eventPoolController.recalculatePool(event, poolId, {expectedRevision: preview.revision, sendEmails: scenario.sendEmails});
        pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool.calculationSnapshot!.settledRegistrationIds).toContain(firstId);
        expect(invoiceSettledShareImpact(pool, firstId)).toEqual(scenario.change === 'exempt'
            ? {registrationId: firstId, reason: 'exempt'} : {registrationId: firstId, reason: 'covered', payerRegistrationId: secondId});
        const retained = pool.shares.find(share => share.registrationId === firstId)!;
        expect(retained).toMatchObject({baseShareAmount: 0, extraAmount: 0, invoiceCreditAmount: 0,
            paymentCreditAmount: first.shareAmount, shareAmount: -first.shareAmount});
        expect(Boolean(retained.isPaid)).toBe(false);

        // One explicit financial notice is mandatory even when bulk calculation mail is disabled.
        // Enabled bulk mail skips this recipient; coverage notices still reach all affected relationships.
        const explicit = sendEmail.mock.calls.filter(call => call[0].address === participant.user!.email
            && call[1] === 'Your payment responsibility changed');
        expect(explicit).toHaveLength(1);
        expect(explicit[0][2]).toMatchObject({heading: expect.stringContaining((-first.shareAmount).toFixed(2)),
            paragraphs: expect.arrayContaining([expect.stringContaining('Your payment responsibility changed')])});
        expect(JSON.stringify(explicit[0][2])).toContain(scenario.change === 'exempt' ? 'now exempt' : 'now covers');
        expect(sendEmail.mock.calls.filter(call => call[0].address === participant.user!.email
            && call[1] === 'Your invoice pool recalculated')).toHaveLength(0);

        // Recording the correcting transfer leaves its saved calculation intact until a recalculation applies it.
        await poolOperations.recordShareSettlement(poolId, retained.id, true);
        sendEmail.mockClear();
        pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool.calculationSnapshot!.settledRegistrationIds).toContain(firstId);
        const clearedPreview = await eventPoolController.previewPool(event, poolId);
        expect(clearedPreview.settledRegistrationIds).not.toContain(firstId);
        const previewShare = clearedPreview.shares.find(share => share.registrationId === firstId);
        if (scenario.change === 'exempt') {
            expect(previewShare).toMatchObject({paymentCreditAmount: 0, shareAmount: 0, isPaid: true, paidAt: null});
        } else {
            expect(previewShare).toBeUndefined();
        }

        // Apply the same projection: a covered orphan is removed; an actual exempt allocation stays ordinary.
        await eventPoolController.recalculatePool(event, poolId, {expectedRevision: clearedPreview.revision, sendEmails: false});
        pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        const zeroBalance = pool.shares.find(share => share.registrationId === firstId)!;
        if (scenario.change === 'exempt') {
            expect(zeroBalance).toMatchObject({paymentCreditAmount: 0, shareAmount: 0, paidAt: null});
            expect(Boolean(zeroBalance.isPaid)).toBe(true);
        } else {
            expect(zeroBalance).toBeUndefined();
        }
        expect(pool.calculationSnapshot!.settledRegistrationIds).not.toContain(firstId);
        expect(invoiceSettledShareImpact(pool, firstId)).toBeNull();

        // Both signed paths have now cancelled to the same absent covered row.
        // The non-refund covered case retains the repeated zero/no-op witnesses.
        if (scenario.refunded) {
            expect(sendEmail).not.toHaveBeenCalled();
            return;
        }

        // Repeated previews and no-op calculations must not resurrect old IDs, rows, or financial notices.
        const nextPreview = await eventPoolController.previewPool(event, poolId);
        expect(nextPreview.settledRegistrationIds).not.toContain(firstId);
        if (scenario.change === 'exempt') {
            expect(nextPreview.shares.find(share => share.registrationId === firstId)).toMatchObject({shareAmount: 0, isPaid: true});
        } else {
            expect(nextPreview.shares.find(share => share.registrationId === firstId)).toBeUndefined();
        }
        await eventPoolController.recalculatePool(event, poolId, {expectedRevision: nextPreview.revision, sendEmails: false});
        const finalPool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(finalPool.calculationSnapshot!.settledRegistrationIds).not.toContain(firstId);
        if (scenario.change === 'exempt') {
            const ordinaryZero = finalPool.shares.find(share => share.registrationId === firstId)!;
            expect(ordinaryZero).toMatchObject({paymentCreditAmount: 0, shareAmount: 0, paidAt: null});
            expect(Boolean(ordinaryZero.isPaid)).toBe(true);
        } else {
            expect(finalPool.shares.find(share => share.registrationId === firstId)).toBeUndefined();
        }
        expect(sendEmail).not.toHaveBeenCalled();
    }));

    /** Apply one paid-to-exempt responsibility change while requesting optional bulk mail too.
     * The affected payer receives exactly its mandatory financial notice, while only the other recipient gets ordinary calculation mail. */
    it('deduplicates the mandatory responsibility notice when bulk calculation mail is enabled', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, firstId} = await createCalculationContext('Bulk responsibility deduplication', false);
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        const original = (await invoiceService.getPoolWithInvoices(poolId))!.shares.find(share => share.registrationId === firstId)!;
        expect(original.shareAmount).toBe(50);
        await poolOperations.recordShareSettlement(poolId, original.id, true);
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], [firstId]);
        sendEmail.mockClear();

        // One actual recalculation changes responsibility and requests optional
        // bulk mail together. The complete signed-credit journeys remain above.
        await eventPoolController.recalculatePool(event, poolId, {sendEmails: true});
        const pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool.shares.find(share => share.registrationId === firstId))
            .toMatchObject({paymentCreditAmount: 50, shareAmount: -50});
        expect(sendEmail.mock.calls.filter(call => call[0].address === participant.user!.email
            && call[1] === 'Your payment responsibility changed')).toHaveLength(1);
        expect(sendEmail.mock.calls.filter(call => call[0].address === participant.user!.email
            && call[1] === 'Your invoice pool recalculated')).toHaveLength(0);
        expect(sendEmail.mock.calls.filter(call => call[0].address !== participant.user!.email
            && call[1] === 'Your invoice pool recalculated')).toHaveLength(1);
    }));

    /** Carry a recorded negative refund through coverage and payer reassignment, then repay its correcting balance.
     * Required financial history/notices persist only while credit remains active; later relationship changes cannot resurrect them. */
    it('notifies a refunded payer during active-credit reassignment and clears the marker after repayment', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, firstId, secondId, thirdId} = await createTakeoverContext('Retained refund reassignment');

        // Creation already selects dynamic assign-all membership and personal
        // invoice credit. Rewriting those defaults only materializes equivalent
        // factor-one rows before the signed settlement/reassignment being tested.
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        let pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect({isDefault: Boolean(pool.isDefault), assignAll: Boolean(pool.assignAll),
            subtractPersonalInvoices: Boolean(pool.subtractPersonalInvoices)})
            .toEqual({isDefault: false, assignAll: true, subtractPersonalInvoices: true});
        const original = pool.shares.find(share => share.registrationId === firstId)!;
        expect(original.shareAmount).toBeLessThan(0);
        await poolOperations.recordShareSettlement(poolId, original.id, true);
        await savePoolTakeovers(poolId, secondId, [firstId], true);
        await eventPoolController.recalculatePool(event, poolId, {sendEmails: false});
        pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        const correctingShare = pool.shares.find(share => share.registrationId === firstId)!;
        expect(correctingShare.paymentCreditAmount).toBe(original.shareAmount);
        expect(correctingShare.shareAmount).toBe(-original.shareAmount);
        sendEmail.mockClear();
        await eventPoolController.updateTakeovers(event, poolId, {payerId: thirdId, beneficiaries: [firstId]},
            {profile: organizer} as Request['session'], true);
        expect(sendEmail).not.toHaveBeenCalled();
        await eventPoolController.recalculatePool(event, poolId, {sendEmails: false});
        pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool.shares.find(share => share.registrationId === firstId)).toMatchObject({
            shareAmount: -original.shareAmount, paymentCreditAmount: original.shareAmount});
        expect(invoiceSettledShareImpact(pool, firstId)).toEqual({registrationId: firstId, reason: 'covered', payerRegistrationId: thirdId});
        expect(sendEmail.mock.calls.filter(call => call[0].address === participant.user!.email
            && call[1] === 'Your payment responsibility changed')).toHaveLength(1);

        // Complete the positive repayment of the earlier negative refund, then preview the exact cleanup.
        await poolOperations.recordShareSettlement(poolId, pool.shares.find(share => share.registrationId === firstId)!.id, true);
        sendEmail.mockClear();
        const preview = await eventPoolController.previewPool(event, poolId);
        expect(preview.settledRegistrationIds).not.toContain(firstId);
        expect(preview.shares.find(share => share.registrationId === firstId)).toBeUndefined();
        await eventPoolController.recalculatePool(event, poolId, {expectedRevision: preview.revision, sendEmails: false});
        pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool.shares.find(share => share.registrationId === firstId)).toBeUndefined();
        expect(pool.calculationSnapshot!.settledRegistrationIds).not.toContain(firstId);
        expect(invoiceSettledShareImpact(pool, firstId)).toBeNull();
        expect(sendEmail).not.toHaveBeenCalled();

        // Future coverage changes still send their normal relationship notices, without expired financial-history mail.
        await eventPoolController.updateTakeovers(event, poolId, {payerId: secondId, beneficiaries: [firstId]},
            {profile: organizer} as Request['session'], true);
        expect(sendEmail).not.toHaveBeenCalled();
        await eventPoolController.recalculatePool(event, poolId, {sendEmails: false});
        expect(sendEmail.mock.calls.filter(call => call[0].address === participant.user!.email
            && call[1] === 'Your payment responsibility changed')).toHaveLength(0);
        sendEmail.mockClear();
        await eventPoolController.recalculatePool(event, poolId, {sendEmails: false});
        pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool.shares.find(share => share.registrationId === firstId)).toBeUndefined();
        expect(pool.calculationSnapshot!.settledRegistrationIds).not.toContain(firstId);
        expect(sendEmail).not.toHaveBeenCalled();
    }));
});

/** Register persisted numeric classes, current-input revisions, signed settlement, read-only preview and deliberate rollback/recalculation. */
describe('invoice pool factors, rebates, and recalculation', () => {

    /** Persist a mixed-stay roster with weighted factors, exemption, signed adjustments and combined payers.
     * Independently derived upward-rounded literals check the real input mapping and committed money/snapshot, complementing pure calculator tests. */
    it('persists the mixed-stay roster calculation, covered shares and exemption with upward rounding', withIntegrationDatabaseFixture(async () => {

        // Numeric permutations run against the pure production calculator. This representative
        // keeps the real registration/assignment read mapping and saved money/snapshot boundary.
        const roundUpShares = true;
        const nights = [4, 4, 4, 4, 2, 4, 4, 3, 4];
        const {poolId, event, registrationIds: ids} = await createRosterCalculationContext('Nine distinct persisted calculation classes', nights);
        await poolOperations.saveInvoicePoolSettings(poolId, 'NIGHTS', undefined, false, roundUpShares);
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, true, [], [ids[2]], {[ids[0]]: 2, [ids[5]]: 0.75});
        for (const [index, amount, redistributed] of [[0, -5, true], [7, -5, true], [1, -5, true], [1, 10, true], [4, 20, false]] as const) {
            await poolOperations.savePoolSurcharge(poolId, ids[index], amount, 'Roster adjustment', redistributed);
        }
        await savePoolTakeovers(poolId, ids[0], [ids[7]], true);
        await savePoolTakeovers(poolId, ids[3], [ids[5], ids[6]], true);
        const expected = {base: 1005.03, net: 20.03, difference: 0.03, aBase: 345.47, a: -664.53,
            b: 345.48, j: 130.63, additional: 82.82, ordinary: 125.63};

        // Independently: 33 saved nights, four exempt, plus four for factor 2
        // and minus one for factor .75 give 32 weighted nights. 1005/32=31.40625;
        // round each participant up before A's 8+3 and B's 4+3+4 are combined.
        const preview = await eventPoolController.previewPool(event, poolId);
        expect(preview.totals).toMatchObject({
            distributableAmount: 1005, allocatedBaseAmount: expected.base,
            adjustmentAmount: 15, invoiceCreditAmount: 1000, expectedNetAmount: 20,
            roundingDifference: expected.difference, calculatedAmount: expected.net,
        });
        expect(preview.explanation).toMatchObject({
            assignedParticipants: 9, exemptParticipants: 1, attendanceUnits: 33,
            eligibleAttendanceUnits: 29, effectiveWeight: 32,
        });
        expect(preview.explanation.contributions.find(row => row.registrationId === ids[2]))
            .toMatchObject({isExempt: true, attendanceWeight: 4, effectiveWeight: 0, baseShareAmount: 0});
        await eventPoolController.closePool(event, poolId, {sendEmails: false, expectedRevision: preview.revision});
        const pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool.calculationSnapshot!.explanation).toEqual(preview.explanation);
        expect(pool.shares).toHaveLength(6);
        expect(new Set(pool.shares.map(share => share.registrationId))).toEqual(new Set([ids[0], ids[1], ids[2], ids[3], ids[4], ids[8]]));
        expect(pool.shares.find(share => share.registrationId === ids[0])).toMatchObject({
            baseShareAmount: expected.aBase, extraAmount: -10, invoiceCreditAmount: 1000, shareAmount: expected.a,
        });
        expect(pool.shares.find(share => share.registrationId === ids[3])!.shareAmount).toBe(expected.b);
        expect(pool.shares.find(share => share.registrationId === ids[1])!.shareAmount).toBe(expected.j);
        expect(pool.shares.find(share => share.registrationId === ids[4])!.shareAmount).toBe(expected.additional);
        expect(pool.shares.find(share => share.registrationId === ids[2])).toMatchObject({baseShareAmount: 0, shareAmount: 0});
        const ordinaryIds = [ids[8]];
        expect(pool.shares.filter(share => ordinaryIds.includes(share.registrationId)).every(share => share.baseShareAmount === expected.ordinary)).toBe(true);
        expect(pool.shares.reduce((sum, share) => sum + Math.round(share.shareAmount * 100), 0)).toBe(Math.round(expected.net * 100));
    }), 30_000);

    /** Reject invalid factor precision/range, calculate actual shares and distinguish blocked participant edits from organizer rebates.
     * Invoice reimbursement leaves calculation inputs unchanged, while a real adjustment/deletion invalidates later allocation. */
    it('validates factors and signed rebates and keeps participant changes closed after calculation', withIntegrationDatabaseFixture(async () => {
        const {poolId, event, firstId, secondId} = await createCalculationContext('Validated adjustments');
        for (const factor of [-1, NaN, Infinity, 1001, 1.00001]) {
            await expect(eventPoolController.updatePoolAssignments(event, poolId, {
                assignAll: true, participantFactors: {[firstId]: factor},
            })).rejects.toThrow();
        }
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], []);
        await eventPoolController.closePool(event, poolId);
        await expect(savePoolTakeovers(poolId, firstId, [secondId], false)).rejects.toThrow('only available while the pool is open');
        await expect(invoiceOperations.persistSubmittedInvoice(poolId, firstId, 10, 'Closed upload', null)).rejects.toThrow('closed');
        await eventPoolController.addPoolSurcharge(event, poolId, {
            registrationId: firstId, amount: -10, note: 'Organizer rebate', subtractFromPool: false,
        });
        const stale = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(stale.needsRecalculation).toBeTruthy();
        expect(stale.surcharges[0].amount).toBe('-10.00');

        // Reimbursing an approved invoice does not alter the saved calculation inputs.
        const revision = stale.calculationRevision;
        await invoiceOperations.closeSavedInvoice(poolId, stale.invoices[0].id);
        expect((await invoiceService.getPoolWithInvoices(poolId))!.calculationRevision).toBe(revision);
        await eventPoolController.recalculatePool(event, poolId);
        const pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool.shares.find((share) => share.registrationId === firstId)!.shareAmount).toBe(40);
        await poolOperations.deletePoolSurcharge(poolId, stale.surcharges[0].id);
        expect((await invoiceService.getPoolWithInvoices(poolId))!.needsRecalculation).toBeTruthy();
    }));

    /** Change attendance and add a real registrant after saving a nondefault participant factor and calculated pool.
     * Existing factor identity/value survives, new/default members receive factor one and the calculation becomes pending. */
    it('gives default factors to new participants without resetting existing factors on attendance updates', withIntegrationDatabaseFixture(async () => {
        const {poolId, event, firstId, secondId} = await createCalculationContext('Default factors');
        await poolOperations.saveInvoicePoolAssignments(poolId, true, true, false, [], [], {[firstId]: 1.5});
        await eventPoolController.closePool(event, poolId);

        // New registration and an existing member's attendance edit must not rebuild saved nondefault factors.
        const extra = await persistIntegrationProfile({name: 'Late factor participant'});
        await registerEventAttendance(event.id, extra, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await eventService.register(event.id, '2027-06-01', '2027-06-02', participant.id);
        const pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool.needsRecalculation).toBeTruthy();
        expect(pool.assignments.filter((assignment) => assignment.registrationId === firstId)).toHaveLength(1);
        expect(pool.assignments.find((assignment) => assignment.registrationId === firstId)!.factor).toBe(1.5);
        expect(pool.assignments.find((assignment) => assignment.registrationId === secondId)!.factor).toBe(1);
        expect(pool.assignments.find((assignment) => ![firstId, secondId].includes(assignment.registrationId))!.factor).toBe(1);
    }));

    /** Apply independent weighted costs, redistributed/additional adjustments and personal credit, then combine payer responsibility.
     * Literal saved amounts check each accounting class; toggling credit afterward changes only its actual credit contribution. */
    it('combines weighted base costs, redistributed adjustments, additional rebates, credits, and takeovers', withIntegrationDatabaseFixture(async () => {
        const context = await createCalculationContext('Weighted adjustments');
        const {firstId, secondId, poolId, event} = context;
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, true, [], [], {[firstId]: 1.5, [secondId]: 0.5});
        await poolOperations.savePoolSurcharge(poolId, firstId, 20, 'Private expense', true);
        await poolOperations.savePoolSurcharge(poolId, secondId, -10, 'Shared rebate', true);
        await poolOperations.savePoolSurcharge(poolId, firstId, 10, 'Extra service', false);
        await poolOperations.savePoolSurcharge(poolId, secondId, -5, 'Organizer rebate', false);

        // The first applied ledger keeps weighted base, redistributed amounts, extra charges and personal credit distinct.
        await eventPoolController.closePool(event, poolId);
        let pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool).toMatchObject({invoiceAmount: 100, payableAmount: 90, additionalAmount: 5, totalAmount: 105});
        expect(pool.shares.find((share) => share.registrationId === firstId)).toMatchObject({
            baseShareAmount: 67.5, extraAmount: 30, invoiceCreditAmount: 100, shareAmount: -2.5,
        });
        expect(pool.shares.find((share) => share.registrationId === secondId)).toMatchObject({
            baseShareAmount: 22.5, extraAmount: -15, invoiceCreditAmount: 0, shareAmount: 7.5,
        });
        expect(pool.shares.find((share) => share.registrationId === secondId)!.note).toContain('Rebate');


        // Staged coverage leaves those saved rows until a new calculation combines responsibility under one payer.
        await savePoolTakeovers(poolId, firstId, [secondId], true);
        pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool.needsRecalculation).toBeTruthy();
        expect(pool.shares).toHaveLength(2);
        await eventPoolController.recalculatePool(event, poolId);
        pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool.shares).toHaveLength(1);
        expect(pool.shares[0]).toMatchObject({registrationId: firstId, baseShareAmount: 90, extraAmount: 15, invoiceCreditAmount: 100, shareAmount: 5});
        expect(pool.needsRecalculation).toBeFalsy();

        // A saved credit toggle must change only the credit, including a combined payer share.
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], [], {[firstId]: 1.5, [secondId]: 0.5});
        await eventPoolController.recalculatePool(event, poolId, {sendEmails: false});
        pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool.shares).toHaveLength(1);
        expect(pool.shares[0]).toMatchObject({registrationId: firstId, baseShareAmount: 90, extraAmount: 15,
            invoiceCreditAmount: 0, shareAmount: 105});
    }));

    /** Calculate actual TIME_BASED/NIGHTS factor variants against independent rounded-cent expectations.
     * Reloaded share amounts and their summed cents protect persisted weighting/rounding rather than a copied calculator result. */
    it.each([
        ['TIME_BASED', 64.29, 35.72],
        ['NIGHTS', 60, 40],
    ] as const)('applies participant factors to %s weights with consistently rounded cents', withIntegrationDatabaseFixture(async (distribution, firstAmount, secondAmount) => {
        const {poolId, event, firstId, secondId} = await createCalculationContext(`${distribution} factors`);
        await poolOperations.saveInvoicePoolSettings(poolId, distribution);
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], [], {[firstId]: 1.5, [secondId]: 0.5});
        await eventPoolController.closePool(event, poolId);
        const pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool.shares.find((share) => share.registrationId === firstId)!.shareAmount).toBe(firstAmount);
        expect(pool.shares.find((share) => share.registrationId === secondId)!.shareAmount).toBe(secondAmount);
        expect(pool.shares.reduce((sum, share) => sum + Math.round(share.shareAmount * 100), 0)).toBe(Math.round((firstAmount + secondAmount) * 100));
    }));

    /** Stage invalid zero-weight inputs after closure while retaining payable saved shares and current settlement edits.
     * Failed recalculation preserves that ledger; corrected factors deliberately replace it with carried credit and current unpaid remainders. */
    it('preserves saved shares after edits, allows payments, and keeps the closed calculation on failure', withIntegrationDatabaseFixture(async () => {
        const {poolId, event, firstId, secondId} = await createCalculationContext('Closed editing');
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], []);
        await eventPoolController.closePool(event, poolId);
        let pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        const originalShares = pool.shares.map((share) => ({id: share.id, shareAmount: share.shareAmount}));
        const firstShareId = pool.shares.find((share) => share.registrationId === firstId)!.id;
        await poolOperations.recordShareSettlement(poolId, firstShareId, true);

        // Invalid current weights cannot erase the last calculated payable rows or prevent settlement marker changes.
        await eventPoolController.updatePoolAssignments(event, poolId, {
            assignAll: true, subtractPersonalInvoices: false, participantFactors: {[firstId]: 0, [secondId]: 0},
        });
        pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool.status).toBe('CLOSED');
        expect(pool.needsRecalculation).toBeTruthy();
        expect(pool.shares.map((share) => ({id: share.id, shareAmount: share.shareAmount}))).toEqual(originalShares);
        await poolOperations.recordShareSettlement(poolId, firstShareId, false);
        expect((await invoiceService.getPoolWithInvoices(poolId))!.shares.find((share) => share.id === firstShareId)!.isPaid).toBeFalsy();
        await poolOperations.recordShareSettlement(poolId, firstShareId, true);
        await expect(eventPoolController.recalculatePool(event, poolId)).rejects.toThrow('positive factor');
        expect((await invoiceService.getPoolWithInvoices(poolId))!.shares.some((share) => share.isPaid)).toBeTruthy();

        // Once current weights are valid, replacement carries the actual prior payment into a new unpaid remainder.
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], [], {[firstId]: 1.5, [secondId]: 0.5});
        await eventPoolController.recalculatePool(event, poolId);
        pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool.status).toBe('CLOSED');
        expect(pool.needsRecalculation).toBeFalsy();
        expect(pool.shares.every((share) => !share.isPaid)).toBeTruthy();
        expect(pool.shares.find((share) => share.registrationId === firstId)).toMatchObject({
            baseShareAmount: 75, paymentCreditAmount: 50, shareAmount: 25,
        });
        await eventService.updateRegistrationDates(event.id, firstId, '2027-06-01', '2027-06-02');
        expect((await invoiceService.getPoolWithInvoices(poolId))!.needsRecalculation).toBeTruthy();
    }));

    /** Save rounding=false and a later settings patch omitting that field, then reject the old reviewed revision.
     * Fresh preview/application must preserve the chosen setting and independent downward cent/rounding-difference literals. */
    it('persists a rounding change, invalidates an earlier preview, and preserves its value when omitted from later settings', withIntegrationDatabaseFixture(async () => {
        const {poolId, event, firstId, secondId} = await createCalculationContext('Pool rounding setting');
        await poolOperations.saveInvoicePoolSettings(poolId, 'TIME_BASED');
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], [], {[firstId]: 1.5, [secondId]: 0.5});
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        const before = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(before.roundUpShares).toBeTruthy();

        // Persist an explicit rounding choice, then omit it from an unrelated patch before challenging the old preview.
        const oldPreview = await eventPoolController.previewPool(event, poolId);
        await eventPoolController.updatePoolSettings(event, poolId, {distribution: 'TIME_BASED', roundUpShares: false});
        await eventPoolController.updatePoolSettings(event, poolId, {distribution: 'TIME_BASED', description: 'Rounding retained'});
        const stale = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(stale.roundUpShares).toBeFalsy();
        expect(stale.needsRecalculation).toBeTruthy();
        expect(stale.shares).toEqual(before.shares);
        await expect(eventPoolController.recalculatePool(event, poolId, {expectedRevision: oldPreview.revision, sendEmails: false})).rejects.toThrow(/changed|revision|out of date/i);

        // Independent rounded-cent literals check the newly reviewed projection before it becomes the saved snapshot.
        const preview = await eventPoolController.previewPool(event, poolId);
        expect(preview.roundUpShares).toBe(false);
        expect(preview.shares.find(share => share.registrationId === firstId)!.baseShareAmount).toBe(64.28);
        expect(preview.shares.find(share => share.registrationId === secondId)!.baseShareAmount).toBe(35.71);
        expect(preview.totals.roundingDifference).toBe(-0.01);
        await eventPoolController.recalculatePool(event, poolId, {expectedRevision: preview.revision, sendEmails: false});
        const recalculated = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(recalculated.roundUpShares).toBeFalsy();
        expect(recalculated.needsRecalculation).toBeFalsy();
        expect(recalculated.calculationSnapshot!.settings.roundUpShares).toBe(false);
    }));

    /** Record successive real payments across factor/adjustment changes and repeat calculations without adding credit twice.
     * Undo uses only the current saved share's settlement marker, retaining earlier carried transfers and the correct remaining total. */
    it('carries settled payments once across repeated recalculations and only undoes the current payment', withIntegrationDatabaseFixture(async () => {
        const {poolId, event, firstId, secondId} = await createCalculationContext('Cumulative payments', false);
        await eventPoolController.closePool(event, poolId);
        const initial = (await invoiceService.getPoolWithInvoices(poolId))!.shares.find((share) => share.registrationId === firstId)!;
        await poolOperations.recordShareSettlement(poolId, initial.id, true);
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], [], {[firstId]: 1.5, [secondId]: 0.5});

        // Read each committed calculation once; no mutation separates its amount
        // and paid-state assertions, so they share the same persisted snapshot.
        await eventPoolController.recalculatePool(event, poolId);
        const afterFirst = (await invoiceService.getPoolWithInvoices(poolId))!.shares.find((share) => share.registrationId === firstId)!;
        expect(afterFirst).toMatchObject({baseShareAmount: 75, paymentCreditAmount: 50, shareAmount: 25});
        expect(afterFirst.isPaid).toBeFalsy();
        await eventPoolController.recalculatePool(event, poolId);
        const afterRepeated = (await invoiceService.getPoolWithInvoices(poolId))!.shares.find((share) => share.registrationId === firstId)!;
        expect(afterRepeated).toMatchObject({paymentCreditAmount: 50, shareAmount: 25});

        await poolOperations.recordShareSettlement(poolId, afterRepeated.id, true);
        await poolOperations.savePoolSurcharge(poolId, firstId, 25, 'Extra travel', false);
        await eventPoolController.recalculatePool(event, poolId);
        const afterSurcharge = (await invoiceService.getPoolWithInvoices(poolId))!.shares.find((share) => share.registrationId === firstId)!;
        expect(afterSurcharge).toMatchObject({baseShareAmount: 75, extraAmount: 25, paymentCreditAmount: 75, shareAmount: 25});
        await poolOperations.recordShareSettlement(poolId, afterSurcharge.id, true);

        // The undo still loads the newly paid row, rather than reusing a
        // pre-payment object or an ID from an earlier calculation.
        const beforeUndo = (await invoiceService.getPoolWithInvoices(poolId))!.shares.find((share) => share.registrationId === firstId)!;
        await poolOperations.recordShareSettlement(poolId, beforeUndo.id, false);
        await eventPoolController.recalculatePool(event, poolId);
        const finalPool = (await invoiceService.getPoolWithInvoices(poolId))!;
        const afterUndo = finalPool.shares.find((share) => share.registrationId === firstId)!;
        expect(afterUndo).toMatchObject({paymentCreditAmount: 75, shareAmount: 25});
        expect(afterUndo.isPaid).toBeFalsy();
        expect(finalPool.outstandingAmount).toBe(50);
    }));

    /** Recalculate paid positive/refund cases with changed factors twice and require the new nonzero remainder to be unpaid.
     * Individual/list ORM projections and actual physical paid columns must agree on marker/timestamp clearing. */
    it.each([false, true])('persists a nonzero recalculated remainder as unpaid after signed settlement (invoice credit=%s)', withIntegrationDatabaseFixture(async (subtractPersonalInvoices) => {
        const {poolId, event, firstId, secondId} = await createCalculationContext('Persisted remainder state', subtractPersonalInvoices);
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        const initial = (await invoiceService.getPoolWithInvoices(poolId))!.shares.find((share) => share.registrationId === firstId)!;
        await poolOperations.recordShareSettlement(poolId, initial.id, true);
        expect((await invoiceService.getShareWithRegistration(poolId, initial.id))!.isPaid).toBeTruthy();
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, subtractPersonalInvoices, [], [], {
            [firstId]: subtractPersonalInvoices ? 0.5 : 1.5,
            [secondId]: subtractPersonalInvoices ? 1.5 : 0.5,
        });

        // Repeat the same projection and inspect both ORM reads and physical marker bytes after each commit.
        for (let calculation = 0; calculation < 2; calculation++) {
            await eventPoolController.recalculatePool(event, poolId, {sendEmails: false});
            const share = (await invoiceService.getPoolWithInvoices(poolId))!.shares.find((row) => row.registrationId === firstId)!;
            expect(share).toMatchObject({
                paymentCreditAmount: subtractPersonalInvoices ? -50 : 50,
                shareAmount: subtractPersonalInvoices ? -25 : 25,
                paidAt: null,
            });
            expect(Boolean(share.isPaid)).toBe(false);
            const [persisted] = await AppDataSource.query('SELECT is_paid AS isPaid, paid_at AS paidAt FROM event_invoice_shares WHERE id = ?', [share.id]);
            expect(Number(persisted.isPaid)).toBe(0);
            expect(persisted.paidAt).toBeNull();
            const listed = (await invoiceService.listPools(event.id)).find((pool) => pool.id === poolId)!;
            expect(Boolean(listed.shares.find((row) => row.id === share.id)!.isPaid)).toBe(false);
        }
    }));

    /** Compare individual and Event-list DBAL graph loading with an explicit real joined ORM read after calculation/payment/pending edits.
     * Normalize only row encounter order; calculation evidence, dependent identities and hydrated registration relationships must match. */
    it('loads complete calculation and payment relations consistently for individual pools and event lists', withIntegrationDatabaseFixture(async () => {
        const {poolId, event, firstId, secondId} = await createCalculationContext('Pool relation loading');
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], [], {[firstId]: 1.5, [secondId]: 0.5});
        await poolOperations.savePoolSurcharge(poolId, firstId, 10, 'Supplement', false);
        await poolOperations.savePoolSurcharge(poolId, secondId, -5, 'Rebate', true);
        await savePoolTakeovers(poolId, firstId, [secondId], true);
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        const beforePayment = (await invoiceService.getPoolWithInvoices(poolId))!;
        await poolOperations.recordShareSettlement(poolId, beforePayment.shares[0].id, true);
        await poolOperations.savePoolSurcharge(poolId, secondId, 1, 'Pending input', false);

        // Independent load strategies must hydrate the same complete current inputs and frozen paid ledger.
        const loaded = (await invoiceService.getPoolWithInvoices(poolId))!;
        const listed = (await invoiceService.listPools(event.id)).find((pool) => pool.id === poolId)!;
        const joined = (await AppDataSource.getRepository(EventInvoicePool).findOne({
            where: {id: poolId}, relationLoadStrategy: 'join',
            relations: {
                event: true, assignments: {registration: true}, invoices: {registration: true, recordedByProfile: true}, shares: {registration: true},
                surcharges: {registration: true}, takeovers: {payerRegistration: true, beneficiaryRegistration: true},
            },
        }))!;

        /** Project the same financial fields and stable dependent-row order from each independently loaded graph. */
        const normalize = (pool: EventInvoicePool) => ({
            eventId: pool.eventId, calculationRevision: pool.calculationRevision,
            needsRecalculation: pool.needsRecalculation, calculationSnapshot: pool.calculationSnapshot,
            outstandingAmount: pool.outstandingAmount, creditAmount: pool.creditAmount,
            assignments: [...pool.assignments].sort((left, right) => left.id - right.id),
            invoices: [...pool.invoices].sort((left, right) => left.id - right.id),
            shares: [...pool.shares].sort((left, right) => left.id - right.id),
            surcharges: [...pool.surcharges].sort((left, right) => left.id - right.id),
            takeovers: [...pool.takeovers].sort((left, right) => left.id - right.id),
        });
        expect(normalize(loaded)).toEqual(normalize(joined));
        expect(normalize(listed)).toEqual(normalize(joined));
        expect(loaded.event.id).toBe(event.id);
        expect(loaded.needsRecalculation).toBeTruthy();
        expect(loaded.shares[0].isPaid).toBeTruthy();
        expect(loaded.assignments.map((row) => row.registration.id).sort()).toEqual([firstId, secondId].sort());
        expect(loaded.takeovers[0].payerRegistration.id).toBe(firstId);
        expect(loaded.takeovers[0].beneficiaryRegistration.id).toBe(secondId);
    }));

    /** Keep creation's personal-credit default, record real negative payouts and change factors across repeated calculations.
     * Independent signed literals distinguish another refund from money the participant must repay. */
    it('carries signed payouts and distinguishes a further refund from an amount to pay back', withIntegrationDatabaseFixture(async () => {
        const {poolId, event, firstId, secondId} = await createCalculationContext('Signed payout history');

        /** Reload this participant's current share after each actual calculation or settlement, avoiding an obsolete row identity. */
        const firstShare = async () => (await invoiceService.getPoolWithInvoices(poolId))!.shares.find((share) => share.registrationId === firstId)!;

        // This case intentionally keeps creation's omitted credit=true default.
        // Its later factor changes are the financial transitions under test.
        await eventPoolController.closePool(event, poolId);
        expect(await firstShare()).toMatchObject({invoiceCreditAmount: 100, shareAmount: -50});
        await poolOperations.recordShareSettlement(poolId, (await firstShare()).id, true);
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, true, [], [], {[firstId]: 0.5, [secondId]: 1.5});
        await eventPoolController.recalculatePool(event, poolId);
        expect(await firstShare()).toMatchObject({baseShareAmount: 25, invoiceCreditAmount: 100, paymentCreditAmount: -50, shareAmount: -25});
        await eventPoolController.recalculatePool(event, poolId);
        expect(await firstShare()).toMatchObject({paymentCreditAmount: -50, shareAmount: -25});

        await poolOperations.recordShareSettlement(poolId, (await firstShare()).id, true);
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, true, [], [], {[firstId]: 1.5, [secondId]: 0.5});
        await eventPoolController.recalculatePool(event, poolId);
        expect(await firstShare()).toMatchObject({baseShareAmount: 75, invoiceCreditAmount: 100, paymentCreditAmount: -75, shareAmount: 50});
    }));

    /** Remove a genuinely paid participant from current explicit allocation and calculate the remaining member's responsibility.
     * The removed payer retains only its own correcting credit/refund, unchanged by another identical calculation. */
    it('retains the actual payer\'s payment when removed from allocation', withIntegrationDatabaseFixture(async () => {
        const {poolId, event, firstId, secondId} = await createCalculationContext('Paid allocation removal');
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], []);
        await eventPoolController.closePool(event, poolId);
        let pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        await poolOperations.recordShareSettlement(poolId, pool.shares.find((share) => share.registrationId === firstId)!.id, true);

        // Clearing the payer's current allocation cannot transfer its recorded payment to the remaining member.
        await poolOperations.saveInvoicePoolAssignments(poolId, false, false, false, [secondId], []);
        await eventPoolController.recalculatePool(event, poolId);
        pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool.shares.find((share) => share.registrationId === firstId)).toMatchObject({
            baseShareAmount: 0, extraAmount: 0, invoiceCreditAmount: 0, paymentCreditAmount: 50, shareAmount: -50,
        });
        expect(pool.shares.find((share) => share.registrationId === secondId)).toMatchObject({
            paymentCreditAmount: 0, shareAmount: 100,
        });
        await eventPoolController.recalculatePool(event, poolId);
        expect((await invoiceService.getPoolWithInvoices(poolId))!.shares.find((share) => share.registrationId === firstId))
            .toMatchObject({paymentCreditAmount: 50, shareAmount: -50});
    }));

    /** Settle the only allocated participant, then deliberately clear every current assignment.
     * Preview/application must retain a credit-only refund and aggregate credit even though no ordinary allocation remains. */
    it('keeps a credit-only refund when every participant is removed from a fully settled allocation', withIntegrationDatabaseFixture(async () => {
        const {poolId, event} = await createInvoiceContext('Empty settled allocation');
        const registrationId = (await eventService.getRegistrationFor(participant.id, event.id))!.id;
        await poolOperations.savePoolSurcharge(poolId, registrationId, 10, 'Additional travel', false);
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        const calculated = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(calculated.shares[0].shareAmount).toBe(10);
        await poolOperations.recordShareSettlement(poolId, calculated.shares[0].id, true);
        await poolOperations.saveInvoicePoolAssignments(poolId, false, false, false, [], []);

        // An empty allocation still needs the actual recorded transfer's correcting refund row.
        const preview = await eventPoolController.previewPool(event, poolId);
        expect(preview.shares).toHaveLength(1);
        expect(preview.shares[0]).toMatchObject({registrationId, baseShareAmount: 0, paymentCreditAmount: 10, shareAmount: -10});
        await eventPoolController.recalculatePool(event, poolId, {expectedRevision: preview.revision, sendEmails: false});
        const refunded = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(refunded.assignments).toHaveLength(0);
        expect(refunded.shares).toHaveLength(1);
        expect(refunded.shares[0]).toMatchObject({registrationId, paymentCreditAmount: 10, shareAmount: -10});
        expect(refunded.creditAmount).toBe(10);
    }));

    /** Omit factors from a later assignment save and add a redistributed adjustment exceeding counted invoices.
     * Saved factors remain authoritative and independently expected negative distributable/share values must not be clamped away. */
    it('retains factors during assignment updates and recalculates signed shared totals without clamping', withIntegrationDatabaseFixture(async () => {
        const {poolId, event, firstId, secondId} = await createCalculationContext('Signed shared total');
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], [], {[firstId]: 1.5, [secondId]: 0.5});
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], []);

        // Redistributing more than counted cost deliberately makes the shared distributable amount negative.
        await eventPoolController.addPoolSurcharge(event, poolId, {registrationId: firstId, amount: 120, note: 'Expense assigned directly', subtractFromPool: true});
        await eventPoolController.closePool(event, poolId);
        const pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool.payableAmount).toBe(-20);
        expect(pool.shares.find((share) => share.registrationId === firstId)!.shareAmount).toBe(105);
        expect(pool.shares.find((share) => share.registrationId === secondId)!.shareAmount).toBe(-5);
        expect(pool.assignments.find((assignment) => assignment.registrationId === firstId)!.factor).toBe(1.5);
    }));

    /** Approve a previously pending real invoice after a pool calculation and inspect its pending marker plus unchanged applied share.
     * Only deliberate recalculation may include that newly counted cost in saved remaining amounts. */
    it('requires recalculation when an invoice is approved after the pool has closed', withIntegrationDatabaseFixture(async () => {
        const context = await createCalculationContext('Late invoice review');
        const {poolId, event, firstId} = context;
        const pendingId = await submitInvoice(context, createInvoiceSubmissionCase({amount: 20}));
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], []);
        await eventPoolController.closePool(event, poolId);

        // Count a real pending invoice only after the first ledger has frozen its earlier cost inputs.
        await invoiceOperations.acceptSavedInvoice(poolId, pendingId);
        const stale = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(stale.needsRecalculation).toBeTruthy();
        expect(stale.shares.find((share) => share.registrationId === firstId)!.shareAmount).toBe(50);
        await eventPoolController.recalculatePool(event, poolId);
        expect((await invoiceService.getPoolWithInvoices(poolId))!.shares.find((share) => share.registrationId === firstId)!.shareAmount).toBe(60);
    }));

    /** Change actual settings after calculation and call the commit operation with its earlier revision.
     * Reject before replacing saved share identities, retaining the true pending-input invalidation. */
    it('rejects stale calculation revisions without replacing shares or losing invalidation', withIntegrationDatabaseFixture(async () => {
        const {poolId, event} = await createCalculationContext('Concurrent edit');
        await eventPoolController.closePool(event, poolId);
        const snapshot = (await invoiceService.getPoolWithInvoices(poolId))!;
        await poolOperations.saveInvoicePoolSettings(poolId, 'NIGHTS');

        // An old revision may not publish even an empty replacement after actual current inputs have changed.
        await expect(poolOperations.commitPoolCalculation(poolId, [], [], true, snapshot.calculationRevision)).rejects.toThrow('inputs changed');
        const pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool.needsRecalculation).toBeTruthy();
        expect(pool.shares.map((share) => share.id)).toEqual(snapshot.shares.map((share) => share.id));
    }));

    /** Preview changed factors/rebate after a recorded payment and compare the entire saved financial boundary before/after the read.
     * Applying that reviewed revision must persist the exact projected accounting components without optional mail. */
    it('previews without changing shares or payments and commits the same projected remaining amounts', withIntegrationDatabaseFixture(async () => {
        const {poolId, event, firstId, secondId} = await createCalculationContext('Read-only preview');
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], []);
        await eventPoolController.closePool(event, poolId);
        const initial = (await invoiceService.getPoolWithInvoices(poolId))!;
        await poolOperations.recordShareSettlement(poolId, initial.shares.find((share) => share.registrationId === firstId)!.id, true);
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], [], {[firstId]: 1.5, [secondId]: 0.5});
        await poolOperations.savePoolSurcharge(poolId, firstId, -20, 'Shared rebate', true);
        const before = (await invoiceService.getPoolWithInvoices(poolId))!;
        sendEmail.mockClear();

        // Preview is read-only even when settlement credit and pending current inputs differ from saved shares.
        const preview = await eventPoolController.previewPool(event, poolId);
        const afterPreview = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(preview.revision).toBe(before.calculationRevision);
        expect(preview.shares.find((share) => share.registrationId === firstId)).toMatchObject({
            baseShareAmount: 90, extraAmount: -20, paymentCreditAmount: 50, shareAmount: 20,
        });
        expect(afterPreview.shares).toEqual(before.shares);
        expect(afterPreview.calculationRevision).toBe(before.calculationRevision);
        expect(afterPreview.closedAt).toEqual(before.closedAt);
        expect(afterPreview.outstandingAmount).toBe(before.outstandingAmount);
        expect(afterPreview.needsRecalculation).toBe(before.needsRecalculation);
        expect(sendEmail).not.toHaveBeenCalled();

        // Deliberate application uses that exact reviewed revision and persists each projected financial component.
        await eventPoolController.recalculatePool(event, poolId, {expectedRevision: preview.revision, sendEmails: false});
        const committed = (await invoiceService.getPoolWithInvoices(poolId))!;
        for (const projected of preview.shares) {
            expect(committed.shares.find((share) => share.registrationId === projected.registrationId)).toMatchObject({
                baseShareAmount: projected.baseShareAmount,
                extraAmount: projected.extraAmount,
                invoiceCreditAmount: projected.invoiceCreditAmount,
                paymentCreditAmount: projected.paymentCreditAmount,
                shareAmount: projected.shareAmount,
            });
        }
        expect(sendEmail).not.toHaveBeenCalled();
    }));

    /** Record settlement after preview and reject calculation/notification attempts carrying its old revision.
     * Current saved IDs, paid marker and calculation validity remain intact, with no obsolete mail request. */
    it('rejects a preview revision after a payment changes, preserving the newly recorded settlement', withIntegrationDatabaseFixture(async () => {
        const {poolId, event, firstId} = await createCalculationContext('Payment after preview');
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], []);
        await eventPoolController.closePool(event, poolId);
        const preview = await eventPoolController.previewPool(event, poolId);
        const pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        const first = pool.shares.find((share) => share.registrationId === firstId)!;

        // Settlement advances current-value comparison even though it does not invalidate the saved allocation.
        await poolOperations.recordShareSettlement(poolId, first.id, true);
        await expect(eventPoolController.recalculatePool(event, poolId, {expectedRevision: preview.revision}))
            .rejects.toThrow(/changed|preview|revision/i);
        const after = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(after.shares.map((share) => share.id)).toEqual(pool.shares.map((share) => share.id));
        expect(after.shares.find((share) => share.id === first.id)!.isPaid).toBeTruthy();
        expect(after.needsRecalculation).toBeFalsy();
        sendEmail.mockClear();
        await expect(eventPoolController.notifyPoolShares(event, poolId, {expectedRevision: preview.revision}))
            .rejects.toThrow(/changed|revision/i);
        expect(sendEmail).not.toHaveBeenCalled();
    }));

    /** Change every pool-local settings/allocation/adjustment family after calculation and record a current payment.
     * Reviewed rollback restores the applied inputs while retaining saved shares, current settlement and numeric explanation silently. */
    it('restores the last calculated pool settings and allocations without replacing shares or current payments', withIntegrationDatabaseFixture(async () => {
        const {poolId, event, firstId, secondId} = await createCalculationContext('Rollback local changes');
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], [], {[firstId]: 1.5, [secondId]: 0.5});
        await poolOperations.savePoolSurcharge(poolId, firstId, 10, 'Original surcharge', true);
        await savePoolTakeovers(poolId, firstId, [secondId], true);
        await eventPoolController.closePool(event, poolId);
        const calculated = (await invoiceService.getPoolWithInvoices(poolId))!;

        // Change only pool-owned input families before recording a current payment on the still-applied ledger.
        await poolOperations.saveInvoicePoolSettings(poolId, 'NIGHTS', 'Changed description', false, false);
        await poolOperations.saveInvoicePoolAssignments(poolId, true, false, true, [firstId], [firstId], {[firstId]: 2});
        await poolOperations.deletePoolSurcharge(poolId, calculated.surcharges[0].id);
        await poolOperations.savePoolSurcharge(poolId, firstId, -5, 'Uncalculated rebate', false);
        await poolOperations.recordShareSettlement(poolId, calculated.shares[0].id, true);
        const before = (await invoiceService.getPoolWithInvoices(poolId))!;
        sendEmail.mockClear();

        // Restore reviewed pool-local values without replacing paid rows or sending calculation notices.
        await eventPoolController.rollbackPoolChanges(event, poolId, {expectedRevision: before.calculationRevision});
        const restored = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(restored).toMatchObject({
            status: 'CLOSED', distributionMethod: 'EQUAL', description: 'Participant costs',
        });
        expect(restored.assignAll).toBeTruthy();
        expect(restored.isDefault).toBeFalsy();
        expect(restored.subtractPersonalInvoices).toBeFalsy();
        expect(restored.sendCalculationEmails).toBeTruthy();
        expect(restored.roundUpShares).toBeTruthy();
        expect(restored.needsRecalculation).toBeFalsy();
        expect(restored.assignments).toHaveLength(2);
        expect(restored.assignments.find((row) => row.registrationId === firstId)!.factor).toBe(1.5);
        expect(restored.assignments.find((row) => row.registrationId === secondId)!.factor).toBe(0.5);
        expect(restored.assignments.every((row) => !row.isExempt)).toBeTruthy();
        expect(restored.surcharges).toHaveLength(1);
        expect(restored.surcharges[0]).toMatchObject({registrationId: firstId, amount: '10.00', note: 'Original surcharge'});
        expect(restored.surcharges[0].subtractFromPool).toBeTruthy();
        expect(restored.takeovers).toHaveLength(1);
        expect(restored.takeovers[0]).toMatchObject({payerRegistrationId: firstId, beneficiaryRegistrationId: secondId});
        expect(restored.shares).toEqual(before.shares);
        expect(restored.calculationSnapshot!.explanation).toEqual(calculated.calculationSnapshot!.explanation);
        expect(sendEmail).not.toHaveBeenCalled();
    }));

    /** Change local inputs plus external attendance and counted invoices, then roll back only the pool-owned inputs.
     * External truth and frozen shares/explanation survive, so the restored calculation correctly remains pending. */
    it('keeps external attendance and approved invoices when rolling back pool edits and remains stale', withIntegrationDatabaseFixture(async () => {
        const context = await createCalculationContext('Rollback with external changes');
        const {poolId, event, firstId} = context;
        const pendingId = await submitInvoice(context, createInvoiceSubmissionCase({amount: 20}));
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], []);
        await eventPoolController.closePool(event, poolId);
        await poolOperations.saveInvoicePoolSettings(poolId, 'NIGHTS');
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], [], {[firstId]: 2});
        await eventService.updateRegistrationDates(event.id, firstId, '2027-06-01', '2027-06-02');
        await invoiceOperations.acceptSavedInvoice(poolId, pendingId);
        const before = (await invoiceService.getPoolWithInvoices(poolId))!;

        await eventPoolController.rollbackPoolChanges(event, poolId);
        const restored = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(restored.distributionMethod).toBe('EQUAL');
        expect(restored.assignments.find((row) => row.registrationId === firstId)!.factor).toBe(1);
        expect(restored.assignments.find((row) => row.registrationId === firstId)!.registration.departureDate).toBe('2027-06-02');
        expect(restored.invoices.find((row) => row.id === pendingId)!.status).toBe('APPROVED');
        expect(restored.invoiceAmount).toBe(120);
        expect(restored.needsRecalculation).toBeTruthy();
        expect(restored.calculationSnapshot!.explanation).toEqual(before.calculationSnapshot!.explanation);
        expect(restored.shares).toEqual(before.shares);
    }));

    /** Toggle saved calculation-mail preference and exercise opposite per-operation overrides.
     * Delivery requests follow each deliberate override without rewriting the persisted preference for later calculations. */
    it('honors the saved calculation-email preference and an explicit override for one calculation', withIntegrationDatabaseFixture(async () => {
        const {poolId, event} = await createCalculationContext('Optional calculation emails');
        expect((await invoiceService.getPoolWithInvoices(poolId))!.sendCalculationEmails).toBeTruthy();
        await eventPoolController.updatePoolSettings(event, poolId, {distribution: 'EQUAL', sendCalculationEmails: false});
        sendEmail.mockClear();
        await eventPoolController.closePool(event, poolId);
        expect(sendEmail).not.toHaveBeenCalled();

        await eventPoolController.recalculatePool(event, poolId, {sendEmails: true});
        expect(sendEmail).toHaveBeenCalledTimes(2);
        expect((await invoiceService.getPoolWithInvoices(poolId))!.sendCalculationEmails).toBeFalsy();

        await eventPoolController.updatePoolSettings(event, poolId, {distribution: 'EQUAL', sendCalculationEmails: true});
        sendEmail.mockClear();
        await eventPoolController.recalculatePool(event, poolId, {sendEmails: false});
        expect(sendEmail).not.toHaveBeenCalled();
        expect((await invoiceService.getPoolWithInvoices(poolId))!.sendCalculationEmails).toBeTruthy();
    }));

    /** Notify a stale-but-applied paid ledger, then recalculate and notify its new remaining balance.
     * Messages must describe their actual saved state; notification alone cannot replace shares, revisions or settlement. */
    it('resends saved settled and remaining balances without recalculating or undoing payment records', withIntegrationDatabaseFixture(async () => {
        const {poolId, event, firstId, secondId} = await createCalculationContext('Manual settlement emails');
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], []);
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        const initial = (await invoiceService.getPoolWithInvoices(poolId))!;
        await poolOperations.recordShareSettlement(poolId, initial.shares.find((share) => share.registrationId === firstId)!.id, true);
        await poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], [], {[firstId]: 1.5, [secondId]: 0.5});
        const before = (await invoiceService.getPoolWithInvoices(poolId))!;
        sendEmail.mockClear();

        expect(await eventPoolController.notifyPoolShares(event, poolId, {expectedRevision: before.calculationRevision}))
            .toEqual({count: 2});
        const settledEmail = sendEmail.mock.calls.find((call) => call[0].address === participant.user!.email)![2];
        expect(settledEmail).toMatchObject({
            heading: 'Your calculated balance: 50.00 · Paid',
            details: expect.arrayContaining([{label: 'Your payment status', value: 'Paid'}, {label: 'Your base share', value: '50.00'}]),
            paragraphs: expect.arrayContaining([expect.stringContaining('saved settlement')]),
        });
        expect(settledEmail).not.toMatchObject({details: expect.arrayContaining([expect.objectContaining({label: 'Unsettled balance'})])});
        const afterNotification = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(afterNotification.shares).toEqual(before.shares);
        expect(afterNotification.calculationRevision).toBe(before.calculationRevision);
        expect(afterNotification.needsRecalculation).toBeTruthy();

        await eventPoolController.recalculatePool(event, poolId, {sendEmails: false});
        sendEmail.mockClear();
        await eventPoolController.notifyPoolShares(event, poolId);
        const remainingEmail = sendEmail.mock.calls.find((call) => call[0].address === participant.user!.email)![2];
        expect(remainingEmail).toMatchObject({
            heading: 'Your calculated balance: 25.00 · Payment due',
            details: expect.arrayContaining([{label: 'Your base share', value: '75.00'}, {label: 'Your previous payments or refunds', value: '50.00'}]),
        });
    }));

    /** Hold a real factor writer after its pool lock and observe the attendance writer attempting that same lock before release.
     * Both current values must survive serialization and deliberately recalculate together; cleanup drains actual transactions. */
    it(concurrentAttendanceCase, withIntegrationDatabaseFixture(async () => {
        if (!concurrentAttendanceContext) throw new Error('Concurrent attendance predecessor was not prepared');
        const {poolId, event, firstId} = concurrentAttendanceContext;
        const matchesPoolLock: TestSqlQueryMatcher = (query, parameters) => query.includes('FROM `event_invoice_pools`')
            && query.includes('FOR UPDATE') && parameters?.includes(poolId) === true;
        const held = pauseAfterQuery(matchesPoolLock);
        const factorEdit = poolOperations.saveInvoicePoolAssignments(poolId, false, true, false, [], [], {[firstId]: 1.5});
        let attendanceEdit: ReturnType<typeof eventService.updateRegistrationDates> | undefined;
        let attempted: ReturnType<typeof observeQuery> | undefined;
        try {

            // Retain the factor writer's real pool lock, then witness the attendance writer attempting that same lock.
            await requireQueryAttempt(held.reached, factorEdit);
            attempted = observeQuery(matchesPoolLock);
            attendanceEdit = eventService.updateRegistrationDates(event.id, firstId, '2027-06-01', '2027-06-02');
            await requireQueryAttempt(attempted.reached, attendanceEdit);
            held.release();
            await Promise.all([factorEdit, attendanceEdit]);
        } finally {

            // Release paused SQL and await both actual transactions before restoring observers or shared-schema teardown.
            held.release();
            await Promise.allSettled([factorEdit, ...(attendanceEdit ? [attendanceEdit] : [])]);
            attempted?.stop();
            held.stop();
        }
        const pool = (await invoiceService.getPoolWithInvoices(poolId))!;
        expect(pool.needsRecalculation).toBeTruthy();
        const assignment = pool.assignments.find((row) => row.registrationId === firstId)!;
        expect(assignment.factor).toBe(1.5);
        expect(assignment.registration.departureDate).toBe('2027-06-02');
        await eventPoolController.recalculatePool(event, poolId);
        expect((await invoiceService.getPoolWithInvoices(poolId))!.needsRecalculation).toBeFalsy();
    }));

});
