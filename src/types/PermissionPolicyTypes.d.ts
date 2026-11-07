import type {PermissionStoredPair} from './PermissionStorageTypes';
import type {PERMISSION_IDENTIFIER_LIMITS} from '../common/lib/permissionIdentifiers';
import type {EntityType} from './UtilTypes';
import type {PERMISSION_CAPABILITIES} from '../backend/modules/permissions/catalogue';
import type {PERMISSION_RESPONSIBILITY_DEFINITIONS, PERMISSION_LOCAL_VALUES, PERMISSION_AUDIENCES} from '../backend/modules/permissions/values';

/** Responsibility meaning is authored data; management links never imply an automatic hierarchy or grants. */
export interface PermissionCatalogueResponsibility<Responsibility extends string> {
    readonly id: Responsibility;
    readonly meaning: string;
    readonly management: Responsibility;
}

/** A declared policy capability is independent of whether its host currently implements an operation. */
export interface PermissionCatalogueCapability<Host extends string, Capability extends string> {
    readonly id: Capability;
    readonly owner: 'common' | Host;
}

/** IDs are permanent encoding positions. Removing, moving or reusing a published ID is not an addition. */
export interface PermissionCataloguePair<Capability extends string, Responsibility extends string> {
    readonly id: number;
    readonly capability: Capability;
    readonly responsibility: Responsibility;
}

/** One historical allocation remains recognized after its current field is retired. */
export interface PermissionCataloguePairDeclaration extends PermissionCataloguePair<string, string> {
    readonly retired?: true;
}

export interface PermissionCatalogueAllocation extends PermissionCataloguePair<string, string> {
    readonly retired: boolean;
}

export type PermissionPairLedgerValue = number | {
    readonly id: number;
    readonly retired: true;
};

/** Each capability explicitly declares supported roles; an additional role does not create other pairs. */
export type PermissionPairLedger<Capability extends string, Responsibility extends string> = Readonly<Record<Capability, Readonly<Partial<Record<Responsibility, PermissionPairLedgerValue>>>>>;

export interface PermissionCatalogueDefinition<Host extends string, Capability extends string, Responsibility extends string> {
    readonly hosts: readonly Host[];
    readonly capabilities: readonly PermissionCatalogueCapability<Host, Capability>[];
    readonly responsibilities: readonly PermissionCatalogueResponsibility<Responsibility>[];
    readonly pairs: readonly PermissionCataloguePairDeclaration[];
    /** Supply an earlier declaration when reviewing an additive amendment; no persistent revision is introduced. */
    readonly previousPairs?: readonly PermissionCataloguePair<string, string>[];
}

/** Static immutable facts and lookups only; no plugin registration, actor facts or executable policy rules. */
export interface PermissionCatalogue<Host extends string, Capability extends string, Responsibility extends string> {
    readonly pairs: readonly PermissionCataloguePair<Capability, Responsibility>[];
    readonly allocatedPairs: readonly PermissionCatalogueAllocation[];
    readonly bitLength: number;
    pair(capability: string, responsibility: string): PermissionCataloguePair<Capability, Responsibility> | undefined;
    allocation(capability: string, responsibility: string): PermissionCatalogueAllocation | undefined;
    pairsFor(host: Host): readonly PermissionCataloguePair<Capability, Responsibility>[];
    capabilitiesFor(host: Host): readonly Capability[];
    storedPairs(host: Host, pairs: readonly PermissionStoredPair[]): readonly PermissionCataloguePair<Capability, Responsibility>[];
    management(responsibility: Responsibility): Responsibility;
}

/** Symbolic storage identity bounds are independent of catalogue cardinality and role meanings. */
export type PermissionIdentifierKind = keyof typeof PERMISSION_IDENTIFIER_LIMITS;

/** Shared policy identity follows the application's root identity, independently of host adoption.
 * Future root kinds extend EntityType once; items never become independent policy owners. */
export type PermissionResourceType = EntityType;

export type PermissionCapabilityId = keyof typeof PERMISSION_CAPABILITIES;

export type PermissionResponsibility = keyof typeof PERMISSION_RESPONSIBILITY_DEFINITIONS;

export type PermissionManagementResponsibility = typeof PERMISSION_RESPONSIBILITY_DEFINITIONS[PermissionResponsibility]['management'];

export type PermissionLocalValue = typeof PERMISSION_LOCAL_VALUES[number];

export type PermissionExplicitValue = Exclude<PermissionLocalValue, 'inherit'>;

export type PermissionEffectiveValue = 'allow' | 'unavailable';

export type PermissionAudience = typeof PERMISSION_AUDIENCES[number];

export type PermissionContext = 'ordinary' | 'access' | 'connection' | 'retainedOwn' | 'sourceInspection' | 'initialClaim';

/** Resource admission bootstraps Read; all information prerequisites follow the catalogue's authored kind. */
export type PermissionReadCapabilityId = 'resource.read' | {
    [Capability in PermissionCapabilityId]: typeof PERMISSION_CAPABILITIES[Capability]['kind'] extends 'information'
        ? Capability : never;
}[PermissionCapabilityId];

