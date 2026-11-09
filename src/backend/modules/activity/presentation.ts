/** Assemble ordinary Activity wire views with information omissions and separately admitted optional command controls. */

import type {
    ActivityParticipantSummary, ActivityViewActions, ActivityViewContent, ActivityViewWithActions,
} from '../../../types/ActivityTypes';
import type {components} from '../../../types/api/v1';

/** Project one visible canonical participant without changing their requirement or exposing denied Event attendance. */
export function presentActivityParticipant(participant: ActivityParticipantSummary,
    attendanceReadable: boolean): components['schemas']['ActivityParticipant'] {
    return {participantKey: participant.participantKey, name: participant.name,
        nameIsFallback: participant.nameIsFallback === true, count: participant.count,
        assignedShifts: participant.assignedShifts, roles: [...participant.roles], roleIds: (participant.roleIds ?? []).map(String),
        requiredShifts: participant.requiredShifts, remainingShifts: participant.remainingShifts,
        source: participant.source, assignmentMode: participant.assignmentMode,
        ...(attendanceReadable ? {attendanceDays: participant.attendanceDays,
            attendance: participant.attendance ? {arrivalDate: participant.attendance.arrivalDate ?? null,
                departureDate: participant.attendance.departureDate ?? null} : null} : {})};
}

/** Use the real feature wire shape for current and staged readers, retaining absent controls and protected information. */
export function presentActivityView<Content extends ActivityViewContent>(content: Content,
    actions: ActivityViewActions): ActivityViewWithActions<Content>;
export function presentActivityView(content: ActivityViewContent,
    actions?: ActivityViewActions): components['schemas']['ActivityView'];
export function presentActivityView(content: ActivityViewContent,
    actions?: ActivityViewActions): components['schemas']['ActivityView'] {

    const {capabilities: _rootCapabilities, orderToken: _rootToken, canSelfAssign: _self,
        ...ordinaryRoot} = content as components['schemas']['ActivityView'];

    // The caller's source projection already contains only permitted ordinary fields. Strip all nested action
    // fields, then add them only from the explicitly supplied action owner's same-snapshot context.
    const slots = content.slots.map(slot => {
        const {capabilities: _capabilities, editToken: _editToken, ...ordinary} = slot;
        const command = actions?.slots.get(slot.id);
        if (actions && !command) throw new TypeError('Activity slot action context is incomplete');
        return {...ordinary, ...(command ?? {})};
    });
    const textFields = content.textFields?.map(field => {
        const {capabilities: _capabilities, editToken: _editToken, ...ordinary} = field;
        const command = actions?.textFields.get(field.id);
        if (actions && !command) throw new TypeError('Activity text action context is incomplete');
        return {...ordinary, ...(command ?? {})};
    });

    // Preserve explicit nulls and true omissions from the admitted source; never synthesize denied values or actions.
    return {...ordinaryRoot, slots,
        ...(Object.hasOwn(content, 'textFields') ? {textFields} : {}),
        ...(actions ? {capabilities: actions.capabilities, orderToken: actions.orderToken, canSelfAssign: actions.canSelfAssign} : {})};
}
