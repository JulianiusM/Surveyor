<script setup lang="ts">

/**
 * Owns one actor/locale-scoped participant-or-managed Overview region and its independent navigation/command lifecycle.
 * Shared Query/transport own admitted mixed-domain cards; local fallback retains readable same-region
 * content after ordinary navigation failure while validated denial retires every private variant and
 * count receipt. Debounced search, type/page/Event expansion capture generation/scope, read the target
 * first and merge only this region's normalized URL fields into current sibling navigation. Successful
 * matching delivery restores its own focus/scroll intent without moving a focused search or reacting
 * to background reads. Shared card/lifecycle/removal owners receive finite feature API bindings;
 * invalidated/fallback cards remain readable without becoming new write authority. Personal placement,
 * shared archival, independent automation and permanent deletion keep their distinct server operations
 * and confirmed/unknown outcomes. This region discovers no extra private membership, calculates no
 * permissions and never replays an entity mutation to recover failed read/navigation delivery.
 */



import type {EntityCardContract, OverviewRegionContract, OverviewVisibilityInputContract} from '../../../types/shared/ApiSchemas';
import type {OverviewRegionEmits, OverviewRegionPendingRemovalTypeId, OverviewRegionPendingFocusKeyScope, OverviewRegionReturnPositionEventIdFilters, OverviewRegionLastConfirmedScopeData, OverviewRegionDeniedReadScopeError, OverviewRegionReadTargetSignal, OverviewQuery as Query, OverviewNavigationAction as NavigationAction, OverviewNavigationRead as NavigationRead, FrontendOverviewRegionProps, FrontendOverviewQueryField} from '../../../types/browser/FrontendOverviewTypes';
import type {FrontendEntityCardInteraction, FrontendRequestScope, FrontendAsyncOperation} from '../../../types/browser/FrontendUiTypes';
import type {LocationQuery, NavigationFailure, RouteLocationNormalized} from 'vue-router';

import {parameterFieldAttributes} from '../../../../.generated/api/v1/policy.mjs';
import {computed, nextTick, onBeforeUnmount, ref, shallowRef, toRaw, watch} from 'vue';
import {isNavigationFailure, useRoute, useRouter} from 'vue-router';
import {useQuery} from '@tanstack/vue-query';
import {overviewQueryParameters, useOverviewApi} from './api';
import {usePackingApi} from '../packing/api';
import {useEventApi} from '../event/api';
import {useDriversApi} from '../drivers/api';
import {useSurveysApi} from '../surveys/api';
import {useActivityApi} from '../activity/api';
import {createEntityLifecycle, useEntityRemoval} from '../../composables/entity/entityLifecycle';
import {useActionState, useFrontend, refreshInterval} from '../../app/context';
import {useCommand} from '../../composables/commands/command';
import {presentAction} from '../../composables/entity/listActions';
import {isOrdinaryNavigation, useConfirmedNavigation} from '../../composables/navigation/pageEntry';
import {useDebouncedValue} from '../../composables/presentation/debounced';
import {useReadRetry, useReadRetryAt} from '../../composables/commands/feedback';
import {observePageNavigation} from '../../composables/navigation/pageNavigation';
import {isReadDenial, isTerminalReadFailure} from '../../app/transport/transport';
import {ApiFailure} from '../../app/transport/errors';
import {ObsoleteRequestError} from '../../app/transport/errors';
import {overviewKeys} from '../../app/queries/queryKeys';
import {frontendOverviewPath} from '../../../common/lib/frontendIdentity';
import {
    observeQueryReads, refetchFreshQueries, refetchFreshQuery, retireQueryFamily, useQueryAdmission,
    useQueryInvalidation,
} from '../../app/queries/queryCache';
import ActionButton from '../../components/feedback/ActionButton.vue';
import RefreshButton from '../../components/feedback/RefreshButton.vue';
import StatusNotice from '../../components/feedback/StatusNotice.vue';
import CommandFeedback from '../../components/feedback/CommandFeedback.vue';
import LoadingSkeleton from '../../components/feedback/LoadingSkeleton.vue';
import AppNavigationDropdown from '../../components/shell/AppNavigationDropdown.vue';
import EntityCard from '../../components/entity/EntityCard.vue';
import OverviewItems from './OverviewItems.vue';

const props = withDefaults(defineProps<FrontendOverviewRegionProps>(), {active: true});
const emit = defineEmits<OverviewRegionEmits>();
const context = useFrontend();
const api = useOverviewApi(context);
const packingApi = usePackingApi(context);
const eventApi = useEventApi(context);
const driversApi = useDriversApi(context);
const surveyApi = useSurveysApi(context);
const activityApi = useActivityApi(context);

// The mixed projection owns feature command dispatch. Cards receive operations
// from this owner, keeping their presentation independent of feature endpoints.
const packingInteraction: FrontendEntityCardInteraction = {clientNavigation: true, readHeader: packingApi.header.bind(packingApi)};
const documentInteraction: FrontendEntityCardInteraction = {clientNavigation: false};

// Typed identity is presentation only: different entity families may share a UUID.
// The existing command remains the only request, authority and outcome owner.
const pendingRemoval = shallowRef<OverviewRegionPendingRemovalTypeId | null>(null);

// Menu disclosure closes before its asynchronous command finishes. Keep only
// the initiating card's identity; the existing command owns actual progress.
const pendingMenu = shallowRef<OverviewRegionPendingRemovalTypeId | null>(null);

/**
 * Bind the supplied admitted mixed-domain card to its existing frontend/image/duplicate presentation and exact pending identities.
 * Known families use their own generated image API and duplicate route; unsupported
 * types retain document navigation. Shared card/removal/invalidated-state owners receive
 * blocking evidence without another copied command receipt or private card projection.
 */
function cardInteraction(card: EntityCardContract): FrontendEntityCardInteraction {
    const removePending = pendingRemoval.value?.type === card.type && pendingRemoval.value.id === card.id;
    const menuPending = command.pending.value && pendingMenu.value?.type === card.type && pendingMenu.value.id === card.id;
    const writeState = {removePending, menuPending, removeDisabled: removal.action.disabled.value, writesDisabled: overviewInvalidated.value};
    if (card.type === 'event') return {...writeState, clientNavigation: true, readHeader: eventApi.header.bind(eventApi), duplicateUrl: card.url + '/duplicate'};
    if (card.type === 'drivers') return {...writeState, clientNavigation: true, readHeader: driversApi.header.bind(driversApi), duplicateUrl: card.url + '/duplicate'};
    if (card.type === 'survey') return {...writeState, clientNavigation: true, readHeader: surveyApi.header.bind(surveyApi), duplicateUrl: card.url + '/duplicate'};
    if (card.type === 'activity') return {...writeState, clientNavigation: true, readHeader: activityApi.header.bind(activityApi), duplicateUrl: card.url + '/duplicate'};
    if (card.type !== 'packing') return documentInteraction;
    return {...packingInteraction, ...writeState, duplicateUrl: card.url + '/duplicate'};
}
const {messages} = context;
const jitter = context.browser ? Math.round(Math.random() * 3000) : 0;
const route = useRoute();
const router = useRouter();

