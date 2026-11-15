/**
 * Exercises organizer Finance input, invoice decisions, allocation and participant coverage through mounted controls.
 * Real admitted fixture commands establish original receipts and optional closed/settled shares before review;
 * cancellation, explicit confirmation and stale revision rejection remain distinct from saved results.
 * English/German form, geometry and lexical-value observations use the current frontend at desktop/phone widths.
 * A controlled CDP response loss forwards one real expense before protecting its uncertain result from resubmission.
 * Contexts and CDP gates retain their existing case-owned teardown; these workflows do not replace business validation.
 */

import type {FinanceViewContract} from '../../src/types/shared/ApiSchemas';
import {openFinancePoolForE2E as openPool} from '../keywords/frontendFinanceE2EKeywords';
import {readFinanceForE2E as readFinance} from '../keywords/frontendFinanceE2EKeywords';
import type {FrontendFinanceP8ReviewInvoice as ReviewInvoice, FrontendFinanceP8ReviewScene as ReviewScene} from '../../src/types/tests/TestInvoiceTypes';

import {
    submitFinanceInvoiceFixture, financeFixtureRequest, createFinancePoolFixture,
    registerFinanceParticipantFixture, observeFinanceResponsePause,
} from '../keywords/frontendFinanceE2EKeywords';
import {
    expect, test, type APIRequestContext, type Dialog, type Locator, type Page, type Request, type TestInfo,
} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
import {createFrontendEventFixture, frontendEventHeaders} from '../keywords/frontendEventE2EKeywords';
import {waitForFrontendHydration} from '../keywords/frontendDynamicKeywords';
import {dismissFrontendSuccessNotifications, expectUsableFrontendLayout} from '../keywords/presentation/layout';
import {readSecondaryInstructionColors, readVisiblePresentation} from '../keywords/presentation/inspection';
import {createTranslator} from '../../src/common/localization/translator';

test.use({actionTimeout: 10_000});

/** Establish actual guest membership through the integrated application rather
 * than manufacturing finance read models or replacing the session boundary. */
async function registerParticipant(request: APIRequestContext, eventId: string, name: string): Promise<void> {
    await registerFinanceParticipantFixture(request, eventId, name);
}

/** Native selects do not wrap their selected option. Check the actual font and
 * available text area so responsive columns cannot hide the saved choice. */
async function expectReadableSelection(select: Locator): Promise<void> {
    const measurement = await select.evaluate(element => {
        const control = element as HTMLSelectElement;
        const style = getComputedStyle(control);
        const canvas = document.createElement('canvas');
        const text = canvas.getContext('2d')!;
        text.font = style.font;
        return {needed: text.measureText(control.selectedOptions[0]?.label ?? '').width,
            available: control.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight)};
    });
    expect(measurement.needed).toBeLessThanOrEqual(measurement.available + 1);
}

/** A proof remains real uploaded evidence in both fixture and authored browser
 * commands; a selected filename alone does not establish proof ownership. */
function proof(name = 'p8-receipt.pdf') {
    return {name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\nP8 original evidence\n%%EOF')};
}

/** Establish a saved closed pool and settlement through admitted fixture
 * commands before exercising later invoice changes in the browser. */
async function closeReviewPoolFixture(request: APIRequestContext, eventId: string, poolId: string): Promise<void> {

    // Capture the real preview revision before requesting the fixture calculation.
    const endpoint = `/api/v1/events/${eventId}/finance/pools/${poolId}`;
    const preview = await financeFixtureRequest(request, 'GET', `${endpoint}/preview`);
    expect(preview.status()).toBe(200);
    const revision = (await preview.json()).revision;
    expect((await financeFixtureRequest(request, 'POST', `${endpoint}/close`, {data: {expectedRevision: revision, sendEmails: false}})).status()).toBe(200);

    // A separate payer gives the retained snapshot a nonzero balance. Record
    // one real settlement so later source changes must preserve both its
    // calculated amount and the paid presentation, not merely zero totals.
    const saved = await readFinance(request, eventId, true);
    expect(saved.pools.find(pool => pool.id === poolId)).toMatchObject({status: 'CLOSED', needsRecalculation: false});
    const payable = saved.shares.find(share => share.poolId === poolId && Number(share.amount) > 0);
    expect(payable, 'Fixture must contain a positive saved payer balance').toBeDefined();
    expect((await financeFixtureRequest(request, 'POST', `${endpoint}/shares/${payable!.id}/settlement`, {data: {isPaid: true}})).status()).toBe(200);
    const settled = await readFinance(request, eventId, true);
    expect(settled.shares.find(share => share.id === payable!.id)).toMatchObject({amount: payable!.amount, isPaid: true, status: 'settled'});
}

/** Compare the complete saved share/settlement presentation while allowing its
 * explicit stale-display flag to reflect newly pending source changes. */
function savedReviewShares(view: FinanceViewContract) {

    // The flag describes current pool inputs; it is not a saved balance, payment
    // or audit value. Every other admitted share field must remain unchanged.
    return view.shares.map(function withoutPendingFlag(share) {
        const {needsRecalculation, ...saved} = share;
        return saved;
    });
}

/** Attach raw measurements of the actual review surface and optionally its
 * screenshot, preserving observed text, controls, styles and geometry. */
async function captureReviewSurface(surface: Locator, info: TestInfo, name: string): Promise<void> {

    // Wait for the actual painted controls and fonts before retaining evidence.
    await expect(surface).toBeVisible();
    await surface.page().evaluate(() => document.fonts.ready);
    await expectUsableFrontendLayout(surface);
    const path = info.outputPath(`${name}.png`);
    if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
        await surface.screenshot({path, animations: 'disabled'});
    }
    if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
        await info.attach(name, {path, contentType: 'image/png'});
    }

    // Raw text, fields, styles and geometry remain adjacent to the original.
    const measured = await readVisiblePresentation(surface, ['h5', 'p', 'label', 'input', 'textarea', 'button', 'a']);
    await writeFile(info.outputPath(`${name}-presentation.json`), JSON.stringify(measured, null, 2));
}

/** Read values and validation rules from inline or retroactive review fields.
 * NEW drafts belong to the saved row; retroactive edits retain
 * their separate editing stage before the final frozen review. */
async function reviewFieldContracts(surface: Locator, selectors: string[]) {
    const contracts = [];
    for (const selector of selectors) {
        const field = surface.locator(selector);
        await expect(field).toBeVisible();
        contracts.push(await field.evaluate(function inspectReviewField(element) {
            const control = element as HTMLInputElement | HTMLTextAreaElement;
            return {value: control.value, required: control.required, disabled: control.matches(':disabled'),
                readOnly: control.readOnly, minLength: Math.max(0, control.minLength), maxLength: control.maxLength,
                placeholder: control.placeholder, type: control.type,
                min: control instanceof HTMLInputElement ? control.min : null,
                max: control instanceof HTMLInputElement ? control.max : null,
                step: control instanceof HTMLInputElement ? control.step : null};
        }));
    }
    return contracts;
}

/** Select only this action's explicit field family in its real presentation. */
function reviewFieldSelectors(scene: ReviewScene, inline = false): string[] {
    if (scene.action === 'approve' || scene.action === 'revise') return inline
        ? ['.invoice-corrected-amount', '.invoice-corrected-description']
        : ['[name="correctedAmount"]', '[name="correctedDescription"]'];
    if (scene.action === 'decline' || scene.action === 'reject') return inline
        ? ['.invoice-rejection-reason'] : ['[name="rejectionReason"]'];
    return [];
}

/** Fill only the fields belonging to this review action and return their public
 * contracts. NEW invoice review has two optional inline correction fields; its
 * unrelated rejection draft must never become part of an acceptance comparison. */
