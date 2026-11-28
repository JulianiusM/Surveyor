/**
 * Owns account/guest/Profile persistence, the transaction-bound Session store and bounded Overview reads.
 * Identity features supply validated values and policy; this DBAL preserves hash/token storage, source
 * relationships and existing transaction order. Reference scopes retain real owner/Profile locks,
 * never fabricated manager flags. Retained-own discovery loads actual nonfinancial relationship graphs
 * without page admission; feature owners validate and project them. Overview builders reuse feature membership and supplied prepared
 * permission relations before filtering/counting/paging; private placement creates no membership.
 */

import {ProfileReferenceScopeError} from '../errors';
import type {UtilityIdentityRow, EntityType} from '../../../../types/shared/UtilityTypes';
import type {DatabaseManagerAction} from '../../../../types/server/UtilTypes';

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

import type {IdentitySessionAction, IdentitySessionTransactionEntry, MigrationProfileAction, ProfileReferenceAction, Entity, OverviewCollection, OverviewQuery, OverviewReadResult, ProfileReferenceFact, ProfileReferenceScopeFailure, OverviewSource, OverviewRootRow, OverviewDisplayRow, OverviewTypeCount, OverviewChildCount, OverviewPageCounts, ProfileReferenceLockState} from '../../../../types/server/UserTypes';

import bcrypt from 'bcryptjs';
import {TypeormStore} from 'connect-typeorm';
import {
    Brackets, EntityManager, Equal, In, Like, MoreThan, Raw, type DeepPartial, type FindOptionsWhere,
    type ObjectLiteral, type SelectQueryBuilder,
} from 'typeorm';
import type {ArchiveReference, PersonalVisibility} from '../../../../types/server/ArchiveTypes';
import type {OverviewAccessEntryRow} from '../../../../types/server/UserTypes';

import {archiveKey} from '../../archive/policy';
import {ENTITIES, isEntityType} from '../../../../common/lib/entityIdentity';
import {convertEntity} from '../../lib/presentation/entityCards';
import {generateUniqueToken} from '../../lib/util';
import {generateUniqueId} from '../../lib/identity/generation';
import {canonicalUuid, isUuidIdentity, uuidKey} from '../../../../common/lib/uuid';
import {AppDataSource} from '../dataSource';
import settings from '../../settings';
import {Guest} from '../entities/user/Guest';
import {Profile} from '../entities/user/Profile';
import {User} from '../entities/user/User';
import {Session} from '../entities/session/Session';
import {EntityVisibilityPreference} from '../entities/archive/EntityVisibilityPreference';
import {BaseEntity} from '../entities/abstract/resources';
import {overviewSearchPattern, sqlTextEqual} from '../utils/textComparison';
import {getActivityParticipationQuery} from './ActivityService';
import {getDriversParticipationQuery} from './DriverService';
import {addOverviewArchiveProjection, getArchiveSnapshot, getRootEventColumn, getRootRepository, joinOverviewVisibilityPreference,
    overviewHiddenCondition, overviewRootHiddenCondition, readPermissionReviewRootScope} from './EntityLifecycleService';
import {RootIdentityScopeError} from '../errors';
import {getEventParticipationQuery} from './EventService';
import {getPackingParticipationQuery} from './PackingService';
import {getSurveyParticipationQuery} from './SurveyService';

import type {PermissionAudience, PermissionOverviewDescriptionRow, PermissionOverviewPlacementRelations, PermissionOverviewRelations, PermissionQueryScope, PermissionResourceReference} from '../../../../types/server/PermissionTypes';
import type {PermissionReviewSubjectCandidates, PermissionReviewSubjectRow} from '../../../../types/server/PermissionReviewTypes';

import {PermissionPersonalPolicy} from '../entities/permissions/PermissionPersonalPolicy';
import {PermissionAudiencePolicy} from '../entities/permissions/PermissionAudiencePolicy';
import {PermissionGroup} from '../entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../entities/permissions/PermissionGroupMember';
import {composedSubquery, contributionEventHeads, rewriteQueryParameters, withOverviewSource} from './QueryCompositionService';
import type {ProfileContributionEventAnchor, ProfileContributionEventCandidate, ProfileContributionPageFilter, ProfileContributionPosition, ProfileContributionResourceKey, ProfileContributionRootBound, ProfileContributionSelection, ProfileContributionSourceKey, ProfileContributionSources,
    ProfilePermissionNoticeContact, ProfileScheduledContributionPosition, ProfileScheduledContributionRow,
    PermissionProfileCandidateSource} from '../../../../types/server/UserTypes';
import {PackingAssignment} from '../entities/packing/PackingAssignment';
import {DriversItem} from '../entities/drivers/DriversItem';
import {ActivityAssignment} from '../entities/activity/ActivityAssignment';
import {EventInvoicePool} from '../entities/event/EventInvoicePool';
import {EventRegistration} from '../entities/event/EventRegistration';
import {Event} from '../entities/event/Event';
import {PackingItem} from '../entities/packing/PackingItem';
import {DriversAssignment} from '../entities/drivers/DriversAssignment';
import {ActivitySlot} from '../entities/activity/ActivitySlot';
import {normalizePermissionResource, permissionResourceWhere} from './PermissionStorageService';
import {PermissionStorageScopeError} from '../errors';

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

/**
 * Keep the source-specific ownership and assignment tables for this root in one inventory.
 * Event registration is a saved source relationship and uses its Event FK.
 */
function permissionReviewRelationships(type: EntityType) {
    const item = type === 'packing' ? PackingItem : type === 'drivers' ? DriversItem : type === 'activity' ? ActivitySlot : null;
    const assignment = type === 'packing' ? PackingAssignment : type === 'drivers' ? DriversAssignment
        : type === 'activity' ? ActivityAssignment : type === 'event' ? EventRegistration : null;
    return {item, assignment, assignmentRoot: type === 'event' ? 'event_id' : 'entity_id'};
}

/**
 * Discover actual known subjects in exact resource/source scopes without Overview or business filtering.
 * Root/item ownership, personal entries, direct rosters and saved commitments
 * establish candidates. No interaction history, contact fields, authority or recipient locks are added.
 */
export async function getPermissionReviewSubjects(manager: EntityManager,
    references: readonly PermissionResourceReference[]): Promise<PermissionReviewSubjectCandidates> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Review discovery requires an active snapshot');
    const pending = references.map(normalizePermissionResource);
    const visited = new Set<string>();
    const profiles = new Set<string>();

    /** Validate each selected scalar without turning malformed retained attribution into a missing candidate. */
    function collect(rows: readonly PermissionReviewSubjectRow[], target: Set<string>): void {
        for (const row of rows) if (row.profileId !== null) {
            if (!isUuidIdentity(row.profileId)) throw new PermissionStorageScopeError();
            target.add(uuidKey(row.profileId));
        }
    }
    for (let index = 0; index < pending.length; index++) {
        const ref = pending[index]!;
        const key = `${ref.resourceType}:${ref.resourceId}`;
        if (visited.has(key)) continue;
        visited.add(key);
        const root = getRootRepository(manager, ref.resourceType);
        const eventColumn = getRootEventColumn(manager, ref.resourceType);
        collect(await root.createQueryBuilder('root').select('root.owner_id', 'profileId')
            .where({id: Equal(ref.resourceId)}).getRawMany<PermissionReviewSubjectRow>(), profiles);
        if (eventColumn) {
            const rows = await root.createQueryBuilder('root').select(`root.${manager.dataSource.driver.escape(eventColumn)}`, 'profileId')
                .where({id: Equal(ref.resourceId)}).getRawMany<PermissionReviewSubjectRow>();
            for (const row of rows) if (row.profileId !== null) pending.push({resourceType: 'event', resourceId: canonicalUuid(row.profileId)});
        }
        const where = permissionResourceWhere(ref);
        collect(await manager.getRepository(PermissionPersonalPolicy).createQueryBuilder('policy').select('policy.profile_id', 'profileId')
            .where(where).getRawMany<PermissionReviewSubjectRow>(), profiles);
        collect(await manager.getRepository(PermissionGroup).createQueryBuilder('permissionGroup')
            .innerJoin(PermissionGroupMember, 'member', 'member.group_id = permissionGroup.id').select('member.profile_id', 'profileId')
            .where(where).getRawMany<PermissionReviewSubjectRow>(), profiles);
        const {item, assignment, assignmentRoot} = permissionReviewRelationships(ref.resourceType);
        if (item) collect(await manager.getRepository<ObjectLiteral>(item).createQueryBuilder('item')
            .select('item.profile_id', 'profileId').where('item.entity_id = :reviewRoot', {reviewRoot: ref.resourceId})
            .getRawMany<PermissionReviewSubjectRow>(), profiles);
        if (assignment) collect(await manager.getRepository<ObjectLiteral>(assignment).createQueryBuilder('assignment')
            .select('assignment.profile_id', 'profileId').where('assignment.' + assignmentRoot + ' = :reviewRoot', {reviewRoot: ref.resourceId})
            .getRawMany<PermissionReviewSubjectRow>(), profiles);
    }
    return {referencedProfileIds: [...profiles].sort()};
}

/**
 * Discover exact source roots that can matter for this transferred Profile.
 * The caller supplies the audiences whose eligibility can change; DBAL adds actual Profile
 * relationships without any Overview placement, permitted output or effective policy filtering.
 */
async function discoverProfileTransferReviewRoots(manager: EntityManager, profileId: string,
    audiences: readonly PermissionAudience[]): Promise<Map<string, PermissionResourceReference>> {
    const selected = new Map<string, PermissionResourceReference>();

    /** Validate the stored kind and UUID before accepting this actual source relationship. */
    function add(reference: PermissionResourceReference): void {
        if (!isEntityType(reference.resourceType) || !isUuidIdentity(reference.resourceId)) throw new PermissionStorageScopeError();
        const current = normalizePermissionResource(reference);
        selected.set(archiveKey({type: current.resourceType, id: current.resourceId}), current);
    }

    // A changed branch can affect resources with no known personal contribution or membership.
    // Only roots with actual selected audience rows are candidates on that basis.
    if (audiences.length) {
        const rows = await manager.getRepository(PermissionAudiencePolicy).createQueryBuilder('policy')
            .select('policy.resource_type', 'resourceType').addSelect('policy.resource_id', 'resourceId')
            .where('policy.audience IN (:...audiences)', {audiences}).getRawMany<PermissionResourceReference>();
        rows.forEach(add);
    }
    const personal = await manager.getRepository(PermissionPersonalPolicy).createQueryBuilder('policy')
        .select('policy.resource_type', 'resourceType').addSelect('policy.resource_id', 'resourceId')
        .where('policy.profile_id = :profileId', {profileId}).getRawMany<PermissionResourceReference>();
    personal.forEach(add);
    const groups = await manager.getRepository(PermissionGroupMember).createQueryBuilder('member')
        .leftJoin('member.group', 'permissionGroup')
        .select('permissionGroup.resource_type', 'resourceType').addSelect('permissionGroup.resource_id', 'resourceId')
        .where('member.profile_id = :profileId', {profileId}).getRawMany<PermissionResourceReference>();
    groups.forEach(add);

    /** Add only real root FKs from one already selected subject-owned relationship query. */
    async function addRoots<Row extends ObjectLiteral>(type: EntityType, query: SelectQueryBuilder<Row>, column: string): Promise<void> {
        const rows = await query.select(column, 'id').getRawMany<UtilityIdentityRow>();
        for (const row of rows) add({resourceType: type, resourceId: row.id});
    }

    for (const type of Object.values(ENTITIES)) {
        await addRoots(type, getRootRepository(manager, type).createQueryBuilder('root')
            .where('root.owner_id = :profileId', {profileId}), 'root.id');
        const {item, assignment, assignmentRoot} = permissionReviewRelationships(type);
        if (item) await addRoots(type, manager.getRepository<ObjectLiteral>(item).createQueryBuilder('item')
            .where('item.profile_id = :profileId', {profileId}), 'item.entity_id');
        if (assignment) await addRoots(type, manager.getRepository<ObjectLiteral>(assignment).createQueryBuilder('assignment')
            .where('assignment.profile_id = :profileId', {profileId}), 'assignment.' + assignmentRoot);
    }
    return selected;
}

