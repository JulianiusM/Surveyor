// @vitest-environment happy-dom

/**
 * Exercises actual i18next-vue component bindings across SSR applications and hydration.
 * Independent contexts must share feature API owners within one transport while isolating another request, and real
 * library resource updates must refresh rendered messages and known-Problem notices.
 * The hydration case retains input identity, draft value and shell controls across language changes, checks warnings
 * and confirms that browser resource edits do not contaminate a later server instance.
 */



import type {ProblemContract, SessionViewContract} from '../../src/types/shared/ApiSchemas';
import type {FrontendContext} from '../../src/types/browser/FrontendUiTypes';
import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {defineComponent, h, nextTick, ref} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {createFrontendApp} from '../../src/frontend/app/createApp';
import {useFrontend} from '../../src/frontend/app/context';
import {PackingApi, usePackingApi} from '../../src/frontend/features/packing/api';
import {createFeatureApiResolver} from '../../src/frontend/app/transport/api';
import StatusNotice from '../../src/frontend/components/feedback/StatusNotice.vue';
import {ApiFailure} from '../../src/frontend/app/transport/errors';
import {validateProblem} from '../../.generated/api/v1/browser/validateProblem.mjs';

const session: SessionViewContract = {kind: 'anonymous', deployment: {buildId: 'fixture', apiCompatibility}, context: 'binding-context',
    csrfToken: 'binding-csrf', locale: 'en', activeProfile: null, profiles: [], loginUrl: '/users/login',
    logoutUrl: null,
    shell: {version: 'fixture', imprintUrl: '/imprint', privacyPolicyUrl: '/privacy',
        localLoginEnabled: true, oidcEnabled: false, oidcName: 'Provider'}};
const path = '/binding-fixture';
const Fixture = defineComponent({

    /**
     * Create the real binding's reactive draft and one fully validated known Problem for the controlled render tree.
     * Resolve messages through useFrontend so library translation/resource events remain observable in labels and
     * StatusNotice.
     * Return the fixture render function without replacing i18next, feature API resolution or application hydration.
     */
    setup() {
        const {messages} = useFrontend();
        const draft = ref('');

        // This must be a complete known Problem: an invalid envelope deliberately
        // keeps its safe text rather than gaining a catalog/message identity.
        const problem: ProblemContract = {type: 'about:blank', title: 'Rejected', status: 400,
            code: 'VALIDATION_FAILED', detail: 'Review the request.', requestId: 'binding-read-validation',
            messageKey: 'api:errors.VALIDATION_FAILED', params: {}};
        if (!validateProblem(problem)) throw new Error('The binding fixture requires a validated known Problem.');
        const readError = new ApiFailure(400, problem);
        return () => h('section', [h('span', {id: 'binding-message'}, messages.value.t('common.save')),
        h(StatusNotice, {id: 'binding-read-notice', kind: 'warning', readError,
            lastUpdatedAt: Date.UTC(2026, 9, 11, 6), retryAt: Date.UTC(2026, 9, 11, 6, 1)},
            () => messages.value.t('state.stale')),
        h('input', {id: 'binding-draft', value: draft.value,

            /**
             * Copy the actual input event target's current string into this fixture's reactive draft.
             * The returned render uses that value while language/resource changes test that the same DOM input remains
             * mounted.
             * No command, normalization or persistence occurs in this local input observer.
             */
            onInput: (event: Event) => { draft.value = (event.target as HTMLInputElement).value; }})]);
    },
});

afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = ''; });

