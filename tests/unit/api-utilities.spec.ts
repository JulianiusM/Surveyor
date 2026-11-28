/**
 * Exercises the production scalar admission helpers shared by list/search endpoints without HTTP or database setup.
 * Endpoint-specific defaults and caps are supplied explicitly to distinguish numeric coercion from minimum/maximum
 * admission.
 * Search examples protect ordinary names and addresses while rejecting broad short inputs, wildcard characters and
 * statement fragments.
 * These assertions establish the helper contract; endpoint authorization and parameter-schema integration remain with
 * their respective suites.
 */

import {describe, expect, it} from 'vitest';
import {coerceLimit, SQL_ALLOW_LIST} from '../../src/backend/modules/permissions/management/candidateQuery';
import {createQueryLimitCase} from '../factories/queryLimitFactory';

/**
 * Inspect the actual shared scalar limit and search-expression helpers used by API callers.
 * Nested groups supply endpoint-specific bounds and literal admitted/refused search examples independently.
 * These pure helper checks establish no endpoint authorization, HTTP parameter decoding or database query execution.
 */
describe('API contract behavior suite', () => {

    /**
     * Inspect Number-based list-limit shaping with explicit endpoint defaults and caps.
     * Cases distinguish finite requested values, nonnumeric/absent defaults and empty/nonpositive minimum shaping.
     * The fixture states expected results directly and does not call production coercion to construct its oracle.
     */
    describe('list limit input shaping', () => {

        /**
         * Use the independent default limit fixture containing a numeric string within its supplied endpoint bounds.
         * Require actual coerceLimit output to equal the explicitly stored expectedLimit.
         * The case exercises scalar shaping without decoding an HTTP query or starting the later list query.
         */
        it('uses the requested API limit when it is within bounds', () => {

            // Read an independently expected bounded numeric request before invoking production shaping.
            const limitCase = createQueryLimitCase();
            expect(coerceLimit(limitCase.input, limitCase.defaultLimit, limitCase.maxLimit)).toBe(limitCase.expectedLimit);
        });

        /**
         * Replace only the fixture input with nonnumeric text and its expected result with the supplied default of 10.
         * Require actual Number-based shaping to select that endpoint default.
         * Malformed numeric input remains distinct from empty or nonpositive finite values selecting the minimum.
         */
        it('falls back to the endpoint default for non-numeric limits', () => {

            // The fixture supplies both malformed input and its endpoint-specific expected fallback.
            const limitCase = createQueryLimitCase({input: 'many', expectedLimit: 10});
            expect(coerceLimit(limitCase.input, limitCase.defaultLimit, limitCase.maxLimit)).toBe(limitCase.expectedLimit);
        });

        /**
         * Request 26 against the fixture's explicit endpoint maximum of 25.
         * Require the actual shared shaper to return the independently supplied capped result.
         * This observes the scalar cap before later expensive query work without executing a query.
         */
        it('caps list limits at the endpoint maximum to protect expensive queries', () => {

            // The fixture expected cap stays literal while the actual helper applies the endpoint bounds.
            const limitCase = createQueryLimitCase({input: '26', expectedLimit: 25});
            expect(coerceLimit(limitCase.input, limitCase.defaultLimit, limitCase.maxLimit)).toBe(limitCase.expectedLimit);
        });

        /**
         * Supply an absent optional value with an endpoint-specific default of 50 and maximum of 100.
         * Require the actual shared shaper to retain that default rather than another endpoint configuration.
         * The independent fixture owns expectedLimit; no request parser or endpoint permission is exercised.
         */
        it('uses endpoint-specific defaults for optional list limits', () => {

            // Use explicit optional-input/default/cap values so endpoint settings cannot be confused.
            const limitCase = createQueryLimitCase({input: undefined, defaultLimit: 50, maxLimit: 100, expectedLimit: 50});
            expect(coerceLimit(limitCase.input, limitCase.defaultLimit, limitCase.maxLimit)).toBe(limitCase.expectedLimit);
        });

        /**
         * Pass empty text, zero and a negative numeric string through the same actual shaper.
         * Require each finite Number conversion to reach the literal minimum of 1 instead of the malformed-input default.
         * The case keeps all explicit inputs and expected results independent from implementation calculations.
         */
        it('raises empty and non-positive list limits to the minimum page size', () => {

            // Empty and nonpositive finite conversions share the minimum outcome, separate from nonnumeric defaulting.
            for (const input of ['', '0', '-1']) expect(coerceLimit(input, 10, 50), input).toBe(1);
        });
    });

    /**
     * Inspect the production search allow-list with literal ordinary and rejected input examples.
     * Names/address punctuation must remain usable while a short fragment and a wildcard/statement sample fail.
     * This finite expression check does not establish SQL parameter binding or general query-security correctness.
     */
    describe('search query allow-list contract', () => {

        /**
         * Pass literal ordinary search names and address punctuation through the production expression.
         * Require each supplied sample to match without normalizing or replacing its text.
         * This preserves these admitted examples without implying source visibility or executing a LIKE query.
         */
        it('allows ordinary names used by user and entity search endpoints', () => {

            // Each ordinary name/address example must match the real expression independently.
            for (const input of ['summer camp', 'camper@example.com', 'alex+driver-1']) {
                expect(SQL_ALLOW_LIST.test(input), input).toBe(true);
            }
        });

        /**
         * Test the literal two-character ordinary fragment against the actual search expression.
         * Require refusal despite the absence of wildcard or statement punctuation.
         * This isolates the existing minimum-length rule from character admission and database work.
         */
        it('rejects very short broad searches that would create noisy scans', () => {
            expect(SQL_ALLOW_LIST.test('ab')).toBe(false);
        });

        /**
         * Test one literal wildcard/statement-shaped sample against the actual search expression.
         * Require refusal of that supplied text rather than broadening a later search predicate.
         * The assertion covers this expression example, without claiming general SQL injection prevention.
         */
        it('rejects SQL wildcard and statement characters from search input', () => {
            expect(SQL_ALLOW_LIST.test("%' OR 1=1 --")).toBe(false);
        });
    });
});