/**
 * Select the complete finite transfer scope from one fresh committed view on the held identity transaction.
 * Existing source relationships and changed audience rows select candidates; actual source readers determine
 * their before/proposed consequences. The feature independently controls all viewer disclosure.
 */
export async function readProfileTransferReviewScope(manager: EntityManager, profileId: string,
    audiences: readonly PermissionAudience[]): Promise<readonly PermissionResourceReference[]> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Transfer review roots require an active snapshot');
    const discovered = await discoverProfileTransferReviewRoots(manager, canonicalUuid(profileId), audiences);
    return readPermissionReviewRootScope(manager, [...discovered.values()]);
}

/** Persist the account/default profile using standalone transaction scope or the supplied registration manager. */
export async function registerUser(username: string, name: string, password: string, email: string, manager?: EntityManager) {

    /** Retain existing password storage and both related writes within the caller's persistence unit. */
    async function saveUser(em: EntityManager) {

        // Password storage and identifiers retain their existing DBAL owner;
        // controller validation/activation preparation remain outside this module.
        const repo = em.getRepository(User);
        const hashed = await bcrypt.hash(password, 10);

        const user = repo.create({username, name, password: hashed, email, isActive: false});
        const result = await repo.save(user);

        const profileRepo = em.getRepository(Profile);
        const profile = profileRepo.create({id: generateUniqueId(), name, defaultForOwner: true, user: result,
            migrationToken: null, migrationTokenExpiration: null});
        profile.userId = result.id;
        await profileRepo.insert(profile);
        return result.id;
    }
    return manager ? saveUser(manager) : AppDataSource.transaction(saveUser);
}

/** Read the username-selected account facts and Profile roster on the supplied manager; credential hash lookup remains separate and callers own disclosure. */
export async function getUserByUsername(username: string, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(User);
    return await repo.findOne({
        where: {username},
        select: {
            id: true,
            name: true,
            username: true,
            email: true,
            isActive: true
        },
        relations: {
            profiles: true,
        }
    });
}

/** Read the email-selected account facts and Profile roster without deciding username/email precedence or linking eligibility. */
export async function getUserByEmail(email: string, manager: EntityManager = AppDataSource.manager) {
    return await manager.getRepository(User).findOne({
        where: {email},
        select: {
            id: true,
            name: true,
            username: true,
            email: true,
            isActive: true
        },
        relations: {
            profiles: true,
        }
    });
}

/** Read only this account's stored hash and compare via bcrypt; a missing account/hash returns false and no Session or activation state changes. */
export async function verifyPassword(userId: number, password: string) {
    const repo = AppDataSource.getRepository(User);
    const user = await repo.findOne({
        where: {id: userId}, select: {
            password: true
        }
    });
    if (!user?.password) return false;
    return bcrypt.compare(password, user.password);
}

/** Replace this account's activation capability with a fresh token and one-hour expiry on the selected manager; return the private token without sending mail. */
export async function generateActivationToken(userId: number, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(User);
    const token = generateUniqueToken();
    const expiration = new Date(Date.now() + 3_600_000);
    await repo.update({id: userId}, {
        activationToken: token,
        activationTokenExpiration: expiration
    });
    return token;
}

/** Read current token evidence, optionally locking its row in a frontend completion transaction. */
export async function verifyActivationToken(token: string, manager: EntityManager = AppDataSource.manager, lock = false) {
    const repo = manager.getRepository(User);
    return await repo.findOne({
        where: {
            activationToken: token,
            activationTokenExpiration: MoreThan(new Date())
        },

        // Atomic frontend completion holds the token row as well as its session.
        // Distinct sessions therefore cannot both consume the same capability.
        ...(lock ? {lock: {mode: 'pessimistic_write' as const}} : {}),
        select: {
            id: true,
            name: true,
            username: true,
            email: true,
            isActive: true,
            ...(lock ? {activationTokenExpiration: true as const} : {}),
        }
    });
}

/** Set the selected account active and clear its activation token/expiry together; callers own valid-token admission and transaction timing. */
export async function activateUser(userId: number, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(User);
    await repo.update({id: userId}, {
        isActive: true,
        activationToken: null,
        activationTokenExpiration: null
    });
}

/** Replace the username-selected reset capability and one-hour expiry, returning only the new private token to its preparation owner. */
export async function generatePasswordResetToken(username: string, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(User);
    const token = generateUniqueToken();
    const expiration = new Date(Date.now() + 3_600_000);
    await repo.update({username}, {
        resetToken: token,
        resetTokenExpiration: expiration
    });
    return token;
}

/** Read reset-token evidence, optionally holding its user row throughout frontend consumption. */
export async function verifyPasswordResetToken(token: string, manager: EntityManager = AppDataSource.manager, lock = false) {
    const repo = manager.getRepository(User);
    return await repo.findOne({
        where: {
            resetToken: token,
            resetTokenExpiration: MoreThan(new Date())
        },

        // Ordinary reads keep their current projection; locked callers also need
        // expiry evidence to recheck a token after waiting for another consumer.
        ...(lock ? {lock: {mode: 'pessimistic_write' as const}} : {}),
        select: {
            id: true,
            name: true,
            username: true,
            email: true,
            isActive: true,
            ...(lock ? {resetTokenExpiration: true as const} : {}),
        }
    });
}

/** Hash the admitted replacement with the existing bcrypt cost, then update password and retire reset evidence on the caller's selected manager. */
export async function resetPassword(username: string, newPassword: string, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(User);
    const hashed = await bcrypt.hash(newPassword, 10);
    await repo.update({username}, {
        password: hashed,
        resetToken: null,
        resetTokenExpiration: null
    });
}

// Guests

/**
 * Persist one guest and its profile together. Direct callers keep the existing
 * transaction; a controller already holding a guest/session transaction supplies
 * that same manager so all three records share its eventual commit or rollback.
 */
export async function createGuest(username: string, email: string | null = null, manager?: EntityManager) {

    /** Insert both related rows on this caller's transaction without selecting identity policy. */
    async function saveGuest(em: EntityManager) {

        // The controller has selected the name/contact details. This DBAL owns
        // identifiers and both related inserts, without any identity admission.
        const repo = em.getRepository(Guest);
        const token = generateUniqueToken();
        const guest = repo.create({id: generateUniqueId(), username, email, token});
        await repo.insert(guest);
        const result = guest;

        // A guest's ordinary default profile is part of this same persistence
        // unit; return its existing relation for either session adapter.
        const profileRepo = em.getRepository(Profile);
        const profile = profileRepo.create({id: generateUniqueId(), name: username, defaultForOwner: true, guest,
            migrationToken: null, migrationTokenExpiration: null});

        // INSERT prepares defaults but does not run save's RelationId projection. Preserve the
        // returned Guest/Profile contract directly from this operation's known relationship.
        profile.guestId = guest.id;
        await profileRepo.insert(profile);

        // MariaDB RETURNING exposes a numeric boolean in direct INSERT maps. Keep the established
        // returned Profile contract without a driver patch, general hydrator or another database read.
        profile.defaultForOwner = Boolean(profile.defaultForOwner);
        const profileRes = profile;

        if (!result.profile) {
            result.profile = profileRes;
        }

        return result;
    }

    // Never open a second transaction/connection for a caller's atomic workflow.
    return manager ? saveGuest(manager) : AppDataSource.transaction(saveGuest);
}

/**
 * Configure ordinary and transaction-bound session stores in one place. A manager
 * supplied by an existing DBAL transaction binds every store query/write to that
 * same connection; constructing a store does not perform cleanup or open a pool.
 */
export function createSessionStore(manager: EntityManager): TypeormStore {

    // These are the existing application options. Cleanup runs only on set;
    // the library remains the owner of TTL, soft-delete and JSON semantics.
    const repository = manager.getRepository(Session);
    const ttl = 60 * 60 * 24;
    const store = new TypeormStore({cleanupLimit: 2, limitSubquery: false, ttl}).connect(repository);

    /** Acknowledge ordinary renewal once, after the existing expiry update settles. */
    store.touch = function renewStoredSession(sessionId, _session, callback): void {

        // connect-typeorm 2.0.0 acknowledges expiry-cookie sessions before this
        // write, then calls back again. Keep its fixed TTL and expiry-only SQL.
        // The promise boundary also catches synchronous query-builder failures.
        void Promise.resolve().then(

            /** Update only this stored Session's expiry using the fixed TTL; the following continuation owns completion acknowledgement. */
            function updateExpiration() {
                return repository.createQueryBuilder()
                    .update({expiredAt: Date.now() + ttl * 1000})
                    .whereInIds([sessionId])
                    .execute();
            }).then(

            /** Acknowledge the settled renewal once without projecting or replacing Session JSON. */
            function renewed(): void {
                callback?.();
            },

            /** Report the same renewal failure to its optional callback and the library's disconnect channel. */
            function renewalFailed(error: unknown): void {
                callback?.(error);
                store.emit('disconnect', error);
            });
    };

    /** Complete destruction only when the same repository's soft deletion settles.
     * connect-typeorm 2.0.0 drops these promises from Promise.all, acknowledging
     * destruction early and leaking rejected deletes as unhandled rejections. */
    store.destroy = function destroyStoredSessions(sessionIds, callback): void {
        const ids = Array.isArray(sessionIds) ? sessionIds : [sessionIds];

        // Keep library soft-delete and multi-ID semantics on the caller's manager.
        // Starting from a promise also routes synchronous adapter failures here.
        const deletions = ids.map(id => Promise.resolve().then(() => repository.softDelete({id})));
        void Promise.all(deletions).then(

            /** Acknowledge successful destruction only after every requested soft deletion settles. */
            function destroyed(): void {
                callback?.();
            },

            /** Report the observed deletion failure through the existing callback/disconnect contract without claiming completed destruction. */
            function destructionFailed(error: unknown): void {

                // The factory has no custom onError; preserve the library's default
                // disconnect notification as well as its optional completion callback.
                callback?.(error);
                store.emit('disconnect', error);
            });
    };
    return store;
}

