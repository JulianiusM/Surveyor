/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns shared Packing/Drivers metadata, item/order/header baselines and complete Settings read composition.
 * Features inject their actual snapshot/root guards, field policies and comparison owners. Narrow method reads
 * retain their independent admission and omissions; complete Settings keeps parent/lifecycle/ACL privacy on that
 * same manager. Pure field/token projections reuse those actual values without becoming write authority, and
 * controllers/DBAL retain their original transaction and persistence responsibilities. No forwarding registry or
 * alternate list reader is added.
 */

import type {EntityAccessContract} from '../../../types/shared/ApiSchemas';
import {projectEntityHeader} from '../../modules/lib/presentation/entityCards';
import type {
    ListType,
    ListItemEditFieldPredicate,
    ListRootRows,
    ListItemRows,
    ListReadRoot,
    ListReadItem,
    ListItemEditProjection,
    ListItemCommandOperations,
    ListReadOperations,
} from '../../../types/server/ListTypes';
import {listMetadataProjection, listMetadataResult, listPermissions} from '../../modules/lists/metadata';
import {getHeaderImageVersion} from '../../modules/lib/presentation/entityCards';
import {sameUuid, uuidKey} from '../../modules/lib/identity/uuid';
import type {EntityBase} from '../../../types/server/UserTypes';
import {comparisonActor, comparisonToken} from '../../modules/api/transport';
import {ApiProblem} from '../../modules/api/errors';
import {archiveKey} from '../../modules/archive/policy';
import {getArchivePresentations} from '../../modules/entityArchival';
import {projectCurrentEntityEvent, projectEntitySettingsEvent} from '../../modules/event/linkage';
import type {EntityManager} from 'typeorm';
import * as entityAdminService from '../../modules/database/services/EntityAdminService';
import * as lifecycleService from '../../modules/database/services/EntityLifecycleService';
import {evaluateEntities, isOwner, entityPermissionKey} from '../../modules/permissions/legacy/evaluation';
import type {PermView, SessionLike} from '../../../types/server/PermissionTypes';
import {completeDefaults, defaultPermissionValues, readEntitySettingsAccess} from '../entity/access';
import {listItemPermissions, authorizeListRead, mayOpenListSettings} from './authority';

/**
 * Build a sparse edit baseline from the feature's complete canonical current item values. Iterate their own keys in
 * order and retain a field only when mayEditField accepts the supplied permission view. Return aligned
 * values/editableFields for both disclosure and comparison; request keys or display capability flags cannot enlarge
 * this set. This pure projection neither writes an item nor authorizes a later patch.
 */
export function projectListItemEditValues<Values extends object>(current: Values, permissions: PermView,
    mayEditField: ListItemEditFieldPredicate<Values>):
    ListItemEditProjection<Values> {

    // Allocate the two aligned sparse projections before examining the canonical feature field order.
    const values: Partial<Values> = {};
    const editableFields: (keyof Values & string)[] = [];

    // Feature-owned literal values define the complete ordered field set. No
    // request keys or display-only capability flags expand this projection.
    for (const field of Object.keys(current) as (keyof Values & string)[]) {
        if (!mayEditField(permissions, field)) continue;
        editableFields.push(field);
        values[field] = current[field];
    }
    return {values, editableFields};
}

/**
 * Build the actor-bound complete settings comparison token for a loaded Packing/Drivers root. Always compare stored
 * header reference and Event identity. Only when the already admitted caller sets includeAccess read complete
 * audience masks on manager and add their field hashes plus the newAdmin marker; default false omits them. Use the
 * feature settings domain and canonical root identity without returning private stored fields as presentation data.
 * This comparison helper performs no independent grant check or transaction.
 */
export async function listSettingsToken(type: ListType, manager: EntityManager, list: EntityBase,
    session: SessionLike, includeAccess = false): Promise<string> {

    // Load private audience values only when the caller explicitly includes its admitted ACL comparison region.
    const defaults = includeAccess ? completeDefaults(await entityAdminService.getDefaultPerms(type, list.id, manager)) : null;
    return comparisonToken(`${type}-settings`, uuidKey(list.id), session, {...(defaults ? defaultPermissionValues(defaults) : {}),
        header: list.headerImg ?? null, eventId: list.eventId ?? null, ...(includeAccess ? {newAdmin: null} : {})});
}

/**
 * Build the narrow header-edit comparison token for the supplied loaded list and captured session. Use the same
 * feature settings domain/root identity as the writer but include only the nullable stored header reference. The
 * opaque token allows an independently admitted editor to compare that reference without returning its storage
 * path; image read permission, byte delivery and persistence stay with their separate owners.
 */
