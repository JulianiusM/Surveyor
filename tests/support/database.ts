/**
 * Owns disposable integration database connection, fixture lifetime and guarded row cleanup for persistence tests.
 * Ordinary suites rebuild the production entity schema; historical migration suites may connect without replacing
 * their predecessor schema. Registered callbacks remain tracked through cleanup even after a framework deadline.
 * Row cleanup admits the selected complete application schema and its entire foreign-key delete order before any
 * mutation. Callers own disposable credentials, fixture isolation and draining registered work before teardown;
 * these helpers never authorize access to an installed or shared database.
 */

import type {TestNamedRow, TestRestCallback} from '../../src/types/tests/TestTypes';
import type {QueryRunner, Table} from 'typeorm';
import {AppDataSource, initDataSource} from '../../src/backend/modules/database/dataSource';

const integrationDatabaseFixtures = new Set<Promise<unknown>>();

/**
 * Wrap a supplied asynchronous fixture callback while preserving its receiver, arguments and original result promise.
 * Register its complete lifetime, including callback-owned cleanup, so hooks can drain work after a runner deadline.
 * Synchronous throws become rejected promises; observers release tracking without replacing the caller's outcome.
 * This does not cancel an operation, extend its framework budget or perform any database admission itself.
 */
export function withIntegrationDatabaseFixture<Arguments extends unknown[], Result>(
    action: TestRestCallback<Arguments, Promise<Result>>,
): TestRestCallback<Arguments, Promise<Result>> {
    return (

        /**
         * Invoke the wrapped fixture with this receiver and argument list and retain its exact asynchronous outcome.
         * Register even synchronous failure as pending settlement until an observer removes this operation's lease.
         * Return the original operation promise to the framework; hooks observe its lifetime without swallowing errors.
         */
        function trackedIntegrationDatabaseFixture(this: unknown, ...values: Arguments): Promise<Result> {

            // Treat synchronous startup failure and asynchronous rejection as the same tracked callback lifetime.
            let operation: Promise<Result>;
            try {
                operation = action.apply(this, values);
            } catch (error) {
                operation = Promise.reject(error);
            }
            integrationDatabaseFixtures.add(operation);

            // Both observers release the lease without replacing the original outcome
            // or creating an unhandled rejected cleanup-observer promise.
            void operation.then(() => integrationDatabaseFixtures.delete(operation),
                () => integrationDatabaseFixtures.delete(operation));
            return operation;
        });
}

/**
 * Await settlement of every currently registered fixture operation before another fixture may reuse its schema.
 * Recheck the shared registry because running callbacks can register additional owned operations while hooks wait.
 * Observe all outcomes without replacing a test's original rejection; this drains work and does not certify a pass.
 */
export async function drainIntegrationDatabaseFixtures(): Promise<void> {

    // An already-running callback can register more owned work while a hook waits.
    // Recheck the shared owner rather than treating the first snapshot as completion.
    while (integrationDatabaseFixtures.size) await Promise.allSettled([...integrationDatabaseFixtures]);
}

/**
 * Admit the configured TEST_DB_NAME by the integration test-name guard, then initialize the production datasource.
 * Preserve an existing physical schema so historical migration fixtures can build their actual predecessor directly.
 * Invalid names and connection failures propagate before this helper changes a schema; callers still own dedicated
 * credentials and verifying that the selected environment really is disposable.
 */
export async function connectIntegrationDatabase(): Promise<void> {
    const databaseName = process.env.TEST_DB_NAME ?? '';
    if (!/test/i.test(databaseName)) {
        throw new Error(`Refusing to reset non-test database "${databaseName}"`);
    }

    // Connection initialization is separate from the explicit schema-rebuild operation below.
    await initDataSource();
}

/**
 * Connect through the integration target guard, then drop and rebuild the selected schema from current ORM metadata.
 * Ordinary persistence suites use this destructive setup to obtain their clean-schema boundary.
 * Historical migration fixtures must use connection-only admission instead; connection and synchronization failures
 * propagate without an automatic retry or a claim that setup completed.
 */
export async function initializeIntegrationDatabase(): Promise<void> {
    await connectIntegrationDatabase();

    // Only this explicit initializer requests destructive synchronization of the admitted disposable target.
    await AppDataSource.synchronize(true);
}

/**
 * Delete all rows from the selected complete application fixture while retaining its physical column/FK encoding.
 * Require the supplied QueryRunner to belong to the initialized production datasource and exact configured test DB.
 * Refuse unknown/missing tables, external dependents, unknown parents and cycles before beginning row deletion.
 * Execute the admitted child-before-parent order with FK enforcement intact, verify emptiness and commit together.
 * Failure inside that transaction attempts rollback; a rollback failure may replace the original diagnostic.
 * The caller owns the runner's release and exclusive fixture lifetime, and admission/startup errors propagate directly.
 */
