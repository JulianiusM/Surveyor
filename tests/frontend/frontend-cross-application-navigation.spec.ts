// @vitest-environment happy-dom

/**
 * Exercises actual shell, mixed-family overview, entity-header and Event-summary link consumers against production
 * route declarations.
 * Controlled GET delivery supplies admitted cards and binary image bytes while real feature adapters retain
 * actor/version lifetimes.
 * The mounted host observes RouterLink destination dispatch without rendering every target; one separate control
 * resolves a real lazy creation module. Cases protect parent links and modified native clicks without claiming
 * integrated server admission or persistence.
 */


import type {OverviewCardContract, OverviewRegionContract} from '../../src/types/shared/ApiSchemas';
import type {TestValueFactory} from '../../src/types/tests/TestTypes';
import type {DOMWrapper} from '@vue/test-utils';
import type {Component} from 'vue';

import {afterEach, describe, expect, it, vi} from 'vitest';
import {mount} from '@vue/test-utils';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import {createMemoryHistory, createRouter} from 'vue-router';
import {VueQueryPlugin} from '@tanstack/vue-query';
import I18NextVue from 'i18next-vue';
import {frontendRoutes} from '../../src/frontend/routes';
import {createFrontendContext, frontendContextKey} from '../../src/frontend/app/context';
import AppHeader from '../../src/frontend/components/shell/AppHeader.vue';
import EntityHeader from '../../src/frontend/components/entity/EntityHeader.vue';
import OverviewRegion from '../../src/frontend/features/overview/OverviewRegion.vue';
import EventSummary from '../../src/frontend/features/event/reading/EventSummary.vue';
import {createFrontendEventSession, createFrontendEventView, frontendEventId} from '../factories/frontendEventFactory';

const session = createFrontendEventSession();
const resourceId = '22222222-2222-4222-8222-222222222222';
const familyCases = [
    {type: 'packing', header: 'packing-lists'},
    {type: 'event', header: 'events'},
    {type: 'drivers', header: 'drivers-lists'},
    {type: 'survey', header: 'surveys'},
    {type: 'activity', header: 'activity-plans'},
] as const;
const shellDestinations = [...familyCases.map(({type}) => `/${type}/create`),
    '/users/profile', '/users/profile/manage', '/users/account/delete'];
const cards: OverviewCardContract[] = familyCases.map(({type}) => ({
    id: resourceId, type, title: `Admitted ${type}`, description: null,
    url: `/${type}/${resourceId}`, headerUrl: null, headerVersion: 'header-version',
    eventContext: type === 'packing' || type === 'drivers' || type === 'activity'
        ? {title: 'Admitted parent', url: `/event/${frontendEventId}`} : null,
    children: null, archived: false, inheritedArchived: false, visibility: 'default', overviewHidden: false,
    capabilities: {archive: false, restore: false, duplicate: true, remove: false},
}));
const region: OverviewRegionContract = {collection: 'owner', region: 'main', q: '',
    type: 'all', availableTypes: familyCases.map(value => value.type), page: 1, childPage: 1, eventId: null,
    pageSize: 12, totalEntities: 5, hiddenEntities: 0, regionEntities: 5, matchingEntities: 5,
    totalCards: 5, totalChildren: 0, hasPrevious: false, hasNext: false, parent: null, items: cards};
const cleanups: Array<TestValueFactory<Promise<void>>> = [];

afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) await cleanup();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
});

/**
 * Mount the selected real link consumer with production route declarations and an admitted application context.
 * Supply only controlled overview/header GET delivery, observe router.push while keeping the outgoing host mounted,
 * and retain a bound real navigate control for lazy-route adoption.
 * Return actual wrapper/router/request evidence and register cancellation/unmount/history cleanup; destination
 * rendering and server admission remain outside this fixture.
 */
