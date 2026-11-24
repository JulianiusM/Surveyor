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
import {computed, ref, useTemplateRef, watch} from 'vue';
import {useRoute} from 'vue-router';
import {useActionState, useFrontend} from '../../app/context';
import {belongsToQueryFamily, eventKeys, overviewKeys} from '../../app/queries/queryKeys';
import {evictQueryFamilies, refetchFreshQueries} from '../../app/queries/queryCache';
import {isReadDenial} from '../../app/transport/transport';
import {useListSettingsAdmission, useSettingsAccessRetirement} from '../../composables/entity/listDetail';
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
import type {EventPageRefreshMode} from '../../../types/browser/FrontendEventTypes';
import type {PreparedParticipantContributionOperations} from '../../../types/browser/FrontendPermissionTypes';
import type {EventViewContract} from '../../../types/shared/ApiSchemas';

const context = useFrontend();
const {messages} = context;
const api = useEventApi(context);
const route = useRoute();
const eventId = computed(() => uuidKey(String(route.params.eventId)));
const admin = computed(() => resourceRouteIntent(route) === 'admin');
const key = computed(() => eventKeys.detail(context.session.value?.context, eventId.value, admin.value));
const section = useEventSection(key, readEvent, computed(() => true));
const event = section.data;
const contributionInspection: PreparedParticipantContributionOperations = {
    read: api.participantContributions.bind(api),

    /** Open the separately admitted source at its existing document URL. */
    openUrl(resource) { return `/${resource.resourceType}/${encodeURIComponent(resource.resourceId)}`; },
};

// The page GET can finish before its selected subsection reads. Retain only
// this initiating presentation lifetime; each query keeps its own authority.
const refreshingPage = ref(false);
const pageReadAction = useActionState({eligible: () => section.readAction.isAvailable(),
    pending: () => refreshingPage.value || section.query.isFetching.value});
const mountedParticipantFinance = useMountedSource(() => eventId.value);
const participantFinance = useTemplateRef<InstanceType<typeof FinanceSection>>('participantFinance');
watch(participantFinance, mountedParticipantFinance.bind, {flush: 'sync'});
const mountedOrganizerFinance = useMountedSource(() => `${eventId.value}:${admin.value}`);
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

// Ordinary detail admits the current participant from its own registration and pool hint.
const participantFinanceEnabled = computed(() => !admin.value && !!event.value?.registration
    && (event.value.hasInvoicePools ?? mountedParticipantFinance.current()));

// Configure also admits the organizer panel on ordinary detail when Coordination does not admit the organizer route.
const organizerFinanceEnabled = computed(() => event.value?.participationActions
    ? event.value.information?.organizerFinance === true && (admin.value || !event.value.participationActions.organizer)
    : !!event.value && admin.value && (event.value.capabilities?.manageAssignments ?? mountedOrganizerFinance.current()));
const preparedActions = computed(() => event.value?.preparedSettings === true);
const preparedMetadata = computed(() => preparedActions.value && event.value?.preparedMetadata === true);
const settingsDetail = computed(() => {
    const detail = event.value;
    if (!detail) return null;
    return {id: detail.id, preparedAccess: detail.preparedAccess,
        capabilities: {manageSettings: preparedActions.value || detail.capabilities?.settings === true}};
});
const {open: editorOpen, available: settingsAvailable, access: preparedAccess} =
    useListSettingsAdmission({resourceId: eventId, detail: settingsDetail, keys: eventKeys});
const retireSettingsAccess = useSettingsAccessRetirement({active: () => section.readAction.isAvailable(), refresh: refreshPresentation});

// Event supplies its admitted image/query operation to the same displayed
// header as Packing. Dashboard headings deliberately retain their shape.
const readHeader = api.header.bind(api);
usePageTitle(pageTitle, true);
watch(section.denied, closeDeniedSettings);

// The public and organizer routes have separate detail lifetimes, even for the same Event.
watch([eventId, admin, context.epoch], () => { editorOpen.value = false; }, {flush: 'sync'});
watch(section.query.error, retireDeniedProjections, {flush: 'sync'});
watch(event, retireUnavailableFinance, {flush: 'sync'});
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
 * Release the private Finance audience whose admission the current Event explicitly withdraws.
 * Select the actual Finance keys, including lazy details, for this actor and Event. A missing hint
 * can preserve a mounted legacy section through a partial projection. A denied Event read retires
 * its affected projections through the separate Event denial handler.
 */
