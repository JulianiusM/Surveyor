/**
 * Exercise built-application document admission and generated API behavior through real cookie actors, saved resources and browser journeys.
 * Literal diagnostics, narrow projection keys, current method grants and comparison baselines remain separate from document status/locale,
 * identity completion and multipart/binary delivery. Canonical URL variants use the current document owner; they are no live legacy renderer
 * comparison. Fixture setup uses the current versioned commands and the caller's disposable application, without activating normalized permissions.
 */

import type {
    EntityAdministratorProfileOptionsContract,
    EntityDescriptionBaselineContract,
    EntityHeaderBaselineContract,
    EntityResourceEntryContract,
    IdentityResultContract,
    ListOrderBaselineContract,
    ListSettingsContract,
    NormalizedPermissionAccessSaveContract,
    NormalizedPermissionAssociationBaselineContract,
    NormalizedPermissionAssociationChangeContract,
    NormalizedPermissionChangeReviewContract,
    NormalizedPermissionReviewAcknowledgementContract,
    NormalizedPermissionPolicyBaselineContract,
    NormalizedPermissionPolicyEntryContract,
    PackingItemEditBaselineContract,
    PackingListViewContract,
    SessionViewContract,
} from '../../src/types/shared/ApiSchemas';
import {expectApiProblem as expectProblem} from '../keywords/transport/http';
import {frontendDocumentState} from '../keywords/transport/http';
import type {FrontendApiStateHelp, FrontendApiCasesValueStatus} from '../../src/types/tests/TestFrontendTypes';

import type {ListViewWithActions, ListItemViewWithActions} from '../../src/types/server/ListTypes';
import type {FrontendBootstrap} from '../../src/types/shared/FrontendTypes';
import {expect, test, type APIRequestContext, type APIResponse} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {createE2EEvent, createE2ELogin, createE2EPackingList, initialAudienceAllows} from '../factories/e2eCoreFactory';
import {readResourceAccessForE2E, saveResourceAssociationForE2E, saveResourcePoliciesForE2E, updateEntityMetadataForE2E} from '../keywords/resources/commands';
import {commandHeadersForE2E} from '../keywords/transport/http';
import {createProfileForE2E, loginForE2E, registerGuestForE2E, selectProfileForE2E} from '../keywords/identity/commands';
import {createResourceViaForm} from '../keywords/resources/creation';
import {PERM} from '../../src/backend/modules/lib/permissions';
import {waitForFrontendHydration} from '../keywords/frontendDynamicKeywords';
import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';

/** Exercise cookie/session admission through the built application, without a test-only identity shortcut. */
async function bootstrap(request: APIRequestContext): Promise<SessionViewContract> {
    const response = await request.get('/api/v1/session');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/json');
    expect(response.headers()['cache-control']).toContain('no-store');
    const body = await response.json() as SessionViewContract;
    if (body.context === null) {
        expect(body.kind).toBe('anonymous');
        expect(body.csrfToken).toBeNull();
    } else {
        expect(body.context).toBeTruthy();
        expect(body.csrfToken).toBeTruthy();
    }
    expect(response.headers()['x-surveyor-context']).toBe(body.context ?? undefined);
    return body;
}

/** Reproduce browser mutation protections while preserving absent initial session evidence. */
function headersFor(session: SessionViewContract): Record<string, string> {
    const baseUrl = test.info().project.use.baseURL;
    if (!baseUrl) throw new Error('The built API fixture requires its configured application origin.');

    // Sessionless requests use the same origin/custom-header protections as the
    // client. Only actual stored evidence becomes context/CSRF request headers.
    return {Origin: new URL(baseUrl).origin, 'X-Surveyor-Api-Compatibility': apiCompatibility,
        ...(session.context === null ? {} : {'X-Surveyor-Context': session.context, 'X-CSRF-Token': session.csrfToken})};
}

/** Extract the actual document alert; callers retain independent literal wording
 * rather than comparing two URLs rendered by the same frontend. */
function readAdmissionMessages(documents: readonly string[]): (string | null)[] {
    const messages: (string | null)[] = [];
    for (const html of documents) {
        const document = new DOMParser().parseFromString(html, 'text/html');
        messages.push(document.querySelector('main .alert-danger[role="alert"]')?.textContent?.trim() ?? null);
    }
    return messages;
}

/** Submit the same public view/assignment checkbox as the normal creation form. */
async function createApiPackingList(request: APIRequestContext) {
    const input = createE2EPackingList();
    input.permissions = {groups: [], policies: [initialAudienceAllows('profile', 'resource.read', 'self.contribute', 'participants.read')]};
    return createResourceViaForm(request, input);
}

/** Compare the real document and API boundaries after serialized login/profile/guest transitions.
 * Rich controller fixtures cannot prove that inverse owner relations survive session storage. */
async function expectDuplicateEntry(request: APIRequestContext, id: string, title: string, allowed: boolean): Promise<void> {
    const current = await bootstrap(request);
    const document = await request.get(`/packing/${id}/duplicate?locale=en`, {maxRedirects: 0});
    const api = await request.get(`/api/v1/packing-lists/${id}/duplicate`, {headers: headersFor(current)});
    const status = allowed ? 200 : 403;
    expect(document.status()).toBe(status);
    expect(api.status()).toBe(status);
    expect(document.headers().location).toBeUndefined();
    const html = await document.text();
    if (allowed) {
        const projection = await api.json();
        expect(projection).toMatchObject({title});
        expect(Object.hasOwn(projection, 'selectedEvent')).toBe(false);
        expect(frontendDocumentState(html).packingDuplicate).toMatchObject({title});
        expect(html).not.toContain(`value="${title}"`);
    } else {
        await expectProblem(api, 403, 'FORBIDDEN');
        expect(html).not.toContain(`value="${title}"`);
        expect(html).toContain('>Not allowed<');
        expect(html).not.toContain('You do not have permission for this action.');
    }
}

test('preserves canonical packing HTML 404s, standalone guest entry and public duplicate GET admission', async ({page, browser, baseURL}) => {
    await loginForE2E(page.request, createE2ELogin());
    const input = createE2EPackingList();
    input.permissions = {groups: [], policies: [initialAudienceAllows('everyone', 'resource.read', 'resource.duplicate')]};
    const list = await createResourceViaForm(page.request, input);
    const anonymousContext = await browser.newContext({baseURL});
    try {
        const request = anonymousContext.request;
        for (const id of ['not-a-uuid', randomUUID()]) {
            for (const suffix of ['', '/guest', '/duplicate']) {
                const frontend = await request.get(`/packing/${id}${suffix}?locale=de`, {maxRedirects: 0});
                const english = await request.get(`/packing/${id}${suffix}?locale=en`, {maxRedirects: 0});
                expect(frontend.status()).toBe(404);
                expect(english.status()).toBe(404);
                const messages = await page.evaluate(readAdmissionMessages, [await english.text()]);
                expect(messages).toEqual(['packing not found']);
                expect(frontend.headers()['content-type']).toContain('text/html');
                const html = await frontend.text();
                expect(html).toContain('Packliste nicht gefunden.');
                expect(html).toContain('class="card-header text-center bg-dark text-light"');

                // Check the error card's actual Home action, rather than a shell
                // navigation link that happens to reach the same overview URL.
                expect(html).toMatch(/<a\b(?=[^>]*class="btn btn-primary")(?=[^>]*href="\/")[^>]*>/);
            }
        }
        const unknown = await request.get('/missing-cutover-page', {maxRedirects: 0});
        expect(unknown.status()).toBe(404);
        expect(unknown.headers()['content-type']).toContain('text/html');
        expect(await unknown.text()).toContain('surveyor-frontend');
        const create = await request.get('/packing/create?locale=de', {maxRedirects: 0});
        expect(create.status()).toBe(302);
        expect(create.headers().location).toContain('/users/login?');
        expect(create.headers().location).toContain('locale=de');
        const nativeDetail = await request.get(list.path, {maxRedirects: 0});
        const detail = await request.get(`/packing/${list.id}?locale=de`, {maxRedirects: 0});
        expect(detail.status()).toBe(nativeDetail.status());
        expect(detail.status()).toBe(200);
        const guestPage = await request.get(`/packing/${list.id}/guest?locale=de`);
        const guestHtml = await guestPage.text();
        expect(guestHtml).toContain(list.title);
        expect(guestHtml).not.toContain('Two person tent');
        expect(guestHtml).toContain('data-frontend-initial-loading');
        expect(guestHtml).not.toContain('id="guest-name"');

        // Explicit Everyone Read plus Duplicate admits the copy. Creation still needs an account.
        const nativeDuplicate = await request.get(`${list.path}/duplicate`);
        const duplicate = await request.get(`/packing/${list.id}/duplicate?locale=de`);
        expect(duplicate.status()).toBe(nativeDuplicate.status());
        expect(duplicate.status()).toBe(200);
        const duplicateHtml = await duplicate.text();
        expect(frontendDocumentState(duplicateHtml).packingDuplicate).toMatchObject({title: list.title});
        expect(duplicateHtml).not.toContain('id="create-title"');
        expect(duplicateHtml).toContain('Two person tent');
        expect(duplicateHtml).toContain('Interaktive Funktionen dieser Website benötigen JavaScript.');
        expect(duplicateHtml).toContain('id="surveyor-frontend-javascript-required"');
        const anonymous = await bootstrap(request);
        expect((await request.get(`/api/v1/packing-lists/${list.id}/duplicate`, {headers: headersFor(anonymous)})).status()).toBe(200);
        const detailEntry = await request.get(`/api/v1/packing-lists/${list.id}/entry?view=detail`, {headers: headersFor(anonymous)});
        expect(await detailEntry.json()).toEqual({entry: {kind: 'render'}, guest: null});
        const guestEntry = await request.get(`/api/v1/packing-lists/${list.id}/entry?view=guest`, {headers: headersFor(anonymous)});
        expect(await guestEntry.json()).toEqual({entry: {kind: 'render'}, guest: {id: list.id, title: list.title}});
        const duplicateReturn = `/packing/${list.id}/duplicate?locale=de`;
        const createEntry = await request.get('/api/v1/packing-lists/create-entry', {
            headers: headersFor(anonymous), params: {returnTo: duplicateReturn},
        });
        expect(await createEntry.json()).toEqual({entry: {kind: 'redirect',
                url: `/users/login?next=${encodeURIComponent(duplicateReturn)}`,
                notice: {kind: 'info', messageKey: 'auth.accountRequired'}}, context: null});
        await expectProblem(await request.get('/api/v1/packing-lists/create-context', {headers: headersFor(anonymous)}), 401, 'AUTH_REQUIRED');
        const ownerGuest = await page.request.get(`/packing/${list.id}/guest?locale=en`, {maxRedirects: 0});
        expect(ownerGuest.status()).toBe(302);
        expect(ownerGuest.headers().location).toBe(`/packing/${list.id}?locale=en`);
        expect((await page.request.get('/packing/create')).status()).toBe(200);
    } finally {
        await anonymousContext.close();
    }
});

