<script setup lang="ts">

/**
 * Owns the organizer's signed surcharge/rebate form and separate saved-adjustment removal review.
 * The parent supplies admitted Finance pool/participant data and refresh admission. Additive lexical
 * input remains mounted while a captured removal is reviewed; independent command receipts retain
 * confirmed or uncertain outcomes without replaying either write. Eligibility and name presentation
 * use admitted roster facts, while the backend validates authority, amounts and calculation effects.
 * This editor changes saved adjustment inputs, not applied closed-pool shares or recorded transfers;
 * subsequent calculation and settlement retain their separate owners.
 */



import type {FinancePoolContract} from '../../../../types/shared/ApiSchemas';
import type {FrontendCloseEmits} from '../../../../types/browser/FrontendComponentTypes';

import type {FinanceAdjustmentsProps, FinanceAdjustmentRemovalReview} from '../../../../types/browser/FrontendFinanceReviewTypes';

import {
    fieldAttributes as adjustmentFields,
} from '../../../../../.generated/api/v1/browser/validateFinanceAdjustmentInput.mjs';
import {computed, nextTick, reactive, shallowRef, useId} from 'vue';
import {useActionState, useFrontend} from '../../../app/context';
import {useCommand, useCommandReview} from '../../../composables/commands/command';
import {useFinanceApi} from '../api';
import {useFinanceDraft} from './drafts';
import {financeDecimal, protectFinanceNumberFromScroll} from './numbers';
import {financeMoney} from '../presentation/presentation';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import AppDialog from '../../../components/navigation/AppDialog.vue';
import CommandFeedback from '../../../components/feedback/CommandFeedback.vue';
import FormField from '../../../components/forms/FormField.vue';

// The additive adjustment draft and saved removal commands have independent
// receipts. A removal never submits or clears an unfinished adjustment.
const props = defineProps<FinanceAdjustmentsProps>();
const emit = defineEmits<FrontendCloseEmits>();
const context = useFrontend();
const {messages, locale} = context;
const api = useFinanceApi(context);
const id = useId();
const draft = reactive({registrationId: '', amount: '', note: '', subtractFromPool: true});

// The same dialog temporarily reviews one saved-row command. Its additive form
// stays mounted, and the independent removal owner retains delivery/receipts.
const removalReview = shallowRef<FinanceAdjustmentRemovalReview | null>(null);
let removalOpener: HTMLElement | null = null;
const dirty = computed(() => !!draft.registrationId || !!draft.amount || !!draft.note || !draft.subtractFromPool);
const command = useCommand(props.refresh, true, {dirty: () => dirty.value, unknownMessage: 'draft.leaveUnknown', recoveryEligible: () => props.active});
const removal = useCommand(props.refresh, false, {dirty: () => false, unknownMessage: 'draft.leaveUnknown', recoveryEligible: () => props.active});

// Both receipts consume the same saved read; neither can infer which ambiguous
// creation persisted. Acknowledgement releases only the additive lexical draft.
const {inspected, inspectWith, acknowledge} = useCommandReview(command, () => props.refresh(), {
    eligible: () => props.active && command.recoveryAction.isAvailable() && removal.recoveryAction.isAvailable(),
    blocked: () => command.recoveryAction.disabled.value || removal.recoveryAction.disabled.value,
    afterInspect: read => removal.reconcileSafely(read), release: reset,
});
useFinanceDraft(() => props.pool.id, () => dirty.value || command.pending.value || command.uncertain.value || removal.pending.value || removal.uncertain.value);
const action = useActionState({eligible: () => props.active,
    blocked: () => command.action.disabled.value || removal.action.disabled.value || !!removalReview.value});
const removalAction = useActionState({eligible: ownsRemovalReview,
    blocked: () => command.action.disabled.value || removal.action.disabled.value, pending: () => removal.pending.value});
const eligible = computed(() => props.participants.filter(person => props.pool.assignAll || props.pool.assignments?.some(row => row.registrationId === person.id)));

