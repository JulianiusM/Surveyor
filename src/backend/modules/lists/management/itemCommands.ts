/**
 * Owns prepared normalized Packing/Drivers item authoring, whole removal and complete collection ordering.
 * Existing permission administration supplies captured actor/control and identity/Event/root coordination;
 * these feature commands narrow to actual items and current finite action alternatives under that manager.
 * Shared sparse writers and existing feature DBAL preserve raw numeric values, dependent assignments and
 * per-family ordering dispatch. Comparisons and optional reply preparation finish before commit. No
 * command activates a route, creates a second grant engine or borrows hidden participant Read.
 */

import type {EntityCreationResultContract, ListItemOrderInputContract, MutationResultContract} from '../../../../types/shared/ApiSchemas';
import type {ApiCommandPreparation} from '../../../../types/shared/ApiTypes';
import type {ListItemPatches, ListNewItems, ListType} from '../../../../types/server/ListTypes';
import type {PermissionWriteOptions, SessionLike} from '../../../../types/server/PermissionTypes';

import {isUuidIdentity, sameUuid, uuidKey, resolveCompleteUuidOrder} from '../../../../common/lib/uuid';
import {ApiProblem} from '../../api/errors';
import {requireApiProfileId} from '../../api/session';
import {contractValidator} from '../../api/contracts';
import {comparisonToken, requireComparisonToken, requireFieldComparison} from '../../api/transport';
import {getListResourceAssignment, getLockedListAssignment} from '../../database/services/lists/ListService';
import {normalizePermissionResource} from '../../database/services/permissions/PermissionStorageService';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import {requireListAssignmentHandle} from '../membership';
import {permissionOperationAllowed, permissionReadAllows} from '../../permissions/reading/reading';
import * as packing from '../../database/services/lists/PackingService';
import * as drivers from '../../database/services/lists/DriverService';
import {
    capturePermissionAdministrationSession, permissionAuthorityReadContext, withPermissionOperationAuthority,
} from '../../permissions/management/administration';
import {
    listOrderComparison, permissionListItemCapabilities, permissionListItemEditValues,
} from './actions';
import {applyListItemPatch, createListItem} from './items';

/**
 * Add a complete valid initial item with current ordinary Read/Add and the actual actor as creator.
 * Capture generated scalar input before awaiting identity/root locks. Add covers the supported initial
 * fields independently of later edit authority; initial true Packing Everyone separately requires its
 * ordinary flag Use. Reuse existing creation/position persistence and prepare the id reply before commit.
 */
export function createPermissionListItem<Type extends ListType>(type: Type, listId: string, input: ListNewItems[Type],
    session: SessionLike | ApiSessionAdmissionEvidence, prepare?: ApiCommandPreparation<EntityCreationResultContract>): Promise<EntityCreationResultContract> {
    const fields = {...input};
    if (type !== 'packing' && type !== 'drivers'
        || !contractValidator(type === 'packing' ? 'PackingNewItem' : 'DriversNewItem')(fields)) throw new ApiProblem('VALIDATION_FAILED');
    requireApiProfileId('sessionId' in session ? session.identity : session);
    return withPermissionOperationAuthority({resourceType: type, resourceId: listId}, session, [], async (manager, context) => {
        const read = permissionAuthorityReadContext(context);
        if (!permissionOperationAllowed(read, 'items.add')) throw new ApiProblem('FORBIDDEN');

        // Ownership/creator authoring never supplies Packing's distinct initial-true flag authority.
        if (type === 'packing' && 'requiredByAll' in fields && fields.requiredByAll
            && !permissionOperationAllowed(read, 'packing.requiredByAll.edit')) throw new ApiProblem('FORBIDDEN');
        const id = await createListItem(type, context.resource.resourceId, fields, context.recipient.profileId!,
            {transport: 'versioned', manager});
        const result = {id};
        prepare?.(result);
        return result;
    });
}

/**
 * Apply a complete submitted sparse item patch with fresh finite field authority and the current comparison.
 * Capture validated scalar fields and actor before identity/root admission. Require ordinary Read before
 * item lookup, then lock and verify actual containment. Every submitted field must belong to its current
 * ordinary-or-own editable projection; Packing's flag never uses the ownership alternative. Compare only
 * submitted fields, reuse the same writer as existing direct/versioned callers and prepare before commit.
 */
