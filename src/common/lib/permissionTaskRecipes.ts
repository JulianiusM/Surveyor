/**
 * Supplies the finite task recipes shared by Access drafts and server-side draft transformations.
 * A recipe describes the complete Use selection. It neither grants authority nor sets defaults.
 */

import type {EntityType} from '../../types/shared/UtilityTypes';
import type {NormalizedPermissionPairContract} from '../../types/shared/ApiSchemas';
import {permissionPairKey} from './permissionIdentifiers';

export const permissionTaskIds = ['basic-reading', 'self-contribution', 'own-item-authoring', 'assignment-coordination'] as const;

/** Divide the selected pairs into editable and excluded scope before a local draft is changed. */
export function partitionPermissionDraftPairs<Pair extends NormalizedPermissionPairContract>(
    selection: readonly Pair[], editable: readonly NormalizedPermissionPairContract[],
) {
    const allowed = new Set(editable.map(pair => permissionPairKey(pair.capability, pair.responsibility)));
    const included: Pair[] = [];
    const excluded: Pair[] = [];

    // Keep the original order for each preview list and eventual sparse patch.
    for (const pair of selection) {
        const destination = allowed.has(permissionPairKey(pair.capability, pair.responsibility)) ? included : excluded;
        destination.push(pair);
    }
    return {included, excluded};
}

/** List only the manual recipes supported by this resource's existing domain operations. */
export function permissionTasksFor(resource: EntityType) {
    if (resource === 'event') return permissionTaskIds.filter(task => task !== 'own-item-authoring');
    if (resource === 'activity' || resource === 'packing' || resource === 'drivers') return permissionTaskIds;
    return [];
}

/** Return a complete recipe; an unsupported host or task cannot produce a partial selection. */
export function permissionTaskCapabilities(resource: EntityType, task: typeof permissionTaskIds[number]) {
    if (!permissionTasksFor(resource).some(supported => supported === task)) {
        throw new RangeError('The permission task is not supported for this resource.');
    }

    // Every recipe includes basic reading; Activity also uses its independent shared text permission.
    const reading = resource === 'activity'
        ? ['resource.read', 'description.read', 'activity.sharedText.read'] as const
        : ['resource.read', 'description.read'] as const;
    switch (task) {
        case 'basic-reading': return [...reading];
        case 'self-contribution':
            return [...reading, resource === 'activity' ? 'activity.assignments.own.manage' : 'self.contribute'] as const;
        case 'own-item-authoring': return [...reading, 'items.add', 'items.own.manage'] as const;
        case 'assignment-coordination': return [...reading, 'participants.read', 'assignments.others.manage'] as const;
    }
}
