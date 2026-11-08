import type {EntityManager, ObjectLiteral, SelectQueryBuilder} from 'typeorm';
import type {PermissionDiscoveryRequest, PermissionOverviewRelations, PermissionOverviewResult} from '../../../types/PermissionDiscoveryTypes';
import type {PermissionRecipient} from '../../../types/PermissionPolicyTypes';
import type {EntityType} from '../../../types/UtilTypes';
import type {Entity, OverviewCollection, OverviewQuery, OverviewReadResult} from '../../../types/UserTypes';
import {archiveKey} from '../archive/policy';
import {getPermissionOverviewPages, permissionOverviewScope} from '../database/services/UserService';
import {APIError} from '../lib/errors';
import {isUuidIdentity, uuidKey} from '../lib/util';
import {withPermissionQueryOnManager} from './evaluator';
import {withPermissionActorRead} from './reading';

const overviewTypes: readonly EntityType[] = ['survey', 'activity', 'packing', 'drivers', 'event'];

/** Capture the existing bounded navigation contract before actor admission can yield. */
function captureNavigation(queries: readonly OverviewQuery[]): readonly OverviewQuery[] {
    if (!Array.isArray(queries) || queries.length > 4) throw new APIError('Invalid overview navigation', {}, 400);
    const regions = new Set<string>();
    return queries.map(query => {
        // Validate and detach every scalar now; caller mutation during snapshot admission cannot alter the query.
        if (!query || !['owner', 'participant'].includes(query.collection) || !['main', 'hidden'].includes(query.region)
            || query.type !== 'all' && !overviewTypes.includes(query.type) || typeof query.q !== 'string' || query.q.length > 200
            || !Number.isInteger(query.page) || query.page < 1 || query.page > 1_000_000
            || !Number.isInteger(query.childPage) || query.childPage < 1 || query.childPage > 1_000_000
            || query.eventId !== undefined && !isUuidIdentity(query.eventId)) {
            throw new APIError('Invalid overview navigation', {}, 400);
        }
        const key = `${query.collection}:${query.region}`;
        if (regions.has(key)) throw new APIError('Duplicate overview region', {}, 400);
        regions.add(key);
        return Object.freeze({collection: query.collection, region: query.region, type: query.type, q: query.q.trim(),
            page: query.page, childPage: query.childPage, ...(query.eventId ? {eventId: uuidKey(query.eventId)} : {})});
    });
}

/** Ask the existing evaluator for one complete authorized relation; failed sources never become empty cards. */
async function readRelation(manager: EntityManager, recipient: PermissionRecipient, collections: readonly OverviewCollection[],
    type: EntityType, description: boolean): Promise<SelectQueryBuilder<ObjectLiteral>> {
    if (!recipient.profileId) throw new TypeError('Discovery relations require an admitted Profile');
    const requiredPairs = [{capability: 'resource.read', responsibility: 'use'}] as const;
    const result = await withPermissionQueryOnManager(manager, {resourceType: type, recipient, context: 'ordinary',
        requiredPairs: description ? [...requiredPairs, {capability: 'description.read', responsibility: 'use'}] : requiredPairs},
    permissionOverviewScope(manager, recipient.profileId, collections, type), async function retainAuthorizedRelation(query) {
        return query.select(`${query.alias}.id`, 'id');
    });
    if (result.status !== 'complete') throw new APIError('Overview permission source unavailable', {}, 503);
    return result.value;
}

/** Build per-kind Read and information relations using one actor and one complete current snapshot. */
async function overviewRelations(manager: EntityManager, recipient: PermissionRecipient,
    collections: readonly OverviewCollection[]): Promise<PermissionOverviewRelations> {
    /** Keep every query on the held manager, without concurrent requests on its single connection. */
    async function relations(type: EntityType) {
        return {read: await readRelation(manager, recipient, collections, type, false),
            description: await readRelation(manager, recipient, collections, type, true)};
    }
    const survey = await relations('survey');
    const activity = await relations('activity');
    const packing = await relations('packing');
    const drivers = await relations('drivers');
    const event = await relations('event');
    return {read: {survey: survey.read, activity: activity.read, packing: packing.read, drivers: drivers.read, event: event.read},
        description: {survey: survey.description, activity: activity.description, packing: packing.description,
            drivers: drivers.description, event: event.description}};
}

/** Emit only independently readable parent context; raw lifecycle and association snapshots remain internal. */
function projectOverview(result: OverviewReadResult): PermissionOverviewResult {
    const parents = new Map(result.contextEvents.map(parent => [uuidKey(parent.id), parent]));
    /** Preserve selected placement while removing private parent identity, including its otherwise useful link. */
    function card(source: Entity): Entity {
        const projected: Entity = {...source, visibility: result.visibility.get(archiveKey(source)) ?? 'default',
            overviewHidden: result.query.region === 'hidden'};
        if (source.eventId) {
            const parent = parents.get(uuidKey(source.eventId));
            if (parent) projected.eventContext = {title: parent.title, url: parent.url};
            else delete projected.eventId;
        }
        return projected;
    }
    return {query: {...result.query}, items: result.items.map(card), ...(result.event ? {event: card(result.event)} : {}),
        collectionTotal: result.collectionTotal, hiddenTotal: result.hiddenTotal, regionTotal: result.regionTotal,
        matchingTotal: result.matchingTotal, cardTotal: result.cardTotal, childTotal: result.childTotal,
        types: [...result.types], pageSize: result.pageSize};
}

/** Staged ordinary discovery at its actual overview owner, without activating callers against unconverted storage.
 * Membership selects candidates; shared normalized Read authorizes all SQL-visible roots before search and paging. */
export function readPermissionOverview(request: PermissionDiscoveryRequest): Promise<PermissionOverviewResult[]> {
    const queries = captureNavigation(request.queries);
    return withPermissionActorRead(request.session, async function readOverview(manager, recipient) {
        // The common owner has checked current Profile control on this held snapshot; SQL authorization follows here.
        if (!recipient.profileId) throw new APIError('Overview requires a controlled Profile', {}, 401);
        if (!queries.length) return [];
        const collections = [...new Set(queries.map(query => query.collection))];
        const permissions = await overviewRelations(manager, recipient, collections);
        const results = await getPermissionOverviewPages(manager, recipient.profileId, queries, permissions);
        return results.map(projectOverview);
    });
}
