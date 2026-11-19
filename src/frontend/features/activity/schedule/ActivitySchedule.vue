<script setup lang="ts">

/**
 * Renders the admitted Activity schedule as dated weekly slot tables and delegates feature commands to its page.
 * Props supply the saved window/slots, counters, requirement progress, capabilities and action callbacks.
 * This component owns All/My/Open visibility, selected window input, active inline-editor accounting
 * and one day-scoped drag gesture. Original InlineCell nodes retain lexical/conflict state through
 * filters and remote empty descriptions; private assignee redaction never becomes vacant capacity.
 * Shared capacity/reorder helpers drive presentation and captured ordering; the page and server retain
 * command scope, current authorization, actual assignments, slot persistence and feature draft lifecycle.
 */



import type {ActivitySlotRoleContract, ActivitySlotViewContract} from '../../../../types/shared/ApiSchemas';
import {listCapacityState} from '../../../../common/lib/listCapacity';
import {actorPrerequisiteLabel} from '../../../../common/localization/permissionLabels';
import type {ActivityScheduleProps, ActivityScheduleEmits} from '../../../../types/browser/FrontendActivityTypes';

import {computed, ref, watch} from 'vue';
import RichMessage from '../../../components/feedback/RichMessage.vue';
import {useFrontend} from '../../../app/context';
import {useListReorder} from '../../../composables/entity/listReorder';
import {activityDateLabel, activityDayLabel} from '../presentation';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import StatusNotice from '../../../components/feedback/StatusNotice.vue';
import EntityAssignees from '../../../components/entity/EntityAssignees.vue';
import InlineCell from '../../../components/forms/InlineCell.vue';

// The schedule owns only its All/My/Open view and a captured drag gesture.
// Commands, current authority and feature drafts remain with the containing page.
const props = defineProps<ActivityScheduleProps>();
const emit = defineEmits<ActivityScheduleEmits>();
const context = useFrontend();
const {messages} = context;
const filter = ref('all');
const draggedDay = ref('');
const editing = ref(0);
const editingDescriptions = ref(new Set<string>());
const weeks = computed(() => props.view.weeks);
const selectedWindow = ref(props.view.window?.startDate ?? props.view.startDate);
const windowBlocked = computed(() => props.disabled || editing.value > 0);
const selfAssignmentUnavailable = computed(() => actorPrerequisiteLabel(props.view.blockedActions?.selfAssign, messages.value.t,
    messages.value.t('activity.registrationRequired')));
watch(() => props.view.window?.startDate, value => { if (value) selectedWindow.value = value; });

/**
 * Select saved slots for the supplied civil day from the parent's already ordered admitted schedule.
 * Preserve source time/position order and return references without applying All/My/Open
 * visibility. Drag order therefore uses the full admitted day, while filters affect rendered
 * visibility only; this helper neither sorts saved data nor requests another calendar window.
 */
function daySlots(day: string): ActivitySlotViewContract[] {
    return props.view.slots.filter(slot => slot.day === day);
}

/**
 * Determine presentation visibility for the supplied admitted slot under All/My/Open selection.
 * My uses the server's self-assigned fact; Open uses shared capacity's established not-full
 * classification. This predicate changes no occupancy or assignment permission, and hidden
 * rows remain mounted so active inline lexical input survives filter changes.
 */
function shown(slot: ActivitySlotViewContract): boolean {
    return filter.value === 'all'
        || (filter.value === 'mine' && slot.selfAssigned)
        || (filter.value === 'open' && !listCapacityState(slot.assignedCount, slot.maxAssignees).full);
}

/**
 * Determine whether the supplied slot may display the existing self-join action.
 * Require an admitted action or its exact actor blocker, and check ordinary capacity or permitted overfill.
 * A missing prerequisite leaves the displayed control disabled. The page/server still owns validation and persistence.
 */
