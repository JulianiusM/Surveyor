/**
 * Defines Activity's browser presentation and draft boundaries across schedule editing, requirements analysis and recommendation review.
 * Saved views, participants, warnings and job results reference the shared API contracts; lexical date/number controls and local row
 * keys belong to the mounted editors and deliberately differ from persisted values. Component callbacks hand explicit edits, fresh
 * reads and tentative previews back to their actual command/read owners. These declarations describe admitted presentation inputs
 * and local review state; they neither implement assignment policy nor replace the common requirement/recommendation algorithms.
 */

import type {
    ActivityMetadataContract,
    ActivityOrderInputContract,
    ActivityParticipantContract,
    ActivityRecommendationInputContract,
    ActivityRecommendationJobContract,
    ActivityRecommendationPreviewContract,
    ActivityRecommendationProfileContract,
    ActivityRecommendationReviewContract,
    ActivityRecommendationsContract,
    ActivityRequirementsContract,
    ActivityRoleContract,
    ActivitySlotViewContract,
    ActivityTextFieldContract,
    ActivityViewContract,
    ActivityWarningContract,
    ActivityWarningPreviewContract,
    NormalizedActivityRecommendationsContract,
} from '../shared/ApiSchemas';
import type {FrontendResponseStatus} from '../shared/FrontendTypes';
import type {FrontendEditorEmits, FrontendCloseEmits} from './FrontendComponentTypes';
import type {FrontendPlainMessageKey, FrontendRequestScope, FrontendActionContextProps} from './FrontendUiTypes';


/**
 * Own lexical creation/editor input for one Activity slot before conversion and explicit submission.
 * Date/time/capacity values remain text, while a new slot can retain an empty identity. This draft is deliberately separate from
 * the generated saved slot projection so background reads do not overwrite incomplete user input.
 */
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

/**
 * Freeze one explicit Activity assignment/cancellation intent together with its server warning preview.
 * The reviewed slot/title/membership/optional role remain stable while confirmation is open. The opaque preview participates in
 * the existing command check; merely retaining it does not grant current assignment authority or persist a change.
 */
export interface ActivityAssignmentReview {
    slotId: string;
    title: string;
    assigned: boolean;
    role?: string;
    preview: ActivityWarningPreviewContract;
}

/**
 * Name the shared generated Activity detail view for browser schedule and page composition.
 */
export type ActivityApiList = ActivityViewContract;

/**
 * Name the shared generated Activity metadata projection for its independently admitted settings controls.
 */
export type ActivityApiMetadata = ActivityMetadataContract;

/**
 * Identify the plan/title and mounted admission/busy state of Activity's metadata field adapter.
 * The enclosing metadata editor owns draft collection and persistence; these props do not copy the admitted metadata payload.
 */
export type ActivityMetadataFieldsProps = {planId: string; planTitle?: string; disabled?: boolean; busy?: boolean; active?: boolean; footerTarget?: HTMLElement | null};

/**
 * Select the day and optional saved slot identity for one open Activity slot editor.
 * An absent ID means Add on that day; editing an existing slot resolves its admitted projection separately.
 */
export type ActivityPageEditorIdDay = {id?: string; day: string};

/**
 * Present admitted Activity participants under the generated assignment mode and optional roster/attendance context.
 * The parent supplies whether requirements and a complete roster are available; these flags describe the received projection,
 * while the component's local filters and labels do not create participant visibility or assignment authority.
 */
export type ActivityParticipantsProps = {participants: ActivityParticipantContract[]; assignmentMode: ActivityViewContract['assignmentMode'];
id?: string; heading?: boolean; localizeAttendance?: boolean; requirementsAvailable?: boolean; completeRoster?: boolean};

/**
 * Pair a local participant filter value with its localized label identity and presentation color.
 */
export type ActivityParticipantsFiltersValueLabel = {value: string; label: FrontendPlainMessageKey; color: string};

/**
 * Identify the requirements plan and parent-imposed disabled state for its independently admitted editor.
 */
export type ActivityRequirementsProps = {planId: string; disabled?: boolean};

/**
 * Report confirmed requirements changes, observed denial and the current unsaved draft assignment mode to the page.
 * The mode hint gates recommendation presentation; null means no local requirements draft is available.
 * The requirements editor remains the draft owner and server operations still use persisted settings until explicit Save.
 */
export type ActivityRequirementsEmits = {changed: []; denied: []; mode: [mode: ActivityRequirementDraft['assignmentMode'] | null]};

/**
 * Present the shared requirements calculation's baseline and difference with an optional explanatory reason.
 * These figures are analysis output for the local editor and are not another requirements allocation algorithm.
 */
export type ActivityRequirementsCalculationBaselineDifference = {baseline: number; difference: number; reason?: string};

