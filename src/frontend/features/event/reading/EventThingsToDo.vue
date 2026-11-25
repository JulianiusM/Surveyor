<script setup lang="ts">

/**
 * Owns Event's independently admitted related-content section for participant cards or organizer child groups.
 * Props supply Event/intent and active lifetime; useEventSection owns the actual related projection
 * and disclosure-aware reads. Local searches/type filters change display only. Shared EntityCard, lifecycle
 * and removal owners retain presentation, confirmation, sibling-draft consent and command recovery.
 * Captured parent/type/child identities select the existing generated archival, deletion and reviewed unlink adapters.
 * Packing/Activity/Drivers image operations remain feature-owned and no second roster or membership
 * discovery occurs here. Private personal visibility stays outside Event child cards; server owners
 * retain child eligibility, grants, archival automation, permanent deletion and actual persistence.
 */


import type {EventThingsToDoProps, EventThingsToDoDeletingChildTypeId, EventThingsToDoPendingMenuTypeId, EventThingsToDoUnlinkReview,
    FrontendEventCard as Card, FrontendEventChildType as ChildType} from '../../../../types/browser/FrontendEventTypes';
import type {PermissionConsequencePresentation} from '../../../../types/browser/FrontendPermissionTypes';
import type {FrontendEntityCardInteraction, FrontendRequestScope, FrontendAsyncOperation} from '../../../../types/browser/FrontendUiTypes';
import {computed, reactive, ref, shallowRef, useId, watch} from 'vue';
import {RouterLink} from 'vue-router';
import {useActionState, useFrontend} from '../../../app/context';
import {eventKeys} from '../../../app/queries/queryKeys';
import {useCommand} from '../../../composables/commands/command';
import {presentAction} from '../../../composables/entity/listActions';
import {useConfirmedNavigation} from '../../../composables/navigation/pageEntry';
import {useEventApi} from '../api';
import {useEventSection} from './useEventSection';
import {usePackingApi} from '../../packing/api';
import {useDriversApi} from '../../drivers/api';
import {useActivityApi} from '../../activity/api';
import {createEntityLifecycle, useEntityRemoval} from '../../../composables/entity/entityLifecycle';
import EntityCard from '../../../components/entity/EntityCard.vue';
import {usePreparedAccessApi} from '../../../components/entity/preparedAccessApi';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import AppNavigationDropdown from '../../../components/shell/AppNavigationDropdown.vue';
import CommandFeedback from '../../../components/feedback/CommandFeedback.vue';
import LoadingSkeleton from '../../../components/feedback/LoadingSkeleton.vue';
import StatusNotice from '../../../components/feedback/StatusNotice.vue';
import AppAccordionButton from '../../../components/navigation/AppAccordionButton.vue';
import PermissionAssociationReview from '../../../components/permissions/PermissionAssociationReview.vue';

const props = withDefaults(defineProps<EventThingsToDoProps>(), {active: true});
const context = useFrontend();
const {messages} = context;
const api = useEventApi(context);
const connections = usePreparedAccessApi(context);
const packingApi = usePackingApi(context);
const driversApi = useDriversApi(context);
const activityApi = useActivityApi(context);
const id = useId();
const expanded = ref(true);
const adminOpen = ref<ChildType | null>(null);
const key = computed(() => eventKeys.things(context.session.value?.context, props.eventId, !!props.admin));
const disclosed = computed(() => props.admin ? adminOpen.value !== null : expanded.value);
const section = useEventSection(key, readThings, computed(() => props.active !== false), disclosed);
const command = useCommand(section.refresh);
const destination = useConfirmedNavigation();
const removal = useEntityRemoval(command, destination);

// Show pending deletion on its initiating organizer row independently of lifecycle and Unlink controls.
const deletingChild = ref<EventThingsToDoDeletingChildTypeId | null>(null);

// Card menus dismiss after a gesture, while this same section command keeps
// running. This selection carries no draft, authority or copied pending state.
const pendingMenu = shallowRef<EventThingsToDoPendingMenuTypeId | null>(null);
const unlinkReview = shallowRef<EventThingsToDoUnlinkReview>();
const unlinkRemedies = ref<InstanceType<typeof PermissionAssociationReview> | null>(null);
const available = useActionState({eligible: mayUseThings,
    blocked: () => command.action.disabled.value || !!destination.target.value || !!unlinkRemedies.value?.busy});
