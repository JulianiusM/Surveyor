/**
 * Owns one temporary DOM-focus claim across a caller's native pending disable/enable cycle.
 * Only the actually focused initiating control can acquire the claim; pointer/keyboard/other focus,
 * window blur, actor-generation change or unmount releases it. After Vue applies completion, the same
 * connected control may regain otherwise unclaimed body focus only when native/caller admission allows.
 * The helper retains no operation or draft state and creates no deferred focus claim for a successful
 * removed editor, an ordinary blur save or another control's command.
 */

import {inject, nextTick, onBeforeUnmount, watch} from 'vue';
import {frontendContextKey} from '../../app/context';
import type {FrontendPendingFocusControl, FrontendPendingFocusSource} from '../../../types/browser/FrontendUiTypes';

/**
 * Observe the supplied control ref, pending ref and current-availability predicate for this mounted component.
 * Capture before native disabling in Vue's pre-render queue, optionally fence actor changes through
 * the injected context, and retire listeners on unmount. The caller owns actual pending/disabled
 * policy and command admission; this helper only coordinates the initiating DOM node's temporary focus.
 */
export function usePendingFocus(source: FrontendPendingFocusSource): void {
    const context = inject(frontendContextKey, null);
    let mounted = true;
    let focusTarget: FrontendPendingFocusControl | null = null;
    let focusGeneration = 0;

    // Capture in this component's pre-render queue before native disabling. At
    // completion nextTick then awaits its already queued available DOM patch;
    // a synchronous observer could request that tick before rendering is queued.
    watch(source.pending, receivePendingFocus, {flush: 'pre'});

    // Persistent controls can survive actor replacement, but their old operation
    // has no focus claim in the replacement identity's interface.
    if (context) watch([context.epoch, () => context.session.value?.context], clearPendingFocus, {flush: 'sync'});
    onBeforeUnmount(retirePendingFocus);

    /**
     * Capture this exact currently focused connected control when pending begins, or request restoration when it ends.
     * Clear any older generation first and attach cancellation listeners only after a real initiating
     * node qualifies. A command from elsewhere or an ordinary blur save acquires no claim; the pending
     * boolean changes no draft, operation outcome or server permission here.
     */
    function receivePendingFocus(pending: boolean): void {
        if (!pending) { void restorePendingFocus(); return; }
        clearPendingFocus();

        const target = source.element.value;
        if (!target?.isConnected || document.activeElement !== target) return;
        focusTarget = target;
        document.addEventListener('pointerdown', clearPendingFocus, true);
        document.addEventListener('keydown', clearPendingFocus, true);
        document.addEventListener('focusin', receiveOtherFocus, true);
        window.addEventListener('blur', clearPendingFocus);
    }

    /**
     * Restore the same claim after Vue's enabled-state patch only if no newer cycle or interaction superseded it.
     * Wait nextTick with cancellation listeners retained, recheck ref/connection, effective fieldset
     * disabling, pending/caller availability and still-unclaimed body focus, then focus without scroll.
     * Release the completed claim; an obsolete continuation leaves a replacement generation untouched
     * and removed/unavailable controls never receive deferred focus.
     */
    async function restorePendingFocus(): Promise<void> {
        const target = focusTarget;
        const generation = focusGeneration;
        if (!target) return;

        // Retain cancellation listeners until Vue has applied the enabled state.
        // Generation checks also retire a completion superseded by a new cycle.
        await nextTick();
        if (focusTarget !== target || generation !== focusGeneration) return;

        // A parent fieldset can disable a field without setting its own disabled
        // property. Effective native disabling must also veto restoration.
        if (mounted && source.element.value === target && target.isConnected && !target.disabled && !target.matches(':disabled')
            && !source.pending.value && source.isAvailable() && document.activeElement === document.body)
            target.focus({preventScroll: true});
        clearPendingFocus();
    }

    /**
     * Release the pending claim when the supplied focus event targets another actual control.
     * Ignore focus on the claimed node or document.body, since native disabling may temporarily move
     * focus to body before a valid restoration. No new focus target is chosen here; explicit user/
     * programmatic focus elsewhere wins over the original command's temporary claim.
     */
    function receiveOtherFocus(event: FocusEvent): void {
        if (event.target !== focusTarget && event.target !== document.body) clearPendingFocus();
    }

    /**
     * Invalidate queued focus completions and release the retained node plus all associated cancellation listeners.
     * Advance generation even when no node is retained, then remove pointer/keyboard/focus/window-blur
     * listeners for an existing claim. This cleanup changes no operation or DOM value and prevents a
     * late completion from restoring focus in a replacement actor or interaction lifetime.
     */
    function clearPendingFocus(): void {
        focusGeneration++;
        if (!focusTarget) return;
        focusTarget = null;
        document.removeEventListener('pointerdown', clearPendingFocus, true);
        document.removeEventListener('keydown', clearPendingFocus, true);
        document.removeEventListener('focusin', receiveOtherFocus, true);
        window.removeEventListener('blur', clearPendingFocus);
    }

    /**
     * Mark this component unmounted and release any pending node/listeners through the same cleanup owner.
     * The mounted fence remains false for already queued nextTick continuations, so a retired input
     * cannot reclaim focus after removal. No sibling action, retained draft or asynchronous command
     * is cancelled or acknowledged by this presentation teardown.
     */
    function retirePendingFocus(): void {
        mounted = false;
        clearPendingFocus();
    }
}
