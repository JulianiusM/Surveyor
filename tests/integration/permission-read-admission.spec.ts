import {randomUUID} from 'node:crypto';
import type {MysqlDriver} from 'typeorm/driver/mysql/MysqlDriver';
import {afterAll, afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import settings from '../../src/backend/modules/settings';
import {AppDataSource, initDataSource} from '../../src/backend/modules/database/dataSource';
import {PermissionReadAdmissionError, reservePermissionReadBatch, withPermissionReadSnapshot} from '../../src/backend/modules/database/services/PermissionSourceService';
import {evaluatePermissions, withPermissionQuery} from '../../src/backend/modules/permissions/evaluator';
import {closeIntegrationDatabase} from '../support/database';

const original = {concurrency: 0, queue: 0, wait: 0, batchSize: 0};

/** Exercise the actual shared snapshot/connection owner; no schema or repository result is substituted. */
describe('bounded permission snapshot admission', () => {
    beforeAll(async () => {
        if (!/test/i.test(process.env.TEST_DB_NAME ?? '')) throw new Error('Dedicated test database required');
        await initDataSource();
        original.concurrency = settings.value.permissionReadConcurrency;
        original.queue = settings.value.permissionReadQueueLimit;
        original.wait = settings.value.permissionReadWaitMs;
        original.batchSize = settings.value.permissionReadBatchSize;
    });
    afterEach(() => {
        settings.value.permissionReadConcurrency = original.concurrency;
        settings.value.permissionReadQueueLimit = original.queue;
        settings.value.permissionReadWaitMs = original.wait;
        settings.value.permissionReadBatchSize = original.batchSize;
    });
    afterAll(closeIntegrationDatabase);

    it('bounds queued work before capture and retains synchronously captured values in FIFO order', async () => {
        settings.value.permissionReadConcurrency = 1;
        settings.value.permissionReadQueueLimit = 1;
        settings.value.permissionReadWaitMs = 1000;
        const entered = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        const running = withPermissionReadSnapshot(async manager => {
            expect(manager.queryRunner?.isTransactionActive).toBe(true);
            entered.resolve();
            await release.promise;
        });
        await entered.promise;
        const input = {value: 'captured'};
        const queued = withPermissionReadSnapshot(async (_manager, captured) => captured, () => input.value);
        input.value = 'changed';
        let overflowCaptured = false;
        try {
            await expect(withPermissionReadSnapshot(async () => null, () => { overflowCaptured = true; }))
                .rejects.toBeInstanceOf(PermissionReadAdmissionError);
            expect(overflowCaptured).toBe(false);
        } finally {
            release.resolve();
            await running;
        }
        expect(await queued).toBe('captured');
        expect(await withPermissionReadSnapshot(async () => 'usable')).toBe('usable');
    });

    it('maps queue refusal to unavailable in both facades and expires waiting work without running it', async () => {
        settings.value.permissionReadConcurrency = 1;
        settings.value.permissionReadQueueLimit = 0;
        settings.value.permissionReadWaitMs = 30;
        const entered = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        const running = withPermissionReadSnapshot(async () => { entered.resolve(); await release.promise; });
        await entered.promise;
        const recipient = {accountKind: 'anonymous' as const, profileId: null};
        const pairs = [{capability: 'resource.read' as const, responsibility: 'use' as const}];
        const resource = {resourceType: 'packing' as const, resourceId: randomUUID()};
        let invoked = false;
        try {
            expect(await evaluatePermissions({resource, recipient, context: 'ordinary', pairs}))
                .toEqual({status: 'failed', reason: 'unavailable'});
            expect(await withPermissionQuery({resourceType: 'packing', recipient, context: 'ordinary', requiredPairs: pairs},
                () => {}, async () => { invoked = true; }))
                .toEqual({status: 'failed', reason: 'unavailable'});
            settings.value.permissionReadQueueLimit = 1;
            await expect(withPermissionReadSnapshot(async () => { invoked = true; }))
                .rejects.toBeInstanceOf(PermissionReadAdmissionError);
            expect(invoked).toBe(false);
            // Capture failure must immediately free this one queue position too.
            const failure = new TypeError('Capture failed');
            await expect(withPermissionReadSnapshot(async () => null, () => { throw failure; })).rejects.toBe(failure);
        } finally {
            release.resolve();
            await running;
        }
        expect(await withPermissionReadSnapshot(async () => true)).toBe(true);
    });

    it('releases a late pool acquisition after deadline and never invokes its transaction callback', async () => {
        settings.value.permissionReadConcurrency = 1;
        settings.value.permissionReadQueueLimit = 0;
        settings.value.permissionReadWaitMs = 30;
        const capacity = (AppDataSource.driver as MysqlDriver).pool.config.connectionLimit;
        const holders = Array.from({length: capacity}, () => AppDataSource.createQueryRunner());
        let invoked = false;
        try {
            // Occupy the actual configured pool. These real unrelated owners
            // reproduce saturation outside the permission gate.
            await Promise.all(holders.map(runner => runner.connect()));
            await expect(withPermissionReadSnapshot(async () => { invoked = true; }))
                .rejects.toBeInstanceOf(PermissionReadAdmissionError);
            // The timed-out acquisition still owns the single capacity slot
            // until its late connection is returned; repeated timeouts cannot
            // grow mysql2's underlying pending acquisition queue without bound.
            await expect(withPermissionReadSnapshot(async () => { invoked = true; }))
                .rejects.toBeInstanceOf(PermissionReadAdmissionError);
        } finally {
            await Promise.all(holders.map(runner => runner.release()));
        }
        // Permit the real queued acquisition/release to finish, then prove
        // the gate and the pool are both reusable after that cleanup.
        await new Promise(resolve => setTimeout(resolve, 50));
        expect(invoked).toBe(false);
        settings.value.permissionReadWaitMs = 1000;
        expect(await withPermissionReadSnapshot(async manager => manager.queryRunner?.isTransactionActive)).toBe(true);
    });

    it('observes an immediately expired ticket when synchronous input capture throws', async () => {
        settings.value.permissionReadConcurrency = 1;
        settings.value.permissionReadWaitMs = 1;
        const failure = new TypeError('Capture failed after expiry');
        let invoked = false;
        // Reproduce a pause between creating the deadline and starting the
        // ticket, without delaying the actual connection or substituting DBAL.
        const now = vi.spyOn(performance, 'now').mockReturnValueOnce(0).mockReturnValueOnce(2);
        try {
            await expect(withPermissionReadSnapshot(async () => { invoked = true; }, () => { throw failure; }))
                .rejects.toBe(failure);
            await new Promise(resolve => setImmediate(resolve));
        } finally {
            now.mockRestore();
        }
        expect(invoked).toBe(false);
        settings.value.permissionReadWaitMs = 1000;
        expect(await withPermissionReadSnapshot(async () => 'usable')).toBe('usable');
    });

    it('charges forming members before allocation and admits closed batches in closure order', async () => {
        settings.value.permissionReadConcurrency = 1;
        settings.value.permissionReadQueueLimit = 3;
        settings.value.permissionReadBatchSize = 3;
        settings.value.permissionReadWaitMs = 1000;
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
            expect(await withPermissionReadSnapshot(async () => 'fresh')).toBe('fresh');
            second = younger.run(async manager => {
                expect(manager.queryRunner?.isTransactionActive).toBe(true);
                order.push('younger closed first');
                entered.resolve();
                await release.promise;
                return 'younger';
            });
            await entered.promise;
            first = older.run(async manager => {
                expect(manager.queryRunner?.isTransactionActive).toBe(true);
                order.push('older closed second');
                return 'older';
            });
            release.resolve();
            expect(await Promise.all([first, second])).toEqual(['older', 'younger']);
            expect(order).toEqual(['younger closed first', 'older closed second']);
        } finally {
            release.resolve();
            await Promise.allSettled([first ?? older.run(async () => 'cleanup'), second ?? younger.run(async () => 'cleanup')]);
            runners.mockRestore();
        }
    });

    it('keeps every ordinary member charged through actual pool acquisition and releases late capacity', async () => {
        settings.value.permissionReadConcurrency = 1;
        settings.value.permissionReadQueueLimit = 2;
        settings.value.permissionReadBatchSize = 2;
        settings.value.permissionReadWaitMs = 30;
        const capacity = (AppDataSource.driver as MysqlDriver).pool.config.connectionLimit;
        const holders = Array.from({length: capacity}, () => AppDataSource.createQueryRunner());
        let invoked = false;
        try {
            await Promise.all(holders.map(runner => runner.connect()));
            const batch = reservePermissionReadBatch();
            batch.include();
            const blocked = batch.run(async () => { invoked = true; });
            expect(() => reservePermissionReadBatch()).toThrow(PermissionReadAdmissionError);
            await expect(blocked).rejects.toBeInstanceOf(PermissionReadAdmissionError);
            // Timed-out pool acquisition retains its slot until that real connection is released.
            await expect(withPermissionReadSnapshot(async () => { invoked = true; }))
                .rejects.toBeInstanceOf(PermissionReadAdmissionError);
        } finally {
            await Promise.all(holders.map(runner => runner.release()));
        }
        await new Promise(resolve => setTimeout(resolve, 50));
        expect(invoked).toBe(false);
        settings.value.permissionReadWaitMs = 1000;
        expect(await withPermissionReadSnapshot(async manager => manager.queryRunner?.isTransactionActive)).toBe(true);
    });

    it('retains the earliest forming deadline when a younger member joins', async () => {
        settings.value.permissionReadConcurrency = 1;
        settings.value.permissionReadQueueLimit = 2;
        settings.value.permissionReadBatchSize = 2;
        settings.value.permissionReadWaitMs = 1000;
        let elapsed = 10;
        const clock = vi.spyOn(performance, 'now').mockImplementation(() => elapsed);
        const runners = vi.spyOn(AppDataSource, 'createQueryRunner');
        const batch = reservePermissionReadBatch();
        try {
            elapsed = 1009;
            batch.include();
            elapsed = 1011;
            await expect(batch.run(async () => 'must not execute')).rejects.toBeInstanceOf(PermissionReadAdmissionError);
            expect(runners).not.toHaveBeenCalled();
        } finally {
            clock.mockRestore();
            runners.mockRestore();
        }
        expect(await withPermissionReadSnapshot(async () => 'usable')).toBe('usable');
    });
});
