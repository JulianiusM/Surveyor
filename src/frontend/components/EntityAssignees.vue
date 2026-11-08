<script setup lang="ts">
import type {EntityAssigneesProps, EntityAssigneesEmits} from '../../types/FrontendListTypes';
import ActionButton from './ActionButton.vue';
import {useFrontend} from '../app/context';

// Lists pass their admitted names and removable assignment IDs. This shared
// presentation never treats the visible control as server authorization.
defineProps<EntityAssigneesProps>();
const emit = defineEmits<EntityAssigneesEmits>();
const {messages} = useFrontend();
</script>

<template>
    <ul class="list-unstyled mb-0">
        <li v-for="(assignee, index) in assignees" :key="assignee.assignmentId ?? index"
            class="d-flex align-items-center gap-1">
            <i class="bi bi-person-fill" aria-hidden="true"></i><span class="flex-grow-1">{{ assignee.name }}</span>
            <!-- Features may retain button spacing/data hooks. This list
                 still admits removal only for an explicitly disclosed identity. -->
            <template v-if="removable && assignee.assignmentId !== null">
                <slot name="remove" :assignment-id="assignee.assignmentId">
                    <ActionButton class="btn-sm" variant="outline-danger"
                        :disabled="disabled" :pending="pendingAssignmentId === assignee.assignmentId"
                        :aria-label="removeLabel" @click="emit('remove', assignee.assignmentId)">&times;</ActionButton>
                </slot>
            </template>
        </li>
        <li v-if="hiddenCount !== undefined && hiddenCount > 0" class="text-secondary" data-hidden-participants>{{
            messages.t('common.hiddenParticipants', {count: hiddenCount})
        }}</li>
    </ul>
</template>
