<script setup lang="ts">

/**
 * Owns Finance pool creation and the matching saved pool base-settings dialog.
 * The parent supplies admitted Event/pool/participant data and refresh/lifetime admission. The local
 * draft covers description, distribution, rounding and mail defaults; only creation also carries a
 * name, submission state and initial participant enrollment. Independent assignment editing remains
 * in FinanceAssignments. Current saved-input baselines protect dirty and confirmed forms from stale
 * following reads; unknown writes require deliberate inspection and acknowledgement. Backend owners
 * retain validation, authorization, actual pool creation and calculation; this form never calculates shares.
 */


import type {FinancePoolEditorProps, FinancePoolEditorEmits, FinanceSubmissionAccessReview} from '../../../../types/browser/FrontendFinanceReviewTypes';
import {
    fieldAttributes as creationFields,
} from '../../../../../.generated/api/v1/browser/validateFinancePoolCreateInput.mjs';
import {computed, reactive, ref, useId, watch} from 'vue';
import {useActionState, useFrontend} from '../../../app/context';
import {useCommand, useCommandReview} from '../../../composables/commands/command';
import {useFinanceApi} from '../api';
import {useFinanceDraft} from './drafts';
import FinanceEnrollmentFields from './FinanceEnrollmentFields.vue';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import AppDialog from '../../../components/navigation/AppDialog.vue';
import CommandFeedback from '../../../components/feedback/CommandFeedback.vue';
import FormField from '../../../components/forms/FormField.vue';

// Creation and settings share only their matching base fields. Allocation is
// creation input here; its later independent save belongs to FinanceAssignments.
const props = defineProps<FinancePoolEditorProps>();
const emit = defineEmits<FinancePoolEditorEmits>();
const context = useFrontend();
const {messages} = context;
const api = useFinanceApi(context);
const id = useId();
const form = ref<HTMLFormElement | null>(null);
const draft = reactive(initialDraft());
const baseline = ref(JSON.stringify(draft));
const dirty = computed(() => JSON.stringify(draft) !== baseline.value);
const command = useCommand(props.refresh, true, {dirty: () => dirty.value, unknownMessage: 'draft.leaveUnknown',
    recoveryEligible: () => props.active});

/** Unknown delivery needs a deliberate fresh saved-data inspection. The review
 * action acknowledges that ambiguity without replaying creation or settings. */
const {inspected, inspect: inspectSaved, acknowledge} = useCommandReview(command, () => props.refresh(), {
    eligible: () => recovery.isAvailable(), release: resetDraft,
});
useFinanceDraft(() => props.pool?.id, () => dirty.value || command.pending.value || command.uncertain.value);
const action = useActionState({eligible: () => props.active && (!props.pool || !!props.pool.settings),
    blocked: () => command.action.disabled.value});
const recovery = useActionState({eligible: () => props.active, blocked: () => command.recoveryAction.disabled.value,
    pending: () => command.recovering.value});
watch(() => props.pool, updateSavedBaseline);
watch([() => props.participants, command.pending, command.uncertain], synchronizeParticipants);
watch([() => props.eventId, context.epoch, () => context.session.value?.context], resetDraft);

/**
 * Build this dialog's initial form from admitted pool settings or the existing creation defaults.
 * Retain description/distribution/rounding/mail settings, with blank creation name, open status
 * and all admitted registration IDs initially selected. Existing pool names/enrollment are not
 * settings-save fields; constructing this local object creates or recalculates no saved pool.
 */
function initialDraft() {
    const settings = props.pool?.settings;

    // Existing pool names and allocation flags are not part of a settings save.
    return {name: '', status: 'OPEN' as FinanceSubmissionAccessReview['status'], description: props.pool?.description ?? '',
        distribution: settings?.distribution ?? 'TIME_BASED', roundUpShares: settings?.roundUpShares ?? true,
        sendCalculationEmails: settings?.sendCalculationEmails ?? true, assignAll: true, isDefault: false,
        subtractPersonalInvoices: true, registrations: props.participants.map(participant => participant.id)};
}

/**
 * Receive a parent pool replacement only when pending or unknown submission does not own the form.
 * Build the latest admitted discard baseline and adopt it only while the prior form was clean.
 * Dirty lexical fields remain visible independently of sibling saves or refreshes; this
 * watch callback sends no settings command and derives no allocation.
 */
function updateSavedBaseline(): void {
    if (command.pending.value || command.uncertain.value) return;
    const retainDraft = dirty.value;
    const saved = initialDraft();

    // The last admitted source becomes the discard baseline even when a local
    // draft must remain visible. It never replaces pending/unknown submitted work.
    baseline.value = JSON.stringify(saved);
    if (!retainDraft) Object.assign(draft, saved);
}

