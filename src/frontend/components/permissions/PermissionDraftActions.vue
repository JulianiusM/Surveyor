<script setup lang="ts">
/**
 * Stages one previewed preset or bulk edit for the selected Access policy.
 * The parent owns the concrete draft, and the existing reviewed Save owns authorization.
 */

import {computed, ref} from 'vue';
import type {PermissionDraftActionsEmits, PermissionDraftActionsProps} from '../../../types/browser/FrontendPermissionTypes';
import type {NormalizedPermissionLocalValueContract, NormalizedPermissionPairContract} from '../../../types/shared/ApiSchemas';
import {permissionLocalValues} from '../../../common/generated/domainChoices';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {partitionPermissionDraftPairs, permissionTasksFor, permissionTaskCapabilities, permissionTaskIds} from '../../../common/lib/permissionTaskRecipes';
import {permissionText} from '../../../common/localization/permissionLabels';
import {useFrontend} from '../../app/context';
import ActionButton from '../feedback/ActionButton.vue';

const props = defineProps<PermissionDraftActionsProps>();
const emit = defineEmits<PermissionDraftActionsEmits>();
const context = useFrontend();
const task = ref<typeof permissionTaskIds[number]>();
const bulk = ref('');
const value = ref<NormalizedPermissionLocalValueContract>('allow');
const taskLabels = {
    'basic-reading': 'permissions.draftActions.recipes.basic',
    'self-contribution': 'permissions.draftActions.recipes.self',
    'own-item-authoring': 'permissions.draftActions.recipes.own',
    'assignment-coordination': 'permissions.draftActions.recipes.coordination',
} as const;
const tasks = computed(() => permissionTasksFor(props.resourceType));
const responsibilities = computed(() => [...new Set(props.pairs.map(pair => pair.responsibility))]);
const editable = computed(() => props.pairs.filter(pair => pair.editable));
const preset = computed(() => task.value && permissionTaskCapabilities(props.resourceType, task.value)
    .map(capability => ({capability, responsibility: 'use' as const})));
const scope = computed(() => partitionPermissionDraftPairs<NormalizedPermissionPairContract>(
    preset.value || props.pairs.filter(pair => pair.responsibility === bulk.value), editable.value,
));
const presetBlocked = computed(() => Boolean(preset.value && scope.value.excluded.length));

/** Select a recipe without leaving a concurrently selected bulk action in the preview. */
function selectTask(): void {
    bulk.value = '';
}

/** Select one bulk responsibility without leaving a concurrently selected fixed recipe. */
function selectBulk(): void {
    task.value = undefined;
}

/** Hand the currently displayed complete selection to the owner's local draft. */
function apply(): void {
    if (props.disabled || presetBlocked.value || !scope.value.included.length) return;
    emit('apply', scope.value.included, preset.value ? 'allow' : value.value);
}

/** Resolve the display label for an included or blocked catalogue choice. */
function pairLabel(pair: NormalizedPermissionPairContract): string {
    return permissionText(pair.capability, context.messages.value.t, props.resourceType).label;
}
</script>

<template>
    <fieldset v-if="editable.length" class="mb-3" :disabled="disabled">
        <label class="form-label me-2">
            {{ context.messages.value.t('permissions.draftActions.task') }}
            <select v-model="task" class="form-select" @change="selectTask">
                <option :value="undefined"></option>
                <option v-for="id in tasks" :key="id" :value="id">
                    {{ context.messages.value.t(taskLabels[id]) }}
                </option>
            </select>
        </label>
        <label class="form-label me-2">
            {{ context.messages.value.t('permissions.draftActions.bulk') }}
            <select v-model="bulk" class="form-select" @change="selectBulk">
                <option value=""></option>
                <option v-for="responsibility in responsibilities" :key="responsibility" :value="responsibility">
                    {{ labels.responsibilities[responsibility] }}
                </option>
            </select>
        </label>
        <label v-if="bulk" class="form-label">
            {{ labels.local }}
            <select v-model="value" class="form-select">
                <option v-for="candidate in permissionLocalValues" :key="candidate" :value="candidate">
                    {{ labels.values[candidate] }}
                </option>
            </select>
        </label>
        <template v-if="task || bulk">
            <p v-if="presetBlocked" role="status">{{ context.messages.value.t('permissions.draftActions.blocked') }}</p>
            <details v-if="scope.included.length" open>
                <summary>{{ context.messages.value.t('permissions.draftActions.included') }}</summary>
                <ul><li v-for="pair in scope.included" :key="permissionPairKey(pair.capability, pair.responsibility)">{{ pairLabel(pair) }}</li></ul>
            </details>
            <details v-if="scope.excluded.length" open>
                <summary>{{ context.messages.value.t('permissions.draftActions.excluded') }}</summary>
                <ul><li v-for="pair in scope.excluded" :key="permissionPairKey(pair.capability, pair.responsibility)">{{ pairLabel(pair) }}</li></ul>
            </details>
            <ActionButton :disabled="disabled || presetBlocked || !scope.included.length" @click="apply">
                {{ context.messages.value.t('permissions.draftActions.stage') }}
            </ActionButton>
        </template>
    </fieldset>
</template>
