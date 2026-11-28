/**
 * Prepares the ordinary Activity API view from an already admitted normalized content/source snapshot.
 * The adapter checks transaction/root identity, selects the bounded civil-calendar window and loads
 * offered slot-role structure on that same manager. Visible names come only from the source-approved
 * roster, while occupancy, workload and own assignment facts retain canonical source semantics.
 * Header/archive appearance and window counters share this preparation; action tokens, full role
 * selectors and raw requirement configuration remain absent. This staged adapter activates no live route.
 */


import type {ActivitySlotViewContract} from '../../../../types/shared/ApiSchemas';
import type {EntityManager} from 'typeorm';
import type {ActivityContentPresentation, ActivityViewContent} from '../../../../types/server/ActivityTypes';
import type {PermissionReadContext} from '../../../../types/server/PermissionTypes';

import {civilDateWeeks, civilDateWindow} from '../../../../common/lib/civilDate';
import {toParticipantKey} from '../../../../common/activity/requirements';
import {getActivitySlotRoles} from '../../database/services/activity/ActivityService';
import {APIError} from '../../lib/errors';
import {countListItems} from '../../lib/presentation/assignmentCounts';
import {groupByUuid, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {projectEntityHeader} from '../../lib/presentation/entityCards';
import settings from '../../settings';
import {presentActivityParticipant} from './presentation';

/**
 * Build the ordinary Activity wire content using the supplied held manager, permission context and prepared source.
 * Require an active transaction, Activity kind and matching plan/content/resource UUIDs or throw the
 * existing 503 source error. Select the shared bounded calendar window, load its offered role structure
 * and project only visible slot/participant names while retaining complete saved occupancy and own roles.
 * Participant workload comes from the complete prepared plan summary, independently of the window's
 * open/empty slot counters. Return header/archive/calendar/text/progress presentation without command
 * handles or actions; callers own source admission and later action context. Invalid requested day
 * strings retain the shared window helper's existing fallback to the saved start.
 */
export async function prepareActivityReadView(manager: EntityManager, context: PermissionReadContext,
    prepared: ActivityContentPresentation, requestedStart?: string): Promise<ActivityViewContent> {

    // Retain the prepared source cohort rather than reload facts under a different permission/transaction snapshot.
    const {content, source} = prepared;
    const {plan, slots, assignments, summary} = source;

    // Require the supplied manager's active transaction, Activity context and matching resource IDs.
    // The caller keeps this prepared source with its manager; the value itself records no manager identity.
    if (!manager.queryRunner?.isTransactionActive || context.resource.resourceType !== 'activity'
        || !sameUuid(plan.id, context.resource.resourceId) || !sameUuid(content.resource.resourceId, plan.id)) {
        throw new APIError('Activity view source unavailable', {}, 503);
    }
    const window = civilDateWindow(plan.startDate, plan.endDate, settings.value.activityMaxDurationDays, requestedStart);

    // Offered role structure belongs to the displayed slots. Read it on this same held manager; full plan-role
    // selectors remain absent, as do every assignment handle and action comparison token.
    const configured = await getActivitySlotRoles(plan.id, window, manager, true);
    const savedSlots = new Map(slots.map(slot => [slot.id, slot]));
    const bySlot = groupByUuid(assignments, assignment => assignment.itemId);
    const viewSlots: ActivitySlotViewContract[] = [];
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
            .map(person => presentActivityParticipant(person, source.eventAccess?.attendance ?? true)),
        ...(content.requirementProgress ? {requirementProgress: {assignedShifts: content.requirementProgress.assignedShifts,
            requiredShifts: content.requirementProgress.requiredShifts, remainingShifts: content.requirementProgress.remainingShifts,
            complete: content.requirementProgress.remainingShifts === 0}} : {}),
        counters: {open: totals.open, empty: totals.empty}};
}
