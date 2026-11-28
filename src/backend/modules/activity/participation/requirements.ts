/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 */

/**
 * Owns Activity duration admission and saved requirement configuration, analysis and replacement.
 * Complete registration/assignment/role inputs feed the common arithmetic owner; editor reads retain
 * their independent initial queries and manager order. Locked saves qualify current roles/stay tables
 * and retain unchanged former-participant overrides using their raw saved FKs. Recommendation context,
 * jobs and assignment application remain separate owners; this module grants no transport authority.
 */

import type {EntityManager} from 'typeorm';
import type {
    ActivityRequirementPreparationInputs, RequirementConfiguration, ActivityRequirementUpdate,
    AutoAssignmentSlotRow, AutoAssignmentMember, ActivityNonpersonalRequirementUpdate,
} from '../../../../types/server/ActivityTypes';
import type {ParticipantRow} from '../../../../types/server/EventTypes';
import type {ParticipantAttendance, RequirementOverrideInput} from '../../../../types/shared/ActivityRequirementTypes';
import type {ActivityPlan} from '../../database/entities/activity/ActivityPlan';
import * as activityService from '../../database/services/activity/ActivityService';
import * as requirementService from '../../database/services/activity/ActivityRequirementService';
import * as eventService from '../../database/services/event/EventService';
import * as userService from '../../database/services/UserService';
import {
    countInclusiveDays, toParticipantKey, calculateRequirementAnalysis, calculateBaselineRequirementForPlan,
} from '../../../../common/activity/requirements';
import {APIError} from '../../lib/errors';
import {projectEventParticipants} from '../../lib/presentation/eventParticipants';
import {uuidKey, sameUuid, indexByUuid} from '../../../../common/lib/uuid';
import settings from '../../settings';
import {requireRecommendationContext} from './context';

/** Apply the configured duration policy using constant-time civil-day counting. */
export function isActivityOversized(plan: Pick<ActivityPlan, 'startDate' | 'endDate'>): boolean {
    return countInclusiveDays(plan.startDate, plan.endDate) > settings.value.activityMaxDurationDays;
}

/** Admit new/expanded ranges before allocation or persistence; older long plans may keep or reduce their day count. */
export function requireActivityDuration(startDate: string, endDate: string,
    previous?: Pick<ActivityPlan, 'startDate' | 'endDate'>): void {

    // Only increases are constrained for existing data. Shifting an unchanged
    // duration retains its saved-slot checks in the owning property operation.
    const days = countInclusiveDays(startDate, endDate);
    if (days > settings.value.activityMaxDurationDays
        && (!previous || days > countInclusiveDays(previous.startDate, previous.endDate))) {
        throw new APIError('Activity duration exceeds the configured maximum', {}, 400, {cause: 'ACTIVITY_DURATION_LIMIT'});
    }
}

/** Stop whole-plan requirements work before loading duration-sized collections or allocating the engine input. */
export function requireActivityRequirementWork(plan: Pick<ActivityPlan, 'startDate' | 'endDate'>): void {

    // Existing saved rows remain untouched; managers can shorten the plan through
    // the ordinary date operation without discarding any out-of-range slot.
    if (isActivityOversized(plan)) {
        throw new APIError('Requirements are read-only for an oversized activity plan', {}, 409,
            {cause: 'ACTIVITY_REQUIREMENTS_OVERSIZED'});
    }
}

/** Admit a saved configuration and project UUID references for the shared pure
 * engine without changing hydrated rows or numeric requirement identifiers. */
export async function requireRequirementConfiguration(planId: string, manager?: EntityManager,
    includeStayRequirements = true): Promise<RequirementConfiguration> {
    const configuration = await requirementService.getRequirementConfiguration(planId, manager, includeStayRequirements);
    if (!configuration) throw new APIError('Activity plan not found', {planId}, 404);
    return {...configuration, overrides: configuration.overrides.map(override => ({
            ...override, profileId: uuidKey(override.profileId),
            profile: override.profile ? {...override.profile, id: uuidKey(override.profile.id)} : override.profile,
        }))};
}

