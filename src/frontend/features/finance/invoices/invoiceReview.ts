/**
 * Owns one invoice review's lexical inputs, explicitly captured evidence and shared command/recovery lifetime.
 * Inline NEW rows and dialog editors supply their admitted invoice/pool/actor-facing callbacks rather than
 * keeping separate review engines. Deliberate accept/decline captures only relevant row inputs, while
 * retroactive revise/reject retains the original expected revision through its separate final gate.
 * Current source updates can retire unsent hidden fields without discarding pending/unknown work, and
 * confirmed-but-read-failed commands keep their completed inputs locked with the same recovery receipt.
 * Participant Close remains a distinct endpoint; invoice review/closure never calculates shares or settles payers.
 */


import type {
    FinanceAcceptedRejectionInputContract,
    FinanceInvoiceContract,
    FinanceRevisionInputContract,
} from '../../../../types/shared/ApiSchemas';
import type {InvoiceReviewUseFinanceInvoiceReviewActionAmount, InvoiceReviewUseFinanceInvoiceReviewActionReason, FinanceInvoiceReviewInput, FinanceInvoiceReviewCallbacks, FinanceInvoiceDecision} from '../../../../types/browser/FrontendFinanceReviewTypes';

import type {FrontendPlainMessageKey, FrontendRequestScope} from '../../../../types/browser/FrontendUiTypes';
import {computed, reactive, ref, useId, watch} from 'vue';
import {useActionState, useFrontend} from '../../../app/context';
import {useCommand, useCommandReview} from '../../../composables/commands/command';
import {useFinanceApi} from '../api';
import {financeDecimal} from '../pools/numbers';

/**
 * Create the mounted invoice's shared draft/review/command owner from admitted props and local close/saved callbacks.
 * Props expose current source and activity/inline/participant mode; only explicit review freezes a
 * separate invoice/input capture. Return reactive fields, action/recovery state and submit/close/
 * inspection operations, preserving current actor admission and read-recovery ownership through the
 * existing shared command helpers. This allocates no second finance cache or calculation workflow.
 */
