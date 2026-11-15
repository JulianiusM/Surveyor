/**
 * Rehearses the historical item-owner migration on guarded minimal preceding schemas. Real physical
 * UUID/text/binary/numeric references and independent whole-schema snapshots distinguish retained ownership from
 * incompatible or unproved dependencies. Refused preflights must precede DDL; successful native DDL is never treated
 * as transactionally undone.
 */
import type {ItemOwnerReferenceMigrationColumnStorageTypeCharset} from '../../src/types/tests/TestMigrationTypes';
import type {QueryRunner} from 'typeorm';
import {RdbmsSchemaBuilder} from 'typeorm/schema-builder/RdbmsSchemaBuilder';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {AddItemOwners1785163809347} from '../../src/backend/migrations/1785163809347-AddItemOwners';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {Guest} from '../../src/backend/modules/database/entities/user/Guest';
import {
    closeIntegrationDatabase, connectIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';
import {snapshotMigrationDatabase} from '../support/migrationSnapshot';

const migration = new AddItemOwners1785163809347();
const uniqueConstraintCase = 'preserves every schema object when down would discard an unique constraint';
let runner: QueryRunner;
let uniqueConstraintBaseline: Awaited<ReturnType<typeof snapshotMigrationDatabase>> | undefined;

/** Use the installed ORM's own schema for native generated-column discovery. */
class ItemOwnerMetadataFixtureBuilder extends RdbmsSchemaBuilder {

    /** Create only the installed ORM’s generated-column bookkeeping table on the already admitted runner. */
    async prepareGeneratedColumnMetadata(queryRunner: QueryRunner): Promise<void> {
        await this.createTypeormMetadataTable(queryRunner);
    }
}

/** Create the migration's actual preceding tables in the guarded disposable schema.
 * Minimal real tables isolate identifier compatibility from unrelated application DDL. */
async function prepareItemOwners(guestType = physicalUuidType(), userType = 'int unsigned'): Promise<void> {

    // The suite's connection owner has verified TEST_DB_NAME. Clearing here is
    // fixture preparation only, on that same dedicated connection and database.
    await runner.clearDatabase();
    await runner.query(`CREATE TABLE users (id ${userType} NOT NULL PRIMARY KEY, payload varchar(100) NOT NULL)`);
    await runner.query(`CREATE TABLE guests (id ${guestType} NOT NULL PRIMARY KEY, payload varchar(100) NOT NULL)`);
    for (const table of ['packing_items', 'activity_slots']) {
        await runner.query(`CREATE TABLE \`${table}\` (id int NOT NULL PRIMARY KEY, payload varchar(100) NOT NULL)`);
        await runner.query(`INSERT INTO \`${table}\` (id, payload) VALUES (1, ?), (2, ?)`, [`${table} retained α`, `${table} retained β`]);
    }
    await runner.query('INSERT INTO users (id, payload) VALUES (7, ?)', ['user retained']);
}

/** Reconstruct the unique-index vector's complete native predecessor and migrated
 * control. Its private DDL fixture must not lend altered FK indexes to other cases. */
async function prepareUniqueConstraintPredecessor(): Promise<Awaited<ReturnType<typeof snapshotMigrationDatabase>>> {
    await prepareItemOwners();
    await migration.up(runner);
    return snapshotMigrationDatabase(runner);
}

/** Use the driver's actual UUID column definition, including MySQL's text storage. */
function physicalUuidType(): string {
    const column = AppDataSource.getMetadata(Guest).primaryColumns[0]!;
    const type = AppDataSource.driver.normalizeType(column);
    const length = AppDataSource.driver.getColumnLength(column);
    return type + (length ? `(${length})` : '');
}

/** Inspect physical storage independently through MariaDB's persisted metadata. */
async function columnStorage(table: string, column: string) {
    const rows = await runner.query(`SELECT COLUMN_TYPE AS type, CHARACTER_SET_NAME AS charset,
        COLLATION_NAME AS collation, IS_NULLABLE AS nullable, COLUMN_DEFAULT AS defaultValue, EXTRA AS extra
        FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [table, column]);
    expect(rows).toHaveLength(1);
    return rows[0] as ItemOwnerReferenceMigrationColumnStorageTypeCharset;
}

/**
 * Inspect actual four-reference upgrade/reversal behavior with independent physical storage and schema preservation
 * oracles.
 */
describe('item-owner reference migration preserves data and physical identifier storage', () => {

    /**
     * Connect to guarded disposable storage and retain one explicit QueryRunner for this file’s historical fixtures.
     */
    async function connectItemOwnerFixture(): Promise<void> {
        await connectIntegrationDatabase();
        runner = AppDataSource.createQueryRunner();
        await runner.connect();
    }

    /** Acquire the admitted connection through tracked fixture setup before schema construction. */
    beforeAll(async () => {
        await withIntegrationDatabaseFixture(connectItemOwnerFixture)();
    });

    /** Drain prior work and reconstruct only the private unique-index predecessor selected by this case. */
    beforeEach(async ({task, signal}) => {
        await drainIntegrationDatabaseFixtures();

        // Only this vector rebuilds its private migrated control here. Its timed
        // case still executes the adverse DDL and real preserving downgrade.
        if (task.name === uniqueConstraintCase) {
            signal.throwIfAborted();
            uniqueConstraintBaseline = await withIntegrationDatabaseFixture(prepareUniqueConstraintPredecessor)();
        }
    });

    /**
     * Drain operations and restore/compare the unique-index control before another vector can borrow its altered
     * schema.
     */
    afterEach(async () => {
        await drainIntegrationDatabaseFixtures();

        // InnoDB may replace the original FK-supporting index with the unique
        // index. Rebuild and compare the entire owned control, even after failure.
        if (uniqueConstraintBaseline) {
            const baseline = uniqueConstraintBaseline;
            uniqueConstraintBaseline = undefined;

            /**
             * Rebuild the private predecessor and compare its complete snapshot before releasing the restoration
             * lease.
             */
            await withIntegrationDatabaseFixture(async function restoreUniqueConstraintPredecessor() {
                expect(await prepareUniqueConstraintPredecessor()).toEqual(baseline);
            })();
        }
    });

    /** Drain fixture work, release the held runner and close the database owner even if release fails. */
    afterAll(async () => {
        await drainIntegrationDatabaseFixtures();
        try { if (runner && !runner.isReleased) await runner.release(); }
        finally { await closeIntegrationDatabase(); }
    });

    /**
     * Copy real parent storage without generation/uniqueness, retain payloads/null owners and compare complete retry
     * state.
     */
    it('copies native UUID guest and unsigned numeric user storage, retaining payloads and safe retry', withIntegrationDatabaseFixture(async () => {
        await prepareItemOwners();
        const before = await snapshotMigrationDatabase(runner);
        await migration.up(runner);
        for (const table of ['packing_items', 'activity_slots']) {
            for (const [column, parent] of [['user_id', 'users'], ['guest_id', 'guests']]) {
                const child = await columnStorage(table!, column!);
                const referenced = await columnStorage(parent!, 'id');
                expect({type: child.type, charset: child.charset, collation: child.collation})
                    .toEqual({type: referenced.type, charset: referenced.charset, collation: referenced.collation});
                expect(child.nullable).toBe('YES');
                expect(child.extra).not.toMatch(/auto_increment|generated/iu);
            }
            expect(await runner.query(`SELECT id, payload, user_id, guest_id FROM \`${table}\` ORDER BY id`)).toEqual([
                {id: 1, payload: `${table} retained α`, user_id: null, guest_id: null},
                {id: 2, payload: `${table} retained β`, user_id: null, guest_id: null},
            ]);
        }
        const migrated = await snapshotMigrationDatabase(runner);
        await migration.up(runner);
        expect(await snapshotMigrationDatabase(runner)).toEqual(migrated);
        expect(migrated.find(table => table.name === 'users')).toEqual(before.find(table => table.name === 'users'));
        expect(migrated.find(table => table.name === 'guests')).toEqual(before.find(table => table.name === 'guests'));
    }));

    /**
     * Populate an incompatible last reference and verify the complete earlier schema remains unchanged on refusal.
     */
    it('refuses a populated mismatch in the last reference before any earlier table changes', withIntegrationDatabaseFixture(async () => {
        await prepareItemOwners();
        await runner.query('ALTER TABLE activity_slots ADD guest_id varchar(48) NULL');
        await runner.query('UPDATE activity_slots SET guest_id = ? WHERE id = 1', ['12e45678-e89b-42d3-a456-426614174000']);
        const before = await snapshotMigrationDatabase(runner);
        await expect(migration.up(runner)).rejects.toThrow('Populated incompatible reference activity_slots.guest_id');
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    }));

    /**
     * Use case-sensitive text and binary parents, assign shared real owners and verify storage, FK actions/checks
     * and retry preservation.
     */
    it.each([
        {label: 'case-sensitive text', type: "varchar(48) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT 'parent-only'", value: 'Guest-Ä-CaSe'},
        {label: 'binary bytes', type: 'binary(16)', value: Buffer.from('000102030405060708090a0b0c0d0eff', 'hex')},
    ])('copies $label identifiers without inheriting parent generation or losing ownership', withIntegrationDatabaseFixture(async ({type, value}) => {
        await prepareItemOwners(type, 'bigint unsigned AUTO_INCREMENT');
        await runner.query('INSERT INTO guests (id, payload) VALUES (?, ?)', [value, 'guest retained']);
        await migration.up(runner);
        for (const table of ['packing_items', 'activity_slots']) {
            const child = await columnStorage(table, 'guest_id');
            const parent = await columnStorage('guests', 'id');
            expect({type: child.type, charset: child.charset, collation: child.collation})
                .toEqual({type: parent.type, charset: parent.charset, collation: parent.collation});
            expect(child.nullable).toBe('YES');
            expect([null, 'NULL']).toContain(child.defaultValue);
            expect(child.extra).not.toMatch(/auto_increment|generated/iu);
            expect((await columnStorage(table, 'user_id')).type).toBe((await columnStorage('users', 'id')).type);
            expect((await columnStorage(table, 'user_id')).extra).not.toContain('auto_increment');

            // Both children may share both owners. This would fail if the new
            // references inherited a parent's primary or unique constraint.
            await runner.query(`UPDATE \`${table}\` SET guest_id = ?, user_id = 7`, [value]);
            const ownership = await runner.query(`SELECT HEX(t.guest_id) AS bytes, t.payload, CAST(u.id AS CHAR) AS userId,
                g.payload AS guestPayload FROM \`${table}\` t JOIN users u ON u.id = t.user_id
                JOIN guests g ON g.id = t.guest_id ORDER BY t.id`);
            expect(ownership).toEqual(['α', 'β'].map(suffix => ({bytes: Buffer.isBuffer(value) ? value.toString('hex').toUpperCase()
                    : Buffer.from(value).toString('hex').toUpperCase(), payload: `${table} retained ${suffix}`, userId: '7', guestPayload: 'guest retained'})));
            const checks = await runner.query('SELECT @@FOREIGN_KEY_CHECKS AS enabled');
            expect(Number(checks[0].enabled)).toBe(1);
            await expect(runner.query(`UPDATE \`${table}\` SET user_id = 2000000000 WHERE id = 1`)).rejects.toThrow();
        }
        const foreignKeys = await runner.query(`SELECT k.TABLE_NAME AS child, k.COLUMN_NAME AS columnName,
            k.REFERENCED_TABLE_NAME AS parent, k.REFERENCED_COLUMN_NAME AS parentColumn,
            r.DELETE_RULE AS deletion, r.UPDATE_RULE AS updating FROM information_schema.KEY_COLUMN_USAGE k
            JOIN information_schema.REFERENTIAL_CONSTRAINTS r ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
                AND r.TABLE_NAME = k.TABLE_NAME AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
            WHERE k.TABLE_SCHEMA = DATABASE() AND k.TABLE_NAME IN ('packing_items', 'activity_slots')
                AND k.REFERENCED_TABLE_NAME IS NOT NULL ORDER BY k.TABLE_NAME, k.COLUMN_NAME`);
        expect(foreignKeys).toEqual(['activity_slots', 'packing_items'].flatMap(child => [
            {child, columnName: 'guest_id', parent: 'guests', parentColumn: 'id', deletion: 'CASCADE', updating: 'RESTRICT'},
            {child, columnName: 'user_id', parent: 'users', parentColumn: 'id', deletion: 'CASCADE', updating: 'RESTRICT'},
        ]));
        const beforeRetry = await snapshotMigrationDatabase(runner);
        await migration.up(runner);
        expect(await snapshotMigrationDatabase(runner)).toEqual(beforeRetry);
    }));

    /**
     * Reconstruct partial nullable references, retain a compatible populated FK and repair only empty incompatible
     * storage.
     */
    it('repairs only NULL mismatches after partial DDL and keeps an already compatible foreign key', withIntegrationDatabaseFixture(async () => {
        await prepareItemOwners();
        for (const table of ['packing_items', 'activity_slots']) {
            const userType = table === 'packing_items' ? 'int unsigned' : 'int';
            await runner.query(`ALTER TABLE \`${table}\` ADD user_id ${userType} NULL, ADD guest_id varchar(36) NULL`);
        }
        await runner.query('ALTER TABLE packing_items ADD CONSTRAINT FK_a0bad64d810ac4e76c23b86785d FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE RESTRICT');
        await runner.query('UPDATE packing_items SET user_id = 7 WHERE id = 1');
        const before = await runner.query('SELECT id, payload, user_id FROM packing_items ORDER BY id');
        await migration.up(runner);
        expect(await runner.query('SELECT id, payload, user_id FROM packing_items ORDER BY id')).toEqual(before);
        for (const table of ['packing_items', 'activity_slots']) {
            expect((await columnStorage(table, 'guest_id')).type).toBe((await columnStorage('guests', 'id')).type);
            expect((await columnStorage(table, 'user_id')).type).toBe((await columnStorage('users', 'id')).type);
            const rows = await runner.query(`SELECT COUNT(*) AS count FROM \`${table}\` WHERE guest_id IS NOT NULL`);
            expect(Number(rows[0].count)).toBe(0);
        }
        const after = await snapshotMigrationDatabase(runner);
        await migration.up(runner);
        expect(await snapshotMigrationDatabase(runner)).toEqual(after);
    }));

    /** Install a conflicting final reference and refuse before adding any earlier missing owner column. */
    it('rejects a conflicting final foreign key before adding earlier missing columns', withIntegrationDatabaseFixture(async () => {
        await prepareItemOwners();
        await runner.query(`CREATE TABLE other_guests (id ${physicalUuidType()} NOT NULL PRIMARY KEY)`);
        await runner.query(`ALTER TABLE activity_slots ADD guest_id ${physicalUuidType()} NULL, ADD CONSTRAINT FK_c4e8f0a94193ce0883305a90e88 FOREIGN KEY (guest_id) REFERENCES other_guests(id) ON DELETE CASCADE ON UPDATE RESTRICT`);
        const before = await snapshotMigrationDatabase(runner);
        await expect(migration.up(runner)).rejects.toThrow('Incompatible existing reference for activity_slots.guest_id');
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    }));

    /** Collide with the expected FK name in another table and require schema-wide preflight refusal. */
    it('refuses a schema-wide expected foreign-key name collision before any child DDL', withIntegrationDatabaseFixture(async () => {
        await prepareItemOwners();
        await runner.query(`CREATE TABLE shadow_slots (id int NOT NULL PRIMARY KEY, guest_id ${physicalUuidType()} NULL,
            CONSTRAINT FK_c4e8f0a94193ce0883305a90e88 FOREIGN KEY (guest_id) REFERENCES guests(id)
                ON DELETE CASCADE ON UPDATE RESTRICT)`);
        const before = await snapshotMigrationDatabase(runner);
        await expect(migration.up(runner)).rejects.toThrow('Incompatible migration constraint name FK_c4e8f0a94193ce0883305a90e88');
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    }));

    /** Retain a prefix-index dependency and refuse an otherwise empty reference conversion before mutation. */
    it('refuses a retained prefix index before converting an incompatible NULL reference', withIntegrationDatabaseFixture(async () => {
        await prepareItemOwners();
        await runner.query(`ALTER TABLE activity_slots ADD guest_id varchar(48) NULL,
            ADD INDEX retained_guest_prefix (guest_id(8))`);
        const before = await snapshotMigrationDatabase(runner);
        await expect(migration.up(runner)).rejects.toThrow('Unproved CHECK, generated, prefix-index or incoming reference dependency on activity_slots.guest_id');
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    }));

    /** Use an unsupported last-child engine and retain the whole predecessor when reference preparation refuses. */
    it('refuses a non-InnoDB last child before adding any earlier reference', withIntegrationDatabaseFixture(async () => {
        await prepareItemOwners();
        await runner.query('ALTER TABLE activity_slots ENGINE = MyISAM');
        const before = await snapshotMigrationDatabase(runner);
        await expect(migration.up(runner)).rejects.toThrow('Missing or unsupported reference table engine for activity_slots.user_id');
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    }));

    /**
     * Populate compatible reference storage with an absent parent and refuse before another owner column is added.
     */
    it('refuses a populated compatible reference with no parent before adding any other owner column', withIntegrationDatabaseFixture(async () => {
        await prepareItemOwners();
        await runner.query(`ALTER TABLE activity_slots ADD guest_id ${physicalUuidType()} NULL`);
        await runner.query('UPDATE activity_slots SET guest_id = ? WHERE id = 1', ['12e45678-e89b-42d3-a456-426614174000']);
        const before = await snapshotMigrationDatabase(runner);
        await expect(migration.up(runner)).rejects.toThrow('Unresolved reference activity_slots.guest_id');
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    }));

    /**
     * Construct a real orphan under temporarily disabled checks, re-enable them and require data validation despite
     * the declared FK.
     */
    it('refuses an orphan retained under an existing compatible foreign key after checks were disabled', withIntegrationDatabaseFixture(async () => {
        await prepareItemOwners();
        await migration.up(runner);

        // Reconstruct an already inconsistent installation without removing its
        // declared FK. Re-enabling checks does not retroactively validate rows.
        await runner.query('SET FOREIGN_KEY_CHECKS = 0');
        try {
            await runner.query('UPDATE activity_slots SET guest_id = ? WHERE id = 1', ['12e45678-e89b-42d3-a456-426614174000']);
        } finally { await runner.query('SET FOREIGN_KEY_CHECKS = 1'); }
        const before = await snapshotMigrationDatabase(runner);
        await expect(migration.up(runner)).rejects.toThrow('Unresolved reference activity_slots.guest_id');
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    }));

    /**
     * Share one restored migrated predecessor only across empty reversal and independently reset populated-owner
     * vectors.
     */
    describe('populated reversal references on one restored predecessor', () => {
        const guest = '12e45678-e89b-42d3-a456-426614174000';
        let predecessor: Awaited<ReturnType<typeof snapshotMigrationDatabase>>;
        let baseline: Awaited<ReturnType<typeof snapshotMigrationDatabase>>;

        /** Retain the complete native predecessor and migrated control once for
         * the successful round trip and independently restored refusal vectors. */
        async function prepareReversalReferences(): Promise<void> {
            await prepareItemOwners();
            await runner.query('INSERT INTO guests (id, payload) VALUES (?, ?)', [guest, 'guest retained']);
            predecessor = await snapshotMigrationDatabase(runner);
            await migration.up(runner);
            baseline = await snapshotMigrationDatabase(runner);
        }

        /** Capture the real predecessor/migrated control before reversal cases begin. */
        beforeAll(async () => {
            await drainIntegrationDatabaseFixtures();
            await withIntegrationDatabaseFixture(prepareReversalReferences)();
        });

        /** Drain each reversal and compare the complete restored migrated control through tracked fixture work. */
        afterEach(async () => {
            await drainIntegrationDatabaseFixtures();

            /** Require exact physical/row restoration after the owning case resets its adverse owner value. */
            await withIntegrationDatabaseFixture(async function verifyRestoredOwnerValues() {
                expect(await snapshotMigrationDatabase(runner)).toEqual(baseline);
            })();
        });

        /**
         * Revert only empty references, retain original rows and reapply the real migration before shared reuse.
         */
        it('reverts only empty owner references and retains every original row through down and retry', withIntegrationDatabaseFixture(async () => {
            let reapplied = false;
            try {

                // The same native columns/FKs already protect every refusal
                // vector. Preserve exact definitions, payloads and parent rows
                // across the real down/up path without rebuilding them again.
                await migration.down(runner);
                expect(await snapshotMigrationDatabase(runner)).toEqual(predecessor);
                await migration.up(runner);
                reapplied = true;
                expect(await snapshotMigrationDatabase(runner)).toEqual(baseline);
            } finally {

                // Failed assertions or partial reversal must not lend an
                // unmigrated schema to the next populated-owner vector. Normal
                // success needs no second apply; afterEach checks full equality.
                if (!reapplied) await migration.up(runner);
            }
        }));

        /**
         * Populate each actual owner column independently and require refusal before any reference constraint is
         * dropped.
         */
        it.each([
            ['packing_items', 'user_id'], ['packing_items', 'guest_id'],
            ['activity_slots', 'user_id'], ['activity_slots', 'guest_id'],
        ])('refuses down before dropping any foreign key when %s.%s contains an owner', withIntegrationDatabaseFixture(async (table, column) => {
            try {
                await runner.query(`UPDATE \`${table}\` SET \`${column}\` = ? WHERE id = 1`, [column === 'user_id' ? 7 : guest]);
                const before = await snapshotMigrationDatabase(runner);
                await expect(migration.down(runner)).rejects.toThrow(`Cannot reverse item ownership while ${table}.${column} is populated`);
                expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            } finally {

                // Each vector restores its own mutation before another reference
                // may reuse the same real columns, foreign keys and payload rows.
                await runner.query(`UPDATE \`${table}\` SET \`${column}\` = NULL WHERE id = 1`);
            }
        }));
    });

    /**
     * Add a native unique owner index and require whole-schema preservation when reversal cannot prove that
     * dependency disposable.
     */
    it(uniqueConstraintCase, withIntegrationDatabaseFixture(async () => {

        // A unique FK index can replace InnoDB's supporting index. Keep that
        // structurally changing fixture private rather than borrowing its altered
        // physical keys in the following CHECK/generated dependency vectors.
        await runner.query('ALTER TABLE activity_slots ADD UNIQUE INDEX retained_owner_unique (guest_id)');
        const before = await snapshotMigrationDatabase(runner);
        await expect(migration.down(runner)).rejects.toThrow('Unsupported retiring-column dependencies on activity_slots.guest_id');
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    }));

    /**
     * Share a restored real predecessor for distinct incoming-FK, CHECK and generated-column reversal dependencies.
     */
    describe('reversal dependencies on one restored predecessor', () => {
        let baseline: Awaited<ReturnType<typeof snapshotMigrationDatabase>>;

        /** Establish every actual column/FK successfully before adding one adverse dependency. */
        async function prepareReversalDependencies(): Promise<void> {
            await prepareItemOwners();
            await migration.up(runner);
            baseline = await snapshotMigrationDatabase(runner);
        }

        /** Prepare and snapshot the actual migrated dependency control before adverse vectors. */
        beforeAll(async () => {
            await drainIntegrationDatabaseFixtures();
            await withIntegrationDatabaseFixture(prepareReversalDependencies)();
        });

        /** Drain the vector and compare complete restored schema/rows before reuse. */
        afterEach(async () => {
            await drainIntegrationDatabaseFixtures();

            /** Require exact restored dependency state after the owning vector retires only its created objects. */
            await withIntegrationDatabaseFixture(async function verifyRetiredOwnerDependency() {
                expect(await snapshotMigrationDatabase(runner)).toEqual(baseline);
            })();
        });

        /**
         * Add one real dependent object and require reversal refusal plus exact snapshot preservation before scoped
         * cleanup.
         */
        it.each(['incoming reference', 'check constraint', 'generated dependency'] as const)
            ('preserves every schema object when down would discard an %s', withIntegrationDatabaseFixture(async dependency => {
                let created = false;
                let metadataCreated = false;
                const metadataTable = AppDataSource.metadataTableName;
                try {
                    if (dependency === 'incoming reference') {
                        await runner.query(`CREATE TABLE owner_dependents (id int NOT NULL PRIMARY KEY, user_ref int unsigned NULL,
                            CONSTRAINT retained_owner_reference FOREIGN KEY (user_ref) REFERENCES packing_items(user_id))`);
                    } else if (dependency === 'check constraint') {
                        await runner.query('ALTER TABLE activity_slots ADD CONSTRAINT retained_owner_check CHECK (user_id IS NULL OR user_id > 0)');
                    } else {

                        // Native generated columns are absent from entity metadata,
                        // but the installed QueryRunner still reads this ORM table.
                        // Its real builder owns the six-column physical contract.
                        expect(await runner.hasTable(metadataTable)).toBe(false);
                        await new ItemOwnerMetadataFixtureBuilder(AppDataSource).prepareGeneratedColumnMetadata(runner);
                        metadataCreated = true;
                        expect(await runner.hasTable(metadataTable)).toBe(true);
                        await runner.query('ALTER TABLE activity_slots ADD owner_user_double bigint AS (user_id * 2) VIRTUAL');
                    }
                    created = true;
                    const before = await snapshotMigrationDatabase(runner);
                    const reason = `Unproved CHECK, generated, prefix-index or incoming reference dependency on ${dependency === 'incoming reference' ? 'packing_items' : 'activity_slots'}.user_id`;
                    await expect(migration.down(runner)).rejects.toThrow(reason);
                    expect(await snapshotMigrationDatabase(runner)).toEqual(before);
                } finally {

                    // Retire only the proven-created adverse object; the other
                    // dependency vectors retain their own native discovery oracle.
                    try {
                        if (created) {
                            if (dependency === 'incoming reference') await runner.query('DROP TABLE owner_dependents');

                            // The installed MySQL QueryRunner deliberately exposes no
                            // CHECK DDL. Use the same native retirement as the existing
                            // permission migration fixture, preserving the real constraint.
                            else if (dependency === 'check constraint') await runner.query('ALTER TABLE activity_slots DROP CONSTRAINT retained_owner_check');
                            else await runner.query('ALTER TABLE activity_slots DROP COLUMN owner_user_double');
                        }
                    } finally {

                        // Never remove an application-owned metadata table: this
                        // flag follows successful creation on the admitted runner.
                        if (metadataCreated) await runner.dropTable(metadataTable);
                    }
                }
            }));
    });
});
