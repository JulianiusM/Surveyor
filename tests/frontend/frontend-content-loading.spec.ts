// @vitest-environment happy-dom

/**
 * Exercises progressive Help/Overview reads and decorative loading layouts through real mounted pages.
 * Controlled responses, deferred reads and clocks distinguish cold absence, retained stale content, language
 * isolation and independently ready collection regions while preserving search drafts and focus.
 * Skeleton cases inspect the actual route metadata/component geometry without loading private feature data.
 * These client fixtures replace HTTP delivery and establish neither maintained prose nor server authorization.
 */

import type {NormalizedPermissionOwnContributionPageContract, OverviewCardContract, ProblemContract, SessionViewContract}
    from '../../src/types/shared/ApiSchemas';
import type {TestValueFactory, TestValueConsumer, TestValueCallback} from '../../src/types/tests/TestTypes';
import type {TestSessionProof} from '../../src/types/tests/TestIdentityTypes';
import type {FrontendContentLoadingMountedSkeletonPropsPage, FrontendContentLoadingHelp as Help, FrontendContentLoadingRegion as Region} from '../../src/types/tests/TestFrontendTypes';

import type {FrontendBootstrap} from '../../src/types/shared/FrontendTypes';
import type {FrontendLoadingSkeleton} from '../../src/types/browser/FrontendUiTypes';
import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {mount} from '@vue/test-utils';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import {prepareFrontendInputContracts} from '../support/frontendContracts';
import {defineComponent} from 'vue';
import {createMemoryHistory, createRouter} from 'vue-router';
import {VueQueryPlugin} from '@tanstack/vue-query';
import I18NextVue from 'i18next-vue';
import {createFrontendContext, frontendContextKey} from '../../src/frontend/app/context';
import LoadingSkeleton from '../../src/frontend/components/feedback/LoadingSkeleton.vue';
import HelpPage from '../../src/frontend/features/help/HelpPage.vue';
import OverviewPage from '../../src/frontend/features/overview/OverviewPage.vue';
import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';
import {frontendRoutes} from '../../src/frontend/routes';

beforeAll(() => prepareFrontendInputContracts(['getOverviewContributions']));

const profileId = '11111111-1111-4111-8111-111111111111';
const cardId = '33333333-3333-4333-8333-333333333333';
const session: SessionViewContract & TestSessionProof = {
    kind: 'account', context: 'content-loading-context-1234567890', csrfToken: 'content-loading-csrf-1234567890',
    deployment: {buildId: 'fixture', apiCompatibility}, locale: 'en',
    activeProfile: {id: profileId, name: 'Organizer'}, profiles: [{id: profileId, name: 'Organizer'}],
    loginUrl: '/users/login', logoutUrl: '/users/logout', shell: {version: 'fixture', imprintUrl: '/imprint',
        privacyPolicyUrl: '/privacy', localLoginEnabled: true, oidcEnabled: false, oidcName: 'Provider'},
};
const card: OverviewCardContract = {
    id: cardId, type: 'survey', title: 'Owner authority ready', description: null, url: '/survey/' + cardId,
    headerUrl: null, headerVersion: null, eventContext: null, children: null,
    archived: false, inheritedArchived: false, visibility: 'default', overviewHidden: false,
    capabilities: {archive: false, restore: false, duplicate: false, remove: false},
};
const problem: ProblemContract = {type: 'about:blank', title: 'Rejected', status: 400,
    code: 'VALIDATION_FAILED', detail: 'Review the request.', requestId: 'content-loading-rejection',
    messageKey: 'api:errors.VALIDATION_FAILED', params: {}};
const cleanups: Array<TestValueFactory<Promise<void>>> = [];

afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) await cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    document.body.innerHTML = '';
});

/** Serialize controlled response data/status with the current fixture actor; real transport validation remains active. */
function json(value: unknown, status = 200, actorContext = session.context): Response {
    return new Response(JSON.stringify(value), {status, headers: {'Content-Type': 'application/json',
            'X-Surveyor-Context': actorContext}});
}

/** Retain one externally resolved response promise so the case controls read settlement without replacing query scheduling. */
function deferred<T>() {
    let resolve!: TestValueConsumer<T>;
    const promise = new Promise<T>(finish => { resolve = finish; });
    return {promise, resolve};
}

/** Synthetic task content protects the application's loading contract without testing maintained prose. */
function article(locale = 'en', text = 'English article authority'): Help {
    return {locale, title: 'Synthetic help', content: `<h2 id="task">${text}</h2>`, currentDoc: 'fixture.md',
        docsList: [], docsGroups: [], toc: []};
}

/**
 * Build one internally consistent controlled main-region response from supplied cards and hidden count.
 * Counts describe this fixture only; the actual page decides when an independent region has enough read evidence to render.
 */
