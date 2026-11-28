/** Exercise built SSR, fingerprinted assets and actual browser startup/navigation with intercepted delivery.
 * Geometry, native focus, unavailable JavaScript and guarded recovery stay browser-owned; synthetic public
 * projections and selected HTTP handlers establish no controller admission, persistence or full-server timing. */

import type {
    NormalizedPermissionAccessEditorContract,
    NormalizedPermissionChangeReviewContract,
    NormalizedPermissionCreationContextContract,
    NormalizedPermissionGroupEditorContract,
    NormalizedPermissionLinkClaimPreviewContract,
    NormalizedPermissionLinkClaimResultContract,
    NormalizedPermissionLinkViewContract,
    NormalizedPermissionOwnContributionPageContract,
    EventPickerOptionContract,
    EventResourceEntryContract,
    FinanceBreakdownContract,
    FinanceCalculationContract,
    FinancePoolContract,
    FinancePreviewContract,
    FinanceShareContract,
    FinanceViewContract,
    HelpPageDataContract,
    OverviewRegionContract,
    PackingListViewContract,
    ProfileManagementContract,
} from '../../../src/types/shared/ApiSchemas';
import type {OverviewCollection, OverviewRegion} from '../../../src/types/server/OverviewTypes';
import type {FrontendStartupDeliveriesDocumentsCommands, FrontendStartupManifestFileName, StartupDocumentRenderer, TestFrontendElementHandle} from '../../../src/types/tests/TestFrontendTypes';
import type {TestSessionView as Session} from '../../../src/types/tests/TestIdentityTypes';
import type {Response} from 'express';

import type {FrontendBootstrap} from '../../../src/types/shared/FrontendTypes';
import type {Locale} from '../../../src/types/shared/LocalizationTypes';
import {apiCompatibility} from '../../../.generated/api/v1/policy.mjs';
import {permissionLinkClaimPath} from '../../../src/common/lib/permissionIdentifiers';
import {validatePackingListView} from '../../../.generated/api/v1/browser/validatePackingListView.mjs';
import {expect, test, type Dialog, type Locator, type Page, type Route} from '@playwright/test';
import fs, {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createBrowserReadGate as readGate, waitForFrontendHydration} from '../../keywords/frontendDynamicKeywords';
import {createFrontendEventView} from '../../factories/frontendEventFactory';

const deliveries = new WeakMap<Page, FrontendStartupDeliveriesDocumentsCommands>();
const captureStateScreenshots = process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true';

test('preloads only unambiguous route assets and hydrates the actual login once', async ({page}, testInfo) => {
    const manifestPath = resolve('dist/public/app/.vite/manifest.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, FrontendStartupManifestFileName>;
    const identity = manifest['src/frontend/features/identity/IdentityPage.vue']!;
    const bootstrap = {session: startupSession()};
    const delivery = await startupDocument(page, '/users/login', bootstrap);
    for (const ambiguous of [false, true]) {
        const originalRead = fs.readFileSync;
        let intercepted = 0;
        let html = delivery.html;
        try {
            if (ambiguous) {

                // Only the build-manifest boundary is substituted. Rendering still
                // resolves the real route; an ambiguous hint must load neither candidate.
                const conflicting = {...manifest, syntheticDuplicate: {...identity, file: 'assets/ambiguous-view.js'}};
                Object.defineProperty(fs, 'readFileSync', {configurable: true, writable: true,
                    value: function readAmbiguousManifest(...arguments_: unknown[]) {
                        if (String(arguments_[0]).replaceAll('\\', '/').endsWith('/public/app/.vite/manifest.json')) {
                            intercepted++;
                            return JSON.stringify(conflicting);
                        }
                        return Reflect.apply(originalRead, fs, arguments_);
                    }});
            }
            if (ambiguous) html = await prepareStartupHtml('/users/login', structuredClone(bootstrap));
        } finally { fs.readFileSync = originalRead; }
        if (ambiguous) expect(intercepted).toBeGreaterThan(0);

        // Inspect the actual delivered head before Vite's ordinary lazy-import
        // helper can add runtime links for an intentionally skipped route hint.
        const preloads = [...html.matchAll(/<link\b[^>]*rel="modulepreload"[^>]*href="([^"]+)"/gu)]
            .map(match => new URL(match[1]!, delivery.url).pathname);
        expect(preloads).toContain('/app/' + manifest['src/frontend/app/entry-client.ts']!.file);
        expect(preloads.includes('/app/' + identity.file)).toBe(!ambiguous);
        expect(new Set(preloads).size).toBe(preloads.length);
        expect(preloads).not.toContain('/app/assets/ambiguous-view.js');
        for (const [source, chunk] of Object.entries(manifest)) {

            // Other lazy pages retain ordinary navigation ownership. Shared runtime
            // chunks may be hinted, while unrelated complete views stay deferred.
            if (chunk.isDynamicEntry && source !== 'src/frontend/features/identity/IdentityPage.vue') {
                expect(preloads).not.toContain('/app/' + chunk.file);
            }
        }

        // Keep a deterministic transfer budget beside measured browser timing.
        // Wall-clock acceptance belongs to a controlled CPU/network run, since CI
        // scheduling and intercepted responses cannot certify a one-second load.
        const compressedBytes = preloads.reduce((total, url) => total
            + readFileSync(resolve('dist/public', url.slice(1)) + '.br').length, 0);
        expect(compressedBytes).toBeLessThan(270_000);
        await testInfo.attach(`${ambiguous ? 'ambiguous' : 'unique'}-initial-module-budget.json`, {contentType: 'application/json',
            body: JSON.stringify({compressedBytes, preloads})});
    }
    await page.goto(delivery.url, {waitUntil: 'domcontentloaded'});
    await waitForFrontendHydration(page);
    await expect(page.locator('#username')).toBeEditable();
    await expect(page.getByRole('button', {name: 'Login', exact: true})).toBeEnabled();
});

test.afterEach(async ({page}) => {
    expect(deliveries.get(page)?.commands ?? 0, 'Isolated startup must not dispatch unprovided commands').toBe(0);
    expect(deliveries.get(page)?.nativeStyles ?? 0, 'Frontend documents must not depend on native stylesheets').toBe(0);
    expect(deliveries.get(page)?.externalAssets ?? [], 'Application assets must load from the document origin').toEqual([]);
    deliveries.delete(page);
});

/** Startup-only fixtures carry valid public wire data without creating an account,
 * resource or database connection. They prove browser delivery/recovery, never
 * controller admission or persistence. The real built SSR/entry owns rendering. */
function startupSession(locale: Session['locale'] = 'en'): Session {
    return {kind: 'anonymous', context: null, csrfToken: null,
        locale, activeProfile: null, profiles: [], loginUrl: '/users/login', logoutUrl: null,
        deployment: {buildId: 'startup-browser-fixture', apiCompatibility},
        shell: {version: 'startup-fixture', imprintUrl: '/imprint', privacyPolicyUrl: '/privacy',
            localLoginEnabled: true, oidcEnabled: false, oidcName: 'Fixture provider'}};
}

/** Prepare an actual installed document without starting a browser or HTTP
 * fixture. Manifest assertions and browser delivery reuse this same renderer. */
async function prepareStartupHtml(path: string, bootstrap: FrontendBootstrap): Promise<string> {
    const renderer = await import(pathToFileURL(resolve('dist/backend/modules/frontend/renderer.js')).href) as StartupDocumentRenderer;

    // Match installed readiness: warm only code, then render each fixture's own
    // public bootstrap through the same owner used by subsequent requests.
    await renderer.initializeFrontendRenderer();

    // Only the response/header boundary is substituted. The real renderer owns
    // the complete shell, independent notice/monitor, SSR tree and bootstrap.
    const response: Response = Object.create(null);
    response.set = setFixtureHeader;
    return (await renderer.prepareFrontend(response, path, bootstrap)).html;

    /** Preserve the renderer's chainable response interface while discarding headers outside this HTML fixture. */
    function setFixtureHeader(_field: unknown, _value?: string | string[]): Response { return response; }
}

/** Deliver real built SSR and fingerprinted client assets through one intercepted
 * origin. This selected browser boundary needs no Express server or schema reset.
 * API fixtures retain production decoding while refusing unprovided commands. */
async function startupDocument(page: Page, path: string, bootstrap: FrontendBootstrap,
    documentHeaders?: Record<string, string>) {

    // Preserve the real document unchanged. Every stylesheet/font must be emitted
    // by the application build; no CDN substitute can conceal a remote dependency.
    const html = await prepareStartupHtml(path, bootstrap);
    const url = new URL(path, 'http://surveyor-startup.test').href;
    const observed = {documents: 0, commands: 0, nativeStyles: 0, externalAssets: [] as string[], fontAssets: [] as string[]};
    deliveries.set(page, observed);
    await page.route('**/*', deliverStartupRequest);
    return {url, observed, html};

    /** Replace only HTTP delivery; all decoding, router, DOM and draft behavior
     * continues through production modules. Unknown paths never reach a server. */
    async function deliverStartupRequest(route: Route): Promise<void> {
        const request = route.request();
        const requestedUrl = new URL(request.url());
        const pathname = requestedUrl.pathname;

        // Neither an enhanced API command nor an unhydrated native form POST
        // may leave this isolated boundary. Unknown origins have no server owner.
        if (request.method() !== 'GET') {
            observed.commands++;
            await route.abort('failed');
            return;
        }
        if (requestedUrl.origin !== 'http://surveyor-startup.test') {

            // Block every external origin and retain attempted asset requests as
            // explicit failures; successful layout cannot silently rely on a CDN.
            if (['stylesheet', 'script', 'font', 'image'].includes(request.resourceType())) observed.externalAssets.push(request.url());
            await route.abort('failed');
            return;
        }
        if (request.isNavigationRequest() && pathname.startsWith('/')) {
            observed.documents++;

            // Native href/GET recovery may visit another Help query. Deliver its
            // real shell too; this remains synthetic public data, not a server route
            // admission or search-result/persistence assertion.
            const document = request.url() === url ? html
                : await prepareStartupHtml(pathname + requestedUrl.search, bootstrap);
            await route.fulfill({status: 200, contentType: 'text/html', headers: documentHeaders, body: document});
            return;
        }
        if (pathname.startsWith('/app/assets/')) {

            // Restrict reads to a single build-authored asset basename; a URL
            // cannot select another workspace path or substitute executable code.
            const filename = pathname.slice('/app/assets/'.length);
            if (!/^[A-Za-z0-9_.-]+$/u.test(filename)) throw new Error('Unexpected startup asset path.');
            const contentType = filename.endsWith('.css') ? 'text/css' : filename.endsWith('.woff2') ? 'font/woff2'
                : filename.endsWith('.woff') ? 'font/woff' : 'text/javascript';
            if (request.resourceType() === 'font') observed.fontAssets.push(request.url());
            await route.fulfill({status: 200, contentType,
                body: readFileSync(resolve('dist/public/app/assets', filename))});
            return;
        }
        if (pathname === '/style/style.css' || pathname === '/style/help.css') {
            observed.nativeStyles++;
            await route.abort('blockedbyclient');
            return;
        }
        if (pathname === '/img/logo.png') {
            await route.fulfill({status: 200, contentType: 'image/png', body: readFileSync('src/public/img/logo.png')});
            return;
        }
        let data: unknown;
        if (pathname === '/api/v1/session') data = bootstrap.session;
        else if (pathname === '/api/v1/help') data = bootstrap.help;
        else if (/^\/api\/v1\/packing-lists\/[a-f0-9-]+\/entry$/u.test(pathname)
            && bootstrap.packingError === 'packing.notFound')
            data = {entry: {kind: 'denied', status: 404, messageKey: bootstrap.packingError}, guest: null};
        else if (pathname === '/api/v1/packing-lists/create-entry' && bootstrap.packingCreateContext)
            data = {entry: {kind: 'render'}, context: bootstrap.packingCreateContext, selectedEvent: null};
        else if (pathname === '/api/v1/drivers-lists/create-entry' && bootstrap.driversCreateContext)
            data = {entry: {kind: 'render'}, context: bootstrap.driversCreateContext, selectedEvent: null};
        else if (pathname === '/api/v1/activity-plans/create-entry' && bootstrap.activityCreateContext)
            data = {entry: {kind: 'render'}, context: bootstrap.activityCreateContext, selectedEvent: null};
        else if (pathname === '/api/v1/events/create-entry' && bootstrap.eventCreateContext)
            data = {entry: {kind: 'render'}, context: bootstrap.eventCreateContext};
        if (data !== undefined) {
            await route.fulfill({status: 200, contentType: 'application/json', headers: bootstrap.session.context === null ? {} : {
                    'X-Surveyor-Context': bootstrap.session.context}, body: JSON.stringify(data)});
            return;
        }
        await route.fulfill({status: 404, contentType: 'text/plain', body: 'No startup fixture for this request.'});
    }
}

/** Verify a real shell icon's font face and painted glyph. A font-family rule or
 * nonempty pseudo-element alone could still render a missing-font square. */
async function expectLocalIconReady(page: Page, icon = page.locator('header .bi-house-fill')): Promise<void> {
    await expect(icon).toBeVisible();

    // Let the browser's ordinary CSS/font loading finish without explicitly
    // requesting a font that the delivered page never uses by itself.
    await expect.poll(() => icon.evaluate(() => Array.from(document.fonts)
        .find(face => face.family.replaceAll('"', '') === 'bootstrap-icons')?.status)).toBe('loaded');
    const glyph = await icon.evaluate(function inspectPaintedIcon(element) {
        const style = getComputedStyle(element, '::before');
        const content = style.content.slice(1, -1);
        const canvas = document.createElement('canvas');
        canvas.width = 64;
        canvas.height = 64;
        const context = canvas.getContext('2d')!;

        // Compare the actual icon glyph with the system fallback at the same
        // position. A successfully downloaded but unusable face must still fail.
        context.font = '32px ' + style.fontFamily;
        context.fillText(content, 8, 40);
        const painted = context.getImageData(0, 0, 64, 64).data;
        context.clearRect(0, 0, 64, 64);
        context.font = '32px sans-serif';
        context.fillText(content, 8, 40);
        const fallback = context.getImageData(0, 0, 64, 64).data;
        return {family: style.fontFamily.replaceAll('"', ''), codePoint: content.codePointAt(0) ?? 0,
            hasInk: painted.some(value => value !== 0), distinctFromFallback: painted.some((value, index) => value !== fallback[index]),
            width: element.getBoundingClientRect().width};
    });
    expect(glyph.family).toBe('bootstrap-icons');
    expect(glyph.codePoint).toBeGreaterThanOrEqual(0xe000);
    expect(glyph.codePoint).toBeLessThanOrEqual(0xf8ff);
    expect(glyph.hasInk).toBe(true);
    expect(glyph.distinctFromFallback).toBe(true);
    expect(glyph.width).toBeGreaterThan(0);
    expect(deliveries.get(page)?.fontAssets.length).toBeGreaterThan(0);
    expect(deliveries.get(page)?.externalAssets).toEqual([]);
}

test('local styles and icon fonts render before entry execution and survive hydration with external assets blocked', async ({page}) => {
    const help: HelpPageDataContract = {locale: 'en', title: 'Local asset fixture',
        content: '<h2>Styled before entry execution</h2>', currentDoc: 'fixture.md', docsList: [], docsGroups: [], toc: []};
    const delivery = await startupDocument(page, '/help', {session: startupSession(), help});
    const entry = await failStartupModule(page, /\/app\/assets\/entry-client-[^/]+\.js(?:\?|$)/u);
    try {
        await page.goto(delivery.url, {waitUntil: 'commit'});
        await entry.started;
        await expect(page.locator('.help-content h2')).toHaveCSS('font-weight', '600');
        await expect(page.locator('header nav')).toHaveCSS('display', 'flex');
        await expect(page.locator('#surveyor-frontend')).not.toHaveAttribute('data-frontend-hydrated', 'true');
        await expectLocalIconReady(page);

        // Release the real build entry, then assert the hydrated shell still
        // uses the downloaded same-origin icon rather than a replacement asset.
        entry.restore();
        await waitForFrontendHydration(page);
        await expectLocalIconReady(page);
        await expect(page.getByRole('searchbox')).toBeEditable();
        expect(delivery.observed.externalAssets).toEqual([]);
    } finally { entry.restore(); }
});

test('keeps administrative actions off Event cards and confirms organizer unlink in a dialog', async ({page}, info) => {
    await page.setViewportSize({width: 390, height: 850});
    const activityId = '33333333-3333-4333-8333-333333333333';
    const child: OverviewRegionContract['items'][number] = {id: activityId, type: 'activity', title: 'Shared volunteer shifts',
        description: null, url: '/activity/' + activityId, headerUrl: null, headerVersion: null, eventContext: null, visibility: 'default',
        overviewHidden: false, archived: true, inheritedArchived: false, capabilities: {archive: false, restore: true,
            duplicate: true, remove: true}, children: null, automation: {paused: true, canManage: true}};
    const packingId = '44444444-4444-4444-8444-444444444444';
    const driversId = '55555555-5555-4555-8555-555555555555';
    const cards: OverviewRegionContract['items'] = [child,
        {...child, id: packingId, type: 'packing', url: '/packing/' + packingId, title: 'Packing list'},
        {...child, id: driversId, type: 'drivers', url: '/drivers/' + driversId, title: 'Driver offers'}];
    const editToken = '"edit-Y29ubmVjdGlvbg"';
    const reviewToken = '"edit-Y29uc2VxdWVuY2Vz"';

    // Exercise both real routes with the same deliberately overqualified projection. The participant view
    // must suppress every administrative control even if an older response supplies the hints.
    for (const admin of [false, true]) {
        const {delivery, event, information, session} = await startupEventDocument(page, 'en', admin, 'Volunteers', false);
        information.attachments = true;
        let linked = true;
        const commands: string[] = [];
        const preview = readGate();
        const save = readGate();
        await page.route(`**/api/v1/events/${event.id}/things-to-do?**`, deliverChildren);
        await page.route(`**/api/v1/access/events/${event.id}/connections/activity/${activityId}`, deliverUnlink);
        try {
            await page.goto(delivery.url);
            await waitForFrontendHydration(page);
            const activityGroup = page.getByRole('button', {name: /Event activity plans/u});
            if (admin) await activityGroup.click();
            const title = page.getByRole('link', {name: child.title, exact: true});
            await expect(title).toBeVisible();
            const unlink = page.getByRole('button', {name: 'Unlink from event', exact: true});
            if (!admin) {
                for (const card of cards) await expect(page.getByRole('link', {name: card.title, exact: true})).toBeVisible();
                await expect(unlink).toHaveCount(0);
                await expect(page.getByRole('button', {name: /Restore for everyone|Resume automatic archival|Delete/u})).toHaveCount(0);
                await expect(page.getByRole('link', {name: 'Duplicate', exact: true})).toHaveCount(0);
                expect(commands).toEqual([]);
                if (captureStateScreenshots) await page.screenshot({path: info.outputPath('event-participant-cards.png'), animations: 'disabled'});
            } else {
                await expect(unlink).toBeVisible();
                await expect(unlink).not.toHaveClass(/(?:^| )btn-primary(?: |$)/u);
                const row = page.locator('.dashboard-list .list-group-item').filter({has: title});
                await expect(row.getByRole('link', {name: 'Duplicate', exact: true})).toBeVisible();
                await expect(row.getByRole('button', {name: 'Delete', exact: true})).toBeVisible();
                expect(await row.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
                await unlink.press('Enter');
                const dialog = page.getByRole('dialog', {name: 'Unlink from event'});
                await expect(dialog.getByText(child.title, {exact: true})).toBeVisible();
                await expect.poll(() => commands).toEqual(['GET', 'POST']);
                const confirmUnlink = dialog.getByRole('button', {name: 'Unlink from event', exact: true});
                await expect(confirmUnlink).toHaveCount(0);
                preview.release();
                await expect(confirmUnlink).toBeEnabled();
                expect(commands).toEqual(['GET', 'POST']);
                if (captureStateScreenshots) await page.screenshot({path: info.outputPath('event-organizer-unlink.png'), animations: 'disabled'});
                await dialog.getByRole('button', {name: 'Cancel', exact: true}).click();
                await expect(dialog).toBeHidden();
                await expect(unlink).toBeFocused();
                expect(commands).toEqual(['GET', 'POST']);

                // Reopening obtains a fresh comparison and only the dialog confirmation submits it.
                await unlink.press('Enter');
                await confirmUnlink.click();
                await expect.poll(() => commands).toEqual(['GET', 'POST', 'GET', 'POST', 'PATCH']);
                await expect(dialog).toBeVisible();
                await dialog.press('Escape');
                await expect(dialog).toBeVisible();
                save.release();
                await expect(dialog).toBeHidden();
                await expect(title).toHaveCount(0);
                await expect(activityGroup).toBeFocused();
                expect(commands).toEqual(['GET', 'POST', 'GET', 'POST', 'PATCH']);
            }
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
        } finally {
            preview.release();
            save.release();
            await page.unrouteAll({behavior: 'wait'});
        }

        /** Return the boundary-compatible cards for the exact page intent. */
        async function deliverChildren(route: Route): Promise<void> {
            expect(new URL(route.request().url()).searchParams.get('view')).toBe(admin ? 'admin' : 'detail');
            await route.fulfill({json: {items: linked ? cards : cards.filter(card => card.id !== activityId), mayUnlink: true},
                headers: {'X-Surveyor-Context': session.context!}});
        }

        /** Supply an exact comparison and capture confirmation without writing any application data. */
        async function deliverUnlink(route: Route): Promise<void> {
            const method = route.request().method();
            commands.push(method);
            const headers = {'X-Surveyor-Context': session.context!};
            if (method === 'GET') {
                await route.fulfill({headers, json: {eventId: null, expectedEventId: event.id, side: 'event', editToken}});
                return;
            }
            if (method === 'POST') {
                expect(route.request().postDataJSON()).toEqual({editToken});
                await preview.promise;
                await route.fulfill({headers, json: {reviewToken, prospectiveGroupIds: [], status: 'no-affected-contributions',
                    disclosure: 'complete', accessChanges: [], contributions: [], warnings: []}});
                return;
            }
            expect(method).toBe('PATCH');
            expect(route.request().postDataJSON()).toEqual({editToken, acknowledgement: {reviewToken, prospectiveGroupIds: []}});
            await save.promise;
            linked = false;
            await route.fulfill({headers, json: {changed: true}});
        }
    }
});

/** Both real Event intents share one bounded actor/read fixture. Capabilities
 * retain their independent page adoption, and no Finance projection is admitted. */
async function startupEventDocument(page: Page, locale: Session['locale'], admin: boolean, title = 'P2 Event 09fe4b5b', settings = admin) {
    const id = '22222222-2222-4222-8222-222222222222';
    const profile = {id: '11111111-1111-4111-8111-111111111111', name: 'Event presentation fixture'};
    const session: Session = {...startupSession(locale), kind: 'account', activeProfile: profile, profiles: [profile],
        context: 'event-heading-context-1234567890', csrfToken: 'event-heading-csrf-1234567890'};
    const baseline = createFrontendEventView();
    const information = {participants: false, attachments: admin, exportParticipants: false, organizerFinance: false};
    const event = createFrontendEventView({id, title, information,
        capabilities: {...baseline.capabilities, admin, settings, register: !admin}});
    const eventEntry: EventResourceEntryContract = {entry: {kind: 'render'}, guest: null};
    const delivery = await startupDocument(page, `/event/${id}${admin ? '/admin' : ''}?locale=${locale}`,
        {session, pageEntry: {kind: 'render'}, eventEntry});
    await page.route(`**/api/v1/events/${id}**`, async route => {
        if (route.request().method() !== 'GET') return route.fallback();
        const pathname = new URL(route.request().url()).pathname;
        if (pathname !== `/api/v1/events/${id}` && pathname !== `/api/v1/events/${id}/entry`
            && !(admin && pathname === `/api/v1/events/${id}/things-to-do`)) {
            await route.abort('failed');
            return;
        }
        const data = pathname.endsWith('/entry') ? eventEntry : pathname.endsWith('/things-to-do') ? {items: []} : event;
        await route.fulfill({status: 200, contentType: 'application/json',
            headers: {'X-Surveyor-Context': session.context!}, body: JSON.stringify(data)});
    });
    return {delivery, event, information, session};
}

/** Hold the first real module request so static Help can be edited before failure.
 * Later failed visits stay failed until the test deliberately restores delivery. */
async function failStartupModule(page: Page, pattern: RegExp) {
    const started = readGate();
    const delivery = readGate();
    let attempts = 0;
    let restored = false;
    await page.route(pattern, deliverModule);
    return {started: started.promise, fail: delivery.release, restore};

    /** Hold the first matched asset until the test releases it; failed attempts remain blocked until
     * explicit restoration delegates to the earlier real build-asset delivery handler. */
    async function deliverModule(route: Route): Promise<void> {
        attempts++;
        if (attempts === 1) {
            started.release();
            await delivery.promise;
        }
        if (restored) await route.fallback();
        else await route.abort('failed');
    }

    /** Release a pending first attempt and permit later matched requests to reach the actual built asset. */
    function restore(): void {
        restored = true;
        delivery.release();
    }
}

/** Let queued layout and browser work advance through two rendering turns. */
async function settleBrowserRendering(page: Page): Promise<void> {
    await page.evaluate(async function settleBrowser(): Promise<void> {
        await new Promise<number>(resolve => requestAnimationFrame(resolve));
        await new Promise<number>(resolve => requestAnimationFrame(resolve));
    });
}

/** Expose actual responsive header controls without changing their disclosure state twice. */
async function expandStartupNavigation(page: Page): Promise<void> {
    const toggle = page.locator('header .navbar-toggler');
    if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
}

/** Startup fallback belongs below the same actual header in every failure mode. */
async function expectStartupNoticeBelowHeader(page: Page): Promise<void> {
    const notice = page.locator('#surveyor-frontend-javascript-required');
    await expect(notice).toBeVisible();
    await expect(notice).toHaveCount(1);
    expect(await notice.evaluate(element => element.previousElementSibling?.matches('.frontend-app-header'))).toBe(true);
    const navigation = (await page.locator('.frontend-app-header').boundingBox())!;
    const warning = (await notice.boundingBox())!;
    expect(Math.abs(warning.y - navigation.y - navigation.height)).toBeLessThan(1);
    expect(warning.x).toBeGreaterThanOrEqual(0);
    expect(warning.x + warning.width).toBeLessThanOrEqual((await page.viewportSize())!.width);
}

/** Narrow Refresh uses the ordinary translated action row and normal hit area. */
async function expectPhoneRefresh(refresh: Locator, expectedWidth: number, label: string): Promise<void> {
    await expect(refresh).toBeVisible();
    await expect(refresh).toContainText(label);
    expect((await refresh.boundingBox())!.width).toBeGreaterThanOrEqual(expectedWidth - 1);
    const style = await refresh.evaluate(element => {
        const value = getComputedStyle(element);
        return {fontSize: value.fontSize, padding: [value.paddingTop, value.paddingRight, value.paddingBottom, value.paddingLeft]};
    });
    expect(style).toEqual({fontSize: '16px', padding: ['6px', '12px', '6px', '12px']});
}

/** Check the visible pre-hydration title and action shape and return the header's top edge. */
async function expectInitialHeadingSkeleton(page: Page, viewportWidth: number): Promise<number> {
    const loading = page.locator('[data-frontend-initial-loading]');

    // The server must expose one loading status and offer no editable or navigable placeholders.
    await expect(loading).toBeVisible();
    await expect(loading.getByRole('status')).toHaveCount(1);
    await expect(loading.locator('h1, a, button, input, select, textarea')).toHaveCount(0);

    // Check the centered title band and the responsive arrangement of the action band.
    const header = loading.locator('.frontend-skeleton-page-header');
    const title = header.locator('.frontend-skeleton-heading');
    const actions = header.locator('.frontend-skeleton-header-actions');
    await expect(title).toBeVisible();
    await expect(actions).toBeVisible();
    const bounds = (await header.boundingBox())!;
    const heading = (await title.boundingBox())!;
    const action = (await actions.boundingBox())!;
    expect(Math.abs(heading.x + heading.width / 2 - bounds.x - bounds.width / 2)).toBeLessThan(1);
    if (viewportWidth < 768) {
        expect(action.y).toBeGreaterThanOrEqual(heading.y + heading.height);
        expect(action.width).toBeGreaterThan(bounds.width / 2);
    } else {
        expect(action.x).toBeGreaterThanOrEqual(heading.x + heading.width);
        expect(action.y).toBeLessThan(heading.y + heading.height);
        expect(action.y + action.height).toBeGreaterThan(heading.y);
    }
    return bounds.y;
}

for (const {locale, width} of [{locale: 'en', width: 1280}, {locale: 'de', width: 1280}, {locale: 'de', width: 390}] as const) {
    test(`${locale} profile menu keeps natural desktop width and a complete phone row at ${width}px`, async ({page}) => {
        await page.setViewportSize({width, height: 900});
        const profile = {id: '11111111-1111-4111-8111-111111111111', name: 'Menu fixture'};
        const session: Session = {...startupSession(locale), kind: 'account', activeProfile: profile, profiles: [profile],
            context: 'menu-browser-context-1234567890', csrfToken: 'menu-browser-csrf-1234567890'};
        const delivery = await startupDocument(page, '/', {session, landing: {quickCreate: 'packing'}});
        await page.goto(delivery.url);
        await waitForFrontendHydration(page);
        await expandStartupNavigation(page);
        const disclosure = page.locator('header .navbar-nav.ms-auto details');
        await disclosure.locator('summary').click();
        const menu = disclosure.locator('.dropdown-menu');
        await expect(menu).toBeVisible();
        const geometry = await menu.evaluate(function readProfileMenuGeometry(element) {

            // Measure the rendered labels in the browser's actual system font.
            // Their inline content and padding determine the intrinsic row width.
            const bounds = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            const menuInsets = [style.borderLeftWidth, style.borderRightWidth, style.paddingLeft, style.paddingRight]
                .reduce((total, value) => total + Number.parseFloat(value), 0);
            const text = document.createRange();
            return {width: bounds.width, parentWidth: element.parentElement!.getBoundingClientRect().width,
                left: bounds.left, right: bounds.right, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth,
                rootFont: Number.parseFloat(getComputedStyle(document.documentElement).fontSize), menuInsets,
                rows: [...element.querySelectorAll('.dropdown-item')].map(item => {
                    const style = getComputedStyle(item);
                    text.selectNodeContents(item);
                    const textWidth = text.getBoundingClientRect().width;
                    return {height: item.getBoundingClientRect().height, oneLineHeight: Number.parseFloat(style.lineHeight)
                            + Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom),
                        naturalWidth: textWidth + Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight)};
                })};
        });
        expect(geometry.rows).toHaveLength(5);
        expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth + 1);
        expect(geometry.left).toBeGreaterThanOrEqual(0);
        expect(geometry.right).toBeLessThanOrEqual(width);
        if (width < 992) expect(Math.abs(geometry.width - geometry.parentWidth)).toBeLessThan(1);
        else {

            // Desktop width follows the widest label above Bootstrap's 10rem
            // floor, with the former 14rem minimum still guarded below.
            const widestRow = Math.max(...geometry.rows.map(row => row.naturalWidth));
            const naturalWidth = Math.max(geometry.rootFont * 10, widestRow + geometry.menuInsets);
            expect(Math.abs(geometry.width - naturalWidth)).toBeLessThan(1);
            expect(geometry.width).toBeLessThan(geometry.rootFont * 14);
        }
        for (const row of geometry.rows) expect(row.height).toBeLessThanOrEqual(row.oneLineHeight + 1);
        await menu.locator('.dropdown-item').first().click({trial: true});
        await disclosure.press('Escape');
        await expect(disclosure.locator('summary')).toBeFocused();
        await expect(menu).toBeHidden();
        expect(delivery.observed.commands).toBe(0);
    });
}

