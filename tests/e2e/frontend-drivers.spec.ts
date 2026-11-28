
/**
 * Exercises the built Drivers application using real account/guest HTTP fixtures, browser controls and saved reads.
 * Journeys protect ride membership/order, shared settings adoption, Event navigation and separately granted fields.
 * Document markers retain enhanced-flow evidence; guest contexts and the extra inherited archive page are explicitly
 * closed. Selected viewport measurements and optional screenshots complement persisted command/authority assertions.
 */

import type {DriversHeaderBaselineContract} from '../../src/types/shared/ApiSchemas';
import type {TestValueFactory} from '../../src/types/tests/TestTypes';
import type {DriversTestView as DriversView} from '../../src/types/tests/TestDomainTypes';

import {expect, test, type APIRequestContext, type Locator, type Page, type Route, type TestInfo} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createE2EDriversList, createE2ELogin, initialAudienceAllows} from '../factories/e2eCoreFactory';
import {createResourceViaForm} from '../keywords/resources/creation';
import {chooseResourceAbilityForE2E, confirmResourceAccessInBrowserForE2E, readResourceAccessForE2E, reviewResourceAssociationInBrowserForE2E,
    saveResourcePoliciesForE2E} from '../keywords/resources/commands';
import {loginForE2E} from '../keywords/identity/commands';
import {projectCreationPermissionDisclosure} from '../keywords/presentation/comparison';
import {readVisiblePresentation} from '../keywords/presentation/inspection';
import {withProfileWorkflowFixtureForE2E} from '../keywords/identity/fixtures';
import {dismissFrontendSuccessNotifications, expectUsableFrontendLayout} from '../keywords/presentation/layout';
import {createBrowserReadGate, waitForFrontendHydration} from '../keywords/frontendDynamicKeywords';
import {createFrontendEventFixture, frontendEventHeaders as apiHeaders} from '../keywords/frontendEventE2EKeywords';
import {
    captureDriversSettingsPresentation, createDriversSettingsFixture, exerciseDriversAdministratorForE2E,
    observeDriversSettingsCommand, openDriversSettingsForE2E, readDriversSettingsForE2E,
    selectDriversSettingsSurface,
} from '../keywords/frontendDriversE2EKeywords';
import {createTranslator} from '../../src/common/localization/translator';

/** Create real records through the built versioned commands used by the application. */
async function driversFixture(request: APIRequestContext) {
    await loginForE2E(request, createE2ELogin());
    const input = createE2EDriversList();
    input.title = input.form.title = `P3 journeys ${randomUUID().slice(0, 8)}`;
    input.permissions = {groups: [], policies: [initialAudienceAllows('profile', 'resource.read', 'items.add', 'self.contribute', 'participants.read')]};
    const resource = await createResourceViaForm(request, input);
    expect((await request.post(`/api/v1/drivers-lists/${resource.id}/items`, {
        headers: await apiHeaders(request), data: {title: 'Submitted ride title', description: 'Airport pickup', maxAssignees: 2},
    })).status()).toBe(201);
    expect((await request.post(`/api/v1/drivers-lists/${resource.id}/items`, {
        headers: await apiHeaders(request), data: {title: 'Another submitted title', description: 'Station pickup', maxAssignees: 1},
    })).status()).toBe(201);
    return resource;
}

/** Read the supplied client's actual admitted saved detail and require successful HTTP before decoding its test projection. */
async function readDrivers(request: APIRequestContext, id: string): Promise<DriversView> {
    const response = await request.get(`/api/v1/drivers-lists/${id}`, {headers: await apiHeaders(request)});
    expect(response.status()).toBe(200);
    return response.json() as Promise<DriversView>;
}

/** Observe the generated command through the actual integrated application;
 * a visible update alone could hide a document submission or wrong endpoint.
 * Always retire the response observer while leaving the real HTTP operation unchanged. */
async function command(page: Page, id: string, suffix: string, method: string,
    act: TestValueFactory<Promise<unknown>>, status = 200): Promise<void> {
    const cancellation = new AbortController();
    const response = page.waitForResponse(result => result.request().method() === method
        && new URL(result.url()).pathname === `/api/v1/drivers-lists/${id}${suffix}`, {signal: cancellation.signal});
    void response.catch(() => undefined);
    try {
        await act();
        expect((await response).status()).toBe(status);
    } finally {
        cancellation.abort();
        await response.catch(() => undefined);
    }
}

/** Record the supplied surface's visible content, control, style and geometry measurements plus optional screenshots.
 * Callers own substantive content/constraint/layout assertions; creation may project its permission disclosure. */
async function presentation(page: Page, info: TestInfo, name: string, surface: Locator,
    selectors: string[], focus?: Locator, creation = false) {
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(function releaseFocus() {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    if (focus) await focus.focus();
    await page.mouse.move(0, 0);
    const path = info.outputPath(name + '.png');

    // Focusing Take can horizontally scroll a native overflow table. Capture
    // that fixed visible viewport; measuring the full table below still protects
    // every original control, style and relative box for separate inspection.
    const captureSurface = focus ? page.locator('main .table-responsive').first() : surface;
    if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
        await captureSurface.screenshot({path, animations: 'disabled'});
    }
    if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
        await info.attach(name, {path, contentType: 'image/png'});
    }
    const measured = await readVisiblePresentation(surface, selectors);
    await info.attach(name + '-presentation', {body: JSON.stringify(measured, null, 2), contentType: 'application/json'});
    return creation ? projectCreationPermissionDisclosure(surface, measured) : measured;
}

