/**
 * Owns Activity's private server contracts for complete source/view preparation, allocation, recommendation coordination, print composition and guarded persistence.
 * Public view/action/warning/job vocabularies reference the shared API owner, while loaded ORM facts, numeric calculation inputs, pending allocation state and process-local job diagnostics retain explicit private roles.
 * Feature readers and controllers keep coherent managers, actor/information admission and response whitelists; common calculators and workers consume captured values, and existing feature/DBAL operations own locks, writes and completion timing.
 * These declarations implement no permission decision, allocation algorithm, queue, renderer or transaction, and do not activate the separately staged normalized read path.
 */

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


import type {
    ActivityCreateInputContract,
    ActivityMetadataContract,
    ActivityMetadataPatchContract,
    ActivityRequirementsContract,
    ActivityRequirementsInputContract,
    ActivityRecommendationApplyResultContract,
    ActivityRecommendationInputContract,
    ActivityRecommendationOperationContract,
    ActivityRecommendationStatusContract,
    ActivityRecommendationJobContract,
    ActivitySlotViewContract,
    ActivityTextFieldContract,
    ActivityViewContract,
    ActivityWarningContract,
    ActivityWarningDetailContract,
    ActivityWarningPreviewContract,
    NormalizedActivityTextPatchContract,
} from '../shared/ApiSchemas';

/** Both admitted creation adapters share the original civil-date/slot decoder without copying legacy permission masks. */
export type ActivityCreationFormInput = Pick<ActivityCreateInputContract,
    'title' | 'description' | 'startDate' | 'endDate' | 'slots'>;
import type {ItemAssignmentCount} from '../shared/UtilityTypes';
import type {ApiCommandPreparation} from '../shared/ApiTypes';
import type {ActivitySlot} from '../../backend/modules/database/entities/activity/ActivitySlot';
import type {ActivityPlanTextField} from '../../backend/modules/database/entities/activity/ActivityPlanTextField';
import type {ActivityAssignment} from '../../backend/modules/database/entities/activity/ActivityAssignment';
import type {
    ParticipantAttendance,
    ParticipantRequirementResult,
    RequirementPlanInput,
    RequirementPageSection,
    ActivityAssignmentMode,
    RoleRequirementInput,
    StayRequirementInput,
    RequirementOverrideInput
} from '../shared/ActivityRequirementTypes';

import type {PermissionActivityContent, PermissionReadContext, SessionLike} from './PermissionTypes';
import type {ActivityPlan} from '../../backend/modules/database/entities/activity/ActivityPlan';
import type {ActivityPlanRequirement} from '../../backend/modules/database/entities/activity/ActivityPlanRequirement';
import type {ActivityPlanRequirementOverride} from '../../backend/modules/database/entities/activity/ActivityPlanRequirementOverride';
import type {ActivityPlanStayRequirement} from '../../backend/modules/database/entities/activity/ActivityPlanStayRequirement';
import type {ActivityRole} from '../../backend/modules/database/entities/activity/ActivityRole';
import type {EntityManager} from 'typeorm';

/**
 * Name ordinary Activity wire content independently of root command controls and comparison evidence.
 * Live and staged presentation reuse the generated view fields, while a separately supplied action context owns capabilities, orderToken and canSelfAssign.
 * Removing those fields from the type does not itself admit content; the source/read owner still qualifies each information family.
 */
export type ActivityViewContent = Omit<ActivityViewContract, 'capabilities' | 'orderToken' | 'canSelfAssign' | 'blockedActions'>;

/**
 * Select the generated slot's command capabilities and edit comparison token as required action inputs.
 * The view presenter accepts these only through its separate same-snapshot action map, not from ordinary slot content.
 * This projection adds no field disclosure, assignment handle or independent command authority.
 */
export type ActivitySlotViewActions = Required<Pick<ActivitySlotViewContract, 'capabilities' | 'editToken'>>
    & Partial<Pick<ActivitySlotViewContract, 'blockedActions'>>;

/**
 * Select the generated shared-text row's required capability and edit-token action fields.
 * The presenter joins this explicit action evidence to the same actual text row after stripping any inherited content controls.
 * Text visibility and its independently admitted edit/remove decisions remain separate source responsibilities.
 */
export type ActivityTextViewActions = Required<Pick<ActivityTextFieldContract, 'capabilities' | 'editToken'>>;

/**
 * Describe a generated Activity slot together with explicitly supplied required action controls.
 * Actual live consumers can rely on the capability/token fields when the complete action context was provided.
 * This intersection does not turn a saved slot, visible assignee or ordinary information field into permission evidence.
 */
export type ActivitySlotViewWithActions = ActivitySlotViewContract & ActivitySlotViewActions;

/**
 * Describe an admitted shared-text row when its separate action context supplies required controls.
 * The generated text projection owns information fields and ActivityTextViewActions owns required capability/token presence.
 * The view builder still requires a matching action-map entry for each actual row instead of manufacturing controls from content.
 */
export type ActivityTextViewWithActions = ActivityTextFieldContract & ActivityTextViewActions;

/**
 * Preserve a concrete ordinary Activity view while requiring the separately supplied root and row action contracts.
 * Replace slots with action-bearing rows and retain whether the concrete content requires the shared-text family or leaves it optional.
 * The generated view remains the wire owner; this conditional result documents presentActivityView's supplied-action overload rather than creating an alternate response shape.
 */
export type ActivityViewWithActions<Content extends ActivityViewContent> = Omit<Content, 'slots' | 'textFields'>
    & Required<Pick<ActivityViewContract, 'capabilities' | 'orderToken' | 'canSelfAssign'>>
    & {slots: ActivitySlotViewWithActions[]}
    & (Content extends {textFields: unknown} ? {textFields: ActivityTextViewWithActions[]}
        : {textFields?: ActivityTextViewWithActions[]}) & ActivityViewContract;

/**
 * Carry an admitted same-snapshot Activity command surface independently of ordinary content.
 * Root capabilities/order/self-assignment controls accompany readonly maps keyed by actual slot and text-row identities.
 * The presenter requires each displayed row's map entry and throws for an incomplete context; these maps themselves evaluate no permission or later write freshness.
 */
export interface ActivityViewActions {
    capabilities: NonNullable<ActivityViewContract['capabilities']>;
    orderToken: string;
    canSelfAssign: boolean;
    blockedActions?: ActivityViewContract['blockedActions'];
    slots: ReadonlyMap<string, ActivitySlotViewActions>;
    textFields: ReadonlyMap<string, ActivityTextViewActions>;
}

/**
 * Carry only independently implemented slot editor/removal controls and an optional admitted order comparison.
 * The shared presenter keeps root, self-assignment and shared-text controls absent for this finite prepared
 * context. Slot coordination stays absent until its own workflow is implemented; full live contexts retain
 * their existing complete controls and use the same presenter.
 */
export type ActivitySlotActionContext = Pick<ActivityViewActions, 'slots' | 'blockedActions'>
    & Partial<Pick<ActivityViewActions, 'orderToken' | 'canSelfAssign'>>;

