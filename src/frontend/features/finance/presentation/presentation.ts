/**
 * Owns display-only money, invoice-date, status and settlement-message selection for Event finance.
 * Ledgers and review dialogs consume the same admitted saved values and localized wording without recomputing
 * shares or changing invoice/payment state. Signed amount and paid-marker combinations choose the existing
 * payment/refund/reversal journey; actual financial authority and persistence remain server operations.
 */


import type {FinanceShareContract} from '../../../../types/shared/ApiSchemas';
import type {LocalizationContext} from '../../../../types/shared/LocalizationTypes';


/**
 * Render the supplied admitted decimal amount with two fractional display digits in locale.
 * Native Number/Intl formatting affects the label only; it does not round a saved amount or validate a draft.
 * Callers supply valid amount/locale evidence, and native locale/formatting failures are not replaced by a
 * fabricated financial value.
 */
export function financeMoney(amount: string, locale: string): string {
    return new Intl.NumberFormat(locale, {minimumFractionDigits: 2, maximumFractionDigits: 2}).format(Number(amount));
}

/**
 * Render a saved invoice instant in the selected locale's medium date form.
 * A missing value displays the established dash. Nonempty values use native Date/Intl behavior; invalid
 * dates or locales can fail formatting rather than being silently treated as valid invoice evidence.
 */
export function financeDate(value: string | null, locale: string): string {
    if (!value) return '—';
    return new Intl.DateTimeFormat(locale, {dateStyle: 'medium'}).format(new Date(value));
}

/**
 * Select the existing localized ledger label for a saved invoice lifecycle code.
 * NEW, APPROVED, REJECTED and RETRACTED retain their individual wording; CLOSED and other values keep the
 * existing Closed fallback. This function changes presentation only and performs no lifecycle transition.
 */
export function invoiceStatus(status: string, messages: LocalizationContext): string {
    switch (status) {
        case 'NEW': return messages.t('finance.awaitingReview');
        case 'APPROVED': return messages.t('finance.accepted');
        case 'REJECTED': return messages.t('finance.rejected');
        case 'RETRACTED': return messages.t('finance.retracted');
        default: return messages.t('finance.closed');
    }
}

/**
 * Select the existing Bootstrap badge classes for a supplied invoice lifecycle code.
 * NEW is warning, APPROVED success, REJECTED danger, and all remaining states use the neutral secondary badge.
 * The style does not confer review authority or change the localized status label.
 */
export function invoiceStatusClass(status: string): string {
    return status === 'NEW' ? 'bg-warning text-dark' : status === 'APPROVED' ? 'bg-success'
        : status === 'REJECTED' ? 'bg-danger' : 'bg-secondary';
}

/** Use the saved share's existing settlement treatment in the ledger and retained commitments. */
export function financeShareStatusClass(status: FinanceShareContract['status']): string {
    return status === 'settled' ? 'bg-success' : status === 'refund' ? 'bg-info text-dark' : 'bg-warning text-dark';
}

// The four existing journeys retain their own complete messages. One selector
// keeps ledger actions, signed confirmation and successful receipts consistent.
const settlementMessages = {
    payment: {action: 'finance.recordPayment', confirmation: 'finance.confirmRecordPayment', notice: 'finance.paymentRecorded'},
    refund: {action: 'finance.recordRefund', confirmation: 'finance.confirmRecordRefund', notice: 'finance.refundRecorded'},
    reversePayment: {action: 'finance.reversePayment', confirmation: 'finance.confirmReversePayment', notice: 'finance.paymentRecordRemoved'},
    reverseRefund: {action: 'finance.reverseRefund', confirmation: 'finance.confirmReverseRefund', notice: 'finance.refundRecordRemoved'},
} as const;

/**
 * Choose action, confirmation and success-message keys from one saved share's sign and paid marker.
 * Negative amounts use refund wording; nonnegative amounts use payment wording. An already paid share selects
 * the corresponding reversal journey. This reads only the admitted share and neither recalculates its amount
 * nor records or reverses a transfer.
 */
export function financeSettlementMessages(share: FinanceShareContract) {
    const refund = Number(share.amount) < 0;

    // A nonzero paid share reverses its recorded transfer in the same direction.
    if (share.isPaid) return refund ? settlementMessages.reverseRefund : settlementMessages.reversePayment;
    return refund ? settlementMessages.refund : settlementMessages.payment;
}
