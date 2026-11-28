/**
 * Owns prepared normalized-permission Overview discovery and its ordinary wire presentation.
 * Actor control and complete authorized Read/description relations are established on one held
 * snapshot before DBAL search, counts, grouping and paging. Card projection separately limits
 * parent identity and inherited archival information to independently readable Event context.
 * Overview shares the ordinary presentation owner and emits only its currently qualified card actions.
 */


import type {EntityCardContract, OverviewRegionContract} from '../../../../types/shared/ApiSchemas';
import type {EntityManager} from 'typeorm';
import type {PermissionDiscoveryRequest, PermissionOverviewPlacementRelations, PermissionOverviewRelations, PermissionRecipient} from '../../../../types/server/PermissionTypes';

import type {EntityType} from '../../../../types/shared/UtilityTypes';
import type {Entity} from '../../../../types/server/UserTypes';
import type {OverviewCardRow, OverviewCollection, OverviewPresentation, OverviewQuery, OverviewReadResult} from '../../../../types/server/OverviewTypes';

import {archiveKey} from '../../archive/policy';
import {getPermissionOverviewPages, permissionOverviewScope} from '../../database/services/overview/OverviewService';
import {APIError} from '../../lib/errors';
import {isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {getPreparedPermissionBatchOnManager, withPermissionQueryVariantsOnManager} from '../evaluation/evaluator';
import {getPermissionOperation, getPermissionPairs} from '../catalogue/catalogue';
import {isPermissionManagementResponsibility} from '../catalogue/values';
import {preparedPermissionsAllow} from '../evaluation/compilation';
import {permissionDuplicateAvailability, permissionOperationAllowed, withPermissionActorRead} from '../reading/reading';
import {convertEntity, presentEntityCard} from '../../lib/presentation/entityCards';
import {presentOverviewRegion} from '../../overview/presentation';
import {getArchiveStates} from '../../archive/lifecycle';

const overviewTypes: readonly EntityType[] = ['survey', 'activity', 'packing', 'drivers', 'event'];

/** Capture the prepared Access panel's page independently of the ordinary Overview query. */
function captureAccessPage(page = 1): number {
    if (!Number.isInteger(page) || page < 1 || page > 1_000_000) throw new APIError('Invalid Access page', {}, 400);
    return page;
}

/**
 * Capture and validate the supplied Overview navigation before actor admission can await.
 * At most four unique owner/participant and main/hidden regions are allowed. Validate finite types,
 * raw search length, positive bounded page numbers and optional UUID Event identity, then detach
 * and freeze each scalar query, trimming search text and normalizing the Event key. Invalid or
 * duplicate selections throw APIError 400 rather than allowing caller mutation to retarget a read.
 */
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

/**
 * Prepare ordinary Read, description and Access management relations for one host's candidates.
 * The existing query owner captures that candidate scope once and validates its complete source
 * vocabulary once on the caller's held snapshot. Description adds its own Read prerequisite rather
 * than narrowing ordinary cards. Missing Profile identity throws; failed source evaluation becomes
 * APIError 503 before either relation can reach later search, counts or pagination.
 */
async function readRelations(manager: EntityManager, recipient: PermissionRecipient, collections: readonly OverviewCollection[],
    type: EntityType) {
    if (!recipient.profileId) throw new TypeError('Discovery relations require an admitted Profile');
    const ordinary = overviewReadVariant(recipient, type);
    const managementPairs = getPermissionPairs(type).filter(pair => isPermissionManagementResponsibility(pair.responsibility));

    // Compile Read and management authority from the same sources. The Access query requires both.
    const result = await withPermissionQueryVariantsOnManager(manager, [ordinary,
        {...ordinary, requiredPairs: [...ordinary.requiredPairs, {capability: 'description.read', responsibility: 'use'}]},
        {...ordinary, context: 'access', requiredPairs: managementPairs, match: 'any'}],
    permissionOverviewScope(manager, recipient.profileId, collections, type),

    /**
     * Retain each independently authorized variant as an ID-only relation for this Overview operation.
     * Input order binds the ordinary and additional-description masks to their existing DBAL roles.
     * Each builder keeps its own private permission join and parameters; no source body, validation
     * handle, shared mutable mask or collection result is returned from this preparation callback.
     */
    async function retainAuthorizedRelations(queries) {
        const [read, description, access] = queries;
        return {read: read!.select(`${read!.alias}.id`, 'id'),
            description: description!.select(`${description!.alias}.id`, 'id'),
            access: access!.select(`${access!.alias}.id`, 'id')};
    });
    if (result.status !== 'complete') throw new APIError('Overview permission source unavailable', {}, 503);
    return result.value;
}

/**
 * Prepare resource-Read and description-Read relations for every Overview kind on one held snapshot.
 * manager and recipient come from actor admission; collections bounds candidate ownership/membership.
 * The per-kind reads are awaited sequentially on the manager's connection, then grouped into the
 * DBAL's read/description maps. Any failed family rejects the complete preparation without fallback.
 */
async function overviewRelations(manager: EntityManager, recipient: PermissionRecipient,
    collections: readonly OverviewCollection[]): Promise<PermissionOverviewRelations> {

    // One connection owns these relation preparations; do not parallelize the per-kind reads.
    const activity = await readRelations(manager, recipient, collections, 'activity');
    const packing = await readRelations(manager, recipient, collections, 'packing');
    const drivers = await readRelations(manager, recipient, collections, 'drivers');
    const event = await readRelations(manager, recipient, collections, 'event');
    return {read: {activity: activity.read, packing: packing.read, drivers: drivers.read, event: event.read},
        description: {activity: activity.description, packing: packing.description,
            drivers: drivers.description, event: event.description},
        access: {activity: activity.access, packing: packing.access, drivers: drivers.access, event: event.access}};
}

/** Select the same independently readable Event context used by the participant Overview. */
export async function overviewParticipationEventRead(manager: EntityManager, recipient: PermissionRecipient) {
    return overviewParticipationRead(manager, recipient, 'event');
}

/** Ordinary Overview cards and retained Event headings use the same independent page-opening requirement. */
function overviewReadVariant(recipient: PermissionRecipient, resourceType: EntityType) {
    return {resourceType, recipient, context: 'ordinary' as const,
        requiredPairs: [{capability: 'resource.read', responsibility: 'use'}] as const};
}

/** Prepare only the ordinary Read relation needed to decide participation placement on this snapshot. */
async function overviewParticipationRead(manager: EntityManager, recipient: PermissionRecipient, type: keyof PermissionOverviewRelations['read']) {
    if (!recipient.profileId) throw new TypeError('Discovery relations require an admitted Profile');
    const result = await withPermissionQueryVariantsOnManager(manager, [overviewReadVariant(recipient, type)],
        permissionOverviewScope(manager, recipient.profileId, ['participant'], type),
        async ([query]) => query!.select(`${query!.alias}.id`, 'id'));
    if (result.status !== 'complete') throw new APIError('Overview permission source unavailable', {}, 503);
    return result.value;
}

/** Qualify parent and selected child types before grouping the retained source keys. */
export async function overviewParticipationPlacement(manager: EntityManager, recipient: PermissionRecipient,
    kinds: readonly (keyof PermissionOverviewRelations['read'])[]): Promise<PermissionOverviewPlacementRelations> {
    const relations: PermissionOverviewPlacementRelations = {};
    for (const kind of new Set(['event' as const, ...kinds])) relations[kind] = await overviewParticipationRead(manager, recipient, kind);
    return relations;
}

/**
 * Project one DBAL Overview result into ordinary content with only independently readable parent context.
 * The result supplies admitted Event names, personal visibility and selected region placement.
 * Preserve items/order/totals and optional selected Event while stripping an unreadable parent ID;
 * raw archive snapshots and source maps remain internal. This projection grants no actions and
 * does not change the DBAL's canonical counting or grouping inputs.
 */
function projectOverview(result: OverviewReadResult): OverviewPresentation {
    const parents = new Map(result.contextEvents.map(parent => [uuidKey(parent.id), convertEntity(parent, 'event')]));

    // The selected Event was hydrated before its children. Preserve that order so the last loaded
    // preference wins when two physical rows have the same logical resource key.
    const loaded = result.event ? [result.event, ...result.items] : result.items;
    const preferences = new Map(loaded.map(row => [archiveKey(row), row.visibility]));

    /**
     * Build one card from a selected root and its independently qualified display evidence.
     * The shared card owner creates routes and opaque header versions. Omit a denied description while
     * retaining an admitted saved null, and include parent context only for independently readable Events.
     * Counts and private placement come from the same read snapshot and convey no action authority.
     */
    function card(source: OverviewCardRow): Entity {
        const projected = convertEntity(source, source.type);
        if (source.type !== 'survey' && Number(source.descriptionAllowed) !== 1) delete projected.description;

        // Project the saved preference and assigned region independently of the card's potential actions.
        const counts = source.childCounts;
        if (counts) projected.overview = {total: Number(counts.total), matching: Number(counts.matching)};
        const preference = preferences.get(archiveKey(projected));
        projected.visibility = preference === 'HIDDEN' ? 'hidden' : preference === 'SHOWN' ? 'shown' : 'default';
        projected.overviewHidden = result.query.region === 'hidden';

        // A linked card cannot reveal a parent that did not independently qualify for ordinary Read.
        if (source.eventId) {
            const parent = parents.get(uuidKey(source.eventId));
            if (parent) projected.eventContext = {title: parent.title, url: parent.url};
            else delete projected.eventId;
        }
        return projected;
    }

    // Access entries use their own bounded source and retain the existing finite resource reference shape.
    const accessEntries = result.accessEntries?.map(entry => ({
        resource: {resourceType: entry.type, resourceId: entry.id}, title: entry.title,
    }));
    return {query: {...result.query}, items: result.items.map(card), ...(result.event ? {event: card(result.event)} : {}),
        ...(accessEntries ? {accessEntries} : {}),
        ...(result.accessPagination ? {accessPagination: result.accessPagination} : {}),
        collectionTotal: result.collectionTotal, hiddenTotal: result.hiddenTotal, regionTotal: result.regionTotal,
        matchingTotal: result.matchingTotal, cardTotal: result.cardTotal, childTotal: result.childTotal,
        types: [...result.types], pageSize: result.pageSize};
}

/**
 * Read prepared normalized-permission Overview content for the request's captured navigation/session.
 * Capture queries before waiting, then let the shared actor-read owner revalidate control and
 * hold one snapshot for authorized collection reads. Permission-managed hosts require resource
 * Read in addition to ordinary membership. Navigation, actor
 * and unavailable-source errors reject rather than yielding an apparently empty dashboard.
 */
export function readPermissionOverview(request: PermissionDiscoveryRequest): Promise<OverviewPresentation[]> {
    const queries = captureNavigation(request.queries);
    const accessPage = captureAccessPage(request.accessPage);
    return withPermissionActorRead(request.session,

    /**
     * Read the captured Overview query set after the shared owner admits this manager/recipient snapshot.
     * The callback delegates complete relation construction and bounded DBAL reads, then projects
     * their ordinary content. It does not borrow another actor, open another snapshot or retain
     * private lifecycle/source maps in the returned result.
     */
    async function readOverview(manager, recipient) {
        const results = await readOverviewPages(manager, recipient, queries, accessPage);
        return results.map(projectOverview);
    });
}

/**
 * Read bounded Overview pages from captured queries and one admitted manager/recipient snapshot.
 * A controlled Profile is required (APIError 401 otherwise); an empty query set returns no pages.
 * Prepare complete authorization relations for the selected collections before delegating search,
 * counts, representative grouping and pagination to the DBAL. No source failure becomes absence.
 */
async function readOverviewPages(manager: EntityManager, recipient: PermissionRecipient,
    queries: readonly OverviewQuery[], accessPage: number): Promise<OverviewReadResult[]> {

    // The actor owner already proved current control. Build every SQL authorization predicate before
    // source counts, description search, representative grouping and pagination on this same snapshot.
    if (!recipient.profileId) throw new APIError('Overview requires a controlled Profile', {}, 401);
    if (!queries.length) return [];
    const collections = [...new Set(queries.map(query => query.collection))];
    const permissions = await overviewRelations(manager, recipient, collections);
    return getPermissionOverviewPages(manager, recipient.profileId, queries, permissions, accessPage);
}

/**
 * Build generated ordinary Overview regions from the request's captured session/navigation.
 * Read authorization and all DBAL facts share one snapshot. Cards expose inherited archive state
 * only when their parent is independently readable, while a direct own archive can conclusively
 * show archived=true alone. Return the actual shared wire presentation without action tokens,
 * raw source maps or private parent facts; incomplete lifecycle evidence rejects with APIError 503.
 * Administrable Activity, Packing and Drivers cards can also carry their qualified Duplicate prerequisite.
 */
export function readPermissionOverviewViews(request: PermissionDiscoveryRequest): Promise<OverviewRegionContract[]> {
    const queries = captureNavigation(request.queries);
    const accessPage = captureAccessPage(request.accessPage);
    return withPermissionActorRead(request.session,

    /**
     * Assemble ordinary wire regions after this manager/recipient passes the shared actor-read boundary.
     * Captured queries select the read; each returned DBAL result first receives information-limited
     * parent/visibility projection, then source-accurate card appearance and independent actions.
     */
    async function readOverviewViews(manager, recipient) {
        const results = await readOverviewPages(manager, recipient, queries, accessPage);
        const references = results.flatMap(read => [...read.items, ...(read.event ? [read.event] : [])])
            .map(source => ({type: source.type, id: source.id}));
        const normalized = references.filter(reference => reference.type !== 'survey');
        const permissions = await getPreparedPermissionBatchOnManager(manager, recipient,
            normalized.map(reference => ({resourceType: reference.type, resourceId: reference.id})));
        if (permissions.status !== 'complete') throw new APIError('Overview action source unavailable', {}, 503);
        const masks = new Map(normalized.map((reference, index) => [archiveKey(reference), permissions.policies[index]!]));
        const views: OverviewRegionContract[] = [];
        for (const read of results) {

            // Separate source visibility from appearance; unreadable parent identity never enters ordinary cards.
            const content = projectOverview(read);
            const parents = new Set(read.contextEvents.map(parent => uuidKey(parent.id)));
            if (read.event) parents.add(uuidKey(read.event.id));
            const archives = await getArchiveStates(references, read.archiveSnapshot);

            /**
             * Project the supplied ordinary card using only lifecycle facts admissible for this result.
             * The held read must contain a lifecycle snapshot, otherwise throw APIError 503. Readable parents
             * permit inherited/direct state; an unreadable parent permits only a conclusive own archive flag.
             * Return the shared whitelisted card shape and independently qualified current actions.
             */
            function card(source: Entity): EntityCardContract {
                const snapshot = read.archiveSnapshot.get(archiveKey(source));
                if (!snapshot) throw new APIError('Overview lifecycle source unavailable', {}, 503);
                const parentReadable = !snapshot.root.eventId || parents.has(uuidKey(snapshot.root.eventId));
                const direct = Boolean(snapshot.root.archivedAt);
                const inherited = Boolean(snapshot.parent?.archivedAt);
                const mask = masks.get(archiveKey(source));
                const archive = archives.get(archiveKey(source));
                if (!archive || (source.type !== 'survey' && !mask)) throw new APIError('Overview action source unavailable', {}, 503);
                const survey = source.type === 'survey';
                const surveyOwner = survey && sameUuid(recipient.profileId, snapshot.root.ownerId);
                const manageable = read.query.collection === 'owner';
                const managesArchive = survey ? surveyOwner : !!mask && !!getPermissionOperation(source.type, 'resource.archive.manage')
                    && preparedPermissionsAllow(mask, [{capability: 'resource.archive.manage', responsibility: 'use'}]);

                // Administrable Activity, Packing and Drivers cards share the Settings rule.
                // Event and Survey keep their established qualification and presentation.
                const duplicateAvailability = manageable && !survey && source.type !== 'event' && mask
                    ? permissionDuplicateAvailability(mask)
                    : {duplicate: manageable && (survey ? surveyOwner : recipient.accountKind === 'fullAccount' && !!mask
                        && !!getPermissionOperation(source.type, 'resource.duplicate')
                        && preparedPermissionsAllow(mask, [{capability: 'resource.duplicate', responsibility: 'use'}]))};
                const appearance = parentReadable ? {archived: direct || inherited, inheritedArchived: inherited,
                    ...(managesArchive && archive.hasAutomaticSchedule ? {automation: {paused: archive.autoArchivePaused, canManage: true}} : {})}
                    : direct ? {archived: true} : {};
                const capabilities = {
                    archive: managesArchive && !direct,
                    restore: managesArchive && parentReadable && direct && !inherited,
                    ...duplicateAvailability,
                    remove: manageable && (survey ? surveyOwner : !!mask && permissionOperationAllowed(mask, 'resource.delete')),
                };
                return presentEntityCard(source, appearance, Object.values(capabilities).some(Boolean) ? {capabilities} : undefined);
            }

            // Reuse the shared wire builder without publishing internal maps, identities or grants.
            views.push(presentOverviewRegion(content, {parent: content.event ? card(content.event) : null,
                items: content.items.map(card)}));
        }
        return views;
    });
}
