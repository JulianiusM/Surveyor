/**
 * Owns one admitted connection lifetime for built-application E2E identity observations and isolated resource fixtures.
 * Load reflect metadata before compiled entities, require the configured E2E-shaped schema name and verify the actual selected database before invoking the caller on unsynchronized production metadata.
 * After successful initialization, await callback settlement and attempt awaited destruction in finally; a destruction rejection can replace the callback outcome. Restricted disposable credentials remain setup responsibility, and no schema reset or installed-data authority is granted.
 */

import 'reflect-metadata';
import type {TestNamedRow} from '../../src/types/tests/TestTypes';
import type {TestBuiltDatabaseExercise} from '../../src/types/tests/TestMigrationTypes';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {DataSource} from 'typeorm';

/**
 * Run the supplied fixture callback on one connection to the explicitly selected built-application E2E schema.
 * Require an E2E-shaped configured name, load matching compiled entity metadata, initialize without synchronization, then independently require SELECT DATABASE() to match before callback work.
 * Await the callback and destroy the connection in finally after initialization. Dedicated restricted credentials/disposability remain setup duties; callback and cleanup failures propagate and this helper authorizes no installed/shared target.
 */
export async function withBuiltE2EDatabase<Result>(
    exercise: TestBuiltDatabaseExercise<Result>): Promise<Result> {
    const database = process.env.E2E_DB_NAME ?? '';
    if (!/e2e/i.test(database)) throw new Error('Refusing fixture access outside the selected E2E schema.');

    // E2E exercises the built application. Load that same compiled metadata rather than
    // asking Playwright's browser-oriented transform to interpret TypeORM decorators.
    const requireBuilt = createRequire(resolve('package.json'));
    const {entities} = requireBuilt('./dist/backend/modules/database/__index__.js') as typeof import('../../src/backend/modules/database/__index__');
    const datasource = new DataSource({
        type: 'mariadb', host: process.env.E2E_DB_HOST, port: Number(process.env.E2E_DB_PORT ?? '3306'),
        username: process.env.E2E_DB_USER, password: process.env.E2E_DB_PASSWORD, database,
        timezone: 'Z', entities, synchronize: false,
    });
    await datasource.initialize();

    try {

        // Confirm the actual selected schema after connection and before any fixture callback may inspect or mutate rows.
        const [target] = await datasource.query('SELECT DATABASE() AS name') as TestNamedRow[];
        if (target?.name !== database) throw new Error('Refusing an unexpected E2E fixture database.');

        // Each callback owns its isolated fixture writes/cleanup or bounded observation.
        // Keep the connection here and release it even when the application workflow fails.
        return await exercise(datasource, requireBuilt);
    } finally {

        // Await destruction after callback/target-check settlement; a destruction failure remains a native cleanup error.
        await datasource.destroy();
    }
}
