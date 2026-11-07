// @vitest-environment happy-dom
import type {TestValueFactory} from '../../src/types/TestTypes';
import type {DOMWrapper} from '@vue/test-utils';
import type {Component} from 'vue';
import type {components} from '../../src/types/api/v1';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {mount} from '@vue/test-utils';
import {flushFrontendPromises as flushPromises} from '../keywords/frontendUiKeywords';
import {createMemoryHistory, createRouter} from 'vue-router';
import {VueQueryPlugin} from '@tanstack/vue-query';
import I18NextVue from 'i18next-vue';
import {frontendRoutes} from '../../src/frontend/routes';
import {createFrontendContext, frontendContextKey} from '../../src/frontend/app/context';
import AppHeader from '../../src/frontend/components/AppHeader.vue';
import EntityHeader from '../../src/frontend/components/EntityHeader.vue';
import OverviewRegion from '../../src/frontend/features/overview/OverviewRegion.vue';
import EventSummary from '../../src/frontend/features/event/EventSummary.vue';
// Actual entry components are fixture inputs collected before behavior assertions.
// The production routes retain their lazy factories and must resolve to these owners.
import OverviewPage from '../../src/frontend/features/overview/OverviewPage.vue';
import PackingCreatePage from '../../src/frontend/features/packing/PackingCreatePage.vue';
import PackingEntry from '../../src/frontend/features/packing/PackingEntry.vue';
import EventCreatePage from '../../src/frontend/features/event/EventCreatePage.vue';
import EventEntry from '../../src/frontend/features/event/EventEntry.vue';
import DriversCreatePage from '../../src/frontend/features/drivers/DriversCreatePage.vue';
import DriversEntry from '../../src/frontend/features/drivers/DriversEntry.vue';
import SurveyCreatePage from '../../src/frontend/features/surveys/SurveyCreatePage.vue';
import SurveyEntry from '../../src/frontend/features/surveys/SurveyEntry.vue';
import ActivityCreatePage from '../../src/frontend/features/activity/ActivityCreatePage.vue';
import ActivityEntry from '../../src/frontend/features/activity/ActivityEntry.vue';
import ProfileAdministrationPage from '../../src/frontend/features/identity/ProfileAdministrationPage.vue';
import ProfileWorkflowPage from '../../src/frontend/features/identity/ProfileWorkflowPage.vue';
import {createFrontendEventSession, createFrontendEventView, frontendEventId} from '../factories/frontendEventFactory';

const session = createFrontendEventSession();
const resourceId = '22222222-2222-4222-8222-222222222222';
const familyCases = [
    {type: 'packing', header: 'packing-lists', createComponent: PackingCreatePage, detailComponent: PackingEntry},
    {type: 'event', header: 'events', createComponent: EventCreatePage, detailComponent: EventEntry},
    {type: 'drivers', header: 'drivers-lists', createComponent: DriversCreatePage, detailComponent: DriversEntry},
    {type: 'survey', header: 'surveys', createComponent: SurveyCreatePage, detailComponent: SurveyEntry},
    {type: 'activity', header: 'activity-plans', createComponent: ActivityCreatePage, detailComponent: ActivityEntry},
] as const;
const shellDestinations = [...familyCases.map(({type, createComponent}) => ({path: `/${type}/create`, component: createComponent})),
    {path: '/users/profile', component: ProfileAdministrationPage},
    {path: '/users/profile/manage', component: ProfileAdministrationPage},
    {path: '/users/account/delete', component: ProfileWorkflowPage}];
const cards: components['schemas']['OverviewCard'][] = familyCases.map(({type}) => ({
    id: resourceId, type, title: `Admitted ${type}`, description: null,
    url: `/${type}/${resourceId}`, headerUrl: null, headerVersion: 'header-version',
    eventContext: type === 'packing' || type === 'drivers' || type === 'activity'
        ? {title: 'Admitted parent', url: `/event/${frontendEventId}`} : null,
    children: null, archived: false, inheritedArchived: false, visibility: 'default', overviewHidden: false,
    capabilities: {archive: false, restore: false, duplicate: true, remove: false},
}));
const region: components['schemas']['OverviewRegion'] = {collection: 'owner', region: 'main', q: '',
    type: 'all', availableTypes: familyCases.map(value => value.type), page: 1, childPage: 1, eventId: null,
    pageSize: 12, totalEntities: 5, hiddenEntities: 0, regionEntities: 5, matchingEntities: 5,
    totalCards: 5, totalChildren: 0, hasPrevious: false, hasNext: false, parent: null, items: cards};