export type PermissionInformationProjection = 'description' | 'participants' | 'connections'
    | 'activitySharedText' | 'eventAttendance' | 'eventContacts' | 'eventDietary';

/** Context qualification remains source-owned; these are additional permission prerequisites only. */
export interface PermissionReadRequirement {
    readonly context: PermissionContext;
    readonly capabilities: readonly PermissionReadCapabilityId[];
}

/** An existing host operation or information output, distinct from policy validity. */
export interface PermissionOperationDefinition {
    readonly resourceType: PermissionResourceType;
    /** Contexts for business operations/information delivery, not gates on underlying policy Use.
     * D01-M evaluates Use in Access without borrowing unrelated business Read prerequisites;
     * initial link application likewise retains its independently admitted claim context. */
    readonly contexts: readonly PermissionContext[];
    /** Additional operation/delivery prerequisites; they never rewrite a stored or effective decision. */
    readonly requiredReads: readonly PermissionReadRequirement[];
    readonly informationProjection?: PermissionInformationProjection;
    /** Constrains a concrete operation alternative, not root effective Use or D01-M mutation authority.
     * Holding an own-item capability does not require owning an item; using it on an item does.
     * It never synthesizes Use of an independently configured ordinary action. */
    readonly requiredRelationship?: 'itemOwner' | 'offerOwner' | 'slotOwner';
}

/** Common identities are policy-valid on every application root; specialized identities stay at their owner.
 * A missing host operation does not invalidate a shared setting or create a new business operation. */
export interface PermissionCapabilityDefinition {
    readonly owner: 'common' | PermissionResourceType;
    readonly kind: 'admission' | 'action' | 'information';
    readonly label: string;
    readonly help: string;
    readonly operations: readonly PermissionOperationDefinition[];
}

/** Authoring preserves literal prerequisites before the catalogue-derived public Read identity is available.
 * The existing public catalogue accessor checks every completed definition against that finite identity. */
export type PermissionAuthoredReadRequirement<Read extends string> =
    Omit<PermissionReadRequirement, 'capabilities'> & {readonly capabilities: readonly Read[]};

export type PermissionAuthoredOperationDefinition<Read extends string> =
    Omit<PermissionOperationDefinition, 'requiredReads'> & {
        readonly requiredReads: readonly PermissionAuthoredReadRequirement<Read>[];
    };

export type PermissionAuthoredCapabilityDefinition<Kind extends PermissionCapabilityDefinition['kind'], Read extends string> =
    Omit<PermissionCapabilityDefinition, 'kind' | 'operations'> & {
        readonly kind: Kind;
        readonly operations: readonly PermissionAuthoredOperationDefinition<Read>[];
    };

export interface PermissionPair {
    readonly capability: PermissionCapabilityId;
    readonly responsibility: PermissionResponsibility;
}

/** Caller-owned error presentation does not change the shared tuple validation contract. */
export interface PermissionPairValidationOptions {
    readonly invalid: string;
    readonly repeated: string;
    /** Legacy draft decoding uses TypeError for null/undefined cells; effective selection uses RangeError. */
    readonly missingPairError?: ErrorConstructor;
}

export type PermissionPolicyTarget = {readonly kind: 'audience'; readonly audience: PermissionAudience}
    | {readonly kind: 'personal'; readonly profileId: string}
    | {readonly kind: 'group'; readonly groupId: string};

export interface PermissionResourceReference {
    readonly resourceType: PermissionResourceType;
    readonly resourceId: string;
}

/** Actor and viewed recipient remain explicit and distinct from a mutable HTTP Session.
 * The caller supplies current validated Profile control; this structural value is not proof of identity.
 * No Profile activates only Everyone; a controlled Profile additionally activates its actual account branch. */
export type PermissionRecipient = {readonly accountKind: 'anonymous'; readonly profileId: null}
    | {readonly accountKind: 'guest' | 'fullAccount'; readonly profileId: string};

export type PermissionSourcePosition = 'everyone' | 'profile' | 'accountBranch' | 'participant' | 'group' | 'personal';

/** Raw source identity is internal evidence; it is not permission to disclose membership or upstream rules. */
export interface PermissionSourceReference {
    readonly origin: 'local' | 'event';
    readonly resource: PermissionResourceReference;
    readonly position: PermissionSourcePosition;
    readonly policy: PermissionPolicyTarget | {readonly kind: 'owner'};
    readonly inheritance: 'none' | 'optional' | 'mandatoryConnection';
}

export interface PermissionSourceDecision extends PermissionPair {
    readonly source: PermissionSourceReference;
    readonly value: PermissionExplicitValue;
}

