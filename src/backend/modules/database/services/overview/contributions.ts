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
 * Reads saved nonfinancial commitments for a selected Profile on an existing snapshot.
 * Provides discovery, bounded seek rows, Event grouping and exact relationship hydration for Overview
 * delivery and permission review. Reuses feature participation and placement queries, while preserving
 * malformed source evidence for the caller to check. Feature owners decide admission and disclosure.
 */

import type {EntityManager, ObjectLiteral, SelectQueryBuilder} from 'typeorm';
import {canonicalUuid, isUuidIdentity} from '../../../../../common/lib/uuid';
import type {EntityType} from '../../../../../types/shared/UtilityTypes';
import type {PermissionResourceReference} from '../../../../../types/server/PermissionTypes';
import type {OverviewSource} from '../../../../../types/server/OverviewTypes';
import type {ProfileContributionEventAnchor, ProfileContributionEventCandidate, ProfileContributionPageFilter, ProfileContributionPosition, ProfileContributionResourceKey, ProfileContributionRootBound, ProfileContributionSelection, ProfileContributionSourceKey, ProfileContributionSources, ProfileScheduledContributionPosition, ProfileScheduledContributionRow} from '../../../../../types/server/ContributionTypes';
import {ActivityAssignment} from '../../entities/activity/ActivityAssignment';
import {DriversAssignment} from '../../entities/drivers/DriversAssignment';
import {DriversItem} from '../../entities/drivers/DriversItem';
import {Event} from '../../entities/event/Event';
import {EventInvoicePool} from '../../entities/event/EventInvoicePool';
import {EventRegistration} from '../../entities/event/EventRegistration';
import {PackingAssignment} from '../../entities/packing/PackingAssignment';
import {PermissionStorageScopeError} from '../../errors';
import {overviewSearchPattern} from '../../utils/textComparison';
import {getEventParticipationQuery} from '../event/EventService';
import {getRootRepository, overviewRootHiddenCondition} from '../EntityLifecycleService';
import {normalizePermissionResource} from '../permissions/PermissionStorageService';
import {composedSubquery, contributionEventHeads, withOverviewSource} from '../QueryCompositionService';

/** Check an exact current saved commitment using the module's existing participation source. */
export async function hasProfileResourceCommitment(manager: EntityManager, profileId: string,
    reference: PermissionResourceReference): Promise<boolean> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Commitment check requires an active snapshot');
    const resource = normalizePermissionResource(reference);
    const parameters = {rootId: resource.resourceId, profileId: canonicalUuid(profileId)};

    // The adopted commitment sources are actual registrations, assignments and driving offers. A
    // Survey response supplies participation for Overview, but is not a retained commitment.
    if (resource.resourceType === 'survey') return false;
    if (resource.resourceType === 'event') {
        return getEventParticipationQuery(profileId, manager).andWhere('event.id = :rootId', parameters).getExists();
    }
    if (resource.resourceType === 'drivers') {
        const passenger = manager.getRepository(DriversAssignment).createQueryBuilder('assignment').select('1')
            .where('assignment.item_id = item.id AND assignment.entity_id = item.entity_id AND assignment.profile_id = :profileId');
        return manager.getRepository(DriversItem).createQueryBuilder('item').where('item.entity_id = :rootId', parameters)
            .andWhere('(item.profile_id = :profileId OR EXISTS (' + passenger.getQuery() + '))').getExists();
    }

    // A saved assignment and its actual item must both refer to the requested root.
    const assignment = resource.resourceType === 'packing' ? PackingAssignment : ActivityAssignment;
    return manager.getRepository(assignment).createQueryBuilder('assignment')
        .innerJoin('assignment.item', 'item', 'item.entity_id = assignment.entity_id')
        .where('assignment.entity_id = :rootId AND assignment.profile_id = :profileId', parameters).getExists();
}

/**
 * Load actual nonfinancial Profile relationships on the caller's active snapshot, without Overview/Read filtering.
 * Direct assignments retain their actual item/root links for feature validation. Drivers offers include
 * owned empty offers; only an owner loads all its passengers, while a passenger loads their own row.
 * Saved Activity roles and own dietary rows survive configuration changes. Optional Event identity only
 * narrows actual containing roots. This DBAL returns private source facts, not a complete assessment,
 * finance projection, notice recipient list or authority to disclose another Profile's records.
 */
