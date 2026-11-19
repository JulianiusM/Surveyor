
import type {PageEntryOutcomeContract, SessionViewContract} from '../../src/types/shared/ApiSchemas';
import {deferredResponse} from '../support/frontendAsync';

// @vitest-environment happy-dom

/**
 * Exercises shared route-readiness, pending navigation and confirmed-delivery lifetimes with real router/query owners.
 * Controlled lazy modules and Session replies distinguish obsolete visits, actor/locale retirement, read cooldowns
 * and receipt recovery without repeating a confirmed command. Thin mounted hosts exercise composable ownership;
 * full feature admission and shell rendering remain separate witnesses. Cache cases observe real subscriptions
 * and snapshot leases rather than replacing their state machine, with no server or database authorization claim.
 */

import type {TestValueCallback, TestValueFactory, TestValueConsumer, TestVoidCallback} from '../../src/types/tests/TestTypes';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import {computed, defineComponent, ref} from 'vue';
import {createMemoryHistory, createRouter} from 'vue-router';
import {createPageReadiness, observePageNavigation} from '../../src/frontend/composables/navigation/pageNavigation';

import type {FrontendPageEntryFreshEntryVisitReadEntry} from '../../src/types/tests/TestFrontendTypes';

import type {TestSessionProof} from '../../src/types/tests/TestIdentityTypes';
import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';
import {mount} from '@vue/test-utils';
import {QueryClient, QueryObserver, VueQueryPlugin} from '@tanstack/vue-query';
import I18NextVue from 'i18next-vue';
import {createFrontendContext, observeInitialDocument, frontendContextKey} from '../../src/frontend/app/context';
import EventEntry from '../../src/frontend/features/event/EventEntry.vue';
import {overviewKeys} from '../../src/frontend/app/queries/queryKeys';
import {useQueryInvalidation, useQuerySnapshotRetention} from '../../src/frontend/app/queries/queryCache';
import {
    completePageEntry, navigatePageEntry, useConfirmedNavigation, usePageEntry,
} from '../../src/frontend/composables/navigation/pageEntry';

const page = defineComponent({template: '<p>Admitted page</p>'});

