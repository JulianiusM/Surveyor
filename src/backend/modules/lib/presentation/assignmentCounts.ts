/**
 * Calculates participant and occupancy totals for selected Packing, Drivers and Activity rows.
 * Features choose the eligible items and assignment rows. The shared capacity and UUID owners
 * keep aggregation consistent without loading rows or applying admission rules.
 */

import {listCapacityState} from '../../../../common/lib/listCapacity';
import {uuidKey} from '../../../../common/lib/uuid';
import type {ListCounterItem, ListCounterAssignee} from '../../../../types/shared/UtilityTypes';

/**
 * Count caller-selected list items and their supplied assignment buckets without deciding visibility.
 * Use UUID-keyed item buckets, distinguish Profile identities from legacy name fallback identities, and
 * count empty/open items through the common capacity rule. Missing names retain their existing Set
 * fallback behavior, and null capacity is not open. Features must first select applicable rows/assignees;
 * this aggregate supplies neither participation admission nor a database registration count.
 */
export function countListItems(items: readonly ListCounterItem[],
    assignees: ReadonlyMap<string, readonly ListCounterAssignee[]>) {
    const participants = new Set<string | undefined>();
    let open = 0;
    let empty = 0;

    // Features exclude Everyone rows or driver-only identities before this call.
    for (const item of items) {
        for (const assignment of assignees.get(uuidKey(item.id)) ?? []) {
            participants.add(assignment.profileId ? `p_${uuidKey(assignment.profileId)}` : assignment.name);
        }
        if (item.assignedCount === 0) empty++;
        if (listCapacityState(item.assignedCount, item.maxAssignees).open) open++;
    }
    return {participants: participants.size, open, empty};
}
