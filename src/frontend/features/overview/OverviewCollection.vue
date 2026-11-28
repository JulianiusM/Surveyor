<script setup lang="ts">
/** Present the title, short guidance and shared accordion frame for each Overview collection. */
import type {OverviewCollectionProps} from '../../../types/browser/FrontendOverviewTypes';

defineProps<OverviewCollectionProps>();
</script>

<template>
    <section>
        <h2 class="text-center"><i class="bi me-2" :class="icon" aria-hidden="true"></i>{{ title }}</h2>
        <p class="text-center">{{ hint }}</p>
        <hr />
        <div class="accordion accordion-dark">
            <div class="accordion-item entity-overview overflow-visible">
                <slot />
            </div>
        </div>
    </section>
</template>
