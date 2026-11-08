import type {TestValueCallback, TestValueConsumer} from '../../src/types/TestTypes';
import type {FrontendContext} from '../../src/types/FrontendUiTypes';
import type {Component} from 'vue';
import {expect, vi} from 'vitest';
import {mount} from '@vue/test-utils';
import {defineComponent} from 'vue';
import {createMemoryHistory, createRouter} from 'vue-router';
import {VueQueryPlugin} from '@tanstack/vue-query';
import I18NextVue from 'i18next-vue';
import {createFrontendContext, frontendContextKey} from '../../src/frontend/app/context';
import {createFrontendEventSession, frontendEventId} from '../factories/frontendEventFactory';
import {flushFrontendPromises} from '../support/frontendAsync';

/** Return a normal admitted wire response; tests replace no decoder or production owner. */
export function frontendEventJson(value: unknown): Response {
    return new Response(JSON.stringify(value), {headers: {'Content-Type': 'application/json',
            'X-Surveyor-Context': createFrontendEventSession().context}});
}

/** Mount the actual Event consumer with request-local identity, routing and query owners.
 * Only HTTP is supplied by the test; disposal retires all observers and held reads. */
export async function mountFrontendEvent(component: Component, handler: TestValueCallback<Request, Promise<Response>>,
    props: Record<string, unknown>, path = `/event/${frontendEventId}`, withShell = false,
    prepare?: TestValueConsumer<FrontendContext>) {
    const request = vi.fn((input: RequestInfo | URL) => handler(input as Request));
    const context = createFrontendContext({session: createFrontendEventSession()}, true, request);
    context.hydrated.value = true;
    context.visible.value = true;
    prepare?.(context);
    const router = createRouter({history: createMemoryHistory(), routes: [
            {path: '/event/:eventId', component: withShell ? component : defineComponent({template: '<p>Event host</p>'}),
                props: withShell ? () => props : undefined},
            {path: '/packing/:listId', component: defineComponent({template: '<p>Packing destination</p>'})},
        ]});
    await router.push(path);
    const root = withShell ? (await import('../../src/frontend/app/App.vue')).default : component;
    const wrapper = mount(root, {props: withShell ? undefined : props, attachTo: document.body, global: {
            plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}], [I18NextVue, {i18next: context.i18next}]],
            provide: {[frontendContextKey as symbol]: context},
        }});
    async function dispose(): Promise<void> {
        wrapper.unmount();
        try { await context.queryClient.cancelQueries(); }
        finally {
            context.queryClient.clear();
            context.updates.dispose();
            router.options.history.destroy();
        }
    }
    try { await flushFrontendPromises(); }
    catch (error) { await dispose(); throw error; }
    return {wrapper, request, context, router, dispose};
}

/** Read visible action names through the component's actual public controls. */
export function frontendEventButton(root: Pick<ReturnType<typeof mount>, 'findAll'>, label: string) {
    const found = root.findAll('button').find(item => item.text().trim() === label);
    expect(found, label).toBeDefined();
    return found!;
}
