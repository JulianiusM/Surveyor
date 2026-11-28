<script setup lang="ts">
/**
 * Present the search, applicable filter groups and admitted match status for an Overview collection.
 * Ordinary regions keep native GET fields. The host owns filter timing, scope and result delivery.
 */
import type {OverviewToolbarEmits, OverviewToolbarFilterKey, OverviewToolbarProps} from '../../../types/browser/FrontendOverviewTypes';
import {computed, useId} from 'vue';
import {parameterFieldAttributes} from '../../../../.generated/api/v1/policy.mjs';
import {useFrontend} from '../../app/context';
import ActionButton from '../../components/feedback/ActionButton.vue';
import AppNavigationDropdown from '../../components/shell/AppNavigationDropdown.vue';

const props = withDefaults(defineProps<OverviewToolbarProps>(), {showSearch: true});
const emit = defineEmits<OverviewToolbarEmits>();
const {messages, locale} = useFrontend();
const id = useId();
const searchLabel = computed(() => messages.value.t('overview.collectionSearch', {title: props.title.toLocaleLowerCase(locale.value)}));
const formFilter = computed(() => props.filters.find(filter => filter.name !== undefined));

/** Report the active choices in the same order as the shared filter menu. */
const activeFilters = computed(function summarizeActiveFilters() {
    return props.filters.flatMap(function selectedLabel(filter) {

        // The default says how this view starts and counts as an inactive choice.
        const selected = filter.options.find(option => option.value === filter.value && option.value !== filter.defaultValue);
        return selected ? [selected.label] : [];
    });
});
const matchLabels = {entity: 'overview.matching', commitment: 'overview.matchingCommitments', page: 'overview.matchingCommitmentsOnPage'} as const;

/** Restore the disclosure trigger before its selected option leaves the keyboard order. */
function selectFilter(event: MouseEvent, key: OverviewToolbarFilterKey, value: string): void {
    if (!props.state.isAvailable()) return;
    const option = event.currentTarget as HTMLElement;
    if (option === document.activeElement) option.closest('details')?.querySelector('summary')?.focus({preventScroll: true});
    emit('filter', key, value);
}
</script>

<template>
    <form class="d-flex flex-wrap gap-2 align-items-center" method="get" :action="action" @submit.prevent="emit('search')">
        <slot />
        <template v-if="showSearch">
            <input v-for="[name, value] in fields" :key="name" type="hidden" :name="name" :value="value" />
            <div class="input-group input-group-sm" style="max-width: 320px">
                <span class="input-group-text"><i class="bi bi-search" aria-hidden="true"></i></span>
                <input :value="search" @input="emit('edit', $event)" :name="searchName" class="form-control" type="search"
                    :maxlength="parameterFieldAttributes.getOverview.query.q.maxLength" :aria-label="searchLabel" :placeholder="searchLabel + '…'" />
            </div>
            <ActionButton type="submit" class="btn-sm" variant="outline-light" :state="state" :name="formFilter?.name" :value="formFilter?.value">
                {{ messages.t('overview.search') }}
            </ActionButton>
            <AppNavigationDropdown v-if="filters.length" :navigation="false" menu-tag="ul" :label="messages.t('overview.filter')"
                trigger-class="btn btn-outline-light btn-sm dropdown-toggle">
                <template v-for="(filter, index) in filters" :key="filter.key">
                    <li v-if="index"><hr class="dropdown-divider" /></li>
                    <li><span :id="id + '-' + filter.key" class="dropdown-header">{{ filter.label }}</span></li>
                    <li v-for="option in filter.options" :key="option.value">
                        <button class="dropdown-item d-flex align-items-center gap-2" type="submit" :name="filter.name" :value="option.value"
                            :data-filter="filter.key" :data-type="filter.key === 'type' ? option.value : undefined"
                            :aria-describedby="id + '-' + filter.key" :aria-pressed="filter.value === option.value"
                            :disabled="state.disabled.value" @click.prevent="selectFilter($event, filter.key, option.value)">
                            <i class="bi bi-check2" :class="{'invisible': filter.value !== option.value}" aria-hidden="true"></i>{{ option.label }}
                        </button>
                    </li>
                </template>
            </AppNavigationDropdown>
            <span v-if="activeFilters.length" class="small text-body-secondary text-break" data-overview-active-filters>
                {{ activeFilters.join(' · ') }}
            </span>
            <span role="status" class="small text-body-secondary" :class="{'visually-hidden': !match}" data-overview-matches>
                {{ match ? messages.t(matchLabels[match.kind], {count: match.count}) : '' }}
            </span>
        </template>
        <slot name="trailing" />
    </form>
</template>
