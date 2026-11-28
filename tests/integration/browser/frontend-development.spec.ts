/**
 * Exercises genuine browser hydration and navigation against the source-runtime renderer and integrated backend.
 * Real HTTP resource/identity keywords establish persisted inputs; routing gates delay delivery without substituting
 * server results. Cases observe source assets/style/font/helper confinement, locale/navigation races, focused Overview
 * search and a real Packing command. The configured owner supplies the source server/disposable schema; this file
 * starts or resets neither, and source-runtime evidence remains separate from built-application E2E acceptance.
 */

import type {TestVoidCallback} from '../../../src/types/tests/TestTypes';
import type {FrontendDevelopmentAssetsPathStatus} from '../../../src/types/tests/TestFrontendTypes';
import type {TestSessionView as SessionView} from '../../../src/types/tests/TestIdentityTypes';
import {expect, test, type Page, type Route} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {createE2EEvent, createE2ELogin, createE2EPackingList} from '../../factories/e2eCoreFactory';
import {createProfileForE2E, loginForE2E, selectProfileForE2E} from '../../keywords/identity/commands';
import {createResourceViaForm} from '../../keywords/resources/creation';
import {createBrowserReadGate, waitForFrontendHydration} from '../../keywords/frontendDynamicKeywords';

// Development has a different module loader and HTML transform from installed builds.
// The caller must provide an owned source server and its dedicated disposable schema;
// this suite neither starts a process nor initializes or resets a database.