export function useFinanceInvoiceReview(props: FinanceInvoiceReviewInput, callbacks: FinanceInvoiceReviewCallbacks) {

    // Keep the existing command/admission/feedback collaborators scoped to this
    // mounted invoice. Filtering can hide its row without creating another owner.
    const context = useFrontend();
    const api = useFinanceApi(context);
    const id = useId();
    const form = ref<HTMLFormElement | null>(null);

    // Unselected rows retain their admitted props, not a second saved DTO.
    // Only an explicitly selected review freezes evidence for its command.
    const capturedInvoice = ref<FinanceInvoiceContract | null>(props.inline ? null : {...props.invoice});
    const invoice = computed(() => capturedInvoice.value ?? props.invoice);
    const closedPool = ref(props.pool.status === 'CLOSED');
    const operation = ref(props.action);
    const reviewing = ref(false);
    const completed = ref(false);
    const draft = reactive(initialDraft());
    const baseline = ref(JSON.stringify(draft));
    const capturedRevision = ref<FinanceRevisionInputContract | null>(null);
    const capturedRejection = ref<FinanceAcceptedRejectionInputContract | null>(null);
    const capturedNew = ref<InvoiceReviewUseFinanceInvoiceReviewActionAmount | InvoiceReviewUseFinanceInvoiceReviewActionReason | null>(null);
    const retroactive = computed(() => operation.value === 'revise' || operation.value === 'reject');
    const rejection = computed(() => operation.value === 'decline' || operation.value === 'reject');
    const command = useCommand(props.refresh, true, {dirty: () => JSON.stringify(draft) !== baseline.value,
        unknownMessage: 'draft.leaveUnknown', recoveryEligible: () => props.active});

    /** A stale review must be explicitly abandoned and reopened from current data.
     * Inspection alone never upgrades this review's captured calculation revision. */
    const {inspected, inspect: inspectSaved, acknowledge} = useCommandReview(command, () => props.refresh(), {
        eligible: () => recovery.isAvailable(), release: callbacks.close,
    });

    const actionState = useActionState({eligible: () => props.active && !completed.value
            && (!props.inline || props.invoice.status === 'NEW')

            // Participant recovery keeps read admission after status changes; only
            // another Close dispatch depends on this current own-row capability.
            && (!props.participant || operation.value === 'close' && props.currentInvoice?.id === invoice.value.id
                && props.currentInvoice.canClose), blocked: () => command.action.disabled.value});
    const recovery = useActionState({eligible: () => props.active, blocked: () => command.recoveryAction.disabled.value,
        pending: () => command.recovering.value});
    const title = computed(() => props.inline || operation.value === 'close' ? 'finance.confirmInvoiceAction' : reviewing.value ? 'finance.confirmInvoiceChange' : operation.value === 'revise'
        ? 'finance.correctInvoice' : operation.value === 'reject' ? 'finance.rejectInvoiceFromPool'
            : operation.value === 'approve' ? 'finance.accept' : operation.value === 'decline' ? 'finance.reject' : 'finance.close');
    const effectiveAmount = computed(() => props.inline && capturedNew.value
        ? capturedNew.value.action === 'approve' ? capturedNew.value.amount || invoice.value.amount : invoice.value.amount
        : draft.amount ? draft.amount : invoice.value.correctedAmount ?? invoice.value.amount);
    watch([() => props.invoice.id, () => props.action], resetSelection);
    watch([() => props.invoice.status, () => props.open, command.pending, command.recovering, command.uncertain], releaseInlineReview);

    /**
     * Build the existing clean lexical fields for the current selected invoice/action.
     * Revision starts from the effective accepted amount formatted by financeDecimal and its effective
     * description; other actions start with empty optional corrections/reason. Return plain local values
     * without mutating the source invoice or treating displayed saved precision as a new submitted edit.
     */
    function initialDraft() {

        // Saved wire precision must not change the former clean form spelling.
        // Subsequent edits retain their exact lexical value until explicit reset.
        return {amount: props.action === 'revise' ? financeDecimal(props.invoice.correctedAmount ?? props.invoice.amount) : '',
            description: props.action === 'revise' ? props.invoice.correctedDescription ?? props.invoice.description ?? '' : '', reason: ''};
    }

    /**
     * Start distinct local review evidence when the selected invoice ID or requested action changes.
     * Rebuild the source capture/draft/baseline, closed-pool snapshot, review/completion/inspection flags
     * and action-specific confirmation payloads. A revalidation of the same selected row does not invoke
     * this reset, so unfinished lexical input and original review evidence survive ordinary source refresh.
     */
    function resetSelection(): void {
        capturedInvoice.value = props.inline ? null : {...props.invoice};
        operation.value = props.action; closedPool.value = props.pool.status === 'CLOSED';
        Object.assign(draft, initialDraft()); baseline.value = JSON.stringify(draft);
        reviewing.value = false; inspected.value = false; completed.value = false;
        capturedRevision.value = null; capturedRejection.value = null;
        capturedNew.value = null;
    }

    /**
     * Release an abandoned inline capture only after its gate and pending/recovering/unknown command settle.
     * Keep a still-NEW row's lexical draft on cancellation; when external status means those controls
     * are no longer rendered, reset obsolete unsent fields/baseline to avoid an invisible dirty blocker.
     * The persistent command feedback/outcome remains untouched, including a confirmed write's failed
     * read, rather than status observation discarding unresolved work or authorizing reapplication.
     */
    function releaseInlineReview(): void {
        if (!props.inline || props.open || command.pending.value || command.recovering.value || command.uncertain.value) return;

        // Cancel preserves a still-NEW row's lexical inputs. External acceptance
        // retires inputs no longer rendered, avoiding an invisible dirty blocker.
        capturedInvoice.value = null;
        capturedNew.value = null;
        if (props.invoice.status !== 'NEW') {
            Object.assign(draft, initialDraft());
            baseline.value = JSON.stringify(draft);
        }

        // Command feedback/outcome belong to the persistent row owner and are
        // deliberately untouched, including a confirmed write's failed read.
    }

    /**
     * Close an idle inline confirmation without departing its retained row draft, otherwise use shared departure consent.
     * An inline gate with no pending/recovering/unknown work calls close directly; other cases require
     * command.mayLeave and acknowledge only accepted uncertainty before releasing presentation. The
     * callback owns actual disclosure/unmount, while this operation sends no invoice command or recovery
     * read and does not discard a dirty inline row merely because its final gate was cancelled.
     */
    function close(): void {

        // Canceling an inline confirmation leaves its row and unsaved fields in
        // place. It is not a departure from their existing draft owner.
        if (props.inline && !command.pending.value && !command.recovering.value && !command.uncertain.value) {
            callbacks.close();
            return;
        }
        if (!command.mayLeave()) return;
        if (command.uncertain.value) command.acknowledge();
        callbacks.close();
    }

    /**
     * Capture the chosen approve/decline NEW-row intent only for an admitted available inline action.
     * Reject missing decline text with the existing local error, otherwise freeze current invoice,
     * closed-pool state and only the selected lexical correction or reason payload. Return whether
     * the caller may open its final confirmation; generated transport/server validation still owns
     * optional positive corrections and no mutation occurs while this review evidence is being captured.
     */
    function beginInline(selected: FinanceInvoiceDecision): boolean {
        if (!props.inline || !actionState.isAvailable()) return false;

        // Each click captures the latest admitted row identity, while the local
        // lexical draft itself survives ordinary saved reads and filtering.
        if (selected === 'decline' && !draft.reason.trim()) {
            command.setError('finance.enterARejectionReasonBeforeRejectingThisInvoice');
            return false;
        }
        command.setError(null);
        capturedInvoice.value = {...props.invoice};
        closedPool.value = props.pool.status === 'CLOSED';
        operation.value = selected;
        capturedNew.value = selected === 'approve'
            ? {action: selected, amount: draft.amount.trim(), description: draft.description.trim()}
            : {action: selected, reason: draft.reason.trim()};
        return true;
    }

    /**
     * Validate the currently admitted review step and either capture a retroactive final gate or dispatch its reviewed command.
     * Require action/form state and an existing inline intent; retain the distinct native validity
     * rules, including optional NEW acceptance handled later by transport/server validation. Require
     * rejection text, then freeze revision/rejection bodies with the captured invoice revision before
     * showing final review. A later submit calls save without replacing that revision from refreshed props.
     */
    async function submit(): Promise<void> {
        if (!actionState.isAvailable() || !form.value) return;
        if (props.inline && !capturedNew.value) return;

        // NEW acceptance reads optional numeric corrections from a row's
        // button, without HTML step/min validation. Preserve its positive-number
        // contract; generated validation and the shared controller decide admission.
        if (!props.inline && operation.value !== 'approve' && !form.value.reportValidity()) return;
        if (!props.inline && rejection.value && !draft.reason.trim()) {
            command.setError('finance.enterARejectionReasonBeforeRejectingThisInvoice');
            return;
        }
        if (retroactive.value && !reviewing.value) {

            // Blank correction text restores the original description. Rejection
            // carries only its own required reason and cannot leak a correction.
            capturedRevision.value = {confirmed: true, expectedRevision: invoice.value.revision,
                correctedAmount: financeDecimal(draft.amount), correctedDescription: draft.description.trim() || null};
            capturedRejection.value = {confirmed: true, expectedRevision: invoice.value.revision, rejectionReason: draft.reason.trim()};
            reviewing.value = true;
            return;
        }
        await save();
    }

    /**
     * Capture one action's relevant payload and run its existing finance operation once through the shared command owner.
     * Participant mode permits only Close; revise/reject require their previously captured final payload.
     * A confirmed result marks the lexical baseline/completed state, keeping controls locked after a
     * failed follow-up read. Only normal refreshed confirmation invokes saved then close callbacks;
     * rejection/uncertainty retain review and recovery instead of replaying a write or settling a balance.
     */
    async function save(): Promise<void> {
        const row = invoice.value;
        const selected = operation.value;

        // This audience never adopts organizer review authority. Its captured
        // Close reuses the existing participant endpoint and server admission.
        if (props.participant && selected !== 'close') return;

        // Inline confirmation freezes the relevant payload before its await.
        // The hidden row cannot change that reviewed command after the gate.
        const amount = capturedNew.value?.action === 'approve' ? capturedNew.value.amount : draft.amount;
        const description = capturedNew.value?.action === 'approve' ? capturedNew.value.description : draft.description.trim();
        const acceptance = {...(amount ? {correctedAmount: financeDecimal(amount)} : {}),
            ...(description ? {correctedDescription: description} : {})};
        const decline = {rejectionReason: capturedNew.value?.action === 'decline' ? capturedNew.value.reason : draft.reason.trim()};
        const revision = capturedRevision.value;
        const rejected = capturedRejection.value;
        if (selected === 'revise' && !revision || selected === 'reject' && !rejected) return;
        inspected.value = false;

        // All fields, action and revision were captured before pending disables the
        // form. Refresh may fail after confirmation without changing that outcome.
        const notice = successNotice(selected);
        const result = await command.run(dispatch, true, true, {success: notice});
        if (!result) return;

        // Retain a failed-read warning with its actual command owner. The completed
        // fields remain visible and locked; closing cannot offer the saved write again.
        baseline.value = JSON.stringify(draft);
        completed.value = true;
        callbacks.confirmed?.();
        if (command.outcome.value?.refresh !== 'failed') {

            // The dialog retires on normal confirmation. Its parent receives the
            // completed notice for the persistent common host before this unmounts.
            callbacks.saved(notice);
            callbacks.close();
        }

        /**
         * Select the authored API operation for the enclosing captured invoice/action under the supplied command scope.
         * Participant Close uses its dedicated endpoint; organizer approve/decline/revise/accepted-reject/
         * close receive only their captured relevant bodies and row/pool identities. Return the actual
         * transport result to the command owner without mixing optional corrections into rejection or
         * substituting another revision, operation or identity based on later presentation text.
         */
        function dispatch(scope: FrontendRequestScope) {

            // Every branch receives only the fields admitted for its reviewed action.
            if (props.participant) return api.close(props.eventId, row.poolId, row.id, scope);
            if (selected === 'approve') return api.approve(props.eventId, row.poolId, row.id, acceptance, scope);
            if (selected === 'decline') return api.decline(props.eventId, row.poolId, row.id, decline, scope);
            if (selected === 'revise') return api.revise(props.eventId, row.poolId, row.id, revision!, scope);
            if (selected === 'reject') return api.rejectAccepted(props.eventId, row.poolId, row.id, rejected!, scope);
            return api.organizerClose(props.eventId, row.poolId, row.id, scope);
        }
    }

    /**
     * Choose the existing action-specific confirmation key using the review's captured closed-pool state.
     * Accept, decline and Close retain their direct receipts; revise/accepted-reject use the closed-
     * pool variants when source changes leave saved shares awaiting recalculation. Return a catalog
     * identity only, without editing financial state or implying invoice closure paid a participant balance.
     */
    function successNotice(action: typeof props.action): FrontendPlainMessageKey {
        if (action === 'approve') return 'finance.invoiceAccepted2';
        if (action === 'decline') return 'finance.invoiceRejected2';
        if (action === 'close') return 'finance.invoiceClosed2';

        // Retroactive source changes have a separate recalculation reminder.
        if (action === 'revise') return closedPool.value ? 'finance.invoiceCorrectedClosed' : 'finance.invoiceCorrected';
        return closedPool.value ? 'finance.invoiceRejectedClosed' : 'finance.invoiceRejectedFromThePool';
    }

    return {id, form, invoice, closedPool, operation, reviewing, inspected, completed, draft,
        capturedRevision, capturedRejection, capturedNew, retroactive, rejection, command, actionState, recovery,
        title, effectiveAmount, submit, close, inspectSaved, acknowledge, beginInline};
}
