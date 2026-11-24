/**
 * Exercises mounted Event settings, registration, organizer controls and uncertain-delivery recovery against real APIs.
 * Independent metadata commands create stale baselines and deadline changes; current saved projections distinguish
 * browser drafts from acknowledged writes, lexical fields, date instants and retained Access policies.
 * The lost-delivery case forwards the real command before aborting only its response, then requires read recovery.
 * Explicit browser/API contexts and route gates keep their existing case-owned teardown; fixture/database lifecycle
 * remains with the configured E2E preparation and cleanup owners.
 */

import type {
    EventCreatedRegistrationLinkContract,
    EventParticipantsContract,
    EventRegistrationDateBaselineContract,
    EventViewContract,
    NormalizedPermissionAccessEditorContract,
    ProfileManagementContract,
} from '../../src/types/shared/ApiSchemas';
import type {TestVoidCallback} from '../../src/types/tests/TestTypes';
import type {APIRequestContext, Locator, Page} from '@playwright/test';

import {expect, test} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {confirmFrontendEventAttendance, createFrontendEventFixture, frontendEventHeaders} from '../keywords/frontendEventE2EKeywords';
import {dismissFrontendSuccessNotifications, expectUsableFrontendLayout} from '../keywords/presentation/layout';
import {saveResourcePoliciesForE2E, updateEntityMetadataForE2E} from '../keywords/resources/commands';
import {waitForFrontendHydration} from '../keywords/frontendDynamicKeywords';
import {createTranslator} from '../../src/common/localization/translator';

/** Seed attendance through the integrated API, independently of the Vue control
 * being exercised. Each test owns a separately created Event. */
async function registerParticipant(request: APIRequestContext, id: string, allergyNotes = 'Peanuts'): Promise<void> {
    const response = await confirmFrontendEventAttendance(request, id, {kind: 'save', input: {
            arrivalDate: '2030-06-01', departureDate: '2030-06-04',
            dietary: ['VEGAN', 'ALLERGIES', 'COMMENT'], allergyNotes, dietComment: 'No tomatoes',
        }});
    expect(response.status()).toBe(200);
}

/** Inspect persisted results through the independently admitted current projection. */
async function eventView(request: APIRequestContext, id: string): Promise<EventViewContract> {
    const response = await request.get(`/api/v1/events/${id}`, {headers: await frontendEventHeaders(request)});
    expect(response.status()).toBe(200);
    return response.json();
}

/** Open the actual shared settings control after client initialization. No test
 * document, component replacement or HTTP interception supplies the presentation. */
async function openSettings(page: Page): Promise<Locator> {
    await page.getByRole('button', {name: 'Entity settings', exact: true}).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('tab', {name: 'General', exact: true})).toBeVisible();
    return dialog;
}

/** A separate admitted API request changes saved metadata independently of the
 * mounted editor, retaining the same conditional-write and validation boundary. */
async function savedMetadata(request: APIRequestContext, id: string, data: Record<string, unknown>): Promise<void> {
    await updateEntityMetadataForE2E(request, 'events', id, data);
}

for (const scenario of [{locale: 'de', width: 390}] as const) {

    /**
     * Preserve lexical capacity through creation/edit controls and compare the submitted string with saved
     * numeric state.
     */
    test(`retains native lexical Event capacity through blur and sibling edits in ${scenario.locale} at ${scenario.width}px`, async ({page}, info) => {
        test.setTimeout(90_000);
        const event = await createFrontendEventFixture(page.request);
        const messages = createTranslator(scenario.locale);
        await page.setViewportSize({width: scenario.width, height: 900});
        page.on('dialog', dialog => dialog.accept());
        {
            await page.goto(`/event/create?locale=${scenario.locale}`, {waitUntil: 'domcontentloaded'});
            await waitForFrontendHydration(page);
            const creation = page.locator('[name="maxParticipants"]');
            await creation.fill('005');
            await page.locator('[name="title"]').fill('Sibling input retains capacity spelling');
            await expect(creation).toHaveValue('005');
            await expect(creation).toHaveAttribute('type', 'number');
            expect(await creation.getAttribute('min')).toBeNull();

            await page.goto(`/event/${event.id}?locale=${scenario.locale}`, {waitUntil: 'domcontentloaded'});
            await waitForFrontendHydration(page);
            const documentTime = await page.evaluate(() => performance.timeOrigin);
            await page.getByRole('button', {name: messages.t('packing.edit'), exact: true}).click();
            const dialog = page.getByRole('dialog');
            await dialog.locator('summary').filter({hasText: messages.t('event.propertyRegistration')}).click();
            const property = dialog.locator('[name="maxParticipants"]');
            await property.fill('005');
            await dialog.locator('[name="title"]').focus();
            await expect(property).toHaveValue('005');
            await expect(property).toHaveAttribute('type', 'number');
            await expect(property).toHaveAttribute('min', '1');
            await page.setViewportSize({width: 1280, height: 900});
            await expect(property).toBeVisible();
            expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
            await page.setViewportSize({width: scenario.width, height: 900});
            if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
                await dialog.screenshot({path: info.outputPath(`lexical-event-${scenario.locale}-${scenario.width}.png`), animations: 'disabled'});
            }
            const saved = page.waitForResponse(response => response.request().method() === 'PATCH'
                && response.url().endsWith(`/events/${event.id}/metadata`));
            await dialog.getByRole('button', {name: messages.t('packing.saveProperties'), exact: true}).click();
            const receipt = await saved;
            expect(receipt.status()).toBe(200);
            expect(receipt.request().postDataJSON()).toMatchObject({maxParticipants: '005'});
            expect((await eventView(page.request, event.id)).maxParticipants).toBe(5);
            await dismissFrontendSuccessNotifications(page);
            expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentTime);
        }
    });
}

