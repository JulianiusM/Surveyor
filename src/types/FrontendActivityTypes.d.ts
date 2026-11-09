import type {FrontendResponseStatus} from './FrontendTypes';
import type {FrontendEditorEmits, FrontendCloseEmits} from './FrontendComponentTypes';
import type {FrontendPlainMessageKey, FrontendRequestScope, FrontendActionContextProps} from './FrontendUiTypes';
import type {components} from './api/v1';

/** Frontend Activity contracts. */

/** Lexical inputs remain owned by the dated creation/slot editor until submission. */
export interface ActivitySlotDraft {
    id: string;
    day: string;
    title: string;
    description: string;
    startTime: string;
    endTime: string;
    maxAssignees: string;
    roles: string[];
}

/** A cancellation retains exactly this reviewed intent and its opaque confirmation. */
export interface ActivityAssignmentReview {
    slotId: string;
    title: string;
    assigned: boolean;
    role?: string;
    preview: components['schemas']['ActivityWarningPreview'];
}

export type ActivityApiList = components['schemas']['ActivityView'];

export type ActivityApiMetadata = components['schemas']['ActivityMetadata'];

export type ActivityMetadataFieldsProps = {planId: string; planTitle?: string; disabled?: boolean; busy?: boolean; active?: boolean};

export type ActivityPageEditorIdDay = {id?: string; day: string};

export type ActivityParticipantsProps = {participants: components['schemas']['ActivityParticipant'][]; assignmentMode: 'FREE' | 'REQUIRED';
id?: string; heading?: boolean; localizeAttendance?: boolean; requirementsAvailable?: boolean; completeRoster?: boolean};

export type ActivityParticipantsFiltersValueLabel = {value: string; label: FrontendPlainMessageKey; color: string};

export type ActivityRequirementsProps = {planId: string; disabled?: boolean};

export type ActivityRequirementsEmits = {changed: []; denied: []; mode: [mode: ActivityRequirementDraft['assignmentMode'] | null]};

export type ActivityRequirementsCalculationBaselineDifference = {baseline: number; difference: number; reason?: string};

export type ActivityRoleAssignmentsProps = {planId: string; slot: components['schemas']['ActivitySlotView']; allRoles?: components['schemas']['ActivityRole'][]; refresh(): Promise<void>} & FrontendActionContextProps;

export type ActivityScheduleProps = {view: components['schemas']['ActivityView']; disabled?: boolean; pendingControl?: string | null;
patch(slot: components['schemas']['ActivitySlotView'], field: 'title' | 'description' | 'maxAssignees', value: string, token: string): Promise<boolean>;
reorder(order: components['schemas']['ActivityOrderInput']['order'], token: string): Promise<unknown>};

export type ActivityScheduleEmits = {edit: [slot: components['schemas']['ActivitySlotView']]; add: [day: string]; remove: [slot: components['schemas']['ActivitySlotView']];
assign: [slot: components['schemas']['ActivitySlotView'], assigned: boolean, role?: string]; removeAssignment: [id: string]; roles: [slot: components['schemas']['ActivitySlotView']]; editing: [active: boolean]; denied: [source?: Event]; window: [start: string]};

export type ActivitySettingsProps = {planId: string; planTitle?: string; metadataAvailable?: boolean};

export type ActivitySlotEditorProps = {planId: string; day: string; slot?: components['schemas']['ActivitySlotView'];
allRoles?: components['schemas']['ActivityRole'][]; roleCreationAdmission: boolean; disabled?: boolean; refresh(): Promise<void>};

export type ActivityTextFieldsProps = {planId: string; fields: components['schemas']['ActivityTextField'][]; manage: boolean;
disabled?: boolean; refresh(): Promise<void>} & FrontendActionContextProps;

export type ActivityWarningsProps = {open: boolean; title: string; warnings: components['schemas']['ActivityWarning'][]; slots: components['schemas']['ActivitySlotView'][]; pending?: boolean; blocked?: boolean; confirmDisabled?: boolean; confirmLabel?: string};

export type ActivityWarningsEmits = {close: []; confirm: []};

/** Inline editing exposes only the existing captured slot fields. */

export type ActivityInlineField = keyof Pick<components['schemas']['ActivitySlotView'], 'title' | 'description' | 'maxAssignees'>;

/** Frontend Activity Requirement contracts. */

/** Lexical controls belong to one requirements visit, independently of cached reads. */
export interface ActivityRequirementDraft {
    assignmentMode: 'FREE' | 'REQUIRED';
    generalRequiredShifts: string;
    roundingMode: '' | 'CEIL' | 'ROUND' | 'FLOOR';
    bindingDeadline: string;
    allowOverfillAfterFull: boolean;
    allowExternalAssignees: boolean;
    allowArrivalDayEvening: boolean;
    allowDepartureDayMorning: boolean;
    roles: {roleId: string; value: string}[];
    stays: {stayDays: number; value: string}[];
    overrides: {key: number; id?: string; profileId: string; profileName?: string | null; roleId: string; value: string}[];
    removedOverrideIds: string[];
}

