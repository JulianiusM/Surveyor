/**
 * Coordinates Activity direct/versioned adapters with participation, requirements and recommendation owners.
 * Controllers normalize transport input, qualify current actors/fields, prepare bounded wire/print data
 * and preserve each command's response boundary. Feature owners retain calculation, eligibility,
 * warning and locked write decisions; DBAL supplies source graphs and transactions. Live legacy views
 * remain distinct from prepared normalized readers until the authorized coherent cutover.
 */

import type {
    ActivityAdminBaselineContract,
    ActivityAssignmentInputContract,
    ActivityCreateContextContract,
    ActivityCreateInputContract,
    ActivityCreatedContract,
    ActivityDefaultsBaselineContract,
    ActivityDuplicateContract,
    ActivityEventOptionsContract,
    ActivityHeaderBaselineContract,
    ActivityMetadataContract,
    ActivityMetadataPatchContract,
    ActivityNewSlotContract,
    ActivityOrderBaselineContract,
    ActivityOrderInputContract,
    ActivityParticipantContract,
    ActivityRecommendationApplicationContract,
    ActivityRecommendationApplyResultContract,
    ActivityRecommendationJobResultContract,
    ActivityRecommendationPreviewContract,
    ActivityRecommendationQueuedContract,
    ActivityRecommendationReviewContract,
    ActivityRecommendationsContract,
    ActivityRequirementsContract,
    ActivityRequirementsInputContract,
    ActivityRoleAssignmentsInputContract,
    ActivityRoleInputContract,
    ActivitySettingsContract,
    ActivitySlotBaselineContract,
    ActivitySlotPatchContract,
    ActivitySlotViewContract,
    ActivityTextFieldInputContract,
    ActivityTextFieldPatchContract,
    ActivityViewContract,
    ActivityWarningTargetContract,
    ActivityWeekContract,
    EntityAccessContract,
    EventAutomaticArchivalInputContract,
    PermissionDefaultsPatchContract,
} from '../../types/shared/ApiSchemas';
import {listCapacityState} from '../../common/lib/listCapacity';
import {projectEntityHeader} from '../modules/lib/presentation/entityCards';
import {presentActivityParticipant, presentActivityView,
    presentActivityRecommendationSlot as activityRecommendationSlot,
    presentActivityRecommendationJob as activityRecommendationJob,
    presentActivityRecommendationWarnings as activityRecommendationWarnings} from '../modules/activity/reading/presentation';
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

import type {EntityDetailView} from '../../types/server/GuestFlowTypes';
import { defaultPermissionValues as activityDefaultValues, readEntityDefaultsBaseline, updateEntityDefaults, readEntityAdministratorBaseline, updateEntityAdministrator, completeDefaults, readEntitySettingsAccess, entityCreationPermissionContext } from './entity/access';
import {entityDuplicateAvailability, getEntityPropertyPresentation} from './entity/properties';
import {normalizeActivityProperties} from '../modules/activity/management/metadata';
import {rootHeaderToken} from '../modules/entityHeader';
import type {RequirementPageSection} from '../../types/shared/ActivityRequirementTypes';
import * as requirementService from '../modules/database/services/ActivityRequirementService';
import {summarizeActivityParticipants} from '../modules/activity/participation/participants';
import {
    toParticipantKey, toParticipantName, calculateParticipantRequirement,
} from '../../common/activity/requirements';
import {
    projectActivityAssignees, queueAutoGenerateRecommendations,
    getAutoRecommendationJob,
} from '../modules/activity/allocation/autoAssignment';
import {
    getActivityRequirementAnalysis, saveActivityRequirementConfiguration, isActivityOversized,
    requireActivityDuration, requireRequirementConfiguration,
} from '../modules/activity/participation/requirements';
import {requireRecommendationContext} from '../modules/activity/participation/context';
import settings from '../modules/settings';
import {
    quickAddSlot, updateSlotDescription, updateSlotAttr, activitySlotFieldPermission, applyActivityProperties,
    authorizeSelfAssignment, addActivityRole, updateRoleAssignments, assignActivityAssignmentRole,
    unassignActivityAssignmentRole, activityPermissions, activitySelfAssignmentDeadlineClosed,
} from '../modules/activity/participation/slots';
import type {CivilDateWindow} from '../../types/shared/CivilDateTypes';
import type {
    PermissionActivityPrintData, RecommendationJobView, ActivityCreationCompletion, ActivityPropertyPatch,
    AssignmentWarningPreview, RecommendationWarningResult, RecommendationGenerationOutcome,
    RecommendationApplicationSummary, ActivityRequirementUpdate, ActivityPropertyTransportContext,
    ActivitySlotCreationInput, ActivitySlotPosition, ActivitySlotViewWithActions, ActivityCreationFormInput,
} from '../../types/server/ActivityTypes';
import type {
    PermissionCleanupAdmission, PermBundle, PermView, PermType, SessionLike,
} from '../../types/server/PermissionTypes';
import {readPermissionActivityExport} from '../modules/activity/reading/reading';
import {prepareActivityDuplicateSlots} from '../modules/activity/reading/presentation';
import {
    getRecommendations, getRecommendationWarningPreview, applyRecommendations, getAssignmentWarningPreview,
} from '../modules/activity/recommendations/recommendations';

import {
    authorizeEventLink, getEventLinkOptions, readEventLinkSelection, assertEntityPropertyContext,
    readAuthorizedEventUrl, getEntityViewAdmission, projectEntitySettingsEvent,
} from '../modules/event/linkage';

// controllers/activityController.js
import {hasAccountProfile} from './userController';
import {Request} from 'express';

import type {EntityManager} from 'typeorm';

import {comparisonToken, entityTag, requireFieldComparison} from '../modules/api/transport';
import {archiveEntity, getArchivePresentations, restoreEntity, setAutomaticArchival} from '../modules/entityArchival';
import {entityMethodPermission, entityPropertyPermission} from '../modules/permissions/legacy/declarations';
import {buildPermBundle, evaluateSubject, isOwner} from '../modules/permissions/legacy/evaluation';
import {saveDefaultPermsFromBody} from '../modules/permissions/legacy/defaults';

import {ApiProblem} from '../modules/api/errors';
import {requireApiProfileId} from '../modules/api/session';
import type {ApiSessionAdmissionEvidence} from '../../types/server/ApiServerTypes';
import type {MutationResultContract} from '../../types/shared/ApiSchemas';
import {withPermissionOperationAuthority} from '../modules/permissions/management/administration';
import {withPermissionActivityAction} from '../modules/activity/management/authority';
import {requireActivityRequirementsWorkspace} from '../modules/activity/management/requirements';
import {
    checkNewImage, removeImage, performImageSwap,
} from '../modules/lib/files/fileCommons';
import * as adminService from '../modules/database/services/EntityAdminService';
import {getHeaderImageVersion} from '../modules/lib/presentation/entityCards';
import {projectEventParticipants} from '../modules/lib/util';
import {uuidKey, sameUuid, resolveUuidReferences} from '../../common/lib/uuid';
import {generateUniqueId} from '../modules/lib/identity/generation';
import {fromISOtoLocal} from '../modules/lib/calendar';
import {civilDateWeeks, civilDateWindow, parseCivilDate} from '../../common/lib/civilDate';
import {archiveKey} from '../modules/archive/policy';


