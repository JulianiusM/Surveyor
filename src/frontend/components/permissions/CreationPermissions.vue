<script setup lang="ts">

/**
 * Presents the compact default-permission disclosure shared by creation and duplication forms.
 * The feature owns the complete masks, admitted definitions/presets, disabled policy and submission decisions;
 * this wrapper keeps only expanded presentation state and forwards matrix updates unchanged. v-show retains
 * the actual audience selector and checkbox nodes when collapsed, so valid draft masks remain part of the
 * form without hidden required-field failures or a second model that could outlive the creation owner.
 */


import type {AudiencePermissionsProps, AudiencePermissionsEmits} from '../../../types/browser/FrontendEntityTypes';
import {ref} from 'vue';
import {useFrontend} from '../../app/context';
import AppAccordionButton from '../navigation/AppAccordionButton.vue';
import AudiencePermissions from './AudiencePermissions.vue';

// Matching creation and duplicate forms share this compact disclosure only.
// Their existing form owners retain all masks, defaults and submission decisions.
defineProps<AudiencePermissionsProps>();
const emit = defineEmits<AudiencePermissionsEmits>();
const {messages} = useFrontend();
const expanded = ref(false);
</script>

<template>
    <div class="accordion" data-creation-permissions>
        <section class="accordion-item bg-dark border-secondary">
            <h2 class="accordion-header">
                <AppAccordionButton :id="prefix + '-heading'" class="text-light bg-dark"
                    :expanded="expanded" :controls="prefix + '-panel'" :disabled="disabled"
                    @click="expanded = !expanded">
                    <i class="bi bi-shield-lock me-2" aria-hidden="true"></i>{{ messages.t('packing.groupPermissions') }}
                </AppAccordionButton>
            </h2>

            <!-- Closing preserves the actual audience selector and checkbox nodes.
                 The matrix has no required/invalid hidden fields; its feature-owned
                 masks remain submitted even when this presentation is collapsed. -->
            <div v-show="expanded" :id="prefix + '-panel'" class="accordion-body"
                role="region" :aria-labelledby="prefix + '-heading'">
                <AudiencePermissions :model-value="modelValue" :permissions="permissions" :presets="presets"
                    :prefix="prefix" :disabled="disabled" :hydration-draft="hydrationDraft"
                    @update:model-value="emit('update:modelValue', $event)" />
            </div>
        </section>
    </div>
</template>