/** Register source-browser journeys on the selected real server, preserving public module delivery and actual saved commands. */
test.describe('actual frontend development runtime', () => {

    /** Observe actual module/style delivery and hydration before native-document markers protect Router navigation.
     * Delay real Help/identity-module requests to test locale/navigation ordering, then inspect cold source/private-file boundaries. */
    test('loads executable source assets and preserves navigation during a locale refresh', async ({page}) => {
        const errors: string[] = [];
        const assets: Array<FrontendDevelopmentAssetsPathStatus> = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('response', response => {
            const pathname = new URL(response.url()).pathname;
            if (pathname.startsWith('/app/')) assets.push({path: pathname, status: response.status(),
                contentType: response.headers()['content-type'] ?? ''});
        });

        await page.goto('/help?locale=en');
        const scripts = await page.locator('script[type="module"][src]').evaluateAll(nodes => nodes.map(node => node.getAttribute('src')!));
        expect(scripts.map(url => new URL(url, page.url()).pathname)).toContain('/app/src/frontend/app/entry-client.ts');
        expect(scripts.some(url => url.includes('/app/app/'))).toBe(false);
        await expect(page.locator('header .navbar-brand img')).toHaveAttribute('src', '/img/logo.png');

        // Native isolation gives this frontend one owned cascade. Its actual
        // source composition must style SSR before hydration and remain the
        // same composition loaded by the client, without native stylesheets.
        await expect(page.locator('head link[href^="/app/src/frontend/styles/application.sass"]')).toHaveCount(1);
        await expect(page.locator('head link[href^="/style/"]')).toHaveCount(0);
        await expect(page.locator('.frontend-app')).toHaveCSS('background-color', 'rgb(108, 117, 125)');
        await expect(page.locator('.help-content')).toHaveCSS('color', 'rgb(233, 236, 239)');
        const helpPictures = await page.locator('.help-content img').evaluateAll(nodes => nodes.map(node => node.getAttribute('src')!));
        expect(helpPictures.length).toBeGreaterThan(0);
        expect(helpPictures.every(url => url.startsWith('/help/assets/'))).toBe(true);
        expect(await page.locator('[src],[href]').evaluateAll(nodes => nodes.some(node =>
            ['src', 'href'].some(attribute => /^file:/i.test(node.getAttribute(attribute) ?? ''))))).toBe(false);

        // A successful SSR response alone does not prove client boot. The real form
        // must refresh its results through the router and retain this document marker.
        // Help's SSR form intentionally supports native GET before hydration;
        // wait for client ownership before asserting Router-only navigation.
        await waitForFrontendHydration(page);
        await page.evaluate(() => { document.documentElement.dataset.developmentDocument = 'original'; });
        await page.getByRole('searchbox').fill('packing');
        await page.getByRole('button', {name: 'Search help', exact: true}).click();
        await expect(page).toHaveURL(/q=packing/);
        await expect(page.locator('.help-search-results')).toBeVisible();
        expect(await documentMarker(page)).toBe('original');

        await page.getByRole('link', {name: 'Help home', exact: true}).click();
        const englishBody = await page.locator('.help-content').innerText();
        await page.locator('#frontend-locale').selectOption('de');
        await expect(page.locator('html')).toHaveAttribute('lang', 'de');
        await expect(page.locator('.help-content')).not.toHaveText(englishBody);
        await expect(page.locator('#frontend-locale')).toBeEnabled();

        // Hold genuine HTTP responses rather than replace data/components. A slow help
        // refresh and a cold lazy page make the navigation/locale race deterministic.
        let releaseHelp!: TestVoidCallback;
        let releaseIdentity!: TestVoidCallback;
        let identityStarted!: TestVoidCallback;
        const helpGate = new Promise<void>(resolve => { releaseHelp = resolve; });
        const identityGate = new Promise<void>(resolve => { releaseIdentity = resolve; });
        const identityAttempt = new Promise<void>(resolve => { identityStarted = resolve; });
        await page.route('**/api/v1/help*', async route => { await helpGate; await route.continue(); });
        await page.route('**/app/src/frontend/features/identity/IdentityPage.vue*', async route => {
            identityStarted(); await identityGate; await route.continue();
        });
        try {
            await page.locator('#frontend-locale').selectOption('en');
            await expect(page.locator('html')).toHaveAttribute('lang', 'en');
            await page.locator('header').getByRole('link', {name: 'Login', exact: true}).click();
            await identityAttempt;
            releaseHelp();
            await expect(page.locator('#frontend-locale')).toBeEnabled();
            releaseIdentity();
            await expect(page).toHaveURL(/\/users\/login/);
            await expect(page.getByRole('button', {name: 'Login', exact: true})).toBeVisible();
            expect(await documentMarker(page)).toBe('original');
            await page.locator('header').getByRole('link', {name: 'Register', exact: true}).click();
            await expect(page).toHaveURL(/\/users\/register/);
            await expect(page.getByRole('button', {name: 'Register', exact: true})).toBeVisible();
            expect(await documentMarker(page)).toBe('original');
        } finally {
            releaseHelp(); releaseIdentity();
            await page.unroute('**/api/v1/help*');
            await page.unroute('**/app/src/frontend/features/identity/IdentityPage.vue*');
        }

        expect(assets.some(asset => asset.path.endsWith('/entry-client.ts') && /javascript/i.test(asset.contentType))).toBe(true);
        expect(assets.filter(asset => asset.status >= 400 || asset.path.includes('/app/app/'))).toEqual([]);
        expect(errors).toEqual([]);
        await verifySourceTransport(page);
    });

    /** Create actual selected-Profile resources, hold client initialization and require only the admitted initial skeleton.
     * Delay one completed owner search read and require unchanged focused input identity/selection plus the current source document. */
    test('withholds source Overview controls until initialization and retains its focused search through a real read', async ({page}) => {
        await loginForE2E(page.request, createE2ELogin());
        const marker = `Source search ${randomUUID().slice(0, 8)}`;
        await createProfileForE2E(page.request, marker);
        const session = await (await page.request.get('/api/v1/session')).json() as SessionView;
        const profile = session.profiles.find(item => item.name === marker);
        expect(profile).toBeDefined();
        await selectProfileForE2E(page.request, profile!.id);
        const eventInput = createE2EEvent();
        eventInput.title = eventInput.form.title = `${marker} event`;
        const event = await createResourceViaForm(page.request, eventInput);
        const packingInput = createE2EPackingList();
        packingInput.title = packingInput.form.title = `${marker} standalone`;
        const packing = await createResourceViaForm(page.request, packingInput);

        const entryGate = createBrowserReadGate();
        const entryStarted = createBrowserReadGate();
        const readGate = createBrowserReadGate();
        const readStarted = createBrowserReadGate();
        await page.route('**/app/src/frontend/app/entry-client.ts*', holdSourceEntry);


        /** Signal the actual entry-module request and hold delivery until the case releases browser initialization. */
        async function holdSourceEntry(route: Route): Promise<void> {
            entryStarted.release();
            await entryGate.promise;
            await route.continue();
        }

        /** Delay delivery only after the real server has answered the initialized
         * search. Admission, generated projection and database reads stay intact. */
        async function holdOwnerRead(route: Route): Promise<void> {
            const parameters = new URL(route.request().url()).searchParams;
            if (parameters.get('collection') !== 'owner' || parameters.get('region') !== 'main') {
                await route.continue();
                return;
            }
            const response = await route.fetch();
            expect(response.status()).toBe(200);
            readStarted.release();
            await readGate.promise;
            await route.fulfill({response});
        }

        try {

            // The source renderer uses the approved initial skeleton, just like an
            // installed build. Holding its entry must expose no inactive editors.
            await page.goto(`/users/dashboard?owner_main_q=${encodeURIComponent(marker)}`, {waitUntil: 'commit'});
            await entryStarted.promise;
            await expect(page.locator('[data-frontend-initial-loading]')).toBeVisible();
            await expect(page.locator('main input, main form, [data-collection]')).toHaveCount(0);
            await page.evaluate(() => { document.documentElement.dataset.developmentDocument = 'overview-original'; });
            entryGate.release();
            await waitForFrontendHydration(page);

            const owner = page.locator('[data-collection="owner"][data-region="main"]');
            await expect(owner.locator(`[data-id="${event.id}"]`)).toBeVisible();
            await expect(owner.locator(`[data-id="${packing.id}"]`)).toBeVisible();
            await page.route('**/api/v1/overview?*', holdOwnerRead);
            const input = owner.getByRole('searchbox');
            const originalInput = await input.elementHandle();
            try {

                // This newly submitted initialized draft starts its own read. The
                // successful projection must keep its original focused control,
                // selection and source document rather than recreate the editor.
                await input.fill(`${marker} standalone`);
                await owner.getByRole('button', {name: 'Search', exact: true}).click();
                await readStarted.promise;
                await input.focus();
                await input.evaluate(function selectSearchDraft(element): void {
                    (element as HTMLInputElement).setSelectionRange(2, 9);
                });
                await expect(input).toHaveValue(`${marker} standalone`);
                readGate.release();

                await expect(owner.locator(`[data-id="${event.id}"]`)).toHaveCount(0);
                await expect(owner.locator(`[data-id="${packing.id}"]`)).toBeVisible();
                await expect(owner.locator('[data-overview-matches]')).toHaveText('1 matching entity');
                await expect(input).toBeFocused();
                expect(await originalInput!.evaluate(element =>
                    element === document.querySelector('input[name="owner_main_q"]'))).toBe(true);
                expect(await input.evaluate(function readSearchSelection(element) {
                    const field = element as HTMLInputElement;
                    return [field.selectionStart, field.selectionEnd];
                })).toEqual([2, 9]);
                expect(await documentMarker(page)).toBe('overview-original');
            } finally {
                await originalInput?.dispose();
            }
        } finally {
            entryGate.release();
            readGate.release();
            await page.unroute('**/app/src/frontend/app/entry-client.ts*');
            await page.unroute('**/api/v1/overview?*');
        }
    });

    /** Login and create real Packing state through HTTP keywords, then submit one hydrated item command in the browser.
     * Require201, refreshed saved-row presentation, released draft and unchanged document identity with no page execution error. */
    test('hydrates source packing controls and confirms a real item command without replacing the document', async ({page}) => {
        await loginForE2E(page.request, createE2ELogin());
        const packing = await createResourceViaForm(page.request, createE2EPackingList());
        const title = `Source packing item ${randomUUID().slice(0, 8)}`;
        const errors: string[] = [];
        page.on('pageerror', error => errors.push(error.message));

        await page.goto(`/packing/${packing.id}?locale=en`);
        await expect(page.locator('tr[data-item-id]').first()).toBeVisible();
        await page.evaluate(() => { document.documentElement.dataset.developmentDocument = 'packing-original'; });

        // Only the HTTP boundary observes this command. Creation, generated validation,
        // admission, persistence and the follow-up projection all use the real source app.
        await page.locator('#quick-title').fill(title);
        await page.locator('#quick-description').fill('Source runtime confirmation');
        await page.locator('#quick-max').fill('2');
        const confirmation = page.waitForResponse(response => response.request().method() === 'POST'
            && new URL(response.url()).pathname === `/api/v1/packing-lists/${packing.id}/items`);
        await page.getByRole('button', {name: 'Add', exact: true}).click();
        expect((await confirmation).status()).toBe(201);
        await expect(page.locator('tr[data-item-id]').filter({hasText: title})).toBeVisible();
        await expect(page.locator('#quick-title')).toHaveValue('');
        expect(await documentMarker(page)).toBe('packing-original');
        expect(errors).toEqual([]);
    });
});

