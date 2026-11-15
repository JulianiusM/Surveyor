<script setup lang="ts">

/**
 * Owns the common labeled native input/textarea/checkbox presentation used by feature-owned form drafts.
 * Props carry IDs/names, constraints, diagnostics, data hooks and pending/disabled policies; emitted model,
 * checked, focus and blur events return to the feature rather than a second local value mirror. Custom
 * control slots can supply their actual DOM ref while retaining their own directives/models. The shared
 * pending-focus helper handles temporary native disabling, and the lexical-number branch preserves
 * unfinished numeric spelling instead of applying Vue's numeric coercion to that draft.
 */


import type {FormFieldProps, FormFieldEmits} from '../../../types/browser/FrontendComponentTypes';
import type {FrontendFormFieldControlSlot} from '../../../types/browser/FrontendUiTypes';
import type {ComponentPublicInstance} from 'vue';
import {computed, ref} from 'vue';
import {useClientInitialization} from '../../app/context';
import {usePendingFocus} from '../../composables/presentation/pendingFocus';

const props = withDefaults(
    defineProps<FormFieldProps>(),
    {type: 'text', requiredMarker: true, modelValue: '', pending: false},
);
const emit = defineEmits<FormFieldEmits>();
const control = ref<HTMLInputElement | HTMLTextAreaElement | null>(null);
const controlSlot: FrontendFormFieldControlSlot = {controlRef: receiveControl};
const initialized = useClientInitialization();
const pending = computed(isPending);

// Enter submission can natively disable a still-focused field. Share the same
// transient focus owner as actions and inline editors; the feature retains its
// actual pending/disabled policies, model and any secret-clearing behavior.
usePendingFocus({element: control, pending, isAvailable: isControlAvailable});
const controlValue = computed({get: readValue, set: updateValue});
const controlAttributes = computed(readControlAttributes);
const inputAttributes = computed(readInputAttributes);

/**
 * Read the caller's current string model for the ordinary input/textarea computed binding.
 * Return props.modelValue without normalization or local storage; the feature owns its actual draft and
 * secret-clearing rules. The setter separately reads the native control so this getter does not compete
 * with composition/caret handling or pre-hydration draft restoration.
 */
function readValue(): string { return props.modelValue; }

/**
 * Read the caller's current pending prop for the shared transient-focus lifecycle.
 * The feature owns when its operation starts/settles, and this predicate creates no independent busy
 * state. Pending focus can then survive native Enter-submit disabling while actual disabled/readonly
 * constraints and command admission remain explicit caller inputs.
 */
function isPending(): boolean { return props.pending; }

/**
 * Report whether initialization has completed and the caller has not disabled this field.
 * The pending-focus helper uses this live predicate before restoring the actual control's focus; it does
 * not decide whether a value is writable or valid, and readonly controls retain native focus behavior.
 * No draft, DOM value or feature permission is changed by reading this availability.
 */
function isControlAvailable(): boolean { return initialized.value && !props.disabled; }

/**
 * Accept a custom slot's actual element ref, or clear it when the slot retires or supplies another kind.
 * Retain only native HTMLInputElement/HTMLTextAreaElement instances, rejecting component proxies and
 * unrelated elements by setting the ref to null. The slot still owns directives/model events; this ref
 * only connects the existing control to shared focus and native-value behavior without descendant lookup.
 */
function receiveControl(element: Element | ComponentPublicInstance | null): void {
    control.value = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement ? element : null;
}

/**
 * Build the shared naming, constraint, validity and presentation attributes from the caller's field props.
 * Preserve explicit null name as omission, otherwise default to id, and merge only the dedicated controlData
 * hooks rather than an arbitrary second value/event owner. Input and textarea branches consume the same
 * accessible naming/feedback contract; feature validation and data normalization remain outside this renderer.
 */
function readControlAttributes() {

    // Data hooks identify existing feature controls without exposing another
    // mutable model, event policy or general attribute override to callers.
    return {
        ...props.controlData,
        id: props.id,
        name: props.name === null ? undefined : props.name ?? props.id,
        class: [props.type === 'checkbox' ? 'form-check-input' : ['form-control', 'text-bg-dark'], props.controlClass,
        {'is-valid': props.state === 'valid', 'is-invalid': props.state === 'invalid'}],
        required: props.required,
        maxlength: props.maxLength,
        minlength: props.minLength,
        autocomplete: props.autocomplete,
        disabled: props.disabled,
        readonly: props.readOnly,
        placeholder: props.placeholder,
        inputmode: props.inputMode,
        'aria-label': props.ariaLabel,
        'aria-invalid': props.state === 'invalid' || undefined,
        'aria-describedby': props.describedBy,
    };
}

