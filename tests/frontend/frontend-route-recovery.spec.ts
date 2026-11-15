// @vitest-environment happy-dom

/**
 * Exercises real route classification, SSR/bootstrap retirement and document-replacement recovery.
 * Controlled lazy failures and HTTP projections distinguish unavailable release chunks from ordinary bugs,
 * static denial from admitted dynamic content, and a new route/actor from an obsolete visit's outcome.
 * Mounted cases retain real initialization, query observers and update guards while replacing only delivery
 * and final reload. These client/SSR witnesses establish no server authorization or persisted Session behavior.
 */

import type {SessionViewContract} from '../../src/types/shared/ApiSchemas';
import type {TestValueFactory} from '../../src/types/tests/TestTypes';
import type {TestSessionProof} from '../../src/types/tests/TestIdentityTypes';

import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';
import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {createMemoryHistory, createRouter} from 'vue-router';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import {createFrontendApp, initializeFrontendApp} from '../../src/frontend/app/createApp';
import {render} from '../../src/frontend/app/entry-server';
import {frontendRoutes} from '../../src/frontend/routes';

const session: SessionViewContract & TestSessionProof = {kind: 'anonymous',
    deployment: {buildId: 'route-fixture', apiCompatibility},
    context: 'route-fixture-context', csrfToken: 'route-fixture-csrf', locale: 'en',
    activeProfile: null, profiles: [], loginUrl: '/users/login', logoutUrl: null,
    shell: {version: 'fixture', imprintUrl: '/imprint', privacyPolicyUrl: '/privacy',
        localLoginEnabled: true, oidcEnabled: false, oidcName: 'Provider'}};

// These checks measure the real route policy and recovery lifecycle, not cold
// test-runner SFC transformation. Prepare the actual graphs under the existing
// bounded setup convention; browser chunk-failure tests retain lazy HTTP delivery.
beforeAll(async function prepareRouteComponents(): Promise<void> {
    await Promise.all([
        import('../../src/frontend/features/help/HelpPage.vue'),
        import('../../src/frontend/features/packing/PackingEntry.vue'),
        import('../../src/frontend/features/packing/PackingCreatePage.vue'),
        import('../../src/frontend/features/event/EventEntry.vue'),
        import('../../src/frontend/features/activity/ActivityEntry.vue'),
        import('../../src/frontend/features/identity/ProfileWorkflowPage.vue'),
        import('../../src/frontend/features/overview/OverviewPage.vue'),
        import('../../src/frontend/features/common/LandingPage.vue'),
    ]);
}, 30_000);

const cleanups: Array<TestValueFactory<Promise<void>>> = [];

afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) await cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    sessionStorage.clear();
    document.body.innerHTML = '';
});

const firstList = '22222222-2222-4222-8222-222222222222';
const secondList = '33333333-3333-4333-8333-333333333333';
const firstPacking = `/packing/${firstList}`;

/**
 * Mount the real SSR tree, initialization, router, admission, validation and update coordinator.
 * initial selects direct denied bootstrap versus navigation from the landing page. Only HTTP and final reload
 * are substituted; component setup must actually retire the denial bootstrap. Return the mounted host, mutable
 * remote projection and real context/router, with asynchronous teardown registered before later case assertions.
 */
