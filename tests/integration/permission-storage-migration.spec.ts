/**
 * Rehearses the frozen seven-table normalized permission migration without activating its runtime readers or
 * converting live legacy grants. Actual physical keys, CHECK ownership, FKs, data and native partial-DDL failures
 * are compared with independent snapshots. Additive upgrade inspects compatibility; automatic reversal refuses
 * before reads because it cannot reconstruct original UUID source spelling and schema after later writes.
 */
import type {PermissionStorageMigrationMode, PermissionStorageMigrationCount} from '../../src/types/tests/TestMigrationTypes';
import type {IdColumnMetadata, MigrationCheckMetadata} from '../../src/types/server/MigrationTypes';
import type {DataSource, QueryRunner, TableColumn} from 'typeorm';
import {QueryFailedError, TableForeignKey, TableIndex} from 'typeorm';
import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {CanonicalUuidPermissionStorage1794787200000} from '../../src/backend/migrations/1794787200000-CanonicalUuidPermissionStorage';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {getMigrationColumnEncoding, getMigrationColumnStorage} from '../../src/backend/modules/database/utils/migrations/columns';
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {DriversList} from '../../src/backend/modules/database/entities/drivers/DriversList';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {EntityAdminAssignment, EntityPermissions} from '../fixtures/permissions/predecessorEntities';
import {generateUniqueToken} from '../../src/backend/modules/lib/util';
import {createPackingItemEntity} from '../factories/integrationEntityFactory';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';
import {readPrimaryKeyColumns, replayFixtureImplicitResourceType, snapshotMigrationDatabase} from '../support/migrationSnapshot';
import {createPredecessorPermissionTables, dropPredecessorPermissionTables,
    openPredecessorPermissionDataSource} from '../support/predecessorPermissionDatabase';

const migration = new CanonicalUuidPermissionStorage1794787200000();
const permissionTables = ['permission_personal_policies', 'permission_audience_policies', 'permission_groups',
    'permission_group_members', 'permission_acceptances',
    'permission_links', 'permission_link_pairs'];
let runner: QueryRunner;
let predecessor: DataSource;
let ownsPredecessorTables = false;
let ownerId: string;
let rootId: string;
let itemId: string;

/** Build a preceding-schema fixture from empty disposable policy tables; production down never discards source provenance. */
async function removeEmptyPermissionTables(): Promise<void> {
    for (const name of permissionTables) {
        if (!await runner.hasTable(name)) continue;
        expect(await runner.query(`SELECT 1 FROM \`${name}\` LIMIT 1`), `Fixture must retain populated ${name}`).toEqual([]);
    }

    // This is explicit guarded fixture preparation, separate from the migration's unconditional no-loss reversal refusal.
    for (const name of [...permissionTables].reverse()) {
        if (await runner.hasTable(name)) await runner.query(`DROP TABLE \`${name}\``);
    }
}

/** Reuse the real parent storage in disposable FK fixtures without losing the UUID column's explicit character attributes. */
function fixtureUuidStorage(column: TableColumn): string {
    const type = column.type + (column.length ? `(${column.length})` : '');
    return type + (column.charset ? ` CHARACTER SET ${column.charset}` : '')
        + (column.collation ? ` COLLATE ${column.collation}` : '');
}

/** Read the real native definition used to restore one explicitly altered fixture column without inventing its defaults or precision. */
async function fixtureColumnDefinition(tableName: string, columnName: string): Promise<string> {
    const [table] = await runner.query(`SHOW CREATE TABLE \`${tableName}\``) as Array<Record<string, string>>;
    const definition = table!['Create Table']!.split('\n').find(line => line.trimStart().startsWith(`\`${columnName}\` `));
    if (!definition) throw new Error(`Fixture column ${tableName}.${columnName} is absent`);
    return definition.trim().replace(/,$/u, '');
}

/** Compare actual persisted columns, keys and foreign keys while ignoring generated constraint names. */
async function permissionSchema() {
    const descriptions = [];
    for (const name of permissionTables) {
        const table = await runner.getTable(name);
        if (!table) {
            descriptions.push({name, table: null});
            continue;
        }
        const columns = table.columns.map(column => ({
            name: column.name, type: column.type, length: column.length, nullable: column.isNullable,
            primary: column.isPrimary, unsigned: column.unsigned, default: column.default,
            charset: column.charset, collation: column.collation, enum: column.enum,
            precision: column.precision, onUpdate: column.onUpdate,
        })).sort((left, right) => left.name.localeCompare(right.name));
        const indices = table.indices.map(index => ({columns: index.columnNames, unique: index.isUnique}))
            .sort((left, right) => left.columns.join().localeCompare(right.columns.join()));
        const foreignKeys = table.foreignKeys.map(key => ({
            columns: key.columnNames, table: key.referencedTableName, target: key.referencedColumnNames,
            onDelete: key.onDelete, onUpdate: key.onUpdate,
        })).sort((left, right) => left.columns.join().localeCompare(right.columns.join()));
        descriptions.push({name, columns, primary: await readPrimaryKeyColumns(runner, name), indices, foreignKeys});
    }
    return descriptions;
}

/** Capture every existing table's exact definition, trigger and row rather than selected source fields. */
async function existingDatabaseSnapshot() {
    return (await snapshotMigrationDatabase(runner)).filter(table => !permissionTables.includes(table.name));
}

/** Repeated adverse cases retain all owned/foreign permission objects plus the
 * actual business/Profile sentinels. The bootstrap golden above keeps complete
 * unrelated-schema proof; rebuilding that same global evidence per fault adds
 * no new migration contract. New permission-prefixed objects are included too. */
async function permissionFixtureSnapshot() {
    const sentinels = new Set(['users', 'guests', 'profiles', 'events', 'activity_plans', 'packing_lists',
        'packing_items', 'drivers_lists', 'entity_permissions', 'entity_admin_assignments']);
    return snapshotMigrationDatabase(runner, name => name.toLowerCase().startsWith('permission_') || sentinels.has(name));
}

/** Extra fixture references inherit the actual Profile key instead of assuming a native UUID column. */
async function addFutureProfileReference(table: string, name: string, index: string, constraint: string,
    onDelete: TableForeignKey['onDelete']): Promise<void> {
    const column = (await runner.getTable('profiles'))!.findColumnByName('id')!.clone();
    column.name = name;
    column.isPrimary = false;
    column.isUnique = false;
    column.isGenerated = false;
    column.generationStrategy = undefined;
    column.default = undefined;
    column.isNullable = true;
    await runner.addColumn(table, column);
    await runner.createIndex(table, new TableIndex({name: index, columnNames: [name]}));
    await runner.createForeignKey(table, new TableForeignKey({name: constraint, columnNames: [name],
        referencedTableName: 'profiles', referencedColumnNames: ['id'], onDelete, onUpdate: 'CASCADE'}));
}

/** Source grants, item content and attachment references survive every additive rehearsal unchanged. */
async function expectLegacyPreserved() {
    expect(await AppDataSource.getRepository(PackingList).findOneByOrFail({id: rootId}))
        .toMatchObject({ownerId, title: 'Existing permission root', headerImg: 'uploads/headerImgs/preserved.png'});
    expect(await AppDataSource.getRepository(PackingItem).findOneByOrFail({id: itemId}))
        .toMatchObject({title: 'Existing item', description: 'Exact stored source content'});
    expect(await predecessor.getRepository(EntityPermissions).findOneByOrFail({entityId: rootId, audience: 'public'}))
        .toMatchObject({id: 7001, entityType: 'packing', perms: 123});
    expect(await predecessor.getRepository(EntityAdminAssignment).findOneByOrFail({entityId: rootId}))
        .toMatchObject({id: 7001, profileId: ownerId, perms: 456, createdBy: 42});
}

// Complete database snapshots plus real CREATE/ALTER work exceed unit-test deadlines on this
// Windows/MariaDB fixture. Explicit bounded budgets do not cancel or suppress failed assertions.

/**
 * Inspect bootstrap/retry compatibility and strict no-loss reversal against real normalized storage and retained
 * legacy sentinels.
 */
