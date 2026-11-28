<script setup lang="ts">

/**
 * Composes Activity's admitted detail page, schedule commands and independently owned advanced editors.
 * The route selects plan/calendar-window identity; shared list detail/command owners retain saved
 * projection, read recovery and command outcomes. This page coordinates settings, slot/role dialogs,
 * inline patches, day order and self-assignment warning review without copying child drafts or
 * calculating recommendations. Rules/requirements/recommendation sources retain independent admission
 * and stay mounted across tabs; explicit withdrawal retires their private query families. Captured
 * warning reads fence actor/plan replacement and require deliberate overlap review before assignment.
 * Server owners retain capacity, grants, validation and persistence; ordinary detail refresh never
 * replays recommendation maintenance or resets an independently unfinished feature draft.
 */



import {uuidKey} from '../../../common/lib/uuid';
import type {ActivityOrderInputContract, ActivitySlotViewContract, ActivityViewContract} from '../../../types/shared/ApiSchemas';
import type {ActivityPageEditorIdDay, ActivityAssignmentReview, ActivityInlineField} from '../../../types/browser/FrontendActivityTypes';

import {computed, onBeforeUnmount, ref, shallowRef, watch} from 'vue';
import {useRoute} from 'vue-router';
import {useFrontend} from '../../app/context';
import {activityKeys, overviewKeys} from '../../app/queries/queryKeys';
import {evictQueryFamilies, retireQueryFamily} from '../../app/queries/queryCache';
import {ApiFailure} from '../../app/transport/errors';
import {actorPrerequisiteLabel} from '../../../common/localization/permissionLabels';
import {useListCommands, useListDetail, useListSettingsAdmission} from '../../composables/entity/listDetail';
import {usePageTitle} from '../../composables/navigation/pageTitle';
import {useMountedSource} from '../../composables/commands/mountedSource';
import {useActivityApi} from './api';
import {activitySlotLabel} from './presentation';
import ActivitySchedule from './schedule/ActivitySchedule.vue';
import ActivityParticipants from './ActivityParticipants.vue';
import ActivityTextFields from './schedule/ActivityTextFields.vue';
import ActivitySlotEditor from './schedule/ActivitySlotEditor.vue';
import ActivityRoleAssignments from './schedule/ActivityRoleAssignments.vue';
import ActivityWarnings from './schedule/ActivityWarnings.vue';
import ActivitySettings from './settings/ActivitySettings.vue';
import ActivityRequirements from './requirements/ActivityRequirements.vue';
import ActivityRecommendations from './recommendations/ActivityRecommendations.vue';
import EntityHeader from '../../components/entity/EntityHeader.vue';
import EntityDescription from '../../components/entity/EntityDescription.vue';
import EntityDetailReadState from '../../components/entity/EntityDetailReadState.vue';
import RefreshButton from '../../components/feedback/RefreshButton.vue';
import CommandFeedback from '../../components/feedback/CommandFeedback.vue';
import StatusNotice from '../../components/feedback/StatusNotice.vue';
import AppTabList from '../../components/navigation/AppTabList.vue';

// A single detail/read/command owner covers the schedule. Specialized editors retain their
// own drafts beneath its departure protection; ordinary refresh never resets them.
const route = useRoute();
const context = useFrontend();
const {messages} = context;
const api = useActivityApi(context);
const planId = computed(() => uuidKey(String(route.params.planId)));
const windowStart = ref(typeof route.query.windowStart === 'string' ? route.query.windowStart : '');
const key = computed(() => windowStart.value
    ? [...activityKeys.detail(context.session.value?.context, planId.value), {windowStart: windowStart.value}]
    : activityKeys.detail(context.session.value?.context, planId.value));
const tab = ref('schedule');
const editor = ref<ActivityPageEditorIdDay | null>(null);
const roleSlotId = ref<string | null>(null);
const review = shallowRef<ActivityAssignmentReview | null>(null);
const reviewOpen = ref(false);
const previewPending = ref(false);

