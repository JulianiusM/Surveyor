/**
 * Coordinates Activity creation, deletion and linked requirements with the existing feature owners.
 * Controller adapters normalize command input and prepare receipts while feature services own calculation,
 * eligibility and locked writes. DBAL supplies source graphs and transactions.
 */

import type {
    ActivityRequirementsContract,
    ActivityRequirementsInputContract,
} from '../../types/shared/ApiSchemas';
import {listCapacityState} from '../../common/lib/listCapacity';
import type {ApiCommandPreparation} from '../../types/shared/ApiTypes';

/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {normalizeActivityProperties} from '../modules/activity/management/metadata';
import type {RequirementPageSection} from '../../types/shared/ActivityRequirementTypes';
import * as requirementService from '../modules/database/services/ActivityRequirementService';
import {summarizeActivityParticipants} from '../modules/activity/participation/participants';
import {
    toParticipantKey, toParticipantName, calculateParticipantRequirement,
} from '../../common/activity/requirements';
import {projectActivityAssignees} from '../modules/activity/allocation/autoAssignment';
import {
    getActivityRequirementAnalysis, saveActivityRequirementConfiguration, isActivityOversized,
    requireActivityDuration, requireRequirementConfiguration,
} from '../modules/activity/participation/requirements';
import {requireRecommendationContext} from '../modules/activity/participation/context';
import settings from '../modules/settings';
import {
    applyActivityProperties,
} from '../modules/activity/participation/slots';
import type {CivilDateWindow} from '../../types/shared/CivilDateTypes';
import type {
    ActivityCreationCompletion, ActivityPropertyPatch,
    ActivityRequirementUpdate,
    ActivitySlotCreationInput, ActivityCreationFormInput,
} from '../../types/server/ActivityTypes';
import type {
    PermissionCleanupAdmission, SessionLike,
} from '../../types/server/PermissionTypes';
import {assertEntityPropertyContext} from '../modules/event/linkage';

// controllers/activityController.js
import {hasAccountProfile} from './userController';
import {Request} from 'express';

import type {EntityManager} from 'typeorm';


import {ApiProblem} from '../modules/api/errors';
import {requireApiProfileId} from '../modules/api/session';
import type {ApiSessionAdmissionEvidence} from '../../types/server/ApiServerTypes';
import type {MutationResultContract} from '../../types/shared/ApiSchemas';
import {permissionAuthorityOwner, withPermissionOperationAuthority} from '../modules/permissions/management/administration';
import {withPermissionActivityAction} from '../modules/activity/management/authority';
import {requireActivityRequirementsWorkspace} from '../modules/activity/management/requirements';
import {removeImage} from '../modules/lib/files/fileCommons';
import {getHeaderImageVersion} from '../modules/lib/presentation/entityCards';
import {projectEventParticipants} from '../modules/lib/util';
import {uuidKey, sameUuid} from '../../common/lib/uuid';
import {generateUniqueId} from '../modules/lib/identity/generation';
import {fromISOtoLocal} from '../modules/lib/calendar';
import {parseCivilDate} from '../../common/lib/civilDate';


// Business logic for the Activity routes
import Joi from 'joi';
import {activityAssignmentModes, activityRoundingModes} from '../../common/generated/domainChoices';

import {ActivityPlan} from '../modules/database/entities/activity/ActivityPlan';
import {ActivitySlot} from '../modules/database/entities/activity/ActivitySlot';
import * as activityService from '../modules/database/services/ActivityService';

import {deleteRootWithPermissionState} from '../modules/permissions/management/cleanup';
import {ProfileReferenceScopeError} from '../modules/database/errors';
import * as eventService from '../modules/database/services/EventService';

import {APIError} from '../modules/lib/errors';
import {ValidationError} from '../modules/lib/errors';


// Template constant for create errors
const CREATE_TEMPLATE = 'activity/activity-create';

/**
 * Decode the direct creation form with its serialized date-keyed slots and existing Joi diagnostics.
 * Enforce the configured duration policy before materializing valid civil ranges, then check slot
 * dates/times and select supported root/slot fields. Return persistence input with blank optional
 * values normalized; this decoder neither admits the creator/Event nor opens a transaction.
 */