const cleanups: Array<TestValueFactory<Promise<void>>> = [];

afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) await cleanup();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
});

/** Mount a real link consumer against the production route declarations. This
 * client-layer fixture supplies only HTTP; it neither substitutes destination
 * modules nor claims their integrated server admission/persistence behavior. */
async function visit(component: Component, props: Record<string, unknown> = {}, path = '/users/dashboard') {
    const requests: Request[] = [];
    const send = vi.fn(async function serveAdmittedProjection(input: RequestInfo | URL): Promise<Response> {
        const request = input as Request;
        requests.push(request);
        const target = new URL(request.url);
        // Mixed cards select their real feature image adapters. The test replaces
        // binary delivery only, keeping each adapter's actor/version lifecycle.
        if (target.pathname.endsWith('/header')) return new Response(new Blob(['image'], {type: 'image/png'}), {
            headers: {'Content-Type': 'image/png', 'X-Surveyor-Context': session.context},
        });
        if (target.pathname === '/api/v1/overview') return new Response(JSON.stringify(region), {
            headers: {'Content-Type': 'application/json', 'X-Surveyor-Context': session.context},
        });
        throw new Error(`Unexpected navigation-fixture request: ${request.method} ${target.pathname}`);
    });
    const context = createFrontendContext({session, initialUrl: path}, true, send);
    context.hydrated.value = true;
    context.visible.value = true;
    const router = createRouter({history: createMemoryHistory(), routes: [...frontendRoutes]});
    await router.push(path);
    expect(router.currentRoute.value.matched.at(-1)?.components?.default).toBe(OverviewPage);
    const push = vi.spyOn(router, 'push');
    const navigationErrors: unknown[] = [];
    const removeErrorObserver = router.onError(error => navigationErrors.push(error));
    const wrapper = mount(component, {props, attachTo: document.body, global: {
            plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}], [I18NextVue, {i18next: context.i18next}]],
            provide: {[frontendContextKey as symbol]: context},
        }});
    await flushPromises();

    // The host remains mounted to exercise its outgoing links independently of
    // target rendering. Application E2E owns that full destination workflow.
    cleanups.push(async function retireNavigationFixture(): Promise<void> {
        wrapper.unmount();
        await context.queryClient.cancelQueries();
        context.queryClient.clear();
        removeErrorObserver();
        router.options.history.destroy();
    });

    /** Observe the original navigation initiated by a real RouterLink. A DOM
     * trigger settles Vue's tick before lazy route modules necessarily arrive. */
    async function followLink(link: Pick<DOMWrapper<Element>, 'trigger'>, destination: string): Promise<void> {
        const previousCalls = push.mock.calls.length;
        await link.trigger('click');

        // Keep the real router and lazy modules, but await their actual outcome
        // instead of polling the old route while component delivery is pending.
        expect(push.mock.calls.slice(previousCalls)).toEqual([[destination]]);
        const navigation = push.mock.results[previousCalls];
        expect(navigation.type).toBe('return');
        await expect(navigation.value).resolves.toBeUndefined();
        expect(navigationErrors).toEqual([]);
        expect(router.currentRoute.value.path).toBe(destination);
    }

    return {wrapper, router, context, requests, followLink};
}

