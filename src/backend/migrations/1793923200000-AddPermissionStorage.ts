import type {MigrationInterface, QueryRunner} from 'typeorm';
import {Table, TableColumn, TableForeignKey, TableIndex} from 'typeorm';
import {
    assertMigrationForeignKeyNameAvailable, getMigrationChecks, getMigrationPrimaryColumns,
    getMigrationTableEngines, migrationColumnDefault, migrationColumnLength, migrationIndexesHavePrefixes,
    migrationReferenceColumn, migrationReferenceHasOrphans, migrationSchemaColumnDefinition,
    sameMigrationForeignKey, tableExists,
} from '../modules/database/utils/migration-helper';
import type {MigrationCheckRow} from '../../types/MigrationTypes';

export const PERMISSION_STORAGE_TABLES = [
    'permission_personal_policies', 'permission_audience_policies',
    'permission_groups', 'permission_group_members',
    'permission_acceptances', 'permission_links', 'permission_link_pairs',
] as const;

/** TypeORM's index metadata omits prefix lengths, which can silently narrow unique identity. */
async function assertFullLengthIndexes(runner: QueryRunner, tableName: string, indexes: readonly string[]): Promise<void> {
    if (await migrationIndexesHavePrefixes(runner, tableName, indexes)) {
        throw new Error(`Unsupported permission index prefix on ${tableName}`);
    }
}

