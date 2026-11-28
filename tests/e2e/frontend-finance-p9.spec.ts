/**
 * Exercises saved Finance calculations, signed settlements, revision conflicts, takeover changes and local-input rollback.
 * Real guest registrations and original receipts establish literal refund/payment expectations; browser confirmation
 * and subsequent admitted reads distinguish previews, accepted writes, saved transfers and pending source changes.
 * Export cases follow both retained PDF links and inspect download/HTTP signatures and privacy; notification observes
 * the command's returned recipient count.
 * Controlled CDP loss, German/phone/touch surfaces and explicit inspection protect uncertain results from replay.
 * Caller-owned guest contexts and interception gates retain their current teardown after scene preparation.
 */

import type {EventParticipantsContract} from '../../src/types/shared/ApiSchemas';
import {openFinancePoolForE2E as openPool} from '../keywords/frontendFinanceE2EKeywords';
import {readFinanceForE2E as readFinance} from '../keywords/frontendFinanceE2EKeywords';
import type {TestFrontendFinanceP9Action, FrontendFinanceP9FinanceView as FinanceView} from '../../src/types/tests/TestInvoiceTypes';

import {
    submitFinanceInvoiceFixture, financeFixtureRequest, createFinancePoolFixture,
    registerFinanceParticipantFixture, observeFinanceResponsePause,
} from '../keywords/frontendFinanceE2EKeywords';
import {
    expect, request as playwrightRequest, test, type APIRequestContext, type Browser, type BrowserContext,
    type Locator, type Page, type TestInfo,
} from '@playwright/test';
import {createFrontendEventFixture, frontendEventHeaders} from '../keywords/frontendEventE2EKeywords';
import {dismissFrontendSuccessNotifications, expectUsableFrontendLayout} from '../keywords/presentation/layout';
import {waitForFrontendHydration} from '../keywords/frontendDynamicKeywords';
import {createTranslator} from '../../src/common/localization/translator';
import {readFile} from 'node:fs/promises';

test.use({actionTimeout: 10_000});

/** Prepare three real guest registrations and one accepted receipt through
 * admitted APIs for a calculation with payment and refund outcomes. Return the
 * opened guest contexts to the caller, which owns their successful-setup teardown.
 * Retire every already-created context if any later allocation or preparation fails. */
async function financialFixture(request: APIRequestContext, browser: Browser, baseURL: string | undefined) {
    const event = await createFrontendEventFixture(request);
    const guests: BrowserContext[] = [];
    try {
        for (const name of ['P9 Alice receipt payer', 'P9 Bob payment payer', 'P9 Carol payment payer']) {
            const guest = await browser.newContext({baseURL});
            guests.push(guest);
            const email = guests.length < 3 ? `p9-${event.id}-${guests.length}@example.com` : undefined;
            await registerFinanceParticipantFixture(guest.request, event.id, name, email);
        }
        const poolId = await createFinancePoolFixture(request, event.id, {
            name: 'P9 signed saved accounting', description: 'Saved source and transfer evidence', distribution: 'EQUAL',
            assignAll: true, subtractPersonalInvoices: true, roundUpShares: false, sendCalculationEmails: false,
        });
        const endpoint = `/api/v1/events/${event.id}/finance/pools/${poolId}`;
        await submitFinanceInvoiceFixture(guests[0]!.request, `${endpoint}/invoices`,
            {amount: '90', description: 'P9 original private receipt'}, {name: 'p9-original.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\nP9 actual proof\n%%EOF')});
        const invoice = (await readFinance(request, event.id, true)).invoices.find(row => row.description === 'P9 original private receipt')!;
        expect((await financeFixtureRequest(request, 'POST', `${endpoint}/invoices/${invoice.id}/approve`, {data: {}})).status()).toBe(200);
        return {eventId: event.id, poolId, endpoint, guests, invoice};
    } catch (error) {
        await Promise.allSettled(guests.map(guest => guest.close()));
        throw error;
    }
}

/** Review the actual saved-input preview. Opening it must never persist shares;
 * only an explicit command after this read may close or recalculate the pool. */
async function openPreview(page: Page, pool: Locator, closed = false, locale = 'en'): Promise<Locator> {
    const messages = createTranslator(locale);
    await pool.getByRole('button', {name: messages.t(closed ? 'finance.recalculatePool' : 'finance.previewCalculation'), exact: true}).click();
    const preview = page.getByRole('dialog').filter({has: page.locator('[data-finance-calculation-preview]')});
    await expect(preview).toBeVisible();
    await expect(preview.getByRole('button', {name: messages.t(closed ? 'finance.applyRecalculation' : 'finance.closePoolCalculate'), exact: true})).toBeEnabled();
    return preview;
}

/** Apply an already visible reviewed preview, inspect its actual HTTP response
 * and wait for the dialog/notification transition. Callers separately read saved shares. */
async function applyPreview(page: Page, preview: Locator, closed = false): Promise<void> {
    const response = page.waitForResponse(reply => reply.request().method() === 'POST'
        && reply.url().endsWith(closed ? '/recalculate' : '/close'));
    await preview.getByRole('button', {name: closed ? 'Apply recalculation' : 'Close pool & calculate', exact: true}).click();
    expect((await response).status()).toBe(200);
    await expect(preview).toBeHidden();
    await dismissFrontendSuccessNotifications(page);
}

/** Confirm one saved signed payer row and observe the existing settlement
 * endpoint. Cancellation is checked by callers before invoking this helper. */