/**
 * Pair the permission-filtered Activity information projection with its private complete source cohort.
 * The held read callback passes both into wire preparation so windowing and workload reuse the same captured facts.
 * Only content or the resulting admitted view leaves that composition; the ORM rows and unfiltered summary in source are not response fields.
 */
export interface ActivityContentPresentation {
    content: PermissionActivityContent;

    /** Private canonical evidence stays inside the held source callback and never becomes a wire response. */
    source: ActivityViewSource;
}

/**
 * Retain the loaded plan, complete schedule/assignment rows and canonical participant summary for one held Activity read.
 * The staged wire adapter reuses these facts rather than recalculating workload from a visible roster or reloading under a different snapshot.
 * attendanceReadable records independent Event attendance qualification, with true for standalone plans.
 * The consuming adapter checks the supplied manager's active-transaction flag, Activity kind and matching plan/content/resource UUIDs.
 * The caller retains same-source/manager coherence because this prepared source records no manager identity.
 */
export interface ActivityViewSource {
    plan: ActivityPlan;
    slots: readonly ActivitySlot[];
    assignments: Awaited<ReturnType<typeof import('../../backend/modules/database/services/ActivityService').getActivitySlotAssigneeRows>>;
    summary: readonly ActivityParticipantSummary[];
    attendanceReadable: boolean;
}


/**
 * Expose only a stored requirement row's owning plan identity and optional loaded role for DBAL scope checks.
 * General personal overrides may have no role; a present role must belong to the same plan before its requirement is consumed.
 * This narrow persistence projection neither represents a public Rules row nor couples the pure requirements engine to ORM entities.
 */
export interface ActivityRequirementSource {
    entityId: string;
    role?: ActivityRole | null;
}

/**
 * Select the commitment identity/day/time/position fields needed when constructing participant attendance context.
 * The shape derives from the canonical assignment-candidate contract and accepts the existing saved assignment map without another slot schema.
 * Source loading, participant identity enrichment and later warning/disclosure decisions remain with the allocation feature.
 */
export type AutoAssignmentSlotRow = Pick<AssignmentCandidate, 'id' | 'day' | 'startTime' | 'endTime' | 'pos'>;

/**
 * Retain only item/Profile identities from the existing role-assignment reference for attendance preparation.
 * The builder uses proposed participants to enrich the same identity-keyed attendance map as registrations and saved assignments.
 * No role ID, actor control, capacity decision or persisted membership follows from this projection.
 */
export type AutoAssignmentMember = Pick<ActivityRoleAssignmentReference, 'itemId' | 'profileId'>;

/**
 * Choose whether conversion retains a saved recommendation row identity or creates canonical calculation memory.
 * saved keeps the existing row ID for review; memory normalizes references and omits that ID so allocation fingerprints do not depend on persistence identity.
 * The mode changes an input projection only and does not save, approve or delete recommendations.
 */
export type RecommendationIdentityMode = 'saved' | 'memory';

/**
 * Merge one complete Activity participant's registration attendance, committed work and configured roles in memory.
 * The stable key/Profile identity and name provenance survive source merging; assignment count and role Sets accumulate without duplicate displayed role names.
 * The participant summary owner later invokes the common requirement calculator and applies display ordering, while information filtering remains a later step.
 */
export interface ParticipantStatusAccumulator {
    participantKey: string;
    profileId?: string;
    name: string;
    nameIsFallback: boolean;
    arrivalDate?: string | null;
    departureDate?: string | null;
    assignedShifts: number;
    roleIds: Set<number>;
    roles: Set<string>;
}

/**
 * Retain complete canonical Activity workload and role analysis before viewer-specific presentation.
 * count and assignedShifts preserve the existing committed-work meanings; required/remaining/source come from the common saved requirement resolver.
 * Numeric role IDs and optional attendance remain internal calculation values, and optional nameIsFallback preserves display-name origin for localization.
 * The wire presenter separately stringifies role IDs, normalizes nullable attendance and qualifies disclosure.
 */
export interface ActivityParticipantSummary {
    participantKey: string;
    name: string;
    nameIsFallback?: boolean;
    count: number;
    assignedShifts: number;
    roles: string[];
    roleIds: number[];
    requiredShifts: number;
    remainingShifts: number;
    source: ParticipantRequirementResult['source'];
    attendanceDays: number;
    attendance?: Pick<ParticipantAttendance, 'arrivalDate' | 'departureDate'>;
    assignmentMode: ActivityAssignmentMode;
}

/**
 * Add the native creator's collected slot rows to its partial ActivityPlan input.
 * The existing collector validates and flattens its date-grouped form before creation; Partial<ActivitySlot> reflects that private persistence-facing projection.
 * It is not another generated creation request schema and does not bypass creation validation, ownership or transaction preparation.
 */
export type ActivitySlotCreationInput = {
    slots: Partial<ActivitySlot>[];
};

/**
 * Pair one existing slot identity with the requested numeric position for Activity reorder persistence.
 * The native controller/service retain their existing ordering operation and actual plan scope; this row contains no slot title or assignment data.
 * Supplying an identity/position pair does not establish permission or replace a versioned full-order comparison.
 */
export type ActivitySlotPosition = {
    slotId: string;
    pos: number;
};

/**
 * Execute one already selected Activity business operation captured by the versioned invariant-receipt adapter.
 * The zero-argument closure carries its route-owned IDs/body/actor and resolves without supplying another response body; rejection propagates to normal error delivery.
 * The adapter prepares its fixed acknowledgement before awaiting this callback and adds no transaction or automatic command replay.
 */
export type ActivityMutationExecution = () => Promise<void>;

/**
 * Track one identified participant while the pure fair allocator constructs tentative recommendations.
 * required comes from shared demand resolution; actualCount includes saved assignments plus retained approved ASSIGN proposals, and alternativeCount records base eligible-slot cardinality.
 * The allocator combines these values with pending indexes for deterministic scarcity/fairness choices without changing the supplied attendance or saved commitments.
 */
export interface ParticipantState {
    key: string;
    participant: ParticipantAttendance;
    required: number;
    actualCount: number;
    alternativeCount: number;
}

/**
 * Represent one tentative target/Profile-key choice inside the fair allocator's mutable pending indexes.
 * retained records affinity with an earlier pending pair rather than a committed or immovable decision.
 * An optional sourceSlotId marks a proposed move of saved work, preserving participant count while source occupancy is released in the projected model; final output becomes an ASSIGN or REASSIGN leg.
 */
export interface PendingAssignment {
    slotId: string;
    participantKey: string;
    retained: boolean;
    sourceSlotId?: string;
}

/**
 * Keep the selected participant state and target slot together for the allocator's next tentative addition.
 * Selection has already compared current deficit, feasibility and the ordered target score, but nothing has been persisted.
 * The pair feeds pending bookkeeping only; command admission and guarded recommendation storage remain outside the pure calculator.
 */
export type FairAssignmentChoice = {
    state: ParticipantState;
    slot: FairAssignmentSlot;
};

/**
 * Retain the fair allocator's five-part lexicographic target preference, with smaller values preferred.
 * Tuple order is eligible-participant scarcity, squared temporal-anchor distance, negative retained-pair affinity, attendance-boundary penalty and stable sorted slot index.
 * These calculation priorities select a tentative target and are distinct from permission strength, slot capacity or a saved ordering field.
 */
