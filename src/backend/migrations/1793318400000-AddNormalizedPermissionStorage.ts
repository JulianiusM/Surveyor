import type {MigrationInterface, QueryRunner} from 'typeorm';
import {Table, TableColumn, TableForeignKey, TableIndex} from 'typeorm';
import {assertMigrationForeignKeyNameAvailable, tableExists} from '../modules/database/utils/migration-helper';

export const NORMALIZED_PERMISSION_TABLES = [
    'permission_personal_policies', 'permission_audience_policies',
    'permission_personal_decisions', 'permission_audience_decisions',
    'permission_groups', 'permission_group_members', 'permission_group_decisions',
    'permission_acceptances', 'permission_links', 'permission_link_pairs',
] as const;

/** Clone only actual parent storage; a child reference cannot inherit generated identity/defaults. */
function referenceColumn(parent: TableColumn, name: string, nullable = false): TableColumn {
    const column = parent.clone();
    column.name = name;
    column.isPrimary = false;
    column.isUnique = false;
    column.isGenerated = false;
    column.generationStrategy = undefined;
    column.isNullable = nullable;
    column.default = undefined;
    return column;
}

/** TypeORM's index metadata omits prefix lengths, which can silently narrow unique identity. */
async function assertFullLengthIndexes(runner: QueryRunner, tableName: string, indexes: readonly string[]): Promise<void> {
    const prefixes = await runner.query(`SELECT INDEX_NAME FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND BINARY TABLE_NAME = BINARY ?
            AND INDEX_NAME IN (${indexes.map(() => '?').join(',')}) AND SUB_PART IS NOT NULL LIMIT 1`, [tableName, ...indexes]);
    if (prefixes.length) throw new Error(`Unsupported permission index prefix on ${tableName}`);
}

/** Describe this historical additive schema without importing future live entity/catalogue definitions. */
async function permissionSchema(runner: QueryRunner): Promise<Table[]> {
    // The real Profile FK supports both current MariaDB UUID and existing textual UUID installations.
    // Event identity is not mirrored here: optional selection belongs directly to its actual resource.
    const profiles = await runner.getTable('profiles');
    const profileId = profiles?.findColumnByName('id');
    if (!profileId) throw new Error('Permission storage requires profiles.id');
    const engines = await runner.query(`SELECT ENGINE AS engine FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'profiles'`);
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

    function uuidColumn(name: string, primary = false): TableColumn {
        return new TableColumn({name, type: uuid, length: uuid === 'varchar' ? '36' : undefined, isPrimary: primary});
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
        return [new TableColumn({name: 'capability', type: 'varchar', length: '96', charset: 'utf8mb4',
            collation: 'utf8mb4_bin', isPrimary: true}),
        new TableColumn({name: 'responsibility', type: 'enum', enum: ['use', 'share', 'appoint', 'pass'], isPrimary: true})];
    }
    function valueColumn(): TableColumn {
        return new TableColumn({name: 'value', type: 'enum', enum: ['allow', 'deny']});
    }
    function index(name: string, columns: string[], unique = false): TableIndex {
        return new TableIndex({name, columnNames: columns, isUnique: unique});
    }
    function foreignKey(name: string, column: string, table: string): TableForeignKey {
        return new TableForeignKey({name, columnNames: [column], referencedTableName: table,
            referencedColumnNames: ['id'], onDelete: 'CASCADE', onUpdate: 'CASCADE'});
    }
    function pairTable(name: string, owner: TableColumn, ownerTable: string, constraint: string,
        decisions = false): Table {
        // Owner-first primary keys match their containing-record reads/deletes, independent of tracking order.
        return new Table({name, columns: [...trackingColumns(), owner, ...pairColumns(), ...(decisions ? [valueColumn()] : [])],
            foreignKeys: [foreignKey(constraint, owner.name, ownerTable)]});
    }

    return [
        new Table({name: 'permission_personal_policies', columns: [...trackingColumns(), numericId(), ...resourceColumns(),
            referenceColumn(profileId, 'profile_id', true), new TableColumn({name: 'created_by', type: 'int', isNullable: true})],
        indices: [index('uk_permission_personal_subject', ['resource_type', 'resource_id', 'profile_id'], true)],
        foreignKeys: [foreignKey('fk_permission_personal_profile', 'profile_id', 'profiles')]}),
        new Table({name: 'permission_audience_policies', columns: [...trackingColumns(), numericId(), ...resourceColumns(),
            new TableColumn({name: 'audience', type: 'enum', enum: ['everyone', 'profile', 'guest', 'fullAccount', 'participant']})],
        indices: [index('uk_permission_audience_subject', ['resource_type', 'resource_id', 'audience'], true)]}),
        pairTable('permission_personal_decisions', new TableColumn({name: 'policy_id', type: 'int', isPrimary: true}),
            'permission_personal_policies', 'fk_permission_personal_decision_policy', true),
        pairTable('permission_audience_decisions', new TableColumn({name: 'policy_id', type: 'int', isPrimary: true}),
            'permission_audience_policies', 'fk_permission_audience_decision_policy', true),
        new Table({name: 'permission_groups', columns: [...trackingColumns(), uuidColumn('id', true), ...resourceColumns(),
            new TableColumn({name: 'name', type: 'varchar', length: '255'})],
        indices: [index('idx_permission_group_resource', ['resource_type', 'resource_id'])]}),
        new Table({name: 'permission_group_members', columns: [...trackingColumns(), uuidColumn('group_id', true),
            Object.assign(referenceColumn(profileId, 'profile_id'), {isPrimary: true})],
        indices: [index('idx_permission_group_member_profile', ['profile_id'])], foreignKeys: [
            foreignKey('fk_permission_member_group', 'group_id', 'permission_groups'),
            foreignKey('fk_permission_member_profile', 'profile_id', 'profiles')]}),
        pairTable('permission_group_decisions', uuidColumn('group_id', true), 'permission_groups',
            'fk_permission_group_decision_group', true),
        new Table({name: 'permission_acceptances', columns: [...trackingColumns(), ...resourceColumns(true), ...pairColumns()]}),
        new Table({name: 'permission_links', columns: [...trackingColumns(), uuidColumn('id', true), ...resourceColumns(),
            new TableColumn({name: 'token', type: 'varchar', length: '64', charset: 'utf8mb4', collation: 'utf8mb4_bin'}),
            uuidColumn('issuer_profile_id'),
            new TableColumn({name: 'remaining_uses', type: 'int', unsigned: true, isNullable: true, default: '1'}),
            new TableColumn({name: 'expires_at', type: 'datetime', isNullable: true}),
            new TableColumn({name: 'revoked', type: 'tinyint', default: '0'})], indices: [
            index('uk_permission_link_token', ['token'], true), index('idx_permission_link_resource', ['resource_type', 'resource_id'])]}),
        pairTable('permission_link_pairs', uuidColumn('link_id', true), 'permission_links', 'fk_permission_pair_link'),
    ];
}

