import type {ListPersistenceType} from '../../../types/ListPersistenceTypes';
import type {ListMembershipSnapshot} from '../../../types/ListMembershipTypes';
import type {EntityManager} from 'typeorm';
import {isSameProfileReference} from '../database/services/UserService';
import {unassignPackingItem} from '../database/services/PackingService';
import {unassignDriversItem} from '../database/services/DriverService';
import {insertListAssignment} from '../database/services/ListService';
import {ApiProblem} from '../api/problem';
import {APIError} from '../lib/errors';
import {uuidKey} from '../lib/util';

/** Mark only the current actor's qualified signups in an already-loaded page.
 * Ambiguous case fallback contributes no marker; exact actor rows remain true. */
export async function listSelfAssignedItemIds(manager: EntityManager,
    assignments: readonly {itemId: string; profileId: string}[], profileId: string): Promise<ReadonlySet<string>> {
    const matches = new Map<string, boolean>();
    const itemIds = new Set<string>();
    // A raw Profile is checked once for this page snapshot. Other assignees keep
    // their existing display without acquiring a namespace or owner gate.
    for (const assignment of assignments) {
        let matched = matches.get(assignment.profileId);
        if (matched === undefined) {
            matched = await isSameProfileReference(manager, assignment.profileId, profileId, 'unmatched');
            matches.set(assignment.profileId, matched);
        }
        if (matched) itemIds.add(uuidKey(assignment.itemId));
    }
    return itemIds;
}

/**
 * Apply desired Packing/Drivers membership using the caller's existing lock and
 * admission. Direct unassignment retains its unlocked deletion; assignments use
 * a locked snapshot, preserve idempotency before capacity and keep nullable
 * historical capacity unrestricted. DBAL still owns every query and transaction.
 */
export async function applyListMembership<Type extends ListPersistenceType>(type: Type,
    itemId: string, profileId: string, assigned: boolean, snapshot?: ListMembershipSnapshot<Type>,
    transport: 'direct' | 'versioned' = 'direct'): Promise<number> {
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
