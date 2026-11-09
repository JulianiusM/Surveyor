/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {TableForeignKey} from 'typeorm';
import type {QueryRunner, Table, TableColumn} from 'typeorm';
import type {
    IdColumnMetadata, MigrationCheckMetadata, MigrationCheckRow, MigrationColumnStorage, MigrationEngineRow,
    MigrationObjectRow, MigrationPrimaryColumnRow, MigrationIndexColumnRow, MigrationReference,
    MigrationReferencePlan, MigrationRollbackCheck,
} from '../../../../types/MigrationTypes';

/** Quote only migration-authored identifiers, never arbitrary SQL fragments. */
function migrationIdentifier(value: string): string {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/u.test(value)) throw new Error('Unsupported migration identifier');
    return `\`${value}\``;
}

/** Refuse a rollback before any write when its older schema cannot represent retained evidence.
 * Callers supply frozen predicates and bound values; this read-only preflight neither rewrites defaults
 * nor grants permission to discard data. Complete every check before issuing any rollback DDL or mutation. */
export async function assertMigrationRollbackPreservesData(queryRunner: QueryRunner,
    checks: readonly MigrationRollbackCheck[]): Promise<void> {
    for (const check of checks) {

        // Missing optional historical tables/columns have no value to lose; partial comparison sources must be complete.
        const table = migrationIdentifier(check.table);
        if (check.column) migrationIdentifier(check.column);
        if (!await tableExists(queryRunner, check.table)) continue;
        if (check.column && !await columnExists(queryRunner, check.table, check.column)) continue;
        for (const dependency of check.dependencies ?? []) {
            migrationIdentifier(dependency);
            if (!await columnExists(queryRunner, check.table, dependency)) {
                throw new Error(`Cannot revert ${check.table}: missing preservation source ${dependency}`);
            }
        }

        // A single retained counterexample is enough to refuse. Values stay parameterized and all source rows stay untouched.
        if (!check.predicate.trim()) throw new Error('A migration preservation predicate is required');
        const rows = await queryRunner.query(`SELECT 1 FROM ${table} WHERE ${check.predicate} LIMIT 1`,
            [...check.parameters ?? []]);
        if (rows.length) throw new Error(`Cannot revert ${check.table}: ${check.reason}; preserve the data and use a compatible version or paired restore`);
    }
}