/** Render only migration-authored columns; request input never supplies schema identifiers or SQL. */
function columnSql(column: TableColumn): string {
    let type = column.type;
    if (column.enum) type += `(${column.enum.map(value => `'${value}'`).join(', ')})`;
    else if (column.length) type += `(${column.length})`;
    else if (column.precision !== undefined && column.precision !== null) type += `(${column.precision})`;
    if (column.unsigned) type += ' UNSIGNED';
    if (column.charset) type += ` CHARACTER SET ${column.charset}`;
    if (column.collation) type += ` COLLATE ${column.collation}`;
    type += column.isNullable ? ' NULL' : ' NOT NULL';
    if (column.isGenerated && column.generationStrategy === 'increment') type += ' AUTO_INCREMENT';
    if (column.default !== undefined && column.default !== null) type += ` DEFAULT ${column.default}`;
    if (column.onUpdate) type += ` ON UPDATE ${column.onUpdate}`;
    return `\`${column.name}\` ${type}`;
}

/** Compare reference semantics independently of a later/generated constraint name. */
function sameReference(actual: TableForeignKey, expected: TableForeignKey): boolean {
    return actual.columnNames.join() === expected.columnNames.join()
        && actual.referencedTableName === expected.referencedTableName
        && actual.referencedColumnNames.join() === expected.referencedColumnNames.join()
        && actual.onDelete === expected.onDelete && actual.onUpdate === expected.onUpdate;
}