// Business logic for the Activity routes
import Joi from 'joi';
import {activityAssignmentModes, activityRoundingModes} from '../../common/generated/domainChoices';

import {ActivityPlan} from '../modules/database/entities/activity/ActivityPlan';
import {ActivitySlot} from '../modules/database/entities/activity/ActivitySlot';
import * as activityService from '../modules/database/services/ActivityService';

import {deleteRootWithPermissionState} from '../modules/permissions/management/cleanup';
import * as eventService from '../modules/database/services/EventService';

import {APIError} from '../modules/lib/errors';
import {ValidationError} from '../modules/lib/errors';

import type {EntityBase} from '../../types/server/UserTypes';
import {createTextField, updateTextField, deleteTextField} from '../modules/activity/participation/text';
import {presentActivitySchedule, presentPermissionActivitySchedule} from '../modules/activity/reading/exports';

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
 * Prepare the existing printable schedule and its counters without changing
 * dates, assignments or admission. Participants are distinct assigned profiles
 * plus registrations in this plan's linked event, as in the detail projection.
 */
export async function getScheduleExport(plan: ActivityPlan, requestedStart?: unknown) {
    const window = civilDateWindow(plan.startDate, plan.endDate, settings.value.activityMaxDurationDays, requestedStart);

    // Select the same participant sources as the detail owner; the DBAL counts
    // their UUID union without loading names or a second participant roster.
    const [slotsByDate, assigneeLists, slotRoles, textFields, participantCount] = await Promise.all([
        activityService.getActivitySlots(plan.id, window.oversized ? window : undefined),
        activityService.getActivitySlotAssigneeRows(plan.id, undefined, window.oversized ? window : undefined).then(projectActivityAssignees),
        activityService.getActivitySlotRoles(plan.id, window.oversized ? window : undefined),
        activityService.getActivityPlanTextFields(plan.id),
        activityService.countActivityPlanParticipants(plan.id, plan.event?.id ?? null),
    ]);

    return presentActivitySchedule(plan, slotsByDate, assigneeLists, slotRoles, textFields, participantCount, window);
}

/** Prepare the actual print renderer's input only from the current normalized export projection.
 * The existing route remains on its legacy owner until coherent cutover is authorized. */
export async function getPermissionScheduleExport(id: string, session: Parameters<typeof readPermissionActivityExport>[1],
    requestedStart?: unknown): Promise<PermissionActivityPrintData> {
    const content = await readPermissionActivityExport(id, session);
    const window = civilDateWindow(content.startDate, content.endDate, settings.value.activityMaxDurationDays, requestedStart);
    return presentPermissionActivitySchedule(content, window);
}

/**
 * Read structural slots for the independently admitted duplication form, preserving stored order/counts.
 * The later wire collector selects fields and generates fresh draft identities; saved assignments stay with the source.
 */

