/**
 * Exercises mounted Profile transfer, token issuance, deactivation and account/guest deletion with guarded real fixtures.
 * Private preview/history state remains distinct from explicit destructive JSON commands; saved row observations
 * and Session projections verify ownership/selection while document identity detects full-page departures.
 * Locale changes reuse confirmed completion notices without replaying commands, and Refresh remains a workflow-entry read.
 * Presentation cases inspect actual fields, warnings, paint and geometry at two widths; optional pictures supplement
 * the raw JSON observations retained for each admitted workflow.
 */

import {test, expect, type Browser, type Page, type Response} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
import {expectEmbeddedFrontendRefresh, expectUsableFrontendLayout} from '../keywords/presentation/layout';
import {loginForE2E} from '../keywords/identity/commands';
import {readProfileWorkflowFixtureForE2E} from '../keywords/identity/observations';
import {readVisiblePresentation} from '../keywords/presentation/inspection';
import {withProfileWorkflowFixtureForE2E} from '../keywords/identity/fixtures';
import {waitForFrontendHydration} from '../keywords/frontendDynamicKeywords';
import {createTranslator} from '../../src/common/localization/translator';

/** Snapshot the real built workflow geometry for recorded visual review. */
function workflowPresentation() {

    /** Read one actually laid-out workflow element's geometry, leaving absent/hidden controls distinguishable. */
    function bounds(selector: string) {
        const element = document.querySelector(selector);
        if (!element || !element.getClientRects().length) return null;
        const rectangle = element.getBoundingClientRect();
        return {x: rectangle.x, y: rectangle.y, width: rectangle.width, height: rectangle.height};
    }

    /** Read the actual submit control's computed colors when present without substituting theme expectations. */
    function submitColors() {
        const button = document.querySelector('main button[type="submit"]');
        if (!button) return null;
        const style = getComputedStyle(button);
        return {color: style.color, background: style.backgroundColor, border: style.borderColor};
    }

    return {heading: bounds('main h1'), field: bounds('main input:not([type="hidden"]):not([hidden])'),
        submit: bounds('main button[type="submit"]'), token: bounds('main .card-body > h3.text-center'),
        submitColors: submitColors(), footer: bounds('footer'),
        scrollWidth: document.documentElement.scrollWidth, scrollY: window.scrollY};
}

/** Await the browser document's real font readiness before a presentation capture. */
async function waitForWorkflowFonts(): Promise<void> { await document.fonts.ready; }

/** The shared heading paints its card-header wrapper; native paints h1 itself.
 * Measure the actual displayed header without requiring duplicate translucent
 * backgrounds on a child and its parent. Raw element styles remain evidence. */
async function readWorkflowHeadingPaint(page: Page) {
    const heading = page.locator('main > .card h1');
    await expect(heading).toHaveCount(1);
    return heading.evaluate(element => {
        const header = element.closest('.card-header');
        if (!header) throw new Error('Workflow heading must belong to its card header.');
        return {text: element.textContent!.replace(/\s+/gu, ' ').trim(),
            ownBackground: getComputedStyle(element).backgroundColor,
            headerBackground: getComputedStyle(header).backgroundColor};
    });
}

/** Translate the same confirmed notice through the real locale command. Reading
 * another language must neither replace its DOM receipt nor replay the completed
 * transfer/deactivation/deletion operation. Timer boundaries have mounted coverage. */
async function expectWorkflowCompletion(page: Page, english: string, german: string, commandPath: string, translate = false): Promise<void> {
    const notice = page.locator('[data-frontend-notices] .alert-success').filter({hasText: english});
    await expect(notice).toHaveText(english);
    if (!translate) return;
    await notice.evaluate(element => { element.dataset.e2eCompletion = 'confirmed'; });
    const repeatedCommands: string[] = [];
    page.on('request', recordRepeatedCommand);
    try {
        await page.locator('#frontend-locale').selectOption('de');
        const retained = page.locator('[data-e2e-completion="confirmed"]');
        await expect(retained).toHaveText(german);
        await page.locator('#frontend-locale').selectOption('en');
        await expect(retained).toHaveText(english);
        expect(repeatedCommands).toEqual([]);
    } finally { page.off('request', recordRepeatedCommand); }

    /** Record non-GET attempts at the completed operation while locale changes translate its retained notice. */
    function recordRepeatedCommand(request: import('@playwright/test').Request): void {
        if (request.method() !== 'GET' && new URL(request.url()).pathname === commandPath) repeatedCommands.push(request.url());
    }
}

