/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at http://www.apache.org/licenses/LICENSE-2.0
 */

import {EntityManager, EntityTarget, Equal, In, IsNull, LessThanOrEqual, MoreThan, Repository, type ObjectLiteral, type SelectQueryBuilder} from 'typeorm';
import type {ArchiveMetadataPatch, ArchiveReference, ArchiveSnapshotEntry, ArchiveTarget, LockedArchiveContext, LockedEventChildOperation, LockedRootOperation} from '../../../../types/ArchiveTypes';
import type {EntityType} from '../../../../types/UtilTypes';
import {archiveKey} from '../../archive/policy';
import {isUuidIdentity, sameUuid, uuidKey} from '../../lib/util';
import {AppDataSource} from '../dataSource';
import {BaseEntity} from '../entities/abstract/BaseEntity';
import {ActivityPlan} from '../entities/activity/ActivityPlan';
import {DriversList} from '../entities/drivers/DriversList';
import {Event} from '../entities/event/Event';
import {PackingList} from '../entities/packing/PackingList';
import {Survey} from '../entities/surveys/Survey';

// This is the archive service's closed list of overview roots. The descriptor
// records schema differences once: only linked roots have event_id, and only dated
// roots have end_date/auto_archive_paused. Callers pass a type instead of choosing
// tables or reproducing those differences. Domain deletion adapters use this same root owner.
const roots: Record<EntityType, {entity: EntityTarget<BaseEntity>; linked: boolean; dated: boolean}> = {
    event: {entity: Event, linked: false, dated: true},
    activity: {entity: ActivityPlan, linked: true, dated: true},
    packing: {entity: PackingList, linked: true, dated: false},
    drivers: {entity: DriversList, linked: true, dated: false},
    survey: {entity: Survey, linked: false, dated: false},
};

// Bound the automatic sweep's memory use and query size without loading full entities.
const BATCH_SIZE = 200;

/** The type is already validated by the controller; this lookup only maps schema metadata. */
function getRootDescriptor(type: EntityType) {
    return roots[type];
}

/** Share repository selection with the existing profile-overview membership queries. */
export function getRootRepository(manager: EntityManager, type: EntityType): Repository<BaseEntity> {
    return manager.getRepository(getRootDescriptor(type).entity);
}

/** Resolve the actual source-owned Event relationship for shared lifecycle reads and writes. */
export function getRootEventColumn(manager: EntityManager, type: EntityType): string | null {
    // Read the same source-owned relationship used by updateEventAssociation. An
    // unrelated Event FK must not silently replace that relationship.
    const relation = getRootRepository(manager, type).metadata.findRelationWithPropertyPath('event');
    if (!relation) return null;
    if (relation.inverseEntityMetadata.target !== Event || relation.joinColumns.length !== 1) {
        throw new Error('Unsupported root Event relationship metadata');
    }
    return relation.joinColumns[0]!.databaseName;
}

/**
 * Add the lifecycle inputs used by bounded overview queries before their LIMIT.
 * Only this service knows which root tables can inherit an event's state. The
 * profile service composes placement with its private preference, while this
 * projection is the SQL counterpart of isEffectivelyArchived. Integration cases
 * compare both paths so pagination cannot silently introduce a different policy.
 */
export function addOverviewArchiveProjection<T extends ObjectLiteral>(query: SelectQueryBuilder<T>, type: EntityType): void {
    const descriptor = getRootDescriptor(type);
    const alias = query.alias;
    if (descriptor.linked) {
        query.leftJoin(Event, 'overviewArchiveParent', `${alias}.event_id = overviewArchiveParent.id`)
            // UUID-only intermediate identities use one byte per character. The
            // stored column and indexed relationship remain unchanged.
            .addSelect(`CONVERT(${alias}.event_id USING ascii)`, 'eventId')
            .addSelect(`(${alias}.archived_at IS NOT NULL OR overviewArchiveParent.archived_at IS NOT NULL)`, 'effectiveArchived');
    } else {
        query.addSelect('NULL', 'eventId')
            .addSelect(`(${alias}.archived_at IS NOT NULL)`, 'effectiveArchived');
    }
}

