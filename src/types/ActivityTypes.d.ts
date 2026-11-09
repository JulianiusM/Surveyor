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

import type {ItemAssignmentCount} from './UtilTypes';
import type {ApiCommandPreparation} from './ApiTypes';
import type {ActivitySlot} from '../backend/modules/database/entities/activity/ActivitySlot';
import type {
    ParticipantAttendance,
    ParticipantRequirementResult,
    ActivityAssignmentMode,
    RoleRequirementInput,
    StayRequirementInput,
    RequirementOverrideInput,
} from './ActivityRequirementTypes';
import type {components} from './api/v1';
import type {PermissionActivityContent, SessionLike} from './PermissionTypes';
import type {ActivityPlan} from '../backend/modules/database/entities/activity/ActivityPlan';
import type {ActivityPlanRequirement} from '../backend/modules/database/entities/activity/ActivityPlanRequirement';
import type {
    ActivityPlanRequirementOverride,
} from '../backend/modules/database/entities/activity/ActivityPlanRequirementOverride';
import type {
    ActivityPlanStayRequirement,
} from '../backend/modules/database/entities/activity/ActivityPlanStayRequirement';
import type {ActivityRole} from '../backend/modules/database/entities/activity/ActivityRole';
import type {EntityManager} from 'typeorm';

/** The actual Activity wire content remains independent of separately admitted command presentation. */
export type ActivityViewContent = Omit<components['schemas']['ActivityView'], 'capabilities' | 'orderToken' | 'canSelfAssign'>;

export type ActivitySlotViewActions = Required<Pick<components['schemas']['ActivitySlotView'], 'capabilities' | 'editToken'>>;
export type ActivityTextViewActions = Required<Pick<components['schemas']['ActivityTextField'], 'capabilities' | 'editToken'>>;

/** Actual supplied controls make editing evidence present; they grant no additional information fields. */
export type ActivitySlotViewWithActions = components['schemas']['ActivitySlotView'] & ActivitySlotViewActions;

export type ActivityTextViewWithActions = components['schemas']['ActivityTextField'] & ActivityTextViewActions;

export type ActivityViewWithActions<Content extends ActivityViewContent> = Omit<Content, 'slots' | 'textFields'>
    & Required<Pick<components['schemas']['ActivityView'], 'capabilities' | 'orderToken' | 'canSelfAssign'>>
    & {slots: ActivitySlotViewWithActions[]}
    & (Content extends {textFields: unknown} ? {textFields: ActivityTextViewWithActions[]}
        : {textFields?: ActivityTextViewWithActions[]}) & components['schemas']['ActivityView'];

export interface ActivityViewActions {
    capabilities: NonNullable<components['schemas']['ActivityView']['capabilities']>;
    orderToken: string;
    canSelfAssign: boolean;
    slots: ReadonlyMap<string, ActivitySlotViewActions>;
    textFields: ReadonlyMap<string, ActivityTextViewActions>;
}

/** Projected content and its private canonical evidence share one source snapshot and calculation lifetime. */
export interface ActivityContentPresentation {
    content: PermissionActivityContent;

    /** Private canonical evidence stays inside the held source callback and never becomes a wire response. */
    source: ActivityViewSource;
}

export interface ActivityViewSource {
    plan: ActivityPlan;
    slots: readonly ActivitySlot[];
    assignments: Awaited<ReturnType<typeof import('../backend/modules/database/services/ActivityService').getActivitySlotAssigneeRows>>;
    summary: readonly ActivityParticipantSummary[];
    attendanceReadable: boolean;
}

/** Activity contracts. */

/** Private persistence projection; the shared requirement calculations remain independent of ORM entities. */
export interface ActivityRequirementSource {
    entityId: string;
    role?: ActivityRole | null;
}

/** Assignment preparation reads only the slot fields used by the shared candidate contract. */
export type AutoAssignmentSlotRow = Pick<AssignmentCandidate, 'id' | 'day' | 'startTime' | 'endTime' | 'pos'>;

export type AutoAssignmentMember = Pick<ActivityRoleAssignmentReference, 'itemId' | 'profileId'>;

export type RecommendationIdentityMode = 'saved' | 'memory';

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

/** Complete canonical participant analysis; the consuming output owner applies information permissions later. */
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

export type ActivitySlotCreationInput = {
    slots: Partial<ActivitySlot>[];
};

export type ActivitySlotPosition = {
    slotId: string;
    pos: number;
};

export type ActivityMutationExecution = () => Promise<void>;

export interface ParticipantState {
    key: string;
    participant: ParticipantAttendance;
    required: number;
    actualCount: number;
    alternativeCount: number;
}

