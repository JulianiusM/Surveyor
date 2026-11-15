<script setup lang="ts">

/**
 * Renders one admitted Overview result region as entity cards, meaningful empty state and server-owned pagination.
 * Props supply the actual result view, interaction/expansion/navigation callbacks, read revision and
 * shared disabled/action state. Distinguish parent-child pages from outer card pages, filters from
 * empty/hidden membership and child counts from grouped-card counts. Emit card/visibility/lifecycle
 * intents and ordinary pager intent to the parent; native modified clicks keep their href behavior.
 * This view stores no entity projection, page selection, authorization mirror or command result itself.
 */


import type {OverviewItemsProps, OverviewItemsEmits} from '../../../types/browser/FrontendOverviewTypes';
import {computed} from 'vue';
import {useFrontend} from '../../app/context';
import {isOrdinaryNavigation} from '../../composables/navigation/pageEntry';
import StatusNotice from '../../components/feedback/StatusNotice.vue';
import EntityCard from '../../components/entity/EntityCard.vue';

const props = defineProps<OverviewItemsProps>();
const emit = defineEmits<OverviewItemsEmits>();
const {messages} = useFrontend();
const filtered = computed(() => Boolean(props.view.q) || props.view.type !== 'all');

// Empty membership, privately hidden content and an actual no-match filter are distinct
// states. The shared card counts alone cannot identify an applied filter.
const emptyMessage = computed(() => {
    if (props.view.parent) return filtered.value ? 'overview.noMatchingChildren' : 'overview.emptyChildren';
    if (filtered.value) return 'overview.noMatches';
    if (props.view.region === 'hidden') return 'overview.emptyHidden';
    if (props.view.totalEntities) return 'overview.allHidden';
    return props.view.collection === 'participant' ? 'overview.emptyParticipant' : 'overview.emptyOwner';
});

// A parent card is a navigation container. Its pager counts matching children, while the
// outer region counts cards (an event grouping several lists is still one outer card).
const currentPage = computed(() => (props.view.parent ? props.view.childPage : props.view.page));
const count = computed(() =>
    props.view.parent ? (props.view.parent.children?.matching ?? 0) : props.view.totalCards,
);
const range = computed(() => ({
    first: count.value ? (currentPage.value - 1) * props.view.pageSize + 1 : 0,
    last: Math.min(currentPage.value * props.view.pageSize, count.value),
    count: count.value,
}));

/**
 * Translate an ordinary primary pager click into the supplied page intent only when all current pager guards allow it.
 * Modified/native-target/download behavior is left to the anchor. For ordinary clicks prevent
 * default even when unavailable, then require the edge's available flag, component disabled state
 * and optional navigation action admission before emitting. The parent owns URL/read commitment;
 * this handler never changes local page state or fetches data optimistically.
 */
function followPage(event: MouseEvent, page: number, available: boolean): void {
    if (!isOrdinaryNavigation(event)) return;
    event.preventDefault();
    if (available && !props.disabled && props.navigationState?.isAvailable() !== false) emit('page', page);
}
</script>
<template>
    <div v-if="view.items.length" class="row row-cols-1 row-cols-sm-2 row-cols-md-3 row-cols-lg-4 g-4">
        <div v-for="card in view.items" :key="card.type + ':' + card.id" class="col">
            <EntityCard
                :card="card"
                :interaction="cardInteraction(card)"
                :disabled="disabled"
                :navigation-state="navigationState"
                :expansion="!view.parent"
                :filtered="filtered"
                :read-revision="readRevision"
                :active="active"
                :expansion-href="expandHref(card)"
                @visibility="emit('visibility', card, $event)"
                @archive="emit('archive', card, $event)"
                @automate="emit('automate', card, $event)"
                @remove="emit('remove', card)"
                @expand="emit('expand', card)"
            />
        </div>
    </div>

    <!-- Empty and filtered regions retain zero bottom spacing. Use the
         shared notice's spacing input so its default utility cannot override it. -->
    <StatusNotice v-else kind="info" no-margin>{{
        messages.t(emptyMessage)
    }}</StatusNotice>
    <div
        v-if="view.items.length || view.parent"
        class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3"
    >
        <span class="small text-body-secondary">{{
            messages.t(view.parent ? 'overview.childRange' : 'overview.cardRange', range)
        }}</span>
        <nav
            class="frontend-action-row"
            :aria-label="messages.t(view.parent ? 'overview.childNavigation' : 'overview.pageNavigation')"
        >
            <a
                class="btn btn-sm btn-outline-secondary" :class="{disabled: !view.hasPrevious || disabled}"
                :aria-disabled="!view.hasPrevious || disabled || navigationState?.disabled.value"
                :href="view.hasPrevious && !disabled ? pageHref(currentPage - 1) : undefined"
                @click="followPage($event, currentPage - 1, view.hasPrevious)"
                >{{ messages.t('overview.previous') }}</a
            >
            <a
                class="btn btn-sm btn-outline-secondary" :class="{disabled: !view.hasNext || disabled}"
                :aria-disabled="!view.hasNext || disabled || navigationState?.disabled.value"
                :href="view.hasNext && !disabled ? pageHref(currentPage + 1) : undefined"
                @click="followPage($event, currentPage + 1, view.hasNext)"
                >{{ messages.t('overview.next') }}</a
            >
        </nav>
    </div>
</template>
