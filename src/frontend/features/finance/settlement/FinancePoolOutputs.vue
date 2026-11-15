<script setup lang="ts">

/**
 * Coordinates distinct organizer Finance journeys for calculation review, saved-share email requests and local input rollback.
 * Props provide the admitted Event/pool, saved shares, active state, pending-edit evidence and saved
 * reader. Opening selects an intent without writing; calculation remains with its dedicated preview/
 * confirmation owner, while mail/rollback execute once through the shared unknown-aware command.
 * Confirmed results retain completion even after refresh failure, and explicit inspection cannot prove
 * SMTP receipt or replay either operation. Server rollback semantics preserve share/payment records
 * and may still require recalculation because attendance/invoices are outside restored pool inputs.
 */


import type {FinancePoolOutputsProps, FinancePoolOutputsEmits, FinancePoolOutputAction} from '../../../../types/browser/FrontendFinanceReviewTypes';
import type {FrontendPlainMessageKey} from '../../../../types/browser/FrontendUiTypes';
import {ref} from 'vue';
import {useActionState, useFrontend} from '../../../app/context';
import {useCommand, useCommandReview} from '../../../composables/commands/command';
import {useFinanceApi} from '../api';
import FinanceCalculationReview from './FinanceCalculationReview.vue';
import FinanceShares from './FinanceShares.vue';
import FinanceTotals from './FinanceTotals.vue';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import AppDialog from '../../../components/navigation/AppDialog.vue';
import CommandFeedback from '../../../components/feedback/CommandFeedback.vue';
import StatusNotice from '../../../components/feedback/StatusNotice.vue';

// Financial review, deliberate mail delivery and local rollback have distinct
// dialogs. Ordinary PDF links retain the existing authorized saved-ledger owner.
const props = defineProps<FinancePoolOutputsProps>();
const emit = defineEmits<FinancePoolOutputsEmits>();
const context = useFrontend();
const {messages} = context;
const api = useFinanceApi(context);
const selected = ref<FinancePoolOutputAction | null>(null);
const completed = ref(false);

const notificationCount = ref<number | null>(null);
const command = useCommand(props.refresh, true, {dirty: () => false, unknownMessage: 'draft.leaveUnknown', recoveryEligible: () => props.active});
const {inspected, inspect: inspectSaved, acknowledge} = useCommandReview(command, () => props.refresh(), {
    eligible: () => props.active, release: () => { selected.value = null; },
});
const action = useActionState({eligible: () => props.active, blocked: () => command.action.disabled.value});
const submitAction = useActionState({eligible: () => props.active && !completed.value,
    blocked: () => command.action.disabled.value, pending: () => command.pending.value});

/**
 * Select a new calculation/mail/rollback dialog only while the current active command action permits it.
 * A still-unknown command blocks replacement through shared admission. Reset settled feedback,
 * completion, inspection and notification-count presentation before storing the chosen intent.
 * This operation performs no calculation, rollback, email request or sibling-draft submission.
 */
function open(kind: NonNullable<typeof selected.value>): void {
    if (!action.isAvailable()) return;
    command.acknowledge(); completed.value = false; inspected.value = false; notificationCount.value = null;
    selected.value = kind;
}

/**
 * Close the selected output dialog only after shared draft/unknown-result departure admission.
 * Explicitly acknowledge settled uncertainty only after that deliberate decision, then clear local
 * selection. Pending/recovery still prevents leaving; dismissal never repeats an output operation
 * or changes saved share rows, recorded payments or any feature input draft.
 */
function close(): void {
    if (!command.mayLeave()) return;
    if (command.uncertain.value) command.acknowledge();
    selected.value = null;
}

/**
 * Execute the selected explicit mail request or allowed rollback once when the submit action remains available.
 * Calculation selection is handled elsewhere. Rollback rechecks canRollback and chooses truthful
 * saved-settings/still-needs-calculation wording after confirmation; mail retains the returned
 * requested-recipient count. Both require explicit unknown-result review and mark confirmed results
 * completed even when the saved read fails. Neither operation calculates a share, records a transfer
 * or treats saved-state inspection as proof of SMTP delivery.
 */
async function submit(): Promise<void> {
    if (!submitAction.isAvailable() || !selected.value || selected.value === 'calculation') return;
    const rollback = selected.value === 'rollback';
    if (rollback && !props.pool.canRollback) return;
    inspected.value = false;

    // Each operation keeps its legacy revision and notification behavior. A
    // rollback result can remain stale because invoices/attendance are external.
    if (rollback) {
        const result = await command.run(scope => api.rollback(props.eventId, props.pool.id, scope), true, true, {success: null});
        if (!result) return;
        completed.value = true;
        if (command.outcome.value?.refresh !== 'failed') command.setNotice(result.needsRecalculation
            ? 'finance.poolSettingsRestoredANewCalculationIsStillRequired' : 'finance.poolChangesRolledBackExistingSharesAndPaymentsHave');
    } else {
        const result = await command.run(scope => api.notify(props.eventId, props.pool.id, scope), true, true,
            {success: 'finance.settlementEmailsRequested2'});
        if (!result) return;
        notificationCount.value = result.count; completed.value = true;
    }
}

/**
 * Forward the dedicated calculation review's confirmed semantic notice key to the parent Finance owner.
 * The child already owns preview, calculation dispatch and resulting saved-state recovery; this
 * callback performs no calculation, command acknowledgement or mail operation. The parent chooses
 * shared success placement without introducing another receipt/result store here.
 */

function calculationSaved(notice: FrontendPlainMessageKey): void {emit('saved', notice);}
</script>