for (const width of [320]) {

    /** Create and mutate real German ride controls, preserving numeric normalization and the original creation document.
     * Save shared metadata once and inspect that same membership/draft at the additional viewport widths. */
    test(`creates, joins and edits German Drivers through readable shared controls at ${width}px`, async ({page}, info) => {
        test.setTimeout(90_000);
        const messages = createTranslator('de');
        const errors: string[] = [];
        page.on('pageerror', error => errors.push(error.message));
        await loginForE2E(page.request, createE2ELogin());
        await page.setViewportSize({width, height: 900});
        await page.goto('/drivers/create?locale=de', {waitUntil: 'domcontentloaded'});
        await waitForFrontendHydration(page);
        await expect(page.getByRole('heading', {name: messages.t('drivers.create'), exact: true})).toBeVisible();
        const creation = page.locator('main form').first();
        const permissions = page.locator('[data-creation-permissions] .accordion-button');
        await expect(permissions).toHaveAttribute('aria-expanded', 'false');
        await permissions.click();
        await expect(creation.locator('#create-title')).toHaveAttribute('required', '');
        await expect(creation.locator('#create-description')).toBeVisible();
        await expect(creation.locator('#create-header')).toHaveAttribute('type', 'file');
        await expect(creation.getByRole('button', {name: messages.t('packing.createList'), exact: true})).toBeEnabled();
        await expectUsableFrontendLayout(creation);
        const title = `Deutsche Fahrten ${randomUUID().slice(0, 8)}`;
        await creation.locator('#create-title').fill(title);
        await creation.locator('#create-description').fill('Gemeinsame Anreise zum See');
        const documentTime = await page.evaluate(() => performance.timeOrigin);
        await creation.getByRole('button', {name: messages.t('packing.createList'), exact: true}).click();
        await expect(page).toHaveURL(/\/drivers\/[a-f0-9-]+(?:\?.*)?$/u);
        const listId = new URL(page.url()).pathname.split('/').at(-1)!;
        await expect(page.getByRole('heading', {name: title, exact: true})).toBeVisible();
        await dismissFrontendSuccessNotifications(page);

        // The shared Quick Add is intentionally numeric. Its actual change
        // lifecycle must keep normalization even after lexical fields are fixed.
        const quick = page.locator('form:has(input[readonly])');
        await expectUsableFrontendLayout(quick);
        await quick.locator('#quick-description').fill('Abfahrt am Hauptbahnhof');
        const capacity = quick.locator('#quick-max');
        await capacity.fill('003');
        await quick.locator('#quick-description').focus();
        await expect(capacity).toHaveValue('3');
        await command(page, listId, '/items', 'POST',
            () => quick.getByRole('button', {name: messages.t('packing.add'), exact: true}).click(), 201);
        const ride = (await readDrivers(page.request, listId)).items[0]!;
        expect(ride).toMatchObject({description: 'Abfahrt am Hauptbahnhof', maxAssignees: 3});
        await dismissFrontendSuccessNotifications(page);
        const row = page.locator(`tr[data-item-id="${ride.id}"]`);
        await command(page, listId, `/items/${ride.id}/self-assignment`, 'PUT',
            () => row.getByRole('button', {name: messages.t('drivers.take'), exact: true}).click());
        await expect(row.locator('td').nth(3)).toHaveText('1 / 3');
        await dismissFrontendSuccessNotifications(page);
        await row.locator('td').nth(1).dblclick();
        const description = row.getByRole('textbox', {name: messages.t('packing.description'), exact: true});
        await description.fill('Neue Abfahrt am Südeingang');
        await command(page, listId, `/items/${ride.id}`, 'PATCH', () => description.press('Enter'));
        await expect(row.locator('td').nth(1)).toHaveText('Neue Abfahrt am Südeingang');
        await dismissFrontendSuccessNotifications(page);

        // Settings use the same translated metadata and dialog owners as the
        // other lists. Saving them keeps this document and its ride intact.
        await page.getByRole('button', {name: messages.t('packing.edit'), exact: true}).click();
        const settings = page.getByRole('dialog');
        await expect(settings.getByRole('tab', {name: messages.t('packing.general'), exact: true})).toBeVisible();
        await expectUsableFrontendLayout(settings);
        await settings.locator('[name="description"]').fill('Treffpunkt vor dem Bahnhof');
        await command(page, listId, '/metadata', 'PATCH',
            () => settings.getByRole('button', {name: messages.t('packing.saveProperties'), exact: true}).click());
        await dismissFrontendSuccessNotifications(page);
        await settings.getByRole('button', {name: messages.t('common.close'), exact: true}).last().click();
        await page.getByRole('button', {name: messages.t('common.refresh'), exact: true}).click();
        await expect(page.locator('main')).toContainText('Treffpunkt vor dem Bahnhof');
        expect((await readDrivers(page.request, listId)).items[0]!.selfAssigned).toBe(true);
        for (const resized of [390, 1280]) {
            await page.setViewportSize({width: resized, height: 900});
            await expectUsableFrontendLayout(quick);
            await expect(row.locator('td').nth(1)).toHaveText('Neue Abfahrt am Südeingang');
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
        expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentTime);
        if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
            await page.screenshot({path: info.outputPath('german-drivers-saved-layout.png'), fullPage: true, animations: 'disabled'});
        }
        expect(errors).toEqual([]);
    });
}

