<script setup lang="ts">

/**
 * Owns Activity's admitted shared plan text cards, inline text edits and title/text creation/edit dialog.
 * Props supply saved fields, capabilities, current action admission and refresh. One deliberate opening
 * captures field values, comparison token and title grant; later reads expose conflicts/grant loss
 * without replacing unfinished input or silently submitting a smaller field set. InlineCell owns its
 * separate text-only draft and review. Shared command handling retains confirmed/unknown receipts,
 * while server owners enforce authority and persistence. Schedule filters, slot assignments and other
 * feature drafts are outside this component's local text editing responsibility.
 */



import type {ActivityTextFieldContract} from '../../../../types/shared/ApiSchemas';
import type {ActivityTextFieldsProps} from '../../../../types/browser/FrontendActivityTypes';

import {fieldAttributes as textFields} from '../../../../../.generated/api/v1/browser/validateActivityTextFieldInput.mjs';
import {computed, ref} from 'vue';
import {useFrontend} from '../../../app/context';
import {useCommand} from '../../../composables/commands/command';
import {useActivityApi} from '../api';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import AppDialog from '../../../components/navigation/AppDialog.vue';
import InlineCell from '../../../components/forms/InlineCell.vue';
import FormField from '../../../components/forms/FormField.vue';
import CommandFeedback from '../../../components/feedback/CommandFeedback.vue';
import StatusNotice from '../../../components/feedback/StatusNotice.vue';

// Shared text is plan data. Its dialog draft survives refreshes independently
// from schedule filters, and only a confirmed save releases its entered values.
const props = withDefaults(defineProps<ActivityTextFieldsProps>(), {actionsAvailable: true});
const context = useFrontend();
const {messages} = context;
const api = useActivityApi(context);
const open = ref(false);
const id = ref<string | null>(null);
const title = ref('');
const text = ref('');
const baseline = ref('');
const editToken = ref('');

// One opening title grant defines this dialog's field set. Losing it must keep
// the draft visible and block a partial text save, as the slot editor does.
const openingTitleAllowed = ref(false);
const openingTextAllowed = ref(false);

// Removal identifies only its initiating saved-row control. Dialog/inline saves
// retain their existing command lifetime and never borrow a delete focus claim.
const removingId = ref<string | null>(null);
const inlineEditors = ref<Record<string, InstanceType<typeof InlineCell> | null>>({});
const current = computed(() => props.fields.find(field => field.id === id.value));
const maySave = computed(() => props.actionsAvailable
    && (id.value ? !!current.value?.editToken && !!current.value.capabilities?.edit : props.manage));
const dirty = computed(() => open.value && JSON.stringify([title.value, text.value]) !== baseline.value);
const conflict = computed(() => !!id.value && !!current.value && current.value.editToken !== editToken.value);
const permissionLost = computed(() => open.value && !!id.value
    && (openingTitleAllowed.value && !current.value?.capabilities?.editTitle
        || openingTextAllowed.value && current.value?.capabilities?.editText === false));
const command = useCommand(props.refresh, false, {dirty: () => dirty.value, unknownMessage: 'draft.leaveUnknown'});
const blocked = computed(() => props.disabled || !props.actionsAvailable || command.action.disabled.value || permissionLost.value);

/**
 * Open the supplied admitted shared field or a new-field draft after current action/capability admission.
 * A saved text-only grant enters its existing InlineCell; title-capable editing captures a
 * separate title/text baseline and comparison token once. New fields require manage admission.
 * Opening performs no persistence and later refreshes cannot replace the captured lexical input.
 */
function edit(field?: ActivityTextFieldContract): void {
    if (blocked.value || (field ? !field.editToken || !field.capabilities?.edit : !props.manage)) return;

    // View-only editors enter the existing textarea directly; managers
    // get the title/text dialog. Both paths use the shared inline draft owner.
    if (field && !field.capabilities?.editTitle) {
        void inlineEditors.value[field.id]?.begin();
        return;
    }

    // Managers capture title authority separately from later background reads;
    // the dialog owns the resulting title/text draft until its existing release.
    id.value = field?.id ?? null;
    title.value = field?.title ?? '';
    text.value = field?.text ?? '';
    editToken.value = field?.editToken ?? '';
    openingTitleAllowed.value = field ? !!field.capabilities?.editTitle : props.manage;
    openingTextAllowed.value = field ? field.capabilities?.editText === true : props.manage;
    baseline.value = JSON.stringify([title.value, text.value]);
    open.value = true;
}

