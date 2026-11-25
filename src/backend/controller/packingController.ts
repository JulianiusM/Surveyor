/**
 * Coordinates Packing transport adapters with shared list read, metadata, membership and command owners.
 * Packing-specific hooks retain initial-item creation, Everyone flags and their counter semantics.
 * Page snapshots and locked commands evaluate current authority independently, including method-only
 * editor baselines. Shared Event/lifecycle/image owners retain relinking, permission cleanup and file
 * effects; DBAL receives admitted fields and the existing operation's manager.
 */

import type {MutationResultContract} from '../../types/shared/ApiSchemas';

/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type {SessionLike, PermissionCleanupAdmission} from '../../types/server/PermissionTypes';
import type {ListMembershipTransport} from '../../types/server/ListTypes';
import type {PackingInitialItems, PackingCopyItems} from '../../types/server/PackingTypes';
import type {EntityBase} from '../../types/server/UserTypes';
import type {Request} from 'express';
import type {EntityManager} from 'typeorm';
import type {PackingItem} from '../modules/database/entities/packing/PackingItem';
import type {PackingList} from '../modules/database/entities/packing/PackingList';

import Joi from 'joi';
import {applyListItemPatch, createListItem} from '../modules/lists/management/items';
import {withListRootLock} from '../modules/database/services/ListService';
import {applyListMembership} from '../modules/lists/membership';
import {saveListMetadata} from '../modules/lists/metadata';
import {normalizeBasicProperties} from './entity/properties';
import {hasAccountProfile} from './userController';
import * as packingService from '../modules/database/services/PackingService';
import {deleteRootWithPermissionState} from '../modules/permissions/management/cleanup';
import {ApiProblem} from '../modules/api/errors';
import {requireApiProfileId} from '../modules/api/session';
import {APIError, ValidationError} from '../modules/lib/errors';
import {removeImage} from '../modules/lib/files/fileCommons';
import {sameUuid} from '../../common/lib/uuid';
import {generateUniqueId} from '../modules/lib/identity/generation';
import {countListItems} from '../modules/lib/util';

// Template constant for create errors
const CREATE_TEMPLATE = 'packing/packing-create';

/** Decode the established form before its creation hook runs. Keep its
 * JSON item collector, Joi coercion and renderer diagnostics separate from v1's
 * generated request validation; both adapters later use the same creation owner. */
export function preprocessCreate(body: any): Omit<Partial<PackingList>, 'items' | 'eventId'> & PackingInitialItems {

    // Form item controls submit one serialized collection. Decode it before
    // coercion so malformed JSON retains the form's contextual diagnostic.
    let items;
    try {
        items = JSON.parse(body.items || '[]');
    } catch {
        throw new ValidationError(CREATE_TEMPLATE, 'Invalid items JSON', {body});
    }

    // Preserve the direct adapter's Joi coercion and combined field diagnostics;
    // the versioned adapter validates its own machine values before shared creation.
    const itemSchema = Joi.object({
        title: Joi.string().required(),
        description: Joi.string().allow(''),
        maxAssignees: Joi.number().integer().min(1).required(),
        requiredByAll: Joi.boolean().required()
    });

    const schema = Joi.object({
        title: Joi.string().required(),
        description: Joi.string().allow('').optional(),
        items: Joi.array().items(itemSchema).min(1).required(),
        event_id: Joi.string().uuid().allow('').optional(),
    });

    const {error, value} = schema.validate(
        {
            title: body.title,
            description: body.description,
            items,
            event_id: body.event_id,
        },
        {abortEarly: false, allowUnknown: true}
    );
    if (error) {
        const msg = error.details.map((d: any) => d.message).join(', ');
        throw new ValidationError(CREATE_TEMPLATE, msg, {body});
    }

    // Normalize optional form blanks once at this adapter boundary. Persistence
    // receives domain columns rather than the form event_id field name.
    return {
        title: value.title,
        description: value.description || null,
        items: value.items,
        eventId: value.event_id || null,
    };
}

/**
 * Both creation adapters reach this owner. Form decoding retains its original
 * coercion and ignored position spelling; v1 supplies validated machine values and
 * explicit positions. A supplied manager keeps rows inside v1's parent/defaults
 * transaction, while the direct creation hook retains its established transaction.
 */