export function listHeaderToken(type: ListType, list: EntityBase, session: SessionLike): string {

    // Compare only the saved nullable header reference in the writer-compatible settings token domain.
    return comparisonToken(`${type}-settings`, uuidKey(list.id), session, {header: list.headerImg ?? null});
}

/**
 * Read an independently granted item editor's baseline inside the feature's existing root snapshot. Capture
 * comparison actor evidence, then let reads require the root and operations read the requested item. Reject absent
 * or foreign-root items before resolving item permissions. Project only the feature's admitted edit fields and
 * reject an empty set; return actual item ID, values, editableFields and the matching token. This path adds neither
 * Profile/detail page admission nor assignment evidence; supplied adapters retain snapshot, field policy and token
 * ownership.
 */
export async function readListItemEditBaseline<Type extends ListType, Patch extends object, Values extends object>(
    id: string, itemId: string, session: SessionLike,
    reads: Pick<ListReadOperations<ListRootRows[Type], ListItemRows[Type], unknown>, 'withSnapshot' | 'requireRoot'>,
    operations: ListItemCommandOperations<Type, Patch, Values>) {

    // Capture comparison actor evidence before the feature enters its existing snapshot lifetime.
    comparisonActor(session);

    /**
     * Resolve the supplied snapshot's root and requested item before disclosing its edit baseline. Use manager/row
     * from the feature adapter, reject absent/foreign-root scope, evaluate current item fields and return the
     * aligned values/token only for a nonempty editable set. No assignments or independent detail-page admission
     * enter here.
     */
    async function readSnapshot(manager: EntityManager, row: ListRootRows[Type] | null) {

        // Resolve actual root/item scope before deriving current editable fields or a comparison token.
        const list = reads.requireRoot(row);
        const item = await operations.item(manager, itemId);
        if (!item || !sameUuid(item.entityId, list.id)) throw new ApiProblem('NOT_FOUND');
        const permissions = await listItemPermissions(operations.type, manager, list, item, session);
        const projection = operations.projectItem(item, permissions);

        // No assignment evidence or unrelated root fields enter this response.
        if (!projection.editableFields.length) throw new ApiProblem('FORBIDDEN');
        return {id: item.id, ...projection, editToken: operations.itemToken(list, item, session, projection.values)};
    }
    return reads.withSnapshot(id, readSnapshot);
}

/**
 * Read only the header comparison token after the feature's independent editHeader grant. Use type/id/session and
 * the supplied snapshot/root adapters, evaluate current list permissions on that same manager, and raise FORBIDDEN
 * when the method is unavailable. Return no stored path or bytes and require no full detail-page admission here;
 * the existing token owner and image-serving reader retain their distinct responsibilities.
 */
export async function readListHeaderBaseline<Root extends ListReadRoot, Item extends ListReadItem, Description>(
    type: ListType, id: string, session: SessionLike, operations: ListReadOperations<Root, Item, Description>) {

    // Keep root resolution and current editHeader authority inside the feature snapshot callback.

    /**
     * Read the header-version baseline from this snapshot's actual root and current method permissions. Use the
     * supplied manager/nullable row, delegate absence to requireRoot, and return only the narrow edit token after
     * editHeader admission. It exposes neither stored path nor image bytes and starts no filesystem operation.
     */
    async function readHeaderVersion(manager: EntityManager, row: Root | null) {

        // Delegate missing-root behavior before evaluating the independent header method grant.
        const list = operations.requireRoot(row);

        // Method-only authority never implies access to the actual image bytes.
        if (!operations.mayPerform(await listPermissions(type, manager, list, session), 'editHeader')) throw new ApiProblem('FORBIDDEN');
        return {editToken: listHeaderToken(type, list, session)};
    }
    return operations.withSnapshot(id, readHeaderVersion);
}

/**
 * Resolve the stored list header reference under the existing full detail-read admission. Use the feature
 * snapshot/root adapters for id, then require Profile and linked-resource page admission on that manager. Return
 * the saved header path only if present, otherwise raise NOT_FOUND. The outer file handler retains configured
 * directory/readability and response handling; this helper performs no filesystem read or independent containment
 * proof.
 */
