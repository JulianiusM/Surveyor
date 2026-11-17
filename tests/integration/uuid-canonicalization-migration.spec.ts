/**
 * Rehearses the real unpublished UUID conversion on small, guarded historical graphs.
 * Actual SQL keys, decimal values, native metadata, complete snapshots and durable manifests distinguish
 * lossless lowercase conversion from collision/opaque/dependency refusal. A deliberately changed financial
 * amount challenges whole-row reconciliation. No repository, ORM loader or migration helper is replaced.
 */

import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {DataSource, Migration, MigrationExecutor} from 'typeorm';
import type {QueryRunner} from 'typeorm';
import type {TestUuidRecoveryManifest} from '../../src/types/tests/TestMigrationTypes';
import type {UuidMigrationForeignKey} from '../../src/types/server/MigrationTypes';
import {CanonicalUuidPermissionStorage1794787200000} from '../../src/backend/migrations/1794787200000-CanonicalUuidPermissionStorage';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {
    closeIntegrationDatabase, connectIntegrationDatabase, drainIntegrationDatabaseFixtures, withIntegrationDatabaseFixture,
} from '../support/database';
import {comparableMigrationRecoverySnapshot, snapshotMigrationDatabase} from '../support/migrationSnapshot';
import {inlinePolicyData} from '../factories/permissionStorageFactory';

const migration = new CanonicalUuidPermissionStorage1794787200000();
const guestId = 'ABCDEF00-0000-4000-8000-000000000001';
const profileId = 'ABCDEF00-0000-4000-8000-000000000002';
const eventId = 'ABCDEF00-0000-4000-8000-000000000003';
const poolId = 'ABCDEF00-0000-4000-8000-000000000004';
let runner: QueryRunner;
let directory: string;
let manifest: string;
let previousManifest: string | undefined;
let previousBackup: string | undefined;

/** Construct a historical text predecessor with real Profile/Event/Finance FKs and microsecond tracking. */
async function preparePredecessor(native = false, storage = 'varchar', width = 36): Promise<void> {
    const text = `${storage}(${width}) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin`;
    const uuid = native ? 'uuid' : text;
    await runner.query(`CREATE TABLE guests (id ${uuid} NOT NULL PRIMARY KEY, opaque varchar(80)) ENGINE=InnoDB`);
    await runner.query(`CREATE TABLE profiles (id ${uuid} NOT NULL PRIMARY KEY, guest_id ${uuid} NULL, name varchar(80),
        updated_at timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        CONSTRAINT uuid_fixture_profile_guest FOREIGN KEY (guest_id) REFERENCES guests(id) ON DELETE SET NULL ON UPDATE CASCADE) ENGINE=InnoDB`);
    await runner.query(`CREATE TABLE events (id ${uuid} NOT NULL PRIMARY KEY, owner_id ${uuid} NOT NULL, title varchar(80),
        CONSTRAINT uuid_fixture_event_owner FOREIGN KEY (owner_id) REFERENCES profiles(id) ON DELETE CASCADE ON UPDATE CASCADE) ENGINE=InnoDB`);
    await runner.query(`CREATE TABLE entity_permissions (id int NOT NULL PRIMARY KEY, entity_type varchar(32) COLLATE utf8mb4_bin NOT NULL,
        entity_id ${text} NOT NULL, perms int NOT NULL, UNIQUE KEY uuid_fixture_legacy_subject(entity_type, entity_id)) ENGINE=InnoDB`);
    await runner.query(`CREATE TABLE event_invoice_pools (id ${uuid} NOT NULL PRIMARY KEY, event_id ${uuid} NOT NULL,
        calculation_snapshot JSON NULL, CONSTRAINT uuid_fixture_pool_event FOREIGN KEY (event_id) REFERENCES events(id)
        ON DELETE CASCADE ON UPDATE CASCADE) ENGINE=InnoDB`);
    await runner.query(`CREATE TABLE event_invoices (id int NOT NULL PRIMARY KEY, pool_id ${uuid} NOT NULL,
        recorded_by_profile_id ${uuid} NULL, amount decimal(18,2) NOT NULL, token varchar(80),
        CONSTRAINT uuid_fixture_invoice_pool FOREIGN KEY (pool_id) REFERENCES event_invoice_pools(id) ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT uuid_fixture_invoice_recorder FOREIGN KEY (recorded_by_profile_id) REFERENCES profiles(id) ON DELETE SET NULL ON UPDATE CASCADE) ENGINE=InnoDB`);
}

