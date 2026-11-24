<script setup lang="ts">

/**
 * Owns one deliberately opened Activity slot create/edit form and its local plan-role picker.
 * The parent supplies the saved slot/day, admitted role catalog, role-creation admission and refresh.
 * Opening captures lexical metadata, selected role IDs, permitted field set and comparison token;
 * background reads show conflicts/grant loss without replacing input. Losing the private role source
 * releases those selector values and requires explicit saved-row review before role edits resume.
 * Role creation and slot save share command/uncertainty handling while preserving their distinct
 * request and focus lifetimes. Server operations retain authorization, capacity, relationships and
 * persistence; this editor neither assigns participants nor applies recommendations.
 */



import type {ActivitySlotPatchContract} from '../../../../types/shared/ApiSchemas';
import type {FrontendCloseEmits} from '../../../../types/browser/FrontendComponentTypes';

import type {ActivitySlotEditorProps, ActivitySlotDraft} from '../../../../types/browser/FrontendActivityTypes';

import {computed, nextTick, reactive, ref, watch} from 'vue';
import {useFrontend} from '../../../app/context';
import {useCommand} from '../../../composables/commands/command';
import {usePendingFocus} from '../../../composables/presentation/pendingFocus';
import {useActivityApi} from '../api';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import AppDialog from '../../../components/navigation/AppDialog.vue';
import FormField from '../../../components/forms/FormField.vue';
import CommandFeedback from '../../../components/feedback/CommandFeedback.vue';
import StatusNotice from '../../../components/feedback/StatusNotice.vue';

// Mount one editor per deliberate opening. Polling changes current capabilities,
// never the captured values, role selection or comparison baseline behind them.
const props = defineProps<ActivitySlotEditorProps>();
const emit = defineEmits<FrontendCloseEmits>();
const context = useFrontend();
const {messages} = context;
const api = useActivityApi(context);
const draft = reactive<ActivitySlotDraft>({id: props.slot?.id ?? '', day: props.day, title: props.slot?.title ?? '',
    description: props.slot?.description ?? '', startTime: props.slot?.startTime?.slice(0, 5) ?? '',
    endTime: props.slot?.endTime?.slice(0, 5) ?? '', maxAssignees: String(props.slot?.maxAssignees ?? 1), roles: props.slot?.roles.map(role => role.id) ?? []});
const baseline = JSON.stringify(draft);

// Edit metadata describes the opening timebox; changing controls does
// not rewrite this context label. New-slot metadata initially contains only day.
const openingTimeRange = props.slot ? [draft.startTime, draft.endTime].filter(Boolean).join(' – ') : '';
const token = ref(props.slot?.editToken ?? '');
const roleSourceReleased = ref(false);
const search = ref('');

// Role creation and slot Save use the same command owner. Only the control that
// initiated that operation owns pending focus; suggestions retain their field styling.
const creatingRole = ref(false);
const roleInput = ref<HTMLInputElement | null>(null);
const capabilities = computed(() => props.slot?.capabilities ?? {editTitle: !draft.id, editDescription: !draft.id,
    editMeta: !draft.id, editCapacity: !draft.id, editRoles: !draft.id});

// The opening field set belongs to this editor visit. A later grant loss must
// retain its entered values instead of hiding them and saving a partial subset.
const openingCapabilities = {...capabilities.value};
const editableCapabilities = ['editTitle', 'editDescription', 'editMeta', 'editCapacity', 'editRoles'] as const;
const permissionLost = computed(() => Boolean(draft.id)
    && editableCapabilities.some(field => openingCapabilities[field] && !capabilities.value[field]));
const initialFocus = computed(() => capabilities.value.editTitle ? '#slotEditorTitleInput' : capabilities.value.editMeta ? '#slotEditorStartTime'
    : capabilities.value.editCapacity ? '#slotEditorCapacity' : capabilities.value.editDescription ? '#slotEditorDescription' : '#slotEditorRoleInput');
