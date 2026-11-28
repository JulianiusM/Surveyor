/**
 * Provides explicitly controlled asynchronous boundaries for real mounted frontend behavior tests.
 * Lazy module imports and Vue promise reactions can be drained without resolving independently held HTTP delivery.
 * Each deferred response belongs to one request, so tests can observe pending, retired and completed states in a
 * deliberate order.
 * This helper creates no application, browser context, test-owned delay, fake-clock advancement or network dispatch.
 */

import type {TestValueConsumer} from '../../src/types/tests/TestTypes';
import {flushPromises} from '@vue/test-utils';
import {vi} from 'vitest';

/**
 * Wait for currently pending real lazy imports and Vue's queued promise reactions to settle.
 * Outstanding HTTP promises are deliberately left pending so concurrency cases retain control of delivery.
 * The helper needs no mounted application and advances no fake clock or network fixture.
 */
export async function flushFrontendPromises(): Promise<void> {
    await vi.dynamicImportSettled();
    await flushPromises();
}

/**
 * Create one unresolved HTTP Response promise with its own externally controlled resolver.
 * Callers choose when the real component's pending request receives a response; this helper dispatches no request and
 * schedules no timer.
 * Each call has an independent promise/resolver pair so one case cannot settle another request by accident.
 */
export function deferredResponse() {
    let resolveResponse!: TestValueConsumer<Response>;

    // Expose only this invocation's resolver; callers decide when delivery may finish.
    const response = new Promise<Response>(

        /**
         * Capture this promise executor's resolver for the enclosing deferred HTTP response fixture.
         * Assign only the resolver provided by native Promise construction; leave the Response promise pending.
         * The caller controls delivery later through the returned resolve function, without a timer or network dispatch.
         */
        function captureResponse(resolve) { resolveResponse = resolve; });
    return {response, resolve: resolveResponse};
}