test('creation and duplicate entries drop missing or forbidden initial events before standalone submission', async ({page}) => {
    await loginForE2E(page.request, createE2ELogin());
    const event = await createResourceViaForm(page.request, createE2EEvent());
    const input = createE2EPackingList();
    input.permissions = {groups: [], policies: [initialAudienceAllows('everyone', 'resource.read', 'resource.duplicate')]};
    const list = await createResourceViaForm(page.request, input);

    /** Both document adapters and the authored API read must seed the same admitted
     * event. The duplicate source's own membership is never a destination default. */
    async function expectSelection(eventId: string, expectedId: string | null): Promise<void> {
        const current = await bootstrap(page.request);
        for (const duplicate of [false, true]) {
            const path = duplicate ? `/packing/${list.id}/duplicate` : '/packing/create';
            const frontend = await page.request.get(`${path}?eventId=${eventId}&locale=en`);
            expect(frontend.status()).toBe(200);
            const state = frontendDocumentState(await frontend.text());
            const selection = duplicate ? state.packingDuplicate?.selectedEvent : state.packingSelectedEvent;
            expect(selection?.id ?? null).toBe(expectedId);
            const apiPath = duplicate ? `/api/v1/packing-lists/${list.id}/duplicate` : '/api/v1/packing-lists/create-entry';
            const api = await page.request.get(apiPath, {headers: headersFor(current), params: {eventId}});
            expect(api.status()).toBe(200);
            expect((await api.json()).selectedEvent?.id ?? null).toBe(expectedId);
        }
    }

    await expectSelection(event.id, event.id);

    // A different active profile has no attachment grant to the first profile's
    // event. Public duplication of the source remains independently permitted.
    const profileName = `Selection ${randomUUID().slice(0, 8)}`;
    await createProfileForE2E(page.request, profileName);
    const profiles = await bootstrap(page.request);
    const profile = profiles.profiles.find(candidate => candidate.name === profileName)!;
    expect(profile).toBeTruthy();
    await selectProfileForE2E(page.request, profile.id);
    await expectSelection(event.id, null);

    // All six lexical/missing/forbidden selection branches and revocation live
    // at the real reader/controller owner in packing-management-api integration.

    const current = await bootstrap(page.request);

    await page.goto(`/packing/create?eventId=${event.id}&locale=en`);
    await waitForFrontendHydration(page);
    await expect(page.locator('#frontend-locale')).toBeEnabled();
    await expect(page.locator('#create-event-button')).toHaveText('No event');
    await page.locator('#create-title').fill(`Frontend standalone ${randomUUID().slice(0, 8)}`);
    await page.locator('tbody tr').first().locator('input').first().fill('Tent');
    const submitted = page.waitForResponse(response => response.request().method() === 'POST'
        && new URL(response.url()).pathname === '/api/v1/packing-lists');
    await page.getByRole('button', {name: 'Create list', exact: true}).click();
    const created = await submitted;
    expect(created.status()).toBe(201);
    const frontendId = (await created.json()).id as string;
    const frontendView = await page.request.get(`/api/v1/packing-lists/${frontendId}`, {headers: headersFor(current)});
    expect((await frontendView.json()).currentEventId).toBeNull();
});

test('uses one duplicate admission for serialized account login, profile switch, guest return and anonymous audience grants', async ({request, browser, baseURL}) => {
    await loginForE2E(request, createE2ELogin());
    const suffix = randomUUID().slice(0, 8);
    const ownerName = `Audience owner ${suffix}`;
    await createProfileForE2E(request, ownerName);
    const ownerSession = await bootstrap(request);
    const ownerProfile = ownerSession.profiles.find(profile => profile.name === ownerName)!;
    expect(ownerProfile).toBeTruthy();
    await selectProfileForE2E(request, ownerProfile.id);
    const input = createE2EPackingList();
    input.form.title = `Audience-only duplicate ${suffix}`;
    const list = await createResourceViaForm(request, input);

    const accountLogin = await browser.newContext({baseURL});
    const accountSwitch = await browser.newContext({baseURL});
    const guestReturn = await browser.newContext({baseURL});
    const anonymous = await browser.newContext({baseURL});
    try {

        // Neither account reader owns this list: ordinary login selects the seeded
        // default profile, and a native profile change reloads a distinct third profile.
        await loginForE2E(accountLogin.request, createE2ELogin());
        expect((await bootstrap(accountLogin.request)).activeProfile!.id).not.toBe(ownerProfile.id);
        await loginForE2E(accountSwitch.request, createE2ELogin());
        const readerName = `Audience reader ${suffix}`;
        await createProfileForE2E(accountSwitch.request, readerName);
        const reader = (await bootstrap(accountSwitch.request)).profiles.find(profile => profile.name === readerName)!;
        await selectProfileForE2E(accountSwitch.request, reader.id);

        // The emailed capability path reloads a stored guest profile without relying
        // on the richer object returned during initial registration. No mailbox is used.
        const beforeGuest = await bootstrap(guestReturn.request);
        const registered = await guestReturn.request.post(`/api/v1/packing-lists/${list.id}/guest`, {
            headers: {...headersFor(beforeGuest), 'X-Surveyor-Api-Compatibility': beforeGuest.deployment.apiCompatibility},
            data: {username: `Audience guest ${suffix}`, email: null},
        });
        expect(registered.status()).toBe(200);
        const guestIdentity = await registered.json() as IdentityResultContract;
        expect(guestIdentity.personalLink).toBeTruthy();
        await guestReturn.clearCookies();
        const personal = new URL(guestIdentity.personalLink!, baseURL);
        expect((await guestReturn.request.get(personal.pathname + personal.search, {maxRedirects: 0})).status()).toBe(302);

        const audiences = ['fullAccount', 'profile', 'guest', 'everyone'] as const;
        for (const selected of [...audiences, 'none'] as const) {
            await saveResourcePoliciesForE2E(request, {resourceType: 'packing', resourceId: list.id}, audiences.map(audience => ({
                target: {kind: 'audience', audience},
                changes: (['resource.read', 'resource.duplicate'] as const).map(capability => ({capability,
                    responsibility: 'use', value: selected === audience ? 'allow' : 'inherit'})),
            })));

            // All four real Session shapes exercise the same Read plus independent Duplicate gate.
            const fullAccount = selected === 'fullAccount' || selected === 'profile' || selected === 'everyone';
            await expectDuplicateEntry(accountLogin.request, list.id, input.form.title, fullAccount);
            await expectDuplicateEntry(accountSwitch.request, list.id, input.form.title, fullAccount);
            await expectDuplicateEntry(guestReturn.request, list.id, input.form.title,
                selected === 'guest' || selected === 'profile' || selected === 'everyone');
            await expectDuplicateEntry(anonymous.request, list.id, input.form.title, selected === 'everyone');
        }
    } finally {
        await accountLogin.close();
        await accountSwitch.close();
        await guestReturn.close();
        await anonymous.close();
    }
});

test('checks attached Packing Read, Duplicate and account-only creation independently', async ({page, browser, baseURL}) => {
    await loginForE2E(page.request, createE2ELogin());
    const list = await createApiPackingList(page.request);
    const eventInput = createE2EEvent();
    eventInput.permissions = {groups: [], policies: [
        {target: {kind: 'audience', audience: 'profile'}, cells: [
            {capability: 'resource.read', responsibility: 'use', value: 'inherit'},
        ]},
    ]};
    const event = await createResourceViaForm(page.request, eventInput);
    const guestContext = await browser.newContext({baseURL});
    try {
        await registerGuestForE2E(guestContext.request, 'packing-lists', list.id, {username: `HTML guest ${randomUUID().slice(0, 8)}`, email: null});
        const guest = await bootstrap(guestContext.request);
        const resource = {resourceType: 'packing', resourceId: list.id} as const;
        const documentPath = `/packing/${list.id}`;
        const detailPath = `/api/v1/packing-lists/${list.id}`;
        const entryPath = `${detailPath}/entry?view=detail`;
        const deniedEntry = {entry: {kind: 'denied', status: 403, messageKey: 'api:errors.FORBIDDEN'}, guest: null};

        /** Read the ordinary document response without following a redirect or disclosing list content through its shell. */
        async function readPackingShell(): Promise<number> {
            const response = await guestContext.request.get(documentPath, {maxRedirects: 0});
            const html = await response.text();

            // The cached entry decision can allow an empty shell before fresh detail authorizes any list content.
            expect([200, 403]).toContain(response.status());
            expect(html).not.toContain(list.title);
            expect(html).not.toContain('Two person tent');
            return response.status();
        }

        /** Read this same Session's typed page-entry receipt independently from the fresh detail request. */
        async function readPackingEntry(): Promise<EntityResourceEntryContract> {
            const response = await guestContext.request.get(entryPath, {headers: headersFor(guest)});
            expect(response.status()).toBe(200);
            return response.json();
        }

        expect(await saveResourceAssociationForE2E(page.request, resource, {eventId: event.id, expectedEventId: null}))
            .toEqual({changed: true, eventId: event.id});
        await saveResourcePoliciesForE2E(page.request, resource, [{target: {kind: 'audience', audience: 'profile'},
            changes: [{capability: 'resource.read', responsibility: 'use', value: 'inherit'}]}]);
        const frontendDenied = await guestContext.request.get(`/packing/${list.id}?locale=de`, {maxRedirects: 0});
        const englishDenied = await guestContext.request.get(`/packing/${list.id}?locale=en`, {maxRedirects: 0});
        expect(frontendDenied.status()).toBe(403);
        expect(englishDenied.status()).toBe(403);
        const messages = await page.evaluate(readAdmissionMessages, [await englishDenied.text()]);
        expect(messages).toEqual(['You do not have permission for this action.']);
        const deniedHtml = await frontendDenied.text();
        expect(deniedHtml).toContain('Du hast keine Berechtigung für diese Aktion.');
        expect(deniedHtml).not.toContain(list.title);
        expect(deniedHtml).not.toContain('Two person tent');
        expect(await readPackingEntry()).toEqual(deniedEntry);

        // This owner keeps independent Read. A guest's explicitly allowed Read still grants no Duplicate Use.
        expect((await page.request.get(documentPath)).status()).toBe(200);
        const target = {kind: 'audience', audience: 'guest'} as const;
        await saveResourcePoliciesForE2E(page.request, resource, [{target,
            changes: [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]}]);
        await expect.poll(readPackingShell).toBe(200);
        await expect.poll(readPackingEntry).toEqual({entry: {kind: 'render'}, guest: null});
        await expectDuplicateEntry(guestContext.request, list.id, list.title, false);

        await saveResourcePoliciesForE2E(page.request, resource, [{target, changes: [
            {capability: 'resource.read', responsibility: 'use', value: 'inherit'},
            {capability: 'resource.duplicate', responsibility: 'use', value: 'allow'},
        ]}]);
        // Fresh data and copy admission deny immediately. The document and typed entry may still hold the earlier lease.
        await expectProblem(await guestContext.request.get(detailPath, {headers: headersFor(guest)}), 403, 'FORBIDDEN');
        await readPackingShell();
        await expectDuplicateEntry(guestContext.request, list.id, list.title, false);
        await expect.poll(readPackingShell).toBe(403);
        await expect.poll(readPackingEntry).toEqual(deniedEntry);
        await saveResourcePoliciesForE2E(page.request, resource, [{target,
            changes: [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]}]);
        await expectDuplicateEntry(guestContext.request, list.id, list.title, true);
        const create = await guestContext.request.get('/packing/create', {maxRedirects: 0});
        expect(create.status()).toBe(302);
        const creation = {title: 'Guest copy', description: null, eventId: null,
            permissions: {policies: [], groups: []},
            items: [{title: 'Tent', description: null, maxAssignees: 1, requiredByAll: false}]};
        await expectProblem(await guestContext.request.post('/api/v1/packing-lists', {
            headers: {...headersFor(guest), 'X-Surveyor-Api-Compatibility': guest.deployment.apiCompatibility}, data: creation,
        }), 403, 'FORBIDDEN');

        // An independently readable child keeps both its own detail and the viewer's distinct Event disclosure boundary.
        const eventPath = `/api/v1/events/${event.id}`;
        const ownerHeaders = await commandHeadersForE2E(page.request);
        await expectProblem(await guestContext.request.get(eventPath, {headers: headersFor(guest)}), 403, 'FORBIDDEN');
        expect((await page.request.post(`${eventPath}/archive`, {headers: ownerHeaders})).status()).toBe(200);
        const ownerDetail = await page.request.get(detailPath, {headers: ownerHeaders});
        expect(ownerDetail.status()).toBe(200);
        expect(await ownerDetail.json()).toMatchObject({currentEventId: event.id, currentEventUrl: event.path,
            archived: false, inheritedArchived: true});
        const guestDetail = await guestContext.request.get(detailPath, {headers: headersFor(guest)});
        expect(guestDetail.status()).toBe(200);
        expect(await guestDetail.json()).toMatchObject({id: list.id, currentEventId: null, currentEventUrl: null,
            archived: false, inheritedArchived: false});
        expect(await guestDetail.text()).not.toContain(event.id);
    } finally {
        await guestContext.close();
    }
});

