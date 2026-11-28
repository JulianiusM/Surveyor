/**
 * Verifies predecessor conversion's read-only checks, O1 cleanup, R12 retirement and TypeORM execution boundary.
 * Real guarded MySQL/MariaDB schemas provide masks, current source relations and
 * target physical storage. Only the explicit write preparation deletes verified orphans.
 */

import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtemp, readFile, rmdir, unlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import type {QueryRunner} from 'typeorm';
import type {MigrationSessionSettingRow, MigrationSqlEngine} from '../../src/types/server/MigrationTypes';
import type {PermissionPair} from '../../src/types/server/PermissionTypes';
import type {CombEntityType} from '../../src/types/shared/UtilityTypes';
import type {TestValueCallback, TestValueFactory} from '../../src/types/tests/TestTypes';
import type {TestForeignKeyIndexListingDifference, TestNativeMigrationHistoryRow, TestReleasedPermissionCheckpoint} from '../../src/types/tests/TestMigrationTypes';
import {ENTITY_ITEMS} from '../../src/common/lib/entityIdentity';
import {DataSource} from 'typeorm';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {AppDataSource as OperatorDataSource} from '../../migrationDataSource';
import {migrations} from '../../src/backend/modules/database/__index__';
import {CanonicalUuidPermissionStorage1794787200000} from '../../src/backend/migrations/1794787200000-CanonicalUuidPermissionStorage';
import {AddPermissionLinkConfirmation1794960000000} from '../../src/backend/migrations/1794960000000-AddPermissionLinkConfirmation';
import {EstablishBaseline1790985600001} from '../../src/backend/migrations/1790985600001-EstablishBaseline';
import baselineSchema from '../../src/backend/migrations/1790985600001-EstablishBaseline/schema.json';
import {
    ConvertPermissions1795564800000, mapPermissionConversionMask, preflightLegacyPermissionConversion,
    prepareLegacyPermissionConversionForWrite, writeLegacyPermissionConversion,
} from '../../src/backend/migrations/1795564800000-ConvertPermissions';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PERMISSION_STORAGE_TABLES} from '../../src/backend/modules/database/utils/migrations/permissionSchema';
import {ActivityAssignment} from '../../src/backend/modules/database/entities/activity/ActivityAssignment';
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import {DriversAssignment} from '../../src/backend/modules/database/entities/drivers/DriversAssignment';
import {DriversItem} from '../../src/backend/modules/database/entities/drivers/DriversItem';
import {DriversList} from '../../src/backend/modules/database/entities/drivers/DriversList';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import {PermissionAudiencePolicy} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {preparedPermissionsAllow} from '../../src/backend/modules/permissions/evaluation/compilation';
import {getPreparedPermissionsOnManager} from '../../src/backend/modules/permissions/evaluation/evaluator';
import {createActivitySlotEntity, createDriversItemEntity, createPackingItemEntity} from '../factories/integrationEntityFactory';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {EntityAdminAssignment, EntityPermissions} from '../fixtures/permissions/predecessorEntities';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {snapshotMigrationDatabase} from '../support/migrationSnapshot';
import {withPermissionIdentityMigrationEvidence} from '../support/permissionIdentityStorage';
import {
    clearIntegrationDatabaseRows, closeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    initializeIntegrationDatabase, withIntegrationDatabaseFixture,
} from '../support/database';
import {
    createPredecessorPermissionTables, dropPredecessorPermissionTables, openPredecessorPermissionDataSource,
} from '../support/predecessorPermissionDatabase';

let runner: QueryRunner;
let predecessor: DataSource;
const predecessorTables = ['entity_permissions', 'entity_admin_assignments'];
const completeEventSettings = 4 | 8 | 256;
const manageEventRegistrations = 512;
const registerForEvent = 4096;
const baselineHistoryNames = [
    'AddCheckSlotRoleTrigger1752829591073',
    'AddHeaderImgs1783180919744',
    'AddDietaryComment1784007497812',
    'AddNightBasedInvoiceDist1785039317554',
    'AddItemOwners1785163809347',
    'AddProfiles1785610467095',
    'UpdateTracking1785614240136',
    'UpdateCheckSlotRoleTrigger1785689525000',
    'AddRegistrationDeadlineSettings1786335515684',
    'AddActivityPlanStayRequirements1787688000000',
    'AddActivityPlanExternalAssignees1787688100000',
    'AddInvoiceReviewHistory1787875200000',
    'AddActivityRecommendationOperations1788134500000',
    'AddActivityRecommendationReviewState1788134600000',
    'AddInvoicePoolFactors1789344000000',
    'AddInvoiceSettlementSnapshots1789430400000',
    'AddInvoiceShareRounding1789516800000',
    'AddOrganizerInvoices1789603200000',
    'AddInvoiceRetraction1789689600000',
    'IncreaseFreeTextLimits1789776000000',
    'AddEntityArchival1789862400000',
    'AddInvoicePoolOrganizerOnlyState1790985600000',
];
const baselineSequence = [
    'EstablishBaseline1790985600001',
    'CascadeActivityRoleDependents1792886400000',
    'AddInvoiceProofFiles1793059200000',
    'AddActivityRecommendationPairing1793232000000',
    'CanonicalUuidPermissionStorage1794787200000',
    'AddPermissionLinkConfirmation1794960000000',
    'ConvertPermissions1795564800000',
];
const releasedForeignKeyNames = {
    FK_487542ca22392fac8a66a0546d7: 'fk_activity_recommendation_source_item',
    FK_5d82b50b7f07edbcc8ea63c60f7: 'fk_activity_plan_stay_requirement_plan',
    FK_14e769a9bc62ee5a809566dc0c3: 'FK_entity_visibility_profile',
};

/** Read a pinned test-only release fixture and check its provenance before executing the captured DDL. */
async function readReleasedCheckpoint(type: MigrationSqlEngine): Promise<TestReleasedPermissionCheckpoint> {
    const path = join(__dirname, '../fixtures/permissions', `baseline-${type}.json`);
    const released: TestReleasedPermissionCheckpoint = JSON.parse(await readFile(path, 'utf8'));
    expect(released).toMatchObject({commit: '3590f85ffca4a933679f8393bf3d6bbbc3258650', typeorm: '1.1.0', engine: type});
    expect(released.tableDdl).toHaveLength(37);
    return released;
}

/** Reconstruct the released schema from independent captures and the reviewed installed DDL differences. */
async function installReleasedCheckpoint(released: TestReleasedPermissionCheckpoint): Promise<void> {
    for (const statement of released.tableDdl) {
        let definition = statement;

        // Preserve the actual shipped constraint identities and required stay-to-plan relationship.
        for (const [generated, published] of Object.entries(releasedForeignKeyNames)) definition = definition.replaceAll(generated, published);
        if (definition.startsWith('CREATE TABLE `activity_plan_stay_requirements`')) {
            definition = definition.replace(/(^\s*`entity_id` .+?) DEFAULT NULL,/mu, '$1 NOT NULL,');
        }
        if (released.engine === 'mysql') {
            definition = definition.replace('DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
                'DEFAULT CHARSET=utf8mb3 COLLATE=utf8mb3_general_ci');
        }
        await runner.query(definition);
    }
    await runner.query(released.triggerDdl);
}

/** Seed the 22 identities from the pinned tag in a disposable native ledger. */
async function seedRepresentativeBaselineHistory(reference: DataSource): Promise<TestNativeMigrationHistoryRow[]> {
    expect(await reference.showMigrations()).toBe(false);

    // These rows represent a completed release fixture. This test does not replay the published migrations.
    for (const name of baselineHistoryNames) {
        await runner.query('INSERT INTO migrations (`timestamp`, name) VALUES (?, ?)', [Number(name.slice(-13)), name]);
    }
    const history = await readNativeFixtureHistory();
    expect(history.map(entry => entry.name)).toEqual(baselineHistoryNames);
    return history;
}

/** Read native fixture history in record order, preserving the original IDs and timestamp values. */
function readNativeFixtureHistory(): Promise<TestNativeMigrationHistoryRow[]> {
    return runner.query('SELECT id, CAST(`timestamp` AS CHAR) AS timestamp, name FROM migrations ORDER BY id');
}

/** Revert each active migration individually and compare the native ledger after every command. */
async function revertNativeSequence(source: DataSource, applied: TestNativeMigrationHistoryRow[], floor: number): Promise<void> {
    for (let remaining = applied.length - 1; remaining >= floor; remaining--) {
        await source.undoLastMigration();
        expect(await readNativeFixtureHistory()).toEqual(applied.slice(0, remaining));
    }
}

/** Verify the current table retains the real release's required plan reference and cascading actions. */
async function expectReleasedStayReference(): Promise<void> {
    const [column] = await runner.query(`SELECT IS_NULLABLE AS nullable FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'activity_plan_stay_requirements' AND COLUMN_NAME = 'entity_id'`);
    expect(column).toEqual({nullable: 'NO'});
    const [table] = await runner.query('SHOW CREATE TABLE activity_plan_stay_requirements');
    expect(table['Create Table']).toContain('CONSTRAINT `fk_activity_plan_stay_requirement_plan` FOREIGN KEY (`entity_id`) '
        + 'REFERENCES `activity_plans` (`id`) ON DELETE CASCADE ON UPDATE CASCADE');
}

/**
 * Seed a genuine legacy relationship, two broad audience inputs and a named header.
 * Its stored owner, file and timestamps are independently read back during assertions.
 */
async function seedLegacySources(packingId = randomUUID()) {
    const owner = await persistIntegrationProfile();
    const recipient = await persistIntegrationProfile();
    const event = await AppDataSource.getRepository(Event).save({
        id: randomUUID(), owner: {id: owner.id}, title: 'Legacy Event', startDate: '2027-06-01', endDate: '2027-06-03',
    });
    const child = await AppDataSource.getRepository(PackingList).save({
        id: packingId, owner: {id: recipient.id}, event: {id: event.id},
        title: 'Legacy Packing', headerImg: 'uploads/headerImgs/retained.png',
    });
    await predecessor.getRepository(EntityPermissions).save([
        {id: 10, entityType: 'packing', entityId: child.id, audience: 'public', perms: 8192},
        {id: 11, entityType: 'packing', entityId: child.id, audience: 'guest', perms: 262144},
        {id: 12, entityType: 'packing', entityId: child.id, audience: 'participant', perms: 1},
    ]);
    await predecessor.getRepository(EntityAdminAssignment).save({
        id: 15, entityType: 'packing', entityId: child.id, profile: {id: recipient.id}, createdBy: 42, perms: 0,
    });
    return {owner, recipient, event, child};
}

/** Seed the same retained item and the exact typed absence fixtures for each independent O1 proof. */
async function seedOrphanCleanupSources() {
    const {owner, recipient, child} = await seedLegacySources('86749baf-7fc4-4d20-b1fc-717e4cadad8c');
    const legacy = predecessor.getRepository(EntityPermissions);
    const personal = predecessor.getRepository(EntityAdminAssignment);
    const item = await AppDataSource.getRepository(PackingItem).save(Object.assign(
        createPackingItemEntity({entity: child, profile: owner}), {id: '6e1e887b-0864-43ba-9c4b-38c557a7db57'}));
    await legacy.save({id: 20, entityType: 'packingItem', entityId: item.id, audience: 'guest', perms: 2147483648});
    const types = ['event', 'packing', 'drivers', 'activity', 'packingItem', 'driversItem', 'activitySlot'] as const;
    const missing = types.map((entityType, index) => ({id: 30 + index, entityType,
        entityId: entityType === 'packingItem' ? child.id : randomUUID(), audience: 'public' as const, perms: 8192}));

    /** Persist both legacy families only when the case has finished its pristine read. */
    async function insertOrphans(): Promise<void> {
        await legacy.save(missing);
        await personal.save({id: 30, entityType: 'driversItem', entityId: missing[5].entityId,
            profile: {id: recipient.id}, createdBy: 42, perms: 1});
    }
    return {owner, recipient, child, item, legacy, personal, missing, insertOrphans};
}

/** Read the small O1 refusal fixture's two legacy families and actual receiving state on the supplied runner. */
async function readOrphanRefusalEvidence(queryRunner: QueryRunner) {
    const targets = PERMISSION_STORAGE_TABLES.map(name => queryRunner.connection.driver.escape(name));
    const counts = targets.map(table => `(SELECT COUNT(*) FROM ${table}) AS ${table}`).join(', ');
    const [receivingCounts] = await queryRunner.query(`SELECT ${counts}`);
    const audience = await queryRunner.query('SELECT * FROM entity_permissions ORDER BY id');
    const personal = await queryRunner.query('SELECT * FROM entity_admin_assignments ORDER BY id');
    const authoredTargets = await queryRunner.manager.getRepository(PermissionAudiencePolicy).find({order: {id: 'ASC'}});
    return {audience, personal, receivingCounts, authoredTargets};
}

/** Hold an actual TypeORM migration transaction and retain it until the exact preflight result settles. */
async function preflight() {
    await runner.startTransaction();
    try {
        return await preflightLegacyPermissionConversion(runner);
    } finally {
        await runner.rollbackTransaction();
    }
}

/** Observe only the prepared writer's DML on a fresh fixture transaction, without asserting executor behavior here. */
async function runObservedConversion(afterQuery?: TestValueCallback<string, void>): Promise<void> {
    const createRunner = AppDataSource.createQueryRunner.bind(AppDataSource);
    const observed = vi.spyOn(AppDataSource, 'createQueryRunner').mockImplementation(mode => {
        const conversionRunner = createRunner(mode);
        const execute: QueryRunner['query'] = conversionRunner.query.bind(conversionRunner);
        vi.spyOn(conversionRunner, 'query').mockImplementation(async (sql, values, structured?: true) => {

            // A history query or implicitly committing DDL must fail before touching either schema or data.
            if (/\bmigrations\b/iu.test(sql) || values?.includes('migrations') || /^\s*(?:CREATE|ALTER|DROP|TRUNCATE|RENAME)\b/iu.test(sql)) {
                throw new Error('Conversion attempted migration history access or DDL');
            }
            const result = structured ? await execute(sql, values, true) : await execute(sql, values);
            afterQuery?.(sql);
            return result;
        });
        return conversionRunner;
    });
    try {
        await AppDataSource.transaction(async manager => {
            const selected = manager.queryRunner!;
            await writeLegacyPermissionConversion(selected, await preflightLegacyPermissionConversion(selected));
        });
    } finally {
        observed.mockRestore();
    }
}