/**
 * Replace this form with its current admitted/default seed and record that seed as clean input.
 * Clear the shared unknown-result inspection marker because the previous local draft has
 * been released. This reset neither persists settings nor acknowledges another command;
 * callers own when actor replacement, creation completion or explicit review permits release.
 */
function resetDraft(): void { Object.assign(draft, initialDraft()); baseline.value = JSON.stringify(draft); inspected.value = false; }

/**
 * Restore this form's latest confirmed/admitted baseline on discard or accepted dismissal.
 * Creation resets from current defaults and roster; existing settings restore serialized
 * confirmed input, which can be newer than props after failed follow-up delivery. Clear
 * inspection state without fetching data or replacing another independent Finance draft.
 */
function restoreDraft(): void {

    // Creation has no saved pool and retains its independent default/reset
    // lifecycle, including the latest automatically enrolled participant choices.
    if (!props.pool) { resetDraft(); return; }
    Object.assign(draft, JSON.parse(baseline.value));
    inspected.value = false;
}

/**
 * Reconcile creation-only enrollment with the currently admitted roster while no pending/unknown write owns it.
 * Assign-all selects all current IDs; explicit selection retains only surviving IDs. Apply
 * the same retirement rule to the clean comparison baseline so removed registrations cannot
 * remain hidden submitted choices. Existing pool assignment editing stays outside this form.
 */
function synchronizeParticipants(): void {
    if (props.pool || command.pending.value || command.uncertain.value) return;
    const registrations = props.participants.map(participant => participant.id);
    const admitted = new Set(registrations);

    // Pending/unknown submission owns its captured values. Otherwise release
    // retired IDs from both the visible draft and its clean comparison baseline.
    draft.registrations = draft.assignAll ? registrations : draft.registrations.filter(id => admitted.has(id));
    const saved = JSON.parse(baseline.value);
    saved.registrations = saved.assignAll ? registrations : saved.registrations.filter((id: string) => admitted.has(id));
    baseline.value = JSON.stringify(saved);
}

/**
 * Set the creation draft's future-participant default from the enrollment control's boolean value.
 * The structural draft comparison records dirtiness; current participant selection and assign-all
 * remain independent. This callback performs no enrollment or settings save and does not
 * change an existing pool's assignment inputs.
 */
function updateDefault(value: boolean): void {
    draft.isDefault = value;
}

/**
 * Set the creation draft's assign-all choice from the supplied boolean control value.
 * Enabling it selects all currently admitted registration IDs; disabling it leaves that current
 * selection available for explicit editing. The separate future-enrollment default is retained
 * and no saved pool membership changes before explicit creation.
 */
function updateAssignAll(value: boolean): void {
    draft.assignAll = value;

    // Checking All restores the current participant selection without saving
    // anything or changing the independent future-enrollment default.
    if (draft.assignAll) draft.registrations = props.participants.map(participant => participant.id);
}

/**
 * Request dismissal through the shared pending/unknown/dirty departure owner.
 * If departure is allowed, acknowledge any remaining unknown result, restore this form's
 * confirmed/default input and emit parent close. Cancelling departure preserves mounted
 * values; closing never replays creation, recalculates shares or discards a sibling draft.
 */
function close(): void {
    if (!command.mayLeave()) return;
    if (command.uncertain.value) command.acknowledge();

    // Accepted departure releases this form to its own confirmed/default baseline.
    restoreDraft();
    emit('close');
}

/**
 * Validate and capture this dialog's fields, then dispatch either existing-pool settings or new-pool creation.
 * Creation alone includes name/status/enrollment; both modes use the shared settings fields.
 * Confirmed settings adopt submitted input even after failed following reads; confirmed
 * creation resets the draft, emits saved and closes. Unknown delivery retains review rather
 * than replaying a write; backend authority and allocation remain outside the component.
 */
async function save(): Promise<void> {
    if (!action.isAvailable() || !form.value?.reportValidity()) return;

    // Base settings belong to both modes; creation-only inputs are captured separately below.
    const settings = {description: draft.description, distribution: draft.distribution,
        roundUpShares: draft.roundUpShares, sendCalculationEmails: draft.sendCalculationEmails};
    const pool = props.pool;
    inspected.value = false;

    // Capture this independent save before disabling its mounted controls.
    const creation = {...settings, name: draft.name, status: draft.status, assignAll: draft.assignAll,
        isDefault: draft.isDefault, subtractPersonalInvoices: draft.subtractPersonalInvoices,
        registrations: [...draft.registrations]};
    const result = await command.run(scope => pool ? api.settings(props.eventId, pool.id, settings, scope)
        : api.createPool(props.eventId, creation, scope), true, true, {success: pool
                ? pool.status === 'CLOSED' ? 'finance.poolSettingsSavedClosed' : 'finance.poolSettingsSaved' : 'finance.poolCreated'});
    if (!result) return;

    // A settings confirmation adopts the submitted values, never a stale read.
    if (pool) baseline.value = JSON.stringify(draft); else resetDraft();
    emit('saved');

    // Creation is complete once its write is confirmed. A failed following GET
    // must not keep a blank creation form open or invite another submission.
    if (!pool) emit('close');
}
</script>

