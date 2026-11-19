/**
 * Owns permission-test matrices, historical expectation vocabularies and controlled cache/snapshot fixture handles.
 * SQL comparison cases keep independently stated UUID/text/NULL truth separate from the production expression builders; physical metadata models retain actual driver evidence.
 * Batch gates describe controlled callback/commit boundaries rather than a second transaction or evaluator implementation.
 * These test-only declarations import production identity/policy contracts where appropriate but grant no authority, activate no normalized reader and define no runtime permission catalogue.
 */

import type {PermissionEffectiveValue, PermissionPolicyTarget, PermissionLocalValue, PermissionResourceReference, PermissionStoredDecision, PermissionReadBatchAdmission, PermissionPolicyCache} from '../server/PermissionTypes';

import type {EntityType} from '../shared/UtilityTypes';

import type {ItemOwnerReferenceMigrationColumnStorageTypeCharset} from './TestMigrationTypes';
import type {TestNamedRow, TestRestCallback} from './TestTypes';
import type {EntityPermissionDefaultsBaselineContract} from '../shared/ApiSchemas';
import type {ApiSessionAdmissionEvidence} from '../server/ApiServerTypes';

/** Deliberately mutable caller-owned evidence exercises synchronous command detachment before database checkout. */
export type TestMutableApiSessionAdmission = {-readonly [Key in keyof ApiSessionAdmissionEvidence]: ApiSessionAdmissionEvidence[Key]};

import type {EntityManager, Table, TableColumn, TableForeignKey} from 'typeorm';

/** Submit a real permission operation and retain its result for elapsed-time measurement. */
export type TestPermissionPerformanceCall<Result> = TestRestCallback<[], Promise<Result>>;

/** Check a settled permission result against the expected outcome at its submission index. */
export type TestPermissionPerformanceVerifier<Result> = TestRestCallback<[value: Result, index: number], void>;

/**
 * Retain a driver's numeric or textual decoded permission word so assertions can normalize the actual SQL representation.
 */
export interface TestPermissionDecodedWord {
    word: number | string;
}

/**
 * Select the current administration fixture's non-Survey hosts from the common entity vocabulary.
 * The excluded Survey witness remains outside this particular permission-administration cohort.
 */
export type SharedPermissionAdministrationPermissionFeature = Exclude<EntityType, 'survey'>;

/**
 * Record one permission control's key and checked state for the browser keyword's deliberate settings edit.
 */
export type FrontendCoreChangedPermissionsKeyChecked = {
    key: string;
    checked: boolean;
};

/**
 * Observe the aggregate count returned as text by the grouped permission-query fixture.
 */
export type PermissionQueryAuthorizationGroupedTotal = {
    total: string;
};

/**
 * Retain a grouped query's selected representative and textual aggregate together, so authorization assertions inspect the real SQL row.
 */
export type PermissionQueryAuthorizationGroupedRepresentativeTotal = {
    representative: string;
    total: string;
};

/**
 * Retain only the actual policy cache's closure operation in the test teardown registry.
 * Closure releases retained entries and prevents reuse; pending callers retain their loader result and are not cancelled.
 * The unknown input/value arguments hide unused generic details without independently declaring the production method signature.
 */
export type PermissionCacheOpenedClose = Pick<PermissionPolicyCache<unknown, unknown>, 'close'>;

/**
 * Describe the two fixture-selected scalar fields retained as a cache value; these are observations, not an effective-permission implementation.
 */
export type PermissionCacheStoredDecisionMember = {
    decision: string;
    member: boolean;
};

/**
 * Pair a real policy target with the immutable stored-decision cells supplied to the compilation fixture.
 */
export type PermissionCompilationDetailedFactsDefinitionsTargetCells = {
    target: PermissionPolicyTarget;
    cells: readonly PermissionStoredDecision[];
};

/**
 * Retain one immutable policy/value input for contract tests without copying the policy or local-value definitions.
 */
export type PermissionPolicyContractsPolicyValue = {
    readonly policy: PermissionPolicyTarget;
    readonly value: PermissionLocalValue;
};

/**
 * Supply the deliberately failed-status fixture used to exercise rejection of an inadmissible policy input.
 */
export type PermissionPolicyContractsStatus = {
    status: 'failed';
};

/**
 * Supply the anonymous account-kind witness used by policy contract tests, independently of the production identity union.
 */
export type PermissionPolicyContractsAccountKind = {
    accountKind: 'anonymous';
};

/**
 * State the expected allow, deny or absent winner independently of the production resolver, so changes to its output type cannot change the oracle.
 */
export type TestExpectedPermissionWinningValue = 'allow' | 'deny' | null;

