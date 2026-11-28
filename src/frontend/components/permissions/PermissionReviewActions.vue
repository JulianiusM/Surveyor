<script setup lang="ts">
/** Show one action with its changed choices in the same order as the editor. */
import type {PermissionReviewActionsProps} from '../../../types/browser/FrontendPermissionTypes';
import {computed} from 'vue';
import {useFrontend} from '../../app/context';
import PermissionActionSummary from './PermissionActionSummary.vue';

const props = defineProps<PermissionReviewActionsProps>();
const {messages} = useFrontend();

const pairs = computed(() => props.changes.map(({pair, before, proposed}) => ({...pair, before, proposed})));

/** Keep an audience’s saved value distinct from an individual’s effective outcome. */
function label(value: PermissionReviewActionsProps['changes'][number]['before']): string | undefined {
    if (value === 'inherit') return messages.value.t('permissions.rules.noChoiceHere');
    if (typeof value === 'string') return props.audienceValues?.[value];
    const effective = value.value === 'unavailable' && value.explicitDeny
        ? messages.value.t('permissions.changeReview.denied') : props.effectiveLabels[value.value];
    return value.protectedOwner ? messages.value.t('permissions.changeReview.protectedValue', {value: effective}) : effective;
}
</script>

<template>
    <PermissionActionSummary v-if="pairs.length" :pairs="pairs" :resource-type="resourceType" v-slot="{pair}">
        {{ messages.t('permissions.changeReview.transition', {before: label(pair.before) ?? '', proposed: label(pair.proposed) ?? ''}) }}
    </PermissionActionSummary>
</template>