test('keeps exact duplicate destinations including query context through account-only submission', async ({request, browser, baseURL}) => {
    await loginForE2E(request, createE2ELogin());
    const input = createE2EPackingList();
    input.permissions = {groups: [], policies: [initialAudienceAllows('everyone', 'resource.read', 'resource.duplicate')]};
    const list = await createResourceViaForm(request, input);
    const event = await createResourceViaForm(request, createE2EEvent());
    const anonymous = await browser.newContext({baseURL});
    try {

        // A fresh anonymous SPA receives the same account decision; its exact frontend
        // source URL is bounded by the existing frontend return owner rather than inferred.
        await anonymous.clearCookies();
        const session = await bootstrap(anonymous.request);
        const frontendReturn = `/packing/${list.id}/duplicate?eventId=${event.id}&locale=de`;
        const entry = await anonymous.request.get('/api/v1/packing-lists/create-entry', {
            headers: headersFor(session), params: {returnTo: frontendReturn},
        });
        expect((await entry.json()).entry).toMatchObject({kind: 'redirect',
            url: `/users/login?next=${encodeURIComponent(frontendReturn)}`,
            notice: {kind: 'info', messageKey: 'auth.accountRequired'}});
        const forbidden = await anonymous.request.get('/api/v1/packing-lists/create-entry', {
            headers: headersFor(session), params: {returnTo: 'https://outside.invalid/duplicate'},
        });
        expect(new URL((await forbidden.json()).entry.url, baseURL).searchParams.get('next')).toBe('/users/dashboard');

        // Use the actual mounted identity owner: the declared API command
        // returns the prepared identity, and the client retains its exact next/notice.
        const identityPage = await anonymous.newPage();
        await identityPage.goto(`/users/login?next=${encodeURIComponent(frontendReturn)}&locale=de`);
        await waitForFrontendHydration(identityPage);
        const credentials = createE2ELogin();
        await identityPage.locator('#username').fill(credentials.username);
        await identityPage.locator('#password').fill(credentials.password);
        const signedIn = identityPage.waitForResponse(response => response.request().method() === 'POST'
            && new URL(response.url()).pathname === '/api/v1/auth/login');
        await identityPage.locator('#frontend-main form').first().locator('button[type="submit"]').click();
        const loginResponse = await signedIn;
        expect(loginResponse.status()).toBe(200);
        const loginResult = await loginResponse.json() as IdentityResultContract;
        expect(loginResult.session.locale).toBe(loginResponse.request().headers()['x-surveyor-locale']);
        await expect(identityPage).toHaveURL(new URL(frontendReturn, baseURL).href);

        // The command receipt uses its explicit presentation header. Identity
        // adoption then reads the authoritative cookie session without an old
        // locale header, so that read owns the settled notice's selected language.
        const loggedIn = await bootstrap(anonymous.request);
        expect(loggedIn).toMatchObject({kind: 'account', context: loginResult.session.context, locale: 'en'});
        await expect(identityPage.locator('#frontend-locale')).toHaveValue(loggedIn.locale);
        await expect(identityPage.getByText('Login successful', {exact: true})).toBeVisible();
        const logoutReturn = '/?locale=en';
        await identityPage.goto(logoutReturn);
        await waitForFrontendHydration(identityPage);
        await identityPage.locator('header .dropdown-toggle').filter({hasText: loggedIn.activeProfile!.name}).click();
        const loggedOut = identityPage.waitForResponse(response => response.request().method() === 'POST'
            && new URL(response.url()).pathname === '/api/v1/auth/logout');
        await identityPage.getByRole('button', {name: 'Logout', exact: true}).click();
        expect((await loggedOut).status()).toBe(200);
        await expect(identityPage).toHaveURL(new URL(logoutReturn, baseURL).href);
        await expect(identityPage.getByText('Logout successful', {exact: true})).toBeVisible();
        expect((await bootstrap(anonymous.request)).kind).toBe('anonymous');
    } finally {
        await anonymous.close();
    }
});

test('renders invalid guest capability links as 401 HTML with guest-specific wording', async ({page}) => {
    const id = randomUUID();
    const token = randomUUID();
    const native = await page.request.get(`/guest/${id}/login/${token}`, {maxRedirects: 0});
    const frontend = await page.request.get(`/guest/${id}/login/${token}?locale=en`, {maxRedirects: 0});
    expect(native.status()).toBe(401);
    expect(frontend.status()).toBe(native.status());
    expect(frontend.headers()['content-type']).toContain('text/html');
    const html = await frontend.text();
    expect(html).toContain('Invalid or mismatched token');
    expect(html).not.toContain('Your session has expired');
    expect(html).toContain('"pageEntry":{"kind":"denied","status":401,"messageKey":"auth.invalidGuestLink"}');
    await page.goto(`/guest/${id}/login/${token}?locale=en`);
    await waitForFrontendHydration(page);
    await expect(page.locator('#frontend-locale')).toBeEnabled();

    // A reactive locale change proves this is the hydrated error surface, not merely the
    // server's initial Error card before the production decoder and route owner run.
    await page.locator('#frontend-locale').selectOption('de');
    await expect(page.locator('#frontend-main h1')).toHaveText('Fehler');
    await expect(page.locator('#frontend-main')).toContainText('Ungültiger oder nicht passender Token');
    await expect(page.locator('#frontend-main form')).toHaveCount(0);
});

test('runs the expiry/logout document journey before invalid stored identity becomes an API problem', async ({request, browser, baseURL}) => {
    await loginForE2E(request, createE2ELogin());
    const original = await bootstrap(request);
    const profileName = `Expiry profile ${randomUUID().slice(0, 8)}`;
    await createProfileForE2E(request, profileName);
    const profile = (await bootstrap(request)).profiles.find(value => value.name === profileName)!;
    expect(profile).toBeTruthy();
    const documentContext = await browser.newContext({baseURL});
    const apiContext = await browser.newContext({baseURL});
    try {
        for (const request of [documentContext.request, apiContext.request]) {
            await loginForE2E(request, createE2ELogin());
            await selectProfileForE2E(request, profile.id);
            expect((await bootstrap(request)).activeProfile!.id).toBe(profile.id);
        }

        // Detach the profile through its real owner workflow while the two other
        // sessions retain the old serialized profile. No session fixture or DB mutation
        // bypasses middleware, persistence or the application's identity ownership check.
        await selectProfileForE2E(request, profile.id);
        const headers = await commandHeadersForE2E(request);
        const reviewed = await request.post('/api/v1/profiles/current/deactivation-review', {headers, data: {name: profileName}});
        expect(reviewed.status()).toBe(200);
        const {reviewToken, prospectiveGroupIds} = await reviewed.json();
        expect((await request.post('/api/v1/profiles/current/deactivate', {headers,
            data: {name: profileName, acknowledgement: {reviewToken, prospectiveGroupIds}}})).status()).toBe(200);
        const expiredDocument = await documentContext.request.get('/help', {maxRedirects: 0});
        expect(expiredDocument.status()).toBe(302);
        expect(expiredDocument.headers()['content-type']).not.toContain('application/json');
        const expiryPage = await documentContext.request.get(expiredDocument.headers().location!);
        expect(expiryPage.headers()['content-type']).toContain('text/html');
        expect(await expiryPage.text()).toContain('Session has expired');
        expect((await bootstrap(documentContext.request)).kind).toBe('anonymous');
        await expectProblem(await apiContext.request.get('/api/v1/session'), 401, 'AUTH_REQUIRED');

        // API admission is read-only, including invalid stored identity. The
        // existing native logout owner deliberately clears it before reuse.
        await expectProblem(await apiContext.request.get('/api/v1/session'), 401, 'AUTH_REQUIRED');
        expect((await apiContext.request.get('/users/logout', {maxRedirects: 0})).status()).toBe(302);
        expect((await bootstrap(apiContext.request)).kind).toBe('anonymous');
    } finally {
        await documentContext.close();
        await apiContext.close();
        await selectProfileForE2E(request, original.activeProfile!.id);
    }
});