async function fillReviewFields(surface: Locator, scene: ReviewScene, inline = false) {

    // Scope writes to the selected action, keeping its opposite decision's
    // fields out of both the captured draft and the field comparison.
    const selectors = reviewFieldSelectors(scene, inline);
    if (scene.action === 'approve' || scene.action === 'revise') {
        await surface.locator(selectors[0]!).fill(scene.amount!);
        await surface.locator(selectors[1]!).fill(scene.description!);
    }
    if (scene.action === 'decline' || scene.action === 'reject') {
        await surface.locator(selectors[0]!).fill(scene.reason!);
    }
    return reviewFieldContracts(surface, selectors);
}

/** Assert every value in the final frozen correction/rejection review. The
 * original invoice remains separate evidence in the combined review dialog. */
async function expectFrozenReview(dialog: Locator, invoice: ReviewInvoice, scene: ReviewScene): Promise<void> {

    // Frozen proposed values remain distinct from the saved original subject.
    await expect(dialog).toContainText(`Invoice #${invoice.id}`);
    if (scene.action === 'revise') {
        await expect(dialog).toContainText(`New amount: ${Number(scene.amount).toFixed(2)}`);
        await expect(dialog).toContainText(`Description: ${scene.description}`);
    } else await expect(dialog).toContainText(`Rejection reason: ${scene.reason}`);
    await expect(dialog).toContainText('The change is saved only after you confirm below. Original details and proof are preserved.');
    const warning = dialog.locator('[data-invoice-closed-warning], form p.text-warning');
    if (scene.closedPool) {
        await expect(warning).toBeVisible();
        await expect(warning).toHaveText('Existing shares and payments stay unchanged. Recalculate this closed pool to apply the change to shares.');
    } else await expect(warning).not.toBeVisible();

    // A valid review exposes both explicit consent and nonmutating return.
    await expect(dialog.getByRole('button', {name: 'Back to edit', exact: true})).toBeEnabled();
    await expect(dialog.getByRole('button', {name: scene.action === 'revise' ? 'Confirm correction' : 'Confirm rejection', exact: true})).toBeEnabled();
}

/** Inspect the actual inline or retroactive review and its public field rules.
 * Cancellation is checked before the caller reopens and commits once, so
 * inspection never supplies consent to an earlier preview. */
async function inspectVueReview(page: Page, info: TestInfo, eventId: string, poolId: string,
    invoice: ReviewInvoice, scene: ReviewScene) {
    const pool = await openPool(page, eventId, poolId);

    // A closed pool's historical ledger starts folded after its final NEW
    // invoice is processed; follow that disclosure before inspecting the row.
    const history = pool.locator('details').filter({has: page.locator('[data-finance-history]')});
    if (await history.getAttribute('open') === null) await history.locator(':scope > summary').click();
    await expect(history).toHaveJSProperty('open', true);
    const marker = await page.evaluate(() => performance.timeOrigin);
    const row = pool.locator(`[data-finance-invoice="${invoice.id}"]`);
    await expect(row).toBeVisible();
    const inline = scene.action === 'approve' || scene.action === 'decline';
    const evidenceName = `vue-p8-${scene.action}-${scene.closedPool ? 'closed' : 'open'}`;
    const inlineContracts = inline ? await fillReviewFields(row, scene, true) : null;
    await captureReviewSurface(row, info, `${evidenceName}-row`);
    await row.getByRole('button', {name: scene.button, exact: true}).click();
    const dialog = page.getByRole('dialog');
    if (scene.action === 'revise') {
        expect(Number(await dialog.locator('[name="correctedAmount"]').inputValue())).toBe(Number(invoice.correctedAmount ?? invoice.amount));
        await expect(dialog.locator('[name="correctedDescription"]')).toHaveValue(invoice.correctedDescription ?? invoice.description!);
    }
    const contracts = inlineContracts ?? await fillReviewFields(dialog, scene);
    expect(contracts.map(field => ({value: field.value, disabled: field.disabled, readOnly: field.readOnly})))
        .toEqual((scene.action === 'approve' || scene.action === 'revise' ? [scene.amount, scene.description]
            : scene.action === 'decline' || scene.action === 'reject' ? [scene.reason] : [])
            .map(value => ({value, disabled: false, readOnly: false})));
    if (scene.action === 'approve' || scene.action === 'revise') {
        expect(contracts[0]).toMatchObject({type: 'number', min: '0.01',
            max: scene.action === 'revise' ? '99999999.99' : '', step: '0.01', required: scene.action === 'revise'});
        expect(contracts[1]).toMatchObject({required: false, maxLength: 4000});
    }
    if (scene.action === 'decline' || scene.action === 'reject') {
        expect(contracts[0]).toMatchObject({maxLength: 4000, required: scene.action === 'reject'});
    }
    await expect(dialog).toContainText(`Invoice #${invoice.id}`);
    if (inline) await expect(dialog.locator('input, textarea')).toHaveCount(0);
    await expect(row).toContainText(invoice.description!);
    const retroactive = scene.action === 'revise' || scene.action === 'reject';
    if (retroactive) {
        await captureReviewSurface(dialog, info, `${evidenceName}-edit`);
        await dialog.getByRole('button', {name: 'Continue', exact: true}).click();
        await expectFrozenReview(dialog, invoice, scene);
        await captureReviewSurface(dialog, info, `${evidenceName}-confirmation`);
        await dialog.getByRole('button', {name: 'Back to edit', exact: true}).click();
        expect(await reviewFieldContracts(dialog, reviewFieldSelectors(scene))).toEqual(contracts);
    } else {
        const amount = scene.action === 'approve' ? scene.amount : invoice.amount;
        const wording = scene.action === 'approve' ? `Accept this invoice for ${amount}?`
            : scene.action === 'decline' ? `Reject this invoice for ${amount}?` : `Close this accepted invoice for ${amount}?`;
        await expect(dialog).toContainText(wording);
        await captureReviewSurface(dialog, info, `${evidenceName}-confirmation`);
    }

    const viewport = page.viewportSize()!;
    for (const width of [1280, 390]) {
        await page.setViewportSize({width, height: viewport.height});
        await expectUsableFrontendLayout(dialog);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    }
    await page.setViewportSize(viewport);

    // Inline Cancel closes only its summary, retaining the same row draft.
    // A dirty retroactive editor still requires its ordinary discard consent.
    let discarded = false;

    /**
     * Observe and accept the actual discard prompt, distinguishing it from nonmutating inline-summary
     * cancellation.
     */
    async function discardPreview(prompt: Dialog): Promise<void> {
        expect(prompt.type()).toBe('confirm');
        discarded = true;
        await prompt.accept();
    }
    page.once('dialog', discardPreview);
    try {
        await dialog.getByRole('button', {name: 'Cancel', exact: true}).click();
    } finally { page.off('dialog', discardPreview); }
    expect(discarded).toBe(retroactive);
    await expect(dialog).not.toBeVisible();
    if (inline) expect(await reviewFieldContracts(row, reviewFieldSelectors(scene, true))).toEqual(contracts);
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(marker);
    return {pool, row};
}