describe('typed i18next-vue binding', () => {
    it('reuses feature API owners across component bindings while isolating server requests', async () => {
        const bindings: FrontendContext[] = [];
        const Probe = defineComponent({

            /**
             * Capture the actual useFrontend binding created for each rendered probe component.
             * Return an inert span renderer so assertions can compare feature API identity across bindings and SSR
             * applications.
             * The method manufactures no context or API owner and performs no HTTP delivery.
             */
            setup() {
                bindings.push(useFrontend());
                return () => h('span', 'Feature owner probe');
            },
        });
        const OwnerFixture = defineComponent({

            /**
             * Render two real probe components under the same application owner.
             * Their separate library bindings let the case inspect stable per-transport feature API sharing.
             * The wrapper adds no replacement context, routing or validator behavior.
             */
            render: () => h('section', [h(Probe), h(Probe)])});
        const first = createFrontendApp({session}, false);
        const second = createFrontendApp({session}, false);
        try {
            for (const application of [first, second]) {
                application.router.addRoute({path, component: OwnerFixture});
                await application.router.push(path);
                await renderToString(application.app);
            }
            expect(bindings).toHaveLength(4);

            // The real library creates a translation wrapper per component. API ownership
            // belongs to the stable transport instead of those short-lived wrappers.
            expect(bindings[0]).not.toBe(bindings[1]);
            expect(usePackingApi(bindings[0]!)).toBe(usePackingApi(bindings[1]!));
            expect(usePackingApi(bindings[2]!)).toBe(usePackingApi(bindings[3]!));
            expect(usePackingApi(bindings[0]!)).not.toBe(usePackingApi(bindings[2]!));

            // Each feature resolver owns a separate cache even with the same
            // constructor. Test that actual generic boundary without loading
            // seven unrelated API/validator graphs into this binding fixture.
            const independent = createFeatureApiResolver(PackingApi);
            expect(independent(bindings[0]!)).toBe(independent(bindings[1]!));
            expect(independent(bindings[0]!)).not.toBe(usePackingApi(bindings[0]!));
            expect(independent(bindings[0]!)).not.toBe(independent(bindings[2]!));
        } finally { first.context.start()(); second.context.start()(); }
    });

    it('hydrates the real application and refreshes library translations without replacing draft input', async () => {
        const profiles = [{id: '11111111-1111-4111-8111-111111111111', name: 'First profile'},
        {id: '22222222-2222-4222-8222-222222222222', name: 'Second profile'}];
        const account: SessionViewContract = {...session, kind: 'account', profiles,
            activeProfile: profiles[0]!, logoutUrl: '/users/logout'};
        const bootstrap = {session: account, initialUrl: path};
        const server = createFrontendApp(bootstrap, false);
        server.router.addRoute({path, component: Fixture});
        await server.router.push(path);
        const html = await renderToString(server.app);
        server.context.start()();
        document.body.innerHTML = `<div id="binding-app">${html}</div>`;
        window.history.replaceState({}, '', path);
        const warnings = vi.spyOn(console, 'warn');
        const errors = vi.spyOn(console, 'error');
        const browser = createFrontendApp(bootstrap, true);
        browser.router.addRoute({path, component: Fixture});
        try {
            await browser.router.push(path);
            await browser.router.isReady();
            browser.app.mount('#binding-app');
            expect(document.querySelector('header form')).toBeNull();
            expect(document.querySelector('header')?.textContent).toContain('First profile');
            browser.context.hydrated.value = true;
            await nextTick();
            const submit = document.querySelector<HTMLButtonElement>('header form button[type="submit"]')!;
            expect(submit).not.toBeNull();
            expect(submit.form?.getAttribute('method')).toBeNull();
            expect(submit.form?.getAttribute('action')).toBeNull();
            expect(document.querySelector('a[href="/users/profile/manage"]')).not.toBeNull();
            expect(document.querySelector('#frontend-profile')).toBeNull();
            const input = document.getElementById('binding-draft') as HTMLInputElement;
            input.value = 'My unfinished edit';
            input.dispatchEvent(new Event('input', {bubbles: true}));
            await nextTick();
            expect(document.getElementById('binding-message')?.textContent).toBe('Save');

            // This event belongs to the actual selected library binding, rather than our locale ref.
            browser.context.i18next.addResource('en', 'ui', 'common.save', 'Save edited translation');
            browser.context.i18next.addResource('en', 'ui', 'state.lastSuccessfulRefresh', 'Freshness edited: {{time}}');
            browser.context.i18next.addResource('en', 'ui', 'state.retryAvailableAt', 'Retry edited: {{time}}');
            browser.context.i18next.addResource('en', 'api', 'errors.VALIDATION_FAILED', 'Query issue edited translation');
            await nextTick();
            await nextTick();
            expect(document.getElementById('binding-message')?.textContent).toBe('Save edited translation');
            expect(document.querySelector('#binding-read-notice [data-last-successful-refresh]')?.textContent).toContain('Freshness edited:');
            expect(document.querySelector('#binding-read-notice [data-read-retry-at]')?.textContent).toContain('Retry edited:');
            expect(document.querySelector('#binding-read-notice [data-read-issue]')?.textContent).toBe('Query issue edited translation');
            browser.context.locale.value = 'de';
            await nextTick();
            await nextTick();
            expect(document.getElementById('binding-message')?.textContent).toBe('Speichern');
            expect(document.querySelector('header form button[type="submit"]')).toBe(submit);
            expect(document.getElementById('binding-draft')).toBe(input);
            expect(input.value).toBe('My unfinished edit');
            expect(warnings.mock.calls.flat().join(' ')).not.toContain('Hydration');
            expect(errors.mock.calls.flat().join(' ')).not.toContain('Hydration');
        } finally { browser.app.unmount(); browser.context.start()(); }
        const nextServer = createFrontendApp(bootstrap, false);
        expect(nextServer.context.messages.value.t('common.save')).toBe('Save');
        nextServer.context.start()();
    });
});
