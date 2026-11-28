/**
 * Prepares source-owned Packing and Drivers content for the canonical permission read path.
 * Shared resource admission supplies the same held manager and recipient context before these readers
 * load actual rows. Preserve complete capacity/count evidence while projecting only independently
 * permitted participant identities, including Packing Everyone and Drivers counterpart exceptions.
 * Generated list views reuse the shared presenter without manufacturing action context or exposing
 * private parent state. Ordinary page and API callers share these owners for content and action
 * projection. List writes are handled by the separate guarded commands.
 */

import type {ListType, ListPermissionPresentation, ListRoot, ListViewAppearance, ListViewFor, ListViewWithActions} from '../../../types/server/ListTypes';
import type {ApiSessionAdmissionEvidence} from '../../../types/server/ApiServerTypes';
import type {DriversItemEditBaselineContract, ListOrderBaselineContract, PackingItemEditBaselineContract} from '../../../types/shared/ApiSchemas';
import type {EntityManager} from 'typeorm';

import type {PermissionListContent, PermissionListItemContent, PermissionLocalParticipant, PermissionParticipantSource,
    PermissionReadContext, PermissionResourceReadSession, SessionLike} from '../../../types/server/PermissionTypes';

import type {Profile} from '../database/entities/user/Profile';
import {APIError} from '../lib/errors';
import {ApiProblem} from '../api/errors';
import {comparisonToken} from '../api/transport';
import {countListItems} from '../lib/presentation/assignmentCounts';
import {groupByUuid, isUuidIdentity, sameUuid, uuidKey} from '../../../common/lib/uuid';
import {projectEntityHeader} from '../lib/presentation/entityCards';
import * as packing from '../database/services/lists/PackingService';
import {getListSnapshotRoot} from '../database/services/lists/ListService';
import * as drivers from '../database/services/lists/DriverService';
import {readPermissionChildReadableEvent} from '../event/reading/discovery';
import {permissionOperationAllowed, permissionReadAllows, preparedAccessSettingsHint, readPermissionSourceContext,
    withPermissionOperationActorRead, withPermissionResourceRead} from '../permissions/reading/reading';
import {projectPermissionDescription, projectPermissionParticipants} from '../permissions/delivery/information';
import {presentListView} from './presentation';
import {listOrderComparison, permissionListItemCapabilities, permissionListItemEditValues, preparePermissionListActions} from './management/actions';

/**
 * Project the supplied loaded Profile into one source-verified local list relationship.
 * Require an actual string name, a valid stored Profile UUID and identity equality between the relation
 * and its stored FK; missing or inconsistent evidence raises the existing 503 rather than becoming an
 * anonymous row. Return only Profile ID, name and the caller-selected assignee/driver/passenger role.
 * Contact fields, ORM relations and permission decisions remain outside this minimal participant value.
 */
function participant(profile: Profile | null | undefined,
    role: PermissionLocalParticipant['role'], storedProfileId: string): PermissionParticipantSource<PermissionLocalParticipant> {

    // Incomplete or mismatched relationship evidence is unavailable, never a nameless public participant.
    if (!profile || typeof profile.name !== 'string' || !isUuidIdentity(storedProfileId)
        || !sameUuid(profile.id, storedProfileId)) throw new APIError('Participant source unavailable', {}, 503);
    return {profileId: profile.id, value: {profileId: profile.id, name: profile.name, role}};
}

/** Select only actual Driver/passenger counterparts, shared with contribution review; coassignment grants no peers. */
export function permissionDriversCounterparts(viewerProfileId: string | null, driverProfileId: string | null | undefined,
    passengerProfileIds: readonly string[]): readonly string[] {
    return sameUuid(driverProfileId, viewerProfileId) ? passengerProfileIds
        : passengerProfileIds.some(id => sameUuid(id, viewerProfileId)) && driverProfileId ? [driverProfileId] : [];
}

/**
 * Read one already admitted Packing root and its complete item/assignment rows on manager's held snapshot.
 * Missing root yields 404. Group actual memberships by UUID, preserve full occupancy/self-membership and
 * apply independent participants.read disclosure per item. Everyone rows deliberately omit participant
 * context and stay outside list-wide arithmetic. Return appearance plus source-projected content using
 * the shared counter/header/description owners; hidden identities never reduce actual capacity counts.
 */
export async function preparePermissionPackingContent(manager: EntityManager, context: PermissionReadContext): Promise<ListPermissionPresentation<'packing'>> {

    // Load the already admitted physical root and complete saved items/assignments on the same held snapshot.
    const root = await getListSnapshotRoot('packing', context.resource.resourceId, manager);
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
    return {root, source, appearance: {...projectEntityHeader('packing', root), archived: Boolean(root.archivedAt)},
        content: {resource: {...context.resource, resourceType: 'packing'}, title: root.title,
        ...projectPermissionDescription(context, root.description), items,
        counters: {open: totals.open, empty: totals.empty, ...(mayReadAll ? {participants: totals.participants} : {})}}};
}