function retireUnavailableFinance(view: EventViewContract | null | undefined): void {
    if (!view) return;
    const actor = context.session.value?.context;

    // A route can admit both audiences. Each explicit withdrawal clears its own query family.
    const families: (readonly unknown[])[] = [];
    if (!view.registration || view.hasInvoicePools === false) families.push(eventKeys.finance(actor, view.id));
    if (view.information?.organizerFinance === false || (admin.value && view.capabilities?.manageAssignments === false)) {
        families.push(eventKeys.finance(actor, view.id, true));
    }
    if (families.length) void evictQueryFamilies(context.queryClient, families, 'all');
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
 * Ordinary callbacks include participants/Overview. An Access confirmation also refreshes related content,
 * which carries its own permission-dependent projection. Explicit page refresh includes links and role-scoped
 * Finance as well. Fresh-read admission prevents late completion
 * from dispatching for a replacement Event/intent; children keep their own data/drafts and
 * actual failures propagate to the calling command's saved/stale handling.
 */
async function refresh(mode: EventPageRefreshMode = 'dependencies'): Promise<void> {

    // Freeze the dependency scope before the parent GET can change current reactive route or admission data.
    const scope = context.capture();
    const resource = eventId.value;
    const intent = admin.value;
    const families: (readonly unknown[])[] = [eventKeys.participants(scope.context, resource), overviewKeys.all(scope.context)];
    if (mode !== 'dependencies') families.push(eventKeys.things(scope.context, resource, intent));
    if (mode === 'page') families.push(eventKeys.links(scope.context, resource));

    await section.refresh();

    // Choose Finance audiences after the fresh Event hints so a withdrawn section cannot receive a follow-up read.
    if (mode === 'page') {
        if (participantFinanceEnabled.value) families.push(eventKeys.finance(scope.context, resource));
        if (organizerFinanceEnabled.value) families.push(eventKeys.finance(scope.context, resource, true));
    }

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
            :settings-available="settingsAvailable"
            @settings="editorOpen = true"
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

                <FinanceSection v-if="participantFinanceEnabled" :key="`${event.id}:participant-finance:${context.epoch.value}`"
                    ref="participantFinance"
                    :event-id="event.id" :admin="false" :enabled="participantFinanceEnabled" />
                <EventParticipants
                    v-if="participantsEnabled"
                    :key="`${event.id}:${admin}:${context.epoch.value}:participants`"
                    :ref="mountedParticipants.bind"
                    :event-id="event.id"
                    :start-date="event.startDate"
                    :end-date="event.endDate"
                    :registration-management="admin ? event.participationActions : undefined"
                    :manage-registrations="admin && !!event.capabilities?.manageRegistrations"
                    :contribution-inspection="admin && event.participationActions?.organizer ? contributionInspection : undefined"
                />
                <EventThingsToDo
                    v-if="thingsEnabled"
                    :key="`${event.id}:${admin}:${context.epoch.value}:things`"
                    :ref="mountedThings.bind"
                    :event-id="event.id"
                    :admin="admin"
                />

                <FinanceSection v-if="organizerFinanceEnabled" :key="`${event.id}:organizer-finance:${context.epoch.value}`"
                    :ref="mountedOrganizerFinance.bind"
                    :event-id="event.id" :admin="true" :enabled="organizerFinanceEnabled" />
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
                    v-if="editorOpen && settingsAvailable"
                    :key="event.id"
                    :event-id="event.id"
                    :event-title="event.title"
                    :prepared-settings="preparedActions"
                    :prepared-access="preparedAccess"
                    :prepared-metadata="preparedMetadata"
                    :finance-review="participantFinanceEnabled ? participantFinance ?? undefined : undefined"
                    @close="editorOpen = false"
                    @saved="refreshPresentation($event)"
                    @access-lost="settingsAccessLost"
                />
            </template>
        </div>
    </section>
</template>
