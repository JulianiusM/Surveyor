<script setup lang="ts">

/**
 * Owns the shared Event discovery/selection presentation used by creation and association settings.
 * A feature supplies its actual search endpoint and query-key families; the picker keeps only filter/search,
 * confirmed cursor visits, displayed selected projection and an explicit selected-ID draft emitted to the parent.
 * Captured actor/epoch/filter/locale generations fence delayed reads, while failed pagination retains only the
 * same admitted family's confirmed page and timestamp. Discovery denial releases protected options/labels
 * without erasing the user's selected ID or another parent's independently admitted title. Inline/dialog
 * hosts share rendering, explicit paging/retry and title-only producer adaptation; seeing or selecting an
 * option never grants creation/linkage, which the feature's later command must independently establish.
 */


import type {EventPickerProps, EventPickerEmits} from '../../../types/browser/FrontendComponentTypes';
import type {EventPickerHistoryCursorNumber, EventPickerPendingActionKindGeneration, EventPickerCompletedReadGenerationDirection, EventPickerConfirmedPageFamilyResult, EventPickerOptions as Options, FrontendEventPickerOption, FrontendEventPickerQuery, FrontendEventPickerSelection, FrontendEventPickerNavigation, FrontendEventPickerPageDirection} from '../../../types/browser/FrontendUiTypes';
import type {QueryFunctionContext} from '@tanstack/vue-query';
import {computed, onBeforeUnmount, reactive, ref, shallowRef, watch} from 'vue';
import {useQuery} from '@tanstack/vue-query';
import {useActionState, useFrontend, refreshInterval} from '../../app/context';
import {isReadDenial} from '../../app/transport/transport';
import {ObsoleteRequestError} from '../../app/transport/errors';
import {retireQueryFamily, useQueryAdmission} from '../../app/queries/queryCache';
import {useDebouncedValue} from '../../composables/presentation/debounced';
import {useReadRetry, useReadRetryAt} from '../../composables/commands/feedback';
import ActionButton from '../feedback/ActionButton.vue';
import AppDialog from '../navigation/AppDialog.vue';
import LoadingSkeleton from '../feedback/LoadingSkeleton.vue';
import StatusNotice from '../feedback/StatusNotice.vue';

const props = withDefaults(defineProps<EventPickerProps>(), {active: true});
const emit = defineEmits<EventPickerEmits>();
const context = useFrontend();
const {messages} = context;
const open = ref(false);

// Cursor history describes confirmed visits only. A failed Next/Previous request keeps
// this page and its history intact; Retry repeats the requested read, never a selection.
const history = ref<EventPickerHistoryCursorNumber[]>([]);
const requestedCursor = ref<string>();
const requestedPage = ref(1);
const direction = ref<FrontendEventPickerNavigation>('reset');
const shownPage = computed(() => history.value.at(-1)?.number ?? 1);
const filters = reactive({q: '', from: '', to: '', period: 'all', archive: 'all', deadline: 'all'});
const supportsDetailFilters = ref(true);
const searchPending = ref(false);
const search = useDebouncedValue(computed(() => filters.q), 200, finishTypedSearch);
const jitter = context.browser ? Math.round(Math.random() * 3000) : 0;
const selected = ref<FrontendEventPickerSelection | null>(
    props.current ?? null,
);
const resolvedSelection = ref(props.current?.id === props.modelValue ? props.modelValue : null);
let readGeneration = 0;

// Admission still blocks every paging action during discovery. Only an explicit
// initiating control owns its spinner/focus; filters and polling claim none.
const pendingAction = ref<EventPickerPendingActionKindGeneration | null>(null);
let completedRead: EventPickerCompletedReadGenerationDirection | undefined;
const confirmedPage = shallowRef<EventPickerConfirmedPageFamilyResult>();
const invalidDates = computed(() => !!filters.from && !!filters.to && filters.from > filters.to);
const filterKey = computed(() => JSON.stringify({...filters, q: search.value}));
const family = computed(() => JSON.stringify([
    props.source.filterKey(context.session.value?.context, context.locale.value, filterKey.value), context.epoch.value,
]));
const query = computed<FrontendEventPickerQuery>(() => ({
    q: search.value.trim() || undefined,
    from: filters.from || undefined,
    to: filters.to || undefined,
    period: filters.period as FrontendEventPickerQuery['period'],
    archive: filters.archive as FrontendEventPickerQuery['archive'],
    deadline: filters.deadline as FrontendEventPickerQuery['deadline'],
    selectedId: props.modelValue ?? undefined,
    cursor: requestedCursor.value,
}));
const key = computed(() => props.source.pageKey(context.session.value?.context, context.locale.value, filterKey.value, query.value));
const disclosed = computed(() => props.active !== false && (!!props.inline || open.value));
const readEligible = computed(() => context.hydrated.value && context.ready.value && context.visible.value
    && props.active !== false && !props.disabled && !invalidDates.value && !searchPending.value

    // A closed picker resolves an unknown selected ID once, including authoritative null.
    // Its current parent projection can retire that resolution; hidden tabs never search.
    && (disclosed.value || (!!props.modelValue && resolvedSelection.value !== props.modelValue)));

