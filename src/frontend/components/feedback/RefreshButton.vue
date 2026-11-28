<script setup lang="ts">

/**
 * Presents the shared explicit read-refresh action in page headings and responsive mobile action rows.
 * The feature supplies its live operation state, retaining admission, pending, cooldown and recovery; a click
 * emits refresh without starting a second read owner here. ActionButton handles initialization/busy/focus
 * behavior, while hydration only controls this existing node's visibility. showLabel chooses desktop wording;
 * small-screen CSS keeps the same full-width action rather than introducing a separate mobile command.
 */


import type {RefreshButtonProps, RefreshButtonEmits} from '../../../types/browser/FrontendComponentTypes';
import {useFrontend} from '../../app/context';
import ActionButton from './ActionButton.vue';

// The feature retains read admission, pending state, cooldown and recovery.
// Desktop uses the compact heading action; phones use the same complete button
// row as other actions. Hidden startup presentation retains this exact node.
defineProps<RefreshButtonProps>();
const emit = defineEmits<RefreshButtonEmits>();
const {messages, hydrated} = useFrontend();
</script>

<template>
    <ActionButton v-show="hydrated" class="frontend-refresh-button btn-sm flex-shrink-0" :variant="variant ?? 'outline-secondary'" :state="state" :show-spinner="false"
        :aria-label="messages.t('common.refresh')" :title="messages.t('common.refresh')" @click="emit('refresh')">
        <span class="frontend-refresh-icon" aria-hidden="true">
            <span v-if="state.pending.value" class="spinner-border spinner-border-sm"></span>
            <i v-else class="bi bi-arrow-clockwise"></i>
        </span>
        <span class="ms-1" :class="{'d-md-none': !showLabel}">{{ messages.t('common.refresh') }}</span>
    </ActionButton>
</template>

<style scoped>

/* Keep the compact button's normal hit area while its icon font is loading. */
.frontend-refresh-button { min-width: 1.9375rem; min-height: 1.9375rem; }
.frontend-refresh-icon { display: inline-grid; place-items: center; width: 1em; height: 1em; vertical-align: -.125em; }
.frontend-refresh-icon > .spinner-border { width: 100%; height: 100%; }
@media (max-width: 767.98px) {

    /* Bootstrap's normal button metrics apply even to a standalone Refresh.
       The existing action-row owner supplies its placement and spacing. */
    .frontend-refresh-button { width: 100%; --bs-btn-padding-y: .375rem; --bs-btn-padding-x: .75rem;
        --bs-btn-font-size: 1rem; --bs-btn-border-radius: var(--bs-border-radius); }
}
</style>
