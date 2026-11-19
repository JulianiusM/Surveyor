<script setup lang="ts">

/**
 * Composes Event detail and organizer page intents over one bounded admitted Event projection.
 * The route selects Event/intent identity; the Event section owner retains its query/read recovery.
 * Registration, participants, related content, Event-specific bypass links, Finance and settings remain
 * separate feature owners with independent grants and drafts. Explicit information/finance withdrawal
 * retires the corresponding private families, while omitted hints may preserve an already mounted
 * same-source child without admitting a new one. This page coordinates narrow command follow-ups
 * and deliberate whole-page refresh without turning delivery failure into business rejection.
 * Server owners retain authority, attendance, links, exports and persistence; child admission never
 * comes solely from a page heading, disclosure toggle or successful sibling read.
 */


import {uuidKey} from '../../../common/lib/uuid';
import {computed, ref, watch} from 'vue';
import {useRoute} from 'vue-router';
import {useActionState, useFrontend} from '../../app/context';
import {belongsToQueryFamily, eventKeys, overviewKeys} from '../../app/queries/queryKeys';
import {evictQueryFamilies, refetchFreshQueries} from '../../app/queries/queryCache';
import {isReadDenial} from '../../app/transport/transport';
import {useSettingsAccessRetirement} from '../../composables/entity/listDetail';
import {usePageTitle} from '../../composables/navigation/pageTitle';
import {useMountedSource} from '../../composables/commands/mountedSource';
import {resourceRouteIntent} from '../../composables/navigation/pageEntry';
import {useEventApi} from './api';
import {eventDeniedQueries, useEventSection} from './reading/useEventSection';
import EventSummary from './reading/EventSummary.vue';
import EventSettings from './settings/EventSettings.vue';
import EventRegistration from './registration/EventRegistration.vue';
import EventParticipants from './participants/EventParticipants.vue';
import EventBypassLinks from './registration/EventBypassLinks.vue';
import EventThingsToDo from './reading/EventThingsToDo.vue';
import FinanceSection from '../finance/FinanceSection.vue';
import LoadingSkeleton from '../../components/feedback/LoadingSkeleton.vue';
import StatusNotice from '../../components/feedback/StatusNotice.vue';
import EntityHeader from '../../components/entity/EntityHeader.vue';
import RefreshButton from '../../components/feedback/RefreshButton.vue';
import type {EventPageRefreshMode, EventSettingsOpening, PreparedEventContributionHost} from '../../../types/browser/FrontendEventTypes';

const context = useFrontend();
defineProps<PreparedEventContributionHost>();
const {messages} = context;
const api = useEventApi(context);
const route = useRoute();
const eventId = computed(() => uuidKey(String(route.params.eventId)));
const admin = computed(() => resourceRouteIntent(route) === 'admin');
const key = computed(() => eventKeys.detail(context.session.value?.context, eventId.value, admin.value));
const section = useEventSection(key, readEvent, computed(() => true));
const event = section.data;

// The page GET can finish before its selected subsection reads. Retain only
// this initiating presentation lifetime; each query keeps its own authority.
const refreshingPage = ref(false);
const pageReadAction = useActionState({eligible: () => section.readAction.isAvailable(),
    pending: () => refreshingPage.value || section.query.isFetching.value});
const mountedFinance = useMountedSource(() => `${eventId.value}:${admin.value}`);
const mountedParticipants = useMountedSource(() => `${eventId.value}:${admin.value}`);
const mountedThings = useMountedSource(() => `${eventId.value}:${admin.value}`);
const participantsEnabled = computed(() => event.value?.information?.participants
    ?? (event.value?.capabilities
        ? event.value.capabilities.participants && (admin.value || !!event.value.registration)
        : mountedParticipants.current()));
const thingsEnabled = computed(() => event.value?.information?.attachments
    ?? (event.value?.capabilities
        ? admin.value || !!event.value.registration && event.value.capabilities.items
        : mountedThings.current()));
