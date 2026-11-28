/**
 * Owns polymorphic root identity, Event relationship and lifecycle persistence across the closed root inventory.
 * Shared schema metadata drives bounded reads, physical-key preparation and deterministic parent/root
 * locks. Callbacks interpret nullable facts and decide authorization; this DBAL preserves their selected
 * transaction, snapshot and receipt boundaries without choosing HTTP errors or effective permission policy.
 */

import {RootIdentityScopeError} from '../errors';
import type {UtilityIdentityRow, EntityType} from '../../../../types/shared/UtilityTypes';

/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at http://www.apache.org/licenses/LICENSE-2.0
 */

import type {ArchiveTargetAction, ArchiveMetadataPatch, ArchiveReference, ArchiveSnapshotEntry, ArchiveTarget, LockedArchiveContext, EventChildReferenceAction, LockedEventChildOperation, LockedRootOperation, RootLifecycleDescriptor, RootEventReference, LockedRootReference, RootEndDateRow} from '../../../../types/server/ArchiveTypes';
import type {DatabaseTransactionEntry} from '../../../../types/server/UtilTypes';
import type {PermissionResourceReference} from '../../../../types/server/PermissionTypes';
import type {PermissionReviewRootHeader, PermissionReviewRootRow} from '../../../../types/server/PermissionReviewTypes';
import {
    EntityManager, EntityTarget, Equal, In, IsNull, LessThanOrEqual, MoreThan, Repository,
    type FindOptionsWhere, type ObjectLiteral, type SelectQueryBuilder,
} from 'typeorm';