// Automatic terminal-denial suppression must not hide explicit recovery controls.
// Read completion uses feature eligibility, independently of the observer's old error.
const readAdmission = useQueryAdmission(context, key, readEligible);
const enabled = readAdmission.enabled;

/**
 * Report whether current picker input/disclosure/read eligibility and context dispatch admission permit discovery.
 * readEligible includes initialization, visibility, active/disabled/date/search state and the one-time
 * closed selection-resolution case. The predicate starts no GET and does not infer option or linkage
 * permission from a retained page; already captured responses keep their separate generation/actor fences.
 */
function mayReadOptions(): boolean {
    return readEligible.value && context.mayRead();
}
const options = useQuery({
    queryKey: key,
    enabled,
    meta: readAdmission.meta,
    queryFn: readOptions,
    gcTime: 0,
    refetchInterval: (state) => enabled.value && disclosed.value
        ? refreshInterval(state.state.error, state.state.fetchFailureCount, jitter) : false,
});
const retryAvailable = useReadRetry(() => options.error.value);
const retryAt = useReadRetryAt(() => options.error.value, retryAvailable);
const readAction = useActionState({eligible: mayRequestOptions,
    blocked: () => searchPending.value || options.isFetching.value});
watch([options.isFetching, pendingAction], finishPendingAction, {flush: 'post'});

/**
 * Release only the current generation's initiating paging/retry presentation marker once fetching has settled.
 * A cancelled old query cannot clear a replacement visit's marker, while a cached target that dispatches
 * no request can still settle through the marker watcher. This changes no query admission, history,
 * result, cancellation or retry deadline and never claims success from the absence of a spinner alone.
 */
function finishPendingAction(): void {

    // A canceled old query cannot release a replacement visit. A fresh cached
    // target may dispatch no request at all, so observe the marker itself too.
    if (!options.isFetching.value && pendingAction.value?.generation === readGeneration) pendingAction.value = null;
}

/**
 * Combine current discovery-read eligibility with the read owner's Retry-After availability.
 * The shared action owner separately blocks typed-search and in-flight work, keeping explicit paging/
 * retry controls on the same admission as dispatch. Returning true does not choose an Event or renew
 * relationship authority, and no new timer or independent cooldown is created by the picker.
 */
function mayRequestOptions(): boolean { return mayReadOptions() && retryAvailable.value; }

// TanStack placeholder data disappears on terminal pagination errors. Retain one confirmed
// presentation explicitly, scoped to this actor/epoch/filter/locale; it is never edit authority.
const displayed = computed(() => context.ready.value && !isReadDenial(options.error.value)
    && confirmedPage.value?.family === family.value
    ? confirmedPage.value.result : undefined);
const visibleOptions = computed(uniqueOptions);
watch(options.error, retireDeniedOptions, {flush: 'sync'});

/**
 * Retire this discovery family's protected response only after a validated read denial.
 * Advance the visit generation, release the confirmed page and keep a selected title only from a
 * matching current parent projection; retain the selected draft ID/resolution guard. Retire the supplied
 * feature filter family while preserving explicit retry, so hidden selection resolution cannot loop
 * and unrelated parent content/settings admission is not revoked by this discovery failure.
 */
function retireDeniedOptions(failure: Error | null): void {
    if (!isReadDenial(failure)) return;

    // Retire the outstanding visit before clearing its observed cache family.
    // gcTime only removes unused queries; a mounted picker must also release
    // its previously readable protected response while keeping Retry attached.
    retireReads();
    confirmedPage.value = undefined;
    selected.value = props.current?.id === props.modelValue ? props.current : null;
    void retireQueryFamily(context.queryClient,
        props.source.filterKey(context.session.value?.context, context.locale.value, filterKey.value), failure);
}