export type FairAssignmentTargetScore = [
    number,
    number,
    number,
    number,
    number
];

/**
 * Compare same-slot tentative ownership changes using the allocator's two-part fairness diagnostic.
 * The first component is maximum normalized deficit and the second is the sum of squared normalized deficits; a lower first value wins before the second breaks ties.
 * The metric changes no filled position or saved assignment and supplies no admission guarantee.
 */
export type FairAssignmentMetric = [
    number,
    number
];

/**
 * Extend the internal job view with numeric creation/update instants for process-local retention.
 * The coordinator stamps ISO and millisecond update evidence together, preserves active work and prunes terminal observations under its configured lifetime/order rules.
 * Numeric retention fields and private error text are excluded when the controller selects the generated public job projection.
 */
export interface RecommendationJobRecord extends RecommendationJobView {
    createdAtMs: number;
    updatedAtMs: number;
    /** First enqueue owns these private callbacks until terminal settlement; coalescing never replaces them. */
    executionScope?: RecommendationJobExecutionScope;
}

/** Current normalized workflows include actual Event registrations and committed local assignees. */
export type ActivityRecommendationPopulation = 'registered-and-committed';

/** Immutable invocation callbacks recheck original Session/current authority at both reads and actual persistence. */
export type RecommendationJobExecutionScope = Readonly<Pick<RecommendationJobCoordinatorOptions, 'loadContext' | 'persist'>>;

/** Observe the initiating Activity transaction's actual completion before queued work rechecks current admission. */
export type ActivityRecommendationEntryCompletion = () => Promise<boolean>;

/** Same-manager canonical preparation defers process publication and uses actual registrants plus committed assignees; no viewer authority is inferred. */
export interface ActivityRecommendationWorkspacePreparation {
    manager: EntityManager;
    /** Project complete warning facts on this same snapshot; the legacy presenter is never the normalized fallback. */
    presentWarnings: (warnings: RecommendationWarningResult[]) => Promise<RecommendationWarningResult[]>;
}

/** Invocation-local protected-information projection, consumed only while its original Activity snapshot remains held. */
export interface PermissionActivityRecommendationVisibility {
    /** General output limitation only; it carries no hidden identity, count or fallback value. */
    informationLimited: () => boolean;
    /** Qualify the actual person in this exact slot context, or an independently visible candidate when no slot is supplied. */
    mayDisplay: (profileId: string | null | undefined, slotId?: string | null) => boolean;
    /** Event attendance is independent of participant names and ordinary Event-page entry. */
    mayDisplayAttendance: (profileId: string | null | undefined) => boolean;
    /** Project complete warning results after their canonical overlap digest has already been calculated. */
    projectWarnings: (warnings: RecommendationWarningResult[]) => Promise<RecommendationWarningResult[]>;
}

/** Existing Apply's normalized caller supplies current source projection and actual predeclared FK containment, never a legacy grant bundle. */
export interface ActivityRecommendationApplicationPreparation {
    presentWarnings: (warnings: RecommendationWarningResult[]) => Promise<RecommendationWarningResult[]>;
    requireProfileReferences: (profileIds: readonly string[]) => void;
}

/** Read-only review shares the same actual normalized warning projector without any FK-write callback. */
export type ActivityRecommendationWarningPreparation = Pick<ActivityRecommendationWorkspacePreparation, 'presentWarnings'>;

/** Exact persisted cohorts potentially reinserted by full review, or used by assignment-addition writes without replacement. */
export type ActivityRecommendationProfileWriteScope = 'retained-history' | 'assignment-additions';

/**
 * Retain a computed recommendation array and absolute expiry for one context-fingerprint cache entry.
 * The coordinator inserts it only after successful persistence and can reuse calculation output while still rereading context and invoking the existing guarded writer.
 * This cache is process-local; it is neither a durable job nor permission evidence, and reuse does not bypass freshness checks.
 */
export interface CachedRecommendationResult {
    recommendations: RecommendationInput[];
    expiresAt: number;
}

/**
 * Hold the native promise-settlement callbacks for one executor request ID.
 * The executor registers them before dispatch. Ordinary replies and failed dispatch remove their matching entry before settlement.
 * Bulk failure instead rejects the captured worker's outstanding requests before clearing its pending collection and worker reference.
 * These callbacks own calculation delivery only; job status, input freshness and recommendation persistence remain with the coordinator/feature.
 */
export type RecommendationWorkerPending = {

    /**
     * Resolve this registered executor request with the supplied computed recommendation array.
     * The matching worker/request handler removes its pending entry before invoking this callback, preventing duplicate settlement.
     * Resolution reports calculation delivery only and performs no freshness check, public response projection or persistence.
     */
    resolve: (recommendations: RecommendationInput[]) => void;

    /**
     * Reject this registered executor request with the supplied Error after a failed computation reply, dispatch failure or matching worker failure/exit.
     * Ordinary reply/dispatch handling removes this entry first; bulk worker failure invokes pending rejections before clearing the collection and reference.
     * Job classification and guarded persistence remain with the awaiting coordinator/feature.
     */
    reject: (error: Error) => void;
};

/**
 * Correlate a worker's plain calculation result or diagnostic with its parent request ID.
 * The executor rejects a nonempty error string and otherwise resolves the supplied recommendations or its existing empty-array fallback.
 * Optional fields preserve the actual untagged envelope; this type adds no runtime message validator, persistence outcome or job authorization.
 */
export type RecommendationWorkerReply = {
    requestId: number;
    recommendations?: RecommendationInput[];
    error?: string;
};

/**
 * Return the coordinator's retained internal job view and whether enqueue reused an active plan entry.
 * coalesced distinguishes that reuse from a newly published queued record without exposing cached calculation inputs.
 * The controller still selects public job fields before delivery, so this private receipt is not itself the generated HTTP response.
 */
export type RecommendationJobReceipt = {
    job: RecommendationJobView;
    coalesced: boolean;
};

/**
 * Select the optional private reason field inspected when a recommendation write rejects.
 * Only the actual trusted APIError/409 branch with the known context-change marker is classified as stale by the coordinator; other failures keep their existing FAILED interpretation.
 * This projection is not a public cancellation request and does not stop a worker or replay its calculation.
 */
export type RecommendationCancellation = {
    reason?: string;
};

/**
 * Name the job-ID/record tuple returned by the coordinator's observation Map iterator.
 * Pruning inspects the oldest entry and removes terminal observations while an active oldest entry stops size eviction.
 * Tuple order preserves native Map iteration; no new registry, persistent queue or hard cap on active work is introduced.
 */
export type RecommendationJobEntry = [
    string,
    RecommendationJobRecord
];

/**
 * Require the subject and resolved operation needed to submit one recommendation batch leg.
 * Reuse the canonical private recommendation fields, then require profileId and operation where a preview may leave them unspecified.
 * The batch collector supplies defaults before this boundary; command logic still validates source/target scope, paired moves and actual participant eligibility.
 */
export interface RecommendationBatchEntry extends Pick<RecommendationInput,
    'id' | 'itemId' | 'profileId' | 'status' | 'operation' | 'sourceItemId' | 'manual'> {
    profileId: string;
    operation: RecommendationOperation;
}

