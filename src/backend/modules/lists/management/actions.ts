/**
 * Prepares finite Packing/Drivers command controls for normalized list views on their admitted snapshot.
 * Existing catalogue operation prerequisites and the complete current read context supply permission
 * evidence; actual saved item attribution supplies the independent own-item and own-offer alternatives.
 * The shared list presenter consumes these controls, permitted edit comparisons and visible assignment
 * handles. This owner performs no write, transaction, legacy fallback or live-route activation, and a
 * displayed control never replaces fresh admission by the eventual command owner.
 */

import type {
    ListItemRows, ListItemViewActions, ListPermissionPresentation, ListReadItem, ListType, ListViewActions,
} from '../../../../types/server/ListTypes';
import type {
    PermissionLocalParticipant, PermissionReadContext, SessionLike,
} from '../../../../types/server/PermissionTypes';

import {isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {comparisonActor, comparisonToken, entityTag} from '../../api/transport';
import {APIError} from '../../lib/errors';
import {isPermissionManagementResponsibility} from '../../permissions/catalogue/values';
import {permissionOperationAllowed, permissionOperationBlockedReason, permissionOperationGranted, permissionReadAllows} from '../../permissions/reading/reading';

/**
 * Select the permitted edit values for one actual saved list item from its independently allowed fields.
 * Description/title/capacity use the finite ordinary-or-own alternative; Packing's Everyone flag has
 * only its ordinary authority. Return only admitted fields for comparison hashing, preserving null
 * values without including a denied baseline or changing the source record.
 */
export function permissionListItemEditValues(type: ListType, item: ListItemRows[ListType],
    capabilities: ListItemViewActions<ListType>['capabilities']): Record<string, unknown> {
    const values: Record<string, unknown> = {};
    if (capabilities.editTitle) values.title = item.title;
    if (capabilities.editDescription) values.description = item.description ?? null;
    if (capabilities.editCapacity) values.maxAssignees = item.maxAssignees ?? null;
    if (type === 'packing' && 'editRequired' in capabilities && capabilities.editRequired) {
        values.requiredByAll = Boolean('requiredByAll' in item && item.requiredByAll);
    }
    return values;
}

/**
 * Project finite item authoring/removal controls from current effective Uses and actual saved attribution.
 * Ordinary fields and own-item authoring are independent alternatives. Collection ordering, Packing's
 * Everyone flag and individual assignment coordination retain their separate capabilities. Refuse a
 * mismatched or malformed item source instead of borrowing root ownership or treating it as ownerless.
 * The prepared view and locked patch command consume this same mapping; neither can grant future writes.
 */
export function permissionListItemCapabilities<Type extends ListType>(type: Type, context: PermissionReadContext,
    item: ListItemRows[Type]): ListItemViewActions<Type>['capabilities'] {
    if (context.resource.resourceType !== type || !isUuidIdentity(item.id) || !sameUuid(item.entityId, context.resource.resourceId)
        || item.profileId != null && !isUuidIdentity(item.profileId)) throw new APIError('List action source unavailable', {}, 503);
    const owned = Boolean(context.recipient.profileId && sameUuid(item.profileId, context.recipient.profileId));
    const ownItem = permissionOperationAllowed(context, 'items.own.manage', owned);

    // A Deny on one independent route does not cancel an Allow on the other; the flag and coordination never use ownItem.
    const editTitle = permissionOperationAllowed(context, 'items.title.edit') || ownItem;
    const editCapacity = permissionOperationAllowed(context, type === 'packing' ? 'packing.items.capacity' : 'drivers.items.capacity') || ownItem;
    return {showCapacityEdit: editCapacity, editTitle,
        editDescription: permissionOperationAllowed(context, 'items.description.edit') || ownItem,
        editCapacity, removeItem: permissionOperationAllowed(context, 'items.remove') || ownItem,
        removeAssignments: permissionOperationAllowed(context, 'assignments.others.manage')
            || type === 'drivers' && permissionOperationAllowed(context, 'drivers.assignments.ownOffers.manage', owned),
        ...(type === 'packing' ? {showTitleEdit: editTitle,
            editRequired: permissionOperationAllowed(context, 'packing.requiredByAll.edit')} : {})};
}

/** Report list authoring and self-contribution prerequisites only when both underlying grants and Reads qualify. */
function permissionListRootBlockedActions(context: PermissionReadContext): ListViewActions<ListType>['blockedActions'] {
    const selfAssign = permissionOperationGranted(context, 'self.contribute') ? permissionOperationBlockedReason(context, 'self.contribute') : undefined;
    const addItem = permissionOperationGranted(context, 'items.add') ? permissionOperationBlockedReason(context, 'items.add') : undefined;
    return selfAssign || addItem ? {...(selfAssign ? {selfAssign} : {}), ...(addItem ? {addItem} : {})} : undefined;
}

/** Prepare controls shared by nonowned list items once, without exposing owner identities or assignment handles. */
function permissionListNonownedItemBlockers(type: ListType, context: PermissionReadContext): ListItemViewActions<ListType>['blockedActions'] {
    const itemReason = permissionOperationGranted(context, 'items.own.manage')
        ? permissionOperationBlockedReason(context, 'items.own.manage') : undefined;
    const assignmentsReason = type === 'drivers' && !permissionOperationAllowed(context, 'assignments.others.manage')
        && permissionOperationGranted(context, 'drivers.assignments.ownOffers.manage')
        ? permissionOperationBlockedReason(context, 'drivers.assignments.ownOffers.manage') : undefined;
    if (!itemReason && !assignmentsReason) return undefined;
    const editCapacity = type === 'packing' ? 'packing.items.capacity' : 'drivers.items.capacity';
    const blocked = {...(itemReason && !permissionOperationAllowed(context, 'items.remove') ? {removeItem: itemReason} : {}),
        ...(itemReason && type === 'packing' && !permissionOperationAllowed(context, 'items.title.edit') ? {editTitle: itemReason} : {}),
        ...(itemReason && !permissionOperationAllowed(context, 'items.description.edit') ? {editDescription: itemReason} : {}),
        ...(itemReason && !permissionOperationAllowed(context, editCapacity) ? {editCapacity: itemReason} : {}),
        ...(assignmentsReason ? {removeAssignments: assignmentsReason} : {})};
    return Object.keys(blocked).length ? blocked : undefined;
}

/**
 * Bind a complete saved list order to the existing feature domain, actual root and admitted actor.
 * Ordinary action views, legacy baselines and normalized order commands share this exact ID/position
 * comparison. Field edits do not change it; addition, removal or ordering does. The supplied rows must
 * come from the caller's admitted snapshot or held transaction, and this hash grants no order authority.
 */
export function listOrderComparison(type: ListType, rootId: string, items: readonly ListReadItem[], session: SessionLike): string {
    return entityTag(`${type}-order`, {id: rootId,
        items: items.map(item => [item.id, item.pos]), actor: comparisonActor(session)});
}

/**
 * Build complete action context for one already admitted Packing or Drivers content/source bundle.
 * Require matching resource/root/item/assignment scope before projecting controls. Each item uses
 * real saved ownership, while ordering and individual coordination remain independent. Match removal
 * handles only to permitted visible assignees, preserving duplicate-row order and omitting every hidden
 * identity. Reuse existing comparison domains and captured recipient scalars; no database read is added.
 */
export function preparePermissionListActions<Type extends ListType>(type: Type, context: PermissionReadContext,
    presentation: ListPermissionPresentation<Type>): ListViewActions<Type> {
    const {root, source, content} = presentation;
    if (context.resource.resourceType !== type || content.resource.resourceType !== type || !sameUuid(context.resource.resourceId, root.id)
        || !sameUuid(content.resource.resourceId, root.id)
        || source.items.some(item => !isUuidIdentity(item.id) || !sameUuid(item.entityId, root.id)
            || item.profileId != null && !isUuidIdentity(item.profileId))) {
        throw new APIError('List action source unavailable', {}, 503);
    }
    const session: SessionLike = context.recipient.profileId ? {profile: {id: context.recipient.profileId}} : {};
    const items = new Map<string, ListItemViewActions<Type>>();
    const sourceItems = new Map(source.items.map(item => [uuidKey(item.id), item]));
    const nonownedBlockers = permissionListNonownedItemBlockers(type, context);

    // Ambiguous item identities or unmatched assignment sources are incomplete evidence, not ownerless rows.
    if (sourceItems.size !== source.items.length || content.items.length !== source.items.length
        || source.assignments.some(assignment => !sameUuid(assignment.entityId, root.id)
            || !isUuidIdentity(assignment.itemId) || !sourceItems.has(uuidKey(assignment.itemId))
            || !isUuidIdentity(assignment.profileId) || !Number.isSafeInteger(assignment.id) || assignment.id < 1)) {
        throw new APIError('List action source unavailable', {}, 503);
    }

    // Every permitted content row must reconnect to its exact source item before ownership or hashes are used.
    for (const row of content.items) {
        const item = sourceItems.get(uuidKey(row.id));
        if (!item) throw new APIError('List action source unavailable', {}, 503);
        const capabilities = permissionListItemCapabilities(type, context, item);
        const blockedActions = sameUuid(item.profileId, context.recipient.profileId) ? undefined : nonownedBlockers;

        // Hidden people never acquire command handles through the complete internal assignment collection.
        // Consume matching rows in source order so historical duplicate memberships retain distinct handles.
        const assignments = source.assignments.filter(assignment => sameUuid(assignment.itemId, item.id));

        /**
         * Reconnect one permitted passenger/assignee to its next actual assignment row in source order.
         * A missing match is incomplete source evidence. Only current coordination qualification
         * returns its numeric handle; otherwise preserve the visible person with an explicit null.
         */
        function visibleAssignmentHandle(person: PermissionLocalParticipant): string | null {

            // Consume one actual matching membership, retaining separate handles for duplicate rows.
            const index = assignments.findIndex(assignment => sameUuid(assignment.profileId, person.profileId));
            if (index < 0) throw new APIError('List action source unavailable', {}, 503);
            const [assignment] = assignments.splice(index, 1);
            return capabilities.removeAssignments ? String(assignment!.id) : null;
        }
        const assignmentIds = (row.participants?.rows ?? []).filter(person => person.role !== 'driver').map(visibleAssignmentHandle);
        items.set(item.id, {capabilities, assignmentIds, ...(blockedActions ? {blockedActions} : {}),
            editToken: comparisonToken(`${type}-item`, `${root.id}:${item.id}`, session,
                permissionListItemEditValues(type, item, capabilities))});
    }

    // Settings entry summarizes available operations, without making inspection an ordinary action grant.
    const editTitle = permissionOperationAllowed(context, 'resource.title.edit');
    const editDescription = permissionOperationAllowed(context, 'resource.description.edit');
    const manageSettings = editTitle || editDescription
        || permissionOperationAllowed(context, 'resource.header.edit')
        || permissionOperationAllowed(context, 'resource.archive.manage')
        || permissionOperationAllowed(context, 'resource.duplicate')
        || context.recipient.profileId !== null && (context.allowedPairs.some(pair => isPermissionManagementResponsibility(pair.responsibility))
            || permissionReadAllows(context, {capability: 'connections.read', responsibility: 'use'}));
    return {capabilities: {editTitle, editDescription, selfAssign: permissionOperationAllowed(context, 'self.contribute'),
        addItem: permissionOperationAllowed(context, 'items.add'),
        reorder: permissionOperationAllowed(context, type === 'packing' ? 'packing.items.order' : 'drivers.items.order'), manageSettings},
    blockedActions: permissionListRootBlockedActions(context),
    orderToken: listOrderComparison(type, root.id, source.items, session), items};
}
