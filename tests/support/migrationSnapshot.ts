/**
 * Reads independently comparable physical migration evidence from a caller-guarded disposable schema.
 * The helpers preserve actual primary-key order, table definitions, trigger attributes and every selected row rather
 * than trusting loaded ORM column order.
 * Temporal SQL casts retain fractional precision; byte/date/bigint normalization makes repeated reads stable without
 * decoding policy semantics.
 * This owner performs only metadata/data reads and does not admit a database target or run a migration on the caller's
 * behalf.
 */

import type {TestNamedRow, TestValueCallback} from '../../src/types/tests/TestTypes';
import type {MigrationSnapshotSnapshotMigrationDatabaseNameType} from '../../src/types/tests/TestMigrationTypes';
import type {IdColumnMetadata, MigrationColumnStorage} from '../../src/types/server/MigrationTypes';
import type {DataSourceOptions, QueryRunner} from 'typeorm';

/**
 * Render the two owned resource-type fixtures without turning MySQL's displayed default collation into explicit charset DDL.
 * Require the captured table default to agree with separately observed physical defaults and the original column storage.
 * Only the exact implicit varchar(32) NOT NULL clause may inherit that default; explicit charsets and unknown attributes stay verbatim.
 * Return DDL only: raw snapshots, refusal comparisons and recovered-schema comparison retain their separate unchanged contracts.
 */
export function replayFixtureImplicitResourceType(definition: string, original: MigrationColumnStorage,
    tableEncoding: Pick<IdColumnMetadata, 'characterSet' | 'collation'>, engine: DataSourceOptions['type']): string {
    if (engine !== 'mysql') return definition;
    const lines = definition.split('\n');
    const columns = lines.map((line, index) => ({line, index})).filter(({line}) => /^\s*`resource_type` /u.test(line));
    if (columns.length !== 1) throw new Error('Expected one captured fixture resource-type column');
    const column = columns[0]!;
    const implicit = /^(\s*`resource_type` varchar\(32\)) COLLATE ([A-Za-z0-9_]+)( NOT NULL,?)$/u.exec(column.line);
    if (!implicit) return definition;

    // SHOW CREATE can display an implicit default COLLATE. Replaying it explicitly changes MySQL's serialization flag.
    const defaults = /\bDEFAULT CHARSET=([A-Za-z0-9_]+) COLLATE=([A-Za-z0-9_]+)(?: |$)/u.exec(lines.at(-1)!);
    if (!defaults || defaults[1] !== tableEncoding.characterSet || defaults[2] !== tableEncoding.collation) {
        throw new Error('Captured fixture table defaults differ from physical metadata');
    }
    if (original.columnType !== 'varchar(32)' || original.isNullable || original.extra || original.defaultValue !== null
        || original.characterSet !== tableEncoding.characterSet || original.collation !== tableEncoding.collation
        || implicit[2] !== original.collation) return definition;

    // Remove only this proven redundant token from replay SQL; every other native line and attribute remains exact.
    lines[column.index] = implicit[1]! + implicit[3]!;
    return lines.join('\n');
}

/**
 * Read the supplied table's primary-key columns in their real SQL index order.
 * The held runner supplies the selected schema, and a bound table predicate prevents a table name from becoming SQL
 * syntax.
 * Return an empty array when no primary-key entries exist; do not infer order from TypeORM Table.columns.
 */
export async function readPrimaryKeyColumns(runner: QueryRunner, tableName: string): Promise<string[]> {
    const rows: TestNamedRow[] = await runner.query(`SELECT COLUMN_NAME AS name FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND BINARY TABLE_NAME = BINARY ? AND INDEX_NAME = 'PRIMARY'
        ORDER BY SEQ_IN_INDEX`, [tableName]);
    return rows.map(row => row.name);
}

/**
 * Normalize one driver-returned value into stable snapshot evidence without changing its meaning.
 * Buffers retain hex bytes, Date/bigint values retain explicit textual forms, and arrays/objects are recursively
 * copied with deterministic object-key order.
 * SQL temporal columns are cast before this helper is called, so JavaScript Date precision does not become the
 * migration-preservation oracle.
 */
function migrationValue(value: unknown): unknown {
    if (Buffer.isBuffer(value)) return {bytes: value.toString('hex')};
    if (value instanceof Date) return {timestamp: value.toISOString()};
    if (typeof value === 'bigint') return {integer: value.toString()};
    if (Array.isArray(value)) return value.map(migrationValue);
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right))
            .map(([key, item]) => [key, migrationValue(item)]));
    }
    return value;
}

