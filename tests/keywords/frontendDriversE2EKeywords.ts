/**
 * Exercises Drivers settings through the integrated application, hydrated dialogs and real versioned HTTP endpoints.
 * Fixture creation can attach a real Event; pane helpers wait for their independently loaded controls, and
 * administrator steps verify each saved Profile grant.
 * Presentation capture retains actual text, geometry and optional screenshots without replacing DOM content or
 * production styling.
 * Command observation distinguishes reads started after delivery from earlier polling; caller scenarios retain
 * assertions, resource lifetime and browser disposal.
 */


import type {DriversSettingsContract} from '../../src/types/shared/ApiSchemas';
import type {TestValueFactory, TestTitledIdentifierRow} from '../../src/types/tests/TestTypes';
import type {DriversAdministratorFixtureTarget} from '../../src/types/tests/TestDomainTypes';
import type {FrontendDriversE2EKeywordsSettingsSurface as SettingsSurface, FrontendDriversE2EKeywordsPresentation as Presentation} from '../../src/types/tests/TestFrontendTypes';

import {expect, type APIRequestContext, type Locator, type Page, type Request, type TestInfo} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {createE2EDriversList} from '../factories/e2eCoreFactory';
import {createResourceViaForm} from './resources/creation';
import {readVisiblePresentation} from './presentation/inspection';
import {expectUsableFrontendLayout} from './presentation/layout';
import {createFrontendEventFixture, frontendEventHeaders} from './frontendEventE2EKeywords';
import {waitForFrontendHydration} from './frontendDynamicKeywords';

/**
 * Create a real Event and Drivers list through the existing integrated fixture/creation owners.
 * Give the list a unique title, multiline description and explicit public view/add choices; attached adds the same
 * Event identity to query and form inputs.
 * Return both saved resource descriptors for settings/discovery assertions; creating an unattached list still retains
 * the independently created Event fixture.
 */
export async function createDriversSettingsFixture(page: Page, attached = false) {
    const event = await createFrontendEventFixture(page.request);
    const input = createE2EDriversList();
    input.title = input.form.title = `P3 settings ${randomUUID().slice(0, 8)}`;
    input.form.description = 'Airport pickup\nStation pickup';
    Object.assign(input.form, {'defaultPerms[public][0]': 'ACCESS_VIEW', 'defaultPerms[public][1]': 'ITEM_ADD'});
    if (attached) {
        input.createPath += '?eventId=' + event.id;
        Object.assign(input.form, {event_id: event.id});
    }
    return {event, resource: await createResourceViaForm(page.request, input)};
}

/**
 * Navigate to the resource path in English, await actual hydration and open its Entity settings dialog.
 * Wait for the supplied field's visible control, allowing narrow editors to choose an independently admitted field
 * instead of title.
 * The default title path additionally waits for Actions so a screenshot cannot race the separately loaded settings
 * panels; return the actual dialog locator.
 */
export async function openDriversSettingsForE2E(page: Page, path: string, field = 'title'): Promise<Locator> {
    await page.goto(`${path}?locale=en`, {waitUntil: 'domcontentloaded'});
    await waitForFrontendHydration(page);
    const opener = page.getByRole('button', {name: 'Entity settings', exact: true});
    await opener.click();
    const dialog = page.getByRole('dialog', {name: 'Entity settings', exact: true});
    await expect(dialog.locator(`[name="${field}"]`)).toBeVisible();

    // Metadata and settings are independent reads. A title field alone must not
    // let the owner's screenshot race the still-loading permitted settings panels.
    if (field === 'title') await expect(dialog.getByRole('tab', {name: 'Actions', exact: true})).toBeVisible();
    return dialog;
}

/**
 * Select the requested settings pane and wait for its actual controls or scoped discovery response.
 * General/image, linked Event, access matrix, administrator and action surfaces have distinct readiness witnesses;
 * Event search uses the supplied unique title and exact endpoint.
 * Settle usable geometry, fonts, focus and pointer position before returning, without changing feature values or
 * replacing production layout.
 */
