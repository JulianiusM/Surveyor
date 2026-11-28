/**
 * Prepares normalized Activity slot creation, editing, whole deletion and collection ordering through existing owners.
 * Exact Session generation precedes actor control and the established Event/sorted Activity graph locks.
 * Complete fresh authority, saved slot attribution and current-value comparisons admit every submitted
 * component before existing scalar/role writers run on that manager. Replies prepare before commit;
 * legacy routes retain their existing authority and separate role-write behavior until coherent cutover.
 */

import type {
    ActivityNewSlotContract, ActivityOrderBaselineContract, ActivityOrderInputContract, ActivitySlotBaselineContract,
    ActivitySlotPatchContract, MutationResultContract,
} from '../../../../types/shared/ApiSchemas';
import type {ApiCommandPreparation} from '../../../../types/shared/ApiTypes';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {PermissionActivitySlotAction} from '../../../../types/server/ActivityTypes';

import {isUuidIdentity, resolveUuidReferences, uuidKey} from '../../../../common/lib/uuid';
import {civilDateWindow} from '../../../../common/lib/civilDate';
import {ApiProblem} from '../../api/errors';
import {contractValidator} from '../../api/contracts';
import {comparisonToken, requireFieldComparison} from '../../api/transport';
import * as activityService from '../../database/services/activity/ActivityService';
import {permissionOperationAllowed} from '../../permissions/reading/reading';
import {normalizeActivitySlotPatch, prepareActivitySlotDraft, validatePlanRoleIds} from '../participation/slots';
import {permissionActivitySlotEditValues, permissionActivitySlotOwned} from './actions';
import settings from '../../settings';
import {withPermissionActivityAction} from './authority';

/**
 * Narrow the held admitted Activity context to one actual saved slot and its complete offered-role selection.
 * Validate/capture the item identity before waiting. The graph already holds this plan's slots, and the
 * scoped DBAL read cannot hydrate a foreign plan's content. Existing role containment checks run on this
 * same manager before the six-field baseline or sparse save consumes saved attribution.
 */
function withPermissionActivitySlot<Result>(planId: string, slotId: string, input: ApiSessionAdmissionEvidence,
    action: PermissionActivitySlotAction<Result>): Promise<Result> {
    if (!isUuidIdentity(slotId)) throw new ApiProblem('VALIDATION_FAILED');
    const slotKey = uuidKey(slotId);
    return withPermissionActivityAction(planId, input,

    /** Select only an actual child of the admitted locked plan before handing it to a finite slot operation. */
    async function selectSlot(manager, context) {
        const slot = await activityService.getActivityPlanSlot(manager, context.plan.id, slotKey);
        if (!slot) throw new ApiProblem('NOT_FOUND');
        const configured = await activityService.getConfiguredSlotRoles(manager, slot.id, context.plan.id);
        return action(manager, {...context, slot, roleIds: configured.map(row => row.role.id)});
    });
}

/**
 * Read only this current actor's permitted slot editor values and their existing comparison baseline.
 * Current Session/control/ordinary Read and actual containment complete before projection. No editable
 * field means denial, while a permitted field retains its actual nullable value and selected role IDs;
 * this independent baseline supplies no other participant information or write authority.
 */
export function readPermissionActivitySlotBaseline(planId: string, slotId: string,
    evidence: ApiSessionAdmissionEvidence): Promise<ActivitySlotBaselineContract> {
    return withPermissionActivitySlot(planId, slotId, evidence,

    /** Return only the finite admitted fields and their current actor-bound comparison. */
    async function readBaseline(_manager, context) {
        const values = permissionActivitySlotEditValues(context.read, context.slot, context.roleIds);
        if (!Object.keys(values).length) throw new ApiProblem('FORBIDDEN');
        return {values, editableFields: Object.keys(values) as ActivitySlotBaselineContract['editableFields'],
            editToken: comparisonToken('activity-slot', uuidKey(context.slot.id), context.session, values)};
    });
}