/** Protected ownership, genuine participation and policy headers are independent facts. */
export interface PermissionSourceFacts {
    readonly resource: PermissionResourceReference;
    readonly ownerProfileId: string | null;
    readonly recipient: PermissionRecipient;
    readonly participant: boolean;
    readonly directGroupIds: readonly string[];
    readonly personalHeaderExists: boolean;
    readonly decisions: readonly PermissionSourceDecision[];
    /** Explicitly loaded local inspection scopes, independent of active recipient sources.
     * An absent scope is incomplete inspection evidence, never an implicit Inherit setting. */
    readonly localPolicies?: readonly {
        readonly policy: PermissionPolicyTarget;
        readonly decisions: readonly (PermissionPair & {readonly value: PermissionExplicitValue})[];
    }[];
    readonly eventSource: PermissionEventSourceFacts | null;
}

export interface PermissionEventSourceFacts {
    readonly event: Omit<PermissionSourceFacts, 'resource' | 'eventSource'> & {
        readonly resource: PermissionResourceReference & {readonly resourceType: 'event'};
        readonly eventSource: null;
    };
    /** Optional same-identity association selections only. The actual qualifying association supplies
     * its mandatory positive connection Use inputs independently, even when this list is empty. */
    readonly acceptedPairs: readonly PermissionPair[];
}

/** Absence and failure cannot share the same representation in later evaluators or query adapters. */
export type PermissionSourceLoad = {readonly status: 'complete'; readonly facts: PermissionSourceFacts}
    | {readonly status: 'failed'; readonly resource: PermissionResourceReference; readonly reason: PermissionReadFailureReason};

export interface PermissionEvaluationRequest {
    readonly resource: PermissionResourceReference;
    readonly recipient: PermissionRecipient;
    /** The caller's admitted context bounds later projection; it does not make business prerequisites
     * additional conditions of underlying Use for Access administration or initial link application. */
    readonly context: PermissionContext;
    readonly pairs: readonly PermissionPair[];
    /** Selects one admitted local policy for explicit-value inspection, independently of effective sources. */
    readonly localPolicy?: PermissionPolicyTarget;
}

/** Explicit local selection is not an effective result; final unavailability is not stored Deny. */
export interface PermissionPairResult extends PermissionPair {
    /** Null means no local-policy inspection was requested. A selected policy's absent decision is
     * represented by its exact requested identity and value Inherit, never an effective local aggregate. */
    readonly localSetting: {readonly policy: PermissionPolicyTarget; readonly value: PermissionLocalValue} | null;
    readonly effectiveValue: PermissionEffectiveValue;
    readonly winningValue: PermissionExplicitValue | null;
    readonly protectedOwner: boolean;
    readonly winners: readonly PermissionSourceReference[];
}

/** Business availability remains separate when policy Use is Allow but a host operation, Read or fact is missing.
 * It never changes underlying policy Use in Access or the independently admitted initial-claim context. */
export interface PermissionOperationAvailability {
    readonly capability: PermissionCapabilityId;
    readonly context: PermissionContext;
    readonly available: boolean;
    readonly missingReads: readonly PermissionReadCapabilityId[];
    readonly relationshipSatisfied: boolean | null;
}

export type PermissionEvaluationResult = {readonly status: 'complete'; readonly results: readonly PermissionPairResult[]}
    | {readonly status: 'failed'; readonly reason: PermissionReadFailureReason};

export interface PermissionBatchEvaluationRequest {
    readonly recipient: PermissionRecipient;
    readonly requests: readonly Omit<PermissionEvaluationRequest, 'recipient'>[];
}

export interface PermissionBatchEvaluationEntry {
    readonly resource: PermissionResourceReference;
    readonly results: readonly PermissionPairResult[];
}

/** A failed source load is never returned as a successful empty batch selection. */
export type PermissionBatchEvaluationResult = {readonly status: 'complete'; readonly entries: readonly PermissionBatchEvaluationEntry[]}
    | {readonly status: 'failed'; readonly resource: PermissionResourceReference; readonly reason: PermissionReadFailureReason};

/** Relational selection requires all requested pairs before matching, counts and pagination. */
export interface PermissionQuerySelection {
    readonly resourceType: PermissionResourceType;
    readonly recipient: PermissionRecipient;
    readonly context: PermissionContext;
    readonly requiredPairs: readonly PermissionPair[];
}

export interface PermissionCellEditability extends PermissionPair {
    readonly editable: boolean;
    readonly requiredManagement: PermissionManagementResponsibility;
    readonly reason: 'owner' | 'authorized' | 'unsupported' | 'missingUse' | 'missingManagement';
}

/** Accurate results can be shown with protected source detail withheld; do not relabel them Inherit. */
export interface PermissionExplanation extends PermissionPair {
    readonly effectiveValue: PermissionEffectiveValue;
    readonly attribution: {readonly status: 'visible'; readonly sources: readonly PermissionSourceReference[]}
        | {readonly status: 'limited'};
}

export interface PermissionProposedDecisionChange extends PermissionPair {
    readonly previous: PermissionLocalValue;
    readonly proposed: PermissionLocalValue;
}

/** Proposed grants are data to review, never current authority for their own submission. */
export interface PermissionProposedPolicyChange {
    readonly resource: PermissionResourceReference;
    readonly target: PermissionPolicyTarget;
    readonly changes: readonly PermissionProposedDecisionChange[];
}

export type PermissionReadFailureReason = 'incomplete' | 'unavailable';
