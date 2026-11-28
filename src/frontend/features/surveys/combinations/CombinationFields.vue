<script setup lang="ts">

/**
 * Renders the controlled weekday/occurrence selects shared by Survey creation rows and collaborative add forms.
 * Generated domain choices supply both finite vocabularies, while the parent owns their actual draft,
 * disabled policy and row removal/submission. Creation uses indexed native week/weekday field names
 * and table cells; the standalone form uses nthWeek names and labeled columns with its distinct
 * wording. Emitted selected strings update the parent without calculating calendar dates, persisting
 * a combination or interpreting a visible choice as ballot/result permission.
 */


import type {WeekDay, WeekInMonth} from '../../../../types/shared/SurveyTypes';
import type {CombinationFieldsProps, CombinationFieldsEmits} from '../../../../types/browser/FrontendSurveyTypes';
import {useFrontend} from '../../../app/context';
import {weekdayMessages} from '../presentation';
import {surveyWeekdays, surveyOccurrences} from '../../../../common/generated/domainChoices';

// Creation rows and the collaborative add form share the same recurring choices.
// Their parent owns the draft and removal lifecycle; this control never chooses
// dates, requests authority or persists an answer.
defineProps<CombinationFieldsProps>();
const emit = defineEmits<CombinationFieldsEmits>();
const {messages} = useFrontend();
</script>

<template>
    <component :is="creation ? 'td' : 'div'" :class="creation ? undefined : 'col-md-6'">
        <label v-if="!creation" class="form-label" :for="prefix + '-weekday'">
            {{ messages.t('survey.weekdayLabel') }}:
        </label>
        <select
            :id="prefix + '-weekday'"
            :name="creation ? prefix + '[weekday]' : 'weekday'"
            :value="weekday"
            class="form-select text-bg-dark"
            required
            :disabled="disabled"
            :aria-label="messages.t('survey.weekdayLabel')"
            @change="emit('update:weekday', ($event.target as HTMLSelectElement).value as WeekDay)"
        >
            <option v-for="day in surveyWeekdays" :key="day" :value="day">{{ messages.t(weekdayMessages[day]) }}</option>
        </select>
    </component>
    <component :is="creation ? 'td' : 'div'" :class="creation ? undefined : 'col-md-6'">
        <label v-if="!creation" class="form-label" :for="prefix + '-nth'">{{ messages.t('survey.dayInMonth') }}:</label>
        <select
            :id="prefix + '-nth'"
            :name="creation ? prefix + '[week]' : 'nthWeek'"
            :value="nthWeek"
            class="form-select text-bg-dark"
            required
            :disabled="disabled"
            :aria-label="messages.t(creation ? 'survey.weekOfMonth' : 'survey.dayInMonth')"
            @change="emit('update:nthWeek', ($event.target as HTMLSelectElement).value as WeekInMonth)"
        >
            <option v-for="week in surveyOccurrences" :key="week" :value="week">{{ creation
                ? (week === 'LAST' ? messages.t('survey.last') : week)
                : week === 'LAST' ? messages.t('survey.lastDayInMonth') : messages.t('survey.nthDayInMonth', {nth: week}) }}</option>
        </select>
    </component>
</template>