/** Create a real image-backed list, add a ride and duplicate it through shared settings in the same document.
 * Saved reads distinguish copied metadata from excluded rides/image/Event state; direct arrival separately checks the progressive shell. */
test('creates and duplicates Drivers through multipart SPA commands with shared settings and an empty copied ride list', async ({page}) => {
    await loginForE2E(page.request, createE2ELogin());
    const title = `P3 SPA create ${randomUUID().slice(0, 8)}`;
    await page.goto('/?locale=en', {waitUntil: 'domcontentloaded'});
    await waitForFrontendHydration(page);
    await page.evaluate(() => {document.documentElement.dataset.frontendDocument = 'drivers-create';});
    const navigation: string[] = [];
    page.on('request', request => {
        if (request.isNavigationRequest() && request.frame() === page.mainFrame()) navigation.push(request.url());
    });
    await page.getByRole('button', {name: 'New', exact: true}).click();
    await page.getByRole('link', {name: 'Drivers list', exact: true}).click();
    await expect(page).toHaveURL('/drivers/create');
    await page.locator('#create-title').fill(title);
    await page.locator('#create-description').fill('Shared airport rides');
    await page.locator('#create-header').setInputFiles('src/public/img/logo.png');
    const created = page.waitForResponse(response => response.request().method() === 'POST'
        && new URL(response.url()).pathname === '/api/v1/drivers-lists');
    await page.getByRole('button', {name: 'Create list', exact: true}).click();
    expect((await created).status()).toBe(201);
    await expect(page).toHaveURL(/\/drivers\/[a-f0-9-]+$/u);
    const id = new URL(page.url()).pathname.split('/').pop()!;
    await expect(page.getByRole('heading', {name: title, exact: true})).toBeVisible();
    const detail = await readDrivers(page.request, id);
    expect(detail).toMatchObject({title, description: 'Shared airport rides', items: [], headerUrl: `/api/v1/drivers-lists/${id}/header`});
    expect((await page.request.get(detail.headerUrl!, {headers: await apiHeaders(page.request)})).status()).toBe(200);
    await page.locator('#quick-description').fill('Original offered ride');
    await command(page, id, '/items', 'POST', () => page.getByRole('button', {name: 'Add', exact: true}).click(), 201);
    expect((await readDrivers(page.request, id)).items).toHaveLength(1);

    // Start from a populated source; duplication must copy its metadata while
    // excluding that actual ride and requiring a new optional image selection.
    await page.getByRole('button', {name: 'Entity settings', exact: true}).click();
    const settings = page.getByRole('dialog');
    await expect(settings).toBeVisible();
    await settings.getByRole('tab', {name: 'Actions', exact: true}).click();
    await settings.getByRole('link', {name: 'Duplicate', exact: true}).click();
    await expect(page).toHaveURL(`/drivers/${id}/duplicate`);
    await expect(page.locator('#create-title')).toHaveValue(title);
    await expect(page.locator('#create-header')).toHaveValue('');
    await page.locator('#create-title').fill(`${title} copy`);
    const duplicated = page.waitForResponse(response => response.request().method() === 'POST'
        && new URL(response.url()).pathname === '/api/v1/drivers-lists');
    await page.getByRole('button', {name: 'Create list', exact: true}).click();
    expect((await duplicated).status()).toBe(201);
    await expect(page).toHaveURL(/\/drivers\/[a-f0-9-]+$/u);
    const copyId = new URL(page.url()).pathname.split('/').pop()!;
    expect(copyId).not.toBe(id);

    // Read the new resource through the shared admission API rather than treating
    // copied fields still visible in the creation form as persistence evidence.
    expect(await readDrivers(page.request, copyId)).toMatchObject({title: `${title} copy`, description: detail.description,
        items: [], headerUrl: null, currentEventId: null, archived: false});
    await expect(page.getByRole('heading', {name: `${title} copy`, exact: true})).toBeVisible();
    const documentResponse = await page.request.get(`/drivers/${copyId}`);
    expect(documentResponse.status()).toBe(200);

    // Direct arrival sends the progressive shell. The current mounted detail
    // and its admitted API above independently prove the saved copied title.
    expect(await documentResponse.text()).toContain('data-frontend-initial-loading');
    expect(await page.evaluate(() => document.documentElement.dataset.frontendDocument)).toBe('drivers-create');
    expect(navigation).toEqual([]);
});

/** Mutate real ride membership, inline fields and order, then admit a separate guest and remove that guest's saved assignment as organizer.
 * Current API projections/counters verify effects; the owned guest context closes in finally. */
