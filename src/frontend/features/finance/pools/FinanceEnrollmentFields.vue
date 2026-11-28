<script setup lang="ts">

/**
 * Renders the three shared enrollment flags used by finance pool creation and assignment settings.
 * Parents supply current assign-all/default/deduct-personal-invoice booleans, actual field IDs/names and
 * wording; each native change emits one boolean back to that same draft. Slots preserve the distinct
 * creation-versus-assignment explanations around those controls. Normalization, enclosing disabled-form
 * policy, save admission and calculation effects remain with the actual parent/server finance owners,
 * rather than this renderer retaining another enrollment or settlement model.
 */



// Matching creation and assignment forms share these three checkboxes.
// Parents retain drafts, normalization and save authority; this presentation
// owner emits one changed value and keeps the supplied IDs, names and wording.
import type {FinanceEnrollmentFieldsProps, FinanceEnrollmentFieldsEmits} from '../../../../types/browser/FrontendFinanceReviewTypes';

defineProps<FinanceEnrollmentFieldsProps>();
const emit = defineEmits<FinanceEnrollmentFieldsEmits>();

/**
 * Read the actual checkbox change event's checked state for its dedicated parent update event.
 * Return the boolean without coercing submitted field names, other enrollment choices or the parent's
 * complete draft; callers invoke this only for these native input controls. The helper performs no
 * validation, persistence, participant assignment or financial calculation.
 */
function checked(event: Event): boolean { return (event.target as HTMLInputElement).checked; }
</script>

<template>
    <div>
        <div class="form-check">
            <input :id="allId" :checked="assignAll" :name="allName" class="form-check-input" type="checkbox"
                @change="emit('update:assignAll', checked($event))" />
            <label :for="allId" class="form-check-label">{{ allLabel }}</label>
        </div>
        <div class="form-check">
            <input :id="defaultId" :checked="isDefault" :name="defaultName" class="form-check-input" type="checkbox"
                @change="emit('update:isDefault', checked($event))" />
            <label :for="defaultId" class="form-check-label">{{ defaultLabel }}</label>
        </div>

        <!-- Creation's default explanation precedes its spaced deduction field;
             assignment's factor/default explanation remains after all fields. -->
        <slot name="afterDefault" />
        <div class="form-check" :class="subtractClass">
            <input :id="subtractId" :checked="subtractPersonalInvoices" :name="subtractName" class="form-check-input" type="checkbox"
                @change="emit('update:subtractPersonalInvoices', checked($event))" />
            <label :for="subtractId" class="form-check-label">{{ subtractLabel }}</label>
        </div>
        <slot />
    </div>
</template>