/** Copy a parent's physical representation without its identity, generation or default ownership. */
export function migrationReferenceColumn(parent: TableColumn, name: string, nullable = false): TableColumn {

    // Keep the caller's relation lifetime independent of the parent's generated identity.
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

/** Read the physical UUID encoding without applying today's entity or driver defaults. */
export async function getMigrationColumnEncoding(queryRunner: QueryRunner, table: string,
    column: string): Promise<IdColumnMetadata | null> {
    const rows: IdColumnMetadata[] = await queryRunner.query(`SELECT COLUMN_TYPE AS columnType,
        CHARACTER_SET_NAME AS characterSet, COLLATION_NAME AS collation
        FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`, [table, column]);
    return rows[0] ?? null;
}

/** Render the historical UUID storage accepted by existing Activity FK migrations.
 * Keep raw physical spelling and their existing text/binary/native admission scope. */
export function migrationUuidStorageDefinition(column: IdColumnMetadata, identity: string): string {
    const text = /^(?:var)?char\([1-9][0-9]*\)$/iu.test(column.columnType);
    const binary = /^(?:var)?binary\([1-9][0-9]*\)$/iu.test(column.columnType);
    if (!text && !binary && !/^uuid$/iu.test(column.columnType)) {
        throw new Error(`Unexpected column type in ${identity.toLowerCase()} ID metadata`);
    }
    if (!text) return column.columnType;

    // Character identifiers cannot be bound as values; validate before rendering DDL.
    if (!column.characterSet || !column.collation) throw new Error(`${identity} text ID character metadata is missing`);
    for (const [label, value] of [['character set', column.characterSet], ['collation', column.collation]]) {
        if (!/^[A-Za-z0-9_]+$/u.test(value!)) throw new Error(`Unexpected ${label} in ${identity.toLowerCase()} ID metadata`);
    }
    return `${column.columnType} CHARACTER SET ${column.characterSet} COLLATE ${column.collation}`;
}

/** Render shared column attributes while retaining distinct historical and new-schema contracts. */
function migrationColumnAttributes(column: TableColumn, physical: boolean, emitNullability: boolean): string {
    let definition = '';

    // Physical copies retain quoted metadata, comments and generated expressions.
    // Authored schema columns omit those historical-only additions and JSON character attributes.
    const character = physical || column.type !== 'json';
    const quote = physical ? '"' : '';
    if (character && column.charset) definition += ` CHARACTER SET ${quote}${column.charset}${quote}`;
    if (character && column.collation) definition += ` COLLATE ${quote}${column.collation}${quote}`;
    if (physical && column.asExpression) definition += ` AS (${column.asExpression}) ${column.generatedType ?? 'VIRTUAL'}`;
    if (emitNullability) definition += column.isNullable ? ' NULL' : ' NOT NULL';
    if (column.isGenerated && column.generationStrategy === 'increment') definition += ' AUTO_INCREMENT';
    if (physical && column.comment) {
        const comment = column.comment.replaceAll('\\', '\\\\').replaceAll("'", "''").replaceAll('\u0000', '');
        definition += ` COMMENT '${comment}'`;
    }
    if (column.default !== undefined && column.default !== null) definition += ` DEFAULT ${column.default}`;
    if (column.onUpdate) definition += ` ON UPDATE ${column.onUpdate}`;
    return definition;
}

/** Render a frozen, migration-authored new column without reading a live entity or source column. */
export function migrationSchemaColumnDefinition(column: TableColumn): string {
    let type = column.type === 'json' ? 'JSON' : column.type;
    if (column.enum) type += `(${column.enum.map(value => `'${value}'`).join(', ')})`;
    else if (column.length) type += `(${column.length})`;
    else if (column.precision !== undefined && column.precision !== null) type += `(${column.precision})`;
    if (column.unsigned) type += ' UNSIGNED';
    return `${migrationIdentifier(column.name)} ${type}${migrationColumnAttributes(column, false, true)}`;
}

/** Quote configured metadata identifiers separately, preserving literal punctuation. */
function migrationMetadataPath(queryRunner: QueryRunner): string {

    // Native bookkeeping uses the configured metadata-table database, which
    // remains distinct from the generated column's selected historical schema.
    const options = queryRunner.dataSource.options;
    const database = 'database' in options && typeof options.database === 'string' ? options.database : undefined;
    return [...(database ? [database] : []), queryRunner.dataSource.metadataTableName]
        .map(part => `\`${part.replaceAll('`', '``')}\``).join('.');
}

/** Render an existing physical column for migration-authored ADD/CHANGE SQL.
 * TableColumn normalizes numeric display widths and ZEROFILL, so retain the
 * actual source type plus the caller's cloned non-primary column attributes. */
export async function migrationColumnDefinition(queryRunner: QueryRunner, table: string,
    sourceColumn: string, column: TableColumn): Promise<string> {

    // Read the complete stored type before writing: normalized ORM metadata
    // alone cannot preserve numeric display width or a ZEROFILL attribute.
    const rows = await queryRunner.query(`SELECT COLUMN_TYPE AS columnType FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`, [table, sourceColumn]);
    if (rows.length !== 1 || typeof rows[0].columnType !== 'string') {
        throw new Error(`Missing migration column metadata for ${table}.${sourceColumn}`);
    }

    // MariaDB excludes NULL/NOT NULL on generated columns. Ordinary reference
    // clones and nullable registration changes retain their selected nullability.
    const emitNullability = !(queryRunner.dataSource.options.type === 'mariadb' && column.asExpression
        && ['VIRTUAL', 'STORED'].includes(column.generatedType ?? 'VIRTUAL'));
    return `${migrationIdentifier(column.name)} ${rows[0].columnType}${migrationColumnAttributes(column, true, emitNullability)}`;
}

/** Retain native ADD/CREATE generated-expression bookkeeping after its DDL.
 * Callers choose the original generated-column condition; undefined optional
 * values keep database defaults rather than being converted into explicit NULL. */
export async function recordMigrationGeneratedColumn(queryRunner: QueryRunner, table: Table | string,
    column: TableColumn): Promise<void> {

    // Resolve the same historical target rather than recording an entity name
    // from today's application metadata or inventing another schema owner.
    const target = queryRunner.dataSource.driver.parseTableName(table);
    const schema = target.database ?? await queryRunner.getCurrentDatabase();
    const schemaValue = schema === undefined ? 'DEFAULT' : '?';
    const expressionValue = column.asExpression === undefined ? 'DEFAULT' : '?';
    await queryRunner.query(`INSERT INTO ${migrationMetadataPath(queryRunner)}
        (\`database\`, \`schema\`, \`table\`, \`type\`, \`name\`, \`value\`)
        VALUES (DEFAULT, ${schemaValue}, ?, ?, ?, ${expressionValue})`,
        [...(schema === undefined ? [] : [schema]), target.tableName, 'GENERATED_COLUMN', column.name,
        ...(column.asExpression === undefined ? [] : [column.asExpression])]);
}

/** Drop an owned migration table in its established FK/index/table order.
 * Preserve generated-column bookkeeping if a pre-existing table has it, using
 * the same selected schema and configured TypeORM metadata table. */
export async function dropMigrationTable(queryRunner: QueryRunner, name: string): Promise<void> {

    // Public getTable reloads physical metadata, including after earlier raw DDL;
    // no cached pre-migration dependency list supplies authority for these drops.
    const table = await queryRunner.getTable(name);
    if (!table) throw new Error(`Missing migration table ${name}`);
    const generated = table.columns.filter(column => column.generatedType);
    const schema = generated.length ? await queryRunner.getCurrentDatabase() : undefined;

    // These separate writes preserve the native drop's committed DDL prefix;
    // replacing it with one DROP TABLE would change partial-failure behavior.
    for (const key of table.foreignKeys) await dropFkConstraint(queryRunner, name, key.name!);
    for (const index of table.indices) {
        await queryRunner.query(`DROP INDEX \`${index.name}\` ON ${migrationIdentifier(name)}`);
    }
    await queryRunner.query(`DROP TABLE ${migrationIdentifier(name)}`);

    // Only generated columns require ORM bookkeeping; the migration's own
    // tables have none, but already-present schema still keeps this old cleanup.
    if (generated.length) {
        for (const column of generated) {
            await queryRunner.query(`DELETE FROM ${migrationMetadataPath(queryRunner)} WHERE \`type\` = ? AND \`name\` = ?
                ${schema ? 'AND `schema` = ?' : ''} AND \`table\` = ?`,
                ['GENERATED_COLUMN', column.name, ...(schema ? [schema] : []), name]);
        }
    }
}

/** Read physical storage without normalizing native UUIDs or binary encodings.
 * The returned definition deliberately excludes identity, uniqueness and defaults. */
export async function getMigrationColumnStorage(queryRunner: QueryRunner, table: string,
    column: string): Promise<MigrationColumnStorage | null> {
    migrationIdentifier(table);
    migrationIdentifier(column);
    const rows = await queryRunner.query(`SELECT COLUMN_TYPE AS columnType,
        CHARACTER_SET_NAME AS characterSet, COLLATION_NAME AS collation,
        IS_NULLABLE AS nullable, EXTRA AS extra, COLUMN_DEFAULT AS defaultValue
        FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [table, column]);
    if (!rows.length) return null;
    if (rows.length !== 1) throw new Error('Ambiguous migration column metadata');
    const row = rows[0];
    const columnType = String(row.columnType).toLowerCase().replace(/\s+/gu, ' ').trim();
    const text = /^(?:var)?char\([1-9][0-9]*\)$/u.test(columnType);
    const binary = /^(?:var)?binary\([1-9][0-9]*\)$/u.test(columnType);
    const integer = /^(?:tinyint|smallint|mediumint|int|bigint)(?:\([1-9][0-9]*\))?(?: unsigned)?(?: zerofill)?$/u.test(columnType);
    if (!text && !binary && !integer && columnType !== 'uuid') {
        throw new Error(`Unsupported identifier storage for ${table}.${column}`);
    }

    // Character identifiers cannot be SQL-bound; validate metadata before DDL.
    let definition = columnType;
    if (text) {
        if (typeof row.characterSet !== 'string' || typeof row.collation !== 'string'
            || !/^[A-Za-z0-9_]+$/u.test(row.characterSet) || !/^[A-Za-z0-9_]+$/u.test(row.collation)) {
            throw new Error(`Missing or unsupported character storage for ${table}.${column}`);
        }
        definition = migrationUuidStorageDefinition({columnType, characterSet: row.characterSet, collation: row.collation}, `${table}.${column}`);
    } else if (row.characterSet !== null || row.collation !== null) {
        throw new Error(`Unexpected character attributes for ${table}.${column}`);
    }
    if (!['YES', 'NO'].includes(row.nullable)) throw new Error('Missing migration column nullability');
    return {columnType, characterSet: row.characterSet, collation: row.collation,
        isNullable: row.nullable === 'YES', extra: String(row.extra ?? ''), defaultValue: row.defaultValue, definition};
}

/** Compare the physical attributes required by an actual foreign key. */
export function sameMigrationColumnStorage(left: IdColumnMetadata, right: IdColumnMetadata, caseInsensitive = false): boolean {
    if (caseInsensitive) {

        // Historical Activity alignment compares metadata spelling without case;
        // stricter reference admission compares its already-normalized values exactly.
        return left.columnType.toLowerCase() === right.columnType.toLowerCase()
            && (left.characterSet ?? '').toLowerCase() === (right.characterSet ?? '').toLowerCase()
            && (left.collation ?? '').toLowerCase() === (right.collation ?? '').toLowerCase();
    }
    return left.columnType === right.columnType && left.characterSet === right.characterSet && left.collation === right.collation;
}

/** Resolve omitted driver-default lengths without changing the frozen column definition. */
export function migrationColumnLength(queryRunner: QueryRunner, column: TableColumn): string {
    return column.length || queryRunner.dataSource.driver.dataTypeDefaults[column.type]?.length?.toString() || '';
}

/** Normalize metadata's quoted integer defaults; leave SQL expressions untouched. */
export function migrationColumnDefault(column: TableColumn): unknown {
    const value: unknown = column.default;
    if (value === null || value === 'NULL') return undefined;
    return typeof value === 'string' && /^'-?(?:0|[1-9][0-9]*)'$/.test(value) ? value.slice(1, -1) : value;
}

/** Read only the selected schema's actual engines; callers own their acceptance policy. */
export async function getMigrationTableEngines(queryRunner: QueryRunner, tables: readonly string[]): Promise<MigrationEngineRow[]> {
    return queryRunner.query(`SELECT TABLE_NAME AS tableName, ENGINE AS engine FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (${tables.map(() => '?').join(',')})`, [...tables]);
}

/** ORM metadata omits prefix lengths; inspect the actual named physical index components. */
export async function migrationIndexesHavePrefixes(queryRunner: QueryRunner, table: string,
    indexes: readonly string[]): Promise<boolean> {
    const rows = await queryRunner.query(`SELECT INDEX_NAME FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND BINARY TABLE_NAME = BINARY ?
            AND INDEX_NAME IN (${indexes.map(() => '?').join(',')}) AND SUB_PART IS NOT NULL LIMIT 1`, [table, ...indexes]);
    return rows.length > 0;
}

/** Compare a complete physical index with migration-owned full ascending columns.
 * A different/absent, prefix, expression or non-BTREE index is not an exact match;
 * the caller retains its original migration path rather than silently accepting it. */
export async function migrationIndexMatches(queryRunner: QueryRunner, table: string, index: string,
    columns: readonly string[], unique: boolean): Promise<boolean> {
    migrationIdentifier(table);
    migrationIdentifier(index);
    for (const column of columns) migrationIdentifier(column);
    if (!columns.length) return false;

    // ORM TableIndex hydration omits prefix lengths and does not explicitly order
    // every driver's metadata rows. Read all components with their real ordinals.
    const rows: MigrationIndexColumnRow[] = await queryRunner.query(`SELECT COALESCE(COLUMN_NAME, '') AS columnName,
        NON_UNIQUE AS nonUnique, SUB_PART AS prefixLength, COLLATION AS direction, INDEX_TYPE AS indexType
        FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND BINARY TABLE_NAME = BINARY ?
            AND INDEX_NAME = ? ORDER BY SEQ_IN_INDEX`, [table, index]);
    return rows.length === columns.length && rows.every((row, ordinal) => row.columnName === columns[ordinal]
        && Number(row.nonUnique) === (unique ? 0 : 1) && row.prefixLength === null
        && row.direction === 'A' && row.indexType === 'BTREE');
}

/** Read primary-key order from index ordinals, independent of Table.columns ordering. */
export async function getMigrationPrimaryColumns(queryRunner: QueryRunner, table: string): Promise<string[]> {
    const rows: MigrationPrimaryColumnRow[] = await queryRunner.query(`SELECT COLUMN_NAME AS columnName
        FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND BINARY TABLE_NAME = BINARY ?
            AND INDEX_NAME = 'PRIMARY' ORDER BY SEQ_IN_INDEX`, [table]);
    return rows.map(row => row.columnName);
}

/** A foreign key installed with checks disabled cannot prove current reference integrity. */
export async function migrationReferenceHasOrphans(queryRunner: QueryRunner, table: string,
    column: string, parent: string, parentColumn: string, parentExists = true): Promise<boolean> {

    // A missing parent table cannot be joined; every retained non-NULL child is then unresolved.
    const rows = parentExists
        ? await queryRunner.query(`SELECT 1 FROM ${migrationIdentifier(table)} child LEFT JOIN ${migrationIdentifier(parent)} parent
            ON parent.${migrationIdentifier(parentColumn)} = child.${migrationIdentifier(column)}
            WHERE child.${migrationIdentifier(column)} IS NOT NULL AND parent.${migrationIdentifier(parentColumn)} IS NULL LIMIT 1`)
        : await queryRunner.query(`SELECT 1 FROM ${migrationIdentifier(table)} WHERE ${migrationIdentifier(column)} IS NOT NULL LIMIT 1`);
    return rows.length > 0;
}

/** Resolve actual CHECK ownership before reading optional clause metadata.
 * No checks means no dependency on CHECK_CONSTRAINTS; missing clauses never mean absence. */
export async function getMigrationChecks(queryRunner: QueryRunner, tables: readonly string[], context = 'migration'): Promise<MigrationCheckRow[]> {
    const placeholders = tables.map(() => '?').join(',');
    const owners: Omit<MigrationCheckRow, 'clause'>[] = await queryRunner.query(`SELECT TABLE_NAME AS tableName,
        CONSTRAINT_NAME AS constraintName FROM information_schema.TABLE_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_TYPE = 'CHECK' AND TABLE_NAME IN (${placeholders})`, [...tables]);
    if (!owners.length) return [];
    const rows: MigrationCheckMetadata[] = await queryRunner.query(`SELECT metadataCheck.*, constraintOwner.TABLE_NAME AS ownerTable
        FROM information_schema.TABLE_CONSTRAINTS constraintOwner INNER JOIN information_schema.CHECK_CONSTRAINTS metadataCheck
            ON metadataCheck.CONSTRAINT_SCHEMA = constraintOwner.CONSTRAINT_SCHEMA
                AND metadataCheck.CONSTRAINT_NAME = constraintOwner.CONSTRAINT_NAME
        WHERE constraintOwner.CONSTRAINT_SCHEMA = DATABASE() AND constraintOwner.CONSTRAINT_TYPE = 'CHECK'
            AND constraintOwner.TABLE_NAME IN (${placeholders})`, [...tables]);

    // Some engines allow repeated check names. Never borrow another table's clause.
    const checks = rows.filter(row => row.TABLE_NAME === undefined || row.TABLE_NAME === row.ownerTable)
        .map(row => ({tableName: row.ownerTable, constraintName: row.CONSTRAINT_NAME, clause: row.CHECK_CLAUSE}));
    for (const owner of owners) {
        const definitions = checks.filter(check => check.tableName === owner.tableName && check.constraintName === owner.constraintName);
        if (definitions.length !== 1 || typeof definitions[0]!.clause !== 'string' || !definitions[0]!.clause.trim()) {
            throw new Error(`Incomplete ${context} CHECK definition on ${owner.tableName}.${owner.constraintName}`);
        }
    }
    return checks;
}

/** MariaDB treats NO ACTION as immediate RESTRICT; preserve either spelling. */
function referenceAction(action: string | undefined): string {
    const value = (action ?? 'RESTRICT').toUpperCase();
    return value === 'NO ACTION' ? 'RESTRICT' : value;
}

/** Compare full FK mappings independently of constraint names; schema qualification is caller-scoped. */
export function sameMigrationForeignKey(actual: TableForeignKey, expected: TableForeignKey, database?: string): boolean {
    const targets = database ? [expected.referencedTableName, `${database}.${expected.referencedTableName}`] : [expected.referencedTableName];
    return actual.columnNames.join() === expected.columnNames.join()
        && targets.includes(actual.referencedTableName)
        && (!database || !actual.referencedDatabase || actual.referencedDatabase === database)
        && actual.referencedColumnNames.join() === expected.referencedColumnNames.join()
        && referenceAction(actual.onDelete) === referenceAction(expected.onDelete)
        && referenceAction(actual.onUpdate) === referenceAction(expected.onUpdate);
}

/** Validate complete FK mappings and name collisions before changing any table. */
function inspectReferenceConstraints(table: Table, reference: MigrationReference, database: string): boolean {
    const expected = reference.foreignKey;
    let present = false;
    for (const key of table.foreignKeys) {
        const usesColumn = key.columnNames.includes(reference.column);
        if (!usesColumn && key.name !== expected?.name) continue;
        const target = new TableForeignKey({columnNames: [reference.column], referencedTableName: reference.referencedTable,
            referencedColumnNames: [reference.referencedColumn], onDelete: expected?.onDelete ?? key.onDelete,
            onUpdate: expected?.onUpdate ?? key.onUpdate});
        if (!sameMigrationForeignKey(key, target, database)) {
            throw new Error(`Incompatible existing reference for ${reference.table}.${reference.column}`);
        }
        present = true;
    }
    return present;
}

/** Validate schema-wide FK name ownership before any table is changed.
 * A caller replacing a proven same-table legacy target owns that conversion;
 * an ordinary supporting index can legitimately survive a failed FK add. */
export async function assertMigrationForeignKeyNameAvailable(queryRunner: QueryRunner, table: string,
    name: string): Promise<void> {
    migrationIdentifier(table);
    migrationIdentifier(name);
    const constraints = await queryRunner.query(`SELECT TABLE_NAME AS tableName, CONSTRAINT_TYPE AS kind
        FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = ?`,
        [name]) as Array<MigrationObjectRow>;
    if (constraints.some(constraint => constraint.kind === 'FOREIGN KEY' && constraint.tableName !== table
        || constraint.tableName === table && constraint.kind !== 'FOREIGN KEY')) {
        throw new Error(`Incompatible migration constraint name ${name}`);
    }
}

/** Refuse unproved structural dependencies before retiring a migration column.
 * Callers separately prove replacement values or require the column to be empty. */
export async function assertMigrationColumnCanBeRetired(queryRunner: QueryRunner, table: string,
    column: string): Promise<void> {
    migrationIdentifier(table);
    migrationIdentifier(column);
    const metadata = await queryRunner.getTable(table);
    const field = metadata?.findColumnByName(column);
    if (!metadata || !field) throw new Error(`Missing retiring-column metadata for ${table}.${column}`);
    if (field.isPrimary || field.isGenerated || field.asExpression
        || metadata.uniques.some(index => index.columnNames.includes(column))
        || metadata.indices.some(index => index.columnNames.includes(column) && (index.isUnique || index.columnNames.length !== 1))) {
        throw new Error(`Unsupported retiring-column dependencies on ${table}.${column}`);
    }

    // The installed MySQL driver does not load CHECK constraints. Generated
    // dependencies can live in another column, so inspect real schema metadata.
    const checks = await queryRunner.query(`SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_TYPE = 'CHECK' LIMIT 1`, [table]);
    const generated = await queryRunner.query(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COALESCE(GENERATION_EXPRESSION, '') <> '' LIMIT 1`, [table]);
    const incoming = await queryRunner.query(`SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE
        WHERE REFERENCED_TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME = ? AND REFERENCED_COLUMN_NAME = ? LIMIT 1`, [table, column]);
    const prefixes = await queryRunner.query(`SELECT INDEX_NAME FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? AND SUB_PART IS NOT NULL LIMIT 1`, [table, column]);
    if (checks.length || generated.length || incoming.length || prefixes.length) {
        throw new Error(`Unproved CHECK, generated, prefix-index or incoming reference dependency on ${table}.${column}`);
    }
}

/** Refuse coercion of populated or structurally dependent mismatched columns. */
async function admitEmptyReferenceAlignment(queryRunner: QueryRunner, reference: MigrationReference,
    child: MigrationColumnStorage, table: Table): Promise<void> {
    const column = table.findColumnByName(reference.column);
    if (!column || column.isPrimary || column.isGenerated || column.asExpression || child.extra
        || child.defaultValue !== null && child.defaultValue !== 'NULL') {
        throw new Error(`Cannot safely align existing ${reference.table}.${reference.column}`);
    }
    if (table.foreignKeys.some(key => key.columnNames.includes(reference.column))) {
        throw new Error(`Existing constraint prevents empty reference alignment on ${reference.table}.${reference.column}`);
    }

    // Reuse the same actual-schema dependency admission as verified retirement;
    // neither a computed sibling nor an unloaded CHECK may hide a coercion path.
    await assertMigrationColumnCanBeRetired(queryRunner, reference.table, reference.column);
    const populated = await queryRunner.query(`SELECT 1 FROM ${migrationIdentifier(reference.table)}
        WHERE ${migrationIdentifier(reference.column)} IS NOT NULL LIMIT 1`);
    if (populated.length) throw new Error(`Populated incompatible reference ${reference.table}.${reference.column}`);
}

/** Prove the real storage engines and complete unique key can support this FK.
 * ORM index metadata omits prefix lengths, so inspect actual index components. */
async function requireReferenceTable(queryRunner: QueryRunner, reference: MigrationReference): Promise<Table> {
    const engines = await getMigrationTableEngines(queryRunner, [reference.table, reference.referencedTable]);
    const expected = new Set([reference.table, reference.referencedTable]);
    if (engines.length !== expected.size || engines.some(row => row.engine?.toLowerCase() !== 'innodb')) {
        throw new Error(`Missing or unsupported reference table engine for ${reference.table}.${reference.column}`);
    }
    const unique = await queryRunner.query(`SELECT INDEX_NAME FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND NON_UNIQUE = 0
        GROUP BY INDEX_NAME HAVING COUNT(*) = 1 AND MAX(COLUMN_NAME) = ? AND MAX(SUB_PART) IS NULL`,
        [reference.referencedTable, reference.referencedColumn]);
    if (!unique.length) throw new Error(`Parent identifier lacks a complete unique key for ${reference.table}.${reference.column}`);
    const table = await queryRunner.getTable(reference.table);
    if (!table) throw new Error(`Missing reference child table ${reference.table}`);
    return table;
}

/** Admit every reference before the first DDL, retaining populated compatible values.
 * Run only while application writers are stopped under the migration procedure. */
export async function prepareMigrationReferences(queryRunner: QueryRunner,
    references: readonly MigrationReference[]): Promise<MigrationReferencePlan[]> {
    const [context] = await queryRunner.query('SELECT DATABASE() AS selectedDatabase');
    if (typeof context?.selectedDatabase !== 'string' || !context.selectedDatabase) throw new Error('No selected migration schema');
    const plans: MigrationReferencePlan[] = [];
    const seen = new Set<string>();
    for (const reference of references) {

        // Resolve all parents/children and metadata before allowing additive DDL.
        for (const name of [reference.table, reference.column, reference.referencedTable, reference.referencedColumn]) migrationIdentifier(name);
        if (reference.foreignKey) migrationIdentifier(reference.foreignKey.name);
        const key = `${reference.table}.${reference.column}`;
        if (seen.has(key)) throw new Error(`Repeated migration reference ${key}`);
        seen.add(key);
        const storage = await getMigrationColumnStorage(queryRunner, reference.referencedTable, reference.referencedColumn);
        if (!storage) throw new Error(`Missing migration reference metadata for ${key}`);
        const table = await requireReferenceTable(queryRunner, reference);
        const foreignKeyPresent = inspectReferenceConstraints(table, reference, context.selectedDatabase);
        if (reference.foreignKey) {
            await assertMigrationForeignKeyNameAvailable(queryRunner, reference.table, reference.foreignKey.name);
        }
        const child = await getMigrationColumnStorage(queryRunner, reference.table, reference.column);
        let action: MigrationReferencePlan['action'] = 'add';
        if (child) {
            action = sameMigrationColumnStorage(child, storage) ? 'preserve' : 'align';
            if (action === 'align') await admitEmptyReferenceAlignment(queryRunner, reference, child, table);
            else {

                // Existing FKs may have been installed while checks were disabled.
                if (await migrationReferenceHasOrphans(queryRunner, reference.table, reference.column,
                    reference.referencedTable, reference.referencedColumn)) throw new Error(`Unresolved reference ${key}`);
            }
        }
        plans.push({reference, storage, action, foreignKeyPresent});
    }
    return plans;
}

/** Apply only completely admitted references and preserve any completed prefix.
 * Recheck before DDL; no row deletion or populated-column coercion is performed. */
export async function applyMigrationReferences(queryRunner: QueryRunner,
    admitted: readonly MigrationReferencePlan[]): Promise<void> {
    const plans = await prepareMigrationReferences(queryRunner, admitted.map(plan => plan.reference));
    for (let index = 0; index < plans.length; index++) {
        if (!sameMigrationColumnStorage(plans[index]!.storage, admitted[index]!.storage)) throw new Error('Referenced storage changed after migration preflight');
    }

    // No primary, unique, generated or default attribute is copied from parents.
    for (const plan of plans) {
        if (plan.action === 'preserve') continue;
        const operation = plan.action === 'add' ? 'ADD COLUMN' : 'MODIFY COLUMN';
        await queryRunner.query(`ALTER TABLE ${migrationIdentifier(plan.reference.table)} ${operation}
            ${migrationIdentifier(plan.reference.column)} ${plan.storage.definition} NULL`);
    }

    // Recheck new physical columns and all rows before installing missing FKs.
    const completed = await prepareMigrationReferences(queryRunner, plans.map(plan => plan.reference));
    for (const plan of completed) {
        const constraint = plan.reference.foreignKey;
        if (!constraint || plan.foreignKeyPresent) continue;
        await createConstraint(queryRunner, plan.reference.table, constraint.name,
            `FOREIGN KEY (${migrationIdentifier(plan.reference.column)}) REFERENCES ${migrationIdentifier(plan.reference.referencedTable)}
            (${migrationIdentifier(plan.reference.referencedColumn)}) ON DELETE ${constraint.onDelete} ON UPDATE ${constraint.onUpdate}`);
    }
}

/** Test a column name inside the connection's current schema, without changing it. */
export async function columnExists(
    queryRunner: QueryRunner,
    table: string,
    column: string
): Promise<boolean> {

    // Bind object names as metadata values rather than interpolating a target schema.
    const result = await queryRunner.query(
        `
            SELECT COUNT(*) as count
            FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = ?
              AND COLUMN_NAME = ?
        `,
        [table, column]
    );

    return result[0].count > 0;
}

/** Test one migration-authored constraint in this connection's schema. */
export async function constraintExists(
    queryRunner: QueryRunner,
    table: string,
    constraint: string
): Promise<boolean> {

    // Restrict information_schema to DATABASE() before answering the migration guard.
    const result = await queryRunner.query(
        `
            SELECT COUNT(*) as count
            FROM information_schema.TABLE_CONSTRAINTS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = ?
              AND CONSTRAINT_NAME = ?
        `,
        [table, constraint]
    );

    return result[0].count > 0;
}

/** Test one table name in the active schema without selecting application records. */
export async function tableExists(
    queryRunner: QueryRunner,
    table: string
): Promise<boolean> {

    // The caller's selected connection owns the target; no fallback database is used.
    const result = await queryRunner.query(
        `
            SELECT COUNT(*) as count
            FROM information_schema.TABLES
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = ?
        `,
        [table]
    );

    return result[0].count > 0;
}

/** Test a named index on one table in the already selected migration schema. */
export async function indexExists(
    queryRunner: QueryRunner,
    table: string,
    index: string
): Promise<boolean> {

    // Bound table/index metadata values keep this guard local to DATABASE().
    const result = await queryRunner.query(
        `
            SELECT COUNT(*) as count
            FROM information_schema.STATISTICS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = ?
              AND INDEX_NAME = ?
        `,
        [table, index]
    );

    return result[0].count > 0;
}

export async function addColumn(queryRunner: QueryRunner, table: string, column: string, type: string, params: string = '') {
    return await queryRunner.query(`ALTER TABLE \`${table}\`
        ADD \`${column}\` ${type} ${params}`);
}

/** Apply a migration-authored column definition only when its metadata is absent. */
export async function addColumnIfNotExists(queryRunner: QueryRunner, table: string, column: string, type: string, params?: string) {

    // Reuse this same runner for the existence check and the existing DDL operation.
    if (!await columnExists(queryRunner, table, column)) {
        return await addColumn(queryRunner, table, column, type, params);
    }
}

export async function dropColumn(queryRunner: QueryRunner, table: string, column: string) {
    return await queryRunner.query(`ALTER TABLE \`${table}\`
        DROP COLUMN \`${column}\``);
}

/** Preserve an idempotent migration drop using the current connection's metadata. */
export async function dropColumnIfExists(queryRunner: QueryRunner, table: string, column: string) {

    // An absent column remains a no-op rather than an unconditional DDL failure.
    if (await columnExists(queryRunner, table, column)) {
        return await dropColumn(queryRunner, table, column);
    }
}

export async function createConstraint(queryRunner: QueryRunner, table: string, constraint: string, definition: string) {
    return await queryRunner.query(`ALTER TABLE \`${table}\`
        ADD CONSTRAINT \`${constraint}\` ${definition}`);
}

/** Create the supplied migration constraint only after a same-schema absence check. */
export async function createConstraintIfNotExists(queryRunner: QueryRunner, table: string, constraint: string, definition: string) {

    // Definition text is owned by the migration; this helper changes no validation policy.
    if (!await constraintExists(queryRunner, table, constraint)) {
        return await createConstraint(queryRunner, table, constraint, definition);
    }
}

export async function dropFkConstraint(queryRunner: QueryRunner, table: string, constraint: string) {
    return await queryRunner.query(`ALTER TABLE \`${table}\`
        DROP FOREIGN KEY \`${constraint}\``);
}

/** Drop a migration-selected foreign key only while its named constraint exists. */
export async function dropFkConstraintIfExists(queryRunner: QueryRunner, table: string, constraint: string) {

    // The guard and DDL use the same runner and retain the caller's operation order.
    if (await constraintExists(queryRunner, table, constraint)) {
        return await dropFkConstraint(queryRunner, table, constraint);
    }
}

/** Create a nonunique migration index if this schema does not already contain it. */
export async function createIndexIfNotExists(queryRunner: QueryRunner, table: string, index: string, columns: string) {

    // Identifiers/column expressions remain migration-authored; existing indexes are retained.
    if (!await indexExists(queryRunner, table, index)) {
        return await queryRunner.query(`CREATE INDEX \`${index}\` ON \`${table}\` (${columns})`);
    }
}

/** Create the requested unique migration index only when its name is absent. */
export async function createUniqueIndexIfNotExists(queryRunner: QueryRunner, table: string, index: string, columns: string) {

    // Preserve existing data/constraint failure behavior by delegating the same DDL.
    if (!await indexExists(queryRunner, table, index)) {
        return await queryRunner.query(`CREATE UNIQUE INDEX \`${index}\` ON \`${table}\` (${columns})`);
    }
}

/** Drop only an existing migration-selected index on the current connection. */
export async function dropIndexIfExists(queryRunner: QueryRunner, table: string, index: string) {

    // Missing metadata retains the old idempotent no-op path.
    if (await indexExists(queryRunner, table, index)) {
        return await queryRunner.query(`DROP INDEX \`${index}\` ON \`${table}\``);
    }
}
