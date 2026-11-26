/**
 * Private historical-schema contracts shared by frozen migrations and their physical metadata/DDL helpers.
 * Rows describe the selected database's actual storage, indexes and constraints; reference plans retain the caller's
 * admitted mappings before mutation. These declarations do not derive old schema from current entities, authenticate
 * a target database or authorize data loss. Migration owners retain operation order, no-loss preflight and execution.
 */

import type {PermissionCapabilityId, PermissionPair, PermissionResourceReference} from './PermissionTypes';
import type {ProfileReferenceFact} from './UserTypes';

/** The four roots whose current stored legacy sources have an approved conversion. */
export type PermissionConversionHost = 'event' | 'packing' | 'drivers' | 'activity';

/** One explicitly mapped legacy mask source; unsupported positive meaning is reported separately. */
export interface PermissionConversionCells {
    cells: readonly PermissionConversionCell[];
    unresolved: readonly string[];
    eventLocationAndDatesOmitted: boolean;
}

/** A legacy positive cell never carries a Deny or retired key. */
export interface PermissionConversionCell extends Readonly<PermissionPair> {
    readonly value: 'allow';
}

/** A root with its actual owner and optional real Event relation, loaded before conversion. */
export interface PermissionConversionRoot {
    type: PermissionConversionHost;
    id: string;
    ownerId: string;
    eventId: string | null;
}

/** Direct lookup of a typed item, including its actual containing root reference. */
export interface PermissionConversionItemReference {
    id: string;
    parentId: string | null;
}

/** Physical legacy policy evidence. Dates are SQL text so microseconds survive the driver. */
export interface PermissionConversionSource {
    id: number;
    resourceType: string;
    resourceId: string;
    profileId: string | null;
    audience: string | null;
    createdBy: number | null;
    mask: string;
    createdAt: string;
    updatedAt: string;
}

/** Operator confirmation applies only to a particular proved legacy conflict in this preparation. */
export interface PermissionConversionConfirmation {
    readonly decision: 'CV1' | 'CV4' | 'CV5';
    readonly fingerprint: string;
}

/** Exact private preparation scope of an available individual acceptance. */
export interface PermissionConversionOffer extends PermissionConversionConfirmation {
    readonly source: Readonly<PermissionConversionSource>;
    readonly affectedProfileIds?: readonly string[];
}

/** Private evidence for an original Finance source not fully covered in its mapped Profile scope. */
export interface PermissionConversionFinanceCommandGap {
    readonly affectedProfileIds: readonly string[];
}

/** Exact admitted source evidence for private reconciliation after a read-only refusal. */
export type PermissionConversionRefusalEvidence = {
    readonly kind: 'legacy-policy';
    readonly sourceTable: 'entity_permissions' | 'entity_admin_assignments';
    readonly sourceRowId: number;
    readonly resource: Readonly<PermissionResourceReference>;
    readonly confirmations?: readonly PermissionConversionOffer[];
    readonly accepted?: readonly PermissionConversionConfirmation['decision'][];
    readonly financeCommands?: PermissionConversionFinanceCommandGap;
} | {
    readonly kind: 'association';
    readonly child: Readonly<PermissionResourceReference>;
    readonly eventId: string;
    readonly pair: Readonly<PermissionPair>;
    readonly conflictingNamedSourceId?: number;
} | {
    readonly kind: 'profile-control';
    readonly resource: Readonly<PermissionResourceReference>;
    readonly profileId: string;
};

/** A preflight refusal can retain private evidence outside its ordinary message and serialization. */
export interface PermissionConversionRefusal extends Error {
    readonly conversionEvidence?: PermissionConversionRefusalEvidence;
}

/** Validate all held original rows before disposition comparison can consider their combined authority. */
export interface PermissionConversionSourceConflict {
    readonly root: PermissionConversionRoot;
    readonly source: PermissionConversionSource;
    readonly unresolved: readonly string[];
}

/** One currently controlled Profile on an affected Event and its exact original/proposed entry results. */
export interface PermissionConversionEventAuthority {
    readonly profile: ProfileReferenceFact;
    readonly participant: boolean;
    readonly oldEntry: boolean;
    readonly oldFinanceRead: boolean;
    readonly oldFinanceCommand: boolean;
    readonly proposedEntry: boolean;
    readonly proposedFinance: boolean;
}