/**
 * Cause a real stale write, inspect false/null comparison wording and explicitly review before the replacement
 * save.
 */
test('distinguishes disabled settings from absent values when reviewing a real stale Event save', async ({page}) => {
    const event = await createFrontendEventFixture(page.request);
    await savedMetadata(page.request, event.id, {requireDietaryInfo: false, allowDietComment: false, location: ''});
    await page.goto(`/event/${event.id}?locale=en`, {waitUntil: 'domcontentloaded'});
    await waitForFrontendHydration(page);
    const dialog = await openSettings(page);
    const localTitle = `Local ${event.title}`;
    const currentTitle = `Remote ${event.title}`;
    await dialog.locator('[name="title"]').fill(localTitle);

    // A separate API command changes the real row after Vue captured its baseline.
    // This must produce an actual conditional rejection, followed by the shared
    // editor's independently admitted current read and three-way comparison.
    await savedMetadata(page.request, event.id, {title: currentTitle});
    const rejected = page.waitForResponse(response => response.request().method() === 'PATCH'
        && new URL(response.url()).pathname === `/api/v1/events/${event.id}/metadata`);
    await dialog.getByRole('button', {name: 'Save properties', exact: true}).click();
    expect((await rejected).status()).toBe(412);
    await expect(dialog.getByRole('heading', {name: 'Changes are available', exact: true})).toBeVisible();
    const title = dialog.getByRole('heading', {name: 'Title *', exact: true, level: 4}).locator('..');
    await expect(title.locator('dd')).toHaveText([event.title, localTitle, currentTitle]);
    for (const label of ['Require dietary info during registration', 'Allow diet comments during registration']) {
        const comparison = dialog.getByRole('heading', {name: label, exact: true, level: 4}).locator('..');
        await expect(comparison.locator('dd')).toHaveText(['No', 'No', 'No']);
    }
    const enabled = dialog.getByRole('heading', {name: 'Allow registration date update after deadline expired', exact: true, level: 4}).locator('..');
    await expect(enabled.locator('dd')).toHaveText(['Yes', 'Yes', 'Yes']);
    const absent = dialog.getByRole('heading', {name: 'Location (optional)', exact: true, level: 4}).locator('..');
    await expect(absent.locator('dd')).toHaveText(['—', '—', '—']);

    // Review is distinct from saving. Choosing the local title must preserve the
    // raw false/null values; the display formatter never becomes a wire codec.
    await title.getByRole('radio', {name: 'Use your change', exact: true}).check();
    await dialog.getByRole('button', {name: 'Review changes', exact: true}).click();
    const saved = page.waitForResponse(response => response.request().method() === 'PATCH'
        && new URL(response.url()).pathname === `/api/v1/events/${event.id}/metadata`);
    await dialog.getByRole('button', {name: 'Save properties', exact: true}).click();
    expect((await saved).status()).toBe(200);
    expect(await eventView(page.request, event.id)).toMatchObject({title: localTitle,
        requireDietaryInfo: false, allowDietComment: false, location: null});
});

