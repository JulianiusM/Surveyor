<script setup lang="ts">

/**
 * Owns the reusable Bootstrap-styled tab selection and keyboard focus strip used by feature workspaces.
 * The feature supplies tab descriptors, current key, appearance and disabled state and keeps its panel DOM
 * mounted independently, preserving dirty editors across selection. Reka owns the roving tab stop; the local
 * capture handler preserves the existing six-key navigation/activation behavior and browser page scrolling.
 * Emitted selected keys return to the parent, while a locked owner blocks both click/focus selection and focus registration.
 */


import type {AppTabListProps, AppTabListEmits} from '../../../types/browser/FrontendComponentTypes';
import {RovingFocusGroup, RovingFocusItem} from 'reka-ui';

/** The shared keyboard owner retains Bootstrap's tab behavior; Reka owns the roving tab stop.
 * Feature pages own their mounted panels.
 * Keeping panel visibility in the page preserves dirty editors when another tab is selected.
 * A pending owner disables both activation and registration in the focus sequence. */
const props = withDefaults(defineProps<AppTabListProps>(), {disabled: false, variant: 'pills'});
const emit = defineEmits<AppTabListEmits>();

/**
 * Emit the supplied selected tab key only while the parent has not disabled the tab strip.
 * Both click and focus activation use this guard, so a programmatic event cannot switch a locked owner's
 * panel. The descriptors/caller own valid keys and actual panel visibility; this method neither unmounts
 * editors nor changes their drafts or read admission.
 */
function selectTab(key: string): void {
    if (!props.disabled) emit('update:modelValue', key);
}

/**
 * Handle a tab button's keyboard event before Reka to preserve existing arrow/Home/End activation semantics.
 * Leave PageUp/PageDown to browser scrolling while stopping Reka's extra tab behavior; for six navigation
 * keys prevent page scroll, gather enabled tab buttons, wrap order and focus the target without scrolling.
 * Disabled/nonbutton contexts do not move focus, and the normal focus handler emits the resulting selected key.
 */
function moveFocus(event: KeyboardEvent): void {
    if (!(event.target instanceof HTMLButtonElement)) return;

    // Retain browser Page scrolling without Reka's additional tab activation.
    if (event.key === 'PageUp' || event.key === 'PageDown') {
        event.stopPropagation();
        return;
    }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    event.stopPropagation();
    event.preventDefault();
    if (props.disabled || !(event.currentTarget instanceof HTMLElement)) return;

    // Order and wrapping include every enabled tab, independent of layout.
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
        .filter(button => !button.disabled);
    if (!buttons.length) return;
    const current = buttons.indexOf(event.target);
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
        : (current + (forward ? 1 : -1) + buttons.length) % buttons.length;

    // Focus drives the existing selection handler and Reka's current tab stop.
    buttons[index]?.focus({preventScroll: true});
}
</script>

<template>
    <RovingFocusGroup as-child loop>
        <ul role="tablist" class="nav" :class="'nav-' + variant" @keydown.capture="moveFocus">
            <li v-for="tab in tabs" :key="tab.key" class="nav-item" role="presentation">
                <RovingFocusItem as-child :active="modelValue === tab.key" :focusable="!disabled">
                    <button
                        :id="tab.id"
                        type="button"
                        role="tab"
                        class="nav-link"
                        :class="[linkClass, {active: modelValue === tab.key}]"
                        :aria-selected="modelValue === tab.key"
                        :aria-controls="tab.controls"
                        :disabled="disabled"
                        @click="selectTab(tab.key)"
                        @focus="!manualActivation && selectTab(tab.key)"
                    >
                        <i v-if="tab.icon" class="bi me-1" :class="tab.icon" aria-hidden="true"></i>{{ tab.label }}
                    </button>
                </RovingFocusItem>
            </li>
        </ul>
    </RovingFocusGroup>
</template>