describe('final direct permission migration', {timeout: 60_000}, () => {

    /** Initialize the guarded schema and retained business/legacy-grant fixtures through tracked setup. */
    beforeAll(async () => {
        await drainIntegrationDatabaseFixtures();

        /**
         * Acquire the admitted runner and persist actual owner/root/item/source evidence before migration behavior
         * starts.
         */
        await withIntegrationDatabaseFixture(async function prepareOwnedFixture() {

            // The synchronized fixture supplies the receiving schema. Historical rows use a separate
            // fixture mapping on that same checked database before the actual migration runner starts.
            await initializeIntegrationDatabase();
            predecessor = await openPredecessorPermissionDataSource();
            await createPredecessorPermissionTables(predecessor);
            ownsPredecessorTables = true;
            runner = AppDataSource.createQueryRunner();
            await runner.connect();
            ownerId = (await persistIntegrationProfile()).id;
            const event = await AppDataSource.getRepository(Event).save({
                id: randomUUID(), owner: {id: ownerId}, title: 'Existing Event relationship',
                startDate: '2027-06-01', endDate: '2027-06-03',
            });
            const root = await AppDataSource.getRepository(PackingList).save({
                id: randomUUID(), owner: {id: ownerId}, title: 'Existing permission root',
                headerImg: 'uploads/headerImgs/preserved.png', event: {id: event.id},
            });
            await AppDataSource.getRepository(DriversList).save({
                id: randomUUID(), owner: {id: ownerId}, title: 'Existing Drivers root', event: {id: event.id},
            });
            await AppDataSource.getRepository(ActivityPlan).save({
                id: randomUUID(), owner: {id: ownerId}, title: 'Existing Activity root', event: {id: event.id},
                startDate: '2027-06-01', endDate: '2027-06-03',
            });
            rootId = root.id;
            const item = await AppDataSource.getRepository(PackingItem).save(createPackingItemEntity({
                entity: root, title: 'Existing item', description: 'Exact stored source content',
            }));
            itemId = item.id;
            await predecessor.getRepository(EntityPermissions).save({id: 7001,
                entityType: 'packing', entityId: root.id, audience: 'public', perms: 123});
            await predecessor.getRepository(EntityAdminAssignment).save({id: 7001,
                entityType: 'packing', entityId: root.id, profile: {id: ownerId}, perms: 456, createdBy: 42});

        })();
    }, 300_000);

    beforeEach(drainIntegrationDatabaseFixtures, 300_000);
    afterEach(drainIntegrationDatabaseFixtures);

    /** Drain migration work, then release both schema owners and only the tables created for this fixture. */
    afterAll(async () => {
        await drainIntegrationDatabaseFixtures();
        try {
            if (runner && !runner.isReleased) await runner.release();
            if (ownsPredecessorTables) await dropPredecessorPermissionTables(predecessor);
        } finally {
            try { if (predecessor?.isInitialized) await predecessor.destroy(); }
            finally { await closeIntegrationDatabase(); }
        }
    }, 300_000);

    /**
     * Compare synchronized metadata with real creation over a populated legacy predecessor, retaining complete
     * unrelated schema and rows.
     */
    it('[mysql] accepts synchronized bootstrap and upgrades the populated preceding schema to equivalent real constraints', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        const synchronized = await permissionSchema();
        const synchronizedDefinitions = await snapshotMigrationDatabase(runner, table => permissionTables.includes(table));
        const existing = await existingDatabaseSnapshot();
        await migration.up(runner);
        await migration.up(runner);
        expect(await permissionSchema()).toEqual(synchronized);
        expect(await existingDatabaseSnapshot()).toEqual(existing);

        // Explicit fixture preparation removes only empty new tables. Source policies/business rows remain,
        // creating a populated predecessor before actual migration SQL rebuilds the feature.
        await removeEmptyPermissionTables();
        for (const name of permissionTables) expect(await runner.hasTable(name)).toBe(false);
        expect(await existingDatabaseSnapshot()).toEqual(existing);
        try {
            await migration.up(runner);
            expect(await permissionSchema()).toEqual(synchronized);
            expect(await snapshotMigrationDatabase(runner, table => permissionTables.includes(table))).toEqual(synchronizedDefinitions);
            expect(await existingDatabaseSnapshot()).toEqual(existing);
            await expectLegacyPreserved();
            await migration.up(runner);
            expect(await permissionSchema()).toEqual(synchronized);
            expect(await existingDatabaseSnapshot()).toEqual(existing);
        } finally {
            await migration.up(runner);
        }
    }), 120_000);

    /**
     * Remove only the final dependent table and require retry to reconstruct that missing suffix without rewriting
     * surviving evidence.
     */
    it('recovers an interrupted additive application without rewriting surviving tables or source rows', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        const complete = await permissionSchema();

        // A final dependent table can be absent after DDL implicitly commits earlier statements.
        // Reapplication must create only that missing table and retain the already-created schema.
        await runner.query('DROP TABLE `permission_link_pairs`');
        await migration.up(runner);
        expect(await permissionSchema()).toEqual(complete);
        await expectLegacyPreserved();
    }));

    /**
     * Inspect actual compact policy columns, ordered tuple primary keys and byte-key storage rather than scalar
     * decision tables.
     */
    it('[mysql] creates compact policy columns and exact UTF-8 binary pair keys without scalar decision tables', withIntegrationDatabaseFixture(async function ownedMigrationCase() {

        // Physical key order and tracking belong to this real migration
        // golden; pure prototype inheritance is checked without a connection
        // by permission-storage-metadata.spec.ts.
        const tupleKeys = new Map([
            ['permission_group_members', ['group_id', 'profile_id']],
            ['permission_acceptances', ['resource_type', 'resource_id', 'capability', 'responsibility']],
            ['permission_link_pairs', ['link_id', 'capability', 'responsibility']],
        ]);
        for (const [name, keys] of tupleKeys) {
            const table = (await runner.getTable(name))!;
            expect(table.primaryColumns).toHaveLength(keys.length);
            expect(new Set(table.primaryColumns.map(column => column.name))).toEqual(new Set(keys));
            expect(await readPrimaryKeyColumns(runner, name)).toEqual(keys);
            expect(table.findColumnByName('id')).toBeUndefined();
            expect(table.findColumnByName('created_at')).toMatchObject({type: 'timestamp', precision: 6, isNullable: false});
            expect(table.findColumnByName('updated_at')).toMatchObject({type: 'timestamp', precision: 6, isNullable: false,
                onUpdate: 'CURRENT_TIMESTAMP(6)'});
        }
        expect(await runner.hasTable('permission_associations')).toBe(false);
        expect(await runner.hasTable('permission_policies')).toBe(false);
        for (const name of ['permission_personal_policies', 'permission_audience_policies', 'permission_groups']) {
            const table = (await runner.getTable(name))!;
            const canonical = table.findColumnByName('policy_json')!;
            expect(canonical.isNullable).toBe(false);
            expect(['json', 'longtext']).toContain(canonical.type);
            expect(table.findColumnByName('policy_layout')).toMatchObject({type: 'varchar', length: '64', isNullable: false});
            for (const column of ['policy_allow', 'policy_deny']) {
                expect(table.findColumnByName(column)).toMatchObject({type: 'longblob', isNullable: false});
            }
            expect(table.columns.some(column => /^(allow|deny)_\d+$/.test(column.name))).toBe(false);
        }
        for (const name of ['permission_acceptances', 'permission_link_pairs']) {
            const table = (await runner.getTable(name))!;
            expect(table.findColumnByName('capability')).toMatchObject({type: 'varbinary', length: '384'});
            expect(table.findColumnByName('responsibility')).toMatchObject({type: 'varbinary', length: '96'});
        }
        for (const name of ['permission_personal_decisions', 'permission_audience_decisions', 'permission_group_decisions']) {
            expect(await runner.hasTable(name)).toBe(false);
        }
    }));

    /** Native integer literal defaults retain their actual meaning across driver quoting without migration-owned writes. */
    it('[mysql] accepts actual equivalent quoted link defaults without altering source rows or schema', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        const remaining = await fixtureColumnDefinition('permission_links', 'remaining_uses');
        const revoked = await fixtureColumnDefinition('permission_links', 'revoked');
        await runner.query("ALTER TABLE permission_links ALTER COLUMN remaining_uses SET DEFAULT '1', ALTER COLUMN revoked SET DEFAULT '0'");
        const before = await permissionFixtureSnapshot();
        const queries = vi.spyOn(runner, 'query');
        try {
            await migration.up(runner);
            expect(queries.mock.calls.filter(([sql]) => /^\s*(?:CREATE|ALTER|DROP|UPDATE|INSERT|DELETE)\s/iu.test(sql))).toEqual([]);
            expect(await permissionFixtureSnapshot()).toEqual(before);
        } finally {
            queries.mockRestore();
            await runner.query(`ALTER TABLE permission_links MODIFY ${remaining}, MODIFY ${revoked}`);
        }
    }));

    /** Real changed defaults must refuse the entire operation before repairing another missing permission table. */
    it.each([
        {case: 'zero finite-use default', table: 'permission_links', column: 'remaining_uses',
            alter: 'ALTER TABLE permission_links ALTER COLUMN remaining_uses SET DEFAULT 0'},
        {case: 'absent finite-use default', table: 'permission_links', column: 'remaining_uses',
            alter: 'ALTER TABLE permission_links ALTER COLUMN remaining_uses DROP DEFAULT'},
        {case: 'revoked-by-default links', table: 'permission_links', column: 'revoked',
            alter: 'ALTER TABLE permission_links ALTER COLUMN revoked SET DEFAULT 1'},
        {case: 'constant tracking timestamp', table: 'permission_groups', column: 'created_at',
            constant: '2026-01-01 00:00:00.000000'},
    ])('[mysql] refuses actual $case before creating a missing target', withIntegrationDatabaseFixture(async function ownedMigrationCase({table, column, alter, constant}) {
        const definition = await fixtureColumnDefinition(table, column);
        const queries = vi.spyOn(runner, 'query');
        try {
            if (alter) await runner.query(alter);
            else {
                // MariaDB can leave this TIMESTAMP unchanged after ALTER COLUMN SET DEFAULT.
                // Modify only the default within its captured native definition and prove both physical/ORM premises.
                const changed = definition.replace(/DEFAULT CURRENT_TIMESTAMP\(6\)/iu, `DEFAULT '${constant!}'`);
                expect(changed).not.toBe(definition);
                await runner.query(`ALTER TABLE \`${table}\` MODIFY ${changed}`);
                expect(await fixtureColumnDefinition(table, column)).toBe(changed);
                const [physical] = await runner.query(`SELECT COLUMN_DEFAULT AS defaultValue FROM information_schema.COLUMNS
                    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`, [table, column]) as Array<Record<string, string>>;
                const defaults = [constant, `'${constant!}'`];
                expect(defaults).toContain(physical!.defaultValue);
                expect(defaults).toContain((await runner.getTable(table))!.findColumnByName(column)!.default);
            }
            await runner.query('DROP TABLE permission_link_pairs');
            const before = await permissionFixtureSnapshot();
            queries.mockClear();
            await expect(migration.up(runner)).rejects.toThrow(`Incompatible existing permission column ${table}.${column}`);
            expect(queries.mock.calls.filter(([sql]) => /^\s*(?:CREATE|ALTER|DROP|UPDATE|INSERT|DELETE)\s/iu.test(sql))).toEqual([]);
            expect(await runner.hasTable('permission_link_pairs')).toBe(false);
            expect(await permissionFixtureSnapshot()).toEqual(before);
            await expectLegacyPreserved();
        } finally {
            queries.mockRestore();
            await runner.query(`ALTER TABLE \`${table}\` MODIFY ${definition}`);
            await migration.up(runner);
        }
    }));

    /** Physical column display order may differ while the resource-first composite PRIMARY ordinals retain their contract. */
    it('[mysql] accepts real reordered columns while preserving physical composite primary-key order and source rows', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        const acceptance = await fixtureColumnDefinition('permission_acceptances', 'capability');
        const linkPair = await fixtureColumnDefinition('permission_link_pairs', 'responsibility');
        const primaryBefore = [await readPrimaryKeyColumns(runner, 'permission_acceptances'), await readPrimaryKeyColumns(runner, 'permission_link_pairs')];
        await runner.query(`ALTER TABLE permission_acceptances MODIFY ${acceptance} FIRST`);
        await runner.query(`ALTER TABLE permission_link_pairs MODIFY ${linkPair} FIRST`);
        const before = await permissionFixtureSnapshot();
        try {
            expect(await runner.query(`SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'permission_acceptances' AND ORDINAL_POSITION = 1`))
                .toEqual([{name: 'capability'}]);
            expect(await runner.query(`SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'permission_link_pairs' AND ORDINAL_POSITION = 1`))
                .toEqual([{name: 'responsibility'}]);
            await migration.up(runner);
            expect([await readPrimaryKeyColumns(runner, 'permission_acceptances'), await readPrimaryKeyColumns(runner, 'permission_link_pairs')]).toEqual(primaryBefore);
            expect(await permissionFixtureSnapshot()).toEqual(before);
        } finally {
            await runner.query(`ALTER TABLE permission_acceptances MODIFY ${acceptance} AFTER resource_id`);
            await runner.query(`ALTER TABLE permission_link_pairs MODIFY ${linkPair} AFTER capability`);
        }
    }));

    /** Key member sets and physical ordinals must both match before a missing suffix table can be created. */
    it.each([
        {case: 'reordered', columns: 'capability, resource_id, resource_type, responsibility'},
        {case: 'missing', columns: 'resource_type, resource_id, responsibility'},
        {case: 'additional', columns: 'resource_type, resource_id, capability, responsibility, created_at'},
    ])('[mysql] refuses an actual $case primary-key component contract before creating a missing target', withIntegrationDatabaseFixture(async function ownedMigrationCase({columns}) {
        await runner.query(`ALTER TABLE permission_acceptances DROP PRIMARY KEY, ADD PRIMARY KEY (${columns})`);
        await runner.query('DROP TABLE permission_link_pairs');
        const before = await permissionFixtureSnapshot();
        const queries = vi.spyOn(runner, 'query');
        try {
            await expect(migration.up(runner)).rejects.toThrow('Incompatible existing permission table permission_acceptances');
            expect(queries.mock.calls.filter(([sql]) => /^\s*(?:CREATE|ALTER|DROP|UPDATE|INSERT|DELETE)\s/iu.test(sql))).toEqual([]);
            expect(await runner.hasTable('permission_link_pairs')).toBe(false);
            expect(await permissionFixtureSnapshot()).toEqual(before);
            await expectLegacyPreserved();
        } finally {
            queries.mockRestore();
            await runner.query('ALTER TABLE permission_acceptances DROP PRIMARY KEY, ADD PRIMARY KEY (resource_type, resource_id, capability, responsibility)');
            await migration.up(runner);
        }
    }));

    /**
     * Persist trailing-space and additional-responsibility byte identities separately, retain them on retry and
     * preserve them through universal reversal refusal.
     */
    it('preserves distinct trailing-space and additional responsibility identities in the real tuple primary key', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        const pairs = [['future.capability', 'review'], ['future.capability ', 'review'],
        ['future.capability', 'review '], ['future.capability', '第五责任']] as const;
        try {
            for (const [capability, responsibility] of pairs) {
                await runner.query('INSERT INTO permission_acceptances (resource_type, resource_id, capability, responsibility) VALUES (?, ?, ?, ?)',
                    ['packing', rootId, Buffer.from(capability, 'utf8'), Buffer.from(responsibility, 'utf8')]);
            }
            const stored = await runner.query('SELECT capability, responsibility FROM permission_acceptances WHERE resource_id = ?', [rootId]);
            expect(stored).toHaveLength(pairs.length);
            expect(stored).toEqual(expect.arrayContaining(pairs.map(([capability, responsibility]) => ({
                capability: Buffer.from(capability, 'utf8'), responsibility: Buffer.from(responsibility, 'utf8'),
            }))));
            const before = await permissionFixtureSnapshot();
            await migration.up(runner);
            expect(await permissionFixtureSnapshot()).toEqual(before);
            await expect(migration.down(runner)).rejects.toThrow('original schema');
            expect(await permissionFixtureSnapshot()).toEqual(before);
        } finally {
            await runner.query('DELETE FROM permission_acceptances WHERE resource_id = ?', [rootId]);
        }
    }));

    /**
     * Create a same-named CHECK on another table and verify it cannot become owned JSON validity evidence.
     */
    it('[mysql] keeps JSON check ownership separate from an unrelated table with the same constraint name', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        await runner.query(`CREATE TABLE permission_json_check_peer (id int NOT NULL,
                CONSTRAINT policy_json CHECK (id > 0)) ENGINE=InnoDB`);
        try {
            const before = await permissionFixtureSnapshot();
            await migration.up(runner);
            expect(await permissionFixtureSnapshot()).toEqual(before);
            await removeEmptyPermissionTables();
            expect(await runner.hasTable('permission_json_check_peer')).toBe(true);
            await migration.up(runner);
        } finally {
            await runner.query('DROP TABLE permission_json_check_peer');
            await migration.up(runner);
        }
    }));

    /**
     * Make definition reads unavailable after owned CHECKs disappear and require creation without querying nonexistent definitions.
     */
    it('creates the real schema without querying unavailable definitions when no owned CHECK exists', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        const complete = await permissionSchema();
        const realQuery = runner.query.bind(runner);
        let definitionsUnavailable = false;
        let definitionReads = 0;
        const observer = vi.spyOn(runner, 'query').mockImplementation(async (...args: Parameters<typeof runner.query>) => {

            /**
             * Delegate real SQL except for deliberately unavailable CHECK-definition reads, counting any forbidden
             * read.
             */
            if (definitionsUnavailable && args[0].includes('information_schema.CHECK_CONSTRAINTS')) {
                definitionReads++;
                throw new Error('CHECK definitions are unavailable in this fixture');
            }
            const result = await realQuery(...args);
            if (args[0].startsWith('CREATE TABLE `permission_')) definitionsUnavailable = false;
            return result;
        });
        try {
            await removeEmptyPermissionTables();
            const before = await existingDatabaseSnapshot();
            definitionsUnavailable = true;

            // With the real permission tables absent, preflight must use actual ownership discovery
            // without requiring unavailable definitions. Reversal separately refuses without reading them.
            await removeEmptyPermissionTables();
            await migration.up(runner);
            expect(definitionReads).toBe(0);
            expect(await permissionSchema()).toEqual(complete);
            expect(await existingDatabaseSnapshot()).toEqual(before);
            await expectLegacyPreserved();
        } finally {
            observer.mockRestore();
            await migration.up(runner);
        }
    }));

    /**
     * Retain a real owned CHECK but remove/blank/fail its definition evidence; upgrade must refuse before DDL.
     * Reversal independently refuses before reading that evidence.
     */
    it.each(['unavailable', 'missing', 'empty'] as const)
        ('refuses %s definitions for a real CHECK before any DDL and preserves the retained schema', withIntegrationDatabaseFixture(async function ownedMigrationCase(mode) {
            const realQuery = runner.query.bind(runner);
            const unavailable = new Error('CHECK definitions are unavailable in this fixture');
            const ddl: string[] = [];
            let inspectDefinitions = false;
            let checkCreated = false;
            let definitionReads = 0;
            const observer = vi.spyOn(runner, 'query').mockImplementation(async (...args: Parameters<typeof runner.query>) => {

                /**
                 * Observe DDL during inspection and substitute only selected CHECK-definition evidence while other
                 * SQL remains real.
                 */
                if (inspectDefinitions && /^\s*(?:CREATE|ALTER|DROP)\s/i.test(args[0])) ddl.push(args[0]);
                if (inspectDefinitions && args[0].includes('information_schema.CHECK_CONSTRAINTS')) {
                    definitionReads++;
                    if (mode === 'unavailable') throw unavailable;
                    if (mode === 'missing') return [];
                    const rows: MigrationCheckMetadata[] = await realQuery(...args);
                    return rows.map(row => ({...row, CHECK_CLAUSE: ' \t\n'}));
                }
                return realQuery(...args);
            });
            try {
                await runner.query('ALTER TABLE `permission_groups` ADD CONSTRAINT `ck_permission_metadata_probe` CHECK (CHAR_LENGTH(`name`) > 2)');
                checkCreated = true;
                await runner.query('DROP TABLE `permission_link_pairs`');
                const before = await permissionFixtureSnapshot();
                inspectDefinitions = true;
                if (mode === 'unavailable') {
                    await expect(migration.up(runner)).rejects.toBe(unavailable);
                    await expect(migration.down(runner)).rejects.toThrow('original schema');
                } else {
                    await expect(migration.up(runner)).rejects.toThrow('Incomplete permission CHECK definition');
                    await expect(migration.down(runner)).rejects.toThrow('original schema');
                }
                expect(definitionReads).toBe(1);
                expect(ddl).toEqual([]);
                expect(await permissionFixtureSnapshot()).toEqual(before);
                expect(await runner.hasTable('permission_link_pairs')).toBe(false);
            } finally {
                observer.mockRestore();
                if (checkCreated) await runner.query('ALTER TABLE `permission_groups` DROP CONSTRAINT `ck_permission_metadata_probe`');
                await migration.up(runner);
            }
        }));

    /**
     * Remove actual canonical JSON validity and retain another table’s valid CHECK to require owner-specific
     * refusal.
     */
    it('refuses unchecked canonical text instead of borrowing another table\'s JSON validity proof', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        const groups = (await runner.getTable('permission_groups'))!.clone();
        const canonical = groups.findColumnByName('policy_json')!;
        canonical.type = 'longtext';
        canonical.charset = 'utf8mb4';
        canonical.collation = 'utf8mb4_bin';
        groups.checks = [];
        await runner.dropTable('permission_group_members');
        await runner.dropTable('permission_groups');
        await runner.createTable(groups);
        await runner.query(`CREATE TABLE permission_json_check_peer (policy_json longtext,
                CONSTRAINT peer_json_validity CHECK (JSON_VALID(policy_json))) ENGINE=InnoDB`);
        try {
            const before = await permissionFixtureSnapshot();
            await expect(migration.up(runner)).rejects.toThrow('permission_groups.policy_json');
            await expect(migration.down(runner)).rejects.toThrow('original schema');
            expect(await permissionFixtureSnapshot()).toEqual(before);
            expect(await runner.hasTable('permission_group_members')).toBe(false);
        } finally {
            await runner.query('DROP TABLE permission_json_check_peer');
            if (await runner.hasTable('permission_groups')) await runner.dropTable('permission_groups');
            await migration.up(runner);
        }
    }));

    /**
     * Retain independent later ordinary-index and nullable-column additions on upgrade while refusing destructive
     * reversal.
     */
    it('permits harmless future schema additions during historical bootstrap without discarding them', withIntegrationDatabaseFixture(async function ownedMigrationCase() {

        // First isolate the ordinary-index-only refusal; another future
        // column must not become an accidental cause for that oracle.
        await runner.query('CREATE INDEX idx_permission_group_future_name ON permission_groups (name)');
        try {
            const before = await permissionFixtureSnapshot();
            await migration.up(runner);
            await expect(migration.down(runner)).rejects.toThrow();
            expect(await permissionFixtureSnapshot()).toEqual(before);
        } finally {
            await runner.query('DROP INDEX idx_permission_group_future_name ON permission_groups');
        }

        // A frozen historical migration must also accept a later entity schema at fresh bootstrap.
        await runner.query('ALTER TABLE `permission_groups` ADD COLUMN `future_description` varchar(64) NULL');
        await runner.query('CREATE INDEX `idx_permission_groups_future_description` ON `permission_groups` (`future_description`)');
        try {
            const before = await permissionFixtureSnapshot();
            await migration.up(runner);
            expect(await permissionFixtureSnapshot()).toEqual(before);

            // Down must not silently discard even a later nullable column/index.
            await expect(migration.down(runner)).rejects.toThrow();
            expect(await permissionFixtureSnapshot()).toEqual(before);
        } finally {
            await runner.query('ALTER TABLE `permission_groups` DROP INDEX `idx_permission_groups_future_description`');
            await runner.query('ALTER TABLE `permission_groups` DROP COLUMN `future_description`');
        }
    }));

    /**
     * Persist a later nullable Profile relation and retain its definition/data on upgrade plus refused reversal.
     */
    it('preserves a future-only nullable FK and its saved data while refusing destructive down', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        await addFutureProfileReference('permission_groups', 'future_profile_id', 'idx_permission_groups_future_profile',
            'fk_permission_groups_future_profile', 'SET NULL');
        const groupId = randomUUID();
        const data = inlinePolicyData('packing');
        try {
            await runner.query(`INSERT INTO permission_groups (id, resource_type, resource_id, name, future_profile_id,
                    policy_json, policy_layout, policy_allow, policy_deny) VALUES (?, 'packing', ?, 'Future-owned FK evidence', ?, ?, ?, ?, ?)`,
                [groupId, rootId, ownerId, JSON.stringify(data.canonical), data.layout, data.allow, data.deny]);
            const before = await permissionFixtureSnapshot();
            await migration.up(runner);
            expect(await permissionFixtureSnapshot()).toEqual(before);
            await expect(migration.down(runner)).rejects.toThrow();
            expect(await permissionFixtureSnapshot()).toEqual(before);
        } finally {
            await runner.query('DELETE FROM permission_groups WHERE id = ?', [groupId]);
            await runner.query(`ALTER TABLE permission_groups DROP FOREIGN KEY fk_permission_groups_future_profile,
                    DROP INDEX idx_permission_groups_future_profile, DROP COLUMN future_profile_id`);
        }
    }));

    /** Install a creator-lifetime FK on an owned link field and refuse before filling any missing target. */
    it('refuses a creator-lifecycle FK on an owned link column before creating any missing target', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        await runner.query(`ALTER TABLE permission_links ADD INDEX idx_forbidden_creator (issuer_profile_id),
                ADD CONSTRAINT fk_forbidden_creator FOREIGN KEY (issuer_profile_id)
                    REFERENCES profiles(id) ON DELETE CASCADE ON UPDATE CASCADE`);
        try {
            const complete = await permissionFixtureSnapshot();
            await expect(migration.down(runner)).rejects.toThrow();
            expect(await permissionFixtureSnapshot()).toEqual(complete);
            await runner.query('DROP TABLE permission_link_pairs');
            const interrupted = await permissionFixtureSnapshot();
            await expect(migration.up(runner)).rejects.toThrow();
            expect(await permissionFixtureSnapshot()).toEqual(interrupted);
            expect(await runner.hasTable('permission_link_pairs')).toBe(false);
            await expectLegacyPreserved();
        } finally {
            await runner.query(`ALTER TABLE permission_links DROP FOREIGN KEY fk_forbidden_creator,
                    DROP INDEX idx_forbidden_creator`);
            await migration.up(runner);
        }
    }));

    /**
     * Install a later creator cascade, retain saved fixed operations and refuse before recreating a deliberately
     * absent target.
     */
    it('refuses a future-column creator cascade before creating a missing target and preserves saved fixed operations', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        await addFutureProfileReference('permission_links', 'future_creator_profile_id', 'idx_future_link_creator',
            'fk_future_link_creator', 'CASCADE');
        const linkId = randomUUID();
        try {
            await runner.query(`INSERT INTO permission_links
                    (id, resource_type, resource_id, issuer_profile_id, token, future_creator_profile_id)
                    VALUES (?, 'packing', ?, ?, ?, ?)`, [linkId, rootId, ownerId, generateUniqueToken(), ownerId]);
            await runner.query(`INSERT INTO permission_link_pairs (link_id, capability, responsibility)
                    VALUES (?, 'resource.read', 'use')`, [linkId]);
            await runner.query('DROP TABLE permission_acceptances');
            const before = await permissionFixtureSnapshot();
            await expect(migration.up(runner)).rejects.toThrow();
            expect(await permissionFixtureSnapshot()).toEqual(before);
            expect(await runner.hasTable('permission_acceptances')).toBe(false);
            expect(await runner.query('SELECT capability, responsibility FROM permission_link_pairs WHERE link_id = ?', [linkId]))
                .toEqual([{capability: Buffer.from('resource.read'), responsibility: Buffer.from('use')}]);
            await expectLegacyPreserved();
        } finally {
            await runner.query('DELETE FROM permission_links WHERE id = ?', [linkId]);
            await runner.query(`ALTER TABLE permission_links DROP FOREIGN KEY fk_future_link_creator,
                    DROP INDEX idx_future_link_creator, DROP COLUMN future_creator_profile_id`);
            await migration.up(runner);
        }
    }));

    /**
     * Add restrictive owned-column uniqueness and require refusal before any missing normalized table is created.
     */
    it.each([{table: 'permission_groups', column: 'name'}, {table: 'permission_links', column: 'issuer_profile_id'}])(
        'refuses an extra unique key on $table ($column) before any missing target CREATE', withIntegrationDatabaseFixture(async function ownedMigrationCase({table, column}) {
            await runner.query(`ALTER TABLE ${table} ADD UNIQUE INDEX idx_forbidden_owned_unique (${column})`);
            const id = randomUUID();
            try {
                if (table === 'permission_groups') {
                    const data = inlinePolicyData('packing');
                    await runner.query(`INSERT INTO permission_groups (id, resource_type, resource_id, name,
                            policy_json, policy_layout, policy_allow, policy_deny) VALUES (?, 'packing', ?, 'Existing independent group', ?, ?, ?, ?)`,
                        [id, rootId, JSON.stringify(data.canonical), data.layout, data.allow, data.deny]);
                } else {
                    await runner.query(`INSERT INTO permission_links (id, resource_type, resource_id, issuer_profile_id, token)
                            VALUES (?, 'packing', ?, ?, ?)`, [id, rootId, ownerId, generateUniqueToken()]);
                    await runner.query(`INSERT INTO permission_link_pairs (link_id, capability, responsibility)
                            VALUES (?, 'resource.read', 'use')`, [id]);
                }
                await runner.query('DROP TABLE permission_acceptances');
                const before = await permissionFixtureSnapshot();
                await expect(migration.up(runner)).rejects.toThrow();
                expect(await permissionFixtureSnapshot()).toEqual(before);
                expect(await runner.hasTable('permission_acceptances')).toBe(false);
                await expectLegacyPreserved();
            } finally {
                await runner.query(`DELETE FROM ${table} WHERE id = ?`, [id]);
                await runner.query(`ALTER TABLE ${table} DROP INDEX idx_forbidden_owned_unique`);
                await migration.up(runner);
            }
        }));

    /**
     * Retain a redundant full-identity unique key and saved Group on upgrade while refusing to discard future
     * structure.
     */
    it('preserves a redundant owned-column unique key without discarding future schema or data', withIntegrationDatabaseFixture(async function ownedMigrationCase() {

        // Including the full existing primary key adds no restriction to independently
        // named groups. This differs from an unapproved global UNIQUE(name).
        await runner.query('ALTER TABLE permission_groups ADD UNIQUE INDEX idx_redundant_group_identity (id, name)');
        const groupId = randomUUID();
        const data = inlinePolicyData('packing');
        try {
            await runner.query(`INSERT INTO permission_groups (id, resource_type, resource_id, name,
                    policy_json, policy_layout, policy_allow, policy_deny) VALUES (?, 'packing', ?, 'Redundant uniqueness evidence', ?, ?, ?, ?)`,
                [groupId, rootId, JSON.stringify(data.canonical), data.layout, data.allow, data.deny]);
            const before = await permissionFixtureSnapshot();
            await migration.up(runner);
            expect(await permissionFixtureSnapshot()).toEqual(before);
            await expect(migration.down(runner)).rejects.toThrow();
            expect(await permissionFixtureSnapshot()).toEqual(before);
        } finally {
            await runner.query('DELETE FROM permission_groups WHERE id = ?', [groupId]);
            await runner.query('ALTER TABLE permission_groups DROP INDEX idx_redundant_group_identity');
        }
    }));

    /**
     * Alter actual prefix/FULLTEXT/index components and require physical preflight refusal before creating another
     * target.
     */
    it.each([
        {case: 'required token index prefix',
            alter: 'ALTER TABLE permission_links DROP INDEX uk_permission_link_token, ADD UNIQUE INDEX uk_permission_link_token (token(1))',
            restore: 'ALTER TABLE permission_links DROP INDEX uk_permission_link_token, ADD UNIQUE INDEX uk_permission_link_token (token)'},
        {case: 'link-pair primary-key capability prefix',
            alter: 'ALTER TABLE permission_link_pairs DROP PRIMARY KEY, ADD PRIMARY KEY (link_id, capability(1), responsibility)',
            restore: 'ALTER TABLE permission_link_pairs DROP PRIMARY KEY, ADD PRIMARY KEY (link_id, capability, responsibility)'},
        {case: 'purported redundant subject uniqueness with a resource prefix',
            alter: 'ALTER TABLE permission_audience_policies ADD UNIQUE INDEX idx_forbidden_subject_prefix (resource_type, resource_id(1), audience)',
            restore: 'ALTER TABLE permission_audience_policies DROP INDEX idx_forbidden_subject_prefix'},
    ])('refuses physical $case before creating another missing target', withIntegrationDatabaseFixture(async function ownedMigrationCase({alter, restore}) {
        await runner.query(alter);
        try {
            await runner.query('DROP TABLE permission_acceptances');
            const before = await permissionFixtureSnapshot();
            await expect(migration.up(runner)).rejects.toThrow();
            expect(await permissionFixtureSnapshot()).toEqual(before);
            expect(await runner.hasTable('permission_acceptances')).toBe(false);
            await expectLegacyPreserved();
        } finally {
            await runner.query(restore);
            await migration.up(runner);
        }
    }));

    /** A real legacy FULLTEXT resource index has compatible text encodings; canonical ASCII cannot share that index with UTF-8 kinds. */
    it('refuses physical required resource index changed to FULLTEXT before creating another missing target', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        const originalDefinition = await fixtureColumnDefinition('permission_groups', 'resource_id');
        const original = await permissionFixtureSnapshot();
        const acceptance = original.find(table => table.name === 'permission_acceptances');
        expect(acceptance).toBeDefined();
        expect(acceptance!.rows).toEqual([]);
        expect(acceptance!.triggers).toEqual([]);
        const acceptanceStorage = (await getMigrationColumnStorage(runner, 'permission_acceptances', 'resource_type'))!;
        const defaults = await runner.query(`SELECT c.CHARACTER_SET_NAME AS characterSet, t.TABLE_COLLATION AS collation
            FROM information_schema.TABLES t JOIN information_schema.COLLATIONS c ON c.COLLATION_NAME = t.TABLE_COLLATION
            WHERE t.TABLE_SCHEMA = DATABASE() AND BINARY t.TABLE_NAME = BINARY ?`, ['permission_acceptances']) as Array<Pick<IdColumnMetadata, 'characterSet' | 'collation'>>;
        expect(defaults).toHaveLength(1);
        const acceptanceReplay = replayFixtureImplicitResourceType(acceptance!.definition, acceptanceStorage,
            defaults[0]!, runner.dataSource.options.type);
        const encoding = await getMigrationColumnEncoding(runner, 'permission_groups', 'resource_type');
        expect(encoding!.characterSet).toMatch(/^[A-Za-z0-9_]+$/u);
        expect(encoding!.collation).toMatch(/^[A-Za-z0-9_]+$/u);
        const legacyDefinition = originalDefinition.replace(/^`resource_id` varchar\(36\)(?: CHARACTER SET [A-Za-z0-9_]+)?(?: COLLATE [A-Za-z0-9_]+)?/u,
            `\`resource_id\` varchar(36) CHARACTER SET ${encoding!.characterSet} COLLATE ${encoding!.collation}`);
        expect(legacyDefinition).not.toBe(originalDefinition);
        let fulltextInstalled = false;
        try {
            // Matching native text encodings make the adverse index legal on both supported engines.
            // Keep the original attributes after its type/encoding prefix and restore its exact native clause below.
            await runner.query(`ALTER TABLE permission_groups MODIFY ${legacyDefinition}`);
            await runner.query('ALTER TABLE permission_groups DROP INDEX idx_permission_group_resource, ADD FULLTEXT INDEX idx_permission_group_resource (resource_type, resource_id)');
            fulltextInstalled = true;
            expect((await runner.getTable('permission_groups'))!.indices.find(index => index.name === 'idx_permission_group_resource')!.isFulltext).toBe(true);
            await runner.query('DROP TABLE permission_acceptances');
            const before = await permissionFixtureSnapshot();
            const queries = vi.spyOn(runner, 'query');
            try {
                await expect(migration.up(runner)).rejects.toThrow();
                expect(queries.mock.calls.filter(([sql]) => /^\s*(?:CREATE|ALTER|DROP|UPDATE|INSERT|DELETE)\s/iu.test(sql))).toEqual([]);
                expect(await permissionFixtureSnapshot()).toEqual(before);
                expect(await runner.hasTable('permission_acceptances')).toBe(false);
                await expectLegacyPreserved();
            } finally {
                queries.mockRestore();
            }
        } finally {
            if (fulltextInstalled) await runner.query('ALTER TABLE permission_groups DROP INDEX idx_permission_group_resource, ADD INDEX idx_permission_group_resource (resource_type, resource_id)');
            await runner.query(`ALTER TABLE permission_groups MODIFY ${originalDefinition}`);

            // Restore the captured empty predecessor exactly, including column order; migration bootstrap
            // equivalence does not promise the synchronized fixture's original physical display order.
            if (await runner.hasTable('permission_acceptances')) {
                expect(await runner.query('SELECT 1 FROM permission_acceptances LIMIT 1')).toEqual([]);
                await runner.query('DROP TABLE permission_acceptances');
            }
            await runner.query(acceptanceReplay);
            expect(await getMigrationColumnStorage(runner, 'permission_acceptances', 'resource_type')).toEqual(acceptanceStorage);
            expect(await fixtureColumnDefinition('permission_groups', 'resource_id')).toBe(originalDefinition);
            expect(await permissionFixtureSnapshot()).toEqual(original);
        }
    }));

    /**
     * Narrow an owned column and remove a dependent table to require refusal before repairing the missing suffix.
     */
    it('refuses incompatible owned columns before creating another missing table', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        await runner.query('ALTER TABLE `permission_groups` MODIFY COLUMN `name` varchar(64) NOT NULL');
        await runner.query('DROP TABLE `permission_link_pairs`');
        try {
            const before = await permissionFixtureSnapshot();
            await expect(migration.up(runner)).rejects.toThrow();
            expect(await permissionFixtureSnapshot()).toEqual(before);
            expect(await runner.hasTable('permission_link_pairs')).toBe(false);
        } finally {
            await runner.query('ALTER TABLE `permission_groups` MODIFY COLUMN `name` varchar(255) NOT NULL');
            await migration.up(runner);
        }
    }));

    /** Retain a later real CHECK/trigger on additive upgrade and through unconditional reversal refusal. */
    it.each(['check', 'trigger'] as const)('preserves a later %s on up and refuses destructive down', withIntegrationDatabaseFixture(async function ownedMigrationCase(kind) {

        // Up never writes existing rows or alters existing tables, so later current-schema
        // checks/triggers cannot be discarded or frozen out of historical fresh bootstrap.
        const create = kind === 'check'
            ? 'ALTER TABLE `permission_groups` ADD CONSTRAINT `ck_permission_group_unknown` CHECK (CHAR_LENGTH(`name`) > 2)'
            : 'CREATE TRIGGER `permission_group_unknown` BEFORE INSERT ON `permission_groups` FOR EACH ROW SET NEW.name = NEW.name';
        const remove = kind === 'check'
            ? 'ALTER TABLE `permission_groups` DROP CONSTRAINT `ck_permission_group_unknown`'
            : 'DROP TRIGGER `permission_group_unknown`';
        await runner.query(create);
        try {
            const before = await permissionFixtureSnapshot();
            await migration.up(runner);
            expect(await permissionFixtureSnapshot()).toEqual(before);
            await expect(migration.down(runner)).rejects.toThrow();
            expect(await permissionFixtureSnapshot()).toEqual(before);
        } finally {
            await runner.query(remove);
        }
    }));

    /**
     * Persist separate numeric policy namespaces with audit/creator fields and retain all evidence on retry and
     * refused reversal.
     */
    it('retains distinct numeric policy namespaces, tracking and attribution across retry and rollback refusal', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        const instant = new Date('2026-01-01T12:00:00.000Z');
        const data = inlinePolicyData('packing');
        await runner.query(`INSERT INTO permission_personal_policies
                (id, resource_type, resource_id, profile_id, created_by, created_at, updated_at, policy_json, policy_layout, policy_allow, policy_deny)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [7001, 'packing', rootId, ownerId, 42, instant, instant, JSON.stringify(data.canonical), data.layout, data.allow, data.deny]);
        await runner.query(`INSERT INTO permission_audience_policies
                (id, resource_type, resource_id, audience, created_at, updated_at, policy_json, policy_layout, policy_allow, policy_deny)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [7001, 'packing', rootId, 'profile', instant, instant, JSON.stringify(data.canonical), data.layout, data.allow, data.deny]);
        try {
            const before = await permissionFixtureSnapshot();
            await migration.up(runner);
            expect(await permissionFixtureSnapshot()).toEqual(before);
            expect(await runner.query('SELECT id, profile_id AS profileId, created_by AS createdBy, created_at AS createdAt, updated_at AS updatedAt FROM permission_personal_policies WHERE id = ?', [7001]))
                .toEqual([{id: 7001, profileId: ownerId, createdBy: 42, createdAt: instant, updatedAt: instant}]);
            expect(await runner.query('SELECT id, audience, created_at AS createdAt, updated_at AS updatedAt FROM permission_audience_policies WHERE id = ?', [7001]))
                .toEqual([{id: 7001, audience: 'profile', createdAt: instant, updatedAt: instant}]);

            // Policy rows retain identity/lifetime meaning; automatic reversal refuses without inspecting or deleting them.
            await expect(migration.down(runner)).rejects.toThrow();
            expect(await permissionFixtureSnapshot()).toEqual(before);
            await expectLegacyPreserved();
        } finally {
            await runner.query('DELETE FROM permission_personal_policies WHERE id = ?', [7001]);
            await runner.query('DELETE FROM permission_audience_policies WHERE id = ?', [7001]);
        }
    }));

    /**
     * Compare actual legacy Profile FK storage/actions while keeping fixed-link lifetime independent from its
     * issuer.
     */
    it('matches actual legacy Profile storage/actions and leaves link definitions independent from issuer lifetime', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        const baseline = (await runner.getTable('entity_admin_assignments'))!;
        const target = (await runner.getTable('permission_personal_policies'))!;
        const sourceColumn = baseline.findColumnByName('profile_id')!;
        const targetColumn = target.findColumnByName('profile_id')!;
        expect({type: targetColumn.type, length: targetColumn.length, charset: targetColumn.charset,
            collation: targetColumn.collation})
            .toEqual({type: sourceColumn.type, length: sourceColumn.length, charset: sourceColumn.charset,
                collation: sourceColumn.collation});
        expect(targetColumn.isNullable).toBe(false);
        expect(sourceColumn.isNullable).toBe(true);
        const baselineFk = baseline.foreignKeys.find(key => key.columnNames.includes('profile_id'))!;
        expect(target.foreignKeys.find(key => key.columnNames.includes('profile_id')))
            .toMatchObject({onDelete: baselineFk.onDelete, onUpdate: baselineFk.onUpdate,
                referencedTableName: baselineFk.referencedTableName, referencedColumnNames: baselineFk.referencedColumnNames});
        for (const name of ['permission_personal_policies', 'permission_audience_policies', 'permission_groups',
            'permission_acceptances', 'permission_links']) {
            expect((await runner.getTable(name))!.findColumnByName('resource_id'))
                .toMatchObject({type: 'varchar', length: '36', charset: 'ascii', collation: 'ascii_general_ci'});
        }
        expect((await runner.getTable('permission_links'))!.foreignKeys
            .some(key => key.columnNames.includes('issuer_profile_id'))).toBe(false);
    }));

    /**
     * Create a case-distinct external dependent under the required physical name mode and retain it when automatic
     * reversal refuses before inspecting that dependency.
     */
    it('retains a case-distinct external dependent when reversal refuses before schema inspection', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        const [{mode}] = await runner.query('SELECT @@lower_case_table_names AS mode') as Array<PermissionStorageMigrationMode>;
        expect(Number(mode), 'Case-sensitive migration coverage requires lower_case_table_names=0').toBe(0);

        // information_schema uses a case-insensitive text collation even when actual table
        // identities are case-sensitive. This companion must not be mistaken for our owner.
        const existing = await runner.query(`SELECT TABLE_NAME FROM information_schema.TABLES
                WHERE BINARY TABLE_SCHEMA = BINARY DATABASE() AND BINARY TABLE_NAME = BINARY ?`, ['Permission_Links']);
        expect(existing).toEqual([]);
        const id = (await runner.getTable('permission_groups'))!.findColumnByName('id')!;
        const columnType = fixtureUuidStorage(id);
        await runner.query(`CREATE TABLE \`Permission_Links\` (group_id ${columnType} NOT NULL,
                CONSTRAINT fk_case_only_external_group FOREIGN KEY (group_id) REFERENCES permission_groups (id)) ENGINE=InnoDB`);
        try {
            const before = await permissionFixtureSnapshot();
            await expect(migration.down(runner)).rejects.toThrow('original schema');
            expect(await permissionFixtureSnapshot()).toEqual(before);
        } finally {
            await runner.query('DROP TABLE \`Permission_Links\`');
        }
    }));

    /** Retain an uppercase-only physical lookalike while creating every actual canonical target owner. */
    it('keeps an uppercase-only lookalike distinct from the actual target owner during bootstrap', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        const [{mode}] = await runner.query('SELECT @@lower_case_table_names AS mode') as Array<PermissionStorageMigrationMode>;
        expect(Number(mode), 'Case-sensitive migration coverage requires lower_case_table_names=0').toBe(0);
        const existing = await runner.query(`SELECT TABLE_NAME FROM information_schema.TABLES
                WHERE BINARY TABLE_SCHEMA = BINARY DATABASE() AND BINARY TABLE_NAME = BINARY ?`, ['Permission_Links']);
        expect(existing).toEqual([]);

        // A structurally identical but differently named table is still another physical owner.
        const complete = await permissionSchema();
        await runner.query('CREATE TABLE `Permission_Links` LIKE `permission_links`');
        try {
            await removeEmptyPermissionTables();
            const before = await snapshotMigrationDatabase(runner);
            const lookup = await runner.getTable('permission_links');
            const [{count}] = await runner.query(`SELECT COUNT(*) AS count FROM information_schema.TABLES
                    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`, ['permission_links']) as Array<PermissionStorageMigrationCount>;
            expect(lookup).toBeUndefined();
            expect(Number(count)).toBe(0);

            // This actual lctn0 driver lookup distinguishes physical names, so bootstrap must
            // create every canonical owner and preserve the unrelated uppercase source.
            await migration.up(runner);
            for (const name of permissionTables) {
                const physical = await runner.query(`SELECT TABLE_NAME AS name FROM information_schema.TABLES
                        WHERE BINARY TABLE_SCHEMA = BINARY DATABASE() AND BINARY TABLE_NAME = BINARY ?`, [name]);
                expect(physical).toEqual([{name}]);
            }
            expect(await permissionSchema()).toEqual(complete);
            expect(await existingDatabaseSnapshot()).toEqual(before);
        } finally {
            await runner.query('DROP TABLE `Permission_Links`');
            await migration.up(runner);
        }
    }), 30_000);

    /**
     * Inject a real schema-name race after the first committed CREATE, inspect native failure/prefix preservation
     * and retry after scoped removal.
     */
    it('preserves evidence and recovers after an actual native DDL failure midway through the CREATE prefix', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        const complete = await permissionSchema();
        const sourceBefore = await existingDatabaseSnapshot();
        const profileId = (await runner.getTable('profiles'))!.findColumnByName('id')!;
        const columnType = fixtureUuidStorage(profileId);
        await removeEmptyPermissionTables();
        const realQuery = runner.query.bind(runner);
        let injected = false;

        // Insert a genuine metadata race only after the first real CREATE has committed.
        // No SQL result or error is fabricated: the database rejects the later duplicate FK name.

        /** Delegate real SQL and add the genuine FK-name collision only after the first target CREATE succeeds. */
        const observer = vi.spyOn(runner, 'query').mockImplementation(async (...args: Parameters<typeof runner.query>) => {
            const result = await realQuery(...args);
            if (!injected && args[0].startsWith('CREATE TABLE `permission_personal_policies`')) {
                injected = true;
                await realQuery(`CREATE TABLE permission_migration_late_collision (profile_id ${columnType} NULL,
                        CONSTRAINT fk_permission_member_group FOREIGN KEY (profile_id) REFERENCES profiles (id)) ENGINE=InnoDB`);
            }
            return result;
        });
        try {
            const failure = await migration.up(runner).catch((error: unknown) => error);
            expect(failure).toBeInstanceOf(QueryFailedError);
            if (!(failure instanceof QueryFailedError)) throw new Error('Expected the real foreign-key CREATE failure');
            expect(failure.query).toMatch(/^CREATE TABLE `permission_group_members` /);
            expect(failure.query).toContain('CONSTRAINT `fk_permission_member_group` FOREIGN KEY (`group_id`)');
            expect(failure.query).toContain('`permission_groups` (`id`)');
            expect(injected).toBe(true);
            expect(await runner.hasTable('permission_personal_policies')).toBe(true);
            expect(await runner.hasTable('permission_audience_policies')).toBe(true);
            expect(await runner.hasTable('permission_groups')).toBe(true);
            expect(await runner.hasTable('permission_group_members')).toBe(false);
            const after = (await existingDatabaseSnapshot()).filter(table => table.name !== 'permission_migration_late_collision');
            expect(after).toEqual(sourceBefore);
            await expectLegacyPreserved();
        } finally {
            observer.mockRestore();
            if (injected) await runner.query('DROP TABLE permission_migration_late_collision');
            await migration.up(runner);
        }
        expect(await permissionSchema()).toEqual(complete);
        expect(await existingDatabaseSnapshot()).toEqual(sourceBefore);
    }), 30_000);

    /** Alter actual Profile-FK actions and refuse before creating the missing dependent table. */
    it('refuses mismatched real Profile FK actions before creating a missing dependent table', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        const key = (await runner.getTable('permission_personal_policies'))!.foreignKeys
            .find(foreignKey => foreignKey.columnNames.includes('profile_id'))!;
        expect(key.name).toMatch(/^[a-zA-Z0-9_]+$/);
        await runner.query(`ALTER TABLE permission_personal_policies DROP FOREIGN KEY \`${key.name}\``);
        try {
            await runner.query(`ALTER TABLE permission_personal_policies
                    ADD CONSTRAINT \`${key.name}\` FOREIGN KEY (profile_id) REFERENCES profiles (id) ON DELETE CASCADE ON UPDATE RESTRICT`);
            await runner.query('DROP TABLE permission_link_pairs');
            const before = await permissionFixtureSnapshot();
            await expect(migration.up(runner)).rejects.toThrow('reference');
            expect(await permissionFixtureSnapshot()).toEqual(before);
        } finally {
            const current = (await runner.getTable('permission_personal_policies'))!.foreignKeys
                .find(foreignKey => foreignKey.columnNames.includes('profile_id'));
            if (current) await runner.query(`ALTER TABLE permission_personal_policies DROP FOREIGN KEY \`${current.name}\``);
            await runner.query(`ALTER TABLE permission_personal_policies
                    ADD CONSTRAINT \`${key.name}\` FOREIGN KEY (profile_id) REFERENCES profiles (id) ON DELETE CASCADE ON UPDATE CASCADE`);
            await migration.up(runner);
        }
    }));

    /**
     * Seed a real orphan while checks are temporarily disabled, restore checks and require preflight data validation
     * despite the declared FK.
     */
    it('detects existing orphan FK evidence even if a constraint was previously installed with checks disabled', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        const invalidProfileId = randomUUID();
        const data = inlinePolicyData('packing');
        try {

            // Restore this connection's checks before running the migration; only the intentional
            // historical fixture insertion bypasses them, leaving a real declared but violated FK.
            await runner.query('SET FOREIGN_KEY_CHECKS = 0');
            try {
                await runner.query(`INSERT INTO permission_personal_policies
                        (id, resource_type, resource_id, profile_id, created_by, policy_json, policy_layout, policy_allow, policy_deny)
                        VALUES (8001, 'packing', ?, ?, 42, ?, ?, ?, ?)`,
                    [rootId, invalidProfileId, JSON.stringify(data.canonical), data.layout, data.allow, data.deny]);
            } finally {
                await runner.query('SET FOREIGN_KEY_CHECKS = 1');
            }
            await runner.query('DROP TABLE permission_link_pairs');
            const before = await permissionFixtureSnapshot();
            const queries = vi.spyOn(runner, 'query');
            try {
                await expect(migration.up(runner)).rejects.toThrow('UUID migration refused orphaned UUID reference permission_personal_policies.profile_id');
                expect(queries.mock.calls.filter(([sql]) => /^\s*(?:CREATE|ALTER|DROP|UPDATE|INSERT|DELETE)\s/iu.test(sql))).toEqual([]);
                expect(await runner.hasTable('permission_link_pairs')).toBe(false);
                expect(await permissionFixtureSnapshot()).toEqual(before);
            } finally {
                queries.mockRestore();
            }
        } finally {
            await runner.query('SET FOREIGN_KEY_CHECKS = 1');
            await runner.query('DELETE FROM permission_personal_policies WHERE id = 8001');
            await migration.up(runner);
        }
    }));

    /** Occupy a required FK name in a foreign physical owner and refuse before target creation. */
    it('refuses a foreign owner occupying a required FK name before any target CREATE', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        const id = (await runner.getTable('profiles'))!.findColumnByName('id')!;
        const columnType = fixtureUuidStorage(id);
        await runner.query('DROP TABLE permission_link_pairs');
        await runner.query(`CREATE TABLE permission_migration_foreign_owner (profile_id ${columnType} NULL,
                CONSTRAINT fk_permission_pair_link FOREIGN KEY (profile_id) REFERENCES profiles (id)) ENGINE=InnoDB`);
        try {
            const before = await permissionFixtureSnapshot();
            await expect(migration.up(runner)).rejects.toThrow('fk_permission_pair_link');
            expect(await permissionFixtureSnapshot()).toEqual(before);
        } finally {
            await runner.query('DROP TABLE permission_migration_foreign_owner');
            await migration.up(runner);
        }
    }));

    /**
     * Reference an empty owned Group from an unrelated table and retain both through universal reversal refusal.
     */
    it('retains an ordinary external FK owner and empty normalized tables through universal reversal refusal', withIntegrationDatabaseFixture(async function ownedMigrationCase() {
        const id = (await runner.getTable('permission_groups'))!.findColumnByName('id')!;
        const columnType = fixtureUuidStorage(id);
        await runner.query(`CREATE TABLE permission_migration_external (group_id ${columnType} NOT NULL,
                CONSTRAINT fk_permission_migration_external_group FOREIGN KEY (group_id) REFERENCES permission_groups (id)) ENGINE=InnoDB`);
        try {
            const before = await permissionFixtureSnapshot();
            await expect(migration.down(runner)).rejects.toThrow('original schema');
            expect(await permissionFixtureSnapshot()).toEqual(before);
        } finally {
            await runner.query('DROP TABLE permission_migration_external');
        }
    }));

});