/**
 * Resolve a saved adjustment's registration ID against the currently admitted participant roster.
 * Return its current name or the existing localized identity fallback when that registration
 * is absent. This presentation lookup does not substitute another participant, fetch private
 * roster data or change the saved adjustment's attribution.
 */
function personName(registrationId: string): string {

    // Removed registrations keep their saved identity instead of borrowing a
    // different current participant's name for an old adjustment.
    return props.participants.find(person => person.id === registrationId)?.name ?? messages.value.t('finance.participant', {id: Number(registrationId)});
}

/**
 * Release this dialog's additive registration, amount, note and redistribution draft to empty defaults.
 * Clear its inspected marker because an acknowledged additive review no longer owns those
 * fields. Saved adjustments and the independent removal review/receipt remain untouched;
 * reset itself acknowledges no command and performs no persistence.
 */
function reset(): void { Object.assign(draft, {registrationId: '', amount: '', note: '', subtractFromPool: true}); inspected.value = false; }

/**
 * Discard only the additive lexical form when the combined dialog action state allows interaction.
 * Reset its fields and present the shared discard information. An active removal review or
 * blocked command prevents the action; no saved adjustment is removed, financial command
 * replayed or sibling pool draft changed.
 */
function discard(): void {
    if (!action.isAvailable()) return;
    reset();
    command.setInformation('finance.unsavedEditsDiscardedTheFormNowShowsItsSaved');
}

/**
 * Submit one signed adjustment after native form validity and current action admission.
 * Reject zero with existing feedback, capture canonical decimal input and clear stale inspected
 * state before dispatch. Confirmed creation resets the additive form; unknown delivery retains
 * its input and requires saved-list inspection/acknowledgement, never an automatic retry.
 */
async function save(event: Event): Promise<void> {
    if (!action.isAvailable() || !(event.target as HTMLFormElement).reportValidity()) return;

    // Zero is a valid native number-field value, but cannot create a surcharge
    // or rebate. Explain the rejection through the common feedback owner.
    if (Number(draft.amount) === 0) {
        command.setError('finance.enterAPositiveSurchargeOrANegativeRebateAmount');
        return;
    }

    // Freeze the validated lexical form before the command disables controls or a parent read replaces props.
    const input = {registrationId: draft.registrationId, amount: financeDecimal(draft.amount), note: draft.note, subtractFromPool: draft.subtractFromPool};
    inspected.value = false;

    // A new row has no safe replay identity. Unknown delivery needs an admitted
    // list inspection and human acknowledgement before another creation.
    const saved = await command.run(scope => api.addAdjustment(props.eventId, props.pool.id, input, scope), true, true,
        {success: props.pool.status === 'CLOSED' ? 'finance.adjustmentSavedClosed' : 'finance.adjustmentSaved'});
    if (saved) reset();
}

/**
 * Open removal review for the supplied admitted saved adjustment without submitting the additive form.
 * Capture Event/pool/adjustment IDs, displayed participant and sign plus current context; retain
 * the connected triggering control for later focus restoration. Action admission can reject
 * the intent; opening review changes no saved row and sends no removal command.
 */
function remove(adjustment: NonNullable<FinancePoolContract['surcharges']>[number], event: Event): void {
    if (!action.isAvailable()) return;

    // Capture the operation's identity and visible aria description only. Saved
    // rows remain authoritative in props; no copied list or second draft is made.
    removalReview.value = {eventId: props.eventId, poolId: props.pool.id, adjustmentId: adjustment.id,
        name: personName(adjustment.registrationId), rebate: Number(adjustment.amount) < 0, scope: context.capture()};
    removalOpener = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    void focusRemovalReview();
}

/**
 * Check whether the current captured removal still belongs to this open, active dialog and context.
 * Require matching Event/pool IDs and current actor scope before enabling its confirmation or
 * focusing review controls. This local lifetime predicate grants no server authority and
 * does not determine whether the saved adjustment still exists.
 */
function ownsRemovalReview(): boolean {
    const selected = removalReview.value;
    return !!selected && props.open && props.active && selected.eventId === props.eventId
        && selected.poolId === props.pool.id && context.isCurrent(selected.scope);
}

