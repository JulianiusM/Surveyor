// @vitest-environment happy-dom

/**
 * Exercises source server rendering and validated hydration bootstrap from explicitly admitted fixture projections.
 * The actual SSR entry and backend card whitelist preserve protected-field omission, localized startup/admission
 * output and independent Overview seeds without self HTTP.
 * Creation, identity, reset and guest inputs remain withheld until client initialization, while supplied Help content
 * stays readable in the initial document.
 * These are isolated renderer/bootstrap composition checks rather than integrated database or browser workflows. The
 * fixture supplies admission results and does not prove a normalized producer or permission cutover.
 */


import type {
    EventPickerOptionContract,
    HelpPageDataContract,
    OverviewRegionContract,
    PageEntryOutcomeContract,
    SessionViewContract,
} from '../../src/types/shared/ApiSchemas';
import type {OverviewCollection, OverviewRegion} from '../../src/types/server/OverviewTypes';


import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';
import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {render} from '../../src/frontend/app/entry-server';
import {decodeBootstrap} from '../../src/frontend/app/hydration/serializeBootstrap';
import {projectEntityCard} from '../../src/backend/modules/lib/presentation/entityCards';

const profileId = '11111111-1111-4111-8111-111111111111';
const entityId = '22222222-2222-4222-8222-222222222222';
const session: SessionViewContract = {kind: 'anonymous', context: 'native-context',
    csrfToken: 'native-csrf', locale: 'en', activeProfile: null, profiles: [], loginUrl: '/users/login',
    logoutUrl: null, deployment: {buildId: 'native-build', apiCompatibility},
    shell: {version: 'fixture', imprintUrl: '/imprint', privacyPolicyUrl: '/privacy',
        localLoginEnabled: true, oidcEnabled: false, oidcName: 'Provider'}};

/**
 * Construct one controlled Overview region with explicit collection/visibility, counters and a single typed Packing
 * card.
 * Return fresh navigation and card data for SSR/bootstrap preservation assertions without querying or computing
 * access.
 * The fixture's counts are supplied evidence, and the production renderer must not recount them or create interactive
 * controls during SSR.
 */
function region(collection: OverviewCollection, visibility: OverviewRegion): OverviewRegionContract {

    // Preserve independently supplied navigation/count facts rather than calculating an Overview from visible cards.
    return {collection, region: visibility, q: '', type: 'all', availableTypes: ['packing'], page: 1, childPage: 1,
        eventId: null, pageSize: 24, totalEntities: 2, hiddenEntities: 1, regionEntities: 1, matchingEntities: 1,
        totalCards: 1, totalChildren: 0, hasPrevious: false, hasNext: false, parent: null,
        items: [{id: entityId, type: 'packing', title: `${collection} ${visibility} packing list`, description: null,
            url: `/packing/${entityId}`, headerUrl: null, headerVersion: null, eventContext: null,
            visibility: 'default', overviewHidden: visibility === 'hidden', archived: false, inheritedArchived: false,
            capabilities: {archive: false, restore: false, duplicate: false, remove: false}, children: null}]};
}

/**
 * Restore browser globals and clear DOM content after each isolated rendering case.
 * The actual renderer owns its request-local context disposal; this hook creates no shared application or schema.
 * No persisted resource is removed and no rendering error is converted into a passing result.
 */
afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ''; });

