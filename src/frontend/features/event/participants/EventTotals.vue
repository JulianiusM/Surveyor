<script setup lang="ts">

/**
 * Renders the roster's independently admitted date or dietary aggregate entries as compact badges.
 * The controller supplies actual counts; this component filters nonpositive entries, preserves civil
 * date keys verbatim when dates is selected and otherwise uses the shared dietary-label owner.
 * Allergy/comment colors draw attention without exposing individual notes, and an empty positive set
 * uses the existing localized placeholder. This presentation neither counts registrations locally nor
 * infers access to named participants or the optional source fields that produced an aggregate.
 */


import type {EventTotalsProps} from '../../../../types/browser/FrontendEventTypes';
import {computed} from 'vue';
import {useFrontend} from '../../../app/context';
import {eventDietaryLabel} from '../presentation';

// Date totals and dietary totals share the badge layout. The controller
// supplies all counts; this presentation owner only omits zero-count badges.
const props = defineProps<EventTotalsProps>();
const {messages} = useFrontend();
const entries = computed(() => props.entries.filter(entry => entry.count > 0));
</script>

<template>

    <!-- Counts remain server-owned. Date keys are civil dates; only dietary keys
         are localized, with the allergy/comment attention colors. -->
    <template v-for="entry in entries" :key="entry.key">
        <span class="badge text-bg-dark border me-1"
            :class="entry.key === 'ALLERGIES' ? 'border-danger-subtle' : entry.key === 'COMMENT' ? 'border-warning-subtle' : 'border-primary-subtile'">
            <span :class="entry.key === 'ALLERGIES' ? 'text-danger' : entry.key === 'COMMENT' ? 'text-warning' : 'text-white'">{{ dates ? entry.key : eventDietaryLabel(messages, entry.key) }}:</span> {{ entry.count }}
        </span>{{ ' ' }}
    </template>

    <span v-if="!entries.length" class="text-secondary">{{ messages.t('event.organizer.totalsEmpty') }}</span>
</template>