for (const width of [390]) {

    /**
     * Preview/cancel each decision before one confirmed command, preserving originals and any saved closed-pool
     * balances.
     */
    test(`preserves invoice review, accepted changes and closure at ${width}px`, async function compareInvoiceReview({page, browser, baseURL}, info) {
        test.setTimeout(180_000);
        const participant = await browser.newContext({baseURL});
        const other = await browser.newContext({baseURL});
        const errors: string[] = [];
        const commands: Request[] = [];
        page.on('pageerror', function recordBrowserError(error) { errors.push(error.message); });
        try {

            // Actual guest registrations and three persisted receipts establish
            // the lifecycle that each confirmed browser command advances below.
            const event = await createFrontendEventFixture(page.request);
            await registerParticipant(participant.request, event.id, 'P8 review evidence participant');
            await registerParticipant(other.request, event.id, 'P8 review saved-share payer');
            const poolId = await createFinancePoolFixture(page.request, event.id, {
                name: 'P8 matched invoice reviews', distribution: 'EQUAL', assignAll: true, subtractPersonalInvoices: true,
                sendCalculationEmails: false,
            });
            const endpoint = `/api/v1/events/${event.id}/finance/pools/${poolId}`;
            const fixtures = [
                {amount: '40', description: 'P8 review immutable original'},
                {amount: '9', description: 'P8 review submitted rejection'},
                {amount: '17', description: 'P8 review accepted closure'},
            ];
            for (const [index, fixture] of fixtures.entries()) {
                await submitFinanceInvoiceFixture(participant.request, `${endpoint}/invoices`,
                    {...fixture}, proof(`p8-review-${index}.pdf`));
            }
            const closing = (await readFinance(page.request, event.id, true)).invoices.find(invoice => invoice.description === fixtures[2]!.description)!;
            expect((await financeFixtureRequest(page.request, 'POST', `${endpoint}/invoices/${closing.id}/approve`, {data: {}})).status()).toBe(200);
            await page.setViewportSize({width, height: 900});
            page.on('request', recordReviewCommand);

            // Each row names its actual operation and expected saved result.
            // Revisions and authorization still belong to the integrated backend;
            // the test never derives an alternative lifecycle from these cases.
            const scenes: ReviewScene[] = [
                {action: 'approve', button: 'Accept', originalDescription: fixtures[0]!.description,
                    amount: '35', description: 'P8 review effective accepted', status: 'APPROVED'},
                {action: 'decline', button: 'Reject', originalDescription: fixtures[1]!.description,
                    reason: 'P8 review submitted evidence declined', status: 'REJECTED'},
                {action: 'revise', button: 'Correct', originalDescription: fixtures[0]!.description,
                    amount: '32', description: 'P8 review effective corrected', closedPool: width === 390, status: 'APPROVED'},
                {action: 'reject', button: 'Reject from pool', originalDescription: fixtures[0]!.description,
                    reason: 'P8 review accepted cost removed', closedPool: width === 390, status: 'REJECTED'},
                {action: 'close', button: 'Close', originalDescription: fixtures[2]!.description, status: 'CLOSED'},
            ];
            for (const scene of scenes) {

                // One existing row establishes the OPEN warning control before
                // the same pool enters the distinct closed-settlement lifecycle.
                if (scene.closedPool && scene.action === 'revise') {
                    const open = await readFinance(page.request, event.id, true);
                    const invoice = open.invoices.find(candidate => candidate.description === scene.originalDescription)!;
                    const before = commands.length;
                    for (const action of [scene, scenes.find(candidate => candidate.action === 'reject')!])
                        await inspectVueReview(page, info, event.id, poolId, invoice, {...action, closedPool: false});
                    expect(commands).toHaveLength(before);
                    expect(await readFinance(page.request, event.id, true)).toEqual(open);
                    await closeReviewPoolFixture(page.request, event.id, poolId);
                }
                const saved = await readFinance(page.request, event.id, true);
                if (scene.closedPool) expect(saved.shares.some(share => Number(share.amount) > 0 && share.isPaid)).toBe(true);
                const invoice = saved.invoices.find(candidate => candidate.description === scene.originalDescription)!;
                const commandCount = commands.length;
                const {row} = await inspectVueReview(page, info, event.id, poolId, invoice, scene);
                expect(commands).toHaveLength(commandCount);
                expect(await readFinance(page.request, event.id, true)).toEqual(saved);

                // Reopen after cancellation, then send only the explicitly
                // confirmed operation. The ordinary Vue document is retained.
                const marker = await page.evaluate(() => performance.timeOrigin);
                const inline = scene.action === 'approve' || scene.action === 'decline';
                if (inline) await fillReviewFields(row, scene, true);
                await row.getByRole('button', {name: scene.button, exact: true}).click();
                const dialog = page.getByRole('dialog');
                if (!inline) await fillReviewFields(dialog, scene);
                const retroactive = scene.action === 'revise' || scene.action === 'reject';
                if (retroactive) await dialog.getByRole('button', {name: 'Continue', exact: true}).click();
                const confirm = scene.action === 'revise' ? 'Confirm correction'
                    : scene.action === 'reject' ? 'Confirm rejection' : inline ? scene.button : 'Close';
                await dialog.locator('.modal-footer').getByRole('button', {name: confirm, exact: true}).click();
                await expect(dialog).not.toBeVisible();
                await expect.poll(readSavedInvoice).toMatchObject({status: scene.status});
                const result = await readSavedInvoice();
                expect(result).toMatchObject({amount: invoice.amount, description: invoice.description, proofUrl: invoice.proofUrl});
                if (scene.amount) expect(result).toMatchObject({correctedAmount: Number(scene.amount).toFixed(2), correctedDescription: scene.description});
                if (scene.reason) expect(result?.rejectionReason).toBe(scene.reason);
                if (scene.closedPool) {

                    // Accepted-cost changes mark pending inputs without silently
                    // recalculating saved balances or settlement presentation.
                    const current = await readFinance(page.request, event.id, true);
                    expect(current.pools.find(pool => pool.id === poolId)).toMatchObject({status: 'CLOSED', needsRecalculation: true});
                    expect(savedReviewShares(current)).toEqual(savedReviewShares(saved));
                }
                expect(commands).toHaveLength(commandCount + 1);
                expect(await page.evaluate(() => performance.timeOrigin)).toBe(marker);
                await dismissFrontendSuccessNotifications(page);

                /**
                 * Read this exact invoice's current admitted organizer projection for polling and
                 * original-value checks.
                 */
                async function readSavedInvoice(): Promise<ReviewInvoice | undefined> {
                    return (await readFinance(page.request, event.id, true)).invoices.find(candidate => candidate.id === invoice.id);
                }
            }
            expect(errors).toEqual([]);

            /**
             * Count actual invoice POST destinations for this pool without treating projection reads as
             * commands.
             */
            function recordReviewCommand(request: Request): void {
                const path = new URL(request.url()).pathname;
                if (request.method() === 'POST' && (path.startsWith(`${endpoint}/invoices/`)
                    || path.includes(`/finance/pools/${poolId}/invoices/`))) commands.push(request);
            }
        } finally {
            await participant.close();
            await other.close();
        }
    });
}

/**
 * Create an organizer-only pool and attributed expense, then reject a stale reviewed correction while retaining
 * its draft.
 */
