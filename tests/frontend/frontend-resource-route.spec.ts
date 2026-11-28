// @vitest-environment happy-dom

/**
 * Exercises canonical resource route intent through real Vue Router declarations, entry wrappers and generated
 * response decoding.
 * Case-insensitive/trailing-slash route matching must preserve guest/admin/detail intent while exact completion
 * receipts retain their actor/destination binding.
 * Mounted workflows cover protected Activity denial, Event guest warnings and deliberate creation confirmation, all
 * guest-family wrappers and Event administration reads.
 * Only HTTP delivery and explicit browser confirmation are controlled; no integrated backend, persisted Session or
 * domain authorization is claimed. Each visit uses fresh router/context/component state.
 */

import type {TestValueFactory, TestValueCallback} from '../../src/types/tests/TestTypes';
import type {TestFrontendResourceRouteLocale} from '../../src/types/tests/TestFrontendTypes';
import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {mount} from '@vue/test-utils';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import {defineComponent} from 'vue';
import {createMemoryHistory, createRouter, loadRouteLocation} from 'vue-router';
import {VueQueryPlugin} from '@tanstack/vue-query';
import I18NextVue from 'i18next-vue';
import {frontendRoutes} from '../../src/frontend/routes';
import {createFrontendContext, frontendContextKey} from '../../src/frontend/app/context';
import {resourceRouteIntent} from '../../src/frontend/composables/navigation/pageEntry';
import GuestEntryPage from '../../src/frontend/features/identity/GuestEntryPage.vue';
import EventPage from '../../src/frontend/features/event/EventPage.vue';
import ActivityPage from '../../src/frontend/features/activity/ActivityPage.vue';
import {createFrontendEventSession, createFrontendEventView, frontendEventId} from '../factories/frontendEventFactory';

const cleanups: Array<TestValueFactory<Promise<void>>> = [];
const resourceFamilies = ['packing', 'drivers', 'activity', 'survey', 'event'] as const;

beforeAll(

    /**
     * Resolve each production family's guest-route lazy module before the timed route assertions.
     * Use a temporary memory router and destroy its history in finally without mounting, navigating or admitting feature
     * data.
     * Later cases still allocate their own actor/context/router and exercise actual entry queries and controls.
     */
    async function prepareResourceRouteModules(): Promise<void> {
        const history = createMemoryHistory();
        const router = createRouter({history, routes: frontendRoutes});
        try {

            // Resolve canonical bindings without navigation or rendering. Their lazy
            // imports retain the same module IDs used by each spelling's real router,
            // while case-owned admission, queries and private state remain untouched.
            for (const family of resourceFamilies) {
                await loadRouteLocation(router.resolve(`/${family}/${frontendEventId}/guest`));
            }
        } finally {
            history.destroy();
        }
    }, 30_000);

/**
 * Dispose registered route fixtures before restoring spies and clearing the document body.
 * Each disposal unmounts its actual RouterView and awaits query cancellation/clearing.
 * This retires controlled client state without closing a backend Session or claiming that an assertion succeeded.
 */
afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) await cleanup();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
});

/**
 * Navigate a fresh memory router to the supplied real resource path and mount its actual RouterView with a private
 * frontend context.
 * The handler supplies only JSON delivery carrying this controlled Session context; locale selects this visit's
 * translator and real client decoding remains active.
 * Return mounted/router/request evidence and register unmount/query cancellation cleanup. This helper creates no
 * backend Session or persistence and does not itself decide a feature grant.
 */
