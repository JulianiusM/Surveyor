/**
 * Coordinates Vue Router navigation delivery and rendered-page readiness for the application shell and pages.
 * The readiness owner waits for the exact committed visit's admitted renderer before scrolling, and
 * the navigation observer tracks lazy delivery using each caller's path/document/all-transition boundary.
 * Only callback registrations and pending subscriptions are retained; feature data, saved scroll
 * positions, read admission and translated feedback stay with their existing owners. Replaced visits
 * resolve false, and disposal removes every subscription without executing a read or retrying navigation.
 */

import {shallowRef, watch} from 'vue';
import type {InjectionKey} from 'vue';
import type {NavigationFailure, RouteLocationNormalized, Router} from 'vue-router';
import type {FrontendPageNavigation, FrontendPageNavigationOptions, FrontendPageReadiness, FrontendPageReadinessSource, FrontendVoidCallback} from '../../../types/browser/FrontendUiTypes';
import {frontendDocumentUrl} from '../../../common/lib/frontendIdentity';

export const pageReadinessKey: InjectionKey<FrontendPageReadiness> = Symbol('frontend.page-readiness');

/**
 * Create one application-owned readiness registry bound to the supplied Router.
 * The mounted page registers live destination/readiness refs, and Router scrolling awaits the exact
 * committed route object rather than borrowing a later visit to the same URL. The returned disposer
 * resolves pending waits as false and releases refs without retaining page data or authorization flags.
 */
export function createPageReadiness(router: Router): FrontendPageReadiness {
    const source = shallowRef<FrontendPageReadinessSource>();
    const waiting = new Set<FrontendVoidCallback>();
    let disposed = false;

    /**
     * Replace the active mounted readiness source with the supplied live reactive getters.
     * Return a release callback scoped to that exact registration, so an old page cannot unregister its
     * successor. Registration after disposal returns an inert callback; readiness values remain owned
     * by the page rather than copied into a second loading/admission state.
     */
    function register(current: FrontendPageReadinessSource): FrontendVoidCallback {
        if (disposed) return () => {};

        // Readiness stays with the page's existing computed values rather than
        // being copied into a second loading or authorization flag.
        source.value = current;

        /**
         * Remove this captured readiness registration only if it is still the active source.
         * Cancel every pending scroll wait when its renderer retires, preventing promises from waiting for
         * unmounted content indefinitely. Releasing an obsolete registration is harmless and cannot clear
         * a successor's source or mutate any feature read state.
         */
        return function releaseReadiness(): void {
            if (source.value !== current) return;
            source.value = undefined;

            // Unmount can retire a renderer before another route commits. Its
            // pending scroll work must not wait forever for disposed content.
            for (const cancel of waiting) cancel();
        };
    }

    /**
     * Await readiness for the supplied exact committed RouteLocationNormalized object.
     * Resolve true only while that route object is current and its matching page reports ready; replacement,
     * registration release or application disposal resolves false. Subscriptions are installed before the
     * initial check so an already-ready cached renderer can finish without leaving a watcher behind.
     */
    function wait(destination: RouteLocationNormalized): Promise<boolean> {
        if (disposed) return Promise.resolve(false);
        return new Promise(

            /**
             * Install one reactive watcher and cancellation receipt for this wait's Promise resolver.
             * Check settlement after subscribing to support synchronous-ready renderers without leaking a watcher.
             * Both successful settlement and explicit cancellation remove this waiter; a later route with the
             * same textual URL cannot satisfy the captured visit's request.
             */
            function awaitRenderedVisit(resolve) {

                // Subscribe before checking so a mounted/cached owner can complete
                // synchronously without leaving an orphaned watcher behind.
                const stop = watch(settled, finish, {flush: 'post'});
                waiting.add(cancel);
                if (settled()) finish();

                /**
                 * Determine whether this captured visit has been replaced or its matching registered renderer is ready.
                 * Use exact current-route object identity for replacement and the source's destination/fullPath plus
                 * ready ref for rendering. This predicate reads existing page state only and never performs admission,
                 * scrolling or requests; the finishing callback chooses the boolean outcome.
                 */
                function settled(): boolean {
                    return router.currentRoute.value !== destination
                        || (source.value?.destination.value === destination.fullPath && source.value.ready.value);
                }

                /**
                 * Resolve this wait only after replacement or render readiness satisfies the settlement predicate.
                 * Stop the watcher and remove its cancellation receipt before resolving true for the still-current
                 * route object or false for a successor. Unsettled watcher notifications leave the Promise pending
                 * without registering duplicate observers or changing the page's readiness.
                 */
                function finish(): void {
                    if (!settled()) return;
                    stop();
                    waiting.delete(cancel);
                    resolve(router.currentRoute.value === destination);
                }

                /**
                 * Retire this wait's watcher and cancellation receipt, then resolve its Promise false.
                 * Renderer release and application disposal use the same cleanup path so Router callbacks cannot
                 * remain pending after their owner disappears. Cancellation affects only this waiting subscription,
                 * not feature data, navigation commitment or the registered page's command state.
                 */
                function cancel(): void {
                    stop();
                    waiting.delete(cancel);
                    resolve(false);
                }
            });
    }

    /**
     * Permanently retire the readiness registry, cancel all outstanding waits and forget the active source.
     * Later waits resolve false and later registrations return inert release callbacks. Pages still own
     * their normal unregistration/read lifetimes; this application cleanup performs no scroll, read or navigation.
     */
    function dispose(): void {
        disposed = true;
        for (const cancel of waiting) cancel();
        source.value = undefined;
    }

    return {register, wait, dispose};
}

