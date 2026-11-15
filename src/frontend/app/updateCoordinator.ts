/**
 * Coordinates release/build replacement recovery for one browser application without interpreting a new build as mutation failure.
 * Existing Session reads supply deployment observations; this owner exposes update/compatibility state,
 * tracks admitted-command leases and consults live draft/navigation guards before reload. Automatic
 * recovery additionally requires route eligibility and a working per-build-pair sessionStorage marker
 * to prevent cross-document loops. Deliberate recovery can retry without storage but respects the
 * same live guards. No polling, feature data migration or command replay is introduced, and disposed
 * or server-side owners never dispatch reload.
 */


import type {DeploymentViewContract} from '../../types/shared/ApiSchemas';
import {ref} from 'vue';

import type {FrontendUpdateCoordinator, FrontendValueGetter, FrontendVoidCallback} from '../../types/browser/FrontendUiTypes';

/**
 * Create application-local deployment observation/reload coordination from the initial build and API compatibility.
 * The browser flag fences native effects; mayReloadAutomatically supplies current route policy,
 * and optional reload supports the actual browser action or a controlled caller. Expose live
 * update refs, guard registration and idempotent command leases without copying form state,
 * starting release polling or treating compatible loaded forms as rejected commands.
 */
export function createUpdateCoordinator(initial: DeploymentViewContract, browser: boolean,
    mayReloadAutomatically: FrontendValueGetter<boolean>,
    reload: FrontendVoidCallback = () => globalThis.location.reload()): FrontendUpdateCoordinator {
    const available = ref(false);
    const incompatible = ref(false);
    const guards = new Set<FrontendValueGetter<boolean>>();
    let commands = 0;
    let reloading = false;
    let disposed = false;
    let nextBuild = initial.buildId;

    /**
     * Attempt one guarded reload, distinguishing a deliberate action from automatic release recovery.
     * Require a live browser owner, no prior dispatch/command lease and every live guard's approval;
     * automatic attempts also need an available update and eligible route. Store a marker for the
     * initial/next-build pair before dispatch, rejecting prior/unavailable storage automatically.
     * Deliberate recovery tolerates storage failure but bypasses no guard. Mark this instance reloading
     * before invoking the supplied callback, with no queued command replay or automatic fallback.
     */
    function reloadWhenAllowed(deliberate: boolean): boolean {

        // Startup can register a DOM-draft guard before the component tree exists.
        // Mounted guards and admitted commands keep their existing lifetime too.
        // Route policy additionally limits automatic replacement to shared live
        // content; deliberate recovery still respects every draft/command guard.
        if (!browser || disposed || reloading || commands > 0) return false;
        if (!deliberate && (!available.value || !mayReloadAutomatically())) return false;
        if ([...guards].some(guard => !guard())) return false;

        // A failed chunk can have another cause, including an offline browser. An
        // automatic attempt must prove its cross-document loop protection works;
        // an unavailable getter/read/write therefore leaves explicit recovery only.
        const marker = `surveyor:reload:${initial.buildId}:${nextBuild}`;
        try {
            if (!deliberate && sessionStorage.getItem(marker)) return false;
            sessionStorage.setItem(marker, '1');
        } catch {
            if (!deliberate) return false;

            // The user can deliberately retry even when no marker can be stored.
            // Guards were checked above; no automatic attempt is queued here.
        }

        // Limit both paths to one dispatch in this instance. Only an automatic
        // attempt is also limited across replacement documents by its marker.
        reloading = true;
        reload();
        return true;
    }

    /**
     * Request automatic recovery through the shared guard and persistent build-pair loop-protection boundary.
     * Return false when update/route/storage/command/draft admission is unavailable.
     * A true result means the supplied reload callback was dispatched once, not that a new document
     * loaded successfully or any previously pending command was rejected.
     */
    function requestReload(): boolean {
        return reloadWhenAllowed(false);
    }

    /**
     * Request deliberate recovery through the same live command/draft guards.
     * Unlike automatic recovery it may handle initial chunk failure or an exhausted/unavailable
     * storage marker without requiring an available update/automatic route. The user action still
     * cannot bypass pending work, unknown outcomes or this instance's single-dispatch fence.
     */
    function requestRecoveryReload(): boolean {
        return reloadWhenAllowed(true);
    }

    /**
     * Record the supplied deployment build/compatibility against this document's initial deployment.
     * Expose availability when build ID or API compatibility differs, then queue the ordinary guarded
     * automatic attempt after the current turn. This consumes existing Session observations rather
     * than polling and changes no business outcome or loaded form values.
     */
    function observe(deployment: DeploymentViewContract): void {
        nextBuild = deployment.buildId;
        incompatible.value = deployment.apiCompatibility !== initial.apiCompatibility;
        available.value = nextBuild !== initial.buildId || incompatible.value;

        // The last command may still be rendering its result. Queue a clean reload after that turn.
        if (available.value) queueMicrotask(requestReload);
    }

    /**
     * Retain the supplied owner's live reload/departure predicate and return its cleanup callback.
     * Evaluate current state at each attempt rather than copying a clean/dirty snapshot.
     * Retiring one registration grants no consent from remaining owners, and registering a guard
     * does not itself reload, prompt or change a form's state.
     */
    function registerGuard(guard: FrontendValueGetter<boolean>): FrontendVoidCallback {

        // Retain the live decision, not a captured clean/dirty result, until its
        // owner retires. Set removal makes repeated cleanup harmless.
        guards.add(guard);

        /**
         * Remove this captured guard from the coordinator's set when its owner retires.
         * Set removal makes repeated cleanup harmless without affecting sibling registrations.
         * The operation neither dispatches a reload nor acknowledges pending/unknown command delivery;
         * future attempts still consult every remaining live guard.
         */
        return function unregisterGuard(): void {
            guards.delete(guard);
        };
    }

    /**
     * Acquire one command lease before dispatch so release recovery cannot replace the document during its delivery lifetime.
     * Return a completion closure specific to this admission; callers retain it through their
     * existing command/follow-up-read lifetime. The counter contains no request/body/draft state
     * and does not classify whether that command eventually saved, rejected or remained unknown.
     */
    function commandStarted(): FrontendVoidCallback {

        // Count the operation before dispatch so a detected release cannot replace
        // the document while the command or its confirmed-result delivery is pending.
        commands++;
        let finished = false;

        /**
         * Release this captured command lease exactly once even if multiple finally/recovery paths invoke completion.
         * Decrement only its own outstanding count and queue a guarded automatic attempt when an update
         * is available, allowing result publication to finish in the current turn. Remaining command
         * leases and live draft/unknown guards still block replacement; no command is retried here.
         */
        return function finishCommand(): void {

            // Recovery/finally paths can share this completion. Duplicate calls
            // must not release another command's outstanding protection.
            if (finished) return;
            finished = true;
            commands--;

            // Let the command owner finish publishing its result before evaluating
            // every remaining draft guard through the existing reload boundary.
            if (available.value) queueMicrotask(requestReload);
        };
    }

    return {
        available, incompatible, observe, requestReload, requestRecoveryReload, registerGuard, commandStarted,

        /**
         * Mark release recovery available after a lazy-chunk delivery failure and queue the existing automatic guarded attempt.
         * Offline/unrelated failures still require a functioning loop marker and every live guard;
         * this signal does not prove a deployment changed or a feature command failed. Explicit
         * recovery remains available when automatic dispatch is unavailable or already exhausted.
         */
        chunkFailed() { available.value = true; queueMicrotask(requestReload); },

        /**
         * Permanently close this coordinator to reload dispatch and release its registered guard references.
         * Queued microtasks may still run but the disposed fence makes them inert.
         * The owner performs no actual reload, command cancellation or draft acknowledgement during
         * cleanup, and independent application coordinators retain their own lifetimes.
         */
        dispose() { disposed = true; guards.clear(); },
    };
}
