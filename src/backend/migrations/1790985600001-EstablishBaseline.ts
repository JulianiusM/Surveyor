/**
 * Establishes the baseline schema before the later native migrations run.
 * An installation that already has the baseline retains its history and data. An
 * empty database receives the frozen baseline tables and Activity capacity trigger.
 * The setup uses utf8mb4 and the baseline definitions for the Activity
 * recommendation and stay relations and the personal visibility relation.
 */

import type {MigrationInterface, QueryRunner} from 'typeorm';
import type {MigrationEngineSettingRow, MigrationEngineSupportRow, MigrationHistoryRow, MigrationObjectRow} from '../../types/server/MigrationTypes';
import {migrationIdentifier} from '../modules/database/utils/migrations/columns';
import baseline from './1790985600001-EstablishBaseline/schema.json';

const baselineName = 'EstablishBaseline1790985600001';
const lastBaselineHistoryTimestamp = 1790985600000;

/** Admit explicit InnoDB creation on the same connection that applies application DDL. */
async function assertInnoDBAvailable(runner: QueryRunner): Promise<void> {
    const [engine]: MigrationEngineSupportRow[] = await runner.query(
        `SELECT SUPPORT AS support FROM information_schema.ENGINES WHERE ENGINE = 'InnoDB'`);
    if (engine?.support !== 'YES' && engine?.support !== 'DEFAULT') {
        throw new Error('The baseline requires InnoDB support');
    }

    // A server can report support while its settings prohibit or replace explicit InnoDB creation.
    const settings: MigrationEngineSettingRow[] = await runner.query(`SHOW SESSION VARIABLES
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
    if (!await runner.hasTable(ledger)) return false;
    const history: MigrationHistoryRow[] = await runner.query(
        `SELECT \`timestamp\`, name FROM ${migrationIdentifier(ledger)}`);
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
    if (reverting) names.delete(baselineName);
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

/** Require the frozen capacity trigger before adopting existing baseline data. */
async function assertBaselineActivityTrigger(runner: QueryRunner): Promise<void> {
    const [trigger] = await runner.query(`SELECT ACTION_STATEMENT AS statement FROM information_schema.TRIGGERS
        WHERE BINARY TRIGGER_SCHEMA = BINARY DATABASE() AND BINARY TRIGGER_NAME = 'trg_check_slot_role_limit'
        AND BINARY EVENT_OBJECT_TABLE = 'activity_assignment_roles' AND EVENT_MANIPULATION = 'INSERT'
        AND ACTION_TIMING = 'BEFORE' AND ACTION_ORIENTATION = 'ROW'`);

    // Both engines expose the body without the CREATE statement's final delimiter. Preserve definer
    // and other server-owned metadata while comparing the actual capacity rule with the frozen definition.
    const expected = baseline.triggerDdl.slice(baseline.triggerDdl.indexOf('BEGIN')).replace(/;$/u, '');
    if (typeof trigger?.statement !== 'string'
        || trigger.statement.replace(/\s+/gu, ' ').trim() !== expected.replace(/\s+/gu, ' ').trim()) {
        throw new Error('Baseline adoption requires the existing Activity role-capacity trigger with its released definition');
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

    /** Check server capability for both paths and create baseline objects only for an empty database. */
    public async up(runner: QueryRunner): Promise<void> {
        const ledger = runner.dataSource.options.migrationsTableName ?? 'migrations';
        const definitions = baselineTables(runner);
        await assertInnoDBAvailable(runner);
        if (await hasBaselineHistory(runner, ledger, false)) {
            await assertBaselineActivityTrigger(runner);
            return;
        }

        // Reject a partial or unrelated schema before creating its first released table.
        const observed = await readApplicationTables(runner, ledger);
        const [{extraObjects}] = await runner.query(`SELECT (
            EXISTS (SELECT 1 FROM information_schema.ROUTINES WHERE BINARY ROUTINE_SCHEMA = BINARY DATABASE()) OR
            EXISTS (SELECT 1 FROM information_schema.EVENTS WHERE BINARY EVENT_SCHEMA = BINARY DATABASE())
        ) AS extraObjects`);
        if (observed.length || Number(extraObjects)) throw new Error('Fresh baseline setup requires an empty database');

        // Stored definitions have explicit defaults and follow parent-before-child dependency order.
        for (const definition of Object.values(definitions)) await runner.query(definition);
        await runner.query(baseline.triggerDdl);
    }

    /** Keep an adopted installation intact and remove the tables created by fresh setup. */
    public async down(runner: QueryRunner): Promise<void> {
        const ledger = runner.dataSource.options.migrationsTableName ?? 'migrations';
        if (await hasBaselineHistory(runner, ledger, true)) return;

        // Only the baseline's own table inventory can be removed by fresh reversal.
        const definitions = baselineTables(runner);
        const names = Object.keys(definitions);
        const observed = await readApplicationTables(runner, ledger);
        if (observed.length !== names.length
            || observed.some(table => table.kind !== 'BASE TABLE' || !Object.hasOwn(definitions, table.tableName))) {
            throw new Error('Cannot revert fresh baseline setup with an unexpected table inventory');
        }

        // Reject dependencies owned by another schema or an unexpected trigger before dropping any table.
        const [{externalReferences, otherTriggers}] = await runner.query(`SELECT (
            SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE
            WHERE BINARY REFERENCED_TABLE_SCHEMA = BINARY DATABASE() AND BINARY TABLE_SCHEMA <> BINARY DATABASE()
        ) AS externalReferences, (
            SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE BINARY TRIGGER_SCHEMA = BINARY DATABASE()
                AND (TRIGGER_NAME <> 'trg_check_slot_role_limit' OR EVENT_OBJECT_TABLE <> 'activity_assignment_roles')
        ) AS otherTriggers`);
        if (Number(externalReferences) || Number(otherTriggers)) throw new Error('Cannot revert fresh baseline setup with external references or unexpected triggers');

        // Child tables go first. The owned trigger leaves with its Activity table.
        await runner.query(`DROP TABLE ${names.reverse().map(migrationIdentifier).join(', ')}`);
    }
}
