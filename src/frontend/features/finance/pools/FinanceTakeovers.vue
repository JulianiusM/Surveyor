<script setup lang="ts">

/**
 * Owns one payer's current Finance coverage-input chooser for organizers or an admitted participant.
 * Props supply allowed coverage choices, current input groups, audience and pool/action admission.
 * The dialog keeps one beneficiary selection and confirmed baseline, preserving hidden choices during
 * search and requiring a fresh saved read before switching away from a confirmed write whose read
 * failed. Organizer reassignment notices and one-level coverage restrictions explain admitted facts;
 * the server retains validation and authority. Applied closed-pool coverage, balances and recorded
 * transfers remain separate and are not recalculated or settled by saving this input mapping.
 */



import type {FinanceCoverageGroupContract} from '../../../../types/shared/ApiSchemas';
import type {FrontendCloseEmits} from '../../../../types/browser/FrontendComponentTypes';

import type {FinanceTakeoversProps} from '../../../../types/browser/FrontendFinanceReviewTypes';

import {computed, ref, useId, watch} from 'vue';
import {useActionState, useFrontend} from '../../../app/context';
import {useCommand} from '../../../composables/commands/command';
import {useFinanceApi} from '../api';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import AppDialog from '../../../components/navigation/AppDialog.vue';
import CommandFeedback from '../../../components/feedback/CommandFeedback.vue';
import FormField from '../../../components/forms/FormField.vue';
import StatusNotice from '../../../components/feedback/StatusNotice.vue';

// Both audiences share one chooser interaction. The server owns the admitted
// roster and actual authority; personal callers can submit only their own payer.
const props = defineProps<FinanceTakeoversProps>();
const emit = defineEmits<FrontendCloseEmits>();
const context = useFrontend();
const {messages} = context;
const api = useFinanceApi(context);
const id = useId();
const payerId = ref('');
const selected = ref<string[]>([]);
const baseline = ref<string[]>([]);
const search = ref('');

// Keep only the current payer's submitted form baseline. If its confirmed write
// outlived a failed read, changing payer first needs authoritative current inputs;
// this form never maintains a parallel map of coverage/reassignment rules.
const savedReadRequired = ref(false);
const dirty = computed(() => selected.value.length !== baseline.value.length || selected.value.some(value => !baseline.value.includes(value)));
const choices = computed(() => props.pool.coverageChoices ?? []);
const groups = computed(() => props.pool.currentCoverageGroups ?? []);
const payerCovered = computed(() => groups.value.some(group => group.beneficiaries.some(person => person.id === payerId.value)));
const command = useCommand(props.refresh, false, {dirty: () => dirty.value, unknownMessage: 'draft.leaveUnknown', recoveryEligible: () => props.active});
const action = useActionState({eligible: () => props.active && (props.admin || props.pool.status === 'OPEN') && choices.value.some(person => person.id === payerId.value),
    blocked: () => command.action.disabled.value});
const filtered = computed(filteredChoices);
const summary = computed(coverageSummary);

/**
 * Select admitted beneficiary choices by local normalized name/email search, excluding the current payer.
 * Return existing choice rows without changing the full selected-ID draft; hidden selections
 * remain part of a later save. No roster lookup, authority grant or saved coverage change
 * occurs through this display filter.
 */
function filteredChoices() {

    // Search affects display only; the save captures the full selection.
    const needle = search.value.trim().toLocaleLowerCase();
    return choices.value.filter(person => person.id !== payerId.value && `${person.name} ${person.email ?? ''}`.toLocaleLowerCase().includes(needle));
}

/**
 * Describe the currently selected admitted payer and local beneficiary count in localized plain text.
 * Distinguish no selected payer from a payer covering only themself, including participant
 * views without an editable payer field. This summary does not inspect applied balances,
 * validate coverage eligibility or persist the displayed selection.
 */
function coverageSummary(): string {
    const payer = choices.value.find(person => person.id === payerId.value);
    if (!payer) return messages.value.t('finance.chooseAPayerToManageCoverage');

    // The responsibility summary remains meaningful even for self-only
    // coverage, including the participant view without an editable payer field.
    return selected.value.length ? messages.value.t('finance.payerCoversOthers', {payer: payer.name, count: selected.value.length})
        : messages.value.t('finance.payerCoversSelf', {payer: payer.name});
}
watch([() => props.pool, () => props.registrationId], receiveSaved, {immediate: true});
watch(() => props.open, selectInitialPayer);