// Presentation identity spans one deliberate schedule gesture, including its
// warning-read/command handoff. Shared command and preview owners retain actual
// admission, cancellation and request lifetimes; no sibling claims its focus.
const pendingControl = ref<string | null>(null);
const requirementMode = ref<ActivityViewContract['assignmentMode'] | null>(null);
let previewAbort: AbortController | undefined;
let active = true;
onBeforeUnmount(() => { active = false; previewAbort?.abort(); });
const {list, data, denied, refresh: readDetail, isActive} = useListDetail<ActivityViewContract>({resourceId: planId, queryKey: key,
    resourceFamily: () => activityKeys.resource(context.session.value?.context, planId.value),
    read: (id, scope, signal, previous) => api.activity(id, scope, signal, previous, windowStart.value), denied: revokeAccess});
const {command, blocked: commandBlocked, readAction, retryAt, refresh, refreshSettingsSaved, retireSettingsAccess} = useListCommands({active: isActive, denied: () => denied.value,
    reading: () => list.isFetching.value, error: () => list.error.value, refresh: readFresh},
    {dirty: () => false, busy: () => previewPending.value, unknownMessage: 'draft.leaveUnknown'});
const blocked = computed(() => commandBlocked.value || previewPending.value);
const {open: settingsOpen, available: settingsAvailable, access: settingsAccess, ordinary: ordinarySettings} =
    useListSettingsAdmission({resourceId: planId, detail: data, keys: activityKeys});
const editingSlot = computed(() => data.value?.slots.find(slot => slot.id === editor.value?.id));
const mountedRequirements = useMountedSource(() => planId.value);
const mountedRecommendations = useMountedSource(() => planId.value);
const mountedRules = useMountedSource(() => planId.value);
const requirementsAdmission = computed(() => advancedAdmission('manageRequirements'));
const recommendationsAdmission = computed(() => advancedAdmission('manageRecommendations'));
const requirementsVisible = computed(() => requirementsAdmission.value === true
    || requirementsAdmission.value === undefined && mountedRequirements.current());
const recommendationsVisible = computed(() => recommendationsAdmission.value === true
    || recommendationsAdmission.value === undefined && mountedRecommendations.current());
const rulesVisible = computed(() => data.value?.capabilities?.rulesWorkspace === true
    || data.value?.capabilities === undefined && data.value?.currentEventId !== null && mountedRules.current());
const tabs = computed(() => [
    {key: 'schedule', label: messages.value.t('activity.schedule'), id: 'activity-schedule-tab', controls: 'tab-schedule', icon: 'bi-calendar3'},
    ...(data.value?.participants?.length ? [
        {key: 'participants', label: messages.value.t('activity.participants'), id: 'activity-participants-tab', controls: 'tab-participants', icon: 'bi-people-fill'},
    ] : []),
    ...(rulesVisible.value ? [
        {key: 'rules', label: messages.value.t('activity.rules'), id: 'activity-rules-tab', controls: 'tab-rules', icon: 'bi-sliders'},
    ] : []),
]);
const roleSlot = computed(() => data.value?.slots.find(slot => slot.id === roleSlotId.value));
const warningBlocked = computed(() => review.value?.preview.warnings.some(warning => warning.confirmable === false) ?? false);
const warningConfirmUnavailable = computed(() => actorPrerequisiteLabel(data.value?.blockedActions?.selfAssign, messages.value.t));
const warningConfirmVisible = computed(() => !!warningConfirmUnavailable.value
    || (!!data.value?.capabilities && data.value.canSelfAssign === true));
const readHeader = api.header.bind(api);
usePageTitle(() => messages.value.t('activity.documentTitle', {title: data.value?.title ?? messages.value.t('app.activity')}), true);

/**
 * Refresh the admitted detail through its shared owner and compare the delivered object with the prior projection.
 * When changed detail currently admits requirement management, invalidate that exact
 * requirement family for pure recalculation; its editor retains dirty values. Recommendation
 * snapshots react separately and no background entry maintenance or write is dispatched here.
 */
async function readFresh(): Promise<void> {
    const previous = data.value;
    await readDetail();

    // Pure requirement recalculation follows changed assignments/slots/dates.
    // Its editor retains dirty values; ordinary polling cannot run maintenance.
    if (data.value !== previous && data.value?.capabilities?.manageRequirements)
        void context.queryClient.invalidateQueries({queryKey: activityKeys.requirements(context.session.value?.context, planId.value)});
}

/**
 * Retire page-local private dialogs and assignment-warning authority after the supplied detail denial.
 * Abort the warning read, retire this actor/plan's resource query family with the actual
 * failure and evict related Event/Overview discovery. Pending command leases retain their
 * captured outcome lifetime; this callback does not retry writes or reset saved data.
 */
