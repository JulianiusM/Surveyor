/** Prepare Activity page data and printable schedules through the current resource and information grants.
 * Page workload calculations retain the complete source while print reads only the selected schedule. */


import type {ActivitySettingsContract, ActivityViewContract} from '../../../../types/shared/ApiSchemas';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {EntityManager} from 'typeorm';
import type {ActivityContentPresentation, PermissionActivityPrintData} from '../../../../types/server/ActivityTypes';
import type {CivilDateWindow} from '../../../../types/shared/CivilDateTypes';

import type {PermissionActivityContent, PermissionActivityParticipant, PermissionActivitySlotContent, PermissionActivityTextProjection,
    PermissionActivityWorkloadParticipant, PermissionEventInformationSource, PermissionParticipantSource, PermissionReadContext,
    PermissionResourceReadSession, SessionLike} from '../../../../types/server/PermissionTypes';

import {
    getActivityPlanById, getActivityPlanTextFields, getActivitySlotsFlat, getActivitySlotAssigneeRows, getAllRoles,
    getParticipantRolesForPlan,
} from '../../database/services/ActivityService';
import {APIError} from '../../lib/errors';
import {ApiProblem} from '../../api/errors';
import {civilDateWindow} from '../../../../common/lib/civilDate';
import {groupByUuid, isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {projectEventParticipants} from '../../lib/util';
import {loadPermissionEventInformationSource} from '../../event/reading/reading';
import {readPermissionChildSettingsEvent} from '../../event/reading/discovery';
import {projectPermissionDescription, projectPermissionParticipants} from '../../permissions/delivery/information';
import {permissionDuplicateAvailability, permissionOperationAllowed, permissionReadAllows,
    preparedAccessSettingsHint, readPermissionSourceContext,
    withPermissionOperationActorRead, withPermissionResourceRead} from '../../permissions/reading/reading';
import {summarizeActivityParticipants} from '../participation/participants';
import {projectActivityAssignees} from '../allocation/autoAssignment';
import {requireRequirementConfiguration} from '../participation/requirements';
import {toParticipantKey} from '../../../../common/activity/requirements';
import {presentActivityView} from './presentation';
import {prepareActivityReadView} from './viewReading';
import {presentPermissionActivitySchedule} from './exports';
import {maySetPermissionActivitySelfAssignment, permissionActivityBlockedActions, preparePermissionActivitySlotActions} from '../management/actions';
import {permissionActivityTextActions} from '../management/text';
import {rootHeaderToken} from '../../entityHeader';
import {getArchiveSnapshot} from '../../database/services/EntityLifecycleService';
import {getArchiveStates, projectArchiveActions} from '../../entityArchival';
import {archiveKey} from '../../archive/policy';
import {projectEntityHeader} from '../../lib/presentation/entityCards';
import {withPermissionActivityAction} from '../management/authority';
import {mayReadActivityRequirementWorkspace} from '../management/requirements';
import settings from '../../settings';

/** Use finite current action decisions for the plan's existing Settings and schedule controls. */
function activityActionCapabilities(context: PermissionReadContext, plan: ActivityContentPresentation['source']['plan']) {
    const title = permissionOperationAllowed(context, 'resource.title.edit');
    const description = permissionOperationAllowed(context, 'resource.description.edit');
    const dates = permissionOperationAllowed(context, 'activity.dates.edit');
    const editHeader = permissionOperationAllowed(context, 'resource.header.edit');
    const exportSchedule = permissionOperationAllowed(context, 'resource.export');
    const manageArchive = permissionOperationAllowed(context, 'resource.archive.manage');
    const {duplicate, duplicateRequiresAccount} = permissionDuplicateAvailability(context);
    const linkEvent = context.recipient.profileId !== null
        && permissionReadAllows(context, {capability: 'connections.read', responsibility: 'use'})
        && permissionReadAllows(context, {capability: 'connections.manage', responsibility: 'use'});
    const remove = sameUuid(plan.ownerId, context.recipient.profileId);
    const manageText = permissionOperationAllowed(context, 'activity.sharedText.manage');
    const roleCreationAdmission = permissionOperationAllowed(context, 'activity.roles.create');
    const addSlot = permissionOperationAllowed(context, 'items.add');
    const reorderSlots = permissionOperationAllowed(context, 'activity.slots.order');
    const editFields: ActivitySettingsContract['editableFields'] = [
        ...(title ? ['title' as const] : []), ...(description ? ['description' as const] : []),
        ...(dates ? ['startDate' as const, 'endDate' as const] : []),
    ];
    const manageSettings = editFields.length > 0 || editHeader || exportSchedule || manageArchive
        || duplicate || duplicateRequiresAccount || linkEvent || remove;
    return {editFields, editHeader, linkEvent, manageArchive, duplicateRequiresAccount,
        capabilities: {editTitle: title, editDescription: description, editDates: dates, addSlot, reorderSlots,
            manageSettings, manageText, roleCreationAdmission, exportSchedule, duplicate, remove}};
}

/** Deliver the native drawer's finite controls, with current Event context owned by its independent association read. */
export function readPermissionActivitySettings(id: string, admission: ApiSessionAdmissionEvidence): Promise<ActivitySettingsContract> {
    return withPermissionActivityAction(id, admission, async function readSettings(manager, {plan, read, session}) {
        const {editFields, editHeader, linkEvent, manageArchive, duplicateRequiresAccount, capabilities} = activityActionCapabilities(read, plan);
        if (!capabilities.manageSettings) throw new ApiProblem('FORBIDDEN');
        const {currentEvent, parentReadable} = await readPermissionChildSettingsEvent(manager, plan, read, linkEvent);
        const reference = {type: 'activity' as const, id: plan.id};
        const states = await getArchiveStates([reference], await getArchiveSnapshot([reference], manager));
        const archive = states.get(archiveKey(reference));
        if (!archive) throw new ApiProblem('NOT_FOUND');
        const controls = projectArchiveActions(archive, manageArchive);
        const inherited = parentReadable && Boolean(archive.inheritedFromEventId);

        // Connection comparison can identify the parent without disclosing its archive state or link.
        return {id: plan.id, title: plan.title, ...projectEntityHeader('activity', plan), editableFields: editFields,
            settingsToken: rootHeaderToken('activity', plan.id, plan.headerImg, session), currentEvent, access: null,
            capabilities: {editHeader, linkEvent, managePermissions: preparedAccessSettingsHint(read).preparedAccess === true,
                duplicate: capabilities.duplicate, ...(duplicateRequiresAccount ? {duplicateRequiresAccount: true as const} : {}),
                remove: capabilities.remove, manageArchive, archive: controls.canArchive, restore: parentReadable && controls.canRestore,
                manageAutomation: controls.canManageAutomation, export: capabilities.exportSchedule},
            archive: {direct: archive.directArchived, inherited,
                archivedAt: plan.archivedAt?.toISOString() ?? null, autoArchivePaused: archive.autoArchivePaused,
                hasAutomaticSchedule: archive.hasAutomaticSchedule, eventUrl: inherited ? currentEvent?.url ?? null : null}};
    });
}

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

/** Select the schedule and verify its saved assignments before they supply occupancy details or workload. */
async function readActivityScheduleRows(manager: EntityManager, planId: string, window?: CivilDateWindow) {
    const slots = await getActivitySlotsFlat(planId, manager, window);
    const assignments = await getActivitySlotAssigneeRows(planId, manager, window);
    for (const assignment of assignments) {

        // A partial source graph cannot become either a smaller roster or alternate workload input.
        if (!isUuidIdentity(assignment.profileId) || !sameUuid(assignment.profile?.id, assignment.profileId)
            || typeof assignment.profile.name !== 'string'
            || assignment.activityAssignmentRoles.some(link => typeof link.role?.title !== 'string')) {
            throw new APIError('Activity participant source unavailable', {}, 503);
        }
    }
    return {slots, assignments};
}

/** Project each slot's assignments and independently qualified attendance supplied by the caller. */
function projectActivitySlots({slots, assignments}: Awaited<ReturnType<typeof readActivityScheduleRows>>,
    profileId: PermissionReadContext['recipient']['profileId'], mayReadAll: boolean,
    attendance?: ReadonlyMap<string, PermissionEventInformationSource['registrations'][number]>): PermissionActivitySlotContent[] {
    const bySlot = groupByUuid(assignments, assignment => assignment.itemId);
    return slots.map(slot => {
        const assigned = bySlot.get(uuidKey(slot.id)) ?? [];

        /** Project one assignee and include attendance only when the caller supplied that qualified source. */
        function projectAssignee(assignment: (typeof assigned)[number]): PermissionParticipantSource<PermissionActivityParticipant> {
            const registration = attendance?.get(uuidKey(assignment.profileId));
            return {profileId: assignment.profileId, value: {profileId: assignment.profileId, name: assignment.profile.name,
                roles: assignment.activityAssignmentRoles.map(link => link.role.title),
                ...(registration ? {attendance: {arrivalDate: registration.arrivalDate ?? null,
                    departureDate: registration.departureDate ?? null}} : {})}};
        }
        const rows = assigned.map(projectAssignee);

        // Coassignment supplies no additional visibility. The actual owner sees this slot's participants.
        return {id: slot.id, title: slot.title, description: slot.description ?? null, day: slot.day,
            startTime: slot.startTime ?? null, endTime: slot.endTime ?? null, maxAssignees: slot.maxAssignees ?? null,
            assignedCount: slot.assignedCount, participants: projectPermissionParticipants(rows, profileId, mayReadAll || sameUuid(slot.profileId, profileId))};
    });
}

/** Build a current Activity schedule using complete slot occupancy and source-owned Event information.
 * Local Read covers committed assignees only. Slot ownership reveals that slot's counterparts, not peer
 * slots or Event-only registrants, and Event attendance never creates a new visible person. */
export async function preparePermissionActivityContent(manager: EntityManager, context: PermissionReadContext): Promise<ActivityContentPresentation> {
    const plan = await getActivityPlanById(context.resource.resourceId, manager);
    if (!plan) throw new APIError('Activity not found', {}, 404);
    const schedule = await readActivityScheduleRows(manager, plan.id);
    const {slots, assignments} = schedule;
    const mayReadAll = permissionReadAllows(context, {capability: 'participants.read', responsibility: 'use'});

    // The actual saved FK supplies the Event, never a submitted context or Event-page permission result.
    const event = plan.eventId ? await loadPermissionEventInformationSource(manager, plan.eventId, context.recipient) : null;
    const attendance = event?.access.attendance
        ? new Map(event.registrations.map(registration => [uuidKey(registration.profileId), registration])) : undefined;

    // Use the actual complete calculation owner, including private settings/overrides and every Event registrant.
    // Information permissions select human output later and never change a person's canonical requirement.
    const configuration = await requireRequirementConfiguration(plan.id, manager);
    const allRoles = await getAllRoles(plan.id, manager);
    const participantRoles = await getParticipantRolesForPlan(plan.id, manager);
    const summary = summarizeActivityParticipants(configuration, projectEventParticipants(event?.registrations ?? []),
        projectActivityAssignees(assignments), allRoles, participantRoles, true);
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
    const contents = projectActivitySlots(schedule, context.recipient.profileId, mayReadAll, attendance);

    // Whole-plan visibility is independent from slot-owner counterparts. Only permitted local participants
    // receive workload results. Event-only identities need the explicit paired source qualification above;
    // raw calculation configuration always stays internal.
    const content: PermissionActivityContent = {resource: context.resource, title: plan.title, startDate: plan.startDate, endDate: plan.endDate,
        ...projectPermissionDescription(context, plan.description),
        slots: contents, participants: projectPermissionParticipants(roster, context.recipient.profileId, mayReadAll),
        ...(ownProgress ? {requirementProgress: {assignedShifts: ownProgress.assignedShifts, requiredShifts: ownProgress.requiredShifts,
            remainingShifts: ownProgress.remainingShifts, source: ownProgress.source, assignmentMode: ownProgress.assignmentMode}} : {}),
        ...await activityText(manager, context)};
    return {content, source: {plan, slots, assignments, summary, eventAccess: event?.access ?? null}};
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
export function readPermissionActivitySlotActionView(id: string, session: PermissionResourceReadSession,
    requestedStart?: string): Promise<ActivityViewContract> {
    if (requestedStart !== undefined && typeof requestedStart !== 'string') throw new APIError('Invalid Activity calendar window', {}, 400);
    const windowStart = requestedStart;
    const resource = {resourceType: 'activity' as const, resourceId: id};

    /** Reuse one source cohort and the existing presenter for this finite current slot surface. */
    async function readSlotActions(manager: EntityManager, context: PermissionReadContext, comparison?: SessionLike) {
        const source = await preparePermissionActivityContent(manager, context);
        const view = await prepareActivityReadView(manager, context, source, windowStart);
        const actions = preparePermissionActivitySlotActions(context, source, view, comparison);
        const actor = comparison ?? ('sessionId' in session ? session.identity : session);
        const plan = source.source.plan;
        const canSelfAssign = maySetPermissionActivitySelfAssignment(plan, context);
        const blockedActions = permissionActivityBlockedActions(context, plan);
        const {capabilities: currentActions} = activityActionCapabilities(context, plan);
        const manageRequirements = mayReadActivityRequirementWorkspace(context, source.source.eventAccess);
        const manageRecommendations = Boolean(plan.eventId) && permissionOperationAllowed(context, 'assignments.others.manage');
        const capabilities = {...currentActions, manageRequirements, manageRecommendations,
            rulesWorkspace: manageRequirements || manageRecommendations};
        const roles = capabilities.addSlot || capabilities.roleCreationAdmission
            || [...actions.slots.values()].some(slot => slot.capabilities.editRoles);
        const allRoles = roles ? (await getAllRoles(plan.id, manager)).map(role =>
            ({id: String(role.id), title: role.title, description: role.description ?? null})) : undefined;
        const page = presentActivityView(view, {...actions, canSelfAssign, blockedActions});
        if (plan.eventId === null) {
            page.currentEventId = null;
        } else if (plan.eventId) {
            try {
                const event = await readPermissionSourceContext(manager, {resourceType: 'event', resourceId: plan.eventId}, context.recipient);
                page.currentEventId = event.resource.resourceId;
                page.currentEventUrl = '/event/' + encodeURIComponent(event.resource.resourceId);
            } catch (error) {
                if (!(error instanceof APIError) || error.status !== 403) throw error;
            }
        }
        if (page.textFields) {
            page.textFields = page.textFields.map(field => {
                const {capabilities, editToken} = permissionActivityTextActions(context, field, actor);
                return capabilities.edit ? {...field, capabilities, editToken} : field;
            });
        }
        return {...page, capabilities, ...(allRoles ? {allRoles} : {}),
            ...preparedAccessSettingsHint(context)};
    }
    if ('sessionId' in session) {
        return withPermissionOperationActorRead(session, async (manager, recipient, comparison) => {

            // A Profile-less Everyone editor compares values with its held Session, just as the guarded writer does.
            const context = await readPermissionSourceContext(manager, resource, recipient);
            return readSlotActions(manager, context, comparison);
        });
    }
    return withPermissionResourceRead({resource, session}, readSlotActions);
}

/** Prepare the printable schedule on one admitted snapshot, bounding SQL for oversized saved plans. */
export function readPermissionActivityExport(id: string, session: PermissionResourceReadSession,
    requestedStart?: unknown): Promise<PermissionActivityPrintData> {
    return withPermissionResourceRead({resource: {resourceType: 'activity', resourceId: id}, session}, readSchedule);

    /** Select printable content using its independent information grants and the existing civil calendar. */
    async function readSchedule(manager: EntityManager, context: PermissionReadContext): Promise<PermissionActivityPrintData> {
        if (!permissionReadAllows(context, {capability: 'resource.export', responsibility: 'use'})) {
            throw new APIError('Activity export not allowed', {}, 403);
        }
        const plan = await getActivityPlanById(context.resource.resourceId, manager);
        if (!plan) throw new APIError('Activity not found', {}, 404);
        const {title, startDate, endDate} = plan;
        const window = civilDateWindow(startDate, endDate, settings.value.activityMaxDurationDays, requestedStart);
        const schedule = await readActivityScheduleRows(manager, plan.id, window.oversized ? window : undefined);
        const mayReadAll = permissionReadAllows(context, {capability: 'participants.read', responsibility: 'use'});
        return presentPermissionActivitySchedule({title, startDate, endDate,
            ...projectPermissionDescription(context, plan.description), ...await activityText(manager, context),
            slots: projectActivitySlots(schedule, context.recipient.profileId, mayReadAll)}, window);
    }
}
