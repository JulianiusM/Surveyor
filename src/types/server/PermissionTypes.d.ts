/**
 * Private server contracts for the live legacy mask engine and the prepared normalized permission subsystem.
 * Registry identities, canonical/compiled policy storage, source facts, shared resolution, cache/read admission,
 * guarded administration and protected output projections remain distinct responsibilities. Runtime owners and DBAL
 * consume these types without exposing ORM relationships, source rosters, proof of actor control or raw policy evidence
 * as browser authority. Common/API shapes are referenced from their canonical owners; structural values alone grant
 * nothing, and these declarations do not activate normalized readers over unconverted storage.
 */

import type {PermissionDefaultsContract, NormalizedPermissionResponsibilityContract, NormalizedPermissionPairContract,
    NormalizedPermissionPolicyTargetContract, NormalizedPermissionResourceContract, NormalizedPermissionEditorPairContract,
    NormalizedPermissionCellContract, NormalizedPermissionPolicyBaselineContract,
    NormalizedPermissionLinkViewContract, NormalizedPermissionLinkPageContract,
    NormalizedPermissionAssociationBaselineContract, NormalizedPermissionAssociationChangeContract,
    NormalizedPermissionReviewItemContract, NormalizedPermissionReviewRoleContract,
    NormalizedPermissionReviewTextContract, NormalizedPermissionReviewDietaryContract,
    NormalizedPermissionReviewDriversOfferContract, NormalizedPermissionReviewDriversPassengerContract,
    NormalizedPermissionReviewActivityContract, NormalizedPermissionReviewRegistrationContract} from '../shared/ApiSchemas';
import type {ListType} from './ListTypes';
import type {ApiCommandPreparation} from '../shared/ApiTypes';
import type {ApiSessionAdmissionEvidence} from './ApiServerTypes';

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

import type {CombEntityType, EntityType, EntityItemType, PartialRecord} from '../shared/UtilityTypes';
import type {DatabaseManagerAction} from './UtilTypes';
import type {Request} from 'express';
import type {PERM} from '../../backend/modules/lib/permissions';
import type {User} from '../../backend/modules/database/entities/user/User';
import type {Guest} from '../../backend/modules/database/entities/user/Guest';
import type {Profile} from '../../backend/modules/database/entities/user/Profile';
import type {EntityAdminAssignment} from '../../backend/modules/database/entities/permissions/EntityAdminAssignment';
import type {EntityPermissions} from '../../backend/modules/database/entities/permissions/EntityPermissions';
import type {EventRegistration} from '../../backend/modules/database/entities/event/EventRegistration';
import type {Event} from '../../backend/modules/database/entities/event/Event';
import type {EntityManager, ObjectLiteral, SelectQueryBuilder} from 'typeorm';
import type {EntityPropertyField} from './EntityTypes';
import type {PERMISSION_IDENTIFIER_LIMITS} from '../../common/lib/permissionIdentifiers';
import type {PERMISSION_CAPABILITIES} from '../../backend/modules/permissions/catalogue/catalogue';
import type {PERMISSION_RESPONSIBILITY_DEFINITIONS, PERMISSION_LOCAL_VALUES, PERMISSION_AUDIENCES} from '../../backend/modules/permissions/catalogue/values';
import type {Settings} from './SettingsTypes';
import type {OverviewQuery, OverviewReadResult, ProfileReferenceFact} from './UserTypes';

import type {EventInvoice} from '../../backend/modules/database/entities/event/EventInvoice';
import type {DIETARY, EventOrdinaryFacts} from './EventTypes';
import type {WeekDay, WeekInMonth} from '../shared/SurveyTypes';
import type {ActivityParticipantSummary} from './ActivityTypes';

import type {ArchiveTarget, LockedArchiveContext} from './ArchiveTypes';
import type {Session} from '../../backend/modules/database/entities/session/Session';
import type {BaseEntity} from '../../backend/modules/database/entities/abstract/resources';

/** Private join projection relating an existing administrator grant identity to its selected Profile. */

export type AdministratorProfileReference = {
    id: string;
    profileId: string;
};

/** Existing mask-based storage remains live until the permission cutover. */
export interface LegacyPermissionTarget {
    entityType: CombEntityType;
    entityId: string;
}

/** One live legacy audience mask scoped to its existing resource identity; the legacy engine alone interprets its bits. */
export interface LegacyPermissionRow extends LegacyPermissionTarget {
    audience: Audience;
    perms: number;
}

/** Optional audience defaults from the sole shared API contract; omission remains distinct from an explicit zero mask. */
export type LegacyPermissionDefaults = Partial<PermissionDefaultsContract>;

/** Caller-owned forbidden-error presentation for shared legacy admission; the adapter must terminate by throwing its transport error. */
export type ErrorAdapter = {

    /** Throw the caller's existing forbidden response; this callback never returns an authority value. */
    forbidden: () => never;
};

/** Resolve an existing entity/item subject from admitted request context, synchronously or asynchronously; loading alone grants no permission. */
export type PermissionSubjectGetter = (req: Request) => Promise<Subject> | Subject;

/** The exact keys of the active legacy bit registry, referenced rather than redeclared by each feature. */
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

/** Read the caller-selected existing request resource without imposing another resource shape or performing admission. */
export type GetResource = (req: Request) => any;

/** Retained callback shape for obtaining caller-owned additional objects; no current runtime consumer is implied by this declaration. */
export type GetAdditional = (req: Request) => any[];

/** Resolve one legacy root descriptor from the request; the permission owner subsequently evaluates its source and actor. */
export type EntityGetter = (req: Request) => Promise<EntityDescriptor> | EntityDescriptor;

/** Resolve the relevant legacy item descriptors without substituting a parent grant for their own permission evidence. */
export type ItemGetter = (req: Request) => Promise<ItemDescriptor[]> | ItemDescriptor[];

/** Resolve one item together with its actual parent descriptor so the existing engine can evaluate deliberate fallbacks. */
export type ItemWithParentGetter = (req: Request) => Promise<ItemSubject> | ItemSubject;

/** Legacy root/item identity facts shared by subject descriptors; optional owner and Event evidence remains distinct from authority. */
type DescriptorBase = {
    entityId: string;
    ownerId?: string | null;
    eventId?: string | null;
}

/** A root-kind descriptor for the live legacy engine, with its actual existing resource identity and optional source facts. */
export type EntityDescriptor = DescriptorBase & {
    entityType: EntityType;
};

/** An item-kind descriptor whose permission evaluation retains the separate containing-root relationship. */
export type ItemDescriptor = DescriptorBase & {
    entityType: EntityItemType;
};

/** One item and its actual parent root, supplied together for the legacy subject-specific fallback rules. */
export type ItemSubject = {
    item: ItemDescriptor;
    parent: EntityDescriptor; // parent is the entity
};

/** The explicit root or item-plus-parent branch evaluated by the live legacy engine; callers cannot infer one from the other. */
export type Subject = { kind: 'entity'; entity: EntityDescriptor } | {
    kind: 'item';
    item: ItemDescriptor;
    parent: EntityDescriptor
};

/** Minimal private account/Guest/Profile relationships consumed by server permission owners; structural IDs are not proof of current Profile control. */
export type SessionLike = {
    auth?: {
        user?: Partial<User> & { id: number } | null,
        guest?: Partial<Guest> & { id: string } | null
    },
    profile?: Partial<Profile> & { id: string } | null
};

