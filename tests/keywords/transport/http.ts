/**
 * Owns current Session-derived E2E command evidence and bounded actual HTTP/document response observations.
 * Headers come from successful current-Session reads, the real response origin, generated compatibility and present
 * locale/context/CSRF data. Problem assertions inspect structured private failures; document extraction reads the delivered bootstrap script.
 * These helpers implement no feature endpoint, identity validity, permission result or database fixture and never replay an uncertain mutation.
 */

import type {SessionViewContract} from '../../../src/types/shared/ApiSchemas';
import type {FrontendBootstrap} from '../../../src/types/shared/FrontendTypes';
import {expect, type APIRequestContext, type APIResponse} from '@playwright/test';
import {apiCompatibility} from '../../../.generated/api/v1/policy.mjs';

/**
 * Read the actual current Session for this Playwright HTTP actor and require successful admission.
 * Return the response origin, generated compatibility, actual locale and the present context/CSRF pair; an anonymous null context contributes no invented pair.
 * Headers are request evidence, not domain permission. The read changes no selected Profile or command outcome.
 */
export async function commandHeadersForE2E(request: APIRequestContext): Promise<Record<string, string>> {

    // Current Session delivery is the only source of actor/locale/CSRF evidence for this request context.
    const response = await request.get('/api/v1/session');
    expect(response.status()).toBe(200);
    const session = await response.json() as SessionViewContract;

    // Anonymous null context contributes no invented CSRF pair; origin comes from this actual response.
    return {Origin: new URL(response.url()).origin, 'X-Surveyor-Api-Compatibility': apiCompatibility,
        'X-Surveyor-Locale': session.locale,
        ...(session.context === null ? {} : {'X-Surveyor-Context': session.context, 'X-CSRF-Token': session.csrfToken!})};
}

/**
 * Extract the actual serialized frontend bootstrap from the supplied delivered HTML document.
 * Require the expected script payload and parse its JSON, leaving browser hydration and independent privacy/shape assertions to callers.
 * The helper invents no successful entry, capability or Session and performs no navigation or mutation.
 */
export function frontendDocumentState(html: string): FrontendBootstrap {

    // Extract only the delivered bootstrap payload; a missing marker must fail rather than manufacturing successful entry.
    const serialized = html.match(/<script id="surveyor-frontend-state" type="application\/json">([^<]+)<\/script>/u)?.[1];
    expect(serialized).toBeTruthy();
    return JSON.parse(serialized!) as FrontendBootstrap;
}

/**
 * Require the supplied actual response's expected status/code and safe structured Problem transport.
 * Check Problem content type, absent redirect, no-store metadata and public request/message identities while retaining other body fields for separate assertions.
 * This consumes one response without hiding business refusal, following a redirect or treating an error as a successful command.
 */
export async function expectApiProblem(response: APIResponse, status: number, code: string): Promise<void> {
    expect(response.status()).toBe(status);
    expect(response.headers()['content-type']).toContain('application/problem+json');
    expect(response.headers().location).toBeUndefined();
    expect(response.headers()['cache-control']).toContain('no-store');
    expect(await response.json()).toMatchObject({status, code, requestId: expect.any(String), messageKey: expect.any(String)});
}