// Visible/hidden regions coexist, including across collections. Keep confirmed
// delivery scoped to this logical region through any actor-driven remount.
const destination = useConfirmedNavigation(props.collection + ':' + props.region);

// Each collection/region retains its own navigation and command lifetime while
// matching cards share the same card presentation and feature API owners.
let readGeneration = 0;
let mounted = true;
const element = ref<HTMLElement | null>(null);
const searchPending = ref(false);
const navigation = observePageNavigation(router, {scope: 'all', started: rememberNavigation, finished: finishNavigation});
onBeforeUnmount(() => {
    mounted = false;
    readGeneration++;
    navigation.dispose();
});
const title = computed(() =>
    messages.value.t(props.collection === 'participant' ? 'overview.participation' : 'overview.managed'),
);
const prefix = computed(() => props.collection + '_' + props.region + '_');
const regionId = computed(() => 'overview-' + props.collection + '-' + props.region);
const pendingRead = shallowRef<NavigationRead | null>(null);

// Ordinary reconciliation owns no command recovery lease. This initiating
// presentation lifetime spans every existing family read without copying data.
const refreshingOverview = ref(false);
const failedRead = shallowRef<NavigationRead | null>(null);
const navigationError = shallowRef<Error | null>(null);
let preparedRead: NavigationRead | undefined;
let pendingFocus: OverviewRegionPendingFocusKeyScope | undefined;
let returnPosition: OverviewRegionReturnPositionEventIdFilters | undefined;
const lastConfirmed = shallowRef<OverviewRegionLastConfirmedScopeData | null>(null);
const deniedRead = shallowRef<OverviewRegionDeniedReadScopeError | null>(null);

/**
 * Read the supplied unprefixed field from this region's current or supplied whole-page query values.
 * Return only a scalar string and treat arrays/absent values as undefined. This lookup
 * changes no URL, current actor or saved filter, and another collection/region's
 * parameter cannot be selected without this owner's explicit prefix.
 */
function parameter(name: string, values = route.query): string | undefined {
    const value = values[prefix.value + name];
    return typeof value === 'string' ? value : undefined;
}

/**
 * Decode the supplied whole-page URL query through the shared Overview adapter for this collection/region.
 * Return the existing generated operation-query shape rather than a second SSR/browser
 * normalizer. This mapping performs no request, membership discovery or URL commit;
 * actual server normalization remains authoritative after delivery.
 */
function regionParameters(values: LocationQuery): Query {
    return overviewQueryParameters(values, props.collection, props.region);
}
const query = computed<Query>(() => regionParameters(route.query));
const search = ref(query.value.q ?? '');
useDebouncedValue(search, 300, finishTypedSearch);
watch(
    () => query.value.q,
    (value) => {

        // Back may commit while the next typed search is still debouncing. Preserve
        // that input; its filter will apply to the settled/pending destination below.
        if (!searchPending.value) search.value = value ?? '';
    },
);
const overviewKey = computed(() => overviewKeys.region(context.session.value?.context, context.locale.value, query.value));
const overviewInvalidated = useQueryInvalidation(context.queryClient, overviewKey);
const readAdmission = useQueryAdmission(context, overviewKey,
    computed(() => props.active !== false && context.hydrated.value && context.visible.value));
const overview = useQuery({
    queryKey: overviewKey,
    ...readAdmission,

    /**
     * Read the current region for Query using its supplied abort signal and the ordinary generation-fenced loader.
     * The loader captures query/scope before dispatch and preserves actual failures.
     * This callback executes no entity mutation and does not authorize writes from an
     * old fallback projection or another region's response.
     */
    queryFn: ({signal}) => loadOverview(signal),

    /**
     * Seed this region only from its current initial document when the interface locale matches.
     * Select the exact collection/visible-hidden projection, leaving absent data undefined.
     * The seed is document-owned presentation under ordinary observer admission, not a
     * new request, copied membership model or permission for another actor's collection.
     */
    initialData: () => context.initialDocumentFor(route.fullPath)?.session.locale === context.locale.value
        ? context.initialDocumentFor(route.fullPath)?.overview?.find(value => value.collection === props.collection && value.region === props.region) : undefined,
    refetchOnMount: 'always',

    /**
     * Choose ordinary Overview polling from the supplied Query error/failure state and this region's admission.
     * Require active, read-ready and visible state, then reuse shared interval policy with
     * this mount's existing jitter. The interval performs no command replay and closed
     * regions receive no background polling request from this callback.
     */
    refetchInterval: (value) =>
        props.active !== false && context.mayRead() && context.visible.value
            ? refreshInterval(value.state.error, value.state.fetchFailureCount, jitter) : false,
});

// A navigation failure retains readable cards, never new edit authority. Keep only this
// region's confirmed projection, fenced by actor/locale and discarded on a known denial.
const currentDenial = computed(() => deniedRead.value && context.isCurrent(deniedRead.value.scope, true)
    ? deniedRead.value : undefined);

// A later failed recovery owns its current diagnostic and server deadline. The
// original denial remains an authority barrier, including while another key has
// no error, until an actual successful read restores this region's projection.
const readError = computed(() => overview.error.value ?? currentDenial.value?.error ?? null);
const displayed = computed(() => {
    if (currentDenial.value || isReadDenial(readError.value)) return;
    if (overview.data.value) return overview.data.value;
    return lastConfirmed.value && context.isCurrent(lastConfirmed.value.scope, true) ? lastConfirmed.value.data : undefined;
});

// A failed target can have no query timestamp of its own. Keep the last successful
// receipt with its scoped projection, never borrow a date from unrelated or denied data.
const lastUpdatedAt = computed(() => {
    const confirmed = lastConfirmed.value;
    return confirmed && toRaw(displayed.value) === toRaw(confirmed.data) && context.isCurrent(confirmed.scope, true)
        ? confirmed.updatedAt : undefined;
});

// Every mounted region resolves independently. Keep confirmed cards and focused filters
// during background refreshes; only missing, pending authority receives card shapes.
const initialLoading = computed(() => props.active !== false && !displayed.value
    && overview.isPending.value && !overview.error.value);
const filterTypes = computed(() => {
    const types = displayed.value?.availableTypes ?? [];
    const selected = displayed.value?.type;

    // A saved filter can outlive its last visible member after another client's edit or a
    // personal hide. Retain the validated choice so an empty result does not claim All types.
    return selected && selected !== 'all' && !types.includes(selected) ? [...types, selected] : types;
});

// Empty membership keeps the omission of search/filter controls. Refresh
// remains available independently, so this region can recover new remote content.
const showSearchControls = computed(() => Boolean(!displayed.value || displayed.value.regionEntities || displayed.value.q
    || displayed.value.type !== 'all' || searchPending.value || search.value));

// Cards retain their identity when an equal JSON result is structurally shared.
// An actual readable response supplies its successful-read timestamp and an
// explicit presentation-recovery hint. Neither grants command authority; healthy
// card images ignore the hint. Failed/canceled reads and manual cache aliases
// advance neither observation; canonical navigation owns its admitted delivery.
const imageReadRevision = ref(0);
const stopOverviewReads = observeQueryReads<OverviewRegionContract>(
    context.queryClient, () => overviewKey.value, finishOverviewRead);
