/**
 * Owns physical database observations and callback boundaries used by disposable migration and SQL fixtures.
 * Information-schema aliases preserve raw storage/collation/nullability/default evidence; historical host/encoding sets describe the fixture cohort rather than the live application catalogue.
 * Built-database callbacks receive an already admitted datasource and loader, while query matchers observe real SQL attempts without deciding lock order.
 * No declaration synchronizes a schema, admits an installed database, changes migration identity or supplies an expected result from production migration code.
 */

import type {DataSource} from 'typeorm';
import type {createRequire} from 'node:module';

/** Released table and trigger definitions used before seeding representative native release records. */
export interface TestReleasedPermissionCheckpoint {
    commit: string;
    typeorm: string;
    engine: string;
    tableDdl: string[];
    triggerDdl: string;
}

/** A native fixture ledger record with timestamp text preserved across both supported SQL drivers. */
export interface TestNativeMigrationHistoryRow {
    id: number;
    timestamp: string;
    name: string;
}

/** Raw backing-index clauses printed in different orders for one otherwise equivalent checkpoint table. */
export interface TestForeignKeyIndexListingDifference {
    synchronized: string[];
    migrated: string[];
}

/**
 * Freeze the historical tables included in this migration predecessor fixture.
 * This cohort is intentionally independent of future entity registrations.
 */
export type PermissionStorageLegacyProfileMigrationHistoricalIdentityTable = 'profiles' | 'guests' | 'events' | 'activity_plans' | 'packing_lists' | 'drivers_lists' | 'surveys';

/**
 * Capture actual information-schema column storage and nullable character metadata for archival migration preservation checks.
 */
export type EntityArchivalMigrationColumnsTableNameColumnType = {
    tableName: string;
    columnType: string;
    characterSet: string | null;
    collation: string | null;
};

/**
 * Observe EXPLAIN's nullable possible_keys field without assuming an index must be selected by the optimizer.
 */
export type EntityArchivalMigrationExplanationPossible_keys = {
    possible_keys: string | null;
};

/**
 * Retain raw physical type, encoding, nullability, default and extra attributes before an owner-reference migration.
 * String-valued metadata follows the driver query and is not normalized into a second schema definition.
 */
export type ItemOwnerReferenceMigrationColumnStorageTypeCharset = {
    type: string;
    charset: string | null;
    collation: string | null;
    nullable: string;
    defaultValue: string | null;
    extra: string;
};

/**
 * Name the exact physical table and column being prepared for a Profile-reference preservation fixture.
 */
export type MigrationOwnerPreservationPrepareProfileStorageTableNameColumnName = {
    tableName: string;
    columnName: string;
};

/**
 * Observe the Profile identifier, account reference and name that must survive owner-preservation migration.
 */
export type MigrationOwnerPreservationProfilesIdUser_id = {
    id: string;
    user_id: number;
    name: string;
};

/**
 * Capture the server's textual SQL-mode observation for the fixture's admission and restoration logic.
 */
export type TestDatabaseModeRow = {
    mode: string;
};

/**
 * Retain the selected historical text width, encoding and FK actions used to construct a faithful predecessor column.
 */
export type PermissionStorageLegacyProfileMigrationPrepareTextIdentityStorageWidth = {
    storage: string;
    width: number;
    characterSet: string;
    collation: string;
    onDelete: string;
    onUpdate: string;
};

/**
 * Expose only the alias and bound-condition operation consumed by the legacy Profile migration scope fixture.
 * Its callback is a minimal facade over the actual query boundary, not a substitute TypeORM implementation.
 */
export type PermissionStorageLegacyProfileMigrationScopeQueryAliasWhere = {
    alias: string;

    /**
     * Accept the fixture's trusted SQL condition and its selectedId binding through a minimal query-scope facade.
     * Return the underlying operation's result without claiming a complete TypeORM builder interface.
     * The caller still owns bound-value safety, admitted fixture scope and execution; this callback does not render another permission predicate.
     */
    where: (condition: string, values: {
        selectedId: string;
    }) => unknown;
};

