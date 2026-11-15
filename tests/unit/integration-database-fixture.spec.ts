/**
 * Tests the asynchronous lifetime tracker used by integration database fixtures without opening a database.
 * Explicit deferred body/cleanup/later promises show that drain includes finally work and fixtures registered while
 * draining, even after a caller stops awaiting its body.
 * Other cases preserve the original rejected promise and parameterized callback arguments instead of swallowing
 * assertion failures or replacing fixture values.
 * The tests release every controlled promise in finally; they establish tracker coordination, not physical database
 * locking, schema safety or framework timeout behavior.
 */

import {describe, expect, it, vi} from 'vitest';
import {drainIntegrationDatabaseFixtures, withIntegrationDatabaseFixture} from '../support/database';

/**
 * Check the shared lifetime registry using deferred callbacks only; draining observes settlement rather than
 * certifying a test pass.
 */
describe('integration database fixture lifetime', () => {

    /**
     * Keep the first fixture tracked through asynchronous finally and a second fixture registered during
     * draining, releasing all holds on failure.
     */
    it('retains abandoned work through its asynchronous finally and work registered while draining', async () => {
        const body = Promise.withResolvers<void>();
        const cleanupStarted = Promise.withResolvers<void>();
        const cleanup = Promise.withResolvers<void>();
        const later = Promise.withResolvers<void>();
        const run = withIntegrationDatabaseFixture(

            /**
             * Return the original body result only after the controlled finally hold settles; notify the case
             * when cleanup starts.
             */
            async () => {
                try {
                    await body.promise;
                    return 'original result';
                } finally {
                    cleanupStarted.resolve();
                    await cleanup.promise;
                }
            });
        const operation = run();
        const completedDrain = vi.fn();
        const draining = drainIntegrationDatabaseFixtures().then(completedDrain);
        let laterOperation: Promise<void> | undefined;
        try {

            // A timed-out caller no longer awaits its operation. Hooks still own
            // that complete lifetime and cannot advance after only its body ends.
            body.resolve();
            await cleanupStarted.promise;
            expect(completedDrain).not.toHaveBeenCalled();
            laterOperation = withIntegrationDatabaseFixture(() => later.promise)();
            cleanup.resolve();
            expect(await operation).toBe('original result');
            expect(completedDrain).not.toHaveBeenCalled();
            later.resolve();
            await laterOperation;
            await draining;
            expect(completedDrain).toHaveBeenCalledOnce();
        } finally {

            // Release every controlled lifetime and observe all launched promises before another case can drain the registry.
            body.resolve();
            cleanup.resolve();
            later.resolve();
            await Promise.allSettled([operation, draining, laterOperation]);
        }
    });

    /**
     * Return the exact supplied rejecting promise while the drain observes settlement without swallowing or
     * substituting its original failure.
     */
    it('returns the original rejected promise and lets hooks drain without replacing its failure', async () => {
        const pending = Promise.withResolvers<never>();
        const failure = new Error('Original fixture assertion failed');
        const operation = withIntegrationDatabaseFixture(() => pending.promise)();
        expect(operation).toBe(pending.promise);
        const observedFailure = expect(operation).rejects.toBe(failure);
        const draining = drainIntegrationDatabaseFixtures();
        pending.reject(failure);
        await observedFailure;
        await draining;
        await expect(drainIntegrationDatabaseFixtures()).resolves.toBeUndefined();
    });

    /**
     * Forward both explicit fixture arguments and its asynchronous result unchanged, then leave the shared
     * registry drained.
     */
    it('preserves actual parameterized fixture callback arguments', async () => {
        const run = withIntegrationDatabaseFixture(

            /**
             * Return the supplied name/value pair from an actual parameterized fixture callback.
             * The enclosing lifetime wrapper must preserve both arguments and the original asynchronous result.
             * This controlled callback performs no database work and supplies no alternate tracker or cleanup
             * implementation.
             */
            async function originalFixture(name: string, value: number) {
                return {name, value};
            });
        expect(await run('selected case', 7)).toEqual({name: 'selected case', value: 7});
        await drainIntegrationDatabaseFixtures();
    });
});
