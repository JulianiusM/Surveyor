/**
 * Runs the explicit permission conversion against the configured operator datasource.
 * The caller has already loaded settings and admitted the command arguments. This
 * module checks the existing TypeORM history before invoking the single conversion.
 */

import {MigrationExecutor, type QueryRunner} from 'typeorm';
import {AppDataSource} from '../migrationDataSource';
import {CanonicalUuidPermissionStorage1794787200000} from '../src/backend/migrations/1794787200000-CanonicalUuidPermissionStorage';
import {AddPermissionLinkConfirmation1794960000000} from '../src/backend/migrations/1794960000000-AddPermissionLinkConfirmation';
import {
    assertPermissionConversionHistory, assertPermissionConversionSchema, withPermissionConversionLock,
} from '../src/backend/migrations/permissionConversionTarget';
import {ConvertLegacyPermissions1795046400000} from '../src/backend/modules/permissions/conversion/ConvertLegacyPermissions1795046400000';

/** Return whether the conversion is recorded after proving exact prerequisites and history identities. */
async function readConversionCompletion(runner: QueryRunner, executor: MigrationExecutor): Promise<boolean> {
    await assertPermissionConversionHistory(runner);
    const executed = await executor.getExecutedMigrations();

    // TypeORM skips migrations by name alone, so verify both components of each required ledger identity.
    for (const name of [CanonicalUuidPermissionStorage1794787200000.name, AddPermissionLinkConfirmation1794960000000.name]) {
        const rows = executed.filter(entry => entry.name === name);
        if (rows.length !== 1 || rows[0].timestamp !== Number(name.slice(-13))) {
            throw new Error('Permission conversion prerequisite missing or inconsistent: ' + name);
        }
    }

    const name = ConvertLegacyPermissions1795046400000.name;
    const completion = executed.filter(entry => entry.name === name);
    if (completion.length > 1 || completion.some(entry => entry.timestamp !== Number(name.slice(-13)))) {
        throw new Error('Permission conversion history is inconsistent for the conversion migration');
    }
    return completion.length === 1;
}

/** Hold one connection across operator exclusion, prerequisite admission and the native executor. */
async function executePermissionConversion(): Promise<boolean> {
    const runner = AppDataSource.createQueryRunner();
    try {
        return await withPermissionConversionLock(runner, async () => {
            const executor = new MigrationExecutor(AppDataSource, runner);
            if (await readConversionCompletion(runner, executor)) {
                await assertPermissionConversionSchema(runner);
                return false;
            }

            // Give the candidate and its history INSERT a fresh transaction on the lock's connection.
            executor.transaction = 'each';
            const completed = await executor.executePendingMigrations();
            return completed.length === 1;
        });
    } finally {
        await runner.release();
    }
}

/**
 * Apply only the verified permission conversion, returning whether TypeORM added a completion record.
 * Use the same connection settings and history as ordinary upgrades. Close the dedicated process's
 * pool before returning or reporting a failure.
 */
export async function convertConfiguredPermissions(): Promise<boolean> {
    AppDataSource.setOptions({migrations: [ConvertLegacyPermissions1795046400000], entities: [], subscribers: [],
        synchronize: false, migrationsRun: false, dropSchema: false});
    try {
        await AppDataSource.initialize();
        const changed = await executePermissionConversion();
        await AppDataSource.destroy();
        return changed;
    } catch (error) {
        if (AppDataSource.isInitialized) {
            await AppDataSource.destroy().catch(() => console.error('Could not close the permission conversion database connection.'));
        }
        throw error;
    }
}
