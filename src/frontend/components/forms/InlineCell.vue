<script setup lang="ts">

/**
 * Owns the reusable inline field editor used by admitted list/schedule table cells.
 * The caller supplies readable value, field/write admission, comparison token, native constraints and an
 * injected save operation; local state retains one lexical string draft plus separate raw and trimmed
 * original baselines. Explicit entry/review, blur/Enter saves and cancellation preserve existing focus and
 * no-change behavior, including text composition and unfinished numeric spelling. The shared draft/focus
 * owners protect departure and pending DOM lifetime; partial field loss can retain readable dirty input
 * without granting another write, and remotely changed values require review before submission.
 */


import type {InlineCellProps, InlineCellEmits} from '../../../types/browser/FrontendComponentTypes';
import {computed, nextTick, onBeforeUnmount, ref, watch} from 'vue';
import {useFrontend} from '../../app/context';
import {useDraftProtection} from '../../composables/commands/command';
import {usePendingFocus} from '../../composables/presentation/pendingFocus';
import ActionButton from '../feedback/ActionButton.vue';

const props = withDefaults(defineProps<InlineCellProps>(), {writeAdmission: true});
const emit = defineEmits<InlineCellEmits>();
const context = useFrontend();
const {messages} = context;
const editing = ref(false);
const input = ref<HTMLInputElement | HTMLTextAreaElement | null>(null);

// Keep the DOM's string value even for number inputs. Vue's numeric v-model coercion
// otherwise changes this draft to a number before its trim/validation/save boundary.
const local = ref('');

// The raw snapshot remains the concurrency authority. Editing presents trimmed
// text, so its no-change baseline must be separate: merely opening padded stored text
// must neither normalize persistence nor mark the enclosing page dirty.
const original = ref('');
const editableOriginal = ref('');
const token = ref('');
const pending = ref(false);

// Enter/Ctrl+Enter can disable the focused editor before a rejected save retains
// its draft. Reuse the action focus lifetime instead of copying DOM recovery;
// ordinary blur saves and successful removal acquire no replacement focus.
usePendingFocus({element: input, pending, isAvailable: isEditorAvailable});
const remoteChanged = computed(() => editing.value && String(props.value ?? '') !== original.value);
const dirty = computed(() => editing.value && local.value.trim() !== editableOriginal.value);
watch(() => props.token, latest => {

    // An item's other field can change while this one is being edited. The server compares
    // only this PATCH field, and an unchanged displayed value can adopt the new token safely.
    if (editing.value && !remoteChanged.value && latest !== undefined) token.value = latest;
});

// The containing page aggregates this editor with other mounted forms. A standalone
// cell remains its own departure owner; no form values leave this component.
useDraftProtection({
    dirty: () => dirty.value,
    busy: () => pending.value,
    unknownMessage: 'draft.leaveUnknown',
});
watch(
    () => props.editable,
    (allowed) => {

        // Field-only grant loss does not revoke the readable row or discard its
        // dirty draft. Retain that disabled input until explicit Cancel/departure.
        if (!allowed && !pending.value && !dirty.value) cancel();
    },
);

/**
 * Report whether the retained input may reclaim pending focus under current feature and hydration state.
 * Require editing, a currently supplied token, field/write admission, enabled props and completed hydration.
 * A readable conflict may still be focused for review, while a retired grant cannot receive deferred
 * focus merely because an old DOM input or lexical draft remains mounted.
 */
function isEditorAvailable(): boolean {
    return editing.value && !!props.token && props.editable && props.writeAdmission
        && !props.disabled && !props.unavailableReason && context.hydrated.value;
}

/**
 * Open one editor from the displayed value/token only while field admission and enabled state permit entry.
 * Tokenless/already editing states do nothing; missing write admission emits denied with the optional
 * source event. Capture raw comparison spelling and trimmed editable baseline separately, emit editing
 * and focus after Vue mounts the input without selecting text. Opening padded saved text therefore
 * creates neither a dirty normalization command nor a replacement-first-character interaction.
 */
async function begin(source?: Event): Promise<void> {
    if (!props.token || !props.editable || props.disabled || props.unavailableReason || editing.value) return;
    if (!props.writeAdmission) {
        emit('denied', source);
        return;
    }

    original.value = String(props.value ?? '');
    editableOriginal.value = original.value.trim();
    local.value = editableOriginal.value;
    token.value = props.token;
    editing.value = true;
    emit('editing', true);

    await nextTick();

    // Editing focuses the existing value without selecting it. Selecting
    // here changes the first typed character from an insertion into a replacement.
    input.value?.focus();
}

/**
 * Leave the current local edit session only when it exists and no save is pending.
 * Set editing false and notify the parent so row/drag/departure aggregation releases its editor state;
 * this sends no save and does not normalize persisted text. Retained internal strings are not submitted,
 * and pending blur/Enter work cannot be cancelled into a second conflicting input lifetime.
 */
function cancel(): void {
    if (pending.value || !editing.value) return;
    editing.value = false;
    emit('editing', false);
}

/**
 * Adopt the currently supplied token/raw displayed baseline while retaining the user's lexical local value.
 * A missing token is a no-op; refresh the separate trimmed no-change baseline and refocus next tick so
 * the conflict can be deliberately re-evaluated. This performs no save, selected-identity change or
 * permission inference, and a retained readable draft still needs current write/field admission to commit.
 */
function review(): void {
    if (!props.token || props.unavailableReason) return;
    token.value = props.token;
    original.value = String(props.value ?? '');

    // Reviewing new authority retains the user's draft, while no-change detection
    // adopts the same normalized baseline as a newly opened editor.
    editableOriginal.value = original.value.trim();
    void nextTick(() => input.value?.focus());
}