/**
 * Hold the existing session row before invoking the controller's identity operation.
 * Nullable evidence keeps expiry/context/error decisions in the controller/store;
 * ordinary operations use READ COMMITTED. Prepared identity reviews retain one
 * consistent view after acquiring the Session and original identity-owner locks.
 */
export async function withIdentitySessionTransaction<Result>(sessionId: string,
    operation: IdentitySessionAction<Result>, reviewSnapshot = false): Promise<Result> {

    /** Acquire the session first and keep the supplied operation on that same connection. */
    async function createWithSession(manager: EntityManager): Promise<Result> {

        // Session writers use this same SQL row. Retain its lock through the
        // account/guest/profile or token writes, output preparation and optional session write.
        const stored = await lockIdentitySession(manager, sessionId);
        return operation(manager, stored);
    }

    return AppDataSource.transaction(reviewSnapshot ? 'REPEATABLE READ' : 'READ COMMITTED', createWithSession);
}

/** Retain the existing Session row first on its owning transaction; no admission or Session write occurs here. */
export async function lockIdentitySession(manager: EntityManager, sessionId: string): Promise<Session | null> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Session identity locking requires an active transaction');
    if (typeof sessionId !== 'string' || !sessionId.length) throw new TypeError('A Session identity is required');
    if (profileReferenceEntries.has(manager)) throw new Error('Session identity locking must precede Profile reference locking');
    return manager.getRepository(Session).findOne({where: {id: sessionId}, lock: {mode: 'pessimistic_write'}});
}

/** Read private claim comparison state on the transaction that already holds the receiving Session. */
export async function readLockedPermissionLinkConfirmation(manager: EntityManager, sessionId: string): Promise<string | null> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Claim confirmation requires a held Session transaction');
    const row = await manager.getRepository(Session).findOneOrFail({where: {id: sessionId},
        select: {id: true, permissionLinkConfirmation: true}});
    return row.permissionLinkConfirmation;
}

/** Invalidate earlier claim confirmations on the same held Session without saving its serialized identity. */
export async function replaceLockedPermissionLinkConfirmation(manager: EntityManager, sessionId: string): Promise<void> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Claim confirmation requires a held Session transaction');
    const result = await manager.getRepository(Session).update({id: sessionId}, {permissionLinkConfirmation: generateUniqueToken()});
    if (result.affected !== 1) throw new Error('Receiving Session missing during claim confirmation');
}

/** Match the supplied guest ID and private capability together, returning its contact/Profile evidence without changing the acting identity. */
export async function getGuestByToken(token: string, guestId: string, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(Guest);
    return await repo.findOne({
        where: {id: guestId, token: token},
        select: {
            id: true,
            username: true,
            email: true
        },
        relations: {
            profile: true
        }
    });
}

/** Read this guest's explicitly private token/contact projection and Profile relation; public consumers must project an admitted subset. */
export async function getGuestInternal(guestId: string) {
    const repo = AppDataSource.getRepository(Guest);
    return await repo.findOne({
        where: {id: guestId},
        select: {
            id: true,
            username: true,
            email: true,
            token: true
        },
        relations: {
            profile: true
        }
    });
}

/** Return the selected guest's existing private editing capability or null; this lookup neither issues a token nor grants its caller permission. */
export async function getGuestLinkToken(guestId: string) {
    const guest = await getGuestInternal(guestId);
    return guest?.token || null;
}

/** Normalize the recovery address and read all matching guests newest first; blank input avoids a query and callers own disclosure/mail policy. */
export async function getGuestByEmail(email: string) {
    const normalizedEmail = email?.trim().toLowerCase();
    if (!normalizedEmail) return [];

    return await AppDataSource.getRepository(Guest)
        .createQueryBuilder('gl')
        .where('LOWER(TRIM(gl.email)) = :email', {email: normalizedEmail})
        .orderBy('gl.createdAt', 'DESC')
        .getMany();
}

/** Return raw username uniqueness evidence under the database's existing comparison rules, without choosing a registration or provider fallback name. */
export async function usernameExists(username: string): Promise<boolean> {
    const repo = AppDataSource.getRepository(User);
    return repo.existsBy({username});
}

/** Share byte-exact provider identity comparison across full and projected
 * lookups. The ordinary predicate still narrows indexed candidates under the
 * installed collation; its common-encoding binary companion rejects case/Unicode/padding aliases. */
function oidcIdentityWhere(oidcIssuer: string, oidcSub: string): FindOptionsWhere<User> {

    // Keep both opaque identifiers unchanged. Parameter binding remains with
    // TypeORM; SQL identifier aliases come only from the ORM's own query builder.
    return {
        oidcIssuer: Raw(alias => `${alias} = :oidcIssuer AND ${sqlTextEqual(alias, ':oidcIssuer')}`, {oidcIssuer}),
        oidcSub: Raw(alias => `${alias} = :oidcSub AND ${sqlTextEqual(alias, ':oidcSub')}`, {oidcSub}),
    };
}

/** Find the existing deliberately projected account through exact issuer/subject identity. */
export async function getUserByOidc(oidcIssuer: string, oidcSub: string) {
    const repo = AppDataSource.getRepository(User);
    return await repo.findOne({
        where: oidcIdentityWhere(oidcIssuer, oidcSub),
        select: {
            id: true,
            name: true,
            username: true,
            email: true,
            isActive: true
        },
        relations: {
            profiles: true,
        }
    });
}

/** Persist the supplied issuer/subject binding on this account; the identity feature must admit linking/rebinding before this raw update. */
export async function linkUserToOidc(
    userId: number,
    oidcIssuer: string,
    oidcSub: string
) {
    const repo = AppDataSource.getRepository(User);
    await repo.update({id: userId}, {oidcIssuer, oidcSub});
}

/** Clear only the stored issuer/subject binding while retaining the account and its local fields; caller policy owns permission to unlink. */
export async function unlinkOidc(userId: number) {
    const repo = AppDataSource.getRepository(User);
    await repo.update({id: userId}, {oidcIssuer: null, oidcSub: null});
}

/**
 * Resolve by id | email | username.
 * Use only behind a permission check to avoid enumeration leaks.
 */
export async function findUserByNameOrEmail(identifier: string | number): Promise<User | null> {
    const repo = AppDataSource.getRepository(User);
    const raw = String(identifier).trim();

    if (/^\d+$/.test(raw)) {
        return await repo.findOne({where: {id: Number(raw)}});
    }

    if (raw.includes('@')) {

        // case-insensitive email; avoid LOWER() on column to keep indexes usable where possible
        const [user] = await repo.find({where: [{email: raw}, {email: Like(raw)}, {username: raw}]});
        return user ?? null;
    }

    // username exact, email fallback
    const [user] = await repo.find({where: [{username: raw}, {email: raw}]});
    return user ?? null;
}

/** Select minimal account Profile candidates on the caller's admitted manager. */
export function queryUserProfiles(prefix: string, limit: number, manager: EntityManager): Promise<PermissionProfileCandidateSource[]> {
    const likePrefix = prefix + '%';
    return manager.getRepository(Profile).createQueryBuilder('p').innerJoin('p.user', 'u')
        .select('p.id', 'profileId').addSelect('p.name', 'name').addSelect('u.username', 'username')
        .where({name: Like(likePrefix)})
        .orWhere({user: {email: Like(likePrefix)}})
        .orWhere({user: {username: Like(likePrefix)}})
        .orderBy('p.name', 'ASC').limit(limit).getRawMany<PermissionProfileCandidateSource>();
}

/** Read this numeric account and its Profile roster on the selected manager without choosing an active Profile or authenticating the caller. */
export async function getUserById(id: number, manager: EntityManager = AppDataSource.manager): Promise<User | null> {
    return await manager.getRepository(User).findOne({where: {id}, relations: {profiles: true}});
}

/** Read one Profile by its stored key on the selected manager; current ownership and ambiguity-sensitive reference admission have separate operations. */
export async function getProfileById(id: string, manager: EntityManager = AppDataSource.manager) {
    return await manager.getRepository(Profile).findOneBy({id});
}

/** Resolve only requested Profile UUIDs on the supplied read manager. */
export async function getProfilesByIds(ids: string[], manager: EntityManager = AppDataSource.manager): Promise<Pick<Profile, 'id' | 'name'>[]> {
    const uniqueIds = [...new Set(ids.filter(isUuidIdentity).map(canonicalUuid))];
    const profiles: Pick<Profile, 'id' | 'name'>[] = [];
    const batchSize = settings.value.identityLookupBatchSize;

    // Malformed lookup values remain misses. Valid aliases share canonical native membership, the same bounded
    // minimal projection and the existing missing-row behavior.
    for (let offset = 0; offset < uniqueIds.length; offset += batchSize) {
        const rows = await manager.getRepository(Profile).find({
            where: {id: In(uniqueIds.slice(offset, offset + batchSize))},
            select: {id: true, name: true},
        });
        profiles.push(...rows);
    }
    return profiles;
}

// The feature services own participation rules. Reuse their queries for the
// profile's single-target check instead of duplicating predicates or loading a dashboard.
// In particular, participation differs by feature (registrations, assignments or
// responses); private visibility must follow those existing definitions exactly.
const participationQueries = {
    activity: getActivityParticipationQuery,
    drivers: getDriversParticipationQuery,
    event: getEventParticipationQuery,
    packing: getPackingParticipationQuery,
    survey: getSurveyParticipationQuery,
};

// These limits describe rendered pages, never the total number of memberships.
// Four regions can be requested together, each with at most 24 cards or a parent
// and 24 children. No caller can request an unbounded dashboard through this API.
const OVERVIEW_PAGE_SIZE = 24;
const OVERVIEW_TYPES: EntityType[] = ['survey', 'activity', 'packing', 'drivers', 'event'];