export async function createEntity(
    ownerId: string,
    listData: Omit<Partial<PackingList>, 'items' | 'eventId'> & PackingCopyItems,
    manager?: EntityManager,
    transport: ListMembershipTransport = 'direct',
    rootId?: string,
) {

    // Fresh row identities and adapter-specific coercion stay in this controller;
    // the existing service persists the complete root/item set atomically.
    const items: Partial<PackingItem>[] = [];
    for (const [position, item] of listData.items.entries()) {
        items.push({
            id: generateUniqueId(),
            title: item.title!,
            description: transport === 'direct' ? item.description || '' : item.description,
            maxAssignees: transport === 'direct' ? Number(item.maxAssignees) || 1 : item.maxAssignees,
            requiredByAll: Boolean(item.requiredByAll),

            // The position/pos mismatch is an inherited defect, preserved
            // as reference behavior. Fixing it requires a separate product decision.
            ...(transport === 'versioned' ? {pos: position} : {}),
        });
    }

    return await packingService.createPackingListTx(
        ownerId,
        listData.title!,
        listData.description!,
        items,
        listData.eventId,
        listData.headerImg,
        manager,
        rootId,
    );
}

/** Assemble shared presentation data through its existing reads. Shared counters
 * consume the same row/assignee evidence as v1 without changing read order
 * or making this compatibility hook adopt the versioned snapshot protocol. */
export async function fetchForView(list: PackingList, req: Request) {
    const items = await packingService.getPackingItems(list.id);
    const session = req.session;

    const assignments = await packingService.getPackingAssignments(list.id, session.profile!.id);

    const assigneeLists = await packingService.getPackingItemAssignees(list.id);
    return {
        list,
        items,
        assignments,
        assigneeLists,
        counters: countListItems(items.filter(item => !item.requiredByAll), new Map(Object.entries(assigneeLists)))
    };
}

/** Check existing ownership and compose permission cleanup with this feature's deletion DBAL. */
export async function deleteEntity(list: Pick<PackingList, 'id' | 'ownerId'>, session: SessionLike, manager?: EntityManager,
    admitted?: PermissionCleanupAdmission) {

    // Permanent deletion requires the actual owning Profile, including a guest owner.
    if (!sameUuid(session.profile?.id, list.ownerId)) throw new APIError('Forbidden', {}, 403);
    return deleteRootWithPermissionState({type: 'packing', id: list.id},
        async function removeStoredList(transaction, current) {

            // Select the committed header cleanup reference from the same locked row as the permanent deletion.
            const stored = requireList(await packingService.getPackingSnapshotRoot(transaction, current.id));
            await packingService.deletePackingList(current.id, transaction);
            return stored.headerImg ?? undefined;
        }, manager,
        async function admitCurrentList(transaction, current) {
            if (!sameUuid(session.profile?.id, current.ownerId)) throw new APIError('Forbidden', {}, 403);
            await admitted?.(transaction, current);
        });
}

// ---------- API ----------
// Direct controller entry points retain form-shaped input; named versioned
// operations live below and reuse the same business operations.

/** Keep the description collector and success text, while the shared
 * metadata owner checks the captured parent and persists the normalized field. */
export async function updateDescription(id: string, body: any, expectedEventId?: string | null) {
    await saveListMetadata('packing', id, normalizeBasicProperties({description: body.description}), {kind: 'direct', expectedEventId});
    return 'Description updated';
}

/** Direct order payloads retain their partial/non-dense per-row behavior.
 * Versioned callers validate their complete order first and supply their manager. */
export async function reorderItems(id: string, order: any, manager?: EntityManager) {
    await packingService.reorderPackingItems(id, order, manager);
    return 'Order saved';
}

/** Preserve Quick Add's title check and numeric fallback. Its admitted
 * profile becomes the item creator through the same owner used by v1 creation. */
export async function quickAddItem(list: PackingList, body: any, session: SessionLike) {
    const {title = '', description = '', maxAssignees = '1'} = body;
    if (!title) throw new APIError('Title required', body, 400);

    await createListItem('packing', list.id, {
        title,
        description,
        maxAssignees: Number(maxAssignees) || 1,
    }, session.profile!.id, {transport: 'direct'});
    return 'Item added';
}

/** The description method forwards its raw draft and original errors;
 * sparse item persistence and vanished-row handling stay in the shared owner. */
export async function updateItemDescription(itemId: string, body: any) {
    await applyListItemPatch('packing', itemId, {description: body.description}, {kind: 'direct', body});
    return 'Description updated';
}

/** Restrict the direct attribute collector to its original three fields.
 * Raw number-control strings reach the shared persistence boundary unchanged. */
