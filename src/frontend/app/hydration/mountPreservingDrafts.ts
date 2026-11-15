/**
 * Preserves genuine edits entered into the server-rendered document before Vue modules finish loading.
 * Text/autofill controls use existing native default comparison; number/checkbox/file/select owners
 * opt in explicitly. Capture remains private to one mount, restores only original still-editable
 * nodes/options with matching identity and dispatches only input/change to synchronize their existing
 * local models. No hidden admission value, identity selector, click or submit command is replayed.
 * After Vue's admitted first render, settle each restoration before the next composite draft update;
 * selected FileLists/secrets never become bootstrap, storage or transferable-by-ID state.
 */

import type {HydrationOptionState, HydrationDraftField as DraftField, HydrationTextSelection as TextSelection, HydrationDraftState as DraftState, HydrationCapturedDraft as CapturedDraft} from '../../../types/browser/FrontendAppTypes';
import type {App} from 'vue';
import {nextTick} from 'vue';

const textInputTypes = new Set(['text', 'search', 'email', 'password', 'tel', 'url']);
const draftAttribute = 'data-hydration-draft';

/**
 * Check whether the supplied original input/textarea/select may author a draft now.
 * Native :disabled includes an ancestor fieldset, and readonly text controls are excluded.
 * The predicate reads current DOM admission only; it neither grants resource permission nor
 * changes field value, focus or disabled state.
 */
function editable(field: DraftField): boolean {
    return !field.matches(':disabled') && !('readOnly' in field && field.readOnly);
}

/**
 * Capture only a genuine edited currently editable original control, returning undefined for unchanged or unsupported input.
 * Text/textarea use defaultValue and optional current caret; opted-in number/checkbox/file/select
 * use their own native state, with exact FileList and option-object identities retained locally.
 * Single-select default-first behavior is accounted for. Store node/type/marker/ID/name with the
 * state so later restoration cannot transfer secrets or selection into a replacement control.
 */
function captureDraft(field: DraftField): CapturedDraft | undefined {
    if (!editable(field)) return;
    const marker = field.getAttribute(draftAttribute);
    const inputType = field instanceof HTMLInputElement ? field.type : null;
    let state: DraftState;

    // Text/autofill retains the established policy. Other control kinds require an explicit
    // declaration by their draft owner; locale/profile selectors and command controls never opt in.
    if (field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement
        && (textInputTypes.has(field.type) || marker !== null && field.type === 'number')) {
        if (field.value === field.defaultValue) return;
        const selection: TextSelection | null = field === document.activeElement && field.selectionStart !== null
            ? {start: field.selectionStart, end: field.selectionEnd ?? field.selectionStart,
                direction: field.selectionDirection ?? 'none'} : null;
        state = {kind: 'value', value: field.value, selection};
    } else if (marker !== null && field instanceof HTMLInputElement && field.type === 'checkbox') {
        if (field.checked === field.defaultChecked) return;
        state = {kind: 'checked', checked: field.checked, value: field.value};
    } else if (marker !== null && field instanceof HTMLInputElement && field.type === 'file') {
        if (!field.files?.length) return;
        state = {kind: 'files', files: field.files};
    } else if (marker !== null && field instanceof HTMLSelectElement) {

        // A single select with no authored selected attribute defaults to its first option.
        // Keep option identities too: a refreshed option set has different admission and must
        // never inherit an earlier selection merely because its index/value happens to match.
        const options = Array.from(field.options);
        const hasDefault = options.some(option => option.defaultSelected);
        const selected = options.map(captureOption);
        const changed = options.some((option, index) => option.selected !==
            (option.defaultSelected || !hasDefault && !field.multiple && index === 0));
        if (!changed) return;
        state = {kind: 'selection', multiple: field.multiple, options: selected};
    } else return;

    return {field, inputType, marker, id: field.id, name: field.name, state};
}

/**
 * Capture one original select option's object identity, current value and selected flag.
 * The mount-local snapshot lets restoration reject replaced/reordered options even when their
 * textual values happen to match. This helper changes no option/default selection and places
 * no state in bootstrap, storage or another component's draft.
 */
function captureOption(option: HTMLOptionElement): HydrationOptionState {
    return {option, value: option.value, selected: option.selected};
}