async function fetchForDuplicate(plan: ActivityPlan, _session: Request['session']) {
    return await activityService.getActivitySlots(plan.id);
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
            if (!isOwner(session, current.ownerId)) throw new ApiProblem('FORBIDDEN');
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
 * Keep context/field admission in the DBAL callback, then invoke the shared date policy.
 * The callback holds the root lock through generated-work invalidation and the final write;
 * concurrent slot creation takes the same lock before deciding whether its date is allowed.
 */
async function saveActivityProperties(planId: string, patch: ActivityPropertyPatch, expectedEventId?: string | null,
    transport?: ActivityPropertyTransportContext): Promise<ActivityMetadataContract | void> {

    /** Recheck saved context and optional versioned field evidence under the plan lock,
     * then persist the sparse patch and prepare its requested result before commit. */
    async function saveProperties(manager: EntityManager): Promise<ActivityMetadataContract | void> {

        // Acquire the current parent/plan context before interpreting an earlier
        // relationship or projecting any field that the adapter may compare.
        const plan = await requireRecommendationContext(manager, planId);
        assertEntityPropertyContext(plan, expectedEventId);

        // The v1 adapter adds current field authority and its reviewed baseline inside
        // this existing transaction. Direct callers retain their established checks.
        if (transport) {
            const permissions = await activityPermissions(plan, transport.session, manager);
            for (const field of Object.keys(patch) as Array<keyof ActivityPropertyPatch>) {
                if (!permissions.has(entityPropertyPermission('activity', field)!)) throw new ApiProblem('FORBIDDEN');
            }
            const baseline = activityMetadataProjection(plan, permissions);
            requireFieldComparison(transport.token, activityMetadataToken(plan, baseline, transport.session), Object.keys(patch));
        }

        // Domain range checks, recommendation invalidation and the sparse write
        // use the already locked plan and this same transaction manager.
        await applyActivityProperties(planId, plan, patch, manager);
        if (transport) {

            // The held lock projection contains no Event. Read the actual domain
            // result on this same manager so inherited archival state agrees with
            // GET, retaining this operation's precommit result preparation.
            const saved = await requireActivityPlan(plan.id, manager);
            const result = activityMetadataProjection(saved, await activityPermissions(saved, transport.session, manager));
            transport.prepare?.(result);
            return result;
        }
    }
    return activityService.withActivityTransaction(saveProperties);
}

/** Persist the admitted partial slot order through its existing DBAL dispatch and retain the direct success message. */
export async function reorderSlots(id: string, order: ActivitySlotPosition[]) {
    await activityService.reorderActivitySlots(id, order);
    return 'Order saved';
}

/** Remove an already admitted signup through its existing row deletion without introducing an allocation or archive operation. */
export async function deleteAssignment(assignId: number) {
    await activityService.deleteActivitySlotAssignment(assignId);
    return 'Assignment removed';
}

/** Remove an already admitted slot through the existing DBAL and retain its dependent foreign-key cleanup. */
export async function deleteSlot(slotId: string) {
    await activityService.deleteActivitySlot(slotId);
    return 'Slot deleted';
}

/** Delegate replacement/reference persistence and upload-failure cleanup to the existing image-swap owner. */
async function updateHeaderImg(entity: EntityBase, file?: Express.Multer.File) {
    await performImageSwap(entity, activityService.updateHeaderImage, file);
    return 'Image updated';
}

/** Use the same image-swap lifecycle without a new upload, preserving its established previous-file cleanup. */
async function deleteHeaderImg(entity: EntityBase) {
    await performImageSwap(entity, activityService.updateHeaderImage);
    return 'Image deleted';
}

/** Resolve the current feature root without exposing ORM absence or owner data. */
async function requireActivityPlan(id: string, manager?: EntityManager): Promise<ActivityPlan> {
    const plan = await activityService.getActivityPlanById(id, manager);
    if (!plan) throw new ApiProblem('NOT_FOUND');
    return plan;
}

/** Match the item method's independent creator grant and parent fallback. */
async function activityItemPermissions(plan: ActivityPlan, slot: ActivitySlot, session: SessionLike, manager?: EntityManager): Promise<PermView> {
    return evaluateSubject({kind: 'item', item: {entityType: 'activitySlot', entityId: slot.id,
            ownerId: slot.profileId, eventId: plan.eventId}, parent: {entityType: 'activity', entityId: plan.id,
            ownerId: plan.ownerId, eventId: plan.eventId}}, session, undefined, manager);
}

/** Root methods authorize independently of page admission, including public grants. */
async function requireActivityMethod(id: string, permission: PermType, session: SessionLike) {
    const plan = await requireActivityPlan(id);
    const permissions = await activityPermissions(plan, session);
    if (!permissions.has(permission)) throw new ApiProblem('FORBIDDEN');
    return {plan, permissions};
}

/** Child identifiers are scoped before any feature mutation or private projection. */
async function requireActivitySlot(id: string, slotId: string, session: SessionLike) {
    const plan = await requireActivityPlan(id);
    const slot = await activityService.getActivitySlotById(slotId);
    if (!slot || !sameUuid(slot.entityId, id)) throw new ApiProblem('NOT_FOUND');
    return {plan, slot, permissions: await activityItemPermissions(plan, slot, session)};
}

/** Build the shared permission bundle only for calls which consume that owner. */
async function activityPermissionBundle(plan: ActivityPlan, session: SessionLike): Promise<PermBundle> {
    const slots = await activityService.getActivitySlotsFlat(plan.id);
    return buildPermBundle({entityType: 'activity', entityId: plan.id, ownerId: plan.ownerId, eventId: plan.eventId},
        slots.map(slot => ({entityType: 'activitySlot', entityId: slot.id, ownerId: slot.profileId, eventId: plan.eventId})), session);
}

/** Shared property policy selects values individually rather than leaking a whole root into an editor. */
function activityMetadataProjection(plan: ActivityPlan, permissions: PermView): ActivityMetadataContract {
    const values: ActivityMetadataContract['values'] = {};
    const editableFields: ActivityMetadataContract['editableFields'] = [];

    // Select each field through its own property grant; a partial editor must not
    // receive other values merely because they share the same metadata response.
    for (const field of ['title', 'description', 'startDate', 'endDate'] as const) {
        if (!permissions.has(entityPropertyPermission('activity', field)!)) continue;
        editableFields.push(field);
        if (field === 'description') values.description = plan.description ?? null;
        else values[field] = plan[field];
    }

    // Keep the existing root/link/archive context separate from the editable value set.
    return {entityType: 'activity', id: plan.id, values, editableFields, currentEventId: plan.eventId ?? null,
        archived: Boolean(plan.archivedAt), inheritedArchived: Boolean(plan.event?.archivedAt)};
}

/** Metadata refresh and comparisons contain only fields currently visible to this actor. */
function activityMetadataToken(plan: ActivityPlan, data: ActivityMetadataContract, session: SessionLike): string {
    return comparisonToken('activity-meta', uuidKey(plan.id), session, data.values);
}

/** Public creation definitions preserve the audience matrix without disclosing an existing plan. */
export function activityFormContext(): ActivityCreateContextContract {
    return {...entityCreationPermissionContext('activity'), maxDurationDays: settings.value.activityMaxDurationDays};
}

/** Initial creation retains account-only admission; duplicate GET has its own method grant. */
export function readActivityCreateContext(session: SessionLike): ActivityCreateContextContract {
    requireApiProfileId(session);
    if (!hasAccountProfile(session)) throw new ApiProblem('FORBIDDEN');
    return activityFormContext();
}



/** Shared field methods define every slot capability; presentation never grants authority. */
function activitySlotCapabilities(permissions: PermView): NonNullable<ActivitySlotViewContract['capabilities']> {

    /** Evaluate the feature-owned field rule without deriving a write grant from a displayed control. */
    function allowed(field: keyof ActivitySlotPatchContract): boolean {
        const rule = activitySlotFieldPermission(field);
        return permissions.allow(rule.permission, rule.parent);
    }
    return {editTitle: allowed('title'), editDescription: allowed('description'), editMeta: allowed('startTime'),

        // The inline title/capacity guard intentionally differs from the
        // modal's meta fallback and the field-specific server authorization.
        inlineMetadataAdmission: permissions.allow('EDIT_META', 'ITEM_EDIT'),
        editCapacity: allowed('maxAssignees'), editRoles: allowed('roles'), manageAssignments: allowed('roles'),
        remove: permissions.allow('ITEM_DELETE', 'ITEM_DELETE')};
}

/** Token values mirror only editable wire fields, including canonical role
 * identities, so the read baseline and conditional write share one projection. */
function activitySlotValues(slot: ActivitySlot, roles: number[], permissions: PermView): ActivitySlotPatchContract {
    const capabilities = activitySlotCapabilities(permissions);
    return {...(capabilities.editTitle ? {title: slot.title} : {}),
        ...(capabilities.editDescription ? {description: slot.description ?? null} : {}),
        ...(capabilities.editMeta ? {startTime: slot.startTime ?? null, endTime: slot.endTime ?? null} : {}),
        ...(capabilities.editCapacity ? {maxAssignees: slot.maxAssignees ?? null} : {}),
        ...(capabilities.editRoles ? {roles: roles.map(String)} : {})};
}

/** Project the approved Vue civil calendar through the same pure owner used by
 * creation. This versioned presentation adapter performs no reads or writes;
 * shared presentation, domain calculations and printable output keep their owners. */
export function projectActivityScheduleWeeks(startDate: string, endDate: string): ActivityWeekContract[] {
    return civilDateWeeks(startDate, endDate);
}

/** Read Activity schedule and authorized participant output through the existing view and requirement owners. */
export async function readActivityPlan(id: string, session: SessionLike, _view?: EntityDetailView, query?: Readonly<Record<string, unknown>>) {
    const profileId = requireApiProfileId(session);
    const plan = await requireActivityPlan(id);
    const permissions = await activityPermissions(plan, session);
    if (await getEntityViewAdmission('activity', plan, session, undefined, permissions) !== 'render') throw new ApiProblem('FORBIDDEN');

    // Existing production owners calculate counts, attendance and saved requirement progress.
    // The transport never spreads an ORM root, assignment, profile or event into its response.
    const window = civilDateWindow(plan.startDate, plan.endDate, settings.value.activityMaxDurationDays, query?.windowStart);
    const source = await fetchForView(plan, {session} as Request, true, window);
    const bundle = await activityPermissionBundle(plan, session);
    const slots: ActivitySlotViewWithActions[] = [];
    for (const slot of Object.values(source.slots).flat()) {
        const itemPermissions = bundle.item(slot.id);
        const visible = itemPermissions.allow('ACCESS_PARTICIPANTS', 'ACCESS_PARTICIPANTS');
        const assigned = source.assigneeLists[uuidKey(slot.id)] ?? [];
        const own = assigned.find(assignment => sameUuid(assignment.profileId, profileId));
        const configured = source.roles.slotRoles[uuidKey(slot.id)] ?? [];
        const values = activitySlotValues(slot, configured.map(role => role.id), itemPermissions);
        const roles = configured.map(role => {

            // A role remains visible while its holder's identity and removable
            // assignment handle follow the independent participant permission.
            const assignee = assigned.find(assignment => assignment.roles.includes(role.name));
            return {id: String(role.id), name: role.name, maxQty: role.maxQty, assignedQty: role.assignedQty,
                assignmentId: visible && assignee ? String(assignee.id) : null,
                assigneeName: visible && assignee ? assignee.name : null, self: sameUuid(assignee?.profileId, profileId)};
        });
        slots.push({id: slot.id, day: slot.day, position: slot.pos, title: slot.title, description: slot.description ?? null,
            startTime: slot.startTime ?? null, endTime: slot.endTime ?? null, maxAssignees: slot.maxAssignees ?? null,
            assignedCount: slot.assignedCount, selfAssigned: Boolean(own), selfRoles: own?.roles ?? [], roles,
            assignees: visible ? assigned.map(assignment => ({assignmentId: String(assignment.id), name: assignment.name, roles: assignment.roles})) : [],
            capabilities: activitySlotCapabilities(itemPermissions), editToken: comparisonToken('activity-slot', uuidKey(slot.id), session, values)});
    }

    // Keep the complete participant calculation internal and serialize only the independently admitted roster projection.
    const participants: ActivityParticipantContract[] = [];
    if (permissions.has('ACCESS_PARTICIPANTS')) {
        for (const participant of source.participantList) {

            // Whitelist the existing status fields; attendance is bounded rather
            // than exposing a registration/profile row or future source fields.
            participants.push(presentActivityParticipant(participant, permissions.has('ACCESS_PARTICIPANTS')));
        }
    }
    const currentEventUrl = await readAuthorizedEventUrl(plan.event, session);
    const metadata = activityMetadataProjection(plan, permissions);
    const owner = isOwner(session, plan.ownerId);
    const legacyView = {
        entityType: 'activity', id, title: plan.title, description: plan.description ?? null,
        startDate: plan.startDate, endDate: plan.endDate, ...projectEntityHeader('activity', plan),
        currentEventId: plan.eventId ?? null, currentEventUrl, archived: Boolean(plan.archivedAt),
        inheritedArchived: Boolean(plan.event?.archivedAt), assignmentMode: plan.assignmentMode, canSelfAssign: source.canSelfAssign,
        allowOverfillAfterFull: Boolean(plan.allowOverfillAfterFull), bindingDeadline: plan.bindingDeadline?.toISOString() ?? null,
        requirementProgress: source.requirementProgress ?? null, slots, window,
        weeks: projectActivityScheduleWeeks(window.startDate, window.endDate),
        allRoles: source.roles.allRoles.map(role => ({id: String(role.id), title: role.title, description: role.description ?? null})),
        textFields: source.textFields.map(field => ({id: field.id, title: field.title, text: field.text ?? '',
            editToken: comparisonToken('activity-text', uuidKey(field.id), session, {text: field.text ?? '',
                ...(permissions.has('MANAGE_REQUIREMENTS') ? {title: field.title} : {})}),
            capabilities: {edit: permissions.has('ACCESS_VIEW'), editTitle: permissions.has('MANAGE_REQUIREMENTS'), delete: permissions.has('MANAGE_REQUIREMENTS')}})),
        participants, counters: {participants: permissions.has('ACCESS_PARTICIPANTS') ? source.counters.participants : null,
            open: source.counters.open, empty: source.counters.empty},
        orderToken: comparisonToken('activity-order', uuidKey(plan.id), session, {order: slots.map(slot => ({slotId: slot.id, position: slot.position}))}),
        capabilities: {editTitle: metadata.editableFields.includes('title'), editDescription: metadata.editableFields.includes('description'),
            editDates: metadata.editableFields.includes('startDate') || metadata.editableFields.includes('endDate'),
            addSlot: permissions.has('ITEM_ADD'), reorderSlots: permissions.has('ITEM_EDIT'),
            manageSettings: Boolean(metadata.editableFields.length || permissions.any('MANAGE_PERMISSIONS', 'EDIT_META', 'DATA_DUPLICATE', 'DATA_EXPORT') || owner),

            // Role creation has a separate browser EDIT_META admission;
            // its unchanged server operation still requires MANAGE_ASSIGNMENTS.
            manageRequirements: permissions.has('MANAGE_REQUIREMENTS'), manageRecommendations: permissions.has('MANAGE_ASSIGNMENTS'),
            roleCreationAdmission: permissions.has('EDIT_META'), exportSchedule: permissions.has('DATA_EXPORT'),

            // The retained advanced destination is a root grant on linked plans;
            // empty schedules and unrelated item grants do not change its visibility.
            rulesWorkspace: Boolean(plan.eventId && permissions.any('MANAGE_REQUIREMENTS', 'MANAGE_ASSIGNMENTS')),
            duplicate: Boolean(session.auth?.user && permissions.has('DATA_DUPLICATE')), remove: owner},
    } satisfies ActivityViewContract;


    // Existing action and comparison owners provide this live context explicitly; staged ordinary readers omit it.
    const data = presentActivityView(legacyView, {capabilities: legacyView.capabilities,
        orderToken: legacyView.orderToken, canSelfAssign: legacyView.canSelfAssign,
        slots: new Map(slots.map(slot => [slot.id, {capabilities: slot.capabilities, editToken: slot.editToken}])),
        textFields: new Map((legacyView.textFields ?? []).map(field => [field.id,
            {capabilities: field.capabilities, editToken: field.editToken}]))});
    return {data, etag: entityTag('activity-view', {profileId, data})};
}

/** Creation reuses existing validation, root/slot transaction and audience persistence in their established order. */
export async function createActivityPlan(body: ActivityCreateInputContract, file: Express.Multer.File | undefined, session: SessionLike,
    prepare?: ApiCommandPreparation<ActivityCreatedContract>, persisted?: ActivityCreationCompletion): Promise<ActivityCreatedContract> {
    readActivityCreateContext(session);
    checkNewImage(file);
    const event = await authorizeEventLink(body.eventId, session);

    // Preserve the admitted Event's stored FK spelling through the existing parser.
    const parsed = prepareActivityCreationInput(body, event?.id ?? null, file?.path);

    /** Prepare the bounded creation receipt before the root/slot transaction can commit. */
    function prepareCreated(id: string): void { prepare?.({id}); }
    const id = await createEntity(requireApiProfileId(session), parsed, prepareCreated);

    // Root/slot persistence is already final under the inherited creation order.
    // A later defaults failure must never delete that persisted root's image.
    persisted?.(id);
    await saveDefaultPermsFromBody('activity', id, {defaultPerms: body.defaultPermissions}, {inputFormat: 'masks'});
    return {id};
}

/** Adapt both validated creation bodies through the original civil-date/time/slot decoder before their actual writer. */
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

/** Duplicate form content without creation constraints: existing edits may need
 * correction in the copied form. Membership, images, history and ACLs are excluded. */
export async function readActivityDuplicate(id: string, session: SessionLike, eventId?: unknown): Promise<ActivityDuplicateContract> {
    const {plan} = await requireActivityMethod(id, 'DATA_DUPLICATE', session);
    const slots = Object.values(await fetchForDuplicate(plan, session as Request['session'])).flat();
    const selected = eventId !== undefined ? await readEventLinkSelection(eventId, session) : null;

    // Match form defaults without hiding signed capacities or blank titles;
    // submitting the copied draft still uses the stricter creation contract.
    return {title: plan.title, description: plan.description ?? null, startDate: plan.startDate, endDate: plan.endDate,
        eventId: null, slots: prepareActivityDuplicateSlots(slots),
        defaultPermissions: completeDefaults(await adminService.getDefaultPerms('activity', id)), formContext: activityFormContext(),
        ...(eventId !== undefined ? {selectedEvent: selected ? {...selected, description: selected.description ?? null} : null} : {})};
}

/** Field-only baseline supports independently granted edits without granting the detail page. */
export async function readActivityMetadata(id: string, session: SessionLike) {
    const plan = await requireActivityPlan(id);
    const data = activityMetadataProjection(plan, await activityPermissions(plan, session));
    if (!data.editableFields.length) throw new ApiProblem('FORBIDDEN');
    return {data, etag: activityMetadataToken(plan, data, session)};
}

/** Patch metadata under the existing root lock, preserving dates/assignments and preparing before commit. */
export async function patchActivityMetadata(id: string, body: ActivityMetadataPatchContract, session: SessionLike, token?: string,
    prepare?: ApiCommandPreparation<ActivityMetadataContract>) {
    const patch = normalizeActivityProperties(body);
    const data = await saveActivityProperties(id, patch, undefined, {session, token, prepare}) as ActivityMetadataContract;
    return {data, etag: comparisonToken('activity-meta', uuidKey(data.id), session, data.values)};
}

/** Settings compose shared metadata, event, lifecycle and access owners with their existing grants. */
export async function readActivitySettings(id: string, session: SessionLike): Promise<ActivitySettingsContract> {
    requireApiProfileId(session);
    const plan = await requireActivityPlan(id);
    const permissions = await activityPermissions(plan, session);
    const metadata = activityMetadataProjection(plan, permissions);
    const owns = isOwner(session, plan.ownerId);
    if (!owns && !metadata.editableFields.length && !permissions.any('EDIT_META', 'MANAGE_PERMISSIONS', 'DATA_DUPLICATE', 'DATA_EXPORT')) throw new ApiProblem('FORBIDDEN');
    const property = await getEntityPropertyPresentation('activity', plan, session);
    const reference = {type: 'activity' as const, id};
    const archive = (await getArchivePresentations([reference], session)).get(archiveKey(reference))!;
    let access: EntityAccessContract | null = null;
    if (permissions.has('MANAGE_PERMISSIONS')) {
        access = await readEntitySettingsAccess('activity', id, session);
    }

    // Parent disclosure follows its independent method grant, not child management.
    const currentEvent = projectEntitySettingsEvent(property.currentEvent);
    return {id, title: plan.title, ...projectEntityHeader('activity', plan),
        editableFields: metadata.editableFields,
        settingsToken: comparisonToken('activity-settings', uuidKey(plan.id), session, {eventId: plan.eventId ?? null, header: plan.headerImg ?? null,
            ...(access ? {...activityDefaultValues(access.defaults), newAdmin: null} : {})}),
        capabilities: {editHeader: permissions.has(entityMethodPermission('editHeader')), linkEvent: permissions.has(entityMethodPermission('changeEvent')),
            managePermissions: permissions.has('MANAGE_PERMISSIONS'), ...entityDuplicateAvailability(permissions.has('DATA_DUPLICATE'), session),
            remove: owns, manageArchive: archive.canManage, archive: archive.canArchive, restore: archive.canRestore,
            manageAutomation: archive.canManageAutomation, export: permissions.has('DATA_EXPORT')},
        currentEvent, archive: {direct: archive.directArchived, inherited: Boolean(archive.inheritedFromEventId),
            archivedAt: plan.archivedAt?.toISOString() ?? null, autoArchivePaused: archive.autoArchivePaused,
            hasAutomaticSchedule: archive.hasAutomaticSchedule, eventUrl: currentEvent?.url ?? null}, access};
}

/** Event discovery uses event-picker admission and excludes credentials/private parent fields. */
export async function searchActivityEvents(query: unknown, session: SessionLike): Promise<ActivityEventOptionsContract> {
    const result = await getEventLinkOptions(query, session);
    return {items: result.items.map(event => ({...event, description: event.description ?? null})),
        selected: result.selected ? {...result.selected, description: result.selected.description ?? null} : null, nextCursor: result.nextCursor};
}

/** Permission-only baseline reveals masks solely to current permission managers. */
export async function readActivityDefaultsBaseline(id: string, session: SessionLike): Promise<ActivityDefaultsBaselineContract> {
    await requireActivityMethod(id, 'MANAGE_PERMISSIONS', session);
    return readEntityDefaultsBaseline('activity', id, session);
}

/** Existing audience owner receives numeric masks; no copied permission collector or ACL rule is introduced. */
export async function setActivityDefaults(id: string, defaults: PermissionDefaultsPatchContract, session: SessionLike, token?: string): Promise<void> {
    await requireActivityMethod(id, 'MANAGE_PERMISSIONS', session);
    await updateEntityDefaults('activity', id, defaults, session, token);
}

/** Administrator-only baseline exposes exactly the requested profile's existing grant. */
export async function readActivityAdminBaseline(id: string, profileId: string, session: SessionLike): Promise<ActivityAdminBaselineContract> {
    await requireActivityMethod(id, 'MANAGE_PERMISSIONS', session);
    return readEntityAdministratorBaseline('activity', id, profileId, session);
}

/** Shared comparison admission delegates target validation and grant decisions to the permission owner. */
export async function setActivityAdmin(id: string, profileId: string, mask: number | null, session: SessionLike, token?: string): Promise<void> {
    await requireActivityMethod(id, 'MANAGE_PERMISSIONS', session);

    // Activity deliberately retains its existing review-before-profile, unlocked path.
    await updateEntityAdministrator('activity', id, profileId, mask, session, token, undefined, {reviewOrder: 'review-first'});
}

/** Method-only header baseline supplies no stored path or protected page fields. */
export async function readActivityHeaderBaseline(id: string, session: SessionLike): Promise<ActivityHeaderBaselineContract> {
    const {plan} = await requireActivityMethod(id, entityMethodPermission('editHeader'), session);
    return {editToken: rootHeaderToken('activity', plan.id, plan.headerImg, session)};
}

/** Header bytes retain full detail admission independently of upload authority. */
export async function readActivityHeaderPath(id: string, session: SessionLike): Promise<string> {
    const plan = await requireActivityPlan(id);
    if (await getEntityViewAdmission('activity', plan, session) !== 'render') throw new ApiProblem('FORBIDDEN');
    if (!plan.headerImg) throw new ApiProblem('NOT_FOUND');
    return plan.headerImg;
}

/** Header writes reuse the existing image replacement lifecycle and file cleanup owner. */
export async function setActivityHeader(id: string, file: Express.Multer.File | undefined, session: SessionLike, token?: string): Promise<void> {
    const {plan} = await requireActivityMethod(id, entityMethodPermission('editHeader'), session);
    checkNewImage(file);

    // Header-only callers compare the same field as the full settings dialog;
    // no stored path or unrelated access values leave either baseline.
    requireFieldComparison(token, rootHeaderToken('activity', plan.id, plan.headerImg, session), ['header']);
    if (file) await updateHeaderImg(plan, file);
    else await deleteHeaderImg(plan);
}

/** Archive/restore share existing authorization and retain records, files and assignments. */
export async function setActivityArchived(id: string, archived: boolean, session: SessionLike): Promise<void> {
    requireApiProfileId(session);
    if (archived) await archiveEntity({type: 'activity', id}, {}, session);
    else await restoreEntity({type: 'activity', id}, {}, session);
}

/** Pause/resume only the existing independent schedule through the shared lifecycle owner. */
export async function setActivityAutomaticArchival(id: string, body: EventAutomaticArchivalInputContract, session: SessionLike): Promise<void> {
    requireApiProfileId(session);

    // The shared owner checks current management and standalone scheduling under
    // its existing parent/root locks. Its completion avoids a postcommit read.

    /** Supply the invariant acknowledgement before the shared scheduling write can commit. */
    function prepareScheduleCompletion() { return {changed: true}; }
    await setAutomaticArchival({type: 'activity', id}, body, session, {prepare: prepareScheduleCompletion});
}

/** Delete the current owned plan through shared permission cleanup, then retire the returned committed header reference. */
export async function deleteActivityPlan(id: string, session: SessionLike): Promise<void> {
    const plan = await requireActivityPlan(id);
    if (!isOwner(session, plan.ownerId)) throw new ApiProblem('FORBIDDEN');
    const header = await deleteEntity(plan, session);
    if (header) removeImage(header);
}

/** Recheck original Session control and protected ownership in the held deletion transaction. */
export async function removePermissionActivityPlan(id: string, admission: ApiSessionAdmissionEvidence): Promise<void> {
    requireApiProfileId(admission.identity);
    const header = await withPermissionOperationAuthority({resourceType: 'activity', resourceId: id}, admission, [],
        (manager, context) => deleteEntity({id: context.resource.resourceId}, context.session, manager));
    if (header) removeImage(header);
}

/** Independent slot-edit baseline includes only fields permitted by the existing method grants. */
export async function readActivitySlotBaseline(id: string, slotId: string, session: SessionLike): Promise<ActivitySlotBaselineContract> {
    const {plan, slot, permissions} = await requireActivitySlot(id, slotId, session);
    const configured = await activityService.getActivitySlotRoles(plan.id);
    const values = activitySlotValues(slot, (configured[uuidKey(slot.id)] ?? []).map(role => role.id), permissions);
    if (!Object.keys(values).length) throw new ApiProblem('FORBIDDEN');
    return {values, editableFields: Object.keys(values) as ActivitySlotBaselineContract['editableFields'],
        editToken: comparisonToken('activity-slot', uuidKey(slot.id), session, values)};
}

/** Slot creation delegates range/time/role validation and saved ordering to Quick Add. */
export async function createActivitySlot(id: string, body: ActivityNewSlotContract, session: SessionLike): Promise<void> {
    const {plan} = await requireActivityMethod(id, 'ITEM_ADD', session);
    requireApiProfileId(session);
    await quickAddSlot(plan, {...body, date: body.day}, session);
}

/** Preserve sparse slot writes and plan-owned role relationships, including explicit removal of every role. */
export async function patchActivitySlot(id: string, slotId: string, body: ActivitySlotPatchContract, session: SessionLike, token?: string): Promise<void> {
    const {plan, permissions} = await requireActivitySlot(id, slotId, session);
    const bundle = await activityPermissionBundle(plan, session);

    /** Recheck each submitted field against the locked current item rather than
     * treating the initial editor's permission bundle as mutation authority. */
    async function admitSlot(manager: EntityManager, currentPlan: ActivityPlan, currentSlot: ActivitySlot): Promise<void> {
        if (!sameUuid(currentPlan.id, id)) throw new ApiProblem('NOT_FOUND');
        const currentPermissions = await activityItemPermissions(currentPlan, currentSlot, session, manager);
        const configured = await activityService.getActivitySlotRoles(currentPlan.id, undefined, manager);
        const values = activitySlotValues(currentSlot, (configured[uuidKey(currentSlot.id)] ?? []).map(role => role.id), currentPermissions);
        for (const field of Object.keys(body)) {
            if (!Object.hasOwn(values, field)) throw new ApiProblem('FORBIDDEN');
        }
        requireFieldComparison(token, comparisonToken('activity-slot', uuidKey(currentSlot.id), session, values), Object.keys(body));
    }

    // The attribute operation requires its meta grant even for a mixed editor;
    // description-only saves use their separate shared method and fallback.
    if (Object.keys(body).every(field => field === 'description')) {
        if (!permissions.allow('EDIT_DESC', ['ITEM_EDIT', 'ITEM_EDIT_DESC'])) throw new ApiProblem('FORBIDDEN');
        await updateSlotDescription(slotId, body, admitSlot);
    } else {
        if (!permissions.allow('EDIT_META', ['ITEM_EDIT', 'ITEM_EDIT_META'])) throw new ApiProblem('FORBIDDEN');
        await updateSlotAttr(slotId, {...body}, bundle, admitSlot);
    }
}

/** Item deletion scopes the child and applies the same item/parent deletion grant. */
export async function removeActivitySlot(id: string, slotId: string, session: SessionLike): Promise<void> {
    const {permissions} = await requireActivitySlot(id, slotId, session);
    if (!permissions.allow('ITEM_DELETE', 'ITEM_DELETE')) throw new ApiProblem('FORBIDDEN');
    await deleteSlot(slotId);
}

/** Ordering baseline discloses only slot identifiers/positions to current reorder callers. */
export async function readActivityOrderBaseline(id: string, session: SessionLike, requestedStart?: unknown): Promise<ActivityOrderBaselineContract> {
    const {plan} = await requireActivityMethod(id, 'ITEM_EDIT', session);
    const window = civilDateWindow(plan.startDate, plan.endDate, settings.value.activityMaxDurationDays, requestedStart);
    const order = (await activityService.getActivitySlotsFlat(id, undefined, window.oversized ? window : undefined))
        .map(slot => ({slotId: slot.id, position: slot.pos}));
    return {order, editToken: comparisonToken('activity-order', uuidKey(plan.id), session, {order})};
}

/** Direct ordering persists only submitted positions and leaves saved assignments intact. */
export async function setActivityOrder(id: string, body: ActivityOrderInputContract, session: SessionLike, token?: string): Promise<void> {
    const {plan} = await requireActivityMethod(id, 'ITEM_EDIT', session);
    const window = civilDateWindow(plan.startDate, plan.endDate, settings.value.activityMaxDurationDays, body.windowStart);
    const current = await activityService.getActivitySlotsFlat(id, undefined, window.oversized ? window : undefined);
    const order = current.map(slot => ({slotId: slot.id, position: slot.pos}));
    requireFieldComparison(token, comparisonToken('activity-order', uuidKey(plan.id), session, {order}), ['order']);
    const slots = resolveUuidReferences(body.order.map(row => row.slotId), current, slot => slot.id);
    if (!slots) throw new ApiProblem('NOT_FOUND');

    // Activity ordering is partial and permits repeated references; resolve identity
    // without changing submitted positions or importing another list's uniqueness policy.
    await reorderSlots(id, body.order.map((row, index) => ({slotId: slots[index].id, pos: row.position})));
}

/** Warning previews reuse the existing private sibling projection and opaque exact-overlap acknowledgement. */
export async function previewActivityAssignment(id: string, slotId: string, body: ActivityWarningTargetContract, session: SessionLike): Promise<AssignmentWarningPreview> {
    const {plan} = await requireActivityMethod(id, 'ACCESS_VIEW', session);
    await requireActivitySlot(id, slotId, session);
    return getAssignmentWarningPreview(id, slotId, session as Request['session'], await activityPermissionBundle(plan, session), body);
}

/** Self commands retain distinct whole-slot/named-role behavior, deadline rules and the existing locked warning check. */
export async function setActivityAssignment(id: string, slotId: string, body: ActivityAssignmentInputContract, session: SessionLike): Promise<void> {
    const {plan, permissions} = await requireActivityMethod(id, 'ACCESS_VIEW', session);
    const profileId = requireApiProfileId(session);
    await requireActivitySlot(id, slotId, session);

    // Match the shared binding-deadline admission for both joining and leaving.
    if (activitySelfAssignmentDeadlineClosed(plan) && !permissions.has('MANAGE_ASSIGNMENTS')) throw new ApiProblem('FORBIDDEN');
    const operation = body.assigned ? 'assign' : 'unassign';
    await authorizeSelfAssignment(id, slotId, profileId, operation, body.role);

    /** The new transport repeats its own context/method admission inside the
     * shared assignment owner's existing locks, without another write owner. */
    async function admitAssignment(manager: EntityManager, currentPlan: ActivityPlan): Promise<void> {
        if (!sameUuid(currentPlan.id, id)) throw new ApiProblem('NOT_FOUND');
        const currentPermissions = await activityPermissions(currentPlan, session, manager);
        if (!currentPermissions.has('ACCESS_VIEW')) throw new ApiProblem('FORBIDDEN');
        if (activitySelfAssignmentDeadlineClosed(currentPlan) && !currentPermissions.has('MANAGE_ASSIGNMENTS')) throw new ApiProblem('FORBIDDEN');
    }
    if (body.assigned) await assignActivityAssignmentRole(slotId, profileId, body.role ?? 'default', body.overlapConfirmation, admitAssignment);
    else await unassignActivityAssignmentRole(slotId, profileId, body.role, admitAssignment);
}

/** Organizer removal uses the existing assignment owner and its per-item grant. */
export async function removeActivityAssignment(id: string, assignmentId: string, session: SessionLike): Promise<void> {
    const assignment = await activityService.getActivitySlotAssignmentById(Number(assignmentId));
    if (!assignment || !sameUuid(assignment.entityId, id)) throw new ApiProblem('NOT_FOUND');
    const {permissions} = await requireActivitySlot(id, assignment.item.id, session);
    if (!permissions.allow('MANAGE_ASSIGNMENTS')) throw new ApiProblem('FORBIDDEN');
    await deleteAssignment(Number(assignmentId));
}

/** Role creation retains the slot feature's name/default semantics and plan ownership. */
export async function createActivityRole(id: string, body: ActivityRoleInputContract, session: SessionLike): Promise<void> {
    const {plan} = await requireActivityMethod(id, 'MANAGE_ASSIGNMENTS', session);
    await addActivityRole(plan, {...body, isDefault: body.isDefault ? 'on' : undefined});
}

/** Organizer role assignment keeps the same signed-up participants, named-role quotas and replacement transaction. */
export async function setActivityRoleAssignments(id: string, slotId: string, body: ActivityRoleAssignmentsInputContract, session: SessionLike): Promise<void> {
    const {permissions} = await requireActivitySlot(id, slotId, session);
    if (!permissions.allow('MANAGE_ASSIGNMENTS', 'MANAGE_ASSIGNMENTS')) throw new ApiProblem('FORBIDDEN');
    await updateRoleAssignments(slotId, body);
}

/** Shared text creation remains distinct from local schedule filters and requires the management grant. */
export async function createActivityTextField(id: string, body: ActivityTextFieldInputContract, session: SessionLike): Promise<void> {
    await requireActivityMethod(id, 'MANAGE_REQUIREMENTS', session);
    await createTextField(id, body);
}

/** Shared text writes retain ACCESS_VIEW for text and the additional MANAGE_REQUIREMENTS title grant. */
export async function patchActivityTextField(id: string, fieldId: string, body: ActivityTextFieldPatchContract, session: SessionLike, token?: string): Promise<void> {
    const {plan} = await requireActivityMethod(id, 'ACCESS_VIEW', session);

    // Text/title baselines are private to their existing method grants; shared
    // persistence remains with the shared text feature operation.
    const field = await activityService.getActivityPlanTextFieldById(fieldId);
    if (!field || !sameUuid(field.entityId, id)) throw new ApiProblem('NOT_FOUND');
    const permissions = await activityPermissions(plan, session);
    if (body.title !== undefined && !permissions.has('MANAGE_REQUIREMENTS')) throw new ApiProblem('FORBIDDEN');
    const values = {text: field.text ?? '', ...(permissions.has('MANAGE_REQUIREMENTS') ? {title: field.title} : {})};
    requireFieldComparison(token, comparisonToken('activity-text', uuidKey(field.id), session, values), Object.keys(body));
    await updateTextField(id, fieldId, body, await activityPermissionBundle(plan, session));
}

/** Text removal keeps its existing child-scope check and management authorization. */
export async function removeActivityTextField(id: string, fieldId: string, session: SessionLike): Promise<void> {
    await requireActivityMethod(id, 'MANAGE_REQUIREMENTS', session);
    await deleteTextField(id, fieldId);
}

/** Project private requirement inputs explicitly, retaining the shared pure engine's
 * saved analysis and calculation inputs without sending ORM relations or profile records. */
export async function readActivityRequirements(id: string, session: SessionLike, page = 1,
    section: RequirementPageSection = 'stays'): Promise<ActivityRequirementsContract> {

    // Requirement management has its own method grant, separate from page admission.
    const {plan: currentPlan} = await requireActivityMethod(id, 'MANAGE_REQUIREMENTS', session);
    return projectActivityRequirements(currentPlan, page, section);
}

/** Select the existing requirements form on its admitted source transaction. */
async function projectActivityRequirements(currentPlan: ActivityPlan, page: number, section: RequirementPageSection,
    manager?: EntityManager, visibleOverrides?: ReadonlySet<string>): Promise<ActivityRequirementsContract> {
    const oversized = isActivityOversized(currentPlan);

    // Oversized reads must not call the complete configuration loader or engine.
    // The selected SQL page retains every other saved row without reading it.
    const storedPage = oversized ? await requirementService.getRequirementPage(currentPlan.id, section, page, manager) : null;
    if (storedPage?.overrides.some(row => visibleOverrides && !visibleOverrides.has(uuidKey(row.profileId)))) {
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
        overrides: data.overrides.filter(row => !visibleOverrides || visibleOverrides.has(uuidKey(row.profileId)))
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
    const references = [...(before?.overrides.map(row => row.profileId) ?? []), ...draft.overrides.map(row => row.profileId)]
        .filter((id): id is string => typeof id === 'string');

    /** Requalify both submitted and removed rows on the held native workspace before preserving all hidden references. */
    return withPermissionActivityAction(id, admission, async function saveWorkspace(manager, context) {
        const visible = await requireActivityRequirementsWorkspace(manager, context);
        const current = await requirementService.getRequirementConfiguration(context.plan.id, manager, false);
        const existing = new Map(current?.overrides.map(row => [String(row.id), uuidKey(row.profileId)]));

        // A caller cannot replace an invisible saved override by using its handle with a visible Profile.
        if (draft.overrides.some(row => !row.profileId || !visible.has(uuidKey(row.profileId))
            || row.id !== undefined && !visible.has(existing.get(String(row.id)) ?? ''))
            || removedOverrideIds.some(removed => !visible.has(existing.get(removed) ?? ''))) throw new ApiProblem('FORBIDDEN');
        await saveActivityRequirementConfiguration(context.plan.id, draft, removedOverrideIds, manager);
        const result = {changed: true};
        prepare(result);
        return result;
    }, references);
}

/** Preserve the settings transaction and omission retention, with explicit saved-ID removal. */
export async function saveActivityRequirements(id: string, input: ActivityRequirementsInputContract, session: SessionLike): Promise<void> {

    // The requirements feature owns configuration decisions and its transaction lifecycle.
    await requireActivityMethod(id, 'MANAGE_REQUIREMENTS', session);
    const {removedOverrideIds = [], ...settings} = input;
    await updateRequirements(id, settings, removedOverrideIds);
}

/** Entry intentionally retains workspace maintenance/enqueue semantics. Recovery reads and
 * domain-job observation never call that mutation path, so periodic reads cannot start work. */
export async function readActivityRecommendations(id: string, session: SessionLike, enter = false): Promise<ActivityRecommendationsContract> {

    // Independently authorize the private recommendation workspace on every invocation.
    await requireActivityMethod(id, 'MANAGE_ASSIGNMENTS', session);
    const data = await getRecommendations(id, session, enter, true);

    // Reuse the existing presentation inputs but exclude ORM timestamps, ownership and relations.
    return {
        recommendations: data.recommendations.map(row => ({id: row.id, item: activityRecommendationSlot(row.item),
            profile: {id: row.profile.id, name: row.profile.name}, sourceItem: row.sourceItem ? activityRecommendationSlot(row.sourceItem) : null,
            status: row.status, operation: row.operation, manual: row.manual,
            ...(row.pairingKnown ? {swapGroup: row.swapGroup ?? null} : {})})),
        participantOptions: data.participantOptions.map(row => ({key: row.key, profileId: row.profileId, label: row.label,
            nameIsFallback: row.nameIsFallback === true, arrivalDate: row.arrivalDate, departureDate: row.departureDate})),
        slots: data.slots.map(activityRecommendationSlot),
        existingAssignments: data.existingAssignments.map(row => ({item: activityRecommendationSlot(row.item),
            profile: row.profile, roles: row.roles})),
        warnings: activityRecommendationWarnings(data.warnings),
        autoGenerationJob: data.autoGenerationJob ? activityRecommendationJob(data.autoGenerationJob) : null,
    };
}

/** Preview the exact batch with existing source validation and permission-redacted collisions. */
export async function previewActivityRecommendations(id: string, input: ActivityRecommendationReviewContract, session: SessionLike): Promise<ActivityRecommendationPreviewContract> {

    // Preview remains read-only; its opaque overlap digest grants no broader authority.
    await requireActivityMethod(id, 'MANAGE_ASSIGNMENTS', session);
    const result = await getRecommendationWarningPreview(id, input, session);
    return {warnings: activityRecommendationWarnings(result.warnings), overlapConfirmation: result.overlapConfirmation};
}

/** Apply once and prepare all finite completion variants before assignment commit.
 * Existing guarded generation reports a separate outcome; postcommit delivery
 * cannot repeat projection, authorization or the assignment operation. */
export async function applyActivityRecommendations(id: string, input: ActivityRecommendationApplicationContract,
    session: SessionLike, prepare?: ApiCommandPreparation<Readonly<Record<RecommendationGenerationOutcome,
        ActivityRecommendationApplyResultContract>>>): Promise<ActivityRecommendationApplyResultContract> {

    // The recommendation feature rechecks the warning review before its transaction writes.
    await requireActivityMethod(id, 'MANAGE_ASSIGNMENTS', session);
    let variants: Record<RecommendationGenerationOutcome, ActivityRecommendationApplyResultContract>;

    /** Project the applied summary inside the transaction before any completion variant is serialized. */
    function prepareApplication(result: RecommendationApplicationSummary): void {
        const data = {applied: result.applied, skipped: result.skipped,
            warnings: activityRecommendationWarnings(result.warnings)};

        // Both the direct controller result and the transport use these exact
        // projections. A failure in any callback still rolls back application.
        variants = {'not-required': {...data, generationOutcome: 'not-required'},
            complete: {...data, generationOutcome: 'complete'}, failed: {...data, generationOutcome: 'failed'}};
        prepare?.(variants);
    }
    const result = await applyRecommendations(id, input, session, prepareApplication);
    return variants![result.generationOutcome];
}

/** Explicit generation reuses the existing coordinator and coalescing identity. */
export async function generateActivityRecommendations(id: string, session: SessionLike): Promise<ActivityRecommendationQueuedContract> {

    // Generation remains a deliberate command; ordinary snapshots cannot dispatch it.
    await requireActivityMethod(id, 'MANAGE_ASSIGNMENTS', session);
    const result = await queueAutoGenerateRecommendations(id);
    return {job: activityRecommendationJob(result.job), coalesced: result.coalesced};
}

/** Observe only the specified domain job, including its current terminal state. */
export async function readActivityRecommendationJob(id: string, jobId: string, session: SessionLike): Promise<ActivityRecommendationJobResultContract> {

    // The existing owner scopes job identity to this plan and returns missing jobs honestly.
    await requireActivityMethod(id, 'MANAGE_ASSIGNMENTS', session);
    const result = await getAutoRecommendationJob(id, jobId);
    return {job: activityRecommendationJob(result.job)};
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
