import type {ListType} from './ListTypes';

/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type {CombEntityType, EntityType, EntityItemType, PartialRecord, DatabaseManagerAction} from './UtilTypes';
import type {Request} from 'express';
import type {PERM} from '../backend/modules/lib/permissions';
import type {User} from '../backend/modules/database/entities/user/User';
import type {Guest} from '../backend/modules/database/entities/user/Guest';
import type {Profile} from '../backend/modules/database/entities/user/Profile';
import type {EntityAdminAssignment} from '../backend/modules/database/entities/permissions/EntityAdminAssignment';
import type {EntityPermissions} from '../backend/modules/database/entities/permissions/EntityPermissions';
import type {EventRegistration} from '../backend/modules/database/entities/event/EventRegistration';
import type {Event} from '../backend/modules/database/entities/event/Event';
import type {EntityManager, ObjectLiteral, SelectQueryBuilder} from 'typeorm';
import type {EntityPropertyField} from './EntityTypes';
import type {PERMISSION_IDENTIFIER_LIMITS} from '../common/lib/permissionIdentifiers';
import type {PERMISSION_CAPABILITIES} from '../backend/modules/permissions/catalogue';
import type {
    PERMISSION_RESPONSIBILITY_DEFINITIONS, PERMISSION_LOCAL_VALUES, PERMISSION_AUDIENCES,
} from '../backend/modules/permissions/values';
import type {Settings} from './SettingsTypes';
import type {OverviewQuery, OverviewReadResult, ProfileReferenceFact} from './UserTypes';

import type {EventInvoice} from '../backend/modules/database/entities/event/EventInvoice';
import type {DIETARY, EventOrdinaryFacts} from './EventTypes';
import type {WeekDay, WeekInMonth} from './SurveyTypes';
import type {ActivityParticipantSummary} from './ActivityTypes';
import type {components} from './api/v1';
import type {ArchiveTarget, LockedArchiveContext} from './ArchiveTypes';
import type {Session} from '../backend/modules/database/entities/session/Session';

/** Permission contracts. */

export type AdministratorProfileReference = {
    id: string;
    profileId: string;
};

/** Existing mask-based storage remains live until the permission cutover. */
export interface LegacyPermissionTarget {
    entityType: CombEntityType;
    entityId: string;
}

export interface LegacyPermissionRow extends LegacyPermissionTarget {
    audience: Audience;
    perms: number;
}

export interface LegacyPermissionDefaults {
    guest?: number;
    participant?: number;
    authenticated?: number;
    public?: number;
}

export type ErrorAdapter = {
    forbidden: () => never;
};

export type PermissionSubjectGetter = (req: Request) => Promise<Subject> | Subject;

export type PermType = keyof typeof PERM;

/** A field's own grant and deliberate any-of parent fallback share one declaration. */
export interface PermissionFieldRule {
    permission: PermType;
    parent?: PermType | PermType[];
}

/** Normalized administrator intent shared by direct and versioned controller adapters. */
export type EntityAdministratorCommand = {
    kind: 'add' | 'update';
    mask?: number;
    createdBy?: number;
} | {kind: 'remove'};

/** Domain evidence; each transport retains its own existing error presentation. */
export type EntityAdministratorOutcome = 'saved' | 'profile-missing' | 'mask-required';

/** Compare a loaded grant without selecting persistence or changing request authority.
 * A real row with a zero mask remains distinct from an absent grant. */
export type EntityAdministratorGrantReview = (mask: number | null, exists: boolean) => void;

export type GetResource = (req: Request) => any;

export type GetAdditional = (req: Request) => any[];

export type EntityGetter = (req: Request) => Promise<EntityDescriptor> | EntityDescriptor;

export type ItemGetter = (req: Request) => Promise<ItemDescriptor[]> | ItemDescriptor[];

export type ItemWithParentGetter = (req: Request) => Promise<ItemSubject> | ItemSubject;

type DescriptorBase = {
    entityId: string;
    ownerId?: string | null;
    eventId?: string | null;
}

export type EntityDescriptor = DescriptorBase & {
    entityType: EntityType;
};

export type ItemDescriptor = DescriptorBase & {
    entityType: EntityItemType;
};

export type ItemSubject = {
    item: ItemDescriptor;
    parent: EntityDescriptor; // parent is the entity
};

export type Subject = { kind: 'entity'; entity: EntityDescriptor } | {
    kind: 'item';
    item: ItemDescriptor;
    parent: EntityDescriptor
};

export type SessionLike = {
    auth?: {
        user?: Partial<User> & { id: number } | null,
        guest?: Partial<Guest> & { id: string } | null
    },
    profile?: Partial<Profile> & { id: string } | null
};

export type PermMeta = {
    key: string,
    bit: number,
    label: string,
}

export type PermPreset = {
    key: string,
    label: string,
    mask: number,
}

export type PermData = PartialRecord<Audience, number>

export type Audience = 'guest' | 'participant' | 'authenticated' | 'public';

/** Engine-provided one-bit candidate filter; the DBAL translates it without inferring policy. */
export interface EntityPermissionQueryScope {
    profileId: string | null;
    audiences: Exclude<Audience, 'participant'>[];
    requiredMask: number;
}

/** Batched legacy storage facts; only the permission engine interprets their masks and membership. */
export interface EntityPermissionInputs {
    individual: EntityAdminAssignment[];
    defaults: EntityPermissions[];

    /** Event IDs are qualified requested cache keys, not physical PK spelling for later writes. */
    registrations: Array<Pick<EventRegistration, 'id'> & {event: Pick<Event, 'id'>}>;

    /** Same requested-key contract as registrations, supplied by the actual Event identity owner. */
    ownedEvents: Array<Pick<Event, 'id'>>;
}

export type SaveOpts = {

    /** Optional caller-owned transaction; omitted by all existing direct callers. */
    manager?: EntityManager;

    /** Form collectors post permission keys; validated versioned commands supply numeric masks. */
    inputFormat?: 'permissionKeys' | 'masks';

    /** Name of the root field in the form body (default: "defaultPerms") */
    fieldBase?: string;

    /**
     * If true, audiences missing from the body are treated as mask 0 (clear).
     * If false (default), missing audiences are left unchanged.
     */
    clearMissing?: boolean;

    /** Which audiences to consider; default covers all. */
    audiences?: Audience[];
};