/** Populate one real retained graph with opaque secrets, exact decimals, mixed numeric IDs and unknown-kind evidence. */
async function seedPredecessor(): Promise<void> {
    await runner.query('INSERT INTO guests (id, opaque) VALUES (?, ?)', [guestId, 'Exact-Case-Token']);
    await runner.query('INSERT INTO profiles (id, guest_id, name, updated_at) VALUES (?, ?, ?, ?)',
        [profileId, guestId, 'Existing Profile', '2026-01-01 12:34:56.123456']);
    await runner.query('INSERT INTO events (id, owner_id, title) VALUES (?, ?, ?)', [eventId, profileId, 'Existing Event']);
    await runner.query('INSERT INTO event_invoice_pools (id, event_id, calculation_snapshot) VALUES (?, ?, ?)',
        [poolId, eventId, JSON.stringify({owner: profileId, amount: '13.76'})]);
    await runner.query('INSERT INTO event_invoices (id, pool_id, recorded_by_profile_id, amount, token) VALUES (?, ?, ?, ?, ?)',
        [1, poolId, profileId, '13.76', 'Invoice-Exact-Token']);
    await runner.query('INSERT INTO entity_permissions (id, entity_type, entity_id, perms) VALUES (?, ?, ?, ?), (?, ?, ?, ?), (?, ?, ?, ?)',
        [1, 'event', eventId, 17, 2, 'eventRegistration', '007', 23, 3, 'FutureModule', eventId, 29]);
}

/** Require an adverse preflight to preserve exact source schema/rows and avoid creating the conversion manifest. */
async function expectUnchangedRefusal(message: string): Promise<void> {
    const before = await snapshotMigrationDatabase(runner);
    await expect(migration.up(runner)).rejects.toThrow(message);
    expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    await expect(readFile(manifest, 'utf8')).rejects.toMatchObject({code: 'ENOENT'});
}

/** Exercise actual native UUID columns after the case's explicit engine admission, retaining logical IDs and FK lifetimes. */
async function verifyNativeUuidConversion(): Promise<void> {
    await runner.clearDatabase();
    await preparePredecessor(true);
    await seedPredecessor();
    await migration.up(runner);
    expect(await runner.query('SELECT id, owner_id AS ownerId FROM events'))
        .toEqual([{id: eventId.toLowerCase(), ownerId: profileId.toLowerCase()}]);
    expect((await runner.getTable('events'))!.findColumnByName('id'))
        .toMatchObject({type: 'varchar', length: '36', charset: 'ascii', collation: 'ascii_general_ci'});
    expect((await runner.getTable('event_invoices'))!.foreignKeys).toEqual(expect.arrayContaining([
        expect.objectContaining({name: 'uuid_fixture_invoice_recorder', onDelete: 'SET NULL', onUpdate: 'CASCADE'}),
    ]));
}

/** Execute one fixture-selected original FK instruction after the test proves which physical constraint was detached. */
async function restoreFixtureForeignKey(reference: UuidMigrationForeignKey): Promise<void> {
    const {table, key} = reference;
    await runner.query(`ALTER TABLE \`${table}\` ADD CONSTRAINT \`${key.name}\` FOREIGN KEY (\`${key.columnNames[0]}\`)
        REFERENCES \`${key.referencedTableName}\` (\`${key.referencedColumnNames[0]}\`)
        ON DELETE ${key.onDelete ?? 'RESTRICT'} ON UPDATE ${key.onUpdate ?? 'RESTRICT'}`);
}