const financeOrganizer = computed(() => admin.value || event.value?.information?.organizerFinance === true);
const financeEnabled = computed(() => {
    if (!event.value) return false;

    // Show the existing organizer panel on ordinary entry when Configure is allowed without organizer entry.
    if (event.value.participationActions) {
        return event.value.information?.organizerFinance === true && (admin.value || !event.value.participationActions.organizer);
    }

    // A missing parent hint preserves only an existing same-source child. Its
    // independent finance receipt still owns every read, action and local draft.
    if (admin.value) return event.value.capabilities?.manageAssignments ?? mountedFinance.current();
    if (!event.value.registration) return false;
    return event.value.hasInvoicePools ?? mountedFinance.current();
});
const editorOpen = ref<EventSettingsOpening>(false);
const preparedSettings = computed(() => editorOpen.value && editorOpen.value !== 'legacy' ? editorOpen.value : undefined);
const preparedAccess = computed(() => preparedSettings.value?.access === true && event.value?.preparedAccess === true);
const preparedMetadata = computed(() => preparedSettings.value?.metadata === true && event.value?.preparedMetadata === true);
const retireSettingsAccess = useSettingsAccessRetirement({active: () => section.readAction.isAvailable(), refresh: refreshPresentation});

// Event supplies its admitted image/query operation to the same displayed
// header as Packing. Dashboard headings deliberately retain their shape.
const readHeader = api.header.bind(api);
usePageTitle(pageTitle, true);
watch(section.denied, closeDeniedSettings);

// End a prepared visit if both independent panels lose admission or the owning route or actor changes.
watch(() => preparedAccess.value || preparedMetadata.value, available => {
    if (!available && preparedSettings.value) editorOpen.value = false;
}, {flush: 'sync'});
watch([eventId, admin, context.epoch], () => {
    if (preparedSettings.value) editorOpen.value = false;
}, {flush: 'sync'});
watch(section.query.error, retireDeniedProjections, {flush: 'sync'});
watch(financeEnabled, retireUnavailableFinance, {flush: 'sync'});
watch(() => event.value?.information, retireUnavailableInformation, {flush: 'sync'});

/**
 * Retire participant or related-content private query families only when the current Event explicitly withdraws them.
 * Build keys from this actor/Event/intent and use shared eviction; missing information
 * hints preserve existing owners rather than becoming denial. This callback changes no
 * saved attendance, attachment or grant and leaves unrelated independent sections intact.
 */
function retireUnavailableInformation(): void {
    const information = event.value?.information;
    const actor = context.session.value?.context;
    const families: (readonly unknown[])[] = [];
    if (information?.participants === false) families.push(eventKeys.participants(actor, eventId.value));
    if (information?.attachments === false) families.push(eventKeys.things(actor, eventId.value, admin.value));
    if (families.length) void evictQueryFamilies(context.queryClient, families, 'all');
}


/**
 * Release this actor/Event/intent's private Finance query family when its supplied enabled state becomes false.
 * True leaves admitted Finance data and its independent draft owners in place. Shared
 * eviction also retires descendants such as lazy details; this admission withdrawal does
 * not delete pools/invoices, alter payments or perform any financial recalculation.
 */
function retireUnavailableFinance(enabled: boolean): void {
    if (enabled) return;
    const actor = context.session.value?.context;
    void evictQueryFamilies(context.queryClient, [eventKeys.finance(actor, eventId.value, admin.value)], 'all');
}

/**
 * Handle a validated Event detail read denial using the shared Event-specific family selection.
 * Evict affected siblings and selected inactive discovery while retaining the producing
 * query/entry observer needed for visible explicit recovery. Ordinary transport failures
 * do not enter this path and no command is replayed or inferred rolled back.
 */
function retireDeniedProjections(failure: Error | null): void {
    if (!isReadDenial(failure)) return;
    const actor = context.session.value?.context;
    const resource = eventId.value;
    const intent = admin.value ? 'admin' : 'detail';
    const selection = eventDeniedQueries(actor, resource, intent, failure.status);

    // The read owner already cleared its producing query's private body. Removing
    // that observed Query would detach the visible explicit recovery control.
    void evictQueryFamilies(context.queryClient, selection.families, 'all', key.value);
    if (selection.inactiveFamilies?.length)
        void evictQueryFamilies(context.queryClient, selection.inactiveFamilies, 'inactive', eventKeys.entry(actor, resource, intent));
}

/**
 * Choose the document title from the current admitted Event and detail/organizer intent.
 * Use the existing creation-title fallback while no Event value is available; otherwise
 * localize the intent-specific title with saved Event title. The shared title owner tracks
 * locale/branding independently of visible dashboard heading and performs no admission read.
 */
function pageTitle(): string {

    // Document branding differs from the visible dashboard heading. Keep both
    // page intents explicit while the shared owner follows locale changes.
    if (!event.value) return messages.value.t('event.createDocumentTitle');
    return messages.value.t(admin.value ? 'event.adminDocumentTitle' : 'event.documentTitle', {title: event.value.title});
}