/** A legacy bit key, numeric position and display label used by existing settings/creation presentation. */
export type PermMeta = {
    key: string,
    bit: number,
    label: string,
}

/** A named legacy mask shortcut for existing editors; it is neither a stored role nor an independently granted authority. */
export type PermPreset = {
    key: string,
    label: string,
    mask: number,
}

/** A sparse audience-to-mask map; absent audiences and explicit zero decisions retain their different update meanings. */
export type PermData = PartialRecord<Audience, number>

/** The live legacy audience vocabulary, deliberately separate from normalized policy audience identities. */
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

/** Existing legacy save controls for the caller-owned manager, input encoding, field prefix and omitted-audience handling. */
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

/** Evaluated legacy root/item views and lookup helpers for one supplied subject collection; it retains no normalized policy authority. */
export type PermBundle = {
    entity: PermView,
    items: Map<string, PermView>,

    /** Read the captured item view, retaining the engine's zero-subject fallback for an unknown item ID. */
    item: (id: string) => PermView,

    /** Check only the captured item's own bit; parent fallback is a separate explicitly selected operation. */
    itemHas: (id: string, key: keyof typeof PERM) => boolean,

    /** Check that item bit or the caller-selected parent keys without loading another subject. */
    itemAllow: (
        id: string,
        key: keyof typeof PERM,
        parentKey?: keyof typeof PERM | (keyof typeof PERM)[]
    ) => boolean,

    /** Serialize the existing root/item views as presentation JSON; serialization neither refreshes nor persists rights. */
    toJSON?: () => string,
}

/** Shared legacy definitions, defaults and preset presentation supplied to existing settings and creation consumers. */
export type PermMetaBundle = {
    permMeta: PermMeta[],
    defaultPerms: PermData,
    presets: PermPreset[],
}

/** Evaluated grants shared by feature controllers and permission bundles. */
export type PermView = {
    mask: number;
    parentMask: number;

    /** Check the supplied key on the subject mask only, retaining independent parent evidence. */
    has: (k: keyof typeof PERM) => boolean;              // self only

    /** Check the subject bit or the supplied parent alternatives; omission retains the same-key parent fallback. */
    allow: (k: keyof typeof PERM, parentKey?: keyof typeof PERM | (keyof typeof PERM)[]) => boolean; // self OR parent

    /** Require every supplied key on the subject itself; this never adds parent fallback. */
    all: (...keys: (keyof typeof PERM)[]) => boolean;    // all on self

    /** Require at least one supplied key on the subject itself, without another resource read. */
    any: (...keys: (keyof typeof PERM)[]) => boolean;    // any on self
    bits: Record<string, boolean>;                       // quick flags
};

/** Read current administrator intent inside the existing review sequence; returning void retains the original submitted command. */
export type EntityAdministratorGrantReviewer = () => Promise<EntityAdministratorCommand | void>;

/** One authored property-to-legacy-bit association shared by renderer projection and actual edit admission. */
export type EntityPropertyPermissionEntry = [EntityPropertyField, PermType];

/** The existing choice of Profile lookup before or after grant review; transports retain their deliberately different error precedence. */
export type EntityAdministratorReviewOrder = 'profile-first' | 'review-first';

/** Static normalized identities and semantic source/evaluation contracts; validity, operation availability and authority remain separate. */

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

/** One permanent historical allocation with explicit retirement state; retired positions are recognized without remaining currently grantable. */
export interface PermissionCatalogueAllocation extends PermissionCataloguePair<string, string> {
    readonly retired: boolean;
}

/** An authored permanent pair position, optionally marked retired; it is not a policy decision or runtime actor fact. */
export type PermissionPairLedgerValue = number | {
    readonly id: number;
    readonly retired: true;
};

/** Each capability explicitly declares supported roles; an additional role does not create other pairs. */
export type PermissionPairLedger<Capability extends string, Responsibility extends string> = Readonly<Record<Capability, Readonly<Partial<Record<Responsibility, PermissionPairLedgerValue>>>>>;

/** Complete static host/capability/responsibility declarations and retained pair allocation, optionally checked against an earlier additive baseline. */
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

    /** Look up one exact active tuple; unknown or retired current pairs return undefined rather than a derived position. */
    pair(capability: string, responsibility: string): PermissionCataloguePair<Capability, Responsibility> | undefined;

    /** Look up a retained historical tuple allocation, including retired positions, without treating recognition as current applicability. */
    allocation(capability: string, responsibility: string): PermissionCatalogueAllocation | undefined;

    /** Return the active pairs applicable to the admitted host, retaining the catalogue's single permanent identities. */
    pairsFor(host: Host): readonly PermissionCataloguePair<Capability, Responsibility>[];

    /** Return the active capability identities valid on the host, independently of any implemented operation or actor grant. */
    capabilitiesFor(host: Host): readonly Capability[];

    /** Validate retained symbolic tuples for one host, preserving recognized retired evidence and rejecting invalid/duplicate inputs. */
    storedPairs(host: Host, pairs: readonly PermissionStoredPair[]): readonly PermissionCataloguePair<Capability, Responsibility>[];

    /** Return the authored management responsibility for this admitted responsibility without inferring a hierarchy. */
    management(responsibility: Responsibility): Responsibility;
}

/** Symbolic storage identity bounds are independent of catalogue cardinality and role meanings. */
export type PermissionIdentifierKind = keyof typeof PERMISSION_IDENTIFIER_LIMITS;

/** Shared policy identity follows the application's root identity, independently of host adoption.
 * Future root kinds extend EntityType once; items never become independent policy owners. */
export type PermissionResourceType = EntityType;

/** The exact authored capability keys from the single normalized registry; valid identity does not imply a host operation exists. */
export type PermissionCapabilityId = keyof typeof PERMISSION_CAPABILITIES;

/** The authored responsibility vocabulary from the shared registry, without an inferred ordering or hierarchy. */
export type PermissionResponsibility = NormalizedPermissionResponsibilityContract;

/** The explicitly declared management responsibility associated with each responsibility; no grant is implied by this projection. */
export type PermissionManagementResponsibility = typeof PERMISSION_RESPONSIBILITY_DEFINITIONS[PermissionResponsibility]['management'];

/** The three editor values from the sole authored vocabulary; persistence represents Inherit by decision absence. */
export type PermissionLocalValue = typeof PERMISSION_LOCAL_VALUES[number];

/** The retained Allow/Deny subset that may be written as an explicit canonical policy cell. */
export type PermissionExplicitValue = Exclude<PermissionLocalValue, 'inherit'>;

/** A completed effective result is Allow or unavailable; unavailable is never an instruction to persist Deny. */
export type PermissionEffectiveValue = 'allow' | 'unavailable';

/** The normalized fixed audiences authored once in the shared permission values owner. */
export type PermissionAudience = typeof PERMISSION_AUDIENCES[number];

/** The admitted use-case context carried into evaluation/projection; it does not authenticate an actor or add authority. */
export type PermissionContext = 'ordinary' | 'access' | 'connection' | 'retainedOwn' | 'sourceInspection' | 'initialClaim';

