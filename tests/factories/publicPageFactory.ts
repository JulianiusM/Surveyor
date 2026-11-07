import type {PublicPageCase} from '../../src/types/TestDomainTypes';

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
