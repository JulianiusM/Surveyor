import type {TestValueConsumer} from '../../src/types/TestTypes';
import {flushPromises} from '@vue/test-utils';
import {vi} from 'vitest';

/** Drain real lazy imports before observing their resulting Vue state.
 * Outstanding HTTP promises stay outstanding for concurrency tests. This shared
 * async boundary requires no mounted application, routes or domain fixtures. */
export async function flushFrontendPromises(): Promise<void> {
    await vi.dynamicImportSettled();
    await flushPromises();
}

/** Hold a single network response while the real component owns its pending lifetime. */
export function deferredResponse() {
    let resolveResponse!: TestValueConsumer<Response>;

    // Expose only this invocation's resolver; callers decide when delivery may finish.
    const response = new Promise<Response>(function captureResponse(resolve) { resolveResponse = resolve; });
    return {response, resolve: resolveResponse};
}