/** Compare one ambiguous Berlin deadline with the saved API instant and the reopened mounted date/time controls. */
test('round-trips the saved ambiguous autumn deadline through the actual time zone picker', async ({page}) => {
    test.setTimeout(90_000);
    const event = await createFrontendEventFixture(page.request);
    const savedInstants: Array<string | null> = [];

    // Literal winter, summer and transition conversion vectors live at the direct utility owner.
    const dates = ['2030-10-27T02:30'];
    {
        for (const [index, localDeadline] of dates.entries()) {

            // Compare browser entry with the shared operation's actual saved
            // instant. The ambiguous autumn choice remains with that owner.
            await savedMetadata(page.request, event.id, {bindingDeadline: localDeadline, deadlineTz: 'Europe/Berlin'});
            savedInstants.push((await eventView(page.request, event.id)).bindingDeadline);
            await savedMetadata(page.request, event.id, {bindingDeadline: null, deadlineTz: 'UTC'});
            await page.goto(`/event/${event.id}?locale=en`, {waitUntil: 'domcontentloaded'});
            await waitForFrontendHydration(page);
            let dialog = await openSettings(page);
            await dialog.locator('summary').filter({hasText: /^Dates and time$/u}).click();
            await dialog.locator('[name="bindingDeadline"]').fill(localDeadline);
            await dialog.getByRole('button', {name: 'Time zone', exact: true}).click();
            await dialog.getByLabel('Search time zones', {exact: true}).fill('Europe/Berlin');
            await dialog.locator('ul button').filter({hasText: /^Europe\/Berlin /u}).click();
            await expect(dialog.locator('[name="deadlineTz"]')).toHaveValue('Europe/Berlin');

            const saved = page.waitForResponse(response => response.request().method() === 'PATCH'
                && new URL(response.url()).pathname === `/api/v1/events/${event.id}/metadata`);
            await dialog.getByRole('button', {name: 'Save properties', exact: true}).click();
            expect((await saved).status()).toBe(200);
            const view = await eventView(page.request, event.id);
            expect(view.bindingDeadline).toBe(savedInstants[index]);

            // Reopen from the current server projection, proving local display
            // survives the round trip. The ambiguous autumn choice intentionally
            // compares the shared native result rather than inventing a new rule.
            await dialog.getByRole('button', {name: 'Close', exact: true}).last().click();
            dialog = await openSettings(page);
            await dialog.locator('summary').filter({hasText: /^Dates and time$/u}).click();
            await expect(dialog.locator('[name="bindingDeadline"]')).toHaveValue(localDeadline);
            await expect(dialog.locator('[name="deadlineTz"]')).toHaveValue('Europe/Berlin');
            await dialog.getByRole('button', {name: 'Close', exact: true}).last().click();
        }
    }
    expect(savedInstants).toEqual(['2030-10-27T01:30:00.000Z']);
});

/**
 * Create a bounded registration link, observe clipboard output and revoke it through the actual organizer
 * controls.
 */
test('creates, copies and revokes a link through the organizer controls', async ({page, context}) => {
    const event = await createFrontendEventFixture(page.request);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(`/event/${event.id}/admin?locale=en`, {waitUntil: 'domcontentloaded'});
    await waitForFrontendHydration(page);
    const links = page.locator('.reg-links');
    await links.locator('.accordion-button').click();
    await expect(links).toContainText('No links');
    await links.getByRole('button', {name: 'Create link', exact: true}).click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('input[type="number"]').fill('1');
    await dialog.locator('input[type="datetime-local"]').fill('2030-05-31T12:00');
    await dialog.getByRole('button', {name: 'Create', exact: true}).click();
    await expect(dialog).not.toBeVisible();
    await expect(links.locator('tbody code')).toHaveCount(1);

    const token = (await links.locator('tbody code').innerText()).trim();
    await links.getByRole('button', {name: 'Copy', exact: true}).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(`regToken=${token}`);
    page.once('dialog', confirmation => confirmation.accept());
    await links.getByRole('button', {name: 'Revoke', exact: true}).click();
    await expect(links.locator('tbody .badge')).toHaveText('Revoked');
    await expect(links.locator('tbody code')).toHaveText(token);
    await expect(links.getByRole('button', {name: 'Copy', exact: true})).toBeDisabled();
});