/** Read and analyze admitted saved requirements through the existing pure engine.
 * Preserve the independent initial reads and return their context for controller presentation. */
export async function getActivityRequirementAnalysis(planId: string, manager?: EntityManager) {
    const current = await activityService.getActivityPlanById(planId, manager);
    if (!current) throw new APIError('Activity plan not found', {planId}, 404);
    requireActivityRequirementWork(current);

    // Reuse the admitted plan's existing configuration, participants and slots.
    const [plan, requirementConfig, assignments, slots, allRoles, slotRoles] = await Promise.all([
        activityService.getActivityPlanById(current.id, manager),
        requireRequirementConfiguration(current.id, manager),
        activityService.getParticipantAssignmentsWithSlots(current.id, manager),
        activityService.getActivitySlotsFlat(current.id, manager),
        activityService.getAllRoles(current.id, manager),
        activityService.getActivitySlotRoles(current.id, undefined, manager),
    ]);

    if (!plan) {
        throw new APIError('Activity plan not found', {planId}, 404);
    }

    const {eventParticipants, calculation} = await prepareActivityRequirementContext({plan,
        configuration: requirementConfig, assignments, slots, slotRoles}, manager);

    // The pure engine remains the sole owner of requirement arithmetic; callers
    // add their presentation without changing its inputs or saved results.
    const analysis = calculateRequirementAnalysis(calculation);
    return {requirementConfig, analysis, allRoles, eventParticipants, calculation};
}

/** Calculate the existing requirement baseline from saved configuration, attendance and slot capacity. */
export async function calculateBaselineRequirement(planId: string) {
    const current = await activityService.getActivityPlanById(planId);
    if (!current) throw new APIError('Activity plan not found', {planId}, 404);
    requireActivityRequirementWork(current);

    // Preserve the existing independent reads; this analysis does not start a write transaction.
    const [plan, requirementConfig, slots, assignments, slotRoles] = await Promise.all([
        activityService.getActivityPlanById(current.id),
        requireRequirementConfiguration(current.id),
        activityService.getActivitySlotsFlat(current.id),
        activityService.getParticipantAssignmentsWithSlots(current.id),
        activityService.getActivitySlotRoles(current.id),
    ]);

    if (!plan) {
        throw new APIError('Activity plan not found', {planId}, 404);
    }

    // Registered and already assigned identities use the same asynchronous context
    // as analysis, without changing this operation's preceding independent reads.
    const {calculation} = await prepareActivityRequirementContext({plan,
        configuration: requirementConfig, assignments, slots, slotRoles});

    // Share structural slot inputs while retaining the baseline algorithm's distinct arithmetic.
    const baseline = calculateBaselineRequirementForPlan(calculation);

    return baseline;
}

/**
 * A settings form may no longer list a saved profile after the plan moves to another event.
 * Preserve those unchanged rows, including omitted rows, inside the same locked transaction.
 * Versioned editors can explicitly remove an admitted saved ID without deleting unseen rows.
 * Their existence never authorizes a new target or a changed override for a nonparticipant.
 */
