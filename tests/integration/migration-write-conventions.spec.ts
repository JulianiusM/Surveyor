/**
 * Rehearses actual historical SQL migrations on guarded minimal preceding schemas. Independent information_schema
 * reads, complete physical snapshots and observed mutating statements separate compatible retries, preserving
 * refusal and deliberately destructive historical exceptions. These cases create real DDL/rows when invoked; they do
 * not prove live-database admission or execute application workflows.
 */
import type {QueryRunner} from 'typeorm';
import type {TestMigrationRollback} from '../../src/types/tests/TestMigrationTypes';
import {DataSource} from 'typeorm';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {AddCheckSlotRoleTrigger1752829591073} from '../../src/backend/migrations/1752829591073-AddCheckSlotRoleTrigger';
import {AddHeaderImgs1783180919744} from '../../src/backend/migrations/1783180919744-AddHeaderImgs';
import {AddDietaryComment1784007497812} from '../../src/backend/migrations/1784007497812-AddDietaryComment';
import {
    AddNightBasedInvoiceDist1785039317554,
} from '../../src/backend/migrations/1785039317554-AddNightBasedInvoiceDist';
import {UpdateTracking1785614240136} from '../../src/backend/migrations/1785614240136-UpdateTracking';
import {
    AddRegistrationDeadlineSettings1786335515684,
} from '../../src/backend/migrations/1786335515684-AddRegistrationDeadlineSettings';
import {
    AddActivityPlanStayRequirements1787688000000,
} from '../../src/backend/migrations/1787688000000-AddActivityPlanStayRequirements';
import {
    AddActivityPlanExternalAssignees1787688100000,
} from '../../src/backend/migrations/1787688100000-AddActivityPlanExternalAssignees';
import {AddInvoiceReviewHistory1787875200000} from '../../src/backend/migrations/1787875200000-AddInvoiceReviewHistory';
import {
    AddActivityRecommendationOperations1788134500000,
} from '../../src/backend/migrations/1788134500000-AddActivityRecommendationOperations';
import {
    AddActivityRecommendationReviewState1788134600000,
} from '../../src/backend/migrations/1788134600000-AddActivityRecommendationReviewState';
import {AddOrganizerInvoices1789603200000} from '../../src/backend/migrations/1789603200000-AddOrganizerInvoices';
import {AddInvoicePoolFactors1789344000000} from '../../src/backend/migrations/1789344000000-AddInvoicePoolFactors';
import {AddInvoiceSettlementSnapshots1789430400000} from '../../src/backend/migrations/1789430400000-AddInvoiceSettlementSnapshots';
import {AddInvoiceShareRounding1789516800000} from '../../src/backend/migrations/1789516800000-AddInvoiceShareRounding';
import {AddEntityArchival1789862400000} from '../../src/backend/migrations/1789862400000-AddEntityArchival';
import {AddInvoiceProofFiles1793059200000} from '../../src/backend/migrations/1793059200000-AddInvoiceProofFiles';
import {AddPermissionLinkConfirmation1794960000000} from '../../src/backend/migrations/1794960000000-AddPermissionLinkConfirmation';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {createSessionStore} from '../../src/backend/modules/database/services/UserService';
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

/** Acquire one runner, confirm its selected TEST_DB_NAME and clear only that admitted historical fixture schema. */
async function prepareHistoricalPredecessor(): Promise<void> {
    runner = AppDataSource.createQueryRunner();
    await runner.connect();
    const [target] = await runner.query('SELECT DATABASE() AS name');
    expect(target.name).toBe(process.env.TEST_DB_NAME);
    await runner.clearDatabase();
}

