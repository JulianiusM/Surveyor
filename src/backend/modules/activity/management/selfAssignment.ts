/**
 * Prepares Activity's own Take and Leave commands through the established Session, Profile and graph entry.
 * The single own-action permission and ordinary Read admit both directions without a registration gate.
 * The native deadline retains its separate authority until its own rework. Preview and persistence share
 * the original warning and membership sources without activating an HTTP consumer.
 */

import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {AssignmentWarningPreview, PermissionActivityOwnAssignmentAction, PermissionActivitySlotContext,
    PermissionActivityContext} from '../../../../types/server/ActivityTypes';
import type {EntityManager} from 'typeorm';
import type {ActivityAssignmentInputContract, MutationResultContract} from '../../../../types/shared/ApiSchemas';
import type {ApiCommandPreparation} from '../../../../types/shared/ApiTypes';
import {isUuidIdentity, uuidKey} from '../../../../common/lib/uuid';
import {ApiProblem} from '../../api/errors';
import {contractValidator} from '../../api/contracts';
import {getActivityPlanSlot, getConfiguredSlotRoles} from '../../database/services/ActivityService';
import {APIError} from '../../lib/errors';
import {applyActivityAssignmentRole, removeActivityAssignmentRole} from '../participation/slots';
import {collectManualAssignmentWarnings, overlapConfirmation} from '../recommendations/recommendations';
import {withPermissionActivityAction} from './authority';
import {maySetPermissionActivitySelfAssignment} from './actions';
import {recommendationVisibility} from './recommendations';
import {permissionOperationAllowed} from '../../permissions/reading/reading';

/** Qualify both directions on the same existing held graph before selecting the actual slot. */
function withPermissionActivitySelfAssignment<Result>(planId: string, slotId: string,
    evidence: ApiSessionAdmissionEvidence, action: PermissionActivityOwnAssignmentAction<Result>): Promise<Result> {
    if (!isUuidIdentity(slotId)) throw new ApiProblem('VALIDATION_FAILED');
    const id = uuidKey(slotId);

    /** Check current own-action authority and the independent timing rule before returning a contained slot. */
    return withPermissionActivityAction(planId, evidence, async function admitSelfAssignment(manager, context) {

        // The current stored actor and locked plan must qualify before selecting any slot content.
        if (!await maySetPermissionActivitySelfAssignment(manager, context.plan, context.read, context.session)) {
            throw new ApiProblem('FORBIDDEN');
        }
        const slot = await getActivityPlanSlot(manager, context.plan.id, id);
        if (!slot) throw new ApiProblem('NOT_FOUND');
        return action(manager, {...context, slot});
    });
}

/** Review the admitted actor's own complete collision evidence and project only current visible sibling details. */
export function previewPermissionActivitySelfAssignment(planId: string, slotId: string,
    evidence: ApiSessionAdmissionEvidence): Promise<AssignmentWarningPreview> {
    return withPermissionActivitySelfAssignment(planId, slotId, evidence, async function preview(manager, context) {
        const profileId = context.read.recipient.profileId!;
        return previewAdmittedActivityAssignment(manager, context, context.slot, profileId);
    });
}

/** Admit a deliberately selected existing visible participant through common coordinator authority. */
export function previewPermissionActivityAssignment(planId: string, slotId: string, profileId: string | undefined,
    evidence: ApiSessionAdmissionEvidence): Promise<AssignmentWarningPreview> {
    if (profileId === undefined) return previewPermissionActivitySelfAssignment(planId, slotId, evidence);
    if (!isUuidIdentity(slotId) || !isUuidIdentity(profileId)) throw new ApiProblem('VALIDATION_FAILED');
    const slotKey = uuidKey(slotId);
    const target = uuidKey(profileId);
    return withPermissionActivityAction(planId, evidence, async function previewOther(manager, context) {

        // Resolve only contained slots after fresh coordination authority before reading any target warning sources.
        if (!permissionOperationAllowed(context.read, 'assignments.others.manage')) throw new ApiProblem('FORBIDDEN');
        const slot = await getActivityPlanSlot(manager, context.plan.id, slotKey);
        if (!slot) throw new ApiProblem('NOT_FOUND');
        return previewAdmittedActivityAssignment(manager, context, slot, target);
    });
}

/** Compare canonical warning evidence while delivering only fields the current actor can see. */
async function previewAdmittedActivityAssignment(manager: EntityManager, context: PermissionActivityContext,
    slot: PermissionActivitySlotContext['slot'], profileId: string): Promise<AssignmentWarningPreview> {
    const visibility = await recommendationVisibility(manager, context);
    if (!visibility.mayDisplay(profileId, slot.id)) throw new ApiProblem('FORBIDDEN');

    // The digest covers the full warning state, while the response follows the normalized source privacy checks.
    const warnings = await collectManualAssignmentWarnings(context.plan, slot, profileId, manager);
    const current = [{recommendation: {itemId: slot.id, profileId, manual: true}, warnings}];
    const [projected] = await visibility.projectWarnings(current);
    return {warnings: projected!.warnings, overlapConfirmation: overlapConfirmation(context.plan.id, current)};
}

/**
 * Apply one deliberate Take or Leave with an optional offered role on the held current graph.
 * Keep the shared capacity, role, overlap and rollback semantics, including an implicit reserved default.
 */
export function setPermissionActivitySelfAssignment(planId: string, slotId: string, input: ActivityAssignmentInputContract,
    evidence: ApiSessionAdmissionEvidence, prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    const body = {...input};
    if (!contractValidator('ActivityAssignmentInput')(body)) throw new ApiProblem('VALIDATION_FAILED');
    return withPermissionActivitySelfAssignment(planId, slotId, evidence, async function save(manager, context) {
        const {slot, plan, read} = context;
        if (body.role !== undefined) {

            // Keep explicit role selection tied to the actual currently configured offer, even for a release.
            if (!body.role.trim()) throw new APIError('Activity role is required', {slotId}, 400, {cause: 'ACTIVITY_ROLE_REQUIRED'});
            const configured = await getConfiguredSlotRoles(manager, slot.id, plan.id);
            if (!configured.some(row => row.role.title === body.role)) {
                throw new APIError('Activity role is not available for this slot', {slotId}, 400, {cause: 'ACTIVITY_ROLE_UNAVAILABLE'});
            }
        }

        // The selected Profile is the admitted actor. Shared membership writers decide capacity and current role state.
        if (body.assigned) {
            await applyActivityAssignmentRole(manager, plan, slot, read.recipient.profileId!, body.role, body.overlapConfirmation);
        } else {
            await removeActivityAssignmentRole(manager, plan.id, slot.id, read.recipient.profileId!, body.role);
        }
        const result = {changed: true};
        prepare?.(result);
        return result;
    });
}