test('preserves organizer form information and completes pool creation, attributed entry and invoice review within the Vue document', async ({page, browser, baseURL}, info) => {
    test.setTimeout(180_000);
    const participant = await browser.newContext({baseURL});
    const other = await browser.newContext({baseURL});
    try {
        const event = await createFrontendEventFixture(page.request);
        await registerParticipant(participant.request, event.id, 'P8 paid-by participant');
        await registerParticipant(other.request, event.id, 'P8 other participant');
        const poolId = await createFinancePoolFixture(page.request, event.id, {
            name: 'P8 reference pool', distribution: 'EQUAL', assignAll: true, subtractPersonalInvoices: true,
            sendCalculationEmails: false, roundUpShares: false,
        });
        const fixtureEndpoint = `/api/v1/events/${event.id}/finance/pools/${poolId}`;

        // Organizer recording is separately admitted even with a valid session
        // and well-formed upload. Neither attendance nor anonymity grants it.
        const unauthorizedExpense = {data: JSON.stringify({amount: '1', description: 'Unauthorized organizer expense'})};
        expect((await financeFixtureRequest(participant.request, 'POST', `${fixtureEndpoint}/invoices/organizer`, {
            multipart: unauthorizedExpense,
        })).status()).toBe(403);
        const anonymous = await browser.newContext({baseURL});
        try {
            expect((await financeFixtureRequest(anonymous.request, 'POST', `${fixtureEndpoint}/invoices/organizer`, {
                multipart: unauthorizedExpense,
            })).status()).toBe(401);
        } finally { await anonymous.close(); }
        await submitFinanceInvoiceFixture(participant.request, `${fixtureEndpoint}/invoices`,
            {amount: '40', description: 'P8 immutable original receipt'}, proof());
        await submitFinanceInvoiceFixture(other.request, `${fixtureEndpoint}/invoices`,
            {amount: '9', description: 'P8 rejected receipt'}, proof('p8-rejected.pdf'));

        // Inspect actual settings and optional-proof entry at desktop and phone
        // widths, retaining the mounted controls and their selected values.
        for (const width of [1280, 390]) {
            await page.setViewportSize({width, height: 900});
            const vue = await openPool(page, event.id, poolId);
            await vue.getByRole('button', {name: 'Pool settings', exact: true}).click();
            const settingsDialog = page.getByRole('dialog');
            await expect(settingsDialog.locator('[name="distribution"]')).toHaveValue('EQUAL');
            await expect(settingsDialog.locator('[name="distribution"]')).toHaveJSProperty('required', true);
            await expect(settingsDialog.locator('[name="description"]')).toHaveValue('');
            await expect(settingsDialog.locator('[name="roundUpShares"]')).not.toBeChecked();
            await expect(settingsDialog.locator('[name="sendCalculationEmails"]')).not.toBeChecked();
            await expectReadableSelection(settingsDialog.locator('[name="distribution"]'));
            await expectUsableFrontendLayout(settingsDialog);
            if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
                await settingsDialog.screenshot({path: info.outputPath(`vue-p8-settings-${width}.png`), animations: 'disabled'});
            }
            await settingsDialog.getByRole('button', {name: 'Close', exact: true}).last().click();
            await vue.getByRole('button', {name: 'Add invoice / amount', exact: true}).click();
            const expenseDialog = page.getByRole('dialog');
            const amount = expenseDialog.locator('[name="amount"]');
            await expect(amount).toHaveAttribute('min', '0.01');
            await expect(amount).toHaveAttribute('step', '0.01');
            await expect(amount).toHaveJSProperty('required', true);
            await expect(expenseDialog.locator('[name="description"]')).toHaveAttribute('maxlength', '4000');
            await expect(expenseDialog.locator('[name="registrationId"]')).toHaveValue('');
            await expect(expenseDialog.locator('[name="proof"]')).toHaveJSProperty('required', false);
            await expect(expenseDialog.locator('[name="proof"]')).toHaveAttribute('accept', 'image/jpeg,image/png,image/gif,application/pdf');
            expect(new Set(await readSecondaryInstructionColors(expenseDialog))).toEqual(new Set(['rgb(173, 181, 189)']));
            await expectUsableFrontendLayout(expenseDialog);
            if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
                await expenseDialog.screenshot({path: info.outputPath(`vue-p8-expense-${width}.png`), animations: 'disabled'});
            }
            await expenseDialog.getByRole('button', {name: 'Cancel', exact: true}).click();
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
        }

        await page.setViewportSize({width: 1280, height: 900});
        const pool = await openPool(page, event.id, poolId);
        const documentMarker = await page.evaluate(() => performance.timeOrigin);
        const navigations: string[] = [];
        page.on('request', request => {
            if (request.isNavigationRequest() && request.frame() === page.mainFrame()) navigations.push(request.url());
        });
        await page.getByRole('button', {name: 'Create pool', exact: true}).click();
        const creation = page.getByRole('dialog');
        await expect(creation.locator('[name="status"]')).toHaveValue('OPEN');
        await creation.locator('[name="name"]').fill('P8 created through Vue');
        await creation.locator('[name="status"]').selectOption('ORGANIZER_ONLY');
        await creation.locator('[name="distribution"]').selectOption('EQUAL');
        await creation.getByRole('button', {name: 'Add pool', exact: true}).click();
        await expect.poll(async () => (await readFinance(page.request, event.id, true)).pools.some(row => row.name === 'P8 created through Vue')).toBe(true);
        await expect(creation).toBeHidden();

        // Organizer-only creation is a submission state, not financial closure.
        // Its ordinary organizer form and first calculation work immediately.
        const createdPool = (await readFinance(page.request, event.id, true)).pools.find(row => row.name === 'P8 created through Vue')!;
        expect(createdPool.status).toBe('ORGANIZER_ONLY');
        const createdCard = page.locator(`[data-finance-pool="${createdPool.id}"]`);
        const createdToggle = createdCard.locator('.accordion-button').first();
        if (await createdToggle.getAttribute('aria-expanded') !== 'true') await createdToggle.click();
        await createdCard.getByRole('button', {name: 'Add invoice / amount', exact: true}).click();
        let createdDialog = page.getByRole('dialog');
        await createdDialog.getByLabel('Amount', {exact: true}).fill('75');
        await createdDialog.getByLabel('Description', {exact: true}).fill('Direct organizer-only expense');
        await createdDialog.getByRole('button', {name: 'Add expense', exact: true}).click();
        await expect(createdDialog.getByLabel('Amount', {exact: true})).toHaveValue('');
        await createdDialog.getByRole('button', {name: 'Cancel', exact: true}).click();
        const organizerOnly = await readFinance(page.request, event.id, true);
        expect(organizerOnly.pools.find(row => row.id === createdPool.id)?.status).toBe('ORGANIZER_ONLY');
        expect(organizerOnly.shares.filter(row => row.poolId === createdPool.id)).toEqual([]);
        await createdCard.getByRole('button', {name: 'Preview calculation', exact: true}).click();
        createdDialog = page.getByRole('dialog');
        await expect(createdDialog).toContainText('75.00');
        await expect(createdDialog.getByRole('button', {name: 'Apply recalculation', exact: true})).toHaveCount(0);
        await createdDialog.getByRole('checkbox').uncheck();
        await createdDialog.getByRole('button', {name: 'Close pool & calculate', exact: true}).click();
        await expect(createdDialog).toBeHidden();
        await dismissFrontendSuccessNotifications(page);
        const createdClosed = await readFinance(page.request, event.id, true);
        expect(createdClosed.pools.find(row => row.id === createdPool.id)?.status).toBe('CLOSED');
        expect(createdClosed.shares.filter(row => row.poolId === createdPool.id).map(row => row.amount)).toEqual(['37.50', '37.50']);
        expect((await financeFixtureRequest(page.request, 'POST', `/api/v1/events/${event.id}/finance/pools/${createdPool.id}/submission-state`, {
            data: {status: 'OPEN', expectedRevision: createdClosed.pools.find(row => row.id === createdPool.id)!.revision},
        })).status()).toBe(409);

        await pool.getByRole('button', {name: 'Add invoice / amount', exact: true}).click();
        const expense = page.getByRole('dialog');
        const own = await readFinance(participant.request, event.id, false);
        await expense.locator('[name="amount"]').fill('013.50');
        await expense.locator('[name="amount"]').hover();
        await page.mouse.wheel(0, 120);
        await expect(expense.locator('[name="amount"]')).not.toBeFocused();
        await expect(expense.locator('[name="amount"]')).toHaveValue('013.50');
        await expense.locator('[name="description"]').fill('P8 attributed organizer expense');
        await expect(expense.locator('[name="amount"]')).toHaveValue('013.50');
        await expense.locator('[name="registrationId"]').selectOption(own.registrationId!);
        await expense.locator('[name="proof"]').setInputFiles(proof('p8-organizer.pdf'));
        await expense.getByRole('button', {name: 'Add expense', exact: true}).click();
        await expect(expense.locator('[name="amount"]')).toHaveValue('');
        await expect(expense.locator('[name="proof"]')).toHaveValue('');
        await expense.getByRole('button', {name: 'Cancel', exact: true}).click();
        const attributed = (await readFinance(participant.request, event.id, false)).invoices.find(row => row.description === 'P8 attributed organizer expense')!;
        expect(attributed).toMatchObject({organizerRecorded: true, participantName: 'P8 paid-by participant', amount: '13.50', canClose: true});
        expect((await financeFixtureRequest(other.request, 'GET', attributed.proofUrl!)).status()).toBe(403);
        expect((await financeFixtureRequest(participant.request, 'GET', attributed.proofUrl!)).status()).toBe(200);

        const pending = (await readFinance(page.request, event.id, true)).invoices.find(row => row.description === 'P8 immutable original receipt')!;
        const row = pool.locator(`[data-finance-invoice="${pending.id}"]`);
        await row.locator('.invoice-corrected-amount').fill('35');
        await row.locator('.invoice-corrected-description').fill('P8 effective accepted receipt');
        await row.getByRole('button', {name: 'Accept', exact: true}).click();
        const review = page.getByRole('dialog');
        await expect(review.locator('input, textarea')).toHaveCount(0);
        await review.getByRole('button', {name: 'Accept', exact: true}).click();
        await expect.poll(async () => (await readFinance(page.request, event.id, true)).invoices.find(invoice => invoice.id === pending.id)?.status).toBe('APPROVED');
        await expect(row).toContainText('P8 immutable original receipt');
        await expect(row).toContainText('P8 effective accepted receipt');
        await row.getByRole('button', {name: 'Correct', exact: true}).click();
        const correction = page.getByRole('dialog');
        await correction.locator('[name="correctedAmount"]').fill('32');
        await correction.locator('[name="correctedDescription"]').fill('P8 cancelled source draft');
        await correction.getByRole('button', {name: 'Continue', exact: true}).click();
        await correction.getByRole('button', {name: 'Back to edit', exact: true}).click();
        await expect(correction.locator('[name="correctedDescription"]')).toHaveValue('P8 cancelled source draft');
        await correction.getByRole('button', {name: 'Continue', exact: true}).click();

        // A separate API command changes saved inputs after review. Applying the captured
        // revision must reject definitely and preserve the reviewed correction.
        expect((await financeFixtureRequest(page.request, 'POST', `${fixtureEndpoint}/settings`, {data: {sendCalculationEmails: false, roundUpShares: false, distribution: 'EQUAL', description: 'Concurrent pool settings'}})).status()).toBe(200);
        await correction.getByRole('button', {name: 'Confirm correction', exact: true}).click();
        await expect(correction).toContainText(/changed|conflict|review/i);
        expect((await readFinance(page.request, event.id, true)).invoices.find(invoice => invoice.id === pending.id)?.correctedAmount).toBe('35.00');
        await correction.getByRole('button', {name: 'Back to edit', exact: true}).click();
        await expect(correction.locator('[name="correctedDescription"]')).toHaveValue('P8 cancelled source draft');
        page.once('dialog', dialog => dialog.accept());
        await correction.getByRole('button', {name: 'Cancel', exact: true}).click();
        expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentMarker);
        expect(navigations).toEqual([]);

        const german = await openPool(page, event.id, poolId, 'de');
        await page.setViewportSize({width: 390, height: 844});
        await german.getByRole('button', {name: 'Pooleinstellungen', exact: true}).click();
        await expectUsableFrontendLayout(page.getByRole('dialog'));
        await expectReadableSelection(page.getByRole('dialog').locator('[name="distribution"]'));
        if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
            await page.getByRole('dialog').screenshot({path: info.outputPath('vue-p8-settings-german-390.png'), animations: 'disabled'});
        }
    } finally {
        await participant.close();
        await other.close();
    }
});