<template>
    <div class="border-top border-secondary-subtle mt-4 pt-3" data-finance-pool-outputs>

        <!-- Saved-calculation guidance and deliberate email/calculation intents
             retain their priority; shared action rows handle phone reflow. -->
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-3">
            <div class="flex-grow-1">
                <strong>{{ messages.t(pool.status === 'CLOSED' ? 'finance.updateTheCalculatedShares' : 'finance.readyToCalculateShares') }}</strong>
                <p class="text-secondary small mb-0">{{ messages.t(pool.status === 'CLOSED' ? 'finance.previewTheUpdatedSharesAndCarryRecordedPaymentsForward' : 'finance.reviewInvoicesAttendanceAndSavedAllocationSettingsBeforeClosing') }}</p>
            </div>
            <div class="frontend-action-row">
                <ActionButton v-if="pool.status === 'CLOSED'" variant="outline-info" :state="action" @click="open('notify')">{{ messages.t('finance.sendSettlementEmails') }}</ActionButton>
                <ActionButton variant="warning" :state="action" @click="open('calculation')">{{ messages.t(pool.status === 'CLOSED' ? 'finance.recalculatePool' : 'finance.previewCalculation') }}</ActionButton>
            </div>
        </div>
        <div v-if="pool.status === 'CLOSED' && pool.needsRecalculation" class="frontend-action-row align-items-center mt-3">
            <ActionButton variant="outline-light" :disabled="action.disabled.value || !pool.canRollback" @click="open('rollback')">{{ messages.t('finance.rollBackPoolChanges') }}</ActionButton>
            <small v-if="!pool.canRollback" class="text-secondary">{{ messages.t('finance.rollbackBecomesAvailableAfterThisPoolSNextSuccessful') }}</small>
        </div>
        <FinanceCalculationReview v-if="selected === 'calculation'" :event-id="eventId" :pool="pool" open :active="active"
                                  :saved-shares="shares" :has-pending-edits="hasPendingEdits" :refresh="refresh" @close="selected = null" @saved="calculationSaved" />
        <AppDialog v-if="selected === 'notify' || selected === 'rollback'" open content-class="text-white finance-dialog"
                   :title="messages.t('finance.poolDialogTitle', {title: messages.t(selected === 'notify' ? 'finance.sendSettlementEmails' : 'finance.rollBackPoolChanges'), name: pool.name})"
                   :pending="command.pending.value || command.recovering.value" @close="close">
            <div :data-finance-pool-output="selected">
                <CommandFeedback :feedback="command.feedback" :part="command.uncertain.value ? 'error' : 'all'">
                    <template #notice><p v-if="notificationCount !== null" class="mb-0 mt-1">{{ messages.t('finance.settlementEmailDeliveryRequestedForPayerS', {count: notificationCount}) }}</p></template>
                </CommandFeedback>
                <CommandFeedback :feedback="command.feedback" part="uncertain" :action="{state: command.recoveryAction, label: messages.t('common.refresh')}" @action="inspectSaved">
                    <template #uncertainActions>

                        <!-- Acknowledgement is local review; the saved-data read
                             blocks it without claiming pending focus for it. -->
                        <ActionButton v-if="inspected" variant="outline-warning"
                            :disabled="command.recoveryAction.disabled.value" @click="acknowledge">{{ messages.t('finance.reviewedSavedShares') }}</ActionButton>
                    </template>
                </CommandFeedback>
                <section v-if="inspected && command.uncertain.value" class="border border-secondary rounded p-3 mb-3" data-finance-output-inspection>
                    <h3 class="fs-6">{{ messages.t('finance.savedSettlementTotals') }}</h3>
                    <p v-if="pool.needsRecalculation" class="text-warning small">{{ messages.t('finance.recalculationRequired') }}</p>
                    <FinanceTotals :pool="pool" />
                    <FinanceShares v-if="shares.length" :shares="shares" admin read-only
                        :refreshing="command.recovering.value" @refresh="inspectSaved" />
                    <p v-else class="text-secondary small mb-0">{{ messages.t('finance.noParticipantSharesWereGenerated') }}</p>
                </section>
                <template v-if="selected === 'notify'">
                    <p>{{ messages.t('finance.sendEachPayerTheirSavedCalculatedSharePreviousSettlements') }}</p>
                    <StatusNotice v-if="pool.needsRecalculation" kind="warning">{{ messages.t('finance.theseEmailsDescribeThePreviousCalculationSavedPoolChanges') }}</StatusNotice>
                    <p class="text-secondary small">{{ messages.t('finance.onlyPayersWithAnEmailAddressReceiveAMessage') }}</p>
                </template>
                <template v-else>
                    <p>{{ messages.t('finance.restoreThePoolSettingsParticipantAssignmentsFactorsExemptionsSurcharges') }}</p>
                    <p class="fw-semibold">{{ messages.t('finance.currentShareRowsAndAllRecordedPaymentsAreKept') }}</p>
                    <p class="text-secondary small">{{ messages.t('finance.changesToEventAttendanceRegistrationsOrInvoicesAreNot') }}</p>
                </template>
            </div>
            <template #bodyActions>
                <ActionButton variant="secondary" :disabled="command.pending.value || command.recovering.value" @click="close">{{ messages.t(completed ? 'common.close' : 'common.cancel') }}</ActionButton>
                <ActionButton v-if="!completed" :variant="selected === 'notify' ? 'info' : 'warning'" :state="submitAction" @click="submit">{{ messages.t(selected === 'notify' ? 'finance.sendSettlementEmails' : 'finance.restoreLastCalculatedSettings') }}</ActionButton>
            </template>
        </AppDialog>
    </div>
</template>