async function settle(page: Page, row: Locator, action: TestFrontendFinanceP9Action): Promise<void> {
    await row.getByRole('button', {name: new RegExp(`^${action}`, 'u')}).click();
    const review = page.getByRole('dialog');
    await expect(review).toBeVisible();
    const response = page.waitForResponse(reply => reply.request().method() === 'POST' && reply.url().endsWith('/settlement'));
    await review.getByRole('button', {name: action, exact: true}).click();
    expect((await response).status()).toBe(200);
    await expect(review).toBeHidden();
    await dismissFrontendSuccessNotifications(page);
}

/** Fixture closure uses the original owner only where calculation itself is not
 * under test, preserving its captured revision rather than manufacturing shares. */
async function closeFixture(request: APIRequestContext, endpoint: string): Promise<void> {
    const preview = await financeFixtureRequest(request, 'GET', `${endpoint}/preview`);
    expect(preview.status()).toBe(200);
    expect((await financeFixtureRequest(request, 'POST', `${endpoint}/close`, {data: {expectedRevision: (await preview.json()).revision, sendEmails: false}})).status()).toBe(200);
}

/** Attach the visible surface text and optionally its original screenshot.
 * Local table scrolling is allowed; ordinary controls must fit their surface. */
async function capture(surface: Locator, info: TestInfo, name: string): Promise<void> {
    await expect(surface).toBeVisible();
    await surface.page().evaluate(() => document.fonts.ready);
    await expectUsableFrontendLayout(surface);
    expect(await surface.page().evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    const path = info.outputPath(`${name}.png`);
    if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
        await surface.screenshot({path, animations: 'disabled'});
    }
    if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
        await info.attach(name, {path, contentType: 'image/png'});
    }
    await info.attach(`${name}-visible-text`, {body: await surface.innerText(), contentType: 'text/plain'});
}

/** Fixed financial columns must keep their visible labels inside their own
 * cells in every locale; table scrolling cannot repair overlapping headings. */
async function expectReadablePreviewHeadings(preview: Locator): Promise<void> {
    const overlaps = await preview.locator('thead th').evaluateAll(function overflowingHeadings(cells) {

        // Inspect painted text fragments, including wrapped lines, rather than
        // assuming a particular dialog width or translated word length.
        return cells.filter(cell => {
            if (!cell.checkVisibility()) return false;
            const bounds = cell.getBoundingClientRect();
            const range = document.createRange(); range.selectNodeContents(cell);
            return [...range.getClientRects()].some(rect => rect.left < bounds.left - 1 || rect.right > bounds.right + 1);
        }).map(cell => cell.textContent);
    });
    expect(overlaps).toEqual([]);
}

/**
 * Apply the first calculation, exercise signed payment/refund confirmations and retain transfers through
 * recalculation/rollback.
 */
