/** Enforces Activity role capacity from the assignment links and quota supplied by the held writer. */

import type {ActivityAssignment} from '../../database/entities/activity/ActivityAssignment';
import {APIError} from '../../lib/errors';

/** Count the actual links for this numeric role, independently from the slot's participant count. */
export function countActivityRoleLinks(assignment: ActivityAssignment, roleId: number): number {
    return assignment.activityAssignmentRoles.filter(link => link.role.id === roleId).length;
}

/** A finite maximum covers the entire proposed link count. NULL and absent offers have no maximum. */
export function assertActivityRoleCapacity(projectedCount: number, maxQty: number | null | undefined, data: object): void {
    if (maxQty != null && projectedCount > maxQty) {
        throw new APIError('This activity role is already full', data, 409, {cause: 'ACTIVITY_ROLE_FULL'});
    }
}