function revokeAccess(failure: Error): void {
    settingsOpen.value = false;
    editor.value = null;
    roleSlotId.value = null;
    review.value = null;
    reviewOpen.value = false;
    previewAbort?.abort();
    const actor = context.capture().context;
    void retireQueryFamily(context.queryClient, activityKeys.resource(actor, planId.value), failure);
    void evictQueryFamilies(context.queryClient, [activityKeys.events(actor), overviewKeys.all(actor)]);
}
watch([planId, context.epoch], () => {
    command.acknowledge();
    settingsOpen.value = false;
    editor.value = null;
    roleSlotId.value = null;
    review.value = null;
    reviewOpen.value = false;
    tab.value = 'schedule';
    requirementMode.value = null;
    windowStart.value = typeof route.query.windowStart === 'string' ? route.query.windowStart : '';
    previewAbort?.abort();
});

watch(tabs, reconcileSelectedTab);

/**
 * Determine explicit/unknown admission for the supplied requirement or recommendation management action.
 * Missing detail or actual unlink denies; omitted capability/relationship hints preserve
 * unknown state, while explicit rules/action withdrawal denies. Mounted-source owners
 * handle that distinction without turning an absent hint into permission for a new private subtree.
 * Requirements uses explicit workspace admission even when the independent parent identity is withheld.
 */
function advancedAdmission(action: keyof Pick<NonNullable<ActivityViewContract['capabilities']>,
    'manageRequirements' | 'manageRecommendations'>): boolean | undefined {
    const view = data.value;
    if (!view || view.currentEventId === null) return false;
    if (!view.capabilities) return undefined;
    if (!view.capabilities.rulesWorkspace || !view.capabilities[action]) return false;
    if (action === 'manageRequirements') return true;
    return view.currentEventId === undefined ? undefined : true;
}

/**
 * Keep the selected local tab only while its key remains in the current admitted tab list.
 * Fall back to Schedule when participant/rules panels disappear, preserving valid choices
 * across ordinary refresh or newly added panels. This changes presentation selection only,
 * not saved assignments or mounted sibling draft values.
 */
function reconcileSelectedTab(): void {

    // The same tab list drives the shared controls and this feature's selection.
    // A valid local choice survives refreshes, including newly available panels.
    if (!tabs.value.some(candidate => candidate.key === tab.value)) tab.value = 'schedule';
}

watch([requirementsAdmission, recommendationsAdmission],

    /**
     * Release private advanced-query families when their supplied fresh admission values are explicitly false.
     * Requirement withdrawal also releases the local mode hint; recommendation withdrawal
     * retires only that workspace family. Unknown hints preserve existing mounted owners and
     * this callback neither denies the basic schedule nor changes persisted permission policy.
     */
    function retireAdvancedCapabilities([requirements, recommendations]) {

        // Unlinking can retain management grants while releasing Event participant
        // context. Either loss retires that private family without denying the schedule.
        const actor = context.session.value?.context;
        const families: (readonly unknown[])[] = [];
        if (requirements === false) {
            requirementMode.value = null;
            families.push(activityKeys.requirements(actor, planId.value));
        }
        if (recommendations === false) families.push(activityKeys.recommendations(actor, planId.value));
        if (families.length) void evictQueryFamilies(context.queryClient, families);
    });

/**
 * Refresh basic schedule/participant detail after an advanced command's separately confirmed outcome.
 * Leave recommendation maintenance to its feature-specific lifecycle. Catch following-read
 * failure because the detail owner already presents it and retires denied data; an emitted
 * change callback must not reinterpret the advanced command's confirmed persistence as rejection.
 */
async function advancedChanged(): Promise<void> {
    try {

        // Refresh only the schedule/participant projection. Recommendation
        // maintenance remains with its explicit feature-specific lifecycle.
        await readFresh();
    } catch {

        // The existing detail state presents the failure and retires denied data.
    }
}

/**
 * Close settings immediately and retire only this plan's private editor family through shared safe recovery.
 * Provide the current resource identity so late retirement cannot affect a replacement plan.
 * Loss of settings authority does not itself withdraw independently admitted schedule/
 * participation data; this callback changes no saved grants or feature settings.
 */