/** Coverage wording is presentation; the shared domain engine supplies all figures. */
export interface ActivityRequirementCoverage {
    state: 'inactive' | 'exact' | 'acceptable' | 'conflict';
    variant: 'secondary' | 'success' | 'warning' | 'danger';
    icon: string;
    title: string;
    detail: string;
}

export type ActivityRequirementConfiguration = components['schemas']['ActivityRequirements'];

/** Frontend Activity Recommendation contracts. */

/** New manual rows have no persisted ID until the shared server saves the review. */
export type ActivityRecommendationRow = Omit<components['schemas']['ActivityRecommendations']['recommendations'][number], 'id' | 'profile'> & {
    id?: string;

    /** Only staged rows can copy an option's generated fallback. This presentation
     * origin is not a server profile field and never enters review/application. */
    profile: components['schemas']['ActivityRecommendationProfile'] & {nameIsFallback?: boolean};
};

/** A mounted review owns its local identity independently of saved/generated IDs. */
export interface ActivityRecommendationDraftRow {
    key: string;
    value: ActivityRecommendationRow;

    /** A local swap group binds exactly two reviewed operations. Null records an
     * explicitly independent move, including a retired swap leg; absent means
     * restored data has no pairing evidence. */
    swapGroup?: string | null;
}

/** One relationship owner supplies presentation and every local review mutation. */
export interface ActivityRecommendationRelationship {
    kind: 'single' | 'paired' | 'ambiguous';
    partners: ActivityRecommendationDraftRow[];
    candidates: ActivityRecommendationDraftRow[];
}

export type ActivityRecommendationReviewAction = {kind: 'status'; status: 'PENDING' | 'APPROVED' | 'REJECTED'}
    | {kind: 'remove'} | {kind: 'resolve'};

/** A chooser retains intent/evidence only. No draft row changes before confirmation. */
export interface ActivityRecommendationPairChoice {
    scope: FrontendRequestScope;
    rowIdentity: string;
    rowVersion: string;
    action: ActivityRecommendationReviewAction;
    candidates: {identity: string; version: string}[];
}

/** Manual construction distinguishes a new swap from independently staged moves. */
export interface ActivityManualRecommendation {
    targetSlotId: string;
    operation: 'ASSIGN' | 'REASSIGN' | 'SWAP';
    profileId: string;
    sourceItemId: string;
    swapProfileId: string;
}

export type ActivityRecommendationWorkspace = components['schemas']['ActivityRecommendations'];

export type ActivityRecommendationPreview = components['schemas']['ActivityRecommendationPreview'];

export type ActivityRecommendationJob = components['schemas']['ActivityRecommendationJob'];

export type ActivityRecommendationDraftInput = components['schemas']['ActivityRecommendationReview']['recommendations'][number];

export type ActivityRecommendationEditorProps = {slotId: string; workspace: components['schemas']['ActivityRecommendations'];
view: components['schemas']['ActivityView']; rows: ActivityRecommendationDraftRow[]; disabled: boolean;
preview(rows: ActivityRecommendationRow[]): Promise<components['schemas']['ActivityWarning'][]>};

export type ActivityRecommendationEditorEmits = {close: []; stage: [rows: ActivityRecommendationRow[]]};

export type ActivityRecommendationsProps = {planId: string; view: components['schemas']['ActivityView'];
assignmentMode?: components['schemas']['ActivityView']['assignmentMode']; disabled?: boolean};

export type ActivityRecommendationsEmits = {changed: []; denied: []};

export type ActivityRecommendationsJobIntervalQueryState = {state: {data?: ActivityRecommendationJob; error: Error | null}};

export type ActivityRecommendationScheduleProps = {view: components['schemas']['ActivityView']; workspace: components['schemas']['ActivityRecommendations'];
rows: ActivityRecommendationDraftRow[]; warnings: components['schemas']['ActivityRecommendationPreview']['warnings']; disabled: boolean};

export type ActivityRecommendationScheduleEmits = {status: [row: ActivityRecommendationDraftRow, status: 'PENDING' | 'APPROVED' | 'REJECTED'];
remove: [row: ActivityRecommendationDraftRow]; add: [slotId: string]; unassign: [slotId: string, profileId: string]};

/** Local row keys and review statuses stay with the recommendation draft owner. */

export type ActivityRecommendationKeyFactory = () => string;

export type ActivityRecommendationStatus = Extract<ActivityRecommendationReviewAction, {kind: 'status'}>['status'];

export type ActivityRecommendationPendingAction = 'reload' | 'generate' | 'save';
