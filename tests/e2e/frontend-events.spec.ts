/**
 * Exercises Event creation, duplication, attendance, late-entry tokens and retained participant-export admission.
 * Real browser and versioned API commands use separately admitted cookie jars and current Session headers;
 * legacy method masks remain distinct from public guest identity and the two required export bits.
 * Saved projections, document requests and phone-width controls provide independent observations after commands.
 * Actor contexts are disposed by their cases; application fixture retirement remains with the configured E2E owners.
 */

import type {
    EventCreatedRegistrationLinkContract,
    EventMetadataContract,
    EventParticipantsContract,
    EventResourceEntryContract,
    EventViewContract,
    GuestRegistrationInputContract,
    PreparedEventRegistrationLinksContract,
    SessionViewContract,
} from '../../src/types/shared/ApiSchemas';
import {expect, test, type APIRequestContext, type Locator} from '@playwright/test';
import {randomUUID} from 'node:crypto';

import {createE2ELogin} from '../factories/e2eCoreFactory';
import {chooseResourceAbilityForE2E, saveResourcePoliciesForE2E} from '../keywords/resources/commands';
import {expectUsableFrontendLayout} from '../keywords/presentation/layout';
import {loginForE2E} from '../keywords/identity/commands';
import {confirmFrontendEventAttendance, createFrontendEventFixture, frontendEventHeaders} from '../keywords/frontendEventE2EKeywords';
import {waitForFrontendHydration} from '../keywords/frontendDynamicKeywords';
import {createTranslator} from '../../src/common/localization/translator';

/** Establish a guest through the real Event identity boundary and require its
 * current Profile to differ from the fixture owner's Profile. */
async function enterIndependentEventGuest(actor: APIRequestContext, owner: APIRequestContext, eventId: string): Promise<string> {
    const input: GuestRegistrationInputContract = {
        username: `P2 independent guest ${randomUUID().slice(0, 8)}`, email: null,
    };
    const created = await actor.post(`/api/v1/events/${eventId}/guest`, {
        headers: await frontendEventHeaders(actor), data: input,
    });
    expect(created.status()).toBe(200);
    const session = await (await actor.get('/api/v1/session')).json() as SessionViewContract;
    const ownerSession = await (await owner.get('/api/v1/session')).json() as SessionViewContract;
    expect(session.kind).toBe('guest');
    expect(session.activeProfile).not.toBeNull();
    expect(ownerSession.activeProfile).not.toBeNull();
    expect(session.activeProfile!.id).not.toBe(ownerSession.activeProfile!.id);
    return session.activeProfile!.id;
}

/** Ordinary dietary words must remain readable as a unit at phone width.
 * Browser ranges inspect the painted text rather than assuming a grid layout. */
async function expectReadableDietaryChoices(surface: Locator): Promise<void> {
    const choices = await surface.locator('.form-check-label').evaluateAll(function inspectChoiceWords(labels) {
        return labels.map(label => {
            const fragmentedWords: string[] = [];

            // A label may wrap between words. Splitting a short authored word
            // across lines instead indicates that its choice column is squeezed.
            const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
            let node: Node | null;
            while ((node = walker.nextNode())) {
                for (const match of node.textContent!.matchAll(/\S+/gu)) {
                    const range = document.createRange();
                    range.setStart(node, match.index!);
                    range.setEnd(node, match.index! + match[0].length);
                    const lines = new Set([...range.getClientRects()].map(rect => Math.round(rect.top)));
                    if (lines.size > 1) fragmentedWords.push(match[0]);
                }
            }
            return {label: label.textContent?.trim(), fragmentedWords};
        });
    });
    expect(choices.length).toBeGreaterThan(0);
    for (const choice of choices) expect(choice.fragmentedWords, choice.label).toEqual([]);

    // Exercise the label association and real hit target without submitting a
    // registration. Restore the initial unchecked value for the later Refresh.
    const vegetarian = surface.getByRole('checkbox', {name: 'Vegetarian', exact: true});
    await expect(vegetarian).not.toBeChecked();
    await surface.getByText('Vegetarian', {exact: true}).click();
    await expect(vegetarian).toBeChecked();
    await vegetarian.uncheck();
    await expect(vegetarian).not.toBeChecked();
}