import {archiveKey} from '../../archive/policy';
import {canonicalUuid, isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {AppDataSource} from '../dataSource';
import settings from '../../settings';
import {BaseEntity} from '../entities/abstract/resources';
import {ActivityPlan} from '../entities/activity/ActivityPlan';
import {DriversList} from '../entities/drivers/DriversList';
import {EntityVisibilityPreference} from '../entities/archive/EntityVisibilityPreference';
import {Event} from '../entities/event/Event';
import {PackingList} from '../entities/packing/PackingList';
import {Survey} from '../entities/surveys/Survey';

// This is the archive service's closed list of overview roots. The descriptor
// records schema differences once: only linked roots have event_id, and only dated
// roots have end_date/auto_archive_paused. Callers pass a type instead of choosing
// tables or reproducing those differences. Domain deletion adapters use this same root owner.
const roots: Record<EntityType, RootLifecycleDescriptor> = {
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

/** Read exact identifying contribution/review context on the caller's held snapshot, with no viewer admission. */
export async function getPermissionReviewRootHeaders(manager: EntityManager,
    references: readonly PermissionResourceReference[]): Promise<readonly PermissionReviewRootHeader[]> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Review context requires an active snapshot');
    const result: PermissionReviewRootHeader[] = [];
    for (const reference of references) {
        const row = await getRootRepository(manager, reference.resourceType).createQueryBuilder('root')
            .leftJoin('root.owner', 'owner').select('root.id', 'id').addSelect('root.title', 'title')
            .addSelect('root.description', 'description').addSelect('root.owner_id', 'ownerProfileId')
            .addSelect('owner.id', 'actualOwnerId').addSelect('owner.name', 'ownerName')
            .where({id: Equal(canonicalUuid(reference.resourceId))}).getRawOne<PermissionReviewRootRow>();
        if (!row || !sameUuid(row.id, reference.resourceId) || typeof row.title !== 'string'
            || row.ownerProfileId !== null && (!isUuidIdentity(row.ownerProfileId)
                || !sameUuid(row.ownerProfileId, row.actualOwnerId) || typeof row.ownerName !== 'string')) throw new RootIdentityScopeError();
        result.push({resource: {...reference, resourceId: row.id}, title: row.title, description: row.description ?? null,
            ownerProfileId: row.ownerProfileId, ownerName: row.ownerName});
    }
    return result;
}

/** Read only the header value for an already admitted, physically prepared source root. */
export async function getPreparedRootHeader(manager: EntityManager, ref: ArchiveReference): Promise<string | null> {
    const root = await getRootRepository(manager, ref.type).findOne({where: {id: Equal(ref.id)}, select: {id: true, headerImg: true}});
    if (!root || !sameUuid(root.id, ref.id)) throw new RootIdentityScopeError();
    return root.headerImg ?? null;
}

/**
 * Persist the supplied header path on its root using the caller’s transaction or the ordinary default manager.
 * Preserve the selected repository update and UUID normalization. The caller owns authorization, file cleanup
 * and the distinction between a null reference and an omitted value.
 */
export async function updateRootHeader(type: EntityType, id: string, headerImg?: string | null,
    manager: EntityManager = AppDataSource.manager): Promise<void> {
    await getRootRepository(manager, type).update(canonicalUuid(id), {headerImg});
}

/** Load only ordinary root metadata after logical admission has supplied its actual physical key. */
export async function getPreparedRootMetadata(manager: EntityManager, ref: ArchiveReference): Promise<Pick<BaseEntity, 'id' | 'title' | 'description'>> {
    const root = await getRootRepository(manager, ref.type).findOne({where: {id: Equal(ref.id)}, select: {id: true, title: true, description: true}});
    if (!root || !sameUuid(root.id, ref.id)) throw new RootIdentityScopeError();
    return {id: root.id, title: root.title, description: root.description};
}

/** Read logical root existence without acquiring a lock or returning writable root facts. */
export function rootIdentityExists(manager: EntityManager, ref: ArchiveReference): Promise<boolean> {
    if (!ref || !Object.hasOwn(roots, ref.type) || !isUuidIdentity(ref.id)) {
        throw new TypeError('A complete Root UUID is required');
    }

    // Read the same UUID value on native and retained text storage without rewriting its physical key.
    return getRootRepository(manager, ref.type).existsBy(rootIdentityWhere([ref.id]));
}

/** Lock only a caller-prepared physical root key, preserving current reads on an already pinned manager. */
export async function lockRootIdentity(manager: EntityManager, ref: ArchiveReference): Promise<string | null> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Root locking requires an active transaction');
    if (!ref || !Object.hasOwn(roots, ref.type) || !isUuidIdentity(ref.id)) {
        throw new TypeError('A complete physical Root UUID is required');
    }

    // Never resolve through an ordinary read here: the manager may already have
    // an old RR snapshot. Explicit RC entries or pre-BEGIN discovery prepare keys.
    // Raw projection avoids relation hydration introducing an ordinary read
    // before a fresh RR caller has retained this exact key or its absence.
    const current = await getRootRepository(manager, ref.type).createQueryBuilder('root')
        .select('root.id', 'id').where({id: Equal(ref.id)}).setLock('pessimistic_write').getRawOne<UtilityIdentityRow>();
    assertRootIdentityMatch(current?.id, ref);
    return current?.id ?? null;
}

/** Resolve then lock one root only at an existing READ COMMITTED source stage. */
export async function lockResolvedRootIdentity(manager: EntityManager, ref: ArchiveReference): Promise<string | null> {
    const [prepared] = await resolveRootIdentityIds(manager, ref.type, [ref.id]);
    const physical = prepared ?? uuidKey(ref.id);
    const current = await lockRootIdentity(manager, {type: ref.type, id: physical});

    // Discovery is never authority over a replacement at another physical key.
    // If the prepared row disappeared, reject before any feature callback/write.
    if (prepared && !current) throw new RootIdentityScopeError();
    return current;
}

/** Keep the one current-row identity guard shared by minimal and purpose-specific locking projections. */
function assertRootIdentityMatch(id: string | undefined, ref: ArchiveReference): void {
    if (id !== undefined && !sameUuid(id, ref.id)) throw new RootIdentityScopeError();
}

/** Bind a nonempty exact application-root scope for source queries without physical-collation aliases. */
export function rootIdentityWhere(ids: readonly string[]): FindOptionsWhere<BaseEntity>[] {
    if (!ids.length || ids.some(id => !isUuidIdentity(id))) throw new TypeError('Complete Root UUIDs are required');
    return [...new Set(ids.map(canonicalUuid))].map(id => ({id: Equal(id)}));
}

