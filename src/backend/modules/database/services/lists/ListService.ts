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

/**
 * Owns shared native persistence mechanics and snapshot reads for Packing and Drivers.
 * Feature operations choose authority, capacity/idempotency decisions and response preparation; these
 * helpers only lock/query existing rows, validate physical relationship scope, insert/delete memberships
 * or hold the optional Event during creation. Preserve original root-only versus item-lock coordination,
 * READ COMMITTED transactions and the direct unlocked removal path. UUID comparison shares existing
 * identity/prepared-reference owners without rewriting stored FKs, loading unrelated Profiles or making
 * DBAL responsible for feature/HTTP rejections, archival policy or new permission authority.
 */

import type {ListType, ListRootAction, ListRootRows, ListItemRows, ListAssignmentRows, ListAssignmentSourceReference, ListItemRootReference} from '../../../../../types/server/ListTypes';

import type {EventStorageAction} from '../../../../../types/server/EventTypes';
import type {DatabaseTransactionEntry} from '../../../../../types/server/UtilTypes';
import type {EntityManager} from 'typeorm';

import {AppDataSource} from '../../dataSource';
import {PackingList} from '../../entities/packing/PackingList';
import {PackingItem} from '../../entities/packing/PackingItem';
import {PackingAssignment} from '../../entities/packing/PackingAssignment';
import {DriversList} from '../../entities/drivers/DriversList';
import {DriversItem} from '../../entities/drivers/DriversItem';
import {DriversAssignment} from '../../entities/drivers/DriversAssignment';
import {Event} from '../../entities/event/Event';
import {preparedRootReference} from '../EntityLifecycleService';
import {RootIdentityScopeError} from '../../errors';
import { profileReference } from '../UserService';
import {canonicalUuid, sameUuid} from '../../../../../common/lib/uuid';

const rootTargets = {packing: PackingList, drivers: DriversList};
const itemTargets = {packing: PackingItem, drivers: DriversItem};
const assignmentTargets = {packing: PackingAssignment, drivers: DriversAssignment};

/** Load the selected family's nullable root and Event using the caller's manager or the default connection. */
export async function getListSnapshotRoot<Type extends ListType>(type: Type, id: string,
    manager: EntityManager = AppDataSource.manager): Promise<ListRootRows[Type] | null> {
    const root = await manager.getRepository<PackingList | DriversList>(rootTargets[type])
        .findOne({where: {id: preparedRootReference(id)}, relations: {event: true}});
    return root as ListRootRows[Type] | null;
}

/** Read the selected list and its delegated evidence through one repeatable-read manager. */
export async function withListReadSnapshot<Type extends ListType, Result>(type: Type, id: string,
    read: ListRootAction<Type, Result>): Promise<Result> {

    /** Load the actual root before preparing the caller's result on the same connection. */
    async function readSnapshot(manager: EntityManager): Promise<Result> {
        return read(manager, await getListSnapshotRoot(type, id, manager));
    }

    return AppDataSource.transaction('REPEATABLE READ', readSnapshot);
}

/** Read the selected list's assignment roster with Profiles, scoped by both assignment and item parent. */
export async function getListSnapshotAssignments<Type extends ListType>(type: Type, manager: EntityManager,
    id: string): Promise<ListAssignmentRows[Type][]> {
    const assignments = await manager.getRepository<PackingAssignment | DriversAssignment>(assignmentTargets[type])
        .find({where: {entity: preparedRootReference(id), item: {entity: preparedRootReference(id)}}, relations: {profile: true}, order: {id: 'ASC'}});
    return assignments as ListAssignmentRows[Type][];
}

/**
 * Verify one loaded membership's raw Root FK against its already loaded item before a feature mutation.
 * A missing row or absent item relation is left for the caller's normal handling; a present item with
 * missing or unequal membership root identity raises RootIdentityScopeError. The comparison preserves
 * physical spelling and performs no lookup, delete or feature permission decision.
 */
export function assertListAssignmentRoot(row: PackingAssignment | DriversAssignment | null): void {

    // The item supplies the existing removal scope; trusting only its hydrated
    // relation would allow a malformed membership Root FK into that mutation.
    if (row?.item) assertAssignmentRootIdentity(row.entityId, row.item.entityId);
}

/**
 * Require a present stored assignment-root FK to match its actual item's root identity.
 * Hydrated legacy reads and minimal scalar discovery share this same mechanical check. It adds no
 * permission, row lookup, namespace scan or mutation; malformed/mismatched source remains a scope refusal.
 */
