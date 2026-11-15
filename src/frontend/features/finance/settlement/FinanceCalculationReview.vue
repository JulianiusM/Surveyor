<script setup lang="ts">

/**
 * Owns the organizer's explicit preview-and-apply review for closing or recalculating one Finance pool.
 * The parent supplies the admitted pool, saved shares, active/open state, sibling-draft check and refresh.
 * A fresh preview retains the server's saved-input revision and rendered calculation/payer rows;
 * actor, locale and dialog-generation changes retire read authority. Applying consumes that revision
 * and captures the per-operation email choice once. Backend owners retain arithmetic, lock-time
 * revision validation, carried transfers and delivery. Unknown results require deliberate saved-share
 * inspection/acknowledgement, while a confirmed write remains final even if its following read fails.
 */



import type {FinancePreviewContract} from '../../../../types/shared/ApiSchemas';
import type {FinanceCalculationReviewProps, FinanceCalculationReviewEmits} from '../../../../types/browser/FrontendFinanceReviewTypes';

import type {FrontendPlainMessageKey} from '../../../../types/browser/FrontendUiTypes';
import {computed, onBeforeUnmount, ref, shallowRef, useId, watch} from 'vue';
import {useActionState, useFrontend} from '../../../app/context';
import {ApiFailure} from '../../../app/transport/errors';
import {useCommand, useCommandReview} from '../../../composables/commands/command';
import {useReadRetry} from '../../../composables/commands/feedback';
import {useFinanceApi} from '../api';
import {financeMoney} from '../presentation/presentation';
import FinanceCalculation from './FinanceCalculation.vue';
import FinanceShares from './FinanceShares.vue';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import AppDialog from '../../../components/navigation/AppDialog.vue';
import CommandFeedback from '../../../components/feedback/CommandFeedback.vue';
import LoadingSkeleton from '../../../components/feedback/LoadingSkeleton.vue';

// One dialog owns one reviewed saved-input revision. Background finance reads
// update the underlying pool but never replace this human-reviewed snapshot.
const props = defineProps<FinanceCalculationReviewProps>();
const emit = defineEmits<FinanceCalculationReviewEmits>();
const context = useFrontend();
const {messages, locale} = context;
const api = useFinanceApi(context);
const id = useId();
const preview = shallowRef<FinancePreviewContract | null>(null);
const previewing = ref(false);
const valid = ref(false);
const completed = ref(false);

const sendEmails = ref(props.pool.settings?.sendCalculationEmails ?? true);
const recalculate = props.pool.status === 'CLOSED';
const readFailure = shallowRef<Error | null>(null);
const retry = useReadRetry(() => readFailure.value);
const command = useCommand(props.refresh, true, {dirty: () => false, unknownMessage: 'draft.leaveUnknown', recoveryEligible: () => props.active});
const {inspected, inspect: inspectSaved, acknowledge} = useCommandReview(command, () => props.refresh(), {
    eligible: () => props.active, release: () => { emit('close'); },
});
const readAction = useActionState({eligible: () => props.active && context.mayRead() && retry.value && !completed.value,
    blocked: () => command.action.disabled.value, pending: () => previewing.value});
const applyAction = useActionState({eligible: () => props.active && valid.value && !!preview.value && !completed.value,
    blocked: () => previewing.value || command.action.disabled.value, pending: () => command.pending.value});
const reconciliation = computed(() => preview.value ? [
    {key: 'roundingDifference', label: messages.value.t('finance.roundingDifference2'), amount: preview.value.totals.roundingDifference},
    {key: 'invoiceCreditAmount', label: messages.value.t('finance.invoiceCredit'), amount: preview.value.totals.invoiceCreditAmount},
    {key: 'paymentCreditAmount', label: messages.value.t('finance.previous'), amount: preview.value.totals.paymentCreditAmount},
].filter(metric => Number(metric.amount) !== 0) : []);
let sequence = 0;
let abort: AbortController | undefined;
let mounted = true;
watch(() => props.open, opened => {if (opened) void loadPreview(); else retirePreview();}, {immediate: true});
watch([() => props.active, context.epoch, () => context.session.value?.context, locale], retirePreview);
onBeforeUnmount(() => {mounted = false; retirePreview();});

