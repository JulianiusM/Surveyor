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
 * Owns the shared TypeORM decimal-currency conversion used by saved financial columns.
 * Write conversion consumes the existing amount parser/formatter, preserving signed amounts at
 * the established two-decimal representation. Read conversion uses JavaScript Number semantics.
 * The mapping supplies persistence conversion rather than invoice eligibility, balance policy,
 * request validation or a change to the physical decimal-column definitions.
 */

import {formatAmount, toAmount} from '../../../common/lib/invoiceCosts';

/**
 * Map financial column values between application numbers/strings and saved two-decimal text.
 * Both functions are TypeORM conversion hooks, without any database call of their own.
 * Read conversion deliberately retains ordinary Number semantics rather than repeating write sanitization.
 */
export const currencyTransformer = {

    /**
     * Convert a numeric/string write value through the shared amount parser and formatter.
     * The resulting decimal text retains signed amounts at two places; invalid numeric input
     * follows toAmount's established zero fallback. Invoice admission remains a feature decision.
     */
    to: (value: number | string) => formatAmount(toAmount(value)),

    /**
     * Convert a driver-returned decimal through the standard Number constructor.
     * This direct conversion retains Number's null/invalid behavior; the mapping neither supplies
     * business defaults nor validates whether the resulting amount is appropriate for an invoice.
     */
    from: Number,
};
