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

import type {EntityManager} from 'typeorm';
import type {ListPersistenceType, ListRootRows, ListItemRows, ListAssignmentRows} from '../../../../types/ListPersistenceTypes';
import {AppDataSource} from '../dataSource';
import {PackingList} from '../entities/packing/PackingList';
import {PackingItem} from '../entities/packing/PackingItem';
import {PackingAssignment} from '../entities/packing/PackingAssignment';
import {DriversList} from '../entities/drivers/DriversList';
import {DriversItem} from '../entities/drivers/DriversItem';
import {DriversAssignment} from '../entities/drivers/DriversAssignment';
import {Event} from '../entities/event/Event';
import {lockResolvedRootIdentity, preparedRootReference, RootIdentityScopeError} from './EntityLifecycleService';
import {prepareProfileReference, profileReference} from './UserService';
import {sameUuid} from '../../lib/util';

const rootTargets = {packing: PackingList, drivers: DriversList};
const itemTargets = {packing: PackingItem, drivers: DriversItem};
const assignmentTargets = {packing: PackingAssignment, drivers: DriversAssignment};

/** Refuse a selected membership whose raw Root FK disagrees with its already-loaded item. */
export function assertListAssignmentRoot(row: PackingAssignment | DriversAssignment | null): void {
    // The item supplies the existing removal scope; trusting only its hydrated
    // relation would allow a malformed membership Root FK into that mutation.
    if (row?.item && (!row.entityId || !sameUuid(row.entityId, row.item.entityId))) throw new RootIdentityScopeError();
}

/** Keep the original root-only lock and READ COMMITTED transaction around the caller's operation. */
export async function withListRootLock<Type extends ListPersistenceType, Result>(type: Type, id: string,
    operation: (manager: EntityManager, root: ListRootRows[Type] | null) => Promise<Result>): Promise<Result> {
    async function readLocked(manager: EntityManager): Promise<Result> {
        // This lock covers only the selected root; the caller decides absence and writes.
        const physical = await lockResolvedRootIdentity(manager, {type, id});
        const root = physical ? await manager.getRepository<PackingList | DriversList>(rootTargets[type])
            .findOne({where: {id: physical}, lock: {mode: 'pessimistic_write'}}) : null;
        return operation(manager, root as ListRootRows[Type] | null);
    }
    return AppDataSource.transaction('READ COMMITTED', readLocked);
}

/** Read capacity and personal membership under the existing exclusive item lock without deciding policy. */
export async function getLockedListAssignment<Type extends ListPersistenceType>(type: Type,
    manager: EntityManager, itemId: string, profileId?: string) {
    // Outer Packing/Drivers wrappers retain their different parent lock coordination.
    const item = await manager.getRepository<PackingItem | DriversItem>(itemTargets[type])
        .findOne({where: {id: itemId}, lock: {mode: 'pessimistic_write'}});
    const repository = manager.getRepository<PackingAssignment | DriversAssignment>(assignmentTargets[type]);
    // Capacity and idempotency use the selected item's actual stored parent.
    // Collation-expanded assignment FKs cannot consume capacity or authorize a retry.
    const scope = item ? {item: {id: item.id}, entity: preparedRootReference(item.entityId)} : null;
    const existing = scope && profileId ? await repository.findOneBy({...scope, profile: profileReference(manager, profileId)}) : null;
    const count = scope ? await repository.countBy(scope) : 0;
    return {item: item as ListItemRows[Type] | null, existing: existing as ListAssignmentRows[Type] | null, count};
}

/** Remove the selected actor's memberships with the original unlocked DELETE and prepared raw item scope. */
export async function deleteListMemberships(type: ListPersistenceType, itemId: string, profileId: string,
    manager: EntityManager = AppDataSource.manager, heldItem?: Pick<PackingItem, 'id' | 'entityId'>): Promise<number> {
    if (!profileId) return 0;
    // Items are never reparented by these owners. Reuse a versioned caller's
    // locked item; direct removal prepares only its existing raw FK with a plain
    // read, without requiring a Root/Profile owner or starting a transaction.
    const item = heldItem ?? await manager.getRepository<PackingItem | DriversItem>(itemTargets[type])
        .createQueryBuilder('membershipItem').select('membershipItem.id', 'id')
        .addSelect('membershipItem.entity_id', 'entityId').where({id: itemId})
        .getRawOne<{id: string; entityId: string}>();
    if (!item) return 0;
    if (!sameUuid(item.id, itemId) || !item.entityId) throw new RootIdentityScopeError();

    // Keep all final current predicates, including actor and Root. A Profile
    // transfer between preparation and DELETE must not select a different actor.
    // Ordinary case preparation promises no serialized UUID namespace, and no
    // subquery in this DML may introduce implicit item/Profile source locks.
    const profile = await prepareProfileReference(manager, profileId);
    const result = await manager.getRepository<PackingAssignment | DriversAssignment>(assignmentTargets[type]).delete({
        item: {id: item.id}, profile, entity: preparedRootReference(item.entityId),
    });
    return result.affected ?? 0;
}

/** Insert the controller-approved relationship and retain native missing-row/constraint diagnostics. */
export async function insertListAssignment(type: ListPersistenceType, itemId: string, profileId: string,
    manager: EntityManager = AppDataSource.manager): Promise<void> {
    // Resolve the original parent FK before creating this assignment's unchanged tuple.
    const item = await manager.getRepository<PackingItem | DriversItem>(itemTargets[type]).findOneByOrFail({id: itemId});
    const repository = manager.getRepository<PackingAssignment | DriversAssignment>(assignmentTargets[type]);
    await repository.save(repository.create({item: {id: itemId}, profile: {id: profileId}, entity: {id: item.entityId}}));
}

/** Hold the selected parent through the existing creation/default/receipt operation; standalone remains nullable. */
export async function withListCreationTransaction<Result>(eventId: string | null,
    operation: (manager: EntityManager, event: Event | null) => Promise<Result>): Promise<Result> {
    async function createLocked(manager: EntityManager): Promise<Result> {
        // Take the same optional parent lock before invoking any caller-owned creation.
        const physical = eventId ? await lockResolvedRootIdentity(manager, {type: 'event', id: eventId}) : null;
        const event = physical ? await manager.getRepository(Event)
            .findOne({where: {id: physical}, lock: {mode: 'pessimistic_write'}}) : null;
        return operation(manager, event);
    }
    return AppDataSource.transaction('READ COMMITTED', createLocked);
}
