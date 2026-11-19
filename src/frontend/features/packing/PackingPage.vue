<script setup lang="ts">

/**
 * Owns the mounted Packing list, its personal browser Packed checklist and feature adapters for shared list commands.
 * Shared detail/command owners retain saved rows, read recovery, departure protection and uncertain
 * HTTP outcomes; this page keeps lexical Quick Add fields, settings selection and initiating controls.
 * Inline edits submit one reviewed sparse field, while Everyone restores the saved switch until an
 * admitted read confirms change. Packed preferences are independent of server assignments: established
 * list/item storage keys intentionally span Profiles, but failed-write fallback belongs only to the
 * current mounted actor/list and offers explicit local recovery. Shared capacity/assignee/reorder
 * controls retain their existing presentation; server owners retain grants, persistence, assignment
 * limits and deletion. Refresh never replays failed browser preference writes or HTTP commands.
 */


import {uuidKey} from '../../../common/lib/uuid';
import {listCapacityState} from '../../../common/lib/listCapacity';
import {actorPrerequisiteLabel} from '../../../common/localization/permissionLabels';
import type {PackingPageFreshItemTitle, PackingApiItem as Item, FrontendListPendingControl, FrontendListQuickAddValues, PackingInlineField, PackingPackedKeySnapshot} from '../../../types/browser/FrontendListTypes';
import type {EntitySettingsOpening} from '../../../types/browser/FrontendEntityTypes';
import {computed, onBeforeUnmount, onMounted, onUpdated, reactive, ref, shallowRef, watch} from 'vue';
import {useRoute} from 'vue-router';
import {usePackingApi} from './api';
import {useFrontend} from '../../app/context';
import {evictQueryFamilies, retireQueryFamily} from '../../app/queries/queryCache';
import {overviewKeys, packingKeys} from '../../app/queries/queryKeys';
import {usePageTitle} from '../../composables/navigation/pageTitle';
import {capturePackedKeys, readPacked, writePacked} from './packed';
import {listProblemKey, useListCommands, useListDetail} from '../../composables/entity/listDetail';
import {useListReorder} from '../../composables/entity/listReorder';
import {useListActions} from '../../composables/entity/listActions';
import {usePendingFocus} from '../../composables/presentation/pendingFocus';
import ActionButton from '../../components/feedback/ActionButton.vue';
import InlineCell from '../../components/forms/InlineCell.vue';
import StatusNotice from '../../components/feedback/StatusNotice.vue';
import CommandFeedback from '../../components/feedback/CommandFeedback.vue';
import EntityDetailReadState from '../../components/entity/EntityDetailReadState.vue';
import PackingSettings from './PackingSettings.vue';
import EntityHeader from '../../components/entity/EntityHeader.vue';
import EntityDescription from '../../components/entity/EntityDescription.vue';
import EntityAssignees from '../../components/entity/EntityAssignees.vue';
import EntityAssignmentActions from '../../components/entity/EntityAssignmentActions.vue';
import EntityQuickAdd from '../../components/entity/EntityQuickAdd.vue';
import EntityListCounters from '../../components/entity/EntityListCounters.vue';
import RefreshButton from '../../components/feedback/RefreshButton.vue';
import FormField from '../../components/forms/FormField.vue';

const route = useRoute();
const context = useFrontend();

// Personal failure fallback still belongs to this mounted actor, even though its
// successfully persisted keys deliberately remain independent of profile.
const packedScope = context.capture();
const api = usePackingApi(context);
const {messages} = context;
const listId = computed(() => uuidKey(String(route.params.listId)));
const key = computed(() => packingKeys.detail(context.session.value?.context, listId.value));
const editorOpen = ref<EntitySettingsOpening>(false);
const packed = ref<Record<string, boolean>>({});

// Inventory historical UUID aliases once per admitted scope, independently of item reads and order.
let packedKeySnapshot: PackingPackedKeySnapshot | undefined;

