/**
 * Preloads the installed production SSR entry and explicitly selected built route graphs for integration fixtures.
 * The production renderer initializes before lazy chunks, and each requested prefix must match exactly one built
 * module.
 * This makes cold module availability an owned setup responsibility while real requests still construct their own app,
 * actor and query context.
 * It performs no HTTP request, schema initialization, rendering or admission and rejects missing/ambiguous builds.
 */

import {readdir} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {initializeFrontendRenderer} from '../../src/backend/modules/frontend/renderer';

/**
 * Initialize the production SSR entry, then preload exactly one built lazy route module for each supplied chunk-name
 * prefix.
 * Only the named graphs are loaded; a missing or ambiguous built chunk rejects fixture setup instead of accepting
 * stale or unrelated output.
 * This prepares module availability without creating an application, request, actor, document or query state.
 */
export async function prepareFrontendSsrModules(names: readonly string[]): Promise<void> {

    // Follow production's entry-before-route readiness through its actual owner.
    // HTTP tests still construct fresh applications and perform their real reads.
    await initializeFrontendRenderer();
    const directory = path.resolve(__dirname, '../../dist/frontend-server');
    const files = await readdir(directory);
    for (const name of names) {

        // Callers name only their exercised graphs. Reject missing/ambiguous
        // builds rather than silently loading an unrelated or stale release file.
        const pattern = new RegExp(`^${name}-[\\w-]+\\.mjs$`, 'u');
        const modules = files.filter(file => pattern.test(file));
        if (modules.length !== 1) throw new Error(`Build exactly one ${name} SSR module before this integration suite.`);
        await import(pathToFileURL(path.join(directory, modules[0]!)).href);
    }
}
