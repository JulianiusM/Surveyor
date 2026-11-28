/**
 * Owns shared Packing and Drivers self-membership decisions and loaded-page membership markers.
 * Controllers supply admitted Profile/item identities and, for assignment, the feature's existing locked
 * snapshot. Desired-state writes keep existing membership idempotent before checking capacity and use
 * the feature DBAL for insertion/removal. Direct and versioned diagnostics/count needs remain distinct;
 * this owner creates no transaction, actor admission or replacement capacity/accounting model.
 */

import type {ListType, ListMembershipTransport, ListMembershipSnapshot, ListMembershipReference} from '../../../types/server/ListTypes';

import {unassignPackingItem} from '../database/services/lists/PackingService';
import {unassignDriversItem} from '../database/services/lists/DriverService';
import {insertListAssignment} from '../database/services/lists/ListService';
import {ApiProblem} from '../api/errors';
import {APIError} from '../lib/errors';
import {sameUuid, uuidKey} from '../../../common/lib/uuid';

/**
 * Admit the existing raw numeric assignment handle before any lookup, lock or membership command.
 * Preserve the decimal grammar, safe-integer bound and validation Problem shared by old versioned
 * and prepared normalized callers. This parser grants no root scope or membership authority and
 * performs no numeric rewriting of the supplied handle.
 */
export function requireListAssignmentHandle(assignmentId: string): void {
    if (!/^[1-9][0-9]*(?![\s\S])/.test(assignmentId) || !Number.isSafeInteger(Number(assignmentId))) throw new ApiProblem('VALIDATION_FAILED');
}

/**
 * Select this Profile's item identities from an already loaded list-assignment collection.
 * Compare Profile references by UUID value and return UUID-keyed item IDs in a fresh Set, folding
 * duplicate rows without mutating their physical keys. Callers reuse it for selfAssigned presentation;
 * the supplied rows must already belong to the admitted list, and this projection grants no write authority.
 */
export function listSelfAssignedItemIds(
    assignments: readonly ListMembershipReference[], profileId: string): ReadonlySet<string> {
    return new Set(assignments.filter(assignment => sameUuid(assignment.profileId, profileId))
        .map(assignment => uuidKey(assignment.itemId)));
}

/**
 * Apply the actor's desired assigned state to one Packing or Drivers item through its DBAL.
 * Unassignment reuses the feature removal path and optional held item/manager; return snapshot.count
 * minus removed rows when supplied, otherwise the direct path's zero. Assignment requires the caller's
 * locked snapshot: an existing membership succeeds first, then numeric capacity is enforced before
 * insertion. Return the resulting count, preserving direct 409 versus versioned feature Problem diagnostics;
 * the caller owns authentication, item admission, locks and commit, and no missing snapshot is fabricated.
 */
export async function applyListMembership<Type extends ListType>(type: Type,
    itemId: string, profileId: string, assigned: boolean, snapshot?: ListMembershipSnapshot<Type>,
    transport: ListMembershipTransport = 'direct'): Promise<number> {
    if (!assigned) {

        // Remove every historical duplicate through its original feature DBAL.
        // Only versioned callers need the remaining count from the locked snapshot.
        const removeMembership = type === 'packing' ? unassignPackingItem : unassignDriversItem;
        const removed = await removeMembership(itemId, profileId, snapshot?.manager, snapshot?.item);
        return (snapshot?.count ?? removed) - removed;
    }

    // Controllers have already admitted the item under their original lock.
    // An existing successful membership stays valid even when the item is full.
    const {manager, item, existing, count} = snapshot!;
    if (existing) return count;
    if (typeof item.maxAssignees === 'number' && count >= item.maxAssignees) {
        if (transport === 'versioned') {
            throw new ApiProblem(type === 'packing' ? 'PACKING_ITEM_FULL' : 'DRIVERS_ITEM_FULL', {itemId});
        }
        const message = type === 'packing' ? 'This packing item is already fully assigned' : 'This driver offer is already full';
        throw new APIError(message, {itemId}, 409);
    }

    // Insertion shares the same manager and preserves the original FK lookup,
    // missing-row diagnostics and commit boundary selected by the lock owner.
    await insertListAssignment(type, itemId, profileId, manager);
    return count + 1;
}
