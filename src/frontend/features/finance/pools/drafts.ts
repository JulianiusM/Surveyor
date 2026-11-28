/**
 * Owns the mounted Finance section's registry of existing form guard predicates.
 * Sibling pool forms register how to read their current pool identity and dirty/pending/unknown state; saved-input
 * preview/apply consult that registry for the selected pool. The registry stores no draft fields or finance DTOs,
 * performs no save, and releases each form registration on unmount.
 */

import type {FrontendFinanceDraft as FinanceDraft, FinanceDraftGuard} from '../../../../types/browser/FrontendFinanceReviewTypes';
import type {InjectionKey} from 'vue';
import {inject, onBeforeUnmount, provide} from 'vue';

// Only mounted form predicates are registered. Saved finance data and field
// values stay with their existing query/form owners, scoped to this section.
const draftsKey: InjectionKey<Set<FinanceDraft>> = Symbol('finance-drafts');

/**
 * Provide one section-local registry for mounted Finance forms and return its per-pool review guard.
 * The registry holds existing live getter callbacks instead of copying values. Descendants opt in through
 * useFinanceDraft; an independent section receives its own set and no global draft state is introduced.
 */
export function provideFinanceDrafts(): FinanceDraftGuard {
    const drafts = new Set<FinanceDraft>();
    provide(draftsKey, drafts);

    /**
     * Ask whether any currently registered form for poolId reports dirty, pending or unknown state.
     * Read pool identities and guard results at review time so sibling pools do not block each other and no old
     * snapshot can authorize a calculation. The boolean describes local review readiness, not server permission.
     */
    return function hasPendingEdits(poolId: string): boolean {

        // Dirty, pending and unknown inputs cannot authorize a saved preview.
        return [...drafts].some(draft => draft.poolId() === poolId && draft.blocked());
    };
}

/**
 * Register a mounted form's live poolId and blocked callbacks with its nearest section registry.
 * Standalone consumers with no provider retain their ordinary behavior. When a provider exists, remove exactly
 * this registration on unmount; neither its field values nor an asynchronous command result are copied or canceled.
 */
export function useFinanceDraft(poolId: FinanceDraft['poolId'], blocked: FinanceDraft['blocked']): void {
    const drafts = inject(draftsKey, null);
    if (!drafts) return;

    // Getter ownership preserves the current pool and lexical form state. No
    // registration survives unmount or private actor/source retirement.
    const draft = {poolId, blocked};
    drafts.add(draft);
    onBeforeUnmount(() => drafts.delete(draft));
}
