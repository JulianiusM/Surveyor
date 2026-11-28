/**
 * Coordinates concurrency assertions around actual TypeORM SQL attempts and completed queries.
 * Observers retain the real query, result, connection and transaction while cases choose exactly which boundary to
 * hold or observe.
 * A bounded missing-evidence check distinguishes a bypassed SQL boundary from the database operation itself timing
 * out.
 * Callers must release held queries, restore observers and await their operations; this helper neither simulates
 * locking nor chooses production lock order.
 */

import type {TestSqlQueryMatcher} from '../../src/types/tests/TestMigrationTypes';
import {vi} from 'vitest';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';

/**
 * Recognize the two supported shared-lock spellings in actual ORM-emitted SQL text.
 * The input is observation evidence from the configured engine; this predicate does not construct a query or choose a
 * lock strategy.
 * Other query spellings return false and must be handled explicitly by the caller's scheduling assertion.
 */
export function isSharedLockQuery(query: string): boolean {
    return query.includes('LOCK IN SHARE MODE') || query.includes('FOR SHARE');
}

/**
 * Recognize the unlocked minimal Profile owner-fact projection in observed production SQL.
 * The input must select both account-owner fields from profiles and contain neither exclusive nor shared lock syntax.
 * This distinguishes initial discovery from ID-only proofs and later locking re-reads without interpreting predicate
 * formatting.
 */
export function isProfileReferenceDiscoveryQuery(query: string): boolean {
    return query.includes('FROM `profiles`') && query.includes(' AS `userId`') && query.includes(' AS `guestId`')
        && !query.includes('FOR UPDATE') && !isSharedLockQuery(query);
}

/**
 * Observe real QueryRunners and hold up to count matching queries only after each actual query has completed.
 * The matcher receives SQL/array parameters; callers supply a positive count and await reached after that many matches
 * have entered the hold.
 * Returned release unblocks held results and stop restores future runner creation; callers must release, stop and
 * drain their operations in cleanup.
 * The real connection, transaction, repository behavior and results remain intact, so this does not simulate a
 * database lock.
 */
export function pauseAfterQuery(matches: TestSqlQueryMatcher, count = 1) {
    const reached = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const realCreateRunner = AppDataSource.createQueryRunner.bind(AppDataSource);
    let paused = 0;
    const observer = vi.spyOn(AppDataSource, 'createQueryRunner').mockImplementation(

        /**
         * Create the real QueryRunner with the requested mode and wrap only its query-completion boundary.
         * Return that same runner, preserving its connection, manager and transaction ownership.
         * The wrapper below holds selected completed results; creating the runner does not acquire a test barrier.
         */
        mode => {

            // Keep the real runner and its bound query implementation rather than replacing persistence or locking.
            const runner = realCreateRunner(mode);
            const realQuery = runner.query.bind(runner);

            /**
             * Execute the exact original query arguments, then hold a bounded number of completed matching results.
             * Pass SQL and array parameters to the caller's matcher; publish reached only at the requested match count.
             * Await the explicit release before returning the unchanged result. Native query failures propagate without
             * entering the hold, and this wrapper neither cancels the query nor chooses its database lock order.
             */
            runner.query = async (...args: Parameters<typeof runner.query>) => {

                // Completion comes from the actual database; only a successful result may enter this observation hold.
                const result = await realQuery(...args);

                // Reserve each matching completion once and expose its milestone before waiting for caller release.
                if (paused < count && matches(args[0], Array.isArray(args[1]) ? args[1] : undefined)) {
                    paused++;
                    if (paused === count) reached.resolve();
                    await release.promise;
                }
                return result;
            };
            return runner;
        });
    return {reached: reached.promise, release: release.resolve,

        /**
         * Restore future QueryRunner creation to the original datasource method.
         * This retires the observer only; it does not resolve the hold or cancel queries already using wrapped runners.
         * Callers must release held results and await their owned operations before fixture teardown.
         */
        stop: () => observer.mockRestore()};
}

/**
 * Signal the first actual SQL attempt matching the supplied SQL/parameter predicate while retaining normal logging.
 * The logger observer forwards the original query, parameters and runner unchanged; reached proves an attempt, not
 * completion or acquired locking.
 * The returned stop function restores this observer, and callers still own their running operation's lifetime.
 */
export function observeQuery(matches: TestSqlQueryMatcher) {
    const reached = Promise.withResolvers<void>();
    const realLogQuery = AppDataSource.logger.logQuery.bind(AppDataSource.logger);
    const observer = vi.spyOn(AppDataSource.logger, 'logQuery').mockImplementation(

        /**
         * Observe this actual query attempt using the supplied SQL/array-parameter predicate.
         * Resolve reached on a match, then forward all original logger arguments unchanged.
         * Notification precedes logging and proves neither query completion nor acquired locks; original logging errors
         * still propagate, and the enclosing test owns the running operation and observer restoration.
         */
        (query, parameters, runner) => {

            // The logger boundary reports dispatch evidence before delegating its unchanged production observation.
            if (matches(query, Array.isArray(parameters) ? parameters : undefined)) reached.resolve();
            realLogQuery(query, parameters, runner);
        });
    return {reached: reached.promise,

        /**
         * Restore the original query logger after the SQL-attempt observation is no longer needed.
         * This stops future matching notifications without canceling an actual query or settling its result.
         * The consuming test remains responsible for draining the operation and cleaning up its database fixture.
         */
        stop: () => observer.mockRestore()};
}

/**
 * Await an observed scheduling signal while proving the associated operation has not bypassed that SQL boundary.
 * A prematurely completed operation or missing signal rejects with its own diagnostic; rejection from the real
 * operation propagates normally.
 * The short evidence timer is always cleared and does not cancel the actual database operation or replace its
 * framework timeout.
 */
export async function requireQueryAttempt(signal: Promise<void>, operation: Promise<unknown>): Promise<void> {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
        await Promise.race([signal, operation.then(() => { throw new Error('Operation bypassed the expected SQL boundary'); }),
            new Promise<never>((_resolve, reject) => { timeout = setTimeout(() => reject(new Error('Missing real SQL scheduling boundary')), 2500); })]);
    } finally {
        if (timeout) clearTimeout(timeout);
    }
}