describe('shared pending page navigation', () => {
    it('waits for the mounted current render and reads its existing readiness directly', async () => {
        const router = createRouter({history: createMemoryHistory(), routes: [{path: '/', component: page}]});
        await router.push('/');
        const readiness = createPageReadiness(router);
        const readable = ref(false);
        const release = readiness.register({destination: computed(() => router.currentRoute.value.fullPath), ready: readable});
        const completed = vi.fn();
        const pending = readiness.wait(router.currentRoute.value).then(completed);
        try {
            await flushPromises();
            expect(completed).not.toHaveBeenCalled();
            readable.value = true;
            await pending;
            expect(completed).toHaveBeenCalledExactlyOnceWith(true);
            expect(await readiness.wait(router.currentRoute.value)).toBe(true);
        } finally { release(); readiness.dispose(); router.options.history.destroy(); }
    });

    it('cancels an older visit and an application retirement without inheriting its scroll intent', async () => {
        const router = createRouter({history: createMemoryHistory(), routes: [
                {path: '/', component: page}, {path: '/other', component: page},
            ]});
        await router.push('/');
        const readiness = createPageReadiness(router);
        try {
            const pending = readiness.wait(router.currentRoute.value);
            await router.push('/other');
            expect(await pending).toBe(false);
            const retired = readiness.wait(router.currentRoute.value);
            readiness.dispose();
            expect(await retired).toBe(false);
            expect(await readiness.wait(router.currentRoute.value)).toBe(false);
        } finally { readiness.dispose(); router.options.history.destroy(); }
    });

    it('releases an unready render on unmount even while its route remains current', async () => {
        const router = createRouter({history: createMemoryHistory(), routes: [{path: '/', component: page}]});
        await router.push('/');
        const readiness = createPageReadiness(router);
        const release = readiness.register({destination: computed(() => router.currentRoute.value.fullPath), ready: ref(false)});
        try {
            const pending = readiness.wait(router.currentRoute.value);
            release();
            expect(await pending).toBe(false);
        } finally { readiness.dispose(); router.options.history.destroy(); }
    });

    it('does not let a retiring page unregister its replacement render', async () => {
        const router = createRouter({history: createMemoryHistory(), routes: [{path: '/', component: page}]});
        await router.push('/');
        const readiness = createPageReadiness(router);
        const destination = computed(() => router.currentRoute.value.fullPath);
        const releaseOld = readiness.register({destination, ready: ref(false)});
        const releaseCurrent = readiness.register({destination, ready: ref(true)});
        try {
            releaseOld();
            expect(await readiness.wait(router.currentRoute.value)).toBe(true);
        } finally { releaseCurrent(); readiness.dispose(); router.options.history.destroy(); }
    });

    it('keeps a newer lazy destination pending when an older import is cancelled', async () => {
        let finishFirst!: TestValueConsumer<typeof page>;
        let finishSecond!: TestValueConsumer<typeof page>;
        const firstModule = new Promise<typeof page>(resolve => { finishFirst = resolve; });
        const secondModule = new Promise<typeof page>(resolve => { finishSecond = resolve; });
        const router = createRouter({history: createMemoryHistory(), routes: [
                {path: '/', component: page},
                {path: '/first', component: () => firstModule},
                {path: '/second', component: () => secondModule},
            ]});
        await router.push('/');
        const finished = vi.fn();
        const navigation = observePageNavigation(router, {finished});
        try {
            const first = router.push('/first');
            await flushPromises();
            const second = router.push('/second');
            await flushPromises();
            expect(navigation.destination.value?.path).toBe('/second');

            // The abandoned import settles while its replacement is still loading.
            // Its settlement must not reopen reads or remove the replacement indicator.
            finishFirst(page);
            await first;
            expect(navigation.pending()).toBe(true);
            expect(navigation.destination.value?.path).toBe('/second');

            finishSecond(page);
            await second;
            expect(navigation.pending()).toBe(false);
            expect(router.currentRoute.value.path).toBe('/second');
            expect(finished).toHaveBeenCalledTimes(2);
        } finally { navigation.dispose(); router.options.history.destroy(); }
    });

    it.each([
        {target: '/?q=next', all: true, document: true, path: false},
        {target: '/#section', all: true, document: false, path: false},
        {target: '/other', all: true, document: true, path: true},
    ])('retains caller-specific URL boundaries for $target', async expected => {
        const router = createRouter({history: createMemoryHistory(), routes: [
                {path: '/', component: page}, {path: '/other', component: page},
            ]});
        await router.push('/');
        const all = observePageNavigation(router, {scope: 'all'});
        const document = observePageNavigation(router);
        const path = observePageNavigation(router, {scope: 'path'});
        let release!: TestVoidCallback;
        const stopDelivery = router.beforeResolve(() => new Promise<void>(resolve => { release = resolve; }));
        try {
            const transition = router.push(expected.target);
            await flushPromises();
            expect(all.pending()).toBe(expected.all);
            expect(document.pending()).toBe(expected.document);
            expect(path.pending()).toBe(expected.path);
            release();
            await transition;
            expect(all.pending() || document.pending() || path.pending()).toBe(false);
        } finally {
            all.dispose(); document.dispose(); path.dispose(); stopDelivery();
            router.options.history.destroy();
        }
    });

    it('retires failed delivery and releases its callbacks when the owner is disposed', async () => {
        const failure = new Error('Fixture route module is unavailable.');
        const router = createRouter({history: createMemoryHistory(), routes: [
                {path: '/', component: page}, {path: '/other', component: page},
                {path: '/broken', component: () => Promise.reject(failure)},
            ]});
        await router.push('/');
        const started = vi.fn();
        const finished = vi.fn();
        const navigation = observePageNavigation(router, {started, finished});
        try {
            await expect(router.push('/broken')).rejects.toBe(failure);
            expect(navigation.pending()).toBe(false);
            expect(router.currentRoute.value.path).toBe('/');
            expect(finished).toHaveBeenCalledOnce();
            navigation.dispose();
            await router.push('/other');
            expect(started).toHaveBeenCalledOnce();
            expect(finished).toHaveBeenCalledOnce();
        } finally { navigation.dispose(); router.options.history.destroy(); }
    });
});

const firstId = '11111111-1111-4111-8111-111111111111';
const session: SessionViewContract & TestSessionProof = {
    kind: 'anonymous', deployment: {buildId: 'fixture', apiCompatibility},
    context: 'page-entry-context-1234567890', csrfToken: 'page-entry-csrf-1234567890', locale: 'en',
    activeProfile: null, profiles: [], loginUrl: '/users/login', logoutUrl: null,
    shell: {version: 'fixture', imprintUrl: '/imprint', privacyPolicyUrl: '/privacy', localLoginEnabled: true,
        oidcEnabled: false, oidcName: 'Provider'},
};
const cleanups: Array<TestValueFactory<Promise<void>>> = [];
afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) await cleanup();
    vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = '';
});

/** Deliver controlled data/status with this fixture's actor header while the actual transport validates and classifies it. */
function json(value: unknown, status = 200): Response {
    return new Response(JSON.stringify(value), {status, headers: {'Content-Type': 'application/json',
        'X-Surveyor-Context': session.context!}});
}

/**
 * Mount a thin persistent confirmed-navigation host with a real context, memory router and query/localization plugins.
 * handler controls HTTP only; return the actual wrapper/context/router and request observer. Register unmount,
 * initial-document release, query cancellation/clear, update disposal and history cleanup before case assertions.
 * This host exercises public composable ownership, without claiming full feature admission or shell presentation.
 */