/**
 * Save allocation families separately, preserve a sibling adjustment draft and restrict participant coverage to
 * its own payer.
 */
test('saves allocation forms separately, retains an additive draft during removal and keeps participant coverage restricted to its own payer', async ({page, browser, baseURL}, info) => {
    test.setTimeout(150_000);
    const participant = await browser.newContext({baseURL});
    const other = await browser.newContext({baseURL});
    try {
        const event = await createFrontendEventFixture(page.request);
        await registerParticipant(participant.request, event.id, 'P8 allocation payer');
        await registerParticipant(other.request, event.id, 'P8 allocation beneficiary');
        const poolId = await createFinancePoolFixture(page.request, event.id, {
            name: 'P8 allocation inputs', distribution: 'EQUAL', assignAll: true, sendCalculationEmails: false,
        });
        const ownId = (await readFinance(participant.request, event.id, false)).registrationId!;
        const otherId = (await readFinance(other.request, event.id, false)).registrationId!;
        for (const width of [1280, 390]) {
            await page.setViewportSize({width, height: 900});
            const vue = await openPool(page, event.id, poolId);
            await vue.getByRole('button', {name: 'Participants & factors', exact: true}).click();
            const allocation = page.getByRole('dialog');
            expect(new Set(await readSecondaryInstructionColors(allocation))).toEqual(new Set(['rgb(173, 181, 189)']));
            await expect(allocation.getByLabel('Share factor', {exact: true}).first()).toHaveAttribute('step', '0.0001');
            await expectUsableFrontendLayout(allocation);
            if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
                await allocation.screenshot({path: info.outputPath(`vue-p8-allocation-${width}.png`), animations: 'disabled'});
            }
            await allocation.getByRole('button', {name: 'Close', exact: true}).last().click();
        }
        const pool = page.locator(`[data-finance-pool="${poolId}"]`);
        const documentMarker = await page.evaluate(() => performance.timeOrigin);
        await pool.getByRole('button', {name: 'Participants & factors', exact: true}).click();
        const allocation = page.getByRole('dialog');
        await allocation.getByLabel('Assign to all participants', {exact: true}).uncheck();
        const payer = allocation.locator(`[data-finance-assignment="${ownId}"]`);
        const beneficiary = allocation.locator(`[data-finance-assignment="${otherId}"]`);
        await payer.getByLabel('Share factor', {exact: true}).fill('0');
        await beneficiary.getByLabel('Share factor', {exact: true}).fill('1.2500');
        await beneficiary.getByLabel('Exempt', {exact: true}).check();
        await allocation.getByRole('button', {name: 'Save participants & factors', exact: true}).click();
        await expect.poll(async () => (await readFinance(page.request, event.id, true)).pools.find(row => row.id === poolId)?.assignments?.find(row => row.registrationId === ownId)?.factor).toBe('0.0000');
        expect((await readFinance(page.request, event.id, true)).pools.find(row => row.id === poolId)?.assignments?.find(row => row.registrationId === otherId))
            .toMatchObject({factor: '1.2500', isExempt: true});
        await allocation.getByRole('button', {name: 'Close', exact: true}).last().click();

        // Removing a saved adjustment must leave the separate additive form's current draft untouched.
        await pool.getByRole('button', {name: 'Surcharges & rebates', exact: true}).click();
        const adjustments = page.getByRole('dialog');
        await adjustments.getByLabel('Participant', {exact: true}).selectOption(ownId);
        await adjustments.getByLabel('Amount (negative for a rebate)', {exact: true}).fill('-3.25');
        await adjustments.getByLabel('Note', {exact: true}).fill('P8 saved signed rebate');
        await adjustments.getByRole('button', {name: 'Add surcharge or rebate', exact: true}).click();
        await expect(adjustments.locator('[data-finance-adjustment]')).toHaveCount(1);
        await expect(adjustments).toContainText('Rebate');

        // The shared saved notification overlays the dialog without moving its
        // fields. Use its ordinary dismissal before editing the saved row below.
        const savedAdjustmentNotice = adjustments.locator('[data-frontend-notices] .frontend-notification.alert-success')
            .filter({hasText: 'Adjustment saved.'});
        await expect(savedAdjustmentNotice).toBeVisible();
        const dismissAdjustmentNotice = savedAdjustmentNotice.getByRole('button', {name: 'Dismiss notification', exact: true});
        await expect(dismissAdjustmentNotice).toBeEnabled();
        await dismissAdjustmentNotice.click();
        await expect(savedAdjustmentNotice).toHaveCount(0);
        await adjustments.getByLabel('Participant', {exact: true}).selectOption(otherId);
        await adjustments.getByLabel('Amount (negative for a rebate)', {exact: true}).fill('2.50');
        await adjustments.getByLabel('Note', {exact: true}).fill('P8 unsaved sibling adjustment');
        await adjustments.locator('[data-finance-adjustment]').getByRole('button', {name: /^Remove Rebate for/u}).click();
        await expect(adjustments.locator('[data-finance-removal-review]')).toBeVisible();
        await adjustments.getByRole('button', {name: 'Remove adjustment', exact: true}).click();
        await expect(adjustments.locator('[data-finance-adjustment]')).toHaveCount(0);
        await expect(adjustments.getByLabel('Note', {exact: true})).toHaveValue('P8 unsaved sibling adjustment');
        await expect(adjustments.getByLabel('Amount (negative for a rebate)', {exact: true})).toHaveValue('2.50');
        page.once('dialog', dialog => dialog.accept());
        await adjustments.getByRole('button', {name: 'Close', exact: true}).last().click();

        await pool.getByRole('button', {name: 'Manage takeovers', exact: true}).click();
        const coverage = page.getByRole('dialog');
        await coverage.getByLabel('Payer', {exact: true}).selectOption(ownId);
        await coverage.locator(`[data-finance-beneficiary="${otherId}"]`).getByRole('checkbox').check();
        await coverage.getByRole('button', {name: 'Save changes', exact: true}).click();
        await expect.poll(async () => (await readFinance(page.request, event.id, true)).pools.find(row => row.id === poolId)?.currentCoverageGroups?.[0]?.payerId).toBe(ownId);
        await coverage.getByRole('button', {name: 'Close', exact: true}).last().click();
        await pool.getByRole('button', {name: 'Edit takeovers for P8 allocation payer', exact: true}).click();
        await expect(page.getByRole('dialog').getByLabel('Payer', {exact: true})).toHaveValue(ownId);
        await expect(page.getByRole('dialog').locator(`[data-finance-beneficiary="${otherId}"]`).getByRole('checkbox')).toBeChecked();
        await page.getByRole('dialog').getByRole('button', {name: 'Close', exact: true}).last().click();

        // Submission access is independently reversible before calculation. A
        // cancelled confirmation cannot spend a revision or issue a mutation.
        let accessRequests = 0;
        function trackSubmissionAccess(request: Request): void {
            if (request.method() === 'POST' && request.url().endsWith(`/finance/pools/${poolId}/submission-state`)) accessRequests++;
        }
        page.on('request', trackSubmissionAccess);
        await pool.getByRole('button', {name: 'Close participant invoices', exact: true}).click();
        await page.getByRole('dialog').getByRole('button', {name: 'Cancel', exact: true}).click();
        expect(accessRequests).toBe(0);
        expect((await readFinance(page.request, event.id, true)).pools.find(row => row.id === poolId)?.status).toBe('OPEN');
        await pool.getByRole('button', {name: 'Close participant invoices', exact: true}).click();
        await page.getByRole('dialog').getByRole('button', {name: 'Close participant invoices', exact: true}).click();
        await expect.poll(async () => (await readFinance(page.request, event.id, true)).pools.find(row => row.id === poolId)?.status).toBe('ORGANIZER_ONLY');
        expect((await financeFixtureRequest(participant.request, 'POST', `/api/v1/events/${event.id}/finance/pools/${poolId}/takeovers`, {data: {beneficiaries: []}})).status()).toBe(409);
        await pool.getByRole('button', {name: 'Open participant invoices', exact: true}).click();
        await page.getByRole('dialog').getByRole('button', {name: 'Open participant invoices', exact: true}).click();
        await expect.poll(async () => (await readFinance(page.request, event.id, true)).pools.find(row => row.id === poolId)?.status).toBe('OPEN');
        expect(accessRequests).toBe(2);
        page.off('request', trackSubmissionAccess);
        expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentMarker);

        const personalPage = await participant.newPage();
        await personalPage.goto(`/event/${event.id}?locale=en`);
        await waitForFrontendHydration(personalPage);
        const finance = personalPage.locator('[data-finance-section]');
        const toggle = finance.locator('.accordion-button').first();
        if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
        await finance.locator(`[data-finance-participant-pool="${poolId}"]`).getByRole('button', {name: 'Manage takeovers', exact: true}).click();
        const personalCoverage = personalPage.getByRole('dialog');
        await expect(personalCoverage.getByLabel('Payer', {exact: true})).toHaveCount(0);
        await expect(personalCoverage.locator(`[data-finance-beneficiary="${otherId}"]`).getByRole('checkbox')).toBeChecked();
        await personalCoverage.locator(`[data-finance-beneficiary="${otherId}"]`).getByRole('checkbox').uncheck();
        await personalCoverage.getByRole('button', {name: 'Save changes', exact: true}).click();
        await expect.poll(async () => (await readFinance(page.request, event.id, true)).pools.find(row => row.id === poolId)?.currentCoverageGroups?.length).toBe(0);
    } finally {
        await participant.close();
        await other.close();
    }
});

