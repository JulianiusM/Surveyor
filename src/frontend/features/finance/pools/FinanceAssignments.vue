<script setup lang="ts">

/**
 * Owns the organizer's saved Finance pool membership, factor and exemption editor.
 * The parent supplies the admitted pool and participant roster, active/open state and saved-data refresh.
 * This dialog retains lexical factors and per-person selections independently of other pool drafts,
 * reconciles roster changes by registration identity and submits one assignment command. Its confirmed
 * input baseline survives a failed following read; filtering keeps controls mounted for validity and
 * unfinished input. Server operations retain authority, allocation arithmetic and closed-pool shares/
 * payments; editing these inputs does not itself recalculate or settle anything.
 */


import type {FrontendCloseEmits} from '../../../../types/browser/FrontendComponentTypes';

import type {FinanceAdjustmentsProps, FinanceAssignmentsDraftIdName} from '../../../../types/browser/FrontendFinanceReviewTypes';
import {computed, nextTick, reactive, ref, useId, watch} from 'vue';
import {useActionState, useFrontend} from '../../../app/context';
import {useCommand} from '../../../composables/commands/command';
import {useFinanceApi} from '../api';
import {useFinanceDraft} from './drafts';
import {financeDecimal, protectFinanceNumberFromScroll} from './numbers';
import FinanceEnrollmentFields from './FinanceEnrollmentFields.vue';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import AppDialog from '../../../components/navigation/AppDialog.vue';
import CommandFeedback from '../../../components/feedback/CommandFeedback.vue';
import FormField from '../../../components/forms/FormField.vue';

// Membership, factors and exemptions form one independent saved-input boundary.
// Current totals/shares come from the server and are never rebuilt from this draft.
const props = defineProps<FinanceAdjustmentsProps>();
const emit = defineEmits<FrontendCloseEmits>();
const context = useFrontend();
const {messages} = context;
const api = useFinanceApi(context);
const id = useId();
const search = ref('');
const dirty = ref(false);
const draft = reactive({assignAll: false, isDefault: false, subtractPersonalInvoices: true,
    rows: [] as Array<FinanceAssignmentsDraftIdName>});

// This form's saved input baseline survives a confirmed write whose following
// Query read fails. It contains only form fields, never a second finance projection.
const baseline = ref('');
const command = useCommand(props.refresh, false, {dirty: () => dirty.value, unknownMessage: 'draft.leaveUnknown', recoveryEligible: () => props.active});
useFinanceDraft(() => props.pool.id, () => dirty.value || command.pending.value || command.uncertain.value);
const action = useActionState({eligible: () => props.active, blocked: () => command.action.disabled.value});
const visible = computed(visibleRows);
watch([() => props.pool, () => props.participants], receiveSaved, {immediate: true});

/**
 * Select draft rows whose admitted name/email contains the normalized local search text.
 * Return references to the existing rows, allowing the template to hide rather than unmount unmatched
 * controls. Selection, factors and exemptions remain intact; search neither changes submitted
 * membership nor requests a broader participant projection.
 */
function visibleRows() {

    // Admitted email/name text is data, never a query or permission input.
    const needle = search.value.trim().toLocaleLowerCase();
    return draft.rows.filter(row => `${row.name} ${row.email ?? ''}`.toLocaleLowerCase().includes(needle));
}

/**
 * Receive the parent's admitted pool/roster replacement when no pending or unknown write owns the form.
 * Build the latest discard baseline from saved assignment inputs. A clean form adopts it; a dirty
 * form instead reconciles admitted participants while retaining surviving lexical choices. This
 * watch callback makes no persistence or recalculation request.
 */
function receiveSaved(): void {
    if (command.pending.value || command.uncertain.value) return;

    // Record saved input independently of whether surviving controls still own unfinished edits.
    const unfinished = dirty.value;
    const saved = savedDraft();
    baseline.value = JSON.stringify(saved);
    if (!unfinished) Object.assign(draft, saved);
    else synchronizeParticipants();
}

/**
 * Create an editable row for the supplied admitted participant and this pool's saved assignment.
 * Retain participant identity/display fields, derive current selection from assign-all or explicit
 * assignment and format the saved factor with the existing factor-one default. Missing exemption
 * means false; the row is local form state and does not create a saved assignment.
 */
function participantDraft(person: typeof props.participants[number]) {

    // An absent explicit assignment retains the existing factor-one default.
    // Wire precision does not add trailing zeroes to this clean form;
    // live lexical input is retained separately until this editor releases it.
    const assignment = props.pool.assignments?.find(row => row.registrationId === person.id);
    return {...person, selected: props.pool.assignAll || !!assignment,
        factor: financeDecimal(assignment?.factor ?? '1'), exempt: assignment?.isExempt ?? false};
}