/** Resource admission bootstraps Read; all information prerequisites follow the catalogue's authored kind. */
export type PermissionReadCapabilityId = 'resource.read' | {
    [Capability in PermissionCapabilityId]: typeof PERMISSION_CAPABILITIES[Capability]['kind'] extends 'information'
        ? Capability : never;
}[PermissionCapabilityId];

/** Finite feature-owned protected-output families, separate from general resource entry and action grants. */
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

    /** Identity used by the command itself, independent of who can hold its permission. */
    readonly requiredActor?: 'profile' | 'fullAccount';

    /** Constrains a concrete operation alternative, not root effective Use or permission-administration authority.
     * Holding an own-item capability does not require owning an item; using it on an item does.
     * It never synthesizes Use of an independently configured ordinary action. */
    readonly requiredRelationship?: 'itemOwner' | 'offerOwner' | 'slotOwner';
}

/** A granted operation can still lack the identity or saved relationship it acts on. */
export type PermissionOperationBlock = NonNullable<PermissionOperationDefinition['requiredActor']> | 'relationship';

/** Common identities are policy-valid on every application root; specialized identities stay at their owner.
 * A missing host operation does not invalidate a shared setting or create a new business operation. */
export interface PermissionCapabilityDefinition {
    readonly owner: 'common' | PermissionResourceType;
    readonly kind: 'admission' | 'action' | 'information';
    readonly operations: readonly PermissionOperationDefinition[];
}

/** Optional feature-specific message keys for either part of a declared capability's presentation. */
export type PermissionCapabilityWordingOverrides = {
    readonly [Host in PermissionResourceType]?: Partial<Record<PermissionCapabilityId,
        Partial<Pick<NormalizedPermissionEditorPairContract, 'label' | 'help'>>>>;
};

/** Authoring preserves literal prerequisites before the catalogue-derived public Read identity is available.
 * The existing public catalogue accessor checks every completed definition against that finite identity. */
export type PermissionAuthoredReadRequirement<Read extends string> =
    Omit<PermissionReadRequirement, 'capabilities'> & {readonly capabilities: readonly Read[]};

/** A registry-authoring projection retaining literal Read prerequisites before completed capability identities are available. */
export type PermissionAuthoredOperationDefinition<Read extends string> =
    Omit<PermissionOperationDefinition, 'requiredReads'> & {
        readonly requiredReads: readonly PermissionAuthoredReadRequirement<Read>[];
    };

/** The same canonical capability definition narrowed by authored kind and literal Read vocabulary, without another operation schema. */
export type PermissionAuthoredCapabilityDefinition<Kind extends PermissionCapabilityDefinition['kind'], Read extends string> =
    Omit<PermissionCapabilityDefinition, 'kind' | 'operations'> & {
        readonly kind: Kind;
        readonly operations: readonly PermissionAuthoredOperationDefinition<Read>[];
    };

/** One exact current capability/responsibility tuple; applicability and actual effective permission require separate validation. */
export interface PermissionPair extends Omit<NormalizedPermissionPairContract, 'capability'> {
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

/** The selected local fixed audience, named Profile or Group namespace; target selection supplies no membership or edit authority. */
export type PermissionPolicyTarget = NormalizedPermissionPolicyTargetContract;

/** Application root kind and logical ID used by shared permission owners; private row IDs and item identities are not interchangeable. */
export type PermissionResourceReference = NormalizedPermissionResourceContract;

/** Actor and viewed recipient remain explicit and distinct from a mutable HTTP Session.
 * The caller supplies current validated Profile control; this structural value is not proof of identity.
 * No Profile activates only Everyone; a controlled Profile additionally activates its actual account branch. */
export type PermissionRecipient = {readonly accountKind: 'anonymous'; readonly profileId: null}
    | {readonly accountKind: 'guest' | 'fullAccount'; readonly profileId: string};

/** The finite specificity positions shared by all representations of the resolver, independent of responsibility management links. */
export type PermissionSourcePosition = 'everyone' | 'profile' | 'accountBranch' | 'participant' | 'group' | 'personal';

/** Raw source identity is internal evidence; it is not permission to disclose membership or upstream rules. */
export interface PermissionSourceReference {
    readonly origin: 'local' | 'event';
    readonly resource: PermissionResourceReference;
    readonly position: PermissionSourcePosition;
    readonly policy: PermissionPolicyTarget | {readonly kind: 'owner'};
    readonly inheritance: 'none' | 'optional' | 'mandatoryConnection';
}

/** One explicit semantic cell with internal source provenance, retained for evaluation and separately admitted explanation. */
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

/** One nonrecursive actual Event source plus optional matching-pair selections; the source owner proves the relationship and participation. */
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

/** An explicit resource, admitted recipient, use-case context and finite tuple selection for detailed evaluation or local-policy inspection. */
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

/** Complete per-pair results or explicit source failure; successful empty selection must not hide unavailable evidence. */
export type PermissionEvaluationResult = {readonly status: 'complete'; readonly results: readonly PermissionPairResult[]}
    | {readonly status: 'failed'; readonly reason: PermissionReadFailureReason};

/** One admitted recipient and ordered detailed requests; each resource retains its own context, selected pairs and local-inspection scope. */
export interface PermissionBatchEvaluationRequest {
    readonly recipient: PermissionRecipient;
    readonly requests: readonly Omit<PermissionEvaluationRequest, 'recipient'>[];
}

/** One resource's detailed pair results, retained in the batch request order without combining resource authority. */
export interface PermissionBatchEvaluationEntry {
    readonly resource: PermissionResourceReference;
    readonly results: readonly PermissionPairResult[];
}

/** A failed source load is never returned as a successful empty batch selection. */
export type PermissionBatchEvaluationResult = {readonly status: 'complete'; readonly entries: readonly PermissionBatchEvaluationEntry[]}
    | {readonly status: 'failed'; readonly resource: PermissionResourceReference; readonly reason: PermissionReadFailureReason};

/** Relational selection requires all requested pairs before matching, counts and pagination. */
export interface PermissionQuerySelection {
    readonly match?: 'all' | 'any';
    readonly resourceType: PermissionResourceType;
    readonly recipient: PermissionRecipient;
    readonly context: PermissionContext;
    readonly requiredPairs: readonly PermissionPair[];
}

/** Current edit qualification and its declared management prerequisite for one pair; a reason is diagnostic rather than authority. */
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

/** The previous and proposed local editor values for one tuple, kept separate from current effective grants. */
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

/** Controlled incomplete-evidence or unavailable-source results, neither of which may be treated as ordinary source absence. */
export type PermissionReadFailureReason = 'incomplete' | 'unavailable';

/** Sparse local editor and finite starter transformations; proposed input never grants its own submission authority. */

/** One explicit local editor value; Inherit becomes decision absence only at persistence. */
export type PermissionCell = Omit<NormalizedPermissionCellContract, 'capability'> & PermissionPair;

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

/** Explicit Event permission-only starter selection for the Event-owned setup draft. */
export type PermissionEventPolicyStarter = 'registration' | 'casual';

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

/** The already supported list/plan hosts for manual starter transformations, reusing their finite host contract. */
export type PermissionPresetResourceType = PermissionListPlanResourceType;

/** A finite manually selected task recipe listing capabilities; it does not register a stored role or future automatic grant. */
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

/** Callback-local held actor/root authority; ordinary commands receive no unrelated canonical Access corpus. */
export interface PermissionAuthorityContext {
    readonly resource: PermissionResourceReference;
    readonly session: SessionLike;
    readonly recipient: PermissionRecipient;
    readonly write: PermissionWriteContext;
    readonly authority: readonly PermissionPairResult[];
}

/** Consume current actor/root authority on its existing coordinated manager; this supplies no private Access projection. */
export type PermissionAuthorityAction<Result> = (manager: EntityManager, context: PermissionAuthorityContext) => Promise<Result>;

/** Genuine Access inspection/Save additionally consumes the validated complete canonical corpus on that same manager. */
export interface PermissionAdministrationContext extends PermissionAuthorityContext {
    readonly access: PermissionAccessStorage;
}

/** Standalone relationship/selection operations need actual accepted-pair evidence, without unrelated policies or Group rosters. */
export interface PermissionAssociationContext extends PermissionAuthorityContext {
    readonly access: Pick<PermissionAccessStorage, 'acceptedPairs'>;
}

/** Keep selected acceptance evidence and source decisions inside their original coordinated callback lifetime. */
export type PermissionAssociationAction<Result> = (manager: EntityManager, context: PermissionAssociationContext) => Promise<Result>;

/** Run feature-owned administration on the supplied locked manager and current callback-local authority; rejection aborts that operation. */
export type PermissionAdministrationAction<Result> = (manager: EntityManager, context: PermissionAdministrationContext) => Promise<Result>;

/** Consume current Access evidence on an admitted read snapshot without write locks or mutation bindings. */
export type PermissionAccessReadContext = Omit<PermissionAdministrationContext, 'write'>;
export type PermissionAccessReadAction<Result> = (manager: EntityManager, context: PermissionAccessReadContext) => Promise<Result>;

/** A submitted local policy patch with current-value comparison evidence and optional explicit personal-header Add/Remove intent. */
export interface PermissionPolicyMutation {
    readonly target: PermissionPolicyTarget;
    readonly changes: readonly PermissionCell[];
    readonly editToken: string | undefined;

