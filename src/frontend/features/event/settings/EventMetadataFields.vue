<script setup lang="ts">

/**
 * Adapts Event-owned property families and local deadline/capacity semantics to the shared metadata draft/editor.
 * Live props supply Event identity/title and current lifecycle context. The editor reads actual
 * generated metadata, filters Details/Schedule/Registration/Dietary controls by independent field
 * grants, and uses feature normalization plus zone-aware sparse-patch preparation. This wrapper
 * provides labels/query/API bindings and exposes the current editor handle; admitted reads, original
 * comparison tokens, explicit review, uncertainty and departure protection retain one shared owner.
 * No client timezone conversion or second saved-permission projection is introduced here.
 */



import type {EventMetadataContract, EventMetadataPatchContract} from '../../../../types/shared/ApiSchemas';
import type {FrontendEditorEmits} from '../../../../types/browser/FrontendComponentTypes';

import type {EventMetadataFieldsProps} from '../../../../types/browser/FrontendEventTypes';

import type {EntityMetadataSnapshot, EntityMetadataValues} from '../../../../types/browser/FrontendEntityTypes';
import type {FrontendRead, FrontendRequestScope} from '../../../../types/browser/FrontendUiTypes';
import {computed, ref} from 'vue';
import {useEventApi} from '../api';
import {useFrontend} from '../../../app/context';
import {eventKeys} from '../../../app/queries/queryKeys';
import {normalizeNullableMetadataText, useMetadataEditorHandle} from '../../../composables/entity/metadataDraft';
import EventFields from './EventFields.vue';
import EntityMetadataEditor from '../../../components/entity/EntityMetadataEditor.vue';

// Event owns its permitted fields and local deadline/capacity semantics; the shared
// editor owns admitted reads, sparse drafts, confirmation and explicit recovery.
const props = withDefaults(defineProps<EventMetadataFieldsProps>(), {active: true});
const emit = defineEmits<FrontendEditorEmits>();
const context = useFrontend();
const {messages} = context;
const api = useEventApi(context);
const editor = ref<InstanceType<typeof EntityMetadataEditor> | null>(null);
const key = computed(() => eventKeys.metadata(context.session.value?.context, props.eventId));
const fieldPolicy = {description: normalizeNullableMetadataText, location: normalizeNullableMetadataText,
    bindingDeadline: normalizeNullableMetadataText, maxParticipants: normalizeCapacity};
const families = [
    {key: 'details', label: 'packing.details', fields: ['title', 'location', 'description']},
    {key: 'schedule', label: 'event.propertyDates', fields: ['startDate', 'endDate', 'bindingDeadline', 'deadlineTz']},
    {key: 'registration', label: 'event.propertyRegistration', fields: ['maxParticipants', 'allowRegDateUpdatesAfterDeadline', 'allowRegCancelationAfterDeadline']},
    {key: 'dietary', label: 'event.propertyDietary', fields: ['requireDietaryInfo', 'allowDietComment', 'allowRegDietUpdateAfterDeadline']},
] as const;

/**
 * Return declared Event property families with at least one field in the supplied admitted-field list.
 * Preserve family order so the first actual family opens by default. The template intersects each
 * family's controls independently; a grant in another family never exposes its peer values/inputs.
 * This selector presents controller-provided field authority rather than calculating permissions.
 */
function admittedFamilies(fields: readonly string[]) {

    // A family appears only for its own current field grants; peer field grants
    // never expose values or controls from another property responsibility.
    return families.filter(family => family.fields.some(field => fields.includes(field)));
}

/**
 * Normalize empty-string or null capacity to null and compare every other supplied value by its string spelling.
 * This preserves lexical numeric controls against equivalent wire scalars without performing numeric
 * coercion or changing controller validation. Undefined is not specially converted here; sparse PATCH
 * omission remains the shared draft's separate rule before a value is submitted.
 */
function normalizeCapacity(value: EntityMetadataValues[string]): EntityMetadataValues[string] { return value === '' || value === null ? null : String(value); }

