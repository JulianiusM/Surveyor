/**
 * Exercises real permission snapshot acquisition when this process's mysql2 connection pool is closed.
 * A guarded connection-only fixture leaves the application schema and business rows untouched; one case
 * first observes a live transaction and exact consumer error, then closes the actual client pool while
 * TypeORM remains initialized. Snapshot, point, batch and query paths must report acquisition failure
 * without invoking their consumer callbacks or turning infrastructure failure into absence/permission.
 * Teardown drains tracked work, reconnects the owned client pool if needed and closes the datasource.
 * This tests process-local connection resources rather than a stopped database server or installed-data failure.
 */

import {randomUUID} from 'node:crypto';
import type {MysqlDriver} from 'typeorm/driver/mysql/MysqlDriver';
import {afterAll, beforeAll, describe, expect, it, afterEach} from 'vitest';
afterEach(drainIntegrationDatabaseFixtures);
import {AppDataSource, initDataSource} from '../../src/backend/modules/database/dataSource';
import {withPermissionReadSnapshot} from '../../src/backend/modules/database/services/permissions/reads/reading';
import {
    evaluatePermissionBatch, evaluatePermissions, withPermissionQuery,
} from '../../src/backend/modules/permissions/evaluation/evaluator';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, withIntegrationDatabaseFixture,
} from '../support/database';

let fixturePoolClosed = false;

/**
 * Close only this fixture datasource's actual mysql2 client pool and retain its asynchronous error outcome.
 * Set fixturePoolClosed before requesting shutdown so teardown can reconstruct the process-local pool
 * after a failure too. The MariaDB/MySQL server, physical schema and business rows are never reset here.
 * The caller deliberately retains TypeORM's initialized flag to reproduce connection-acquisition failure.
 */
function closeFixturePool(): Promise<void> {
    const driver = AppDataSource.driver as MysqlDriver;
    fixturePoolClosed = true;
    return new Promise(

        /**
         * Bridge this owned mysql2 pool's callback-based shutdown into the Promise returned by closeFixturePool.
         * Pass completion to the actual pool and settle with its error rather than changing the initialized TypeORM flag.
         * The outer helper has already marked restoration as necessary; this executor closes only process-local client resources.
         */
        (resolve, reject) => {
            driver.pool.end(

                /**
                 * Settle the enclosing shutdown Promise with the actual mysql2 pool completion result.
                 * Reject with the original supplied Error or resolve without a value after successful closure.
                 * No server/schema state is changed here; the surrounding fixture hook owns pool reconstruction and final datasource teardown.
                 */
                (error?: Error) => error ? reject(error) : resolve());
        });
}

/**
 * Register the process-local connection-acquisition failure scenario against the actual mysql2 pool.
 * The case first observes a live transaction and exact consumer error, then closes that owned pool while
 * TypeORM stays initialized and checks snapshot/point/batch/query unavailability without consumer entry.
 * Hooks connect only after the dedicated-name guard and reconstruct/close process resources; the database server and schema remain untouched.
 */
