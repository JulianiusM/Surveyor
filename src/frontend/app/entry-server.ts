/**
 * Owns the Vue server-rendering entry invoked by the existing Express document renderer.
 * One request-local app/router/context renders the supplied already admitted bootstrap at its URL,
 * selects the same startup/static-outcome presentation policy as the browser and returns HTML, title,
 * serialized hydration state and matched compiler names for public asset hints. It calls no internal
 * HTTP API to reauthorize those projections, and finally disposes request-local reactive/query owners
 * through the server context cleanup even when routing, component rendering or serialization fails.
 */

import {renderToString} from 'vue/server-renderer';
import type {FrontendBootstrap, FrontendRenderResult} from '../../types/shared/FrontendTypes';
import {createFrontendApp} from './createApp';
import {serializeBootstrap} from './hydration/serializeBootstrap';

/**
 * Render url with the supplied admitted FrontendBootstrap in an isolated server application.
 * Preserve the bootstrap projection while binding initialUrl, resolve lazy routing and Vue SSR, then
 * return the shared result with safe serialized state, title, initialization flag and unique matched
 * component names. Routing/render/codec failures reject to the Express caller; finally invokes the
 * SSR context's disposal function and never starts browser polling or a second authorization request.
 */
export async function render(url: string, bootstrap: FrontendBootstrap): Promise<FrontendRenderResult> {

    // The renderer already supplies the request-safe declaration. Preserve its complete
    // projection; the browser codec validates every declared field before hydration.
    const initial: FrontendBootstrap = {...bootstrap, initialUrl: url};
    const {app, router, context} = createFrontendApp(initial, false);
    try {
        await router.push(url);
        await router.isReady();
        const html = await renderToString(app);

        // App and the document renderer use the same route/evidence classification.
        // SSR remains the matching hydration tree, including readable Help/results.
        const javascriptRequired = context.requiresClientInitialization(router.currentRoute.value);

        // Router has already resolved its lazy views even while the shell renders
        // a skeleton. Expose only their compiler names so the document can hint a
        // unique matching public build entry without mounting another feature.
        const routeComponentNames = new Set<string>();
        for (const record of router.currentRoute.value.matched) {
            const component = record.components?.default;
            if (typeof component !== 'object' || component === null) continue;
            const name = component.__name ?? component.name;
            if (typeof name === 'string') routeComponentNames.add(name);
        }
        return {html, title: context.pageTitle.value, state: serializeBootstrap(initial), javascriptRequired,
            routeComponentNames: [...routeComponentNames]};
    } finally { context.start()(); }
}
