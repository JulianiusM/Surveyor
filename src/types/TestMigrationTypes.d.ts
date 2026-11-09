import type {DataSource} from 'typeorm';
import type {createRequire} from 'node:module';

/** Test-only migration fixtures and expected results; production declarations stay at their domain owners. */
export type PermissionStorageLegacyProfileMigrationHistoricalIdentityTable = 'profiles' | 'guests' | 'events' | 'activity_plans' | 'packing_lists' | 'drivers_lists' | 'surveys';

export type EntityArchivalMigrationColumnsTableNameColumnType = {
    tableName: string;
    columnType: string;
    characterSet: string | null;
    collation: string | null;
};

export type EntityArchivalMigrationExplanationPossible_keys = {
    possible_keys: string | null;
};

export type ItemOwnerReferenceMigrationColumnStorageTypeCharset = {
    type: string;
    charset: string | null;
    collation: string | null;
    nullable: string;
    defaultValue: string | null;
    extra: string;
};

export type MigrationOwnerPreservationPrepareProfileStorageTableNameColumnName = {
    tableName: string;
    columnName: string;
};

export type MigrationOwnerPreservationProfilesIdUser_id = {
    id: string;
    user_id: number;
    name: string;
};

export type TestDatabaseModeRow = {
    mode: string;
};

export type PermissionStorageLegacyProfileMigrationPrepareTextIdentityStorageWidth = {
    storage: string;
    width: number;
    characterSet: string;
    collation: string;
    onDelete: string;
    onUpdate: string;
};

export type PermissionStorageLegacyProfileMigrationScopeQueryAliasWhere = {
    alias: string;
    where: (condition: string, values: {
        selectedId: string;
    }) => unknown;
};

export type PermissionStorageLegacyProfileMigrationPhysicalTableNameCharacterSet = {
    tableName: string;
    characterSet: string;
    collation: string;
};

export type PermissionStorageMigrationMode = {
    mode: number;
};

export type PermissionStorageMigrationCount = {
    count: number;
};

export type MigrationSnapshotSnapshotMigrationDatabaseNameType = {
    tableName: string;
    name: string;
    type: string;
};

export type TestMigrationOwnerPreservationStorage = 'text' | 'binary';

export type TestPermissionStorageLegacyProfileMigrationStorage = 'char' | 'varchar';

export type TestPermissionStorageLegacyProfileMigrationCollation = 'utf8mb4_bin' | 'utf8mb4_general_ci' | 'ucs2_bin' | 'ucs2_general_ci';

export type TestHistoricalIdentityCharacterSet = 'utf8mb4' | 'ucs2';

export type TestPermissionStorageLegacyProfileMigrationKind = 'audience' | 'group';

export type TestBuiltDatabaseExercise<Result> = (datasource: DataSource, requireBuilt: ReturnType<typeof createRequire>) => Promise<Result>;

export type HistoricalParticipationSourceRow = {profileId: string; resourceId: string};

export type TestSqlQueryMatcher = (query: string, parameters: readonly unknown[] | undefined) => boolean;

/** Exercise one downgrade against the already owned historical fixture. */
export type TestMigrationRollback = () => Promise<void>;