/**
 * Supply one admitted slot, optional role catalogue and the parent's existing fresh-read callback to role assignment editing.
 * The shared action context carries live command availability; generated slot/role contracts remain the saved-data owners.
 */
export type ActivityRoleAssignmentsProps = {
    planId: string;

    slot: ActivitySlotViewContract;

    allRoles?: ActivityRoleContract[];

    /**
     * Refresh the parent's actual Activity projection after a confirmed role-assignment command.
     * The child supplies no replacement slot or grant; the existing page read decides current admitted data.
     * Rejections retain the command's saved-versus-read-failure recovery path rather than repeating assignment.
     */
    refresh(): Promise<void>
} & FrontendActionContextProps;

/**
 * Present the generated Activity schedule and delegate captured inline/order intents to its page command owner.
 * Disabled and pendingControl describe current interaction state; callbacks receive the reviewed row/order and comparison token
 * instead of replacing them with a newer background projection or mutating rows optimistically.
 */
export type ActivityScheduleProps = {
    view: ActivityViewContract;

    disabled?: boolean;

    pendingControl?: string | null;

    /**
     * Submit one reviewed slot's named inline field, entered string value and captured comparison token.
     * Return true only when the page command confirms success so InlineCell can settle its local draft.
     * The page/server own field admission, sparse patch dispatch and unknown/rejected outcomes; no sibling draft is collected.
     */
    patch(slot: ActivitySlotViewContract, field: ActivityInlineField, value: string, token: string): Promise<boolean>;

    /**
     * Submit the reviewed generated day-order input and captured comparison token through the page command.
     * The page adds any actual bounded-window context and owns confirmed refresh plus rejection/uncertainty.
     * The schedule does not change saved order optimistically or replace the gesture token with a later read.
     */
    reorder(order: ActivityOrderInputContract['order'], token: string): Promise<unknown>
};

/**
 * Send explicit schedule edit/add/remove/assignment/role intents and editing/window changes to the owning page.
 * Generated slot projections and saved assignment IDs identify the selected operation; the schedule does not dispatch those APIs.
 */
export type ActivityScheduleEmits = {edit: [slot: ActivitySlotViewContract]; add: [day: string]; remove: [slot: ActivitySlotViewContract];
assign: [slot: ActivitySlotViewContract, assigned: boolean, role?: string]; removeAssignment: [id: string]; roles: [slot: ActivitySlotViewContract]; editing: [active: boolean]; window: [start: string]};

/**
 * Identify the Activity Settings dialog's plan/title and optional independently admitted metadata availability.
 */
export type ActivitySettingsProps = {
    planId: string;
    planTitle?: string;
    metadataAvailable?: boolean;
    preparedAccess?: boolean;
    preparedSettings?: boolean;
};

/**
 * Supply the selected day, optional admitted slot/role options and current creation/disabled state to a slot draft.
 * The parent fresh-read callback follows confirmed writes; roleCreationAdmission controls the separate role-creation presentation.
 */
export type ActivitySlotEditorProps = {
    planId: string;

    day: string;

    slot?: ActivitySlotViewContract;

    allRoles?: ActivityRoleContract[];

    roleCreationAdmission: boolean;

    actionsAvailable: boolean;

    disabled?: boolean;

    /**
     * Refresh the parent Activity detail after the editor's confirmed slot or role-related write.
     * The existing parent read supplies current slot/role authority and propagates failure to its recovery owner.
     * This callback neither resets an unsaved editor draft merely on dispatch nor retries a possibly completed write.
     */
    refresh(): Promise<void>
};

/**
 * Supply the plan's admitted custom text fields, management presentation and live action context to their editor.
 * The generated fields remain read data; the editor owns local changes and calls the parent refresh after its existing write path.
 */
export type ActivityTextFieldsProps = {
    planId: string;

    fields: ActivityTextFieldContract[];

    manage: boolean;

    disabled?: boolean;

    /**
     * Refresh the parent projection after a confirmed custom text-field mutation.
     * The existing page read retains admission, current actor and read-failure behavior; the editor passes no copied payload.
     * This callback repeats no field mutation and cannot independently establish management permission.
     */
    refresh(): Promise<void>
} & FrontendActionContextProps;

/**
 * Present the owning Activity workflow's reviewed warnings, slot labels and confirmation availability.
 * Pending, blocked and confirmDisabled retain distinct caller-owned interaction states; rendering warnings itself changes no assignment.
 * The self-assignment caller can withhold confirmation or supply its current actor prerequisite while keeping the review readable.
 */
export type ActivityWarningsProps = {open: boolean; title: string; warnings: ActivityWarningContract[]; slots: ActivitySlotViewContract[];
    pending?: boolean; blocked?: boolean; confirmDisabled?: boolean; confirmVisible?: boolean; confirmUnavailableReason?: string; confirmLabel?: string};

