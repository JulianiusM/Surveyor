<script setup lang="ts">

/**
 * Owns the reusable initialized action button used by feature commands, read recovery and dialog controls.
 * Caller props select appearance, native type, explicit disabling, spinner and optional shared operation state;
 * the initialization/action owner combines those inputs into disabled and busy presentation. Pending focus is
 * retained through the shared DOM-focus helper while the caller keeps actual command admission, handlers and
 * outcomes. The slot supplies the visible label and this component dispatches no HTTP work of its own.
 */


import type {ActionButtonProps} from '../../../types/browser/FrontendComponentTypes';
import {ref, useId} from 'vue';
import {useActionState} from '../../app/context';
import {usePendingFocus} from '../../composables/presentation/pendingFocus';

// Specialized list-group actions retain their caller-owned appearance, while
// this same button owns initialization, pending and transient focus behavior.
const props = withDefaults(defineProps<ActionButtonProps>(),
    {pending: false, disabled: false, showSpinner: true, unstyled: false, variant: 'primary', type: 'button'});

// Render actual disabled controls until their JS handlers have initialized. HTML
// navigation and Help GET submission retain their own ordinary anchors/buttons.
const action = useActionState({eligible: isEligible, pending: isPending, blocked: isBlocked});
const element = ref<HTMLButtonElement | null>(null);
const reasonId = useId();

// Buttons and retained inline editors share one pending DOM-focus owner; actual
// availability, operation admission and visual treatment stay with this control.
usePendingFocus({element, pending: action.pending, isAvailable: action.isAvailable});

/**
 * Read the supplied operation state's current availability, or true when no shared state was supplied.
 * There are no arguments or writes; useActionState combines this predicate with client initialization and
 * the separate pending/blocked predicates. A true value permits button presentation only and does not
 * replace the feature's command or server-side admission checks.
 */
function isEligible(): boolean { return props.state?.available.value ?? true; }

/**
 * Report busy state while either this button's local pending prop or its supplied operation is pending.
 * The action/focus owners consume the live boolean for disabled, aria-busy, spinner and transient focus
 * behavior; reading it does not start, settle or duplicate a command. The feature still owns when its
 * operation enters or leaves pending state.
 */
function isPending(): boolean { return props.pending || (props.state?.pending.value ?? false); }

/**
 * Read the caller's explicit disabled prop independently of shared operation eligibility.
 * The action owner combines this extra guard with initialization and pending state; no arguments or
 * local state changes are involved. Features can therefore block a still-admitted action during their
 * own review or form condition without rewriting the shared operation's availability.
 */
function isBlocked(): boolean { return props.disabled || !!props.unavailableReason; }

/**
 * Stop both the caller's handler and the native default for an explained unavailable action.
 * Keep the button focusable so pointer and keyboard users can reach its reason. The template
 * also removes submit semantics until the prerequisite is met.
 */
function preventUnavailable(event: MouseEvent): void {
    if (!props.unavailableReason) return;
    event.preventDefault();
    event.stopImmediatePropagation();
}
</script>

<template>
    <button ref="element" :type="unavailableReason ? 'button' : type"
        :class="[unstyled ? undefined : ['btn', `btn-${variant}`], unavailableReason && 'disabled frontend-action-prerequisite']"
        :disabled="action.disabled.value && !unavailableReason" :aria-disabled="unavailableReason ? true : undefined"
        :aria-busy="action.pending.value" :aria-describedby="unavailableReason ? reasonId : undefined"
        :title="unavailableReason ?? title" @click.capture="preventUnavailable">

        <!-- Operation ownership is independent of its visual treatment. Existing
             no-spinner actions still expose busy state and retain pending focus. -->
        <span v-if="action.pending.value && showSpinner" class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>
        <slot />
        <span v-if="unavailableReason" :id="reasonId" class="visually-hidden" aria-hidden="true">{{ unavailableReason }}</span>
    </button>
</template>

<style scoped>
.frontend-action-prerequisite.disabled {
    pointer-events: auto;
    cursor: not-allowed;
    opacity: var(--bs-btn-disabled-opacity, .65);
}
</style>