export function preprocessCreate(body: any): Partial<ActivityPlan> & ActivitySlotCreationInput {

    // Enforce the effective server policy before parsing or materializing slot drafts.
    if (typeof body.startDate === 'string' && typeof body.endDate === 'string'
        && parseCivilDate(body.startDate) && parseCivilDate(body.endDate)) {
        requireActivityDuration(body.startDate, body.endDate);
    }

    // Parse JSON slots object
    let slotsByDate = {};
    try {
        slotsByDate = JSON.parse(body.slots || '{}');
    } catch {
        throw new ValidationError(CREATE_TEMPLATE, 'Invalid slots JSON', {body});
    }

    // Define Joi schema for body & slots
    const timePattern = /^\d{2}:\d{2}(?::\d{2})?$/;

    const slotSchema = Joi.object({
        id: Joi.string().guid({version: ['uuidv4', 'uuidv5']}).required(),
        day: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
        pos: Joi.number().integer().required(),
        title: Joi.string().max(255).required(),
        description: Joi.string().allow(''),
        startTime: Joi.string().pattern(timePattern).allow(null),
        endTime: Joi.string().pattern(timePattern).allow(null),
        maxAssignees: Joi.number().integer().min(1).required()
    }).custom((value, helpers) => {

        // Supplied start/end times must form a positive interval; absent times retain their form meaning.
        if (value.startTime && value.endTime && value.startTime >= value.endTime) {
            return helpers.error('any.custom', {message: 'Slot end time must be after start time'});
        }
        return value;
    });

    const schema = Joi.object({
        title: Joi.string().required(),
        startDate: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
        endDate: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
        description: Joi.string().max(16000).allow('').required(),
        slots: Joi.object().pattern(
            /^\d{4}-\d{2}-\d{2}$/, Joi.array().items(slotSchema)
        ).min(1).required(),
        event_id: Joi.string().uuid().allow('').optional(),
    });

    // Validate combined payload
    const {error, value} = schema.validate(
        {...body, slots: slotsByDate},
        {abortEarly: false, allowUnknown: true}
    );
    if (error) {
        const msg = error.details.map((d: any) => d.message).join(', ');
        throw new ValidationError(CREATE_TEMPLATE, msg, {body});
    }

    // Flatten slots arrays and return sanitized data
    const flattenedSlots: Partial<ActivitySlot>[] = Object.values(value.slots).flat().map((slot: any) => ({
        id: slot.id,
        day: slot.day,
        pos: slot.pos,
        title: slot.title,
        description: slot.description ?? null,
        maxAssignees: slot.maxAssignees,
        startTime: slot.startTime ?? null,
        endTime: slot.endTime ?? null,
    }));

    // Ensure each slot date is within the start/end range
    const startDate = fromISOtoLocal(value.startDate);
    const endDate = fromISOtoLocal(value.endDate);
    for (const slot of flattenedSlots) {
        const slotDate = fromISOtoLocal(slot.day!);
        if (slotDate < startDate || slotDate > endDate) {
            throw new ValidationError(CREATE_TEMPLATE, `Slot date ${slot.day} outside range`, {body});
        }
    }

    return {
        title: value.title,
        description: value.description || null,
        startDate: value.startDate,
        endDate: value.endDate,
        slots: flattenedSlots,
        eventId: value.event_id || null,
    };
}

/**
 * Create activity plan and slots in a transaction.
 * @returns {Promise<string>} plan ID
 */

export async function createEntity(
    ownerId: string,
    planData: Partial<ActivityPlan> & ActivitySlotCreationInput,
    complete?: ActivityCreationCompletion,
    manager?: EntityManager,
    rootId?: string,
): Promise<string> {
    return await activityService.createActivityPlanTx(
        ownerId,
        planData.title!,
        planData.description!,
        planData.startDate!,
        planData.endDate!,
        planData.slots,
        planData.eventId,
        planData.headerImg,
        complete,
        manager,
        rootId,
    );
}