function region(collection: Region['collection'], items: Region['items'] = [], hidden = 0): Region {
    return {collection, region: 'main', q: '', type: 'all', availableTypes: items.length ? ['survey'] : [],
        page: 1, childPage: 1, eventId: null, pageSize: 24, totalEntities: items.length + hidden, hiddenEntities: hidden,
        regionEntities: items.length, matchingEntities: items.length, totalCards: items.length, totalChildren: 0,
        hasPrevious: false, hasNext: false, parent: null, items};
}

const emptyCommitments: NormalizedPermissionOwnContributionPageContract = {
    scope: 'own-current-sources', records: [], groups: [], nextCursor: null,
};

/** Count only the independent region reads this fixture deliberately holds. */
function isOverviewRegionRead([request]: readonly unknown[]): boolean {
    return request instanceof Request && new URL(request.url).pathname === '/api/v1/overview';
}

/**
 * Mount the selected real Help/Overview route with controlled HTTP and optional already-confirmed bootstrap data.
 * Keep query scheduling, scoped transport, generated validation, i18next and router reuse; mark this local context
 * hydrated/visible so cases can independently settle requests. Return its wrapper/context/router and request observer,
 * registering asynchronous teardown before the initial query flush.
 */
async function mounted(path: string, handler: TestValueCallback<Request, Promise<Response>>,
    bootstrap: Partial<FrontendBootstrap> = {}) {
    const request = vi.fn((input: RequestInfo | URL) => handler(input as Request));
    const context = createFrontendContext({session, ...bootstrap}, true, request);
    context.hydrated.value = true;
    context.visible.value = true;
    const router = createRouter({history: createMemoryHistory(), routes: [
            {path: '/help', component: HelpPage},
            {path: '/users/dashboard', component: OverviewPage},
        ]});
    await router.push(path);
    await router.isReady();
    const wrapper = mount(defineComponent({template: '<RouterView />'}), {attachTo: document.body, global: {
            plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}],
                [I18NextVue, {i18next: context.i18next}]],
            provide: {[frontendContextKey as symbol]: context},
        }});

    /** Unmount before awaiting query cancellation and releasing the context; no delivery or command replay occurs during teardown. */
    cleanups.push(async () => {
        wrapper.unmount();
        await context.queryClient.cancelQueries();
        context.start()();
    });
    await flushPromises();
    return {wrapper, context, request, router};
}

/**
 * Mount the actual LoadingSkeleton for the supplied route/table geometry with an isolated translation context.
 * Register unmount/context release and return the wrapper for structural assertions; no feature reader or synthetic control mounts.
 */
function mountedSkeleton(props: FrontendLoadingSkeleton & FrontendContentLoadingMountedSkeletonPropsPage) {
    const context = createFrontendContext({session}, false);
    const wrapper = mount(LoadingSkeleton, {props, global: {
            plugins: [[I18NextVue, {i18next: context.i18next}]],
            provide: {[frontendContextKey as symbol]: context},
        }});
    cleanups.push(async () => { wrapper.unmount(); context.start()(); });
    return wrapper;
}