for (const width of [320]) {

    /**
     * Complete German organizer/participant form journeys with lexical drafts, saved reads and visible
     * phone-width instructions.
     */
    test(`completes German finance input, review and participant journeys with readable instructions at ${width}px`, async ({page, browser, baseURL}, info) => {
        test.setTimeout(150_000);
        const messages = createTranslator('de');
        const participant = await browser.newContext({baseURL, viewport: {width, height: 900}});
        const other = await browser.newContext({baseURL});
        const errors: string[] = [];
        page.on('pageerror', error => errors.push(error.message));
        try {
            const event = await createFrontendEventFixture(page.request);
            await registerParticipant(participant.request, event.id, 'Zahlende Person am See');
            await registerParticipant(other.request, event.id, 'Mitreisende Person am See');
            await page.setViewportSize({width, height: 900});
            await page.goto(`/event/${event.id}/admin?locale=de`, {waitUntil: 'domcontentloaded'});
            await waitForFrontendHydration(page);
            const documentTime = await page.evaluate(() => performance.timeOrigin);
            const finance = page.locator('[data-finance-section]');
            await finance.getByRole('button', {name: messages.t('finance.createPool'), exact: true}).click();
            const creation = page.getByRole('dialog');
            const poolName = `Reisekosten ${width}`;
            await creation.locator('[name="name"]').fill(poolName);
            await creation.locator('[name="distribution"]').selectOption('EQUAL');
            await creation.locator('[name="assignAll"]').check();
            await expectUsableFrontendLayout(creation);
            await page.setViewportSize({width: 390, height: 900});
            await expectUsableFrontendLayout(creation);
            await page.setViewportSize({width, height: 900});
            const creationColors = await readSecondaryInstructionColors(creation);
            expect(creationColors.length).toBeGreaterThan(0);
            expect(new Set(creationColors)).toEqual(new Set(['rgb(173, 181, 189)']));
            await creation.getByRole('button', {name: messages.t('finance.addPool'), exact: true}).click();
            await expect.poll(async () => (await readFinance(page.request, event.id, true)).pools.some(pool => pool.name === poolName)).toBe(true);
            const poolId = (await readFinance(page.request, event.id, true)).pools.find(pool => pool.name === poolName)!.id;
            const ownId = (await readFinance(participant.request, event.id, false)).registrationId!;
            const otherId = (await readFinance(other.request, event.id, false)).registrationId!;
            await dismissFrontendSuccessNotifications(page);

            // Confirmed creation finishes its dialog before another saved pool
            // action begins; no additional Cancel step is required.
            await expect(creation).toBeHidden();
            const pool = finance.locator(`[data-finance-pool="${poolId}"]`);
            const toggle = pool.locator('.accordion-button').first();
            if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();

            // Every dialog remains inside one Event document. Its explicit
            // finance theme survives the portal independently of the opener.
            await pool.getByRole('button', {name: messages.t('finance.poolSettings'), exact: true}).click();
            const settings = page.getByRole('dialog');
            await expectUsableFrontendLayout(settings);
            await expectReadableSelection(settings.locator('[name="distribution"]'));
            expect(new Set(await readSecondaryInstructionColors(settings))).toEqual(new Set(['rgb(173, 181, 189)']));
            await settings.locator('[name="description"]').fill('Gemeinsam gespeicherte Reisekosten');
            await settings.locator('[name="sendCalculationEmails"]').uncheck();
            await settings.getByRole('button', {name: messages.t('finance.savePoolSettings'), exact: true}).click();
            await expect.poll(async () => (await readFinance(page.request, event.id, true)).pools.find(pool => pool.id === poolId)?.description)
                .toBe('Gemeinsam gespeicherte Reisekosten');
            await dismissFrontendSuccessNotifications(page);
            await settings.getByRole('button', {name: messages.t('common.close'), exact: true}).last().click();

            await pool.getByRole('button', {name: messages.t('finance.addInvoiceAmount'), exact: true}).click();
            const expense = page.getByRole('dialog');
            await expectUsableFrontendLayout(expense);
            expect(new Set(await readSecondaryInstructionColors(expense))).toEqual(new Set(['rgb(173, 181, 189)']));
            await expect(expense.locator('[name="amount"]')).toHaveAttribute('inputmode', 'decimal');
            await expense.locator('[name="amount"]').fill('013.50');
            await expense.locator('[name="description"]').fill('Beleg der zahlenden Person');
            await expense.locator('[name="registrationId"]').selectOption(ownId);
            await expect(expense.locator('[name="amount"]')).toHaveValue('013.50');
            if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
                await expense.screenshot({path: info.outputPath(`german-finance-expense-${width}.png`), animations: 'disabled'});
            }
            await expense.getByRole('button', {name: messages.t('finance.addExpense'), exact: true}).click();
            await expect(expense.locator('[name="amount"]')).toHaveValue('');
            const attributed = (await readFinance(participant.request, event.id, false)).invoices.find(invoice => invoice.description === 'Beleg der zahlenden Person')!;
            expect(attributed).toMatchObject({amount: '13.50', organizerRecorded: true, participantName: 'Zahlende Person am See'});
            await dismissFrontendSuccessNotifications(page);
            await expense.getByRole('button', {name: messages.t('common.cancel'), exact: true}).click();
            await expect(pool.locator(`[data-finance-invoice="${attributed.id}"]`)).toContainText('13,50');

            // Seed the independent source receipt through the admitted API;
            // acceptance itself uses the actual German browser controls.
            const endpoint = `/api/v1/events/${event.id}/finance/pools/${poolId}`;
            await submitFinanceInvoiceFixture(participant.request, `${endpoint}/invoices`,
                {amount: '22.50', description: 'Zu prüfender Teilnehmerbeleg'}, proof(`german-${width}.pdf`));
            await finance.getByRole('button', {name: messages.t('common.refresh'), exact: true}).first().click();
            const pending = (await readFinance(page.request, event.id, true)).invoices.find(invoice => invoice.description === 'Zu prüfender Teilnehmerbeleg')!;
            const row = pool.locator(`[data-finance-invoice="${pending.id}"]`);

            // Optional NEW-invoice correction deliberately preserves the native
            // accepted precision instead of applying retroactive step validation.
            await row.locator('.invoice-corrected-amount').fill('22.333');
            await expect(row.locator('.invoice-corrected-amount')).toHaveValue('22.333');
            await row.getByRole('button', {name: messages.t('finance.accept'), exact: true}).click();
            const review = page.getByRole('dialog');
            await expectUsableFrontendLayout(review);
            await expect(review.locator('input, textarea')).toHaveCount(0);
            await expect(review).toContainText('22.333');
            await captureReviewSurface(review, info, `vue-p8-approve-german-${width}`);
            const approved = page.waitForResponse(response => response.request().method() === 'POST'
                && response.url().endsWith(`/finance/pools/${poolId}/invoices/${pending.id}/approve`));
            await review.getByRole('button', {name: messages.t('finance.accept'), exact: true}).click();
            const approval = await approved;
            expect(approval.status()).toBe(200);
            expect(approval.request().postDataJSON()).toMatchObject({correctedAmount: '22.333'});
            await expect.poll(async () => (await readFinance(page.request, event.id, true)).invoices.find(invoice => invoice.id === pending.id)?.status).toBe('APPROVED');
            await dismissFrontendSuccessNotifications(page);

            await pool.getByRole('button', {name: messages.t('finance.participantsFactors'), exact: true}).click();
            const allocation = page.getByRole('dialog');
            await expectUsableFrontendLayout(allocation);
            expect(new Set(await readSecondaryInstructionColors(allocation))).toEqual(new Set(['rgb(173, 181, 189)']));
            const payer = allocation.locator(`[data-finance-assignment="${ownId}"]`);
            await payer.getByLabel(messages.t('finance.shareFactor'), {exact: true}).fill('002.5000');
            await allocation.getByLabel(messages.t('finance.searchParticipants'), {exact: true}).fill('not a match');
            await allocation.getByLabel(messages.t('finance.searchParticipants'), {exact: true}).fill('');
            await expect(payer.getByLabel(messages.t('finance.shareFactor'), {exact: true})).toHaveValue('002.5000');
            if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
                await allocation.screenshot({path: info.outputPath(`german-finance-allocation-${width}.png`), animations: 'disabled'});
            }
            await allocation.getByRole('button', {name: messages.t('finance.saveParticipantsFactors'), exact: true}).click();
            await expect.poll(async () => (await readFinance(page.request, event.id, true)).pools.find(pool => pool.id === poolId)?.assignments?.find(person => person.registrationId === ownId)?.factor).toBe('2.5000');
            await dismissFrontendSuccessNotifications(page);
            await allocation.getByRole('button', {name: messages.t('common.close'), exact: true}).last().click();

            await pool.getByRole('button', {name: messages.t('finance.surchargesRebates'), exact: true}).click();
            const adjustment = page.getByRole('dialog');
            await adjustment.getByLabel(messages.t('finance.participant5'), {exact: true}).selectOption(ownId);
            await adjustment.getByLabel(messages.t('finance.amountNegativeForARebate'), {exact: true}).fill('-003.25');
            await adjustment.getByLabel(messages.t('finance.note'), {exact: true}).fill('Gemeinsamer Fahrtrabatt');
            await expectUsableFrontendLayout(adjustment);
            expect(new Set(await readSecondaryInstructionColors(adjustment))).toEqual(new Set(['rgb(173, 181, 189)']));
            await adjustment.getByRole('button', {name: messages.t('finance.addSurchargeOrRebate'), exact: true}).click();
            await expect(adjustment.locator('[data-finance-adjustment]')).toHaveCount(1);
            expect((await readFinance(page.request, event.id, true)).pools.find(pool => pool.id === poolId)?.surcharges)
                .toContainEqual(expect.objectContaining({registrationId: ownId, amount: '-3.25', note: 'Gemeinsamer Fahrtrabatt'}));
            await expect(adjustment).toContainText('3,25');
            await dismissFrontendSuccessNotifications(page);
            await adjustment.getByRole('button', {name: messages.t('common.close'), exact: true}).last().click();

            await pool.getByRole('button', {name: messages.t('finance.manageTakeovers2'), exact: true}).click();
            const coverage = page.getByRole('dialog');
            await coverage.getByLabel(messages.t('finance.payer'), {exact: true}).selectOption(ownId);
            await coverage.locator(`[data-finance-beneficiary="${otherId}"]`).getByRole('checkbox').check();
            await expectUsableFrontendLayout(coverage);
            expect(new Set(await readSecondaryInstructionColors(coverage))).toEqual(new Set(['rgb(173, 181, 189)']));
            await coverage.getByRole('button', {name: messages.t('finance.saveChanges'), exact: true}).click();
            await expect.poll(async () => (await readFinance(page.request, event.id, true)).pools.find(pool => pool.id === poolId)?.currentCoverageGroups?.[0]?.payerId).toBe(ownId);
            await dismissFrontendSuccessNotifications(page);
            await coverage.getByRole('button', {name: messages.t('common.close'), exact: true}).last().click();

            const personal = await participant.newPage();
            personal.on('pageerror', error => errors.push(error.message));
            await personal.goto(`/event/${event.id}?locale=de`, {waitUntil: 'domcontentloaded'});
            await waitForFrontendHydration(personal);
            const personalTime = await personal.evaluate(() => performance.timeOrigin);
            const ownFinance = personal.locator('[data-finance-section]');
            const ownToggle = ownFinance.locator('.accordion-button').first();
            if (await ownToggle.getAttribute('aria-expanded') !== 'true') await ownToggle.click();
            const personalPool = ownFinance.locator(`[data-finance-participant-pool="${poolId}"]`);
            await personalPool.getByRole('button', {name: messages.t('finance.manageTakeovers2'), exact: true}).click();
            const personalCoverage = personal.getByRole('dialog');
            await expect(personalCoverage.getByLabel(messages.t('finance.payer'), {exact: true})).toHaveCount(0);
            await expect(personalCoverage.locator(`[data-finance-beneficiary="${otherId}"]`).getByRole('checkbox')).toBeChecked();
            await expectUsableFrontendLayout(personalCoverage);
            await personalCoverage.getByRole('button', {name: messages.t('common.close'), exact: true}).last().click();
            await ownFinance.getByRole('button', {name: messages.t('finance.submitAnInvoiceHistory'), exact: true}).click();
            const submission = ownFinance.locator('[data-finance-submission]');
            await submission.getByLabel(messages.t('finance.choosePool'), {exact: true}).selectOption(poolId);
            await submission.getByLabel(messages.t('finance.amount'), {exact: true}).fill('007.50');
            await submission.getByLabel(messages.t('finance.description'), {exact: true}).fill('Deutscher Beleg vom Telefon');
            await submission.getByLabel(messages.t('finance.proofImageOrPDF'), {exact: true}).setInputFiles(proof(`phone-${width}.pdf`));
            await expectUsableFrontendLayout(submission);
            await expect(submission.getByLabel(messages.t('finance.amount'), {exact: true})).toHaveValue('007.50');
            await submission.getByRole('button', {name: messages.t('finance.submitInvoice'), exact: true}).click();
            await expect.poll(async () => (await readFinance(participant.request, event.id, false)).invoices.find(invoice => invoice.description === 'Deutscher Beleg vom Telefon')?.amount).toBe('7.50');
            await expect(submission.getByLabel(messages.t('finance.amount'), {exact: true})).toHaveValue('');
            await expect(submission.getByLabel(messages.t('finance.proofImageOrPDF'), {exact: true})).toHaveValue('');
            const personalHistoryColors = await readSecondaryInstructionColors(ownFinance.locator('[data-finance-history]'));
            expect(personalHistoryColors.length).toBeGreaterThan(0);
            expect(new Set(personalHistoryColors)).toEqual(new Set(['rgb(173, 181, 189)']));
            expect(await personal.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
            expect(await personal.evaluate(() => performance.timeOrigin)).toBe(personalTime);
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
            expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentTime);
            expect(errors).toEqual([]);
        } finally {
            await participant.close();
            await other.close();
        }
    });
}