/** Small caches to avoid repeated calls within a request */
export type PermEngineCaches = {
    participant?: Map<string, boolean>;           // requested Event spelling -> qualified membership
    userPerms?: Map<string, number>;              // `${type}:${id}:${userId}` -> mask
    defaults?: Map<string, Record<string, number>>; // `${type}:${id}` -> defaults map
};

export type PermBundle = {
    entity: PermView,
    items: Map<string, PermView>,
    item: (id: string) => PermView,
    itemHas: (id: string, key: keyof typeof PERM) => boolean,
    itemAllow: (
        id: string,
        key: keyof typeof PERM,
        parentKey?: keyof typeof PERM | (keyof typeof PERM)[]
    ) => boolean,
    toJSON?: () => string,
}

export type PermMetaBundle = {
    permMeta: PermMeta[],
    defaultPerms: PermData,
    presets: PermPreset[],
}

/** Evaluated grants shared by feature controllers and permission bundles. */
export type PermView = {
    mask: number;
    parentMask: number;
    has: (k: keyof typeof PERM) => boolean;              // self only
    allow: (k: keyof typeof PERM, parentKey?: keyof typeof PERM | (keyof typeof PERM)[]) => boolean; // self OR parent
    all: (...keys: (keyof typeof PERM)[]) => boolean;    // all on self
    any: (...keys: (keyof typeof PERM)[]) => boolean;    // any on self
    bits: Record<string, boolean>;                       // quick flags
};

export type EntityAdministratorGrantReviewer = () => Promise<EntityAdministratorCommand | void>;

export type EntityPropertyPermissionEntry = [EntityPropertyField, PermType];

export type EntityAdministratorReviewOrder = 'profile-first' | 'review-first';

/** Permission Policy contracts. */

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
     * Permission administration evaluates Use in Access without borrowing unrelated business Read prerequisites;
     * initial link application likewise retains its independently admitted claim context. */
    readonly contexts: readonly PermissionContext[];

    /** Additional operation/delivery prerequisites; they never rewrite a stored or effective decision. */
    readonly requiredReads: readonly PermissionReadRequirement[];
    readonly informationProjection?: PermissionInformationProjection;

    /** Constrains a concrete operation alternative, not root effective Use or permission-administration authority.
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

/** Permission Draft contracts. */

/** One explicit local editor value; Inherit becomes decision absence only at persistence. */
export interface PermissionCell extends PermissionPair {
    readonly value: PermissionLocalValue;
}

/** One selected local policy, including sparse untouched values and unusual valid combinations. */
export interface PermissionPolicyDraft {
    readonly resourceType: PermissionResourceType;

    /** Absent for a new creation draft; existing-root transformations retain this exact draft identity. */
    readonly resourceId?: string;
    readonly target: PermissionPolicyTarget;
    readonly cells: readonly PermissionCell[];
}

/**
 * Known creation inputs, not effective rights. Every settled operation starter can be covered
 * while other valid shared-policy cells remain unselected; partial is never all-Inherit.
 */
export interface PermissionCreationDefaults {
    readonly resourceType: PermissionResourceType;
    readonly completeness: 'complete' | 'partial';
    readonly policies: readonly PermissionPolicyDraft[];

    /** Pairs whose audience inputs were not selected; they are omitted from every returned policy. */
    readonly unresolved: readonly PermissionPair[];
}

/** Currently adopted list/plan hosts; neither Event parenting nor Survey adoption is inferred. */
export type PermissionListPlanResourceType = 'packing' | 'drivers' | 'activity';

/**
 * Initial inheritance selections for a new association, separate from local audience defaults and stored-policy conversion.
 * These pairs accept matching Event sources; selecting them grants no authority by itself.
 */
export interface PermissionInheritanceDefaults {
    readonly resourceType: PermissionListPlanResourceType;
    readonly sourceResourceType: 'event';

    /** Finite optional selections owned by the new association; no future key is automatically added. */
    readonly optionalPairs: readonly PermissionPair[];

    /** Positive-only connection Use floor, not persisted or deselectable as optional acceptance. */
    readonly mandatoryPairs: readonly PermissionPair[];
}

/** The approved four manual tasks are input transformations rather than stored roles. */
export type PermissionTaskPresetId = 'basic-reading' | 'self-contribution' | 'own-item-authoring'
    | 'assignment-coordination';

export type PermissionPresetResourceType = PermissionListPlanResourceType;

export interface PermissionTaskPreset {
    readonly id: PermissionTaskPresetId;
    readonly capabilities: readonly PermissionCapabilityId[];
}

/** A deliberately selected policy receives only the listed local changes. */
export interface PermissionPolicyPatch {
    readonly resourceType: PermissionResourceType;
    readonly resourceId?: string;
    readonly target: PermissionPolicyTarget;
    readonly changes: readonly PermissionCell[];
}

/** A fixed preset is refused as a whole when a declared cell cannot be edited. */
export type PermissionPresetResult = {readonly status: 'ready'; readonly patch: PermissionPolicyPatch}
    | {readonly status: 'blocked'; readonly blocked: readonly PermissionPair[]};

/** Bulk scope is the selected responsibility's currently editable cells, independent of collapsed UI sections. */
export interface PermissionBulkResult {
    readonly patch: PermissionPolicyPatch;
    readonly excluded: readonly PermissionPair[];
}

/** An audience's known initializer is independent from accepted Event source pairs. */
export interface PermissionAudienceInitializer {
    readonly audience: PermissionAudience;
    readonly allowedCapabilities: readonly PermissionCapabilityId[];
}

/** Permission Administration contracts. */

/** Callback-local current evidence; never attached to a request or retained as later authority. */
export interface PermissionAdministrationContext {
    readonly resource: PermissionResourceReference;
    readonly session: SessionLike;
    readonly recipient: PermissionRecipient;
    readonly write: PermissionWriteContext;
    readonly authority: readonly PermissionPairResult[];
    readonly access: PermissionAccessStorage;
}

export type PermissionAdministrationAction<Result> = (manager: EntityManager, context: PermissionAdministrationContext) => Promise<Result>;

export interface PermissionPolicyMutation {
    readonly target: PermissionPolicyTarget;
    readonly changes: readonly PermissionCell[];
    readonly editToken: string | undefined;

    /** Only personal entries support explicit Add/Remove; omission edits an existing entry. */
    readonly entry?: 'add' | 'remove';
}

