<script setup lang="ts">

/**
 * Renders the shared native file chooser for creation, header editing and other feature-owned uploads.
 * Props supply the actual label/name, accepted media, required/disabled state, hydration opt-in and selected File;
 * the choose event returns the first selected File or null to the feature draft. The selection-release helper
 * clears native selection only when the actual owner releases it, keeping rejected/uncertain uploads mounted.
 * No bytes are persisted, copied or validated as accepted content by this presentation component.
 */


import type {FileFieldProps, FileFieldEmits} from '../../../types/browser/FrontendComponentTypes';
import {useFileSelectionRelease} from '../../composables/presentation/fileSelection';
import FormField from './FormField.vue';
import {imageFileAccept} from '../../../common/lib/fileMedia';

// Matching creation and settings choosers share their label/control markup.
// The feature owns selected bytes and decides when a confirmed operation or
// accepted departure releases them; this control never persists or copies them.
const props = withDefaults(defineProps<FileFieldProps>(), {labelClass: '', dark: true, accept: imageFileAccept});
const emit = defineEmits<FileFieldEmits>();
const input = useFileSelectionRelease(() => props.selectedFile);

/**
 * Read the native file-input change event once and emit its first selected File, or null for no selection.
 * The feature owns accepted media/size validation, retention and eventual command dispatch; the browser's
 * accept attribute is chooser guidance. Rejected or unknown outcomes keep the selected File and input
 * node until the feature deliberately releases selection through the existing helper.
 */
function chooseFile(event: Event): void {
    emit('choose', (event.target as HTMLInputElement).files?.[0] ?? null);
}
</script>

<template>
    <FormField :id="id" :label="label" :label-icon="labelIcon" :label-class="labelClass">
        <template #control>
            <input ref="input" :id="id" :name="name" type="file" class="form-control"
                :class="{'text-bg-dark': dark}" :data-hydration-draft="hydrationDraft ? '' : undefined"
                :accept="accept" :required="required" :aria-describedby="describedBy"
                :disabled="disabled" @change="chooseFile" />
        </template>
        <slot />
    </FormField>
</template>
