/**
 * Exercises pure finance request normalization for share-PDF preferences, initial pool state, submission-state changes
 * and organizer paid-by attribution.
 * Independent valid/invalid values distinguish omitted defaults from ambiguous arrays/null, financial close from
 * submission access and shared organizer costs from one participant.
 * Where relevant, input snapshots prove normalization leaves the caller's body unchanged while native APIError
 * identity/status remains observable.
 * No pool, invoice, share, PDF or revision is persisted; downstream authorization and locked state comparisons retain
 * their separate workflow tests.
 */

import {describe, expect, it} from 'vitest';
import {
    prepareSharesPdfOptions, preparePoolSubmissionState, preparePoolCreation, prepareOrganizerInvoice,
} from '../../src/backend/modules/invoice/operations/requests';
import {APIError} from '../../src/backend/modules/lib/errors';

/**
 * Normalize only the share-PDF example option, preserving the existing default and rejecting ambiguous query
 * shapes before output work.
 */
describe('invoice shares PDF preferences', () => {

    /**
     * Retain example calculations when no preference is supplied, without creating a PDF or reading pool state.
     */
    it('preserves the existing example when no preference is supplied', () => {
        expect(prepareSharesPdfOptions()).toEqual({includeExampleCalculation: true});
    });

    /**
     * Accept the four explicit boolean spellings without consuming unrelated query fields or mutating the
     * submitted object.
     */
    it.each([true, 'true', false, 'false'])('normalizes the single explicit preference %s', (example) => {
        const query = {example, unrelated: 'existing query value'};
        const before = structuredClone(query);
        expect(prepareSharesPdfOptions(query)).toEqual({includeExampleCalculation: example === true || example === 'true'});
        expect(query).toEqual(before);
    });

    /**
     * Obtain one actual rejection for each invalid scalar/array/null query value and check both its trusted
     * class and HTTP status.
     */
    it.each(['invalid', 0, ['false'], null])(
        'rejects an ambiguous or invalid preference %j', (example) => {

            // One rejection supplies both the error contract and HTTP status.
            let failure: unknown;
            try {
                prepareSharesPdfOptions({example});
            } catch (error) {
                failure = error;
            }
            expect(failure).toBeInstanceOf(APIError);
            expect(failure).toMatchObject({status: 400});
        },
    );
});

/** Admit initial submission availability separately from financial close or later revision-checked transitions. */
describe('invoice pool creation state', () => {

    /**
     * Default an omitted initial state to OPEN while preserving the caller's original body and explicit
     * assignAll value.
     */
    it('keeps existing creation requests open for invoices when no state is supplied', () => {
        const body = {name: 'Existing pool request', distribution: 'EQUAL', assignAll: true};
        expect(preparePoolCreation(body, [])).toMatchObject({status: 'OPEN', assignAll: true});
        expect(body).not.toHaveProperty('status');
    });

    /**
     * Preserve either explicitly admitted initial submission state without inventing a separate transition
     * request.
     */
    it.each(['OPEN', 'ORGANIZER_ONLY'])('accepts %s as the initial pool state without a transition request', (status) => {
        const body = {name: 'Independent pool state', distribution: 'EQUAL', status};
        expect(preparePoolCreation(body, [])).toMatchObject({status});
    });

    /** Reject financial CLOSED, null and array state inputs through the real creation normalizer's APIError. */
    it.each(['CLOSED', null, ['OPEN']])('rejects an invalid initial state %j', (status) => {
        expect(() => preparePoolCreation({name: 'Invalid initial state', distribution: 'EQUAL', status}, [])).toThrow(APIError);
    });
});

/** Normalize later submission-state targets only when accompanied by a verifiable financial revision. */
describe('invoice pool submission state requests', () => {

    /**
     * Coerce the supplied revision string for either allowed target without requiring a second confirmation
     * field.
     */
    it.each(['OPEN', 'ORGANIZER_ONLY'])('accepts an independent %s target without a confirmation API field', (status) => {
        expect(preparePoolSubmissionState({status, expectedRevision: '3'})).toEqual({status, expectedRevision: 3});
    });

    /**
     * Reject the explicit financial-close, missing/invalid revision and ambiguous target fixtures before any
     * state write.
     */
    it.each([
        {status: 'CLOSED', expectedRevision: 3},
        {status: 'ORGANIZER_ONLY'},
        {status: 'OPEN', expectedRevision: -1},
        {status: 'OPEN', expectedRevision: 0.5},
        {status: ['OPEN', 'ORGANIZER_ONLY'], expectedRevision: 3},
    ])('rejects a financial close or an unverifiable target %j', (body) => {
        expect(() => preparePoolSubmissionState(body)).toThrow(APIError);
    });
});

/**
 * Distinguish shared organizer expenses from one explicitly selected participant while retaining
 * amount/description normalization.
 */
describe('organizer invoice paid-by attribution', () => {

    /**
     * Treat omitted/empty attribution as shared costs, trim only the resulting description and preserve the
     * submitted body.
     */
    it('keeps omitted and empty paid-by selections as shared organizer costs', () => {
        for (const registrationId of [undefined, '']) {
            const body = {amount: '25.00', description: '  Shared booking  ', registrationId};
            const before = structuredClone(body);
            const request = prepareOrganizerInvoice(body);
            expect(request).toMatchObject({amount: 25, description: 'Shared booking'});
            expect(request.registrationId).toBeUndefined();
            expect(body).toEqual(before);
        }
    });

    /** Normalize either scalar spelling of the supplied participant handle to the same numeric attribution. */
    it.each([12, '12'])('normalizes a single explicit participant selection %s', (registrationId) => {
        expect(prepareOrganizerInvoice({amount: 25, description: 'Participant paid', registrationId}))
            .toMatchObject({amount: 25, description: 'Participant paid', registrationId: 12});
    });

    /**
     * Reject the listed nonpositive, fractional, unsafe, nonnumeric, null and array attribution inputs before
     * invoice persistence.
     */
    it.each([0, 1.5, Number.MAX_SAFE_INTEGER + 1, 'participant', null, [12]])(
        'rejects ambiguous or invalid paid-by attribution %j', (registrationId) => {
            expect(() => prepareOrganizerInvoice({amount: 25, description: 'Invalid attribution', registrationId})).toThrow(APIError);
        },
    );
});