/** Freeze the final dormant schema without importing live entities, catalogues or policy compilers. */
async function permissionSchema(runner: QueryRunner): Promise<Table[]> {

    // The real Profile FK supports both current MariaDB UUID and existing textual UUID installations.
    // Event identity is not mirrored here: optional selection belongs directly to its actual resource.
    const profiles = await runner.getTable('profiles');
    const profileId = profiles?.findColumnByName('id');
    if (!profileId) throw new Error('Permission storage requires profiles.id');
    const engines = await getMigrationTableEngines(runner, ['profiles']);
    if (engines.length !== 1 || engines[0].engine?.toLowerCase() !== 'innodb'
        || profiles!.primaryColumns.length !== 1 || !profileId.isPrimary || profileId.asExpression
        || profileId.type !== 'uuid' && (!['varchar', 'char'].includes(profileId.type) || profileId.length !== '36')) {
        throw new Error('Unsupported permission Profile identity key, storage or table engine');
    }
    await assertFullLengthIndexes(runner, 'profiles', ['PRIMARY']);

    // Binary text PKs can physically contain two spellings of the same application
    // UUID. Establish semantic uniqueness before any target DDL; never pick a winner
    // or rewrite legacy IDs. Native UUID storage already enforces this identity.
    if (profileId.type === 'char' || profileId.type === 'varchar') {
        const aliases = await runner.query(`SELECT LOWER(id) AS identityKey FROM profiles
            GROUP BY LOWER(id) HAVING COUNT(*) > 1 LIMIT 1`);
        if (aliases.length) throw new Error('Ambiguous case-equivalent Profile UUID identities require explicit repair');
    }
    const uuid = runner.dataSource.driver.normalizeType({type: 'uuid'});

    function uuidColumn(name: string, primary = false, generated = false): TableColumn {

        // Generated UUID identities have TypeORM's 36-character representation. Explicit UUID
        // properties instead use the normalized type's default length; native UUID has none.
        const length = generated && uuid === 'varchar' ? '36'
            : runner.dataSource.driver.dataTypeDefaults[uuid]?.length?.toString();
        return new TableColumn({name, type: uuid, length, isPrimary: primary});
    }
    function numericId(): TableColumn {
        return new TableColumn({name: 'id', type: 'int', isPrimary: true, isGenerated: true, generationStrategy: 'increment'});
    }
    function resourceColumns(primary = false): TableColumn[] {

        // This open physical kind uses the application-wide runtime owner, not a frozen current-host enum.
        return [new TableColumn({name: 'resource_type', type: 'varchar', length: '32', isPrimary: primary}),
            new TableColumn({name: 'resource_id', type: 'char', length: '36', isPrimary: primary})];
    }
    function trackingColumns(): TableColumn[] {

        // Freeze the existing TrackedBase physical columns; live entities reuse that owner directly.
        return [new TableColumn({name: 'created_at', type: 'timestamp', precision: 6, default: 'CURRENT_TIMESTAMP(6)'}),
            new TableColumn({name: 'updated_at', type: 'timestamp', precision: 6, default: 'CURRENT_TIMESTAMP(6)',
                onUpdate: 'CURRENT_TIMESTAMP(6)'})];
    }
    function pairColumns(): TableColumn[] {

        // Freeze the approved 96/24 code-point limits at four UTF-8 bytes per point.
        return [new TableColumn({name: 'capability', type: 'varbinary', length: '384', isPrimary: true}),
        new TableColumn({name: 'responsibility', type: 'varbinary', length: '96', isPrimary: true})];
    }
    function policyColumns(): TableColumn[] {

        // Keep the semantic JSON type; inspection accepts its native or checked-text metadata.
        return [new TableColumn({name: 'policy_json', type: 'json'}),
            new TableColumn({name: 'policy_layout', type: 'varchar', length: '64'}),
            new TableColumn({name: 'policy_allow', type: 'longblob'}),
            new TableColumn({name: 'policy_deny', type: 'longblob'})];
    }
    function index(name: string, columns: string[], unique = false): TableIndex {
        return new TableIndex({name, columnNames: columns, isUnique: unique});
    }
    function foreignKey(name: string, column: string, table: string): TableForeignKey {
        return new TableForeignKey({name, columnNames: [column], referencedTableName: table,
            referencedColumnNames: ['id'], onDelete: 'CASCADE', onUpdate: 'CASCADE'});
    }
    function pairTable(name: string, owner: TableColumn, ownerTable: string, constraint: string): Table {

        // Owner-first primary keys match their containing-record reads/deletes, independent of tracking order.
        return new Table({name, columns: [...trackingColumns(), owner, ...pairColumns()],
            foreignKeys: [foreignKey(constraint, owner.name, ownerTable)]});
    }

    // This explicit UUID property differs from the inferred personal-policy Profile join.
    // Retain the actual referenced encoding, including historical CHAR Profile identities.
    const memberProfile = migrationReferenceColumn(profileId, 'profile_id');
    memberProfile.isPrimary = true;
    if (memberProfile.type === uuid) memberProfile.length = uuidColumn('profile_id').length;

    return [
        new Table({name: 'permission_personal_policies', columns: [...trackingColumns(), numericId(), ...resourceColumns(),
            migrationReferenceColumn(profileId, 'profile_id'), new TableColumn({name: 'created_by', type: 'int', isNullable: true}), ...policyColumns()],
        indices: [index('uk_permission_personal_subject', ['resource_type', 'resource_id', 'profile_id'], true)],
        foreignKeys: [foreignKey('fk_permission_personal_profile', 'profile_id', 'profiles')]}),
        new Table({name: 'permission_audience_policies', columns: [...trackingColumns(), numericId(), ...resourceColumns(),
            new TableColumn({name: 'audience', type: 'enum', enum: ['everyone', 'profile', 'guest', 'fullAccount', 'participant']}), ...policyColumns()],
        indices: [index('uk_permission_audience_subject', ['resource_type', 'resource_id', 'audience'], true)]}),
        new Table({name: 'permission_groups', columns: [...trackingColumns(), uuidColumn('id', true, true), ...resourceColumns(),
            new TableColumn({name: 'name', type: 'varchar', length: '255'}), ...policyColumns()],
        indices: [index('idx_permission_group_resource', ['resource_type', 'resource_id'])]}),
        new Table({name: 'permission_group_members', columns: [...trackingColumns(), uuidColumn('group_id', true),
            memberProfile],
        indices: [index('idx_permission_group_member_profile', ['profile_id'])], foreignKeys: [
            foreignKey('fk_permission_member_group', 'group_id', 'permission_groups'),
            foreignKey('fk_permission_member_profile', 'profile_id', 'profiles')]}),
        new Table({name: 'permission_acceptances', columns: [...trackingColumns(), ...resourceColumns(true), ...pairColumns()]}),
        new Table({name: 'permission_links', columns: [...trackingColumns(), uuidColumn('id', true, true), ...resourceColumns(),
            new TableColumn({name: 'token', type: 'varchar', length: '64', charset: 'utf8mb4', collation: 'utf8mb4_bin'}),
            uuidColumn('issuer_profile_id'),
            new TableColumn({name: 'remaining_uses', type: 'int', unsigned: true, isNullable: true, default: '1'}),
            new TableColumn({name: 'expires_at', type: 'datetime', isNullable: true}),
            new TableColumn({name: 'revoked', type: 'tinyint', default: '0'})], indices: [
            index('uk_permission_link_token', ['token'], true), index('idx_permission_link_resource', ['resource_type', 'resource_id'])]}),
        pairTable('permission_link_pairs', uuidColumn('link_id', true), 'permission_links', 'fk_permission_pair_link'),
    ];
}

