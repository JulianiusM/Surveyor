/**
 * Constructs the shared Vue application/router tree and owns its bounded initial hydration/readiness transition.
 * Server requests receive memory history and independent state; browser documents receive web history,
 * initial-DOM reload protection, localization/query plugins and route-delivery recovery signals. Scroll
 * policy waits for admitted Help article readiness and preserves local query/preview reading position.
 * Initialization restores genuine native drafts before enabling controls/reads and captures Vue-reported
 * errors only through initial mount and its first readiness render. Later feature/API work keeps its
 * own error, command and admission lifetimes rather than being absorbed into this startup boundary.
 */

import {createSSRApp, nextTick} from 'vue';
import {createMemoryHistory, createRouter, createWebHistory} from 'vue-router';
import {VueQueryPlugin} from '@tanstack/vue-query';
import I18NextVue from 'i18next-vue';
import type {FrontendBootstrap} from '../../types/shared/FrontendTypes';
import {frontendDocumentUrl} from '../../common/lib/frontendIdentity';
import {resolveFrontendHelpQuery} from '../../common/lib/helpNavigation';
import {createFrontendContext, observeInitialDocument, frontendContextKey} from './context';
import App from './App.vue';
import {mountPreservingDrafts} from './hydration/mountPreservingDrafts';
import {createPageReadiness, pageReadinessKey} from '../composables/navigation/pageNavigation';
import {frontendRoutes} from '../routes';
import type {FrontendValueGetter, FrontendVoidCallback} from '../../types/browser/FrontendUiTypes';

/**
 * Recognize the known browser error spellings for a retired or unavailable lazy route module.
 * Convert the supplied unknown error to text and match only module/chunk loading patterns, returning
 * a classification without logging, navigating or reloading. Ordinary component bugs must not become
 * release-update advice; the update coordinator separately decides whether any reload is safe.
 */
function isRouteModuleLoadFailure(error: unknown): boolean {
    return /(?:Failed to fetch|error loading) dynamically imported module|Importing a module script failed|Loading chunk|Failed to load module script/i.test(String(error));
}

/**
 * Construct one app/router/context from admitted bootstrap and explicit browser-versus-SSR mode.
 * Optionally register the live initial-DOM reload guard before Router can attempt a failing import,
 * install localization/query/router providers and route readiness/initial-document observers, and
 * return their actual owners plus guard release. This builds the matching SSR/hydration tree without
 * enabling browser controls or polling before initializeFrontendApp completes its separate transition.
 */