/** Actual ownership, personal headers and direct local groups supply discovery eligibility, never Read. */
export function createPermissionOverviewMembershipQuery(manager: EntityManager, profileId: string,
    collection: OverviewCollection, type: EntityType): SelectQueryBuilder<BaseEntity> {
    if (collection === 'participant') return participationQueries[type](profileId, manager) as SelectQueryBuilder<BaseEntity>;
    profileId = canonicalUuid(profileId);
    const query = getRootRepository(manager, type).createQueryBuilder('entity');
    if (type === ENTITIES.SURVEY) return query.where('entity.owner_id = :overviewProfileId', {overviewProfileId: profileId});
    const personal = manager.getRepository(PermissionPersonalPolicy).createQueryBuilder('overviewPersonal').select('1')
        .where(sqlTextEqual('overviewPersonal.resource_type', ':overviewEntityType'))
        .andWhere('overviewPersonal.resource_id = entity.id')
        .andWhere('overviewPersonal.profile_id = :overviewProfileId');
    const groups = manager.getRepository(PermissionGroup).createQueryBuilder('overviewGroup').select('1')
        .innerJoin(PermissionGroupMember, 'overviewMember', 'overviewMember.group_id = overviewGroup.id')
        .where(sqlTextEqual('overviewGroup.resource_type', ':overviewEntityType'))
        .andWhere('overviewGroup.resource_id = entity.id')
        .andWhere('overviewMember.profile_id = :overviewProfileId');
    query.where(new Brackets(eligible => {
        eligible.where('entity.owner_id = :overviewProfileId')
            .orWhere(`EXISTS (${personal.getQuery()})`).orWhere(`EXISTS (${groups.getQuery()})`);
    })).setParameters({overviewEntityType: type, overviewProfileId: profileId});
    return query;
}

/** Capture only source-owned discovery candidates; Event context candidates add no membership or authority. */
export function permissionOverviewScope(manager: EntityManager, profileId: string, collections: readonly OverviewCollection[],
    type: EntityType): PermissionQueryScope {

    /** Add this captured Profile's discovery/real child-Event candidates to the supplied builder with isolated binds; no read permission or query execution is implied. */
    return function constrainOverviewCandidates(scope) {
        const parameters = manager.createQueryBuilder();
        const eligible: string[] = [];
        for (const collection of collections) {
            const roots = createPermissionOverviewMembershipQuery(manager, profileId, collection, type);
            roots.select(`${roots.alias}.id`, 'id');
            eligible.push(`${scope.alias}.id IN ${composedSubquery(parameters, roots, `discovery_${collection}_${type}`)}`);
            if (type !== 'event') continue;

            // Independently readable context Events need not themselves belong to this overview collection.
            for (const childType of OVERVIEW_TYPES) {
                const eventColumn = getRootEventColumn(manager, childType);
                if (!eventColumn) continue;
                const children = createPermissionOverviewMembershipQuery(manager, profileId, collection, childType);
                const eventId = `${children.alias}.${manager.dataSource.driver.escape(eventColumn)}`;
                children.innerJoin(getRootRepository(manager, 'event').metadata.tablePath, 'contextTarget', `contextTarget.id = ${eventId}`)
                    .select('contextTarget.id', 'id');
                eligible.push(`${scope.alias}.id IN ${composedSubquery(parameters, children, `context_${collection}_${childType}`)}`);
            }
        }
        scope.where(eligible.length ? `(${eligible.join(' OR ')})` : '1 = 0', parameters.getParameters());
    };
}

/** Flatten serialized ORM authorization relations into named CTE inputs before overview materialization.
 * String bodies preserve each relation's private WITH scope; no nested TypeORM CTE builder is installed. */
function permissionOverviewExpressions(manager: EntityManager, read: PermissionOverviewPlacementRelations,
    parameters: ObjectLiteral, description?: PermissionOverviewRelations['description']): OverviewSource['expressions'] {
    const host = manager.createQueryBuilder();
    const expressions: OverviewSource['expressions'] = [];
    for (const type of OVERVIEW_TYPES) {
        if (type === ENTITIES.SURVEY || !read[type]) continue;
        expressions.push({alias: `overviewRead_${type}`, query: composedSubquery(host, read[type], `read_${type}`)});
        if (description) expressions.push({alias: `overviewDescription_${type}`, query: composedSubquery(host, description[type], `description_${type}`)});
    }
    Object.assign(parameters, host.getParameters());
    return expressions;
}

/**
 * Project memberships to a common SQL shape without hydrating their relations.
 * Shared membership factories retain their own parameter names; the generated
 * UNION composition below namespaces those binds before combining branches.
 */
function overviewRootQuery(manager: EntityManager, profileId: string, collection: OverviewCollection, type: EntityType,
    input: OverviewQuery, includeDescription: boolean, membership?: 'linked-event-context'): SelectQueryBuilder<BaseEntity> {
    const requiresPermission = type !== ENTITIES.SURVEY;

    // Linked Event context reuses the same independently evaluated Read and placement without inventing a registration.
    const query = membership === 'linked-event-context' ? getRootRepository(manager, 'event').createQueryBuilder('entity')
        : createPermissionOverviewMembershipQuery(manager, profileId, collection, type);
    const alias = query.alias;
    if (requiresPermission) {

        // Eligibility is not permission. This inner relation removes denied roots before any searchable predicate.
        query.innerJoin(`overviewRead_${type}`, 'overviewRead', `overviewRead.id = ${alias}.id`);
        if (includeDescription) query.leftJoin(`overviewDescription_${type}`, 'overviewDescription', `overviewDescription.id = ${alias}.id`);
    }

    // Native UUID columns already supply narrow ASCII metadata and indexed parent joins.
    const preference = joinOverviewVisibilityPreference(query, profileId, type, alias);
    query.select(`${alias}.id`, 'id')
        .addSelect(':overviewCardType', 'type')
        .addSelect(preference, 'visibility')
        .setParameter('overviewCardType', type);
    addOverviewArchiveProjection(query, type, 'overviewRead_event');
    addOverviewMatchProjection(query, type, input, requiresPermission && includeDescription);
    return query;
}

/**
 * Compose only ORM-generated branch queries, giving each resource its own bind
 * namespace. TypeORM has no UNION API; its driver's parameter token grammar
 * identifies registered scalar/spread binds without interpolating any values.
 */
function overviewUnionBranch(query: SelectQueryBuilder<BaseEntity>, type: EntityType) {
    const generated = query.getQuery();
    const parameters = query.getParameters();
    const scoped: ObjectLiteral = {};
    const sql = rewriteQueryParameters(generated, namespaceParameter);

    /** Collect only this visited known bind and return its resource namespace; unknown tokens stay unchanged and repeated matches retain their writes. */
    function namespaceParameter(key: string): string | undefined {
        if (!Object.hasOwn(parameters, key)) return;
        const scopedKey = `overview_${type}_${key}`;
        scoped[scopedKey] = parameters[key];
        return scopedKey;
    }
    return {sql, parameters: scoped};
}

/**
 * Read bounded Access shortcuts without changing ordinary Overview membership or totals.
 * The supplied Read and management relations share validated current sources. Apply their
 * intersection with actual managed collection eligibility before any title search or page boundary.
 * Return only an exact resource reference and title with one-row lookahead for the separate pager.
 * The Access read independently rechecks entry.
 */
async function readOverviewAccessEntries(manager: EntityManager, profileId: string, input: OverviewQuery,
    permissions: PermissionOverviewRelations, page: number): Promise<Pick<OverviewReadResult, 'accessEntries' | 'accessPagination'>> {
    const types = (input.type === 'all' ? OVERVIEW_TYPES : [input.type]).filter(type => type !== ENTITIES.SURVEY);
    if (!types.length) return {};
    const parameters: ObjectLiteral = {};
    const branches: string[] = [];
    for (const type of types) {
        const query = createPermissionOverviewMembershipQuery(manager, profileId, 'owner', type);
        const root = query.alias;
        query.select(`${root}.id`, 'id').addSelect(`${root}.title`, 'title')
            .addSelect(':overviewAccessType', 'type').setParameter('overviewAccessType', type);

        query.innerJoin(composedSubquery(query, permissions.read[type], 'discoveryRead'), 'ordinaryAdmitted', `ordinaryAdmitted.id = ${root}.id`)
            .innerJoin(composedSubquery(query, permissions.access[type], 'discoveryAccess'), 'accessAdmitted', `accessAdmitted.id = ${root}.id`);
        if (input.q) {
            query.andWhere(`LOWER(CONVERT(${root}.title USING utf8mb4)) COLLATE utf8mb4_bin LIKE :overviewAccessTitle ESCAPE '!'`,
                {overviewAccessTitle: overviewSearchPattern(input.q)});
        }
        const branch = overviewUnionBranch(query, type);
        branches.push(branch.sql);
        Object.assign(parameters, branch.parameters);
    }

    // A stable type/ID tie-break traverses identical titles; one extra row decides whether another Access page exists.
    const entries = await manager.createQueryBuilder()
        .addCommonTableExpression(branches.join('\nUNION ALL\n'), 'overview_access_entries')
        .from('overview_access_entries', 'entry').select('entry.id', 'id').addSelect('entry.type', 'type').addSelect('entry.title', 'title')
        .orderBy('LOWER(CONVERT(entry.title USING utf8mb4)) COLLATE utf8mb4_bin').addOrderBy('entry.type').addOrderBy('entry.id')
        .offset((page - 1) * OVERVIEW_PAGE_SIZE).limit(OVERVIEW_PAGE_SIZE + 1)
        .setParameters(parameters).getRawMany<OverviewAccessEntryRow>();
    return {accessEntries: entries.slice(0, OVERVIEW_PAGE_SIZE)
        .map(entry => ({resource: {resourceType: entry.type, resourceId: entry.id}, title: entry.title})),
        accessPagination: {page, hasPrevious: page > 1, hasNext: page < 1_000_000 && entries.length > OVERVIEW_PAGE_SIZE}};
}

/** Build heterogeneous membership with native CTEs and one composition of ORM-generated UNION branches. */
function overviewSource(manager: EntityManager, profileId: string, input: OverviewQuery, read: PermissionOverviewPlacementRelations,
    description?: PermissionOverviewRelations['description']): OverviewSource {
    const branches: string[] = [];
    const parameters: ObjectLiteral = {};

    // Branch-local namespaces prevent a later resource from replacing an earlier
    // type/profile/search bind. Ordinary membership callers keep their existing API.
    for (const type of OVERVIEW_TYPES) {
        if (type === ENTITIES.SURVEY ? !description : !read[type]) continue;
        const query = overviewRootQuery(manager, profileId, input.collection, type, input, !!description);
        const branch = overviewUnionBranch(query, type);
        branches.push(branch.sql);
        Object.assign(parameters, branch.parameters);
    }

    // Parent membership is a small event-only relation. Joining the complete
    // heterogeneous union again would materialize every child a second time.
    const eventQuery = overviewRootQuery(manager, profileId, input.collection, 'event', input, !!description);

    // This is the single SQL translation of isHiddenInOverview. Parent preference
    // does not occur here: only shared parent archival affects a child's default.
    return {
        expressions: [...permissionOverviewExpressions(manager, read, parameters, description),
            {alias: 'overview_roots', query: branches.join('\nUNION ALL\n')},
            {alias: 'overview_eligible', query: overviewPlacementQuery(manager, 'overview_roots')},
            {alias: 'overview_event_roots', query: eventQuery},
            {alias: 'overview_events', query: overviewPlacementQuery(manager, 'overview_event_roots')},
        ],
        parameters,
    };
}