function mayJoin(slot: ActivitySlotViewContract): boolean {
    return (props.view.canSelfAssign === true || !!selfAssignmentUnavailable.value)
        && (props.view.allowOverfillAfterFull || !listCapacityState(slot.assignedCount, slot.maxAssignees).full);
}

/**
 * Resolve an admitted slot role's visible add-on label from the optional full role catalog.
 * Prefer the shared definition's nonempty description, otherwise retain the slot role's name.
 * This presentation fallback performs no private lookup, creates no role and does not change
 * role occupancy or the identity used by assignment commands.
 */
function roleLabel(role: ActivitySlotRoleContract): string {
    return props.view.allRoles?.find(candidate => candidate.id === role.id)?.description || role.name;
}

/**
 * Determine whether a supplied saved slot displays the dialog pencil from its current token and capabilities.
 * Require metadata or description editing; title/capacity-only grants retain their separate
 * inline controls. This display predicate grants no write authority and does not seed or
 * replace the slot dialog's captured draft.
 */
function canEdit(slot: ActivitySlotViewContract): boolean {
    return !!slot.editToken && !!(slot.capabilities?.editMeta || slot.capabilities?.editDescription);
}

/**
 * Account for one inline editor entering or leaving edit mode from its supplied active flag.
 * Update the local active count and relay the same event to the owning page. The count
 * blocks window changes and reorder while retained drafts exist; it stores no lexical value,
 * comparison token or command receipt.
 */
function editChanged(active: boolean): void { editing.value += active ? 1 : -1; emit('editing', active); }

/**
 * Track whether the supplied slot's description InlineCell currently owns an active edit.
 * Keep its node mounted even when a fresh saved description becomes empty, then share
 * ordinary edit-count/page notification. The set contains IDs only; InlineCell remains the
 * sole lexical value and conflict-review owner.
 */
function descriptionEditingChanged(id: string, active: boolean): void {
    if (active) editingDescriptions.value.add(id);
    else editingDescriptions.value.delete(id);
    editChanged(active);
}
const drag = useListReorder({available: () => !!props.view.orderToken && !!props.view.capabilities?.reorderSlots && !props.disabled && !editing.value,
    ids: () => daySlots(draggedDay.value).map(slot => slot.id), token: () => props.view.orderToken,

    /**
     * Translate the shared reorder owner's captured slot ID order into sequential slot/position input.
     * Pass that input with the captured comparison token to the parent's reorder callback.
     * The shared gesture owner controls admission/recovery; this adapter neither creates a
     * second optimistic slot store nor changes another day's order.
     */
    submit: (ids, token) => props.reorder(ids.map((slotId, position) => ({slotId, position})), token)});

/**
 * Capture the supplied slot's day and delegate the supplied native drag-start event to shared reorder.
 * The shared owner checks availability and retains IDs/token for the gesture; capturing
 * a day alone grants no reorder authority. This handler persists nothing and changes no
 * slot's civil day or selected calendar window.
 */
function begin(slot: ActivitySlotViewContract, event: DragEvent): void { draggedDay.value = slot.day; drag.begin(slot.id, event); }

/**
 * Handle the supplied saved slot/native drop event only within the gesture's captured civil day.
 * Same-day drops delegate to shared reorder's captured token/order command path; cross-day
 * drops reset the gesture instead of moving a slot between dates. This component neither
 * retries unknown writes nor mutates the saved schedule optimistically.
 */
function drop(slot: ActivitySlotViewContract, event: DragEvent): void {

    // Reordering is day-local; cross-day pointer movement must release the gesture rather than rewrite dates.
    if (slot.day === draggedDay.value) void drag.drop(slot.id, event);
    else drag.reset();
}
</script>

