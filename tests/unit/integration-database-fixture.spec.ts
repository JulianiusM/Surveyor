import {describe, expect, it, vi} from 'vitest';
import {drainIntegrationDatabaseFixtures, withIntegrationDatabaseFixture} from '../support/database';

describe('integration database fixture lifetime', () => {
    it('retains abandoned work through its asynchronous finally and work registered while draining', async () => {
        const body = Promise.withResolvers<void>();
        const cleanupStarted = Promise.withResolvers<void>();
        const cleanup = Promise.withResolvers<void>();
        const later = Promise.withResolvers<void>();
        const run = withIntegrationDatabaseFixture(async () => {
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
            body.resolve();
            cleanup.resolve();
            later.resolve();
            await Promise.allSettled([operation, draining, laterOperation]);
        }
    });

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

    it('preserves parameterized callback arguments and its invocation receiver', async () => {
        const receiver = {label: 'fixture owner'};
        const run = withIntegrationDatabaseFixture(async function originalFixture(this: typeof receiver, name: string, value: number) {
            return `${this.label}:${name}:${value}`;
        });
        expect(await run.call(receiver, 'selected case', 7)).toBe('fixture owner:selected case:7');
        await drainIntegrationDatabaseFixtures();
    });
});
