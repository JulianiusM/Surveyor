/**
 * Prepares existing-plan Activity role creation independently of slot authoring and assignment coordination.
 * Current Session/actor/Event/graph admission and ordinary Read supply the held manager; the catalogue's
 * plan-role creation Use admits the existing reserved-name/checkbox/reuse feature writer. No slot, person,
 * internal default-role ensure or live route is changed, and reply preparation remains precommit.
 */

import type {ActivityRoleInputContract, MutationResultContract} from '../../../../types/shared/ApiSchemas';
import type {ApiCommandPreparation} from '../../../../types/shared/ApiTypes';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';

import {ApiProblem} from '../../api/errors';
import {contractValidator} from '../../api/contracts';
import {permissionOperationAllowed} from '../../permissions/reading/reading';
import {addActivityRole} from '../participation/slots';
import {withPermissionActivityAction} from './authority';

/**
 * Create or reuse one supported plan role using its own current Use alongside ordinary resource Read.
 * Detach validated scalar input before admission, preserve the old feature's raw name and default checkbox
 * semantics, and reuse its existing manager-aware role owner. Existing names retain their stored properties;
 * a failed acknowledgement rolls back a new role without adding a slot or assignee prerequisite.
 */
export function createPermissionActivityRole(planId: string, input: ActivityRoleInputContract, evidence: ApiSessionAdmissionEvidence,
    prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    const fields = {...input};
    if (!contractValidator('ActivityRoleInput')(fields)) throw new ApiProblem('VALIDATION_FAILED');
    return withPermissionActivityAction(planId, evidence,

    /** Reuse the same actual plan-role creator after independent current role-creation admission. */
    async function createRole(manager, context) {
        if (!permissionOperationAllowed(context.read, 'activity.roles.create')) throw new ApiProblem('FORBIDDEN');
        await addActivityRole(context.plan, {...fields, isDefault: fields.isDefault ? 'on' : undefined}, manager);
        const result = {changed: true};
        prepare?.(result);
        return result;
    });
}
