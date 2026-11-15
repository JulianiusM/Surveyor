<script setup lang="ts">

/**
 * Edits one selected legacy permission audience within a feature-owned complete mask draft.
 * The parent supplies admitted definitions/presets, masks, disabled policy and hydration opt-in; local state
 * only chooses which participant/guest/authenticated/public audience the common PermissionFields displays.
 * Changing one mask emits a complete draft preserving other audiences. Audience navigation stays outside
 * hydration replay so existing checkbox values cannot be reinterpreted as a different audience after mount.
 * Save admission stays with the feature command, and effective grants stay with the server permission owners.
 */


import type {AudiencePermissionsProps, AudiencePermissionsEmits} from '../../../types/browser/FrontendEntityTypes';
import {ref} from 'vue';
import {useFrontend} from '../../app/context';
import PermissionFields from './PermissionFields.vue';

// This legacy matrix edits one selected audience's local mask; its parent retains the complete draft and save authority.
const props = defineProps<AudiencePermissionsProps>();
const emit = defineEmits<AudiencePermissionsEmits>();
const {messages} = useFrontend();
const audiences = ['participant', 'guest', 'authenticated', 'public'] as const;
const audience = ref<(typeof audiences)[number]>('participant');

/**
 * Emit a new complete audience-mask object replacing only the currently selected audience with mask.
 * Read all other values from the parent's current model so their unsaved edits remain intact; do not mutate
 * props or persist anything locally. The selected audience is presentation state, and the owning feature
 * still validates/submits the actual mask draft under its current command admission.
 */
function update(mask: number): void {
    emit('update:modelValue', {...props.modelValue, [audience.value]: mask});
}
</script>
<template>
    <div class="perm-matrix text-bg-dark">
        <div class="mb-3">
            <label class="form-label" :for="prefix + '-audience'">{{ messages.t('permissions.audience') }}</label>

            <!-- The owning command locks audience navigation as well as its masks,
                 including a mounted permission matrix behind an inactive Settings tab. -->
            <select :id="prefix + '-audience'" v-model="audience" class="form-select text-bg-dark" :disabled="disabled">
                <option v-for="value in audiences" :key="value" :value="value">
                    {{ messages.t(('audiences.' + value) as 'audiences.public') }}
                </option>
            </select>
        </div>

        <!-- Audience navigation is not opted in: restoring it would reinterpret the
             already-rendered checkboxes as another audience's permission draft. -->
        <PermissionFields
            :model-value="modelValue[audience]"
            :permissions="permissions"
            :presets="presets"
            :prefix="prefix + '-' + audience"
            :disabled="disabled"
            :hydration-draft="hydrationDraft"
            @update:model-value="update"
        />
    </div>
</template>