/**
 * Receive new admitted coverage input when pending, recovering or unknown command state does not own it.
 * Clear the failed-following-read barrier, then adopt saved choices while clean or update
 * only the discard baseline while dirty. Existing unfinished beneficiary selection remains
 * local; this watch callback requests no write or recalculation.
 */
function receiveSaved(): void {

    // A refresh can update availability and the saved roster, while this
    // payer's unfinished selection remains independently owned until save/close.
    if (command.pending.value || command.recovering.value || command.uncertain.value) return;
    const unfinished = dirty.value;
    savedReadRequired.value = false;
    if (!unfinished) accept();
    else baseline.value = savedSelection();
}

/**
 * Apply an organizer's row-level payer shortcut only when the dialog deliberately opens.
 * Require matching open/initial-payer intent after any necessary saved-input recovery read,
 * then adopt that payer's current input selection. Polling alone cannot switch drafts and
 * failed or retired recovery leaves the original payer/input intact.
 */
async function selectInitialPayer(open: boolean): Promise<void> {
    if (!open || !props.admin || !props.initialPayerId || command.pending.value || command.recovering.value) return;
    const next = props.initialPayerId;
    if (next === payerId.value || !await ensureSavedInputs()) return;

    // Only a deliberate opening adopts the shortcut; polling cannot change it.
    if (props.open && props.initialPayerId === next) { payerId.value = next; accept(); }
}

/**
 * Adopt the selected payer's current admitted input mapping into this form and its clean baseline.
 * Participants use their admitted registration; organizers retain an allowed payer or fall
 * back to the first choice. Clone beneficiary IDs so editing does not mutate query props;
 * applied closed-pool coverage remains outside this input baseline.
 */
function accept(): void {
    if (!props.admin) payerId.value = props.registrationId ?? '';
    else if (!choices.value.some(person => person.id === payerId.value)) payerId.value = choices.value[0]?.id ?? '';

    // Clone the identity list; no query DTO becomes a mutable form model.
    selected.value = savedSelection();
    baseline.value = [...selected.value];
}

/**
 * Read the selected payer's beneficiary IDs from current admitted input groups.
 * Return a newly mapped identity list, or an empty list when no group exists. Empty coverage
 * still represents a selected self-only payer, not a missing actor, and this lookup never
 * uses applied closed-pool shares or performs persistence.
 */
function savedSelection(): string[] {

    // Missing coverage means an empty beneficiary selection, not a missing payer.
    return groups.value.find(group => group.payerId === payerId.value)?.beneficiaries.map(person => person.id) ?? [];
}

/**
 * Satisfy the saved-input read barrier after confirmed persistence whose following delivery failed.
 * When required, use protected shared recovery only while this editor is active; successful
 * current-context delivery clears the barrier and acknowledges its command state. Failure
 * returns false and retains the submitted baseline, with no automatic coverage-write replay.
 */
async function ensureSavedInputs(): Promise<boolean> {
    if (!savedReadRequired.value) return true;
    if (!props.active || !await command.recover(props.refresh)) return false;

    // The protected read blocks simultaneous switches, saves and dismissal.
    // Successful current-context delivery supersedes this submitted baseline.
    savedReadRequired.value = false;
    command.acknowledge();
    return true;
}

/**
 * Handle a deliberate organizer payer-select event while retaining visible/draft identity consistency.
 * Restore the native control to the old payer until departure and any required saved-input
 * read succeed. Then acknowledge that former draft, clear search and adopt the new payer's
 * input; rejected departure or failed recovery leaves the old selection in place.
 */
async function changePayer(event: Event): Promise<void> {
    const control = event.target as HTMLSelectElement;
    const next = control.value;

    // Keep the visible select consistent with its current selection while a
    // required saved-input read waits or fails.
    control.value = payerId.value;
    if (!command.mayLeave() || !await ensureSavedInputs()) return;

    // Explicit departure acknowledges this form's old uncertainty and releases
    // only its former payer selection, without touching other pool editors.
    command.acknowledge(); payerId.value = next; search.value = ''; accept();
}

/**
 * Find the admitted current-input coverage group which names the supplied registration as a beneficiary.
 * Return that existing group or undefined without consulting applied settlement snapshots.
 * Callers use its payer attribution for restrictions/notices; this lookup neither derives
 * financial balances nor changes the input mapping.
 */