/** Prepare the baseline comparison without moving any clause other than a named foreign-key backing index. */
function orderForeignKeyBackingIndexes(definition: string) {
    const rawLines = definition.split('\n');
    const constraintNames = new Set(rawLines.flatMap(line => {
        const name = /^\s*CONSTRAINT `([^`]+)` FOREIGN KEY /u.exec(line)?.[1];
        return name === undefined ? [] : [name];
    }));

    // Keep the complete ordinary KEY declarations and their original positions. Other clauses stay untouched.
    const positions = rawLines.flatMap((line, position) => {
        const name = /^\s*KEY `([^`]+)` \(/u.exec(line)?.[1];
        return name !== undefined && constraintNames.has(name) ? [position] : [];
    });
    const declarations = positions.map(position => rawLines[position]!).sort();
    const ordered = [...rawLines];
    positions.forEach((position, index) => { ordered[position] = declarations[index]!; });
    return {rawLines, positions, definition: ordered.join('\n')};
}

/** Align matched independent declarations while preserving every clause and the remaining positions. */
function orderTableClauses(definition: string, selector: RegExp): string {
    const lines = definition.split('\n');
    const positions = lines.flatMap((line, position) => selector.test(line) ? [position] : []);
    const ordered = positions.map(position => lines[position]!.replace(/,$/u, '')).sort();

    // A comma belongs to the clause position, even for a table whose final clause is a column.
    positions.forEach((position, index) => {
        lines[position] = ordered[index]! + (lines[position]!.endsWith(',') ? ',' : '');
    });
    return lines.join('\n');
}

/** Apply known released/synchronized aliases for equivalent SQL definitions while preserving FK columns and actions. */
function compareReleasedDefinitions(definition: string): string {
    for (const [generated, published] of Object.entries(releasedForeignKeyNames)) definition = definition.replaceAll(generated, published);
    if (definition.startsWith('CREATE TABLE `activity_plan_stay_requirements`')) {
        // The migration must preserve the separately asserted required release relationship.
        definition = definition.replace(/(^\s*`entity_id` .+?) DEFAULT NULL,/mu, '$1 NOT NULL,');
    }

    // An installed schema retains its historical inherited encoding, including FK-compatible character columns.
    const comparable = definition
        .replace(/ (?:CHARACTER SET utf8mb[34] )?COLLATE (?:utf8mb3_general_ci|utf8mb4_unicode_ci)\b/gu, '')
        .replace(/DEFAULT CHARSET=utf8mb[34](?: COLLATE=(?:utf8mb3_general_ci|utf8mb4_unicode_ci))?$/u, 'DEFAULT CHARSET=utf8mb4')
        .replace(/\btinyint\(1\)/gu, 'tinyint');
    return orderTableClauses(comparable, /^\s*CONSTRAINT `[^`]+` FOREIGN KEY /u);
}

/** Report physical drift while identifying the native history and required Activity trigger separately. */
function compareSynchronizedSchemas(synchronized: Awaited<ReturnType<typeof snapshotMigrationDatabase>>,
    migrated: Awaited<ReturnType<typeof snapshotMigrationDatabase>>,
    {allowForeignKeyIndexReordering = false, allowColumnReordering = false, releasedDefinitions = false} = {}) {
    /** Strip the current row allocation and data from an independently read table snapshot. */
    function structure({name, definition, triggers}: (typeof synchronized)[number]) {
        const withoutAllocator = definition.replace(/\sAUTO_INCREMENT=\d+\b/u, '');
        const comparable = releasedDefinitions ? compareReleasedDefinitions(withoutAllocator) : withoutAllocator;
        return {name, definition: comparable, triggers};
    }

    /** Find unmatched occurrences without treating a reordering as a newly added clause. */
    function unmatched(clauses: readonly string[], other: readonly string[]): string[] {
        const remaining = [...other];
        return clauses.filter(clause => {
            const match = remaining.indexOf(clause);
            if (match < 0) return true;
            remaining.splice(match, 1);
            return false;
        });
    }

    const nativeHistory = migrated.find(table => table.name === 'migrations');
    expect(synchronized.some(table => table.name === 'migrations')).toBe(false);
    expect(nativeHistory?.rows).toBeDefined();

    const activityTriggerTable = 'activity_assignment_roles';
    const activityTrigger = migrated.find(table => table.name === activityTriggerTable)?.triggers.find(trigger => {
        const {name, event, timing} = JSON.parse(trigger);
        return name === 'trg_check_slot_role_limit' && event === 'INSERT' && timing === 'BEFORE';
    });
    expect(activityTrigger).toBeDefined();

    const expected = new Map(synchronized.map(table => [table.name, structure(table)]));
    const application = migrated.filter(table => table !== nativeHistory);
    const actual = new Map(application.map(table => [table.name, structure(table)]));
    const added = application.filter(table => !expected.has(table.name)).map(table => table.name);
    const removed = synchronized.filter(table => !actual.has(table.name)).map(table => table.name);
    const foreignKeyIndexListingDifferences = new Map<string, TestForeignKeyIndexListingDifference>();
    const changed = application.flatMap(table => {
        const before = expected.get(table.name);
        if (!before) return [];
        const after = actual.get(table.name)!;
        const beforeClauses = before.definition.split('\n').map(line => line.trim().replace(/,$/u, ''));
        const afterClauses = after.definition.split('\n').map(line => line.trim().replace(/,$/u, ''));
        const synchronizedOnly = unmatched(beforeClauses, afterClauses);
        const migratedOnly = unmatched(afterClauses, beforeClauses);
        /** Apply the approved column-order allowance only in the release witnesses. */
        function compareColumns(definition: string): string {
            return allowColumnReordering ? orderTableClauses(definition, /^\s*`[^`]+` /u) : definition;
        }
        let reordered = compareColumns(before.definition) !== compareColumns(after.definition)
            && !synchronizedOnly.length && !migratedOnly.length;
        if (reordered && allowForeignKeyIndexReordering) {
            const fromSync = orderForeignKeyBackingIndexes(before.definition);
            const fromUpgrade = orderForeignKeyBackingIndexes(after.definition);
            const samePositions = fromSync.positions.length === fromUpgrade.positions.length
                && fromSync.positions.every((position, index) => position === fromUpgrade.positions[index]);

            // Only permutations of complete, independently listed foreign-key indexes count as equal here.
            if (samePositions && compareColumns(fromSync.definition) === compareColumns(fromUpgrade.definition)) {
                reordered = false;
                const moved = fromSync.positions.filter(position => fromSync.rawLines[position] !== fromUpgrade.rawLines[position]);
                foreignKeyIndexListingDifferences.set(table.name, {
                    synchronized: moved.map(position => fromSync.rawLines[position]!),
                    migrated: moved.map(position => fromUpgrade.rawLines[position]!),
                });
            }
        }
        const synchronizedTriggers = unmatched(before.triggers, after.triggers);
        const migratedTriggers = unmatched(after.triggers, before.triggers)
            .filter(trigger => table.name !== activityTriggerTable || trigger !== activityTrigger);
        return reordered || synchronizedOnly.length || migratedOnly.length || synchronizedTriggers.length || migratedTriggers.length
            ? [{name: table.name, reordered, synchronizedOnly, migratedOnly, synchronizedTriggers, migratedTriggers}] : [];
    });
    const differences = {added, removed, changed};
    const typeOrmHistory = nativeHistory?.definition;
    const requiredActivityCapacityTrigger = activityTrigger && JSON.parse(activityTrigger);
    const report = {typeOrmHistory, requiredActivityCapacityTrigger, differences,
        ...(allowForeignKeyIndexReordering ? {foreignKeyIndexListingDifferences: Object.fromEntries(foreignKeyIndexListingDifferences)} : {})};
    console.info('Synchronized and migrated schema comparison:', JSON.stringify(report, null, 2));
    return differences;
}

/** Remove the native history created by this disposable case before the next fixture starts. */
async function removeFixtureMigrationHistory(): Promise<void> {
    if (await runner.hasTable('migrations')) await runner.query('DROP TABLE migrations');
}

/** Run only the first native migration on a verified disposable database and restore the suite's schema. */
async function withFreshBaselineFixture(action: TestValueCallback<DataSource, Promise<void>>): Promise<void> {
    const connection = AppDataSource.options;
    const {type, database} = connection;
    if ((type !== 'mariadb' && type !== 'mysql') || typeof database !== 'string' || !/test/i.test(database)
        || database !== process.env.TEST_DB_NAME || await runner.getCurrentDatabase() !== database) {
        throw new Error('Baseline retry requires the selected disposable database');
    }

    // Keep the suite connection as the schema owner and isolate the native executor in its own datasource.
    const native = new DataSource({...connection, migrations: [EstablishBaseline1790985600001],
        migrationsRun: false, migrationsTransactionMode: 'each', synchronize: false});
    try {
        await AppDataSource.dropDatabase();
        await native.initialize();
        await action(native);
    } finally {
        try {
            if (native.isInitialized) await native.destroy();
        } finally {
            await AppDataSource.synchronize(true);
        }
    }
}