describe('admitted initial document delivery', () => {

    // Cold Vitest compilation belongs to preparation, not the timed observable
    // SSR contract. Resolve each lazy route graph with one bounded startup budget;
    // the actual render/assertion bodies retain the ordinary five-second budget.
    beforeAll(

        /**
         * Resolve the selected actual SSR feature module graphs before timed rendering cases begin.
         * Await all imports under the existing setup budget without rendering, seeding query data or changing per-case
         * timeout limits.
         * Individual cases still invoke the real request-local renderer with their own admitted fixture inputs.
         */
        async function prepareSsrRouteModules(): Promise<void> {
            await Promise.all([
                import('../../src/frontend/features/packing/PackingCreatePage.vue'),
                import('../../src/frontend/features/packing/PackingEntry.vue'),
                import('../../src/frontend/features/identity/IdentityPage.vue'),
                import('../../src/frontend/features/overview/OverviewPage.vue'),
                import('../../src/frontend/features/help/HelpPage.vue'),
            ]);
        }, 60_000);

    /**
     * Pass an admitted source with private sentinels through the actual card whitelist, SSR and validated bootstrap decoder.
     * Require denied page output and ordinary Overview structure to preserve omitted protected fields, while explicit null/readable description controls remain distinct.
     * Reject every self-HTTP attempt and inspect both HTML and bootstrap bytes for private source/owner/parent values; the fixture supplies admission, not a normalized producer.
     */
    it('preserves normalized omission through source SSR and validated hydration bootstrap', async () => {
        const account: SessionViewContract = {...session, kind: 'account',
            activeProfile: {id: profileId, name: 'Read recipient'}, profiles: [{id: profileId, name: 'Read recipient'}],
            logoutUrl: '/users/logout'};
        const privateParent = '33333333-3333-4333-8333-333333333333';
        const privateOwner = '44444444-4444-4444-8444-444444444444';
        const privateDescription = 'PrivateSSRDescriptionToken';
        const privateContact = 'PrivateSSRContactToken';
        const privateText = 'PrivateSSRTextToken';

        // This fixture starts after source admission and description projection. The actual card
        // owner must preserve omission and whitelist fields even when its source has private facts.
        // It is composition evidence, not a normalized overview producer or domain-action policy.
        const source = {id: entityId, type: 'activity' as const, title: 'Independently readable child',
            ownerId: privateOwner, url: `/activity/${entityId}`, eventId: privateParent,
            description: undefined, privateDescription, email: privateContact, sharedText: privateText};
        const card = projectEntityCard(source, false);
        const overview: OverviewRegionContract = {...region('participant', 'main'),
            totalEntities: 1, hiddenEntities: 0, regionEntities: 1, matchingEntities: 1, totalCards: 1,
            availableTypes: ['activity'], items: [card]};
        const request = vi.fn(() => {throw new Error('SSR must use admitted projections without self HTTP');});
        vi.stubGlobal('fetch', request);

        const deniedEntry: PageEntryOutcomeContract = {kind: 'denied', status: 403, messageKey: 'api:errors.FORBIDDEN'};
        const denied = await render(`/packing/${entityId}`, {session: account, pageEntry: deniedEntry});
        const deniedDocument = new DOMParser().parseFromString(denied.html, 'text/html');
        expect(deniedDocument.querySelector('main [role="alert"]')).not.toBeNull();
        expect(deniedDocument.querySelector('.js-item, main form')).toBeNull();
        expect((await decodeBootstrap(JSON.parse(denied.state))).pageEntry).toEqual(deniedEntry);
        expect(denied.javascriptRequired).toBe(false);

        const url = '/users/dashboard';
        const result = await render(url, {session: account, pageEntry: {kind: 'render'}, overview: [overview]});
        expect(result.html).toContain('data-loading-skeleton="overview"');
        expect(result.html).not.toContain('badge bg-secondary ms-2">0');
        expect(request).not.toHaveBeenCalled();
        const decoded = await decodeBootstrap(JSON.parse(result.state));
        expect(decoded.overview?.[0]?.items[0]?.title).toBe(source.title);
        for (const field of ['description', 'email', 'sharedText', 'eventId', 'ownerId']) {
            expect(decoded.overview?.[0]?.items[0]).not.toHaveProperty(field);
        }
        expect(decoded.overview).toHaveLength(1);
        expect(decoded.overview?.some(value => value.collection === 'owner')).toBe(false);
        expect(Object.hasOwn(projectEntityCard({...source, description: null}, false), 'description')).toBe(true);
        expect(projectEntityCard({...source, description: null}, false).description).toBeNull();
        const readableDescription = projectEntityCard({...source, description: 'Permitted SSR description'}, false);
        const readable = await render(url, {session: account, overview: [{...overview, items: [readableDescription]}]});
        expect((await decodeBootstrap(JSON.parse(readable.state))).overview?.[0]?.items[0]?.description).toBe('Permitted SSR description');
        const delivered = [denied.html, denied.state, result.html, result.state, readable.html, readable.state].join('\n');
        for (const value of [privateDescription, privateContact, privateText, privateParent, privateOwner]) {
            expect(delivered).not.toContain(value);
        }
        expect(new DOMParser().parseFromString(result.html, 'text/html').querySelector(`a[href="/event/${privateParent}"]`)).toBeNull();
        expect(request).not.toHaveBeenCalled();
    });

    /**
     * Render supplied Help data with English and German Session locales through the real SSR entry.
     * Require exactly one localized startup notice between shared header and main, with the expected Help link and reload button type.
     * No form may appear inside this notice; this checks emitted document structure rather than browser startup recovery.
     */
    it('renders one localized startup notice beneath the shared header in the same SSR tree', async () => {
        for (const locale of ['en', 'de']) {
            const result = await render('/help', {session: {...session, locale}, help: {
                    locale, title: 'Synthetic Help', content: '<p>Readable task.</p>', currentDoc: 'fixture.md',
                    docsList: [], docsGroups: [], toc: []}});
            const document = new DOMParser().parseFromString(result.html, 'text/html');
            const notice = document.querySelector('#surveyor-frontend-javascript-required')!;
            expect(document.querySelectorAll('#surveyor-frontend-javascript-required')).toHaveLength(1);
            expect(notice.previousElementSibling?.matches('.frontend-app-header')).toBe(true);
            expect(notice.nextElementSibling?.id).toBe('frontend-main');
            expect(notice.textContent).toContain(locale === 'de'
                ? 'Interaktive Funktionen dieser Website benötigen JavaScript.' : 'Interactive features on this site require JavaScript.');
            expect(notice.querySelector('a')?.getAttribute('href')).toBe(`/help?locale=${locale}`);
            expect(notice.querySelector('[data-frontend-startup-reload]')?.getAttribute('type')).toBe('button');
            expect(notice.querySelector('form')).toBeNull();
        }
    });

    /**
     * Supply a null context/CSRF pair to real public Help and login SSR while replacing fetch with a refusal sentinel.
     * Help must render its supplied article immediately, whereas login retains its initialization disclosure and withholds interactive identity controls.
     * Require the null pair to survive bootstrap and verify no self-HTTP request or accidental stored-anonymous requirement.
     */
    it('renders initial public Help and first login with no stored anonymous evidence or self HTTP', async () => {
        const fetch = vi.fn(() => { throw new Error('SSR must render admitted request data without self HTTP'); });
        vi.stubGlobal('fetch', fetch);
        const initial: SessionViewContract = {...session, context: null, csrfToken: null};
        const help: HelpPageDataContract = {locale: 'en', title: 'Public Help', content: '<p>Read this task.</p><p>English article authority</p>',
            currentDoc: 'fixture.md', docsList: [], docsGroups: [], toc: []};

        // Public content stays server-rendered. A null pair describes absence of
        // stored evidence, rather than a missing bootstrap or an unreadable shell.
        const publicResult = await render('/help', {session: initial, help});
        const publicDocument = new DOMParser().parseFromString(publicResult.html, 'text/html');
        expect(publicDocument.querySelector('main article')?.textContent).toContain('Read this task.');
        expect(publicResult.html).toContain('English article authority');
        expect(publicResult.html).not.toContain('data-loading-skeleton');
        expect(publicResult.html).not.toContain('frontend-navigation-loading');
        expect(JSON.parse(publicResult.state).session).toMatchObject({context: null, csrfToken: null});
        expect(publicResult.javascriptRequired).toBe(false);

        // Identity input retains its existing initialization disclosure; no new
        // frontend bootstrap or anonymous session is required before showing it.
        const loginResult = await render('/users/login', {session: initial});
        const loginDocument = new DOMParser().parseFromString(loginResult.html, 'text/html');
        expect(loginDocument.querySelector('[data-frontend-initial-loading]')).not.toBeNull();
        expect(loginDocument.querySelector('main form')).toBeNull();
        expect(loginDocument.querySelector('main input, main button')).toBeNull();
        expect(loginDocument.querySelector('#frontend-navbar-main')?.classList.contains('show')).toBe(true);
        expect(loginDocument.querySelector('.navbar-toggler')).toBeNull();
        expect(loginDocument.querySelector<HTMLSelectElement>('#frontend-locale')?.disabled).toBe(true);
        expect(loginDocument.querySelector('details a[href="/survey/create"]')).not.toBeNull();
        expect(loginDocument.querySelector('details summary')?.hasAttribute('aria-expanded')).toBe(false);
        expect(JSON.parse(loginResult.state).session).toMatchObject({context: null, csrfToken: null});
        expect(loginResult.javascriptRequired).toBe(true);
        expect(fetch).not.toHaveBeenCalled();
    });

    /**
     * Render Packing creation with an admitted Event option or explicit absence, then render a controlled public duplication projection.
     * Require initialization output and exact supplied seed preservation without rendering a creation/copy form.
     * The real renderer must consume provided selection rather than reread its own API or infer a missing Event from navigation text.
     */
    it('retains admitted creation selection and public copy projections while withholding SSR forms', async () => {
        const fetch = vi.fn(() => {throw new Error('SSR must retain server-owned initial selection');});
        vi.stubGlobal('fetch', fetch);
        const option: EventPickerOptionContract = {id: entityId, title: 'Admitted initial event',
            description: null, startDate: '2026-10-07', endDate: '2026-10-08', archived: false, deadlinePassed: false};
        for (const selectedEvent of [option, null]) {
            const result = await render(`/packing/create?eventId=${entityId}`, {
                session: {...session, kind: 'account', activeProfile: {id: profileId, name: 'Account owner'}},
                pageEntry: {kind: 'render'}, packingSelectedEvent: selectedEvent,
                packingCreateContext: {resourceType: 'packing', completeness: 'complete',
                    policies: [], pairs: [], optionalPairs: [], mandatoryPairs: [], unresolved: []},
            });
            const document = new DOMParser().parseFromString(result.html, 'text/html');
            expect(document.querySelector('[data-frontend-initial-loading]')).not.toBeNull();
            expect(document.querySelector('#create-event-button')).toBeNull();
            expect(JSON.parse(result.state).packingSelectedEvent).toEqual(selectedEvent);
        }
        const result = await render(`/packing/${entityId}/duplicate`, {session,
            packingDuplicate: {title: 'Public copy', description: 'Copied description', eventId: null,
                items: [{title: 'Camping stove', description: null, maxAssignees: null, requiredByAll: true}],
                formContext: {resourceType: 'packing', completeness: 'complete',
                    policies: [], pairs: [], optionalPairs: [], mandatoryPairs: [], unresolved: []}},
        });
        const document = new DOMParser().parseFromString(result.html, 'text/html');
        expect(document.querySelector('[data-frontend-initial-loading]')).not.toBeNull();
        expect(document.querySelector('main form')).toBeNull();
        expect(JSON.parse(result.state).packingDuplicate).toMatchObject({title: 'Public copy', description: 'Copied description'});
        expect(result.javascriptRequired).toBe(true);

        expect(fetch).not.toHaveBeenCalled();
    });

    /**
     * Render the exact supplied Packing error for detail, guest and duplicate entries across the selected locales.
     * Require the localized error card/home navigation, no form, preserved bootstrap error and no JavaScript requirement.
     * Fetch is a refusal sentinel so an admission error cannot secretly request private Packing content.
     */
    it('renders localized packing admission errors without private views or unsupported-page fallback', async () => {
        const fetch = vi.fn(() => {throw new Error('An admission error must not request private packing data');});
        vi.stubGlobal('fetch', fetch);
        for (const {locale, suffix} of [{locale: 'en', suffix: ''}, {locale: 'de', suffix: '/guest'}, {locale: 'en', suffix: '/duplicate'}]) {
            const result = await render(`/packing/${entityId}${suffix}`, {
                session: {...session, locale}, packingError: 'packing.notFound',
            });
            const document = new DOMParser().parseFromString(result.html, 'text/html');
            expect(document.querySelector('main [role="alert"]')?.textContent).toContain(
                locale === 'de' ? 'Packliste nicht gefunden.' : 'packing not found',
            );
            const card = document.querySelector('main section.card')!;
            expect(card.querySelector('h1.card-header')?.textContent).toBe(locale === 'de' ? 'Fehler' : 'Error');
            expect(card.querySelector('a.btn-primary')?.getAttribute('href')).toBe('/');
            expect(card.querySelector('a.btn-primary')?.textContent).toBe(locale === 'de' ? 'Startseite' : 'Home');
            expect(document.querySelector('main form')).toBeNull();
            expect(result.javascriptRequired).toBe(false);
            expect(JSON.parse(result.state).packingError).toBe('packing.notFound');
        }
        expect(fetch).not.toHaveBeenCalled();
    });

    /**
     * Render account registration with the controlled admitted Session through the actual SSR entry.
     * Require initialization output and retained context/CSRF/locale while excluding form controls and identity-field/problem bootstrap copies.
     * The fixture checks initial delivery only, without creating an account or granting permission from its Session-shaped input.
     */
    it('withholds local identity forms while retaining session admission', async () => {

        // Initial identity delivery retains admitted Session evidence without copying private form state into bootstrap.
        const locale = 'en';
        const result = await render('/users/register', {session: {...session, locale}});
        const document = new DOMParser().parseFromString(result.html, 'text/html');
        expect(document.querySelector('[data-frontend-initial-loading]')).not.toBeNull();
        expect(document.querySelector('main form')).toBeNull();
        const bootstrap = JSON.parse(result.state);
        expect(bootstrap.session).toMatchObject({context: session.context, csrfToken: session.csrfToken, locale});
        expect(bootstrap).not.toHaveProperty('identityFields');
        expect(bootstrap).not.toHaveProperty('identityFormProblem');
        expect(result.javascriptRequired).toBe(true);
    });

    /**
     * Render a valid reset-token projection and controlled Packing guest-entry projection through the real SSR entry.
     * Require initialization output and no forms while each admitted seed survives bootstrap unchanged.
     * No token reset, Guest creation or backend admission occurs in these renderer-only scenarios.
     */
    it('withholds reset and guest forms while retaining their initial admission', async () => {

        // Keep token validity and guest-entry seeds as distinct admitted inputs while deferring their forms to initialization.
        const reset = await render('/users/reset-password/fixture-token', {session, passwordReset: {valid: true}});
        const resetDoc = new DOMParser().parseFromString(reset.html, 'text/html');
        expect(resetDoc.querySelector('[data-frontend-initial-loading]')).not.toBeNull();
        expect(resetDoc.querySelector('main form')).toBeNull();
        expect(JSON.parse(reset.state).passwordReset).toEqual({valid: true});
        const guest = await render(`/packing/${entityId}/guest`, {session,
            guestEntry: {id: entityId, title: 'Guest entry fixture'}});
        const guestDoc = new DOMParser().parseFromString(guest.html, 'text/html');
        expect(guestDoc.querySelector('[data-frontend-initial-loading]')).not.toBeNull();
        expect(guestDoc.querySelector('main form')).toBeNull();
        expect(JSON.parse(guest.state).guestEntry).toEqual({id: entityId, title: 'Guest entry fixture'});
        expect(guest.javascriptRequired).toBe(true);
    });

    /**
     * Supply four independently identified owner/participant and visible/hidden Overview regions with the actual initial URL.
     * Require one initialization disclosure, the Overview skeleton and exact seed/URL preservation without forms or collection controls.
     * Reject self HTTP and visible zero-count placeholders rather than interpreting these controlled regions as actual database discovery.
     */
    it('retains independent admitted overview regions without exposing their interactive controls during SSR', async () => {
        const fetch = vi.fn(() => { throw new Error('SSR must not call its own API'); });
        vi.stubGlobal('fetch', fetch);
        const account: SessionViewContract = {...session, kind: 'account',
            activeProfile: {id: profileId, name: 'Account fixture'}, profiles: [{id: profileId, name: 'Account fixture'}], logoutUrl: '/users/logout'};
        const url = '/users/dashboard?participant_hidden_open=1&owner_main_q=equipment';
        const overview = [region('participant', 'main'), region('participant', 'hidden'), region('owner', 'main'), region('owner', 'hidden')];
        overview[2].q = 'equipment';
        const result = await render(url, {session: account, overview});
        const document = new DOMParser().parseFromString(result.html, 'text/html');
        expect(document.querySelector('[data-frontend-initial-loading]')).not.toBeNull();
        expect(result.html.match(/data-frontend-initial-loading/gu)).toHaveLength(1);
        expect(result.html).toContain('data-loading-skeleton="overview"');
        expect(result.html).not.toContain('badge bg-secondary ms-2">0');
        expect(result.javascriptRequired).toBe(true);
        expect(document.querySelector('main form')).toBeNull();
        expect(document.querySelector('[data-collection]')).toBeNull();
        const bootstrap = JSON.parse(result.state);
        expect(bootstrap.overview).toEqual(overview);
        expect(bootstrap.initialUrl).toBe(url);
        expect(fetch).not.toHaveBeenCalled();
    });
});