export async function getProfileContributionSources(manager: EntityManager, profileId: string,
    eventId?: string, references?: readonly PermissionResourceReference[], selection?: ProfileContributionSelection): Promise<ProfileContributionSources> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Contribution sources require an active snapshot');
    const subject = canonicalUuid(profileId);
    const event = eventId === undefined ? undefined : canonicalUuid(eventId);
    const scope = references?.map(normalizePermissionResource);
    const empty = {packing: [], drivers: [], activity: [], registrations: []};
    if (scope && !scope.length || selection && selection.kind !== 'participant' && !selection.ids.length) return empty;

    // LEFT joins retain defective item/role/parent evidence for the feature's complete validation.
    const packing = manager.getRepository(PackingAssignment).createQueryBuilder('assignment')
        .leftJoinAndSelect('assignment.entity', 'root').leftJoinAndSelect('assignment.item', 'item')
        .leftJoin('root.owner', 'owner').addSelect(['owner.id', 'owner.name'])
        .where('assignment.profile_id = :contributionSubject', {contributionSubject: subject});
    const activity = manager.getRepository(ActivityAssignment).createQueryBuilder('assignment')
        .leftJoinAndSelect('assignment.entity', 'root').leftJoinAndSelect('assignment.item', 'item')
        .leftJoin('root.owner', 'owner').addSelect(['owner.id', 'owner.name'])
        .leftJoinAndSelect('assignment.activityAssignmentRoles', 'mapping').leftJoinAndSelect('mapping.role', 'role')
        .where('assignment.profile_id = :contributionSubject', {contributionSubject: subject});
    const registrations = manager.getRepository(EventRegistration).createQueryBuilder('registration')
        .leftJoinAndSelect('registration.event', 'root').leftJoin('root.owner', 'owner').addSelect(['owner.id', 'owner.name'])
        .leftJoinAndSelect('registration.dietaryChoices', 'dietary')
        .where('registration.profile_id = :contributionSubject', {contributionSubject: subject});

    // Restrict the joined passenger collection itself. Filtering only after materialization would fetch peer records.
    const drivers = manager.getRepository(DriversItem).createQueryBuilder('item')
        .leftJoinAndSelect('item.entity', 'root').leftJoin('root.owner', 'owner').addSelect(['owner.id', 'owner.name'])
        .leftJoin('item.profile', 'driver').addSelect(['driver.id', 'driver.name'])
        .leftJoinAndSelect('item.assignments', 'passenger', 'item.profile_id = :contributionSubject OR passenger.profile_id = :contributionSubject')
        .leftJoin('passenger.profile', 'person').addSelect(['person.id', 'person.name'])
        .where('(item.profile_id = :contributionSubject OR passenger.profile_id = :contributionSubject)', {contributionSubject: subject});

    // A filter supplies no Event authority and adds no Event content join to a child source.
    // Preserve missing-parent evidence so the feature refuses corruption instead of claiming an empty filtered result.
    if (event !== undefined) {
        for (const query of [packing, drivers, activity]) query.andWhere('(root.event_id = :contributionEvent OR root.id IS NULL)', {contributionEvent: event});
        registrations.andWhere('(root.id = :contributionEvent OR root.id IS NULL)', {contributionEvent: event});
    }
    if (scope) {

        // Bound by the stored source FK, preserving dangling parent/item evidence for feature refusal.
        function narrow<Row extends ObjectLiteral>(query: SelectQueryBuilder<Row>, type: EntityType, column: string): void {
            const ids = scope!.filter(row => row.resourceType === type).map(row => row.resourceId);
            query.andWhere(ids.length ? `${column} IN (:...reviewRoots)` : '1 = 0', {reviewRoots: ids});
        }
        narrow(packing, 'packing', 'assignment.entity_id');
        narrow(drivers, 'drivers', 'item.entity_id');
        narrow(activity, 'activity', 'assignment.entity_id');
        narrow(registrations, 'event', 'registration.event_id');
    }

    // For an organizer's selected row, sibling registrations for the same Profile are outside this source read.
    if (selection?.kind === 'participant') registrations.andWhereInIds([selection.registrationId]);

    // A selected offer keeps its authorized roster. Passenger paging loads only its selected real places.
    if (selection?.kind === 'drivers-passenger') {
        const items = await drivers.andWhere('passenger.id IN (:...contributionIds) AND passenger.profile_id = :contributionSubject',
            {contributionIds: selection.ids}).getMany();
        if (items.flatMap(item => item.assignments).length !== selection.ids.length) throw new PermissionStorageScopeError();
        return {...empty, drivers: items};
    }

    // Hydrate the selected root rows without allowing joined roles or roster entries to shape the page.
    if (selection && selection.kind !== 'participant') {
        const query = {packing, 'drivers-offer': drivers, activity, registrations}[selection.kind];
        const selected = await query.andWhereInIds([...selection.ids]).orderBy(query.alias + '.id', 'ASC').getMany();
        if (selected.length !== selection.ids.length) throw new PermissionStorageScopeError();
        const family = selection.kind === 'drivers-offer' ? 'drivers' : selection.kind;
        return {...empty, [family]: selected};
    }
    const packingRows = await packing.getMany();
    const driversRows = await drivers.getMany();
    const activityRows = await activity.getMany();
    const registrationRows = await registrations.getMany();
    return {packing: packingRows, drivers: driversRows, activity: activityRows, registrations: registrationRows};
}

