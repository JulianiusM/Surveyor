/**
 * Owns prepared normalized Packing/Drivers self-contribution commands through existing list business writers.
 * The common permission administration entry captures current actor control and coordinates identity,
 * Event and root locks before this feature locks an actual item and resolves its complete memberships.
 * Both joining and leaving require current ordinary Read and self-contribution Use. Existing membership
 * operations retain capacity, idempotency and duplicate-removal behavior on that same manager; optional
 * reply preparation runs before commit. These staged commands activate no route or legacy fallback.
 */

import type {ListAssignmentResultContract} from '../../../../types/shared/ApiSchemas';
import type {ApiCommandPreparation} from '../../../../types/shared/ApiTypes';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {ListType} from '../../../../types/server/ListTypes';
import type {PermissionWriteOptions, SessionLike} from '../../../../types/server/PermissionTypes';

import {isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {ApiProblem} from '../../api/errors';
import {requireApiProfileId} from '../../api/session';
import {getLockedListAssignment} from '../../database/services/lists/ListService';
import {permissionAuthorityReadContext, withPermissionOperationAuthority} from '../../permissions/management/administration';
import {applyListMembership} from '../membership';
import {permissionOperationAllowed} from '../../permissions/reading/reading';

/**
 * Apply one Profile's desired saved assignment state after fresh normalized authorization under shared locks.
 * Validate and detach the finite family/item/state and actor before transaction admission can yield.
 * Current resource control and complete authority precede the item lookup; foreign items are not writable.
 * Reuse the existing membership business operation and prepare its generated reply while rollback remains
 * possible. Missing/denied/full items retain existing Problems, and a denied Leave changes no assignment.
 */
export function setPermissionListSelfAssignment<Type extends ListType>(type: Type, listId: string, itemId: string,
    assigned: boolean, session: SessionLike | ApiSessionAdmissionEvidence, prepare?: ApiCommandPreparation<ListAssignmentResultContract>,
    options?: PermissionWriteOptions): Promise<ListAssignmentResultContract> {
    if (type !== 'packing' && type !== 'drivers' || !isUuidIdentity(itemId) || typeof assigned !== 'boolean') {
        throw new ApiProblem('VALIDATION_FAILED');
    }
    requireApiProfileId('sessionId' in session ? session.identity : session);
    const itemKey = uuidKey(itemId);
    return withPermissionOperationAuthority({resourceType: type, resourceId: listId}, session, [], async (manager, context) => {

        // Convert only the already complete held authority into the same finite action context used by prepared views.
        const read = permissionAuthorityReadContext(context);
        if (!permissionOperationAllowed(read, 'self.contribute')) throw new ApiProblem('FORBIDDEN');

        // Identity/Event/root locks are already held. This narrower item lock introduces no late Profile lock.
        const profileId = context.recipient.profileId!;
        const snapshot = await getLockedListAssignment(type, manager, itemKey, profileId);
        if (!snapshot.item || !sameUuid(snapshot.item.entityId, context.resource.resourceId)) throw new ApiProblem('NOT_FOUND');
        const assignedCount = await applyListMembership(type, snapshot.item.id, profileId, assigned,
            {manager, item: snapshot.item, existing: snapshot.existing, count: snapshot.count}, 'versioned');

        // A serialization/preparation rejection still rolls back the membership instead of rejecting after commit.
        const result = {listId: context.resource.resourceId, itemId: snapshot.item.id, selfAssigned: assigned,
            assignedCount, maxAssignees: snapshot.item.maxAssignees ?? null};
        prepare?.(result);
        return result;
    }, options);
}
