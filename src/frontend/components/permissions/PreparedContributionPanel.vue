<script setup lang="ts">
/**
 * Loads the approved contribution projection only while its prepared host is open. The shared
 * query owner fences results against the current Session, locale and selected target. Overview
 * owns its own search, type filter and page position. Organizer inspection stays on one row.
 */
import type {PreparedContributionPageDirection, PreparedContributionPanelProps, PreparedOwnContributionFilters} from '../../../types/browser/FrontendPermissionTypes';
import type {OverviewToolbarFilter, OverviewToolbarFilterKey, OverviewToolbarMatch} from '../../../types/browser/FrontendOverviewTypes';
import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {NormalizedPermissionOwnContributionPageContract, NormalizedPermissionOwnContributionQueryContract,
    NormalizedPermissionParticipantContributionsContract}
    from '../../../types/shared/ApiSchemas';
import {hashKey} from '@tanstack/vue-query';
import {computed, onBeforeUnmount, ref, useId, watch} from 'vue';
import {useActionState, useFrontend} from '../../app/context';
import {ApiFailure, ObsoleteRequestError} from '../../app/transport/errors';
import {useDebouncedValue} from '../../composables/presentation/debounced';
import {useEventSection} from '../../features/event/reading/useEventSection';
import OverviewToolbar from '../../features/overview/OverviewToolbar.vue';
import LoadingSkeleton from '../feedback/LoadingSkeleton.vue';
import StatusNotice from '../feedback/StatusNotice.vue';
import AppTabList from '../navigation/AppTabList.vue';
import CollectionPagination from '../navigation/CollectionPagination.vue';
import PermissionOwnContributions from './PermissionOwnContributions.vue';

const props = defineProps<PreparedContributionPanelProps>();
const context = useFrontend();
const {messages} = context;
const id = useId();
const results = ref<HTMLElement | null>(null);
const search = ref('');
const searchPending = ref(false);
const applied = ref<PreparedOwnContributionFilters>({q: '', includeArchived: false});
const view = ref('schedule');
const anchorDay = ref(context.browser ? localCalendarDay(new Date()) : undefined);
const scheduledFrom = computed(() => view.value === 'schedule' ? anchorDay.value : undefined);
const collectionTypes = ['activity', 'drivers', 'event', 'packing', 'finance'] as const;

/** Supply only choices meaningful for the selected view to the shared toolbar. */
const toolbarFilters = computed<OverviewToolbarFilter[]>(function contributionFilters() {
    const {t} = messages.value;

    // Type and personal placement are the same across views. Only Schedule applies wall-clock filtering.
    const type: OverviewToolbarFilter = {key: 'type', label: t('overview.filterType'), value: applied.value.type ?? 'all', defaultValue: 'all',
        options: [{value: 'all', label: t('overview.allTypes')}, ...collectionTypes.map(value => ({value, label: value === 'finance'
            ? t('permissions.ownContributions.finance') : t(`overview.types.${value}`)}))]};

    const archive: OverviewToolbarFilter = {key: 'archive', label: t('overview.filterArchive'),
        value: applied.value.includeArchived ? 'include' : 'exclude', defaultValue: 'exclude',
        options: [{value: 'exclude', label: t('permissions.ownContributions.hideArchived')},
            {value: 'include', label: t('permissions.ownContributions.showArchived')}]};
    if (view.value !== 'schedule') return [type, archive];
    return [type, {key: 'time', label: t('permissions.ownContributions.timeFilter'),
        value: applied.value.time ?? 'any', defaultValue: 'any', options: [{value: 'any', label: t('permissions.ownContributions.anyTime')},
            {value: 'timed', label: t('permissions.ownContributions.timed')}, {value: 'untimed', label: t('permissions.ownContributions.untimed')}]
    }, archive];
});
const tabs = computed(() => [
    {key: 'schedule', label: messages.value.t('permissions.ownContributions.schedule'), icon: 'bi-calendar3',
        id: id + '-schedule-tab', controls: id + '-schedule'},
    {key: 'all', label: messages.value.t('permissions.ownContributions.allSaved'), icon: 'bi-list-ul',
        id: id + '-all-tab', controls: id + '-all'},
    {key: 'event', label: messages.value.t('permissions.ownContributions.byEvent'), icon: 'bi-calendar-event',
        id: id + '-event-tab', controls: id + '-event'},
]);
const cursors = ref<(string | undefined)[]>([undefined]);
const pagingDirection = ref<PreparedContributionPageDirection>();
const presentedPage = ref(1);
const pagerOrigin = ref<HTMLElement>();
const openUrl = computed(() => props.own?.openUrl ?? props.participant?.operations.openUrl);
const queryFamily = ['permission-contributions', id] as const;
const ownFilters = computed<NormalizedPermissionOwnContributionQueryContract>(() => ({q: applied.value.q || undefined,
    type: applied.value.type, groupBy: view.value === 'schedule' ? undefined : view.value === 'event' ? 'event' : 'entity',
    scheduledFrom: scheduledFrom.value, archived: applied.value.includeArchived ? 'include' : 'exclude',
    time: view.value === 'schedule' ? applied.value.time : undefined}));
