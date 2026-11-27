/**
 * Defines the unpublished UUID text conversion and seven-table normalized permission migration without activating readers.
 * Personal/audience/Group policy rows retain canonical JSON and derived vectors inline; membership,
 * acceptance and fixed-pair links keep their reviewed identities and lifetimes. Actual Profile storage
 * is validated before constructing compatible references. Upgrade accepts safe additive bootstrap
 * structure but preflights owned evidence before conversion or creation. Reversal restores baseline UUID types and
 * references around the current values, whose canonical spelling remains valid. The permission conversion owns
 * projection to the predecessor policy representation before this migration removes the normalized tables.
 */

import type {MigrationInterface, QueryRunner, Table, TableColumn} from 'typeorm';
import {TableForeignKey} from 'typeorm';
import {assertMigrationForeignKeyNameAvailable, migrationTablesHaveExternalReferences, sameMigrationForeignKey} from '../modules/database/utils/migrations/references';
import {
    getMigrationChecks, getMigrationPrimaryColumns, getMigrationTableEngines, migrationIndexesHavePrefixes,
    tableExists
} from '../modules/database/utils/migrations/metadata';
import {
    getMigrationColumnStorage, migrationColumnDefinition, migrationIdentifier, migrationSchemaColumnDefinition
} from '../modules/database/utils/migrations/columns';
import type {
    UuidMigrationColumn, UuidMigrationDigestRow, UuidMigrationEvidence, UuidMigrationForeignKey, UuidMigrationPlan,
    UuidMigrationReferenceRow, UuidMigrationStatement, UuidMigrationTable, MigrationHistoryRow,
} from '../../types/server/MigrationTypes';
import {UUID_IDENTITY_PATTERN} from '../../common/lib/uuid';
import {createHash} from 'node:crypto';
import {open} from 'node:fs/promises';
import {
    frozenPermissionStorageSchema, inspectFrozenPermissionStorageTable, PERMISSION_STORAGE_TABLES, UUID_MIGRATION_STORAGE,
} from '../modules/database/utils/migrations/permissionSchema';
import baselineForeignKeys from './1794787200000-CanonicalUuidPermissionStorage/baseline-uuid-foreign-keys.json';

/**
 * Owns one stopped-writer UUID conversion and creation of dormant normalized permission storage.
 * The consolidated unpublished identity remains pending when its predecessor is already recorded, without rewriting
 * that history. It preflights the complete source and target schema before its first
 * DDL, supports interruption recovery on the frozen registered baseline and creates only absent normalized tables.
 * Reversal restores the baseline schema around current UUID values after permission down has projected older policies.
 */
export class CanonicalUuidPermissionStorage1794787200000 implements MigrationInterface {
    name = 'CanonicalUuidPermissionStorage1794787200000';

