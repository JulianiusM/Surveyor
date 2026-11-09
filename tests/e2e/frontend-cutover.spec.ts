import {expect, test} from '@playwright/test';
import {createE2EActivityPlan, createE2EEvent, createE2ELogin, createE2EPackingList} from '../factories/e2eCoreFactory';
import {commandHeadersForE2E, createResourceViaForm, loginForE2E} from '../keywords/e2eCoreKeywords';
import {
    createFinancePoolFixture, financeFixtureRequest, submitFinanceInvoiceFixture,
} from '../keywords/frontendFinanceE2EKeywords';
import type {components} from '../../src/types/api/v1';

test('canonical Help query, locale and fragment hydrate through the actual document route', async ({page}) => {
    await page.goto('/help?doc=packing_lists&locale=de#packlisten');
    await expect(page).toHaveURL(/\/help\?doc=packing_lists&locale=de#packlisten$/u);
    await expect(page.locator('[data-frontend-hydrated="true"]')).toBeAttached();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
});

test('archiving preserves saved proof bytes, export access and inherited child state', async ({request, browser, baseURL}) => {
    await loginForE2E(request, createE2ELogin());
    const event = await createResourceViaForm(request, createE2EEvent());
    const poolId = await createFinancePoolFixture(request, event.id, {name: 'Retained archival proofs'});
    const bytes = Buffer.from('%PDF-1.4\nRetained archival receipt\n%%EOF');
    await submitFinanceInvoiceFixture(request, `/api/v1/events/${event.id}/finance/pools/${poolId}/invoices/organizer`,
        {amount: '15', description: 'Retained archived cost'}, {name: 'archival.pdf', mimeType: 'application/pdf', buffer: bytes});
    const view = await financeFixtureRequest(request, 'GET', `/api/v1/events/${event.id}/finance/organizer`);
    const finance = await view.json() as components['schemas']['FinanceView'];
    const invoice = finance.invoices.find(value => value.poolId === poolId)!;
    expect(invoice.proofUrl).toBeTruthy();
    const proofUrl = invoice.proofUrl!;
    const input = createE2EPackingList();
    input.createPath += `?eventId=${event.id}`;
    const child = await createResourceViaForm(request, input);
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
    const anonymous = await browser.newContext({baseURL});
    try { expect((await anonymous.request.get(proofUrl)).status()).toBe(401); }
    finally { await anonymous.close(); }
});

test('retired routes cannot redirect or accept writes', async ({request}) => {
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

test('missing assets retain their plain uncached response without establishing a session', async ({request}) => {
    const asset = await request.get('/app/assets/missing-cutover.js');
    expect(asset.status()).toBe(404);
    expect(asset.headers()['content-type']).toContain('text/plain');
    expect(asset.headers()['cache-control']).toBe('no-store');
    expect(asset.headers()['set-cookie']).toBeUndefined();
    expect(await asset.text()).not.toContain('surveyor-frontend');
});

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
