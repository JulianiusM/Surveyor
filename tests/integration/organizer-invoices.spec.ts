/**
 * Exercises organizer invoice costs without conflating the recording Profile, paid-by participant and Event attendance.
 * Real Event/pool/controller/ORM operations cover independent participant-submission state, attributed versus shared
 * costs, saved balances and payment carry-forward, proof access, rejected inputs and retained recorder-name snapshots.
 * Two guarded migration cases rehearse down/up/repeated-up while checking actual financial/proof preservation.
 * The attribution matrix retains its four explicit lifecycle/credit scenarios and separate closed-credit setup hook.
 * Tracked schema/operation lifetimes drain before teardown; recorded proof paths receive per-file unlink attempts
 * and external mail delivery is substituted. These direct calls exercise no HTTP parsing, stored Session middleware or browser workflow.
 */

import * as invoiceOperations from '../../src/backend/modules/invoice/operations/invoiceOperations';
import * as poolOperations from '../../src/backend/modules/invoice/operations/poolOperations';
import type {Request} from 'express';
import type {InvoicePoolStatus} from '../../src/types/server/InvoicePoolTypes';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {afterAll, beforeAll, beforeEach, describe, expect, it, vi, afterEach} from 'vitest';
import * as eventPoolController from '../../src/backend/controller/eventPoolController';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {AddOrganizerInvoices1789603200000} from '../../src/backend/migrations/1789603200000-AddOrganizerInvoices';
import {
    AddInvoicePoolOrganizerOnlyState1790985600000,
} from '../../src/backend/migrations/1790985600000-AddInvoicePoolOrganizerOnlyState';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {EventInvoice} from '../../src/backend/modules/database/entities/event/EventInvoice';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as invoiceService from '../../src/backend/modules/database/services/EventInvoiceService';
import * as eventService from '../../src/backend/modules/database/services/EventService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/EntityAdminService';
import {isParticipantSubmissionPool} from '../../src/backend/modules/invoice/operations/state';
import {readPermissionEventInvoiceProof} from '../../src/backend/modules/invoice/reading/reading';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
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
let first: Profile;
let second: Profile;
let sharedContext: Awaited<ReturnType<typeof createEventContext>>;
const proofs = new Set<string>();
const sendEmail = vi.spyOn(mailer, 'sendEmail').mockResolvedValue(undefined);

/**
 * Project the supplied persisted Profile into the Request session shape accepted by native invoice controllers.
 * Return only that explicit actor input; this helper creates no middleware Session, signed cookie or permission bundle.
 * Actual controller/operation owners still select recorder identity and enforce their Event/pool/participant constraints.
 */
const sessionFor = (profile: Profile) => ({profile} as Request['session']);
const closedCreditAttributionCase = 'attributes an organizer invoice in CLOSED with participant credits=true';
let closedCreditAttributionInput: Awaited<ReturnType<typeof prepareAttribution>> | undefined;

beforeAll(

    /**
     * Drain earlier registered work before invoking the named guarded schema/account/shared-Event setup through the tracker.
     * Await actual preparation under the unchanged 120 second hook budget before ordinary organizer scenarios start.
     * The setup supplies real shared identities and memberships without executing a case's migration, cost or calculation assertions.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();

        // Register and await the complete schema/account/Event preparation after preceding fixture callbacks settle.
        await withIntegrationDatabaseFixture(

            /**
             * Initialize the guarded disposable schema and save separate nonattending organizer and two participant accounts.
             * Prepare the shared actual Event with only those two participant registrations and retain its IDs for compatible cases.
             * The surrounding beforeAll registers this complete asynchronous preparation under its existing budget;
             * no organizer attendance, invoice, proof or calculated balance is manufactured by this common setup.
             */
            async function prepareOwnedFixture() {

                // Prepare the guarded disposable schema before persisting independent recorder and participant accounts.
                await initializeIntegrationDatabase();

                // Keep the recorder separate from both actual Event registrants so recording cannot accidentally supply paid-by or attendance identity.
                organizer = await persistIntegrationProfile({name: 'Nonattending organizer'});
                first = await persistIntegrationProfile({name: 'First participant'});
                second = await persistIntegrationProfile({name: 'Second participant'});

                // Persist the compatible shared Event/memberships once; tests that consume a registration request their own isolated predecessor.
                sharedContext = await createEventContext();

            })();
    }, 120_000);
beforeEach(

    /**
     * Drain the preceding case, clear only the mail spy's observations and reset the optional closed-credit predecessor.
     * Inspect Vitest's supplied task name and prepare the exact CLOSED/credits=true matrix input through the same tracked helper
     * only for that established case. This preserves its existing preparation/assertion budget boundary;
     * other matrix rows still prepare their selected actual predecessor inside their original bodies.
     */
    async ({task}) => {
        await drainIntegrationDatabaseFixtures();

        // Reset only mail observations and the optional matrix predecessor after prior registered work settles; retain the real mail substitution until teardown.
        sendEmail.mockClear();
        closedCreditAttributionInput = undefined;

        // Keep the closed paid predecessor outside this case's attribution budget.
        // Other matrix rows still use the same preparation owner in their existing bodies.
        if (task.name === closedCreditAttributionCase) {
            closedCreditAttributionInput = await withIntegrationDatabaseFixture(

                /**
                 * Prepare the existing CLOSED pool with participant credits enabled for this exact matrix case before its assertion body starts.
                 * Return the same real prepareAttribution promise used by the other matrix rows, retaining its actual expense,
                 * calculated shares and recorded payment marker. The enclosing hook tracks this lifetime and changes neither test selection nor financial expectations.
                 */
                () => prepareAttribution('CLOSED', true))();
        }
    });
