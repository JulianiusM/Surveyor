import type {FrontendPlainMessageKey} from './FrontendUiTypes';
import type {ActivityRequirementDraft} from './FrontendActivityRequirementTypes';
import type {components} from './api/v1';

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

export type ActivityEntryDeniedQueriesEntryStatus = {readonly status: number};

export type ActivityMetadataFieldsProps = {planId: string; planTitle?: string; disabled?: boolean; busy?: boolean; active?: boolean};

export type ActivityMetadataFieldsEmits = {close: []; saved: []; accessLost: []};

export type ActivityPageEditorIdDay = {id?: string; day: string};

export type ActivityParticipantsProps = {participants: components['schemas']['ActivityParticipant'][]; assignmentMode: 'FREE' | 'REQUIRED';
id?: string; heading?: boolean; localizeAttendance?: boolean; requirementsAvailable?: boolean; completeRoster?: boolean};

export type ActivityParticipantsFiltersValueLabel = {value: string; label: FrontendPlainMessageKey; color: string};

export type ActivityRequirementsProps = {planId: string; disabled?: boolean};

export type ActivityRequirementsEmits = {changed: []; denied: []; mode: [mode: ActivityRequirementDraft['assignmentMode'] | null]};

export type ActivityRequirementsCalculationBaselineDifference = {baseline: number; difference: number; reason?: string};

export type ActivityRoleAssignmentsProps = {planId: string; slot: components['schemas']['ActivitySlotView']; allRoles: components['schemas']['ActivityRole'][]; refresh(): Promise<void>};

export type ActivityRoleAssignmentsEmits = {close: []};

export type ActivityScheduleProps = {view: components['schemas']['ActivityView']; disabled?: boolean; pendingControl?: string | null;
patch(slot: components['schemas']['ActivitySlotView'], field: 'title' | 'description' | 'maxAssignees', value: string, token: string): Promise<boolean>;
reorder(order: components['schemas']['ActivityOrderInput']['order'], token: string): Promise<unknown>};

export type ActivityScheduleEmits = {edit: [slot: components['schemas']['ActivitySlotView']]; add: [day: string]; remove: [slot: components['schemas']['ActivitySlotView']];
assign: [slot: components['schemas']['ActivitySlotView'], assigned: boolean, role?: string]; removeAssignment: [id: string]; roles: [slot: components['schemas']['ActivitySlotView']]; editing: [active: boolean]; denied: [source?: Event]; window: [start: string]};

export type ActivitySettingsProps = {planId: string; planTitle?: string; metadataAvailable?: boolean};

export type ActivitySlotEditorProps = {planId: string; day: string; slot?: components['schemas']['ActivitySlotView'];
allRoles: components['schemas']['ActivityRole'][]; roleCreationAdmission: boolean; disabled?: boolean; refresh(): Promise<void>};

export type ActivityTextFieldsProps = {planId: string; fields: components['schemas']['ActivityTextField'][]; manage: boolean; disabled?: boolean; refresh(): Promise<void>};

export type ActivityWarningsProps = {open: boolean; title: string; warnings: components['schemas']['ActivityWarning'][]; slots: components['schemas']['ActivitySlotView'][]; pending?: boolean; blocked?: boolean; confirmDisabled?: boolean; confirmLabel?: string};

export type ActivityWarningsEmits = {close: []; confirm: []};

/** Inline editing exposes only the existing captured slot fields. */

export type ActivityInlineField = keyof Pick<components['schemas']['ActivitySlotView'], 'title' | 'description' | 'maxAssignees'>;
