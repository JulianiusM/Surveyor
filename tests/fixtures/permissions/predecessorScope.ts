/** Preserves the pure predecessor actor comparisons used by the historical mask reference tests. */
import {sameUuid} from '../../../src/common/lib/uuid';
import {PERM} from '../../../src/backend/modules/lib/permissions';
import type {PermType, SessionLike} from '../../../src/types/server/PermissionTypes';

/** Compare the selected Profile with the saved owner, independently of account identity. */
export function isPredecessorOwner(session: SessionLike, ownerId: string): boolean {
    return sameUuid(session.profile?.id, ownerId);
}

/** Reproduce the historical discovery mask input without loading permissions or evaluating current authority. */
export function predecessorQueryScope(session: SessionLike, permission: PermType) {
    const audiences = ['public'];

    // Both kinds used the old broad Guest channel. Only an account also used Authenticated.
    if (session.profile?.user?.id) audiences.push('authenticated');
    if (session.profile?.user?.id || session.profile?.guest?.id) audiences.push('guest');
    return {profileId: session.profile?.id ?? null, audiences, requiredMask: PERM[permission]};
}