const refreshAction = useActionState({eligible: () => section.readAction.isAvailable(),
    blocked: () => command.recoveryAction.disabled.value || !!destination.target.value,
    pending: () => section.query.isFetching.value || command.recovering.value});
const search = ref('');
const selectedType = ref('all');
const adminSearch = reactive({packing: '', activity: '', drivers: ''});
const groups = [
    {
        type: 'packing', title: 'event.organizer.packingLists', filter: 'event.organizer.filterPacking',
        create: 'event.organizer.createPacking', empty: 'event.organizer.noPacking',
        icon: 'bi-box-seam', itemIcon: 'bi-bag-check', createIcon: 'bi-plus-circle',
    },
    {
        type: 'activity', title: 'event.organizer.activityPlans', filter: 'event.organizer.filterActivity',
        create: 'event.organizer.createActivity', empty: 'event.organizer.noActivities',
        icon: 'bi-calendar', itemIcon: 'bi-calendar-check', createIcon: 'bi-calendar-plus',
    },
    {
        type: 'drivers', title: 'event.organizer.driversLists', filter: 'event.organizer.filterDrivers',
        create: 'event.organizer.createDrivers', empty: 'event.organizer.noDrivers',
        icon: 'bi-car-front', itemIcon: 'bi-car-front', createIcon: 'bi-plus-circle',
    },
] as const;
const items = computed(() => section.data.value?.items ?? []);
const mayUnlink = computed(() => section.data.value?.mayUnlink === true && !section.denied.value);

const currentUnlink = computed(() => {
    const requested = unlinkReview.value;

    // Retire a review when its actor, Event, visible child, or current Event capability has changed.
    return requested && mayUnlink.value && props.eventId === requested.target.eventId && context.isCurrent(requested.scope, true)
        && items.value.some(card => card.type === requested.target.resourceType && card.id === requested.target.resourceId) ? requested : undefined;
});
const unlinkPresentation: PermissionConsequencePresentation = {
    openUrl: target => `/${target.resourceType}/${encodeURIComponent(target.resourceId)}`,
};
const unlinkEffective = computed(() => ({allow: messages.value.t('permissions.changeReview.allowed'),
    unavailable: messages.value.t('permissions.changeReview.unavailable')}));
const unlinkResponsibilities = computed(() => ({use: messages.value.t('permissions.changeReview.use'),
    share: messages.value.t('permissions.changeReview.share'), appoint: messages.value.t('permissions.changeReview.appoint'),
    pass: messages.value.t('permissions.changeReview.pass')}));
const types = computed(() => [...new Set(items.value.map(card => card.type))]);
const filtered = computed(() => items.value.filter(card => matches(card, search.value)
    && (selectedType.value === 'all' || card.type === selectedType.value)));
watch([() => props.eventId, context.epoch, () => context.session.value?.context], retireLocalState);

/**
 * Read this Event's related projection for current participant/organizer intent using supplied scope/signal.
 * Delegate admission/cancellation/validated delivery to the section and feature API owners.
 * This adapter creates no child, discovers no additional membership and retains no
 * parallel saved card collection outside Query's admitted projection.
 */
function readThings(scope: Parameters<typeof api.thingsToDo>[1], signal: AbortSignal) {
    return api.thingsToDo(props.eventId, scope, signal, !!props.admin);
}

/**
 * Report local section action eligibility from active state, delivered related data and absence of read denial.
 * The action owner also checks the shared command and confirmed destination. The server qualifies each
 * archival, organizer deletion and Event-side unlink independently of disclosure or retained card data.
 */
function mayUseThings(): boolean { return props.active !== false && !!section.data.value && !section.denied.value; }

/**
 * Compare the supplied admitted card's title/description with normalized local participant search text.
 * Empty search includes the card; matching changes only display, without modifying card
 * values, membership or authority. Organizer groups retain their separate title-only
 * filters and no extra private data is fetched by this pure predicate.
 */