function archiveTargetQuery(manager: EntityManager, type: EntityType) {
    const descriptor = getRootDescriptor(type);
    // Normalize every root to one small raw-row shape. SQL aliases are intentional:
    // getRawMany does not hydrate entity properties or follow TypeORM relations.
    // NULL/0 stand in for columns that do not exist on undated or unlinked roots.
    return getRootRepository(manager, type).createQueryBuilder('root')
        .select('root.id', 'id')
        .addSelect('root.owner_id', 'ownerId')
        .addSelect('root.archived_at', 'archivedAt')
        .addSelect(descriptor.linked ? 'root.event_id' : 'NULL', 'eventId')
        .addSelect(descriptor.dated ? 'root.auto_archive_paused' : '0', 'autoArchivePaused')
        .addSelect(descriptor.dated ? 'root.end_date' : 'NULL', 'endDate');
}

async function loadArchiveTargets(manager: EntityManager, type: EntityType, ids: string[]): Promise<ArchiveTarget[]> {
    // Apart from avoiding a query, this prevents generating an invalid IN () clause
    // when no additional event parents need to be loaded.
    if (!ids.length) {
        return [];
    }
    return archiveTargetQuery(manager, type)
        .where({id: In(ids)})
        .getRawMany<ArchiveTarget>();
}

export async function lockTarget(manager: EntityManager, ref: ArchiveReference): Promise<ArchiveTarget | null> {
    // Called only inside a transaction. The row lock lasts through its write/commit;
    // ordinary UPDATE and DELETE statements on this root must wait for it as well.
    const target = await archiveTargetQuery(manager, ref.type)
        .where({id: Equal(ref.id)})
        .setLock('pessimistic_write')
        .getRawOne<ArchiveTarget>();
    return target ?? null;
}

/**
 * Open one transaction and load a stable root/parent snapshot without interpreting it.
 * Discovery happens before any child lock. Existing and requested parents are then locked
 * in ascending ID order before the root, matching every lifecycle/association writer.
 *
 * The callback receives nullable reads and the discovered relationship so its controller
 * can distinguish deletion, a concurrent relink, and missing destinations. Throwing there
 * rolls back the transaction; this DBAL never chooses a status code or an allowed action.
 */
export async function withLockedArchiveTarget<T>(
    ref: ArchiveReference,
    action: (manager: EntityManager, context: LockedArchiveContext) => Promise<T>,
    additionalEventIds: string[] = [],
    enterTransaction?: (manager: EntityManager, acquireRootLocks: () => Promise<T>) => Promise<T>,
): Promise<T> {
    /** Discover parents, lock them deterministically, then pass the locked root to policy. */
    async function lockAndRun(manager: EntityManager): Promise<T> {
        // Parent discovery precedes every write lock. Re-reading the root afterward
        // exposes a concurrent relink to the controller through initialEventId.
        const [initial] = await loadArchiveTargets(manager, ref.type, [ref.id]);
        const parentIds = new Set(additionalEventIds.map(uuidKey));
        if (initial?.eventId) parentIds.add(uuidKey(initial.eventId));
        const parents = new Map<string, ArchiveTarget>();
        for (const id of [...parentIds].sort()) {
            const parent = await lockTarget(manager, {type: 'event', id});
            if (parent) parents.set(uuidKey(parent.id), parent);
        }
        const root = await lockTarget(manager, ref);
        return action(manager, {initialEventId: initial?.eventId, root, parents});
    }
    /** Keep optional existing admission/reference coordination before all source row locks on this connection. */
    async function enter(manager: EntityManager): Promise<T> {
        // The transaction is fresh here; no supplied manager can retrofit this phase
        // after resource/FK writes. The wrapper retains its real locks through the callback.
        return enterTransaction ? enterTransaction(manager, () => lockAndRun(manager)) : lockAndRun(manager);
    }
    // Locking reads after a wait must see the committed relationship, not discovery's snapshot.
    return AppDataSource.transaction('READ COMMITTED', enter);
}

/** Persist controller-normalized lifecycle columns on the caller's locked transaction. */
export async function updateLifecycleMetadata(manager: EntityManager, ref: ArchiveReference, patch: ArchiveMetadataPatch): Promise<void> {
    await getRootRepository(manager, ref.type).update(ref.id, patch);
}

