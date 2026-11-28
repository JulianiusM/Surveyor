<script setup lang="ts">

/**
 * Owns local timezone discovery, search/disclosure and short selection acknowledgement for deadline forms.
 * The feature supplies its saved zone, reference instant and disabled policy; explicit choices emit the zone
 * without rewriting the local deadline or its instant. Browser-supported zones are supplemented by valid saved,
 * guessed and common aliases, while a hidden native field preserves the submitted deadlineTz spelling.
 * Inline/dialog hosts share the options renderer, appropriate focus return and one timer cleared on unmount.
 */


import type {TimezonePickerProps, AppTabListEmits} from '../../../types/browser/FrontendComponentTypes';
import {computed, nextTick, onBeforeUnmount, ref} from 'vue';
import {useFrontend} from '../../app/context';
import ActionButton from '../feedback/ActionButton.vue';
import AppDialog from '../navigation/AppDialog.vue';
import TimezoneOptions from './TimezoneOptions.vue';

// Creation and property editing share the zone discovery and alias behavior.
// The feature retains the submitted zone and local deadline; this picker stores
// only disclosure/search state and never rewrites a deadline instant itself.
const props = withDefaults(defineProps<TimezonePickerProps>(), {mode: 'inline'});
const emit = defineEmits<AppTabListEmits>();
const {messages} = useFrontend();
const open = ref(false);
const search = ref('');
const trigger = ref<HTMLButtonElement | null>(null);
const chosen = ref(false);
let feedbackTimer: ReturnType<typeof setTimeout> | undefined;
onBeforeUnmount(() => clearTimeout(feedbackTimer));
const common = ['UTC', 'Europe/Berlin', 'Europe/London', 'America/New_York', 'America/Chicago',
    'America/Denver', 'America/Los_Angeles', 'America/Sao_Paulo', 'Africa/Johannesburg', 'Asia/Dubai',
    'Asia/Kolkata', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland'];
const guessed = guessedZone();
const zones = computed(discoverZones);

/**
 * Build the selectable timezone inventory from Intl.supportedValuesOf when available, otherwise common zones.
 * Always include UTC and supplement browser canonical names with valid current, guessed and common aliases
 * checked through Intl.DateTimeFormat; skip invalid supplements without emitting an edit. Return insertion-
 * ordered unique choices, preserving saved aliases rather than coercing the feature's configured zone.
 */
function discoverZones(): string[] {
    const supported = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : common;
    const choices = new Set(['UTC', ...supported]);

    // Existing aliases may not appear in supportedValuesOf's canonical inventory.
    for (const zone of [props.modelValue, guessed, ...common]) {
        try { new Intl.DateTimeFormat(undefined, {timeZone: zone}); choices.add(zone); } catch { /* Ignore invalid aliases. */ }
    }
    return [...choices];
}

/**
 * Format zone with its long UTC offset at the supplied reference instant, or now when reference is absent.
 * Use Intl parts to append the offset when available; invalid zone/date or formatter failures return the
 * plain zone so presentation cannot erase a selectable saved alias. This computes wording only and does
 * not convert, validate or rewrite the feature-owned deadline value.
 */
function label(zone: string): string {
    try {
        const date = props.reference ? new Date(props.reference) : new Date();
        const parts = new Intl.DateTimeFormat(undefined, {timeZone: zone, timeZoneName: 'longOffset'}).formatToParts(date);
        const offset = parts.find(part => part.type === 'timeZoneName')?.value.replace('GMT', 'UTC');
        return offset ? `${zone} • ${offset}` : zone;
    } catch { return zone; }
}

/**
 * Emit an explicit zone edit only while enabled and when zone belongs to the discovered inventory.
 * Restart the single three-hundred-millisecond acknowledgement timer and optionally close the picker;
 * closePicker=false keeps the detected-zone shortcut's disclosure state. The feature owns the resulting
 * zone/deadline draft and command, and unmount clears the timer without persisting any selection locally.
 */
function choose(zone: string, closePicker = true): void {
    if (props.disabled || !zones.value.includes(zone)) return;
    emit('update:modelValue', zone);

    // Choices close the picker and briefly acknowledge the selected zone.
    // One owned timer avoids accumulated callbacks after repeated selections.
    chosen.value = true;
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => { chosen.value = false; }, 300);
    if (closePicker) close();
}