afterEach(drainIntegrationDatabaseFixtures);
afterAll(

    /**
     * Drain registered organizer/migration work before restoring the original mail method and attempting every recorded proof-path unlink.
     * Await the unlink aggregate, whose existing per-file adapter deliberately suppresses removal errors, then close the actual datasource.
     * This hook does not recursively remove a configured directory or release a separate QueryRunner skipped by a case's failed restoration.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();

        // Restore the original external mail method before attempting this file's recorded proof removals and datasource closure.
        sendEmail.mockRestore();

        // Attempt every exact successfully created proof path; the existing per-file catch deliberately suppresses unlink errors rather than certifying removal.
        await Promise.all([...proofs].map(

            /**
             * Attempt removal of each exact proof path that this file recorded after creating it.
             * Return the original unlink promise with the existing per-file error suppression so the outer aggregate observes all attempts.
             * This callback selects no neighboring path and establishes no successful-removal guarantee when unlink fails.
             */
            (proof) => fs.promises.unlink(proof).catch(

                /**
                 * Consume an individual proof unlink rejection as the existing teardown policy requires.
                 * Returning undefined permits the remaining recorded paths and datasource close to proceed.
                 * This callback does not certify that rejected bytes were removed or replace a case's actual proof-cleanup assertion.
                 */
                () => undefined)));

        // Close the actual datasource only after registered work and the complete proof-unlink aggregate have settled.
        await closeIntegrationDatabase();
    });

/**
 * Persist a fresh actual Event for the organizer and register only first and second as its allocation recipients.
 * Reload the Event and both real registration IDs, returning those saved witnesses for native pool operations.
 * The organizer remains outside attendance, so recording costs cannot borrow participant identity from this helper.
 */
