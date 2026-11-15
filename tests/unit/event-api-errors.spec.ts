/**
 * Protects the Event business-rejection transport mapping independently of live HTTP, registration or persistence.
 * The explicitly listed historical Event mappings with controller-status override retain their declared statuses.
 * One representative per status class also checks private native prose/data and mismatched trusted status behavior.
 * Direct declared projection and historical classifier compatibility deliberately have different mismatch rules.
 * Other trusted error classes cannot borrow APIError's Event status override; plain cause-shaped objects remain untrusted.
 * The tests use actual error classes, classifier and generated public problem construction, without changing the
 * original exception.
 */

import {describe, expect, it} from 'vitest';
import {classifyApiError, declaredApiProblem, validatedProblemBody} from '../../src/backend/modules/api/problem';
import {APIError} from '../../src/backend/modules/lib/errors';
import {ExpectedError} from '../../src/backend/modules/lib/errors';

/**
 * Inspect declared Event business-rejection projection through the actual shared API Problem owners.
 * A literal cause/status list and real trusted error classes protect mapping, privacy and historical classifier compatibility.
 * No HTTP handler, Event operation, datasource or registration transaction is started.
 */
describe('Event business rejection transport', () => {

    /**
     * Iterate the literal Event cause/status mappings through real APIError classification and validated public replies.
     * Require every machine mapping, then use one representative of each status class for private-data and trusted-status mismatch checks.
     * Strict direct projection and final classifier compatibility retain their distinct contracts without mutating the native error.
     */
    it('retains every known Event mapping and one privacy/mismatch basis per status class', () => {

        // Keep expected Event cause/status identities literal instead of deriving the oracle from the generated manifest.
        const mappings = [
            ['EVENT_FULL', 403], ['EVENT_DATE_UPDATES_CLOSED', 403], ['EVENT_DIET_UPDATES_CLOSED', 403],
            ['EVENT_DEADLINE_PASSED', 403], ['EVENT_DATES_INVALID', 400], ['EVENT_TOKEN_USED', 409],
            ['EVENT_ALLERGY_INFO_REQUIRED', 400], ['EVENT_COMMENT_REQUIRED', 400], ['EVENT_MEAL_REQUIRED', 400],
            ['EVENT_VEGETARIAN_CONFLICT', 400], ['EVENT_VEGAN_CONFLICT', 400], ['EVENT_CANCELLATION_CLOSED', 403],
            ['EVENT_TIMEZONE_INVALID', 400], ['EVENT_START_AFTER_END', 400], ['EVENT_DEADLINE_INVALID', 400],
            ['EVENT_LINK_ACCOUNT_REQUIRED', 401],
        ] as const;
        const observedStatuses = new Set<number>();

        // Check every mapping, then retain only one privacy/mismatch representative for each independently expected status.
        for (const [cause, status] of mappings) {

            // Use a real trusted native error for every literal mapping before constructing its closed public reply.
            const native = new APIError('Native private diagnostic', {email: 'private@example.test'}, status, {cause});
            const problem = classifyApiError(native);
            expect(problem).toMatchObject({code: cause, status});
            const body = validatedProblemBody(problem, 'en', 'event-test');
            expect(body).toMatchObject({code: cause, status, messageKey: `api:errors.${cause}`, params: {}});

            // Mapping is checked for every cause; privacy and mismatch behavior need one independent representative per status.
            if (observedStatuses.has(status)) continue;
            observedStatuses.add(status);
            expect(body.detail).not.toBe('Native private diagnostic');
            expect(JSON.stringify(body)).not.toContain('private@example.test');
            expect(native.message).toBe('Native private diagnostic');
            expect(native.status).toBe(status);

            // Historical classifier compatibility keeps the declared Event status,
            // even when an internal caller annotates a different trusted status.
            // Strict direct projections must retain their narrower old contract.
            const mismatched = new APIError('Private mismatch', {}, 418, {cause});
            expect(declaredApiProblem(mismatched)).toBeNull();
            expect(classifyApiError(mismatched)).toMatchObject({code: cause, status});
            expect(classifyApiError(new ExpectedError('Private other class', 'error', 418, {}, {cause})).code)
                .toBe('INTERNAL_ERROR');
        }
    });

    /**
     * Classify matching diagnostic prose, a plain cause-shaped object and an unrelated annotated APIError.
     * Require generic permitted-status mapping only for the trusted ordinary error, and internal failure for untrusted or unrelated cases.
     * No exception message or structural resemblance may manufacture a declared Event policy identity.
     */
    it('never interprets matching prose or external cause-shaped objects as Event policy', () => {

        // Trusted status fallback differs from prose matching, while external cause-shaped values remain untrusted.
        expect(classifyApiError(new APIError('Event is full', {}, 403)).code).toBe('FORBIDDEN');
        expect(classifyApiError({cause: 'EVENT_FULL', status: 403}).code).toBe('INTERNAL_ERROR');
        expect(classifyApiError(new APIError('Other domain', {}, 418, {cause: 'ACCOUNT_INACTIVE'})).code).toBe('INTERNAL_ERROR');
    });
});
