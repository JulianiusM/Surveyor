<script setup lang="ts">

/**
 * Renders recurring-combination column headings shared by the personal Survey ballot and named results tables.
 * The supplied admitted combinations retain their persisted column identities and order, while the
 * shared weekday catalog and occurrence wording describe a monthly pattern rather than a concrete date.
 * This component owns no response values, ballot draft, calendar expansion or result admission; each
 * parent table retains its independently permitted projection and actual interaction lifecycle.
 */



import type {SurveyCombinationContract} from '../../../../types/shared/ApiSchemas';
import type {SurveyCombinationHeadersProps} from '../../../../types/browser/FrontendSurveyTypes';

import {useFrontend} from '../../../app/context';
import {weekdayMessages} from '../presentation';

// Personal and shared result tables use one recurring-column presentation.
// A month position describes a pattern rather than a calculated calendar date.
defineProps<SurveyCombinationHeadersProps>();
const {messages} = useFrontend();

/**
 * Localize one admitted combination's weekday and monthly occurrence as a recurring-pattern heading.
 * Use the distinct LAST wording or the generated nth occurrence value with the shared weekday key;
 * return text without resolving a particular month/day or changing the combination ID/order. Unknown
 * wire values remain a contract-validation concern rather than a second fallback vocabulary here.
 */
function heading(combination: SurveyCombinationContract): string {
    const weekday = messages.value.t(weekdayMessages[combination.weekday]);
    return combination.nthWeek === 'LAST' ? messages.value.t('survey.lastCombination', {weekday})
        : messages.value.t('survey.nthCombination', {nth: combination.nthWeek, weekday});
}
</script>

<template>
    <th v-for="combination in combinations" :key="combination.id" class="text-center">{{ heading(combination) }}</th>
</template>