    /** Only personal entries support explicit Add/Remove; omission edits an existing entry. */
    readonly entry?: 'add' | 'remove';
}

/** Explicit Group creation or existing-Group update/deletion input; existing subjects require the supplied edit baseline before mutation. */
export type PermissionGroupMutation = {
    readonly operation: 'create';
    /** Internal prospective identity issued by the server review owner; never an untrusted raw browser field. */
    readonly groupId?: string;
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
    readonly sessionEntry?: NonNullable<PermissionWriteOptions['session']>;
    readonly policies: readonly PermissionPolicyMutation[];
    readonly groups: readonly PermissionGroupMutation[];
    /** Synchronous projection/validation on the held transaction before its commit. */
    readonly prepare?: ApiCommandPreparation<PermissionAdministrationSaveResult>;

    /** A submitted association shares the ordinary Save's transaction, authority and rollback. */
    readonly association?: PermissionAssociationChange;
}

/** The selected policy's actual existence, local cells and comparison token, separate from its recipient's effective result. */
export type PermissionPolicyEditBaseline = Omit<NormalizedPermissionPolicyBaselineContract, 'cells'> & {
    readonly cells: readonly PermissionCell[];
};

/** The new Group identities produced by the completed atomic ordinary Save, not speculative client-selected IDs. */
export interface PermissionAdministrationSaveResult {
    readonly createdGroupIds: readonly string[];
}

/** Full local roster and edit baseline require current Use and delegation for every carried decision. */
export interface PermissionGroupEditBaseline extends PermissionStoredGroup {
    readonly editToken: string;
}

/** Separately admitted mechanical connection facts and guarded relationship/optional-inheritance changes. */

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
export type PermissionConnectionPresentation = NormalizedPermissionAssociationBaselineContract['connection'];

/** Separately admitted connection display facts plus comparison evidence for the existing actual association. */
export type PermissionAssociationBaseline = NormalizedPermissionAssociationBaselineContract;

/** A relationship command retains its actual old association and the separately reviewed selection. */
export type PermissionAssociationChange = Omit<NormalizedPermissionAssociationChangeContract, 'optionalPairs'> & {
    readonly optionalPairs?: readonly PermissionPair[];
};

/** Submitted optional matching-pair selections and comparison evidence; mandatory positive connection inputs are not deselectable here. */
export interface PermissionInheritanceChange {
    readonly optionalPairs: readonly PermissionPair[];
    readonly editToken?: string;
}

/** Access inspection may disclose optional source choices only under its separate manager qualification. */
export interface PermissionInheritanceBaseline {
    readonly optionalPairs: readonly PermissionPair[];
    readonly editToken: string;
}

/** Whether the guarded relationship command changed the actual associated Event, retaining explicit null for unlinking. */
export interface PermissionAssociationOutcome {
    readonly changed: boolean;
    readonly eventId: string | null;
}

/** Optional policy editing does not disclose the independently protected Event relationship. */
export interface PermissionInheritanceOutcome {
    readonly changed: boolean;
}

/** Bounded process-local ordinary-result reuse; fresh reads, database facts and persisted policy remain outside the cache. */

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

    /** Load from synchronously captured input; this callback owns source admission and may return either a value or thenable. */
    readonly load: (input: Input) => Value | PromiseLike<Value>;

    /** Decide whether successful loader output may be retained; callback failure suppresses retention without replacing source success. */
    readonly isCacheable: (value: Value) => boolean;

    /** Include opaque retained state; this is estimated retention, not exact JavaScript heap. */
    readonly sizeOf: (value: Value) => number;
    readonly settings: PermissionPolicyCacheSettings;

    /** Optional monotonic-age clock for fixed TTL accounting; invalid readings disable affected retention/reuse decisions. */
    readonly now?: () => number;
}

/** Detached process-cache counters and retained-size/pending state; these are diagnostics, never persisted permission revisions. */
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

/** One bounded ordinary-result cache with fixed-age reuse and explicit lifecycle; loaders and callers retain source admission and immutability. */
export interface PermissionPolicyCache<Input, Value> {
    readonly settings: PermissionPolicyCacheSettings;

    /** Return a fixed-age hit or a bounded coalesced load for the nonempty stable key; closed caches and exhausted new-load capacity reject. */
    get(key: string, input: Input): Promise<Value>;

    /** Remove expired retained entries and return their count without loading replacements or renewing age. */
    purgeExpired(): number;

    /** Return detached counters and retention/pending state without a source read or expiry sweep. */
    stats(): PermissionPolicyCacheStats;

    /** Permanently release retained values and refuse future reads; already pending callers still settle normally. */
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

/** Settle one already registered pending cache promise with its loader value or thenable, without manufacturing a permission result. */
export type PermissionCacheLoadResolution<Value> = (value: Value | PromiseLike<Value>) => void;

/** Reject the pending cache load with its original failure; the cache must not reinterpret failure as an empty Allow mask. */
export type PermissionCacheLoadRejection = (reason: unknown) => void;

/** Internal evaluator dispatch, independent of canonical storage and the result shapes of fresh consumers. */
export interface PermissionPreparedRead {
    readonly kind: 'prepared';
    readonly request: PermissionPreparedRequest;
    readonly inspection: boolean;
}

/** The evaluator owns a fresh loader's capture/snapshot; the cache boundary never interprets its result. */
export interface PermissionFreshRead<Value> {
    readonly kind: 'detailed' | 'query' | 'mask';