/**
 * Project current admitted pool inputs and roster into this editor's clean form shape.
 * Copy assign-all, future-enrollment default and invoice deduction settings, then construct each
 * participant's factor/exemption row. This is an input/discard baseline, not a second calculated
 * share projection or a command to enroll participants.
 */
function savedDraft() {

    // Keep actual admitted membership distinct from the checkbox's assign-all
    // projection, and retain disabled per-person values for local reselection.
    return {assignAll: props.pool.assignAll, isDefault: props.pool.isDefault,
        subtractPersonalInvoices: props.pool.settings?.subtractPersonalInvoices ?? true,
        rows: props.participants.map(participantDraft)};
}

/**
 * Reconcile the local row collection with the current admitted participant roster by stable registration ID.
 * Surviving rows retain their edited selection/factor/exemption while current names/contact data
 * replace old display fields. New participants receive ordinary saved defaults and removed
 * participants leave the draft; this reconciliation performs no saved-data write.
 */
function synchronizeParticipants(): void {
    const current = new Map(draft.rows.map(row => [row.id, row]));

    // A removed registration cannot retain a displayed private roster entry;
    // stable IDs keep surviving lexical fields attached to the same person.
    draft.rows = props.participants.map(person => {
        const previous = current.get(person.id);
        return previous ? {...previous, ...person} : participantDraft(person);
    });
}

/**
 * Restore the last serialized confirmed/admitted assignment input baseline into the local draft.
 * Clear this form's dirty marker without fetching data or altering another pool editor. The
 * baseline can be newer than props after confirmed persistence followed by a failed read, so
 * discard preserves that confirmed input rather than returning stale precommand values.
 */
function restoreSaved(): void {
    Object.assign(draft, JSON.parse(baseline.value));
    dirty.value = false;
}

/**
 * Record that a mounted factor or exemption control changed this independent assignment draft.
 * The lexical value already belongs to its row through the component model; this handler only
 * protects unfinished input from clean-form adoption. It neither validates nor persists factors
 * and changes no saved pool membership.
 */
function markDirty(): void { dirty.value = true; }

/**
 * Set the assign-all draft flag from the enrollment control's boolean value and mark the form dirty.
 * Per-person selections remain stored while assign-all projects every row as selected. Switching
 * back exposes those remembered choices; no participant is enrolled and no future-enrollment
 * default changes until this editor's explicit save.
 */
function toggleAll(value: boolean): void {
    draft.assignAll = value;
    dirty.value = true;
}

/**
 * Set the independent future-participant default from the enrollment control's boolean value.
 * Mark this assignment form dirty so an unrelated admitted refresh cannot replace the choice.
 * Current per-person selection and assign-all remain independent; server persistence happens
 * only through this editor's explicit assignment command.
 */
function updateDefault(value: boolean): void { draft.isDefault = value; dirty.value = true; }

/**
 * Retain the enrollment control's invoice-deduction boolean as unfinished local pool input.
 * Mark the assignment draft dirty without changing factor rows or calculated amounts. The
 * choice is included with the next assignment save; existing closed-pool balances and recorded
 * transfers remain owned by the server's separate calculation/settlement operations.
 */
function updateInvoiceDeduction(value: boolean): void { draft.subtractPersonalInvoices = value; dirty.value = true; }

/**
 * Copy the supplied checkbox event's checked value into the supplied local participant row.
 * Mark this assignment form dirty while retaining that row's factor and exemption for later
 * reselection. The native checkbox is a presentation input, not proof of assignment authority
 * and not an immediate saved membership change.
 */
function selectRow(row: typeof draft.rows[number], event: Event): void {
    row.selected = (event.target as HTMLInputElement).checked;
    dirty.value = true;
}

/**
 * Discard this assignment draft only when its current action state permits local interaction.
 * Restore its confirmed/admitted baseline and publish the shared informational receipt. This
 * action submits no assignment command, leaves sibling drafts alone and does not acknowledge
 * a pending or unknown write outside the command owner's admission.
 */
function discard(): void {
    if (!action.isAvailable()) return;
    restoreSaved();
    command.setInformation('finance.unsavedEditsDiscardedTheFormNowShowsItsSaved');
}

/**
 * Handle a captured invalid event from an assignment control hidden by the current search.
 * Prevent the browser's hidden-node focus attempt, clear the search, await Vue's visibility
 * update and ask the same original control to report validity again. Events outside the
 * assignment rows or without an active search retain ordinary native validation behavior.
 */
