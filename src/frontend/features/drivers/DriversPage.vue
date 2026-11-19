<script setup lang="ts">

/**
 * Owns the mounted Drivers list page and adapts its passenger/offer interactions to shared list owners.
 * The route selects list identity; shared detail/command owners retain saved projection, read recovery,
 * departure protection and confirmed/unknown outcomes. Drivers keeps only its lexical Quick Add
 * description/capacity, settings selection and initiating-control identity. Inline description/capacity
 * edits retain the supplied comparison token and raw SQL-bound capacity value; offering Profile names
 * remain read-only. Shared reorder/capacity/assignee controls preserve ordinary saved order and
 * privacy. Server owners retain authority, creator attribution, membership/capacity and persistence;
 * refresh never replaces another editor's unfinished draft or implies assignment permission from a badge.
 */


import {uuidKey} from '../../../common/lib/uuid';
import {listCapacityState} from '../../../common/lib/listCapacity';
import {actorPrerequisiteLabel} from '../../../common/localization/permissionLabels';
import type {DriversApiItem as Item, FrontendListPendingControl, FrontendListQuickAddValues, DriversInlineField} from '../../../types/browser/FrontendListTypes';
import type {EntitySettingsOpening} from '../../../types/browser/FrontendEntityTypes';
import {computed, reactive, ref, watch} from 'vue';
import {useRoute} from 'vue-router';
import {useDriversApi} from './api';
import {useFrontend} from '../../app/context';
import {evictQueryFamilies, retireQueryFamily} from '../../app/queries/queryCache';
import {overviewKeys, driversKeys} from '../../app/queries/queryKeys';
import {usePageTitle} from '../../composables/navigation/pageTitle';
import {listProblemKey, useListCommands, useListDetail} from '../../composables/entity/listDetail';
import {useListReorder} from '../../composables/entity/listReorder';
import {useListActions} from '../../composables/entity/listActions';
import ActionButton from '../../components/feedback/ActionButton.vue';
import InlineCell from '../../components/forms/InlineCell.vue';
import StatusNotice from '../../components/feedback/StatusNotice.vue';
import CommandFeedback from '../../components/feedback/CommandFeedback.vue';
import EntityDetailReadState from '../../components/entity/EntityDetailReadState.vue';
import DriversSettings from './DriversSettings.vue';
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
const api = useDriversApi(context);
const {messages} = context;
const listId = computed(() => uuidKey(String(route.params.listId)));
const key = computed(() => driversKeys.detail(context.session.value?.context, listId.value));
const editorOpen = ref<EntitySettingsOpening>(false);
const editing = ref(0);
const freshItem = reactive<FrontendListQuickAddValues>({description: '', maxAssignees: 1});

// Presentation identity only: the shared command remains the sole authority for
// pending/unknown work. Sibling row controls must not claim another action's focus.
const pendingControl = ref<FrontendListPendingControl | null>(null);
const quickAddDirty = computed(
    () => !!freshItem.description || freshItem.maxAssignees !== 1,
);

// Matching lists share read lifetime and recovery; Drivers retains its own
// passenger and ride policy, private draft and denied-query retirement.
const {list, data, denied, refresh: refreshCurrentList, isActive} = useListDetail({
    resourceId: listId, queryKey: key,
    resourceFamily: () => driversKeys.resource(context.session.value?.context, listId.value),
    read: api.drivers.bind(api), denied: revokeAccess,
});
usePageTitle(() => data.value?.title || messages.value.t('drivers.items'));
const items = computed(() =>
    [...(data.value?.items ?? [])].sort(
        (a, b) => a.position - b.position,
    ),
);

// The shared displayed header owns binary lifetime/recovery. Drivers still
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
     * Collect current Drivers Quick Add values when the shared list-action owner dispatches this scoped operation.
     * Use the active Profile's name as the read-only offering title, retain description and
     * apply the existing numeric/blank-capacity fallback. Return the actual API result without
     * inventing offer identity or optimistic membership; server attribution/authority remain mandatory.
     */
    addItem(scope) {

        // The offering profile supplies its readonly title. Keep the raw
        // description and optional blank-capacity default in this feature collector.
        return api.addItem(listId.value, {title: context.session.value?.activeProfile?.name ?? '',
            description: freshItem.description, maxAssignees: Number(freshItem.maxAssignees) || 1}, scope);
    },

    /**
     * Release only this page's Quick Add description/capacity to their empty/default values.
     * The shared action owner chooses when confirmed creation or explicit review permits
     * release. This callback changes no saved offer, passenger assignment or settings draft
     * and does not infer nonpersistence from a missing response.
     */
    resetItem() { Object.assign(freshItem, {description: '', maxAssignees: 1}); },
    messages: {assigned: 'drivers.itemAssigned', unassigned: 'drivers.itemUnassigned',
        confirmDelete: 'drivers.confirmDeleteItem', deleted: 'drivers.itemDeleted'},
});