/** Verify required owned structure; forward bootstrap may already contain later additive schema. */
async function inspectTable(runner: QueryRunner, expected: Table, strict: boolean,
    checks: readonly MigrationCheckRow[]): Promise<void> {
    const actual = await runner.getTable(expected.name);
    if (!actual) return;
    const primary = expected.primaryColumns.map(column => column.name);
    const actualPrimary = actual.primaryColumns.map(column => column.name);
    const engines = await getMigrationTableEngines(runner, [expected.name]);
    if (engines[0]?.engine?.toLowerCase() !== 'innodb' || strict && actual.columns.length !== expected.columns.length
        || actualPrimary.length !== primary.length || primary.some(name => !actualPrimary.includes(name))) {
        throw new Error(`Incompatible existing permission table ${expected.name}`);
    }

    // Loaded Table.columns has no ordering guarantee. Only index ordinals prove
    // the resource/owner-first physical key required by the frozen storage model.
    const physicalPrimary = await getMigrationPrimaryColumns(runner, expected.name);
    if (physicalPrimary.length !== primary.length || physicalPrimary.some((column, index) => column !== primary[index])) {
        throw new Error(`Incompatible existing permission table ${expected.name}`);
    }

    // Owned columns cannot change identity, current state, tracking or required reference interpretation.
    // A later nullable description column is not grounds to reject current-schema bootstrap.
    for (const column of expected.columns) {
        const found = actual.findColumnByName(column.name);
        const sameEnum = strict ? JSON.stringify(found?.enum) === JSON.stringify(column.enum)
            : !column.enum || column.enum.every(value => found?.enum?.includes(value));
        const sameType = found?.type === column.type || column.type === 'json' && found?.type === 'longtext'
            && found.collation === 'utf8mb4_bin' && checks.some(check => check.tableName === expected.name
                && check.clause.replace(/[`\s]/g, '').toLowerCase() === 'json_valid(policy_json)');
        if (!found || !sameType || migrationColumnLength(runner, found) !== migrationColumnLength(runner, column) || found.precision !== column.precision
            || found.isNullable !== column.isNullable || found.isPrimary !== column.isPrimary
            || found.unsigned !== column.unsigned || migrationColumnDefault(found) !== migrationColumnDefault(column) || !sameEnum
            || column.collation && found.collation !== column.collation || found.asExpression
            || found.isGenerated !== column.isGenerated || found.onUpdate !== column.onUpdate) {
            throw new Error(`Incompatible existing permission column ${expected.name}.${column.name}`);
        }
    }
    for (const index of expected.indices) {
        const found = actual.indices.find(candidate => candidate.name === index.name);
        if (!found || found.isUnique !== index.isUnique || found.columnNames.join() !== index.columnNames.join()
            || Boolean(found.isFulltext) !== Boolean(index.isFulltext) || Boolean(found.isSpatial) !== Boolean(index.isSpatial)) {
            throw new Error(`Incompatible permission index ${expected.name}.${index.name}`);
        }
    }

    // A future-only column may have its own FK. A dependency on an owned column
    // changes this schema's identity contract; a new delete cascade changes the
    // whole owned row's lifetime even through a future-only column (for example,
    // a second creator FK). Neither is a harmless additive bootstrap extension.
    const ownedColumns = new Set(expected.columns.map(column => column.name));
    const ownedUniqueIndexes = actual.indices.filter(index => index.isUnique && index.columnNames.some(column => ownedColumns.has(column)));
    if (actual.foreignKeys.some(key => (key.columnNames.some(column => ownedColumns.has(column)) || key.onDelete === 'CASCADE')
        && !expected.foreignKeys.some(reference => sameMigrationForeignKey(key, reference)))) {
        throw new Error(`Unexpected permission identity or lifetime reference on ${expected.name}`);
    }

    // A query index is additive; new uniqueness on owned values can couple
    // independent resources or creators. Including a complete frozen unique key
    // is redundant and cannot make an otherwise valid owned row collide.
    const uniqueKeys = [expected.primaryColumns.map(column => column.name),
        ...expected.indices.filter(index => index.isUnique).map(index => index.columnNames)];
    if (ownedUniqueIndexes.some(index => !uniqueKeys.some(key => key.every(column => index.columnNames.includes(column))))) {
        throw new Error(`Unexpected permission uniqueness on owned columns of ${expected.name}`);
    }

    // Required query indexes must retain their full encoding too. Extra unique
    // indexes cannot claim redundant identity using only a prefix of that key.
    const fullLengthIndexes = new Set(['PRIMARY', ...expected.indices.map(index => index.name!),
        ...ownedUniqueIndexes.map(index => index.name!)]);
    await assertFullLengthIndexes(runner, expected.name, [...fullLengthIndexes]);

    // Up preserves future indexes and future-only references that retain the owned row's lifetime.
    // Down is destructive and must refuse every unowned constraint instead of silently discarding it.
    const unownedIndex = actual.indices.some(index => !expected.indices.some(candidate => candidate.name === index.name)
        && (index.isUnique || !actual.foreignKeys.some(key => key.columnNames.join() === index.columnNames.join())));
    if (strict && (actual.foreignKeys.length !== expected.foreignKeys.length || unownedIndex)) {
        throw new Error(`Unexpected permission constraints on ${expected.name}`);
    }
    for (const foreignKey of expected.foreignKeys) {
        const found = actual.foreignKeys.find(candidate => candidate.name === foreignKey.name
            || candidate.columnNames.join() === foreignKey.columnNames.join());
        if (!found || !sameMigrationForeignKey(found, foreignKey)) {
            throw new Error(`Incompatible permission reference ${expected.name}.${foreignKey.name}`);
        }

        // A constraint installed while checks were disabled does not prove that current rows resolve.
        const targetExists = await tableExists(runner, foreignKey.referencedTableName);
        const column = foreignKey.columnNames[0]!;
        if (await migrationReferenceHasOrphans(runner, expected.name, column, foreignKey.referencedTableName, 'id', targetExists)) {
            throw new Error(`Unresolved permission reference ${expected.name}.${column}`);
        }
    }
}

/** A destructive reversal cannot remove unknown checks/triggers, even when its own rows are empty. */
async function inspectRemovalObjects(runner: QueryRunner, checks: readonly MigrationCheckRow[]): Promise<void> {
    const placeholders = PERMISSION_STORAGE_TABLES.map(() => '?').join(',');
    const triggers = await runner.query(`SELECT TRIGGER_NAME FROM information_schema.TRIGGERS
        WHERE TRIGGER_SCHEMA = DATABASE() AND EVENT_OBJECT_TABLE IN (${placeholders}) LIMIT 1`, [...PERMISSION_STORAGE_TABLES]);

    // JSON's own validity constraint is part of the authored schema. No other check
    // is discarded merely because the target rows happen to be empty today.
    const parents = new Set(['permission_personal_policies', 'permission_audience_policies', 'permission_groups']);
    if (checks.some(check => !parents.has(check.tableName) || check.constraintName !== 'policy_json'
        || check.clause.replace(/[`\s]/g, '').toLowerCase() !== 'json_valid(policy_json)') || triggers.length) {
        throw new Error('Cannot revert extended permission checks or triggers');
    }
}

