/**
 * Shares drag-gesture capture and insertion feedback across Packing/Drivers rows and Activity schedule cards.
 * Each feature supplies current action eligibility, ordered IDs, its reviewed comparison token and
 * generated reorder command. A gesture captures one immutable membership/token snapshot, paints the
 * exact before/after edge and consumes that gesture before a single drop submission. Background reads
 * never advance its token; server comparison/rejection/uncertainty remains with the feature command.
 * Revocation, command locks and scope disposal release only gesture presentation, requiring a new drag.
 */

import type {ListReorderUseListReorderIdToken, ListReorderUseListReorderIdAfter, FrontendListReorderSource} from '../../../types/browser/FrontendListTypes';

import {onScopeDispose, ref, watchEffect} from 'vue';

/**
 * Create drag-start/over/leave/drop handlers and CSS-state projection for the supplied feature reorder source.
 * Retain only one gesture's ID/order/token and insertion target, leaving saved ordering and
 * mutation dispatch with the feature. Eligibility loss or scope disposal clears the gesture;
 * concurrent server changes never silently replace its original reviewed comparison token.
 */
export function useListReorder(source: FrontendListReorderSource) {
    const dragged = ref<ListReorderUseListReorderIdToken | null>(null);
    const target = ref<ListReorderUseListReorderIdAfter | null>(null);

    /**
     * Capture an admitted row ID, original ordered membership and comparison token from the drag-start event.
     * Reset a previous gesture first, reject unavailable/missing-token/nonmember starts with preventDefault,
     * and copy the IDs before publishing native move payload/effect. Later polling cannot change this
     * gesture's baseline; beginning a drag changes no saved order and issues no command.
     */
    function begin(id: string, event: DragEvent): void {
        reset();
        const token = source.token();
        const ids = source.ids();
        if (!source.available() || !token || !ids.includes(id)) {
            event.preventDefault();
            return;
        }

        // Keep one original membership/token even if a background read completes.
        dragged.value = {id, token, ids: [...ids]};
        event.dataTransfer?.setData('text/plain', id);
        if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
    }

    /**
     * Forget the current dragged snapshot and insertion marker together.
     * Drop consumes the gesture through this operation before awaiting a command, and eligibility
     * loss/unmount use the same cleanup. It changes no feature row ordering, comparison token or
     * command outcome, so a later grant requires another deliberate drag-start capture.
     */
    function reset(): void { dragged.value = null; target.value = null; }

    /**
     * Preview a valid target member's upper/lower insertion edge from the current row's geometry.
     * Reject absent/locked/self/cross-membership drags and clear their marker; valid targets prevent
     * default and advertise native move feedback. Retain only target ID plus after flag, without
     * optimistically reordering rows or allowing a different Activity day's membership into the gesture.
     */
    function over(id: string, event: DragEvent): void {
        const original = dragged.value;
        if (!original || !source.available() || original.id === id || !original.ids.includes(id)) {
            target.value = null;
            return;
        }

        // Keep cells and controls under the same row-sized target. A lower-half
        // placement can append after the final row, which before-only drops cannot.
        event.preventDefault();
        const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
        target.value = {id, after: event.clientY > bounds.top + bounds.height / 2};
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    }

    /**
     * Clear this row's insertion marker only when the drag actually leaves the row subtree.
     * Movement among descendant cells/controls preserves the same marker using relatedTarget containment.
     * The captured source gesture remains intact for another valid target, and no row order or
     * server command is changed by this presentation-only leave handler.
     */
    function leave(id: string, event: DragEvent): void {
        const row = event.currentTarget as HTMLElement;
        if (event.relatedTarget instanceof Node && row.contains(event.relatedTarget)) return;
        if (target.value?.id === id) target.value = null;
    }

    /**
     * Return the shared dragging/before/after class booleans for the supplied row/card ID.
     * The values derive solely from this gesture snapshot and insertion target, supporting table
     * rows and Activity cards with one style contract. This projection mutates no source ordering
     * and performs no permission, comparison-token or command admission work.
     */
    function classes(id: string): Record<string, boolean> {
        return {'frontend-reorder-dragging': dragged.value?.id === id,
            'frontend-reorder-before': target.value?.id === id && !target.value.after,
            'frontend-reorder-after': target.value?.id === id && target.value.after};
    }

    /**
     * Consume the current gesture and submit its original token plus one calculated reordered membership at most once.
     * Prevent native drop, reset presentation before validation/await, and reject missing/self/nonmember
     * or newly unavailable targets. Remove/insert the original ID at the previewed edge; an unchanged
     * order is a no-op. Feature submit owns asynchronous failure, server comparison and uncertainty;
     * a background read never supplies a newer token or silently changes the reviewed membership.
     */
    async function drop(id: string, event: DragEvent): Promise<void> {
        event.preventDefault();
        const original = dragged.value;
        const after = target.value?.id === id && target.value.after;
        reset();
        if (!original || original.id === id || !original.ids.includes(id) || !source.available()) return;

        // The feature retains comparison/rejection/uncertainty ownership. Never
        // silently replace the captured token with a newer server projection.
        const ids = original.ids.filter(current => current !== original.id);
        ids.splice(ids.indexOf(id) + (after ? 1 : 0), 0, original.id);
        if (ids.every((current, position) => current === original.ids[position])) return;
        await source.submit(ids, original.token);
    }

    // Revocation, command locks and unmount release a gesture and its marker;
    // a later grant must require another deliberate drag-start/token capture.
    watchEffect(() => { if (!source.available()) reset(); });
    onScopeDispose(reset);

    return {begin, over, leave, classes, drop, reset};
}
