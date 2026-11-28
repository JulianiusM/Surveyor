/**
 * Exercises bounded normalized permission-read admission against the actual TypeORM connection pool and snapshot owner.
 * Cases distinguish synchronous capture, forming batch charges, closure-ordered queue admission, transaction
 * entry and late pool-acquisition cleanup. Real pool connections are occupied rather than replacing acquisition;
 * clock and runner spies observe selected deadline/allocation boundaries while source callbacks expose accidental entry.
 * The setup connects only after the dedicated test-name guard, retains original admission settings, and leaves
 * schema creation outside this file. Hooks drain registered fixture callbacks, restore settings and close the pool.
 * These cases cover prepared snapshot and permission entry points; active route adoption and legacy grant conversion remain separate.
 */

import {randomUUID} from 'node:crypto';
import type {MysqlDriver} from 'typeorm/driver/mysql/MysqlDriver';
import type {TestValueFactory} from '../../src/types/tests/TestTypes';
import {afterAll, afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import settings from '../../src/backend/modules/settings';
import {AppDataSource, initDataSource} from '../../src/backend/modules/database/dataSource';
import {PermissionReadAdmissionError} from '../../src/backend/modules/database/errors';
import {reservePermissionReadBatch} from '../../src/backend/modules/database/services/permissions/reads/reading';
import {withPermissionReadSnapshot} from '../../src/backend/modules/database/services/permissions/reads/reading';
import {evaluatePermissions, withPermissionQuery} from '../../src/backend/modules/permissions/evaluation/evaluator';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, withIntegrationDatabaseFixture,
} from '../support/database';

const original = {concurrency: 0, queue: 0, wait: 0, batchSize: 0};

/**
 * Connect one real QueryRunner for every configured MySQL-family pool slot before invoking action.
 * Keep those holders through the supplied asynchronous observation so permission snapshots must use the
 * real driver's pending acquisition path. Attempt every holder's release in finally, including when connection
 * or action rejects; the Promise.all cleanup await rejects on a release failure. This helper issues no DDL.
 */
async function withOccupiedPool(action: TestValueFactory<Promise<void>>): Promise<void> {

    // Allocate one holder per actual configured pool slot so snapshot acquisition really queues behind occupied connections.
    const capacity = (AppDataSource.driver as MysqlDriver).pool.config.connectionLimit;
    const holders = Array.from({length: capacity}, () => AppDataSource.createQueryRunner());
    try {

        // Wait for every real holder before observing admission; partial acquisition failures still enter the release boundary.
        await Promise.all(holders.map(runner => runner.connect()));
        await action();
    } finally {

        // Attempt every holder's release and await the aggregate; any release failure rejects this cleanup await.
        await Promise.all(holders.map(runner => runner.release()));
    }
}

/**
 * Register scenarios for the actual shared snapshot owner, its member charges and driver-pool boundary.
 * Each case retains its own admission settings and witnesses, while the shared hooks restore settings
 * and drain registered fixture callbacks before pool teardown. Schema and repository results stay real.
 */