export async function readListHeaderPath<Root extends ListReadRoot, Item extends ListReadItem, Description>(
    type: ListType, id: string, session: SessionLike, operations: ListReadOperations<Root, Item, Description>): Promise<string> {

    // Keep full detail admission and saved-path selection inside the feature read snapshot.

    /**
     * Resolve the current header path using this feature snapshot's manager and nullable root row. Delegate root
     * absence, require full list detail admission, then reject an absent header before returning its saved path.
     * The outer serving handler retains filesystem and response handling; this callback performs no byte read.
     */
    async function readHeaderPath(manager: EntityManager, row: Root | null): Promise<string> {

        // Resolve the actual root before full admission or exposing its saved header reference.
        const list = operations.requireRoot(row);

        // Reuse the existing admission owner on this same read snapshot.
        await authorizeListRead(type, manager, list, session);
        if (!list.headerImg) throw new ApiProblem('NOT_FOUND');
        return list.headerImg;
    }
    return operations.withSnapshot(id, readHeaderPath);
}

/**
 * Read the shared root metadata baseline with the feature's existing Profile-first behavior. Require
 * operations.requireProfile before snapshot acquisition, resolve the loaded root and its current list permissions,
 * then allow an independently granted metadata editor without demanding full detail-page admission. A noneditor
 * must pass that page admission. Return the canonical metadata projection/token through the supplied feature
 * snapshot; field grants, parent coordination and persistence remain with their established owners.
 */
export async function readListMetadata<Type extends ListType, Root extends ListReadRoot, Item extends ListReadItem, Description>(
    type: Type, id: string, session: SessionLike, operations: ListReadOperations<Root, Item, Description>) {

    // Mixed metadata retains its profile requirement before any database read.
    operations.requireProfile(session);

    /**
     * Build metadata from this snapshot's resolved root and current permission view. If its canonical
     * editable-field projection is empty, require the existing detail-page admission; otherwise keep the
     * independent editor path. Return the shared metadata result on the same manager after the outer Profile check.
     */
    async function readSnapshot(manager: EntityManager, row: Root | null) {

        // Evaluate current list permissions before selecting editor versus ordinary page admission.
        const list = operations.requireRoot(row);
        const permissions = await listPermissions(type, manager, list, session);

        // A separately granted editor does not need the linked detail page.
        if (!listMetadataProjection(type, list, permissions).editableFields.length) await authorizeListRead(type, manager, list, session);
        return listMetadataResult(type, list, permissions, session);
    }
    return operations.withSnapshot(id, readSnapshot);
}

/**
 * Read only a description editor's method baseline inside the feature's supplied snapshot. Resolve the requested
 * root and its current list permission view, require editDescription, then delegate to the feature's
 * descriptionBaseline projector/token owner. No Profile/detail-page admission is added by this method path and
 * unrelated root/parent/ACL fields are not introduced; the corresponding writer still rechecks authority and
 * comparison.
 */
export async function readListDescription<Root extends ListReadRoot, Item extends ListReadItem, Description>(
    type: ListType, id: string, session: SessionLike, operations: ListReadOperations<Root, Item, Description>): Promise<Description> {

    // Use the narrow method reader rather than introducing broader page or Profile admission.

    /**
     * Resolve the nullable root on this snapshot and evaluate its current list permissions on manager. Require
     * editDescription before calling the feature's description baseline projector with the captured session. The
     * returned token/value stays method-scoped and introduces no Profile/page admission or other protected
     * projection.
     */
    async function readDescription(manager: EntityManager, row: Root | null) {

        // Keep the current root and method view together before projecting the description/token.
        const list = operations.requireRoot(row);
        const permissions = await listPermissions(type, manager, list, session);
        if (!operations.mayPerform(permissions, 'editDescription')) throw new ApiProblem('FORBIDDEN');
        return operations.descriptionBaseline(list, session);
    }
    return operations.withSnapshot(id, readDescription);
}

/**
 * Read the complete ID/position order baseline after the feature's independent reorderItems grant. Keep root
 * resolution, current permissions and the ordered item read on the supplied snapshot manager. Return only actual
 * item IDs/positions plus the feature's matching order token; titles, memberships and parent fields are excluded.
 * This read acquires no command locks and supplies no write authority: the reorder command later locks and compares
 * again.
 */
export async function readListOrderBaseline<Root extends ListReadRoot, Item extends ListReadItem, Description>(
    type: ListType, id: string, session: SessionLike, operations: ListReadOperations<Root, Item, Description>) {

    // Read the granted current order on one feature snapshot before returning the matching review token.

    /**
     * Read the full current item order from this snapshot only after reorderItems admission. Resolve row through
     * the feature guard, evaluate permissions on manager, then select ordered items and return their
     * ID/position-only projection plus the shared token. This callback performs no ordering write or command lock.
     */
    async function readSnapshot(manager: EntityManager, row: Root | null) {

        // Require current reorder authority before loading the complete ordered item projection.
        const list = operations.requireRoot(row);
        const permissions = await listPermissions(type, manager, list, session);
        if (!operations.mayPerform(permissions, 'reorderItems')) throw new ApiProblem('FORBIDDEN');
        const items = await operations.items(manager, list.id);

        // Titles, assignments and parent fields never enter a method-only baseline.
        return {items: items.map(

            /**
             * Project one already admitted ordered item into the order review's identity/position shape. Retain
             * actual stored ID and pos while excluding title, memberships and parent data; the enclosing token uses
             * the same items.
             */
            item => ({id: item.id, position: item.pos})), orderToken: operations.orderToken(list, items, session)};
    }
    return operations.withSnapshot(id, readSnapshot);
}