async function mountedDenial(initial: boolean) {
    const state = {denied: true, session};
    const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
    const request = vi.fn(readProjection);

    /**
     * Supply only Session, Packing entry and ordinary detail responses selected by the actual Request URL.
     * The first resource can change from denial to render while another stays admitted, and all replies carry
     * the controlled current actor header. Unexpected reads reject instead of silently receiving unrelated data.
     */
    async function readProjection(input: RequestInfo | URL): Promise<Response> {
        const path = new URL((input as Request).url).pathname;
        let value: unknown;
        if (path === '/api/v1/session') value = state.session;
        else if (path.endsWith('/entry')) {
            value = {entry: state.denied && path.includes(firstList)
                    ? {kind: 'denied', status: 404, messageKey: 'packing.notFound'} : {kind: 'render'}, guest: null};
        } else if (path.startsWith('/api/v1/packing-lists/')) {
            const id = path.includes(secondList) ? secondList : firstList;
            value = {entityType: 'packing', id, title: `Admitted ${id}`, description: null,
                headerUrl: null, headerVersion: null, orderToken: '"order"', currentEventId: null, currentEventUrl: null,
                archived: false, inheritedArchived: false,
                capabilities: {editTitle: false, editDescription: false, selfAssign: false, addItem: false,
                    reorder: false, manageSettings: false}, counters: {participants: 0, open: 0, empty: 0}, items: []};
        } else throw new Error(`Unexpected mounted-denial read: ${path}`);
        return new Response(JSON.stringify(value), {headers: {'Content-Type': 'application/json',
                'X-Surveyor-Context': state.session.context}});
    }

    const path = initial ? firstPacking : '/';
    const rendered = await render(path, {session, ...(initial ? {packingError: 'packing.notFound' as const} : {})});
    const host = document.createElement('div');
    host.innerHTML = rendered.html;
    document.body.append(host);
    window.history.replaceState({}, '', path);
    vi.stubGlobal('fetch', request);
    const application = createFrontendApp(JSON.parse(rendered.state), true);
    await application.router.isReady();
    const stop = await initializeFrontendApp(application, host);

    /**
     * Unmount the real component tree, stop initialization ownership and release the router history listeners.
     * Await cancellation of this context's remaining queries before the next fixture reuses the DOM;
     * no command is retried and no remote Session or resource state is restored here.
     */
    cleanups.push(async function disposeMountedDenial(): Promise<void> {
        application.app.unmount();
        stop();
        application.router.options.history.destroy();
        await application.context.queryClient.cancelQueries();
    });
    if (!initial) await application.router.push(firstPacking);
    await flushPromises();
    return {host, application, state, reload, request};
}

describe('retired route module recovery', () => {
    it.each([
        'error loading dynamically imported module: https://example.invalid/app/assets/HelpPage-old.js',
        'Failed to fetch dynamically imported module: https://example.invalid/app/assets/HelpPage-old.js',
        'Importing a module script failed.',
    ])('keeps the current route and its edit guard after %s', async message => {
        window.history.replaceState({}, '', '/help');
        const {router, context} = createFrontendApp({session}, true);
        const failure = new TypeError(message);
        router.addRoute({path: '/unavailable-fixture', component: () => Promise.reject(failure)});
        const editMayBeDiscarded = vi.fn(() => false);
        context.updates.registerGuard(editMayBeDiscarded);
        try {
            await router.push('/help');
            await expect(router.push('/unavailable-fixture')).rejects.toBe(failure);
            await Promise.resolve();
            expect(router.currentRoute.value.path).toBe('/help');
            expect(context.updates.available.value).toBe(true);
            expect(context.updates.requestReload()).toBe(false);

            // Help requires deliberate recovery even when clean. That explicit
            // action must still consult the retained editor's discard guard.
            expect(context.updates.requestRecoveryReload()).toBe(false);
            expect(editMayBeDiscarded).toHaveBeenCalled();
        } finally {
            router.options.history.destroy();
            context.start()();
        }
    });

    it('keeps ordinary route bugs visible without suggesting a release reload', async () => {
        window.history.replaceState({}, '', '/help');
        const {router, context} = createFrontendApp({session}, true);
        const failure = new TypeError('Cannot read properties of undefined');
        router.addRoute({path: '/broken-fixture', component: () => Promise.reject(failure)});
        try {
            await router.push('/help');
            await expect(router.push('/broken-fixture')).rejects.toBe(failure);
            expect(context.updates.available.value).toBe(false);
        } finally {
            router.options.history.destroy();
            context.start()();
        }
    });
});

