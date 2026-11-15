/**
 * Configures isolated real-browser tests of the built frontend without an application or database process.
 * Each client fixture owns its documents, assets and response substitutions, so this runner exercises
 * browser rendering/interaction rather than backend authorization or complete system workflows.
 * Browser concurrency, retained failure diagnostics and explicit report destinations belong to this runner;
 * genuine built-server journeys stay in the separate E2E configuration.
 */

import type {ReporterDescription} from '@playwright/test';
import {defineConfig, devices} from '@playwright/test';

// Client browser fixtures own every document/asset/read response. This runner
// deliberately has no application process, environment loader or database setup;
// genuine built-server workflows remain in the separate E2E runner.
const isCi = process.env.CI === 'true' || process.env.CI === '1';
const reporters: ReporterDescription[] = [[isCi ? 'line' : 'list'], ['html', {
    open: 'never', outputFolder: process.env.PLAYWRIGHT_HTML_OUTPUT_DIR ?? 'playwright-report/frontend',
}]];
if (process.env.PLAYWRIGHT_JUNIT_OUTPUT) {
    reporters.push(['junit', {outputFile: process.env.PLAYWRIGHT_JUNIT_OUTPUT}]);
}
if (process.env.PLAYWRIGHT_JSON_OUTPUT_FILE) reporters.push(['json', {outputFile: process.env.PLAYWRIGHT_JSON_OUTPUT_FILE}]);

export default defineConfig({
    testDir: 'tests/frontend/browser',
    testMatch: '**/*.spec.ts',
    outputDir: 'test-results/frontend',
    timeout: 30_000,
    expect: {timeout: 5_000},
    fullyParallel: true,
    workers: process.platform === 'win32' ? 1 : 2,
    reporter: reporters,
    use: {
        baseURL: 'http://surveyor-client.test',

        // A fixture must never depend on an application or an external resource.
        // Asset delivery and refusal of commands remain explicit in each fixture.
        serviceWorkers: 'block',
        trace: 'on-first-retry',
        screenshot: 'only-on-failure',
        video: 'off',
    },
    projects: [{name: 'chromium-client', use: {...devices['Desktop Chrome']}}],
});
