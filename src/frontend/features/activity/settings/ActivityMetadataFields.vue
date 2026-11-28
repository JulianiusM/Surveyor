<script setup lang="ts">

/**
 * Supplies Activity root Details/Dates fields to the single shared metadata editor for an admitted plan.
 * Props identify plan/title and current active/disabled/busy context; actual Activity query/read/PATCH
 * bindings retain generated contracts. Description opts into empty-to-null comparison, while native
 * creation text bounds and per-field disclosure grants shape visible controls. The editor owns
 * sparse draft/token/review/read-recovery/departure lifetimes, and the exposed handle delegates to
 * that mounted owner rather than storing a second baseline. Saved/close/accessLost return to the feature.
 */



import type {ActivityMetadataContract, ActivityMetadataPatchContract} from '../../../../types/shared/ApiSchemas';
import type {FrontendEditorEmits} from '../../../../types/browser/FrontendComponentTypes';

import type {ActivityMetadataFieldsProps} from '../../../../types/browser/FrontendActivityTypes';

import type {EntityMetadataSnapshot, EntityMetadataValues} from '../../../../types/browser/FrontendEntityTypes';
import type {FrontendRead, FrontendRequestScope} from '../../../../types/browser/FrontendUiTypes';
import {fieldAttributes as activityFields} from '../../../../../.generated/api/v1/browser/validateNormalizedActivityCreateInput.mjs';
import {computed, ref} from 'vue';
import {useFrontend} from '../../../app/context';
import {activityKeys} from '../../../app/queries/queryKeys';
import {normalizeNullableMetadataText, useMetadataEditorHandle} from '../../../composables/entity/metadataDraft';
import {useActivityApi} from '../api';
import EntityMetadataEditor from '../../../components/entity/EntityMetadataEditor.vue';
import FormField from '../../../components/forms/FormField.vue';

// Existing Activity metadata controls retain creation's native text bounds;
// the looser legacy metadata wire contract remains unchanged.
// Activity supplies dated root fields; admitted reads, sparse values, comparison
// review and departure protection remain with the shared metadata editor.
const props = withDefaults(defineProps<ActivityMetadataFieldsProps>(), {active: true});
const emit = defineEmits<FrontendEditorEmits>();
const context = useFrontend();
const {messages} = context;
const api = useActivityApi(context);
const editor = ref<InstanceType<typeof EntityMetadataEditor> | null>(null);
const key = computed(() => activityKeys.metadata(context.session.value?.context, props.planId));
const fieldPolicy = {description: normalizeNullableMetadataText};
const groups = [
    {label: 'packing.details', fields: ['title', 'description']},
    {label: 'event.propertyDates', fields: ['startDate', 'endDate']},
] as const;

/**
 * Select Details/Dates disclosure groups containing at least one supplied currently admitted field.
 * Preserve declared group order; the template opens the first returned group, not an empty hidden
 * family. This selector filters control presentation only and does not calculate grants or reveal
 * values for other fields; the shared editor provides the authoritative editable-field list.
 */
function admittedGroups(fields: string[]) {
    return groups.filter(group => group.fields.some(field => fields.includes(field)));
}

/**
 * Translate the visible Activity field label using the current locale for dates, title or description fallback.
 * The shared editor uses these same names in field controls/review feedback so diagnostics remain
 * human-readable across locale changes. This label selection transforms no metadata value and
 * does not decide whether the named field is currently editable.
 */
function fieldLabel(field: string): string {
    return messages.value.t(field === 'startDate' ? 'event.startDateLabel' : field === 'endDate' ? 'event.endDateLabel'
        : field === 'title' ? 'packing.title' : 'packing.description');
}

/**
 * Read Activity metadata for the editor's requested resource ID using captured scope, optional signal and prior envelope.
 * Narrow only the generic metadata envelope to the generated Activity contract at this boundary.
 * Return the actual API result/failure with its conditional token semantics, leaving query admission,
 * draft copying and remote-offer review to the shared editor.
 */
function read(id: string, scope: FrontendRequestScope, signal?: AbortSignal, previous?: FrontendRead<EntityMetadataSnapshot>) {
    return api.metadata(id, scope, signal, previous as FrontendRead<ActivityMetadataContract> | undefined);
}

/**
 * Submit the editor's sparse values as Activity's generated metadata PATCH with its original comparison token/scope.
 * The real feature API validates and dispatches, while the shared command/editor retain rejection,
 * uncertainty and fresh-authority requirements. This adapter changes no local baseline/token
 * and does not create another save or refresh owner.
 */
function save(id: string, patch: EntityMetadataValues, token: string, scope: FrontendRequestScope) {
    return api.saveMetadata(id, patch as ActivityMetadataPatchContract, token, scope);
}
defineExpose(useMetadataEditorHandle(editor));
</script>

<template>
    <EntityMetadataEditor
        ref="editor"
        form-id="activity-metadata-form"
        :resource-id="planId"
        :resource-title="planTitle"
        :disabled="disabled"
        :busy="busy"
        :active="active"
        :footer-target="footerTarget"
        :query-key="key"
        :field-policy="fieldPolicy"
        :field-label="fieldLabel"
        :read="read"
        :save="save"
        @saved="emit('saved')"
        @close="emit('close')"
        @access-lost="emit('accessLost')">
        <template #default="{values, fields, pending}">
            <details
                v-for="(group, index) in admittedGroups(fields)"
                :key="group.label"
                class="entity-property-group mb-3"
                :open="index === 0">
                <summary class="fw-semibold">{{ messages.t(group.label) }}</summary>

                <!-- Details and Dates are separate disclosures in one save.
                Every field still follows its own controller grant. -->
                <div class="row g-3 pt-3">
                    <FormField
                        v-for="field in group.fields.filter(field => fields.includes(field))"
                        :id="'activity-property-' + field"
                        :key="field"
                        :class="field === 'description' ? 'col-12' : 'col-md-6'"
                        :name="field"
                        :model-value="String(values[field] ?? '')"
                        :label="fieldLabel(field)"
                        label-class=""
                        :multiline="field === 'description'"
                        :rows="4"
                        :type="field.endsWith('Date') ? 'date' : 'text'"
                        :required="field !== 'description'"
                        :required-marker="false"
                        :pending="pending"
                        :max-length="field === 'description' ? activityFields.description.maxLength : field === 'title' ? activityFields.title.maxLength : undefined"
                        @update:model-value="values[field] = $event"
                    />
                </div>
            </details>
        </template>
    </EntityMetadataEditor>
</template>