async function revealInvalid(event: Event): Promise<void> {
    const control = event.target as HTMLInputElement;
    if (!search.value || !control.closest('[data-finance-assignment]')) return;

    // Suppress this hidden-control focus attempt, then use the same validity
    // message once the ordinary search has exposed the original mounted node.
    event.preventDefault(); search.value = '';
    await nextTick(); control.reportValidity();
}

/**
 * Submit one assignment input snapshot after action admission and native form validation.
 * Include only selected/assign-all rows, canonical factor strings, exemptions and the three
 * pool enrollment settings. Shared command handling owns dispatch/uncertainty/refresh; a
 * confirmed result updates this input baseline while retaining local deselected values and
 * reconciling newly admitted participants. No share recalculation or settlement is dispatched.
 */
async function save(event: Event): Promise<void> {
    if (!action.isAvailable() || !(event.target as HTMLFormElement).reportValidity()) return;

    // Capture exactly the admitted form's effective enrollment; unchecked lexical rows are not submitted.
    const selected = draft.rows.filter(row => draft.assignAll || row.selected);
    const input = {assignAll: draft.assignAll, isDefault: draft.isDefault, subtractPersonalInvoices: draft.subtractPersonalInvoices,
        registrations: selected.map(row => row.id), exemptions: selected.filter(row => row.exempt).map(row => row.id),
        participantFactors: Object.fromEntries(selected.map(row => [row.id, financeDecimal(row.factor, 4)]))};

    // This input save leaves a closed pool's saved shares and payments intact.
    const saved = await command.run(scope => api.assignments(props.eventId, props.pool.id, input, scope), true, false,
        {success: props.pool.status === 'CLOSED' ? 'finance.participantsAndFactorsSavedClosed' : 'finance.participantsAndFactorsSaved'});

    // Keep the confirmed submitted controls even when the following read failed.
    // A later authoritative snapshot may update this newly clean form.
    if (saved) {

        // The follow-up read can admit another registration while pending kept
        // the submitted controls fixed. Include it now without losing old input.
        synchronizeParticipants();

        // Deselected factor/exemption fields were not submitted. Preserve their
        // visible local values until dismissal, but discard restores their absent
        // assignment defaults instead of treating those values as persisted.
        baseline.value = JSON.stringify({...draft, rows: draft.rows.map(row => ({...row,
                selected: draft.assignAll || row.selected,
                factor: draft.assignAll || row.selected ? row.factor : '1',
                exempt: (draft.assignAll || row.selected) && row.exempt}))});
        dirty.value = false;
    }
}

/**
 * Request deliberate saved-data reconciliation while this editor is active.
 * Reuse the shared command recovery owner, then adopt/reconcile saved inputs only after it
 * reports a successful admitted read. Failure retains existing draft/baseline and feedback;
 * refresh never replays an assignment command or recalculates pool shares.
 */
async function refresh(): Promise<void> {
    if (props.active && await command.reconcileSafely(props.refresh)) receiveSaved();
}

/**
 * Close this assignment editor only after the shared pending/unknown/dirty departure decision permits it.
 * Acknowledge this command's departure, restore the local saved-input baseline and emit close
 * to the parent. Sibling editors and persisted pool data are unaffected; cancelling the
 * departure decision leaves the mounted draft in place.
 */
function close(): void {
    if (!command.mayLeave()) return;

    // Explicit dismissal releases this draft alone; sibling editors stay mounted.
    command.acknowledge(); restoreSaved(); emit('close');
}
</script>