/**
 * Read the current route's Event projection for its detail/organizer intent with supplied section scope/signal.
 * Delegate to the same feature API so section/transport owners retain admission, cancellation
 * and validated delivery. This adapter creates no second saved projection, performs no
 * registration/management write and does not fetch child Finance/participant data itself.
 */
function readEvent(scope: Parameters<typeof api.event>[1], signal: AbortSignal) {
    return api.event(eventId.value, scope, signal, admin.value);
}

/** Capture which independently admitted Settings panels this visit may open without switching into legacy mode. */
function openSettings(): void {
    const access = event.value?.preparedAccess === true;
    const metadata = event.value?.preparedMetadata === true;
    editorOpen.value = access || metadata ? {access, metadata} : 'legacy';
}

/**
 * Close only the local settings dialog when the supplied Event section denial flag becomes true.
 * A false value leaves its existing open state unchanged. The section/query owners retain
 * actual data retirement and recovery; this presentation callback neither changes settings
 * authority nor treats an ordinary failed read as a saved command rejection.
 */
function closeDeniedSettings(denied: boolean): void {
    if (denied) editorOpen.value = false;
}

/**
 * Close Event settings and retire its private editor query family through the shared settings-access owner.
 * Provide current resource identity for safe following detail recovery. Independently granted
 * roster/related-content/Finance owners remain separate; this callback does not revoke their
 * grants, clear saved domain data or replay the settings command.
 */
function settingsAccessLost(): void {

    // Close this dialog immediately; its loss does not revoke roster/child grants.
    editorOpen.value = false;
    const actor = context.session.value?.context;
    void retireSettingsAccess({resourceId: eventId.value, currentResource: () => eventId.value,
        families: [eventKeys.editors(actor, eventId.value)]});
}

/**
 * Run the requested narrow or whole-page refresh for a deliberate UI event without rejecting an earlier saved command.
 * Page mode requires its shared read action and retains a whole-gesture pending marker.
 * Read failure remains with the affected query's recovery UI; finally releases only that
 * page marker. Causal command follow-ups use the separate rejecting refresh operation.
 */
async function refreshPresentation(mode: EventPageRefreshMode = 'dependencies'): Promise<void> {
    if (mode === 'page') {
        if (!pageReadAction.isAvailable()) return;
        refreshingPage.value = true;
    }
    try {
        await refresh(mode);
    } catch {

        // The affected query retains its durable failure and recovery action.
    } finally {

        // Ordinary command callbacks retain their narrow dependency read. Only
        // the explicit page gesture owns this whole-page pending/focus claim.
        if (mode === 'page') refreshingPage.value = false;
    }
}

/**
 * Refresh this Event first, then freshly refetch selected active dependency families under captured actor/Event/intent.
 * Ordinary callbacks include participants/Overview; explicit page mode additionally includes
 * links, related content and role-scoped Finance. Fresh-read admission prevents late completion
 * from dispatching for a replacement Event/intent; children keep their own data/drafts and
 * actual failures propagate to the calling command's saved/stale handling.
 */
async function refresh(mode: EventPageRefreshMode = 'dependencies'): Promise<void> {

    // Freeze the dependency scope before the parent GET can change current reactive route or admission data.
    const scope = context.capture();
    const resource = eventId.value;
    const intent = admin.value;
    const families: (readonly unknown[])[] = [eventKeys.participants(scope.context, resource), overviewKeys.all(scope.context)];
    if (mode === 'page') families.push(eventKeys.links(scope.context, resource), eventKeys.things(scope.context, resource, intent),
        eventKeys.finance(scope.context, resource, intent));

    await section.refresh();

    // Each subsection keeps its own read, admission and draft owner. Captured
    // keys cannot turn a late completion into reads for another Event or intent.
    await refetchFreshQueries(context.queryClient, {
        type: 'active',
        predicate: query => families.some(family => belongsToQueryFamily(query, family)),
    }, () => context.mayRead(scope) && resource === eventId.value && intent === admin.value, {allowEmpty: true});
}
</script>

