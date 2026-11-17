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
 * Owns Drivers root, ride and passenger persistence plus transaction-scoped read evidence.
 * Shared ListService supplies membership mechanics, while this owner retains driver relationships,
 * passenger counts and its established item-lock boundary. Controllers coordinate admission, comparison
 * and receipts; the shared membership feature owns capacity and idempotency decisions outside DBAL.
 */

import type {DriversAssignmentAction, DriversSnapshotReader, DriversItemAssignee, EnrichedDriversItem, DriversItemPosition, DriversAssignedCount, DriversItemCountRow} from '../../../../types/server/DriversTypes';
import {Brackets, DeepPartial, EntityNotFoundError, Equal, type EntityManager} from 'typeorm';
import {assertListAssignmentRoot, deleteListMemberships, getLockedListAssignment} from './ListService';
import type {BasicEntityPropertyPatch} from '../../../../types/server/EntityTypes';

import {canonicalUuid, groupByUuid} from '../../../../common/lib/uuid';
import {generateUniqueId} from '../../lib/identity/generation';
import {AppDataSource} from '../dataSource';
import {DriversAssignment} from '../entities/drivers/DriversAssignment';
import {DriversItem} from '../entities/drivers/DriversItem';
import {DriversList} from '../entities/drivers/DriversList';

import * as entityAdminService from './EntityAdminService';
import { profileReference } from './UserService';
import { preparedRootReference } from './EntityLifecycleService';

/** Persist a controller-approved root through the supplied manager. Direct
 * creation retains its existing standalone write; v1 supplies its transaction. */
export async function createDriversList(
    ownerId: string,
    title: string,
    desc: string,
    eventId?: string,
    headerImg?: string | null,
    listId: string = generateUniqueId(),
    manager: EntityManager = AppDataSource.manager,
): Promise<string> {
    const repo = manager.getRepository(DriversList);
    const id = canonicalUuid(listId);

    // INSERT leaves duplicate primary-key rejection with the database.

    const creator: DeepPartial<DriversList> = {
        id,
        owner: {id: canonicalUuid(ownerId)},
        title,
        description: desc,
        headerImg,
    };
    if (eventId) creator.event = {id: canonicalUuid(eventId)};
    const list = repo.create(creator);
    await repo.insert(list);
    return id;
}

/** Persist the admitted root title through the default manager without changing membership or Event linkage. */
export async function updateDriversListTitle(listId: string, title: string): Promise<void> {
    await AppDataSource.getRepository(DriversList).update({id: canonicalUuid(listId)}, {title});
}

/** Delete the selected list on the feature operation's manager. */
export async function deleteDriversList(listId: string, manager: EntityManager = AppDataSource.manager): Promise<void> {
    await manager.getRepository(DriversList).delete({id: canonicalUuid(listId)});
}

/** Read the nullable root and parent through the default manager; callers select missing-row and admission outcomes. */
export async function getDriversListById(listId: string): Promise<DriversList | null> {
    return getDriversSnapshotRoot(AppDataSource.manager, listId);
}

/** Discover roots owned by this Profile; this narrow owner query does not include administered or participated lists. */
export async function getDriversListByProfileId(profileId: string): Promise<DriversList[]> {
    return await AppDataSource.getRepository(DriversList).find({where: {owner: {id: profileId}}});
}

/** Store the caller-selected description without applying form normalization or a permission decision. */
export async function updateDriversListDescription(listId: string, description: string): Promise<void> {
    await AppDataSource.getRepository(DriversList).update({id: canonicalUuid(listId)}, {description});
}

/** Persist the approved header reference; file lifecycle remains outside DBAL. */
export async function updateHeaderImage(listId: string, headerImg?: string | null, manager: EntityManager = AppDataSource.manager) {
    await manager.getRepository(DriversList).update(canonicalUuid(listId), {headerImg});
}

/** Discover roots using the shared owner/administrator predicate also used by personal visibility writes. */
export async function getManagedListsForProfile(profileId: string) {

    // Use the same ownership/administration predicate as personal visibility writes.
    return entityAdminService.createManagedEntityQuery(AppDataSource.getRepository(DriversList), 'drivers', profileId).getMany();
}

/** Resolve the shared driver-or-passenger participation query for overview discovery. */
export async function getDriversListByParticipant(profileId: string) {
    return getDriversParticipationQuery(profileId).getMany();
}