/** Edit attendance, filter only visible rows and refresh open notes before deleting the saved participant. */
test('refreshes open notes from the admitted roster and removes a participant through the browser', async ({page}) => {
    const event = await createFrontendEventFixture(page.request);
    await registerParticipant(page.request, event.id);
    await page.clock.install();
    await page.goto(`/event/${event.id}/admin?locale=en`, {waitUntil: 'domcontentloaded'});
    await waitForFrontendHydration(page);
    const roster = page.locator('.event-participants');
    await roster.locator('.accordion-button').click();
    await expect(roster.locator('tbody tr')).toHaveCount(1);
    await roster.getByRole('button', {name: 'Edit dates', exact: true}).click();
    const dates = page.getByRole('dialog');
    await dates.locator('[name="arrivalDate"]').fill('2030-06-02');
    await dates.getByRole('button', {name: 'Save dates', exact: true}).click();
    await expect(dates).not.toBeVisible();
    const saved = await page.request.get(`/api/v1/events/${event.id}/participants`, {headers: await frontendEventHeaders(page.request)});
    expect(saved.status()).toBe(200);
    const participants = await saved.json() as EventParticipantsContract;
    expect(participants.participants).toHaveLength(1);
    expect(participants.participants[0]!.arrivalDate).toBe('2030-06-02');
    await roster.locator('input[type="text"]').fill('no participant matches');
    await expect(roster.locator('tbody tr')).toHaveCount(0);
    await expect(roster.locator('.js-totals')).toContainText('ALLERGIES: 1');
    await roster.locator('input[type="text"]').clear();
    await roster.getByRole('button', {name: 'Details', exact: true}).click();
    const notes = page.getByRole('dialog');
    await expect(notes).toContainText('Peanuts');
    await expect(notes).toContainText('No tomatoes');

    // Advance the browser's ordinary refresh timer, keeping the actual integrated
    // HTTP read, session admission and persistence. No response is manufactured.
    await registerParticipant(page.request, event.id, 'Lactose');
    const refreshed = page.waitForResponse(response => new URL(response.url()).pathname === `/api/v1/events/${event.id}/participants`
        && response.request().method() === 'GET');
    await page.clock.fastForward(34_000);
    expect((await refreshed).status()).toBe(200);
    await expect(notes).toContainText('Lactose');
    await expect(notes).not.toContainText('Peanuts');
    await notes.getByRole('button', {name: 'Close', exact: true}).click();

    await roster.getByRole('button', {name: 'Delete', exact: true}).click();
    await expect(page.locator('[data-permission-consequence-review]')).toBeVisible();
    await page.locator('[data-event-registration-confirm]').click();
    await expect(roster).toContainText('No participants');
    expect((await eventView(page.request, event.id)).registrationCount).toBe(0);
});

/** Confirm an audience cell and a separate first Personal entry through the mounted shared Access editor. */
test('saves audience and named permissions through the shared Event access editor', async ({page}) => {
    const event = await createFrontendEventFixture(page.request);
    await page.goto(`/event/${event.id}?locale=en`, {waitUntil: 'domcontentloaded'});
    await waitForFrontendHydration(page);
    const dialog = await openSettings(page);
    await dialog.getByRole('tab', {name: 'Access', exact: true}).click();
    const policies = dialog.getByRole('combobox', {name: 'Access', exact: true});
    const participants = dialog.getByRole('combobox', {name: 'Read participants — Local setting', exact: true});
    const review = dialog.locator('[data-permission-review-request]');
    const save = dialog.locator('[data-permission-review-confirm]');

    async function readPolicies(): Promise<NormalizedPermissionAccessEditorContract['policies']> {
        const response = await page.request.get(`/api/v1/access/event/${event.id}`, {headers: await frontendEventHeaders(page.request)});
        expect(response.status()).toBe(200);
        return ((await response.json()) as NormalizedPermissionAccessEditorContract).policies;
    }

    await policies.selectOption({label: 'People with a profile'});
    await participants.selectOption('allow');
    await review.click();
    await save.click();
    await expect.poll(async () => {
        const entries = await readPolicies();
        return entries.find(({baseline}) => baseline.target.kind === 'audience' && baseline.target.audience === 'profile')?.baseline.cells;
    }).toContainEqual({capability: 'participants.read', responsibility: 'use', value: 'allow'});

    // Create the target through the actual Profile command, then choose its exact result from the qualified search.
    const profileName = `P2 delegate ${randomUUID().slice(0, 8)}`;
    expect((await page.request.post('/api/v1/profiles', {
        headers: await frontendEventHeaders(page.request), data: {name: profileName},
    })).status()).toBe(200);
    const profileResponse = await page.request.get('/api/v1/profiles', {headers: await frontendEventHeaders(page.request)});
    expect(profileResponse.status()).toBe(200);
    const ownProfiles = await profileResponse.json() as ProfileManagementContract;
    const profileId = ownProfiles.profiles.find(profile => profile.name === profileName)!.id;
    await dialog.getByRole('button', {name: 'Add person', exact: true}).first().click();
    await dialog.locator('[data-permission-search]').fill(profileName);
    const candidate = dialog.locator('[data-permission-candidate]');
    await expect(candidate.locator('option').filter({hasText: profileName})).toHaveCount(1);
    await candidate.selectOption(profileId);
    await dialog.getByRole('button', {name: 'Add person', exact: true}).last().click();
    await expect(policies.locator('option:checked')).toHaveText(profileName);
    await dialog.getByRole('combobox', {name: 'Edit resource title — Local setting', exact: true}).selectOption('allow');
    await review.click();
    await save.click();
    await expect.poll(async () => {
        const entries = await readPolicies();
        return entries.find(({baseline}) => baseline.target.kind === 'personal' && baseline.target.profileId === profileId)?.baseline.cells;
    }).toContainEqual({capability: 'resource.title.edit', responsibility: 'use', value: 'allow'});
});