test('JavaScript-disabled interactive pages expose skeletons and notices while static Help navigation and GET search stay usable', async ({browser, baseURL}) => {
    const context = await browser.newContext({baseURL, javaScriptEnabled: false});
    try {
        await loginForE2E(context.request, createE2ELogin());
        const page = await context.newPage();
        for (const locale of ['en', 'de']) {
            await page.goto(`/packing/create?locale=${locale}`);
            await expect(page.locator('#surveyor-frontend-javascript-required')).toContainText(locale === 'de'
                ? 'Interaktive Funktionen dieser Website benötigen JavaScript.' : 'Interactive features on this site require JavaScript.');
            await expect(page.locator('[data-frontend-initial-loading]')).toBeHidden();
            await expect(page.locator('#create-title')).toHaveCount(0);
            await expect(page.locator('#frontend-locale')).toBeDisabled();
            await expect(page.locator('header button[type="submit"]')).toHaveCount(0);

            if (locale === 'en') {

                // One real static article/search adapter remains. No guide prose,
                // ordering or maintained-corpus breadth is an application oracle.
                const help = page.locator('#surveyor-frontend-javascript-required').getByRole('link', {name: 'Help', exact: true});
                expect(new URL((await help.getAttribute('href'))!, baseURL).pathname).toBe('/help');
                await help.click();
                await expect(page.locator('.help-content')).toBeVisible();
                const article = page.locator('main a[href*="doc=packing_lists"]').first();
                const target = new URL((await article.getAttribute('href'))!, baseURL);
                expect(target.pathname).toBe('/help');
                expect(target.searchParams.get('doc')).toBe('packing_lists');
                await article.click();
                await expect(page).toHaveURL(target.href);
                await expect(page.locator('.help-content')).toBeVisible();
                const query = `absent-${randomUUID()}`;
                await page.getByRole('searchbox').fill(query);
                await page.getByRole('button', {name: 'Search help', exact: true}).click();
                expect(new URL(page.url()).searchParams.get('q')).toBe(query);
                await expect(page.getByRole('searchbox')).toHaveValue(query);
                await expect(page.locator('#frontend-locale')).toBeDisabled();
            }

            await page.goto(`/users/login?locale=${locale}`);
            await expect(page.locator('#surveyor-frontend-javascript-required')).toBeVisible();
            await expect(page.locator('[data-frontend-initial-loading]')).toBeHidden();
            await expect(page.locator('#frontend-main form')).toHaveCount(0);
        }
    } finally {
        await context.close();
    }
});

test('keeps saved Help path aliases authoritative alongside canonical query links', async ({request}) => {

    // Assert selection metadata rather than maintained guide wording. The real SSR
    // route must project the same search/article decision as the shared browser owner.
    const cases = [
        ['/help/packing_lists?q=ignored&doc=events', 'packing_lists', undefined],
        ['/help?doc=packing_lists', 'packing_lists', undefined],
    ] as const;
    for (const [path, currentDoc, searchQuery] of cases) {
        const response = await request.get(path);
        expect(response.status()).toBe(200);
        const html = await response.text();
        const serialized = html.match(/<script id="surveyor-frontend-state" type="application\/json">([^<]+)<\/script>/u)?.[1];
        expect(serialized).toBeTruthy();
        const state = JSON.parse(serialized!) as FrontendApiStateHelp;
        expect(state.help.currentDoc).toBe(currentDoc);
        expect(state.help.searchQuery).toBe(searchQuery);
        expect(html).toContain(searchQuery === undefined ? 'card-body help-content' : 'card-body help-search-results');
    }

    // A nonexistent synthetic slug crosses the real controller/HTTP boundary without
    // depending on maintained guide prose. Native and frontend documents retain their
    // complete Error card, while the API reports its authored structured rejection.
    const missing = `missing-${randomUUID()}`;
    for (const path of [`/help/${missing}`, `/help?doc=${missing}`]) {
        const response = await request.get(path);
        expect(response.status()).toBe(404);
        expect(response.headers()['content-type']).toContain('text/html');
        const html = await response.text();
        expect(html).toContain('card-header text-center bg-dark text-light');
        expect(html).not.toContain('card-body help-content');
    }
    const current = await bootstrap(request);
    await expectProblem(await request.get('/api/v1/help', {params: {doc: missing}, headers: headersFor(current)}), 404, 'NOT_FOUND');
});

test('keeps initial public documents and API reads free of anonymous session cookies', async ({request, browser, baseURL}) => {
    await loginForE2E(request, createE2ELogin());
    const list = await createApiPackingList(request);
    const visitor = await browser.newContext({baseURL});
    try {

        // These are the real built routes and database-backed public grants. No
        // intercepted bootstrap, prepared session row or native render precedes them.
        expect((await visitor.storageState()).cookies).toEqual([]);
        const initial = await bootstrap(visitor.request);
        expect(initial).toMatchObject({kind: 'anonymous', context: null, csrfToken: null});
        for (const path of ['/api/v1/session', '/api/v1/help', `/api/v1/packing-lists/${list.id}/guest`,
            '/', '/help', `/packing/${list.id}/guest`]) {
            const result = await visitor.request.get(path, {maxRedirects: 0});
            expect(result.status(), path).toBe(200);
            expect(result.headers()['set-cookie'], path).toBeUndefined();
            expect(result.headers()['x-surveyor-context'], path).toBeUndefined();
            if (!path.startsWith('/api/')) {
                expect(frontendDocumentState(await result.text()).session).toMatchObject({
                    kind: 'anonymous', context: null, csrfToken: null,
                });
            }
        }
        expect((await visitor.storageState()).cookies).toEqual([]);
        expect(await bootstrap(visitor.request)).toMatchObject({kind: 'anonymous', context: null, csrfToken: null});
        expect((await visitor.storageState()).cookies).toEqual([]);
    } finally { await visitor.close(); }
});

test('bootstraps account and guest scopes while projecting only public session and packing fields', async ({request, browser, baseURL}) => {
    await loginForE2E(request, createE2ELogin());
    const list = await createApiPackingList(request);
    const account = await bootstrap(request);
    expect(account.kind).toBe('account');
    expect(account.activeProfile).toEqual({id: expect.any(String), name: expect.any(String)});
    expect(Object.keys(account).sort()).toEqual(['activeProfile', 'context', 'csrfToken', 'deployment', 'kind', 'locale', 'loginUrl', 'logoutUrl', 'profiles', 'shell']);
    expect(account.deployment).toEqual({buildId: expect.any(String), apiCompatibility: expect.any(String)});
    expect(Object.keys(account.shell).sort()).toEqual(['imprintUrl', 'localLoginEnabled', 'oidcEnabled', 'oidcName', 'privacyPolicyUrl', 'version']);
    for (const profile of account.profiles) expect(Object.keys(profile).sort()).toEqual(['id', 'name']);
    await expectProblem(await request.get(`/api/v1/packing-lists/${list.id}`), 400, 'CONTEXT_REQUIRED');

    const guestContext = await browser.newContext({baseURL});
    try {
        const anonymous = await bootstrap(guestContext.request);
        const guestName = `API guest ${randomUUID().slice(0, 8)}`;
        await registerGuestForE2E(guestContext.request, 'packing-lists', list.id, {username: guestName, email: null});
        const guest = await bootstrap(guestContext.request);
        expect(guest).toMatchObject({kind: 'guest', activeProfile: {name: guestName}});
        expect(guest.context).not.toBe(anonymous.context);
        expect(guest.csrfToken).not.toBe(anonymous.csrfToken);
        expect(guest.profiles).toEqual([guest.activeProfile]);
        expect(Object.keys(guest).sort()).toEqual(Object.keys(account).sort());
        expect(guest.activeProfile).toEqual({id: expect.any(String), name: guestName});
        const response = await guestContext.request.get(`/api/v1/packing-lists/${list.id}`, {headers: headersFor(guest)});
        expect(response.status()).toBe(200);
        expect(response.headers()['x-surveyor-context']).toBe(guest.context);
        const body = await response.json();
        expect(body).toMatchObject({id: list.id, capabilities: {editTitle: false, editDescription: false, selfAssign: true}});
        expect(body.items).toHaveLength(1);
        const serialized = JSON.stringify(body);
        for (const hidden of ['ownerId', 'profileId', 'userId', 'guestId', 'metadataRevision', 'headerImg', 'email']) {
            expect(serialized).not.toContain(`"${hidden}"`);
        }
        const metadataPath = `/api/v1/packing-lists/${list.id}/metadata`;
        await expectProblem(await guestContext.request.get(metadataPath, {headers: headersFor(guest)}), 403, 'FORBIDDEN');
        const ownerMetadata = await request.get(metadataPath, {headers: headersFor(account)});
        expect(ownerMetadata.status()).toBe(200);
        expect(await ownerMetadata.json()).toMatchObject({values: {title: list.title}, editableFields: expect.arrayContaining(['title'])});
        const ownerToken = ownerMetadata.headers().etag;
        expect(ownerToken).toBeTruthy();
        await expectProblem(await guestContext.request.patch(metadataPath, {
            headers: {...headersFor(guest), 'If-Match': ownerToken}, data: {title: 'Forged title'},
        }), 403, 'FORBIDDEN');
    } finally {
        await guestContext.close();
    }
});

