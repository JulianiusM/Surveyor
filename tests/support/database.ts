import type {TestNamedRow, TestRestCallback} from '../../src/types/TestTypes';
import type {QueryRunner, Table} from 'typeorm';
import {AppDataSource, initDataSource} from '../../src/backend/modules/database/dataSource';

const integrationDatabaseFixtures = new Set<Promise<unknown>>();

/** Retain a registered test's complete operation, including cleanup, after a runner deadline.
 * The original promise and rejection still belong to the test; hooks only await its lifetime. */
export function withIntegrationDatabaseFixture<Arguments extends unknown[], Result>(
    action: TestRestCallback<Arguments, Promise<Result>>,
): TestRestCallback<Arguments, Promise<Result>> {
    return function trackedIntegrationDatabaseFixture(this: unknown, ...values: Arguments): Promise<Result> {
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
    };
}

/** Await actual completion before another fixture or teardown may touch the shared schema. */
export async function drainIntegrationDatabaseFixtures(): Promise<void> {

    // An already-running callback can register more owned work while a hook waits.
    // Recheck the shared owner rather than treating the first snapshot as completion.
    while (integrationDatabaseFixtures.size) await Promise.allSettled([...integrationDatabaseFixtures]);
}

/** Connect the production ORM only after admitting the disposable test target.
 * Historical migration fixtures construct their real predecessor themselves;
 * connecting must not first create a modern schema they immediately discard. */
export async function connectIntegrationDatabase(): Promise<void> {
    const databaseName = process.env.TEST_DB_NAME ?? '';
    if (!/test/i.test(databaseName)) {
        throw new Error(`Refusing to reset non-test database "${databaseName}"`);
    }

    await initDataSource();
}

/** Initialize the guarded production ORM and rebuild the current entity schema.
 * Ordinary integration suites retain their existing clean-schema boundary. */
export async function initializeIntegrationDatabase(): Promise<void> {
    await connectIntegrationDatabase();
    await AppDataSource.synchronize(true);
}

/** Empty an owned fixture while retaining its physical column/FK encoding.
 * Only the already guarded application's tables participate. Delete children
 * before parents with FK enforcement intact; a cycle or unknown table refuses
 * cleanup instead of disabling checks or replacing the fixture's schema. */
export async function clearIntegrationDatabaseRows(runner: QueryRunner): Promise<void> {
    const databaseName = process.env.TEST_DB_NAME ?? '';
    if (!/test/i.test(databaseName) || runner.dataSource !== AppDataSource
        || !AppDataSource.isInitialized || await runner.getCurrentDatabase() !== databaseName) {
        throw new Error('Fixture row cleanup requires the selected disposable integration database');
    }
    const driver = runner.dataSource.driver;

    /** Resolve the driver's actual Table/FK/metadata path while proving this fixture's database ownership. */
    function physicalIdentity(target: Parameters<typeof driver.parseTableName>[0]): string {
        const parsed = driver.parseTableName(target);
        if (parsed.database !== databaseName) throw new Error('Fixture row cleanup refuses a table outside the selected database');
        return driver.buildTableName(parsed.tableName, parsed.schema, parsed.database);
    }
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

export async function closeIntegrationDatabase(): Promise<void> {
    if (AppDataSource?.isInitialized) {
        await AppDataSource.destroy();
    }
}