/**
 * Project one displayed choice per exact option ID from the same-family confirmed response.
 * Preserve first-occurrence order with a local Set and leave the authoritative cached response unchanged,
 * including bounded batches that repeat an ID. Return an empty list without an admitted displayed page;
 * this presentation deduplication neither rewrites identities nor selects/grants a destination.
 */
function uniqueOptions(): FrontendEventPickerOption[] {
    const result: FrontendEventPickerOption[] = [];
    const seen = new Set<string>();
    for (const option of displayed.value?.items ?? []) {
        if (seen.has(option.id)) continue;
        seen.add(option.id);
        result.push(option);
    }
    return result;
}

/**
 * Read the feature's current discovery query after capturing actor and requested visit generation/direction/cursor/page.
 * Pass a copied query and AbortSignal to the supplied search owner, then reject ObsoleteRequestError if
 * generation, actor or eligibility retired before delivery. Only a current result records completedRead
 * for later successful-page adoption; dispatch alone cannot advance confirmed history or label authority.
 */
async function readOptions({signal}: QueryFunctionContext<readonly unknown[]>): Promise<Options> {
    const generation = readGeneration;
    const scope = context.capture();
    const visit = {generation, direction: direction.value, cursor: requestedCursor.value, page: requestedPage.value};
    const result = await props.source.search({...query.value}, scope, signal);
    if (generation !== readGeneration || !context.isCurrent(scope) || !readEligible.value) throw new ObsoleteRequestError();
    completedRead = visit;
    return result;
}

/**
 * Retire this picker's current visit and request presentation without cancelling unrelated selectors.
 * Increment the generation, clear pending/completed markers and cancel only the exact current query key.
 * The same-family last confirmed page can remain readable during a replacement visit; retired responses
 * cannot commit history or restore a selected label even when the feature transport cannot interrupt them.
 */
function retireReads(): void {
    readGeneration++;
    pendingAction.value = null;
    completedRead = undefined;
    void context.queryClient.cancelQueries({queryKey: key.value, exact: true});
}

/**
 * Reset the bounded cursor history and requested visit to page one after filters/family change.
 * Retire outstanding delivery, clear cursor and confirmed page, and mark direction reset without changing
 * the parent's independently selected Event ID. This creates no selection, link command or authority
 * from previous pages; query admission decides whether the newly configured first page may be read.
 */
function resetBrowsing(): void {
    retireReads();
    history.value = [];
    requestedCursor.value = undefined;
    requestedPage.value = 1;
    direction.value = 'reset';
    confirmedPage.value = undefined;
}

/**
 * Mark immediate typed-search work pending and retire the old discovery visit before debounce settles.
 * The raw filter text remains a genuine presentation draft; no new query or selection is dispatched
 * here. readEligible blocks old input while the shared debounce owner establishes the next search,
 * preventing a late response for prior text from committing a page or selected label.
 */
function editSearch(): void {
    searchPending.value = true;
    retireReads();
}

/**
 * Start a fresh first-page visit once a pending typed search has settled, including returning to identical text.
 * Reset cursor/generation, release searchPending and explicitly refetch only when discovery remains
 * admitted, sharing any in-flight work with cancelRefetch=false. Merely re-enabling an unchanged cancelled
 * key is not proof of a new read; an explicit filter reset can consume the pending input first.
 */
function finishTypedSearch(): void {
    if (!searchPending.value) return;
    resetBrowsing();
    searchPending.value = false;
    if (mayReadOptions()) void options.refetch({cancelRefetch: false});
}

watch(() => filters.q, editSearch, {flush: 'sync'});
watch(family, resetBrowsing, {flush: 'sync'});
watch(readEligible, pauseDiscovery, {flush: 'sync'});
watch(() => props.modelValue, retireReads, {flush: 'sync'});
watch([() => context.session.value?.context, context.epoch], retireIdentity, {flush: 'sync'});
watch(() => props.source, resetSourceFilters, {flush: 'sync'});
onBeforeUnmount(retireReads);

/**
 * Retire outstanding visits when the watched discovery eligibility becomes false.
 * A true value needs no extra action because the existing query admission handles dispatch; false
 * advances generation/cancellation through retireReads. This preserves selected draft identity and
 * ordinary read ownership rather than clearing a selection whenever a tab or picker disclosure hides.
 */