/**
 * Retire this dialog's current preview read and its local authority to apply the displayed revision.
 * Advance the generation, abort any outstanding GET and clear loading/valid/snapshot state.
 * This affects read presentation only; an admitted calculation command continues under its
 * own command receipt and cannot become a safe retry through preview retirement.
 */
function retirePreview(): void {
    sequence++; abort?.abort(); abort = undefined;
    previewing.value = false; valid.value = false; preview.value = null;
}

/**
 * Request a deliberate fresh server preview when the dialog is open and its read action is admitted.
 * Retire earlier reads and reject unfinished sibling edits before capture. Fence delivery by
 * request generation, abort state, mounting, dialog/activity, actor and locale, then recheck
 * sibling drafts before enabling apply. Current failures retain shared feedback/retry evidence;
 * this GET neither applies calculations nor sends participant mail.
 */
async function loadPreview(): Promise<void> {
    if (!readAction.isAvailable() || !props.open) return;
    retirePreview();
    if (props.hasPendingEdits()) {
        command.setError('finance.saveOrDiscardPendingEditsThenRefreshThisPreview');
        return;
    }

    // A new explicit read is the only way to acquire a new apply revision.

    // Capture this read's exact context and generation before dispatch; later reads cannot inherit its authority.
    const request = ++sequence;
    const scope = context.capture();
    const controller = new AbortController();
    abort = controller; previewing.value = true; readFailure.value = null;
    command.setError(null);
    try {
        const value = await api.preview(props.eventId, props.pool.id, scope, controller.signal);
        if (!mounted || request !== sequence || controller.signal.aborted || !props.open
            || !props.active || !context.isCurrent(scope, true)) return;

        // Recheck siblings changed during the GET; those edits were never part
        // of the saved calculation and cannot authorize its confirmation.
        preview.value = value;
        valid.value = !props.hasPendingEdits();
        if (!valid.value) command.setError('finance.saveOrDiscardPendingEditsThenRefreshThisPreview');
        else command.setInformation('finance.previewReadyReviewEachPayerBeforeApplyingThisCalculation');
    } catch (failure) {
        if (!mounted || request !== sequence || controller.signal.aborted || !context.isCurrent(scope, true)) return;
        readFailure.value = failure instanceof Error ? failure : new Error('Preview unavailable');
        command.setError(failure instanceof ApiFailure ? failure : 'finance.unableToLoadTheCalculationPreview', 'durable');
    } finally {
        if (request === sequence) previewing.value = false;
    }
}

/**
 * Apply the displayed server revision once after current action admission and a fresh sibling-edit check.
 * Capture revision and email choice, invalidate local apply authority and dispatch the existing
 * close/recalculate command under shared scope. A confirmed write marks completion and emits
 * saved/close only after successful following delivery; failed reads retain the completed
 * review, while uncertainty requires inspection rather than command replay.
 */
async function apply(): Promise<void> {
    if (!applyAction.isAvailable() || !preview.value) return;
    if (props.hasPendingEdits()) {
        valid.value = false;
        command.setError('finance.saveOrDiscardYourPendingEditsAndRefreshThe');
        return;
    }

    // The server revision is the comparison token; local preview totals are never sent as calculation input.
    const input = {expectedRevision: preview.value.revision, sendEmails: sendEmails.value};
    const notice: FrontendPlainMessageKey = recalculate
        ? input.sendEmails ? 'finance.poolRecalculatedWithEmails' : 'finance.poolRecalculatedWithoutEmails'
        : input.sendEmails ? 'finance.poolClosedWithEmails' : 'finance.poolClosedWithoutEmails';

    // Capture both revision and mail choice before disabling the controls. The
    // backend alone owns arithmetic, lock-time checks and carried transfers.
    valid.value = false; inspected.value = false;
    const result = await command.run(scope => api.calculate(props.eventId, props.pool.id, input, recalculate, scope), true, true, {success: notice});
    if (!result) return;
    completed.value = true;
    if (command.outcome.value?.refresh !== 'failed') {emit('saved', notice); emit('close');}
}

