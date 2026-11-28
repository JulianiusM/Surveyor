<script setup lang="ts">

/**
 * Renders organizer placement of a slot's already admitted assignment IDs into its configured Activity roles.
 * Props supply plan/slot, optional full role descriptions, action availability and the owning fresh
 * reader. Null-prototype local/baseline dictionaries preserve arbitrary role names, and background
 * slot reads remove revoked roles/assignees while retaining deliberate valid choices. Empty choices
 * mean no role assignment, not removing slot membership. The existing shared command owns dispatch,
 * actor scope, uncertainty and draft departure; no profile picker or browser actor field can expand
 * the admitted participant set, and only a confirmed save closes the dialog automatically.
 */



import type {ActivitySlotRoleContract} from '../../../../types/shared/ApiSchemas';
import type {FrontendCloseEmits} from '../../../../types/browser/FrontendComponentTypes';

import type {ActivityRoleAssignmentsProps} from '../../../../types/browser/FrontendActivityTypes';

import {computed, reactive, watch} from 'vue';
import {useFrontend} from '../../../app/context';
import {useCommand} from '../../../composables/commands/command';
import {useActivityApi} from '../api';
import {activitySlotLabel} from '../presentation';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import AppDialog from '../../../components/navigation/AppDialog.vue';
import CommandFeedback from '../../../components/feedback/CommandFeedback.vue';

// Organizer role placement uses assignment IDs already admitted for this slot.
// No profile picker or browser actor field can expand the participant set.
const props = withDefaults(defineProps<ActivityRoleAssignmentsProps>(), {actionsAvailable: true});
const emit = defineEmits<FrontendCloseEmits>();
const context = useFrontend();
const {messages} = context;
const api = useActivityApi(context);

// Role titles are data, including names such as constructor or __proto__.
// Null-prototype dictionaries keep every admitted title an ordinary own field.
const selected = reactive<Record<string, string>>(Object.create(null));
for (const role of props.slot.roles) selected[role.name] = role.assignmentId ?? '';
const baseline: Record<string, string> = Object.assign(Object.create(null), selected);
const releasedSelections = new Set<string>();
const command = useCommand(props.refresh, false, {dirty: () => props.slot.roles.some(role => selected[role.name] !== baseline[role.name]), unknownMessage: 'draft.leaveUnknown'});
const roleEditingAvailable = computed(() => props.actionsAvailable && props.slot.capabilities?.manageAssignments === true);
const blocked = computed(() => !roleEditingAvailable.value || command.action.disabled.value);
watch(() => [props.slot.roles, props.slot.assignees], reconcileSelections);

/**
 * Reconcile currently admitted role names and assignment IDs after slot roles/assignees change.
 * Delete removed fields from local/baseline/release tracking, initialize new roles from current saved
 * placement, and clear unavailable IDs without manufacturing user dirtiness. Track source-released
 * selections so restored admitted handles may rebase only those placeholders; deliberate empty
 * or other valid local choices remain untouched. No write, new profile selection or grant is inferred.
 */
function reconcileSelections(): void {
    const roleNames = new Set(props.slot.roles.map(role => role.name));
    const assignees = new Set(props.slot.assignees.map(person => person.assignmentId));

    // Removed fields no longer own a draft or departure warning. New fields
    // begin with the current admitted assignment rather than a hidden old value.
    for (const name of Object.keys(selected)) {
        if (!roleNames.has(name)) {
            delete selected[name];
            delete baseline[name];
            releasedSelections.delete(name);
        }
    }

    for (const role of props.slot.roles) {
        if (!Object.hasOwn(selected, role.name)) selected[role.name] = baseline[role.name] = role.assignmentId ?? '';

        // Releasing an assignee is not an unsaved user edit. Clear it from both
        // representations while keeping any other deliberate choice unchanged.
        if (selected[role.name] && !assignees.has(selected[role.name])) {
            selected[role.name] = '';
            releasedSelections.add(role.name);
        }
        if (baseline[role.name] && !assignees.has(baseline[role.name])) baseline[role.name] = '';

        // Restored handles rebase only a source-released selection. A deliberate
        // empty choice or another still-valid local assignment remains untouched.
        if (releasedSelections.has(role.name) && role.assignmentId && assignees.has(role.assignmentId)) {
            selected[role.name] = baseline[role.name] = role.assignmentId;
            releasedSelections.delete(role.name);
        }
    }
}