export type PermissionGroupMutation = {
    readonly operation: 'create';
    readonly name: string;
    readonly members: readonly string[];
    readonly changes: readonly PermissionCell[];
} | {
    readonly operation: 'update' | 'delete';
    readonly groupId: string;
    readonly editToken: string | undefined;
    readonly name?: string;
    readonly members?: readonly string[];
    readonly changes?: readonly PermissionCell[];
};

/** One ordinary Save is validated against its pre-change authority and committed atomically. */
export interface PermissionAdministrationSave {
    readonly resource: PermissionResourceReference;
    readonly session: SessionLike;
    readonly policies: readonly PermissionPolicyMutation[];
    readonly groups: readonly PermissionGroupMutation[];

    /** A submitted association shares the ordinary Save's transaction, authority and rollback. */
    readonly association?: PermissionAssociationChange;
}

export interface PermissionPolicyEditBaseline {
    readonly target: PermissionPolicyTarget;
    readonly exists: boolean;
    readonly cells: readonly PermissionCell[];
    readonly editToken: string;
}

export interface PermissionAdministrationSaveResult {
    readonly createdGroupIds: readonly string[];
}

/** Full local roster and edit baseline require current Use and delegation for every carried decision. */
export interface PermissionGroupEditBaseline extends PermissionStoredGroup {
    readonly editToken: string;
}

/** Permission Association contracts. */

/** Mechanical connection projection; this contains no business content, contact or token data. */
export interface PermissionConnectionRecord {
    readonly id: string;
    readonly title: string;
    readonly ownerName: string;
    readonly eventId: string | null;
    readonly eventTitle: string | null;
}

/** Authorized title ordering supplies a seek cursor without reading private calendar values. */
export type PermissionConnectionPosition = Pick<PermissionConnectionRecord, 'title' | 'id'>;

/** Connection authority permits identifiers only, independently of ordinary resource entry. */
export interface PermissionConnectionPresentation {
    readonly resource: PermissionResourceReference;
    readonly title: string;
    readonly ownerName: string;
    readonly event: {readonly id: string; readonly title: string} | null;
}

export interface PermissionAssociationBaseline {
    readonly connection: PermissionConnectionPresentation;

    /** Existing current-value comparison evidence, never permission or a writable revision. */
    readonly editToken: string;
}

/** A relationship command retains its actual old association and the separately reviewed selection. */
export interface PermissionAssociationChange {
    readonly eventId: string | null;
    readonly expectedEventId: string | null;

    /** The Event-side operation only unlinks its own currently matching relationship. */
    readonly side?: 'child' | 'event';
    readonly editToken?: string;
    readonly optionalPairs?: readonly PermissionPair[];
}

export interface PermissionInheritanceChange {
    readonly optionalPairs: readonly PermissionPair[];
    readonly editToken?: string;
}

/** Access inspection may disclose optional source choices only under its separate manager qualification. */
export interface PermissionInheritanceBaseline {
    readonly optionalPairs: readonly PermissionPair[];
    readonly editToken: string;
}

export interface PermissionAssociationOutcome {
    readonly changed: boolean;
    readonly eventId: string | null;
}

/** Optional policy editing does not disclose the independently protected Event relationship. */
export interface PermissionInheritanceOutcome {
    readonly changed: boolean;
}

/** Permission Cache contracts. */

/** RAM-owned successful value and its fixed return-time lease. */
export interface PermissionPolicyCacheEntry<Value> {
    value: Value;
    loadedAt: number;
    bytes: number;
}

/** The settings owner supplies one immutable configuration snapshot per cache instance. */
export type PermissionPolicyCacheSettings = Readonly<Pick<Settings, 'permissionPolicyCacheTtlMs'
    | 'permissionPolicyCacheMaxEntries' | 'permissionPolicyCacheMaxBytes'
    | 'permissionPolicyCacheMaxPendingLoads' | 'permissionPolicyCacheEntryOverheadBytes'>>;

/** The caller captures immutable inputs and complete values; the cache owns no permission parsing. */
export interface PermissionPolicyCacheOptions<Input, Value> {
    readonly load: (input: Input) => Value | PromiseLike<Value>;
    readonly isCacheable: (value: Value) => boolean;

    /** Include opaque retained state; this is estimated retention, not exact JavaScript heap. */
    readonly sizeOf: (value: Value) => number;
    readonly settings: PermissionPolicyCacheSettings;
    readonly now?: () => number;
}

export interface PermissionPolicyCacheStats {
    readonly hits: number;
    readonly misses: number;
    readonly loads: number;
    readonly coalesced: number;
    readonly expired: number;
    readonly evicted: number;
    readonly oversized: number;
    readonly failures: number;
    readonly refused: number;
    readonly accountingErrors: number;
    readonly uncacheable: number;
    readonly entries: number;
    readonly bytes: number;

    /** Tracked pending keys only; the normal getter retains its existing admission owner. */
    readonly pendingLoads: number;
    readonly closed: boolean;
}

export interface PermissionPolicyCache<Input, Value> {
    readonly settings: PermissionPolicyCacheSettings;
    get(key: string, input: Input): Promise<Value>;
    purgeExpired(): number;
    stats(): PermissionPolicyCacheStats;
    close(): void;
}

/** Every permission read crosses this boundary; only an eligible ordinary result may enter RAM reuse. */
export type PermissionCacheRead<Input, Value> = {
    readonly mode: 'ordinary';
    readonly cache: () => PermissionPolicyCache<Input, Value>;
    readonly key: string;
    readonly input: Input;
} | {
    readonly mode: 'fresh';
    readonly load: () => Promise<Value>;
};

export type PermissionCacheLoadResolution<Value> = (value: Value | PromiseLike<Value>) => void;

export type PermissionCacheLoadRejection = (reason: unknown) => void;

/** Internal evaluator dispatch, independent of canonical storage and the result shapes of fresh consumers. */
export interface PermissionPreparedRead {
    readonly kind: 'prepared';
    readonly request: PermissionPreparedRequest;
    readonly inspection: boolean;
}

/** The evaluator owns a fresh loader's capture/snapshot; the cache boundary never interprets its result. */
export interface PermissionFreshRead<Value> {
    readonly kind: 'detailed' | 'query';
    readonly load: () => Promise<Value>;
}

/** One captured ordinary miss; its cache promise is resolved only after the shared snapshot finishes. */
export interface PermissionPreparedBatchEntry {
    readonly request: PermissionPreparedRequest;
    readonly resolve: (result: PermissionPreparedResult) => void;
}

