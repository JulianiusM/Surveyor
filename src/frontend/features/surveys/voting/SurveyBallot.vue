<script setup lang="ts">

/**
 * Renders the current profile's editable ballot within an already admitted Survey detail page.
 * Props supply visible combinations, profile label, parent-owned answer draft, method eligibility
 * and the existing submit action; generated canonical answer choices control radio values and shared
 * presentation maps provide localized variants. Change emits the combination ID/choice and Submit
 * emits intent only. The parent owns background-read merging, full-ballot collection, authority and
 * command uncertainty; missing draft answers display No without creating another local response store.
 */


import type {SurveyBallotProps, SurveyBallotEmits} from '../../../../types/browser/FrontendSurveyTypes';
import {useFrontend} from '../../../app/context';
import {answerVariants} from '../presentation';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import SurveyCombinationHeaders from '../combinations/SurveyCombinationHeaders.vue';
import {surveyAnswers} from '../../../../common/generated/domainChoices';

// This personal table renders the parent's current ballot draft. The detail
// owner merges background reads and submits all visible radio values together.
defineProps<SurveyBallotProps>();
const emit = defineEmits<SurveyBallotEmits>();
const {messages} = useFrontend();
const labels = {yes: 'survey.yes', maybe: 'survey.maybe', no: 'survey.no'} as const;
</script>

<template>
    <h2 class="text-center mb-4"><i class="bi bi-pencil-fill me-2" aria-hidden="true"></i>{{ messages.t('survey.yourResponse') }}</h2>
    <form id="survey-ballot" @submit.prevent="action.isAvailable() && emit('submit')">
        <div class="table-responsive">
            <table class="table table-bordered table-striped table-dark table-hover align-middle">
                <thead><tr><th class="sticky-col"><i class="bi bi-person-lines-fill me-1" aria-hidden="true"></i>{{ messages.t('survey.you') }}</th>
                    <SurveyCombinationHeaders :combinations="combinations" />
                </tr></thead>
                <tbody><tr><td class="sticky-col">{{ profileName }}</td>
                    <td v-for="combination in combinations" :key="combination.id" class="text-center">
                        <div class="btn-group" role="group" :aria-label="messages.t('survey.yourResponse')">
                            <template v-for="choice in surveyAnswers" :key="choice">
                                <input :id="choice + '-' + combination.id" class="btn-check" type="radio" :name="combination.id"
                                    :value="choice" :checked="(answers[combination.id] ?? 'no') === choice" :disabled="disabled"
                                    @change="emit('answer', combination.id, choice)" />
                                <label class="btn" :class="'btn-outline-' + answerVariants[choice]" :for="choice + '-' + combination.id">{{ messages.t(labels[choice]) }}</label>
                            </template>
                        </div>
                    </td>
                </tr></tbody>
            </table>
        </div>
        <div v-if="canSubmit || action.pending.value" class="d-grid mt-3">
            <ActionButton type="submit" variant="success" :state="action"><i class="bi bi-check-lg me-1" aria-hidden="true"></i>{{ messages.t('survey.submit') }}</ActionButton>
        </div>
    </form>
</template>