<template>
    <AppDialog content-class="text-white finance-dialog" :open="open"
        :title="pool ? messages.t('finance.poolDialogTitle', {title: messages.t('finance.poolSettings'), name: pool.name}) : messages.t('finance.createANewPool')"
        :pending="command.pending.value || command.recovering.value" @close="close">

        <!-- The shared dialog keeps this receipt renderer mounted across Close,
             moving confirmed feedback to the page host without copying it. -->
        <template #feedback>
            <CommandFeedback :feedback="command.feedback" :part="command.uncertain.value ? 'error' : 'all'" />
        </template>
        <CommandFeedback :feedback="command.feedback" part="uncertain"
            :action="{state: recovery, label: messages.t('common.refresh')}" @action="inspectSaved">
            <template #uncertainActions>

                <!-- Acknowledgement changes local review only. Another saved
                     read blocks it without assigning that read's pending focus. -->
                <ActionButton v-if="inspected" variant="outline-warning" :disabled="recovery.disabled.value" @click="acknowledge">
                    {{ messages.t('draft.review') }}
                </ActionButton>
            </template>
        </CommandFeedback>
        <div v-if="inspected && command.uncertain.value" class="border border-secondary-subtle rounded-3 p-3 mb-3">
            <template v-if="pool">
                <strong>{{ pool.name }}</strong>
                <p class="mb-0">{{ pool.description }}</p>
                <p class="mb-0">{{ messages.t('finance.shareDistributionMode') }}: {{ messages.t(pool.settings?.distribution === 'EQUAL'
                    ? 'finance.distributeAmongParticipants' : pool.settings?.distribution === 'NIGHTS'
                        ? 'finance.distributeAmongNightsStayed' : 'finance.distributeAmongDaysAttended') }}</p>
                <p class="mb-0">{{ messages.t('finance.roundBaseSharesUp') }}: {{ messages.t(pool.settings?.roundUpShares ? 'common.yes' : 'common.no') }}</p>
                <p class="mb-0">{{ messages.t('finance.sendCalculationEmailsAutomatically') }}: {{ messages.t(pool.settings?.sendCalculationEmails ? 'common.yes' : 'common.no') }}</p>
            </template>
            <template v-else>
                <p class="fw-semibold">{{ messages.t('finance.invoicePools') }}</p>
                <ul class="mb-0"><li v-for="savedPool in pools ?? []" :key="savedPool.id">{{ savedPool.name }} — {{ savedPool.description }}</li></ul>
            </template>
        </div>
        <form ref="form" :id="`${id}-form`" @submit.prevent="save" data-finance-pool-editor>
            <fieldset class="border-0 p-0 m-0" :disabled="action.disabled.value">
                <p v-if="pool?.status === 'CLOSED'" class="small text-warning">{{ messages.t('finance.saveYourChangesHereThenPreviewRecalculatePoolExisting') }}</p>
                <div class="row g-3">
                    <template v-if="!pool">
                        <FormField :id="`${id}-name`" v-model="draft.name" class="col-12" name="name"
                            :label="messages.t('finance.poolName2')" required :required-marker="false" :max-length="creationFields.name.maxLength"
                            :pending="command.pending.value" />
                        <FormField :id="`${id}-status`" class="col-12" :label="messages.t('finance.poolSubmissionState')">
                            <template #control>
                                <select :id="`${id}-status`" v-model="draft.status" name="status" class="form-select text-bg-dark" required>
                                    <option value="OPEN">{{ messages.t('finance.openForInvoices') }}</option>
                                    <option value="ORGANIZER_ONLY">{{ messages.t('finance.organizerInvoicesOnly') }}</option>
                                </select>
                            </template>
                            <p class="text-secondary small mt-2 mb-0">{{ messages.t('finance.poolSubmissionStateHelp') }}</p>
                        </FormField>
                    </template>

                    <!-- One base-settings group serves both dialogs. Creation
                         places allocation beside it, with the same controls and
                         draft ownership retained at every responsive width. -->
                    <div :class="pool ? 'col-12' : 'col-md-8'">
                        <div class="row g-3">
                            <FormField :id="`${id}-distribution`" class="col-md-6" :label="messages.t('finance.shareDistributionMode')">
                                <template #control>
                                    <select :id="`${id}-distribution`" v-model="draft.distribution" name="distribution" class="form-select text-bg-dark" required>
                                        <option value="TIME_BASED">{{ messages.t('finance.distributeAmongDaysAttended') }}</option>
                                        <option value="NIGHTS">{{ messages.t('finance.distributeAmongNightsStayed') }}</option>
                                        <option value="EQUAL">{{ messages.t('finance.distributeAmongParticipants') }}</option>
                                    </select>
                                </template>
                            </FormField>
                            <FormField :id="`${id}-description`" v-model="draft.description" class="col-md-6" name="description"
                                :label="messages.t('finance.description')"
                                :pending="command.pending.value" />
                            <div class="col-12">
                                <div class="form-check form-switch">
                                    <input :id="`${id}-rounding`" v-model="draft.roundUpShares" type="checkbox" name="roundUpShares" class="form-check-input" />
                                    <label class="form-check-label" :for="`${id}-rounding`">{{ messages.t('finance.roundBaseSharesUp') }}</label>
                                </div>
                                <p class="text-secondary small mt-2 mb-0">{{ messages.t('finance.selectedRoundEachBaseShareUpToTheNext') }}</p>
                            </div>
                            <div v-if="pool" class="col-12">
                                <div class="form-check form-switch">
                                    <input :id="`${id}-emails`" v-model="draft.sendCalculationEmails" type="checkbox" name="sendCalculationEmails" class="form-check-input" />
                                    <label class="form-check-label" :for="`${id}-emails`">{{ messages.t('finance.sendCalculationEmailsAutomatically') }}</label>
                                </div>
                                <p class="text-secondary small mt-2 mb-0">{{ messages.t('finance.useThisAsTheDefaultWhenClosingOrRecalculating') }}</p>
                            </div>
                        </div>
                    </div>
                    <template v-if="!pool">
                        <div class="col-md-4">
                            <p class="form-label text-secondary">{{ messages.t('finance.allocation') }}</p>
                            <FinanceEnrollmentFields
                                :assign-all="draft.assignAll" :is-default="draft.isDefault" :subtract-personal-invoices="draft.subtractPersonalInvoices"
                                :all-id="`${id}-all`" :default-id="`${id}-default`" :subtract-id="`${id}-subtract`"
                                all-name="assignAll" default-name="isDefault" subtract-name="subtractPersonalInvoices"
                                :all-label="messages.t('finance.assignToAllParticipants')"
                                :default-label="messages.t('finance.makeThisTheDefaultPool')"
                                :subtract-label="messages.t('finance.deductSubmitterInvoicesFromTheirShare')"
                                subtract-class="mt-2"
                                @update:assign-all="updateAssignAll" @update:is-default="updateDefault"
                                @update:subtract-personal-invoices="draft.subtractPersonalInvoices = $event"
                            >
                                <template #afterDefault>
                                    <small class="text-secondary">{{ messages.t('finance.defaultPoolsAutomaticallyIncludeFutureParticipantsWithoutReopeningAssignments') }}</small>
                                </template>
                            </FinanceEnrollmentFields>
                        </div>
                        <div class="col-12">
                            <p class="form-label">{{ messages.t('finance.limitToParticipantsDisabledWhenAssignedToAll') }}</p>
                            <div class="assignments-list border border-secondary-subtle rounded-3 p-2 bg-black text-white">
                                <div v-for="participant in participants" :key="participant.id" class="form-check">
                                    <input :id="`${id}-participant-${participant.id}`" v-model="draft.registrations" :value="participant.id"
                                        type="checkbox" name="registrations" class="form-check-input" :disabled="draft.assignAll" />
                                    <label class="form-check-label" :for="`${id}-participant-${participant.id}`">
                                        {{ participant.email ? messages.t('finance.nameAndEmail', {name: participant.name, email: participant.email}) : participant.name }}
                                    </label>
                                </div>
                                <p v-if="!participants.length" class="text-secondary small mb-0">{{ messages.t('finance.noParticipantsYet') }}</p>
                            </div>
                        </div>
                    </template>
                </div>
            </fieldset>
        </form>
        <template #[pool?'bodyActions':'footer']>
            <ActionButton v-if="pool" variant="outline-secondary" :disabled="command.action.disabled.value" @click="restoreDraft">{{ messages.t('finance.discardEdits') }}</ActionButton>
            <ActionButton variant="secondary" :disabled="command.pending.value || command.recovering.value" @click="close">{{ messages.t(pool ? 'common.close' : 'common.cancel') }}</ActionButton>
            <ActionButton type="submit" :form="`${id}-form`" :state="action"
                :pending="command.pending.value">
                <i class="bi me-1" :class="pool ? 'bi-save' : 'bi-plus-circle'" aria-hidden="true"></i>
                {{ messages.t(pool ? 'finance.savePoolSettings' : 'finance.addPool') }}
            </ActionButton>
        </template>
    </AppDialog>
</template>
