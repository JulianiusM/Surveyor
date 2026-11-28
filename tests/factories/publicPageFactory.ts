/**
 * Defines the public landing-page expectation used by reviewed Help browser availability checks.
 * A document path, expected status and visible product text describe the independently expected response; overrides
 * select another explicit page case.
 * The factory performs no HTTP request or DOM substitution and does not make browser assertions on its own.
 * Application setup, real navigation and observation remain with the consuming browser fixture.
 */

import type {PublicPageCase} from '../../src/types/tests/TestDomainTypes';

/**
 * Build an independently expected public-document response case, applying explicit overrides last.
 * The defaults describe the landing route, successful status and visible product text; no response is fetched or
 * rendered here.
 * Consumers own actual browser navigation and must compare their observation against these supplied expectations.
 */
export function createPublicPageCase(overrides: Partial<PublicPageCase> = {}): PublicPageCase {
    return {
        description: 'renders the public landing page',
        path: '/',
        expectedStatus: 200,
        expectedText: 'Organize and coordinate group activities',
        textMatch: 'contains',
        ...overrides,
    };
}