test('calculates saved inputs, confirms signed settlements in stable rows, carries transfers forward and rolls back only pool inputs', async ({page, browser, baseURL}) => {
    test.setTimeout(150_000);
    const fixture = await financialFixture(page.request, browser, baseURL);
    const {eventId, poolId, endpoint} = fixture;
    try {
        const pool = await openPool(page, eventId, poolId);
        const documentTime = await page.evaluate(() => performance.timeOrigin);
        const navigations: string[] = [];
        page.on('request', request => {if (request.isNavigationRequest() && request.frame() === page.mainFrame()) navigations.push(request.url());});
        const preview = await openPreview(page, pool);
        await expect(preview).toContainText('P9 Alice receipt payer');
        await expect(preview).toContainText('-60.00');
        await expect(preview.getByRole('checkbox')).not.toBeChecked();
        expect((await readFinance(page.request, eventId, true)).shares).toEqual([]);
        await applyPreview(page, preview);
        const closed = await readFinance(page.request, eventId, true);
        expect(closed.pools.find(row => row.id === poolId)).toMatchObject({status: 'CLOSED', needsRecalculation: false});
        expect(closed.shares.map(row => row.amount).sort()).toEqual(['-60.00', '30.00', '30.00']);
        const bob = closed.shares.find(row => row.payerName.includes('Bob'))!;
        const alice = closed.shares.find(row => row.payerName.includes('Alice'))!;
        const ledger = pool.locator('[data-finance-shares]');
        await ledger.getByLabel('Filter share status', {exact: true}).selectOption('due');
        const order = await ledger.locator('[data-finance-share]').evaluateAll(rows => rows.map(row => row.getAttribute('data-finance-share')));
        const bobRow = ledger.locator(`[data-finance-share="${bob.id}"]`);
        await bobRow.getByRole('button', {name: /^Record payment/u}).click();
        await expect(page.getByRole('dialog')).toContainText('30.00');
        await page.getByRole('dialog').getByRole('button', {name: 'Cancel', exact: true}).click();
        expect((await readFinance(page.request, eventId, true)).shares.find(row => row.id === bob.id)!.isPaid).toBe(false);
        await settle(page, bobRow, 'Record payment');
        await expect(bobRow.locator('.badge')).toHaveText('Paid');
        expect(await ledger.locator('[data-finance-share]').evaluateAll(rows => rows.map(row => row.getAttribute('data-finance-share')))).toEqual(order);
        await expect(ledger.getByRole('button', {name: 'Refresh list', exact: true})).toHaveClass(/btn-warning/u);
        await ledger.getByRole('button', {name: 'Refresh list', exact: true}).click();
        await expect(bobRow).toHaveCount(0);
        await ledger.getByLabel('Filter share status', {exact: true}).selectOption('');
        await settle(page, bobRow, 'Undo payment');
        await expect(bobRow).toContainText('30.00');
        await settle(page, bobRow, 'Record payment');
        const aliceRow = ledger.locator(`[data-finance-share="${alice.id}"]`);
        await settle(page, aliceRow, 'Record refund');
        await expect(aliceRow).toContainText('-60.00');
        await settle(page, aliceRow, 'Undo refund');
        await settle(page, aliceRow, 'Record refund');
        const settled = await readFinance(page.request, eventId, true);
        expect(settled.shares.find(row => row.id === bob.id)).toMatchObject({amount: '30.00', isPaid: true});
        expect(settled.shares.find(row => row.id === alice.id)).toMatchObject({amount: '-60.00', isPaid: true});

        // New source costs invalidate allocation while saved transfers and amounts
        // remain available. Recalculation carries both signed credits forward.
        await submitFinanceInvoiceFixture(page.request, `${endpoint}/invoices/organizer`,
            {amount: '60', description: 'P9 later saved cost'});
        await page.locator('[data-finance-section]').getByRole('button', {name: 'Refresh', exact: true}).first().click();
        const recalculation = await openPreview(page, pool, true);
        await expect(recalculation).toContainText('20.00');
        await recalculation.getByRole('checkbox').check();
        await applyPreview(page, recalculation, true);
        const recalculated = await readFinance(page.request, eventId, true);
        expect(recalculated.shares.find(row => row.payerName.includes('Alice'))).toMatchObject({amount: '20.00', isPaid: false});
        expect(recalculated.shares.find(row => row.payerName.includes('Bob'))).toMatchObject({amount: '20.00', isPaid: false});
        expect(recalculated.shares.find(row => row.payerName.includes('Carol'))).toMatchObject({amount: '50.00', isPaid: false});

        // Rollback returns local inputs to the saved calculation and preserves
        // its payer rows; it cannot reverse the accepted later cost or transfers.
        expect((await financeFixtureRequest(page.request, 'POST', `/api/v1/events/${eventId}/finance/pools/${poolId}/settings`, {
            headers: await frontendEventHeaders(page.request),
            data: {distribution: 'EQUAL', description: 'P9 pending local settings', sendCalculationEmails: false, roundUpShares: true},
        })).status()).toBe(200);
        await page.locator('[data-finance-section]').getByRole('button', {name: 'Refresh', exact: true}).first().click();
        await pool.getByRole('button', {name: 'Roll back pool changes', exact: true}).click();
        const rollback = page.getByRole('dialog');
        await expect(rollback).toContainText('recorded payments');
        await rollback.getByRole('button', {name: 'Restore last calculated settings', exact: true}).click();
        await expect.poll(async () => (await readFinance(page.request, eventId, true)).pools.find(row => row.id === poolId)!.needsRecalculation).toBe(false);
        expect((await readFinance(page.request, eventId, true)).shares).toEqual(recalculated.shares);
        expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentTime);
        expect(navigations).toEqual([]);
    } finally {
        for (const guest of fixture.guests) await guest.close();
    }
});

/**
 * Use another browser to stale both open and closed previews, then require explicit refreshed review before
 * either apply.
 */
test('rejects held previews after another browser changes inputs or records a payment and requires explicit review again', async ({page, browser, baseURL}) => {
    test.setTimeout(120_000);
    const fixture = await financialFixture(page.request, browser, baseURL);
    let other: BrowserContext | undefined;
    try {
        other = await browser.newContext({baseURL, storageState: await page.context().storageState()});
        const {eventId, poolId, endpoint} = fixture;
        const pool = await openPool(page, eventId, poolId);
        const preview = await openPreview(page, pool);
        const secondPage = await other.newPage();
        const secondPool = await openPool(secondPage, eventId, poolId);

        // A second real browser changes a saved setting without replacing the
        // first browser's captured preview or silently obtaining a new revision.
        await secondPool.getByRole('button', {name: 'Pool settings', exact: true}).click();
        const settings = secondPage.getByRole('dialog');
        await settings.locator('[name="description"]').fill('Second browser changed saved description');
        const settingResponse = secondPage.waitForResponse(reply => reply.request().method() === 'POST' && reply.url().endsWith('/settings'));
        await settings.getByRole('button', {name: 'Save pool settings', exact: true}).click();
        expect((await settingResponse).status()).toBe(200);
        await settings.getByRole('button', {name: 'Close', exact: true}).last().click();
        await expect(settings).toBeHidden();
        const rejected = page.waitForResponse(reply => reply.request().method() === 'POST' && reply.url().endsWith('/close'));
        await preview.getByRole('button', {name: 'Close pool & calculate', exact: true}).click();
        expect((await rejected).status()).toBe(409);
        expect((await readFinance(page.request, eventId, true)).shares).toEqual([]);
        await expect(preview).toBeVisible();
        await expect(preview.getByRole('button', {name: 'Close pool & calculate', exact: true})).toBeDisabled();
        await preview.getByRole('button', {name: 'Refresh preview', exact: true}).click();
        await expect(preview.getByRole('button', {name: 'Close pool & calculate', exact: true})).toBeEnabled();
        await applyPreview(page, preview);

        // A later saved payment changes the closed pool's revision too; the held recalculation must retain it on refusal.
        const before = await readFinance(page.request, eventId, true);
        const bob = before.shares.find(row => row.payerName.includes('Bob'))!;
        const held = await openPreview(page, pool, true);
        await secondPage.locator('[data-finance-section]').getByRole('button', {name: 'Refresh', exact: true}).first().click();
        await settle(secondPage, secondPool.locator(`[data-finance-share="${bob.id}"]`), 'Record payment');
        const settled = await readFinance(page.request, eventId, true);
        const stale = page.waitForResponse(reply => reply.request().method() === 'POST' && reply.url().endsWith('/recalculate'));
        await held.getByRole('button', {name: 'Apply recalculation', exact: true}).click();
        const staleReply = await stale;
        expect(staleReply.status()).toBe(409);
        expect(staleReply.request().postDataJSON().expectedRevision).toBe(before.pools.find(row => row.id === poolId)!.revision);
        expect((await readFinance(page.request, eventId, true)).shares).toEqual(settled.shares);
        await expect(held.getByRole('button', {name: 'Apply recalculation', exact: true})).toBeDisabled();
        await held.getByRole('button', {name: 'Refresh preview', exact: true}).click();
        await expect(held.getByRole('button', {name: 'Apply recalculation', exact: true})).toBeEnabled();
        await applyPreview(page, held, true);
        const carried = await readFinance(page.request, eventId, true);
        expect(carried.shares.find(row => row.payerName.includes('Bob'))).toMatchObject({amount: '0.00'});
        expect((await financeFixtureRequest(page.request, 'GET', `${endpoint}/preview`)).status()).toBe(200);
    } finally {
        try { await other?.close(); }
        finally { for (const guest of fixture.guests) await guest.close(); }
    }
});

