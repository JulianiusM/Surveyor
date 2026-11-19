<script setup lang="ts">

/**
 * Presents Finance pool editor destinations and the independent participant-invoice submission-access save boundary.
 * Props provide an admitted pool/Event identity, active context and saved reader. Ordinary buttons
 * emit the selected expense/settings/assignments/adjustments/takeovers editor without submitting
 * sibling drafts. Access changes first capture target state, original revision and actor scope for
 * explicit warning confirmation; same-resource polling cannot flip that intent. The existing command
 * owns desired-state uncertainty/recovery, and its feedback stays mounted across review closure so
 * dismissal cannot reopen a lost command or discard unrelated Finance input.
 */


import type {FinancePoolActionsProps, FinancePoolActionsEmits, FinanceSubmissionAccessReview} from '../../../../types/browser/FrontendFinanceReviewTypes';
import {shallowRef} from 'vue';
import {useActionState, useFrontend} from '../../../app/context';
import {useCommand} from '../../../composables/commands/command';
import {useFinanceApi} from '../api';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import AppDialog from '../../../components/navigation/AppDialog.vue';
import CommandFeedback from '../../../components/feedback/CommandFeedback.vue';

// Submission access is its own save boundary. Opening an allocation editor
// never submits its sibling settings, invoice or membership drafts.
const props = defineProps<FinancePoolActionsProps>();
const emit = defineEmits<FinancePoolActionsEmits>();
const context = useFrontend();
const {messages} = context;
const api = useFinanceApi(context);
const command = useCommand(props.refresh, false, {dirty: () => false, unknownMessage: 'draft.leaveUnknown', recoveryEligible: () => props.active});
const review = shallowRef<FinanceSubmissionAccessReview | null>(null);
const action = useActionState({eligible: () => props.active, blocked: () => command.action.disabled.value || !!review.value});
const confirmation = useActionState({eligible: ownsReview, blocked: () => command.action.disabled.value,
    pending: () => command.pending.value});

/**
 * Open an explicit submission-access review only when the current action is available and the pool is not closed.
 * Capture Event/pool/name, target OPEN or ORGANIZER_ONLY, original expectedRevision and actor scope.
 * Opening performs no write; later props updates cannot invert this reviewed intent or silently
 * advance the captured revision, and allocation/invoice/membership drafts remain independent.
 */
function changeSubmissionState(): void {
    if (!action.isAvailable() || props.pool.status === 'CLOSED') return;

    // Same-resource reads may replace props while the dialog remains open; they
    // cannot turn the reviewed operation into its opposite or renew its revision.
    review.value = {eventId: props.eventId, poolId: props.pool.id, poolName: props.pool.name,
        status: props.pool.status === 'OPEN' ? 'ORGANIZER_ONLY' : 'OPEN',
        expectedRevision: props.pool.revision, scope: context.capture()};
}

/**
 * Require a retained active review for the same Event/pool and current captured actor, with the pool still not closed.
 * This guards confirmation against resource replacement or identity retirement while leaving
 * original desired status/revision unchanged. Actual server write admission remains authoritative;
 * matching IDs alone do not make a stale revision acceptable.
 */
function ownsReview(): boolean {
    const selected = review.value;
    return !!selected && props.active && props.pool.status !== 'CLOSED'
        && selected.eventId === props.eventId && selected.poolId === props.pool.id
        && context.isCurrent(selected.scope);
}

/**
 * Dispatch only the explicitly reviewed submission status and original expectedRevision through the shared command.
 * Require current confirmation admission and preserve the captured Event/pool target across await.
 * Use operation-specific success wording, then close only the same review after a truthy confirmed
 * result, including saved-write/failed-refresh outcomes. Rejection/unknown delivery keeps command
 * protection; no sibling draft is collected or submitted.
 */
async function confirmSubmissionState(): Promise<void> {
    if (!confirmation.isAvailable() || !review.value) return;
    const selected = review.value;
    const saved = await command.run(scope => api.submissionState(selected.eventId, selected.poolId,
        {status: selected.status, expectedRevision: selected.expectedRevision}, scope), true, false,
        {success: selected.status === 'OPEN' ? 'finance.participantInvoicesOpened' : 'finance.participantInvoicesClosed'});

    // A confirmed write stays saved even when the follow-up read failed. The
    // same feedback instances move to the page host when this review closes.
    if (saved && review.value === selected) review.value = null;
}