/** Persist only the actual relationship on the caller's transaction; the feature owns its consequences. */
export async function updateEventAssociation(manager: EntityManager, ref: ArchiveReference, eventId: string | null): Promise<void> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Relationship persistence requires an active transaction');
    if (!ref || !Object.hasOwn(roots, ref.type) || !isUuidIdentity(ref.id) || (eventId !== null && !isUuidIdentity(eventId))) {
        throw new TypeError('Complete source and destination identities are required');
    }
    const column = getRootEventColumn(manager, ref.type);
    if (!column) throw new Error('Resource has no Event relationship');
    const current = await getRootRepository(manager, ref.type).createQueryBuilder('root')
        .select(`root.${column}`, 'eventId').where({id: Equal(ref.id)}).setLock('pessimistic_write')
        .getRawOne<{eventId: string | null}>();
    if (!current) throw new Error('Relationship root does not exist');
    // Preserve an unchanged relationship even for direct DBAL callers.
    if (current.eventId === eventId || sameUuid(current.eventId, eventId)) return;
    await manager.createQueryBuilder().relation(getRootDescriptor(ref.type).entity, 'event').of(ref.id).set(eventId);
}

/** Visit child discovery and current locked facts while the caller retains the Event lock. */
export async function forEachLockedEventChild(manager: EntityManager, eventId: string, operation: LockedEventChildOperation): Promise<void> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Child locking requires an active transaction');
    // The existing root owner and real relationship metadata determine physical
    // child tables. Features interpret the current facts after each primary-row lock.
    for (const type of (Object.keys(roots) as EntityType[]).sort()) {
        const repository = getRootRepository(manager, type);
        const eventColumn = getRootEventColumn(manager, type);
        if (!eventColumn) continue;
        let previous: string | undefined;
        while (true) {
            const query = repository.createQueryBuilder('child').select('child.id', 'id')
                .where(`child.${manager.connection.driver.escape(eventColumn)} = :eventId`, {eventId})
                .orderBy('child.id', 'ASC').limit(BATCH_SIZE);
            if (previous) query.andWhere({id: MoreThan(previous)});
            const children = await query.getRawMany<{id: string}>();
            if (!children.length) break;

            // Retain each primary-row lock through the caller's transaction. Discovery
            // alone does not establish that the child still has the same parent.
            for (const child of children) {
                const reference = {type, id: child.id};
                const current = await lockTarget(manager, reference);
                await operation(manager, reference, current);
            }
            previous = children.at(-1)!.id;
        }
    }
}

/** Retain a current root or its exact-PK absence on one short repeatable-read transaction. */
export async function withLockedRootReference<Result>(ref: ArchiveReference, operation: LockedRootOperation<Result>): Promise<Result> {
    if (!ref || !Object.hasOwn(roots, ref.type) || !isUuidIdentity(ref.id)) throw new TypeError('An exact root identity is required');
    /** REPEATABLE READ also fences a missing PK until the feature finishes its operation. */
    async function readLocked(manager: EntityManager): Promise<Result> {
        return operation(manager, await lockTarget(manager, ref));
    }
    return AppDataSource.transaction('REPEATABLE READ', readLocked);
}

/**
 * Resolve each requested root once, including events absent from the user's overview.
 * All reads use one snapshot: an event and its children must never show opposite
 * lifecycle states because the event changed between separate queries.
 */
export async function getArchiveSnapshot(refs: ArchiveReference[], manager?: EntityManager): Promise<Map<string, ArchiveSnapshotEntry>> {
    if (!refs.length) {
        return new Map();
    }

    /** Read deduplicated roots and governing parents on one manager, then pair
     * their stored lifecycle metadata without deciding visibility or permission. */
    async function readSnapshot(manager: EntityManager): Promise<Map<string, ArchiveSnapshotEntry>> {
        // Phase 1: group and deduplicate overview references so repeated cards in
        // administration/participation require only one metadata read per root.
        const idsByType = new Map<EntityType, Set<string>>();
        for (const ref of refs) {
            let ids = idsByType.get(ref.type);
            if (!ids) {
                ids = new Set();
                idsByType.set(ref.type, ids);
            }
            ids.add(ref.id);
        }

        const targets = new Map<string, {ref: ArchiveReference; root: ArchiveTarget}>();
        // Phase 2: read each entity table once. The composite key keeps different
        // root types distinct without exposing their persistence model to callers.
        for (const [type, ids] of idsByType) {
            const rows = await loadArchiveTargets(manager, type, Array.from(ids));
            for (const root of rows) {
                const ref = {type, id: root.id};
                targets.set(archiveKey(ref), {ref, root});
            }
        }

        const missingParentIds = new Set<string>();
        // Phase 3: add governing events absent from the requested overview. A user
        // can participate in a child without having a separate card for its event.
        // These event rows are lifecycle inputs, not permission to display a new card.
        for (const {root} of targets.values()) {
            if (root.eventId && !targets.has(archiveKey({type: 'event', id: root.eventId}))) {
                missingParentIds.add(root.eventId);
            }
        }
        const parents = await loadArchiveTargets(manager, 'event', Array.from(missingParentIds));
        for (const root of parents) {
            const ref: ArchiveReference = {type: 'event', id: root.id};
            targets.set(archiveKey(ref), {ref, root});
        }

        const states = new Map<string, ArchiveSnapshotEntry>();
        // Phase 4: pair raw roots with their parent rows in the completed snapshot. Resolve
        // relationships only after every parent is available, independent of input order.
        for (const [key, {ref, root}] of targets) {
            let parent: ArchiveTarget | null = null;
            if (root.eventId) {
                parent = targets.get(archiveKey({type: 'event', id: root.eventId}))?.root ?? null;
            }
            states.set(key, {reference: ref, root, parent});
        }
        return states;
    }

    // An overview already owns the read snapshot used for membership, counts and
    // pagination. Reuse it so its cards cannot acquire a different archive state
    // between selection and presentation. Ordinary callers still get one snapshot.
    return manager ? readSnapshot(manager) : AppDataSource.transaction('REPEATABLE READ', readSnapshot);
}

