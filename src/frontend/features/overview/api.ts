/**
 * Owns Overview URL-field selection and the feature's generated read/personal-visibility HTTP adapters.
 * SSR seeding and mounted collection navigation use the same region-specific query selection, while the server
 * normalizes filters, pagination and admissible cards. Personal placement updates remain separate from shared
 * archival/deletion; the common transport owns captured identity, cancellation, validation and delivery classification.
 */


import type {
    ApiPathMap,
    NormalizedPermissionOwnContributionPageContract,
    NormalizedPermissionOwnContributionQueryContract,
    OverviewCardContract,
    OverviewRegionContract,
    OverviewVisibilityInputContract,
} from '../../../types/shared/ApiSchemas';
import {createFeatureApiResolver} from '../../app/transport/api';
import {UnconfirmedResponseError} from '../../app/transport/errors';

import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {FrontendApi} from '../../app/transport/api';
import type {LocationQuery} from 'vue-router';
import {validateOverviewRegion} from '../../../../.generated/api/v1/browser/validateOverviewRegion.mjs';
import {validateNormalizedPermissionOwnContributionPage} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionOwnContributionPage.mjs';
import {
    validateOverviewVisibilityResult,
} from '../../../../.generated/api/v1/browser/validateOverviewVisibilityResult.mjs';

/**
 * Select one collection/region's durable URL fields into the generated Overview read query.
 * Prefix lookup names with the supplied collection and region so another panel's values cannot leak into this request.
 * Admit only scalar strings, preserving omission; type/date/page validation and canonical normalization still happen
 * on the server rather than through this browser projection or its TypeScript type assertion.
 */
export function overviewQueryParameters(values: LocationQuery, collection: OverviewRegionContract['collection'],
    region: OverviewRegionContract['region']): NonNullable<ApiPathMap['/overview']['get']['parameters']['query']> {
    const prefix = collection + '_' + region + '_';

    // Bookmarked values admit only a single string. The server remains
    // responsible for type validation, normalization, paging and canonical results.

    /**
     * Read one requested field from the current region's captured URL query prefix.
     * Return only a single string value; nulls, arrays and absent entries become undefined. No scalar parsing or
     * validation is implied, so the enclosing request still relies on the server's actual query contract.
     */
    function field(name: string): string | undefined {
        const value = values[prefix + name];
        return typeof value === 'string' ? value : undefined;
    }

    return {collection, region, q: field('q'), type: field('type') as OverviewRegionContract['type'] | undefined,
        page: field('page'), childPage: field('childPage'), eventId: field('event')};
}

/**
 * Bind Overview reads and personal card-placement changes to one shared application transport.
 * The adapter selects generated operation/response contracts without owning card data, navigation generations or
 * permissions. Each mounted region independently decides whether an admitted response still belongs to its visit.
 */
export class OverviewApi {

    /**
     * Retain the supplied FrontendApi instance for Overview requests without dispatching work.
     * The same instance continues to own captured actor headers, cooldowns, generated decoding and outcome classification;
     * construction creates no collection snapshot or personal visibility preference.
     */
    constructor(private readonly transport: FrontendApi) {}

    /** Read only this visit's selected contribution page using its current controlled Profile. */
    async contributions(query: NormalizedPermissionOwnContributionQueryContract, scope: FrontendRequestScope, signal: AbortSignal) {
        const transport = this.transport;

        function readPage() {
            return transport.client.GET('/overview/contributions', {
                params: {query, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }

        const {data} = await transport.readJson('overview/contributions', scope, readPage, 'getOverviewContributions',
            validateNormalizedPermissionOwnContributionPage, signal, undefined, true);

        // The grouped view partitions the existing records. A malformed partition must not hide a saved record.
        if (query.groupBy && (data.groups?.reduce((size, group) => size + group.count, 0) ?? 0) !== data.records.length) {
            throw new UnconfirmedResponseError();
        }
        if (query.groupBy === 'event' && (data.sections?.reduce((size, section) => size + section.count, 0) ?? 0) !== (data.groups?.length ?? 0)) {
            throw new UnconfirmedResponseError();
        }
        if (query.scheduledFrom ? !validSchedulePartition(data) : data.unscheduledGroups?.length) throw new UnconfirmedResponseError();
        return data;
    }

    /**
     * Read one generated collection/region/filter query under the caller's actor and optional cancellation signal.
     * Use the complete query as this read's recovery identity and validate OverviewRegion before returning data. The
     * mounted region separately checks navigation generation and adopts canonical pagination; this method neither
     * widens server-selected cards nor turns a stale response into a current navigation result.
     */
    async overview(query: NonNullable<ApiPathMap['/overview']['get']['parameters']['query']>, scope: FrontendRequestScope, signal?: AbortSignal) {
        const transport = this.transport;

        /**
         * Dispatch the captured Overview query and actor headers through GET /overview with HTTP caching disabled.
         * Carry the same signal into the network call; the enclosing overview method performs generated response admission
         * and returns the server's canonical region projection rather than this callback caching or transforming cards.
         */
        function readOverview() {
            return transport.client.GET('/overview', {
                params: {query, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }

        // Decode only the server's canonical region; the mounted owner separately checks its navigation generation.
        return (await transport.readJson('overview/' + JSON.stringify(query), scope, readOverview, 'getOverview', validateOverviewRegion, signal)).data;
    }

    /**
     * Set personal placement for the supplied root type/entityId to the generated visibility value under scope.
     * Send one PUT and decode the declared visibility-result contract before returning it. This changes the current
     * profile's Overview preference only; shared archive state, resource deletion, retries and post-command refresh
     * remain with their existing server and command owners.
     */
    async visibility(type: OverviewCardContract['type'], entityId: string, visibility: OverviewVisibilityInputContract['visibility'], scope: FrontendRequestScope) {
        return this.transport.read('setOverviewVisibility', await this.transport.client.PUT('/overview/{entityType}/{entityId}/visibility', {
            params: {path: {entityType: type, entityId}, header: this.transport.headers(scope)}, body: {visibility}, cache: 'no-store',
        }), validateOverviewVisibilityResult, scope).data;
    }
}

/** Verify dated rows precede the exact groups of undated records on this admitted page. */
function validSchedulePartition(data: NormalizedPermissionOwnContributionPageContract): boolean {
    const groups = data.unscheduledGroups ?? [];
    let offset = data.records.length - groups.reduce((count, group) => count + group.count, 0);
    if (offset < 0 || data.records.slice(0, offset).some(({content}) =>
        content.kind !== 'event-registration' && content.kind !== 'activity-assignment')) return false;
    for (const group of groups) {
        const records = data.records.slice(offset, offset + group.count);
        offset += group.count;
        if (!records.every(({content}) => {
            if (group.type === 'packing') return content.kind === 'packing-assignment';
            if (group.type === 'drivers') return content.kind === 'drivers-passenger' || content.kind === 'drivers-offer';
            return group.type === 'finance' && (content.kind === 'financial-participation' || content.kind === 'own-invoice');
        })) return false;
    }
    return true;
}

/**
 * Resolve one Overview adapter for the application/request-local transport rather than each component wrapper.
 * Region and placement callers share that transport's captured-scope admission while separate SSR requests retain
 * their own instances. The resolver stores no cards, paging selections or personal-placement state of its own.
 */
export const useOverviewApi = createFeatureApiResolver(OverviewApi);