/**
 * Wait for Vue to render the removal stage, then focus its Cancel control within the existing dialog.
 * Recheck captured review ownership after the asynchronous render so a retired actor/resource
 * cannot move focus into replacement content. Missing controls are harmless; this focus step
 * sends no command and leaves the additive draft mounted.
 */
async function focusRemovalReview(): Promise<void> {
    await nextTick();

    // Waiting for the visible stage must not focus a later actor's dialog.
    if (!ownsRemovalReview()) return;
    document.getElementById(`${id}-cancel-removal`)?.focus({preventScroll: true});
}

/**
 * Cancel the local removal review only when its command is neither pending nor recovering.
 * Release the captured selection, await the form stage and restore its original connected
 * opener only while the same scope remains current and the dialog stays open. Additive input
 * and unknown-removal receipts survive; cancellation is no evidence of rollback.
 */
async function cancelRemoval(): Promise<void> {
    if (removal.pending.value || removal.recovering.value) return;

    // Local cancellation neither leaves the editor nor acknowledges an unknown
    // write. Its existing receipt keeps every command locked until saved review.
    const selected = removalReview.value;
    removalReview.value = null;
    await nextTick();

    // A disappeared row or retired actor has no valid focus target to restore.
    if (props.open && selected && context.isCurrent(selected.scope) && removalOpener?.isConnected)
        removalOpener.focus({preventScroll: true});
    removalOpener = null;
}

/**
 * Dispatch the currently owned reviewed adjustment ID once through the independent removal command.
 * Use its captured Event/pool/row identity and shared command scope, retaining ordinary
 * refresh/uncertainty handling. Only confirmed removal releases that exact review; additive
 * fields and a success receipt remain available even when following saved-data delivery fails.
 */
async function confirmRemoval(): Promise<void> {
    if (!removalAction.isAvailable() || !removalReview.value) return;
    const selected = removalReview.value;
    const saved = await removal.run(scope => api.removeAdjustment(selected.eventId, selected.poolId, selected.adjustmentId, scope),
        true, false, {success: 'finance.adjustmentRemovedClosedPoolsRequireRecalculation'});

    // Confirmation releases only this review. The additive form and the same
    // success/read-warning receipt survive a failed following saved-data read.
    if (saved && removalReview.value === selected) removalReview.value = null;
}

/**
 * Reconcile this active dialog's additive and removal receipts using one deliberately shared saved-data read.
 * Require both recovery actions; an uncertain removal owns the first protected read, then
 * lets the additive command consume the same result. Otherwise additive inspection drives
 * reconciliation. No financial command is replayed and independent draft acknowledgement
 * remains with the shared review action.
 */
async function refresh(): Promise<void> {
    if (!props.active || !command.recoveryAction.isAvailable() || !removal.recoveryAction.isAvailable()) return;

    // Both histories consume one admitted read. Start with the owner whose
    // outcome is unknown so its protected recovery spans the actual GET; a
    // healthy sibling's ordinary reconciliation supplies no pending lease.
    let reading: Promise<void> | undefined;

    /**
     * Lazily start and retain the one parent saved-data refresh promise for this recovery invocation.
     * Both independent command owners consume that same result, including its failure, instead
     * of issuing two competing GETs. This local closure lives only for the current deliberate
     * refresh and neither caches later projections nor retries a write.
     */
    function readSaved(): Promise<void> { return reading ??= props.refresh(); }
    if (removal.uncertain.value) {
        if (await removal.reconcileSafely(readSaved)) {
            removalReview.value = null;
            await command.reconcileSafely(readSaved);
        }
        return;
    }

    await inspectWith(readSaved);
}

/**
 * Handle dialog dismissal according to its current removal-review or additive-form stage.
 * An active review first cancels locally and keeps the form mounted. Otherwise both command
 * owners must permit departure before their acknowledgements, additive reset and parent close
 * emission; a rejected departure retains input and unresolved receipts.
 */