/**
 * Translate known Event property names using the current locale and fall back to the generic properties label.
 * The shared editor reuses this selector for controls and review/diagnostic wording. It does not
 * transform date/deadline/capacity values, expose an unadmitted field or infer an API rule from
 * what is currently visible.
 */
function fieldLabel(field: string): string {
    const key = {title: 'event.title', description: 'event.description', startDate: 'event.startDate', endDate: 'event.endDate',
        location: 'event.location', bindingDeadline: 'event.bindingDeadline', deadlineTz: 'event.timezone', maxParticipants: 'event.maxParticipants',
        requireDietaryInfo: 'event.requireDiet', allowDietComment: 'event.allowComment', allowRegDateUpdatesAfterDeadline: 'event.dateUpdates',
        allowRegCancelationAfterDeadline: 'event.cancelUpdates', allowRegDietUpdateAfterDeadline: 'event.dietUpdates'} as const;
    return messages.value.t(key[field as keyof typeof key] ?? 'packing.properties');
}

/**
 * When the sparse patch changes deadlineTz and the current values contain bindingDeadline, include that displayed local deadline too.
 * Otherwise preserve the supplied sparse patch unchanged, so unrelated edits omit both fields
 * and leave the stored instant alone. This feature rule pairs the actual local deadline/zone
 * input contract without client timezone conversion, adopting a token or sending a command itself.
 */
function preparePatch(patch: EntityMetadataValues, values: EntityMetadataValues): EntityMetadataValues {
    return 'deadlineTz' in patch && 'bindingDeadline' in values ? {...patch, bindingDeadline: values.bindingDeadline} : patch;
}

/**
 * Call Event's generated metadata read for the requested ID with the editor's scope, optional signal and previous envelope.
 * Narrow the common metadata type only at this feature boundary and preserve conditional response/
 * ETag behavior. Actual admission, cancellation, draft isolation and offered remote authority remain
 * with the API/query/shared editor rather than a second wrapper-owned state.
 */
function read(id: string, scope: FrontendRequestScope, signal?: AbortSignal, previous?: FrontendRead<EntityMetadataSnapshot>) {
    return api.metadata(id, scope, signal, previous as FrontendRead<EventMetadataContract> | undefined);
}

/**
 * Send the editor-prepared sparse values through Event metadata PATCH with the reviewed token and captured scope.
 * The feature API retains generated validation and actual endpoint semantics; the shared editor
 * retains confirmed-versus-unknown status and fresh-read authority adoption. Return the original
 * result/failure without optimistically replacing local permissions, values or comparison baseline.
 */
function save(id: string, patch: EntityMetadataValues, token: string, scope: FrontendRequestScope) {
    return api.saveMetadata(id, patch as EventMetadataPatchContract, token, scope);
}

// Settings calls the shared editor's public workflow, preserving one draft owner.
defineExpose(useMetadataEditorHandle(editor));
</script>

<template>
    <EntityMetadataEditor ref="editor" form-id="event-metadata-form" :resource-id="eventId"
        :resource-title="eventTitle" :disabled="disabled" :busy="busy" :active="active" :footer-target="footerTarget" :query-key="key"
        :field-policy="fieldPolicy" :field-label="fieldLabel" :prepare-patch="preparePatch" :read="read" :save="save"
        @saved="emit('saved')" @close="emit('close')" @access-lost="emit('accessLost')">
        <template #default="{values, fields, pending}">

            <!-- Event property families are permitted by the controller independently. -->
            <details v-for="(family, index) in admittedFamilies(fields)" :key="family.key"
                class="entity-property-group mb-3" :open="index === 0">
                <summary class="fw-semibold">{{ messages.t(family.label) }}</summary>
                <EventFields :values="values"
                    :fields="fields.filter(field => (family.fields as readonly string[]).includes(field))"
                    :prefix="'event-properties-' + family.key" :disabled="disabled || busy" :pending="pending" />
            </details>
        </template>
    </EntityMetadataEditor>
</template>
