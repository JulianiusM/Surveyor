<script setup lang="ts">

// Matching creation and assignment forms share these three checkboxes.
// Parents retain drafts, normalization and save authority; this presentation
// owner emits one changed value and keeps the supplied IDs, names and wording.
import type {
    FinanceEnrollmentFieldsProps, FinanceEnrollmentFieldsEmits,
} from '../../../types/FrontendFinanceReviewTypes';

defineProps<FinanceEnrollmentFieldsProps>();
const emit = defineEmits<FinanceEnrollmentFieldsEmits>();

/** Read the emitted checkbox state while leaving draft normalization and persistence to its parent. */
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