/**
 * Read the browser's resolved timezone once for the detection shortcut, falling back to UTC on absence/failure.
 * Return only a suggested spelling; discovery separately admits valid aliases and no value is emitted
 * during initialization. The user must explicitly choose detection before the feature's configured
 * zone changes, so a browser guess never overwrites a saved deadline automatically.
 */
function guessedZone(): string {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; }
    catch { return 'UTC'; }
}

/**
 * Open the enabled picker and focus its rendered search after Vue's next tick, or close an open picker.
 * Use the supplied id to target this host's search node and tolerate its absence; a disabled picker does
 * nothing. The feature draft remains untouched, and inline versus modal focus-return behavior belongs
 * to close/AppDialog rather than the search or timezone discovery routines.
 */
async function toggle(): Promise<void> {
    if (props.disabled) return;
    if (open.value) return close();

    // Focus follows the rendered search node, independently of the feature draft.
    open.value = true;
    await nextTick();
    document.getElementById(props.id + '-search')?.focus();
}

/**
 * Close the local picker disclosure and clear its search without changing the selected feature zone.
 * Inline mode returns focus to this component's trigger; dialog mode leaves return-focus handling to
 * AppDialog. There are no arguments or asynchronous writes, and closing preserves the feature's deadline
 * and pending draft rather than accepting, submitting or reverting a timezone command.
 */
function close(): void {
    open.value = false;
    search.value = '';
    if (props.mode === 'inline') trigger.value?.focus();
}
</script>

<template>

    <!-- Keep the button, common-zone chips and searchable list geometry;
         inline disclosure avoids nested Bootstrap modals inside Entity settings. -->
    <div class="timezone-picker tz-picker-compact">
        <input :id="id" type="hidden" name="deadlineTz" :value="modelValue" :disabled="disabled" />
        <div class="d-flex gap-2">
            <button ref="trigger" :id="id + '-btn'" type="button" class="btn btn-outline-light flex-grow-1 text-start" :class="{'btn-outline-success': chosen}" :disabled="disabled" :aria-label="messages.t('event.timezone')"
                :aria-expanded="mode === 'inline' ? open : undefined" :aria-controls="id + (mode === 'inline' ? '-panel' : '-modal')" @click="toggle">
                <i class="bi bi-globe me-2" aria-hidden="true"></i>{{ label(modelValue) }}
            </button>
            <ActionButton variant="outline-light" :disabled="disabled" :title="messages.t('timezone.detect')"
                :aria-label="messages.t('timezone.detect')" @click="choose(guessed, false)"><i class="bi bi-geo-alt" aria-hidden="true"></i></ActionButton>
        </div>
        <div v-if="mode === 'inline'" v-show="open" :id="id + '-panel'" class="border border-secondary rounded p-2 mt-2">
            <TimezoneOptions :id="id" v-model:search="search" :zones="zones" :common="common" :selected="modelValue" :label="label" :disabled="disabled" @choose="choose" />
            <ActionButton class="btn-sm mt-2" variant="outline-secondary" :disabled="disabled" @click="close">{{ messages.t('timezone.close') }}</ActionButton>
        </div>
        <AppDialog v-else :open="open" :title="messages.t('timezone.choose')" standard :fullscreen-on-small="false"
            :initial-focus="'#' + id + '-search'" @close="close">
            <TimezoneOptions :id="id" v-model:search="search" :zones="zones" :common="common" :selected="modelValue" :label="label" :disabled="disabled" @choose="choose" />
            <template #footer><ActionButton variant="secondary" @click="close">{{ messages.t('common.cancel') }}</ActionButton></template>
        </AppDialog>
    </div>
</template>