/**
 * Inspect the supplied original document container for any currently eligible genuine draft using the same capture rules as mount.
 * Return immediately on the first edit and discard temporary captures; startup reload guards
 * retain only this live predicate, not secret values/files. No event handler runs and no second
 * dirty-field implementation can drift from actual hydration restoration.
 */
export function hasHydrationDrafts(container: Element): boolean {

    // Do not maintain another dirty-field definition for release recovery. The
    // temporary capture is discarded immediately and never enters browser storage.
    for (const field of container.querySelectorAll<DraftField>('input, textarea, select')) {
        if (captureDraft(field)) return true;
    }
    return false;
}

/**
 * Restore one mount-local captured edit only to its original connected editable node within the same container.
 * Require matching ID/name/marker/input type and, for checkbox/select, the same choice/options/
 * admission. Reapply exact value/check/FileList/selection and dispatch only input/change to
 * existing models, never click/submit. Preserve a captured text caret only if focus still belongs
 * to that node; browser selection limitations are consumed without stealing focus or moving
 * state to a replaced/forbidden control.
 */
function restoreDraft(draft: CapturedDraft, container: Element): void {
    const {field, state} = draft;
    if (!field.isConnected || !container.contains(field) || !editable(field)
        || field.id !== draft.id || field.name !== draft.name
        || field.getAttribute(draftAttribute) !== draft.marker
        || field instanceof HTMLInputElement && field.type !== draft.inputType) return;

    // Native input/change events synchronize opted-in local models; submit/click and arbitrary
    // command callbacks are never replayed. A selected upload stays a FileList on its original
    // input, never a serialized bootstrap value or a transfer by name/ID to another view.
    let eventType = 'change';
    switch (state.kind) {
        case 'value':
            field.value = state.value;
            eventType = 'input';
            break;
        case 'checked':

            // A reused checkbox node can represent a different choice without changing
            // its type or marker. Do not apply the earlier checked state to that choice.
            if (field.value !== state.value) return;
            (field as HTMLInputElement).checked = state.checked;
            break;
        case 'files':
            if ((field as HTMLInputElement).files !== state.files) {
                (field as HTMLInputElement).files = state.files;
            }
            break;
        case 'selection': {
            const select = field as HTMLSelectElement;
            const current = select.options;
            if (select.multiple !== state.multiple || current.length !== state.options.length) return;
            for (let index = 0; index < current.length; index++) {
                const captured = state.options[index]!;
                if (current[index] !== captured.option || current[index]!.value !== captured.value
                    || captured.selected && current[index]!.matches(':disabled')) return;
            }
            for (const {option, selected} of state.options) option.selected = selected;
            break;
        }
    }
    field.dispatchEvent(new Event(eventType, {bubbles: true}));

    // Preserve the user's original focus/caret without stealing focus if the admitted tree
    // deliberately moved it. Number/checkbox/select/file controls have no text selection.
    if (state.kind === 'value' && state.selection && field === document.activeElement) {
        try {
            (field as HTMLInputElement | HTMLTextAreaElement).setSelectionRange(
                state.selection.start, state.selection.end, state.selection.direction,
            );
        } catch { /* Some browser/input combinations cannot restore a text selection. */ }
    }
}

/**
 * Mount the supplied Vue application while retaining genuine pre-module edits from original controls in the supplied container.
 * Capture privately before mount, await the first admitted DOM update, then restore each still-
 * eligible node and settle its reactive update before the next composite control. Clear captured
 * references on normal completion; failures propagate to startup. The caller enables normal
 * application reads only afterward, and no identity/command action or cross-node file transfer
 * is replayed during synchronization.
 */
export async function mountPreservingDrafts(app: App, container: Element): Promise<void> {

    // Snapshot values privately before Vue writes its initial models. Captured secrets/files
    // remain local to this call and are released after the same original nodes are reconciled.
    const drafts: CapturedDraft[] = [];
    for (const field of container.querySelectorAll<DraftField>('input, textarea, select')) {
        const draft = captureDraft(field);
        if (draft) drafts.push(draft);
    }

    app.mount(container);

    // Mounted owners can synchronously retire admission and queue a DOM update. Settle
    // that first render before any captured value reaches a newly forbidden control.
    await nextTick();
    for (const draft of drafts) {
        restoreDraft(draft, container);

        // Permission masks and other composite drafts propagate through child props. Settle
        // each update before replaying the next edit so it cannot overwrite an earlier bit.
        await nextTick();
    }
    drafts.length = 0;
}
