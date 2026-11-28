/** Opens disposable predecessor permission fixtures without expanding the application datasource registry. */

import {DataSource, Table, TableForeignKey, type QueryRunner} from 'typeorm';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {predecessorPermissionEntities} from '../fixtures/permissions/predecessorEntities';

const sourceTables = new Set(['entity_permissions', 'entity_admin_assignments']);
const fixtureSources = new WeakSet<DataSource>();

/** Reuse the initialized integration target and current Profile metadata without synchronizing its schema. */
export async function openPredecessorPermissionDataSource(): Promise<DataSource> {
    const database = process.env.TEST_DB_NAME ?? '';
    if (!AppDataSource?.isInitialized || !/test/i.test(database)) {
        throw new Error('Predecessor permission fixtures require the selected disposable integration database');
    }
    const options = AppDataSource.options;
    if ((options.type !== 'mariadb' && options.type !== 'mysql') || options.database !== database) {
        throw new Error('Predecessor permission fixtures require the selected disposable integration database');
    }
    if (AppDataSource.entityMetadatas.some(metadata => sourceTables.has(metadata.tableName))) {
        throw new Error('Predecessor permission mappings belong only to historical fixtures');
    }
    const entities = AppDataSource.entityMetadatas.map(metadata => metadata.target);
    const source = new DataSource({...options, entities: [...entities, ...predecessorPermissionEntities],
        migrations: [], subscribers: [], synchronize: false, migrationsRun: false, dropSchema: false});
    await source.initialize();
    fixtureSources.add(source);
    return source;
}

/** Create only the two historical source tables on a fixture whose normalized schema already exists. */
export async function createPredecessorPermissionTables(source: DataSource): Promise<void> {
    requirePredecessorFixtureSource(source);
    const runner = source.createQueryRunner();
    try {
        await requirePredecessorFixtureDatabase(runner);
        const tables = predecessorPermissionEntities.map(entity => {
            const metadata = source.getMetadata(entity);
            const table = Table.create(metadata, source.driver);
            table.foreignKeys = metadata.foreignKeys.map(key => TableForeignKey.create(key, source.driver));
            return table;
        });
        for (const table of tables) {
            if (await runner.hasTable(table.name)) throw new Error('Predecessor permission fixture tables already exist');
        }

        // Both tables must start absent. Clean up only the exact tables this setup successfully created.
        const created: string[] = [];
        try {
            for (const table of tables) {
                await runner.createTable(table);
                created.push(table.name);
            }
        } catch (error) {
            for (const name of created.reverse()) await runner.dropTable(name, true);
            throw error;
        }
    } finally { await runner.release(); }
}

/** Retire the fixture-owned source tables before the ordinary integration fixture clears its own inventory. */
export async function dropPredecessorPermissionTables(source: DataSource): Promise<void> {
    requirePredecessorFixtureSource(source);
    const runner = source.createQueryRunner();
    try {
        await requirePredecessorFixtureDatabase(runner);
        for (const table of sourceTables) await runner.dropTable(table, true);
    } finally { await runner.release(); }
}

/** Verify the selected physical database on the same runner that will inspect or change its known fixture tables. */
async function requirePredecessorFixtureDatabase(runner: QueryRunner): Promise<void> {
    if (await runner.getCurrentDatabase() !== process.env.TEST_DB_NAME) {
        throw new Error('Predecessor fixture is connected to a different database');
    }
}

/** Accept only a datasource opened here against the configured disposable schema. */
function requirePredecessorFixtureSource(source: DataSource): void {
    if (!fixtureSources.has(source) || !source.isInitialized || source.options.database !== process.env.TEST_DB_NAME) {
        throw new Error('Predecessor permission fixture is not the selected disposable schema');
    }
}