/**
 * Save every submitted slot field and offered-role selection atomically under current finite authority.
 * Clone closed generated input before awaiting admission. Reject any denied component and compare only
 * submitted fields, then retain the existing scalar coercions and same-plan role validation. Existing
 * scalar and role writers share this manager, and reply preparation can still roll back the complete save.
 */
export function patchPermissionActivitySlot(planId: string, slotId: string, input: ActivitySlotPatchContract,
    editToken: string | undefined, evidence: ApiSessionAdmissionEvidence,
    prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    const fields = {...input, ...(input?.roles !== undefined ? {roles: Array.isArray(input.roles) ? [...input.roles] : input.roles} : {})};
    if (!contractValidator('ActivitySlotPatch')(fields)) throw new ApiProblem('VALIDATION_FAILED');
    return withPermissionActivitySlot(planId, slotId, evidence,

    /** Admit the complete sparse request before shared persistence and precommit reply preparation. */
    async function savePatch(manager, context) {
        const values = permissionActivitySlotEditValues(context.read, context.slot, context.roleIds);
        if (Object.keys(fields).some(field => !Object.hasOwn(values, field))) throw new ApiProblem('FORBIDDEN');
        requireFieldComparison(editToken, comparisonToken('activity-slot', uuidKey(context.slot.id), context.session, values), Object.keys(fields));

        // Validate all selected plan-role references before either side of this whole sparse save writes.
        const roles = fields.roles !== undefined ? await validatePlanRoleIds(context.read.resource.resourceId, fields.roles, fields, manager) : undefined;
        if (!(await activityService.updateActivitySlot(context.slot.id, normalizeActivitySlotPatch(fields), manager))) {
            throw new ApiProblem('NOT_FOUND');
        }
        if (roles !== undefined) await activityService.updateActivitySlotRoles(context.slot.id, roles, manager);
        const result = {changed: true};
        prepare?.(result);
        return result;
    });
}

/**
 * Add the complete supported initial slot payload using current ordinary Read/Add independently of later edits.
 * Clone generated scalars and role IDs before waiting, reuse Quick Add's validation/position/UUID owner on
 * the held graph manager and attribute the new slot to the actual actor. Initial existing-role offers and
 * the slot commit together; no new plan-role or participant workflow is introduced. Prepare the existing
 * invariant acknowledgement while this complete transaction can still roll back.
 */
export function createPermissionActivitySlot(planId: string, input: ActivityNewSlotContract, evidence: ApiSessionAdmissionEvidence,
    prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    const fields = {...input, roles: Array.isArray(input?.roles) ? [...input.roles] : input?.roles};
    if (!contractValidator('ActivityNewSlot')(fields)) throw new ApiProblem('VALIDATION_FAILED');
    return withPermissionActivityAction(planId, evidence,

    /** Validate and create the admitted actor's initial slot and offered roles on this held manager. */
    async function addSlot(manager, context) {
        const profileId = context.read.recipient.profileId;
        if (profileId === null) throw new ApiProblem('AUTH_REQUIRED');
        if (!permissionOperationAllowed(context.read, 'items.add')) throw new ApiProblem('FORBIDDEN');
        const draft = await prepareActivitySlotDraft(context.plan, {...fields, date: fields.day}, manager);
        await activityService.addActivitySlots(context.plan.id, [draft.slot], profileId, manager);
        if (draft.roleIds.length) await activityService.addActivitySlotRoles(draft.slot.id!, draft.roleIds, manager);
        const result = {changed: true};
        prepare?.(result);
        return result;
    });
}

/**
 * Remove a whole actual slot through ordinary Remove or its finite saved own-item alternative.
 * Current ordinary Read and held containment precede the decision; participant Read and individual
 * coordination are not prerequisites for the native dependent cascade. Existing assignment, assigned-role,
 * offered-role and both recommendation-slot foreign keys retain their deletion actions; plan role definitions
 * survive. Use this same transaction and prepare the acknowledgement before commit.
 */