/**
 * Create through the mounted form, seed saved attendance and compare a fresh duplicate with the retained
 * source.
 */
test('creates and duplicates an Event through multipart SPA commands with native field, image and timezone meaning', async ({page}) => {
    await loginForE2E(page.request, createE2ELogin());
    const title = `P2 SPA creation ${randomUUID().slice(0, 8)}`;
    await page.goto('/event/create?locale=en', {waitUntil: 'domcontentloaded'});
    await waitForFrontendHydration(page);
    await page.setViewportSize({width: 390, height: 900});
    const permissions = page.locator('[data-creation-permissions] .accordion-button');
    await expect(permissions).toHaveAttribute('aria-expanded', 'false');
    await permissions.click();
    await chooseResourceAbilityForE2E(page.locator('#eventForm [data-creation-permissions]'), 'resource.read');
    await expectUsableFrontendLayout(page.locator('#eventForm'));
    await page.evaluate(() => {document.documentElement.dataset.frontendDocument = 'event-create';});
    const documentRequests: string[] = [];

    /** Record main-frame document requests separately from the SPA's admitted API commands. */
    page.on('request', request => {
        if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documentRequests.push(request.url());
    });
    await page.locator('input[name="title"]').fill(title);
    await page.locator('input[name="startDate"]').fill('2030-06-01');
    await page.locator('input[name="endDate"]').fill('2030-06-04');
    await page.locator('input[name="location"]').fill('Event campsite');
    await page.locator('input[name="maxParticipants"]').fill('12');
    await page.locator('input[name="bindingDeadline"]').fill('2030-05-01T12:30');
    await page.locator('input[name="requireDietaryInfo"]').check();
    await page.locator('input[name="headerImg"]').setInputFiles('src/public/img/logo.png');
    const posted = page.waitForResponse(response => response.request().method() === 'POST'
        && new URL(response.url()).pathname === '/api/v1/events');
    await page.getByRole('button', {name: 'Create event', exact: true}).click();
    expect((await posted).status()).toBe(201);
    await expect(page).toHaveURL(/\/event\/[a-f0-9-]+$/u);
    await expect(page.getByRole('heading', {name: title, exact: true})).toBeVisible();
    await expect(page).toHaveTitle(`${title} | Event`);
    const id = new URL(page.url()).pathname.split('/').pop()!;
    const detail = await (await page.request.get(`/api/v1/events/${id}`, {headers: await frontendEventHeaders(page.request)})).json() as EventViewContract;
    expect(detail).toMatchObject({title, startDate: '2030-06-01', endDate: '2030-06-04', maxParticipants: 12,
        location: 'Event campsite', requireDietaryInfo: true});
    expect(detail.bindingDeadline).toBe('2030-05-01T12:30:00.000Z');
    expect(detail.headerUrl).toBe(`/api/v1/events/${id}/header`);
    expect(detail).not.toHaveProperty('invoicePools');
    expect(detail).not.toHaveProperty('participants');
    expect((await page.request.get(detail.headerUrl!, {headers: await frontendEventHeaders(page.request)})).status()).toBe(200);

    // Establish actual attendance through the existing native operation before
    // copying. Both the empty destination and unchanged source must be proved;
    // a zero-count assertion against an empty source would be vacuous.
    expect((await confirmFrontendEventAttendance(page.request, id, {kind: 'save', input: {
            arrivalDate: detail.startDate, departureDate: detail.endDate, dietary: ['MEAT'],
        }})).status()).toBe(200);
    const sourceAttendance = await (await page.request.get(`/api/v1/events/${id}`, {
        headers: await frontendEventHeaders(page.request),
    })).json() as EventViewContract;
    expect(sourceAttendance.registrationCount).toBe(1);
    expect(sourceAttendance.registration).toMatchObject({arrivalDate: detail.startDate,
        departureDate: detail.endDate, dietary: ['MEAT']});

    // Native duplication copies the form values, including its empty rendered
    // datetime-local deadline, while leaving the source image and attendance out.
    await page.getByRole('button', {name: 'Entity settings', exact: true}).click();
    const settings = page.getByRole('dialog');
    await expect(settings).toBeVisible();
    await settings.getByRole('tab', {name: 'Actions', exact: true}).click();
    await settings.getByRole('link', {name: 'Duplicate', exact: true}).click();
    await expect(page).toHaveURL(`/event/${id}/duplicate`);
    await expect(page.locator('input[name="title"]')).toHaveValue(title);
    await expect(page.locator('input[name="bindingDeadline"]')).toHaveValue('');
    await page.locator('input[name="title"]').fill(`${title} copy`);
    const duplicated = page.waitForResponse(response => response.request().method() === 'POST'
        && new URL(response.url()).pathname === '/api/v1/events');
    await page.getByRole('button', {name: 'Create event', exact: true}).click();
    expect((await duplicated).status()).toBe(201);
    await expect(page).toHaveURL(/\/event\/[a-f0-9-]+$/u);
    const copyId = new URL(page.url()).pathname.split('/').pop()!;
    expect(copyId).not.toBe(id);
    await expect(page).toHaveTitle(`${title} copy | Event`);
    const copy = await (await page.request.get(`/api/v1/events/${copyId}`, {headers: await frontendEventHeaders(page.request)})).json() as EventViewContract;
    expect(copy).toMatchObject({title: `${title} copy`, startDate: detail.startDate, endDate: detail.endDate,
        location: detail.location, maxParticipants: 12, registration: null, registrationCount: 0, headerUrl: null, bindingDeadline: null});
    const retainedSource = await (await page.request.get(`/api/v1/events/${id}`, {
        headers: await frontendEventHeaders(page.request),
    })).json() as EventViewContract;
    expect(retainedSource.registrationCount).toBe(1);
    expect(retainedSource.registration).toEqual(sourceAttendance.registration);
    expect(await page.evaluate(() => document.documentElement.dataset.frontendDocument)).toBe('event-create');
    expect(documentRequests).toEqual([]);
});