function covering(id: string): FinanceCoverageGroupContract | undefined {

    // Query the admitted current inputs, never the applied closed snapshot.
    return groups.value.find(group => group.beneficiaries.some(person => person.id === id));
}

/**
 * Explain why a supplied beneficiary ID is unavailable under admitted one-level coverage facts.
 * Permit cleanup of a covered payer's existing selection, reject new nested coverage and
 * payers already covering others, and prevent participant reassignment of another payer's
 * beneficiary. Organizers retain their admitted reassignment option; server validation remains authoritative.
 */
function blockedReason(personId: string): string | null {

    // Existing legacy coverage can still be cleared from a covered payer. Only
    // new beneficiaries are unavailable; the shared operation permits cleanup.
    if (payerCovered.value && !baseline.value.includes(personId)) return messages.value.t('finance.thisPayerIsAlreadyCoveredBySomeoneElse');
    if (groups.value.some(group => group.payerId === personId && group.beneficiaries.length)) return messages.value.t('finance.alreadyCoversAnotherParticipantClearThatCoverageFirst');

    // Organizers may reassign a covered beneficiary; participants may not.
    const owner = covering(personId);
    if (!props.admin && owner && owner.payerId !== payerId.value) return messages.value.t('finance.coveredByParticipant', {payer: owner.payerName});
    return null;
}

/**
 * Describe an organizer's potential reassignment when the supplied beneficiary belongs to another payer.
 * Use only the existing admitted input group's payer name and return null for participants,
 * uncovered people or the current payer's own group. The notice changes no selection and
 * is not evidence that reassignment has already persisted.
 */
function reassignNotice(personId: string): string | null {
    const owner = covering(personId);
    return props.admin && owner && owner.payerId !== payerId.value
        ? messages.value.t('finance.coveredByParticipantReassign', {payer: owner.payerName}) : null;
}

/**
 * Capture the current payer and full selected beneficiary IDs after action and native-form admission.
 * Send one organizer/personal coverage input command through shared scope/uncertainty handling.
 * Only confirmed persistence advances the selection baseline; a failed following read sets
 * the barrier before another payer can be adopted. Closed saved balances/payments are unchanged.
 */
async function save(event: Event): Promise<void> {
    if (!action.isAvailable() || !(event.target as HTMLFormElement).reportValidity()) return;

    // Capture all selected IDs, including rows hidden by presentation-only search.
    const input = {payerId: payerId.value, beneficiaries: [...selected.value]};

    // Only confirmed persistence adopts this input baseline. Unknown delivery
    // remains locked until an explicit fresh read; it is never automatically replayed.
    const saved = await command.run(scope => api.takeovers(props.eventId, props.pool.id, input, props.admin, scope), true, false,
        {success: props.pool.status === 'CLOSED' ? 'finance.takeoversSavedClosed' : 'finance.takeoversSaved'});

    // A confirmed write is final even when its follow-up read cannot deliver.
    // Do not replace it with the precommand pool still held in props.
    if (saved) {
        baseline.value = [...selected.value];
        savedReadRequired.value = command.outcome.value?.refresh === 'failed';
    }
}

/**
 * Deliberately refresh saved coverage inputs while this dialog is active.
 * Use the stronger saved-input barrier recovery when required, otherwise ordinary shared
 * command reconciliation, then receive the admitted data on success. Failed reads preserve
 * local input and feedback; this action sends no coverage write or calculation command.
 */
async function refresh(): Promise<void> {
    if (!props.active) return;
    const refreshed = savedReadRequired.value ? await ensureSavedInputs() : await command.reconcileSafely(props.refresh);
    if (refreshed) receiveSaved();
}

/**
 * Request dialog departure through the shared command's pending/unknown/dirty decision.
 * On accepted departure acknowledge this command, restore the selected IDs to their latest
 * confirmed/admitted baseline and emit close. Cancelling retains the payer draft; no saved
 * coverage, sibling input or recorded settlement transfer changes.
 */
function close(): void {
    if (!command.mayLeave()) return;

    // Restore the saved projection after the pending/unknown departure guard.
    command.acknowledge(); selected.value = [...baseline.value]; emit('close');
}
</script>