test('offers, edits, reorders and removes rides and passenger places in the same document', async ({page, browser, baseURL}) => {
    test.setTimeout(60_000);
    await page.setViewportSize({width: 390, height: 900});
    const resource = await driversFixture(page.request);
    await page.goto(`${resource.path}?locale=en`, {waitUntil: 'domcontentloaded'});
    await waitForFrontendHydration(page);
    await page.evaluate(() => {document.documentElement.dataset.frontendDocument = 'drivers-commands';});
    const navigation: string[] = [];
    page.on('request', request => {
        if (request.isNavigationRequest() && request.frame() === page.mainFrame()) navigation.push(request.url());
    });
    const initial = await readDrivers(page.request, resource.id);
    expect(initial.counters).toEqual({participants: 0, open: 2, empty: 2});
    expect(initial.items[0].driverName).toBe(initial.items[1].driverName);
    const first = initial.items[0];
    const second = initial.items[1];
    const driverName = first.driverName;
    if (!driverName) throw new Error('The owned ride fixture must disclose its actual driver name');
    const table = page.locator('main table');
    await expect(table.locator('tbody tr')).toHaveCount(2);
    await expect(table.locator('thead th')).toHaveText(['Driver', 'Description', 'Assignees', 'Assigned / Max', 'Action']);
    for (const ride of initial.items) {
        const saved = table.locator(`tr[data-item-id="${ride.id}"]`);
        await expect(saved.locator('td').nth(0)).toHaveText(driverName);
        await expect(saved.locator('td').nth(1)).toHaveText(ride.description!);
        await expect(saved.locator('td').nth(3)).toHaveText(`0 / ${ride.maxAssignees}`);
    }
    await expect(page.locator('#quick-title')).toHaveValue(driverName);
    await expect(page.locator('#quick-title')).toHaveAttribute('readonly', '');
    await expect(page.locator('#quick-max')).toHaveValue('1');
    await expect(page.locator('#quick-max')).toHaveAttribute('min', '1');
    for (const width of [390, 1280]) {
        await page.setViewportSize({width, height: 900});
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
        expect(await table.locator('thead').innerText()).not.toMatch(/Packed|Everyone/u);
    }
    const row = page.locator(`tr[data-item-id="${first.id}"]`);
    await command(page, resource.id, `/items/${first.id}/self-assignment`, 'PUT',
        () => row.getByRole('button', {name: 'Take', exact: true}).click());
    await expect(row.locator('td').nth(3)).toHaveText('1 / 2');
    const secondRow = page.locator(`tr[data-item-id="${second.id}"]`);
    await command(page, resource.id, `/items/${second.id}/self-assignment`, 'PUT',
        () => secondRow.getByRole('button', {name: 'Take', exact: true}).click());
    expect((await readDrivers(page.request, resource.id)).counters.participants).toBe(1);
    await command(page, resource.id, `/items/${second.id}/self-assignment`, 'DELETE',
        () => secondRow.locator('td').last().getByRole('button', {name: 'Remove', exact: true}).click());

    // The HTTP receipt precedes the protected follow-up read. A table cell is
    // not a disabled HTML control, so wait for both the resulting membership
    // and the shared command's enabled action before entering its inline editor.
    await expect(secondRow.locator('td').nth(3)).toHaveText('0 / 1');
    await expect(secondRow.getByRole('button', {name: 'Take', exact: true})).toBeEnabled();
    await row.locator('td').nth(1).dblclick();
    const description = row.getByRole('textbox', {name: 'Description', exact: true});
    await description.fill('Changed airport pickup');
    await command(page, resource.id, `/items/${first.id}`, 'PATCH', () => description.press('Enter'));
    await expect(row.locator('td').nth(1)).toHaveText('Changed airport pickup');
    await row.locator('td').nth(3).dblclick();
    const capacity = row.getByRole('spinbutton', {name: 'Assigned / Max', exact: true});
    await capacity.fill('3');
    await command(page, resource.id, `/items/${first.id}`, 'PATCH', () => capacity.press('Enter'));
    await expect(row.locator('td').nth(3)).toHaveText('1 / 3');

    await secondRow.locator('xpath=ancestor::table').evaluate(function positionDragTable(table) {
        table.scrollIntoView({block: 'center', behavior: 'instant'});
    });
    await expect(secondRow).toBeInViewport({ratio: 1});
    await expect(row).toBeInViewport({ratio: 1});
    await command(page, resource.id, '/item-order', 'PUT', () => secondRow.dragTo(row, {
        sourcePosition: {x: 5, y: 5}, targetPosition: {x: 25, y: 5},
    }));
    expect((await readDrivers(page.request, resource.id)).items.map(item => item.id)).toEqual([second.id, first.id]);

    const guest = await browser.newContext({baseURL});
    try {
        const name = `P3 guest ${randomUUID().slice(0, 8)}`;
        const guestPage = await guest.newPage();
        await guestPage.goto(`${resource.path}?locale=en`, {waitUntil: 'domcontentloaded'});
        await waitForFrontendHydration(guestPage);
        await expect(guestPage).toHaveURL(`${resource.path}/guest?locale=en`);
        await expect(guestPage).toHaveTitle(`Join «${resource.title}»`);
        await expect(guestPage.getByRole('heading', {name: `Join «${resource.title}»`, exact: true})).toBeVisible();
        await guestPage.evaluate(() => {document.documentElement.dataset.frontendDocument = 'drivers-guest';});
        const guestNavigation: string[] = [];
        guestPage.on('request', request => {
            if (request.isNavigationRequest() && request.frame() === guestPage.mainFrame()) guestNavigation.push(request.url());
        });
        await guestPage.locator('#guest-name').fill(name);
        await command(guestPage, resource.id, '/guest', 'POST',
            () => guestPage.getByRole('button', {name: 'Continue as guest', exact: true}).click());
        await expect(guestPage).toHaveURL(`${resource.path}`);
        await expect(guestPage.locator('main table')).toBeVisible();
        expect(await guestPage.evaluate(() => document.documentElement.dataset.frontendDocument)).toBe('drivers-guest');
        expect(guestNavigation).toEqual([]);
        expect((await guest.request.put(`/api/v1/drivers-lists/${resource.id}/items/${first.id}/self-assignment`,
            {headers: await apiHeaders(guest.request)})).status()).toBe(200);
        await page.getByRole('button', {name: 'Refresh', exact: true}).click();
        await expect(row.locator('td').nth(2)).toContainText(name);
        const assigned = (await readDrivers(page.request, resource.id)).items.find(item => item.id === first.id)!
            .assignees.find(assignee => assignee.name === name)!;
        await command(page, resource.id, `/assignments/${assigned.assignmentId}`, 'DELETE',
            () => row.locator('li').filter({hasText: name}).getByRole('button', {name: 'Remove', exact: true}).click());
        expect((await readDrivers(guest.request, resource.id)).items.find(item => item.id === first.id)?.selfAssigned).toBe(false);
    } finally { await guest.close(); }

    page.once('dialog', dialog => dialog.accept());
    await command(page, resource.id, `/items/${second.id}`, 'DELETE',
        () => secondRow.getByRole('button', {name: 'Delete item', exact: true}).click());
    await expect(secondRow).toHaveCount(0);
    expect((await readDrivers(page.request, resource.id)).items).toHaveLength(1);
    expect(await page.evaluate(() => document.documentElement.dataset.frontendDocument)).toBe('drivers-commands');
    expect(navigation).toEqual([]);
});

