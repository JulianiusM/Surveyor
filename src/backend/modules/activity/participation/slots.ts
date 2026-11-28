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


/**
 * Owns Activity slot, signup and role commands shared by direct and versioned adapters.
 * Feature policy checks date ranges, capacity, roles and overlap review before DBAL
 * persistence. Existing coordinating root/slot/assignment locks remain the write boundary, and optional
 * adapter admission joins those locks. Follow-up role writes retain their separate transaction behavior.
 */

import type {ActivityRoleAssignmentsInputContract, ActivitySlotPatchContract} from '../../../../types/shared/ApiSchemas';
import type {ActivitySlotDraft, ActivityPropertyPatch, ActivityAssignmentRoleReference} from '../../../../types/server/ActivityTypes';
import type {EntityManager} from 'typeorm';
import type {ActivityPlan} from '../../database/entities/activity/ActivityPlan';
import type {ActivitySlot} from '../../database/entities/activity/ActivitySlot';
import type {ActivityAssignment} from '../../database/entities/activity/ActivityAssignment';

import type {SessionLike} from '../../../../types/server/PermissionTypes';

import * as activityService from '../../database/services/activity/ActivityService';
import {collectManualAssignmentWarnings, overlapConfirmation, requireOverlapConfirmation} from '../recommendations/recommendations';
import {invalidateEventContext} from '../allocation/autoAssignment';
import {requireActivityDuration} from './requirements';
import {requireRecommendationContext} from './context';
import {assertActivityRoleCapacity, countActivityRoleLinks} from './roleCapacity';
import {invalidateGeneratedRecommendations} from '../../database/services/activity/ActivityRecommendationService';
import {APIError} from '../../lib/errors';
import {fromISOtoLocal} from '../../lib/calendar';
import {sameUuid} from '../../../../common/lib/uuid';
import {generateUniqueId} from '../../lib/identity/generation';

/** Preserve the native cutoff and its separately governed late-action threshold for both taking and leaving. */
export function activitySelfAssignmentDeadlineClosed(plan: ActivityPlan, now = Date.now()): boolean {
    return plan.bindingDeadline != null && plan.bindingDeadline.getTime() <= now;
}

/** Add or reuse a named plan role after rejecting the reserved default name.
 * The admitted plan supplies scope; retain the direct form's checkbox interpretation and DBAL result. */
export async function addActivityRole(plan: ActivityPlan, body: any, manager?: EntityManager) {
    const {name, description, isDefault} = body;
    if (!name || name === "default") throw new APIError('Missing name', body, 400, {cause: 'ACTIVITY_ROLE_NAME_INVALID'});
    return activityService.ensureRoleId(plan.id, name, isDefault === 'on', description, manager);
}

/** Role quotas and assignment ownership are checked before replacing any role links. */
export async function updateRoleAssignments(slotId: string, body: any) {
    const {assignments} = body;
    if (!Array.isArray(assignments)) throw new APIError('Not an array', body, 400);
    const current = await activityService.getActivitySlotById(slotId);
    if (!current) throw new APIError('Activity slot not found', {slotId}, 404);
    const planId = current.entityId;

    /** Replace role links only after locked assignment membership and quota checks. */
    async function saveRoles(manager: EntityManager): Promise<void> {

        // The plan and activity locks fence concurrent role/assignment changes.
        const plan = await requireRecommendationContext(manager, planId);
        const [slot] = await activityService.getLockedActivitySlots(manager, [slotId]);
        if (!slot) throw new APIError('Activity slot not found', {slotId}, 404);
        await applyActivityRoleAssignments(manager, plan.id, slotId, assignments, body);
    }
    await activityService.withActivityTransaction(saveRoles);
    return 'Assignments updated';
}

/**
 * Replace roles only among the actual slot's existing assignees on its caller's held graph manager.
 * Load complete offered roles and current same-slot assignments, then preserve the original role-name,
 * parseInt/null and quota checks before any link replacement. Omitted choices remove role links without
 * removing slot membership. Old and prepared commands
 * share this business writer, with admission/transaction ownership remaining at their existing boundaries.
 */