async function mountedPageEntry(path: string, handler: TestValueCallback<Request, Promise<Response>>, initial: SessionViewContract = session) {
    const request = vi.fn((input: RequestInfo | URL) => handler(input as Request));
    const context = createFrontendContext({session: initial}, true, request);
    context.hydrated.value = true;
    context.visible.value = true;
    const Destination = defineComponent({template: '<p>Admitted destination</p>'});
    const router = createRouter({history: createMemoryHistory(), routes: [
        {path: '/:pathMatch(.*)*', component: Destination},
        {path: '/', component: Destination}, {path: '/help', component: Destination},
    ]});
    await router.push(path);
    await router.isReady();
    const stopInitialDocument = observeInitialDocument(context, router);
    const wrapper = mount(defineComponent({

        // The real shell Header retains this application owner across route
        // changes. Keep that actual lifetime without importing the App graph.
        setup() { useConfirmedNavigation(); return {}; },
        template: '<RouterView />',
    }), {attachTo: document.body, global: {
        plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}], [I18NextVue, {i18next: context.i18next}]],
        provide: {[frontendContextKey as symbol]: context},
    }});

    /** Release the mounted/initial-document owners before awaiting query cancellation, then dispose update and history lifetimes. */
    cleanups.push(async () => {
        wrapper.unmount(); stopInitialDocument();
        await context.queryClient.cancelQueries(); context.queryClient.clear();
        context.updates.dispose(); router.options.history.destroy();
    });
    await flushPromises();
    return {wrapper, context, router, request};
}

/**
 * Establish one actual confirmed-navigation owner on a controlled route using the supplied external read.
 * Return its completion/origin and a local visibility control so cases can retire that owner while the persistent host survives.
 * No command result, retry or deadline is manufactured by the fixture.
 */
async function confirmedReadVisit(read: TestValueCallback<Request, Promise<Response>>) {
    const visit = await mountedPageEntry('/', read);
    let completion!: ReturnType<typeof useConfirmedNavigation>;
    const showOwner = ref(true);
    const ConfirmedOwner = defineComponent({template: '<p>Confirmed command</p>',

        /** Capture this real mounted owner's confirmed receipt/recovery state for the surrounding case. */
        setup() {
            completion = useConfirmedNavigation(); return {};
        }});
    const ConfirmedHost = defineComponent({components: {ConfirmedOwner},
        template: '<div><ConfirmedOwner v-if="showOwner" /></div>',

        /** Expose only local owner visibility; Vue and the production composable perform actual retirement. */
        setup() { return {showOwner}; }});
    visit.router.addRoute({path: '/confirmed-read-fixture', component: ConfirmedHost});
    await visit.router.push('/confirmed-read-fixture'); await flushPromises(); visit.request.mockClear();
    return {...visit, completion, showOwner, origin: visit.router.currentRoute.value.fullPath};
}

/**
 * Mount the shared entry composable with the supplied controlled decision read and a stable fixture query key.
 * Keep actual Session/locale transport, query promises and denial-generation transitions independently of command UI.
 * Return that real admission owner with the base visit so cases can retire its route, locale or current actor.
 */
async function freshEntryVisit(read: TestValueFactory<Promise<FrontendPageEntryFreshEntryVisitReadEntry>>) {
    const visit = await mountedPageEntry('/', async request => {
        if (new URL(request.url).pathname === '/api/v1/locale') {
            const {locale} = await request.json();
            return json({...session, locale});
        }
        return json(session);
    });
    let admission!: ReturnType<typeof usePageEntry<FrontendPageEntryFreshEntryVisitReadEntry>>;
    const EntryOwner = defineComponent({template: '<p>Shared admission visit</p>',

        /** Retain the real mounted usePageEntry result; the supplied reader provides decisions without replacing their lifecycle. */
        setup() {
            admission = usePageEntry({key: computed(() => ['fresh-entry-fixture']), read});
            return {};
        }});
    visit.router.addRoute({path: '/fresh-entry-fixture', component: EntryOwner});
    await visit.router.push('/fresh-entry-fixture');
    await flushPromises();
    return {...visit, admission};
}