/**
 * Select one finite seek window of actual own relationship identities before joining any detail
 * collections. Event filtering follows the actual stored parent and retains missing-root evidence.
 */
export async function getProfileContributionSourceKeys(manager: EntityManager, profileId: string, eventId: string | undefined,
    position: ProfileContributionPosition, limit: number, filter: ProfileContributionPageFilter,
    rootBound?: ProfileContributionRootBound): Promise<readonly ProfileContributionSourceKey[]> {
    const kind = position.kind;
    const query = profileContributionSourceQuery(manager, profileId, eventId, kind, filter, !!filter.eventPlacement);
    if (filter.eventPlacement) {
        withOverviewSource(query, filter.eventPlacement.source);
        joinContributionPlacement(query, kind);
        const event = filter.eventPlacement.eventId;
        query.andWhere(event === null ? 'contributionGroup.id IS NULL' : 'contributionGroup.id = :contributionGroupId',
            event === null ? undefined : {contributionGroupId: canonicalUuid(event)});
    }
    if (filter.groupBy && rootBound) {
        const relation = rootBound.inclusive ? '>=' : '>';
        query.andWhere(`(root.id IS NULL OR root.id ${relation} :contributionRoot)`, {contributionRoot: rootBound.rootId});
    } else if (position.after !== undefined) {
        if (filter.groupBy && position.root) query.andWhere('(root.id IS NULL OR root.id > :contributionRoot OR (root.id = :contributionRoot AND source.id > :contributionAfter))',
            {contributionRoot: position.root, contributionAfter: position.after});
        else query.andWhere('source.id > :contributionAfter', {contributionAfter: position.after});
    }
    query.select('source.id', 'id');
    if (filter.groupBy) query.addSelect('root.id', 'rootId').orderBy('root.id', 'ASC');
    const rows = await query.addOrderBy('source.id', 'ASC').limit(limit)
        .getRawMany<ProfileContributionSourceKey>();
    return rows.map(({id, rootId}) => {
        if (filter.groupBy && !isUuidIdentity(rootId)) throw new PermissionStorageScopeError();
        if (kind === 'drivers-offer' && isUuidIdentity(id)) return {id: canonicalUuid(id), rootId};
        const numeric = Number(id);
        if (kind !== 'drivers-offer' && Number.isSafeInteger(numeric) && numeric > 0) return {id: numeric, rootId};
        throw new PermissionStorageScopeError();
    });
}

