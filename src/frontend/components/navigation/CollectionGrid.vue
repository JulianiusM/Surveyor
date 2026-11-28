<script setup lang="ts">
/**
 * Presents the shared Overview collection grid for ordinary entity cards and retained commitments.
 * Compact cards use measured row spans to reduce gaps while preserving top-to-bottom, left-to-right order.
 * The same DOM and ordinary responsive rows remain usable before measurement or without an observer.
 */
import type {CollectionGridProps} from '../../../types/browser/FrontendComponentTypes';
import {onBeforeUnmount, onMounted, onUpdated, ref} from 'vue';

const props = defineProps<CollectionGridProps>();
const grid = ref<HTMLElement>();
const packed = ref(false);
let observer: ResizeObserver | undefined;
let cards = new Set<HTMLElement>();
onMounted(syncCards);
onUpdated(syncCards);
onBeforeUnmount(() => observer?.disconnect());

/** Observe only the direct cards on this page. Details open in place and trigger a new measurement. */
function syncCards(): void {
    if (!grid.value || typeof ResizeObserver === 'undefined') return;
    if (!props.compact) {
        packed.value = false;
        observer?.disconnect();
        cards.clear();
        return;
    }
    observer ??= new ResizeObserver(measure);
    if (!packed.value) {
        packed.value = true;
        return;
    }
    const current = new Set(Array.from(grid.value.children).filter(child => child instanceof HTMLElement));
    for (const card of cards) if (!current.has(card)) observer.unobserve(card);
    for (const card of current) if (!cards.has(card)) observer.observe(card);
    cards = current;
    measure();
}

/** Reserve evenly sized grid tracks around the natural card height and the shared gap. */
function measure(): void {
    if (!grid.value?.clientWidth || !packed.value) return;
    const style = getComputedStyle(grid.value);
    const unit = Number.parseFloat(style.gridAutoRows);
    if (!unit) return;
    const gap = Number.parseFloat(style.columnGap) || 0;
    const spans = [...cards].map(card => ({card, rows: String(Math.max(1, Math.ceil((card.getBoundingClientRect().height + gap) / unit)))}));
    for (const {card, rows} of spans) {
        if (card.style.getPropertyValue('--collection-card-span') !== rows) card.style.setProperty('--collection-card-span', rows);
    }
}
</script>

<template>
    <div ref="grid" :class="packed ? 'collection-packed' : 'row row-cols-1 row-cols-sm-2 row-cols-md-3 row-cols-lg-4 g-4'"
        :data-collection-packed="packed ? '' : undefined">
        <slot />
    </div>
</template>

<style scoped>
.collection-packed {
    --collection-card-gap: 1rem;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, max(15rem, calc((100% - 3 * var(--collection-card-gap)) / 4))), 1fr));
    grid-auto-rows: 4px;
    grid-auto-flow: row;
    align-items: start;
    column-gap: var(--collection-card-gap);
    margin-block-end: calc(-1 * var(--collection-card-gap));
}
.collection-packed > :slotted(*) {
    min-width: 0;
    grid-row-end: span var(--collection-card-span, 1);
}
</style>
