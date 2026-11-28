// @vitest-environment happy-dom

/** Exercise Overview, Help and Event-picker read/navigation lifetimes through mounted production owners.
 * Held HTTP/discovery results, query observers and clocks distinguish current authority, retained drafts,
 * typed resource identity and write acknowledgement from later delivery; no fixture proves database effects. */

import type {
    EntityCardContract,
    EventPickerOptionContract,
    EventPickerOptionsContract,
    HelpPageDataContract,
    NormalizedPermissionOwnContributionPageContract,
    OverviewCardContract,
    OverviewRegionContract,
    PackingListViewContract,
    SessionViewContract,
} from '../../src/types/shared/ApiSchemas';
import type {TestValueFactory, TestValueConsumer, TestValueCallback} from '../../src/types/tests/TestTypes';
import type {TestFrontendRefreshNavigationRepresentation, TestFrontendRefreshNavigationPhase, TestFrontendRefreshNavigationKind, TestFrontendRefreshNavigationStage, FrontendRefreshNavigationWritesPathMethod, FrontendRefreshNavigationAuthorityItemsSelected, FrontendRefreshNavigationOptions as Options} from '../../src/types/tests/TestFrontendTypes';
import type {TestSessionProof} from '../../src/types/tests/TestIdentityTypes';

import type {FrontendEventPickerSource} from '../../src/types/browser/FrontendUiTypes';
import type {EntityCardWithActions} from '../../src/types/server/UserTypes';
import type {OverviewCollection, OverviewRegion as OverviewRegionName} from '../../src/types/server/OverviewTypes';
import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';
import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {prepareFrontendInputContracts} from '../support/frontendContracts';
import {mount} from '@vue/test-utils';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import {computed, defineComponent, nextTick, reactive, type Component} from 'vue';
import {createMemoryHistory, createRouter} from 'vue-router';
import {VueQueryPlugin} from '@tanstack/vue-query';
import I18NextVue from 'i18next-vue';
import {createFrontendContext, frontendContextKey, useFrontend} from '../../src/frontend/app/context';
import {helpKeys, overviewKeys, packingKeys} from '../../src/frontend/app/queries/queryKeys';
import {refetchFreshQueries} from '../../src/frontend/app/queries/queryCache';
import {ApiFailure} from '../../src/frontend/app/transport/errors';
import {ObsoleteRequestError} from '../../src/frontend/app/transport/errors';
import {useHelpApi} from '../../src/frontend/features/help/api';
import {useOverviewApi} from '../../src/frontend/features/overview/api';
import HelpPage from '../../src/frontend/features/help/HelpPage.vue';
import PackingPage from '../../src/frontend/features/packing/PackingPage.vue';
import EventPicker from '../../src/frontend/components/forms/EventPicker.vue';
import PermissionOwnContributions from '../../src/frontend/components/permissions/PermissionOwnContributions.vue';
import OverviewRegion from '../../src/frontend/features/overview/OverviewRegion.vue';
import OverviewPage from '../../src/frontend/features/overview/OverviewPage.vue';
import OverviewCard from '../../src/frontend/components/entity/EntityCard.vue';
import AppNavigationDropdown from '../../src/frontend/components/shell/AppNavigationDropdown.vue';
import ActionButton from '../../src/frontend/components/feedback/ActionButton.vue';
import App from '../../src/frontend/app/App.vue';

beforeAll(() => prepareFrontendInputContracts([
    'getOverview',
    'setActivityAutomaticArchival',
    'restoreActivityPlan',
    'getEventHeader',
    'getPackingHeader',
    'getDriversHeader',
    'getSurveyHeader',
    'getActivityHeader',
    'archiveDriversList',
    'restoreDriversList',
    'archiveSurvey',
    'restoreSurvey',
    'setOverviewVisibility',
]));

const profileId = '11111111-1111-4111-8111-111111111111';
const eventId = '22222222-2222-4222-8222-222222222222';
const otherId = '33333333-3333-4333-8333-333333333333';
const session: SessionViewContract & TestSessionProof = {
    kind: 'account', context: 'refresh-context-1234567890', csrfToken: 'refresh-csrf-1234567890', locale: 'en',
    deployment: {buildId: 'fixture', apiCompatibility},
    activeProfile: {id: profileId, name: 'Owner'}, profiles: [{id: profileId, name: 'Owner'}],
    loginUrl: '/users/login', logoutUrl: '/users/logout', shell: {version: 'fixture', imprintUrl: '/imprint',
        privacyPolicyUrl: '/privacy', localLoginEnabled: true, oidcEnabled: false, oidcName: 'SSO'},
};
const event: EventPickerOptionContract = {id: eventId, title: 'Authorized camp',
    startDate: '2026-10-07', endDate: '2026-10-08', archived: true, description: null, deadlinePassed: false};
const card: EntityCardWithActions = {
    id: otherId, type: 'survey', title: 'Latest survey', description: null, url: '/survey/' + otherId,
    headerUrl: null, headerVersion: null, eventContext: null, children: null,
    archived: false, inheritedArchived: false, visibility: 'default', overviewHidden: false,
    capabilities: {archive: false, restore: false, duplicate: false, remove: false},
};
const packing: PackingListViewContract = {
    entityType: 'packing', id: eventId, title: 'Shared equipment', description: null,
    headerUrl: null, headerVersion: null, orderToken: '"order"', currentEventId: null, currentEventUrl: null,
    archived: false, inheritedArchived: false,
    capabilities: {editTitle: false, editDescription: false, selfAssign: true, addItem: true,
        reorder: false, manageSettings: false},
    counters: {participants: 0, open: 0, empty: 0}, items: [],
};
const cleanups: Array<TestValueFactory<void | Promise<void>>> = [];
afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) await cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
});

/** Encode the selected controlled JSON/status with the current fixture actor's response evidence. */
function json(value: unknown, status = 200): Response {
    return new Response(JSON.stringify(value), {status, headers: {'Content-Type': 'application/json',
            'X-Surveyor-Context': session.context}});
}

/** Hold external delivery independently of production cancellation until the case releases its outcome. */
function deferred<T>() {
    let resolve!: TestValueConsumer<T>;
    const promise = new Promise<T>(finish => { resolve = finish; });
    return {promise, resolve};
}

/** Bind a controlled discovery reader to actor/locale/filter/page cache keys; the real picker owns admission. */
function pickerSource(search: FrontendEventPickerSource['search']): FrontendEventPickerSource {
    return {search,
        pageKey: (actor, locale, filters, query) => ['selection-fixture', actor, locale, filters, query],
        filterKey: (actor, locale, filters) => ['selection-fixture', actor, locale, filters]};
}

/** Project the requested page/search/event filter into a bounded two-card fixture, without a server lookup. */
function region(request: Request): OverviewRegionContract {
    const query = new URL(request.url).searchParams;
    const page = Number(query.get('page') ?? 1);
    return {collection: 'owner', region: 'main', q: query.get('q') ?? '', type: 'all', availableTypes: ['survey'],
        page, childPage: 1, eventId: query.get('eventId'), pageSize: 1, totalEntities: 2, hiddenEntities: 0,
        regionEntities: 2, matchingEntities: 2, totalCards: 2, totalChildren: 0,
        hasPrevious: page > 1, hasNext: page < 2, parent: null, items: [card]};
}

/** Exercise the real transport envelope boundary rather than manufacturing a query
 * error. A safe future response can establish denial without granting a known code. */
function readFailure(status: number, representation: TestFrontendRefreshNavigationRepresentation): Response {
    const headers = {'Content-Type': representation === 'html' ? 'text/html' : 'application/json',
        'X-Surveyor-Context': session.context};
    if (representation === 'html') return new Response('<html><body>Temporary proxy failure</body></html>', {status, headers});
    const body = representation === 'malformed' ? {code: 'FORBIDDEN'}
        : {type: 'urn:surveyor:problem:future-read-denial', title: 'Unavailable',
            status: representation === 'mismatched' ? (status === 404 ? 403 : 404) : status,
            detail: 'Read access is unavailable.', requestId: 'future-overview-read', code: 'FUTURE_READ_DENIAL'};
    return new Response(JSON.stringify(body), {status, headers});
}

/** Vary root versus grouped-parent membership using the requested Event filter, preserving the base page fixture. */
function eventRegion(request: Request): OverviewRegionContract {
    const view = region(request);
    const parent = {...card, id: eventId, type: 'event' as const, title: 'Camp', url: '/event/' + eventId,
        children: {matching: 1, total: 1}};
    return {...view, availableTypes: ['event', 'survey'], parent: view.eventId ? parent : null,
        totalChildren: view.eventId ? 1 : 0, items: view.eventId ? [card] : [parent]};
}

/** Compare the native HTML submit contract, including selected type and menu order. */
function filterChoices(element: ParentNode) {
    const buttons = [...element.querySelectorAll<HTMLButtonElement>('button.dropdown-item[data-type]')];
    return buttons.map(button => ({label: button.textContent?.trim(), classes: button.className,
        type: button.type, name: button.name, value: button.value, dataType: button.dataset.type,
        selected: button.getAttribute('aria-pressed')}));
}

/** Mount the selected owner with a local router/query context and controlled HTTP/discovery boundary.
 * Optional preparation starts joined reads before mounting; reactive props and prior history expose
 * disposal/reuse. AppDialog alone is a slot container, so this helper establishes no modal focus behavior.
 * Registered teardown unmounts components before canceling reads and disposing the context lifetime. */
async function mounted(component: Component, props: Record<string, unknown>,
    handler: TestValueCallback<Request, Promise<Response>> = async request => json(region(request)),
    path = '/users/dashboard', previous = '/before', shell?: Component, prepare?: TestValueConsumer<ReturnType<typeof createFrontendContext>>) {
    const request = vi.fn((input: RequestInfo | URL) => handler(input as Request));
    const context = createFrontendContext({session}, true, request);
    context.hydrated.value = true;
    prepare?.(context);
    const componentProps = reactive({...props});
    const router = createRouter({history: createMemoryHistory(), routes: [
            {path: '/users/dashboard', component, props: () => componentProps},
            {path: '/packing/:listId', component, props: () => componentProps},
            {path: '/help', component, props: () => componentProps},
            {path: '/before', component: defineComponent({template: '<p>Before overview</p>'})},
        ]});
    await router.push(previous);
    await router.push(path);
    const root = mount(shell ?? defineComponent({template: '<RouterView />'}), {attachTo: document.body, global: {
            plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}],
                [I18NextVue, {i18next: context.i18next}]],
            provide: {[frontendContextKey as symbol]: context},
            stubs: {AppDialog: defineComponent({template: '<section><slot /><slot name="footer" /></section>'})},
        }});
    cleanups.push(async () => {
        root.unmount();
        await context.queryClient.cancelQueries();
        context.start()();
    });
    await flushPromises();

    /** Publish caller-owned prop changes through the mounted owner, then wait for Vue's render turn. */
    async function update(values: Record<string, unknown>): Promise<void> {
        Object.assign(componentProps, values);
        await nextTick();
    }
    return {wrapper: root.findComponent(component), root, router, context, request, update};
}

describe('Overview Packing lifecycle actions', () => {
    it('explains Duplicate only for a qualified guest Overview card and clears the prior actor link', async () => {
        const equipment: EntityCardWithActions = {...card, type: 'packing', title: 'Shared equipment', url: `/packing/${otherId}`};
        const schedule: OverviewCardContract = {...card, id: eventId, type: 'activity', title: 'Readmitted schedule',
            url: `/activity/${eventId}`};
        const guest: SessionViewContract & TestSessionProof = {...session, kind: 'guest', context: 'overview-guest-context-1234567890'};
        const guestManaged = deferred<void>();
        let current = session;
        let requestedGuestManaged = false;

        /** Deliver ordinary cards and the compatible Access fields for the current Session and requested collection. */
        async function readDuplicateAvailability(request: Request): Promise<Response> {
            const actor = current;
            const url = new URL(request.url);
            const managed = url.searchParams.get('collection') === 'owner';
            let projection: SessionViewContract | OverviewRegionContract = actor;
            if (url.pathname === '/api/v1/overview') {
                const isGuest = actor.kind === 'guest';
                if (managed && isGuest) {
                    requestedGuestManaged = true;
                    await guestManaged.promise;
                }
                const managedEquipment = {...equipment, capabilities: {...equipment.capabilities,
                    ...(isGuest ? {duplicateRequiresAccount: true as const} : {duplicate: true})}};
                const items = managed ? [managedEquipment, schedule] : [equipment];
                projection = {...region(request), collection: managed ? 'owner' : 'participant',
                    availableTypes: managed ? ['packing', 'activity'] : ['packing'], pageSize: 24,
                    totalEntities: items.length, regionEntities: items.length, matchingEntities: items.length,
                    totalCards: items.length, hasNext: false, items,
                    ...(managed && isGuest ? {
                        accessEntries: [{title: schedule.title,
                            resource: {resourceType: 'activity' as const, resourceId: schedule.id}}],
                        accessPagination: {page: 1, hasPrevious: false, hasNext: true},
                    } : {})};
            }
            return new Response(JSON.stringify(projection), {headers: {'Content-Type': 'application/json',
                'X-Surveyor-Context': actor.context}});
        }

        const {wrapper, context, router, request} = await mounted(OverviewPage, {}, readDuplicateAvailability,
            '/users/dashboard?owner_main_accessPage=retired');
        const duplicateLink = `a[href="${equipment.url}/duplicate"]`;
        const managed = () => wrapper.get('[data-collection="owner"][data-region="main"]');
        expect(managed().get(duplicateLink).text()).toBe('Duplicate');

        try {
            current = guest;
            await context.refreshSession();
            await flushPromises();
            expect(requestedGuestManaged).toBe(true);
            expect(wrapper.find(duplicateLink).exists()).toBe(false);
            expect(managed().find('article.js-item').exists()).toBe(false);
        } finally {
            guestManaged.resolve(undefined);
            await flushPromises();
        }

        const reason = context.messages.value.t('common.actorPrerequisite.fullAccount');
        const duplicateAction = 'button.btn-info, a[href$="/duplicate"]';
        const equipmentCard = managed().get('article[data-type="packing"]');
        const blocked = equipmentCard.get('button.btn-info[aria-disabled="true"]');
        expect(blocked.text()).toContain('Duplicate');
        expect(blocked.attributes('type')).toBe('button');
        expect(blocked.attributes('title')).toBe(reason);
        expect(blocked.get(`#${blocked.attributes('aria-describedby')}`).text()).toBe(reason);
        const scheduleCard = managed().get('article[data-type="activity"]');
        expect(scheduleCard.find(duplicateAction).exists()).toBe(false);
        expect(wrapper.get('[data-collection="participant"] article').find(duplicateAction).exists()).toBe(false);

        // The older URL and compatible wire fields do not create another navigation surface.
        expect(scheduleCard.get(`a[href="${schedule.url}"]`).text()).toContain(schedule.title);
        expect(managed().text().split(schedule.title)).toHaveLength(2);
        expect(managed().findAll('button').some(button => button.text() === context.messages.value.t('overview.next'))).toBe(false);
        expect(request.mock.calls.some(([input]) => new URL((input as Request).url).searchParams.has('accessPage'))).toBe(false);
        expect(wrapper.find(duplicateLink).exists()).toBe(false);
        await blocked.trigger('click');
        expect(router.currentRoute.value.path).toBe('/users/dashboard');
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
    });

    it('opens hidden regions from initial and same-page query navigation without losing their filters', async () => {
        const {wrapper, router, request} = await mounted(OverviewPage, {}, async request => {
            const query = new URL(request.url).searchParams;
            const value: OverviewRegionContract = {
                collection: query.get('collection') as OverviewCollection, region: query.get('region') as OverviewRegionName,
                q: query.get('q') ?? '', type: 'all', availableTypes: [],
                page: 1, childPage: 1, eventId: query.get('eventId'), pageSize: 24,
                totalEntities: 1, hiddenEntities: 1, regionEntities: 0, matchingEntities: 0, totalCards: 0,
                totalChildren: 0, hasPrevious: false, hasNext: false, parent: null, items: [],
            };
            return json(value);
        }, `/users/dashboard?owner_hidden_q=equipment&owner_hidden_event=${eventId}`);
        const hiddenButtons = () => wrapper.findAll('[aria-controls$="-hidden"]');
        expect(hiddenButtons().map(button => button.attributes('aria-expanded'))).toEqual(['false', 'true']);
        const queries = () => request.mock.calls.map(([input]) => new URL((input as Request).url).searchParams);
        expect(queries().some(query => query.get('collection') === 'owner' && query.get('region') === 'hidden'
            && query.get('q') === 'equipment' && query.get('eventId') === eventId)).toBe(true);

        await router.push({path: '/users/dashboard', query: {...router.currentRoute.value.query, participant_hidden_q: 'tent', participant_hidden_open: '1'}});
        await flushPromises();
        expect(hiddenButtons().map(button => button.attributes('aria-expanded'))).toEqual(['true', 'true']);
        expect(queries().some(query => query.get('collection') === 'participant' && query.get('region') === 'hidden'
            && query.get('q') === 'tent')).toBe(true);

        // Confirmed empty main regions omit native search/filter controls and retain
        // their integrated Refresh action. Each disclosed filtered hidden region
        // still owns its independent form and saved URL.
        for (const [collection, expected] of [['participant', 'tent'], ['owner', 'equipment']] as const) {
            const main = wrapper.get(`[data-collection="${collection}"][data-region="main"]`);
            const hidden = wrapper.get(`[data-collection="${collection}"][data-region="hidden"]`);
            const header = wrapper.findAll('.entity-overview').find(section =>
                section.find(`[data-collection="${collection}"][data-region="main"]`).exists())!.get('.accordion-header');
            expect(main.find('input[type="search"], details').exists()).toBe(false);
            expect(main.findAll('button')).toHaveLength(0);
            expect(main.get('h3').classes()).toContain('visually-hidden');
            expect(main.get('form').classes()).not.toContain('mb-3');
            expect(header.findAll('button[aria-label="Refresh"]')).toHaveLength(1);
            expect(header.get('button[aria-label="Refresh"]').attributes('disabled')).toBeUndefined();
            expect(hidden.get<HTMLInputElement>('input[type="search"]').element.value).toBe(expected);
        }
        expect(router.currentRoute.value.query).toMatchObject({owner_hidden_q: 'equipment',
            owner_hidden_event: eventId, participant_hidden_q: 'tent', participant_hidden_open: '1'});
    });

    it('presents and refreshes the combined case-insensitive trailing-slash dashboard URL', async () => {
            const path = '/USERS/DASHBOARD/';
            const {wrapper, router, request} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'},
                async captured => json(region(captured)), path);
            expect(router.currentRoute.value.matched[0]!.path).toBe('/users/dashboard');
            for (const spelling of ['/users/dashboard/', '/users/DASHBOARD'])
                expect(router.resolve(spelling).matched[0]).toBe(router.resolve('/users/dashboard').matched[0]);
            expect(wrapper.get('article.card').text()).toContain(card.title);

            // A valid route spelling must not discard successful data as obsolete,
            // either on entry or through the existing explicit read owner.
            const reads = request.mock.calls.length;
            await wrapper.get('button[aria-label="Refresh"]').trigger('click');
            await flushPromises();
            expect(request.mock.calls.length).toBeGreaterThan(reads);
            expect(wrapper.get('article.card').text()).toContain(card.title);
            expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
        },
    );

    it.each([
            {restore: false, inherited: true, confirmation: 'packing.confirmArchiveIndependent', success: 'overview.archived'},
        {restore: true, inherited: true, confirmation: 'packing.confirmRestore', success: 'overview.restored'},
    ] as const)('preserves Overview confirmation, cancellation and global feedback for $confirmation', async action => {
        vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
        const confirmation = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
        vi.stubGlobal('confirm', confirmation);
        let writes = 0;
        const packingCard: OverviewCardContract = {...card, type: 'packing',
            url: `/packing/${card.id}`, inheritedArchived: action.inherited,
            capabilities: {...card.capabilities, archive: !action.restore, restore: action.restore}};
        const {wrapper, context, request} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'},
            async function readLifecycle(captured): Promise<Response> {
                if (captured.method === 'POST') {
                    expect(new URL(captured.url).pathname).toBe(`/api/v1/packing-lists/${card.id}/${action.restore ? 'restore' : 'archive'}`);
                    writes++;
                    return json({changed: true});
                }
                return json({...region(captured), availableTypes: ['packing'], items: [packingCard]});
            });

        // The existing region's query, command and API owners survive a locale
        // change; the shared action still obtains current confirmation wording.
        context.locale.value = 'de';
        await flushPromises();
        const button = wrapper.findAll('button.dropdown-item').find(candidate => candidate.text()
            === context.messages.value.t(action.restore ? 'common.restore' : 'common.archive'))!;
        (button.element.closest('details') as HTMLDetailsElement).open = true;
        await button.trigger('click');
        await flushPromises();
        expect(confirmation).toHaveBeenLastCalledWith(context.messages.value.t(action.confirmation));
        expect(writes).toBe(0);
        expect(wrapper.find('.frontend-notification').exists()).toBe(false);
        const readsBeforeConfirmation = request.mock.calls.length;

        // The same command refreshes its region and publishes through shared
        // notification presentation without capturing a native section target.
        (button.element.closest('details') as HTMLDetailsElement).open = true;
        await button.trigger('click');
        await flushPromises();
        expect(writes).toBe(1);
        expect(request.mock.calls.length).toBeGreaterThan(readsBeforeConfirmation + 1);
        expect(wrapper.get('.frontend-notification').text()).toBe(context.messages.value.t(action.success));
    });
});