/**
 * Carry one token through guest navigation, consume it on attendance and update the same saved registration
 * afterward.
 */
test('carries a late-registration token through guest entry and spends it only on registration', async ({page, playwright, baseURL}) => {
    const owner = await playwright.request.newContext({baseURL});
    try {
        const event = await createFrontendEventFixture(owner, true);
        const created = await owner.post(`/api/v1/events/${event.id}/links`, {headers: await frontendEventHeaders(owner), data: {maxUses: 1}});
        expect(created.status()).toBe(200);
        const link = await created.json() as EventCreatedRegistrationLinkContract;
        await page.goto(`/event/${event.id}?regToken=${encodeURIComponent(link.token)}&locale=en`, {waitUntil: 'domcontentloaded'});
        await waitForFrontendHydration(page);
        await page.locator('#guest-name').fill(`P2 guest ${randomUUID().slice(0, 8)}`);

        // Event entry retains its configured native confirmation before identity
        // creation; accepting it must still leave this registration token unused.
        const confirmation = page.waitForEvent('dialog').then(async function acceptEventGuest(dialog) {
            expect(dialog.type()).toBe('confirm');
            expect(dialog.message()).toBe(createTranslator('en').t('auth.eventGuestConfirmation'));
            await dialog.accept();
        });
        await Promise.all([confirmation, page.getByRole('button', {name: 'Continue as guest', exact: true}).click()]);
        await expect(page).toHaveURL(new RegExp(`/event/${event.id}\\?regToken=`));
        await expect(page.locator('#arrivalDate')).toBeVisible();
        const before = await (await owner.get(`/api/v1/events/${event.id}/links`, {headers: await frontendEventHeaders(owner)})).json() as PreparedEventRegistrationLinksContract;
        expect(before.items[0]).toMatchObject({status: 'active', remainingUses: 1, token: link.token});
        await page.setViewportSize({width: 390, height: 900});
        const registrationCard = page.locator('#registrationForm').locator('xpath=ancestor::*[contains(concat(" ",normalize-space(@class)," ")," card ")][1]');
        await expect(registrationCard).toContainText('Register for this event');
        await expect(registrationCard.locator('#arrivalDate')).toHaveAttribute('type', 'date');
        await expect(registrationCard.locator('#departureDate')).toHaveAttribute('type', 'date');
        await expect(registrationCard.getByRole('button', {name: 'Save registration', exact: true})).toBeEnabled();
        await expect(registrationCard.getByRole('checkbox', {name: 'Vegetarian', exact: true})).toBeEnabled();
        await expectUsableFrontendLayout(registrationCard);
        await expectReadableDietaryChoices(registrationCard);
        await page.locator('#arrivalDate').fill('2030-06-01');
        await page.locator('#departureDate').fill('2030-06-04');
        await page.locator('#diet-vegan').check();
        await page.getByRole('button', {name: 'Save registration', exact: true}).click();
        await expect(page.locator('[data-permission-consequence-review]')).toBeVisible();
        await page.locator('[data-event-registration-confirm]').click();
        await expect(page.getByText('Your registration', {exact: true})).toBeVisible();
        const after = await (await owner.get(`/api/v1/events/${event.id}/links`, {headers: await frontendEventHeaders(owner)})).json() as PreparedEventRegistrationLinksContract;
        expect(after.items[0]).toMatchObject({status: 'consumed', remainingUses: 0, token: link.token});
        const firstRegistration = await (await page.request.get(`/api/v1/events/${event.id}`, {
            headers: await frontendEventHeaders(page.request),
        })).json() as EventViewContract;
        expect(firstRegistration.registration?.dietary).toEqual(['VEGAN']);
        await page.locator('#diet-meat').check();
        await page.locator('#diet-fish').check();
        await page.locator('#diet-allergies').check();
        await page.locator('#allergyNotes').fill('Peanuts');

        // A later update reuses the saved registration and does not spend the
        // consumed token again. The existing post-deadline date exception applies.
        await page.locator('#departureDate').fill('2030-06-03');
        const savedUpdate = page.waitForResponse(response => new URL(response.url()).pathname === `/api/v1/events/${event.id}/registration/review`
            && response.request().method() === 'PATCH');
        await page.getByRole('button', {name: 'Update', exact: true}).click();
        await expect(page.locator('[data-permission-consequence-review]')).toBeVisible();
        await page.locator('[data-event-registration-confirm]').click();
        expect((await savedUpdate).status()).toBe(200);
        const roster = await (await owner.get(`/api/v1/events/${event.id}/participants`, {headers: await frontendEventHeaders(owner)})).json() as EventParticipantsContract;
        expect(roster.participants).toHaveLength(1);
        expect(roster.participants[0]?.departureDate).toBe('2030-06-03');
        const updated = await (await page.request.get(`/api/v1/events/${event.id}`, {
            headers: await frontendEventHeaders(page.request),
        })).json() as EventViewContract;
        expect(updated.registration?.id).toBe(firstRegistration.registration?.id);
        expect(updated.registrationCount).toBe(1);
        expect(updated.registration).toMatchObject({departureDate: '2030-06-03',
            dietary: ['MEAT', 'FISH', 'ALLERGIES'], allergyNotes: 'Peanuts'});
    } finally {
        await owner.dispose();
    }
});

