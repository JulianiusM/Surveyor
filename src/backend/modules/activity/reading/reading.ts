/** Prepare normalized Activity schedule, workload and export inputs while keeping canonical calculations complete.
 * Information-limited projections are staged for the coherent cutover; they do not activate legacy route callers. */


import type {ActivityViewContract} from '../../../../types/shared/ApiSchemas';
import type {EntityManager} from 'typeorm';
import type {ActivityContentPresentation} from '../../../../types/server/ActivityTypes';

import type {PermissionActivityContent, PermissionActivityParticipant, PermissionActivitySlotContent, PermissionActivityTextProjection,
    PermissionActivityWorkloadParticipant, PermissionParticipantSource, PermissionReadContext, PermissionResourceReadSession, SessionLike} from '../../../../types/server/PermissionTypes';

import {
    getActivityPlanById, getActivityPlanTextFields, getActivitySlotsFlat, getActivitySlotAssigneeRows, getAllRoles,
    getParticipantRolesForPlan,
} from '../../database/services/ActivityService';
import {APIError} from '../../lib/errors';
import {groupByUuid, isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {projectEventParticipants} from '../../lib/util';
import {loadPermissionEventInformationSource} from '../../event/reading/reading';
import {projectPermissionDescription, projectPermissionParticipants} from '../../permissions/delivery/information';
import {permissionReadAllows, preparedAccessSettingsHint, withPermissionResourceRead} from '../../permissions/reading/reading';
import {summarizeActivityParticipants} from '../participation/participants';
import {projectActivityAssignees} from '../allocation/autoAssignment';
import {requireRequirementConfiguration} from '../participation/requirements';
import {toParticipantKey} from '../../../../common/activity/requirements';
import {presentActivityView} from './presentation';
import {prepareActivityReadView} from './viewReading';
import {maySetPermissionActivitySelfAssignment, permissionActivityBlockedActions, preparePermissionActivitySlotActions} from '../management/actions';

/** Read shared text on the existing admitted snapshot, without ever fetching denied field metadata. */
async function activityText(manager: EntityManager, context: PermissionReadContext): Promise<PermissionActivityTextProjection> {
    if (!permissionReadAllows(context, {capability: 'activity.sharedText.read', responsibility: 'use'})) return {};
    const fields = await getActivityPlanTextFields(context.resource.resourceId, manager);
    return {textFields: fields.map(field => ({id: field.id, title: field.title, text: field.text ?? ''}))};
}

/** Read Activity shared text only after actual ordinary entry and its independent information permission.
 * A denied result has no field identities, titles, values, count, edit baselines or placeholders. */
export function readPermissionActivityText(id: string, session: SessionLike): Promise<PermissionActivityTextProjection> {
    return withPermissionResourceRead({resource: {resourceType: 'activity', resourceId: id}, session},
        activityText);
}

/** Build a current Activity schedule using complete slot occupancy and source-owned Event information.
 * Local Read covers committed assignees only. Slot ownership reveals that slot's counterparts, not peer
 * slots or Event-only registrants, and Event attendance never creates a new visible person. */
export async function preparePermissionActivityContent(manager: EntityManager, context: PermissionReadContext): Promise<ActivityContentPresentation> {
    const plan = await getActivityPlanById(context.resource.resourceId, manager);
    if (!plan) throw new APIError('Activity not found', {}, 404);
    const slots = await getActivitySlotsFlat(plan.id, manager);
    const assignments = await getActivitySlotAssigneeRows(plan.id, manager);
    for (const assignment of assignments) {

        // A partial source graph cannot become either a smaller roster or alternate workload input.
        if (!isUuidIdentity(assignment.profileId) || !sameUuid(assignment.profile?.id, assignment.profileId)
            || typeof assignment.profile.name !== 'string'
            || assignment.activityAssignmentRoles.some(link => typeof link.role?.title !== 'string')) {
            throw new APIError('Activity participant source unavailable', {}, 503);
        }
    }
    const bySlot = groupByUuid(assignments, assignment => assignment.itemId);
    const mayReadAll = permissionReadAllows(context, {capability: 'participants.read', responsibility: 'use'});

    // The actual saved FK supplies the Event, never a submitted context or Event-page permission result.
    const event = plan.eventId ? await loadPermissionEventInformationSource(manager, plan.eventId, context.recipient) : null;
    const registrations = new Map(event?.registrations.map(registration => [uuidKey(registration.profileId), registration]) ?? []);

    // Use the actual complete calculation owner, including private settings/overrides and every Event registrant.
    // Information permissions select human output later and never change a person's canonical requirement.
    const configuration = await requireRequirementConfiguration(plan.id, manager);
    const allRoles = await getAllRoles(plan.id, manager);
    const participantRoles = await getParticipantRolesForPlan(plan.id, manager);
    const summary = summarizeActivityParticipants(configuration, projectEventParticipants(event?.registrations ?? []),
        projectActivityAssignees(assignments), allRoles, participantRoles);
    const visiblePopulation = new Map(assignments.map(assignment => [toParticipantKey({profileId: uuidKey(assignment.profileId)}), assignment.profileId]));

    // Local participant Read alone does not reveal Event-only candidates. Both actual source identity
    // authority and plan participant Read qualify those saved registrants; attendance never adds a person.
    if (mayReadAll && event?.access.participants) {
        for (const registration of event.registrations) visiblePopulation.set(
            toParticipantKey({profileId: uuidKey(registration.profileId)}), registration.profileId);
    }
    const roster: PermissionParticipantSource<PermissionActivityWorkloadParticipant>[] = [];
    for (const participant of summary) {
        const profileId = visiblePopulation.get(participant.participantKey);
        if (!profileId) continue;
        roster.push({profileId, value: {profileId, name: participant.name, roles: participant.roles,
            workload: {assignedShifts: participant.assignedShifts, requiredShifts: participant.requiredShifts,
                remainingShifts: participant.remainingShifts, source: participant.source, assignmentMode: participant.assignmentMode},
            ...(!event || event.access.attendance ? {attendanceDays: participant.attendanceDays} : {}),
            ...(event?.access.attendance && participant.attendance ? {attendance: {
                arrivalDate: participant.attendance.arrivalDate ?? null, departureDate: participant.attendance.departureDate ?? null}} : {})}});
    }
    const ownProgress = context.recipient.profileId ? summary.find(participant => participant.participantKey ===
        toParticipantKey({profileId: uuidKey(context.recipient.profileId!)})) : undefined;
    const contents: PermissionActivitySlotContent[] = [];
    for (const slot of slots) {
        const assigned = bySlot.get(uuidKey(slot.id)) ?? [];
        const rows: PermissionParticipantSource<PermissionActivityParticipant>[] = assigned.map(assignment => {

            // Validate saved membership before copying names, roles or optional source attendance into a visible row.
            const registration = registrations.get(uuidKey(assignment.profileId));
            return {profileId: assignment.profileId, value: {profileId: assignment.profileId, name: assignment.profile.name,
                roles: assignment.activityAssignmentRoles.map(link => link.role.title),
                ...(event?.access.attendance && registration ? {attendance: {
                    arrivalDate: registration.arrivalDate ?? null, departureDate: registration.departureDate ?? null}} : {})}};
        });

        // The omission count uses this exact slot roster. Coassignment supplies no additional visible Profiles;
        // actual slot ownership supplies all this slot's participants, including duplicate commitment rows.
        const owned = sameUuid(slot.profileId, context.recipient.profileId);
        contents.push({id: slot.id, title: slot.title, description: slot.description ?? null, day: slot.day,
            startTime: slot.startTime ?? null, endTime: slot.endTime ?? null, maxAssignees: slot.maxAssignees ?? null,
            assignedCount: slot.assignedCount, participants: projectPermissionParticipants(rows,
                context.recipient.profileId, mayReadAll || owned)});
    }

    // Whole-plan visibility is independent from slot-owner counterparts. Only permitted local participants
    // receive workload results. Event-only identities need the explicit paired source qualification above;
    // raw calculation configuration always stays internal.
    const content: PermissionActivityContent = {resource: context.resource, title: plan.title, startDate: plan.startDate, endDate: plan.endDate,
        ...projectPermissionDescription(context, plan.description),
        slots: contents, participants: projectPermissionParticipants(roster, context.recipient.profileId, mayReadAll),
        ...(ownProgress ? {requirementProgress: {assignedShifts: ownProgress.assignedShifts, requiredShifts: ownProgress.requiredShifts,
            remainingShifts: ownProgress.remainingShifts, source: ownProgress.source, assignmentMode: ownProgress.assignmentMode}} : {}),
        ...await activityText(manager, context)};
    return {content, source: {plan, slots, assignments, summary, attendanceReadable: !event || event.access.attendance}};
}

/** Read actual Activity schedule content after ordinary Read, with independently protected participant/text output. */
export function readPermissionActivityContent(id: string, session: SessionLike): Promise<PermissionActivityContent> {
    return withPermissionResourceRead({resource: {resourceType: 'activity', resourceId: id}, session},
        async (manager, context) => (await preparePermissionActivityContent(manager, context)).content);
}

/** Prepare the actual Activity wire view inside ordinary admission, with absent action/Access context preserved. */
export function readPermissionActivityView(id: string, session: PermissionResourceReadSession,
    requestedStart?: string): Promise<ActivityViewContract> {
    if (requestedStart !== undefined && typeof requestedStart !== 'string') throw new APIError('Invalid Activity calendar window', {}, 400);
    const windowStart = requestedStart;
    return withPermissionResourceRead({resource: {resourceType: 'activity', resourceId: id}, session}, async (manager, context) => {

        // The same callback owns actor admission, complete source facts and final wire preparation through commit.
        const source = await preparePermissionActivityContent(manager, context);
        const view = presentActivityView(await prepareActivityReadView(manager, context, source, windowStart));
        return {...view, ...preparedAccessSettingsHint(context)};
    });
}

/**
 * Prepare only implemented slot editor/removal controls alongside the existing ordinary Activity view.
 * Admission, complete information calculation, role structure and finite actions share the same held
 * snapshot. The existing presenter adds explicit slot controls and an independently allowed order
 * comparison. Own signup controls are present only when currently admitted, including their native deadline.
 * Other root, text and assignment-coordination controls remain absent until adopted.
 */
export function readPermissionActivitySlotActionView(id: string, session: SessionLike,
    requestedStart?: string): Promise<ActivityViewContract> {
    if (requestedStart !== undefined && typeof requestedStart !== 'string') throw new APIError('Invalid Activity calendar window', {}, 400);
    const windowStart = requestedStart;
    return withPermissionResourceRead({resource: {resourceType: 'activity', resourceId: id}, session},

    /** Reuse one source cohort and the existing presenter for this finite current slot surface. */
    async function readSlotActions(manager, context) {
        const source = await preparePermissionActivityContent(manager, context);
        const view = await prepareActivityReadView(manager, context, source, windowStart);
        const actions = preparePermissionActivitySlotActions(context, source, view);
        const canSelfAssign = await maySetPermissionActivitySelfAssignment(manager, source.source.plan, context, session);
        const blockedActions = permissionActivityBlockedActions(context, source.source.plan);
        return {...presentActivityView(view, {...actions, ...(canSelfAssign ? {canSelfAssign} : {}), blockedActions}),
            ...preparedAccessSettingsHint(context)};
    });
}

/** Prepare a permission-filtered schedule for the existing export owner; export Use supplies no information grant. */
export function readPermissionActivityExport(id: string, session: SessionLike): Promise<PermissionActivityContent> {
    return withPermissionResourceRead({resource: {resourceType: 'activity', resourceId: id}, session}, async (manager, context) => {

        // The same content owner supplies page and document inputs, without substituting a filtered calculation roster.
        if (!permissionReadAllows(context, {capability: 'resource.export', responsibility: 'use'})) {
            throw new APIError('Activity export not allowed', {}, 403);
        }
        return (await preparePermissionActivityContent(manager, context)).content;
    });
}