describe('Overview contextual menu progress', () => {
    it.each([
        {label: 'Archive for everyone', method: 'POST', suffix: 'archive', failed: true},
        {label: 'Pause automatic archival', method: 'PUT', suffix: 'automatic-archive', failed: false},
        {label: 'Hide for me', method: 'PUT', suffix: 'visibility', failed: false},
    ])(
        'keeps only the initiating card visible through $label and its fresh read (failed=$failed)', async gesture => {
            vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']});
            vi.stubGlobal('confirm', vi.fn(() => true));
            const write = deferred<Response>();
            const read = deferred<Response>();
            const selected = {...card, type: 'event' as const, title: 'Menu Event', url: `/event/${otherId}`,
                capabilities: {...card.capabilities, archive: true}, automation: {paused: false, canManage: true}};

            // A sibling family deliberately shares the UUID. Presentation belongs to
            // the typed card that initiated the operation, rather than every match.
            const sibling = {...card, type: 'packing' as const, title: 'Menu Packing', url: `/packing/${otherId}`,
                capabilities: {...card.capabilities, archive: true}};
            let writes = 0;
            let freshRead = false;
            let recovery = false;
            const {wrapper, context, request} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'},

                /** Capture one typed command, then hold its follow-up read separately; explicit recovery
                 * returns the ordinary region without replaying the acknowledged gesture. */
                async function deliverCardGesture(captured): Promise<Response> {
                    if (captured.method !== 'GET') {
                        writes++;
                        expect(captured.method).toBe(gesture.method);
                        expect(new URL(captured.url).pathname.endsWith('/' + gesture.suffix)).toBe(true);
                        return write.promise;
                    }
                    if (writes && !recovery) { freshRead = true; return read.promise; }
                    return json({...region(captured), availableTypes: ['event', 'packing'], pageSize: 12,
                        hasNext: false, items: [selected, sibling]});
                });
            const initiating = wrapper.get('article[data-type="event"]');
            const adjacent = wrapper.get('article[data-type="packing"]');
            const input = wrapper.get<HTMLInputElement>('input[type="search"]');
            await input.setValue('Menu');
            const button = initiating.findAll('button.dropdown-item').find(value => value.text() === gesture.label)!;
            const details = button.element.closest('details') as HTMLDetailsElement;

            try {
                details.open = true;
                await button.trigger('click');
                await flushPromises();
                expect(details.open).toBe(false);
                expect(initiating.get('summary .frontend-card-action-progress').text()).toBe(context.messages.value.t('common.pending'));
                expect(adjacent.find('.frontend-card-action-progress').exists()).toBe(false);
                expect((button.element as HTMLButtonElement).disabled).toBe(true);
                (button.element as HTMLButtonElement).click();
                expect(writes).toBe(1);

                // Confirmed writes retain their visible initiating progress until the
                // existing command's authoritative follow-up read finishes.
                write.resolve(json(gesture.suffix === 'visibility'
                    ? {visibility: 'hidden', overviewHidden: true, archived: false} : {changed: true}));
                await flushPromises();
                expect(freshRead).toBe(true);
                expect(initiating.find('.frontend-card-action-progress').exists()).toBe(true);
                expect(adjacent.find('.frontend-card-action-progress').exists()).toBe(false);
                expect(input.element.value).toBe('Menu');
                expect(wrapper.get('article[data-type="event"]').element).toBe(initiating.element);

                // Either fresh-read outcome clears progress without replaying the
                // confirmed operation. A failure preserves its warning and old card.
                read.resolve(gesture.failed ? readFailure(429, 'html') : json({...region(new Request('http://localhost/')),
                    availableTypes: ['event', 'packing'], pageSize: 12, hasNext: false, items: [selected, sibling]}));
                await flushPromises();
                expect(wrapper.find('.frontend-card-action-progress').exists()).toBe(false);
                if (gesture.failed) expect(wrapper.text()).toContain(context.messages.value.t('state.savedRefreshFailed'));
                expect(input.element.value).toBe('Menu');
                expect(wrapper.get('article[data-type="event"]').element).toBe(initiating.element);
                recovery = true;
                await context.queryClient.refetchQueries({queryKey: overviewKeys.all(session.context), type: 'active'});
                await flushPromises();
                expect(wrapper.find('.frontend-card-action-progress').exists()).toBe(false);
                expect(request.mock.calls.filter(([value]) => (value as Request).method !== 'GET')).toHaveLength(1);
                expect(input.element.value).toBe('Menu');
            } finally {
                write.resolve(json({changed: false}));
                read.resolve(json({...region(new Request('http://localhost/')), items: [selected, sibling]}));
                await flushPromises();
            }
        });
});

describe('Overview independent schedule controls', () => {
    it.each(([
        {type: 'event', parent: false}, {type: 'activity', parent: false}, {type: 'event', parent: true},
    ] as const).filter(row => row.type === 'activity' || row.parent))('shares admitted $type schedule commands and restore consent (parent=$parent)', async function exercisesSchedule(candidate) {
        vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
        const confirmation = vi.fn(() => false);
        vi.stubGlobal('confirm', confirmation);
        const schedule: EntityCardWithActions = {...card, type: candidate.type,
            url: `/${candidate.type}/${card.id}`, title: 'Archived scheduled root',
            archived: true, visibility: 'shown', overviewHidden: false,
            automation: {paused: true, canManage: true},
            capabilities: {...card.capabilities, restore: true}};
        const root = candidate.type === 'event' ? 'events' : 'activity-plans';
        const writes: FrontendRefreshNavigationWritesPathMethod[] = [];

        /** Only HTTP supplies saved state. The generated feature API, shared
         * command and actual region refresh must publish the next visible action. */
        async function serveScheduledOverview(request: Request): Promise<Response> {
            const path = new URL(request.url).pathname;
            if (request.method !== 'GET') {
                const body = request.method === 'PUT' ? await request.json() : null;
                writes.push({path, method: request.method, body});
                if (request.method === 'PUT') schedule.automation!.paused = body.paused;
                else {
                    schedule.archived = false;
                    schedule.automation!.paused = true;
                    schedule.capabilities.restore = false;
                    schedule.capabilities.archive = true;
                }
                return json({changed: true});
            }
            const view = {...region(request), availableTypes: [candidate.type],
                parent: candidate.parent ? schedule : null, items: candidate.parent ? [] : [schedule]};
            return json(view);
        }

        const visit = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, serveScheduledOverview);
        const {wrapper, context, request} = visit;
        await vi.waitFor(() => expect(wrapper.findAll('button.dropdown-item')
            .some(button => button.text() === 'Resume automatic archival')).toBe(true));

        /** Open the real disclosure before invoking a currently rendered action.
         * Each fresh GET replaces its label from admitted state, not a local mirror. */
        async function choose(label: string): Promise<void> {
            const button = wrapper.findAll('button.dropdown-item').find(control => control.text() === label)!;
            expect(button, label).toBeDefined();
            (button.element.closest('details') as HTMLDetailsElement).open = true;
            await button.trigger('click');
            await flushPromises();
        }

        // Canceled resumption never dispatches. Confirming it sends exactly the
        // existing feature command; the fresh read then exposes immediate Pause.
        await choose('Resume automatic archival');
        expect(confirmation).toHaveBeenLastCalledWith(context.messages.value.t('event.organizer.confirmResumeAutomation'));
        expect(writes).toEqual([]);
        confirmation.mockReturnValue(true);
        await choose('Resume automatic archival');
        expect(writes).toEqual([{path: `/api/v1/${root}/${card.id}/automatic-archive`, method: 'PUT', body: {paused: false}}]);
        expect(wrapper.text()).toContain('Pause automatic archival');
        const confirmationsBeforePause = confirmation.mock.calls.length;
        await choose('Pause automatic archival');
        expect(confirmation).toHaveBeenCalledTimes(confirmationsBeforePause);
        expect(writes[1]).toEqual({path: `/api/v1/${root}/${card.id}/automatic-archive`, method: 'PUT', body: {paused: true}});
        expect(wrapper.text()).toContain('Resume automatic archival');

        // Restoration's meaningful schedule warning is shared with Settings and
        // Event children. Event keeps its fuller explicit parent/child wording.
        confirmation.mockReturnValue(false);
        await choose('Restore for everyone');
        const restoreKey = candidate.type === 'event' ? 'event.confirmRestore' : 'event.organizer.confirmRestoreScheduled';
        expect(confirmation).toHaveBeenLastCalledWith(context.messages.value.t(restoreKey));
        expect(writes).toHaveLength(2);
        confirmation.mockReturnValue(true);
        const readsBeforeRestore = request.mock.calls.filter(([input]) => (input as Request).method === 'GET').length;
        await choose('Restore for everyone');
        expect(writes[2]).toEqual({path: `/api/v1/${root}/${card.id}/restore`, method: 'POST', body: null});
        expect(writes).toHaveLength(3);
        expect(wrapper.text()).toContain('Archive for everyone');
        expect(wrapper.text()).toContain('Resume automatic archival');
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'GET').length).toBeGreaterThan(readsBeforeRestore);

        // A retained DOM callback cannot bypass the common initialization gate.
        // No fresh confirmation or command is allowed after that admission ends.
        const resume = wrapper.findAll('button.dropdown-item').find(button => button.text() === 'Resume automatic archival')!;
        const confirmationsBeforeRetirement = confirmation.mock.calls.length;
        context.hydrated.value = false;
        await resume.trigger('click');
        await flushPromises();
        expect(writes).toHaveLength(3);
        expect(confirmation).toHaveBeenCalledTimes(confirmationsBeforeRetirement);
    });

    it('does not invent independent schedules for any of the four unscheduled card families', async () => {
        const types = ['packing', 'drivers', 'survey', 'activity'] as const;
        const unscheduled: OverviewCardContract[] = types.map(type => ({...card, type,
            url: `/${type}/${card.id}`, automation: undefined, capabilities: {...card.capabilities, archive: true}}));
        const {wrapper, request} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'},
            async request => json({...region(request), availableTypes: [...types], items: unscheduled,
                pageSize: 25, totalEntities: 4, regionEntities: 4, matchingEntities: 4, totalCards: 4, hasNext: false}));
        expect(wrapper.findAllComponents(OverviewCard)).toHaveLength(4);
        for (const type of types) {
            const actual = wrapper.get(`article[data-type="${type}"]`);
            expect(actual.text()).not.toContain('Resume automatic archival');
            expect(actual.text()).not.toContain('Pause automatic archival');
        }
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
    });
});