function pauseDiscovery(value: boolean): void {
    if (!value) retireReads();
}

/**
 * Release selected display/resolution state when the watched actor context or epoch changes.
 * Reset producer filter-support presentation so later current authority can resolve this new scope;
 * the parent still owns its selected-ID draft. A same-scope ordinary read does not call this watcher,
 * and retiring labels does not fabricate a new Event selection or save an association.
 */
function retireIdentity(): void {
    selected.value = null;
    resolvedSelection.value = null;
    resetSourceFilters();
}

/**
 * Restore the existing full-detail filter presentation default for a new producer or actor scope.
 * Set supportsDetailFilters true without changing ordinary filter values, selected ID or grants; the
 * next admitted response may declare a title-only producer and release unsupported predicates. This
 * method is presentation setup, not a request for protected calendar fields or server eligibility.
 */
function resetSourceFilters(): void {
    supportsDetailFilters.value = true;
}

/**
 * Commit only a successful settled result carrying this generation's completed discovery visit.
 * Update bounded history according to previous/current/new direction, then retain its actual query read
 * timestamp and selected projection, including authoritative null. Mark the selected ID resolved and
 * honor title-only producers by releasing unsupported date/period/archive/deadline filters together.
 * Pending/error/cache-only arrivals cannot manufacture a page visit or successful freshness evidence.
 */
function receiveOptions(): void {
    const result = options.data.value;
    const visit = completedRead;
    if (!result || !visit || visit.generation !== readGeneration || options.isFetching.value || options.isError.value) return;
    completedRead = undefined;
    if (visit.direction === 'previous') history.value = history.value.slice(0, -1);
    else if (visit.direction !== 'current') {
        history.value = [...history.value, {cursor: visit.cursor, number: visit.page}].slice(-100);
    }
    direction.value = 'current';

    // The settled query supplies its actual successful receipt, including equal
    // responses. Failed/pending pages never manufacture a new freshness timestamp.
    confirmedPage.value = {family: family.value, result, updatedAt: options.dataUpdatedAt.value};
    selected.value = result.selected;
    resolvedSelection.value = props.modelValue;

    // A title-only producer cannot evaluate protected detail predicates. Release
    // those filter values together; ordinary text search retains its own draft.
    supportsDetailFilters.value = result.supportsDetailFilters !== false;
    if (!supportsDetailFilters.value) Object.assign(filters, {from: '', to: '', period: 'all', archive: 'all', deadline: 'all'});
}
watch([options.data, options.dataUpdatedAt, options.isFetching], receiveOptions, {immediate: true});
watch(
    () => props.current,
    (value, previous) => {
        if (value?.id === props.modelValue) {
            selected.value = value;
            resolvedSelection.value = props.modelValue;
        } else if (previous?.id === props.modelValue && selected.value?.id === previous.id) {

            // A closed picker consumes its owner's refreshed authority. Resolve this
            // still-selected draft once through discovery instead of retaining an old label.
            selected.value = null;
            resolvedSelection.value = null;
        }
    },
);
const selection = computed(() =>
    props.modelValue ? (selected.value?.id === props.modelValue ? selected.value : null) : null,
);
const selectionTitle = computed(() =>
    props.modelValue
        ? selection.value?.title || messages.value.t('eventPicker.currentEvent')
        : messages.value.t('eventPicker.noEvent'),
);

/**
 * Emit an explicit option ID, or null for no Event, while the caller has not disabled the picker.
 * Keep the chosen display projection/resolution marker locally and close the disclosure; the parent
 * owns the actual selected draft and later creation/association command. No linkage, bypass use or
 * server eligibility is inferred from this deliberate presentation choice.
 */
function choose(value: FrontendEventPickerOption | null): void {
    if (props.disabled) return;
    selected.value = value;
    resolvedSelection.value = value?.id ?? null;
    emit('update:modelValue', value?.id ?? null);
    open.value = false;
}

/**
 * Request the displayed confirmed page's next cursor only while it exists and the read action is available.
 * Supply next direction and the next visible page number to requestPage; confirmed history changes
 * only after a successful current read. A missing cursor or blocked action is a no-op and never
 * converts an empty batch, pending request or failed delivery into a committed navigation visit.
 */
function next(): void {
    const cursor = displayed.value?.nextCursor;
    if (!cursor || !readAction.isAvailable()) return;
    requestPage('next', cursor, shownPage.value + 1);
}