/** State the completed evaluator vocabulary independently; unavailable is not a persisted Deny or an Inherit input. */
export type TestExpectedPermissionEffectiveValue = 'allow' | 'unavailable';

/** Historical required reads remain a subset when future information fields are declared. */
export type TestHistoricalPermissionReadCapabilityId = 'resource.read' | 'description.read' | 'participants.read' | 'connections.read' | 'activity.sharedText.read' | 'event.attendance.read' | 'event.contacts.read' | 'event.dietary.read';

/** Names alone never turn an action, another admission, or an unknown field into a Read prerequisite. */
export type TestRejectedPermissionReadCapabilityId = 'event.messages.send' | 'event.admin.access' | 'future.unknown';

/**
 * Bound the prepared-evaluation fixture to its Packing and Event witnesses; this is not the complete supported-host catalogue.
 */
export type TestPermissionPreparedEvaluationType = 'packing' | 'event';

/**
 * Keep the allowed, denied and outside resource references positionally distinct in the query-authorization fixture.
 */
export type TestPermissionCandidateRoots = [
    allowed: PermissionResourceReference,
    denied: PermissionResourceReference,
    outside: PermissionResourceReference
];

/**
 * Select the two UTF-8 collations deliberately exercised by the source-projection fixture, rather than declare database-wide support.
 */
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

/**
 * Name the two Use/Share storage witnesses inspected by historical permission fixtures.
 */
export type TestPermissionStorageHandles = 'use' | 'share';

/**
 * Name columns physically created by the identity-comparison fixture across UUID, UTF-8 and UCS-2 representations.
 */
export type TestPermissionIdentityColumn = 'uuid_left' | 'uuid_right' | 'utf8_bin' | 'utf8_ci' | 'ucs2_ci';

/**
 * Choose whether a comparison scenario exercises UUID value identity or exact symbolic text identity.
 */
export type TestPermissionIdentityComparisonKind = 'uuid' | 'text';

/**
 * Retain the immutable left/right fixture columns used to render one actual comparison query.
 */
export interface TestPermissionIdentityColumnPair {
    readonly left: TestPermissionIdentityColumn;
    readonly right: TestPermissionIdentityColumn;
}

/**
 * State a labelled pair of nullable input values and independently expected SQL three-valued result.
 * The expected literal remains separate from the production comparison builder.
 */
export interface TestPermissionIdentityComparisonCase {
    readonly label: string;
    readonly left: string | null;
    readonly right: string | null;
    readonly expected: 0 | 1 | null;
}

/**
 * Observe the driver's numeric, textual or NULL comparison result before the fixture normalizes it for assertion.
 */
export interface TestPermissionIdentityComparisonRow {
    readonly matched: number | string | null;
}

/**
 * Retain the actual nullable binary keys returned by the physical UUID comparison query.
 */
export interface TestPermissionIdentityKeysRow {
    readonly leftKey: Buffer | null;
    readonly rightKey: Buffer | null;
}

/**
 * Retain an immutable selected database-name row through the common test name projection.
 * The value is observation evidence for fixture ownership rather than permission to touch the named database.
 */
export type TestPermissionIdentityTargetRow = Readonly<TestNamedRow>;

/** A source-boundary gate separates callback completion from the transaction's successful commit. */
export interface TestPermissionBatchGate {
    readonly promise: Promise<void>;

    /**
     * Release this gate's controlled void promise at the boundary selected by the test.
     * The gate models callback or commit observation independently from the other gate in the fixture.
     * Resolution alone is no proof that a production transaction committed or that its caller acknowledged a command.
     */
    resolve(): void;

    /**
     * Reject this gate's controlled promise with the supplied unknown failure value.
     * Preserve the diagnostic chosen by the scenario rather than manufacturing a production rejection class.
     * The executable fixture owns how that rejection reaches its snapshot/commit seam and any required cleanup.
     */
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

/**
 * Read only the canonical defaults baseline's required edit token from an actual response.
 * The owning keyword obtains current actor headers and performs the command; this projection cannot manufacture comparison evidence.
 */
export type E2eCoreKeywordsUpdateEntityDefaultsForE2EEditToken = Pick<EntityPermissionDefaultsBaselineContract, 'editToken'>;

/**
 * Observe optional status/code fields on an authorization failure without presuming every thrown value is an application error.
 */
export type RetainedOutputAuthorizationErrorStatusCode = {
    status?: number;
    code?: string;
};

/**
 * Retain the actual Session identifier inspected by guarded retained-output authorization fixtures.
 */
export type RetainedOutputAuthorizationSid = {
    sid: string;
};

/** The two fixture-owned polymorphic resource columns whose original native clauses may be restored. */
export type TestPermissionResourceColumn = 'resource_type' | 'resource_id';