function matches(card: Card, value: string): boolean {
    const needle = value.trim().toLowerCase();
    return !needle || `${card.title} ${card.description ?? ''}`.toLowerCase().includes(needle);
}

/**
 * Select every admitted card of the supplied supported child family for organizer grouping.
 * Return references to current section data before local title search, so group badges
 * retain complete admitted counts. This filter discovers no hidden child or participant
 * and performs no parent/child persistence operation.
 */
function groupItems(type: ChildType): Card[] {

    // Counts include every admitted item of this child family before local search.
    return items.value.filter(card => card.type === type);
}

/**
 * Apply the supplied organizer child family's independent title search to its admitted group.
 * Normalize only the local query/title for display matching; retain the complete group's
 * membership/count source separately. Participant title/description search is independent
 * and this method changes no saved card or available command.
 */
function groupRows(type: ChildType): Card[] {

    // Keep a group's query separate from participant-card title/description search.
    return groupItems(type).filter(card => card.title.toLowerCase().includes(adminSearch[type].trim().toLowerCase()));
}

/**
 * Build the supplied supported child family's canonical create route with this Event as encoded navigation context.
 * Return a normal frontend destination rather than creating a child or granting attachment.
 * The destination's create-context and backend operation still validate current actor/
 * parent authority, and no source card or existing child identity is copied here.
 */
function createHref(type: ChildType): string {
    return `/${type}/create?eventId=${encodeURIComponent(props.eventId)}`;
}

/**
 * Toggle the supplied organizer child group as the section's single open disclosure.
 * Opening another group replaces only local accordion selection; searches and saved
 * projection remain intact. Disclosure influences recurring read lifetime but never
 * creates command authority, changes membership or performs a child write.
 */
function toggleGroup(type: ChildType): void {
    adminOpen.value = adminOpen.value === type ? null : type;
}

/**
 * Provide the supplied card's supported SPA/image/lifecycle presentation bindings and exact menu pending marker.
 * Drivers/Activity/Packing use their own image API; unsupported card types receive no
 * invented image operation or client route. Shared card presentation retains binary/read
 * lifetime and capabilities, while this adapter copies no saved header or command state.
 */
function interaction(card: Card): FrontendEntityCardInteraction {
    const menuPending = command.pending.value && pendingMenu.value?.type === card.type && pendingMenu.value.id === card.id;
    if (card.type === 'drivers') return {clientNavigation: true, lifecycle: true, menuPending, readHeader: driversApi.header.bind(driversApi)};
    if (card.type === 'activity') return {clientNavigation: true, lifecycle: true, menuPending, readHeader: activityApi.header.bind(activityApi)};
    return {clientNavigation: card.type === 'packing', lifecycle: true, menuPending,
        ...(card.type === 'packing' ? {readHeader: packingApi.header.bind(packingApi)} : {})};
}

/** Present only the archival controls supported by Event Things to do, even when a retained card supplies other actions. */
function lifecycleCard(card: Card): Card {
    if (!card.capabilities) return card;
    const {archive, restore} = card.capabilities;
    return {...card, capabilities: {archive, restore, duplicate: false, remove: false}};
}

/**
 * Release actor/Event-local menu selection and participant/organizer filter inputs on context replacement.
 * Reset search/type/group queries without changing saved cards or acknowledging command
 * outcomes. Query/section retirement remains independently owned and clearing these
 * inputs never grants the replacement actor access to old related content.
 */
function retireLocalState(): void {
    pendingMenu.value = null;
    unlinkReview.value = undefined;
    search.value = '';
    selectedType.value = 'all';
    Object.assign(adminSearch, {packing: '', activity: '', drivers: ''});
}

/**
 * Narrow the supplied card to the existing Packing/Activity/Drivers Event child adapter families.
 * Return null for other resource types instead of inventing a child endpoint or inheritance
 * rule. This deliberate finite adapter selection does not redefine the shared application
 * resource vocabulary or grant a method on the selected child.
 */