/** Apply the same own-source relationship and title filters before either placement or hydration. */
function profileContributionSourceQuery(manager: EntityManager, profileId: string, eventId: string | undefined,
    kind: ProfileContributionPosition['kind'], filter: ProfileContributionPageFilter, withPlacement: boolean): SelectQueryBuilder<ObjectLiteral> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Contribution sources require an active snapshot');
    const parameters = {contributionSubject: canonicalUuid(profileId)};
    const entity = kind === 'packing' ? PackingAssignment : kind === 'activity' ? ActivityAssignment
        : kind === 'registrations' ? EventRegistration : kind === 'drivers-passenger' ? DriversAssignment : DriversItem;
    const query = manager.createQueryBuilder().from(entity, 'source');
    query.where('source.profile_id = :contributionSubject', parameters);

    // Filter and sort through the actual containing entity, keeping broken relations in the owned stream for refusal.
    if (eventId !== undefined || filter.q || filter.groupBy || filter.archived === 'exclude') {
        if (kind === 'drivers-passenger') query.leftJoin('source.item', 'offer');
        const association = kind === 'registrations' ? 'source.event' : kind === 'drivers-passenger' ? 'offer.entity' : 'source.entity';
        query.leftJoin(association, 'root');
        if (eventId !== undefined) query.andWhere('(' + (kind === 'registrations' ? 'root.id' : 'root.event_id') + ' = :contributionEvent OR root.id IS NULL)',
                {contributionEvent: canonicalUuid(eventId)});
    }
    const hasItem = kind === 'packing' || kind === 'activity';
    if (hasItem && (filter.q || filter.archived === 'exclude')) query.leftJoin('source.item', 'contributionItem');
    const invalid = hasItem ? ' OR contributionItem.id IS NULL OR contributionItem.entity_id <> source.entity_id'
        : kind === 'drivers-passenger' ? ' OR offer.entity_id <> source.entity_id' : '';
    if (filter.archived === 'exclude') {
        const eventRead = withPlacement ? 'overviewRead_event'
            : filter.archiveEventRead && composedSubquery(query, filter.archiveEventRead, 'archiveDisplay');
        const hidden = overviewRootHiddenCondition(query, profileId, contributionRootType(kind), 'root', eventRead);
        query.andWhere(`(root.id IS NULL${invalid} OR (${hidden}) = 0)`);
    }
    if (filter.q) {
        const itemAlias = hasItem ? 'contributionItem' : kind === 'drivers-passenger' ? 'offer' : kind === 'drivers-offer' ? 'source' : undefined;
        const titles = itemAlias ? ` OR LOWER(CONVERT(${itemAlias}.title USING utf8mb4)) COLLATE utf8mb4_bin LIKE :contributionSearch ESCAPE '!'` : '';
        query.andWhere(`(root.id IS NULL${invalid} OR LOWER(CONVERT(root.title USING utf8mb4)) COLLATE utf8mb4_bin LIKE :contributionSearch ESCAPE '!'${titles})`,
            {contributionSearch: overviewSearchPattern(filter.q)});
    }
    return query;
}

/** Group only retained roots and independently readable Events admitted to main Your participation. */
function joinContributionPlacement(query: SelectQueryBuilder<ObjectLiteral>, kind: ProfileContributionPosition['kind']): void {
    const type = contributionRootType(kind);
    query.leftJoin('overview_region', 'commitment', 'commitment.id = root.id AND commitment.type = :commitmentType',
        {commitmentType: type});
    if (kind === 'registrations') {
        query.leftJoin('overview_parent_region', 'contributionGroup', 'contributionGroup.id = commitment.id');
    } else {
        query.leftJoin('commitment_context_events', 'contributionGroup',
            'contributionGroup.id = commitment.eventId AND contributionGroup.overviewHidden = 0');
    }
}

/** Map retained source families to the actual root metadata used by Overview placement. */
function contributionRootType(kind: ProfileContributionPosition['kind']): EntityType {
    if (kind === 'drivers-passenger' || kind === 'drivers-offer') return 'drivers';
    return kind === 'registrations' ? 'event' : kind;
}

/** Check that a previously paged root still belongs to the same admitted Event on this snapshot. */
export async function hasProfileContributionEventContinuation(manager: EntityManager, source: OverviewSource,
    kind: ProfileContributionEventCandidate['kind'], rootId: string, event: ProfileContributionEventAnchor): Promise<boolean> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Contribution continuation requires an active snapshot');
    const query = withOverviewSource(manager.createQueryBuilder(), source);
    if (kind === 'finance') {
        query.from(EventInvoicePool, 'root')
            .innerJoin('overview_parent_region', 'contributionGroup', 'contributionGroup.id = root.event_id');
    } else {
        query.from(getRootRepository(manager, contributionRootType(kind)).target, 'root');
        joinContributionPlacement(query, kind);
    }
    const match = await query.innerJoin(Event, 'resumeEvent', 'resumeEvent.id = contributionGroup.id')
        .where('root.id = :resumeRoot AND resumeEvent.id = :resumeEvent AND resumeEvent.start_date = CAST(:resumeDay AS DATE)',
            {resumeRoot: rootId, resumeEvent: canonicalUuid(event.id), resumeDay: event.startDate})
        .select('1', 'present').limit(1).getRawOne();
    return Boolean(match);
}