onBeforeUnmount(stopOverviewReads);

/**
 * Record the shared observer's actual successful DTO/timestamp only for this region's current generation and scope.
 * Retain same-region readable fallback, emit a key/lifetime count reference and advance
 * image read-recovery presentation even when equal JSON shares object identity. Denied
 * or obsolete reads cannot advance these observations or grant command/image authority.
 */
function finishOverviewRead(value: OverviewRegionContract, updatedAt: number): void {

    // The shared owner supplies this exact key's actual DTO and success receipt.
    // Do not depend on observer notification timing or compare its reactive proxy
    // with raw cache action data; the feature's route/actor fences own admission.
    const scope = context.capture();
    if (!mayPresentRead(scope, readGeneration) || deniedRead.value) return;

    // Equal JSON can retain the same object, so the data watcher alone cannot
    // record a later successful refresh. Count emissions still belong to that watcher.
    lastConfirmed.value = {scope, data: value, updatedAt};

    // Parent badges use the same actual successful receipt, including equal reads.
    // Only its key/lifetime crosses this boundary; no numeric snapshot is duplicated.
    emit('counts', {scope, key: overviewKey.value, updatedAt}, scope);
    imageReadRevision.value++;
}

watch(overview.data,

    /**
     * Adopt this observer's admitted data/timestamp without replacing newer local search or pending target navigation.
     * Preserve focused equal text, retain current scoped readable fallback and emit only the parent's key/lifetime count reference.
     * Initial document/cache delivery belongs to this observer; later actual network receipts advance independently
     * through finishOverviewRead. None of these observations grants a card command or binary image authority.
     */
    (value) => {
        if (value && !deniedRead.value) {

            // Bookmarked reads render the server's normalized query. Adopt it
            // only while this field still represents the route's unchanged input;
            // a newer typed draft or target navigation owns its separate confirmation.
            // Equal text leaves the focused input and its selection untouched.
            if (!searchPending.value && !pendingRead.value && search.value === (query.value.q ?? '')
                && search.value !== value.q) search.value = value.q;
            lastConfirmed.value = {scope: context.capture(), data: value, updatedAt: overview.dataUpdatedAt.value};

            // Initial SSR/cached delivery is already admitted by this observer's scope.
            // Subsequent network receipts advance independently through finishOverviewRead.
            const scope = context.capture();
            emit('counts', {scope, key: overviewKey.value, updatedAt: overview.dataUpdatedAt.value}, scope);
        }
    }, {immediate: true});
watch([overview.dataUpdatedAt, overview.isFetching, overview.error], restoreCommittedFocus, {flush: 'post'});
const retryAvailable = useReadRetry(() => navigationError.value ?? readError.value);
const retryAt = useReadRetryAt(() => navigationError.value ?? readError.value, retryAvailable);
watch([context.epoch, context.locale], retirePresentation, {flush: 'sync'});

/**
 * Freshly recover this exact terminal region or refetch active Overview families under captured actor/generation.
 * Terminal failures use the exact observer; ordinary shared preference refresh may
 * include active siblings. Shared fresh-read owners consult currentness across
 * cancellation/dispatch, leaving closed or replacement regions outside this authority.
 */
async function refresh(): Promise<void> {
    const scope = context.capture();
    const generation = readGeneration;

    // A terminal rejection suspends automatic observation. Explicit recovery
    // still admits this exact mounted region, without reviving closed siblings.
    if (isTerminalReadFailure(overview.error.value)) {
        await refetchFreshQuery(context.queryClient, overviewKey.value, refetchRegion, mayRead);
        return;
    }
    await refetchFreshQueries(context.queryClient,
        {
            queryKey: overviewKeys.all(context.session.value?.context),
            type: 'active',
        },
        mayRead,
    );

    /**
     * Check current read admission and this enclosing refresh's captured region generation/scope.
     * The fresh-query owner uses this predicate across asynchronous cancellation and
     * request dispatch. False prevents a retired mount/actor/locale or closed region
     * from continuing recovery; no mutation or identity selection occurs here.
     */
    function mayRead(): boolean {
        return context.mayRead(scope) && mayPresentRead(scope, generation);
    }
}

/**
 * Refetch this exact mounted region observer with errors propagated to causal recovery.
 * Return Query's actual result promise rather than a cached success or local fallback.
 * The enclosing fresh-read owner supplies scope/generation checks, and this callback
 * changes no filter URL, entity placement or command outcome.
 */
function refetchRegion(): Promise<unknown> {
    return overview.refetch({throwOnError: true});
}
const command = useCommand(refresh);
const packingLifecycle = createEntityLifecycle(packingApi, command, messages);
const eventLifecycle = createEntityLifecycle(eventApi, command, messages);
const driversLifecycle = createEntityLifecycle(driversApi, command, messages);
const surveyLifecycle = createEntityLifecycle(surveyApi, command, messages);
const activityLifecycle = createEntityLifecycle(activityApi, command, messages);
const removal = useEntityRemoval(command, destination);
const blocked = computed(() => command.action.disabled.value
    || !!destination.target.value);
const actionsBlocked = computed(() => blocked.value || !!pendingRead.value || !overview.data.value || !displayed.value);

// Invalidated snapshots stay readable but cannot authorize another mutation.
// Keep this fence separate from navigation, expansion, paging and Refresh admission.
const writesBlocked = computed(() => actionsBlocked.value || overviewInvalidated.value);

// Filters can replace an earlier in-flight filter. Only their existing admission
// and command locks apply; Refresh separately waits for current read progress.
const navigationAction = useActionState({eligible: mayNavigateRegion, blocked: () => blocked.value});
const retryNavigationAction = useActionState({eligible: mayRetryNavigation,
    pending: () => !!pendingRead.value, blocked: () => blocked.value});
const refreshAction = useActionState({eligible: mayRefreshRegion,

    // Reconciliation refreshes the active family. This region may finish before
    // its siblings; retain this initiating control through the complete read.
    pending: () => refreshingOverview.value || overview.isFetching.value || !!pendingRead.value || command.recovering.value,
    blocked: () => command.recoveryAction.disabled.value});

/**
 * Report local navigation eligibility from mount, active disclosure, current read admission and retry deadline.
 * The shared action additionally combines command/destination blocking. This
 * predicate grants no card-write authority, changes no route or search draft and
 * performs no target request by itself.
 */
function mayNavigateRegion(): boolean {
    return mounted && props.active !== false && context.mayRead() && retryAvailable.value;
}

/**
 * Report whether a retained failed target still belongs to current actor/locale and its read deadline permits retry.
 * The shared navigation action applies command blocking separately. This predicate
 * does not dispatch a read, normalize the target or infer that a prior entity
 * mutation failed from its navigation error.
 */
function mayRetryNavigation(): boolean {
    return !!failedRead.value && context.mayRead(failedRead.value.scope, true) && retryAvailable.value;
}

