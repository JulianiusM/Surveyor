/**
 * Mounts actual Event UI consumers with the production request-local context, router, query client and localization
 * owners.
 * Only HTTP delivery is supplied by each case; generated session fixtures and normal response headers preserve the
 * browser-side decoding boundary.
 * Returned disposal unmounts the component, cancels/clears queries and retires update/history owners; a rejected
 * post-mount promise flush also invokes it.
 * Button lookup observes actual rendered controls; these client fixtures do not establish backend authentication or
 * database behavior.
 */

import type {TestValueCallback, TestValueConsumer} from '../../src/types/tests/TestTypes';
import type {FrontendContext} from '../../src/types/browser/FrontendUiTypes';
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

/**
 * Serialize the supplied controlled value into a JSON Response carrying this fixture actor's context header.
 * Retain normal browser response construction so real component/API decoding still sees its expected wire boundary.
 * This helper supplies delivery bytes only and performs no validation, authentication or domain calculation.
 */
export function frontendEventJson(value: unknown): Response {
    return new Response(JSON.stringify(value), {headers: {'Content-Type': 'application/json',
            'X-Surveyor-Context': createFrontendEventSession().context}});
}

/**
 * Mount the selected real component, optionally inside the actual application shell, with private
 * context/router/query/localization owners.
 * Delegate only outgoing HTTP delivery to the supplied handler, apply explicit props and allow the caller to prepare
 * controlled context state before mounting.
 * Return actual wrappers and disposal; if the post-mount promise flush rejects, retire owned resources before
 * propagating that error.
 */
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

    /**
     * Unmount this component before canceling its actual query work.
     * Always clear the query client, dispose update coordination and destroy memory history even if cancellation
     * rejects.
     * This retires local observers and browser fixture state without replaying commands or altering backend records.
     */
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

/**
 * Find the first actual rendered button whose trimmed visible text equals the requested label.
 * Assert existence with that label before returning its real wrapper for ordinary click interaction.
 * The helper creates no control, changes no disabled state and does not substitute a feature action.
 */
export function frontendEventButton(root: Pick<ReturnType<typeof mount>, 'findAll'>, label: string) {
    const found = root.findAll('button').find(item => item.text().trim() === label);
    expect(found, label).toBeDefined();
    return found!;
}
