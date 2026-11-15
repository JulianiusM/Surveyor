/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 */

/**
 * Owns Finance's exact effective-weight ratios and independent whole-cent base-share rounding.
 * The calculation owner supplies the distributable amount and attendance/factor inputs. Decimal weights
 * become integer BigInt coefficients on a common scale; each participant's cent ratio rounds in the
 * configured mathematical direction before coverage aggregation. The same operation returns amounts
 * and ratio evidence for preview/explanation, with no second calculator, persistence or settlement mutation.
 */

import {invoiceText, invoiceRejectionCause} from '../wording';
import type {InvoiceDistributionResult, InvoiceDecimalValue, InvoiceWeightedParticipant, InvoiceDecimalParticipant, InvoiceIntegerWeightedParticipant} from '../../../../types/server/InvoicePoolTypes';

/**
 * Validate and return one existing Finance share factor without rounding it.
 * Require a finite value between zero and one thousand with at most four decimal places under the
 * existing multiplication tolerance. Throw the catalog-owned Error/cause on failure; the caller owns
 * membership, input parsing and whether this factor contributes to an admitted calculation.
 */
export function validateInvoiceFactor(factor: number): number {

    // Reject invalid magnitude or meaningful fifth-place precision before an integer factor is constructed.
    if (!Number.isFinite(factor) || factor < 0 || factor > 1000
        || Math.abs(factor * 10000 - Math.round(factor * 10000)) > 0.000001) {
        throw new Error(invoiceText('factorsMustBeBetweenAndWithAtMostFour'), {cause: invoiceRejectionCause('factorsMustBeBetweenAndWithAtMostFour')});
    }

    return factor;
}

/**
 * Represent a finite numeric weight's JavaScript decimal spelling as a BigInt coefficient and scale.
 * Split exponent/mantissa notation, fold negative scale into the coefficient and retain nonnegative
 * decimal scale for common-denominator allocation. Callers validate the number first; this pure helper
 * does not round currency or claim access to decimal precision already lost in the supplied number.
 */
function decimalWeight(value: number): InvoiceDecimalValue {

    // Expand decimal or exponent notation into an integer coefficient and its decimal scale.
    const [significand, exponent = "0"] = value.toString().split("e");
    const [whole, fractional = ""] = significand.split(".");
    const scale = fractional.length - Number(exponent);
    const coefficient = BigInt(whole + fractional);
    return scale < 0
        ? {coefficient: coefficient * 10n ** BigInt(-scale), scale: 0}
        : {coefficient, scale};
}

/**
 * Return per-registration rounded base-share amounts for the supplied amount and weighted participants.
 * Delegate all factor/weight validation and integer-ratio arithmetic to explainInvoiceDistribution,
 * using the same roundUpShares default. The result is that operation's amount Map, so explanations
 * and allocations cannot drift through an independently implemented calculation.
 */
export function distributeInvoiceAmount(
    amount: number,
    participants: InvoiceWeightedParticipant[],
    roundUpShares = true,
): Map<number, number> {
    return explainInvoiceDistribution(amount, participants, roundUpShares).amounts;
}

/**
 * Validate inputs and allocate the rounded cent amount using exact effective-weight integer ratios.
 * Reject nonfinite/unsafe money, invalid bounded factors, negative/nonfinite weights and nonzero money
 * without positive total weight. Scale decimal weights and four-place factors into BigInt integers;
 * round each participant independently toward positive infinity when roundUpShares, otherwise negative
 * infinity. Return numeric money amounts plus stringified exact weights/total for explanation. Repeated
 * registration IDs retain Map overwrite semantics; the feature owner supplies the valid participant set.
 */
export function explainInvoiceDistribution(
    amount: number,
    participants: InvoiceWeightedParticipant[],
    roundUpShares = true,
): InvoiceDistributionResult {

    // Validate cents and every attendance/factor input before any allocation is produced.
    if (!Number.isFinite(amount)) throw new Error(invoiceText('theSharedAmountMustBeFinite'), {cause: invoiceRejectionCause('theSharedAmountMustBeFinite')});
    const cents = Math.round(amount * 100);
    if (!Number.isSafeInteger(cents)) throw new Error(invoiceText('theSharedAmountIsTooLarge'), {cause: invoiceRejectionCause('theSharedAmountIsTooLarge')});
    const weighted: InvoiceDecimalParticipant[] = [];
    let scale = 0;
    for (const participant of participants) {
        validateInvoiceFactor(participant.factor);
        if (!Number.isFinite(participant.weight) || participant.weight < 0) {
            throw new Error(invoiceText('attendanceWeightsMustBeNonNegative'), {cause: invoiceRejectionCause('attendanceWeightsMustBeNonNegative')});
        }
        const weight = decimalWeight(participant.weight);
        weighted.push({
            registrationId: participant.registrationId,
            coefficient: weight.coefficient * BigInt(Math.round(participant.factor * 10000)),
            scale: weight.scale,
        });
        scale = Math.max(scale, weight.scale);
    }

    // Put all effective weights on one integer scale; the common factor scale cancels in each ratio.
    const integerWeights: InvoiceIntegerWeightedParticipant[] = [];
    let totalWeight = 0n;
    for (const participant of weighted) {
        const weight = participant.coefficient * 10n ** BigInt(scale - participant.scale);
        integerWeights.push({registrationId: participant.registrationId, weight});
        totalWeight += weight;
    }

    // Zero money may be distributed across zero weights, but a nonzero amount needs a real divisor.
    if (totalWeight === 0n && cents !== 0) {
        throw new Error(invoiceText('noPositiveDistributionWeight'), {cause: invoiceRejectionCause('noPositiveDistributionWeight')});
    }

    // Round each participant independently before takeovers are combined, preserving equal exact ratios.
    const amounts = new Map<number, number>();
    for (const participant of integerWeights) {
        if (totalWeight === 0n) {
            amounts.set(participant.registrationId, 0);
            continue;
        }
        const numerator = BigInt(cents) * participant.weight;
        let roundedCents = numerator / totalWeight;
        const hasRemainder = numerator % totalWeight !== 0n;

        // BigInt division truncates toward zero, so only one sign needs adjustment per direction.
        if (hasRemainder && roundUpShares && numerator > 0n) roundedCents++;
        if (hasRemainder && !roundUpShares && numerator < 0n) roundedCents--;
        amounts.set(participant.registrationId, Number(roundedCents) / 100);
    }

    // Serialize the exact ratio evidence alongside the amounts; explanations never run a second calculator.
    return {
        amounts,
        totalWeight: totalWeight.toString(),
        weights: new Map(integerWeights.map((participant) => [participant.registrationId, participant.weight.toString()])),
    };
}