async function mergeRequirementOverrides(
    manager: EntityManager,
    plan: ActivityPlan,
    submitted: RequirementOverrideInput[],
    removedOverrideIds: readonly string[],
): Promise<RequirementOverrideInput[]> {

    // Calculation inputs deliberately canonicalize Profile IDs. Retention must
    // instead reuse the raw saved FK, or a companion could receive this row.
    const configuration = await requirementService.getRequirementConfiguration(plan.id, manager);
    if (!configuration) throw new APIError('Activity plan not found', {planId: plan.id}, 404);
    const saved = configuration.overrides;
    const savedById = new Map(saved.map((override) => [override.id, override]));

    // Removal is deliberate and plan-scoped. Omission still means retention for
    // former participants; it must never delete a concurrent unseen override.
    const removedIds = new Set<number>();
    for (const id of removedOverrideIds) {
        const numericId = Number(id);
        if (!Number.isSafeInteger(numericId) || String(numericId) !== id || !savedById.has(numericId) || removedIds.has(numericId)) {
            throw new APIError('Removed override must identify one saved override belonging to this activity plan', {}, 400, {cause: 'ACTIVITY_OVERRIDE_INVALID'});
        }
        removedIds.add(numericId);
    }
    const registeredIds = plan.eventId ? await activityService.getRegisteredProfileIds(manager, plan.eventId) : [];
    const registered = indexByUuid(registeredIds, id => id);
    const result: RequirementOverrideInput[] = [];
    const submittedIds = new Set<number>();
    const targetKeys = new Set<string>();
    for (const input of submitted) {
        const override = {...input, roleId: input.roleId ?? null};
        const previous = override.id == null ? undefined : savedById.get(override.id);
        if (override.id != null && (!previous || submittedIds.has(override.id) || removedIds.has(override.id))) {
            throw new APIError('Override does not belong to this activity plan or is duplicated', {}, 400, {cause: 'ACTIVITY_OVERRIDE_INVALID'});
        }
        const unchanged = previous && sameUuid(previous.profileId, override.profileId)
            && (previous.roleId ?? null) === (override.roleId ?? null)
            && previous.requiredShifts === override.requiredShifts;
        if (!unchanged && (!override.profileId || !registered.has(uuidKey(override.profileId)))) {
            throw new APIError('Overrides must target participants registered for this event', {}, 400, {cause: 'ACTIVITY_OVERRIDE_PARTICIPANT_REQUIRED'});
        }
        override.profileId = unchanged ? previous.profileId : registered.get(uuidKey(override.profileId!))!;
        const key = `${uuidKey(override.profileId)}:${override.roleId ?? ''}`;
        if (targetKeys.has(key)) throw new APIError('An override target may only appear once', {}, 400, {cause: 'ACTIVITY_OVERRIDE_DUPLICATE'});
        targetKeys.add(key);
        if (override.id != null) submittedIds.add(override.id);
        result.push(override);
    }

    // Omission still removes a current participant's override, as in the existing editor.
    // A former participant is absent from that editor's choices, so omission must retain
    // the original row instead of turning an unrelated settings save into data deletion.
    for (const previous of saved) {
        if (registered.has(uuidKey(previous.profileId)) || submittedIds.has(previous.id) || removedIds.has(previous.id)) continue;
        result.push({
            id: previous.id,
            profileId: previous.profileId,
            roleId: previous.roleId ?? null,
            requiredShifts: previous.requiredShifts,
        });
    }
    return result;
}