/** Observe real main-frame requests alongside the document lifetime assertion.
 * API requests and lazy assets cannot count as a successful SPA departure. */
function observeDocumentNavigations(page: Page): string[] {
    const paths: string[] = [];
    page.on('request', function recordDocumentRequest(request) {
        if (request.isNavigationRequest() && request.frame() === page.mainFrame()) paths.push(new URL(request.url()).pathname);
    });
    return paths;
}

/** Obtain the source token through its genuine built page under an independent guest cookie. */
async function migrationTokenForWorkflow(browser: Browser, baseURL: string | undefined, loginPath: string): Promise<string> {
    const sourceContext = await browser.newContext({baseURL, extraHTTPHeaders: {Connection: 'close'}});
    try {
        const source = await sourceContext.newPage();
        expect((await source.request.get(loginPath, {maxRedirects: 0})).status()).toBe(302);
        await source.goto('/users/profile/migrate/request?locale=en');
        await waitForFrontendHydration(source);
        const token = (await source.locator('main h3').textContent())!.trim();
        expect(token).not.toBe('');
        return token;
    } finally { await sourceContext.close(); }
}

/** Reach the private preview through its generated read operation and real controls. */
async function previewOnPage(page: Page, token: string): Promise<void> {
    await page.goto('/users/profile/migrate/show?locale=en');
    await waitForFrontendHydration(page);
    await page.locator('#token').fill(token);
    const [preview] = await Promise.all([
        page.waitForResponse(response => response.request().method() === 'POST'
            && new URL(response.url()).pathname === '/api/v1/profiles/migration/preview'),
        page.getByRole('button', {name: 'Show migration profile', exact: true}).click(),
    ]);
    expect(preview.status()).toBe(200);
    const execute = page.getByRole('button', {name: 'Permanently migrate profile', exact: true});
    await expect(execute).toBeVisible();
    await expect(execute).toBeEnabled();
    await expect(page).toHaveURL(/#migration-preview$/u);
}

/**
 * Preview without moving ownership, explicitly transfer, then compare rejected/accepted deactivation and saved
 * selection.
 */
test('transfers only after preview, then deactivates through JSON while retaining the same document', async function transferThroughBuiltPage({page, browser, baseURL}) {
    await withProfileWorkflowFixtureForE2E(async function exerciseTransfer(fixture) {
        const token = await migrationTokenForWorkflow(browser, baseURL, fixture.guest.loginPath);
        await loginForE2E(page.request, fixture.account);
        await previewOnPage(page, token);
        await expect(page.locator('main')).toContainText(fixture.guest.username);
        expect(new URL(page.url()).searchParams.has('token')).toBe(false);

        // Preview leaves the original owner/token intact. The explicit generated
        // execute command is the only action allowed to change these real rows.
        const preview = await readProfileWorkflowFixtureForE2E(fixture);
        expect(preview.profiles.find(profile => profile.id === fixture.guest.profileId))
            .toMatchObject({guestId: fixture.guest.id, userId: null, hasMigrationToken: true});
        const originalDocument = await page.evaluate(() => performance.timeOrigin);
        const documentNavigations = observeDocumentNavigations(page);
        const response = page.waitForResponse(result => result.request().method() === 'POST'
            && new URL(result.url()).pathname === '/api/v1/profiles/migration/execute');
        await page.getByRole('button', {name: 'Permanently migrate profile', exact: true}).click();
        expect((await response).status()).toBe(200);
        await expect(page).toHaveURL(/\/users\/profile\/manage(?:\?[^#]*)?$/u);
        expect(await page.evaluate(() => performance.timeOrigin)).toBe(originalDocument);
        await expectWorkflowCompletion(page, 'Migration successful. Previous guest account permanently deleted!',
            'Profil erfolgreich übertragen. Das vorherige Gastkonto wurde dauerhaft gelöscht!', '/api/v1/profiles/migration/execute', true);
        const saved = await readProfileWorkflowFixtureForE2E(fixture);
        expect(saved.guestCount).toBe(0);
        expect(saved.profiles.find(profile => profile.id === fixture.guest.profileId))
            .toMatchObject({guestId: null, userId: fixture.account.id, hasMigrationToken: false});
        const session = await (await page.request.get('/api/v1/session')).json();
        expect(session.activeProfile.id).toBe(fixture.account.profileId);

        // The transferred profile supplies the real remaining selection. Exercise
        // deactivation through the shell and form without creating unowned rows.
        await page.getByRole('button', {name: session.activeProfile.name, exact: true}).click();
        await page.getByRole('link', {name: 'Profile settings', exact: true}).click();
        await page.getByRole('link', {name: 'Deactivate Profile', exact: true}).click();

        // Both the previous editor and this confirmation use #name. Lazy SPA
        // delivery can retain the old editor, so its visible input cannot prove
        // that the destructive destination owns the field we are about to fill.
        await expect(page).toHaveURL(/\/users\/profile\/delete(?:\?[^#]*)?$/u);
        await expect(page.getByRole('heading', {name: 'Deactivate your profile?', exact: true})).toBeVisible();
        await expect(page.locator('#name')).toBeVisible();
        await page.locator('#name').fill('Incorrect confirmation');
        const rejected = page.waitForResponse(isDeactivationReview);
        await page.getByRole('button', {name: 'Review access changes', exact: true}).click();
        expect((await rejected).status()).toBe(400);
        await expect(page.locator('#name')).toHaveValue('Incorrect confirmation');
        expect((await readProfileWorkflowFixtureForE2E(fixture)).profiles.find(profile => profile.id === fixture.account.profileId))
            .toMatchObject({userId: fixture.account.id});

        await page.locator('#name').fill(session.activeProfile.name);
        const reviewed = page.waitForResponse(isDeactivationReview);
        await page.getByRole('button', {name: 'Review access changes', exact: true}).click();
        expect((await reviewed).status()).toBe(200);
        await expect(page.locator('[data-permission-consequence-review]')).toBeVisible();
        const deactivated = page.waitForResponse(result => result.request().method() === 'POST'
            && new URL(result.url()).pathname === '/api/v1/profiles/current/deactivate');
        await page.getByRole('button', {name: 'Permanently deactivate profile', exact: true}).click();
        expect((await deactivated).status()).toBe(200);
        await expect(page).toHaveURL(/\/users\/profile\/manage(?:\?[^#]*)?$/u);
        await expectWorkflowCompletion(page, 'Profile successfully deactivated.', 'Profil erfolgreich deaktiviert.',
            '/api/v1/profiles/current/deactivate');
        const after = await readProfileWorkflowFixtureForE2E(fixture);
        expect(after.accountCount).toBe(1);
        expect(after.profiles.find(profile => profile.id === fixture.account.profileId)).toMatchObject({userId: null});
        expect((await (await page.request.get('/api/v1/session')).json()).activeProfile.id).toBe(fixture.guest.profileId);
        expect(await page.evaluate(() => performance.timeOrigin)).toBe(originalDocument);
        expect(documentNavigations).toEqual([]);

        /** Match the real review response so rendering is checked after the completed request. */
        function isDeactivationReview(response: Response): boolean {
            return response.request().method() === 'POST'
                && new URL(response.url()).pathname === '/api/v1/profiles/current/deactivation-review';
        }
    });
});

/**
 * Retain private preview/token state across mounted Back/Forward while reload clears it and no history step
 * replays POST.
 */
test('returns from preview with retained entry state without automatically repeating its POST', async function restoresEntryOnBack({page, browser, baseURL}) {
    await withProfileWorkflowFixtureForE2E(async function exerciseBack(fixture) {
        const token = await migrationTokenForWorkflow(browser, baseURL, fixture.guest.loginPath);
        await loginForE2E(page.request, fixture.account);
        const submitted: string[] = [];
        page.on('request', function observeSubmission(request) {
            if (request.method() === 'POST') submitted.push(new URL(request.url()).pathname);
        });
        await previewOnPage(page, token);
        expect(submitted).toEqual(['/api/v1/profiles/migration/preview']);
        await page.goBack();
        await waitForFrontendHydration(page);

        // The marker changes this mounted visit only. Back and Forward must
        // retain its entered token and result without another preview request
        // or execution. A later reload cannot reconstruct that private local result.
        await expect(page.locator('#token')).toHaveValue(token);
        await expect(page.getByRole('button', {name: 'Show migration profile', exact: true})).toBeEnabled();
        expect(submitted).toEqual(['/api/v1/profiles/migration/preview']);
        await page.goForward();
        await expect(page.getByRole('button', {name: 'Permanently migrate profile', exact: true})).toBeVisible();
        expect(submitted).toEqual(['/api/v1/profiles/migration/preview']);
        await page.goBack();
        await expect(page.locator('#token')).toHaveValue(token);
        await page.locator('#token').fill(token);
        await page.getByRole('button', {name: 'Show migration profile', exact: true}).click();
        await expect(page.getByRole('button', {name: 'Permanently migrate profile', exact: true})).toBeVisible();
        expect(submitted).toEqual(['/api/v1/profiles/migration/preview', '/api/v1/profiles/migration/preview']);
        await page.reload();
        await waitForFrontendHydration(page);
        await expect(page.locator('#token')).toHaveValue('');
        await expect(page.getByRole('button', {name: 'Permanently migrate profile', exact: true})).toHaveCount(0);
        expect(submitted).toEqual(['/api/v1/profiles/migration/preview', '/api/v1/profiles/migration/preview']);
        const saved = await readProfileWorkflowFixtureForE2E(fixture);
        expect(saved.profiles.find(profile => profile.id === fixture.guest.profileId))
            .toMatchObject({guestId: fixture.guest.id, hasMigrationToken: true});
    });
});

for (const kind of ['account', 'guest'] as const) {

    /**
     * Keep a wrong confirmation unchanged before the explicit account/guest deletion and resulting anonymous
     * Session.
     */
    test(`retains wrong ${kind} deletion input and completes its same-document JSON confirmation`, async function deleteThroughBuiltPage({page}) {
        await withProfileWorkflowFixtureForE2E(async function exerciseDeletion(fixture) {
            if (kind === 'account') await loginForE2E(page.request, fixture.account);
            else expect((await page.request.get(fixture.guest.loginPath, {maxRedirects: 0})).status()).toBe(302);
            await page.goto('/users/account/delete?locale=en');
            await waitForFrontendHydration(page);
            await expect(page.locator('#username')).toHaveValue('');
            await page.locator('#username').fill('Incorrect confirmation');
            const originalDocument = await page.evaluate(() => performance.timeOrigin);
            const documentNavigations = observeDocumentNavigations(page);
            /** Observe the exact review request before each deliberate submission. */
            function waitForAccountDeletionReview() {
                return page.waitForResponse(response => response.request().method() === 'POST'
                    && new URL(response.url()).pathname === '/api/v1/account/deletion-review');
            }

            const rejected = waitForAccountDeletionReview();
            await page.getByRole('button', {name: 'Review access changes', exact: true}).click();
            expect((await rejected).status()).toBe(400);
            expect(await page.evaluate(() => performance.timeOrigin)).toBe(originalDocument);
            expect(documentNavigations).toEqual([]);
            await waitForFrontendHydration(page);
            await expect(page.locator('#username')).toHaveValue('Incorrect confirmation');
            const unchanged = await readProfileWorkflowFixtureForE2E(fixture);
            expect(kind === 'account' ? unchanged.accountCount : unchanged.guestCount).toBe(1);

            // The existing empty/absent-contact branch reaches ordinary logout
            // without SMTP. This does not claim provider or delivery finality.
            await page.locator('#username').fill(kind === 'account' ? fixture.account.username : fixture.guest.username);
            const reviewed = waitForAccountDeletionReview();
            await page.getByRole('button', {name: 'Review access changes', exact: true}).click();
            expect((await reviewed).status()).toBe(200);
            await expect(page.locator('[data-permission-consequence-review]')).toBeVisible();
            const completed = page.waitForResponse(response => response.request().method() === 'DELETE'
                && new URL(response.url()).pathname === '/api/v1/account');
            await page.getByRole('button', {name: 'Permanently delete account', exact: true}).click();
            expect((await completed).status()).toBe(200);
            await expect(page).toHaveURL(/\/(?:\?[^#]*)?$/u);
            await expectWorkflowCompletion(page, 'Account successfully deleted', 'Konto erfolgreich gelöscht', '/api/v1/account');
            expect(await page.evaluate(() => performance.timeOrigin)).toBe(originalDocument);
            expect(documentNavigations).toEqual([]);
            const session = await (await page.request.get('/api/v1/session')).json();
            expect(session.kind).toBe('anonymous');
            const saved = await readProfileWorkflowFixtureForE2E(fixture);
            expect(kind === 'account' ? saved.accountCount : saved.guestCount).toBe(0);
        }, kind === 'account' ? 'absent' : 'ordinary');
    });
}

/** Enter from the live router, issue one token and keep destructive entry/history distinct from another command. */
test('enters profile workflows through Router and issues a token once without history replay', async function usesWarmWorkflowCommands({page}) {
    await withProfileWorkflowFixtureForE2E(async function exerciseWarmToken(fixture) {
        await loginForE2E(page.request, fixture.account);
        await page.goto('/users/profile?locale=en');
        await waitForFrontendHydration(page);
        const originalDocument = await page.evaluate(() => performance.timeOrigin);
        const documentNavigations = observeDocumentNavigations(page);
        const issued: string[] = [];
        page.on('request', function observeIssuance(request) {
            if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/profiles/migration/token') issued.push(request.url());
        });

        // The existing Show action carries public intent, never its bearer. Its
        // mounted command is distinct from read admission and browser history.
        await page.getByRole('link', {name: 'Show profile migration token', exact: true}).click();
        await expect(page.locator('main h3')).not.toHaveText('');
        expect(issued).toHaveLength(1);
        expect(await page.evaluate(() => performance.timeOrigin)).toBe(originalDocument);
        expect(documentNavigations).toEqual([]);
        await page.goBack();
        await expect(page.locator('#name')).toBeVisible();
        await page.goForward();
        await expect(page.getByRole('button', {name: 'Show profile migration token', exact: true})).toBeVisible();
        expect(issued).toHaveLength(1);
        expect(await page.evaluate(() => performance.timeOrigin)).toBe(originalDocument);

        // Warm destructive entry must display its admitted form without asking
        // for another document request before the controls can become usable.
        await page.goBack();
        await page.getByRole('link', {name: 'Deactivate Profile', exact: true}).click();
        await expect(page.locator('#name')).toBeVisible();
        await expect(page.getByRole('button', {name: 'Review access changes', exact: true})).toBeEnabled();
        expect(await page.evaluate(() => performance.timeOrigin)).toBe(originalDocument);
        expect(documentNavigations).toEqual([]);
    }, 'absent');
});

const presentations = [
    {name: 'token', path: '/users/profile/migrate/request'},
    {name: 'entry', path: '/users/profile/migrate/show'},
    {name: 'preview', path: '/users/profile/migrate/show'},
    {name: 'deactivate', path: '/users/profile/delete'},
    {name: 'delete-account', path: '/users/account/delete'},
] as const;

for (const presentation of presentations) {

    /**
     * Inspect the selected admitted workflow's actual controls/paint at two widths and verify Refresh performs
     * reads only.
     */
    test(`${presentation.name} document retains fields, warnings and controls across widths`, async function inspectPresentation({page, browser, baseURL}, testInfo) {
        await withProfileWorkflowFixtureForE2E(async function inspectWorkflow(fixture) {
            await page.setViewportSize({width: 390, height: 844});
            const browserErrors: string[] = [];
            page.on('pageerror', error => browserErrors.push(error.message));
            await loginForE2E(page.request, fixture.account);
            const session = await (await page.request.get('/api/v1/session')).json();
            const token = presentation.name === 'preview'
                ? await migrationTokenForWorkflow(browser, baseURL, fixture.guest.loginPath) : undefined;
            if (token) await previewOnPage(page, token);
            else {
                await page.goto(presentation.path + '?locale=en');
                await waitForFrontendHydration(page);
            }
            for (const viewport of [{width: 1280, height: 900}, {width: 390, height: 844}]) {
                await page.setViewportSize(viewport);
                await page.evaluate(waitForWorkflowFonts);
                await page.mouse.move(0, 0);
                if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
                    await page.screenshot({path: testInfo.outputPath(`workflow-${viewport.width}.png`), fullPage: true, animations: 'disabled'});
                }
                const geometry = await page.evaluate(workflowPresentation);
                const card = await readVisiblePresentation(page.locator('main > .card'),
                    ['h1', 'h2', 'h3', 'h4', 'p', 'label', 'input', 'button', 'a', 'hr'], presentation.name === 'token');
                const headingPaint = await readWorkflowHeadingPaint(page);
                const footer = await readVisiblePresentation(page.locator('footer'), ['a']);
                const translator = createTranslator('en');
                const heading = presentation.name === 'token' ? 'profile.tokenHeading'
                    : presentation.name === 'deactivate' ? 'profile.deactivateHeading'
                        : presentation.name === 'delete-account' ? 'profile.deleteAccountHeading' : 'profile.transferHeading';
                await expect(page.locator('main h1')).toHaveText(translator.t(heading));
                expect(headingPaint.headerBackground).not.toBe('rgba(0, 0, 0, 0)');
                expect(headingPaint.ownBackground).toBe('rgba(0, 0, 0, 0)');
                await expectEmbeddedFrontendRefresh(page.locator('main > .card > .card-header'));

                // Pin every deliberate workflow's actual content and field contract;
                // immutable native screenshots remain the historical visual reference.
                if (presentation.name === 'token') {
                    await expect(page.locator('main')).toContainText(translator.t('profile.tokenOwnerWarning'));
                    await expect(page.locator('main')).toContainText(translator.t('profile.tokenPrivacyWarning'));
                    await expect(page.locator('main h3')).not.toHaveText('');
                    await expect(page.locator('main input')).toHaveCount(0);
                } else if (presentation.name === 'preview') {
                    await expect(page.locator('main')).toContainText(translator.t('profile.previewOwnerWarning'));
                    await expect(page.locator('main')).toContainText(fixture.guest.username);
                    await expect(page.locator('main')).toContainText(fixture.guest.profileId);
                    await expect(page.locator('#token')).toHaveValue(token!);
                    await expect(page.locator('#token')).toBeHidden();
                    await expect(page.getByRole('button', {name: translator.t('profile.executeMigration'), exact: true})).toBeEnabled();
                } else {
                    const field = presentation.name === 'entry' ? 'token' : presentation.name === 'deactivate' ? 'name' : 'username';
                    const intro = presentation.name === 'entry' ? 'profile.transferIntro'
                        : presentation.name === 'deactivate' ? 'profile.deactivateIntro' : 'profile.deleteAccountIntro';
                    await expect(page.locator('main > .card p.lead')).toHaveText(translator.t(intro));
                    await expect(page.locator('#' + field)).toBeVisible();
                    await expect(page.locator('#' + field)).toHaveValue('');
                    await expect(page.locator('#' + field)).toHaveAttribute('required', '');
                    await expect(page.locator('main button[type="submit"]')).toBeEnabled();
                }
                expect(await page.locator('footer a').evaluateAll(links => links.map(link => link.getAttribute('href')))).toEqual([
                    'https://github.com/JulianiusM/Surveyor', 'https://www.apache.org/licenses/LICENSE-2.0',
                    session.shell.imprintUrl, session.shell.privacyPolicyUrl,
                ]);
                expect(browserErrors).toEqual([]);
                expect(geometry.scrollWidth).toBeLessThanOrEqual(viewport.width);
                await expect(page.locator('footer')).toBeVisible();
                await expectUsableFrontendLayout(page.locator('main > .card'));
                await expectUsableFrontendLayout(page.locator('footer'));
                for (const control of ['heading', 'field', 'submit', 'token'] as const) {
                    const expected = control === 'heading' || (control === 'token' ? presentation.name === 'token'
                        : control === 'field' ? !['token', 'preview'].includes(presentation.name) : presentation.name !== 'token');
                    expect(!!geometry[control], control).toBe(expected);
                    if (geometry[control]) {
                        expect(geometry[control]!.width, control).toBeGreaterThan(0);
                        expect(geometry[control]!.height, control).toBeGreaterThan(0);
                    }
                }

                // Refresh re-admits current authority through reads. It must not
                // issue another bearer or repeat the private preview operation.
                const originalDocument = await page.evaluate(() => performance.timeOrigin);
                const retainedToken = presentation.name === 'token' ? await page.locator('main h3').innerText() : undefined;
                const writes: string[] = [];
                page.on('request', function observeRefreshWrite(request) {
                    if (request.method() !== 'GET') writes.push(new URL(request.url()).pathname);
                });
                const refreshed = page.waitForResponse(response => response.request().method() === 'GET'
                    && new URL(response.url()).pathname === '/api/v1/profiles/workflow-entry');
                await page.getByRole('button', {name: 'Refresh', exact: true}).click();
                expect((await refreshed).status()).toBe(200);
                if (token) await expect(page.locator('#token')).toHaveValue(token);
                if (retainedToken !== undefined) await expect(page.locator('main h3')).toHaveText(retainedToken);
                expect(await page.evaluate(() => performance.timeOrigin)).toBe(originalDocument);
                expect(writes).toEqual([]);
                const evidence = testInfo.outputPath(`presentation-${viewport.width}.json`);
                await writeFile(evidence, JSON.stringify({
                    scenario: presentation.name, viewport, geometry,
                    card, headingPaint, footer, browserErrors
                }, null, 2));
                await testInfo.attach(`workflow-presentation-${viewport.width}`, {path: evidence, contentType: 'application/json'});
            }
        });
    });
}