/** Find only bounded Event heads in the actual filtered source streams, leaving wider records for hydration. */
export async function getProfileContributionEventCandidates(manager: EntityManager, profileId: string, eventId: string | undefined,
    kinds: readonly ProfileContributionPosition['kind'][], limit: number,
    filter: ProfileContributionPageFilter, source: OverviewSource, at?: ProfileContributionEventAnchor): Promise<ProfileContributionEventCandidate[]> {
    if (!kinds.length) return [];
    const result = withOverviewSource(manager.createQueryBuilder(), source);
    const branches: string[] = [];
    for (const kind of kinds) {
        const query = profileContributionSourceQuery(manager, profileId, eventId, kind, filter, true);
        joinContributionPlacement(query, kind);
        query.innerJoin(Event, 'groupEvent', 'groupEvent.id = contributionGroup.id');
        contributionEventHeads(query, 'groupEvent', limit, at)
            .addSelect(':contributionEventKind', 'kind').setParameter('contributionEventKind', kind);

        // Each limited branch owns its real source joins. All branches share one independently admitted placement relation.
        branches.push(composedSubquery(result, query, 'contributionEvent'));
    }
    return result.select('candidate.*').from(`(${branches.join(' UNION ALL ')})`, 'candidate')
        .getRawMany<ProfileContributionEventCandidate>();
}

/**
 * Select one schedule family's bounded chronological keys, leaving its roles and other detail
 * collections to the existing hydration query. The civil day and seconds match the shared seek.
 * Bad containment is returned with a null day before valid matches so the feature refuses it.
 */
export function getProfileScheduledContributionRows(manager: EntityManager, profileId: string, eventId: string | undefined,
    kind: ProfileScheduledContributionPosition['kind'], scheduledFrom: string,
    after: ProfileScheduledContributionPosition | undefined, limit: number, filter: ProfileContributionPageFilter): Promise<ProfileScheduledContributionRow[]> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Scheduled contributions require an active snapshot');
    const activity = kind === 'activity';
    const query: SelectQueryBuilder<ObjectLiteral> = activity
        ? manager.getRepository(ActivityAssignment).createQueryBuilder('source')
            .leftJoin('source.entity', 'root').leftJoin('source.item', 'slot')
        : manager.getRepository(EventRegistration).createQueryBuilder('source').leftJoin('source.event', 'root');
    query.where('source.profile_id = :contributionSubject', {contributionSubject: canonicalUuid(profileId)});

    // The optional Event narrows the saved containing relationship without reading parent facts.
    if (eventId !== undefined) {
        const eventColumn = activity ? 'root.event_id' : 'root.id';
        query.andWhere(`(${eventColumn} = :contributionEvent OR root.id IS NULL)`,
            {contributionEvent: canonicalUuid(eventId)});
    }

    // Ongoing registrations belong to the first displayed day, without changing their actual arrival.
    const day = activity ? 'slot.day' : 'GREATEST(source.arrival_date, CAST(:scheduledFrom AS DATE))';
    const finish = activity ? 'slot.day' : 'source.departure_date';
    const timeOrder = activity ? "COALESCE(TIME_TO_SEC(slot.start_time), TIME_TO_SEC(slot.end_time), TIME_TO_SEC('838:59:59') + 1)" : '0';
    const invalid = activity ? '(root.id IS NULL OR slot.id IS NULL OR slot.entity_id <> source.entity_id)' : 'root.id IS NULL';
    const selectedDay = `CASE WHEN ${invalid} THEN NULL ELSE ${day} END`;
    const seek = scheduledContributionSeek(kind, day, timeOrder, after);
    query.andWhere(`(${invalid} OR (${finish} >= CAST(:scheduledFrom AS DATE)${seek}))`,
        {scheduledFrom, afterDay: after?.day, afterTime: after?.timeOrder, afterId: after?.id});
    if (filter.archived === 'exclude') {
        const eventRead = activity && filter.archiveEventRead ? composedSubquery(query, filter.archiveEventRead, 'archiveDisplay') : undefined;
        const hidden = overviewRootHiddenCondition(query, profileId, activity ? 'activity' : 'event', 'root', eventRead);
        query.andWhere(`(${invalid} OR (${hidden}) = 0)`);
    }
    if (filter.time) {
        const hasTime = activity ? '(slot.start_time IS NOT NULL OR slot.end_time IS NOT NULL)' : '0';
        query.andWhere(`(${invalid} OR ${filter.time === 'untimed' ? 'NOT ' : ''}${hasTime})`);
    }
    if (filter.q) {
        const slotTitle = activity ? " OR LOWER(CONVERT(slot.title USING utf8mb4)) COLLATE utf8mb4_bin LIKE :contributionSearch ESCAPE '!'" : '';
        query.andWhere(`(${invalid} OR LOWER(CONVERT(root.title USING utf8mb4)) COLLATE utf8mb4_bin LIKE :contributionSearch ESCAPE '!'${slotTitle})`,
            {contributionSearch: overviewSearchPattern(filter.q)});
    }

    // Keep the DATE a civil string across drivers. Untimed slots sort after the full native TIME range.
    return query.select('source.id', 'id').addSelect(`DATE_FORMAT((${selectedDay}), '%Y-%m-%d')`, 'day')
        .addSelect(timeOrder, 'timeOrder').orderBy('day', 'ASC').addOrderBy('timeOrder', 'ASC')
        .addOrderBy('source.id', 'ASC').limit(limit).getRawMany<ProfileScheduledContributionRow>();
}