/**
 * Lose one real expense's response, inspect saved history and release the draft only after explicit user
 * acknowledgement.
 */
test('protects a committed organizer expense after response loss until deliberate history inspection without resubmission', async ({page, context}) => {
    test.setTimeout(90_000);
    const event = await createFrontendEventFixture(page.request);
    const poolId = await createFinancePoolFixture(page.request, event.id, {
        name: 'P8 unknown organizer result', distribution: 'EQUAL', assignAll: true, sendCalculationEmails: false,
    });
    const pool = await openPool(page, event.id, poolId);
    await pool.getByRole('button', {name: 'Add invoice / amount', exact: true}).click();
    const expense = page.getByRole('dialog');
    await expense.locator('[name="amount"]').fill('18');
    await expense.locator('[name="description"]').fill('P8 committed response lost');
    await expense.locator('[name="proof"]').setInputFiles(proof());
    const endpoint = `/api/v1/events/${event.id}/finance/pools/${poolId}/invoices/organizer`;
    let requests = 0;
    page.on('request', request => {if (request.method() === 'POST' && request.url().endsWith(endpoint)) requests++;});
    const interception = await context.newCDPSession(page);
    let pausedId: string | undefined;
    const pause = observeFinanceResponsePause(interception, request => {pausedId = request.requestId;});
    try {

        // Pause only response delivery; an independent admitted read below must find the single saved expense.
        await interception.send('Fetch.enable', {patterns: [{urlPattern: new URL(endpoint, page.url()).href, requestStage: 'Response'}]});
        const submit = expense.getByRole('button', {name: 'Add expense', exact: true});
        await submit.click();
        const committed = await pause.waitForPause();
        expect(committed.responseStatusCode).toBe(200);
        await expect(submit).toBeDisabled();
        expect((await readFinance(page.request, event.id, true)).invoices.filter(invoice => invoice.description === 'P8 committed response lost')).toHaveLength(1);
        await interception.send('Fetch.failRequest', {requestId: committed.requestId, errorReason: 'Failed'});
        pausedId = undefined;
        await expect(expense).toContainText(/could not confirm|unconfirmed/i);
        await expect(submit).toBeDisabled();
        await expense.locator('form').evaluate(form => form.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true})));
        expect(requests).toBe(1);

        // Reading history does not itself permit another upload or discard the retained uncertain draft.
        await expense.getByRole('button', {name: 'Check invoice history', exact: true}).click();
        await expect(submit).toBeDisabled();
        await expect(expense.locator('[name="description"]')).toHaveValue('P8 committed response lost');
        await expense.getByRole('button', {name: 'I have checked the invoice history', exact: true}).click();
        await expect(submit).toBeEnabled();
        await expect(expense.locator('[name="amount"]')).toHaveValue('');
        await expect(expense.locator('[name="proof"]')).toHaveValue('');
        expect(requests).toBe(1);
        expect((await readFinance(page.request, event.id, true)).invoices.filter(invoice => invoice.description === 'P8 committed response lost')).toHaveLength(1);
    } finally {
        pause.dispose();
        if (pausedId) await interception.send('Fetch.continueResponse', {requestId: pausedId}).catch(() => undefined);
        await interception.send('Fetch.disable').catch(() => undefined);
        await interception.detach().catch(() => undefined);
    }
});