async function visit(path: string, handler: TestValueCallback<Request, unknown>, locale: TestFrontendResourceRouteLocale = 'en') {

    // Give this visit its own actor/locale and supply only its outgoing HTTP response bytes.
    const session = {...createFrontendEventSession(), locale};
    const request = vi.fn(async (input: RequestInfo | URL) => new Response(JSON.stringify(handler(input as Request)), {
        headers: {'Content-Type': 'application/json', 'X-Surveyor-Context': session.context},
    }));
    const context = createFrontendContext({session}, true, request);
    context.hydrated.value = true;
    context.visible.value = true;
    const router = createRouter({history: createMemoryHistory(), routes: frontendRoutes});
    await router.push(path);
    await router.isReady();

    // Mount the actual matched route after navigation so its entry wrapper owns admission and feature rendering.
    const root = mount(defineComponent({template: '<RouterView />'}), {attachTo: document.body, global: {
            plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}], [I18NextVue, {i18next: context.i18next}]],
            provide: {[frontendContextKey as symbol]: context},
        }});
    cleanups.push(

        /**
         * Retire this visit's captured RouterView before awaiting cancellation of its actual query work.
         * Clear its query cache only after cancellation succeeds; cleanup rejection propagates to the suite hook.
         * This callback changes no backend state and neither replays a command nor claims all cleanup ran after failure.
         */
        async () => {
            root.unmount();
            await context.queryClient.cancelQueries();
            context.queryClient.clear();
        });
    await flushPromises();
    return {root, request, router, context, session};
}