export interface PendingAssignment {
    slotId: string;
    participantKey: string;
    retained: boolean;
    sourceSlotId?: string;
}

export type FairAssignmentChoice = {
    state: ParticipantState;
    slot: FairAssignmentSlot;
};

export type FairAssignmentTargetScore = [
    number,
    number,
    number,
    number,
    number
];

export type FairAssignmentMetric = [
    number,
    number
];

export interface RecommendationJobRecord extends RecommendationJobView {
    createdAtMs: number;
    updatedAtMs: number;
}

export interface CachedRecommendationResult {
    recommendations: RecommendationInput[];
    expiresAt: number;
}

export type RecommendationWorkerPending = {
    resolve: (recommendations: RecommendationInput[]) => void;
    reject: (error: Error) => void;
};

export type RecommendationWorkerReply = {
    requestId: number;
    recommendations?: RecommendationInput[];
    error?: string;
};

export type RecommendationJobReceipt = {
    job: RecommendationJobView;
    coalesced: boolean;
};

export type RecommendationCancellation = {
    reason?: string;
};

export type RecommendationJobEntry = [
    string,
    RecommendationJobRecord
];

/** Batch submission requires the actor and operation that a preview may leave unspecified. */
export interface RecommendationBatchEntry extends Pick<RecommendationInput,
    'id' | 'itemId' | 'profileId' | 'status' | 'operation' | 'sourceItemId' | 'manual'> {
    profileId: string;
    operation: RecommendationOperation;
}

export interface RecommendationBatchInput {
    recommendations: RecommendationBatchEntry[];
}

export type RecommendationCandidateInput = Pick<RecommendationInput, 'itemId' | 'profileId' | 'status' | 'operation' | 'sourceItemId'>;

export type RecommendationProfileReference = Pick<RecommendationInput, 'profileId'>;

export type RecommendationReferenceMode = 'preserve' | 'canonical';

export interface RecommendationWorkerRequest {
    requestId: number;
    context: FairAssignmentContext;
}

export type ActivityRoleInput = {
    name: string;
    maxQty: number;
};

export type ActivitySelfAssignmentOperation = 'assign' | 'unassign';

export type ActivityRoleAssignmentReference = {
    itemId: string;
    profileId: string;
    roleId: number;
};

export type ActivityAssignmentRoleReference = {
    assignmentId: number;
    roleId: number;
};

export type ActivityCountString = {
    count: string;
};

export type ActivityParticipantRoleIds = {
    participantKey: string;
    roleIds: number[];
};

export type ActivityAssignedQuantityRow = {
    slotId: string;
    roleId: string;
    assignedQty: string;
};

export type ActivityRoleCapacityRow = {
    id: number;
    name: string;
    maxQty: number;
    assignedQty: number;
};

export type SlotAssignmentRow = {
    assignmentId: number;
    itemId: string;
    name: string;
    profileId: string;
    roles: string | null;
};

export type SlotAssignee = {
    id: number;
    profileId: string;
    name: string;
    roles: string[];
};

export type SlotAssignmentMap = Record<string, SlotAssignee[]>;

/** The existing print-only slot projection; assigned count and attached roles remain required. */
export type ActivityPrintSlot = ActivitySlot & {
    assignedCount: number;
    assignees: SlotAssignee[];
    roles: {id: number; name: string}[];
};

/** One printed UTC day and its admitted schedule rows. */
export interface ActivityPrintDay<Slot = ActivityPrintSlot> {
    date: string;
    dayIndex: number;
    slots: Slot[];
}

/** Monday-based print grouping without changing the original included-day range. */
export interface ActivityPrintWeek<Slot = ActivityPrintSlot> {
    start: string;
    days: ActivityPrintDay<Slot>[];
}

export interface ActivityPrintOccupancy {
    readonly assignedCount: number;
    readonly maxAssignees?: number | null;
}

export type ActivityPrintDaySlots<Slot> = (day: string) => Slot[];

/** One shared print calendar preserves complete supplied occupancy independently of visible names. */
export interface ActivityPrintCalendar<Slot> {
    readonly days: ActivityPrintDay<Slot>[];
    readonly weeks: ActivityPrintWeek<Slot>[];
    readonly counters: {readonly slots: number; readonly open: number; readonly empty: number};
}

export type PermissionActivityPrintSlot = Pick<import('./PermissionTypes').PermissionActivitySlotContent,
    'title' | 'description' | 'startTime' | 'endTime' | 'maxAssignees' | 'assignedCount'> & {
    readonly assignees: readonly Pick<import('./PermissionTypes').PermissionActivityParticipant, 'name' | 'roles'>[];
    readonly hiddenParticipantCount: number;
};