async function settingsAccessLost(): Promise<void> {
    settingsOpen.value = false;
    const actor = context.session.value?.context;
    await retireSettingsAccess({resourceId: planId.value, currentResource: () => planId.value,
        families: [activityKeys.editors(actor, planId.value)]});
}

/**
 * Open a slot editor for the supplied civil day and optional current saved slot ID when actions are unblocked.
 * Existing rows need admitted capabilities/token and role catalog; creation instead needs
 * root add-slot admission. Capture only dialog identity, letting its mounted feature owner
 * seed lexical fields; opening performs no slot write or participant assignment.
 */
function openEditor(day: string, id?: string): void {
    if (blocked.value || !data.value?.capabilities) return;

    // Existing rows need their captured comparison data; creation keeps its separate root admission.
    if (id) {
        const slot = data.value.slots.find(candidate => candidate.id === id);
        if (!slot?.capabilities || !slot.editToken || !data.value.allRoles) return;
    } else if (!data.value.capabilities.addSlot) return;
    editor.value = {day, id};
}

/**
 * Save the supplied InlineCell's captured value/token for exactly the named admitted field on its saved slot.
 * Forward a sparse patch through the shared command owner and return confirmed success to
 * the inline draft owner. Sibling draft values are never collected here; server field
 * authority/comparison remain mandatory and unknown delivery is not replayed automatically.
 */
async function patch(slot: ActivitySlotViewContract, field: ActivityInlineField, value: string, token: string): Promise<boolean> {
    return !!await command.run(scope => api.updateSlot(planId.value, slot.id, {[field]: value}, token, scope), true, false,
        {success: 'common.updated'});
}

/**
 * Submit the supplied captured day-order input and comparison token through the existing Activity API command.
 * Include the current bounded-window start when an oversized schedule requires that scope.
 * Shared command/reorder owners retain validation, recovery and actual persistence; this
 * adapter does not move DOM rows optimistically or manufacture another order baseline.
 */
async function reorder(order: ActivityOrderInputContract['order'], token: string): Promise<unknown> {
    return command.run(scope => api.reorder(planId.value, order, token, scope,
        data.value?.window?.oversized ? data.value.window.startDate : undefined), true, false,
        {success: 'common.orderSaved'});
}

/**
 * Delete the supplied saved slot only while unblocked, currently removable and explicitly confirmed.
 * Keep its initiating row's pending marker through the shared command and release it in
 * finally. Existing server deletion/assignment cleanup remains authoritative; rejection
 * or uncertainty does not remove the slot from local projection optimistically.
 */
async function removeSlot(slot: ActivitySlotViewContract): Promise<void> {

    // Existing controller deletion retains its own assignment cleanup semantics.
    if (!blocked.value && slot.capabilities?.remove && window.confirm(messages.value.t('activity.deleteSlot'))) {
        pendingControl.value = `delete:${slot.id}`;
        try {
            await command.run(scope => api.deleteSlot(planId.value, slot.id, scope), true, false, {success: 'common.removed'});
        } finally { pendingControl.value = null; }
    }
}

/**
 * Dispatch organizer removal for the supplied admitted assignment handle when shared actions are unblocked.
 * Capture that gesture's pending-control identity through its write/read lifecycle and
 * release it in finally, independently of later projected row replacement. Server containment
 * and method authority remain required; this action is separate from self-membership warnings.
 */
async function removeAssignment(id: string): Promise<void> {
    if (blocked.value) return;

    // Assignment identity belongs to this gesture, independently of any row
    // removed or replaced by the command's subsequent saved projection.
    pendingControl.value = `assignment:${id}`;
    try {
        await command.run(scope => api.removeAssignment(planId.value, id, scope), true, false,
            {success: 'common.removed'});
    } finally { pendingControl.value = null; }
}

/**
 * Handle the supplied slot's desired self-membership and optional named role under current page action context.
 * Leaving dispatches its desired-state command directly; joining first reads fresh warnings
 * under captured actor/plan and cancellation fences. Adopt only a current admitted preview,
 * then open warning review or invoke confirmation when none exist. Shared receipts retain
 * uncertainty, and no stale read or capacity presentation alone grants assignment authority.
 */