describe('visible resource recovery', () => {
    it('retains one foreground Session check while another caller owns the pending bootstrap', async () => {
        const earlier = deferred<Response>();
        const followup = deferred<Response>();
        const send = vi.fn<typeof fetch>().mockReturnValueOnce(earlier.promise).mockReturnValueOnce(followup.promise);
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
        const context = createFrontendContext({session}, true, send);
        cleanups.push(context.start());
        const pending = context.refreshSession();
        await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));

        // Multiple foreground signals cannot be satisfied by the already pending response or launch parallel calls.
        window.dispatchEvent(new Event('focus'));
        window.dispatchEvent(new Event('online'));
        await flushPromises();
        expect(send).toHaveBeenCalledTimes(1);
        earlier.resolve(json(session));
        await pending;
        await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));

        // Only the successor can carry the new preference. Both requests are ordinary reads.
        followup.resolve(json({...session, locale: 'de'}));
        await vi.waitFor(() => expect(context.session.value?.locale).toBe('de'));
        expect(send).toHaveBeenCalledTimes(2);
        expect(send.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
    });

    it('retains initiating Overview Refresh through an independently held sibling region read', async function retainsFamilyRefresh() {
        const ownerResponse = deferred<Response>();
        const participantResponse = deferred<Response>();
        let refreshing = false;
        let failOwner = false;
        let ownerTitle = card.title;
        let ownerReads = 0;
        let participantReads = 0;

        /** Both production regions retain their own delivered data. Only HTTP
         * completion is held, so their shared family reconciliation remains real. */
        async function readIndependentRegions(request: Request): Promise<Response> {
            const url = new URL(request.url);
            if (url.pathname === '/api/v1/overview/contributions') return json({scope: 'own-current-sources', records: [], nextCursor: null});
            const collection = url.searchParams.get('collection') === 'participant' ? 'participant' : 'owner';
            if (failOwner && collection === 'owner') throw new TypeError('Fixture overview connection failed');
            if (!refreshing) return json({...region(request), collection,
                items: [{...card, title: collection === 'owner' ? ownerTitle : card.title}]});
            if (collection === 'owner') { ownerReads++; return ownerResponse.promise; }
            participantReads++;
            return participantResponse.promise;
        }

        const {wrapper, context, request, router} = await mounted(OverviewPage, {}, readIndependentRegions);
        const initial = request.mock.calls.map(([input]) => new URL((input as Request).url));
        expect(initial.filter(url => url.pathname === '/api/v1/overview').map(url => url.searchParams.get('collection')).sort())
            .toEqual(['owner', 'participant']);
        const schedule = initial.filter(url => url.pathname === '/api/v1/overview/contributions');
        expect(schedule).toHaveLength(1);
        expect(schedule[0]?.searchParams.get('scheduledFrom')).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
        expect(schedule[0]?.searchParams.get('archived')).toBe('exclude');
        const owner = wrapper.get('[data-collection="owner"][data-region="main"]');
        const participant = wrapper.get('[data-collection="participant"][data-region="main"]');
        const ownerHeader = wrapper.findAll('.entity-overview').find(section =>
            section.find('[data-collection="owner"][data-region="main"]').exists())!.get('.accordion-header');
        const refresh = ownerHeader.get<HTMLButtonElement>('button[aria-label="Refresh"]');
        const disclosure = ownerHeader.get('.accordion-button');
        expect(disclosure.attributes('aria-expanded')).toBe('true');
        expect(owner.find('form button[aria-label="Refresh"]').exists()).toBe(false);
        expect(owner.get('h3').classes()).toContain('visually-hidden');
        expect(refresh.element.disabled).toBe(false);
        refresh.element.focus();
        expect(document.activeElement).toBe(refresh.element);
        const focus = vi.spyOn(refresh.element, 'focus');
        refreshing = true;
        try {
            await refresh.trigger('click');
            await vi.waitFor(() => expect([ownerReads, participantReads]).toEqual([1, 1]));

            // Refresh shares the painted heading without activating its sibling
            // disclosure or dispatching a second read from a bubbled click.
            expect(disclosure.attributes('aria-expanded')).toBe('true');
            expect(refresh.element.disabled).toBe(true);
            expect(refresh.attributes('aria-busy')).toBe('true');
            expect(refresh.find('.spinner-border').exists()).toBe(true);

            // Happy DOM retains disabled focus; reproduce Chromium's unclaimed
            // body focus so the actual shared restoration boundary is exercised.
            document.body.tabIndex = -1;
            document.body.focus();
            document.body.removeAttribute('tabindex');
            expect(document.activeElement).toBe(document.body);

            const request = new Request('http://localhost/api/v1/overview?collection=owner');
            ownerTitle = 'Owner refresh complete';
            ownerResponse.resolve(json({...region(request), items: [{...card, title: 'Owner refresh complete'}]}));
            await flushPromises();
            expect(owner.text()).toContain('Owner refresh complete');
            expect(participant.text()).toContain(card.title);

            // This region's own query has settled, but its initiating operation
            // still awaits the sibling. Neither focus nor availability releases early.
            expect(ownerHeader.get('button[aria-label="Refresh"]').element).toBe(refresh.element);
            expect(refresh.element.disabled).toBe(true);
            expect(refresh.attributes('aria-busy')).toBe('true');
            expect(refresh.find('.spinner-border').exists()).toBe(true);
            expect(document.activeElement).toBe(document.body);
            expect(focus).not.toHaveBeenCalled();
            await refresh.trigger('click');
            expect([ownerReads, participantReads]).toEqual([1, 1]);

            participantResponse.resolve(json({...region(request), collection: 'participant'}));
            await flushPromises();
            expect(refresh.element.disabled).toBe(false);
            expect(refresh.attributes('aria-busy')).toBe('false');
            expect(document.activeElement).toBe(refresh.element);
            expect(focus).toHaveBeenCalledExactlyOnceWith({preventScroll: true});
            expect(disclosure.attributes('aria-expanded')).toBe('true');
        } finally {

            // A failed assertion must not strand a query during shared cleanup.
            ownerResponse.resolve(json({...region(new Request('http://localhost/')), collection: 'owner'}));
            participantResponse.resolve(json({...region(new Request('http://localhost/')), collection: 'participant'}));

            // Each later transport read needs an unconsumed HTTP response body.
            refreshing = false;
        }

        // The same admitted region also owns explicit failed-read recovery.
        vi.useFakeTimers();
        failOwner = true;
        await refresh.trigger('click');
        await flushPromises();
        await vi.advanceTimersByTimeAsync(3100);
        await flushPromises();
        expect(owner.text()).toContain('Owner refresh complete');
        expect(owner.text()).toContain(context.messages.value.t('state.stale'));
        failOwner = false;
        await refresh.trigger('click');
        await flushPromises();
        expect(owner.text()).toContain('Owner refresh complete');
        expect(owner.text()).not.toContain(context.messages.value.t('state.stale'));
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);

        // Independent enhanced forms retain the sibling's unsubmitted draft;
        // only the submitted participant query becomes committed history.
        await router.push('/users/dashboard?owner_main_q=initial'); await flushPromises();
        const ownerInput = owner.get<HTMLInputElement>('input[type="search"]');
        const participantInput = participant.get<HTMLInputElement>('input[type="search"]');
        const beforeEditing = request.mock.calls.length;
        await ownerInput.setValue('Owner early search');
        await participantInput.setValue('Participant early search');
        expect(request).toHaveBeenCalledTimes(beforeEditing);
        const beforeSubmit = request.mock.calls.length;
        await participantInput.element.form!.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({owner_main_q: 'initial', participant_main_q: 'Participant early search'});
        expect(request).toHaveBeenCalledTimes(beforeSubmit + 1);
        expect(ownerInput.element.value).toBe('Owner early search');
    });

    it('admits a new mounted GET after a cached terminal denial without waiting for cache expiry', async function admitsColdRead() {
        let denied = true;
        let reads = 0;
        async function readColdRegion(request: Request): Promise<Response> {
            reads++;
            return denied ? readFailure(403, 'future') : json(region(request));
        }
        const {root, router, context} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, readColdRegion);
        expect(reads).toBe(1);
        expect(root.findComponent(OverviewCard).exists()).toBe(false);
        await router.push('/before');
        await flushPromises();
        expect(context.queryClient.getQueryCache().findAll({queryKey: overviewKeys.all(session.context)})).toHaveLength(1);

        // A new component visit must recheck native GET admission even while the
        // old rejected query remains cached. Its former observer cannot suspend it.
        denied = false;
        await router.push('/users/dashboard');
        await flushPromises();
        expect(reads).toBe(2);
        expect(root.findComponent(OverviewCard).exists()).toBe(true);
    });

    it('rechecks a cached missing Help topic on cold Back in the reused route component', async function admitsHelpBack() {
        let missing = true;
        let rejectedTopicReads = 0;
        const article: HelpPageDataContract = {locale: 'en', title: 'Readmitted guide',
            content: '<p>A readmitted task.</p>', docsList: [], docsGroups: [], currentDoc: 'fixture', toc: []};
        async function readHelpTopic(request: Request): Promise<Response> {
            if (new URL(request.url).searchParams.get('doc') === 'missing') {
                rejectedTopicReads++;
                if (missing) return json({type: 'about:blank', title: 'Not found', status: 404,
                    detail: 'Missing topic.', requestId: 'cold-help-topic', code: 'NOT_FOUND',
                    messageKey: 'api:errors.NOT_FOUND', params: {}}, 404);
            }
            return json(article);
        }
        const {root, router} = await mounted(HelpPage, {}, readHelpTopic, '/help?doc=missing');
        expect(root.find('.frontend-page-message').exists()).toBe(true);
        expect(rejectedTopicReads).toBe(1);
        await router.push('/help?doc=index');
        await flushPromises();
        expect(root.get('.help-content').text()).toContain('A readmitted task.');
        missing = false;
        router.back();
        await flushPromises();
        expect(rejectedTopicReads).toBe(2);
        expect(root.find('.frontend-page-message').exists()).toBe(false);
        expect(root.get('.help-content').text()).toContain('A readmitted task.');
    });

    it('consumes a joined in-flight read before terminal session-resume suppression', async function consumesJoinedRead() {
        const held = deferred<Response>();
        let reads = 0;
        let pending: Promise<unknown> | undefined;

        /** Keep the resource result shared by the preexisting query and mounted observer while allowing
         * session rereads to complete; joining must not manufacture a second resource dispatch. */
        async function readJoinedRegion(request: Request): Promise<Response> {
            if (new URL(request.url).pathname === '/api/v1/session') return json(session);
            reads++;
            return held.promise;
        }
        const {root, context} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, readJoinedRegion,
            '/users/dashboard', '/before', undefined, function prepareJoinedRead(context): void {
                const api = useOverviewApi(context);
                const parameters = {collection: 'owner' as const, region: 'main' as const};
                const scope = context.capture();
                pending = context.queryClient.fetchQuery({queryKey: overviewKeys.region(scope.context, scope.locale, parameters),
                    queryFn: ({signal}) => api.overview(parameters, scope, signal)}).catch(() => undefined);
            });
        expect(reads).toBe(1);
        held.resolve(readFailure(403, 'future'));
        await pending;
        await flushPromises();
        expect(root.findComponent(OverviewCard).exists()).toBe(false);
        await context.refreshSession();
        await flushPromises();
        expect(reads).toBe(1);
    });

    it('refreshes a readable terminal-paused dependency after a confirmed visibility command without reading hidden queries',
        async function refreshesCommittedDependencies() {
            let denied = true;
            let writes = 0;
            const reads: string[] = [];
            async function readDependentRegion(request: Request): Promise<Response> {
                if (request.method === 'PUT') {
                    writes++;
                    denied = false;
                    return json({visibility: 'shown', overviewHidden: false, archived: false});
                }
                const parameters = new URL(request.url).searchParams;
                reads.push(parameters.get('collection') + ':' + parameters.get('region'));
                if (denied && parameters.get('collection') === 'owner') return readFailure(403, 'future');
                return json({...region(request), collection: parameters.get('collection'), region: parameters.get('region')});
            }
            const {wrapper, context} = await mounted(OverviewPage, {}, readDependentRegion);

            // A closed cached variant has no eligible mounted observer and remains
            // outside this command's active dependencies, despite sharing its family.
            context.queryClient.setQueryData(overviewKeys.region(session.context, 'en', {collection: 'owner', region: 'hidden'}),
                {...region(new Request('http://localhost/overview')), region: 'hidden'});
            expect(wrapper.get('[data-collection="owner"][data-region="main"]').findComponent(OverviewCard).exists()).toBe(false);
            const participant = wrapper.get('[data-collection="participant"][data-region="main"]');
            await participant.findAll('button').find(button => button.text() === context.messages.value.t('overview.show'))!.trigger('click');
            await flushPromises();
            expect(writes).toBe(1);
            expect(wrapper.get('[data-collection="owner"][data-region="main"]').findComponent(OverviewCard).exists()).toBe(true);
            expect(reads.filter(value => value === 'owner:main')).toHaveLength(2);
            expect(reads).not.toContain('owner:hidden');
        });

    it('uses the readable observer when a hidden sibling last configured the same terminal query', async function selectsReadableObserver() {
        let denied = true;
        let reads = 0;
        const siblings = defineComponent({components: {OverviewRegion}, template:
                '<section><OverviewRegion collection="owner" region="main" /><OverviewRegion collection="owner" region="main" :active="false" /></section>'});
        async function readSharedRegion(request: Request): Promise<Response> {
            reads++;
            return denied ? readFailure(403, 'future') : json(region(request));
        }
        const {root, context} = await mounted(siblings, {}, readSharedRegion);
        expect(reads).toBe(1);
        expect(root.findComponent(OverviewCard).exists()).toBe(false);

        // Both real observers share one cache entry. Its last query options belong
        // to the hidden sibling; the explicit dependency must use the readable
        // observer's feature callback and keep the hidden callback undispatched.
        denied = false;
        await refetchFreshQueries(context.queryClient, {queryKey: overviewKeys.all(session.context), type: 'active'},
            () => context.mayRead());
        await flushPromises();
        expect(reads).toBe(2);
        expect(root.findAllComponents(OverviewRegion)[0].findComponent(OverviewCard).exists()).toBe(true);
    });

    it('waits for visibility-resume session admission and retains mounted drafts through failed bootstrap and cooldown', async function preservesReadAdmission() {
        vi.useFakeTimers({toFake: ['Date']});
        vi.setSystemTime(new Date('2026-10-13T08:00:00Z'));
        const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
        const bootstrap = deferred<Response>();
        let recovered = false;

        /** Hold session resumption independently of the admitted detail; recovery toggles only the
         * session result so the real barrier/cooldown owns whether another detail read can dispatch. */
        async function readPacking(request: Request): Promise<Response> {
            if (new URL(request.url).pathname === '/api/v1/session') return recovered ? json(session) : bootstrap.promise;
            return json(packing);
        }
        const {wrapper, context, request} = await mounted(PackingPage, {}, readPacking,
            '/packing/' + eventId);
        const stop = context.start();
        cleanups.push(stop);
        const input = wrapper.get<HTMLInputElement>('#quick-title');
        await input.setValue('Retained packing draft');
        input.element.focus();
        input.element.setSelectionRange(2, 8);

        // Resuming a stale observer must wait behind the real bootstrap promise.
        visibility.mockReturnValue('hidden');
        document.dispatchEvent(new Event('visibilitychange'));
        await nextTick();
        vi.setSystemTime(new Date('2026-10-13T08:00:31Z'));
        visibility.mockReturnValue('visible');
        document.dispatchEvent(new Event('visibilitychange'));
        await flushPromises();
        expect(request.mock.calls.map(([value]) => new URL((value as Request).url).pathname))
            .toEqual(['/api/v1/packing-lists/' + eventId, '/api/v1/session']);
        expect(context.ready.value).toBe(true);
        expect(context.mayRead()).toBe(false);
        const refresh = wrapper.get<HTMLButtonElement>('button[aria-label="Refresh"]');
        expect(refresh.element.disabled).toBe(true);
        expect(input.element.disabled).toBe(false);

        // Explicit API callers cannot bypass observer enablement. Command/response
        // scope stays valid while only new reads are paused.
        const captured = context.capture();
        await expect(context.api.checkPasswordReset('fixture-token', captured)).rejects.toBeInstanceOf(ObsoleteRequestError);
        expect(context.isCurrent(captured)).toBe(true);
        expect(request).toHaveBeenCalledTimes(2);
        bootstrap.resolve(new Response(JSON.stringify({type: 'urn:future:unavailable', title: 'Unavailable',
            status: 503, detail: 'Bootstrap is temporarily unavailable.', requestId: 'resume-session-cooldown'}),
            {status: 503, headers: {'Content-Type': 'application/json', 'Retry-After': '60'}}));
        await flushPromises();
        window.dispatchEvent(new Event('focus'));
        await flushPromises();
        expect(context.mayRead()).toBe(false);
        expect(request).toHaveBeenCalledTimes(2);
        expect(wrapper.get('#quick-title').element).toBe(input.element);
        expect(input.element.value).toBe('Retained packing draft');
        expect([input.element.selectionStart, input.element.selectionEnd]).toEqual([2, 8]);
        expect(document.activeElement).toBe(input.element);
        expect(refresh.element.disabled).toBe(true);

        // Only a later admitted bootstrap restores automatic read dispatch.
        recovered = true;
        vi.setSystemTime(new Date('2026-10-13T08:01:32Z'));
        await context.refreshSession();
        await flushPromises();
        expect(context.mayRead()).toBe(true);
        expect(request.mock.calls.filter(([value]) => new URL((value as Request).url).pathname === '/api/v1/packing-lists/' + eventId))
            .toHaveLength(2);
        expect(wrapper.get('#quick-title').element).toBe(input.element);
        expect(refresh.element.disabled).toBe(false);
    });

    it('pauses picker paging while retaining local draft controls and resumes without replay', async function coordinatesPickerActions() {
        const bootstrap = deferred<Response>();
        const search = vi.fn<FrontendEventPickerSource['search']>(async () => ({items: [event], selected: null,
            nextCursor: 'next-batch'}));
        const {wrapper, context} = await mounted(EventPicker,
            {prefix: 'action-picker', modelValue: null, source: pickerSource(search)}, async () => bootstrap.promise);
        await wrapper.get('#action-picker-event-button').trigger('click');
        await flushPromises();
        const next = wrapper.findAll('button').find(button => button.text() === context.messages.value.t('eventPicker.nextPage'))!;
        const cancel = wrapper.findAll('button').find(button => button.text() === context.messages.value.t('common.cancel'))!;
        const reset = wrapper.findAll('button').find(button => button.text() === context.messages.value.t('eventPicker.resetFilters'))!;
        const checking = context.refreshSession();
        await nextTick();

        expect(next.attributes('disabled')).toBeDefined();
        expect(cancel.attributes('disabled')).toBeUndefined();
        expect(reset.attributes('disabled')).toBeUndefined();
        expect(wrapper.get<HTMLInputElement>('#action-picker-search').element.disabled).toBe(false);
        expect(search).toHaveBeenCalledOnce();
        bootstrap.resolve(json(session));
        await checking;
        await flushPromises();
        expect(next.attributes('disabled')).toBeUndefined();
        expect(search).toHaveBeenCalledOnce();
        await next.trigger('click');
        await flushPromises();
        expect(search).toHaveBeenCalledTimes(2);
        await cancel.trigger('click');
        expect(search).toHaveBeenCalledTimes(2);
    });

    it('retires a retained Help Retry callback with its mounted action owner', async function retiresReadAction() {
        const {wrapper, root, request} = await mounted(HelpPage, {}, async () => readFailure(403, 'future'),
            '/help?doc=fixture');
        const retry = wrapper.findComponent(ActionButton);
        expect(retry.attributes('disabled')).toBeUndefined();

        // Retain the real parent handler supplied to the reusable control. DOM
        // removal alone cannot establish that this delayed callback is retired.
        const delayed = retry.vm.$attrs.onClick as TestValueFactory<Promise<void>>;
        const reads = request.mock.calls.length;
        root.unmount();
        await delayed();
        expect(request).toHaveBeenCalledTimes(reads);
    });

    it('changes locale without canceling or refetching a mounted machine projection', async function preservesMachineRead() {
        const machine = deferred<Response>();
        const translated = deferred<Response>();
        let machineSignal: AbortSignal | undefined;
        let translatedSignal: AbortSignal | undefined;
        let reads = 0;

        /** Capture machine and translated read signals on separate held deliveries, while one same-actor
         * preference acknowledgement supplies German; the context chooses which query family retires. */
        async function readSelectedProjection(request: Request): Promise<Response> {
            const path = new URL(request.url).pathname;
            if (path === '/api/v1/locale') return json({...session, locale: 'de'});
            if (path === '/api/v1/help') { translatedSignal = request.signal; return translated.promise; }
            if (++reads === 1) return json(packing);
            machineSignal = request.signal;
            return machine.promise;
        }
        const {wrapper, context, request} = await mounted(PackingPage, {}, readSelectedProjection,
            '/packing/' + eventId);
        const input = wrapper.get<HTMLInputElement>('#quick-title');
        await input.setValue('Locale-independent draft');
        input.element.focus();

        // Hold real machine and language-owned operations across the same preference write.
        const machineRead = context.queryClient.refetchQueries({queryKey: packingKeys.detail(session.context, eventId)});
        const scope = context.capture();
        const help = useHelpApi(context);
        const helpRead = context.queryClient.fetchQuery({queryKey: helpKeys.page(session.context, 'en', {}),
            queryFn: ({signal}) => help.help({}, scope, signal)}).catch(() => undefined);
        await flushPromises();
        await context.changeLocale('de');
        await flushPromises();
        expect(machineSignal?.aborted).toBe(false);
        expect(translatedSignal?.aborted).toBe(true);
        expect(reads).toBe(2);
        expect(wrapper.get('#quick-title').element).toBe(input.element);
        expect(input.element.value).toBe('Locale-independent draft');
        expect(document.activeElement).toBe(input.element);

        // The unchanged machine key receives its original admitted result once;
        // the retired translated response can neither reenter the cache nor replay a write.
        machine.resolve(json(packing));
        translated.resolve(json({}));
        await Promise.all([machineRead, helpRead]);
        await flushPromises();
        expect(reads).toBe(2);
        expect(request.mock.calls.filter(([value]) => (value as Request).method !== 'GET')).toHaveLength(1);
    });

    it('shares the observer read started by focus admission with ordinary resource recovery', async function sharesFocusRead() {
        vi.useFakeTimers({toFake: ['Date']});
        vi.setSystemTime(new Date('2026-10-13T09:00:00Z'));
        const fresh = deferred<Response>();
        let reads = 0;
        let signal: AbortSignal | undefined;
        async function readFocusedPacking(request: Request): Promise<Response> {
            if (new URL(request.url).pathname === '/api/v1/session') return json(session);
            if (++reads === 1) return json(packing);
            signal = request.signal;
            return fresh.promise;
        }
        const {context} = await mounted(PackingPage, {}, readFocusedPacking, '/packing/' + eventId);
        const stop = context.start();
        cleanups.push(stop);
        vi.setSystemTime(new Date('2026-10-13T09:00:31Z'));
        window.dispatchEvent(new Event('focus'));
        await flushPromises();

        // Session success re-enables the stale observer. The same focus continuation
        // joins its promise rather than aborting it and dispatching another request.
        expect(reads).toBe(2);
        expect(signal?.aborted).toBe(false);
        fresh.resolve(json(packing));
        await flushPromises();
        expect(reads).toBe(2);
    });

    it('preserves admitted picker reads during bootstrap and keeps terminal discovery explicitly recoverable',
        async function preservesPickerReadLifetime() {
            const options = deferred<EventPickerOptionsContract>();
            const bootstrap = deferred<Response>();
            let signal: AbortSignal | undefined;
            let denied = false;
            let sessionReads = 0;

            /** Hold the first admitted option read and expose its signal; later calls can reject or recover
             * without changing the picker owner, letting session resume and deliberate Retry differ. */
            const search = vi.fn<FrontendEventPickerSource['search']>(async function readAdmittedOptions(_query, _scope, currentSignal) {
                signal = currentSignal;
                if (search.mock.calls.length === 1) return options.promise;
                if (denied) throw new ApiFailure(403, {type: 'about:blank', title: 'Forbidden', status: 403,
                    detail: 'Discovery access changed.', requestId: 'picker-terminal-rejection', code: 'FORBIDDEN',
                    messageKey: 'api:errors.FORBIDDEN', params: {}});
                return {items: [event], selected: null, nextCursor: null};
            });
            const {wrapper, context} = await mounted(EventPicker,
                {prefix: 'session-admitted-options', inline: true, modelValue: null, source: pickerSource(search)},
                async () => ++sessionReads === 1 ? bootstrap.promise : json(session));
            expect(wrapper.find('[data-loading-skeleton]').exists()).toBe(true);
            const filter = wrapper.get<HTMLInputElement>('input[type="search"]');
            filter.element.focus();
            const checking = context.refreshSession();
            await flushPromises();
            expect(signal?.aborted).toBe(false);
            options.resolve({items: [event], selected: null, nextCursor: null});
            await flushPromises();
            expect(wrapper.get('[data-event-id="' + eventId + '"]').text()).toContain(event.title);
            expect(wrapper.find('[data-loading-skeleton]').exists()).toBe(false);
            expect(wrapper.get('input[type="search"]').element).toBe(filter.element);
            expect(document.activeElement).toBe(filter.element);
            bootstrap.resolve(json(session));
            await checking;
            await flushPromises();
            expect(search).toHaveBeenCalledOnce();

            // A terminal error suppresses automatic session resume but the visible
            // discovery Retry can still admit its result against feature eligibility.
            denied = true;
            await context.queryClient.refetchQueries({queryKey: ['selection-fixture'], type: 'active'});
            await flushPromises();
            await context.refreshSession();
            await flushPromises();
            expect(search).toHaveBeenCalledTimes(2);
            denied = false;
            await wrapper.findAll('button').find(button => button.text() === context.messages.value.t('common.retry'))!.trigger('click');
            await flushPromises();
            expect(search).toHaveBeenCalledTimes(3);
            expect(wrapper.get('[data-event-id="' + eventId + '"]').text()).toContain(event.title);
        });

    it('keeps terminal read rejection out of automatic session resumes and restores polling after explicit recovery',
        async function preservesTerminalReadPolicy() {
            vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']});
            let denied = false;
            let reads = 0;
            async function readRecoverableRegion(request: Request): Promise<Response> {
                if (new URL(request.url).pathname === '/api/v1/session') return json(session);
                reads++;
                return denied ? readFailure(403, 'future') : json(region(request));
            }
            const {wrapper, context} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, readRecoverableRegion);
            denied = true;
            await context.queryClient.refetchQueries({queryKey: overviewKeys.all(session.context), type: 'active'});
            await flushPromises();
            expect(reads).toBe(2);
            await vi.advanceTimersByTimeAsync(30_000);
            await context.refreshSession();
            await flushPromises();
            expect(reads).toBe(2);

            // A user can recover the disabled observer through its existing control.
            // Query state success must then restore its normal healthy polling lifetime.
            denied = false;
            await wrapper.findAll('button').find(button => button.text() === context.messages.value.t('common.retry'))!.trigger('click');
            await flushPromises();
            expect(reads).toBe(3);
            expect(wrapper.findComponent(OverviewCard).exists()).toBe(true);
            await vi.advanceTimersByTimeAsync(34_000);
            await flushPromises();
            expect(reads).toBe(4);
        });

    it.each([false, true])('retires denied Overview aggregate sources while preserving independent sibling authority (hidden open=%s)',
        async function retiresAggregateSources(hiddenOpen) {
            let denyMain = false;
            let denyHidden = false;
            async function readCountRegion(request: Request): Promise<Response> {
                const parameters = new URL(request.url).searchParams;
                const selectedRegion = parameters.get('region');
                if (parameters.get('collection') === 'owner' && (selectedRegion === 'main' ? denyMain : denyHidden))
                    return readFailure(403, 'future');
                return json({...region(request), collection: parameters.get('collection'), region: selectedRegion,
                    totalEntities: 2, hiddenEntities: 1, regionEntities: 1, matchingEntities: 1,
                    totalCards: 1, hasNext: false});
            }
            const {wrapper, context} = await mounted(OverviewPage, {}, readCountRegion,
                '/users/dashboard' + (hiddenOpen ? '?owner_hidden_open=1' : ''));
            const ownerBadge = () => wrapper.get('[aria-controls="overview-owner"] .badge').text();
            expect(ownerBadge()).toBe('2');
            denyMain = true;
            await context.queryClient.refetchQueries({queryKey: overviewKeys.regionAuthority(session.context, 'owner', 'main')});
            await flushPromises();
            expect(wrapper.get('[data-collection="owner"][data-region="main"]').findComponent(OverviewCard).exists()).toBe(false);
            expect(ownerBadge()).toBe(hiddenOpen ? '2' : '…');
            expect(wrapper.get('[aria-controls="overview-participant"] .badge').text()).toBe('2');
            if (hiddenOpen) {

                // The hidden region remains an independent admitted source until
                // its own denial; losing the main region does not fabricate zero.
                denyHidden = true;
                await context.queryClient.refetchQueries({queryKey: overviewKeys.regionAuthority(session.context, 'owner', 'hidden')});
                await flushPromises();
                expect(ownerBadge()).toBe('…');
                expect(wrapper.get('[aria-controls="overview-owner-hidden"] .badge').text()).toBe('…');
            } else expect(wrapper.find('[aria-controls="overview-owner-hidden"]').exists()).toBe(false);
        });

    it('keeps the real shell draft mounted through failed session Retry and healthy recovery', async () => {
        vi.useFakeTimers({toFake: ['Date']});
        const successfulTime = new Date('2026-10-11T08:20:00Z');
        vi.setSystemTime(successfulTime);
        let unavailable = false;
        const draft = defineComponent({template: '<input data-session-draft value="Initial draft" />'});
        const {root, context} = await mounted(draft, {}, async () => {
            if (unavailable) throw new TypeError('The session connection failed.');
            return json(session);
        }, '/users/dashboard', '/before', App);
        const input = root.get<HTMLInputElement>('[data-session-draft]');
        await input.setValue('Unsaved session recovery draft');
        input.element.focus();
        input.element.setSelectionRange(2, 9);
        unavailable = true;
        vi.setSystemTime(new Date('2026-10-11T08:20:30Z'));
        await context.refreshSession().catch(() => {});
        await flushPromises();
        const warning = root.get('.frontend-page-notices .status-notice.alert-warning');
        const retry = warning.get('button');
        expect(retry.text()).toBe(context.messages.value.t('common.retry'));
        expect(warning.text()).toContain(context.messages.value.t('state.stale'));
        expect(warning.get('[data-last-successful-refresh] time').attributes('datetime')).toBe(successfulTime.toISOString());
        expect(context.ready.value).toBe(true);

        // The control invokes the actual shell/bootstrap owner. A second failure
        // keeps one warning and the same successful receipt, draft and focus.
        await retry.trigger('click');
        await flushPromises();
        expect(root.findAll('.frontend-page-notices .status-notice.alert-warning')).toHaveLength(1);
        expect(warning.get('[data-last-successful-refresh] time').attributes('datetime')).toBe(successfulTime.toISOString());
        expect(root.get('[data-session-draft]').element).toBe(input.element);
        expect(input.element.value).toBe('Unsaved session recovery draft');
        expect([input.element.selectionStart, input.element.selectionEnd]).toEqual([2, 9]);
        expect(document.activeElement).toBe(input.element);

        unavailable = false;
        await retry.trigger('click');
        await flushPromises();
        expect(root.find('.frontend-page-notices .status-notice.alert-warning').exists()).toBe(false);
        expect(root.get('[data-session-draft]').element).toBe(input.element);
        expect(document.activeElement).toBe(input.element);
    });

    it('presents the real shell session deadline and prevents focus, timer and manual bypass', async () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']});
        vi.setSystemTime(new Date('2026-10-11T08:30:00Z'));
        let limited = false;
        let reads = 0;
        const draft = defineComponent({template: '<input data-session-draft value="Retained draft" />'});
        const {root, context} = await mounted(draft, {}, async () => {
            reads++;
            return limited ? new Response(JSON.stringify({type: 'urn:surveyor:problem:future-unavailable', title: 'Unavailable',
                status: 503, detail: 'The session read is temporarily unavailable.', requestId: 'shell-session-deadline'}),
                {status: 503, headers: {'Content-Type': 'application/json', 'Retry-After': '91'}}) : json(session);
        }, '/users/dashboard', '/before', App);
        const stop = context.start();
        cleanups.push(stop);
        await context.refreshSession();
        limited = true;
        await context.refreshSession().catch(() => {});
        await flushPromises();
        const warning = root.get('.frontend-page-notices .status-notice.alert-warning');
        const retry = warning.get('button');
        const deadline = new Date(Date.now() + 91_000);
        expect(warning.get('[data-read-retry-at] time').attributes('datetime')).toBe(deadline.toISOString());
        expect(warning.text()).toContain('The session read is temporarily unavailable.');
        expect(retry.attributes('disabled')).toBeDefined();
        await retry.trigger('click');
        window.dispatchEvent(new Event('focus'));
        await vi.advanceTimersByTimeAsync(90_999);
        await flushPromises();
        expect(reads).toBe(2);
        expect(context.ready.value).toBe(true);
        expect(root.get('[data-session-draft]').element).toBeDefined();

        limited = false;
        await vi.advanceTimersByTimeAsync(2);
        await flushPromises();
        expect(warning.find('[data-read-retry-at]').exists()).toBe(false);
        expect(retry.attributes('disabled')).toBeUndefined();
        await retry.trigger('click');
        await flushPromises();
        expect(reads).toBe(3);
        expect(root.find('.frontend-page-notices .status-notice.alert-warning').exists()).toBe(false);
    });

    it('preserves the native Filter disclosure, submit choices and English count caption', async () => {
        const projection = {...region(new Request('http://localhost/overview')), q: 'fixture',
            matchingEntities: 1, totalCards: 1, hasNext: false};
        const selection = deferred<Response>();
        const {wrapper, router} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'},
            async request => new URL(request.url).searchParams.get('type') === 'survey' ? selection.promise : json(projection),
            '/users/dashboard?owner_main_q=fixture');
        const form = wrapper.get('form');
        const trigger = form.get('summary');
        expect(trigger.attributes('role')).toBe('button');
        expect(trigger.text()).toBe('Filter');
        expect([...trigger.element.classList].sort()).toEqual(['btn', 'btn-outline-light', 'btn-sm', 'dropdown-toggle'].sort());
        expect(trigger.find('i, .badge').exists()).toBe(false);
        const heading = form.get('ul.dropdown-menu .dropdown-header');
        expect(heading.text()).toBe('Entity type');
        expect(form.find('ul.dropdown-menu .dropdown-divider').exists()).toBe(false);
        expect(filterChoices(form.element)).toEqual([
            {label: 'All types', classes: 'dropdown-item d-flex align-items-center gap-2', type: 'submit', name: 'owner_main_type', value: 'all', dataType: 'all', selected: 'true'},
            {label: 'survey', classes: 'dropdown-item d-flex align-items-center gap-2', type: 'submit', name: 'owner_main_type', value: 'survey', dataType: 'survey', selected: 'false'},
        ]);
        expect(form.get('[data-overview-matches][role="status"]').text()).toBe('1 matching entity');
        const search = form.get<HTMLButtonElement>('button[type="submit"]');
        expect([search.element.name, search.element.value]).toEqual(['owner_main_type', 'all']);

        // No general clear action existed in the native toolbar. Selected-event recovery
        // keeps its separate Show all my linked entities link below this form.
        expect(form.find('a, select').exists()).toBe(false);

        await trigger.trigger('keydown', {key: 'ArrowDown'});
        expect(form.get<HTMLDetailsElement>('details').element.open).toBe(true);
        const survey = form.get<HTMLButtonElement>('button[data-type="survey"]');
        expect(survey.attributes('aria-describedby')).toBe(heading.attributes('id'));
        survey.element.focus();
        try {
            await survey.trigger('click');
            expect(form.get<HTMLDetailsElement>('details').element.open).toBe(false);
            expect(document.activeElement).toBe(trigger.element);
        } finally { selection.resolve(json({...projection, type: 'survey'})); }
        await flushPromises();
        expect(router.currentRoute.value.query.owner_main_type).toBe('survey');
        expect(survey.attributes('aria-pressed')).toBe('true');
    });

    it.each([0, 2])('omits native search controls and retains Refresh after confirming an unfiltered empty region (%s total entities)', async total => {
        const projection = {...region(new Request('http://localhost/overview')), availableTypes: [], items: [],
            totalEntities: total, hiddenEntities: total, regionEntities: 0, matchingEntities: 0,
            totalCards: 0, hasNext: false};
        const {wrapper} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, async () => json(projection));
        expect(wrapper.find('input[type="search"]').exists()).toBe(false);
        expect(wrapper.find('details').exists()).toBe(false);
        expect(wrapper.findAll('button').map(button => button.text())).toEqual(['Refresh']);
        expect(wrapper.text()).toContain(total ? 'All your entities in this collection are in Archived and hidden below.'
            : "You don't have any administrable entities yet");
    });

    it.each((['main', 'hidden'] as const).filter(region => region === 'hidden'))('refreshes an empty %s region without losing its focused control or duplicating a pending read', async selectedRegion => {
        const fresh = deferred<Response>();
        let reads = 0;
        const empty = {...region(new Request('http://localhost/overview')), region: selectedRegion,
            availableTypes: [], items: [], totalEntities: 0, hiddenEntities: 0,
            regionEntities: 0, matchingEntities: 0, totalCards: 0, hasNext: false};

        /** Keep the read pending until a second visible Refresh attempt has
         * exercised the existing action lock. The server alone supplies new membership. */
        async function readEmptyRegion(): Promise<Response> {
            reads++;
            return reads === 1 ? json(empty) : fresh.promise;
        }

        const {wrapper, router, context} = await mounted(OverviewRegion,
            {collection: 'owner', region: selectedRegion}, readEmptyRegion);
        const refresh = wrapper.get<HTMLButtonElement>('button');
        expect(refresh.text()).toBe('Refresh');
        expect(refresh.attributes('type')).toBe('button');
        expect(wrapper.find('input[type="search"], details, nav').exists()).toBe(false);
        refresh.element.focus();
        const origin = router.currentRoute.value.fullPath;
        await refresh.trigger('click');
        await flushPromises();
        expect(refresh.element.disabled).toBe(true);
        await refresh.trigger('click');
        expect(reads).toBe(2);

        // New remote content restores search/filter controls through the same
        // owner, retaining the actual focused Refresh element and current URL.
        fresh.resolve(json({...empty, availableTypes: ['survey'], items: [card], totalEntities: 1,
            hiddenEntities: selectedRegion === 'hidden' ? 1 : 0, regionEntities: 1,
            matchingEntities: 1, totalCards: 1}));
        await flushPromises();
        expect(wrapper.get('h4.card-title').text()).toBe(card.title);
        expect(wrapper.find('input[type="search"]').exists()).toBe(true);
        expect(wrapper.findAll('button').filter(button => button.text() === 'Refresh')[0]!.element).toBe(refresh.element);
        expect(refresh.element.disabled).toBe(false);
        expect(document.activeElement).toBe(refresh.element);
        expect(router.currentRoute.value.fullPath).toBe(origin);
        expect(context.capture().context).toBe(session.context);
        expect(reads).toBe(2);
    });

    it.each([
        {query: '   ', canonical: ''},
        {query: ' fixture ', canonical: 'fixture'},
    ])('renders the native canonical search from a bookmarked initial query $query', async value => {
        const projection = {...region(new Request('http://localhost/overview')), q: value.canonical};
        if (!projection.q) Object.assign(projection, {availableTypes: [], items: [], totalEntities: 0,
            hiddenEntities: 0, regionEntities: 0, matchingEntities: 0, totalCards: 0, hasNext: false});
        const {wrapper} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'},
            async () => json(projection), '/users/dashboard?owner_main_q=' + encodeURIComponent(value.query));
        expect(wrapper.find('input[type="search"]').exists()).toBe(!!value.canonical);
        if (value.canonical) {
            expect(wrapper.get<HTMLInputElement>('input[type="search"]').element.value)
                .toBe(projection.q);
        }
    });

    it('retains the focused search draft when its current manual Refresh confirms empty membership', async () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'Date']});
        const projection = {...region(new Request('http://localhost/overview')), availableTypes: [], items: [],
            totalEntities: 0, hiddenEntities: 0, regionEntities: 0, matchingEntities: 0,
            totalCards: 0, hasNext: false};
        const authority = deferred<Response>();
        let reads = 0;
        async function read(request: Request): Promise<Response> {
            reads++;
            if (reads === 1) return json(region(request));
            if (reads === 2) return authority.promise;
            return json({...projection, q: new URL(request.url).searchParams.get('q') ?? ''});
        }
        const {wrapper, router, context} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, read);
        const input = wrapper.get<HTMLInputElement>('input[type="search"]');
        input.element.focus();
        await input.setValue('early search');
        input.element.setSelectionRange(1, 4);

        // Input retires reads that started before this draft. The real Refresh
        // starts afterward, so its empty projection is admitted by the same query
        // observer rather than merely exercising cancellation of an obsolete GET.
        await wrapper.findAll('button').find(button => button.text() === 'Refresh')!.trigger('click');
        await flushPromises();
        expect(reads).toBe(2);
        authority.resolve(json(projection));
        await flushPromises();
        expect(context.queryClient.getQueryData(overviewKeys.region(session.context, 'en',
            {collection: 'owner', region: 'main', q: undefined, type: undefined, page: undefined,
                childPage: undefined, eventId: undefined}))).toEqual(projection);
        const match = wrapper.get('[data-overview-matches][role="status"]');
        expect(match.text()).toBe('');
        expect(match.classes()).toContain('visually-hidden');
        expect(wrapper.get('input[type="search"]').element).toBe(input.element);
        expect(input.element.value).toBe('early search');
        expect(document.activeElement).toBe(input.element);
        expect([input.element.selectionStart, input.element.selectionEnd]).toEqual([1, 4]);
        await vi.advanceTimersByTimeAsync(300);
        await flushPromises();
        expect(router.currentRoute.value.query.owner_main_q).toBe('early search');
        expect(match.text()).toBe('0 matching entities');
        expect(wrapper.get('input[type="search"]').element).toBe(input.element);
    });

    it('corrects same-page Event contribution reflow while yielding to a scrolling reader', async () => {
        const activity: NormalizedPermissionOwnContributionPageContract['records'][number] = {
            context: {title: 'Setup plan', ownerName: null, mayOpen: false},
            content: {kind: 'activity-assignment', item: {itemTitle: 'Check the hall', itemDescription: null},
                day: '2027-06-01', startTime: null, endTime: null, roles: [{title: 'Hall lead', description: null}]},
        };

        /** Change an earlier visible record while leaving the focused contribution unchanged. */
        function projection(instructions: string): NormalizedPermissionOwnContributionPageContract {
            return {scope: 'own-current-sources', nextCursor: null,
                sections: [{title: 'Workshop', startDate: '2027-06-01', count: 2}],
                groups: [{type: 'packing', title: 'Supplies', count: 1}, {type: 'activity', title: 'Setup plan', count: 1}],
                records: [{context: {title: 'Supplies', ownerName: null, mayOpen: false}, content: {kind: 'packing-assignment',
                    item: {itemTitle: 'Bring signs', itemDescription: instructions}}}, activity]};
        }

        const {wrapper, update} = await mounted(PermissionOwnContributions, {contributions: projection('Original instructions'),
            openUrl: () => '/activity'});
        const summary = wrapper.get<HTMLElement>('summary').element;
        summary.focus();
        let top = 100;
        let scrollPosition = 200;
        const frames: FrameRequestCallback[] = [];
        vi.spyOn(summary, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, top, 120, 28));
        vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => scrollPosition);
        vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => frames.push(callback));
        vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
        const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
        const viewport = document.documentElement.classList;
        const retaining = 'frontend-commitments-retaining-viewport';

        await update({contributions: projection('Larger source content')});
        top = 151;
        await nextTick();
        expect(frames).toHaveLength(1);
        expect(viewport.contains(retaining)).toBe(true);
        frames.shift()!(0);
        expect(scroll).toHaveBeenCalledExactlyOnceWith({top: 51, behavior: 'instant'});
        expect(viewport.contains(retaining)).toBe(false);
        expect(document.activeElement).toBe(summary);
        expect(wrapper.get('summary').element).toBe(summary);

        scroll.mockClear();
        await update({contributions: projection('Another source update')});
        top = 202;
        await nextTick();
        expect(frames).toHaveLength(1);
        window.dispatchEvent(new Event('wheel'));
        expect(viewport.contains(retaining)).toBe(false);
        frames.shift()!(0);
        expect(scroll).not.toHaveBeenCalled();

        await update({contributions: projection('A source update without a position change')});
        top = 172;
        scrollPosition = 230;
        await nextTick();
        expect(frames).toHaveLength(1);
        frames.shift()!(0);
        expect(scroll).not.toHaveBeenCalled();

        await update({contributions: projection('A taller source while the reader is already scrolling')});
        top = 193;
        scrollPosition = 260;
        await nextTick();
        expect(frames).toHaveLength(1);
        frames.shift()!(0);
        expect(scroll).not.toHaveBeenCalled();
        expect(viewport.contains(retaining)).toBe(false);
        expect(document.activeElement).toBe(summary);
    });

    it.each([
        {query: '', draft: '   ', canonical: ''},
        {query: 'fixture', draft: ' fixture ', canonical: 'fixture'},
    ])('adopts the native canonical search after successful submission when the URL q remains $query', async value => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'Date']});
        let initial = true;
        let confirmed!: OverviewRegionContract;
        async function read(request: Request): Promise<Response> {
            const result = region(request);
            if (initial) { initial = false; return json(result); }
            confirmed = {...result, q: new URL(request.url).searchParams.get('q')?.trim() ?? ''};
            if (!confirmed.q) confirmed = {...confirmed, availableTypes: [], items: [], totalEntities: 0,
                hiddenEntities: 0, regionEntities: 0, matchingEntities: 0, totalCards: 0, hasNext: false};
            return json(confirmed);
        }
        const path = '/users/dashboard' + (value.query ? '?owner_main_q=' + value.query : '');
        const {wrapper, router} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, read, path);
        await wrapper.get('input[type="search"]').setValue(value.draft);
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        expect(router.currentRoute.value.query.owner_main_q).toBe(value.canonical || undefined);
        expect(wrapper.find('input[type="search"]').exists()).toBe(!!value.canonical);
        if (value.canonical) {
            expect(wrapper.get<HTMLInputElement>('input[type="search"]').element.value)
                .toBe(confirmed.q);
        }
    });

    it('keeps newer focused input when an older canonical search response finishes', async () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'Date']});
        const submitted = deferred<Response>();
        let heldRequest!: Request;
        async function read(request: Request): Promise<Response> {
            if (new URL(request.url).searchParams.get('q') === ' fixture ') {
                heldRequest = request;
                return submitted.promise;
            }
            return json(region(request));
        }
        const {wrapper, router} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, read,
            '/users/dashboard?owner_main_q=fixture');
        const input = wrapper.get<HTMLInputElement>('input[type="search"]');
        input.element.focus();
        await input.setValue(' fixture ');
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        await input.setValue('newer search');
        input.element.setSelectionRange(1, 4);
        submitted.resolve(json({...region(heldRequest), q: 'fixture'}));
        await flushPromises();
        expect(input.element.value).toBe('newer search');
        expect(document.activeElement).toBe(input.element);
        expect([input.element.selectionStart, input.element.selectionEnd]).toEqual([1, 4]);
        await vi.advanceTimersByTimeAsync(300);
        await flushPromises();
        expect(router.currentRoute.value.query.owner_main_q).toBe('newer search');
        expect(input.element.value).toBe('newer search');
    });

    it('renders the native canonical search after Back reuses equal raw and canonical cached projections', async () => {
        const rawQuery = ' fixture ';
        const previous = '/users/dashboard?owner_main_q=' + encodeURIComponent(rawQuery);
        async function read(request: Request): Promise<Response> {
            const projection = region(request);
            return json({...projection, q: projection.q.trim()});
        }
        const {wrapper, router, context} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, read,
            previous + '&participant_main_q=other', previous);
        const input = wrapper.get<HTMLInputElement>('input[type="search"]');
        await input.setValue(rawQuery);
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        expect(router.currentRoute.value.query.owner_main_q).toBe('fixture');
        const parameters = {collection: 'owner' as const, region: 'main' as const, q: rawQuery,
            type: undefined, page: undefined, childPage: undefined, eventId: undefined};
        const rawKey = overviewKeys.region(session.context, 'en', parameters);
        const canonicalKey = overviewKeys.region(session.context, 'en', {...parameters, q: 'fixture'});
        const projection = context.queryClient.getQueryData<OverviewRegionContract>(rawKey)!;

        // Normal navigation writes these equivalent observations. Exercise the
        // actual cache transition without assuming cross-key object identity or
        // injecting either entry into the production query lifecycle.
        expect(context.queryClient.getQueryData(canonicalKey)).toEqual(projection);

        router.back();
        await flushPromises();
        expect(router.currentRoute.value.query.owner_main_q).toBe(rawQuery);
        await wrapper.findAll('button').find(button => button.text() === 'Refresh')!.trigger('click');
        await flushPromises();
        expect(context.queryClient.getQueryData(rawKey)).toBe(projection);
        expect(wrapper.get<HTMLInputElement>('input[type="search"]').element.value)
            .toBe(projection.q);
    });

    it.each(['next', 'previous', 'retry'] as const)('marks only the initiating picker %s action pending on a retained middle page', async action => {
        const held = deferred<Options>();
        let phase: TestFrontendRefreshNavigationPhase = 'ready';
        let heldCursor: string | undefined;
        function pageOptions(cursor?: string): Options {
            const page = Number(cursor?.replace('page-', '') ?? 1);
            return {items: [event], selected: null, nextCursor: `page-${page + 1}`};
        }
        const search = vi.fn<FrontendEventPickerSource['search']>(async query => {
            if (phase === 'reject') throw new ApiFailure(400, null, null, 'Temporary page rejection', true);
            if (phase === 'held') { heldCursor = query.cursor; return held.promise; }
            return pageOptions(query.cursor);
        });
        const {wrapper, context} = await mounted(EventPicker,
            {prefix: 'pending-picker', inline: true, modelValue: null, source: pickerSource(search)});
        function pagingButton(kind: TestFrontendRefreshNavigationKind) {
            const label = context.messages.value.t(kind === 'retry' ? 'common.retry'
                : kind === 'next' ? 'eventPicker.nextPage' : 'eventPicker.previousPage');
            return wrapper.findAll('button').find(button => button.text() === label)!;
        }

        // Page three keeps both neighboring controls mounted after either move.
        for (let visit = 0; visit < 2; visit++) {
            await pagingButton('next').trigger('click');
            await flushPromises();
        }
        if (action === 'retry') {
            phase = 'reject';
            await pagingButton('next').trigger('click');
            await flushPromises();
        }
        phase = 'held';
        const initiator = pagingButton(action);
        const element = initiator.element as HTMLButtonElement;
        element.focus();
        await initiator.trigger('click');
        await flushPromises();
        try {
            expect(initiator.attributes('disabled')).toBeDefined();
            expect(initiator.attributes('aria-busy')).toBe('true');
            expect(initiator.find('.spinner-border').exists()).toBe(true);
            for (const kind of ['next', 'previous'] as const) {
                if (kind === action) continue;
                const sibling = pagingButton(kind);
                expect(sibling.attributes('disabled')).toBeDefined();
                expect(sibling.attributes('aria-busy')).toBe('false');
                expect(sibling.find('.spinner-border').exists()).toBe(false);
            }

            // happy-dom needs the browser's disabled-button focus loss simulated;
            // the built Reload regression owns actual Chromium focus mechanics.
            document.body.tabIndex = -1;
            document.body.focus();
            document.body.removeAttribute('tabindex');
            expect(document.activeElement).toBe(document.body);
        } finally {
            held.resolve(pageOptions(heldCursor));
            await flushPromises();
        }
        if (action !== 'retry') expect(document.activeElement).toBe(element);
        else expect(element.isConnected).toBe(false);
    });

    it('keeps picker background reads and typed-filter debounce out of paging busy presentation', async () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']});
        const held = deferred<Awaited<ReturnType<FrontendEventPickerSource['search']>>>();
        let hold = false;
        const search = vi.fn<FrontendEventPickerSource['search']>(async query => hold ? held.promise
            : {items: [event], selected: null, nextCursor: query.cursor ? 'page-three' : 'page-two'});
        const {wrapper, context} = await mounted(EventPicker,
            {prefix: 'background-picker', inline: true, modelValue: null, source: pickerSource(search)});
        function pagingButtons() {
            return wrapper.findAll('button').filter(button => [context.messages.value.t('eventPicker.nextPage'),
            context.messages.value.t('eventPicker.previousPage')].includes(button.text()));
        }
        await pagingButtons()[0]!.trigger('click');
        await flushPromises();
        hold = true;
        const reading = context.queryClient.refetchQueries({type: 'active'});
        await flushPromises();
        try {
            expect(pagingButtons()).toHaveLength(2);
            for (const button of pagingButtons()) {
                expect(button.attributes('disabled')).toBeDefined();
                expect(button.attributes('aria-busy')).toBe('false');
                expect(button.find('.spinner-border').exists()).toBe(false);
            }
        } finally {
            held.resolve({items: [event], selected: null, nextCursor: 'page-three'});
            await reading;
            await flushPromises();
        }
        await wrapper.get('#background-picker-search').setValue('camp');
        for (const button of pagingButtons()) {
            expect(button.attributes('disabled')).toBeDefined();
            expect(button.attributes('aria-busy')).toBe('false');
        }
    });

    it('releases a picker page marker when a fresh cached target dispatches no read', async () => {
        const held = deferred<Awaited<ReturnType<FrontendEventPickerSource['search']>>>();
        let hold = false;
        const search = vi.fn<FrontendEventPickerSource['search']>(async () => hold ? held.promise
            : {items: [event], selected: null, nextCursor: 'page-two'});
        const source: FrontendEventPickerSource = {search,
            filterKey: () => ['cached-picker'], pageKey: (_actor, _locale, _filters, query) => ['cached-picker', query.cursor ?? 'first']};
        const {wrapper, context} = await mounted(EventPicker,
            {prefix: 'cached-picker', inline: true, modelValue: null, source});
        context.queryClient.setQueryData(['cached-picker', 'page-two'], {items: [event], selected: null, nextCursor: 'page-three'});
        const next = wrapper.findAll('button').find(button => button.text() === context.messages.value.t('eventPicker.nextPage'))!;
        await next.trigger('click'); await flushPromises();
        expect(search).toHaveBeenCalledOnce();

        // That cached transition owns no pending read. A later background fetch
        // must not inherit its former Next action's spinner or focus claim.
        hold = true;
        const reading = context.queryClient.refetchQueries({type: 'active'});
        await flushPromises();
        try {
            expect(next.attributes('disabled')).toBeDefined();
            expect(next.attributes('aria-busy')).toBe('false');
            expect(next.find('.spinner-border').exists()).toBe(false);
        } finally {
            held.resolve({items: [event], selected: null, nextCursor: 'page-three'});
            await reading;
            await flushPromises();
        }
    });

});

