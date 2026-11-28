<script setup lang="ts">

/**
 * Renders one admitted invoice evidence row across organizer, participant and read-only history surfaces.
 * Props select submitted-versus-corrected details, lifecycle/status/proof presentation and explicit actions;
 * only a writable organizer row with complete Event/pool/refresh inputs creates the shared inline review
 * owner at setup. That owner captures a deliberate NEW accept/decline intent and retains its confirmation/
 * command receipt across status changes and v-show filtering, while parent source/audience keys retire
 * private rows when their source changes. Other actions emit targets to the parent, and no visible
 * amount, proof link, status badge or row alone establishes server review or settlement permission.
 */


import type {FinanceInvoiceRowSlots, FinanceInvoiceRowEmits, FinanceInvoiceRowProps, FinanceInvoiceDecision} from '../../../../types/browser/FrontendFinanceReviewTypes';
import {
    fieldAttributes as acceptanceFields,
} from '../../../../../.generated/api/v1/browser/validateFinanceAcceptanceInput.mjs';
import {fieldAttributes as declineFields} from '../../../../../.generated/api/v1/browser/validateFinanceDeclineInput.mjs';
import {computed, ref} from 'vue';
import {useFrontend} from '../../../app/context';
import {financeDate, financeMoney, invoiceStatus, invoiceStatusClass} from '../presentation/presentation';
import {useFinanceInvoiceReview} from './invoiceReview';
import {protectFinanceNumberFromScroll} from '../pools/numbers';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import FormField from '../../../components/forms/FormField.vue';

// The history keys source/audience changes separately. Only an admitted live
// management caller creates the existing review owner; personal and inspection
// rows receive their same read-only evidence without gaining command authority.
const props = defineProps<FinanceInvoiceRowProps>();
defineSlots<FinanceInvoiceRowSlots>();
const emit = defineEmits<FinanceInvoiceRowEmits>();
const {messages, locale} = useFrontend();
const confirmationOpen = ref(false);
const review = props.admin && !props.readOnly && props.eventId && props.pool && props.refreshSaved
    ? useFinanceInvoiceReview({

        /**
         * Read the current parent-supplied Event identity for the shared invoice review owner.
         * The setup gate requires that identity before constructing inline review; source/audience retirement
         * remains a parent lifecycle responsibility. This getter stores no alternate resource ID and cannot
         * change the actor, invoice target or server admission by itself.
         */
        get eventId() { return props.eventId!; },

        /**
         * Read the current admitted invoice row for the shared review owner's ordinary source view.
         * Return the actual prop rather than a second DTO; the review owner separately freezes evidence
         * only when an explicit action begins. Display updates and filtering therefore do not themselves
         * create another financial review or overwrite that owner's captured confirmation intent.
         */
        get invoice() { return props.invoice; },

        /**
         * Expose the latest parent invoice projection as the shared review owner's current-state comparison source.
         * This row supplies the same live prop used for display, while the review owner retains any separate
         * explicitly captured evidence. Returning it performs no acceptance, revision adoption or persistence
         * and does not claim an unchanged current row proves an uncertain command failed.
         */
        get currentInvoice() { return props.invoice; },

        /**
         * Read the current parent-supplied pool for the shared review owner's lifecycle/revision checks.
         * The setup gate requires a pool before construction; the parent owns source retirement and admitted
         * updates rather than this getter caching another pool. Reading the projection never recalculates
         * shares, settles a balance or grants organizer command authority.
         */
        get pool() { return props.pool!; },
        action: 'approve', inline: true,

        /**
         * Report whether this row's local final confirmation gate is currently open.
         * The shared review owner reads that state while retaining its captured input/operation; the row
         * controls only disclosure and keeps the command receipt mounted across ordinary status/filter changes.
         * No invoice mutation, revision renewal or financial outcome is produced by this getter.
         */
        get open() { return confirmationOpen.value; },

        /**
         * Report whether the parent currently permits this row's shared review lifecycle by negating disabled.
         * This is an interaction/read-recovery input, distinct from the setup audience gate and current
         * server command admission. It does not infer authority from v-show visibility, change source identity
         * or discard a captured invoice draft when a row is temporarily hidden by filtering.
         */
        get active() { return !props.disabled; },

        /**
         * Delegate the review owner's saved-data catch-up to the parent callback required by the setup gate.
         * Return that callback's result without issuing a second mutation or maintaining a separate finance
         * query; the parent/shared review own fresh scope, delivery and confirmed-but-read-failed outcomes.
         * This callback does not itself interpret a refreshed status as proof of an uncertain command's result.
         */
        refresh: () => props.refreshSaved!(),
    }, {

        /**
         * Close only this row's local final confirmation disclosure when the shared review owner releases it.
         * Retain the mounted row/review owner and its existing receipt rather than disposing private state
         * merely because the dialog closed. Parent source retirement and explicit review/command recovery
         * still determine when that financial input lifetime may actually end.
         */
        close: () => { confirmationOpen.value = false; },

        /**
         * Keep the inline row's saved callback intentionally empty because the same owner already renders its receipt.
         * The shared review's parent refresh callback handles saved-data catch-up, and parent source/audience
         * keys own actual retirement. Emitting or creating another row-level outcome here would duplicate
         * that lifecycle instead of retaining the command's existing confirmation/read-recovery surface.
         */
        saved: () => {

            // This row remains mounted and renders the command's same receipt.
        }
    }) : null;