describe('bounded permission snapshot admission', () => {
    beforeAll(

        /**
         * Drain prior registered work and initialize the actual datasource inside a tracked fixture callback.
         * That callback verifies the dedicated test database name before connecting and records all four original
         * admission settings for later restoration. It does not synchronize, rebuild or seed the schema; connection
         * startup failures remain hook failures under the existing budget.
         */
        async () => {
            await drainIntegrationDatabaseFixtures();
            await withIntegrationDatabaseFixture(

                /**
                 * Verify the dedicated test database name before connecting the actual datasource.
                 * After startup succeeds, capture current concurrency, queue, wait and batch-size settings for
                 * restoration by afterEach. This callback runs inside the shared fixture registry and initializes
                 * connections only; schema preparation and case-specific settings remain outside it.
                 */
                async function prepareOwnedFixture() {

                    // Check the dedicated name before connecting, then retain the original live settings for later restoration.
                    if (!/test/i.test(process.env.TEST_DB_NAME ?? '')) throw new Error('Dedicated test database required');
                    await initDataSource();
                    original.concurrency = settings.value.permissionReadConcurrency;
                    original.queue = settings.value.permissionReadQueueLimit;
                    original.wait = settings.value.permissionReadWaitMs;
                    original.batchSize = settings.value.permissionReadBatchSize;

                })();
        });
    afterEach(

        /**
         * Await registered fixture work before restoring the original concurrency, queue, wait and batch settings.
         * Restoration uses the values captured after datasource startup, retaining the actual shared settings owner.
         * This hook does not cancel a callback, settle separately started child work or substitute a verdict for its case.
         */
        async () => {
            await drainIntegrationDatabaseFixtures();

            // Restore all four settings after registered callbacks finish using their deliberately constrained admission values.
            settings.value.permissionReadConcurrency = original.concurrency;
            settings.value.permissionReadQueueLimit = original.queue;
            settings.value.permissionReadWaitMs = original.wait;
            settings.value.permissionReadBatchSize = original.batchSize;
        });
    afterAll(

        /**
         * Drain this file's registered fixture callbacks before closing the integration datasource pool.
         * The case owns its pool holders, spies and child promises; this boundary waits for registered callback
         * completion rather than interrupting database work or rebuilding any schema. Hook failures propagate.
         */
        async () => {
            await drainIntegrationDatabaseFixtures();
            await closeIntegrationDatabase();
        });

    /**
     * Advance the observed admission clock across the one-millisecond deadline while capture throws its own TypeError.
     * Require that exact capture error to survive, with neither a source callback nor QueryRunner allocation.
     * Yield one event-loop turn to expose an internally unobserved expired ticket, then restore both spies in finally.
     */
    it('observes an immediately expired ticket when synchronous input capture throws', withIntegrationDatabaseFixture(async () => {
        settings.value.permissionReadConcurrency = 1;
        settings.value.permissionReadWaitMs = 1;

        // Keep capture failure identity distinct from ticket expiry while observing allocation and accidental callback entry.
        const failure = new TypeError('Capture failed after expiry');
        let invoked = false;
        const runners = vi.spyOn(AppDataSource, 'createQueryRunner');
        const now = vi.spyOn(performance, 'now').mockReturnValueOnce(0).mockReturnValueOnce(2);
        try {
            await expect(withPermissionReadSnapshot(

                /**
                 * Expose an accidental source invocation by setting the observed flag.
                 * The synchronous capture deliberately throws after ticket expiry, so this action must never run.
                 * It performs no query or write and contributes only an entry sentinel to the case.
                 */
                async () => { invoked = true; },

                /**
                 * Throw the case-owned TypeError synchronously during admitted input capture.
                 * Preserve this exact failure rather than returning an input or interpreting the expired ticket as the outcome.
                 * The outer case independently checks that no source callback or runner allocation followed.
                 */
                () => { throw failure; }))
                .rejects.toBe(failure);

            // Allow deferred ticket rejection handling to run before checking that neither source entry nor runner allocation occurred.
            await new Promise(resolve => setImmediate(resolve));
            expect(invoked).toBe(false);
            expect(runners).not.toHaveBeenCalled();
        } finally {
            now.mockRestore();
            runners.mockRestore();
        }
    }));

    /**
     * Reserve a real two-member batch under a controlled monotonic clock and add its second member near expiry.
     * Run after the original deadline and require admission refusal before any QueryRunner allocation.
     * The younger member must inherit the original forming deadline; both clock and allocation spies restore in finally.
     */
    it('retains the earliest forming deadline when a younger member joins', withIntegrationDatabaseFixture(async () => {
        settings.value.permissionReadConcurrency = 1;
        settings.value.permissionReadQueueLimit = 2;
        settings.value.permissionReadBatchSize = 2;
        settings.value.permissionReadWaitMs = 1000;
        let elapsed = 10;
        const clock = vi.spyOn(performance, 'now').mockImplementation(() => elapsed);
        const runners = vi.spyOn(AppDataSource, 'createQueryRunner');
        const batch = reservePermissionReadBatch();
        try {

            // Add a younger member just before the original deadline, then close the batch after that unchanged deadline.
            elapsed = 1009;
            batch.include();
            elapsed = 1011;
            await expect(batch.run(

                /**
                 * Return a distinct sentinel only if the expired forming batch reaches source execution unexpectedly.
                 * The original batch deadline must refuse before allocating a runner or invoking this action.
                 * No persistence or permission result is synthesized by this callback.
                 */
                async () => 'must not execute')).rejects.toBeInstanceOf(PermissionReadAdmissionError);
            expect(runners).not.toHaveBeenCalled();
        } finally {
            clock.mockRestore();
            runners.mockRestore();
        }
    }));

    /**
     * Hold one real admitted snapshot, queue a second read and mutate its original capture input.
     * A third request must reject before running its capture callback because the sole queue position is charged.
     * Release and settle both started snapshots on every exit; the success path verifies the queued captured value
     * and a later usable read without letting cleanup replace an earlier assertion failure.
     */
    it('bounds queued work before capture and retains synchronously captured values in FIFO order', withIntegrationDatabaseFixture(async () => {
        settings.value.permissionReadConcurrency = 1;
        settings.value.permissionReadQueueLimit = 1;
        settings.value.permissionReadWaitMs = 1000;

        // Hold the only real snapshot and observe transaction entry before filling the single queued position.
        const entered = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        const running = withPermissionReadSnapshot(

            /**
             * Require the supplied manager to own an actual active transaction, then announce entry and hold it.
             * The case-owned release promise controls when this first read may finish while another request queues.
             * This callback does not cancel or settle the separately started queued read.
             */
            async manager => {
                expect(manager.queryRunner?.isTransactionActive).toBe(true);
                entered.resolve();
                await release.promise;
            });

        // Startup rejection must reach the arrival wait before fixture teardown can drain this holder.
        void running.catch(entered.reject);
        let queued: Promise<string> | undefined;
        try {
            await entered.promise;

            // Capture the queued input synchronously, then mutate its caller-owned source object before snapshot entry.
            const input = {value: 'captured'};
            queued = withPermissionReadSnapshot(

                /**
                 * Return the input already captured by the snapshot owner after this queued request finally enters.
                 * The supplied manager is unused because the oracle concerns capture timing rather than source values.
                 * Later mutation of the original input object must not change this returned scalar.
                 */
                async (_manager, captured) => captured,

                /**
                 * Read the caller-owned input scalar synchronously when this queued request is accepted.
                 * The case mutates the original object immediately after starting the request.
                 * Return its current value without a database read so the later action can prove capture occurred before waiting.
                 */
                () => input.value);
            void queued.catch(() => undefined);
            input.value = 'changed';

            // The next request must refuse its queue reservation before invoking the input capture callback.
            let overflowCaptured = false;
            await expect(withPermissionReadSnapshot(

                /**
                 * Return null only if the deliberately overflowing request unexpectedly reaches snapshot execution.
                 * Queue reservation must refuse before its capture callback or this source action runs.
                 * The case checks refusal and the capture sentinel independently rather than using this return as authority.
                 */
                async () => null,

                /**
                 * Mark any input capture attempted by the deliberately overflowing request.
                 * The sole queue position is already charged, so admission must reject before this function executes.
                 * Its implicit undefined result is irrelevant to the refusal oracle and grants no permission.
                 */
                () => { overflowCaptured = true; }))
                .rejects.toBeInstanceOf(PermissionReadAdmissionError);
            expect(overflowCaptured).toBe(false);

            // Check both outcomes on success; cleanup also drains them after an earlier assertion failure.
            release.resolve();
            await running;
            expect(await queued).toBe('captured');
        } finally {
            release.resolve();
            await Promise.allSettled([running, ...(queued ? [queued] : [])]);
        }

        // A later successful read must reuse capacity released by the completed holder and queued read.
        expect(await withPermissionReadSnapshot(

            /**
             * Return the later successful-read sentinel after the held and queued requests complete normally.
             * This verifies that actual admission remains reusable rather than inspecting a private ticket counter.
             * No application source result or permission grant is replaced.
             */
            async () => 'usable')).toBe('usable');
    }));

    /**
     * Hold the only admitted snapshot and compare point-evaluator and query-facade overload results.
     * Both must report unavailable while their source action remains uninvoked; a later queued snapshot expires
     * without entry, and a throwing capture frees its queue position. The existing finally releases the held
     * snapshot before a final successful read demonstrates capacity reuse.
     */
    it('maps queue refusal to unavailable in both facades and expires waiting work without running it', withIntegrationDatabaseFixture(async () => {
        settings.value.permissionReadConcurrency = 1;
        settings.value.permissionReadQueueLimit = 0;
        settings.value.permissionReadWaitMs = 30;
        const entered = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        const running = withPermissionReadSnapshot(

            /**
             * Announce that the real snapshot has entered, then retain its transaction until the case releases it.
             * While held, both evaluator facades and the direct queued request must observe the configured admission limits.
             * Startup rejection reaches the arrival wait; the surrounding case releases and settles this holder on every exit.
             */
            async () => { entered.resolve(); await release.promise; });

        // Observe startup rejection without leaving the callback on a success-only signal.
        void running.catch(entered.reject);

        // Use absent-resource anonymous requests so queue refusal precedes either facade reaching actual source work.
        const recipient = {accountKind: 'anonymous' as const, profileId: null};
        const pairs = [{capability: 'resource.read' as const, responsibility: 'use' as const}];
        const resource = {resourceType: 'packing' as const, resourceId: randomUUID()};
        let invoked = false;
        try {
            await entered.promise;
            expect(await evaluatePermissions({resource, recipient, context: 'ordinary', pairs}))
                .toEqual({status: 'failed', reason: 'unavailable'});
            expect(await withPermissionQuery({resourceType: 'packing', recipient, context: 'ordinary', requiredPairs: pairs},

                /**
                 * Leave query configuration empty because this request must refuse before source querying.
                 * The facade still receives a real configuration callback, rather than a substituted query result.
                 * This callback adds no predicate or authority if unexpected admission reaches it.
                 */
                () => {},

                /**
                 * Mark any source-query action reached despite the held snapshot and zero queue capacity.
                 * The facade must return unavailable before invoking this function, leaving the flag unchanged.
                 * It supplies no result rows and performs no persistence operation.
                 */
                async () => { invoked = true; }))
                .toEqual({status: 'failed', reason: 'unavailable'});

            // Open one queue position while the holder stays active; expiry must reject without executing the source action.
            settings.value.permissionReadQueueLimit = 1;
            await expect(withPermissionReadSnapshot(

                /**
                 * Mark an accidental source invocation for the queued request whose wait deadline must expire.
                 * The active holder prevents admission, so the action must remain uncalled.
                 * It supplies no database or permission result and leaves expiry handling with the production owner.
                 */
                async () => { invoked = true; }))
                .rejects.toBeInstanceOf(PermissionReadAdmissionError);
            expect(invoked).toBe(false);

            // Capture failure must immediately free this one queue position too.
            const failure = new TypeError('Capture failed');
            await expect(withPermissionReadSnapshot(

                /**
                 * Return null only if a request with a deliberately failing synchronous capture reaches execution.
                 * Capture failure should release the waiting charge before this source action can be invoked.
                 * The enclosing assertion requires the original capture error rather than a callback value.
                 */
                async () => null,

                /**
                 * Throw the exact case-owned capture failure while one queue position is available.
                 * The production admission owner must release that charge without allocating a snapshot for this request.
                 * Return no captured input and preserve the failure for the enclosing identity assertion.
                 */
                () => { throw failure; })).rejects.toBe(failure);
            release.resolve();
            await running;
        } finally {
            release.resolve();
            await Promise.allSettled([running]);
        }
        expect(await withPermissionReadSnapshot(

            /**
             * Return true from the later actual snapshot after the held transaction is released.
             * The successful value observes admission reuse following facade refusal, queued expiry and capture failure.
             * This action adds no source write or authority shortcut.
             */
            async () => true)).toBe(true);
    }));

    /**
     * Occupy every real driver pool slot, then let a snapshot deadline expire during actual acquisition.
     * A repeated request must remain refused while that late acquisition still owns the admission slot.
     * After pool holders release and the existing cleanup interval elapses, require no accidental callback
     * and a successful real transaction, preserving the configured deadlines and all original timing values.
     */
    it('releases a late pool acquisition after deadline and never invokes its transaction callback', withIntegrationDatabaseFixture(async () => {
        settings.value.permissionReadConcurrency = 1;
        settings.value.permissionReadQueueLimit = 0;
        settings.value.permissionReadWaitMs = 30;
        let invoked = false;
        await withOccupiedPool(

            /**
             * Attempt two real snapshots while every configured driver connection is held by the enclosing helper.
             * Require the first acquisition deadline and the second retained-capacity refusal without invoking either action.
             * The helper releases its holders only after this observation returns or rejects.
             */
            async () => {
                await expect(withPermissionReadSnapshot(

                    /**
                     * Mark any transaction callback reached by the first snapshot waiting behind the fully occupied pool.
                     * Its acquisition deadline must reject before this action runs or any transaction begins.
                     * The production owner retains the actual late acquisition for eventual release.
                     */
                    async () => { invoked = true; }))
                    .rejects.toBeInstanceOf(PermissionReadAdmissionError);

                // The timed-out acquisition still owns the single capacity slot
                // until its late connection is returned; repeated timeouts cannot
                // grow mysql2's underlying pending acquisition queue without bound.
                await expect(withPermissionReadSnapshot(

                    /**
                     * Mark any callback reached by a repeated request while the earlier acquisition still owns capacity.
                     * The retained admission charge must reject this request before it can add another pending pool acquisition.
                     * The surrounding case checks that neither this sentinel nor the earlier one ran.
                     */
                    async () => { invoked = true; }))
                    .rejects.toBeInstanceOf(PermissionReadAdmissionError);
            });

        // Permit the real queued acquisition/release to finish, then prove
        // the gate and the pool are both reusable after that cleanup.
        await new Promise(resolve => setTimeout(resolve, 50));
        expect(invoked).toBe(false);
        settings.value.permissionReadWaitMs = 1000;
        expect(await withPermissionReadSnapshot(

            /**
             * Observe whether the supplied manager owns an actual active transaction after late acquisition cleanup.
             * Return that state directly so the case can require reuse of both the admission gate and real pool.
             * This callback neither allocates its own runner nor substitutes a transaction result.
             */
            async manager => manager.queryRunner?.isTransactionActive)).toBe(true);
    }));

    /**
     * Reserve older and younger forming batches and challenge both member and new-batch capacity before allocation.
     * Open formation must permit a fresh operation to overtake it; closing the younger batch first then
     * determines real callback order even though it was reserved later. Release the held callback and settle
     * started or cleanup-closed batches in finally before restoring the QueryRunner observer.
     */
    it('charges forming members before allocation and admits closed batches in closure order', withIntegrationDatabaseFixture(async () => {
        settings.value.permissionReadConcurrency = 1;
        settings.value.permissionReadQueueLimit = 3;
        settings.value.permissionReadBatchSize = 3;
        settings.value.permissionReadWaitMs = 1000;

        // Charge forming members before connection allocation and keep their actual closure order independently observable.
        const runners = vi.spyOn(AppDataSource, 'createQueryRunner');
        const older = reservePermissionReadBatch();
        older.include();
        const younger = reservePermissionReadBatch();
        const entered = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        const order: string[] = [];
        let first: Promise<string> | undefined;
        let second: Promise<string> | undefined;
        try {
            expect(() => older.include()).toThrow(PermissionReadAdmissionError);
            expect(() => reservePermissionReadBatch()).toThrow(PermissionReadAdmissionError);
            expect(runners).not.toHaveBeenCalled();

            // Open formation owns no slot. A fresh operation can overtake it.
            expect(await withPermissionReadSnapshot(

                /**
                 * Return the fresh-operation sentinel while older reservations are still forming and own no execution slot.
                 * Success demonstrates that open formation does not block an independent current snapshot.
                 * The later closed-batch order remains a separate real callback observation.
                 */
                async () => 'fresh')).toBe('fresh');

            // Close the younger reservation first and hold its real transaction so the older closure waits behind it.
            second = younger.run(

                /**
                 * Require an actual active transaction and record that the younger reservation closed first.
                 * Announce entry, hold its snapshot on the case release promise, then return the younger result.
                 * This controlled callback lets the older closed batch queue without replacing source coordination.
                 */
                async manager => {
                    expect(manager.queryRunner?.isTransactionActive).toBe(true);
                    order.push('younger closed first');
                    entered.resolve();
                    await release.promise;
                    return 'younger';
                });
            await entered.promise;

            // Close the older reservation second and retain both promises for order assertions and unconditional cleanup.
            first = older.run(

                /**
                 * Require an actual active transaction and record that the older reservation closed second.
                 * Return the older result after the younger held snapshot releases its shared execution slot.
                 * Array result order and actual callback admission order are asserted independently by the case.
                 */
                async manager => {
                    expect(manager.queryRunner?.isTransactionActive).toBe(true);
                    order.push('older closed second');
                    return 'older';
                });
            release.resolve();
            expect(await Promise.all([first, second])).toEqual(['older', 'younger']);
            expect(order).toEqual(['younger closed first', 'older closed second']);
        } finally {
            release.resolve();

            // Settle each started batch or close its still-forming reservation after releasing the held callback.
            await Promise.allSettled([
                first ?? older.run(

                    /**
                     * Complete the older reservation only when the case never started its ordinary run.
                     * The finally closes that still-forming batch so its charged members can settle through the real owner.
                     * The cleanup sentinel is not an application result or a replacement for the original case verdict.
                     */
                    async () => 'cleanup'),
                second ?? younger.run(

                    /**
                     * Complete the younger reservation only when the case never started its ordinary run.
                     * The finally closes that still-forming batch after releasing any held callback and awaits settlement.
                     * Its cleanup value supplies no assertion success or application authority.
                     */
                    async () => 'cleanup')
            ]);
            runners.mockRestore();
        }
    }));

    /**
     * Occupy the actual connection pool and close a two-member batch into its pending acquisition path.
     * Both logical members must keep queue capacity charged, including after the caller's deadline until
     * the late connection is returned. Release the pool holders, retain the existing cleanup wait and
     * require a later snapshot to enter a real transaction without the expired source callback having run.
     */
    it('keeps every ordinary member charged through actual pool acquisition and releases late capacity', withIntegrationDatabaseFixture(async () => {
        settings.value.permissionReadConcurrency = 1;
        settings.value.permissionReadQueueLimit = 2;
        settings.value.permissionReadBatchSize = 2;
        settings.value.permissionReadWaitMs = 30;
        let invoked = false;
        await withOccupiedPool(

            /**
             * Fill a real ordinary batch while the enclosing helper occupies every driver connection.
             * Challenge logical-member queue capacity, then await the actual acquisition deadline and retained-slot refusal.
             * The pool holders remain owned by the helper through this entire observation and its failure path.
             */
            async () => {
                const batch = reservePermissionReadBatch();
                batch.include();

                // Close a fully charged ordinary batch into real acquisition and require both logical members to remain accounted for.
                const blocked = batch.run(

                    /**
                     * Mark any source execution reached by the fully charged batch while the actual pool is occupied.
                     * Its acquisition deadline must reject before this action runs.
                     * The surrounding capacity oracle concerns real member charges, not a fixture-maintained counter.
                     */
                    async () => { invoked = true; });
                expect(() => reservePermissionReadBatch()).toThrow(PermissionReadAdmissionError);
                await expect(blocked).rejects.toBeInstanceOf(PermissionReadAdmissionError);

                // Timed-out pool acquisition retains its slot until that real connection is released.
                await expect(withPermissionReadSnapshot(

                    /**
                     * Mark any source execution reached while the timed-out batch acquisition still retains admission capacity.
                     * The real late connection has not yet returned, so this additional request must remain refused.
                     * The callback writes no data and contributes only an accidental-entry sentinel.
                     */
                    async () => { invoked = true; }))
                    .rejects.toBeInstanceOf(PermissionReadAdmissionError);
            });
        await new Promise(resolve => setTimeout(resolve, 50));
        expect(invoked).toBe(false);
        settings.value.permissionReadWaitMs = 1000;
        expect(await withPermissionReadSnapshot(

            /**
             * Return the later snapshot manager active-transaction observation after the occupied pool has been released.
             * The enclosing case retains its existing cleanup interval and restored wait setting before this request.
             * A true value demonstrates reuse of the actual pool and shared admission owner without private-state inspection.
             */
            async manager => manager.queryRunner?.isTransactionActive)).toBe(true);
    }));
});