/**
 * Read one already admitted Drivers root, offers and passenger memberships on the supplied held manager.
 * Missing root yields 404. Verify each actual driver/passenger source before choosing local counterpart
 * exceptions: an offer's driver can see its passengers, a passenger can see its driver, and peers gain
 * no visibility merely through coassignment. Preserve complete occupancy and self-membership, protect
 * the full-roster participant total independently and return shared appearance/description projection.
 * This reader changes no ride, relationship or permission and reads no private parent content.
 */
export async function preparePermissionDriversContent(manager: EntityManager, context: PermissionReadContext): Promise<ListPermissionPresentation<'drivers'>> {

    // Load complete saved offers/passengers from the already admitted root before deriving any counterpart exception.
    const root = await getListSnapshotRoot('drivers', context.resource.resourceId, manager);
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
        const ownPassenger = assigned.some(row => sameUuid(row.profileId, context.recipient.profileId));

        // A driver sees their actual passengers. A passenger sees their actual driver, never peers merely
        // through coassignment. Root ownership is already resolved by the shared permission source.
        const additional = permissionDriversCounterparts(context.recipient.profileId, driver.profileId, passengers.map(row => row.profileId));
        items.push({id: item.id, title: item.title, description: item.description ?? null, position: item.pos,
            maxAssignees: item.maxAssignees ?? null, assignedCount: assigned.length, selfAssigned: ownPassenger,
            participants: projectPermissionParticipants([driver, ...passengers], context.recipient.profileId, mayReadAll, additional)});
    }

    // Capacity/open-item arithmetic still consumes all saved assignments; only the whole-roster identity total is protected.
    const totals = countListItems(items, assignments);
    return {root, source, appearance: {...projectEntityHeader('drivers', root), archived: Boolean(root.archivedAt)},
        content: {resource: {...context.resource, resourceType: 'drivers'}, title: root.title,
        ...projectPermissionDescription(context, root.description), items,
        counters: {open: totals.open, empty: totals.empty, ...(mayReadAll ? {participants: totals.participants} : {})}}};
}

/**
 * Prepare protected ordinary content for the supplied Packing or Drivers identity and recipient session.
 * Reject another runtime type before entering the shared normalized Read/snapshot owner, then read that
 * actual feature's rows and return content without appearance. Participant visibility is qualified
 * separately on the same source snapshot.
 */
export function readPermissionListContent(type: ListType, id: string,
    session: SessionLike): Promise<PermissionListContent> {

    // This finite source adapter must never reinterpret another permitted root as a Drivers list.
    if (type !== 'packing' && type !== 'drivers') throw new TypeError('Unsupported list content source');
    return withPermissionResourceRead({resource: {resourceType: type, resourceId: id}, session},

        /**
         * Read the captured feature's actual content on the shared owner's admitted manager and recipient context.
         * Return only its protected content while retaining full occupancy and relationship-qualified identity projection.
         * This callback acquires no second snapshot and performs no membership or permission write.
         */
        async (manager, context) => (await (type === 'packing' ? preparePermissionPackingContent : preparePermissionDriversContent)(manager, context)).content);
}

/**
 * Prepare the generated Packing or Drivers view for the supplied root and session on one normalized snapshot.
 * Reject an unsupported runtime discriminator, obtain admitted source content and same-root appearance,
 * then reuse presentListView for the exact generic wire result. Private parent fields and action context
 * remain absent. This dormant adapter activates no route, copies no legacy authority and changes no row.
 */
export function readPermissionListView<Type extends ListType>(type: Type, id: string,
    session: PermissionResourceReadSession): Promise<ListViewFor<Type>> {

    // Keep the finite source selection explicit before acquiring normalized read context.
    if (type !== 'packing' && type !== 'drivers') throw new TypeError('Unsupported list content source');
    return withPermissionResourceRead({resource: {resourceType: type, resourceId: id}, session},

        /**
         * Read captured feature content and appearance on one admitted manager, then adapt the generated wire view.
         * Reuse the existing presenter without loading a private parent or inventing action/comparison context.
         * Failures retain the shared read owner's existing unavailable/absence handling; no route is activated.
         */
        async (manager, context) => {

            // Same-root appearance and protected content come from one source snapshot; private parent state stays absent.
            const source = await (type === 'packing' ? preparePermissionPackingContent : preparePermissionDriversContent)(manager, context);
            return {...presentListView<Type>(source.content, source.appearance), ...preparedAccessSettingsHint(context)};
        });
}

/**
 * Prepare the generated list command surface using the same admitted content and saved source snapshot.
 * Supply current action controls, permitted comparisons and visible authorized removal handles to the existing presenter.
 * Include linked Event appearance only after the same viewer independently passes Event Read on this snapshot.
 */