function close(): void {

    // Header, Escape and backdrop cancel only the current review stage. The
    // enclosing unfinished form still owns its later independent Close decision.
    if (removalReview.value) {
        void cancelRemoval();
        return;
    }

    // Leaving the whole form requires both independent command histories to permit departure.
    if (!command.mayLeave() || !removal.mayLeave()) return;

    // Both independently owned receipts must finish or receive acknowledgement.
    command.acknowledge(); removal.acknowledge(); reset(); emit('close');
}
</script>

<template>
    <AppDialog content-class="text-white finance-dialog" :open="open"
        :title="removalReview ? messages.t('finance.confirmInvoiceAction') : messages.t('finance.poolDialogTitle', {title: messages.t('finance.surchargesRebates'), name: pool.name})"
               :pending="command.pending.value || command.recovering.value || removal.pending.value || removal.recovering.value" @close="close">
        <template #feedback>

            <!-- Feedback instances remain mounted when the body changes review stage. -->
            <CommandFeedback :feedback="command.feedback" :part="command.uncertain.value ? 'error' : 'all'" />
            <CommandFeedback :feedback="command.feedback" part="uncertain" :action="{state: command.recoveryAction, label: messages.t('common.refresh')}" @action="refresh">
                <template #uncertainActions>
                    <ActionButton v-if="inspected" variant="outline-warning"
                        :disabled="command.recoveryAction.disabled.value || removal.recoveryAction.disabled.value" @click="acknowledge">
                        {{ messages.t('finance.reviewedAdjustments') }}
                    </ActionButton>
                </template>
            </CommandFeedback>
            <CommandFeedback :feedback="removal.feedback" :part="removal.uncertain.value ? 'error' : 'all'" />
            <CommandFeedback :feedback="removal.feedback" part="uncertain" :action="{state: removal.recoveryAction, label: messages.t('common.refresh')}" @action="refresh" />
        </template>
        <div v-if="removalReview" data-finance-removal-review>
            <p class="fw-semibold">{{ messages.t('finance.removeAdjustment') }}</p>
            <p>{{ messages.t('finance.removeFor', {kind: messages.t(removalReview.rebate ? 'finance.rebate' : 'finance.surcharge'), name: removalReview.name}) }}</p>
        </div>

        <!-- Hiding this stage retains the exact saved rows, draft fields and models. -->
        <div v-show="!removalReview">
            <p v-if="pool.status === 'CLOSED'" class="small text-warning">{{ messages.t('finance.saveYourChangesHereThenPreviewRecalculatePoolExisting') }}</p>
            <p class="small">{{ messages.t('finance.giveAParticipantAFixedSurchargePositiveAmountOr') }}</p>
            <ul v-if="pool.surcharges?.length" class="list-group list-group-flush mb-3">
                <li v-for="adjustment in pool.surcharges" :key="adjustment.id" :data-finance-adjustment="adjustment.id"
                    class="list-group-item bg-dark text-white d-flex justify-content-between align-items-start gap-2 px-0">
                    <div class="flex-grow-1">
                        <strong class="me-2">{{ personName(adjustment.registrationId) }}</strong>
                        <span class="badge" :class="Number(adjustment.amount) < 0 ? 'bg-success' : 'bg-secondary'">
                            {{ messages.t('finance.adjustmentSummary', {kind: messages.t(Number(adjustment.amount) < 0 ? 'finance.rebate' : 'finance.surcharge'), amount: financeMoney(adjustment.amount, locale)}) }}
                        </span>
                        <small class="d-block text-secondary mt-1">{{ messages.t(adjustment.subtractFromPool ? 'finance.redistributedWithinPool' : 'finance.additionalChargeCredit') }}</small>
                        <p class="small mb-0">{{ adjustment.note }}</p>
                    </div>
                    <ActionButton variant="outline-danger" class="btn-sm align-self-start" :state="action"
                                  :pending="removal.pending.value && removalReview?.adjustmentId === adjustment.id"
                                  :aria-label="messages.t('finance.removeFor', {kind: messages.t(Number(adjustment.amount) < 0 ? 'finance.rebate' : 'finance.surcharge'), name: personName(adjustment.registrationId)})"
                                  @click="remove(adjustment, $event)">
                        {{ messages.t('finance.remove') }}
                    </ActionButton>
                </li>
            </ul>
            <p v-else class="small text-secondary">{{ messages.t('finance.noSurchargesOrRebatesAddedYet') }}</p>
            <h3 class="fs-6 mt-3">{{ messages.t('finance.addAnAdjustment') }}</h3>
            <form :id="`${id}-form`" data-finance-adjustments @submit.prevent="save" @wheel.capture.passive="protectFinanceNumberFromScroll">
                <fieldset class="border-0 p-0 m-0" :disabled="action.disabled.value">
                    <legend class="visually-hidden">{{ messages.t('finance.addSurchargeOrRebate') }}</legend>
                    <div class="row g-3">
                        <FormField :id="`${id}-participant`" class="col-sm-6" :label="messages.t('finance.participant5')">
                            <template #control>
                                <select :id="`${id}-participant`" v-model="draft.registrationId" class="form-select text-bg-dark" required>
                                    <option value="">{{ messages.t('finance.chooseParticipant') }}</option>
                                    <option v-if="draft.registrationId && !eligible.some(person => person.id === draft.registrationId)" :value="draft.registrationId" disabled>
                                        {{ personName(draft.registrationId) }}
                                    </option>
                                    <option v-for="person in eligible" :key="person.id" :value="person.id">{{ person.name }}</option>
                                </select>
                            </template>
                        </FormField>
                        <FormField :id="`${id}-amount`" v-model="draft.amount" :name="null" type="number" lexical-number
                            input-mode="decimal" step="0.01" class="col-sm-6" :label="messages.t('finance.amountNegativeForARebate')"
                            :placeholder="messages.t('finance.adjustmentAmountExample')"
                            :described-by="`${id}-help`" required :required-marker="false"
                            :pending="command.pending.value" />
                        <FormField :id="`${id}-note`" v-model="draft.note" class="col-12" :label="messages.t('finance.note')" required :required-marker="false" :max-length="adjustmentFields.note.maxLength"
                            :placeholder="messages.t('finance.explainTheSurchargeOrRebate')" :pending="command.pending.value" />
                        <div class="col-12">
                            <div class="form-check form-switch">
                                <input :id="`${id}-redistribute`" v-model="draft.subtractFromPool" class="form-check-input" type="checkbox" />
                                <label :for="`${id}-redistribute`" class="form-check-label">{{ messages.t('finance.redistributeWithinPool') }}</label>
                            </div>
                            <p :id="`${id}-help`" class="small text-secondary mt-2">{{ messages.t('finance.selectedASurchargeReducesTheSharedTotalARebate') }}</p>
                            <p v-if="draft.amount && Number(draft.amount) === 0" class="small text-warning">{{ messages.t('finance.enterAPositiveSurchargeOrANegativeRebateAmount') }}</p>
                        </div>
                    </div>
                </fieldset>
            </form>
        </div>
        <template v-if="!removalReview" #bodyActions>
            <ActionButton variant="outline-secondary" :state="action" @click="discard">{{ messages.t('finance.discardEdits') }}</ActionButton>
            <ActionButton variant="secondary" :disabled="command.pending.value || command.recovering.value || removal.pending.value || removal.recovering.value" @click="close">{{ messages.t('common.close') }}</ActionButton>
            <ActionButton :form="`${id}-form`" type="submit" :state="action"
                :pending="command.pending.value"><i class="bi bi-save me-1" aria-hidden="true"></i>{{ messages.t('finance.addSurchargeOrRebate') }}</ActionButton>
        </template>
        <template v-if="removalReview" #footer>
            <ActionButton :id="`${id}-cancel-removal`" variant="secondary"
                :disabled="removal.pending.value || removal.recovering.value" @click="cancelRemoval">{{ messages.t('common.cancel') }}</ActionButton>
            <ActionButton variant="warning" :state="removalAction" @click="confirmRemoval">{{ messages.t('finance.removeAdjustment') }}</ActionButton>
        </template>
    </AppDialog>
</template>