/** Validate role and stay requirements on the held plan, preserving the existing error order and range. */
async function validateRequirementInputs(manager: EntityManager, plan: ActivityPlan, input: ActivityNonpersonalRequirementUpdate,
    overrides: readonly RequirementOverrideInput[] = []): Promise<number> {
    const {roleRequirements, stayRequirements, assignmentMode} = input;

    // Both general role requirements and individual overrides must name
    // roles owned by this current plan, regardless of submitted ID spelling.
    const allowedRoleIds = new Set((await activityService.getAllRoles(plan.id, manager)).map((role) => role.id));
    const invalidRoleRequirement = roleRequirements.find((requirement) => !allowedRoleIds.has(requirement.roleId));
    const invalidOverrideRole = overrides.find(
        (override) => override.roleId != null && !allowedRoleIds.has(Number(override.roleId)),
    );
    if (invalidRoleRequirement || invalidOverrideRole) {
        throw new APIError(
            'Requirement roles must belong to this activity plan',
            invalidRoleRequirement ?? invalidOverrideRole,
            400,
            {cause: 'ACTIVITY_REQUIREMENT_ROLE_INVALID'},
        );
    }

    // REQUIRED mode needs one saved row for every inclusive stay duration;
    // validate the complete table before settings or overrides can be written.
    const planDays = countInclusiveDays(plan.startDate, plan.endDate);
    const invalidStayRequirement = stayRequirements.find((requirement) => requirement.stayDays > planDays);
    if (invalidStayRequirement) {
        throw new APIError('Stay duration cannot exceed the activity plan duration', invalidStayRequirement, 400, {cause: 'ACTIVITY_STAY_DURATION_INVALID'});
    }
    const targetAssignmentMode = assignmentMode ?? plan.assignmentMode;
    const savedStayDays = new Set(stayRequirements.map((requirement) => requirement.stayDays));
    if (
        targetAssignmentMode === "REQUIRED"
        && (stayRequirements.length !== planDays
            || Array.from({length: planDays}, (_, index) => index + 1).some((day) => !savedStayDays.has(day)))
    ) {
        throw new APIError(
            `Required mode needs exactly one saved requirement for every stay duration from 1 to ${planDays} days`,
            {stayRequirements, planDays},
            400,
            {cause: 'ACTIVITY_STAY_REQUIREMENTS_INCOMPLETE'},
        );
    }

    return planDays;
}

/** Save the approved nonpersonal workload fields under the caller's existing Activity graph lock.
 * The shared validator keeps current role and duration checks. Omitting overrides from the DBAL call
 * leaves every personal row untouched and does not require any override Profile references. */
export async function applyActivityNonpersonalRequirements(manager: EntityManager, plan: ActivityPlan,
    input: ActivityNonpersonalRequirementUpdate): Promise<void> {
    requireActivityRequirementWork(plan);
    const planDays = await validateRequirementInputs(manager, plan, input);

    // Only the three nonpersonal plan settings and two validated row sets belong to this save.
    const {roleRequirements, stayRequirements, assignmentMode, generalRequiredShifts, roundingMode} = input;
    const planSettings = {assignmentMode, generalRequiredShifts, roundingMode};
    await requirementService.replaceRequirements(plan.id, roleRequirements, undefined, planSettings, stayRequirements, manager, planDays);
}

/** Save one coherent requirements configuration under the existing plan lock.
 * Explicit versioned removal IDs supplement the omission-retention rule;
 * permissions, current membership checks and persistence remain with their owners. */