const conflict = computed(() => roleSourceReleased.value || !!draft.id && (!props.slot || props.slot.editToken !== token.value));
const command = useCommand(props.refresh, false, {dirty: () => JSON.stringify(draft) !== baseline, unknownMessage: 'draft.leaveUnknown'});

// Keep captured fields and review available during withdrawal. Only a complete currently admitted form offers Save.
const saveAvailable = computed(() => props.actionsAvailable && !permissionLost.value
    && (!openingCapabilities.editRoles || props.allRoles !== undefined)
    && (!draft.id || (!!props.slot?.capabilities && !!props.slot.editToken)));
const blocked = computed(() => props.disabled || command.action.disabled.value || !saveAvailable.value);

// This search has a separate Enter-to-create operation and deliberately
// sits outside FormField's label/control layout. Register its explicit node with
// the same focus owner without changing suggestions, key handling or draft data.
usePendingFocus({element: roleInput, pending: creatingRole, isAvailable: isRoleInputAvailable});
const suggestions = computed(() => search.value.trim() ? props.allRoles?.filter(role => !draft.roles.includes(role.id)
    && (role.title + ' ' + (role.description ?? '')).toLowerCase().includes(search.value.trim().toLowerCase())).slice(0, 10) ?? [] : []);
watch(() => props.allRoles, releaseRoleSource);

/**
 * Release private role-selector IDs and search text when the supplied admitted role catalog disappears.
 * For an existing slot whose opening field set included roles, mark the source as released
 * so cleared selector values cannot silently become a saved removal. Other lexical slot
 * fields remain mounted, and a present catalog leaves this editor unchanged.
 */
function releaseRoleSource(roles: ActivitySlotEditorProps['allRoles']): void {
    if (roles !== undefined) return;
    roleSourceReleased.value = !!draft.id && openingCapabilities.editRoles;
    draft.roles = [];
    search.value = '';
}

/**
 * Adopt the current saved slot's comparison token after deliberate conflict review and action admission.
 * If the private role selector was released, restore only its current saved role IDs before
 * clearing that marker. Other entered metadata remains local; missing current token or a
 * blocked form prevents review and no slot write occurs.
 */
function reviewSaved(): void {
    if (blocked.value || !props.slot?.editToken) return;

    // Other locally entered fields remain owned by this editor. Only the released
    // role baseline is replaced, together with the comparison explicitly reviewed.
    if (roleSourceReleased.value) draft.roles = props.slot.roles.map(role => role.id);
    roleSourceReleased.value = false;
    token.value = props.slot.editToken;
}

/**
 * Request dismissal of this slot-opening lifetime through the shared command departure owner.
 * Only an accepted pending/unknown/dirty decision emits parent close; cancellation preserves
 * lexical fields and selected roles. Dismissal deletes no slot or plan role and does not
 * replay or infer rollback of any uncertain creation.
 */
function close(): void { if (command.mayLeave()) emit('close'); }

/**
 * Report whether the explicit role-search DOM node may participate in pending-focus restoration.
 * Require completed hydration and this editor's current unblocked state. The focus owner uses
 * this predicate without changing suggestions, selected IDs, server capability grants or
 * command outcomes; false leaves the unavailable control unfocused.
 */
function isRoleInputAvailable(): boolean { return context.hydrated.value && !blocked.value; }

/**
 * Add the supplied admitted suggestion ID to this slot's unsaved role selection when unblocked.
 * Clear the completed search text while retaining all other lexical fields. Suggestions
 * exclude already selected roles; this local choice creates no shared role, persists no
 * slot and grants no participant assignment.
 */
function chooseRole(id: string): void {
    if (blocked.value) return;
    draft.roles.push(id);
    search.value = '';
}