/** Project personal placement without turning the CTE itself into a handwritten query. */
function overviewPlacementQuery(manager: EntityManager, source: string): SelectQueryBuilder<ObjectLiteral> {

    // source is one of the private CTE identifiers above, never request input.
    return manager.createQueryBuilder().from(source, 'root').select('root.*')
        .addSelect(overviewHiddenCondition('root.visibility', 'root.effectiveArchived'), 'overviewHidden');
}

/**
 * Compute search as a boolean while reading the root, before UNION materialization.
 * Copying TEXT descriptions into temporary tables forced disk-backed work even
 * for a 24-card page. Only matching and identity fields belong in this stage;
 * even titles are loaded after grouping so wide strings cannot inflate it.
 */
function addOverviewMatchProjection(builder: SelectQueryBuilder<BaseEntity>, type: EntityType, query: OverviewQuery, protectedDescription = false): void {
    const alias = builder.alias;
    const conditions: string[] = [];
    if (query.type !== 'all' && query.type !== type) {
        builder.addSelect('0', 'matches');
        return;
    }
    if (query.q) {

        // Use an explicit escape character rather than depending on the server's
        // NO_BACKSLASH_ESCAPES mode. A user's percent/underscore is ordinary text.
        const pattern = overviewSearchPattern(query.q);
        conditions.push(`(
            LOWER(CONVERT(${alias}.title USING utf8mb4)) COLLATE utf8mb4_bin LIKE :overviewPattern ESCAPE '!'
            OR (${protectedDescription ? 'overviewDescription.id IS NOT NULL AND ' : ''}LOWER(CONVERT(COALESCE(${alias}.description, '') USING utf8mb4)) COLLATE utf8mb4_bin LIKE :overviewPattern ESCAPE '!')
            OR CONVERT(:overviewCardType USING utf8mb4) COLLATE utf8mb4_bin LIKE :overviewPattern ESCAPE '!'
        )`);
        builder.setParameter('overviewPattern', pattern);
    }
    builder.addSelect(conditions.length ? conditions.join(' AND ') : '1', 'matches');
}

/** Filter both ordinary roots and eligible parents to the requested private placement region. */
function overviewRegionSource(manager: EntityManager, source: OverviewSource, query: OverviewQuery): OverviewSource {
    const placement = {overviewRegionHidden: query.region === 'hidden' ? 1 : 0};
    return {
        expressions: [...source.expressions,
            {alias: 'overview_region', query: manager.createQueryBuilder().from('overview_eligible', 'eligible')
                .select('eligible.*').where('eligible.overviewHidden = :overviewRegionHidden', placement)},
            {alias: 'overview_parent_region', query: manager.createQueryBuilder().from('overview_events', 'parent')
                .select('parent.*').where('parent.overviewHidden = :overviewRegionHidden', placement)},
        ],
        parameters: source.parameters,
    };
}

/**
 * A child is represented by its event only when that event is independently in
 * this same collection and visibility region. Search applies to underlying roots;
 * an event can therefore remain as navigation to a matching child. This mapping
 * occurs before the mixed-grid LIMIT, so large events occupy one overview slot.
 */
function overviewRepresentativeSource(manager: EntityManager, source: OverviewSource): OverviewSource {
    return {
        expressions: [...source.expressions,
        {alias: 'overview_matches', query: manager.createQueryBuilder().from('overview_region', 'item')
                .select('item.*').where('item.matches = :overviewMatchFlag', {overviewMatchFlag: 1})},
        {alias: 'overview_representatives', query: manager.createQueryBuilder().from('overview_matches', 'item')
                .leftJoin('overview_parent_region', 'parent', 'parent.id = item.eventId')
                .select('CASE WHEN parent.id IS NULL THEN item.id ELSE parent.id END', 'id')
                .addSelect('CASE WHEN parent.id IS NULL THEN item.type ELSE parent.type END', 'type')
                .addSelect('CASE WHEN parent.id IS NULL THEN item.eventId ELSE NULL END', 'eventId')
                .addSelect('CASE WHEN parent.id IS NULL THEN item.visibility ELSE parent.visibility END', 'visibility')},
        {alias: 'overview_cards', query: manager.createQueryBuilder().from('overview_representatives', 'representative')
                .select('representative.id', 'id').addSelect('representative.type', 'type')
                .addSelect('representative.eventId', 'eventId').addSelect('representative.visibility', 'visibility')
                .addSelect('COUNT(*)', 'matchingCount').groupBy('representative.id')
                .addGroupBy('representative.type').addGroupBy('representative.eventId').addGroupBy('representative.visibility')},
        ],
        parameters: source.parameters,
    };
}

/** Share main placement and independently readable linked context without granting hidden Event grouping. */
export function profileContributionEventPlacement(manager: EntityManager, profileId: string, read: PermissionOverviewPlacementRelations): OverviewSource {
    const query: OverviewQuery = {collection: 'participant', region: 'main', type: 'all', q: '', page: 1, childPage: 1};
    const placement = overviewRegionSource(manager, overviewSource(manager, profileId, query, read), query);
    const context = overviewRootQuery(manager, profileId, 'participant', 'event', query, false, 'linked-event-context');
    return {...placement, expressions: [...placement.expressions,
        {alias: 'commitment_context_roots', query: context},
        {alias: 'commitment_context_events', query: overviewPlacementQuery(manager, 'commitment_context_roots')},
    ]};
}

/** Clamp the admitted requested page to the bounded collection's last page, retaining page one for an empty collection. */
function clampOverviewPage(page: number, count: number): number {
    return Math.max(1, Math.min(page, Math.ceil(count / OVERVIEW_PAGE_SIZE)));
}

/** Convert one selected display row through the shared card owner and record its private stored placement in the supplied result map. */
function overviewCard(row: OverviewRootRow & OverviewDisplayRow, visibility: Map<string, PersonalVisibility>): Entity {
    const card = convertEntity(row, row.type);
    const preference = row.visibility === 'HIDDEN' ? 'hidden' : row.visibility === 'SHOWN' ? 'shown' : 'default';
    visibility.set(archiveKey(card), preference);
    return card;
}

/** Load full display fields only for a selected page, in at most one query per type. */
async function loadOverviewCards(manager: EntityManager, rows: OverviewRootRow[], visibility: Map<string, PersonalVisibility>,
    permissions: PermissionOverviewRelations): Promise<Entity[]> {
    const fields = new Map<string, OverviewDisplayRow & Partial<PermissionOverviewDescriptionRow>>();

    // Hydrate only selected identities, batching by physical resource table.
    // Wide descriptions/images stay outside membership UNION/pagination queries.
    for (const type of OVERVIEW_TYPES) {
        const ids: string[] = [];
        for (const row of rows) if (row.type === type) ids.push(row.id);
        if (!ids.length) continue;
        const displayQuery = getRootRepository(manager, type).createQueryBuilder('display')
            .select('display.id', 'id').addSelect('display.title', 'title')
            .addSelect('display.header_img', 'headerImg')
            .addSelect('display.owner_id', 'ownerId')
            .where({id: In(ids)});
        if (type !== ENTITIES.SURVEY) {
            displayQuery.leftJoin(composedSubquery(displayQuery, permissions.description[type], 'displayDescription'), 'descriptionRead',
                'descriptionRead.id = display.id')
                .addSelect('CASE WHEN descriptionRead.id IS NOT NULL THEN display.description ELSE NULL END', 'description')
                .addSelect('CASE WHEN descriptionRead.id IS NOT NULL THEN 1 ELSE 0 END', 'descriptionAllowed');
        } else displayQuery.addSelect('display.description', 'description');
        const displayRows = await displayQuery.getRawMany<OverviewDisplayRow & Partial<PermissionOverviewDescriptionRow>>();
        for (const row of displayRows) fields.set(archiveKey({type, id: row.id}), row);
    }

    // Rejoin display data in the page's original mixed order. A disappeared row
    // contributes no placeholder card or new membership.
    const cards: Entity[] = [];
    for (const row of rows) {
        const display = fields.get(archiveKey(row));
        if (display) {
            const card = overviewCard({...row, ...display}, visibility);
            if (row.type !== ENTITIES.SURVEY && Number(display.descriptionAllowed) !== 1) delete card.description;
            cards.push(card);
        } else throw new RootIdentityScopeError();
    }
    return cards;
}

/**
 * Sort representative identities using indexed root lookups after grouping.
 * Keeping title strings outside the membership union avoids large temporary
 * tables for profiles with many linked children. Type-qualified joins preserve
 * polymorphic identities even when two root tables contain the same UUID.
 */
function overviewCardPage(manager: EntityManager, query: OverviewQuery, children = false): SelectQueryBuilder<ObjectLiteral> {
    const page = manager.createQueryBuilder().select('card.*')
        .from(children ? 'overview_region' : 'overview_cards', 'card');

    // Resource-qualified title lookups avoid collisions between table-local IDs
    // while retaining the deterministic title/type/id ordering before LIMIT.
    const titles: string[] = [];
    for (const type of OVERVIEW_TYPES) {
        const alias = `overviewTitle_${type}`;
        const parameter = `overviewTitleType_${type}`;
        page.leftJoin(getRootRepository(manager, type).metadata.tablePath, alias,
            `card.type = :${parameter} AND ${alias}.id = card.id`, {[parameter]: type});
        titles.push(`${alias}.title`);
    }
    const title = `COALESCE(${titles.join(', ')})`;
    page.orderBy(`LOWER(CONVERT(${title} USING utf8mb4)) COLLATE utf8mb4_bin`)
        .addOrderBy('card.type').addOrderBy('card.id')
        .limit(OVERVIEW_PAGE_SIZE)
        .offset(((children ? query.childPage : query.page) - 1) * OVERVIEW_PAGE_SIZE);

    // A child page is constrained to the selected event and current search;
    // representative pages use the already grouped eligible card set.
    if (children) page.where('card.eventId = :overviewSelectedEvent AND card.matches = 1',
        {overviewSelectedEvent: canonicalUuid(query.eventId)});
    return page;
}

/** Count only eligible children of the bounded set of displayed event cards. */
async function overviewChildCounts(manager: EntityManager, source: OverviewSource, eventIds: string[]): Promise<Map<string, OverviewChildCount>> {
    const counts = new Map<string, OverviewChildCount>();
    if (!eventIds.length) return counts;
    const query = manager.createQueryBuilder().from('overview_region', 'child')
        .select('child.eventId', 'eventId')
        .addSelect('COUNT(*)', 'total').addSelect('SUM(child.matches)', 'matching')
        .groupBy('child.eventId')
        .where('child.eventId IN (:...overviewChildEvents)', {overviewChildEvents: eventIds.map(canonicalUuid)});
    const rows = await withOverviewSource(query, source).getRawMany<OverviewChildCount>();
    for (const row of rows) counts.set(row.eventId, row);
    return counts;
}