async function visit(component: Component, props: Record<string, unknown> = {}, path = '/users/dashboard') {

    // Observe only the outgoing GET boundaries required by these link consumers.
    const requests: Request[] = [];
    const send = vi.fn(

        /**
         * Record the actual client request and supply this fixture's controlled overview JSON or header-image bytes.
         * Preserve the admitted context header and reject any unexpected endpoint instead of silently supplying a default
         * response.
         * Real link consumers retain their actor/version lifecycle; this delivery seam neither decides server authority
         * nor commits navigation.
         */
        async function serveAdmittedProjection(input: RequestInfo | URL): Promise<Response> {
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

    // Resolve the genuine source visit with a private admitted application and
    // memory history before instrumenting later outgoing link dispatch.
    const context = createFrontendContext({session, initialUrl: path}, true, send);
    context.hydrated.value = true;
    context.visible.value = true;
    const router = createRouter({history: createMemoryHistory(), routes: [...frontendRoutes]});
    await router.push(path);
    expect(router.currentRoute.value.matched.at(-1)?.path).toBe('/users/dashboard');
    const navigate = router.push.bind(router);

    // The mounted host has no RouterView: these assertions own the real link's
    // destination and the production route declaration, not destination rendering.
    // Observe dispatch without importing every unused target graph. One separate
    // control below still resolves an actual lazy factory through this router.
    const push = vi.spyOn(router, 'push').mockResolvedValue(undefined);
    const wrapper = mount(component, {props, attachTo: document.body, global: {
            plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}], [I18NextVue, {i18next: context.i18next}]],
            provide: {[frontendContextKey as symbol]: context},
        }});
    await flushPromises();

    // The host remains mounted to exercise its outgoing links independently of
    // target rendering. Application E2E owns that full destination workflow.
    cleanups.push(

        /**
         * Unmount the real link consumer before awaiting cancellation of its owned query work.
         * Clear the query client and destroy this memory router's history after cancellation settles.
         * The cleanup changes no server state and cannot roll back a dispatched feature operation.
         */
        async function retireNavigationFixture(): Promise<void> {
            wrapper.unmount();
            await context.queryClient.cancelQueries();
            context.queryClient.clear();
            router.options.history.destroy();
        });

    /**
     * Trigger an ordinary click on the supplied actual link wrapper and inspect only newly observed router.push calls.
     * Require one exact requested destination and a declared matched component without loading an unrendered target
     * graph.
     * The separate real navigate control covers actual lazy delivery; this helper supplies no replacement route or
     * destination view.
     */
    async function followLink(link: Pick<DOMWrapper<Element>, 'trigger'>, destination: string): Promise<void> {
        const previousCalls = push.mock.calls.length;
        await link.trigger('click');

        expect(push.mock.calls.slice(previousCalls)).toEqual([[destination]]);
        expect(router.resolve(destination).matched.at(-1)?.components?.default).toBeDefined();
    }

    return {wrapper, router, context, requests, followLink, navigate};
}

describe('cross-application production navigation', {timeout: 30_000}, () => {
    it('binds every shell creation and account link and resolves one actual lazy route module', async () => {
        const {wrapper, router, requests, followLink, navigate} = await visit(AppHeader);
        const origin = document.documentElement;
        for (const destination of shellDestinations) {
            const link = wrapper.get(`a[href="${destination}"]`);
            await followLink(link, destination);

            // A catch-all also accepts a URL, but supplies no working journey.
            // Confirm the ordinary click resolved a feature module, not that fallback.
            expect(router.resolve(destination).matched.at(-1)?.path).toBe(destination);
            expect(document.documentElement).toBe(origin);
        }
        await expect(navigate('/packing/create')).resolves.toBeUndefined();
        const actualCreation = await import('../../src/frontend/features/packing/PackingCreatePage.vue');
        expect(router.currentRoute.value.matched.at(-1)?.components?.default).toBe(actualCreation.default);
        expect(requests).toEqual([]);
    });

    it('uses the real mixed-family card caller for every detail, duplicate and authorized header', async () => {
        vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:authorized-card');
        vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
        const {wrapper, router, requests, followLink} = await visit(OverviewRegion, {collection: 'owner', region: 'main'});
        await vi.waitFor(() => expect(wrapper.findAll('article.card')).toHaveLength(5));

        for (const {type, header} of familyCases) {
            const card = wrapper.get(`article[data-type="${type}"]`);
            const detail = `/${type}/${resourceId}`;
            await vi.waitFor(() => expect(requests.some(request => new URL(request.url).pathname
                === `/api/v1/${header}/${resourceId}/header`)).toBe(true));
            expect(card.get('img').attributes('src')).toBe('blob:authorized-card');

            await followLink(card.get(`a.card-body[href="${detail}"]`), detail);
            expect(router.resolve(detail).matched.at(-1)?.path).toBe(
                `/${type}/:${type === 'event' ? 'eventId' : type === 'survey' ? 'surveyId' : type === 'activity' ? 'planId' : 'listId'}`);
            await followLink(card.get(`a[href="${detail}/duplicate"]`), detail + '/duplicate');
            expect(router.resolve(detail + '/duplicate').matched.at(-1)?.path).toContain('/duplicate');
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
            expect(overview.router.resolve(parent).matched.at(-1)?.path).toBe('/event/:eventId');
        }

        const readImage = vi.fn();
        const header = await visit(EntityHeader, {resourceId, title: 'Child title', icon: 'bi-bag',
            imageVersion: null, imageQueryKey: ['child-header'], readImage, parentUrl: parent});
        const links = header.wrapper.findAll(`a[href="${parent}"]`);
        expect(links).toHaveLength(1);
        for (const link of links) {
            await header.followLink(link, parent);
            expect(header.router.resolve(parent).matched.at(-1)?.path).toBe('/event/:eventId');
        }
        expect(readImage).not.toHaveBeenCalled();
    });

    it('uses the shared Event summary to enter and leave the admitted organizer page', async () => {
        const view = createFrontendEventView();
        view.capabilities.admin = true;
        const {wrapper, router, requests, followLink} = await visit(EventSummary, {event: view});
        await followLink(wrapper.get('a'), `/event/${view.id}/admin`);
        expect(router.resolve(`/event/${view.id}/admin`).matched.at(-1)?.path).toBe('/event/:eventId/admin');
        await wrapper.setProps({admin: true});
        await followLink(wrapper.get('a'), `/event/${view.id}`);
        expect(router.resolve(`/event/${view.id}`).matched.at(-1)?.path).toBe('/event/:eventId');
        expect(requests).toEqual([]);
    });
});