function childType(card: Card): ChildType | null {
    return card.type === 'packing' || card.type === 'activity' || card.type === 'drivers' ? card.type : null;
}

/** Review unlinking this already visible card using only the Event side's current connection authority. */
async function reviewUnlink(card: Card): Promise<void> {
    const resourceType = childType(card);
    if (!resourceType || !available.isAvailable() || !mayUnlink.value) return;
    const target = {eventId: props.eventId, resourceType, resourceId: card.id};
    const result = await command.run(async scope => {
        const baseline = await connections.eventUnlink(target, scope);
        if (!baseline.editToken) throw new Error('Missing Event unlink comparison');
        const report = await connections.reviewEventUnlink(target, baseline.editToken, scope);
        return {target, editToken: baseline.editToken, report, scope};
    }, false, false);
    if (result && target.eventId === props.eventId && context.isCurrent(result.scope, true)) unlinkReview.value = result;
}

/** Refresh only the previously reviewed, still visible unlink after a separate remedy settles. */
async function refreshUnlinkReview(): Promise<void> {
    const reviewed = currentUnlink.value;
    if (!reviewed) return;
    const card = items.value.find(item => item.type === reviewed.target.resourceType && item.id === reviewed.target.resourceId);
    if (card) await reviewUnlink(card);
}

/** Complete the exact reviewed unlink once. Refresh the same section after confirmation. */
async function confirmUnlink(): Promise<void> {
    const result = currentUnlink.value;
    if (!result || !available.isAvailable()) return;
    unlinkReview.value = undefined;
    const {reviewToken, prospectiveGroupIds} = result.report;
    await command.run(scope => connections.saveEventUnlink(result.target, result.editToken, {reviewToken, prospectiveGroupIds}, scope));
}

/**
 * Request the supplied card's admitted archive/restore action through its shared child lifecycle owner.
 * Require current section/action capability, capture the supported binding and preserve
 * inherited/automatic schedule warning context. Shared archival remains distinct from
 * personal placement and permanent deletion; server checks and persistence stay authoritative.
 */
async function archive(card: Card, restore: boolean): Promise<void> {
    if (!available.isAvailable() || !card.capabilities?.[restore ? 'restore' : 'archive']) return;
    const lifecycle = createChildLifecycle(card);
    if (!lifecycle) return;

    // The shared owner selects the scheduled-restore warning from the
    // current admitted projection; this host keeps only child/API ownership.
    await presentMenuCommand(card, () => lifecycle.archive(card.id, restore, card.inheritedArchived, undefined, !!card.automation));
}

/**
 * Request the supplied card's pause/resume action only with current local admission and projected schedule management.
 * Reuse the captured supported child lifecycle binding and shared elapsed-date warning
 * for resumption. The server validates actual schedule eligibility; this handler neither
 * infers archival dates nor calculates or persists another schedule model.
 */
async function automate(card: Card, paused: boolean): Promise<void> {
    if (!available.isAvailable() || !card.automation?.canManage) return;
    const lifecycle = createChildLifecycle(card);
    if (!lifecycle) return;

    // The server rechecks schedule eligibility; presentation never infers dates.
    await presentMenuCommand(card, () => lifecycle.automate(card.id, paused));
}

/**
 * Keep the supplied child's menu trigger selected through the provided asynchronous lifecycle action.
 * Delegate marker lifetime/finally cleanup to the existing shared presentAction owner.
 * The operation retains command admission/confirmation/refresh/outcome; this wrapper
 * stores no draft, grant or copied pending receipt and retries nothing.
 */
async function presentMenuCommand(card: Card, operation: FrontendAsyncOperation): Promise<void> {
    await presentAction(pendingMenu, {type: card.type, id: card.id}, operation);
}

/**
 * Bind the supplied supported card to captured parent Event, page intent and generated child lifecycle operations.
 * Return the existing stateless confirmation/lifecycle owner with this section command
 * and messages. A refreshed card cannot retarget that captured binding; unsupported
 * types return no owner, and this construction itself sends no request.
 */