// Values stay in the existing personal checklist. This set records only which
// explicit changes could not be persisted; it is not another copy of those values.
const pendingPackedWrites = reactive(new Set<string>());
const packedReadFailed = ref(false);
const packedStorageUnavailable = computed(() => packedReadFailed.value || pendingPackedWrites.size > 0);
const editing = ref(0);
const freshItem = reactive<FrontendListQuickAddValues & PackingPageFreshItemTitle>({title: '', description: '', maxAssignees: 1});

// Presentation identity only: request authority and completion remain with the
// shared command. A disabled sibling must never claim this initiator's focus.
const pendingControl = ref<FrontendListPendingControl | null>(null);

// The raw Everyone switch retains its exact row markup. Capture only the actual
// initiating node; no row value or command result is mirrored here.
const requiredControl = shallowRef<HTMLInputElement | null>(null);
const quickAddDirty = computed(
    () => !!freshItem.title || !!freshItem.description || freshItem.maxAssignees !== 1,
);

// Packing and Drivers share request lifetime and recovery. Personal packed state
// and the feature's denied-query policy remain owned by this mounted page.
const {list, data, denied, refresh: refreshCurrentList, isActive} = useListDetail({
    resourceId: listId, queryKey: key,
    resourceFamily: () => packingKeys.resource(context.session.value?.context, listId.value),
    read: api.packing.bind(api), denied: revokeAccess,
});

// Shared detail retirement closes admission first; Packing separately releases
// its temporary browser-preference fallback without introducing another lifetime.
onBeforeUnmount(resetPacked);

// Another tab can add a historical alias after this scope's first inventory. Retire only the
// inventory on its browser event; the next normal read or deliberate edit captures one fresh extent.
onMounted(() => { if (context.browser) window.addEventListener('storage', packedStorageChanged); });
onBeforeUnmount(() => { if (context.browser) window.removeEventListener('storage', packedStorageChanged); });

/**
 * Invalidate captured alias names after an external Packed change or storage clear.
 * This event changes no preference and retries no failed write; current mounted fallback stays owned
 * by the page until its ordinary reconciliation or explicit edit obtains a fresh finite inventory.
 */
function packedStorageChanged(event: StorageEvent): void {
    if (event.key === null || event.key.startsWith('packed_')) packedKeySnapshot = undefined;
}

usePageTitle(() => data.value?.title || messages.value.t('packing.items'));
const items = computed(() =>
    [...(data.value?.items ?? [])].sort(
        (a, b) => Number(b.requiredByAll) - Number(a.requiredByAll) || a.position - b.position,
    ),
);

// The shared displayed header owns binary lifetime/recovery. Packing still
// supplies its admitted version, exact detail key and generated image operation.
const readHeader = api.header.bind(api);

const {command, blocked, readAction, retryAt, refresh, retireSettingsAccess, reviewUnknownCreation, denyInlineEdit} = useListCommands({
    active: isActive, denied: () => denied.value, reading: () => list.isFetching.value,
    error: () => list.error.value, refresh: refreshCurrentList,
}, {

    // Descendant Settings and inline editors delegate their global guards here.
    // The command owner combines all mounted input into one departure decision.
    dirty: () => quickAddDirty.value,
    unknownMessage: 'draft.leaveUnknown',
    problemKey: listProblemKey,
});
const {assign, removeItem, removeAssignment, addItem} = useListActions({
    command, pendingControl,
    available: () => !!data.value?.capabilities,
    assign: (itemId, assigned, scope) => api.assign(listId.value, itemId, assigned, scope),
    removeItem: (itemId, scope) => api.deleteItem(listId.value, itemId, scope),
    removeAssignment: (assignmentId, scope) => api.removeAssignment(listId.value, assignmentId, scope),

    /**
     * Collect current Packing Quick Add fields when the shared list-action owner dispatches under scope.
     * Retain raw title/description and the existing numeric/blank-capacity fallback, with
     * Everyone initially false. Root-creation row trimming stays with its separate feature
     * collector; the actual API/server own item identity, validation, creator and persistence.
     */
    addItem(scope) {

        // Keep Packing's raw Quick Add fields and optional blank-capacity default.
        // Collection-row trimming belongs to the separate root-creation workflow.
        return api.addItem(listId.value, {title: freshItem.title, description: freshItem.description,
            maxAssignees: Number(freshItem.maxAssignees) || 1, requiredByAll: false}, scope);
    },

    /**
     * Release this page's lexical Quick Add title/description/capacity to their empty/default seed.
     * The shared action owner chooses when confirmed creation or deliberate review permits
     * release. This callback changes no saved item or Packed preference and does not treat
     * a missing command response as proof that creation failed.
     */
    resetItem() { Object.assign(freshItem, {title: '', description: '', maxAssignees: 1}); },
    messages: {assigned: 'packing.itemAssigned', unassigned: 'packing.itemUnassigned',
        confirmDelete: 'packing.confirmDeleteItem', deleted: 'packing.itemDeleted'},
});
const changingRequired = computed(() => command.pending.value && pendingControl.value?.kind === 'required');
usePendingFocus({element: requiredControl, pending: changingRequired, isAvailable: command.action.isAvailable});

