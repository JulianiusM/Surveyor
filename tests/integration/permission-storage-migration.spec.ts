import {randomUUID} from 'node:crypto';
import type {QueryRunner} from 'typeorm';
import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest';
import {AddNormalizedPermissionStorage1793318400000} from '../../src/backend/migrations/1793318400000-AddNormalizedPermissionStorage';
import {CompilePermissionPolicies1793836800000} from '../../src/backend/migrations/1793836800000-CompilePermissionPolicies';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {DriversList} from '../../src/backend/modules/database/entities/drivers/DriversList';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {EntityPermissions} from '../../src/backend/modules/database/entities/permissions/EntityPermissions';
import {EntityAdminAssignment} from '../../src/backend/modules/database/entities/permissions/EntityAdminAssignment';
import {generateUniqueToken} from '../../src/backend/modules/lib/util';
import {createPackingItemEntity} from '../factories/integrationEntityFactory';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {closeIntegrationDatabase, initializeIntegrationDatabase} from '../support/database';
import {snapshotMigrationDatabase} from '../support/migrationSnapshot';

const migration = new AddNormalizedPermissionStorage1793318400000();
const permissionTables = ['permission_personal_policies', 'permission_personal_decisions',
    'permission_audience_policies', 'permission_audience_decisions', 'permission_groups',
    'permission_group_members', 'permission_group_decisions', 'permission_acceptances',
    'permission_links', 'permission_link_pairs'];
let runner: QueryRunner;
let ownerId: string;
let rootId: string;
let itemId: string;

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
        descriptions.push({name, columns, primary: table.primaryColumns.map(column => column.name), indices, foreignKeys});
    }
    return descriptions;
}

/** Capture every existing table's exact definition, trigger and row rather than selected source fields. */
async function existingDatabaseSnapshot() {
    return (await snapshotMigrationDatabase(runner)).filter(table => !permissionTables.includes(table.name));
}

/** Source grants, item content and attachment references survive every additive rehearsal unchanged. */
async function expectLegacyPreserved() {
    expect(await AppDataSource.getRepository(PackingList).findOneByOrFail({id: rootId}))
        .toMatchObject({ownerId, title: 'Existing permission root', headerImg: 'uploads/headerImgs/preserved.png'});
    expect(await AppDataSource.getRepository(PackingItem).findOneByOrFail({id: itemId}))
        .toMatchObject({title: 'Existing item', description: 'Exact stored source content'});
    expect(await AppDataSource.getRepository(EntityPermissions).findOneByOrFail({entityId: rootId, audience: 'public'}))
        .toMatchObject({id: 7001, entityType: 'packing', perms: 123});
    expect(await AppDataSource.getRepository(EntityAdminAssignment).findOneByOrFail({entityId: rootId}))
        .toMatchObject({id: 7001, profileId: ownerId, perms: 456, createdBy: 42});
}

