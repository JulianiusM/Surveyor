<script setup lang="ts">
/** Keep the selected task and action while the host edits choices for that action. */
import type {PermissionActionChooserProps} from '../../../types/browser/FrontendPermissionTypes';
import type {NormalizedPermissionEditorPairContract} from '../../../types/shared/ApiSchemas';
import {computed, ref, useId, watch} from 'vue';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {useFrontend} from '../../app/context';
import ActionButton from '../feedback/ActionButton.vue';
import FormField from '../forms/FormField.vue';
import CollectionGrid from '../navigation/CollectionGrid.vue';
import {permissionActionName, permissionRuleTasks, permissionTaskForCapability} from './permissionRuleTasks';

const props = defineProps<PermissionActionChooserProps>();
const {messages} = useFrontend();
const id = useId();
const tasks = computed(() => Object.entries(permissionRuleTasks).map(([key, label]) => ({key, label,
    pairs: props.pairs.filter(pair => permissionTaskForCapability(pair.capability) === key),
})).filter(task => task.pairs.length));
const selectedTask = ref(tasks.value[0]?.key ?? '');
const task = computed(() => tasks.value.find(candidate => candidate.key === selectedTask.value));
const selectedAction = ref('');
const actions = computed(() => [...new Map(task.value?.pairs.map(pair => [pair.capability, pair])).values()]);
const action = computed(() => actions.value.length === 1 ? actions.value[0]
    : actions.value.find(pair => pair.capability === selectedAction.value));
const pairs = computed(() => task.value?.pairs.filter(pair => pair.capability === action.value?.capability) ?? []);

/** Keep a live choice valid as changing admission removes options or reveals an additional action. */
watch(tasks, function retainSelectedAction(value, previous) {
    if (!value.some(candidate => candidate.key === selectedTask.value)) selectTask(value[0]?.key ?? '');
    else if (selectedAction.value && !actions.value.some(pair => pair.capability === selectedAction.value)) selectedAction.value = '';
    else if (!selectedAction.value && actions.value.length > 1) {

        // A newly admitted sibling does not replace the action the operator was already editing.
        const prior = [...new Set(previous.find(item => item.key === selectedTask.value)?.pairs.map(pair => pair.capability))];
        if (prior.length === 1 && actions.value.some(pair => pair.capability === prior[0])) selectedAction.value = prior[0]!;
    }
}, {flush: 'sync'});

/** Task activation changes the available actions without editing the draft. */
function selectTask(key: string): void {
    if (key === selectedTask.value) return;
    selectedTask.value = key;
    selectedAction.value = '';
}

/** Navigate to an admitted action named by the caller's draft summary. */
function revealAction(capability: string): boolean {
    const next = tasks.value.find(candidate => candidate.pairs.some(pair => pair.capability === capability));
    if (!next) return false;
    selectTask(next.key);
    selectedAction.value = capability;
    return true;
}

defineExpose({revealAction});

/** Use the same wording for actions in Access, creation and linked-event settings. */
function actionName(pair: NormalizedPermissionEditorPairContract): string {
    return permissionActionName(pair.capability, pair.label, messages.value.t);
}

/** Mark a closed task if it contains a field with a pending comparison conflict. */
function hasConflict(pairs: readonly NormalizedPermissionEditorPairContract[]): boolean {
    return pairs.some(pair => props.conflicts?.includes(permissionPairKey(pair.capability, pair.responsibility)));
}
</script>

<template>
    <div v-if="tasks.length" class="d-grid gap-3">
        <CollectionGrid class="g-2">
            <div v-for="item in tasks" :key="item.key" class="col">
                <ActionButton unstyled class="card bg-dark text-start w-100 h-100"
                    :class="selectedTask === item.key ? 'border-info text-light' : 'border-secondary text-body-secondary'"
                    :aria-pressed="selectedTask === item.key" :aria-controls="id + '-task'"
                    :data-permission-task="item.key" @click="selectTask(item.key)">
                    <span class="card-body py-2 px-3 fw-semibold">
                        {{ messages.t(item.label) }}
                        <small v-if="hasConflict(item.pairs)" class="d-block text-warning mt-1">{{ messages.t('permissions.rules.needsReview') }}</small>
                    </span>
                </ActionButton>
            </div>
        </CollectionGrid>
        <div v-if="actions.length > 1 || action" :id="id + '-task'" class="card bg-dark border-secondary">
            <div class="card-body d-grid gap-3">
                <FormField v-if="actions.length > 1" :id="id + '-action'" :label="messages.t('permissions.rules.action')">
                    <template #control>
                        <select :id="id + '-action'" v-model="selectedAction" class="form-select" data-permission-action>
                            <option disabled value="">{{ messages.t('permissions.rules.chooseAction') }}</option>
                            <option v-for="pair in actions" :key="pair.capability" :value="pair.capability">
                                {{ actionName(pair) }}{{ hasConflict(task!.pairs.filter(candidate => candidate.capability === pair.capability))
                                    ? ' · ' + messages.t('permissions.rules.needsReview') : '' }}
                            </option>
                        </select>
                    </template>
                </FormField>
                <slot v-if="action" :action="action" :pairs="pairs" :action-name="actionName(action)" />
            </div>
        </div>
    </div>
</template>