// Marker settlement precedes shared nextTick restoration, so keep the live node
// through finally. Actual row removal or actor/resource retirement releases it.
onUpdated(retireDetachedRequiredControl);
onBeforeUnmount(retireRequiredControl);
watch([listId, context.epoch, () => context.session.value?.context], retireRequiredControl, {flush: 'sync'});

/**
 * Release the retained DOM reference for this page's Everyone switch pending-focus interaction.
 * The shared focus owner no longer has that control as a restoration target after
 * actor/resource/unmount retirement. Clearing the reference changes no saved Everyone
 * value, admitted command receipt or replacement row's checkbox state.
 */
function retireRequiredControl(): void { requiredControl.value = null; }

/**
 * Release the retained Everyone switch only when its actual DOM node is disconnected after rendering.
 * Keep a still-connected initiator available for shared next-tick focus restoration
 * even after its pending marker settles. This DOM ownership check stores no row value
 * and neither cancels persistence nor focuses another actor's replacement control.
 */
function retireDetachedRequiredControl(): void {
    if (requiredControl.value && !requiredControl.value.isConnected) retireRequiredControl();
}

/**
 * Obtain optional browser localStorage without touching browser globals during SSR.
 * A rejected storage getter becomes an absent facility, allowing normal Packed read/write
 * helpers to expose unavailable evidence safely. No exception text enters UI and this
 * lookup performs no preference mutation, HTTP request or shared assignment operation.
 */
function storage(): Storage | undefined {
    try {
        return context.browser ? window.localStorage : undefined;
    } catch {
        return undefined;
    }
}

/**
 * Reconcile current admitted items with readable browser storage while preserving current-tab failed-write choices.
 * Require live actor/list admission, read healthy keys independently and retain a row's
 * local value when its read is unavailable or an explicit write remains pending. Prune
 * retired item IDs and publish availability evidence; background reconciliation retries
 * no write and does not turn a healthy missing key into a storage failure.
 */
function loadPacked(): void {
    if (!mayChangePacked()) return;
    const currentStorage = storage();
    packedKeySnapshot ??= capturePackedKeys(currentStorage, listId.value);
    const nextPacked: Record<string, boolean> = {};
    const liveItems = new Set<string>();
    let failed = !currentStorage;

    // Read healthy keys even when another item has an outstanding failed write.
    // A storage error supplies no new value, so preserve that row's current memory.
    for (const item of items.value) {
        liveItems.add(item.id);
        const result = readPacked(currentStorage, listId.value, item.id, packedKeySnapshot);
        failed ||= !result.available;
        nextPacked[item.id] = pendingPackedWrites.has(item.id) || !result.available
            ? packed.value[item.id] ?? false : result.packed;
    }

    // Removed rows leave no pending preference or warning behind. Background
    // reconciliation performs reads only; it never replays a failed local write.
    for (const itemId of pendingPackedWrites) {
        if (!liveItems.has(itemId)) pendingPackedWrites.delete(itemId);
    }
    packed.value = nextPacked;
    packedReadFailed.value = failed;
}
watch(() => items.value.map((item) => item.id).join('|'), loadPacked);
watch([listId, context.epoch, () => context.session.value?.context], resetPacked, {flush: 'sync'});