const cursor = computed(() => cursors.value.at(-1));
const key = computed(() => [...queryFamily, context.session.value?.context, context.epoch.value, context.locale.value,
    props.participant ? ['participant', props.participant.eventId, props.participant.registrationId]
        : ['own', ownFilters.value], cursor.value]);
const section = useEventSection<NormalizedPermissionOwnContributionPageContract | NormalizedPermissionParticipantContributionsContract>(
    key, read, computed(() => !!props.participant || !!context.session.value?.activeProfile), computed(() => false), retainOwnPage);
defineExpose({refreshAction: section.readAction, refresh});
const currentPage = computed(() => !!section.query.data.value && !section.query.isPlaceholderData.value && !section.query.error.value);
const next = computed(() => section.data.value?.scope === 'own-current-sources' ? section.data.value.nextCursor : null);
const filtered = computed(() => Boolean(applied.value.q || applied.value.type || applied.value.includeArchived
    || (view.value === 'schedule' && applied.value.time)));
const toolbarMatch = computed<OverviewToolbarMatch | undefined>(() => {
    const page = section.data.value;
    if (!filtered.value || searchPending.value && search.value.trim() !== applied.value.q || !currentPage.value
        || page?.scope !== 'own-current-sources') return;
    return {kind: cursors.value.length > 1 || page.nextCursor ? 'page' : 'commitment', count: page.records.length};
});
const searchAction = useActionState({eligible: () => !!props.own && context.mayRead()});
useDebouncedValue(search, 300, finishTypedSearch);
watch(searchAction.available, available => { if (available && searchPending.value) submitSearch(); });

// Keep the current page mounted during a same-scope read. The renderer owns the
// identity of each admitted card and its disclosures, while navigation owns this boundary.
const ownPageKey = computed(() => hashKey([context.epoch.value, context.locale.value, ownFilters.value, presentedPage.value]));
const emptyLabel = computed(() => {
    if (next.value || cursors.value.length > 1) return 'permissions.ownContributions.emptyPage';
    if (filtered.value) return 'overview.noMatches';
    return scheduledFrom.value ? 'permissions.ownContributions.noSchedule' : 'permissions.ownContributions.none';
});
watch(context.epoch, resetFilters, {flush: 'sync'});

// Locale replacement rereads the same cursor but belongs to neither pager button.
watch(context.locale, clearPager, {flush: 'sync'});
watch([key, section.query.isFetching], settlePager, {flush: 'post'});
onBeforeUnmount(retirePages);