describe('cross-application production navigation', {timeout: 30_000}, () => {
    it('connects every shell creation and account administration link to its real route module', async () => {
        const {wrapper, router, requests, followLink} = await visit(AppHeader);
        const origin = document.documentElement;
        for (const {path: destination, component} of shellDestinations) {
            const link = wrapper.get(`a[href="${destination}"]`);
            await followLink(link, destination);
            // A catch-all also accepts a URL, but supplies no working journey.
            // Confirm the ordinary click resolved a feature module, not that fallback.
            expect(router.currentRoute.value.matched.at(-1)?.path).toBe(destination);
            expect(router.currentRoute.value.matched.at(-1)?.components?.default).toBe(component);
            expect(document.documentElement).toBe(origin);
            await router.push('/users/dashboard');
        }
        expect(requests).toEqual([]);
    });

    it('uses the real mixed-family card caller for every detail, duplicate and authorized header', async () => {
        vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:authorized-card');
        vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
        const {wrapper, router, requests, followLink} = await visit(OverviewRegion, {collection: 'owner', region: 'main'});
        await vi.waitFor(() => expect(wrapper.findAll('article.card')).toHaveLength(5));

        for (const {type, header, createComponent, detailComponent} of familyCases) {
            const card = wrapper.get(`article[data-type="${type}"]`);
            const detail = `/${type}/${resourceId}`;
            await vi.waitFor(() => expect(requests.some(request => new URL(request.url).pathname
                === `/api/v1/${header}/${resourceId}/header`)).toBe(true));
            expect(card.get('img').attributes('src')).toBe('blob:authorized-card');

            await followLink(card.get(`a.card-body[href="${detail}"]`), detail);
            expect(router.currentRoute.value.matched.at(-1)?.path).toBe(
                `/${type}/:${type === 'event' ? 'eventId' : type === 'survey' ? 'surveyId' : type === 'activity' ? 'planId' : 'listId'}`);
            expect(router.currentRoute.value.matched.at(-1)?.components?.default).toBe(detailComponent);

            await router.push('/users/dashboard');
            await followLink(card.get(`a[href="${detail}/duplicate"]`), detail + '/duplicate');
            expect(router.currentRoute.value.matched.at(-1)?.path).toContain('/duplicate');
            expect(router.currentRoute.value.matched.at(-1)?.components?.default).toBe(createComponent);
            await router.push('/users/dashboard');
        }
        // Link clicks perform no document form submission or feature command.
        expect(requests.every(request => request.method === 'GET')).toBe(true);
    });

    it('keeps admitted parent links navigable from every child card and the responsive header', async () => {
        vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:authorized-card');
        vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
        const parent = `/event/${frontendEventId}`;
        const overview = await visit(OverviewRegion, {collection: 'owner', region: 'main'});
        await vi.waitFor(() => expect(overview.wrapper.findAll('article.card')).toHaveLength(5));
        for (const type of ['packing', 'drivers', 'activity']) {
            const link = overview.wrapper.get(`article[data-type="${type}"] a[href="${parent}"]`);
            const modified = new MouseEvent('click', {bubbles: true, cancelable: true, ctrlKey: true});
            link.element.dispatchEvent(modified);
            await flushPromises();
            expect(modified.defaultPrevented).toBe(false);
            expect(overview.router.currentRoute.value.path).toBe('/users/dashboard');
            await overview.followLink(link, parent);
            expect(overview.router.currentRoute.value.matched.at(-1)?.components?.default).toBe(EventEntry);
            await overview.router.push('/users/dashboard');
        }

        const readImage = vi.fn();
        const header = await visit(EntityHeader, {resourceId, title: 'Child title', icon: 'bi-bag',
            imageVersion: null, imageQueryKey: ['child-header'], readImage, parentUrl: parent});
        const links = header.wrapper.findAll(`a[href="${parent}"]`);
        expect(links).toHaveLength(1);
        for (const link of links) {
            await header.followLink(link, parent);
            expect(header.router.currentRoute.value.matched.at(-1)?.path).toBe('/event/:eventId');
            expect(header.router.currentRoute.value.matched.at(-1)?.components?.default).toBe(EventEntry);
            await header.router.push('/users/dashboard');
        }
        expect(readImage).not.toHaveBeenCalled();
    });

    it('uses the shared Event summary to enter and leave the admitted organizer page', async () => {
        const view = createFrontendEventView();
        view.capabilities.admin = true;
        const {wrapper, router, requests, followLink} = await visit(EventSummary, {event: view});
        await followLink(wrapper.get('a'), `/event/${view.id}/admin`);
        expect(router.currentRoute.value.matched.at(-1)?.path).toBe('/event/:eventId/admin');
        expect(router.currentRoute.value.matched.at(-1)?.components?.default).toBe(EventEntry);
        await wrapper.setProps({admin: true});
        await followLink(wrapper.get('a'), `/event/${view.id}`);
        expect(router.currentRoute.value.matched.at(-1)?.path).toBe('/event/:eventId');
        expect(router.currentRoute.value.matched.at(-1)?.components?.default).toBe(EventEntry);
        expect(requests).toEqual([]);
    });
});
