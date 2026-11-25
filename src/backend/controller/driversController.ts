/**
 * Coordinates Drivers transport adapters with shared list read, metadata, membership and command owners.
 * Drivers-specific hooks retain offered-ride identity, driver labels and passenger presentation. Page
 * snapshots and locked commands obtain their own current authority; independent editor grants do not
 * imply detail admission. Shared Event/lifecycle/image owners retain relinking, cleanup and file effects,
 * while DBAL receives admitted fields and the existing transaction manager.
 */

import type {MutationResultContract} from '../../types/shared/ApiSchemas';
import type {ApiCommandPreparation} from '../../types/shared/ApiTypes';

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

import type {PermissionCleanupAdmission, SessionLike} from '../../types/server/PermissionTypes';
import type {DriversItemPosition} from '../../types/server/DriversTypes';
import {applyListItemPatch, createListItem} from '../modules/lists/management/items';
import {withListRootLock} from '../modules/database/services/ListService';
import {applyListMembership} from '../modules/lists/membership';
import {saveListMetadata} from '../modules/lists/metadata';
import {normalizeBasicProperties} from './entity/properties';


import {hasAccountProfile} from './userController';
import {Request} from 'express';
import type {EntityManager} from 'typeorm';

import Joi from 'joi';
import {DriversItem} from '../modules/database/entities/drivers/DriversItem';
import {DriversList} from '../modules/database/entities/drivers/DriversList';

import * as driverService from '../modules/database/services/DriverService';
import {deleteRootWithPermissionState} from '../modules/permissions/management/cleanup';

import {ApiProblem} from '../modules/api/errors';
import {requireApiProfileId} from '../modules/api/session';
import {APIError} from '../modules/lib/errors';
import {ValidationError} from '../modules/lib/errors';
import {removeImage} from '../modules/lib/files/fileCommons';
import {sameUuid} from '../../common/lib/uuid';

// Template constant for create errors
const CREATE_TEMPLATE = 'drivers/drivers-create';

/** Decode Drivers creation with the existing optional parent, description and field defaults. */
export function preprocessCreate(body: any): Partial<DriversList> {

    // Preserve form coercion and validation before selecting only the supported root fields.
    const schema = Joi.object({
        title: Joi.string().required(),
        description: Joi.string().allow('').optional(),
        event_id: Joi.string().uuid().allow('').optional(),
    });

    const {error, value} = schema.validate(
        {
            title: body.title,
            description: body.description,
            event_id: body.event_id
        },
        {abortEarly: false, allowUnknown: true}
    );
    if (error) {
        const msg = error.details.map((d: any) => d.message).join(', ');
        throw new ValidationError(CREATE_TEMPLATE, msg, {body});
    }

    return {
        title: value.title,
        description: value.description || null,
        eventId: value.event_id || null,
    };
}

/** Persist the admitted root through the existing DBAL. The creation command
 * supplies its transaction and writes defaults before preparing its response. */
export async function createEntity(
    ownerId: string,
    listData: Partial<DriversList>,
    manager?: EntityManager,
    rootId?: string,
) {
    return await driverService.createDriversList(
        ownerId,
        listData.title!,
        listData.description!,
        listData.eventId,
        listData.headerImg,
        rootId, manager,
    );
}

/** Delete through the common permission-cleanup boundary after current owner and optional parent-scope admission.
 * Return the current stored header for postcommit cleanup; an existing manager keeps the caller's transaction. */
export async function deleteEntity(list: Pick<DriversList, 'id'>, session: SessionLike, manager?: EntityManager,
    validateScope?: PermissionCleanupAdmission) {
    return deleteRootWithPermissionState({type: 'drivers', id: list.id},
        async function removeStoredList(transaction, current) {

            // Event-hosted callers enter this hook directly. Return the file
            // selected from the same current row for their postcommit cleanup.
            const stored = requireList(await driverService.getDriversSnapshotRoot(transaction, current.id));
            await driverService.deleteDriversList(current.id, transaction);
            return stored.headerImg ?? undefined;
        }, manager,
        async function admitCurrentList(transaction, current) {
            if (!sameUuid(session.profile?.id, current.ownerId)) throw new ApiProblem('FORBIDDEN');
            await validateScope?.(transaction, current);
        });
}

// ---------- API ----------
// Direct adapters retain their form-shaped inputs and feedback before the shared versioned operations below.

/** Normalize a direct description draft and retain its captured Event context in the shared metadata command. */
export async function updateDescription(id: string, body: any, expectedEventId?: string | null) {
    await saveListMetadata('drivers', id, normalizeBasicProperties({description: body.description}), {kind: 'direct', expectedEventId});
    return 'Description updated';
}

/** Persist the caller-selected order and retain direct partial-order behavior; reviewed versioned callers supply their manager. */
export async function reorderItems(id: string, order: Array<DriversItemPosition>, manager?: EntityManager) {
    await driverService.reorderDriversItems(id, order, manager);
    return 'Order saved';
}