/** Verify required owned structure; forward bootstrap may already contain later additive schema. */
async function inspectTable(runner: QueryRunner, expected: Table, strict: boolean): Promise<void> {
    const actual = await runner.getTable(expected.name);
    if (!actual) return;
    const engines = await runner.query(`SELECT ENGINE AS engine FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`, [expected.name]);
    if (engines[0]?.engine?.toLowerCase() !== 'innodb' || strict && actual.columns.length !== expected.columns.length
        || actual.primaryColumns.map(column => column.name).join() !== expected.primaryColumns.map(column => column.name).join()) {
        throw new Error(`Incompatible existing permission table ${expected.name}`);
    }
    // Owned columns cannot change identity, current state, tracking or required reference interpretation.
    // A later nullable description column is not grounds to reject current-schema bootstrap.
    for (const column of expected.columns) {
        const found = actual.findColumnByName(column.name);
        const defaultValue = found?.default === 'NULL' || found?.default === null ? undefined : found?.default;
        const sameEnum = strict ? JSON.stringify(found?.enum) === JSON.stringify(column.enum)
            : !column.enum || column.enum.every(value => found?.enum?.includes(value));
        if (!found || found.type !== column.type || found.length !== column.length || found.precision !== column.precision
            || found.isNullable !== column.isNullable || found.isPrimary !== column.isPrimary
            || found.unsigned !== column.unsigned || defaultValue !== column.default || !sameEnum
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
        && !expected.foreignKeys.some(reference => sameReference(key, reference)))) {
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
        if (!found || !sameReference(found, foreignKey)) {
            throw new Error(`Incompatible permission reference ${expected.name}.${foreignKey.name}`);
        }
        // A constraint installed while checks were disabled does not prove that current rows resolve.
        const targetExists = await tableExists(runner, foreignKey.referencedTableName);
        const column = foreignKey.columnNames[0]!;
        const unresolved = targetExists
            ? await runner.query(`SELECT 1 FROM \`${expected.name}\` child LEFT JOIN \`${foreignKey.referencedTableName}\` parent
                ON parent.\`id\` = child.\`${column}\` WHERE child.\`${column}\` IS NOT NULL AND parent.\`id\` IS NULL LIMIT 1`)
            : await runner.query(`SELECT 1 FROM \`${expected.name}\` WHERE \`${column}\` IS NOT NULL LIMIT 1`);
        if (unresolved.length) throw new Error(`Unresolved permission reference ${expected.name}.${column}`);
    }
}

/** A destructive reversal cannot remove unknown checks/triggers, even when its own rows are empty. */
async function inspectRemovalObjects(runner: QueryRunner): Promise<void> {
    const placeholders = NORMALIZED_PERMISSION_TABLES.map(() => '?').join(',');
    const checks = await runner.query(`SELECT CONSTRAINT_NAME FROM information_schema.CHECK_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME IN (${placeholders}) LIMIT 1`, [...NORMALIZED_PERMISSION_TABLES]);
    const triggers = await runner.query(`SELECT TRIGGER_NAME FROM information_schema.TRIGGERS
        WHERE TRIGGER_SCHEMA = DATABASE() AND EVENT_OBJECT_TABLE IN (${placeholders}) LIMIT 1`, [...NORMALIZED_PERMISSION_TABLES]);
    if (checks.length || triggers.length) throw new Error('Cannot revert extended permission checks or triggers');
}

/** Add dormant target storage; legacy policy rows and all business/attachment records remain untouched. */
export class AddNormalizedPermissionStorage1793318400000 implements MigrationInterface {
    name = 'AddNormalizedPermissionStorage1793318400000';

    /** Preflight every existing object before any recoverable CREATE TABLE statement can commit. */
    public async up(runner: QueryRunner): Promise<void> {
        const tables = await permissionSchema(runner);
        // Rejected prototype storage is not an approved installed source to overwrite or silently convert.
        for (const obsolete of ['permission_policies', 'permission_decisions', 'permission_associations']) {
            if (await tableExists(runner, obsolete)) throw new Error(`Preserve obsolete draft storage for explicit conversion: ${obsolete}`);
        }
        for (const table of tables) {
            await inspectTable(runner, table, false);
            // Existing equivalent constraints may use a later/generated name; no DDL will name them here.
            if (!await tableExists(runner, table.name)) {
                for (const key of table.foreignKeys) await assertMigrationForeignKeyNameAvailable(runner, table.name, key.name!);
            }
        }
        for (const table of tables) {
            if (await tableExists(runner, table.name)) continue;
            // Frozen dependency order allows an interrupted DDL prefix to be retried without replacing data.
            const definitions = table.columns.map(columnSql);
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
        await inspectRemovalObjects(runner);
        for (const table of tables) {
            await inspectTable(runner, table, true);
            if (await tableExists(runner, table.name)) {
                const rows = await runner.query(`SELECT 1 FROM \`${table.name}\` LIMIT 1`);
                if (rows.length) throw new Error('Cannot revert populated normalized permission storage without lossless conversion');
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