describe('selected-event authority', () => {
    it('renders a title-only admitted choice without inferred calendar or archive facts', async () => {
        const titleOnly: EventPickerOptionContract = {id: eventId, title: 'Title-only choice'};
        const search = vi.fn<FrontendEventPickerSource['search']>(async () => ({items: [titleOnly], selected: titleOnly,
            nextCursor: null, supportsDetailFilters: false}));
        const {wrapper} = await mounted(EventPicker,
            {prefix: 'ordinary-choice', inline: true, modelValue: eventId, source: pickerSource(search)});
        expect(wrapper.get('[data-event-id]').text()).toBe('Title-only choice');
        expect(wrapper.find('#ordinary-choice-from').exists()).toBe(false);
        expect(wrapper.find('#ordinary-choice-period').exists()).toBe(false);
        expect(wrapper.find('#ordinary-choice-search').exists()).toBe(true);
        expect(wrapper.text()).not.toContain('Archived with selected event');
        expect(wrapper.find('.alert-danger').exists()).toBe(false);
    });

    it('removes a revoked label after authoritative null without clearing the selected draft ID', async () => {
        let authorized = true;
        const search = vi.fn(async () => ({items: [], selected: authorized ? event : null, nextCursor: null}));
        const {wrapper, context} = await mounted(EventPicker,
            {prefix: 'authority', inline: true, modelValue: eventId, current: event, source: pickerSource(search)});
        expect(wrapper.text()).toContain('Authorized camp');
        expect(wrapper.text()).toContain('Archived with selected event');
        authorized = false;
        await context.queryClient.refetchQueries({type: 'active'});
        await flushPromises();
        expect(wrapper.text()).not.toContain('Authorized camp');
        expect(wrapper.text()).not.toContain('Archived with selected event');
        expect(wrapper.props()).toMatchObject({modelValue: eventId});
        expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    });

    it('refreshes a closed selection once when its owner retires the displayed authority', async () => {
        const search = vi.fn(async () => ({items: [], selected: null, nextCursor: null}));
        const {wrapper, update} = await mounted(EventPicker,
            {prefix: 'closed', modelValue: eventId, current: event, source: pickerSource(search)});
        expect(search).not.toHaveBeenCalled();
        await update({current: null});
        await flushPromises();
        expect(search).toHaveBeenCalledOnce();
        expect(wrapper.text()).not.toContain('Authorized camp');
        expect(wrapper.props()).toMatchObject({modelValue: eventId});
    });

    it('does not restore a retired selection when its old discovery resolves after a new selection', async () => {
        const first = deferred<EventPickerOptionsContract>();
        const next = {...event, id: otherId, title: 'Current camp'};
        const search = vi.fn(async (query: Parameters<FrontendEventPickerSource['search']>[0]) =>
            query.selectedId === eventId ? first.promise : {items: [], selected: next, nextCursor: null});
        const {wrapper, update} = await mounted(EventPicker,
            {prefix: 'late', inline: true, modelValue: eventId, current: event, source: pickerSource(search)});
        await update({modelValue: otherId, current: next});
        await flushPromises();
        first.resolve({items: [], selected: event, nextCursor: null});
        await flushPromises();
        expect(wrapper.text()).toContain('Current camp');
        expect(wrapper.text()).not.toContain('Authorized camp');
        expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    });
});

