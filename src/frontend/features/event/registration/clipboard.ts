/**
 * Owns browser clipboard delivery and per-button cooldowns for Event links and participant addresses.
 * Event views supply the exact admitted text and retain their own business-command feedback. The helper uses
 * the modern clipboard API or a temporary selection fallback, restores focus after that fallback, and retires
 * its local timers on unmount without interpreting copy delivery as registration or link persistence.
 */

import {onBeforeUnmount, reactive} from 'vue';
import {copyClipboardText} from '../../../app/clipboard';

/**
 * Create one mounted Event view's reactive set of pending Copy buttons and local cooldown timers.
 * The returned copy operation uses caller-supplied button keys/text, while reset retires their presentation
 * when actor or resource ownership changes. Unmount permanently closes this instance; no draft, command
 * receipt or clipboard text is stored outside the owning view.
 */
export function useEventClipboard() {
    const pending = reactive(new Set<string>());
    const timers = new Set<ReturnType<typeof setTimeout>>();
    let active = true;
    let generation = 0;
    onBeforeUnmount(retire);

    /**
     * Copy value for one button key only while this clipboard owner is active and that key is idle.
     * Retain its captured generation through the asynchronous browser call and the 300ms cooldown. Clipboard
     * errors are swallowed as copy-only delivery failures; they neither reject an Event mutation nor create a
     * business receipt. A reset/unmount prevents the old operation from scheduling a later button release.
     */
    async function copy(key: string, value: string): Promise<void> {
        if (!active || pending.has(key)) return;
        const admittedGeneration = generation;
        pending.add(key);
        try { await copyClipboardText(value); }
        catch { /* Copy does not turn clipboard rejection into a business result. */ }
        finally {

            // A retired component needs no timer or retained invoker identity.
            if (active && generation === admittedGeneration) {
                const timer = setTimeout(

                /**
                 * End this captured button's cooldown after clipboard delivery has settled.
                 * Remove its key from pending and remove this timer handle from the owner's cleanup set. Reset/unmount clear
                 * owned timers separately, so this callback carries no request, identity or persistence responsibility.
                 */
                function releaseInvoker() {
                    pending.delete(key);
                    timers.delete(timer);
                }, 300);
                timers.add(timer);
            }
        }
    }

    /**
     * Permanently close this mounted clipboard instance before releasing its local presentation state.
     * Mark it inactive so an outstanding browser copy cannot schedule new work, then reuse reset to clear timers
     * and pending button keys. The already dispatched browser copy itself is not canceled or replayed.
     */
    function retire(): void {
        active = false;
        reset();
    }

    /**
     * Release all pending Copy buttons and cooldown timers when the current Event/actor visit changes.
     * Increment the local generation before clearing handles so a later completion from the old visit cannot
     * reinstall its cooldown. This releases presentation ownership without canceling the browser's clipboard promise.
     */
    function reset(): void {

        // A later settlement from that visit cannot schedule another button release.
        generation++;
        for (const timer of timers) clearTimeout(timer);
        timers.clear();
        pending.clear();
    }
    return {pending, copy, reset};
}