/**
 * Request dialog close only after the existing command's shared draft/unknown-result departure decision permits it.
 * Emit close without independently discarding role choices or clearing command status.
 * Pending/recovery and retained uncertainty remain governed by that owner, so a native Cancel
 * affordance cannot silently acknowledge a lost response or bypass unsaved-input review.
 */
function close(): void { if (command.mayLeave()) emit('close'); }

/**
 * Mark the supplied role name as a deliberate current control choice by clearing its source-release placeholder flag.
 * A later admitted refresh must not rebase that explicit empty/alternate selection merely because
 * a previously removed handle returned. The event changes no baseline or saved role assignment
 * and still requires a separate explicit Save through the current command admission.
 */
function selectionChanged(roleName: string): void {
    releasedSelections.delete(roleName);
}

/**
 * Display the optional full role description matching this slot-role ID, falling back to its stable role name.
 * Descriptions are human labels only; submitted assignments continue to use the admitted role name.
 * Missing/empty descriptions preserve that fallback, and no label lookup changes membership,
 * local choices or permission to manage the slot.
 */
function roleLabel(role: ActivitySlotRoleContract): string {
    return props.allRoles?.find(candidate => candidate.id === role.id)?.description || role.name;
}

/**
 * Capture every visible slot-role choice once and submit its role name plus selected assignment ID or null when unassigned.
 * Require the current combined action/capability guard and execute through the existing scoped
 * command with one saved refresh. Preserve input on rejection/unknown delivery; close only for
 * a truthy confirmed result, including a saved write whose follow-up read failed. No optimistic
 * slot membership, participant set or role baseline is changed before server confirmation.
 */
async function save(): Promise<void> {
    if (blocked.value || !props.slot.roles.length) return;

    // Empty choices mean unassigned roles, not removal of the slot membership.
    const assignments = props.slot.roles.map(role => ({role: role.name, assignmentId: selected[role.name] || null}));
    const result = await command.run(scope => api.saveRoleAssignments(props.planId, props.slot.id, {assignments}, scope), true, false,
        {success: 'common.updated'});
    if (result) emit('close');
}
</script>

<template>
    <AppDialog
        :open="true"
        :title="messages.t('activity.manageRolesFor', {slot: activitySlotLabel(slot, messages.t)})"
        :fullscreen-on-small="false"
        :pending="command.pending.value || command.recovering.value"
        @close="close">
        <div id="slotRoleAdminModal">
            <p class="text-secondary small mb-3">{{ messages.t('activity.roleAdminHint') }}</p>
            <form id="slotRoleAdminForm" @submit.prevent="save">
                <div class="table-responsive">
                    <table class="table table-sm table-dark table-bordered mb-0">
                        <thead>
                            <tr>
                                <th class="w-25">{{ messages.t('activity.role') }}</th>
                                <th>{{ messages.t('activity.participant') }}</th>
                            </tr>
                        </thead>
                        <tbody id="slotRoleAdminBody">
                            <tr v-for="role in slot.roles" :key="role.id" :data-role-name="role.name">
                                <td class="align-middle">{{ roleLabel(role) }}</td>
                                <td>
                                    <select
                                        v-model="selected[role.name]"
                                        @change="selectionChanged(role.name)"
                                        class="form-select form-select-sm text-bg-dark"
                                        :disabled="blocked"
                                        :aria-label="role.name"
                                        data-slot-role-admin-select
                                        :data-role-name="role.name">
                                        <option value="">{{ messages.t('activity.none') }}</option>
                                        <option v-for="person in slot.assignees.filter(person => person.assignmentId !== undefined)" :key="person.assignmentId" :value="person.assignmentId">{{ person.name }}</option>
                                    </select>
                                </td>
                            </tr>
                            <tr v-if="!slot.roles.length">
                                <td colspan="2" class="text-center text-secondary pt-3">{{ messages.t('activity.noSlotRoles') }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </form>
            <CommandFeedback :feedback="command.feedback" />
        </div>
        <template #footer>
            <ActionButton type="button" class="btn-sm" variant="outline-secondary" :disabled="command.pending.value" @click="close">{{ messages.t('common.cancel') }}</ActionButton>
            <ActionButton
                v-if="roleEditingAvailable && slot.roles.length"
                id="slotRoleAdminSave"
                type="submit"
                form="slotRoleAdminForm"
                class="btn-sm" variant="primary"
                :pending="command.pending.value"
                :disabled="blocked">
                <i class="bi bi-save me-1" aria-hidden="true"></i>{{ messages.t('activity.saveChanges') }}</ActionButton>
        </template>
    </AppDialog>
</template>