test('enforces CSRF, media types, UUIDs and closed payloads before a conditional metadata save', async ({request}) => {
    await loginForE2E(request, createE2ELogin());
    const list = await createApiPackingList(request);
    const session = await bootstrap(request);
    const headers = headersFor(session);
    const path = `/api/v1/packing-lists/${list.id}/metadata`;
    const baseline = await request.get(path, {headers});
    expect(baseline.status()).toBe(200);
    const tag = baseline.headers().etag;
    expect(tag).toMatch(/^"edit-[A-Za-z0-9_-]+"$/);
    const conditionalHeaders = {...headers, 'If-None-Match': tag};
    expect((await request.get(path, {headers: conditionalHeaders})).status()).toBe(304);
    await expectProblem(await request.get(path, {
        headers: {...headers, 'If-None-Match': 'a'.repeat(4097)},
    }), 400, 'VALIDATION_FAILED');
    const patchHeaders = {...headers, 'If-Match': tag};
    const missingCsrf = headersFor(session);
    delete missingCsrf['X-CSRF-Token'];
    await expectProblem(await request.patch(path, {headers: missingCsrf, data: {title: 'No CSRF'}}), 403, 'CSRF_INVALID');
    await expectProblem(await request.get('/api/v1/packing-lists/not-a-uuid', {headers}), 400, 'VALIDATION_FAILED');
    await expectProblem(await request.patch(path, {headers: patchHeaders, form: {title: 'Wrong media'}}), 415, 'UNSUPPORTED_MEDIA_TYPE');
    await expectProblem(await request.patch(path, {headers: {...patchHeaders, 'Content-Type': 'application/json'}, data: '{invalid'}), 400, 'INVALID_JSON');

    // Literal expected diagnostics and unchanged saved values witness normalization/refusal
    // at this versioned endpoint independently of another document or adapter response.
    const invalidNativeProperties = [
        {body: {title: '   '}, message: '"title" is not allowed to be empty', code: 'VALIDATION_FAILED',
            detail: 'Title: Enter a value.', fieldErrors: [
                {pointer: '/title', code: 'invalid', diagnostic: {field: 'title', rule: 'minLength', limit: 1}},
                {pointer: '/title', code: 'invalid', diagnostic: {field: 'title', rule: 'nonBlank'}},
            ]},
        {body: {description: 'D'.repeat(16001)}, message: '"description" length must be less than or equal to 16000 characters long',
            code: 'VALIDATION_FAILED', detail: 'Description: Use no more than 16000 characters.',
            fieldErrors: [{pointer: '/description', code: 'invalid', diagnostic: {field: 'description', rule: 'maxLength', limit: 16000}}]},
        {body: {}, message: '"value" must have at least 1 key', code: 'VALIDATION_FAILED',
            detail: 'Form: Change at least one field before saving.',
            fieldErrors: [{pointer: '', code: 'invalid', diagnostic: {field: 'request', rule: 'minProperties', limit: 1}}]},
    ];
    for (const invalid of invalidNativeProperties) {
        const versioned = await request.patch(path, {headers: patchHeaders, data: invalid.body});
        await expectProblem(versioned, 400, invalid.code);
        const problem = await versioned.json();
        expect(problem).toMatchObject({detail: invalid.detail, fieldErrors: invalid.fieldErrors});
        expect(JSON.stringify(problem)).not.toContain('D'.repeat(100));
        expect(JSON.stringify(problem)).not.toContain('must NOT');
    }
    const afterNativeNoOp = await request.get(path, {headers});
    expect((await afterNativeNoOp.json()).values).toEqual((await baseline.json()).values);

    await expectProblem(await request.patch(path, {headers, data: {title: 'Missing review'}}), 428, 'PRECONDITION_REQUIRED');
    await expectProblem(await request.patch(path, {headers: {...headers, 'If-Match': `W/${tag}`}, data: {title: 'Weak review'}}), 412, 'PRECONDITION_FAILED');

    // Transport normalization must match native forms: surrounding spaces do not count
    // toward the persisted title limit, and all failed requests above left this tag valid.
    const title = 'T'.repeat(255);
    const saved = await request.patch(path, {headers: patchHeaders, data: {title: `  ${title}  `}});
    expect(saved.status()).toBe(200);
    expect(await saved.json()).toMatchObject({values: {title, description: 'Shared equipment'}});
    expect(saved.headers().etag).not.toBe(tag);
    const refreshed = await request.get(path, {headers: conditionalHeaders});
    expect(refreshed.status()).toBe(200);
    expect(await refreshed.json()).toMatchObject({values: {title, description: 'Shared equipment'}});
    await expectProblem(await request.patch(path, {headers: patchHeaders, data: {title: 'Stale overwrite'}}), 412, 'PRECONDITION_FAILED');
    const independent = await request.patch(path, {headers: patchHeaders, data: {description: 'Independent description'}});
    expect(independent.status()).toBe(200);

    const currentTag = independent.headers().etag;
    await updateEntityMetadataForE2E(request, 'packing-lists', list.id, {description: 'Another tab edit'});
    await expectProblem(await request.patch(path, {headers: {...headers, 'If-Match': currentTag}, data: {description: 'Would overwrite description'}}), 412, 'PRECONDITION_FAILED');
    const latest = await request.get(path, {headers});
    expect(await latest.json()).toMatchObject({values: {title, description: 'Another tab edit'}});

    // The authored JSON Schema counts code points. Preserve Unicode acceptance
    // through the real command and subsequent saved-data projection.
    const unicodeTitle = '\u{1F600}'.repeat(127);
    await updateEntityMetadataForE2E(request, 'packing-lists', list.id, {title: unicodeTitle});
    const unicodeBaseline = await request.get(path, {headers});
    expect((await unicodeBaseline.json()).values.title).toBe(unicodeTitle);
    const codePointValues = {title: '\u{1F600}'.repeat(128), description: '\u{1F600}'.repeat(8001)};
    const unicodeVersioned = await request.patch(path, {
        headers: {...headers, 'If-Match': unicodeBaseline.headers().etag}, data: codePointValues,
    });
    expect(unicodeVersioned.status()).toBe(200);
    expect((await unicodeVersioned.json()).values).toEqual(codePointValues);
});

test('preserves harmless event-link no-ops without weakening changed commands', async ({request, playwright, baseURL}) => {
    await loginForE2E(request, createE2ELogin());
    const list = await createApiPackingList(request);
    const event = await createResourceViaForm(request, createE2EEvent());
    const actor = await bootstrap(request);
    const headers = headersFor(actor);
    const association = `/api/v1/access/packing/${list.id}/association`;
    const anonymous = await playwright.request.newContext({baseURL});

    /** Inspect the current connection and its own comparison evidence through the canonical read. */
    async function readAssociation(): Promise<NormalizedPermissionAssociationBaselineContract> {
        const response = await request.get(association, {headers});
        expect(response.status()).toBe(200);
        return response.json();
    }

    /** Return only the issued acknowledgement for this exact association draft. */
    async function reviewAssociation(draft: NormalizedPermissionAssociationChangeContract): Promise<NormalizedPermissionReviewAcknowledgementContract> {
        const response = await request.post(association, {headers, data: draft});
        expect(response.status()).toBe(200);
        const {reviewToken, prospectiveGroupIds}: NormalizedPermissionChangeReviewContract = await response.json();
        return {reviewToken, prospectiveGroupIds};
    }

    try {
        const initial = await readAssociation();
        expect(initial.connection.event).toBeNull();
        const noOp = {eventId: null, expectedEventId: null};
        await expectProblem(await anonymous.post(association, {headers: headersFor(await bootstrap(anonymous)), data: noOp}), 401, 'AUTH_REQUIRED');

        // A reviewed unchanged selection does not need a field comparison, even when one is present but obsolete.
        const firstAcknowledgement = await reviewAssociation(noOp);
        for (const [draft, acknowledgement] of [[noOp, firstAcknowledgement],
            [{...noOp, editToken: '"edit-obsolete"'}, await reviewAssociation({...noOp, editToken: '"edit-obsolete"'})]] as const) {
            const saved = await request.patch(association, {headers, data: {draft, acknowledgement}});
            expect(saved.status()).toBe(200);
            expect(await saved.json()).toEqual({changed: false, eventId: null});
        }
        expect(await readAssociation()).toEqual(initial);

        // A relationship change requires a current field comparison and a genuinely issued review of that same draft.
        const oversized = '"edit-' + 'a'.repeat(5000) + '"';
        const change = {eventId: event.id, expectedEventId: null};
        await expectProblem(await request.post(association, {headers, data: change}), 428, 'PRECONDITION_REQUIRED');
        await expectProblem(await request.post(association, {headers, data: {...change, editToken: oversized}}), 400, 'VALIDATION_FAILED');
        const draft = {...change, editToken: initial.editToken};
        await expectProblem(await request.patch(association, {headers, data: {draft}}), 400, 'VALIDATION_FAILED');
        await expectProblem(await request.patch(association, {headers, data: {draft, acknowledgement: firstAcknowledgement}}),
            412, 'PRECONDITION_FAILED');
        expect(await readAssociation()).toEqual(initial);

        const acknowledgement = await reviewAssociation(draft);
        const saved = await request.patch(association, {headers, data: {draft, acknowledgement}});
        expect(saved.status()).toBe(200);
        expect(await saved.json()).toEqual({changed: true, eventId: event.id});
        const linked = await readAssociation();
        expect(linked.connection.event).toEqual({id: event.id, title: event.title});
        expect(linked.editToken).not.toBe(initial.editToken);

        // The same choice is now a no-op despite its stale field token. Review the current consequence before confirming it again.
        const repeated = await request.patch(association, {headers, data: {draft, acknowledgement: await reviewAssociation(draft)}});
        expect(repeated.status()).toBe(200);
        expect(await repeated.json()).toEqual({changed: false, eventId: event.id});
        await expectProblem(await request.post(association, {
            headers, data: {eventId: null, expectedEventId: event.id, editToken: initial.editToken},
        }), 412, 'PRECONDITION_FAILED');
        expect(await readAssociation()).toEqual(linked);
    } finally {
        await anonymous.dispose();
        expect((await request.delete(`/api/v1/packing-lists/${list.id}`, {headers})).status()).toBe(200);
        const deletion = await request.delete(`/api/v1/events/${event.id}`, {headers});
        expect(deletion.status()).toBe(200);
        expect(await deletion.json()).toEqual({changed: true});
    }
});

test('requires ordinary Packing Read and the exact method grants for item and order baselines', async ({request, playwright, baseURL}) => {
    await loginForE2E(request, createE2ELogin());
    const owner = await bootstrap(request);
    const event = await createResourceViaForm(request, createE2EEvent());
    const input = createE2EPackingList();
    const initialEditorPolicy = initialAudienceAllows('profile', 'items.description.edit');
    initialEditorPolicy.cells.push({capability: 'resource.read', responsibility: 'use', value: 'inherit'});
    input.permissions = {groups: [], optionalPairs: [], policies: [initialEditorPolicy]};
    Object.assign(input.form, {event_id: event.id,
        items: JSON.stringify([
            {title: 'Tent', description: 'Two person tent', maxAssignees: 1, requiredByAll: false},
            {title: 'Stove', description: 'Shared stove', maxAssignees: 1, requiredByAll: false},
        ])});
    const list = await createResourceViaForm(request, input);
    const listPath = `/api/v1/packing-lists/${list.id}`;
    const ownerRead = await request.get(listPath, {headers: headersFor(owner)});
    expect(ownerRead.status()).toBe(200);
    const original = await ownerRead.json() as PackingListViewContract;
    const item = original.items[0];
    expect((await request.put(`${listPath}/items/${item.id}/self-assignment`, {headers: headersFor(owner)})).status()).toBe(200);

    const editor = await playwright.request.newContext({baseURL});
    try {
        await loginForE2E(editor, createE2ELogin());
        const profileName = `Baseline editor ${randomUUID().slice(0, 8)}`;
        await createProfileForE2E(editor, profileName);
        const profile = (await bootstrap(editor)).profiles.find(candidate => candidate.name === profileName)!;
        expect(profile.id).not.toBe(owner.activeProfile!.id);
        await selectProfileForE2E(editor, profile.id);
        const editorHeaders = headersFor(await bootstrap(editor));
        const resource = {resourceType: 'packing', resourceId: list.id} as const;
        const target = {kind: 'audience', audience: 'profile'} as const;
        const itemPath = `${listPath}/items/${item.id}/edit-baseline`;
        const orderPath = `${listPath}/item-order`;

        // The existing description Use alone does not admit ordinary data or an item baseline.
        for (const path of [listPath, itemPath, orderPath]) {
            await expectProblem(await editor.get(path, {headers: editorHeaders}), 403, 'FORBIDDEN');
        }
        await saveResourcePoliciesForE2E(request, resource, [{target,
            changes: [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]}]);

        const baselineRead = await editor.get(itemPath, {headers: editorHeaders});
        expect(baselineRead.status()).toBe(200);
        const baseline = await baselineRead.json() as PackingItemEditBaselineContract;
        expect(Object.keys(baseline).sort()).toEqual(['editToken', 'editableFields', 'id', 'values']);
        expect(baseline.values).toEqual({description: item.description});
        expect(baseline.editableFields).toEqual(['description']);
        expect(baselineRead.headers().etag).toBe(baseline.editToken);
        await expectProblem(await editor.get(orderPath, {headers: editorHeaders}), 403, 'FORBIDDEN');

        const editHeaders = {...editorHeaders, 'If-Match': baseline.editToken};
        await expectProblem(await editor.patch(`${listPath}/items/${item.id}`, {
            headers: editHeaders, data: {title: 'Unauthorized title'},
        }), 403, 'FORBIDDEN');
        expect((await editor.patch(`${listPath}/items/${item.id}`, {
            headers: editHeaders, data: {description: 'Permitted description from its own baseline'},
        })).status()).toBe(200);
        await expectProblem(await editor.patch(`${listPath}/items/${item.id}`, {
            headers: editHeaders, data: {description: 'Stale description'},
        }), 412, 'PRECONDITION_FAILED');
        const current = await editor.get(itemPath, {headers: editorHeaders});
        expect(current.status()).toBe(200);
        expect((await editor.get(itemPath, {
            headers: {...editorHeaders, 'If-None-Match': current.headers().etag},
        })).status()).toBe(304);

        // Neither baseline includes assignment names or parent details. Ordering has its own Use and token.
        await saveResourcePoliciesForE2E(request, resource, [{target,
            changes: [{capability: 'packing.items.order', responsibility: 'use', value: 'allow'}]}]);
        const orderRead = await editor.get(orderPath, {headers: editorHeaders});
        expect(orderRead.status()).toBe(200);
        const order = await orderRead.json() as ListOrderBaselineContract;
        expect(Object.keys(order).sort()).toEqual(['items', 'orderToken']);
        expect(order.items).toHaveLength(original.items.length);
        for (const row of order.items) expect(Object.keys(row).sort()).toEqual(['id', 'position']);
        const itemIds = order.items.map(row => row.id).reverse();
        const reorderHeaders = {...editorHeaders, 'If-Match': order.orderToken};
        expect((await editor.put(orderPath, {headers: reorderHeaders, data: {itemIds}})).status()).toBe(200);
        await expectProblem(await editor.put(orderPath, {headers: reorderHeaders, data: {itemIds}}), 412, 'PRECONDITION_FAILED');

        const confirmedItem = await editor.get(itemPath, {headers: editorHeaders});
        const confirmedOrder = await editor.get(orderPath, {headers: editorHeaders});
        expect(confirmedItem.status()).toBe(200);
        expect(confirmedOrder.status()).toBe(200);
        await saveResourcePoliciesForE2E(request, resource, [{target, changes: [
            {capability: 'items.description.edit', responsibility: 'use', value: 'inherit'},
            {capability: 'packing.items.order', responsibility: 'use', value: 'inherit'},
        ]}]);
        expect((await editor.get(listPath, {headers: editorHeaders})).status()).toBe(200);
        await expectProblem(await editor.get(itemPath, {
            headers: {...editorHeaders, 'If-None-Match': confirmedItem.headers().etag},
        }), 403, 'FORBIDDEN');
        await expectProblem(await editor.get(orderPath, {
            headers: {...editorHeaders, 'If-None-Match': confirmedOrder.headers().etag},
        }), 403, 'FORBIDDEN');
    } finally {
        await editor.dispose();
    }
});

