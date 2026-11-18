/**
 * Exercises Profile creation, selection and editing through the built browser UI and actual persisted API projections.
 * The workflow proves that creation preserves the active Profile, roster switching selects the new identity, and
 * editing saves both name and default choice.
 * Browser-side observations record semantic controls, computed presentation and footer geometry at desktop/mobile
 * sizes; independent assertions check actual translations, onward routes, usability and refresh.
 * No response or Session is mocked. The runner owns the page and prepared database, and each viewport's error observer
 * is removed even on failure.
 */


import type {SessionViewContract} from '../../src/types/shared/ApiSchemas';
import {test, expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';

import {createE2ELogin} from '../factories/e2eCoreFactory';
import {commandHeadersForE2E} from '../keywords/transport/http';
import {expectUsableFrontendLayout} from '../keywords/presentation/layout';
import {loginForE2E} from '../keywords/identity/commands';
import {waitForFrontendHydration} from '../keywords/frontendDynamicKeywords';
import {createTranslator} from '../../src/common/localization/translator';

/**
 * Observe the actual Profile form and footer inside the browser's current saved-profile document.
 * Read semantic controls, values, computed styles and relative/raw geometry without changing DOM state or constructing
 * an expected layout.
 * Return serializable evidence for independent responsive wording, state and usability assertions; required
 * form/footer elements must already exist.
 */
function profilePresentation() {

    // Capture the current saved form state and real element bounds before deriving comparable observations.
    const form = document.querySelector<HTMLFormElement>('form:has(#name)')!;
    const footer = document.querySelector('footer')!;
    const formBounds = form.getBoundingClientRect();
    const footerBounds = footer.getBoundingClientRect();
    const name = form.querySelector<HTMLInputElement>('#name')!;
    const checkbox = form.querySelector<HTMLInputElement>('#isDefault')!;

    // Use stable semantic controls instead of comparing different framework DOM
    // wrappers. Every field, its explanation, the submit row and onward actions
    // participate; a matching name input alone cannot establish form parity.
    const selectors = ['label.form-label', '#name', '.col-md-6:has(#isDefault)',
        '#isDefault', '.form-check-label', 'button[type="submit"]', 'a.btn'];
    const controls = [];
    for (const selector of selectors) {
        for (const element of form.querySelectorAll<HTMLElement>(selector)) {
            controls.push(presentation(element, formBounds));
        }
    }
    const links = [];

    // Keep footer link wording and destinations alongside their actual geometry, independently from form controls.
    for (const link of footer.querySelectorAll<HTMLAnchorElement>('a')) {
        links.push({...presentation(link, footerBounds), href: link.href});
    }
    return {
        form: {width: formBounds.width, height: formBounds.height, controls,
            name: name.value, placeholder: name.placeholder, required: name.required,
            checked: checkbox.checked, nameDisabled: name.disabled, checkboxDisabled: checkbox.disabled},
        footer: {...presentation(footer, footerBounds), links, x: footerBounds.x,

            // scrollHeight is an integer CSS-pixel measurement; keep its derived
            // gap at that precision rather than compare fractional rounding noise.
            pageBottomGap: Math.round(document.documentElement.scrollHeight - footerBounds.bottom - window.scrollY)},
    };

    /**
     * Read this element's rendered innerText and normalize whitespace while retaining visible wording and block
     * boundaries.
     * Return plain comparable text without interpreting markup, translating labels or changing the node.
     * The caller supplies a real rendered element; this browser helper does not select an expected message.
     */
    function text(element: HTMLElement): string {

        // innerText preserves rendered block boundaries. textContent would join
        // a following block label onto the preceding sentence in native Pug.
        return element.innerText.replace(/\s+/gu, ' ').trim();
    }

    /**
     * Capture the supplied real element's bounds, visible text and computed appearance relative to the selected origin
     * rectangle.
     * Return dimensions, font/line metrics, colors and display state without moving the element or normalizing away
     * wrapping differences.
     * Relative coordinates exclude shell positioning while the footer observation separately retains its absolute
     * position.
     */
    function presentation(element: HTMLElement, origin: DOMRect) {

        // Preserve rendered dimensions and computed appearance; only coordinates are made relative to the selected origin.
        const bounds = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return {text: text(element), x: bounds.x - origin.x, y: bounds.y - origin.y,
            width: bounds.width, height: bounds.height, font: style.fontSize, weight: style.fontWeight,
            lineHeight: style.lineHeight, color: style.color, background: style.backgroundColor,
            border: style.borderColor, display: style.display, visibility: style.visibility, opacity: style.opacity};
    }
}

/**
 * Use the real browser to create a distinct Profile, verify active identity is unchanged, then switch through its saved roster row.
 * Edit name/default state and independently reread persistence before checking desktop/mobile controls, translated wording, navigation and refresh.
 * Retain actual hydration and browser errors, attach raw geometry evidence, and release each error listener even when an assertion fails.
 */
test('profile creation, switching and editing share the built application and native persistence', async ({page}, testInfo) => {
    await loginForE2E(page.request, createE2ELogin());
    const before = await (await page.request.get('/api/v1/session')).json() as SessionViewContract;
    const name = `P1 profile ${randomUUID().slice(0, 8)}`;

    // Complete creation through the built UI, then read its separately delivered display data.
    // Creating another profile must not switch the active profile.
    await page.goto('/users/profile/create?locale=en');
    await waitForFrontendHydration(page);
    await page.locator('#name').fill(name);
    const createdResponse = page.waitForResponse(response => response.url().endsWith('/api/v1/profiles')
        && response.request().method() === 'POST');
    await page.getByRole('button', {name: 'Create new profile', exact: true}).click();
    const created = await createdResponse;
    expect(created.status()).toBe(200);
    expect(await created.json()).toEqual({changed: true});
    const afterCreation = await (await page.request.get('/api/v1/session')).json() as SessionViewContract;
    expect(afterCreation.activeProfile?.id).toBe(before.activeProfile?.id);
    await expect(page).toHaveURL(/\/users\/profile\/manage/u);
    const profileRow = page.locator('main li').filter({hasText: name});
    await expect(profileRow).toBeVisible();

    // The roster adopts the existing switch operation. Its new context retires
    // private state, and the next editor must read this newly selected profile.
    await profileRow.getByRole('button', {name: 'Switch to profile', exact: true}).click();
    await expect(page).toHaveURL('/users/dashboard');
    await page.goto('/users/profile?locale=en');
    await waitForFrontendHydration(page);
    await expect(page.locator('#name')).toHaveValue(name);
    const renamed = `${name} edited`;
    await page.locator('#name').fill(renamed);
    await page.locator('#isDefault').uncheck();
    const updatedResponse = page.waitForResponse(response => response.url().endsWith('/api/v1/profiles/current')
        && response.request().method() === 'PATCH');
    await page.getByRole('button', {name: 'Submit changes', exact: true}).click();
    expect((await updatedResponse).status()).toBe(200);
    await expect(page.locator('#name')).toHaveValue(renamed);
    await expect(page.locator('#isDefault')).not.toBeChecked();

    // Independently reload the saved projection after the real UI command.
    const saved = await page.request.get('/api/v1/profiles/current', {headers: await commandHeadersForE2E(page.request)});
    expect(saved.status()).toBe(200);
    expect(await saved.json()).toMatchObject({name: renamed, isDefault: false});

    // Inspect both responsive layouts using the actual newly saved Profile.
    const savedProfile = await saved.json();
    for (const viewport of [{width: 1280, height: 900}, {width: 390, height: 844}]) {
        await page.setViewportSize(viewport);
        const saved = savedProfile;
        const browserErrors: string[] = [];

        /**
         * Record a real browser pageerror message in this viewport's local observation list.
         * Do not swallow an application exception, alter its message or decide whether it is expected.
         * The case removes this exact listener in finally and independently requires the captured list to remain
         * empty.
         */
        function recordError(error: Error): void {browserErrors.push(error.message);}
        page.on('pageerror', recordError);
        try {
            const savedName = saved.name as string;
            await expect(page.locator('#name')).toHaveValue(savedName);
            await expect(page.locator('#isDefault')).toBeVisible();
            await expect(page.locator('footer')).toBeVisible();
            await page.evaluate(() => document.fonts.ready);
            const frontend = await page.evaluate(profilePresentation);
            await testInfo.attach(`profile-presentation-${viewport.width}`, {
                body: JSON.stringify({frontend, browserErrors}, null, 2), contentType: 'application/json',
            });
            const translator = createTranslator('en');
            expect(frontend.form).toMatchObject({
                name: savedName, checked: saved.isDefault,
                placeholder: translator.t('profile.profileNamePlaceholder'), required: true, nameDisabled: false, checkboxDisabled: false
            });
            const form = page.locator('form:has(#name)');
            await expect(page.getByLabel(`${translator.t('profile.profileName')} *`, {exact: true})).toHaveValue(savedName);
            await expect(page.getByLabel(translator.t('profile.defaultProfile'), {exact: true})).toBeChecked({checked: saved.isDefault});
            await expect(form).toContainText(translator.t('profile.defaultExplanation'));
            await expect(page.getByRole('button', {name: translator.t('profile.saveProfile'), exact: true})).toBeEnabled();
            await expect(form.getByRole('link', {name: translator.t('profile.backHome'), exact: true})).toHaveAttribute('href', '/');
            await expect(form.getByRole('link', {name: translator.t('profile.showMigrationToken'), exact: true}))
                .toHaveAttribute('href', '/users/profile/migrate/request');
            await expect(form.getByRole('link', {name: translator.t('profile.deactivateTitle'), exact: true}))
                .toHaveAttribute('href', '/users/profile/delete');
            expect(frontend.form.controls.length).toBeGreaterThan(3);
            await expectUsableFrontendLayout(page.locator('form:has(#name)'));
            await expectUsableFrontendLayout(page.locator('footer'));
            const refreshed = page.waitForResponse(response => response.request().method() === 'GET'
                && new URL(response.url()).pathname === '/api/v1/profiles/current');
            await page.getByRole('button', {name: 'Refresh', exact: true}).click();
            expect((await refreshed).status()).toBe(200);
            await expect(page.locator('#name')).toHaveValue(savedName);
            if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
                await page.screenshot({path: testInfo.outputPath(`frontend-profile-${viewport.width}.png`), fullPage: true});
            }
            expect(browserErrors).toEqual([]);
        } finally {page.off('pageerror', recordError);}
    }
});