describe('help and overview progressive content', () => {
    /** Observe authenticated grouped Overview reads and delayed delivery after Profile retirement. */
    it('opens commitments by default and retires a pending private search on Profile change', async () => {
        const nextPage = deferred<NormalizedPermissionOwnContributionPageContract>();
        const pending = deferred<NormalizedPermissionOwnContributionPageContract>();
        const record: NormalizedPermissionOwnContributionPageContract['records'][number] = {
            context: {title: 'Retained plan', ownerName: 'Host owner', mayOpen: false},
            content: {kind: 'packing-assignment', item: {itemTitle: 'Current instructions', itemDescription: 'Bring a badge'}},
        };
        const scheduled: NormalizedPermissionOwnContributionPageContract = {...emptyCommitments, records: [{
            context: {title: 'Regional calendar fixture', ownerName: null, mayOpen: false},
            content: {kind: 'event-registration', startDate: '2030-06-02', endDate: '2030-06-03',
                arrivalDate: '2030-06-02', departureDate: '2030-06-03', location: null},
        }]};
        const page: NormalizedPermissionOwnContributionPageContract = {scope: 'own-current-sources', records: [record], nextCursor: null,
            groups: [{title: 'Retained plan', type: 'packing', count: 1}]};
        const read = vi.fn().mockResolvedValueOnce({...page, nextCursor: 'later'})
            .mockReturnValueOnce(nextPage.promise)
            .mockResolvedValueOnce(page)
            .mockReturnValueOnce(pending.promise)
            .mockResolvedValue({scope: 'own-current-sources', records: [], groups: [], nextCursor: null});
        const profile = {id: cardId, name: 'Replacement Profile'};
        const replacement = {...session, activeProfile: profile, profiles: [profile], context: 'replacement-context-123456789'};
        const scheduleReads: (string | null)[] = [];
        let actorContext = session.context;
        const {wrapper, context} = await mounted('/users/dashboard', async request => {
            const url = new URL(request.url);
            if (url.pathname === '/api/v1/session') {
                actorContext = replacement.context;
                return json(replacement, 200, actorContext);
            }
            if (url.pathname === '/api/v1/overview/contributions') {
                const captured = request.headers.get('X-Surveyor-Context') ?? actorContext;
                if (url.searchParams.has('scheduledFrom')) {
                    scheduleReads.push(captured);
                    return json(scheduled, 200, captured);
                }
                return json(await read(Object.fromEntries(url.searchParams)), 200, captured);
            }
            return json(region(url.searchParams.get('collection') === 'owner' ? 'owner' : 'participant'), 200, actorContext);
        });
        const toggle = wrapper.get('[data-permission-own-toggle]');
        await flushPromises();
        expect(toggle.attributes('aria-expanded')).toBe('true');
        expect(wrapper.get('#overview-own-contributions').isVisible()).toBe(true);
        expect(scheduleReads).toHaveLength(1);
        const panel = wrapper.get('[data-permission-contribution-panel]');
        expect(panel.get('[role="tab"][aria-selected="true"]').text()).toBe('Schedule');
        expect(panel.get('h3').text()).toBe('Sunday, 2 June 2030');
        context.locale.value = 'de';
        await flushPromises();
        expect(panel.get('h3').text()).toBe('Sonntag, 2. Juni 2030');
        context.locale.value = 'en';
        await flushPromises();
        await panel.findAll('[role="tab"]').find(tab => tab.text() === 'All saved')!.trigger('click');
        await flushPromises();
        expect(read.mock.calls[0]![0]).toEqual({groupBy: 'entity', archived: 'exclude'});
        const pager = wrapper.get('nav[aria-label="Contribution pages"]');
        await pager.findAll('button').find(button => button.text() === 'Next')!.trigger('click');
        await flushPromises();
        expect(read.mock.calls[1]![0]).toEqual({groupBy: 'entity', archived: 'exclude', cursor: 'later'});
        expect(pager.findAll('button').map(button => button.attributes('aria-busy'))).toEqual(['false', 'true']);
        expect(pager.element.isConnected).toBe(true);
        expect(wrapper.get('[data-permission-own-contributions]').text()).toContain('Bring a badge');
        nextPage.resolve(page);
        await flushPromises();
        await wrapper.get('#overview-own-contributions-heading + button[aria-label="Refresh"]').trigger('click');
        await flushPromises();
        expect(read.mock.calls[2]![0]).toEqual({groupBy: 'entity', archived: 'exclude', cursor: 'later'});
        const contributions = wrapper.get('[data-permission-own-contributions]');
        expect(contributions.get('h3').text()).toBe('Retained plan');
        expect(contributions.get('article').text()).toContain('Current instructions');
        expect(contributions.find('details').exists()).toBe(false);
        expect(contributions.text()).toContain('Bring a badge');
        expect(contributions.text()).not.toContain('Host owner');
        expect(contributions.find('a').exists()).toBe(false);
        await panel.get('input[type="search"]').setValue('instructions');
        await panel.get('form').trigger('submit');
        await flushPromises();
        expect(read.mock.calls[3]![0]).toEqual({groupBy: 'entity', archived: 'exclude', q: 'instructions'});
        try {
            await context.refreshSession(true);
            expect(context.session.value?.activeProfile?.id).toBe(profile.id);
        } finally {
            pending.resolve(page);
        }
        await flushPromises();
        expect(read).toHaveBeenCalledTimes(4);
        expect(scheduleReads.at(-1)).toBe(replacement.context);
        expect(wrapper.get('#overview-own-contributions').isVisible()).toBe(true);
        expect(wrapper.text()).not.toContain('Bring a badge');
    });

    it('restarts a stale By Event page with the same filters and fresh placement', async () => {
        const replacement = deferred<Response>();
        const requests: (string | null)[] = [];
        const first: NormalizedPermissionOwnContributionPageContract = {
            scope: 'own-current-sources', nextCursor: 'previous-placement',
            sections: [{title: 'Previously admitted Event', startDate: '2027-06-01', count: 1}],
            groups: [{title: 'Workshop list', type: 'packing', count: 1}], records: [{
                context: {title: 'Workshop list', ownerName: null, mayOpen: false},
                content: {kind: 'packing-assignment', item: {itemTitle: 'Previously grouped supplies', itemDescription: null}},
            }],
        };
        const current: NormalizedPermissionOwnContributionPageContract = {...first, sections: [{count: 1}], nextCursor: null};
        const {wrapper} = await mounted('/users/dashboard', async request => {
            const url = new URL(request.url);
            if (url.pathname !== '/api/v1/overview/contributions') {
                return json(region(url.searchParams.get('collection') === 'owner' ? 'owner' : 'participant'));
            }
            if (url.searchParams.get('groupBy') !== 'event' || url.searchParams.get('q') !== 'supplies') return json(emptyCommitments);
            expect(url.searchParams.get('archived')).toBe('exclude');
            const cursor = url.searchParams.get('cursor');
            requests.push(cursor);
            if (cursor === 'previous-placement') return json({...problem, status: 412, code: 'PRECONDITION_FAILED',
                messageKey: 'api:errors.PRECONDITION_FAILED'}, 412);
            return requests.length === 1 ? json(first) : replacement.promise;
        });
        const panel = wrapper.get('[data-permission-contribution-panel]');
        await panel.findAll('[role="tab"]').find(tab => tab.text() === 'By Event')!.trigger('click');
        await panel.get('input[type="search"]').setValue('supplies');
        await panel.get('form').trigger('submit');
        await flushPromises();
        expect(panel.text()).toContain('Previously admitted Event');
        try {
            const pager = panel.get('nav[aria-label="Contribution pages"]');
            await pager.findAll('button').find(button => button.text() === 'Next')!.trigger('click');
            await flushPromises();
            expect(requests).toEqual([null, 'previous-placement', null]);
            expect(panel.text()).not.toContain('Previously admitted Event');
        } finally { replacement.resolve(json(current)); }
        await flushPromises();
        expect(panel.text()).toContain('Other commitments');
        expect(panel.text()).toContain('Previously grouped supplies');
        expect(panel.get('input[type="search"]').element).toHaveProperty('value', 'supplies');
        expect(panel.find('nav[aria-label="Contribution pages"]').exists()).toBe(false);
    });

    it('refreshes and translates healthy Help without owning scroll or releasing the search draft', async () => {
        const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
        let current = {...article(), content: '<h2 id="task">Original task</h2><h2 id="next">Next task</h2>'};
        const {wrapper, router, request, context} = await mounted('/help#task', async () => json(current));
        expect(scroll).not.toHaveBeenCalled();
        const search = wrapper.get<HTMLInputElement>('input[name="q"]');
        await search.setValue('Unsubmitted search');
        current = {...current, title: 'Updated guide', content: '<h2 id="task">Updated task</h2><h2 id="next">Next task</h2>'};
        const before = request.mock.calls.length;
        await wrapper.get('button[aria-label="Refresh"]').trigger('click');
        await flushPromises();

        expect(request.mock.calls).toHaveLength(before + 1);
        expect(wrapper.get('h1').text()).toContain('Updated guide');
        expect(wrapper.get('#task').text()).toBe('Updated task');
        expect(wrapper.get('input[name="q"]').element).toBe(search.element);
        expect(search.element.value).toBe('Unsubmitted search');
        expect(scroll).not.toHaveBeenCalled();
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);

        // The shared header retains the same anchor when changing the locale
        // query. New translated article authority must not repeat its reveal.
        current = {...current, locale: 'de', title: 'Aktualisierte Anleitung',
            content: '<h2 id="task">Übersetzte Aufgabe</h2><h2 id="next">Nächste Aufgabe</h2>'};
        context.locale.value = 'de';
        await router.replace('/help?locale=de#task');
        await flushPromises();
        expect(wrapper.get('#task').text()).toBe('Übersetzte Aufgabe');
        expect(wrapper.get('h1').text()).toContain('Aktualisierte Anleitung');
        expect(scroll).not.toHaveBeenCalled();

        // This page signals readiness; the application's Router owns the actual
        // anchor/history decision, covered by the integrated browser journey.
        await router.push('/help?locale=de#next');
        await flushPromises();
        expect(wrapper.get('#next').text()).toBe('Nächste Aufgabe');
        expect(scroll).not.toHaveBeenCalled();
    });

    it.each([429])('shows Help read timing and recovers the retained article without navigation or draft loss (%s)', async status => {
        vi.useFakeTimers();
        vi.setSystemTime(Date.UTC(2026, 9, 11, 6, 0, 0));
        let unavailable = true;
        const issue = {type: 'urn:future:read', title: 'Temporary read failure', status,
            detail: 'Please wait before reading this guide again.', requestId: 'help-read-retry'};
        const {wrapper, context, request} = await mounted('/help', async () => unavailable
            ? new Response(JSON.stringify(issue), {status, headers: {'Content-Type': 'application/problem+json',
                    'X-Surveyor-Context': session.context, 'Retry-After': '5'}})
            : json(article()), {initialUrl: '/help', help: article()});
        const content = wrapper.get('.help-content').element;
        const input = wrapper.get<HTMLInputElement>('#frontend-help-search');
        await input.setValue('Help recovery draft');
        input.element.focus();
        await context.queryClient.refetchQueries({type: 'active'});
        await flushPromises();
        const retry = wrapper.findAll('button').find(button => button.text() === context.messages.value.t('common.retry'))!;
        expect(retry.attributes('disabled')).toBeDefined();
        expect(wrapper.get('[data-read-retry-at] time').attributes('datetime')).toBe('2026-10-11T06:00:05.000Z');
        expect(wrapper.get('[data-read-issue]').text()).toBe(issue.detail);
        expect(wrapper.get('[data-last-successful-refresh] time').attributes('datetime')).toBe('2026-10-11T06:00:00.000Z');
        await retry.trigger('click');
        expect(request).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(5001);
        await flushPromises();
        expect(retry.attributes('disabled')).toBeUndefined();
        expect(wrapper.find('[data-read-retry-at]').exists()).toBe(false);
        unavailable = false;
        await retry.trigger('click');
        await flushPromises();
        expect(request).toHaveBeenCalledTimes(2);
        expect(request.mock.calls.every(([read]) => (read as Request).method === 'GET')).toBe(true);
        expect(wrapper.find('[data-read-issue]').exists()).toBe(false);
        expect(wrapper.get('.help-content').element).toBe(content);
        expect(input.element.value).toBe('Help recovery draft');
        expect(document.activeElement).toBe(input.element);
    });

    it('explains a validated Help query rejection and offers deliberate recovery without an automatic loop', async () => {
        const issue = {type: 'urn:future:read', title: 'Query rejected', status: 400,
            detail: '<em>Use a supported query.</em>', requestId: 'help-validation'};
        let rejected = true;
        const {wrapper, context, request} = await mounted('/help', async () => json(rejected ? issue : article(), rejected ? 400 : 200));
        expect(wrapper.get('[data-read-issue]').text()).toBe(issue.detail);
        expect(wrapper.find('[data-loading-skeleton]').exists()).toBe(false);
        expect(wrapper.find('.help-content').exists()).toBe(false);
        expect(wrapper.text()).not.toContain(context.messages.value.t('overview.emptyParticipant'));
        expect(wrapper.text()).not.toContain(context.messages.value.t('overview.emptyOwner'));
        expect(wrapper.find('[data-read-issue] em').exists()).toBe(false);
        expect(wrapper.find('[data-last-successful-refresh]').exists()).toBe(false);
        expect(request).toHaveBeenCalledOnce();
        rejected = false;
        await wrapper.findAll('button').find(button => button.text() === context.messages.value.t('common.retry'))!.trigger('click');
        await flushPromises();
        expect(request).toHaveBeenCalledTimes(2);
        expect(wrapper.get('.help-content').text()).toContain('English article authority');
    });

    it('maps every admitted route shape to its real decorative component without loading private feature graphs', () => {
        const shapes = [
            ['/users/dashboard', 'overview', 0],
            ['/packing/' + cardId, 'list-detail', 6],
            ['/drivers/' + cardId, 'list-detail', 5],
            ['/activity/' + cardId, 'activity', 7],
            ['/survey/' + cardId, 'survey', 4],
            ['/packing/create', 'packing-create', 4],
            ['/drivers/create', 'list-create', 0],
            ['/drivers/' + cardId + '/duplicate', 'list-create', 0],
            ['/event/' + cardId, 'event', 4],
            ['/event/' + cardId + '/admin', 'event-admin', 4],
            ['/event/create', 'event-create', 0],
            ['/packing/' + cardId + '/guest', 'guest', 0],
            ['/users/login', 'login', 0],
            ['/users/register', 'identity', 0],
            ['/users/forgot-password', 'identity', 0],
            ['/users/reset-password/loading-token', 'identity', 0],
            ['/users/profile', 'profile', 0],
            ['/users/profile/manage', 'roster', 0],
            ['/users/profile/create', 'profile', 0],
            ['/users/profile/migrate/show', 'workflow', 0],
            ['/users/profile/delete', 'workflow', 0],
        ] as const;
        const router = createRouter({history: createMemoryHistory(), routes: [...frontendRoutes]});
        const rendered = new Set<string>();
        const request = vi.fn(() => { throw new Error('A skeleton must not read private feature data'); });
        vi.stubGlobal('fetch', request);
        try {
            for (const [path, variant, columns] of shapes) {
                const shape = router.resolve(path).meta.loadingSkeleton;
                expect(shape?.variant, path).toBe(variant);
                if (!shape) throw new Error('Missing declared loading shape: ' + path);

                // Complete route mappings remain explicit, while duplicate layout
                // inputs render only once. Native-fallback and loading-shell own
                // actual App SSR/adoption; this case owns LoadingSkeleton geometry.
                const key = JSON.stringify(shape);
                if (rendered.has(key)) continue;
                rendered.add(key);
                const wrapper = mountedSkeleton({...shape, page: true});
                expect(wrapper.attributes('data-loading-skeleton')).toBe(variant);
                expect(wrapper.attributes('data-skeleton-page')).toBe('true');
                expect(wrapper.findAll('[role="status"]')).toHaveLength(1);
                expect(wrapper.findAll('.frontend-skeleton-page-header')).toHaveLength(1);
                expect(wrapper.find('input,button,a,form,table,[role="button"],.badge').exists()).toBe(false);
                expect(wrapper.findAll('.frontend-skeleton-animated')).toHaveLength(1);
                if (columns) expect(wrapper.get('.frontend-skeleton-table-heading').element.children).toHaveLength(columns);
                if (variant === 'list-detail') {
                    const scoped = mountedSkeleton({...shape, page: false, rows: 4});
                    expect(scoped.findAll('[role="status"]')).toHaveLength(1);
                    expect(scoped.findAll('.frontend-skeleton-page-header')).toHaveLength(0);
                    expect(scoped.get('.frontend-skeleton-table-heading').element.children).toHaveLength(columns);
                    expect(scoped.findAll('.frontend-skeleton-table-row')).toHaveLength(4);
                    for (const row of scoped.findAll('.frontend-skeleton-table-row')) expect(row.element.children).toHaveLength(columns);
                    expect(scoped.get('.frontend-skeleton-table-grid').attributes('style')).toContain('--frontend-skeleton-columns: ' + columns);
                    expect(scoped.findAll('.frontend-skeleton-animated')).toHaveLength(1);
                    expect(scoped.find('input,button,a,form,table').exists()).toBe(false);
                }
                expect(wrapper.text()).not.toContain(card.title);
            }
            expect(request).not.toHaveBeenCalled();
        } finally {
            router.options.history.destroy();
        }
    });

    it('keeps the Event participant email breakpoint opt-in while other tables retain their columns', () => {
        const roster = mountedSkeleton({variant: 'table', rows: 3, columns: 5, hideColumnOnMobile: 2});
        expect(roster.get('.frontend-skeleton-table-grid').attributes('style')).toContain('--frontend-skeleton-mobile-columns: 4');
        for (const row of roster.findAll('.frontend-skeleton-table-heading,.frontend-skeleton-table-row')) {
            expect(row.element.children).toHaveLength(5);
            expect(row.findAll('.d-none.d-md-block')).toHaveLength(1);
            expect(row.element.children[1].classList.contains('d-none')).toBe(true);
        }
        const ordinary = mountedSkeleton({variant: 'table', columns: 5});
        expect(ordinary.find('.d-none').exists()).toBe(false);
        expect(ordinary.get('.frontend-skeleton-table-grid').attributes('style')).toContain('--frontend-skeleton-mobile-columns: 5');
    });

    it('shares creation fields while reserving the initial-items table for Packing', () => {
        const packing = mountedSkeleton({variant: 'packing-create'});
        const drivers = mountedSkeleton({variant: 'list-create'});
        expect(packing.findAll('.frontend-skeleton-field')).toHaveLength(4);
        expect(drivers.findAll('.frontend-skeleton-field')).toHaveLength(4);
        expect(packing.get('.frontend-skeleton-table-heading').element.children).toHaveLength(4);
        expect(drivers.find('.frontend-skeleton-table-grid').exists()).toBe(false);
        expect(packing.findAll('[role="status"]')).toHaveLength(1);
    });

    it('includes the independent recovery row only in the login composition', () => {
        const login = mountedSkeleton({variant: 'login', rows: 2});
        const register = mountedSkeleton({variant: 'identity', rows: 5});
        expect(login.get('.frontend-skeleton-recovery').findAll('.col-md-6')).toHaveLength(2);
        expect(register.find('.frontend-skeleton-recovery').exists()).toBe(false);
        expect(register.findAll('.frontend-skeleton-field')).toHaveLength(5);
        expect(login.findAll('[role="status"]')).toHaveLength(1);
    });

    it('matches the guest form width and profile submit width without implying controls', () => {
        const guest = mountedSkeleton({variant: 'guest', rows: 2});
        const profile = mountedSkeleton({variant: 'profile', rows: 1});
        expect(guest.findAll('.frontend-skeleton-field.col-md-8')).toHaveLength(2);
        expect(guest.find('.frontend-skeleton-form-footer-two-thirds').exists()).toBe(true);
        expect(profile.find('.frontend-skeleton-form-footer-full').exists()).toBe(true);
        expect(guest.find('input,button,a,form').exists()).toBe(false);
    });

    it('replaces a cold help placeholder without replacing the focused search draft', async () => {
        const pending = deferred<Response>();
        const {wrapper, context, request} = await mounted('/help', () => pending.promise);
        expect(request).toHaveBeenCalledOnce();
        expect(wrapper.find('[data-loading-skeleton="article"]').exists()).toBe(true);
        expect(wrapper.get('.col-lg-9').attributes('aria-busy')).toBe('false');
        expect(wrapper.find('.help-content').exists()).toBe(false);
        expect(wrapper.text()).not.toContain(context.messages.value.t('help.noMatches', {query: 'draft'}));
        const input = wrapper.get<HTMLInputElement>('#frontend-help-search');
        await input.setValue('Unsubmitted search draft');
        input.element.focus();

        pending.resolve(json(article()));
        await flushPromises();
        expect(wrapper.find('[data-loading-skeleton]').exists()).toBe(false);
        expect(wrapper.get('.help-content').text()).toContain('English article authority');
        expect(wrapper.get<HTMLInputElement>('#frontend-help-search').element).toBe(input.element);
        expect(input.element.value).toBe('Unsubmitted search draft');
        expect(document.activeElement).toBe(input.element);
    });

    it('keeps confirmed help and its draft visible during a failed background read', async () => {
        const confirmedAt = Date.UTC(2026, 9, 11, 6, 0, 0);
        const clock = vi.spyOn(Date, 'now').mockReturnValue(confirmedAt);
        const pending = deferred<Response>();
        const {wrapper, context} = await mounted('/help', () => pending.promise,
            {initialUrl: '/help', help: article()});
        const content = wrapper.get('.help-content').element;
        const input = wrapper.get<HTMLInputElement>('#frontend-help-search');
        await input.setValue('Retained draft');
        input.element.focus();
        const refresh = context.queryClient.refetchQueries({type: 'active'});
        await flushPromises();
        expect(wrapper.get('.help-content').element).toBe(content);
        expect(wrapper.find('[data-loading-skeleton]').exists()).toBe(false);
        expect(wrapper.get('.col-lg-9').attributes('aria-busy')).toBe('true');

        // The failed retry's clock cannot make retained article data look newer.
        clock.mockReturnValue(confirmedAt + 10_000);
        pending.resolve(json(problem, 400));
        await refresh;
        await flushPromises();
        expect(wrapper.get('.help-content').element).toBe(content);
        expect(wrapper.text()).toContain(context.messages.value.t('state.stale'));
        expect(wrapper.get('[data-last-successful-refresh] time').attributes('datetime'))
            .toBe('2026-10-11T06:00:00.000Z');
        expect(wrapper.find('[data-loading-skeleton]').exists()).toBe(false);
        expect(input.element.value).toBe('Retained draft');
        expect(document.activeElement).toBe(input.element);
    });

    it('isolates the article body while a different language is loading', async () => {
        const pending = deferred<Response>();
        const {wrapper, context, request} = await mounted('/help', () => pending.promise,
            {initialUrl: '/help', help: article()});
        const input = wrapper.get<HTMLInputElement>('#frontend-help-search');
        await input.setValue('Unsubmitted language-switch draft');
        context.locale.value = 'de';
        await flushPromises();
        expect(wrapper.text()).not.toContain('English article authority');
        expect(wrapper.find('[data-loading-skeleton="article"]').exists()).toBe(true);
        expect(wrapper.get('[data-loading-skeleton="article"] [role="status"]').text())
            .toBe(context.messages.value.t('common.loading'));
        expect((request.mock.calls[0][0] as Request).headers.get('X-Surveyor-Locale')).toBe('de');

        pending.resolve(json(article('de', 'Deutsche Artikelautorität')));
        await flushPromises();
        expect(wrapper.get('.help-content').text()).toContain('Deutsche Artikelautorität');
        expect(wrapper.text()).not.toContain('English article authority');
        expect(wrapper.find('[data-loading-skeleton]').exists()).toBe(false);
        expect(input.element.value).toBe('Unsubmitted language-switch draft');
    });

    it('renders ready overview regions independently and confirms empty membership only after its own read', async () => {
        const participant = deferred<Response>();
        const owner = deferred<Response>();
        let participantRead = participant.promise;

        /** Select independent owner/participant response lifetimes from the actual collection query, without implementing region readiness. */
        function readRegion(request: Request): Promise<Response> {
            const url = new URL(request.url);
            if (url.pathname === '/api/v1/overview/contributions') return Promise.resolve(json(emptyCommitments));
            return url.searchParams.get('collection') === 'owner' ? owner.promise : participantRead;
        }
        const {wrapper, context, request} = await mounted('/users/dashboard', readRegion);
        const ownerView = wrapper.get('[data-collection="owner"][data-region="main"]');
        const participantView = wrapper.get('[data-collection="participant"][data-region="main"]');
        const participantForm = participantView.get('form');
        const participantRefreshSelector = 'button[aria-controls="overview-participant"] + button[aria-label="Refresh"]';
        const participantRefresh = wrapper.get<HTMLButtonElement>(participantRefreshSelector);
        const input = participantView.get<HTMLInputElement>('input[type="search"]');
        input.element.focus();
        expect(request.mock.calls.filter(isOverviewRegionRead)).toHaveLength(2);
        expect(wrapper.findAll('[data-loading-skeleton="cards"]')).toHaveLength(2);
        expect(ownerView.attributes('aria-busy')).toBe('false');
        expect(participantView.attributes('aria-busy')).toBe('false');
        expect(wrapper.findAll('.accordion-button .badge').map(badge => badge.text())).toEqual(['…', '…']);
        expect(participantView.text()).not.toContain(context.messages.value.t('overview.emptyParticipant'));

        owner.resolve(json(region('owner', [card])));
        await flushPromises();
        expect(ownerView.text()).toContain(card.title);
        expect(ownerView.find('[data-loading-skeleton]').exists()).toBe(false);
        expect(participantView.find('[data-loading-skeleton="cards"]').exists()).toBe(true);
        expect(wrapper.findAll('.accordion-button .badge').map(badge => badge.text())).toEqual(['…', '1']);
        expect(participantView.get<HTMLInputElement>('input[type="search"]').element).toBe(input.element);
        expect(document.activeElement).toBe(input.element);

        participant.resolve(json(region('participant')));
        await flushPromises();
        expect(participantView.find('[data-loading-skeleton]').exists()).toBe(false);
        expect(participantView.text()).toContain(context.messages.value.t('overview.emptyParticipant'));
        expect(wrapper.findAll('.accordion-button .badge').map(badge => badge.text())).toEqual(['0', '1']);

        // Empty authority releases only untouched search/filter/count controls.
        // The same Refresh stays in the existing collection heading. Empty
        // membership adds neither a repeated visible title nor a control row.
        expect(participantView.get('form').element).toBe(participantForm.element);
        expect(wrapper.get(participantRefreshSelector).element).toBe(participantRefresh.element);
        expect(participantForm.findAll('button')).toHaveLength(0);
        expect(participantForm.classes()).not.toContain('mb-3');
        expect(participantForm.get('h3').classes()).toContain('visually-hidden');
        expect(participantRefresh.attributes('aria-label')).toBe(context.messages.value.t('common.refresh'));
        expect(participantRefresh.attributes('disabled')).toBeUndefined();
        expect(participantForm.find('input[type="search"],[aria-live="polite"]').exists()).toBe(false);
        expect(participantForm.text()).not.toContain(context.messages.value.t('overview.filter'));
        expect(input.element.isConnected).toBe(false);
        expect(ownerView.find('form').exists()).toBe(true);

        // The collection's actual existing read still discovers remote content,
        // and keeps the same focused control after the empty/populated change.
        participantRead = Promise.resolve(json(region('participant', [card])));
        participantRefresh.element.focus();
        await participantRefresh.trigger('click');
        await flushPromises();
        expect(participantView.text()).toContain(card.title);
        expect(participantView.find('input[type="search"]').exists()).toBe(true);
        expect(wrapper.get(participantRefreshSelector).element).toBe(participantRefresh.element);
        expect(document.activeElement).toBe(participantRefresh.element);
    });

    it('loads an explicitly opened hidden overview region before main-region counts arrive', async () => {
        const main = deferred<Response>();
        const hidden = deferred<Response>();

        /** Keep hidden/main response settlement independent so opening hidden content need not wait for unrelated main counts. */
        function readRegion(request: Request): Promise<Response> {
            const url = new URL(request.url);
            if (url.pathname === '/api/v1/overview/contributions') return Promise.resolve(json(emptyCommitments));
            return url.searchParams.get('region') === 'hidden' ? hidden.promise : main.promise;
        }
        const {wrapper, context, request} = await mounted('/users/dashboard?owner_hidden_open=1', readRegion);
        const hiddenView = wrapper.get('[data-collection="owner"][data-region="hidden"]');
        expect(request.mock.calls.filter(isOverviewRegionRead)).toHaveLength(3);
        expect(hiddenView.find('[data-loading-skeleton="cards"]').exists()).toBe(true);
        expect(wrapper.find('[data-collection="participant"][data-region="hidden"]').exists()).toBe(false);
        const emptyHidden = {...region('owner', [card]), region: 'hidden' as const, regionEntities: 0,
            matchingEntities: 0, totalCards: 0, items: []};

        hidden.resolve(json(emptyHidden));
        await flushPromises();
        expect(hiddenView.find('[data-loading-skeleton]').exists()).toBe(false);
        expect(hiddenView.text()).toContain(context.messages.value.t('overview.emptyHidden'));
        expect(wrapper.get('[data-collection="owner"][data-region="main"]')
            .find('[data-loading-skeleton="cards"]').exists()).toBe(true);
    });
});