test('honors Everyone Packing method grants with independent Read and protected projections', async ({request, browser, baseURL}) => {
    const login = createE2ELogin();
    await loginForE2E(request, login);
    const owner = await bootstrap(request);
    const event = await createResourceViaForm(request, createE2EEvent());
    const input = createE2EPackingList();
    input.permissions = {groups: [], policies: [], optionalPairs: []};
    Object.assign(input.form, {event_id: event.id, items: JSON.stringify([
            {title: 'Tent', description: 'Private baseline fixture', maxAssignees: 2, requiredByAll: false},
            {title: 'Stove', description: 'Shared stove', maxAssignees: 1, requiredByAll: false},
            {title: 'Spare item', description: '', maxAssignees: 1, requiredByAll: false},
        ])});
    const list = await createResourceViaForm(request, input);
    const resource = {resourceType: 'packing', resourceId: list.id} as const;
    const everyone = {kind: 'audience', audience: 'everyone'} as const;
    const rootPath = `/api/v1/packing-lists/${list.id}`;
    const ownerRead = await request.get(rootPath, {headers: headersFor(owner)});
    expect(ownerRead.status()).toBe(200);
    const original = await ownerRead.json() as PackingListViewContract;
    const item = original.items[0];
    expect((await request.put(`${rootPath}/items/${item.id}/self-assignment`, {headers: headersFor(owner)})).status()).toBe(200);
    const assigned = await request.get(rootPath, {headers: headersFor(owner)});
    const assignedRoster = (await assigned.json() as PackingListViewContract).items[0].assignees;
    expect(assignedRoster).toBeDefined();
    if (!assignedRoster) throw new Error('This admitted named item must provide its participant roster.');
    const assignmentId = assignedRoster[0].assignmentId!;
    const targetName = `Packing access target ${randomUUID().slice(0, 8)}`;
    await createProfileForE2E(request, targetName);
    const target = (await bootstrap(request)).profiles.find(profile => profile.name === targetName)!;
    expect(target).toBeTruthy();
    await selectProfileForE2E(request, owner.activeProfile!.id);

    const firstContext = await browser.newContext({baseURL});
    const secondContext = await browser.newContext({baseURL});
    try {
        const first = firstContext.request;
        const second = secondContext.request;
        const firstSession = await bootstrap(first);
        const secondSession = await bootstrap(second);
        expect(firstSession.kind).toBe('anonymous');
        expect(firstSession.activeProfile).toBeNull();
        expect(firstSession.context).toBeNull();
        expect(secondSession.context).toBeNull();
        const publicHeaders = headersFor(firstSession);
        const itemPath = `${rootPath}/items/${item.id}`;

        // Each operation uses its own grant and the approved prerequisite Reads.
        await expectProblem(await first.get(`${itemPath}/edit-baseline`, {headers: publicHeaders}), 403, 'FORBIDDEN');
        await expectProblem(await first.get(`${rootPath}/description`, {headers: publicHeaders}), 403, 'FORBIDDEN');
        const methods = ['description.read', 'resource.description.edit', 'resource.header.edit', 'items.title.edit',
            'items.remove', 'assignments.others.manage', 'packing.items.order'] as const;
        await saveResourcePoliciesForE2E(request, resource, [{target: everyone,
            changes: methods.map(capability => ({capability, responsibility: 'use', value: 'allow'}))}]);
        await expectProblem(await first.get(`${rootPath}/header/edit-baseline`, {headers: publicHeaders}), 403, 'FORBIDDEN');
        await expectProblem(await first.get(`${itemPath}/edit-baseline`, {headers: publicHeaders}), 403, 'FORBIDDEN');
        await saveResourcePoliciesForE2E(request, resource, [{target: everyone,
            changes: [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]}]);

        const ordinary = await first.get(rootPath, {headers: publicHeaders});
        expect(ordinary.status()).toBe(200);
        const anonymousView: PackingListViewContract = await ordinary.json();
        expect(anonymousView.items[0].assignedCount).toBe(1);
        expect(anonymousView.items[0].assignees ?? []).toEqual([]);
        expect(await ordinary.text()).not.toContain(owner.activeProfile!.id);
        const settings = await first.get(`${rootPath}/settings`, {headers: publicHeaders});
        expect(settings.status()).toBe(200);
        expect(await settings.json()).toMatchObject({access: null, editableFields: ['description'],
            capabilities: {editHeader: true, linkEvent: false, managePermissions: false, manageArchive: false, remove: false}});
        await expectProblem(await first.patch(`${rootPath}/metadata`, {headers: publicHeaders,
            data: {title: 'Protected property'}}), 403, 'FORBIDDEN');
        await expectProblem(await first.put(`${itemPath}/self-assignment`, {headers: publicHeaders}), 401, 'AUTH_REQUIRED');
        await expectProblem(await first.post(`${rootPath}/archive`, {headers: publicHeaders}), 403, 'FORBIDDEN');
        await expectProblem(await first.delete(rootPath, {headers: publicHeaders}), 403, 'FORBIDDEN');

        const itemRead = await first.get(`${itemPath}/edit-baseline`, {headers: publicHeaders});
        expect(itemRead.status()).toBe(200);
        const itemBaseline = await itemRead.json() as PackingItemEditBaselineContract;
        expect(Object.keys(itemBaseline).sort()).toEqual(['editToken', 'editableFields', 'id', 'values']);
        const itemHeaders = {...publicHeaders, 'If-Match': itemBaseline.editToken};

        // Public comparisons bind resource, method and reviewed values, with no
        // synthetic shared identity. Another stateless visitor has the same
        // effective public scope; this token still cannot edit another item.
        const secondRead = await second.get(`${itemPath}/edit-baseline`, {headers: headersFor(secondSession)});
        expect(secondRead.status()).toBe(200);
        expect((await secondRead.json()).editToken).toBe(itemBaseline.editToken);
        await expectProblem(await second.patch(`${rootPath}/items/${original.items[1].id}`, {
            headers: {...headersFor(secondSession), 'If-Match': itemBaseline.editToken}, data: {title: 'Another item'},
        }), 412, 'PRECONDITION_FAILED');
        const missingCompatibility: Record<string, string> = {...itemHeaders};
        delete missingCompatibility['X-Surveyor-Api-Compatibility'];
        await expectProblem(await first.patch(itemPath, {headers: missingCompatibility, data: {title: 'Missing request protection'}}), 403, 'CSRF_INVALID');
        await expectProblem(await first.patch(itemPath, {headers: {...itemHeaders, Origin: 'https://other.example'}, data: {title: 'Cross origin'}}), 403, 'CSRF_INVALID');
        await expectProblem(await first.patch(itemPath, {headers: itemHeaders, data: {title: 'Forged actor', profileId: owner.activeProfile!.id}}), 400, 'VALIDATION_FAILED');
        const publicSave = await first.patch(itemPath, {headers: itemHeaders, data: {title: 'Explicit public edit'}});
        expect(publicSave.status()).toBe(200);
        expect(publicSave.headers()['set-cookie']).toBeUndefined();
        expect(publicSave.headers()['x-surveyor-context']).toBeUndefined();
        expect((await firstContext.storageState()).cookies).toEqual([]);
        expect((await first.delete(`${rootPath}/assignments/${assignmentId}`, {headers: publicHeaders})).status()).toBe(200);

        const orderRead = await first.get(`${rootPath}/item-order`, {headers: publicHeaders});
        expect(orderRead.status()).toBe(200);
        const order = await orderRead.json() as ListOrderBaselineContract;
        expect(Object.keys(order).sort()).toEqual(['items', 'orderToken']);
        const itemIds = order.items.map(row => row.id).reverse();
        expect((await first.put(`${rootPath}/item-order`, {headers: {...publicHeaders, 'If-Match': order.orderToken}, data: {itemIds}})).status()).toBe(200);
        expect((await first.delete(`${rootPath}/items/${original.items[2].id}`, {headers: publicHeaders})).status()).toBe(200);

        const descriptionRead = await first.get(`${rootPath}/description`, {headers: publicHeaders});
        expect(descriptionRead.status()).toBe(200);
        const description = await descriptionRead.json() as EntityDescriptionBaselineContract;
        expect(Object.keys(description).sort()).toEqual(['description', 'editToken']);
        const descriptionHeaders = {...publicHeaders, 'If-Match': description.editToken};
        expect((await first.patch(`${rootPath}/description`, {headers: descriptionHeaders, data: {description: 'Explicit public description'}})).status()).toBe(200);

        // The controlled Access owner has a separate qualified candidate and reviewed Personal lifecycle.
        const accessPath = `/api/v1/access/packing/${list.id}`;
        const candidateSearch = {kind: 'candidates', purpose: {kind: 'personalAdd'}, query: targetName};
        await expectProblem(await first.get(accessPath, {headers: publicHeaders}), 401, 'AUTH_REQUIRED');
        await expectProblem(await first.post(accessPath, {headers: publicHeaders, data: candidateSearch}), 401, 'AUTH_REQUIRED');
        const ownerHeaders = await commandHeadersForE2E(request);
        const profileSearch = await request.post(accessPath, {headers: ownerHeaders, data: candidateSearch});
        expect(profileSearch.status()).toBe(200);
        expect(profileSearch.headers()['ratelimit-limit']).toBe('120');
        const profiles = await profileSearch.json() as EntityAdministratorProfileOptionsContract;
        expect(profiles).toEqual([{profileId: target.id, name: targetName, username: login.username, isGuest: false}]);
        const personal = {kind: 'personal', profileId: target.id} as const;
        const isTarget = ({baseline}: NormalizedPermissionPolicyEntryContract) =>
            baseline.target.kind === 'personal' && baseline.target.profileId === target.id;
        await saveResourcePoliciesForE2E(request, resource, [{profileId: target.id, entry: 'add', changes: []}]);
        const added = (await readResourceAccessForE2E(request, resource)).policies.find(isTarget)?.baseline;
        expect(added?.cells).toEqual([]);
        const title = {capability: 'resource.title.edit', responsibility: 'use'} as const;
        await saveResourcePoliciesForE2E(request, resource, [{target: personal, changes: [{...title, value: 'allow'}]}]);
        await expectProblem(await request.post(accessPath, {headers: ownerHeaders, data: {groups: [], policies: [
            {target: personal, changes: [{...title, value: 'deny'}], editToken: added!.editToken},
        ]}}), 412, 'PRECONDITION_FAILED');
        await saveResourcePoliciesForE2E(request, resource, [{profileId: target.id, entry: 'remove', changes: []}]);
        expect((await readResourceAccessForE2E(request, resource)).policies.find(isTarget)).toBeUndefined();

        // The header baseline supplies only comparison evidence. The independently admitted ordinary Read governs bytes.
        const headerRead = await first.get(`${rootPath}/header/edit-baseline`, {headers: publicHeaders});
        expect(headerRead.status()).toBe(200);
        const header = await headerRead.json() as EntityHeaderBaselineContract;
        expect(Object.keys(header)).toEqual(['editToken']);
        const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
        expect((await first.put(`${rootPath}/header`, {headers: {...publicHeaders, 'If-Match': header.editToken},
            multipart: {image: {name: 'public-header.png', mimeType: 'image/png', buffer: image}}})).status()).toBe(200);
        const publicHeader = await first.get(`${rootPath}/header`, {headers: publicHeaders});
        expect(publicHeader.status()).toBe(200);
        expect(await publicHeader.body()).toEqual(image);
        const savedHeader = await first.get(`${rootPath}/header/edit-baseline`, {headers: publicHeaders});
        expect((await first.delete(`${rootPath}/header`, {headers: {...publicHeaders, 'If-Match': savedHeader.headers().etag}})).status()).toBe(200);

        // Even with its method grants intact, a previous comparison cannot replace a lost prerequisite Read.
        const confirmed = await first.get(`${itemPath}/edit-baseline`, {headers: publicHeaders});
        await saveResourcePoliciesForE2E(request, resource, [{target: everyone,
            changes: [{capability: 'resource.read', responsibility: 'use', value: 'inherit'}]}]);
        await expectProblem(await first.get(`${itemPath}/edit-baseline`, {headers: {...publicHeaders, 'If-None-Match': confirmed.headers().etag}}), 403, 'FORBIDDEN');
        await expectProblem(await first.patch(itemPath, {headers: {...publicHeaders, 'If-Match': confirmed.headers().etag}, data: {title: 'Revoked public edit'}}), 403, 'FORBIDDEN');

        // Delete requires current Read and its separate grant. Anonymous transport still requires the configured origin.
        const remove = {capability: 'resource.delete', responsibility: 'use', value: 'allow'} as const;
        await saveResourcePoliciesForE2E(request, resource, [{target: everyone, changes: [remove]}]);
        await expectProblem(await first.delete(rootPath, {headers: publicHeaders}), 403, 'FORBIDDEN');
        await saveResourcePoliciesForE2E(request, resource, [{target: everyone,
            changes: [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]}]);
        const removable = await first.get(`${rootPath}/settings`, {headers: publicHeaders});
        expect(removable.status()).toBe(200);
        expect(await removable.json()).toMatchObject({capabilities: {remove: true}});
        await expectProblem(await first.delete(rootPath, {headers: {...publicHeaders, Origin: 'https://other.example'}}), 403, 'CSRF_INVALID');
        const deleted = await first.delete(rootPath, {headers: publicHeaders});
        expect(deleted.status()).toBe(200);
        expect(await deleted.json()).toEqual({changed: true});
        expect(deleted.headers()['set-cookie']).toBeUndefined();
        await expectProblem(await request.get(rootPath, {headers: ownerHeaders}), 404, 'NOT_FOUND');
    } finally {
        await firstContext.close();
        await secondContext.close();
    }
});