/** Follow real Event-child and parent links, create another linked list and find it through the owner's searched Overview.
 * Saved Event identity and the unchanged document marker protect contextual creation and enhanced return navigation. */
test('opens and creates Drivers from Event children and returns through Overview without replacing the document', async ({page}) => {
    const event = await createFrontendEventFixture(page.request);
    const input = createE2EDriversList();
    input.title = input.form.title = `Event linked rides ${randomUUID().slice(0, 8)}`;
    input.createPath += '?eventId=' + event.id;
    Object.assign(input.form, {event_id: event.id});
    const resource = await createResourceViaForm(page.request, input);
    await page.goto(`/event/${event.id}/admin?locale=en`, {waitUntil: 'domcontentloaded'});
    await waitForFrontendHydration(page);
    await page.evaluate(() => {document.documentElement.dataset.frontendDocument = 'drivers-context';});
    const navigation: string[] = [];
    page.on('request', request => {
        if (request.isNavigationRequest() && request.frame() === page.mainFrame()) navigation.push(request.url());
    });
    await page.getByRole('button', {name: /Event drivers lists/u}).click();
    const child = page.getByRole('link', {name: resource.title, exact: true});
    await expect(child).toHaveAttribute('href', `${resource.path}`);
    await child.click();
    await expect(page).toHaveURL(`${resource.path}`);
    await expect(page.getByRole('heading', {name: resource.title, exact: true})).toBeVisible();
    await page.locator(`main a[href="/event/${event.id}"]`).first().click();
    await expect(page).toHaveURL(`/event/${event.id}`);
    await page.locator(`main a[href="/event/${event.id}/admin"]`).click();
    await expect(page).toHaveURL(`/event/${event.id}/admin`);
    await page.getByRole('button', {name: /Event drivers lists/u}).click();
    await page.getByRole('link', {name: 'Create new drivers list', exact: true}).click();
    await expect(page).toHaveURL(`/drivers/create?eventId=${event.id}`);
    const title = `Event SPA rides ${randomUUID().slice(0, 8)}`;
    await page.locator('#create-title').fill(title);
    const created = page.waitForResponse(response => response.request().method() === 'POST'
        && new URL(response.url()).pathname === '/api/v1/drivers-lists');
    await page.getByRole('button', {name: 'Create list', exact: true}).click();
    expect((await created).status()).toBe(201);
    await expect(page).toHaveURL(/\/drivers\/[a-f0-9-]+$/u);
    const id = new URL(page.url()).pathname.split('/').pop()!;
    expect((await readDrivers(page.request, id)).currentEventId).toBe(event.id);
    await page.getByRole('button', {name: 'Overview', exact: true}).click();
    await page.getByRole('link', {name: 'Your overview', exact: true}).click();
    await expect(page).toHaveTitle('My Dashboard | Surveyor');
    const owner = page.locator('[data-collection="owner"][data-region="main"]');

    // The shared account can own more than one bounded page of fixtures. Search
    // the exact new child before opening its parent instead of assuming that a
    // randomly named Event sorts onto the first page of the owner collection.
    await owner.getByRole('searchbox').fill(title);
    await owner.getByRole('searchbox').press('Enter');
    await owner.locator(`[data-overview-event="${event.id}"]`).click();
    const card = owner.locator(`[data-id="${id}"]`);
    await expect(card).toBeVisible();
    await card.getByRole('link', {name: title, exact: true}).click();
    await expect(page).toHaveURL(`/drivers/${id}`);
    expect(await page.evaluate(() => document.documentElement.dataset.frontendDocument)).toBe('drivers-context');
    expect(navigation).toEqual([]);
});

/** Inspect selected settings panes at two widths using one unchanged persisted predecessor and a fresh dialog each time.
 * Retain measurements and browser errors without implying that inspection saves a setting. */
test('Drivers settings panes remain usable on desktop and mobile with one persisted fixture', async function compareDriversSettings({page}, info) {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on('pageerror', function captureBrowserError(error) { errors.push(error.message); });
    const {event, resource} = await createDriversSettingsFixture(page, true);
    for (const width of [1280, 390]) {
        await page.setViewportSize({width, height: 900});

        // A fresh dialog resets its presentation state for this viewport while
        // the same read-only persisted predecessor serves every pane.
        const frontend = await openDriversSettingsForE2E(page, resource.path);
        for (const surface of ['General', 'General with image controls', 'Linked event', 'Access', 'Personal permissions', 'Actions'] as const) {
            await selectDriversSettingsSurface(frontend, page, surface, event);
            await captureDriversSettingsPresentation(page, info, `vue-${width}-${surface}`, frontend);
        }
    }
    expect(errors).toEqual([]);
});