/** Read this case's browser-authored document marker so navigation assertions detect full-document replacement. */
async function documentMarker(page: Page): Promise<string | undefined> {
    return page.evaluate(() => document.documentElement.dataset.developmentDocument);
}

/** Exercise source-only HTTP boundaries on the already owned browser server.
 * Reuse its real cold compiler, SSR and middleware lifetime instead of starting
 * a second Vite graph merely to fetch the same modules and source stylesheet. */
async function verifySourceTransport(page: Page): Promise<void> {
    const origin = new URL(page.url()).origin;
    const scripts = await page.locator('script[type="module"][src]').evaluateAll(nodes => nodes.map(node => node.getAttribute('src')!));
    expect(scripts.map(source => new URL(source, origin).pathname)).toContain('/app/@vite/client');
    for (const source of scripts) expect(new URL(source, origin).origin).toBe(origin);

    // Follow the actual document's direct Sass URL, then the CSS-authored font
    // reference. A hardcoded package URL would miss broken source URL bases.
    const stylePath = await page.locator('head link[href^="/app/src/frontend/styles/application.sass"]').getAttribute('href');
    expect(stylePath).toBeTruthy();
    const stylesheet = await page.request.get(new URL(stylePath!, origin).href, {headers: {Accept: 'text/css'}});
    expect(stylesheet.status()).toBe(200);
    expect(stylesheet.headers()['content-type']).toContain('css');
    const compiledStyle = await stylesheet.text();
    for (const selector of ['.accordion-dark', '.tz-picker', '.help-content', '.help-toc', '.frontend-app']) {
        expect(compiledStyle).toContain(selector);
    }
    const fontReferences = [...compiledStyle.matchAll(/url\(["']?([^\s)"']+\.woff2(?:\?[^\s)"']*)?)["']?\)/gu)]
        .map(match => new URL(match[1]!, stylesheet.url()));
    expect(fontReferences).toHaveLength(1);
    const iconUrl = fontReferences[0]!;
    expect(iconUrl.origin).toBe(origin);
    expect(iconUrl.pathname.startsWith('/app/')).toBe(true);
    const iconFont = await page.request.get(iconUrl.href);
    expect(iconFont.status()).toBe(200);
    expect(iconFont.headers()['content-type']).toContain('font/woff2');
    expect(await iconFont.body()).toEqual(await readFile('node_modules/bootstrap-icons/font/fonts/bootstrap-icons.woff2'));

    // Read the helper URL emitted by the actual SFC transform and admit exactly
    // that virtual module. Nearby aliases remain part of the refusal basis.
    const component = await page.request.get(origin + '/app/src/frontend/features/help/HelpPage.vue');
    expect(component.status()).toBe(200);
    expect(component.headers()['content-type']).toContain('javascript');
    const componentSource = await component.text();
    expect(componentSource).toContain('__VUE_HMR_RUNTIME__');
    const helperImport = componentSource.match(/from\s+["']([^"']*plugin-vue:export-helper)["']/u)?.[1];
    expect(helperImport).toBeDefined();
    const helperUrl = new URL(helperImport!, component.url());
    expect(helperUrl.origin).toBe(origin);
    expect(helperUrl.pathname).toBe('/app/@id/__x00__plugin-vue:export-helper');
    const helper = await page.request.get(helperUrl.href);
    expect(helper.status()).toBe(200);
    expect(helper.headers()['content-type']).toContain('javascript');
    expect(await helper.text()).toContain('export default');

    // This nonexistent extensionless path falls through Vite. Only a restored
    // /app prefix reaches the production asset404 before session/document routing.
    const fallback = await page.request.get(origin + '/app/fallthrough-fixture?locale=en');
    expect(fallback.status()).toBe(404);
    expect(fallback.headers()['content-type']).toContain('text/plain');
    expect(fallback.headers()['cache-control']).toBe('no-store');
    expect(fallback.headers()['set-cookie']).toBeUndefined();
    expect(await fallback.text()).toBe('Not found');
    const unprefixedEntry = await page.request.get(origin + '/src/frontend/app/entry-client.ts');
    expect(unprefixedEntry.status()).toBe(404);

    // The live compiler boundary must reject private/raw/generated sources and
    // neighboring helper aliases, independently of successful browser hydration.
    const privateFile = path.join(process.cwd(), 'src/backend/modules/settings.ts').split(path.sep).join('/');
    for (const target of ['/app/src/backend/modules/settings.ts', '/app/src/backend/modules/settings.ts?raw',
        '/app/src/backend/modules/settings.ts?url', '/app/src/backend/modules/settings.ts.map',
        '/app/src/frontend/app/entry-server.ts', '/app/src/types/shared/FrontendTypes.d.ts?raw',
        '/app/package.json', '/app/.generated/api/v1/server.cjs?raw',
        '/app/node_modules/express/package.json', '/app/node_modules/vite/package.json',
        `/app/@fs/${privateFile}?raw`, '/app/@id/express', '/app/@id/__x00__src/backend/modules/settings.ts',
        '/app/@id/__x00__plugin-vue:export-helper-private', '/app/@id/__x00__plugin-vue:export-helper/secret',
        '/app/src%2fbackend%2fmodules%2fsettings.ts?raw', '/app/src%5cbackend%5cmodules%5csettings.ts?raw',
        '/app/src%252fbackend%252fmodules%252fsettings.ts?raw', '/app/src/frontend/%2e%2e/backend/modules/settings.ts?raw']) {
        const denied = await page.request.get(origin + target);
        expect(denied.status(), target).toBe(404);
        expect(await denied.text(), target).not.toContain('sessionSecret');
    }
}