/**
 * Request the preceding confirmed cursor-history entry only while that visit and current read action remain available.
 * Delegate its saved cursor/page number to requestPage without popping history optimistically. Failure
 * therefore preserves the current displayed page and previous visit, while actual successful adoption
 * commits the history change separately and leaves selected Event identity untouched.
 */
function previous(): void {
    const prior = history.value.at(-2);
    if (!prior || !readAction.isAvailable()) return;
    requestPage('previous', prior.cursor, prior.number);
}

/**
 * Stage a requested direction/cursor/page while preserving confirmed history until successful adoption.
 * Retire the old visit, mark only this initiating generation/control pending and update requested state.
 * If a repeated Next/Previous retains the same query key, explicitly refetch admitted work with
 * cancelRefetch=false so automatic query delivery and retry share one request instead of dispatching twice.
 */
function requestPage(nextDirection: FrontendEventPickerPageDirection, cursor: string | undefined, number: number): void {
    const previousKey = JSON.stringify(key.value);
    retireReads();
    pendingAction.value = {kind: nextDirection, generation: readGeneration};
    direction.value = nextDirection;
    requestedCursor.value = cursor;
    requestedPage.value = number;

    // Retrying Next/Previous can reuse the failed query key. Keep query-owned automatic
    // delivery and this explicit retry on the same in-flight read rather than issuing twice.
    if (mayReadOptions() && JSON.stringify(key.value) === previousKey) void options.refetch({cancelRefetch: false});
}

/**
 * Explicitly retry the current requested discovery read only while its shared action is available.
 * Mark retry as the initiating control for this generation and let the existing query refetch/classify
 * the result; pending/error history and selection are not changed optimistically. This repeats a read
 * only, without reselecting an Event, replaying a relationship command or introducing another cooldown owner.
 */
function retry(): void {
    if (!readAction.isAvailable()) return;
    pendingAction.value = {kind: 'retry', generation: readGeneration};
    void options.refetch();
}

/**
 * Clear this browsing filter draft immediately while preserving the independently selected Event ID.
 * Require enabled props, reset raw/debounced search and pending marker together, then reset cursor/
 * generation and refetch only while admitted. A queued typing completion cannot restore old filters
 * or dispatch an extra page after this explicit reset has already consumed that pending input.
 */
function reset(): void {
    if (props.disabled) return;
    Object.assign(filters, {q: '', from: '', to: '', period: 'all', archive: 'all', deadline: 'all'});

    // Clear filters is immediate. A queued typing timer may settle later, but cannot start
    // another search once this explicit reset has consumed the pending input.
    search.value = '';
    searchPending.value = false;
    resetBrowsing();
    if (mayReadOptions()) void options.refetch({cancelRefetch: false});
}

/**
 * Format only the admitted option's available civil dates, period/archive/deadline flags and description.
 * Compare complete start/end spellings with today's UTC date for visible upcoming/ongoing/ended wording,
 * omit absent details and join remaining text with separators. This computes no discovery eligibility,
 * protected calendar filtering, archive grant or permission to save the selected relationship.
 */
function details(event: FrontendEventPickerOption): string {
    const today = new Date().toISOString().slice(0, 10);
    const period = event.startDate && event.endDate
        ? event.startDate > today
            ? 'eventPicker.upcoming'
            : event.endDate < today
                ? 'eventPicker.ended'
                : 'eventPicker.ongoing'
        : undefined;

    return [
        event.startDate && event.endDate ? event.startDate + ' – ' + event.endDate : '',
        period ? messages.value.t(period) : '',
        event.archived === undefined ? '' : messages.value.t(event.archived ? 'common.archived' : 'common.active'),
        event.deadlinePassed ? messages.value.t('eventPicker.deadlinePassed') : '',
        event.description,
    ]
        .filter(Boolean)
        .join(' · ');
}
</script>

