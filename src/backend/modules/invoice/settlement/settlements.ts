/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Projects recalculated Finance balances while retaining recorded signed transfers with their actual payer.
 * Saved payment credits and newly completed paid balances accumulate once at cent precision. Preview
 * and committed calculation share active-settlement identity and balance projection, including credits
 * for former payers still needing a correcting transfer. These pure helpers validate numeric/source-set
 * constraints but perform no persistence, payment processing, attribution transfer or notification delivery.
 */

import {invoiceText, invoiceRejectionCause} from '../wording';
import type {PreviousInvoiceShare, InvoiceSharePayload, ProjectedInvoiceShare} from '../../../../types/server/InvoicePoolTypes';
import {APIError} from '../../lib/errors';
import {invoiceCents} from '../validation';

/**
 * Accumulate signed recorded settlement cents per payer from the supplied previous share rows.
 * Optionally exclude registration IDs outside the current Event set. Include each row's existing carried
 * credit and, only when isPaid, its recorded current balance; refunds remain negative. Return a new Map
 * without mutating rows. invoiceCents validates each amount; callers supply the authoritative saved cohort.
 */
function collectRecordedPayments(previousShares: readonly PreviousInvoiceShare[],
    existingRegistrationIds?: readonly number[]): Map<number, number> {
    const validIds = existingRegistrationIds ? new Set(existingRegistrationIds) : null;
    const payments = new Map<number, number>();

    // A saved credit already includes earlier calculations. Add only this row's newly recorded balance.
    // Refunds remain negative, so a completed correcting transfer can consume the carried credit exactly.
    for (const share of previousShares) {
        if (validIds && !validIds.has(share.registrationId)) continue;
        const paymentCents = invoiceCents(share.paymentCreditAmount ?? 0)
            + (share.isPaid ? invoiceCents(share.shareAmount) : 0);
        payments.set(share.registrationId, (payments.get(share.registrationId) ?? 0) + paymentCents);
    }
    return payments;
}

/**
 * Return stable numeric payer IDs whose accumulated recorded settlement credit remains nonzero.
 * Reuse collectRecordedPayments with the optional current-registration filter, then sort qualifying IDs.
 * Consumed credit, historical dates and former marker identities alone do not retain settlement status;
 * this pure evidence selection neither marks shares paid nor persists the resulting snapshot field.
 */
export function collectSettledRegistrationIds(previousShares: readonly PreviousInvoiceShare[],
    existingRegistrationIds?: readonly number[]): number[] {
    const payments = collectRecordedPayments(previousShares, existingRegistrationIds);
    const registrationIds: number[] = [];

    // Numeric settlement evidence is authoritative. Old IDs or dates cannot keep a consumed credit alive.
    for (const [registrationId, paymentCents] of payments) {
        if (paymentCents !== 0) registrationIds.push(registrationId);
    }

    // Stable identity ordering keeps preview and commit independent from database row order.
    return registrationIds.sort((first, second) => first - second);
}

/**
 * Project new gross allocations after subtracting each payer's own cumulative signed settlement.
 * Reuse existing recorded-credit accumulation, reject duplicate new payer IDs and optional departed
 * registrations, and calculate each remaining balance in cents. A zero balance is paid; retain an old
 * paid date only while a nonzero carried credit explains that zero. Former payers with outstanding
 * credit receive a zero-cost correcting row until consumed. Return new rows without transferring
 * credits to coverage beneficiaries, saving records or interpreting a date as a payment.
 */
export function projectInvoiceShares(
    previousShares: readonly PreviousInvoiceShare[],
    newGrossPayloads: readonly InvoiceSharePayload[],
    existingRegistrationIds?: readonly number[],
): ProjectedInvoiceShare[] {

    // Use the same signed accumulation as saved active-history IDs; dates do not create financial credits.
    const payments = collectRecordedPayments(previousShares, existingRegistrationIds);
    const paidDates = new Map<number, Date | null>();
    for (const share of previousShares) {
        if (share.paidAt) paidDates.set(share.registrationId, share.paidAt);
    }

    // Track credits not consumed by a current allocation so former payers can still receive their refund.
    const remainingPayments = new Map(payments);
    const validIds = existingRegistrationIds ? new Set(existingRegistrationIds) : null;
    const seenIds = new Set<number>();
    const projected: ProjectedInvoiceShare[] = [];

    /**
     * Project one gross payer allocation against this calculation's captured recorded-credit map.
     * Subtract invoice credit and the payer's own signed payment credit from base plus extra cents.
     * Return a copied payload with remaining balance, credit, paid flag and only the qualifying saved date.
     * The enclosing operation owns population validation and former-payer rows; this helper performs no write.
     */
    function project(payload: InvoiceSharePayload): ProjectedInvoiceShare {

        // Calculate in integer cents, deducting the payer's own signed credit from their new gross share.
        const paymentCents = payments.get(payload.registrationId) ?? 0;
        const remainderCents = invoiceCents(payload.baseShareAmount) + invoiceCents(payload.extraAmount)
            - invoiceCents(payload.invoiceCreditAmount) - paymentCents;

        // A zero calculated balance needs no transfer; otherwise the new row begins unsettled.
        // When the correcting transfer consumed all credit, a zero allocation is ordinary again, without a historic date.
        return {
            ...payload,
            paymentCreditAmount: paymentCents / 100,
            shareAmount: remainderCents / 100,
            isPaid: remainderCents === 0,
            paidAt: remainderCents === 0 && paymentCents !== 0 ? paidDates.get(payload.registrationId) ?? null : null,
        };
    };

    // Reject duplicate or departed payers before projecting each current allocation.
    for (const payload of newGrossPayloads) {
        if (seenIds.has(payload.registrationId)) throw new APIError(invoiceText('duplicatePayerInInvoiceCalculation'), {}, 400, {cause: invoiceRejectionCause('duplicatePayerInInvoiceCalculation')});
        if (validIds && !validIds.has(payload.registrationId)) throw new APIError(invoiceText('calculationParticipantNoLongerBelongsToThisEvent'), {}, 409, {cause: invoiceRejectionCause('calculationParticipantNoLongerBelongsToThisEvent', 409)});
        seenIds.add(payload.registrationId);
        remainingPayments.delete(payload.registrationId);
        projected.push(project(payload));
    }

    // Preserve a former payer only while a signed credit still requires a correcting refund or payment.
    // Completing that correction removes the orphan row; currently allocated zero rows remain above.
    for (const [registrationId, paymentCents] of remainingPayments) {
        if (paymentCents === 0 || (validIds && !validIds.has(registrationId))) continue;
        projected.push(project({
            registrationId,
            baseShareAmount: 0,
            extraAmount: 0,
            invoiceCreditAmount: 0,
            shareAmount: 0,
            note: invoiceText('noCurrentAllocatedCostsPreviousPaymentsRemainWithThis'),
        }));
    }
    return projected;
}