function createChildLifecycle(card: Card) {
    const type = childType(card);
    if (!type) return;

    // Capture the parent and page intent before the command can await admission.
    // Only the generated feature adapter constructs endpoints or request bodies.
    const eventId = props.eventId;
    const admin = !!props.admin;
    return createEntityLifecycle({archive: changeChildArchive, automate: changeChildAutomation}, command, messages);

    /**
     * Dispatch archive/restore for the supplied child ID through the enclosing captured Event/type/intent binding.
     * Use shared command scope and return the actual generated API outcome without choosing
     * a later reactive parent or rebuilding request semantics. This closure supplies no
     * independent authority, confirmation or retry policy.
     */
    function changeChildArchive(childId: string, restore: boolean, scope: FrontendRequestScope) {
        return api.archiveChild(eventId, type!, childId, restore, scope, admin);
    }

    /**
     * Dispatch pause/resume for the supplied child ID under the enclosing captured Event/type/page intent.
     * Forward shared command scope and the requested schedule flag through the existing
     * generated adapter. Server eligibility and shared lifecycle confirmation remain outside
     * this closure, which creates no timer, saved schedule or automatic replay.
     */
    function changeChildAutomation(childId: string, pauseSchedule: boolean, scope: FrontendRequestScope) {
        return api.automateChild(eventId, type!, childId, pauseSchedule, scope, admin);
    }
}

/**
 * Request permanent removal of the selected organizer child through current section action admission.
 * Capture the Event and child before the shared removal owner handles sibling-draft consent,
 * confirmation, pending presentation, and recovery of the confirmed navigation.
 */
async function deleteChild(card: Card): Promise<void> {
    if (!props.admin || !card.capabilities?.remove || !available.isAvailable()) return;
    const type = childType(card);
    if (!type) return;
    const eventId = props.eventId;
    const childId = card.id;
    const success = type === 'packing' ? 'packing.deleted'
        : type === 'activity' ? 'event.organizer.activityDeleted' : 'event.organizer.driversDeleted';

    // Keep the initiating control selected while the existing removal owner settles the command.
    deletingChild.value = {type, id: childId};
    try {
        await removal.remove({operation: removeChild, confirmation: 'event.organizer.deleteChildConfirm', success});
    } finally { deletingChild.value = null; }

    /** Dispatch the captured organizer delete; the server rechecks the exact Event relation and child ownership. */
    function removeChild(scope: FrontendRequestScope) {
        return api.deleteChild(eventId, type!, childId, scope);
    }
}

/**
 * Deliberately reconcile this section's saved related projection when its shared refresh action is available.
 * Use the existing section refresh through command recovery, retaining query failure
 * presentation, uncertainty semantics and the current local filters without replaying writes.
 */
async function refresh(): Promise<void> {
    if (!refreshAction.isAvailable()) return;
    await command.reconcileSafely(section.refresh);
}
</script>

