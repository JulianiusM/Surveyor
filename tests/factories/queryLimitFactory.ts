/**
 * Owns the scalar input/expected-output fixture used by list-limit admission tests.
 * A numeric string, endpoint default, endpoint maximum and independent expected result describe one admitted limit
 * decision.
 * Explicit overrides let cases isolate malformed, absent, negative or oversized inputs without calling the production
 * coercion helper here.
 * This factory has no HTTP query parsing, authorization or database-query responsibility.
 */

import type {QueryLimitCase} from '../../src/types/tests/TestDomainTypes';

/**
 * Build one independent list-limit input/default/cap/expected-result case.
 * Optional overrides replace individual scalar fields without invoking coercion, allowing callers to isolate a single
 * admission rule.
 * The returned object is fresh; endpoint query parsing and database work are outside this fixture.
 */
export function createQueryLimitCase(overrides: Partial<QueryLimitCase> = {}): QueryLimitCase {
    const baseCase: QueryLimitCase = {
        description: 'uses the requested API limit when it is within bounds',
        input: '12',
        defaultLimit: 10,
        maxLimit: 25,
        expectedLimit: 12,
    };

    return {
        ...baseCase,
        ...overrides,
    };
}