/**
 * Follow both saved PDF links, check delivery signatures/private reads and request the returned
 * settlement-recipient count.
 */
test('exports both complete saved PDF variants, preserves private proof/history boundaries and deliberately requests saved settlement email', async ({page, browser, baseURL}, info) => {
    test.setTimeout(90_000);
    const fixture = await financialFixture(page.request, browser, baseURL);
    try {
        const {eventId, poolId, endpoint, guests, invoice} = fixture;
        await closeFixture(page.request, endpoint);
        const pool = await openPool(page, eventId, poolId);
        const ledger = pool.locator('[data-finance-shares]');
        await ledger.getByLabel('Search shares', {exact: true}).fill('Bob');
        await expect(ledger.locator('[data-finance-share]')).toHaveCount(1);
        const before = await readFinance(page.request, eventId, true);
        const exports = pool.locator(`a[href*="/export/invoice-pools/${poolId}/shares"]`);
        await expect(exports).toHaveCount(2);
        for (const link of await exports.all()) {
            const destination = new URL((await link.getAttribute('href'))!, page.url());
            expect([...destination.searchParams.keys()].every(key => key === 'example')).toBe(true);
            const download = page.waitForEvent('download');
            await link.click();
            const savedDownload = await download;
            expect(savedDownload.url()).toBe(destination.href);
            expect(savedDownload.suggestedFilename()).toBe(`invoice-pool-${poolId}-shares.pdf`);
            const savedPath = info.outputPath(destination.searchParams.get('example') === 'false' ? 'shares-without-example.pdf' : 'shares-with-example.pdf');
            await savedDownload.saveAs(savedPath);
            expect(await savedDownload.failure()).toBeNull();

            // Chromium downloads need not expose an ordinary page Response.
            // Preserve the native click/file witness and inspect HTTP delivery
            // through one separate real same-cookie GET of this exact export.
            const output = await page.request.get(destination.href);
            expect(output.status()).toBe(200);
            expect(output.headers()['content-type']).toContain('application/pdf');
            expect(output.headers()['cache-control']).toContain('no-store');
            expect((await readFile(savedPath)).subarray(0, 4).toString()).toBe('%PDF');
            expect((await guests[1]!.request.get((await link.getAttribute('href'))!)).status()).toBe(403);
        }
        expect((await readFinance(page.request, eventId, true)).shares).toEqual(before.shares);
        const own = await readFinance(guests[0]!.request, eventId, false);
        const foreign = await readFinance(guests[1]!.request, eventId, false);
        expect(own.invoices.map(row => row.id)).toContain(invoice.id);
        expect(foreign.invoices.map(row => row.id)).not.toContain(invoice.id);
        expect(foreign.shares.every(row => row.payerName.includes('Bob'))).toBe(true);
        const proof = `/api/v1/events/${eventId}/finance/pools/${poolId}/invoices/${invoice.id}/proof`;
        expect((await financeFixtureRequest(guests[0]!.request, 'GET', proof, {headers: await frontendEventHeaders(guests[0]!.request)})).status()).toBe(200);
        expect((await guests[1]!.request.get(proof, {headers: await frontendEventHeaders(guests[1]!.request)})).status()).toBe(404);
        const alice = before.shares.find(row => row.payerName.includes('Alice'))!;
        const breakdown = `/api/v1/events/${eventId}/finance/pools/${poolId}/shares/${alice.id}?audience=participant`;
        expect((await guests[1]!.request.get(breakdown, {headers: await frontendEventHeaders(guests[1]!.request)})).status()).toBe(403);

        await pool.getByRole('button', {name: 'Send settlement emails', exact: true}).click();
        const notification = page.getByRole('dialog');
        await expect(notification).toContainText('Only payers with an email address');
        const response = page.waitForResponse(reply => reply.request().method() === 'POST' && reply.url().endsWith('/notify'));
        await notification.getByRole('button', {name: 'Send settlement emails', exact: true}).click();
        const notificationResponse = await response;
        expect(notificationResponse.status()).toBe(200);
        expect(await notificationResponse.json()).toEqual({count: 2});
        await expect(notification).toContainText('2 payers');
        await notification.getByRole('button', {name: 'Close', exact: true}).last().click();
        await expect(notification).toBeHidden();
        expect((await readFinance(page.request, eventId, true)).shares).toEqual(before.shares);
    } finally {
        for (const guest of fixture.guests) await guest.close();
    }
});

