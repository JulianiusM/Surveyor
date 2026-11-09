/** Prepare the actual ordinary Activity wire content inside its already admitted normalized source snapshot. */

import type {EntityManager} from 'typeorm';
import type {ActivityContentPresentation, ActivityViewContent} from '../../../types/ActivityTypes';
import type {PermissionReadContext} from '../../../types/PermissionTypes';
import type {components} from '../../../types/api/v1';
import {civilDateWeeks, civilDateWindow} from '../../../common/lib/civilDate';
import {toParticipantKey} from '../../../common/activity/requirements';
import {getActivitySlotRoles} from '../database/services/ActivityService';
import {APIError} from '../lib/apiError';
import {countListItems, groupByUuid, projectEntityHeader, sameUuid, uuidKey} from '../lib/util';
import settings from '../settings';
import {presentActivityParticipant} from './presentation';

/** Map source-verified visible rows to the existing wire shape; source calculations and action admission stay separate. */
export async function prepareActivityReadView(manager: EntityManager, context: PermissionReadContext,
    prepared: ActivityContentPresentation, requestedStart?: string): Promise<ActivityViewContent> {
    const {content, source} = prepared;
    const {plan, slots, assignments, summary} = source;

    // This internal adapter never bridges a prepared source from another root or a completed snapshot.
    if (!manager.queryRunner?.isTransactionActive || context.resource.resourceType !== 'activity'
        || !sameUuid(plan.id, context.resource.resourceId) || !sameUuid(content.resource.resourceId, plan.id)) {
        throw new APIError('Activity view source unavailable', {}, 503);
    }
    const window = civilDateWindow(plan.startDate, plan.endDate, settings.value.activityMaxDurationDays, requestedStart);

    // Offered role structure belongs to the displayed slots. Read it on this same held manager; full plan-role
    // selectors remain absent, as do every assignment handle and action comparison token.
    const configured = await getActivitySlotRoles(plan.id, window, manager);
    const savedSlots = new Map(slots.map(slot => [slot.id, slot]));
    const bySlot = groupByUuid(assignments, assignment => assignment.itemId);
    const viewSlots: components['schemas']['ActivitySlotView'][] = [];
    for (const slot of content.slots) {
        if (slot.day < window.startDate || slot.day > window.endDate) continue;
        const saved = savedSlots.get(slot.id)!;
        const own = (bySlot.get(uuidKey(slot.id)) ?? []).find(assignment => sameUuid(assignment.profileId, context.recipient.profileId));
        const ownRoles = own?.activityAssignmentRoles.map(link => link.role.title) ?? [];
        const roles = (configured[uuidKey(slot.id)] ?? []).map(role => {

            // A role can expose canonical occupancy without a holder's identity.
            // Attach a name only when this same slot's permitted roster includes it.
            const visible = slot.participants.rows.find(person => person.roles.includes(role.name));
            return {id: String(role.id), name: role.name, maxQty: role.maxQty, assignedQty: role.assignedQty,
                ...(visible ? {assigneeName: visible.name} : {}), self: ownRoles.includes(role.name)};
        });

        // Only the source's already permitted slot roster contributes names. Its distinct hidden count applies
        // to this actual slot, while canonical saved occupancy stays complete and independently visible.
        viewSlots.push({id: slot.id, day: slot.day, position: saved.pos, title: slot.title,
            description: slot.description, startTime: slot.startTime, endTime: slot.endTime,
            maxAssignees: slot.maxAssignees, assignedCount: slot.assignedCount,
            selfAssigned: Boolean(own), selfRoles: ownRoles, roles,
            assignees: slot.participants.rows.map(person => ({name: person.name, roles: [...person.roles]})),
            ...(slot.participants.hiddenCount > 0 ? {hiddenParticipantCount: slot.participants.hiddenCount} : {})});
    }

    // Reuse complete canonical workload only for identities the source has already projected. Event attendance
    // follows its independent source check; a filtered display never becomes a new calculation input.
    const visibleKeys = new Set(content.participants.rows.map(person => toParticipantKey({profileId: uuidKey(person.profileId)})));
    const totals = countListItems(viewSlots, bySlot);
    return {entityType: 'activity', id: plan.id, title: plan.title,
        ...(Object.hasOwn(content, 'description') ? {description: content.description} : {}),
        startDate: plan.startDate, endDate: plan.endDate, ...projectEntityHeader('activity', plan),
        archived: Boolean(plan.archivedAt), assignmentMode: plan.assignmentMode,
        allowOverfillAfterFull: Boolean(plan.allowOverfillAfterFull), bindingDeadline: plan.bindingDeadline?.toISOString() ?? null,
        slots: viewSlots, window, weeks: civilDateWeeks(window.startDate, window.endDate),
        ...(Object.hasOwn(content, 'textFields') ? {textFields: content.textFields?.map(field => ({...field}))} : {}),
        participants: summary.filter(person => visibleKeys.has(person.participantKey))
            .map(person => presentActivityParticipant(person, source.attendanceReadable)),
        ...(content.requirementProgress ? {requirementProgress: {assignedShifts: content.requirementProgress.assignedShifts,
            requiredShifts: content.requirementProgress.requiredShifts, remainingShifts: content.requirementProgress.remainingShifts,
            complete: content.requirementProgress.remainingShifts === 0}} : {}),
        counters: {open: totals.open, empty: totals.empty}};
}