/**
 * Observe each physical table's name, character set and collation before temporary encoding changes.
 */
export type PermissionStorageLegacyProfileMigrationPhysicalTableNameCharacterSet = {
    tableName: string;
    characterSet: string;
    collation: string;
};

/**
 * Capture the migration fixture's numeric mode query without conflating it with the server's textual SQL-mode record.
 */
export type PermissionStorageMigrationMode = {
    mode: number;
};

/**
 * Observe a numeric count returned by the permission-storage fixture's explicit aggregate query.
 */
export type PermissionStorageMigrationCount = {
    count: number;
};

/**
 * Retain table, column name and physical type when comparing migration database snapshots.
 */
export type MigrationSnapshotSnapshotMigrationDatabaseNameType = {
    tableName: string;
    name: string;
    type: string;
};

/**
 * Select the text and binary storage cohorts independently exercised by owner-preservation migration tests.
 */
export type TestMigrationOwnerPreservationStorage = 'text' | 'binary';

/**
 * Select the CHAR and VARCHAR historical Profile identity cohorts built by the legacy migration fixture.
 */
export type TestPermissionStorageLegacyProfileMigrationStorage = 'char' | 'varchar';

/**
 * Freeze the four binary/case-insensitive UTF-8 and UCS-2 collations covered by historical storage tests.
 */
export type TestPermissionStorageLegacyProfileMigrationCollation = 'utf8mb4_bin' | 'utf8mb4_general_ci' | 'ucs2_bin' | 'ucs2_general_ci';

/**
 * Select the two character encodings physically constructed by the historical identity fixtures.
 */
export type TestHistoricalIdentityCharacterSet = 'utf8mb4' | 'ucs2';

/**
 * Distinguish audience-owned and Group-owned policy predecessor scenarios in the legacy Profile fixture.
 */
export type TestPermissionStorageLegacyProfileMigrationKind = 'audience' | 'group';

/**
 * Exercise an already admitted built-application fixture datasource and its corresponding requireBuilt loader.
 * Return the scenario's asynchronous Result while the enclosing keyword retains connection ownership and cleanup.
 * This callback must not treat the loader or datasource argument as authority to reset another schema.
 */
export type TestBuiltDatabaseExercise<Result> = (datasource: DataSource, requireBuilt: ReturnType<typeof createRequire>) => Promise<Result>;

/**
 * Capture the Profile/resource pair selected from historical participation storage before migration preservation assertions.
 */
export type HistoricalParticipationSourceRow = {profileId: string; resourceId: string};

/**
 * Inspect actual SQL text and any array parameters supplied by the production query boundary.
 * Return whether the caller's precise scheduling/observation condition matches; absent nonarray parameters stay undefined.
 * Matching is evidence of an observed query phase, not proof of completion or an acquired database lock.
 */
export type TestSqlQueryMatcher = (query: string, parameters: readonly unknown[] | undefined) => boolean;

/**
 * Exercise one real downgrade against the caller's already owned historical fixture.
 * Resolve only when its asynchronous migration operation has settled; rejection remains the actual refusal/failure.
 * The callback does not create another fixture, authorize installed-data mutation or widen the framework timeout.
 */
export type TestMigrationRollback = () => Promise<void>;

/** Schema-only conversion manifest read by a fixture's explicit manual recovery instructions, never by production replay code. */
export interface TestUuidRecoveryManifest {
    kind: string;
    database: string;
    tables: TestUuidRecoveryTable[];
    foreignKeys: import('../server/MigrationTypes').UuidMigrationForeignKey[];
}

/** Original native definition and row digest retained before a disposable interrupted-DDL rehearsal. */
export interface TestUuidRecoveryTable {
    name: string;
    create: string;
    evidence: import('../server/MigrationTypes').UuidMigrationEvidence;
}