export async function saveActivityRequirementConfiguration(planId: string, input: ActivityRequirementUpdate,
    removedOverrideIds: readonly string[] = [], heldManager?: EntityManager): Promise<void> {
    const {roleRequirements, stayRequirements, overrides, ...planSettings} = input;
    const expectedPlan = heldManager ? undefined : await activityService.getActivityPlanById(planId);

    /** Recheck relationship, roles and requirement completeness on the locked
     * plan, retaining unchanged former-participant overrides before replacing
     * the approved configuration through the same transaction manager. */
    async function saveRequirements(manager: EntityManager): Promise<void> {

        // An unlocked editor baseline cannot authorize saving after a relink.
        const plan = await requireRecommendationContext(manager, planId);
        requireActivityRequirementWork(plan);
        if (expectedPlan && (expectedPlan.eventId ?? null) !== (plan.eventId ?? null) && !sameUuid(expectedPlan.eventId, plan.eventId)) {
            throw new APIError('Activity plan event changed; reload the requirements', {}, 409, {cause: 'ACTIVITY_CONTEXT_CHANGED'});
        }

        if (!plan.eventId) {
            throw new APIError('Event is required to configure participant overrides', {planId}, 400, {cause: 'ACTIVITY_EVENT_REQUIRED'});
        }

        // Membership and saved-override decisions use this same locked transaction.
        // Unchanged targets from a former event are retained; new/changed overrides still
        // require current registration. Checking only the posted rows here would reject a
        // harmless settings save after relinking and encourage the browser to drop history.

        const planDays = await validateRequirementInputs(manager, plan, input, overrides);

        // Convert bindingDeadline string to Date if present
        const normalizedSettings: Partial<Pick<ActivityPlan, "assignmentMode" | "generalRequiredShifts" | "roundingMode" | "bindingDeadline" | "allowOverfillAfterFull" | "allowExternalAssignees" | "allowArrivalDayEvening" | "allowDepartureDayMorning">> = {
            assignmentMode: planSettings.assignmentMode,
            generalRequiredShifts: planSettings.generalRequiredShifts,
            roundingMode: planSettings.roundingMode,
            allowOverfillAfterFull: planSettings.allowOverfillAfterFull,
            allowExternalAssignees: planSettings.allowExternalAssignees,
            allowArrivalDayEvening: planSettings.allowArrivalDayEvening,
            allowDepartureDayMorning: planSettings.allowDepartureDayMorning,
        };

        if (planSettings.bindingDeadline !== undefined) {
            if (planSettings.bindingDeadline === null) {
                normalizedSettings.bindingDeadline = null;
            } else if (typeof planSettings.bindingDeadline === 'string') {
                normalizedSettings.bindingDeadline = new Date(planSettings.bindingDeadline);
            } else {
                normalizedSettings.bindingDeadline = planSettings.bindingDeadline;
            }
        }

        // Merge explicit removals with retained history only after all shared
        // configuration checks pass, then persist the coherent replacement once.
        const retainedOverrides = await mergeRequirementOverrides(manager, plan, overrides, removedOverrideIds);
        if (heldManager) {
            const references = retainedOverrides.map(row => {
                if (!row.profileId) throw new APIError('Requirement override Profile unavailable', {}, 503);
                return uuidKey(row.profileId);
            });
            userService.assertProfileReferenceScope(manager, references);
        }
        await requirementService.replaceRequirements(plan.id, roleRequirements, retainedOverrides, normalizedSettings, stayRequirements, manager, planDays);
    }
    if (heldManager) await saveRequirements(heldManager);
    else await activityService.withActivityTransaction(saveRequirements);
}

