/**
 * Selects the native migration sequence for an empty database, the rc.12 upgrade
 * checkpoint, or a database already on the common sequence. The TypeORM executor
 * remains the sole writer of migration history.
 */

import {createHash} from 'node:crypto';
import {DataSource, MigrationExecutor, type MigrationInterface, type QueryRunner} from 'typeorm';
import {assertDrainedRootPolicies} from '../../../../migrations/1795564800000-ConvertPermissions';
import {EstablishCurrentSchema1795651200000, inspectCurrentSchema} from '../../../../migrations/1795651200000-EstablishCurrentSchema';
import type {MigrationHistoryRow, MigrationRunOptions, SelectedMigrationCommand} from '../../../../../types/server/MigrationTypes';
import {matchesRc12Upgrade} from './rc12Upgrade';

const releaseEnd = 1790985600000;
const convergenceName = EstablishCurrentSchema1795651200000.name;
const convergenceTime = 1795651200000;
const releasedUpgrade = [
    'CascadeActivityRoleDependents1792886400000',
    'AddInvoiceProofFiles1793059200000',
    'AddActivityRecommendationPairing1793232000000',
    'CanonicalUuidPermissionStorage1794787200000',
    'AddPermissionLinkConfirmation1794960000000',
    'ConvertPermissions1795564800000',
];

/** Read the native identity without depending on TypeORM's display or lookup order. */
function migrationName(migration: MigrationInterface): string {
    return migration.name ?? migration.constructor.name;
}

/** Use TypeORM's timestamp convention to delimit the frozen release and its upgrade sequence. */
function migrationTime(name: string): number {
    return Number(name.slice(-13));
}

/**
 * Read the existing native ledger without creating or fixing it. Positive, ordered
 * IDs may have gaps. Timestamp and identity must agree, and names must be unique.
 */
async function readNativeHistory(runner: QueryRunner): Promise<MigrationHistoryRow[]> {
    if (!await runner.hasTable('migrations')) return [];

    // Check physical widths and engine without the driver's default-length normalization.
    const [definition] = await runner.query('SHOW CREATE TABLE migrations');
    const ledger: string | undefined = definition['Create Table'];
    const nativeLedger = /^CREATE TABLE `migrations` \(\n  `id` int(?:\(11\))? NOT NULL AUTO_INCREMENT,\n  `timestamp` bigint(?:\(20\))? NOT NULL,\n  `name` varchar\(255\)(?: COLLATE (\w+))? NOT NULL,\n  PRIMARY KEY \(`id`\)\n\) ENGINE=InnoDB(?: AUTO_INCREMENT=\d+)? DEFAULT CHARSET=\w+(?: COLLATE=(\w+))?$/u;
    const shape = ledger && nativeLedger.exec(ledger);
    if (!shape || (shape[1] && shape[1] !== shape[2])) {
        throw new Error('Migration history does not match the native TypeORM table');
    }

    const rows: MigrationHistoryRow[] = await runner.query('SELECT id, `timestamp`, name FROM migrations ORDER BY id');
    const seen = new Set<string>();
    for (const row of rows) {
        if (!Number.isSafeInteger(row.id) || row.id < 1 || !/^[A-Za-z_$][\w$]*\d{13}$/u.test(row.name)
            || migrationTime(row.name) !== Number(row.timestamp) || seen.has(row.name)) {
            throw new Error('Invalid or duplicate identity in native migration history');
        }
        seen.add(row.name);
    }
    return rows;
}

/** A synchronized current schema can join the native sequence when its live proof paths are already owned. */
async function requireCurrentData(runner: QueryRunner): Promise<void> {
    const untracked: unknown[] = await runner.query(`SELECT 1 FROM event_invoices AS invoice
        WHERE invoice.proof_path IS NOT NULL AND invoice.proof_path <> ''
            AND NOT EXISTS (SELECT 1 FROM invoice_proof_files AS proof
                WHERE proof.id = SHA2(BINARY invoice.proof_path, 256)
                    AND BINARY proof.path = BINARY invoice.proof_path AND proof.state = 'ATTACHED')
        LIMIT 1`);
    if (untracked.length) throw new Error('Current schema has invoice proofs without attached ownership records');
}

