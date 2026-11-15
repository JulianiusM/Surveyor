/**
 * Owns only the native file-input ref and its alignment with an actual feature-owned File draft release.
 * A non-immediate watcher preserves SSR/pre-hydration browser selection and never binds a nonempty file
 * value from JavaScript. When the caller changes its selected File to null, the same chooser's native
 * FileList is released without remount or another change event. File bytes, comparison evidence and
 * confirmed/rejected/uncertain command decisions remain with the feature rather than a reusable control cache.
 */

import {ref, watch} from 'vue';
import type {Ref} from 'vue';
import type {FrontendValueGetter} from '../../../types/browser/FrontendUiTypes';

/**
 * Return a native input ref whose chooser clears only when selectedFile's live getter changes to null.
 * Keep the watch non-immediate so initial hydration/autofill selection is not erased; the caller
 * retains the actual File and decides when confirmed completion or accepted departure releases it.
 * This helper neither copies bytes, fills a FileList nor validates media/upload permission.
 */
export function useFileSelectionRelease(selectedFile: FrontendValueGetter<File | null>): Ref<HTMLInputElement | null> {
    const input = ref<HTMLInputElement | null>(null);

    // Observe releases rather than initialize the chooser from its model. File
    // controls cannot bind a nonempty value, and hydration may still be restoring
    // an early browser selection through the feature's ordinary change event.
    watch(selectedFile, clearReleasedSelection);
    return input;

    /**
     * Clear the mounted chooser's value only for an explicit null File received from its feature owner.
     * Non-null selections and absent DOM refs are no-ops, preserving rejected/unknown drafts and their
     * original input node. Assign the empty native value to release FileList without emitting change,
     * submitting a request or maintaining another selected-file model.
     */
    function clearReleasedSelection(file: File | null): void {
        if (file !== null || !input.value) return;

        // Clearing a file input releases its native FileList without recreating
        // the node, retaining a second draft or emitting another change event.
        input.value.value = '';
    }
}
