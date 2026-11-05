import {randomUUID} from 'node:crypto';
import {Table, TableColumn, type QueryRunner} from 'typeorm';
import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest';
import {AddNormalizedPermissionStorage1793318400000} from '../../src/backend/migrations/1793318400000-AddNormalizedPermissionStorage';
import {CompilePermissionPolicies1793836800000} from '../../src/backend/migrations/1793836800000-CompilePermissionPolicies';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {PermissionAudiencePolicy} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {permissionPreparedColumns} from '../../src/backend/modules/database/services/PermissionStorageService';
import {recordMigrationGeneratedColumn} from '../../src/backend/modules/database/utils/migration-helper';
import {getPermissionCapabilities} from '../../src/backend/modules/permissions/catalogue';
import {PERMISSION_COMPILED_LAYOUT, compilePermissionPolicy} from '../../src/backend/modules/permissions/compilation';
import type {PermissionResourceType} from '../../src/types/PermissionPolicyTypes';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {closeIntegrationDatabase, initializeIntegrationDatabase} from '../support/database';
import {snapshotMigrationDatabase} from '../support/migrationSnapshot';

const migration = new CompilePermissionPolicies1793836800000();
const historical = new AddNormalizedPermissionStorage1793318400000();
const reading = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
const ownedTables = new Set(['permission_personal_policies', 'permission_audience_policies', 'permission_groups',
    'permission_personal_decisions', 'permission_audience_decisions', 'permission_group_decisions']);
let runner: QueryRunner;

/** Freeze the entire unrelated schema/data, including roots, Profiles, legacy policies and memberships. */
async function unrelatedSnapshot() {
    return (await snapshotMigrationDatabase(runner)).filter(table => !ownedTables.has(table.name));
}

/** Create genuine root/Profile facts; historical policy fixtures use their actual historical SQL columns. */
async function root(type: PermissionResourceType = 'packing') {
    const owner = await persistIntegrationProfile();
    const saved = await getRootRepository(AppDataSource.manager, type).save({id: randomUUID(), owner: {id: owner.id},
        title: 'Inline migration source', startDate: '2027-06-01', endDate: '2027-06-03'});
    return {owner, resource: {resourceType: type, resourceId: saved.id}};
}

/** Insert one preceding personal row without making today's entity metadata pretend to be historical. */
async function personalSource(resource: {resourceType: string; resourceId: string}, profileId: string, cells: readonly Record<string, unknown>[]) {
    const inserted = await runner.query('INSERT INTO permission_personal_policies (resource_type, resource_id, profile_id, created_by, created_at, updated_at) VALUES (?, ?, ?, 42, ?, ?)',
        [resource.resourceType, resource.resourceId, profileId, '2020-01-01 12:34:56.123456', '2020-02-01 12:34:56.654321']);
    const id = Number(inserted.insertId);
    for (const cell of cells) await runner.query('INSERT INTO permission_personal_decisions (policy_id, capability, responsibility, value) VALUES (?, ?, ?, ?)',
        [id, cell.capability, cell.responsibility, cell.value]);
    return id;
}

/** Reproduce the installed RdbmsSchemaBuilder's real metadata-table columns using its driver mappings. */
async function createGeneratedFixtureMetadata(): Promise<void> {
    const driver = runner.dataSource.driver;
    const mapped = driver.mappedDataTypes;
    const columns = [{name: 'type', type: mapped.metadataType, nullable: false},
        {name: 'database', type: mapped.metadataDatabase, nullable: true},
        {name: 'schema', type: mapped.metadataSchema, nullable: true},
        {name: 'table', type: mapped.metadataTable, nullable: true},
        {name: 'name', type: mapped.metadataName, nullable: true},
        {name: 'value', type: mapped.metadataValue, nullable: true}];
    // RdbmsSchemaBuilder.createTypeormMetadataTable has no primary key for MariaDB. The fixture uses that
    // actual six-column schema, not a replacement ORM result or a new application metadata convention.
    await runner.createTable(new Table({name: runner.dataSource.metadataTableName,
        columns: columns.map(column => ({name: column.name, type: driver.normalizeType({type: column.type}), isNullable: column.nullable}))}), true);
}