export async function applyActivityRoleAssignments(manager: EntityManager, planId: string, slotId: string,
    assignments: ActivityRoleAssignmentsInputContract['assignments'], body: object): Promise<void> {
    const configured = await activityService.getConfiguredSlotRoles(manager, slotId, planId);
    const byName = new Map(configured.map((entry) => [entry.role.title, entry]));
    const currentAssignments = await activityService.getLockedPlanAssignments(manager, planId, slotId);
    const assignmentIds = new Set(currentAssignments.map((assignment) => assignment.id));
    const requestedCounts = new Map<string, number>();
    const rows: ActivityAssignmentRoleReference[] = [];

    // Validate every requested role and assignee before replacing any links.
    for (const entry of assignments) {
        const role = entry && byName.get(entry.role);
        if (!role) throw new APIError('Roles must be configured for this activity slot', body, 400, {cause: 'ACTIVITY_ROLE_UNAVAILABLE'});
        const assignmentId = entry.assignmentId === null ? null : Number.parseInt(entry.assignmentId) || null;
        if (assignmentId === null) continue;
        if (!assignmentIds.has(assignmentId)) throw new APIError('Assignment not found in this slot', body, 400, {cause: 'ACTIVITY_ASSIGNMENT_INVALID'});
        const count = (requestedCounts.get(entry.role) ?? 0) + 1;
        const maximum = entry.role === 'default' ? role.maxQty : role.maxQty ?? 0;
        assertActivityRoleCapacity(count, maximum, {slotId, role: entry.role});
        requestedCounts.set(entry.role, count);
        rows.push({assignmentId, roleId: role.role.id});
    }
    await activityService.replaceActivityAssignmentRoles(manager, [...assignmentIds], rows);
}

/**
 * Slot/role quotas are command policy. Read and validate them after the root and slot locks,
 * then pass only the selected IDs to DBAL. An existing role link is an idempotent no-op.
 */
export async function assignActivityAssignmentRole(itemId: string, profileId: string, roleName = 'default', confirmation?: unknown): Promise<void> {
    const current = await activityService.getActivitySlotById(itemId);
    if (!current) throw new APIError('Activity slot not found', {itemId}, 404);
    const planId = current.entityId;

    /** Acquire the original graph/slot fence and pass the actual source rows into the shared signup writer. */
    async function assignParticipant(manager: EntityManager): Promise<void> {

        // Read each narrower scope only after its coordinating root context,
        // retaining all selected rows on this transaction's manager.
        const plan = await requireRecommendationContext(manager, planId);
        const [slot] = await activityService.getLockedActivitySlots(manager, [itemId]);
        if (!slot) throw new APIError('Activity slot not found', {itemId}, 404);

        await applyActivityAssignmentRole(manager, plan, slot, profileId, roleName, confirmation, itemId);
    }
    await activityService.withActivityTransaction(assignParticipant);
}

/**
 * Take an admitted slot or offered role on the caller's held Activity graph. Current signups own capacity
 * and idempotence, first commitments require the existing overlap evidence, and configured roles have their own
 * quotas. Direct callers may supply the request identity spelling for the existing comparison.
 */
export async function applyActivityAssignmentRole(manager: EntityManager, plan: ActivityPlan, slot: ActivitySlot,
    profileId: string, roleName = 'default', confirmation?: unknown, itemId = slot.id): Promise<void> {
    const assignments = await activityService.getLockedPlanAssignments(manager, plan.id, itemId);
    const existing = findProfileAssignment(assignments, profileId);
    if (!existing && !plan.allowOverfillAfterFull && slot.maxAssignees != null && assignments.length >= slot.maxAssignees) {
        throw new APIError('This activity slot is already full', {itemId}, 409, {cause: 'ACTIVITY_FULL'});
    }
    let role = await activityService.getActivityRoleByName(manager, plan.id, roleName);
    if (!role && roleName !== 'default') {
        throw new APIError('Activity role is not available for this plan', {itemId, roleName}, 400, {cause: 'ACTIVITY_ROLE_UNAVAILABLE'});
    }

    // A repeated role signup ends before overlap review or another insert.
    if (role && existing && countActivityRoleLinks(existing, role.id)) return;
    if (!existing) {
        const warnings = await collectManualAssignmentWarnings(plan, slot, profileId, manager);
        const observed = [{recommendation: {itemId, profileId, manual: true}, warnings}];
        requireOverlapConfirmation(overlapConfirmation(plan.id, observed), confirmation);
    }
    if (role) {

        // A configured quota still applies when the plan allows slot overfill, including for the default role.
        const roleId = role.id;
        const configured = await activityService.getConfiguredSlotRoles(manager, itemId, plan.id);
        const slotRole = configured.find(entry => entry.role.id === roleId);
        if (!slotRole && roleName !== 'default') {
            throw new APIError('Activity role is not available for this slot', {itemId, roleName}, 400, {cause: 'ACTIVITY_ROLE_UNAVAILABLE'});
        }
        const roleCount = assignments.reduce((count, assignment) => count + countActivityRoleLinks(assignment, roleId), 0);
        assertActivityRoleCapacity(roleCount + 1, slotRole?.maxQty, {itemId, roleName});
    }

    // Only the reserved default can be ensured here. A named role comes from the existing plan and slot.
    if (!role) [role] = await activityService.ensureRoleId(plan.id, 'default', true, undefined, manager);
    await activityService.saveActivityAssignmentRole(manager, plan.id, itemId, profileId, role.id, existing?.id);
}

