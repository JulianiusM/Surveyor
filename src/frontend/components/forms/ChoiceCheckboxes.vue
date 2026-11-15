<script setup lang="ts" generic="Value extends string">

/**
 * Renders a controlled generic choice collection through the common native checkbox field owner.
 * The feature supplies selected values, labels, optional submitted spelling, stable ID prefix and disabled
 * policy; each row reflects that same draft and emits its choice value plus checked boolean. This component
 * keeps no selection mirror or mutual-exclusion rules, so rejected/recovered commands and actor changes
 * remain governed by the actual feature draft/admission owner rather than stale reusable control state.
 */


import type {ChoiceCheckboxesProps, ChoiceCheckboxesEmits} from '../../../types/browser/FrontendComponentTypes';
import type {FrontendCheckboxChoice} from '../../../types/browser/FrontendUiTypes';
import FormField from './FormField.vue';

// Features own their selected values, labels and mutual-exclusion rules. This
// shared renderer supplies native IDs and field spelling to the shared field;
// it keeps no state that could outlive the admitted draft or actor.
const props = defineProps<ChoiceCheckboxesProps<Value>>();
const emit = defineEmits<ChoiceCheckboxesEmits<Value>>();

/**
 * Choose the native submitted spelling for one choice from inputValue when supplied, otherwise its value.
 * The choice's typed value remains the emitted feature identity even when its HTML spelling differs.
 * Return the string without normalization or selection changes; the feature owns the accepted vocabulary
 * and the shared FormField owns native checked submission behavior.
 */
function inputValue(choice: FrontendCheckboxChoice<Value>): string {
    return choice.inputValue ?? choice.value;
}

/**
 * Build one checkbox's DOM ID from the supplied prefix and its selected native value spelling.
 * The caller supplies a stable, appropriate prefix/choice set so labels target the correct mounted control.
 * This creates no persisted identity or feature selection; it only gives the common field its matching
 * label/input identifier and leaves escaping/HTML rendering to Vue.
 */
function choiceId(choice: FrontendCheckboxChoice<Value>): string {
    return `${props.idPrefix}-${inputValue(choice)}`;
}

/**
 * Forward the changed choice's typed value and native checked boolean through the change event.
 * The feature decides whether that selection adds/removes values or clears mutually exclusive choices;
 * this handler maintains no local array and emits no normalized replacement draft. The separate native
 * input spelling remains presentation/submission detail and is not promoted to the feature's choice identity.
 */
function changeChoice(choice: FrontendCheckboxChoice<Value>, checked: boolean): void {
    emit('change', choice.value, checked);
}
</script>

<template>

    <!-- Values are fully controlled by the caller, including after rejected or
         recovered commands. Reused DOM controls always reflect that same draft. -->
    <div class="frontend-choice-grid">
        <div v-for="choice in choices" :key="choice.value">
            <FormField :id="choiceId(choice)" type="checkbox" :label="choice.label" :name="name"
                :checkbox-value="inputValue(choice)" :checked="selected.includes(choice.value)"
                :disabled="disabled" @update:checked="changeChoice(choice, $event)" />
        </div>
    </div>
</template>
