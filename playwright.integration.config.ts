/**
 * Configures browser integration against Surveyor's source-runtime development renderer and real backend.
 * Ordinary callers supply an already owned server/schema; complete orchestration may explicitly request
 * this configuration's separate managed source-server lifetime. Neither loading this file nor choosing
 * the existing-server mode initializes a database. Built-application system acceptance remains with E2E.
 */

import {defineConfig, devices, type ReporterDescription} from '@playwright/test';
import * as dotenv from 'dotenv';

// Selecting this configuration explicitly selects source-runtime integration.
// Loading configuration does not initialize or alter its schema.
dotenv.config({path: process.env.E2E_DOTENV_FILE ?? '.env.e2e'});

const reporters: ReporterDescription[] = [['list'], ['html', {open: 'never',
    outputFolder: process.env.PLAYWRIGHT_HTML_OUTPUT_DIR ?? 'playwright-report/browser-integration'}]];
if (process.env.PLAYWRIGHT_JUNIT_OUTPUT) reporters.push(['junit', {outputFile: process.env.PLAYWRIGHT_JUNIT_OUTPUT}]);
if (process.env.PLAYWRIGHT_JSON_OUTPUT_FILE) reporters.push(['json', {outputFile: process.env.PLAYWRIGHT_JSON_OUTPUT_FILE}]);

// Ordinary source-runtime integration uses the caller's development server and
// disposable schema. The explicit managed mode below instead initializes that
// selected E2E schema and starts its own source server for this browser lifetime.
export default defineConfig({
    testDir: 'tests/integration/browser',
    testMatch: '**/*.spec.ts',
    outputDir: 'test-results/browser-integration',
    timeout: 30_000,
    expect: {timeout: 5_000},
    fullyParallel: false,
    workers: 1,
    reporter: reporters,

    // Complete/nightly orchestration opts into one owned source-server lifetime.
    // Explicit ordinary integration callers may still provide their own server.
    webServer: process.env.SURVEYOR_MANAGED_SOURCE_TEST === '1' ? {
        command: 'npm run e2e:prepare && node -r ts-node/register/transpile-only src/backend/server.ts',
        url: (process.env.ROOT_URL ?? `http://localhost:${process.env.APP_PORT ?? '3001'}`) + '/healthz',
        reuseExistingServer: false,
        timeout: 180_000,
        stdout: 'pipe', stderr: 'pipe',

        // E2E settings retain disposable DB/uploads/SMTP while explicitly enabling source rendering.
        env: {NODE_ENV: 'e2e', TS_NODE_PROJECT: 'tsconfig.server.json', SURVEYOR_FRONTEND_DEV: '1',
            E2E_SMTP_HOST: '127.0.0.1', E2E_SMTP_PORT: '1', E2E_SMTP_SECURE: 'false', E2E_SMTP_POOL: 'false'},
    } : undefined,
    use: {

        // Preserve the existing selected-server URL; no implicit built-server
        // startup can replace the caller's owned development target.
        baseURL: process.env.ROOT_URL ?? `http://localhost:${process.env.APP_PORT ?? '3001'}`,
        extraHTTPHeaders: {Connection: 'close'},
        trace: 'on-first-retry',
        screenshot: 'only-on-failure',
        video: 'off',
    },
    projects: [{name: 'chromium-integration', use: {...devices['Desktop Chrome']}}],
});