describe('native overview search and history', () => {
    it('adopts clamped page and revoked-parent navigation before publishing history without another GET', async () => {
        let reads = 0;
        const {wrapper, router} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, async request => {
            reads++;
            const desired = new URL(request.url).searchParams;

            // A collection can shrink or revoke a grouped parent after its original cards
            // rendered. The returned bounded state is the sole navigation authority.
            if (desired.has('eventId')) return json({...eventRegion(request), eventId: null, parent: null,
                items: [card], page: 1, childPage: 1});
            if (desired.get('page') === '2') return json({...eventRegion(request), page: 1, hasNext: false});
            return json(eventRegion(request));
        });
        await wrapper.get(`a[data-overview-event="${eventId}"]`).trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.query.owner_main_event).toBeUndefined();
        expect(wrapper.text()).toContain(card.title);
        expect(reads).toBe(2);
        await wrapper.findAll('a').find(link => link.text() === 'Next')!.trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.query.owner_main_page).toBeUndefined();
        expect(reads).toBe(3);
    });

    // The selected unusable 401 HTML response exercises this consumer's retained
    // projection lifetime. The transport suite owns broader wire classification.
    it.each(([
        {status: 401, representation: 'html'},
        {status: 403, representation: 'malformed'},
        {status: 404, representation: 'mismatched'},
    ] as const).filter(row => row.status === 401))('retains confirmed cards and focused input after an unusable $status $representation read', async value => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']});
        let unavailable = false;
        let initialFailure = true;
        const {wrapper, context} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, async request => {
            if (initialFailure) return readFailure(403, 'html');
            return unavailable ? readFailure(value.status, value.representation) : json(region(request));
        });
        expect(wrapper.text()).toContain(context.messages.value.t('state.loadFailed'));
        expect(wrapper.findComponent(OverviewCard).exists()).toBe(false);
        expect(wrapper.find('[data-last-successful-refresh]').exists()).toBe(false);
        expect(wrapper.find('[data-loading-skeleton]').exists()).toBe(false);
        expect(wrapper.find('.help-content').exists()).toBe(false);
        expect(wrapper.text()).not.toContain(context.messages.value.t('overview.emptyParticipant'));
        expect(wrapper.text()).not.toContain(context.messages.value.t('overview.emptyOwner'));
        initialFailure = false;
        await context.queryClient.refetchQueries({queryKey: overviewKeys.all(session.context), type: 'active'});
        await flushPromises();
        const currentCard = wrapper.findComponent(OverviewCard).element;
        const observedAt = new Date().toISOString();
        const input = wrapper.get<HTMLInputElement>('input[type="search"]');
        await input.setValue('Unsubmitted overview draft');
        input.element.focus();
        input.element.setSelectionRange(5, 12);

        unavailable = true;
        await context.queryClient.refetchQueries({queryKey: overviewKeys.all(session.context), type: 'active'});
        await flushPromises();
        expect(wrapper.findComponent(OverviewCard).element).toBe(currentCard);
        expect(wrapper.text()).toContain(context.messages.value.t('state.stale'));
        expect(wrapper.get('[data-last-successful-refresh] time').attributes('datetime')).toBe(observedAt);
        expect(wrapper.get<HTMLInputElement>('input[type="search"]').element).toBe(input.element);
        expect(input.element.value).toBe('Unsubmitted overview draft');
        expect([input.element.selectionStart, input.element.selectionEnd]).toEqual([5, 12]);
        expect(document.activeElement).toBe(input.element);
        expect(context.ready.value).toBe(true);
        expect(context.queryClient.getQueryData(overviewKeys.region(session.context, 'en',
            {collection: 'owner', region: 'main', q: undefined, type: undefined, page: undefined,
                childPage: undefined, eventId: undefined}))).toBeDefined();
    });

    it.each([401])('retires protected cards after a validated safe future denial and presents the next recovery deadline (%s)', async status => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']});
        let stage: TestFrontendRefreshNavigationStage = 'healthy';
        const recovery = deferred<Response>();
        let recoveryRequest!: Request;
        const limitedStatus = status === 401 ? 429 : 503;
        const detail = 'The next Overview read is temporarily unavailable.';
        const {wrapper, context, request} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, async current => {
            if (stage === 'denied') return readFailure(status, 'future');
            if (stage === 'limited') return new Response(JSON.stringify({type: 'about:blank', title: 'Unavailable',
                status: limitedStatus, detail, requestId: 'overview-recovery-deadline'}), {status: limitedStatus,
                headers: {'Content-Type': 'application/problem+json', 'X-Surveyor-Context': session.context, 'Retry-After': '90'}});
            if (stage === 'recovering') { recoveryRequest = current; return recovery.promise; }
            return json(region(current));
        });
        expect(wrapper.findComponent(OverviewCard).exists()).toBe(true);
        stage = 'denied';
        await context.queryClient.refetchQueries({queryKey: overviewKeys.all(session.context), type: 'active'});
        await flushPromises();
        expect(wrapper.findComponent(OverviewCard).exists()).toBe(false);
        expect(wrapper.find('[data-last-successful-refresh]').exists()).toBe(false);
        expect(context.queryClient.getQueryData(overviewKeys.region(session.context, 'en',
            {collection: 'owner', region: 'main', q: undefined, type: undefined, page: undefined,
                childPage: undefined, eventId: undefined}))).toBeUndefined();

        // Unknown machine codes retire the denied resource, never actor identity.
        expect(context.ready.value).toBe(true);

        // The barrier must not replace a newer failed GET's safe issue/deadline.
        // Neither temporary failure nor its queued recovery restores private data.
        stage = 'limited';
        const retry = wrapper.findAll('button').find(button => button.text() === context.messages.value.t('common.retry'))!;
        await retry.trigger('click');
        await flushPromises();
        expect(request).toHaveBeenCalledTimes(3);
        expect(wrapper.get('[data-read-issue]').text()).toBe(detail);
        expect(wrapper.get('[data-read-retry-at] time').attributes('datetime')).toBe(new Date(Date.now() + 90_000).toISOString());
        expect(retry.attributes('disabled')).toBeDefined();
        expect(wrapper.findComponent(OverviewCard).exists()).toBe(false);
        expect(wrapper.find('[data-last-successful-refresh]').exists()).toBe(false);
        await retry.trigger('click');
        await vi.advanceTimersByTimeAsync(89_999);
        await flushPromises();
        expect(request).toHaveBeenCalledTimes(3);
        expect(wrapper.findComponent(OverviewCard).exists()).toBe(false);

        // The ordinary read observer can converge after the shared deadline. Its
        // successful body, rather than expiry alone, releases the authority barrier.
        stage = 'recovering';
        await vi.advanceTimersByTimeAsync(2);
        await flushPromises();
        expect(request).toHaveBeenCalledTimes(4);
        expect(wrapper.findComponent(OverviewCard).exists()).toBe(false);
        recovery.resolve(json(region(recoveryRequest)));
        await flushPromises();
        expect(wrapper.findComponent(OverviewCard).exists()).toBe(true);
        expect(wrapper.find('[data-read-issue]').exists()).toBe(false);
        expect(wrapper.find('[data-read-retry-at]').exists()).toBe(false);
        expect(request.mock.calls.every(([current]) => (current as Request).method === 'GET')).toBe(true);
    });

    it('retains the matching successful refresh time through equal reads and failed route fallback', async () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']});
        const initialTime = new Date('2026-10-11T07:00:00Z');
        vi.setSystemTime(initialTime);
        let unavailable = false;
        const {wrapper, router, context} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, async request => {
            return unavailable ? readFailure(403, 'html') : json(region(request));
        });
        const initialKey = overviewKeys.region(session.context, 'en', {collection: 'owner', region: 'main',
            q: undefined, type: undefined, page: undefined, childPage: undefined, eventId: undefined});
        const snapshot = context.queryClient.getQueryData(initialKey);
        vi.setSystemTime(new Date('2026-10-11T07:00:20Z'));
        unavailable = true;
        await context.queryClient.refetchQueries({queryKey: overviewKeys.all(session.context), type: 'active'});
        await flushPromises();
        expect(wrapper.text()).toContain(context.messages.value.t('state.stale'));
        expect(wrapper.get('[data-last-successful-refresh] time').attributes('datetime')).toBe(initialTime.toISOString());

        // Structural sharing retains the data object. A later successful read still
        // advances its receipt time without changing membership data.
        const recoveredTime = new Date('2026-10-11T07:00:40Z');
        vi.setSystemTime(recoveredTime);
        unavailable = false;
        await context.queryClient.refetchQueries({queryKey: overviewKeys.all(session.context), type: 'active'});
        await flushPromises();
        expect(context.queryClient.getQueryData(initialKey)).toBe(snapshot);
        expect(wrapper.find('[data-last-successful-refresh]').exists()).toBe(false);

        // A committed history/header destination has no admitted data when its own
        // read fails. The visible fallback and its date remain one scoped observation.
        vi.setSystemTime(new Date('2026-10-11T07:01:00Z'));
        unavailable = true;
        await router.push('/users/dashboard?owner_main_page=2');
        await flushPromises();
        expect(context.queryClient.getQueryData(overviewKeys.region(session.context, 'en',
            {collection: 'owner', region: 'main', q: undefined, type: undefined, page: '2',
                childPage: undefined, eventId: undefined}))).toBeUndefined();
        expect(wrapper.findComponent(OverviewCard).exists()).toBe(true);
        expect(wrapper.text()).toContain(context.messages.value.t('state.stale'));
        expect(wrapper.get('[data-last-successful-refresh] time').attributes('datetime')).toBe(recoveredTime.toISOString());
    });

    it.each([400])('recovers an unusable %s read through the mounted observer within the approved interval', async status => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']});
        let unavailable = false;
        const {wrapper, context, request} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, async current => {
            return unavailable ? readFailure(status, 'html') : json(region(current));
        });
        unavailable = true;
        await context.queryClient.refetchQueries({queryKey: overviewKeys.all(session.context), type: 'active'});
        await flushPromises();
        expect(wrapper.text()).toContain(context.messages.value.t('state.stale'));
        expect(request).toHaveBeenCalledTimes(2);
        unavailable = false;

        // No manual/focus request supplies recovery. The production observer's
        // one interval must accept a fresh result and clear its own warning.
        await vi.advanceTimersByTimeAsync(60_000);
        await flushPromises();
        expect(request.mock.calls.length).toBeGreaterThan(2);
        expect(wrapper.text()).not.toContain(context.messages.value.t('state.stale'));
        expect(wrapper.findComponent(OverviewCard).exists()).toBe(true);
    });

    it('stops automatic recovery for a validated input rejection while retaining readable cards', async () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']});
        let stage = 0;
        const {wrapper, context, request} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, async current => {
            if (stage === 0) return json(region(current));
            if (stage === 2) return readFailure(400, 'future');
            return new Response(JSON.stringify({type: 'urn:surveyor:problem:validation-failed', title: 'Invalid query', status: 400,
                detail: 'The filter was rejected.', requestId: 'overview-query-rejection', code: 'VALIDATION_FAILED',
                messageKey: 'api:errors.VALIDATION_FAILED', params: {}}), {status: 400,
                headers: {'Content-Type': 'application/json', 'X-Surveyor-Context': session.context}});
        });
        stage = 1;
        await context.queryClient.refetchQueries({queryKey: overviewKeys.all(session.context), type: 'active'});
        await flushPromises();
        expect(wrapper.text()).toContain(context.messages.value.t('state.stale'));
        expect(wrapper.text()).toContain(context.messages.value.t('api:errors.VALIDATION_FAILED'));
        expect(wrapper.text()).not.toContain('The filter was rejected.');
        expect(wrapper.findComponent(OverviewCard).exists()).toBe(true);

        await vi.advanceTimersByTimeAsync(60_000);
        await flushPromises();
        expect(request).toHaveBeenCalledTimes(2);
        stage = 2;

        // Terminal read policy pauses automatic observers. Deliberate recovery
        // uses the real mounted Refresh action, which can refetch that observer.
        await wrapper.findAll('button').find(button => button.text() === 'Refresh')!.trigger('click');
        await flushPromises();
        expect(wrapper.text()).toContain('Read access is unavailable.');
        expect(wrapper.findComponent(OverviewCard).exists()).toBe(true);
        await vi.advanceTimersByTimeAsync(60_000);
        await flushPromises();
        expect(request).toHaveBeenCalledTimes(3);
    });

    it.each([403])('retires denied region filter variants before a later navigation read (%s)', async status => {
        const held = deferred<Response>();
        let denied = false;
        let destination!: Request;
        const {wrapper, router, context} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, async request => {
            if (new URL(request.url).searchParams.get('q') !== 'initial') {
                destination = request;
                return held.promise;
            }
            if (denied) return new Response(JSON.stringify({type: 'about:blank', title: 'Unavailable', status,
                detail: 'Access changed.', requestId: 'overview-region-denial',
                code: status === 403 ? 'FORBIDDEN' : 'NOT_FOUND',
                messageKey: status === 403 ? 'api:errors.FORBIDDEN' : 'api:errors.NOT_FOUND', params: {}}),
                {status, headers: {'Content-Type': 'application/json', 'X-Surveyor-Context': session.context}});
            return json(region(request));
        }, '/users/dashboard?owner_main_q=initial');
        const oldVariant = overviewKeys.region(session.context, 'en', {collection: 'owner', region: 'main', q: 'older'});
        const translated = overviewKeys.region(session.context, 'de', {collection: 'owner', region: 'main', q: 'older'});
        const unrelated = overviewKeys.region(session.context, 'en', {collection: 'participant', region: 'hidden'});
        const otherActor = overviewKeys.region('another-overview-actor-1234567890', 'en', {collection: 'owner', region: 'main', q: 'older'});
        const snapshot = region(new Request('http://localhost/api/v1/overview'));
        context.queryClient.setQueryData(oldVariant, {...snapshot, q: 'older', items: [{...card, title: 'Older private card'}]});
        context.queryClient.setQueryData(translated, {...snapshot, q: 'older', items: [{...card, title: 'Translated private card'}]});
        context.queryClient.setQueryData(unrelated, {...snapshot, collection: 'participant', region: 'hidden'});
        context.queryClient.setQueryData(otherActor, snapshot);

        denied = true;
        await context.queryClient.refetchQueries({queryKey: overviewKeys.regionFamily(session.context, 'en', 'owner', 'main'), type: 'active'});
        await flushPromises();
        expect(context.queryClient.getQueryData(overviewKeys.region(session.context, 'en',
            {collection: 'owner', region: 'main', q: 'initial', type: undefined, page: undefined,
                childPage: undefined, eventId: undefined}))).toBeUndefined();
        expect(wrapper.findComponent(OverviewCard).exists()).toBe(false);
        expect(wrapper.find('[data-last-successful-refresh]').exists()).toBe(false);
        expect(context.queryClient.getQueryData(oldVariant)).toBeUndefined();
        expect(context.queryClient.getQueryData(translated)).toBeUndefined();
        expect(context.queryClient.getQueryData(unrelated)).toBeDefined();
        expect(context.queryClient.getQueryData(otherActor)).toBeDefined();
        expect(wrapper.text()).not.toContain(card.title);

        await router.push('/users/dashboard');
        await flushPromises();
        try {

            // A Header/Back-owned route change starts a fresh read. Its empty error
            // state must not resurrect lastConfirmed or another cached filter's cards.
            expect(wrapper.text()).not.toContain(card.title);
            expect(wrapper.text()).not.toContain('Older private card');
            expect(wrapper.findComponent(OverviewCard).exists()).toBe(false);
        } finally {
            held.resolve(json({...region(destination), items: [{...card, title: 'Newly admitted card'}]}));
            await flushPromises();
        }
        expect(wrapper.text()).toContain('Newly admitted card');
        expect(context.queryClient.getQueryData(unrelated)).toBeDefined();
        expect(context.queryClient.getQueryData(otherActor)).toBeDefined();
    });

    it('cancels a held region target on denial and restores the current observer only through a fresh read', async () => {
        const held = deferred<Response>();
        const unrelatedRead = deferred<OverviewRegionContract>();
        const translatedRead = deferred<OverviewRegionContract>();
        let target!: Request;
        let denied = false;
        const {wrapper, context, router} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, async request => {
            if (new URL(request.url).searchParams.get('page') === '2') { target = request; return held.promise; }
            if (denied) return new Response(JSON.stringify({type: 'about:blank', title: 'Not allowed', status: 403,
                detail: 'Access changed.', requestId: 'overview-held-denial', code: 'FORBIDDEN',
                messageKey: 'api:errors.FORBIDDEN', params: {}}), {status: 403,
                headers: {'Content-Type': 'application/json', 'X-Surveyor-Context': session.context}});
            return json(region(request));
        });
        const independentKey = overviewKeys.region(session.context, 'en', {collection: 'participant', region: 'main'});
        const independent = context.queryClient.fetchQuery({queryKey: independentKey,
            queryFn: () => unrelatedRead.promise});
        const translatedKey = overviewKeys.region(session.context, 'de', {collection: 'owner', region: 'main', q: 'older'});

        // This response deliberately ignores cancellation, like the held HTTP target.
        // Its retired query must still never regain a cache entry after it settles.
        const translated = context.queryClient.fetchQuery({queryKey: translatedKey,
            queryFn: () => translatedRead.promise}).catch(() => undefined);
        await wrapper.findAll('a').find(link => link.text() === 'Next')!.trigger('click');
        await flushPromises();
        denied = true;
        await context.queryClient.refetchQueries({queryKey: overviewKeys.regionFamily(session.context, 'en', 'owner', 'main'), type: 'active'});
        await flushPromises();
        expect(target.signal.aborted).toBe(true);
        held.resolve(json({...region(target), items: [{...card, title: 'Obsolete target card'}]}));
        unrelatedRead.resolve({...region(target), collection: 'participant'});
        translatedRead.resolve({...region(target), items: [{...card, title: 'Obsolete translated card'}]});
        await independent;
        await translated;
        await flushPromises();
        expect(router.currentRoute.value.query.owner_main_page).toBeUndefined();
        expect(wrapper.text()).not.toContain(card.title);
        expect(wrapper.text()).not.toContain('Obsolete target card');
        expect(context.queryClient.getQueryData(overviewKeys.region(session.context, 'en',
            {collection: 'owner', region: 'main', q: undefined, type: undefined, page: '2',
                childPage: undefined, eventId: undefined}))).toBeUndefined();
        expect(context.queryClient.getQueryData(independentKey)).toBeDefined();
        expect(context.queryClient.getQueryData(translatedKey)).toBeUndefined();

        denied = false;
        await wrapper.findAll('button').find(button => button.text() === context.messages.value.t('common.retry'))!.trigger('click');
        await flushPromises();
        expect(wrapper.text()).toContain(card.title);
        expect(context.queryClient.getQueryData(overviewKeys.region(session.context, 'en',
            {collection: 'owner', region: 'main', q: undefined, type: undefined, page: undefined,
                childPage: undefined, eventId: undefined}))).toBeDefined();
        expect(wrapper.text()).not.toContain(context.messages.value.t('state.loadFailed'));
        expect(wrapper.text()).not.toContain(context.messages.value.t('state.stale'));
    });

    it.each(['closed', 'locale', 'departure'] as const)('retires a held Next on %s before cache/URL/focus publication', async retirement => {
        const held = deferred<Response>();
        let original!: Request;
        const {wrapper, root, router, context, update} = await mounted(OverviewRegion,
            {collection: 'owner', region: 'main', active: true}, async request => {
                if (new URL(request.url).searchParams.get('page') === '2') { original = request; return held.promise; }
                return json(region(request));
            });
        await wrapper.findAll('a').find(link => link.text() === 'Next')!.trigger('click');
        await flushPromises();
        if (retirement === 'closed') await update({active: false});
        else if (retirement === 'locale') context.locale.value = 'de';
        else await router.push('/before');
        held.resolve(json({...region(original), items: [{...card, title: 'Retired target'}]}));
        await flushPromises();
        expect(router.currentRoute.value.query.owner_main_page).toBeUndefined();
        expect(root.text()).not.toContain('Retired target');
        expect(context.queryClient.getQueryData(overviewKeys.region(session.context, 'en',
            {collection: 'owner', region: 'main', q: undefined, type: undefined, page: '2', childPage: undefined, eventId: undefined}))).toBeUndefined();
    });

    it('keeps Retry inside the shared server cooldown without issuing another requested-page read', async () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']});
        let nextReads = 0;
        const {wrapper, context, router} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, async request => {
            if (new URL(request.url).searchParams.get('page') === '2') {
                nextReads++;
                if (nextReads === 1) return new Response('{}', {status: 429,
                    headers: {'Content-Type': 'application/json', 'X-Surveyor-Context': session.context, 'Retry-After': '60'}});
            }
            return json(region(request));
        });
        await wrapper.findAll('a').find(link => link.text() === 'Next')!.trigger('click');
        await flushPromises();
        const retry = wrapper.findAll('button').find(button => button.text() === context.messages.value.t('common.retry'))!;
        const deadline = new Date(Date.now() + 60_000).toISOString();
        expect(wrapper.get('[data-read-retry-at] time').attributes('datetime')).toBe(deadline);
        expect(retry.attributes('disabled')).toBeDefined();
        await retry.trigger('click');
        await wrapper.findAll('a').find(link => link.text() === 'Next')!.trigger('click');
        await flushPromises();
        expect(nextReads).toBe(1);
        expect(router.currentRoute.value.query.owner_main_page).toBeUndefined();
        await vi.advanceTimersByTimeAsync(60_001);
        await flushPromises();
        expect(wrapper.find('[data-read-retry-at]').exists()).toBe(false);
        expect(retry.attributes('disabled')).toBeUndefined();
        await retry.trigger('click');
        await flushPromises();
        expect(nextReads).toBe(2);
        expect(router.currentRoute.value.query.owner_main_page).toBe('2');
    });

    it('keeps readable cards after failed Back-owned reads and admits no actions from that retained projection', async () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']});
        let failing = true;
        const {wrapper, router, context} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, async request => {
            if (new URL(request.url).searchParams.get('page') === '2' && failing) throw new TypeError('Page unavailable');
            return json(region(request));
        });
        const outside = document.createElement('button');
        document.body.append(outside);
        outside.focus();
        await router.push('/users/dashboard?owner_main_page=2');
        await flushPromises();
        expect(wrapper.text()).toContain(card.title);
        expect(document.activeElement).toBe(outside);
        await vi.advanceTimersByTimeAsync(3100);
        await flushPromises();
        expect(router.currentRoute.value.query.owner_main_page).toBe('2');
        expect(wrapper.text()).toContain(card.title);
        expect(wrapper.text()).toContain(context.messages.value.t('state.stale'));
        const cardActions = wrapper.findComponent(OverviewCard).findAll('.dropdown-item');
        expect(cardActions.length).toBeGreaterThan(0);
        expect(cardActions.every(button => button.attributes('disabled') !== undefined)).toBe(true);
        expect(document.activeElement).toBe(outside);

        failing = false;
        await wrapper.findAll('button').find(button => button.text() === context.messages.value.t('common.retry'))!.trigger('click');
        await flushPromises();
        expect(wrapper.text()).not.toContain(context.messages.value.t('state.stale'));
        expect(document.activeElement).toBe(wrapper.get('.js-overview-heading').element);
    });

    it('keeps failed Next cards/URL/focus and retries its target once before creating a history entry', async () => {
        const held = deferred<Response>();
        let nextReads = 0;
        let target!: Request;
        const {wrapper, router, context} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, async request => {
            if (new URL(request.url).searchParams.get('page') === '2') {
                target = request;
                nextReads++;
                if (nextReads === 1) return held.promise;
            }
            return json(region(request));
        });
        const original = router.currentRoute.value.fullPath;
        const headingFocus = vi.spyOn(wrapper.get<HTMLElement>('.js-overview-heading').element, 'focus');
        const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
        const next = wrapper.findAll('a').find(link => link.text() === 'Next')!;
        (next.element as HTMLElement).focus();
        await next.trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.fullPath).toBe(original);
        expect(wrapper.text()).toContain(card.title);
        expect(document.activeElement).toBe(next.element);
        expect(wrapper.find('[data-loading-skeleton]').exists()).toBe(false);

        // A temporary read failure retains cards. A confirmed 403/404 instead retires
        // the region's private projections, covered by the denial cases above.
        held.resolve(new Response('{}', {status: 429,
            headers: {'Content-Type': 'application/json', 'X-Surveyor-Context': session.context}}));
        await flushPromises();
        expect(router.currentRoute.value.fullPath).toBe(original);
        expect(wrapper.text()).toContain(card.title);
        expect(wrapper.text()).toContain(context.messages.value.t('state.stale'));
        expect(document.activeElement).toBe(next.element);
        expect(new URL(target.url).searchParams.get('page')).toBe('2');

        await wrapper.findAll('button').find(button => button.text() === context.messages.value.t('common.retry'))!.trigger('click');
        await flushPromises();
        expect(nextReads).toBe(2);
        expect(router.currentRoute.value.query.owner_main_page).toBe('2');
        expect(document.activeElement).toBe(wrapper.get('.js-overview-heading').element);

        // The completed region is announced without the old submit/reload scroll.
        // Deliberate event Back restoration has its own separate journey below.
        expect(headingFocus).toHaveBeenLastCalledWith({preventScroll: true});
        expect(scroll).not.toHaveBeenCalled();
        expect(wrapper.text()).not.toContain(context.messages.value.t('state.stale'));
        router.back();
        await flushPromises();
        expect(router.currentRoute.value.fullPath).toBe(original);
        router.back();
        await flushPromises();
        expect(router.currentRoute.value.path).toBe('/before');
    });

    it('keeps the captured event href for modified clicks and restores origin focus/scroll after its Back read', async () => {
        const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
        vi.spyOn(window, 'scrollY', 'get').mockReturnValue(640);
        const {wrapper, router} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'},
            async request => json(eventRegion(request)));
        const origin = wrapper.get<HTMLAnchorElement>(`a[data-overview-event="${eventId}"]`);
        const modified = new MouseEvent('click', {bubbles: true, cancelable: true, metaKey: true});
        origin.element.dispatchEvent(modified);
        expect(modified.defaultPrevented).toBe(false);
        await flushPromises();
        expect(router.currentRoute.value.query.owner_main_event).toBeUndefined();

        await origin.trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.query.owner_main_event).toBe(eventId);
        expect(document.activeElement).toBe(wrapper.get('.js-overview-heading').element);
        const back = wrapper.findAll('a').find(link => link.text() === 'Back to overview')!;
        const ctrlBack = new MouseEvent('click', {bubbles: true, cancelable: true, ctrlKey: true});
        back.element.dispatchEvent(ctrlBack);
        expect(ctrlBack.defaultPrevented).toBe(false);
        await back.trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.query.owner_main_event).toBeUndefined();
        expect(document.activeElement).toBe(wrapper.get(`a[data-overview-event="${eventId}"]`).element);
        expect(scroll).toHaveBeenCalledWith({top: 640, behavior: 'instant'});
    });

    it('retires a held Next before input debounce and merges only its successful region into the latest route', async () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']});
        const held = deferred<Response>();
        let stale!: Request;
        const {wrapper, router, context} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, async request => {
            if (new URL(request.url).searchParams.get('page') === '2') { stale = request; return held.promise; }
            return json(region(request));
        });
        await wrapper.findAll('a').find(link => link.text() === 'Next')!.trigger('click');
        await flushPromises();
        await router.replace({query: {participant_main_q: 'another region'}});
        const input = wrapper.get<HTMLInputElement>('input[type="search"]');
        input.element.focus();
        await input.setValue('latest');
        input.element.setSelectionRange(1, 3);
        held.resolve(json({...region(stale), items: [{...card, title: 'Obsolete page'}]}));
        await flushPromises();
        expect(router.currentRoute.value.query.owner_main_page).toBeUndefined();
        expect(wrapper.text()).not.toContain('Obsolete page');
        await vi.advanceTimersByTimeAsync(300);
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({participant_main_q: 'another region', owner_main_q: 'latest'});
        expect(document.activeElement).toBe(input.element);
        expect([input.element.selectionStart, input.element.selectionEnd]).toEqual([1, 3]);
        expect(context.queryClient.getQueryData(overviewKeys.region(session.context, 'en',
            {collection: 'owner', region: 'main', q: undefined, type: undefined, page: '2', childPage: undefined, eventId: undefined}))).toBeUndefined();
    });

    it('preserves native modified-click destinations without changing the current region or reading another page', async () => {
        const {wrapper, router, request, context} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'},
            async request => json(eventRegion(request)), '/users/dashboard?owner_main_q=fixture&owner_main_event=' + eventId);
        const original = router.currentRoute.value.fullPath;
        const labels = [context.messages.value.t('overview.next'), context.messages.value.t('overview.showAllLinked')];
        const links = wrapper.findAll('a').filter(link => labels.includes(link.text()));
        expect(links).toHaveLength(2);

        for (const link of links) {
            const destination = new URL(link.attributes('href')!, 'https://surveyor.invalid');
            expect(destination.pathname).toBe('/users/dashboard');
            expect(destination.searchParams.get('owner_main_event')).toBe(eventId);
        }
        const next = links.find(link => link.text() === labels[0])!;
        expect(new URL(next.attributes('href')!, 'https://surveyor.invalid').searchParams.get('owner_main_childPage')).toBe('2');
        const all = links.find(link => link.text() === labels[1])!;
        expect(new URL(all.attributes('href')!, 'https://surveyor.invalid').searchParams.has('owner_main_q')).toBe(false);
        const click = new MouseEvent('click', {bubbles: true, cancelable: true, ctrlKey: true});
        next.element.dispatchEvent(click);
        expect(click.defaultPrevented).toBe(false);
        await flushPromises();
        expect(router.currentRoute.value.fullPath).toBe(original);
        expect(request).toHaveBeenCalledOnce();
    });

    it('preserves a modified Archived and hidden link and opens it only on an ordinary click', async () => {
        const {wrapper, router, context} = await mounted(OverviewPage, {});
        const toggle = wrapper.findAll('a').find(link => link.text().startsWith(context.messages.value.t('overview.hidden')))!;
        const click = new MouseEvent('click', {bubbles: true, cancelable: true, ctrlKey: true});
        toggle.element.dispatchEvent(click);
        expect(click.defaultPrevented).toBe(false);
        await flushPromises();
        expect(router.currentRoute.value.query.owner_hidden_open).toBeUndefined();

        await toggle.trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.query.owner_hidden_open ?? router.currentRoute.value.query.participant_hidden_open).toBe('1');
    });

    it('uses one native close target that clears hidden parent/child paging and preserves independent filters', async () => {
        const {wrapper, router, context} = await mounted(OverviewPage, {}, undefined,
            `/users/dashboard?owner_hidden_open=1&owner_hidden_event=${eventId}&owner_hidden_childPage=3&owner_hidden_q=saved&owner_main_page=2&participant_main_q=other`);
        const toggle = wrapper.findAll('a').find(link => link.text().startsWith(context.messages.value.t('overview.hidden'))
            && link.attributes('aria-controls') === 'overview-owner-hidden')!;
        const href = new URL(toggle.attributes('href')!, 'https://surveyor.invalid');
        expect(href.searchParams.has('owner_hidden_open')).toBe(false);
        expect(href.searchParams.has('owner_hidden_event')).toBe(false);
        expect(href.searchParams.has('owner_hidden_childPage')).toBe(false);
        await toggle.trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({owner_hidden_q: 'saved', owner_main_page: '2', participant_main_q: 'other'});
    });

    it('retains native hidden disclosure in saved and committed navigation from a selected-event deep link', async () => {
        const {wrapper, router, request} = await mounted(OverviewRegion, {collection: 'owner', region: 'hidden'},
            async request => json({...eventRegion(request), region: 'hidden', hiddenEntities: 2}),
            `/users/dashboard?owner_hidden_event=${eventId}&participant_main_q=other`);
        const back = wrapper.findAll('a').find(link => link.text() === 'Back to overview')!;
        const href = new URL(back.attributes('href')!, 'https://surveyor.invalid');
        expect(href.searchParams.get('owner_hidden_open')).toBe('1');
        expect(href.searchParams.has('owner_hidden_event')).toBe(false);
        await back.trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({participant_main_q: 'other', owner_hidden_open: '1'});
        expect(request).toHaveBeenCalledTimes(2);
    });

    it('resumes a cancelled read when quick typing returns to the original search', async () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']});
        const {wrapper, router, request} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'});
        const input = wrapper.get('input[type="search"]');
        await input.setValue('temporary');
        await vi.advanceTimersByTimeAsync(100);
        await input.setValue('');
        await vi.advanceTimersByTimeAsync(300);
        await flushPromises();
        expect(router.currentRoute.value.fullPath).toBe('/users/dashboard#overview-owner-main');
        expect(request).toHaveBeenCalledTimes(2);
        expect(wrapper.text()).toContain('Latest survey');
    });

    it('debounces typed filters for 300 ms, preserves focus and other regions, and replaces filter history', async () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']});
        const {wrapper, root, router, request} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'},
            undefined, '/users/dashboard?participant_main_q=other&owner_main_page=2&owner_main_childPage=3');
        const input = wrapper.get<HTMLInputElement>('input[type="search"]');
        input.element.focus();
        await input.setValue('first');
        await vi.advanceTimersByTimeAsync(200);
        await input.setValue('latest');
        input.element.setSelectionRange(2, 4);
        await vi.advanceTimersByTimeAsync(299);
        expect(request).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(1);
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({participant_main_q: 'other', owner_main_q: 'latest'});
        expect(new URL((request.mock.calls.at(-1)![0] as Request).url).searchParams.get('q')).toBe('latest');
        expect(document.activeElement).toBe(input.element);
        expect([input.element.selectionStart, input.element.selectionEnd]).toEqual([2, 4]);

        const next = wrapper.findAll('a').find(link => link.text() === 'Next')!;
        await next.trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.query.owner_main_page).toBe('2');
        router.back();
        await flushPromises();
        expect(router.currentRoute.value.query.owner_main_q).toBe('latest');
        expect(router.currentRoute.value.query.owner_main_page).toBeUndefined();
        router.back();
        await flushPromises();
        expect(router.currentRoute.value.path).toBe('/before');
        expect(root.text()).toContain('Before overview');
    });

    it('retires the previous read immediately before the typed debounce expires', async () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']});
        const first = deferred<Response>();
        let original!: Request;
        const {wrapper, context, request} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, async req => {
            if (!new URL(req.url).searchParams.has('q')) { original = req; return first.promise; }
            return json(region(req));
        });

        // Another mounted region owns an independent query in the same actor/locale cache.
        // Retiring this region must leave its pending read available to that observer.
        const otherRegion = deferred<string>();
        let otherSignal!: AbortSignal;
        const otherRead = context.queryClient.fetchQuery({
            queryKey: overviewKeys.region(session.context, 'en', {collection: 'participant', region: 'main'}),
            queryFn: ({signal}) => { otherSignal = signal; return otherRegion.promise; },
        });
        await wrapper.get('input[type="search"]').setValue('latest');
        expect(otherSignal.aborted).toBe(false);
        first.resolve(json({...region(original), items: [{...card, title: 'Obsolete survey'}]}));
        await flushPromises();
        expect(wrapper.text()).not.toContain('Obsolete survey');
        expect(request).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(300);
        await flushPromises();
        expect(wrapper.text()).toContain('Latest survey');
        expect(wrapper.text()).not.toContain('Obsolete survey');
        otherRegion.resolve('Other region remained current');
        expect(await otherRead).toBe('Other region remained current');
    });

    it('applies typing during pending Back to the requested root rather than reopening the old event', async () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']});
        const previous = '/users/dashboard?owner_main_q=seed&participant_main_q=other';
        const {wrapper, router} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'}, undefined,
            '/users/dashboard?owner_main_q=old&owner_main_event=' + eventId + '&participant_main_q=other', previous);
        const backStarted = deferred<void>();
        const back = deferred<void>();
        const removeGuard = router.beforeResolve(async to => {
            if (to.query.owner_main_q === 'seed') { backStarted.resolve(); await back.promise; }
        });
        cleanups.push(removeGuard);
        router.back();
        await backStarted.promise;
        await wrapper.get('input[type="search"]').setValue('during Back');
        await vi.advanceTimersByTimeAsync(300);
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({owner_main_q: 'during Back', participant_main_q: 'other'});
        back.resolve();
        await flushPromises();
        expect(router.currentRoute.value.query.owner_main_event).toBeUndefined();
        expect(wrapper.get<HTMLInputElement>('input[type="search"]').element.value).toBe('during Back');
    });
});