/** Exercise a distinct guest's cancellation no-ops, then close cancellation and compare the retained attendance. */
test('preserves own-profile cancellation no-ops and deadline rejection', async ({request, playwright, baseURL}) => {
    const event = await createFrontendEventFixture(request);
    const actor = await playwright.request.newContext({baseURL});
    try {
        await enterIndependentEventGuest(actor, request, event.id);
        const proof = await frontendEventHeaders(actor);
        const input = {arrivalDate: '2030-06-01', departureDate: '2030-06-04', dietary: ['VEGAN' as const]};

        // The nonowner retains the scoped no-op through the reviewed command, including a repeated cancellation.
        expect((await confirmFrontendEventAttendance(actor, event.id, {kind: 'cancel'})).status()).toBe(200);
        expect((await confirmFrontendEventAttendance(actor, event.id, {kind: 'save', input})).status()).toBe(200);
        expect((await confirmFrontendEventAttendance(actor, event.id, {kind: 'cancel'})).status()).toBe(200);
        expect((await confirmFrontendEventAttendance(actor, event.id, {kind: 'cancel'})).status()).toBe(200);
        const detailPath = `/api/v1/events/${event.id}`;
        const cancelled = await (await actor.get(detailPath, {headers: proof})).json() as EventViewContract;
        expect(cancelled.registration).toBeNull();
        expect(cancelled).not.toHaveProperty('registrationCount');
        const ownerProof = await frontendEventHeaders(request);
        const authorizedCount = await (await request.get(detailPath, {headers: ownerProof})).json() as EventViewContract;
        expect(authorizedCount.registrationCount).toBe(0);

        expect((await confirmFrontendEventAttendance(actor, event.id, {kind: 'save', input})).status()).toBe(200);
        const metadata = await (await request.get(`/api/v1/events/${event.id}/metadata`, {headers: ownerProof})).json() as EventMetadataContract;
        expect((await request.patch(`/api/v1/events/${event.id}/metadata`, {
            headers: {...ownerProof, 'If-Match': metadata.editToken}, data: {
                bindingDeadline: '2000-01-01T00:00:00', deadlineTz: 'UTC', allowRegCancelationAfterDeadline: false,
            },
        })).status()).toBe(200);
        const rejected = await confirmFrontendEventAttendance(actor, event.id, {kind: 'cancel'});
        expect(rejected.status()).toBe(403);
        expect(await rejected.json()).toMatchObject({code: 'EVENT_CANCELLATION_CLOSED'});
        const retained = await (await actor.get(`/api/v1/events/${event.id}`, {headers: proof})).json() as EventViewContract;
        expect(retained.registration).toMatchObject(input);
        expect(retained.registrationCount).toBe(1);
    } finally {
        await actor.dispose();
    }
});