/**
 * Release current mounted actor/list Packed values, failed-write identities and unavailable-read evidence.
 * Use this local reset for actual retirement rather than deleting established persisted
 * keys, whose cross-Profile behavior remains deliberate. Saved server items/assignments
 * and another mount's readable browser preferences remain untouched.
 */
function resetPacked(): void {
    packed.value = {};
    packedKeySnapshot = undefined;
    pendingPackedWrites.clear();
    packedReadFailed.value = false;
}

/**
 * Admit personal preference work only for a browser, live list detail and the originally captured actor scope.
 * Require current delivered list identity and, when supplied, a still-admitted item ID.
 * Ordinary same-resource read failure may retain usable data; denial/retirement/foreign
 * rows close this local gate without granting any server assignment authority.
 */
function mayChangePacked(itemId?: string): boolean {

    // Retained same-resource content stays usable during ordinary server-read
    // failure. Actual actor retirement or denied/foreign data closes local mutation.
    if (!context.browser || !isActive() || !context.isCurrent(packedScope) || data.value?.id !== listId.value) return false;
    return itemId === undefined || items.value.some(item => item.id === itemId);
}

/**
 * Bind a supplied checkbox/Retry event to both current preference admission and its connected rendered list control.
 * Use currentTarget so a child click retains the actual invoker, then require its
 * Packed list data tag to match. Detached or former-list controls cannot affect later
 * local choices, and this predicate itself writes no preference or server state.
 */
function mayChangePackedFrom(event: Event, itemId?: string): boolean {
    if (!mayChangePacked(itemId)) return false;

    // currentTarget is the actual input/button even when the click starts in a
    // child element. Removed controls keep listeners but lose this live ownership.
    const control = event.currentTarget as HTMLElement | null;
    return !!control?.isConnected && control.dataset.packedList === listId.value;
}

/**
 * Retry only explicit failed Packed changes after the live current-list Retry control is admitted.
 * First reconcile/prune retired rows, then write each remaining chosen local value and
 * remove only successful pending identities. Read again to establish actual recovered
 * availability; no HTTP request, untouched-row save or automatic background retry occurs.
 */
function retryPackedStorage(event: MouseEvent): void {
    if (!mayChangePackedFrom(event)) return;

    // Deliberate recovery may obtain a complete alias inventory after an earlier storage failure.
    packedKeySnapshot = capturePackedKeys(storage(), listId.value);

    // A pending DOM update may have removed a row since the last checklist watch.
    // Prune through current admitted data before any failed preference is retried.
    loadPacked();
    const currentStorage = storage();

    // Each failed change retains its current selected value. Do not save untouched
    // rows or invent an automatic retry policy for ordinary background list reads.
    for (const itemId of pendingPackedWrites) {
        if (writePacked(currentStorage, listId.value, itemId, packed.value[itemId] ?? false, packedKeySnapshot)) {
            pendingPackedWrites.delete(itemId);
        }
    }

    // Successful writes alone cannot certify that reading preferences works again.
    // Reuse the normal reconciliation owner to retire only actual recovered failures.
    loadPacked();
}

// A still-readable Packing list can independently withdraw Access while its drawer is open.
watch(() => data.value?.preparedAccess, allowed => {
    if (allowed !== true && editorOpen.value === 'prepared-access') editorOpen.value = false;
}, {flush: 'sync'});
watch(listId, () => {

    // The route guard has accepted leaving this resource. An unknown command belongs to
    // its previous list and must not block a fresh quick-add or assignment on the new list.
    command.acknowledge();
    editorOpen.value = false;
    reorder.reset();
    Object.assign(freshItem, {title: '', description: '', maxAssignees: 1});
    loadPacked();
});

/**
 * Close settings and release temporary Packed fallback immediately after a supplied detail denial.
 * Retire this actor/list's private resource family while preserving observed error-only
 * queries needed for same-route recovery, then evict related Event/Overview discovery.
 * Persisted browser keys and shared command outcome lifetime remain separate.
 */