export function patchPermissionListItem<Type extends ListType>(type: Type, listId: string, itemId: string,
    input: ListItemPatches[Type], editToken: string | undefined, session: SessionLike | ApiSessionAdmissionEvidence,
    prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    const fields = {...input};
    if (type !== 'packing' && type !== 'drivers' || !isUuidIdentity(itemId)
        || !contractValidator(type === 'packing' ? 'PackingItemPatch' : 'DriversItemPatch')(fields)) {
        throw new ApiProblem('VALIDATION_FAILED');
    }
    const itemKey = uuidKey(itemId);
    return withPermissionOperationAuthority({resourceType: type, resourceId: listId}, session, [], async (manager, context) => {
        const read = permissionAuthorityReadContext(context);
        if (!permissionOperationAllowed(read, 'resource.read')) throw new ApiProblem('FORBIDDEN');

        // The actual locked item supplies containment and saved ownership; submitted source facts cannot qualify an edit.
        const {item} = await getLockedListAssignment(type, manager, itemKey);
        if (!item || !sameUuid(item.entityId, context.resource.resourceId)) throw new ApiProblem('NOT_FOUND');
        const capabilities = permissionListItemCapabilities(type, read, item);
        const values = permissionListItemEditValues(type, item, capabilities);
        if (Object.keys(fields).some(field => !Object.hasOwn(values, field))) throw new ApiProblem('FORBIDDEN');
        requireFieldComparison(editToken, comparisonToken(`${type}-item`, `${context.resource.resourceId}:${item.id}`,
            context.session, values), Object.keys(fields));

        // One shared sparse writer preserves native numeric transport and all dependent assignments.
        const result = {changed: await applyListItemPatch(type, item.id, fields, {kind: 'versioned', manager, item})};
        prepare?.(result);
        return result;
    });
}

/**
 * Remove one whole saved item through its existing dependent-record cascade after current finite authority.
 * Capture the actor/item before waiting, require ordinary Read, then lock and verify actual containment
 * and saved ownership. Ordinary Remove and own-item authoring remain alternatives; neither requires
 * participant Read for whole deletion. The existing DBAL deletes dependants on this same transaction,
 * and failed receipt preparation restores the item and its assignments through rollback.
 */
export function deletePermissionListItem(type: ListType, listId: string, itemId: string, session: SessionLike | ApiSessionAdmissionEvidence,
    prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    if (type !== 'packing' && type !== 'drivers' || !isUuidIdentity(itemId)) throw new ApiProblem('VALIDATION_FAILED');
    const itemKey = uuidKey(itemId);
    return removePermissionListItem(type, listId, itemKey, session, false, prepare);
}

/**
 * Remove only the current actor's actual saved Drivers offer for an independently confirmed contribution remedy.
 * Bind the family and own-source requirement here, before shared admission; no caller can select another
 * Profile or downgrade this entry to generic item removal. Current ordinary-or-own Remove still applies,
 * and saved ownership is rechecked under the same item lock as the native dependent deletion.
 */
export function deletePermissionOwnDriversOffer(listId: string, itemId: string, session: SessionLike,
    prepare?: ApiCommandPreparation<MutationResultContract>, options?: PermissionWriteOptions): Promise<MutationResultContract> {
    if (!isUuidIdentity(itemId)) throw new ApiProblem('VALIDATION_FAILED');
    const itemKey = uuidKey(itemId);
    const actor = capturePermissionAdministrationSession(session);
    return removePermissionListItem('drivers', listId, itemKey, actor, true, prepare, options);
}

/**
 * Share current actor/root admission, exact item lock, finite Remove and the existing native dependent writer.
 * Only the two fixed feature entries choose the own-offer restriction. It adds source containment to the
 * remedy without weakening the ordinary generic command or accepting a submitted predicate/owner assertion.
 * Reply preparation belongs to this original transaction so its failure restores the item and assignments.
 */
function removePermissionListItem(type: ListType, listId: string, itemKey: string, actor: SessionLike | ApiSessionAdmissionEvidence,
    ownDriversOffer: boolean, prepare?: ApiCommandPreparation<MutationResultContract>,
    options?: PermissionWriteOptions): Promise<MutationResultContract> {
    return withPermissionOperationAuthority({resourceType: type, resourceId: listId}, actor, [], async (manager, context) => {
        const read = permissionAuthorityReadContext(context);
        if (!permissionOperationAllowed(read, 'resource.read')) throw new ApiProblem('FORBIDDEN');

        // Only the actual held item's finite Remove result authorizes the whole dependent cascade.
        const {item} = await getLockedListAssignment(type, manager, itemKey);
        if (!item || !sameUuid(item.entityId, context.resource.resourceId)) throw new ApiProblem('NOT_FOUND');
        if (ownDriversOffer && (type !== 'drivers' || !sameUuid(item.profileId, context.recipient.profileId))) {
            throw new ApiProblem('FORBIDDEN');
        }
        if (!permissionListItemCapabilities(type, read, item).removeItem) throw new ApiProblem('FORBIDDEN');
        if (type === 'packing') await packing.deletePackingItem(item.id, manager);
        else await drivers.deleteDriversItem(item.id, manager);
        const result = {changed: true};
        prepare?.(result);
        return result;
    }, options);
}

