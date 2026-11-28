/**
 * Establishes the baseline schema before the later native migrations run.
 * An installation that already has the baseline retains its history and data. A
 * fresh database receives the frozen baseline tables and Activity capacity trigger.
 * A native retry continues only an exact, empty prefix of that setup.
 * The setup uses utf8mb4 and the baseline definitions for the Activity
 * recommendation and stay relations and the personal visibility relation.
 */

import type {MigrationInterface, QueryRunner} from 'typeorm';
import type {
    MigrationBaselineObjectCounts, MigrationEngineSupportRow, MigrationHistoryRow, MigrationObjectRow,
    MigrationSessionSettingRow,
} from '../../types/server/MigrationTypes';
import {migrationIdentifier} from '../modules/database/utils/migrations/columns';
import baseline from './1790985600001-EstablishBaseline/schema.json';

const baselineName = 'EstablishBaseline1790985600001';
const lastBaselineHistoryTimestamp = 1790985600000;
const freshBaselineRefusal = 'Fresh baseline setup requires an empty database or an exact empty prefix';
const createTableDisplayOptions = {
    sql_quote_show_create: 1,
    show_create_table_skip_secondary_engine: 0,
    show_create_table_verbosity: 0,
};
const alternateCreateTableModes = new Set([
    'ANSI', 'ANSI_QUOTES', 'DB2', 'MAXDB', 'MSSQL', 'NO_FIELD_OPTIONS', 'NO_KEY_OPTIONS',
    'NO_TABLE_OPTIONS', 'ORACLE', 'POSTGRESQL',
]);

/** Admit explicit InnoDB creation on the same connection that applies application DDL. */
async function assertInnoDBAvailable(runner: QueryRunner): Promise<void> {
    const [engine]: MigrationEngineSupportRow[] = await runner.query(
        `SELECT SUPPORT AS support FROM information_schema.ENGINES WHERE ENGINE = 'InnoDB'`);
    if (engine?.support !== 'YES' && engine?.support !== 'DEFAULT') {
        throw new Error('The baseline requires InnoDB support');
    }

    // A server can report support while its settings prohibit or replace explicit InnoDB creation.
    const settings: MigrationSessionSettingRow[] = await runner.query(`SHOW SESSION VARIABLES
        WHERE Variable_name IN ('disabled_storage_engines', 'enforce_storage_engine')`);
    const disabled = settings.find(row => row.Variable_name === 'disabled_storage_engines')?.Value ?? '';
    const enforced = settings.find(row => row.Variable_name === 'enforce_storage_engine')?.Value?.trim().toLowerCase() ?? '';
    if (disabled.split(',').some(name => name.trim().toLowerCase() === 'innodb')
        || (enforced && enforced !== 'none' && enforced !== 'innodb')) {
        throw new Error('The baseline requires the server to honor explicit InnoDB creation');
    }
}

/** Read the configured native history without creating, repairing or replacing any record. */
async function hasBaselineHistory(runner: QueryRunner, ledger: string, reverting: boolean): Promise<boolean> {
    const history: MigrationHistoryRow[] = await runner.hasTable(ledger)
        ? await runner.query(`SELECT \`timestamp\`, name FROM ${migrationIdentifier(ledger)}`)
        : [];
    const names = new Set<string>();

    // Earlier records may remain in the ledger. The complete baseline inventory
    // establishes the supported starting point for an existing installation.
    for (const row of history) {
        const timestamp = Number(row.timestamp);
        if (!/^[A-Za-z_$][\w$]*\d{13}$/u.test(row.name) || timestamp !== Number(row.name.slice(-13)) || names.has(row.name)) {
            throw new Error('Invalid identity in the native migration history');
        }
        if (timestamp > lastBaselineHistoryTimestamp && !(reverting && row.name === baselineName)) {
            throw new Error('Unexpected history after the baseline migrations');
        }
        names.add(row.name);
    }

    // Native fresh reversal must be backed by this migration's own executed record.
    if (reverting && !names.delete(baselineName)) throw new Error('Cannot revert baseline without its native migration record');
    if (!names.size) return false;
    if (!baseline.migrationNames.every(name => names.has(name))) {
        throw new Error('An existing database requires the complete baseline migration history');
    }
    return true;
}

/** Read actual application tables and views, excluding the executor's own history table. */
async function readApplicationTables(runner: QueryRunner, ledger: string): Promise<MigrationObjectRow[]> {
    return runner.query(`SELECT TABLE_NAME AS tableName, TABLE_TYPE AS kind FROM information_schema.TABLES
        WHERE BINARY TABLE_SCHEMA = BINARY DATABASE() AND BINARY TABLE_NAME <> BINARY ?`, [ledger]);
}

