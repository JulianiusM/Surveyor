/**
 * Exercises canonical built document and output boundaries after the frontend route cutover.
 * Actual Help hydration retains query/locale/fragment; archived Event fixtures retain saved proof bytes, export access
 * and inherited child restrictions.
 * Other cases reject retired routes and missing-asset fallbacks, while authorized Activity export remains a standalone
 * document.
 * Requests use the integrated backend and prepared disposable E2E database; a separate anonymous context tests proof
 * denial and is always closed.
 */


import type {FinanceViewContract} from '../../src/types/shared/ApiSchemas';
import {expect, test} from '@playwright/test';
import {createE2EActivityPlan, createE2EEvent, createE2ELogin, createE2EPackingList} from '../factories/e2eCoreFactory';
import {commandHeadersForE2E} from '../keywords/transport/http';
import {createResourceViaForm} from '../keywords/resources/creation';
import {loginForE2E} from '../keywords/identity/commands';
import {
    createFinancePoolFixture, financeFixtureRequest, submitFinanceInvoiceFixture,
} from '../keywords/frontendFinanceE2EKeywords';


/**
 * Navigate the built Help document with a German article selection and fragment.
 * Require the canonical URL, actual hydration marker and German document language without intercepting delivery.
 * This protects document/query/locale adoption, not complete translated article content or visual parity.
 */
