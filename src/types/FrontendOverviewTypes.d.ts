import type {FrontendRequestScope, FrontendActionState, FrontendEntityCardInteraction} from './FrontendUiTypes';
import type {components, paths} from './api/v1';
import type {ApiFailure} from '../frontend/app/apiFailure';

/** A retained GET field keeps its original name and scalar value for Overview navigation. */

export type FrontendOverviewQueryField = [name: string, value: string];

/** A parent collection derives membership aggregates from this admitted query.
 * The receipt carries lifetime/key evidence only; the authorized DTO stays in QueryClient. */
export interface FrontendOverviewCountRead {
    scope: FrontendRequestScope;
    key: readonly unknown[];
    updatedAt: number;
}

/** The existing region read owner can present its controls in the collection's
 * accordion heading. Collapse geometry does not change its admission/lifetime. */
export interface FrontendOverviewRegionProps {
    collection: components['schemas']['OverviewRegion']['collection'];
    region: components['schemas']['OverviewRegion']['region'];
    active?: boolean;
    collapseId?: string;
}

export type OverviewCard = components['schemas']['EntityCard'];

export type OverviewRegion = components['schemas']['OverviewRegion'];

export type OverviewQuery = NonNullable<paths['/overview']['get']['parameters']['query']>;

export type OverviewNavigationAction = 'filter' | 'page' | 'expand' | 'back';

export interface OverviewNavigationRead {
    parameters: OverviewQuery;
    scope: FrontendRequestScope;
    generation: number;
    action: OverviewNavigationAction;
    history: 'push' | 'replace';
}

export type OverviewItemsProps = {
    view: components['schemas']['OverviewRegion'];
    disabled: boolean;
    navigationState?: FrontendActionState;
    readRevision?: number;
    active?: boolean;
    pageHref: (page: number) => string;
    expandHref: (card: OverviewCard) => string;
    cardInteraction: (card: OverviewCard) => FrontendEntityCardInteraction;
};

export type OverviewItemsEmits = {
    visibility: [
        card: OverviewCard,
        value: components['schemas']['OverviewVisibilityInput']['visibility']
    ];
    archive: [
        card: OverviewCard,
        restore: boolean
    ];
    automate: [
        card: OverviewCard,
        paused: boolean
    ];
    remove: [
        card: OverviewCard
    ];
    expand: [
        card: OverviewCard
    ];
    page: [
        page: number
    ];
};

export type OverviewPageCollectionCountsTotalHidden = {
    total: number;
    hidden: number;
};

export type OverviewRegionEmits = {
    counts: [
        source: FrontendOverviewCountRead | null,
        scope: FrontendRequestScope
    ];
};

export type OverviewRegionPendingRemovalTypeId = {
    type: components['schemas']['EntityCard']['type'];
    id: string;
};

export type OverviewRegionPendingFocusKeyScope = {
    key: string;
    scope: FrontendRequestScope;
    action: OverviewNavigationAction;
};

export type OverviewRegionReturnPositionEventIdFilters = {
    eventId: string;
    filters: string;
    scrollY: number;
};

export type OverviewRegionLastConfirmedScopeData = {
    scope: FrontendRequestScope;
    data: components['schemas']['OverviewRegion'];
    updatedAt: number;
};

export type OverviewRegionDeniedReadScopeError = {
    scope: FrontendRequestScope;
    error: ApiFailure;
};

export type OverviewRegionReadTargetSignal = {
    signal: AbortSignal;
};