/** Compare the settled Coordination, participant information and export grants through the real Event routes. */
test('keeps Event Coordination, participant information and export grants independent', async ({request, playwright, baseURL}) => {
    const event = await createFrontendEventFixture(request);
    const actor = await playwright.request.newContext({baseURL});
    try {
        const profileId = await enterIndependentEventGuest(actor, request, event.id);
        const proof = await frontendEventHeaders(actor);
        const resource = {resourceType: 'event', resourceId: event.id} as const;
        const target = {kind: 'personal', profileId} as const;
        const capabilities = ['assignments.others.manage', 'participants.read', 'resource.export'] as const;
        await saveResourcePoliciesForE2E(request, resource, [{profileId, entry: 'add', changes: []}]);
        let presentedDenial = false;
        for (const variant of [
            {grants: ['assignments.others.manage'], organizer: true, roster: false, exports: false},
            {grants: ['participants.read'], organizer: false, roster: true, exports: false},
            {grants: ['resource.export'], organizer: false, roster: false, exports: true},
            {grants: ['participants.read', 'resource.export'], organizer: false, roster: true, exports: true},
        ] as const) {
            await saveResourcePoliciesForE2E(request, resource, [{target,
                changes: capabilities.map(capability => ({capability, responsibility: 'use',
                    value: variant.grants.some(grant => grant === capability) ? 'allow' : 'inherit'}))}]);

            // The organizer page and deadline links share Coordination; roster and PDF have their own grants.
            const view = await (await actor.get(`/api/v1/events/${event.id}`, {headers: proof})).json() as EventViewContract;
            expect(view.participationActions).toMatchObject({organizer: variant.organizer});
            expect(view.information).toMatchObject({participants: variant.roster, exportParticipants: variant.exports});
            expect((await actor.get(`/event/${event.id}/admin`)).status()).toBe(variant.organizer ? 200 : 403);
            const entry = await (await actor.get(`/api/v1/events/${event.id}/entry?view=admin`, {headers: proof})).json() as EventResourceEntryContract;
            expect(entry.entry.kind).toBe(variant.organizer ? 'render' : 'denied');
            if (entry.entry.kind === 'denied' && !presentedDenial) {
                presentedDenial = true;

                // The admitted denial names a real localized message rather than
                // degrading to a generic failure in either document or Vue entry.
                expect(entry.entry).toEqual({kind: 'denied', status: 403, messageKey: 'api:errors.FORBIDDEN'});
                const deniedDocument = await actor.get(`/event/${event.id}/admin?locale=en`);
                expect(deniedDocument.status()).toBe(403);
                expect(await deniedDocument.text()).toContain(createTranslator('en').t('api:errors.FORBIDDEN'));
            }
            expect((await actor.get(`/api/v1/events/${event.id}/participants`, {headers: proof})).status()).toBe(variant.roster ? 200 : 403);
            expect((await actor.get(`/api/v1/events/${event.id}/links`, {headers: proof})).status()).toBe(variant.organizer ? 200 : 403);
            expect((await actor.get(`/event/${event.id}/export/participants`)).status()).toBe(variant.exports ? 200 : 403);
        }
    } finally {
        await actor.dispose();
    }
});