describe('public page entry and confirmed navigation ownership', () => {
    /** Exercise the actual shared denial presentation and its retirement on a same-account Profile change. */
    it('shows the owner-name referral only for the current denied commitment', async () => {
        const holder = {id: firstId, name: 'Commitment holder'};
        const original: SessionViewContract = {...session, kind: 'account', activeProfile: holder, profiles: [holder],
            logoutUrl: '/users/logout'};
        let current = original;
        const eventId = '7efeda94-5490-4321-a3c9-78280305eee5';
        const ownerName = 'Shared fixture owner';
        const visit = await mountedPageEntry('/', async request => {
            const path = new URL(request.url).pathname;
            const headers = {'Content-Type': 'application/json', 'X-Surveyor-Context': current.context!};
            if (path === '/api/v1/session') return new Response(JSON.stringify(current), {headers});
            if (path !== '/api/v1/events/' + eventId + '/entry') throw new Error('Denied entry opened a protected section');
            const entry = {kind: 'denied', status: 403, messageKey: 'api:errors.FORBIDDEN',
                ...(current === original ? {commitment: {ownerName}} : {})};
            return new Response(JSON.stringify({entry, guest: null}), {headers});
        }, original);
        visit.router.addRoute({path: '/event/:eventId', component: EventEntry});
        await visit.router.push('/event/' + eventId);
        await flushPromises();
        expect(visit.wrapper.text()).toContain('You still have a saved commitment');
        expect(visit.wrapper.text()).toContain(ownerName);
        expect(visit.wrapper.find('[href^="mailto:"]').exists()).toBe(false);

        // Serve the replacement actor consistently across the ordinary entry read and its Session refresh.
        const profile = {id: '51692892-cea4-4d84-8051-603dfb454ff7', name: 'Replacement profile'};
        current = {...current, activeProfile: profile, profiles: [profile], context: 'separate-session-context-2042134'};
        await visit.context.refreshSession(true);
        await flushPromises();
        expect(visit.context.session.value?.activeProfile?.id).toBe(profile.id);
        expect(visit.wrapper.text()).not.toContain(ownerName);
        expect(visit.wrapper.text()).not.toContain('You still have a saved commitment');
    });

    it('certifies only fresh restored render admission and keeps a later typed denial retired', async () => {
        const denied: PageEntryOutcomeContract = {kind: 'denied', status: 403,
            messageKey: 'api:errors.FORBIDDEN'};
        let value: FrontendPageEntryFreshEntryVisitReadEntry = {entry: denied};
        const read = vi.fn(async () => value);
        const {admission} = await freshEntryVisit(read);
        expect(admission.outcome.value).toEqual(denied);
        value = {entry: {kind: 'render'}};
        await expect(admission.readFreshAdmission()).resolves.toBeUndefined();
        await flushPromises();
        expect(admission.outcome.value).toEqual({kind: 'render'});
        expect(admission.admittedAt.value).toBeDefined();
        value = {entry: denied};
        await expect(admission.readFreshAdmission()).rejects.toBeDefined();
        await flushPromises();
        expect(admission.outcome.value).toEqual(denied);
        expect(admission.admittedAt.value).toBeUndefined();
        expect(read).toHaveBeenCalledTimes(3);
    });

    it.each(['locale', 'route'] as const)('rejects fresh authority delivered after its %s retires', async retirement => {
        let hold = false;
        let resolveRead!: TestValueConsumer<FrontendPageEntryFreshEntryVisitReadEntry>;
        const held = new Promise<FrontendPageEntryFreshEntryVisitReadEntry>(resolve => { resolveRead = resolve; });
        const {admission, context, router} = await freshEntryVisit(async () => hold ? held : {entry: {kind: 'render'}});
        hold = true;
        const fresh = admission.readFreshAdmission();
        const rejected = expect(fresh).rejects.toBeDefined();
        await flushPromises();
        if (retirement === 'locale') await context.changeLocale('de');
        else await router.push('/help');
        resolveRead({entry: {kind: 'render'}});
        await rejected;
        await flushPromises();
        expect(context.locale.value).toBe(retirement === 'locale' ? 'de' : 'en');
        expect(router.currentRoute.value.path).toBe(retirement === 'locale'
            ? '/fresh-entry-fixture' : '/help');
    });

    it.each([false, true])('retires admission before Router capture without canceling a newer deliberate visit (%s)', async deliberate => {
        const profile = {id: firstId, name: 'Newly admitted account'};
        const account: SessionViewContract = {...session, kind: 'account',
            activeProfile: profile, profiles: [profile], logoutUrl: '/users/logout'};
        const {context, router} = await mountedPageEntry('/', async () => json(account));
        const destination = '/users/login?next=/users/dashboard';
        const delivery = navigatePageEntry(context, router, {kind: 'redirect', url: destination,
            notice: {kind: 'info', messageKey: 'auth.loginRequired'}});

        // Real identity acceptance retires the actor synchronously before its
        // authoritative GET. Router's existing guard pipeline has not run yet.
        const admitted = context.acceptIdentity({session: account, personalLink: null, redirect: null});
        const visit = deliberate ? router.push(destination) : undefined;
        await admitted;
        await delivery;
        await visit;
        await flushPromises();

        expect(router.currentRoute.value.fullPath).toBe(deliberate ? destination : '/');
        expect(context.pageNotice.value).toBeNull();
    });

    it('retains a confirmed destination after lazy delivery fails and retries only navigation', async () => {
        const {context, router} = await mountedPageEntry(`/packing/${firstId}/guest`, async () => json({
            entry: {kind: 'render'}, guest: {id: firstId, title: 'Guest fixture'},
        }));
        let completion!: ReturnType<typeof useConfirmedNavigation>;
        const ConfirmedOwner = defineComponent({template: '<p>Confirmed command</p>', setup() {
                completion = useConfirmedNavigation();
                return {};
            }});
        const Destination = defineComponent({template: '<p>Confirmed destination</p>'});
        let deliveries = 0;

        /** Fail the first actual lazy delivery, then expose its inert destination so Retry can be observed independently of a command. */
        async function deliverDestination() {
            deliveries++;
            if (deliveries === 1) throw new Error('Failed to fetch dynamically imported module');
            return Destination;
        }

        router.addRoute({path: '/command-fixture', component: ConfirmedOwner});
        router.addRoute({path: '/packing/confirmed-destination', component: deliverDestination});
        await router.push('/command-fixture');
        await flushPromises();
        const origin = router.currentRoute.value.fullPath;
        expect(completion.available.value).toBe(true);
        expect(await completion.navigate('/packing/confirmed-destination', context.capture(), origin)).toBe(false);
        expect(completion.available.value).toBe(false);
        expect(completion.target.value).toBe('/packing/confirmed-destination');
        expect(completion.pending.value).toBe(false);
        expect(router.currentRoute.value.fullPath).toBe(origin);

        await router.push(origin + '#confirmed-command');
        expect(completion.target.value).toBe('/packing/confirmed-destination');

        const unload = new Event('beforeunload', {cancelable: true});
        window.dispatchEvent(unload);
        expect(unload.defaultPrevented).toBe(true);

        const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
        context.updates.observe({...session.deployment, buildId: 'replacement-fixture'});
        await flushPromises();
        expect(reload).not.toHaveBeenCalled();
        expect(context.updates.requestReload()).toBe(false);

        // Deliberate recovery must retain the confirmed destination's guard too.
        expect(context.updates.requestRecoveryReload()).toBe(false);

        // A caller cannot replace a confirmed receipt by attempting its command destination
        // again. The only recovery operation retained here is delivery of that first result.
        expect(await completion.navigate('/help')).toBe(false);
        expect(await completion.retry()).toBe(true);
        await flushPromises();
        expect(deliveries).toBe(2);
        expect(router.currentRoute.value.path).toBe('/packing/confirmed-destination');
        expect(completion.target.value).toBeNull();
        expect(completion.available.value).toBe(true);
    });

    it('invalidates every selected warm variant before an existing read cooldown can pause confirmed delivery', async () => {
        let unavailable = true;
        const visit = await confirmedReadVisit(async () => unavailable
            ? new Response('{}', {status: 429, headers: {'Content-Type': 'application/json',
                    'Retry-After': '1', 'X-Surveyor-Context': session.context}}) : json(session));
        const family = ['confirmed-dependency', session.context] as const;
        const key = [...family, 'visible'];
        const hiddenKey = [...family, 'another-locale'];
        const observer = new QueryObserver(visit.context.queryClient, {queryKey: key,
            queryFn: () => visit.context.api.bootstrap(), initialData: session, staleTime: Infinity, retry: false});
        const stopRead = observer.subscribe(() => {});
        cleanups.push(async () => { stopRead(); });
        vi.useFakeTimers();
        await observer.refetch();
        expect(visit.request).toHaveBeenCalledOnce();

        // Warm another inactive locale after the failure has established its
        // deadline; session error handling can already invalidate observed keys.
        visit.context.queryClient.setQueryData(hiddenKey, session);
        expect(visit.context.queryClient.getQueryState(hiddenKey)?.isInvalidated).toBe(false);

        // A previous read's server deadline must pause GET delivery, not skip
        // retiring snapshots after a newly confirmed irreversible command.
        expect(await visit.completion.navigate('/help', visit.context.capture(), visit.origin,
            null, false, [family])).toBe(false);
        expect(visit.completion.available.value).toBe(false);
        expect(visit.completion.retryAction.disabled.value).toBe(true);
        expect(visit.context.queryClient.getQueryState(key)?.isInvalidated).toBe(true);
        expect(visit.context.queryClient.getQueryState(hiddenKey)?.isInvalidated).toBe(true);
        expect(visit.request).toHaveBeenCalledOnce();

        unavailable = false;
        await vi.advanceTimersByTimeAsync(1001);
        expect(await visit.completion.retry()).toBe(true);
        expect(visit.router.currentRoute.value.path).toBe('/help');
        expect(visit.request).toHaveBeenCalledTimes(2);
    });

    it('retires a confirmed read dependency when its actor changes during a held read without delivering the destination', async () => {
        const held = deferredResponse();
        const visit = await confirmedReadVisit(async () => held.response);
        const family = ['confirmed-dependency', session.context] as const;
        const observer = new QueryObserver(visit.context.queryClient, {queryKey: [...family, 'visible'],
            queryFn: () => visit.context.api.bootstrap(), initialData: session, staleTime: Infinity, retry: false});
        const stopRead = observer.subscribe(() => {});
        cleanups.push(async () => { stopRead(); });
        const delivery = visit.completion.navigate('/help', visit.context.capture(), visit.origin, null, false, [family]);
        await flushPromises();
        try {
            expect(visit.request).toHaveBeenCalledOnce();
            expect(visit.completion.pending.value).toBe(true);
            expect(visit.context.mayChangeIdentity()).toBe(false);
            expect(await visit.completion.retry()).toBe(false);
            visit.context.session.value = {...session, context: 'replacement-confirmed-read-context'};
            await flushPromises();
            expect(visit.completion.target.value).toBeNull();
        } finally { held.resolve(json(session)); }
        expect(await delivery).toBe(false);
        expect(visit.router.currentRoute.value.path).toBe(visit.origin);
        expect(visit.request.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
    });

    it('delivers a confirmed receipt without forcing a hidden dependency or requiring an absent query family', async () => {
        const visit = await confirmedReadVisit(async () => json(session));
        const family = ['confirmed-dependency', session.context] as const;
        const read = vi.fn(async () => session);
        const observer = new QueryObserver(visit.context.queryClient, {queryKey: [...family, 'hidden'],
            queryFn: read, initialData: session, staleTime: Infinity, enabled: false});
        const stopRead = observer.subscribe(() => {});
        cleanups.push(async () => { stopRead(); });
        expect(await visit.completion.navigate('/help', visit.context.capture(), visit.origin, null, false,
            [family, ['absent-confirmed-dependency']])).toBe(true);
        expect(visit.router.currentRoute.value.path).toBe('/help');
        expect(read).not.toHaveBeenCalled();
        expect(visit.request).not.toHaveBeenCalled();
    });

    it('keeps confirmed dependency Retry closed during a temporary shared read barrier without consuming its receipt', async () => {
        const heldSession = deferredResponse();
        let sessionReads = 0;

        /** Hold only the first real Session bootstrap; later reads can independently resume confirmed dependency delivery. */
        const visit = await confirmedReadVisit(async function readSession(): Promise<Response> {
            return ++sessionReads === 1 ? heldSession.response : json(session);
        });
        const family = ['confirmed-dependency', session.context] as const;
        const observer = new QueryObserver(visit.context.queryClient, {queryKey: [...family, 'visible'],
            queryFn: () => visit.context.api.bootstrap(), initialData: session, staleTime: Infinity,
            enabled: false, meta: {surveyorRead: {mayRead: () => visit.context.mayRead()}}});
        const stopRead = observer.subscribe(() => {});
        cleanups.push(async () => { stopRead(); });
        const hiddenKey = [...family, 'another-locale'];
        visit.context.queryClient.setQueryData(hiddenKey, session);

        // The actual session owner closes resource-read admission while its
        // bootstrap is held; the public readonly projection stays untouched.
        const restoringSession = visit.context.refreshSession();
        try {
            await flushPromises();
            expect(visit.context.readsReady.value).toBe(false);
            expect(visit.context.sessionRead.value.pending).toBe(true);
            expect(await visit.completion.navigate('/help', visit.context.capture(), visit.origin, null, false, [family])).toBe(false);
            expect(visit.completion.target.value).toBe('/help');
            expect(visit.context.queryClient.getQueryState(hiddenKey)?.isInvalidated).toBe(true);
            expect(visit.completion.retryAction.disabled.value).toBe(true);
            expect(await visit.completion.retry()).toBe(false);
            expect(visit.request).toHaveBeenCalledOnce();
            expect(visit.router.currentRoute.value.path).toBe(visit.origin);
        } finally {
            heldSession.resolve(json(session));
            await restoringSession;
        }

        // This is a paused mounted observer, distinct from an absent/hidden
        // dependency. Reopening admission permits its real read and delivery.
        await flushPromises();
        expect(visit.context.readsReady.value).toBe(true);
        expect(visit.context.sessionRead.value.pending).toBe(false);
        expect(visit.completion.retryAction.disabled.value).toBe(false);
        expect(await visit.completion.retry()).toBe(true);
        expect(visit.request).toHaveBeenCalledTimes(2);
        expect(visit.router.currentRoute.value.path).toBe('/help');
    });

    it('protects a pending confirmed destination and retires a cancelled receipt on another actor', async () => {
        const {context, router} = await mountedPageEntry(`/packing/${firstId}/guest`, async () => json({
            entry: {kind: 'render'}, guest: {id: firstId, title: 'Guest fixture'},
        }));
        let completion!: ReturnType<typeof useConfirmedNavigation>;
        const ConfirmedOwner = defineComponent({template: '<p>Confirmed command</p>', setup() {
                completion = useConfirmedNavigation();
                return {};
            }});
        const Destination = defineComponent({template: '<p>Confirmed destination</p>'});
        let finishDelivery!: TestValueConsumer<typeof Destination>;
        const held = new Promise<typeof Destination>(resolve => { finishDelivery = resolve; });

        /** Keep lazy delivery pending until this case settles it; navigation and receipt cancellation remain production-owned. */
        function deliverDestination() {
            return held;
        }

        router.addRoute({path: '/command-fixture', component: ConfirmedOwner});
        router.addRoute({path: '/packing/confirmed-destination', component: deliverDestination});
        await router.push('/command-fixture');
        await flushPromises();
        const origin = router.currentRoute.value.fullPath;
        const navigation = completion.navigate('/packing/confirmed-destination');
        await flushPromises();
        expect(completion.pending.value).toBe(true);
        expect(context.mayChangeIdentity()).toBe(false);
        expect(await completion.retry()).toBe(false);
        await router.push('/help');
        expect(router.currentRoute.value.fullPath).toBe(origin);
        context.locale.value = 'de';
        finishDelivery(Destination);

        // The competing aborted navigation supersedes the first router attempt. Its
        // confirmed receipt stays reachable; Retry still navigates and never writes.
        expect(await navigation).toBe(false);
        expect(completion.target.value).toBe('/packing/confirmed-destination');
        context.session.value = {...session, context: 'superseding-context-1234567890'};
        await flushPromises();
        expect(completion.target.value).toBeNull();
        expect(completion.available.value).toBe(true);
        expect(await completion.retry()).toBe(false);
        expect(router.currentRoute.value.fullPath).toBe(origin);
    });

    it('shows a retained delivery Retry only in the same-type instance that confirmed its command', async () => {
        const {router, wrapper} = await mountedPageEntry(`/packing/${firstId}/guest`, async () => json({
            entry: {kind: 'render'}, guest: {id: firstId, title: 'Guest fixture'},
        }));
        const ConfirmedOwner = defineComponent({
            props: {identity: {type: String, required: true}},
            template: '<section><button :disabled="!completion.available.value" @click="complete">Confirm command</button><p v-if="completion.target.value">Retry confirmed delivery</p></section>',

            /** Bind each same-type instance to its actual supplied identity; the shared owner decides which instance may show recovery. */
            setup(props) {
                const completion = useConfirmedNavigation(props.identity);

                /** Begin only this fixture's already-confirmed destination delivery; no application write is sent. */
                function complete(): Promise<boolean> { return completion.navigate('/help'); }
                return {completion, complete};
            },
        });
        const SameTypeOwners = defineComponent({components: {ConfirmedOwner},
            template: '<div><ConfirmedOwner identity="first" /><ConfirmedOwner identity="second" /></div>'});
        router.addRoute({path: '/parallel-command-fixture', component: SameTypeOwners});
        await router.push('/parallel-command-fixture');
        await flushPromises();
        const cancelDelivery = router.beforeEach(to => to.path === '/help' ? false : undefined);
        try {
            const owners = wrapper.findAllComponents(ConfirmedOwner);
            await owners[0]!.get('button').trigger('click');
            await flushPromises();
            expect(owners[0]!.text()).toContain('Retry confirmed delivery');
            expect(owners[1]!.text()).not.toContain('Retry confirmed delivery');
            expect(owners[0]!.get('button').attributes('disabled')).toBeDefined();
            expect(owners[1]!.get('button').attributes('disabled')).toBeDefined();
        } finally { cancelDelivery(); }
    });

    it.each([false, true])('retains confirmed completion across a locale change before or during lazy navigation (before=%s)', async before => {
        const origin = `/packing/${firstId}/guest`;
        const destination = '/packing/completion-fixture';
        const {context, router} = await mountedPageEntry(origin, async () => json({
            entry: {kind: 'render'}, guest: {id: firstId, title: 'Public guest title'},
        }));
        const destinationPage = defineComponent({template: '<p>Completed destination</p>'});
        let finishPage!: TestValueConsumer<typeof destinationPage>;
        const heldPage = new Promise<typeof destinationPage>(resolve => { finishPage = resolve; });
        router.addRoute({path: destination, component: readDelayedPage});

        /** Expose the one held lazy component independently of locale changes, without adding a second navigation/retry policy. */
        function readDelayedPage(): Promise<typeof destinationPage> {
            return heldPage;
        }
        const submittedScope = context.capture();
        if (before) context.locale.value = 'de';
        const navigation = completePageEntry(context, router, destination, 'auth.recoverySent', 'success', submittedScope, origin);
        await flushPromises();
        expect(router.currentRoute.value.fullPath).toBe(origin);
        if (!before) context.locale.value = 'de';
        finishPage(destinationPage);

        expect(await navigation).toBe(true);
        expect(router.currentRoute.value.fullPath).toBe(destination);
        expect(context.pageCompletion.value).toEqual({context: session.context, destination,
            messageKey: 'auth.recoverySent', kind: 'success'});
    });
});

describe('registered cache and browser-context lifetimes', () => {
    it('clears only a recovered session-read notice and pauses checks while hidden', async () => {
        const visible = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
        const request = vi.fn(async () => json(session));
        const context = createFrontendContext({session}, true, request);
        const stop = context.start();
        cleanups.push(async () => { stop(); await context.queryClient.cancelQueries(); context.queryClient.clear(); context.updates.dispose(); });
        request.mockRejectedValueOnce(new TypeError('Session read unavailable'));
        window.dispatchEvent(new Event('focus'));
        await flushPromises();
        expect(context.notice.value).toBe('state.stale');

        visible.mockReturnValue('hidden');
        window.dispatchEvent(new Event('focus'));
        window.dispatchEvent(new Event('online'));
        await flushPromises();
        expect(request).toHaveBeenCalledOnce();

        visible.mockReturnValue('visible');
        document.dispatchEvent(new Event('visibilitychange'));
        await flushPromises();
        expect(request).toHaveBeenCalledTimes(2);
        expect(context.notice.value).toBeNull();
        context.notice.value = 'auth.logoutDone';
        await context.refreshSession();
        expect(context.notice.value).toBe('auth.logoutDone');
    });

    it.each(['cleared', 'actor', 'unmount'] as const)('releases the registered snapshot lease after %s retirement', async retirement => {
        const context = createFrontendContext({session}, false);
        const scope = context.capture();
        const key = ['snapshot', session.context] as const;
        const value = {retained: true};
        context.queryClient.setQueryData(key, value);
        const query = context.queryClient.getQueryCache().find<typeof value>({queryKey: key, exact: true})!;
        const host = defineComponent({setup() {
            const retention = useQuerySnapshotRetention<typeof value>(context.queryClient, () => context.isCurrent(scope));
            expect(retention.retain(query)).toBe(true);
            return {data: retention.data};
        }, template: '<output>{{ data ? "retained" : "released" }}</output>'});
        const wrapper = mount(host);
        try {
            expect(wrapper.text()).toBe('retained');
            expect(query.getObserversCount()).toBe(1);
            if (retirement === 'cleared') query.setState({data: undefined});
            else if (retirement === 'actor') context.session.value = {...session, context: 'replacement-snapshot-actor'};
            else wrapper.unmount();
            await flushPromises();
            if (retirement !== 'unmount') expect(wrapper.text()).toBe('released');
            expect(query.getObserversCount()).toBe(0);
        } finally { wrapper.unmount(); context.queryClient.clear(); context.updates.dispose(); }
    });

    it('projects only the current query invalidation and disposes its cache subscription with its consumer', async () => {
        const client = new QueryClient();
        const stopped = vi.fn();
        const cache = client.getQueryCache();
        const subscribe = cache.subscribe.bind(cache);

        /** Observe disposal while delegating actual subscription delivery/unsubscription to the original query cache. */
        vi.spyOn(cache, 'subscribe').mockImplementation(listener => {
            const stop = subscribe(listener);
            return () => { stopped(); stop(); };
        });
        const parameters = {collection: 'owner' as const, region: 'main' as const};
        const english = overviewKeys.region(session.context, 'en', parameters);
        const german = overviewKeys.region(session.context, 'de', parameters);
        const projection = defineComponent({props: {locale: {type: String, required: true}}, setup(props) {
            return {invalidated: useQueryInvalidation(client, computed(() => overviewKeys.region(session.context, props.locale, parameters)))};
        }, template: '<output>{{ invalidated }}</output>'});
        const wrapper = mount(projection, {props: {locale: 'en'}});
        try {
            client.setQueryData(english, {retained: true});
            client.setQueryData(german, {retained: true});
            await client.invalidateQueries({queryKey: english, exact: true, refetchType: 'none'});
            await flushPromises();
            expect(wrapper.text()).toBe('true');
            await wrapper.setProps({locale: 'de'});
            expect(wrapper.text()).toBe('false');
            await client.invalidateQueries({queryKey: german, exact: true, refetchType: 'none'});
            client.setQueryData(english, {retained: true});
            await flushPromises();
            expect(wrapper.text()).toBe('true');
            client.removeQueries({queryKey: german, exact: true});
            await flushPromises();
            expect(wrapper.text()).toBe('false');
            expect(stopped).not.toHaveBeenCalled();
            wrapper.unmount();
            expect(stopped).toHaveBeenCalledTimes(1);
        } finally { wrapper.unmount(); client.clear(); }
    });
});