/** The evaluator owns grouping; persistence owns capacity, deadlines and transaction lifetime. */
export interface PermissionPreparedBatch {
    readonly entries: PermissionPreparedBatchEntry[];
    readonly admission: PermissionReadBatchAdmission;
    closed: boolean;
}

/** Permission Compiled contracts. */

/** Canonical finite data on one existing SQL policy row; there is no cell tracking or rule language. */
export interface CanonicalPolicyDocument {
    readonly version: 1;
    readonly cells: readonly PermissionHistoricalDecision[];
}

/** Writer-derived vectors. The layout identifies byte encoding; permanent pair identities own bit meaning. */
export interface CompiledPermissionFrame {
    readonly layout: string;
    readonly allow: readonly number[];
    readonly deny: readonly number[];
}

export interface PreparedPolicyRecord {
    readonly canonical: CanonicalPolicyDocument;
    readonly compiled: CompiledPermissionFrame;
}

/** Current canonical data returned on the existing command's held manager. */
export interface ExistingPolicyRecord extends PreparedPolicyRecord {
    readonly parent: PermissionCellParent;
}

/** Direct Group membership and personal selection were proved by the source DBAL, not this structural DTO. */
export interface PermissionCompiledPolicySource {
    readonly target: PermissionPolicyTarget;
    readonly compiled: CompiledPermissionFrame;
}

/** Minimal ordinary projection: no canonical JSON, rosters, names, link secrets or per-cell objects. */
export interface PermissionCompiledInputStorage {
    readonly resource: PermissionResourceReference;
    readonly exists: boolean;
    readonly ownerProfileId: string | null;
    readonly eventId: string | null;
    readonly policies: readonly PermissionCompiledPolicySource[];
    readonly acceptedPairs: readonly PermissionStoredPair[];
}

/** One coherent local/Event package produced before the normal read transaction completes. */
export interface PermissionCompiledSourceStorage {
    readonly input: PermissionCompiledInputStorage;
    readonly participant: boolean;
    readonly eventSource: {
        readonly input: PermissionCompiledInputStorage;
        readonly participant: boolean;
    } | null;
}

/** One committed compiled graph read; the source owner validates registration scope and assembles requested packages. */
export interface PermissionCompiledSourceRead {
    readonly inputs: readonly PermissionCompiledInputStorage[];
    readonly registrationReferences: readonly {readonly profileId: string; readonly eventId: string}[];
    readonly participantEventIds: readonly string[];
}

/** Private positional UNION transport. UUIDs use common text; exact symbolic pair identifiers remain binary until decoded. */
export interface PermissionCompiledSourceRow extends PermissionPolicyDataSourceRow {
    readonly kind: 'root' | 'personal' | 'audience' | 'group' | 'accepted' | 'profile' | 'registration' | 'participant';
    readonly scopeType: string | null;
    readonly scopeId: string | null;
    readonly resourceType: string | null;
    readonly resourceId: string | null;
    readonly policyId: number | null;
    readonly groupId: string | null;
    readonly profileId: string | null;
    readonly memberGroupId: string | null;
    readonly audience: string | null;
    readonly capability: Buffer | null;
    readonly responsibility: Buffer | null;
    readonly ownerProfileId: string | null;
    readonly eventId: string | null;
    readonly physicalCandidateId: string | null;
}

/** ORM raw UNION metadata may expose a physical INT header as canonical decimal text. */
export interface PermissionCompiledSourceTransportRow extends Omit<PermissionCompiledSourceRow, 'policyId'> {
    readonly policyId: number | string | null;
}

/** Data-free ORM statement shape. Every authority-bearing request value is supplied through a fresh input slot. */
export interface PermissionCompiledReadTemplate {
    readonly sql: string;
    readonly constants: Readonly<Record<string, string | number | boolean | null>>;
    readonly bindings: readonly {
        readonly parameter: string;
        readonly input: 'resourceId' | 'profileId' | 'canonicalProfileId' | 'maxCompiledBytes';
    }[];
}

/** Complete ordinary result only. Detailed/protected winners have their separate fresh contract. */
export interface PreparedPermissionMask {
    readonly resource: PermissionResourceReference;
    readonly recipient: PermissionRecipient;
    readonly layout: string;
    readonly allowed: readonly number[];
    readonly explicitDeny: readonly number[];
    readonly protectedOwner: boolean;
}

/** Captured requested bits only; it contains no source data or permission result. */
export interface PermissionSelectionMask {
    readonly resourceType: PermissionResourceReference['resourceType'];
    readonly words: readonly number[];
}

export type PermissionPreparedResult = {readonly status: 'complete'; readonly policy: PreparedPermissionMask}
    | {readonly status: 'failed'; readonly reason: 'unavailable' | 'incomplete'};

export type PermissionCheckResult = {readonly status: 'complete'; readonly allowed: boolean}
    | {readonly status: 'failed'; readonly reason: 'unavailable' | 'incomplete'};

/** The full mask is independent of the requested subset; privileged local-policy inspection is a fresh API. */
export type PermissionPreparedRequest = Omit<PermissionEvaluationRequest, 'pairs' | 'localPolicy'>;

/** An operation's immutable required mask is captured once; each invocation supplies only current actor/resource scope. */
export type PermissionPreparedCheck = (request: PermissionPreparedRequest) => Promise<PermissionCheckResult>;

/** Persisted JSON tuples carry their own symbolic identities; the bit ledger is not canonical authority. */
export type StoredCanonicalPermissionCell = readonly [
    capability: string,
    responsibility: string,
    value: PermissionExplicitValue
];

export interface StoredCanonicalPolicyDocument {
    readonly version: 1;
    readonly cells: readonly StoredCanonicalPermissionCell[];
}

/** Minimal physical compiled projection shared by raw SQL reads and hydrated embedded policy columns. */
export interface StoredCompiledPermissionFrame {
    readonly layout: string | null;
    readonly allow: Buffer | null;
    readonly deny: Buffer | null;
}

/** Permission Discovery contracts. */

/** Authorized identity relations are composed before feature search, grouping, totals or pagination. */
export interface PermissionOverviewRelations {
    readonly read: Readonly<Record<EntityType, SelectQueryBuilder<ObjectLiteral>>>;
    readonly description: Readonly<Record<EntityType, SelectQueryBuilder<ObjectLiteral>>>;
}

/** Captured navigation is independent of permission identity and never supplies an authorization result. */
export interface PermissionDiscoveryRequest {
    readonly session: SessionLike;
    readonly queries: readonly OverviewQuery[];
}