<template>

    <!-- Only a deliberate admitted window read replaces the visible schedule.
         Active inline drafts keep their current rows and block window changes. -->
    <form v-if="view.window?.oversized" class="frontend-action-row mb-3" @submit.prevent="!windowBlocked && emit('window', selectedWindow)">
        <label for="activity-window-start">{{ messages.t('activity.windowStart') }}</label>
        <input id="activity-window-start" v-model="selectedWindow" type="date" required
            :min="view.startDate" :max="view.endDate" :disabled="windowBlocked" />
        <ActionButton type="submit" variant="outline-secondary" :disabled="windowBlocked">{{ messages.t('activity.calendarWindow') }}</ActionButton>
        <ActionButton v-if="view.window.previous" type="button" variant="outline-secondary" :disabled="windowBlocked"
            @click="emit('window', view.window!.previous!)">{{ messages.t('activity.previousWindow') }}</ActionButton>
        <ActionButton v-if="view.window.next" type="button" variant="outline-secondary" :disabled="windowBlocked"
            @click="emit('window', view.window!.next!)">{{ messages.t('activity.nextWindow') }}</ActionButton>
        <a v-if="view.capabilities?.exportSchedule" :href="'/activity/' + encodeURIComponent(view.id) + '/export/schedule?windowStart=' + encodeURIComponent(view.window.startDate)"
            target="_blank" rel="noopener">{{ messages.t('activity.exportSchedule') }}</a>
        <span>{{ activityDateLabel(view.window.startDate, context.locale.value) }} – {{ activityDateLabel(view.window.endDate, context.locale.value) }}</span>
    </form>

    <!-- Requirement progress is persistent content. The shared notice owns its
         visual shell without adding transient feedback, dismissal or a live role. -->
    <StatusNotice
        v-if="view.requirementProgress"
        id="my-requirement-progress"
        class="d-flex flex-wrap justify-content-between align-items-center gap-2"
        :kind="view.requirementProgress.requiredShifts === 0 ? 'info' : view.requirementProgress.complete ? 'success' : 'warning'"
        :role="null">
        <span>
            <i
                class="bi me-2"
                :class="view.requirementProgress.requiredShifts === 0 ? 'bi-info-circle' : view.requirementProgress.complete ? 'bi-check-circle-fill' : 'bi-exclamation-circle-fill'"
                aria-hidden="true"></i>
            <RichMessage
                v-if="view.requirementProgress.requiredShifts === 0"
                message="activity.progressFree"
                :parameters="{count: view.requirementProgress.assignedShifts}">
                <template #assigned>
                    <strong class="mx-1">{{ view.requirementProgress.assignedShifts }}</strong>
                </template>
            </RichMessage>
            <RichMessage
                v-else-if="view.requirementProgress.complete"
                message="activity.progressComplete"
                :parameters="{assigned: view.requirementProgress.assignedShifts, required: view.requirementProgress.requiredShifts}">
                <template #done>
                    <strong>{{ messages.t('activity.progressDone') }}</strong>
                </template>
            </RichMessage>
            <RichMessage v-else message="activity.progressIncomplete" :parameters="{}">
                <template #assigned>
                    <strong class="mx-1">{{ messages.t('activity.progressAssignedRequired', {assigned: view.requirementProgress.assignedShifts, required: view.requirementProgress.requiredShifts}) }}</strong>
                </template>
                <template #remaining>
                    <strong class="ms-1">{{ messages.t('activity.progressTakeMore', {remaining: view.requirementProgress.remainingShifts}) }}</strong>
                </template>
            </RichMessage>
        </span>
        <small class="d-none d-md-inline">{{ messages.t('activity.progressHint') }}</small>
    </StatusNotice>
    <StatusNotice v-if="view.canSelfAssign === false" kind="info" class="py-2 px-3" :role="null">
        <i class="bi bi-info-circle me-2" aria-hidden="true"></i>{{ messages.t('activity.registrationHint') }}</StatusNotice>
    <div id="schedule-filter-bar" class="d-flex flex-wrap justify-content-between align-items-center mb-3">
        <div class="btn-group btn-group-sm" role="group" :aria-label="messages.t('activity.slotFilters')">
            <ActionButton
                v-for="option in (['all', 'mine', 'open'] as const)"
                :key="option"
                type="button"
                variant="outline-light"
                :class="{active: filter === option}"
                :data-slot-filter="option"
                @click="filter = option">{{ messages.t(option === 'all' ? 'activity.allSlots' : option === 'mine' ? 'activity.mySlots' : 'activity.openSlots') }}</ActionButton>
        </div>
        <small class="text-secondary mb-0">{{ messages.t('activity.filterHint') }}</small>
        <div v-if="view.capabilities?.exportSchedule" class="frontend-action-row mt-2 mt-sm-0">
            <a class="btn btn-outline-light btn-sm" :href="'/activity/' + view.id + '/export/schedule'" target="_blank">
                <i class="bi bi-printer me-1" aria-hidden="true"></i>{{ messages.t('activity.exportSchedule') }}</a>
        </div>
    </div>
    <div class="d-flex justify-content-between align-items-center mb-3">
        <span v-if="view.counters.participants !== undefined && view.counters.participants !== null" class="fs-6 fw-semibold" data-participant-total>
            <i class="bi bi-people-fill me-1" aria-hidden="true"></i>{{ messages.t('activity.participantsLabel') }}<span class="badge bg-light text-dark ms-1">{{ view.counters.participants }}</span>
        </span>

        <!-- Count every admitted saved slot; All/My/Open only change visibility. -->
        <span class="fs-6 fw-semibold">
            <i class="bi bi-card-checklist me-1" aria-hidden="true"></i>{{ messages.t('activity.slots') }}<span class="badge bg-light text-dark ms-1">{{ view.slots.length }}</span>
            <span class="badge bg-secondary text-white ms-1">
                <i class="bi bi-box-arrow-up-right me-1" aria-hidden="true"></i>{{ messages.t('activity.counterOpen', {count: view.counters.open}) }}</span>
            <span class="badge bg-danger text-white ms-1">
                <i class="bi bi-slash-circle me-1" aria-hidden="true"></i>{{ messages.t('activity.counterEmpty', {count: view.counters.empty}) }}</span>
        </span>
    </div>
    <template v-for="week in weeks" :key="week.start">
        <h4 class="mt-4 mb-2">{{ messages.t('activity.weekOf', {date: week.start}) }}</h4>
        <div class="table-responsive">
            <small v-if="view.capabilities?.reorderSlots" class="text-info fst-italic fw-light">{{ messages.t('activity.editHint') }}</small>
            <table class="table table-dark table-bordered activity-table">
                <thead>
                    <tr>
                        <th v-for="day in week.days" :key="day" class="text-center small" :data-date="day">
                            <span class="day">{{ activityDayLabel(day, context.locale.value) }}</span>
                            <br />
                            <span class="date">{{ activityDateLabel(day, context.locale.value) }}</span>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td v-for="day in week.days" :key="day">
                            <div class="slot-container" :data-date="day">

                                <!-- Bootstrap's d-grid is important; d-none must own
                                hiding rather than an inline display style that loses. -->
                                <div
                                    v-for="slot in daySlots(day)"
                                    :key="slot.id"
                                    class="slot border rounded p-2 mb-2 d-grid gap-1 draggable"
                                    :class="[{'d-none': !shown(slot)}, drag.classes(slot.id)]"
                                    :data-slotid="slot.id"
                                    :data-itemid="slot.id"
                                    :data-day="slot.day"
                                    :data-my="slot.selfAssigned ? '1' : undefined"
                                    :data-open="!listCapacityState(slot.assignedCount, slot.maxAssignees).full ? '1' : undefined"
                                    :draggable="!!view.orderToken && !!view.capabilities?.reorderSlots && !disabled && !editing"
                                    @dragstart="begin(slot, $event)"
                                    @dragend="drag.reset"
                                    @dragover="drag.over(slot.id, $event)"
                                    @dragleave="drag.leave(slot.id, $event)"
                                    @drop="drop(slot, $event)">
                                    <div class="d-flex justify-content-between align-items-start mb-0">
                                        <div class="d-flex flex-grow-1 me-2">
                                            <i v-if="view.capabilities?.reorderSlots" class="bi bi-grip-vertical text-bg-dark me-2" aria-hidden="true"></i>
                                            <div class="d-flex flex-column flex-grow-1">
                                                <InlineCell
                                                    tag="span"
                                                    class="fw-bold text-start"
                                                    :value="slot.title"
                                                    :token="slot.editToken"
                                                    :editable="!!slot.editToken && !!slot.capabilities"
                                                    :write-admission="!!slot.capabilities?.inlineMetadataAdmission && !!slot.capabilities?.editTitle"
                                                    :disabled="disabled"
                                                    :unavailable-reason="actorPrerequisiteLabel(slot.blockedActions?.editTitle, messages.t, messages.t('common.actorPrerequisite.slotOwner'))"
                                                    :label="messages.t('packing.title')"
                                                    :save="(value, token) => patch(slot, 'title', value, token)"
                                                    @editing="editChanged"
                                                    @denied="emit('denied', $event)"
                                                />
                                                <small v-if="slot.startTime || slot.endTime" class="text-info d-flex align-items-center gap-1" data-time-range>
                                                    <i class="bi bi-clock-history" aria-hidden="true"></i>
                                                    <span>{{ slot.startTime?.slice(0, 5) || '??' }} – {{ slot.endTime?.slice(0, 5) || '??' }}</span>
                                                </small>
                                            </div>
                                        </div>
                                        <div class="d-flex align-items-center gap-2">
                                            <span
                                                class="rounded-circle flex-shrink-0"
                                                :class="listCapacityState(slot.assignedCount, slot.maxAssignees).overfilled ? 'bg-danger' : !slot.assignedCount && listCapacityState(slot.assignedCount, slot.maxAssignees).positiveCapacity ? 'bg-warning' : 'bg-success'"
                                                style="width:.7rem;height:.7rem;display:inline-block"
                                                :title="messages.t(listCapacityState(slot.assignedCount, slot.maxAssignees).overfilled ? 'activity.overbooked' : !slot.assignedCount ? 'activity.emptyAssignment' : 'activity.ok')">
                                            </span>
                                            <ActionButton
                                                v-if="canEdit(slot) || slot.blockedActions?.editMeta"
                                                type="button"
                                                class="btn-sm" variant="outline-light"
                                                data-slot-edit
                                                :disabled="disabled"
                                                :unavailable-reason="actorPrerequisiteLabel(slot.blockedActions?.editMeta, messages.t, messages.t('common.actorPrerequisite.slotOwner'))"
                                                :aria-label="messages.t('activity.editSlot')"
                                                @click="emit('edit', slot)">
                                                <i class="bi bi-pencil" aria-hidden="true"></i>
                                            </ActionButton>
                                            <ActionButton
                                                v-if="slot.capabilities?.remove || slot.blockedActions?.remove"
                                                type="button"
                                                class="btn-sm" variant="outline-danger"
                                                data-delete-slot
                                                :pending="pendingControl === 'delete:' + slot.id"
                                                :data-slotid="slot.id"
                                                :disabled="disabled"
                                                :unavailable-reason="actorPrerequisiteLabel(slot.blockedActions?.remove, messages.t, messages.t('common.actorPrerequisite.slotOwner'))"
                                                :aria-label="messages.t('packing.deleteItem')"
                                                @click="emit('remove', slot)">
                                                <i class="bi bi-trash" aria-hidden="true"></i>
                                            </ActionButton>
                                        </div>
                                    </div>
                                    <hr class="m-0" />
                                    <InlineCell
                                        v-if="slot.description || editingDescriptions.has(slot.id)"
                                        tag="small"
                                        class="d-block text-bg-dark"
                                        :value="slot.description"
                                        :token="slot.editToken"
                                        :editable="!!slot.editToken && !!slot.capabilities?.editDescription"
                                        :disabled="disabled"
                                        :unavailable-reason="actorPrerequisiteLabel(slot.blockedActions?.editDescription, messages.t, messages.t('common.actorPrerequisite.slotOwner'))"
                                        :label="messages.t('packing.description')"
                                        :save="(value, token) => patch(slot, 'description', value, token)"
                                        @editing="descriptionEditingChanged(slot.id, $event)"
                                        @denied="emit('denied', $event)"
                                    />
                                    <div v-if="slot.roles.length" class="mt-1">
                                        <div
                                            v-for="role in slot.roles"
                                            :key="role.id"
                                            class="role-assignment d-flex align-items-center gap-2 mt-1"
                                            :data-role-name="role.name"
                                            :data-assignment-id="role.assignmentId">

                                            <!-- Occupancy remains visible without an assignee identity.
                                            A redacted ID never turns an occupied role into Take. -->
                                            <i class="bi bi-person-badge" aria-hidden="true"></i>
                                            <span class="flex-grow-1">{{ role.assignedQty > 0 ? roleLabel(role) + (role.assigneeName !== undefined ? ': ' + (role.assigneeName ?? messages.t('activity.privateAssignee')) : '') : messages.t('activity.noRoleAssignee', {role: roleLabel(role)}) }}</span>
                                            <ActionButton
                                                v-if="role.self && view.canSelfAssign !== undefined"
                                                type="button"
                                                class="btn-sm" variant="outline-warning"
                                                data-action="leave-role"
                                                :pending="pendingControl === 'assign:' + slot.id + ':' + role.name"
                                                :data-role="role.name"
                                                :disabled="disabled"
                                                @click="emit('assign', slot, false, role.name)">{{ messages.t('activity.leave') }}</ActionButton>
                                            <ActionButton
                                                v-else-if="!role.assignedQty && (view.canSelfAssign || selfAssignmentUnavailable) && (slot.selfAssigned || mayJoin(slot))"
                                                type="button"
                                                class="btn-sm" variant="outline-primary"
                                                data-action="take-role"
                                                :pending="pendingControl === 'assign:' + slot.id + ':' + role.name"
                                                :data-role="role.name"
                                                :disabled="disabled"
                                                :unavailable-reason="selfAssignmentUnavailable"
                                                @click="emit('assign', slot, true, role.name)">{{ messages.t('activity.take') }}</ActionButton>
                                        </div>
                                        <ActionButton
                                            v-if="slot.capabilities?.manageAssignments"
                                            type="button"
                                            class="btn-sm mt-1 w-100" variant="outline-light"
                                            data-slot-role-admin
                                            :data-slotid="slot.id"
                                            :disabled="disabled"
                                            @click="emit('roles', slot)">
                                            <i class="bi bi-people-fill me-1" aria-hidden="true"></i>{{ messages.t('activity.manageRoles') }}</ActionButton>
                                    </div>
                                    <div class="mt-2">
                                        <div class="d-flex justify-content-between align-items-center mb-1">
                                            <span class="badge bg-secondary w-100 text-center">
                                                <span data-count>{{ slot.assignedCount }}</span> /&nbsp;<InlineCell
                                                    tag="span"
                                                    data-max
                                                    :value="slot.maxAssignees"
                                                    :token="slot.editToken"
                                                    :editable="!!slot.editToken && !!slot.capabilities"
                                                    :write-admission="!!slot.capabilities?.inlineMetadataAdmission && !!slot.capabilities?.editCapacity"
                                                    :disabled="disabled"
                                                    :unavailable-reason="actorPrerequisiteLabel(slot.blockedActions?.editCapacity, messages.t, messages.t('common.actorPrerequisite.slotOwner'))"
                                                    :label="messages.t('packing.capacity')"
                                                    numeric
                                                    :save="(value, token) => patch(slot, 'maxAssignees', value, token)"
                                                    @editing="editChanged"
                                                    @denied="emit('denied', $event)"
                                                />
                                            </span>
                                        </div>
                                        <EntityAssignees v-if="slot.assignees.length || slot.hiddenParticipantCount" :assignees="slot.assignees"
                                            :hidden-count="slot.hiddenParticipantCount"
                                            :removable="!!slot.capabilities?.manageAssignments" :disabled="!!disabled"
                                            :remove-label="messages.t('packing.removeAssignment')">
                                            <template #remove="{assignmentId}">
                                                <ActionButton
                                                    type="button"
                                                    class="btn-sm ms-1" variant="outline-danger"
                                                    data-owner-remove
                                                    :pending="pendingControl === 'assignment:' + assignmentId"
                                                    :data-assignid="assignmentId"
                                                    :disabled="disabled"
                                                    :aria-label="messages.t('packing.removeAssignment')"
                                                    @click="emit('removeAssignment', assignmentId)">×</ActionButton>
                                            </template>
                                        </EntityAssignees>
                                    </div>
                                    <div v-if="view.canSelfAssign !== undefined || selfAssignmentUnavailable" class="frontend-action-row mt-2">
                                        <ActionButton
                                            v-if="slot.selfAssigned"
                                            type="button"
                                            class="btn-sm flex-grow-1" variant="outline-danger"
                                            data-action="unassign"
                                            :pending="pendingControl === 'assign:' + slot.id + ':'"
                                            :disabled="disabled"
                                            @click="emit('assign', slot, false)">{{ messages.t('activity.leave') }}</ActionButton>
                                        <ActionButton
                                            v-else-if="mayJoin(slot)"
                                            type="button"
                                            class="btn-sm flex-grow-1"
                                            :variant="listCapacityState(slot.assignedCount, slot.maxAssignees).full ? 'outline-warning' : 'outline-success'"
                                            data-action="assign"
                                            :pending="pendingControl === 'assign:' + slot.id + ':'"
                                            :disabled="disabled"
                                            :title="!selfAssignmentUnavailable && listCapacityState(slot.assignedCount, slot.maxAssignees).full ? messages.t('activity.fullHint') : undefined"
                                            :unavailable-reason="selfAssignmentUnavailable"
                                            @click="emit('assign', slot, true)">
                                            <i v-if="listCapacityState(slot.assignedCount, slot.maxAssignees).full" class="bi bi-exclamation-triangle me-1" aria-hidden="true"></i>{{ messages.t(listCapacityState(slot.assignedCount, slot.maxAssignees).full ? 'activity.fullJoin' : 'activity.join') }}</ActionButton>
                                        <span v-else class="badge bg-secondary flex-grow-1 text-center">{{ messages.t(view.canSelfAssign || selfAssignmentUnavailable ? 'packing.full' : 'activity.registrationRequired') }}</span>
                                    </div>
                                </div>
                                <span v-if="!daySlots(day).length" class="badge w-100 text-center">
                                    <i class="bi bi-info-circle me-2" aria-hidden="true"></i>{{ messages.t('activity.noSlots') }}</span>
                            </div>
                        </td>
                    </tr>
                </tbody>
                <tfoot v-if="view.capabilities?.addSlot || view.blockedActions?.addSlot">
                    <tr>
                        <td v-for="day in week.days" :key="day" class="text-center">
                            <ActionButton type="button" class="btn-sm w-100" variant="outline-info" data-add-slot :data-date="day"
                                :disabled="disabled" :unavailable-reason="actorPrerequisiteLabel(view.blockedActions?.addSlot, messages.t)"
                                @click="emit('add', day)">{{ messages.t('activity.addSlot') }}</ActionButton>
                        </td>
                    </tr>
                </tfoot>
            </table>
        </div>
    </template>
</template>