/**
 * Lose one real calculation response and require saved-share inspection/acknowledgement while counting a single
 * apply.
 */
test('keeps an unconfirmed committed calculation locked until saved-state inspection without replaying the write', async ({page, browser, baseURL, context}) => {
    test.setTimeout(90_000);
    const fixture = await financialFixture(page.request, browser, baseURL);
    try {
        const interception = await context.newCDPSession(page);
        let pausedId: string | undefined;
        const pause = observeFinanceResponsePause(interception, request => {pausedId = request.requestId;});
        try {
            const {eventId, poolId} = fixture;
            const pool = await openPool(page, eventId, poolId);
            const preview = await openPreview(page, pool);
            const endpoint = `/api/v1/events/${eventId}/finance/pools/${poolId}/close`;
            let attempts = 0;
            page.on('request', request => {if (request.method() === 'POST' && request.url().endsWith(endpoint)) attempts++;});

            // Pause only delivery of the real committed response. The backend,
            // sessions and persistence remain the integrated built application.
            await interception.send('Fetch.enable', {patterns: [{urlPattern: new URL(endpoint, page.url()).href, requestStage: 'Response'}]});
            const apply = preview.getByRole('button', {name: 'Close pool & calculate', exact: true});
            await apply.click();
            const committed = await pause.waitForPause();
            expect(committed.responseStatusCode).toBe(200);
            await expect(apply).toBeDisabled();
            const saved = await readFinance(page.request, eventId, true);
            expect(saved.shares).toHaveLength(3);
            await interception.send('Fetch.failRequest', {requestId: committed.requestId, errorReason: 'Failed'});
            pausedId = undefined;
            await expect(preview).toContainText(createTranslator('en').t('state.unknownOutcome'));
            await expect(apply).toBeDisabled();
            await apply.dispatchEvent('click');
            expect(attempts).toBe(1);
            await preview.getByRole('button', {name: 'Refresh', exact: true}).click();
            await expect(apply).toBeDisabled();
            const inspection = preview.locator('[data-finance-calculation-inspection]');
            await expect(inspection.locator('[data-finance-share]')).toHaveCount(3);
            await expect(inspection).toContainText('-60.00');
            await expect(inspection.getByRole('button', {name: /^View breakdown/u})).toHaveCount(0);
            await preview.getByRole('button', {name: 'I have checked the saved shares', exact: true}).click();
            await expect(preview).toBeHidden();
            expect(attempts).toBe(1);
            expect((await readFinance(page.request, eventId, true)).shares).toEqual(saved.shares);
        } finally {
            pause.dispose();
            if (pausedId) await interception.send('Fetch.continueResponse', {requestId: pausedId}).catch(() => undefined);
            await interception.send('Fetch.disable').catch(() => undefined);
            await interception.detach().catch(() => undefined);
        }
    } finally {
        for (const guest of fixture.guests) await guest.close();
    }
});

for (const locale of ['de']) {
    for (const width of [390]) {

        /**
         * Inspect German preview/refund/notification surfaces and cancel their reviews without recording a
         * settlement.
         */
        test(`preserves financial review and settlement usability in ${locale} at ${width}px`, async ({page, browser, baseURL}, info) => {
            test.setTimeout(120_000);
            const fixture = await financialFixture(page.request, browser, baseURL);
            try {
                const {eventId, poolId, endpoint} = fixture;
                await page.setViewportSize({width, height: width === 390 ? 844 : 900});

                // Preview and settlement retain the same saved input evidence
                // while translated controls remain usable at each viewport.
                {
                    const name = `vue-${locale}-${width}`;
                    const pool = await openPool(page, eventId, poolId, locale);
                    const messages = createTranslator(locale);
                    const preview = await openPreview(page, pool, false, locale);
                    await expect(preview).toContainText('P9 Alice receipt payer');
                    await expect(preview).toContainText(width === 390 && locale === 'de' ? '-60,00' : '-60');
                    await capture(preview, info, `${name}-preview-notice`);

                    // Keep the accepted shared overlay as its own original, then
                    // inspect ordinary content after the user's explicit dismissal.
                    await preview.locator('[data-frontend-notices] button').click();
                    await expectReadablePreviewHeadings(preview);

                    // The same saved calculation exercises the desktop geometry without another three-actor setup.
                    await page.setViewportSize({width: 1280, height: 900});
                    await expectReadablePreviewHeadings(preview);
                    await expectUsableFrontendLayout(preview);
                    await page.setViewportSize({width, height: 844});
                    await capture(preview, info, `${name}-preview`);

                    // Keep the compact payer overview and optional explanatory
                    // disclosure as separate originals; a tall expanded modal
                    // must not hide the table from the only retained picture.
                    for (const detail of await preview.locator('[data-finance-preview-breakdown], [data-finance-preview-example]').all()) {
                        await detail.evaluate(node => {(node as HTMLDetailsElement).open = true;});
                    }
                    await capture(preview, info, `${name}-preview-explanation`);
                    await preview.getByRole('button', {name: messages.t('common.cancel'), exact: true}).click();
                }
                await closeFixture(page.request, endpoint);
                {
                    const name = `vue-${locale}-${width}`;
                    const pool = await openPool(page, eventId, poolId, locale);
                    const messages = createTranslator(locale);
                    const ledger = pool.locator('[data-finance-shares]');
                    await capture(ledger, info, `${name}-ledger`);
                    const refund = ledger.getByRole('button', {name: new RegExp(`^${messages.t('finance.recordRefund')}`, 'u')});
                    const review = page.getByRole('dialog');
                    await refund.click();
                    await capture(review, info, `${name}-refund-confirmation`);
                    await review.getByRole('button', {name: messages.t('common.cancel'), exact: true}).click();
                    const notify = page.getByRole('dialog');
                    const opener = pool.getByRole('button', {name: messages.t('finance.sendSettlementEmails'), exact: true});
                    await opener.click();
                    await capture(notify, info, `${name}-notification`);
                    await notify.getByRole('button', {name: messages.t('common.cancel'), exact: true}).click();
                }
                expect((await readFinance(page.request, eventId, true)).shares.every(row => !row.isPaid)).toBe(true);
            } finally {
                for (const guest of fixture.guests) await guest.close();
            }
        });
    }
}