/** Count stored objects and foreign keys affecting the selected schema before deciding whether it is empty. */
async function readBaselineObjectCounts(runner: QueryRunner): Promise<MigrationBaselineObjectCounts> {
    const [objects]: MigrationBaselineObjectCounts[] = await runner.query(`SELECT (
            EXISTS (SELECT 1 FROM information_schema.ROUTINES WHERE BINARY ROUTINE_SCHEMA = BINARY DATABASE()) OR
            EXISTS (SELECT 1 FROM information_schema.EVENTS WHERE BINARY EVENT_SCHEMA = BINARY DATABASE())
        ) AS otherObjects, (
            SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE BINARY TRIGGER_SCHEMA = BINARY DATABASE()
        ) AS triggerCount, (
            SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE
            WHERE BINARY REFERENCED_TABLE_SCHEMA = BINARY DATABASE() AND BINARY TABLE_SCHEMA <> BINARY DATABASE()
        ) AS externalReferences`);
    return objects!;
}

/** Verify the capacity trigger's identity, firing attributes and shipped rule in the selected schema. */
async function hasBaselineActivityTrigger(runner: QueryRunner): Promise<boolean> {
    const [trigger] = await runner.query(`SELECT ACTION_STATEMENT AS statement FROM information_schema.TRIGGERS
        WHERE BINARY TRIGGER_SCHEMA = BINARY DATABASE() AND BINARY TRIGGER_NAME = 'trg_check_slot_role_limit'
        AND BINARY EVENT_OBJECT_TABLE = 'activity_assignment_roles' AND EVENT_MANIPULATION = 'INSERT'
        AND ACTION_TIMING = 'BEFORE' AND ACTION_ORIENTATION = 'ROW'`);

    // Both engines expose the body without the CREATE statement's final delimiter. Ignore SQL
    // formatting outside literals while preserving the literal contents and server-owned definer.
    const expected = baseline.triggerDdl.slice(baseline.triggerDdl.indexOf('BEGIN')).replace(/;$/u, '');
    const formatBody = (body: string) => body.trim().replace(/'(?:''|[^'])*'|\s+/gu, part => part.startsWith("'") ? part : ' ');
    return typeof trigger?.statement === 'string' && formatBody(trigger.statement) === formatBody(expected);
}

/** Compare the complete table definition without depending on listing order for independent indexes and keys. */
function baselineTableDefinition(ddl: string): string {
    const [header, ...lines] = ddl.trim().split(/\r?\n/u);
    const tableOptions = lines.pop()?.trim() ?? '';
    const tableText = /^\) ENGINE=InnoDB DEFAULT CHARSET=(\w+) COLLATE=(\w+)(?=\s|$)/u.exec(tableOptions);
    const clauses = lines.map(line => line.trim().replace(/,$/u, ''));

    // Some MySQL configurations repeat the inherited collation on text columns. Inspect only
    // the type prefix, treating quoted ENUM values as tokens and retaining distinct collations.
    // A doubled quote belongs to its literal, so a closing quote cannot begin a doubled quote.
    const columnText = /^(`[^`]+` [a-z]+(?:\((?:[^()'\\]|'(?:[^'\\]|''|\\.)*'(?!'))*\))?)(?: CHARACTER SET (\w+))? COLLATE (\w+)(?=\s|$)/u;
    const columns = clauses.filter(clause => clause.startsWith('`')).map(clause => {

        // A missing explicit table default cannot prove that a column attribute is redundant.
        if (!tableText) return clause;
        return clause.replace(columnText, (original, type: string, charset: string | undefined, collation: string) =>
            (!charset || charset === tableText[1]) && collation === tableText[2] ? type : original);
    });

    // SHOW CREATE may list equivalent independent indexes or constraints in a different order.
    const keys = clauses.filter(clause => !clause.startsWith('`')).sort();
    return [header, ...columns, ...keys, tableOptions].join('\n');
}

/** Verify existing tables through actual DDL and a real row lookup before creating anything. */
async function assertEmptyBaselinePrefix(runner: QueryRunner, prefix: ReadonlyMap<string, string>): Promise<void> {

    // Read only the session options that can change how the server prints a frozen table.
    const settings: MigrationSessionSettingRow[] = await runner.query(`SHOW SESSION VARIABLES
        WHERE Variable_name IN ('sql_mode', 'sql_quote_show_create', 'show_create_table_skip_secondary_engine', 'show_create_table_verbosity')`);
    const values = new Map(settings.map(row => [row.Variable_name, row.Value]));
    const overrides = [];
    for (const [name, value] of Object.entries(createTableDisplayOptions)) {
        const reported = values.get(name);
        if (reported !== 'ON' && reported !== 'OFF') continue;
        const original = Number(reported === 'ON');
        if (original !== value) overrides.push({name, value, original});
    }
    const sqlMode = values.get('sql_mode') ?? '';
    if (sqlMode.split(',').some(mode => alternateCreateTableModes.has(mode))) {
        overrides.push({name: 'sql_mode', value: 'NO_ENGINE_SUBSTITUTION', original: sqlMode});
    }

    // Use canonical display on this connection only, restoring its original SQL settings even on refusal.
    const setOptions = `SET ${overrides.map(({name}) => `SESSION ${name} = ?`).join(', ')}`;
    try {
        if (overrides.length) await runner.query(setOptions, overrides.map(option => option.value));

        // Use the original engine-specific CREATE as the comparison owner, including physical FK indexes.
        for (const [name, expected] of prefix) {
            const table = migrationIdentifier(name);
            const [metadata] = await runner.query(`SHOW CREATE TABLE ${table}`) as Array<Record<string, string>>;
            const actual = metadata?.['Create Table'];
            if (!actual || baselineTableDefinition(actual) !== baselineTableDefinition(expected)) {
                throw new Error(`${freshBaselineRefusal}: table definition differs for ${name}`);
            }

            // InnoDB's catalog row counts are estimates and cannot prove the table is empty.
            const [{present}] = await runner.query(`SELECT EXISTS (SELECT 1 FROM ${table}) AS present`);
            if (Number(present)) throw new Error(`${freshBaselineRefusal}: table ${name} contains application rows`);
        }
    } finally {
        if (overrides.length) await runner.query(setOptions, overrides.map(option => option.original));
    }
}