/**
 * Assemble the shared saved schedule and participant analysis. Versioned callers
 * may request presentation provenance; standard projections keep their
 * established fields and English fallbacks. Consumed Event participant identities
 * are qualified before grouping or self-assignment decisions, at this projection's
 * existing nontransactional read boundary.
 */

export async function fetchForView(plan: ActivityPlan, req: Request, includeNameProvenance = false, window?: CivilDateWindow) {

    // Load the same schedule and independent participant/configuration inputs for
    // both renderers; name provenance never changes authority or membership.
    const selected = window?.oversized ? window : undefined;
    const oversized = Boolean(selected);
    const slotsByDate = await activityService.getActivitySlots(plan.id, selected);
    const session = req.session;

    const slotList = Object.values(slotsByDate).flat();

    const [
        assignments,
        assigneeLists,
        allRoles,
        slotRoles,
        requirementConfig,
        eventParticipants,
        participantRoles,
    ] = await Promise.all([
        activityService.getActivitySlotAssignments(plan.id, session.profile!.id, selected),
        activityService.getActivitySlotAssigneeRows(plan.id, undefined, selected).then(projectActivityAssignees),
        activityService.getAllRoles(plan.id),
        activityService.getActivitySlotRoles(plan.id, selected),
        oversized ? Promise.resolve({plan, roleRequirements: [], overrides: [], stayRequirements: []})
            : requireRequirementConfiguration(plan.id),
        plan.event?.id ? eventService.getEventParticipantRows(plan.event.id).then(projectEventParticipants) : Promise.resolve([]),
        activityService.getParticipantRolesForPlan(plan.id, undefined, selected),
    ]);
    const textFields = await activityService.getActivityPlanTextFields(plan.id);

    let empty = 0, open = 0;

    for (const slot of slotList) {
        if (!slot) continue;
        if (slot.assignedCount === 0) empty++;
        if (listCapacityState(slot.assignedCount, slot.maxAssignees).open) open++;
    }

    const currentProfileId = uuidKey(session.profile!.id);
    const registration = eventParticipants.find((participant) => sameUuid(participant.profileId, currentProfileId));
    const canSelfAssign = !plan.event?.id || Boolean(registration) || Boolean(plan.allowExternalAssignees);
    const currentRoleIds = participantRoles.find(
        (participant) => participant.participantKey === `profile:${currentProfileId}`,
    )?.roleIds;
    const shouldShowRequirementProgress = !oversized && canSelfAssign && (
        requirementConfig.plan.assignmentMode === "REQUIRED" || assignments.length > 0
    );

    const requirementProgress = shouldShowRequirementProgress
        ? (() => {
            const requirement = calculateParticipantRequirement(
                requirementConfig.plan,
                {
                    profileId: currentProfileId,
                    arrivalDate: registration?.arrivalDate ?? undefined,
                    departureDate: registration?.departureDate ?? undefined,
                    roleIds: currentRoleIds,
                    name: registration?.name,
                },
                requirementConfig.roleRequirements,
                requirementConfig.overrides,
                requirementConfig.stayRequirements,
            );
            const assignedShifts = assignments.length;
            const remainingShifts = Math.max(requirement.requiredShifts - assignedShifts, 0);
            return {
                assignedShifts,
                requiredShifts: requirement.requiredShifts,
                remainingShifts,
                complete: remainingShifts === 0,
            };
        })()
        : undefined;

    const participantList = summarizeActivityParticipants(requirementConfig, eventParticipants, assigneeLists,
        allRoles, participantRoles, includeNameProvenance);
    return {
        plan,
        slots: slotsByDate,
        assignments,
        assigneeLists,
        participantList,
        roles: {allRoles, slotRoles},
        counters: {participants: participantList.length, open, empty},
        requirementProgress,
        canSelfAssign,
        textFields,
    };
}

/**
 * Delete the held current plan through shared permission cleanup after owner and optional scope rechecks.
 * The feature deletion uses that same manager; return its stored header for the caller's postcommit file cleanup.
 */

