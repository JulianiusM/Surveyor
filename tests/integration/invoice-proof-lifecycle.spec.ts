/**
 * Exercises durable invoice-proof ownership across real ORM transactions, disk bytes and an owned multipart HTTP fixture.
 * Cases cover reservation before storage, attachment/request release, cascade/shared references, retention rollback,
 * retryable unlink and abandoned-process staging. Offline manifest cases retain actual maintenance connection locks,
 * byte/target rechecks, reversible quarantine and the recovery window before final purge.
 * Guarded schema setup and named temporary directories isolate the fixtures; tracked work drains before teardown.
 * Most calls are direct feature operations, while one finite loopback route drives actual Multer allocation and abort.
 * Abort milestones observe real client/handler failure, and the case drains each started handler before teardown.
 */

import type {TestVoidCallback} from '../../src/types/tests/TestTypes';
import type {Request, Response} from 'express';
import type {EntitySubscriberInterface, InsertEvent} from 'typeorm';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import 'reflect-metadata';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash, randomUUID} from 'node:crypto';
import http from 'node:http';
import express from 'express';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {InvoiceProofFile} from '../../src/backend/modules/database/entities/event/InvoiceProofFile';
import {EventInvoice} from '../../src/backend/modules/database/entities/event/EventInvoice';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {EventInvoicePool} from '../../src/backend/modules/database/entities/event/EventInvoicePool';
import {AddInvoiceProofFiles1793059200000} from '../../src/backend/migrations/1793059200000-AddInvoiceProofFiles';
import * as invoiceService from '../../src/backend/modules/database/services/event/EventInvoiceService';
import * as eventService from '../../src/backend/modules/database/services/event/EventService';
import * as invoiceOperations from '../../src/backend/modules/invoice/operations/invoiceOperations';
import {
    allocateInvoiceProofUpload, cleanupInvoiceProofs, createInvoiceProofManifest, finishInvoiceProofRequest,
    reconcileInvoiceProofs, rememberInvoiceProofs,
} from '../../src/backend/modules/invoice/proofs/proofs';
import {purgeExpiredInvoices} from '../../src/backend/modules/invoice/proofs/retention';
import {prepareFileUploader} from '../../src/backend/modules/lib/files/fileCommons';
import * as eventPoolController from '../../src/backend/controller/event/finance';
import settings from '../../src/backend/modules/settings';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';
import {
    createIntegrationEvent, persistIntegrationProfile, registerEventAttendance,
} from '../keywords/coreDomainKeywords';

let owner: Profile;
let participant: Profile;
let temporary: string;
let directory: string;
let originalDirectory: string;

beforeAll(

    /**
     * Drain earlier registered work and execute the named guarded schema/account/temp-parent preparation through the tracker.
     * Await actual setup under the unchanged 120 second hook budget before any proof fixture creates case roots.
     * This hook creates no listener or expected invoice/ledger result, and initialization failures remain setup failures.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();

        // Track schema, account and temporary-parent preparation only after preceding registered work has settled.
        await withIntegrationDatabaseFixture(

            /**
             * Initialize the guarded disposable schema and save separate organizer and participant account Profiles.
             * Retain the original invoice directory setting, then allocate this file's named temporary parent for later case roots.
             * The outer beforeAll callback registers this complete asynchronous setup and retains its existing budget;
             * no per-case proof-ownership row, invoice or expected cleanup result is supplied by this common preparation.
             */
            async function prepareOwnedFixture() {

                // Initialize the guarded schema before persisting the independent organizer/participant actors and owning the temporary fixture parent.
                await initializeIntegrationDatabase();

                // Save distinct actual account/Profile relationships for organizer attribution and participant cascade scenarios.
                owner = await persistIntegrationProfile({name: 'Proof organizer'});
                participant = await persistIntegrationProfile({name: 'Proof participant'});

                // Retain the real configured storage spelling before allocating this file's uniquely named temporary parent.
                originalDirectory = settings.value.invoiceDir;
                temporary = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'surveyor-proof-ledger-'));

            })();
    }, 120_000);

beforeEach(

    /**
     * Drain the preceding tracked case before running this file's named invoice/ledger reset and case-directory setup.
     * Register the actual asynchronous reset with the shared fixture tracker and await completion before assertions start.
     * The fixture is serialized; it changes only its disposable schema rows and selects a fresh directory owned by this file.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();

        // Track the complete case reset and storage-setting change after the preceding case has released its registered lifetime.
        await withIntegrationDatabaseFixture(

            /**
             * Drain prior registered work and clear only this serialized fixture's invoice and proof-ledger tables.
             * Create a fresh case subdirectory below the already owned parent, then select its application-relative spelling
             * through the real invoiceDir setting. These exact resets support per-case ownership counts without replacing
             * repositories or cleanup reads; preparation errors remain hook failures under the enclosing tracker.
             */
            async function prepareOwnedFixture() {
                await drainIntegrationDatabaseFixtures();

                // Reset actual invoice and proof ownership rows in the serialized disposable schema, then allocate a fresh directory for this case.
                await AppDataSource.getRepository(EventInvoice).clear();
                await AppDataSource.getRepository(InvoiceProofFile).clear();
                directory = await fs.promises.mkdtemp(path.join(temporary, 'case-'));

                // The established uploader accepts application-relative storage settings.
                // Keep its real configuration form while targeting only this owned temp tree.
                settings.value.invoiceDir = path.relative(process.cwd(), directory);

            })();
    });