/** Admit prepared Root references once and bind their canonical values through ordinary ORM equality or membership. */
export function preparedRootReference(id: string | readonly string[]) {
    const ids = typeof id === 'string' ? [id] : [...id];
    if (ids.some(value => !isUuidIdentity(value))) throw new TypeError('Complete physical Root UUIDs are required');

    // TypeORM owns parameter namespaces and empty IN behavior. Every accepted alias reaches the same canonical
    // string as its parent and implicit FK, with no storage conversion or second comparison in the query.
    return typeof id === 'string' ? Equal(canonicalUuid(id)) : In([...new Set(ids.map(canonicalUuid))]);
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

/** Read the database's physical Event relationship while the caller retains this child's current PK lock. */
export async function rootPhysicallyReferencesEvent(manager: EntityManager, ref: ArchiveReference, eventId: string): Promise<boolean> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Relationship facts require an active transaction');
    const column = getRootEventColumn(manager, ref.type);
    if (!column) return false;

    // Ordinary FK equality deliberately follows its actual stored collation.
    // The feature separately compares logical identity to distinguish corruption
    // from a child that genuinely moved away before its current root lock.
    return !!await getRootRepository(manager, ref.type).createQueryBuilder('root').select('1')
        .where({id: Equal(ref.id)}).andWhere('root.' + manager.dataSource.driver.escape(column) + ' = :eventId', {eventId})
        .limit(1).getRawOne();
}

/**
 * Add the lifecycle inputs used by bounded overview queries before their LIMIT.
 * Only this service knows which root tables can inherit an event's state. The
 * profile service composes placement with its private preference, while this
 * projection is the SQL counterpart of isEffectivelyArchived. Integration cases
 * compare both paths so pagination cannot silently introduce a different policy.
 */
export function addOverviewArchiveProjection<T extends ObjectLiteral>(query: SelectQueryBuilder<T>, type: EntityType,
    eventDisplayScope?: string): void {
    query.addSelect(getRootDescriptor(type).linked ? `${query.alias}.event_id` : 'NULL', 'eventId')
        .addSelect(overviewArchiveCondition(query, type, eventDisplayScope), 'effectiveArchived');
}

/** Share direct and independently admitted inherited archival with root and retained-source reads. */
export function overviewArchiveCondition<T extends ObjectLiteral>(query: SelectQueryBuilder<T>, type: EntityType,
    eventDisplayScope?: string, alias = query.alias): string {
    const descriptor = getRootDescriptor(type);
    if (descriptor.linked) {

        // Parent and FK share ordinary canonical UUID storage, so inherited state needs only their native equality.
        query.leftJoin(Event, 'overviewArchiveParent', `overviewArchiveParent.id = ${alias}.event_id`);
        if (eventDisplayScope) {
            query.leftJoin(eventDisplayScope, 'overviewArchiveReadable', 'overviewArchiveReadable.id = overviewArchiveParent.id');
        }

        // Ordinary placement can inherit archive state only through an independently admitted display parent.
        const parent = eventDisplayScope ? 'overviewArchiveReadable.id IS NOT NULL AND ' : '';
        return `(${alias}.archived_at IS NOT NULL OR (${parent}overviewArchiveParent.archived_at IS NOT NULL))`;
    }
    return `(${alias}.archived_at IS NOT NULL)`;
}

/** Join only the controlled Profile's actual preference for the typed root on the current query. */
export function joinOverviewVisibilityPreference<T extends ObjectLiteral>(query: SelectQueryBuilder<T>, profileId: string,
    type: EntityType, rootAlias = query.alias): string {
    const profileParameter = `visibility_${rootAlias}_profile`;
    const typeParameter = `visibility_${rootAlias}_type`;

    // Attached Overview CTEs also carry preferences. Their Event binds must not replace the outer child type.
    query.leftJoin(EntityVisibilityPreference, 'overviewPreference',
        `overviewPreference.profile_id = :${profileParameter} AND overviewPreference.entity_type = :${typeParameter} AND overviewPreference.entity_id = ${rootAlias}.id`,
        {[profileParameter]: canonicalUuid(profileId), [typeParameter]: type});
    return 'overviewPreference.visibility';
}