export async function deleteEntity(plan: Pick<ActivityPlan, 'id'>, session: SessionLike, manager?: EntityManager,
    validateScope?: PermissionCleanupAdmission) {
    return deleteRootWithPermissionState({type: 'activity', id: plan.id},
        async function removeStoredPlan(manager, current) {

            // Read the feature's own projection on this held source; the returned
            // file reference is consumed only after the record transaction commits.
            const stored = await requireActivityPlan(current.id, manager);
            await activityService.deleteActivityPlan(current.id, manager);
            return stored.headerImg ?? undefined;
        }, manager, async function admitCurrentPlan(manager, current) {
            if (!sameUuid(session.profile?.id, current.ownerId)) throw new ApiProblem('FORBIDDEN');
            await validateScope?.(manager, current);
        });
}

// ---------- API ----------
// API-specific controllers

/** Decode a direct root patch and preserve its captured parent scope in the shared locked property operation. */
export async function updateProperties(plan: ActivityPlan, body: unknown): Promise<string> {
    const patch = normalizeActivityProperties(body);
    await saveActivityProperties(plan.id, patch, plan.eventId ?? null);
    return 'Activity plan updated';
}

/** Collect only a required direct description field and retain the optional parent-context check before persistence. */
export async function updateDescription(planId: string, body: any, expectedEventId?: string | null) {
    const patch = normalizeActivityProperties({description: body?.description});
    if (patch.description === undefined) throw new APIError('Description is required', {}, 400);
    await saveActivityProperties(planId, patch, expectedEventId);
    return 'Description updated';
}

/**
 * Check the captured Event relation under the plan lock, then share the date policy and sparse writer.
 * Slot creation uses the same lock before deciding whether its date is allowed.
 */
async function saveActivityProperties(planId: string, patch: ActivityPropertyPatch, expectedEventId?: string | null): Promise<void> {

    /** Recheck saved context under the plan lock before persisting the sparse patch. */
    async function saveProperties(manager: EntityManager): Promise<void> {
        const plan = await requireRecommendationContext(manager, planId);
        assertEntityPropertyContext(plan, expectedEventId);
        await applyActivityProperties(planId, plan, patch, manager);
    }
    return activityService.withActivityTransaction(saveProperties);
}

/** Resolve the current feature root without exposing ORM absence or owner data. */
async function requireActivityPlan(id: string, manager?: EntityManager): Promise<ActivityPlan> {
    const plan = await activityService.getActivityPlanById(id, manager);
    if (!plan) throw new ApiProblem('NOT_FOUND');
    return plan;
}

/** Require the same account Profile before accepting an Activity creation upload. */
export function requireActivityCreation(session: SessionLike): void {
    requireApiProfileId(session);
    if (!hasAccountProfile(session)) throw new ApiProblem('FORBIDDEN');
}

/** Adapt validated creation by reusing the civil-date, time and slot decoder before persistence. */
export function prepareActivityCreationInput(body: ActivityCreationFormInput, eventId: string | null, headerImg?: string):
    Partial<ActivityPlan> & ActivitySlotCreationInput {

    // Adapt only wire names and grouping; form parsing still owns date/time checks.
    const grouped: Record<string, unknown[]> = {};
    for (const slot of body.slots) {
        grouped[slot.day] ??= [];
        grouped[slot.day].push({...slot, pos: slot.position, position: undefined});
    }

    // Preserve the admitted Event's stored FK spelling through the existing parser.
    const parsed = preprocessCreate({...body, slots: JSON.stringify(grouped), event_id: eventId ?? ''});
    parsed.headerImg = headerImg;
    return parsed;
}

/** Recheck original Session control and protected ownership in the held deletion transaction. */
export async function removePermissionActivityPlan(id: string, admission: ApiSessionAdmissionEvidence): Promise<void> {
    requireApiProfileId(admission.identity);
    const header = await withPermissionOperationAuthority({resourceType: 'activity', resourceId: id}, admission, [],
        async function deleteHeldActivity(manager, context) {
            if (!permissionAuthorityOwner(context.authority)) throw new ApiProblem('FORBIDDEN');
            return deleteEntity({id: context.resource.resourceId}, context.session, manager);
        });
    if (header) removeImage(header);
}