/** Read one surface using a caller-owned transaction, never an event's full relations. */
async function readOverviewRegion(manager: EntityManager, profileId: string, input: OverviewQuery,
    permissions: PermissionOverviewRelations): Promise<OverviewReadResult> {

    // Navigation is validated and normalized by userController before this DBAL call.
    // Keep a local copy because bounded pagination adjusts page numbers in the read result.
    const query = {...input};
    const source = overviewSource(manager, profileId, query, permissions.read, permissions.description);
    const region = overviewRegionSource(manager, source, query);
    const representatives = overviewRepresentativeSource(manager, region);
    const typeCounts = manager.createQueryBuilder().from('overview_eligible', 'eligible')
        .select('eligible.type', 'type').addSelect('eligible.overviewHidden', 'overviewHidden')
        .addSelect('COUNT(*)', 'total').groupBy('eligible.type').addGroupBy('eligible.overviewHidden');
    const counts = await withOverviewSource(typeCounts, source).getRawMany<OverviewTypeCount>();
    const result: OverviewReadResult = {
        query, items: [], collectionTotal: 0, hiddenTotal: 0, regionTotal: 0,
        matchingTotal: 0, cardTotal: 0, childTotal: 0, types: [], pageSize: OVERVIEW_PAGE_SIZE,
        archiveSnapshot: new Map(), visibility: new Map(), contextEvents: [],
    };
    for (const count of counts) {
        const total = Number(count.total);
        const hidden = Number(count.overviewHidden) === 1;
        result.collectionTotal += total;
        if (hidden) result.hiddenTotal += total;
        if (hidden === (query.region === 'hidden')) {
            result.regionTotal += total;
            result.types.push(count.type);
        }
    }

    // Empty collections need no representative or card queries. Counts still let
    // the renderer distinguish a genuinely empty collection from hidden content.
    if (!result.regionTotal) {
        result.query = {...query, page: 1, childPage: 1, eventId: undefined};
        return result;
    }

    const cardTotals = manager.createQueryBuilder().from('overview_cards', 'card')
        .select('COALESCE(SUM(card.matchingCount), 0)', 'matchingTotal').addSelect('COUNT(*)', 'cardTotal');
    const totals = await withOverviewSource(cardTotals, representatives).getRawOne<OverviewPageCounts>();
    result.matchingTotal = Number(totals!.matchingTotal);
    result.cardTotal = Number(totals!.cardTotal);
    query.page = clampOverviewPage(query.page, result.cardTotal);

    if (query.eventId) {

        // A stale/forged selection cannot act as a container. Its surviving
        // children naturally reappear in the mixed grid through the same query.
        const parent = manager.createQueryBuilder().from('overview_parent_region', 'parent')
            .select('parent.*').where('parent.id = :overviewSelectedEvent',
                {overviewSelectedEvent: canonicalUuid(query.eventId)}).limit(1);
        const parents = await withOverviewSource(parent, region).getRawMany<OverviewRootRow>();
        if (parents.length) {

            // Source loaders and navigation share the canonical stored parent identity after admission.
            query.eventId = parents[0]!.id;
            [result.event] = await loadOverviewCards(manager, parents, result.visibility, permissions);
            const childCounts = await overviewChildCounts(manager, region, [query.eventId]);
            const count = childCounts.get(query.eventId);
            const matching = Number(count?.matching ?? 0);
            result.childTotal = Number(count?.total ?? 0);
            result.event.overview = {total: result.childTotal, matching};
            query.childPage = clampOverviewPage(query.childPage, matching);
            const page = overviewCardPage(manager, query, true);
            const rows = await withOverviewSource(page, region).getRawMany<OverviewRootRow>();
            result.items = await loadOverviewCards(manager, rows, result.visibility, permissions);
            return result;
        }
        query.eventId = undefined;
    }

    query.childPage = 1;
    const page = overviewCardPage(manager, query);
    const rows = await withOverviewSource(page, representatives).getRawMany<OverviewRootRow>();
    const eventIds: string[] = [];
    result.items = await loadOverviewCards(manager, rows, result.visibility, permissions);
    for (const card of result.items) {
        if (card.type === 'event') eventIds.push(card.id);
    }
    const childCounts = await overviewChildCounts(manager, region, eventIds);
    for (const card of result.items) {
        const count = card.type === 'event' ? childCounts.get(card.id) : undefined;
        if (count) card.overview = {total: Number(count.total), matching: Number(count.matching)};
    }
    return result;
}


/** Admit all card relations before search, counts, grouping and pagination on the caller's snapshot. */
export async function getPermissionOverviewPages(manager: EntityManager, profileId: string, queries: readonly OverviewQuery[],
    permissions: PermissionOverviewRelations, accessPage: number): Promise<OverviewReadResult[]> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Permission overview requires its held read snapshot');
    const results: OverviewReadResult[] = [];
    const references: ArchiveReference[] = [];
    const contextIds = new Set<string>();
    for (const query of queries) {
        const result = await readOverviewRegion(manager, profileId, query, permissions);
        if (query.collection === 'owner' && query.region === 'main' && !result.query.eventId) {
            Object.assign(result, await readOverviewAccessEntries(manager, profileId, result.query, permissions, accessPage));
        }
        results.push(result);
        for (const item of result.items) {
            references.push(item);
            if (item.eventId) contextIds.add(item.eventId);
        }
        if (result.event) references.push(result.event);
    }
    const archives = await getArchiveSnapshot(references, manager);
    const contexts: Entity[] = [];
    if (contextIds.size) {
        const parents = getRootRepository(manager, 'event').createQueryBuilder('contextEvent')
            .select('contextEvent.id', 'id').addSelect('contextEvent.title', 'title').addSelect('contextEvent.owner_id', 'ownerId')
            .where({id: In([...contextIds])});
        parents.innerJoin(composedSubquery(parents, permissions.read.event, 'contextRead'), 'contextPermission',
            'contextPermission.id = contextEvent.id');
        for (const parent of await parents.getRawMany<Pick<OverviewDisplayRow, 'id' | 'title' | 'ownerId'>>()) {
            contexts.push(convertEntity(parent, 'event'));
        }
    }
    for (const result of results) {
        result.archiveSnapshot = archives;
        result.contextEvents = contexts;
    }
    return results;
}


/** Test this exact root against the same normalized membership rules used by Overview discovery. */
export async function isPermissionOverviewMember(manager: EntityManager, profileId: string, ref: ArchiveReference): Promise<boolean> {
    const managed = createPermissionOverviewMembershipQuery(manager, profileId, 'owner', ref.type);
    if (await managed.andWhere({id: Equal(ref.id)}).getExists()) return true;
    const participating = createPermissionOverviewMembershipQuery(manager, profileId, 'participant', ref.type);
    return participating.andWhere({id: Equal(ref.id)}).getExists();
}

/**
 * Personal visibility belongs to a profile, not to shared entity state.
 * Only apply preferences to entities already discovered through current membership;
 * a retained preference must never create a card or grant access on its own.
 * Root IDs are polymorphic, so a normal domain DELETE can leave a preference row.
 * That row has no visible effect without an existing, discovered root; newly created
 * or duplicated entities receive fresh UUIDs. Detaching Profile control preserves its preferences.
 * Discover Overview entities through the resource and membership sources.
 */
export async function getVisibilityPreferences(profileId: string, refs: ArchiveReference[]): Promise<Map<string, PersonalVisibility>> {

    // Administration and participation may contain the same root. Resolve its one
    // profile-specific choice once, then apply it to both existing appearances.
    const unique = new Map<string, ArchiveReference>();
    for (const ref of refs) {
        unique.set(archiveKey(ref), ref);
    }
    const references = Array.from(unique.values());
    const preferences = new Map<string, PersonalVisibility>();
    const repository = AppDataSource.getRepository(EntityVisibilityPreference);

    // Bound the OR conditions for large overviews. Each condition includes the profile
    // and the complete type/id pair; separate IN lists could match unintended pairs.
    // An empty reference list naturally performs no query and returns no preferences.
    for (let offset = 0; offset < references.length; offset += 250) {
        const targets: FindOptionsWhere<EntityVisibilityPreference>[] = [];
        for (const ref of references.slice(offset, offset + 250)) {
            targets.push({profile: {id: profileId}, entityType: ref.type, entityId: ref.id});
        }
        const rows = await repository.find({where: targets});
        for (const row of rows) {

            // Translate the storage enum at this boundary. Missing map entries mean
            // 'default'; callers do not need to know how explicit choices are stored.
            const key = archiveKey({type: row.entityType, id: row.entityId});
            preferences.set(key, row.visibility === 'HIDDEN' ? 'hidden' : 'shown');
        }
    }
    return preferences;
}

/** Write one admitted preference on the caller's manager with canonical UUID references and ordinary row tracking. */
export async function setVisibility(profileId: string, ref: ArchiveReference, visibility: PersonalVisibility, manager: EntityManager = AppDataSource.manager): Promise<void> {
    const repository = manager.getRepository(EntityVisibilityPreference);
    const target = {entityType: ref.type, entityId: canonicalUuid(ref.id), profile: {id: canonicalUuid(profileId)}};

    // Absence is the storage representation of the default. The compound identity ensures
    // this statement cannot remove another profile's preference or any shared entity data.
    if (visibility === 'default') {
        await repository.delete(target);
        return;
    }
    const storedVisibility = visibility === 'hidden' ? 'HIDDEN' : 'SHOWN';
    await repository.upsert({...target, visibility: storedVisibility}, ['profile', 'entityType', 'entityId']);
}

/** Replace one migration capability on the caller's already admitted transaction. */
export async function generateMigrationToken(profileId: string, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(Profile);

    // Token generation and its lifetime stay in the established persistence owner.
    const token = generateUniqueToken();
    const expiration = new Date(Date.now() + (3_600_000 * 24));
    await repo.update({id: canonicalUuid(profileId)}, {
        migrationToken: token,
        migrationTokenExpiration: expiration
    });
    return token;
}

/** Read the currently unexpired migration capability and both possible owner relations without consuming it or holding a transfer lock. */
export async function verifyMigrationToken(token: string) {
    const repo = AppDataSource.getRepository(Profile);
    return await repo.findOne({
        where: {
            migrationToken: token,
            migrationTokenExpiration: MoreThan(new Date())
        },
        relations: {
            user: true,
            guest: true,
        }
    });
}

/**
 * Hold the same Profile while the feature checks ownership or consumes its capability.
 * The prepared preview takes the Session first and all existing identity row locks before its
 * first consistent read. Other identity writers retain their original READ COMMITTED entry.
 */
export function withMigrationProfileTransaction<Result>(profileId: string,
    operation: MigrationProfileAction<Result>,
    source?: Pick<Profile, 'userId' | 'guestId'>, recipientId?: number,
    session?: IdentitySessionTransactionEntry): Promise<Result> {

    /** Retain only identity rows here so a legacy root writer can complete its Profile FK checks. */
    async function lockProfile(manager: EntityManager): Promise<Result> {
        const stored = session ? await lockIdentitySession(manager, session.id) : null;
        const profile = await lockProfileForOwner(profileId, manager, source, recipientId);

        // This configured-store read anchors the reviewed transaction's view after all
        // current locks. Its identity and source reads share that one committed view.
        if (session) await session.validate(manager, stored);
        return operation(manager, profile);
    }
    return AppDataSource.transaction(session ? 'REPEATABLE READ' : 'READ COMMITTED', lockProfile);
}