/** Raw lifecycle/parent sources stay inside the snapshot; omitted protected fields are not false empty values. */
export type PermissionOverviewResult = Omit<OverviewReadResult, 'archiveSnapshot' | 'visibility' | 'contextEvents'>;

/** Late display hydration retains an explicit fact only inside DBAL, never in a browser payload. */
export interface PermissionOverviewDescriptionRow {
    id: string;
    descriptionAllowed: number | string;
}

/** Permission Information contracts. */

/** A denied field is absent; null continues to mean an admitted field has no saved value. */
export interface PermissionDescriptionProjection {
    readonly description?: string | null;
}

/** Safe inputs for selectors, root displays and later guarded editor/copy prefills; no edit baseline is implied. */
export interface PermissionRootMetadata extends PermissionDescriptionProjection {
    readonly resource: PermissionResourceReference;
    readonly title: string;
}

/** The source owner supplies only its intended public row value, never a raw entity. */
export interface PermissionParticipantSource<Row> {
    readonly profileId: string;
    readonly value: Row;
}

/** The admitted roster exposes visible rows and a distinct hidden-Profile count without hidden identities. */
export interface PermissionParticipantProjection<Row> {
    readonly rows: readonly Row[];
    readonly hiddenCount: number;
}

export interface PermissionLocalParticipant {
    readonly profileId: string;
    readonly name: string;
    readonly role: 'assignee' | 'driver' | 'passenger';
}

/** Contents remain separate from legacy action flags, edit tokens and private Event identity. */
export interface PermissionListItemContent {
    readonly id: string;
    readonly title: string;
    readonly description: string | null;
    readonly position: number;
    readonly maxAssignees: number | null;
    readonly assignedCount: number;
    readonly selfAssigned: boolean;
    readonly requiredByAll?: boolean;

    /** Packing Everyone rows have no participant-roster context, so this output is omitted there. */
    readonly participants?: PermissionParticipantProjection<PermissionLocalParticipant>;
}

export interface PermissionListContent extends PermissionDescriptionProjection {
    readonly resource: PermissionResourceReference & {readonly resourceType: ListType};
    readonly title: string;
    readonly items: readonly PermissionListItemContent[];
    readonly counters: {
        readonly open: number;
        readonly empty: number;

        /** This global directory total has no general hidden-count exception. */
        readonly participants?: number;
    };
}

export interface PermissionActivityTextField {
    readonly id: string;
    readonly title: string;
    readonly text: string;
}

/** No field identity, title, value or count exists in a denied shared-text output. */
export interface PermissionActivityTextProjection {
    readonly textFields?: readonly PermissionActivityTextField[];
}

/** Internal source facts, resolved on an already admitted viewer's held snapshot. Never a browser DTO. */
export interface PermissionEventInformationSource {
    readonly event: Event;
    readonly recipient: PermissionRecipient;
    readonly registrations: readonly EventRegistration[];
    readonly access: {
        readonly participants: boolean;
        readonly attendance: boolean;
        readonly contacts: boolean;
        readonly dietary: boolean;
        readonly description: boolean;
    };
}

export interface PermissionEventAttendance {
    readonly arrivalDate: string | null;
    readonly departureDate: string | null;
}

/** Authored values only: no dietary entity IDs, registration relations or tracking metadata. */
export interface PermissionEventDietaryChoice {
    readonly choice: DIETARY;
    readonly additionalInfo: string | null;
}

export interface PermissionEventParticipant {
    readonly registrationId: number;
    readonly profileId: string;
    readonly name: string;
    readonly attendance?: PermissionEventAttendance;
    readonly email?: string | null;
    readonly dietaryChoices?: readonly PermissionEventDietaryChoice[];
}

export interface PermissionEventInformation extends PermissionDescriptionProjection {
    readonly resource: PermissionResourceReference;
    readonly title: string;
    readonly participants: PermissionParticipantProjection<PermissionEventParticipant>;
    readonly dateTotals?: Readonly<Record<string, number>>;
    readonly dietary?: {
        readonly totals: Readonly<Record<string, number>>;
        readonly allergies: readonly string[];
        readonly comments: readonly string[];
    };
}

export interface PermissionActivityParticipant {
    readonly profileId: string;
    readonly name: string;
    readonly roles: readonly string[];
    readonly attendance?: PermissionEventAttendance;
}

/** Workload disclosure includes calculated results without the complete requirement and override inputs. */
export type PermissionActivityWorkload = Pick<ActivityParticipantSummary,
    'assignedShifts' | 'requiredShifts' | 'remainingShifts' | 'source' | 'assignmentMode'>;

export interface PermissionActivityWorkloadParticipant extends PermissionActivityParticipant {
    readonly workload: PermissionActivityWorkload;

    /** This derived Event attendance output shares its source information gate. */
    readonly attendanceDays?: number;
}

export interface PermissionActivitySlotContent {
    readonly id: string;
    readonly title: string;
    readonly description: string | null;
    readonly day: string;
    readonly startTime: string | null;
    readonly endTime: string | null;
    readonly maxAssignees: number | null;
    readonly assignedCount: number;
    readonly participants: PermissionParticipantProjection<PermissionActivityParticipant>;
}

export interface PermissionActivityContent extends PermissionDescriptionProjection, PermissionActivityTextProjection {
    readonly resource: PermissionResourceReference;
    readonly title: string;
    readonly startDate: string;
    readonly endDate: string;
    readonly slots: readonly PermissionActivitySlotContent[];

    /** Local participants plus independently qualified Event candidates; slot ownership grants no peer workload. */
    readonly participants: PermissionParticipantProjection<PermissionActivityWorkloadParticipant>;
    readonly requirementProgress?: PermissionActivityWorkload;
}

export interface PermissionEventAttachmentCard extends PermissionDescriptionProjection {
    readonly resource: PermissionResourceReference;
    readonly title: string;
}

/** Retained own-invoice output, independent of general Event entry and organizer finance authority. */
export interface PermissionOwnInvoiceContent {
    readonly id: number;
    readonly amount: string;
    readonly description: string | null;
    readonly correctedAmount: string | null;
    readonly correctedDescription: string | null;
    readonly status: string;
    readonly rejectionReason: string | null;
    readonly recordedByName: string | null;
    readonly participant: {
        readonly registrationId: number;
        readonly name: string;
        readonly email?: string | null;
    };
}