// The narrower phone stresses wrapping below the breakpoint; 768px protects
// the row layout exactly where it begins. Another sub-breakpoint width adds no branch.
for (const {locale, width} of [{locale: 'en', width: 1280}, {locale: 'de', width: 390}, {locale: 'de', width: 768}] as const) {
    test(`Overview accordion paints and contains its independent Refresh at ${width}px in ${locale}`, async ({page}) => {
        await page.setViewportSize({width, height: 900});
        const profile = {id: '11111111-1111-4111-8111-111111111111', name: 'Accordion fixture'};
        const session: Session = {...startupSession(locale), kind: 'account', activeProfile: profile, profiles: [profile],
            context: 'accordion-browser-context-1234567890', csrfToken: 'accordion-browser-csrf-1234567890'};
        const delivery = await startupDocument(page, '/users/dashboard', {session, pageEntry: {kind: 'render'}});
        const counts = {owner: 0, participant: 0};
        const started = readGate();
        const released = readGate();
        let holdOwner = false;
        await page.route('**/api/v1/overview?**', async function deliverOverviewRead(route) {
            if (route.request().method() !== 'GET') return route.fallback();
            const query = new URL(route.request().url()).searchParams;
            const collection = query.get('collection') === 'owner' ? 'owner' : 'participant';
            counts[collection]++;
            if (holdOwner && collection === 'owner') {started.release(); await released.promise;}
            const projection: OverviewRegionContract = {collection, region: 'main', q: '', type: 'all',
                availableTypes: [], page: 1, childPage: 1, eventId: null, pageSize: 24, totalEntities: 0, hiddenEntities: 0,
                regionEntities: 0, matchingEntities: 0, totalCards: 0, totalChildren: 0,
                hasPrevious: false, hasNext: false, parent: null, items: []};
            await route.fulfill({status: 200, contentType: 'application/json',
                headers: {'X-Surveyor-Context': session.context!}, body: JSON.stringify(projection)});
        });
        try {
            await page.goto(delivery.url);
            await waitForFrontendHydration(page);
            const heading = page.locator('.frontend-accordion-heading').last();
            const label = locale === 'en' ? 'Refresh' : 'Aktualisieren';
            const refresh = heading.getByRole('button', {name: label, exact: true});
            await expect(refresh).toBeEnabled();
            const toggle = heading.locator('.accordion-button');
            await expect(toggle).toHaveAttribute('aria-expanded', 'true');
            const bounds = (await heading.boundingBox())!;
            const button = (await refresh.boundingBox())!;
            const disclosure = (await toggle.boundingBox())!;
            expect(await heading.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
            expect(button.x).toBeGreaterThanOrEqual(bounds.x);
            expect(button.x + button.width).toBeLessThanOrEqual(bounds.x + bounds.width);
            expect(button.y).toBeGreaterThanOrEqual(bounds.y);
            expect(button.y + button.height).toBeLessThanOrEqual(bounds.y + bounds.height);
            if (width < 768) {
                await expectPhoneRefresh(refresh, bounds.width - 16, label);
                expect(button.y).toBeGreaterThanOrEqual(disclosure.y + disclosure.height);
            } else {
                expect(disclosure.x + disclosure.width).toBeLessThanOrEqual(button.x);
                expect(button.height).toBeLessThanOrEqual(32);
            }
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

            // The actual family Refresh reads each admitted collection once.
            // Its pending/focus lifetime stays independent of the disclosure.
            if (locale === 'en') {
                const before = {...counts};
                holdOwner = true;
                await refresh.click();
                await started.promise;
                await expect(refresh).toBeDisabled();
                await expect(toggle).toHaveAttribute('aria-expanded', 'true');
                released.release();
                await expect(refresh).toBeEnabled();
                await expect(refresh).toBeFocused();
                expect(counts.owner).toBe(before.owner + 1);
                expect(counts.participant).toBe(before.participant + 1);
            }
            expect(delivery.observed.commands).toBe(0);
        } finally { released.release(); }
    });
}

test.describe('Overview commitment views', () => {
    test.use({timezoneId: 'Europe/Berlin'});

    test('opens the local schedule and pages the native grouped commitment views without leaking private filters', async ({page}, info) => {
        await page.setViewportSize({width: 1280, height: 900});

        // The UTC date is November 27 and the local schedule starts on November 28.
        // Let time advance so Vue can distinguish click invocations from listener attachment.
        await page.clock.install({time: '2026-11-27T23:15:00Z'});
        const profile = {id: '11111111-1111-4111-8111-111111111111', name: 'Schedule fixture'};
        const session: Session = {...startupSession(), kind: 'account', activeProfile: profile, profiles: [profile],
            context: 'commitment-browser-context-1234567890', csrfToken: 'commitment-browser-csrf-1234567890'};
        const delivery = await startupDocument(page, '/users/dashboard', {session, pageEntry: {kind: 'render'}});
        const activityId = '22222222-2222-4222-8222-222222222222';
        const eventId = '33333333-3333-4333-8333-333333333333';
        const overviewActivity: OverviewRegionContract['items'][number] = {id: activityId, type: 'activity', title: 'Linked volunteer plan',
            description: null, url: '/activity/' + activityId, headerUrl: null, headerVersion: null, eventContext: null, visibility: 'default',
            overviewHidden: false, archived: false, inheritedArchived: false, capabilities: {archive: false, restore: false,
                duplicate: false, remove: false}, children: null};
        const overviewEvent: OverviewRegionContract['items'][number] = {...overviewActivity, id: eventId, type: 'event', title: 'Linked Event',
            url: '/events/' + eventId, children: {total: 4, matching: 1}};
        const schedule: NormalizedPermissionOwnContributionPageContract['records'] = [
            {
                context: {title: 'Weekend workshop', ownerName: 'Workshop organizer', mayOpen: false},
                content: {kind: 'event-registration', startDate: '2026-11-25', endDate: '2026-11-30',
                    arrivalDate: '2026-11-26', departureDate: '2026-11-28', location: 'Community hall'},
            },
            {
                context: {title: 'Winter planning', ownerName: null, mayOpen: false},
                content: {kind: 'event-registration', startDate: '2026-11-28', endDate: '2026-11-30',
                    arrivalDate: '2026-11-29', departureDate: '2026-11-30', location: null},
            },
            {
                context: {title: 'Volunteer plan', ownerName: null, mayOpen: true,
                    resource: {resourceType: 'activity', resourceId: activityId}},
                content: {kind: 'activity-assignment', item: {itemTitle: 'Set out registration materials', itemDescription: null},
                    day: '2026-11-29', startTime: '09:00:00', endTime: '10:00:00', roles: []},
            },
            {
                context: {title: 'Volunteer plan', ownerName: null, mayOpen: false},
                content: {kind: 'activity-assignment', item: {itemTitle: 'Close the desk', itemDescription: null},
                    day: '2026-11-29', startTime: null, endTime: '18:00:00', roles: []},
            },
            {
                context: {title: 'Volunteer plan', ownerName: null, mayOpen: false},
                content: {kind: 'activity-assignment', item: {itemTitle: 'Return the signs', itemDescription: null},
                    day: '2026-12-02', startTime: null, endTime: null, roles: []},
            },
        ];
        const saved: NormalizedPermissionOwnContributionPageContract['records'] = [{
            context: {title: 'Workshop packing', ownerName: 'Private planning owner', description: 'Private general description', mayOpen: false},
            content: {kind: 'packing-assignment', item: {itemTitle: 'Bring extension cords', itemDescription: 'Use the labeled crate.'}},
        }, {
            context: {title: 'Workshop packing', ownerName: 'Private planning owner', mayOpen: false},
            content: {kind: 'packing-assignment', item: {itemTitle: 'Bring tape', itemDescription: null}},
        }];
        const namedAssignment: NormalizedPermissionOwnContributionPageContract['records'][number] = {
            context: {title: 'Equipment shifts', ownerName: null, mayOpen: false},
            content: {kind: 'activity-assignment', item: {itemTitle: 'Check the hall', itemDescription: null}, day: '2026-11-29',
                startTime: null, endTime: null, roles: [{title: 'Hall lead', description: 'Check the doors and coordinate setup. '.repeat(12)}]},
        };
        const other = [namedAssignment, ...Array.from({length: 5}, (_, index) => packingRecord('Supply list ' + (index + 1), 'Bring a cable'))];
        const archive = packingRecord('Archived list', 'Bring the spare battery');
        const later = packingRecord('Later list', 'Bring the spare labels');
        const unscheduledPacking = packingRecord('Travel supplies', 'Bring the charger');
        const unscheduledDrivers: NormalizedPermissionOwnContributionPageContract['records'][number] = {
            context: {title: 'Rides to the workshop', ownerName: null, mayOpen: false},
            content: {kind: 'drivers-passenger', item: {itemTitle: 'Meet at the station', itemDescription: 'Wait by the east exit.'}, driver: 'Workshop driver'},
        };
        const pool = {id: '44444444-4444-4444-8444-444444444444', name: 'Winter expenses', description: 'Venue and supplies',
            status: 'CLOSED' as const, needsRecalculation: true};
        const financeContext = {title: 'Winter planning', ownerName: 'Private finance organizer', mayOpen: false};
        const share: NormalizedPermissionOwnContributionPageContract['records'][number] = {context: financeContext,
            content: {kind: 'financial-participation', pool, membership: {basis: 'saved', factor: 1.5, isExempt: false},
                allocation: {amount: '12.50', factor: 1.5, isExempt: false},
                adjustments: [{amount: '-2.50', note: 'Venue reimbursement', subtractFromPool: true},
                    {amount: '15.75', note: 'Materials surcharge', subtractFromPool: false}],
                coverageKnown: true, coveredBy: null, settledShareNotice: {label: 'Saved settlement', description: 'The recorded transfer stays in place.'},
                payer: {share: {id: '41', poolId: pool.id, poolName: pool.name, payerName: profile.name, notes: ['Carry forward receipt credit'],
                    needsRecalculation: true, amount: '25.75', status: 'due', statusLabel: 'Due', isPaid: false, caption: 'Amount to pay',
                    settledShareNotice: null, coveredNames: ['Covered attendee'], coverageKnown: true},
                components: [{key: 'baseShareAmount', label: 'Base share', amount: 12.5}]}},
        };
        const invoice: NormalizedPermissionOwnContributionPageContract['records'][number] = {context: financeContext,
            content: {kind: 'own-invoice', pool, invoice: {id: '42', poolId: pool.id, poolName: pool.name, revision: 1, status: 'APPROVED',
                amount: '8.00', description: 'Printed schedules', correctedAmount: '7.50', correctedDescription: 'Printing receipt',
                rejectionReason: null, createdAt: '2026-11-25T12:00:00.000Z', organizerRecorded: false, recordedByName: null,
                participantName: profile.name, proofOriginalName: 'printing.pdf', hasProof: true}},
        };
        const pageRequested = readGate();
        const pageReleased = readGate();
        const eventReadRequested = readGate();
        const eventReadReleased = readGate();
        const pollRelease = readGate();
        let holdEventRead = false;
        let eventReadChanged = false;
        let savedContinuation = 'saved-later';
        let holdOverviewPoll = false;
        let overviewPolls = 0;
        const reads: URLSearchParams[] = [];
        await page.route('**/api/v1/overview?**', deliverOverviewRead);
        await page.route('**/api/v1/overview/contributions**', deliverContributionRead);

        await page.goto(delivery.url);
        await waitForFrontendHydration(page);
        const participation = page.locator('#overview-participant-main');
        const participantMatch = participation.locator('[data-overview-matches]');
        await expect(participation.getByRole('heading', {name: 'Linked Event', exact: true})).toBeVisible();
        await expect(participantMatch).toBeEmpty();
        const managed = page.locator('#overview-owner-main');
        await expect(managed.getByText("You don't have any administrable entities yet", {exact: true})).toBeVisible();
        await expect(managed.locator('[data-overview-matches]').filter({hasText: /\S/u})).toHaveCount(0);
        const participantSearch = participation.getByRole('searchbox');
        await participantSearch.fill('linked');
        await participantSearch.press('Enter');
        await expect(participantMatch).toHaveText('7 matching entities');
        await expect(participation.getByRole('button', {name: 'Search', exact: true})).toHaveAttribute('name', 'participant_main_type');
        await participation.getByRole('link', {name: 'Show linked entities for Linked Event', exact: true}).click();
        await expect(participation.getByRole('heading', {name: 'Linked volunteer plan', exact: true})).toBeVisible();
        await expect(participantMatch).toHaveText('1 matching entity');
        expect(new URL(page.url()).searchParams.get('participant_main_q')).toBe('linked');
        const disclosure = page.locator('[data-permission-own-toggle]');
        await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
        await expect(disclosure).toHaveAccessibleName('My commitments');
        await expect(page.locator('h2.text-center').filter({hasText: 'My commitments'})).toBeVisible();
        const contributions = page.locator('[data-permission-contribution-panel]');
        const scheduleTab = contributions.getByRole('tab', {name: 'Schedule', exact: true});
        const savedTab = contributions.getByRole('tab', {name: 'All saved', exact: true});
        const savedPanel = contributions.getByRole('tabpanel', {name: 'All saved', exact: true});
        const agenda = contributions.getByRole('tabpanel', {name: 'Schedule', exact: true});
        await expect(scheduleTab).toHaveAttribute('aria-selected', 'true');
        await expect(agenda.getByRole('heading', {name: 'Weekend workshop', exact: true})).toBeVisible();
        expect(reads[0]?.get('scheduledFrom')).toBe('2026-11-28');
        expect(reads[0]?.get('archived')).toBe('exclude');
        const undated = agenda.getByRole('heading', {name: 'No scheduled date', exact: true}).locator('xpath=../..');
        await expect(undated.getByRole('heading', {name: 'Travel supplies', exact: true})).toBeVisible();
        await expect(undated.getByRole('heading', {name: 'Rides to the workshop', exact: true})).toBeVisible();
        await expect(undated.getByText('Wait by the east exit.')).toBeVisible();
        await expect(undated.getByRole('link')).toHaveCount(0);
        await expect(undated.getByRole('heading', {name: pool.name, exact: true})).toBeVisible();
        await expect(undated.getByText('25.75', {exact: true})).toBeVisible();
        const match = contributions.locator('[data-overview-matches]');
        const activeFilters = contributions.locator('[data-overview-active-filters]');
        const filter = contributions.getByRole('button', {name: 'Filter', exact: true});
        await expect(match).toBeEmpty();
        const beforeTime = reads.length;
        await chooseFilter('With a time');
        await expect(agenda.locator('article')).toHaveText([/Set out registration materials.*09:00–10:00/su, /Close the desk.*Ends at 18:00/su]);
        await expect(activeFilters).toHaveText('With a time');
        await expect(match).toHaveText('2 matching commitments');
        await expect(undated).toHaveCount(0);
        expect(reads.length).toBe(beforeTime + 1);
        expect(reads.at(-1)?.get('time')).toBe('timed');
        await chooseFilter('Any time');
        await expect(agenda.getByRole('heading', {name: 'Weekend workshop', exact: true})).toBeVisible();
        await expect(match).toBeEmpty();
        await chooseFilter('Include archived and hidden');
        await expect(undated.getByRole('heading', {name: 'Archived list', exact: true})).toBeVisible();
        expect(reads.at(-1)?.get('archived')).toBe('include');
        await chooseFilter('Exclude archived and hidden');
        await expect(undated.getByRole('heading', {name: 'Archived list', exact: true})).toHaveCount(0);
        await scheduleTab.press('ArrowRight');
        await expect(savedTab).toBeFocused();
        const packing = savedPanel.getByRole('heading', {name: /Workshop packing/u});
        await expect(packing).toHaveCount(1);
        await expect(packing.locator('xpath=../..').locator('article')).toHaveText([/Bring extension cords/, /Bring tape/]);
        await expect(savedPanel.getByText('Use the labeled crate.', {exact: true})).toBeVisible();
        expect(reads.at(-1)?.get('groupBy')).toBe('entity');
        expect(reads.at(-1)?.get('archived')).toBe('exclude');
        expect(reads.at(-1)?.has('scheduledFrom')).toBe(false);
        const readsBeforeReload = reads.length;
        await disclosure.locator('..').getByRole('button', {name: 'Refresh', exact: true}).click();
        await expect.poll(() => reads.length).toBe(readsBeforeReload + 1);
        await expect(packing).toBeVisible();
        await expect(savedPanel.getByRole('heading', {name: 'Archived list'})).toHaveCount(0);
        const collectionCards = savedPanel.locator('[data-collection-packed] .card');
        await expect(collectionCards).toHaveCount(7);
        await expectPacked(4, true);
        await page.setViewportSize({width: 768, height: 900});
        await expectPacked(2, true);
        await page.setViewportSize({width: 390, height: 850});
        await expectPacked(1, false);
        await page.setViewportSize({width: 1280, height: 900});
        const role = savedPanel.getByText('Hall lead', {exact: true});
        const details = savedPanel.locator('summary').filter({hasText: 'Check the hall'});
        await details.press('Enter');
        await expect(role).toBeVisible();
        await expect(details).toBeFocused();
        await expectPacked(4, true);
        const participantRefresh = page.locator('button[aria-controls="overview-participant"] + button[aria-label="Refresh"]');
        const ownRefresh = disclosure.locator('..').getByRole('button', {name: 'Refresh', exact: true});
        const originalDetails = await details.elementHandle();
        const beforeEqualRefresh = reads.length;
        savedContinuation = 'saved-later-rotated';
        await ownRefresh.click();
        await expect.poll(() => reads.length).toBe(beforeEqualRefresh + 1);
        await expect(ownRefresh).toBeEnabled();
        await expect(role).toBeVisible();
        expect(await originalDetails?.evaluate(node => node.isConnected)).toBe(true);
        await details.press('Enter');
        await expect(role).toBeHidden();
        if (captureStateScreenshots) await page.screenshot({path: info.outputPath('commitments-overview-entry.png'),
            animations: 'disabled'});

        // The same native Overview page controls keep the prior content while admitting the exact private continuation.
        const pager = savedPanel.getByRole('navigation', {name: 'Contribution pages'});
        const next = pager.getByRole('button', {name: 'Next', exact: true});
        const previous = pager.getByRole('button', {name: 'Previous', exact: true});
        try {
            await next.focus();
            await next.press('Enter');
            await pageRequested.promise;
            await expect(next).toHaveAttribute('aria-busy', 'true');
            await expect(packing).toBeVisible();
            await expect(savedPanel.getByText('Page 1', {exact: true})).toBeVisible();
        } finally { pageReleased.release(); }
        await expect(savedPanel.getByRole('heading', {name: 'Later list'})).toBeVisible();
        await expect(savedPanel.getByText('Page 2', {exact: true})).toBeVisible();
        await expect(savedPanel).toBeFocused();
        expect(reads.at(-1)?.get('cursor')).toBe('saved-later-rotated');
        expect(new URL(page.url()).searchParams.has('cursor')).toBe(false);
        await previous.click();
        await expect(packing).toBeVisible();
        await expect(savedPanel.getByText('Page 1', {exact: true})).toBeVisible();

        await chooseFilter('Include archived and hidden');
        await expect(savedPanel.getByRole('heading', {name: 'Archived list'})).toBeVisible();
        await expect(activeFilters).toHaveText('Include archived and hidden');
        await expect(match).toHaveText('9 matching commitments on this page');
        expect(reads.at(-1)?.get('archived')).toBe('include');
        await chooseFilter('Exclude archived and hidden');
        await expect(savedPanel.getByRole('heading', {name: 'Archived list'})).toHaveCount(0);
        await expect(match).toBeEmpty();

        // The optional Event view nests the same entity card under a separately admitted title.
        const eventTab = contributions.getByRole('tab', {name: 'By Event', exact: true});
        const eventPanel = contributions.getByRole('tabpanel', {name: 'By Event', exact: true});
        await savedTab.press('ArrowRight');
        await expect(eventTab).toBeFocused();
        const winter = eventPanel.getByRole('heading', {name: 'Winter planning', level: 3});
        const winterSection = winter.locator('xpath=../..');
        await expect(winterSection.getByRole('heading', {name: 'Workshop packing', level: 4})).toBeVisible();
        await expect(winterSection.getByRole('heading', {name: 'Equipment shifts', level: 4})).toBeVisible();
        await expect(winterSection.locator('time')).toHaveAttribute('datetime', '2026-11-28');
        await expect(eventPanel.getByRole('heading', {name: 'Other commitments', level: 3})).toBeVisible();
        const poolCard = winterSection.getByRole('heading', {name: pool.name, level: 4}).locator('xpath=../..');
        await expect(poolCard.getByText('25.75', {exact: true})).toBeVisible();
        await expect(poolCard.getByText('Amount to pay', {exact: true})).toBeVisible();
        await expect(poolCard.getByText('Due', {exact: true})).toBeVisible();
        await expect(poolCard.getByText('The recorded transfer stays in place.')).toBeVisible();
        const poolHeader = poolCard.locator('header.card-header');
        await expect(poolHeader.getByText('Venue and supplies', {exact: true})).toBeVisible();
        await expect(poolHeader.getByText('Closed', {exact: true})).toBeVisible();
        const participationShare = poolCard.locator('article').filter({has: page.getByRole('heading', {name: 'Financial participation', exact: true})});
        await participationShare.locator('summary').press('Enter');
        for (const title of ['Saved pool membership', 'Saved allocation', 'Venue reimbursement', 'Materials surcharge',
            'Base share', 'Covered attendee', 'Carry forward receipt credit']) {
            await expect(participationShare.getByText(title, {exact: true})).toBeVisible();
        }
        await expect(poolCard.getByText('Private finance organizer')).toHaveCount(0);
        const invoiceCard = poolCard.locator('article').filter({has: page.getByRole('heading', {name: 'Invoice', exact: true})});
        const financeProof = invoiceCard.locator(`a[href="/users/dashboard/contributions/pools/${pool.id}/invoices/42/proof"]`);
        const invoiceSummary = invoiceCard.locator('summary');
        const readInvoiceAnchor = () => invoiceSummary.evaluate(node => ({scroll: window.scrollY, top: node.getBoundingClientRect().top}));
        await invoiceSummary.press('Enter');
        await expect(financeProof).toBeVisible();
        await expect(invoiceCard.getByText('Printing receipt', {exact: true})).toBeVisible();
        await expect(poolCard.getByText('Venue and supplies', {exact: true})).toHaveCount(1);
        await expect(poolCard.getByText('Recalculation required', {exact: true})).toHaveCount(1);
        await expect(poolCard.getByRole('link')).toHaveCount(1);
        if (captureStateScreenshots) await poolCard.screenshot({path: info.outputPath('commitments-finance-detail.png'), animations: 'disabled'});
        expect(reads.at(-1)?.get('groupBy')).toBe('event');

        const eventCards = winterSection.locator('[data-collection-packed] > .col > .card');
        await expect(eventCards).toHaveCount(4);
        await expectPacked(4, undefined, eventCards);
        await page.setViewportSize({width: 390, height: 850});
        await expectPacked(1, false, eventCards);
        await invoiceSummary.focus();
        const originalInvoice = await invoiceSummary.elementHandle();
        await invoiceSummary.evaluate(async node => {
            await document.fonts.ready;
            window.scrollBy({top: node.getBoundingClientRect().top - 230, behavior: 'instant'});
        });
        let anchor = await readInvoiceAnchor();
        let stableSamples = 0;

        // The mobile resize and scripted scroll can leave a browser anchor adjustment queued before Refresh begins.
        await expect.poll(async () => {
            await settleBrowserRendering(page);
            const current = await readInvoiceAnchor();
            const stable = current.top === anchor.top && current.scroll === anchor.scroll;
            anchor = current;
            stableSamples = stable ? stableSamples + 1 : 0;
            return stableSamples;
        }, {message: 'The focused invoice settles after the mobile resize and scroll'}).toBe(2);
        expect(anchor.top).toBeGreaterThan(0);
        expect(anchor.top).toBeLessThan(850);
        await expect(ownRefresh).toBeEnabled();
        holdEventRead = true;
        try {
            // Dispatch the live Refresh control without moving focus or the viewport to that button.
            await ownRefresh.evaluate(button => (button as HTMLButtonElement).click());
            await eventReadRequested.promise;
            await expect(ownRefresh).toHaveAttribute('aria-busy', 'true');
            await expect(invoiceSummary).toBeFocused();
            await expect(financeProof).toBeVisible();
            expect(Math.abs((await readInvoiceAnchor()).top - anchor.top), 'The invoice stays in place while the response is held')
                .toBeLessThan(5);
        } finally {
            holdEventRead = false;
            eventReadReleased.release();
        }
        await expect(winterSection.getByRole('heading', {name: 'Bring the equipment checklist', exact: true})).toBeVisible();
        await expect(invoiceSummary).toBeFocused();
        await expect(financeProof).toBeVisible();
        expect(await originalInvoice?.evaluate(node => node.isConnected)).toBe(true);
        await expect.poll(async () => Math.abs((await readInvoiceAnchor()).top - anchor.top)).toBeLessThan(5);
        const settledAnchor = await readInvoiceAnchor();
        expect(settledAnchor.scroll).toBeGreaterThan(anchor.scroll + 80);

        // The actual periodic reads belong to the ordinary region and leave the active By Event view steady.
        const width = await participantRefresh.evaluate(node => node.getBoundingClientRect().width);
        holdOverviewPoll = true;
        try {
            await page.clock.fastForward(34_000);
            await expect.poll(() => overviewPolls).toBeGreaterThan(0);
            await expect(participantRefresh).toHaveAttribute('aria-busy', 'true');
            expect(await participantRefresh.evaluate(node => node.getBoundingClientRect().width)).toBe(width);
            await expect(invoiceSummary).toBeFocused();
            expect(await readInvoiceAnchor()).toEqual(settledAnchor);
        } finally {
            holdOverviewPoll = false;
            pollRelease.release();
        }
        await expect(participantRefresh).toHaveAttribute('aria-busy', 'false');
        await expect(participation.getByText('Updated instructions from the background read.', {exact: true})).toBeVisible();
        await expect(invoiceSummary).toBeFocused();
        expect(await readInvoiceAnchor()).toEqual(settledAnchor);
        await page.setViewportSize({width: 1280, height: 900});
        await expectPacked(4, undefined, eventCards);
        await expect(invoiceSummary).toBeFocused();

        await chooseFilter('event');
        await expect(activeFilters).toHaveText('event');
        await expect(winterSection.getByRole('heading', {name: 'Workshop packing', level: 4})).toHaveCount(0);
        await expect(winterSection.getByRole('heading', {name: 'Winter planning', level: 4})).toBeVisible();
        await expect(match).toHaveText('1 matching commitment');
        await eventTab.press('ArrowLeft');
        await expect(savedPanel.getByRole('heading', {name: 'Winter planning', level: 3})).toBeVisible();
        await expect(activeFilters).toHaveText('event');
        await savedTab.press('ArrowRight');
        await expect(winterSection.getByRole('heading', {name: 'Winter planning', level: 4})).toBeVisible();
        await chooseFilter('activity');
        await expect(winterSection.getByRole('heading', {name: 'Equipment shifts', level: 4})).toBeVisible();
        await expect(winterSection.getByRole('heading', {name: 'Winter planning', level: 4})).toHaveCount(0);
        await chooseFilter('All types');
        await expect(winterSection.getByRole('heading', {name: 'Workshop packing', level: 4})).toBeVisible();
        if (captureStateScreenshots) await eventPanel.screenshot({path: info.outputPath('commitments-by-event.png'), animations: 'disabled'});
        await eventTab.press('ArrowLeft');
        await expect(savedTab).toBeFocused();

        // The Overview toolbar requests a whole-collection search and type, with no Event-ID input.
        const search = contributions.getByRole('searchbox', {name: 'Search my commitments'});
        await search.fill('cords');
        await search.press('Enter');
        await expect(savedPanel.locator('article')).toHaveText([/Bring extension cords/]);
        await expect(match).toHaveText('1 matching commitment');
        await search.fill('Missing commitment');
        await search.press('Enter');
        await expect(match).toHaveText('0 matching commitments');
        await search.fill('cords');
        await search.press('Enter');
        await chooseFilter('packing');
        await expect.poll(() => reads.at(-1)?.get('type')).toBe('packing');
        expect(reads.at(-1)?.get('q')).toBe('cords');
        await expect(contributions.getByRole('textbox', {name: 'Event link or ID'})).toHaveCount(0);
        expect(new URL(page.url()).searchParams.has('q')).toBe(false);
        await search.clear();
        await search.press('Enter');
        await expect(packing.locator('xpath=../..').locator('article')).toHaveCount(2);
        await expect(match).toHaveText('7 matching commitments on this page');

        // The shared tabs move focus and offer the distinct chronological view on demand.
        await savedTab.focus();
        await savedTab.press('ArrowLeft');
        await expect(scheduleTab).toBeFocused();
        await expect(scheduleTab).toHaveAttribute('aria-selected', 'true');
        await expect(undated.getByRole('heading', {name: 'Travel supplies', exact: true})).toBeVisible();
        await expect(activeFilters).toHaveText('packing');
        await chooseFilter('All types');
        await expect(agenda.getByRole('heading', {name: 'Weekend workshop', exact: true})).toBeVisible();
        expect(reads[0]?.has('eventId')).toBe(false);

        // The visible groups use the actual own arrival and Activity day. An underway stay belongs to today.
        const days = agenda.getByRole('heading', {level: 3}).filter({has: page.locator('time')});
        await expect(days).toHaveText(['Saturday, 28 November 2026', 'Sunday, 29 November 2026', 'Wednesday, 2 December 2026']);
        const positions = await days.evaluateAll(headings => headings.map(heading => {
            const {left, top} = heading.getBoundingClientRect();
            return {left, top};
        }));
        expect(positions).toEqual([...positions].sort((first, second) => first.top - second.top || first.left - second.left));
        expect((await undated.boundingBox())!.y).toBeGreaterThan((await days.last().boundingBox())!.y);
        await expect(days.first().locator('time')).toHaveAttribute('datetime', '2026-11-28');
        const underway = days.first().locator('..');
        await expect(underway.locator('article')).toContainText('Stay in progress · until 28 Nov 2026');
        await expect(underway.getByRole('link')).toHaveCount(0);
        const tomorrow = days.nth(1).locator('..');
        await expect(tomorrow.locator('article')).toHaveText([
            /Winter planning/, /Set out registration materials.*09:00–10:00/su, /Close the desk.*Ends at 18:00/su,
        ]);
        await expect(tomorrow.getByRole('link', {name: /Open.*Volunteer plan/u}))
            .toHaveAttribute('href', '/activity/' + activityId);
        await expect(days.last().locator('..').locator('article')).toContainText('Time not set');
        expect(await contributions.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
        if (captureStateScreenshots) await contributions.screenshot({path: info.outputPath('commitments-schedule-desktop.png'),
            animations: 'disabled'});

        // The same instantiated surface wraps on a phone, and arrows switch both focus and the data source.
        await page.setViewportSize({width: 390, height: 850});
        expect(await contributions.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
        if (captureStateScreenshots) await contributions.screenshot({path: info.outputPath('commitments-schedule-mobile.png'),
            animations: 'disabled'});
        await scheduleTab.press('ArrowRight');
        await expect(savedTab).toBeFocused();
        await expect(savedTab).toHaveAttribute('aria-selected', 'true');
        const cords = savedPanel.locator('article').filter({hasText: 'Bring extension cords'});
        await expect(cords).toBeVisible();
        await expect(agenda).toBeHidden();

        // The saved view may already have a current page in its own cache. Refresh confirms the active request.
        const readsBeforeSavedReload = reads.length;
        await disclosure.locator('..').getByRole('button', {name: 'Refresh', exact: true}).click();
        await expect.poll(() => reads.length).toBe(readsBeforeSavedReload + 1);
        expect(reads.at(-1)?.get('groupBy')).toBe('entity');
        expect(reads.at(-1)?.has('scheduledFrom')).toBe(false);
        await expect(cords).toBeVisible();
        await expect(savedPanel.getByText('Use the labeled crate.', {exact: true})).toBeVisible();
        await expect(savedPanel.getByText('Private planning owner')).toHaveCount(0);
        await expect(savedPanel.getByText('Private general description')).toHaveCount(0);
        await expect(savedPanel.getByRole('link')).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
        if (captureStateScreenshots) await contributions.screenshot({path: info.outputPath('commitments-all-saved-mobile.png'),
            animations: 'disabled'});
        await savedTab.press('ArrowLeft');
        await expect(scheduleTab).toBeFocused();
        await expect(agenda.getByRole('heading', {name: 'Weekend workshop', exact: true})).toBeVisible();

        /** Choose through the same disclosure and keep its keyboard focus after the option retires. */
        async function chooseFilter(label: string): Promise<void> {
            await filter.press('Enter');
            const option = contributions.getByRole('button', {name: label, exact: true});
            await expect(option).toBeVisible();
            await option.press('Enter');
            await expect(filter).toBeFocused();
            await expect(option).toBeHidden();
        }

        /** Compare the actual card geometry with DOM order and require useful compaction within each row sequence. */
        async function expectPacked(columns: number, fillsGap?: boolean, cards = collectionCards): Promise<void> {
            await expect.poll(() => cards.evaluateAll(elements => {
                const rectangles = elements.map(card => card.getBoundingClientRect());
                const [first, ...remainder] = rectangles;
                if (!first) return null;
                const ordered = remainder.every((card, index) => {
                    const previous = rectangles[index]!;
                    return card.top > previous.top || card.top === previous.top && card.left > previous.left;
                });
                const overlaps = rectangles.some((card, index) => rectangles.slice(index + 1).some(other =>
                    card.left < other.right - 1 && other.left < card.right - 1 && card.top < other.bottom - 1 && other.top < card.bottom - 1));
                return {ordered, overlaps, columns: new Set(rectangles.map(card => card.left)).size,
                    fillsGap: remainder.some(card => card.top > first.top && card.top < first.bottom)};
            })).toMatchObject({ordered: true, overlaps: false, columns, ...(fillsGap === undefined ? {} : {fillsGap})});
            expect(await contributions.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
        }

        /** Keep the outer and selected Event count intentionally different under the same ordinary search. */
        async function deliverOverviewRead(route: Route): Promise<void> {
            if (route.request().method() !== 'GET') return route.fallback();
            const query = new URL(route.request().url()).searchParams;
            const collection = query.get('collection') as OverviewCollection;
            const participant = collection === 'participant' && query.get('region') !== 'hidden';
            const selected = participant && query.get('eventId') === eventId;
            if (holdOverviewPoll && participant) {
                overviewPolls++;
                await pollRelease.promise;
            }
            const child = overviewPolls ? {...overviewActivity, description: 'Updated instructions from the background read.'} : overviewActivity;
            const projection: OverviewRegionContract = {collection, region: query.get('region') === 'hidden' ? 'hidden' : 'main',
                q: query.get('q') ?? '', type: 'all', availableTypes: participant ? ['activity', 'event'] : [],
                page: 1, childPage: 1, eventId: selected ? eventId : null, pageSize: 24, totalEntities: participant ? 12 : 0,
                hiddenEntities: 0, regionEntities: participant ? 12 : 0, matchingEntities: participant ? 7 : 0, totalCards: participant ? 1 : 0,
                totalChildren: selected ? 4 : 0, hasPrevious: false, hasNext: false,
                parent: selected ? overviewEvent : null, items: participant ? selected ? [child] : [overviewEvent] : []};
            await route.fulfill({json: projection, headers: {'X-Surveyor-Context': session.context!}});
        }

        /** Dispatch the supported fixture projection for the requested browser lane and retain query evidence. */
        async function deliverContributionRead(route: Route): Promise<void> {
            if (route.request().method() !== 'GET') return route.fallback();
            const query = new URL(route.request().url()).searchParams;
            reads.push(query);
            const grouped = query.has('groupBy');
            const cursor = query.get('cursor');
            const search = query.get('q');
            const searched = Boolean(search);
            const selectedType = query.get('type');
            const byEvent = query.get('groupBy') === 'event';
            if (byEvent && holdEventRead) {
                eventReadRequested.release();
                await eventReadReleased.promise;
                eventReadChanged = true;
            }
            const addedPacking: NormalizedPermissionOwnContributionPageContract['records'][number] = {
                context: {title: 'Workshop packing', ownerName: null, mayOpen: false},
                content: {kind: 'packing-assignment', item: {itemTitle: 'Bring the equipment checklist',
                    itemDescription: 'Pack the clips separately.\nCheck the tags on the large crates.\nBring the spare clipboard.\nUse the south entrance.'}},
            };
            const related = search === 'cords' ? saved.slice(0, 1) : searched ? [] : byEvent && eventReadChanged ? [addedPacking, ...saved] : saved;
            const includeArchived = query.get('archived') === 'include';
            const remaining = cursor ? [later] : searched ? [] : includeArchived ? [...other, archive] : other;
            const candidates = [
                {type: 'packing' as const, records: cursor ? [] : related, linked: true},
                ...((byEvent || selectedType === 'event') && !searched ? [{type: 'event' as const, records: [schedule[1]!], linked: true}] : []),
                ...((byEvent || selectedType === 'finance') && !searched ? [{type: 'finance' as const, records: [share, invoice], linked: true}] : []),
                ...remaining.map(record => ({type: record.content.kind === 'activity-assignment' ? 'activity' as const : 'packing' as const,
                    records: [record], linked: byEvent && record === namedAssignment})),
            ];
            const admitted = candidates.filter(candidate => candidate.records.length && (!selectedType || candidate.type === selectedType));
            const named = byEvent ? admitted.filter(candidate => candidate.linked) : [];
            const fallback = byEvent ? admitted.filter(candidate => !candidate.linked) : admitted;
            if (cursor) { pageRequested.release(); await pageReleased.promise; }
            const timed = query.get('time') === 'timed';
            const untimed = query.get('time') === 'untimed';
            const dated = schedule.filter(({content}) => {
                const type = content.kind === 'event-registration' ? 'event' : 'activity';
                const hasTime = content.kind === 'activity-assignment' && (content.startTime || content.endTime);
                return (!selectedType || type === selectedType) && (!timed || hasTime) && (!untimed || !hasTime);
            });
            const unscheduled = grouped || timed ? [] : [
                {type: 'packing' as const, title: unscheduledPacking.context.title, records: [unscheduledPacking]},
                {type: 'drivers' as const, title: unscheduledDrivers.context.title, records: [unscheduledDrivers]},
                {type: 'finance' as const, title: pool.name, records: [share, invoice]},
                ...(includeArchived ? [{type: 'packing' as const, title: archive.context.title, records: [archive]}] : []),
            ].filter(group => !selectedType || group.type === selectedType);
            const projection: NormalizedPermissionOwnContributionPageContract = {
                scope: 'own-current-sources', records: grouped ? [...named, ...fallback].flatMap(candidate => candidate.records)
                    : [...dated, ...unscheduled.flatMap(group => group.records)],
                nextCursor: grouped && !byEvent && !cursor && !searched && (!selectedType || selectedType === 'packing') ? savedContinuation : null,
                groups: grouped ? [...named, ...fallback].map(candidate => ({title: candidate.type === 'finance' ? pool.name : candidate.records[0]!.context.title,
                    type: candidate.type, count: candidate.records.length})) : undefined,
                sections: byEvent ? [
                    ...(named.length ? [{title: 'Winter planning', startDate: '2026-11-28', count: named.length}] : []),
                    ...(fallback.length ? [{count: fallback.length}] : []),
                ] : undefined,
                unscheduledGroups: unscheduled.length ? unscheduled.map(group => ({title: group.title, type: group.type, count: group.records.length})) : undefined,
            };
            await route.fulfill({json: projection, headers: {'X-Surveyor-Context': session.context!}});
        }

        /** Make the surrounding short cards differ in height from the two-row saved entity. */
        function packingRecord(title: string, itemTitle: string): NormalizedPermissionOwnContributionPageContract['records'][number] {
            return {context: {title, ownerName: null, mayOpen: false},
                content: {kind: 'packing-assignment', item: {itemTitle, itemDescription: null}}};
        }
    });
});

for (const width of [1024, 320] as const) {
    test(`German navigation disclosures fit and remain above shared feedback at ${width}px`, async ({page}, info) => {
        await page.setViewportSize({width, height: 900});
        const profile = {id: '11111111-1111-4111-8111-111111111111',
            name: 'Maximilian Langnamiger Teilnehmer mit einem ausführlichen Profilnamen'};
        const session: Session = {...startupSession('de'), kind: 'account', activeProfile: profile, profiles: [profile],
            context: 'german-navigation-context-1234567890', csrfToken: 'german-navigation-csrf-1234567890'};
        const delivery = await startupDocument(page, '/', {session,
            landing: {quickCreate: 'packing'}, pageNotice: {kind: 'info', messageKey: 'auth.accountRequired'}});
        await page.goto(delivery.url);
        await waitForFrontendHydration(page);
        await expandStartupNavigation(page);
        await expect(page.locator('main [data-frontend-notices] .frontend-notification')).toBeVisible();

        // Exercise every actual header disclosure with translated labels. Hit
        // testing catches a usable-looking menu hidden underneath sticky feedback.
        const disclosures = await page.locator('header details').all();
        for (let index = 0; index < disclosures.length; index++) {
            const disclosure = disclosures[index]!;
            await disclosure.locator('summary').click();
            const menu = disclosure.locator('.dropdown-menu');
            await expect(menu).toBeVisible();
            const geometry = await menu.evaluate(function inspectNavigationMenu(element) {
                const bounds = element.getBoundingClientRect();
                return {left: bounds.left, right: bounds.right, width: bounds.width,
                    clientWidth: element.clientWidth, scrollWidth: element.scrollWidth,
                    documentWidth: document.documentElement.scrollWidth, viewport: window.innerWidth};
            });
            expect(geometry.left).toBeGreaterThanOrEqual(0);
            expect(geometry.right).toBeLessThanOrEqual(width);
            expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth + 1);
            expect(geometry.documentWidth).toBeLessThanOrEqual(width + 1);
            const item = menu.locator('.dropdown-item').first();
            await item.click({trial: true});
            expect(await item.evaluate(function itemReceivesPointer(element) {
                const bounds = element.getBoundingClientRect();
                return element.contains(document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2));
            })).toBe(true);
            if (captureStateScreenshots) await page.screenshot({path: info.outputPath('german-disclosure-' + index + '.png'),
                animations: 'disabled'});
            await disclosure.press('Escape');
            await expect(disclosure).not.toHaveAttribute('open');
        }
        if (width === 1024) {

            // A short desktop viewport must retain keyboard access to the final
            // action by scrolling the menu itself, with no document movement.
            await page.setViewportSize({width, height: 180});
            const disclosure = disclosures[disclosures.length - 1]!;
            const origin = await page.evaluate(() => window.scrollY);
            await disclosure.locator('summary').press('ArrowUp');
            const menu = disclosure.locator('.dropdown-menu');
            const item = menu.locator('.dropdown-item').last();
            await expect(item).toBeFocused();
            const itemBounds = (await item.boundingBox())!;
            const menuBounds = (await menu.boundingBox())!;
            expect(itemBounds.y).toBeGreaterThanOrEqual(menuBounds.y);
            expect(itemBounds.y + itemBounds.height).toBeLessThanOrEqual(menuBounds.y + menuBounds.height);
            expect(await menu.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
            expect(await page.evaluate(() => window.scrollY)).toBe(origin);
        }
        expect(delivery.observed.commands).toBe(0);
    });
}

for (const width of [1280, 390]) {
    test(`long read diagnostics retain a separate responsive retry action at ${width}px`, async ({page}, info) => {
        await page.setViewportSize({width, height: 900});
        const help: HelpPageDataContract = {locale: 'de', title: 'Lange Rückmeldung',
            content: '<h2>Weiterhin lesbarer Inhalt</h2>', currentDoc: 'fixture.md', docsList: [], docsGroups: [], toc: []};
        const delivery = await startupDocument(page, '/help', {session: startupSession('de'), help});
        const diagnostic = 'Die angeforderten Informationen konnten wegen einer vorübergehenden Unterbrechung nicht geladen werden. '.repeat(6);
        await page.route('**/api/v1/help*', async function failHelpRead(route) {

            // A future server's safe plain-text detail crosses the real decoding
            // boundary and makes wrapping independent of today's catalog length.
            await route.fulfill({status: 503, contentType: 'application/problem+json', body: JSON.stringify({
                    type: 'urn:surveyor:problem:future-read-failure', title: 'Read unavailable', status: 503,
                    detail: diagnostic, requestId: 'responsive-feedback-fixture', code: 'FUTURE_READ_FAILURE',
                    messageKey: 'future.readFailure', params: {},
                })});
        });
        await page.goto(delivery.url);
        await waitForFrontendHydration(page);
        await page.locator('main').getByRole('button', {name: 'Aktualisieren', exact: true}).click();
        const notice = page.locator('main .status-notice.alert-danger');
        await expect(notice.locator('[data-read-issue]')).toHaveText(diagnostic.trim());
        const body = (await notice.locator('.frontend-notice-body').boundingBox())!;
        const action = notice.locator('.frontend-notice-actions .btn');
        const button = (await action.boundingBox())!;
        const bounds = (await notice.boundingBox())!;
        expect(button.x).toBeGreaterThanOrEqual(bounds.x);
        expect(button.x + button.width).toBeLessThanOrEqual(bounds.x + bounds.width);
        if (width < 576) {
            expect(button.y).toBeGreaterThanOrEqual(body.y + body.height);
            expect(Math.abs(button.width - body.width)).toBeLessThan(1);
        } else {
            expect(button.x).toBeGreaterThan(body.x + body.width);
            expect(Math.abs(button.x + button.width - bounds.x - bounds.width + 17)).toBeLessThan(2);
        }
        expect(await notice.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
        await action.click({trial: true});
        if (captureStateScreenshots) await page.screenshot({path: info.outputPath('long-responsive-read-diagnostic.png'), fullPage: true, animations: 'disabled'});
        expect(delivery.observed.commands).toBe(0);
    });
}

for (const {kind, width} of [{kind: 'anonymous', width: 390}, {kind: 'account', width: 1280}, {kind: 'guest', width: 390}] as const) {
    test(`Home preserves the public landing and separates Overview for ${kind} at ${width}px`, async ({page}, info) => {
        await page.setViewportSize({width, height: 900});
        const profile = {id: '11111111-1111-4111-8111-111111111111', name: 'Landing fixture'};
        const session: Session = kind === 'anonymous' ? startupSession()
            : {...startupSession(), kind, activeProfile: profile, profiles: [profile],
                context: 'landing-route-context-1234567890', csrfToken: 'landing-route-csrf-1234567890'};
        const delivery = await startupDocument(page, '/', {session, landing: {quickCreate: 'packing'}});
        const overviewReads: string[] = [];
        await page.route('**/api/v1/overview?*', deliverOverview);
        await page.goto(delivery.url);
        await waitForFrontendHydration(page);
        const landing = page.locator('main > section');
        await expect(landing.getByRole('heading', {level: 1, name: 'Surveyor', exact: true})).toBeVisible();
        await expect(landing.locator('h2')).toHaveCount(7);
        await expect(page.locator('[data-collection]')).toHaveCount(0);
        expect(overviewReads).toEqual([]);
        const origin = await page.evaluate(() => performance.timeOrigin);
        const brand = page.locator('header a.navbar-brand');

        // The mobile navbar deliberately starts closed; inspect its fixed
        // destination now, then expose and activate that same link below.
        const home = page.locator('header a.nav-link[href="/"]');
        await expect(brand).toHaveAttribute('href', '/');
        await expect(home).toHaveAttribute('href', '/');
        if (kind !== 'anonymous') await expect(landing.locator('a.btn-primary')).toHaveAttribute('href', '/users/dashboard');
        if (width < 576) {
            const bar = landing.locator('.frontend-action-row').first();
            const actions = await bar.locator(':scope > .btn').all();
            const row = (await bar.boundingBox())!;
            const first = (await actions[0]!.boundingBox())!;
            const second = (await actions[1]!.boundingBox())!;
            expect(Math.abs(first.width - row.width)).toBeLessThan(1);
            expect(Math.abs(second.width - row.width)).toBeLessThan(1);
            expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
        }
        if (captureStateScreenshots) await page.screenshot({path: info.outputPath('restored-public-landing.png'), fullPage: true, animations: 'disabled'});

        await expandStartupNavigation(page);
        await page.locator('header').getByRole('button', {name: 'Overview', exact: true}).click();
        const overview = page.locator('header').getByRole('link', {name: 'Your overview', exact: true});
        await expect(overview).toHaveAttribute('href', '/users/dashboard');
        await overview.click();
        if (kind === 'anonymous') {
            await expect(page).toHaveURL(/\/users\/login\?next=/u);
            expect(new URL(page.url()).searchParams.get('next')).toBe('/users/dashboard');
            await expect(page.locator('main #username')).toBeVisible();
            if (width < 576) {
                const form = page.locator('main form').filter({has: page.locator('#username')});
                const submit = (await form.getByRole('button', {name: 'Login', exact: true}).boundingBox())!;
                expect(submit.width).toBeGreaterThan((await form.boundingBox())!.width * .85);
            }
            await expect(page.locator('.js-overview-region')).toHaveCount(0);
            expect(overviewReads).toEqual([]);
            if (captureStateScreenshots) await page.screenshot({path: info.outputPath('anonymous-dashboard-login.png'), fullPage: true, animations: 'disabled'});
        } else {
            await expect(page).toHaveURL(/\/users\/dashboard$/u);
            await expect(page.locator('main h1')).toHaveText('Welcome, Landing fixture!');
            await expect(page.locator('[data-collection="owner"][data-region="main"]')).toBeVisible();
            await expect.poll(() => overviewReads.length).toBeGreaterThan(0);
        }
        await expandStartupNavigation(page);
        await home.click();
        await expect(page).toHaveURL(/\/$/u);
        await expect(page.locator('main h1')).toHaveText('Surveyor');
        await expect(page.locator('main h2')).toHaveCount(7);
        await expandStartupNavigation(page);
        await page.locator('header').getByRole('button', {name: 'Overview', exact: true}).click();
        await page.locator('header').getByRole('link', {name: 'Your overview', exact: true}).click();
        await expect(page).toHaveURL(kind === 'anonymous'
            ? /\/users\/login\?next=/u
            : /\/users\/dashboard$/u);
        if (kind === 'anonymous') expect(new URL(page.url()).searchParams.get('next')).toBe('/users/dashboard');
        await brand.click();
        await expect(page).toHaveURL(/\/$/u);
        await expect(page.locator('main h1')).toHaveText('Surveyor');
        expect(await page.evaluate(() => performance.timeOrigin)).toBe(origin);
        expect(delivery.observed.documents).toBe(1);

        /** Empty public-shaped projections let the real region owners settle.
         * They are never requested by the initial public Landing component. */
        async function deliverOverview(route: Route): Promise<void> {
            if (route.request().method() !== 'GET') return route.fallback();
            overviewReads.push(route.request().url());
            const query = new URL(route.request().url()).searchParams;
            const data: OverviewRegionContract = {
                collection: query.get('collection') as OverviewCollection, region: query.get('region') as OverviewRegion,
                q: '', type: 'all', availableTypes: [], page: 1, childPage: 1, eventId: null, pageSize: 12,
                totalEntities: 0, hiddenEntities: 0, regionEntities: 0, matchingEntities: 0, totalCards: 0,
                totalChildren: 0, hasPrevious: false, hasNext: false, parent: null, items: [],
            };
            await route.fulfill({status: 200, contentType: 'application/json',
                headers: session.context ? {'X-Surveyor-Context': session.context} : {}, body: JSON.stringify(data)});
        }
    });
}

test.describe('page-shaped initial loading', function pageShapedInitialLoading() {

    // Hold the real entry module pending while the independent startup monitor
    // keeps SSR visible. Disabled JavaScript intentionally hides interactive
    // content, so it cannot provide the approved loading presentation boundary.
    // These public fixtures own browser layout, not backend admission.
    const resourceId = '22222222-2222-4222-8222-222222222222';

    // All sixteen route/variant mappings remain in the cheap actual-metadata
    // LoadingSkeleton fixture. Browser work owns these six distinct CSS classes.
    const pages = [
        {name: 'Overview', path: '/users/dashboard', variant: 'overview', width: 1280},
        {name: 'Event administration', path: '/event/' + resourceId + '/admin', variant: 'event-admin', width: 1280},
        {name: 'Packing detail', path: '/packing/' + resourceId, variant: 'list-detail', columns: 6, width: 390},
        {name: 'Activity detail', path: '/activity/' + resourceId, variant: 'activity', columns: 7, width: 390},
        {name: 'Packing creation', path: '/packing/create', variant: 'packing-create', columns: 4, width: 390},
        {name: 'Login', path: '/users/login', variant: 'login', width: 390},
    ];

    for (const sample of pages) {
        const width = sample.width;
        test(`${sample.name} skeleton follows its page layout at ${width}px`, async function inspectInitialPageShape({page}, info) {
            await page.setViewportSize({width, height: 900});
            const delivery = await startupDocument(page, sample.path, {session: startupSession()});
            const entry = await failStartupModule(page, /\/app\/assets\/entry-client-[^/]+\.js(?:\?|$)/u);
            try {
                await page.goto(delivery.url, {waitUntil: 'commit'});
                await entry.started;
                const loading = page.locator('[data-frontend-initial-loading]');
                await expect(loading).toHaveAttribute('data-loading-skeleton', sample.variant);
                await expect(loading).toBeVisible();
                await expect(loading.locator('[role="status"]')).toHaveCount(1);
                await expect(loading.locator('.frontend-skeleton-animated')).toHaveCount(1);
                await expect(loading.locator('.frontend-skeleton-page-header')).toHaveCount(1);
                await expect(page.locator('main input, main select, main textarea, main form')).toHaveCount(0);

                // Column geometry must follow the actual module. Packing and
                // Drivers retain every column on phones rather than hiding data.
                if (sample.columns) {
                    const table = loading.locator('.frontend-skeleton-table-grid').first();
                    await expect(table).toHaveAttribute('data-skeleton-columns', String(sample.columns));
                    const cells = table.locator('.frontend-skeleton-table-heading > .frontend-skeleton-bar');
                    await expect(cells).toHaveCount(sample.columns);
                    for (const cell of await cells.all()) {
                        expect(await cell.evaluate(element => getComputedStyle(element).display)).not.toBe('none');
                    }
                    if (width === 390) {
                        expect(await table.locator('..').evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
                    }
                }

                const geometry = await loading.evaluate(function inspectSkeletonGeometry(element) {
                    const bounds = element.getBoundingClientRect();
                    return {width: bounds.width, height: bounds.height, viewport: window.innerWidth,
                        document: document.documentElement.scrollWidth,
                        columns: Array.from(element.querySelectorAll('[data-skeleton-columns]'), function columnGeometry(grid) {
                            return {columns: grid.getAttribute('data-skeleton-columns'), width: grid.getBoundingClientRect().width};
                        })};
                });
                    expect(geometry.width).toBeGreaterThan(width * .9);
                    expect(geometry.height).toBeGreaterThan(150);
                    expect(geometry.document).toBeLessThanOrEqual(geometry.viewport + 1);
                    const heading = await loading.locator('.frontend-skeleton-page-header > .frontend-skeleton-heading').boundingBox();
                    expect(Math.abs(heading!.x + heading!.width / 2 - width / 2)).toBeLessThan(1);
                    if (['list-detail', 'activity', 'survey', 'event', 'event-admin'].includes(sample.variant)) {
                        const header = await loading.locator('.frontend-skeleton-page-header').boundingBox();
                        expect(header!.height - heading!.height).toBeGreaterThanOrEqual(32);
                    }
                    if (sample.variant === 'overview' && width === 1280) {
                        const animation = loading.locator('.frontend-skeleton-animated');
                        expect(await animation.evaluate(element => getComputedStyle(element).animationName)).toBe('frontend-skeleton-pulse');
                        await page.emulateMedia({reducedMotion: 'reduce'});
                        expect(await animation.evaluate(element => getComputedStyle(element).animationName)).toBe('none');
                        await page.emulateMedia({reducedMotion: 'no-preference'});
                    }
                    await info.attach('initial-shape-geometry', {body: JSON.stringify(geometry, null, 2), contentType: 'application/json'});
                    const screenshot = info.outputPath('initial-page-shape.png');
                    if (captureStateScreenshots) await page.screenshot({path: screenshot, fullPage: true, animations: 'disabled'});
                    if (captureStateScreenshots) await info.attach('initial-page-shape', {path: screenshot, contentType: 'image/png'});
                    expect(delivery.observed.commands).toBe(0);
                } finally { entry.restore(); }
            });
    }
});

for (const width of [390] as const) {
    test(`sticky notifications reserve and release page space at ${width}px`, async ({page}, testInfo) => {
        await page.setViewportSize({width, height: 900});
        const content = Array.from({length: 40}, () => '<p>Readable saved page content.</p>').join('');
        const delivery = await startupDocument(page, '/help?doc=fixture', {
            session: startupSession(), pageNotice: {kind: 'info', messageKey: 'auth.accountRequired'},
            help: {locale: 'en', title: 'Notification layout fixture', currentDoc: 'fixture.md',
                content, docsList: [], docsGroups: [], toc: []},
        });
        await page.goto(delivery.url);
        await waitForFrontendHydration(page);
        const host = page.locator('main > .frontend-notice-region');
        const notice = host.locator('.frontend-notification');
        const body = page.locator('main > section');
        await expect(notice).toBeVisible();
        const occupied = (await host.boundingBox())!;
        const initialBody = (await body.boundingBox())!;
        expect(occupied.height).toBeGreaterThan(30);
        expect(initialBody.y).toBeGreaterThanOrEqual(occupied.y + occupied.height - 1);
        if (captureStateScreenshots) await page.screenshot({path: testInfo.outputPath('notification-reserved-space.png'), animations: 'disabled'});

        // The same natural-flow host sticks after its original position has left
        // the viewport. It must not need a second fixed copy or a spacer timer.
        await page.evaluate(() => window.scrollTo(0, 450));
        expect(Math.abs((await host.boundingBox())!.y)).toBeLessThan(1);
        await page.evaluate(() => window.scrollTo(0, 0));
        await notice.locator('button.btn-close').click();
        await expect(notice).toHaveCount(0);
        await expect.poll(async () => (await host.boundingBox())!.height).toBe(0);
        const releasedBody = (await body.boundingBox())!;
        expect(initialBody.y - releasedBody.y).toBeGreaterThanOrEqual(occupied.height - 1);
        if (captureStateScreenshots) await page.screenshot({path: testInfo.outputPath('notification-released-space.png'), animations: 'disabled'});
    });
}

for (const {width, linked} of [{width: 1280, linked: false}, {width: 1024, linked: true}, {width: 390, linked: false}, {width: 390, linked: true}] as const) {
    test(`entity headings remain centered with embedded actions at ${width}px (linked: ${linked})`, async ({page}, testInfo) => {
        await page.setViewportSize({width, height: 900});
        const id = '22222222-2222-4222-8222-222222222222';
        const profile = {id: '11111111-1111-4111-8111-111111111111', name: 'Header fixture'};
        const session: Session = {...startupSession(), kind: 'account', activeProfile: profile, profiles: [profile],
            context: 'heading-browser-context-1234567890', csrfToken: 'heading-browser-csrf-1234567890'};
        const delivery = await startupDocument(page, '/packing/' + id, {session, pageEntry: {kind: 'render'}});
        const list: PackingListViewContract = {
            entityType: 'packing', id, title: 'E2E Core Packing List', description: null,
            headerUrl: null, headerVersion: null, orderToken: '"fixture-order"',
            currentEventId: linked ? profile.id : null, currentEventUrl: linked ? '/event/' + profile.id : null,
            archived: false, inheritedArchived: false,
            capabilities: {editTitle: false, editDescription: false, selfAssign: false,
                addItem: false, reorder: false, manageSettings: true},
            counters: {participants: 0, open: 0, empty: 0}, items: [],
        };

        // Replace read delivery only. This exercises the actual built entry,
        // shared header, refresh state and feature adoption without a server.
        const refreshed = readGate();
        const refreshStarted = readGate();
        let holdRefresh = false;
        await page.route('**/api/v1/packing-lists/' + id, async route => {
            if (holdRefresh) { refreshStarted.release(); await refreshed.promise; }
            await route.fulfill({status: 200, contentType: 'application/json', headers: {
                    'X-Surveyor-Context': session.context!, ETag: '"header-fixture"'}, body: JSON.stringify(list)});
        });
        const entry = !linked ? await failStartupModule(page, /\/app\/assets\/entry-client-[^/]+\.js(?:\?|$)/u) : undefined;
        await page.goto(delivery.url, {waitUntil: entry ? 'commit' : 'load'});
        if (entry) {
            try {
                await entry.started;
                await expectInitialHeadingSkeleton(page, width);
                if (captureStateScreenshots) await page.screenshot({path: testInfo.outputPath('entity-initial-skeleton.png'), animations: 'disabled'});
            } finally { entry.restore(); }
        }
        await waitForFrontendHydration(page);
        const title = page.locator('main .card-header h1');
        await expect(title).toHaveText(list.title);
        await expect(page.locator('[data-frontend-initial-loading]')).toHaveCount(0);
        const header = page.locator('main > section > .card-header');

        // The actual Packing heading must paint its bundled glyph at each
        // layout width, rather than merely carrying a nonempty CSS class.
        await expectLocalIconReady(page, header.locator('.bi-bag-check'));
        const bounds = (await header.boundingBox())!;
        const heading = (await title.boundingBox())!;
        expect(Math.abs(heading.x + heading.width / 2 - bounds.x - bounds.width / 2)).toBeLessThan(1);

        // Desktop actions share the heading; phone navigation and each
        // complete action use independent ordinary rows.
        if (width >= 768) {
            const lineHeight = await title.evaluate(element => Number.parseFloat(getComputedStyle(element).lineHeight));
            expect(heading.height).toBeLessThanOrEqual(lineHeight + 1);
            for (const control of await header.locator('a,button').all()) {
                const action = (await control.boundingBox())!;
                expect(Math.abs(action.y + action.height / 2 - heading.y - heading.height / 2)).toBeLessThan(1);
            }
        } else {
            if (linked) expect((await header.getByRole('link', {name: 'Go to event', exact: true}).boundingBox())!.width)
                .toBeGreaterThanOrEqual(heading.width - 1);
            const settings = (await header.getByRole('button', {name: 'Entity settings', exact: true}).boundingBox())!;
            const refresh = header.getByRole('button', {name: 'Refresh', exact: true});
            await expectPhoneRefresh(refresh, heading.width, 'Refresh');
            expect(settings.width).toBeGreaterThanOrEqual(heading.width - 1);
            expect((await refresh.boundingBox())!.y).toBeGreaterThanOrEqual(settings.y + settings.height);
        }
        for (const button of await header.locator('button').all()) {
            await expect(button).toBeVisible();
            expect(await button.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        if (captureStateScreenshots) await page.screenshot({path: testInfo.outputPath('centered-entity-header.png'), animations: 'disabled'});
        if (width === 1280) {
            const refresh = header.getByRole('button', {name: 'Refresh', exact: true});
            const original = await refresh.elementHandle();
            try {
                holdRefresh = true;
                await refresh.click();
                await refreshStarted.promise;
                await expect(refresh).toBeDisabled();
                expect(await original!.evaluate(node => node.isConnected)).toBe(true);
                refreshed.release();
                await expect(refresh).toBeEnabled();
                await expect(refresh).toBeFocused();
                expect(await original!.evaluate(node => node === document.querySelector('main .frontend-page-heading-actions button[aria-label="Refresh"]'))).toBe(true);
            } finally { refreshed.release(); await original!.dispose(); }
        }
    });
}

for (const {locale, width, admin} of [{locale: 'en', width: 1280, admin: false}, {locale: 'de', width: 1280, admin: true}, {locale: 'de', width: 390, admin: true}] as const) {
    test(`headers without settings preserve approved balanced centering for ${admin ? 'administration' : 'ordinary view'} at ${width}px in ${locale}`, async ({page}, info) => {
        await page.setViewportSize({width, height: 900});
        const {delivery, event} = await startupEventDocument(page, locale, admin, 'Shared regional meeting', false);
        await page.goto(delivery.url);
        await waitForFrontendHydration(page);
        const header = page.locator('main > section > .card-header');
        const title = header.locator('h1');
        await expect(title).toContainText(event.title);
        await expect(header.getByRole('button', {
            name: locale === 'en' ? 'Entity settings' : 'Entitätseinstellungen', exact: true,
        })).toHaveCount(0);
        const refreshName = locale === 'en' ? 'Refresh' : 'Aktualisieren';
        const refresh = header.getByRole('button', {name: refreshName, exact: true});
        await expect(refresh).toBeVisible();
        const bounds = (await header.boundingBox())!;
        const heading = (await title.boundingBox())!;
        const action = (await refresh.boundingBox())!;
        if (width >= 768) {
            expect(Math.abs(action.y + action.height / 2 - heading.y - heading.height / 2)).toBeLessThan(1);
            expect(heading.x + heading.width).toBeLessThanOrEqual(action.x);

            // Unequal intrinsic side tracks leave room for the translated Refresh control.
            // Require visual balance to within half the shared gap between title and action.
            const gap = await header.locator('.frontend-page-heading').evaluate(element => Number.parseFloat(getComputedStyle(element).columnGap));
            expect(Math.abs(heading.x + heading.width / 2 - bounds.x - bounds.width / 2)).toBeLessThan(Math.min(gap / 2, 8));
        } else {
            expect(action.y).toBeGreaterThanOrEqual(heading.y + heading.height);
            await expectPhoneRefresh(refresh, bounds.width - 34, refreshName);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        if (captureStateScreenshots) await page.screenshot({path: info.outputPath('balanced-header-without-settings.png'), animations: 'disabled'});
    });
}

for (const {locale, width} of [{locale: 'en', width: 1280}, {locale: 'de', width: 1024}, {locale: 'de', width: 320}] as const) {
    test(`long Event administration title retains every independent action at ${width}px in ${locale}`, async ({page}, info) => {
        await page.setViewportSize({width, height: 900});
        const text = locale === 'en' ? 'A shared regional planning meeting with several groups and a complete programme'
            : 'Gemeinsames regionales Planungstreffen mit mehreren Gruppen und einem vollständigen Programm';
        const {delivery, event} = await startupEventDocument(page, locale, true, text);
        await page.goto(delivery.url);
        await waitForFrontendHydration(page);
        const header = page.locator('main > section > .card-header');
        const title = header.locator('h1');
        await expect(title).toContainText(event.title);
        const bounds = (await header.boundingBox())!;
        const heading = (await title.boundingBox())!;
        const settingsName = locale === 'en' ? 'Entity settings' : 'Entitätseinstellungen';
        const refreshName = locale === 'en' ? 'Refresh' : 'Aktualisieren';
        for (const name of [settingsName, refreshName]) {
            const control = header.getByRole('button', {name, exact: true});
            await expect(control).toBeVisible();
            const action = (await control.boundingBox())!;
            expect(action.x).toBeGreaterThanOrEqual(bounds.x);
            expect(action.x + action.width).toBeLessThanOrEqual(bounds.x + bounds.width);
            expect(action.y).toBeGreaterThanOrEqual(bounds.y);
            expect(action.y + action.height).toBeLessThanOrEqual(bounds.y + bounds.height);
            if (width >= 768) {
                expect(heading.x + heading.width).toBeLessThanOrEqual(action.x + 1);
                expect(Math.abs(action.y + action.height / 2 - heading.y - heading.height / 2)).toBeLessThan(1);
            } else {
                expect(action.y).toBeGreaterThanOrEqual(heading.y + heading.height);
                expect(action.width).toBeGreaterThanOrEqual(heading.width - 1);
            }
            expect(await control.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
        }
        if (width < 768) {
            const settings = (await header.getByRole('button', {name: settingsName, exact: true}).boundingBox())!;
            const refresh = header.getByRole('button', {name: refreshName, exact: true});
            await expectPhoneRefresh(refresh, heading.width, refreshName);
            expect((await refresh.boundingBox())!.y).toBeGreaterThanOrEqual(settings.y + settings.height);
        }
        const textInside = await title.evaluate(element => {
            const range = document.createRange();
            range.selectNodeContents(element);
            const bounds = element.getBoundingClientRect();
            return [...range.getClientRects()].every(rect => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1);
        });
        expect(textInside).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        if (captureStateScreenshots) await page.screenshot({path: info.outputPath('event-admin-long-title.png'), animations: 'disabled'});
    });
}

for (const {locale, width} of [{locale: 'en', width: 1280}, {locale: 'de', width: 390}, {locale: 'de', width: 320}] as const) {
    test(`Event registration keeps native choice columns and contained labels at ${width}px in ${locale}`, async ({page}, info) => {
        await page.setViewportSize({width, height: 900});
        const {delivery, event} = await startupEventDocument(page, locale, false);
        event.participationActions = {organizer: false, editAcceptedDates: false, removeRegistration: false,
            saveOwnRegistration: true, cancelOwnRegistration: false};
        await page.goto(delivery.url);
        await waitForFrontendHydration(page);
        const grids = page.locator('main .frontend-choice-grid');
        await expect(grids).toHaveCount(3);
        await expect(grids.first().locator('input[type="checkbox"]')).toHaveCount(4);
        if (width === 390) {

            // Native meal words fit at the normal phone width. Unequal
            // intrinsic tracks must not split Vegetarian/Vegetarisch.
            for (const label of await grids.first().locator('label').all()) {
                const lineCount = await label.evaluate(element => {
                    const range = document.createRange();
                    range.selectNodeContents(element);
                    return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size;
                });
                expect(lineCount).toBe(1);
            }
        }
        const columns = width < 768 ? 3 : 4;
        for (const grid of await grids.all()) {
            const geometry = await grid.evaluate(element => {
                const bounds = element.getBoundingClientRect();
                const labels = [...element.querySelectorAll('label')].flatMap(label => {
                    const range = document.createRange();
                    range.selectNodeContents(label);
                    return [...range.getClientRects()].map(rect => ({left: rect.left, right: rect.right}));
                });
                return {left: bounds.left, right: bounds.right,
                    columns: getComputedStyle(element).gridTemplateColumns.split(/\s+/u).length,
                    rows: [...element.children].map(choice => choice.getBoundingClientRect().top),
                    controls: [...element.querySelectorAll('input')].map(input => {
                        const rect = input.getBoundingClientRect();
                        return {left: rect.left, right: rect.right};
                    }), labels};
            });
            expect(geometry.columns).toBe(columns);
            for (const rect of [...geometry.labels, ...geometry.controls]) {
                expect(rect.left).toBeGreaterThanOrEqual(geometry.left - 1);
                expect(rect.right).toBeLessThanOrEqual(geometry.right + 1);
            }
            for (const top of geometry.rows.slice(0, columns)) expect(Math.abs(top - geometry.rows[0]!)).toBeLessThan(1);
            if (geometry.rows.length > columns) expect(geometry.rows[columns]!).toBeGreaterThan(geometry.rows[0]!);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        if (captureStateScreenshots) await page.screenshot({path: info.outputPath('event-registration-choice-grid.png'), animations: 'disabled'});
    });
}

test('lazy navigation shows header progress without inserting a line above the current page', async ({page}) => {
    const delivery = await startupDocument(page, '/help?doc=fixture', {
        session: startupSession(), help: {locale: 'en', title: 'Retained source page', currentDoc: 'fixture.md',
            content: '<p>Readable source content.</p>', docsList: [], docsGroups: [], toc: []},
    });
    await page.goto(delivery.url);
    await waitForFrontendHydration(page);
    const entry = await failStartupModule(page, /\/app\/assets\/PackingCreatePage-[^/]+\.js(?:\?|$)/u);
    try {
        const source = page.locator('main > section');
        const before = (await source.boundingBox())!;
        await page.getByRole('button', {name: 'New', exact: true}).click();
        await page.locator('header a[href="/packing/create"]').click();
        await entry.started;
        await expect(page.locator('header .frontend-navigation-indicator .spinner-border')).toBeVisible();
        await expect(page.locator('main .frontend-navigation-loading')).toHaveAttribute('role', 'status');
        await expect(page.locator('main .frontend-navigation-loading')).toBeVisible();
        await expect(page.locator('main [data-loading-skeleton]')).toHaveCount(0);
        await expect(source.locator('h1')).toHaveText('Retained source page');
        expect((await source.boundingBox())!.y).toBe(before.y);
        entry.restore();
        await expect(page).toHaveURL(/\/packing\/create$/u);
        await expect(page.locator('header .frontend-navigation-indicator .spinner-border')).toHaveCount(0);
        expect(delivery.observed.documents).toBe(1);
    } finally { entry.restore(); }
});

for (const {locale, width} of [{locale: 'en', width: 1280}, {locale: 'de', width: 390}, {locale: 'de', width: 767}, {locale: 'de', width: 768}] as const) {
    test(`profile roster shows a heading and action skeleton before hydration at ${width}px in ${locale}`, async ({page}, testInfo) => {
        await page.setViewportSize({width, height: 900});
        const profile = {id: '11111111-1111-4111-8111-111111111111', name: 'Profile fixture', isDefault: true};
        const session: Session = {...startupSession(locale), kind: 'account', activeProfile: profile, profiles: [profile],
            context: 'profile-heading-context-1234567890', csrfToken: 'profile-heading-csrf-1234567890'};
        const delivery = await startupDocument(page, '/users/profile/manage', {session, pageEntry: {kind: 'render'}});
        const profiles: ProfileManagementContract = {profiles: [profile], activeProfileId: profile.id};
        await page.route('**/api/v1/profiles', async route => {
            await route.fulfill({status: 200, contentType: 'application/json', headers: {
                    'X-Surveyor-Context': session.context!}, body: JSON.stringify(profiles)});
        });
        const entry = await failStartupModule(page, /\/app\/assets\/entry-client-[^/]+\.js(?:\?|$)/u);
        try {
            await page.goto(delivery.url, {waitUntil: 'commit'});
            await entry.started;
            const initialTop = await expectInitialHeadingSkeleton(page, width);
            if (captureStateScreenshots) await page.screenshot({path: testInfo.outputPath('profile-initial-skeleton.png'), animations: 'disabled'});
            entry.restore();
            await waitForFrontendHydration(page);
            const header = page.locator('main > section > .frontend-page-heading');
            await expect(header.getByRole('heading', {level: 1})).toBeVisible();
            await expect(page.locator('[data-frontend-initial-loading]')).toHaveCount(0);
            const label = locale === 'en' ? 'Refresh' : 'Aktualisieren';
            const refresh = header.getByRole('button', {name: label, exact: true});
            await expect(refresh).toBeVisible();
            const loaded = (await header.boundingBox())!;
            if (width < 768) await expectPhoneRefresh(refresh, loaded.width - 32, label);
            else {
                const heading = (await header.locator('h1').boundingBox())!;
                const action = (await refresh.boundingBox())!;
                expect(action.height).toBeLessThanOrEqual(32);
                expect(Math.abs(action.y + action.height / 2 - heading.y - heading.height / 2)).toBeLessThan(1);
            }
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
            if (captureStateScreenshots) await page.screenshot({path: testInfo.outputPath('profile-loaded-header.png'), animations: 'disabled'});

            // Desktop navigation stays expanded through hydration. Keep the page's top edge in place.
            if (width >= 992) expect(Math.abs(loaded.y - initialTop)).toBeLessThan(1);
        } finally { entry.restore(); }
    });
}

for (const {locale, width, family} of [{locale: 'en', width: 1280, family: 'drivers'}, {locale: 'en', width: 390, family: 'packing'}, {locale: 'de', width: 1280, family: 'event'}, {locale: 'de', width: 390, family: 'activity'}] as const) {
    test(`${family} creation keeps permission settings compact and retains edits at ${width}px in ${locale}`, async ({page}, info) => {
        await page.setViewportSize({width, height: 900});
        const profile = {id: '11111111-1111-4111-8111-111111111111', name: 'Creation fixture'};
        const session: Session = {...startupSession(locale), kind: 'account', activeProfile: profile, profiles: [profile],
            context: 'creation-permissions-context-1234567890', csrfToken: 'creation-permissions-csrf-1234567890'};
        const pairs = ['description.read', 'resource.read', 'items.add', 'resource.title.edit', 'resource.archive.manage', 'resource.export']
            .map(capability => ({capability, responsibility: 'use' as const, label: capability, help: ''}));
        const definitions: NormalizedPermissionCreationContextContract = {resourceType: family, completeness: 'complete',
            optionalPairs: [], mandatoryPairs: [], unresolved: [], pairs: pairs.map(pair => ({...pair, editable: true})),
            policies: (['participant', 'guest'] as const).map(audience => ({target: {kind: 'audience', audience},
                cells: pairs.map(({capability, responsibility}) => ({capability, responsibility, value: 'inherit'}))}))};
        const delivery = await startupDocument(page, `/${family}/create?locale=${locale}`, {session,
            pageEntry: {kind: 'render'}, [`${family}CreateContext`]: definitions});
        await page.goto(delivery.url);
        await waitForFrontendHydration(page);
        const settings = page.locator('[data-creation-permissions]');
        if (family === 'event') {

            // Exercise the real browser's native flag collection. Happy DOM
            // does not exclude descendants of a disabled fieldset in FormData;
            // this built-control case verifies that boundary without a polyfill.
            const flag = page.locator('input[name="allowDietComment"]');
            const form = page.locator('#eventForm');
            const original = await flag.isChecked();
            await flag.uncheck();
            expect(await form.evaluate(element => new FormData(element as HTMLFormElement).get('allowDietComment'))).toBeNull();
            await flag.check();
            expect(await form.evaluate(element => new FormData(element as HTMLFormElement).get('allowDietComment'))).toBe('on');
            await flag.evaluate(input => {input.closest('fieldset')!.disabled = true;});
            try {
                await expect(flag).toBeDisabled();
                expect(await flag.evaluate(input => (input as HTMLInputElement).disabled)).toBe(false);
                expect(await form.evaluate(element => new FormData(element as HTMLFormElement).get('allowDietComment'))).toBeNull();
            } finally { await flag.evaluate(input => {input.closest('fieldset')!.disabled = false;}); }
            await flag.setChecked(original);
        }
        const toggle = settings.locator('.accordion-header > button');
        const panel = settings.locator('[role="region"]');
        await expect(settings).toHaveCount(1);
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
        await expect(panel).toBeHidden();
        const compact = (await settings.boundingBox())!;
        expect(compact.height).toBeLessThan(90);
        expect(compact.x).toBeGreaterThanOrEqual(0);
        expect(compact.x + compact.width).toBeLessThanOrEqual(width);
        if (captureStateScreenshots) await page.screenshot({path: info.outputPath('creation-permissions-collapsed.png'), fullPage: true, animations: 'disabled'});

        // Exercise the built shared matrix, rather than a replacement
        // control: hiding it must preserve its audience and actual node.
        await toggle.click();
        await expect(panel).toBeVisible();
        expect((await settings.boundingBox())!.height).toBeGreaterThan(compact.height + 150);
        const audience = panel.locator('[data-creation-permission-audience]');
        await audience.selectOption('guest');
        const permission = panel.locator('[data-creation-capability="resource.read"][data-creation-responsibility="use"]');
        await expect(permission).toHaveCount(0);
        await panel.locator('[data-permission-action]').selectOption('resource.read');
        await permission.selectOption('allow');
        const original = await permission.elementHandle();
        try {
            await toggle.click();
            await expect(panel).toBeHidden();
            expect((await settings.boundingBox())!.height).toBe(compact.height);
            await toggle.click();
            await expect(audience).toHaveValue('guest');
            await expect(permission).toHaveValue('allow');
            expect(await original!.evaluate(node => node.isConnected)).toBe(true);
            await expect(panel.locator(':invalid')).toHaveCount(0);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
            expect(delivery.observed.commands).toBe(0);
        } finally { await original!.dispose(); }
    });
}

test('reviews and applies a received permission link in the shared app layout', async ({page}, info) => {
    await page.setViewportSize({width: 390, height: 900});
    const profile = {id: '11111111-1111-4111-8111-111111111111', name: 'Workshop helper'};
    const session: Session = {...startupSession(), kind: 'account', activeProfile: profile, profiles: [profile],
        context: 'receiver-browser-context-1234567890', csrfToken: 'receiver-browser-csrf-1234567890'};
    const delivery = await startupDocument(page, permissionLinkClaimPath, {session, pageEntry: {kind: 'render'}});
    const token = 'a'.repeat(64);
    const grant = {capability: 'resource.read', responsibility: 'use'} as const;
    const protectedDeny = {capability: 'description.read', responsibility: 'use'} as const;
    const receipt: NormalizedPermissionLinkClaimResultContract = {applied: [grant], protectedDenials: [protectedDeny]};
    const responses = {'X-Surveyor-Context': session.context!};
    const offered: NormalizedPermissionLinkClaimPreviewContract['selectedSettings'] = [
        {...grant, value: 'inherit'}, {...grant, responsibility: 'share', value: 'allow'}, {...protectedDeny, value: 'deny'},
    ];
    const firstApply = readGate();
    const finalReview = readGate();
    const reviewTokens: string[] = [];
    const commands: unknown[] = [];
    await page.route('**/api/v1' + permissionLinkClaimPath, deliverLink);

    try {
        await page.goto(`${delivery.url}#${token}`);
        await waitForFrontendHydration(page);
        const claim = page.locator('[data-permission-link-claim]');
        await expect(page.getByRole('main')).toHaveCount(1);
        await expect(page.getByRole('heading', {level: 1, name: 'Permission link'})).toBeVisible();
        const review = claim.getByRole('button', {name: 'Review permission link'});
        await expect(review).toHaveClass(/btn-primary/u);
        await expect(claim.getByRole('heading', {name: /Workshop helper/u})).toHaveCount(0);
        expect(delivery.html).not.toContain(token);
        if (captureStateScreenshots) await page.screenshot({path: info.outputPath('01-receiving-link.png'), animations: 'disabled'});

        await review.press('Enter');
        const heading = claim.getByRole('heading', {level: 2, name: 'Permissions offered to Workshop helper'});
        await expect(heading).toBeFocused();
        const form = claim.locator('form');
        const offeredRead = form.locator(':scope > .card [data-permission-action-summary="resource.read"]');
        await expect(offeredRead).toHaveCount(1);
        await expect(offeredRead).toContainText('Open this page');
        await expect(offeredRead.locator('dd')).toHaveText([
            'Will be allowed for this profile', 'Already allowed for this profile',
        ]);
        await expect(form.getByText(/existing personal denial stays in effect/u)).toBeVisible();
        const consequences = form.locator('[data-permission-consequence-review]');
        await expect(consequences.getByRole('heading', {name: 'Workshop packing'})).toBeVisible();
        await expect(consequences.getByRole('link')).toHaveCount(0);
        expect(await form.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
        const apply = claim.getByRole('button', {name: 'Apply to Workshop helper'});
        await expect(apply).toHaveClass(/btn-primary/u);
        expect(commands).toHaveLength(0);
        if (captureStateScreenshots) await page.screenshot({path: info.outputPath('02-review-offer.png'), fullPage: true, animations: 'disabled'});

        await apply.click();
        await expect(claim.getByRole('button', {name: 'Applying permissions'})).toBeDisabled();
        await expect.poll(() => commands).toEqual([{token, reviewToken: reviewTokens[0]}]);
        firstApply.release();
        const inspect = claim.getByRole('button', {name: 'Check the current link'});
        const acknowledge = claim.getByRole('button', {name: 'Finish reviewing this attempt'});
        await expect(inspect).toHaveClass(/btn-outline-light/u);
        await expect(acknowledge).toBeDisabled();
        await inspect.click();
        await expect(heading).toBeVisible();
        await expect(apply).toBeDisabled();
        await acknowledge.click();
        await expect(form).toHaveCount(0);
        expect(commands).toHaveLength(1);

        await review.click();
        await expect.poll(() => reviewTokens.length).toBe(3);
        const outside = page.getByRole('main');
        await outside.focus();
        finalReview.release();
        await expect(heading).toBeVisible();
        await expect(outside).toBeFocused();
        await apply.click();
        await expect(claim.getByRole('status')).toHaveText('The permission link was applied.');
        expect(commands).toEqual([{token, reviewToken: reviewTokens[0]}, {token, reviewToken: reviewTokens[2]}]);
        if (captureStateScreenshots) await page.screenshot({path: info.outputPath('03-link-applied.png'), animations: 'disabled'});
    } finally { firstApply.release(); finalReview.release(); }

    /** Simulate only the admitted offer, one lost response and the next confirmed explicit save. */
    async function deliverLink(route: Route): Promise<void> {
        const request = route.request();
        if (request.method() === 'POST') {
            expect(request.postDataJSON()).toEqual({token});
            const reviewToken = `"edit-${String(reviewTokens.length).repeat(43)}"`;
            reviewTokens.push(reviewToken);
            const preview: NormalizedPermissionLinkClaimPreviewContract = {receivingProfile: profile, selectedSettings: offered, reviewToken,
                consequences: {status: 'review', disclosure: 'limited', contributions: [], warnings: ['disclosure-limited'], accessChanges: [{
                    context: {title: 'Workshop packing', ownerName: null, mayOpen: false}, subjectName: profile.name,
                    pairs: [{pair: grant, before: {value: 'unavailable', attribution: 'limited'}, proposed: {value: 'allow', attribution: 'limited'}}],
                }]}};
            if (reviewTokens.length === 3) await finalReview.promise;
            await route.fulfill({json: preview, headers: responses});
            return;
        }
        if (request.method() !== 'PATCH') return route.fallback();
        commands.push(request.postDataJSON());
        if (commands.length === 1) {
            await firstApply.promise;
            await route.abort('failed');
        } else await route.fulfill({json: receipt, headers: responses});
    }
});

test('returns to the exact audience and action from the mobile draft summary', async ({page}, info) => {
    await page.setViewportSize({width: 390, height: 900});
    const {delivery, event, session} = await startupEventDocument(page, 'en', false, 'Workshop draft', false);
    event.preparedAccess = true;
    const access: NormalizedPermissionAccessEditorContract = {
        resource: {resourceType: 'event', resourceId: event.id},
        pairs: [{capability: 'resource.read', responsibility: 'use', label: 'Read', help: '', editable: true}],
        effective: [],
        policies: [
            {baseline: {target: {kind: 'audience', audience: 'everyone'}, exists: true, cells: [], editToken: '"edit-everyone"'},
                name: null, memberCount: null},
            {baseline: {target: {kind: 'audience', audience: 'profile'}, exists: true, cells: [], editToken: '"edit-signed-in"'},
                name: null, memberCount: null},
        ],
    };
    const writes: string[] = [];
    await page.route(`**/api/v1/access/event/${event.id}`, async route => {
        if (route.request().method() !== 'GET') {
            writes.push(route.request().method());
            return route.abort('failed');
        }
        await route.fulfill({json: access, headers: {'X-Surveyor-Context': session.context!}});
    });
    await page.goto(delivery.url);
    await waitForFrontendHydration(page);
    await page.getByRole('button', {name: 'Entity settings', exact: true}).click();
    const settings = page.getByRole('dialog', {name: 'Entity settings'});
    const recipients = settings.locator('[data-permission-recipient]');
    const action = settings.locator('[data-permission-action-fields="resource.read"]');
    const choice = action.getByRole('combobox', {name: 'Can they do this themselves?'});
    await recipients.selectOption({label: 'Everyone'});
    await choice.selectOption('allow');
    await recipients.selectOption({label: 'Anyone signed in'});
    await choice.selectOption('deny');

    const pending = settings.locator('[data-permission-pending-changes]');
    await pending.locator('summary').press('Enter');
    const everyone = pending.getByRole('button', {name: 'Edit “Open this page” for Everyone · Draft', exact: true});
    const signedIn = pending.getByRole('button', {name: 'Edit “Open this page” for Anyone signed in · Draft', exact: true});
    await expect(everyone).toHaveClass(/btn-outline-light/u);
    await expect(signedIn).toHaveClass(/btn-outline-light/u);
    await expect(pending.locator('[data-permission-action-summary="resource.read"] dd')).toHaveText(['Allowed', 'Deny']);
    expect(await pending.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    await signedIn.scrollIntoViewIfNeeded();
    if (captureStateScreenshots) await settings.screenshot({path: info.outputPath('mobile-draft-changes.png'), animations: 'disabled'});
    await everyone.press('Enter');
    await expect(recipients.locator('option:checked')).toHaveText('Everyone · Draft');
    await expect(choice).toHaveValue('allow');
    await expect(action).toBeFocused();
    await signedIn.press('Enter');
    await expect(recipients.locator('option:checked')).toHaveText('Anyone signed in · Draft');
    await expect(choice).toHaveValue('deny');
    await expect(action).toBeFocused();
    expect(writes).toEqual([]);
});

test('keeps Event Access person and member searches focused on the selected task', async ({page}, info) => {
    await page.setViewportSize({width: 390, height: 900});
    const {delivery, event, session} = await startupEventDocument(page, 'en', false, 'Workshop access', false);
    event.preparedAccess = true;
    const groupId = '33333333-3333-4333-8333-333333333333';
    const person = {profileId: '44444444-4444-4444-8444-444444444444', name: 'Field helper', username: 'helper', isGuest: false};
    const otherProfile = {profileId: '66666666-6666-4666-8666-666666666666', name: 'Field coordinator', username: person.username, isGuest: false};
    const member = {profileId: '55555555-5555-4555-8555-555555555555', name: 'Roster candidate', username: 'candidate', isGuest: false};
    const group: NormalizedPermissionGroupEditorContract = {groupId, name: 'Workshop helpers', members: [], cells: [],
        editToken: '"edit-group-editor"', policyEditToken: '"edit-group-rules"'};
    const personTarget = {kind: 'personal', profileId: person.profileId} as const;
    const personToken = '"edit-new-person-policy"';
    const access: NormalizedPermissionAccessEditorContract = {
        resource: {resourceType: 'event', resourceId: event.id},
        maintenance: {personalEntries: true, createGroup: false},
        pairs: [
            {capability: 'resource.read', responsibility: 'use', label: 'Read', help: '', editable: true},
            {capability: 'resource.read', responsibility: 'share', label: 'Read', help: '', editable: false},
            {capability: 'resource.read', responsibility: 'appoint', label: 'Read', help: '', editable: false},
            {capability: 'resource.read', responsibility: 'pass', label: 'Read', help: '', editable: false},
        ],
        effective: [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'resource.delete', responsibility: 'use', value: 'unavailable',
                attribution: {status: 'visible', sources: [{kind: 'personal'}]}},
        ],
        policies: [
            {baseline: {target: {kind: 'audience', audience: 'everyone'}, exists: true, cells: [], editToken: '"edit-everyone-rules"'},
                name: null, memberCount: null},
            {baseline: {target: {kind: 'group', groupId}, exists: true, cells: [], editToken: group.policyEditToken},
                name: group.name, memberCount: 0},
        ],
    };
    const accessPath = `/api/v1/access/event/${event.id}`;
    const searches: unknown[] = [];
    const selections: unknown[] = [];
    const reviews: unknown[] = [];
    const report: NormalizedPermissionChangeReviewContract = {reviewToken: '"edit-preview-access"', prospectiveGroupIds: [],
        status: 'review', disclosure: 'complete', accessChanges: [], contributions: [], warnings: []};
    const releasePersonal = readGate();
    const releaseLinks = readGate();
    const releaseLinkCreate = readGate();
    const createdLink: NormalizedPermissionLinkViewContract = {id: '77777777-7777-4777-8777-777777777777',
        pairs: [{capability: 'resource.read', responsibility: 'use'}], remainingUses: 1, expiresAt: null,
        revoked: false, editToken: '"edit-now-created"'};
    const createdLinkRequests: unknown[] = [];
    let linkReads = 0;
    let linkSaved = false;
    const responseHeaders = {'X-Surveyor-Context': session.context!};
    await page.route(`**${accessPath}**`, deliverAccess);

    try {
        await page.goto(delivery.url);
        await waitForFrontendHydration(page);
        await page.getByRole('button', {name: 'Entity settings', exact: true}).click();
        const drawer = page.getByRole('dialog', {name: 'Entity settings'});
        const policies = drawer.locator('[data-permission-recipient]');
        const search = drawer.locator('[data-permission-search]');
        await expect(policies).toBeVisible();
        await expect(search).toHaveCount(0);
        expect(searches).toEqual([]);
        expect(selections).toEqual([]);

        const audienceGuide = drawer.locator('[data-permission-audience-guide]');
        await expect(audienceGuide).toContainText('Includes every visitor');
        await expect(audienceGuide.getByRole('listitem')).toHaveText([
            'Everyone', 'Anyone signed in', 'Signed in as a guest or Signed in with an account', 'Registered participants',
        ]);
        const action = drawer.locator('fieldset[data-permission-action-fields="resource.read"]');
        await expect(action).toHaveCount(1);
        await expect(action.locator('legend')).toHaveText('Open this page');
        const management = action.locator('[data-permission-management]');
        const managementToggle = management.locator('summary');
        await expect(management).toHaveJSProperty('open', false);
        await managementToggle.press('Enter');
        await expect(management).toHaveJSProperty('open', true);
        await expect(management.locator('[data-permission-rule]')).toHaveCount(3);
        await managementToggle.press('Enter');
        await expect(management).toHaveJSProperty('open', false);
        await expect(drawer.locator('[data-permission-draft-continuity]')).toContainText('Your choices stay in this draft');
        expect(await audienceGuide.evaluate(guide => guide.scrollWidth <= guide.clientWidth)).toBe(true);
        const ownAccess = drawer.locator('[data-permission-viewer-result]');
        const ownAccessSummary = ownAccess.locator('summary');
        await ownAccessSummary.press('Enter');
        await expect(ownAccess.getByRole('combobox')).toHaveCount(0);
        await expect(ownAccess.locator('[data-permission-action-summary]')).toHaveCount(2);
        const ownOpenPage = ownAccess.locator('[data-permission-action-summary="resource.read"]');
        await expect(ownOpenPage).toBeVisible();
        await expect(ownOpenPage.locator('dd')).toHaveText('Allowed');
        const ownResult = ownAccess.locator('[data-permission-action-summary="resource.delete"] dd');
        await expect(ownResult).toBeVisible();
        await expect(ownResult).toHaveText(/Denied by a saved setting\s*Set for this person/u);
        expect(await ownAccess.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
        await ownResult.scrollIntoViewIfNeeded();
        if (captureStateScreenshots) await drawer.screenshot({path: info.outputPath('event-access-own-check-mobile.png'), animations: 'disabled'});
        await ownAccessSummary.press('Enter');
        await expect(ownResult).toBeHidden();
        await expect(ownOpenPage).toBeHidden();

        const accessTasks = drawer.getByRole('tablist', {name: 'Access tasks', exact: true});
        const linksTab = accessTasks.getByRole('tab', {name: 'Permission links', exact: true});
        await accessTasks.getByRole('tab', {name: 'Audiences', exact: true}).focus();
        await page.keyboard.press('End');
        await expect(linksTab).toBeFocused();
        expect(linkReads).toBe(0);
        await linksTab.press('Enter');
        const links = drawer.getByRole('tabpanel', {name: 'Permission links', exact: true});
        await expect.poll(() => linkReads).toBe(1);
        const close = drawer.getByRole('button', {name: 'Close', exact: true});
        const footer = drawer.locator('.modal-footer');
        await expect(close.first()).toBeDisabled();
        await expect(close.last()).toBeDisabled();
        await expect(accessTasks.getByRole('tab', {name: 'People', exact: true})).toBeDisabled();
        await expect(links).toBeFocused();
        releaseLinks.release();
        await expect(links.getByRole('heading', {name: 'Permission links', exact: true})).toBeVisible();
        const createLink = links.getByRole('button', {name: 'Create link', exact: true});
        await expect(createLink).toBeVisible();
        await expect(close.first()).toBeEnabled();
        await expect(policies).toBeHidden();
        if (captureStateScreenshots) await drawer.screenshot({path: info.outputPath('event-access-permission-links-mobile.png'),
            animations: 'disabled'});
        await createLink.press('Enter');
        const linkTask = links.locator('[data-link-task]');
        await expect(page.getByRole('dialog')).toHaveCount(1);
        await expect(linkTask.getByRole('heading', {name: 'Create link', exact: true})).toBeFocused();
        await expect(linkTask.getByRole('heading', {name: 'Offered permissions', exact: true})).toBeVisible();
        const linkSave = footer.getByRole('button', {name: 'Create link', exact: true});
        const addLinkPermission = linkTask.getByRole('button', {name: 'Add permission', exact: true});
        const offerRole = linkTask.getByRole('checkbox', {name: 'Do it themselves', exact: true});
        const budget = linkTask.locator('input[name="remainingUses"]');
        await expect(linkSave).toBeDisabled();
        await expect(linkTask.locator('[data-link-draft-continuity]')).toContainText('Added choices stay in this draft');
        await expect(offerRole).toBeChecked();
        await addLinkPermission.click();
        await expect(linkTask.getByRole('heading', {name: 'Open this page', exact: true})).toBeVisible();
        await expect(offerRole).toBeVisible();
        await expect(linkTask.getByText('Selected permissions: 1', {exact: true})).toBeVisible();
        await budget.fill('3');
        const keepDraft = footer.getByRole('button', {name: 'Keep draft and go back', exact: true});
        const discardDraft = footer.getByRole('button', {name: 'Discard draft', exact: true});
        await expect(keepDraft).toBeVisible();
        await expect(discardDraft).toBeVisible();
        const keepBox = await keepDraft.boundingBox();
        const discardBox = await discardDraft.boundingBox();
        expect(keepBox).not.toBeNull();
        expect(discardBox).not.toBeNull();
        expect(keepBox!.y).toEqual(discardBox!.y);
        if (captureStateScreenshots) await drawer.screenshot({path: info.outputPath('event-access-keep-or-discard-mobile.png'), animations: 'disabled'});
        await keepDraft.click();
        const resumeLink = links.getByRole('button', {name: 'Create link Draft', exact: true});
        await expect(resumeLink).toBeFocused();
        await resumeLink.press('Enter');
        await expect(budget).toHaveValue('3');
        await expect(linkTask.getByText('Selected permissions: 1', {exact: true})).toBeVisible();
        await discardDraft.click();
        await expect(linkTask).toBeHidden();
        await expect(createLink).toBeFocused();
        await createLink.press('Enter');
        await expect(budget).toHaveValue('1');
        await expect(linkTask.getByText('Selected permissions: 0', {exact: true})).toBeVisible();
        await addLinkPermission.click();
        expect(createdLinkRequests).toEqual([]);
        if (captureStateScreenshots) await drawer.screenshot({path: info.outputPath('event-access-create-permission-link-mobile.png'),
            animations: 'disabled'});
        await linkSave.click();
        await expect.poll(() => createdLinkRequests).toEqual([{pairs: createdLink.pairs, remainingUses: 1, expiresAt: null}]);
        await expect(close.first()).toBeDisabled();
        await expect(footer.locator('[data-link-close-task]')).toBeDisabled();
        await page.keyboard.press('Escape');
        await expect(linkTask).toBeVisible();
        releaseLinkCreate.release();
        await expect(linkTask).toBeHidden();
        await expect(createLink).toBeFocused();
        const savedOffer = links.locator('[data-link-row]');
        await expect(savedOffer).toContainText('Open this page');
        await expect(savedOffer.getByRole('button', {name: 'Copy link', exact: true})).toBeVisible();
        await expect(savedOffer.getByRole('button', {name: 'Edit link settings', exact: true})).toBeVisible();
        if (captureStateScreenshots) await drawer.screenshot({path: info.outputPath('event-access-saved-permission-link-mobile.png'),
            animations: 'disabled'});
        const editLink = savedOffer.getByRole('button', {name: 'Edit link settings', exact: true});
        await editLink.press('Enter');
        await budget.fill('3');
        const discontinueLink = linkTask.getByRole('button', {name: 'Discontinue link', exact: true});
        await discontinueLink.click();
        await expect(page.getByRole('dialog')).toHaveCount(1);
        await expect(linkTask.getByRole('heading', {name: 'Discontinue link', exact: true})).toBeVisible();
        const cancelLinkTask = footer.getByRole('button', {name: 'Cancel', exact: true});
        await expect(cancelLinkTask).toBeFocused();
        if (captureStateScreenshots) await drawer.screenshot({path: info.outputPath('event-access-discontinue-permission-link-mobile.png'),
            animations: 'disabled'});
        await cancelLinkTask.press('Enter');
        await expect(discontinueLink).toBeFocused();
        await expect(budget).toHaveValue('3');
        await budget.fill('1');
        await cancelLinkTask.click();
        await expect(editLink).toBeFocused();

        // The native disclosure focuses the real field and the in-flight suggestions leave it editable.
        await drawer.getByRole('tab', {name: 'People', exact: true}).click();
        await drawer.locator('[data-permission-open-person]').press('Enter');
        await expect(search).toBeFocused();
        await search.fill('Field');
        await expect(drawer.getByText('Looking for people…', {exact: true})).toBeVisible();
        await expect(search).toBeEditable();
        await expect(search).toBeFocused();
        releasePersonal.release();
        const chosenPerson = drawer.locator(`[data-permission-candidate="${person.profileId}"]`);
        await expect(drawer.locator(`[data-permission-candidate="${otherProfile.profileId}"]`)).toContainText(otherProfile.name);
        await expect(chosenPerson).toContainText(person.name);
        await search.press('Enter');
        await expect(chosenPerson).toBeVisible();
        expect(selections).toEqual([]);
        if (captureStateScreenshots) await drawer.screenshot({path: info.outputPath('event-access-add-person-mobile.png'),
            animations: 'disabled'});
        await chosenPerson.press('Enter');
        await expect(policies.locator('option:checked')).toContainText(person.name);
        await expect(policies).toBeFocused();
        await expect(search).toHaveCount(0);

        // The selected Group alone loads its permitted roster. Adding a member opens a fresh focused picker.
        await drawer.getByRole('tab', {name: 'Groups', exact: true}).click();
        await policies.selectOption({label: group.name});
        await drawer.getByRole('button', {name: 'Edit group', exact: true}).click();
        const roster = drawer.locator('[data-permission-group]');
        const groupName = roster.getByRole('textbox', {name: /^Name(?: \*)?$/u});
        await expect(groupName).toHaveAttribute('required', '');
        await expect(groupName).toBeFocused();
        await expect(search).toHaveCount(0);
        await roster.getByRole('button', {name: 'Add member', exact: true}).press('Enter');
        await expect(search).toBeFocused();
        await search.fill('Roster');
        await drawer.locator(`[data-permission-candidate="${member.profileId}"]`).click();
        await expect(roster).toContainText(member.name);
        await expect(roster.getByRole('button', {name: 'Add member', exact: true})).toBeFocused();
        await expect(search).toHaveCount(0);
        expect(await drawer.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
        if (captureStateScreenshots) await drawer.screenshot({path: info.outputPath('event-access-group-member-mobile.png'),
            animations: 'disabled'});

        // The footer remains reachable independently of scroll, and Back restores the same staged choices.
        const reviewAction = footer.locator('[data-permission-review-request]');
        const footerTop = await footer.evaluate(element => element.getBoundingClientRect().top);
        await drawer.locator('.modal-body').evaluate(element => { element.scrollTop = element.scrollHeight; });
        expect(await footer.evaluate(element => element.getBoundingClientRect().top)).toBe(footerTop);
        await reviewAction.click();
        const review = drawer.getByRole('region', {name: 'Review changes', exact: true});
        await expect(review).toBeFocused();
        await expect(footer.locator('[data-permission-review-confirm]')).toBeVisible();
        await expect(roster).toBeHidden();
        await footer.getByRole('button', {name: 'Back to changes', exact: true}).press('Enter');
        await expect(review).toHaveCount(0);
        const pendingChanges = drawer.locator('[data-permission-pending-changes]');
        await expect(pendingChanges.locator('summary')).toBeFocused();
        await expect(pendingChanges).toContainText(person.name);
        await expect(pendingChanges).toContainText('Group members changed');
        await expect(roster).toContainText(member.name);
        if (captureStateScreenshots) await drawer.screenshot({path: info.outputPath('event-access-pending-mobile.png'), animations: 'disabled'});
        const pendingPerson = pendingChanges.getByRole('button', {name: `Open settings for ${person.name} · Draft`, exact: true});
        await expect(pendingPerson).toHaveClass(/\bbtn-outline-light\b/u);
        await pendingPerson.press('Enter');
        await expect(policies).toBeFocused();
        await expect(policies.locator('option').filter({hasText: person.name})).toHaveCount(1);

        expect(searches).toEqual([
            {kind: 'candidates', purpose: {kind: 'personalAdd'}, query: 'Field'},
            {kind: 'candidates', purpose: {kind: 'group', groupId, changes: []}, query: 'Roster'},
        ]);
        expect(selections).toEqual([{kind: 'policy', target: personTarget}, {kind: 'group', groupId}]);
        expect(reviews).toEqual([{
            policies: [{profileId: person.profileId, entry: 'add', editToken: personToken, changes: []}],
            groups: [{operation: 'update', groupId, editToken: group.editToken, members: [member.profileId]}],
        }]);
    } finally { releaseLinks.release(); releaseLinkCreate.release(); releasePersonal.release(); }

    /** Supply the scoped Access reads, previews, and exact held Link create. */
    async function deliverAccess(route: Route): Promise<void> {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        if (path === accessPath + '/links' && request.method() === 'GET') {
            linkReads++;
            await releaseLinks.promise;
            await route.fulfill({json: {links: linkSaved ? [createdLink] : [], manageableCount: Number(linkSaved),
                insufficientAccessCount: 0}, headers: responseHeaders});
            return;
        }
        if (path === accessPath + '/links' && request.method() === 'POST') {
            createdLinkRequests.push(request.postDataJSON());
            await releaseLinkCreate.promise;
            linkSaved = true;
            await route.fulfill({json: createdLink, headers: responseHeaders});
            return;
        }
        if (path !== accessPath) return route.fallback();
        if (request.method() === 'POST') {
            const body = request.postDataJSON();
            if (body.kind !== 'candidates') {
                reviews.push(body);
                await route.fulfill({json: report, headers: responseHeaders});
                return;
            }
            searches.push(body);
            if (body.purpose.kind === 'personalAdd') await releasePersonal.promise;
            await route.fulfill({json: body.purpose.kind === 'group' ? [member] : [otherProfile, person], headers: responseHeaders});
            return;
        }
        if (request.method() !== 'GET') return route.fallback();

        // The known target is carried in the selected read header so it never becomes a public URL filter.
        const selection = request.headers()['x-surveyor-access-selection'];
        if (!selection) {
            await route.fulfill({json: access, headers: responseHeaders});
            return;
        }
        const selected = JSON.parse(selection);
        selections.push(selected);
        const result = selected.kind === 'group' ? group
            : {target: personTarget, exists: false, cells: [], editToken: personToken};
        await route.fulfill({json: result, headers: responseHeaders});
    }
});

test('reduced motion suppresses the actual pending picker spinner inside its portal dialog', async ({page}) => {
    const profile = {id: '11111111-1111-4111-8111-111111111111', name: 'Motion fixture'};
    const session: Session = {...startupSession(), kind: 'account', activeProfile: profile, profiles: [profile],
        context: 'motion-browser-context-1234567890', csrfToken: 'motion-browser-csrf-1234567890'};
    const option: EventPickerOptionContract = {
        id: '22222222-2222-4222-8222-222222222222', title: 'Selectable fixture event', description: null,
        startDate: '2026-10-23', endDate: '2026-10-24', archived: false, deadlinePassed: false,
    };
    const delivery = await startupDocument(page, '/packing/create', {session,
        pageEntry: {kind: 'render'}, packingCreateContext: {resourceType: 'packing', completeness: 'complete',
            policies: [], pairs: [], optionalPairs: [], mandatoryPairs: [], unresolved: []}});
    const received = readGate();
    const held = readGate();
    const completed = readGate();
    const pattern = '**/api/v1/packing-lists/events?*';
    await page.route(pattern, deliverOptions);

    // Keep the real built AppDialog, ActionButton, provider and query owners.
    // Only synthetic read delivery is held; this client layer has no backend.
    async function deliverOptions(route: Route): Promise<void> {
        const next = new URL(route.request().url()).searchParams.has('cursor');
        try {
            if (next) { received.release(); await held.promise; }
            await route.fulfill({status: 200, contentType: 'application/json',
                headers: {'X-Surveyor-Context': session.context!},
                body: JSON.stringify({items: [option], selected: null, nextCursor: next ? null : 'motion-next'})});
        } finally { if (next) completed.release(); }
    }

    try {
        await page.goto(delivery.url);
        await waitForFrontendHydration(page);
        await page.locator('#create-event-button').click();
        const dialog = page.getByRole('dialog');
        const next = dialog.getByRole('button', {name: 'Next page', exact: true});
        await expect(next).toBeEnabled();
        await page.emulateMedia({reducedMotion: 'reduce'});
        await next.click();
        await received.promise;
        await expect(next).toBeDisabled();
        await expect(next).toHaveAttribute('aria-busy', 'true');
        const spinner = next.locator('.spinner-border');
        await expect(spinner).toBeVisible();
        expect(await spinner.evaluate(element => element.closest('.frontend-app') === null)).toBe(true);
        expect(await spinner.evaluate(element => getComputedStyle(element).animationName)).toBe('none');
        held.release();
        await completed.promise;
        await expect(dialog.getByRole('button', {name: 'Previous page', exact: true})).toBeEnabled();
        expect(delivery.observed.commands).toBe(0);
    } finally {
        held.release();
        await page.unroute(pattern, deliverOptions);
    }
});

test('initial startup retains editable static Help search and recovers only after one accepted discard confirmation', async ({page}) => {
    const help: HelpPageDataContract = {locale: 'en', title: 'Synthetic Help',
        content: '<h2 id="task">Synthetic task</h2>', currentDoc: 'fixture.md', docsList: [], docsGroups: [], toc: []};
    const delivery = await startupDocument(page, '/help', {session: startupSession(), help});
    const module = await failStartupModule(page, /\/app\/assets\/HelpPage-[^/]+\.js(?:\?|$)/u);
    const dialogs: string[] = [];
    let accept = false;
    page.on('dialog', answerRecovery);

    async function answerRecovery(dialog: Dialog): Promise<void> {
        dialogs.push(dialog.type());
        if (accept) await dialog.accept();
        else await dialog.dismiss();
    }

    try {
        await page.goto(delivery.url, {waitUntil: 'commit'});
        await module.started;
        const search = page.getByRole('searchbox');
        const original = await search.elementHandle();
        await search.fill('Retained startup search');
        module.fail();
        const recovery = page.locator('#surveyor-frontend-startup-recovery');
        await expect(recovery).toBeVisible();
        await settleBrowserRendering(page);
        expect(delivery.observed.documents).toBe(1);
        expect(delivery.observed.commands).toBe(0);
        await expect(search).toHaveValue('Retained startup search');
        expect(await original!.evaluate(node => node === document.getElementById('frontend-help-search'))).toBe(true);
        await expect(page.locator('#surveyor-frontend')).not.toHaveAttribute('data-frontend-hydrated', 'true');

        await recovery.getByRole('button', {name: 'Refresh page', exact: true}).click();
        expect(dialogs).toEqual(['confirm']);
        await expect(search).toHaveValue('Retained startup search');
        expect(await original!.evaluate(node => node === document.getElementById('frontend-help-search'))).toBe(true);
        expect(delivery.observed.documents).toBe(1);

        // Restoring a chunk does not retry a form. Only a separate accepted
        // recovery replaces this document, and beforeunload must not ask twice.
        module.restore();
        accept = true;
        await recovery.getByRole('button', {name: 'Refresh page', exact: true}).click();
        await waitForFrontendHydration(page);
        expect(dialogs).toEqual(['confirm', 'confirm']);
        expect(delivery.observed.documents).toBe(2);
        expect(delivery.observed.commands).toBe(0);
        await expect(search).toHaveValue('');

        // The shell now owns one permanent SSR/client notice below navigation.
        // Successful guarded reload hides that same presentation; it does not
        // remove/recreate the notice or introduce another recovery control.
        await expect(recovery).toBeHidden();
        await expect(page.locator('#surveyor-frontend')).toHaveAttribute('data-frontend-hydrated', 'true');
        await expect(page.locator('#surveyor-frontend-javascript-required')).toHaveCount(1);
        await expect(page.locator('[data-frontend-startup-reload]')).toHaveCount(1);
        await original!.dispose();
    } finally { module.restore(); page.off('dialog', answerRecovery); }
});

test('initial startup reloads a pristine dynamic route once and permits deliberate recovery from its stored marker', async ({page}) => {
    const delivery = await startupDocument(page, '/users/dashboard', {session: startupSession()});
    const module = await failStartupModule(page, /\/app\/assets\/OverviewPage-[^/]+\.js(?:\?|$)/u);
    try {
        await page.goto(delivery.url, {waitUntil: 'commit'});
        await module.started;
        await expect(page.locator('[data-frontend-initial-loading]')).toBeVisible();
        await expect(page.locator('main form, main input')).toHaveCount(0);
        module.fail();
        const recovery = page.locator('#surveyor-frontend-startup-recovery');
        await expect.poll(() => delivery.observed.documents).toBe(2);
        await expect(recovery).toBeVisible();
        await settleBrowserRendering(page);
        expect(delivery.observed.documents).toBe(2);
        expect(delivery.observed.commands).toBe(0);
        await expect(page.locator('#surveyor-frontend')).not.toHaveAttribute('data-frontend-hydrated', 'true');

        // The second failed document has the automatic attempt marker. A user
        // action can still recover it after delivery returns, without any prompt.
        const dialogs: string[] = [];
        page.on('dialog', recordUnexpectedDialog);
        async function recordUnexpectedDialog(dialog: Dialog): Promise<void> {
            dialogs.push(dialog.type());
            await dialog.dismiss();
        }
        module.restore();
        await recovery.getByRole('button', {name: 'Refresh page', exact: true}).click();
        await waitForFrontendHydration(page);
        expect(dialogs).toEqual([]);
        expect(delivery.observed.documents).toBe(3);
        expect(delivery.observed.commands).toBe(0);
        page.off('dialog', recordUnexpectedDialog);
    } finally { module.restore(); }
});

test('initial startup never automatically reopens token issuance and permits deliberate recovery', async ({page}) => {
    const delivery = await startupDocument(page, '/users/profile/migrate/request', {
        session: startupSession(), profileWorkflow: {kind: 'token', token: 'synthetic-private-transfer-token'},
    });
    const module = await failStartupModule(page, /\/app\/assets\/ProfileWorkflowPage-[^/]+\.js(?:\?|$)/u);
    try {
        await page.goto(delivery.url, {waitUntil: 'commit'});
        await module.started;
        module.fail();
        const recovery = page.locator('#surveyor-frontend-startup-recovery');
        await expect(recovery).toBeVisible();
        await settleBrowserRendering(page);
        expect(delivery.observed.documents).toBe(1);
        expect(delivery.observed.commands).toBe(0);
        await expect(page.locator('#surveyor-frontend')).not.toHaveAttribute('data-frontend-hydrated', 'true');

        // This real URL issues a replacement token on document GET. The fixture
        // counts navigation only; it does not claim backend token persistence.
        // Deliberate recovery still follows that native document boundary once.
        module.restore();
        await recovery.getByRole('button', {name: 'Refresh page', exact: true}).click();
        await waitForFrontendHydration(page);
        expect(delivery.observed.documents).toBe(2);
        expect(delivery.observed.commands).toBe(0);
    } finally { module.restore(); }
});

test('a hydrated Packing denial retains its static document through a detected release', async ({page}) => {
    const session = startupSession();
    const delivery = await startupDocument(page,
        '/packing/22222222-2222-4222-8222-222222222222', {session, packingError: 'packing.notFound'});
    await page.goto(delivery.url);
    await waitForFrontendHydration(page);
    const denial = page.locator('main').getByText('packing not found', {exact: true});
    await expect(denial).toBeVisible();
    await expect(page.locator('[data-frontend-initial-loading]')).toHaveCount(0);

    // Change only the ordinary session read's deployment projection. The actual
    // browser context observes that release after a mounted denial has retired
    // bootstrap; this exercises the lifecycle an unmounted route test cannot.
    await page.route('**/api/v1/session', async function deliverReplacementSession(route): Promise<void> {
        await route.fulfill({status: 200, contentType: 'application/json', headers: session.context === null ? {} : {
                'X-Surveyor-Context': session.context}, body: JSON.stringify({...session,
                deployment: {...session.deployment, buildId: 'mounted-denial-replacement'}})});
    });
    await page.evaluate(function resumeSession(): void { window.dispatchEvent(new Event('focus')); });
    const recovery = page.locator('#surveyor-frontend').getByRole('button', {name: 'Refresh page', exact: true});
    await expect(recovery).toBeVisible();
    await settleBrowserRendering(page);
    expect(delivery.observed.documents).toBe(1);
    await expect(denial).toBeVisible();

    // Static classification leaves deliberate document recovery available.
    // This remains isolated client evidence and makes no persistence claim.
    await recovery.click();
    await waitForFrontendHydration(page);
    await expect(denial).toBeVisible();
    expect(delivery.observed.documents).toBe(2);
});

test('initial startup offers deliberate recovery without looping when attempt storage is inaccessible', async ({page}) => {
    await page.addInitScript(function denyStartupStorage(): void {
        Object.defineProperty(window, 'sessionStorage', {configurable: true,
            get: function unavailableAttemptStorage(): never { throw new Error('Fixture storage access denied'); }});
    });
    const delivery = await startupDocument(page, '/users/login', {session: startupSession()});
    const module = await failStartupModule(page, /\/app\/assets\/IdentityPage-[^/]+\.js(?:\?|$)/u);
    try {
        await page.goto(delivery.url, {waitUntil: 'commit'});
        await module.started;
        module.fail();
        const recovery = page.locator('#surveyor-frontend-startup-recovery');
        await expect(recovery).toBeVisible();
        await settleBrowserRendering(page);
        expect(delivery.observed.documents).toBe(1);
        expect(delivery.observed.commands).toBe(0);
        module.restore();
        await recovery.getByRole('button', {name: 'Refresh page', exact: true}).click();
        await waitForFrontendHydration(page);
        expect(delivery.observed.documents).toBe(2);
        expect(delivery.observed.commands).toBe(0);
    } finally { module.restore(); }
});

test('initial startup exposes localized recovery before context creation when the Help validator fails', async ({page}) => {
    const session = startupSession('de');
    const help: HelpPageDataContract = {locale: 'de', title: 'Synthetische Hilfe',
        content: '<h2 id="task">Synthetische Aufgabe</h2>', currentDoc: 'fixture.md', docsList: [], docsGroups: [], toc: []};
    const delivery = await startupDocument(page, '/help', {session, help});
    const module = await failStartupModule(page, /\/app\/assets\/validateHelpPageData-[^/]+\.js(?:\?|$)/u);
    const dialogs: string[] = [];
    page.on('dialog', acceptValidatorRecovery);
    async function acceptValidatorRecovery(dialog: Dialog): Promise<void> {
        dialogs.push(dialog.type());
        await dialog.accept();
    }
    try {
        await page.goto(delivery.url, {waitUntil: 'commit'});
        await module.started;
        const search = page.getByRole('searchbox');
        await search.fill('Behaltene Suchanfrage');
        module.fail();
        const recovery = page.locator('#surveyor-frontend-startup-recovery');
        await expect(recovery).toContainText('Diese Seite konnte nicht vollständig geladen werden.');
        await expectStartupNoticeBelowHeader(page);
        await expect(recovery.getByRole('button', {name: 'Seite neu laden', exact: true})).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('lang', 'de');
        await expect(search).toHaveValue('Behaltene Suchanfrage');
        expect(delivery.observed.documents).toBe(1);
        expect(delivery.observed.commands).toBe(0);
        module.restore();
        await recovery.getByRole('button').click();
        await waitForFrontendHydration(page);
        expect(dialogs).toEqual(['confirm']);
        expect(delivery.observed.documents).toBe(2);
        expect(delivery.observed.commands).toBe(0);
        await expect(search).toHaveValue('');
    } finally { module.restore(); page.off('dialog', acceptValidatorRecovery); }
});

test('initial startup never exposes inactive creation controls when its bootstrap validator fails', async ({page}) => {
    const packingCreateContext: NormalizedPermissionCreationContextContract = {resourceType: 'packing', completeness: 'complete',
        policies: [], pairs: [], optionalPairs: [], mandatoryPairs: [], unresolved: []};
    const delivery = await startupDocument(page, '/packing/create', {
        session: startupSession(), pageEntry: {kind: 'render'}, packingCreateContext});
    const module = await failStartupModule(page, /\/app\/assets\/validateNormalizedPermissionCreationContext-[^/]+\.js(?:\?|$)/u);
    try {
        await page.goto(delivery.url, {waitUntil: 'commit'});
        await module.started;
        await expect(page.locator('[data-frontend-initial-loading]')).toBeVisible();
        await expect(page.locator('main form, main input')).toHaveCount(0);
        module.fail();
        const recovery = page.locator('#surveyor-frontend-startup-recovery');
        await expect(recovery).toBeVisible();
        await expect(page.locator('#surveyor-frontend-javascript-required')).toContainText('Interactive features on this site require JavaScript.');
        await expect(page.locator('[data-frontend-initial-loading]')).toBeHidden();
        await settleBrowserRendering(page);
        expect(delivery.observed.documents).toBe(1);
        expect(delivery.observed.commands).toBe(0);
        await expect(page.locator('main form, main input')).toHaveCount(0);
        await expect(page.locator('#surveyor-frontend')).not.toHaveAttribute('data-frontend-hydrated', 'true');
    } finally { module.restore(); }
});

test('initial startup shows an independent notice when the module entry cannot load and offers safe Help navigation', async ({page}) => {
    const delivery = await startupDocument(page, '/users/login', {session: startupSession()});
    const module = await failStartupModule(page, /\/app\/assets\/entry-client-[^/]+\.js(?:\?|$)/u);
    try {
        await page.goto(delivery.url, {waitUntil: 'commit'});
        await module.started;
        await expect(page.locator('[data-frontend-initial-loading]')).toBeVisible();
        module.fail();
        const notice = page.locator('#surveyor-frontend-javascript-required');
        await expect(notice).toBeVisible();
        await expectStartupNoticeBelowHeader(page);
        await expect(notice).toContainText('Interactive features on this site require JavaScript.');
        await expect(notice.getByRole('link', {name: 'Help', exact: true})).toHaveAttribute('href', '/help?locale=en');
        await expect(notice.getByRole('button')).toHaveCount(0);
        await expect(page.locator('[data-frontend-initial-loading]')).toBeHidden();
        await expect(page.locator('main form, main input')).toHaveCount(0);
        await expect(page.locator('#frontend-locale')).toBeDisabled();
        await expect(page.locator('#frontend-navbar-main')).toBeVisible();
        await settleBrowserRendering(page);
        expect(delivery.observed.documents).toBe(1);
    } finally { module.restore(); }
});

test('initial startup ends loading with a notice when entry initialization never starts', async ({page}) => {
    await page.clock.install();
    const delivery = await startupDocument(page, '/users/login', {session: startupSession()});
    const module = await failStartupModule(page, /\/app\/assets\/entry-client-[^/]+\.js(?:\?|$)/u);
    try {
        await page.goto(delivery.url, {waitUntil: 'commit'});
        await module.started;
        await expect(page.locator('[data-frontend-initial-loading]')).toBeVisible();
        await page.clock.runFor(15_001);
        await expect(page.locator('#surveyor-frontend-javascript-required')).toBeVisible();
        await expectStartupNoticeBelowHeader(page);
        await expect(page.locator('[data-frontend-initial-loading]')).toBeHidden();
        expect(delivery.observed.documents).toBe(1);
        expect(delivery.observed.commands).toBe(0);

        // A late successful entry retires the same notice without a reload or
        // replacing its SSR node after the independent deadline already fired.
        const originalNotice = await page.locator('#surveyor-frontend-javascript-required').elementHandle();
        module.restore();
        await waitForFrontendHydration(page);
        await expect(page.locator('#surveyor-frontend-javascript-required')).toBeHidden();
        expect(await originalNotice!.evaluate(element => element === document.getElementById('surveyor-frontend-javascript-required'))).toBe(true);
        await originalNotice!.dispose();
    } finally { module.restore(); }
});

test('a blocked inline monitor keeps safe fallback below navigation until the real entry hydrates', async ({page}) => {
    const help: HelpPageDataContract = {locale: 'en', title: 'Synthetic Help',
        content: '<h2>Readable task</h2>', currentDoc: 'fixture.md', docsList: [], docsGroups: [], toc: []};

    // Only the response's script policy blocks the inline monitor. The actual
    // external entry and all later production modules retain their normal origin.
    const delivery = await startupDocument(page, '/help', {session: startupSession(), help},
        {'Content-Security-Policy': "script-src 'self'"});
    const module = await failStartupModule(page, /\/app\/assets\/entry-client-[^/]+\.js(?:\?|$)/u);
    const hydrationErrors: string[] = [];
    page.on('console', message => {if (/hydration|mismatch/iu.test(message.text())) hydrationErrors.push(message.text());});
    try {
        await page.goto(delivery.url, {waitUntil: 'commit'});
        await module.started;
        await expectStartupNoticeBelowHeader(page);
        await expect(page.locator('#surveyor-frontend')).not.toHaveAttribute('data-frontend-startup-observed');
        await expect(page.locator('[data-frontend-startup-reload]')).toBeHidden();
        await expect(page.locator('.frontend-refresh-button')).toBeHidden();
        const search = page.getByRole('searchbox');
        await search.fill('Retained while startup waits');
        const original = await search.elementHandle();
        module.restore();
        await waitForFrontendHydration(page);
        await expect(page.locator('#surveyor-frontend-javascript-required')).toBeHidden();
        await expect(search).toHaveValue('Retained while startup waits');
        expect(await original!.evaluate(element => element === document.getElementById('frontend-help-search'))).toBe(true);
        await original!.dispose();
        expect(hydrationErrors).toEqual([]);
        expect(delivery.observed.documents).toBe(1);
        expect(delivery.observed.commands).toBe(0);
    } finally { module.restore(); }
});

test('initial startup preserves real Help navigation and guarded GET search after partially mounted initialization fails', async ({page}) => {

    // The actual context.start reaches this browser API after Vue attached the
    // Help handlers. No production module/error/readiness state is substituted.
    await page.addInitScript(function failIdentityChannelConstruction(): void {
        Object.defineProperty(window, 'BroadcastChannel', {configurable: true,
            value: function unavailableIdentityChannel(): never { throw new Error('Controlled channel initialization failure'); }});
    });
    const help: HelpPageDataContract = {locale: 'en', title: 'Synthetic Help',
        content: '<h2 id="task">Readable task</h2><a href="/help?doc=second&amp;locale=en">Next Help topic</a>',
        currentDoc: 'fixture.md', docsList: [], docsGroups: [], toc: []};
    const delivery = await startupDocument(page, '/help', {session: startupSession(), help});
    await page.goto(delivery.url, {waitUntil: 'domcontentloaded'});
    await expect(page.locator('#surveyor-frontend-startup-recovery')).toBeVisible();
    await expect(page.locator('#surveyor-frontend')).not.toHaveAttribute('data-frontend-hydrated', 'true');
    await expect(page.locator('#frontend-locale')).toBeDisabled();
    await expect(page.locator('.help-content')).toContainText('Readable task');
    await page.getByRole('link', {name: 'Next Help topic', exact: true}).click();
    await expect(page).toHaveURL(/\/help\?doc=second&locale=en$/u);
    await expect(page.locator('#surveyor-frontend-startup-recovery')).toBeVisible();
    expect(delivery.observed.documents).toBe(2);

    const dialogs: string[] = [];
    page.on('dialog', acceptNativeSearchDeparture);
    async function acceptNativeSearchDeparture(dialog: Dialog): Promise<void> {
        dialogs.push(dialog.type());
        await dialog.accept();
    }
    await page.getByRole('searchbox').fill('A retained native search');
    await page.getByRole('search').getByRole('button').click();
    await expect(page).toHaveURL(/\/help\?locale=en&q=A\+retained\+native\+search$/u);
    await expect(page.locator('#surveyor-frontend-startup-recovery')).toBeVisible();
    expect(delivery.observed.documents).toBe(3);
    expect(dialogs).toEqual(['beforeunload']);
    expect(delivery.observed.commands).toBe(0);
    page.off('dialog', acceptNativeSearchDeparture);
});

for (const width of [390] as const) {
    test(`reorder insertion markers show the pointer edge before release at ${width}px`, async ({page}, testInfo) => {
        await page.setViewportSize({width, height: 900});
        const id = '22222222-2222-4222-8222-222222222222';
        const profile = {id: '11111111-1111-4111-8111-111111111111', name: 'Reorder fixture'};
        const session: Session = {...startupSession(), kind: 'account', activeProfile: profile, profiles: [profile],
            context: 'reorder-browser-context-1234567890', csrfToken: 'reorder-browser-csrf-1234567890'};
        const delivery = await startupDocument(page, '/packing/' + id, {session, pageEntry: {kind: 'render'}});
        const firstId = '33333333-3333-4333-8333-333333333333';
        const lastId = '44444444-4444-4444-8444-444444444444';
        const list: PackingListViewContract = {
            entityType: 'packing', id, title: 'Equipment order', description: null,
            headerUrl: null, headerVersion: null, orderToken: '"fixture-order"', currentEventId: null, currentEventUrl: null,
            archived: false, inheritedArchived: false, counters: {participants: 0, open: 2, empty: 2},
            capabilities: {editTitle: false, editDescription: false, selfAssign: false, addItem: false, reorder: true, manageSettings: false},
            items: [firstId, lastId].map((itemId, position) => ({id: itemId, title: position ? 'Stove' : 'Lantern',
                description: 'Camp equipment', maxAssignees: 1, assignedCount: 0, selfAssigned: false, assignees: [],
                requiredByAll: false, position, editToken: '"edit-reorder-item"',
                capabilities: {editTitle: false, editDescription: false, editCapacity: false,
                    showTitleEdit: false, showCapacityEdit: false, removeItem: false, removeAssignments: false, editRequired: false}})),
        };
        expect(validatePackingListView(list), JSON.stringify(validatePackingListView.errors)).toBe(true);

        // Only substitute admitted HTTP reads. Real built Vue handlers and CSS
        // own the gesture, and cancellation must never dispatch a command.
        await page.route('**/api/v1/packing-lists/' + id, async route => {
            await route.fulfill({status: 200, contentType: 'application/json',
                headers: {'X-Surveyor-Context': session.context!, ETag: '"reorder-fixture"'}, body: JSON.stringify(list)});
        });
        await page.goto(delivery.url);
        await waitForFrontendHydration(page);
        const first = page.locator('[data-item-id="' + firstId + '"]');
        const last = page.locator('[data-item-id="' + lastId + '"]');
        await first.scrollIntoViewIfNeeded();
        const before = (await last.boundingBox())!;
        const source = (await first.locator('td').nth(1).boundingBox())!;
        const destination = (await last.locator('td').nth(1).boundingBox())!;
        const x = source.x + 20;
        const y = source.y + source.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 12, y + 8, {steps: 5});
        await page.mouse.move(destination.x + 20, destination.y + 8, {steps: 8});
        await page.mouse.move(destination.x + 21, destination.y + 9);
        await expect(last).toHaveClass(/frontend-reorder-before/u);
        await page.mouse.move(destination.x + 20, destination.y + destination.height - 8, {steps: 6});
        await expect(last).toHaveClass(/frontend-reorder-after/u);
        expect(await last.locator('td').first().evaluate(cell => getComputedStyle(cell).boxShadow)).toContain('0px -3px');
        const preview = (await last.boundingBox())!;
        expect(preview).toEqual(before);
        const screenshot = testInfo.outputPath('reorder-after-edge.png');
        if (captureStateScreenshots) await page.screenshot({path: screenshot, animations: 'disabled'});
        if (captureStateScreenshots) await testInfo.attach('reorder-after-edge', {path: screenshot, contentType: 'image/png'});
        expect(delivery.observed.commands).toBe(0);
        await page.keyboard.press('Escape');
        await page.mouse.up();
        await expect(page.locator('.frontend-reorder-before, .frontend-reorder-after, .frontend-reorder-dragging')).toHaveCount(0);
        expect(delivery.observed.commands).toBe(0);
    });
}

for (const width of [390] as const) {
    test(`Help retains native table words and column sizing with local overflow at ${width}px`, async ({page}, info) => {
        const {renderTrustedHelpMarkdown} = await import(pathToFileURL(resolve('dist/backend/controller/helpController.js')).href) as
            typeof import('../../../src/backend/controller/helpController');

        // Synthetic tables cover plain prose, emphasized first cells and wide
        // data without coupling application checks to maintained Help articles.
        // Both stylesheets render the same trusted Markdown and frame.
        const patterns = [
            '| Field | What to enter |\n|---|---|\n'
            + '| **Name** | A short name for this example. |\n'
            + '| **Capacity** | A positive whole number. |',
            '| List state | Participants | Drivers | Explanation |\n|---|---|---|---|\n'
            + '| Example offers | 2 | 3 | The displayed values describe the example rows. |\n'
            + '| Another example | 4 | 5 | Read the complete explanation beside these values. |',
        ];
        const articleTables = patterns.map(markdown => renderTrustedHelpMarkdown(markdown, 'Help table fixture').content).join('\n');

        // A future authored code value can exceed an ordinary word's intrinsic
        // width. It uses the same local boundary without a code-only size floor.
        const codeTable = renderTrustedHelpMarkdown('| Setting | Description |\n|---|---|\n'
            + '| `AN_EXTENDED_CONFIGURATION_VALUE` | A readable description beside a complete code value. |',
            'Help table fixture').content;
        const delivery = await startupDocument(page, '/help?doc=fixture', {
            session: startupSession(), help: {locale: 'en', title: 'Help table comparison', currentDoc: 'fixture.md',
                content: articleTables + codeTable, docsList: [], docsGroups: [], toc: [{id: 'tables', title: 'Tables', level: 2}]},
        });
        await page.setViewportSize({width, height: 900});
        await page.goto(delivery.url);
        await waitForFrontendHydration(page);
        const tables = page.locator('.help-content table');
        await expect(tables).toHaveCount(patterns.length + 1);
        const copied = await tables.evaluateAll(elements => elements.map(table => ({
            viewport: table.clientWidth, content: table.scrollWidth,
            columns: [...table.querySelectorAll('thead th')].map(cell => cell.getBoundingClientRect().width),
            rows: [...table.querySelectorAll('tr')].map(row => row.getBoundingClientRect().height),
        })));
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        if (width < 768) {

            // Ordinary field/state tables remain visible together. Wider native
            // words retain their width and the last column is reachable locally.
            for (const index of [0]) expect(copied[index]!.content - copied[index]!.viewport,
                `Fitting synthetic table ${index}`).toBeLessThanOrEqual(6);
            for (const index of [1, 2]) {
                expect(copied[index]!.content).toBeGreaterThan(copied[index]!.viewport + 20);
                const table = tables.nth(index);
                await table.evaluate(element => { element.scrollLeft = element.scrollWidth; });
                const rightEdge = await table.evaluate(element => ({viewport: element.getBoundingClientRect().right,
                    last: element.querySelector('thead th:last-child')!.getBoundingClientRect().right}));
                expect(rightEdge.last).toBeLessThanOrEqual(rightEdge.viewport + 1);
                await table.evaluate(element => { element.scrollLeft = 0; });
            }
        }
        if (captureStateScreenshots) await page.screenshot({path: info.outputPath('help-natural-tables.png'), fullPage: true, animations: 'disabled'});

    });
}

test.describe('JavaScript unavailable', () => {
    test.use({javaScriptEnabled: false});

    for (const {locale, width} of [{locale: 'en', width: 1280}, {locale: 'de', width: 390}] as const) {
        test(`localized fallback follows navigation without dead Refresh controls at ${width}px in ${locale}`, async ({page}) => {
            const help: HelpPageDataContract = {locale, title: 'Synthetic Help',
                content: '<h2>Readable task</h2>', currentDoc: 'fixture.md', docsList: [], docsGroups: [], toc: []};
            const delivery = await startupDocument(page, '/help', {session: startupSession(locale), help});
            await page.setViewportSize({width, height: 900});
            await page.goto(delivery.url, {waitUntil: 'domcontentloaded'});
            await expectStartupNoticeBelowHeader(page);
            await expect(page.locator('.frontend-refresh-button')).toBeHidden();
            await expect(page.locator('[data-frontend-startup-reload]')).toBeHidden();
            await expect(page.locator('.help-content')).toContainText('Readable task');
            await expect(page.getByRole('search')).toHaveAttribute('method', 'get');
            await expect(page.getByRole('searchbox')).toBeEditable();
            await expect(page.getByRole('search').getByRole('button')).toBeEnabled();
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
            expect(delivery.observed.commands).toBe(0);
        });
    }

    for (const width of [390] as const) {
        test(`built application styles are delivered before JavaScript at ${width}px`, async ({page}, testInfo) => {
            const help: HelpPageDataContract = {locale: 'en', title: 'Stylesheet comparison',
                content: '<h2 id="task">Styled before initialization</h2><p>A readable article with ordinary links and a table.</p>'
                    + '<table><thead><tr><th>Setting</th><th>Description</th></tr></thead><tbody><tr>'
                    + '<td><code>AN_EXTENDED_CONFIGURATION_VALUE</code></td><td>Preserved dark-theme article geometry.</td>'
                    + '</tr></tbody></table><h3>Following section</h3><p>Content after the table remains readable.</p>',
                currentDoc: 'fixture.md', docsList: [], docsGroups: [], toc: [{id: 'task', title: 'Styled before initialization', level: 2}]};
            const delivery = await startupDocument(page, '/help', {session: startupSession(), help});
            await page.setViewportSize({width, height: 900});
            await page.goto(delivery.url, {waitUntil: 'domcontentloaded'});
            await expect(page.locator('.help-content h2')).toBeVisible();
            await expect(page.locator('#surveyor-frontend')).not.toHaveAttribute('data-frontend-hydrated', 'true');
            const applicationStyles = page.locator('link[rel="stylesheet"][href^="/app/"]');
            expect(await applicationStyles.count()).toBeGreaterThan(0);
            await expectLocalIconReady(page);
            if (captureStateScreenshots) await page.screenshot({path: testInfo.outputPath('copied-styles.png'),
                fullPage: true, animations: 'disabled', caret: 'hide'});

            // Built CSS must already style the SSR content before any client code.
            await expect(page.locator('.help-content h2')).toHaveCSS('font-weight', '600');
            expect(await page.locator('.help-content').evaluate(element => element.getBoundingClientRect().width)).toBeGreaterThan(0);
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
            expect(delivery.observed.nativeStyles).toBe(0);
        });
    }

    test('initial startup keeps static Help search/navigation and disabled client controls without any executed script', async ({page}) => {
        const help: HelpPageDataContract = {locale: 'en', title: 'Synthetic Help',
            content: '<h2 id="task">Readable without JavaScript</h2>', currentDoc: 'fixture.md', docsList: [], docsGroups: [], toc: []};
        const delivery = await startupDocument(page, '/help', {session: startupSession(), help});
        await page.setViewportSize({width: 390, height: 844});
        await page.goto(delivery.url, {waitUntil: 'domcontentloaded'});
        await expect(page.locator('#surveyor-frontend-javascript-required')).toBeVisible();
        await expectStartupNoticeBelowHeader(page);
        await expect(page.locator('.frontend-refresh-button')).toBeHidden();
        await expect(page.locator('.help-content')).toContainText('Readable without JavaScript');
        await expect(page.getByRole('search')).toHaveAttribute('method', 'get');
        await expect(page.getByRole('search')).toHaveAttribute('action', '/help');
        await expect(page.getByRole('searchbox')).toBeEditable();
        await expect(page.getByRole('search').getByRole('button')).toBeEnabled();
        await expect(page.locator('#frontend-navbar-main')).toBeVisible();
        await expect(page.locator('.navbar-toggler')).toHaveCount(0);
        await expect(page.locator('#frontend-locale')).toBeDisabled();
        await page.locator('details').filter({hasText: 'New'}).locator('summary').click();
        await expect(page.getByRole('link', {name: 'Survey', exact: true})).toBeVisible();
        await expect(page.locator('#surveyor-frontend')).not.toHaveAttribute('data-frontend-hydrated', 'true');
        expect(delivery.observed.commands).toBe(0);
    });
});

test('client startup preserves an explicitly supplied recovery completion and retires it after committed departure', async ({page}) => {
    const session = startupSession();
    const url = '/guest/recovery';
    const delivery = await startupDocument(page, url, {session, pageCompletion: {context: session.context,
            destination: url, messageKey: 'auth.recoverySent', kind: 'success'}});
    await page.goto(delivery.url, {waitUntil: 'domcontentloaded'});
    await waitForFrontendHydration(page);
    await expect(page.getByRole('heading', {name: 'Success', exact: true})).toBeVisible();
    await expect(page.locator('main')).toContainText('The link(s) to your guest account(s) have been sent to your email address.');
    await expect(page.locator('main form')).toHaveCount(0);
    await expect(page).toHaveURL(/\/guest\/recovery$/);

    await page.locator('header').getByRole('link', {name: 'Home', exact: true}).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/guest\/recovery$/);
    await expect(page.locator('#recovery-email')).toBeVisible();
});

/** Extreme ledger data belongs at this isolated rendering boundary: no account,
 * persisted financial state or server command is manufactured for a layout test.
 * The shared built-document fixture still owns SSR, assets and denied commands. */
async function startupFinanceDocument(page: Page, admin: boolean, threePayers = false) {
    const {delivery, event, information, session} = await startupEventDocument(page, 'en', admin, 'Finance layout fixture', false);
    information.organizerFinance = admin;
    event.hasInvoicePools = true;
    event.registration = {id: '1', arrivalDate: event.startDate, departureDate: event.endDate,
        dietary: ['MEAT'], allergyNotes: '', dietComment: ''};
    const payer = 'LongPayerName'.repeat(15);
    const note = 'A saved calculation note with unbroken content: ' + 'LongReceiptNote'.repeat(20);
    const amount = '-99999999.99';
    const pool: FinancePoolContract = {
        id: '33333333-3333-4333-8333-333333333333', name: 'Shared travel', description: null,
        status: 'CLOSED', isDefault: false, needsRecalculation: false, hasPendingTakeovers: false,
        coverageKnown: true, coverageGroups: [], pendingCoverageGroups: [], assignedCount: 1, assignAll: true,
        revision: 1, canSubmit: false, summary: null, calculation: null, exampleCalculation: null,
    };
    const share: FinanceShareContract = {id: '1', poolId: pool.id, poolName: pool.name,
        payerName: payer, notes: [note], needsRecalculation: false, amount, status: 'settled', statusLabel: 'Refunded',
        isPaid: true, caption: 'Refunded', settledShareNotice: null, coveredNames: [], coverageKnown: true};
    const calculation: FinanceCalculationContract = {title: 'Calculation explanation', sections: [{
            key: 'balance', title: `Calculated balance for ${payer}`,
            formula: {terms: [{label: 'Base share', value: '10.00'}, {operator: '−', label: 'Previous payments', value: '100000009.99'}],
                result: {label: 'Calculated balance', value: amount}},
        }]};
    const breakdown: FinanceBreakdownContract = {
        components: [{key: 'shareAmount', label: 'Calculated balance', amount}], calculation, notes: [note],
        statusLabel: 'Refunded', needsRecalculation: false, settledShareNotice: null,
    };
    const preview: FinancePreviewContract = {revision: 1, roundUpShares: false,
        calculation: {title: 'Saved calculation basis', sections: []}, exampleCalculation: calculation,
        columns: [{key: 'baseShareAmount', label: 'Base'}, {key: 'extraAmount', label: 'Adjustments'},
        {key: 'invoiceCreditAmount', label: 'Invoice credit'}, {key: 'paymentCreditAmount', label: 'Previous'},
        {key: 'shareAmount', label: 'Calculated balance'}],
        shares: [{registrationId: '1', payerName: payer, baseShareAmount: '10.00', extraAmount: '-20.00',
            invoiceCreditAmount: '100.00', paymentCreditAmount: '99999889.99', shareAmount: amount,
            calculatedAmount: '-110.00', isPaid: false, notes: [note], statusLabel: 'Refund due'}],
        totals: {invoiceAmount: '10.00', redistributedAmount: '0.00', distributableAmount: '10.00',
            allocatedBaseAmount: '10.00', roundingDifference: '0.00', adjustmentAmount: '-20.00', grossAmount: '-10.00',
            invoiceCreditAmount: '100.00', expectedNetAmount: '-110.00', calculatedAmount: '-110.00',
            paymentCreditAmount: '99999889.99', outstandingAmount: '0.00', creditAmount: '99999999.99'},
    };
    const finance: FinanceViewContract = {audience: admin ? 'organizer' : 'participant',
        registrationId: admin ? null : '1', pools: [pool], shares: [share], invoices: []};
    if (threePayers) {
        preview.shares = ['2.00', '3.00', '5.00'].map((value, index) => ({...preview.shares[0]!,
            registrationId: String(index + 1), payerName: ['First payer', 'Second payer', 'Third payer'][index]!,
            baseShareAmount: value, extraAmount: '0.00', invoiceCreditAmount: '0.00', paymentCreditAmount: '0.00',
            shareAmount: value, calculatedAmount: value, notes: [], statusLabel: 'Payment due'}));
        preview.totals = {invoiceAmount: '10.00', redistributedAmount: '0.00', distributableAmount: '10.00',
            allocatedBaseAmount: '10.00', roundingDifference: '0.00', adjustmentAmount: '0.00', grossAmount: '10.00',
            invoiceCreditAmount: '0.00', expectedNetAmount: '10.00', calculatedAmount: '10.00',
            paymentCreditAmount: '0.00', outstandingAmount: '10.00', creditAmount: '0.00'};
        preview.exampleCalculation = {title: 'Synthetic comparison', sections: []};
    }
    const reads: string[] = [];
    await page.route(`**/api/v1/events/${event.id}/finance**`, async function deliverFinanceLayout(route) {

        // Delegate commands to earlier delivery handlers. This Finance handler
        // supplies only the three selected GETs, without counting delegated work.
        if (route.request().method() !== 'GET') return route.fallback();
        const pathname = new URL(route.request().url()).pathname;
        let data: unknown;
        if (pathname === `/api/v1/events/${event.id}/finance${admin ? '/organizer' : ''}`) data = finance;
        else if (pathname === `/api/v1/events/${event.id}/finance/pools/${pool.id}/shares/1`) data = breakdown;
        else if (pathname === `/api/v1/events/${event.id}/finance/pools/${pool.id}/preview`) data = preview;
        else return route.fallback();
        reads.push(pathname);
        await route.fulfill({status: 200, contentType: 'application/json',
            headers: {'X-Surveyor-Context': session.context!}, body: JSON.stringify(data)});
    });
    return {delivery, event, pool, payer, note, reads};
}

/** Measure real browser overflow inside each financial surface, including
 * unbroken text that can escape a cell even when its table fits the viewport. */
async function expectFinanceLayoutFits(surface: Locator, selectors: string[]): Promise<void> {
    for (const selector of selectors) {
        const overflowing = await surface.locator(selector).evaluateAll(elements => elements
            .filter(element => element.checkVisibility() && element.scrollWidth > element.clientWidth + 1)
            .map(element => element.className));
        expect(overflowing, selector).toEqual([]);
    }
    expect(await surface.page().evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
}

for (const width of [320, 768, 1024] as const) {
    test(`built Finance ledgers and previews wrap extreme signed amounts and audit text at ${width}px`, async ({page}, info) => {
        await page.setViewportSize({width, height: 900});
        for (const admin of [false, true]) {
            await page.unrouteAll({behavior: 'wait'});
            const fixture = await startupFinanceDocument(page, admin);
            await page.goto(fixture.delivery.url, {waitUntil: 'domcontentloaded'});
            await waitForFrontendHydration(page);
            const finance = page.locator('[data-finance-section]');
            if (admin) await finance.locator('[data-finance-pool] .accordion-button').click();
            else await finance.getByRole('button', {name: /Invoice pools & payments/u}).click();
            const ledger = finance.locator('[data-finance-shares]');
            await expect(ledger.locator('[data-finance-share]')).toHaveCount(1);
            await expect(ledger).toContainText('-99,999,999.99');
            await expect(ledger.locator('[data-finance-share] .badge')).toHaveText('Refunded');
            if (!admin) await expect(ledger.locator('[data-finance-settle]')).toHaveCount(0);
            else {
                await expect(finance.locator('a[download]')).toHaveCount(2);
                await expect(finance.locator('a[download]').first()).toHaveAttribute('href',
                    `/event/${fixture.event.id}/export/invoice-pools/${fixture.pool.id}/shares`);
                await expect(finance.locator('a[download]').nth(1)).toHaveAttribute('href',
                    `/event/${fixture.event.id}/export/invoice-pools/${fixture.pool.id}/shares?example=false`);
            }
            await expectFinanceLayoutFits(finance, ['.pool-header-summary', '.share-ledger', '.share-ledger-table']);
            expect(fixture.reads.filter(path => path.includes('/shares/'))).toHaveLength(0);
            await ledger.getByRole('button', {name: /^View breakdown/u}).click();
            const dialog = page.getByRole('dialog');
            await expect(dialog).toHaveCount(1);
            await dialog.locator('details > summary').first().click();
            await dialog.locator('details > summary').last().click();
            await expect(dialog).toContainText(`Calculated balance for ${fixture.payer}`);
            await expect(dialog).toContainText(fixture.note);
            await expect(dialog).not.toContainText('Participant A');
            await expect(dialog).not.toContainText('Unsettled balance');
            await expect(dialog.locator('.invoice-share-breakdown')).toContainText('-99,999,999.99');
            expect(fixture.reads.filter(path => path.includes('/shares/'))).toHaveLength(1);
            await expectFinanceLayoutFits(dialog, ['.modal-body', '.invoice-share-breakdown', '.invoice-calculation', '.invoice-calculation-formula']);
            if (captureStateScreenshots) await dialog.screenshot({path: info.outputPath(`finance-${admin ? 'organizer' : 'personal'}-${width}.png`), animations: 'disabled'});
            await dialog.getByRole('button', {name: 'Close', exact: true}).last().click();
            await expect(dialog).toHaveCount(0);
            if (admin) {
                await finance.getByRole('button', {name: 'Recalculate pool', exact: true}).click();
                const preview = page.getByRole('dialog');
                const payer = preview.locator('[data-finance-preview-payer]');
                await expect(payer).toHaveCount(1);
                await payer.locator('details > summary').click();
                await preview.locator('[data-finance-preview-example] summary').click();
                await expect(payer).toContainText(fixture.note);
                await expect(payer.locator('[data-calculation-display]')).toHaveCount(0);
                await expect(preview.locator('[data-finance-preview-example] [data-calculation-display]')).toHaveCount(1);
                await expect(preview.locator('.pool-preview-summary')).toContainText('-99,999,999.99');
                await expect(payer.locator('[data-label="Calculated balance"]')).toContainText('-99,999,999.99');
                await expectFinanceLayoutFits(preview, ['.modal-body', '.pool-preview-table', 'td', '.invoice-calculation-formula']);
                if (width < 992) {
                    const rowBounds = (await payer.boundingBox())!;
                    const nameBounds = (await payer.locator('td').first().boundingBox())!;
                    expect(nameBounds.width / rowBounds.width).toBeGreaterThan(0.85);
                }
                if (captureStateScreenshots) await preview.screenshot({path: info.outputPath(`finance-preview-${width}.png`), animations: 'disabled'});
                await preview.getByRole('button', {name: 'Cancel', exact: true}).click();
            }
            expect(fixture.delivery.observed.commands).toBe(0);
        }
    });
}

/** Supply a fixed tall article corpus through the real built Help API consumer.
 * Renderer, App, Vue Router, Query timers, focus and CSS stay production code;
 * only HTTP article/preference delivery is selected by this browser fixture. */
async function startupReadingDocument(page: Page) {
    let session = startupSession();
    const localeWrites: string[] = [];
    const helpReads: string[] = [];
    const topics = ['fixture-reading', 'fixture-other'];

    /** Build stable tall content and native topic/fragment destinations for the selected presentation locale. */
    function article(doc: string, locale: string): HelpPageDataContract {
        const docsList = topics.map(name => ({name, path: name + '.md', title: name, url: '/help/' + name}));
        const toc = Array.from({length: 6}, (_, index) => ({id: `fixture-section-${index}`, title: `Section ${index + 1}`, level: 2}));
        const content = toc.map(section => `<h2 id="${section.id}">${section.title}</h2>`
            + Array.from({length: 8}, (_, index) => `<p>Readable synthetic ${doc} paragraph ${index + 1}. Its ordinary text gives the real article sufficient reading height.</p>`).join('')).join('');
        return {locale, title: doc, currentDoc: doc + '.md', content, toc, docsList,
            docsGroups: [{title: 'Synthetic topics', docs: docsList}]};
    }
    const delivery = await startupDocument(page, '/help?doc=fixture-reading&locale=en', {
        session, help: article('fixture-reading', 'en'),
    });
    await page.route('**/api/v1/help?**', async route => {
        if (route.request().method() !== 'GET') return route.fallback();
        const query = new URL(route.request().url()).searchParams;
        const doc = query.get('doc') ?? 'fixture-reading';
        expect(topics).toContain(doc);
        const locale = route.request().headers()['x-surveyor-locale'] ?? session.locale;
        helpReads.push(`${locale}:${doc}`);
        await route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(article(doc, locale))});
    });
    await page.route('**/api/v1/session', async route => {
        if (route.request().method() !== 'GET') return route.fallback();
        await route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(session)});
    });
    await page.route('**/api/v1/locale', async route => {
        if (route.request().method() !== 'PUT') return route.fallback();
        const {locale} = route.request().postDataJSON();
        expect(['en', 'de']).toContain(locale);
        localeWrites.push(locale);
        session = {...session, locale};
        await route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(session)});
    });
    return {...delivery, localeWrites, helpReads};
}

/** Observe one actual preference-control pending lifetime. The selected HTTP
 * fixture supplies its validated Session response after this delivery gate. */
async function expectStartupLocaleFocus(page: Page, locale: Locale, deliberateFocus?: Locator) {
    const control = page.locator('#frontend-locale');
    const received = readGate();
    const delivery = readGate();
    const delivered = readGate();
    const pattern = '**/api/v1/locale';
    let intercepted = false;

    /** Observe only the selected preference PUT, hold its response before delegating to the configured
     * HTTP fixture, and signal completion even when delivery fails so teardown can drain this handler. */
    async function holdLocaleDelivery(route: Route): Promise<void> {
        if (route.request().method() !== 'PUT') return route.fallback();
        expect(route.request().postDataJSON()).toEqual({locale});
        intercepted = true;
        received.release();
        try { await delivery.promise; await route.fallback(); }
        finally { delivered.release(); }
    }
    await page.route(pattern, holdLocaleDelivery);
    let original: TestFrontendElementHandle = null;
    try {
        await control.evaluate(element => (element as HTMLElement).focus({preventScroll: true}));
        await expect(control).toBeFocused();
        original = await control.elementHandle();
        const before = await control.evaluate(element => ({x: scrollX, y: scrollY,
            top: element.getBoundingClientRect().top, documentHeight: document.documentElement.scrollHeight}));
        await control.selectOption(locale);
        await received.promise;
        await expect(control).toBeDisabled();
        await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true);
        if (deliberateFocus) await deliberateFocus.evaluate(element => (element as HTMLElement).focus({preventScroll: true}));
        let readingTarget = control;
        if (deliberateFocus && await deliberateFocus.evaluate(element => {
            const bounds = element.getBoundingClientRect();
            return bounds.bottom > 0 && bounds.top < innerHeight && bounds.right > 0 && bounds.left < innerWidth;
        })) readingTarget = deliberateFocus;
        const waiting = deliberateFocus ? await readingTarget.evaluate(element => ({x: scrollX, y: scrollY,
            top: element.getBoundingClientRect().top, documentHeight: document.documentElement.scrollHeight})) : before;
        const response = page.waitForResponse(result => result.request().method() === 'PUT'
            && new URL(result.url()).pathname === '/api/v1/locale');
        delivery.release();
        expect((await response).status()).toBe(200);
        await expect(control).toBeEnabled();
        expect(await control.evaluate((element, previous) => element === previous, original)).toBe(true);
        if (deliberateFocus) await expect(deliberateFocus).toBeFocused();
        else {
            await expect(control).toBeFocused();
            expect(await original!.evaluate(element => element === document.activeElement)).toBe(true);
        }
        const settled = await readingTarget.evaluate(element => ({x: scrollX, y: scrollY,
            top: element.getBoundingClientRect().top, documentHeight: document.documentElement.scrollHeight}));
        expect(settled.x).toBe(waiting.x);
        if (settled.y !== waiting.y) {
            expect(Math.abs(settled.top - waiting.top)).toBeLessThan(1);
            expect(Math.abs((settled.y - waiting.y) - (settled.documentHeight - waiting.documentHeight))).toBeLessThan(1);
        }
    } finally {
        delivery.release();
        await page.unroute(pattern, holdLocaleDelivery);
        if (intercepted) await delivered.promise;
        await original?.dispose();
    }
}

/** Wait for the real fragment scroll to reach its CSS-margin/document-end destination, including animation. */
async function expectHelpAnchorSettled(page: Page, fragment: string | null): Promise<void> {
    expect(fragment).toBeTruthy();
    await expect.poll(() => page.evaluate(hash => {
        const target = document.getElementById(decodeURIComponent(hash!.slice(1)));
        if (!target) return false;
        const top = target.getBoundingClientRect().top + window.scrollY;
        const margin = Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
        const destination = Math.min(top - margin, document.documentElement.scrollHeight - window.innerHeight);
        return Math.abs(window.scrollY - destination) <= 2;
    }, fragment)).toBe(true);
}

test('Help preserves reading position on Refresh, locale changes and history while explicit anchors remain usable', async ({page}, info) => {
    const delivery = await startupReadingDocument(page);
    await page.goto(delivery.url);
    await waitForFrontendHydration(page);
    const documentIdentity = await page.evaluate(() => {
        document.documentElement.dataset.helpDocument = String(performance.timeOrigin);
        return document.documentElement.dataset.helpDocument;
    });
    const link = page.locator('.help-toc a[href="#fixture-section-4"]');
    const fragment = await link.getAttribute('href');
    expect(fragment).toBeTruthy();

    // A real anchor click can animate. Observe its final target instead of
    // sampling the first animation frame or disabling production scrolling.
    await link.click();
    await expect(page).toHaveURL(url => url.hash === fragment);
    await expectHelpAnchorSettled(page, fragment);
    const anchored = await page.evaluate(() => window.scrollY);
    expect(anchored).toBeGreaterThan(200);

    // Keyboard activation keeps the actual reader offset independent of
    // Playwright's pointer auto-scroll. Router must restore its own saved offset.
    const eventsLink = page.locator('aside a[href*="doc=fixture-other"]').first();
    await eventsLink.evaluate(element => (element as HTMLElement).focus({preventScroll: true}));
    await page.evaluate(() => window.scrollTo({top: 200, behavior: 'instant'}));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(url => url.searchParams.get('doc') === 'fixture-other');
    await expect(page.locator('.help-content')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(url => url.hash === fragment && url.searchParams.get('doc') === 'fixture-reading');
    await expect(page.locator('.help-toc')).toBeVisible();
    await expect.poll(() => page.evaluate(() => Math.abs(window.scrollY - 200))).toBeLessThanOrEqual(3);

    // Reusing the same plain anchor must still reveal it after the reader moves.
    await link.evaluate(element => (element as HTMLElement).focus({preventScroll: true}));
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(top => Math.abs(window.scrollY - top), anchored)).toBeLessThanOrEqual(3);
    const search = page.getByRole('searchbox');
    await search.fill('retained search draft');
    await page.evaluate(() => window.scrollTo({top: 200, behavior: 'instant'}));
    const refresh = page.getByRole('button', {name: 'Refresh', exact: true});
    await refresh.evaluate(element => (element as HTMLElement).focus({preventScroll: true}));
    const read = page.waitForResponse(response => response.request().method() === 'GET'
        && response.url().includes('/api/v1/help'));
    await page.keyboard.press('Enter');
    expect((await read).status()).toBe(200);
    await expect(search).toHaveValue('retained search draft');
    expect(await page.evaluate(() => Math.abs(window.scrollY - 200))).toBeLessThanOrEqual(3);

    // Interface translation replaces the article without renewing anchor intent.
    await page.locator('#frontend-locale').evaluate(element => {
        element.addEventListener('change', () => {
            document.documentElement.dataset.localeActivationScroll = String(window.scrollY);
        }, {once: true, capture: true});
    });
    const translatedRead = readGate();
    const translationRoute = '**/api/v1/help?doc=fixture-reading';
    await page.route(translationRoute, async route => {
        await translatedRead.promise;
        await route.fallback();
    });
    try {
        await page.locator('#frontend-locale').selectOption('de');
        expect(await page.evaluate(() => Math.abs(Number(document.documentElement.dataset.localeActivationScroll) - 200))).toBeLessThanOrEqual(3);
        await expect(page.locator('html')).toHaveAttribute('lang', 'de');
        await expect(page.locator('.help-content')).toHaveCount(0);
        await expect(page.locator('[data-loading-skeleton="article"]')).toBeVisible();
        expect(await page.evaluate(() => Math.abs(window.scrollY - 200))).toBeLessThanOrEqual(3);
    } finally { translatedRead.release(); }
    await expect(page).toHaveURL(url => url.searchParams.get('locale') === 'de');
    await expect(page.locator('.help-content')).toBeVisible();
    await page.unroute(translationRoute);
    await expect(search).toHaveValue('retained search draft');
    expect(await page.evaluate(() => Math.abs(window.scrollY - 200))).toBeLessThanOrEqual(3);
    expect(await page.evaluate(() => document.documentElement.dataset.helpDocument)).toBe(documentIdentity);

    // Observe the actual preference control only after the original uncached
    // translation assertions. Earlier cycles would prime that article's cache.
    const localeSelect = page.locator('#frontend-locale');
    await expectStartupLocaleFocus(page, 'en');
    await expect(localeSelect).toHaveValue('en');
    await expectStartupLocaleFocus(page, 'de', search);
    await expect(localeSelect).toHaveValue('de');
    await expect(search).toHaveValue('retained search draft');
    expect(await page.evaluate(() => document.documentElement.dataset.helpDocument)).toBe(documentIdentity);
    await page.evaluate(() => window.scrollTo({top: 200, behavior: 'instant'}));
    expect(delivery.localeWrites).toEqual(['de', 'en', 'de']);
    expect(delivery.observed.documents).toBe(1);
    await info.attach('help-reading-position', {contentType: 'application/json', body: JSON.stringify({scrollY: await page.evaluate(() => scrollY), reads: delivery.helpReads})});
});

test('Help restores the reader offset after an inactive article expires and returns through a delayed real read', async ({page}, info) => {

    // Advance the actual browser Query lifetime. HTTP supplies synthetic admitted
    // articles; cache internals and router results remain actual application code.
    await page.clock.install();
    const delivery = await startupReadingDocument(page);
    await page.goto(delivery.url);
    await waitForFrontendHydration(page);
    const anchor = page.locator('.help-toc a[href="#fixture-section-4"]');
    const fragment = await anchor.getAttribute('href');
    await anchor.click();
    await expect(page).toHaveURL(url => url.hash === fragment);
    await expectHelpAnchorSettled(page, fragment);
    const eventsLink = page.locator('aside a[href*="doc=fixture-other"]').first();
    await eventsLink.evaluate(element => (element as HTMLElement).focus({preventScroll: true}));
    await page.evaluate(() => window.scrollTo({top: 200, behavior: 'instant'}));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(url => url.searchParams.get('doc') === 'fixture-other');
    await expect(page.locator('.help-content')).toBeVisible();
    await page.clock.fastForward(61_000);

    const pendingRead = readGate();
    const started = readGate();
    const destination = '**/api/v1/help?doc=fixture-reading';
    await page.route(destination, async route => {
        started.release();
        await pendingRead.promise;
        await route.fallback();
    });
    try {
        await page.goBack();
        await started.promise;
        await expect(page.locator('[data-loading-skeleton="article"]')).toBeVisible();
    } finally { pendingRead.release(); }
    await expect(page.locator('.help-content')).toBeVisible();
    await expect.poll(() => page.evaluate(() => Math.abs(window.scrollY - 200))).toBeLessThanOrEqual(3);
    await page.unroute(destination);
    expect(delivery.observed.documents).toBe(1);
    await info.attach('help-delayed-history-restoration', {contentType: 'application/json', body: JSON.stringify({scrollY: await page.evaluate(() => scrollY), reads: delivery.helpReads})});
});

test.describe('fractional-scale calculation preview', () => {
    test.use({viewport: {width: 1280, height: 900}, deviceScaleFactor: 1.25});

    test('scrolling real payer rows cannot paint through the three-pixel header edge', async ({page}, info) => {
        const fixture = await startupFinanceDocument(page, true, true);
        await page.goto(fixture.delivery.url, {waitUntil: 'domcontentloaded'});
        await waitForFrontendHydration(page);
        const finance = page.locator('[data-finance-section]');
        await finance.locator('[data-finance-pool] .accordion-button').click();
        await finance.getByRole('button', {name: 'Recalculate pool', exact: true}).click();
        const preview = page.getByRole('dialog').filter({has: page.locator('[data-finance-calculation-preview]')});
        await expect(preview.getByRole('button', {name: 'Apply recalculation', exact: true})).toBeEnabled();
        await page.evaluate(() => { document.body.style.zoom = '1.25'; });
        const scrollport = preview.locator('.pool-preview-table');
        await expect(scrollport.locator('tbody tr')).toHaveCount(3);
        await scrollport.evaluate(element => {

            // Constrain the viewport only. The actual built table, payer rows,
            // columns and sticky header retain their production CSS and markup.
            (element as HTMLElement).style.maxHeight = '72px';
            element.scrollTop = element.scrollHeight;
        });
        await scrollport.scrollIntoViewIfNeeded();
        expect(await scrollport.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
        await page.evaluate(() => document.fonts.ready);
        const bounds = (await scrollport.boundingBox())!;
        expect(bounds.y).toBeGreaterThan(0);
        expect(bounds.y + 3).toBeLessThan(900);
        const clip = {x: bounds.x + 1, y: bounds.y, width: bounds.width - 2, height: 3};
        const withRows = await page.screenshot({clip, animations: 'disabled'});
        const rows = scrollport.locator('tbody');
        let withoutRows: Buffer;
        try {

            // Visibility changes paint only; both captures retain identical row
            // geometry, fractional CSS zoom and device pixel density.
            await rows.evaluate(element => { element.style.visibility = 'hidden'; });
            withoutRows = await page.screenshot({clip, animations: 'disabled'});
        } finally { await rows.evaluate(element => { element.style.visibility = ''; }); }
        expect(withRows.equals(withoutRows), 'Scrolling payer pixels must not bleed through the header edge').toBe(true);
        if (captureStateScreenshots) {
            await info.attach('preview-edge-with-rows', {body: withRows, contentType: 'image/png'});
            await info.attach('preview-edge-without-rows', {body: withoutRows, contentType: 'image/png'});
        }
        expect(fixture.delivery.observed.commands).toBe(0);
    });
});
