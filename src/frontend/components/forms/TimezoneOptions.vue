<script setup lang="ts">

/**
 * Renders the search, common-zone shortcuts and bounded result list shared by timezone picker hosts.
 * The picker supplies valid zone strings, current selection, search text, label formatter and disabled state;
 * this component filters case-insensitively by trimmed search and renders at most two hundred results.
 * Events return search edits or explicit zone choices to the picker/feature rather than rewriting a deadline.
 * Count/truncation wording explains the displayed subset and Enter in search does not submit the surrounding form.
 */


import type {TimezoneOptionsProps, TimezoneOptionsEmits} from '../../../types/browser/FrontendComponentTypes';
import {computed} from 'vue';
import {useFrontend} from '../../app/context';
import ActionButton from '../feedback/ActionButton.vue';

// Inline and standalone picker hosts render the same search/chip/list
// controls. The picker retains presentation search and the feature owns its zone.
const props = defineProps<TimezoneOptionsProps>();
const emit = defineEmits<TimezoneOptionsEmits>();
const {messages} = useFrontend();
const matches = computed(() => props.zones.filter(zone => zone.toLowerCase().includes(props.search.trim().toLowerCase())));
const displayed = computed(() => matches.value.slice(0, 200));
</script>

<template>
    <label class="form-label small" :for="id + '-search'">{{ messages.t('timezone.search') }}</label>
    <div class="input-group mb-2"><span class="input-group-text text-bg-dark"><i class="bi bi-search" aria-hidden="true"></i></span>
        <input :id="id + '-search'" :value="search" class="form-control text-bg-dark" type="search" autocomplete="off" inputmode="search"
            :placeholder="messages.t('timezone.placeholder')" :disabled="disabled" @keydown.enter.prevent
            @input="emit('update:search', ($event.target as HTMLInputElement).value)" />
    </div>
    <details class="mb-2"><summary class="small">{{ messages.t('timezone.common') }}</summary><div class="d-flex flex-wrap gap-1 mt-2">
        <ActionButton v-for="zone in common" :key="zone" class="btn-sm" variant="outline-light" :disabled="disabled"
            :aria-pressed="zone === selected" @click="emit('choose', zone)">{{ label(zone) }}</ActionButton>
    </div></details>
    <ul class="list-group list-group-flush text-bg-dark overflow-auto" style="max-height: 15rem">
        <li v-for="zone in displayed" :key="zone" class="list-group-item text-bg-dark"><ActionButton
            class="text-start w-100" variant="outline-light" :disabled="disabled" :aria-pressed="zone === selected"
            @click="emit('choose', zone)">{{ label(zone) }}</ActionButton></li>
        <li v-if="!matches.length" class="list-group-item text-bg-dark">{{ messages.t('timezone.noMatches') }}</li>
    </ul>
    <p class="small text-secondary mt-2 mb-0" aria-live="polite">{{ matches.length > displayed.length
        ? messages.t('timezone.truncated', {shown: displayed.length, count: matches.length}) : messages.t('timezone.count', {count: displayed.length}) }}</p>
</template>