describe('shared native disclosure interaction', () => {
    it('keeps a readable card navigable without fabricating lifecycle or parent archive context', async () => {
        const ordinary: EntityCardContract = {...card};
        delete ordinary.capabilities;
        delete ordinary.archived;
        delete ordinary.inheritedArchived;
        const {wrapper} = await mounted(OverviewCard, {card: ordinary, personalVisibility: false,
            interaction: {clientNavigation: true}});
        expect(wrapper.get('.card-title').text()).toBe('Latest survey');
        expect(wrapper.get('.card-body').attributes('href')).toBe(card.url);
        expect(wrapper.find('.dropdown-toggle').exists()).toBe(false);
        expect(wrapper.find('button').exists()).toBe(false);
        expect(wrapper.text()).not.toContain('Archived');
    });


    it('uses the same disclosure owner for Overview actions and restores the actual trigger on Escape', async () => {
        const {wrapper, update} = await mounted(OverviewCard, {card,
            interaction: {clientNavigation: true, duplicateUrl: card.url + '/duplicate'}});
        const menu = wrapper.get('details');
        const trigger = menu.get<HTMLElement>('summary');
        expect(trigger.attributes('role')).toBe('button');
        expect(trigger.attributes('aria-label')).toBe('Archival and visibility for Latest survey');
        await trigger.trigger('keydown', {key: 'ArrowDown'});
        expect(document.activeElement).toBe(menu.findAll('button')[0]!.element);
        await menu.trigger('keydown', {key: 'Escape'});
        expect((menu.element as HTMLDetailsElement).open).toBe(false);
        expect(document.activeElement).toBe(trigger.element);
        expect(wrapper.findComponent(AppNavigationDropdown).exists()).toBe(true);

        // Bootstrap's native card menu also closes after an ordinary action button.
        // The shared disclosure changes presentation only; the card still emits one
        // feature action and disabled controls retain the enclosing command guard.
        await trigger.trigger('keydown', {key: 'ArrowDown'});
        const action = menu.findAll<HTMLButtonElement>('button')[0]!;
        action.element.click();
        await nextTick();
        expect((menu.element as HTMLDetailsElement).open).toBe(false);
        expect(wrapper.emitted('visibility')).toEqual([['hidden']]);
        await update({disabled: true});
        await trigger.trigger('keydown', {key: 'ArrowDown'});
        action.element.click();
        await nextTick();
        expect(wrapper.emitted('visibility')).toEqual([['hidden']]);
    });
});