// A still-readable Drivers list can independently withdraw Access while its drawer is open.
watch(() => data.value?.preparedAccess, allowed => {
    if (allowed !== true && editorOpen.value === 'prepared-access') editorOpen.value = false;
}, {flush: 'sync'});
watch(listId, () => {

    // The route guard has accepted leaving this resource. An unknown command belongs to
    // its previous list and must not block a fresh quick-add or assignment on the new list.
    command.acknowledge();
    editorOpen.value = false;
    reorder.reset();
    Object.assign(freshItem, {description: '', maxAssignees: 1});
});

/**
 * Close local settings and retire this actor/list's private resource projections after the supplied denial.
 * Preserve observed error-only queries for same-route explicit recovery and evict related
 * Event/Overview discovery through shared owners. Current command receipts retain their
 * independent lifetime; this callback sends no write or automatic retry.
 */
function revokeAccess(failure: Error): void {
    editorOpen.value = false;

    // This feature owns the containing projections to retire. Cache lifetime is
    // shared, without teaching its generic owner any Drivers or Overview policy.
    const actor = context.capture().context;

    // Preserve observed error-only queries so same-route recovery remains attached.
    // Removing the current Query would leave its disabled observer's Refresh stale.
    void retireQueryFamily(context.queryClient, driversKeys.resource(actor, listId.value), failure);
    void evictQueryFamilies(context.queryClient, [driversKeys.events(actor), overviewKeys.all(actor)]);
}

/**
 * Close Drivers settings and retire only its private editor family before safe detail recovery.
 * Pass current list identity so route/actor replacement cannot redirect recovery into a
 * different list. Settings withdrawal alone does not deny independently admitted detail
 * or self-membership, and it changes no persisted permission or feature field.
 */
async function settingsAccessLost(): Promise<void> {
    editorOpen.value = false;
    const actor = context.session.value?.context;
    await retireSettingsAccess({resourceId: listId.value, currentResource: () => listId.value,
        families: [driversKeys.editors(actor, listId.value)]});
}



/**
 * Save exactly the supplied InlineCell field/value/token for its admitted saved Drivers offer.
 * Description retains the existing empty-to-null normalization; capacity remains the raw
 * lexical string for the server/SQL boundary. Return shared command confirmed success
 * to the inline draft owner without collecting unrelated values or editing the driver name.
 */
async function patch(
    item: Item,
    field: DriversInlineField,
    value: string,
    token: string,
): Promise<boolean> {

    // The driver name belongs to the offering profile and is never an inline
    // field. Capacity keeps the raw number input so signed-integer DB
    // conversion is not replaced by JavaScript coercion or rounding.
    const patch =
        field === 'maxAssignees'
            ? {maxAssignees: value}
            : {description: value || null};
    return !!(await command.run((scope) =>
        api.updateItem(listId.value, item.id, patch, token, scope),
        true, false, {success: 'common.updated'},
    ));
}

const reorder = useListReorder({
    available: () => !!data.value?.capabilities?.reorder && !!data.value.orderToken && !blocked.value && !editing.value,
    ids: () => items.value.map(item => item.id), token: () => data.value?.orderToken,

    /**
     * Dispatch the shared reorder owner's captured complete offer ID order and comparison token for this list.
     * Reuse the page command's validation/refresh/uncertainty lifetime and existing success
     * wording. The gesture owner protects active editors and admission; this adapter changes
     * no DOM/saved order optimistically and does not retry unknown order delivery.
     */
    submit: (ids, token) => command.run(scope => api.reorder(listId.value, ids, token, scope), true, false,
        {success: 'common.orderSaved'}),
});

</script>

