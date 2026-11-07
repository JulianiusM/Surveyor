import type {PermType} from './PermissionTypes';
import type {toMaskFromBodyValue} from '../backend/modules/lib/permissions';
import type {EntityType} from './UtilTypes';
import type {PermissionPolicyTarget, PermissionLocalValue, PermissionResourceReference} from './PermissionPolicyTypes';
import type {PermissionStoredDecision} from './PermissionStorageTypes';
import type {ItemOwnerReferenceMigrationColumnStorageTypeCharset} from './TestMigrationTypes';
import type {PermissionReadBatchAdmission} from './PermissionSourceTypes';
import type {EntityManager, Table, TableColumn, TableForeignKey} from 'typeorm';

/** Test-only permission fixtures and expected results; production declarations stay at their domain owners. */
/** Type-only contracts for test fixtures and their executable consumers. */
export interface TestPermissionDecodedWord {
    word: number | string;
}

export interface PermissionCase {
    description: string;
    allowed: PermType[];
    itemAllowed?: PermType[];
    check: PermType;
    action: string;
    itemId?: string;
    parentFallback?: PermType;
    shouldThrow: boolean;
}

export interface PermissionBodyCase {
    description: string;
    input: Parameters<typeof toMaskFromBodyValue>[0];
    expectedMask: ReturnType<typeof toMaskFromBodyValue>;
}

export type SharedPermissionAdministrationPermissionFeature = Exclude<EntityType, 'survey'>;

export type FrontendCoreChangedPermissionsKeyChecked = {
    key: string;
    checked: boolean;
};

export type PermissionQueryAuthorizationGroupedTotal = {
    total: string;
};

export type PermissionQueryAuthorizationGroupedRepresentativeTotal = {
    representative: string;
    total: string;
};

export type PermissionCacheOpenedClose = {
    close(): void;
};

export type PermissionCacheStoredDecisionMember = {
    decision: string;
    member: boolean;
};

export type PermissionCompilationDetailedFactsDefinitionsTargetCells = {
    target: PermissionPolicyTarget;
    cells: readonly PermissionStoredDecision[];
};

export type PermissionPolicyContractsPolicyValue = {
    readonly policy: PermissionPolicyTarget;
    readonly value: PermissionLocalValue;
};

export type PermissionPolicyContractsStatus = {
    status: 'failed';
};

export type PermissionPolicyContractsAccountKind = {
    accountKind: 'anonymous';
};

/** Independent expected vocabularies keep static assertions sensitive to production type widening. */
export type TestExpectedPermissionEffectiveValue = 'allow' | 'unavailable';

export type TestExpectedPermissionWinningValue = 'allow' | 'deny' | null;

/** Historical required reads remain a subset when future information fields are declared. */
export type TestHistoricalPermissionReadCapabilityId = 'resource.read' | 'description.read' | 'participants.read' | 'connections.read' | 'activity.sharedText.read' | 'event.attendance.read' | 'event.contacts.read' | 'event.dietary.read';

/** Names alone never turn an action, another admission, or an unknown field into a Read prerequisite. */
export type TestRejectedPermissionReadCapabilityId = 'event.attachments.read' | 'event.admin.access' | 'future.unknown';

export type TestPermissionPreparedEvaluationType = 'packing' | 'event';

export type TestPermissionCandidateRoots = [
    allowed: PermissionResourceReference,
    denied: PermissionResourceReference,
    outside: PermissionResourceReference
];

export type TestPermissionSourceProjectionCollation = 'utf8mb4_bin' | 'utf8mb4_general_ci';

/** Physical attributes retained when a permission-source fixture temporarily changes text encoding. */
export interface TestPermissionResourceColumnMetadata extends ItemOwnerReferenceMigrationColumnStorageTypeCharset {
    comment: string;
}

/** One real column retained by a temporary permission UUID encoding fixture. */
export interface TestPermissionIdentityStoredColumn {
    readonly table: Table;
    readonly column: TableColumn;
}

/** One real FK detached only while both sides of its fixture encoding are changed. */
export interface TestPermissionIdentityReference {
    readonly table: Table;
    readonly key: TableForeignKey;
}

export type TestPermissionStorageHandles = 'use' | 'share';

export type TestPermissionIdentityColumn = 'uuid_left' | 'uuid_right' | 'utf8_bin' | 'utf8_ci' | 'ucs2_ci';

export type TestPermissionIdentityComparisonKind = 'uuid' | 'text';

export interface TestPermissionIdentityColumnPair {
    readonly left: TestPermissionIdentityColumn;
    readonly right: TestPermissionIdentityColumn;
}

export interface TestPermissionIdentityComparisonCase {
    readonly label: string;
    readonly left: string | null;
    readonly right: string | null;
    readonly expected: 0 | 1 | null;
}

export interface TestPermissionIdentityComparisonRow {
    readonly matched: number | string | null;
}

export interface TestPermissionIdentityKeysRow {
    readonly leftKey: Buffer | null;
    readonly rightKey: Buffer | null;
}

export interface TestPermissionIdentityTargetRow {
    readonly name: string;
}

/** A source-boundary gate separates callback completion from the transaction's successful commit. */
export interface TestPermissionBatchGate {
    readonly promise: Promise<void>;
    resolve(): void;
    reject(error: unknown): void;
}

/** Tests replace snapshot/admission I/O only; production evaluator batching and mask preparation still run. */
export interface TestPermissionBatchFixture {
    readonly admission: PermissionReadBatchAdmission;
    readonly manager: EntityManager;
    readonly callbackFinished: TestPermissionBatchGate;
    readonly commit: TestPermissionBatchGate;
    includeCalls: number;
    runCalls: number;
}


export type E2eCoreKeywordsUpdateEntityDefaultsForE2EEditToken = {editToken: string};