describe('matched resource route intent', () => {

    /**
     * Resolve canonical resource routes and their uppercase/trailing-slash spellings through actual production declarations.
     * Compare the matched declaration and metadata before requiring guest, admin or detail intent.
     * Destroy the isolated router history in finally; no mounted target or server admission is inferred from path resolution.
     */
    it('retains actual matched intent for both spellings of every guest, admin and message route', () => {
        const router = createRouter({history: createMemoryHistory(), routes: frontendRoutes});
        try {
            for (const path of [...resourceFamilies.map(family => `/${family}/${frontendEventId}/guest`),
                `/event/${frontendEventId}/admin`, '/message']) {
                const canonical = router.resolve(path);
                for (const spelling of [path.toUpperCase(), path + '/']) {
                    const matched = router.resolve(spelling);
                    expect(matched.matched.at(-1)?.path, spelling).toBe(canonical.matched.at(-1)?.path);
                    expect(matched.meta, spelling).toEqual(canonical.meta);
                    expect(resourceRouteIntent({...matched, name: matched.name ?? undefined}), spelling).toBe(path.endsWith('/guest') ? 'guest'
                        : path.endsWith('/admin') ? 'admin' : 'detail');
                }
            }
        } finally { router.options.history.destroy(); }
    });

    /**
     * Supply only the controlled denied Activity entry outcome and reject any protected-content or write request.
     * Require localized denial, no Activity/guest component or form, and detail intent on both observed entry reads.
     * The actual route wrapper and decoder remain active; the fixture does not prove backend authorization.
     */
    it('explains linked Activity admission denial in both languages without reading protected content', async () => {
        const {root, request, context} = await visit(`/activity/${frontendEventId}`,

            /**
             * Accept only the expected GET entry request for the selected Activity and return its controlled denied
             * outcome.
             * Throw on protected content reads or commands so a denied route cannot silently widen this fixture's
             * boundary.
             * The actual entry wrapper must render localized denial without mounting the protected Activity or guest form.
             */
            function denyLinkedPlan(input) {
                const url = new URL(input.url);
                if (input.method !== 'GET' || !url.pathname.endsWith(`/activity-plans/${frontendEventId}/entry`)) {
                    throw new Error('Denied Activity visits must not read protected content or send commands');
                }
                return {entry: {kind: 'denied', status: 400, messageKey: 'activity.eventRegistrationRequired'}, guest: null};
            });

        for (const wording of [
            {locale: 'en', reason: 'You must be registered for the event to access this resource'},
            {locale: 'de', reason: 'Du musst für die Veranstaltung angemeldet sein, um auf diese Ressource zuzugreifen'},
        ] as const) {
            context.locale.value = wording.locale;
            await flushPromises();
            await vi.waitFor(() => expect(root.text()).toContain(wording.reason));
        }
        expect(root.findComponent(ActivityPage).exists()).toBe(false);
        expect(root.findComponent(GuestEntryPage).exists()).toBe(false);
        expect(root.find('form').exists()).toBe(false);
        expect(request).toHaveBeenCalledTimes(2);
        for (const [input] of request.mock.calls) {
            const admittedRead = input as Request;
            expect(admittedRead.method).toBe('GET');
            expect(new URL(admittedRead.url).searchParams.get('view')).toBe('detail');
        }
    });

    /**
     * Navigate an equivalent message-route spelling and supply a completion bound to that exact actor and destination.
     * Require its success wording, then change only the receipt destination and require the generic error view.
     * Matching route intent must not broaden a completion receipt or trigger an unrelated data request.
     */
    it.each(['trailing slash'])('presents only the current exact-destination completion on a %s message visit', async spelling => {
        const canonical = '/message';
        const path = spelling === 'case' ? canonical.toUpperCase() : canonical + '/';
        const {root, request, context, session} = await visit(path, () => { throw new Error('Message visits do not read data'); });
        context.pageCompletion.value = {context: session.context, destination: path,
            kind: 'success', messageKey: 'auth.resetDone'};
        await flushPromises();
        expect(root.get('h1').text()).toBe('Success');
        expect(root.get('.alert').text()).toBe(context.messages.value.t('auth.resetDone'));

        // Equivalent route admission never broadens the receipt's exact actor
        // and destination binding, or permits reconstruction from URL values.
        context.pageCompletion.value = {...context.pageCompletion.value!, destination: canonical + '?other=receipt'};
        await flushPromises();
        expect(root.get('h1').text()).toBe(context.messages.value.t('common.errorHeading'));
        expect(root.text()).not.toContain(context.messages.value.t('auth.resetDone'));
        expect(request).not.toHaveBeenCalled();
    });

    for (const [index, family] of resourceFamilies.entries()) {

        /**
         * Navigate the selected family's guest route using its assigned equivalent spelling and deliver one controlled entry response.
         * Require the actual guest wrapper, one form, contextual warnings and guest-intent GET with the original visited URL retained.
         * The Event wrapper's linked-access guidance remains distinct; route spelling must not choose another page intent or issue a write.
         */
        it.each([index % 2 ? 'case' : 'trailing slash'])(`retains ${family} guest admission and controls with %s`, async spelling => {
            const canonical = `/${family}/${frontendEventId}/guest`;
            const path = spelling === 'case' ? canonical.toUpperCase() : canonical + '/';
            const admitted: URL[] = [];
            const {root, request, router, context} = await visit(path,

                /**
                 * Record each requested URL and return this family's controlled renderable guest-entry projection.
                 * The real matched wrapper still selects guest intent, localized guidance and actual form controls.
                 * This response does not register an identity or certify server-side authorization.
                 */
                function admitGuest(request) {
                    admitted.push(new URL(request.url));
                    return {entry: {kind: 'render'}, guest: {id: frontendEventId, title: 'Public join fixture'}};
                });
            await vi.waitFor(() => expect(root.findComponent(GuestEntryPage).exists()).toBe(true));
            expect(root.get('h1').text()).toBe('Join «Public join fixture»');
            expect(root.findAll('form')).toHaveLength(1);

            // The real Event wrapper supplies its linked-access guidance explicitly;
            // matching guest consumers keep the original generic notice and email hint.
            expect(root.find('.alert-info').exists()).toBe(family === 'event');
            expect(root.get('.alert-warning').text()).toContain(context.messages.value.t(
                family === 'event' ? 'auth.eventGuestWarning' : 'auth.guestWarning'));
            expect(root.text()).toContain(context.messages.value.t(
                family === 'event' ? 'auth.eventEmailHint' : 'auth.emailHint'));
            expect(admitted).toHaveLength(1);
            expect(admitted[0]!.pathname).toMatch(/\/entry$/u);
            expect(admitted[0]!.searchParams.get('view')).toBe('guest');
            expect(router.currentRoute.value.fullPath).toBe(path);
            expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
        });
    }

    /**
     * Mount the actual Event guest route with a controlled public-entry projection.
     * Switch between English and German and inspect rendered linked-data risk, recommended-use and email recovery wording.
     * All observed requests remain GETs; explanatory guidance itself must not create a Guest or registration.
     */
    it('explains Event guest access and recovery in both languages through one actual feature route', async () => {
        const {root, request, context} = await visit(`/event/${frontendEventId}/guest`,

            /**
             * Supply the controlled renderable Event guest-entry projection for the actual Event route wrapper.
             * Keep the public resource identity/title fixed while the real component selects its contextual English/German
             * guidance.
             * No guest account, attendance or linked-resource access is created by this delivery callback.
             */
            function admitEventGuest() {
                return {entry: {kind: 'render'}, guest: {id: frontendEventId, title: 'Public Event'}};
            });
        await vi.waitFor(() => expect(root.findComponent(GuestEntryPage).exists()).toBe(true));

        // Check the rendered contextual meaning, including the linked data at risk,
        // rather than accepting a prop or an untranslated message identifier alone.
        for (const wording of [
            {locale: 'en', title: 'Best for events', warning: 'event registration and linked packing lists or activity plans',
                email: 'Without an email, you will not be able to recover your guest link and your event registration.'},
            {locale: 'de', title: 'Für Veranstaltungen empfohlen', warning: 'Veranstaltungsanmeldung und verknüpfte Packlisten oder Aktivitätspläne',
                email: 'Ohne E-Mail-Adresse kannst du deinen Gastlink und deine Veranstaltungsanmeldung nicht wiederherstellen.'},
        ] as const) {
            context.locale.value = wording.locale;
            await flushPromises();
            expect(root.get('.alert-info strong').text()).toBe(wording.title + ':');
            expect(root.get('.alert-warning').text()).toContain(wording.warning);
            expect(root.text()).toContain(wording.email);
        }
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
    });

    /**
     * Exercise direct and existing-email choices with the real guest form while browser confirmation initially refuses creation.
     * Require the name draft to survive and no identity POST after cancellation; advisory email discovery remains a separate read.
     * Accept confirmation deliberately and inspect one original-draft POST, whose rejected delivery stays uncertain without automatic replay.
     */
    it.each(['direct', 'existing-email'] as const)('confirms Event guest creation after %s choice without submitting a canceled draft', async journey => {
        const {root, request, context} = await visit(`/event/${frontendEventId}/guest`,

            /**
             * Supply advisory existing-email discovery and initial Event guest-entry data for the mounted creation-choice
             * workflow.
             * Reject every attempted POST with a delivery TypeError so the test can observe one uncertain identity command
             * after deliberate confirmation.
             * The callback neither creates a Guest nor fabricates a successful receipt; the real command owner handles
             * uncertainty.
             */
            function readGuestChoice(input) {
                const path = new URL(input.url).pathname;
                if (path.endsWith('/guest-email-exists')) return {exists: true};
                if (input.method === 'POST') throw new TypeError('Guest identity delivery unavailable');
                return {entry: {kind: 'render'}, guest: {id: frontendEventId, title: 'Public Event'}};
            });
        await vi.waitFor(() => expect(root.findComponent(GuestEntryPage).exists()).toBe(true));
        await root.get('#guest-name').setValue('Retained Event guest');
        if (journey === 'existing-email') await root.get('#guest-email').setValue('guest@example.test');
        const confirmation = vi.fn(() => false);
        vi.stubGlobal('confirm', confirmation);
        const reads = request.mock.calls.length;

        // Existing-email discovery is advisory and precedes the native choice.
        // Only choosing a new identity reaches the Event confirmation, never recovery.
        await root.get('form').trigger('submit');
        await flushPromises();
        if (journey === 'existing-email') {
            expect(confirmation).not.toHaveBeenCalled();
            const dialog = document.querySelector('[role="dialog"]')!;
            const continueButton = [...dialog.querySelectorAll<HTMLButtonElement>('button')]
                .find(button => button.textContent === context.messages.value.t('auth.newGuest'))!;
            continueButton.click();
            await flushPromises();
        }
        expect(confirmation).toHaveBeenCalledExactlyOnceWith(context.messages.value.t('auth.eventGuestConfirmation'));
        expect(root.get<HTMLInputElement>('#guest-name').element.value).toBe('Retained Event guest');
        expect(request.mock.calls).toHaveLength(reads + (journey === 'existing-email' ? 1 : 0));
        expect(request.mock.calls.some(([input]) => new URL((input as Request).url).pathname.endsWith(`/events/${frontendEventId}/guest`))).toBe(false);

        // Accepting deliberately sends the original draft once. Unknown delivery
        // stays in the existing command owner and cannot replay guest creation.
        confirmation.mockReturnValue(true);
        await root.get('form').trigger('submit');
        await flushPromises();
        if (journey === 'existing-email') {
            const dialog = document.querySelector('[role="dialog"]')!;
            [...dialog.querySelectorAll<HTMLButtonElement>('button')]
                .find(button => button.textContent === context.messages.value.t('auth.newGuest'))!.click();
            await flushPromises();
        }
        const registrations = request.mock.calls.map(([input]) => input as Request)
            .filter(input => input.method === 'POST' && new URL(input.url).pathname.endsWith(`/events/${frontendEventId}/guest`));
        expect(registrations).toHaveLength(1);
        expect(await registrations[0]!.json()).toEqual({username: 'Retained Event guest', email: journey === 'existing-email' ? 'guest@example.test' : null});
        expect(confirmation).toHaveBeenCalledTimes(2);
    });

    /**
     * Visit the equivalent Event admin spelling and record real entry/detail/summary requests with controlled delivery.
     * Require the actual Event page and administration heading, admin view on both entry/detail and no registration form.
     * The router keeps the visited URL and issues only reads; this checks client route adoption rather than integrated permissions.
     */
    it.each(['case'])('retains Event administration admission, heading and reads with %s', async spelling => {
        const canonical = `/event/${frontendEventId}/admin`;
        const path = spelling === 'case' ? canonical.toUpperCase() : canonical + '/';
        const reads: URL[] = [];
        const view = createFrontendEventView({information: {participants: false, attachments: true}});
        const {root, request, router} = await visit(path,

            /**
             * Record actual administration request URLs and supply controlled entry, empty things-to-do or Event view
             * data.
             * Keep real route intent, Event component and generated decoding in use rather than rendering a replacement
             * administration screen.
             * The surrounding assertions independently require admin-scoped entry/detail GETs and absence of registration
             * controls.
             */
            function readAdministration(request) {
                const url = new URL(request.url);
                reads.push(url);
                if (url.pathname.endsWith('/entry')) return {entry: {kind: 'render'}, guest: null};
                if (url.pathname.endsWith('/things-to-do')) return {items: []};
                return view;
            });
        await vi.waitFor(() => expect(root.findComponent(EventPage).exists()).toBe(true));
        await vi.waitFor(() => expect(root.get('h1').text()).toBe('Event Dashboard — Event fixture'));
        const entry = reads.find(url => url.pathname.endsWith('/entry'));
        const detail = reads.find(url => url.pathname.endsWith('/' + frontendEventId));
        expect(entry?.searchParams.get('view')).toBe('admin');
        expect(detail?.searchParams.get('view')).toBe('admin');
        await vi.waitFor(() => expect(reads.some(url => url.pathname.endsWith('/things-to-do'))).toBe(true));
        expect(root.find('#registrationForm').exists()).toBe(false);
        expect(router.currentRoute.value.fullPath).toBe(path);
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
    });
});