function revokeAccess(failure: Error): void {
    editorOpen.value = false;

    // A denied resource retires temporary personal choices immediately, before
    // a later admitted recovery can restore only its actual persisted keys.
    resetPacked();

    // This feature owns the containing projections to retire. Cache lifetime is
    // shared, without teaching its generic owner any Packing or Overview policy.
    const actor = context.capture().context;

    // Preserve observed error-only queries so same-route recovery remains attached.
    // Removing the current Query would leave its disabled observer's Refresh stale.
    void retireQueryFamily(context.queryClient, packingKeys.resource(actor, listId.value), failure);
    void evictQueryFamilies(context.queryClient, [packingKeys.events(actor), overviewKeys.all(actor)]);
}

/**
 * Close Packing settings and retire only its private editor family through shared safe detail recovery.
 * Pass current list identity to fence actor/route replacement. Settings withdrawal does
 * not itself deny independent page/self-membership access or clear personal browser
 * preferences; actual current admission is supplied by the following list read.
 */
async function settingsAccessLost(): Promise<void> {
    editorOpen.value = false;
    const actor = context.session.value?.context;
    await retireSettingsAccess({resourceId: listId.value, currentResource: () => listId.value,
        families: [packingKeys.editors(actor, listId.value)]});
}
onMounted(loadPacked);

/**
 * Apply the supplied admitted live checkbox's selected value to personal Packed state immediately.
 * Attempt its established list/item browser key once, retaining only failed write identity
 * for visible explicit recovery. Server assignments never change, and storage quota/
 * security failure does not silently erase the user's current-tab choice.
 */
function togglePacked(itemId: string, event: Event): void {
    if (!mayChangePackedFrom(event, itemId)) return;
    const checkbox = event.currentTarget as HTMLInputElement;
    const selected = checkbox.checked;

    // Shared assignments never change here. The local choice remains usable even
    // when a quota/security failure prevents updating its established browser key.
    packed.value[itemId] = selected;
    const currentStorage = storage();
    packedKeySnapshot ??= capturePackedKeys(currentStorage, listId.value);
    if (writePacked(currentStorage, listId.value, itemId, selected, packedKeySnapshot)) pendingPackedWrites.delete(itemId);
    else pendingPackedWrites.add(itemId);
}



/**
 * Submit exactly the supplied saved item's InlineCell field/value/token through shared command handling.
 * Retain an editable empty title, normalize only an empty optional description to null
 * and keep capacity as raw lexical input for server/SQL conversion. Sibling fields and
 * Packed state are not collected; server authority/comparison remain mandatory.
 */
async function patch(
    item: Item,
    field: PackingInlineField,
    value: string,
    token: string,
): Promise<boolean> {

    // Inline editing permits an empty item title. Only clearing the optional
    // description uses null; creating a new item still requires its title. Capacity
    // keeps the number control's raw draft: Number('') would silently save zero and
    // JavaScript rounding would differ from the signed-integer DB conversion.
    const patch =
        field === 'maxAssignees'
            ? {maxAssignees: value}
            : field === 'title'
                ? {title: value}
                : {description: value || null};
    return !!(await command.run((scope) =>
        api.updateItem(listId.value, item.id, patch, token, scope),
        true, false, {success: field === 'description' ? 'common.descriptionUpdated' : 'common.updated'},
    ));
}

/**
 * Capture the supplied native Everyone switch's requested value/token while immediately restoring its admitted saved value.
 * Require current action, field capability and comparison token before one sparse
 * command. Retain that initiating DOM control for shared pending focus and release
 * the pending tag in finally; only a later admitted read replaces saved checkbox state,
 * without optimistic change or automatic replay after rejection/uncertainty.
 */
async function toggleRequired(item: Item, event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const value = input.checked;
    const token = item.editToken;

    // Retain the last admitted item value while the requested change is pending,
    // rejected or uncertain. The captured DOM choice is command input only.
    input.checked = item.requiredByAll;
    if (!command.action.isAvailable() || !item.capabilities?.editRequired || !token) return;
    requiredControl.value = input;
    pendingControl.value = {kind: 'required', id: item.id};
    try {
        await command.run((scope) =>
            api.updateItem(listId.value, item.id, {requiredByAll: value}, token, scope),
            true, false, {success: 'common.updated'},
        );
    } finally { pendingControl.value = null; }
}

