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
 * Owns pure raw invoice-cost selection, correction fallback and numeric totals shared by server consumers.
 * Accepted saved review states and additional/subtractive adjustments enter one implementation used by
 * persistence aggregates, finance calculations and notifications. Shared declaration contracts describe
 * inputs without ORM or server dependencies. These functions retain JavaScript number conversion and
 * formatting behavior; callers own source admission, exact allocation/rounding, financial authority and writes.
 */

import type {InvoiceCostInput, InvoiceAdjustmentInput, InvoiceCostTotals} from '../../types/shared/UtilityTypes';

/**
 * Convert a saved numeric/string amount to the existing JavaScript number representation.
 * Null/undefined and Number conversion yielding NaN become zero; other numeric results, including
 * nonfinite ones, retain the existing behavior. This is tolerant arithmetic conversion, not currency
 * admission, rounding or proof that a value is safe to persist.
 */
export function toAmount(val: string | number | undefined | null): number {
    if (val === undefined || val === null) return 0;
    const num = Number(val);
    return Number.isNaN(num) ? 0 : num;
}

/**
 * Render the supplied number with the existing two-decimal fixed formatting.
 * Return amount.toFixed(2), preserving JavaScript's rounding and nonfinite-value behavior rather than
 * performing locale/currency formatting or exact decimal arithmetic. Callers own amount validation,
 * money-unit interpretation and any later display wording or database precision boundary.
 */
export function formatAmount(amount: number): string {
    return amount.toFixed(2);
}

/**
 * Select the organizer-corrected invoice amount when present, otherwise retain the submitted amount.
 * Only null, undefined or the empty corrected string select the original, so an explicit corrected zero
 * remains meaningful. Convert through the shared tolerant number helper without overwriting original
 * evidence; status admission, exact allocation and persistence belong to the surrounding finance owner.
 */
export function resolveInvoiceAmount(amount: string | number, correctedAmount?: string | number | null): number {
    return toAmount(correctedAmount === null || correctedAmount === undefined || correctedAmount === ''
        ? amount
        : correctedAmount);
}

/**
 * Select original invoice rows whose saved review status is APPROVED or CLOSED.
 * Return a new filtered array preserving input order, row identity and feature-owned provenance.
 * Other statuses contribute no accepted cost here; this selection neither changes review status nor
 * establishes financial authorization, a calculated snapshot or a persistent aggregate.
 */
export function acceptedInvoiceCosts<Value extends InvoiceCostInput>(invoices: readonly Value[]): Value[] {
    return invoices.filter(invoice => invoice.status === 'APPROVED' || invoice.status === 'CLOSED');
}

/**
 * Compute raw accepted invoice and adjustment totals from the supplied loaded cost inputs.
 * Use corrected-amount fallback in input order; approved costs contribute to openAmount, while approved
 * and closed costs contribute to invoiceTotal. Separate additional and subtractive adjustments without
 * rounding, allocation or SQL. Callers retain their own validated precision, source scope and write boundary.
 */
export function invoiceCostTotals(invoices: readonly InvoiceCostInput[],
    adjustments: readonly InvoiceAdjustmentInput[]): InvoiceCostTotals {
    const totals: InvoiceCostTotals = {invoiceTotal: 0, openAmount: 0, extraAmount: 0, subtractiveAmount: 0};

    // Preserve input order and corrected-amount fallback for each accepted row.
    for (const invoice of acceptedInvoiceCosts(invoices)) {
        const amount = resolveInvoiceAmount(invoice.amount, invoice.correctedAmount);
        totals.invoiceTotal += amount;
        if (invoice.status === 'APPROVED') totals.openAmount += amount;
    }

    // Additional and redistributed adjustments have separate stored meanings.
    for (const adjustment of adjustments) {
        if (adjustment.subtractFromPool) totals.subtractiveAmount += toAmount(adjustment.amount);
        else totals.extraAmount += toAmount(adjustment.amount);
    }
    return totals;
}