/** Select the existing requirements form on its admitted source transaction. */
async function projectActivityRequirements(currentPlan: ActivityPlan, page: number, section: RequirementPageSection,
    manager: EntityManager, visibleOverrides: ReadonlySet<string>): Promise<ActivityRequirementsContract> {
    const oversized = isActivityOversized(currentPlan);

    // Oversized reads must not call the complete configuration loader or engine.
    // The selected SQL page retains every other saved row without reading it.
    const storedPage = oversized ? await requirementService.getRequirementPage(currentPlan.id, section, page, manager) : null;
    if (storedPage?.overrides.some(row => !visibleOverrides.has(uuidKey(row.profileId)))) {
        throw new ApiProblem('FORBIDDEN');
    }
    const data = storedPage ? {...storedPage, plan: currentPlan, participants: [],
        capacitySummary: {availableSlots: 0, requiredSlots: 0, difference: 0, configurationComplete: false},
        calculationContext: {participants: [], assignedShiftCounts: {}, slots: []}, overrideTargets: []}
        : await getRequirements(currentPlan.id, true, manager);
    const allRoles = storedPage ? [...storedPage.roleRequirements, ...storedPage.overrides].flatMap(row => row.role ? [row.role] : [])
        : await activityService.getAllRoles(currentPlan.id, manager);
    const plan = data.plan;

    // Select scalars from each persistence result before it crosses the versioned
    // boundary. Numeric database handles become strings here; the shared
    // controller, persistence and requirement engines keep their numeric contract.
    return {
        ...(storedPage ? {paging: {readOnly: true, section, page: storedPage.page, pages: storedPage.pages,
                total: storedPage.total, pageSize: 100 as const, maxDurationDays: settings.value.activityMaxDurationDays}} : {}),
        plan: {id: plan.id, assignmentMode: plan.assignmentMode, generalRequiredShifts: plan.generalRequiredShifts ?? null,
            roundingMode: plan.roundingMode ?? null, bindingDeadline: plan.bindingDeadline?.toISOString() ?? null,
            startDate: plan.startDate, endDate: plan.endDate, allowOverfillAfterFull: Boolean(plan.allowOverfillAfterFull),
            allowExternalAssignees: Boolean(plan.allowExternalAssignees), allowArrivalDayEvening: Boolean(plan.allowArrivalDayEvening),
            allowDepartureDayMorning: Boolean(plan.allowDepartureDayMorning)},
        roleRequirements: data.roleRequirements.map(row => ({roleId: String(row.roleId), requiredShifts: row.requiredShifts})),
        stayRequirements: data.stayRequirements.map(row => ({stayDays: row.stayDays, requiredShifts: row.requiredShifts})),
        overrides: data.overrides.filter(row => visibleOverrides.has(uuidKey(row.profileId)))
            .map(row => ({id: row.id == null ? undefined : String(row.id), profileId: row.profileId,
            roleId: row.roleId == null ? null : String(row.roleId),
            requiredShifts: row.requiredShifts, profileName: row.profile?.name ?? null})),
        participants: data.participants.map(row => ({participantKey: row.participantKey, name: row.name ?? null,
            roleIds: (row.roleIds ?? []).map(String), requiredShifts: row.requiredShifts, assignedShifts: row.assignedShifts,
            remainingShifts: row.remainingShifts, source: row.source, attendanceDays: row.attendanceDays,
            attendance: {arrivalDate: row.attendance?.arrivalDate ?? null, departureDate: row.attendance?.departureDate ?? null},
            roles: row.roles, assignmentMode: row.assignmentMode})),
        capacitySummary: {availableSlots: data.capacitySummary.availableSlots, requiredSlots: data.capacitySummary.requiredSlots,
            difference: data.capacitySummary.difference, configurationComplete: data.capacitySummary.configurationComplete},
        calculationContext: {
            participants: data.calculationContext.participants.map(row => ({profileId: row.profileId ?? null,
                name: row.name ?? null, arrivalDate: row.arrivalDate ?? null, departureDate: row.departureDate ?? null,
                roleIds: (row.roleIds ?? []).map(String)})),
            assignedShiftCounts: data.calculationContext.assignedShiftCounts,
            slots: data.calculationContext.slots.map(slot => ({id: slot.id, day: slot.day,
                startTime: slot.startTime ?? null, endTime: slot.endTime ?? null, maxAssignees: slot.maxAssignees ?? null,
                roles: slot.roles.map(role => ({...role, roleId: String(role.roleId)}))})),
        },
        overrideTargets: data.overrideTargets.map(row => ({key: row.key, profileId: row.profileId, label: row.label,
            nameIsFallback: row.nameIsFallback === true, arrivalDate: row.arrivalDate, departureDate: row.departureDate})),
        allRoles: allRoles.map(role => ({id: String(role.id), title: role.title, description: role.description ?? null})),
    };
}