const reorder = useListReorder({
    available: () => !!data.value?.capabilities?.reorder && !!data.value.orderToken && !blocked.value && !editing.value,
    ids: () => items.value.map(item => item.id), token: () => data.value?.orderToken,

    /**
     * Dispatch the shared reorder owner's complete currently displayed item ID order and captured token.
     * Reuse existing API/shared command refresh and unknown-result handling. Packing's
     * Everyone-first display grouping remains feature-owned; this adapter makes no second
     * saved order store, optimistic DOM persistence or automatic retry.
     */
    submit: (ids, token) => command.run(scope => api.reorder(listId.value, ids, token, scope), true, false,
        {success: 'common.orderSaved'}),
});

</script>

<template>
    <section class="card bg-dark text-white mb-3" :aria-busy="!!data && list.isFetching.value">
        <EntityHeader
            :resource-id="listId"
            :title="data?.title || messages.t('packing.items')"
            icon="bi-bag-check"
            :image-version="data?.headerVersion"
            :image-query-key="key"
            :read-image="readHeader"
            :image-enabled="!!data && !denied"
            :parent-url="data?.currentEventUrl"
            :settings-available="data?.preparedAccess === true || !!data?.capabilities?.manageSettings"
            :settings-disabled="blocked"
            @settings="editorOpen = data?.preparedAccess === true ? 'prepared-access' : 'legacy'"
        >
            <template #actions><RefreshButton :state="readAction" @refresh="refresh" /></template>
        </EntityHeader>
        <div class="card-body">

            <!-- Item/assignment commands present transient feedback in the
                 shared page alert host; durable reconciliation stays beside the list. -->
            <CommandFeedback :feedback="command.feedback" :disabled="command.pending.value || command.recovering.value"
                :creation-review="{required: command.reviewRequired.value, message: 'packing.reviewUnknownItem', state: readAction, paragraphClass: 'mb-2'}"
                @review-creation="reviewUnknownCreation('packing.confirmUnknownReviewed')" />
            <EntityDetailReadState :denied="denied" :error="list.error.value" :has-data="!!data" :pending="list.isPending.value" :refreshing="list.isFetching.value"
                :last-updated-at="list.data.value ? list.dataUpdatedAt.value : undefined" :retry-at="retryAt" :skeleton="route.meta.loadingSkeleton" />
            <template v-if="data">

                <!-- Storage failures are durable and cannot expire into silent loss.
                     Retry touches only personal checks, keeping server commands independent. -->
                <StatusNotice v-if="packedStorageUnavailable" kind="warning" data-packed-storage-warning>
                    {{ messages.t('packing.packedStorageUnavailable') }}
                    <template #actions>
                        <ActionButton class="btn-sm" variant="outline-warning" :data-packed-list="listId"
                            @click="retryPackedStorage">
                            {{ messages.t('common.retry') }}
                        </ActionButton>
                    </template>
                </StatusNotice>
                <StatusNotice v-if="data.archived || data.inheritedArchived" kind="info">{{
                    messages.t('packing.archived')
                }}</StatusNotice>
                <EntityDescription :description="data.description" separator />
                <EntityListCounters :participants="data.counters.participants" :items="data.items.length"
                    :open="data.counters.open" :empty="data.counters.empty" :participants-label="messages.t('packing.participants')"
                    :items-label="messages.t('packing.items')" :open-label="messages.t('packing.open')" :empty-label="messages.t('packing.unassigned')" />
            </template>

            <!-- The scrolling container retains its editing hint and table;
                 Refresh stays in the entity heading independently of data. -->
            <div class="table-responsive">
                <small class="d-block mb-1 text-info fst-italic fw-light">{{ messages.t('packing.inlineHint') }}</small>
                <template v-if="data">
                    <table
                        class="table table-dark table-bordered table-hover align-middle frontend-packed-table"
                    >
                        <thead>
                            <tr>
                                <th scope="col" class="text-center w-5">
                                    {{ messages.t('packing.packed') }}
                                </th>
                                <th scope="col" class="text-center w-25">
                                    {{ messages.t('packing.assignees') }}
                                </th>
                                <th scope="col" class="text-center w-25">{{ messages.t('packing.item') }}</th>
                                <th scope="col" class="text-center w-20">
                                    {{ messages.t('packing.description') }}
                                </th>
                                <th scope="col" class="text-center text-nowrap w-10">
                                    {{ messages.t('packing.capacity') }}
                                </th>
                                <th scope="col" class="text-center w-15">
                                    {{ messages.t('packing.action') }}
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr
                                v-for="item in items"
                                :key="item.id"
                                :data-item-id="item.id"
                                :draggable="!!data.orderToken && !!data.capabilities?.reorder && !blocked && !editing"
                                :class="[packed[item.id] ? 'table-success' : item.requiredByAll ? 'table-info' : '', reorder.classes(item.id)]"
                                @dragstart="reorder.begin(item.id, $event)"
                                @dragend="reorder.reset"
                                @dragover="reorder.over(item.id, $event)"
                                @dragleave="reorder.leave(item.id, $event)"
                                @drop="reorder.drop(item.id, $event)"
                            >
                                <td class="text-center">
                                    <input
                                        class="form-check-input"
                                        type="checkbox"
                                        :data-packed-list="listId"
                                        :checked="packed[item.id] || false"
                                        :aria-label="messages.t('packing.packed') + ' ' + item.title"
                                        @change="togglePacked(item.id, $event)"
                                    />
                                </td>
                                <td class="text-center">
                                    <span v-if="item.requiredByAll" class="badge bg-info fs-6"
                                        ><i class="bi bi-people-fill me-1" aria-hidden="true"></i
                                        >{{ messages.t('packing.everyone') }}</span
                                    >
                                    <EntityAssignees v-else-if="item.assignees" :assignees="item.assignees"
                                        :hidden-count="item.hiddenParticipantCount"
                                        :removable="!!item.capabilities?.removeAssignments" :disabled="blocked"
                                        :pending-assignment-id="command.pending.value && pendingControl?.kind === 'assignment' ? pendingControl.id : null"
                                        :remove-label="messages.t('packing.removeAssignment')" @remove="removeAssignment" />
                                </td>

                                <!-- Item editors have no HTML length caps. Their
                                     generated command shape remains independent of the
                                     root metadata editor's explicit limits. -->
                                <InlineCell
                                    :value="item.title"
                                    :token="item.editToken"
                                    :editable="!!item.editToken && !!item.capabilities?.editTitle"
                                    :write-admission="!!item.capabilities?.editTitle"
                                    :disabled="blocked"
                                    :unavailable-reason="actorPrerequisiteLabel(item.blockedActions?.editTitle, messages.t, messages.t('common.actorPrerequisite.itemOwner'))"
                                    :label="messages.t('packing.title')"
                                    :save="(value, token) => patch(item, 'title', value, token)"
                                    @editing="editing += $event ? 1 : -1"
                                    @denied="denyInlineEdit"
                                />
                                <InlineCell
                                    :value="item.description"
                                    :token="item.editToken"
                                    :editable="!!item.editToken && !!item.capabilities?.editDescription"
                                    :disabled="blocked"
                                    :unavailable-reason="actorPrerequisiteLabel(item.blockedActions?.editDescription, messages.t, messages.t('common.actorPrerequisite.itemOwner'))"
                                    :label="messages.t('packing.description')"
                                    :save="(value, token) => patch(item, 'description', value, token)"
                                    @editing="editing += $event ? 1 : -1"
                                />
                                <InlineCell
                                    class="text-center"
                                    :value="item.maxAssignees"
                                    :token="item.editToken"
                                    :editable="!!item.editToken && !!item.capabilities?.editCapacity"
                                    :write-admission="!!item.capabilities?.editCapacity"
                                    :disabled="blocked"
                                    :unavailable-reason="actorPrerequisiteLabel(item.blockedActions?.editCapacity, messages.t, messages.t('common.actorPrerequisite.itemOwner'))"
                                    :label="messages.t('packing.capacity')"
                                    numeric
                                    :save="(value, token) => patch(item, 'maxAssignees', value, token)"
                                    @editing="editing += $event ? 1 : -1"
                                    @denied="denyInlineEdit"
                                >
                                    {{ item.assignedCount }} / {{ item.maxAssignees }}
                                </InlineCell>
                                <td class="text-center">
                                    <div
                                        v-if="item.editToken && item.capabilities?.editRequired"
                                        class="form-check form-switch d-flex align-items-center justify-content-center me-2"
                                    >

                                        <!-- Match browser-restoration policy;
                                             the admitted shared flag owns this switch. -->
                                        <input
                                            class="form-check-input"
                                            type="checkbox"
                                            role="switch"
                                            autocomplete="off"
                                            :checked="item.requiredByAll"
                                            :disabled="blocked"
                                            :aria-label="messages.t('common.all')"
                                            @change="toggleRequired(item, $event)"
                                        />
                                        <span class="ms-1 small">{{ messages.t('common.all') }}</span>
                                    </div>

                                    <!-- Shared personal controls follow current method
                                         availability; server admission still owns every
                                         assignment command. Everyone retains its badge. -->
                                    <EntityAssignmentActions :available="!!data.capabilities?.selfAssign"
                                        :unavailable-reason="actorPrerequisiteLabel(data.blockedActions?.selfAssign, messages.t)"
                                        :assigned="item.selfAssigned" :full="listCapacityState(item.assignedCount, item.maxAssignees).full" :disabled="blocked"
                                        :pending="command.pending.value && pendingControl?.kind === 'assign' && pendingControl.id === item.id"
                                        :everyone="item.requiredByAll ? messages.t('packing.everyone') : undefined"
                                        :assign-label="messages.t('packing.assign')" :remove-label="messages.t('packing.unassign')"
                                        :full-label="messages.t('packing.full')" @toggle="assign(item)" />
                                    <ActionButton
                                        v-if="item.capabilities?.removeItem || item.blockedActions?.removeItem"
                                        class="btn-sm ms-1"
                                        variant="outline-danger"
                                        :pending="command.pending.value && pendingControl?.kind === 'delete' && pendingControl.id === item.id"
                                        :disabled="blocked"
                                        :unavailable-reason="actorPrerequisiteLabel(item.blockedActions?.removeItem, messages.t, messages.t('common.actorPrerequisite.itemOwner'))"
                                        :aria-label="messages.t('packing.deleteItem')"
                                        @click="removeItem(item)"
                                        ><i class="bi bi-trash" aria-hidden="true"></i
                                    ></ActionButton>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </template>
            </div>
            <template v-if="data">
                <template v-if="data.capabilities?.addItem || data.blockedActions?.addItem || data.capabilities === undefined && (quickAddDirty || pendingControl?.kind === 'add')">
                    <hr />
                    <EntityQuickAdd v-model:description="freshItem.description" v-model:capacity="freshItem.maxAssignees"
                        :pending="command.pending.value && pendingControl?.kind === 'add'"
                        :disabled="blocked || !data.capabilities?.addItem" :unavailable-reason="actorPrerequisiteLabel(data.blockedActions?.addItem, messages.t)" @submit="addItem">
                        <FormField id="quick-title" v-model="freshItem.title" class="col-md-4" :name="null"
                            :pending="command.pending.value && pendingControl?.kind === 'add'"
                            :label="messages.t('packing.title')" :placeholder="messages.t('packing.itemExample')"
                            required :disabled="blocked || !data.capabilities?.addItem" />
                    </EntityQuickAdd>
                </template>
            </template>
        </div>
    </section>
    <PackingSettings
        v-if="editorOpen && !denied && (editorOpen === 'legacy' || data?.preparedAccess === true)"
        :key="listId"
        :list-id="listId"
        :list-title="data?.title"
        :prepared-access="editorOpen === 'prepared-access'"
        :metadata-available="!!(data?.capabilities?.editTitle || data?.capabilities?.editDescription)"
        @close="editorOpen = false"
        @saved="refresh"
        @access-lost="settingsAccessLost"
    />
</template>