/** Keep explicit Profile placement ahead of the shared effective archival state. */
export function overviewHiddenCondition(visibility: string, effectiveArchived: string): string {
    return `CASE WHEN ${visibility} = 'HIDDEN' THEN 1 WHEN ${visibility} = 'SHOWN' THEN 0 ELSE ${effectiveArchived} END`;
}

/** Apply native placement while selecting a retained root, without inheriting an undisclosed parent archive state. */
export function overviewRootHiddenCondition<T extends ObjectLiteral>(query: SelectQueryBuilder<T>, profileId: string,
    type: EntityType, rootAlias: string, eventDisplayScope?: string): string {
    const placement = joinOverviewVisibilityPreference(query, profileId, type, rootAlias);
    const archived = eventDisplayScope ? overviewArchiveCondition(query, type, eventDisplayScope, rootAlias)
        : `(${rootAlias}.archived_at IS NOT NULL)`;
    return overviewHiddenCondition(placement, archived);
}

/** Build the small raw lifecycle projection for one root table, using NULL/zero companions for schema fields that do not exist there. */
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


/** Resolve only physical root keys on a plain snapshot, refusing singular logical ambiguity. */
export async function resolveRootIdentityIds(manager: EntityManager, type: EntityType, ids: readonly string[]): Promise<readonly string[]> {
    if (!Object.hasOwn(roots, type) || ids.some(id => !isUuidIdentity(id))) {
        throw new TypeError('Complete Root UUIDs are required');
    }
    const keys = [...new Set(ids.map(uuidKey))];
    const targets = new Map<string, string>();

    // Keep source reads bounded and on the caller's snapshot. This operation
    // deliberately acquires no locks and cannot authorize a later write.
    const batchSize = settings.value.identityLookupBatchSize;
    for (let offset = 0; offset < keys.length; offset += batchSize) {
        const batch = keys.slice(offset, offset + batchSize);
        const rows = await getRootRepository(manager, type).createQueryBuilder('root').select('root.id', 'id')
            .where(rootIdentityWhere(batch)).getRawMany<UtilityIdentityRow>();
        for (const row of rows) {
            const key = uuidKey(row.id);

            // Retain only the requested UUIDs and reject repeated source rows before accepting ownership facts.
            if (!batch.includes(key) || targets.has(key)) throw new RootIdentityScopeError();
            targets.set(key, row.id);
        }
    }
    return [...targets.values()];
}

/** Resolve logical IDs and read their physical rows on the supplied snapshot; empty/missing scopes stay empty and lost/ambiguous resolved rows reject. */
async function loadArchiveTargets(manager: EntityManager, type: EntityType, ids: string[]): Promise<ArchiveTarget[]> {

    // Apart from avoiding a query, this prevents generating an invalid IN () clause
    // when no additional event parents need to be loaded.
    if (!ids.length) {
        return [];
    }
    const physicalIds = await resolveRootIdentityIds(manager, type, ids);
    if (!physicalIds.length) return [];
    const rows = await archiveTargetQuery(manager, type)
        .where({id: In([...physicalIds])})
        .getRawMany<ArchiveTarget>();
    if (rows.length !== physicalIds.length) throw new RootIdentityScopeError();
    return rows;
}