export async function updateItemAttr(itemId: string, body: any) {
    const {field, value} = body;
    const allowed: Record<string, boolean> = {title: true, description: true, maxAssignees: true};

    if (!allowed[field]) throw new APIError('Invalid field', body, 400);

    await applyListItemPatch('packing', itemId, {[field]: value}, {kind: 'direct', body});
    return 'Item updated';
}

/** Everyone is a distinct direct adapter: preserve the raw flag and its
 * successful acknowledgement when the item has disappeared. */
export async function updateRequired(itemId: string, body: any) {
    const {flag} = body;

    // This direct action acknowledges a vanished row and forwards its raw flag.
    // The shared operation preserves that outcome through the adapter option.
    await applyListItemPatch('packing', itemId, {requiredByAll: flag}, {kind: 'direct', body, acknowledgeMissing: true});
    return 'Requirement updated';
}

/** Direct and versioned removal share the simple assignment deletion. V1 supplies
 * its transaction after authorizing the selected item and root relationship. */
export async function deleteAssignment(assignId: string, manager?: EntityManager) {
    await packingService.deletePackingAssignment(assignId, manager);
    return 'Assignment removed';
}

/** Share hard item deletion without routing it through archival operations.
 * The existing foreign-key cascades, rather than this adapter, remove assignments. */
export async function deleteItem(itemId: string, manager?: EntityManager) {
    await packingService.deletePackingItem(itemId, manager);
    return 'Item deleted';
}

/** Bind the direct assignment operations to its body-shaped compatibility
 * adapters; versioned desired-membership commands use the shared owner directly. */
export function getAssignmentAccessMapping() {
    return {
        assign: assignDirectItem,
        unassign: unassignItem,
    };
}

/** Decode only the established form body; membership policy remains in assignItem. */
async function assignDirectItem(body: any, profileId: string): Promise<void> {
    await assignItem(body.itemId, profileId);
}

/** Direct assignment actions return no payload; v1 alone projects the DBAL deletion count. */
async function unassignItem(body: any, profileId: string): Promise<void> {
    await applyListMembership('packing', body.itemId, profileId, false);
}

/**
 * Admit the direct item before its shared feature operation checks the locked snapshot:
 * absence is a 404, an existing assignment is an idempotent retry, then capacity constrains
 * a new assignment. The DBAL keeps the item lock until the approved insertion commits.
 */
async function assignItem(itemId: string, profileId: string): Promise<void> {
    await packingService.withPackingAssignmentLock(itemId, profileId, async function assignLocked(manager, item, existing, count) {
        if (!item) throw new APIError('Packing item not found', {itemId}, 404);
        await applyListMembership('packing', itemId, profileId, true, {manager, item, existing, count}, 'direct');
    });
}

/** Normalize all submitted fields before acquiring a lock; omitted fields remain unchanged. */
export async function updateProperties(entity: EntityBase, body: unknown) {
    await saveListMetadata('packing', entity.id, normalizeBasicProperties(body), {kind: 'direct', expectedEventId: entity.eventId ?? null});
    return 'Properties updated';
}

/** Interpret nullable DB evidence here, keeping missing-resource policy outside the DBAL. */
function requireList(list: PackingList | null): PackingList {
    if (!list) throw new ApiProblem('NOT_FOUND');
    return list;
}

/** Creation POST requires an account, including when a public/guest duplicate GET supplied its draft. */
export function requirePackingCreation(session: SessionLike): void {
    requireApiProfileId(session);
    if (!hasAccountProfile(session)) throw new ApiProblem('FORBIDDEN');
}

/** Hard-delete the current owned list through root locking and shared permission cleanup, then retire its stored image.
 * Optional Event scope and cleanup admission are checked under the existing boundary; archival remains separate. */
export async function deletePackingList(id: string, session: SessionLike, expectedEventId?: string,
    admitted?: PermissionCleanupAdmission): Promise<MutationResultContract> {
    requireApiProfileId(session);
    const oldPath = await withListRootLock('packing', id, async function removeList(manager, row) {
        const list = requireList(row);

        // An Event-hosted command must still address this parent when the existing
        // root lock is acquired. Ordinary Packing deletion has no parent condition.
        if (expectedEventId !== undefined && list.eventId !== expectedEventId) throw new ApiProblem('ENTITY_CONTEXT_CHANGED');

        // Check the locked current owner, independently of account-only creation admission
        // and administrator grants. Profile ownership also includes an established guest.
        return deleteEntity(list, session, manager, admitted);
    });
    if (oldPath) removeImage(oldPath);
    return {changed: true};
}
