/**
 * Owns optional authorized image bytes and browser object-URL lifetime for a feature's admitted JSON projection.
 * The feature supplies resource/version refs, binary transport and optional disclosure eligibility; this
 * helper captures actor/version/generation for each request, revokes replaced URLs and silently recovers
 * missing images using shared read cooldown/backoff. Healthy image bytes survive ordinary JSON refresh
 * and locale changes, while actor/readiness/resource/version changes run the existing replacement path.
 * Hidden regions cancel pending work but retain downloaded bytes. Terminal denial waits for a later
 * feature projection's deliberate refresh or new version; no endpoint or permission policy is duplicated.
 */

import {computed, onBeforeUnmount, ref, watch, type Ref} from 'vue';
import type {FrontendAuthorizedImage, FrontendImageRead} from '../../../types/browser/FrontendUiTypes';
import {canRetryRead, refreshInterval, useFrontend} from '../../app/context';
import {isTerminalReadFailure} from '../../app/transport/transport';

/**
 * Bind an optional feature image read to live resource/version refs and the shared actor/read lifecycle.
 * Expose a source object-URL ref plus explicit missing-image refresh; enabled additionally gates
 * disclosure without replacing shared browser visibility. The feature chooses whether an image
 * exists and how to fetch it. This owner manages cancellation, URL revocation and silent bounded
 * recovery, creates no SSR binary work and publishes no separate user-facing error notice.
 */