/**
 * Follow settings image/lifecycle actions and compare original bytes plus acknowledged archive/schedule
 * projections.
 */
test('uploads, displays and removes an image, then archives, restores, schedules and deletes through settings', async ({page}) => {
    await page.setViewportSize({width: 390, height: 900});
    const event = await createFrontendEventFixture(page.request);
    await savedMetadata(page.request, event.id, {location: 'Changed campsite'});
    await page.goto(`/event/${event.id}?locale=en`, {waitUntil: 'domcontentloaded'});
    await waitForFrontendHydration(page);
    await expect(page.locator('main')).toContainText('Changed campsite');
    let dialog = await openSettings(page);
    await expect(dialog.locator('[name="title"]')).toBeVisible();
    for (const family of ['Dates and time', 'Registration', 'Dietary requirements', 'Header image']) {
        const disclosure = dialog.locator('summary').filter({hasText: new RegExp('^' + family + '$', 'u')});
        await disclosure.focus();
        await disclosure.press('Enter');
    }
    await expect(dialog.locator('input[type="file"]')).toBeVisible();
    await dialog.getByRole('tab', {name: 'Access', exact: true}).click();
    await expect(dialog.getByRole('combobox', {name: 'Read resource — Local setting', exact: true})).toBeVisible();
    for (const width of [1280, 390]) {
        await page.setViewportSize({width, height: 900});
        await expectUsableFrontendLayout(dialog);
    }
    await dialog.getByRole('tab', {name: 'General', exact: true}).click();
    const image = dialog.locator('[data-entity-section="image"]');
    if (!await image.locator('input[type="file"]').isVisible()) await image.locator('summary').click();
    await image.locator('input[type="file"]').setInputFiles('src/public/img/logo.png');
    await image.getByRole('button', {name: 'Upload', exact: true}).click();
    await expect(image.locator('input[type="file"]')).toHaveValue('');
    await expect(image.getByRole('button', {name: 'Remove image', exact: true})).toBeVisible();
    await dialog.getByRole('button', {name: 'Close', exact: true}).last().click();
    const header = page.locator('.card-header > img.card-img-top');
    await expect(header).toBeVisible();
    await expect(header).toHaveJSProperty('naturalWidth', 200);
    const savedImage = await page.request.get(`/event/${event.id}/header`);
    expect(savedImage.status()).toBe(200);
    expect(savedImage.headers()['content-type']).toContain('image/png');
    expect(await savedImage.body()).toEqual(readFileSync('src/public/img/logo.png'));
    const apiImage = await page.request.get(`/api/v1/events/${event.id}/header`, {headers: await frontendEventHeaders(page.request)});
    expect(apiImage.status()).toBe(200);
    expect(await apiImage.body()).toEqual(readFileSync('src/public/img/logo.png'));

    dialog = await openSettings(page);
    await dialog.locator('[data-entity-section="image"] summary').click();
    page.once('dialog', confirmation => confirmation.accept());
    await dialog.getByRole('button', {name: 'Remove image', exact: true}).click();
    await expect(dialog.getByRole('button', {name: 'Remove image', exact: true})).toHaveCount(0);
    await expect(header).toHaveCount(0);
    expect((await page.request.get(`/event/${event.id}/header`)).status()).toBe(404);
    await dialog.getByRole('tab', {name: 'Actions', exact: true}).click();
    page.once('dialog', confirmation => confirmation.accept());
    await dialog.getByRole('button', {name: 'Archive for everyone', exact: true}).click();
    await expect(dialog.getByRole('button', {name: 'Restore for everyone', exact: true})).toBeVisible();
    page.once('dialog', confirmation => confirmation.accept());

    // The independent persisted read must follow the actual committed command,
    // rather than the click handler's asynchronous request dispatch.
    const restored = page.waitForResponse(response => response.request().method() === 'POST'
        && new URL(response.url()).pathname === `/api/v1/events/${event.id}/restore`);
    await dialog.getByRole('button', {name: 'Restore for everyone', exact: true}).click();
    const restoreResponse = await restored;
    expect(restoreResponse.status()).toBe(200);
    await restoreResponse.finished();
    expect((await eventView(page.request, event.id)).archive).toMatchObject({direct: false, autoArchivePaused: true});
    await expect(dialog.getByRole('button', {name: 'Resume automatic archival', exact: true})).toBeVisible();
    page.once('dialog', confirmation => confirmation.accept());
    const resumed = page.waitForResponse(response => response.request().method() === 'PUT'
        && new URL(response.url()).pathname === `/api/v1/events/${event.id}/automatic-archive`);
    await dialog.getByRole('button', {name: 'Resume automatic archival', exact: true}).click();
    const resumeResponse = await resumed;
    expect(resumeResponse.status()).toBe(200);
    await resumeResponse.finished();
    expect((await eventView(page.request, event.id)).archive).toMatchObject({direct: false, autoArchivePaused: false});
    await expect(dialog.getByRole('button', {name: 'Pause automatic archival', exact: true})).toBeVisible();
    await dialog.getByRole('button', {name: 'Pause automatic archival', exact: true}).click();
    await expect(dialog.getByRole('button', {name: 'Resume automatic archival', exact: true})).toBeVisible();
    expect((await eventView(page.request, event.id)).archive).toMatchObject({direct: false, autoArchivePaused: true});

    page.once('dialog', confirmation => confirmation.accept());
    await dialog.getByRole('button', {name: 'Delete permanently', exact: true}).click();
    await expect(page).toHaveURL(/\/users\/dashboard$/u);
    expect((await page.request.get(`/event/${event.id}`)).status()).toBe(404);
});

