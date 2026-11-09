export type ActivityRoleConstraintName = {
    name: string;
};

export type ActivityRoleDeletionRule = 'CASCADE' | 'RESTRICT';

export type MigrationObjectRow = {
    tableName: string;
    kind: string;
};

export type MigrationEngineRow = {
    tableName: string;
    engine: string | null;
};

export interface IdColumnMetadata {
    columnType: string;
    characterSet: string | null;
    collation: string | null;
}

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

export interface ForeignKeyDef {
    table: string;
    name: string;
    definition: string;
}

export interface IndexDef {
    table: string;
    name: string;
    columns: string;
    unique: boolean;
}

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

export interface ProfileOwnershipMigrationPlan {
    table: string;
    kind: 'profile' | 'user';
    protectedForeignKeys: readonly string[];
}

export type ProfileMigrationObjectName = {
    name: string;
};

export type ProfileMigrationTextEncoding = {
    charset: string;
    collation: string;
};

export type ProfileMigrationColumnPrecision = {
    name: string;
    type: string;
    precision: number | null;
};

export interface TrackingColumnReference {
    table: string;
    column: string;
}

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
