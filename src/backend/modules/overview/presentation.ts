/**
 * Builds the bounded Overview API response from an already admitted page and projected resource cards.
 * The live account overview and staged discovery adapter share navigation, counts and pagination shape.
 * Selected-Event pages use child paging and its matching child total; ordinary pages use root card paging.
 * This pure presentation copies the supplied parent/items and source counters without recounting visible
 * cards, querying records, deriving lifecycle authority or revealing private parent state.
 */


import type {OverviewRegionContract} from '../../../types/shared/ApiSchemas';
import type {OverviewReadResult, OverviewWirePresentation, OverviewRegionWithCards} from '../../../types/server/UserTypes';


/**
 * Retain a caller's concrete projected card fields in the bounded Overview response type.
 * The returned parent/items use the supplied card projection while shared navigation and counters
 * come from the admitted read result. This signature neither widens disclosure nor recalculates
 * which cards belong on the page; the common implementation below combines those sources.
 */
export function presentOverviewRegion<Cards extends OverviewWirePresentation>(
    read: Omit<OverviewReadResult, 'archiveSnapshot' | 'visibility' | 'contextEvents'>,
    cards: Cards): OverviewRegionWithCards<Pick<Cards, 'parent' | 'items'>>;

/**
 * Combine one admitted Overview read result with its already projected parent and item cards.
 * Use the source's clamped query/pageSize and canonical collection/region/matching/card/child counts.
 * Selected Event context chooses childPage and its overview matching count for previous/next controls;
 * otherwise use the root page and card total. Return the shared region contract, retaining card-specific
 * types for typed callers; filtering, access, unavailable-parent handling and card disclosure stay upstream.
 */
export function presentOverviewRegion(read: Omit<OverviewReadResult, 'archiveSnapshot' | 'visibility' | 'contextEvents'>,
    cards: OverviewWirePresentation): OverviewRegionContract {

    // Selected Event pages use child navigation and its canonical count; ordinary pages use root cards.
    const query = read.query;
    const page = read.event ? query.childPage : query.page;
    const total = read.event ? read.event.overview?.matching ?? 0 : read.cardTotal;

    // The service already clamps pages and removes unavailable selected parents. Use that actual result,
    // rather than submitted navigation or a visible-card recount, for every counter and paging control.
    return {collection: query.collection, region: query.region, q: query.q, type: query.type, availableTypes: [...read.types],
        page: query.page, childPage: query.childPage, eventId: query.eventId ?? null, pageSize: read.pageSize,
        totalEntities: read.collectionTotal, hiddenEntities: read.hiddenTotal, regionEntities: read.regionTotal,
        matchingEntities: read.matchingTotal, totalCards: read.cardTotal, totalChildren: read.childTotal,
        hasPrevious: page > 1, hasNext: page * read.pageSize < total, parent: cards.parent, items: cards.items,
        ...(read.accessEntries ? {accessEntries: read.accessEntries} : {}),
        ...(read.accessPagination ? {accessPagination: read.accessPagination} : {})};
}
