/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns shared versioned Packing/Drivers sparse-item, hard-removal, full-order and assignment-removal orchestration.
 * Feature management has already selected its held root/manager. These existing operations retain actual child
 * scope, fresh method/field admission, reviewed comparison ordering and delegated feature persistence under those
 * locks. Direct form operations, capacity policy, numeric persistence behavior and outer receipt/commit boundaries
 * stay with their current feature/DBAL owners; the shared command layer starts no new transaction, retry or
 * permission engine.
 */

import type {
    ListType,
    ListRootRows,
    ListMutationOutcome,
    ListItemSet,
    ListItemCommandOperations,
    PreparedListDeletion,
} from '../../../types/server/ListTypes';
import {sameUuid, resolveCompleteUuidOrder} from '../../../common/lib/uuid';
import {requireComparisonToken, requireFieldComparison} from '../../modules/api/transport';
import {getLockedListAssignment} from '../../modules/database/services/ListService';
import {ApiProblem} from '../../modules/api/errors';
import type {EntityManager} from 'typeorm';
import type {PermView, SessionLike} from '../../../types/server/PermissionTypes';
import type {PermissionListMetadataBaseline} from '../../../types/server/ListTypes';
import type {ApiSessionAdmissionEvidence} from '../../../types/server/ApiServerTypes';
import type {ApiCommandPreparation} from '../../../types/shared/ApiTypes';
import type {BasicEntityPropertyPatch} from '../../../types/server/EntityTypes';
import {listItemPermissions} from './authority';
import {normalizeListMetadataPatch} from '../entity/properties';
import {contractValidator} from '../../modules/api/contracts';
import {savePermissionListMetadata} from '../../modules/lists/metadata';
import {requireLockedArchiveRoot} from '../../modules/entityArchival';
import {removeImage} from '../../modules/lib/files/fileCommons';
import {withPermissionOperationAuthority} from '../../modules/permissions/management/administration';

/** Delete the actual owned list through its feature writer, then release the returned private image after commit. */
export async function deletePreparedList(type: ListType, id: string, admission: ApiSessionAdmissionEvidence,
    remove: PreparedListDeletion): Promise<void> {
    const header = await withPermissionOperationAuthority({resourceType: type, resourceId: id}, admission, [],
        async function deleteHeldList(manager, context) {
            const root = requireLockedArchiveRoot(context.write);
            if (!sameUuid(root.ownerId, context.recipient.profileId)) throw new ApiProblem('FORBIDDEN');

            // The native writer and its permission cleanup share this manager and the existing ownership boundary.
            return remove(root, context.session, manager);
        });

    // Never retire the former image before its owning list deletion has committed.
    if (header) removeImage(header);
}

/**
 * Prepare the existing metadata transport normalization before staged normalized field admission.
 * Preserve omitted/cleared fields and title trimming, reject the closed generated shape, then delegate
 * current authority/comparison and atomic persistence to the existing list metadata business owner.
 * Optional response preparation stays inside that operation rather than re-reading after commit.
 */
export function patchPermissionListMetadata(type: ListType, id: string, body: unknown,
    editToken: string | undefined, session: SessionLike,
    prepare?: ApiCommandPreparation<PermissionListMetadataBaseline>): Promise<PermissionListMetadataBaseline> {
    const patch = normalizeListMetadataPatch(body);
    if (!contractValidator('BasicEntityMetadataPatch')(patch)) throw new ApiProblem('VALIDATION_FAILED');
    return savePermissionListMetadata(type, id, patch as BasicEntityPropertyPatch, editToken, session, prepare);
}

/**
 * Apply a sparse versioned item patch inside the feature's already held root transaction. Lock/load itemId and
 * require its actual parent to match list before evaluating item permissions. Check every submitted body field with
 * operations.mayEditField, then compare exactly those fields against the freshly projected baseline/token. Delegate
 * accepted values to applyPatch with the held manager/item and return its changed flag. Feature adapters retain
 * numeric draft semantics, assignment retention and response preparation; this helper creates no transaction or
 * retry.
 */
export async function updateListItem<Type extends ListType, Patch extends object, Values extends object>(
    itemId: string, body: Patch, token: string | undefined, session: SessionLike,
    manager: EntityManager, list: ListRootRows[Type], operations: ListItemCommandOperations<Type, Patch, Values>,
): Promise<ListMutationOutcome> {

    // Lock and verify the actual item/root relationship before evaluating field authority or review evidence.
    const {item} = await getLockedListAssignment(operations.type, manager, itemId, session.profile?.id);
    if (!item || !sameUuid(item.entityId, list.id)) throw new ApiProblem('NOT_FOUND');
    const permissions = await listItemPermissions(operations.type, manager, list, item, session);

    // Method authority precedes comparison, using the same feature-specific field policy as its baseline.
    for (const field of Object.keys(body) as (keyof Patch)[]) {
        if (!operations.mayEditField(permissions, field)) throw new ApiProblem('FORBIDDEN');
    }
    const projection = operations.projectItem(item, permissions);
    requireFieldComparison(token, operations.itemToken(list, item, session, projection.values), Object.keys(body));

    // Keep numeric drafts and retained assignments in the existing feature persistence operation.
    const changed = await operations.applyPatch(item.id, body, {kind: 'versioned', manager, item});
    return {changed};
}