export async function selectDriversSettingsSurface(dialog: Locator, page: Page, surface: SettingsSurface,
    event: TestTitledIdentifierRow): Promise<void> {
    const tab = surface.startsWith('General') ? 'General' : surface === 'Administrators' ? 'Access' : surface;
    await dialog.getByRole('tab', {name: tab, exact: true}).click();
    if (surface === 'General with image controls') {
        const disclosure = dialog.locator('summary').filter({hasText: /^Header image$/u});
        await disclosure.focus();
        await disclosure.press('Enter');
        await expect(dialog.locator('input[type="file"]')).toBeVisible();
    }
    if (surface === 'Linked event') {

        // The selected event can already appear in the unfiltered page. Wait
        // for this exact debounced search before checking its rendered result;
        // an old idle page is not readiness for the query just typed.
        const searchReply = page.waitForResponse(

            /**
             * Match only the real Drivers Event-search GET carrying the enclosing fixture's exact title query.
             * Other requests or earlier unfiltered pages do not satisfy the pending readiness observation.
             * This predicate observes the response identity and does not intercept or modify delivery.
             */
            function matchEventSearch(response) {
                const url = new URL(response.url());
                return response.request().method() === 'GET' && url.searchParams.get('q') === event.title
                    && url.pathname === '/api/v1/drivers-lists/events';
            });
        await dialog.getByLabel('Search events', {exact: true}).fill(event.title);
        const searched = await searchReply;
        expect(searched.status()).toBe(200);
        await searched.finished();
        await expect(dialog.locator(`button[data-event-id="${event.id}"]`)).toHaveCount(1);

        // A result from the preceding page is not completed search evidence.
        await expect(dialog.getByRole('list', {name: 'Available events', exact: true})).toHaveAttribute('aria-busy', 'false');
        await expect(dialog.locator('.entity-picker-content')).toContainText('Page 1');
    }
    if (surface === 'Access') await expect(dialog.locator('.perm-matrix input[type="checkbox"]').first()).toBeVisible();
    if (surface === 'Administrators') {
        await dialog.getByRole('tab', {name: 'Administrators', exact: true}).click();
        await expect(dialog.getByText('No administrators yet.', {exact: true})).toBeVisible();
    }
    if (surface === 'Actions') await expect(dialog.getByRole('button', {name: 'Archive for everyone', exact: true})).toBeVisible();

    // Settle fonts and focus without modifying application data or styles.
    await expectUsableFrontendLayout(dialog);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(

        /**
         * Blur the browser's actual active HTML element before presentation measurements.
         * This removes transient keyboard focus from the captured surface without altering its controls, values or
         * styles.
         * No action is taken when the active element is not an HTMLElement.
         */
        function releaseFocus() {
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        });
    await page.mouse.move(0, 0);
}

/**
 * Capture the supplied dialog's real visible controls, styles and boxes under the case's output owner.
 * When the screenshot environment flag is true, also save and attach unmodified page pixels with animations disabled.
 * Always write and attach the presentation JSON before returning it; comparison and acceptance remain the consuming
 * case's responsibility.
 */
export async function captureDriversSettingsPresentation(page: Page, info: TestInfo, name: string, dialog: Locator): Promise<Presentation> {
    const screenshot = info.outputPath(name + '.png');
    if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
        await page.screenshot({path: screenshot, animations: 'disabled'});
    }
    if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
        await info.attach(name, {path: screenshot, contentType: 'image/png'});
    }
    const result = await readVisiblePresentation(dialog, ['h2', 'h3', 'h5', 'p', 'summary', 'label',
        'input:not([type="hidden"])', 'textarea', 'select', 'button', 'a', 'legend']);
    await writeFile(info.outputPath(name + '-presentation.json'), JSON.stringify(result, null, 2));
    await info.attach(name + '-presentation', {body: JSON.stringify(result, null, 2), contentType: 'application/json'});
    return result;
}

/**
 * Read the saved settings projection for id through the actual API and current Session-derived headers.
 * Require HTTP200 before returning its decoded generated contract for independent persistence assertions.
 * The cast does not replace response validation, backend admission or the separate scenario's semantic expectations.
 */
export async function readDriversSettingsForE2E(request: APIRequestContext, id: string): Promise<DriversSettingsContract> {
    const response = await request.get(`/api/v1/drivers-lists/${id}/settings`, {headers: await frontendEventHeaders(request)});
    expect(response.status()).toBe(200);
    return response.json() as Promise<DriversSettingsContract>;
}

/**
 * Exercise adding, saving a real zero grant and explicitly removing one supplied account Profile through settings UI.
 * Require exactly one discovered option for the isolated username, retain the selected real preset and compare every
 * resulting saved admin row with the supplied Profile identity.
 * Each command occurs once and is followed by a new settings read; the caller owns fixture isolation and the
 * already-open dialog.
 */