/** Continue strictly after the merged date, family, time and source ID position. */
function scheduledContributionSeek(kind: ProfileScheduledContributionPosition['kind'], day: string, timeOrder: string,
    after: ProfileScheduledContributionPosition | undefined): string {
    if (!after) return '';

    // Registration dates precede Activity slots on a shared day.
    const afterDay = 'CAST(:afterDay AS DATE)';
    if (kind !== after.kind) return ` AND ${day} ${kind === 'activity' ? '>=' : '>'} ${afterDay}`;
    const sameDay = kind === 'activity'
        ? `(${timeOrder} > :afterTime OR (${timeOrder} = :afterTime AND source.id > :afterId))`
        : 'source.id > :afterId';
    return ` AND (${day} > ${afterDay} OR (${day} = ${afterDay} AND ${sameDay}))`;
}

/**
 * Read only the selected attendee's actual child root identities in this Event for coordinator
 * admission. Their contribution details and nested source rows are loaded only after root Read.
 */
export async function getProfileContributionResourceReferences(manager: EntityManager, profileId: string,
    eventId: string): Promise<PermissionResourceReference[]> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Contribution sources require an active snapshot');
    const parameters = {contributionSubject: canonicalUuid(profileId), contributionEvent: canonicalUuid(eventId)};
    const passenger = manager.getRepository(DriversAssignment).createQueryBuilder('passenger').select('1')
        .where('passenger.item_id = source.id AND passenger.profile_id = :contributionSubject');
    const packing = manager.getRepository(PackingAssignment).createQueryBuilder('source');
    const activity = manager.getRepository(ActivityAssignment).createQueryBuilder('source');
    const drivers = manager.getRepository(DriversItem).createQueryBuilder('source');
    const result: PermissionResourceReference[] = [{resourceType: 'event', resourceId: parameters.contributionEvent}];
    for (const [resourceType, query] of [['packing', packing], ['activity', activity], ['drivers', drivers]] as const) {
        if (resourceType === 'drivers') {
            query.where('(source.profile_id = :contributionSubject OR EXISTS (' + passenger.getQuery() + '))', parameters);
        } else {
            query.where('source.profile_id = :contributionSubject', parameters);
        }
        const roots = await query.innerJoin('source.entity', 'root').andWhere('root.event_id = :contributionEvent')
            .select('root.id', 'id').distinct(true).getRawMany<ProfileContributionResourceKey>();
        result.push(...roots.map(row => normalizePermissionResource({resourceType, resourceId: row.id})));
    }
    return result;
}