/**
 * Collect the already normalized recommendation legs consumed by whole-review Save/application preparation.
 * Each row has the explicit Profile/operation required by RecommendationBatchEntry while retaining optional saved identity and source/manual evidence.
 * This private collection does not replace the generated request validator, resolve swaps by itself or authorize the resulting assignment changes.
 */
export interface RecommendationBatchInput {
    recommendations: RecommendationBatchEntry[];
}

/**
 * Select only target, optional Profile/status/operation and optional source reference for warning-candidate preparation.
 * The projection reuses RecommendationInput's generated-derived fields while excluding saved identity, private hidden state and unrelated review metadata.
 * The feature resolves defaults and validates candidate scope before computing warnings or permitting persistence.
 */
export type RecommendationCandidateInput = Pick<RecommendationInput, 'itemId' | 'profileId' | 'status' | 'operation' | 'sourceItemId'>;

/**
 * Select the optional Profile reference accepted by assignment-warning target resolution.
 * Self previews can use the captured actor, while organizer targeting remains subject to the existing feature grant and source checks.
 * This narrow private input does not make a submitted Profile identity authoritative or expose the rest of a recommendation.
 */
export type RecommendationProfileReference = Pick<RecommendationInput, 'profileId'>;

/**
 * Choose whether recommendation normalization preserves supplied reference spelling or canonicalizes UUID references.
 * Canonical memory supports stable allocation/fingerprint keys; preserved references retain the existing caller/persistence projection.
 * The mode supplies no identity lookup, containment check or treatment of opaque comparison-token text.
 */
export type RecommendationReferenceMode = 'preserve' | 'canonical';

/**
 * Post one captured fair-calculation context under the executor's local request ID.
 * The worker invokes the existing pure allocator and replies through that same ID; it receives no manager, HTTP response or permission-admission operation.
 * Parent coordinator/feature owners retain fresh input comparison, guarded persistence and public job presentation.
 */
export interface RecommendationWorkerRequest {
    requestId: number;
    context: FairAssignmentContext;
}

/**
 * Select an offered slot role's exact name and quota from the canonical private capacity row for self-assignment checks.
 * The actual lookup supplies this projection after resolving plan/slot scope; the self-assignment owner checks positive quotas and existing-role retry exemptions.
 * This read projection is distinct from the generated plan-role creation input, whose description/default fields serve another operation.
 */
export type ActivityRoleInput = Pick<ActivityRoleCapacityRow, 'name' | 'maxQty'>;

/**
 * Select joining or leaving when the shared self-assignment owner applies its existing rules.
 * Removal retains its early exit after actual plan/slot and optional role validation; joining additionally checks current registration and capacity constraints.
 * The discriminator is derived from the admitted command intent rather than from an acting Profile supplied by the client.
 */
export type ActivitySelfAssignmentOperation = 'assign' | 'unassign';

/**
 * Describe a feature-selected item/Profile/role link passed to Activity assignment persistence.
 * The item and Profile use their actual string identities while roleId is the numeric configured role key.
 * Business owners validate plan scope, eligibility and quota before constructing these rows; the shape itself supplies no grant or alternate writer.
 */
export type ActivityRoleAssignmentReference = {
    itemId: string;
    profileId: string;
    roleId: number;
};

/**
 * Pair a numeric existing assignment handle with a numeric configured role for role-link replacement.
 * The locked feature operation verifies assignment membership and selected role scope/counts before DBAL receives the resulting rows.
 * These identifiers do not represent a public participant projection or allow a role on another plan.
 */
export type ActivityAssignmentRoleReference = {
    assignmentId: number;
    roleId: number;
};

/**
 * Name the private textual COUNT projection returned by existing Activity aggregate queries.
 * The consuming service converts its count into the appropriate numeric result and retains the query's real plan/relationship scope.
 * This database-facing row is not a copied public counter contract or a calculation from visible participant names.
 */
export type ActivityCountString = {
    count: string;
};

/**
 * Group numeric configured role identities under the stable participant key used by Activity analysis.
 * The participant-summary owner enriches already known identities with these IDs/titles; a role row cannot manufacture another participant.
 * The projection carries no display ordering, attendance admission or independent requirement total.
 */
export type ActivityParticipantRoleIds = {
    participantKey: string;
    roleIds: number[];
};

/**
 * Retain the raw slot/role/count scalars used when joining configured role quotas to aggregate occupancy.
 * The service canonicalizes the slot key, stringifies the role key and converts assignedQty from the database-facing count representation.
 * Counts remain complete and independent of holder-name disclosure; this row performs no role-capacity policy or assignment mutation.
 */
export type ActivityAssignedQuantityRow = {
    slotId: string;
    roleId: string;
    assignedQty: string;
};

/**
 * Project one configured offered role with numeric identity, exact name, configured quota and complete assigned quantity.
 * Activity reads, requirement preparation and role selection reuse these values after DBAL has joined the actual slot/role counts.
 * Field subsets such as ActivityRoleInput reference this owner instead of copying its shape; admission and interpretation of a quota remain with the consuming feature.
 */
export type ActivityRoleCapacityRow = {
    id: number;
    name: string;
    maxQty: number;
    assignedQty: number;
};

/**
 * Retain one projected committed Activity assignment with its numeric handle, Profile identity, display name and role-title array.
 * projectActivityAssignees derives these values from the loaded canonical assignment source while preserving row and role order.
 * Consumers separately decide whether handles, identities or names may be disclosed and never derive occupancy solely from a filtered displayed list.
 */
export type SlotAssignee = {
    id: number;
    profileId: string;
    name: string;
    roles: string[];
};

/**
 * Group canonical projected assignees by the shared UUID-aware slot key.
 * Workload, warning and print consumers reuse the same committed-assignment projection without another query or role parser.
 * The map is private source data; a key or complete array does not establish participant visibility or permission to remove an assignment.
 */
export type SlotAssignmentMap = Record<string, SlotAssignee[]>;

/**
 * Add required complete occupancy, projected assignees and configured role labels to a loaded ActivitySlot for the existing print path.
 * The admitted print owner supplies this richer private row before calendar grouping and template rendering.
 * Read-limited export uses a separate narrowed slot contract so source entities and denied fields need not reach its template.
 */
export type ActivityPrintSlot = ActivitySlot & {
    assignedCount: number;
    assignees: SlotAssignee[];
    roles: {id: number; name: string}[];
};

/**
 * Group caller-selected print rows under one UTC civil-day label.
 * dayIndex is the Monday-based weekday index from zero through six, not a running index from the plan start.
 * The generic slot parameter preserves either the existing complete print row or the separately narrowed export row without changing calendar enumeration.
 */
export interface ActivityPrintDay<Slot = ActivityPrintSlot> {
    date: string;
    dayIndex: number;
    slots: Slot[];
}

/**
 * Collect the printed days belonging to one Monday-based civil-week group.
 * start is that group's shared week key; days retain only the actual selected calendar window and their supplied slot rows.
 * This grouping does not expand the plan range, reload assignments or change print-row disclosure.
 */