/**
 * Select this region's explicit recovery eligibility from its retained failed-target action or ordinary navigation gate.
 * A failed target retains its precise scope/deadline rather than borrowing a
 * healthy sibling's state. This chooses a read action only; it neither clears
 * errors nor grants mutation authority to displayed fallback cards.
 */
function mayRefreshRegion(): boolean {
    return failedRead.value ? retryNavigationAction.isAvailable() : mayNavigateRegion();
}

/**
 * Run the admitted explicit Refresh gesture while retaining its initiating pending presentation through all reads.
 * Retry a retained navigation target when present; otherwise use protected command
 * reconciliation. Query/navigation owners retain actual errors and recovery surfaces,
 * while finally releases this presentation marker without replaying an entity command.
 */
async function refreshOverview(): Promise<void> {
    if (!refreshAction.isAvailable()) return;
    refreshingOverview.value = true;
    try {

        // The same visible action also retries failed navigation. Keep either
        // existing read owner admitted until the entire initiating action settles.
        if (failedRead.value) { await retryNavigation(); return; }
        await command.reconcileSafely();
    } finally {
        refreshingOverview.value = false;
    }
}

/**
 * Capture current decoded region parameters, actor scope and generation before a route-owned Query read.
 * Pass Query's signal into the same readRegion fence used by enhanced navigation.
 * A later input change retires the generation even if transport completes after
 * cancellation; this loader constructs no URL commit or optimistic card projection.
 */
async function loadOverview(signal: AbortSignal): Promise<OverviewRegionContract> {
    return readRegion({...query.value}, context.capture(), readGeneration, signal);
}

/**
 * Read the supplied exact target under its captured scope/generation and abort signal.
 * Adopt only a still-presentable result, clearing a prior denial barrier on actual
 * current success. A current validated denial retires private variants before its
 * original failure propagates; ordinary failure cannot restore earlier authority.
 */
async function readRegion(requested: Query, scope: FrontendRequestScope, generation: number,
    signal: AbortSignal): Promise<OverviewRegionContract> {
    try {
        const result = await api.overview(requested, scope, signal);
        if (!mayPresentRead(scope, generation)) throw new ObsoleteRequestError();

        // Only a newer, admitted read can restore this region after a denial. Cached
        // variants and a temporary recovery failure cannot restore its old authority.
        deniedRead.value = null;
        return result;
    } catch (failure) {
        if (isReadDenial(failure) && mayPresentRead(scope, generation)) retireDeniedRegion(scope, failure);
        throw failure;
    }
}

/**
 * Retire this logical region's fallback/count/read/focus evidence after a current validated API denial.
 * Advance generation before cancellation, retain the scoped denial and withdraw
 * only this region's parent count receipt. Shared query retirement clears every
 * filter/page variant while unrelated collections/regions keep independent admission.
 */
function retireDeniedRegion(scope: FrontendRequestScope, error: ApiFailure): void {
    readGeneration++;
    pendingRead.value = null;
    failedRead.value = null;
    navigationError.value = null;
    pendingFocus = undefined;
    lastConfirmed.value = null;
    returnPosition = undefined;
    deniedRead.value = {scope, error};

    // This region's aggregate authority disappears with its cards. A sibling
    // region can retain its own independently admitted receipt in the parent.
    emit('counts', null, scope);

    // Preserve unrelated collection/region observations and their independent reads.
    void retireQueryFamily(context.queryClient,
        overviewKeys.regionAuthority(scope.context, props.collection, props.region), error);
}

/**
 * Recognize the canonical Dashboard route record in the supplied resolved route.
 * Use matched identity so Router-equivalent case/trailing-slash spellings do not
 * retire their own valid read. This predicate parses no arbitrary destination
 * and supplies no membership or command permission.
 */
function isOverviewRoute(target: RouteLocationNormalized): boolean {
    return target.matched.some(record => record.path === frontendOverviewPath);
}

/**
 * Require the supplied captured scope/generation to still identify this mounted active Dashboard region.
 * Check current actor/locale, current route and any pending whole-page destination
 * before result publication. This local lifecycle fence selects no server grant
 * and performs no request, URL commit or mutation.
 */
function mayPresentRead(scope: FrontendRequestScope, generation: number): boolean {
    return mounted && props.active !== false && generation === readGeneration && context.isCurrent(scope, true)
        && isOverviewRoute(route) && (!navigation.destination.value || isOverviewRoute(navigation.destination.value));
}

/**
 * Fence this region when Router starts changing one of its own search/type/page/Event parameters.
 * Leave an already prepared matching target attached and preserve sibling-region
 * requests; otherwise retire old reads and retain matching focus intent for a
 * Dashboard destination. SQL/card mutation and browser history commit remain outside this observer.
 */
function rememberNavigation(to: RouteLocationNormalized): void {

    // Back/Forward can start outside this component. Only changed parameters for this
    // region retire its requests; another region's navigation must leave them running.
    const parameters = ['q', 'type', 'page', 'childPage', 'event'];
    if (parameters.some(name => to.query[prefix.value + name] !== route.query[prefix.value + name])) {
        if (preparedRead && navigationKey(preparedRead.parameters) === navigationKey(regionParameters(to.query))) return;
        const action = parameter('event') && !parameter('event', to.query) ? 'back' : 'page';
        retireReads();
        if (isOverviewRoute(to)) {
            pendingFocus = {key: navigationKey(regionParameters(to.query)), scope: context.capture(), action};
        }
    }
}

/**
 * Release only a matching pending focus intent when the supplied Router destination fails navigation.
 * Use this region's normalized navigation identity rather than another region's
 * route text. Successful/unrelated completion leaves existing ownership intact;
 * this callback changes no cards, URL or saved personal preference.
 */
function finishNavigation(to: RouteLocationNormalized, _from?: RouteLocationNormalized, failure?: NavigationFailure | void): void {
    if (failure && pendingFocus?.key === navigationKey(regionParameters(to.query))) pendingFocus = undefined;
}

/**
 * Retire this region's current read generation, pending/failed target and navigation focus evidence.
 * Cancel only its actor/locale/collection/region query family before new debounced
 * input dispatch. Last confirmed cards retain read-only fallback, and no sibling
 * request, persisted preference or entity command is cancelled/replayed here.
 */
function retireReads(): void {
    readGeneration++;
    pendingRead.value = null;
    failedRead.value = null;
    navigationError.value = null;
    pendingFocus = undefined;
    void context.queryClient.cancelQueries({queryKey: overviewKeys.regionFamily(
            context.session.value?.context, context.locale.value, props.collection, props.region,
        )});
}

/**
 * Retain the supplied search control's current text and, when unblocked, mark a new pending search generation.
 * Retire this region's earlier reads before the debounce expires, without changing
 * sibling requests. Text remains an unsent local draft until ordinary submit/debounce
 * navigation; editing performs no entity mutation or immediate URL commit.
 */
function editSearch(event: Event): void {
    search.value = (event.target as HTMLInputElement).value;
    if (blocked.value) return;
    searchPending.value = true;
    retireReads();
}

