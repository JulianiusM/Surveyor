/** Authorize overview candidate relations before search, counts and pagination, then project only readable parent context. */

import type {EntityManager, ObjectLiteral, SelectQueryBuilder} from 'typeorm';
import type {
    PermissionDiscoveryRequest, PermissionOverviewRelations, PermissionOverviewResult, PermissionRecipient,
} from '../../../types/PermissionTypes';

import type {EntityType} from '../../../types/UtilTypes';
import type {Entity, OverviewCollection, OverviewQuery, OverviewReadResult} from '../../../types/UserTypes';
import type {components} from '../../../types/api/v1';
import {archiveKey} from '../archive/policy';
import {getPermissionOverviewPages, permissionOverviewScope} from '../database/services/UserService';
import {APIError} from '../lib/apiError';
import {isUuidIdentity, uuidKey} from '../lib/util';
import {withPermissionQueryOnManager} from './evaluator';
import {withPermissionActorRead} from './reading';
import {presentEntityCard} from '../lib/entityCards';
import {presentOverviewRegion} from '../overview/presentation';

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
        const results = await readOverviewPages(manager, recipient, queries);
        return results.map(projectOverview);
    });
}

/** Share complete relation construction and bounded reads between internal discovery and actual wire assembly. */
async function readOverviewPages(manager: EntityManager, recipient: PermissionRecipient,
    queries: readonly OverviewQuery[]): Promise<OverviewReadResult[]> {

    // The actor owner already proved current control. Build every SQL authorization predicate before
    // source counts, description search, representative grouping and pagination on this same snapshot.
    if (!recipient.profileId) throw new APIError('Overview requires a controlled Profile', {}, 401);
    if (!queries.length) return [];
    const collections = [...new Set(queries.map(query => query.collection))];
    const permissions = await overviewRelations(manager, recipient, collections);
    return getPermissionOverviewPages(manager, recipient.profileId, queries, permissions);
}

/** Prepare actual Overview regions without inventing card actions or exposing unreadable parent archival state. */
export function readPermissionOverviewViews(request: PermissionDiscoveryRequest): Promise<components['schemas']['OverviewRegion'][]> {
    const queries = captureNavigation(request.queries);
    return withPermissionActorRead(request.session, async function readOverviewViews(manager, recipient) {
        const results = await readOverviewPages(manager, recipient, queries);
        return results.map(read => {
            const content = projectOverview(read);
            const parents = new Set(read.contextEvents.map(parent => uuidKey(parent.id)));
            if (read.event) parents.add(uuidKey(read.event.id));

            /** Archive effects may contain private parent information. Only independent parent Read permits
             * its inherited state; an own direct archive is conclusively true without revealing that parent. */
            function card(source: Entity): components['schemas']['EntityCard'] {
                const snapshot = read.archiveSnapshot.get(archiveKey(source));
                if (!snapshot) throw new APIError('Overview lifecycle source unavailable', {}, 503);
                const parentReadable = !snapshot.root.eventId || parents.has(uuidKey(snapshot.root.eventId));
                const direct = Boolean(snapshot.root.archivedAt);
                const inherited = Boolean(snapshot.parent?.archivedAt);
                return presentEntityCard(source, parentReadable ? {archived: direct || inherited, inheritedArchived: inherited}
                    : direct ? {archived: true} : {});
            }

            // The same actual wire builder serves the live overview. Internal maps, raw identities and
            // action/lifecycle management context never enter this ordinary response.
            return presentOverviewRegion(content, {parent: content.event ? card(content.event) : null,
                items: content.items.map(card)});
        });
    });
}