/** The existing Pug renderer receives no source entities, identity handles or denied output families. */
export interface PermissionActivityPrintData extends ActivityPrintCalendar<PermissionActivityPrintSlot> {
    readonly plan: Pick<import('./PermissionTypes').PermissionActivityContent, 'title' | 'startDate' | 'endDate' | 'description'>;
    readonly window: import('./CivilDateTypes').CivilDateWindow;
    readonly textFields?: readonly Pick<import('./PermissionTypes').PermissionActivityTextField, 'title' | 'text'>[];
    readonly generatedAt: string;
}

/** Optional completion is prepared while the existing creation transaction can still roll back. */
export type ActivityCreationCompletion = (id: string) => void;

/** Only root properties accepted by the activity property editor; omission preserves saved values. */
export interface ActivityPropertyPatch {
    title?: string;
    description?: string | null;
    startDate?: string;
    endDate?: string;
}

/** Relationship and dates used when computing work that must be checked under the plan write lock. */
export interface ActivityRecommendationContext {
    eventId: string | null;
    startDate: string;
    endDate: string;
}

/** Optional in-process freshness check for a job invalidated while it waited for the database lock. */
export interface ActivityRecommendationPersistenceContext extends ActivityRecommendationContext {
    isCurrent?: () => boolean;

    /** Compare every calculation input again after the event/plan locks have been acquired. */
    inputFingerprint?: string;
}

export interface ActivityRecommendationOperationInput {
    itemId: string;
    profileId: string;
    operation: RecommendationOperation;
    sourceItemId?: string | null;
}

export interface RecommendationInput {
    id?: string;
    itemId: string;
    profileId?: string | null;
    status?: RecommendationStatus;
    operation?: RecommendationOperation;
    sourceItemId?: string | null;
    manual?: boolean;
    hidden?: boolean;

    /** Null is an explicit independent move; absent retains unknown legacy provenance. */
    swapGroup?: string | null;
}

/** A time commitment. Linked-plan provenance never contributes to the current plan's shift count. */
export interface AssignmentCandidate {
    id: string;
    day: string;
    startTime?: string | null;
    endTime?: string | null;
    pos?: number | null;
    isArrivalEvening?: boolean | null;
    isDepartureMorning?: boolean | null;
    hasNamedRole?: boolean;
    planId?: string;
    planTitle?: string;
    title?: string;
    assignmentMode?: ActivityAssignmentMode;
    recommendationId?: string;
    recommendationStatus?: RecommendationInput['status'];
    operation?: RecommendationInput['operation'];
    sourceItemId?: string | null;
}

/** All saved sibling commitments, including active proposals, in the requested plan's event. */
export interface ActivityLinkedPlanContext {
    plans: Array<{id: string; assignmentMode: ActivityAssignmentMode; startDate: string; endDate: string}>;
    commitments: Record<string, AssignmentCandidate[]>;
}

export type AssignmentWarningType =
    | 'ineligible_participant'
    | 'outside_attendance'
    | 'arrival_day'
    | 'departure_day'
    | 'arrival_time_restricted'
    | 'departure_time_restricted'
    | 'overlap'
    | 'over_capacity';

/** Controllers redact foreign-slot details before this shared contract crosses the HTTP boundary. */
export interface AssignmentWarning {
    type: AssignmentWarningType;
    conflicts?: string[];
    overlapDetails?: AssignmentCandidate[];

    /** The local timebox binds acknowledgement to the placement the organizer reviewed. */
    overlapTarget?: AssignmentCandidate;
    confirmable?: boolean;
    requiredPriority?: boolean;
}

export interface RecommendationWarningResult {
    recommendation: RecommendationInput;
    warnings: AssignmentWarning[];
}

/** The authored optional wire field supplies the finite completion identities. */
export type RecommendationGenerationOutcome = NonNullable<components['schemas']['ActivityRecommendationApplyResult']['generationOutcome']>;

/** Committed assignment evidence is projected before its transaction completes. */
export interface RecommendationApplicationSummary {
    message: string;
    applied: number;
    skipped: number;
    warnings: RecommendationWarningResult[];
}

/** Generation is a separate follow-up; its failure cannot reject this application. */
export interface RecommendationApplicationResult extends RecommendationApplicationSummary {
    generationOutcome: RecommendationGenerationOutcome;
}

/** The opaque confirmation describes the observed overlaps, not a blanket permission to bypass checks. */
export interface AssignmentWarningPreview {
    warnings: AssignmentWarning[];
    overlapConfirmation?: string;
}