/**
 * Add input-specific attributes while preserving the checkbox's independent submitted spelling.
 * Checkboxes use their explicit checkboxValue or native on fallback and do not use the string model channel;
 * other inputs receive type/min/max/step on top of shared control attributes. Return attributes only,
 * without coercing a lexical numeric draft or changing the caller's selected-choice/boolean state.
 */
function readInputAttributes() {

    // Native boolean flags submit "on" only while checked. Choice lists supply
    // their own spelling; neither checkbox path uses the string model channel.
    if (props.type === 'checkbox') return {...controlAttributes.value, type: props.type, value: props.checkboxValue ?? 'on'};
    return {...controlAttributes.value, type: props.type, min: props.min, max: props.max, step: props.step};
}

/**
 * Emit the native checkbox change event's checked boolean through the dedicated update:checked channel.
 * The caller receives the selected state and owns its boolean map/choice-array changes; this handler
 * does not normalize the separate checkbox submitted value or write into the string model. Its Event
 * parameter comes from this component's native input rather than an arbitrary element lookup.
 */
function updateChecked(event: Event): void {
    emit('update:checked', (event.target as HTMLInputElement).checked);
}

/**
 * Emit the current native input/textarea string when this component owns an actual control ref.
 * The ordinary computed setter ignores the value argument and the lexical-number input event uses this
 * same DOM source, preserving unfinished spelling instead of coercing it. Custom slots keep their own
 * model/events and do not call this setter; a missing ref produces no update or local draft mirror.
 */
function updateValue(): void {

    // A supplied control slot owns its own input and never calls this setter.
    // No local value mirror competes with the feature's draft or restored model.
    if (control.value) emit('update:modelValue', control.value.value);
}
</script>

<template>
    <div :class="{'form-check': type === 'checkbox'}">

        <!-- Checkbox placement and native submission belong to this same field
             owner. Features retain boolean maps or selected-choice arrays, and
             supply their existing disabled policy without a second local model. -->
        <input v-if="type === 'checkbox'" ref="control" v-bind="inputAttributes" :checked="checked"
            @change="updateChecked" @focus="emit('focus')" @blur="emit('blur')" />

        <!-- Label, native field name and accessible feedback remain one shared form contract.
             Labels put text immediately after the icon: me-1 owns that gap.
             Extra template whitespace would widen it and change narrow-screen wrapping. -->
        <label :class="[type === 'checkbox' ? 'form-check-label' : 'form-label', labelClass ?? (type === 'checkbox' ? undefined : 'mb-1')]"
            :for="labelFor ?? id">
            <i v-if="labelIcon" class="bi me-1" :class="labelIcon" aria-hidden="true"></i><slot name="label">{{ label }}</slot><template v-if="required && requiredMarker"> *</template>
        </label>
        <div v-if="type !== 'checkbox'" :class="[groupClass, {'input-group': inputIcon || largeGroup || $slots.append, 'input-group-lg': largeGroup}]">
            <span v-if="inputIcon" class="input-group-text">
                <i class="bi" :class="inputIcon" aria-hidden="true"></i>
            </span>

            <!-- Distinct controls can replace this slot. Matching lexical numbers
                 use the same native input below; intentional numeric directives
                 remain available without changing their established lifecycle. -->
            <slot name="control" v-bind="controlSlot">
                <textarea v-if="multiline"
                    ref="control"
                    v-model="controlValue"
                    v-bind="controlAttributes"
                    :rows="rows"
                    @focus="emit('focus')"
                    @blur="emit('blur')"
                ></textarea>

                <!-- Vue normalizes number inputs on change even when its setter
                     returns a string. The explicit lexical branch retains entered
                     spelling and validity without replacing text composition. -->
                <input v-else-if="type === 'number' && lexicalNumber"
                    ref="control"
                    v-bind="inputAttributes"
                    :value="modelValue"
                    @input="updateValue"
                    @focus="emit('focus')"
                    @blur="emit('blur')"
                />
                <input v-else
                    ref="control"
                    v-model="controlValue"
                    v-bind="inputAttributes"
                    @focus="emit('focus')"
                    @blur="emit('blur')"
                />
            </slot>

            <!-- Adjacent actions share the existing input group. Their feature
                 owns eligibility and commands, such as requirement calculation. -->
            <slot name="append" />
        </div>
        <slot />
    </div>
</template>