    /** Execute this evaluator-captured fresh request directly; no ordinary-result cache key or retained authority is introduced. */
    readonly load: () => Promise<Value>;
}

/** One captured ordinary miss, settled from successful shared snapshot completion or a controlled read/admission failure. */
export interface PermissionPreparedBatchEntry {
    readonly request: PermissionPreparedRequest;

    /** Settle this miss with its prepared result or controlled failure; timeout cleanup may still retain snapshot capacity. */
    readonly resolve: (result: PermissionPreparedResult) => void;
}

/** The evaluator owns grouping; persistence owns capacity, deadlines and transaction lifetime. */
export interface PermissionPreparedBatch {
    readonly entries: PermissionPreparedBatchEntry[];
    readonly admission: PermissionReadBatchAdmission;
    closed: boolean;
}

/** Canonical writer output, physical read evidence and complete ordinary masks with independent requested-bit selections. */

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

/** Canonical cells and their matching writer-produced vectors prepared together for one policy-row write, before persistence. */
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

/** Private positional UNION transport. UUIDs remain native canonical strings; exact symbolic pairs stay binary until decoded. */
export interface PermissionCompiledSourceRow extends PermissionPolicyDataSourceRow {
    readonly kind: 'root' | 'personal' | 'audience' | 'group' | 'accepted' | 'registration' | 'participant';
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

/** A complete ordinary mask or controlled source failure, without exposing detailed policy cells or protected winning-source identities. */
export type PermissionPreparedResult = {readonly status: 'complete'; readonly policy: PreparedPermissionMask}
    | {readonly status: 'failed'; readonly reason: 'unavailable' | 'incomplete'};

/** Fresh masks for one held recipient/resource collection; any failed source prevents partial successful output. */
export type PermissionPreparedBatchResult = {readonly status: 'complete'; readonly policies: readonly PreparedPermissionMask[]}
    | {readonly status: 'failed'; readonly reason: PermissionReadFailureReason};

/** The finite requested-selection boolean from a complete prepared mask, or explicit failure before a boolean can be trusted. */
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

/** The compact versioned SQL JSON envelope whose symbolic tuples preserve canonical meaning independently of permanent bit positions. */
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

/** Authorized root relations and limited navigation output before feature search, totals and paging. */

/** Authorized identity relations are composed before feature search, grouping, totals or pagination. */
export interface PermissionOverviewRelations {
    readonly read: Readonly<Record<Exclude<EntityType, 'survey'>, SelectQueryBuilder<ObjectLiteral>>>;
    readonly description: Readonly<Record<Exclude<EntityType, 'survey'>, SelectQueryBuilder<ObjectLiteral>>>;
    readonly access: Readonly<Record<Exclude<EntityType, 'survey'>, SelectQueryBuilder<ObjectLiteral>>>;
}

/** Captured navigation is independent of permission identity and never supplies an authorization result. */
export interface PermissionDiscoveryRequest {
    readonly session: SessionLike | ApiSessionAdmissionEvidence;
    readonly queries: readonly OverviewQuery[];
    readonly accessPage?: number;
}

/** Raw lifecycle/parent sources stay inside the snapshot; omitted protected fields are not false empty values. */
export type PermissionOverviewResult = Omit<OverviewReadResult, 'archiveSnapshot' | 'visibility' | 'contextEvents'>;

/** Late display hydration retains an explicit fact only inside DBAL, never in a browser payload. */
export interface PermissionOverviewDescriptionRow {
    id: string;
    descriptionAllowed: number | string;
}

/** Feature-owned protected projections; denied information is omitted instead of fabricated as empty source facts. */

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

/** The visible local participant identity/name and authored assignment role selected by the feature roster owner. */
export interface PermissionLocalParticipant {
    readonly profileId: string;
    readonly name: string;
    readonly role: 'assignee' | 'driver' | 'passenger';
}

/** Contents remain separate from legacy action flags, edit tokens and private Event identity. */
export type PermissionListItemContent = Readonly<Required<Pick<import('../shared/ApiSchemas').PackingItemViewContract,
    'id' | 'title' | 'description' | 'position' | 'maxAssignees' | 'assignedCount' | 'selfAssigned'>>>
    & Readonly<Partial<Pick<import('../shared/ApiSchemas').PackingItemViewContract, 'requiredByAll'>>> & {

    /** Packing Everyone rows have no participant-roster context, so this output is omitted there. */
    readonly participants?: PermissionParticipantProjection<PermissionLocalParticipant>;
};

/** Admitted list metadata and item content, with protected descriptions/participants omitted independently of ordinary Read. */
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

/** The shared API text-field identity/title/value projection, reused without exposing private editor or permission metadata. */
export type PermissionActivityTextField = Readonly<Required<Pick<import('../shared/ApiSchemas').ActivityTextFieldContract,
    'id' | 'title' | 'text'>>>;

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

/** The shared civil-date attendance range; carrying dates still requires the source's separate information admission. */
export type PermissionEventAttendance = Readonly<import('../shared/UtilityTypes').AttendanceDateRange>;

/** Authored values only: no dietary entity IDs, registration relations or tracking metadata. */
export interface PermissionEventDietaryChoice {
    readonly choice: DIETARY;
    readonly additionalInfo: string | null;
}

/** One visible Event registrant with independently optional attendance, contact and dietary outputs; omitted fields are not empty facts. */
export interface PermissionEventParticipant {
    readonly registrationId: number;
    readonly profileId: string;
    readonly name: string;
    readonly attendance?: PermissionEventAttendance;
    readonly email?: string | null;
    readonly dietaryChoices?: readonly PermissionEventDietaryChoice[];
}

/** Admitted Event metadata and roster output with separately gated attendance/dietary aggregates, excluding raw registrations and policy sources. */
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

/** One visible Activity participant and local roles, with derived Event attendance supplied only when separately admitted. */
export interface PermissionActivityParticipant {
    readonly profileId: string;
    readonly name: string;
    readonly roles: readonly string[];
    readonly attendance?: PermissionEventAttendance;
}

/** Workload disclosure includes calculated results without the complete requirement and override inputs. */
export type PermissionActivityWorkload = Pick<ActivityParticipantSummary,
    'assignedShifts' | 'requiredShifts' | 'remainingShifts' | 'source' | 'assignmentMode'>;

/** A visible participant with calculated workload output; full requirement/override inputs remain private to the feature owner. */
export interface PermissionActivityWorkloadParticipant extends PermissionActivityParticipant {
    readonly workload: PermissionActivityWorkload;

