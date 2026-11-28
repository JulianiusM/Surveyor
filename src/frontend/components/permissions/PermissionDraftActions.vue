<script setup lang="ts">
/**
 * Stages one previewed preset or bulk edit for the selected Access policy.
 * The parent owns the concrete draft, and the existing reviewed Save owns authorization.
 */

import {computed, ref, watch} from 'vue';
import type {PermissionDraftActionsEmits, PermissionDraftActionsProps} from '../../../types/browser/FrontendPermissionTypes';
import type {NormalizedPermissionEditorPairContract, NormalizedPermissionLocalValueContract, NormalizedPermissionPairContract}
    from '../../../types/shared/ApiSchemas';
import {permissionLocalValues, permissionResponsibilities} from '../../../common/generated/domainChoices';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {partitionPermissionDraftPairs, permissionTasksFor, permissionTaskCapabilities, permissionTaskIds} from '../../../common/lib/permissionTaskRecipes';
import {permissionText} from '../../../common/localization/permissionLabels';
import {useFrontend} from '../../app/context';
import ActionButton from '../feedback/ActionButton.vue';
import {permissionActionName, permissionRuleQuestions} from './permissionRuleTasks';

const props = defineProps<PermissionDraftActionsProps>();
const emit = defineEmits<PermissionDraftActionsEmits>();
const context = useFrontend();
const task = ref<typeof permissionTaskIds[number]>();
const bulk = ref<typeof permissionResponsibilities[number]>('use');
const value = ref<NormalizedPermissionLocalValueContract>();
const taskLabels = {
    'basic-reading': 'permissions.draftActions.recipes.basic',
    'self-contribution': 'permissions.draftActions.recipes.self',
    'own-item-authoring': 'permissions.draftActions.recipes.own',
    'assignment-coordination': 'permissions.draftActions.recipes.coordination',
} as const;
const tasks = computed(() => permissionTasksFor(props.resourceType));
const mode = ref('bulk');
const responsibilities = computed(() => permissionResponsibilities.filter(responsibility => props.pairs.some(pair => pair.responsibility === responsibility)));
const selectedResponsibility = computed(() => responsibilities.value.includes(bulk.value) ? bulk.value : responsibilities.value[0]);
const bulkPairs = computed(() => props.pairs.filter(pair => pair.responsibility === selectedResponsibility.value));
const bulkScope = computed(() => bulkPairs.value.filter(pair => pair.editable)
    .map(pair => permissionPairKey(pair.capability, pair.responsibility)).sort().join('\n'));
const editable = computed(() => props.pairs.filter(pair => pair.editable));
const preset = computed(() => mode.value === 'task' && task.value && permissionTaskCapabilities(props.resourceType, task.value)
    .map(capability => ({capability, responsibility: 'use' as const})));
const scope = computed(() => partitionPermissionDraftPairs<NormalizedPermissionPairContract>(
    preset.value || (mode.value === 'bulk' ? bulkPairs.value : []), editable.value,
));
const presetBlocked = computed(() => Boolean(preset.value && scope.value.excluded.length));

// A different scope requires a new explicit Set all choice. Changing a row is independent.
watch([selectedResponsibility, mode, bulkScope], () => { value.value = undefined; }, {flush: 'sync'});

/** Hand the currently displayed complete selection to the owner's local draft. */
function apply(): void {
    const choice = preset.value ? 'allow' : value.value;
    if (!choice || props.disabled || presetBlocked.value || !scope.value.included.length) return;
    emit('apply', scope.value.included, choice, props.values);
    if (mode.value === 'bulk') value.value = undefined;
}

/** Resolve the display label for an included or blocked catalogue choice. */
function pairLabel(pair: NormalizedPermissionPairContract): string {
    const translate = context.messages.value.t;
    return permissionActionName(pair.capability, permissionText(pair.capability, translate, props.resourceType).label, translate);
}

/** Forward one exact allowed row without making any other displayed action part of the draft. */
function changeRow(pair: NormalizedPermissionEditorPairContract, event: Event): void {
    const next = permissionLocalValues.find(choice => choice === (event.target as HTMLSelectElement).value);
    if (next && pair.editable && !props.disabled) emit('apply', [pair], next, props.values);
}

/** Select only a responsibility that has a current visible row in this recipient's editor. */
function changeResponsibility(event: Event): void {
    const next = responsibilities.value.find(choice => choice === (event.target as HTMLSelectElement).value);
    if (next) bulk.value = next;
}

/** Use the same plain wording as the single-action editor for an unset local choice. */
function choiceLabel(choice: NormalizedPermissionLocalValueContract): string {
    return choice === 'inherit' ? context.messages.value.t('permissions.rules.noChoiceHere') : props.labels.values[choice];
}
</script>