afterEach(drainIntegrationDatabaseFixtures);

afterAll(

    /**
     * Drain tracked work, restore the original invoice directory setting when captured and close the actual datasource.
     * If a temporary parent exists, require its resolved lexical parent and expected name before recursively removing it.
     * This guard does not establish a realpath/symlink proof; connection or cleanup failures propagate in their existing order.
     * The hook cannot retire a still-pending registered case whose own marker wait never settles.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();

        // Restore the original storage configuration before closing the datasource and inspecting the separately owned temporary parent.
        if (originalDirectory !== undefined) settings.value.invoiceDir = originalDirectory;
        await closeIntegrationDatabase();
        if (!temporary) return;

        // Require the expected lexical temporary-root parent and name before recursively retiring only this file's owned fixture tree.
        const resolved = path.resolve(temporary);
        if (path.dirname(resolved) !== path.resolve(os.tmpdir()) || !path.basename(resolved).startsWith('surveyor-proof-ledger-')) {
            throw new Error('Refusing unsafe proof-fixture cleanup');
        }
        await fs.promises.rm(resolved, {recursive: true, force: true});
    });

/**
 * Persist one actual Event for the organizer and create an Equal-distribution invoice pool through its native controller.
 * Use the supplied title for both roots while retaining real Event lookup and assign-all pool configuration.
 * Return the saved Event and pool ID; this helper creates no invoice, proof file or expected ownership record.
 */
async function context(title = 'Proof ownership') {

    // Create genuine Event/pool business roots before any request allocates a proof or commits an invoice.
    const eventId = await createIntegrationEvent(owner.id, title);
    const event = (await eventService.getEventById(eventId))!;
    const poolId = await eventPoolController.createInvoicePool(event, {
        name: title, description: 'Proof lifecycle', distribution: 'EQUAL', assignAll: 'on',
    });
    return {event, poolId};
}

/**
 * Create a request-shaped ownership carrier and reserve a fresh PDF filename through the real proof allocator before writing bytes.
 * Write only that owned file with exclusive creation, then return the carrier, absolute path and application-relative proof metadata.
 * The caller must finalize this request; no real HTTP request, attached invoice or fabricated ledger state is created here.
 */
async function stagedProof() {
    const request = {aborted: false} as Request;
    const file = path.join(directory, `proof-${randomUUID()}.pdf`);

    // Acquire durable request ownership before exclusive creation of the fixture bytes; the returned carrier remains active until finalized.
    await allocateInvoiceProofUpload(request, file);
    await fs.promises.writeFile(file, '%PDF-1.4 proof lifecycle', {flag: 'wx'});
    return {request, file, proof: {path: path.relative(process.cwd(), file), originalName: 'receipt.pdf', mimeType: 'application/pdf'}};
}

/**
 * Create actual Event/pool data and a staged proof, then persist an organizer invoice using that saved organizer Profile.
 * Await request ownership release in finally after the real locked invoice operation; operation errors propagate unless finalization itself rejects.
 * Return the actual invoice ID with the fixture references only after persistence and finalization complete;
 * the proof remains protected by its committed invoice rather than by an active upload reservation.
 */
async function savedProof(title = 'Saved proof') {
    const data = await context(title);
    const upload = await stagedProof();
    let invoiceId: number;

    // Commit through the actual locked organizer operation and release this request in finally without treating active reservation as permanent protection.
    try { invoiceId = await invoiceOperations.persistOrganizerInvoice(data.poolId, owner.id, 10, title, upload.proof); }
    finally { await finishInvoiceProofRequest(upload.request); }
    return {...data, ...upload, invoiceId};
}

/**
 * Create one case-owned Promise barrier and expose its resolver after the synchronous executor captures it.
 * Subscribers or callbacks publish milestones only at their actual operation boundary; release barriers stay pending
 * until the owning case resolves them. The helper creates no database lock, timeout, automatic rejection or synthetic SQL result.
 */
function deferred() {
    let resolve!: TestVoidCallback;
    const promise = new Promise<void>(

        /**
         * Capture the supplied resolver in this deferred barrier before returning it to the owning case.
         * Do not resolve automatically: the later actual subscriber or callback chooses the observation boundary.
         * The executor supplies no failure observer, timeout or database activity.
         */
        done => { resolve = done; });
    return {promise, resolve};
}

describe('durable invoice proof ownership',

    /**
     * Register actual proof-ledger/file lifecycle scenarios for prewrite reservation, committed attachment and safe later retirement.
     * Cases own their real requests, subscribers, triggers, pool rows and disk files under the shared guarded fixture hooks.
     * Only the selected unlink failure is substituted; transaction, cascade, multipart and recovery observations remain real.
     * The definition changes no upload state machine, cleanup budget or existing callback-lifetime limitation.
     */
    () => {

        /**
         * Install a path-scoped real TypeORM afterInsert subscriber and pause the allocator after its SQL insertion.
         * Run cleanup while acknowledgement is held and require one ownership row with no disk file yet.
         * Release allocation, write bytes and finally settle the allocator, remove the subscriber and finalize request ownership.
         * The resulting absent file and empty ledger demonstrate that active reservation prevented early retirement but did not leak after release.
         */
        it('keeps reservation active while its real insert acknowledgement is delayed', withIntegrationDatabaseFixture(async () => {
            const inserted = deferred();
            const continueAllocation = deferred();
            const file = path.join(directory, `before-bytes-${randomUUID()}.pdf`);
            const request = {aborted: false} as Request;
            let insertObserved = false;
            const subscriber: EntitySubscriberInterface<InvoiceProofFile> = {

                /**
                 * Restrict this temporary TypeORM subscriber to actual InvoiceProofFile insertion events.
                 * Returning the existing entity constructor selects metadata ownership only and performs no persistence itself.
                 * The accompanying afterInsert method further narrows the saved path before delaying its real acknowledgement.
                 */
                listenTo: () => InvoiceProofFile,

                /**
                 * Observe the actual inserted proof entity and match only this case's application-relative filename.
                 * For that row, publish insertion observation and wait for the case-owned continuation before the ORM insert returns.
                 * Other paths complete normally; this subscriber delays acknowledgement without replacing the repository,
                 * SQL INSERT, metadata or production upload-ownership fence.
                 */
                async afterInsert(event: InsertEvent<InvoiceProofFile>) {

                    // Delay only the actual matching INSERT acknowledgement; unrelated proof entities must complete without joining this barrier.
                    if (event.entity?.path === path.relative(process.cwd(), file)) {
                        insertObserved = true;
                        inserted.resolve();
                        await continueAllocation.promise;
                    }
                },
            };

            // Install the path-scoped observer before starting the real allocator and retain that exact subscriber for removal in finally.
            AppDataSource.subscribers.push(subscriber);
            const allocation = allocateInvoiceProofUpload(request, file);
            try {

                // Observe either real insertion or allocator failure before asserting active reservation while acknowledgement is held.
                await Promise.race([inserted.promise, allocation]);
                expect(insertObserved).toBe(true);
                await cleanupInvoiceProofs();
                expect(await AppDataSource.getRepository(InvoiceProofFile).count()).toBe(1);
                await expect(fs.promises.access(file)).rejects.toThrow();

                // Release the actual INSERT acknowledgement, await fenced allocation and only then write the proof bytes.
                continueAllocation.resolve();
                await allocation;
                await fs.promises.writeFile(file, 'reserved before bytes', {flag: 'wx'});
            } finally {

                // Release and settle the allocator before removing the exact temporary subscriber and finalizing its request even after assertion failure.
                continueAllocation.resolve();
                try { await allocation; }
                finally {
                    const index = AppDataSource.subscribers.indexOf(subscriber);
                    if (index >= 0) AppDataSource.subscribers.splice(index, 1);
                    await finishInvoiceProofRequest(request);
                }
            }
            await expect(fs.promises.access(file)).rejects.toThrow();
            expect(await AppDataSource.getRepository(InvoiceProofFile).count()).toBe(0);
        }));

        /**
         * Use a finite owned HTTP route with real Multer prewrite allocation and actual organizer-invoice persistence.
         * Compare a controlled structural rejection with successful attachment, then partially send and destroy a real third request.
         * Require three prewrite observations and only the committed proof row/file afterward. Observe real request/handler
         * failure alongside abort milestones, then settle owned client, listener and handler work on either outcome.
         */
        it('uses real multipart prewrite ownership for success, structural rejection and client abort', withIntegrationDatabaseFixture(async () => {
            const data = await context('Multipart proof');
            const abortAllocated = deferred();
            const abortFinished = deferred();
            const abortFailure = Promise.withResolvers<never>();
            void abortFailure.promise.catch(() => undefined);
            const requests: Promise<void>[] = [];
            let outgoing: http.ClientRequest | undefined;
            let outgoingClosed: Promise<void> | undefined;
            let abortRequested = false;
            let prewriteChecks = 0;
            let uploadError: unknown;

            /**
             * Run the real request/filename proof allocator before Multer is allowed to open its disk stream.
             * Require the actual file still absent, count the successful prewrite observation and signal only abort requests.
             * Allocation or assertion failure propagates to the fixture handler, whose actual operation is observed
             * alongside the abort-allocation milestone.
             */
            async function allocate(request: Request, file: string): Promise<void> {

                // Reserve through the production allocator and inspect file absence before allowing Multer storage or publishing the abort-allocation milestone.
                await allocateInvoiceProofUpload(request, file);
                await expect(fs.promises.access(file)).rejects.toThrow();
                prewriteChecks++;
                if (request.url.includes('abort')) abortAllocated.resolve();
            }
            const upload = prepareFileUploader(settings.value.invoiceDir, true, true, allocate).single('proof');
            const app = express();

            /**
             * Receive a real multipart proof on the owned Express route and await the actual uploader completion.
             * After parsing, optionally raise the controlled structural rejection or persist the uploaded organizer invoice.
             * Capture an error as the fixture's 400 outcome and always release request proof ownership before signaling abort completion.
             * Write the response only while it remains open; this fixture handler does not install a production API route or generated Problem transport.
             */
            async function receiveProof(request: Request, response: Response): Promise<void> {
                let status = 201;
                uploadError = undefined;
                try {

                    // Await real multipart reception before controlled structural rejection or business persistence; uploader errors enter this handler's existing failure branch.
                    await new Promise<void>(

                        /**
                         * Invoke the actual prepared Multer middleware with this request and response and retain its callback completion.
                         * The nested error adapter rejects with the uploader's real error or resolves after successful parsing.
                         * Only after this Promise completes does the fixture handler inspect structural intent and enter invoice persistence.
                         */
                        (resolve, reject) => upload(request, response,

                            /**
                             * Translate the real uploader completion into its surrounding Promise without changing the supplied error.
                             * Reject on failure and resolve without a value after successful multipart reception.
                             * This adapter creates no invoice, proof attachment or synthesized media-validation result.
                             */
                            error => error ? reject(error) : resolve()));
                    if (request.url.includes('reject')) throw new Error('Synthetic structural rejection');
                    if (!request.file) throw new Error('Missing fixture upload');

                    // Attach the actually uploaded bytes to a real organizer invoice only after multipart and structural admission complete.
                    await invoiceOperations.persistOrganizerInvoice(data.poolId, owner.id, 10, 'Multipart proof', {
                        path: path.relative(process.cwd(), request.file.path), originalName: request.file.originalname, mimeType: request.file.mimetype,
                    });
                } catch (error) { uploadError = error; status = 400; }
                finally {

                    // Finalize all request allocations before publishing the abort completion marker; send a status only if the response remains open.
                    await finishInvoiceProofRequest(request);
                    if (request.url.includes('abort')) abortFinished.resolve();
                }
                if (!response.destroyed) response.status(status).end();
            }

            /** Retain the actual handler Promise for owned settlement and report early abort-path failure to its waits. */
            app.post('/upload', function trackProofRequest(request, response) {
                const operation = receiveProof(request, response);
                requests.push(operation);
                if (request.url.includes('abort')) {
                    void operation.then(() => abortFailure.reject(uploadError
                        ?? new Error('Abort upload handler completed before its expected milestone')), abortFailure.reject);
                }
                return operation;
            });
            const server = http.createServer(app);
            try {
                const listening = Promise.withResolvers<void>();
                server.once('error', listening.reject);
                try {
                    server.listen(0, '127.0.0.1', listening.resolve);
                    await listening.promise;
                } finally {
                    server.off('error', listening.reject);
                }
                const address = server.address();
                if (!address || typeof address === 'string') throw new Error('Fixture has no listening port');
                const origin = `http://127.0.0.1:${address.port}`;

                // Compare a real structural refusal with a genuine committed upload, consuming each response before counting actual ownership rows.
                for (const rejected of [true, false]) {
                    const body = new FormData();
                    body.append('proof', new Blob(['%PDF-1.4 multipart'], {type: 'application/pdf'}), 'receipt.pdf');
                    const response = await fetch(`${origin}/upload${rejected ? '?reject=1' : ''}`, {method: 'POST', body});
                    if (!rejected && response.status !== 201) throw uploadError;
                    expect(response.status).toBe(rejected ? 400 : 201);
                    await response.arrayBuffer();
                    expect(await AppDataSource.getRepository(InvoiceProofFile).count()).toBe(rejected ? 0 : 1);
                }

                // Send a third actual request only partway, await its prewrite allocation and then destroy the client rather than synthesizing a completed file.
                const boundary = 'proof-abort-boundary';
                outgoing = http.request(`${origin}/upload?abort=1`, {method: 'POST', headers: {
                        'Content-Type': `multipart/form-data; boundary=${boundary}`,
                    }});
                outgoingClosed = new Promise<void>(resolve => outgoing!.once('close', resolve));

                // Unexpected client failure ends the allocation wait; destruction after the observed milestone is intentional.
                outgoing.on('error', error => { if (!abortRequested) abortFailure.reject(error); });
                outgoing.write(`--${boundary}\r\nContent-Disposition: form-data; name="proof"; filename="receipt.pdf"\r\nContent-Type: application/pdf\r\n\r\npartial proof`);

                await Promise.race([abortAllocated.promise, abortFailure.promise]);
                abortRequested = true;
                outgoing.destroy();
                await Promise.race([abortFinished.promise, abortFailure.promise]);

                // After normal abort completion, inspect exact prewrite, ledger and disk counts so only the earlier committed proof remains.
                expect(prewriteChecks).toBe(3);
                expect(await AppDataSource.getRepository(InvoiceProofFile).count()).toBe(1);
                expect((await fs.promises.readdir(directory)).length).toBe(1);
            } finally {

                // Destroy any partial client first; connection closure releases parsing before every real handler is drained.
                abortRequested = true;
                outgoing?.destroy();
                try {
                    if (server.listening) {
                        const closing = new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
                        server.closeAllConnections();
                        await closing;
                    }
                } finally {
                    try { await outgoingClosed; }
                    finally { await Promise.allSettled(requests); }
                }
            }
        }));

        /**
         * Persist one actual organizer invoice and finalize its request, then remember the same reference and run the real proof-ledger upgrade.
         * Require exactly one ATTACHED record with no active owner token after these repeated ownership-adoption paths.
         * Run actual cleanup and reread the saved proof bytes so committed attachment cannot be mistaken for abandoned staging.
         */
        it('attaches once and preserves bytes through request cleanup, remember and migration backfill', withIntegrationDatabaseFixture(async () => {
            const saved = await savedProof();

            // Repeat real ownership adoption and migration backfill against an already attached proof before checking single-row identity and retained bytes.
            await rememberInvoiceProofs([{proofPath: saved.proof.path}]);
            const runner = AppDataSource.createQueryRunner();
            try { await new AddInvoiceProofFiles1793059200000().up(runner); }
            finally { await runner.release(); }
            const rows = await AppDataSource.getRepository(InvoiceProofFile).find();
            expect(rows).toHaveLength(1);
            expect(rows[0]).toMatchObject({path: saved.proof.path, state: 'ATTACHED', ownerToken: null});
            await cleanupInvoiceProofs();
            await expect(fs.promises.readFile(saved.file, 'utf8')).resolves.toContain('proof lifecycle');
        }));

        /**
         * Write an actual file and pass its absolute spelling directly to organizer persistence before remembering that same reference.
         * Require one ledger row and the exact absolute path retained on both ownership and invoice records.
         * This protects direct-domain legacy spelling without manufacturing an application-relative duplicate or HTTP upload.
         */
        it('preserves an absolute direct-domain proof spelling without creating another ownership row', withIntegrationDatabaseFixture(async () => {
            const data = await context();
            const file = path.join(directory, `absolute-${randomUUID()}.pdf`);

            // Create actual direct-domain bytes before attachment, retaining the exact absolute spelling in both real persistence owners.
            await fs.promises.writeFile(file, 'absolute direct-domain upload', {flag: 'wx'});
            await invoiceOperations.persistOrganizerInvoice(data.poolId, owner.id, 10, 'Absolute proof', {
                path: file, originalName: 'receipt.pdf', mimeType: 'application/pdf',
            });
            await rememberInvoiceProofs([{proofPath: file}]);
            const rows = await AppDataSource.getRepository(InvoiceProofFile).find();
            expect(rows).toHaveLength(1);
            expect(rows[0].path).toBe(file);
            expect((await AppDataSource.getRepository(EventInvoice).findOneByOrFail({proofPath: file})).proofPath).toBe(file);
        }));

        /**
         * Stage actual reserved bytes, then reject an invalid participant-attribution ID through the real operation and finalize request ownership.
         * Require the rejected upload's file and ledger row to disappear.
         * Finalize a separate request before allocating its new filename, require the late-allocation refusal and verify cleanup leaves no ownership row.
         */
        it('cleans structural/business rejection and refuses a late allocation after request completion', withIntegrationDatabaseFixture(async () => {
            const data = await context();
            const upload = await stagedProof();
            try {
                await expect(invoiceOperations.persistOrganizerInvoice(data.poolId, owner.id, 10, 'Rejected actor', upload.proof, -1))
                    .rejects.toMatchObject({status: 400});
            } finally { await finishInvoiceProofRequest(upload.request); }
            await expect(fs.promises.access(upload.file)).rejects.toThrow();
            expect(await AppDataSource.getRepository(InvoiceProofFile).count()).toBe(0);

            // Complete a separate request before allocation so the real late-callback guard must refuse and cleanup must retire its abandoned reservation.
            const request = {aborted: false} as Request;
            await finishInvoiceProofRequest(request);
            const late = path.join(directory, `late-${randomUUID()}.pdf`);
            await expect(allocateInvoiceProofUpload(request, late)).rejects.toThrow('ended');
            await cleanupInvoiceProofs();
            expect(await AppDataSource.getRepository(InvoiceProofFile).count()).toBe(0);
        }));

        /**
         * Save one attached proof and reference its exact path from a genuine invoice under another Event.
         * Inspect the real pool/Event relationship metadata, delete the first Event and require its pool gone while the shared bytes survive cleanup.
         * Delete the final referencing Event, run cleanup again and require both file and ownership evidence gone.
         */
        it('protects committed bytes through Event deletion and shared legacy references', withIntegrationDatabaseFixture(async () => {
            const first = await savedProof();
            const second = await context('Shared legacy proof');
            const pool = await invoiceService.getPoolWithInvoices(first.poolId);
            expect(pool?.event.id).toBe(first.event.id);

            // Inspect the actual owning Event relation without inventing an inverse relation, then add a second live invoice reference before cascade deletion.
            const relation = AppDataSource.getMetadata(EventInvoicePool).findRelationWithPropertyPath('event')!;
            expect(relation.inverseEntityMetadata.target).toBe(Event);
            expect(relation.inverseRelation).toBeUndefined();
            await AppDataSource.getRepository(EventInvoice).save({pool: {id: second.poolId}, amount: '10.00', status: 'NEW', proofPath: first.proof.path});

            // Delete only the first referencing Event and inspect its actual cascaded pool while the other live invoice still protects shared proof bytes.
            await eventService.deleteEvent(first.event.id);
            expect(await AppDataSource.getRepository(EventInvoicePool).findOneBy({id: first.poolId})).toBeNull();
            await cleanupInvoiceProofs();
            await expect(fs.promises.access(first.file)).resolves.toBeUndefined();

            // Remove the final real reference before cleanup may retire the shared bytes and durable ownership record.
            await eventService.deleteEvent(second.event.id);
            await cleanupInvoiceProofs();
            await expect(fs.promises.access(first.file)).rejects.toThrow();
            expect(await AppDataSource.getRepository(InvoiceProofFile).count()).toBe(0);
        }));

        /**
         * For self-removal and organizer-removal in turn, persist real attendance and a submitted invoice with staged proof bytes.
         * Finalize the request, delete that registration through its actual Event-scoped service adapter and run proof cleanup.
         * Require the cascaded invoice count to be zero and the corresponding proof absent, retaining the ledger's role across row cascades.
         */
        it('retains cleanup evidence through both actual registration cascade adapters on one Event', withIntegrationDatabaseFixture(async () => {
            const data = await context();

            // Recreate genuine registration/submitted-proof state for each native cascade adapter before inspecting orphan cleanup.
            for (const action of ['self', 'organizer'] as const) {
                await registerEventAttendance(data.event.id, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
                const registration = (await eventService.getRegistrationFor(participant.id, data.event.id))!;
                const upload = await stagedProof();
                try { await invoiceOperations.persistSubmittedInvoice(data.poolId, registration.id, 10, 'Participant proof', upload.proof); }
                finally { await finishInvoiceProofRequest(upload.request); }
                if (action === 'self') await eventService.deleteRegistrationFor(data.event.id, participant.id);
                else await eventService.deleteRegistration(data.event.id, registration.id);
                await cleanupInvoiceProofs();
                await expect(fs.promises.access(upload.file)).rejects.toThrow();
                expect(await AppDataSource.getRepository(EventInvoice).count()).toBe(0);
            }
        }));

        /**
         * Persist an attached proof under an expired Event and install an owned trigger that rejects the real invoice DELETE.
         * Require retention to report that exact database failure while the invoice, ATTACHED ownership and bytes remain.
         * Drop only a trigger whose creation succeeded, release its runner and then require normal retention to remove the proof.
         */
        it('keeps the live invoice and proof when retention database deletion rolls back', withIntegrationDatabaseFixture(async () => {
            const saved = await savedProof('Retention rollback');
            await eventService.updateEventDates(saved.event.id, '2020-01-01', '2020-01-02');
            const runner = AppDataSource.createQueryRunner();
            let triggerCreated = false;
            try {

                // Creation itself can fail (including fixture-account admission).
                // Only retire the trigger after this fixture proved it created it.
                await runner.query("CREATE TRIGGER test_proof_retention_rollback BEFORE DELETE ON event_invoices FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Synthetic retention rollback'");
                triggerCreated = true;
                await expect(purgeExpiredInvoices(0, new Date('2026-10-27T00:00:00Z'))).rejects.toThrow('Synthetic retention rollback');
                expect(await AppDataSource.getRepository(EventInvoice).count()).toBe(1);
                await expect(fs.promises.access(saved.file)).resolves.toBeUndefined();
                expect((await AppDataSource.getRepository(InvoiceProofFile).findOneByOrFail({path: saved.proof.path})).state).toBe('ATTACHED');
            } finally {
                try {
                    if (triggerCreated) await runner.query('DROP TRIGGER test_proof_retention_rollback');
                } finally {
                    await runner.release();
                }
            }

            // After the owned trigger is removed and its runner released, let the real retention path complete and inspect proof absence.
            await purgeExpiredInvoices(0, new Date('2026-10-27T00:00:00Z'));
            await expect(fs.promises.access(saved.file)).rejects.toThrow();
        }));

        // Real directory removal/restoration took 7.5 seconds on the measured Windows
        // host. Keep that filesystem fixture and its assertions within a bounded budget.

        /**
         * Make a real attached proof unreferenced, reject one actual unlink call and inspect durable DELETING/retry evidence.
         * Move only the case directory aside and run cleanup at a supplied later instant; ownership must survive the unavailable root.
         * Restore the directory in finally, run a sufficiently late pass and require both ledger and bytes gone under the unchanged case budget.
         */
        it('retries an external unlink failure and retains ownership while the root is unavailable', withIntegrationDatabaseFixture(async () => {
            const caseDirectory = directory;
            const saved = await savedProof();
            await eventService.deleteEvent(saved.event.id);

            // Substitute exactly one filesystem unlink failure while retaining real claim/retry persistence, then restore the original method.
            const unlink = vi.spyOn(fs.promises, 'unlink').mockRejectedValueOnce(Object.assign(new Error('Synthetic busy file'), {code: 'EACCES'}));
            try { await cleanupInvoiceProofs(); }
            finally { unlink.mockRestore(); }
            const row = await AppDataSource.getRepository(InvoiceProofFile).findOneByOrFail({path: saved.proof.path});
            expect(row).toMatchObject({state: 'DELETING', attempts: 1});
            expect(row.retryAt).toBeInstanceOf(Date);

            // Temporarily move only the case directory, retain ownership through the unavailable-root pass and restore its original name in finally.
            const moved = caseDirectory + '-offline';
            await fs.promises.rename(caseDirectory, moved);
            try {
                await cleanupInvoiceProofs(100, new Date(Date.now() + 60_000));
                expect(await AppDataSource.getRepository(InvoiceProofFile).count()).toBe(1);
            } finally { await fs.promises.rename(moved, caseDirectory); }

            // Advance beyond the stored retry boundary and require successful evidence retirement plus actual file absence.
            await cleanupInvoiceProofs(100, new Date(Date.now() + 3_600_000));
            expect(await AppDataSource.getRepository(InvoiceProofFile).count()).toBe(0);
            await expect(fs.promises.access(saved.file)).rejects.toThrow();
        }), 30_000);

        /**
         * Keep one genuinely active request upload while saving a different STAGED ownership row with another process token and real bytes.
         * Run actual cleanup and require only the abandoned file gone while the active file remains.
         * Finally release the active request so this fixture cannot retain its live process reservation after the case completes.
         */
        it('recovers an abandoned earlier-process upload without touching active uploads', withIntegrationDatabaseFixture(async () => {
            const active = await stagedProof();
            const abandoned = path.join(directory, `abandoned-${randomUUID()}.pdf`);
            await fs.promises.writeFile(abandoned, 'old process upload', {flag: 'wx'});
            const reference = path.relative(process.cwd(), abandoned);

            // Save another-process STAGED ownership for genuine abandoned bytes while the separate active request retains its own live reservation.
            await invoiceService.insertProofFile({id: createHash('sha256').update(reference).digest('hex'), path: reference,
                state: 'STAGED', ownerToken: randomUUID()});
            try {
                await cleanupInvoiceProofs();
                await expect(fs.promises.access(abandoned)).rejects.toThrow();
                await expect(fs.promises.access(active.file)).resolves.toBeUndefined();
            } finally { await finishInvoiceProofRequest(active.request); }
        }));
    });

describe('offline historical proof reconciliation',

    /**
     * Register offline historical proof reconciliation scenarios against actual files and database maintenance ownership.
     * The cases inventory explicit orphans, preserve live references, exercise reversible quarantine and enforce final recovery windows.
     * Each manifest stays bound to its real test target and selected bytes; live references and unfamiliar entries
     * retain their distinct protection/reporting paths. Surrounding hooks own the disposable database/directory lifetime.
     */
    () => {

        /**
         * Inventory one actual orphan before taking the real connection-held advisory maintenance lock.
         * Pause its callback and require a competing reconcile command to refuse without creating ownership or moving bytes.
         * Release the holder and require quarantine to succeed; then throw an exact consumer error under the same owner
         * and require a later restore to succeed with original bytes, observing lock release on both normal and rejected completion.
         */
        it('holds the maintenance connection through its callback and releases it after rejection', withIntegrationDatabaseFixture(async () => {
            const orphan = path.join(directory, 'maintenance-lock.pdf');
            await fs.promises.writeFile(orphan, 'historical orphan', {flag: 'wx'});
            const manifest = await createInvoiceProofManifest(1);
            expect(await AppDataSource.getRepository(InvoiceProofFile).count()).toBe(0);

            // The scalar lock must work without a ledger row and remain owned while
            // the callback yields; a second real offline command uses another connection.
            const entered = deferred();
            const resume = deferred();
            let callbackEntered = false;

            // Hold a real advisory-lock connection through a yielding callback before challenging a second actual recovery command.
            const holder = invoiceService.withProofMaintenanceLock(

                /**
                 * Publish entry only after the real maintenance owner has acquired its connection-held advisory lock.
                 * Wait for the case-owned resume barrier, then return the held sentinel so the outer helper can release normally.
                 * This callback performs no proof transfer itself and leaves both scalar lock and QueryRunner release with the DBAL owner.
                 */
                async () => {
                    callbackEntered = true;
                    entered.resolve();

                    // Retain the actual maintenance connection across this await; its owner releases only after callback settlement.
                    await resume.promise;
                    return 'held';
                });
            try {

                // Observe actual callback entry or holder failure, then require competing recovery refusal with both bytes and ledger unchanged.
                await Promise.race([entered.promise, holder]);
                expect(callbackEntered).toBe(true);
                await expect(reconcileInvoiceProofs(manifest, 'quarantine')).rejects.toThrow('Another proof reconciliation');
                await expect(fs.promises.access(orphan)).resolves.toBeUndefined();
                expect(await AppDataSource.getRepository(InvoiceProofFile).count()).toBe(0);
            } finally {
                resume.resolve();
                await holder;
            }

            // After normal holder completion, prove real recovery can acquire the connection lock, then exercise exact consumer rejection and later restore.
            await expect(reconcileInvoiceProofs(manifest, 'quarantine')).resolves.toEqual({processed: 1, skipped: 0});
            const rejected = new Error('Controlled maintenance callback failure');
            await expect(invoiceService.withProofMaintenanceLock(

                /**
                 * Throw the exact captured Error after real maintenance-lock entry to exercise its rejection cleanup path.
                 * The surrounding assertion requires that same object, then a genuine restore command must acquire the released lock.
                 * No advisory-lock implementation, driver connection or filesystem result is replaced.
                 */
                async () => { throw rejected; })).rejects.toBe(rejected);

            // The rejection path releases too; it must not leave a pooled connection
            // holding the name and block the next legitimate recovery command.
            await expect(reconcileInvoiceProofs(manifest, 'restore')).resolves.toEqual({processed: 1, skipped: 0});
            await expect(fs.promises.readFile(orphan, 'utf8')).resolves.toBe('historical orphan');
        }));

        /**
         * Persist a live attached proof beside an actual orphan and an unfamiliar text file, then inventory their current state.
         * Require only the orphan selected and the unfamiliar entry reported. Quarantine and restore must report exact
         * processed/skipped counts on repetition, preserve the live proof and keep explicitly restored orphan bytes through automatic cleanup.
         * The same explicit manifest may quarantine its preserved orphan again.
         */
        it('inventories only unowned files and supports idempotent quarantine and restore', withIntegrationDatabaseFixture(async () => {
            const live = await savedProof();
            const orphan = path.join(directory, 'historical-orphan.pdf');
            await fs.promises.writeFile(orphan, 'historical orphan', {flag: 'wx'});
            await fs.promises.writeFile(path.join(directory, 'inspect-me.txt'), 'unfamiliar file', {flag: 'wx'});

            // Inventory real live, orphan and unfamiliar files before checking explicit selection and repeatable quarantine/restore outcomes.
            const manifest = await createInvoiceProofManifest(7);
            expect(manifest.files.map(entry => entry.path)).toEqual(['historical-orphan.pdf']);
            expect(manifest.ignored).toContain('inspect-me.txt');

            // Move only the selected orphan and repeat the same explicit request while the real live invoice continues to protect its own file.
            await expect(reconcileInvoiceProofs(manifest, 'quarantine')).resolves.toEqual({processed: 1, skipped: 0});
            await expect(reconcileInvoiceProofs(manifest, 'quarantine')).resolves.toEqual({processed: 0, skipped: 1});
            await expect(fs.promises.access(orphan)).rejects.toThrow();
            await expect(fs.promises.access(live.file)).resolves.toBeUndefined();

            // Restore through the manifest, then require automatic cleanup to preserve those explicitly recovered bytes.
            await expect(reconcileInvoiceProofs(manifest, 'restore')).resolves.toEqual({processed: 1, skipped: 0});
            await cleanupInvoiceProofs();
            await expect(fs.promises.readFile(orphan, 'utf8')).resolves.toBe('historical orphan');
            await expect(reconcileInvoiceProofs(manifest, 'restore')).resolves.toEqual({processed: 0, skipped: 1});
            await expect(reconcileInvoiceProofs(manifest, 'quarantine')).resolves.toEqual({processed: 1, skipped: 0});
        }));

        /**
         * Capture an orphan manifest, rewrite the real bytes and require stale quarantine refusal.
         * Create a fresh manifest, reject a changed database target and then attach an actual invoice reference after inventory.
         * Require live-reference refusal with rewritten bytes unchanged; earlier orphan classification supplies no authority over the new live reference.
         */
        it('rejects stale bytes, changed targets and live references acquired after inventory', withIntegrationDatabaseFixture(async () => {
            const orphan = path.join(directory, 'stale-orphan.pdf');
            await fs.promises.writeFile(orphan, 'original', {flag: 'wx'});

            // Capture actual byte identity before rewriting the orphan so the first explicit recovery request must reject stale evidence.
            const stale = await createInvoiceProofManifest(1);
            await fs.promises.writeFile(orphan, 'rewritten');
            await expect(reconcileInvoiceProofs(stale, 'quarantine')).rejects.toThrow('changed');
            const manifest = await createInvoiceProofManifest(1);
            await expect(reconcileInvoiceProofs({...manifest, database: 'wrong target'}, 'quarantine')).rejects.toThrow('does not match');

            // Acquire a genuine invoice reference after fresh inventory; previous orphan selection must not permit later retirement of these live bytes.
            const data = await context();
            await AppDataSource.getRepository(EventInvoice).save({pool: {id: data.poolId}, amount: '10.00', status: 'NEW', proofPath: orphan});
            await expect(reconcileInvoiceProofs(manifest, 'quarantine')).rejects.toThrow('live invoice');
            await expect(fs.promises.readFile(orphan, 'utf8')).resolves.toBe('rewritten');
        }));

        /**
         * Quarantine one actual orphan and reject purge before its selected recovery window elapses.
         * Persist durable DELETING intent and remove the quarantined bytes to reproduce interruption before evidence retirement.
         * At a supplied post-window instant, require one completed purge, an idempotent skipped repeat and an empty ledger.
         */
        it('requires the recovery window and completes an interrupted purge after bytes are already gone', withIntegrationDatabaseFixture(async () => {
            const orphan = path.join(directory, 'purge-orphan.pdf');
            await fs.promises.writeFile(orphan, 'recoverable proof', {flag: 'wx'});
            const manifest = await createInvoiceProofManifest(1);

            // Start the real quarantine window from this selected instant and challenge purge before any recovery period has elapsed.
            const now = new Date();
            await reconcileInvoiceProofs(manifest, 'quarantine', now);
            await expect(reconcileInvoiceProofs(manifest, 'purge', now)).rejects.toThrow('window');
            const row = await AppDataSource.getRepository(InvoiceProofFile).findOneByOrFail({manifestId: manifest.id});

            // Seed the post-unlink crash predecessor directly: retain DELETING evidence while removing the selected quarantined bytes.
            row.state = 'DELETING';
            await AppDataSource.getRepository(InvoiceProofFile).save(row);
            await fs.promises.unlink(path.resolve(row.quarantinePath!));

            // Resume explicit purge after the selected window, accepting prior physical absence only with durable DELETING evidence and then checking the repeated no-op.
            const afterWindow = new Date(now.getTime() + 2 * 86_400_000);
            await expect(reconcileInvoiceProofs(manifest, 'purge', afterWindow)).resolves.toEqual({processed: 1, skipped: 0});
            await expect(reconcileInvoiceProofs(manifest, 'purge', afterWindow)).resolves.toEqual({processed: 0, skipped: 1});
            expect(await AppDataSource.getRepository(InvoiceProofFile).count()).toBe(0);
        }));
    });