describe('permission snapshot connection acquisition', () => {
    beforeAll(

        /**
         * Drain tracked fixture work before invoking this file's guarded connection-only preparation.
         * Await the real initialization through the shared lifetime owner under the existing setup budget.
         * This hook does not seed policy rows or rebuild the schema to manufacture acquisition failure.
         */
        async () => {
            await drainIntegrationDatabaseFixtures();
            await withIntegrationDatabaseFixture(

                /**
                 * Admit the configured dedicated test database name and initialize a real datasource connection only.
                 * The enclosing tracked hook retains this operation under its unchanged setup budget.
                 * No synchronize, schema mutation or business-row preparation occurs; connection errors remain setup failures.
                 */
                async function prepareOwnedFixture() {

                    // This fixture needs a real connection and transaction, without rebuilding or writing any schema.
                    if (!/test/i.test(process.env.TEST_DB_NAME ?? '')) throw new Error('Dedicated test database required');
                    await initDataSource();

                })();
        }, 60_000);
    afterAll(

        /**
         * Drain tracked permission operations before restoring any deliberately closed owned client pool.
         * Reconnect only when shutdown was requested and TypeORM still reports initialized, then perform normal
         * datasource closure. This restores process resources on failure too without touching server/schema data.
         */
        async () => {
            await drainIntegrationDatabaseFixtures();

            // Restore a real pool after the deliberate fault so normal TypeORM teardown closes it once.
            // Reconnection changes only this process's client resources; no schema or business row is touched.
            if (fixturePoolClosed && AppDataSource?.isInitialized) await (AppDataSource.driver as MysqlDriver).connect();
            await closeIntegrationDatabase();
        });

    /**
     * Observe the active production snapshot transaction and preserve the exact consumer-thrown TypeError.
     * Close the real client pool while TypeORM remains initialized, then compare the raw driver's failure
     * with normalized snapshot/point/batch/query unavailability. None of their protected consumer callbacks
     * may run after acquisition failure; a failed source must never become an ordinary denial or empty result.
     */
    it('preserves live transactions and consumer errors, then normalizes actual closed-pool acquisition failures', withIntegrationDatabaseFixture(async () => {
        expect(await withPermissionReadSnapshot(

            /**
             * Read only the supplied manager's actual QueryRunner transaction-active flag after snapshot entry succeeds.
             * Return that live flag for the independent true assertion, retaining real acquisition and transaction setup.
             * The callback performs no source query or replacement transaction and must not be confused with a denied-read result.
             */
            async manager => manager.queryRunner?.isTransactionActive)).toBe(true);
        const failure = new TypeError('Consumer programming failure');
        await expect(withPermissionReadSnapshot(

            /**
             * Throw the exact TypeError instance captured by this case after real snapshot entry.
             * The surrounding assertion requires object identity so consumer programming failure cannot be normalized
             * into infrastructure unavailability. Transaction cleanup remains with the actual snapshot owner.
             */
            async () => { throw failure; })).rejects.toBe(failure);
        await closeFixturePool();

        // Closing mysql2's actual pool intentionally leaves TypeORM initialized, reproducing the gap
        // missed by an isInitialized-only guard. No repository, query result or service is substituted.
        expect(AppDataSource.isInitialized).toBe(true);
        const rawRunner = AppDataSource.createQueryRunner();
        try {
            await expect(rawRunner.connect()).rejects.toThrow('Pool is closed');
        } finally {
            await rawRunner.release();
        }

        // After the raw driver witness, require controlled source failure without invoking a snapshot consumer.
        let callbackRan = false;
        await expect(withPermissionReadSnapshot(

            /**
             * Mark consumer entry if the closed-pool snapshot path incorrectly invokes its protected callback.
             * This callback is an unreachable witness under the expected acquisition refusal, not a substitute error source.
             * The final shared flag assertion detects entry while the actual driver and snapshot owner decide failure.
             */
            async () => { callbackRan = true; }))
            .rejects.toMatchObject({name: 'CannotExecuteNotConnectedError'});

        // The same real unavailable source must retain failure identity across point, batch and query evaluator entry points.
        const resource = {resourceType: 'packing' as const, resourceId: randomUUID()};
        const recipient = {accountKind: 'anonymous' as const, profileId: null};
        const pairs = [{capability: 'resource.read' as const, responsibility: 'use' as const}];
        const request = {resource, recipient, context: 'ordinary' as const, pairs};
        expect(await evaluatePermissions(request)).toEqual({status: 'failed', reason: 'unavailable'});
        expect(await evaluatePermissionBatch({recipient, requests: [request]}))
            .toEqual({status: 'failed', resource, reason: 'unavailable'});
        expect(await withPermissionQuery({resourceType: 'packing', recipient, context: 'ordinary', requiredPairs: pairs},

            /**
             * Supply no additional candidate predicate when the facade captures its scope before waiting for a snapshot.
             * This synchronous callback may run even though later real pool acquisition fails; it executes no SQL
             * and supplies no fabricated rows or authority result. Only the protected action below must remain unentered.
             */
            () => {},

            /**
             * Mark source-loader entry and return an empty row list only if the unavailable query facade wrongly proceeds.
             * The case expects acquisition failure and requires the shared entry flag to remain false, so an empty result
             * cannot mask infrastructure failure as an admitted source with no rows. No repository implementation is replaced.
             */
            async () => { callbackRan = true; return []; }))
            .toEqual({status: 'failed', reason: 'unavailable'});
        expect(callbackRan).toBe(false);
    }));
});