test('honors Everyone Event and hosted Delete grants while requiring every affected child', async ({request, playwright, baseURL}) => {
    await loginForE2E(request, createE2ELogin());
    const event = await createResourceViaForm(request, createE2EEvent());
    const eventResource = {resourceType: 'event', resourceId: event.id} as const;
    const everyone = {kind: 'audience', audience: 'everyone'} as const;
    const root = `/api/v1/events/${event.id}`;
    const anonymous = await playwright.request.newContext({baseURL});

    /** Establish the real Event relationship and explicit ordinary child permissions through creation. */
    async function createChild(canDelete: boolean) {
        return createResourceViaForm(request, createE2EPackingList({
            createPath: `/packing/create?eventId=${encodeURIComponent(event.id)}`,
            permissions: {groups: [], policies: [canDelete
                ? initialAudienceAllows('everyone', 'resource.read', 'resource.delete')
                : initialAudienceAllows('everyone', 'resource.read')], optionalPairs: []},
        }));
    }

    try {
        const hosted = await createChild(true);
        const cascade = await createChild(false);
        const publicHeaders = headersFor(await bootstrap(anonymous));
        const ownerHeaders = headersFor(await bootstrap(request));
        const hostPath = `${root}/things-to-do/packing/${hosted.id}?view=admin`;
        const eventAuthority = ['resource.read', 'resource.delete', 'assignments.others.manage'] as const;
        await saveResourcePoliciesForE2E(request, eventResource, [{target: everyone,
            changes: eventAuthority.map(capability => ({capability, responsibility: 'use', value: 'allow'}))}]);

        // A direct Event grant cannot substitute for either hosting authority or a child's local Delete.
        await expectProblem(await anonymous.delete(hostPath, {headers: publicHeaders}), 403, 'FORBIDDEN');
        await expectProblem(await anonymous.delete(root, {headers: publicHeaders}), 403, 'FORBIDDEN');
        for (const child of [hosted, cascade]) {
            expect((await request.get(`/api/v1/packing-lists/${child.id}`, {headers: ownerHeaders})).status()).toBe(200);
        }

        await saveResourcePoliciesForE2E(request, eventResource, [{target: everyone,
            changes: [{capability: 'event.attachments.read', responsibility: 'use', value: 'allow'}]}]);
        const childRemoved = await anonymous.delete(hostPath, {headers: publicHeaders});
        expect(childRemoved.status()).toBe(200);
        expect(await childRemoved.json()).toEqual({changed: true});
        await expectProblem(await request.get(`/api/v1/packing-lists/${hosted.id}`, {headers: ownerHeaders}), 404, 'NOT_FOUND');

        // Once the surviving child has its own Delete, the shared Event command can remove it with the Event.
        await saveResourcePoliciesForE2E(request, {resourceType: 'packing', resourceId: cascade.id}, [{target: everyone,
            changes: [{capability: 'resource.delete', responsibility: 'use', value: 'allow'}]}]);
        const eventRemoved = await anonymous.delete(root, {headers: publicHeaders});
        expect(eventRemoved.status()).toBe(200);
        expect(await eventRemoved.json()).toEqual({changed: true});
        await expectProblem(await request.get(root, {headers: ownerHeaders}), 404, 'NOT_FOUND');
        await expectProblem(await request.get(`/api/v1/packing-lists/${cascade.id}`, {headers: ownerHeaders}), 404, 'NOT_FOUND');
    } finally {
        await anonymous.dispose();
    }
});

test('reauthorizes a conditional read before returning 304 or private content', async ({request, browser, baseURL}) => {
    await loginForE2E(request, createE2ELogin());
    const owner = await bootstrap(request);
    const event = await createResourceViaForm(request, createE2EEvent());
    const readerContext = await browser.newContext({baseURL});
    try {
        await loginForE2E(readerContext.request, createE2ELogin());
        const readerName = `Conditional reader ${randomUUID().slice(0, 8)}`;
        await createProfileForE2E(readerContext.request, readerName);
        const readerId = (await bootstrap(readerContext.request)).profiles.find(profile => profile.name === readerName)!.id;
        await selectProfileForE2E(readerContext.request, readerId);
        const reader = await bootstrap(readerContext.request);
        expect(reader.activeProfile?.id).toBe(readerId);
        expect(readerId).not.toBe(owner.activeProfile?.id);
        const target = {kind: 'personal', profileId: readerId} as const;
        const read = {capability: 'resource.read', responsibility: 'use'} as const;
        const input = createE2EPackingList({createPath: `/packing/create?eventId=${encodeURIComponent(event.id)}`});
        input.permissions = {groups: [], optionalPairs: [], policies: [
            {target: {kind: 'audience', audience: 'profile'}, cells: [{...read, value: 'inherit'}]},
            {target, cells: [{...read, value: 'allow'}]},
        ]};
        const list = await createResourceViaForm(request, input);
        const path = `/api/v1/packing-lists/${list.id}`;
        const initial = await readerContext.request.get(path, {headers: headersFor(reader)});
        expect(initial.status()).toBe(200);
        const conditionalHeaders = {...headersFor(reader), 'If-None-Match': initial.headers().etag};
        const unchanged = await readerContext.request.get(path, {headers: conditionalHeaders});
        expect(unchanged.status()).toBe(304);
        expect(await unchanged.body()).toHaveLength(0);
        expect(unchanged.headers()['x-surveyor-context']).toBe(reader.context);

        // Remove the actual named Read source through the usual selected policy, review and confirmed Save.
        const access = `/api/v1/access/packing/${list.id}`;
        const headers = await commandHeadersForE2E(request);
        const selection = JSON.stringify({kind: 'policy', target});
        const baselineResponse = await request.get(access, {headers: {...headers, 'X-Surveyor-Access-Selection': selection}});
        expect(baselineResponse.status()).toBe(200);
        const baseline: NormalizedPermissionPolicyBaselineContract = await baselineResponse.json();
        expect(baseline.cells).toContainEqual({...read, value: 'allow'});
        const draft: NormalizedPermissionAccessSaveContract = {groups: [], policies: [
            {profileId: target.profileId, entry: 'remove', changes: [], editToken: baseline.editToken},
        ]};
        const review = await request.post(access, {headers, data: draft});
        expect(review.status()).toBe(200);
        const {reviewToken, prospectiveGroupIds}: NormalizedPermissionChangeReviewContract = await review.json();
        expect((await request.patch(access, {headers, data: {draft, acknowledgement: {reviewToken, prospectiveGroupIds}}})).status()).toBe(200);
        const revoked = await readerContext.request.get(path, {headers: conditionalHeaders});
        await expectProblem(revoked, 403, 'FORBIDDEN');
        expect(await revoked.text()).not.toContain(list.title);
    } finally {
        await readerContext.close();
    }
});

