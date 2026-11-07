import type {ApiActionFactoryCreateApiRequestOverridesBodyProfileId} from '../../src/types/TestIdentityTypes';
import type {Request} from 'express';

export function createApiRequest(overrides: ApiActionFactoryCreateApiRequestOverridesBodyProfileId = {}): Request {
    return {
        body: overrides.body ?? {title: 'Summer Camp'},
        session: {
            profile: overrides.profileId ? {id: overrides.profileId} : undefined,
        },
    } as Request;
}