/** Select the frozen definitions for the engine running this migration. */
function baselineTables(runner: QueryRunner): Readonly<Record<string, string>> {
    const engine = runner.dataSource.options.type;
    if (engine !== 'mariadb' && engine !== 'mysql') throw new Error('The baseline requires MariaDB or MySQL');
    return baseline[engine];
}

/** Provide one native starting migration for fresh setup and baseline adoption. */
export class EstablishBaseline1790985600001 implements MigrationInterface {
    name = baselineName;
    transaction = false;

    /** Adopt a released installation or complete only an exact empty prefix of fresh setup. */
    public async up(runner: QueryRunner): Promise<void> {
        const ledger = runner.dataSource.options.migrationsTableName ?? 'migrations';
        const definitions = baselineTables(runner);
        await assertInnoDBAvailable(runner);
        if (await hasBaselineHistory(runner, ledger, false)) {
            if (!await hasBaselineActivityTrigger(runner)) {
                throw new Error('Baseline adoption requires the existing Activity role-capacity trigger with its released definition');
            }
            return;
        }

        // A valid prefix contains exactly the first tables in the dependency-ordered creation sequence.
        const observed = await readApplicationTables(runner, ledger);
        const objects = await readBaselineObjectCounts(runner);
        const tables = Object.entries(definitions);
        const prefix = new Map(tables.slice(0, observed.length));
        if (Number(objects.otherObjects) || Number(objects.externalReferences)
            || observed.some(table => table.kind !== 'BASE TABLE' || !prefix.has(table.tableName))) {
            throw new Error(`${freshBaselineRefusal}: unexpected application objects or dependencies`);
        }

        // The trigger follows every table. Only that single exact trigger is valid before TypeORM records completion.
        const triggerCount = Number(objects.triggerCount);
        if (triggerCount && (triggerCount !== 1 || prefix.size !== tables.length || !await hasBaselineActivityTrigger(runner))) {
            throw new Error(`${freshBaselineRefusal}: unexpected Activity trigger state`);
        }
        if (prefix.size) await assertEmptyBaselinePrefix(runner, prefix);

        // Create only the remaining objects. TypeORM records completion after this method returns.
        for (const [, definition] of tables.slice(prefix.size)) await runner.query(definition);
        if (!triggerCount) await runner.query(baseline.triggerDdl);
    }

    /** Keep an adopted installation intact and remove the tables created by fresh setup. */
    public async down(runner: QueryRunner): Promise<void> {
        const ledger = runner.dataSource.options.migrationsTableName ?? 'migrations';
        if (await hasBaselineHistory(runner, ledger, true)) return;

        // Only the baseline's own table inventory can be removed by fresh reversal.
        const definitions = baselineTables(runner);
        const names = Object.keys(definitions);
        const observed = await readApplicationTables(runner, ledger);
        const objects = await readBaselineObjectCounts(runner);

        // A completed DROP may have committed before TypeORM could delete its own history record.
        if (!observed.length && !Number(objects.otherObjects) && !Number(objects.triggerCount)
            && !Number(objects.externalReferences)) return;

        if (observed.length !== names.length
            || observed.some(table => table.kind !== 'BASE TABLE' || !Object.hasOwn(definitions, table.tableName))) {
            throw new Error('Cannot revert fresh baseline setup with an unexpected table inventory');
        }

        // Reject dependencies owned by another schema or an unexpected trigger before dropping any table.
        const [{otherTriggers}] = await runner.query(`SELECT COUNT(*) AS otherTriggers FROM information_schema.TRIGGERS
            WHERE BINARY TRIGGER_SCHEMA = BINARY DATABASE()
            AND (TRIGGER_NAME <> 'trg_check_slot_role_limit' OR EVENT_OBJECT_TABLE <> 'activity_assignment_roles')`);
        if (Number(objects.externalReferences) || Number(otherTriggers)) {
            throw new Error('Cannot revert fresh baseline setup with external references or unexpected triggers');
        }

        // Child tables go first. The owned trigger leaves with its Activity table.
        await runner.query(`DROP TABLE ${names.reverse().map(migrationIdentifier).join(', ')}`);
    }
}