/** Read the existing linked requirements workspace with all consumed information independently checked. */
export function readPermissionActivityRequirementWorkspace(id: string, admission: ApiSessionAdmissionEvidence,
    page: number, section: RequirementPageSection): Promise<ActivityRequirementsContract> {
    return withPermissionActivityAction(id, admission, async (manager, context) => {
        const visible = await requireActivityRequirementsWorkspace(manager, context);
        return projectActivityRequirements(context.plan, page, section, manager, visible);
    });
}

/** Preserve the native override writer on the same original-Session and Activity transaction. */
export async function savePermissionActivityRequirementWorkspace(id: string, input: ActivityRequirementsInputContract,
    admission: ApiSessionAdmissionEvidence, prepare: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    const {removedOverrideIds = [], ...settings} = input;
    const draft = preprocessRequirementUpdate(settings);
    const before = await requirementService.getRequirementConfiguration(id, undefined, false);
    const references = (before?.overrides ?? []).map(row => row.profileId)
        .filter((id): id is string => typeof id === 'string');
    const candidates = draft.overrides.map(row => row.profileId)
        .filter((id): id is string => typeof id === 'string');

    /** Requalify both submitted and removed rows on the held native workspace before preserving all hidden references. */
    return withPermissionActivityAction(id, admission, async function saveWorkspace(manager, context, heldReferences) {
        const visible = await requireActivityRequirementsWorkspace(manager, context);
        const current = await requirementService.getRequirementConfiguration(context.plan.id, manager, false);
        const existing = new Map(current?.overrides.map(row => [String(row.id), uuidKey(row.profileId)]));

        // A caller cannot replace an invisible saved override by using its handle with a visible Profile.
        if (draft.overrides.some(row => !row.profileId || !visible.has(uuidKey(row.profileId))
            || row.id !== undefined && !visible.has(existing.get(String(row.id)) ?? ''))
            || removedOverrideIds.some(removed => !visible.has(existing.get(removed) ?? ''))) throw new ApiProblem('FORBIDDEN');

        // Check held Profile integrity only for candidates qualified by this Event's current override scope.
        const held = new Set(heldReferences.map(reference => uuidKey(reference.id)));
        if (candidates.some(candidate => !held.has(uuidKey(candidate)))) throw new ProfileReferenceScopeError('missing-profile');
        await saveActivityRequirementConfiguration(context.plan.id, draft, removedOverrideIds, manager);
        const result = {changed: true};
        prepare(result);
        return result;
    }, references, candidates);
}

