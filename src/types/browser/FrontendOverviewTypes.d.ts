/**
 * Owns private Vue Overview region composition, captured read/navigation and presentation-reference contracts.
 * The generated shared API remains the only card, region, visibility and query shape; these declarations name
 * local disclosure/focus/failed-target evidence and callbacks passed between OverviewPage, regions and item renderers.
 * Count receipts retain Query keys/lifetimes rather than another saved numeric store. Feature APIs/server owners
 * retain membership, authority and persistence; these browser-only contracts create no independent read or write policy.
 */
import type {ApiPathMap, EntityCardContract, OverviewRegionContract, OverviewVisibilityInputContract} from '../shared/ApiSchemas';
import type {FrontendRequestScope, FrontendActionState, FrontendEntityCardInteraction} from './FrontendUiTypes';

import type {ApiFailure} from '../../frontend/app/transport/errors';

/**
 * Retain one existing GET field's name and scalar value while merging Overview navigation.
 * The region preserves sibling fields and ordinary document links; this tuple is URL presentation, not a query response or authority receipt.
 */

export type FrontendOverviewQueryField = [name: string, value: string];

/** Label and icon for a readable collection section in the personal Overview. */
export interface OverviewCollectionProps {
    title: string;
    hint: string;
    icon: string;
}

/** Let each collection keep the admitted read behind its shared header's Refresh button. */
export interface OverviewCollectionHeaderProps {
    refreshAction: FrontendActionState;
}

export type OverviewCollectionHeaderEmits = {refresh: []};

/** One caller-approved choice in the common Overview filter. */
export interface OverviewToolbarOption {
    value: string;
    label: string;
}

/** One criterion with its current/default selections and an optional ordinary form field. */
export type OverviewToolbarFilterKey = 'type' | 'time' | 'archive';

export interface OverviewToolbarFilter {
    key: OverviewToolbarFilterKey;
    label: string;
    value: string;
    defaultValue: string;
    options: readonly OverviewToolbarOption[];
    name?: string;
}

/** Keep an actual collection total distinct from an opaque cursor's visible page. */
export interface OverviewToolbarMatch {
    kind: 'entity' | 'commitment' | 'page';
    count: number;
}

/** Pass the collection's current search draft, filters, admitted match count and action state to its common controls. */
export interface OverviewToolbarProps {
    title: string;
    search: string;
    filters: readonly OverviewToolbarFilter[];
    match?: OverviewToolbarMatch;
    state: FrontendActionState;
    showSearch?: boolean;
    action?: string;
    searchName?: string;
    fields?: readonly FrontendOverviewQueryField[];
}

/** Forward input and filter intent while the collection owns timing, read scope and recovery. */
export type OverviewToolbarEmits = {edit: [source: Event]; search: []; filter: [key: OverviewToolbarFilterKey, value: string]};

/**
 * Identify the actual admitted region Query from which its parent collection derives membership aggregates.
 * The captured scope, query key and successful-read timestamp fence current ownership without storing another set of numeric counts.
 * Null/released receipts retire aggregate evidence; QueryClient remains the saved projection owner.
 */
export interface FrontendOverviewCountRead {
    scope: FrontendRequestScope;
    key: readonly unknown[];
    updatedAt: number;
}

/**
 * Select one collection/region read owner and its optional active/disclosure geometry context.
 * The parent's open state supplies active and pauses this region's local read/presentation eligibility when collapsed.
 * Server authorization remains independent; generated identities, actual queries, command lifetimes and URL adoption keep their owners.
 */
export interface FrontendOverviewRegionProps {
    collection: OverviewRegionContract['collection'];
    region: OverviewRegionContract['region'];
    active?: boolean;
    collapseId?: string;
}

/**
 * Name the admitted generated card consumed by Overview item rendering and explicit card-command intents.
 */
export type OverviewCard = EntityCardContract;

/**
 * Name the generated bounded region projection, including its actual cards, counters and navigation metadata.
 */
export type OverviewRegion = OverviewRegionContract;

/**
 * Select the authored Overview GET parameter shape for enhanced navigation and ordinary URL construction.
 */
export type OverviewQuery = NonNullable<ApiPathMap['/overview']['get']['parameters']['query']>;

/**
 * Identify the deliberate filter, pager, expansion or return gesture for its read/focus presentation policy.
 */
export type OverviewNavigationAction = 'filter' | 'page' | 'expand' | 'back';

/**
 * Capture one deliberate enhanced Overview read's parameters, actor scope and local generation before dispatch.
 * The initiating action chooses focus behavior and history selects push versus replace after current successful adoption.
 * Superseded/denied/failed reads cannot normalize the URL as a success; retry retains the intended target rather than replaying a write.
 */
export interface OverviewNavigationRead {
    parameters: OverviewQuery;
    scope: FrontendRequestScope;
    generation: number;
    action: OverviewNavigationAction;
    history: 'push' | 'replace';
}

