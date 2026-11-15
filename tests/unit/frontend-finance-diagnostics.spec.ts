/**
 * Checks that existing pure finance/request/validation failures retain precise public diagnostic identities.
 * Actual pool preparation, payer membership, signed adjustments, invoice amounts, stale review and factor constraints
 * are exercised through production owners without persistence substitutes.
 * Independent expectations retain native messages/state and distinguish deliberate precision differences between
 * initial invoice inputs and adjustment admission.
 * Localized problem projection must not disclose participant identifiers or private form data; these tests do not
 * establish transactions, saved shares or settlement delivery.
 */

import type {TestValueFactory} from '../../src/types/tests/TestTypes';
import type {EventInvoicePool} from '../../src/backend/modules/database/entities/event/EventInvoicePool';
import type {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {describe, expect, it} from 'vitest';
import {preparePoolCalculation} from '../../src/backend/modules/invoice/calculation/calculation';
import {
    prepareTakeoverRequest, prepareSurchargeRequest, prepareOrganizerInvoice, prepareSubmittedInvoice,
    prepareInvoiceAcceptance, preparePoolAssignments,
} from '../../src/backend/modules/invoice/operations/requests';
import {assertConfirmedInvoiceChange, assertPositiveInvoiceAmount} from '../../src/backend/modules/invoice/validation';
import {invoiceText} from '../../src/backend/modules/invoice/wording';
import {APIError} from '../../src/backend/modules/lib/errors';
import {classifyApiError, validatedProblemBody} from '../../src/backend/modules/api/problem';

/**
 * Invoke the supplied synchronous production finance operation and retain its actual APIError rejection.
 * An unexpected error class or normally returned operation fails the fixture instead of synthesizing a diagnostic.
 * The helper starts no asynchronous work or persistence; cases independently inspect native state and public
 * projection.
 */
function rejection(operation: TestValueFactory<unknown>): APIError {
    try { operation(); } catch (error) {
        expect(error).toBeInstanceOf(APIError);
        return error as APIError;
    }
    throw new Error('Expected the Finance operation to reject');
}

/**
 * Project actual pure Finance rejections to stable public Problems without changing native status/message or
 * mutating calculation state.
 */
describe('Finance user-facing rejection identities', () => {

    /**
     * Reject a participant-free pool before calculation, then check its unchanged state and safe localized
     * empty-parameter Problem in both locales.
     */
    it('explains an empty pool without changing its native message, status or calculation state', () => {
        const pool = {status: 'OPEN', assignAll: true, invoices: []} as unknown as EventInvoicePool;
        const error = rejection(() => preparePoolCalculation(pool, [], []));
        expect(error.message).toBe(invoiceText('noParticipantsAssignedToThisPool'));
        expect(error.status).toBe(400);
        expect(error.data).toEqual({});
        expect(pool.status).toBe('OPEN');

        // Public diagnostic identity and localization are checked separately from the native Finance error.
        const problem = classifyApiError(error);
        expect(problem.code).toBe('FINANCE_NO_PARTICIPANTS_ASSIGNED_TO_THIS_POOL_400');
        for (const locale of ['en', 'de']) {
            const body = validatedProblemBody(problem, locale, 'empty-pool');
            expect(body.messageKey).toBe('finance.noParticipantsAssignedToThisPool');
            expect(body.params).toEqual({});
            expect(body.detail).not.toContain('submitted values');
            expect(body.detail).not.toContain('finance.');
            expect(body.detail.length).toBeGreaterThan(15);
        }
    });

    /**
     * Compare submitted revision six with saved revision seven and retain the existing 409 reload/review
     * diagnostic identity.
     */
    it('keeps stale financial review a definite conflict with an actionable reason', () => {
        const pool = {calculationRevision: 7} as EventInvoicePool;
        const error = rejection(() => assertConfirmedInvoiceChange(pool, {confirmed: true, expectedRevision: 6}));
        expect(error.status).toBe(409);
        expect(error.message).toBe(invoiceText('thePoolChangedReloadAndReviewTheInvoiceAgain'));
        expect(classifyApiError(error).code).toBe('FINANCE_THE_POOL_CHANGED_RELOAD_AND_REVIEW_THE_INVOICE_AGAIN_409');
    });

    /**
     * Reject a selected payer absent from the supplied registrations through the real pool-membership guard and
     * its public reason.
     */
    it('explains an unavailable payer from the existing pool membership check', () => {
        const pool = {assignAll: true, takeovers: []} as unknown as EventInvoicePool;
        const registrations = [{id: 1}] as EventRegistration[];
        const error = rejection(() => prepareTakeoverRequest(pool, {payerId: 2, beneficiaries: []}, registrations, 1, true));
        expect(error.message).toBe(invoiceText('payerIsNotPartOfThisPool'));
        expect(classifyApiError(error).code).toBe('FINANCE_PAYER_IS_NOT_PART_OF_THIS_POOL_400');
    });

    /**
     * Present one nonzero accepted cost with a zero-factor participant and retain the allocator's specific
     * no-positive-weight rejection.
     */
    it('preserves a specific allocator reason when a nonzero cost has no positive share weight', () => {
        const registrations = [{id: 1, arrivalDate: '2027-06-01', departureDate: '2027-06-03'}] as EventRegistration[];
        const pool = {status: 'OPEN', assignAll: true, distributionMethod: 'EQUAL', invoices: [{status: 'APPROVED', amount: 10}],
            assignments: [{registrationId: 1, factor: 0}], surcharges: [], takeovers: [], roundUpShares: true} as unknown as EventInvoicePool;
        const error = rejection(() => preparePoolCalculation(pool, [], registrations));
        expect(error.message).toBe(invoiceText('noPositiveDistributionWeight'));
        expect(classifyApiError(error).code).toBe('FINANCE_NO_POSITIVE_DISTRIBUTION_WEIGHT_400');
    });

    /**
     * Reject the three-decimal adjustment through its own diagnostic while proving initial submission and
     * acceptance retain that precision.
     */
    it('explains existing signed-adjustment precision and range constraints without tightening other invoice inputs', () => {
        const error = rejection(() => prepareSurchargeRequest({registrationId: 1, amount: 1.001, note: 'Saved rebate', subtractFromPool: true}));
        expect(error.status).toBe(400);
        expect(classifyApiError(error).code).toBe('FINANCE_ADJUSTMENT_AMOUNT_INVALID_400');

        // Initial participant submission and acceptance retain their existing
        // normalization contract; the new diagnostic adds no precision rule.
        expect(prepareSubmittedInvoice({amount: 1.001}).amount).toBe(1.001);
        expect(prepareInvoiceAcceptance({correctedAmount: 1.001}).correctedAmount).toBe(1.001);
    });

    /**
     * Keep zero, oversized organizer expense and negative participant submission on their distinct existing
     * Finance rejection identities.
     */
    it('distinguishes an oversized organizer amount from a nonpositive participant amount', () => {
        const zero = rejection(() => assertPositiveInvoiceAmount(0));
        expect(zero.status).toBe(400);
        expect(classifyApiError(zero).code).toBe('FINANCE_ENTER_APOSITIVE_AMOUNT_WITH_AT_MOST_TWO_DECIMAL_400');
        const oversized = rejection(() => prepareOrganizerInvoice({amount: 100_000_000, description: 'Organizer expense'}));
        expect(classifyApiError(oversized).code).toBe('FINANCE_INVOICE_AMOUNT_TOO_LARGE_400');
        const nonpositive = rejection(() => prepareSubmittedInvoice({amount: -1}));
        expect(classifyApiError(nonpositive).code).toBe('FINANCE_INVOICE_AMOUNT_MUST_BE_POSITIVE_400');
    });

    /**
     * Reject the explicit factor above one thousand and inspect its localized bounded Problem without
     * participant field diagnostics.
     */
    it('identifies an out-of-range share factor from Joi rule metadata without disclosing a participant identifier', () => {
        const pool = {assignAll: true, subtractPersonalInvoices: true} as EventInvoicePool;
        const error = rejection(() => preparePoolAssignments(pool, {participantFactors: {'1': 1001}}, []));
        const problem = validatedProblemBody(classifyApiError(error), 'de', 'invalid-factor');
        expect(problem).toMatchObject({code: 'FINANCE_FACTORS_MUST_BE_BETWEEN_AND_WITH_AT_MOST_FOUR_400',
            messageKey: 'finance.factorsMustBeBetweenAndWithAtMostFour', params: {}, status: 400});
        expect(problem).not.toHaveProperty('fieldErrors');
        expect(problem.detail).toContain('1000');
    });
});