/** Expose genuine historical text FK comparison using actual table metadata, restoring every affected column. */
async function withHistoricalGroupText(action: () => Promise<void>, caseSensitive = true): Promise<void> {
    const available: {name: string}[] = await runner.query("SELECT COLLATION_NAME AS name FROM information_schema.COLLATIONS WHERE COLLATION_NAME IN ('utf8mb4_uca1400_ai_cs', 'uca1400_ai_cs')");
    const collation = caseSensitive ? available.find(row => row.name === 'utf8mb4_uca1400_ai_cs')?.name ?? available[0]?.name
        : 'utf8mb4_general_ci';
    if (!collation) throw new Error('The MariaDB fixture requires its supported accent-insensitive/case-sensitive collation');
    const tables = await runner.getTables(['permission_groups', 'permission_group_members', 'permission_group_decisions']);
    const group = tables.find(table => table.name === 'permission_groups')!;
    const references = tables.flatMap(table => table.foreignKeys.filter(key => key.referencedTableName === group.name)
        .map(key => ({table: table.name, key: key.clone()})));
    const columns = [{table: group.name, column: 'id'},
        ...references.map(reference => ({table: reference.table, column: reference.key.columnNames[0]!}))];
    const definitions = new Map<string, string>();
    for (const column of columns) {
        const [definition] = await runner.query('SHOW CREATE TABLE `' + column.table + '`');
        const stored = String(definition['Create Table']).split('\n').map(line => line.trim())
            .find(line => line.startsWith('`' + column.column + '` '))!.replace(/,$/, '');
        definitions.set(column.table + ':' + column.column, stored);
    }
    try {
        // Both sides retain identical real FK storage. No disabled checks or mocked UUID mapping are used.
        for (const reference of references) await runner.dropForeignKey(reference.table, reference.key);
        for (const column of columns) await runner.query('ALTER TABLE `' + column.table + '` MODIFY `' + column.column
            + '` varchar(36) CHARACTER SET utf8mb4 COLLATE ' + collation + ' NOT NULL');
        for (const reference of references) await runner.createForeignKey(reference.table, reference.key);
        await action();
    } finally {
        for (const reference of references) {
            const table = await runner.getTable(reference.table);
            const key = table?.foreignKeys.find(key => key.name === reference.key.name);
            if (key) await runner.dropForeignKey(reference.table, key);
        }
        for (const column of [...columns].reverse()) await runner.query('ALTER TABLE `' + column.table + '` MODIFY '
            + definitions.get(column.table + ':' + column.column));
        for (const reference of references) await runner.createForeignKey(reference.table, reference.key);
    }
}