describe('mixed-family Overview integration', () => {
    const families = [
        {type: 'event', endpoint: 'events'},
        {type: 'packing', endpoint: 'packing-lists'},
        {type: 'drivers', endpoint: 'drivers-lists'},
        {type: 'survey', endpoint: 'surveys'},
        {type: 'activity', endpoint: 'activity-plans'},
    ] as const;

    /** Deliberately share a UUID across entity families. The rendered identity,
     * image operation and commands must retain the type as well as the ID. */
    function mixedCards(): EntityCardWithActions[] {
        return families.map(family => ({...card, type: family.type, title: `Mixed ${family.type}`,
            url: `/${family.type}/${otherId}`,
            headerUrl: `/api/v1/${family.endpoint}/${otherId}/header`, headerVersion: 'first-image',
            capabilities: {archive: true, restore: false, duplicate: true, remove: true}}));
    }

    /** Supply one bounded response from HTTP, keeping the mounted production
     * card grid, generated decoders and independently owned feature APIs intact. */
    function mixedRegion(request: Request, items: OverviewCardContract[]) {
        return {...region(request), availableTypes: families.map(family => family.type), pageSize: 12,
            totalEntities: 5, regionEntities: items.length, matchingEntities: items.length,
            totalCards: items.length, hasNext: false, items};
    }

    it('pauses only Overview writes after a failed background read and restores them after fresh recovery', async () => {
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']});
        vi.stubGlobal('confirm', vi.fn(() => true));
        const scheduled = {...card, type: 'event' as const, children: {matching: 1, total: 1},
            capabilities: {...card.capabilities, archive: true, remove: true, duplicate: true},
            automation: {paused: false, canManage: true}};
        const archived = {...card, id: eventId, type: 'packing' as const, archived: true,
            capabilities: {...card.capabilities, restore: true, remove: true}};
        let failing = false;
        const {wrapper, context, request} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'},
            async function readBackgroundOverview(current): Promise<Response> {
                if (failing) return new Response('{}', {status: 503,
                    headers: {'Content-Type': 'application/json', 'X-Surveyor-Context': session.context, 'Retry-After': '1'}});
                return json({...mixedRegion(current, [scheduled, archived]), hasNext: true, totalCards: 13,
                    matchingEntities: 13, regionEntities: 13, totalEntities: 13});
            });
        const key = overviewKeys.region(session.context, 'en', {collection: 'owner', region: 'main'});
        const retained = wrapper.findAllComponents(OverviewCard);
        failing = true;
        await context.queryClient.refetchQueries({queryKey: key, exact: true});
        await flushPromises();
        await vi.advanceTimersByTimeAsync(1001);
        expect(context.queryClient.getQueryState(key)?.isInvalidated).toBe(true);
        expect(wrapper.findAllComponents(OverviewCard)[0].element).toBe(retained[0].element);
        const writes = wrapper.findAll<HTMLButtonElement>('article button.dropdown-item, article button.btn-danger');
        expect(writes.length).toBeGreaterThan(5);
        expect(writes.every(button => button.element.disabled)).toBe(true);

        // Retained callbacks must enforce the same fence as the visible controls.
        // Exercise every mutation family, including restoration and automation.
        retained[0].vm.$emit('archive', false);
        retained[1].vm.$emit('archive', true);
        retained[0].vm.$emit('automate', true);
        retained[0].vm.$emit('visibility', 'hidden');
        retained[0].vm.$emit('remove');
        await flushPromises();
        expect(request.mock.calls.filter(([value]) => (value as Request).method !== 'GET')).toHaveLength(0);
        expect(wrapper.get<HTMLButtonElement>('button[data-type="all"]').element.disabled).toBe(false);
        expect(wrapper.get('article a[data-overview-event]').attributes('aria-disabled')).toBe('false');
        expect(wrapper.findAll('nav a').find(link => link.text() === 'Next')!.attributes('aria-disabled')).toBe('false');
        expect(wrapper.get('article a.card-body').attributes('href')).toBe(card.url);

        // Read failure retains the ordinary Refresh recovery path. A successful
        // response with equal data clears the library's actual invalidation flag.
        failing = false;
        const refresh = wrapper.findAll<HTMLButtonElement>('button').find(button => button.text() === 'Refresh')!;
        expect(refresh.element.disabled).toBe(false);
        await refresh.trigger('click');
        await flushPromises();
        expect(context.queryClient.getQueryState(key)?.isInvalidated).toBe(false);
        expect(wrapper.findAll<HTMLButtonElement>('article button.dropdown-item, article button.btn-danger')
            .every(button => !button.element.disabled)).toBe(true);
    });

    it('keeps read navigation admitted while cached Overview writes await invalidation recovery', async () => {
        const selected = {...card, type: 'event' as const, children: {matching: 1, total: 1},
            capabilities: {...card.capabilities, archive: true, remove: true}};
        const {wrapper, router, context, request} = await mounted(OverviewRegion,
            {collection: 'owner', region: 'main'}, async current => json(mixedRegion(current, [selected])));
        const key = overviewKeys.region(session.context, 'en', {collection: 'owner', region: 'main'});
        await context.queryClient.invalidateQueries({queryKey: key, exact: true, refetchType: 'none'});
        await flushPromises();
        expect(wrapper.get<HTMLButtonElement>('button.btn-danger').element.disabled).toBe(true);
        expect(request).toHaveBeenCalledTimes(1);
        await wrapper.get('a[data-overview-event]').trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.query.owner_main_event).toBe(otherId);
        expect(request).toHaveBeenCalledTimes(2);
        expect(context.queryClient.getQueryState(key)?.isInvalidated).toBe(true);
        expect(wrapper.get<HTMLButtonElement>('button.btn-danger').element.disabled).toBe(false);
    });

    it('keeps warm locale Overview writes paused through a held refresh and ignores retired-key invalidation', async () => {
        const selected = {...card, type: 'packing' as const, capabilities: {...card.capabilities, remove: true}};
        const held = deferred<Response>();
        let holdGerman = false;
        let heldRequest: Request | undefined;
        const {wrapper, context, request} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'},
            async function readLocaleOverview(current): Promise<Response> {
                const url = new URL(current.url);
                if (url.pathname === '/api/v1/locale') {
                    const input = JSON.parse(await current.text());
                    return json({...session, locale: input.locale});
                }
                if (holdGerman && current.headers.get('X-Surveyor-Locale') === 'de') {
                    heldRequest = current;

                    // A locale transition can cancel its first observer read before
                    // the deliberate refresh dispatches. Each HTTP response owns a
                    // separate body even when their delivery barrier is shared.
                    return (await held.promise).clone();
                }
                return json(mixedRegion(current, [selected]));
            });
        const parameters = {collection: 'owner' as const, region: 'main' as const};
        const english = overviewKeys.region(session.context, 'en', parameters);
        const german = overviewKeys.region(session.context, 'de', parameters);
        await context.changeLocale('de');
        await flushPromises();
        await context.changeLocale('en');
        await flushPromises();
        expect(context.queryClient.getQueryData(german)).toBeDefined();
        holdGerman = true;
        const transition = context.changeLocale('de');
        try {
            await flushPromises();
            expect(heldRequest).toBeDefined();
            expect(context.queryClient.getQueryState(german)?.isInvalidated).toBe(true);
            expect(wrapper.text()).toContain(selected.title);
            expect(wrapper.get<HTMLButtonElement>('button.btn-danger').element.disabled).toBe(true);
        } finally {
            held.resolve(heldRequest ? json(mixedRegion(heldRequest, [selected])) : json({}));
            await transition;
            await flushPromises();
        }
        expect(context.queryClient.getQueryState(german)?.isInvalidated).toBe(false);
        expect(wrapper.get<HTMLButtonElement>('button.btn-danger').element.disabled).toBe(false);
        const reads = request.mock.calls.length;
        await context.queryClient.invalidateQueries({queryKey: english, exact: true, refetchType: 'none'});
        await flushPromises();
        expect(context.queryClient.getQueryState(english)?.isInvalidated).toBe(true);
        expect(wrapper.get<HTMLButtonElement>('button.btn-danger').element.disabled).toBe(false);
        expect(request).toHaveBeenCalledTimes(reads);
    });

    it('keeps a warm default Overview card unavailable while its post-deletion destination read is held', async () => {
        vi.stubGlobal('confirm', vi.fn(() => true));
        const held = deferred<Response>();
        const selected = {...card, type: 'packing' as const, capabilities: {...card.capabilities, remove: true}};
        let heldRequest: Request | undefined;
        let deletes = 0;
        const {wrapper, root, router, context, request} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'},
            async function holdWarmDestination(request): Promise<Response> {
                if (request.method === 'DELETE') { deletes++; return json({changed: true}); }
                if (deletes && !new URL(request.url).searchParams.get('q')) {
                    heldRequest = request;
                    return held.promise;
                }
                return json(mixedRegion(request, deletes ? [] : [selected]));
            }, '/users/dashboard', '/before', App);
        const defaultKey = overviewKeys.region(session.context, 'en', {collection: 'owner', region: 'main'});
        await router.push('/users/dashboard?owner_main_q=equipment');
        await flushPromises();
        try {
            await wrapper.get('button.btn-danger').trigger('click');
            await flushPromises();
            expect(router.currentRoute.value.fullPath).toBe('/users/dashboard');
            expect(heldRequest).toBeDefined();
            expect(context.queryClient.getQueryState(defaultKey)?.isInvalidated).toBe(true);
            const retained = wrapper.get<HTMLButtonElement>('button.btn-danger');
            expect(retained.element.disabled).toBe(true);
            retained.element.click();
            await flushPromises();
            expect(deletes).toBe(1);
            expect(request.mock.calls.filter(([value]) => (value as Request).method === 'DELETE')).toHaveLength(1);

            // Confirmation has one common announcement while its genuine read
            // is pending. Successful deletion has no local or success Retry.
            const success = root.get('[data-frontend-notices] .alert-success');
            expect(success.text()).toBe(context.messages.value.t('packing.deleted'));
            expect(root.findAll('[data-frontend-notices] .alert-success')).toHaveLength(1);
            expect(success.find('button:not(.btn-close)').exists()).toBe(false);
            expect(wrapper.find('.alert-success').exists()).toBe(false);
            expect(root.find('[data-frontend-notices] .alert-warning').exists()).toBe(false);
        } finally {
            held.resolve(heldRequest ? json(mixedRegion(heldRequest, [])) : json({}));
            await flushPromises();
        }
        expect(wrapper.find('article.js-item').exists()).toBe(false);
    });

    it('keeps a paused observed collection unavailable when reopened after another region confirms deletion', async () => {
        vi.stubGlobal('confirm', vi.fn(() => true));
        const held = deferred<Response>();
        const selected = {...card, type: 'packing' as const, capabilities: {...card.capabilities, remove: true}};
        const survivor = {...card, id: eventId, title: 'Unaffected membership'};
        let heldRequest: Request | undefined;
        let deletes = 0;
        const {wrapper, context, request} = await mounted(OverviewPage, {},
            async function holdReopenedCollection(request): Promise<Response> {
                if (request.method === 'DELETE') { deletes++; return json({changed: true}); }
                const participant = new URL(request.url).searchParams.get('collection') === 'participant';
                if (deletes && participant) { heldRequest = request; return held.promise; }

                // Participation never manufactures an owner-only Delete grant.
                const selectedCard = participant ? {...selected, capabilities: {...selected.capabilities, remove: false}} : selected;
                return json({...mixedRegion(request, deletes ? [survivor] : [selectedCard, survivor]),
                    collection: participant ? 'participant' : 'owner'});
            });
        const participantKey = overviewKeys.region(session.context, 'en', {collection: 'participant', region: 'main'});
        const disclosure = wrapper.get('[aria-controls="overview-participant"]');
        await disclosure.trigger('click');
        await wrapper.get('[data-collection="owner"] button.btn-danger').trigger('click');
        await flushPromises();
        expect(context.queryClient.getQueryState(participantKey)?.isInvalidated).toBe(true);
        expect(request.mock.calls.filter(([value]) => new URL((value as Request).url).searchParams.get('collection') === 'participant')).toHaveLength(1);
        try {
            await disclosure.trigger('click');
            await flushPromises();
            expect(heldRequest).toBeDefined();
            const retained = wrapper.get('[data-collection="participant"]');
            expect(retained.findAll('article.js-item')).toHaveLength(2);
            const visibility = retained.get<HTMLButtonElement>('article button.dropdown-item');
            expect(visibility.element.disabled).toBe(true);
            visibility.element.click();
            await flushPromises();
            expect(request.mock.calls.filter(([value]) => (value as Request).method === 'PUT')).toHaveLength(0);
            expect(deletes).toBe(1);
        } finally {
            held.resolve(heldRequest ? json({...mixedRegion(heldRequest, [survivor]), collection: 'participant'}) : json({}));
            await flushPromises();
        }
        const renewed = wrapper.get('[data-collection="participant"]');
        expect(renewed.findAll('article.js-item')).toHaveLength(1);
        expect(renewed.get<HTMLButtonElement>('article button.dropdown-item').element.disabled).toBe(false);
        expect(context.queryClient.getQueryState(participantKey)?.isInvalidated).toBe(false);
    });

    it('keeps all typed card destinations and authorized images through equal reads and one changed image version', async () => {
        const cards = mixedCards();
        const imageReads: string[] = [];
        let nextImage = 0;
        vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:mixed-image-${++nextImage}`);
        const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

        /** Only the external HTTP boundary supplies bytes. All feature header
         * operations must carry the same captured actor as the mixed JSON read. */
        async function readMixedImages(request: Request): Promise<Response> {
            const path = new URL(request.url).pathname;
            expect(request.headers.get('X-Surveyor-Context')).toBe(session.context);
            if (path.endsWith('/header')) {
                imageReads.push(path);
                return new Response(new Blob([path]), {headers: {'Content-Type': 'image/png',
                        'X-Surveyor-Context': session.context}});
            }
            return json(mixedRegion(request, cards));
        }

        const {wrapper, context} = await mounted(OverviewRegion,
            {collection: 'owner', region: 'main'}, readMixedImages);
        await vi.waitFor(() => expect(wrapper.findAll('img')).toHaveLength(5));
        expect(wrapper.findAll('article.js-item')).toHaveLength(5);
        expect(imageReads.sort()).toEqual(families.map(family => `/api/v1/${family.endpoint}/${otherId}/header`).sort());
        const images = new Map(families.map(family => [family.type,
        wrapper.get(`article[data-type="${family.type}"] img`).attributes('src')]));
        for (const family of families) {
            const rendered = wrapper.get(`article[data-type="${family.type}"]`);
            expect(rendered.get('a.card-body').attributes('href')).toBe(`/${family.type}/${otherId}`);
            expect(rendered.get('a.btn-info').attributes('href')).toBe(`/${family.type}/${otherId}/duplicate`);
            expect(rendered.get('img').attributes('src')).toMatch(/^blob:mixed-image-/u);
            expect(rendered.get('img').attributes('alt')).toBe(`Mixed ${family.type}`);
        }

        // Successful equal JSON refreshes retain the five browser URLs. A new
        // image version retires only that typed card, even with a shared UUID.
        await context.queryClient.refetchQueries({queryKey: overviewKeys.all(session.context), type: 'active'});
        await flushPromises();
        expect(imageReads).toHaveLength(5);
        expect(revoke).not.toHaveBeenCalled();
        cards[0]!.headerVersion = 'replacement-image';
        await context.queryClient.refetchQueries({queryKey: overviewKeys.all(session.context), type: 'active'});
        await vi.waitFor(() => expect(imageReads).toHaveLength(6));
        await flushPromises();
        expect(revoke).toHaveBeenCalledExactlyOnceWith(images.get('event'));
        for (const family of families.filter(family => family.type !== 'event'))
            expect(wrapper.get(`article[data-type="${family.type}"] img`).attributes('src')).toBe(images.get(family.type));
    });

    it('dispatches every typed lifecycle and personal visibility operation through one mixed region', async () => {
        vi.stubGlobal('confirm', vi.fn(() => true));
        const cards = mixedCards().map(item => ({...item, headerUrl: null, headerVersion: null}));
        let selected = cards[0]!;
        const writes: FrontendRefreshNavigationWritesPathMethod[] = [];

        /** Saved fixture state changes only after a matching HTTP command. The
         * following production refresh decides which controls/cards remain. */
        async function serveMixedCommands(request: Request): Promise<Response> {
            const path = new URL(request.url).pathname;
            if (request.method !== 'GET') {
                const body = request.method === 'PUT' ? await request.json() : null;
                writes.push({path, method: request.method, body});
                if (request.method === 'PUT') {
                    selected.visibility = body.visibility;
                    selected.overviewHidden = true;
                    return json({visibility: body.visibility, overviewHidden: true, archived: false});
                }
                selected.archived = path.endsWith('/archive');
                selected.capabilities.archive = !selected.archived;
                selected.capabilities.restore = selected.archived;
                return json({changed: true});
            }
            return json(mixedRegion(request, cards.filter(item => !item.overviewHidden)));
        }

        const {wrapper} = await mounted(OverviewRegion,
            {collection: 'owner', region: 'main'}, serveMixedCommands);

        /** Use the visible card action rather than invoke component internals;
         * the real disclosure, command lock and confirmation stay adopted. */
        async function choose(label: string, type: OverviewCardContract['type']): Promise<void> {
            const rendered = wrapper.get(`article[data-type="${type}"]`);
            const action = rendered.findAll('button').find(button => button.text() === label)!;
            expect(action, label).toBeDefined();
            (action.element.closest('details') as HTMLDetailsElement).open = true;
            await action.trigger('click');
            await flushPromises();
        }

        for (const [index, family] of families.entries()) {
            selected = cards.find(item => item.type === family.type)!;
            writes.length = 0;
            await choose('Archive for everyone', family.type);
            await choose('Restore for everyone', family.type);
            await choose('Hide for me', family.type);
            expect(writes).toEqual([
                {path: `/api/v1/${family.endpoint}/${otherId}/archive`, method: 'POST', body: null},
                {path: `/api/v1/${family.endpoint}/${otherId}/restore`, method: 'POST', body: null},
                {path: `/api/v1/overview/${family.type}/${otherId}/visibility`, method: 'PUT', body: {visibility: 'hidden'}},
            ]);
            expect(wrapper.find(`article[data-type="${family.type}"]`).exists()).toBe(false);
            expect(wrapper.findAll('article.js-item')).toHaveLength(4 - index);
        }
    });

    it.each([false])('retains only the initiating Overview Delete focus after rejection unless deliberately moved (%s)', async moved => {
        vi.stubGlobal('confirm', vi.fn(() => true));
        const delivery = deferred<Response>();
        const selected = mixedCards().map(value => ({...value, headerUrl: null, headerVersion: null}));
        const writes: string[] = [];
        const {wrapper, request} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'},
            async function rejectDelete(request): Promise<Response> {
                if (request.method === 'DELETE') {
                    writes.push(new URL(request.url).pathname);
                    return delivery.promise;
                }
                return json(mixedRegion(request, selected));
            });
        const control = wrapper.get<HTMLButtonElement>('article[data-type="packing"] button.btn-danger');
        const sibling = wrapper.get('article[data-type="drivers"] button.btn-danger');
        const input = wrapper.get<HTMLInputElement>('input[type="search"]');
        control.element.focus();

        try {
            await control.trigger('click');
            await flushPromises();
            expect(control.attributes('aria-busy')).toBe('true');
            expect(sibling.attributes('aria-busy')).toBe('false');
            expect(control.find('.spinner-border').exists()).toBe(true);
            expect(sibling.find('.spinner-border').exists()).toBe(false);
            expect((control.element as HTMLButtonElement).disabled).toBe(true);
            expect((sibling.element as HTMLButtonElement).disabled).toBe(true);

            // Happy DOM retains disabled focus; model only Chromium's native
            // release so the actual shared completion owner must restore it.
            document.body.tabIndex = -1;
            document.body.focus();
            document.body.removeAttribute('tabindex');
            if (moved) {
                document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Tab', bubbles: true}));
                input.element.focus();
            }
            (control.element as HTMLButtonElement).click();
            expect(writes).toEqual([`/api/v1/packing-lists/${otherId}`]);
            delivery.resolve(json({type: 'about:blank', title: 'Forbidden', status: 403,
                detail: 'Delete is no longer permitted.', requestId: 'overview-rejected-delete',
                code: 'FORBIDDEN', messageKey: 'api:errors.FORBIDDEN', params: {}}, 403));
            await flushPromises();
            expect(wrapper.get('article[data-type="packing"] button.btn-danger').element).toBe(control.element);
            expect((control.element as HTMLButtonElement).disabled).toBe(false);
            expect(document.activeElement).toBe(moved ? input.element : control.element);
            expect(writes).toHaveLength(1);
            expect(request.mock.calls.filter(([value]) => (value as Request).method === 'GET')).toHaveLength(1);
        } finally {
            delivery.resolve(json({changed: false}));
            await flushPromises();
        }
    });

    it.each([true])('refreshes confirmed deletion on the default Overview and its warm filtered return (%s)', async filtered => {
        vi.stubGlobal('confirm', vi.fn(() => true));
        const selected = {...card, type: 'packing' as const, title: 'Delete this equipment',
            url: `/packing/${otherId}`, capabilities: {...card.capabilities, remove: true}};
        let deleted = false;
        const reads: string[] = [];
        const {wrapper, router, context, request} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'},
            async function committedDeletion(request): Promise<Response> {
                if (request.method === 'DELETE') { deleted = true; return json({changed: true}); }
                reads.push(new URL(request.url).searchParams.get('q') ?? '');
                return json(mixedRegion(request, deleted ? [] : [selected]));
            });
        const otherActorKey = overviewKeys.region('another-confirmed-deletion-actor', 'en', {collection: 'owner', region: 'main'});
        context.queryClient.setQueryData(otherActorKey, 'Other actor remains untouched');
        if (filtered) {
            await router.push('/users/dashboard?owner_main_q=equipment');
            await flushPromises();
        }
        await wrapper.get('button.btn-danger').trigger('click');
        await flushPromises();

        expect(router.currentRoute.value.fullPath).toBe('/users/dashboard');
        expect(wrapper.find('article.js-item').exists()).toBe(false);
        expect(reads).toEqual(filtered ? ['', 'equipment', 'equipment', ''] : ['', '']);
        expect(request.mock.calls.filter(([value]) => (value as Request).method === 'DELETE')).toHaveLength(1);
        expect(context.queryClient.getQueryData(otherActorKey)).toBe('Other actor remains untouched');
        expect(context.queryClient.getQueryState(otherActorKey)?.isInvalidated).toBe(false);
    });

    it('cancels an older Overview GET before confirmed deletion refresh so its late result cannot restore the card', async () => {
        vi.stubGlobal('confirm', vi.fn(() => true));
        const held = deferred<Response>();
        const selected = {...card, type: 'packing' as const, capabilities: {...card.capabilities, remove: true}};
        let heldRequest!: Request;
        let reads = 0;
        let deletes = 0;
        const {wrapper, context} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'},
            async function retainOldRead(request): Promise<Response> {
                if (request.method === 'DELETE') { deletes++; return json({changed: true}); }
                if (++reads === 2) { heldRequest = request; return held.promise; }
                return json(mixedRegion(request, deletes ? [] : [selected]));
            });
        const olderRead = context.queryClient.refetchQueries({queryKey: overviewKeys.all(session.context), type: 'active'});
        await flushPromises();
        try {
            expect(heldRequest.signal.aborted).toBe(false);
            await wrapper.get('button.btn-danger').trigger('click');
            await flushPromises();
            expect(heldRequest.signal.aborted).toBe(true);
            expect(wrapper.find('article.js-item').exists()).toBe(false);
            expect(reads).toBe(3);
            held.resolve(json(mixedRegion(heldRequest, [selected])));
            await olderRead;
            await flushPromises();
            expect(wrapper.find('article.js-item').exists()).toBe(false);
            expect(deletes).toBe(1);
        } finally {
            held.resolve(json(mixedRegion(heldRequest, [selected])));
            await olderRead;
        }
    });

    it.each([503])('retains confirmed deletion when its Overview read fails with %s and retries only after the server deadline', async status => {
        vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']});
        vi.setSystemTime(new Date('2026-10-23T12:00:00Z'));
        vi.stubGlobal('confirm', vi.fn(() => true));
        const selected = {...card, type: 'packing' as const, capabilities: {...card.capabilities, remove: true}};
        let deletes = 0;
        let unavailable = true;
        const reads: string[] = [];
        const {wrapper, root, router, context, request} = await mounted(OverviewRegion, {collection: 'owner', region: 'main'},
            async function failOnlyConfirmedRead(request): Promise<Response> {
                if (request.method === 'DELETE') { deletes++; return json({changed: true}); }
                reads.push(new URL(request.url).pathname);
                if (deletes && unavailable) return new Response('{}', {status,
                    headers: {'Content-Type': 'application/json', 'X-Surveyor-Context': session.context, 'Retry-After': '5'}});
                return json(mixedRegion(request, deletes ? [] : [selected]));
            }, '/users/dashboard', '/before', App);
        await wrapper.get('button.btn-danger').trigger('click');
        await flushPromises();
        const confirmation = root.get('[data-frontend-notices] .alert-warning');
        const retry = confirmation.get<HTMLButtonElement>('button');
        expect(confirmation.text()).toContain(context.messages.value.t('state.deliveryFailed'));
        expect(root.findAll('[data-frontend-notices] .alert-warning')).toHaveLength(1);
        expect(wrapper.find('.alert-warning').exists()).toBe(false);
        expect(confirmation.get('[data-read-retry-at] time').attributes('datetime')).toBe('2026-10-23T12:00:05.000Z');
        expect(retry.element.disabled).toBe(true);
        expect(retry.attributes('aria-busy')).toBe('false');
        expect(wrapper.get<HTMLButtonElement>('button.btn-danger').element.disabled).toBe(true);
        await retry.trigger('click');
        expect(reads).toHaveLength(2);

        // Deadline wakeup only changes this existing Retry's availability. It
        // does not read automatically or reopen the confirmed DELETE control.
        unavailable = false;
        await vi.advanceTimersByTimeAsync(5001);
        await flushPromises();
        expect(retry.element.disabled).toBe(false);
        expect(confirmation.find('[data-read-retry-at]').exists()).toBe(false);
        expect(reads).toHaveLength(2);
        await retry.trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.fullPath).toBe('/users/dashboard');
        expect(wrapper.find('article.js-item').exists()).toBe(false);
        expect(root.find('[data-frontend-notices] .alert-warning').exists()).toBe(false);
        expect(reads).toEqual(['/api/v1/overview', '/api/v1/overview', '/api/v1/overview']);
        expect(request.mock.calls.filter(([value]) => (value as Request).method === 'DELETE')).toHaveLength(1);
        expect(deletes).toBe(1);
    });

    it('dispatches every typed deletion and its exact success key in one mixed region', async () => {
        vi.stubGlobal('confirm', vi.fn(() => true));
        const cards = mixedCards().map(item => ({...item, headerUrl: null, headerVersion: null}));
        const deleted = new Set<OverviewCardContract['type']>();
        const writes: string[] = [];
        const keys = ['event.deleted', 'packing.deleted', 'drivers.deleted', 'survey.deleted', 'activity.deleted'] as const;
        const {wrapper, root, router, context, request} = await mounted(OverviewRegion,
            {collection: 'owner', region: 'main'}, async function serveTypedDeletions(received) {
                expect(received.headers.get('X-Surveyor-Context')).toBe(session.context);
                if (received.method === 'DELETE') {
                    const path = new URL(received.url).pathname;
                    const family = families.find(candidate => path === `/api/v1/${candidate.endpoint}/${otherId}`);
                    expect(family).toBeDefined();
                    deleted.add(family!.type);
                    writes.push(path);
                    return json({changed: true});
                }
                expect(received.method).toBe('GET');
                return json(mixedRegion(received, cards.filter(item => !deleted.has(item.type))));
            }, '/users/dashboard', '/before', App);
        expect(wrapper.findAll('article.js-item')).toHaveLength(5);
        for (const [index, family] of families.entries()) {
            await wrapper.get(`article[data-type="${family.type}"] button.btn-danger`).trigger('click');
            await flushPromises();
            expect(router.currentRoute.value.fullPath).toBe('/users/dashboard');
            expect(writes).toEqual(families.slice(0, index + 1).map(candidate => `/api/v1/${candidate.endpoint}/${otherId}`));
            expect(context.pageNotice.value).toMatchObject({kind: 'success', messageKey: keys[index]});
            expect(root.get('[data-frontend-notices] .alert-success').text()).toBe(context.messages.value.t(keys[index]!));
            expect(wrapper.find(`article[data-type="${family.type}"]`).exists()).toBe(false);
            expect(wrapper.findAll('article.js-item')).toHaveLength(4 - index);
            expect(request.mock.calls.filter(([input]) => (input as Request).method === 'DELETE')).toHaveLength(index + 1);
        }
    });

    it.each(families.filter(family => family.type === 'packing'))('retains the confirmed $type deletion message through failed delivery and retries navigation only', async family => {
        vi.stubGlobal('confirm', vi.fn(() => true));
        const selected = {...card, type: family.type, title: `Delete ${family.type}`,
            url: `/${family.type}/${otherId}`, capabilities: {...card.capabilities, remove: true}};
        const writes: string[] = [];

        /** Acknowledge the captured DELETE while leaving the read representation controlled; the held
         * router guard, rather than storage simulation, isolates failed destination delivery and its Retry. */
        async function serveDeletion(request: Request): Promise<Response> {
            if (request.method === 'DELETE') {
                writes.push(new URL(request.url).pathname);
                return json({changed: true});
            }
            return json(mixedRegion(request, [selected]));
        }

        const {wrapper, root, router, context} = await mounted(OverviewRegion,
            {collection: 'owner', region: 'main'}, serveDeletion, '/users/dashboard?owner_main_q=delete', '/before', App);
        const stopDelivery = router.beforeEach(to => to.query.owner_main_q ? undefined : false);
        cleanups.push(stopDelivery);
        await wrapper.get('button.btn-danger').trigger('click');
        await flushPromises();
        const notice = root.get('[data-frontend-notices] .alert-warning');
        expect(notice.text()).toContain(context.messages.value.t('state.deliveryFailed'));
        expect(context.pageNotice.value).toBeNull();
        expect(wrapper.find('.alert-success').exists()).toBe(false);
        expect(writes).toEqual([`/api/v1/${family.endpoint}/${otherId}`]);
        expect(wrapper.get<HTMLButtonElement>('button.btn-danger').element.disabled).toBe(true);

        // The shared warning translates without relabeling a confirmed result
        // or repeating the DELETE. It never presents a successful action to retry.
        context.locale.value = 'de';
        await flushPromises();
        expect(notice.text()).toContain(context.messages.value.t('state.deliveryFailed'));
        expect(context.pageNotice.value).toBeNull();
        stopDelivery();
        await notice.get('button').trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.fullPath).toBe('/users/dashboard');
        expect(writes).toHaveLength(1);
    });
});
