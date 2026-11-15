/**
 * Provides real account login, Profile creation/selection and scoped guest registration for E2E workflows.
 * Each command obtains current Session-derived request evidence through the common HTTP keyword and requires the actual application response; no unchecked identity row or alternative authentication route is used.
 * The configured actor and resource operations retain authority, validation, Session effects and uncertain-delivery behavior. Browser journeys own their fixture lifetime and cleanup.
 */

import type {GuestRegistrationInputContract} from '../../../src/types/shared/ApiSchemas';
import type {E2ELoginCredentials} from '../../../src/types/tests/TestIdentityTypes';
import {expect, type APIRequestContext} from '@playwright/test';
import {commandHeadersForE2E} from '../transport/http';

/**
 * Submit the supplied configured username/password through the application's protected JSON login command.
 * Obtain actual current Session admission headers first and require HTTP 200 from the single request.
 * This signs in an existing account, creates no registration and never retries an uncertain identity mutation.
 */
export async function loginForE2E(request: APIRequestContext, credentials: E2ELoginCredentials): Promise<void> {

    // Fixture setup uses the same protected JSON command as the production page.
    // Reading session admission supplies its current CSRF/context pair; writes are
    // single attempts, so an uncertain response never silently replays a command.
    const response = await request.post('/api/v1/auth/login', {
        headers: await commandHeadersForE2E(request),
        data: {username: credentials.username, password: credentials.password},
    });
    expect(response.status(), await response.text()).toBe(200);
}

/**
 * Create an additional named Profile through the current actor's protected versioned operation.
 * Read actual command headers and require the single POST to succeed; the existing operation retains the selected Profile.
 * This helper returns no synthetic identity and does not bypass ownership, validation or Session admission.
 */
export async function createProfileForE2E(request: APIRequestContext, name: string): Promise<void> {
    const response = await request.post('/api/v1/profiles', {headers: await commandHeadersForE2E(request), data: {name}});
    expect(response.status(), await response.text()).toBe(200);
}

/**
 * Select the supplied real owned Profile through the protected identity transition.
 * Send its identifier with actual current command evidence and require HTTP 200.
 * The production operation owns control and Session effects; the helper performs no direct persistence or automatic replay.
 */
export async function selectProfileForE2E(request: APIRequestContext, profileId: string): Promise<void> {
    const response = await request.put('/api/v1/auth/profile', {headers: await commandHeadersForE2E(request), data: {profileId}});
    expect(response.status(), await response.text()).toBe(200);
}

/**
 * Submit canonical guest-registration input to the supplied collection/resource's scoped identity command.
 * Use actual current Session headers and require the single response to succeed.
 * The feature owns resource admission and guest persistence; this helper creates no alternate guest route or authority decision.
 */
export async function registerGuestForE2E(request: APIRequestContext, collection: string, id: string,
    input: GuestRegistrationInputContract): Promise<void> {
    const response = await request.post(`/api/v1/${collection}/${id}/guest`, {
        headers: await commandHeadersForE2E(request), data: input,
    });
    expect(response.status(), await response.text()).toBe(200);
}
