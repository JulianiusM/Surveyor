// @vitest-environment happy-dom

/**
 * Exercises authored-node translations through the actual RichMessage component, selected Vue binding and
 * request-local catalogs.
 * Mounted cases retain scalar zero, caller-owned emphasis and literal untrusted slot text across language changes
 * without creating HTML from translation placeholders.
 * Concurrent SSR instances verify independent English/German node placement; each fixture releases its component/query
 * state and starts no application server or network request.
 */


import type {SessionViewContract} from '../../src/types/shared/ApiSchemas';
import type {TestNamedRow, TestVoidCallback} from '../../src/types/tests/TestTypes';

import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';
import {afterEach, describe, expect, it} from 'vitest';
import {mount} from '@vue/test-utils';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import {createSSRApp, h} from 'vue';
import {renderToString} from 'vue/server-renderer';
import I18NextVue from 'i18next-vue';
import {createFrontendContext, frontendContextKey} from '../../src/frontend/app/context';
import RichMessage from '../../src/frontend/components/feedback/RichMessage.vue';
import RichMessageHint from '../fixtures/RichMessageHint.vue';

const session: SessionViewContract = {kind: 'anonymous', context: null, csrfToken: null, locale: 'en',
    deployment: {buildId: 'fixture', apiCompatibility}, activeProfile: null, profiles: [],
    loginUrl: '/users/login', logoutUrl: null, shell: {version: 'test', imprintUrl: '/imprint', privacyPolicyUrl: '/privacy',
        localLoginEnabled: true, oidcEnabled: false, oidcName: 'SSO'}};
const releases: Array<TestVoidCallback> = [];
afterEach(() => { for (const release of releases.splice(0)) release(); });

/**
 * Mount the actual RichMessage with an independent context, real i18next-vue plugin and one authored emphasis slot.
 * Supply a zero assignment count and fixed requirement so assertions can distinguish scalar interpolation from node
 * placement.
 * Register unmount/query cleanup with the suite and return the real wrapper/context for reactive language changes.
 */
function mounted() {

    // Bind one real message instance to its own translator and caller-authored node.
    const context = createFrontendContext({session}, false);
    const wrapper = mount(RichMessage, {props: {message: 'activity.progressComplete', parameters: {assigned: 0, required: 2}},
        slots: {

            /**
             * Supply the caller-authored strong node for the real RichMessage done slot.
             * Return one literal Complete label while translation owns the surrounding words and scalar interpolation.
             * The component must preserve this node across locale changes without turning message placeholders into HTML.
             */
            done: () => [h('strong', 'Complete')]}, global: {plugins: [[I18NextVue, {i18next: context.i18next}]],
            provide: {[frontendContextKey as symbol]: context}}});

    // Unmount before retiring this context's query state after the enclosing case.
    releases.push(() => { wrapper.unmount(); context.queryClient.clear(); });
    return {wrapper, context};
}

describe('declared authored-node translations', () => {
    it('preserves zero scalar text, authored emphasis and live language changes', async () => {
        const {wrapper, context} = mounted();
        expect(() => context.messages.value.t('app.activeProfile', {} as TestNamedRow))
            .toThrow('Missing translation parameter: name');
        expect(wrapper.get('strong').element.parentElement!.textContent).toBe('Complete 0 of 2 required slots covered.');
        expect(wrapper.findAll('strong')).toHaveLength(1);
        context.locale.value = 'de';
        await flushPromises();
        expect(wrapper.get('strong').element.parentElement!.textContent).toBe('Complete 0 von 2 erforderlichen Aktivitäten abgedeckt.');
        expect(wrapper.get('strong').text()).toBe('Complete');
        expect(wrapper.findAll('img, script')).toHaveLength(0);
    });

    it('keeps slot content literal even when user text resembles placeholders or HTML', () => {
        const text = '{done}<img src=x onerror=alert(1)>';
        const context = createFrontendContext({session}, false);
        const wrapper = mount(RichMessage, {props: {message: 'activity.recommendations.scheduleHint', parameters: {}},
            slots: {

                /**
                 * Supply the literal untrusted-looking text inside one caller-authored badge span.
                 * Vue creates an ordinary text child, allowing the case to reject accidental img creation or placeholder
                 * reinterpretation.
                 * The slot does not sanitize or translate the string on behalf of RichMessage.
                 */
                add: () => [h('span', {class: 'badge'}, text)]}, global: {plugins: [[I18NextVue, {i18next: context.i18next}]],
                provide: {[frontendContextKey as symbol]: context}}});
        releases.push(() => { wrapper.unmount(); context.queryClient.clear(); });
        expect(wrapper.get('.badge').text()).toBe(text);
        expect(wrapper.find('img').exists()).toBe(false);
        expect(wrapper.text()).not.toContain('{add}');
    });

    it('lets each catalog place the same authored node without shared SSR locale state', async () => {

        // Render independent real application contexts concurrently, then compare each catalogue's node placement.
        // Shared English/German state would change the public output even though both use the same authored component.
        const outputs = await Promise.all(['en', 'de'].map(async locale => {
            const context = createFrontendContext({session: {...session, locale}}, false);
            const app = createSSRApp(RichMessageHint);
            app.use(I18NextVue, {i18next: context.i18next});
            app.provide(frontendContextKey, context);
            try { return await renderToString(app); } finally { context.queryClient.clear(); }
        }));

        // Vue's fragment comments carry hydration boundaries, not visible text.
        const visible = outputs.map(html => html.replaceAll('<!--[-->', '').replaceAll('<!--]-->', ''));
        expect(visible[0]).toContain('using the <b>+</b> buttons.');
        expect(visible[1]).toContain('mit den <b>+</b>-Schaltflächen');
    });
});
