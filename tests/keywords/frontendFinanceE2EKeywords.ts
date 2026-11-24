/**
 * Provides real HTTP and hydrated-browser steps for integrated finance workflows.
 * Commands renew actor/CSRF context, create actual guest registrations/pools/receipts, and read saved finance
 * projections rather than infer creation from uncertain delivery.
 * Pool identity is discovered from the authorized organizer view, while multipart proof bytes and response statuses
 * remain observable.
 * CDP observation bounds event lifetime; scenarios retain response interception and delivery cleanup ownership.
 * The helpers neither replace financial calculations nor choose authority; source routes, operations and persistence
 * retain those decisions.
 */


import type {
    FinanceOrganizerInvoiceInputContract,
    FinancePoolCreateInputContract,
    FinanceViewContract,
    GuestRegistrationInputContract,
} from '../../src/types/shared/ApiSchemas';
import {confirmFrontendEventAttendance, frontendEventHeaders} from './frontendEventE2EKeywords';
import {waitForFrontendHydration} from './frontendDynamicKeywords';
import type {Page, Locator, CDPSession} from '@playwright/test';
import type {TestPausedNetworkRequest, TestWorkflowHttpMethod} from '../../src/types/tests/TestFrontendTypes';
import type {TestValueConsumer} from '../../src/types/tests/TestTypes';
import type {FrontendFinanceE2EKeywordsSubmitFinanceInvoiceFixtureProofNameMimeType} from '../../src/types/tests/TestInvoiceTypes';

import {expect, type APIRequestContext} from '@playwright/test';
import {commandHeadersForE2E} from './transport/http';

/**
 * Observe the first actual CDP response pause while the caller retains interception and HTTP cleanup ownership.
 * Capture its request ID through onPaused immediately, including when the gesture later rejects before waitForPause.
 * Wait under Playwright's current test deadline; closure or a missing event fails instead of leaving a raw promise.
 * Dispose both exact listeners in the caller's finally, which still chooses whether to continue or fail delivery.
 */
export function observeFinanceResponsePause(interception: CDPSession,
    onPaused: TestValueConsumer<TestPausedNetworkRequest>) {
    let captured: TestPausedNetworkRequest | undefined;
    let failure: Error | undefined;
    interception.once('Fetch.requestPaused', rememberPaused);
    interception.once('close', sessionClosed);
    return {

        /** Require one actual pause before the current native test deadline, without extending its remaining budget. */
        async waitForPause(): Promise<TestPausedNetworkRequest> {
            await expect.poll(readPaused, {timeout: 0, message: 'Expected the actual Finance response to pause before delivery.'}).toBeDefined();
            return captured!;
        },

        /** Retire this observation without continuing, failing or otherwise changing the caller's paused HTTP response. */
        dispose(): void {
            interception.off('Fetch.requestPaused', rememberPaused);
            interception.off('close', sessionClosed);
        },
    };

    /** Retain the first real payload and transfer its cleanup identity before any awaiting browser action can reject. */
    function rememberPaused(request: TestPausedNetworkRequest): void {
        captured = request;
        onPaused(request);
    }

    /** Make a closed interception fail its pending observation rather than waiting for an event that can no longer arrive. */
    function sessionClosed(): void {
        failure = new Error('Finance response interception closed before the expected pause was observed.');
    }

    /** Read only captured evidence; Playwright retries absence, while a session failure propagates immediately. */
    function readPaused(): TestPausedNetworkRequest | undefined {
        if (failure) throw failure;
        return captured;
    }
}

/**
 * Send the selected real finance HTTP operation with freshly read current command headers.
 * Preserve the supplied request options and allow their explicit headers to override defaults before returning the
 * actual response.
 * The caller checks status/body; this helper retries no command and supplies no calculated or persisted result.
 */
export async function financeFixtureRequest(request: APIRequestContext, method: TestWorkflowHttpMethod,
    path: string, options: Parameters<APIRequestContext['fetch']>[1] = {}) {
    return request.fetch(path, {...options, method,
        headers: {...await commandHeadersForE2E(request), ...options.headers}});
}

/**
 * Create the named real Guest through the Event guest API, then register its attendance and dietary selection.
 * Obtain command headers independently for each operation because Guest creation changes the admitted Session actor.
 * Require both actual status200 receipts; reject rather than inferring successful identity or attendance from intended
 * input.
 */