export function useAuthorizedImage(id: Ref<string>, version: Ref<string | null | undefined>,
    read: FrontendImageRead, enabled?: Ref<boolean>): FrontendAuthorizedImage {
    const context = useFrontend();
    const source = ref<string | null>(null);

    // A collapsed region can remain mounted. Its feature supplies disclosure,
    // while the shared context remains the single browser-visibility owner.
    const visible = computed(() => context.visible.value && (enabled?.value ?? true));
    let controller: AbortController | null = null;
    let retryTimer: number | undefined;
    let generation = 0;
    let failures = 0;
    let error: Error | null = null;
    let active = true;

    /**
     * Cancel this image owner's scheduled recovery wakeup when present and clear its timer handle.
     * Replacement, hiding, explicit refresh and retirement share this idempotent cleanup. It does not
     * clear failure/cooldown metadata, revoke downloaded bytes or cancel the distinct active request;
     * those effects remain explicit in their owning lifecycle paths.
     */
    function clearRetry(): void {
        if (retryTimer !== undefined) window.clearTimeout(retryTimer);
        retryTimer = undefined;
    }

    /**
     * Require an active browser owner, shared read admission, actual disclosure/visibility and an image version.
     * An absent version means no image is currently projected by the feature. This dispatch predicate
     * starts no request and establishes no resource permission beyond the feature/transport's existing
     * admission; healthy-image and duplicate-request guards are applied separately by refresh.
     */
    function mayRead(): boolean {
        return active && context.browser && context.mayRead() && visible.value && !!version.value;
    }

    /**
     * Replace this image lifetime by advancing generation, cancelling its timer/request and revoking its object URL.
     * Clear source, error and failure count so a new actor/resource/version starts independently.
     * Already completing endpoints may ignore abort, but the generation fence prevents their old
     * bytes or failures from being installed after replacement. Repeated cleanup remains harmless.
     */
    function clear(): void {
        generation++;
        clearRetry();
        controller?.abort();
        controller = null;
        if (source.value) URL.revokeObjectURL(source.value);
        source.value = null;
        error = null;
        failures = 0;
    }

    /**
     * Schedule at most one shared-policy recovery wakeup for an admitted missing image with a retained failure.
     * Healthy bytes, an active request, hidden/retired owners or an existing timer schedule nothing.
     * refreshInterval supplies bounded backoff/server deadlines and rejects terminal failures; this
     * owner adds no private polling policy or visible notice for an optional image.
     */
    function scheduleRecovery(): void {
        if (retryTimer !== undefined || source.value || controller || !mayRead() || !error) return;
        const interval = refreshInterval(error, Math.max(0, failures - 1), 0);
        if (interval === false) return;
        retryTimer = window.setTimeout(retryMissingImage, interval);
    }

    /**
     * Consume this owner's fired timer handle and attempt the ordinary missing-image refresh.
     * The refresh path rechecks actual visibility, read admission, server deadline and duplicate-request
     * state at dispatch time. A delayed timer cannot force an obsolete read or replace a healthy
     * object URL, and failure remains within the existing silent recovery lifecycle.
     */
    function retryMissingImage(): void {
        retryTimer = undefined;
        void refresh();
    }

    /**
     * Fetch only a missing admitted image when no request exists and the retained failure's deadline allows it.
     * Capture resource, version, actor and generation before passing scope/AbortSignal to the feature read.
     * Install a browser object URL only while that exact request still owns the lifetime; retain current
     * failures silently and schedule shared recovery after settlement. Healthy bytes are never redownloaded
     * merely because JSON polling/manual refresh runs, and this operation never changes feature admission.
     */
    async function refresh(): Promise<void> {
        if (source.value || controller || !mayRead() || !canRetryRead(error)) return;
        clearRetry();

        const request = new AbortController();
        controller = request;
        const scope = context.capture();
        const currentGeneration = generation;
        const resource = id.value;
        const imageVersion = version.value;

        /**
         * Verify this binary completion still belongs to the active uncancelled request and captured generation/resource/version/actor.
         * Check controller identity as well as AbortSignal because an endpoint may ignore cancellation.
         * Only matching completions may install bytes or failure metadata; this predicate does not itself
         * authorize a new request, revoke an existing URL or publish a transport exception.
         */
        function ownsRead(): boolean {
            return active && !request.signal.aborted && controller === request
                && currentGeneration === generation && resource === id.value
                && imageVersion === version.value && context.isCurrent(scope);
        }

        try {
            const blob = await read(resource, scope, request.signal);

            // An endpoint may ignore cancellation. A retired resource/version or
            // actor still cannot install its completed image into this component.
            if (ownsRead()) {
                source.value = URL.createObjectURL(blob);
                error = null;
                failures = 0;
            }
        } catch (failure) {

            // An old rejection cannot install backoff over a newer version/actor.
            // Optional images retain the existing silent presentation; recovery
            // restores that presentation without adding another notice or control.
            if (ownsRead()) {
                error = failure instanceof Error ? failure : new Error('The authorized image read failed.');
                failures++;
            }
        } finally {
            if (controller === request) {
                controller = null;
                scheduleRecovery();
            }
        }
    }

    /**
     * Replace the current image lifetime when the watched resource/version/actor/readiness inputs change.
     * Clear prior bytes/request/retry state, then attempt refresh through the current shared dispatch
     * guards. An absent version or closed admission leaves source empty; no endpoint or image
     * existence rule is inferred beyond the feature's supplied projection.
     */
    function receiveImage(): void {
        clear();
        void refresh();
    }

    /**
     * Pause pending binary work when the region/document becomes hidden, preserving already downloaded bytes and failure deadline.
     * Advance generation and cancel its timer/request so late completions cannot install data. On
     * visibility restoration, resume only the admitted missing-image path, with terminal rejection
     * remaining closed until the feature supplies deliberate recovery evidence.
     */
    function receiveVisibility(visible: boolean): void {
        if (!visible) {
            generation++;
            clearRetry();
            controller?.abort();
            controller = null;
            return;
        }
        resumeMissingImage();
    }

    /**
     * Resume an optional missing-image read only when its retained failure is not terminal.
     * Use ordinary refresh and then reconsider shared recovery scheduling, so visibility or Session
     * read admission cannot silently regrant a denied binary endpoint. A later successful feature
     * projection may explicitly refresh, while a new version clears its own prior failure state.
     */
    function resumeMissingImage(): void {
        if (!isTerminalReadFailure(error)) void refresh().then(scheduleRecovery);
    }

    /**
     * React to shared read-admission restoration by reconsidering a nonterminal missing image.
     * A false value starts no work and does not cancel an already admitted slow request; ordinary
     * Session verification controls new dispatch rather than revoking the captured actor lifetime.
     * A terminal binary failure remains closed, because Session success alone does not regrant that endpoint.
     */
    function receiveReadAdmission(admitted: boolean): void {

        // Session success does not regrant this binary endpoint. Terminal failures
        // recover only through a later feature projection's deliberate refresh.
        if (admitted) resumeMissingImage();
    }

    watch([id, version, () => context.session.value?.context, context.epoch, context.ready],
        receiveImage, {immediate: true, flush: 'sync'});
    watch(visible, receiveVisibility, {flush: 'sync'});
    watch(context.readsReady, receiveReadAdmission, {flush: 'sync'});
    onBeforeUnmount(

    /**
     * Mark this component inactive and release its request, timer, retained bytes and browser URL through clear.
     * The inactive/generation fences reject already queued completions even when cancellation is ignored.
     * Retirement neither retries the endpoint nor clears feature JSON/query state, and no object URL
     * from this owner remains available for a replacement actor or unmounted component.
     */
    function retireImage(): void {
        active = false;
        clear();
    });
    return {source, refresh};
}