/** Decode the existing requirement form into its optional settings and replacement row sets. */
function preprocessRequirementUpdate(body: any) {

    // Keep row validation separate from plan settings; domain eligibility is checked under the later plan lock.
    const roleRequirementSchema = Joi.object({
        roleId: Joi.number().integer().positive().required(),
        requiredShifts: Joi.number().integer().min(0).required(),
    });

    const stayRequirementSchema = Joi.object({
        stayDays: Joi.number().integer().positive().required(),
        requiredShifts: Joi.number().integer().min(0).required(),
    });

    const overrideSchema = Joi.object({
        id: Joi.number().integer().positive().optional(),
        roleId: Joi.number().integer().positive().allow(null),
        profileId: Joi.string().uuid().required(),
        requiredShifts: Joi.number().integer().min(0).required(),
    });

    const schema = Joi.object({
        assignmentMode: Joi.string().valid(...activityAssignmentModes).optional(),
        generalRequiredShifts: Joi.number().integer().min(0).allow(null).optional(),
        roundingMode: Joi.string().valid(...activityRoundingModes).allow(null).optional(),
        bindingDeadline: Joi.alternatives()
            .try(Joi.date().iso(), Joi.string().allow(null, ""))
            .optional()
            .custom((value, _helpers) => {

                // The legacy form uses a blank deadline as an explicit clear operation.
                if (typeof value === "string" && value.trim() === "") {
                    return null;
                }
                return value;
            }),
        allowOverfillAfterFull: Joi.boolean().optional(),
        allowExternalAssignees: Joi.boolean().optional(),
        allowArrivalDayEvening: Joi.boolean().optional(),
        allowDepartureDayMorning: Joi.boolean().optional(),
        roleRequirements: Joi.array().items(roleRequirementSchema).default([]),
        stayRequirements: Joi.array().items(stayRequirementSchema).unique('stayDays').default([]),
        overrides: Joi.array().items(overrideSchema).default([]),
    });

    // Preserve collected form diagnostics and the original optional-field/array-default semantics.
    const {error, value} = schema.validate(body, {abortEarly: false, allowUnknown: true});
    if (error) {
        const msg = error.details.map((d: any) => d.message).join(', ');
        throw new APIError(msg, body, 400);
    }

    return value as ActivityRequirementUpdate;
}

/** Project the existing saved requirement analysis through the shared presentation.
 * The versioned projection may retain missing-name origin for reactive client
 * localization; direct callers keep the exact existing response shape. */
export async function getRequirements(planId: string, includeNameProvenance = false, manager?: EntityManager) {
    const {requirementConfig, analysis, allRoles, eventParticipants, calculation} = await getActivityRequirementAnalysis(planId, manager);
    const roleTitles = new Map(allRoles.map((role) => [Number(role.id), role.title]));
    const participants = analysis.participants.map((participant) => ({
        ...participant,
        roles: (participant.roleIds || [])
            .map((roleId) => roleTitles.get(roleId))
            .filter((title): title is string => Boolean(title && title !== 'default')),
        assignmentMode: requirementConfig.plan.assignmentMode,
    }));

    const overrideTargets = eventParticipants.map((participant) => ({
        key: toParticipantKey({...participant, profileId: participant.profileId ? uuidKey(participant.profileId) : participant.profileId}),
        profileId: participant.profileId ? uuidKey(participant.profileId) : null,
        label: toParticipantName(participant),
        ...(includeNameProvenance ? {nameIsFallback: !participant.name} : {}),
        arrivalDate: participant.arrivalDate ?? null,
        departureDate: participant.departureDate ?? null,
    }));

    return {
        ...requirementConfig,
        participants,
        capacitySummary: analysis.capacitySummary,
        calculationContext: {
            participants: calculation.participants,
            assignedShiftCounts: calculation.assignedShiftCounts,
            slots: calculation.slots,
        },
        overrideTargets,
    };
}

/** Save one coherent requirements configuration under the existing plan lock.
 * Explicit versioned removal IDs supplement the omission-retention rule;
 * permissions, current membership checks and persistence remain with their owners. */
export async function updateRequirements(planId: string, body: any, removedOverrideIds: readonly string[] = []) {

    // Decode the request before the feature reads its expected context and enters
    // the existing transaction; all locked decisions stay with that owner.
    await saveActivityRequirementConfiguration(planId, preprocessRequirementUpdate(body), removedOverrideIds);
    return 'Requirements updated';
}