async function assign(slot: ActivitySlotViewContract, assigned: boolean, role?: string): Promise<void> {
    if (blocked.value || !data.value?.capabilities || data.value.canSelfAssign !== true) return;
    pendingControl.value = `assign:${slot.id}:${role ?? ''}`;
    if (!assigned) {
        try {
            await command.run(scope => api.assign(planId.value, slot.id, {assigned, ...(role ? {role} : {})}, scope), true, false,
                {success: 'common.updated'});
        } finally { pendingControl.value = null; }
        return;
    }

    // Joining needs fresh warning authority; leaving above retains its distinct desired-state command path.
    const scope = context.capture();
    const resource = planId.value;
    previewAbort?.abort();
    const controller = new AbortController();
    previewAbort = controller;
    previewPending.value = true;
    try {
        const preview = await api.warnings(resource, slot.id, scope, controller.signal);

        // A canceled/retired read cannot attach warnings or a token to another
        // actor/plan. Cancellation preserves the previous review without a write.
        if (!active || controller.signal.aborted || !context.isCurrent(scope) || resource !== planId.value || denied.value) return;
        review.value = {slotId: slot.id, title: activitySlotLabel(slot, messages.value.t), assigned, role, preview};
        if (preview.warnings.length) reviewOpen.value = true;
        else {
            previewPending.value = false;
            await confirmAssignment();
        }
    } catch (failure) {
        if (active && context.isCurrent(scope) && !controller.signal.aborted)
            command.setError(failure instanceof ApiFailure ? failure : 'state.loadFailed');
    } finally {
        if (previewAbort === controller) previewPending.value = false;
        pendingControl.value = null;
    }
}

/**
 * Submit the current reviewed slot/role intent and its server overlap digest when page context permits confirmation.
 * Require a current capability projection, available self-action context, no blocking warning
 * and shared action admission, then close the visible review before one desired-state command.
 * Server validation/authority remain final; another deliberate Join obtains its own fresh preview.
 */
async function confirmAssignment(): Promise<void> {
    const intent = review.value;
    if (!intent || !data.value?.capabilities || data.value.canSelfAssign !== true || warningBlocked.value || blocked.value) return;

    // Close the visible confirmation gate and capture only its reviewed intent and server overlap evidence.
    reviewOpen.value = false;
    const input = {assigned: intent.assigned, ...(intent.role ? {role: intent.role} : {}),
        ...(intent.preview.overlapConfirmation ? {overlapConfirmation: intent.preview.overlapConfirmation} : {})};
    await command.run(scope => api.assign(planId.value, intent.slotId, input, scope), true, false,
        {success: 'common.updated'});
}
</script>