export function deletePermissionActivitySlot(planId: string, slotId: string, evidence: ApiSessionAdmissionEvidence,
    prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    if (!isUuidIdentity(slotId)) throw new ApiProblem('VALIDATION_FAILED');
    const slotKey = uuidKey(slotId);
    return withPermissionActivityAction(planId, evidence,

    /** Apply the actual slot's finite Remove alternative before the existing native deletion. */
    async function removeSlot(manager, context) {
        const slot = await activityService.getActivityPlanSlot(manager, context.plan.id, slotKey);
        if (!slot) throw new ApiProblem('NOT_FOUND');
        if (!permissionOperationAllowed(context.read, 'items.remove')
            && !permissionOperationAllowed(context.read, 'items.own.manage', permissionActivitySlotOwned(context.read, slot))) {
            throw new ApiProblem('FORBIDDEN');
        }
        await activityService.deleteActivitySlot(slot.id, manager);
        const result = {changed: true};
        prepare?.(result);
        return result;
    });
}

/**
 * Read the existing current Activity order scope and comparison under independent collection-order authority.
 * The shared civil-calendar window and deterministic slot query retain oversized-plan bounds and chronology.
 * Only current IDs/positions enter the baseline; owning every saved slot supplies no ordering alternative.
 */
export function readPermissionActivityOrderBaseline(planId: string, evidence: ApiSessionAdmissionEvidence,
    requestedStart?: string): Promise<ActivityOrderBaselineContract> {
    const windowStart = requestedStart;
    return withPermissionActivityAction(planId, evidence,

    /** Project only the existing window/order comparison after its independent module grant. */
    async function readOrder(manager, context) {
        if (!permissionOperationAllowed(context.read, 'activity.slots.order')) throw new ApiProblem('FORBIDDEN');
        const window = civilDateWindow(context.plan.startDate, context.plan.endDate, settings.value.activityMaxDurationDays, windowStart);
        const order = (await activityService.getActivitySlotsFlat(context.plan.id, manager, window.oversized ? window : undefined))
            .map(slot => ({slotId: slot.id, position: slot.pos}));
        return {order, editToken: comparisonToken('activity-order', uuidKey(context.plan.id), context.session, {order})};
    });
}

/**
 * Save the existing partial Activity position contract after current collection authority and whole-scope comparison.
 * Capture every submitted row before waiting. Preserve the original civil window, repeated references,
 * empty order and signed positions; resolve each reference in the actual current scope rather than imposing
 * another module's full permutation rule. Existing concurrent updates reuse this manager, and reply preparation
 * retains atomic rollback without changing old default-manager callers' dispatch or partial-failure behavior.
 */
export function reorderPermissionActivitySlots(planId: string, input: ActivityOrderInputContract, editToken: string | undefined,
    evidence: ApiSessionAdmissionEvidence, prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    const fields = {...input, order: Array.isArray(input?.order) ? input.order.map(row => ({...row})) : input?.order};
    if (!contractValidator('ActivityOrderInput')(fields)) throw new ApiProblem('VALIDATION_FAILED');
    return withPermissionActivityAction(planId, evidence,

    /** Compare the actual existing order scope before resolving and writing the submitted partial positions. */
    async function saveOrder(manager, context) {
        if (!permissionOperationAllowed(context.read, 'activity.slots.order')) throw new ApiProblem('FORBIDDEN');
        const window = civilDateWindow(context.plan.startDate, context.plan.endDate, settings.value.activityMaxDurationDays, fields.windowStart);
        const current = await activityService.getActivitySlotsFlat(context.plan.id, manager, window.oversized ? window : undefined);
        const order = current.map(slot => ({slotId: slot.id, position: slot.pos}));
        requireFieldComparison(editToken, comparisonToken('activity-order', uuidKey(context.plan.id), context.session, {order}), ['order']);
        const slots = resolveUuidReferences(fields.order.map(row => row.slotId), current, slot => slot.id);
        if (!slots) throw new ApiProblem('NOT_FOUND');
        await activityService.reorderActivitySlots(context.plan.id,
            fields.order.map((row, index) => ({slotId: slots[index].id, pos: row.position})), manager);
        const result = {changed: true};
        prepare?.(result);
        return result;
    });
}