export function readPermissionListActionView<Type extends ListType>(type: Type, id: string,
    session: PermissionResourceReadSession): Promise<ListViewWithActions<Type>>;

/**
 * Dispatch one finite list family to its concrete source and same-snapshot action presenter.
 * Preserve each generated feature result while sharing actor/ordinary-Read admission; no caller
 * supplies an action grant, raw source bundle or permission-mode selector to this staged entry.
 */
export function readPermissionListActionView(type: ListType, id: string,
    session: PermissionResourceReadSession): Promise<ListViewWithActions<ListType>> {
    if (type !== 'packing' && type !== 'drivers') throw new TypeError('Unsupported list content source');
    const resource = {resourceType: type, resourceId: id};

    /** Project both the ordinary content and action comparisons from this one admitted source. */
    async function present(manager: EntityManager, context: PermissionReadContext, comparison?: SessionLike) {
        if (type === 'packing') {
            const source = await preparePermissionPackingContent(manager, context);
            const appearance = await readListActionAppearance(manager, source.root, context, source.appearance);
            return {...presentListView<'packing'>(source.content, appearance,
                preparePermissionListActions('packing', context, source, comparison)), ...preparedAccessSettingsHint(context)};
        }

        // The two projections retain their concrete saved row types and a shared comparison owner.
        const source = await preparePermissionDriversContent(manager, context);
        const appearance = await readListActionAppearance(manager, source.root, context, source.appearance);
        return {...presentListView<'drivers'>(source.content, appearance,
            preparePermissionListActions('drivers', context, source, comparison)), ...preparedAccessSettingsHint(context)};
    }
    if ('sessionId' in session) {
        return withPermissionOperationActorRead(session, async (manager, recipient, comparison) => {

            // A Profile-less actor still uses Everyone. Use the original Session's comparison identity for its eventual commands.
            const context = await readPermissionSourceContext(manager, resource, recipient);
            return present(manager, context, comparison);
        });
    }
    return withPermissionResourceRead({resource, session}, present);
}

/** Apply the same child appearance rule in both action-bearing list hosts. */
async function readListActionAppearance(manager: EntityManager, root: ListRoot, context: PermissionReadContext,
    appearance: ListViewAppearance): Promise<ListViewAppearance> {
    const event = await readPermissionChildReadableEvent(manager, root, context);
    return {...appearance, currentEventId: event?.id ?? null,
        currentEventUrl: event ? `/event/${encodeURIComponent(event.id)}` : null, inheritedArchived: !!event?.archivedAt};
}

/** Read the exact item's editable values under the original Session and current list action authority. */
export function readPermissionListItemEditBaseline(type: ListType, id: string, itemId: string,
    admission: ApiSessionAdmissionEvidence): Promise<PackingItemEditBaselineContract | DriversItemEditBaselineContract> {
    return withPermissionOperationActorRead(admission, async (manager, recipient, session) => {
        const read = await readPermissionSourceContext(manager, {resourceType: type, resourceId: id}, recipient);

        // Resolve one physical row after ordinary admission and refuse a row from a different list.
        const key = uuidKey(itemId);
        const item = type === 'packing' ? await packing.getPackingItemById(key, manager) : await drivers.getDriversSnapshotItem(manager, key);
        if (!item || !sameUuid(item.id, key) || !sameUuid(item.entityId, read.resource.resourceId)) throw new ApiProblem('NOT_FOUND');

        // Use the same field authorizer and hash inputs that the held sparse writer checks.
        const values = permissionListItemEditValues(type, item, permissionListItemCapabilities(type, read, item));
        const editableFields = Object.keys(values) as PackingItemEditBaselineContract['editableFields'];
        if (!editableFields.length) throw new ApiProblem('FORBIDDEN');
        return {id: item.id, values, editableFields,
            editToken: comparisonToken(`${type}-item`, `${read.resource.resourceId}:${item.id}`, session, values)};
    });
}

/** Read only the complete ordered IDs and positions under the same authority used by the reorder command. */
export function readPermissionListOrderBaseline(type: ListType, id: string,
    admission: ApiSessionAdmissionEvidence): Promise<ListOrderBaselineContract> {
    return withPermissionOperationActorRead(admission, async (manager, recipient, session) => {
        const read = await readPermissionSourceContext(manager, {resourceType: type, resourceId: id}, recipient);
        if (!permissionOperationAllowed(read, type === 'packing' ? 'packing.items.order' : 'drivers.items.order')) {
            throw new ApiProblem('FORBIDDEN');
        }

        // Include the same current cohort as the writer without loading participants or editable row fields into the reply.
        const rootId = read.resource.resourceId;
        const items = await (type === 'packing' ? packing.getPackingSnapshotItems : drivers.getDriversSnapshotItems)(manager, rootId);
        return {items: items.map(item => ({id: item.id, position: item.pos})), orderToken: listOrderComparison(type, rootId, items, session)};
    });
}