/**
 * Assemble the full Packing/Drivers settings workspace on the feature's existing read snapshot. Require a Profile
 * before acquisition, resolve current list permissions and workspace entry, then project parent fields under the
 * parent's own permissions before reading lifecycle state. Only a managePermissions grant loads private ACL
 * identities/defaults; the later settings token retains the stored root comparison identity and existing read
 * order. Return current metadata/header, distinct operation capabilities and filtered parent/archive/access
 * regions, preserving request id presentation. Feature adapters own admission details and snapshot lifetime; this
 * read starts no write or lock.
 */
export async function readListSettings<Root extends ListReadRoot, Item extends ListReadItem, Description>(
    type: ListType, id: string, session: SessionLike, operations: ListReadOperations<Root, Item, Description>) {

    // Public writers use narrow baselines; the full setup remains profile-only.
    operations.requireProfile(session);

    /**
     * Compose settings from this snapshot's root after workspace admission with the captured actor. Reuse manager
     * for parent permission projection, then archive state, then conditionally administrator/default ACL reads.
     * Return the existing capability/privacy projection and later settings token in that order; request id and
     * stored token identity retain their separate uses. Root absence/denial and read failures propagate through the
     * feature snapshot owner.
     */
    async function readSettings(manager: EntityManager, row: Root | null) {

        // Resolve current root, permissions and owner facts before workspace or private-region admission.
        const list = operations.requireRoot(row);
        const permissions = await listPermissions(type, manager, list, session);
        const owner = isOwner(session, list.ownerId);
        if (!mayOpenListSettings(type, list, permissions, session)) throw new ApiProblem('FORBIDDEN');

        // Child management never discloses parent fields without the parent's own grants.
        let currentEvent: ReturnType<typeof projectEntitySettingsEvent> = null;
        if (list.event) {
            const views = await evaluateEntities([{entityType: 'event', entityId: list.event.id, ownerId: list.event.ownerId, eventId: list.event.id}], session, manager);
            currentEvent = projectEntitySettingsEvent(projectCurrentEntityEvent(list.event, views.get(entityPermissionKey('event', list.event.id))!));
        }

        // Resolve lifecycle only after parent projection, on this same manager.
        const reference = {type, id};
        const snapshot = await lifecycleService.getArchiveSnapshot([reference], manager);
        const archive = (await getArchivePresentations([reference], session, snapshot, manager)).get(archiveKey(reference))!;

        // ACL identities and their tokens require permission management. Preserve
        // administrator-before-default reads and the loaded-root comparison scope.
        let access: EntityAccessContract | null = null;
        if (operations.mayPerform(permissions, 'managePermissions')) {
            access = await readEntitySettingsAccess(type, id, session, manager, list.id);
        }

        // Settings review shares the stored root identity. Keep this later read,
        // field order and method checks after the independently admitted ACL projection.
        return {
            id,
            title: list.title,
            settingsToken: await listSettingsToken(type, manager, list, session, operations.mayPerform(permissions, 'managePermissions')),
            ...projectEntityHeader(type, list),
            editableFields: listMetadataProjection(type, list, permissions).editableFields,
            capabilities: {
                editHeader: operations.mayPerform(permissions, 'editHeader'),
                linkEvent: operations.mayPerform(permissions, 'changeEvent'),
                managePermissions: operations.mayPerform(permissions, 'managePermissions'),
                duplicate: Boolean(session.auth?.user && operations.mayPerform(permissions, 'duplicate')),

                // Deletion is profile-owned, including guest owners.
                remove: owner,
                manageArchive: archive.canManage,
                archive: archive.canArchive,
                restore: archive.canRestore,
            },
            currentEvent,
            archive: {
                direct: archive.directArchived,
                inherited: Boolean(archive.inheritedFromEventId),
                archivedAt: list.archivedAt?.toISOString() ?? null,
                autoArchivePaused: archive.autoArchivePaused,
                eventUrl: currentEvent?.url ?? null,
            },
            access,
        };
    }
    return operations.withSnapshot(id, readSettings);
}
