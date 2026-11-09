import {describe, expect, it} from 'vitest';
import {coerceLimit, SQL_ALLOW_LIST} from '../../src/backend/modules/lib/util';
import {createQueryLimitCase} from '../factories/queryLimitFactory';

describe('API contract behavior suite', () => {
    describe('list limit input shaping', () => {

        // Canary: protects a high-value production behavior while avoiding private implementation details.
        it('uses the requested API limit when it is within bounds', () => {
            const limitCase = createQueryLimitCase();
            expect(coerceLimit(limitCase.input, limitCase.defaultLimit, limitCase.maxLimit)).toBe(limitCase.expectedLimit);
        });

        // Canary: protects a high-value production behavior while avoiding private implementation details.
        it('falls back to the endpoint default for non-numeric limits', () => {
            const limitCase = createQueryLimitCase({input: 'many', expectedLimit: 10});
            expect(coerceLimit(limitCase.input, limitCase.defaultLimit, limitCase.maxLimit)).toBe(limitCase.expectedLimit);
        });

        // Canary: protects a high-value production behavior while avoiding private implementation details.
        it('caps list limits at the endpoint maximum to protect expensive queries', () => {
            const limitCase = createQueryLimitCase({input: '26', expectedLimit: 25});
            expect(coerceLimit(limitCase.input, limitCase.defaultLimit, limitCase.maxLimit)).toBe(limitCase.expectedLimit);
        });

        // Canary: protects a high-value production behavior while avoiding private implementation details.
        it('uses endpoint-specific defaults for optional list limits', () => {
            const limitCase = createQueryLimitCase({input: undefined, defaultLimit: 50, maxLimit: 100, expectedLimit: 50});
            expect(coerceLimit(limitCase.input, limitCase.defaultLimit, limitCase.maxLimit)).toBe(limitCase.expectedLimit);
        });

        // Canary: protects a high-value production behavior while avoiding private implementation details.
        it('raises empty and non-positive list limits to the minimum page size', () => {
            for (const input of ['', '0', '-1']) expect(coerceLimit(input, 10, 50), input).toBe(1);
        });
    });

    describe('search query allow-list contract', () => {

        // Canary: protects a high-value production behavior while avoiding private implementation details.
        it('allows ordinary names used by user and entity search endpoints', () => {
            for (const input of ['summer camp', 'camper@example.com', 'alex+driver-1']) {
                expect(SQL_ALLOW_LIST.test(input), input).toBe(true);
            }
        });

        // Canary: protects a high-value production behavior while avoiding private implementation details.
        it('rejects very short broad searches that would create noisy scans', () => {
            expect(SQL_ALLOW_LIST.test('ab')).toBe(false);
        });

        // Canary: protects a high-value production behavior while avoiding private implementation details.
        it('rejects SQL wildcard and statement characters from search input', () => {
            expect(SQL_ALLOW_LIST.test("%' OR 1=1 --")).toBe(false);
        });
    });
});