export interface ActivityPrintWeek<Slot = ActivityPrintSlot> {
    start: string;
    days: ActivityPrintDay<Slot>[];
}

/**
 * Expose the complete assigned count and optional capacity needed by print-calendar counters.
 * The calendar counts a zero assignedCount as empty and delegates open-state interpretation to the shared capacity owner.
 * Readonly access prevents this counter projection from rewriting rows; visible assignee-name cardinality is not an occupancy substitute.
 */
export interface ActivityPrintOccupancy {
    readonly assignedCount: number;
    readonly maxAssignees?: number | null;
}

/**
 * Resolve the already prepared print rows for the supplied UTC civil-day key.
 * The calendar invokes this synchronous callback for its bounded days and preserves returned row order; a thrown source/preparation failure propagates.
 * Actual print callers select complete or admitted narrowed rows before this callback, independently of counter calculation and template rendering.
 */
export type ActivityPrintDaySlots<Slot> = (day: string) => Slot[];

/**
 * Return the same selected print rows as flat days and Monday-week groups together with complete slot/open/empty counts.
 * The counters reuse each row's canonical occupancy rather than counting only visible names.
 * Readonly properties retain renderer-facing collection references; they do not freeze the arrays or rows or create another source reader/calendar algorithm.
 */
export interface ActivityPrintCalendar<Slot> {
    readonly days: ActivityPrintDay<Slot>[];
    readonly weeks: ActivityPrintWeek<Slot>[];
    readonly counters: {readonly slots: number; readonly open: number; readonly empty: number};
}

/**
 * Select only admitted schedule/time/capacity fields and permitted assignee name/role values for read-limited export.
 * Complete assignedCount and explicit hiddenParticipantCount preserve occupancy/omission facts independently of the visible rows.
 * No slot/Profile/assignment handle, owner relation, permission matrix or raw source entity is part of this template input.
 */
export type PermissionActivityPrintSlot = Pick<import('./PermissionTypes').PermissionActivitySlotContent,
    'title' | 'description' | 'startTime' | 'endTime' | 'maxAssignees' | 'assignedCount'> & {
    readonly assignees: readonly Pick<import('./PermissionTypes').PermissionActivityParticipant, 'name' | 'roles'>[];
    readonly hiddenParticipantCount: number;
};

/**
 * Compose the existing print renderer's read-limited plan, bounded calendar and optional shared-text input.
 * The plan projection reuses admitted title/date/description fields; optional text remains genuinely omitted when unavailable, and generatedAt records preparation time.
 * The inherited calendar keeps canonical occupancy while all ORM/source identities and denied information families remain outside this renderer contract.
 */
export interface PermissionActivityPrintData extends ActivityPrintCalendar<PermissionActivityPrintSlot> {
    readonly plan: Pick<import('./PermissionTypes').PermissionActivityContent, 'title' | 'startDate' | 'endDate' | 'description'>;
    readonly window: import('../shared/CivilDateTypes').CivilDateWindow;
    readonly textFields?: readonly Pick<import('./PermissionTypes').PermissionActivityTextField, 'title' | 'text'>[];
    readonly generatedAt: string;
}

/**
 * Prepare the new Activity root's completion evidence using its freshly created ID before the existing creation transaction commits.
 * The synchronous callback returns no value; versioned callers can validate/capture their result while a thrown preparation failure can still reject that write scope.
 * It adds no postcommit read, Session adoption, source lookup or second creation operation.
 */
export type ActivityCreationCompletion = (id: string) => void;

/**
 * Name the generated Activity root-property patch fields for the existing sparse property operation.
 * Omitted title/description/date fields retain saved values; the canonical wire owner now supplies the same optional/nullability shape to server and browser typing.
 * Feature normalization, field authority, current date/slot checks and locked persistence still enforce their existing runtime rules beyond this declaration.
 */
export type ActivityPropertyPatch = ActivityMetadataPatchContract;

/**
 * Capture the plan's expected Event relationship and civil-date window for a reviewed recommendation write.
 * eventId:null represents a standalone plan; the shared feature guard compares these original values again after acquiring current context locks.
 * This evidence is private calculation/write scope, not a public comparison token, actor grant or permission to reuse a stale source.
 */
export interface ActivityRecommendationContext {
    eventId: string | null;
    startDate: string;
    endDate: string;
}

/**
 * Extend captured relationship/dates with optional calculation-fingerprint and in-process invalidation checks.
 * The guarded writer rechecks supplied evidence under its existing locks before replacing recommendations; the coordinator's callback can detect an invalidation even if values later return.
 * These optional checks retain direct callers' established behavior when absent and introduce no revision counter or alternate transaction engine.
 */
export interface ActivityRecommendationPersistenceContext extends ActivityRecommendationContext {

    /**
     * Return whether the coordinator's captured job record has avoided retained invalidation while calculation or lock acquisition waited.
     * The feature evaluates this optional predicate under its current root/context locks; false rejects stale work even after an intervening relationship returns to its prior value.
     * True supplies only this in-process invalidation fact, leaving relationship, dates, fingerprint and write admission as separate checks.
     */
    isCurrent?: () => boolean;

    /** Compare every calculation input again after the event/plan locks have been acquired. */
    inputFingerprint?: string;
}

/**
 * Describe one explicit assignment leg ready for the reviewed batch's locked scope/capacity checks.
 * Target item, real Profile and canonical operation are required; optional sourceItemId supplies the distinct saved source for REASSIGN.
 * Paired swaps become ordinary operation legs before this boundary. The private shape neither performs that expansion nor proves current membership, participant eligibility or quota.
 */
export interface ActivityRecommendationOperationInput {
    itemId: string;
    profileId: string;
    operation: RecommendationOperation;
    sourceItemId?: string | null;
}

/**
 * Reuse the generated recommendation input while preserving the allocation engine's private optional/nullable Profile and hidden evidence.
 * In-memory candidates can remain unresolved before submission; persistence and generated wire admission still require their actual subject.
 * The private hidden field is calculation/review evidence, so controllers project public results rather than spreading this entire value into HTTP responses.
 */
export type RecommendationInput = Omit<ActivityRecommendationInputContract, 'profileId'> & {

    /** In-memory candidates may lack a persisted Profile; wire submission still requires its generated subject. */
    profileId?: ActivityRecommendationInputContract['profileId'] | null;

    /** Hidden proposals are private calculation evidence and never enter the API input. */
    hidden?: boolean;
};

/**
 * Name the shared warning-detail commitment used by overlap, attendance and temporal-allocation calculations.
 * Actual source adapters supply saved slot/day/time and optional provenance; linked-plan commitments constrain availability without satisfying the current plan's required work.
 * The API-derived shape is reused internally, while controllers still redact foreign-plan information before public delivery.
 */
export type AssignmentCandidate = ActivityWarningDetailContract;

/**
 * Retain sibling-plan identities/modes/date windows and complete participant-keyed commitments from the current Event context.
 * Saved assignments and active sibling proposals constrain warning/allocation availability, independently of the current plan's shift count.
 * These private source facts are not a disclosed sibling roster; later presentation applies its own information qualification.
 */