/**
 * Request shared-text dialog dismissal through the command owner's pending/unknown/dirty decision.
 * Only an accepted departure clears the local open flag; a cancelled departure retains the
 * mounted title/text draft and captured token. This handler neither sends a write nor treats
 * a lost command receipt as proof of rollback.
 */
function close(): void { if (command.mayLeave()) open.value = false; }

/**
 * Save the opening dialog's title/text field set only while admission, retained grants and comparison allow it.
 * Existing fields send a sparse patch with the captured token; new fields use the separate
 * creation operation and unknown-result review requirement. Confirmed persistence closes the
 * dialog even if follow-up read delivery fails; server validation/authority remain mandatory.
 */
async function save(): Promise<void> {
    if (blocked.value || !maySave.value || conflict.value) return;

    // Retain the opening field set: grant loss blocks save before a title draft can be omitted.
    const patch = {...(openingTextAllowed.value ? {text: text.value} : {}),
        ...(openingTitleAllowed.value ? {title: title.value} : {})};

    // Existing fields and new fields use distinct generated operations. A lost
    // creation receipt requires explicit collection review, never automatic replay.
    const result = id.value
        ? await command.run(scope => api.updateTextField(props.planId, id.value!, patch, editToken.value, scope), true, false,
            {success: 'common.updated'})
        : await command.run(scope => api.addTextField(props.planId, {title: title.value, text: text.value}, scope), true, true,
            {success: 'activity.textCreated'});
    if (result) open.value = false;
}

/**
 * Delete the supplied admitted saved field only with its current token/delete capability and explicit confirmation.
 * Capture that row's pending-control identity while the shared command dispatches, then release
 * the focus marker in finally on either result or failure. This operation changes no dialog/
 * inline draft optimistically and never retries unknown deletion automatically.
 */
async function remove(field: ActivityTextFieldContract): Promise<void> {
    const token = field.editToken;
    if (blocked.value || !token || !field.capabilities?.delete || !window.confirm(messages.value.t('activity.deleteTextField'))) return;

    // Associate pending focus with the confirmed saved-row control for this deletion only.
    removingId.value = field.id;
    try {
        await command.run(scope => api.deleteTextField(props.planId, field.id, token, scope), true, false,
            {success: 'common.removed'});
    } finally { removingId.value = null; }
}

/**
 * Save the supplied InlineCell's text value and captured token for its supplied saved field.
 * Reject while this component's action barrier is blocked, otherwise send only the text patch
 * through the same shared update operation. Return confirmed success to InlineCell, which
 * retains its lexical/conflict lifecycle; this path never changes the field title.
 */
async function inline(field: ActivityTextFieldContract, value: string, token: string): Promise<boolean> {
    if (blocked.value) return false;
    return !!await command.run(scope => api.updateTextField(props.planId, field.id, {text: value}, token, scope), true, false,
        {success: 'common.updated'});
}

/**
 * Deliberately reconcile saved shared text through the common command recovery owner.
 * Only a successful admitted read followed by explicit human confirmation acknowledges
 * unknown delivery. Read failure or cancelled confirmation retains the unresolved receipt;
 * inspection never recreates a field or automatically replays a previous write.
 */
async function reviewUnknown(): Promise<void> {
    if (await command.reconcileSafely() && window.confirm(messages.value.t('activity.confirmUnknownReviewed'))) command.acknowledge();
}
</script>