/** Route by genuine history and schema. Earlier definitions are available only to describe existing records. */
async function selectMigrations(runner: QueryRunner, registry: MigrationInterface[],
    history: MigrationHistoryRow[]): Promise<MigrationInterface[]> {
    const baseline = registry.findIndex(migration => migrationName(migration) === convergenceName);
    if (baseline < 0) throw new Error('Current schema migration is missing from the generated registry');
    const earlier = registry.slice(0, baseline);
    const common = registry.slice(baseline);
    const upgrade = earlier.filter(migration => migrationTime(migrationName(migration)) > releaseEnd);
    if (upgrade.map(migrationName).join() !== releasedUpgrade.join()) throw new Error('The frozen rc.12 upgrade inventory has changed');
    const recorded = new Set(history.map(row => row.name));
    const known = new Set(registry.map(migrationName));
    const recordedEarlier = earlier.filter(migration => recorded.has(migrationName(migration)));
    const recordedRelease = recordedEarlier.filter(migration => migrationTime(migrationName(migration)) <= releaseEnd);

    // Released identities may survive from an older installation. No unknown post-release
    // identity may qualify the current sequence or allow a later migration to overtake it.
    const firstUpgrade = history.findIndex(row => Number(row.timestamp) > releaseEnd);
    const afterRelease = firstUpgrade < 0 ? [] : history.slice(firstUpgrade).map(row => row.name);
    if (afterRelease.some(name => migrationTime(name) <= releaseEnd)) throw new Error('Released migration recorded after the upgrade');
    if (afterRelease.some(name => !known.has(name))) throw new Error('Unknown post-rc.12 migration identity');
    const completed = afterRelease.filter(name => migrationTime(name) < convergenceTime);
    if (completed.some((name, index) => name !== releasedUpgrade[index])) {
        throw new Error('Post-rc.12 migration history is not an ordered prefix');
    }
    const completedCommon = afterRelease.slice(completed.length);
    if (afterRelease.slice(0, completed.length).some((name, index) => name !== completed[index])
        || completedCommon.some((name, index) => name !== common.map(migrationName)[index])
        || completedCommon.length && completed.length > 0 && completed.length !== upgrade.length) {
        throw new Error('Current migration history is not an ordered prefix');
    }
    if (recorded.has(convergenceName)) return [...recordedEarlier, ...common];

    const schema = await inspectCurrentSchema(runner);
    if (schema === 'empty' || schema === 'prefix') {
        if (history.length) throw new Error('Migration history exists for an incomplete fresh schema');
        return common;
    }
    if (schema === 'current' || schema === 'current-without-trigger') {
        await requireCurrentData(runner);
        if (!completed.length) return [...recordedEarlier, ...common];
        if (completed.length < releasedUpgrade.length - 1) throw new Error('Permission conversion history does not match the current schema');

        // The physical destination can precede the ledger insert after both predecessor drops commit.
        if (completed.length === releasedUpgrade.length - 1) await assertDrainedRootPolicies(runner);
        return [...recordedRelease, ...upgrade, ...common];
    }

    // With no recorded suffix, require the entire released starting point. A recorded suffix
    // cannot turn a different application or earlier schema into a candidate for conversion.
    if (completed.length === upgrade.length || !await matchesRc12Upgrade(runner, completed.length)) {
        throw new Error('Database is outside the qualified v0.2.3-rc.12 migration path');
    }
    return [...recordedRelease, ...upgrade, ...common];
}

/** CLI and disposable bootstrap datasource that selects migrations before TypeORM can write history. */
export class SurveyorMigrationDataSource extends DataSource {

    /** Apply pending definitions and record only operations executed by the native executor. */
    override async runMigrations(options?: MigrationRunOptions) {
        this.requireNativeExecution(options);
        return this.withSelectedMigrations(executor => executor.executePendingMigrations());
    }

    /** Show the same admitted sequence that the normal migration command would run. */
    override async showMigrations(): Promise<boolean> {
        return this.withSelectedMigrations(executor => executor.showMigrations());
    }

    /** Revert the latest supported native step, keeping the historical upgrade floor intact. */
    override async undoLastMigration(options?: MigrationRunOptions): Promise<void> {
        this.requireNativeExecution(options);
        return this.withSelectedMigrations((executor, history) => {
            const last = history.at(-1);
            if (last && Number(last.timestamp) <= releaseEnd) throw new Error('Reversion cannot cross the rc.12 migration floor');
            return executor.undoLastMigration();
        });
    }

    /** Preserve the per-migration transaction and prohibit manufactured history. */
    private requireNativeExecution(options?: MigrationRunOptions): void {
        if (options?.fake || (options?.transaction && options.transaction !== 'each')) {
            throw new Error('Surveyor migrations require native execution with per-migration transactions');
        }
    }

    /**
     * Hold a database-scoped lock and one connection from admission through native execution.
     * This coordinates migration commands; operators still stop application writers before upgrading.
     */
    private async withSelectedMigrations<T>(execute: SelectedMigrationCommand<T>): Promise<T> {
        if (!this.isInitialized) throw new Error('Initialize the migration datasource before selecting migrations');
        const runner = this.createQueryRunner();
        try {
            const database = await runner.getCurrentDatabase();
            if (!database) throw new Error('Select a database before running Surveyor migrations');
            const lock = `surveyor:migrations:${createHash('sha256').update(database).digest('hex').slice(0, 40)}`;
            const [result] = await runner.query('SELECT GET_LOCK(?, 0) AS acquired', [lock]);
            if (Number(result.acquired) !== 1) throw new Error('Another migration command owns this database');

            // Switch only the list read by the native executor, and restore it for the next invocation.
            const registry = [...this.migrations];
            try {
                const history = await readNativeHistory(runner);
                const selected = await selectMigrations(runner, registry, history);
                this.migrations.splice(0, this.migrations.length, ...selected);
                const executor = new MigrationExecutor(this, runner);
                executor.transaction = 'each';
                return await execute(executor, history);
            } finally {
                this.migrations.splice(0, this.migrations.length, ...registry);
                await runner.query('SELECT RELEASE_LOCK(?)', [lock]);
            }
        } finally {
            await runner.release();
        }
    }
}