export interface ActivityLinkedPlanContext {
    plans: Array<{id: string; assignmentMode: ActivityAssignmentMode; startDate: string; endDate: string}>;
    commitments: Record<string, AssignmentCandidate[]>;
}

/**
 * Select the authored Activity warning identity from the shared warning contract.
 * Availability, overlap, capacity and review consumers use the same vocabulary without maintaining another enum.
 * The warning's type alone does not decide blocking, confirmation, privacy or whether a command may proceed.
 */
export type AssignmentWarningType = ActivityWarningContract['type'];

/**
 * Name the authored warning detail shape shared by calculation and public projection.
 * Internal calculations may attach complete collision provenance before the controller filters foreign/hidden fields and builds a permitted response.
 * Sharing the declaration prevents transport drift but does not make an internally populated warning automatically safe to disclose.
 */
export type AssignmentWarning = ActivityWarningContract;

/**
 * Associate one private recommendation candidate with the warnings computed for that exact leg.
 * Full inputs can carry unresolved/hidden server evidence before current presentation removes unavailable details.
 * Grouping warnings this way changes no recommendation status or assignment and remains distinct from the generated public review envelope.
 */
export interface RecommendationWarningResult {
    recommendation: RecommendationInput;
    warnings: AssignmentWarning[];
}

/**
 * Select the authored optional application-result vocabulary for the independent follow-up suggestion refresh.
 * Application may already be committed when this not-required/complete/failed outcome is chosen.
 * The alias reports refresh completion without allowing its failure to replay or reinterpret the preceding assignment operation.
 */
export type RecommendationGenerationOutcome = NonNullable<ActivityRecommendationApplyResultContract['generationOutcome']>;

/**
 * Retain the existing assignment application's acknowledgement, applied/skipped counts and per-leg warnings.
 * The feature constructs this result at its established write/preparation boundary; warnings retain their private candidate association until public projection.
 * No follow-up generation verdict belongs here, so later refresh failure cannot replace this committed application evidence.
 */
export interface RecommendationApplicationSummary {
    message: string;
    applied: number;
    skipped: number;
    warnings: RecommendationWarningResult[];
}

/**
 * Add the separately observed recommendation-refresh outcome to an already completed application summary.
 * The shared feature invokes its existing follow-up after assignment application and reports that outcome independently.
 * This extension creates no second application attempt, rollback of committed work or new generated response schema.
 */
export interface RecommendationApplicationResult extends RecommendationApplicationSummary {
    generationOutcome: RecommendationGenerationOutcome;
}

/**
 * Name the authored single-assignment warning preview used by Activity's admitted manual-target read.
 * The shared API contract owns its warnings and optional opaque overlap confirmation for server and browser consumers.
 * The feature computes the digest over full collisions before redacting foreign/hidden warning details.
 * This alias retains current plan/participant/overlap checks and grants no authority to accept later conflicts.
 */
export type AssignmentWarningPreview = ActivityWarningPreviewContract;

/**
 * Return per-leg warning results and optional shared overlap confirmation for an entire tentative recommendation review.
 * The private candidate associations preserve operation/source pairing while the feature calculates full collisions and then qualifies public details.
 * The preview persists no review, approves no assignment and cannot substitute for current locked comparison at application.
 */
export interface RecommendationWarningPreview {
    warnings: RecommendationWarningResult[];
    overlapConfirmation?: string;
}

/**
 * Select the stored plan settings needed while preparing a complete allocation context.
 * The ORM-owned mode, rounding, date and attendance/overfill settings retain their saved types; optional Event identity and external-assignee policy preserve private context compatibility.
 * The feature captures these values before calculation and compares relevant freshness again before persistence.
 */
interface AutoAssignmentPlan
    extends Pick<
        ActivityPlan,
        |
        "assignmentMode"
        | "generalRequiredShifts"
        | "roundingMode"
        | "startDate"
        | "endDate"
        | "allowOverfillAfterFull"
        | "allowArrivalDayEvening"
        | "allowDepartureDayMorning"
    > {

    /** Include relationship identity even when two events happen to have identical participants. */
    eventId?: string | null;
    allowExternalAssignees?: boolean;
}

/**
 * Add optional known occupancy to the loaded ActivitySlot accepted by allocation preparation.
 * The allocator can preserve complete source occupancy independently of the participant commitments visible in a particular calculation map.
 * This private row retains actual slot structure; it is neither a new public schedule shape nor an instruction to persist assignedCount.
 */
export interface AutoAssignmentSlot extends ActivitySlot {
    assignedCount?: number;
}

/**
 * Gather the complete feature-loaded plan, schedule, participants, requirement rows and existing commitments for allocation.
 * Optional recommendation memory preserves review history, while linked-plan commitments constrain availability without contributing current-plan workload.
 * The coordinator/worker consume captured values, and the feature retains source coherence, input fingerprinting, current locks and guarded recommendation persistence.
 */
export interface AutoAssignmentContext {
    plan: AutoAssignmentPlan;
    slots: AutoAssignmentSlot[];
    participants: ParticipantAttendance[];
    roleRequirements: ActivityPlanRequirement[];
    overrides: ActivityPlanRequirementOverride[];
    stayRequirements: ActivityPlanStayRequirement[];
    existingAssignments: Record<string, AssignmentCandidate[]>;
    existingRecommendations?: RecommendationInput[];

    /** Availability only: these shifts belong to other plans and cannot satisfy local requirements. */
    linkedPlans?: ActivityLinkedPlanContext;
}

/**
 * Report whether a day falls inside supplied attendance and which boundary explains the result.
 * before/after reject outside days; an admitted arrival/departure match is distinguished for later time-of-day policy, with arrival precedence on a same-day stay.
 * This pure day classification contains no slot overlap, role eligibility or participant authorization verdict.
 */

export interface AttendanceCheck {
    allowed: boolean;
    boundary?: "arrival" | "departure" | "before" | "after";
}

/**
 * Supply the existing optional arrival-evening and departure-morning switches used by warning/allocation analysis.
 * Availability combines them with its established true defaults and interprets actual start time or the slot's missing-time fallback flags.
 * The policy carries no attendance dates, source admission or permission to bypass a current overlap/capacity check.
 */
export interface AttendancePolicy {
    allowArrivalDayEvening?: boolean;
    allowDepartureDayMorning?: boolean;
}

/**
 * Provide the pure allocator's slot identity/day, optional time/position and capacity/occupancy evidence.
 * Boundary flags retain the existing missing-time attendance interpretation, while stable position and identity support deterministic ordering.
 * The calculator selects tentative targets from these values; actual slot ownership, named-role policy and persisted assignment writes remain outside this contract.
 */
export interface FairAssignmentSlot {
    id: string;
    day: string;
    startTime?: string | null;
    endTime?: string | null;
    pos?: number | null;
    isArrivalEvening?: boolean | null;
    isDepartureMorning?: boolean | null;
    maxAssignees?: number | null;
    assignedCount?: number;
}

/**
 * Adapt the complete allocation context to the pure fair calculator's plan and slot requirements.
 * The shared RequirementPlanInput and existing AttendancePolicy own common plan fields; optional overfill is the additional private fairness policy.
 * Other participant/configuration/commitment collections derive from AutoAssignmentContext unchanged, preserving one definition while the calculator remains separate from database/actor operations.
 */