/**
 * Vary independent post-deadline exceptions, retain rejected drafts and show capacity to a separately admitted
 * guest.
 */
test('keeps deadline rejection drafts, admits independent exceptions and presents a full Event to another actor', async ({page, browser}) => {
    const event = await createFrontendEventFixture(page.request);
    await registerParticipant(page.request, event.id);
    await savedMetadata(page.request, event.id, {bindingDeadline: '2000-01-01T00:00', deadlineTz: 'UTC',
        allowRegDateUpdatesAfterDeadline: false, allowRegDietUpdateAfterDeadline: false, allowRegCancelationAfterDeadline: false});
    expect((await eventView(page.request, event.id)).bindingDeadline).toBe('2000-01-01T00:00:00.000Z');
    await page.goto(`/event/${event.id}?locale=en`, {waitUntil: 'domcontentloaded'});
    await waitForFrontendHydration(page);
    await page.locator('#departureDate').fill('2030-06-03');
    const rejected = page.waitForResponse(response => response.request().method() === 'POST'
        && new URL(response.url()).pathname === `/api/v1/events/${event.id}/registration/review`);
    await page.getByRole('button', {name: 'Update', exact: true}).click();
    expect((await rejected).status()).toBe(403);
    await expect(page.locator('#departureDate')).toHaveValue('2030-06-03');
    expect((await eventView(page.request, event.id)).registration?.departureDate).toBe('2030-06-04');

    // Exercise the dietary exception independently; permitting it must not
    // implicitly permit dates or cancellation. A fresh read owns the saved draft.
    await savedMetadata(page.request, event.id, {allowRegDietUpdateAfterDeadline: true});
    await page.reload({waitUntil: 'domcontentloaded'});
    await waitForFrontendHydration(page);
    await page.locator('#allergyNotes').fill('Lactose');
    const dietaryUpdate = page.waitForResponse(response => response.request().method() === 'PATCH'
        && new URL(response.url()).pathname === `/api/v1/events/${event.id}/registration/review`);
    await page.getByRole('button', {name: 'Update', exact: true}).click();
    await page.locator('[data-event-registration-confirm]').click();
    expect((await dietaryUpdate).status()).toBe(200);
    expect((await eventView(page.request, event.id)).registration).toMatchObject({allergyNotes: 'Lactose', departureDate: '2030-06-04'});

    await savedMetadata(page.request, event.id, {allowRegDateUpdatesAfterDeadline: true,
        allowRegDietUpdateAfterDeadline: false, allowRegCancelationAfterDeadline: true, maxParticipants: 1});
    await page.reload({waitUntil: 'domcontentloaded'});
    await waitForFrontendHydration(page);
    await page.locator('#allergyNotes').fill('Rejected dietary change');
    const dietaryRejection = page.waitForResponse(response => response.request().method() === 'POST'
        && new URL(response.url()).pathname === `/api/v1/events/${event.id}/registration/review`);
    await page.getByRole('button', {name: 'Update', exact: true}).click();
    expect((await dietaryRejection).status()).toBe(403);
    await expect(page.locator('#allergyNotes')).toHaveValue('Rejected dietary change');
    expect((await eventView(page.request, event.id)).registration?.allergyNotes).toBe('Lactose');
    await page.locator('#allergyNotes').fill('Lactose');
    await page.locator('#departureDate').fill('2030-06-03');
    const updated = page.waitForResponse(response => response.request().method() === 'PATCH'
        && new URL(response.url()).pathname === `/api/v1/events/${event.id}/registration/review`);
    await page.getByRole('button', {name: 'Update', exact: true}).click();
    await page.locator('[data-event-registration-confirm]').click();
    expect((await updated).status()).toBe(200);

    // A distinct guest observes capacity without inheriting owner privileges.
    const guestContext = await browser.newContext();
    try {
        const guest = await guestContext.newPage();
        await guest.goto(new URL(`/event/${event.id}/guest?locale=en`, page.url()).href, {waitUntil: 'domcontentloaded'});
        await waitForFrontendHydration(guest);
        await guest.locator('#guest-name').fill(`P2 full guest ${randomUUID().slice(0, 8)}`);

        // Answer only this Event guest-entry warning. The owner's later
        // registration-cancellation confirmation keeps its separate handler.
        const confirmation = guest.waitForEvent('dialog').then(async function acceptEventGuest(dialog) {
            expect(dialog.type()).toBe('confirm');
            expect(dialog.message()).toBe(createTranslator('en').t('auth.eventGuestConfirmation'));
            await dialog.accept();
        });
        await Promise.all([confirmation, guest.getByRole('button', {name: 'Continue as guest', exact: true}).click()]);
        await expect(guest.getByText('This event is full.', {exact: true})).toBeVisible();
        await expect(guest.locator('#registrationForm')).toHaveCount(0);
    } finally {
        await guestContext.close();
    }
    const cancelled = page.waitForResponse(response => response.request().method() === 'PATCH'
        && new URL(response.url()).pathname === `/api/v1/events/${event.id}/registration/review`);
    await page.getByRole('button', {name: 'Cancel registration', exact: true}).click();
    await page.locator('[data-event-registration-confirm]').click();
    expect((await cancelled).status()).toBe(200);
    await expect(page.getByText('Register for this event', {exact: true})).toBeVisible();
    expect((await eventView(page.request, event.id)).registration).toBeNull();
});