<template>
    <div class="entity-picker">
        <template v-if="!inline">
            <label class="form-label" :for="prefix + '-event-button'">{{
                messages.t('eventPicker.assignEvent')
            }}</label>
            <ActionButton
                :id="prefix + '-event-button'"
                class="w-100 text-start"
                variant="outline-light"
                :disabled="disabled"
                @click="open = true"
                ><i class="bi bi-calendar-event me-2" aria-hidden="true"></i
                >{{ selectionTitle }}</ActionButton
            >
        </template>
        <component
            :is="inline ? 'div' : AppDialog"
            :open="open"
            :title="messages.t('eventPicker.chooseEvent')"
            :pending="disabled"
            :fullscreen-on-small="false"
            :initial-focus="'#' + prefix + '-search'"
            @close="open = false"
        >
            <div class="entity-picker-content">
                <div class="row g-2 align-items-end mb-2">
                    <div class="col">
                        <label class="form-label" :for="prefix + '-search'">{{
                            messages.t('eventPicker.searchEvents')
                        }}</label>
                        <input
                            :id="prefix + '-search'"
                            v-model="filters.q"
                            type="search"
                            autocomplete="off"
                            class="form-control text-bg-dark"
                            :placeholder="messages.t('eventPicker.eventSearchPlaceholder')"
                            :disabled="disabled"
                            :aria-controls="prefix + '-list'"
                            @keydown.enter.prevent
                        />
                    </div>
                    <div class="col-auto">
                        <ActionButton
                            class="btn-sm"
                            variant="outline-secondary"
                            :disabled="disabled"
                            @click="reset"
                            >{{ messages.t('eventPicker.resetFilters') }}</ActionButton
                        >
                    </div>
                </div>
                <details v-if="supportsDetailFilters" class="border border-secondary rounded p-2 mb-2">
                    <summary class="small">{{ messages.t('eventPicker.advancedFilters') }}</summary>
                    <div class="row g-2 mt-1">
                        <div class="col-sm-6">
                            <label class="form-label small" :for="prefix + '-from'">{{
                                messages.t('eventPicker.dateFrom')
                            }}</label
                            ><input
                                :id="prefix + '-from'"
                                v-model="filters.from"
                                class="form-control form-control-sm text-bg-dark"
                                type="date"
                                :disabled="disabled"
                            />
                        </div>
                        <div class="col-sm-6">
                            <label class="form-label small" :for="prefix + '-to'">{{
                                messages.t('eventPicker.dateTo')
                            }}</label
                            ><input
                                :id="prefix + '-to'"
                                v-model="filters.to"
                                class="form-control form-control-sm text-bg-dark"
                                type="date"
                                :disabled="disabled"
                            />
                        </div>
                        <div class="col-sm-4">
                            <label class="form-label small" :for="prefix + '-period'">{{
                                messages.t('eventPicker.period')
                            }}</label
                            ><select
                                :id="prefix + '-period'"
                                v-model="filters.period"
                                class="form-select form-select-sm text-bg-dark"
                                :disabled="disabled"
                            >
                                <option value="all">{{ messages.t('common.all') }}</option>
                                <option value="upcoming">{{ messages.t('eventPicker.upcoming') }}</option>
                                <option value="ongoing">{{ messages.t('eventPicker.ongoing') }}</option>
                                <option value="ended">{{ messages.t('eventPicker.ended') }}</option>
                            </select>
                        </div>
                        <div class="col-sm-4">
                            <label class="form-label small" :for="prefix + '-archive'">{{
                                messages.t('eventPicker.archiveFilter')
                            }}</label
                            ><select
                                :id="prefix + '-archive'"
                                v-model="filters.archive"
                                class="form-select form-select-sm text-bg-dark"
                                :disabled="disabled"
                            >
                                <option value="all">{{ messages.t('common.all') }}</option>
                                <option value="active">{{ messages.t('common.active') }}</option>
                                <option value="archived">{{ messages.t('common.archived') }}</option>
                            </select>
                        </div>
                        <div class="col-sm-4">
                            <label class="form-label small" :for="prefix + '-deadline'">{{
                                messages.t('eventPicker.deadlineFilter')
                            }}</label
                            ><select
                                :id="prefix + '-deadline'"
                                v-model="filters.deadline"
                                class="form-select form-select-sm text-bg-dark"
                                :disabled="disabled"
                            >
                                <option value="all">{{ messages.t('common.all') }}</option>
                                <option value="open">{{ messages.t('eventPicker.openDeadline') }}</option>
                                <option value="passed">{{ messages.t('eventPicker.passedDeadline') }}</option>
                            </select>
                        </div>
                    </div>
                </details>
                <div class="d-flex flex-wrap gap-2 align-items-center mb-2">
                    <ActionButton
                        class="btn-sm"
                        variant="outline-light"
                        :disabled="disabled"
                        :aria-pressed="!modelValue"
                        @click="choose(null)"
                        >{{ messages.t('eventPicker.noEvent') }}</ActionButton
                    >
                    <p class="small mb-0" role="status">
                        {{ messages.t('eventPicker.currentSelection', {title: selectionTitle}) }}
                    </p>
                </div>
                <p v-if="selection?.archived" class="small text-info">
                    {{ messages.t('eventPicker.archivedEventHint') }}
                </p>
                <p v-if="invalidDates" class="small text-danger" role="alert">
                    {{ messages.t('eventPicker.invalidEventDates') }}
                </p>

                <!-- Retain only this admitted family's successful page/time after
                     a temporary read failure; confirmed denial hides old choices. -->
                <StatusNotice v-else-if="options.error.value" kind="warning" class="small"
                    :last-updated-at="displayed ? confirmedPage?.updatedAt : undefined"
                    :retry-at="retryAt" :read-error="options.error.value">{{
                    messages.t(displayed ? 'state.stale' : 'state.loadFailed')
                }}</StatusNotice>

                <!-- Search/filter controls stay usable while the independently authorized
                     options load. Background reads retain the known choices and selection. -->
                <LoadingSkeleton v-if="!invalidDates && !displayed && !options.error.value" :rows="4" />
                <p v-if="options.isFetching.value && displayed" class="small text-secondary" role="status">
                    <span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>{{ messages.t('common.loading') }}
                </p>
                <ul
                    :id="prefix + '-list'"
                    class="list-group list-group-flush text-bg-dark overflow-auto"
                    :aria-label="messages.t('eventPicker.availableEvents')"
                    :aria-describedby="prefix + '-summary'"
                    :aria-busy="options.isFetching.value"
                    style="max-height: 22rem"
                >
                    <li
                        v-for="event in invalidDates ? [] : visibleOptions"
                        :key="event.id"
                        class="list-group-item text-bg-dark px-0"
                    >
                        <ActionButton
                            class="w-100 text-start"
                            variant="outline-light"
                            :class="{active: modelValue === event.id}"
                            :data-event-id="event.id"
                            :aria-pressed="modelValue === event.id"
                            :disabled="disabled"
                            @click="choose(event)"
                            ><span class="d-block fw-semibold text-break">{{ event.title }}</span
                            ><span class="d-block small text-secondary text-break">{{
                                details(event)
                            }}</span></ActionButton
                        >
                    </li>
                </ul>
                <p
                    v-if="!invalidDates && displayed"
                    :id="prefix + '-summary'"
                    class="small text-secondary mt-2 mb-2"
                    aria-live="polite"
                >
                    <template v-if="visibleOptions.length"
                        >{{
                            messages.t('eventPicker.eventPage', {
                                page: shownPage,
                                count: visibleOptions.length,
                            })
                        }}
                        {{ displayed.nextCursor ? messages.t('eventPicker.moreEvents') : '' }}</template
                    ><template v-else>{{
                        messages.t(
                            displayed.nextCursor
                                ? 'eventPicker.emptyEventBatch'
                                : 'eventPicker.noMatchingEvents',
                        )
                    }}</template>
                </p>
                <div class="frontend-action-row">
                    <ActionButton
                        v-if="history.length > 1"
                        class="btn-sm"
                        variant="outline-light"
                        :state="readAction"
                        :pending="pendingAction?.kind === 'previous' && options.isFetching.value"
                        @click="previous"
                        >{{ messages.t('eventPicker.previousPage') }}</ActionButton
                    ><ActionButton
                        v-if="displayed?.nextCursor"
                        class="btn-sm"
                        variant="outline-light"
                        :state="readAction"
                        :pending="pendingAction?.kind === 'next' && options.isFetching.value"
                        @click="next"
                        >{{ messages.t('eventPicker.nextPage') }}</ActionButton>

                    <!-- Query clears its prior error when Retry starts. Retain
                         that initiating control until its own delivery settles. -->
                    <ActionButton
                        v-if="options.error.value || pendingAction?.kind === 'retry' && options.isFetching.value"
                        class="btn-sm"
                        variant="outline-secondary"
                        :state="readAction"
                        :pending="pendingAction?.kind === 'retry' && options.isFetching.value"
                        @click="retry"
                        >{{ messages.t('common.retry') }}</ActionButton
                    >
                </div>
            </div>
            <template #footer
                ><ActionButton variant="secondary" :disabled="disabled" @click="open = false">{{
                    messages.t('common.cancel')
                }}</ActionButton></template
            >
        </component>
    </div>
</template>
