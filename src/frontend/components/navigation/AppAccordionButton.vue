<script setup lang="ts">

/**
 * Renders the shared initialized disclosure button for feature-owned accordion panels.
 * Props supply expanded state, controlled panel identity and explicit disabling; slot content supplies the
 * heading. The shared action owner blocks activation before initialization or after retirement, while
 * click emits the original event to the feature that owns disclosure state and panel lifetime. This button
 * does not create, destroy, fetch or reauthorize the readable panel when its presentation is toggled.
 */


import type {AppAccordionButtonProps, AppAccordionButtonEmits} from '../../../types/browser/FrontendComponentTypes';
import {useActionState} from '../../app/context';

// Features own disclosure state, panel DOM and readable contents. This button
// shares only accordion presentation and initialized activation admission.
const props = withDefaults(defineProps<AppAccordionButtonProps>(), {disabled: false});
const emit = defineEmits<AppAccordionButtonEmits>();
const action = useActionState({blocked: () => props.disabled});

/**
 * Emit the original MouseEvent only when the shared action owner currently admits activation.
 * Check the same availability for deliberate and synthetic events so programmatic clicks cannot bypass
 * initialization/disabled/retired state. The parent still decides how expanded state changes; this method
 * never mutates a panel, discards its draft or starts a feature read by itself.
 */
function activate(source: MouseEvent): void {

    // Synthetic clicks cannot bypass the same disabled boundary as the DOM.
    if (action.isAvailable()) emit('click', source);
}
</script>

<template>
    <button type="button" class="accordion-button" :class="{collapsed: !expanded}"
        :aria-expanded="expanded" :aria-controls="controls" :disabled="action.disabled.value" @click="activate">
        <slot />
    </button>
</template>