/** Merge admitted registration, assignment and proposal sources by stable profile identity, then enrich missing data. */
export async function buildParticipantAttendanceMap(
    plan: ActivityPlan,
    overrides: RequirementConfiguration["overrides"],
    existingAssignments: Record<string, AutoAssignmentSlotRow[]>,
    recommendations: AutoAssignmentMember[],
    eventParticipants: ParticipantRow[] = [],
    manager?: EntityManager,
): Promise<Record<string, ParticipantAttendance>> {
    const attendance: Record<string, ParticipantAttendance> = {};

    /** Enrich one identity without replacing known attendance, roles or names with absent values. */
    const upsert = (source: ParticipantAttendance) => {

        // Preserve earlier evidence when the later source omits a field.
        const participant = source.profileId ? {...source, profileId: uuidKey(source.profileId)} : source;
        const key = toParticipantKey(participant);
        if (!key) return;
        if (!attendance[key]) {
            attendance[key] = participant;
            return;
        }

        const existing = attendance[key];
        attendance[key] = {
            ...existing,
            arrivalDate: participant.arrivalDate ?? existing.arrivalDate,
            departureDate: participant.departureDate ?? existing.departureDate,
            roleIds: participant.roleIds ?? existing.roleIds,
            name: participant.name ?? existing.name,
        };
    };

    eventParticipants.forEach((participant) => {
        upsert({
            profileId: participant.profileId ?? undefined,
            arrivalDate: participant.arrivalDate ?? undefined,
            departureDate: participant.departureDate ?? undefined,
            name: participant.name ?? undefined,
        });
    });

    // Committed assignees remain part of the read projection after relinking or an
    // external-assignee policy change. Their names and recorded work must stay visible;
    // recommendation selection and persistence enforce eligibility independently.
    Object.keys(existingAssignments).forEach((key) => {

        // Only persisted profile-backed assignment identities enter this attendance map.
        const [type, id] = key.split(":");
        if (type === "profile") {
            upsert({profileId: String(id)});
        }
    });

    // Retained overrides can enrich a registered or already assigned profile's name,
    // but an override alone never adds a participant or grants recommendation eligibility.
    for (const override of overrides) {
        if (attendance[toParticipantKey({profileId: uuidKey(override.profileId)})]) {
            upsert({profileId: override.profileId, name: override.profile.name});
        }
    }
    for (const rec of recommendations) {
        if (!plan.eventId || attendance[toParticipantKey({profileId: uuidKey(rec.profileId)})]) {
            upsert({profileId: rec.profileId ?? undefined});
        }
    }

    // Resolve only missing display names in one DBAL read, on the caller's manager when supplied.
    const unnamedProfileIds = Object.values(attendance)
        .filter((participant) => participant.profileId && !participant.name)
        .map((participant) => participant.profileId as string);
    const profiles = await userService.getProfilesByIds(unnamedProfileIds, manager);
    profiles.forEach((profile) => upsert({profileId: profile.id, name: profile.name}));

    // Load roleIds from ActivityAssignmentRole for each participant
    const participantRoles = await activityService.getParticipantRolesForPlan(plan.id, manager);
    for (const {participantKey, roleIds} of participantRoles) {
        if (attendance[participantKey] && roleIds.length > 0) {
            attendance[participantKey].roleIds = [...new Set([...(attendance[participantKey].roleIds || []), ...roleIds])];
        }
    }

    return attendance;
}

/** Prepare the matching analysis/baseline context after each caller's own initial reads.
 * This operation is deliberately asynchronous: Event participants, missing names
 * and persisted participant roles are read in their existing order on the supplied manager. */
export async function prepareActivityRequirementContext(
    {plan, configuration, assignments, slots, slotRoles}: ActivityRequirementPreparationInputs,
    manager?: EntityManager,
) {

    // Read only the already selected parent, then retain registered and historical
    // assignee attendance through the existing shared enrichment operation.
    const eventParticipants = plan.event
        ? projectEventParticipants(await eventService.getEventParticipantRows(plan.event.id, manager)) : [];
    const attendance = await buildParticipantAttendanceMap(plan, configuration.overrides, assignments, [], eventParticipants, manager);

    // Both calculations consume the same slot-role quantities and assignment counts;
    // their distinct arithmetic and presentation remain with the existing engines/callers.
    const slotsWithRoles = projectRequirementSlots(slots, slotRoles);
    const assignedShiftCounts = Object.fromEntries(Object.entries(assignments)
        .map(([participantKey, participantAssignments]) => [participantKey, participantAssignments.length]));
    return {eventParticipants, calculation: {plan, participants: Object.values(attendance),
            roleRequirements: configuration.roleRequirements, overrides: configuration.overrides,
            stayRequirements: configuration.stayRequirements, slots: slotsWithRoles, assignedShiftCounts}};
}

/** Project stored role identity and quantities once for both requirement engines. */
function projectRequirementSlots(slots: ActivityRequirementPreparationInputs['slots'],
    slotRoles: ActivityRequirementPreparationInputs['slotRoles']) {

    // Normalize UUID/role identities without changing capacity, timeboxes or assigned quantities.
    return slots.map(slot => ({id: uuidKey(slot.id), day: slot.day, startTime: slot.startTime,
        endTime: slot.endTime, maxAssignees: slot.maxAssignees,
        roles: (slotRoles[uuidKey(slot.id)] ?? []).map(role => ({roleId: Number(role.id),
            maxQty: role.maxQty, assignedQty: role.assignedQty}))}));
}