// A saved status can change before the initiating command/read settles. Keep
// that same row locked across NEW/accepted markup without blocking later edits.
const rowBlocked = computed(() => !!props.disabled || !!review && (review.command.pending.value
    || review.command.recovering.value || review.command.uncertain.value));

/**
 * Open this row's final NEW-invoice confirmation only after the shared owner accepts the selected decision.
 * Pass approve/decline to beginInline so it captures the current admitted invoice and relevant lexical
 * corrections/rejection reason; a rejected gate leaves confirmation closed. This method sends no
 * write and never treats merely opening a confirmation as approval, decline or payer settlement.
 */
function beginNew(action: FinanceInvoiceDecision): void {
    if (review?.beginInline(action)) confirmationOpen.value = true;
}
</script>

<template>
    <tr v-show="visible" :data-finance-invoice="invoice.id">
        <td :data-label="messages.t('finance.invoice2')">
            <strong>{{ messages.t('finance.invoiceReference', {id: invoice.id}) }}</strong>
            <small class="text-secondary d-block">
                {{ admin ? messages.t(invoice.organizerRecorded ? 'finance.recordedDate' : 'finance.submittedDate', {date: financeDate(invoice.createdAt, locale)}) : financeDate(invoice.createdAt, locale) }}
            </small>
            <small v-if="!admin && invoice.organizerRecorded" class="text-secondary d-block">
                {{ messages.t('finance.recordedBy', {participantName: recorderName}) }}
            </small>
        </td>
        <td :data-label="messages.t(admin ? 'finance.participantSource' : 'finance.pool')">
            <strong v-if="admin" class="d-block">{{ invoice.participantName ?? messages.t('finance.poolExpense') }}</strong>
            <template v-else>{{ invoice.poolName }}</template>
            <small v-if="admin && invoice.organizerRecorded" class="text-secondary d-block">
                {{ messages.t('finance.recordedBy', {participantName: recorderName}) }}
            </small>
            <small v-if="admin && invoice.participantEmail && invoice.participantEmail !== '—'" class="text-secondary d-block">{{ invoice.participantEmail }}</small>
        </td>
        <td :class="admin ? 'invoice-cell-wide' : undefined" :data-label="messages.t(admin ? 'finance.submittedDetails' : 'finance.amount')">
            <template v-if="admin">
                <strong class="d-block">{{ financeMoney(invoice.amount, locale) }}</strong>
                <small class="text-secondary invoice-description">{{ invoice.description || messages.t('finance.noDescription') }}</small>
            </template>
            <template v-else>
                <strong class="d-block">{{ financeMoney(invoice.correctedAmount ?? invoice.amount, locale) }}</strong>
                <small v-if="invoice.correctedAmount !== null" class="text-secondary">
                    {{ messages.t('finance.original2', {fmtMoney: financeMoney(invoice.amount, locale)}) }}
                </small>
            </template>
        </td>
        <td class="invoice-cell-wide" :data-label="messages.t(admin ? 'finance.organizerReview' : 'finance.description')">

            <!-- NEW inputs stay in this row's one review owner. Buttons alone
                 choose which captured payload enters the final gate. -->
            <div v-if="review && invoice.status === 'NEW' && !readOnly" class="invoice-review-fields" @wheel.capture.passive="protectFinanceNumberFromScroll">
                <FormField :id="`${review.id}-inline-amount`" v-model="review.draft.amount" :name="null" type="number" lexical-number
                    min="0.01" step="0.01" input-mode="decimal" control-class="form-control-sm invoice-corrected-amount" label-class="small mb-1"
                    :label="messages.t('finance.correctedAmount2')" :placeholder="messages.t('finance.keep', {fmtMoney: financeMoney(invoice.amount, locale)})"
                    :disabled="review.actionState.disabled.value || confirmationOpen" />
                <FormField :id="`${review.id}-inline-description`" v-model="review.draft.description" :name="null" multiline :rows="2"
                    class="mt-2" control-class="form-control-sm invoice-corrected-description" label-class="small mb-1" :max-length="acceptanceFields.correctedDescription.maxLength"
                    :label="messages.t('finance.correctedDescription2')" :placeholder="messages.t('finance.leaveBlankToKeepSubmittedDescription')"
                    :disabled="review.actionState.disabled.value || confirmationOpen" />
                <FormField :id="`${review.id}-inline-reason`" v-model="review.draft.reason" :name="null" multiline :rows="2"
                    class="mt-2" control-class="form-control-sm invoice-rejection-reason" label-class="small mb-1" :max-length="declineFields.rejectionReason.maxLength"
                    :label="messages.t('finance.rejectionReason')" :placeholder="messages.t('finance.requiredWhenRejecting')"
                    :disabled="review.actionState.disabled.value || confirmationOpen" />
            </div>
            <template v-else-if="admin">
                <strong v-if="invoice.correctedAmount !== null" class="d-block">{{ financeMoney(invoice.correctedAmount, locale) }}</strong>
                <small v-if="invoice.correctedAmount !== null" class="text-secondary d-block">
                    {{ messages.t('finance.original2', {fmtMoney: financeMoney(invoice.amount, locale)}) }}
                </small>
                <small v-if="invoice.correctedDescription !== null" class="d-block invoice-description">{{ invoice.correctedDescription }}</small>
                <span v-if="invoice.correctedAmount === null && invoice.correctedDescription === null" class="text-secondary small">{{ messages.t('finance.noCorrections') }}</span>
            </template>
            <template v-else>
                <span class="d-block invoice-description">{{ (invoice.correctedDescription ?? invoice.description) || messages.t('finance.noDescription') }}</span>
                <small v-if="invoice.correctedDescription !== null && invoice.description" class="text-secondary d-block">
                    {{ messages.t('finance.originalDescription', {description: invoice.description}) }}
                </small>
            </template>
        </td>
        <td :data-label="messages.t('finance.status')">
            <span class="badge" :class="invoiceStatusClass(invoice.status)">{{ invoiceStatus(invoice.status, messages) }}</span>
            <small v-if="invoice.rejectionReason" class="text-danger-emphasis d-block mt-2"><strong v-if="!admin">{{ messages.t('finance.reason') }}</strong>{{ invoice.rejectionReason }}</small>
        </td>
        <td :data-label="messages.t('finance.proof')">
            <a v-if="invoice.proofUrl" class="text-info" :href="invoice.proofUrl" :title="invoice.proofOriginalName || messages.t('finance.invoiceProof')"
                target="_blank" rel="noopener noreferrer">
                <i class="bi bi-file-earmark-text me-1" aria-hidden="true"></i>{{ messages.t('finance.viewProof') }}
            </a>
            <span v-else class="text-secondary">{{ messages.t(invoice.organizerRecorded && !invoice.proofOriginalName ? 'finance.noProofAttached' : 'finance.proofExpired') }}</span>
        </td>
        <td v-if="admin && !readOnly" class="invoice-cell-actions" :data-label="messages.t('finance.actions')">
            <div class="frontend-action-row flex-wrap gap-1">
                <template v-if="invoice.status === 'NEW'">
                    <ActionButton variant="success" class="btn-sm" :disabled="disabled" :state="review?.actionState"
                        :pending="review?.command.pending.value && review.operation.value === 'approve'"
                        @click="review ? beginNew('approve') : emit('review', invoice, 'approve')">
                        <i class="bi bi-check2 me-1" aria-hidden="true"></i>{{ messages.t('finance.accept') }}
                    </ActionButton>
                    <ActionButton variant="outline-danger" class="btn-sm" :disabled="disabled" :state="review?.actionState"
                        :pending="review?.command.pending.value && review.operation.value === 'decline'"
                        @click="review ? beginNew('decline') : emit('review', invoice, 'decline')">
                        <i class="bi bi-x-lg me-1" aria-hidden="true"></i>{{ messages.t('finance.reject') }}
                    </ActionButton>
                </template>
                <template v-else-if="invoice.status === 'APPROVED' || invoice.status === 'CLOSED'">
                    <ActionButton variant="outline-light" class="btn-sm" :disabled="rowBlocked"
                        :unavailable-reason="retroactiveUnavailable" @click="emit('review', invoice, 'revise')">
                        <i class="bi bi-pencil me-1" aria-hidden="true"></i>{{ messages.t('finance.correct') }}
                    </ActionButton>
                    <ActionButton variant="outline-danger" class="btn-sm" :disabled="rowBlocked"
                        :unavailable-reason="retroactiveUnavailable" @click="emit('review', invoice, 'reject')">
                        <i class="bi bi-x-circle me-1" aria-hidden="true"></i>{{ messages.t('finance.rejectFromPool') }}
                    </ActionButton>
                    <ActionButton v-if="invoice.status === 'APPROVED'" variant="outline-light" class="btn-sm" :disabled="rowBlocked" @click="emit('review', invoice, 'close')">
                        <i class="bi bi-check2-circle me-1" aria-hidden="true"></i>{{ messages.t('common.close') }}
                    </ActionButton>
                </template>
                <span v-else class="text-secondary small">{{ messages.t('finance.noActions') }}</span>
            </div>
        </td>
        <td v-else-if="!readOnly" class="invoice-cell-actions" :data-label="messages.t('finance.actions')">
            <ActionButton v-if="invoice.canRetract" variant="outline-danger" class="btn-sm" :disabled="disabled" @click="emit('retract', invoice)">
                <i class="bi bi-arrow-counterclockwise me-1" aria-hidden="true"></i>
                {{ messages.t('finance.retract') }}
            </ActionButton>
            <ActionButton v-else-if="invoice.canClose"
                variant="outline-success" class="btn-sm" :disabled="disabled" @click="emit('closeInvoice', invoice)">
                <i class="bi bi-check2-circle me-1" aria-hidden="true"></i>
                {{ messages.t('common.close') }}
            </ActionButton>
            <span v-else class="text-secondary small">{{ messages.t('finance.noActions') }}</span>
        </td>
    </tr>

    <!-- This same owner survives saved status changes and hidden filter/page
         rows. Source retirement unmounts it and releases the private fields. -->
    <slot v-if="review && pool && eventId && refreshSaved" name="review" :owner="review" :open="confirmationOpen" />
</template>