/**
 * Request dismissal through the shared command's pending/unknown departure decision.
 * Accepted departure acknowledges remaining unknown state, retires this preview's GET/apply
 * authority and emits parent close. Rejected departure preserves the review; closing sends
 * no calculation command and is not proof that an uncertain write rolled back.
 */

function close(): void {
    if (!command.mayLeave()) return;
    if (command.uncertain.value) command.acknowledge();
    retirePreview(); emit('close');
}
</script>

<template>
    <AppDialog :open="open" :title="messages.t('finance.poolDialogTitle', {title: messages.t('finance.calculationPreview'), name: pool.name})"
               content-class="text-white finance-dialog" :pending="command.pending.value || command.recovering.value" @close="close">
        <div data-finance-calculation-preview>
            <CommandFeedback :feedback="command.feedback" :part="command.uncertain.value ? 'error' : 'all'" />
            <CommandFeedback :feedback="command.feedback" part="uncertain"
                             :action="{state: command.recoveryAction, label: messages.t('common.refresh')}" @action="inspectSaved">
                <template #uncertainActions>

                    <!-- Acknowledgement is local review. A sibling saved-data
                         read blocks it without giving it a pending focus claim. -->
                    <ActionButton v-if="inspected" variant="outline-warning"
                        :disabled="command.recoveryAction.disabled.value" @click="acknowledge">
                        {{ messages.t('finance.reviewedSavedShares') }}
                    </ActionButton>
                </template>
            </CommandFeedback>
            <p class="small">{{ messages.t('finance.reviewTheSavedAllocationSettingsAndEveryPayerS') }}</p>
            <p v-if="recalculate" class="small text-info">{{ messages.t('finance.recordedPaymentsAndRefundsAreCarriedForwardSomeoneWho') }}</p>
            <section v-if="inspected && command.uncertain.value" class="border border-secondary rounded p-3 mb-3" data-finance-calculation-inspection>
                <h3 class="fs-6">{{ messages.t('finance.savedSettlementTotals') }}</h3>
                <p>{{ messages.t(pool.status === 'CLOSED' ? 'finance.closed' : pool.status === 'OPEN' ? 'finance.openForInvoices' : 'finance.organizerInvoicesOnly') }}</p>
                <p v-if="pool.needsRecalculation" class="text-warning small">{{ messages.t('finance.recalculationRequired') }}</p>
                <FinanceShares v-if="savedShares.length" :shares="savedShares" admin read-only
                    :refreshing="command.recovering.value" @refresh="inspectSaved" />
                <p v-else class="text-secondary small mb-0">{{ messages.t('finance.noParticipantSharesWereGenerated') }}</p>
            </section>
            <LoadingSkeleton v-if="previewing" variant="table" :columns="4" :rows="3" />
            <template v-if="preview">
                <div class="pool-preview-summary row g-3 mb-3">
                    <div class="col-6"><small class="text-secondary d-block">{{ messages.t('finance.paymentsDue') }}</small><strong class="fs-4">{{ financeMoney(preview.totals.outstandingAmount, locale) }}</strong></div>
                    <div class="col-6"><small class="text-secondary d-block">{{ messages.t('finance.refundsDue') }}</small><strong class="fs-4">{{ financeMoney(Number(preview.totals.creditAmount) ? `-${preview.totals.creditAmount}` : '0', locale) }}</strong></div>
                </div>

                <!-- Numerical context and the optional anonymous worked example
                     have separate disclosures, as in the saved pool display. -->
                <details v-if="reconciliation.length || preview.calculation.sections.length" class="small mb-3" data-finance-preview-breakdown>
                    <summary class="text-info">{{ messages.t('finance.calculationBreakdown') }}</summary>
                    <dl v-if="reconciliation.length" class="invoice-share-breakdown mt-3 mb-0">
                        <template v-for="metric in reconciliation" :key="metric.key"><dt>{{ metric.label }}</dt><dd>{{ financeMoney(metric.amount, locale) }}</dd></template>
                    </dl>
                    <FinanceCalculation v-if="preview.calculation.sections.length" :calculation="preview.calculation" :show-title="false" />
                </details>
                <details v-if="preview.exampleCalculation.sections.length" class="small mb-3" data-finance-preview-example>
                    <summary class="text-info">{{ messages.t('finance.poolCalculationExample') }}</summary>
                    <div class="mt-3"><FinanceCalculation :calculation="preview.exampleCalculation" :show-title="false" /></div>
                </details>
                <div class="pool-preview-frame mb-3"><div class="table-responsive pool-preview-table">
                    <table class="table table-dark table-sm align-middle mb-0">
                        <caption class="visually-hidden">{{ messages.t('finance.previewOfTheNextCalculationIncludingPreviousSettlement') }}</caption>
                        <thead><tr><th scope="col" class="text-break">{{ messages.t('finance.payer') }}</th><th v-for="column in preview.columns" :key="column.key" scope="col" class="text-break">{{ column.label }}</th></tr></thead>
                        <tbody><tr v-for="share in preview.shares" :key="share.registrationId" :data-finance-preview-payer="share.registrationId">
                            <td :data-label="messages.t('finance.payer')"><strong>{{ share.payerName }}</strong>
                                <details v-if="share.notes.length" class="small mt-1"><summary>{{ messages.t('finance.calculationDetails') }}</summary><ul class="text-secondary ps-3 mb-0"><li v-for="(note, index) in share.notes" :key="index">{{ note }}</li></ul></details>
                            </td>
                            <td v-for="column in preview.columns" :key="column.key" :data-label="column.label" :class="{'fw-semibold': column.key === 'shareAmount'}">
                                {{ financeMoney(share[column.key], locale) }}
                                <small v-if="column.key === 'shareAmount'" class="d-block text-info fw-normal">{{ share.statusLabel }}</small>
                            </td>
                        </tr></tbody>
                    </table>
                </div></div>
                <p v-if="preview.columns.some(column => column.key === 'paymentCreditAmount')" class="text-secondary small">{{ messages.t('finance.positiveSettlementCreditsArePaymentsAlreadyReceivedNegativeCredits') }}</p>
            </template>
            <div class="form-check form-switch mt-3">
                <input :id="`${id}-emails`" v-model="sendEmails" class="form-check-input" type="checkbox" name="sendEmails" :disabled="command.action.disabled.value || completed" />
                <label class="form-check-label" :for="`${id}-emails`">{{ messages.t('finance.emailParticipantsAfterThisCalculation') }}</label>
            </div>
            <p class="text-secondary small mt-2">{{ messages.t('finance.thisChoiceAppliesToThisCalculationChangeTheDefault') }}</p>
            <p v-if="!recalculate" class="text-secondary small">{{ messages.t('finance.confirmingClosesThisPoolToNewInvoiceSubmissions') }}</p>
        </div>
        <template #bodyActions>
            <ActionButton variant="secondary" :disabled="command.pending.value || command.recovering.value" @click="close">{{ messages.t(completed ? 'common.close' : 'common.cancel') }}</ActionButton>
            <ActionButton v-if="!completed" variant="outline-light" :state="readAction" @click="loadPreview">{{ messages.t('finance.refreshPreview') }}</ActionButton>
            <ActionButton v-if="!completed" variant="warning" :state="applyAction" @click="apply">{{ messages.t(recalculate ? 'finance.applyRecalculation' : 'finance.closePoolCalculate') }}</ActionButton>
        </template>
    </AppDialog>
</template>
