<script setup lang="ts">

/**
 * Renders the common title and nullable-description fields for Packing, Drivers and Survey metadata editing.
 * The feature injects its scoped baseline read, generated sparse save and query identity; EntityMetadataEditor
 * retains comparison evidence, dirty values, recovery and field admission. This wrapper supplies actual labels,
 * generated native field limits and nullable-description normalization while preserving the mounted disclosure/
 * controls during reads. The exposed editor handle delegates to that same child rather than storing another draft.
 */


import type {BasicEntityMetadataFieldsProps, BasicEntityMetadataFieldsEmits} from '../../../types/browser/FrontendEntityTypes';
import {
    fieldAttributes as metadataFields,
} from '../../../../.generated/api/v1/browser/validateBasicEntityMetadataPatch.mjs';
import {ref} from 'vue';
import {useFrontend} from '../../app/context';
import {normalizeNullableMetadataText, useMetadataEditorHandle} from '../../composables/entity/metadataDraft';
import EntityMetadataEditor from './EntityMetadataEditor.vue';
import FormField from '../forms/FormField.vue';

// Packing, Drivers and Surveys share title/nullable-description presentation. Their
// feature adapters inject scoped reads and generated sparse saves; one shared
// editor still owns every baseline, draft, comparison and recovery decision.
withDefaults(defineProps<BasicEntityMetadataFieldsProps>(), {active: true});
const emit = defineEmits<BasicEntityMetadataFieldsEmits>();
const {messages} = useFrontend();
const editor = ref<InstanceType<typeof EntityMetadataEditor> | null>(null);
const fieldPolicy = {description: normalizeNullableMetadataText};

/**
 * Resolve a common metadata field name to its current title or description catalog label.
 * The shared editor calls this for its admitted common-field diagnostics/review; title selects the title
 * label and other names use the description fallback. Return presentation wording only, without changing
 * the feature's generated allowed fields, submitted sparse values or comparison baseline.
 */
function fieldLabel(field: string): string { return messages.value.t(field === 'title' ? 'packing.title' : 'packing.description'); }
defineExpose(useMetadataEditorHandle(editor));
</script>

<template>
    <EntityMetadataEditor ref="editor" :form-id="prefix + '-metadata-form'" :resource-id="resourceId" :resource-title="resourceTitle"
        :disabled="disabled" :busy="busy" :active="active" :footer-target="footerTarget" :query-key="queryKey" :field-policy="fieldPolicy" :field-label="fieldLabel"
        :read="read" :save="save" @saved="emit('saved')" @close="emit('close')" @access-lost="emit('accessLost')">
        <template #default="{values, fields, pending}">

            <!-- Keep native disclosure and field nodes mounted during reads so
                 focused input remains the same feature-owned unsaved draft. -->
            <details class="entity-property-group mb-3" open>
                <summary class="fw-semibold">{{ messages.t('packing.details') }}</summary>
                <div class="row g-3 pt-3">
                    <FormField v-if="fields.includes('title')" :id="prefix + '-title'" class="col-md-6" name="title"
                        :model-value="String(values.title ?? '')" :label="messages.t('packing.title')" label-class=""
                        required :required-marker="false" :max-length="metadataFields.title.maxLength" :pending="pending"
                        @update:model-value="values.title = $event" />
                    <FormField v-if="fields.includes('description')" :id="prefix + '-description'" class="col-12" name="description"
                        :model-value="String(values.description ?? '')" :label="messages.t('packing.description')" label-class=""
                        multiline :rows="4" :max-length="metadataFields.description.maxLength" :pending="pending"
                        @update:model-value="values.description = $event" />
                </div>
            </details>
        </template>
    </EntityMetadataEditor>
</template>