/**
 * Hold/lose one real registration response and recover its saved result with a GET while asserting one reviewed PATCH
 * attempt.
 */
test('keeps a pending registration draft and reconciles uncertain delivery without replaying its committed write', async ({page}) => {
    const event = await createFrontendEventFixture(page.request);
    await page.goto(`/event/${event.id}?locale=en`, {waitUntil: 'domcontentloaded'});
    await waitForFrontendHydration(page);
    await page.locator('#arrivalDate').fill('2030-06-01');
    await page.locator('#departureDate').fill('2030-06-04');
    await page.locator('#diet-vegan').check();
    let releaseDelivery!: TestVoidCallback;
    const delivery = new Promise<void>(resolve => { releaseDelivery = resolve; });
    let writes = 0;

    // The real built route/session/controller/database completes the command.
    // Only delivery of its produced response is lost; no application response or
    // persistence fixture is substituted to manufacture a successful workflow.
    await page.route(`**/api/v1/events/${event.id}/registration/review`, async function loseCommandDelivery(route) {
        if (route.request().method() !== 'PATCH') return route.continue();
        writes++;
        const response = await route.fetch();
        expect(response.status()).toBe(200);
        await delivery;
        await route.abort('failed');
    });
    try {
        await page.getByRole('button', {name: 'Save registration', exact: true}).click();
        await page.locator('[data-event-registration-confirm]').click();
        await expect(page.locator('#arrivalDate')).toBeDisabled();
        await expect(page.getByRole('button', {name: 'Save registration', exact: true})).toBeDisabled();
        await expect(page.locator('#departureDate')).toHaveValue('2030-06-04');
        releaseDelivery();

        // Uncertain delivery belongs to the shared page notice. Its recovery
        // action reads saved state without submitting this retained draft again.
        const uncertainty = page.locator('main [data-frontend-notices] .frontend-notification')
            .filter({hasText: 'The result is uncertain. Refresh before trying the change again.'});
        await expect(uncertainty).toHaveCount(1);
        await expect(uncertainty).toBeVisible();
        const refresh = uncertainty.getByRole('button', {name: 'Refresh', exact: true});
        await expect(refresh).toBeVisible();
        const refreshed = page.waitForResponse(response => response.request().method() === 'GET'
            && new URL(response.url()).pathname === `/api/v1/events/${event.id}`);
        await refresh.click();
        expect((await refreshed).status()).toBe(200);
        await expect(page.getByText('Your registration', {exact: true})).toBeVisible();
        await expect(uncertainty).toHaveCount(0);
        await expect(page.locator('#departureDate')).toHaveValue('2030-06-04');
        expect(writes).toBe(1);
        expect((await eventView(page.request, event.id)).registrationCount).toBe(1);
    } finally {
        releaseDelivery();
        await page.unroute(`**/api/v1/events/${event.id}/registration/review`);
    }
});