test('canonical Help query, locale and fragment hydrate through the actual document route', async ({page}) => {

    // URL preservation and hydration must agree on the actual localized document entry.
    await page.goto('/help?doc=packing_lists&locale=de#packlisten');
    await expect(page).toHaveURL(/\/help\?doc=packing_lists&locale=de#packlisten$/u);
    await expect(page.locator('[data-frontend-hydrated="true"]')).toBeAttached();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
});

/**
 * Create actual Event, organizer invoice/proof and linked Packing records before archiving the parent.
 * Require child restore refusal while the child document remains readable, and compare exact saved proof bytes through document and API routes.
 * Check PDF export signature and anonymous proof denial with an independently owned context that closes in finally; archive must not become file deletion.
 */
test('archiving preserves saved proof bytes, export access and inherited child state', async ({request, browser, baseURL}) => {

    // Persist a real invoice proof and linked child before changing the parent's lifecycle state.
    await loginForE2E(request, createE2ELogin());
    const event = await createResourceViaForm(request, createE2EEvent());
    const poolId = await createFinancePoolFixture(request, event.id, {name: 'Retained archival proofs'});
    const bytes = Buffer.from('%PDF-1.4\nRetained archival receipt\n%%EOF');
    await submitFinanceInvoiceFixture(request, `/api/v1/events/${event.id}/finance/pools/${poolId}/invoices/organizer`,
        {amount: '15', description: 'Retained archived cost'}, {name: 'archival.pdf', mimeType: 'application/pdf', buffer: bytes});
    const view = await financeFixtureRequest(request, 'GET', `/api/v1/events/${event.id}/finance/organizer`);
    const finance = await view.json() as FinanceViewContract;
    const invoice = finance.invoices.find(value => value.poolId === poolId)!;
    expect(invoice.proofUrl).toBeTruthy();
    const proofUrl = invoice.proofUrl!;
    const input = createE2EPackingList();
    input.createPath += `?eventId=${event.id}`;
    const child = await createResourceViaForm(request, input);

    // Inherited archival blocks restoring just the child without turning its ordinary document into a missing resource.
    const archived = await request.post(`/api/v1/events/${event.id}/archive`,
        {headers: await commandHeadersForE2E(request)});
    expect(archived.status(), await archived.text()).toBe(200);
    const restoreChild = await request.post(`/api/v1/packing-lists/${child.id}/restore`,
        {headers: await commandHeadersForE2E(request)});
    expect(restoreChild.status()).toBe(409);
    expect((await request.get(child.path)).status()).toBe(200);

    // The rendered proof is an ordinary browser link. Its document route must
    // authorize the current actor without JavaScript-only context headers.
    expect(proofUrl).toBe(`/event/${event.id}/invoice-pools/${poolId}/invoices/${invoice.id}/proof`);
    const proof = await request.get(proofUrl);
    expect(proof.status()).toBe(200);
    expect(await proof.body()).toEqual(bytes);
    expect(proof.headers()['cache-control']).toContain('no-store');
    const apiProof = await financeFixtureRequest(request, 'GET',
        `/api/v1/events/${event.id}/finance/pools/${poolId}/invoices/${invoice.id}/proof`);
    expect(apiProof.status()).toBe(200);
    expect(await apiProof.body()).toEqual(bytes);
    const pdf = await request.get(event.path + '/export/participants');
    expect(pdf.status()).toBe(200);
    expect((await pdf.body()).subarray(0, 4).toString()).toBe('%PDF');

    // A separate anonymous actor receives no retained proof access merely because the file still exists.
    const anonymous = await browser.newContext({baseURL});
    try {
        const denied = await anonymous.request.get(proofUrl);
        expect(denied.status()).toBe(403);
        expect(await denied.json()).toMatchObject({code: 'FORBIDDEN', status: 403});
    } finally { await anonymous.close(); }
});

/**
 * Request the exact retired document/API aliases with redirects disabled, then submit the retired login write.
 * Require every response to remain404 with no Location header rather than silently redirecting or accepting a command.
 * The integrated router supplies actual responses; no local alias matcher manufactures the result.
 */
test('retired routes cannot redirect or accept writes', async ({request}) => {

    // Disable redirect following so an obsolete alias cannot hide behind a successful canonical page.
    for (const path of ['/frontend-pilot/help?doc=packing_lists&locale=de', '/home',
        '/frontend-pilot//outside.example/path?x=1', '/api/event/retired/invoice-pools/retired/invoices/retired/proof']) {
        const alias = await request.get(path, {maxRedirects: 0});
        expect(alias.status()).toBe(404);
        expect(alias.headers().location).toBeUndefined();
    }
    const retired = await request.post('/frontend-pilot/users/login', {data: {}, maxRedirects: 0});
    expect(retired.status()).toBe(404);
    expect(retired.headers().location).toBeUndefined();
});

/**
 * Request an absent canonical application asset through the integrated backend.
 * Require404 plain text, no-store, no Set-Cookie and no frontend document marker in the body.
 * The case protects the asset failure boundary without treating a missing file as a hydrated application page.
 */
test('missing assets retain their plain uncached response without establishing a session', async ({request}) => {

    // An absent static file must retain its own failure response instead of falling through to the application shell.
    const asset = await request.get('/app/assets/missing-cutover.js');
    expect(asset.status()).toBe(404);
    expect(asset.headers()['content-type']).toContain('text/plain');
    expect(asset.headers()['cache-control']).toBe('no-store');
    expect(asset.headers()['set-cookie']).toBeUndefined();
    expect(await asset.text()).not.toContain('surveyor-frontend');
});

/**
 * Create an actual standalone Activity plan with the authenticated request fixture.
 * Read its schedule output as an ordinary document without JavaScript-only command headers.
 * Require successful HTML containing the saved slot title, retaining the existing export grant and output boundary.
 */
test('Activity schedule export retains its authorized standalone document response', async ({request}) => {
    await loginForE2E(request, createE2ELogin());

    // Output routes reuse existing method grants; neither a document nor a saved
    // image bookmark needs the JavaScript API's compatibility/CSRF headers.
    const activity = await createResourceViaForm(request, createE2EActivityPlan());
    const schedule = await request.get(activity.path + '/export/schedule');
    expect(schedule.status()).toBe(200);
    expect(schedule.headers()['content-type']).toContain('text/html');
    expect(await schedule.text()).toContain('Breakfast help');
});
