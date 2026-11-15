// @vitest-environment happy-dom

/**
 * Exercises shared read-failure presentation through real StatusNotice, Teleport and per-application notice ownership.
 * Controlled visible inputs distinguish the same Error identity from later independent failures and prevent
 * cross-application deduplication.
 * Cases retain actual freshness/retry times while host availability, hiding and disclosure move one existing notice;
 * supplied geometry compensates only for the test DOM's absent layout.
 */

import type {TestVoidCallback} from '../../src/types/tests/TestTypes';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {mount} from '@vue/test-utils';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import {defineComponent, provide, ref, shallowRef} from 'vue';
import I18NextVue from 'i18next-vue';
import {createFrontendContext, frontendContextKey} from '../../src/frontend/app/context';
import {noticeTargetKey} from '../../src/frontend/composables/commands/feedback';
import StatusNotice from '../../src/frontend/components/feedback/StatusNotice.vue';
import {createFrontendEventSession} from '../factories/frontendEventFactory';

const cleanups: Array<TestVoidCallback> = [];
afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
});

/**
 * Mount real local/common read notices with controlled error references and a conditionally available Teleport target.
 * Supply only nonempty visible geometry; production hidden-ancestor and per-application ownership checks remain
 * active.
 * Return mutable input refs and the actual wrapper/context after flush, registering unmount/query cleanup with the
 * suite.
 */
async function mounted(initialError: Error | null, ready = true) {

    // Happy DOM has no layout. Supply visible geometry while the production
    // helper still checks hidden/disclosed ancestors independently.
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);

    // Keep error identity and host disclosure under explicit test control while
    // the real notice owner decides which presentation remains visible.
    const context = createFrontendContext({session: createFrontendEventSession()}, true);
    context.hydrated.value = true;
    const readError = shallowRef(initialError);
    const commonError = shallowRef(initialError);
    const common = ref(true);
    const hostReady = ref(ready);
    const source = defineComponent({components: {StatusNotice},

        /**
         * Provide this controlled host's target element ref through the real noticeTarget injection key.
         * Expose the enclosing error/common/readiness refs to the fixture template so cases can change presentation
         * ownership.
         * The setup does not implement notice deduplication or replace the production component's lifecycle.
         */
        setup() {
            const target = ref<HTMLElement | null>(null);
            provide(noticeTargetKey, target);
            return {readError, commonError, common, hostReady, target};
        }, template: '<section><div v-if="hostReady" ref="target" data-frontend-notices></div>'
            + '<StatusNotice class="local-read" :read-error="readError" :last-updated-at="1700000000000" :retry-at="1900000000000">Ordinary read</StatusNotice>'
            + '<StatusNotice v-if="common" class="common-read" placement="notification" :read-error="commonError">Confirmed action; read failed</StatusNotice></section>'});

    // Mount the real Teleport/notice lifecycle with the context's translator;
    // cleanup releases that lifecycle before clearing its query state.
    const wrapper = mount(source, {attachTo: document.body, global: {
            plugins: [[I18NextVue, {i18next: context.i18next}]], provide: {[frontendContextKey as symbol]: context},
        }});
    cleanups.push(() => { wrapper.unmount(); context.queryClient.clear(); });
    await flushPromises();
    return {wrapper, context, readError, commonError, common, hostReady};
}

describe('Common read-failure presentation ownership', () => {
    it('presents the same failed GET once with its actual query freshness and deadline', async () => {
        const {wrapper, readError, commonError} = await mounted(null);
        expect(wrapper.find('.local-read').exists()).toBe(true);
        expect(wrapper.find('.common-read').exists()).toBe(true);
        const failure = new Error('Private transport text');
        readError.value = failure;
        commonError.value = failure;
        await flushPromises();
        expect(wrapper.find('.local-read').exists()).toBe(false);
        const common = wrapper.get('[data-frontend-notices] .common-read');
        expect(common.get('[data-last-successful-refresh] time').attributes('datetime')).toBe(new Date(1700000000000).toISOString());
        expect(common.get('[data-read-retry-at] time').attributes('datetime')).toBe(new Date(1900000000000).toISOString());
        expect(wrapper.findAll('.status-notice')).toHaveLength(1);
        expect(wrapper.text()).not.toContain('Private transport text');
    });

    it('keeps a later independent failure visible and restores ordinary recovery after common unmount', async () => {
        const {wrapper, readError, common} = await mounted(new Error('First failed GET'));
        readError.value = new Error('First failed GET');
        await flushPromises();

        // Equal text or error category cannot join independently failed reads.
        expect(wrapper.find('.local-read').exists()).toBe(true);
        expect(wrapper.find('.common-read').exists()).toBe(true);
        common.value = false;
        await flushPromises();
        expect(wrapper.find('.common-read').exists()).toBe(false);
        expect(wrapper.get('.local-read').text()).toContain('Ordinary read');
    });

    it('restores the ordinary warning when its matching common host is hidden and deduplicates again on disclosure', async () => {
        const {wrapper} = await mounted(new Error('Failed GET'));
        const host = wrapper.get<HTMLElement>('[data-frontend-notices]');
        expect(wrapper.find('.local-read').exists()).toBe(false);
        host.element.hidden = true;
        await flushPromises();
        expect(wrapper.find('.local-read').exists()).toBe(true);
        host.element.hidden = false;
        await flushPromises();
        expect(wrapper.find('.local-read').exists()).toBe(false);

        // Happy DOM does not compute display geometry; aria-hidden exercises
        // the production ancestor check independently of the hidden attribute.
        host.element.setAttribute('aria-hidden', 'true');
        await flushPromises();
        expect(wrapper.find('.local-read').exists()).toBe(true);
    });

    it('keeps one visible presentation while the common host becomes available', async () => {
        const {wrapper, hostReady, common} = await mounted(new Error('Failed GET'), false);
        expect(wrapper.find('.local-read').exists()).toBe(false);
        const notice = wrapper.get('.common-read').element;
        hostReady.value = true;
        await flushPromises();
        expect(wrapper.get('[data-frontend-notices] .common-read').element).toBe(notice);
        expect(wrapper.findAll('.status-notice')).toHaveLength(1);
        common.value = false;
        await flushPromises();
        expect(wrapper.find('.local-read').exists()).toBe(true);
    });

    it('does not deduplicate another application that received the same Error object', async () => {
        const failure = new Error('Shared external failure identity');
        const first = await mounted(failure);
        const second = await mounted(failure);
        second.common.value = false;
        await flushPromises();
        expect(first.wrapper.find('.local-read').exists()).toBe(false);
        expect(second.wrapper.find('.local-read').exists()).toBe(true);
    });
});