/** Grant and revoke anonymous source admissions while separately checking Origin and Profile prerequisites. */
test('honors anonymous method grants without changing profile-required operations or origin protection', async ({request, playwright, baseURL}) => {
    const event = await createFrontendEventFixture(request);
    await registerParticipant(request, event.id);
    const own = await eventView(request, event.id);
    const registrationId = own.registration!.id;
    const created = await request.post(`/api/v1/events/${event.id}/links`, {
        headers: await frontendEventHeaders(request), data: {maxUses: 1},
    });
    expect(created.status()).toBe(200);
    const link = await created.json() as EventCreatedRegistrationLinkContract;
    const anonymous = await playwright.request.newContext({baseURL});
    try {
        const proof = await frontendEventHeaders(anonymous);
        const root = `/api/v1/events/${event.id}`;
        const dates = {arrivalDate: '2030-06-02', departureDate: '2030-06-04'};
        const datePath = `${root}/registrations/${registrationId}/dates`;
        const removal = {kind: 'remove', registrationId} as const;
        const resource = {resourceType: 'event', resourceId: event.id} as const;
        const everyone = {kind: 'audience', audience: 'everyone'} as const;
        const capabilities = ['resource.read', 'participants.read', 'event.attendance.read', 'assignments.others.manage'] as const;
        for (const path of ['/participants', '/links']) expect((await anonymous.get(root + path, {headers: proof})).status()).toBe(403);
        expect((await anonymous.get(datePath, {headers: proof})).status()).toBe(403);
        expect((await anonymous.post(`${root}/registration/review`, {headers: proof, data: removal})).status()).toBe(403);
        expect((await anonymous.delete(`${root}/links/${link.id}`, {headers: proof})).status()).toBe(403);

        await saveResourcePoliciesForE2E(request, resource, [{target: everyone,
            changes: capabilities.map(capability => ({capability, responsibility: 'use', value: 'allow'}))}]);
        for (const path of ['/participants', '/links']) {
            const response = await anonymous.get(root + path, {headers: proof});
            expect(response.status()).toBe(200);
            expect(response.headers()['set-cookie']).toBeUndefined();
        }
        const opened = await anonymous.get(datePath, {headers: proof});
        expect(opened.status()).toBe(200);
        const baseline: EventRegistrationDateBaselineContract = await opened.json();
        expect(opened.headers().etag).toBe(baseline.editToken);
        const compared = {...proof, 'If-Match': baseline.editToken};
        expect((await anonymous.patch(datePath, {
            headers: {...compared, Origin: 'https://unrelated.invalid'}, data: dates,
        })).status()).toBe(403);
        expect((await anonymous.patch(datePath, {headers: compared, data: dates})).status()).toBe(200);
        expect((await eventView(request, event.id)).registration?.arrivalDate).toBe('2030-06-02');
        expect((await anonymous.delete(`${root}/links/${link.id}`, {headers: proof})).status()).toBe(200);
        expect((await confirmFrontendEventAttendance(anonymous, event.id, removal)).status()).toBe(200);
        expect((await eventView(request, event.id)).registrationCount).toBe(0);
        expect((await anonymous.get(root, {headers: proof})).status()).toBe(200);
        const missingIssuer = await anonymous.post(`${root}/links`, {headers: proof, data: {maxUses: 1}});
        expect(missingIssuer.status()).toBe(401);
        expect(await missingIssuer.json()).toMatchObject({code: 'EVENT_LINK_ACCOUNT_REQUIRED'});
        await saveResourcePoliciesForE2E(request, resource, [{target: everyone,
            changes: capabilities.map(capability => ({capability, responsibility: 'use', value: 'inherit'}))}]);
        expect((await anonymous.get(root, {headers: proof})).status()).toBe(403);
        expect((await anonymous.get(root + '/participants', {headers: proof})).status()).toBe(403);
        expect((await anonymous.get(root + '/links', {headers: proof})).status()).toBe(403);
        expect((await anonymous.storageState()).cookies).toEqual([]);
    } finally {
        await anonymous.dispose();
    }
});
