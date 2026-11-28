<script setup lang="ts">
/**
 * Presents the shared responsive collection footer and localized page controls. Hosts supply
 * the actual page edges, optional admitted summary and their existing action state. Document
 * links keep native modified clicks, while cursor-backed reads use initialized buttons. The
 * host owns page selection, result recovery and any focus return after navigation.
 */
import type {CollectionPageDirection, CollectionPaginationEmits, CollectionPaginationProps} from '../../../types/browser/FrontendComponentTypes';
import {isOrdinaryNavigation} from '../../composables/navigation/pageEntry';
import ActionButton from '../feedback/ActionButton.vue';

const props = defineProps<CollectionPaginationProps>();
const emit = defineEmits<CollectionPaginationEmits>();
const directions = ['previous', 'next'] as const;

/** Forward only a currently available ordinary activation to the collection's navigation owner. */
function activate(direction: CollectionPageDirection, event: MouseEvent): void {
    if (props.links) {
        if (!isOrdinaryNavigation(event)) return;
        event.preventDefault();
    }
    const control = props[direction];
    if (control.disabled || control.pending || props.state?.isAvailable() === false) return;
    emit('navigate', direction, event);
}
</script>

<template>
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3">
        <span v-if="summary" class="small text-body-secondary">{{ summary }}</span>
        <nav class="frontend-action-row" :aria-label="label">
            <template v-for="direction in directions" :key="direction">
                <a v-if="links" class="btn btn-sm btn-outline-light" :class="{disabled: props[direction].disabled}"
                    :aria-disabled="props[direction].disabled || state?.disabled.value"
                    :href="props[direction].disabled ? undefined : props[direction].href"
                    @click="activate(direction, $event)">{{ props[direction].label }}</a>
                <ActionButton v-else variant="outline-light" class="btn-sm" :state="state" :disabled="props[direction].disabled"
                    :pending="props[direction].pending" :show-spinner="false" @click="activate(direction, $event)">
                    {{ props[direction].label }}
                </ActionButton>
            </template>
        </nav>
    </div>
</template>
