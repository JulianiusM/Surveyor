<script setup lang="ts">

/**
 * Renders the common Packing/Drivers quick-add card while retaining each feature's distinct title control.
 * The slot supplies Packing's editable title or Drivers' readonly actor name; props/events keep description
 * and capacity on the feature's actual unsaved item draft. Native Vue number decoding remains on the
 * capacity slot, including number/empty behavior and leading-zero normalization, rather than a second
 * lexical model. Submit emits the intent only; payload collection, command admission and confirmed/unknown
 * reset decisions remain with the feature's quick-add owner.
 */


import type {EntityQuickAddProps, EntityQuickAddEmits, FrontendListQuickAddValues} from '../../../types/browser/FrontendListTypes';

import {computed} from 'vue';
import {useFrontend} from '../../app/context';
import ActionButton from '../feedback/ActionButton.vue';
import FormField from '../forms/FormField.vue';

// Matching list forms share their card, optional description and capacity controls.
// The feature supplies its distinct title control and retains every draft value,
// command, collected payload and confirmed/unknown reset decision.
const props = withDefaults(defineProps<EntityQuickAddProps>(), {hintClass: 'text-info'});
const emit = defineEmits<EntityQuickAddEmits>();
const {messages} = useFrontend();
const capacityDraft = computed({get: readCapacity, set: updateCapacity});

/**
 * Read the parent's current capacity draft for the native v-model.number computed binding.
 * Return the existing number/empty channel unchanged, storing no editable local copy and applying no
 * coercion beyond the native Vue directive. The feature retains validation, eventual collected payload
 * and whether a failed or uncertain quick-add may release that draft.
 */
function readCapacity(): FrontendListQuickAddValues['maxAssignees'] { return props.capacity; }

/**
 * Emit the native number directive's decoded capacity value back to the feature's unsaved item.
 * The supplied value may retain that channel's empty state; no normalization, validation or command runs
 * here. The parent updates its actual draft so rerenders, rejected additions and subsequent recovery
 * continue to reference one capacity owner rather than a divergent reusable form model.
 */
function updateCapacity(value: FrontendListQuickAddValues['maxAssignees']): void { emit('update:capacity', value); }

/** Emit a native form submission only while the current list action permits it. */
function submit(): void {
    if (!props.disabled && !props.unavailableReason) emit('submit');
}
</script>

<template>
    <div class="card bg-dark text-light border-secondary mb-3">
        <div class="card-header p-2 d-flex align-items-center">
            <i class="bi bi-plus-circle me-2" aria-hidden="true"></i>
            <span class="flex-grow-1">{{ messages.t('packing.addNewItem') }}</span>
            <small v-if="!unavailableReason" class="fst-italic ms-2" :class="hintClass">{{ messages.t('packing.fillAllFields') }}</small>
        </div>
        <form class="card-body row gy-2 gx-2 align-items-end" @submit.prevent="submit">

            <!-- Packing's editable required title and Drivers' readonly actor
                 name remain distinct controls, with their column width. -->
            <template v-if="!unavailableReason">
                <slot />
                <FormField id="quick-description" class="col-md-4" :name="null"
                    :model-value="description" :label="messages.t('packing.description')"
                    :placeholder="messages.t('packing.optional')" :disabled="disabled" :pending="pending"
                    @update:model-value="emit('update:description', $event)" />
                <FormField id="quick-max" class="col-md-2" :label="messages.t('packing.maxNumber')" :pending="pending">
                    <template #control="{controlRef}">

                        <!-- Use Vue's actual native number directive for its
                             number/empty decoding and DOM update lifecycle. The
                             installed Vue normalizes leading zeros on change or
                             a later rerender, just like the original list inputs;
                             a string-only adapter would preserve a different draft. -->
                        <input id="quick-max" :ref="controlRef" v-model.number="capacityDraft" type="number" min="1"
                            class="form-control text-bg-dark" :disabled="disabled" />
                    </template>
                </FormField>
            </template>
            <div class="col-md-2 d-grid">
                <ActionButton type="submit" variant="success" :disabled="disabled" :pending="pending" :unavailable-reason="unavailableReason"
                    ><i class="bi bi-check-lg me-1" aria-hidden="true"></i
                    >{{ messages.t('packing.add') }}</ActionButton
                >
            </div>
        </form>
    </div>
</template>
