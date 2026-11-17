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
 * Owns shared Finance amount, saved-revision confirmation and share-export business guards.
 * Invoice mutation owners reuse finite integer-cent and positive two-decimal admission, while reviewed
 * correction/retraction commands compare the caller's confirmed revision against their locked pool.
 * Share exports require the existing Event boundary and closed calculation state. These guards throw
 * the established localized errors without reading records, locking, persisting or recalculating data.
 */

import {invoiceText, invoiceRejectionCause} from './wording';
import type {ConfirmedInvoiceChange} from '../../../types/server/InvoicePoolTypes';
import type {EventInvoicePool} from '../database/entities/event/EventInvoicePool';
import {APIError} from '../lib/errors';
import {ExpectedError} from '../lib/errors';
import {sameUuid} from '../../../common/lib/uuid';

/**
 * Require the supplied saved pool to belong to eventId and have a closed calculation for export.
 * Missing/foreign pools share the existing 404 ExpectedError, avoiding cross-Event disclosure. An
 * unclosed pool receives the existing 409 warning instead of an implicit calculation. Narrow the input
 * to EventInvoicePool for the caller; authentication, pool loading and export delivery remain upstream.
 */
export function assertInvoiceSharesExportable(pool: EventInvoicePool | null, eventId: string): asserts pool is EventInvoicePool {

    // A foreign pool receives the same not-found response, without revealing another event's data.
    if (!pool || !sameUuid(pool.eventId, eventId)) throw new ExpectedError(invoiceText('invoicePoolNotFound'), 'error', 404);

    // An open pool has no authoritative share snapshot. This read-only export must never calculate one.
    if (pool.status !== 'CLOSED') throw new ExpectedError(invoiceText('calculateAndCloseBeforeExporting'), 'warning', 409);
}

/**
 * Convert a supplied numeric amount to rounded integer cents within the supported safe range.
 * Round amount times one hundred, then require both a finite original value and safe integer result,
 * throwing the existing 400 financial-amount error otherwise. Return signed cents, including zero;
 * this guard alone imposes neither positivity nor exact two-decimal precision.
 */
export function invoiceCents(amount: number): number {

    // Bound integer-cent arithmetic before it is used for cumulative settlement credits.
    const cents = Math.round(amount * 100);
    if (!Number.isFinite(amount) || !Number.isSafeInteger(cents)) {
        throw new APIError(invoiceText('invoiceAmountsMustBeFiniteAndWithinTheSupported'), {}, 400, {cause: invoiceRejectionCause('invoiceAmountsMustBeFiniteAndWithinTheSupported')});
    }
    return cents;
}

/**
 * Require a positive invoice amount within the existing maximum and two-decimal precision.
 * Reuse invoiceCents for finite/safe-cent admission, then reject nonpositive cents, values above
 * 99999999.99 or excess decimal precision beyond the existing floating-point tolerance. Throw the
 * catalog-owned 400 error without rounding the caller's input or persisting an invoice.
 */
export function assertPositiveInvoiceAmount(amount: number): void {
    const cents = invoiceCents(amount);

    // Allow binary floating-point representation noise, but reject user amounts with additional decimal digits.
    const centTolerance = Number.EPSILON * Math.max(1, Math.abs(amount * 100)) * 4;
    if (cents <= 0 || amount > 99999999.99 || Math.abs(amount * 100 - cents) > centTolerance) {
        throw new APIError(invoiceText('enterAPositiveAmountWithAtMostTwoDecimal'), {}, 400, {cause: invoiceRejectionCause('enterAPositiveAmountWithAtMostTwoDecimal')});
    }
}

/**
 * Validate explicit confirmation and compare the supplied reviewed revision with the locked pool.
 * Require confirmed=true and a nonnegative safe integer expectedRevision, using existing 400 errors
 * for invalid input. A different current calculationRevision produces 409. The caller must supply its
 * actual locked row; this guard neither acquires a lock nor renews stale confirmation on the caller's behalf.
 */
export function assertConfirmedInvoiceChange(pool: EventInvoicePool, confirmation: ConfirmedInvoiceChange): void {

    // Preserve the pre-existing accepted-invoice revision contract; new UI confirmation gates add no API fields.
    if (confirmation?.confirmed !== true) throw new APIError(invoiceText('confirmThisInvoiceChangeBeforeContinuing'), {}, 400, {cause: invoiceRejectionCause('confirmThisInvoiceChangeBeforeContinuing')});
    if (!Number.isSafeInteger(confirmation.expectedRevision) || confirmation.expectedRevision < 0) {
        throw new APIError(invoiceText('currentRevisionRequired'), {}, 400, {cause: invoiceRejectionCause('currentRevisionRequired')});
    }

    // This check must execute against the locked row so an acknowledged review cannot overwrite concurrent edits.
    if (pool.calculationRevision !== confirmation.expectedRevision) {
        throw new APIError(invoiceText('thePoolChangedReloadAndReviewTheInvoiceAgain'), {}, 409, {cause: invoiceRejectionCause('thePoolChangedReloadAndReviewTheInvoiceAgain', 409)});
    }
}
