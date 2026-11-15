/**
 * Owns one component-local delayed string projection used by picker/search presentation.
 * The source remains the caller's immediate draft; a single native timeout publishes its latest value
 * and optionally reports settlement even when returning to an unchanged result string. Unmount clears
 * that timer through the Vue lifecycle. This helper observes no disclosure, actor or request state,
 * so callers retain actual read eligibility/generation retirement rather than debounce granting dispatch.
 */

import {onBeforeUnmount, ref, watch, type Ref} from 'vue';
import type {FrontendDebouncedSettlement} from '../../../types/browser/FrontendUiTypes';

/**
 * Create a string ref initialized from source and update it after the caller's native timeout delay, default two hundred milliseconds.
 * Watch the source without mutating it, keep one replacement timer and invoke optional settled after
 * publication even when result equality would suppress another value watcher. The component lifecycle
 * owns disposal; selection/pagination and current read admission remain separate caller operations.
 */
export function useDebouncedValue(source: Ref<string>, delay = 200, settled?: FrontendDebouncedSettlement): Ref<string> {
    const result = ref(source.value);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending = source.value;

    /**
     * Publish the latest pending string to this helper's result when its current native timer fires.
     * Clear the retained timer handle before invoking the optional settlement callback with that same
     * string; callback failures are not converted into a read result here. No query, selection, actor
     * change or command is dispatched by the helper itself.
     */
    function apply(): void {
        result.value = pending;
        timer = undefined;
        settled?.(pending);
    }

    /**
     * Replace any previous timeout with one for the newly observed source string.
     * Retain value as pending without changing the immediate source or publishing an intermediate result;
     * the native timer applies the supplied delay semantics. Read/disclosure owners still decide whether
     * the eventual settlement may start work, including cancellation or returning to an earlier query.
     */
    function schedule(value: string): void {
        if (timer !== undefined) clearTimeout(timer);
        pending = value;
        timer = setTimeout(apply, delay);
    }

    /**
     * Clear this component's retained native timeout before its Vue owner unmounts.
     * No result/source value or caller draft is reset, and no settlement callback is invoked as cleanup.
     * Vue retires the watcher with the component; this helper does not treat merely hiding a still-
     * mounted picker as unmount or take over that caller's request cancellation policy.
     */
    function dispose(): void {
        if (timer !== undefined) clearTimeout(timer);
    }

    watch(source, schedule);
    onBeforeUnmount(dispose);
    return result;
}