/**
 * A profile participates by offering a ride or holding a passenger assignment.
 * Both alternatives share this one predicate for overview discovery and personal
 * visibility admission. EXISTS preserves one list row even when both roles match.
 */
export function getDriversParticipationQuery(profileId: string, manager: EntityManager = AppDataSource.manager) {
    const query = manager.getRepository(DriversList).createQueryBuilder('list');
    if (!profileId) return query.where('0');

    // Both local roles share canonical Profile/root FKs and retain their distinct participation alternatives.
    const passenger = manager.getRepository(DriversAssignment).createQueryBuilder('ass')
        .select('1').where('ass.entity_id = list.id')
        .andWhere('ass.profile_id = :userId');
    const driver = manager.getRepository(DriversItem).createQueryBuilder('item')
        .select('1').where('item.entity_id = list.id')
        .andWhere('item.profile_id = :userId');
    return query
        .where(new Brackets(function participationRoles(query) {

            // Group the alternatives so callers can add a target/search predicate
            // without allowing the first role to bypass that additional scope.
            // Values remain bound parameters on the root; only ORM-built SQL is composed.
            query.where(`EXISTS (${passenger.getQuery()})`).orWhere(`EXISTS (${driver.getQuery()})`);
        })).setParameter('userId', canonicalUuid(profileId));
}

// Drivers Items

/** Persist an offered ride with its admitted driver profile. Both adapters use
 * this existing relationship write and preserve the controller's stored position. */
export async function createDriversItem(listId: string, profileId: string, item: Partial<DriversItem>, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(DriversItem);

    // Admit UUID roles explicitly; ordinary item fields retain their existing values.
    const list = await manager.getRepository(DriversList).findOneByOrFail({id: canonicalUuid(listId)});
    const entity = repo.create({...item, id: item.id === undefined ? generateUniqueId() : canonicalUuid(item.id),
        entity: list, profile: {id: canonicalUuid(profileId)}});

    // This is an offer-creation owner, including when its controller already allocated the candidate.
    // Preserve save's implicit transaction for INSERT/default hydration without an existing-row path.
    await repo.createQueryBuilder().insert().values(entity).useTransaction(true).execute();
}

/** Persist the supported sparse ride fields and return exact affected-row evidence.
 * Empty patches return false; lowering passenger capacity leaves existing assignments intact. */
export async function updateDriversItem(
    itemId: string,
    fields: Partial<Pick<DriversItem, 'title' | 'description' | 'maxAssignees' | 'pos'>>,
    manager: EntityManager = AppDataSource.manager,
): Promise<boolean> {

    // Preserve the original sparse field write and affected-row evidence. This
    // update never removes passengers when a new maximum is below occupancy.
    if (!Object.keys(fields).length) return false;

    const result = await manager.getRepository(DriversItem).update(
        {id: canonicalUuid(itemId)},
        fields
    );

    return result.affected === 1;
}

/** Remove the selected ride; database cascades remove its passenger assignments. */
export async function deleteDriversItem(itemId: string, manager: EntityManager = AppDataSource.manager): Promise<void> {
    await manager.getRepository(DriversItem).delete({id: canonicalUuid(itemId)});
}

/** Preserve the scoped per-row order writes. A versioned caller supplies
 * its transaction after reviewing the complete current order in the controller. */
export async function reorderDriversItems(listId: string, orders: Array<DriversItemPosition>, manager: EntityManager = AppDataSource.manager) {

    // Capture admitted UUIDs before dispatching the unchanged concurrent writes.
    orders = orders.map(order => ({...order, itemId: canonicalUuid(order.itemId)}));
    const repo = manager.getRepository(DriversItem);
    await Promise.all(
        orders.map((o) => repo.update({id: canonicalUuid(o.itemId), entity: preparedRootReference(listId)}, {pos: o.position}))
    );
}

/** Read the admitted physical list's rides and assignment IDs before projecting driver names and occupancy. */
export async function getDriversItems(listId: string): Promise<EnrichedDriversItem[]> {
    const repo = AppDataSource.getRepository(DriversItem);

    // Keep the existing relation-ID shape and the same canonical Root scope on both rides and occupancy loading.
    const entities = await repo.createQueryBuilder('item').setFindOptions({
        where: {entity: preparedRootReference(listId)}, relations: {profile: true}, order: {pos: 'ASC'},
    }).loadRelationIdAndMap('item.assignments', 'item.assignments', 'assignment', query =>
        query.andWhere({entity: preparedRootReference(listId)})).getMany();

    // `driversAssignments` is now an array of IDs — use its length
    return entities.map((item) => {
        const assignedCount = item.assignments?.length ?? 0;

        const driverName = item.profile?.name;

        return {
            ...item,
            assignedCount,
            driverName,
        };
    });
}