describe('dynamic-content automatic document replacement', () => {
    const packing = '/packing/22222222-2222-4222-8222-222222222222';
    const families = ['packing', 'event', 'drivers', 'survey', 'activity'];
    const activity = `/activity/${firstList}`;
    const eventAdmin = `/event/${firstList}/admin`;

    const staticPaths = [

        // Creation/copy/guest visits remain deliberate recovery in every family,
        // even when their saved detail/admin counterpart is dynamic content.
        ...families.flatMap(family => [`/${family}/create`,
        `/${family}/${firstList}/duplicate`, `/${family}/${firstList}/guest`]),
        '/users/profile', '/users/profile/manage',
        '/users/profile/create', '/users/profile/migrate/request',
        '/users/profile/migrate/show', '/users/profile/delete', '/users/account/delete',
        '/users/login', '/users/register', '/users/oidc/login',
        '/users/forgot-password', '/users/reset-password/fixture-token',
        '/users/activate/fixture-token', `/guest/${firstList}/login/fixture-token`,
        '/guest/recovery', '/help', '/help/packing', '/',
        '/message', '/missing-page',
    ];
    const dynamicPaths = ['/users/dashboard', ...families.map(family => `/${family}/${firstList}`), eventAdmin];

    it('classifies every declared recovery URL through the actual route metadata without loading its component', () => {
        const router = createRouter({history: createMemoryHistory(), routes: [...frontendRoutes]});
        try {

            // Route resolution reads the production declarations without invoking
            // lazy factories. Keep the complete URL inventory here; the startup
            // cases below exercise the actual coordinator for each policy class.
            for (const path of staticPaths) expect(router.resolve(path).meta.dynamicContent, path).not.toBe(true);
            for (const path of dynamicPaths) expect(router.resolve(path).meta.dynamicContent, path).toBe(true);
        } finally {
            router.options.history.destroy();
        }
    });

    // Complete URL classification is checked above. One actual startup per
    // policy class protects coordinator adoption without remounting every page.
    it.each(['/help'])(
        'keeps static %s during startup and release changes while allowing deliberate recovery', async path => {
        window.history.replaceState({}, '', path);
        const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
        const application = createFrontendApp({session, initialUrl: path}, true);
        const {router, context} = application;
        try {

            // Dispatch before the first route commits: policy must already know
            // this URL without waiting for a feature to mount or register a guard.
            context.updates.chunkFailed();
            await Promise.resolve();
            expect(reload).not.toHaveBeenCalled();
            await router.isReady();
            context.updates.observe({...session.deployment, buildId: 'replacement'});
            await Promise.resolve();
            expect(context.updates.available.value).toBe(true);
            expect(reload).not.toHaveBeenCalled();
            expect(context.updates.requestRecoveryReload()).toBe(true);
            expect(reload).toHaveBeenCalledOnce();
        } finally {
            router.options.history.destroy();
            context.start()();
        }
    });

    it.each([packing])(
        'retains one guarded automatic startup recovery for dynamic %s', async path => {
            window.history.replaceState({}, '', path);
            const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
            const {router, context} = createFrontendApp({session, initialUrl: path}, true);
            try {
                context.updates.chunkFailed();
                await Promise.resolve();
                expect(reload).toHaveBeenCalledOnce();
                expect(context.updates.requestReload()).toBe(false);
                await router.isReady();
            } finally {
                router.options.history.destroy();
                context.start()();
            }
        });

    it('keeps an admitted static error document at an otherwise dynamic URL', async () => {
        window.history.replaceState({}, '', packing);
        const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
        const {router, context} = createFrontendApp({session, initialUrl: packing, packingError: 'packing.notFound'}, true);
        try {
            context.updates.chunkFailed();
            await Promise.resolve();
            await router.isReady();
            context.updates.observe({...session.deployment, buildId: 'replacement'});
            await Promise.resolve();
            expect(reload).not.toHaveBeenCalled();
            expect(context.updates.requestRecoveryReload()).toBe(true);
        } finally {
            router.options.history.destroy();
            context.start()();
        }
    });

    it('uses the committed cross-feature visit instead of retaining the initial dynamic classification', async () => {
        window.history.replaceState({}, '', activity);
        const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
        const {router, context} = createFrontendApp({session, initialUrl: activity}, true);
        try {
            await router.isReady();
            await router.push('/users/profile/migrate/request');
            context.updates.observe({...session.deployment, buildId: 'replacement'});
            await Promise.resolve();
            expect(reload).not.toHaveBeenCalled();
            await router.push('/help');
            expect(context.updates.requestReload()).toBe(false);

            // Another family's admitted dynamic destination can recover the
            // same release. Static visits did not consume its loop marker.
            await router.push(eventAdmin);
            expect(context.updates.requestReload()).toBe(true);
            expect(reload).toHaveBeenCalledOnce();
        } finally {
            router.options.history.destroy();
            context.start()();
        }
    });

    it('blocks automatic replacement while history points at a static target before route commitment', async () => {
        window.history.replaceState({}, '', packing);
        const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
        const {router, context} = createFrontendApp({session, initialUrl: packing}, true);
        try {
            await router.isReady();

            // Exercise the real history boundary independently of route commitment.
            // Back/Forward exposes this same address mismatch while asynchronous
            // admission or a lazy component is still pending. Reload would use
            // the static target's GET, rather than the visible source list's URL.
            const target = '/users/profile/migrate/request';
            router.options.history.replace(target);
            expect(router.currentRoute.value.path).toBe(packing);
            expect(router.options.history.location).toBe(target);
            context.updates.observe({...session.deployment, buildId: 'replacement'});
            await Promise.resolve();
            expect(reload).not.toHaveBeenCalled();
            expect(context.updates.requestReload()).toBe(false);

            await router.push(target);
            expect(context.updates.requestReload()).toBe(false);
            expect(context.updates.requestRecoveryReload()).toBe(true);
            expect(reload).toHaveBeenCalledOnce();
        } finally {
            router.options.history.destroy();
            context.start()();
        }
    });
});