<template>
    <section class="card bg-dark text-white mb-3">
        <EntityHeader
            :resource-id="eventId"
            :title="admin ? messages.t('event.dashboard', {title: event?.title ?? ''}) : event?.title ?? ''"
            :icon="admin ? 'bi-speedometer2' : 'bi-calendar2-event'"
            :image-version="event?.headerVersion"
            :image-query-key="key"
            :read-image="readHeader"
            :image-enabled="!admin && !!event && !section.denied.value"
            :settings-available="event?.preparedAccess === true || event?.preparedMetadata === true || !!event?.capabilities?.settings"
            @settings="openSettings"
        >
            <template #actions>
                <RefreshButton v-if="!section.denied.value" :state="pageReadAction" @refresh="refreshPresentation('page')" />
            </template>
        </EntityHeader>
        <div class="card-body">
            <StatusNotice
                v-if="section.query.error.value"
                kind="warning"
                :read-error="section.query.error.value"
                :retry-at="section.retryAt.value"
                :last-updated-at="event ? section.query.dataUpdatedAt.value : undefined"
                :action="{state: pageReadAction, label: messages.t('common.refresh')}"
                @action="refreshPresentation('page')"
            >
                {{ section.failure.value }}
            </StatusNotice>
            <LoadingSkeleton v-if="section.loading.value" v-bind="route.meta.loadingSkeleton" />

            <template v-if="event">

                <!-- One bounded projection drives both page intents. Registration,
                     roster, management and export remain independent capabilities. -->
                <StatusNotice v-if="event.archive.direct || event.archive.inherited" kind="info">
                    {{ messages.t('packing.archived') }}
                </StatusNotice>
                <EventSummary :event="event" :admin="admin" />

                <EventRegistration v-if="!admin" :event="event" :refresh="refresh" />
                <EventBypassLinks v-if="admin && (event.participationActions?.organizer ?? event.capabilities?.manageRegistrations)"
                    :event-id="event.id" :prepared="!!event.participationActions" />

                <!-- Participant Finance precedes the roster and related
                     content. Both page intents reuse its role-scoped owner. -->
                <FinanceSection v-if="!admin && financeEnabled" :key="`${event.id}:${financeOrganizer}:${context.epoch.value}`"
                    :ref="mountedFinance.bind"
                    :event-id="event.id" :admin="financeOrganizer" :enabled="financeEnabled" />
                <EventParticipants
                    v-if="participantsEnabled"
                    :key="`${event.id}:${admin}:${context.epoch.value}:participants`"
                    :ref="mountedParticipants.bind"
                    :event-id="event.id"
                    :start-date="event.startDate"
                    :end-date="event.endDate"
                    :registration-management="admin ? event.participationActions : undefined"
                    :manage-registrations="admin && !!event.capabilities?.manageRegistrations"
                    :contribution-inspection="admin ? contributionInspection : undefined"
                />
                <EventThingsToDo
                    v-if="thingsEnabled"
                    :key="`${event.id}:${admin}:${context.epoch.value}:things`"
                    :ref="mountedThings.bind"
                    :event-id="event.id"
                    :admin="admin"
                />

                <!-- Finance has its own role-scoped read. Participant submission
                     and saved accounting share presentation without broadening
                     this page's Event projection or organizer command authority. -->
                <FinanceSection v-if="admin && financeEnabled" :key="`${event.id}:${admin}:${context.epoch.value}`"
                    :ref="mountedFinance.bind"
                    :event-id="event.id" :admin="admin" :enabled="financeEnabled" />
                <template v-if="event.information?.exportParticipants ?? (admin && event.capabilities?.exportParticipants)">
                    <hr />
                    <h2 class="fs-3 mb-3">{{ messages.t('event.exports') }}</h2>
                    <a
                        class="btn btn-sm btn-outline-light"
                        :href="`/event/${event.id}/export/participants`"
                        target="_blank"
                        rel="noopener"
                    >
                        <i class="bi bi-printer me-1" aria-hidden="true"></i>{{ messages.t('event.participantsPdf') }}
                    </a>
                </template>

                <EventSettings
                    v-if="editorOpen && (preparedSettings ? preparedAccess || preparedMetadata : event.capabilities?.settings !== false)"
                    :key="event.id"
                    :event-id="event.id"
                    :event-title="event.title"
                    :prepared-settings="!!preparedSettings"
                    :prepared-access="preparedAccess"
                    :prepared-metadata="preparedMetadata"
                    @close="editorOpen = false"
                    @saved="refreshPresentation()"
                    @access-lost="settingsAccessLost"
                />
            </template>
        </div>
    </section>
</template>
