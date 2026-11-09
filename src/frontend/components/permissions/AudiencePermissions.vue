<script setup lang="ts">
import type {AudiencePermissionsProps, AudiencePermissionsEmits} from '../../../types/FrontendEntityTypes';
import {ref} from 'vue';
import {useFrontend} from '../../app/context';
import PermissionFields from './PermissionFields.vue';

// This legacy matrix edits one selected audience's local mask; its parent retains the complete draft and save authority.
const props = defineProps<AudiencePermissionsProps>();
const emit = defineEmits<AudiencePermissionsEmits>();
const {messages} = useFrontend();
const audiences = ['participant', 'guest', 'authenticated', 'public'] as const;
const audience = ref<(typeof audiences)[number]>('participant');

/** Replace only the currently selected audience while retaining every other audience's unsaved values. */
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