/** Capture the browser's civil day without stepping into UTC before local midnight. */
function localCalendarDay(date: Date): string {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

/** Discard this opened panel's private pages so reopening requires one fresh source request. */
function retirePages(): void { context.queryClient.removeQueries({queryKey: queryFamily}); }

/** Read the selected source, recovering a stale By Event continuation only in its original visit. */
async function read(scope: FrontendRequestScope, signal: AbortSignal) {
    const target = props.participant;
    if (target) return target.operations.read(target.eventId, target.registrationId, scope, signal);
    const filter = {...ownFilters.value, cursor: cursor.value};
    const readKey = key.value;
    try {
        return await props.own!.read(filter, scope, signal);
    } catch (error) {
        if (filter.groupBy !== 'event' || !filter.cursor || !(error instanceof ApiFailure)
            || error.status !== 412 || error.problem?.code !== 'PRECONDITION_FAILED') throw error;
        if (signal.aborted || !context.isCurrent(scope, true) || hashKey(readKey) !== hashKey(key.value)) throw new ObsoleteRequestError();

        // The Event placement changed. Retire all cached pages for these exact
        // filters before the first-page key can mount, including a warm first page.
        const origin = pagerOrigin.value;
        context.queryClient.removeQueries({queryKey: readKey.slice(0, -1)});
        resetPage();
        pagerOrigin.value = origin;
        throw new ObsoleteRequestError();
    }
}

/** Retain only the preceding private page with identical view, filters, actor and locale. */
function retainOwnPage(previous: readonly unknown[], current: readonly unknown[]): boolean {
    return !!props.own && hashKey(previous.slice(0, -1)) === hashKey(current.slice(0, -1));
}

/** Refresh the admitted page through its existing query and feedback owner. */
async function refresh(): Promise<void> {
    if (!section.readAction.isAvailable()) return;
    if (scheduledFrom.value) {
        const today = localCalendarDay(new Date());
        if (today !== scheduledFrom.value) {
            anchorDay.value = today;
            resetPage();
            return;
        }
    }
    try { await section.refresh(); }
    catch { /* The same query presents its current failure and retry. */ }
}

/** Select the next collection view while retaining its shared type and placement filters. */
function selectView(selected: string): void {
    if (selected === view.value) return;
    if (selected === 'schedule') anchorDay.value = localCalendarDay(new Date());
    view.value = selected;
    resetPage();
}

/** Retire an opaque continuation when its filter or source order changes. */
function resetPage(): void {
    cursors.value = [undefined];
    presentedPage.value = 1;
    clearPager();
}

/** Forget pager ownership when its lane, filter, actor, or locale is replaced. */
function clearPager(): void {
    pagingDirection.value = undefined;
    pagerOrigin.value = undefined;
}

/** Retire the typed and applied filters together when Profile control changes. */
function resetFilters(): void {
    search.value = '';
    searchPending.value = false;
    applied.value = {q: '', includeArchived: false};
    resetPage();
}

/** Keep the text editable while an earlier bounded search is still arriving. */
function editSearch(event: Event): void {
    searchPending.value = true;
    search.value = (event.target as HTMLInputElement).value;
}

/** Apply the current text to the whole source collection, never to the currently rendered page. */
function submitSearch(): void { applyFilters(); }

/** Commit the current text and selected criteria before seeking a new page. */
function applyFilters(changes?: Partial<PreparedOwnContributionFilters>): void {
    if (!searchAction.isAvailable()) return;
    searchPending.value = false;
    const filters = {...applied.value, ...changes, q: search.value.trim()};
    if (hashKey([filters]) === hashKey([applied.value])) return;
    applied.value = filters;
    resetPage();
}

/** Adopt only the latest typed search after the shared Overview debounce. */
function finishTypedSearch(value: string): void {
    if (searchPending.value && value === search.value) submitSearch();
}

/** Apply one of the active view's actual choices through the common toolbar. */
function selectFilter(key: OverviewToolbarFilterKey, value: string): void {
    if (!toolbarFilters.value.some(filter => filter.key === key && filter.options.some(option => option.value === value))) return;
    if (key === 'type') applyFilters({type: collectionTypes.find(type => type === value)});
    if (key === 'time') applyFilters({time: value === 'timed' || value === 'untimed' ? value : undefined});
    if (key === 'archive') applyFilters({includeArchived: value === 'include'});
}

/** Move through this panel's opaque cursor history without interpreting or persisting its entries. */
function navigatePage(direction: PreparedContributionPageDirection, event: MouseEvent): void {
    const continuation = next.value;
    if (direction === 'next' ? !continuation || !currentPage.value : cursors.value.length <= 1) return;
    pagingDirection.value = direction;
    if (event.currentTarget instanceof HTMLElement && event.currentTarget === document.activeElement) pagerOrigin.value = event.currentTarget;
    cursors.value = direction === 'next' ? [...cursors.value, continuation!] : cursors.value.slice(0, -1);
}

/** Commit paging presentation only after delivery, keeping deliberate focus elsewhere. */
function settlePager(): void {
    if (section.query.isFetching.value) return;
    if (currentPage.value) {
        presentedPage.value = cursors.value.length;
        if (pagerOrigin.value && (document.activeElement === pagerOrigin.value || document.activeElement === document.body)) {
            results.value?.focus({preventScroll: true});
        }
    }
    clearPager();
}
</script>

<template>
    <div data-permission-contribution-panel>
        <template v-if="own">
            <AppTabList :model-value="view" :tabs="tabs" variant="tabs" class="mb-3"
                :aria-label="messages.t('permissions.ownContributions.views')" @update:model-value="selectView" />
            <OverviewToolbar class="mb-3" :title="messages.t('permissions.ownContributions.heading')" :search="search"
                :filters="toolbarFilters" :match="toolbarMatch" :state="searchAction"
                @edit="editSearch" @search="submitSearch" @filter="selectFilter" />
        </template>
        <template v-if="own">
            <div v-for="tab in tabs.filter(tab => tab.key !== view)" :id="tab.controls" :key="tab.key" hidden
                role="tabpanel" :aria-labelledby="tab.id" />
        </template>
        <div ref="results" :id="own ? id + '-' + view : undefined" :role="own ? 'tabpanel' : undefined" :tabindex="own ? 0 : undefined"
            :aria-labelledby="own ? id + '-' + view + '-tab' : undefined">
            <p v-if="participant">{{ messages.t('permissions.ownContributions.limited') }}</p>
            <StatusNotice v-if="section.query.error.value" kind="warning"
                :read-error="section.query.error.value" :retry-at="section.retryAt.value"
                :action="{state: section.readAction, label: messages.t('common.retry')}" @action="refresh">
                {{ section.failure.value }}
            </StatusNotice>
            <LoadingSkeleton v-else-if="section.loading.value" :variant="own ? 'cards' : 'lines'" :rows="own ? 4 : 3" />
            <template v-if="section.data.value && openUrl">
                <PermissionOwnContributions v-if="section.data.value.records.length"
                    :key="own ? ownPageKey : undefined"
                    :contributions="section.data.value" :open-url="openUrl" :proof-url="own?.proofUrl" :scheduled-from="scheduledFrom" />
                <StatusNotice v-else-if="own" kind="info" no-margin>{{
                    messages.t(emptyLabel)
                }}</StatusNotice>
            </template>
            <CollectionPagination v-if="own && (next || cursors.length > 1 || pagingDirection)"
                :label="messages.t('permissions.ownContributions.pageNavigation')"
                :summary="messages.t('permissions.ownContributions.page', {page: presentedPage})"
                :previous="{label: messages.t('overview.previous'),
                    pending: pagingDirection === 'previous' && section.query.isFetching.value,
                    disabled: (pagingDirection ? presentedPage : cursors.length) <= 1 || !section.readAction.isAvailable()}"
                :next="{label: messages.t('overview.next'),
                    pending: pagingDirection === 'next' && section.query.isFetching.value,
                    disabled: !next || !currentPage || !section.readAction.isAvailable()}"
                @navigate="navigatePage" />
        </div>
    </div>
</template>