export function createFrontendApp(bootstrap: FrontendBootstrap, browser: boolean,
    initialReloadGuard?: FrontendValueGetter<boolean>) {
    const context = createFrontendContext(bootstrap, browser, undefined, mayReloadAutomatically);

    // Register initial DOM protection before Router can start a failing import.
    // The browser entry releases it only after mounted draft restoration finishes.
    const releaseInitialReloadGuard = initialReloadGuard
        ? context.updates.registerGuard(initialReloadGuard) : () => {};
    const app = createSSRApp(App);

    // Identity, Overview, Help and every entity family share this router.
    // Domain declarations share this application-owned navigation lifecycle.
    const router = createRouter({
        history: browser ? createWebHistory() : createMemoryHistory(),
        routes: frontendRoutes,

        /**
         * Select Vue Router scroll delivery from destination/source routes and an optional browser-saved position.
         * Wait for actual Help readiness before history/fragment restoration, recheck commitment after Vue's
         * tick and resolve authored heading IDs safely; absent/invalid headings produce no scroll. Restore
         * ordinary history, start a changed Help document without an anchor at top, preserve same-path query/
         * locale and local profile-preview visits, otherwise honor anchors/new-page top. Return a position
         * or false without rewriting routes, feature drafts or their admission state.
         */
        async scrollBehavior(to, from, saved) {

            // Only the admitted renderer can say when a delayed article exists.
            // Restore history after that render; a feature must not re-anchor
            // after Router has restored the reader's actual saved offset.
            // Router matching admits equivalent URL spellings. Only its Help
            // records have an article readiness owner; catch-all errors do not.
            if (to.meta.helpPage && (saved || to.hash)
                && (saved || to.path !== from.path || to.hash !== from.hash
                    || JSON.stringify(resolveFrontendHelpQuery(to.params.doc, to.query))
                    !== JSON.stringify(resolveFrontendHelpQuery(from.params.doc, from.query)))) {
                if (!await pageReadiness.wait(to)) return false;
                await nextTick();
                if (router.currentRoute.value !== to) return false;
                if (saved) return saved;

                // Invalid or missing authored headings are harmless. Select by
                // actual ID rather than allowing a fragment to become CSS syntax.
                try {
                    const target = document.getElementById(decodeURIComponent(to.hash.slice(1)));
                    return target ? {el: target, top: Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0} : false;
                } catch { return false; }
            }
            if (saved) return saved;

            // Help's query identifies a real article/search visit as well as its
            // selected locale. Only a different normalized document starts at top;
            // a locale-only URL synchronization must retain the reader's position.
            if (to.path === from.path && to.meta.helpPage
                && JSON.stringify(resolveFrontendHelpQuery(to.params.doc, to.query))
                !== JSON.stringify(resolveFrontendHelpQuery(from.params.doc, from.query))) {
                return to.hash ? false : {top: 0};
            }

            // Locale synchronization, filters and read results are SPA state,
            // not new documents that require a submit/reload jump.
            if (to.path === from.path && to.hash === from.hash) return false;

            // This fragment records a local preview visit, not a DOM anchor.
            // Loading or retiring a receipt must preserve the current scroll position.
            const previewHash = to.meta.profilePreviewHash;
            if (to.path === from.path && typeof previewHash === 'string'
                && (to.hash === previewHash || from.hash === previewHash)) return false;
            if (to.hash) return {el: to.hash};
            return {top: 0};
        },
    });
    const pageReadiness = createPageReadiness(router);

    /**
     * Classify the actual current document for automatic release recovery using the same route/static-outcome policy as rendering.
     * Before first commitment resolve its URL without importing a component; later use the committed
     * route, refusing a browser address already moved by Back/Forward. Require a dynamic-content record
     * and no admitted static page outcome, leaving live draft/command guards with the update owner
     * rather than a duplicated endpoint inventory or stale previous-page classification.
     */
    function mayReloadAutomatically(): boolean {

        // A first lazy-route failure precedes currentRoute commitment. Resolve
        // that document's URL without importing its component; later visits must
        // instead consult the actual committed route, including warm static pages.
        const current = router.currentRoute.value;
        const route = current.matched.length ? current
            : router.resolve(bootstrap.initialUrl ?? router.options.history.location);

        // Back/Forward changes the address before asynchronous navigation settles.
        // Do not reload a target document using the previous page's classification.
        if (browser && frontendDocumentUrl(route.fullPath) !== frontendDocumentUrl(router.options.history.location)) return false;

        // A server-admitted error/completion remains static even at a dynamic URL.
        // Reuse rendering's existing outcome policy and its live document lifetime.
        return route.meta.dynamicContent === true
            && !context.hasStaticPageOutcome(route);
    }

    observeInitialDocument(context, router);
    app.provide(frontendContextKey, context);
    app.provide(pageReadinessKey, pageReadiness);
    app.onUnmount(pageReadiness.dispose);
    app.use(I18NextVue, {i18next: context.i18next});
    app.use(VueQueryPlugin, {queryClient: context.queryClient});
    app.use(router);
    router.onError(error => {

        // An open document may request a route chunk retired by a release replacement.
        // Preserve its mounted edits; the update owner decides when a reload is safe.
        if (isRouteModuleLoadFailure(error)) {
            context.updates.chunkFailed();
        }
    });
    return {app, router, context, releaseInitialReloadGuard};
}

/**
 * Hydrate the supplied constructed application into its actual container, restoring drafts before client admission.
 * Temporarily capture Vue-reported initial errors, mount preserving original native controls, then
 * mark initial content and enable context/start through the first reactive readiness render. Return
 * the application's stop callback only after that succeeds; failure marks hydration unavailable and
 * propagates to entry recovery while partial owners retain their guards. Always restore the previous
 * Vue error handler; arbitrary later asynchronous feature failures remain outside this bounded interval.
 */
export async function initializeFrontendApp(application: ReturnType<typeof createFrontendApp>, container: Element): Promise<FrontendVoidCallback> {
    const {app, context} = application;
    const previousErrorHandler = app.config.errorHandler;
    let failed = false;
    let initializationError: unknown;

    /**
     * Retain the first error Vue reports during the enclosing initial mount/readiness boundary.
     * Set the failure flag without clearing drafts, replaying work or forwarding a second startup receipt;
     * initializeFrontendApp checks it after each bounded tick and restores the prior handler in finally.
     * Later errors are not recaptured once normal application error ownership resumes.
     */
    function captureInitializationError(error: unknown): void {
        if (!failed) initializationError = error;
        failed = true;
    }

    app.config.errorHandler = captureInitializationError;
    try {

        // Static Help edits restore on their original controls. Interactive content
        // still matches SSR's skeleton, with no early feature fields to capture.
        await mountPreservingDrafts(app, container);
        context.initialContentReady.value = true;
        await nextTick();
        if (failed) throw initializationError;

        // Only a successfully mounted initial tree enables controls and scoped
        // reads. Include that first reactive render in the same error boundary.
        const stop = context.start();
        await nextTick();
        if (failed) throw initializationError;
        return stop;
    } catch (error) {

        // Keep partial owners and their command/draft guards alive. The document
        // entry surfaces recovery and hides incomplete interactive content.
        context.hydrated.value = false;
        throw error;
    } finally {
        app.config.errorHandler = previousErrorHandler;
    }
}