/** Lose the result after real baseline DDL, then reconnect before the next native invocation. */
async function interruptBaselineAfter(source: DataSource, statement: RegExp, run: TestValueFactory<Promise<unknown>>,
    displaySetup: readonly string[] = []): Promise<void> {
    const fault = new Error('Lost the result of committed baseline DDL');
    const displayVariables = `SHOW SESSION VARIABLES
        WHERE Variable_name IN ('sql_mode', 'sql_quote_show_create', 'show_create_table_skip_secondary_engine', 'show_create_table_verbosity')`;
    const create = source.createQueryRunner.bind(source);
    const runners = vi.spyOn(source, 'createQueryRunner').mockImplementation(mode => {
        const executing = create(mode);
        const query = executing.query.bind(executing);
        let initialDisplay: unknown;

        /** Read exact session values independently of the server's row listing order. */
        async function readDisplay() {
            const settings: MigrationSessionSettingRow[] = await query(displayVariables);
            return Object.fromEntries(settings.map(row => [row.Variable_name, row.Value]));
        }

        // The server completes the DDL before the native executor sees the simulated interruption.
        vi.spyOn(executing, 'query').mockImplementation(async (sql, values, structured?: true) => {
            if (displaySetup.length && initialDisplay === undefined) {
                for (const setup of displaySetup) await query(setup);
                initialDisplay = await readDisplay();
            }
            const checkpoint = statement.test(sql);
            if (initialDisplay !== undefined && /^CREATE (?:TABLE `|TRIGGER )/u.test(sql)) {
                expect(await readDisplay()).toEqual(initialDisplay);
            }
            const result = structured ? await query(sql, values, true) : await query(sql, values);
            if (checkpoint) throw fault;
            return result;
        });
        return executing;
    });
    try {
        await expect(run()).rejects.toBe(fault);
    } finally {
        runners.mockRestore();
    }

    // Release the interrupted executor's connection so subsequent assertions are fresh native operations.
    await source.destroy();
    await source.initialize();
}

describe('read-only legacy permission conversion preparation', () => {
    /** Initialize once through the existing guarded test fixture, never an installed settings target. */
    beforeAll(async function openDisposableSchema() {
        await initializeIntegrationDatabase();
        predecessor = await openPredecessorPermissionDataSource();
        runner = AppDataSource.createQueryRunner();
        await runner.connect();
    }, 300_000);

    /** Drain a previous callback before clearing data through the test-only complete-schema owner. */
    beforeEach(async function clearDisposableRows() {
        await drainIntegrationDatabaseFixtures();
        await dropPredecessorPermissionTables(predecessor);
        await clearIntegrationDatabaseRows(runner);
        await createPredecessorPermissionTables(predecessor);
    });
    afterEach(drainIntegrationDatabaseFixtures);

    /** Wait for all actual DB work before releasing the migration runner and schema owner. */
    afterAll(async function releaseDisposableSchema() {
        await drainIntegrationDatabaseFixtures();
        try {
            if (runner && !runner.isReleased) await runner.release();
            if (predecessor?.isInitialized) await dropPredecessorPermissionTables(predecessor);
        } finally {
            try { if (predecessor?.isInitialized) await predecessor.destroy(); }
            finally { await closeIntegrationDatabase(); }
        }
    }, 300_000);

    /** Require the receiving Session schema before the read-only entry can admit a conversion. */
    it('[mysql] refuses read-only conversion preflight when Session storage is absent', withIntegrationDatabaseFixture(async function refusesUnreadySession() {
        const {child} = await seedLegacySources();
        const conversionTables = new Set<string>([...PERMISSION_STORAGE_TABLES, 'entity_permissions', 'entity_admin_assignments', 'session']);
        await runner.query('ALTER TABLE session RENAME COLUMN permission_link_confirmation TO fixture_confirmation');
        try {
            const before = await snapshotMigrationDatabase(runner, name => conversionTables.has(name));
            await expect(preflight()).rejects.toThrow('missing Session Permission Link confirmation column');
            expect(await snapshotMigrationDatabase(runner, name => conversionTables.has(name))).toEqual(before);
        } finally {
            await runner.query('ALTER TABLE session RENAME COLUMN fixture_confirmation TO permission_link_confirmation');
        }

        const ready = await preflight();
        const profile = ready.missingPolicies.find(row => row.root.id === child.id && row.audience === 'profile');
        expect(profile).toMatchObject({root: {type: 'packing', id: child.id}, sourceIds: [10, 11]});
    }));

    /** Compare directions, formats and target data without acquiring authority or rewriting a legacy row. */
    it('[mysql] prepares a finite broad-audience merge, named zero and existing Event selection', withIntegrationDatabaseFixture(async function preparesPolicies() {
        const {recipient, child} = await seedLegacySources();
        await runner.query("UPDATE entity_admin_assignments SET created_at = '2026-11-18 09:30:00.123456', updated_at = '2026-11-18 10:30:00.234567' WHERE id = 15");

        const result = await preflight();
        const profile = result.missingPolicies.find(row => row.root.id === child.id && row.audience === 'profile');
        expect(profile?.sourceIds).toEqual([10, 11]);
        expect(JSON.parse(profile!.canonical)).toEqual({version: 1, cells: [
            ['resource.read', 'use', 'allow'], ['description.read', 'use', 'allow'],
            ['participants.read', 'use', 'allow'], ['self.contribute', 'use', 'allow'],
            ['items.description.edit', 'use', 'allow'], ['items.own.manage', 'use', 'allow'],
        ]});
        expect(profile?.allow.toString('hex')).toBe('1111000101');
        expect(result.missingPolicies.find(row => row.profileId === recipient.id)).toMatchObject({
            id: 15, sourceIds: [15], createdBy: 42, createdAt: '2026-11-18 09:30:00.123456', updatedAt: '2026-11-18 10:30:00.234567',
            canonical: '{"version":1,"cells":[]}', allow: Buffer.alloc(0), deny: Buffer.alloc(0),
        });
        expect(result.missingAcceptances.map(({pair}) => pair)).toEqual([
            {capability: 'resource.title.edit', responsibility: 'use'},
        ]);

        // Neither the accepted-pair plan nor the compiled payload performs the actual authority switch.
        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).count()).toBe(0);
        expect(await AppDataSource.getRepository(PermissionPersonalPolicy).count()).toBe(0);
        expect(await AppDataSource.getRepository(PermissionAcceptance).count()).toBe(0);
        expect(await AppDataSource.getRepository(PackingList).findOneByOrFail({id: child.id}))
            .toMatchObject({headerImg: 'uploads/headerImgs/retained.png'});
        expect(result.plan.originals.map(row => [row.id, row.mask])).toEqual([[10, '8192'], [11, '262144'], [12, '1'], [15, '0']]);

        // Reproduce an exact target header without narrowing its stored timestamp precision or compiled bytes.
        await runner.query(`INSERT INTO permission_audience_policies
            (id, resource_type, resource_id, audience, created_at, updated_at, policy_json, policy_layout, policy_allow, policy_deny)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [profile!.id, profile!.root.type, profile!.root.id, profile!.audience,
            profile!.createdAt, profile!.updatedAt, profile!.canonical, profile!.layout, profile!.allow, profile!.deny]);
        await expect(preflight()).rejects.toThrow('incomplete normalized policy continuation');
        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).count()).toBe(1);

        // A complete exact target may deliberately keep no optional selections.
        for (const row of result.missingPolicies.filter(row => row !== profile)) {
            if (row.profileId) {
                await runner.query(`INSERT INTO permission_personal_policies
                    (id, resource_type, resource_id, profile_id, created_by, created_at, updated_at, policy_json, policy_layout, policy_allow, policy_deny)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [row.id, row.root.type, row.root.id, row.profileId,
                    row.createdBy, row.createdAt, row.updatedAt, row.canonical, row.layout, row.allow, row.deny]);
            } else {
                await runner.query(`INSERT INTO permission_audience_policies
                    (id, resource_type, resource_id, audience, created_at, updated_at, policy_json, policy_layout, policy_allow, policy_deny)
                    VALUES (?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP(6)), COALESCE(?, CURRENT_TIMESTAMP(6)), ?, ?, ?, ?)`,
                    [row.id, row.root.type, row.root.id, row.audience, row.createdAt, row.updatedAt, row.canonical, row.layout, row.allow, row.deny]);
            }
        }
        const populated = await preflight();
        expect(populated.missingPolicies).toEqual([]);
        expect(populated.plan.acceptances).toEqual([]);
        expect(populated.missingAcceptances).toEqual([]);
        expect(await AppDataSource.getRepository(PermissionAcceptance).count()).toBe(0);

        // An exactly admitted stored pair is retained in the whole plan without a second insert.
        await AppDataSource.getRepository(PermissionAcceptance).insert({resourceType: 'packing', resourceId: child.id,
            capability: 'resource.title.edit', responsibility: 'use'});
        const continued = await preflight();
        expect(continued.plan.acceptances).toEqual(result.plan.acceptances);
        expect(continued.missingAcceptances).toEqual([]);
        expect(await AppDataSource.getRepository(PermissionAcceptance).count()).toBe(1);
    }), 15_000);

    /** Convert both real source families without granting unrelated settings, responsibilities or inheritance. */
    it('prepares exact approved Event Uses on their original audience and named sources', withIntegrationDatabaseFixture(async function approvedEventGrants() {
        const {event, recipient} = await seedLegacySources();
        const audiences = predecessor.getRepository(EntityPermissions);
        const personal = predecessor.getRepository(EntityAdminAssignment);
        const publicMask = completeEventSettings | 8192 | 128 | 2 | 65536;
        await audiences.save([
            {id: 20, entityType: 'event', entityId: event.id, audience: 'public', perms: publicMask},
            {id: 21, entityType: 'event', entityId: event.id, audience: 'guest', perms: manageEventRegistrations | 32768},
            {id: 22, entityType: 'event', entityId: event.id, audience: 'authenticated', perms: registerForEvent},
            {id: 23, entityType: 'event', entityId: event.id, audience: 'participant', perms: manageEventRegistrations},
        ]);
        const namedMask = completeEventSettings | manageEventRegistrations | registerForEvent;
        await personal.save({id: 24, entityType: 'event', entityId: event.id, profile: {id: recipient.id}, createdBy: 42, perms: namedMask});

        const result = await preflight();
        expect(result.plan.eventLocationAndDateOmissionSources).toEqual([]);
        const policies = result.missingPolicies.filter(row => row.root.id === event.id);
        expect(policies.map(row => [row.id, row.audience, row.profileId, row.sourceIds, row.createdBy])).toEqual([
            [20, 'profile', null, [20, 21], null], [22, 'fullAccount', null, [22], null], [23, 'participant', null, [23], null],
            [24, null, recipient.id, [24], 42],
        ]);
        const profileCells: readonly (readonly string[])[] = JSON.parse(policies[0]!.canonical).cells;
        expect(profileCells).toEqual(expect.arrayContaining([
            ['resource.read', 'use', 'allow'], ['description.read', 'use', 'allow'], ['resource.description.edit', 'use', 'allow'],
            ['resource.header.edit', 'use', 'allow'], ['resource.archive.manage', 'use', 'allow'],
            ['resource.title.edit', 'share', 'allow'], ['assignments.others.manage', 'use', 'allow'], ['event.configure', 'use', 'allow'],
            ['connections.read', 'use', 'allow'], ['connections.manage', 'use', 'allow'],
        ]));
        expect(profileCells.filter(([capability]) =>
            ['event.configure', 'self.contribute', 'assignments.others.manage', 'event.overbooking.allow'].includes(capability!))).toEqual([
            ['assignments.others.manage', 'use', 'allow'], ['event.configure', 'use', 'allow'],
        ]);
        expect(JSON.parse(policies[1]!.canonical).cells).toEqual([['self.contribute', 'use', 'allow']]);
        expect(JSON.parse(policies[2]!.canonical).cells).toEqual([['assignments.others.manage', 'use', 'allow']]);
        expect(JSON.parse(policies[3]!.canonical).cells).toEqual([
            ['self.contribute', 'use', 'allow'], ['assignments.others.manage', 'use', 'allow'], ['resource.header.edit', 'use', 'allow'],
            ['resource.archive.manage', 'use', 'allow'], ['event.configure', 'use', 'allow'],
        ]);
        expect(result.plan.originals.find(row => row.id === 20)?.mask).toBe(String(publicMask));
        expect(result.plan.originals.find(row => row.id === 24)?.mask).toBe(String(namedMask));
        expect(result.missingAcceptances.map(row => row.pair)).toEqual([{capability: 'resource.title.edit', responsibility: 'use'}]);
        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).count()).toBe(0);
        expect(await AppDataSource.getRepository(PermissionPersonalPolicy).count()).toBe(0);
        expect(await AppDataSource.getRepository(PermissionAcceptance).count()).toBe(0);
    }));

    /** Classify incomplete Edit Meta sources before merging audiences, keeping separate grants and raw masks. */
    it('refuses split Configure bits before merging original Event permission sources', withIntegrationDatabaseFixture(async function splitEventSettings() {
        const {event, recipient} = await seedLegacySources();
        const legacy = predecessor.getRepository(EntityPermissions);
        const personal = predecessor.getRepository(EntityAdminAssignment);
        for (const mask of [0, 4, 8, 256, 4 | 8, 4 | 256, 8 | 256]) {
            const mapped = mapPermissionConversionMask('event', String(mask));
            expect(mapped.cells.map(cell => cell.capability)).not.toContain('event.configure');
            expect(mapped.eventLocationAndDatesOmitted).toBe((mask & 8) === 8);
        }
        await legacy.save([
            {id: 20, entityType: 'event', entityId: event.id, audience: 'public', perms: 4 | 8},
            {id: 21, entityType: 'event', entityId: event.id, audience: 'guest', perms: 256},
        ]);
        const personalMask = 8 | registerForEvent;
        await personal.save({id: 24, entityType: 'event', entityId: event.id, profile: {id: recipient.id}, createdBy: 42, perms: personalMask});

        // No number of incomplete rows becomes a complete original source. Preserve their independent rights.
        const result = await preflight();
        const profile = result.missingPolicies.find(row => row.root.id === event.id && row.audience === 'profile')!;
        expect(result.plan.eventLocationAndDateOmissionSources).toEqual([
            expect.objectContaining({id: 20, resourceId: event.id, audience: 'public', mask: '12'}),
            expect.objectContaining({id: 24, resourceId: event.id, profileId: recipient.id, mask: String(personalMask), createdBy: 42}),
        ]);
        expect(profile.sourceIds).toEqual([20, 21]);
        expect(JSON.parse(profile.canonical).cells).toEqual([
            ['description.read', 'use', 'allow'], ['resource.header.edit', 'use', 'allow'], ['resource.archive.manage', 'use', 'allow'],
        ]);
        expect(JSON.parse(result.missingPolicies.find(row => row.id === 24)!.canonical).cells)
            .toEqual([['self.contribute', 'use', 'allow'], ['resource.header.edit', 'use', 'allow'], ['resource.archive.manage', 'use', 'allow']]);
        expect(result.plan.originals.filter(row => row.resourceId === event.id).map(row => [row.id, row.mask]))
            .toEqual([[20, '12'], [21, '256'], [24, String(personalMask)]]);

        // The explicit assembly rule does not treat an unknown bit as an approved Event difference.
        await legacy.update({id: 20}, {perms: 2147483648 + 4});
        await expect(preflight()).rejects.toThrow('unsupported unsigned legacy mask bits');
        expect((await legacy.findOneByOrFail({id: 20})).perms).toBe(2147483648 + 4);
        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).count()).toBe(0);
    }));

    /** Apply M3–M5 to exact old Admin and Finance sources without creating extra grants or altering original rows. */
    it('keeps original Event administration and Finance evidence after mapping approved Uses', withIntegrationDatabaseFixture(async function mappedEventGrants() {
        const {event, recipient} = await seedLegacySources();
        const legacy = predecessor.getRepository(EntityPermissions);
        const personal = predecessor.getRepository(EntityAdminAssignment);
        const legacyFinance = 8192 | 32768 | 128;
        await legacy.save({id: 20, entityType: 'event', entityId: event.id, audience: 'public', perms: legacyFinance});
        const namedMask = completeEventSettings | manageEventRegistrations | registerForEvent | 32768;
        await personal.save({id: 24, entityType: 'event', entityId: event.id, profile: {id: recipient.id}, createdBy: 42, perms: namedMask});

        // Main Event admission and Finance retain only their respective current normalized permissions.
        const converted = await preflight();
        const profile = converted.missingPolicies.find(row => row.root.id === event.id && row.audience === 'profile')!;
        expect(JSON.parse(profile.canonical).cells).toEqual([
            ['resource.read', 'use', 'allow'], ['description.read', 'use', 'allow'],
            ['connections.read', 'use', 'allow'], ['connections.manage', 'use', 'allow'],
        ]);
        expect(JSON.parse(converted.missingPolicies.find(row => row.id === 24)!.canonical).cells).toEqual([
            ['self.contribute', 'use', 'allow'], ['assignments.others.manage', 'use', 'allow'], ['resource.header.edit', 'use', 'allow'],
            ['resource.archive.manage', 'use', 'allow'], ['event.configure', 'use', 'allow'],
        ]);
        expect((await legacy.findOneByOrFail({id: 20})).perms).toBe(legacyFinance);
        expect((await personal.findOneByOrFail({id: 24})).perms).toBe(namedMask);
        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).count()).toBe(0);
        expect(await AppDataSource.getRepository(PermissionPersonalPolicy).count()).toBe(0);
        expect(await AppDataSource.getRepository(PermissionAcceptance).count()).toBe(0);
    }));

    /** Preserve the local Participant pair and omit optional inheritance that could extend to a future recipient. */
    it('omits a linked Participant pair that would also qualify an additional named Event source', withIntegrationDatabaseFixture(async function namedEventExpansion() {
        const {owner, event, child} = await seedLegacySources();
        const delegate = await persistIntegrationProfile();
        const personal = predecessor.getRepository(EntityAdminAssignment);
        const titlePair = {capability: 'resource.title.edit', responsibility: 'use'};
        await personal.save({id: 24, entityType: 'event', entityId: event.id, profile: {id: delegate.id}, createdBy: 42, perms: 1});

        // CV3 keeps the local Participant title and exact current link. The named Event edit would otherwise become usable.
        const prepared = await preflight();
        expect(prepared.missingAcceptances.map(row => row.pair)).not.toContainEqual(titlePair);
        expect(JSON.parse(prepared.missingPolicies.find(row => row.id === 12)!.canonical).cells)
            .toEqual([['resource.title.edit', 'use', 'allow']]);

        // M6 also omits the pair without current child Read. The same stored grant could qualify later.
        await predecessor.getRepository(EntityPermissions).update({id: 10}, {perms: 0});
        expect((await preflight()).missingAcceptances.map(row => row.pair)).not.toContainEqual(titlePair);

        // The same local Personal pair covers the delegate with either kind of Profile control.
        await personal.save({id: 25, entityType: 'packing', entityId: child.id, profile: {id: delegate.id}, createdBy: 42, perms: 1});
        expect((await preflight()).missingAcceptances.map(row => row.pair)).toContainEqual(titlePair);

        // Current Event ownership must not mask a separate named source that could outlive that ownership.
        await personal.save({id: 26, entityType: 'event', entityId: event.id, profile: {id: owner.id}, createdBy: 42, perms: 1});
        expect((await preflight()).missingAcceptances.map(row => row.pair)).not.toContainEqual(titlePair);
        expect((await personal.findOneByOrFail({id: 24})).perms).toBe(1);
        expect((await predecessor.getRepository(EntityPermissions).findOneByOrFail({id: 12})).perms).toBe(1);
        expect((await AppDataSource.getRepository(PackingList).findOneByOrFail({id: child.id})).eventId).toBe(event.id);
        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).count()).toBe(0);
        expect(await AppDataSource.getRepository(PermissionPersonalPolicy).count()).toBe(0);
        expect(await AppDataSource.getRepository(PermissionAcceptance).count()).toBe(0);
    }));

    /** Refuse a recognized root with an unsupported bit without changing the exact saved mask. */
    it('[mysql] refuses an unsupported unsigned root permission mask', withIntegrationDatabaseFixture(async function refuseRootMask() {
        await seedLegacySources();
        const legacy = predecessor.getRepository(EntityPermissions);
        await legacy.update({id: 10}, {perms: 2147483648});
        await expect(preflight()).rejects.toThrow('unsupported unsigned legacy mask bits');
        expect((await legacy.findOneByOrFail({id: 10})).perms).toBe(2147483648);
    }));

    /** Each independent unsupported discriminator retains its exact bytes and never reaches migration writes. */
    it.each([
        {entityType: ENTITY_ITEMS.EVENT, entityId: '007', perms: 1},
        {entityType: 'FutureKind' as CombEntityType, entityId: 'OpaqueKeyABC', perms: 2},
    ])('[mysql] refuses the unsupported $entityType source before any conversion writes', withIntegrationDatabaseFixture(async function refuseUnsupportedKind(source) {
        await seedLegacySources();
        const legacy = predecessor.getRepository(EntityPermissions);
        const conversionTables = new Set<string>([...PERMISSION_STORAGE_TABLES, ...predecessorTables, 'session', 'packing_lists']);
        const id = 30;
        await legacy.insert({id, ...source, audience: 'public'});
        try {
            const before = await snapshotMigrationDatabase(runner, name => conversionTables.has(name));
            const observed = vi.spyOn(runner, 'query');
            try {
                await expect(new ConvertPermissions1795564800000().up(runner))
                    .rejects.toThrow('unrepresentable legacy item, Survey or unknown target');
                const writes = observed.mock.calls.map(([sql]) => sql)
                    .filter(sql => /^\s*(?:INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|TRUNCATE|RENAME|REPLACE)\b/iu.test(sql));
                expect(writes).toEqual([]);
            } finally {
                observed.mockRestore();
            }
            expect(await snapshotMigrationDatabase(runner, name => conversionTables.has(name))).toEqual(before);
            expect(await legacy.findOneByOrFail({id})).toMatchObject(source);
        } finally {
            await legacy.delete({id});
        }
    }));

    /** Retain the original linked local Participant contribution without adding Event inheritance. */
    it('[mysql] plans linked local Participant contribution on the original source', withIntegrationDatabaseFixture(async function planLocalContribution() {
        const {event, child} = await seedLegacySources();
        const legacy = predecessor.getRepository(EntityPermissions);
        await legacy.update({id: 12}, {perms: 8192});
        const self = await preflight();
        expect(JSON.parse(self.missingPolicies.find(row => row.id === 12)!.canonical).cells)
            .toContainEqual(['self.contribute', 'use', 'allow']);
        expect(self.missingAcceptances.map(({root, pair}) => [root.id, pair])).not.toContainEqual([
            child.id, {capability: 'self.contribute', responsibility: 'use'},
        ]);
        expect(self.plan.originals.find(row => row.id === 12)?.mask).toBe('8192');
        expect((await AppDataSource.getRepository(PackingList).findOneByOrFail({id: child.id})).eventId).toBe(event.id);
        expect((await legacy.findOneByOrFail({id: 12})).perms).toBe(8192);
    }));

    /** Plan the three admitted live item kinds without granting new item or parent authority. */
    it('[mysql] plans verified live item retirement with exact unchanged ownership and permission bytes', withIntegrationDatabaseFixture(async function planItemRetirement() {
        const {owner, child} = await seedLegacySources();
        const legacy = predecessor.getRepository(EntityPermissions);
        const drivers = await AppDataSource.getRepository(DriversList).save({
            id: randomUUID(), owner: {id: owner.id}, title: 'Legacy offers',
        });
        const activity = await AppDataSource.getRepository(ActivityPlan).save({
            id: randomUUID(), owner: {id: owner.id}, title: 'Legacy activities', startDate: '2026-08-06', endDate: '2026-08-06',
        });
        const packingItem = await AppDataSource.getRepository(PackingItem).save(createPackingItemEntity({entity: child, profile: owner}));
        const driversItem = await AppDataSource.getRepository(DriversItem).save(createDriversItemEntity({entity: drivers, profile: owner}));
        const activitySlot = await AppDataSource.getRepository(ActivitySlot).save(createActivitySlotEntity({entity: activity}));
        const beforeItems = await preflight();
        const personal = predecessor.getRepository(EntityAdminAssignment);
        await legacy.save([
            {id: 30, entityType: 'packingItem', entityId: packingItem.id, audience: 'public', perms: 2147483648},
            {id: 31, entityType: 'activitySlot', entityId: activitySlot.id, audience: 'participant', perms: 1},
        ]);
        await personal.save({
            id: 30, entityType: 'driversItem', entityId: driversItem.id, profile: {id: owner.id}, createdBy: 42, perms: 256,
        });
        const afterItems = await preflight();
        expect(afterItems.plan.originals).toEqual(expect.arrayContaining([
            expect.objectContaining({id: 30, resourceType: 'packingItem', resourceId: packingItem.id, audience: 'public', mask: '2147483648'}),
            expect.objectContaining({id: 31, resourceType: 'activitySlot', resourceId: activitySlot.id, audience: 'participant', mask: '1'}),
            expect.objectContaining({id: 30, resourceType: 'driversItem', resourceId: driversItem.id, profileId: owner.id, createdBy: 42, mask: '256'}),
        ]));
        expect(afterItems.missingPolicies).toEqual(beforeItems.missingPolicies);
        expect(afterItems.missingAcceptances).toEqual(beforeItems.missingAcceptances);
        expect((await AppDataSource.getRepository(PackingItem).findOneByOrFail({id: packingItem.id})).profileId).toBe(owner.id);
        expect(await runner.query('SELECT profile_id FROM activity_slots WHERE id = ?', [activitySlot.id])).toEqual([{profile_id: null}]);
        expect((await legacy.findOneByOrFail({id: 30})).perms).toBe(2147483648);
        expect((await personal.findOneByOrFail({id: 30})).perms).toBe(256);
    }));

    /** A containing Packing root does not satisfy a typed Packing item lookup. */
    it('[mysql] plans typed item absence when only the corresponding root exists', withIntegrationDatabaseFixture(async function planTypedAbsence() {
        const {child} = await seedLegacySources();
        const legacy = predecessor.getRepository(EntityPermissions);
        await legacy.save({id: 32, entityType: 'packingItem', entityId: child.id, audience: 'public', perms: 8192});
        const orphan = await preflight();
        expect(orphan.plan.orphanedSources).toEqual([expect.objectContaining({id: 32, resourceType: 'packingItem', resourceId: child.id})]);
        expect((await legacy.findOneByOrFail({id: 32})).entityId).toBe(child.id);
    }));

    /** Refuse an unrelated normalized target without replacing either side of the conflict. */
    it('[mysql] refuses conflicting authored target authority without replacing it', withIntegrationDatabaseFixture(async function refuseAuthoredTarget() {
        const {child} = await seedLegacySources();
        const legacy = predecessor.getRepository(EntityPermissions);
        const target = AppDataSource.getRepository(PermissionAudiencePolicy);
        await target.save({id: 10, resourceType: 'packing', resourceId: child.id, audience: 'profile',
            policyData: inlinePolicyData('packing', [{capability: 'resource.read', responsibility: 'use', value: 'deny'}])});
        await expect(preflight()).rejects.toThrow('conflicting normalized policy continuation');
        expect(await target.count()).toBe(1);
        expect((await legacy.findOneByOrFail({id: 10})).perms).toBe(8192);
    }));

    /** Prove transactional orphan cleanup, rollback and exact continuation through the held writer. */
    it('removes only verified legacy permission orphans on the held conversion transaction', withIntegrationDatabaseFixture(async function orphanCleanup() {
        const {owner, item, legacy, personal, missing, insertOrphans} = await seedOrphanCleanupSources();
        const baseline = await preflight();
        await insertOrphans();
        await expect(prepareLegacyPermissionConversionForWrite(runner)).rejects.toThrow('held migration transaction is required');

        // The conversion caller can roll back cleanup with the rest of its transaction and then retry the same plan.
        const failure = new Error('conversion fixture rollback');
        await expect(predecessor.transaction(async manager => {
            await prepareLegacyPermissionConversionForWrite(manager.queryRunner!);
            expect(await manager.getRepository(EntityPermissions).count()).toBe(4);
            expect(await manager.getRepository(EntityAdminAssignment).count()).toBe(1);
            throw failure;
        })).rejects.toBe(failure);
        expect(await legacy.count()).toBe(4 + missing.length);
        expect(await personal.count()).toBe(2);

        const written = await predecessor.transaction(manager => prepareLegacyPermissionConversionForWrite(manager.queryRunner!));
        expect(written.missingPolicies).toEqual(baseline.missingPolicies);
        expect(await preflight()).toEqual(baseline);
        const target = AppDataSource.getRepository(PermissionAudiencePolicy);
        expect(await target.count()).toBe(0);
        expect((await AppDataSource.getRepository(PackingItem).findOneByOrFail({id: item.id})).profileId).toBe(owner.id);
    }), 15_000);

    /** Read all typed absences without changing either legacy family or reserving its IDs. */
    it('plans verified legacy permission orphans without writing either source family', withIntegrationDatabaseFixture(async function previewOrphans() {
        const {recipient, legacy, personal, missing, insertOrphans} = await seedOrphanCleanupSources();
        const baseline = await preflight();
        await insertOrphans();

        // Each supported type is independent, including the Packing root's ID used as a missing item ID.
        const preview = await preflight();
        expect(preview.plan.orphanedSources.map(({id, resourceType, profileId}) => [id, resourceType, profileId]))
            .toEqual([...missing.map(({id, entityType}) => [id, entityType, null]), [30, 'driversItem', recipient.id]]);
        expect(preview.missingPolicies).toEqual(baseline.missingPolicies);
        expect(await legacy.count()).toBe(4 + missing.length);
        expect(await personal.count()).toBe(2);
    }));

    /** Refuse real malformed item or parent UUIDs before touching otherwise verified orphan rows. */
    it('refuses noncanonical stored item and parent keys before legacy orphan cleanup', withIntegrationDatabaseFixture(async function refuseAliases() {
        const {child, item, missing, insertOrphans} = await seedOrphanCleanupSources();
        await insertOrphans();

        const before = await readOrphanRefusalEvidence(runner);

        // A real item with an inconsistent parent stays out of cleanup even though the original parent comparison fails.
        await runner.query('UPDATE packing_items SET entity_id = ? WHERE id = ?', [child.id.toUpperCase(), item.id]);
        try {
            await predecessor.transaction(async manager => {
                await expect(prepareLegacyPermissionConversionForWrite(manager.queryRunner!)).rejects
                    .toThrow('missing or noncanonical legacy item parent');
                expect(await manager.getRepository(EntityPermissions).count()).toBe(4 + missing.length);
                expect(await readOrphanRefusalEvidence(manager.queryRunner!)).toEqual(before);
            });
        } finally {
            await runner.query('UPDATE packing_items SET entity_id = ? WHERE id = ?', [child.id, item.id]);
        }

        // A case-insensitive indexed match still exposes the existing item as a byte-inconsistent identity.
        await runner.query('UPDATE packing_items SET id = ? WHERE id = ?', [item.id.toUpperCase(), item.id]);
        try {
            await predecessor.transaction(async manager => {
                await expect(prepareLegacyPermissionConversionForWrite(manager.queryRunner!)).rejects
                    .toThrow('noncanonical legacy item policy target');
                expect(await manager.getRepository(EntityPermissions).count()).toBe(4 + missing.length);
                expect(await readOrphanRefusalEvidence(manager.queryRunner!)).toEqual(before);
            });
        } finally {
            await runner.query('UPDATE packing_items SET id = ? WHERE id = ?', [item.id, item.id.toUpperCase()]);
        }
    }));

    /** Receiving schema and policy errors must both refuse before deleting verified source rows. */
    it('refuses an incompatible target enum and unrelated policy before legacy orphan cleanup', withIntegrationDatabaseFixture(async function refuseTarget() {
        const {child, missing, insertOrphans} = await seedOrphanCleanupSources();
        await insertOrphans();

        const beforeEnum = await readOrphanRefusalEvidence(runner);

        // The same columns and indexes on an empty table do not prove that its audience enum can store the plan.
        await runner.query(`ALTER TABLE permission_audience_policies MODIFY audience
            enum('everyone', 'guest', 'fullAccount', 'participant') NOT NULL`);
        try {
            await predecessor.transaction(async manager => {
                await expect(prepareLegacyPermissionConversionForWrite(manager.queryRunner!)).rejects
                    .toThrow('permission_audience_policies.audience');
                expect(await manager.getRepository(EntityPermissions).count()).toBe(4 + missing.length);
                expect(await manager.getRepository(EntityAdminAssignment).count()).toBe(2);
                expect(await readOrphanRefusalEvidence(manager.queryRunner!)).toEqual(beforeEnum);
            });
        } finally {
            await runner.query(`ALTER TABLE permission_audience_policies MODIFY audience
                enum('everyone', 'profile', 'guest', 'fullAccount', 'participant') NOT NULL`);
        }

        // An independently authored target is rejected before any O1 change, even if the caller catches the error.
        const target = AppDataSource.getRepository(PermissionAudiencePolicy);
        await target.save({id: 10, resourceType: 'packing', resourceId: child.id, audience: 'profile',
            policyData: inlinePolicyData('packing', [{capability: 'resource.read', responsibility: 'use', value: 'deny'}])});
        const beforeConflict = await readOrphanRefusalEvidence(runner);
        try {
            await predecessor.transaction(async manager => {
                await expect(prepareLegacyPermissionConversionForWrite(manager.queryRunner!)).rejects
                    .toThrow('conflicting normalized policy continuation');
                expect(await manager.getRepository(EntityPermissions).count()).toBe(4 + missing.length);
                expect(await readOrphanRefusalEvidence(manager.queryRunner!)).toEqual(beforeConflict);
            });
        } finally {
            await target.delete({id: 10});
        }
    }));

    /** Upgrade the captured baseline and reverse every native step after application writes. */
    it('[mysql] upgrades the populated baseline through the full migration sequence', withIntegrationDatabaseFixture(async () => {
        const connection = AppDataSource.options;
        const ordinaryOptions = OperatorDataSource.options;
        if ((connection.type !== 'mariadb' && connection.type !== 'mysql')
            || (ordinaryOptions.type !== 'mariadb' && ordinaryOptions.type !== 'mysql')) throw new Error('Expected a disposable SQL fixture');
        const {type, host, port, username, password, database} = connection;
        if (typeof database !== 'string' || !/test/i.test(database) || database !== process.env.TEST_DB_NAME
            || await runner.getCurrentDatabase() !== database) throw new Error('Released upgrade requires the selected disposable database');

        const released = await readReleasedCheckpoint(type);
        const expectedMigrations = migrations.map(entry => entry.name);
        expect(expectedMigrations.slice(0, baselineSequence.length)).toEqual(baselineSequence);
        const options = {...ordinaryOptions, type, host, port, username, password, database};
        const reference = new DataSource({...options, migrations: []});
        const ordinary = new DataSource(options);
        const planId = randomUUID();
        const slotId = randomUUID();
        const guestId = randomUUID();
        const ownerProfileId = randomUUID();
        const guestProfileId = randomUUID();
        const recommendationId = randomUUID();
        const slotDescription = 'Persisted description from the released scheduling schema. '.repeat(8);

        try {

            // Capture an independent current synchronization before rebuilding the same guarded schema at the baseline.
            await reference.initialize();
            await reference.synchronize(true);
            const rawCurrent = await snapshotMigrationDatabase(runner);
            expect(rawCurrent.some(table => ['migrations', ...predecessorTables].includes(table.name))).toBe(false);
            expect(rawCurrent.every(table => table.triggers.length === 0)).toBe(true);
            await reference.dropDatabase();
            expect(await runner.query('SHOW TABLES')).toEqual([]);

            // The fixture uses the installed relationship constraints and historical MySQL encoding.
            await installReleasedCheckpoint(released);
            expect(await runner.hasTable('migrations')).toBe(false);
            const originalHistory = await seedRepresentativeBaselineHistory(reference);
            await expectReleasedStayReference();
            const [guestStorage] = await runner.query(`SELECT COLUMN_TYPE AS type FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'guests' AND COLUMN_NAME = 'id'`);
            expect(guestStorage.type).toBe(type === 'mariadb' ? 'uuid' : 'varchar(36)');

            // Seed baseline Profile relationships and legacy policies before a later migration runs.
            await runner.query('INSERT INTO users (id, username, name, email) VALUES (1, ?, ?, ?)',
                ['released-owner', 'Released owner', 'released-owner@example.invalid']);
            await runner.query('INSERT INTO guests (id, username, token) VALUES (?, ?, ?)',
                [guestId, 'Released guest', randomUUID()]);
            await runner.query('INSERT INTO profiles (id, name, user_id, default_for_owner) VALUES (?, ?, 1, 1)',
                [ownerProfileId, 'Released owner']);
            await runner.query('INSERT INTO profiles (id, name, guest_id, default_for_owner) VALUES (?, ?, ?, 1)',
                [guestProfileId, 'Released guest', guestId]);
            await runner.query(`INSERT INTO activity_plans (id, owner_id, title, start_date, end_date)
                VALUES (?, ?, 'Released plan', '2026-06-01', '2026-06-02')`, [planId, ownerProfileId]);
            await runner.query(`INSERT INTO activity_slots (id, entity_id, day, title, description)
                VALUES (?, ?, '2026-06-01', 'Released slot', ?)`, [slotId, planId, slotDescription]);
            await runner.query(`INSERT INTO activity_roles (id, title, entity_id) VALUES (1, 'Released role', ?)`, [planId]);
            await runner.query('INSERT INTO activity_slot_role (id, item_id, role_id, max_qty) VALUES (1, ?, 1, 1)', [slotId]);
            await runner.query('INSERT INTO activity_assignments (id, entity_id, item_id, profile_id) VALUES (1, ?, ?, ?)',
                [planId, slotId, guestProfileId]);
            await runner.query('INSERT INTO activity_assignment_roles (id, assignment_id, role_id) VALUES (1, 1, 1)');
            await runner.query(`INSERT INTO entity_admin_assignments (id, entity_type, entity_id, profile_id, created_by, perms)
                VALUES (1, 'activity', ?, ?, 1, 0)`, [planId, ownerProfileId]);
            await runner.query(`INSERT INTO entity_permissions (id, entity_type, entity_id, audience, perms)
                VALUES (7, 'activity', ?, 'authenticated', 8192)`, [planId]);
            await runner.query(`INSERT INTO event_invoices (id, amount, proof_path, recorded_by_profile_id)
                VALUES (3, 12.34, 'proofs/Baseline.pdf', ?)`, [ownerProfileId]);

            await ordinary.initialize();

            // Matching history alone cannot adopt a baseline whose required trigger is missing or ineffective.
            await runner.query('DROP TRIGGER trg_check_slot_role_limit');
            await expect(ordinary.runMigrations()).rejects.toThrow('Baseline adoption requires the existing Activity role-capacity trigger');
            expect(await readNativeFixtureHistory()).toEqual(originalHistory);
            expect(await runner.hasTable('permission_personal_policies')).toBe(false);
            await runner.query(`CREATE TRIGGER trg_check_slot_role_limit BEFORE INSERT ON activity_assignment_roles
                FOR EACH ROW SET NEW.role_id = NEW.role_id`);
            await expect(ordinary.runMigrations()).rejects.toThrow('Baseline adoption requires the existing Activity role-capacity trigger');
            expect(await readNativeFixtureHistory()).toEqual(originalHistory);
            await runner.query('DROP TRIGGER trg_check_slot_role_limit');
            await runner.query(released.triggerDdl);

            // The only new entries must be real records from running the ordinary static sequence.
            const beforeUpgrade = await snapshotMigrationDatabase(runner);
            try {
                const applied = await withPermissionIdentityMigrationEvidence(runner, () => ordinary.runMigrations());
                expect(applied.map(entry => entry.name)).toEqual(expectedMigrations);
            } catch (error) {
                try {
                    if (await runner.hasTable('migrations')) {
                        console.info('Native baseline upgrade completed migration names:', JSON.stringify(await readNativeFixtureHistory()));
                    }
                } catch {
                    console.info('Native baseline upgrade history unavailable after failure');
                }
                throw error;
            }
            const completedHistory = await readNativeFixtureHistory();
            expect(completedHistory.slice(0, originalHistory.length)).toEqual(originalHistory);
            expect(completedHistory.slice(originalHistory.length).map(({timestamp, name}) => ({timestamp, name})))
                .toEqual(expectedMigrations.map(name => ({timestamp: name.slice(-13), name})));
            expect(await runner.query('SELECT id FROM profiles WHERE user_id = 1')).toEqual([{id: ownerProfileId}]);
            expect(await runner.query('SELECT id FROM profiles WHERE guest_id = ?', [guestId])).toEqual([{id: guestProfileId}]);
            expect(await runner.query('SELECT id, owner_id AS ownerId FROM activity_plans WHERE id = ?', [planId]))
                .toEqual([{id: planId, ownerId: ownerProfileId}]);
            expect(await runner.query(`SELECT profile_id AS profileId, entity_id AS entityId, item_id AS itemId
                FROM activity_assignments WHERE id = 1`)).toEqual([{profileId: guestProfileId, entityId: planId, itemId: slotId}]);
            expect(await runner.query('SELECT id, entity_id AS entityId, description FROM activity_slots WHERE id = ?', [slotId]))
                .toEqual([{id: slotId, entityId: planId, description: slotDescription}]);
            expect(await runner.query('SELECT title FROM activity_roles WHERE id = 1')).toEqual([{title: 'Released role'}]);
            expect(await runner.query('SELECT id FROM activity_assignment_roles WHERE assignment_id = 1 AND role_id = 1'))
                .toEqual([{id: 1}]);
            expect(await runner.query('SELECT id FROM activity_slot_role WHERE role_id = 1')).toEqual([{id: 1}]);
            await expectReleasedStayReference();
            expect(await runner.query('SELECT profile_id AS profileId, created_by AS createdBy FROM permission_personal_policies WHERE id = 1'))
                .toEqual([{profileId: ownerProfileId, createdBy: 1}]);
            const retainedAudience = await ordinary.getRepository(PermissionAudiencePolicy)
                .findOneByOrFail({resourceType: 'activity', resourceId: planId, audience: 'fullAccount'});
            expect(retainedAudience.id).toBe(7);
            expect(retainedAudience.policyData).toEqual(inlinePolicyData('activity', [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {capability: 'activity.assignments.own.manage', responsibility: 'use', value: 'allow'},
                {capability: 'activity.sharedText.edit', responsibility: 'use', value: 'allow'},
            ]));
            const initializedAudience = await ordinary.getRepository(PermissionAudiencePolicy)
                .findOneByOrFail({resourceType: 'activity', resourceId: planId, audience: 'profile'});
            expect(initializedAudience.policyData).toEqual(inlinePolicyData('activity', [
                {capability: 'description.read', responsibility: 'use', value: 'allow'},
                {capability: 'items.own.manage', responsibility: 'use', value: 'allow'},
                {capability: 'activity.sharedText.read', responsibility: 'use', value: 'allow'},
                {capability: 'activity.assignments.ownSlots.manage', responsibility: 'use', value: 'allow'},
            ]));
            await expect(runner.query('INSERT INTO activity_assignment_roles (id, assignment_id, role_id) VALUES (2, 1, 1)'))
                .rejects.toThrow('Role capacity reached for this slot');
            const upgraded = await snapshotMigrationDatabase(runner);
            expect(upgraded.find(table => table.name === 'activity_assignment_roles')?.triggers)
                .toEqual(beforeUpgrade.find(table => table.name === 'activity_assignment_roles')?.triggers);
            expect(await ordinary.runMigrations()).toEqual([]);
            expect(await snapshotMigrationDatabase(runner)).toEqual(upgraded);
            expect(compareSynchronizedSchemas(rawCurrent, upgraded,
                {allowForeignKeyIndexReordering: true, allowColumnReordering: true, releasedDefinitions: true}))
                .toEqual({added: [], removed: [], changed: []});

            // Save new destination-only state and baseline-compatible writes before reverting the populated sequence.
            const group = ordinary.getRepository(PermissionGroup);
            await group.save({id: randomUUID(), resourceType: 'activity', resourceId: planId, name: 'Later permission group',
                policyData: inlinePolicyData('activity', [{capability: 'description.read', responsibility: 'use', value: 'deny'}])});
            await ordinary.getRepository(PermissionPersonalPolicy).update({id: 1}, {
                policyData: inlinePolicyData('activity', [
                    {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                    {capability: 'resource.title.edit', responsibility: 'use', value: 'allow'},
                ]),
            });
            await runner.query('INSERT INTO session (id, expiredAt, json, permission_link_confirmation) VALUES (?, ?, ?, ?)',
                ['post-upgrade-session', 1_900_000_000_000, '{"fixture":true}', 'a'.repeat(64)]);
            await runner.query('UPDATE activity_slots SET description = ? WHERE id = ?', ['Written after upgrade', slotId]);
            await runner.query(`INSERT INTO activity_assignment_recommendations
                (id, entity_id, item_id, profile_id, operation, pairing_known, swap_group)
                VALUES (?, ?, ?, ?, 'REASSIGN', 1, ?)`, [recommendationId, planId, slotId, guestProfileId, randomUUID()]);

            // The older View renders a linked list's description with the page.
            // Its description write also uses one independent legacy bit.
            const owner = {id: ownerProfileId};
            const event = await ordinary.getRepository(Event).save({
                id: randomUUID(), title: 'Rollback policy parent', owner, startDate: '2026-06-01', endDate: '2026-06-02',
            });
            const lists = ordinary.getRepository(PackingList);
            const [local, inherited, allowed] = await lists.save([
                {id: randomUUID(), owner, event, title: 'List with a personal privacy decision', description: 'Protected description'},
                {id: randomUUID(), owner, event, title: 'List with an inherited privacy decision', description: 'Protected description'},
                {id: randomUUID(), owner, event, title: 'List with permitted description', description: 'Shared description'},
            ]);
            if (!local || !inherited || !allowed) throw new Error('Expected three linked lists for the reversal witness');
            const personal = ordinary.getRepository(PermissionPersonalPolicy);
            const descriptionRead = {capability: 'description.read', responsibility: 'use'} as const;
            const resourceRead = {capability: 'resource.read', responsibility: 'use'} as const;
            const descriptionEdit = {capability: 'resource.description.edit', responsibility: 'use'} as const;
            const descriptionDeny = {...descriptionRead, value: 'deny'} as const;
            const listGrants = [
                {...resourceRead, value: 'allow'}, {...descriptionEdit, value: 'allow'},
                {capability: 'self.contribute', responsibility: 'use', value: 'allow'},
                {capability: 'participants.read', responsibility: 'use', value: 'allow'},
            ] as const;
            const protectedPersonal = await personal.save({
                resourceType: 'packing', resourceId: local.id, profile: {id: guestProfileId}, createdBy: 1,
                policyData: inlinePolicyData('packing', [...listGrants, descriptionDeny]),
            });
            const eventPersonal = await personal.save({resourceType: 'event', resourceId: event.id, profile: {id: guestProfileId},
                policyData: inlinePolicyData('event', [
                    {...resourceRead, value: 'allow'}, descriptionDeny,
                    {capability: 'event.attachments.read', responsibility: 'use', value: 'allow'},
                    {capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'},
                    {capability: 'event.attendance.read', responsibility: 'use', value: 'deny'},
                ])});
            await ordinary.getRepository(PermissionAcceptance).insert({
                resourceType: 'packing', resourceId: inherited.id, ...descriptionRead,
            });
            await ordinary.getRepository(PermissionAudiencePolicy).insert([inherited, allowed].map(list => ({
                resourceType: 'packing', audience: 'profile', resourceId: list.id,
                policyData: inlinePolicyData('packing', [...listGrants, {...descriptionRead, value: 'allow'}]),
            })));
            await ordinary.transaction(async manager => {
                for (const list of [local, inherited, allowed]) {
                    const evaluated = await getPreparedPermissionsOnManager(manager, {
                        resource: {resourceType: 'packing', resourceId: list.id},
                        recipient: {profileId: guestProfileId, accountKind: 'guest'},
                    });
                    if (evaluated.status !== 'complete') throw new Error('Expected complete Packing permissions before native reversal');
                    expect(preparedPermissionsAllow(evaluated.policy, [resourceRead])).toBe(true);
                    expect(preparedPermissionsAllow(evaluated.policy, [descriptionRead])).toBe(list.id === allowed.id);
                }
            });

            await revertNativeSequence(ordinary, completedHistory, originalHistory.length);
            const restored = await snapshotMigrationDatabase(runner);
            expect(compareSynchronizedSchemas(beforeUpgrade.filter(table => table.name !== 'migrations'), restored,
                {allowForeignKeyIndexReordering: true, allowColumnReordering: true}))
                .toEqual({added: [], removed: [], changed: []});
            expect(await runner.query('SELECT id, owner_id AS ownerId FROM activity_plans WHERE id = ?', [planId]))
                .toEqual([{id: planId, ownerId: ownerProfileId}]);
            expect(await runner.query('SELECT id, description FROM activity_slots WHERE id = ?', [slotId]))
                .toEqual([{id: slotId, description: 'Written after upgrade'}]);
            expect(await runner.query('SELECT id FROM session WHERE id = ?', ['post-upgrade-session']))
                .toEqual([{id: 'post-upgrade-session'}]);
            expect(await runner.query('SELECT proof_path AS path FROM event_invoices WHERE id = 3'))
                .toEqual([{path: 'proofs/Baseline.pdf'}]);
            expect(await runner.query('SELECT id, operation FROM activity_assignment_recommendations WHERE id = ?', [recommendationId]))
                .toEqual([{id: recommendationId, operation: 'REASSIGN'}]);
            expect(await runner.query('SELECT id, perms FROM entity_permissions WHERE id = 7 AND audience = ?', ['authenticated']))
                .toEqual([{id: 7, perms: 8192}]);
            expect(await runner.query('SELECT id, perms, created_by AS createdBy FROM entity_admin_assignments WHERE entity_id = ? AND profile_id = ?',
                [planId, ownerProfileId]))
                .toEqual([{id: 1, perms: 1, createdBy: 1}]);
            expect(await runner.query('SELECT id, perms, created_by AS createdBy FROM entity_admin_assignments WHERE id = ?', [protectedPersonal.id]))
                .toEqual([{id: protectedPersonal.id, perms: 0, createdBy: 1}]);
            expect(await runner.query('SELECT perms FROM entity_admin_assignments WHERE id = ?', [eventPersonal.id]))
                .toEqual([{perms: 0}]);
            expect(await runner.query('SELECT perms FROM entity_permissions WHERE entity_id = ? AND audience = ?', [inherited.id, 'guest']))
                .toEqual([{perms: 0}]);
            expect(await runner.query('SELECT perms FROM entity_permissions WHERE entity_id = ? AND audience = ?', [allowed.id, 'guest']))
                .toEqual([{perms: 8192 | 2}]);
        } finally {
            try {
                if (ordinary.isInitialized) await ordinary.destroy();
            } finally {
                if (reference.isInitialized) {
                    try { await reference.synchronize(true); }
                    finally { await reference.destroy(); }
                }
            }
        }
    }), 120_000);

    /** Resume actual committed UUID conversion steps through a fresh native executor on the registered baseline. */
    it('[mysql] resumes interrupted UUID writes against the registered baseline', withIntegrationDatabaseFixture(async () => {
        const connection = AppDataSource.options;
        const ordinaryOptions = OperatorDataSource.options;
        if ((connection.type !== 'mariadb' && connection.type !== 'mysql')
            || (ordinaryOptions.type !== 'mariadb' && ordinaryOptions.type !== 'mysql')
            || typeof connection.database !== 'string' || !/test/i.test(connection.database)
            || connection.database !== process.env.TEST_DB_NAME || await runner.getCurrentDatabase() !== connection.database) {
            throw new Error('UUID continuation requires the selected disposable database');
        }
        const {type, host, port, username, password, database} = connection;
        const uuid = CanonicalUuidPermissionStorage1794787200000;
        const preceding = migrations.slice(0, migrations.indexOf(uuid));
        const options = {...ordinaryOptions, type, host, port, username, password, database};
        const prior = new DataSource({...options, migrations: preceding});
        const reference = new DataSource({...options, migrations: []});
        const guestId = randomUUID().toUpperCase();
        const profileId = randomUUID().toUpperCase();
        const eventId = randomUUID().toUpperCase();
        const opaque = randomUUID().toUpperCase();
        const updatedAt = '2026-06-01 12:34:56.123456';

        /** Read actual UUID relationships and actions from the server, independent of frozen migration metadata. */
        function references() {
            return runner.query(`SELECT k.TABLE_NAME AS tableName, k.CONSTRAINT_NAME AS name, k.COLUMN_NAME AS columnName,
                k.REFERENCED_TABLE_NAME AS parent, k.REFERENCED_COLUMN_NAME AS parentColumn,
                r.DELETE_RULE AS onDelete, r.UPDATE_RULE AS onUpdate
                FROM information_schema.KEY_COLUMN_USAGE k JOIN information_schema.REFERENTIAL_CONSTRAINTS r
                ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND r.TABLE_NAME = k.TABLE_NAME AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
                WHERE k.TABLE_SCHEMA = DATABASE() AND k.REFERENCED_TABLE_SCHEMA = DATABASE()
                    AND LEFT(k.TABLE_NAME, 11) <> 'permission_'
                ORDER BY BINARY k.TABLE_NAME, BINARY k.CONSTRAINT_NAME, k.ORDINAL_POSITION`);
        }

        /** Keep physical identity spelling separate from the business values checked across each interruption. */
        async function retainedRows() {
            return {
                guest: await runner.query('SELECT LOWER(id) AS id, token FROM guests'),
                profile: await runner.query(`SELECT LOWER(id) AS id, LOWER(guest_id) AS guestId,
                    CAST(updated_at AS CHAR) AS updatedAt FROM profiles`),
                event: await runner.query('SELECT LOWER(id) AS id, LOWER(owner_id) AS ownerId, title FROM events'),
                invoice: await runner.query(`SELECT id, CAST(amount AS CHAR) AS amount, proof_path AS path,
                    LOWER(recorded_by_profile_id) AS recordedBy FROM event_invoices`),
            };
        }

        /** Use the ordinary native executor and release its connection after the observed SQL boundary. */
        async function interruptAfter(statement: RegExp, atLedger = false): Promise<void> {
            const source = new DataSource({...options, migrations: [...preceding, uuid]});
            const fault = new Error('Fixture interruption at ' + statement.source);
            let encountered = false;
            const create = source.createQueryRunner.bind(source);
            const runners = vi.spyOn(source, 'createQueryRunner').mockImplementation(mode => {
                const executing = create(mode);
                const query = executing.query.bind(executing);
                vi.spyOn(executing, 'query').mockImplementation(async (sql, values, structured?: true) => {
                    const matches = !encountered && statement.test(sql) && (!atLedger || values?.includes(uuid.name));
                    if (matches && atLedger) {
                        encountered = true;
                        throw fault;
                    }
                    const result = structured ? await query(sql, values, true) : await query(sql, values);
                    if (matches) {
                        encountered = true;
                        throw fault;
                    }
                    return result;
                });
                return executing;
            });
            try {
                await source.initialize();
                await expect(source.runMigrations()).rejects.toBe(fault);
                expect(encountered).toBe(true);
            } finally {
                runners.mockRestore();
                if (source.isInitialized) await source.destroy();
            }
        }

        try {
            await reference.initialize();
            await reference.dropDatabase();
            await installReleasedCheckpoint(await readReleasedCheckpoint(type));
            const originalHistory = await seedRepresentativeBaselineHistory(reference);
            await runner.query('INSERT INTO guests (id, username, token) VALUES (?, ?, ?)', [guestId, 'Retained guest', opaque]);
            await runner.query('INSERT INTO profiles (id, name, guest_id, default_for_owner, updated_at) VALUES (?, ?, ?, 1, ?)',
                [profileId, 'Retained Profile', guestId, updatedAt]);
            await runner.query('INSERT INTO events (id, title, owner_id, start_date, end_date) VALUES (?, ?, ?, ?, ?)',
                [eventId, 'Retained Event', profileId, '2026-06-01', '2026-06-02']);
            await runner.query('INSERT INTO event_invoices (id, amount, proof_path, recorded_by_profile_id) VALUES (3, 12.34, ?, ?)',
                ['proofs/Retained.pdf', profileId]);
            await prior.initialize();
            expect((await prior.runMigrations()).map(entry => entry.name)).toEqual(baselineSequence.slice(0, preceding.length));
            await prior.destroy();
            const recorded = await readNativeFixtureHistory();
            expect(recorded.slice(0, originalHistory.length)).toEqual(originalHistory);
            const originalReferences = await references();
            const originalRows = await retainedRows();

            // Every positive interruption is an actual committed prefix. The executor cannot advance the ledger yet.
            for (const statement of [
                /^ALTER TABLE `[^\x60]+` DROP FOREIGN KEY /u,
                /^ALTER TABLE `[^\x60]+` MODIFY /u,
                /^UPDATE `guests` SET /u,
                /^ALTER TABLE `[^\x60]+` ADD CONSTRAINT /u,
            ]) {
                await interruptAfter(statement);
                expect(await readNativeFixtureHistory()).toEqual(recorded);
                expect(await retainedRows()).toEqual(originalRows);
            }
            await interruptAfter(/^INSERT INTO .*migrations`/u, true);
            expect(await readNativeFixtureHistory()).toEqual(recorded);
            expect(await references()).toEqual(originalReferences);
            expect(await retainedRows()).toEqual(originalRows);

            // Once the observed schema is complete, native retry records the migration exactly once without changing rows.
            const source = new DataSource({...options, migrations: [...preceding, uuid]});
            try {
                await source.initialize();
                expect((await source.runMigrations()).map(entry => entry.name)).toEqual([uuid.name]);
                const finalHistory = await readNativeFixtureHistory();
                expect(finalHistory.slice(0, recorded.length)).toEqual(recorded);
                expect(finalHistory.slice(recorded.length).map(entry => entry.name)).toEqual([uuid.name]);
                expect(await references()).toEqual(originalReferences);
                expect(await retainedRows()).toEqual(originalRows);
                expect(await runner.query('SELECT id, token FROM guests')).toEqual([{id: guestId.toLowerCase(), token: opaque}]);
                expect((await runner.getTable('profiles'))!.findColumnByName('guest_id'))
                    .toMatchObject({type: 'varchar', length: '36', charset: 'ascii', collation: 'ascii_general_ci', isNullable: true});
                const complete = await snapshotMigrationDatabase(runner);
                expect(await source.runMigrations()).toEqual([]);
                expect(await snapshotMigrationDatabase(runner)).toEqual(complete);
            } finally {
                if (source.isInitialized) await source.destroy();
            }
        } finally {
            try {
                if (prior.isInitialized) await prior.destroy();
            } finally {
                if (reference.isInitialized) {
                    try { await reference.synchronize(true); }
                    finally { await reference.destroy(); }
                }
            }
        }
    }), 120_000);

    /** Refuse incomplete or unclassified registered UUID states before the first migration write. */
    it('[mysql] refuses incomplete or unclassified registered UUID recovery states before writes', withIntegrationDatabaseFixture(async () => {
        const connection = AppDataSource.options;
        const ordinaryOptions = OperatorDataSource.options;
        if ((connection.type !== 'mariadb' && connection.type !== 'mysql')
            || (ordinaryOptions.type !== 'mariadb' && ordinaryOptions.type !== 'mysql')
            || typeof connection.database !== 'string' || !/test/i.test(connection.database)
            || connection.database !== process.env.TEST_DB_NAME || await runner.getCurrentDatabase() !== connection.database) {
            throw new Error('UUID recovery refusal requires the selected disposable database');
        }
        const {type, host, port, username, password, database} = connection;
        const options = {...ordinaryOptions, type, host, port, username, password, database};
        const preceding = migrations.slice(0, migrations.indexOf(CanonicalUuidPermissionStorage1794787200000));
        const prior = new DataSource({...options, migrations: preceding});
        const reference = new DataSource({...options, migrations: []});
        const uuid = new CanonicalUuidPermissionStorage1794787200000();

        /** Observe actual SQL and retain the exact incomplete schema, data and ledger on refusal. */
        async function expectRefusal(message: string): Promise<void> {
            const before = await snapshotMigrationDatabase(runner);
            const queries = vi.spyOn(runner, 'query');
            try {
                await expect(uuid.up(runner)).rejects.toThrow(message);
                expect(queries.mock.calls.filter(([sql]) => /^\s*(?:CREATE|ALTER|DROP|UPDATE|INSERT|DELETE)\s/iu.test(sql))).toEqual([]);
            } finally {
                queries.mockRestore();
            }
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        }

        try {
            await reference.initialize();
            await reference.dropDatabase();
            const released = await readReleasedCheckpoint(type);
            await installReleasedCheckpoint(released);
            const originalHistory = await seedRepresentativeBaselineHistory(reference);
            const guestId = randomUUID();
            const profileId = randomUUID();
            await runner.query('INSERT INTO guests (id, username, token) VALUES (?, ?, ?)', [guestId, 'Retained Guest', randomUUID()]);
            await runner.query('INSERT INTO profiles (id, name, guest_id, default_for_owner) VALUES (?, ?, ?, 1)',
                [profileId, 'Retained Profile', guestId]);
            await prior.initialize();
            expect((await prior.runMigrations()).map(entry => entry.name)).toEqual(baselineSequence.slice(0, preceding.length));
            await prior.destroy();
            const recorded = await readNativeFixtureHistory();
            expect(recorded.slice(0, originalHistory.length)).toEqual(originalHistory);

            // The legacy audience store has no FK, so the complete FK graph cannot prove its presence.
            const [legacy] = await runner.query('SHOW CREATE TABLE entity_permissions') as Array<Record<string, string>>;
            const definition = legacy?.['Create Table'];
            if (!definition) throw new Error('Expected the registered legacy audience table');
            await runner.query('DROP TABLE entity_permissions');
            await expectRefusal('missing baseline table entity_permissions');
            await runner.query(definition);

            // Canonical columns and keys are complete before the next phase creates normalized policy tables.
            const interruption = new Error('Fixture interruption before normalized storage creation');
            const query = runner.query.bind(runner);
            const observer = vi.spyOn(runner, 'query').mockImplementation((sql, values, structured?: true) => {
                if (/^CREATE TABLE `permission_/u.test(sql)) throw interruption;
                return structured ? query(sql, values, true) : query(sql, values);
            });
            try {
                await expect(uuid.up(runner)).rejects.toBe(interruption);
            } finally {
                observer.mockRestore();
            }
            expect(await readNativeFixtureHistory()).toEqual(recorded);

            // Canonical identity storage does not replace the required Activity capacity protection.
            await runner.query('DROP TRIGGER trg_check_slot_role_limit');
            await expectRefusal('unclassified trigger dependencies');
            expect(await readNativeFixtureHistory()).toEqual(recorded);
            await runner.query(released.triggerDdl);

            const key = (await runner.getTable('profiles'))?.foreignKeys.find(candidate =>
                candidate.columnNames.join() === 'guest_id' && candidate.referencedTableName === 'guests');
            if (!key?.name) throw new Error('Expected the frozen Profile-to-Guest reference');
            await runner.query(`ALTER TABLE profiles DROP FOREIGN KEY ${runner.dataSource.driver.escape(key.name)}`);
            await runner.query(`CREATE TABLE uuid_fixture_unknown_incoming (
                id int NOT NULL PRIMARY KEY, profile_id varchar(36) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
                CONSTRAINT uuid_fixture_unknown_incoming_profile FOREIGN KEY (profile_id) REFERENCES profiles(id)
                ) ENGINE=InnoDB`);
            await runner.query('INSERT INTO uuid_fixture_unknown_incoming (id, profile_id) VALUES (?, ?)', [1, profileId]);
            await expectRefusal('unclassified physical reference');
            expect(await readNativeFixtureHistory()).toEqual(recorded);
        } finally {
            try {
                if (prior.isInitialized) await prior.destroy();
            } finally {
                if (reference.isInitialized) {
                    try { await reference.synchronize(true); }
                    finally { await reference.destroy(); }
                }
            }
        }
    }), 120_000);

    /** Refuse server-level engine restrictions before touching application objects. */
    it('refuses InnoDB unavailability or substitution before baseline writes', withIntegrationDatabaseFixture(async () => {
        const migration = new EstablishBaseline1790985600001();
        const query = vi.spyOn(runner, 'query');
        try {
            // Override only capability results. The call count detects any attempted schema access before refusal.
            query.mockResolvedValueOnce([{support: 'NO'}]);
            await expect(migration.up(runner)).rejects.toThrow('The baseline requires InnoDB support');
            expect(query).toHaveBeenCalledTimes(1);
            expect(query).toHaveBeenLastCalledWith(expect.stringContaining('information_schema.ENGINES'));

            for (const setting of [
                {Variable_name: 'enforce_storage_engine', Value: 'MyISAM'},
                {Variable_name: 'disabled_storage_engines', Value: 'ARCHIVE, InnoDB'},
            ]) {
                query.mockClear();
                query.mockResolvedValueOnce([{support: 'DEFAULT'}]).mockResolvedValueOnce([setting]);
                await expect(migration.up(runner)).rejects.toThrow('The baseline requires the server to honor explicit InnoDB creation');
                expect(query).toHaveBeenCalledTimes(2);
                expect(query).toHaveBeenLastCalledWith(expect.stringContaining('SHOW SESSION VARIABLES'));
            }
        } finally {
            query.mockRestore();
        }

        // Real metadata permits an alternate server default when explicit InnoDB is available.
        const [{engine}] = await runner.query('SELECT @@SESSION.default_storage_engine AS engine');
        await runner.query('SET SESSION default_storage_engine = ?', ['MyISAM']);
        try {
            await expect(migration.up(runner)).rejects.toThrow('Fresh baseline setup requires an empty database');
        } finally {
            await runner.query('SET SESSION default_storage_engine = ?', [engine]);
        }
    }));

    /** Prove fresh native bootstrap through the same ordered registry and independently synchronized schema parity. */
    it('[mysql] bootstraps an empty database through the ordinary migration command', withIntegrationDatabaseFixture(async () => {
        const connection = AppDataSource.options;
        const ordinaryOptions = OperatorDataSource.options;
        if ((connection.type !== 'mariadb' && connection.type !== 'mysql')
            || (ordinaryOptions.type !== 'mariadb' && ordinaryOptions.type !== 'mysql')) throw new Error('Expected a disposable SQL fixture');
        const {type, host, port, username, password, database} = connection;
        if (typeof database !== 'string' || !/test/i.test(database) || database !== process.env.TEST_DB_NAME
            || await runner.getCurrentDatabase() !== database) throw new Error('Bootstrap requires the selected disposable database');

        const options = {...ordinaryOptions, type, host, port, username, password, database};
        const reference = new DataSource({...options, migrations: []});
        const ordinary = new DataSource(options);
        const configuration = await mkdtemp(join(tmpdir(), 'surveyor-migration-command-'));
        const settingsFile = join(configuration, 'settings.csv');
        const environment = {...process.env, NODE_ENV: 'test', SETTINGS_FILE: settingsFile, E2E_DOTENV_FILE: settingsFile,
            DB_TYPE: type, DB_HOST: host, DB_PORT: String(port), DB_NAME: database, DB_USER: username, DB_PASSWORD: password,
            TS_NODE_PROJECT: './tsconfig.server.json'};

        /** Run the exact settings-aware entry used by npm on the already admitted disposable target. */
        async function runOperator(command: string): Promise<string> {

            // The native CLI emits SQL for the entire baseline. Capture it through
            // completion and keep the returned stdout available for migration:show.
            const result = await promisify(execFile)(process.execPath,
                ['--require', require.resolve('ts-node/register'), 'scripts/runMigration.ts', command, 'migrationDataSource.ts'],
                {env: environment, maxBuffer: 32 * 1024 * 1024});
            return result.stdout;
        }

        try {
            await writeFile(settingsFile, '', {flag: 'wx'});
            await reference.initialize();
            await reference.synchronize(true);
            const synchronized = await snapshotMigrationDatabase(runner);
            await reference.dropDatabase();
            expect(await runner.query('SHOW TABLES')).toEqual([]);
            await ordinary.initialize();

            // The native executor can create its ledger, but the baseline must leave an unrelated schema untouched.
            await runner.query('CREATE TABLE unrelated_bootstrap_fixture (id int NOT NULL PRIMARY KEY)');
            const unrelated = await snapshotMigrationDatabase(runner);
            await expect(ordinary.runMigrations()).rejects.toThrow('Fresh baseline setup requires an empty database');
            expect(await snapshotMigrationDatabase(runner, name => name !== 'migrations')).toEqual(unrelated);
            expect(await runner.query('SELECT name FROM migrations')).toEqual([]);
            await runner.query('DROP TABLE unrelated_bootstrap_fixture');
            await removeFixtureMigrationHistory();

            // Empty setup creates the actual release input and uses the same forward transitions as the upgrade.
            expect(OperatorDataSource.constructor).toBe(DataSource);
            const expectedMigrations = migrations.map(entry => entry.name);
            expect(expectedMigrations.slice(0, baselineSequence.length)).toEqual(baselineSequence);
            await runOperator('migration:run');
            expect(await runner.query('SELECT name FROM migrations ORDER BY id')).toEqual(expectedMigrations.map(name => ({name})));
            const established = await snapshotMigrationDatabase(runner);
            await expectReleasedStayReference();
            expect(compareSynchronizedSchemas(synchronized, established,
                {allowForeignKeyIndexReordering: true, allowColumnReordering: true, releasedDefinitions: true}))
                .toEqual({added: [], removed: [], changed: []});
            const shown = await runOperator('migration:show');
            expect(shown).not.toMatch(/^\[ \]/mu);
            for (const name of expectedMigrations) expect(shown).toContain(name);
            expect(await ordinary.runMigrations()).toEqual([]);
            expect(await snapshotMigrationDatabase(runner)).toEqual(established);

            // Empty setup can be undone even after the current application has stored data.
            await runner.query(`INSERT INTO users (id, username, name, email)
                VALUES (1, 'fresh-owner', 'Fresh owner', 'fresh@example.invalid')`);
            const history = await readNativeFixtureHistory();
            await runOperator('migration:revert');
            expect(await readNativeFixtureHistory()).toEqual(history.slice(0, -1));
            await revertNativeSequence(ordinary, history.slice(0, -1), 0);
            expect((await snapshotMigrationDatabase(runner)).map(table => table.name)).toEqual(['migrations']);
        } finally {
            try {
                if (ordinary.isInitialized) await ordinary.destroy();
            } finally {
                try {
                    if (reference.isInitialized) {
                        try { await reference.synchronize(true); }
                        finally { await reference.destroy(); }
                    }
                } finally {
                    await unlink(settingsFile).catch(error => { if (error.code !== 'ENOENT') throw error; });
                    await rmdir(configuration);
                }
            }
        }
    }), 120_000);

    /** Continue exact fresh setup through the first table, final table and completed trigger boundaries. */
    it('[mysql] resumes interrupted fresh baseline setup through TypeORM', withIntegrationDatabaseFixture(async () => {
        await withFreshBaselineFixture(async native => {
            await interruptBaselineAfter(native, /^CREATE TABLE `entity_permissions` /u, () => native.runMigrations());
            expect((await snapshotMigrationDatabase(runner)).map(table => table.name)).toEqual(['entity_permissions', 'migrations']);
            expect(await readNativeFixtureHistory()).toEqual([]);

            // An otherwise matching first step cannot be adopted with a different width or collation.
            for (const definition of ['varchar(31) NOT NULL', 'varchar(32) COLLATE utf8mb4_bin NOT NULL']) {
                await runner.query(`ALTER TABLE entity_permissions MODIFY entity_type ${definition}`);
                const mismatched = await snapshotMigrationDatabase(runner);
                await expect(native.runMigrations()).rejects.toThrow('table definition differs for entity_permissions');
                expect(await snapshotMigrationDatabase(runner)).toEqual(mismatched);
            }
            await runner.query('ALTER TABLE entity_permissions MODIFY entity_type varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL');

            // Retry with the server's nondefault display settings, then stop again before trigger creation.
            const displaySetup = ['SET SESSION sql_quote_show_create = 0'];
            if (native.options.type === 'mariadb') {
                displaySetup.push("SET SESSION sql_mode = 'ANSI_QUOTES,NO_FIELD_OPTIONS,NO_KEY_OPTIONS,NO_TABLE_OPTIONS'");
            } else {
                displaySetup.push("SET SESSION sql_mode = 'ANSI_QUOTES'");
                const options: MigrationSessionSettingRow[] = await runner.query(`SHOW SESSION VARIABLES
                    WHERE Variable_name IN ('show_create_table_skip_secondary_engine', 'show_create_table_verbosity')`);
                if (options.some(option => option.Variable_name === 'show_create_table_skip_secondary_engine')) {
                    displaySetup.push('SET SESSION show_create_table_skip_secondary_engine = 1');
                }
                if (options.some(option => option.Variable_name === 'show_create_table_verbosity')) {
                    displaySetup.push('SET SESSION show_create_table_verbosity = 1');
                }
            }
            await interruptBaselineAfter(native, /^CREATE TABLE `activity_assignment_roles` /u, () => native.runMigrations(), displaySetup);
            const completeTables = await snapshotMigrationDatabase(runner, name => name !== 'migrations');
            expect(completeTables.map(table => table.name)).toEqual(Object.keys(baselineSchema.mysql).sort());
            expect(completeTables.every(table => table.triggers.length === 0)).toBe(true);
            expect(await readNativeFixtureHistory()).toEqual([]);

            // Even an exact complete schema is foreign to fresh setup while application rows exist.
            const guestId = randomUUID();
            await runner.query('INSERT INTO guests (id, username, token) VALUES (?, ?, ?)', [guestId, 'fixture-guest', 'fixture-token']);
            const populated = await snapshotMigrationDatabase(runner);
            await expect(native.runMigrations()).rejects.toThrow('table guests contains application rows');
            expect(await snapshotMigrationDatabase(runner)).toEqual(populated);
            await runner.query('DELETE FROM guests WHERE id = ?', [guestId]);

            // Lose the trigger result as well. The next invocation must preserve the same trigger and all tables.
            await interruptBaselineAfter(native, /^CREATE TRIGGER trg_check_slot_role_limit\s/u, () => native.runMigrations());
            const completed = await snapshotMigrationDatabase(runner, name => name !== 'migrations');
            expect(completed.flatMap(table => table.triggers)).toHaveLength(1);
            expect(completed.map(({triggers: _, ...table}) => table))
                .toEqual(completeTables.map(({triggers: _, ...table}) => table));
            expect(await readNativeFixtureHistory()).toEqual([]);
            expect((await native.runMigrations()).map(entry => entry.name)).toEqual([baselineSequence[0]]);
            expect((await readNativeFixtureHistory()).map(entry => entry.name)).toEqual([baselineSequence[0]]);
            expect(await snapshotMigrationDatabase(runner, name => name !== 'migrations')).toEqual(completed);
        });
    }), 120_000);

    /** Complete native fresh reversal only after the physical drop is already complete. */
    it('[mysql] records interrupted fresh baseline reversal through TypeORM', withIntegrationDatabaseFixture(async () => {
        await withFreshBaselineFixture(async native => {
            expect((await native.runMigrations()).map(entry => entry.name)).toEqual([baselineSequence[0]]);
            const recorded = await readNativeFixtureHistory();
            await interruptBaselineAfter(native, /^DROP TABLE `activity_assignment_roles`,/u, () => native.undoLastMigration());
            expect((await snapshotMigrationDatabase(runner)).map(table => table.name)).toEqual(['migrations']);
            expect(await readNativeFixtureHistory()).toEqual(recorded);

            // An exact remaining baseline table still makes the interrupted reverse ambiguous.
            const {type} = AppDataSource.options;
            expect(type === 'mariadb' || type === 'mysql').toBe(true);
            await runner.query(baselineSchema[type === 'mariadb' ? 'mariadb' : 'mysql'].entity_permissions);
            const partial = await snapshotMigrationDatabase(runner);
            await expect(native.undoLastMigration()).rejects.toThrow('Cannot revert fresh baseline setup with an unexpected table inventory');
            expect(await snapshotMigrationDatabase(runner)).toEqual(partial);
            await runner.query('DROP TABLE entity_permissions');

            // Tables alone do not define an empty application schema.
            await runner.query('CREATE PROCEDURE baseline_reversal_fixture() SELECT 1');
            try {
                await expect(native.undoLastMigration()).rejects.toThrow('Cannot revert fresh baseline setup with an unexpected table inventory');
                expect(await readNativeFixtureHistory()).toEqual(recorded);
            } finally {
                await runner.query('DROP PROCEDURE baseline_reversal_fixture');
            }

            // The regular native executor removes the same record and writes no application objects.
            await native.undoLastMigration();
            expect(await readNativeFixtureHistory()).toEqual([]);
            expect((await snapshotMigrationDatabase(runner)).map(table => table.name)).toEqual(['migrations']);
        });
    }), 120_000);

    /** Revert the first migration's own schema and retain the adopted installation's tables and ledger. */
    it('[mysql] reverses its own baseline setup and preserves an adopted baseline through TypeORM', withIntegrationDatabaseFixture(async () => {
        const connection = AppDataSource.options;
        const ordinaryOptions = OperatorDataSource.options;
        if ((connection.type !== 'mariadb' && connection.type !== 'mysql')
            || (ordinaryOptions.type !== 'mariadb' && ordinaryOptions.type !== 'mysql')) throw new Error('Expected a disposable SQL fixture');
        const {type, host, port, username, password, database} = connection;
        if (typeof database !== 'string' || !/test/i.test(database) || database !== process.env.TEST_DB_NAME
            || await runner.getCurrentDatabase() !== database) throw new Error('Reversion requires the selected disposable database');

        const options = {...ordinaryOptions, type, host, port, username, password, database};
        const reference = new DataSource({...options, migrations: []});
        const baseline = new DataSource({...options, migrations: [EstablishBaseline1790985600001]});
        try {
            await reference.initialize();
            await baseline.initialize();
            await reference.dropDatabase();

            expect((await baseline.runMigrations()).map(entry => entry.name)).toEqual([baselineSequence[0]]);
            await expectReleasedStayReference();
            await runner.query(`INSERT INTO users (id, username, name, email)
                VALUES (1, 'setup-owner', 'Setup owner', 'setup@example.invalid')`);
            await baseline.undoLastMigration();
            const reverted = await snapshotMigrationDatabase(runner);
            expect(reverted.map(table => table.name)).toEqual(['migrations']);
            expect(await readNativeFixtureHistory()).toEqual([]);

            // Rebuild the independent released fixture, then retain every existing application table and record.
            await installReleasedCheckpoint(await readReleasedCheckpoint(type));
            const originalHistory = await seedRepresentativeBaselineHistory(reference);
            await runner.query(`INSERT INTO users (id, username, name, email)
                VALUES (1, 'released-owner', 'Released owner', 'release@example.invalid')`);
            const released = await snapshotMigrationDatabase(runner, name => name !== 'migrations');
            expect((await baseline.runMigrations()).map(entry => entry.name)).toEqual([baselineSequence[0]]);
            expect(await snapshotMigrationDatabase(runner, name => name !== 'migrations')).toEqual(released);
            await baseline.undoLastMigration();
            expect(await readNativeFixtureHistory()).toEqual(originalHistory);
            expect(await snapshotMigrationDatabase(runner, name => name !== 'migrations')).toEqual(released);
        } finally {
            try {
                if (baseline.isInitialized) await baseline.destroy();
            } finally {
                if (reference.isInitialized) {
                    try { await reference.synchronize(true); }
                    finally { await reference.destroy(); }
                }
            }
        }
    }), 120_000);

    /** Exercise the conversion's native crash and ledger boundaries after the historical identity transitions. */
    it('[mysql] converts and retires predecessor permissions through the ordinary TypeORM executor', withIntegrationDatabaseFixture(async () => {
        const connection = AppDataSource.options;
        const ordinaryOptions = OperatorDataSource.options;
        if ((connection.type !== 'mariadb' && connection.type !== 'mysql')
            || (ordinaryOptions.type !== 'mariadb' && ordinaryOptions.type !== 'mysql')) throw new Error('Expected a disposable SQL fixture');
        const {type, host, port, username, password, database} = connection;
        if (typeof database !== 'string' || !/test/i.test(database) || database !== process.env.TEST_DB_NAME
            || await runner.getCurrentDatabase() !== database) throw new Error('Migration test requires the selected disposable database');

        const migration = ConvertPermissions1795564800000;
        const precedingMigrations = migrations.slice(
            migrations.indexOf(EstablishBaseline1790985600001) + 1, migrations.indexOf(migration));
        const connectionOptions = {type, host, port, username, password, database} as const;
        const synchronizing = new DataSource({...ordinaryOptions, ...connectionOptions});
        const preceding = new DataSource({...ordinaryOptions, ...connectionOptions, migrations: precedingMigrations});
        const ordinary = new DataSource({...ordinaryOptions, ...connectionOptions, migrations: [...precedingMigrations, migration]});
        const changedTables = new Set([...predecessorTables, 'migrations', 'permission_audience_policies',
            'permission_personal_policies', 'permission_acceptances']);
        const history = () => runner.query('SELECT name FROM migrations ORDER BY `timestamp`, id');

        /** Snapshot rows, shape and triggers without comparing data-dependent auto-increment counters. */
        async function durableState() {
            return (await snapshotMigrationDatabase(runner)).map(table =>
                ({...table, definition: table.definition.replace(/\sAUTO_INCREMENT=\d+\b/u, '')}));
        }

        /** Inject a lost execution result only after the real selected statement completes on the executor's own connection. */
        async function interruptAfter(statement: RegExp): Promise<void> {
            const failure = new Error('Interrupted after the selected native migration statement');
            const original = ordinary.createQueryRunner.bind(ordinary);
            const runnerSpy = vi.spyOn(ordinary, 'createQueryRunner').mockImplementation(mode => {
                const executing = original(mode);
                const query = executing.query.bind(executing);
                vi.spyOn(executing, 'query').mockImplementation(async (sql, values, structured?: true) => {
                    const result = structured ? await query(sql, values, true) : await query(sql, values);
                    if (statement.test(sql)) throw failure;
                    return result;
                });
                return executing;
            });
            try {
                await expect(ordinary.runMigrations()).rejects.toBe(failure);
            } finally {
                runnerSpy.mockRestore();
            }
        }

        try {
            // Capture an independent production sync schema before reconstructing the populated upgrade predecessor.
            await synchronizing.initialize();
            await synchronizing.synchronize(true);
            const synchronized = await snapshotMigrationDatabase(runner);
            for (const table of predecessorTables) expect(synchronized.map(entry => entry.name)).not.toContain(table);
            await synchronizing.destroy();
            await createPredecessorPermissionTables(predecessor);
            for (const table of [...PERMISSION_STORAGE_TABLES].reverse()) await runner.query(`DROP TABLE \`${table}\``);
            await runner.query('ALTER TABLE session DROP COLUMN permission_link_confirmation');
            await runner.query(baselineSchema.triggerDdl);

            // This fixture starts after baseline setup. Install its released trigger and record the active preceding
            // migrations without applying fresh bootstrap to a purpose-built predecessor.
            expect(await runner.hasTable('migrations')).toBe(false);
            await preceding.initialize();
            expect((await preceding.runMigrations()).map(entry => entry.name)).toEqual(precedingMigrations.map(entry => entry.name));
            await preceding.destroy();
            const recorded = await history();
            expect(recorded).not.toContainEqual({name: migration.name});

            const {owner, recipient, child, item, legacy, personal, insertOrphans} = await seedOrphanCleanupSources();
            const drivers = await AppDataSource.getRepository(DriversList).save({id: randomUUID(), owner, title: 'Legacy offers'});
            const activity = await AppDataSource.getRepository(ActivityPlan).save({
                id: randomUUID(), owner, title: 'Legacy activities', startDate: '2026-08-06', endDate: '2026-08-06',
            });
            const offer = await AppDataSource.getRepository(DriversItem).save(createDriversItemEntity({entity: drivers, profile: owner}));
            const slot = await AppDataSource.getRepository(ActivitySlot).save(createActivitySlotEntity({entity: activity, profile: owner}));
            await AppDataSource.getRepository(PackingAssignment).save({entity: child, item, profile: recipient});
            await AppDataSource.getRepository(DriversAssignment).save({entity: drivers, item: offer, profile: recipient});
            await AppDataSource.getRepository(ActivityAssignment).save({entity: activity, item: slot, profile: recipient});
            await legacy.update({id: 20}, {perms: 2147483649});
            await personal.save({id: 21, entityType: 'driversItem', entityId: offer.id, profile: recipient, createdBy: 42, perms: 256});
            await legacy.save({id: 22, entityType: 'activitySlot', entityId: slot.id, audience: 'participant', perms: 1});
            await insertOrphans();
            await runner.query('INSERT INTO session (id, expiredAt, json, permission_link_confirmation) VALUES (?, ?, ?, ?)',
                ['normal-conversion-session', 1_900_000_000_000, '{"fixture":true}', 'b'.repeat(64)]);
            await ordinary.initialize();
            expect(ordinary.migrations.map(entry => entry.name ?? entry.constructor.name)).toContain(migration.name);
            expect(await ordinary.showMigrations()).toBe(true);

            // The physical FK accepts the indexed spelling, but the typed parent must also match byte for byte.
            await runner.query('UPDATE packing_items SET entity_id = ?, updated_at = updated_at WHERE id = ?', [child.id.toUpperCase(), item.id]);
            try {
                const invalid = await durableState();
                await expect(ordinary.runMigrations()).rejects.toThrow('missing or noncanonical legacy item parent');
                expect(await durableState()).toEqual(invalid);
                expect(await history()).toEqual(recorded);
            } finally {
                await runner.query('UPDATE packing_items SET entity_id = ?, updated_at = updated_at WHERE id = ?', [child.id, item.id]);
            }

            const original = await durableState();
            await interruptAfter(/^INSERT INTO `permission_audience_policies`/u);
            expect(await durableState()).toEqual(original);
            expect(await history()).toEqual(recorded);
            await interruptAfter(/^DELETE FROM `entity_admin_assignments`$/u);
            expect(await durableState()).toEqual(original);
            expect(await history()).toEqual(recorded);

            // A DROP can survive while TypeORM has not recorded completion. At that point the original rows and their converted target were committed together.
            const drop = /^DROP TABLE `(?:entity_permissions|entity_admin_assignments)`/u;
            await interruptAfter(drop);
            await ordinary.destroy();
            expect(await history()).toEqual(recorded);
            const present = [];
            for (const table of predecessorTables) {
                if (await runner.hasTable(table)) present.push(table);
            }
            expect(present).toHaveLength(1);
            const [retained] = await runner.query('SELECT COUNT(*) AS count FROM ' + runner.connection.driver.escape(present[0]!));
            expect(Number(retained.count)).toBe(0);

            expect(await AppDataSource.getRepository(PermissionAudiencePolicy).countBy({resourceId: child.id})).toBe(2);
            expect(await AppDataSource.getRepository(PermissionPersonalPolicy).find())
                .toMatchObject([{id: 15, resourceType: 'packing', resourceId: child.id, createdBy: 42}]);
            const convertedAudience = await AppDataSource.getRepository(PermissionAudiencePolicy).find();
            expect(convertedAudience.map(({resourceType, resourceId, audience}) => ({resourceType, resourceId, audience})))
                .toEqual(expect.arrayContaining([
                    {resourceType: 'drivers', resourceId: drivers.id, audience: 'profile'},
                    {resourceType: 'activity', resourceId: activity.id, audience: 'profile'},
                ]));
            expect(convertedAudience).toHaveLength(5);
            expect(convertedAudience.find(policy => policy.resourceId === child.id && policy.audience === 'profile')?.policyData)
                .toEqual(inlinePolicyData('packing', [
                    {capability: 'description.read', responsibility: 'use', value: 'allow'},
                    {capability: 'items.own.manage', responsibility: 'use', value: 'allow'},
                    {capability: 'items.description.edit', responsibility: 'use', value: 'allow'},
                    {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                    {capability: 'self.contribute', responsibility: 'use', value: 'allow'},
                    {capability: 'participants.read', responsibility: 'use', value: 'allow'},
                ]));
            expect(convertedAudience.find(policy => policy.resourceId === drivers.id)?.policyData).toEqual(inlinePolicyData('drivers', [
                {capability: 'description.read', responsibility: 'use', value: 'allow'},
                {capability: 'items.own.manage', responsibility: 'use', value: 'allow'},
                {capability: 'drivers.assignments.ownOffers.manage', responsibility: 'use', value: 'allow'},
            ]));
            expect(convertedAudience.find(policy => policy.resourceId === activity.id)?.policyData).toEqual(inlinePolicyData('activity', [
                {capability: 'description.read', responsibility: 'use', value: 'allow'},
                {capability: 'items.own.manage', responsibility: 'use', value: 'allow'},
                {capability: 'activity.sharedText.read', responsibility: 'use', value: 'allow'},
                {capability: 'activity.assignments.ownSlots.manage', responsibility: 'use', value: 'allow'},
            ]));
            expect(await AppDataSource.getRepository(PermissionAcceptance).find({
                select: {resourceType: true, resourceId: true, capability: true, responsibility: true},
            })).toEqual([{resourceType: 'packing', resourceId: child.id, capability: 'resource.title.edit', responsibility: 'use'}]);

            // Continue the empty surviving suffix and then recover from both tables absent before the native ledger record.
            await ordinary.initialize();
            await interruptAfter(drop);
            await ordinary.destroy();
            for (const table of predecessorTables) expect(await runner.hasTable(table)).toBe(false);
            expect(await history()).toEqual(recorded);

            await ordinary.initialize();
            expect((await ordinary.runMigrations()).map(entry => entry.name)).toEqual([migration.name]);
            expect(await history()).toEqual([...recorded, {name: migration.name}]);
            const completed = await durableState();
            expect(completed.filter(table => !changedTables.has(table.name)))
                .toEqual(original.filter(table => !changedTables.has(table.name)));
            expect(compareSynchronizedSchemas(synchronized, completed)).toEqual({added: [], removed: [], changed: []});

            // A later legitimate normalized edit survives an ordinary repeated migration run.
            await AppDataSource.getRepository(PermissionAudiencePolicy).insert({resourceType: 'packing', resourceId: child.id,
                audience: 'everyone', policyData: inlinePolicyData('packing')});
            const withEdit = await durableState();
            expect(await ordinary.runMigrations()).toEqual([]);
            expect(await durableState()).toEqual(withEdit);
        } finally {
            if (synchronizing.isInitialized) await synchronizing.destroy();
            if (ordinary.isInitialized) await ordinary.destroy();
            if (preceding.isInitialized) await preceding.destroy();
            await removeFixtureMigrationHistory();
        }
    }), 120_000);

    /** Native CR1 when both sources are already absent keeps every independently authored application row and definition. */
    it('[mysql] keeps authored synchronized rows on native conversion without predecessor tables', withIntegrationDatabaseFixture(async () => {
        const connection = AppDataSource.options;
        const ordinaryOptions = OperatorDataSource.options;
        if ((connection.type !== 'mariadb' && connection.type !== 'mysql')
            || (ordinaryOptions.type !== 'mariadb' && ordinaryOptions.type !== 'mysql')) throw new Error('Expected a disposable SQL fixture');
        const {type, host, port, username, password, database} = connection;
        if (typeof database !== 'string' || !/test/i.test(database) || database !== process.env.TEST_DB_NAME
            || await runner.getCurrentDatabase() !== database) throw new Error('Source-free conversion requires the selected disposable database');

        const migration = ConvertPermissions1795564800000;
        const ordinary = new DataSource({...ordinaryOptions, type, host, port, username, password, database, migrations: [migration]});
        try {
            await ordinary.initialize();
            await dropPredecessorPermissionTables(predecessor);
            const owner = await persistIntegrationProfile();
            const event = await ordinary.getRepository(Event).save({
                id: randomUUID(), owner: {id: owner.id}, title: 'Synchronized Event', startDate: '2027-06-01', endDate: '2027-06-03',
            });
            await ordinary.getRepository(PermissionAudiencePolicy).insert({
                resourceType: 'event', resourceId: event.id, audience: 'everyone',
                policyData: inlinePolicyData('event', [{capability: 'resource.read', responsibility: 'use', value: 'deny'}]),
            });
            await runner.query('INSERT INTO session (id, expiredAt, json, permission_link_confirmation) VALUES (?, ?, ?, ?)',
                ['synchronized-bootstrap-session', 1_900_000_000_000, '{"fixture":true}', 'c'.repeat(64)]);

            const synchronized = await snapshotMigrationDatabase(runner);
            const synchronizedTables = synchronized.map(table => table.name);
            for (const table of predecessorTables) expect(synchronizedTables).not.toContain(table);
            expect(synchronizedTables).not.toContain('migrations');
            const sentinelTables = new Set(['users', 'profiles', 'events', 'permission_audience_policies', 'session']);
            const synchronizedSentinels = synchronized.filter(table => sentinelTables.has(table.name));
            expect(synchronizedSentinels).toHaveLength(sentinelTables.size);
            for (const table of synchronizedSentinels) expect(table.rows).toHaveLength(1);
            expect(synchronizedSentinels.find(table => table.name === 'events')?.rows[0]).toContain(event.id);

            const logQuery = vi.spyOn(ordinary.logger, 'logQuery');
            try {
                expect((await ordinary.runMigrations()).map(entry => entry.name)).toEqual([migration.name]);

                // Recording the conversion is the only native write. Unrelated routine visibility cannot veto this start.
                const mutation = /^\s*(?:INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|TRUNCATE|RENAME|REPLACE)\b/iu;
                const firstQueries = logQuery.mock.calls.map(([sql]) => sql);
                expect(firstQueries.some(sql => /ROUTINE_DEFINITION/iu.test(sql))).toBe(false);
                expect(firstQueries.filter(sql => mutation.test(sql))).toEqual([
                    expect.stringMatching(/^CREATE TABLE (?:`[^`]+`\.)?`migrations`[\s(]/iu),
                    expect.stringMatching(/^INSERT INTO (?:`[^`]+`\.)?`migrations`[\s(]/iu),
                ]);
                expect(await runner.query('SELECT name FROM migrations ORDER BY `timestamp`, id')).toEqual([{name: migration.name}]);
                expect(await ordinary.showMigrations()).toBe(false);
                const completed = await snapshotMigrationDatabase(runner);
                expect(completed.filter(table => table.name !== 'migrations')).toEqual(synchronized);

                logQuery.mockClear();
                expect(await ordinary.runMigrations()).toEqual([]);
                expect(logQuery.mock.calls.some(([sql]) => mutation.test(sql))).toBe(false);
                expect(await snapshotMigrationDatabase(runner)).toEqual(completed);
            } finally {
                logQuery.mockRestore();
            }
        } finally {
            if (ordinary.isInitialized) await ordinary.destroy();
            await removeFixtureMigrationHistory();
        }
    }), 120_000);

    /** Native reversal preserves Participant headers without enrolling an additional child recipient. */
    it('[mysql] retains Participant policy headers without broadening child grants on native reversal', withIntegrationDatabaseFixture(async () => {
        const options = AppDataSource.options;
        if ((options.type !== 'mariadb' && options.type !== 'mysql')
            || typeof options.database !== 'string' || !/test/i.test(options.database)
            || options.database !== process.env.TEST_DB_NAME || await runner.getCurrentDatabase() !== options.database) {
            throw new Error('Native reversal requires the selected disposable database');
        }

        const migration = ConvertPermissions1795564800000;
        const ordinary = new DataSource({...options, migrations: [migration], migrationsTransactionMode: 'each',
            synchronize: false, migrationsRun: false, dropSchema: false});
        try {
            await ordinary.initialize();
            await dropPredecessorPermissionTables(predecessor);
            expect(await runner.hasTable('migrations')).toBe(false);
            expect((await ordinary.runMigrations()).map(entry => entry.name)).toEqual([migration.name]);

            const eventOwner = await persistIntegrationProfile();
            const listOwner = await persistIntegrationProfile();
            const registrant = await persistIntegrationProfile();
            const day = '2027-06-01';
            const event = await ordinary.getRepository(Event).save({
                id: randomUUID(), owner: eventOwner, title: 'Reversal participant scope',
                startDate: day, endDate: day,
            });
            const linked = await ordinary.getRepository(PackingList).save({
                id: randomUUID(), owner: listOwner, event, title: 'Linked list with a different owner',
            });
            const standalone = await ordinary.getRepository(PackingList).save({
                id: randomUUID(), owner: eventOwner, title: 'Standalone list eligible for a later association',
            });
            const registration = await ordinary.getRepository(EventRegistration).save({
                event, profile: registrant, arrivalDate: day, departureDate: day,
            });
            const titleEdit = {capability: 'resource.title.edit', responsibility: 'use'} as const;
            const decisions = [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {capability: 'description.read', responsibility: 'use', value: 'allow'},
                {...titleEdit, value: 'allow'},
            ] as const;
            const audience = ordinary.getRepository(PermissionAudiencePolicy);
            await audience.save([
                {resourceType: 'event', resourceId: event.id, audience: 'participant', policyData: inlinePolicyData('event', decisions)},
                ...[linked, standalone].map(list => ({
                    resourceType: 'packing' as const, resourceId: list.id, audience: 'participant' as const,
                    policyData: inlinePolicyData('packing', decisions),
                })),
            ]);
            const headers: Array<Pick<PermissionAudiencePolicy, 'id' | 'resourceType' | 'resourceId' | 'audience'>> = await runner.query(`SELECT
                resource_type AS resourceType, resource_id AS resourceId, id, audience,
                DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s.%f') AS createdAt,
                DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s.%f') AS updatedAt
                FROM permission_audience_policies ORDER BY id`);

            await ordinary.transaction(async manager => {
                for (const profile of [registrant, eventOwner]) {
                    const result = await getPreparedPermissionsOnManager(manager, {
                        resource: {resourceType: 'packing', resourceId: linked.id},
                        recipient: {accountKind: 'fullAccount', profileId: profile.id},
                    });
                    if (result.status !== 'complete') throw new Error('Expected complete Participant scope evidence');
                    expect(preparedPermissionsAllow(result.policy, [titleEdit])).toBe(profile.id === registrant.id);
                }
            });

            await ordinary.undoLastMigration();
            expect(await runner.query(`SELECT entity_type AS resourceType, entity_id AS resourceId, id, audience,
                DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s.%f') AS createdAt,
                DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s.%f') AS updatedAt, perms
                FROM entity_permissions ORDER BY id`)).toEqual(headers.map(row => ({
                ...row, perms: row.resourceType === 'event' ? 8192 | 1 : 0,
            })));
            expect(await audience.count()).toBe(0);
            expect(await readNativeFixtureHistory()).toEqual([]);
            expect(await ordinary.getRepository(EventRegistration).existsBy({id: registration.id})).toBe(true);
        } finally {
            try { if (ordinary.isInitialized) await ordinary.destroy(); }
            finally { await removeFixtureMigrationHistory(); }
        }
    }));

    /** Preserve receiving layouts and absolute predecessor times on conversion, interruption and no-op retry. */
    it('[mysql] preserves existing receiving column positions while converting tracked rows', withIntegrationDatabaseFixture(async () => {
        const actor = await persistIntegrationProfile();
        const recipient = await persistIntegrationProfile();
        const list = await AppDataSource.getRepository(PackingList).save({
            id: randomUUID(), owner: actor, title: 'Existing legacy policy resource',
        });
        await runner.query('INSERT INTO session (id, expiredAt, json, permission_link_confirmation) VALUES (?, ?, ?, ?)',
            ['existing-receiving-session', 1_900_000_000_000, '{"fixture":true}', 'p'.repeat(64)]);
        const owned = new Set(['permission_personal_policies', 'session']);
        const synchronized = await snapshotMigrationDatabase(runner, name => owned.has(name));
        const [{timeZone}] = await runner.query('SELECT @@session.time_zone AS timeZone');
        const migration = new ConvertPermissions1795564800000();
        const execute = runner.query.bind(runner);

        /** Observe actual converter statements and optionally stop before the first native predecessor drop. */
        async function convertWithoutReceivingAlter(interruption?: Error): Promise<void> {
            const observed = vi.spyOn(runner, 'query').mockImplementation(async (sql, values, structured?: true) => {
                if (interruption && /^\s*DROP TABLE /iu.test(sql)) throw interruption;
                return structured ? execute(sql, values, true) : execute(sql, values);
            });
            try {
                if (interruption) await expect(migration.up(runner)).rejects.toBe(interruption);
                else await migration.up(runner);
                expect(observed.mock.calls.some(([sql]) => /^\s*ALTER TABLE /iu.test(sql))).toBe(false);
            } finally {
                observed.mockRestore();
            }
        }

        try {
            // Recreate the earlier column layout while leaving values and constraints intact.
            await runner.query(`ALTER TABLE permission_personal_policies
                MODIFY COLUMN created_at timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) FIRST,
                MODIFY COLUMN updated_at timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) AFTER created_at,
                MODIFY COLUMN created_by int NULL AFTER profile_id`);
            await runner.query(`ALTER TABLE session
                MODIFY COLUMN permission_link_confirmation varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL AFTER destroyedAt`);
            await dropPredecessorPermissionTables(predecessor);

            // Both altered table definitions differ from synchronization while retaining their original rows.
            const missingPredecessors = await snapshotMigrationDatabase(runner, name => owned.has(name));
            for (const table of missingPredecessors) {
                const initial = synchronized.find(candidate => candidate.name === table.name);
                expect(table.definition).not.toBe(initial?.definition);
                expect(table.rows).toEqual(initial?.rows);
            }
            await convertWithoutReceivingAlter();
            expect(await snapshotMigrationDatabase(runner, name => owned.has(name))).toEqual(missingPredecessors);

            // Tolerance applies to ordering. The exact Session column set remains a receiving requirement.
            try {
                await runner.query('ALTER TABLE session ADD COLUMN unrelated_conversion_field int NULL');
                const unexpected = await snapshotMigrationDatabase(runner, name => owned.has(name));
                await expect(migration.up(runner)).rejects.toThrow('unexpected receiving columns on session');
                expect(await snapshotMigrationDatabase(runner, name => owned.has(name))).toEqual(unexpected);
            } finally {
                if (await runner.hasColumn('session', 'unrelated_conversion_field')) {
                    await runner.query('ALTER TABLE session DROP COLUMN unrelated_conversion_field');
                }
            }
            for (const table of predecessorTables) expect(await runner.hasTable(table)).toBe(false);
            await createPredecessorPermissionTables(predecessor);
            const interruption = new Error('Interrupted before retiring the drained predecessor tables');
            const tracking = `id, profile_id AS profileId, created_by AS createdBy,
                CAST(UNIX_TIMESTAMP(created_at) AS CHAR) AS createdAt,
                CAST(UNIX_TIMESTAMP(updated_at) AS CHAR) AS updatedAt`;

            // Author two different absolute instants, then observe their identical local display.
            await runner.query('SET SESSION time_zone = ?', ['+00:00']);
            await runner.query(`INSERT INTO entity_admin_assignments
                (id, entity_type, entity_id, profile_id, created_by, perms, created_at, updated_at)
                VALUES (41, 'packing', ?, ?, 42, 0, ?, ?), (42, 'packing', ?, ?, 43, 0, ?, ?)`,
            [list.id, actor.id, '2026-10-25 00:30:00.123456', '2026-10-25 00:30:00.654321',
                list.id, recipient.id, '2026-10-25 01:30:00.123456', '2026-10-25 01:30:00.654321']);
            const sourceTracking = await runner.query(`SELECT ${tracking} FROM entity_admin_assignments ORDER BY id`);
            expect(sourceTracking).toEqual([
                {id: 41, profileId: actor.id, createdBy: 42, createdAt: '1792888200.123456', updatedAt: '1792888200.654321'},
                {id: 42, profileId: recipient.id, createdBy: 43, createdAt: '1792891800.123456', updatedAt: '1792891800.654321'},
            ]);
            await runner.query('SET SESSION time_zone = ?', ['Europe/Berlin']);
            const displayed = await runner.query(`SELECT DATE_FORMAT(created_at, '%H:%i:%s.%f') AS createdAt,
                DATE_FORMAT(updated_at, '%H:%i:%s.%f') AS updatedAt FROM entity_admin_assignments ORDER BY id`);
            const wallClock = {createdAt: '02:30:00.123456', updatedAt: '02:30:00.654321'};
            expect(displayed).toEqual([wallClock, wallClock]);

            // Physical attributes still qualify the receiver. Refusal must leave both source families intact.
            const relevant = new Set([...owned, ...predecessorTables]);
            await runner.query('ALTER TABLE permission_personal_policies MODIFY COLUMN created_by int NULL INVISIBLE AFTER profile_id');
            try {
                const invisible = await snapshotMigrationDatabase(runner, name => relevant.has(name));
                await expect(migration.up(runner)).rejects.toThrow('unexpected physical attributes');
                expect(await snapshotMigrationDatabase(runner, name => relevant.has(name))).toEqual(invisible);
            } finally {
                await runner.query('ALTER TABLE permission_personal_policies MODIFY COLUMN created_by int NULL AFTER profile_id');
            }

            // Stop after the row transaction commits and before predecessor DDL. No receiver was rewritten.
            await convertWithoutReceivingAlter(interruption);
            const interrupted = await snapshotMigrationDatabase(runner, name => owned.has(name));
            const allocator = /\sAUTO_INCREMENT=\d+\b/u;
            expect(interrupted.find(table => table.name === 'permission_personal_policies')?.definition
                .replace(allocator, ''))
                .toBe(missingPredecessors.find(table => table.name === 'permission_personal_policies')?.definition
                    .replace(allocator, ''));
            expect(interrupted.find(table => table.name === 'session'))
                .toEqual(missingPredecessors.find(table => table.name === 'session'));
            expect(await runner.query('SELECT @@session.time_zone AS timeZone')).toEqual([{timeZone: 'Europe/Berlin'}]);
            for (const table of predecessorTables) {
                expect(await runner.hasTable(table)).toBe(true);
                expect(await runner.query('SELECT 1 FROM ' + runner.dataSource.driver.escape(table) + ' LIMIT 1')).toEqual([]);
            }
            await runner.query('SET SESSION time_zone = ?', ['+00:00']);
            expect(await runner.query(`SELECT ${tracking} FROM permission_personal_policies ORDER BY id`)).toEqual(sourceTracking);

            await convertWithoutReceivingAlter();
            for (const table of predecessorTables) expect(await runner.hasTable(table)).toBe(false);
            const completed = await snapshotMigrationDatabase(runner, name => owned.has(name));
            expect(completed.find(table => table.name === 'session')).toEqual(missingPredecessors.find(table => table.name === 'session'));
            expect(completed.find(table => table.name === 'permission_personal_policies')?.definition)
                .toBe(interrupted.find(table => table.name === 'permission_personal_policies')?.definition);
            expect(await runner.query(`SELECT ${tracking} FROM permission_personal_policies ORDER BY id`)).toEqual(sourceTracking);
            await convertWithoutReceivingAlter();
            expect(await snapshotMigrationDatabase(runner, name => owned.has(name))).toEqual(completed);
        } finally {
            // The shared row reset cannot undo either receiving layout change. Rebuild the guarded schema
            // even if fixture preparation failed. The next case creates its own predecessor tables.
            try { await runner.query('SET SESSION time_zone = ?', [timeZone]); }
            finally { await initializeIntegrationDatabase(); }
        }
    }), 60_000);

    /** A sole item permission must not affect another resource that happens to share its physical UUID. */
    it('[mysql] retires an item-only input whose UUID also identifies an Event', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const sharedId = randomUUID();
        const event = await AppDataSource.getRepository(Event).save({
            id: sharedId, owner, title: 'Event with a distinct typed identity', startDate: '2027-06-01', endDate: '2027-06-01',
        });
        const list = await AppDataSource.getRepository(PackingList).save({id: randomUUID(), owner, title: 'Packing parent'});
        const item = await AppDataSource.getRepository(PackingItem).save(Object.assign(
            createPackingItemEntity({entity: list, profile: owner}), {id: sharedId}));
        await AppDataSource.getRepository(PackingAssignment).save({entity: list, item, profile: actor});
        await predecessor.getRepository(EntityAdminAssignment).save({
            id: 1, entityType: 'packingItem', entityId: sharedId, profile: actor, createdBy: 42, perms: 1,
        });

        const domainTables = new Set(['events', 'packing_lists', 'packing_items', 'packing_assignments', 'profiles']);
        const before = await snapshotMigrationDatabase(runner, name => domainTables.has(name));
        const migration = new ConvertPermissions1795564800000();
        try {
            await migration.up(runner);
            expect(await snapshotMigrationDatabase(runner, name => domainTables.has(name))).toEqual(before);
            expect(await AppDataSource.getRepository(PermissionPersonalPolicy).count()).toBe(0);
            expect(await AppDataSource.getRepository(PermissionAcceptance).count()).toBe(0);
            const audiences = await AppDataSource.getRepository(PermissionAudiencePolicy).find();
            expect(audiences.map(({resourceType, resourceId, audience}) => ({resourceType, resourceId, audience})))
                .toEqual(expect.arrayContaining([
                    {resourceType: 'packing', resourceId: list.id, audience: 'profile'},
                    {resourceType: 'event', resourceId: event.id, audience: 'profile'},
                ]));
            expect(audiences).toHaveLength(2);
            for (const table of predecessorTables) expect(await runner.hasTable(table)).toBe(false);

            // With no source rows or tables left, retry preserves the newly initialized policy bytes.
            const completed = await snapshotMigrationDatabase(runner);
            await migration.up(runner);
            expect(await snapshotMigrationDatabase(runner)).toEqual(completed);
        } finally {
            await removeFixtureMigrationHistory();
        }
    }), 60_000);

    /** Apply the additive predecessors and exercise rollback, exact continuation and schema preservation on actual SQL storage. */
    it('[mysql] rolls back and commits converted policies after the actual predecessor DDL', withIntegrationDatabaseFixture(async function executeConversion() {
        const {owner, recipient, event, child} = await seedLegacySources();
        const orphan = randomUUID();
        const drivers = await AppDataSource.getRepository(DriversList).save({
            id: randomUUID(), owner: {id: recipient.id}, event: {id: event.id}, title: 'Linked Driver offers',
        });
        const legacy = predecessor.getRepository(EntityPermissions);
        await legacy.save([
            {id: 16, entityType: 'drivers', entityId: drivers.id, audience: 'public', perms: 8192},
            {id: 17, entityType: 'drivers', entityId: drivers.id, audience: 'participant', perms: 128},
            {id: 99, entityType: 'event', entityId: orphan, audience: 'public', perms: 8192},
        ]);
        const coordination: PermissionPair = {capability: 'assignments.others.manage', responsibility: 'use'};

        // The frozen Participant assignment bit applied to the associated Event owner without requiring attendance.
        expect(await legacy.findOneByOrFail({id: 17, entityType: 'drivers', entityId: drivers.id, audience: 'participant'}))
            .toMatchObject({perms: 128});
        expect(await AppDataSource.getRepository(DriversList).findOneByOrFail({id: drivers.id}))
            .toMatchObject({eventId: event.id, ownerId: recipient.id});
        expect(await AppDataSource.getRepository(Event).findOneByOrFail({id: event.id}))
            .toMatchObject({ownerId: owner.id});
        expect(await AppDataSource.getRepository(EventRegistration).countBy({event: {id: event.id}, profile: {id: owner.id}}))
            .toBe(0);
        const delegate = await persistIntegrationProfile();
        await predecessor.getRepository(EntityAdminAssignment).save({id: 21, entityType: 'event',
            entityId: event.id, profile: delegate, perms: manageEventRegistrations});
        expect((await preflight()).plan.acceptances).not.toContainEqual(expect.objectContaining({
            root: expect.objectContaining({id: drivers.id}), pair: coordination,
        }));
        await predecessor.getRepository(EntityAdminAssignment).delete({id: 21});

        const businessTables = new Set(['events', 'packing_lists', 'drivers_lists', 'profiles']);
        const business = await snapshotMigrationDatabase(runner, name => businessTables.has(name));

        // Rebuild only the fixture's owned empty target tables and Session field with the actual predecessor owners.
        for (const table of [...PERMISSION_STORAGE_TABLES].reverse()) await runner.query(`DROP TABLE \`${table}\``);
        await runner.query('ALTER TABLE session DROP COLUMN permission_link_confirmation');
        await new CanonicalUuidPermissionStorage1794787200000().up(runner);
        await new AddPermissionLinkConfirmation1794960000000().up(runner);
        expect(await runner.hasTable('migrations')).toBe(false);

        // Fail after cleanup, policy insertion and the final family of conversion writes on the real held connection.
        for (const phase of [/^DELETE FROM `entity_permissions`/u, /^INSERT INTO `permission_audience_policies`/u,
            /^INSERT INTO `permission_acceptances`/u]) {
            const failure = new Error('fixture failure after conversion write');
            await expect(runObservedConversion((sql) => {
                if (phase.test(sql)) throw failure;
            })).rejects.toBe(failure);
            await expectUnchangedPolicies();
        }

        // The writer must inspect the actual receiving Session. A physically missing field refuses before writes.
        await runner.query('ALTER TABLE session RENAME COLUMN permission_link_confirmation TO fixture_confirmation');
        try {
            await expect(runObservedConversion()).rejects.toThrow('missing Session Permission Link confirmation column');
            await expectUnchangedPolicies();
        } finally {
            await runner.query('ALTER TABLE session RENAME COLUMN fixture_confirmation TO permission_link_confirmation');
        }

        // Keep an actual private confirmation and the existing Session data across conversion.
        await runner.query('INSERT INTO session (id, expiredAt, json, permission_link_confirmation) VALUES (?, ?, ?, ?)',
            ['conversion-fixture-session', 1_900_000_000_000, '{"fixture":true}', 'a'.repeat(64)]);
        const sessions = await snapshotMigrationDatabase(runner, name => name === 'session');

        // A clean retry from the retained prerequisites applies one complete conversion.
        await runObservedConversion();
        expect(await predecessor.getRepository(EntityPermissions).countBy({id: 99})).toBe(0);
        expect(await predecessor.getRepository(EntityPermissions).count()).toBe(5);
        expect((await AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail({id: 15})).profileId).toBe(recipient.id);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy({resourceId: child.id})).toBe(1);
        expect(await AppDataSource.getRepository(PermissionAcceptance).findOneByOrFail({
            resourceId: drivers.id, capability: coordination.capability, responsibility: 'use',
        })).toMatchObject({resourceType: 'drivers'});

        // The normalized evaluator retains permissible Coordination for that same Event owner.
        await AppDataSource.transaction(async manager => {
            const evaluated = await getPreparedPermissionsOnManager(manager, {
                resource: {resourceType: 'drivers', resourceId: drivers.id},
                recipient: {accountKind: 'fullAccount', profileId: owner.id},
            });
            expect(evaluated.status).toBe('complete');
            if (evaluated.status !== 'complete') throw new Error('Expected the converted Drivers permissions');
            expect(preparedPermissionsAllow(evaluated.policy, [coordination])).toBe(true);
        });

        // Exact continuation compares the selected pairs themselves. A same-count substitution remains a conflict.
        await runner.startTransaction();
        const acceptances = runner.manager.getRepository(PermissionAcceptance);
        const packingSelection = {resourceType: 'packing' as const, resourceId: child.id,
            capability: 'resource.title.edit' as const, responsibility: 'use' as const};
        const driversSelection = Object.freeze({resourceType: 'drivers' as const, resourceId: drivers.id, ...coordination});
        const execute: QueryRunner['query'] = runner.query.bind(runner);
        try {
            await acceptances.delete(driversSelection);
            let checkedSelections = 0;
            const intercepted = vi.spyOn(runner, 'query').mockImplementation(async (sql, values, structured?: true) => {
                if (sql.includes('FROM permission_acceptances') && ++checkedSelections === 2) {
                    await acceptances.delete(packingSelection);
                    // TypeORM merges generated tracking into the insert input. Keep the rollback lookup on the pair alone.
                    await acceptances.insert({...driversSelection});
                }
                return structured ? execute(sql, values, true) : execute(sql, values);
            });
            try {
                await expect(writeLegacyPermissionConversion(runner, await preflightLegacyPermissionConversion(runner))).rejects.toThrow('conversion did not reconcile');
                expect(checkedSelections).toBe(2);
            } finally {
                intercepted.mockRestore();
            }
        } finally {
            await runner.rollbackTransaction();
        }
        expect(await acceptances.countBy(packingSelection)).toBe(1);
        expect(await acceptances.countBy(driversSelection)).toBe(1);
        expect(await snapshotMigrationDatabase(runner, name => businessTables.has(name))).toEqual(business);
        expect(await snapshotMigrationDatabase(runner, name => name === 'session')).toEqual(sessions);
        expect(await runner.hasTable('migrations')).toBe(false);

        /** Read the outcome outside the failed transaction so its abort preservation is observable. */
        async function expectUnchangedPolicies(): Promise<void> {
            expect(await predecessor.getRepository(EntityPermissions).countBy({id: 99})).toBe(1);
            expect(await AppDataSource.getRepository(PermissionAudiencePolicy).count()).toBe(0);
            expect(await AppDataSource.getRepository(PermissionPersonalPolicy).count()).toBe(0);
            expect(await AppDataSource.getRepository(PermissionAcceptance).count()).toBe(0);
            expect(await runner.hasTable('migrations')).toBe(false);
        }
    }), 60_000);
});