/** Exercise each injected settings operation and reload its saved effects, including stale image-token refusal.
 * A separate owned page observes inherited archive state while the original document retains its deletion/navigation witness. */
test('Drivers settings UI saves metadata, audience and Personal policies, images, Event linkage and lifecycle without document replacement', async function exerciseDriversSettings({page}) {
    test.setTimeout(150_000);
    const {event, resource} = await createDriversSettingsFixture(page);
    const apiRoot = `/api/v1/drivers-lists/${resource.id}`;
    const scope = {resourceType: 'drivers', resourceId: resource.id} as const;
    const dialog = await openDriversSettingsForE2E(page, resource.path);
    await page.evaluate(() => { document.documentElement.dataset.frontendDocument = 'drivers-settings-review'; });
    const navigation: string[] = [];
    const confirmations: string[] = [];
    let deletionRequests = 0;
    page.on('request', function captureNavigation(request) {
        if (request.isNavigationRequest() && request.frame() === page.mainFrame()) navigation.push(request.url());
        if (request.method() === 'DELETE' && new URL(request.url()).pathname === apiRoot) deletionRequests++;
    });
    page.on('dialog', async function confirmUserCommand(confirmation) {
        await confirmation.accept();
        confirmations.push(confirmation.message());
    });

    // Metadata has an independent sparse command and retains the same dialog.
    const title = resource.title + ' edited';
    await dialog.locator('[name="title"]').fill(title);
    await dialog.locator('[name="description"]').fill('Updated through Drivers settings');
    const metadataReply = page.waitForResponse(function matchMetadata(response) {
        return response.request().method() === 'PATCH' && new URL(response.url()).pathname === `/api/v1/drivers-lists/${resource.id}/metadata`;
    });
    await dialog.getByRole('button', {name: 'Save properties', exact: true}).click();
    expect((await metadataReply).status()).toBe(200);
    await expect(page.locator('main h1')).toHaveText(title);
    await expect(dialog.locator('[name="title"]')).toBeEnabled();

    // Confirm a local Everyone choice through the shared Access editor and its persisted result.
    await dialog.getByRole('tab', {name: 'Access', exact: true}).click();
    await dialog.getByRole('combobox', {name: 'Who are you setting access for?', exact: true}).selectOption({label: 'Everyone'});
    await (await chooseResourceAbilityForE2E(dialog, 'resource.read')).selectOption('allow');
    await confirmResourceAccessInBrowserForE2E(page, dialog, scope);
    const access = await readResourceAccessForE2E(page.request, scope);
    const everyone = access.policies.find(({baseline}) => baseline.target.kind === 'audience' && baseline.target.audience === 'everyone');
    expect(everyone?.baseline.cells).toContainEqual({capability: 'resource.read', responsibility: 'use', value: 'allow'});

    // Shared-account profiles accumulate across the broad suite. A unique
    // existing account/profile fixture makes the discovered target unambiguous;
    // its owner cleans exact fixture IDs after the real UI removes the grant.

    /** Use the separately owned account/Profile as the real discovered administrator target; its fixture owns exact-identity cleanup. */
    await withProfileWorkflowFixtureForE2E(async function exerciseIndependentAdministrator(fixture) {
        await exerciseDriversAdministratorForE2E(page, resource.id, fixture.account);
    });

    // The actual file chooser supplies bytes to the feature's multipart adapter.
    await dialog.getByRole('tab', {name: 'General', exact: true}).click();
    await dialog.locator('summary').filter({hasText: /^Header image$/u}).click();
    const image = dialog.locator('[data-entity-section="image"]');
    const headerBaseline = await (await page.request.get(`/api/v1/drivers-lists/${resource.id}/header/edit-baseline`,
        {headers: await apiHeaders(page.request)})).json() as DriversHeaderBaselineContract;
    await image.locator('input[type="file"]').setInputFiles('src/public/img/logo.png');
    await observeDriversSettingsCommand(page, resource.id, `${apiRoot}/header`, 'PUT', async function uploadImage() {
        await image.getByRole('button', {name: 'Upload', exact: true}).click();
    });
    const uploadedHeader = (await readDriversSettingsForE2E(page.request, resource.id)).headerUrl!;
    expect(uploadedHeader).toBeTruthy();
    expect(await (await page.request.get(uploadedHeader, {headers: await apiHeaders(page.request)})).body())
        .toEqual(readFileSync('src/public/img/logo.png'));
    expect((await page.request.get(`/drivers/${resource.id}/header`)).status()).toBe(200);
    expect((await page.request.delete(`/api/v1/drivers-lists/${resource.id}/header`, {
        headers: {...await apiHeaders(page.request), 'If-Match': headerBaseline.editToken},
    })).status()).toBe(412);
    await observeDriversSettingsCommand(page, resource.id, `${apiRoot}/header`, 'DELETE', async function removeImage() {
        await image.getByRole('button', {name: 'Remove image', exact: true}).click();
    });
    expect((await readDriversSettingsForE2E(page.request, resource.id)).headerUrl).toBeNull();
    expect((await page.request.get(`/drivers/${resource.id}/header`)).status()).toBe(404);

    await dialog.getByRole('tab', {name: 'Linked event', exact: true}).click();
    await dialog.getByLabel('Search events', {exact: true}).fill(event.title);
    const choice = dialog.locator(`button[data-event-id="${event.id}"]`);
    await expect(choice).toBeVisible();
    await choice.click();
    const association = await reviewResourceAssociationInBrowserForE2E(page, dialog, scope);
    await observeDriversSettingsCommand(page, resource.id, association, 'PATCH', async function saveEvent() {
        await dialog.getByRole('button', {name: 'Save event link', exact: true}).click();
    });
    expect((await readDriversSettingsForE2E(page.request, resource.id)).currentEvent!.id).toBe(event.id);

    await dialog.getByRole('tab', {name: 'Actions', exact: true}).click();
    await observeDriversSettingsCommand(page, resource.id, `${apiRoot}/archive`, 'POST', async function archiveRoot() {
        await dialog.getByRole('button', {name: 'Archive for everyone', exact: true}).click();
    });
    expect((await readDriversSettingsForE2E(page.request, resource.id)).archive.direct).toBe(true);
    await observeDriversSettingsCommand(page, resource.id, `${apiRoot}/restore`, 'POST', async function restoreRoot() {
        await dialog.getByRole('button', {name: 'Restore for everyone', exact: true}).click();
    });
    expect((await readDriversSettingsForE2E(page.request, resource.id)).archive.direct).toBe(false);

    // Reuse this linked fixture to inspect inherited archival independently of
    // the direct archive/restore commands above, then delete the same child.
    expect((await page.request.post(`/api/v1/events/${event.id}/archive`, {headers: await apiHeaders(page.request)})).status()).toBe(200);
    const inherited = await readDriversSettingsForE2E(page.request, resource.id);
    expect(inherited.archive).toMatchObject({direct: false, inherited: true});
    expect(inherited.capabilities.restore).toBe(false);
    await dialog.locator('.modal-header .btn-close').click();
    await page.setViewportSize({width: 390, height: 900});

    // This public heading action refreshes actual detail. It does not promise
    // to invalidate the separate still-fresh Settings cache in this document.
    const detailRead = page.waitForResponse(response => response.request().method() === 'GET'
        && new URL(response.url()).pathname === `/api/v1/drivers-lists/${resource.id}`);
    await page.getByRole('button', {name: 'Refresh', exact: true}).click();
    const refreshedDetail = await detailRead;
    expect(refreshedDetail.status()).toBe(200);
    expect(await refreshedDetail.json()).toMatchObject({inheritedArchived: true, currentEventId: event.id});

    // Inspect the SAME saved child through a fresh real document in this owned
    // browser context. The original page keeps its document/navigation/delete
    // witness and does not acquire a fabricated error or a cache write.
    const inheritedPage = await page.context().newPage();
    try {
        await inheritedPage.setViewportSize({width: 390, height: 900});
        const inheritedDialog = await openDriversSettingsForE2E(inheritedPage, resource.path);
        await inheritedDialog.getByRole('tab', {name: 'Actions', exact: true}).click();
        await expect(inheritedDialog.getByText('This entity is archived with its event. Restore the event before restoring this entity.', {exact: false})).toBeVisible();
        await expect(inheritedDialog.getByRole('button', {name: 'Restore for everyone', exact: true})).toHaveCount(0);
        await expect(inheritedDialog.getByRole('link', {name: 'Open event', exact: true})).toHaveAttribute('href', inherited.archive.eventUrl!);
        await expectUsableFrontendLayout(inheritedDialog);
    } finally { await inheritedPage.close(); }

    await page.bringToFront();
    await expect.poll(() => page.evaluate(() => document.visibilityState === 'visible' && document.hasFocus())).toBe(true);
    const linkPath = '/api/v1/access/drivers/' + resource.id + '/links?offset=0';
    const linkPattern = (url: URL) => url.pathname + url.search === linkPath;
    const releaseLinks = createBrowserReadGate();
    const deliveredLinks = createBrowserReadGate();
    let handlingLinks = false;
    const remove = dialog.getByRole('button', {name: 'Delete permanently', exact: true});
    const previousConfirmations = confirmations.length;

    /** Hold only the new drawer's real initial Links GET and deliver its original server response. */
    async function holdInitialLinks(route: Route): Promise<void> {
        handlingLinks = true;
        try {
            await releaseLinks.promise;
            await route.fulfill({response: await route.fetch()});
        } finally { deliveredLinks.release(); }
    }

    await page.route(linkPattern, holdInitialLinks, {times: 1});
    const actions = dialog.getByRole('tab', {name: 'Actions', exact: true});
    const createLink = dialog.getByRole('button', {name: 'Create link', exact: true});
    try {
        const [initialLinks] = await Promise.all([
            page.waitForRequest(request => request.method() === 'GET' && request.url().endsWith(linkPath), {timeout: 5_000}),
            (async () => {
                await page.getByRole('button', {name: 'Entity settings', exact: true}).click();
                await dialog.getByRole('tab', {name: 'Access', exact: true}).click();
                await dialog.getByRole('tab', {name: 'Permission links', exact: true}).click();
            })(),
        ]);
        await expect(dialog.locator('[data-loading-skeleton="form"]:visible')).toHaveCount(1);
        await expect(createLink).toBeHidden();
        await actions.click();
        await expect(remove).toBeDisabled();
        expect(confirmations).toHaveLength(previousConfirmations);
        expect(deletionRequests).toBe(0);
        const links = page.waitForResponse(response => response.request() === initialLinks, {timeout: 5_000});
        releaseLinks.release();
        expect((await links).status()).toBe(200);
    } finally {
        releaseLinks.release();
        if (handlingLinks) await deliveredLinks.promise;
        await page.unroute(linkPattern, holdInitialLinks);
    }
    await expect(remove).toBeEnabled();
    const deletion = createTranslator('en').t('packing.confirmDelete');
    const [removed] = await Promise.all([
        page.waitForResponse(response => response.request().method() === 'DELETE' && new URL(response.url()).pathname === apiRoot,
            {timeout: 5_000}),
        remove.click(),
        expect.poll(() => confirmations.slice(previousConfirmations)).toEqual([deletion]),
    ]);
    expect(removed.status()).toBe(200);
    await expect(page).toHaveURL('/users/dashboard');
    expect((await page.request.get(`/drivers/${resource.id}`)).status()).toBe(404);
    expect(await page.evaluate(() => document.documentElement.dataset.frontendDocument)).toBe('drivers-settings-review');
    expect(navigation).toEqual([]);
    expect(deletionRequests).toBe(1);
});