<template>
    <section>
        <div class="d-flex justify-content-between align-items-center mt-3">
            <h5 class="mb-3">
                <i class="bi bi-journal-text me-2" aria-hidden="true"></i>{{ messages.t('activity.sharedTextFields') }}</h5>
            <ActionButton
                v-if="manage"
                id="addTextFieldBtn"
                type="button"
                class="btn-sm" variant="outline-primary"
                :disabled="blocked"
                @click="edit()">
                <i class="bi bi-plus-lg me-1" aria-hidden="true"></i>{{ messages.t('activity.addTextField') }}</ActionButton>
        </div>
        <p v-if="!fields.length" class="text-secondary small mt-2 mb-3">{{ messages.t('activity.noTextFields') }}</p>
        <div v-for="field in fields" :key="field.id" class="card text-bg-dark border border-secondary-subtle mb-3">
            <div class="card-header d-flex justify-content-between align-items-center">
                <strong class="mb-0">{{ field.title }}</strong>
                <div class="frontend-action-row">
                    <ActionButton
                        v-if="field.editToken && field.capabilities?.delete"
                        type="button"
                        class="btn-sm text-field-delete" variant="outline-danger"
                        :pending="command.pending.value && removingId === field.id"
                        :data-text-field-id="field.id"
                        :disabled="blocked"
                        :aria-label="messages.t('packing.deleteItem')"
                        @click="remove(field)">
                        <i class="bi bi-trash" aria-hidden="true"></i>
                    </ActionButton>
                    <ActionButton
                        v-if="field.editToken && field.capabilities?.edit"
                        type="button"
                        class="btn-sm text-field-edit" variant="outline-secondary"
                        :data-text-field-id="field.id"
                        :disabled="blocked"
                        :aria-label="messages.t('activity.editTextField')"
                        @click="edit(field)">
                        <i class="bi bi-pencil" aria-hidden="true"></i>
                    </ActionButton>
                </div>
            </div>
            <div class="card-body pt-2 pb-3">
                <small v-if="field.editToken && field.capabilities?.editText" class="text-info fst-italic fw-light">{{ messages.t('activity.doubleClickEdit') }}</small>
                <InlineCell
                    :ref="element => inlineEditors[field.id] = element as InstanceType<typeof InlineCell>"
                    tag="p"
                    class="text-field-content mb-0 border border-secondary rounded p-2"
                    style="cursor:pointer;white-space:pre-line"
                    :value="field.text"
                    :token="field.editToken"
                    :editable="!!field.editToken && field.capabilities?.editText === true"
                    :disabled="blocked"
                    :label="messages.t('activity.text')"
                    multiline
                    :max-length="textFields.text.maxLength"
                    :read-only="!!id && !openingTextAllowed"
                    :save="(value, token) => inline(field, value, token)">
                    <template v-if="field.text">{{ field.text }}</template>
                    <em v-else class="text-secondary">{{ messages.t('activity.emptyText') }}</em>
                </InlineCell>
            </div>
        </div>
        <AppDialog
            :open="open"
            :title="messages.t(id ? 'activity.editTextField' : 'activity.addTextField')"
            standard
            :fullscreen-on-small="false"
            :pending="command.pending.value || command.recovering.value"
            @close="close">
            <form id="textFieldForm" @submit.prevent="save">
                <FormField
                    id="textFieldTitle"
                    name="title"
                    v-model="title"
                    class="mb-3"
                    :label="messages.t('packing.title')"
                    label-class=""
                    required
                    :required-marker="false"
                    :max-length="textFields.title.maxLength"
                    :read-only="!!id && !current?.capabilities?.editTitle"
                    :disabled="blocked"
                    control-class="form-control-sm"
                    :pending="command.pending.value && !removingId" />
                <FormField
                    id="textFieldText"
                    name="text"
                    v-model="text"
                    :label="messages.t('activity.text')"
                    label-class=""
                    multiline
                    :rows="6"
                    :max-length="textFields.text.maxLength"
                    :disabled="blocked"
                    :pending="command.pending.value && !removingId" />
                <StatusNotice v-if="conflict" kind="warning">
                    <p>{{ messages.t('draft.readConflict') }}</p>
                    <p>{{ current?.title }}<br />{{ current?.text }}</p>
                    <template #actions>
                    <ActionButton
                        type="button"
                        class="btn-sm" variant="outline-warning"
                        :disabled="blocked || !current?.editToken"
                        @click="current?.editToken && (editToken = current.editToken)">{{ messages.t('draft.review') }}</ActionButton>
                    </template>
                </StatusNotice>
                <StatusNotice v-if="permissionLost" kind="warning">{{ messages.t('common.notAllowed') }}</StatusNotice>
            </form>
            <template #footer>
                <ActionButton type="button" class="btn-sm" variant="outline-secondary" :disabled="command.pending.value" @click="close">{{ messages.t('common.cancel') }}</ActionButton>
                <ActionButton
                    type="submit"
                    form="textFieldForm"
                    class="btn-sm" variant="primary"
                    :pending="command.pending.value && !removingId"
                    :disabled="blocked || !maySave || conflict">
                    <i class="bi bi-save me-1" aria-hidden="true"></i>{{ messages.t('common.save') }}</ActionButton>
            </template>

            <!-- One persistent presentation follows the dialog's active host.
                 Closing/opening never duplicates the command receipt or restarts
                 its transient lifetime in a different component instance. -->
            <template #feedback>
                <CommandFeedback
                    :feedback="command.feedback"
                    :creation-review="{required: command.reviewRequired.value, message: 'activity.reviewUnknownItem', state: command.recoveryAction}"
                    @review-creation="reviewUnknown"
                />
            </template>
        </AppDialog>
    </section>
</template>