/** One prepared target policy header and its exact inline stored data. */
export interface PermissionConversionPolicy {
    root: PermissionConversionRoot;
    sourceIds: readonly number[];
    id: number;
    profileId: string | null;
    audience: 'profile' | 'fullAccount' | 'participant' | null;
    createdBy: number | null;
    createdAt: string | null;
    updatedAt: string | null;
    canonical: string;
    layout: string;
    allow: Buffer;
    deny: Buffer;
}

/** Working header for one mapped subject; accumulated cells always retain their finite source set. */
export interface PermissionConversionPolicyDraft {
    root: PermissionConversionRoot;
    sourceRows: PermissionConversionSource[];
    profileId: string | null;
    audience: PermissionConversionPolicy['audience'];
    cells: Map<string, PermissionConversionCell>;
}

/** A supported optional association pair on a concrete existing child, never a copied grant. */
export interface PermissionConversionAcceptance {
    root: PermissionConversionRoot;
    pair: PermissionPair;
}

/** Complete read-only plan before any permission conversion writes on the held transaction. */
export interface PermissionConversionPlan {
    policies: readonly PermissionConversionPolicy[];
    acceptances: readonly PermissionConversionAcceptance[];
    originals: readonly PermissionConversionSource[];

    /** Original Event Edit Meta grants that do not independently supply Configure Event. */
    eventLocationAndDateOmissionSources: readonly PermissionConversionSource[];

    /** Exact predecessor rows proposed for system-only O1 deletion. */
    orphanedSources: readonly PermissionConversionSource[];
}

/** Raw prepared target columns; the preflight checks physical bytes before accepting continuation. */
export interface PermissionConversionStoredPolicy {
    id: number;
    resourceType: string;
    resourceId: string;
    subject: string;
    createdBy: number | null;
    createdAt: string;
    updatedAt: string;
    canonical: unknown;
    layout: string;
    allowBytes: unknown;
    denyBytes: unknown;
}

/** Raw pair keys retain their binary storage until the preflight admits the symbolic values. */
export interface PermissionConversionStoredAcceptance {
    resourceType: string;
    resourceId: string;
    capability: unknown;
    responsibility: unknown;
}

/** Independently inspected target state, with missing rows separated from exact existing matches. */
export interface PermissionConversionPreflight {
    plan: PermissionConversionPlan;
    missingPolicies: readonly PermissionConversionPolicy[];
    missingAcceptances: readonly PermissionConversionAcceptance[];
}

/** Literal per-host legacy bit meanings used by the prepared migration only. */
export type PermissionConversionBitMap = Readonly<Record<number, readonly PermissionCapabilityId[]>>;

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

/** Read-only qualification of the first schema owned by the migration-only sequence. */
export type CurrentSchemaState = 'empty' | 'prefix' | 'current-without-trigger' | 'current' | 'other';

/** State and exact table count used when restarting a partially committed initial migration. */
export interface CurrentSchemaProgress {
    state: CurrentSchemaState;
    tableCount: number;
}

/** Physical trigger identity and stored behavior required by the migration-only checkpoint. */
export interface MigrationCapacityTrigger {
    name: string;
    tableName: string;
    event: string;
    timing: string;
    orientation: string;
    statement: string;
}

/** Existing native TypeORM record, read in insertion order before selecting a migration sequence. */
export interface MigrationHistoryRow {
    id: number;
    timestamp: string | number;
    name: string;
}

/** Operator flags supplied by the TypeORM run and revert commands. */
export interface MigrationRunOptions {
    transaction?: 'all' | 'none' | 'each';
    fake?: boolean;
}

/** Metadata row used to distinguish actual base tables from views during upgrade admission. */
export interface MigrationCatalogTable {
    name: string;
    kind: string;
}

/** Database engines with frozen schema definitions and native migration support. */
export type MigrationSqlEngine = 'mariadb' | 'mysql';

/** Execute one native command after the selected ledger and schema have been admitted. */
export type SelectedMigrationCommand<T> = (executor: import('typeorm').MigrationExecutor, history: MigrationHistoryRow[]) => Promise<T>;
