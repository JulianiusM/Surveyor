/**
 * Owns shared Activity participant and schedule-view projection for live and staged readers.
 * Canonical participant workload fields retain their existing calculation source, while explicit
 * attendance qualification controls Event attendance output. Schedule views remove inherited action
 * fields and add controls/tokens only from separately supplied full or finite same-snapshot action context.
 * These pure projections neither calculate permissions/workloads nor load sources or mutate assignments.
 */


import type {ActivityParticipantContract, ActivityViewContract, ActivityDuplicateContract,
    ActivityRecommendationSlotContract, ActivityRecommendationJobContract, ActivityRecommendationWarningContract} from '../../../../types/shared/ApiSchemas';
import type {ActivityParticipantSummary, ActivitySlotActionContext, ActivityViewActions, ActivityViewContent, ActivityViewWithActions} from '../../../../types/server/ActivityTypes';
import type {ActivitySlot} from '../../database/entities/activity/ActivitySlot';
import {generateUniqueId} from '../../lib/identity/generation';
import type {RecommendationJobView, RecommendationWarningResult} from '../../../../types/server/ActivityTypes';

/** Select only the recommendation slot's actual ordinary labels/timebox rather than spreading its persistence record. */
export function presentActivityRecommendationSlot(slot: Pick<ActivitySlot, 'id' | 'title' | 'day' | 'startTime' | 'endTime'>): ActivityRecommendationSlotContract {
    return {id: slot.id, title: slot.title, day: slot.day, startTime: slot.startTime ?? null, endTime: slot.endTime ?? null};
}

/** Select process-job lifecycle without private diagnostics; the caller separately qualifies whether canonical output count may be disclosed. */
export function presentActivityRecommendationJob(job: RecommendationJobView, discloseCount = true): ActivityRecommendationJobContract {
    return {id: job.id, planId: job.planId, status: job.status, createdAt: job.createdAt, updatedAt: job.updatedAt,
        ...(!discloseCount || job.recommendationCount === undefined ? {} : {recommendationCount: job.recommendationCount})};
}

/** Whitelist already-redacted warning operation identity; normalize private nullable Profiles without granting any subject/detail visibility. */
export function presentActivityRecommendationWarnings(results: RecommendationWarningResult[]): ActivityRecommendationWarningContract[] {

    // Source-specific projection already qualified subjects/details; this shared wire mapper adds no information basis.
    return results.map(result => ({recommendation: {
        ...(result.recommendation.id ? {id: result.recommendation.id} : {}),
        itemId: result.recommendation.itemId, profileId: result.recommendation.profileId ?? undefined,
        status: result.recommendation.status, operation: result.recommendation.operation,
        sourceItemId: result.recommendation.sourceItemId, manual: result.recommendation.manual,
        ...(result.recommendation.swapGroup === undefined ? {} : {swapGroup: result.recommendation.swapGroup}),
    }, warnings: result.warnings}));
}

/** Prepare only supported Activity copied slot fields and fresh draft IDs, preserving original optional/capacity semantics. */
export function prepareActivityDuplicateSlots(slots: readonly ActivitySlot[]): ActivityDuplicateContract['slots'] {
    return slots.map(slot => ({id: generateUniqueId(), day: slot.day, position: slot.pos, title: slot.title,
        description: slot.description ?? '', startTime: slot.startTime ?? null, endTime: slot.endTime ?? null,
        maxAssignees: slot.maxAssignees || 1}));
}


/**
 * Convert one admitted canonical Activity participant into the shared participant wire shape.
 * Copy identity, displayed name, workload and assignment-source fields; clone role names and stringify
 * role IDs without changing their calculation. Include attendanceDays and normalized nullable arrival/
 * departure data only when attendanceReadable is true. Callers own participant visibility and Event
 * attendance qualification; this mapper does not infer either from the participant's existing fields.
 */