function assertAssignmentRootIdentity(entityId: string | null | undefined, itemEntityId: string | null | undefined): void {
    if (!entityId || !sameUuid(entityId, itemEntityId)) throw new RootIdentityScopeError();
}

/**
 * Run the supplied list-family operation on a READ COMMITTED transaction with its selected root exclusively locked.
 * Resolve id through the existing prepared reference and pass the loaded root or null plus manager to
 * the caller. The callback owns absence, business checks and writes; its result or failure determines
 * normal commit/rollback. This owner locks no parent and adds no independent admission or retry.
 */
export async function withListRootLock<Type extends ListType, Result>(type: Type, id: string,
    operation: ListRootAction<Type, Result>): Promise<Result> {

    /**
     * Load the enclosing family/root identity under a pessimistic write lock on the transaction manager.
     * Pass that actual row or null to the captured operation and preserve its awaited result/failure for
     * the outer transaction. No parent lock, fallback root, permission check or feature rejection is added.
     */
    async function readLocked(manager: EntityManager): Promise<Result> {

        // This lock covers only the selected root; the caller decides absence and writes.
        const root = await manager.getRepository<PackingList | DriversList>(rootTargets[type])
            .findOne({where: {id: preparedRootReference(id)}, lock: {mode: 'pessimistic_write'}});
        return operation(manager, root as ListRootRows[Type] | null);
    }
    return AppDataSource.transaction('READ COMMITTED', readLocked);
}

/**
 * Load the selected family/item under its existing exclusive lock and prepare membership/count evidence.
 * Use the actual item's stored parent plus item ID to scope both the optional Profile membership and
 * complete count. Missing item gives null membership and zero count; absent Profile skips only personal
 * lookup. Return the row, existing membership and count on the supplied manager, leaving capacity,
 * idempotency, parent lock ordering and feature failure selection to the caller.
 */
export async function getLockedListAssignment<Type extends ListType>(type: Type,
    manager: EntityManager, itemId: string, profileId?: string) {

    // Outer Packing/Drivers wrappers retain their different parent lock coordination.
    const item = await manager.getRepository<PackingItem | DriversItem>(itemTargets[type])
        .findOne({where: {id: itemId}, lock: {mode: 'pessimistic_write'}});
    const repository = manager.getRepository<PackingAssignment | DriversAssignment>(assignmentTargets[type]);

    // Capacity is scoped to the actual item's prepared Root reference; personal membership also uses
    // the existing Profile UUID-value predicate. The item relation keeps its native predicate.
    const scope = item ? {item: {id: item.id}, entity: preparedRootReference(item.entityId)} : null;
    const existing = scope && profileId ? await repository.findOneBy({...scope, profile: profileReference(profileId)}) : null;
    const count = scope ? await repository.countBy(scope) : 0;
    return {item: item as ListItemRows[Type] | null, existing: existing as ListAssignmentRows[Type] | null, count};
}

/**
 * Read one numeric assignment only within the requested real root and its item's matching root FK.
 * Prepared commands use this exact metadata-backed scope after current root admission. Return null
 * for absent/foreign handles; no namespace scan, target Profile facts, permission decision or lock
 * is introduced. Callers retain actual actor/root/item coordination and response privacy.
 */
export async function getListResourceAssignment<Type extends ListType>(type: Type, rootId: string, assignmentId: number,
    manager: EntityManager = AppDataSource.manager): Promise<ListAssignmentSourceReference | null> {
    const assignment = await manager.getRepository<PackingAssignment | DriversAssignment>(assignmentTargets[type])
        .createQueryBuilder('assignment').innerJoin('assignment.item', 'item')
        .select('assignment.id', 'id').addSelect('assignment.entity_id', 'entityId')
        .addSelect('assignment.item_id', 'itemId')
        .addSelect('item.id', 'joinedItemId').addSelect('item.entity_id', 'itemEntityId')
        .where({id: assignmentId, entity: preparedRootReference(rootId), item: {entity: preparedRootReference(rootId)}})
        .getRawOne<ListAssignmentSourceReference>();

    // Preserve the existing raw FK/item-root check without loading unrelated private item columns.
    if (assignment) assertAssignmentRootIdentity(assignment.entityId, assignment.itemEntityId);
    return assignment ?? null;
}