/** Read one validated physical root key under the caller's transaction write lock, rejecting a mismatched identity and preserving actual absence as null. */
export async function lockTarget(manager: EntityManager, ref: ArchiveReference): Promise<ArchiveTarget | null> {
    if (!ref || !Object.hasOwn(roots, ref.type) || !isUuidIdentity(ref.id)) throw new TypeError('A complete Root UUID is required');

    // Called only inside a transaction. The row lock lasts through its write/commit;
    // ordinary UPDATE and DELETE statements on this root must wait for it as well.
    const target = await archiveTargetQuery(manager, ref.type)
        .where({id: Equal(ref.id)})
        .setLock('pessimistic_write')
        .getRawOne<ArchiveTarget>();
    assertRootIdentityMatch(target?.id, ref);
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
    action: ArchiveTargetAction<T>,
    additionalEventIds: string[] = [],
    enterTransaction?: DatabaseTransactionEntry<T>,
): Promise<T> {

    /** Discover parents, lock them deterministically, then pass the locked root to policy. */
    async function lockAndRun(manager: EntityManager): Promise<T> {

        // Parent discovery precedes every write lock. Re-reading the root afterward
        // exposes a concurrent relink to the controller through initialEventId.
        const [initial] = await loadArchiveTargets(manager, ref.type, [ref.id]);
        const parentIds = new Set(additionalEventIds.map(uuidKey));
        if (initial?.eventId) parentIds.add(uuidKey(initial.eventId));
        const preparedParents = await resolveRootIdentityIds(manager, 'event', [...parentIds]);
        const physicalParents = new Map(preparedParents.map(id => [uuidKey(id), id]));
        const parents = new Map<string, ArchiveTarget>();
        for (const id of [...parentIds].sort()) {
            const parent = await lockTarget(manager, {type: 'event', id: physicalParents.get(id) ?? id});
            if (parent) parents.set(uuidKey(parent.id), parent);
        }
        const root = await lockTarget(manager, {...ref, id: initial?.id ?? uuidKey(ref.id)});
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
    await getRootRepository(manager, ref.type).update(canonicalUuid(ref.id), patch);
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
        .getRawOne<RootEventReference>();
    if (!current) throw new Error('Relationship root does not exist');

    // Preserve an unchanged relationship even for direct DBAL callers.
    if (current.eventId === eventId || sameUuid(current.eventId, eventId)) return;
    await manager.createQueryBuilder().relation(getRootDescriptor(ref.type).entity, 'event')
        .of(canonicalUuid(ref.id)).set(eventId === null ? null : canonicalUuid(eventId));
}

/** List Event-linkable roots in the same physical type order for read and write-side traversal. */
function eventChildTypes(manager: EntityManager): EntityType[] {
    return (Object.keys(roots) as EntityType[]).sort().filter(type => getRootEventColumn(manager, type) !== null);
}

/** Select one ordered physical seek window from the actual Event foreign key for a supported child type. */
async function readEventChildKeys(manager: EntityManager, eventId: string, type: EntityType, limit: number,
    after?: string): Promise<UtilityIdentityRow[]> {
    const eventColumn = getRootEventColumn(manager, type);
    if (!eventColumn) throw new TypeError('Resource has no Event relationship');
    const query = getRootRepository(manager, type).createQueryBuilder('child').select('child.id', 'id')
        .where(`child.${manager.dataSource.driver.escape(eventColumn)} = :eventId`, {eventId})
        .orderBy('child.id', 'ASC').limit(limit);
    if (after !== undefined) query.andWhere({id: MoreThan(after)});
    return query.getRawMany<UtilityIdentityRow>();
}

/** Read an already admitted Event's current relationship keys, without counts or ordinary child fields. */
export async function readEventConnectionChildPage(manager: EntityManager, eventId: string, limit: number,
    position?: ArchiveReference): Promise<readonly ArchiveReference[]> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Connection inventory requires a snapshot');
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > BATCH_SIZE) throw new TypeError('Invalid connection inventory window');
    const types = eventChildTypes(manager);
    if (position && (!types.includes(position.type) || !isUuidIdentity(position.id))) throw new TypeError('Invalid Event child cursor');
    const start = position ? types.indexOf(position.type) : 0;
    const page: ArchiveReference[] = [];

    // Prefer the rest of the current type, then fill the one page across succeeding types.
    for (const type of types.slice(start)) {
        const children = await readEventChildKeys(manager, eventId, type, limit - page.length,
            position?.type === type ? position.id : undefined);
        for (const child of children) {
            if (!isUuidIdentity(child.id)) throw new RootIdentityScopeError();
            page.push({type, id: child.id});
        }
        if (page.length === limit) break;
    }
    return page;
}

