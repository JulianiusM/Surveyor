/**
 * Prepares existing-person Activity removal and same-slot role replacement through the actual guarded owners.
 * Common coordination and actual saved-own-slot coordination are independent finite alternatives. Current
 * ordinary Read precedes exact source selection; no target Profile reference is written or qualified.
 * Existing role/quota/member checks and native deletion share the held graph manager and precommit reply.
 * A partial visible roster does not become a complete browser role-replacement form through these commands.
 */

import type {ActivityRoleAssignmentsInputContract, MutationResultContract} from '../../../../types/shared/ApiSchemas';
import type {ApiCommandPreparation} from '../../../../types/shared/ApiTypes';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {PermissionReadContext} from '../../../../types/server/PermissionTypes';
import type {ActivitySlot} from '../../database/entities/activity/ActivitySlot';

import {isUuidIdentity, uuidKey} from '../../../../common/lib/uuid';
import {ApiProblem} from '../../api/errors';
import {contractValidator} from '../../api/contracts';
import {deleteActivitySlotAssignment, getActivityPlanSlot, getActivityResourceAssignment} from '../../database/services/ActivityService';
import {permissionOperationAllowed, permissionReadAllows} from '../../permissions/reading/reading';
import {applyActivityRoleAssignments} from '../participation/slots';
import {permissionActivitySlotOwned} from './actions';
import {withPermissionActivityAction} from './authority';

/** Apply common coordination or its finite actual saved-own-slot alternative without borrowing item authoring or self Use. */
function mayCoordinate(read: PermissionReadContext, slot: ActivitySlot): boolean {
    return permissionOperationAllowed(read, 'assignments.others.manage')
        || permissionOperationAllowed(read, 'activity.assignments.ownSlots.manage', permissionActivitySlotOwned(read, slot));
}

/**
 * Remove one current actual assignment after actor-only admission and finite current coordination.
 * Admit the primitive decimal handle before waiting, then select only requested-plan/item identity.
 * Missing, foreign and unmanageable handles share one forbidden result. Existing native deletion writes
 * no target Profile reference and introduces no namespace, owner search or Profile lock; preparation may
 * still roll back deletion on the existing Session/actor/Event/graph transaction.
 */
export function deletePermissionActivityAssignment(planId: string, assignmentId: string, evidence: ApiSessionAdmissionEvidence,
    prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    if (typeof assignmentId !== 'string' || !contractValidator('DecimalId')(assignmentId)) throw new ApiProblem('VALIDATION_FAILED');
    const handle = Number(assignmentId);
    return withPermissionActivityAction(planId, evidence,

    /** Qualify only actual current scope/ownership before the existing assignment deletion. */
    async function removeAssignment(manager, context) {
        const common = permissionOperationAllowed(context.read, 'assignments.others.manage');
        const ownSlot = permissionReadAllows(context.read, {capability: 'activity.assignments.ownSlots.manage', responsibility: 'use'});
        if (!common && !ownSlot) throw new ApiProblem('FORBIDDEN');
        const assignment = await getActivityResourceAssignment(manager, context.plan.id, handle);
        if (!assignment) throw new ApiProblem('FORBIDDEN');
        const slot = await getActivityPlanSlot(manager, context.plan.id, assignment.itemId);
        if (!slot || !mayCoordinate(context.read, slot)) throw new ApiProblem('FORBIDDEN');
        await deleteActivitySlotAssignment(assignment.id, manager);
        const result = {changed: true};
        prepare?.(result);
        return result;
    });
}

/**
 * Replace roles only among this actual slot's already saved assignees under current finite coordination.
 * Clone every generated primitive row before waiting, then select the held actual slot and require its
 * common-or-own-slot action. The shared feature validates all offered roles, membership and quotas before
 * whole replacement; it neither signs up a person nor creates/configures roles. Preparation is precommit.
 */
export function replacePermissionActivityAssignmentRoles(planId: string, slotId: string, input: ActivityRoleAssignmentsInputContract,
    evidence: ApiSessionAdmissionEvidence, prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    const fields = {...input, assignments: Array.isArray(input?.assignments) ? input.assignments.map(row => ({...row})) : input?.assignments};
    if (!isUuidIdentity(slotId) || !contractValidator('ActivityRoleAssignmentsInput')(fields)) throw new ApiProblem('VALIDATION_FAILED');
    const slotKey = uuidKey(slotId);
    return withPermissionActivityAction(planId, evidence,

    /** Reuse the actual same-slot business core after current command authority. */
    async function replaceRoles(manager, context) {
        const slot = await getActivityPlanSlot(manager, context.plan.id, slotKey);
        if (!slot) throw new ApiProblem('NOT_FOUND');
        if (!mayCoordinate(context.read, slot)) throw new ApiProblem('FORBIDDEN');
        await applyActivityRoleAssignments(manager, context.plan.id, slot.id, fields.assignments, fields);
        const result = {changed: true};
        prepare?.(result);
        return result;
    });
}
