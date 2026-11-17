/**
 * Private historical-schema contracts shared by frozen migrations and their physical metadata/DDL helpers.
 * Rows describe the selected database's actual storage, indexes and constraints; reference plans retain the caller's
 * admitted mappings before mutation. These declarations do not derive old schema from current entities, authenticate
 * a target database or authorize data loss. Migration owners retain operation order, no-loss preflight and execution.
 */

/** Raw FK-name row used by the historical Activity role action conversion. */
export type ActivityRoleConstraintName = {
    name: string;
};

/** The two deletion actions deliberately compared by the historical Activity role migration. */
export type ActivityRoleDeletionRule = 'CASCADE' | 'RESTRICT';

/** Constraint-name ownership evidence; kind remains actual database text until the caller admits it. */
export type MigrationObjectRow = {
    tableName: string;
    kind: string;
};

/** Selected-schema table engine evidence; null or an absent table is not proof of transactional FK support. */
export type MigrationEngineRow = {
    tableName: string;
    engine: string | null;
};

/** Physical identifier type and character attributes, independent of primary/default/generation ownership. */
export interface IdColumnMetadata {
    columnType: string;
    characterSet: string | null;
    collation: string | null;
}

/** SQL count result retaining the numeric or decimal-string transport returned by the configured driver. */
export type MigrationCountRow = {
    count: number | string;
};

/** Physical identifier storage read from the selected migration schema. */
export interface MigrationColumnStorage extends IdColumnMetadata {
    isNullable: boolean;
    extra: string;
    defaultValue: unknown;

    /** Validated type/character attributes only, without parent identity flags. */
    definition: string;
}

/** Frozen child-to-parent mapping and optional FK actions supplied by a migration before shared physical admission. */
export interface MigrationReference {
    table: string;
    column: string;
    referencedTable: string;
    referencedColumn: string;
    foreignKey?: {
        name: string;
        onDelete: 'CASCADE' | 'RESTRICT' | 'NO ACTION' | 'SET NULL';
        onUpdate: 'CASCADE' | 'RESTRICT' | 'NO ACTION' | 'SET NULL';
    };
}

/** A read-only admission result; application rechecks it before issuing DDL. */
export interface MigrationReferencePlan {
    reference: MigrationReference;
    storage: MigrationColumnStorage;
    action: 'add' | 'align' | 'preserve';
    foreignKeyPresent: boolean;
}

/** Logical table/check ownership shared by native JSON and its checked-text storage representation. */
export interface MigrationCheckRow {
    tableName: string;
    constraintName: string;
    clause: string;
}

/** Actual metadata exposes TABLE_NAME only on some drivers; ownerTable comes from the standard table relation. */
export interface MigrationCheckMetadata {
    ownerTable: string;
    CONSTRAINT_NAME: string;
    CHECK_CLAUSE: string;
    TABLE_NAME?: string;
}

/** One physical PRIMARY index component, read in its actual SEQ_IN_INDEX order. */
export interface MigrationPrimaryColumnRow {
    columnName: string;
}

/** A complete named index component in physical SEQ_IN_INDEX order. */
export interface MigrationIndexColumnRow extends MigrationPrimaryColumnRow {
    nonUnique: number | string;
    prefixLength: number | string | null;
    direction: string | null;
    indexType: string;
}

/** Migration-authored named FK definition fragment; the owning migration chooses its DDL and retirement order. */
export interface ForeignKeyDef {
    table: string;
    name: string;
    definition: string;
}

/** Frozen migration index declaration, retaining its authored column expression and uniqueness choice. */
export interface IndexDef {
    table: string;
    name: string;
    columns: string;
    unique: boolean;
}

/** Legacy source columns mapped by the Profile migration to Profile, root-entity or item ownership. */
export interface RelationMapping {
    table: string;
    profile?: {
        oldUser?: string;
        oldGuest?: string;
    };
    entity?: {
        old: string;
        type: string;
    };
    item?: {
        old: string;
        type: string;
    };
}

/** Admitted historical owner representation and FK names that the Profile conversion must preserve. */
export interface ProfileOwnershipMigrationPlan {
    table: string;
    kind: 'profile' | 'user';
    protectedForeignKeys: readonly string[];
}

/** Raw named schema object returned by the Profile migration's dependency probes. */
export type ProfileMigrationObjectName = {
    name: string;
};

/** Proven historical charset/collation pair used when the Profile migration renders compatible text storage. */
export type ProfileMigrationTextEncoding = {
    charset: string;
    collation: string;
};

/** Historical column-name/type/precision evidence used to refuse unsupported timestamp conversions. */
export type ProfileMigrationColumnPrecision = {
    name: string;
    type: string;
    precision: number | null;
};

/** One frozen table/column identity in the tracking migration's declared inventory. */
export interface TrackingColumnReference {
    table: string;
    column: string;
}

/** The same tracking target plus its migration-authored DDL attributes; no current entity defaults are inferred. */
export interface TrackingColumnDefinition extends TrackingColumnReference {
    params: string;
}

/** Frozen migration-owned evidence that must be absent before any rollback mutation. */
export interface MigrationRollbackCheck {
    table: string;
    column?: string;
    dependencies?: readonly string[];
    predicate: string;
    parameters?: readonly (string | number)[];
    reason: string;
}

/** Frozen UUID conversion field with its original metadata and complete target SQL definition. */
export interface UuidMigrationColumn {
    name: string;
    mixedKind?: string;
    original: import('typeorm').TableColumn;
    target: import('typeorm').TableColumn;
    definition: string;
    changed: boolean;
}

/** Whole-row reconciliation evidence; hashes cover canonical expected UUIDs and every other saved value. */
export interface UuidMigrationEvidence {
    count: string;
    sha256: string;
}

/** One existing affected table; definitions and rows are observed before any migration mutation. */
export interface UuidMigrationTable {
    original: import('typeorm').Table;
    projected: import('typeorm').Table;
    columns: UuidMigrationColumn[];
    create: string;
    evidence: UuidMigrationEvidence;
}

/** One actual same-schema foreign key detached only for a whole-graph conversion. */
export interface UuidMigrationForeignKey {
    table: string;
    key: import('typeorm').TableForeignKey;
}

/** Read-only whole-graph admission passed to the single stopped-writer execution. */
export interface UuidMigrationPlan {
    database: string;
    tables: UuidMigrationTable[];
    foreignKeys: UuidMigrationForeignKey[];
    triggers: Array<Record<string, unknown>>;
    changed: boolean;
}

/** Physical cross-schema reference metadata, retaining exact constraint and table ownership. */
export interface UuidMigrationReferenceRow {
    schemaName: string;
    tableName: string;
    columnName: string;
    constraintName: string;
    parentSchema: string;
    parentTable: string;
    parentColumn: string;
}

/** Streaming SQL row digests avoid loading business rows into the migration process. */
export interface UuidMigrationDigestRow {
    digest: string;
}

/** One raw migration SQL statement with each shared UUID grammar occurrence bound as a value. */
export type UuidMigrationStatement = [query: string, parameters: string[]];