/** Select the matching Profile UUID from the already-scoped signups. */
function findProfileAssignment(assignments: readonly ActivityAssignment[], profileId: string): ActivityAssignment | undefined {
    return assignments.find(assignment => sameUuid(assignment.profileId, profileId));
}

/** Removing the last role ends the signup; the shared assignment operation owns this decision. */
export async function unassignActivityAssignmentRole(itemId: string, profileId: string, roleName = 'default'): Promise<void> {
    const current = await activityService.getActivitySlotById(itemId);
    if (!current) return;
    const planId = current.entityId;

    /** Remove the saved signup or selected role under the existing context locks.
     * Missing signups are no-ops; the default command or removal of its sole role
     * deletes the assignment, otherwise only the matching role link is deleted. */
    async function unassignParticipant(manager: EntityManager): Promise<void> {
        const plan = await requireRecommendationContext(manager, planId);
        await activityService.getLockedActivitySlots(manager, [itemId]);

        await removeActivityAssignmentRole(manager, plan.id, itemId, profileId, roleName);
    }
    await activityService.withActivityTransaction(unassignParticipant);
}

/**
 * Release the current Profile's admitted held signup or one selected role. A missing signup is idempotent.
 * Leaving the whole slot or removing its sole role deletes the signup through the original source cascade.
 */
export async function removeActivityAssignmentRole(manager: EntityManager, planId: string, itemId: string,
    profileId: string, roleName = 'default'): Promise<void> {
    const assignments = await activityService.getLockedPlanAssignments(manager, planId, itemId);
    const assignment = findProfileAssignment(assignments, profileId);
    if (!assignment) return;

    // Other roles keep their actual membership. Only the selected current role link is removed in that case.
    const role = assignment.activityAssignmentRoles.find(entry => entry.role.title === roleName);
    if (roleName === 'default' || (role && assignment.activityAssignmentRoles.length === 1)) {
        await activityService.deleteActivitySlotAssignment(assignment.id, manager);
    } else if (role) {
        await activityService.deleteActivityAssignmentRole(manager, role.id);
    }
}

/** Apply admitted root properties against the caller's locked plan and manager.
 * Plan narrowing and slot writes share this range policy; context/field admission
 * and transport projection remain with the controller's existing transaction. */
export async function applyActivityProperties(planId: string, plan: ActivityPlan, patch: ActivityPropertyPatch,
    manager: EntityManager): Promise<void> {

    // Omitted bounds retain the locked dates. Narrowing a range must retain
    // every saved slot before cancellation or persistence can happen.
    const startDate = patch.startDate ?? plan.startDate;
    const endDate = patch.endDate ?? plan.endDate;
    if (startDate > endDate) throw new APIError('Start date must be before end date', {}, 400, {cause: 'ACTIVITY_DATE_RANGE_INVALID'});
    requireActivityDuration(startDate, endDate, plan);
    if (startDate !== plan.startDate || endDate !== plan.endDate) {
        if (await activityService.hasActivitySlotsOutsideRange(manager, plan.id, startDate, endDate)) {
            throw new APIError('The activity date range must include every saved slot', {}, 409, {cause: 'ACTIVITY_DATE_RANGE_EXCLUDES_ACTIVITIES'});
        }

        // Cancel while holding the lock: even a change back to the original dates
        // must invalidate a waiting job. Cancellation after rollback is conservative.
        invalidateEventContext(planId);
        await invalidateGeneratedRecommendations(manager, plan.id);
    }

    // Keep the approved sparse write on this same manager after its guards.
    await activityService.updateActivityPlanProperties(plan.id, patch, manager);
}

/** Keep a new slot inside its plan's inclusive date range. */
function validateSlotDate(plan: ActivityPlan, day?: string): void {

    // Callers repeat this comparison under the root lock before persistence.
    if (!day || day < plan.startDate || day > plan.endDate) {
        throw new APIError('Slot date must be within the activity plan date range', {}, 400, {cause: 'ACTIVITY_DATE_OUTSIDE_PLAN'});
    }
}

/**
 * Prepare the existing Quick Add payload in its original validation and allocation order.
 * Date, title and time checks precede same-plan role validation, maximum position and UUID allocation.
 * Reuse a supplied held manager for staged atomic creation without changing direct form coercions,
 * defaults or create-only identity failure semantics; persistence stages remain with the caller.
 */