/** Lock supplied owner rows before the selected Profile on an existing transaction.
 * Business callers decide whether the returned profile still belongs to that owner. */
export async function lockProfileForOwner(profileId: string, manager: EntityManager,
    source?: Pick<Profile, 'userId' | 'guestId'>, recipientId?: number): Promise<Profile | null> {

    // Transfers and edits share owner-before-profile ordering with deletion's
    // FK writes. Stable User order also serializes reciprocal transfers.
    const userIds = [...new Set([source?.userId, recipientId].filter((id): id is number => typeof id === 'number'))].sort((a, b) => a - b);
    for (const id of userIds) {
        await lockIdentityOwner({userId: id}, manager);
    }
    if (source?.guestId) {
        await lockIdentityOwner({guestId: source.guestId}, manager);
    }
    return manager.getRepository(Profile).findOne({where: {id: profileId}, lock: {mode: 'pessimistic_write'}});
}

/** Read/retain an identity owner lock on the caller's transaction. */
export async function lockIdentityOwner(profile: Pick<Profile, 'userId' | 'guestId'>, manager: EntityManager): Promise<User | Guest | null> {

    // Transfer prelocks candidate owner rows before its profile; deletion calls
    // this before its FK changes. READ COMMITTED observes prior committed cleanup.
    // A preserved numeric zero is still a User reference; only nullish values mean absence.
    if (profile.userId !== undefined && profile.userId !== null) {
        return manager.getRepository(User).findOne({where: {id: profile.userId}, lock: {mode: 'pessimistic_write'}});
    }
    if (profile.guestId) {
        return manager.getRepository(Guest).findOne({where: {id: profile.guestId}, lock: {mode: 'pessimistic_write'}});
    }
    return null;
}


/** Keep discovery and current re-reads on the same minimal owner-fact projection. */
function profileReferenceQuery(manager: EntityManager): SelectQueryBuilder<Profile> {
    return manager.getRepository(Profile).createQueryBuilder('profile')
        .select('profile.id', 'id').addSelect('profile.user_id', 'userId').addSelect('profile.guest_id', 'guestId');
}

/** Missing owner columns are failed evidence, never an apparently detached Profile. */
function normalizeProfileReference(row: ProfileReferenceFact): ProfileReferenceFact {
    const validUser = row.userId === null || typeof row.userId === 'number' && Number.isSafeInteger(row.userId);
    const validGuest = row.guestId === null || isUuidIdentity(row.guestId);
    if (!isUuidIdentity(row.id) || !validUser || !validGuest) throw new Error('Profile reference facts are incomplete');
    return {id: row.id, userId: row.userId, guestId: row.guestId};
}

/**
 * Read the exact roster of the caller's already locked account or Guest before its deletion.
 * The same Profile rows survive the owner FK change. No Session or domain authority is inferred here.
 */
export async function readOwnedProfileReferences(manager: EntityManager,
    owner: Pick<Profile, 'userId' | 'guestId'>): Promise<readonly ProfileReferenceFact[]> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Profile roster requires its held identity transaction');
    const query = profileReferenceQuery(manager);
    if (owner.userId != null) query.where('profile.user_id = :ownerId', {ownerId: owner.userId});
    else if (owner.guestId) query.where('profile.guest_id = :ownerId', {ownerId: canonicalUuid(owner.guestId)});
    else throw new TypeError('Profile roster requires its stored owner');
    const rows = await query.orderBy('profile.id', 'ASC').getRawMany<ProfileReferenceFact>();
    const references = new Map<string, ProfileReferenceFact>();
    collectProfileReferences(references, rows);
    return [...references.values()];
}

/** Merge real persisted identities, refusing two textual keys that spell the same application UUID. */
function collectProfileReferences(result: Map<string, ProfileReferenceFact>, rows: readonly ProfileReferenceFact[]): void {
    for (const row of rows) {
        const fact = normalizeProfileReference(row);
        const key = uuidKey(fact.id);
        const previous = result.get(key);
        if (previous && previous.id !== fact.id) throw new ProfileReferenceScopeError('ambiguous-profile');
        result.set(key, fact);
    }
}

/**
 * Resolve only requested minimal Profile facts on the caller's snapshot in bounded canonical UUID batches.
 * These reads retain the actual owner evidence needed by subsequent lock planning; they do not grant authority
 * or replace current locked rereads with the earlier discovery snapshot.
 */
export async function getProfileReferences(manager: EntityManager = AppDataSource.manager, profileIds: readonly string[]): Promise<readonly ProfileReferenceFact[]> {
    if (!Array.isArray(profileIds)) throw new TypeError('Profile references must be an array');
    for (const id of profileIds) if (!isUuidIdentity(id)) throw new TypeError('Profile references require complete UUID identities');
    const ids = [...new Set(profileIds.map(uuidKey))].sort();
    const result = new Map<string, ProfileReferenceFact>();
    const batchSize = settings.value.identityLookupBatchSize;

    // Keep discovery before existing owner/Profile locking and retain the same minimal factual projection.
    for (let offset = 0; offset < ids.length; offset += batchSize) {
        const rows = await constrainProfileIdentities(profileReferenceQuery(manager), ids.slice(offset, offset + batchSize))
            .getRawMany<ProfileReferenceFact>();
        collectProfileReferences(result, rows);
    }
    return ids.flatMap(id => result.has(id) ? [result.get(id)!] : []);
}

/** Add only the admitted canonical Profile set without replacing the query's existing source constraints. */
function constrainProfileIdentities(query: SelectQueryBuilder<Profile>, ids: readonly string[]): SelectQueryBuilder<Profile> {
    return query.andWhere({id: In([...new Set(ids.map(canonicalUuid))])});
}

/**
 * Read current delivery details for an exact, already selected Profile set after an Access Save commits.
 * Fetch the actual current controller and its address together in bounded identity batches. A User
 * association is authoritative when present, so it cannot fall back to a prior Guest address.
 */
export async function getProfilePermissionNoticeContacts(profileIds: readonly string[]): Promise<ProfilePermissionNoticeContact[]> {
    const ids = [...new Set(profileIds.map(uuidKey))];
    const contacts: ProfilePermissionNoticeContact[] = [];
    const batchSize = settings.value.identityLookupBatchSize;
    for (let offset = 0; offset < ids.length; offset += batchSize) {
        const query = profileReferenceQuery(AppDataSource.manager)
            .leftJoin('profile.user', 'noticeUser').leftJoin('profile.guest', 'noticeGuest')
            .addSelect('profile.name', 'name')
            .addSelect('CASE WHEN profile.user_id IS NOT NULL THEN noticeUser.email ELSE noticeGuest.email END', 'email');
        contacts.push(...await constrainProfileIdentities(query, ids.slice(offset, offset + batchSize))
            .getRawMany<ProfilePermissionNoticeContact>());
    }
    return contacts;
}

/** Admit an owning Profile FK to ordinary canonical equality without reading its namespace or contacts. */
export function profileReference(profileId: string) {
    return profileId ? Equal(canonicalUuid(profileId)) : In<string>([]);
}

/**
 * Retain the complete admitted Profile-reference scope before resource locks or Profile FK writes.
 * Existing actor/Session admission precedes this operation. It owns no transaction and must run
 * at the command's entry, never as a late correction inside an already resource/FK-locked callback.
 * Only actual Profile facts/FKs belong in this scope; immutable creator UUID evidence alone does not.
 */
export async function lockProfileReferences(manager: EntityManager, profileIds: readonly string[],
    candidateProfileIds: readonly string[] = []): Promise<readonly ProfileReferenceFact[]> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Profile reference locking requires an active transaction');
    if (!Array.isArray(profileIds)) throw new TypeError('Profile references must be an array');
    const requiredProfileIds = profileIds.slice();
    const submitted = [...requiredProfileIds, ...candidateProfileIds];
    const discovered = await getProfileReferences(manager, submitted);
    const ids = [...new Set(submitted.map(uuidKey))].sort();
    const required = new Set(requiredProfileIds.map(uuidKey));
    const byId = new Map(discovered.map(profile => [uuidKey(profile.id), profile]));
    if ([...required].some(id => !byId.has(id))) throw new ProfileReferenceScopeError('missing-profile');

    // Use the actual identity-owner primitive and established User-before-Guest order.
    // Sorting the entire owner set first avoids reciprocal multi-owner lock acquisition.
    const users = new Set(discovered.flatMap(profile => profile.userId === null ? [] : [profile.userId]));
    const guests = new Map<string, string>();
    for (const profile of discovered) {
        if (profile.guestId === null) continue;
        const key = uuidKey(profile.guestId);
        const previous = guests.get(key);

        // Canonical ordering cannot merge distinct binary-text owner keys. Refuse
        // observed ambiguity before locking rather than silently dropping a fence.
        if (previous !== undefined && previous !== profile.guestId) throw new ProfileReferenceScopeError('ambiguous-owner');
        guests.set(key, profile.guestId);
    }
    for (const userId of [...users].sort((left, right) => left - right)) await lockIdentityOwner({userId}, manager);
    for (const guestKey of [...guests.keys()].sort()) await lockIdentityOwner({guestId: guests.get(guestKey)!}, manager);

    const current: ProfileReferenceFact[] = [];

    // Shared Profile reads are current even after stale discovery. A control change to
    // another planned owner is revalidated normally; never chase an unplanned owner late.
    for (const id of ids) {
        const previous = byId.get(id);
        if (!previous) continue;
        const row = await profileReferenceQuery(manager)
            .where('profile.id = :id', {id: previous.id}).setLock('pessimistic_read').getRawOne<ProfileReferenceFact>();
        if (!row) {
            if (required.has(id)) throw new ProfileReferenceScopeError('missing-profile');
            continue;
        }
        const fact = normalizeProfileReference(row);
        if (fact.userId !== null && !users.has(fact.userId)
            || fact.guestId !== null && guests.get(uuidKey(fact.guestId)) !== fact.guestId) {
            throw new ProfileReferenceScopeError('unplanned-owner');
        }
        current.push(fact);
    }
    return current;
}

// This private callback registry admits only the exact reference set whose SQL owner/Profile
// locks were just acquired. It is not authorization, a Session mirror or a substitute for locks.
const profileReferenceScopes = new WeakMap<EntityManager, ProfileReferenceLockState>();

// Entry reservation rejects overlap before the asynchronous locking phase. It contains
// no facts and never satisfies a reference assertion or claims that SQL locks exist.
const profileReferenceEntries = new WeakSet<EntityManager>();