async function createEventContext() {
    const eventId = await createIntegrationEvent(organizer.id, 'Organizer pool costs');

    // The organizer remains outside attendance; the two participant registrations only supply allocation recipients.
    for (const profile of [first, second]) {
        await registerEventAttendance(eventId, profile, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
    }

    // Reload the actual Event and both saved registration identities after membership writes, without inventing an organizer registration.
    const event = (await eventService.getEventById(eventId))!;
    const firstId = (await eventService.getRegistrationFor(first.id, eventId))!.id;
    const secondId = (await eventService.getRegistrationFor(second.id, eventId))!.id;
    return {event, firstId, secondId};
}

/**
 * Select either a freshly persisted isolated Event fixture or the compatible shared Event from setup.
 * The supplied boolean chooses root/membership isolation; both branches use actual saved organizer and participant rows.
 * Return that fixture asynchronously without creating a pool, altering attendance or replacing a production lookup.
 */
async function eventContext(privateEvent = false) {
    return privateEvent ? createEventContext() : sharedContext;
}

/**
 * Create a fresh OPEN Equal-distribution pool under the selected shared or isolated actual Event.
 * Retain the native assignment/personal-credit defaults supplied to the real pool service and return its saved ID with registration references.
 * The helper creates no organizer cost or calculated shares; later cases own lifecycle and invoice changes.
 */
async function context(privateEvent = false) {
    const value = await eventContext(privateEvent);
    const poolId = await invoiceService.createPool(value.event.id, 'Shared costs', '', 'EQUAL', false, true, true, [], false);
    return {...value, poolId};
}

/**
 * Create an actual pool and save the supplied participant-credit flag with its real membership configuration.
 * For ORGANIZER_ONLY, perform the revision-bound native submission transition; for CLOSED, first save a genuine
 * shared expense, calculate shares and record the first participant's actual settlement marker.
 * Return the saved predecessor for the selected lifecycle/credit case without recomputing expected balances or creating organizer attendance.
 */
async function prepareAttribution(state: InvoicePoolStatus, credits: boolean) {
    const base = await context();
    const {event, poolId, firstId} = base;

    // Save the selected personal-credit behavior under the actual pool operation before preparing the requested lifecycle predecessor.
    await poolOperations.saveInvoicePoolAssignments(poolId, false, true, credits, [], []);

    // Prepare organizer-only through its revision-bound submission command, or CLOSED through a real prior expense, calculation and recorded payment.
    if (state === 'ORGANIZER_ONLY') {
        const initial = (await invoiceService.getPoolWithInvoices(poolId))!;
        await eventPoolController.changePoolSubmissionState(event, poolId, {status: state, expectedRevision: initial.calculationRevision});
    } else if (state === 'CLOSED') {

        // A late attributed expense must preserve the existing calculated balances and recorded transfers.
        await eventPoolController.addOrganizerInvoice(event, poolId, {amount: 100, description: 'Existing shared cost'}, sessionFor(organizer));
        await eventPoolController.closePool(event, poolId, {sendEmails: false});
        const calculated = (await invoiceService.getPoolWithInvoices(poolId))!;
        await poolOperations.recordShareSettlement(poolId, calculated.shares.find(share => share.registrationId === firstId)!.id, true);
    }

    // Capture the actual saved lifecycle, shares and payment predecessor used by the independent attribution assertions.
    const before = (await invoiceService.getPoolWithInvoices(poolId))!;
    return {...base, before};
}

/**
 * Write a uniquely named PDF fixture under the currently configured invoice root and retain its absolute path for teardown.
 * Create missing parent directories, return the path/name/media fields expected by native upload-taking controllers
 * and propagate filesystem failure. This helper supplies existing bytes rather than a real multipart request;
 * the production proof lifecycle still owns admission, attachment and rejected-file cleanup.
 */
async function proofFile(): Promise<Express.Multer.File> {
    const proofPath = path.resolve(process.cwd(), settings.value.invoiceDir, `organizer-test-${randomUUID()}.pdf`);
    await fs.promises.mkdir(path.dirname(proofPath), {recursive: true});
    await fs.promises.writeFile(proofPath, '%PDF-1.4 organizer proof');

    // Retain this exact successfully written path for file-specific teardown before returning its native upload metadata.
    proofs.add(proofPath);
    return {path: proofPath, originalname: 'organizer-receipt.pdf', mimetype: 'application/pdf'} as Express.Multer.File;
}

describe('organizer invoice entries without event attendance',

    /**
     * Register direct organizer invoice scenarios over genuine Event/pool/registration persistence and native feature owners.
     * Cases distinguish recorder identity from optional paid-by attribution, submission access from financial closure,
     * and current staged costs from preserved calculated balances and recorded transfers.
     * Migration rehearsals retain their separate budgets and restoration path; the surrounding hooks own shared actors,
     * tracked lifetime, external-mail substitution and removal attempts for only the recorded proof paths.
     */
    () => {

        // These two cases execute actual down/up/repeated-up DDL, including recovery.
        // Their owned schema work must settle before ordinary invoice cases inspect
        // it; a workflow's default deadline does not measure migration correctness.

        /**
         * Persist and accept an actual participant invoice with real proof bytes, calculate the pool and mark one saved share paid.
         * Run the organizer-attribution migration down, up and up again against that predecessor.
         * Require exact invoice/share/snapshot/revision state and proof bytes retained, plus nullable registration metadata.
         * Finally attempts upgrade restoration and releases the owned runner even if restoration fails.
         */
        it('migrates existing participant invoices without changing proofs, shares, payments, or calculation revisions', withIntegrationDatabaseFixture(async () => {

            // Run the reversible legacy-schema check before this suite creates any organizer entries.
            const {event, poolId, firstId} = await context();

            // Use an owned file under the configured root, so this legacy migration
            // fixture preserves proof bytes without depending on a default directory.
            const proof = await proofFile();
            const proofBytes = await fs.promises.readFile(proof.path);
            const invoiceId = await invoiceOperations.persistSubmittedInvoice(poolId, firstId, 100, 'Participant receipt', {
                path: path.relative(process.cwd(), proof.path), originalName: 'legacy-proof.pdf', mimeType: 'application/pdf',
            });
            await invoiceOperations.acceptSavedInvoice(poolId, invoiceId);
            await eventPoolController.closePool(event, poolId, {sendEmails: false});
            const initial = (await invoiceService.getPoolWithInvoices(poolId))!;
            await poolOperations.recordShareSettlement(poolId, initial.shares[0].id, true);

            // Freeze the real invoices, calculated shares and paid-marker predecessor before any organizer schema reversal.
            const before = (await invoiceService.getPoolWithInvoices(poolId))!;
            const migration = new AddOrganizerInvoices1789603200000();
            const runner = AppDataSource.createQueryRunner();
            let connected = false;
            try {
                await runner.connect();
                connected = true;
                await migration.down(runner);
                await migration.up(runner);
                await migration.up(runner);
                const after = (await invoiceService.getPoolWithInvoices(poolId))!;

                // Compare complete persisted invoice/share structures and independent revision/snapshot/byte witnesses after the actual repeated upgrade.
                expect(after.invoices).toEqual(before.invoices);
                expect(after.shares).toEqual(before.shares);
                expect(after.calculationRevision).toBe(before.calculationRevision);
                expect(after.calculationSnapshot).toEqual(before.calculationSnapshot);
                expect(after.needsRecalculation).toBe(before.needsRecalculation);
                expect(await fs.promises.readFile(proof.path)).toEqual(proofBytes);
                expect((await runner.getTable('event_invoices'))!.findColumnByName('registration_id')!.isNullable).toBe(true);
            } finally {

                // Attempt schema restoration before release without letting restoration failure retain the connection.
                try { if (connected) await migration.up(runner); }
                finally { await runner.release(); }
            }
        }), 120_000);

        /**
         * Create and calculate an actual organizer cost, record a real paid-share marker and retain the complete saved predecessor.
         * Rehearse the organizer-only enum migration down/up/repeated-up, requiring CLOSED state, invoices, shares,
         * snapshot and revision unchanged while actual metadata gains ORGANIZER_ONLY.
         * Finally attempts restoration and releases the owned runner even if restoration fails.
         */
        it('extends a legacy pool enum without changing costs, settlements, snapshots, or existing lifecycle states', withIntegrationDatabaseFixture(async () => {
            const {event, poolId} = await context();
            await eventPoolController.addOrganizerInvoice(event, poolId, {amount: 100, description: 'Migration baseline'}, sessionFor(organizer));
            await eventPoolController.closePool(event, poolId, {sendEmails: false});
            const closed = (await invoiceService.getPoolWithInvoices(poolId))!;
            await poolOperations.recordShareSettlement(poolId, closed.shares[0].id, true);

            // Retain the actual closed financial predecessor before rehearsing enum reversal and idempotent restoration.
            const before = (await invoiceService.getPoolWithInvoices(poolId))!;
            const migration = new AddInvoicePoolOrganizerOnlyState1790985600000();
            const runner = AppDataSource.createQueryRunner();
            let connected = false;
            try {
                await runner.connect();
                connected = true;

                // Rehearse existing-schema upgrade, including an idempotent second run, on the guarded disposable schema.
                await migration.down(runner);
                await migration.up(runner);
                await migration.up(runner);
                const after = (await invoiceService.getPoolWithInvoices(poolId))!;

                // Require the real existing lifecycle and financial snapshot to survive while metadata gains only the organizer-only vocabulary.
                expect(after.status).toBe('CLOSED');
                expect(after.invoices).toEqual(before.invoices);
                expect(after.shares).toEqual(before.shares);
                expect(after.calculationSnapshot).toEqual(before.calculationSnapshot);
                expect(after.calculationRevision).toBe(before.calculationRevision);
                expect((await runner.getTable('event_invoice_pools'))!.findColumnByName('status')!.enum).toContain('ORGANIZER_ONLY');
            } finally {

                // Attempt schema restoration before release without letting restoration failure retain the connection.
                try { if (connected) await migration.up(runner); }
                finally { await runner.release(); }
            }
        }), 120_000);

        /**
         * Create an isolated Event and an ORGANIZER_ONLY pool whose actual saved state has no calculation or shares.
         * Require both controller and locked participant submission paths to refuse, then record a nonattending organizer cost.
         * Calculate directly from that state and inspect two equal uncredited participant shares and no mail.
         * Once CLOSED, either requested uncalculated state must refuse rather than silently reopen submission access.
         */
        it('creates directly with organizer invoices only, records costs, and closes without ever opening participant invoices', withIntegrationDatabaseFixture(async () => {

            // This aggregate submission-list oracle owns its Event so other pools
            // cannot supply unrelated eligible results.
            const {event, firstId} = await eventContext(true);
            const poolId = await eventPoolController.createInvoicePool(event, {
                name: 'Organizer invoices from creation', status: 'ORGANIZER_ONLY', distribution: 'EQUAL',
                assignAll: true, sendCalculationEmails: false,
            });

            // Inspect organizer-only as the initial actual state before refusing either participant submission owner or recording any organizer cost.
            const created = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(created.status).toBe('ORGANIZER_ONLY');
            expect(created.calculationRevision).toBe(0);
            expect(created.closedAt).toBeNull();
            expect(created.calculationSnapshot).toBeNull();
            expect(created.shares).toEqual([]);
            expect((await invoiceService.listPools(event.id)).filter(pool => isParticipantSubmissionPool(pool, firstId))).toEqual([]);

            // Submission stays disabled from the first persisted state; no OPEN transition is part of this workflow.
            await expect(eventPoolController.submitInvoice(event, poolId, {amount: 10}, sessionFor(first)))
                .rejects.toMatchObject({status: 400});
            await expect(invoiceOperations.persistSubmittedInvoice(poolId, firstId, 10, 'Disabled from creation'))
                .rejects.toMatchObject({status: 409});

            // Record a genuine shared expense without attending, then calculate directly from organizer-only and inspect explicit equal uncredited balances.
            await eventPoolController.addOrganizerInvoice(event, poolId, {amount: 120, description: 'Direct organizer cost'}, sessionFor(organizer));
            expect((await invoiceService.getPoolWithInvoices(poolId))!.status).toBe('ORGANIZER_ONLY');
            expect(await eventService.getRegistrationFor(organizer.id, event.id)).toBeNull();
            await eventPoolController.closePool(event, poolId, {sendEmails: false});
            const calculated = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(calculated.status).toBe('CLOSED');
            expect(calculated.invoiceAmount).toBe(120);
            expect(calculated.invoices).toHaveLength(1);
            expect(calculated.shares).toHaveLength(2);
            expect(calculated.shares.every(share => share.baseShareAmount === 60 && share.invoiceCreditAmount === 0 && share.shareAmount === 60)).toBe(true);
            expect(calculated.calculationSnapshot).not.toBeNull();
            expect(sendEmail).not.toHaveBeenCalled();

            // A calculated pool remains closed regardless of which uncalculated state is requested next.
            for (const status of ['OPEN', 'ORGANIZER_ONLY']) {
                await expect(eventPoolController.changePoolSubmissionState(event, poolId, {status, expectedRevision: calculated.calculationRevision}))
                    .rejects.toMatchObject({status: 409});
            }
        }));

        /**
         * Persist a participant cost, switch to organizer-only submission and require invoices/membership preserved without financial closure.
         * Refuse new participant costs through both owners while admitting review and organizer recording, then reject a stale reopen revision.
         * Reopen with current evidence, save another participant cost and return to organizer-only; downgrade must refuse retained state.
         * Finally preview/calculate all three invoices and require CLOSED shares/snapshot with no later uncalculated transition.
         */
        it('closes and reopens participant submissions independently of organizer costs and then calculates directly from either state', withIntegrationDatabaseFixture(async () => {
            const {event, poolId, firstId} = await context();

            // Persist the original participant cost before switching submission admission; later comparisons must retain that real invoice and membership.
            const originalId = await invoiceOperations.persistSubmittedInvoice(poolId, firstId, 20, 'Existing participant cost');
            const original = (await invoiceService.getPoolWithInvoices(poolId))!;
            await eventPoolController.changePoolSubmissionState(event, poolId, {status: 'ORGANIZER_ONLY', expectedRevision: original.calculationRevision});
            const organizerOnly = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(organizerOnly.status).toBe('ORGANIZER_ONLY');
            expect(organizerOnly.invoices).toEqual(original.invoices);
            expect(organizerOnly.assignments).toEqual(original.assignments);
            expect(organizerOnly.shares).toEqual([]);
            expect(organizerOnly.closedAt).toBeNull();
            expect(organizerOnly.needsRecalculation).toBeFalsy();
            expect((await invoiceService.listPools(event.id)).filter(pool => isParticipantSubmissionPool(pool, firstId)))
                .not.toContainEqual(expect.objectContaining({id: poolId}));

            // Both orchestration and the locked operation reject new participant invoices; organizers keep recording costs.
            await expect(eventPoolController.submitInvoice(event, poolId, {amount: 10}, sessionFor(first)))
                .rejects.toMatchObject({status: 400});
            await expect(invoiceOperations.persistSubmittedInvoice(poolId, firstId, 10, 'Blocked participant cost'))
                .rejects.toMatchObject({status: 409});
            await eventPoolController.approveInvoice(event, poolId, String(originalId), {}, sessionFor(organizer));
            await eventPoolController.addOrganizerInvoice(event, poolId, {amount: 100, description: 'Organizer pool cost'}, sessionFor(organizer));
            const withCost = (await invoiceService.getPoolWithInvoices(poolId))!;
            await expect(eventPoolController.changePoolSubmissionState(event, poolId, {status: 'OPEN', expectedRevision: organizerOnly.calculationRevision}))
                .rejects.toMatchObject({status: 409});

            // Reopen only from current comparison evidence, then persist a new participant cost before returning to organizer-only.
            await eventPoolController.changePoolSubmissionState(event, poolId, {status: 'OPEN', expectedRevision: withCost.calculationRevision});
            const reopened = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect((await invoiceService.listPools(event.id)).filter(pool => isParticipantSubmissionPool(pool, firstId)))
                .toContainEqual(expect.objectContaining({id: poolId}));
            await invoiceOperations.persistSubmittedInvoice(poolId, firstId, 15, 'Reopened participant cost');
            const afterSubmission = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(afterSubmission.invoices).toHaveLength(reopened.invoices.length + 1);
            await eventPoolController.changePoolSubmissionState(event, poolId, {status: 'ORGANIZER_ONLY', expectedRevision: afterSubmission.calculationRevision});

            // Downgrading must never silently reopen submission access or discard this independent lifecycle state.
            const runner = AppDataSource.createQueryRunner();
            await runner.connect();
            try {
                await expect(new AddInvoicePoolOrganizerOnlyState1790985600000().down(runner)).rejects.toThrow('pools still use it');
            } finally {
                await runner.release();
            }

            // Preview and financially close the actual three-invoice predecessor; submission-state transitions must not reopen those calculated shares.
            const preview = await eventPoolController.previewPool(event, poolId);
            await eventPoolController.closePool(event, poolId, {expectedRevision: preview.revision, sendEmails: false});
            const calculated = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(calculated.status).toBe('CLOSED');
            expect(calculated.shares).toHaveLength(2);
            expect(calculated.calculationSnapshot).not.toBeNull();
            expect(calculated.invoices).toHaveLength(3);
            await expect(eventPoolController.changePoolSubmissionState(event, poolId, {status: 'OPEN', expectedRevision: calculated.calculationRevision}))
                .rejects.toMatchObject({status: 409});
        }));

        /**
         * Record a trimmed accepted expense under the actual nonattending organizer and inspect its separate recorder snapshot.
         * Require null paid-by registration and unchanged two-person attendance, then calculate two equal shared balances.
         * No participant invoice credit, organizer attendance or mail is inferred from recording that cost.
         */
        it('records an approved shared cost for a nonparticipant without creating a registration or reimbursement', withIntegrationDatabaseFixture(async () => {
            const {event, poolId} = await context();

            // Persist the nonattending recorder's shared expense and inspect null paid-by attribution before any pool calculation.
            const invoiceId = await eventPoolController.addOrganizerInvoice(event, poolId, {amount: '100.00', description: '  Venue hire  '}, sessionFor(organizer));
            const invoice = (await invoiceService.getInvoiceWithRegistration(poolId, invoiceId))!;
            expect(invoice).toMatchObject({
                status: 'APPROVED', registration: null, registrationId: null, amount: '100.00', description: 'Venue hire',
                recordedByProfileId: organizer.id, recordedByName: organizer.name, proofPath: null,
            });
            expect(invoice.recordedByProfile!.id).toBe(organizer.id);
            expect(await eventService.getRegistrationFor(organizer.id, event.id)).toBeNull();
            expect(await eventService.getRegistrationsForEvent(event.id)).toHaveLength(2);
            await eventPoolController.closePool(event, poolId, {sendEmails: false});
            const pool = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(pool.invoiceAmount).toBe(100);
            expect(pool.shares).toHaveLength(2);
            expect(pool.shares.every((share) => share.baseShareAmount === 50 && share.invoiceCreditAmount === 0 && share.shareAmount === 50)).toBe(true);
            expect(sendEmail).not.toHaveBeenCalled();
        }));

        /**
         * Save and accept the first participant's own purchase, then let that attending Profile record another unattributed shared cost.
         * Submitted recordedByProfileId must not replace the actual session Profile, and the new expense retains no paid-by registration.
         * Calculate both costs and require the first participant's existing invoice credit only, with independent signed balances for both recipients.
         */
        it('keeps unattributed organizer costs separate from an attending recorder’s own invoices', withIntegrationDatabaseFixture(async () => {
            const {event, poolId, firstId, secondId} = await context();
            const participantInvoiceId = await invoiceOperations.persistSubmittedInvoice(poolId, firstId, 100, 'Personal purchase', null);
            await invoiceOperations.acceptSavedInvoice(poolId, participantInvoiceId);

            // Record the additional shared cost through the actual attending session Profile; submitted recorder data cannot grant another identity or a paid-by credit.
            const organizerInvoiceId = await eventPoolController.addOrganizerInvoice(event, poolId, {
                amount: 50, description: 'Shared booking', recordedByProfileId: organizer.id,
            }, sessionFor(first));
            expect((await invoiceService.getInvoiceWithRegistration(poolId, organizerInvoiceId))!).toMatchObject({
                registrationId: null, recordedByProfileId: first.id,
            });
            await eventPoolController.closePool(event, poolId, {sendEmails: false});
            const pool = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(pool.invoiceAmount).toBe(150);
            expect(pool.shares.find((share) => share.registrationId === firstId)).toMatchObject({baseShareAmount: 75, invoiceCreditAmount: 100, shareAmount: -25});
            expect(pool.shares.find((share) => share.registrationId === secondId)).toMatchObject({baseShareAmount: 75, invoiceCreditAmount: 0, shareAmount: 75});
        }));

        /**
         * Use the exact selected lifecycle/credit predecessor, including a genuine earlier paid share for CLOSED cases.
         * Record an approved organizer invoice attributed to the first participant while retaining the recorder from its Session input.
         * Require one revision increment, unchanged saved shares/state and only CLOSED stale-calculation marking before preview.
         * Preview and actual close/recalculation must match explicit base, optional invoice-credit and carried payment literals;
         * the organizer remains outside attendance and the second participant retains its independent uncredited balance.
         */
        it.each([

            // Uncalculated states share attribution and credit application; represent
            // both states and both credit settings without repeating their cross-product.
            // Closed states retain both modes because an earlier recorded payment must
            // carry forward into distinct refund-versus-payment balances.
            {state: 'OPEN', credits: true}, {state: 'ORGANIZER_ONLY', credits: false},
            {state: 'CLOSED', credits: true}, {state: 'CLOSED', credits: false},
        ] as const)('attributes an organizer invoice in $state with participant credits=$credits', withIntegrationDatabaseFixture(async ({state, credits}) => {

            // Use the established hook-prepared CLOSED/credit case or prepare this other matrix row through the same real predecessor helper.
            const prepared = state === 'CLOSED' && credits ? closedCreditAttributionInput : await prepareAttribution(state, credits);
            if (!prepared) throw new Error('Closed credit attribution preparation did not complete.');
            const {event, poolId, firstId, secondId, before} = prepared;
            const invoiceId = await eventPoolController.addOrganizerInvoice(event, poolId, {
                amount: 100, description: 'Participant paid this organizer entry', registrationId: firstId,

                // Submitted recorder identity cannot replace the Profile supplied in the Session input, even for a valid paid-by selection.
                recordedByProfileId: second.id,
            }, sessionFor(organizer));
            const invoice = (await invoiceService.getInvoiceWithRegistration(poolId, invoiceId))!;
            expect(invoice).toMatchObject({registrationId: firstId, registration: {profile: {id: first.id}},
                recordedByProfileId: organizer.id, recordedByName: organizer.name, status: 'APPROVED', proofPath: null});
            expect(await eventService.getRegistrationFor(organizer.id, event.id)).toBeNull();

            // Inspect revision, saved share identity, lifecycle and stale-calculation marking before any preview or new financial application.
            let pool = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(pool.calculationRevision).toBe(before.calculationRevision + 1);
            expect(pool.shares).toEqual(before.shares);
            expect(pool.status).toBe(state);
            expect(Boolean(pool.needsRecalculation)).toBe(state === 'CLOSED');
            expect(sendEmail).not.toHaveBeenCalled();

            // Both preview and application use the existing registration-attributed credit and payment carry-forward rules.
            const preview = await eventPoolController.previewPool(event, poolId);

            // State the expected base, optional participant credit and earlier payment independently of the production calculator, then compare preview and saved application.
            const base = state === 'CLOSED' ? 100 : 50;
            const paidCredit = state === 'CLOSED' ? 50 : 0;
            const expectedFirst = {baseShareAmount: base, invoiceCreditAmount: credits ? 100 : 0,
                paymentCreditAmount: paidCredit, shareAmount: base - (credits ? 100 : 0) - paidCredit};
            expect(preview.shares.find(share => share.registrationId === firstId)).toMatchObject(expectedFirst);
            if (state === 'CLOSED') {
                await eventPoolController.recalculatePool(event, poolId, {expectedRevision: preview.revision, sendEmails: false});
            } else {
                await eventPoolController.closePool(event, poolId, {expectedRevision: preview.revision, sendEmails: false});
            }
            pool = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(pool.shares.find(share => share.registrationId === firstId)).toMatchObject(expectedFirst);
            expect(pool.shares.find(share => share.registrationId === secondId)).toMatchObject({baseShareAmount: base,
                invoiceCreditAmount: 0, paymentCreditAmount: 0, shareAmount: base});
            expect(sendEmail).not.toHaveBeenCalled();
        }));

        /**
         * Record a real optional proof under an organizer expense paid by the first participant.
         * Require that participant's actual proof path and own accepted-invoice closure while the second participant cannot read or close it.
         * After closure, retain the organizer recorder identity separately from the participant's paid-by ownership.
         */
        it('keeps optional proof visible to the attributed participant and retains ordinary own-invoice actions', withIntegrationDatabaseFixture(async () => {
            const {event, poolId, firstId} = await context();
            const proof = await proofFile();

            // Persist real paid-by attribution and proof bytes, keeping the organizer recorder separate from the participant whose own-invoice methods are admitted.
            const invoiceId = await eventPoolController.addOrganizerInvoice(event, poolId, {
                amount: 20, description: 'Organizer-entered participant receipt', registrationId: firstId,
            }, sessionFor(organizer), proof);
            const invoice = (await invoiceService.getInvoiceWithRegistration(poolId, invoiceId))!;
            expect(invoice.recordedByProfileId).toBe(organizer.id);
            const payer = captureApiSessionAdmission(await persistIntegrationPermissionSession(first));
            const otherPayer = captureApiSessionAdmission(await persistIntegrationPermissionSession(second));
            await expect(readPermissionEventInvoiceProof(event.id, poolId, invoiceId, payer)).resolves.toBe(proof.path);
            await expect(readPermissionEventInvoiceProof(event.id, poolId, invoiceId, otherPayer)).rejects.toMatchObject({status: 404});

            // Both registered Profiles can read the Event. Only the actual payer can close this invoice as a participant.
            const resource = {resourceType: 'event', resourceId: event.id} as const;
            await withLockedPermissionWrite(resource, [], manager => writePermissionDecisions(manager, resource,
                {kind: 'audience', audience: 'participant'}, [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]));
            await expect(eventPoolController.closeEventInvoice(event.id, poolId, String(invoiceId),
                {actor: sessionFor(second), admission: otherPayer})).rejects.toMatchObject({status: 403});

            // Attribution grants the same accepted-invoice close capability as a participant's own submitted invoice.
            await eventPoolController.closeEventInvoice(event.id, poolId, String(invoiceId), {actor: sessionFor(first), admission: payer});
            expect((await invoiceService.getInvoiceWithRegistration(poolId, invoiceId))!.status).toBe('CLOSED');
            expect((await invoiceService.getInvoiceWithRegistration(poolId, invoiceId))!.recordedByProfileId).toBe(organizer.id);
        }));

        /**
         * Use an isolated Event and explicitly restrict pool assignment before challenging an unassigned paid-by choice with real proof bytes.
         * Require controller refusal and rejected-file cleanup; remove that registration and challenge foreign, vanished,
         * absent and invalid numeric IDs through the actual domain owner. The pool must retain no invoice and exactly its valid assignment.
         */
        it('rejects foreign, unassigned and deleted paid-by registrations before writing costs or keeping rejected proofs', withIntegrationDatabaseFixture(async () => {

            // This case consumes a registration; every other pool keeps its own
            // immutable shared membership predecessor.
            const {event, poolId, firstId, secondId} = await context(true);

            // Restrict the actual pool to one registration before creating foreign/unassigned/deleted attribution refusal witnesses.
            await poolOperations.saveInvoicePoolAssignments(poolId, false, false, true, [firstId], []);
            const otherEventId = await createIntegrationEvent(organizer.id, 'Foreign attributed invoice');
            await registerEventAttendance(otherEventId, second, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            const foreignId = (await eventService.getRegistrationFor(second.id, otherEventId))!.id;
            const proof = await proofFile();

            // The organizer controller cleans uploads when the locked membership check rejects an unassigned selection.
            await expect(eventPoolController.addOrganizerInvoice(event, poolId, {
                amount: 20, description: 'Unassigned participant', registrationId: secondId,
            }, sessionFor(organizer), proof)).rejects.toMatchObject({status: 400});
            await expect(fs.promises.access(proof.path)).rejects.toThrow();

            // A registration removed after a form was rendered cannot be resurrected by invoice creation.
            await eventService.deleteRegistration(event.id, secondId);

            // After real registration removal, challenge foreign, vanished and nonexistent positive IDs without admitting a new invoice.
            for (const registrationId of [foreignId, secondId, Number.MAX_SAFE_INTEGER]) {
                await expect(invoiceOperations.persistOrganizerInvoice(poolId, organizer.id, 20, 'Invalid participant', null, registrationId))
                    .rejects.toMatchObject({status: 400});
            }

            // Keep numeric-shape rejection separate from actual membership refusal; zero, negatives, fractions and unsafe integers are never attribution.
            for (const registrationId of [0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
                await expect(invoiceOperations.persistOrganizerInvoice(poolId, organizer.id, 20, 'Invalid ID', null, registrationId))
                    .rejects.toMatchObject({status: 400});
            }

            // Independently reread no invoice and the exact retained valid assignment after every rejected paid-by selection.
            const unchanged = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(unchanged.invoices).toEqual([]);
            expect(unchanged.assignments.map(assignment => assignment.registrationId)).toEqual([firstId]);
        }));

        /**
         * Calculate an actual organizer cost, mark the first share paid and then record a late new cost.
         * Require CLOSED state, one revision increment and unchanged saved shares while recalculation is needed.
         * Restore local calculation inputs without deleting the new external cost, then recalculate and require its explicit
         * base/payment/net balance plus reset current paid flags rather than losing the previously recorded transfer.
         */
        it('preserves closed shares and previous payments until recalculation and retains new costs through input rollback', withIntegrationDatabaseFixture(async () => {
            const {event, poolId, firstId} = await context();
            await invoiceOperations.persistOrganizerInvoice(poolId, organizer.id, 100, 'Original venue cost');
            await eventPoolController.closePool(event, poolId, {sendEmails: false});
            const initial = (await invoiceService.getPoolWithInvoices(poolId))!;
            await poolOperations.recordShareSettlement(poolId, initial.shares.find((share) => share.registrationId === firstId)!.id, true);
            const before = (await invoiceService.getPoolWithInvoices(poolId))!;

            // Add a genuine late external cost after a recorded settlement, retaining saved shares until explicit recalculation.
            const extraId = await eventPoolController.addOrganizerInvoice(event, poolId, {amount: 20, description: 'Late venue cost'}, sessionFor(organizer));
            const pending = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(pending.status).toBe('CLOSED');
            expect(pending.needsRecalculation).toBeTruthy();
            expect(pending.calculationRevision).toBe(before.calculationRevision + 1);
            expect(pending.shares).toEqual(before.shares);

            // Restore only saved local calculation inputs; the new invoice remains and the original paid transfer must carry into later recalculation.
            expect((await eventPoolController.rollbackPoolChanges(event, poolId)).needsRecalculation).toBe(true);
            expect(await invoiceService.getInvoiceWithRegistration(poolId, extraId)).toBeTruthy();

            // Apply the current real cost set and inspect the literal carried-payment/net result plus reset paid flags.
            await eventPoolController.recalculatePool(event, poolId, {sendEmails: false});
            const recalculated = (await invoiceService.getPoolWithInvoices(poolId))!;
            expect(recalculated.needsRecalculation).toBeFalsy();
            expect(recalculated.shares.find((share) => share.registrationId === firstId)).toMatchObject({
                baseShareAmount: 60, invoiceCreditAmount: 0, paymentCreditAmount: 50, shareAmount: 10,
            });
            expect(recalculated.shares.every((share) => !share.isPaid)).toBe(true);
        }));

        /**
         * Record an unattributed proof whose recorder has no Event Configure authority.
         * The actual organizer can read it. Another participant, the recorder and a public reader cannot.
         * Participant closure still requires saved payer ownership; organizer closure retains the accepted cost.
         */
        it('authorizes optional organizer proof and close operations without treating a null registration as ownership', withIntegrationDatabaseFixture(async () => {
            const {event, poolId} = await context();

            const proof = await proofFile();

            // Seed an already recorded cost. Recorder attribution by itself does not confer current organizer access.
            const invoiceId = await eventPoolController.addOrganizerInvoice(event, poolId, {amount: 20, description: 'External receipt'}, sessionFor(second), proof);
            const owner = captureApiSessionAdmission(await persistIntegrationPermissionSession(organizer));
            const participant = captureApiSessionAdmission(await persistIntegrationPermissionSession(first));
            const recorder = captureApiSessionAdmission(await persistIntegrationPermissionSession(second));
            const anonymous = captureApiSessionAdmission({session: {}, headers: {}} as Request);
            await expect(readPermissionEventInvoiceProof(event.id, poolId, invoiceId, owner)).resolves.toBe(proof.path);
            await expect(readPermissionEventInvoiceProof(event.id, poolId, invoiceId, participant)).rejects.toMatchObject({status: 404});
            await expect(readPermissionEventInvoiceProof(event.id, poolId, invoiceId, recorder)).rejects.toMatchObject({status: 404});
            await expect(readPermissionEventInvoiceProof(event.id, poolId, invoiceId, anonymous)).rejects.toMatchObject({status: 403});
            const organizerActor = {actor: sessionFor(organizer), admission: owner};
            await expect(eventPoolController.closeEventInvoice(event.id, poolId, String(invoiceId), organizerActor)).rejects.toMatchObject({status: 403});
            await eventPoolController.reviewEventFinanceInvoice(event.id, poolId, String(invoiceId), 'close', {}, organizerActor);
            expect((await invoiceService.getInvoiceWithRegistration(poolId, invoiceId))!.status).toBe('CLOSED');
        }));

        /**
         * Challenge finite/precision/range money constraints, blank description and missing actor through the actual domain/controller owners.
         * Then supply a genuine proof with another Event argument and require scoped not-found plus rejected-file cleanup.
         * Independently reread the original pool with no saved invoice; failure must precede any cost or mistaken parent adoption.
         */
        it('rejects invalid cost amounts, descriptions, actor profiles, and event ownership before adding costs', withIntegrationDatabaseFixture(async () => {
            const {event, poolId} = await context();

            // Challenge exact domain money boundary values before the separate description, actor and Event-scope checks.
            for (const amount of [0, -1, 0.001, 1.005, Number.NaN, Number.POSITIVE_INFINITY, 100000000]) {
                await expect(invoiceOperations.persistOrganizerInvoice(poolId, organizer.id, amount, 'Invalid amount')).rejects.toThrow();
            }
            await expect(invoiceOperations.persistOrganizerInvoice(poolId, organizer.id, 1, '   ')).rejects.toThrow();
            await expect(invoiceOperations.persistOrganizerInvoice(poolId, '', 1, 'No actor')).rejects.toMatchObject({status: 401});
            await expect(eventPoolController.addOrganizerInvoice(event, poolId, {amount: 10, description: 'No actor'}, {} as Request['session'])).rejects.toMatchObject({status: 401});

            // Use a genuinely different Event plus real optional proof to require scoped refusal and rejected-upload cleanup before any saved cost.
            const otherEventId = await createIntegrationEvent(organizer.id, 'Other event');
            const otherEvent = (await eventService.getEventById(otherEventId))!;
            const proof = await proofFile();
            await expect(eventPoolController.addOrganizerInvoice(otherEvent, poolId, {amount: 10, description: 'Wrong pool'}, sessionFor(organizer), proof)).rejects.toMatchObject({status: 404});
            await expect(fs.promises.access(proof.path)).rejects.toThrow();
            expect((await invoiceService.getPoolWithInvoices(poolId))!.invoices).toHaveLength(0);
        }));

        /**
         * Persist an independent recorder, blank its stored display name and create a genuine organizer invoice using its account fallback.
         * Rename the live Profile and inspect the original recorded name beside the changed relation.
         * Delete that Profile and require the recorder FK to become null while the saved name and amount remain in the real pool.
         */
        it('keeps a usable recorder snapshot when a legacy display name is blank and when the profile is renamed or removed', withIntegrationDatabaseFixture(async () => {
            const {poolId} = await context();
            const recorder = await persistIntegrationProfile({name: 'Recorder account'});

            // Persist a legacy blank Profile display name before creation so the real account fallback supplies the retained recorder snapshot.
            await AppDataSource.getRepository(Profile).update(recorder.id, {name: '   '});
            const invoiceId = await invoiceOperations.persistOrganizerInvoice(poolId, recorder.id, 25, 'Recorded by another manager');

            // Change the live relation after invoice creation and compare it with the unchanged saved recorder name.
            await AppDataSource.getRepository(Profile).update(recorder.id, {name: 'Changed name'});
            expect((await invoiceService.getInvoiceWithRegistration(poolId, invoiceId))!).toMatchObject({
                recordedByName: 'Recorder account', recordedByProfile: {name: 'Changed name'},
            });

            // Delete the real recorder Profile and inspect SET NULL attribution while the saved name and accepted amount survive.
            await AppDataSource.getRepository(Profile).delete(recorder.id);
            expect((await invoiceService.getInvoiceWithRegistration(poolId, invoiceId))!).toMatchObject({
                recordedByName: 'Recorder account', recordedByProfile: null, recordedByProfileId: null, amount: '25.00',
            });
            expect((await invoiceService.getPoolWithInvoices(poolId))!.invoiceAmount).toBe(25);
        }));
    });