/**
 * Submit the current local search through admitted enhanced region navigation.
 * Release its debounce marker and replace only this region's search/pager fields,
 * retaining type/Event/sibling URL state. Target reads precede URL publication,
 * and failure keeps readable cards and exact retry intent rather than replaying a command.
 */
function submitSearch(): void {
    if (!navigationAction.isAvailable()) return;
    searchPending.value = false;
    void navigate({q: search.value || undefined, page: undefined, childPage: undefined}, 'replace');
}

/**
 * Submit a debounced search value only while it still equals this region's current pending local text.
 * A newer edit or already committed submission invalidates this callback's intent.
 * Ordinary submit owns admission/read/URL behavior; this handler stores no saved
 * filter snapshot and starts no entity command.
 */
function finishTypedSearch(value: string): void {
    if (searchPending.value && value === search.value) submitSearch();
}
watch(() => props.active, active => {
    if (active !== false) return;
    searchPending.value = false;
    retireReads();
});

/**
 * Merge the supplied sparse unprefixed fields into the latest current/pending whole-page URL for this region.
 * Undefined removes only this prefix's field, preserving sibling collections, filters
 * and selected Events. Hidden-region navigation explicitly retains disclosure; the
 * returned object commits no history and does not grant private region admission.
 */
function navigationQuery(values: Record<string, string | undefined>) {

    // Typing during Back targets the requested destination rather than the
    // still-rendered old event. Merge only this region into the latest whole-page URL.
    const next = {...(navigation.destination.value?.query ?? route.query)};
    for (const [key, value] of Object.entries(values)) {
        if (value === undefined) delete next[prefix.value + key];
        else next[prefix.value + key] = value;
    }

    // Region URLs explicitly retain disclosure even when entered through a
    // selected-event deep link that did not originally include the open parameter.
    if (props.region === 'hidden') next[prefix.value + 'open'] = '1';
    return next;
}

/**
 * Resolve this region's supplied sparse navigation values as an ordinary canonical Dashboard href/fragment.
 * Reuse the same merge as enhanced clicks so modified/new-tab/document navigation
 * retains sibling query state. URL construction sends no read and confers no
 * card action or collection authority.
 */
function navigationHref(values: Record<string, string | undefined>): string {
    return router.resolve({path: frontendOverviewPath, query: navigationQuery(values), hash: '#' + regionId.value}).href;
}

/**
 * Release actor/locale-local read/navigation/card-pending/fallback/denial/scroll evidence on actual replacement.
 * Reuse region-scoped cancellation before clearing presentation references. Shared
 * entity command/confirmed-destination owners retain their separate outcomes; this
 * reset never mutates saved membership, placement or archival state.
 */
function retirePresentation(): void {
    retireReads();
    pendingRemoval.value = null;
    pendingMenu.value = null;
    lastConfirmed.value = null;
    deniedRead.value = null;
    returnPosition = undefined;
}

/**
 * Enhance only an ordinary click for the supplied sparse region target/history/action.
 * Preserve native modified/new-tab behavior, then prevent default and delegate to
 * admitted target-read navigation. This handler performs no speculative card write
 * and does not commit a failed target before its read succeeds.
 */
function followNavigation(event: MouseEvent, values: Record<string, string | undefined>,
    history: NavigationRead['history'] = 'push', action: NavigationAction = 'filter'): void {
    if (!isOrdinaryNavigation(event)) return;
    event.preventDefault();
    void navigate(values, history, action);
}

/**
 * Serialize the supplied region target's search/type/main-page/child-page/Event identity using existing empty defaults.
 * Use the key to match navigation/focus evidence independently of whole-page sibling
 * parameters. This local identity is neither a Query data copy nor a comparison
 * token or permission to mutate a displayed resource.
 */
function navigationKey(parameters: Query): string {
    return JSON.stringify([parameters.q || '', parameters.type || 'all', parameters.page || '1',
    parameters.childPage || '1', parameters.eventId || '', parameters.accessPage || '1']);
}

/** Page through the separately qualified manager list while retaining ordinary card navigation. */
function pageAccess(page: number): void {
    void navigate({accessPage: page > 1 ? String(page) : undefined}, 'push', 'page');
}

/**
 * Serialize only the supplied region target's search/type identity for returning from Event expansion.
 * Pager/Event movement remains distinct so unchanged filters can restore the original
 * scroll while changed layouts reveal the originating link nearby. This key stores
 * no cards or private participant data and performs no navigation.
 */
function filterKey(parameters: Query): string {
    return JSON.stringify([parameters.q || '', parameters.type || 'all']);
}

/**
 * Prepare a new admitted region target from supplied sparse values and requested push/replace/action semantics.
 * Retire older read intent before capturing this target's actor/generation, then
 * delegate delivery. Target GET and server normalization precede URL publication;
 * no entity mutation or optimistic membership update occurs.
 */
async function navigate(values: Record<string, string | undefined>, history: NavigationRead['history'] = 'push',
    action: NavigationAction = 'filter'): Promise<void> {
    if (!navigationAction.isAvailable()) return;
    const parameters = regionParameters(navigationQuery(values));
    searchPending.value = false;
    retireReads();
    await deliverNavigation({parameters, history, action, scope: context.capture(), generation: readGeneration});
}

/**
 * Retry the retained exact failed target only when its scoped read action remains available.
 * Advance generation while retaining its parameters/history/action, then reuse normal
 * delivery. Server cooldown and currentness remain authoritative, and this operation
 * never replays a visibility, deletion or lifecycle command.
 */
async function retryNavigation(): Promise<void> {
    const failed = failedRead.value;
    if (!failed || !retryNavigationAction.isAvailable()) return;
    retireReads();
    await deliverNavigation({...failed, generation: readGeneration});
}

/**
 * Fetch the captured target through Query with zero stale time, then publish only current actor/generation delivery.
 * Adopt server-normalized page/filter/Event state, alias the validated projection
 * under its canonical key and merge only this region into latest sibling navigation.
 * After accepted URL delivery, normalize search and retain matching focus intent;
 * current failures keep exact retry data while finally releases only this read's pending markers.
 */
