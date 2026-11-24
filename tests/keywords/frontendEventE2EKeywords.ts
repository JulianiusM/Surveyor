/**
 * Builds real Event workflow fixtures through the integrated application's session and versioned creation API.
 * Headers come from the current server session and configured browser origin rather than a copied bearer context.
 * The Event fixture translates historical form inputs into a create-context read and multipart API command, using
 * unique titles, selected explicit audience permission overrides and an optional expired deadline for chronology cases.
 * Audiences without explicit fixture overrides retain the creation context's defaults.
 * No backend permission evaluator, registration or response is mocked; consuming tests own navigation and
 * persisted-behavior assertions.
 */


import type {EventRegistrationReviewCommandContract, NormalizedPermissionChangeReviewContract,
    SessionViewContract} from '../../src/types/shared/ApiSchemas';
import {test} from '@playwright/test';
import type {APIRequestContext, APIResponse} from '@playwright/test';
import {randomUUID} from 'node:crypto';

import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';
import {createE2EEvent, createE2ELogin, initialAudienceAllows} from '../factories/e2eCoreFactory';
import {createResourceViaForm} from './resources/creation';
import {loginForE2E} from './identity/commands';

/**
 * Read the actual current Session response through the supplied Playwright HTTP actor.
 * Require the configured application base URL and construct its Origin plus generated compatibility and any present
 * context/CSRF pair.
 * Return command headers without inventing a bearer identity, registering attendance or selecting domain authority.
 */
export async function frontendEventHeaders(request: APIRequestContext): Promise<Record<string, string>> {
    const session = await (await request.get('/api/v1/session')).json() as SessionViewContract;
    const baseURL = test.info().project.use.baseURL;
    if (!baseURL) throw new Error('Built Event tests require their configured application origin.');
    return {Origin: new URL(baseURL).origin, 'X-Surveyor-Api-Compatibility': apiCompatibility,
        ...(session.context ? {'X-Surveyor-Context': session.context, 'X-CSRF-Token': session.csrfToken!} : {})};
}

/** Exercise the real review and confirmation for attendance prepared by an API fixture. */
export async function confirmFrontendEventAttendance(request: APIRequestContext, eventId: string,
    command: EventRegistrationReviewCommandContract): Promise<APIResponse> {
    const headers = await frontendEventHeaders(request);
    const path = `/api/v1/events/${eventId}/registration/review`;
    const review = await request.post(path, {headers, data: command});
    if (review.status() !== 200) return review;
    const {reviewToken, prospectiveGroupIds} = await review.json() as NormalizedPermissionChangeReviewContract;
    return request.patch(path, {headers, data: {command, acknowledgement: {reviewToken, prospectiveGroupIds}}});
}

/**
 * Sign in through the real application, then create a uniquely named dated Event through the versioned API adapter.
 * Pass historical indexed public/participant permission fields, which replace those audiences' context defaults,
 * and optionally an expired binding deadline while preserving allowed post-deadline updates and other audience defaults.
 * Return the actual creation result; this helper mocks no provider, registration, permission evaluation or persisted
 * resource.
 */
export async function createFrontendEventFixture(request: APIRequestContext, deadline = false) {
    await loginForE2E(request, createE2ELogin());
    const input = createE2EEvent();
    input.title = input.form.title = `P2 Event ${randomUUID().slice(0, 8)}`;
    input.permissions = {groups: [], policies: [
        initialAudienceAllows('profile', 'resource.read', 'self.contribute', 'connections.read', 'connections.manage', 'event.attachments.read'),
        initialAudienceAllows('participant', 'participants.read'),
    ]};
    Object.assign(input.form, {startDate: '2030-06-01', endDate: '2030-06-04',
        bindingDeadline: deadline ? '2000-01-01T00:00' : '',
        allowRegDateUpdatesAfterDeadline: 'on', allowRegDietUpdateAfterDeadline: 'on', allowRegCancelationAfterDeadline: 'on'});
    return createResourceViaForm(request, input);
}
