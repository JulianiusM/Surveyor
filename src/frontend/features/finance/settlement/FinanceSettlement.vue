<script setup lang="ts">

/**
 * Owns one organizer review of a saved signed payer share's payment/refund marker within Finance.
 * Props provide the admitted share, Event identity, current-share inspection projection, active/open
 * state and saved reader. Copy the originally reviewed share so same-row polling cannot change
 * amount, desired marker or wording mid-confirmation. The shared command sends only isPaid once;
 * server admission retains the saved signed amount, while unknown delivery requires explicit saved
 * inspection/acknowledgement. Confirmed saves with failed refresh remain completed in the dialog
 * with durable feedback, and this UI performs no recalculation or amount/sign validation itself.
 */


import type {FinanceSettlementProps, FinanceSettlementEmits} from '../../../../types/browser/FrontendFinanceReviewTypes';
import {computed, ref, watch} from 'vue';
import {useActionState, useFrontend} from '../../../app/context';
import {useCommand, useCommandReview} from '../../../composables/commands/command';
import {useFinanceApi} from '../api';
import {financeMoney, financeSettlementMessages} from '../presentation/presentation';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import AppDialog from '../../../components/navigation/AppDialog.vue';
import CommandFeedback from '../../../components/feedback/CommandFeedback.vue';

// One organizer review captures the intended signed saved balance. Current read
// changes remain visible only in deliberate recovery, never inside that capture.
const props = defineProps<FinanceSettlementProps>();
const emit = defineEmits<FinanceSettlementEmits>();
const context = useFrontend();
const {messages, locale} = context;
const api = useFinanceApi(context);
const reviewed = ref({...props.share});

const completed = ref(false);
const wording = computed(() => financeSettlementMessages(reviewed.value));
const command = useCommand(props.refresh, true, {dirty: () => false,
    unknownMessage: 'draft.leaveUnknown', recoveryEligible: () => props.active});

/** Read saved settlement status without resending the command. An unchanged
 * status cannot prove whether the request was rejected or never arrived. */
const {inspected, inspect: inspectSaved, acknowledge} = useCommandReview(command, () => props.refresh(), {
    eligible: () => recovery.isAvailable(), release: () => { emit('close'); }, blocked: () => busy.value,
});
const action = useActionState({eligible: () => props.active && !completed.value && Number(reviewed.value.amount) !== 0,
    blocked: () => command.action.disabled.value, pending: () => command.pending.value});
const recovery = useActionState({eligible: () => props.active, blocked: () => command.recoveryAction.disabled.value,
    pending: () => command.recovering.value});
const busy = computed(() => command.pending.value || command.recovering.value);
watch(busy, pending => emit('pending', pending));
watch([() => props.eventId, () => props.share.id], resetSelection);

/**
 * Start a different admitted Event/share-ID review from the current share props.
 * Replace the captured display/intent and reset inspected/completed presentation; same-row saved
 * reads deliberately do not call this path or refresh the original amount/operation. The parent
 * owns actor/audience retirement, and no command is dispatched by selecting another review.
 */
function resetSelection(): void {

    // The parent releases this component on actor or audience retirement.
    reviewed.value = {...props.share}; inspected.value = false; completed.value = false;
}

/**
 * Close only after the existing command's shared departure decision permits leaving.
 * If that deliberate decision acknowledges uncertain delivery, clear its settled local status
 * before emitting close. Pending/recovery still blocks through the shared owner; closing never
 * reverses the saved marker, repeats payment/refund or adopts a newer share as the original capture.
 */
function close(): void {
    if (!command.mayLeave()) return;
    if (command.uncertain.value) command.acknowledge();
    emit('close');
}

/**
 * Submit the captured share's desired inverse isPaid marker once when the current active nonzero review action is available.
 * Capture success wording, clear prior inspection and use creation-like explicit review for unknown
 * delivery even though the wire command is desired-state. No amount, sign, revision or calculation
 * input is sent. Mark a truthy confirmed result completed even if refresh fails; emit saved/close
 * only when follow-up succeeded, otherwise retain the mounted warning and prevent another write.
 */
async function confirm(): Promise<void> {
    if (!action.isAvailable()) return;
    const share = reviewed.value;
    const input = {isPaid: !share.isPaid};
    const notice = wording.value.notice;
    inspected.value = false;

    // This desired-state update has no revision or financial calculation input.
    // Unknown delivery stays locked until explicit inspection and acknowledgement.
    const result = await command.run(scope => api.settlement(props.eventId, share.poolId, share.id, input, scope),
        true, true, {success: notice});
    if (!result) return;

    // A confirmed write remains complete even if the following saved read fails.
    // Keep its warning in the mounted dialog instead of offering the write again.
    completed.value = true;
    if (command.outcome.value?.refresh !== 'failed') {
        emit('saved', notice);
        emit('close');
    }
}
</script>

<template>
    <AppDialog content-class="text-white finance-dialog" :open="open" :title="messages.t('finance.confirmInvoiceAction')"
        :pending="busy" @close="close">

        <!-- Feedback uses the shared dialog host, outside the keyed ledger rows.
             Inspecting an unknown result never upgrades its original capture. -->
        <CommandFeedback :feedback="command.feedback" :part="command.uncertain.value ? 'error' : 'all'" />
        <CommandFeedback :feedback="command.feedback" part="uncertain"
            :action="{state: recovery, label: messages.t('common.refresh')}" @action="inspectSaved">
            <template #uncertainActions>

                <!-- Acknowledgement is local review; a further saved-data read
                     blocks it without giving it a pending focus claim. -->
                <ActionButton v-if="inspected" variant="outline-warning" :disabled="recovery.disabled.value" @click="acknowledge">
                    {{ messages.t('finance.reviewedSavedShares') }}
                </ActionButton>
            </template>
        </CommandFeedback>
        <div data-finance-settlement>
            <p class="fw-semibold">{{ reviewed.payerName }}</p>
            <p>{{ messages.t(wording.confirmation, {amount: financeMoney(reviewed.amount, locale)}) }}</p>
            <div v-if="inspected && command.uncertain.value" class="border border-secondary rounded p-3" data-finance-settlement-inspection>
                <template v-if="currentShare">
                    <p class="mb-1">{{ currentShare.payerName }} — {{ currentShare.poolName }}</p>
                    <strong>{{ financeMoney(currentShare.amount, locale) }}</strong>
                    <span class="d-block">{{ currentShare.statusLabel }}</span>
                </template>
                <p v-else class="mb-0">{{ messages.t('common.empty') }}</p>
            </div>
        </div>
        <template #footer>
            <ActionButton variant="secondary" :disabled="busy" @click="close">
                {{ messages.t(completed ? 'common.close' : 'common.cancel') }}
            </ActionButton>
            <ActionButton v-if="!completed" variant="warning" :state="action" @click="confirm" data-finance-confirm-settlement>
                {{ messages.t(wording.action) }}
            </ActionButton>
        </template>
    </AppDialog>
</template>