export interface FairAssignmentContext extends Omit<AutoAssignmentContext, 'plan' | 'slots'> {
    plan: RequirementPlanInput & AttendancePolicy & {allowOverfillAfterFull?: boolean};
    slots: FairAssignmentSlot[];
}

/**
 * Name the generated recommendation-job observation vocabulary for the private coordinator as well as public polling.
 * Queueing, running and terminal updates use the same API-owned identities without copying their union.
 * The type records an in-process state name only; it does not persist a job or decide transition/freshness rules.
 */
export type RecommendationJobStatus = ActivityRecommendationJobContract['status'];

/**
 * Extend the generated public job observation with the coordinator's optional private diagnostic text.
 * The controller explicitly selects public identity/status/time/count fields before HTTP delivery and excludes error.
 * Numeric retention instants remain a separate record extension; no browser message or extra wire property is inferred from the internal diagnostic.
 */
export interface RecommendationJobView extends ActivityRecommendationJobContract {

    /** Internal worker/persistence failure detail retained for server-side coordination, excluded by the API whitelist. */
    error?: string;
}

/**
 * Inject the actual context reader, optional calculator and guarded recommendation writer into one process-local coordinator.
 * Queue/cache limits and TTL override its existing defaults verbatim; construction does not validate them or start source/worker/persistence work.
 * These callbacks keep calculation scheduling separate from admitted feature semantics and actual database writes.
 */
export interface RecommendationJobCoordinatorOptions {

    /**
     * Load the supplied admitted plan key's current complete allocation context.
     * The coordinator calls this before calculation/cache lookup and again before persistence to compare actual fingerprints; the feature reader retains source coherence and generation eligibility.
     * A rejected read enters existing job failure/stale classification without creating another context, database writer or automatic retry.
     */
    loadContext: (planId: string) => Promise<AutoAssignmentContext>;

    /**
     * Calculate recommendations from the supplied captured complete context using an optional caller-selected executor.
     * The default uses the existing worker executor, while an override retains the same asynchronous result contract.
     * This hook writes no job/recommendation state by itself; the coordinator still rereads context and invokes the actual guarded writer before completion.
     */
    execute?: (context: AutoAssignmentContext) => Promise<RecommendationInput[]>;

    /**
     * Persist the supplied calculated rows for planId through the feature's existing guarded recommendation writer.
     * expected carries original relationship/dates, fingerprint and optional live invalidation predicate for repeated comparison under current locks.
     * Resolve only when that operation finishes; rejection retains the coordinator's stale/failed distinction and adds no automatic assignment replay or postcommit reinterpretation.
     */
    persist: (planId: string, recommendations: RecommendationInput[], expected: ActivityRecommendationPersistenceContext) => Promise<void>;
    maxQueueSize?: number;
    maxCachedJobs?: number;
    cacheTtlMs?: number;
}

/**
 * Collect the slot/candidate inputs and optional commitment, attendance, capacity and policy maps used by recommendation warning analysis.
 * Local existing assignments and linked assignments retain different count/availability roles, while allowOverfill and attendancePolicy supply existing feature choices.
 * The pure warning owner evaluates supplied evidence without reading storage, changing review status or deciding which private details may be disclosed.
 */

export interface RecommendationWarningOptions {
    slots: ActivitySlot[];
    recommendations: RecommendationInput[];
    existingAssignments?: Record<string, AssignmentCandidate[]>;
    linkedAssignments?: Record<string, AssignmentCandidate[]>;
    participantAttendance?: Record<string, ParticipantAttendance>;
    slotCapacities?: Record<string, number>;
    allowOverfill?: boolean;
    attendancePolicy?: AttendancePolicy;
}

/**
 * Select the common day/time/position portion of the canonical fair-slot input for Activity ordering and overlap helpers.
 * Missing or nullable times remain unknown; the helper's existing rounded-minute decoder and position fallback decide comparisons.
 * This projection creates no second timebox shape and does not validate chronology, infer an overnight interval or establish assignment eligibility.
 */
export type SlotTimeboxCandidate = Pick<FairAssignmentSlot, 'day' | 'startTime' | 'endTime' | 'pos'>;

/**
 * Retain independently decoded nullable start/end minute coordinates for one supplied Activity slot.
 * The shared decoder rounds seconds to minutes; absent or nonmatching values remain null instead of becoming midnight.
 * Overlap callers retain their strict endpoint/valid-chronology policy, and this value does not rewrite saved times.
 */
export interface SlotTimebox {
    startMinutes: number | null;
    endMinutes: number | null;
}

/**
 * Select the optional stored plan settings accepted by the existing requirement replacement writer.
 * Partial preserves omission as keep-saved behavior; mode/count/rounding/deadline and policy field types remain owned by ActivityPlan.
 * The feature validates settings and current eligibility before DBAL applies supplied fields, with no independent defaults or permission checks in this type.
 */

export type PlanRequirementSettings = Partial<Pick<
    ActivityPlan,
    |
    "assignmentMode"
    | "generalRequiredShifts"
    | "roundingMode"
    | "bindingDeadline"
    | "allowOverfillAfterFull"
    | "allowExternalAssignees"
    | "allowArrivalDayEvening"
    | "allowDepartureDayMorning"
>>;

/**
 * Combine request-decoded optional settings with the requirement collections supplied to the locked Rules operation.
 * bindingDeadline accepts its existing string/Date/null input before stored conversion; role, duration and override rows reuse shared numeric calculation contracts.
 * The owning collector/feature decides validation, retained overrides, duration replacement scope and persistence rather than this declaration creating another wire schema.
 */
export interface ActivityRequirementUpdate extends Omit<PlanRequirementSettings, 'bindingDeadline'> {
    bindingDeadline?: string | Date | null;
    roleRequirements: RoleRequirementInput[];
    stayRequirements: StayRequirementInput[];
    overrides: RequirementOverrideInput[];
}

/** Select the existing two nonpersonal requirement sections; private override rows are a separate operation. */
export type ActivityNonpersonalRequirementSection = Exclude<RequirementPageSection, 'overrides'>;

/** Reuse existing input fields for the prepared five-field nonpersonal workload editor. */
export type ActivityNonpersonalRequirementInput = Pick<ActivityRequirementsInputContract,
    'assignmentMode' | 'generalRequiredShifts' | 'roundingMode' | 'roleRequirements' | 'stayRequirements'>;

/** Pass the normalized numeric row identities to the existing requirement validation and persistence. */
export type ActivityNonpersonalRequirementUpdate = Pick<ActivityRequirementUpdate, keyof ActivityNonpersonalRequirementInput>;

/** Expose only nonpersonal saved values and necessary role titles, with comparison available for a complete editable view. */
export interface ActivityPermissionRequirementsBaseline {
    values: ActivityNonpersonalRequirementInput;
    plan: Pick<ActivityRequirementsContract['plan'], 'id' | 'startDate' | 'endDate'>;
    roles: Pick<ActivityRequirementsContract['allRoles'][number], 'id' | 'title'>[];
    paging?: NonNullable<ActivityRequirementsContract['paging']> & {section: ActivityNonpersonalRequirementSection};
    editToken?: string;
}