/**
 * Hard-remove one item through its feature operation while the caller holds the list transaction. Lock/load itemId
 * on manager, reject missing/foreign-root scope, then require removeItem from the current item permission view and
 * feature capability mapping. Delegate deletion of the actual loaded ID and return changed:true. Existing cascades
 * and final receipt/commit behavior remain feature/DBAL-owned; no comparison token is added here.
 */
export async function deleteListItem<Type extends ListType, Patch extends object, Values extends object>(
    itemId: string, session: SessionLike, manager: EntityManager,
    list: ListRootRows[Type], operations: ListItemCommandOperations<Type, Patch, Values>,
): Promise<ListMutationOutcome> {

    // Establish the locked item/root scope before interpreting the current removal capability.
    const {item} = await getLockedListAssignment(operations.type, manager, itemId, session.profile?.id);
    if (!item || !sameUuid(item.entityId, list.id)) throw new ApiProblem('NOT_FOUND');

    // The root relationship supplies scope, while the item's effective grants supply deletion authority.
    if (!operations.capabilities(await listItemPermissions(operations.type, manager, list, item, session)).removeItem) throw new ApiProblem('FORBIDDEN');
    await operations.deleteItem(item.id, manager);
    return {changed: true};
}

/**
 * Compare and persist a complete versioned item order under the caller's held root transaction. Require
 * reorderItems from the supplied root permission view, lock the complete current item set and compare its token.
 * Resolve body.itemIds as one complete UUID-equivalent permutation; reject missing/extra/duplicate scope with
 * RESOURCE_CONFLICT. Write only when order changes, delegating the actual IDs/positions to the feature's existing
 * sequence/dispatch, and return changed. Direct partial ordering, transaction lifetime and outer receipt
 * preparation remain separate.
 */
export async function reorderListItems<Type extends ListType, Patch extends object, Values extends object>(
    body: ListItemSet, token: string | undefined, session: SessionLike, manager: EntityManager,
    list: ListRootRows[Type], permissions: PermView, operations: ListItemCommandOperations<Type, Patch, Values>,
): Promise<ListMutationOutcome> {

    // Require the existing root method grant before acquiring item locks or exposing comparison failures.
    if (!operations.mayPerform(permissions, 'reorderItems')) throw new ApiProblem('FORBIDDEN');

    // Hold every compared child lock through the same root-coordinated write sequence.
    const items = await operations.items(manager, list.id, true);
    requireComparisonToken(token, operations.orderToken(list, items, session));
    const ordered = resolveCompleteUuidOrder(body.itemIds, items);
    if (!ordered) throw new ApiProblem('RESOURCE_CONFLICT');

    // Preserve each feature's existing sequential/concurrent DBAL write implementation.
    const changed = ordered.some(

        /**
         * Compare one resolved desired item against the current item at the same zero-based position. Use
         * UUID-value identity so spelling alone does not manufacture a changed order or a timestamp-only write.
         */
        (item, position) => !sameUuid(items[position]?.id, item.id));
    if (changed) await operations.reorder(list.id, ordered.map(

        /**
         * Materialize one resolved item into the feature writer's complete itemId/position input. Use its actual
         * stored identity and desired zero-based position after complete-set validation and token comparison.
         */
        (item, position) => ({itemId: item.id, position})), manager);
    return {changed};
}

/**
 * Remove a versioned membership through its feature's held manager and current item authority. Read the numeric
 * handle through operations.assignment and require the loaded item's root to match list, then lock that actual item
 * and require the feature's removeAssignments capability from its current permission view. Delegate the original
 * handle string to deleteAssignment and return changed:true. The feature DBAL retains loaded graph validation and
 * hard-removal behavior; caller admission, handle grammar and transaction/receipt lifetime stay outside.
 */
export async function deleteListAssignment<Type extends ListType, Patch extends object, Values extends object>(
    assignmentId: string, session: SessionLike, manager: EntityManager,
    list: ListRootRows[Type], operations: ListItemCommandOperations<Type, Patch, Values>,
): Promise<ListMutationOutcome> {

    // Resolve the feature-validated membership and actual parent before acquiring its item lock.
    const assignment = await operations.assignment(Number(assignmentId), manager);
    if (!assignment || !sameUuid(assignment.item.entityId, list.id)) throw new ApiProblem('NOT_FOUND');

    // A membership on another root supplies neither scope nor item authority.
    const {item} = await getLockedListAssignment(operations.type, manager, assignment.itemId, session.profile?.id);
    if (!item || !operations.capabilities(await listItemPermissions(operations.type, manager, list, item, session)).removeAssignments) throw new ApiProblem('FORBIDDEN');
    await operations.deleteAssignment(String(assignmentId), manager);
    return {changed: true};
}