/**
 * Read complete physical table/trigger/row evidence from the caller's already guarded disposable schema.
 * An optional table predicate bounds selected fixtures; without it every actual base table is included, independently
 * of loaded ORM entities.
 * Names come from metadata and are escaped as identifiers, temporal columns are SQL-cast to retain fractional
 * precision, and rows are normalized/sorted for comparison.
 * Query failure rejects the snapshot; this function admits no database target and performs no DDL or data mutation.
 */
export async function snapshotMigrationDatabase(runner: QueryRunner, includeTable?: TestValueCallback<string, boolean>) {
    const tables = await runner.query(`SELECT TABLE_NAME AS name FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' ORDER BY BINARY TABLE_NAME`) as Array<TestNamedRow>;
    const triggers = await runner.query(`SELECT EVENT_OBJECT_TABLE AS tableName, TRIGGER_NAME AS name,
        EVENT_MANIPULATION AS event, ACTION_TIMING AS timing, ACTION_STATEMENT AS statement,
        ACTION_ORIENTATION AS orientation, DEFINER AS definer, SQL_MODE AS sqlMode,
        CHARACTER_SET_CLIENT AS characterSet, COLLATION_CONNECTION AS connectionCollation,
        DATABASE_COLLATION AS databaseCollation, CAST(CREATED AS CHAR) AS created
        FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE()
        ORDER BY BINARY EVENT_OBJECT_TABLE, BINARY TRIGGER_NAME`) as Array<Record<string, unknown>>;

    // All tables belong to this already guarded schema. One current metadata
    // read preserves the same ordered projections without a round trip per table.
    // Do not cache it across snapshots: migrations can change the physical shape.
    const columns = await runner.query(`SELECT TABLE_NAME AS tableName, COLUMN_NAME AS name, DATA_TYPE AS type
        FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
        ORDER BY BINARY TABLE_NAME, ORDINAL_POSITION`) as Array<MigrationSnapshotSnapshotMigrationDatabaseNameType>;
    const snapshot = [];

    // Identifiers come only from same-schema metadata; escape any literal backtick
    // before the SQL identifier position, never interpolate a selected database.
    for (const {name} of tables) {
        if (includeTable && !includeTable(name)) continue;
        const identifier = `\`${name.replaceAll('`', '``')}\``;
        const definition = await runner.query(`SHOW CREATE TABLE ${identifier}`) as Array<Record<string, string>>;

        // SQL text retains all six timestamp fractional digits. JavaScript Date
        // hydration would hide a migration changing only the saved microseconds.
        const projection = columns.filter(column => column.tableName === name).map(column => {
            const key = `\`${column.name.replaceAll('`', '``')}\``;
            return ['datetime', 'timestamp', 'time', 'date'].includes(column.type)
                ? `CAST(${key} AS CHAR) AS ${key}` : key;
        }).join(', ');
        const rows = await runner.query(`SELECT ${projection} FROM ${identifier}`) as Array<Record<string, unknown>>;
        snapshot.push({name, definition: definition[0]!['Create Table'],
            rows: rows.map(row => JSON.stringify(migrationValue(row))).sort(),
            triggers: triggers.filter(trigger => trigger.tableName === name).map(trigger => JSON.stringify(migrationValue(trigger)))});
    }
    return snapshot;
}

/**
 * Compare explicitly reconstructed recovery schemas without treating independent index declaration order as data.
 * Preserve complete rows, triggers and ordered nonindex SHOW CREATE clauses. Only secondary KEY declarations are
 * compared as a multiset, retaining each name, compound column order, prefix, option and duplicate occurrence.
 * Return a detached comparison projection; raw snapshots and ordinary refusal comparisons remain unchanged.
 */
export function comparableMigrationRecoverySnapshot(snapshot: Awaited<ReturnType<typeof snapshotMigrationDatabase>>) {
    return snapshot.map(table => {
        const lines = table.definition.split('\n');
        const secondaryKey = /^\s*(?:UNIQUE )?KEY /u;

        // Restoring an FK can reorder its supporting secondary index. PRIMARY and FK clauses remain ordered evidence.
        return {...table, definition: lines.filter(line => !secondaryKey.test(line)).join('\n'),
            secondaryIndexes: lines.filter(line => secondaryKey.test(line)).sort()};
    });
}