<template>
    <AppDialog content-class="text-white finance-dialog finance-takeover-dialog" :open="open"
               :title="messages.t('finance.poolDialogTitle', {title: messages.t('finance.manageTakeovers2'), name: pool.name})"
               :pending="command.pending.value || command.recovering.value" @close="close">
        <CommandFeedback :feedback="command.feedback" :part="command.uncertain.value ? 'error' : 'all'" />
        <CommandFeedback :feedback="command.feedback" part="uncertain" :action="{state: command.recoveryAction, label: messages.t('common.refresh')}" @action="refresh" />
        <p class="small text-secondary">{{ messages.t('finance.chooseAPayerThenTheParticipantsTheyWillCover') }}</p>
        <StatusNotice kind="info" class="small">
            {{ messages.t(pool.status === 'CLOSED'
                ? 'finance.theseChangesAffectTheNextCalculationRecordedPaymentsStay'
                : 'finance.saveCoverageForOnePayerAtATimeCovered') }}
        </StatusNotice>
        <p v-if="!admin && pool.status !== 'OPEN'" class="small text-warning">{{ messages.t('finance.participantTakeoverChangesAreOnlyAvailableWhileThePool') }}</p>
        <div class="border border-secondary-subtle rounded-3 p-3 mb-3">
            <strong class="d-block">{{ messages.t('finance.selectedCoverage') }}</strong>
            <span class="small text-secondary" role="status">{{ summary }}</span>
        </div>
        <form :id="`${id}-form`" data-finance-takeovers @submit.prevent="save">
            <fieldset class="border-0 p-0 m-0" :disabled="action.disabled.value && !!payerId">
                <legend class="visually-hidden">{{ messages.t('finance.manageTakeovers2') }}</legend>
                <FormField v-if="admin" :id="`${id}-payer`" class="mb-3" :label="messages.t('finance.payer')">
                    <template #control>
                        <select :id="`${id}-payer`" :value="payerId" class="form-select text-bg-dark"
                                :disabled="!active || command.action.disabled.value" @change="changePayer">
                            <option v-for="person in choices" :key="person.id" :value="person.id">{{ person.name }}</option>
                        </select>
                    </template>
                </FormField>
                <p v-if="payerCovered" class="small text-warning">{{ messages.t('finance.thisPayerIsAlreadyCoveredBySomeoneElse') }}</p>
                <FormField :id="`${id}-search`" v-model="search" type="search" class="mb-3" :label="messages.t('finance.searchParticipants')" :placeholder="messages.t('finance.typeToFilter')"
                    :pending="command.pending.value" />
                <div class="list-group list-group-flush border border-secondary-subtle rounded-3">
                    <label v-for="person in filtered" :key="person.id" :for="`${id}-person-${person.id}`"
                        class="list-group-item bg-dark text-white d-flex align-items-start gap-3 py-3" :data-finance-beneficiary="person.id">
                        <input :id="`${id}-person-${person.id}`" v-model="selected" :value="person.id" type="checkbox"
                            class="form-check-input mt-1 flex-shrink-0" :disabled="!!blockedReason(person.id)" />
                        <span>
                            <strong class="d-block">{{ person.name }}</strong>
                            <small v-if="person.email" class="text-secondary d-block">{{ person.email }}</small>
                            <small v-if="blockedReason(person.id) || reassignNotice(person.id)" class="text-warning d-block mt-1">{{ blockedReason(person.id) || reassignNotice(person.id) }}</small>
                        </span>
                    </label>
                </div>
                <p v-if="choices.length < 2" class="small text-secondary mt-2">{{ messages.t('finance.noOtherParticipantsAreAssignedToThisPool') }}</p>
            </fieldset>
        </form>
        <template #footer>
            <ActionButton variant="secondary" :disabled="command.pending.value || command.recovering.value" @click="close">{{ messages.t('common.close') }}</ActionButton>
            <ActionButton :form="`${id}-form`" type="submit" :state="action"
                :pending="command.pending.value"><i class="bi bi-save me-1" aria-hidden="true"></i>{{ messages.t('finance.saveChanges') }}</ActionButton>
        </template>
    </AppDialog>
</template>

<style>

/* Takeover editing reserves the desktop viewport for its coverage picker.
   The shared phone fullscreen rule and body-local scrolling remain its owners. */
@media (min-width: 576px) {
    .finance-takeover-dialog { height: calc(100dvh - 3.5rem); }
}
</style>