    /**
     * Preflight the frozen Profile/target schema before creating any missing normalized permission table.
     * Use the supplied runner to inspect all existing objects in additive mode and reserve required FK
     * names for missing tables, then convert admitted UUID values and emit frozen columns/keys in dependency order.
     * Existing business values and grants retain their identity; native/guard failures propagate and committed DDL may remain.
     */
    public async up(runner: QueryRunner): Promise<void> {

        // Finish physical Profile and existing target compatibility checks before a target CREATE can commit.
        const conversion = await prepareUuidCanonicalization(runner);
        const tables = await frozenPermissionStorageSchema(runner, projectedUuidTable(conversion, 'profiles'));
        const checks = await getMigrationChecks(runner, PERMISSION_STORAGE_TABLES, 'permission');
        for (const table of tables) {
            await inspectFrozenPermissionStorageTable(runner, table, checks, projectedUuidTable(conversion, table.name));

            // Existing equivalent constraints may use a later/generated name; no DDL will name them here.
            if (!await tableExists(runner, table.name)) {
                for (const key of table.foreignKeys) await assertMigrationForeignKeyNameAvailable(runner, table.name, key.name!);
            }
        }

        // Only complete graph and permission-table admission permits the one-shot conversion to begin.
        await applyUuidCanonicalization(runner, conversion);

        // Only missing targets are created; equivalent installed rows and compatible additive schema stay untouched.
        for (const table of tables) {
            if (await tableExists(runner, table.name)) continue;

            // Missing feature tables are created in dependency order; a failed UUID conversion requires explicit operator recovery.
            const definitions = table.columns.map(migrationSchemaColumnDefinition);
            definitions.push(`PRIMARY KEY (${table.primaryColumns.map(column => `\`${column.name}\``).join(', ')})`);
            for (const index of table.indices) {
                definitions.push(`${index.isUnique ? 'UNIQUE ' : ''}INDEX \`${index.name}\` (${index.columnNames.map(name => `\`${name}\``).join(', ')})`);
            }
            for (const key of table.foreignKeys) {
                definitions.push(`CONSTRAINT \`${key.name}\` FOREIGN KEY (\`${key.columnNames[0]}\`) REFERENCES
                    \`${key.referencedTableName}\` (\`id\`) ON DELETE ${key.onDelete} ON UPDATE ${key.onUpdate}`);
            }
            await runner.query(`CREATE TABLE \`${table.name}\` (${definitions.join(',\n')})
                ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
        }

        // Re-read actual physical metadata after creation; projected preflight alone cannot establish final schema adoption.
        const finalChecks = await getMigrationChecks(runner, PERMISSION_STORAGE_TABLES, 'permission');
        for (const table of tables) await inspectFrozenPermissionStorageTable(runner, table, finalChecks);
    }

    /**
     * Remove the normalized storage and restore the baseline UUID formats on the selected database.
     * Keep current identities and relationships, including rows written after upgrade. The predecessor spelling
     * is no longer available, and normalized-only facts have no destination in the baseline schema.
     */
    public async down(runner: QueryRunner): Promise<void> {
        await restoreBaselineUuidStorage(runner);
    }
}

/** Frozen existing UUID and mixed-target columns; historical migrations never infer their schema from live entities. */
const UUID_COLUMNS: Readonly<Record<string, readonly string[]>> = Object.freeze({
    activity_assignment_recommendations: ['id', 'profile_id', 'item_id', 'source_item_id', 'entity_id'],
    activity_assignments: ['profile_id', 'item_id', 'entity_id'],
    activity_plan_requirement_overrides: ['profile_id', 'entity_id'],
    activity_plan_requirements: ['entity_id'], activity_plan_stay_requirements: ['entity_id'],
    activity_plan_text_fields: ['id', 'entity_id'], activity_plans: ['id', 'owner_id', 'event_id'],
    activity_roles: ['entity_id'], activity_slot_role: ['item_id'], activity_slots: ['id', 'profile_id', 'entity_id'],
    drivers_assignments: ['profile_id', 'item_id', 'entity_id'], drivers_items: ['id', 'profile_id', 'entity_id'],
    drivers_lists: ['id', 'owner_id', 'event_id'], entity_admin_assignments: ['profile_id', 'entity_id'],
    entity_permissions: ['entity_id'], entity_visibility_preferences: ['entity_id', 'profile_id'],
    event_invoice_assignments: ['pool_id'], event_invoice_pools: ['id', 'event_id'], event_invoice_shares: ['pool_id'],
    event_invoice_surcharges: ['pool_id'], event_invoices: ['pool_id', 'recorded_by_profile_id'],
    event_pool_takeovers: ['pool_id'], event_reg_links: ['id', 'profile_id', 'event_id'],
    event_registrations: ['profile_id', 'event_id'], events: ['id', 'owner_id'], guests: ['id'],
    packing_assignments: ['profile_id', 'item_id', 'entity_id'], packing_items: ['id', 'profile_id', 'entity_id'],
    packing_lists: ['id', 'owner_id', 'event_id'], permission_acceptances: ['resource_id'],
    permission_audience_policies: ['resource_id'], permission_group_members: ['group_id', 'profile_id'],
    permission_groups: ['id', 'resource_id'], permission_link_pairs: ['link_id'],
    permission_links: ['id', 'resource_id', 'issuer_profile_id'], permission_personal_policies: ['resource_id', 'profile_id'],
    profiles: ['id', 'guest_id'], survey_combinations: ['profile_id', 'entity_id'],
    survey_responses: ['profile_id', 'entity_id'], surveys: ['id', 'owner_id'],
});

/** Recover a column's baseline storage type while retaining its current nullable and default attributes. */
function baselineUuidColumn(runner: QueryRunner, table: Table, column: TableColumn): TableColumn {
    const type = mixedKind(table.name, column.name) ? 'char' : runner.dataSource.options.type === 'mariadb' ? 'uuid' : 'varchar';
    const length = type === 'uuid' ? '' : '36';

    // String UUIDs used the table encoding, which the forward migration did not modify.
    const baseline = column.clone();
    Object.assign(baseline, {type, length, charset: undefined, collation: undefined});
    return baseline;
}

/** Restore the static UUID graph without a runtime journal, including FKs detached by a prior failed revert. */
async function restoreBaselineUuidStorage(runner: QueryRunner): Promise<void> {

    // An external owner can make a multi-table DROP fail after the server has already removed a prefix.
    if (await migrationTablesHaveExternalReferences(runner, PERMISSION_STORAGE_TABLES)) {
        throw new Error('Cannot revert UUID storage with external references to normalized permission tables');
    }

    const normalized = new Set<string>(PERMISSION_STORAGE_TABLES);
    const tables = await runner.getTables(Object.keys(UUID_COLUMNS).filter(table => !normalized.has(table)));
    const existing = new Map(tables.map(table => [table.name, table]));
    const changes = new Map<string, TableColumn[]>();
    const detached: UuidMigrationForeignKey[] = [];
    const missing: UuidMigrationForeignKey[] = [];

    // Prepare the same baseline definitions on every attempt. TypeORM's charset metadata can omit a column
    // encoding when it matches the database default, which need not be the table's original default.
    for (const table of tables) {
        const columns = table.columns.filter(column => UUID_COLUMNS[table.name].includes(column.name))
            .map(column => baselineUuidColumn(runner, table, column));
        if (columns.length) changes.set(table.name, columns);
    }

    // Keep observed key names and actions. Only keys touching a changed column need detachment.
    for (const table of tables) {
        for (const key of table.foreignKeys) {
            if (changes.get(table.name)?.some(column => key.columnNames.includes(column.name))
                || changes.get(key.referencedTableName)?.some(column => key.referencedColumnNames.includes(column.name))) {
                detached.push({table: table.name, key});
            }
        }
    }

    // InnoDB DDL can commit before TypeORM removes the ledger entry. Recreate a missing baseline key from
    // its frozen definition so a rerun can finish even when that key disappeared in an earlier DDL step.
    for (const [table, keys] of Object.entries(baselineForeignKeys)) {
        const child = existing.get(table);
        if (!child) continue;
        for (const [name, column, parent, onDelete = 'CASCADE', onUpdate = 'CASCADE'] of keys) {
            if (!child.findColumnByName(column) || !existing.get(parent)?.findColumnByName('id')) continue;
            const present = child.foreignKeys.some(key => key.referencedTableName === parent
                && key.columnNames.join() === column && key.referencedColumnNames.join() === 'id');
            if (!present) missing.push({table, key: new TableForeignKey({name, columnNames: [column],
                referencedTableName: parent, referencedColumnNames: ['id'], onDelete, onUpdate})});
        }
    }

    // Remove normalized children before their parents and restore the surviving graph without disabling FK checks.
    await runner.query(`DROP TABLE IF EXISTS ${[...normalized].reverse().map(migrationIdentifier).join(', ')}`);
    for (const {table, key} of detached) {
        await runner.query(`ALTER TABLE ${migrationIdentifier(table)} DROP FOREIGN KEY ${migrationIdentifier(key.name!)}`);
    }
    for (const [table, columns] of changes) {
        const definitions = columns.map(column => `MODIFY ${migrationSchemaColumnDefinition(column)}`);
        await runner.query(`ALTER TABLE ${migrationIdentifier(table)} ${definitions.join(', ')}`);
    }
    for (const reference of [...detached, ...missing]) await addUuidForeignKey(runner, reference);
}

/** Restore one named selected-schema key with its existing columns and reference actions. */
async function addUuidForeignKey(runner: QueryRunner, {table, key}: UuidMigrationForeignKey): Promise<void> {
    await runner.query(`ALTER TABLE ${migrationIdentifier(table)} ADD CONSTRAINT ${migrationIdentifier(key.name!)}
        FOREIGN KEY (${key.columnNames.map(migrationIdentifier).join(', ')}) REFERENCES ${migrationIdentifier(key.referencedTableName)}
        (${key.referencedColumnNames.map(migrationIdentifier).join(', ')}) ON DELETE ${key.onDelete ?? 'RESTRICT'} ON UPDATE ${key.onUpdate ?? 'RESTRICT'}`);
}

/** Exact JSON validity checks are unaffected by UUID text conversion; compound or other checks require review. */
const JSON_COLUMNS: Readonly<Record<string, string>> = Object.freeze({
    event_invoice_pools: 'calculation_snapshot', permission_personal_policies: 'policy_json',
    permission_audience_policies: 'policy_json', permission_groups: 'policy_json',
});

/** Frozen current insert-only Activity trigger body, whose string equality/count behavior survives UUID text conversion. */
const ROLE_TRIGGER = `BEGIN DECLARE v_max SMALLINT; DECLARE v_cnt INT;
    SELECT max_qty INTO v_max FROM activity_slot_role
    WHERE item_id = (SELECT item_id FROM activity_assignments WHERE id = NEW.assignment_id) AND role_id = NEW.role_id;
    IF v_max IS NOT NULL THEN SELECT COUNT(*) INTO v_cnt FROM activity_assignment_roles ar
    JOIN activity_assignments aa ON aa.id = ar.assignment_id
    WHERE aa.item_id = (SELECT item_id FROM activity_assignments WHERE id = NEW.assignment_id) AND ar.role_id = NEW.role_id;
    IF v_cnt >= v_max THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Role capacity reached for this slot'; END IF; END IF; END`;

/** Select mixed-kind storage explicitly instead of assuming that every 36-character field contains a UUID. */
function mixedKind(table: string, column: string): string | undefined {
    if (column === 'resource_id') return 'resource_type';
    return column === 'entity_id' && ['entity_permissions', 'entity_admin_assignments', 'entity_visibility_preferences'].includes(table)
        ? 'entity_type' : undefined;
}

/** Match the full 128-bit hexadecimal spelling without imposing a UUID version, variant or random-generation rule. */
function validUuid(expression: string): string {
    return `(LOWER(${expression}) COLLATE utf8mb4_bin REGEXP :uuidIdentity)`;
}

/** Bind the shared identity grammar at every expression occurrence without SQL string-literal escaping or a copied regex. */
function uuidStatement(query: string): UuidMigrationStatement {
    const parameters = [...query.matchAll(/:uuidIdentity\b/gu)].map(() => UUID_IDENTITY_PATTERN);
    return [query.replaceAll(':uuidIdentity', '?'), parameters];
}

/** Project one admitted source value to the expected final text while retaining unclassified mixed evidence verbatim. */
function canonicalValue(column: UuidMigrationColumn, alias?: string): string {
    const prefix = alias ? `${alias}.` : '';
    const value = `CONVERT(${prefix}${migrationIdentifier(column.name)} USING utf8mb4)`;
    if (!column.mixedKind) return `LOWER(${value})`;

    // A type-tag comparison is byte-exact. Numeric Survey/Event items and unknown kinds never gain UUID semantics.
    const kind = `${prefix}${migrationIdentifier(column.mixedKind)}`;
    return `(CASE WHEN BINARY ${kind} IN (BINARY 'event', BINARY 'packing', BINARY 'drivers', BINARY 'activity',
        BINARY 'survey', BINARY 'packingItem', BINARY 'driversItem', BINARY 'activitySlot') AND ${validUuid(value)}
        THEN LOWER(${value}) ELSE ${value} END)`;
}

/** Resolve the frozen real parent of a UUID reference, excluding scalar issuer attribution and polymorphic targets. */
function parentTable(table: string, column: string): string | undefined {
    if (['profile_id', 'owner_id', 'recorded_by_profile_id'].includes(column)) return 'profiles';
    if (table === 'profiles' && column === 'guest_id') return 'guests';
    if (column === 'event_id') return 'events';
    if (column === 'pool_id') return 'event_invoice_pools';
    if (column === 'group_id') return 'permission_groups';
    if (column === 'link_id') return 'permission_links';
    if (column === 'source_item_id') return 'activity_slots';
    if (column === 'item_id') {

        // Survey item identities are numeric and are intentionally absent from this UUID inventory.
        if (table.startsWith('activity_')) return 'activity_slots';
        if (table.startsWith('drivers_')) return 'drivers_items';
        if (table.startsWith('packing_')) return 'packing_items';
    }
    if (column === 'entity_id' && !mixedKind(table, column)) {
        if (table.startsWith('activity_')) return 'activity_plans';
        if (table.startsWith('drivers_')) return 'drivers_lists';
        if (table.startsWith('packing_')) return 'packing_lists';
        if (table.startsWith('survey_')) return 'surveys';
    }
    return undefined;
}

/** Describe one target column without changing primary keys, defaults, nullability, comments or row lifetimes. */
function targetColumn(source: TableColumn): TableColumn {
    const target = source.clone();
    Object.assign(target, UUID_MIGRATION_STORAGE);
    return target;
}

/** Require supported source storage and exact representability before constructing its lowercase text replacement. */
async function prepareColumn(runner: QueryRunner, table: Table, name: string): Promise<UuidMigrationColumn> {
    const original = table.findColumnByName(name);
    const unsupportedStorage = `UUID migration refused unsupported storage at ${table.name}.${name}; binary encoding is never guessed`;
    if (!original || original.asExpression || original.generatedType || original.isGenerated || original.onUpdate
        || original.default !== undefined && original.default !== null && original.default !== 'NULL'
        || original.comment?.includes('\u0000')
        || !['uuid', 'char', 'varchar'].includes(original.type)) {
        throw new Error(unsupportedStorage);
    }

    // TypeORM omits default widths and character attributes. Read the physical definition before choosing the target shape.
    const storage = await getMigrationColumnStorage(runner, table.name, name);
    if (!storage) throw new Error(`UUID migration refused missing physical storage at ${table.name}.${name}`);
    if (!['uuid', 'char(36)', 'char(255)', 'varchar(36)', 'varchar(255)'].includes(storage.columnType)) {
        throw new Error(unsupportedStorage);
    }
    original.charset = storage.characterSet ?? undefined;
    original.collation = storage.collation ?? undefined;
    const column: UuidMigrationColumn = {name, mixedKind: mixedKind(table.name, name), original,
        target: targetColumn(original), definition: '', changed: false};
    const value = `CONVERT(${migrationIdentifier(name)} USING utf8mb4)`;
    const invalid = column.mixedKind
        ? `(CHAR_LENGTH(${value}) > 36 OR BINARY ${value} <> BINARY CONVERT(CONVERT(${value} USING ascii) USING utf8mb4))`
        : `NOT ${validUuid(value)}`;
    const malformed = await runner.query(...uuidStatement(`SELECT 1 FROM ${migrationIdentifier(table.name)}
        WHERE ${migrationIdentifier(name)} IS NOT NULL AND ${invalid} LIMIT 1`));
    if (malformed.length) throw new Error(`UUID migration refused unrepresentable evidence at ${table.name}.${name}; source unchanged`);

    // Native UUID already returns its logical spelling. Charset conversion is never applied to raw native UUID bytes.
    const changed = await runner.query(...uuidStatement(`SELECT 1 FROM ${migrationIdentifier(table.name)}
        WHERE BINARY ${value} <> BINARY ${canonicalValue(column)} LIMIT 1`));
    column.changed = original.type !== 'varchar' || original.length !== '36'
        || original.charset !== 'ascii' || original.collation !== 'ascii_general_ci' || changed.length > 0;
    const physical = await migrationColumnDefinition(runner, table.name, name, column.target);
    column.definition = physical.replace(/^(`[^`]+` )[^ ]+/u, '$1varchar(36)');
    return column;
}

/** Validate every affected unique key using its complete post-conversion tuple, retaining SQL NULL uniqueness semantics. */
async function validateKeys(runner: QueryRunner, table: UuidMigrationTable): Promise<void> {
    const primary = await getMigrationPrimaryColumns(runner, table.original.name);
    if (!primary.length || table.columns.some(column => column.name === 'id') && primary.join() !== 'id') {
        throw new Error(`UUID migration refused incomplete primary identity on ${table.original.name}`);
    }
    const keys = [{name: 'PRIMARY', columnNames: primary},
        ...table.original.indices.filter(index => index.isUnique), ...table.original.uniques];
    const touching = [...table.original.indices, ...table.original.uniques]
        .filter(index => index.columnNames.some(name => table.columns.some(column => column.name === name)));
    if (await migrationIndexesHavePrefixes(runner, table.original.name, ['PRIMARY', ...touching.map(index => index.name!)])
        || touching.some(index => 'isSpatial' in index && (index.isSpatial || index.isFulltext))) {
        throw new Error(`UUID migration refused an incomplete or unsupported index on ${table.original.name}`);
    }

    // Collisions are rejected rather than merged, including personal-policy/resource/subject composite aliases.
    for (const key of keys) {
        if (!key.columnNames.some(name => table.columns.some(column => column.name === name))) continue;
        const expressions = key.columnNames.map(name => canonicalKeyComponent(table, name));
        const populated = key.columnNames.map(name => `${migrationIdentifier(name)} IS NOT NULL`).join(' AND ');
        const duplicate = await runner.query(...uuidStatement(`SELECT 1 FROM ${migrationIdentifier(table.original.name)} WHERE ${populated}
            GROUP BY ${expressions.join(', ')} HAVING COUNT(*) > 1 LIMIT 1`));
        if (duplicate.length) throw new Error(`UUID migration refused colliding key ${table.original.name}.${key.name}; no rows merged`);
    }
}

/** Compare one unique-key component under the target UUID collation while retaining unrelated key semantics. */
function canonicalKeyComponent(table: UuidMigrationTable, name: string): string {
    const column = table.columns.find(candidate => candidate.name === name);
    return column ? `CONVERT(${canonicalValue(column)} USING ascii) COLLATE ascii_general_ci` : migrationIdentifier(name);
}

/** Encode one complete expected row component with explicit NULL and byte-length framing, preserving exact decimal text. */
function rowEvidenceComponent(table: UuidMigrationTable, name: string): string {
    const column = table.columns.find(candidate => candidate.name === name);
    const expression = column ? canonicalValue(column) : migrationIdentifier(name);
    const encoded = `HEX(CAST(${expression} AS BINARY))`;
    return `IF(${expression} IS NULL, 'N;', CONCAT('V', LENGTH(${encoded}), ':', ${encoded}, ';'))`;
}

/** Order canonical UUID primary components bytewise so source and target streams retain the same deterministic sequence. */
function rowEvidenceOrder(table: UuidMigrationTable, name: string): string {
    const column = table.columns.find(candidate => candidate.name === name);
    return column ? `${canonicalValue(column)} COLLATE utf8mb4_bin` : migrationIdentifier(name);
}

/** Stream hashes of complete canonical expected rows in physical primary-key order using bounded process memory. */
async function tableEvidence(runner: QueryRunner, table: UuidMigrationTable): Promise<UuidMigrationEvidence> {
    const values = table.original.columns.map(source => rowEvidenceComponent(table, source.name));
    const primary = await getMigrationPrimaryColumns(runner, table.original.name);
    const order = primary.map(name => rowEvidenceOrder(table, name));
    const hash = createHash('sha256');
    let count = 0n;
    const stream = await runner.stream(...uuidStatement(`SELECT SHA2(CONCAT(${values.join(', ')}), 256) AS digest
        FROM ${migrationIdentifier(table.original.name)} ORDER BY ${order.join(', ')}`));

    // Iterate the single finite SELECT result once. Async iteration closes the stream on failure; no polling or retry occurs.
    for await (const value of stream) {
        const row = value as unknown as UuidMigrationDigestRow;
        if (typeof row.digest !== 'string' || !/^[0-9a-f]{64}$/u.test(row.digest)) {
            throw new Error('UUID migration could not hash a complete source row');
        }
        hash.update(row.digest);
        count++;
    }
    return {count: count.toString(), sha256: hash.digest('hex')};
}

/** Admit exact real references and reject unknown incoming/outgoing dependencies before a physical UUID field changes. */
async function prepareReferences(runner: QueryRunner, plan: UuidMigrationPlan): Promise<void> {
    const references: UuidMigrationReferenceRow[] = await runner.query(`SELECT TABLE_SCHEMA AS schemaName,
        TABLE_NAME AS tableName, COLUMN_NAME AS columnName, CONSTRAINT_NAME AS constraintName,
        REFERENCED_TABLE_SCHEMA AS parentSchema, REFERENCED_TABLE_NAME AS parentTable,
        REFERENCED_COLUMN_NAME AS parentColumn FROM information_schema.KEY_COLUMN_USAGE
        WHERE REFERENCED_TABLE_NAME IS NOT NULL AND (TABLE_SCHEMA = DATABASE() OR REFERENCED_TABLE_SCHEMA = DATABASE())`);
    for (const reference of references) {
        const child = plan.tables.find(table => reference.schemaName === plan.database && table.original.name === reference.tableName);
        const parent = plan.tables.find(table => reference.parentSchema === plan.database && table.original.name === reference.parentTable);
        const childColumn = child?.columns.find(column => column.name === reference.columnName);
        const parentColumn = parent?.columns.find(column => column.name === reference.parentColumn);
        const changed = childColumn?.changed || parentColumn?.changed;
        if (!changed && !(plan.resumableBaseline && (childColumn || parentColumn))) continue;
        const key = child?.original.foreignKeys.find(candidate => candidate.name === reference.constraintName);
        if (!child || !parent || !childColumn || !parentColumn || !key || key.columnNames.length !== 1
            || key.referencedColumnNames.length !== 1 || parentTable(child.original.name, childColumn.name) !== parent.original.name) {
            throw new Error('UUID migration refused an unclassified physical reference; retain its source schema');
        }
        migrationIdentifier(key.name!);
        if (![key.onDelete ?? 'RESTRICT', key.onUpdate ?? 'RESTRICT'].every(action => ['CASCADE', 'RESTRICT', 'NO ACTION', 'SET NULL'].includes(action))) {
            throw new Error('UUID migration refused unsupported foreign-key actions');
        }
        if (changed && !plan.foreignKeys.some(candidate => candidate.table === child.original.name && candidate.key.name === key.name)) {
            const retained = key.clone();
            retained.referencedTableName = parent.original.name;
            plan.foreignKeys.push({table: child.original.name, key: retained});
        }
    }

    // An installed FK may contain orphans after historical disabled-check writes. Logical UUID equality is proved separately.
    for (const table of plan.tables) {
        for (const column of table.columns) {
            const expected = parentTable(table.original.name, column.name);
            if (!expected) continue;
            const parent = plan.tables.find(candidate => candidate.original.name === expected);
            const parentId = parent?.columns.find(candidate => candidate.name === 'id');
            const found = references.some(reference => reference.schemaName === plan.database && reference.parentSchema === plan.database
                && reference.tableName === table.original.name && reference.columnName === column.name
                && reference.parentTable === expected && reference.parentColumn === 'id');
            if (!parentId || (!found && !plan.missingForeignKeys.some(({table: name, key}) =>
                name === table.original.name && key.columnNames[0] === column.name))) {
                throw new Error(`UUID migration refused missing reference ${table.original.name}.${column.name}`);
            }
            const orphans = await runner.query(`SELECT 1 FROM ${migrationIdentifier(table.original.name)} child
                LEFT JOIN ${migrationIdentifier(expected)} parent ON BINARY ${canonicalValue(column, 'child')} = BINARY ${canonicalValue(parentId, 'parent')}
                WHERE child.${migrationIdentifier(column.name)} IS NOT NULL AND parent.id IS NULL LIMIT 1`);
            if (orphans.length) throw new Error(`UUID migration refused orphaned UUID reference ${table.original.name}.${column.name}`);
        }
    }
}

/**
 * Recognize missing keys only on the registered predecessor and reconstruct them from its frozen graph.
 * Validate the present key definitions, name ownership and retained indexes before scheduling any repair.
 */
async function prepareMissingBaselineKeys(runner: QueryRunner, plan: UuidMigrationPlan): Promise<void> {
    const tables = new Map(plan.tables.map(table => [table.original.name, table.original]));
    const missing: UuidMigrationForeignKey[] = [];

    // Leave complete observed graphs on their ordinary path, including existing equivalent key names.
    for (const [name, keys] of Object.entries(baselineForeignKeys)) {
        const table = tables.get(name);
        for (const [key, column, parent, onDelete = 'CASCADE', onUpdate = 'CASCADE'] of keys) {
            if (!table?.findColumnByName(column) || !tables.get(parent)?.findColumnByName('id')) continue;
            if (table.foreignKeys.some(reference => reference.columnNames.includes(column))) continue;
            missing.push({table: name, key: new TableForeignKey({name: key, columnNames: [column],
                referencedTableName: parent, referencedColumnNames: ['id'], onDelete, onUpdate})});
        }
    }

    // The real TypeORM ledger proves that the frozen graph was once part of this schema.
    const ledger = runner.dataSource.options.migrationsTableName ?? 'migrations';
    if (!await tableExists(runner, ledger)) return;
    const applied: MigrationHistoryRow[] = await runner.query(
        `SELECT name, \`timestamp\` FROM ${migrationIdentifier(ledger)} ORDER BY id DESC LIMIT 4`);
    if (applied.map(row => row.name).join() !== [
        'AddActivityRecommendationPairing1793232000000', 'AddInvoiceProofFiles1793059200000',
        'CascadeActivityRoleDependents1792886400000', 'EstablishBaseline1790985600001',
    ].join() || applied.some(row => Number(row.timestamp) !== Number(row.name.slice(-13)))) return;

    // A valid ledger cannot substitute for an intact predecessor, including UUID-bearing tables without foreign keys.
    const normalized = new Set<string>(PERMISSION_STORAGE_TABLES);
    for (const name of Object.keys(UUID_COLUMNS)) {
        if (!normalized.has(name) && !tables.has(name)) {
            throw new Error(`UUID recovery refused missing baseline table ${name}`);
        }
    }

    // The predecessor must still supply the entire UUID graph, with only known missing keys.
    const frozenNames = new Set<string>();
    for (const [name, keys] of Object.entries(baselineForeignKeys)) {
        const table = tables.get(name);
        for (const [key, column, parent, onDelete = 'CASCADE', onUpdate = 'CASCADE'] of keys) {
            if (!table?.findColumnByName(column) || !tables.get(parent)?.findColumnByName('id')) return;
            frozenNames.add(`${name}:${key}`);
            const actual = table.foreignKeys.filter(reference => reference.columnNames.includes(column));
            const expected = new TableForeignKey({name: key, columnNames: [column], referencedTableName: parent,
                referencedColumnNames: ['id'], onDelete, onUpdate});
            if (actual.length && (actual.length !== 1 || actual[0].name !== key || !sameMigrationForeignKey(actual[0], expected, plan.database))) {
                throw new Error(`UUID recovery refused unexpected baseline reference ${name}.${column}`);
            }
        }
    }

    // Pre-existing receiving tables have their own full admission before any UUID write or ledger completion.
    // Outside those tables only the baseline UUID relationships may already be present.
    for (const table of tables.values()) {
        if (normalized.has(table.name)) continue;
        if (table.foreignKeys.some(key => key.columnNames.some(column => UUID_COLUMNS[table.name].includes(column))
            && !frozenNames.has(`${table.name}:${key.name}`))) {
            throw new Error(`UUID recovery refused unclassified baseline references on ${table.name}`);
        }
    }
    for (const {table, key} of missing) {
        const metadata = tables.get(table)!;
        const column = key.columnNames[0];
        const primary = await getMigrationPrimaryColumns(runner, table);
        if (![primary, ...metadata.indices.map(index => index.columnNames), ...metadata.uniques.map(index => index.columnNames)]
            .some(columns => columns[0] === column)) {
            throw new Error(`UUID recovery refused missing supporting index for ${table}.${column}`);
        }
        await assertMigrationForeignKeyNameAvailable(runner, table, key.name!);
    }
    plan.missingForeignKeys = missing;
    plan.resumableBaseline = true;
}

/** Prepare complete source/schema/value admission and projected target metadata without creating files or mutating a database. */
async function prepareUuidCanonicalization(runner: QueryRunner): Promise<UuidMigrationPlan> {
    const database = await runner.getCurrentDatabase();
    if (!database) throw new Error('UUID migration requires an explicitly selected database');
    const plan: UuidMigrationPlan = {database, tables: [], foreignKeys: [], missingForeignKeys: [],
        resumableBaseline: false, triggers: [], changed: false};
    for (const [name, columns] of Object.entries(UUID_COLUMNS)) {
        const original = await runner.getTable(name);
        if (!original) continue;
        if (original.columns.some(column => column.asExpression || column.generatedType || column.name.startsWith('__uuid_'))) {
            throw new Error(`UUID migration refused unclassified generated/recovery columns on ${name}`);
        }
        const projected = original.clone();
        const create = await runner.query(`SHOW CREATE TABLE ${migrationIdentifier(name)}`) as Array<Record<string, string>>;
        const table: UuidMigrationTable = {original, projected, columns: [], create: create[0]!['Create Table']!,
            evidence: {count: '0', sha256: ''}};
        if (!table.create) throw new Error(`UUID migration refused missing source definition for ${name}`);
        for (const columnName of columns) {
            const column = await prepareColumn(runner, original, columnName);
            table.columns.push(column);
            projected.columns[projected.columns.findIndex(candidate => candidate.name === columnName)] = column.target;
            plan.changed ||= column.changed;
        }
        plan.tables.push(table);
        await validateKeys(runner, table);
    }

    // All participating existing tables must retain transactional foreign-key semantics; no engine/support-floor change is made.
    const names = plan.tables.map(table => table.original.name);
    if (!names.includes('profiles')) throw new Error('UUID migration requires the current Profile baseline');
    const engines = await getMigrationTableEngines(runner, names);
    if (engines.length !== names.length || engines.some(row => row.engine?.toLowerCase() !== 'innodb')) {
        throw new Error('UUID migration refused unsupported table engines');
    }
    await prepareMissingBaselineKeys(runner, plan);
    if (plan.changed || plan.resumableBaseline) {
        const checks = await getMigrationChecks(runner, names, 'UUID canonicalization');
        if (checks.some(check => check.clause.replace(/[`\s]/gu, '').toLowerCase() !== `json_valid(${JSON_COLUMNS[check.tableName] ?? ''})`)) {
            throw new Error('UUID migration refused unclassified CHECK dependencies');
        }
        const dependencies = await runner.query(`SELECT TABLE_NAME AS name FROM information_schema.VIEWS WHERE TABLE_SCHEMA = DATABASE()
            UNION ALL SELECT ROUTINE_NAME AS name FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = DATABASE()
            UNION ALL SELECT EVENT_NAME AS name FROM information_schema.EVENTS WHERE EVENT_SCHEMA = DATABASE() LIMIT 1`);
        if (dependencies.length) throw new Error('UUID migration refused unclassified view, routine or event dependencies');
        plan.triggers = await runner.query(`SELECT TRIGGER_NAME AS name, EVENT_OBJECT_TABLE AS tableName,
            EVENT_MANIPULATION AS event, ACTION_TIMING AS timing, ACTION_STATEMENT AS statement,
            DEFINER AS definer, SQL_MODE AS sqlMode, CHARACTER_SET_CLIENT AS characterSet,
            COLLATION_CONNECTION AS connectionCollation, DATABASE_COLLATION AS databaseCollation
            FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE() ORDER BY BINARY TRIGGER_NAME`);
        if (plan.resumableBaseline && plan.triggers.length !== 1
            || plan.triggers.some(trigger => trigger.name !== 'trg_check_slot_role_limit' || trigger.tableName !== 'activity_assignment_roles'
            || trigger.event !== 'INSERT' || trigger.timing !== 'BEFORE'
            || typeof trigger.statement !== 'string' || trigger.statement.replace(/\s+/gu, ' ').trim() !== ROLE_TRIGGER.replace(/\s+/gu, ' ').trim())) {
            throw new Error('UUID migration refused unclassified trigger dependencies before lowercase backfill');
        }
    }
    await prepareReferences(runner, plan);
    for (const table of plan.tables) table.evidence = await tableEvidence(runner, table);
    return plan;
}

/** Read projected canonical metadata for the permission migration's own complete pre-DDL compatibility checks. */
function projectedUuidTable(plan: UuidMigrationPlan, name: string): Table | undefined {
    return plan.tables.find(table => table.original.name === name)?.projected;
}

/** Flush a new schema-only manifest before any DROP/ALTER; backup provenance is an explicit operator attestation. */
async function saveManifest(plan: UuidMigrationPlan): Promise<void> {
    const path = process.env.SURVEYOR_UUID_MANIFEST;
    const backupReference = process.env.SURVEYOR_UUID_BACKUP_REFERENCE;
    if (!path || !backupReference?.trim()) {
        throw new Error('UUID migration requires stopped writers, a verified backup reference and a new SURVEYOR_UUID_MANIFEST path');
    }
    const file = await open(path, 'wx', 0o600);
    try {

        // Exclusive creation refuses an earlier manifest. Source definitions and preconversion digests are never overwritten.
        await file.writeFile(JSON.stringify({kind: 'surveyor-uuid-preconversion-schema', database: plan.database,
            backupReference, operatorBackupAttestation: true, automaticReplay: false,
            tables: plan.tables.map(table => ({name: table.original.name, create: table.create, evidence: table.evidence})),
            foreignKeys: plan.foreignKeys, triggers: plan.triggers}, null, 2), 'utf8');
        await file.sync();
    } finally {
        await file.close();
    }
}

/** Verify target storage/spelling and every unchanged native schema clause after exact FK restoration. */
async function verifyConvertedSchema(runner: QueryRunner, table: UuidMigrationTable): Promise<void> {
    const changed = table.columns.filter(column => column.changed);
    const metadata = await runner.getTable(table.original.name);
    for (const column of changed) {
        const actual = await getMigrationColumnStorage(runner, table.original.name, column.name);
        const attributes = metadata?.findColumnByName(column.name);
        if (!actual || actual.columnType !== 'varchar(36)' || actual.characterSet !== 'ascii'
            || actual.collation !== 'ascii_general_ci' || actual.isNullable !== column.original.isNullable
            || !attributes || attributes.comment !== column.original.comment || attributes.default !== column.original.default
            || attributes.isPrimary !== column.original.isPrimary || attributes.isGenerated !== column.original.isGenerated
            || attributes.generatedType !== column.original.generatedType || attributes.asExpression !== column.original.asExpression
            || attributes.isUnique !== column.original.isUnique || attributes.unsigned !== column.original.unsigned) {
            throw new Error(`UUID migration target schema reconciliation failed for ${table.original.name}.${column.name}`);
        }
        const spelling = await runner.query(...uuidStatement(`SELECT 1 FROM ${migrationIdentifier(table.original.name)}
            WHERE BINARY CONVERT(${migrationIdentifier(column.name)} USING utf8mb4) <> BINARY ${canonicalValue(column)} LIMIT 1`));
        if (spelling.length) throw new Error(`UUID migration target spelling reconciliation failed for ${table.original.name}.${column.name}`);
    }
    const rows = await runner.query(`SHOW CREATE TABLE ${migrationIdentifier(table.original.name)}`) as Array<Record<string, string>>;
    const actual = rows[0]?.['Create Table'];
    const omitted = changed.map(column => `${migrationIdentifier(column.name)} `);
    const before = table.create.split('\n').filter(line => !omitted.some(prefix => line.trimStart().startsWith(prefix)));
    const after = actual?.split('\n').filter(line => !omitted.some(prefix => line.trimStart().startsWith(prefix)));

    // Native MODIFY/FK restoration can reorder independent secondary indexes. Compare their exact declarations
    // as a multiset, preserving duplicate counts and each compound key's column order/options. All remaining
    // lines, including PRIMARY and FK constraints/actions, unrelated columns, tracking and table options stay ordered.
    const secondaryKey = /^\s*(?:UNIQUE )?KEY /u;
    if (!after
        || before.filter(line => !secondaryKey.test(line)).join('\n') !== after.filter(line => !secondaryKey.test(line)).join('\n')
        || before.filter(line => secondaryKey.test(line)).sort().join('\n') !== after.filter(line => secondaryKey.test(line)).sort().join('\n')) {
        throw new Error(`UUID migration unchanged-schema reconciliation failed for ${table.original.name}; retain its original manifest`);
    }
}

/**
 * Execute the admitted graph conversion, restoring exact FKs and comparing the saved rows afterward.
 * The frozen registered baseline can recover its detached UUID keys on another invocation.
 * Other admitted populated graphs retain their existing recovery inputs.
 */
async function applyUuidCanonicalization(runner: QueryRunner, plan: UuidMigrationPlan): Promise<void> {
    if (!plan.changed && !plan.missingForeignKeys.length) return;

    // The stopped-writer preflight counted every participating source table before any DDL.
    const hasSourceRows = plan.tables.some(table => table.evidence.count !== '0');
    if (!plan.resumableBaseline && (hasSourceRows || process.env.SURVEYOR_UUID_MANIFEST || process.env.SURVEYOR_UUID_BACKUP_REFERENCE)) {
        await saveManifest(plan);
    }

    // DDL commits independently on supported engines. Keep writers stopped and retain any manifest if a step fails.
    for (const {table, key} of plan.foreignKeys) {
        await runner.query(`ALTER TABLE ${migrationIdentifier(table)} DROP FOREIGN KEY ${migrationIdentifier(key.name!)}`);
    }
    for (const table of plan.tables) {
        const changed = table.columns.filter(column => column.changed);
        if (!changed.length) continue;
        await runner.query(`ALTER TABLE ${migrationIdentifier(table.original.name)} ${changed.map(column => `MODIFY ${column.definition}`).join(', ')}`);
        const assignments = changed.map(column => `${migrationIdentifier(column.name)} = ${canonicalValue(column)}`);
        assignments.push(...table.original.columns.filter(column => column.onUpdate)
            .map(column => `${migrationIdentifier(column.name)} = ${migrationIdentifier(column.name)}`));
        await runner.query(...uuidStatement(`UPDATE ${migrationIdentifier(table.original.name)} SET ${assignments.join(', ')}`));
    }
    for (const reference of plan.foreignKeys) await addUuidForeignKey(runner, reference);

    // Full original-row digests include all business, opaque, numeric, tracking and policy data with only admitted UUID spelling projected.
    for (const table of plan.tables) {
        await verifyConvertedSchema(runner, table);
        const actual = await tableEvidence(runner, table);
        if (actual.count !== table.evidence.count || actual.sha256 !== table.evidence.sha256) {
            throw new Error(`UUID migration reconciliation failed for ${table.original.name}; keep writers stopped and retain any schema manifest`);
        }
    }

    // Restore absent known keys only after verifying the schema and rows against this invocation's source.
    for (const reference of plan.missingForeignKeys) await addUuidForeignKey(runner, reference);
    for (const {table, key} of plan.missingForeignKeys) {
        const actual = (await runner.getTable(table))?.foreignKeys.find(reference => reference.name === key.name);
        if (!actual || !sameMigrationForeignKey(actual, key, plan.database)) {
            throw new Error(`UUID recovery failed to restore ${table}.${key.name}`);
        }
    }
}