/**
 * Remove the supplied role ID from this slot's local chip selection when the editor is unblocked.
 * Retain all remaining IDs and lexical metadata for later explicit save. Removing a chip
 * neither deletes the shared plan-role definition nor changes any saved slot relationship
 * or participant assignment immediately.
 */
function removeRole(id: string): void {
    if (blocked.value) return;
    draft.roles = draft.roles.filter(role => role !== id);
}

/**
 * Resolve the supplied selected role ID to a title in the currently admitted plan-role catalog.
 * Use the ID itself as the existing fallback when no catalog row is available, without
 * borrowing another role's label or fetching private data. This lookup changes neither the
 * selected-ID draft nor shared plan definitions.
 */
function roleTitle(id: string): string {
    return props.allRoles?.find(role => role.id === id)?.title ?? String(id);
}

/**
 * Handle a completed Enter key in role search, selecting the first suggestion or requesting role creation.
 * Leave IME composition entirely to the input before preventing default submission. A
 * suggestion uses ordinary local selection; absent suggestions invoke the separately guarded
 * creation operation, which may return its promise. No command is replayed by key handling.
 */
function selectRoleOnEnter(event: KeyboardEvent): Promise<void> | void {

    // Check before preventDefault: accepting an IME candidate is not a role action.
    if (event.isComposing) return;
    event.preventDefault();

    const suggestion = suggestions.value[0];
    if (suggestion) chooseRole(suggestion.id);
    else return createRole();
}

/**
 * Create a plan role from trimmed search only when nonempty, unblocked and currently role-editable.
 * Reuse an admitted case-insensitive title match locally; otherwise require separate role-
 * creation admission and dispatch once through shared command handling. After delivery use
 * the refreshed catalog's actual ID for selection, never inventing one from the label;
 * release the initiating pending-focus flag in finally even after failure or uncertainty.
 */
async function createRole(): Promise<void> {
    const name = search.value.trim();
    if (!name || blocked.value || !capabilities.value.editRoles) return;

    // Reuse an admitted definition before considering the independently authorized creation operation.
    const existing = props.allRoles?.find(role => role.title.toLowerCase() === name.toLowerCase());
    if (existing) return chooseRole(existing.id);
    if (!props.roleCreationAdmission) {
        command.setError('activity.roleCreationDenied', 'transient');
        return;
    }

    // Only this role-search operation acquires its pending-focus marker.
    creatingRole.value = true;
    try {
        const result = await command.run(scope => api.createRole(props.planId, name, scope), true, true,
            {success: 'common.added'});

        // Read delivery supplies the persisted ID. Success without that projection
        // stays visibly saved; it never invents a role ID from the search label.
        await nextTick();
        const created = props.allRoles?.find(role => role.title.toLowerCase() === name.toLowerCase());
        if (result && created) chooseRole(created.id);
    } finally { creatingRole.value = false; }
}

/**
 * Capture this opening's admitted slot fields after current barrier and conflict checks.
 * Existing slots send a sparse patch for the opening field set with its captured token;
 * creation sends the complete day/metadata/capacity/roles input using existing conversion
 * rules. Confirmed persistence emits close; unknown creation requires deliberate review,
 * while server owners retain final validation, authority and relationships.
 */
async function save(): Promise<void> {
    if (blocked.value || conflict.value) return;

    // Prepare values from the retained opening form; current grant loss was checked by the barrier above.
    const allow = openingCapabilities;
    const startTime = draft.startTime ? draft.startTime + ':00' : null;
    const endTime = draft.endTime ? draft.endTime + ':00' : null;

    // Sparse updates cannot turn hidden/read-only controls into unintended writes.
    const patch: ActivitySlotPatchContract = {
        ...(allow.editTitle ? {title: draft.title.trim()} : {}), ...(allow.editDescription ? {description: draft.description.trim()} : {}),
        ...(allow.editMeta ? {startTime, endTime} : {}), ...(allow.editCapacity ? {maxAssignees: draft.maxAssignees} : {}),
        ...(allow.editRoles ? {roles: [...draft.roles]} : {}),
    };
    const result = draft.id
        ? await command.run(scope => api.updateSlot(props.planId, draft.id, patch, token.value, scope), true, false,
            {success: 'common.updated'})
        : await command.run(scope => api.addSlot(props.planId, {day: draft.day, title: draft.title.trim(), description: draft.description.trim(),
            startTime, endTime, maxAssignees: Number(draft.maxAssignees) || 1, roles: [...draft.roles]}, scope), true, true,
            {success: 'common.added'});
    if (result) emit('close');
}