<template>

    <!-- The same admitted related projection has participant cards or
         organizer list groups. Local filtering never changes membership/authority. -->
    <section data-entity-section>
        <div>
            <CommandFeedback :feedback="command.feedback" :part="command.uncertain.value ? 'error' : 'all'" />
            <CommandFeedback
                :feedback="command.feedback"
                part="uncertain"
                :action="{state: refreshAction, label: messages.t('common.refresh')}"
                @action="refresh"
            />
        </div>
        <LoadingSkeleton v-if="section.loading.value" :variant="admin ? 'roster' : 'cards'" :rows="4" />
        <StatusNotice
            v-if="section.query.error.value"
            :read-error="section.query.error.value"
            kind="warning"
            :action="{state: refreshAction, label: messages.t('common.retry')}"
            :retry-at="section.retryAt.value"
            @action="refresh"
        >
            {{ section.failure.value ?? messages.t('state.stale') }}
        </StatusNotice>
        <PermissionAssociationReview v-if="currentUnlink || unlinkRemedies?.busy" ref="unlinkRemedies" :report="currentUnlink?.report"
            :presentation="unlinkPresentation" :effective-labels="unlinkEffective" :responsibility-labels="unlinkResponsibilities"
            :blocked="available.disabled.value" :refresh="refreshUnlinkReview">
            <ActionButton :disabled="available.disabled.value" @click="confirmUnlink">{{ messages.t('event.organizer.unlinkChild') }}</ActionButton>
            <ActionButton :disabled="available.disabled.value" @click="unlinkReview = undefined">{{ messages.t('common.cancel') }}</ActionButton>
        </PermissionAssociationReview>

        <template v-if="section.data.value">

            <!-- Organizer groups retain their own filters and qualified child actions, including the reviewed Event-side Unlink. -->
            <div v-if="admin" class="row">
                <div class="accordion accordion-dark">
                    <div v-for="group in groups" :key="group.type" class="accordion-item dashboard-accordion-item">
                        <h2 class="accordion-header">
                            <AppAccordionButton
                                class="dashboard-accordion-button"
                                :expanded="adminOpen === group.type"
                                :controls="`${id}-${group.type}`"
                                @click="toggleGroup(group.type)"
                            >
                                <i class="bi me-2" :class="group.icon" aria-hidden="true"></i>{{ messages.t(group.title) }}<span class="badge bg-secondary ms-2">{{ groupItems(group.type).length }}</span>
                            </AppAccordionButton>
                        </h2>
                        <div
                            v-show="adminOpen === group.type"
                            :id="`${id}-${group.type}`"
                            class="accordion-collapse dashboard-accordion-body"
                        >
                            <div class="accordion-body">
                                <div class="dashboard-toolbar">
                                    <div class="dashboard-filter input-group input-group-sm">
                                        <span class="input-group-text"><i class="bi bi-search" aria-hidden="true"></i></span>
                                        <input
                                            v-model="adminSearch[group.type]"
                                            class="form-control"
                                            type="search"
                                            :placeholder="messages.t(group.filter)"
                                            :aria-label="messages.t(group.filter)"
                                            :disabled="available.disabled.value"
                                        />
                                        <component
                                            :is="RouterLink"
                                            class="btn btn-primary"
                                            :to="createHref(group.type)"
                                            :href="createHref(group.type)"
                                        >
                                            <i class="bi me-1" :class="group.createIcon" aria-hidden="true"></i>{{ messages.t(group.create) }}
                                        </component>
                                    </div>
                                    <div class="dashboard-count small">
                                        <i class="bi bi-list-ul" aria-hidden="true"></i><span>{{ groupRows(group.type).length }}</span>
                                    </div>
                                </div>

                                <div v-if="groupItems(group.type).length" class="list-group dashboard-list">
                                    <div
                                        v-for="card in groupRows(group.type)"
                                        :key="card.id"
                                        class="list-group-item list-group-item-action frontend-action-row justify-content-between"
                                    >
                                        <component
                                            :is="RouterLink"
                                            class="text-decoration-none flex-grow-1"
                                            :to="card.url"
                                            :href="card.url"
                                        >
                                            <i class="bi me-2" :class="group.itemIcon" aria-hidden="true"></i>{{ card.title }}
                                        </component>
                                        <div
                                            v-if="card.capabilities?.duplicate || card.capabilities?.remove || mayUnlink"
                                            class="d-inline btn-group ms-2"
                                        >
                                            <ActionButton v-if="mayUnlink" class="btn-sm" :state="available" @click="reviewUnlink(card)">
                                                {{ messages.t('event.organizer.unlinkChild') }}
                                            </ActionButton>
                                            <component
                                                :is="RouterLink"
                                                v-if="card.capabilities?.duplicate"
                                                class="btn btn-sm btn-outline-info"
                                                :to="card.url + '/duplicate'"
                                                :href="card.url + '/duplicate'"
                                            >
                                                <i class="bi bi-files me-1" aria-hidden="true"></i>{{ messages.t('common.duplicate') }}
                                            </component>
                                            <ActionButton
                                                v-if="card.capabilities?.remove"
                                                type="button"
                                                class="btn-sm"
                                                variant="outline-danger"
                                                :state="available"
                                                :pending="command.pending.value && deletingChild?.type === card.type && deletingChild.id === card.id"
                                                :disabled="available.disabled.value || removal.action.disabled.value"
                                                @click="deleteChild(card)"
                                            >
                                                <i class="bi bi-trash me-1" aria-hidden="true"></i>{{ messages.t('overview.delete') }}
                                            </ActionButton>
                                        </div>
                                    </div>
                                </div>

                                <!-- The shared spacing input preserves empty-card spacing. -->
                                <StatusNotice v-else kind="info" no-margin>{{ messages.t(group.empty) }}</StatusNotice>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Participant cards share Overview presentation without personal
                 visibility. Search/type selection remain local presentation state. -->
            <div v-else class="accordion accordion-dark">
                <div class="accordion-item entity-overview overflow-visible">
                    <h2 class="accordion-header">
                        <AppAccordionButton
                            :expanded="expanded"
                            :controls="`${id}-things`"
                            @click="expanded = !expanded"
                        >
                            <i class="bi bi-clipboard-check me-2" aria-hidden="true"></i>{{ messages.t('event.organizer.thingsToDo') }}<span class="badge bg-secondary ms-2">{{ items.length }}</span>
                        </AppAccordionButton>
                    </h2>
                    <div v-show="expanded" :id="`${id}-things`" class="accordion-collapse">
                        <div class="accordion-body">
                            <div v-if="items.length" class="d-flex flex-wrap gap-2 mb-3 align-items-center">
                                <div class="input-group input-group-sm" style="max-width: 320px">
                                    <span class="input-group-text"><i class="bi bi-search" aria-hidden="true"></i></span>
                                    <input
                                        v-model="search"
                                        class="form-control"
                                        type="search"
                                        :placeholder="messages.t('event.organizer.searchThings')"
                                        :aria-label="messages.t('event.organizer.searchThings')"
                                        :disabled="available.disabled.value"
                                    />
                                </div>
                                <AppNavigationDropdown
                                    :navigation="false"
                                    :label="messages.t('overview.filter')"
                                    trigger-class="btn btn-outline-secondary btn-sm dropdown-toggle"
                                >
                                    <button
                                        class="dropdown-item"
                                        type="button"
                                        :aria-pressed="selectedType === 'all'"
                                        :disabled="available.disabled.value"
                                        @click="selectedType = 'all'"
                                    >
                                        {{ messages.t('overview.allTypes') }}
                                    </button>
                                    <hr class="dropdown-divider" />
                                    <button
                                        v-for="type in types"
                                        :key="type"
                                        class="dropdown-item"
                                        type="button"
                                        :aria-pressed="selectedType === type"
                                        :disabled="available.disabled.value"
                                        @click="selectedType = type"
                                    >
                                        {{ messages.t(`overview.types.${type}`) }}
                                    </button>
                                </AppNavigationDropdown>
                                <span class="small text-body-secondary" aria-live="polite">
                                    {{ messages.t('event.organizer.shown', {count: filtered.length}) }}
                                </span>
                            </div>

                            <div v-if="items.length" class="row row-cols-1 row-cols-sm-2 row-cols-md-3 row-cols-lg-4 g-4">
                                <div v-for="card in filtered" :key="card.type + ':' + card.id" class="col">
                                    <EntityCard
                                        :card="lifecycleCard(card)"
                                        :interaction="interaction(card)"
                                        :personal-visibility="false"
                                        :disabled="available.disabled.value"
                                        :active="active && expanded"
                                        :read-revision="section.query.dataUpdatedAt.value"
                                        @archive="archive(card, $event)"
                                        @automate="automate(card, $event)"
                                    />
                                    <ActionButton v-if="mayUnlink" class="mt-2" :state="available" @click="reviewUnlink(card)">
                                        {{ messages.t('event.organizer.unlinkChild') }}
                                    </ActionButton>
                                </div>
                            </div>
                            <StatusNotice v-if="items.length && !filtered.length" kind="info" no-margin class="mt-3">
                                {{ messages.t('overview.noMatches') }}
                            </StatusNotice>
                            <StatusNotice v-if="!items.length" kind="info" no-margin>
                                {{ messages.t('event.organizer.nothingToDo') }}
                            </StatusNotice>
                        </div>
                    </div>
                </div>
            </div>
        </template>
    </section>
</template>