async function deliverNavigation(read: NavigationRead): Promise<void> {
    pendingRead.value = read;
    try {
        const result = await context.queryClient.fetchQuery({
            queryKey: overviewKeys.region(read.scope.context, read.scope.locale, read.parameters),
            queryFn: readTarget,
            staleTime: 0,
        });
        if (!mayPresentRead(read.scope, read.generation)) return;

        // The server clamps pages and clears an event that no longer qualifies. Adopt
        // that authoritative navigation state before publishing its URL; alias the same
        // validated projection under its canonical key so the observer needs no extra GET.
        const canonical = {...read.parameters, q: result.q || undefined, type: result.type === 'all' ? undefined : result.type,
            page: result.page > 1 ? String(result.page) : undefined,
            childPage: result.childPage > 1 ? String(result.childPage) : undefined, eventId: result.eventId || undefined,
            accessPage: result.accessPagination && result.accessPagination.page > 1 ? String(result.accessPagination.page) : undefined};
        if (JSON.stringify(canonical) !== JSON.stringify(read.parameters))
            context.queryClient.setQueryData(overviewKeys.region(read.scope.context, read.scope.locale, canonical), result);
        read.parameters = canonical;

        // Another region may have committed while this GET was pending. Merge the captured
        // region only into the latest route/pending history target, never its old whole URL.
        preparedRead = read;
        const destination = {path: frontendOverviewPath, query: targetQuery(read.parameters), hash: '#' + regionId.value};
        const failure = read.history === 'replace' ? await router.replace(destination) : await router.push(destination);
        if (isNavigationFailure(failure) && router.currentRoute.value.fullPath !== router.resolve(destination).fullPath) return;
        if (!mayPresentRead(read.scope, read.generation)) return;

        // A successful response also canonicalizes the submitted search text. The
        // route watcher cannot do this when trimming leaves the same q parameter;
        // this admitted generation still excludes any newer local input.
        search.value = result.q;
        failedRead.value = null;
        pendingFocus = {key: navigationKey(read.parameters), scope: read.scope, action: read.action};
        await restoreCommittedFocus();
    } catch (error) {
        if (mayPresentRead(read.scope, read.generation)) {
            failedRead.value = read;
            navigationError.value = error instanceof Error ? error : new Error(String(error));
        }
    } finally {
        if (preparedRead === read) preparedRead = undefined;
        if (pendingRead.value === read) pendingRead.value = null;
    }

    /**
     * Read the enclosing captured navigation target with Query's supplied abort signal.
     * Forward its immutable parameters/scope/generation through the same readRegion
     * fence as route refresh. This callback chooses no later reactive target, commits
     * no URL and executes no entity mutation.
     */
    function readTarget({signal}: OverviewRegionReadTargetSignal): Promise<OverviewRegionContract> {
        return readRegion(read.parameters, read.scope, read.generation, signal);
    }
}

/**
 * Publish the supplied server-admitted region parameters into the latest whole-page query while preserving sibling fields.
 * Start from the ordinary region merge and replace/remove only search/type/pager/Event
 * fields under this prefix. Return a new navigation object without mutating route,
 * Query data or saved resource placement.
 */
function targetQuery(parameters: Query): LocationQuery {

    // Start from current/pending whole-page navigation, then replace only this prefix.
    const result = navigationQuery({});
    const values = {q: parameters.q, type: parameters.type, page: parameters.page,
        childPage: parameters.childPage, event: parameters.eventId, accessPage: parameters.accessPage};
    for (const [name, value] of Object.entries(values)) {
        if (value === undefined) delete result[prefix.value + name];
        else result[prefix.value + name] = String(value);
    }
    return result;
}

/**
 * Capture the supplied Event card's current filter/scroll origin before deliberate child expansion.
 * Require navigation admission and request the existing Event child target with its
 * child pager reset. The target read/server owns membership; local origin evidence
 * contains no copied child cards and grants no parent or child method authority.
 */
function expand(card: EntityCardContract): void {
    if (!navigationAction.isAvailable()) return;
    returnPosition = {eventId: card.id, filters: filterKey(query.value), scrollY: window.scrollY};
    void navigate({event: card.id, childPage: undefined}, 'push', 'expand');
}

/**
 * Restore only a matching successful region-navigation intent after its current readable DOM renders.
 * Recheck mount/actor/locale/query/read state after nextTick, then consume the intent
 * without moving an actively edited search. Back focuses its surviving Event origin
 * and restores scroll only with unchanged filters; other delivery focuses the hidden
 * region heading. Background, failed, obsolete and sibling reads own no focus/scroll move.
 */
async function restoreCommittedFocus(): Promise<void> {

    // Require the intended region/actor and a completed readable projection before
    // waiting for its DOM. Background or unrelated reads own no navigation intent.
    const intent = pendingFocus;
    if (!intent || !overview.data.value || overview.isFetching.value || overview.error.value
        || intent.key !== navigationKey(query.value) || !context.isCurrent(intent.scope, true)) return;

    await nextTick();

    // Rendering yields: a newer visit, disclosure, read or actor may have replaced
    // the intended destination. Recheck before consuming it or moving any focus.
    if (pendingFocus !== intent || !mounted || props.active === false || intent.key !== navigationKey(query.value)
        || !context.isCurrent(intent.scope, true) || overview.isFetching.value || overview.error.value) return;
    pendingFocus = undefined;

    // Consume the intent while retaining an actively edited search control. A
    // later blur/background refresh must not revive this navigation's focus move.
    const active = document.activeElement;
    if (active instanceof HTMLInputElement && element.value?.contains(active) && active.type === 'search') return;

    // Back returns to its originating event link. Restore the saved scroll only
    // for unchanged filters; a changed card layout instead reveals that link nearby.
    if (intent.action === 'back' && returnPosition) {
        const origin = [...(element.value?.querySelectorAll<HTMLAnchorElement>('[data-overview-event]') ?? [])]
            .find(link => link.dataset.overviewEvent === returnPosition?.eventId);
        if (origin) {
            origin.focus({preventScroll: true});
            if (returnPosition.filters === filterKey(query.value)) window.scrollTo({top: returnPosition.scrollY, behavior: 'instant'});
            else origin.scrollIntoView({block: 'nearest'});
            return;
        }
    }

    // Ordinary page/filter delivery, or a removed origin, announces this region
    // without imitating the old document-submit jump to its heading.
    element.value?.querySelector<HTMLElement>('.js-overview-heading')?.focus({preventScroll: true});
}

// GET search submits this region's controls, preserves other regions and the selected
// event, and drops both old pagers. Navigation needs no server-held per-tab state.
const searchQueryFields = computed(() => Object.entries(route.query).filter(([key, value]) => typeof value === 'string'
    && !['q', 'type', 'page', 'childPage'].some(name => key === prefix.value + name)) as Array<FrontendOverviewQueryField>);

/**
 * Build the supplied page number's ordinary href for the current parent-child or main region context.
 * Reuse the same prefixed URL merge/fragment as enhanced paging while preserving
 * other query fields. This helper sends no read, clamps no server page and
 * changes no saved membership or browser history by itself.
 */
function pageHref(next: number): string {
    return navigationHref({[displayed.value?.parent ? 'childPage' : 'page']: String(next)});
}

/**
 * Build the supplied Event card's ordinary expansion href with child paging reset.
 * Retain current filters and sibling region state through shared navigation URL
 * composition. Constructing the link discovers no child content and grants no
 * resource admission; actual destination reads remain server-authorized.
 */
function expandHref(card: EntityCardContract): string {
    return navigationHref({event: card.id, childPage: undefined});
}

/**
 * Navigate to the supplied type while including the current local search and resetting both region pagers.
 * All removes the explicit type filter; existing Event and sibling fields survive
 * through the normal merge. The admitted target read precedes replace-history delivery,
 * and selecting a filter changes no entity membership or visibility preference.
 */
function filterType(type: string): void {

    // Type buttons submit the search field's current draft as well. Preserve that
    // behavior and reset both pagers without disturbing the selected event or other regions.
    void navigate({q: search.value || undefined, type: type === 'all' ? undefined : type,
        page: undefined, childPage: undefined}, 'replace');
}