/** Follow the visible retained PDF action with export and roster rights, then remove export and require refusal. */
test('opens the native participant PDF from shared Event settings without granting administration', async ({request, browser, baseURL}) => {
    const event = await createFrontendEventFixture(request);
    const actor = await browser.newContext({baseURL, viewport: {width: 390, height: 900}});
    const page = await actor.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
        const profileId = await enterIndependentEventGuest(actor.request, request, event.id);
        const resource = {resourceType: 'event', resourceId: event.id} as const;
        await saveResourcePoliciesForE2E(request, resource, [{profileId, entry: 'add', changes: [
            {capability: 'participants.read', responsibility: 'use', value: 'allow'},
            {capability: 'resource.export', responsibility: 'use', value: 'allow'},
        ]}]);
        const proof = await frontendEventHeaders(actor.request);
        const view = await (await actor.request.get(`/api/v1/events/${event.id}`, {headers: proof})).json() as EventViewContract;
        expect(view.preparedSettings).toBe(true);
        expect(view.participationActions).toMatchObject({organizer: false});
        expect(view.information).toMatchObject({participants: true, exportParticipants: true});
        expect((await actor.request.get(`/event/${event.id}/admin`)).status()).toBe(403);
        const anonymous = await browser.newContext({baseURL});
        try {
            const entry = await anonymous.request.get(`/event/${event.id}/export/participants`, {maxRedirects: 0});
            expect(entry.status()).toBe(403);
            expect(entry.headers().location).toBeUndefined();
        } finally { await anonymous.close(); }

        // Exercise the admitted settings action in the running frontend.
        // This actor has no general administration capability.
        {
            await page.goto(`/event/${event.id}?locale=en`, {waitUntil: 'domcontentloaded'});
            await waitForFrontendHydration(page);
            const origin = await page.evaluate(() => performance.timeOrigin);
            const opener = page.getByRole('button', {name: 'Entity settings', exact: true});
            await opener.click();
            const dialog = page.getByRole('dialog');
            const exportLink = dialog.getByRole('link', {
                name: 'Participants (PDF)', exact: true,
            });
            await expect(exportLink).toBeVisible();
            await expect(exportLink).toHaveAttribute('href', `/event/${event.id}/export/participants`);
            await expect(exportLink).toHaveAttribute('target', '_blank');
            await expect(dialog.locator('input:not([type="hidden"]),textarea,select')).toHaveCount(0);
            await expectUsableFrontendLayout(dialog);

            // Follow the actual visible action, including its separate document
            // request, rather than substituting a direct API-only export check.
            const exported = actor.waitForEvent('response', response =>
                new URL(response.url()).pathname === `/event/${event.id}/export/participants`);
            await exportLink.click();
            const document = await exported;
            expect(document.status()).toBe(200);
            expect(document.headers()['content-type']).toContain('application/pdf');
            expect(await page.evaluate(() => performance.timeOrigin)).toBe(origin);
            for (const opened of actor.pages()) if (opened !== page) await opened.close();
            await dialog.locator('.modal-header .btn-close').click();
        }

        // Removing export must remove the action and its admission,
        // while preserving roster access and denying the protected PDF route.
        await saveResourcePoliciesForE2E(request, resource, [{target: {kind: 'personal', profileId}, changes: [
            {capability: 'resource.export', responsibility: 'use', value: 'inherit'},
        ]}]);
        await page.reload({waitUntil: 'domcontentloaded'});
        await waitForFrontendHydration(page);
        await expect(page.getByRole('button', {name: 'Entity settings', exact: true})).toHaveCount(0);
        expect((await actor.request.get(`/api/v1/events/${event.id}/participants`, {headers: proof})).status()).toBe(200);
        expect((await actor.request.get(`/event/${event.id}/export/participants`)).status()).toBe(403);
        expect(errors).toEqual([]);
    } finally {
        await actor.close();
    }
});