/** Preserve the enriched lookup and ORM missing-row diagnostic. Versioned
 * method baselines use the separate nullable snapshot evidence below. */
export async function getDriversItemById(itemId: string): Promise<EnrichedDriversItem> {
    const repo = AppDataSource.getRepository(DriversItem);

    // Driver identity comes from the profile relation; passenger occupancy comes
    // from persisted assignments, independently of the hidden historical title.
    const {entities, raw} = await repo
        .createQueryBuilder("pi")
        .leftJoinAndSelect("pi.profile", "p")
        .addSelect((qb) =>
            qb
                .select("COUNT(*)")
                .from("drivers_assignments", "da")
                .where('da.item_id = pi.id')
                .andWhere('da.entity_id = pi.entity_id')
            , "pi_assignedCount")
        .where({id: Equal(itemId)})
        .getRawAndEntities();

    if (entities.length === 0) {
        throw new EntityNotFoundError(DriversItem, `pi.id = ${itemId}`);
    }

    const item = entities[0] as DriversItem & DriversAssignedCount;
    item.assignedCount = raw[0] ? Number(raw[0].pi_assignedCount) : null;

    const assignedCount = item.assignedCount ?? 0;

    return {
        ...item,
        assignedCount,
        driverName: item.profile.name,
    };
}

/** Read passenger-assignment counts per ride without loading profile rows.
 * The projection preserves raw COUNT conversion and omits rides with no rows;
 * feature callers retain capacity and driver/passenger interpretation. */
export async function getDriversAssignmentCounts(
    listId: string
): Promise<Record<string, number>> {

    // Group only this list's stored assignment rows by their owning item.
    const rows = await AppDataSource.getRepository(DriversAssignment)
        .createQueryBuilder("da")
        .select("da.item_id", "itemId")
        .addSelect("COUNT(*)", "cnt")
        .setFindOptions({where: {entity: preparedRootReference(listId), item: {entity: preparedRootReference(listId)}}})
        .groupBy("da.item_id")
        .getRawMany<DriversItemCountRow>();

    // MariaDB returns COUNT as text; preserve the established numeric projection.
    return Object.fromEntries(rows.map(r => [r.itemId, Number(r.cnt)]));
}

/** Return stored order evidence without interpreting admission or driver identity. */
export async function getLastDriversItemNumber(listId: string, manager: EntityManager = AppDataSource.manager): Promise<number> {
    return (await manager.getRepository(DriversItem).maximum('pos', {entity: preparedRootReference(listId)})) ?? 0;
}

/**
 * Hold the item row while the admitted caller invokes shared membership policy. Assignment insertion
 * uses this lock, so its existing/count snapshot remains held through the transaction's writes.
 * Missing records remain nullable; the caller chooses the missing-item error.
 */
export async function withDriversAssignmentLock<T>(
    itemId: string, profileId: string,
    action: DriversAssignmentAction<T>,
): Promise<T> {

    /** Load current ride, personal membership and occupancy under the shared item lock before invoking feature policy. */
    async function readLocked(manager: EntityManager): Promise<T> {

        // Both adapters read capacity and personal membership under the same
        // existing item lock before their shared membership feature runs.
        const {item, existing, count} = await getLockedListAssignment('drivers', manager, itemId, profileId);
        return action(manager, item, existing, count);
    }
    return AppDataSource.transaction('READ COMMITTED', readLocked);
}

/** Delete all historical memberships for this profile/ride. Direct callers ignore
 * affected-row evidence; the versioned receipt uses it inside its locked snapshot. */
export async function unassignDriversItem(itemId: string, profileId: string, manager: EntityManager = AppDataSource.manager,
    item?: Pick<DriversItem, 'id' | 'entityId'>): Promise<number> {
    return deleteListMemberships('drivers', itemId, profileId, manager, item);
}

/** Read one assignment and its actual ride for the controller's root-scope check. */
export async function getDriversAssignmentById(assignId: number, manager: EntityManager = AppDataSource.manager) {
    const assignment = await manager.getRepository(DriversAssignment).findOne({
        where: {id: assignId},
        relations: {
            item: true
        }
    });
    assertListAssignmentRoot(assignment);
    return assignment;
}