/**
 * Save the supplied admitted card's requested personal placement only while current write authority is usable.
 * Keep placement wording separate from shared archival and use one scoped generated
 * command through the selected menu marker. Server membership and persistence remain
 * authoritative; invalidated/fallback snapshots cannot authorize another mutation.
 */
async function setVisibility(
    card: EntityCardContract,
    value: OverviewVisibilityInputContract['visibility'],
): Promise<void> {
    if (writesBlocked.value) return;
    const success = value === 'hidden' ? 'overview.visibilityHidden'
        : value === 'shown' ? 'overview.visibilityShown' : 'overview.visibilityDefault';
    await presentMenuCommand(card, () => command.run((scope) => api.visibility(card.type, card.id, value, scope), true, false,
        {success}));
}

/**
 * Request the supplied card's actual archive/restore capability through its existing feature lifecycle owner.
 * Require current write admission and preserve inherited/scheduled confirmation wording.
 * Shared archival changes no private placement and is separate from hard deletion;
 * server checks/persistence and common read recovery retain actual outcomes.
 */
async function archive(card: EntityCardContract, restore: boolean): Promise<void> {
    if (writesBlocked.value || !card.capabilities?.[restore ? 'restore' : 'archive']) return;
    const lifecycle = card.type === 'event' ? eventLifecycle : card.type === 'drivers' ? driversLifecycle
        : card.type === 'survey' ? surveyLifecycle : card.type === 'activity' ? activityLifecycle : packingLifecycle;
    await presentMenuCommand(card, () => lifecycle.archive(card.id, restore, card.inheritedArchived,
        card.type === 'event' ? restore ? 'event.confirmRestore' : 'event.confirmArchive' : undefined, !!card.automation));
}

/**
 * Request pause/resume only for a currently write-admitted card with projected schedule-management capability.
 * Bind only the supported Event or standalone Activity lifecycle operation; unsupported
 * families remain inert. Shared confirmation/server eligibility own elapsed schedule
 * semantics, and no date inference or alternate schedule implementation is introduced.
 */
async function automate(card: EntityCardContract, paused: boolean): Promise<void> {
    if (writesBlocked.value || !card.automation?.canManage) return;

    // Only these existing feature APIs support independent schedules. Other
    // cards stay inert even if an obsolete callback survives their replacement.
    const lifecycle = card.type === 'event' ? eventLifecycle : card.type === 'activity' ? activityLifecycle : null;
    if (!lifecycle) return;
    await presentMenuCommand(card, () => lifecycle.automate(card.id, paused));
}

/**
 * Retain the supplied card's exact typed identity through its provided asynchronous menu command/read completion.
 * Use shared presentAction for marker lifetime/finally cleanup. Confirmation, dispatch
 * and failure remain with the operation owner; the marker contains no copied authority,
 * draft or command receipt and cannot authorize another card's write.
 */
async function presentMenuCommand(card: EntityCardContract, operation: FrontendAsyncOperation): Promise<void> {
    await presentAction(pendingMenu, {type: card.type, id: card.id}, operation);
}

/**
 * Permanently delete the supplied current write-admitted card through shared removal and confirmed-navigation owners.
 * Retain its type/ID pending marker and feature-specific success wording while shared
 * confirmation/departure consent and generated API perform one deletion. Failed
 * destination delivery retains read/navigation recovery, never another eligible DELETE.
 */
async function remove(card: EntityCardContract): Promise<void> {
    if (writesBlocked.value) return;
    const success = card.type === 'event' ? 'event.deleted' : card.type === 'drivers' ? 'drivers.deleted'
        : card.type === 'survey' ? 'survey.deleted' : card.type === 'activity' ? 'activity.deleted' : 'packing.deleted';
    const intent = {type: card.type, id: card.id};
    await presentAction(pendingRemoval, intent,
        () => removal.remove({operation: deleteCard, confirmation: 'overview.confirmDelete', success}));

    /**
     * Dispatch the enclosing removal's selected card type/ID through its actual generated feature deletion API and command scope.
     * Use the finite existing Event/Drivers/Survey/Activity/Packing adapter without recreating
     * ownership policy or deleting Query data speculatively. Shared removal retains
     * confirmation, uncertainty and confirmed destination handling; no write is automatically retried.
     */
    async function deleteCard(commandScope: FrontendRequestScope): Promise<void> {
        if (card.type === 'event') await eventApi.deleteEvent(card.id, commandScope);
        else if (card.type === 'drivers') await driversApi.deleteDrivers(card.id, commandScope);
        else if (card.type === 'survey') await surveyApi.deleteSurvey(card.id, commandScope);
        else if (card.type === 'activity') await activityApi.deleteActivity(card.id, commandScope);
        else await packingApi.deletePacking(card.id, commandScope);
    }
}

/**
 * Request the supplied main/child page number through ordinary admitted region navigation.
 * Select the pager from current parent context and retain push-history/page focus
 * semantics. The server normalizes actual bounds; this handler commits no failed
 * target, mutates no card and leaves sibling region URL fields intact.
 */