/** Drain previous operations and build a fresh guarded predecessor through tracked fixture setup. */
beforeEach(async () => {
    await drainIntegrationDatabaseFixtures();
    await withIntegrationDatabaseFixture(prepareHistoricalPredecessor)();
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

const profileStorage = [
    {label: 'native UUID', definition: 'uuid', value: '12e45678-e89b-42d3-a456-426614174000'},
    {label: 'case-sensitive text', definition: "varchar(48) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT 'parent-only'", value: 'Parent-Ä-CaSe'},
    {label: 'binary bytes', definition: 'binary(16)', value: Buffer.from('000102030405060708090a0b0c0d0eff', 'hex')},
    {label: 'generated unsigned numeric', definition: 'bigint unsigned AUTO_INCREMENT', value: 7},
    {label: 'zero-filled numeric', definition: 'bigint(20) unsigned zerofill', value: 7},
];

/** Keep the existing driver's UUID fixture portable without selecting a database version or settings. */
function physicalUuidDefinition(definition: string): string {
    if (definition !== 'uuid') return definition;
    const native = AppDataSource.driver.normalizeType({type: 'uuid'});
    return native === 'uuid' ? 'uuid' : 'varchar(36)';
}

/** Construct only the Organizer migration's predecessor and capture its unchanged evidence before behavior. */
async function prepareOrganizerPredecessor(definition: string, value: (typeof profileStorage)[number]['value']) {

    // Historical physical storage remains independent of today's Profile entity and migration under test.
    const storage = physicalUuidDefinition(definition);
    await runner.query(`CREATE TABLE profiles (id ${storage} NOT NULL PRIMARY KEY COMMENT 'Parent O''Brien \\path', payload varchar(50) NOT NULL)`);
    await runner.query('INSERT INTO profiles (id, payload) VALUES (?, ?)', [value, 'retained profile']);
    await runner.query(`CREATE TABLE event_invoices (id int PRIMARY KEY,
        registration_id bigint(20) unsigned zerofill NOT NULL DEFAULT 7 COMMENT 'retained registration', payload varchar(50) NOT NULL)`);
    await runner.query("INSERT INTO event_invoices VALUES (1, 7, 'retained invoice')");

    // Record original rows and full physical attributes; the behavior case still proves migration preservation.
    return {originalInvoice: await runner.query('SELECT id, registration_id, payload FROM event_invoices'),
        parent: await physicalColumn('profiles', 'id'), registration: await physicalColumn('event_invoices', 'registration_id')};
}

/**
 * Compare retained physical reference definitions and real FK behavior across the shared migration writers’
 * historical callers.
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

        // Rollback refuses to discard live confirmation state, even after an ordinary renewal save.
        const confirmation = '0123456789abcdef'.repeat(4);
        await runner.query('UPDATE session SET permission_link_confirmation = ? WHERE id = ?', [confirmation, id]);
        await save('after');
        expect((await readStoredSession(store, id))?.frontendContext).toBe('after');
        const [retained] = await runner.query('SELECT permission_link_confirmation AS value FROM session WHERE id = ?', [id]);
        expect(retained.value).toBe(confirmation);
        await expectPreservingRefusal(() => migration.down(runner));
        await runner.query('UPDATE session SET permission_link_confirmation = NULL WHERE id = ?', [id]);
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

    // Activity's historical UUID renderer is separate from the general physical
    // column renderer below, so its native/text/binary branch basis remains here.

    /**
     * Rehearse Activity reference introduction/refusal/retry/FK actions across native/text/binary parent storage.
     */
    it.each(profileStorage.slice(0, 3).map(storage => storage.definition === 'uuid' ? {...storage, label: 'driver UUID'} : storage))
        ('retains both Activity references through real transitions for $label', withIntegrationDatabaseFixture(async ({definition, value}: (typeof profileStorage)[number]) => {

            // These preceding schemas deliberately use actual native, text and binary
            // storage rather than today's entity metadata or a mock of the shared helper.
            const storage = physicalUuidDefinition(definition);
            await runner.query(`CREATE TABLE activity_plans (id ${storage} NOT NULL PRIMARY KEY, payload varchar(50)) ENGINE=InnoDB`);
            await runner.query(`CREATE TABLE activity_slots (id ${storage} NOT NULL PRIMARY KEY, payload varchar(50)) ENGINE=InnoDB`);
            await runner.query('CREATE TABLE activity_assignment_recommendations (id int PRIMARY KEY, payload varchar(50)) ENGINE=InnoDB');
            await runner.query('INSERT INTO activity_plans VALUES (?, ?)', [value, 'retained plan']);
            await runner.query('INSERT INTO activity_slots VALUES (?, ?)', [value, 'retained slot']);
            await runner.query("INSERT INTO activity_assignment_recommendations VALUES (1, 'retained move'), (2, 'independent move')");
            const stay = new AddActivityPlanStayRequirements1787688000000();
            const operation = new AddActivityRecommendationOperations1788134500000();
            await stay.up(runner);
            await operation.up(runner);
            for (const [table, column, parent, nullable] of [
                ['activity_plan_stay_requirements', 'entity_id', 'activity_plans', 'NO'],
                ['activity_assignment_recommendations', 'source_item_id', 'activity_slots', 'YES'],
            ]) {
                const actual = await physicalColumn(table!, column!);
                const source = await physicalColumn(parent!, 'id');
                expect({type: actual.type, charset: actual.charset, collation: actual.collation, nullable: actual.nullable})
                    .toEqual({type: source.type, charset: source.charset, collation: source.collation, nullable});
            }
            expect(await runner.query('SELECT id, operation, source_item_id, payload FROM activity_assignment_recommendations ORDER BY id'))
                .toEqual([{id: 1, operation: 'ASSIGN', source_item_id: null, payload: 'retained move'},
                {id: 2, operation: 'ASSIGN', source_item_id: null, payload: 'independent move'}]);
            await runner.query('INSERT INTO activity_plan_stay_requirements (entity_id, stay_days, required_shifts) VALUES (?, 2, 1)', [value]);
            await runner.query('UPDATE activity_assignment_recommendations SET source_item_id = ? WHERE id = 1', [value]);

            // Both owners must refuse before a FK/table mutation while meaningful requirements or source attribution remain.
            await expectPreservingRefusal(() => stay.down(runner));
            await expectPreservingRefusal(() => operation.down(runner));

            // Retry must preserve populated compatible columns and avoid real ALTERs,
            // including the recommendation aligner's historical already-equal path.
            const installed = await snapshotMigrationDatabase(runner);
            const statements = vi.spyOn(AppDataSource.logger, 'logQuery');
            try {
                await stay.up(runner);
                await operation.up(runner);
                expect(statements.mock.calls.filter(([sql]) => /^\s*ALTER\s+TABLE\b/iu.test(sql))).toEqual([]);
            } finally { statements.mockRestore(); }
            expect(await snapshotMigrationDatabase(runner)).toEqual(installed);

            // Exercise actual key updates/deletions to prove the FK actions, rather
            // than accepting only matching metadata or migration-created key names.
            const replacement = Buffer.isBuffer(value) ? Buffer.from('ffeeddccbbaa99887766554433221100', 'hex')
                : '22e45678-e89b-42d3-a456-426614174000';
            await runner.query('UPDATE activity_plans SET id = ?', [replacement]);
            await runner.query('UPDATE activity_slots SET id = ?', [replacement]);
            expect(await runner.query('SELECT HEX(entity_id) AS bytes FROM activity_plan_stay_requirements'))
                .toEqual(await runner.query('SELECT HEX(id) AS bytes FROM activity_plans'));
            expect(await runner.query('SELECT HEX(source_item_id) AS bytes FROM activity_assignment_recommendations WHERE id = 1'))
                .toEqual(await runner.query('SELECT HEX(id) AS bytes FROM activity_slots'));
            await runner.query('DELETE FROM activity_plans');
            await runner.query('DELETE FROM activity_slots');
            expect(await runner.query('SELECT id FROM activity_plan_stay_requirements')).toEqual([]);
            expect(await runner.query('SELECT id, payload FROM activity_assignment_recommendations')).toEqual([{id: 2, payload: 'independent move'}]);

            await operation.down(runner);
            await stay.down(runner);
            expect(await runner.hasTable('activity_plan_stay_requirements')).toBe(false);
            expect(await runner.hasColumn('activity_assignment_recommendations', 'source_item_id')).toBe(false);
            expect(await runner.query('SELECT id, payload FROM activity_assignment_recommendations')).toEqual([{id: 2, payload: 'independent move'}]);
            if (definition === 'uuid') {

                // Absorb the former full-application idempotence rehearsals only in
                // this native representative; text/binary keep their physical proof.
                const reverted = await snapshotMigrationDatabase(runner);
                await operation.down(runner);
                await stay.down(runner);
                expect(await snapshotMigrationDatabase(runner)).toEqual(reverted);
            }
            await stay.up(runner);
            await operation.up(runner);
            expect(await runner.hasTable('activity_plan_stay_requirements')).toBe(true);
            expect(await runner.query('SELECT operation, source_item_id FROM activity_assignment_recommendations'))
                .toEqual([{operation: 'ASSIGN', source_item_id: null}]);
        }), 30_000); // Three real DDL phases and physical snapshots retain a scoped migration allowance.

    /**
     * Introduce the historical external-assignee flag, retain explicit configured state on retry and reverse only
     * its unused default.
     */
    it('replays the historical Activity external-assignee column on its minimal populated predecessor', withIntegrationDatabaseFixture(async () => {
        await runner.query('CREATE TABLE activity_plans (id int PRIMARY KEY, payload varchar(50) NOT NULL)');
        await runner.query('INSERT INTO activity_plans VALUES (1, ?)', ['retained Activity']);
        const migration = new AddActivityPlanExternalAssignees1787688100000();
        await migration.up(runner);
        await migration.up(runner);
        expect(await runner.hasColumn('activity_plans', 'allow_external_assignees')).toBe(true);
        expect(await runner.query('SELECT allow_external_assignees, payload FROM activity_plans'))
            .toEqual([{allow_external_assignees: 0, payload: 'retained Activity'}]);
        await runner.query('UPDATE activity_plans SET allow_external_assignees = 1 WHERE id = 1');
        await migration.up(runner);
        expect(await runner.query('SELECT allow_external_assignees FROM activity_plans')).toEqual([{allow_external_assignees: 1}]);
        await expectPreservingRefusal(() => migration.down(runner));

        // Deliberately remove this test's configured choice before separately exercising the introduction-default control.
        await runner.query('UPDATE activity_plans SET allow_external_assignees = 0 WHERE id = 1');
        await migration.down(runner);
        await migration.down(runner);
        expect(await runner.query('SELECT * FROM activity_plans')).toEqual([{id: 1, payload: 'retained Activity'}]);
        await migration.up(runner);
        expect(await runner.hasColumn('activity_plans', 'allow_external_assignees')).toBe(true);
    }));

    /**
     * Backfill only terminal recommendation visibility and refuse independent manual/custom visibility evidence
     * before reversal.
     */
    it('replays historical recommendation review flags and backfills only terminal rows', withIntegrationDatabaseFixture(async () => {
        await runner.query("CREATE TABLE activity_assignment_recommendations (id int PRIMARY KEY, status enum('PENDING','APPLIED','REJECTED') NOT NULL, payload varchar(50) NOT NULL)");
        await runner.query("INSERT INTO activity_assignment_recommendations VALUES (1, 'PENDING', 'pending payload'), (2, 'APPLIED', 'applied payload'), (3, 'REJECTED', 'rejected payload')");
        const original = await runner.query('SELECT id, status, payload FROM activity_assignment_recommendations ORDER BY id');
        const migration = new AddActivityRecommendationReviewState1788134600000();
        await migration.up(runner);
        await migration.up(runner);
        expect(await runner.hasColumn('activity_assignment_recommendations', 'is_manual')).toBe(true);
        expect(await runner.hasColumn('activity_assignment_recommendations', 'is_hidden')).toBe(true);
        expect(await runner.query('SELECT id, is_manual, is_hidden FROM activity_assignment_recommendations ORDER BY id')).toEqual([
            {id: 1, is_manual: 0, is_hidden: 0}, {id: 2, is_manual: 0, is_hidden: 1}, {id: 3, is_manual: 0, is_hidden: 1},
        ]);

        // Manual provenance and a custom visibility choice each require refusal independently of the other flag.
        await runner.query('UPDATE activity_assignment_recommendations SET is_manual = 1 WHERE id = 1');
        await expectPreservingRefusal(() => migration.down(runner));
        await runner.query('UPDATE activity_assignment_recommendations SET is_manual = 0, is_hidden = 1 WHERE id = 1');
        await expectPreservingRefusal(() => migration.down(runner));
        await runner.query('UPDATE activity_assignment_recommendations SET is_hidden = 0 WHERE id = 1');
        await migration.down(runner);
        await migration.down(runner);
        expect(await runner.query('SELECT * FROM activity_assignment_recommendations ORDER BY id')).toEqual(original);
        await migration.up(runner);
        expect(await runner.query('SELECT is_hidden FROM activity_assignment_recommendations ORDER BY id'))
            .toEqual([{is_hidden: 0}, {is_hidden: 1}, {is_hidden: 1}]);
    }), 30_000);

    /** Apply the Organizer attribution migration to each independently stated physical Profile storage form. */
    describe.each(profileStorage)('Organizer predecessor storage: $label', ({label, definition, value}) => {
        let predecessor: Awaited<ReturnType<typeof prepareOrganizerPredecessor>>;

        /**
         * Honor cancellation and create only this storage vector’s predecessor before timing migration behavior.
         */
        beforeEach(async function prepareOrganizerStorage({signal}) {
            signal.throwIfAborted();

            // Only scenario construction uses the ordinary hook allowance. Migration behavior retains five seconds.
            predecessor = await withIntegrationDatabaseFixture(() => prepareOrganizerPredecessor(definition, value))();
        });

        /**
         * Match recorder storage while relaxing registration nullability, exercise real attribution lifetime and
         * refuse meaningful recorder/organizer-only evidence.
         */
        it(`retains Organizer attribution storage for ${label} and only changes registration nullability`, withIntegrationDatabaseFixture(async function verifiesOrganizerStorage() {
            const {originalInvoice, parent, registration} = predecessor;
            const migration = new AddOrganizerInvoices1789603200000();
            await migration.up(runner);

            const recorder = await physicalColumn('event_invoices', 'recorded_by_profile_id');
            expect({type: recorder.type, charset: recorder.charset, collation: recorder.collation, comment: recorder.comment})
                .toEqual({type: parent.type, charset: parent.charset, collation: parent.collation, comment: parent.comment});
            expect(recorder.nullable).toBe('YES');
            expect([null, 'NULL']).toContain(recorder.defaultValue);
            expect(recorder.extra).not.toMatch(/auto_increment|generated/iu);
            expect(await physicalColumn('event_invoices', 'registration_id')).toEqual({...registration, nullable: 'YES'});
            const installed = await snapshotMigrationDatabase(runner);
            await migration.up(runner);
            expect(await snapshotMigrationDatabase(runner)).toEqual(installed);

            // Inspect the recorded attribution relation and exercise guarded schema reversal with real evidence.
            expect((await runner.getTable('event_invoices'))?.foreignKeys).toEqual(expect.arrayContaining([
                expect.objectContaining({columnNames: ['recorded_by_profile_id'], referencedTableName: 'profiles', onDelete: 'SET NULL'}),
            ]));
            await runner.query('UPDATE event_invoices SET recorded_by_profile_id = ? WHERE id = 1', [value]);
            await expectPreservingRefusal(() => migration.down(runner));
            await runner.query('UPDATE event_invoices SET recorded_by_profile_id = NULL WHERE id = 1');
            await runner.query("UPDATE event_invoices SET recorded_by_name = 'retained recorder' WHERE id = 1");
            await expectPreservingRefusal(() => migration.down(runner));
            await runner.query('UPDATE event_invoices SET recorded_by_name = NULL WHERE id = 1');
            await runner.query('INSERT INTO event_invoices (id, registration_id, payload) VALUES (2, NULL, ?)', ['organizer cost']);
            const beforeRefusal = await snapshotMigrationDatabase(runner);
            await expect(migration.down(runner)).rejects.toThrow('Cannot revert organizer invoices');
            expect(await snapshotMigrationDatabase(runner)).toEqual(beforeRefusal);

            // Remove only this test's deliberately incompatible row to exercise the admitted down path.
            await runner.query('DELETE FROM event_invoices WHERE id = 2');
            await migration.down(runner);
            expect(await runner.hasColumn('event_invoices', 'recorded_by_profile_id')).toBe(false);
            expect(await physicalColumn('event_invoices', 'registration_id')).toEqual({...registration, nullable: 'YES'});
            expect(await runner.query('SELECT id, registration_id, payload FROM event_invoices')).toEqual(originalInvoice);
        }));
    });

    // Actual archival adoption is distinct; repeating the shared renderer's five
    // storage forms here is covered by the Organizer predecessor basis.

    /**
     * Adopt actual Profile storage in archival preferences and refuse reversal until the preference fixture is cleared.
     */
    it.each(profileStorage.slice(0, 1))('retains archival Profile storage and guards reversal for $label', withIntegrationDatabaseFixture(async ({definition, value}: (typeof profileStorage)[number]) => {
        await runner.query(`CREATE TABLE profiles (id ${physicalUuidDefinition(definition)} NOT NULL PRIMARY KEY, payload varchar(50) NOT NULL)`);
        await runner.query('INSERT INTO profiles (id, payload) VALUES (?, ?)', [value, 'retained profile']);
        const parent = await physicalColumn('profiles', 'id');
        const migration = new AddEntityArchival1789862400000();
        await migration.up(runner);
        const child = await physicalColumn('entity_visibility_preferences', 'profile_id');
        expect({type: child.type, charset: child.charset, collation: child.collation})
            .toEqual({type: parent.type, charset: parent.charset, collation: parent.collation});
        expect(child.nullable).toBe('YES');
        expect(child.extra).not.toMatch(/auto_increment|generated/iu);
        expect([null, 'NULL']).toContain(child.defaultValue);
        const schema = await snapshotMigrationDatabase(runner);
        await migration.up(runner);
        expect(await snapshotMigrationDatabase(runner)).toEqual(schema);
        await runner.query(`INSERT INTO entity_visibility_preferences (profile_id, entity_type, entity_id, visibility)
            VALUES (?, 'survey', '12e45678-e89b-42d3-a456-426614174001', 'HIDDEN')`, [value]);
        await expect(migration.down(runner)).rejects.toThrow('personal visibility preferences');
        await runner.query('DELETE FROM entity_visibility_preferences WHERE profile_id = ?', [value]);
        await migration.down(runner);
        expect(await runner.hasTable('entity_visibility_preferences')).toBe(false);
        await migration.up(runner);
        expect(await runner.hasTable('entity_visibility_preferences')).toBe(true);
    }));

    /**
     * Backfill byte-distinct proof paths into the real ledger and inspect exact physical index matching without
     * rewriting tracked evidence.
     */
    it('[mysql] creates the proof ledger with exact defaults, preserves byte-distinct backfills and refuses nonempty rollback', withIntegrationDatabaseFixture(async function verifiesProofLedgerAndPhysicalIndexes() {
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
        await expect(migration.down(runner)).rejects.toThrow('tracked files');
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        await runner.query('DELETE FROM invoice_proof_files');
        await migration.down(runner);
        expect(await runner.hasTable('invoice_proof_files')).toBe(false);
        expect(await runner.query('SELECT COUNT(*) AS count FROM event_invoices')).toEqual([{count: '4'}]);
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

    /**
     * Let native generated-recorder FK creation refuse and retain the earlier committed columns/metadata rather than
     * claiming whole-DDL rollback.
     */
    it('retains the committed generated-recorder column and metadata before an unsupported FK refuses the migration', withIntegrationDatabaseFixture(async () => {
        await runner.query(`CREATE TABLE typeorm_metadata (\`type\` varchar(255), \`database\` varchar(255),
            \`schema\` varchar(255), \`table\` varchar(255), \`name\` varchar(255), \`value\` text)`);

        // Both supported engines accept a stored generated constant and its
        // unique index, but refuse SET NULL/CASCADE on the generated child clone.
        await runner.query('CREATE TABLE profiles (payload int, id int AS (7) STORED, UNIQUE INDEX unique_id (id))');
        await runner.query('INSERT INTO profiles (payload) VALUES (1)');
        await runner.query(`INSERT INTO typeorm_metadata (\`type\`, \`schema\`, \`table\`, \`name\`, \`value\`)
            VALUES ('GENERATED_COLUMN', DATABASE(), 'profiles', 'id', '7')`);
        await runner.query('CREATE TABLE event_invoices (id int PRIMARY KEY, registration_id int NOT NULL)');
        await runner.query('INSERT INTO event_invoices VALUES (1, 7)');
        await expect(new AddOrganizerInvoices1789603200000().up(runner)).rejects.toMatchObject({
            query: expect.stringContaining('ADD CONSTRAINT `FK_event_invoices_recorded_by_profile` FOREIGN KEY'),
        });
        expect(await runner.hasColumn('event_invoices', 'recorded_by_profile_id')).toBe(true);
        expect(await runner.hasColumn('event_invoices', 'recorded_by_name')).toBe(true);
        expect(await runner.query(`SELECT \`table\`, \`name\`, \`value\` FROM typeorm_metadata
            WHERE \`table\` = 'event_invoices'`)).toEqual([{table: 'event_invoices', name: 'recorded_by_profile_id', value: '7'}]);
        expect(await runner.query('SELECT id, registration_id, recorded_by_profile_id FROM event_invoices')).toEqual([
            {id: 1, registration_id: 7, recorded_by_profile_id: 7},
        ]);
    }));
});

/**
 * Exercise each historical transition on its actual preceding names/fields while retaining its distinct reversal
 * data policy.
 */
describe('historical migration schema transitions', () => {

    /**
     * Install/retry the original slot-role trigger, observe real capacity refusal and verify removal restores
     * predecessor insertion behavior.
     */
    it('installs, retries and removes the original slot-role capacity trigger against its preceding column names', withIntegrationDatabaseFixture(async () => {
        await runner.query('CREATE TABLE activity_assignments (id int PRIMARY KEY, slot_id int NOT NULL)');
        await runner.query('CREATE TABLE activity_slot_role (slot_id int, role_id int, max_qty smallint NULL)');
        await runner.query('CREATE TABLE activity_assignment_roles (id int PRIMARY KEY, assignment_id int NOT NULL, role_id int NOT NULL)');
        await runner.query('INSERT INTO activity_assignments VALUES (1, 7), (2, 7)');
        await runner.query('INSERT INTO activity_slot_role VALUES (7, 4, 1)');
        const migration = new AddCheckSlotRoleTrigger1752829591073();
        await migration.up(runner);
        await migration.up(runner);
        await runner.query('INSERT INTO activity_assignment_roles VALUES (1, 1, 4)');
        await expect(runner.query('INSERT INTO activity_assignment_roles VALUES (2, 2, 4)')).rejects.toThrow('Role capacity reached');
        expect(await runner.query('SELECT COUNT(*) AS count FROM activity_assignment_roles')).toEqual([{count: '1'}]);
        await migration.down(runner);
        await runner.query('INSERT INTO activity_assignment_roles VALUES (2, 2, 4)');
        expect(await runner.query('SELECT COUNT(*) AS count FROM activity_assignment_roles')).toEqual([{count: '2'}]);
    }));

    /**
     * Retain headers across retries/refused reversal, then explicitly clear only fixture choices before empty-column
     * retirement.
     */
    it('refuses any saved header before reversing all five columns and permits only unused columns', withIntegrationDatabaseFixture(async () => {
        const tables = ['drivers_lists', 'packing_lists', 'events', 'activity_plans', 'surveys'];
        for (const table of tables) {
            await runner.query(`CREATE TABLE \`${table}\` (id int PRIMARY KEY, payload varchar(50) NOT NULL)`);
            await runner.query(`INSERT INTO \`${table}\` VALUES (1, ?)`, [`${table} retained`]);
        }
        const before = await snapshotMigrationDatabase(runner);
        const migration = new AddHeaderImgs1783180919744();
        await migration.up(runner);
        for (const table of tables) {
            expect(await physicalColumn(table, 'header_img')).toMatchObject({type: 'varchar(255)', nullable: 'YES'});
            await runner.query(`UPDATE \`${table}\` SET header_img = 'old/header.png'`);
        }
        const added = await snapshotMigrationDatabase(runner);
        await migration.up(runner);
        expect(await snapshotMigrationDatabase(runner)).toEqual(added);
        await expectPreservingRefusal(() => migration.down(runner));

        // Retain a value only in the last rollback owner to prove preflight completes before earlier owners are dropped.
        for (const table of tables.filter(table => table !== 'drivers_lists')) await runner.query(`UPDATE \`${table}\` SET header_img = NULL`);
        await expectPreservingRefusal(() => migration.down(runner));
        await runner.query('UPDATE drivers_lists SET header_img = NULL');
        await migration.down(runner);
        await migration.down(runner);
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    }));

    /**
     * Retain COMMENT/enabled-setting evidence through refused reversal before separately exercising the
     * representable earlier enum.
     */
    it('refuses saved dietary comments or enabled admission before restoring the earlier enum', withIntegrationDatabaseFixture(async () => {
        await runner.query('CREATE TABLE events (id int PRIMARY KEY, payload varchar(50) NOT NULL)');
        await runner.query("INSERT INTO events VALUES (1, 'retained event')");
        await runner.query(`CREATE TABLE event_registration_dietary (id int PRIMARY KEY,
            choice enum('MEAT','FISH','VEGETARIAN','VEGAN','HALAL','KOSHER','ALLERGIES') NOT NULL, payload varchar(50))`);
        await runner.query("INSERT INTO event_registration_dietary VALUES (1, 'MEAT', 'retained meal')");
        const migration = new AddDietaryComment1784007497812();
        await migration.up(runner);
        await migration.up(runner);
        expect((await physicalColumn('events', 'allow_diet_comment')).defaultValue).toBe('0');
        await runner.query("INSERT INTO event_registration_dietary VALUES (2, 'COMMENT', 'comment-only fixture')");
        await expectPreservingRefusal(() => migration.down(runner));
        await runner.query('DELETE FROM event_registration_dietary WHERE id = 2');
        await runner.query('UPDATE events SET allow_diet_comment = 1');
        await expectPreservingRefusal(() => migration.down(runner));
        await runner.query('UPDATE events SET allow_diet_comment = 0');
        await migration.down(runner);
        expect(await runner.query('SELECT * FROM event_registration_dietary')).toEqual([{id: 1, choice: 'MEAT', payload: 'retained meal'}]);
        expect(await runner.hasColumn('events', 'allow_diet_comment')).toBe(false);
        expect((await physicalColumn('event_registration_dietary', 'choice')).type).not.toContain('COMMENT');
    }));

    /** Introduce NIGHTS and refuse byte-exact saved use before contracting the distribution enum. */
    it('extends the distribution enum and refuses nights before any driver-dependent contraction', withIntegrationDatabaseFixture(async () => {
        await runner.query(`CREATE TABLE event_invoice_pools (id int PRIMARY KEY,
            distribution_method enum('EQUAL','TIME_BASED') NOT NULL DEFAULT 'EQUAL', amount decimal(10,2))`);
        await runner.query("INSERT INTO event_invoice_pools VALUES (1, 'EQUAL', 10.50), (2, 'TIME_BASED', 12.75)");
        const migration = new AddNightBasedInvoiceDist1785039317554();
        await migration.up(runner);
        await migration.up(runner);
        await runner.query("INSERT INTO event_invoice_pools VALUES (3, 'NIGHTS', 15.25)");
        await expectPreservingRefusal(() => migration.down(runner));
        expect(await runner.query('SELECT * FROM event_invoice_pools WHERE id = 3')).toEqual([{id: 3, distribution_method: 'NIGHTS', amount: '15.25'}]);
        await runner.query('DELETE FROM event_invoice_pools WHERE id = 3');
        await migration.down(runner);
        expect(await runner.query('SELECT * FROM event_invoice_pools ORDER BY id')).toEqual([
            {id: 1, distribution_method: 'EQUAL', amount: '10.50'}, {id: 2, distribution_method: 'TIME_BASED', amount: '12.75'},
        ]);
    }));

    /**
     * Retain unrelated tables/Activity state while exercising the approved historical exception that drops saved
     * Event registration flags.
     */
    it('removes only Event registration settings on rollback and preserves unrelated data through retries', withIntegrationDatabaseFixture(async () => {
        await runner.query(`CREATE TABLE events (id int PRIMARY KEY, payload varchar(50),
            retained_setting tinyint NOT NULL DEFAULT 1)`);
        await runner.query("INSERT INTO events VALUES (1, 'retained event', 1), (2, 'second event', 0)");
        await runner.query(`CREATE TABLE activity_plans (id int PRIMARY KEY, payload varchar(50),
            allow_overfill_after_full tinyint NOT NULL DEFAULT 0)`);
        await runner.query("INSERT INTO activity_plans VALUES (1, 'retained activity', 1), (2, 'second activity', 0)");

        // The former misspelled target is unrelated storage. Its identically named
        // columns and saved values must survive every upgrade and rollback below.
        await runner.query(`CREATE TABLE evente (id int PRIMARY KEY, payload varchar(50),
            allow_reg_date_update tinyint NOT NULL DEFAULT 0,
            allow_reg_cancel tinyint NOT NULL DEFAULT 0,
            allow_reg_diet_update tinyint NOT NULL DEFAULT 0)`);
        await runner.query("INSERT INTO evente VALUES (1, 'unrelated sentinel', 7, 8, 9)");
        const before = await snapshotMigrationDatabase(runner);
        const migration = new AddRegistrationDeadlineSettings1786335515684();
        await migration.up(runner);
        expect(await runner.query('SELECT * FROM events ORDER BY id')).toEqual([
            {id: 1, payload: 'retained event', retained_setting: 1,
                allow_reg_date_update: 0, allow_reg_cancel: 0, allow_reg_diet_update: 0},
            {id: 2, payload: 'second event', retained_setting: 0,
                allow_reg_date_update: 0, allow_reg_cancel: 0, allow_reg_diet_update: 0},
        ]);
        const defaults = await snapshotMigrationDatabase(runner);
        await runner.query(`UPDATE events SET allow_reg_date_update = 1,
            allow_reg_cancel = 1, allow_reg_diet_update = 1 WHERE id = 1`);
        expect(await runner.query(`SELECT allow_reg_date_update, allow_reg_cancel,
            allow_reg_diet_update FROM events WHERE id = 1`)).toEqual([
            {allow_reg_date_update: 1, allow_reg_cancel: 1, allow_reg_diet_update: 1},
        ]);
        const configured = await snapshotMigrationDatabase(runner);
        await migration.up(runner);
        expect(await snapshotMigrationDatabase(runner)).toEqual(configured);

        await migration.down(runner);
        for (const column of ['allow_reg_date_update', 'allow_reg_cancel', 'allow_reg_diet_update']) {
            expect(await runner.hasColumn('events', column)).toBe(false);
        }
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        await migration.down(runner);
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);

        // Explicit rollback discards the configured flags as approved. Upgrading
        // again recreates default settings while retaining all original rows/schema.
        await migration.up(runner);
        expect(await snapshotMigrationDatabase(runner)).toEqual(defaults);
        await migration.down(runner);
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    }));

    /**
     * Refuse saved review/correction evidence before mutation and reverse only representable untouched invoice
     * states.
     */
    it('refuses invoice review evidence before mutation and permits the unchanged historical states', withIntegrationDatabaseFixture(async () => {
        await runner.query(`CREATE TABLE event_invoices (id int PRIMARY KEY, amount decimal(10,2),
            status enum('NEW','APPROVED','CLOSED') NOT NULL DEFAULT 'NEW')`);
        await runner.query("INSERT INTO event_invoices VALUES (1, 10.50, 'APPROVED')");
        const migration = new AddInvoiceReviewHistory1787875200000();
        await migration.up(runner);
        await runner.query(`INSERT INTO event_invoices (id, amount, status, corrected_amount, corrected_description, rejection_reason)
            VALUES (2, 12.75, 'REJECTED', 11.25, 'saved correction', 'saved reason')`);
        const after = await snapshotMigrationDatabase(runner);
        await migration.up(runner);
        expect(await snapshotMigrationDatabase(runner)).toEqual(after);
        await expectPreservingRefusal(() => migration.down(runner));

        // Independently protect correction evidence on an otherwise representable invoice status.
        await runner.query("UPDATE event_invoices SET status = 'APPROVED' WHERE id = 2");
        await expectPreservingRefusal(() => migration.down(runner));
        await runner.query('DELETE FROM event_invoices WHERE id = 2');
        await migration.down(runner);
        expect(await runner.query('SELECT * FROM event_invoices ORDER BY id')).toEqual([
            {id: 1, amount: '10.50', status: 'APPROVED'},
        ]);
        expect(await runner.hasColumn('event_invoices', 'corrected_amount')).toBe(false);
    }));

    /**
     * Introduce factors/recalculation markers without rewriting shares or paid evidence, then test independent
     * configured-factor reversal refusal.
     */
    it('introduces financial factors on their actual predecessor without rewriting shares or paid markers', withIntegrationDatabaseFixture(async () => {
        await runner.query("CREATE TABLE event_invoice_pools (id int PRIMARY KEY, status enum('OPEN','CLOSED') NOT NULL, payload varchar(50))");
        await runner.query('CREATE TABLE event_invoice_assignments (id int PRIMARY KEY, pool_id int, payload varchar(50))');
        await runner.query('CREATE TABLE event_invoice_shares (id int PRIMARY KEY, pool_id int, share_amount decimal(10,2), is_paid tinyint)');
        await runner.query("INSERT INTO event_invoice_pools VALUES (1, 'CLOSED', 'retained pool'), (2, 'OPEN', 'uncalculated pool')");
        await runner.query("INSERT INTO event_invoice_assignments VALUES (3, 1, 'retained assignment')");
        await runner.query('INSERT INTO event_invoice_shares VALUES (7, 1, 12.75, 1), (8, 1, 3.25, 0)');
        const shares = await runner.query('SELECT * FROM event_invoice_shares ORDER BY id');
        const migration = new AddInvoicePoolFactors1789344000000();
        await migration.up(runner);
        expect(await runner.query('SELECT id, status, calculation_revision, needs_recalculation FROM event_invoice_pools ORDER BY id')).toEqual([
            {id: 1, status: 'CLOSED', calculation_revision: 0, needs_recalculation: 1},
            {id: 2, status: 'OPEN', calculation_revision: 0, needs_recalculation: 0},
        ]);
        expect(await runner.query('SELECT id, factor, payload FROM event_invoice_assignments')).toEqual([
            {id: 3, factor: '1.0000', payload: 'retained assignment'},
        ]);
        const introduced = await snapshotMigrationDatabase(runner);
        await migration.up(runner);
        expect(await snapshotMigrationDatabase(runner)).toEqual(introduced);
        expect(await runner.query('SELECT * FROM event_invoice_shares ORDER BY id')).toEqual(shares);
        await expectPreservingRefusal(() => migration.down(runner));

        // A never-calculated default pool is a separate admitted control; no meaningful financial evidence is reset.
        await runner.query('DELETE FROM event_invoice_pools WHERE id = 1');
        await runner.query('UPDATE event_invoice_assignments SET factor = 1.5');
        await expectPreservingRefusal(() => migration.down(runner));
        await runner.query('DELETE FROM event_invoice_assignments');
        await migration.down(runner);
        expect(await runner.query('SELECT * FROM event_invoice_pools')).toEqual([{id: 2, status: 'OPEN', payload: 'uncalculated pool'}]);
        expect(await runner.query('SELECT * FROM event_invoice_shares ORDER BY id')).toEqual(shares);
    }));

    /**
     * Compare introduced settlement defaults with the predecessor and refuse each independent saved credit,
     * preference or calculation snapshot.
     */
    it('introduces settlement defaults from an actual predecessor and refuses each retained credit or preference', withIntegrationDatabaseFixture(async () => {
        await runner.query('CREATE TABLE event_invoice_pools (id int PRIMARY KEY, payload varchar(50))');
        await runner.query('CREATE TABLE event_invoice_shares (id int PRIMARY KEY, share_amount decimal(10,2), is_paid tinyint)');
        await runner.query("INSERT INTO event_invoice_pools VALUES (1, 'retained pool')");
        await runner.query('INSERT INTO event_invoice_shares VALUES (7, 12.75, 1), (8, 3.25, 0)');
        const predecessor = await snapshotMigrationDatabase(runner);
        const migration = new AddInvoiceSettlementSnapshots1789430400000();
        await migration.up(runner);
        expect(await runner.query('SELECT * FROM event_invoice_pools')).toEqual([
            {id: 1, payload: 'retained pool', send_calculation_emails: 1, calculation_snapshot: null},
        ]);
        expect(await runner.query('SELECT * FROM event_invoice_shares ORDER BY id')).toEqual([
            {id: 7, share_amount: '12.75', is_paid: 1, payment_credit_amount: '0.00'},
            {id: 8, share_amount: '3.25', is_paid: 0, payment_credit_amount: '0.00'},
        ]);
        const introduced = await snapshotMigrationDatabase(runner);
        await migration.up(runner);
        expect(await snapshotMigrationDatabase(runner)).toEqual(introduced);
        await migration.down(runner);
        expect(await snapshotMigrationDatabase(runner)).toEqual(predecessor);
        await migration.up(runner);

        // Each independent retiring owner must stop the complete rollback before the first pool-column drop.
        await runner.query('UPDATE event_invoice_shares SET payment_credit_amount = 3.25 WHERE id = 8');
        await expectPreservingRefusal(() => migration.down(runner));
        await runner.query('DELETE FROM event_invoice_shares WHERE id = 8');
        await runner.query('UPDATE event_invoice_pools SET send_calculation_emails = 0');
        await expectPreservingRefusal(() => migration.down(runner));
        await runner.query("INSERT INTO event_invoice_pools VALUES (2, 'saved snapshot', 1, '{}')");
        await runner.query('DELETE FROM event_invoice_pools WHERE id = 1');
        await expectPreservingRefusal(() => migration.down(runner));
    }));

    /**
     * Preserve introduced rounding/recalculation revision semantics on retry and refuse retained rounding choices
     * before default-only reversal.
     */
    it('retains rounding choices and admits only the reconstructible introduction default', withIntegrationDatabaseFixture(async () => {
        await runner.query(`CREATE TABLE event_invoice_pools (id int PRIMARY KEY, status enum('OPEN','CLOSED'),
            needs_recalculation tinyint NOT NULL DEFAULT 0, calculation_revision int NOT NULL DEFAULT 0)`);
        await runner.query("INSERT INTO event_invoice_pools VALUES (1, 'CLOSED', 0, 4), (2, 'OPEN', 0, 0)");
        const migration = new AddInvoiceShareRounding1789516800000();
        await migration.up(runner);
        expect(await runner.query('SELECT * FROM event_invoice_pools ORDER BY id')).toEqual([
            {id: 1, status: 'CLOSED', needs_recalculation: 1, calculation_revision: 5, round_up_shares: 1},
            {id: 2, status: 'OPEN', needs_recalculation: 0, calculation_revision: 0, round_up_shares: 1},
        ]);
        const introduced = await snapshotMigrationDatabase(runner);
        await migration.up(runner);
        expect(await snapshotMigrationDatabase(runner)).toEqual(introduced);
        await runner.query('UPDATE event_invoice_pools SET round_up_shares = 0 WHERE id = 1');
        await expectPreservingRefusal(() => migration.down(runner));
        await runner.query('DELETE FROM event_invoice_pools WHERE id = 1');
        await migration.down(runner);
        expect(await runner.query('SELECT * FROM event_invoice_pools')).toEqual([
            {id: 2, status: 'OPEN', needs_recalculation: 0, calculation_revision: 0},
        ]);
    }));

    /**
     * Require exact enum/tracking evidence during reversal instead of accepting collation aliases or coercing
     * nullable timestamps.
     */
    it('refuses collation aliases and nullable tracking evidence instead of coercing them during downgrade', withIntegrationDatabaseFixture(async () => {
        await runner.query('CREATE TABLE event_invoice_pools (id int PRIMARY KEY, distribution_method varchar(20) COLLATE utf8mb4_general_ci) CHARACTER SET utf8mb4');
        await runner.query("INSERT INTO event_invoice_pools VALUES (1, 'equal')");
        await expectPreservingRefusal(() => new AddNightBasedInvoiceDist1785039317554().down(runner));
        await runner.query('CREATE TABLE users (id int PRIMARY KEY, created_at timestamp(6) NULL)');
        await runner.query('INSERT INTO users VALUES (1, NULL)');
        await expectPreservingRefusal(() => new UpdateTracking1785614240136().down(runner));
    }));

    /**
     * Retain all tracking timestamps/microseconds through upgrade/retry and admit reversal only after the fixture
     * explicitly empties affected owners.
     */
    it('retains every tracking timestamp, refuses populated evidence, and reverses only empty tracking owners', withIntegrationDatabaseFixture(async () => {
        const both = ['guests', 'users', 'drivers_items', 'drivers_assignments', 'drivers_lists', 'packing_items',
            'packing_assignments', 'packing_lists', 'event_reg_links', 'events', 'activity_slots',
            'activity_assignment_recommendations', 'activity_plan_requirement_overrides', 'activity_plan_text_fields',
            'activity_plans', 'activity_assignment_roles', 'event_invoice_pools', 'event_invoices',
            'entity_admin_assignments', 'survey_responses', 'survey_combinations', 'surveys'];
        const createdOnly = ['event_registrations', 'activity_assignments', 'event_invoice_shares',
            'event_invoice_surcharges', 'event_invoice_assignments', 'event_pool_takeovers'];
        const absent = ['event_registration_dietary', 'activity_slot_role', 'activity_plan_requirements', 'activity_roles', 'entity_permissions'];
        const nullable = new Set(['drivers_lists.created_at', 'packing_lists.created_at', 'activity_assignments.created_at',
            ...['activity_slots', 'activity_plan_requirement_overrides',
                'activity_plan_text_fields', 'activity_plans', 'activity_assignment_roles'].flatMap(table => [`${table}.created_at`, `${table}.updated_at`])]);
        const original = new Map<string, unknown>();

        // Model the preceding timestamp definitions explicitly; entity synchronization
        // would conceal whether the historical ALTER statements actually work.
        for (const table of [...both, ...createdOnly, ...absent]) {
            const fields = both.includes(table) ? ['created_at', 'updated_at'] : createdOnly.includes(table) ? ['created_at'] : [];
            const definitions = fields.map(field => `\`${field}\` timestamp(0) ${nullable.has(`${table}.${field}`) ? 'NULL' : 'NOT NULL'} DEFAULT CURRENT_TIMESTAMP()`);
            await runner.query(`CREATE TABLE \`${table}\` (id int PRIMARY KEY, payload varchar(50)${definitions.length ? ', ' + definitions.join(', ') : ''})`);
            const values = fields.map(() => "'2020-01-02 03:04:05'");
            await runner.query(`INSERT INTO \`${table}\` VALUES (1, 'retained ${table}'${values.length ? ', ' + values.join(', ') : ''})`);
            original.set(table, await runner.query(`SELECT id, payload${fields.length ? ', ' + fields.join(', ') : ''} FROM \`${table}\``));
        }
        const before = await snapshotMigrationDatabase(runner);
        const migration = new UpdateTracking1785614240136();
        await migration.up(runner);

        // Retry must retain real six-digit evidence, not merely replay ALTERs on
        // zero-fraction values that a lossy implementation could reproduce.
        await runner.query("UPDATE `users` SET created_at = '2020-01-02 03:04:05.123456', updated_at = '2020-01-02 03:04:05.654321' WHERE id = 1");
        await migration.up(runner);
        expect(await runner.query('SELECT CAST(created_at AS CHAR) AS created, CAST(updated_at AS CHAR) AS updated FROM `users` WHERE id = 1'))
            .toEqual([{created: '2020-01-02 03:04:05.123456', updated: '2020-01-02 03:04:05.654321'}]);

        // The older precision cannot represent these microseconds; refusal must occur before the first earlier-table ALTER.
        await expectPreservingRefusal(() => migration.down(runner));
        for (const table of [...both, ...createdOnly, ...absent]) {
            const fields = both.includes(table) ? ['created_at', 'updated_at'] : createdOnly.includes(table) ? ['created_at'] : [];
            if (table !== 'users') expect(await runner.query(`SELECT id, payload${fields.length ? ', ' + fields.join(', ') : ''} FROM \`${table}\``)).toEqual(original.get(table));
            expect(Number((await physicalColumn(table, 'created_at')).fractionalDigits)).toBe(6);
        }

        // Removing the fractional fixture alone still leaves real timestamps in retiring columns, which must also refuse.
        await runner.query('DELETE FROM users');
        await expectPreservingRefusal(() => migration.down(runner));

        // A separate empty-owner control restores the complete predecessor schema, without nulling or rounding saved evidence.
        for (const table of [...both, ...createdOnly, ...absent]) await runner.query(`DELETE FROM \`${table}\``);
        await migration.down(runner);
        expect(await snapshotMigrationDatabase(runner)).toEqual(before.map(table => ({...table, rows: []})));
    }), 120_000);
});