<template>
    <details v-if="editable.length" data-permission-draft-actions class="border rounded p-2">
        <summary class="fw-semibold">{{ context.messages.value.t('permissions.accessEditor.draftActions') }}</summary>
        <fieldset class="mt-2" :disabled="disabled">
            <label v-if="tasks.length" class="form-label">
                {{ context.messages.value.t('permissions.accessEditor.actionKind') }}
                <select v-model="mode" class="form-select" data-permission-draft-mode>
                    <option value="task">{{ context.messages.value.t('permissions.draftActions.task') }}</option>
                    <option value="bulk">{{ context.messages.value.t('permissions.draftActions.bulk') }}</option>
                </select>
            </label>
            <label v-if="mode === 'task'" class="form-label d-block">
                {{ context.messages.value.t('permissions.draftActions.task') }}
                <select v-model="task" class="form-select">
                    <option :value="undefined"></option>
                    <option v-for="id in tasks" :key="id" :value="id">
                        {{ context.messages.value.t(taskLabels[id]) }}
                    </option>
                </select>
            </label>
            <div v-else class="d-grid gap-2">
                <label class="form-label mb-0">
                    {{ context.messages.value.t('permissions.draftActions.whichChoices') }}
                    <select :value="selectedResponsibility" class="form-select" data-permission-bulk-responsibility @change="changeResponsibility">
                        <option v-for="responsibility in responsibilities" :key="responsibility" :value="responsibility">
                            {{ context.messages.value.t(permissionRuleQuestions[responsibility]) }}
                        </option>
                    </select>
                </label>
                <div v-if="scope.included.length" class="row g-2 align-items-end">
                    <label class="form-label mb-0 col-md">
                        {{ context.messages.value.t('permissions.draftActions.setAll') }}
                        <select v-model="value" class="form-select" data-permission-bulk-value>
                            <option :value="undefined" disabled>{{ context.messages.value.t('permissions.draftActions.chooseValue') }}</option>
                            <option v-for="candidate in permissionLocalValues" :key="candidate" :value="candidate">{{ choiceLabel(candidate) }}</option>
                        </select>
                    </label>
                    <div class="col-md-auto">
                        <ActionButton :disabled="!value" data-permission-bulk-apply @click="apply">
                            {{ context.messages.value.t('permissions.draftActions.applyAll') }}
                        </ActionButton>
                    </div>
                </div>
                <div class="table-responsive">
                    <table class="table table-sm align-middle mb-0" :aria-label="context.messages.value.t('permissions.draftActions.bulk')">
                        <thead><tr>
                            <th scope="col">{{ context.messages.value.t('permissions.draftActions.action') }}</th>
                            <th scope="col">{{ context.messages.value.t('permissions.draftActions.choice') }}</th>
                        </tr></thead>
                        <tbody>
                            <tr v-for="pair in bulkPairs" :key="permissionPairKey(pair.capability, pair.responsibility)">
                                <th scope="row" class="fw-normal text-break">{{ pairLabel(pair) }}</th>
                                <td>
                                    <select v-if="pair.editable" :value="values[permissionPairKey(pair.capability, pair.responsibility)] ?? 'inherit'"
                                        :aria-label="pairLabel(pair)" class="form-select form-select-sm"
                                        :data-permission-bulk-pair="permissionPairKey(pair.capability, pair.responsibility)" @change="changeRow(pair, $event)">
                                        <option v-for="candidate in permissionLocalValues" :key="candidate" :value="candidate">{{ choiceLabel(candidate) }}</option>
                                    </select>
                                    <template v-else>
                                        {{ choiceLabel(values[permissionPairKey(pair.capability, pair.responsibility)] ?? 'inherit') }}
                                        <small class="d-block text-body-secondary">{{ context.messages.value.t('permissions.draftActions.readOnly') }}</small>
                                    </template>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
            <template v-if="mode === 'task' && task">
                <p v-if="presetBlocked" role="status">{{ context.messages.value.t('permissions.draftActions.blocked') }}</p>
                <details v-if="scope.included.length" open>
                    <summary>{{ context.messages.value.t('permissions.draftActions.included') }}</summary>
                    <ul><li v-for="pair in scope.included" :key="permissionPairKey(pair.capability, pair.responsibility)">{{ pairLabel(pair) }}</li></ul>
                </details>
                <details v-if="scope.excluded.length" open>
                    <summary>{{ context.messages.value.t('permissions.draftActions.excluded') }}</summary>
                    <ul><li v-for="pair in scope.excluded" :key="permissionPairKey(pair.capability, pair.responsibility)">{{ pairLabel(pair) }}</li></ul>
                </details>
                <ActionButton class="mt-2" :disabled="disabled || presetBlocked || !scope.included.length" @click="apply">
                    {{ context.messages.value.t('permissions.draftActions.stage') }}
                </ActionButton>
            </template>
        </fieldset>
    </details>
</template>
