/**
 * Provides real-browser hydration readiness and explicitly released delivery gates for integrated/client browser
 * tests.
 * Readiness observes the actual app container marker, while independent promises let cases hold genuine responses or
 * modules through a known lifecycle.
 * This owner neither creates an application nor replaces production mutation or persistence decisions.
 */

import type {TestVoidCallback} from '../../src/types/tests/TestTypes';
import type {FrontendDynamicKeywordsCreateBrowserReadGatePromiseRelease} from '../../src/types/tests/TestFrontendTypes';

import type {Page} from '@playwright/test';

/**
 * Wait until the actual application container reports completed client hydration on the supplied browser Page.
 * Visible SSR markup and enabled controls are insufficient because they may precede client event ownership.
 * This establishes readiness only; consuming tests must still assert the requested behavior and delivery outcomes.
 */
export async function waitForFrontendHydration(page: Page): Promise<void> {
    await page.waitForFunction(frontendMounted);
}

/**
 * Inspect the application container's completed-hydration marker inside the browser realm.
 * Playwright serializes this zero-argument callback, so it reads only browser document state and captures no
 * test-process variables.
 * Return false for an absent container or an incomplete marker rather than infer readiness from painted content.
 */
function frontendMounted(): boolean {
    const container = document.getElementById('surveyor-frontend');
    return container?.getAttribute('data-frontend-hydrated') === 'true';
}

/**
 * Create one test-owned promise and explicit release function for holding real browser delivery.
 * Callers await/release that promise around genuine responses or modules instead of inventing product delays or
 * replacing decoded data.
 * Each invocation has an independent gate and performs no browser request or timer scheduling.
 */
export function createBrowserReadGate(): FrontendDynamicKeywordsCreateBrowserReadGatePromiseRelease {
    let release!: TestVoidCallback;
    const promise = new Promise<void>(rememberRelease);
    return {promise, release};

    /**
     * Capture this gate's promise resolver for the returned release function.
     * The supplied callback belongs only to the newly created promise; retaining it does not dispatch work or release
     * any other test's gate.
     */
    function rememberRelease(resolve: TestVoidCallback): void {
        release = resolve;
    }
}