export async function prepareActivitySlotDraft(plan: ActivityPlan, body: any, manager?: EntityManager): Promise<ActivitySlotDraft> {

    // Reject unusable draft dates and times before preparing any persistence.
    const {date, title = '', description = '', startTime, endTime, maxAssignees = 1, roles = []} = body;
    const d = fromISOtoLocal(date);
    if (d < fromISOtoLocal(plan.startDate) || d > fromISOtoLocal(plan.endDate))
        throw new APIError('Date outside range', body, 400, {cause: 'ACTIVITY_DATE_OUTSIDE_PLAN'});

    if (!title) throw new APIError('Title required', body, 400);

    const timePattern = /^\d{2}:\d{2}(?::\d{2})?$/;
    if (startTime && !timePattern.test(startTime)) {
        throw new APIError('Invalid start time', body, 400);
    }
    if (endTime && !timePattern.test(endTime)) {
        throw new APIError('Invalid end time', body, 400);
    }
    if (startTime && endTime && startTime >= endTime) {
        throw new APIError('End time must be after start time', body, 400, {cause: 'ACTIVITY_TIME_ORDER_INVALID'});
    }

    // Role membership and the next saved position come from this same plan.
    const normalizedRoles = await validatePlanRoleIds(plan.id, roles, body, manager);
    const last = Number(await activityService.getLastActivitySlotNumber(plan.id, date, manager)) || 0;
    const slot: Partial<ActivitySlot> = {
        id: generateUniqueId(),
        day: date,
        title,
        description,
        startTime: startTime || null,
        endTime: endTime || null,
        maxAssignees: Number(maxAssignees) || 1,
        pos: last + 1
    };
    return {slot, roleIds: normalizedRoles};
}

/** Validate an activity draft, then retain the existing slot transaction followed by its separate offered-role write. */
export async function quickAddSlot(plan: ActivityPlan, body: any, session: SessionLike) {
    const {slot, roleIds} = await prepareActivitySlotDraft(plan, body);

    /** Recheck the current date range under the plan lock before adding the row. */
    async function saveSlot(manager: EntityManager): Promise<void> {

        // A concurrent plan edit cannot make the original unlocked range authoritative.
        const currentPlan = await requireRecommendationContext(manager, plan.id);
        validateSlotDate(currentPlan, slot.day);
        await activityService.addActivitySlots(currentPlan.id, [slot], session.profile!.id, manager);
    }
    await activityService.withActivityTransaction(saveSlot);

    // Preserve the follow-up role write; diagnostics add no new transaction guarantee.
    if (roleIds.length > 0) {
        await activityService.addActivitySlotRoles(slot.id!, roleIds);
    }
    return 'Slot added';
}

/**
 * Normalize the existing sparse slot editor's scalar values without writing or changing field authority.
 * Omitted fields remain absent; cleared times/descriptions and falsey numeric capacity retain their
 * existing null conversion. The held slot command separately validates and saves offered roles.
 */
export function normalizeActivitySlotPatch(body: ActivitySlotPatchContract): Partial<ActivitySlot> {
    const staged: Partial<ActivitySlot> = {};
    if (body.startTime !== undefined) staged.startTime = body.startTime || null;
    if (body.endTime !== undefined) staged.endTime = body.endTime || null;
    if (body.title !== undefined) staged.title = body.title;
    if (body.description !== undefined) staged.description = body.description || null;
    if (body.maxAssignees !== undefined) staged.maxAssignees = Number(body.maxAssignees) || null;
    return staged;
}

/** Normalize selected role IDs and reject roles outside their activity plan. */
export async function validatePlanRoleIds(planId: string, roles: unknown, body: unknown, manager?: EntityManager): Promise<number[]> {

    // Numeric conversion retains form values; malformed IDs never reach a query.
    if (!Array.isArray(roles)) throw new APIError('Invalid roles', {body}, 400);
    const normalized = roles.map(Number);
    if (normalized.some((roleId) => !Number.isInteger(roleId) || roleId <= 0)) {
        throw new APIError('Invalid roles', {body}, 400);
    }

    // Membership, rather than a posted role ID alone, authorizes this plan's selection.
    const allowed = new Set((await activityService.getAllRoles(planId, manager)).map((role) => role.id));
    if (normalized.some((roleId) => !allowed.has(roleId))) {
        throw new APIError('Roles must belong to this activity plan', {body}, 400, {cause: 'ACTIVITY_ROLE_UNAVAILABLE'});
    }
    return [...new Set(normalized)];
}
