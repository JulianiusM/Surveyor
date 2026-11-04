import {randomUUID} from 'node:crypto';
import type {MysqlDriver} from 'typeorm/driver/mysql/MysqlDriver';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {AppDataSource, initDataSource} from '../../src/backend/modules/database/dataSource';
import {withPermissionReadSnapshot} from '../../src/backend/modules/database/services/PermissionSourceService';
import {evaluatePermissionBatch, evaluatePermissions} from '../../src/backend/modules/permissions/evaluator';
import {withPermissionQuery} from '../../src/backend/modules/permissions/query';
import {closeIntegrationDatabase} from '../support/database';

let fixturePoolClosed = false;

/** Close only this fixture process's real client pool; the MariaDB server and schema stay unchanged. */
function closeFixturePool(): Promise<void> {
    const driver = AppDataSource.driver as MysqlDriver;
    fixturePoolClosed = true;
    return new Promise((resolve, reject) => {
        driver.pool.end((error?: Error) => error ? reject(error) : resolve());
    });
}

describe('permission snapshot connection acquisition', () => {
    beforeAll(async () => {
        // This fixture needs a real connection and transaction, without rebuilding or writing any schema.
        if (!/test/i.test(process.env.TEST_DB_NAME ?? '')) throw new Error('Dedicated test database required');
        await initDataSource();
    }, 60_000);
    afterAll(async () => {
        // Restore a real pool after the deliberate fault so normal TypeORM teardown closes it once.
        // Reconnection changes only this process's client resources; no schema or business row is touched.
        if (fixturePoolClosed && AppDataSource?.isInitialized) await (AppDataSource.driver as MysqlDriver).connect();
        await closeIntegrationDatabase();
    });

    it('uses the real ORM transaction and preserves a consumer exception', async () => {
        expect(await withPermissionReadSnapshot(async manager => manager.queryRunner?.isTransactionActive)).toBe(true);
        const failure = new TypeError('Consumer programming failure');
        await expect(withPermissionReadSnapshot(async () => { throw failure; })).rejects.toBe(failure);
    });

    it('normalizes raw closed-pool acquisition failure before direct, batch or SQL callbacks can run', async () => {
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

        let callbackRan = false;
        await expect(withPermissionReadSnapshot(async () => { callbackRan = true; }))
            .rejects.toMatchObject({name: 'CannotExecuteNotConnectedError'});
        const resource = {resourceType: 'packing' as const, resourceId: randomUUID()};
        const recipient = {accountKind: 'anonymous' as const, profileId: null};
        const pairs = [{capability: 'resource.read' as const, responsibility: 'use' as const}];
        const request = {resource, recipient, context: 'ordinary' as const, pairs};
        expect(await evaluatePermissions(request)).toEqual({status: 'failed', reason: 'unavailable'});
        expect(await evaluatePermissionBatch({recipient, requests: [request]}))
            .toEqual({status: 'failed', resource, reason: 'unavailable'});
        expect(await withPermissionQuery({resourceType: 'packing', recipient, context: 'ordinary', requiredPairs: pairs},
            () => {}, async () => { callbackRan = true; return []; }))
            .toEqual({status: 'failed', reason: 'unavailable'});
        expect(callbackRan).toBe(false);
    });
});