describe('mounted static admission and automatic document replacement', () => {
    it.each([true, false])('preserves a readable denial after bootstrap retirement (initial=%s)', async initial => {
        const {host, application, reload} = await mountedDenial(initial);
        const {context, router} = application;
        expect(host.textContent).toContain(context.messages.value.t('packing.notFound'));
        expect(host.querySelector('[data-frontend-initial-loading]')).toBeNull();
        expect(context.initialDocumentFor(firstPacking)).toBeUndefined();
        expect(context.requiresClientInitialization(router.currentRoute.value)).toBe(false);

        context.updates.observe({...session.deployment, buildId: 'mounted-replacement'});
        await flushPromises();
        context.updates.chunkFailed();
        await flushPromises();
        expect(reload).not.toHaveBeenCalled();
        expect(context.updates.requestReload()).toBe(false);

        // Static classification limits automatic recovery only. Existing draft or
        // unresolved-command guards still protect a deliberate recovery attempt.
        const releaseGuard = context.updates.registerGuard(() => false);
        expect(context.updates.requestRecoveryReload()).toBe(false);
        releaseGuard();
        expect(context.updates.requestRecoveryReload()).toBe(true);
        expect(reload).toHaveBeenCalledOnce();
    });

    it('restores dynamic eligibility only after fresh mounted render admission', async () => {
        const {host, application, state, reload} = await mountedDenial(true);
        const {context, router} = application;
        context.updates.observe({...session.deployment, buildId: 'restored-replacement'});
        await flushPromises();
        expect(reload).not.toHaveBeenCalled();
        state.denied = false;
        await context.queryClient.refetchQueries({type: 'active'});
        await flushPromises();
        await vi.waitFor(() => expect(host.textContent).toContain(`Admitted ${firstList}`));
        expect(context.hasStaticPageOutcome(router.currentRoute.value)).toBe(false);
        expect(context.updates.requestReload()).toBe(true);
        expect(reload).toHaveBeenCalledOnce();
    });

    it('does not let one resource denial classify a later admitted resource', async () => {
        const {host, application, reload} = await mountedDenial(true);
        const {context, router} = application;
        await router.push(`/packing/${secondList}`);
        await flushPromises();
        await vi.waitFor(() => expect(host.textContent).toContain(`Admitted ${secondList}`));
        expect(host.textContent).not.toContain(context.messages.value.t('packing.notFound'));
        context.updates.observe({...session.deployment, buildId: 'next-resource-replacement'});
        await flushPromises();
        expect(reload).toHaveBeenCalledOnce();
    });

    it('retires the denied actor before admitting a replacement session at the same URL', async () => {
        const {host, application, state, reload} = await mountedDenial(true);
        const {context, router} = application;
        state.denied = false;
        state.session = {...session, context: 'replacement-actor-context'};
        context.invalidateIdentity();
        await context.refreshSession();
        await flushPromises();
        await vi.waitFor(() => expect(host.textContent).toContain(`Admitted ${firstList}`));
        expect(context.hasStaticPageOutcome(router.currentRoute.value)).toBe(false);
        context.updates.observe({...session.deployment, buildId: 'next-actor-replacement'});
        await flushPromises();
        expect(reload).toHaveBeenCalledOnce();
    });
});