/** Internal verified finance-owned source graph; never returned as a browser or document payload. */
export interface PermissionOwnInvoiceSource {
    readonly event: Event;
    readonly invoice: EventInvoice;
    readonly registration: EventRegistration;
}

/** Actual saved own registration facts are independently retained; no other registration enters page facts. */
export interface PermissionEventOwnRegistration {
    readonly registrationId: number;
    readonly arrivalDate: string;
    readonly departureDate: string;
    readonly dietaryChoices: readonly PermissionEventDietaryChoice[];
}

/** Ordinary Event facts use complete capacity inputs, without exposing a denied whole-directory total. */
export interface PermissionEventContent extends PermissionRootMetadata, EventOrdinaryFacts {
    readonly isFull: boolean;
    readonly registrationCount?: number;
    readonly registration: PermissionEventOwnRegistration | null;
}

/** The same source Event supplies ordinary export metadata and separately protected participant information. */
export interface PermissionEventParticipantExport extends PermissionEventInformation, EventOrdinaryFacts {}

export interface PermissionSurveyCombination {
    readonly id: number;
    readonly weekday: WeekDay;
    readonly nthWeek: WeekInMonth;
}

/** Structural ordinary Read supplies no ballot/respondent authority or fabricated empty results. */
export interface PermissionSurveyContent extends PermissionRootMetadata {
    readonly combinations: readonly PermissionSurveyCombination[];
}

/** Permission Inspection contracts. */

/** The caller supplies a viewer with currently admitted Profile control; these structural scalars do not authenticate.
 * The viewer remains separate from the locally selected policy subject. */
export interface PermissionInspectionRequest {
    readonly resource: PermissionResourceReference;
    readonly recipient: PermissionRecipient;
}

/** Only exact admitted Profile identities and display names belong in Access projections. */
export type PermissionInspectionIdentity = Pick<Profile, 'id' | 'name'>;

export interface PermissionInspectedPolicy {
    readonly target: PermissionPolicyTarget;
    readonly decisions: readonly PermissionStoredDecision[];
}

/** Empty, Deny-only and guest headers retain their stable Profile selection identity. */
export interface PermissionInspectedPersonalPolicy extends PermissionInspectedPolicy {
    readonly target: Extract<PermissionPolicyTarget, {readonly kind: 'personal'}>;
    readonly name: string;
}

/** Policy inspection permits the exact member total; the roster requires current Use and delegation for all decisions. */
export interface PermissionInspectedGroup {
    readonly id: string;
    readonly name: string;
    readonly decisions: readonly PermissionStoredDecision[];
    readonly memberCount: number;
}

/** This projection deliberately contains no link tokens, raw source references or direct member identities. */
export interface PermissionAccessInspection {
    readonly resource: PermissionResourceReference;
    readonly audiences: readonly PermissionInspectedPolicy[];
    readonly personal: readonly PermissionInspectedPersonalPolicy[];
    readonly groups: readonly PermissionInspectedGroup[];
    readonly acceptedPairs: readonly PermissionPair[];
    readonly effective: readonly PermissionExplanation[];
}

/** The selected personal header's actual current account branch determines its effective results. */
export interface PermissionRecipientInspection extends PermissionInspectionIdentity {
    readonly effective: readonly PermissionExplanation[];
}

export interface PermissionGroupMembersInspection {
    readonly groupId: string;
    readonly members: readonly PermissionInspectionIdentity[];
}

/** Permission Query contracts. */

export interface PermissionQueryIntegrity {
    readonly missingEvent: boolean;
    readonly invalidIdentity: boolean;
    readonly invalidCompiled: boolean;
}

/** Encoding facts supplied by the permission feature; SQL only inspects stored numeric fields. */
export interface PermissionQueryFrame {
    readonly layout: string;
    readonly supported: readonly number[];
    readonly recognized: readonly number[];
    readonly acceptedPairs: readonly PermissionStoredPair[];
}

/** Exact finite relational labels supplied by the feature; malformed stored spellings remain failures. */
export interface PermissionQueryVocabulary {
    readonly audiences: readonly string[];
}

/** One nonempty requested word, with finite acceptance cells and feature-owned qualification masks. */
export interface PermissionQueryWord {
    readonly index: number;
    readonly required: number;
    readonly eventApplicable: number;
    readonly mandatory: number;
    readonly pairs: readonly (PermissionPair & {readonly mask: number})[];
}

/** Private mutable construction state, published as PermissionQueryWord after collecting its requested pairs. */
export interface PermissionQueryWordDraft {
    index: number;
    required: number;
    eventApplicable: number;
    mandatory: number;
    pairs: (PermissionPair & {readonly mask: number})[];
}

/** Candidate construction precedes authorization; execution, projection and pagination are unavailable here. */
export interface PermissionQueryScopeBuilder {
    readonly alias: string;
    where(condition: string | ObjectLiteral | ObjectLiteral[], parameters?: ObjectLiteral): this;
    andWhere(condition: string | ObjectLiteral | ObjectLiteral[], parameters?: ObjectLiteral): this;
    orWhere(condition: string | ObjectLiteral | ObjectLiteral[], parameters?: ObjectLiteral): this;
    innerJoin(relation: string, alias: string, condition?: string, parameters?: ObjectLiteral): this;
    leftJoin(relation: string, alias: string, condition?: string, parameters?: ObjectLiteral): this;
    setParameter(key: string, value: unknown): this;
    setParameters(parameters: ObjectLiteral): this;
}

/** An explicit empty constraint selects the whole root kind; later result filters cannot widen this scope. */
export type PermissionQueryScope = (query: PermissionQueryScopeBuilder) => void;

export type PermissionQueryEventFacts<T> = PermissionEventResolutionFacts<T>;

export type PermissionQueryLocalFacts<T> = PermissionLocalResolutionFacts<T>;

export type PermissionQueryInputs<T> = PermissionResolutionInputs<T>;

export type PermissionQueryEffectiveFacts<T> = PermissionEffectiveResolutionFacts<T>;

/** Logical permission facts have no SQL aliases, column names or presence encoding. */
export interface PermissionQuerySemantics {
    readonly sources: readonly PermissionSourceSelector[];
    readonly words: readonly PermissionQueryWord[];
    event<T, Winner>(facts: PermissionQueryEventFacts<T>, algebra: PermissionDecisionAlgebra<T>,
        chooseWinner: PermissionWinnerChoice<T, Winner>, empty: Winner): {allow: T; winner: Winner};
    inputs<T>(facts: PermissionQueryLocalFacts<T>, algebra: PermissionDecisionAlgebra<T>): PermissionQueryInputs<T>;
    effective<T>(facts: PermissionQueryEffectiveFacts<T>, algebra: PermissionDecisionAlgebra<T>): T;
}