    /** This derived Event attendance output shares its source information gate. */
    readonly attendanceDays?: number;
}

/** The shared slot-content projection plus admitted visible/hidden participant accounting, without management or mutation metadata. */
export type PermissionActivitySlotContent = Readonly<Required<Pick<import('../shared/ApiSchemas').ActivitySlotViewContract,
    'id' | 'title' | 'description' | 'day' | 'startTime' | 'endTime' | 'maxAssignees' | 'assignedCount'>>> & {
    readonly participants: PermissionParticipantProjection<PermissionActivityParticipant>;
};

/** The Activity content and workload presentation assembled on an admitted snapshot; optional information gates remain independent. */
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

/** Admitted attached-root card metadata and optional description, without child content or an implied mutation grant. */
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
export interface PermissionEventParticipantExport extends Omit<PermissionEventInformation, 'participants'>, EventOrdinaryFacts {
    readonly participants: Pick<PermissionEventInformation['participants'], 'rows'>;
    readonly participantCoverageComplete: boolean;
}

/** One saved Survey combination using the shared weekday/ordinal vocabulary; this row supplies no response or ballot identity. */
export interface PermissionSurveyCombination {
    readonly id: number;
    readonly weekday: WeekDay;
    readonly nthWeek: WeekInMonth;
}

/** Structural ordinary Read supplies no ballot/respondent authority or fabricated empty results. */
export interface PermissionSurveyContent extends PermissionRootMetadata {
    readonly combinations: readonly PermissionSurveyCombination[];
}

/** Explicitly admitted local Access projections with separate roster and winning-source disclosure boundaries. */

/** The caller supplies a viewer with currently admitted Profile control; these structural scalars do not authenticate.
 * The viewer remains separate from the locally selected policy subject. */
export interface PermissionInspectionRequest {
    readonly resource: PermissionResourceReference;
    readonly recipient: PermissionRecipient;
}

/** Only exact admitted Profile identities and display names belong in Access projections. */
export type PermissionInspectionIdentity = Pick<Profile, 'id' | 'name'>;

/** One explicitly admitted local policy target and its active semantic decisions, separate from effective recipient evaluation. */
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
    readonly controlled: boolean;
}

/** The exact roster of one separately authorized local Group; ordinary policy inspection does not itself grant this output. */
export interface PermissionGroupMembersInspection {
    readonly groupId: string;
    readonly members: readonly PermissionInspectionIdentity[];
}

/** Feature logical facts and private relational construction contracts; trusted consumers receive only preflighted authorized relations. */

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

    /** Replace the candidate predicate with the supplied trusted ORM condition and parameters; authorization is added privately later. */
    where(condition: string | ObjectLiteral | ObjectLiteral[], parameters?: ObjectLiteral): this;

    /** Conjoin a trusted condition to candidate construction without executing the query or selecting a result projection. */
    andWhere(condition: string | ObjectLiteral | ObjectLiteral[], parameters?: ObjectLiteral): this;

    /** Disjoin a trusted candidate condition; the resulting scope remains captured before the private authorization relation. */
    orWhere(condition: string | ObjectLiteral | ObjectLiteral[], parameters?: ObjectLiteral): this;

    /** Add the supplied candidate relation/join condition; parameter values remain captured inputs rather than grants. */
    innerJoin(relation: string, alias: string, condition?: string, parameters?: ObjectLiteral): this;

    /** Add an optional candidate relation/join without exposing execution, count or pagination methods. */
    leftJoin(relation: string, alias: string, condition?: string, parameters?: ObjectLiteral): this;

    /** Bind one candidate construction value; the capture owner detaches supported values before asynchronous source work. */
    setParameter(key: string, value: unknown): this;

    /** Bind the supplied candidate parameter map under the same synchronous capture contract. */
    setParameters(parameters: ObjectLiteral): this;
}

/** An explicit empty constraint selects the whole root kind; later result filters cannot widen this scope. */
export type PermissionQueryScope = (query: PermissionQueryScopeBuilder) => void;

/** The shared upstream Event resolution facts under the query owner's chosen representation; no SQL-specific schema is copied. */
export type PermissionQueryEventFacts<T> = PermissionEventResolutionFacts<T>;

/** The shared local/inherited logical facts used by SQL projection with the same resolver contract as direct evaluation. */
export type PermissionQueryLocalFacts<T> = PermissionLocalResolutionFacts<T>;

/** The shared represented decisions and mandatory floor produced before final completeness/ownership combination. */
export type PermissionQueryInputs<T> = PermissionResolutionInputs<T>;

/** The canonical final effective facts under a query representation, retaining completeness as an independent prerequisite. */
export type PermissionQueryEffectiveFacts<T> = PermissionEffectiveResolutionFacts<T>;

/** Logical permission facts have no SQL aliases, column names or presence encoding. */
export interface PermissionQuerySemantics {
    readonly sources: readonly PermissionSourceSelector[];
    readonly words: readonly PermissionQueryWord[];

    /** Resolve upstream winners with the supplied algebra/selector before child inheritance qualification; no source lookup or SQL execution occurs. */
    event<T, Winner>(facts: PermissionQueryEventFacts<T>, algebra: PermissionDecisionAlgebra<T>,
        chooseWinner: PermissionWinnerChoice<T, Winner>, empty: Winner): {allow: T; winner: Winner};

    /** Compose the captured recipient's local and qualified inherited classes through the shared logical resolver. */
    inputs<T>(facts: PermissionQueryLocalFacts<T>, algebra: PermissionDecisionAlgebra<T>): PermissionQueryInputs<T>;

    /** Combine complete evidence, actual ownership, mandatory floor and ordinary classes using their common resolver contract. */
    effective<T>(facts: PermissionQueryEffectiveFacts<T>, algebra: PermissionDecisionAlgebra<T>): T;
}

/** The feature supplies each selected pair's semantics; DBAL owns word-based relational projection and composition. */
export type PermissionQuerySemanticsFactory = (selection: PermissionQuerySelection) => PermissionQuerySemantics;

/** A failed source read cannot be presented as an empty authorized selection. */
export type PermissionQueryResult<T> = {readonly status: 'complete'; readonly value: T}
    | {readonly status: 'failed'; readonly reason: PermissionReadFailureReason};

/** Raw driver counts for malformed selected identities and compiled evidence, admitted before any authorized result callback. */
export type PermissionQueryIntegrityRow = {invalidIdentity: string | number; invalidCompiled: string | number};

/** Consume the private authorized relation on its held manager after complete source preflight; callback programming failures retain rejection. */
export type PermissionQueryAction<T> = (query: SelectQueryBuilder<ObjectLiteral>, manager: EntityManager) => Promise<T>;

/** Consume independently authorized same-scope mask variants in input order on their one held snapshot. */
export type PermissionQueryVariantsAction<T> = (queries: readonly SelectQueryBuilder<ObjectLiteral>[], manager: EntityManager) => Promise<T>;

/** Private relational local/Event source tags, distinct from browser-visible provenance or actual resource identity. */
export type PermissionQuerySourceOrigin = 'l' | 'e';

/** A completed source-integrity preflight or its explicit controlled failure, before trusted result consumption. */
export type PermissionQuerySourceState = 'complete' | PermissionReadFailureReason;

/** Captured actor/resource scope and snapshot-local read callbacks; structural capture is not current actor control. */

/** Prepared HTTP sources carry original stored Session evidence; direct feature reads keep their existing actor shape. */
export type PermissionResourceReadSession = SessionLike | ApiSessionAdmissionEvidence;

