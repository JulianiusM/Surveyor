import type {QueryLimitCase} from '../../src/types/TestDomainTypes';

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