for (const width of [390]) {

    /** Compare a separate guest's hidden controls with a crafted assignment refusal after audience grants are removed.
     * A later description-only grant must expose that field alone; independent guest browser state closes in finally. */
    test(`compares restricted Drivers actions and description-only settings at ${width}px`, async function compareRestrictedDrivers({page, browser, baseURL}, info) {
        test.setTimeout(90_000);
        const resource = await driversFixture(page.request);
        const scope = {resourceType: 'drivers', resourceId: resource.id} as const;

        // Keep ordinary Read while withdrawing all fixture Profile contribution and participant Uses.
        await saveResourcePoliciesForE2E(page.request, scope, [{target: {kind: 'audience', audience: 'profile'}, changes: [
            {capability: 'self.contribute', responsibility: 'use', value: 'inherit'},
            {capability: 'items.add', responsibility: 'use', value: 'inherit'},
            {capability: 'participants.read', responsibility: 'use', value: 'inherit'},
            {capability: 'items.own.manage', responsibility: 'use', value: 'deny'},
        ]}]);

        const restricted = await browser.newContext({baseURL, viewport: {width, height: 900}});
        try {
            const joined = await restricted.request.post(`/api/v1/drivers-lists/${resource.id}/guest`, {
                headers: await apiHeaders(restricted.request),
                data: {username: `P3 restricted ${randomUUID().slice(0, 8)}`, email: null},
            });
            expect(joined.status()).toBe(200);
            const participant = await restricted.newPage();
            const deniedView = await readDrivers(restricted.request, resource.id);
            expect(deniedView.capabilities).toMatchObject({selfAssign: false, addItem: false, reorder: false, manageSettings: false});

            await participant.goto(`${resource.path}?locale=en`, {waitUntil: 'domcontentloaded'});
            await waitForFrontendHydration(participant);
            const table = participant.locator('main table');
            await expect(table.locator('tbody tr')).toHaveCount(2);
            await expect(participant.getByRole('button', {name: 'Entity settings', exact: true})).toHaveCount(0);
            await expect(participant.locator('main form:has(input[readonly])')).toHaveCount(0);
            await expect(table.locator('td[data-edit]')).toHaveCount(0);
            await expect(table.getByRole('button', {name: 'Delete item', exact: true})).toHaveCount(0);

            // The shared control withholds unavailable personal commands while
            // the server independently rejects a crafted request.
            await expect(table.getByRole('button', {name: 'Take', exact: true})).toHaveCount(0);
            await presentation(participant, info, `vue-restricted-table`, table,
                ['th', 'td', 'li', 'button']);

            const deniedPath = `/api/v1/drivers-lists/${resource.id}/items/${deniedView.items[0].id}/self-assignment`;
            const rejected = await restricted.request.put(deniedPath, {
                headers: await apiHeaders(restricted.request),
            });
            expect(rejected.status()).toBe(403);
            expect((await readDrivers(restricted.request, resource.id)).items[0].assignedCount).toBe(0);

            // One separately granted Guest field reveals just description Settings on this fixture.
            await saveResourcePoliciesForE2E(page.request, scope, [{target: {kind: 'audience', audience: 'guest'},
                changes: [{capability: 'resource.description.edit', responsibility: 'use', value: 'allow'}]}]);
            const admitted = await readDriversSettingsForE2E(restricted.request, resource.id);
            expect(admitted.editableFields).toEqual(['description']);
            expect(admitted.access).toBeNull();

            const dialog = await openDriversSettingsForE2E(participant, resource.path, 'description');
            await expect(dialog.locator('[name="title"],input[type="file"],[data-permission-search]')).toHaveCount(0);
            await expect(dialog.getByRole('tab')).toHaveCount(0);
            await expect(dialog.getByRole('button', {name: 'Delete permanently', exact: true})).toHaveCount(0);
            await captureDriversSettingsPresentation(participant, info,
                `vue-description-only-settings`, dialog);
            await participant.setViewportSize({width: 1280, height: 900});
            await captureDriversSettingsPresentation(participant, info,
                'vue-description-only-settings-desktop', dialog);
        } finally {
            await restricted.close();
        }
    });
}