export async function registerFinanceParticipantFixture(request: APIRequestContext, eventId: string, name: string, email?: string): Promise<void> {
    const guest = await financeFixtureRequest(request, 'POST', `/api/v1/events/${eventId}/guest`, {
        data: {username: name, email: email ?? null} satisfies GuestRegistrationInputContract,
    });
    expect(guest.status()).toBe(200);
    const registration = await confirmFrontendEventAttendance(request, eventId, {kind: 'save',
        input: {arrivalDate: '2030-06-01', departureDate: '2030-06-04', dietary: ['MEAT']},
    });
    expect(registration.status()).toBe(200);
}

/**
 * Submit the supplied participant/organizer invoice metadata as multipart JSON with the optional original proof
 * descriptor.
 * Use the selected actual API path and current command headers, then require the real success status with response
 * text as failure evidence.
 * The helper calculates no amount, fabricates no invoice identity and never retries uncertain delivery.
 */
export async function submitFinanceInvoiceFixture(request: APIRequestContext, path: string,
    input: FinanceOrganizerInvoiceInputContract,
    proof?: FrontendFinanceE2EKeywordsSubmitFinanceInvoiceFixtureProofNameMimeType): Promise<void> {
    const response = await financeFixtureRequest(request, 'POST', path, {
        multipart: {data: JSON.stringify(input), ...(proof ? {proof} : {})},
    });
    expect(response.status(), await response.text()).toBe(200);
}

/**
 * Create a pool through the actual finance API using explicit ordinary defaults and caller overrides.
 * Require the command receipt, read the authorized organizer view and require one exact name match before returning
 * its saved ID.
 * The supplied name must identify this fixture uniquely; no ID is guessed from a command receipt or reconstructed from
 * local state.
 */
export async function createFinancePoolFixture(request: APIRequestContext, eventId: string,
    input: Pick<FinancePoolCreateInputContract, 'name'> & Partial<FinancePoolCreateInputContract>): Promise<string> {
    const response = await financeFixtureRequest(request, 'POST', `/api/v1/events/${eventId}/finance/pools`, {data: {
            distribution: 'EQUAL', status: 'OPEN', isDefault: false, assignAll: true, subtractPersonalInvoices: true,
            sendCalculationEmails: false, roundUpShares: false, registrations: [], ...input,
        }});
    expect(response.status()).toBe(200);
    const read = await financeFixtureRequest(request, 'GET', `/api/v1/events/${eventId}/finance/organizer`);
    expect(read.status()).toBe(200);
    const view: FinanceViewContract = await read.json();
    const matches = view.pools.filter(pool => pool.name === input.name);
    expect(matches).toHaveLength(1);
    return matches[0]!.id;
}

/**
 * Read the selected actual organizer or participant finance projection for the supplied Event.
 * Supply current Session-derived headers through the existing request helpers and require a successful HTTP response.
 * Return the actual JSON without calculating balances, treating a page cache as authority or repeating a creation
 * command.
 */
export async function readFinanceForE2E(request: APIRequestContext, eventId: string, organizer = true): Promise<FinanceViewContract> {
    const response = await financeFixtureRequest(request, 'GET', `/api/v1/events/${eventId}/finance${organizer ? '/organizer' : ''}`, {
        headers: await frontendEventHeaders(request),
    });
    expect(response.status()).toBe(200);
    return response.json();
}

/**
 * Navigate the real browser to the Event organizer page with the requested language and wait for actual hydration.
 * Locate the saved pool by ID, require its first disclosure toggle and expand only when not already open.
 * Return the actual pool locator without changing saved finance data or assuming disclosure proves command authority.
 */
export async function openFinancePoolForE2E(page: Page, eventId: string, poolId: string, locale = 'en'): Promise<Locator> {
    await page.goto(`/event/${eventId}/admin?locale=${locale}`, {waitUntil: 'domcontentloaded'});
    await waitForFrontendHydration(page);
    const pool = page.locator(`[data-finance-pool="${poolId}"]`);
    const toggle = pool.locator('.accordion-button').first();
    await expect(toggle).toBeVisible();
    if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
    return pool;
}