/**
 * Inspect current saved data through shared command recovery before acknowledging unknown delivery.
 * Require both a successful admitted read and explicit confirmation that the result was
 * reviewed; otherwise retain the unresolved receipt and local input. This action issues
 * no second role/slot creation and never treats a missing response as nonpersistence.
 */
async function reviewUnknown(): Promise<void> {
    if (await command.reconcileSafely() && window.confirm(messages.value.t('activity.confirmUnknownReviewed'))) command.acknowledge();
}
</script>

<template>
    <AppDialog
        :open="true"
        :title="messages.t(draft.id ? 'activity.editSlot' : 'activity.createSlot')"
        standard
        :fullscreen-on-small="false"
        :pending="command.pending.value || command.recovering.value"
        :initial-focus="initialFocus"
        @close="close">
        <form id="slotEditorForm" @submit.prevent="save">
            <FormField
                v-if="openingCapabilities.editTitle"
                id="slotEditorTitleInput"
                :name="null"
                v-model="draft.title"
                class="mb-3"
                :label="messages.t('packing.title')"
                label-class=""
                required
                :required-marker="false"
                :disabled="blocked"
                control-class="form-control-sm"
                :pending="command.pending.value && !creatingRole" />
            <div v-if="openingCapabilities.editMeta" class="row g-3">
                <FormField
                    id="slotEditorStartTime"
                    :name="null"
                    v-model="draft.startTime"
                    class="col-md-6"
                    type="time"
                    :label="messages.t('activity.startTime')"
                    label-class=""
                    :disabled="blocked"
                    control-class="form-control-sm"
                    :pending="command.pending.value && !creatingRole" />
                <FormField
                    id="slotEditorEndTime"
                    :name="null"
                    v-model="draft.endTime"
                    class="col-md-6"
                    type="time"
                    :label="messages.t('activity.endTime')"
                    label-class=""
                    :disabled="blocked"
                    control-class="form-control-sm"
                    :pending="command.pending.value && !creatingRole" />
            </div>
            <FormField
                v-if="openingCapabilities.editCapacity"
                id="slotEditorCapacity"
                :name="null"
                v-model="draft.maxAssignees"
                class="mb-3"
                type="number"
                lexical-number
                :min="1"
                :label="messages.t('activity.maxParticipants')"
                label-class=""
                :disabled="blocked"
                control-class="form-control-sm"
                :pending="command.pending.value && !creatingRole" />
            <FormField
                v-if="openingCapabilities.editDescription"
                id="slotEditorDescription"
                :name="null"
                v-model="draft.description"
                class="mb-3"
                multiline
                :rows="3"
                :label="messages.t('packing.description')"
                label-class=""
                :disabled="blocked"
                control-class="form-control-sm"
                :pending="command.pending.value && !creatingRole" />
            <div v-if="openingCapabilities.editRoles && allRoles !== undefined" class="mb-3">
                <label class="form-label" for="slotEditorRoleInput">{{ messages.t('activity.slotRoles') }}</label>
                <div id="slotEditorRoleChips" class="border rounded p-2 minh-38">
                    <span v-if="!draft.roles.length" class="text-secondary small">{{ messages.t('activity.noRolesAssigned') }}</span>
                    <span
                        v-for="id in draft.roles"
                        :key="id"
                        class="badge text-bg-secondary me-1 mb-1 d-inline-flex align-items-center gap-1">{{ roleTitle(id) }}
                        <ActionButton
                            type="button"
                            class="btn-sm px-1 py-0" variant="outline-light"
                            :disabled="blocked"
                            :title="messages.t('activity.removeRole')"
                            @click="removeRole(id)">
                            <i class="bi bi-x" aria-hidden="true"></i>
                        </ActionButton>
                    </span>
                </div>
                <div class="input-group input-group-sm mt-2">
                    <span class="input-group-text">
                        <i class="bi bi-search" aria-hidden="true"></i>
                    </span>
                    <input
                        id="slotEditorRoleInput"
                        ref="roleInput"
                        v-model="search"
                        class="form-control form-control-sm text-bg-dark"
                        :placeholder="messages.t('activity.roleSearch')"
                        :disabled="blocked"
                        autocomplete="off"
                        @keydown.enter="selectRoleOnEnter"
                        @keydown.esc.stop.prevent="search = ''"
                    />
                </div>

                <!-- Suggestions remain clickable through blur and close only
                after an explicit selection, cleared search or editor dismissal. -->
                <div v-if="search.trim()" id="slotEditorRoleSuggestions" class="list-group mt-1">
                    <ActionButton
                        v-for="role in suggestions"
                        :key="role.id"
                        type="button"
                        class="list-group-item list-group-item-action d-flex align-items-center justify-content-between text-bg-dark"
                        unstyled
                        :disabled="blocked"
                        @click="chooseRole(role.id)">{{ messages.t('activity.addRole', {name: role.title}) }}<i class="bi bi-plus-circle" aria-hidden="true"></i>
                    </ActionButton>
                    <ActionButton
                        v-if="!suggestions.length"
                        type="button"
                        class="list-group-item list-group-item-action d-flex align-items-center justify-content-between text-bg-dark"
                        unstyled :pending="creatingRole"
                        :disabled="blocked"
                        @click="createRole">{{ messages.t('activity.createRole', {name: search.trim()}) }}<i class="bi bi-magic" aria-hidden="true"></i>
                    </ActionButton>
                </div>
            </div>
            <div class="small text-secondary">
                <span id="slotEditorMeta">{{ messages.t('activity.day', {date: day, time: openingTimeRange ? ` (${openingTimeRange})` : ''}) }}</span>
            </div>
            <StatusNotice v-if="permissionLost" kind="warning">{{ messages.t('common.notAllowed') }}</StatusNotice>
            <StatusNotice v-if="conflict" kind="warning">
                <p>{{ messages.t('draft.readConflict') }}</p>
                <p v-if="slot">{{ slot.title }}<br />{{ slot.description }}<br />{{ slot.startTime }} – {{ slot.endTime }}<br />{{ slot.maxAssignees }}</p>
                <template v-if="slot" #actions>
                    <ActionButton
                        type="button"
                        class="btn-sm" variant="outline-warning"
                        :disabled="blocked"
                        @click="reviewSaved">{{ messages.t('draft.review') }}</ActionButton>
                </template>
            </StatusNotice>
            <CommandFeedback
                :feedback="command.feedback"
                :creation-review="{required: command.reviewRequired.value, message: 'activity.reviewUnknownItem', state: command.recoveryAction}"
                @review-creation="reviewUnknown"
            />
        </form>
        <template #footer>
            <ActionButton type="button" class="btn-sm" variant="outline-secondary" :disabled="command.pending.value" @click="close">{{ messages.t('common.cancel') }}</ActionButton>
            <ActionButton
                v-if="saveAvailable"
                id="slotEditorSave"
                type="submit"
                form="slotEditorForm"
                class="btn-sm" variant="primary"
                :pending="command.pending.value && !creatingRole"
                :disabled="blocked || conflict">{{ messages.t('common.save') }}</ActionButton>
        </template>
    </AppDialog>
</template>
