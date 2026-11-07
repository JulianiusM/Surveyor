import type {components} from './api/v1';
import type {FrontendRequestScope} from './FrontendUiTypes';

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