/** Archive eligible dated roots in bounded batches using the controller's single
 * UTC cutoff/timestamp. Candidate discovery stays outside individual writes; each
 * candidate holds its primary-row lock in a short READ COMMITTED transaction and
 * rechecks all eligibility predicates before persistence/counting.
 * Event and standalone-activity roots share this order with restoration/property
 * writers, preventing index-first/root-first lock inversion without business errors.
 */
export async function archiveExpiredEntities(cutoff: string, now: Date): Promise<number> {
    // The controller supplies one validated cutoff and timestamp. SQL retains every
    // predicate in the write so concurrent changes cannot satisfy an earlier stale read.
    let archived = 0;
    for (const type of ['event', 'activity'] as const) {
        let previous: {id: string; endDate: string} | undefined;
        while (true) {
            const candidates = archiveTargetQuery(AppDataSource.manager, type)
                .where({archivedAt: IsNull(), autoArchivePaused: Equal(false), endDate: LessThanOrEqual(cutoff)});
            if (type === 'activity') {
                // Attached plans inherit the event timestamp. Their own end date
                // cannot make them disappear while the event remains active.
                candidates.andWhere({event: IsNull()});
            }
            if (previous) {
                // Both fields form the cursor because many entities can share an
                // end date. UUID order provides a deterministic tie breaker.
                candidates.andWhere([{endDate: MoreThan(previous.endDate)},
                {endDate: Equal(previous.endDate), id: MoreThan(previous.id)}]);
            }
            const rows = await candidates
                .orderBy('root.end_date', 'ASC')
                .addOrderBy('root.id', 'ASC')
                .limit(BATCH_SIZE)
                .getRawMany<ArchiveTarget>();
            if (!rows.length) {
                break;
            }

            // Selection does not authorize a later write. Recheck every condition
            // atomically so concurrent restoration, date edits, linking or another
            // process's sweep cannot archive an ineligible root or count it twice.
            for (const root of rows) {
                async function archiveCandidate(manager: EntityManager): Promise<number> {
                    // Restoration and property writers acquire the primary root lock before
                    // changing the indexed archive/pause/date fields. Take that same lock
                    // first: a conditional UPDATE alone can enter through the eligibility
                    // index and deadlock with a writer already holding the primary row.
                    // The predicates below still recheck the committed values after a wait.
                    await lockTarget(manager, {type, id: root.id});

                    const update = getRootRepository(manager, type).createQueryBuilder().update()
                        .set({archivedAt: now})
                        .where({id: Equal(root.id), archivedAt: IsNull(), autoArchivePaused: Equal(false), endDate: LessThanOrEqual(cutoff)});
                    if (type === 'activity') update.andWhere({event: IsNull()});

                    // Count only the conditional write's actual persistence receipt.
                    const affected = (await update.execute()).affected ?? 0;
                    return affected;
                }
                // Count writes that still qualified, not earlier candidates; another
                // process may already have archived or an organizer restored a row.
                // Both dated root tables retain their primary lock through this write;
                // standalone activity candidates therefore also need a transaction.
                archived += await AppDataSource.transaction('READ COMMITTED', archiveCandidate);
            }

            // A stable keyset avoids OFFSET skipping rows after earlier updates
            // remove them from the candidate set. The eligibility index uses this order.
            const last = rows[rows.length - 1];
            previous = {id: last.id, endDate: last.endDate!};
        }
    }
    return archived;
}
