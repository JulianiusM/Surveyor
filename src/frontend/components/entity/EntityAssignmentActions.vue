<script setup lang="ts">

/**
 * Presents the shared self-assignment/unassignment controls and occupancy badges for list item rows.
 * The feature supplies current assignment, capacity/full/everyone presentation and actual method availability,
 * plus labels, pending and disabled state. The renderer emits a toggle intent only through the admitted
 * button branch, preserving readable occupancy when personal commands are absent. It stores no membership,
 * Profile identity or comparison token and leaves actual assignment admission/capacity checks with the server.
 */


import type {EntityAssignmentActionsProps, EntityAssignmentActionsEmits} from '../../../types/browser/FrontendListTypes';
import ActionButton from '../feedback/ActionButton.vue';

// Features supply their authoritative method availability, membership/capacity
// projection and optional Everyone label. This shared owner withholds personal
// commands without changing readable occupancy or retaining identity/tokens.
defineProps<EntityAssignmentActionsProps>();
const emit = defineEmits<EntityAssignmentActionsEmits>();
</script>

<template>
    <template v-if="assigned">
        <ActionButton v-if="available || unavailableReason" class="btn-sm" variant="outline-danger" :disabled="disabled" :pending="pending"
            :unavailable-reason="unavailableReason"
            @click="emit('toggle')">{{ removeLabel }}</ActionButton>
        <span v-if="full" class="badge bg-secondary ms-1">{{ fullLabel }}</span>
    </template>
    <span v-else-if="everyone" class="badge bg-info ms-1">{{ everyone }}</span>
    <ActionButton v-else-if="(available || unavailableReason) && !full" class="btn-sm" variant="outline-success" :disabled="disabled" :pending="pending"
        :unavailable-reason="unavailableReason"
        @click="emit('toggle')">{{ assignLabel }}</ActionButton>
    <span v-else-if="full" class="badge bg-secondary">{{ fullLabel }}</span>
</template>