/**
 * Render one generated admitted Overview region through supplied page/expansion URLs and card interaction adapters.
 * The containing region retains query, enhanced navigation and command ownership; this renderer consumes current disabled/pending
 * presentation and emits explicit intent without constructing feature endpoints or copying saved card state.
 */
export type OverviewItemsProps = {
    view: OverviewRegionContract;
    disabled: boolean;
    navigationState?: FrontendActionState;
    readRevision?: number;
    active?: boolean;

    /**
     * Resolve the supplied main/child page number as an ordinary href through this region's current URL merge.
     * Preserve sibling region fields and normal modified/new-tab navigation without dispatching a read here.
     * The server normalizes actual page bounds; this callback grants no membership or card command authority.
     */
    pageHref: (page: number) => string;

    /**
     * Resolve the supplied admitted Event card's ordinary child-expansion destination with its child pager reset.
     * The containing region retains filters, sibling URL state and enhanced navigation/read lifetime.
     * Producing the href discovers no child data and changes no saved resource or browser history.
     */
    expandHref: (card: OverviewCard) => string;

    /**
     * Supply the admitted card's existing feature navigation/image bindings and exact pending presentation.
     * The containing region owns command/admission state; shared EntityCard owns the rendered interaction.
     * Returning these explicit inputs copies no saved data and grants no backend method by itself.
     */
    cardInteraction: (card: OverviewCard) => FrontendEntityCardInteraction;
};

/**
 * Report deliberate card visibility/lifecycle/removal and page/expansion gestures to the owning region.
 * The event carries the selected admitted card or requested page; the region captures actual command/read scope and comparison.
 * Emitting intent neither changes saved card state nor establishes authority from a visible control.
 */
export type OverviewItemsEmits = {
    visibility: [
        card: OverviewCard,
        value: OverviewVisibilityInputContract['visibility']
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

/**
 * Present the parent collection's total and hidden counts derived from actual admitted region query receipts.
 * Both number types reference the generated region contract rather than duplicating API field definitions.
 * This small aggregate is computed presentation; it is not a separate persisted count or permission source.
 */
export type OverviewPageCollectionCountsTotalHidden = {
    total: OverviewRegionContract['totalEntities'];
    hidden: OverviewRegionContract['hiddenEntities'];
};

/**
 * Publish or retire this region's actual count-read receipt with the actor scope under which it was observed.
 * The parent resolves QueryClient data and checks current ownership; null removes evidence rather than reporting false zero totals.
 * The event transports no saved DTO, numeric mirror or independent read-success verdict.
 */
export type OverviewRegionEmits = {
    counts: [
        source: FrontendOverviewCountRead | null,
        scope: FrontendRequestScope
    ];
};

/**
 * Retain only the selected shared card's type and ID for exact pending-control presentation across resource families.
 * The generated card contract owns both identity fields; equal UUIDs in different families remain distinct.
 * This private intent contains no copied permission, saved state or command outcome.
 */
export type OverviewRegionPendingRemovalTypeId = Pick<EntityCardContract, 'type' | 'id'>;

/**
 * Retain the exact adopted target key, captured actor scope and initiating action that may receive post-read focus.
 * The region rechecks current target/read ownership before moving focus, so an obsolete completion cannot focus a replacement visit.
 * This intent contains no element or saved scroll snapshot and grants no navigation or command authority.
 */
export type OverviewRegionPendingFocusKeyScope = {
    key: string;
    scope: FrontendRequestScope;
    action: OverviewNavigationAction;
};

/**
 * Remember the ordinary region's scroll position before expanding the specified Event under its exact filter signature.
 * Return can focus or reveal the surviving Event origin after filters change; restoring saved scrollY additionally requires equal filters.
 * The local position is presentation evidence, not a saved query result or an authorization to reveal parent/child context.
 */
export type OverviewRegionReturnPositionEventIdFilters = {
    eventId: string;
    filters: string;
    scrollY: number;
};

/**
 * Retain the last successful admitted region projection and read time under its captured actor scope.
 * Ordinary failed reads may continue presenting that same region's readable evidence; denial or ownership replacement retires it.
 * This fallback cannot supply renewed write authority or stand in for a fresh target read before URL adoption.
 */
export type OverviewRegionLastConfirmedScopeData = {
    scope: FrontendRequestScope;
    data: OverviewRegionContract;
    updatedAt: number;
};

/**
 * Retain a validated region read denial together with the actor scope that produced it.
 * The region closes all matching fallback/count authority and uses this causal API failure for safe read-recovery presentation.
 * An ordinary network failure is not represented as denial, and an obsolete actor's error cannot close a newer visit.
 */
export type OverviewRegionDeniedReadScopeError = {
    scope: FrontendRequestScope;
    error: ApiFailure;
};

/**
 * Pass the actual query AbortSignal into one region target read.
 * Cancellation and generation/resource/actor checks jointly fence result adoption; the wrapper itself holds no target data or grants.
 * Aborting a read changes no saved card command and provides no evidence that a mutation failed.
 */
export type OverviewRegionReadTargetSignal = {
    signal: AbortSignal;
};