/** Exercise touch dismissal/confirmation and focus return with the same saved signed refund row. */
test.describe('touch settlement confirmation', () => {
    test.use({hasTouch: true});

    for (const width of [390]) {

        /**
         * Cancel with Escape/touch before confirming one refund, then undo it without changing the calculated
         * amount.
         */
        test(`keeps a refund unchanged until explicit touch confirmation at ${width}px`, async ({page, browser, baseURL}) => {
            test.setTimeout(120_000);
            const fixture = await financialFixture(page.request, browser, baseURL);
            try {
                await closeFixture(page.request, fixture.endpoint);
                await page.setViewportSize({width, height: 900});
                const pool = await openPool(page, fixture.eventId, fixture.poolId);
                const alice = (await readFinance(page.request, fixture.eventId, true)).shares.find(row => row.payerName.includes('Alice'))!;
                const row = pool.locator(`[data-finance-share="${alice.id}"]`);
                const opener = row.getByRole('button', {name: /^Record refund/u});
                const writes: unknown[] = [];
                page.on('request', request => {
                    if (request.method() === 'POST' && request.url().endsWith(`/shares/${alice.id}/settlement`))
                        writes.push(request.postDataJSON());
                });

                // The shared dialog owns initial container focus. Both real
                // touch dismissal paths return to the invoker without a write.
                await opener.tap();
                const review = page.getByRole('dialog');
                await expect(review).toContainText('-60.00');
                await expect(review).toBeFocused();
                await page.setViewportSize({width: 834, height: 900});
                await expectUsableFrontendLayout(review);
                await expect(review).toBeFocused();
                await page.setViewportSize({width, height: 900});
                await page.keyboard.press('Escape');
                await expect(review).toBeHidden();
                await expect(opener).toBeFocused();
                await opener.tap();
                await review.getByRole('button', {name: 'Cancel', exact: true}).tap();
                await expect(review).toBeHidden();
                expect(writes).toEqual([]);
                expect((await readFinance(page.request, fixture.eventId, true)).shares.find(share => share.id === alice.id)?.isPaid).toBe(false);

                await opener.tap();
                const saved = page.waitForResponse(response => response.request().method() === 'POST'
                    && response.url().endsWith(`/shares/${alice.id}/settlement`));
                await review.getByRole('button', {name: 'Record refund', exact: true}).tap();
                expect((await saved).status()).toBe(200);
                await expect(review).toBeHidden();
                await dismissFrontendSuccessNotifications(page);
                expect(writes).toEqual([{isPaid: true}]);
                await expect(row).toContainText('-60.00');
                await expect(row.locator('.badge')).toHaveText('Refunded');
                await settle(page, row, 'Undo refund');
                expect(writes).toEqual([{isPaid: true}, {isPaid: false}]);
                await expect(row.locator('.badge')).toHaveText('Refund due');
                expect((await readFinance(page.request, fixture.eventId, true)).shares.find(share => share.id === alice.id))
                    .toMatchObject({amount: '-60.00', isPaid: false});
            } finally {
                for (const guest of fixture.guests) await guest.close();
            }
        });
    }
});

/** Apply new coverage to a paid former payer, settle its correcting refund and inspect its later row retirement. */
test('retires a covered payer only after its correcting refund and repeated recalculation', async ({page, browser, baseURL}) => {
    test.setTimeout(150_000);
    const fixture = await financialFixture(page.request, browser, baseURL);
    try {
        await closeFixture(page.request, fixture.endpoint);
        await page.setViewportSize({width: 390, height: 844});
        const pool = await openPool(page, fixture.eventId, fixture.poolId);
        const initial = await readFinance(page.request, fixture.eventId, true);
        const bob = initial.shares.find(row => row.payerName.includes('Bob'))!;
        const aliceId = (await readFinance(fixture.guests[0]!.request, fixture.eventId, false)).registrationId!;
        const bobId = (await readFinance(fixture.guests[1]!.request, fixture.eventId, false)).registrationId!;
        let bobRow = pool.locator(`[data-finance-share="${bob.id}"]`);
        await settle(page, bobRow, 'Record payment');
        expect((await financeFixtureRequest(page.request, 'POST', `${fixture.endpoint}/takeovers/manage`, {
            data: {payerId: aliceId, beneficiaries: [bobId]},
        })).status()).toBe(200);
        await page.locator('[data-finance-section]').getByRole('button', {name: 'Refresh', exact: true}).first().click();
        await expect(bobRow.locator('.badge')).toHaveText('Paid');

        // Saved payment credit remains attached to the former payer when the
        // new responsibility is applied, producing the correcting signed refund.
        await applyPreview(page, await openPreview(page, pool, true), true);
        const correcting = (await readFinance(page.request, fixture.eventId, true)).shares.find(share => share.payerName === bob.payerName)!;
        expect(correcting).toMatchObject({amount: '-30.00', isPaid: false});
        bobRow = pool.locator(`[data-finance-share="${correcting.id}"]`);
        await expect(bobRow).toContainText('settlement retained');
        await settle(page, bobRow, 'Record refund');
        await expect(bobRow).toContainText('-30.00');
        await expect(bobRow.locator('.badge')).toHaveText('Refunded');

        // The integration accounting owner also repeats an unchanged calculation;
        // this browser anchor proves the first actual retirement and its personal projection.
        await applyPreview(page, await openPreview(page, pool, true), true);
        const final = await readFinance(page.request, fixture.eventId, true);
        expect(final.shares).toHaveLength(2);
        expect(final.shares.some(share => share.payerName === bob.payerName)).toBe(false);
        await expect(pool.locator(`[data-finance-share="${correcting.id}"]`)).toHaveCount(0);
        const participant = await fixture.guests[1]!.newPage();
        await participant.goto(`/event/${fixture.eventId}?locale=en`);
        await waitForFrontendHydration(participant);
        expect((await readFinance(participant.request, fixture.eventId, false)).shares).toEqual([]);
    } finally {
        for (const guest of fixture.guests) await guest.close();
    }
});