/**
 * Compose the actual reference locks with the command's body on one transaction/connection.
 * The transaction owner controls commit/rollback; this callback must not commit, restart or
 * nest its transaction or mutate Profiles. Profile edits retain their existing identity owner.
 * Access checks submitted candidates after current scoped admission. The retained facts contain
 * only actual locked Profiles, and a candidate that also belongs to the strict scope remains required.
 */
export async function withProfileReferenceLocks<Result>(manager: EntityManager, profileIds: readonly string[],
    action: ProfileReferenceAction<Result>, candidateProfileIds: readonly string[] = []): Promise<Result> {
    if (profileReferenceEntries.has(manager)) throw new Error('Profile reference scopes cannot be nested, overlapped or extended');
    const runner = manager.queryRunner;
    if (!runner?.isTransactionActive || runner.isReleased) throw new Error('Profile reference locking requires an active transaction');
    profileReferenceEntries.add(manager);
    try {
        const locked = await lockProfileReferences(manager, profileIds, candidateProfileIds);
        if (manager.queryRunner !== runner || !runner.isTransactionActive || runner.isReleased) {
            throw new Error('Profile reference locking requires the same active transaction');
        }
        const facts = locked.map(fact => Object.freeze({...fact}));

        // Register only after the real database locks exist, never from caller flags or structural evidence.
        profileReferenceScopes.set(manager, {runner, facts: new Map(facts.map(fact => [uuidKey(fact.id), fact]))});
        return await action(Object.freeze(facts));
    } finally {

        // The callback lifetime cannot admit later writes when a manager/connection is reused.
        profileReferenceScopes.delete(manager);
        profileReferenceEntries.delete(manager);
    }
}

/** Verify mechanical containment in the real entry's retained reference set; this never grants permission. */
export function assertProfileReferenceScope(manager: EntityManager, profileIds: readonly string[]): readonly ProfileReferenceFact[] {
    const scope = profileReferenceScopes.get(manager);
    if (!scope || manager.queryRunner !== scope.runner || !scope.runner.isTransactionActive || scope.runner.isReleased) {
        throw new ProfileReferenceScopeError('unplanned-profile');
    }

    // Empty sets still require the actual entry callback; a root-only legacy transaction is not an entry.
    if (!Array.isArray(profileIds)) throw new ProfileReferenceScopeError('unplanned-profile');
    for (const id of profileIds) {
        if (!isUuidIdentity(id) || !scope.facts.has(uuidKey(id))) throw new ProfileReferenceScopeError('unplanned-profile');
    }
    return profileIds.map(id => scope.facts.get(uuidKey(id))!);
}

/** Assign the selected account FK on the supplied/default manager; source detachment, ownership admission and token retirement remain with the transfer operation. */
export async function addProfileToUser(profileId: string, userId: number, em?: EntityManager) {
    const repo = em ? em.getRepository(Profile) : AppDataSource.getRepository(Profile);
    await repo.update({id: canonicalUuid(profileId)}, {
        user: {id: userId},
    })
}

/** Clear a profile's existing account/guest association and default flag.
 * Return the former owner for shared feature cleanup, using the caller's
 * transaction when supplied; absent profiles/associations remain undefined. */
export async function removeProfileFromOwner(profileId: string, em?: EntityManager) {

    // Read both possible ownership relations through the same selected manager.
    const repo = em ? em.getRepository(Profile) : AppDataSource.getRepository(Profile);
    const profile = await repo.findOne({where: {id: profileId}, relations: {user: true, guest: true}});
    let owner;

    // Preserve user-first selection and clear only that stored association.
    if (profile?.user) {
        owner = profile.user;
        await repo.update({id: canonicalUuid(profileId)}, {user: null, defaultForOwner: false});
    } else if (profile?.guest) {
        owner = profile.guest;
        await repo.update({id: canonicalUuid(profileId)}, {guest: null, defaultForOwner: false});
    }

    return owner;
}

/** Clear only this Profile's migration capability/expiry on the selected manager, preserving all other Profile state. */
export async function removeMigrationToken(profileId: string, em?: EntityManager) {
    const repo = em ? em.getRepository(Profile) : AppDataSource.getRepository(Profile);
    await repo.update({id: canonicalUuid(profileId)}, {migrationToken: null, migrationTokenExpiration: null});
}

/** Move ownership and retire its token on the supplied transaction, or one standalone transaction. */
export async function moveProfileToUserTx(profileId: string, userId: number, manager?: EntityManager) {

    /** Preserve the existing mutation order; feature admission and cleanup use the same manager when supplied. */
    async function moveProfile(em: EntityManager) {

        // Clear the source/default relationship before assigning the destination.
        const owner = await removeProfileFromOwner(profileId, em);
        await addProfileToUser(profileId, userId, em);

        // Retire the same capability before any transfer transaction can commit.
        await removeMigrationToken(profileId, em);
        return owner;
    }
    return manager ? moveProfile(manager) : AppDataSource.transaction(moveProfile);
}

/** Read then delete the selected account on the caller's manager and return its prior row or null; feature confirmation, mail and cleanup decisions stay upstream. */
export async function deleteUser(userId: number, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(User);
    const deleted = await repo.findOneBy({id: userId});
    await repo.delete({id: userId});
    return deleted;
}

/** Read then delete the selected guest on the caller's manager and return its prior row or null without selecting a Session transition. */
export async function deleteGuest(guestId: string, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(Guest);
    const deleted = await repo.findOneBy({id: guestId});
    await repo.delete({id: canonicalUuid(guestId)});
    return deleted;
}

/** Read the supplied account's stored Profile roster on the selected manager without enforcing or changing its default selection. */
export async function getProfilesForUser(userId: number, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(Profile);
    return await repo.findBy({user: {id: userId}});
}

/** Update the exact supplied name on the caller's connection. */
export async function updateProfileName(profileId: string, name: string, manager: EntityManager = AppDataSource.manager) {

    // Atomic editing supplies its completion manager; other callers retain the
    // ordinary sparse write without starting another transaction.
    const repo = manager.getRepository(Profile);
    await repo.update({id: canonicalUuid(profileId)}, {name: name});
}

/** Change a profile's default flag atomically, clearing peer defaults only when selecting it. */
export async function updateProfileDefault(profileId: string, isDefault: boolean, manager?: EntityManager) {

    /** Clear defaults for this profile's stored account/guest owner before updating the selected row. */
    async function saveDefault(em: EntityManager): Promise<void> {
        const repo = em.getRepository(Profile);
        if (isDefault) {

            // Remove all other defaults for the owner of this profile if a new one is set
            const profile = await repo.findOneByOrFail({id: profileId});
            if (profile.userId !== undefined && profile.userId !== null) {

                // The equality operator keeps zero present while TypeORM maps
                // the User relation to its existing stored foreign key.
                await repo.update({user: {id: Equal(profile.userId)}}, {defaultForOwner: false});
            }
            if (profile.guestId) {
                await repo.update({guest: {id: canonicalUuid(profile.guestId)}}, {defaultForOwner: false});
            }
        }

        // Unselecting skips peer lookups/updates entirely; selecting preserves
        // the existing user and guest owner branches in their original order.
        await repo.update({id: canonicalUuid(profileId)}, {defaultForOwner: isDefault});
    }

    // A supplied manager is already inside the approved editing transaction.
    // Direct DBAL callers retain the existing standalone default transaction.
    if (manager) await saveDefault(manager);
    else await AppDataSource.transaction(saveDefault);
}

/** Persist a new account-linked Profile with the supplied validated name; creation neither selects it nor changes another Profile's default flag. */
export async function createProfile(userId: number, name: string) {
    const repo = AppDataSource.getRepository(Profile);
    const profile = repo.create({id: generateUniqueId(), user: {id: userId}, name,
        migrationToken: null, migrationTokenExpiration: null});
    profile.userId = userId;
    await repo.createQueryBuilder().insert().values(profile).useTransaction(true).execute();
    profile.defaultForOwner = Boolean(profile.defaultForOwner);
    return profile;
}

/** Read the same full account/profile projection used by provider identity policy. */
export function findOidcAccount(oidcIssuer: string, oidcSub: string): Promise<User | null> {
    return AppDataSource.getRepository(User).findOne({where: oidcIdentityWhere(oidcIssuer, oidcSub), relations: {profiles: true}});
}

/** Read the email candidate on the caller's transaction, optionally fencing its
 * account row before loading the unchanged profile roster. Identity policy stays
 * with the feature operation; locking never activates or replaces a binding. */
export async function findOidcEmailAccount(email: string, manager: EntityManager = AppDataSource.manager,
    lock = false): Promise<User | null> {

    // Only the account row needs the write fence. Separate roster loading keeps
    // profile rows out of the new linking lock while retaining their projection.
    const user = await manager.getRepository(User).findOne({where: {email},
        ...(lock ? {lock: {mode: 'pessimistic_write' as const}} : {relations: {profiles: true}})});
    if (user && lock) user.profiles = await getProfilesForUser(user.id, manager);
    return user;
}

/** Raw uniqueness evidence; the identity owner chooses any fallback address. */
export function accountEmailExists(email: string): Promise<boolean> {
    return AppDataSource.getRepository(User).exists({where: {email}});
}

/** Run caller-owned User work on the existing datasource transaction and default isolation. */
export function withUserTransaction<T>(operation: DatabaseManagerAction<T>): Promise<T> {
    return AppDataSource.transaction(operation);
}

/** Persist the selected account values and propagate native constraint evidence. */
export function saveOidcAccount(user: User, manager: EntityManager = AppDataSource.manager): Promise<User> {
    return manager.getRepository(User).save(user);
}

/** Insert a newly provisioned Profile before the account, preserving the established relation-copy order. */
export async function saveProvisionedProfile(profile: Profile, manager: EntityManager): Promise<Profile> {

    // Provisioning owns this new Profile object; normalize only its actual UUID roles.
    // User IDs, provider evidence and Session state are outside this operation.
    if (profile.guest) profile.guest.id = canonicalUuid(profile.guest.id);
    const repository = manager.getRepository(Profile);

    // This creation-only owner never upgrades a candidate collision into an existing-row update.
    // Project only its finite returned relationships; do not change OIDC's account-copy/provision order.
    profile.id = profile.id === undefined ? generateUniqueId() : canonicalUuid(profile.id);
    profile.migrationToken ??= null;
    profile.migrationTokenExpiration ??= null;
    if (profile.user?.id !== undefined) profile.userId = profile.user.id;
    if (profile.guest) profile.guestId = profile.guest.id;
    await repository.createQueryBuilder().insert().values(profile).useTransaction(true).execute();
    profile.defaultForOwner = Boolean(profile.defaultForOwner);
    return profile;
}

/** Materialize caller-selected records with the original ORM relation-copy semantics. */
export function prepareOidcRecords(manager: EntityManager, values: DeepPartial<User>,
    profileValues: Pick<Profile, 'name' | 'defaultForOwner'>) {
    const user = manager.getRepository(User).create(values);
    const profile = manager.getRepository(Profile).create({...profileValues, user});
    return {user, profile};
}
