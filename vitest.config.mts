/**
 * Configures application unit/frontend and server integration execution through Vitest.
 * Database-free files retain isolated concurrent workers; persistence files share one serialized owner
 * of the guarded test schema. Source-browser and built-browser workflows use their own Playwright runners.
 * Shared environment loading precedes application imports, while timezone, generated-validator loading,
 * native worker transport and coverage settings preserve the same production boundaries on each platform.
 */

import {defineConfig} from 'vitest/config';
import {ForksPoolWorker} from 'vitest/node';
import type {PoolOptions, PoolRunnerInitializer} from 'vitest/node';
import vue from '@vitejs/plugin-vue';
import suitePolicy from './tests/suites.json';
import {fileURLToPath} from 'node:url';

const ipcForksName = 'forks-ipc';

// Only this checkout's already compiled browser validators bypass another Vite
// transform. Policy/index loaders, authored sources and temporary generator
// trees retain ordinary transformation, mocking and file isolation.
const compiledBrowserDirectory = fileURLToPath(new URL('./.generated/api/v1/browser/', import.meta.url)).replace(/\\/gu, '/');
const compiledBrowserModule = new RegExp('^(?:/@fs/)?' + compiledBrowserDirectory.split('/')
    .map(part => part.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('[\\\\/]') + '[^\\\\/]+\\.mjs(?:\\?.*)?$');

/**
 * Adapts Vitest's existing fork worker to deliver transformed modules through its ordinary IPC channel.
 * Process isolation, inherited entry points and lifecycle remain framework-owned; only optional filesystem
 * transport is disabled for the measured Windows configuration. The experimental worker extension needs
 * review when Vitest changes, rather than becoming an alternative test runner or a reduced isolation mode.
 */
class IpcForksWorker extends ForksPoolWorker {

    // Match the public factory identity so explicit non-isolated runs can reuse
    // workers through Vitest's ordinary equality check as well.
    override readonly name = ipcForksName;

    // Atomic file publication is valid for file transport, but each rename is
    // costly on the measured Windows host. IPC removes that transport entirely.
    override readonly cacheFs = false;
}

// A unique matching factory/worker name selects the public extension point;
// the inherited fork entrypoint, serialization and process lifecycle stay intact.
const ipcForks: PoolRunnerInitializer = {
    name: ipcForksName,

    /**
     * Construct one IPC-configured native fork worker from Vitest's supplied pool options.
     * Returning the existing framework subclass preserves ordinary worker acquisition, isolation and cleanup.
     */
    createPoolWorker(options: PoolOptions): ForksPoolWorker {
        return new IpcForksWorker(options);
    },
};

// Node threads inherit the process timezone before Vitest applies test.env.
// Establish the existing UTC test contract before workers start, including on
// Windows; the per-worker value below also keeps that contract explicit.
process.env.TZ = 'UTC';

// Genuine server-component integration without persistence belongs to the
// database-free project only. One inventory drives both project selections.
const databaseFreeIntegrationFiles = suitePolicy.databaseFreeIntegration;
const tier = process.env.SURVEYOR_TEST_TIER ?? 'full';
if (!['ci', 'full'].includes(tier)) throw new Error('SURVEYOR_TEST_TIER must be ci or full');

// Only reviewed expensive historical/compiler files leave routine CI; full discovery stays complete.
const nightlyFiles = tier === 'ci' ? Object.keys(suitePolicy.nightlyVitest) : [];

export default defineConfig({

    // Concurrent complete-run parents own separate result and optimizer caches.
    cacheDir: process.env.SURVEYOR_VITEST_CACHE_DIR,
    plugins: [vue()],
    test: {
        globals: false,

        // Vitest 5 defaults to clearing history before each test. Preserve the
        // existing suites' explicitly managed mocks, including beforeAll reads.
        clearMocks: false,
        environment: 'node',

        // Installed SSR artifacts already contain the release's compiled graph.
        // Load them through Node as production does; re-transforming that graph
        // delays real integration setup and changes its module-loading boundary.
        // Authored application sources keep ordinary Vitest transformation/isolation.
        server: {deps: {external: [/[\\/]dist[\\/]frontend-server[\\/]/, compiledBrowserModule]}},

        // Date fixtures and the database contract use UTC, as CI already does.
        // Apply that contract in each worker so a developer's local zone cannot
        // turn an unchanged serializer into a misleading regression failure.
        env: {TZ: 'UTC'},

        // Database-free files have isolated workers and restore their own globals.
        // Bound concurrency for ordinary two-core CI runners instead of serializing
        // those files behind a restriction required only by the shared test schema.
        isolate: true,

        // Full threaded runs on Windows have exited inside the native runtime
        // without a test result (0xC0000409). Separate processes contain each
        // worker's native state there; Linux CI retains its measured thread
        // performance. Both pools keep fresh file isolation and the same bounded
        // concurrency; database-backed files still own one resetter at a time.
        pool: process.platform === 'win32' ? ipcForks : 'threads',
        maxWorkers: 2,
        hookTimeout: 30_000,
        setupFiles: ['tests/env.load.ts'],
        projects: [
            {
                extends: true,
                test: {
                    name: 'database-free',
                    include: ['tests/unit/**/*.spec.ts', 'tests/frontend/**/*.spec.ts',
                        ...databaseFreeIntegrationFiles],

                    // Real-browser client fixtures share this layer's directory but
                    // run through their own Playwright configuration and built assets.
                    exclude: ['tests/frontend/browser/**', ...nightlyFiles],
                    fileParallelism: true,
                    sequence: {groupOrder: 0},
                },
            },
            {
                extends: true,
                test: {
                    name: 'integration',
                    include: ['tests/integration/**/*.spec.ts'],

                    // The explicitly selected source-runtime browser integration
                    // uses its existing owned server/schema, rather than this resetter.
                    // These server-infrastructure fixtures need no ORM schema.
                    // Their exact files stay in the database-free project above.
                    exclude: ['tests/integration/browser/**', ...databaseFreeIntegrationFiles, ...nightlyFiles],

                    // Schema-rebuilding files share this disposable database with
                    // connection-only fixtures that do not reset it. This project
                    // must own a single worker, after the independent files finish;
                    // no suite may reset rows while another suite uses them.
                    fileParallelism: false,
                    sequence: {groupOrder: 1},
                },
            },
        ],
        coverage: {
            provider: 'v8',
            reportsDirectory: 'coverage',
            reporter: ['text', 'lcov', 'json'],
            include: ['src/**/*.ts', 'src/frontend/**/*.vue'],
            exclude: [
                'src/backend/migrations/**',
                'src/backend/modules/database/__index__.ts',
                'src/types/**',
            ],
        },
    },
});