export async function exerciseDriversAdministratorForE2E(page: Page, id: string,
    target: DriversAdministratorFixtureTarget): Promise<void> {
    const dialog = page.getByRole('dialog', {name: 'Entity settings', exact: true});
    await dialog.getByRole('tab', {name: 'Administrators', exact: true}).click();
    await dialog.getByRole('button', {name: 'Add', exact: true}).click();
    const add = dialog.locator('[data-entity-section="administrator-add"]');

    // An isolated account has exactly one returned profile. Retain that strong
    // assertion rather than accepting whichever duplicate username appears first.
    await add.locator('#profile-search').fill(target.username);
    await expect(add.locator(`datalist option[value="${target.username}"]`)).toHaveCount(1);
    await add.locator('#initial-preset').selectOption({index: 1});
    const selectedPreset = await add.locator('#initial-preset').inputValue();
    const baseline = await readDriversSettingsForE2E(page.request, id);
    const preset = baseline.access!.presets.find(value => value.key === selectedPreset);
    expect(preset).toBeDefined();
    expect(preset!.mask).toBeGreaterThan(0);

    await observeDriversSettingsCommand(page, id, '/admins', 'POST',

        /**
         * Click Add once in the current administrator-add editor after choosing the real discovered Profile and
         * preset.
         * The enclosing command observer owns HTTP delivery and subsequent-read observation; saved target/mask
         * assertions follow separately.
         * This callback supplies no substitute response or automatic retry.
         */
        async function addAdministrator() {
            await add.getByRole('button', {name: 'Add', exact: true}).click();
        });
    expect((await readDriversSettingsForE2E(page.request, id)).access!.admins).toEqual([
        expect.objectContaining({profileId: target.profileId, mask: preset!.mask}),
    ]);

    // A stored zero remains a real grant for this same profile; removal is a
    // separate deliberately confirmed operation, not an implicit zero-mask delete.
    const admin = dialog.locator('[data-entity-section="administrator"]');
    await admin.locator('.accordion-button').click();
    await admin.getByRole('button', {name: 'None', exact: true}).click();
    await observeDriversSettingsCommand(page, id, `/admins/${target.profileId}`, 'PATCH',

        /**
         * Click Save once for the expanded existing administrator after the UI selected None.
         * The enclosing scenario independently checks that the saved row remains present with mask zero.
         * Command delivery and the subsequent admitted read are observed by the shared HTTP observer.
         */
        async function saveZeroGrant() {
            await admin.getByRole('button', {name: 'Save', exact: true}).click();
        });
    expect((await readDriversSettingsForE2E(page.request, id)).access!.admins).toEqual([
        expect.objectContaining({profileId: target.profileId, mask: 0}),
    ]);
    await observeDriversSettingsCommand(page, id, `/admins/${target.profileId}`, 'DELETE',

        /**
         * Click Remove once for the same saved administrator after the zero-mask preservation check.
         * The shared observer waits for the real DELETE and later settings read; the scenario then requires no saved
         * administrators.
         * This callback performs no direct storage deletion or replay.
         */
        async function removeAdministrator() {
            await admin.getByRole('button', {name: 'Remove', exact: true}).click();
        });
    expect((await readDriversSettingsForE2E(page.request, id)).access!.admins).toHaveLength(0);
}

/**
 * Arm observations for the exact method/resource/suffix, invoke act once and require successful command and subsequent
 * settings responses.
 * Only GET requests started after the matching command response is observed qualify, so an already-running poll cannot
 * certify refresh.
 * Always remove the temporary request listener after success or failure; this observes HTTP order while scenario
 * assertions establish persisted effects.
 */
export async function observeDriversSettingsCommand(page: Page, id: string, suffix: string, method: string,
    act: TestValueFactory<Promise<unknown>>): Promise<void> {
    const path = `/api/v1/drivers-lists/${id}${suffix}`;
    const settingsPath = `/api/v1/drivers-lists/${id}/settings`;
    const subsequentReads = new WeakSet<Request>();
    let commandDelivered = false;
    page.on('request', observeSettingsRead);
    const reply = page.waitForResponse(

        /**
         * Recognize the exact configured method and Drivers command pathname in real browser responses.
         * A match marks command delivery so only later-started settings requests can enter the refresh evidence set.
         * The predicate changes fixture observation state only, never request content or response delivery.
         */
        function matchCommand(response) {
            const matches = response.request().method() === method && new URL(response.url()).pathname === path;
            if (matches) commandDelivered = true;
            return matches;
        });
    const refreshed = page.waitForResponse(

        /**
         * Accept a response only when its originating request was recorded after matching command delivery.
         * The request listener already restricted that set to this resource's settings GET endpoint.
         * This excludes an earlier poll without rewriting or cancelling actual HTTP work.
         */
        function matchSettings(response) {
            return subsequentReads.has(response.request());
        });
    try {
        await act();
        expect((await reply).status()).toBe(200);
        expect((await refreshed).status()).toBe(200);
    } finally {
        page.off('request', observeSettingsRead);
    }

    /**
     * Record this resource's settings GET only after the exact command response was observed.
     * The WeakSet identifies the originating Request rather than treating any later response as fresh evidence.
     * The enclosing try/finally owns listener removal, and independent saved-result assertions establish mutation
     * behavior.
     */
    function observeSettingsRead(request: Request): void {
        if (commandDelivered && request.method() === 'GET' && new URL(request.url()).pathname === settingsPath) {
            subsequentReads.add(request);
        }
    }
}
