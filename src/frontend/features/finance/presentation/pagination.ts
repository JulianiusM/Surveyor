/**
 * Owns local paging of caller-selected Finance ledger and coverage rows.
 * Consumers supply the current row getter and reactive page size while retaining search, sorting, expansion
 * and explicit reset policies. The composable derives slices and clamps a shrinking result without copying
 * the saved projection, fetching another page or changing the server's financial state.
 */

import {computed, ref, watch} from 'vue';
import type {Ref} from 'vue';
import type {FinancePaginationRows} from '../../../../types/browser/FrontendFinanceReviewTypes';

/**
 * Create zero-based page state, total pages and the visible slice for rows at the supplied reactive size.
 * Recompute from the caller's current projection and keep at least one display page even for no rows. Watch
 * page-count shrinkage to release an out-of-range page; search/filter resets remain deliberate caller actions.
 * Callers maintain a positive integer size and nonnegative page; the returned refs own presentation only
 * and issue no requests or row mutations.
 */
export function useFinancePagination<T>(rows: FinancePaginationRows<T>, size: Ref<number>) {
    const page = ref(0);
    const pages = computed(() => Math.max(1, Math.ceil(rows().length / size.value)));
    const visible = computed(() => rows().slice(page.value * size.value, (page.value + 1) * size.value));

    // A source shrinking during refresh cannot leave an empty out-of-range page.
    // Resetting after a filter change remains the caller's deliberate policy.
    watch(pages, clampPage);

    /**
     * Apply the newly computed page count as an upper bound on the current local page.
     * A shrinking source can move the viewer to its last remaining page; growing results retain the current page.
     * The caller remains responsible for a nonnegative page; this helper does not add a lower-bound repair.
     * Only pagination state changes; the caller's rows, filters and saved data remain untouched.
     */
    function clampPage(count: number): void { page.value = Math.min(page.value, count - 1); }

    return {page, pages, visible};
}