/**
 * Delete the supplied actor's memberships for one actual list item and return the native affected count.
 * An empty Profile ID or absent item returns zero. Reuse an optional held item, otherwise read only its
 * raw ID/Root FK without starting a transaction or taking a new root/Profile lock. Reject inconsistent
 * item identity or missing Root FK, then scope the DELETE by actual item, prepared parent and Profile
 * UUID value. Preserve historical duplicate removal and canonical references; no Profile lookup, capacity
 * decision or feature-level response is manufactured.
 */
export async function deleteListMemberships(type: ListType, itemId: string, profileId: string,
    manager: EntityManager = AppDataSource.manager, heldItem?: Pick<PackingItem, 'id' | 'entityId'>): Promise<number> {
    if (!profileId) return 0;

    // Items are never reparented by these owners. Reuse a versioned caller's
    // locked item; direct removal prepares only its existing raw FK with a plain
    // read, without requiring a Root/Profile owner or starting a transaction.
    const item = heldItem ?? await manager.getRepository<PackingItem | DriversItem>(itemTargets[type])
        .createQueryBuilder('membershipItem').select('membershipItem.id', 'id')
        .addSelect('membershipItem.entity_id', 'entityId').where({id: itemId})
        .getRawOne<ListItemRootReference>();
    if (!item) return 0;
    if (!sameUuid(item.id, itemId) || !item.entityId) throw new RootIdentityScopeError();

    // The final DELETE compares the actor's UUID value and the item's parent.
    // It needs no Profile lookup or source-locking subquery.
    const profile = profileReference(profileId);
    const result = await manager.getRepository<PackingAssignment | DriversAssignment>(assignmentTargets[type]).delete({
        item: {id: item.id}, profile, entity: preparedRootReference(item.entityId),
    });
    return result.affected ?? 0;
}

/**
 * Insert the caller-approved item/Profile membership using the supplied manager or default application manager.
 * Load the actual item's parent through the original findOneByOrFail, then create/save the same item,
 * Profile and Root tuple through the family repository. Native missing-row/FK/constraint errors remain
 * unchanged. This helper acquires no independent transaction or permission/capacity check; callers hold
 * the appropriate assignment lock and decide whether insertion is valid.
 */
export async function insertListAssignment(type: ListType, itemId: string, profileId: string,
    manager: EntityManager = AppDataSource.manager): Promise<void> {

    // Admit both external UUIDs before loading or persisting the relation tuple.
    // TypeORM's relation grouping requires identical canonical string spelling.
    const canonicalItemId = canonicalUuid(itemId);
    const canonicalProfileId = canonicalUuid(profileId);

    // Resolve the original parent FK before creating this assignment's unchanged tuple.
    const item = await manager.getRepository<PackingItem | DriversItem>(itemTargets[type]).findOneByOrFail({id: canonicalItemId});
    const repository = manager.getRepository<PackingAssignment | DriversAssignment>(assignmentTargets[type]);
    await repository.save(repository.create({item: {id: canonicalItemId}, profile: {id: canonicalProfileId}, entity: {id: item.entityId}}));
}

/**
 * Run the supplied root/default/receipt creation operation within one READ COMMITTED transaction.
 * When eventId is present, exclusively lock that prepared Event reference first; otherwise pass null.
 * The caller decides absent-parent/link admission and performs all creation/preparation before commit.
 * Return its result or propagate its failure for rollback, without adding defaults, creating a Profile
 * or choosing a feature-specific response inside DBAL.
 */
export async function withListCreationTransaction<Result>(eventId: string | null,
    operation: EventStorageAction<Result>, enterTransaction?: DatabaseTransactionEntry<Result>): Promise<Result> {

    /**
     * Acquire the enclosing optional Event lock before invoking the captured creation operation on manager.
     * Pass the actual Event or null unchanged so feature admission owns missing/destination decisions and
     * new rows use its physical key. Preserve the caller's result/failure inside the outer transaction;
     * this callback creates no root, applies no permission defaults and starts no nested transaction.
     */
    async function createLocked(manager: EntityManager): Promise<Result> {

        /** Continue the original Event-before-creation sequence after optional caller-owned identity admission. */
        async function acquireRootLocks(): Promise<Result> {
            const event = eventId ? await manager.getRepository(Event)
                .findOne({where: {id: preparedRootReference(eventId)}, lock: {mode: 'pessimistic_write'}}) : null;
            return operation(manager, event);
        }

        // Normalized callers enter Session/Profile coordination before the Event.
        // Existing two-argument callers retain their original lock/transaction order.
        return enterTransaction ? enterTransaction(manager, acquireRootLocks) : acquireRootLocks();
    }
    return AppDataSource.transaction('READ COMMITTED', createLocked);
}