/** The feature supplies each selected pair's semantics; DBAL owns word-based relational projection and composition. */
export type PermissionQuerySemanticsFactory = (selection: PermissionQuerySelection) => PermissionQuerySemantics;

/** A failed source read cannot be presented as an empty authorized selection. */
export type PermissionQueryResult<T> = {readonly status: 'complete'; readonly value: T}
    | {readonly status: 'failed'; readonly reason: PermissionReadFailureReason};

export type PermissionQueryIntegrityRow = {invalidIdentity: string | number; invalidCompiled: string | number};

export type PermissionQueryAction<T> = (query: SelectQueryBuilder<ObjectLiteral>, manager: EntityManager) => Promise<T>;

export type PermissionQuerySourceOrigin = 'l' | 'e';

export type PermissionQuerySourceState = 'complete' | PermissionReadFailureReason;

/** Permission Read contracts. */

/** Source-read requests receive admitted application identity, never a caller-selected permission branch. */
export interface PermissionResourceReadRequest {
    readonly resource: PermissionResourceReference;
    readonly session: SessionLike;
}

/** Callback-local boolean authority; no upstream settings, membership or winning-source identity is disclosed. */
export interface PermissionReadContext {
    readonly resource: PermissionResourceReference;
    readonly recipient: PermissionRecipient;
    readonly allowedPairs: readonly PermissionPair[];
}

/** The actual source owner reads and projects on this one snapshot only after ordinary Read admission. */
export type PermissionResourceReadAction<Result> = (manager: EntityManager, context: PermissionReadContext) => Promise<Result>;

/** Synchronously captured scalar identity; it supplies no authority until current source control is checked. */
export interface CapturedPermissionReader {
    readonly session: SessionLike;
    readonly recipient: PermissionRecipient;
}

export interface CapturedPermissionResourceRead extends CapturedPermissionReader {
    readonly resource: PermissionResourceReference;
}

/** Discovery admits actual identity without requiring any one resource to be readable in advance. */
export type PermissionActorReadAction<Result> = (manager: EntityManager, recipient: PermissionRecipient) => Promise<Result>;

/** Permission Resolution contracts. */

export type PermissionEvaluationScope = {
    seen: Set<string>;
    active: boolean;
    slot: number;
};

export type PermissionEvaluationBudget = {
    remaining: number;
    selected: Set<string>;
};

export type PermissionFactsIndexer<Index> = (facts: PermissionSourceFacts) => Index;

/** One synchronous batch entry; compiled source indexes live only for this invocation. */
export interface PermissionFactsEvaluationInput {
    readonly request: PermissionEvaluationRequest;
    readonly load: PermissionSourceLoad;
}

/** The same finite precedence calculation runs over booleans and bound SQL predicates. */
export interface PermissionDecisionInput<T> {
    readonly allow: T;
    readonly deny: T;
}

export interface PermissionDecisionAlgebra<T> {
    readonly falseValue: T;
    and(left: T, right: T): T;
    or(left: T, right: T): T;
    not(value: T): T;
}

/** Logical source facts shared by boolean/word evaluation and bound SQL, without database aliases. */
export interface PermissionEventResolutionFacts<T> {
    readonly decisions: readonly PermissionDecisionInput<T>[];
    readonly owner: T;
    readonly participant: T;
    readonly applicable: T;
}

export interface PermissionLocalResolutionFacts<T> {
    readonly decisions: readonly PermissionDecisionInput<T>[];
    readonly participant: T;
    readonly accepted: T;
    readonly eventAllowed: T;
    readonly eventParticipant: T;
    readonly mandatoryPairs: T;
    eventWinner(position: number): T;
}

export interface PermissionResolutionInputs<T> {
    readonly decisions: readonly PermissionDecisionInput<T>[];
    readonly mandatory: T;
}

export interface PermissionEffectiveResolutionFacts<T> extends PermissionResolutionInputs<T> {
    readonly complete: T;
    readonly owner: T;
}

export interface PermissionResolutionSlot {
    readonly position: PermissionSourcePosition;
    readonly origin: 'local' | 'event';
}

/** Feature-selected source scope; DBAL binds this exact subject without inventing audience eligibility. */
export interface PermissionSourceSelector {
    readonly position: PermissionSourcePosition;
    readonly target: {readonly kind: 'audience'; readonly audience: PermissionAudience}
        | {readonly kind: 'personal' | 'group'};
    readonly qualification: 'always' | 'participant' | 'never';
}

/** Disclosure is separately admitted by the caller; local AD inspection grants no upstream roster access. */
export type PermissionSourceDisclosure = (source: PermissionSourceReference) => boolean;

export type PermissionEventResolution<Winner, T> = {allow: T; winner: Winner};

export type PermissionWinnerChoice<T, Winner> = (condition: T, position: number, otherwise: Winner) => Winner;

export type PermissionPairVisitor = (capability: PermissionPair['capability'], responsibility: PermissionPair['responsibility']) => void;

/** Permission Source contracts. */

/** Logical evaluation does not invent or expose numeric SQL header IDs. */
export interface PermissionFactsInput {
    readonly resource: PermissionResourceReference;
    readonly exists: boolean;
    readonly ownerProfileId: string | null;
    readonly eventId: string | null;
    readonly personal: {readonly target: PermissionHeaderTarget; readonly decisions: readonly PermissionStoredDecision[]} | null;
    readonly audiences: readonly {readonly target: PermissionHeaderTarget; readonly decisions: readonly PermissionStoredDecision[]}[];
    readonly groups: readonly {readonly id: string; readonly decisions: readonly PermissionStoredDecision[]}[];
    readonly acceptedPairs: readonly PermissionPair[];
}

export type PermissionReadAdmissionSuccess = () => void;

export type PermissionReadAdmissionFailure = (error: Error) => void;

export type CapturedPermissionRead<T, Input> = (manager: EntityManager, input: Input) => Promise<T>;

export type PermissionReadCapture<Input> = () => Input;

/** Formation reserves logical waiting members before the evaluator retains their batch entries. */
export interface PermissionReadBatchAdmission {

    /** Reserve one additional member against the same earliest deadline; never opens a connection. */
    include(): void;