/** Exercise actual guarded SQL instead of a mock runner so charset, FK and decimal reconciliation remain observable. */
describe('one-shot canonical UUID migration', {timeout: 60_000}, () => {

    /** Open only the test runner's already guarded disposable schema and preserve caller migration environment. */
    beforeAll(async () => {
        previousManifest = process.env.SURVEYOR_UUID_MANIFEST;
        previousBackup = process.env.SURVEYOR_UUID_BACKUP_REFERENCE;
        await connectIntegrationDatabase();
        runner = AppDataSource.createQueryRunner();
        await runner.connect();
    }, 300_000);

    /** Reset this file's disposable schema and allocate a unique exclusive manifest location for each case. */
    beforeEach(async () => {
        directory = '';
        await drainIntegrationDatabaseFixtures();
        await runner.clearDatabase();
        directory = await mkdtemp(join(tmpdir(), 'surveyor-uuid-migration-'));
        manifest = join(directory, 'schema.json');
        process.env.SURVEYOR_UUID_MANIFEST = manifest;
        process.env.SURVEYOR_UUID_BACKUP_REFERENCE = 'guarded-disposable-fixture';
        await preparePredecessor();
    });

    /** Retire only this case's temporary artifact after all owned database work has settled. */
    afterEach(async () => {
        await drainIntegrationDatabaseFixtures();
        if (directory) await rm(directory, {recursive: true, force: true});
    });

    /** Release the held runner and datasource independently, restoring inherited environment even on teardown failure. */
    afterAll(async () => {
        const failures: unknown[] = [];
        try {
            await drainIntegrationDatabaseFixtures();
            if (AppDataSource?.isInitialized) await AppDataSource.synchronize(true);
        } catch (error) {
            failures.push(error);
        } finally {

            // A failed schema restoration must not strand the independently held runner or datasource.
            try {
                if (runner && !runner.isReleased) await runner.release();
            } catch (error) {
                failures.push(error);
            }
            if (previousManifest === undefined) delete process.env.SURVEYOR_UUID_MANIFEST;
            else process.env.SURVEYOR_UUID_MANIFEST = previousManifest;
            if (previousBackup === undefined) delete process.env.SURVEYOR_UUID_BACKUP_REFERENCE;
            else process.env.SURVEYOR_UUID_BACKUP_REFERENCE = previousBackup;
            try {
                await closeIntegrationDatabase();
            } catch (error) {
                failures.push(error);
            }
        }
        if (failures.length) throw new AggregateError(failures, 'UUID migration fixture restoration or release failed');
    }, 300_000);

    /** Preserve UUID values, exact opaque/financial/tracking evidence and real lifetimes while creating canonical permission storage. */
    it('[mysql] canonicalizes a complete text graph while retaining decimal, JSON, opaque and mixed identity evidence', withIntegrationDatabaseFixture(async () => {
        await seedPredecessor();
        await migration.up(runner);
        expect(await runner.query('SELECT id, guest_id AS guestId, CAST(updated_at AS CHAR) AS updatedAt FROM profiles'))
            .toEqual([{id: profileId.toLowerCase(), guestId: guestId.toLowerCase(), updatedAt: '2026-01-01 12:34:56.123456'}]);
        expect(await runner.query('SELECT id, owner_id AS ownerId FROM events'))
            .toEqual([{id: eventId.toLowerCase(), ownerId: profileId.toLowerCase()}]);
        const [{amount, token}] = await runner.query('SELECT CAST(amount AS CHAR) AS amount, token FROM event_invoices');
        expect({amount, token}).toEqual({amount: '13.76', token: 'Invoice-Exact-Token'});
        expect(await runner.query('SELECT entity_type AS kind, entity_id AS id FROM entity_permissions ORDER BY entity_permissions.id'))
            .toEqual([{kind: 'event', id: eventId.toLowerCase()}, {kind: 'eventRegistration', id: '007'}, {kind: 'FutureModule', id: eventId}]);
        const [{snapshot}] = await runner.query('SELECT calculation_snapshot AS snapshot FROM event_invoice_pools');
        expect(typeof snapshot === 'string' ? JSON.parse(snapshot) : snapshot).toEqual({owner: profileId, amount: '13.76'});
        expect((await runner.getTable('profiles'))!.foreignKeys).toEqual(expect.arrayContaining([
            expect.objectContaining({name: 'uuid_fixture_profile_guest', onDelete: 'SET NULL', onUpdate: 'CASCADE'}),
        ]));
        const saved = await readFile(manifest, 'utf8');
        expect(saved).toContain('CREATE TABLE');
        expect(saved).toContain('uuid_fixture_profile_guest');
        expect(saved).not.toContain('Invoice-Exact-Token');
        expect(saved).not.toContain('Exact-Case-Token');
        const before = await snapshotMigrationDatabase(runner);
        const reversalReads = vi.spyOn(runner, 'query');
        try {
            await expect(migration.down(runner)).rejects.toThrow('original schema');
            expect(reversalReads).not.toHaveBeenCalled();
        } finally {
            reversalReads.mockRestore();
        }
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    }));

    /** Convert the configured driver's historical UUID representation through its logical spelling and preserve exact FK actions. */
    it('converts native UUID storage through logical text when the configured engine supports that type', async ({skip}) => {
        if (AppDataSource.driver.normalizeType({type: 'uuid'}) !== 'uuid') skip('The configured engine has no native UUID column type');

        // Unsupported engines retain the framework's skipped outcome; their actual text conversion is covered separately.
        await withIntegrationDatabaseFixture(verifyNativeUuidConversion)();
    });

    /** A bare binary width cannot establish UUID byte order, so retain those exact bytes for an explicit later decision. */
    it('[mysql] refuses unproved binary UUID encoding before changing source bytes', withIntegrationDatabaseFixture(async () => {
        await runner.query('ALTER TABLE entity_permissions MODIFY entity_id binary(16) NOT NULL');
        await runner.query('INSERT INTO entity_permissions (id, entity_type, entity_id, perms) VALUES (?, ?, ?, ?)',
            [1, 'event', Buffer.from('00112233445566778899aabbccddeeff', 'hex'), 7]);
        await expectUnchangedRefusal('binary encoding is never guessed');
    }));

    /** Valid historical fixed or wide UUID text is converted rather than treated as incompatible current storage. */
    it.each(['char', 'varchar'] as const)('[mysql] converts valid %s(255) UUID identities and references without losing source values', withIntegrationDatabaseFixture(async storage => {
        await runner.clearDatabase();
        await preparePredecessor(false, storage, 255);
        await seedPredecessor();
        await migration.up(runner);
        expect(await runner.query('SELECT id, owner_id AS ownerId, title FROM events'))
            .toEqual([{id: eventId.toLowerCase(), ownerId: profileId.toLowerCase(), title: 'Existing Event'}]);
        expect(await runner.query('SELECT CAST(amount AS CHAR) AS amount, token FROM event_invoices'))
            .toEqual([{amount: '13.76', token: 'Invoice-Exact-Token'}]);
        expect((await runner.getTable('events'))!.findColumnByName('id'))
            .toMatchObject({type: 'varchar', length: '36', charset: 'ascii', collation: 'ascii_general_ci'});
        expect((await runner.getTable('permission_group_members'))!.findColumnByName('group_id'))
            .toMatchObject({type: 'varchar', length: '36', charset: 'ascii', collation: 'ascii_general_ci'});
    }));

    /** Unsupported physical widths retain their schema and complete row evidence before any planned conversion starts. */
    it('[mysql] refuses unsupported 512-character UUID storage before changing source data or schema', withIntegrationDatabaseFixture(async () => {
        await runner.clearDatabase();
        await preparePredecessor(false, 'varchar', 512);
        await seedPredecessor();
        await expectUnchangedRefusal('unsupported storage');
    }));

    /** A cent-level amount change must fail the full-row oracle even though counts and integer parts remain identical. */
    it('[mysql] detects a changed decimal amount during post-DDL reconciliation', withIntegrationDatabaseFixture(async () => {
        await seedPredecessor();
        const realQuery = runner.query.bind(runner);
        let injected = false;
        const observer = vi.spyOn(runner, 'query').mockImplementation(async (...args: Parameters<typeof runner.query>) => {
            const result = await realQuery(...args);

            // Change a genuine decimal only after its admitted UUID update, before the migration's actual stream compares rows.
            if (!injected && args[0].startsWith('UPDATE `event_invoices`')) {
                injected = true;
                await realQuery('UPDATE event_invoices SET amount = amount + 0.01 WHERE id = 1');
            }
            return result;
        });
        try {
            await expect(migration.up(runner)).rejects.toThrow('reconciliation failed for event_invoices');
            expect(injected).toBe(true);
            expect(await readFile(manifest, 'utf8')).toContain('uuid_fixture_invoice_pool');
        } finally {
            observer.mockRestore();
        }
    }));

    /** Independent index declaration order may vary, but loss or a changed compound column order must retain a failed conversion. */
    it.each(['missing', 'changed'])('[mysql] detects a %s secondary index during post-DDL reconciliation', withIntegrationDatabaseFixture(async drift => {
        await seedPredecessor();
        await runner.query('ALTER TABLE guests ADD KEY uuid_fixture_retained_index (opaque, id)');
        const [original] = await runner.query('SHOW CREATE TABLE guests') as Array<Record<string, string>>;
        const realQuery = runner.query.bind(runner);
        let injected = false;
        const observer = vi.spyOn(runner, 'query').mockImplementation(async (...args: Parameters<typeof runner.query>) => {
            const result = await realQuery(...args);

            // Alter a real independent index only after its source definition was durably captured and UUID DDL completed.
            if (!injected && args[0].startsWith('UPDATE `guests`')) {
                injected = true;
                await realQuery('ALTER TABLE guests DROP INDEX uuid_fixture_retained_index');
                if (drift === 'changed') await realQuery('ALTER TABLE guests ADD KEY uuid_fixture_retained_index (id, opaque)');
            }
            return result;
        });
        try {
            await expect(migration.up(runner)).rejects.toThrow('unchanged-schema reconciliation failed for guests');
            expect(injected).toBe(true);
            const retained = JSON.parse(await readFile(manifest, 'utf8')) as TestUuidRecoveryManifest;
            expect(retained.tables.find(table => table.name === 'guests')?.create).toBe(original!['Create Table']);
        } finally {
            observer.mockRestore();
        }
    }));

    /** Distinct physical UUID aliases must never merge a domain root or its policy subjects. */
    it('[mysql] refuses case-colliding roots before changing any source', withIntegrationDatabaseFixture(async () => {
        await seedPredecessor();
        await runner.query('INSERT INTO events (id, owner_id, title) VALUES (?, ?, ?)', [eventId.toLowerCase(), profileId, 'Distinct alias']);
        await expectUnchangedRefusal('colliding key events.PRIMARY');
    }));

    /** A malformed UUID root remains recoverable evidence rather than being truncated or converted to a guessed value. */
    it('[mysql] refuses malformed UUID identity without mutation', withIntegrationDatabaseFixture(async () => {
        await seedPredecessor();
        await runner.query('INSERT INTO events (id, owner_id, title) VALUES (?, ?, ?)', ['opaque:event', profileId, 'Malformed retained root']);
        await expectUnchangedRefusal('unrepresentable evidence at events.id');
    }));

    /** Unknown-kind non-ASCII evidence cannot silently become ASCII replacement characters. */
    it('[mysql] refuses non-ASCII mixed evidence without overwriting it', withIntegrationDatabaseFixture(async () => {
        await runner.query('INSERT INTO entity_permissions (id, entity_type, entity_id, perms) VALUES (?, ?, ?, ?)', [1, 'unknown', 'évidence', 7]);
        await expectUnchangedRefusal('unrepresentable evidence at entity_permissions.entity_id');
    }));

    /** Unknown views can depend on changed identity representation and require an explicit reviewed migration boundary. */
    it('[mysql] refuses an unclassified view before its first schema mutation', withIntegrationDatabaseFixture(async () => {
        await runner.query('CREATE VIEW uuid_unknown_view AS SELECT id FROM events');
        await expectUnchangedRefusal('unclassified view');
    }));

    /** Native generated-column metadata must refuse conversion even when the ORM has no stored expression definition. */
    it('[mysql] refuses a real generated UUID column with no TypeORM expression metadata before changing any source', withIntegrationDatabaseFixture(async () => {
        await seedPredecessor();

        // The driver's real generated-column reader queries this empty metadata owner and returns generatedType with an empty expression.
        const metadata = AppDataSource.driver.escape(AppDataSource.metadataTableName);
        await runner.query(`CREATE TABLE ${metadata} (\`type\` varchar(255) NOT NULL, \`database\` varchar(255) NULL,
            \`schema\` varchar(255) NULL, \`table\` varchar(255) NULL, \`name\` varchar(255) NULL, \`value\` longtext NULL) ENGINE=InnoDB`);
        await runner.query('UPDATE events SET title = ? WHERE id = ?', [eventId, eventId]);
        await runner.query(`ALTER TABLE events ADD generated_uuid varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
            GENERATED ALWAYS AS (title) STORED`);
        const generated = (await runner.getTable('events'))!.findColumnByName('generated_uuid')!;
        expect(generated.generatedType).toBe('STORED');
        expect(generated.asExpression).toBe('');
        expect(generated.isGenerated).toBe(false);
        await expectUnchangedRefusal('unclassified generated/recovery columns on events');
    }));

    /** Incoming references outside the frozen graph must not be dropped or left with an incompatible character definition. */
    it('[mysql] refuses an unclassified incoming FK while retaining its exact definition', withIntegrationDatabaseFixture(async () => {
        await runner.query(`CREATE TABLE uuid_unknown_child (event_id varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin,
            CONSTRAINT uuid_unknown_reference FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE SET NULL) ENGINE=InnoDB`);
        await expectUnchangedRefusal('unclassified physical reference');
    }));

    /** File exclusivity protects an earlier preflight record before any physical constraint can be detached. */
    it('[mysql] refuses a preexisting manifest without changing source data or metadata', withIntegrationDatabaseFixture(async () => {
        await seedPredecessor();
        await writeFile(manifest, 'retained original manifest', 'utf8');
        const before = await snapshotMigrationDatabase(runner);
        await expect(migration.up(runner)).rejects.toMatchObject({code: 'EEXIST'});
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        expect(await readFile(manifest, 'utf8')).toBe('retained original manifest');
    }));

    /** Retain physical source facts after one committed FK DROP and recover explicitly from the saved schema without resetting rows. */
    it('[mysql] retains an interrupted FK drop and restores the exact predecessor through explicit manifest recovery', withIntegrationDatabaseFixture(async () => {
        await seedPredecessor();
        const before = await snapshotMigrationDatabase(runner);
        const interruption = new Error('Fixture interruption after the first actual foreign-key DROP');
        const realQuery = runner.query.bind(runner);
        let droppedStatement = '';
        const interruptionObserver = vi.spyOn(runner, 'query').mockImplementation(async (...args: Parameters<typeof runner.query>) => {
            const result = await realQuery(...args);

            // The database has really committed this statement before the fixture reports its transport/process failure.
            if (!droppedStatement && /^ALTER TABLE `[^`]+` DROP FOREIGN KEY /u.test(args[0])) {
                droppedStatement = args[0];
                throw interruption;
            }
            return result;
        });
        try {
            await expect(migration.up(runner)).rejects.toBe(interruption);
        } finally {
            interruptionObserver.mockRestore();
        }
        expect(droppedStatement).not.toBe('');
        const originalManifest = await readFile(manifest, 'utf8');
        const saved = JSON.parse(originalManifest) as TestUuidRecoveryManifest;
        expect(saved.kind).toBe('surveyor-uuid-preconversion-schema');
        for (const table of saved.tables) {
            expect(table.create).toBe(before.find(source => source.name === table.name)!.definition);
            expect(table.evidence.sha256).toMatch(/^[0-9a-f]{64}$/u);
        }
        const interrupted = await snapshotMigrationDatabase(runner);
        expect(interrupted.map(table => ({name: table.name, rows: table.rows})))
            .toEqual(before.map(table => ({name: table.name, rows: table.rows})));
        expect(interrupted).not.toEqual(before);
        const unexpectedWrites: string[] = [];
        const replayObserver = vi.spyOn(runner, 'query').mockImplementation(async (...args: Parameters<typeof runner.query>) => {
            if (/^\s*(?:CREATE|ALTER|DROP|UPDATE|INSERT|DELETE)\s/iu.test(args[0])) unexpectedWrites.push(args[0]);
            return realQuery(...args);
        });
        try {
            await expect(migration.up(runner)).rejects.toThrow('missing reference');
            expect(unexpectedWrites).toEqual([]);
            expect(await readFile(manifest, 'utf8')).toBe(originalManifest);
        } finally {
            replayObserver.mockRestore();
        }

        // An operator now follows the retained schema: reattach only the one proven dropped FK while no later rows were written.
        const removed = saved.foreignKeys.find(({table, key}) => droppedStatement === `ALTER TABLE \`${table}\` DROP FOREIGN KEY \`${key.name}\``);
        if (!removed) throw new Error('Fixture could not identify the committed DROP in the original schema manifest');
        await restoreFixtureForeignKey(removed);
        expect(comparableMigrationRecoverySnapshot(await snapshotMigrationDatabase(runner)))
            .toEqual(comparableMigrationRecoverySnapshot(before));
        expect(await readFile(manifest, 'utf8')).toBe(originalManifest);
    }));

    /** Restore the actual first committed column ALTER and all detached FKs using retained schema instructions before any row backfill ran. */
    it('[mysql] restores a committed first-column ALTER explicitly from the retained original schema without resetting rows', withIntegrationDatabaseFixture(async () => {
        await seedPredecessor();
        const before = await snapshotMigrationDatabase(runner);
        const interruption = new Error('Fixture interruption after the first actual column ALTER');
        const realQuery = runner.query.bind(runner);
        const detached: string[] = [];
        let alteredStatement = '';
        const interruptionObserver = vi.spyOn(runner, 'query').mockImplementation(async (...args: Parameters<typeof runner.query>) => {
            const result = await realQuery(...args);

            // All recorded FK drops complete naturally; interrupt only after the first real MODIFY has committed.
            if (/^ALTER TABLE `[^`]+` DROP FOREIGN KEY /u.test(args[0])) detached.push(args[0]);
            if (!alteredStatement && /^ALTER TABLE `[^`]+` MODIFY /u.test(args[0])) {
                alteredStatement = args[0];
                throw interruption;
            }
            return result;
        });
        try {
            await expect(migration.up(runner)).rejects.toBe(interruption);
        } finally {
            interruptionObserver.mockRestore();
        }
        expect(alteredStatement).toMatch(/^ALTER TABLE `entity_permissions` MODIFY `entity_id` varchar\(36\)/u);
        const originalManifest = await readFile(manifest, 'utf8');
        const saved = JSON.parse(originalManifest) as TestUuidRecoveryManifest;
        expect(detached).toHaveLength(saved.foreignKeys.length);
        const interrupted = await snapshotMigrationDatabase(runner);
        expect(interrupted.map(table => ({name: table.name, rows: table.rows})))
            .toEqual(before.map(table => ({name: table.name, rows: table.rows})));
        expect(interrupted).not.toEqual(before);
        const unexpectedWrites: string[] = [];
        const replayObserver = vi.spyOn(runner, 'query').mockImplementation(async (...args: Parameters<typeof runner.query>) => {
            if (/^\s*(?:CREATE|ALTER|DROP|UPDATE|INSERT|DELETE)\s/iu.test(args[0])) unexpectedWrites.push(args[0]);
            return realQuery(...args);
        });
        try {
            await expect(migration.up(runner)).rejects.toThrow('missing reference');
            expect(unexpectedWrites).toEqual([]);
            expect(await readFile(manifest, 'utf8')).toBe(originalManifest);
        } finally {
            replayObserver.mockRestore();
        }

        // Follow this fixture's declared operator instructions: restore its one changed source column, then its exact original FKs.
        const source = saved.tables.find(table => table.name === 'entity_permissions');
        const originalColumn = source?.create.split('\n').find(line => line.trimStart().startsWith('`entity_id` '))?.trim().replace(/,$/u, '');
        if (!originalColumn) throw new Error('Fixture original schema does not contain the altered entity_id definition');
        await runner.query(`ALTER TABLE entity_permissions MODIFY ${originalColumn}`);
        for (const reference of saved.foreignKeys) await restoreFixtureForeignKey(reference);
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        expect(await readFile(manifest, 'utf8')).toBe(originalManifest);
    }));

    /** The ordinary TypeORM executor must select the new consolidated identity without rewriting a recorded unpublished predecessor. */
    it('[mysql] runs the consolidated migration after a recorded predecessor while retaining its record and valuable policy row', withIntegrationDatabaseFixture(async () => {
        await seedPredecessor();
        await migration.up(runner);

        // Prepare an independently retained old CHAR policy reference; the first manifest remains intact as fixture evidence.
        const policy = inlinePolicyData('event');
        const groupId = 'abcdef00-0000-4000-8000-000000000005';
        await runner.query('ALTER TABLE permission_groups MODIFY resource_id char(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL');
        await runner.query(`INSERT INTO permission_groups (id, resource_type, resource_id, name, policy_json, policy_layout, policy_allow, policy_deny)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [groupId, 'event', eventId, 'Retained empty policy', JSON.stringify(policy.canonical), policy.layout, policy.allow, policy.deny]);
        const policyProjection = `SELECT id, resource_id AS resourceId, name, policy_json AS policy, policy_layout AS layout,
            HEX(policy_allow) AS allowBytes, HEX(policy_deny) AS denyBytes, CAST(created_at AS CHAR) AS createdAt,
            CAST(updated_at AS CHAR) AS updatedAt FROM permission_groups WHERE id = ?`;
        const [retainedPolicy] = await runner.query(policyProjection, [groupId]);
        manifest = join(directory, 'recorded-predecessor-schema.json');
        process.env.SURVEYOR_UUID_MANIFEST = manifest;
        const selected = new DataSource({...AppDataSource.options, entities: [], subscribers: [],
            migrations: [CanonicalUuidPermissionStorage1794787200000], synchronize: false});
        try {
            await selected.initialize();
            const executor = new MigrationExecutor(selected, runner);
            await executor.showMigrations();
            await executor.insertMigration(new Migration(undefined, 1793923200000, 'AddPermissionStorage1793923200000'));
            const predecessor = await executor.getExecutedMigrations();
            expect(predecessor).toHaveLength(1);
            expect((await executor.getPendingMigrations()).map(candidate => candidate.name)).toEqual([migration.name]);
            expect((await executor.executePendingMigrations()).map(candidate => candidate.name)).toEqual([migration.name]);
            const executed = await executor.getExecutedMigrations();
            expect(executed).toHaveLength(2);
            expect(executed.find(candidate => candidate.name === 'AddPermissionStorage1793923200000')).toEqual(predecessor[0]);
            expect(await executor.getPendingMigrations()).toEqual([]);
            expect(await runner.query(policyProjection, [groupId])).toEqual([{...retainedPolicy, resourceId: eventId.toLowerCase()}]);
        } finally {
            if (selected.isInitialized) await selected.destroy();
        }
    }));
});