/**
 * Subscribe to Router start, completion and delivery-error events for one mounted/application owner.
 * Use the supplied scope to distinguish path changes, document changes excluding fragments or all
 * transitions, while still forwarding every configured started/finished callback. Retain only the latest
 * relevant destination and return explicit cleanup; feature feedback/read decisions remain caller-owned.
 */
export function observePageNavigation(router: Router, options: FrontendPageNavigationOptions = {}): FrontendPageNavigation {
    const destination = shallowRef<RouteLocationNormalized>();
    const removeStart = router.beforeEach(rememberDestination);
    const removeFinish = router.afterEach(finishDestination);
    const removeError = router.onError(failDestination);

    /**
     * Receive Router destination/origin and store the destination only when the configured URL boundary changes.
     * Document scope ignores fragment-only changes; path scope ignores query changes; all scope observes
     * every transition. Forward started even for irrelevant transitions so caller-owned locale/focus/read
     * coordination keeps its own rules rather than inheriting the pending indicator's narrower boundary.
     */
    function rememberDestination(to: RouteLocationNormalized, from: RouteLocationNormalized): void {
        const scope = options.scope ?? 'document';
        const relevant = scope === 'all' || (scope === 'path' ? to.path !== from.path
            : frontendDocumentUrl(to.fullPath) !== frontendDocumentUrl(from.fullPath));
        destination.value = relevant ? to : undefined;
        options.started?.(to, from);
    }

    /**
     * Clear pending delivery only if this completion belongs to the currently recorded destination object.
     * Forward destination, optional origin and Router failure to the caller for every outcome, including
     * older cancellations. An obsolete import cannot hide a newer pending destination, and a completion
     * callback is not automatically interpreted as successful navigation or a confirmed feature read.
     */
    function finishDestination(to: RouteLocationNormalized, from?: RouteLocationNormalized,
        failure?: NavigationFailure | void): void {
        if (destination.value === to) destination.value = undefined;
        options.finished?.(to, from, failure);
    }

    /**
     * Translate a Router delivery error into the observer's existing destination-only finish callback.
     * The raw error argument is deliberately unused here; shared startup/error owners classify and present it.
     * This event is neither a committed visit nor a fabricated NavigationFailure, and finishing an older
     * destination cannot clear its successor's pending delivery.
     */
    function failDestination(_error: unknown, to: RouteLocationNormalized): void {

        // Preserve the existing delivery-error callback shape: this is not an
        // accepted route commitment or a synthetic NavigationFailure receipt.
        finishDestination(to);
    }

    /**
     * Report whether this observer currently retains a relevant destination awaiting delivery completion.
     * The boolean follows the caller-selected URL scope and latest-target identity. It says nothing about
     * feature read freshness or command activity and performs no navigation, retry or state mutation.
     */
    function pending(): boolean { return destination.value !== undefined; }

    /**
     * Remove this observer's start/completion/error subscriptions and clear its retained destination.
     * Each caller retires its own mounted/application lifetime; no callbacks survive disposal to publish
     * progress into a replacement owner. Router commitment, feature reads and other observers are unaffected.
     */
    function dispose(): void {
        removeStart();
        removeFinish();
        removeError();
        destination.value = undefined;
    }

    return {destination, pending, dispose};
}