<template>
    <section class="card bg-dark text-white mb-3" :aria-busy="!!data && list.isFetching.value">
        <EntityHeader
            :resource-id="listId"
            :title="data?.title || messages.t('drivers.items')"
            icon="bi-car-front"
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
                :creation-review="{required: command.reviewRequired.value, message: 'drivers.reviewUnknownItem', state: readAction, paragraphClass: 'mb-2'}"
                @review-creation="reviewUnknownCreation('drivers.confirmUnknownReviewed')" />
            <EntityDetailReadState :denied="denied" :error="list.error.value" :has-data="!!data" :pending="list.isPending.value" :refreshing="list.isFetching.value"
                :last-updated-at="list.data.value ? list.dataUpdatedAt.value : undefined" :retry-at="retryAt" :skeleton="route.meta.loadingSkeleton" />
            <template v-if="data">
                <StatusNotice v-if="data.archived || data.inheritedArchived" kind="info">{{
                    messages.t('packing.archived')
                }}</StatusNotice>
                <EntityDescription :description="data.description" separator />
                <EntityListCounters :participants="data.counters.participants" :items="data.items.length"
                    :open="data.counters.open" :empty="data.counters.empty" :participants-label="messages.t('packing.participants')"
                    :items-label="messages.t('drivers.items')" :open-label="messages.t('packing.open')" :empty-label="messages.t('drivers.empty')" />
            </template>

            <!-- The scrolling container retains its editing hint and table;
                 Refresh stays in the entity heading independently of data. -->
            <div class="table-responsive">
                <small class="d-block mb-1 text-info fst-italic fw-light">{{ messages.t('packing.inlineHint') }}</small>
                <template v-if="data">
                    <table
                        class="table table-dark table-bordered table-hover align-middle"
                    >
                        <thead>
                            <tr>
                                <th scope="col" class="text-center w-20">{{ messages.t('drivers.driver') }}</th>
                                <th scope="col" class="text-center w-20">
                                    {{ messages.t('packing.description') }}
                                </th>
                                <th scope="col" class="text-center w-25">{{ messages.t('packing.assignees') }}</th>

                                <!-- The heading separates every capacity word
                                     with nonbreaking spaces; keep that same
                                     minimum width in the scrolling mobile table. -->
                                <th scope="col" class="text-center text-nowrap w-10">
                                    {{ messages.t('packing.capacity') }}
                                </th>
                                <th scope="col" class="text-center w-25">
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
                                :class="reorder.classes(item.id)"
                                @dragstart="reorder.begin(item.id, $event)"
                                @dragend="reorder.reset"
                                @dragover="reorder.over(item.id, $event)"
                                @dragleave="reorder.leave(item.id, $event)"
                                @drop="reorder.drop(item.id, $event)"
                            >
                                <td>{{ item.driverName }}</td>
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
                                <td class="text-center">
                                    <EntityAssignees :assignees="item.assignees" :removable="!!item.capabilities?.removeAssignments"
                                        :hidden-count="item.hiddenParticipantCount"
                                        :unavailable-reason="actorPrerequisiteLabel(item.blockedActions?.removeAssignments, messages.t, messages.t('common.actorPrerequisite.itemOwner'))"
                                        :disabled="blocked" :pending-assignment-id="command.pending.value && pendingControl?.kind === 'assignment' ? pendingControl.id : null"
                                        :remove-label="messages.t('packing.removeAssignment')" @remove="removeAssignment" />
                                </td>
                                <InlineCell
                                    class="text-center"
                                    :value="item.maxAssignees"
                                    :token="item.editToken"
                                    :editable="!!item.editToken && !!item.capabilities?.showCapacityEdit"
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

                                    <!-- Matching list controls share method availability;
                                         server admission remains authoritative on command. -->
                                    <EntityAssignmentActions :available="!!data.capabilities?.selfAssign"
                                        :unavailable-reason="actorPrerequisiteLabel(data.blockedActions?.selfAssign, messages.t)"
                                        :assigned="item.selfAssigned" :full="listCapacityState(item.assignedCount, item.maxAssignees).full" :disabled="blocked"
                                        :pending="command.pending.value && pendingControl?.kind === 'assign' && pendingControl.id === item.id"
                                        :assign-label="messages.t('drivers.take')" :remove-label="messages.t('drivers.remove')"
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
                        :disabled="blocked || !data.capabilities?.addItem" :unavailable-reason="actorPrerequisiteLabel(data.blockedActions?.addItem, messages.t)"
                        hint-class="text-muted" @submit="addItem">
                        <FormField id="quick-title" class="col-md-4" :name="null"
                            :model-value="context.session.value?.activeProfile?.name ?? ''" :label="messages.t('drivers.driver')"
                            :pending="command.pending.value && pendingControl?.kind === 'add'"
                            read-only control-class="text-secondary" required :required-marker="false" :disabled="blocked" />
                    </EntityQuickAdd>
                </template>
            </template>
        </div>
    </section>
    <DriversSettings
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