/** Resolve one selected child only through its current physical Event relationship. */
export async function readEventConnectionChildIdentity(manager: EntityManager, eventId: string,
    reference: ArchiveReference): Promise<string | undefined> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Connection selection requires a snapshot');
    const eventColumn = getRootEventColumn(manager, reference.type);
    if (!eventColumn) return undefined;
    const rows = await getRootRepository(manager, reference.type).createQueryBuilder('child').select('child.id', 'id')
        .where(rootIdentityWhere([reference.id])).andWhere(`child.${manager.dataSource.driver.escape(eventColumn)} = :eventId`, {eventId})
        .getRawMany<UtilityIdentityRow>();
    if (rows.length > 1 || rows[0] && !sameUuid(rows[0].id, reference.id)) throw new RootIdentityScopeError();
    return rows[0]?.id;
}

/** Enumerate current physical child keys in bounded pages using the source-owned Event relationship. */
async function forEachEventChildReference(manager: EntityManager, eventId: string, operation: EventChildReferenceAction): Promise<void> {

    // The root owner and real relationship metadata determine which physical tables can link to Events.
    for (const type of eventChildTypes(manager)) {
        let previous: string | undefined;
        while (true) {
            const children = await readEventChildKeys(manager, eventId, type, BATCH_SIZE, previous);
            if (!children.length) break;

            for (const child of children) await operation({type, id: child.id});
            previous = children.at(-1)!.id;
        }
    }
}

/** Visit child discovery and current locked facts while the caller retains the Event lock. */
export async function forEachLockedEventChild(manager: EntityManager, eventId: string, operation: LockedEventChildOperation): Promise<void> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Child locking requires an active transaction');
    await forEachEventChildReference(manager, eventId, async reference => {

        // Discovery alone does not establish that this child still has the same parent.
        const current = await lockTarget(manager, reference);
        await operation(manager, reference, current);
    });
}

/**
 * Expand selected review roots to the actual children of selected Events in this committed view.
 * Active Profile transfer already holds exclusive identity rows. Plain reads avoid taking a root
 * lock behind a source writer that may still need the Profile's FK lock.
 */
export async function readPermissionReviewRootScope(manager: EntityManager,
    references: readonly PermissionResourceReference[]): Promise<readonly PermissionResourceReference[]> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Review scope requires an active snapshot');
    const byType = new Map<EntityType, string[]>();
    for (const reference of references) {
        const ids = byType.get(reference.resourceType) ?? [];
        ids.push(reference.resourceId);
        byType.set(reference.resourceType, ids);
    }
    const scope = new Map<string, PermissionResourceReference>();

    /** Preserve actual physical identity while refusing ambiguous rows for the same logical root. */
    function add(type: EntityType, id: string): void {
        const key = archiveKey({type, id});
        const previous = scope.get(key);
        if (previous && previous.resourceId !== id) throw new RootIdentityScopeError();
        scope.set(key, {resourceType: type, resourceId: id});
    }
    for (const [type, ids] of byType) {
        const physicalIds = await resolveRootIdentityIds(manager, type, ids);
        if (physicalIds.length !== ids.length) throw new RootIdentityScopeError();
        for (const id of physicalIds) add(type, id);
    }

    // A selected Event supplies its children. A child candidate is not authority
    // to enumerate siblings from its parent. Source evaluation reads its actual parent later.
    for (const event of [...scope.values()].filter(reference => reference.resourceType === 'event')) {
        await forEachEventChildReference(manager, event.resourceId, async child => {
            add(child.type, child.id);
        });
    }
    return [...scope.keys()].sort().map(key => scope.get(key)!);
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

        const targets = new Map<string, LockedRootReference>();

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

/** Archive eligible dated roots in bounded batches using the feature's single
 * UTC cutoff/timestamp. Candidate discovery stays outside individual writes; each
 * candidate holds its primary-row lock in a short READ COMMITTED transaction and
 * rechecks all eligibility predicates before persistence/counting.
 * Event and standalone-activity roots share this order with restoration/property
 * writers, preventing index-first/root-first lock inversion without business errors.
 */
export async function archiveExpiredEntities(cutoff: string, now: Date): Promise<number> {

    // The feature supplies one validated cutoff and timestamp. SQL retains every
    // predicate in the write so concurrent changes cannot satisfy an earlier stale read.
    let archived = 0;
    for (const type of ['event', 'activity'] as const) {
        let previous: RootEndDateRow | undefined;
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

                /** Lock this captured candidate's primary row, recheck eligibility in the conditional write and return only its affected-row receipt. */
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
