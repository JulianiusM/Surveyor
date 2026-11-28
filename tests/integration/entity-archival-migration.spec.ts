/** Check physical indexes and Profile foreign keys on the guarded current archival schema. */
import type {EntityArchivalMigrationColumnsTableNameColumnType} from '../../src/types/tests/TestMigrationTypes';
import type {QueryRunner} from 'typeorm';
import {afterAll, afterEach, beforeAll, describe, expect, it} from 'vitest';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase, withIntegrationDatabaseFixture,
} from '../support/database';

const preferenceTable = 'entity_visibility_preferences';
let runner: QueryRunner;

/** Build the guarded current schema and hold one connection for its physical metadata checks. */
beforeAll(async () => {
    await withIntegrationDatabaseFixture(async function prepareArchivalSchema() {
        await initializeIntegrationDatabase();
        runner = AppDataSource.createQueryRunner();
        await runner.connect();
    })();
});
afterEach(drainIntegrationDatabaseFixtures);

/** Let physical reads settle before releasing the fixture connection and datasource. */
afterAll(async () => {
    await drainIntegrationDatabaseFixtures();
    try {
        if (runner && !runner.isReleased) await runner.release();
    } finally {
        await closeIntegrationDatabase();
    }
});

describe('current entity archival schema', () => {

    /**
     * Read actual UUID encoding, preference indices and its Profile foreign key independently of entity
     * declarations.
     */
    it('matches the profile UUID storage and collation and retains the preference uniqueness and cascade contract', withIntegrationDatabaseFixture(async () => {

        // MariaDB requires compatible character storage for a string foreign key. Reading
        // information_schema catches collation mismatches that entity metadata alone can miss.
        const columns: Array<EntityArchivalMigrationColumnsTableNameColumnType> = await runner.query(`
            SELECT TABLE_NAME AS tableName, COLUMN_TYPE AS columnType,
                   CHARACTER_SET_NAME AS characterSet, COLLATION_NAME AS collation
            FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
              AND ((TABLE_NAME = 'profiles' AND COLUMN_NAME = 'id')
                OR (TABLE_NAME = 'entity_visibility_preferences' AND COLUMN_NAME = 'profile_id'))
        `);
        const profile = columns.find(column => column.tableName === 'profiles')!;
        const preference = columns.find(column => column.tableName === preferenceTable)!;
        expect(preference).toMatchObject({columnType: profile.columnType, characterSet: profile.characterSet, collation: profile.collation});

        // One override may exist per profile/type/ID. Only profile ownership is a real FK:
        // entity_type/entity_id spans several root tables and is intentionally polymorphic.
        const table = (await runner.getTable(preferenceTable))!;
        expect(table.indices).toEqual(expect.arrayContaining([
            expect.objectContaining({name: 'uk_entity_visibility_profile_target', columnNames: ['profile_id', 'entity_type', 'entity_id'], isUnique: true}),
            expect.objectContaining({name: 'idx_entity_visibility_target', columnNames: ['entity_type', 'entity_id']}),
        ]));
        expect(table.foreignKeys).toEqual(expect.arrayContaining([
            expect.objectContaining({columnNames: ['profile_id'], referencedTableName: 'profiles', referencedColumnNames: ['id'], onDelete: 'CASCADE', onUpdate: 'CASCADE'}),
        ]));
    }));

    /** Inspect each dated-root index’s physical order used by the independent archival sweep. */
    it.each(['event', 'activity'] as const)('retains the physical %s eligibility index column order', withIntegrationDatabaseFixture(async type => {

        // Check the actual physical index rather than a test-authored SELECT. The real
        // lifecycle sweep and lock rechecks remain exercised in entity-archival.spec.ts.
        const tableName = type === 'event' ? 'events' : 'activity_plans';
        const table = (await runner.getTable(tableName))!;
        expect(table.indices.find(index => index.name === `idx_${tableName}_auto_archive`))
            .toMatchObject({isUnique: false, columnNames: type === 'event'
                    ? ['archived_at', 'auto_archive_paused', 'end_date', 'id']
                    : ['archived_at', 'auto_archive_paused', 'event_id', 'end_date', 'id']});
    }));
});