describe('normalized permission migration', () => {
    beforeAll(async () => {
        // Initialization checks the dedicated disposable TEST_DB_NAME. All subsequent DDL uses
        // that same query runner; schema-sync provides metadata comparison, never migration proof.
        await initializeIntegrationDatabase();
        runner = AppDataSource.createQueryRunner();
        await runner.connect();
        // Rehearse this frozen historical migration against its real preceding schema,
        // rather than selecting new inline columns through today's header ORM metadata.
        await new CompilePermissionPolicies1793836800000().down(runner);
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
        await AppDataSource.getRepository(EntityPermissions).save({id: 7001,
            entityType: 'packing', entityId: root.id, audience: 'public', perms: 123});
        await AppDataSource.getRepository(EntityAdminAssignment).save({id: 7001,
            entityType: 'packing', entityId: root.id, profile: {id: ownerId}, perms: 456, createdBy: 42});
    });

    afterAll(async () => {
        if (runner && !runner.isReleased) await runner.release();
        await closeIntegrationDatabase();
    });

    it('accepts synchronized bootstrap and upgrades the populated preceding schema to equivalent real constraints', async () => {
        const synchronized = await permissionSchema();
        const existing = await existingDatabaseSnapshot();
        await migration.up(runner);
        await migration.up(runner);
        expect(await permissionSchema()).toEqual(synchronized);
        expect(await existingDatabaseSnapshot()).toEqual(existing);
        // Down removes only unused new storage. Original policies and business fixtures remain,
        // creating a populated historical schema before actual migration SQL rebuilds the feature.
        await migration.down(runner);
        for (const name of permissionTables) expect(await runner.hasTable(name)).toBe(false);
        expect(await existingDatabaseSnapshot()).toEqual(existing);
        try {
            await migration.up(runner);
            expect(await permissionSchema()).toEqual(synchronized);
            expect(await existingDatabaseSnapshot()).toEqual(existing);
            await expectLegacyPreserved();
            await migration.up(runner);
            expect(await permissionSchema()).toEqual(synchronized);
            expect(await existingDatabaseSnapshot()).toEqual(existing);
        } finally {
            await migration.up(runner);
        }
    }, 120_000);

    it('recovers an interrupted additive application without rewriting surviving tables or source rows', async () => {
        const complete = await permissionSchema();
        // A final dependent table can be absent after DDL implicitly commits earlier statements.
        // Reapplication must create only that missing table and retain the already-created schema.
        await runner.query('DROP TABLE `permission_link_pairs`');
        await migration.up(runner);
        expect(await permissionSchema()).toEqual(complete);
        await expectLegacyPreserved();
    });

    it('permits harmless future schema additions during historical bootstrap without discarding them', async () => {
        // A frozen historical migration must also accept a later entity schema at fresh bootstrap.
        await runner.query('ALTER TABLE `permission_groups` ADD COLUMN `future_description` varchar(64) NULL');
        await runner.query('CREATE INDEX `idx_permission_groups_future_description` ON `permission_groups` (`future_description`)');
        try {
            const before = await snapshotMigrationDatabase(runner);
            await migration.up(runner);
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            // Down must not silently discard even a later nullable column/index.
            await expect(migration.down(runner)).rejects.toThrow();
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        } finally {
            await runner.query('ALTER TABLE `permission_groups` DROP INDEX `idx_permission_groups_future_description`');
            await runner.query('ALTER TABLE `permission_groups` DROP COLUMN `future_description`');
        }
    });

    it('preserves a future-only nullable FK and its saved data while refusing destructive down', async () => {
        await runner.query(`ALTER TABLE permission_groups ADD COLUMN future_profile_id uuid NULL,
            ADD INDEX idx_permission_groups_future_profile (future_profile_id),
            ADD CONSTRAINT fk_permission_groups_future_profile FOREIGN KEY (future_profile_id)
                REFERENCES profiles(id) ON DELETE SET NULL ON UPDATE CASCADE`);
        const groupId = randomUUID();
        try {
            await runner.query(`INSERT INTO permission_groups (id, resource_type, resource_id, name, future_profile_id)
                VALUES (?, 'packing', ?, 'Future-owned FK evidence', ?)`, [groupId, rootId, ownerId]);
            const before = await snapshotMigrationDatabase(runner);
            await migration.up(runner);
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            await expect(migration.down(runner)).rejects.toThrow();
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        } finally {
            await runner.query('DELETE FROM permission_groups WHERE id = ?', [groupId]);
            await runner.query(`ALTER TABLE permission_groups DROP FOREIGN KEY fk_permission_groups_future_profile,
                DROP INDEX idx_permission_groups_future_profile, DROP COLUMN future_profile_id`);
        }
    });

    it('refuses a creator-lifecycle FK on an owned link column before creating any missing target', async () => {
        await runner.query(`ALTER TABLE permission_links ADD INDEX idx_forbidden_creator (issuer_profile_id),
            ADD CONSTRAINT fk_forbidden_creator FOREIGN KEY (issuer_profile_id)
                REFERENCES profiles(id) ON DELETE CASCADE ON UPDATE CASCADE`);
        try {
            const complete = await snapshotMigrationDatabase(runner);
            await expect(migration.down(runner)).rejects.toThrow();
            expect(await snapshotMigrationDatabase(runner)).toEqual(complete);
            await runner.query('DROP TABLE permission_link_pairs');
            const interrupted = await snapshotMigrationDatabase(runner);
            await expect(migration.up(runner)).rejects.toThrow();
            expect(await snapshotMigrationDatabase(runner)).toEqual(interrupted);
            expect(await runner.hasTable('permission_link_pairs')).toBe(false);
            await expectLegacyPreserved();
        } finally {
            await runner.query(`ALTER TABLE permission_links DROP FOREIGN KEY fk_forbidden_creator,
                DROP INDEX idx_forbidden_creator`);
            await migration.up(runner);
        }
    });

    it('refuses a future-column creator cascade before creating a missing target and preserves saved fixed operations', async () => {
        await runner.query(`ALTER TABLE permission_links ADD COLUMN future_creator_profile_id uuid NULL,
            ADD INDEX idx_future_link_creator (future_creator_profile_id),
            ADD CONSTRAINT fk_future_link_creator FOREIGN KEY (future_creator_profile_id)
                REFERENCES profiles(id) ON DELETE CASCADE ON UPDATE CASCADE`);
        const linkId = randomUUID();
        try {
            await runner.query(`INSERT INTO permission_links
                (id, resource_type, resource_id, issuer_profile_id, token, future_creator_profile_id)
                VALUES (?, 'packing', ?, ?, ?, ?)`, [linkId, rootId, ownerId, generateUniqueToken(), ownerId]);
            await runner.query(`INSERT INTO permission_link_pairs (link_id, capability, responsibility)
                VALUES (?, 'resource.read', 'use')`, [linkId]);
            await runner.query('DROP TABLE permission_acceptances');
            const before = await snapshotMigrationDatabase(runner);
            await expect(migration.up(runner)).rejects.toThrow();
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            expect(await runner.hasTable('permission_acceptances')).toBe(false);
            expect(await runner.query('SELECT capability, responsibility FROM permission_link_pairs WHERE link_id = ?', [linkId]))
                .toEqual([{capability: 'resource.read', responsibility: 'use'}]);
            await expectLegacyPreserved();
        } finally {
            await runner.query('DELETE FROM permission_links WHERE id = ?', [linkId]);
            await runner.query(`ALTER TABLE permission_links DROP FOREIGN KEY fk_future_link_creator,
                DROP INDEX idx_future_link_creator, DROP COLUMN future_creator_profile_id`);
            await migration.up(runner);
        }
    });

    it.each([{table: 'permission_groups', column: 'name'}, {table: 'permission_links', column: 'issuer_profile_id'}])(
        'refuses an extra unique key on $table ($column) before any missing target CREATE', async ({table, column}) => {
            await runner.query(`ALTER TABLE ${table} ADD UNIQUE INDEX idx_forbidden_owned_unique (${column})`);
            const id = randomUUID();
            try {
                if (table === 'permission_groups') {
                    await runner.query(`INSERT INTO permission_groups (id, resource_type, resource_id, name)
                        VALUES (?, 'packing', ?, 'Existing independent group')`, [id, rootId]);
                } else {
                    await runner.query(`INSERT INTO permission_links (id, resource_type, resource_id, issuer_profile_id, token)
                        VALUES (?, 'packing', ?, ?, ?)`, [id, rootId, ownerId, generateUniqueToken()]);
                    await runner.query(`INSERT INTO permission_link_pairs (link_id, capability, responsibility)
                        VALUES (?, 'resource.read', 'use')`, [id]);
                }
                await runner.query('DROP TABLE permission_acceptances');
                const before = await snapshotMigrationDatabase(runner);
                await expect(migration.up(runner)).rejects.toThrow();
                expect(await snapshotMigrationDatabase(runner)).toEqual(before);
                expect(await runner.hasTable('permission_acceptances')).toBe(false);
                await expectLegacyPreserved();
            } finally {
                await runner.query(`DELETE FROM ${table} WHERE id = ?`, [id]);
                await runner.query(`ALTER TABLE ${table} DROP INDEX idx_forbidden_owned_unique`);
                await migration.up(runner);
            }
        });

    it('preserves a redundant owned-column unique key without discarding future schema or data', async () => {
        // Including the full existing primary key adds no restriction to independently
        // named groups. This differs from an unapproved global UNIQUE(name).
        await runner.query('ALTER TABLE permission_groups ADD UNIQUE INDEX idx_redundant_group_identity (id, name)');
        const groupId = randomUUID();
        try {
            await runner.query(`INSERT INTO permission_groups (id, resource_type, resource_id, name)
                VALUES (?, 'packing', ?, 'Redundant uniqueness evidence')`, [groupId, rootId]);
            const before = await snapshotMigrationDatabase(runner);
            await migration.up(runner);
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            await expect(migration.down(runner)).rejects.toThrow();
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        } finally {
            await runner.query('DELETE FROM permission_groups WHERE id = ?', [groupId]);
            await runner.query('ALTER TABLE permission_groups DROP INDEX idx_redundant_group_identity');
        }
    });

    it.each([
        {case: 'required token index prefix',
            alter: 'ALTER TABLE permission_links DROP INDEX uk_permission_link_token, ADD UNIQUE INDEX uk_permission_link_token (token(1))',
            restore: 'ALTER TABLE permission_links DROP INDEX uk_permission_link_token, ADD UNIQUE INDEX uk_permission_link_token (token)'},
        {case: 'decision primary-key capability prefix',
            alter: 'ALTER TABLE permission_personal_decisions DROP PRIMARY KEY, ADD PRIMARY KEY (policy_id, capability(1), responsibility)',
            restore: 'ALTER TABLE permission_personal_decisions DROP PRIMARY KEY, ADD PRIMARY KEY (policy_id, capability, responsibility)'},
        {case: 'required resource index changed to FULLTEXT',
            alter: 'ALTER TABLE permission_groups DROP INDEX idx_permission_group_resource, ADD FULLTEXT INDEX idx_permission_group_resource (resource_type, resource_id)',
            restore: 'ALTER TABLE permission_groups DROP INDEX idx_permission_group_resource, ADD INDEX idx_permission_group_resource (resource_type, resource_id)'},
        {case: 'purported redundant subject uniqueness with a resource prefix',
            alter: 'ALTER TABLE permission_audience_policies ADD UNIQUE INDEX idx_forbidden_subject_prefix (resource_type, resource_id(1), audience)',
            restore: 'ALTER TABLE permission_audience_policies DROP INDEX idx_forbidden_subject_prefix'},
    ])('refuses physical $case before creating another missing target', async ({alter, restore}) => {
        await runner.query(alter);
        try {
            await runner.query('DROP TABLE permission_acceptances');
            const before = await snapshotMigrationDatabase(runner);
            await expect(migration.up(runner)).rejects.toThrow();
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            expect(await runner.hasTable('permission_acceptances')).toBe(false);
            await expectLegacyPreserved();
        } finally {
            await runner.query(restore);
            await migration.up(runner);
        }
    });

    it('refuses incompatible owned columns before creating another missing table', async () => {
        await runner.query('ALTER TABLE `permission_groups` MODIFY COLUMN `name` varchar(64) NOT NULL');
        await runner.query('DROP TABLE `permission_link_pairs`');
        try {
            const before = await snapshotMigrationDatabase(runner);
            await expect(migration.up(runner)).rejects.toThrow();
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            expect(await runner.hasTable('permission_link_pairs')).toBe(false);
        } finally {
            await runner.query('ALTER TABLE `permission_groups` MODIFY COLUMN `name` varchar(255) NOT NULL');
            await migration.up(runner);
        }
    });

    it.each(['check', 'trigger'] as const)('preserves a later %s on up and refuses destructive down', async kind => {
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
            const before = await snapshotMigrationDatabase(runner);
            await migration.up(runner);
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            await expect(migration.down(runner)).rejects.toThrow();
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        } finally {
            await runner.query(remove);
        }
    });

    it('retains distinct numeric policy namespaces, tracking and attribution across retry and rollback refusal', async () => {
        const instant = new Date('2026-01-01T12:00:00.000Z');
        await runner.query('INSERT INTO permission_personal_policies (id, resource_type, resource_id, profile_id, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [7001, 'packing', rootId, ownerId, 42, instant, instant]);
        await runner.query('INSERT INTO permission_audience_policies (id, resource_type, resource_id, audience, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
            [7001, 'packing', rootId, 'profile', instant, instant]);
        try {
            const before = await snapshotMigrationDatabase(runner);
            await migration.up(runner);
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            expect(await runner.query('SELECT id, profile_id AS profileId, created_by AS createdBy, created_at AS createdAt, updated_at AS updatedAt FROM permission_personal_policies WHERE id = ?', [7001]))
                .toEqual([{id: 7001, profileId: ownerId, createdBy: 42, createdAt: instant, updatedAt: instant}]);
            expect(await runner.query('SELECT id, audience, created_at AS createdAt, updated_at AS updatedAt FROM permission_audience_policies WHERE id = ?', [7001]))
                .toEqual([{id: 7001, audience: 'profile', createdAt: instant, updatedAt: instant}]);
            // Even empty policy rows carry identity/lifetime meaning; this older down remains non-destructive.
            await expect(migration.down(runner)).rejects.toThrow();
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            await expectLegacyPreserved();
        } finally {
            await runner.query('DELETE FROM permission_personal_policies WHERE id = ?', [7001]);
            await runner.query('DELETE FROM permission_audience_policies WHERE id = ?', [7001]);
        }
    });

    it('matches actual legacy Profile storage/actions and leaves link definitions independent from issuer lifetime', async () => {
        const baseline = (await runner.getTable('entity_admin_assignments'))!;
        const target = (await runner.getTable('permission_personal_policies'))!;
        const sourceColumn = baseline.findColumnByName('profile_id')!;
        const targetColumn = target.findColumnByName('profile_id')!;
        expect({type: targetColumn.type, length: targetColumn.length, charset: targetColumn.charset,
            collation: targetColumn.collation, nullable: targetColumn.isNullable})
            .toEqual({type: sourceColumn.type, length: sourceColumn.length, charset: sourceColumn.charset,
                collation: sourceColumn.collation, nullable: sourceColumn.isNullable});
        const baselineFk = baseline.foreignKeys.find(key => key.columnNames.includes('profile_id'))!;
        expect(target.foreignKeys.find(key => key.columnNames.includes('profile_id')))
            .toMatchObject({onDelete: baselineFk.onDelete, onUpdate: baselineFk.onUpdate,
                referencedTableName: baselineFk.referencedTableName, referencedColumnNames: baselineFk.referencedColumnNames});
        for (const name of ['permission_personal_policies', 'permission_audience_policies', 'permission_groups',
            'permission_acceptances', 'permission_links']) {
            expect((await runner.getTable(name))!.findColumnByName('resource_id'))
                .toMatchObject({type: 'char', length: '36'});
        }
        expect((await runner.getTable('permission_links'))!.foreignKeys
            .some(key => key.columnNames.includes('issuer_profile_id'))).toBe(false);
    });

    it('refuses a case-distinct external dependent in the same disposable schema before any destructive DDL', async context => {
        const [{mode}] = await runner.query('SELECT @@lower_case_table_names AS mode') as Array<{mode: number}>;
        if (Number(mode) !== 0) {
            context.skip();
            return;
        }
        // information_schema uses a case-insensitive text collation even when actual table
        // identities are case-sensitive. This companion must not be mistaken for our owner.
        const existing = await runner.query(`SELECT TABLE_NAME FROM information_schema.TABLES
            WHERE BINARY TABLE_SCHEMA = BINARY DATABASE() AND BINARY TABLE_NAME = BINARY ?`, ['Permission_Links']);
        expect(existing).toEqual([]);
        const id = (await runner.getTable('permission_groups'))!.findColumnByName('id')!;
        const columnType = id.type + (id.length ? `(${id.length})` : '');
        await runner.query(`CREATE TABLE \`Permission_Links\` (group_id ${columnType} NOT NULL,
            CONSTRAINT fk_case_only_external_group FOREIGN KEY (group_id) REFERENCES permission_groups (id)) ENGINE=InnoDB`);
        try {
            const before = await snapshotMigrationDatabase(runner);
            await expect(migration.down(runner)).rejects.toThrow('external');
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        } finally {
            await runner.query('DROP TABLE \`Permission_Links\`');
        }
    });

    it('keeps an uppercase-only lookalike distinct from the actual target owner during bootstrap', async context => {
        const [{mode}] = await runner.query('SELECT @@lower_case_table_names AS mode') as Array<{mode: number}>;
        if (Number(mode) !== 0) {
            context.skip();
            return;
        }
        const existing = await runner.query(`SELECT TABLE_NAME FROM information_schema.TABLES
            WHERE BINARY TABLE_SCHEMA = BINARY DATABASE() AND BINARY TABLE_NAME = BINARY ?`, ['Permission_Links']);
        expect(existing).toEqual([]);
        // A structurally identical but differently named table is still another physical owner.
        const complete = await permissionSchema();
        await runner.query('CREATE TABLE `Permission_Links` LIKE `permission_links`');
        try {
            await migration.down(runner);
            const before = await snapshotMigrationDatabase(runner);
            const lookup = await runner.getTable('permission_links');
            const [{count}] = await runner.query(`SELECT COUNT(*) AS count FROM information_schema.TABLES
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`, ['permission_links']) as Array<{count: number}>;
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
    }, 30_000);

    it('preserves evidence and recovers after an actual native DDL failure midway through the CREATE prefix', async () => {
        const complete = await permissionSchema();
        const sourceBefore = await existingDatabaseSnapshot();
        const profileId = (await runner.getTable('profiles'))!.findColumnByName('id')!;
        const columnType = profileId.type + (profileId.length ? `(${profileId.length})` : '');
        await migration.down(runner);
        const realQuery = runner.query.bind(runner);
        let injected = false;
        // Insert a genuine metadata race only after the first real CREATE has committed.
        // No SQL result or error is fabricated: MariaDB itself rejects the later duplicate FK name.
        const observer = vi.spyOn(runner, 'query').mockImplementation(async (...args: Parameters<typeof runner.query>) => {
            const result = await realQuery(...args);
            if (!injected && args[0].startsWith('CREATE TABLE `permission_personal_policies`')) {
                injected = true;
                await realQuery(`CREATE TABLE permission_migration_late_collision (profile_id ${columnType} NULL,
                    CONSTRAINT fk_permission_personal_decision_policy FOREIGN KEY (profile_id) REFERENCES profiles (id)) ENGINE=InnoDB`);
            }
            return result;
        });
        try {
            await expect(migration.up(runner)).rejects.toMatchObject({driverError: {code: 'ER_CANT_CREATE_TABLE'}});
            expect(injected).toBe(true);
            expect(await runner.hasTable('permission_personal_policies')).toBe(true);
            expect(await runner.hasTable('permission_audience_policies')).toBe(true);
            expect(await runner.hasTable('permission_personal_decisions')).toBe(false);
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
    }, 30_000);

    it('refuses mismatched real Profile FK actions before creating a missing dependent table', async () => {
        const key = (await runner.getTable('permission_personal_policies'))!.foreignKeys
            .find(foreignKey => foreignKey.columnNames.includes('profile_id'))!;
        expect(key.name).toMatch(/^[a-zA-Z0-9_]+$/);
        await runner.query(`ALTER TABLE permission_personal_policies DROP FOREIGN KEY \`${key.name}\``);
        try {
            await runner.query(`ALTER TABLE permission_personal_policies
                ADD CONSTRAINT \`${key.name}\` FOREIGN KEY (profile_id) REFERENCES profiles (id) ON DELETE CASCADE ON UPDATE RESTRICT`);
            await runner.query('DROP TABLE permission_link_pairs');
            const before = await snapshotMigrationDatabase(runner);
            await expect(migration.up(runner)).rejects.toThrow('reference');
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        } finally {
            const current = (await runner.getTable('permission_personal_policies'))!.foreignKeys
                .find(foreignKey => foreignKey.columnNames.includes('profile_id'));
            if (current) await runner.query(`ALTER TABLE permission_personal_policies DROP FOREIGN KEY \`${current.name}\``);
            await runner.query(`ALTER TABLE permission_personal_policies
                ADD CONSTRAINT \`${key.name}\` FOREIGN KEY (profile_id) REFERENCES profiles (id) ON DELETE CASCADE ON UPDATE CASCADE`);
            await migration.up(runner);
        }
    });

    it('detects existing orphan FK evidence even if a constraint was previously installed with checks disabled', async () => {
        const invalidProfileId = randomUUID();
        try {
            // Restore this connection's checks before running the migration; only the intentional
            // historical fixture insertion bypasses them, leaving a real declared but violated FK.
            await runner.query('SET FOREIGN_KEY_CHECKS = 0');
            try {
                await runner.query(`INSERT INTO permission_personal_policies
                    (id, resource_type, resource_id, profile_id, created_by) VALUES (8001, 'packing', ?, ?, 42)`,
                [rootId, invalidProfileId]);
            } finally {
                await runner.query('SET FOREIGN_KEY_CHECKS = 1');
            }
            await runner.query('DROP TABLE permission_link_pairs');
            const before = await snapshotMigrationDatabase(runner);
            await expect(migration.up(runner)).rejects.toThrow('Unresolved');
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        } finally {
            await runner.query('SET FOREIGN_KEY_CHECKS = 1');
            await runner.query('DELETE FROM permission_personal_policies WHERE id = 8001');
            await migration.up(runner);
        }
    });

    it('refuses a foreign owner occupying a required FK name before any target CREATE', async () => {
        const id = (await runner.getTable('profiles'))!.findColumnByName('id')!;
        const columnType = id.type + (id.length ? `(${id.length})` : '');
        await runner.query('DROP TABLE permission_personal_decisions');
        await runner.query(`CREATE TABLE permission_migration_foreign_owner (profile_id ${columnType} NULL,
            CONSTRAINT fk_permission_personal_decision_policy FOREIGN KEY (profile_id) REFERENCES profiles (id)) ENGINE=InnoDB`);
        try {
            const before = await snapshotMigrationDatabase(runner);
            await expect(migration.up(runner)).rejects.toThrow('fk_permission_personal_decision_policy');
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        } finally {
            await runner.query('DROP TABLE permission_migration_foreign_owner');
            await migration.up(runner);
        }
    });

    it('preserves an isolated future index on up and refuses removing its schema on down', async () => {
        await runner.query('CREATE INDEX idx_permission_group_future_name ON permission_groups (name)');
        try {
            const before = await snapshotMigrationDatabase(runner);
            await migration.up(runner);
            await expect(migration.down(runner)).rejects.toThrow();
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        } finally {
            await runner.query('DROP INDEX idx_permission_group_future_name ON permission_groups');
        }
    });

    it('refuses an ordinary external FK owner before dropping any empty normalized tables', async () => {
        const id = (await runner.getTable('permission_groups'))!.findColumnByName('id')!;
        const columnType = id.type + (id.length ? `(${id.length})` : '');
        await runner.query(`CREATE TABLE permission_migration_external (group_id ${columnType} NOT NULL,
            CONSTRAINT fk_permission_migration_external_group FOREIGN KEY (group_id) REFERENCES permission_groups (id)) ENGINE=InnoDB`);
        try {
            const before = await snapshotMigrationDatabase(runner);
            await expect(migration.down(runner)).rejects.toThrow('external');
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        } finally {
            await runner.query('DROP TABLE permission_migration_external');
        }
    });

});
