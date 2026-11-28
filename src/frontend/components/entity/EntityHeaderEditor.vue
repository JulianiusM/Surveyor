<script setup lang="ts">

/**
 * Renders the shared header-file settings panel while the feature retains the actual File and reviewed token.
 * Props supply labels, existing-image state, read/pending/disabled flags and conflict presentation; choose,
 * review, upload and remove events return to the independent feature command/draft owner. FileField keeps
 * the native chooser mounted across background reads, and conflict review displays the retained filename
 * without writing or replacing comparison evidence. This panel owns layout and DOM hooks rather than
 * file validation, committed cleanup, token renewal or optimistic image state.
 */


import type {EntityHeaderEditorEmits, EntityHeaderEditorProps} from '../../../types/browser/FrontendEntityTypes';

import {useFrontend} from '../../app/context';
import FileField from '../forms/FileField.vue';
import ActionButton from '../feedback/ActionButton.vue';
import StatusNotice from '../feedback/StatusNotice.vue';

// The feature supplies admitted presentation and retains the selected file/token.
// This shared panel owns layout, DOM hooks and interaction events only.
defineProps<EntityHeaderEditorProps>();
const emit = defineEmits<EntityHeaderEditorEmits>();
const {messages} = useFrontend();
</script>

<template>

    <!-- Background reads retain the selected file node and its reviewed baseline. -->
    <section class="mb-4" data-entity-section="image" :aria-busy="reading">
        <details class="entity-property-group" :open="expanded">
            <summary class="fw-semibold">{{ labels.title }}</summary>
            <div class="pt-3">
                <FileField :id="inputId" :label="labels.choose" :selected-file="selectedFile" :disabled="disabled"
                    :dark="false" @choose="emit('choose', $event)" />
                <p class="form-text">{{ labels.hint }}</p>

                <!-- Review belongs to the feature's captured file baseline; it never writes. -->
                <StatusNotice v-if="conflict" kind="warning"
                    ><p>{{ messages.t('draft.readConflict') }}</p>
                    <p>{{ messages.t('draft.mine') }}: {{ selectedFile?.name }}</p>
                    <template #actions>
                        <ActionButton variant="outline-warning" :disabled="disabled" @click="emit('review')">{{
                            messages.t('draft.review')
                        }}</ActionButton>
                    </template></StatusNotice
                >
                <div class="frontend-action-row">
                    <ActionButton :disabled="disabled || conflict" :pending="uploadPending"
                        @click="emit('upload', $event)">{{
                        labels.upload
                    }}</ActionButton
                    ><ActionButton v-if="hasImage" variant="outline-danger" :disabled="disabled"
                        :pending="removePending"
                        @click="emit('remove', $event)">{{ labels.remove }}</ActionButton>
                </div>
            </div>
        </details>
    </section>
</template>