/** Source-read requests receive admitted application identity, never a caller-selected permission branch. */
export interface PermissionResourceReadRequest {
    readonly resource: PermissionResourceReference;
    readonly session: PermissionResourceReadSession;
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

/** The captured actor/recipient plus exact resource scope; current control and resource Read still require the held source snapshot. */
export interface CapturedPermissionResourceRead extends CapturedPermissionReader {
    readonly resource: PermissionResourceReference;
    readonly admission?: ApiSessionAdmissionEvidence;
}

/** Discovery admits actual identity without requiring any one resource to be readable in advance. */
export type PermissionActorReadAction<Result> = (manager: EntityManager, recipient: PermissionRecipient, session: SessionLike) => Promise<Result>;

/** Existing read adapters can retain locked admission while read-only Access observes one coherent snapshot. */
export type PermissionActorSessionRead = 'locked' | 'snapshot';

/** Invocation-local detailed-index bookkeeping and the representation-independent precedence algebra. */

/** One policy scope's duplicate-cell identities, active-recipient status and source-class slot during detailed validation. */
export type PermissionEvaluationScope = {
    seen: Set<string>;
    active: boolean;
    slot: number;
};

/** Per-source remaining batch uses and selected tuple union, bounding temporary index reuse without retaining authority across invocations. */
export type PermissionEvaluationBudget = {
    remaining: number;
    selected: Set<string>;
};

/** Obtain one validated source index within the current evaluation lifetime; malformed facts retain their controlled entry-failure path. */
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

/** Representation-only conjunction, disjunction and complement for the one shared resolver; operations do not select precedence or load sources. */
export interface PermissionDecisionAlgebra<T> {
    readonly falseValue: T;

    /** Represent conjunction in the caller's boolean, word or bound-SQL domain without changing source ordering. */
    and(left: T, right: T): T;

    /** Represent disjunction in the same domain; this primitive grants no permission independently of resolved facts. */
    or(left: T, right: T): T;

    /** Represent complement within the caller's logical domain, without treating absent evidence as a stored Deny. */
    not(value: T): T;
}

/** Logical source facts shared by boolean/word evaluation and bound SQL, without database aliases. */
export interface PermissionEventResolutionFacts<T> {
    readonly decisions: readonly PermissionDecisionInput<T>[];
    readonly owner: T;
    readonly participant: T;
    readonly applicable: T;
}

/** Local source classes, actual participation, accepted pairs and upstream winner masks before optional inheritance qualification. */
export interface PermissionLocalResolutionFacts<T> {
    readonly decisions: readonly PermissionDecisionInput<T>[];
    readonly participant: T;
    readonly accepted: T;
    readonly eventAllowed: T;
    readonly eventParticipant: T;
    readonly mandatoryPairs: T;

    /** Return the represented mask/condition for this exact upstream winning class; no other source class may stand in for it. */
    eventWinner(position: number): T;
}

/** Ordered represented decision classes and the independent positive connection floor before final completeness and ownership checks. */
export interface PermissionResolutionInputs<T> {
    readonly decisions: readonly PermissionDecisionInput<T>[];
    readonly mandatory: T;
}

/** The same resolved classes plus complete-evidence and actual-owner facts used by the final shared Allow combination. */
export interface PermissionEffectiveResolutionFacts<T> extends PermissionResolutionInputs<T> {
    readonly complete: T;
    readonly owner: T;
}

/** One local or Event source position in the sole low-to-high resolution order. */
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

/** Disclosure is separately admitted by the caller; local Access inspection grants no upstream roster access. */
export type PermissionSourceDisclosure = (source: PermissionSourceReference) => boolean;

/** Represented upstream Allow and its independently tracked winning class, before the child qualifies inheritance. */
export type PermissionEventResolution<Winner, T> = {allow: T; winner: Winner};

/** Select the supplied source position when its represented condition holds, otherwise preserve the previous winner representation. */
export type PermissionWinnerChoice<T, Winner> = (condition: T, position: number, otherwise: Winner) => Winner;

/** Synchronously consume each admitted exact tuple; callers own any provisional state if later tuple validation rejects. */
export type PermissionPairVisitor = (capability: PermissionPair['capability'], responsibility: PermissionPair['responsibility']) => void;

/** Source facts and shared read admission/capture boundaries, independent of public projection and cached authority. */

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

/** Signal that the existing permission-read ticket has received shared capacity; it starts no independent connection or transaction. */
export type PermissionReadAdmissionSuccess = () => void;

/** Settle the existing admission ticket with its actual Error, retaining failure rather than silently granting a slot. */
export type PermissionReadAdmissionFailure = (error: Error) => void;

/** Read the detached captured input on one admitted snapshot manager; the outer owner retains capacity and transaction cleanup. */
export type CapturedPermissionRead<T, Input> = (manager: EntityManager, input: Input) => Promise<T>;

/** Synchronously detach the caller's read input before asynchronous admission can observe later request mutation. */
export type PermissionReadCapture<Input> = () => Input;

/** Formation reserves logical waiting members before the evaluator retains their batch entries. */
export interface PermissionReadBatchAdmission {

    /** Reserve one additional member against the same earliest deadline; never opens a connection. */
    include(): void;

    /** Close the batch and execute once on its admitted snapshot; timeout cleanup may retain capacity after caller rejection. */
    run<T>(action: DatabaseManagerAction<T>): Promise<T>;
}

/** Coordinated write facts, raw policy/link projections and maintenance cursors; feature owners retain business decisions. */

/** Actual locked facts for one command, never authority or a caller-constructible lock marker. */
export interface PermissionWriteContext extends LockedArchiveContext {
    readonly profileReferences: readonly ProfileReferenceFact[];
}

/** Additional coordinated Event roots and the optional existing Session-first validation stage for a normalized write transaction. */
export interface PermissionWriteOptions {
    readonly additionalEventIds?: readonly string[];