<template>
    <AppDialog content-class="text-white finance-dialog" :open="open"
        :title="messages.t('finance.poolDialogTitle', {title: messages.t('finance.participantsFactors'), name: pool.name})"
               :pending="command.pending.value || command.recovering.value" @close="close">
        <CommandFeedback :feedback="command.feedback" :part="command.uncertain.value ? 'error' : 'all'" />
        <CommandFeedback :feedback="command.feedback" part="uncertain" :action="{state: command.recoveryAction, label: messages.t('common.refresh')}" @action="refresh" />
        <p v-if="pool.status === 'CLOSED'" class="small text-warning">{{ messages.t('finance.saveYourChangesHereThenPreviewRecalculatePoolExisting') }}</p>
        <form :id="`${id}-form`" data-finance-assignments @submit.prevent="save"
              @invalid.capture="revealInvalid" @wheel.capture.passive="protectFinanceNumberFromScroll">
            <fieldset class="border-0 p-0 m-0" :disabled="action.disabled.value">
                <legend class="visually-hidden">{{ messages.t('finance.participantsFactors') }}</legend>
                <FinanceEnrollmentFields
                    :assign-all="draft.assignAll" :is-default="draft.isDefault" :subtract-personal-invoices="draft.subtractPersonalInvoices"
                    :all-id="`${id}-all`" :default-id="`${id}-default`" :subtract-id="`${id}-subtract`"
                    all-name="assignAll" default-name="isDefault" subtract-name="subtractPersonalInvoices"
                    :all-label="messages.t('finance.assignToAllParticipants')"
                    :default-label="messages.t('finance.defaultForNewParticipants')"
                    :subtract-label="messages.t('finance.deductSubmitterInvoicesFromTheirShare')"
                    @update:assign-all="toggleAll" @update:is-default="updateDefault"
                    @update:subtract-personal-invoices="updateInvoiceDeduction"
                >
                    <p class="small text-secondary mt-2">{{ messages.t('finance.defaultPoolsAutomaticallyIncludeFutureParticipantsEachNewParticipant') }}</p>
                </FinanceEnrollmentFields>
                <div class="border border-secondary-subtle rounded-3 p-3 mb-3">
                    <strong>{{ messages.t('finance.shareFactors') }}</strong>
                    <p class="small mb-1">{{ messages.t('finance.isTheDefaultGivesMoreWeightGivesHalfThe') }}</p>
                    <p class="small text-secondary mb-0">{{ messages.t('finance.factorsApplyToTheParticipantDaysAttendedOrNights') }}</p>
                </div>
                <FormField :id="`${id}-search`" v-model="search" type="search" class="mb-2"
                           :label="messages.t('finance.searchParticipants')" :placeholder="messages.t('finance.filterByNameOrEmail')"
                    :pending="command.pending.value" />
                <div class="pool-participant-list border border-secondary-subtle rounded-3 bg-black">
                    <div v-for="row in draft.rows" v-show="visible.includes(row)" :key="row.id" class="pool-participant-row p-3 border-bottom border-secondary-subtle" :data-finance-assignment="row.id">
                        <div class="form-check mb-0">
                            <input :id="`${id}-registration-${row.id}`" :checked="draft.assignAll || row.selected" class="form-check-input"
                                   type="checkbox" :disabled="draft.assignAll" @change="selectRow(row, $event)" />
                            <label :for="`${id}-registration-${row.id}`" class="form-check-label">
                                <strong class="d-block">{{ row.name }}</strong>
                                <small v-if="row.email" class="text-secondary">{{ row.email }}</small>
                            </label>
                        </div>
                        <FormField :id="`${id}-factor-${row.id}`" v-model="row.factor" :name="null" type="number" lexical-number
                            input-mode="decimal" min="0" max="1000" step="0.0001" required :disabled="!draft.assignAll && !row.selected"
                            class="pool-factor-field" control-class="form-control-sm" label-class="small mb-1"
                            :label="messages.t('finance.shareFactor')" :required-marker="false" :described-by="`${id}-factor-help`"
                            @update:model-value="markDirty"
                            :pending="command.pending.value" />
                        <div class="form-check form-switch mb-0">
                            <input :id="`${id}-exempt-${row.id}`" v-model="row.exempt" class="form-check-input" type="checkbox" :disabled="!draft.assignAll && !row.selected" @change="markDirty" />
                            <label :for="`${id}-exempt-${row.id}`" class="form-check-label">{{ messages.t('finance.exempt') }}</label>
                        </div>
                    </div>
                    <p v-if="!draft.rows.length" class="small text-secondary p-3 mb-0">{{ messages.t('finance.noParticipantsYet') }}</p>
                </div>
                <p :id="`${id}-factor-help`" class="small text-secondary mt-2 mb-0">{{ messages.t('finance.factorsCanBeToWithUpToFourDecimal') }}</p>
            </fieldset>
        </form>
        <template #bodyActions>
            <ActionButton variant="outline-secondary" :state="action" @click="discard">{{ messages.t('finance.discardEdits') }}</ActionButton>
            <ActionButton variant="secondary" :disabled="command.pending.value || command.recovering.value" @click="close">{{ messages.t('common.close') }}</ActionButton>
            <ActionButton :form="`${id}-form`" type="submit" :state="action"
                :pending="command.pending.value"><i class="bi bi-save me-1" aria-hidden="true"></i>{{ messages.t('finance.saveParticipantsFactors') }}</ActionButton>
        </template>
    </AppDialog>
</template>