export async function clearIntegrationDatabaseRows(runner: QueryRunner): Promise<void> {
    const databaseName = process.env.TEST_DB_NAME ?? '';
    if (!/test/i.test(databaseName) || runner.dataSource !== AppDataSource
        || !AppDataSource.isInitialized || await runner.getCurrentDatabase() !== databaseName) {
        throw new Error('Fixture row cleanup requires the selected disposable integration database');
    }
    const driver = runner.dataSource.driver;

    /**
     * Resolve a driver-supported table, foreign-key or metadata target to its complete physical table identity.
     * Require the driver's parsed database to equal this fixture's selected database before building its table path.
     * Return that path for inventory/dependency comparison without executing SQL or accepting a cross-schema alias.
     */
    function physicalIdentity(target: Parameters<typeof driver.parseTableName>[0]): string {
        const parsed = driver.parseTableName(target);
        if (parsed.database !== databaseName) throw new Error('Fixture row cleanup refuses a table outside the selected database');
        return driver.buildTableName(parsed.tableName, parsed.schema, parsed.database);
    }

    // Use actual ORM metadata as the admitted application table inventory, not as a replacement physical schema.
    const names = new Set(AppDataSource.entityMetadatas.map(physicalIdentity));

    // getTables() without names scans every accessible database in this driver.
    // List the actual selected-schema inventory first, including unknown tables;
    // supplying only known entity names would hide unexpected fixture objects.
    const selected = await runner.manager.createQueryBuilder().select('physical.TABLE_NAME', 'name')
        .from('information_schema.TABLES', 'physical')
        .where('BINARY physical.TABLE_SCHEMA = BINARY :databaseName', {databaseName})
        .andWhere('physical.TABLE_TYPE = :tableType', {tableType: 'BASE TABLE'}).getRawMany<TestNamedRow>();
    const physical = await runner.getTables(selected.map(table => physicalIdentity(table.name)));
    const identities = new Map(physical.map(table => [table, physicalIdentity(table)]));
    const metadataIdentity = physicalIdentity(AppDataSource.metadataTableName);
    if (physical.some(table => !names.has(identities.get(table)!) && identities.get(table) !== metadataIdentity)) {
        throw new Error('Fixture row cleanup refuses unknown tables');
    }
    const tables = physical.filter(table => names.has(identities.get(table)!));
    const actualNames = new Set(tables.map(table => identities.get(table)!));
    if (actualNames.size !== names.size || tables.length !== actualNames.size) {
        throw new Error('Fixture row cleanup requires the complete application schema');
    }

    // A selected-schema parent can still have a child in another database.
    // Refuse that dependency before DELETE can cascade outside this fixture.
    const external = await runner.manager.createQueryBuilder().select('dependency.TABLE_NAME', 'name')
        .from('information_schema.KEY_COLUMN_USAGE', 'dependency')
        .where('BINARY dependency.REFERENCED_TABLE_SCHEMA = BINARY :databaseName', {databaseName})
        .andWhere('BINARY dependency.TABLE_SCHEMA <> BINARY :databaseName').limit(1).getRawOne<TestNamedRow>();
    if (external) throw new Error('Fixture row cleanup refuses external foreign-key dependents');
    const parents = new Map(tables.map(table => [table, new Set(table.foreignKeys.map(physicalIdentity))]));
    if ([...parents.values()].some(references => [...references].some(identity => !names.has(identity)))) {
        throw new Error('Fixture row cleanup refuses unknown foreign-key parents');
    }
    const remaining = new Set(tables);
    const order: Table[] = [];

    // Admit the whole delete order before touching rows. Real constraints remain
    // authoritative, including references whose historical storage differs.
    while (remaining.size) {
        const leaves = [...remaining].filter(parent => ![...remaining].some(child =>
            parents.get(child)!.has(identities.get(parent)!)));
        if (!leaves.length) throw new Error('Fixture row cleanup cannot resolve a foreign-key cycle');
        for (const table of leaves) {
            order.push(table);
            remaining.delete(table);
        }
    }

    // Apply only the fully admitted order; verify every table before making the cleanup transaction durable.
    await runner.startTransaction();
    try {
        for (const table of order) await runner.manager.createQueryBuilder().delete().from(identities.get(table)!).execute();
        for (const table of order) {
            if (await runner.manager.createQueryBuilder().select('1', 'present').from(identities.get(table)!, 'fixture').limit(1).getRawOne()) {
                throw new Error(`Fixture rows remain in ${table.name}`);
            }
        }
        await runner.commitTransaction();
    } catch (error) {
        await runner.rollbackTransaction();
        throw error;
    }
}

/**
 * Destroy the production datasource connection pool when this process has an initialized integration connection.
 * Leave an uninitialized datasource alone and propagate destruction errors rather than reporting false cleanup.
 * Callers must first drain owned fixture work; this helper neither cancels outstanding callbacks nor drops a schema.
 */
export async function closeIntegrationDatabase(): Promise<void> {
    if (AppDataSource?.isInitialized) {
        await AppDataSource.destroy();
    }
}