function page(next: number): void {
    void navigate({[displayed.value?.parent ? 'childPage' : 'page']: String(next)}, 'push', 'page');
}
</script>
<template>

    <!-- The collection supplies its existing accordion heading. Its Refresh
         consumes this region's state/read owner and never moves on empty reads. -->
    <slot name="header" :refresh-action="refreshAction" :refresh="refreshOverview" />
    <div :id="collapseId" :class="{'accordion-collapse collapse show': collapseId}"
        v-show="!collapseId || active">
        <div :class="{'accordion-body': collapseId}">

            <!-- Keep initial skeleton status unsuppressed; only confirmed content is busy
                 during background reads, which leave cards and focused controls mounted. -->
            <section ref="element" :id="regionId" class="js-overview-region" :data-collection="collection" :data-region="region"
                :aria-busy="!!displayed && (overview.isFetching.value || !!pendingRead)">

                <!-- Lifecycle/visibility results use common notifications. Read
                     failures and unknown outcomes retain this region's recovery surface. -->
                <CommandFeedback :feedback="command.feedback" :disabled="command.pending.value || command.recovering.value" />

                <!-- The shared notice owner suppresses only the exact failed GET already
                     presented by common delivery recovery. Independent reads stay visible. -->
                <StatusNotice v-if="readError || failedRead" kind="warning" :last-updated-at="lastUpdatedAt" :retry-at="retryAt"
                    :read-error="navigationError ?? readError"
                    :action="{state: refreshAction, label: messages.t('common.retry'), class: 'ms-2'}" @action="refreshOverview">{{
                    messages.t(displayed ? 'state.stale' : 'state.loadFailed')
                }}</StatusNotice>

                <!-- Pending authority and an unsent local search draft keep the
                     progressive search controls mounted. An empty unfiltered region keeps
                     Refresh through this same command/read owner. Its form and heading
                     remain mounted across empty/populated transitions. -->
                <form
                    class="d-flex flex-wrap gap-2 align-items-center"
                    :class="{'mb-3': showSearchControls || !$slots.header}"
                    method="get" :action="frontendOverviewPath"
                    @submit.prevent="submitSearch"
                >

                    <!-- Keep this navigation focus target visually hidden;
                         the existing collection heading already names empty membership. -->
                    <h3 class="js-overview-heading visually-hidden mb-0" tabindex="-1">{{ title }}</h3>
                    <template v-if="showSearchControls">
                        <input v-for="[name, value] in searchQueryFields" :key="name" type="hidden" :name="name" :value="value" />
                        <div class="input-group input-group-sm" style="max-width: 320px">
                            <span class="input-group-text"><i class="bi bi-search" aria-hidden="true"></i></span
                            ><input
                                :value="search"
                                @input="editSearch"
                                :name="prefix + 'q'"
                                class="form-control"
                                type="search"
                                :maxlength="parameterFieldAttributes.getOverview.query.q.maxLength"
                                :aria-label="
                                    messages.t('overview.collectionSearch', {
                                        title: title.toLocaleLowerCase(context.locale.value),
                                    })
                                "
                                :placeholder="
                                    messages.t('overview.collectionSearch', {
                                        title: title.toLocaleLowerCase(context.locale.value),
                                    }) + '…'
                                "
                            />
                        </div>
                        <ActionButton type="submit" class="btn-sm" variant="outline-secondary" :state="navigationAction"
                            :name="prefix + 'type'" :value="query.type ?? 'all'">{{
                            messages.t('overview.search')
                        }}</ActionButton>

                        <!-- Preserve the Filter disclosure and ordinary type submit buttons.
                             Search stays first in DOM order so Enter retains the current type. The
                             shared disclosure owns dismissal/focus; this region owns URL selection. -->
                        <AppNavigationDropdown :navigation="false" menu-tag="ul"
                            :label="messages.t('overview.filter')"
                            trigger-class="btn btn-outline-secondary btn-sm dropdown-toggle">
                            <li>
                                <button class="dropdown-item" type="submit" :name="prefix + 'type'"
                                    value="all" data-type="all" :aria-pressed="(query.type ?? 'all') === 'all'" :disabled="navigationAction.disabled.value"
                                    @click.prevent="filterType('all')">{{ messages.t('overview.allTypes') }}</button>
                            </li>
                            <li><hr class="dropdown-divider" /></li>
                            <li v-for="type in filterTypes" :key="type">
                                <button class="dropdown-item" type="submit" :name="prefix + 'type'"
                                    :value="type" :data-type="type" :aria-pressed="query.type === type" :disabled="navigationAction.disabled.value"
                                    @click.prevent="filterType(type)">{{ messages.t(`overview.types.${type}`) }}</button>
                            </li>
                        </AppNavigationDropdown>
                        <span v-if="displayed" class="small text-body-secondary" aria-live="polite">{{
                            messages.t('overview.matching', {count: displayed.matchingEntities})
                        }}</span>
                    </template>
                    <RefreshButton v-if="!$slots.header" class="ms-auto" show-label :state="refreshAction" @refresh="refreshOverview" />
                </form>
                <LoadingSkeleton v-if="initialLoading" variant="cards" :rows="4" />
                <template v-if="displayed">
                    <template v-if="displayed.parent">
                        <a
                            class="btn btn-sm mb-3 btn-outline-secondary"
                            :href="navigationHref({event: undefined, childPage: undefined})" :aria-disabled="navigationAction.disabled.value"
                            @click="followNavigation($event, {event: undefined, childPage: undefined}, 'push', 'back')"
                        >
                            <i class="bi bi-arrow-left me-1" aria-hidden="true"></i>{{ messages.t('overview.back') }}
                        </a>
                        <EntityCard
                            :card="displayed.parent"
                            :interaction="cardInteraction(displayed.parent)"
                            :disabled="actionsBlocked"
                            :navigation-state="navigationAction"
                            :read-revision="imageReadRevision"
                            :active="active"
                            @visibility="setVisibility(displayed.parent, $event)"
                            @archive="archive(displayed.parent, $event)"
                            @automate="automate(displayed.parent, $event)"
                            @remove="remove(displayed.parent)"
                        >
                            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                                <h4 class="h5 mb-0">
                                    {{
                                        messages.t('overview.linkedHeading', {
                                            title,
                                            count: displayed.totalChildren,
                                        })
                                    }}
                                </h4>
                                <a
                                    v-if="query.q || (query.type && query.type !== 'all')"
                                    class="btn btn-sm btn-outline-secondary"
                                    :href="navigationHref({q: undefined, type: undefined, page: undefined, childPage: undefined})" :aria-disabled="navigationAction.disabled.value"
                                    @click="followNavigation($event, {q: undefined, type: undefined, page: undefined, childPage: undefined}, 'replace')"
                                    >{{ messages.t('overview.showAllLinked') }}</a
                                >
                            </div>
                            <OverviewItems
                                :view="displayed"
                                :disabled="actionsBlocked"
                                :navigation-state="navigationAction"
                                :read-revision="imageReadRevision"
                                :active="active"
                                :page-href="pageHref"
                                :expand-href="expandHref"
                                :card-interaction="cardInteraction"
                                @visibility="setVisibility"
                                @archive="archive"
                                @automate="automate"
                                @remove="remove"
                                @page="page"
                            />
                        </EntityCard>
                    </template>
                    <OverviewItems
                        v-else
                        :view="displayed"
                        :disabled="actionsBlocked"
                        :navigation-state="navigationAction"
                        :read-revision="imageReadRevision"
                        :active="active"
                        :page-href="pageHref"
                        :expand-href="expandHref"
                        :card-interaction="cardInteraction"
                        @visibility="setVisibility"
                        @archive="archive"
                        @automate="automate"
                        @remove="remove"
                        @expand="expand"
                        @page="page"
                    />
                    <!-- A prepared Access destination is independently supplied by the host. These entries never open an ordinary card or expose its actions. -->
                    <ul v-if="openPreparedAccess && displayed.accessEntries?.length" class="list-group list-group-flush">
                        <li v-for="entry in displayed.accessEntries" :key="entry.resource.resourceType + ':' + entry.resource.resourceId"
                            class="list-group-item d-flex justify-content-between align-items-center gap-2">
                            <span>{{ entry.title }}</span>
                            <ActionButton :disabled="actionsBlocked" @click="openPreparedAccess(entry.resource)">
                                {{ messages.t('permissions.openAccess') }}
                            </ActionButton>
                        </li>
                    </ul>
                    <!-- The prepared host reads this separate page without changing ordinary Overview filters or page history. -->
                    <div v-if="openPreparedAccess && displayed.accessPagination" class="d-flex gap-2">
                        <ActionButton v-if="displayed.accessPagination.hasPrevious" :disabled="actionsBlocked"
                            @click="pageAccess(displayed.accessPagination.page - 1)">{{ messages.t('overview.previous') }}</ActionButton>
                        <ActionButton v-if="displayed.accessPagination.hasNext" :disabled="actionsBlocked"
                            @click="pageAccess(displayed.accessPagination.page + 1)">{{ messages.t('overview.next') }}</ActionButton>
                    </div>
                </template>
            </section>
            <slot />
        </div>
    </div>
</template>