/**
 * Return explicit close or confirmation intent to the Activity workflow that owns the frozen preview and command.
 */
export type ActivityWarningsEmits = {close: []; confirm: []};

/**
 * Select Activity's existing inline-editable fields directly from the generated saved-slot contract.
 * The schedule and page patch adapter share this finite field owner, while lexical entered values remain strings until submission.
 */

export type ActivityInlineField = keyof Pick<ActivitySlotViewContract, 'title' | 'description' | 'maxAssignees'>;


/**
 * Own one mounted requirements editor's lexical settings, role/stay values and retained personal overrides.
 * Empty number/date fields remain input, local override keys distinguish unsaved rows, and removedOverrideIds track explicit deletions.
 * Generated mode/rounding identities are reused, but this incomplete draft intentionally differs from the server configuration DTO.
 */
export interface ActivityRequirementDraft {
    assignmentMode: ActivityViewContract['assignmentMode'];
    generalRequiredShifts: string;
    roundingMode: '' | NonNullable<ActivityRequirementsContract['plan']['roundingMode']>;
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

/**
 * Describe coverage wording and visual severity derived from the common requirements engine's figures.
 * The requirements presentation owner chooses state/icon/title/detail for inactive, exact, acceptable or conflicting analysis;
 * these labels contain no second allocation calculation or saved configuration authority.
 */
export interface ActivityRequirementCoverage {
    state: 'inactive' | 'exact' | 'acceptable' | 'conflict';
    variant: 'secondary' | 'success' | 'warning' | 'danger';
    icon: string;
    title: string;
    detail: string;
}

/**
 * Name the generated requirements configuration returned to the browser editor and read-only analysis.
 */
export type ActivityRequirementConfiguration = ActivityRequirementsContract;


/**
 * Retain a recommendation review row while allowing new manual operations to have no persisted ID yet.
 * All operation fields come from the generated workspace recommendation. The local profile fallback marker records presentation
 * origin only and is excluded from server review/application input.
 */
export type ActivityRecommendationRow = Omit<ActivityRecommendationsContract['recommendations'][number], 'id' | 'profile'> & {
    id?: string;

    /** Only staged rows can copy an option's generated fallback. This presentation
     * origin is not a server profile field and never enters review/application. */
    profile: ActivityRecommendationProfileContract & {nameIsFallback?: boolean};
};

/**
 * Give a mounted recommendation row its stable local key independently of saved/generated identity.
 * The value remains the shared operation projection with the deliberate unsaved-row adjustment. Optional swapGroup preserves
 * local pairing evidence, including explicit independence, for complete batch review rather than partial swap staging.
 */
export interface ActivityRecommendationDraftRow {
    key: string;
    value: ActivityRecommendationRow;