describe('inline canonical and compiled policy migration', () => {
    beforeAll(async () => {
        await initializeIntegrationDatabase();
        runner = AppDataSource.createQueryRunner();
        await runner.connect();
        await historical.up(runner);
        await migration.up(runner);
    }, 30_000);
    afterAll(async () => {
        if (runner && !runner.isReleased) await runner.release();
        await closeIntegrationDatabase();
    }, 30_000);

    it('accepts latest synchronized bootstrap, retires historical empty children, and is idempotent', async () => {
        const before = await snapshotMigrationDatabase(runner);
        await historical.up(runner);
        expect(await runner.hasTable('permission_personal_decisions')).toBe(true);
        await migration.up(runner);
        await migration.up(runner);
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        for (const table of ['permission_personal_decisions', 'permission_audience_decisions', 'permission_group_decisions']) {
            expect(await runner.hasTable(table)).toBe(false);
        }
    }, 30_000);

    it('converts all three real policy families without changing IDs, attribution, membership or SQL-row times', async () => {
        await migration.down(runner);
        const {owner, resource} = await root();
        const personal = await personalSource(resource, owner.id, [reading]);
        const audienceInsert = await runner.query('INSERT INTO permission_audience_policies (id, resource_type, resource_id, audience) VALUES (?, ?, ?, ?)',
            [personal, resource.resourceType, resource.resourceId, 'everyone']);
        expect(audienceInsert.affectedRows).toBe(1);
        await runner.query('INSERT INTO permission_audience_decisions (policy_id, capability, responsibility, value) VALUES (?, ?, ?, ?)',
            [personal, 'resource.read', 'use', 'deny']);
        const groupId = randomUUID();
        await runner.query('INSERT INTO permission_groups (id, resource_type, resource_id, name) VALUES (?, ?, ?, ?)',
            [groupId, resource.resourceType, resource.resourceId, 'Retained Group home']);
        await runner.query('INSERT INTO permission_group_members (group_id, profile_id) VALUES (?, ?)', [groupId, owner.id]);
        await runner.query('INSERT INTO permission_group_decisions (group_id, capability, responsibility, value) VALUES (?, ?, ?, ?)',
            [groupId, 'description.read', 'share', 'allow']);
        const before = await unrelatedSnapshot();
        try {
            await migration.up(runner);
            expect(await unrelatedSnapshot()).toEqual(before);
            const person = await AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail({id: personal});
            const audience = await AppDataSource.getRepository(PermissionAudiencePolicy).findOneByOrFail({id: personal});
            const group = await AppDataSource.getRepository(PermissionGroup).findOneByOrFail({id: groupId});
            expect(person).toMatchObject({id: personal, profileId: owner.id, createdBy: 42,
                policyData: {canonical: {version: 1, cells: [reading]}, layout: PERMISSION_COMPILED_LAYOUT, allow0: 1}});
            expect(audience).toMatchObject({id: personal, audience: 'everyone', policyData: {deny0: 1}});
            expect(group).toMatchObject({name: 'Retained Group home', resourceType: 'packing', resourceId: resource.resourceId,
                policyData: {canonical: {version: 1, cells: [{capability: 'description.read', responsibility: 'share', value: 'allow'}]}}});
            expect(await runner.query("SELECT DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s.%f') AS created, DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s.%f') AS updated FROM permission_personal_policies WHERE id = ?", [personal]))
                .toEqual([{created: '2020-01-01 12:34:56.123456', updated: '2020-02-01 12:34:56.654321'}]);
            // Reverse conversion restores current values as new ordinary scalar entries. It does not invent
            // discarded cell history or change the existing policy's much older SQL-row timestamps.
            await migration.down(runner);
            expect(await unrelatedSnapshot()).toEqual(before);
            const scalar = await runner.query('SELECT capability, responsibility, value, created_at AS createdAt FROM permission_personal_decisions WHERE policy_id = ?', [personal]);
            expect(scalar).toEqual([{...reading, createdAt: expect.any(Date)}]);
            expect(scalar[0].createdAt.getTime()).toBeGreaterThan(person.track.createdAt.getTime());
            expect(await runner.query('SELECT capability, responsibility, value FROM permission_audience_decisions WHERE policy_id = ?', [personal]))
                .toEqual([{capability: 'resource.read', responsibility: 'use', value: 'deny'}]);
            expect(await runner.query('SELECT capability, responsibility, value FROM permission_group_decisions WHERE group_id = ?', [groupId]))
                .toEqual([{capability: 'description.read', responsibility: 'share', value: 'allow'}]);
            expect(await runner.query("SELECT id, profile_id AS profileId, created_by AS createdBy, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s.%f') AS created, DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s.%f') AS updated FROM permission_personal_policies WHERE id = ?", [personal]))
                .toEqual([{id: personal, profileId: owner.id, createdBy: 42, created: '2020-01-01 12:34:56.123456', updated: '2020-02-01 12:34:56.654321'}]);
            expect(await runner.query('SELECT id, audience FROM permission_audience_policies WHERE id = ?', [personal]))
                .toEqual([{id: personal, audience: 'everyone'}]);
            expect(await runner.query('SELECT id, name, resource_type AS resourceType, resource_id AS resourceId FROM permission_groups WHERE id = ?', [groupId]))
                .toEqual([{id: groupId, name: 'Retained Group home', ...resource}]);
            await migration.up(runner);
            expect((await AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail({id: personal})).policyData).toEqual(person.policyData);
            expect((await AppDataSource.getRepository(PermissionAudiencePolicy).findOneByOrFail({id: personal})).policyData).toEqual(audience.policyData);
            expect((await AppDataSource.getRepository(PermissionGroup).findOneByOrFail({id: groupId})).policyData).toEqual(group.policyData);
        } finally {
            await runner.query('DELETE FROM permission_personal_policies WHERE id = ?', [personal]);
            await runner.query('DELETE FROM permission_audience_policies WHERE id = ?', [personal]);
            await runner.query('DELETE FROM permission_groups WHERE id = ?', [groupId]);
            await migration.up(runner);
        }
    }, 30_000);

    it('matches the runtime writer on every currently applicable pair without importing it into historical migration code', async () => {
        await migration.down(runner);
        const policies: {id: number; type: PermissionResourceType}[] = [];
        try {
            for (const type of ['activity', 'drivers', 'event', 'packing', 'survey'] as const) {
                const {owner, resource} = await root(type);
                const cells = getPermissionCapabilities(type).flatMap(capability => ['use', 'share', 'appoint', 'pass'].map((responsibility, index) =>
                    ({capability, responsibility, value: index % 2 ? 'deny' : 'allow'})));
                policies.push({id: await personalSource(resource, owner.id, cells), type});
            }
            await migration.up(runner);
            for (const policy of policies) {
                const row = await AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail({id: policy.id});
                const expected = compilePermissionPolicy(policy.type, row.policyData.canonical!.cells);
                expect(row.policyData.canonical).toEqual(expected.canonical);
                expect(row.policyData.layout).toBe(expected.compiled.layout);
                for (let word = 0; word < 6; word++) {
                    expect(row.policyData[('allow' + word) as 'allow0']).toBe(expected.compiled.allow[word]);
                    expect(row.policyData[('deny' + word) as 'deny0']).toBe(expected.compiled.deny[word]);
                }
            }
        } finally {
            for (const policy of policies) await runner.query('DELETE FROM permission_personal_policies WHERE id = ?', [policy.id]);
            await migration.up(runner);
        }
    }, 30_000);

    it('refuses an unsupported retained cell before adding columns or changing any source evidence', async () => {
        await migration.down(runner);
        const {owner, resource} = await root();
        const id = await personalSource(resource, owner.id, [{...reading, capability: 'resource.read '}]);
        try {
            const before = await snapshotMigrationDatabase(runner);
            await expect(migration.up(runner)).rejects.toThrow('vocabulary');
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        } finally {
            await runner.query('DELETE FROM permission_personal_policies WHERE id = ?', [id]);
            await migration.up(runner);
        }
    }, 30_000);

    it('refuses a raw UUID child FK belonging physically to a different selected opaque Group before DDL', async () => {
        await migration.down(runner);
        const {resource} = await root();
        const canonical = 'a' + randomUUID().slice(1);
        const uuidParent = canonical.toUpperCase();
        const opaqueParent = 'á' + canonical.slice(1);
        try {
            await withHistoricalGroupText(async () => {
                await runner.query('INSERT INTO permission_groups (id, resource_type, resource_id, name) VALUES (?, ?, ?, ?), (?, ?, ?, ?)',
                    [uuidParent, resource.resourceType, resource.resourceId, 'UUID parent', opaqueParent, resource.resourceType, resource.resourceId, 'Opaque parent']);
                await runner.query('INSERT INTO permission_group_decisions (group_id, capability, responsibility, value) VALUES (?, ?, ?, ?)',
                    [canonical, 'resource.read', 'use', 'allow']);
                try {
                    expect(await runner.query('SELECT child.group_id AS childOwner, parent.id AS parentId FROM permission_group_decisions child INNER JOIN permission_groups parent ON parent.id = child.group_id'))
                        .toEqual([{childOwner: canonical, parentId: opaqueParent}]);
                    const before = await snapshotMigrationDatabase(runner);
                    await expect(migration.up(runner)).rejects.toThrow('owner spelling');
                    expect(await snapshotMigrationDatabase(runner)).toEqual(before);
                } finally {
                    await runner.query('DELETE FROM permission_group_decisions WHERE group_id = ?', [canonical]);
                    await runner.query('DELETE FROM permission_groups WHERE id IN (?, ?)', [uuidParent, opaqueParent]);
                }
            });
        } finally {
            await migration.up(runner);
        }
    }, 30_000);

    it('refuses a case-insensitive child FK alias of an exact opaque Group identity before DDL', async () => {
        await migration.down(runner);
        const {resource} = await root();
        const parentId = 'opaque:Case';
        const childId = 'opaque:case';
        try {
            await withHistoricalGroupText(async () => {
                await runner.query('INSERT INTO permission_groups (id, resource_type, resource_id, name) VALUES (?, ?, ?, ?)',
                    [parentId, resource.resourceType, resource.resourceId, 'Exact opaque parent']);
                await runner.query('INSERT INTO permission_group_decisions (group_id, capability, responsibility, value) VALUES (?, ?, ?, ?)',
                    [childId, 'resource.read', 'use', 'allow']);
                try {
                    expect(await runner.query('SELECT child.group_id AS childOwner, parent.id AS parentId FROM permission_group_decisions child INNER JOIN permission_groups parent ON parent.id = child.group_id'))
                        .toEqual([{childOwner: childId, parentId}]);
                    const before = await snapshotMigrationDatabase(runner);
                    await expect(migration.up(runner)).rejects.toThrow('owner spelling');
                    expect(await snapshotMigrationDatabase(runner)).toEqual(before);
                } finally {
                    await runner.query('DELETE FROM permission_group_decisions WHERE group_id = ?', [childId]);
                    await runner.query('DELETE FROM permission_groups WHERE id = ?', [parentId]);
                }
            }, false);
        } finally {
            await migration.up(runner);
        }
    }, 30_000);

    it.each(['first', 'second'] as const)('recovers a real implicit-commit prefix interrupted before the %s child-table drop', async boundary => {
        await migration.down(runner);
        const {owner, resource} = await root();
        const id = await personalSource(resource, owner.id, [reading]);
        const original = runner.query.bind(runner);
        const table = boundary === 'first' ? 'permission_personal_decisions' : 'permission_audience_decisions';
        let interrupted = false;
        const interception = vi.spyOn(runner, 'query').mockImplementation(async (...args: Parameters<typeof runner.query>) => {
            if (!interrupted && args[0] === 'DROP TABLE `' + table + '`') {
                interrupted = true;
                throw new Error('Owned migration interruption');
            }
            return original(...args);
        });
        try {
            await expect(migration.up(runner)).rejects.toThrow('Owned migration interruption');
            expect(interrupted).toBe(true);
            interception.mockRestore();
            await migration.up(runner);
            expect((await AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail({id})).policyData.canonical)
                .toEqual({version: 1, cells: [reading]});
        } finally {
            interception.mockRestore();
            await runner.query('DELETE FROM permission_personal_policies WHERE id = ?', [id]);
            await migration.up(runner);
        }
    }, 30_000);

    it('refuses an unknown reverse layout before creating scalar tables or changing authority', async () => {
        const {owner, resource} = await root();
        const data = permissionPreparedColumns(compilePermissionPolicy('packing', [reading]));
        data.layout = 'f'.repeat(64);
        const row = await AppDataSource.getRepository(PermissionPersonalPolicy).save({...resource, profile: {id: owner.id}, policyData: data});
        try {
            const before = await snapshotMigrationDatabase(runner);
            await expect(migration.down(runner)).rejects.toThrow('compilation');
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            expect(await runner.hasTable('permission_personal_decisions')).toBe(false);
        } finally {
            await runner.query('DELETE FROM permission_personal_policies WHERE id = ?', [row.id]);
        }
    }, 30_000);

    it('refuses an unknown generated inline dependency before restoring tables or changing any source', async () => {
        const {owner, resource} = await root();
        const row = await AppDataSource.getRepository(PermissionPersonalPolicy).save({...resource, profile: {id: owner.id},
            policyData: permissionPreparedColumns(compilePermissionPolicy('packing', [reading]))});
        const metadataName = runner.dataSource.metadataTableName;
        const metadataIdentifier = runner.dataSource.driver.escape(metadataName);
        const metadataExisted = await runner.hasTable(metadataName);
        const originalColumns = await runner.query('SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() '
            + 'AND BINARY TABLE_NAME = BINARY ? AND BINARY COLUMN_NAME = BINARY ?', ['permission_personal_policies', 'future_policy_projection']);
        let ownsMetadataRecord = false;
        try {
            expect(originalColumns).toEqual([]);
            await runner.query('ALTER TABLE permission_personal_policies ADD COLUMN future_policy_projection int unsigned AS (allow_0) VIRTUAL');
            if (!metadataExisted) {
                // A raw installed generated field can exist without TypeORM bookkeeping. The production guard
                // must refuse it through physical metadata before MysqlQueryRunner attempts its optional table.
                await expect(migration.down(runner)).rejects.toThrow('Unsupported generated permission policy columns');
                expect(await runner.hasTable('permission_personal_decisions')).toBe(false);
                await createGeneratedFixtureMetadata();
            }
            const existing = await runner.query('SELECT 1 FROM ' + metadataIdentifier + ' WHERE `type` = ? AND `schema` = DATABASE() AND `table` = ? AND `name` = ?',
                ['GENERATED_COLUMN', 'permission_personal_policies', 'future_policy_projection']);
            expect(existing).toEqual([]);
            ownsMetadataRecord = true;
            await recordMigrationGeneratedColumn(runner, 'permission_personal_policies', new TableColumn({
                name: 'future_policy_projection', type: 'int', unsigned: true, asExpression: 'allow_0', generatedType: 'VIRTUAL'}));
            expect((await runner.getTable('permission_personal_policies'))!.findColumnByName('future_policy_projection'))
                .toMatchObject({generatedType: 'VIRTUAL', asExpression: 'allow_0'});
            const before = await snapshotMigrationDatabase(runner);
            await expect(migration.down(runner)).rejects.toThrow('generated');
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            expect(await runner.hasTable('permission_personal_decisions')).toBe(false);
        } finally {
            // Cleanup must not repeat the ORM introspection that the adverse schema intentionally exercises.
            const columns = await runner.query('SELECT GENERATION_EXPRESSION AS expression FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() '
                + 'AND BINARY TABLE_NAME = BINARY ? AND BINARY COLUMN_NAME = BINARY ?', ['permission_personal_policies', 'future_policy_projection']);
            if (!originalColumns.length && columns.length) {
                expect(String(columns[0].expression).replace(/[\s`()]/g, '')).toBe('allow_0');
                await runner.query('ALTER TABLE permission_personal_policies DROP COLUMN future_policy_projection');
            }
            const metadataPresent = await runner.query('SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND BINARY TABLE_NAME = BINARY ?', [metadataName]);
            if (metadataPresent.length) {
                if (ownsMetadataRecord) await runner.query('DELETE FROM ' + metadataIdentifier + ' WHERE `type` = ? AND `schema` = DATABASE() AND `table` = ? AND `name` = ?',
                    ['GENERATED_COLUMN', 'permission_personal_policies', 'future_policy_projection']);
                if (!metadataExisted) {
                    expect(await runner.query('SELECT 1 FROM ' + metadataIdentifier + ' LIMIT 1')).toEqual([]);
                    await runner.query('DROP TABLE ' + metadataIdentifier);
                }
            }
            await runner.query('DELETE FROM permission_personal_policies WHERE id = ?', [row.id]);
            await migration.up(runner);
        }
    }, 30_000);

    it.each(['scalar-inserts', 'column-removal'] as const)('resumes populated reverse conversion after an interrupted %s prefix', async boundary => {
        await migration.down(runner);
        const first = await root();
        const second = await persistIntegrationProfile();
        const ids = [await personalSource(first.resource, first.owner.id, [reading]),
            await personalSource(first.resource, second.id, [{...reading, value: 'deny'}])];
        await migration.up(runner);
        const parentRows = await runner.query("SELECT id, profile_id AS profileId, created_by AS createdBy, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s.%f') AS created, DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s.%f') AS updated FROM permission_personal_policies ORDER BY id");
        const original = runner.query.bind(runner);
        let inserts = 0;
        let interrupted = false;
        const interception = vi.spyOn(runner, 'query').mockImplementation(async (...args: Parameters<typeof runner.query>) => {
            const insertBoundary = args[0].startsWith('INSERT INTO `permission_personal_decisions`') && ++inserts === 2;
            const columnBoundary = args[0].startsWith('ALTER TABLE `permission_audience_policies` DROP COLUMN');
            if (!interrupted && (boundary === 'scalar-inserts' ? insertBoundary : columnBoundary)) {
                interrupted = true;
                throw new Error('Owned reverse interruption');
            }
            return original(...args);
        });
        try {
            await expect(migration.down(runner)).rejects.toThrow('Owned reverse interruption');
            expect(interrupted).toBe(true);
            interception.mockRestore();
            const retained = await runner.query("SELECT policy_id, capability, responsibility, value, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s.%f') AS created, DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s.%f') AS updated FROM permission_personal_decisions ORDER BY policy_id");
            expect(retained.length).toBe(boundary === 'scalar-inserts' ? 1 : 2);
            await migration.down(runner);
            const restored = await runner.query("SELECT policy_id, capability, responsibility, value, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s.%f') AS created, DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s.%f') AS updated FROM permission_personal_decisions ORDER BY policy_id");
            expect(restored).toEqual(expect.arrayContaining(retained));
            expect(restored).toHaveLength(2);
            expect(await runner.query("SELECT id, profile_id AS profileId, created_by AS createdBy, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s.%f') AS created, DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s.%f') AS updated FROM permission_personal_policies ORDER BY id"))
                .toEqual(parentRows);
            expect((await runner.getTable('permission_personal_policies'))!.findColumnByName('policy_json')).toBeUndefined();
        } finally {
            interception.mockRestore();
            for (const id of ids) await runner.query('DELETE FROM permission_personal_policies WHERE id = ?', [id]);
            await migration.up(runner);
        }
    }, 30_000);

    it('preserves empty existing identities and normal row tracking through an empty-state reversal', async () => {
        const {owner, resource} = await root();
        const row = await AppDataSource.getRepository(PermissionPersonalPolicy).save({...resource, profile: {id: owner.id}, createdBy: 42,
            policyData: permissionPreparedColumns(compilePermissionPolicy('packing', []))});
        try {
            const before = await runner.query('SELECT id, profile_id AS profileId, created_by AS createdBy, created_at AS createdAt, updated_at AS updatedAt FROM permission_personal_policies WHERE id = ?', [row.id]);
            await migration.down(runner);
            expect(await runner.hasTable('permission_personal_decisions')).toBe(true);
            expect(await runner.query('SELECT id, profile_id AS profileId, created_by AS createdBy, created_at AS createdAt, updated_at AS updatedAt FROM permission_personal_policies WHERE id = ?', [row.id])).toEqual(before);
            await migration.up(runner);
            expect((await AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail({id: row.id})).policyData.canonical).toEqual({version: 1, cells: []});
        } finally {
            await runner.query('DELETE FROM permission_personal_policies WHERE id = ?', [row.id]);
            await migration.up(runner);
        }
    }, 30_000);
});
