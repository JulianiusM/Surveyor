<script setup lang="ts">

/**
 * Presents the shared entity-to-Event relationship form with separate original, local and current values.
 * The feature supplies its admitted Event-picker source, draft selection, baseline/token, conflict and
 * pending/disabled policy; the picker discovers options while explicit review/save events return to that
 * feature. Current titles can change independently of the draft identity, and null remains the explicit
 * no-Event selection. This renderer performs no relinking, confirmation, token renewal or authority
 * inference from a visible destination; those remain with the existing association command owner.
 */


import type {EntityEventEditorEmits, EntityEventEditorProps} from '../../../types/browser/FrontendEntityTypes';

import {useFrontend} from '../../app/context';
import ActionButton from '../feedback/ActionButton.vue';
import EventPicker from '../forms/EventPicker.vue';
import StatusNotice from '../feedback/StatusNotice.vue';
import SettingsFooterActions from './SettingsFooterActions.vue';

// Relationship policy, confirmation, original/token capture and command recovery
// stay in the feature. The repeated form receives their explicit state.
defineProps<EntityEventEditorProps>();
const emit = defineEmits<EntityEventEditorEmits>();
const {messages} = useFrontend();

/**
 * Emit the deliberate picker-selected Event ID or null through the parent's model channel.
 * The feature retains its separately captured original value and comparison token for later review/save;
 * this handler does not update that baseline, clear a conflict or perform relinking. Null preserves the
 * explicit no-Event choice rather than being converted to another destination or inferred permission.
 */
function chooseEvent(value: string | null): void {
    emit('update:modelValue', value);
}
</script>

<template>
    <h3 class="fs-5">{{ title }}</h3>
    <form :id="prefix + '-relationship-form'" @submit.prevent="!reviewOpen && emit('save', $event)">
        <EventPicker :model-value="modelValue" :source="source" :current="current"
            :prefix="prefix" inline :active="active" :disabled="disabled" @update:model-value="chooseEvent" />
        <p class="form-text">{{ hint }}</p>
        <p v-if="extraHint" class="form-text">{{ extraHint }}</p>

        <!-- Original/local/current values stay distinct until the feature explicitly reviews. -->
        <StatusNotice v-if="conflict" kind="warning"
            ><p>{{ messages.t('draft.readConflict') }}</p>
            <dl>
                <dt>{{ messages.t('draft.original') }}</dt>
                <dd>{{ original || messages.t('eventPicker.noEvent') }}</dd>
                <dt>{{ messages.t('draft.mine') }}</dt>
                <dd>{{ modelValue || messages.t('eventPicker.noEvent') }}</dd>
                <dt>{{ messages.t('draft.current') }}</dt>
                <dd>{{ current?.title || current?.id || messages.t('eventPicker.noEvent') }}</dd>
            </dl>
            <template #actions>
                <ActionButton variant="outline-warning" :disabled="disabled" @click="emit('review')">{{
                    messages.t('draft.review')
                }}</ActionButton>
            </template></StatusNotice
        >
        <SettingsFooterActions v-if="!reviewOpen" :target="footerTarget" :locked="disabled">
            <ActionButton :id="prefix + '-review-relationship'" type="submit" :form="prefix + '-relationship-form'"
                :disabled="disabled || conflict" :pending="pending">{{ submitLabel }}</ActionButton>
        </SettingsFooterActions>
    </form>
</template>