test('applies captured self-membership idempotently and reports capacity without accepting a body actor', async ({request, browser, baseURL}) => {
    await loginForE2E(request, createE2ELogin());
    const list = await createApiPackingList(request);
    const owner = await bootstrap(request);
    const listResponse = await request.get(`/api/v1/packing-lists/${list.id}`, {headers: headersFor(owner)});
    const item = (await listResponse.json()).items[0];
    const path = `/api/v1/packing-lists/${list.id}/items/${item.id}/self-assignment`;
    const guestContext = await browser.newContext({baseURL});
    try {
        await registerGuestForE2E(guestContext.request, 'packing-lists', list.id, {username: `Assign guest ${randomUUID().slice(0, 8)}`, email: null});
        const guest = await bootstrap(guestContext.request);
        await expectProblem(await request.put(path, {headers: headersFor(owner), data: {profileId: guest.activeProfile!.id}}), 400, 'VALIDATION_FAILED');
        for (let retry = 0; retry < 2; retry++) {
            const assigned = await guestContext.request.put(path, {headers: headersFor(guest)});
            expect(assigned.status()).toBe(200);
            expect(await assigned.json()).toEqual({listId: list.id, itemId: item.id, selfAssigned: true, assignedCount: 1, maxAssignees: 1});
        }
        const versionedFull = await request.put(path, {headers: headersFor(owner)});
        await expectProblem(versionedFull, 409, 'PACKING_ITEM_FULL');
        expect(await versionedFull.json()).toMatchObject({detail: 'This packing item is already fully assigned', params: {itemId: item.id}});
        const ownView = await request.get(`/api/v1/packing-lists/${list.id}`, {headers: headersFor(owner)});
        expect((await ownView.json()).items[0]).toMatchObject({selfAssigned: false, assignedCount: 1, assignees: [{name: guest.activeProfile!.name}]});
        for (let retry = 0; retry < 2; retry++) {
            const unassigned = await guestContext.request.delete(path, {headers: headersFor(guest)});
            expect(unassigned.status()).toBe(200);
            expect(await unassigned.json()).toMatchObject({selfAssigned: false, assignedCount: 0});
        }
    } finally {
        await guestContext.close();
    }
});

test('preserves native signed capacity edits and SQL rounding through the versioned locked operation', async ({request}) => {
    await loginForE2E(request, createE2ELogin());
    const input = createE2EPackingList();
    const title = `Capacity transport ${randomUUID().slice(0, 8)}`;
    Object.assign(input, {title, expectedViewText: title});
    Object.assign(input.form, {title, items: JSON.stringify([
            {title: 'Versioned capacity', description: '', maxAssignees: 1, requiredByAll: false},
        ])});
    const list = await createResourceViaForm(request, input);
    const session = await bootstrap(request);
    const headers = headersFor(session);
    const path = `/api/v1/packing-lists/${list.id}`;

    /** Read current saved items with this captured actor's evidence; each capacity attempt is checked against a new server projection. */
    async function readItems(): Promise<ListItemViewWithActions<'packing'>[]> {
        const response = await request.get(path, {headers});
        expect(response.status()).toBe(200);
        const body = await response.json() as ListViewWithActions<'packing'>;
        return body.items;
    }

    // The full signed/decimal/integer-boundary matrix belongs at the real MariaDB
    // integration boundary. These representatives protect HTTP parsing, the versioned
    // response, safe SQL failures and unchanged persisted values after a rejection.
    // Blank/overflow rejection uses the supported strict-SQL environment; changing
    // server SQL mode changes native persistence too, not the frontend's wire policy.
    const cases: FrontendApiCasesValueStatus[] = [
        {value: '0', status: 200, saved: 0},
        {value: '-1.5', status: 200, saved: -2},
        {value: null, status: 200, saved: null},
        {value: '', status: 500},
    ];
    try {
        for (const scenario of cases) {
            const before = await readItems();
            expect(before).toHaveLength(1);
            const versionedItem = before[0];
            const versioned = await request.patch(`${path}/items/${versionedItem.id}`, {
                headers: {...headers, 'If-Match': versionedItem.editToken}, data: {maxAssignees: scenario.value},
            });
            if (scenario.status === 200) {
                expect(versioned.status()).toBe(200);
                expect(await versioned.json()).toMatchObject({changed: expect.any(Boolean)});
            } else {

                // Preserve native rejection without exposing its SQL message/schema in
                // v1. A failed persistence attempt remains a safe typed 500, not a new
                // browser/client validation rule or an automatic command replay.
                await expectProblem(versioned, 500, 'INTERNAL_ERROR');
                const problem = await versioned.json();
                expect(problem.params).toEqual({});
                expect(JSON.stringify(problem)).not.toMatch(/packing_items|max_assignees|integer value|Out of range/u);
            }
            const after = await readItems();
            const expected = scenario.status === 200 ? scenario.saved : versionedItem.maxAssignees;
            expect(after[0].maxAssignees).toBe(expected);
            expect(after[0].assignedCount).toBe(0);
        }
    } finally {
        expect((await request.delete(path, {headers})).status()).toBe(200);
    }
});

test('uses typed multipart, item/settings drafts and scoped binary transport for the complete packing workflow', async ({request}) => {
    await loginForE2E(request, createE2ELogin());
    const session = await bootstrap(request);
    const headers = headersFor(session);
    const creationContext = await request.get('/api/v1/packing-lists/create-context', {headers});
    expect(creationContext.status()).toBe(200);
    const creation = {title: `Typed packing ${randomUUID()}`, description: null, eventId: null,
        permissions: {policies: (await creationContext.json()).policies, groups: []},
        items: [{title: 'Tent', description: null, maxAssignees: 2, requiredByAll: false},
        {title: 'Water', description: 'Drink bottle', maxAssignees: 1, requiredByAll: true}]};
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX2kAAAAASUVORK5CYII=', 'base64');
    await expectProblem(await request.post('/api/v1/packing-lists', {headers, data: creation}), 415, 'UNSUPPORTED_MEDIA_TYPE');
    await expectProblem(await request.post('/api/v1/packing-lists', {headers, multipart: {data: '{bad-json'}}), 400, 'INVALID_JSON');
    await expectProblem(await request.post('/api/v1/packing-lists', {headers, multipart: {
            data: JSON.stringify({...creation, items: [{...creation.items[0], maxAssignees: false}]}),
        }}), 400, 'VALIDATION_FAILED');
    const created = await request.post('/api/v1/packing-lists', {headers, multipart: {
            data: JSON.stringify(creation), image: {name: 'header.png', mimeType: 'image/png', buffer: png},
        }});
    expect(created.status()).toBe(201);
    const id = (await created.json()).id as string;
    const root = `/api/v1/packing-lists/${id}`;
    expect(created.headers().location).toBe(root);

    /** Read this newly created root's current item/header projection through its actual admitted API. */
    async function view(): Promise<ListViewWithActions<'packing'>> {
        const response = await request.get(root, {headers});
        expect(response.status()).toBe(200);
        return response.json();
    }

    /** Capture current Settings comparison evidence on either side of the independent header command. */
    async function settings(): Promise<ListSettingsContract> {
        const response = await request.get(`${root}/settings`, {headers});
        expect(response.status()).toBe(200);
        return response.json();
    }
    const current = await view();
    expect(current.items.map(item => item.position)).toEqual([0, 1]);
    expect(current.headerUrl).toBe(`${root}/header`);
    const binary = await request.get(current.headerUrl!, {headers});
    expect(binary.status()).toBe(200);
    expect(binary.headers()['x-surveyor-context']).toBe(session.context);
    expect(await binary.body()).toEqual(png);
    await expectProblem(await request.get(current.headerUrl!), 400, 'CONTEXT_REQUIRED');
    const first = current.items[0];
    await expectProblem(await request.patch(`${root}/items/${first.id}`, {headers, data: {title: 'No token'}}), 428, 'PRECONDITION_REQUIRED');
    expect((await request.patch(`${root}/items/${first.id}`, {headers: {...headers, 'If-Match': first.editToken}, data: {title: 'Updated tent'}})).status()).toBe(200);
    await expectProblem(await request.patch(`${root}/items/${first.id}`, {headers: {...headers, 'If-Match': first.editToken}, data: {title: 'Stale'}}), 412, 'PRECONDITION_FAILED');
    const createdItem = await request.post(`${root}/items`, {headers, data: {title: 'Towels', description: null, maxAssignees: 1, requiredByAll: false}});
    expect(createdItem.status()).toBe(201);
    expect(createdItem.headers().location).toBe(`${root}#${(await createdItem.json()).id}`);
    const access = `/api/v1/access/packing/${id}`;
    const target = {kind: 'audience', audience: 'guest'} as const;
    const selected = await request.get(access, {headers: {...headers,
        'X-Surveyor-Access-Selection': JSON.stringify({kind: 'policy', target})}});
    expect(selected.status()).toBe(200);
    const audience: NormalizedPermissionPolicyBaselineContract = await selected.json();
    const beforeHeader = await settings();
    expect((await request.put(`${root}/header`, {headers: {...headers, 'If-Match': beforeHeader.settingsToken}, multipart: {
            image: {name: 'replacement.png', mimeType: 'image/png', buffer: png},
        }})).status()).toBe(200);
    const afterHeader = await settings();
    expect(afterHeader.headerVersion).not.toBe(beforeHeader.headerVersion);

    // The saved image leaves the earlier audience comparison valid. The next policy writer cannot reuse that baseline.
    const read = {capability: 'resource.read', responsibility: 'use'} as const;
    const draft: NormalizedPermissionAccessSaveContract = {groups: [], policies: [
        {target, editToken: audience.editToken, changes: [{...read, value: 'allow'}]},
    ]};
    const review = await request.post(access, {headers, data: draft});
    expect(review.status()).toBe(200);
    const acknowledgement: NormalizedPermissionReviewAcknowledgementContract = await review.json();
    expect((await request.patch(access, {headers, data: {draft, acknowledgement: {reviewToken: acknowledgement.reviewToken,
                prospectiveGroupIds: acknowledgement.prospectiveGroupIds}}})).status()).toBe(200);
    await expectProblem(await request.post(access, {headers, data: {groups: [], policies: [
        {target, editToken: audience.editToken, changes: [{...read, value: 'deny'}]},
    ]}}), 412, 'PRECONDITION_FAILED');
    expect((await request.delete(root, {headers})).status()).toBe(200);
    await expectProblem(await request.get(root, {headers}), 404, 'NOT_FOUND');
});