/** Return this Profile's passenger ride IDs scoped to the selected list, retaining one entry per saved assignment. */
export async function getDriversAssignments(listId: string, profileId: string): Promise<string[]> {
    const rows = await AppDataSource.getRepository(DriversAssignment).find({
        where: {entity: preparedRootReference(listId), item: {entity: preparedRootReference(listId)},
            profile: profileReference(profileId)},
        relations: {
            item: true
        },   // this ensures `item` is joined
        select: {
            item: {id: true}   // only fetch the id of item
        }
    });
    return rows.map(r => r.item.id);
}

/** Group one list's assignment/profile display data by shared item UUID identity.
 * Preserve stored handles, profile references, names and row order for the admitted caller. */
export async function getDriversItemAssignees(listId: string): Promise<Record<string, DriversItemAssignee[]>> {

    // Keep the existing scoped query and relation loading before grouping its result.
    const rows = await AppDataSource.getRepository(DriversAssignment).find({
        where: {entity: preparedRootReference(listId), item: {entity: preparedRootReference(listId)}},
        relations: {
            profile: true,
            item: true
        },
    });

    // Merge UUID aliases before projection rather than overwriting an earlier bucket.
    const groups = groupByUuid(rows, row => row.item.id);
    return Object.fromEntries([...groups].map(([id, assignments]) => [id, assignments.map(assignment => ({
        id: assignment.id, profileId: assignment.profile.id, name: assignment.profile.name,
    }))]));
}

/** Delete an approved assignment handle through the existing simple operation. */
export async function deleteDriversAssignment(assignId: number, manager: EntityManager = AppDataSource.manager): Promise<void> {
    await manager.getRepository(DriversAssignment).delete({id: assignId});
}

/** Persist only the normalized fields supplied by the controller in its existing transaction. */
export async function updateDriversListProperties(id: string, patch: BasicEntityPropertyPatch, manager: EntityManager): Promise<void> {
    await manager.getRepository(DriversList).update(canonicalUuid(id), patch);
}

/** Read the current root and parent on the caller's snapshot connection. */
export async function getDriversSnapshotRoot(manager: EntityManager, id: string): Promise<DriversList | null> {
    return manager.getRepository(DriversList).findOne({where: {id: preparedRootReference(id)}, relations: {event: true}});
}

/** Read nullable item evidence for a method-only baseline. The enriched
 * lookup keeps its original ORM missing-row diagnostic and driver/count joins. */
export async function getDriversSnapshotItem(manager: EntityManager, itemId: string): Promise<DriversItem | null> {
    return manager.getRepository(DriversItem).findOneBy({id: itemId});
}

/** Keep displayed names, assignments and their permission evidence in one read
 * snapshot. This DBAL callback supplies evidence without choosing page admission. */
export async function withDriversReadSnapshot<T>(id: string, read: DriversSnapshotReader<T>): Promise<T> {

    /** Supply the nullable root and the same snapshot manager to the controller's delegated reads. */
    async function readSnapshot(manager: EntityManager): Promise<T> {

        // The root, its parent and all delegated reads share this connection.
        return read(manager, await getDriversSnapshotRoot(manager, id));
    }
    return AppDataSource.transaction('REPEATABLE READ', readSnapshot);
}

/** Read offered rides in their stored order with visible driver profiles. The
 * optional row locks retain a reviewed order until the caller's writes commit. */
export async function getDriversSnapshotItems(manager: EntityManager, listId: string, lockItems = false): Promise<DriversItem[]> {

    // Preserve the feature's stored position order; the joined profile is the
    // visible driver identity rather than the ride's historical hidden title.
    const items = await manager.getRepository(DriversItem).find({
        where: {entity: preparedRootReference(listId)}, relations: {profile: true},
        order: {pos: 'ASC'},
        ...(lockItems ? {lock: {mode: 'pessimistic_write' as const}} : {}),
    });
    return items;
}

/** Full detail additionally needs passenger names/counts. Method-only baselines
 * use the bounded root/item reads above without loading this assignment roster. */
export async function getDriversSnapshotRows(manager: EntityManager, listId: string) {

    // Minimal baselines omit this roster; only the admitted full view needs names.
    const items = await getDriversSnapshotItems(manager, listId);
    const assignments = await manager.getRepository(DriversAssignment).find({
        where: {entity: preparedRootReference(listId), item: {entity: preparedRootReference(listId)}}, relations: {profile: true}, order: {id: 'ASC'},
    });
    return {items, assignments};
}
