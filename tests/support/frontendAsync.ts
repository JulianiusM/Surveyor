import {flushPromises} from '@vue/test-utils';
import {vi} from 'vitest';

/** Drain real lazy imports before observing their resulting Vue state.
 * Outstanding HTTP promises stay outstanding for concurrency tests. This shared
 * async boundary requires no mounted application, routes or domain fixtures. */
export async function flushFrontendPromises(): Promise<void> {
    await vi.dynamicImportSettled();
    await flushPromises();
}