/**
 * Dismiss local review presentation only when no command or recovery read is pending.
 * Clear the selected review without acknowledging uncertain delivery or releasing its shared
 * command lock; durable feedback remains on the page. Closing cannot authorize replay, adopt a
 * newer revision or change the pool's actual saved submission status.
 */
function closeReview(): void {
    if (command.pending.value || command.recovering.value) return;

    // Closing a local review does not acknowledge delivery or permit replay.
    review.value = null;
}

/**
 * Recover this active submission-access command through a fresh saved read when its recovery action allows it.
 * Remember whether delivery was uncertain and release the local review only after current
 * reconciliation succeeds; desired-state uncertainty is resolved by the existing command owner.
 * Failed/retired reads retain protection and ordinary feedback, without re-sending the status write.
 */
async function refresh(): Promise<void> {
    if (!props.active || !command.recoveryAction.isAvailable()) return;

    // A reviewed desired-state result releases the local gate, without retrying.
    const wasUncertain = command.uncertain.value;
    if (await command.reconcileSafely(props.refresh) && wasUncertain) review.value = null;
}
</script>

<template>
    <div class="mb-3" data-finance-pool-actions>
        <div class="frontend-action-row">
            <ActionButton variant="primary" class="btn-sm" :state="action" :unavailable-reason="expenseUnavailable" @click="emit('edit', 'expense')">
                <i class="bi bi-plus-circle me-1" aria-hidden="true"></i>{{ messages.t('finance.addInvoiceAmount') }}
            </ActionButton>
            <ActionButton variant="outline-light" class="btn-sm" :state="action" @click="emit('edit', 'settings')">{{ messages.t('finance.poolSettings') }}</ActionButton>
            <ActionButton variant="outline-light" class="btn-sm" :state="action" @click="emit('edit', 'assignments')">{{ messages.t('finance.participantsFactors') }}</ActionButton>
            <ActionButton variant="outline-light" class="btn-sm" :state="action" @click="emit('edit', 'adjustments')">{{ messages.t('finance.surchargesRebates') }}</ActionButton>
            <ActionButton variant="outline-light" class="btn-sm" :state="action" @click="emit('edit', 'takeovers')">{{ messages.t('finance.manageTakeovers2') }}</ActionButton>
            <ActionButton v-if="pool.status !== 'CLOSED'" variant="outline-light" class="btn-sm" :state="action"
                :pending="command.pending.value" @click="changeSubmissionState">
                {{ messages.t(pool.status === 'OPEN' ? 'finance.closeParticipantInvoices' : 'finance.openParticipantInvoices') }}
            </ActionButton>
        </div>
        <p v-if="pool.status === 'ORGANIZER_ONLY'" class="small text-secondary">{{ messages.t('finance.organizerOnlyPoolHelp') }}</p>
        <AppDialog :open="!!review" :title="messages.t('finance.confirmInvoiceAction')"
            initial-focus="[data-finance-cancel-submission]" content-class="text-white finance-dialog"
            :pending="command.pending.value || command.recovering.value" @close="closeReview">
            <p class="fw-semibold">{{ review?.poolName }}</p>
            <p>{{ messages.t(review?.status === 'OPEN' ? 'finance.confirmOpenParticipantInvoices' : 'finance.confirmCloseParticipantInvoices') }}</p>
            <template #feedback>

                <!-- These receipt owners remain mounted across review open/close. -->
                <CommandFeedback :feedback="command.feedback" :part="command.uncertain.value ? 'error' : 'all'" />
                <CommandFeedback :feedback="command.feedback" part="uncertain"
                    :action="{state: command.recoveryAction, label: messages.t('common.refresh')}" @action="refresh" />
            </template>
            <template #footer>
                <ActionButton data-finance-cancel-submission variant="secondary" :disabled="command.pending.value || command.recovering.value" @click="closeReview">{{ messages.t('common.cancel') }}</ActionButton>
                <ActionButton variant="warning" :state="confirmation" @click="confirmSubmissionState">
                    {{ messages.t(review?.status === 'OPEN' ? 'finance.openParticipantInvoices' : 'finance.closeParticipantInvoices') }}
                </ActionButton>
            </template>
        </AppDialog>
    </div>
</template>
