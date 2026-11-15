/**
 * Configures the built-application system witness with both local and OIDC login disabled.
 * It reuses the ordinary guarded E2E initializer, HTTP/session setup and report contracts while selecting
 * one opposite-authentication workflow and a separate sequential server lifetime. This runner must not
 * reset a schema concurrently with the normal E2E owner and does not replace application admission logic.
 */

import {defineConfig, type ReporterDescription} from '@playwright/test';
import base from './playwright.config';

// Reuse the built application's guarded initializer and ordinary session/HTTP setup.
// This runner owns a sequential server lifetime with authentication explicitly disabled;
// it must never share a simultaneously resetting schema with the ordinary E2E runner.
const server = base.webServer;
if (!server || Array.isArray(server)) throw new Error('The disabled-authentication runner requires the shared built server setup');

// Keep the shared reporters and explicit CI destinations, with a separate local HTML report.
const reporters = Array.isArray(base.reporter) ? base.reporter.map<ReporterDescription>(reporter => reporter[0] === 'html'
    ? ['html', {...reporter[1], outputFolder: process.env.PLAYWRIGHT_HTML_OUTPUT_DIR ?? 'playwright-report/authentication-disabled'}]
    : reporter) : base.reporter;

export default defineConfig({
    ...base,
    testMatch: '**/frontend-authentication-disabled.spec.ts',
    testIgnore: [],
    outputDir: 'test-results/authentication-disabled',
    reporter: reporters,
    workers: 1,
    webServer: {
        ...server,
        env: {...server.env, E2E_LOCAL_LOGIN_ENABLED: 'false', E2E_OIDC_ENABLED: 'false'},
    },
});
