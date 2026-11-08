import type {EntityManager} from 'typeorm';
import type {ListPersistenceType} from '../../../types/ListPersistenceTypes';
import type {PermissionListContent, PermissionListItemContent, PermissionLocalParticipant,
    PermissionParticipantSource} from '../../../types/PermissionInformationTypes';
import type {PermissionReadContext} from '../../../types/PermissionReadTypes';
import type {SessionLike} from '../../../types/PermissionTypes';
import type {Profile} from '../database/entities/user/Profile';
import {APIError} from '../lib/errors';
import {countListItems, groupByUuid, isUuidIdentity, sameUuid, uuidKey} from '../lib/util';
import * as packing from '../database/services/PackingService';
import * as drivers from '../database/services/DriverService';
import {permissionReadAllows, withPermissionResourceRead} from '../permissions/reading';
import {projectPermissionDescription, projectPermissionParticipants} from '../permissions/information';

/** Copy only a source-verified local relationship's minimal identity; contacts and ORM data stay internal. */
function participant(profile: Profile | null | undefined,
    role: PermissionLocalParticipant['role'], storedProfileId: string): PermissionParticipantSource<PermissionLocalParticipant> {
    if (!profile || typeof profile.name !== 'string' || !isUuidIdentity(storedProfileId)
        || !sameUuid(profile.id, storedProfileId)) throw new APIError('Participant source unavailable', {}, 503);
    return {profileId: profile.id, value: {profileId: profile.id, name: profile.name, role}};
}

/** Read actual Packing contents on the already admitted snapshot, preserving Everyone-row presentation. */
async function packingContent(manager: EntityManager, context: PermissionReadContext): Promise<PermissionListContent> {
    const root = await packing.getPackingSnapshotRoot(manager, context.resource.resourceId);
    if (!root) throw new APIError('Resource not found', {}, 404);
    const source = await packing.getPackingSnapshotRows(manager, root.id);
    const assignments = groupByUuid(source.assignments, row => row.itemId);
    const mayReadAll = permissionReadAllows(context, {capability: 'participants.read', responsibility: 'use'});
    const items: PermissionListItemContent[] = [];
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
    return {resource: {...context.resource, resourceType: 'packing'}, title: root.title,
        ...projectPermissionDescription(context, root.description), items,
        counters: {open: totals.open, empty: totals.empty, ...(mayReadAll ? {participants: totals.participants} : {})}};
}

/** Read real offers/passengers; driver and passenger counterpart exceptions use actual saved relationships. */
async function driversContent(manager: EntityManager, context: PermissionReadContext): Promise<PermissionListContent> {
    const root = await drivers.getDriversSnapshotRoot(manager, context.resource.resourceId);
    if (!root) throw new APIError('Resource not found', {}, 404);
    const source = await drivers.getDriversSnapshotRows(manager, root.id);
    const assignments = groupByUuid(source.assignments, row => row.itemId);
    const mayReadAll = permissionReadAllows(context, {capability: 'participants.read', responsibility: 'use'});
    const items: PermissionListItemContent[] = [];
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
    const totals = countListItems(items, assignments);
    return {resource: {...context.resource, resourceType: 'drivers'}, title: root.title,
        ...projectPermissionDescription(context, root.description), items,
        counters: {open: totals.open, empty: totals.empty, ...(mayReadAll ? {participants: totals.participants} : {})}};
}

/** Dormant P5 source adapter: normalized ordinary Read precedes actual contents and information projection.
 * Live legacy routes retain their existing owners until the separately authorized coherent cutover. */
export function readPermissionListContent(type: ListPersistenceType, id: string,
    session: SessionLike): Promise<PermissionListContent> {
    // This finite source adapter must never reinterpret another permitted root as a Drivers list.
    if (type !== 'packing' && type !== 'drivers') throw new TypeError('Unsupported list content source');
    return withPermissionResourceRead({resource: {resourceType: type, resourceId: id}, session},
        type === 'packing' ? packingContent : driversContent);
}
