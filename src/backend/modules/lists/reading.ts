/** Prepare ordinary Packing and Drivers content after normalized Read, with source-owned participant privacy.
 * These staged readers serve the future coherent cutover; active legacy page callers retain their current owner. */

import type {ListType, ListContentPresentation, ListViewFor} from '../../../types/ListTypes';
import type {EntityManager} from 'typeorm';

import type {
    PermissionListContent, PermissionListItemContent, PermissionLocalParticipant, PermissionParticipantSource,
    PermissionReadContext, SessionLike,
} from '../../../types/PermissionTypes';

import type {Profile} from '../database/entities/user/Profile';
import {APIError} from '../lib/apiError';
import {countListItems, groupByUuid, isUuidIdentity, projectEntityHeader, sameUuid, uuidKey} from '../lib/util';
import * as packing from '../database/services/PackingService';
import * as drivers from '../database/services/DriverService';
import {permissionReadAllows, withPermissionResourceRead} from '../permissions/reading';
import {projectPermissionDescription, projectPermissionParticipants} from '../permissions/information';
import {presentListView} from './presentation';

/** Copy only a source-verified local relationship's minimal identity; contacts and ORM data stay internal. */
function participant(profile: Profile | null | undefined,
    role: PermissionLocalParticipant['role'], storedProfileId: string): PermissionParticipantSource<PermissionLocalParticipant> {
    if (!profile || typeof profile.name !== 'string' || !isUuidIdentity(storedProfileId)
        || !sameUuid(profile.id, storedProfileId)) throw new APIError('Participant source unavailable', {}, 503);
    return {profileId: profile.id, value: {profileId: profile.id, name: profile.name, role}};
}

/** Read actual Packing contents on the already admitted snapshot, preserving Everyone-row presentation. */
async function packingContent(manager: EntityManager, context: PermissionReadContext): Promise<ListContentPresentation> {

    // Load the already admitted physical root and complete saved items/assignments on the same held snapshot.
    const root = await packing.getPackingSnapshotRoot(manager, context.resource.resourceId);
    if (!root) throw new APIError('Resource not found', {}, 404);
    const source = await packing.getPackingSnapshotRows(manager, root.id);
    const assignments = groupByUuid(source.assignments, row => row.itemId);
    const mayReadAll = permissionReadAllows(context, {capability: 'participants.read', responsibility: 'use'});
    const items: PermissionListItemContent[] = [];

    // Keep complete occupancy while projecting only permitted identities inside each actual item roster.
    for (const item of source.items) {
        const assigned = assignments.get(uuidKey(item.id)) ?? [];
        const rows = assigned.map(assignment => participant(assignment.profile, 'assignee', assignment.profileId));
        items.push({id: item.id, title: item.title, description: item.description ?? null, position: item.pos,
            maxAssignees: item.maxAssignees ?? null, assignedCount: assigned.length,
            selfAssigned: assigned.some(row => sameUuid(row.profileId, context.recipient.profileId)), requiredByAll: Boolean(item.requiredByAll),
            ...(!item.requiredByAll ? {participants: projectPermissionParticipants(rows, context.recipient.profileId, mayReadAll)} : {})});
    }

    // Canonical arithmetic uses every actual assignment, independently of its human projection.
    // Packing Everyone rows retain their approved exclusion from list-wide counters.
    const totals = countListItems(items.filter(item => !item.requiredByAll), assignments);
    return {appearance: {...projectEntityHeader('packing', root), archived: Boolean(root.archivedAt)},
        content: {resource: {...context.resource, resourceType: 'packing'}, title: root.title,
        ...projectPermissionDescription(context, root.description), items,
        counters: {open: totals.open, empty: totals.empty, ...(mayReadAll ? {participants: totals.participants} : {})}}};
}

/** Read real offers/passengers; driver and passenger counterpart exceptions use actual saved relationships. */
async function driversContent(manager: EntityManager, context: PermissionReadContext): Promise<ListContentPresentation> {

    // Load complete saved offers/passengers from the already admitted root before deriving any counterpart exception.
    const root = await drivers.getDriversSnapshotRoot(manager, context.resource.resourceId);
    if (!root) throw new APIError('Resource not found', {}, 404);
    const source = await drivers.getDriversSnapshotRows(manager, root.id);
    const assignments = groupByUuid(source.assignments, row => row.itemId);
    const mayReadAll = permissionReadAllows(context, {capability: 'participants.read', responsibility: 'use'});
    const items: PermissionListItemContent[] = [];

    // Project one actual offer at a time so a driver or passenger relationship cannot reveal another offer's people.
    for (const item of source.items) {
        const assigned = assignments.get(uuidKey(item.id)) ?? [];
        const driver = participant(item.profile, 'driver', item.profileId);
        const passengers = assigned.map(assignment => participant(assignment.profile, 'passenger', assignment.profileId));
        const ownOffer = sameUuid(item.profileId, context.recipient.profileId);
        const ownPassenger = assigned.some(row => sameUuid(row.profileId, context.recipient.profileId));

        // A driver sees their actual passengers. A passenger sees their actual driver, never peers merely
        // through coassignment. Root ownership is already resolved by the shared permission source.
        const additional = ownOffer ? passengers.map(row => row.profileId) : ownPassenger ? [driver.profileId] : [];
        items.push({id: item.id, title: item.title, description: item.description ?? null, position: item.pos,
            maxAssignees: item.maxAssignees ?? null, assignedCount: assigned.length, selfAssigned: ownPassenger,
            participants: projectPermissionParticipants([driver, ...passengers], context.recipient.profileId, mayReadAll, additional)});
    }

    // Capacity/open-item arithmetic still consumes all saved assignments; only the whole-roster identity total is protected.
    const totals = countListItems(items, assignments);
    return {appearance: {...projectEntityHeader('drivers', root), archived: Boolean(root.archivedAt)},
        content: {resource: {...context.resource, resourceType: 'drivers'}, title: root.title,
        ...projectPermissionDescription(context, root.description), items,
        counters: {open: totals.open, empty: totals.empty, ...(mayReadAll ? {participants: totals.participants} : {})}}};
}

/** Dormant normalized source adapter: ordinary Read precedes actual contents and information projection.
 * Live legacy routes retain their existing owners until the separately authorized coherent cutover. */
export function readPermissionListContent(type: ListType, id: string,
    session: SessionLike): Promise<PermissionListContent> {

    // This finite source adapter must never reinterpret another permitted root as a Drivers list.
    if (type !== 'packing' && type !== 'drivers') throw new TypeError('Unsupported list content source');
    return withPermissionResourceRead({resource: {resourceType: type, resourceId: id}, session},
        async (manager, context) => (await (type === 'packing' ? packingContent : driversContent)(manager, context)).content);
}

/** Prepare the actual generated list wire view without activating routes or manufacturing an action context. */
export function readPermissionListView<Type extends ListType>(type: Type, id: string,
    session: SessionLike): Promise<ListViewFor<Type>> {
    if (type !== 'packing' && type !== 'drivers') throw new TypeError('Unsupported list content source');
    return withPermissionResourceRead({resource: {resourceType: type, resourceId: id}, session}, async (manager, context) => {

        // Same-root appearance and protected content come from one source snapshot; private parent state stays absent.
        const source = await (type === 'packing' ? packingContent : driversContent)(manager, context);
        return presentListView<Type>(source.content, source.appearance);
    });
}
