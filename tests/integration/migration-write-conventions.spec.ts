/**
 * Uses guarded minimal predecessor tables for the active Session confirmation and invoice proof migrations.
 * Independent metadata and snapshot reads check compatible retries, data-preserving refusal, and exact physical
 * index matching, including index order and prefix restrictions.
 */
import type {QueryRunner} from 'typeorm';
import type {TestMigrationRollback} from '../../src/types/tests/TestMigrationTypes';
import {DataSource} from 'typeorm';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {AddInvoiceProofFiles1793059200000} from '../../src/backend/migrations/1793059200000-AddInvoiceProofFiles';
import {AddPermissionLinkConfirmation1794960000000} from '../../src/backend/migrations/1794960000000-AddPermissionLinkConfirmation';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {createSessionStore} from '../../src/backend/modules/database/services/identity/sessionStore';
import {readStoredSession} from '../../src/backend/modules/lib/identity/session';
import {migrationIndexMatches} from '../../src/backend/modules/database/utils/migrations/metadata';
import {
    closeIntegrationDatabase, connectIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';
import {snapshotMigrationDatabase} from '../support/migrationSnapshot';

let runner: QueryRunner;

/** Read stored attributes independently of the migration's column renderer. */
async function physicalColumn(table: string, column: string) {
    const rows = await runner.query(`SELECT COLUMN_TYPE AS type, CHARACTER_SET_NAME AS charset,
        COLLATION_NAME AS collation, IS_NULLABLE AS nullable, COLUMN_DEFAULT AS defaultValue,
        EXTRA AS extra, COLUMN_COMMENT AS comment, DATETIME_PRECISION AS fractionalDigits
        FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [table, column]);
    expect(rows).toHaveLength(1);
    return rows[0];
}

/** Verify the selected refusal reason without allowing writes or any difference in the actual schema and rows. */
async function expectPreservingRefusal(transition: TestMigrationRollback, reason = /Cannot revert/u): Promise<void> {
    const before = await snapshotMigrationDatabase(runner);
    const statements = vi.spyOn(AppDataSource.logger, 'logQuery');
    try {
        await expect(transition()).rejects.toThrow(reason);
        expect(statements.mock.calls.filter(([sql]) => /^\s*(?:ALTER|DROP|DELETE|UPDATE|INSERT|CREATE|SET|TRUNCATE|RENAME)\b/iu.test(sql))).toEqual([]);
    } finally { statements.mockRestore(); }
    expect(await snapshotMigrationDatabase(runner)).toEqual(before);
}

/** Real schema transitions use only this runner on the guarded disposable target. */
beforeAll(async () => {
    await withIntegrationDatabaseFixture(connectIntegrationDatabase)();
});

/** Acquire one runner, confirm its selected TEST_DB_NAME and clear only that admitted fixture schema. */
async function preparePredecessor(): Promise<void> {
    runner = AppDataSource.createQueryRunner();
    await runner.connect();
    const [target] = await runner.query('SELECT DATABASE() AS name');
    expect(target.name).toBe(process.env.TEST_DB_NAME);
    await runner.clearDatabase();
}

/** Drain previous operations and build a fresh guarded predecessor through tracked fixture setup. */
beforeEach(async () => {
    await drainIntegrationDatabaseFixtures();
    await withIntegrationDatabaseFixture(preparePredecessor)();
});

/** Drain each case before releasing its explicitly held query connection. */
afterEach(async () => {
    await drainIntegrationDatabaseFixtures();
    if (runner && !runner.isReleased) await runner.release();
});

/** Drain any remaining fixture work before closing the database owner. */
afterAll(async () => {
    await drainIntegrationDatabaseFixtures();
    await closeIntegrationDatabase();
});

/**
 * Exercise active migration changes with independent physical definitions and real storage behavior.
 */
describe('uniform SQL migration writes retain their physical schema contracts', () => {
    /** Recover the ordinary TypeORM upgrade after a committed ALTER, then preserve confirmation across Session saves. */
    it('[mysql] adds private confirmation storage without changing ordinary Session saves', withIntegrationDatabaseFixture(async () => {
        await runner.query('CREATE TABLE session (id varchar(255) PRIMARY KEY, expiredAt bigint NOT NULL, json text NOT NULL, destroyedAt datetime(6) NULL)');
        const store = createSessionStore(runner.manager);
        const id = 'permission-link-migration-session';

        /** Use the ordinary adapter update or insertion on the same guarded predecessor. */
        function save(frontendContext: string): Promise<void> {
            return new Promise((resolve, reject) => {
                store.set(id, {cookie: {originalMaxAge: null}, frontendContext}, error => error ? reject(error) : resolve());
            });
        }

        await save('before');
        expect((await readStoredSession(store, id))?.frontendContext).toBe('before');
        const migration = new AddPermissionLinkConfirmation1794960000000();
        const sessionRow = 'SELECT id, expiredAt, json, destroyedAt FROM session WHERE id = ?';
        const before = await runner.query(sessionRow, [id]);
        const confirmationAlter = /^ALTER TABLE `session`\s+ADD `permission_link_confirmation`/u;
        const selected = new DataSource({...AppDataSource.options, entities: [], subscribers: [], synchronize: false,
            migrations: [AddPermissionLinkConfirmation1794960000000]});
        try {
            await selected.initialize();
            const interruption = new Error('Fixture interrupted after the confirmation ALTER committed');
            const createRunner = selected.createQueryRunner.bind(selected);
            const observer = vi.spyOn(selected, 'createQueryRunner').mockImplementation(mode => {
                const migrationRunner = createRunner(mode);
                const execute: QueryRunner['query'] = migrationRunner.query.bind(migrationRunner);

                // Let the engine apply the ALTER before interrupting the executor's pending migration.
                vi.spyOn(migrationRunner, 'query').mockImplementation(async (sql, parameters, structured?: true) => {
                    const result = structured ? await execute(sql, parameters, true) : await execute(sql, parameters);
                    if (confirmationAlter.test(sql)) throw interruption;
                    return result;
                });
                return migrationRunner;
            });
            try {
                // Use the default transaction mode of the installed migration command.
                await expect(selected.runMigrations()).rejects.toBe(interruption);
            } finally {
                observer.mockRestore();
            }
            await selected.destroy();

            // Observe the durable prefix from the original fixture connection after the interrupted pool closes.
            expect(await runner.query('SELECT id FROM migrations')).toEqual([]);
            expect(await runner.query(sessionRow, [id])).toEqual(before);
            const column = await physicalColumn('session', 'permission_link_confirmation');
            expect(column).toMatchObject({type: 'varchar(64)', charset: 'utf8mb4', collation: 'utf8mb4_bin', nullable: 'YES'});
            const columns = await runner.query(`SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'session' ORDER BY ORDINAL_POSITION`);
            expect(columns).toEqual(['id', 'expiredAt', 'json', 'permission_link_confirmation', 'destroyedAt'].map(name => ({name})));

            // Reopen the pool, verify the same migration is pending and record completion without another ALTER.
            await selected.initialize();
            expect(await selected.showMigrations()).toBe(true);
            const statements = vi.spyOn(selected.logger, 'logQuery');
            try {
                const completed = await selected.runMigrations();
                expect(completed.map(entry => entry.name)).toEqual([AddPermissionLinkConfirmation1794960000000.name]);
                expect(statements.mock.calls.filter(([sql]) => confirmationAlter.test(sql))).toEqual([]);
            } finally {
                statements.mockRestore();
            }
            expect(await runner.query('SELECT name FROM migrations')).toEqual([{name: AddPermissionLinkConfirmation1794960000000.name}]);
            expect(await selected.showMigrations()).toBe(false);
            expect(await physicalColumn('session', 'permission_link_confirmation')).toEqual(column);
            expect(await runner.query(sessionRow, [id])).toEqual(before);
        } finally {
            if (selected.isInitialized) await selected.destroy();
        }
        const [original] = await runner.query('SELECT permission_link_confirmation AS value FROM session WHERE id = ?', [id]);
        expect(original.value).toBeNull();

        // Revert the new confirmation field while retaining ordinary Session data after a renewal save.
        const confirmation = '0123456789abcdef'.repeat(4);
        await runner.query('UPDATE session SET permission_link_confirmation = ? WHERE id = ?', [confirmation, id]);
        await save('after');
        expect((await readStoredSession(store, id))?.frontendContext).toBe('after');
        const [retained] = await runner.query('SELECT permission_link_confirmation AS value FROM session WHERE id = ?', [id]);
        expect(retained.value).toBe(confirmation);
        await migration.down(runner);
        expect(await runner.hasColumn('session', 'permission_link_confirmation')).toBe(false);
        expect((await readStoredSession(store, id))?.frontendContext).toBe('after');
    }));

    /** Keep any incompatible additive column and its existing Session rows untouched on retry or revert. */
    it.each([
        'varchar(8) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL',
        "varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL DEFAULT 'incompatible'",
        'varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL UNIQUE',
    ])('[mysql] refuses incompatible confirmation storage without mutating the Session for %s',
        withIntegrationDatabaseFixture(async (definition: string) => {
            await runner.query(`CREATE TABLE session (id varchar(255) PRIMARY KEY, expiredAt bigint NOT NULL,
                json text NOT NULL, destroyedAt datetime(6) NULL, permission_link_confirmation ${definition}) ENGINE=InnoDB`);
            await runner.query('INSERT INTO session (id, expiredAt, json, permission_link_confirmation) VALUES (?, ?, ?, ?)',
                ['retained-confirmation-session', '1234567890123', '{"frontendContext":"retained"}', null]);
            const migration = new AddPermissionLinkConfirmation1794960000000();
            const reason = /^Incompatible Session Permission Link confirmation (?:column|dependencies)$/u;
            await expectPreservingRefusal(() => migration.up(runner), reason);
            await expectPreservingRefusal(() => migration.down(runner), reason);
        }));

    /**
     * Backfill byte-distinct proof paths into the real ledger and inspect exact physical index matching without
     * rewriting tracked evidence.
     */
    it('[mysql] creates the proof ledger with exact defaults and preserves byte-distinct invoice paths on rollback', withIntegrationDatabaseFixture(async function verifiesProofLedgerAndPhysicalIndexes() {
        await runner.query('CREATE TABLE event_invoices (id int PRIMARY KEY, proof_path varchar(255) NULL)');
        await runner.query('INSERT INTO event_invoices VALUES (1, ?), (2, ?), (3, ?), (4, NULL)',
            ['proofs/Receipt.pdf', 'proofs/Receipt.pdf', 'proofs/receipt.pdf']);
        const migration = new AddInvoiceProofFiles1793059200000();
        await migration.up(runner);
        const columns = await runner.query(`SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'invoice_proof_files' ORDER BY ORDINAL_POSITION`);
        expect(columns).toEqual(['id', 'path', 'state', 'owner_token', 'attempts', 'retry_at', 'quarantine_path',
            'manifest_id', 'quarantined_at', 'created_at', 'updated_at'].map(name => ({name})));
        expect((await runner.getTable('invoice_proof_files'))!.indices).toEqual(expect.arrayContaining([
            expect.objectContaining({name: 'idx_invoice_proof_files_scan', columnNames: ['state', 'retry_at']}),
        ]));
        expect(await runner.query('SELECT path, state, attempts, owner_token FROM invoice_proof_files ORDER BY BINARY path')).toEqual([
            {path: 'proofs/Receipt.pdf', state: 'ATTACHED', attempts: 0, owner_token: null},
            {path: 'proofs/receipt.pdf', state: 'ATTACHED', attempts: 0, owner_token: null},
        ]);
        const before = await snapshotMigrationDatabase(runner);

        // Read actual installed index components, including both uniqueness
        // branches. These probes must never alter the migration's saved ledger.
        expect(await migrationIndexMatches(runner, 'invoice_proof_files', 'PRIMARY', ['id'], true)).toBe(true);
        expect(await migrationIndexMatches(runner, 'invoice_proof_files', 'idx_invoice_proof_files_scan', ['state', 'retry_at'], false)).toBe(true);
        expect(await migrationIndexMatches(runner, 'invoice_proof_files', 'idx_invoice_proof_files_scan', ['retry_at', 'state'], false)).toBe(false);
        expect(await migrationIndexMatches(runner, 'invoice_proof_files', 'idx_invoice_proof_files_scan', ['state', 'retry_at'], true)).toBe(false);
        expect(await migrationIndexMatches(runner, 'invoice_proof_files', 'idx_invoice_proof_files_scan', ['state'], false)).toBe(false);
        expect(await migrationIndexMatches(runner, 'invoice_proof_files', 'idx_invoice_proof_files_scan', ['state', 'retry_at', 'attempts'], false)).toBe(false);
        expect(await migrationIndexMatches(runner, 'invoice_proof_files', 'missing_proof_scan', ['state', 'retry_at'], false)).toBe(false);
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);

        let prefixCreated = false;
        try {
            await runner.query('CREATE INDEX reviewed_proof_path_prefix ON invoice_proof_files (path(8), state)');
            prefixCreated = true;
            const prefixed = await snapshotMigrationDatabase(runner);
            expect(await migrationIndexMatches(runner, 'invoice_proof_files', 'reviewed_proof_path_prefix', ['path', 'state'], false)).toBe(false);

            // A query that filters away unsupported prefix components must not
            // mistake the remaining state component for a complete valid key.
            expect(await migrationIndexMatches(runner, 'invoice_proof_files', 'reviewed_proof_path_prefix', ['state'], false)).toBe(false);
            expect(await snapshotMigrationDatabase(runner)).toEqual(prefixed);
        } finally {
            if (prefixCreated) await runner.query('DROP INDEX reviewed_proof_path_prefix ON invoice_proof_files');
        }
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        await migration.up(runner);
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        await runner.query("UPDATE invoice_proof_files SET attempts = 2 WHERE BINARY path = 'proofs/Receipt.pdf'");
        const invoices = await runner.query('SELECT * FROM event_invoices ORDER BY id');
        await migration.down(runner);
        expect(await runner.hasTable('invoice_proof_files')).toBe(false);
        expect(await runner.query('SELECT * FROM event_invoices ORDER BY id')).toEqual(invoices);
    }));

    /** Drop an empty generated-column ledger and retire only that table’s real ORM generated metadata. */
    it('retains generated-column metadata cleanup after dropping an empty existing ledger', withIntegrationDatabaseFixture(async () => {
        const migration = new AddInvoiceProofFiles1793059200000();
        await migration.up(runner);
        await runner.query('ALTER TABLE invoice_proof_files ADD path_length int AS (char_length(path)) VIRTUAL');
        await runner.query(`CREATE TABLE typeorm_metadata (\`type\` varchar(255), \`database\` varchar(255),
            \`schema\` varchar(255), \`table\` varchar(255), \`name\` varchar(255), \`value\` text)`);
        await runner.query(`INSERT INTO typeorm_metadata (\`type\`, \`schema\`, \`table\`, \`name\`, \`value\`)
            VALUES ('GENERATED_COLUMN', DATABASE(), 'invoice_proof_files', 'path_length', 'char_length(path)'),
                ('GENERATED_COLUMN', DATABASE(), 'other_table', 'path_length', 'retained')`);
        await migration.down(runner);
        expect(await runner.hasTable('invoice_proof_files')).toBe(false);
        expect(await runner.query('SELECT `table`, `value` FROM typeorm_metadata')).toEqual([{table: 'other_table', value: 'retained'}]);
    }));
});