/**
 * Retain the selected stored plan settings and its loaded role, personal-override and current-duration collections.
 * The DBAL reader checks role scope, selects only its established plan fields and bounds stay rows to the current plan length when requested.
 * Feature callers choose whether duration rows are needed and must not treat an omitted/read-only page collection as complete writable analysis input.
 */
export interface RequirementConfiguration {
    plan: Pick<
        ActivityPlan,
        | "id"
        | "assignmentMode"
        | "generalRequiredShifts"
        | "roundingMode"
        | "startDate"
        | "endDate"
        | "bindingDeadline"
        | "allowOverfillAfterFull"
        | "allowExternalAssignees"
        | "allowArrivalDayEvening"
        | "allowDepartureDayMorning"
    >;
    roleRequirements: ActivityPlanRequirement[];
    overrides: ActivityPlanRequirementOverride[];
    stayRequirements: ActivityPlanStayRequirement[];
}

/**
 * Pass already loaded plan/configuration, committed assignments, slots and per-slot numeric role quotas into asynchronous requirement preparation.
 * The existing operation keeps its initial read set and explicitly supplies its manager instead of forcing another configuration/source read.
 * These private inputs preserve complete calculation facts and carry no public participant projection or independent authorization.
 */
export interface ActivityRequirementPreparationInputs {
    plan: ActivityPlan;
    configuration: RequirementConfiguration;
    assignments: Record<string, AssignmentCandidate[]>;
    slots: ActivitySlot[];
    slotRoles: Record<string, {id: number; maxQty: number; assignedQty: number}[]>;
}

/**
 * Name the authored recommendation review status used by saved rows, memory and public input.
 * The generated vocabulary remains the single owner while feature operations decide which current statuses may be replaced or applied.
 * A status value alone does not approve a batch, release a source assignment or grant participant access.
 */
export type RecommendationStatus = ActivityRecommendationStatusContract;

/**
 * Name the authored assignment-leg operation used by review, warning and application owners.
 * The generated vocabulary covers actual persisted/submitted legs; a manual UI swap is expanded into those legs before this boundary.
 * The alias supplies no source/target validation or independent assignment implementation.
 */
export type RecommendationOperation = ActivityRecommendationOperationContract;

/**
 * Select the finite existing Activity operations served by the invariant changed:true acknowledgement adapter.
 * This is a deliberate transport binding list spanning the actual defaults/requirements, schedule, administration, header and lifecycle hooks.
 * Each operation still uses generated request/result definitions and the same feature command; membership in this list adds no command grant or transaction guarantee.
 */
export type ActivitySimpleMutationOperation = 'updateActivityDefaults'
    | 'updateActivityRequirements'
    | 'setActivityAutomaticArchival'
    | 'addActivityTextField'
    | 'addActivityAdmin'
    | 'updateActivityAdmin'
    | 'deleteActivityAdmin'
    | 'uploadActivityHeader'
    | 'deleteActivityHeader'
    | 'archiveActivityPlan'
    | 'restoreActivityPlan'
    | 'deleteActivityPlan'
    | 'addActivitySlot'
    | 'updateActivitySlot'
    | 'deleteActivitySlot'
    | 'updateActivityOrder'
    | 'setActivityAssignment'
    | 'removeActivityAssignment'
    | 'addActivityRole'
    | 'updateActivityRoleAssignments'
    | 'updateActivityTextField'
    | 'deleteActivityTextField';

/**
 * Carry the captured versioned actor, optional field-comparison token and optional metadata preparation callback into the existing sparse property transaction.
 * The feature rechecks current field grants and reviewed values under its plan/context locks, then prepares its result before commit.
 * Direct callers omit this context and retain their existing path; it introduces no second actor capture, generic transaction or postcommit recovery read.
 */
export interface ActivityPropertyTransportContext {
    session: SessionLike;
    token?: string;

    /**
     * Consume the supplied admitted ActivityMetadata result synchronously at the existing locked property's completion point.
     * The versioned adapter can validate/capture its reply while a thrown preparation failure still rejects this transaction; no returned asynchronous work is awaited through this void hook.
     * The feature owns the current projection and persistence, while this optional shared callback type adds no postcommit read or command replay.
     */
    prepare?: ApiCommandPreparation<ActivityMetadataContract>;
}

/**
 * Recheck captured transport/method constraints using the supplied manager, current locked plan and actual locked slot.
 * The shared slot/assignment owner awaits this optional hook inside its established write scope before persistence; rejection aborts that existing operation.
 * The hook adds no new manager, retry, actor adoption or permission engine and cannot authorize a slot outside the owning plan.
 */
export type ActivitySlotAdmission = (manager: EntityManager, plan: ActivityPlan, slot: ActivitySlot) => Promise<void>;

/** Captured current actor and actual plan evidence inside the Activity Session/identity/Event/graph transaction. */
export interface PermissionActivityContext {
    session: SessionLike;
    read: PermissionReadContext;
    plan: ActivityPlan;
}

/** Finite root editor values omit unrelated parent/archive and participant context. */
export type PermissionActivityMetadataBaseline = Pick<ActivityMetadataContract, 'values'> & {readonly editToken: string};

/** Consume the existing Activity manager after current Session, actor control and ordinary Read under its graph locks. */
export type PermissionActivityAction<Result> = (manager: EntityManager, context: PermissionActivityContext) => Promise<Result>;

/** Add one actual scoped slot and its selected role IDs to the held Activity action context. */
export interface PermissionActivitySlotContext extends PermissionActivityContext {
    slot: ActivitySlot;
    roleIds: readonly number[];
}

/** Consume the existing Activity manager after current Session, actor control, ordinary Read and exact slot containment. */
export type PermissionActivitySlotAction<Result> = (manager: EntityManager, context: PermissionActivitySlotContext) => Promise<Result>;

/** Act on one contained Activity slot after current own-assignment authority and the native deadline check. */
export type PermissionActivityOwnAssignmentAction<Result> =
    (manager: EntityManager, context: PermissionActivityContext & {readonly slot: ActivitySlot}) => Promise<Result>;

/** Carry the existing Quick Add's validated slot projection and selected existing plan roles before its caller chooses persistence stages. */
export interface ActivitySlotDraft {
    slot: Partial<ActivitySlot>;
    roleIds: number[];
}

/** Current editable shared-text fields and their actor-bound comparison, without other plan or participant context. */
export interface PermissionActivityTextBaseline {
    values: NormalizedActivityTextPatchContract;
    editableFields: (keyof NormalizedActivityTextPatchContract)[];
    editToken: string;
}

/** Reuse the actual locked text row and manager with explicit current title authority; omission preserves physical saved text. */
export interface ActivityTextWriteContext {
    manager: EntityManager;
    field: ActivityPlanTextField;
    allowTitle: boolean;
}

/** Minimal requested-plan assignment/item reference for prepared removal; no target Profile or participant content is selected. */
export interface ActivityAssignmentSourceReference extends Pick<ActivityAssignment, 'id' | 'entityId' | 'itemId'> {
    joinedItemId: string;
    itemEntityId: string;
}