    /** Close the batch, enter the shared FIFO admission and finish one held snapshot before returning. */
    run<T>(action: DatabaseManagerAction<T>): Promise<T>;
}

/** Permission Storage contracts. */

/** Actual locked facts for one command, never authority or a caller-constructible lock marker. */
export interface PermissionWriteContext extends LockedArchiveContext {
    readonly profileReferences: readonly ProfileReferenceFact[];
}

export interface PermissionWriteOptions {
    readonly additionalEventIds?: readonly string[];

    /** Only operations already owning Session admission select this existing first lock stage. */
    readonly session?: {
        readonly id: string;
        readonly validate: (stored: Session | null) => void | Promise<void>;
    };
}

export type PermissionWriteAction<T> = (manager: EntityManager, context: PermissionWriteContext) => Promise<T>;

export type PermissionHeaderTarget = Exclude<PermissionPolicyTarget, {readonly kind: 'group'}>;

/** Numeric headers have separate namespaces; a bare policy ID is never sufficient. */
export interface PermissionPolicyHandle {
    readonly kind: 'personal' | 'audience';
    readonly id: number;
}

export interface PermissionStoredDecision extends PermissionPair {
    readonly value: PermissionExplicitValue;
}

/** Persisted identities may outlive active catalogue fields; the feature validates their historical allocation. */
export interface PermissionStoredPair {
    readonly capability: string;
    readonly responsibility: string;
}

export interface PermissionHistoricalDecision extends PermissionStoredPair {
    readonly value: PermissionExplicitValue;
}

/** Exact inline SQL projection; compiled-only readers deliberately omit the canonical JSON column.
 * Nullable evidence is unavailable. Empty binary values are valid empty decisions. */
export interface PermissionPolicyDataSourceRow extends StoredCompiledPermissionFrame {
    readonly canonical?: unknown;
}

/** Raw companions for a bounded Group query whose ordinary metadata fields remain ORM-hydrated. */
export interface PermissionBoundedGroupRow {
    readonly permissionPolicyId: string;
    readonly permissionPolicyAllow: Buffer | null;
    readonly permissionPolicyDeny: Buffer | null;
}

/** Separate numeric policy namespaces retain each actual parent even when its canonical cell list is empty. */
export interface PermissionPolicySourceRow extends PermissionResourceReference, PermissionPolicyDataSourceRow {
    readonly id: number;
    readonly profileId: string | null;
    readonly audience: PermissionAudience | null;
}

/** Raw persistence facts; the permission feature owns applicability, precedence and disclosure. */
export interface PermissionStoredPolicy extends PermissionPolicyHandle {
    readonly target: PermissionHeaderTarget;
    readonly decisions: readonly PermissionHistoricalDecision[];
}

export interface PermissionStoredGroup {
    readonly id: string;
    readonly name: string;
    readonly memberProfileIds: readonly string[];
    readonly decisions: readonly PermissionHistoricalDecision[];
}

/** Complete local editor facts, excluding links and their separate token-delivery boundary. */
export interface PermissionAccessStorage {
    readonly resource: PermissionResourceReference;
    readonly personal: readonly PermissionStoredPolicy[];
    readonly audiences: readonly PermissionStoredPolicy[];
    readonly groups: readonly PermissionStoredGroup[];
    readonly acceptedPairs: readonly PermissionStoredPair[];
}

export interface PermissionLinkInsert {
    readonly resource: PermissionResourceReference;

    /** Omission uses the existing generator; an explicit value is for internal imports/fixtures. */
    readonly token?: string;
    readonly issuerProfileId: string;
    readonly pairs: readonly PermissionPair[];
    readonly remainingUses?: number | null;
    readonly expiresAt?: Date | null;
}

/** A fixed definition survives creator deletion. This projection never contains its token. */
export interface PermissionStoredLink {
    readonly id: string;
    readonly issuerProfileId: string;
    readonly remainingUses: number | null;
    readonly expiresAt: Date | null;
    readonly revoked: boolean;
    readonly pairs: readonly PermissionStoredPair[];
}

export interface PermissionLinkMetadataPatch {
    readonly remainingUses?: number | null;
    readonly expiresAt?: Date | null;
}

/** The namespace selects the actual FK owner; scalar write mechanics remain shared. */
export type PermissionCellParent = {readonly kind: 'personal' | 'audience'; readonly id: number}
    | {readonly kind: 'group'; readonly id: string};

/** Full-pass worker facts; unknown references remain untouched and are reported without disclosing identities. */
export interface PermissionCleanupResult {
    readonly removedResources: number;
    readonly preservedReferences: number;
}

/** Raw maintenance references may name unsupported resources; the feature decides their disposition. */
export interface PermissionCleanupReference {
    readonly resourceType: string;
    readonly resourceId: string;
}

/** Byte-ordered maintenance cursor, separate from application identity comparison. */
export interface PermissionResourceCursor {
    resourceTypeBytes: string;
    resourceIdBytes: string;
}

/** A locked policy parent retains its physical key and any personal Profile reference. */
export interface PermissionPolicyOwnerRow {
    id: number | string;
    profileId: string | null;
}

export interface PermissionEventReferenceRow {
    eventId: string | null;
}

/** Canonical policy rows grouped in request order without merging subject namespaces. */
export interface PermissionStoredPolicyRows {
    personal: PermissionStoredPolicy[][];
    audiences: PermissionStoredPolicy[][];
}

export type PermissionResourceVisitor = (reference: PermissionCleanupReference) => Promise<void>;

/** The admitted domain operation retains its existing deletion DBAL on the cleanup transaction. */
export type PermissionCleanupDeletion<Result = void> = (manager: EntityManager, root: ArchiveTarget) => Promise<Result>;

/** Existing feature admission consumes the held Root before any cleanup or domain mutation. */
export type PermissionCleanupAdmission = (manager: EntityManager, root: ArchiveTarget) => void | Promise<void>;

export type PermissionPolicySubjectKey<Row extends PermissionResourceReference> = (row: Row) => string;

export type PermissionAccessReader = (manager: EntityManager) => Promise<PermissionAccessStorage[]>;

export type PermissionRowSelection<T extends ObjectLiteral & PermissionResourceReference> = (query: SelectQueryBuilder<T>) => void;

export type PermissionLinkReader = (manager: EntityManager) => Promise<PermissionStoredLink[]>;

export type PermissionCompiledSourceKind = PermissionPolicyTarget['kind'] | 'accepted';