export function presentActivityParticipant(participant: ActivityParticipantSummary,
    attendanceReadable: boolean): ActivityParticipantContract {

    // Reuse canonical workload and role values; only the caller's attendance qualification adds Event attendance.
    // The projection must not recalculate requirements from a visible participant subset or infer disclosure itself.
    return {participantKey: participant.participantKey, name: participant.name,
        nameIsFallback: participant.nameIsFallback === true, count: participant.count,
        assignedShifts: participant.assignedShifts, roles: [...participant.roles], roleIds: (participant.roleIds ?? []).map(String),
        requiredShifts: participant.requiredShifts, remainingShifts: participant.remainingShifts,
        source: participant.source, assignmentMode: participant.assignmentMode,
        ...(attendanceReadable ? {attendanceDays: participant.attendanceDays,
            attendance: participant.attendance ? {arrivalDate: participant.attendance.arrivalDate ?? null,
                departureDate: participant.attendance.departureDate ?? null} : null} : {})};
}

/**
 * Type Activity presentation when the caller supplies an explicit complete action context.
 * Retain the concrete content's ordinary fields together with required action controls from that
 * context. The common implementation below strips content-derived controls first; this signature
 * does not make an existing content field into permission or comparison authority.
 */
export function presentActivityView<Content extends ActivityViewContent>(content: Content,
    actions: ActivityViewActions): ActivityViewWithActions<Content>;

/**
 * Type the separately prepared finite slot surface without manufacturing unrelated root controls.
 * The implementation requires an explicit action entry for every displayed slot and may add a permitted
 * order comparison, while ordinary shared text and all existing full-context callers retain their own paths.
 */
export function presentActivityView(content: ActivityViewContent, actions: ActivitySlotActionContext): ActivityViewContract;

/**
 * Type ordinary Activity presentation when action context may be absent.
 * Return the shared generated view with optional controls, preserving structural readers without a
 * fabricated command surface. The same implementation below serves live callers that separately
 * provide their admitted root, slot and text-field controls.
 */
export function presentActivityView(content: ActivityViewContent,
    actions?: ActivityViewActions | ActivitySlotActionContext): ActivityViewContract;

/**
 * Build the shared Activity view from admitted content and optional full or finite slot action context.
 * Remove root, slot and text-field action/token fields from content before any context is applied.
 * When actions are supplied, require an entry for each actual slot; full contexts also require each
 * text entry. Add only those independently supplied controls. Preserve ordinary values, explicit nulls and textFields
 * omission. Live and staged readers share this projection, while source admission, calendar/workload
 * preparation and the authority of action values remain the callers' responsibilities.
 */
export function presentActivityView(content: ActivityViewContent,
    actions?: ActivityViewActions | ActivitySlotActionContext): ActivityViewContract {

    // Root action values come only from the separate admitted action context below.
    const {capabilities: _rootCapabilities, orderToken: _rootToken, canSelfAssign: _self, blockedActions: _rootBlockedActions,
        ...ordinaryRoot} = content as ActivityViewContract;
    const full = actions && 'capabilities' in actions ? actions : undefined;

    // The caller's source projection already contains only permitted ordinary fields. Strip all nested action
    // fields, then add them only from the explicitly supplied action owner's same-snapshot context.
    const slots = content.slots.map(slot => {
        const {capabilities: _capabilities, editToken: _editToken, blockedActions: _blockedActions, ...ordinary} = slot;
        const command = actions?.slots.get(slot.id);
        if (actions && !command) throw new TypeError('Activity slot action context is incomplete');
        return {...ordinary, ...(command ?? {})};
    });

    // Apply the same explicit action separation to optional shared text fields.
    const textFields = content.textFields?.map(field => {
        const {capabilities: _capabilities, editToken: _editToken, ...ordinary} = field;
        const command = full?.textFields.get(field.id);
        if (full && !command) throw new TypeError('Activity text action context is incomplete');
        return {...ordinary, ...(command ?? {})};
    });

    // Preserve explicit nulls and true omissions from the admitted source; never synthesize denied values or actions.
    return {...ordinaryRoot, slots,
        ...(Object.hasOwn(content, 'textFields') ? {textFields} : {}),
        ...(full ? {capabilities: full.capabilities} : {}),
        ...(actions?.orderToken !== undefined ? {orderToken: actions.orderToken} : {}),
        ...(actions?.canSelfAssign !== undefined ? {canSelfAssign: actions.canSelfAssign} : {}),
        ...(actions?.blockedActions ? {blockedActions: actions.blockedActions} : {})};
}