/** Decode Quick Add's original defaults, numeric fallback and diagnostics;
 * the admitted profile and stored position reach the shared offer creator. */
export async function quickAddItem(list: DriversList, body: any, session: Request['session']) {
    const {title = '', description = '', maxAssignees = '1'} = body;
    if (!title) throw new APIError('Title required', body, 400);

    // Preserve operation ordering: read the position before its original profile
    // diagnostic, then share construction/persistence with the versioned adapter.
    const last = Number(await driverService.getLastDriversItemNumber(list.id)) || 0;
    if (!session.profile) throw new APIError('Not logged in', body, 400);
    await createListItem('drivers', list.id, {title, description, maxAssignees: Number(maxAssignees) || 1}, session.profile.id,
        {transport: 'direct', position: last + 1});

    return 'Item added';
}

/** Forward the direct description draft to shared sparse persistence, preserving its vanished-row diagnostic. */
export async function updateItemDescription(itemId: string, body: any) {
    await applyListItemPatch('drivers', itemId, {description: body.description}, {kind: 'direct', body});
    return 'Description updated';
}

/** Direct attribute edits retain their raw scalar and allowlist. The common
 * sparse write preserves passengers and the original vanished-row diagnostic. */
export async function updateItemAttr(itemId: string, body: any) {
    const {field, value} = body;
    const allowed: any = {title: 1, description: 1, maxAssignees: 1};

    // Allow only the shared method's three columns before forwarding any value.
    if (!allowed[field]) throw new APIError('Invalid field', body, 400);

    await applyListItemPatch('drivers', itemId, {[field]: value}, {kind: 'direct', body});
    return 'Item updated';
}

/** Delete an admitted ride through its DBAL, retaining passenger cascades and the selected transaction. */
export async function deleteItem(itemId: string, manager?: EntityManager) {
    await driverService.deleteDriversItem(itemId, manager);
    return 'Item deleted';
}

/** Select the feature's shared membership owners for the direct operation adapters.
 * The mapping exposes body-shaped operations with explicit profile and ride identifiers. */
export function getAssignmentAccessMapping() {

    // Both transports retain the same capacity/idempotency policy; only direct
    // removal preserves the original unlocked deletion and feedback adapter.
    return {
        assign: (body: any, profileId: string) => assignItem(body.itemId, profileId),
        unassign: unassignItem,
    };
}

/** Direct removal retains its original unlocked desired-membership deletion. */
async function unassignItem(body: any, profileId: string): Promise<void> {
    await applyListMembership('drivers', body.itemId, profileId, false);
}

/**
 * Admit the direct item before its shared feature operation checks the locked snapshot:
 * absence is a 404, an existing assignment is an idempotent retry, then capacity constrains
 * a new assignment. The DBAL keeps the item lock until the approved insertion commits.
 */
async function assignItem(itemId: string, profileId: string): Promise<void> {
    await driverService.withDriversAssignmentLock(itemId, profileId, async function assignLocked(manager, item, existing, count) {
        if (!item) throw new APIError('Drivers item not found', {itemId}, 404);
        await applyListMembership('drivers', itemId, profileId, true, {manager, item, existing, count});
    });
}

/** Interpret nullable DB evidence here, keeping missing-resource policy outside the DBAL. */
function requireList(list: DriversList | null): DriversList {
    if (!list) throw new ApiProblem('NOT_FOUND');
    return list;
}

/** Creation POST requires an account, including when a public/guest duplicate GET supplied its draft. */
export function requireDriversCreation(session: SessionLike): void {
    requireApiProfileId(session);
    if (!hasAccountProfile(session)) throw new ApiProblem('FORBIDDEN');
}

/** Hard-delete the current owned list through root locking and shared permission cleanup, then retire its stored image.
 * Optional Event scope is rechecked under the lock; archive/restore remains a separate lifecycle command. */
export async function deleteDriversList(id: string, session: SessionLike, expectedEventId?: string,
    prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    requireApiProfileId(session);
    const oldPath = await withListRootLock('drivers', id, async function removeList(manager, row) {
        const list = requireList(row);

        // An Event-hosted command must still address this parent when the existing
        // root lock is acquired. Ordinary Drivers deletion has no parent condition.
        if (expectedEventId !== undefined && list.eventId !== expectedEventId) throw new ApiProblem('ENTITY_CONTEXT_CHANGED');

        // Check the locked current owner, independently of account-only creation admission
        // and administrator grants. Profile ownership also includes an established guest.
        if (!sameUuid(session.profile?.id, list.ownerId)) throw new ApiProblem('FORBIDDEN');
        await deleteEntity(list, session, manager);
        prepare?.({changed: true});
        return list.headerImg;
    });
    if (oldPath) removeImage(oldPath);
    return {changed: true};
}