export interface RecommendationWarningPreview {
    warnings: RecommendationWarningResult[];
    overlapConfirmation?: string;
}

/** A manual operation selected in the existing recommendation modal. */
export interface RecommendationModalRequest {
    targetSlotId: string;
    operation: 'ASSIGN' | 'REASSIGN' | 'SWAP';
    profileId: string;
    sourceItemId?: string;
    swapProfileId?: string;
}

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

export interface AutoAssignmentSlot extends ActivitySlot {
    assignedCount?: number;
}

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

/** Attendance eligibility and boundary evidence shared by assignment warnings and allocation. */

export interface AttendanceCheck {
    allowed: boolean;
    boundary?: "arrival" | "departure" | "before" | "after";
}

export interface AttendancePolicy {
    allowArrivalDayEvening?: boolean;
    allowDepartureDayMorning?: boolean;
}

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

export interface FairAssignmentContext {
    plan: {
        assignmentMode: ActivityAssignmentMode;
        generalRequiredShifts?: number | null;
        roundingMode?: "CEIL" | "ROUND" | "FLOOR" | null;
        startDate: string;
        endDate: string;
        allowOverfillAfterFull?: boolean;
        allowArrivalDayEvening?: boolean;
        allowDepartureDayMorning?: boolean;
    };
    slots: FairAssignmentSlot[];
    participants: ParticipantAttendance[];
    roleRequirements: ActivityPlanRequirement[];
    overrides: ActivityPlanRequirementOverride[];
    stayRequirements: ActivityPlanStayRequirement[];
    existingAssignments: Record<string, AssignmentCandidate[]>;
    existingRecommendations?: RecommendationInput[];
    linkedPlans?: ActivityLinkedPlanContext;
}

export type RecommendationJobStatus = "QUEUED" | "RUNNING" | "COMPLETE" | "FAILED" | "STALE";

export interface RecommendationJobView {
    id: string;
    planId: string;
    status: RecommendationJobStatus;
    createdAt: string;
    updatedAt: string;
    recommendationCount?: number;
    error?: string;
}

export interface RecommendationJobCoordinatorOptions {
    loadContext: (planId: string) => Promise<AutoAssignmentContext>;
    execute?: (context: AutoAssignmentContext) => Promise<RecommendationInput[]>;
    persist: (planId: string, recommendations: RecommendationInput[], expected: ActivityRecommendationPersistenceContext) => Promise<void>;
    maxQueueSize?: number;
    maxCachedJobs?: number;
    cacheTtlMs?: number;
}

/** Plain inputs for recommendation warnings, shared by controllers and allocation. */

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

export interface SlotTimeboxCandidate {
    day: string;
    startTime?: string | null;
    endTime?: string | null;
    pos?: number | null;
}

export interface SlotTimebox {
    startMinutes: number | null;
    endMinutes: number | null;
}

/** Supported stored requirement settings; business admission stays with its operation owner. */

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

/** Request-decoded requirement settings and replacement rows; business admission
 * and stored deadline conversion remain with the locked feature operation. */
export interface ActivityRequirementUpdate extends Omit<PlanRequirementSettings, 'bindingDeadline'> {
    bindingDeadline?: string | Date | null;
    roleRequirements: RoleRequirementInput[];
    stayRequirements: StayRequirementInput[];
    overrides: RequirementOverrideInput[];
}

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

/** Already loaded inputs for the shared asynchronous requirement context.
 * Each operation retains its own initial read set and supplies its manager explicitly. */
export interface ActivityRequirementPreparationInputs {
    plan: ActivityPlan;
    configuration: RequirementConfiguration;
    assignments: Record<string, AssignmentCandidate[]>;
    slots: ActivitySlot[];
    slotRoles: Record<string, {id: number; maxQty: number; assignedQty: number}[]>;
}

export type RecommendationStatus = "PENDING" | "APPROVED" | "APPLIED" | "REJECTED";

export type RecommendationOperation = "ASSIGN" | "REASSIGN" | "UNASSIGN";

/** These established operations acknowledge success with the same invariant receipt. */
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

/** Optional v1 checks join the existing property transaction; direct callers omit this context. */
export interface ActivityPropertyTransportContext {
    session: SessionLike;
    token?: string;
    prepare?: ApiCommandPreparation<components['schemas']['ActivityMetadata']>;
}

/** Existing slot persistence admits the captured v1 actor after acquiring its current root lock. */
export type ActivitySlotAdmission = (manager: EntityManager, plan: ActivityPlan, slot: ActivitySlot) => Promise<void>;
