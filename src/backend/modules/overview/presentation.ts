/** Assemble the actual bounded Overview response from one admitted page and already projected cards.
 * Query admission, lifecycle authority and private parent disclosure remain with their source owners. */

import type {OverviewReadResult, OverviewWirePresentation, OverviewRegionWithCards} from '../../../types/UserTypes';
import type {components} from '../../../types/api/v1';

/** Keep navigation/counts on the same authorized relation; projected card omissions never change page totals. */
export function presentOverviewRegion<Cards extends OverviewWirePresentation>(
    read: Omit<OverviewReadResult, 'archiveSnapshot' | 'visibility' | 'contextEvents'>,
    cards: Cards): OverviewRegionWithCards<Pick<Cards, 'parent' | 'items'>>;
export function presentOverviewRegion(read: Omit<OverviewReadResult, 'archiveSnapshot' | 'visibility' | 'contextEvents'>,
    cards: OverviewWirePresentation): components['schemas']['OverviewRegion'] {
    const query = read.query;
    const page = read.event ? query.childPage : query.page;
    const total = read.event ? read.event.overview?.matching ?? 0 : read.cardTotal;

    // The service already clamps pages and removes unavailable selected parents. Use that actual result,
    // rather than submitted navigation or a visible-card recount, for every counter and paging control.
    return {collection: query.collection, region: query.region, q: query.q, type: query.type, availableTypes: [...read.types],
        page: query.page, childPage: query.childPage, eventId: query.eventId ?? null, pageSize: read.pageSize,
        totalEntities: read.collectionTotal, hiddenEntities: read.hiddenTotal, regionEntities: read.regionTotal,
        matchingEntities: read.matchingTotal, totalCards: read.cardTotal, totalChildren: read.childTotal,
        hasPrevious: page > 1, hasNext: page * read.pageSize < total, parent: cards.parent, items: cards.items};
}