    /** Only operations already owning Session admission select this existing first lock stage. */
    readonly session?: {
        readonly id: string;

        /** Validate the actual stored Session in the existing first lock stage; rejection prevents the coordinated write. */
        readonly validate: (stored: Session | null, manager: EntityManager) => void | Promise<void>;
    };
}

/** Extend current Session admission only for a source operation that persists the actual issuing account. */
export interface PermissionOperationWriteOptions extends PermissionWriteOptions {
    readonly requireFullAccount?: boolean;
}

/** Run feature-owned decisions on the coordinated manager and current locked facts; this callback supplies no independent lock marker. */
export type PermissionWriteAction<T> = (manager: EntityManager, context: PermissionWriteContext) => Promise<T>;

/** The personal or fixed-audience numeric policy-header namespace; Group rows retain their separate UUID owner. */
export type PermissionHeaderTarget = Exclude<PermissionPolicyTarget, {readonly kind: 'group'}>;

/** Numeric headers have separate namespaces; a bare policy ID is never sufficient. */
export interface PermissionPolicyHandle {
    readonly kind: 'personal' | 'audience';
    readonly id: number;
}

/** One active symbolic tuple with explicit Allow/Deny; Inherit is represented by sparse decision absence. */
export interface PermissionStoredDecision extends PermissionPair {
    readonly value: PermissionExplicitValue;
}

/** Persisted identities may outlive active catalogue fields; the feature validates their historical allocation. */
export interface PermissionStoredPair {
    readonly capability: string;
    readonly responsibility: string;
}

/** A retained symbolic tuple and explicit value, including recognized retired identities that current applicability must ignore. */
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

/** Private persisted Group identity, roster and retained canonical decisions; public disclosure requires separate feature projection. */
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

/** An admitted fixed link definition and optional finite-use/expiry controls; issuance/application authority remains feature-owned. */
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

/** Only mutable use-budget and expiry fields for an existing link; its resource, issuer and selected pairs stay outside this patch. */
export interface PermissionLinkMetadataPatch {
    readonly remainingUses?: number | null;
    readonly expiresAt?: Date | null;
}

/** The actual postwrite native values, including database datetime precision, without token or issuer fields. */
export type PermissionLinkSavedMetadata = Pick<PermissionStoredLink, 'remainingUses' | 'expiresAt'>;

/** Actor/resource capture shared by fresh generic-link management; this input is not authority. */
export interface PermissionLinkManagementRequest {
    readonly resource: PermissionResourceReference;
    readonly session: SessionLike;
    readonly sessionEntry?: NonNullable<PermissionWriteOptions['session']>;
}

/** Finite immutable offer creation; omission selects one use and no expiry, never copied issuer identity. */
export interface PermissionLinkCreateRequest extends PermissionLinkManagementRequest {
    readonly pairs: readonly PermissionPair[];
    readonly remainingUses?: number | null;
    readonly expiresAt?: Date | null;
    readonly prepare?: ApiCommandPreparation<PermissionLinkManagementView>;
}

/** An exact link identity scoped to the actual managed resource, independent of its secret token. */
export interface PermissionLinkSelection extends PermissionLinkManagementRequest {
    readonly linkId: string;
}

/** Explicit submitted metadata fields and current-value comparison; fixed selection/issuer are not writable. */
export interface PermissionLinkEditRequest extends PermissionLinkSelection, PermissionLinkMetadataPatch {
    readonly editToken?: string;
    readonly prepare?: ApiCommandPreparation<PermissionLinkManagementView>;
}

/** Token-free manageable offer with a source-owned field comparison; expiry is an immutable wire-safe instant. */
export type PermissionLinkManagementView = Readonly<Omit<NormalizedPermissionLinkViewContract, 'pairs'>> & {
    readonly pairs: readonly PermissionStoredPair[];
};

/** Only manageable rows enter the requested page; the separately approved aggregate contains no hidden metadata. */
export type PermissionLinkPage = Readonly<Omit<NormalizedPermissionLinkPageContract, 'links'>> & {
    readonly links: readonly PermissionLinkManagementView[];
};

/** Bounded presentation pagination, applied after complete qualification rather than to the private source set. */
export interface PermissionLinkListRequest extends PermissionLinkManagementRequest {
    readonly offset?: number;
    readonly limit?: number;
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

/** The actual optional Event FK read from a root; null is association absence rather than a failed lookup. */
export interface PermissionEventReferenceRow {
    eventId: string | null;
}

/** Canonical policy rows grouped in request order without merging subject namespaces. */
export interface PermissionStoredPolicyRows {
    personal: PermissionStoredPolicy[][];
    audiences: PermissionStoredPolicy[][];
}

/** Await one raw maintenance reference at a time; unknown identities remain evidence for feature-owned disposition. */
export type PermissionResourceVisitor = (reference: PermissionCleanupReference) => Promise<void>;

/** The admitted domain operation retains its existing deletion DBAL on the cleanup transaction. */
export type PermissionCleanupDeletion<Result = void> = (manager: EntityManager, root: ArchiveTarget) => Promise<Result>;

/** Existing feature admission consumes the held Root before any cleanup or domain mutation. */
export type PermissionCleanupAdmission = (manager: EntityManager, root: ArchiveTarget) => void | Promise<void>;

/** Select a subject identity inside one already chosen policy family so header uniqueness is not confused across namespaces. */
export type PermissionPolicySubjectKey<Row extends PermissionResourceReference> = (row: Row) => string;

/** Read complete local editor sources on the supplied manager; the caller retains snapshot, admission and public disclosure. */
export type PermissionAccessReader = (manager: EntityManager) => Promise<PermissionAccessStorage[]>;

/** Constrain a typed private policy query before execution without selecting actor authority or starting another transaction. */
export type PermissionRowSelection<T extends ObjectLiteral & PermissionResourceReference> = (query: SelectQueryBuilder<T>) => void;

/** Read private token-free link definitions on the caller's manager; applicability and disclosure stay with their feature owners. */
export type PermissionLinkReader = (manager: EntityManager) => Promise<PermissionStoredLink[]>;

/** The finite policy/accepted-pair source families in physical compiled reads, independent of actor or grant meaning. */
export type PermissionCompiledSourceKind = PermissionPolicyTarget['kind'] | 'accepted';

/** One actual retained-own root graph and its typed reference, used only inside the source component's held snapshot. */
export interface PermissionContributionRootSource {
    readonly reference: PermissionResourceReference;
    readonly root: BaseEntity;
}

/** Optional independently admitted Activity instructions, without private field tracking or parent identities. */
export type PermissionContributionText = Readonly<NormalizedPermissionReviewTextContract>;

/** Common retained-own context; resource/source identities remain private until an authorized transport projects them. */
export interface PermissionOwnContributionContext {
    readonly resource: PermissionResourceReference;
    readonly title: string;
    readonly owner: {readonly name: string} | null;
    readonly mayOpen: boolean;
    readonly description?: string | null;
}

/** Exact saved source fields for the nonfinancial contribution component; no ordinary mutation authority follows. */
export type PermissionOwnContribution = PermissionOwnContributionContext & (
    (Readonly<NormalizedPermissionReviewItemContract> & {readonly kind: 'packing-assignment'; readonly sourceId: number; readonly itemId: string})
    | (Readonly<NormalizedPermissionReviewItemContract> & Readonly<Pick<NormalizedPermissionReviewDriversOfferContract, 'capacity'>>
        & {readonly kind: 'drivers-offer'; readonly sourceId: string; readonly passengers: readonly string[]})
    | (Readonly<NormalizedPermissionReviewItemContract> & Readonly<Pick<NormalizedPermissionReviewDriversPassengerContract, 'driver'>>
        & {readonly kind: 'drivers-passenger'; readonly sourceId: number; readonly itemId: string})
    | (Readonly<NormalizedPermissionReviewItemContract> & Readonly<Pick<NormalizedPermissionReviewActivityContract, 'day' | 'startTime' | 'endTime'>>
        & {readonly kind: 'activity-assignment'; readonly sourceId: number; readonly itemId: string;
        readonly roles: readonly Readonly<NormalizedPermissionReviewRoleContract>[];
        readonly sharedText?: readonly PermissionContributionText[]}
    )
    | (Readonly<Pick<NormalizedPermissionReviewRegistrationContract, 'startDate' | 'endDate' | 'location'>>
        & Readonly<Required<Pick<NormalizedPermissionReviewRegistrationContract, 'arrivalDate' | 'departureDate'>>>
        & {readonly kind: 'event-registration'; readonly sourceId: number;
        readonly dietary: readonly Readonly<NormalizedPermissionReviewDietaryContract>[]})
);

/** Deliberately partial source component; callers must add source-owned finance before claiming complete contribution assessment. */
export interface PermissionOwnContributionComponent {
    readonly scope: 'nonfinancial';
    readonly records: readonly PermissionOwnContribution[];
}