/**
 * Replace a complete list item order using independent current module authority and its whole-set baseline.
 * Clone and validate the submitted UUID list before actor/root admission. Require ordering Use before
 * loading/comparing the complete locked set; owning every item supplies no alternative. Resolve one
 * exact UUID-value permutation, preserving actual stored IDs. Existing Packing sequential and Drivers
 * concurrent DBAL dispatch stay intact on this transaction, with reply preparation before commit.
 */
export function reorderPermissionListItems(type: ListType, listId: string, input: ListItemOrderInputContract,
    editToken: string | undefined, session: SessionLike | ApiSessionAdmissionEvidence,
    prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    const body = {...input, itemIds: Array.isArray(input?.itemIds) ? [...input.itemIds] : input?.itemIds};
    if (type !== 'packing' && type !== 'drivers' || !contractValidator('ListItemOrderInput')(body)) {
        throw new ApiProblem('VALIDATION_FAILED');
    }
    return withPermissionOperationAuthority({resourceType: type, resourceId: listId}, session, [], async (manager, context) => {
        const read = permissionAuthorityReadContext(context);
        if (!permissionOperationAllowed(read, type === 'packing' ? 'packing.items.order' : 'drivers.items.order')) {
            throw new ApiProblem('FORBIDDEN');
        }

        // Full-set comparison is independent from field edits and occurs on the held complete item cohort.
        const items = type === 'packing' ? await packing.getPackingSnapshotItems(manager, context.resource.resourceId, true)
            : await drivers.getDriversSnapshotItems(manager, context.resource.resourceId, true);
        requireComparisonToken(editToken, listOrderComparison(type, context.resource.resourceId, items, context.session));
        const ordered = resolveCompleteUuidOrder(body.itemIds, items);
        if (!ordered) throw new ApiProblem('RESOURCE_CONFLICT');
        const changed = ordered.some((item, position) => !sameUuid(items[position]?.id, item.id));
        if (changed) {

            // Preserve each existing family's exact dense-position persistence implementation.
            const order = ordered.map((item, position) => ({itemId: item.id, position}));
            if (type === 'packing') await packing.reorderPackingItems(context.resource.resourceId, order, manager);
            else await drivers.reorderDriversItems(context.resource.resourceId, order, manager);
        }
        const result = {changed};
        prepare?.(result);
        return result;
    });
}

/**
 * Remove one existing assignment using current common coordination or the finite Drivers own-offer alternative.
 * Admit the unchanged raw handle grammar and capture actor/resource before the existing actor/root
 * coordination. After current Read/coordination, read only this root's minimal assignment/item evidence
 * and lock the actual item for its finite authority. Deletion writes no Profile reference and adds no
 * target Profile qualification or locks. No per-person Packing ownership shortcut exists; unknown and
 * unmanageable handles share one forbidden result. Existing deletion and receipt preparation stay atomic.
 */
export async function deletePermissionListAssignment(type: ListType, listId: string, assignmentId: string,
    session: SessionLike | ApiSessionAdmissionEvidence, prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    if (type !== 'packing' && type !== 'drivers' || typeof assignmentId !== 'string') throw new ApiProblem('VALIDATION_FAILED');
    requireListAssignmentHandle(assignmentId);
    const resource = normalizePermissionResource({resourceType: type, resourceId: listId});
    return withPermissionOperationAuthority(resource, session, [], async (manager, context) => {
        const read = permissionAuthorityReadContext(context);
        if (!permissionOperationAllowed(read, 'resource.read')) throw new ApiProblem('FORBIDDEN');

        // A requester with no applicable coordination grant learns no existence distinction from a guessed handle.
        const common = permissionOperationAllowed(read, 'assignments.others.manage');
        const mayOwnOffer = type === 'drivers' && read.recipient.profileId !== null && permissionReadAllows(read,
            {capability: 'drivers.assignments.ownOffers.manage', responsibility: 'use'});
        if (!common && !mayOwnOffer) throw new ApiProblem('FORBIDDEN');
        const current = await getListResourceAssignment(type, context.resource.resourceId, Number(assignmentId), manager);
        if (!current) throw new ApiProblem('FORBIDDEN');

        // Only saved item ownership can qualify the finite Drivers alternative; absent/foreign/unmanageable targets remain concealed.
        const {item} = await getLockedListAssignment(type, manager, current.itemId);
        if (!item || !sameUuid(item.entityId, context.resource.resourceId)
            || !permissionListItemCapabilities(type, read, item).removeAssignments) throw new ApiProblem('FORBIDDEN');

        // The existing delete changes no Profile FK. Preserve that boundary without target-owner searches or locks.
        if (type === 'packing') await packing.deletePackingAssignment(assignmentId, manager);
        else await drivers.deleteDriversAssignment(Number(assignmentId), manager);
        const result = {changed: true};
        prepare?.(result);
        return result;
    });
}