    /** A local swap group binds exactly two reviewed operations. Null records an
     * explicitly independent move, including a retired swap leg; absent means
     * restored data has no pairing evidence. */
    swapGroup?: string | null;
}

/**
 * Describe the common draft owner's resolved relationship for one recommendation row.
 * Partners identify complete paired operations and candidates retain ambiguous alternatives for explicit choice; this result is
 * local review evidence and does not persist a pairing or infer server assignment permission.
 */
export interface ActivityRecommendationRelationship {
    kind: 'single' | 'paired' | 'ambiguous';
    partners: ActivityRecommendationDraftRow[];
    candidates: ActivityRecommendationDraftRow[];
}

/**
 * Name explicit local status, remove or ambiguity-resolution intent for a recommendation row.
 * Status identities follow the generated input and exclude APPLIED because application remains a distinct server command.
 */
export type ActivityRecommendationReviewAction = {kind: 'status'; status: Exclude<NonNullable<ActivityRecommendationInputContract['status']>, 'APPLIED'>}
    | {kind: 'remove'} | {kind: 'resolve'};

/**
 * Freeze a recommendation chooser's actor scope, row identity/version, intended action and candidate evidence.
 * Confirmation revalidates this context before any row mutation; opening the chooser does not change draft rows or apply assignments.
 */
export interface ActivityRecommendationPairChoice {
    scope: FrontendRequestScope;
    rowIdentity: string;
    rowVersion: string;
    action: ActivityRecommendationReviewAction;
    candidates: {identity: string; version: string}[];
}

/**
 * Own lexical participant/source/counterpart choices for one manual assignment, move or swap dialog.
 * The operation determines which dependent IDs are required; the common recommendation draft helper builds complete operation legs
 * before explicit staging. These selections neither represent persisted recommendations nor authorize assignment.
 */
export interface ActivityManualRecommendation {
    targetSlotId: string;
    operation: 'ASSIGN' | 'REASSIGN' | 'SWAP';
    profileId: string;
    sourceItemId: string;
    swapProfileId: string;
}

/**
 * Name the generated admitted recommendation workspace used by review, chooser and schedule consumers.
 */
export type ActivityRecommendationWorkspace = ActivityRecommendationsContract
    & Pick<NormalizedActivityRecommendationsContract, 'completeReview' | 'disclosure'>;

/**
 * Name the generated whole-review preview, including warnings and its current comparison evidence.
 */
export type ActivityRecommendationPreview = ActivityRecommendationPreviewContract;

/**
 * Name the generated public recommendation-generation job view observed by the mounted workspace.
 */
export type ActivityRecommendationJob = ActivityRecommendationJobContract;

/**
 * Select one generated whole-review input row for serialization by the common recommendation draft owner.
 */
export type ActivityRecommendationDraftInput = ActivityRecommendationReviewContract['recommendations'][number];

/**
 * Supply a manual chooser's admitted slot/workspace, displayed schedule and current local review rows.
 * The preview callback receives only newly constructed manual legs; its parent combines them with the existing review and
 * returns warnings for those added legs without saving. Disabled belongs to the surrounding workspace's command/recovery state.
 */
export type ActivityRecommendationEditorProps = {
    slotId: string;

    workspace: ActivityRecommendationWorkspace;

    view: ActivityViewContract;

    rows: ActivityRecommendationDraftRow[];

    disabled: boolean;

    /**
     * Read warnings for only the supplied newly constructed manual recommendation legs before they are staged.
     * The parent combines these rows with its existing review for the server preview, then returns warnings matching the added legs.
     * The parent owns request/context validation and the chooser fences adoption by its local generation; failures propagate without saving.
     */
    preview(rows: ActivityRecommendationRow[]): Promise<ActivityWarningContract[]>
};

/**
 * Report explicit close or complete newly staged recommendation legs to the parent review workspace.
 */
export type ActivityRecommendationEditorEmits = {close: []; stage: [rows: ActivityRecommendationRow[]]};

/**
 * Identify the admitted plan/view and optional requirements-derived assignment mode for recommendation review.
 * The mounted workspace owns local rows, explicit generation/save/application and independent reads; disabled reflects page command state.
 */
export type ActivityRecommendationsProps = {planId: string; view: ActivityViewContract;
assignmentMode?: ActivityViewContract['assignmentMode']; disabled?: boolean};

/**
 * Report confirmed recommendation/assignment change or observed workspace denial to the surrounding Activity page.
 */
export type ActivityRecommendationsEmits = {changed: []; denied: []};

/**
 * Select the query state read by recommendation job polling interval policy.
 * An absent job and nullable Error preserve cold/failed observation; this structural callback input carries no copied worker state,
 * job cancellation policy or independent timer lifetime.
 */
export type ActivityRecommendationsJobIntervalQueryState = {state: {data?: ActivityRecommendationJob; error: Error | null}};

/**
 * Present the admitted Activity schedule, recommendation workspace and current local rows with preview warnings.
 * Disabled closes review gestures while parent work owns the command boundary; rendering moves/swaps changes no saved assignments.
 */
export type ActivityRecommendationScheduleProps = {view: ActivityViewContract; workspace: ActivityRecommendationsContract;
rows: ActivityRecommendationDraftRow[]; warnings: ActivityRecommendationPreviewContract['warnings']; disabled: boolean};

/**
 * Send explicit row status/removal and slot assignment/unassignment intents to the recommendation workspace.
 * Generated status identities exclude APPLIED so actual application remains the separate preview-checked server command.
 */
export type ActivityRecommendationScheduleEmits = {status: [row: ActivityRecommendationDraftRow, status: Exclude<NonNullable<ActivityRecommendationInputContract['status']>, 'APPLIED'>];
remove: [row: ActivityRecommendationDraftRow]; add: [slotId: string]; unassign: [slotId: string, profileId: string]};

/**
 * Allocate a new stable key for one locally admitted recommendation draft row.
 * The factory has no inputs and returns a browser review identity, independent of saved recommendation or assignment IDs.
 * Reconciliation calls it only for rows without reusable local identity; it does not allocate persistence keys.
 */

export type ActivityRecommendationKeyFactory = () => string;

/**
 * Reuse the status-action branch's generated admissible local review status identities.
 */
export type ActivityRecommendationStatus = Extract<ActivityRecommendationReviewAction, {kind: 'status'}>['status'];

/**
 * Identify which explicit workspace reload, generation or save gesture owns the current pending presentation.
 */
export type ActivityRecommendationPendingAction = 'reload' | 'generate' | 'save';
