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
 * Reads bounded Overview pages, archived placement and Profile visibility on the caller’s snapshot.
 * Shared feature queries supply candidate memberships, while caller-prepared permission relations qualify
 * ordinary roots, descriptions, Access shortcuts and independently readable Event context before paging.
 * Retained contributions reuse the same Event placement. Writes store one private placement preference
 * on the supplied manager after the caller has checked membership. Feature owners build the public response.
 */

import {Brackets, Equal, In, type EntityManager, type FindOptionsWhere, type ObjectLiteral, type SelectQueryBuilder} from 'typeorm';
import {ENTITIES} from '../../../../../common/lib/entityIdentity';
import {canonicalUuid} from '../../../../../common/lib/uuid';
import type {EntityType} from '../../../../../types/shared/UtilityTypes';
import type {ArchiveReference, PersonalVisibility} from '../../../../../types/server/ArchiveTypes';
import type {
    OverviewAccessEntryRow, OverviewCardRow, OverviewChildCount, OverviewCollection, OverviewDisplayRow,
    OverviewEventContextRow, OverviewPageCounts, OverviewQuery, OverviewReadResult, OverviewRootRow, OverviewSource,
    OverviewTypeCount,
} from '../../../../../types/server/OverviewTypes';
import type {PermissionOverviewPlacementRelations, PermissionOverviewRelations, PermissionQueryScope} from '../../../../../types/server/PermissionTypes';
import {archiveKey} from '../../../archive/policy';
import {AppDataSource} from '../../dataSource';
import {RootIdentityScopeError} from '../../errors';
import type {BaseEntity} from '../../entities/abstract/resources';
import {EntityVisibilityPreference} from '../../entities/archive/EntityVisibilityPreference';
import {PermissionGroup} from '../../entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../../entities/permissions/PermissionGroupMember';
import {PermissionPersonalPolicy} from '../../entities/permissions/PermissionPersonalPolicy';
import {overviewSearchPattern, sqlTextEqual} from '../../utils/textComparison';
import {getActivityParticipationQuery} from '../activity/ActivityService';
import {getEventParticipationQuery} from '../event/EventService';
import {getDriversParticipationQuery} from '../lists/DriverService';
import {getPackingParticipationQuery} from '../lists/PackingService';
import {
    addOverviewArchiveProjection, getArchiveSnapshot, getRootEventColumn, getRootRepository,
    joinOverviewVisibilityPreference, overviewHiddenCondition,
} from '../EntityLifecycleService';
import {composedSubquery, rewriteQueryParameters, withOverviewSource} from '../QueryCompositionService';
import {getSurveyParticipationQuery} from '../SurveyService';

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
    return {accessEntries: entries.slice(0, OVERVIEW_PAGE_SIZE),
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

/**
 * Hydrate the supplied selected roots in page order using at most one query per actual root table.
 * Select descriptions only through the supplied independent Read relation (Survey supplies its own description).
 * Return persisted metadata, placement and descriptive-read evidence to the caller. Missing a selected root on
 * this snapshot fails the read instead of silently changing page membership.
 */
async function loadOverviewRows(manager: EntityManager, rows: OverviewRootRow[],
    permissions: PermissionOverviewRelations): Promise<OverviewCardRow[]> {
    const fields = new Map<string, OverviewDisplayRow>();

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
        const displayRows = await displayQuery.getRawMany<OverviewDisplayRow>();
        for (const row of displayRows) fields.set(archiveKey({type, id: row.id}), row);
    }

    // Rejoin hydrated fields in the page's original mixed order, retaining the held membership and placement.
    const hydrated: OverviewCardRow[] = [];
    for (const row of rows) {
        const display = fields.get(archiveKey(row));
        if (!display) throw new RootIdentityScopeError();
        hydrated.push({...row, ...display});
    }
    return hydrated;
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

    // The Overview controller normalizes the navigation before the caller submits this query.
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
        archiveSnapshot: new Map(), contextEvents: [],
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
            [result.event] = await loadOverviewRows(manager, parents, permissions);
            const childCounts = await overviewChildCounts(manager, region, [query.eventId]);
            const count = childCounts.get(query.eventId);
            const matching = Number(count?.matching ?? 0);
            result.childTotal = Number(count?.total ?? 0);
            result.event.childCounts = {total: result.childTotal, matching};
            query.childPage = clampOverviewPage(query.childPage, matching);
            const page = overviewCardPage(manager, query, true);
            const rows = await withOverviewSource(page, region).getRawMany<OverviewRootRow>();
            result.items = await loadOverviewRows(manager, rows, permissions);
            return result;
        }
        query.eventId = undefined;
    }

    query.childPage = 1;
    const page = overviewCardPage(manager, query);
    const rows = await withOverviewSource(page, representatives).getRawMany<OverviewRootRow>();
    const eventIds: string[] = [];
    result.items = await loadOverviewRows(manager, rows, permissions);
    for (const row of result.items) {
        if (row.type === 'event') eventIds.push(row.id);
    }

    // Return counts for representatives only. Selected-row order and original physical identities stay intact.
    const childCounts = await overviewChildCounts(manager, region, eventIds);
    for (const row of result.items) {
        const count = row.type === 'event' ? childCounts.get(row.id) : undefined;
        if (count) row.childCounts = count;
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
    let contexts: OverviewEventContextRow[] = [];
    if (contextIds.size) {
        const parents = getRootRepository(manager, 'event').createQueryBuilder('contextEvent')
            .select('contextEvent.id', 'id').addSelect('contextEvent.title', 'title').addSelect('contextEvent.owner_id', 'ownerId')
            .where({id: In([...contextIds])});
        parents.innerJoin(composedSubquery(parents, permissions.read.event, 'contextRead'), 'contextPermission',
            'contextPermission.id = contextEvent.id');
        contexts = await parents.getRawMany<OverviewEventContextRow>();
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