/** Create the final dormant seven-table representation directly; legacy application grants remain untouched. */
export class AddPermissionStorage1793923200000 implements MigrationInterface {
    name = 'AddPermissionStorage1793923200000';

    /** Preflight every existing object before any recoverable CREATE TABLE statement can commit. */
    public async up(runner: QueryRunner): Promise<void> {
        const tables = await permissionSchema(runner);
        const checks = await getMigrationChecks(runner, PERMISSION_STORAGE_TABLES, 'permission');
        for (const table of tables) {
            await inspectTable(runner, table, false, checks);

            // Existing equivalent constraints may use a later/generated name; no DDL will name them here.
            if (!await tableExists(runner, table.name)) {
                for (const key of table.foreignKeys) await assertMigrationForeignKeyNameAvailable(runner, table.name, key.name!);
            }
        }
        for (const table of tables) {
            if (await tableExists(runner, table.name)) continue;

            // Frozen dependency order allows an interrupted DDL prefix to be retried without replacing data.
            const definitions = table.columns.map(migrationSchemaColumnDefinition);
            definitions.push(`PRIMARY KEY (${table.primaryColumns.map(column => `\`${column.name}\``).join(', ')})`);
            for (const index of table.indices) {
                definitions.push(`${index.isUnique ? 'UNIQUE ' : ''}INDEX \`${index.name}\` (${index.columnNames.map(name => `\`${name}\``).join(', ')})`);
            }
            for (const key of table.foreignKeys) {
                definitions.push(`CONSTRAINT \`${key.name}\` FOREIGN KEY (\`${key.columnNames[0]}\`) REFERENCES
                    \`${key.referencedTableName}\` (\`id\`) ON DELETE ${key.onDelete} ON UPDATE ${key.onUpdate}`);
            }
            await runner.query(`CREATE TABLE \`${table.name}\` (${definitions.join(',\n')}) ENGINE=InnoDB`);
        }
    }

    /** Remove only unused, unextended target storage; durable rows require forward repair or lossless conversion. */
    public async down(runner: QueryRunner): Promise<void> {
        const tables = await permissionSchema(runner);
        const checks = await getMigrationChecks(runner, PERMISSION_STORAGE_TABLES, 'permission');
        await inspectRemovalObjects(runner, checks);
        for (const table of tables) {
            await inspectTable(runner, table, true, checks);
            if (await tableExists(runner, table.name)) {
                const rows = await runner.query(`SELECT 1 FROM \`${table.name}\` LIMIT 1`);
                if (rows.length) throw new Error('Cannot revert populated permission storage without lossless conversion');
            }
        }

        // Unknown dependents must not be detached to force a reversal MariaDB cannot atomically undo.
        const names = tables.map(table => table.name);
        const incoming = await runner.query(`SELECT TABLE_SCHEMA AS tableSchema, TABLE_NAME AS tableName
            FROM information_schema.KEY_COLUMN_USAGE
            WHERE REFERENCED_TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IN (${names.map(() => '?').join(',')})
                AND (BINARY TABLE_SCHEMA <> BINARY DATABASE() OR BINARY TABLE_NAME NOT IN (${names.map(() => '?').join(',')})) LIMIT 1`,
        [...names, ...names]);

        // A same-named table in another schema is still external. Compare the full
        // physical identity before the first implicit-commit DROP, not just its bare name.
        // Metadata collation may ignore case even on hosts with case-sensitive physical
        // identifiers. Keep target discovery broad, then classify owned sources bytewise.
        if (incoming.length) {
            throw new Error('Cannot revert permission storage with external references');
        }
        for (const table of [...tables].reverse()) {
            if (await tableExists(runner, table.name)) await runner.query(`DROP TABLE \`${table.name}\``);
        }
    }
}
