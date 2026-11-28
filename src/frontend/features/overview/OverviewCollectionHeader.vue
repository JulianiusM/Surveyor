<script setup lang="ts">
/** Keep Overview accordion triggers and their independently admitted Refresh controls aligned. */
import type {OverviewCollectionHeaderEmits, OverviewCollectionHeaderProps} from '../../../types/browser/FrontendOverviewTypes';
import RefreshButton from '../../components/feedback/RefreshButton.vue';

defineProps<OverviewCollectionHeaderProps>();
const emit = defineEmits<OverviewCollectionHeaderEmits>();
</script>

<template>
    <h2 class="accordion-header frontend-accordion-heading d-flex align-items-center">
        <slot />
        <RefreshButton class="mx-2" variant="outline-light" :state="refreshAction" @refresh="emit('refresh')" />
    </h2>
</template>
