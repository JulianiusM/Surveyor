/**
 * Builds the minimal Express request projection consumed by direct controller integration cases.
 * Callers choose submitted body data and an optional Profile ID; the default body supplies only ordinary root
 * metadata.
 * The cast does not create middleware, authenticate an actor or supply HTTP/session lifecycle guarantees.
 * Use the real routed fixtures for decoding, CSRF, captured-session and response-delivery assertions.
 */

import type {ApiActionFactoryCreateApiRequestOverridesBodyProfileId} from '../../src/types/tests/TestIdentityTypes';
import type {Request} from 'express';

/**
 * Build the minimal request projection for direct controller cases from optional body/Profile overrides.
 * A nullish body uses the ordinary title fixture, and a truthy profileId supplies a minimal session Profile reference.
 * The Request assertion creates no Express pipeline, authenticated Session, CSRF context or response lifecycle.
 */
export function createApiRequest(overrides: ApiActionFactoryCreateApiRequestOverridesBodyProfileId = {}): Request {
    return {
        body: overrides.body ?? {title: 'Summer Camp'},
        session: {
            profile: overrides.profileId ? {id: overrides.profileId} : undefined,
        },
    } as Request;
}