/**
 * Submit the Enter or textarea Ctrl+Enter shortcut only after browser text composition has finished.
 * A composing KeyboardEvent keeps its native default action and performs no commit; otherwise prevent
 * default and delegate the original event to the same commit owner used by blur. The method creates
 * no second save path, so pending-state/conflict/constraint checks remain shared with every submission.
 */
function commitOnEnter(event: KeyboardEvent): Promise<void> | void {

    // A composing Enter belongs to the browser/IME, including its default action.
    // Guard before preventing it so no partial draft is saved or editor removed.
    if (event.isComposing) return;
    event.preventDefault();
    return commit(event);
}

/**
 * Submit only this editor's current trimmed draft and captured token through the injected save operation.
 * Require current token/field/enabled/editing state and no pending/remote conflict, cancel a genuine no-op,
 * and emit denied if write admission has narrowed. Invoke native validity only when required/maxLength
 * constraints were supplied, then hold one pending lifetime across save. A true result closes editing;
 * false or a thrown failure retains the input/draft, with finally releasing pending and no automatic replay.
 */
async function commit(source?: Event): Promise<void> {
    if (!props.token || !editing.value || !props.editable || props.disabled || props.unavailableReason
        || pending.value || remoteChanged.value) return;
    if (!dirty.value) {
        cancel();
        return;
    }

    // A refreshed write grant can retire while the user's readable draft stays
    // mounted. Neither an old input nor a synthetic blur authorizes submission.
    if (!props.writeAdmission) {
        emit('denied', source);
        return;
    }

    // Inline editors submit on blur/Enter without validating a containing
    // form. A number input's implicit step must not add a new rejection policy;
    // validate only constraints explicitly supplied by the field's owner.
    if ((props.required || props.maxLength !== undefined) && !input.value?.reportValidity()) return;

    pending.value = true;
    try {
        if (await props.save(local.value.trim(), token.value)) {
            editing.value = false;
            emit('editing', false);
        }
    } finally {
        pending.value = false;
    }
}
onBeforeUnmount(() => {

    // A remotely deleted row must release the page's drag lock exactly once.
    if (editing.value) emit('editing', false);
});

// Explicit edit buttons delegate to the same field entry/authority/lifetime as
// double-click; callers never maintain a second inline draft or input mirror.
defineExpose({begin});
</script>

<template>
    <component :is="tag ?? 'td'"
        :data-edit="editable && !unavailableReason ? label : undefined"
        @dblclick="begin"
        @keydown.enter.self.prevent="begin"
        :tabindex="editable && !unavailableReason ? 0 : undefined"
        :aria-label="editable && !unavailableReason ? label : undefined"
    >
        <template v-if="editing">
            <textarea v-if="multiline" ref="input" :value="local"
                class="form-control form-control-sm text-bg-dark" :aria-label="label"
                :disabled="pending || disabled || !!unavailableReason || !editable || !props.token" :required="required" :maxlength="maxLength"
                :rows="rows ?? 5" :placeholder="placeholder" @input="local = ($event.target as HTMLTextAreaElement).value"
                @blur="commit" @keydown.ctrl.enter="commitOnEnter" @keydown.esc.prevent="cancel"></textarea>
            <input v-else
                ref="input"
                :value="local"
                class="form-control form-control-sm text-bg-dark"
                :type="numeric ? 'number' : 'text'"
                :aria-label="label"
                :disabled="pending || disabled || !!unavailableReason || !editable || !props.token"
                :required="required"
                :maxlength="maxLength"
                @input="local = ($event.target as HTMLInputElement).value"
                @blur="commit"
                @keydown.enter="commitOnEnter"
                @keydown.esc.prevent="cancel"
            />

            <!-- Blur/Enter saves have no initiating button. Keep progress beside
                 the retained editor for its entire existing save/read lifetime. -->
            <span v-if="pending" class="d-inline-flex align-items-center gap-1 small text-body-secondary mt-1" role="status">
                <span class="spinner-border spinner-border-sm" aria-hidden="true"></span>
                {{ messages.t('common.pending') }}
            </span>
            <ActionButton v-if="(!editable || unavailableReason) && !remoteChanged"
                class="btn-sm mt-1" variant="outline-secondary" :disabled="pending || disabled" @click="cancel">
                {{ messages.t('common.cancel') }}
            </ActionButton>
            <div v-if="remoteChanged" class="frontend-inline-conflict small text-warning mt-1">
                {{ messages.t('draft.readConflict') }}
                <div>{{ messages.t('draft.conflictValue', {value: String(value ?? '')}) }}</div>
                <ActionButton
                    v-if="props.token && !unavailableReason"
                    class="btn-sm"
                    variant="outline-warning"
                    @mousedown.prevent
                    @click="review"
                >
                    {{ messages.t('draft.review') }}
                </ActionButton>
                <ActionButton class="btn-sm ms-1" variant="outline-secondary" @click="cancel">
                    {{ messages.t('common.cancel') }}
                </ActionButton>
            </div>
        </template>
        <template v-else>
            <slot>{{ value }}</slot>
            <ActionButton v-if="unavailableReason" class="btn-sm ms-1" variant="outline-secondary"
                :aria-label="messages.t('common.editField', {field: label})" :unavailable-reason="unavailableReason"
                ><i class="bi bi-pencil" aria-hidden="true"></i></ActionButton>
        </template>
    </component>
</template>