<template>
    <section class="card bg-dark text-white mb-3" :aria-busy="!!data && list.isFetching.value">
        <EntityHeader
            :resource-id="planId"
            :title="data?.title || messages.t('app.activity')"
            icon="bi-calendar-check"
            :image-version="data?.headerVersion"
            :image-query-key="key"
            :read-image="readHeader"
            :image-enabled="!!data && !denied"
            :parent-url="data?.currentEventUrl"
            :settings-available="settingsAvailable"
            :settings-disabled="blocked"
            @settings="settingsOpen = settingsAvailable"
        >
            <template #actions><RefreshButton v-if="!denied" :state="readAction" @refresh="refresh" /></template>
        </EntityHeader>
        <div class="card-body">
            <CommandFeedback :feedback="command.feedback" />
            <EntityDetailReadState
                :denied="denied"
                :error="list.error.value"
                :has-data="!!data"
                :pending="list.isPending.value"
                :refreshing="list.isFetching.value"
                :last-updated-at="list.data.value ? list.dataUpdatedAt.value : undefined"
                :retry-at="retryAt"
                :skeleton="route.meta.loadingSkeleton"
            />
            <template v-if="data">
                <StatusNotice v-if="data.archived || data.inheritedArchived" kind="info">{{ messages.t('packing.archived') }}</StatusNotice>
                <EntityDescription :description="data.description" separator />
                <ActivityTextFields
                    v-if="data.textFields !== undefined"
                    :key="planId"
                    :plan-id="planId"
                    :fields="data.textFields"
                    :manage="data.capabilities?.manageText === true"
                    :actions-available="!!data.capabilities"
                    :disabled="blocked"
                    :refresh="readFresh"
                />
                <AppTabList v-model="tab" :tabs="tabs" variant="tabs" class="mb-3" />
                <div v-show="tab === 'schedule'" id="tab-schedule" role="tabpanel" aria-labelledby="activity-schedule-tab">
                    <ActivitySchedule
                        :key="planId"
                        :view="data"
                        :disabled="blocked"
                        :pending-control="pendingControl"
                        :patch="patch"
                        :reorder="reorder"
                        @edit="openEditor($event.day, $event.id)"
                        @add="openEditor($event)"
                        @remove="removeSlot"
                        @assign="assign"
                        @remove-assignment="removeAssignment"
                        @roles="roleSlotId = $event.id"
                        @window="windowStart = $event"
                    />
                </div>
                <div v-if="data.participants?.length" v-show="tab === 'participants'" id="tab-participants"
                    role="tabpanel" aria-labelledby="activity-participants-tab">
                    <ActivityParticipants
                        :key="planId + '-participants'"
                        :participants="data.participants"
                        :assignment-mode="data.assignmentMode"
                        :complete-roster="data.counters.participants !== undefined && data.counters.participants !== null"
                        :requirements-available="!data.window?.oversized"
                    />
                </div>

                <!-- Keep admitted advanced workspaces mounted across local tabs.
                Initialize these on page entry; ordinary detail polling must
                never repeat recommendation maintenance or replace their drafts. -->
                <div v-if="rulesVisible" :key="planId + ':rules:' + context.epoch.value" :ref="mountedRules.bind" v-show="tab === 'rules'" id="tab-rules" role="tabpanel" aria-labelledby="activity-rules-tab">
                    <h4 class="mb-3">{{ messages.t('activity.rules') }}</h4>
                    <p class="small text-secondary mb-4">{{ messages.t('activity.rulesDescription') }}</p>
                    <ActivityRequirements v-if="requirementsVisible"
                        :ref="mountedRequirements.bind"
                        :key="planId + ':requirements:' + context.epoch.value"
                        :plan-id="planId" :disabled="blocked" @mode="requirementMode = $event"
                        @changed="advancedChanged" @denied="advancedChanged" />
                    <ActivityRecommendations v-if="recommendationsVisible"
                        :ref="mountedRecommendations.bind"
                        :key="planId + ':recommendations:' + context.epoch.value"
                        :plan-id="planId" :view="data" :assignment-mode="requirementMode ?? data.assignmentMode" :disabled="blocked"
                        @changed="advancedChanged" @denied="advancedChanged" />
                </div>
            </template>
        </div>
    </section>
    <ActivitySettings
        v-if="settingsOpen && !denied && settingsAvailable"
        :key="planId"
        :plan-id="planId"
        :plan-title="data?.title"
        :prepared-access="settingsAccess"
        :prepared-settings="ordinarySettings"
        :metadata-available="data?.capabilities ? !!(data.capabilities.editTitle || data.capabilities.editDescription || data.capabilities.editDates) : undefined"
        @close="settingsOpen = false"
        @saved="refreshSettingsSaved"
        @access-lost="settingsAccessLost"
    />
    <ActivitySlotEditor
        v-if="editor && data"
        :key="planId + ':' + (editor.id ?? editor.day)"
        :plan-id="planId"
        :day="editor.day"
        :slot="editingSlot"
        :all-roles="data.allRoles"
        :role-creation-admission="!!data.capabilities?.roleCreationAdmission"
        :actions-available="!!data.capabilities && (!!editor.id || data.capabilities.addSlot)"
        :disabled="blocked"
        :refresh="readFresh"
        @close="editor = null"
    />
    <ActivityRoleAssignments
        v-if="roleSlot && data"
        :key="roleSlot.id"
        :plan-id="planId"
        :slot="roleSlot"
        :all-roles="data.allRoles"
        :actions-available="data.capabilities !== undefined"
        :refresh="readFresh"
        @close="roleSlotId = null"
    />
    <ActivityWarnings
        :open="reviewOpen"
        :title="review?.title ?? ''"
        :warnings="review?.preview.warnings ?? []"
        :slots="data?.slots ?? []"
        :pending="command.pending.value"
        :blocked="warningBlocked"
        :confirm-visible="warningConfirmVisible"
        :confirm-unavailable-reason="warningConfirmUnavailable"
        @close="reviewOpen = false"
        @confirm="confirmAssignment"
    />
</template>