/**
 * Exercise eight-person coverage/disclosure and literal rounding differences before applying pending
 * consolidated coverage.
 */
test('preserves saved takeovers and both rounding directions through recalculation', async ({page, baseURL}, info) => {
    test.setTimeout(240_000);
    const event = await createFrontendEventFixture(page.request);
    const guests: APIRequestContext[] = [];
    try {

        // Eight actual participants cross the six-chip disclosure threshold.
        // The real component owns the 27-row paging/count/search basis, while the
        // pure calculator retains the complete 28-person arithmetic goldens.
        for (let index = 0; index < 8; index++) {
            const guest = await playwrightRequest.newContext({baseURL});
            guests.push(guest);
            await registerFinanceParticipantFixture(guest, event.id,
                `Participant ${String(index).padStart(2, '0')} with a longer display name`);
        }
        const participantsResponse = await financeFixtureRequest(page.request, 'GET', `/api/v1/events/${event.id}/participants`);
        expect(participantsResponse.status()).toBe(200);
        const {participants} = await participantsResponse.json() as EventParticipantsContract;
        expect(participants).toHaveLength(8);
        const person = (index: number) => participants.find(row => row.name.startsWith(`Participant ${String(index).padStart(2, '0')} `))!;
        const payer = person(0), first = person(1), last = person(7);
        const poolId = await createFinancePoolFixture(page.request, event.id, {name: 'Large saved roster', roundUpShares: false});
        const endpoint = `/api/v1/events/${event.id}/finance/pools/${poolId}`;
        const pool = await openPool(page, event.id, poolId);
        await pool.getByRole('button', {name: 'Manage takeovers', exact: true}).click();
        const takeovers = page.getByRole('dialog');
        await takeovers.getByLabel('Payer', {exact: true}).selectOption(payer.id);
        const firstCheckbox = takeovers.locator(`[data-finance-beneficiary="${first.id}"]`).getByRole('checkbox');
        const lastCheckbox = takeovers.locator(`[data-finance-beneficiary="${last.id}"]`).getByRole('checkbox');
        await firstCheckbox.check();
        for (const viewport of [{width: 1280, height: 720}, {width: 390, height: 844}, {width: 360, height: 640}, {width: 390, height: 400}]) {
            await page.setViewportSize(viewport);
            const scrollBody = takeovers.locator('.modal-body');
            if (viewport.height === 400) {

                // Force and observe actual body scrolling with the compact
                // roster; reaching an already-visible last row proves nothing
                // about the independently positioned action footer.
                await firstCheckbox.scrollIntoViewIfNeeded();
                expect(await scrollBody.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
            }
            const scrollBefore = await scrollBody.evaluate(element => element.scrollTop);
            const footer = takeovers.locator('.modal-footer');
            const before = (await footer.boundingBox())!;
            await lastCheckbox.scrollIntoViewIfNeeded();
            if (viewport.height === 400) await expect.poll(() => scrollBody.evaluate(element => element.scrollTop)).toBeGreaterThan(scrollBefore);
            await expect(lastCheckbox).toBeInViewport();
            await expect(takeovers.getByRole('button', {name: 'Save changes', exact: true})).toBeInViewport();
            expect((await footer.boundingBox())!.y).toBeCloseTo(before.y, 0);
            await expectUsableFrontendLayout(takeovers);
            if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
                await takeovers.screenshot({path: info.outputPath(`takeovers-28-${viewport.width}.png`), animations: 'disabled'});
            }
        }
        await lastCheckbox.check();
        await takeovers.getByLabel('Search participants', {exact: true}).fill(first.name);
        await expect(firstCheckbox).toBeChecked();
        await expect(lastCheckbox).not.toBeVisible();
        await takeovers.getByRole('button', {name: 'Save changes', exact: true}).click();
        await expect.poll(async () => (await readFinance(page.request, event.id, true)).pools.find(row => row.id === poolId)?.currentCoverageGroups?.[0]?.beneficiaries.length).toBe(2);
        await takeovers.getByRole('button', {name: 'Close', exact: true}).last().click();
        await submitFinanceInvoiceFixture(page.request, `${endpoint}/invoices/organizer`,
            {amount: '100.01', description: 'Rounded shared costs', registrationId: payer.id});
        await page.locator('[data-finance-section]').getByRole('button', {name: 'Refresh', exact: true}).first().click();
        await page.setViewportSize({width: 1280, height: 720});
        let preview = await openPreview(page, pool);
        await expect(preview.locator('[data-finance-preview-payer]')).toHaveCount(6);
        const down = await financeFixtureRequest(page.request, 'GET', `${endpoint}/preview`);
        expect(down.status()).toBe(200);
        expect((await down.json()).totals).toMatchObject({roundingDifference: '-0.01', invoiceCreditAmount: '100.01'});
        await preview.locator('[data-finance-preview-breakdown] summary').click();
        await expect(preview).toContainText('-0.01');
        await preview.locator('[data-finance-preview-example] summary').click();
        await expect(preview).toContainText(/rounded down to cents/iu);
        await preview.locator('[data-finance-preview-payer]').last().scrollIntoViewIfNeeded();
        await expect(preview.locator('.modal-header')).toBeInViewport();
        await applyPreview(page, preview);

        const ledger = pool.locator('[data-finance-shares]');
        await expect(ledger.locator('[data-finance-share]')).toHaveCount(6);
        await ledger.getByLabel('Shares per page', {exact: true}).selectOption('50');
        await expect(ledger.locator('[data-finance-share]')).toHaveCount(6);
        await ledger.getByLabel('Filter share status', {exact: true}).selectOption('refund');
        await expect(ledger.locator('[data-finance-share]')).toHaveCount(1);
        await expect(ledger).toContainText(payer.name);
        await ledger.getByLabel('Search shares', {exact: true}).fill('No matching participant');
        await expect(ledger.locator('[data-finance-share]')).toHaveCount(0);
        await ledger.getByLabel('Search shares', {exact: true}).fill('');
        await ledger.getByLabel('Filter share status', {exact: true}).selectOption('');

        await pool.getByRole('button', {name: 'Pool settings', exact: true}).click();
        const settings = page.getByRole('dialog');
        await settings.getByLabel('Round base shares up', {exact: true}).check();
        await settings.getByRole('button', {name: 'Save pool settings', exact: true}).click();
        await expect.poll(async () => (await readFinance(page.request, event.id, true)).pools.find(row => row.id === poolId)?.needsRecalculation).toBe(true);
        await settings.getByRole('button', {name: 'Close', exact: true}).last().click();
        preview = await openPreview(page, pool, true);
        const up = await financeFixtureRequest(page.request, 'GET', `${endpoint}/preview`);
        expect(up.status()).toBe(200);
        expect((await up.json()).totals).toMatchObject({roundingDifference: '0.07', invoiceCreditAmount: '100.01'});
        await preview.locator('[data-finance-preview-breakdown] summary').click();
        await expect(preview).toContainText('0.07');
        await preview.locator('[data-finance-preview-example] summary').click();
        await expect(preview).toContainText(/rounded up to cents/iu);
        await applyPreview(page, preview, true);
        expect((await readFinance(page.request, event.id, true)).pools.find(row => row.id === poolId)?.needsRecalculation).toBe(false);
        expect((await readFinance(page.request, event.id, true)).shares).toHaveLength(6);

        // A closed pool keeps its two saved beneficiaries while a new large
        // coverage draft remains pending. Search and expansion operate on it
        // without replacing saved shares until explicit recalculation.
        expect((await financeFixtureRequest(page.request, 'POST', `${endpoint}/takeovers/manage`, {
            data: {payerId: payer.id, beneficiaries: participants.filter(row => row.id !== payer.id).map(row => row.id)},
        })).status()).toBe(200);
        await page.locator('[data-finance-section]').getByRole('button', {name: 'Refresh', exact: true}).first().click();
        await page.setViewportSize({width: 390, height: 844});
        const applied = pool.locator('[data-finance-coverage-kind="applied"]');
        const pending = pool.locator('[data-finance-coverage-kind="pending"]');
        await expect(applied.locator('.coverage-name-chip')).toHaveText([first.name, last.name]);
        await expect(pending.locator('.coverage-name-chip')).toHaveCount(6);
        await pending.getByLabel('Search takeovers', {exact: true}).fill(last.name);
        await expect(pending.locator('.coverage-name-chip')).toHaveText([last.name]);
        await pending.getByLabel('Search takeovers', {exact: true}).fill('');
        await pending.getByRole('button', {name: /Show all 7/u}).click();
        await expect(pending.locator('.coverage-name-chip')).toHaveCount(7);
        await expectUsableFrontendLayout(pending);
        await pending.getByRole('button', {name: `Edit takeovers for ${payer.name}`, exact: true}).click();

        // Reopening the same payer retains its display filter. Reveal the full
        // roster before checking that every saved beneficiary remains selected.
        await expect(takeovers.getByLabel('Search participants', {exact: true})).toHaveValue(first.name);
        await takeovers.getByLabel('Search participants', {exact: true}).fill('');
        await expect(page.getByRole('dialog').locator('[data-finance-beneficiary] input:checked')).toHaveCount(7);
        await page.getByRole('dialog').getByRole('button', {name: 'Close', exact: true}).last().click();
        expect((await readFinance(page.request, event.id, true)).shares).toHaveLength(6);
        await applyPreview(page, await openPreview(page, pool, true), true);
        const consolidated = await readFinance(page.request, event.id, true);
        expect(consolidated.shares).toHaveLength(1);
        expect(consolidated.pools.find(row => row.id === poolId)?.hasPendingTakeovers).toBe(false);
        await expect(pending).toHaveCount(0);
    } finally {
        for (const guest of guests) await guest.dispose();
    }
});
