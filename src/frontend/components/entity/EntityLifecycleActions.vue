<script setup lang="ts">

/**
 * Presents the independently supplied entity lifecycle controls inside the shared settings action panel.
 * The feature provides direct/inherited archive state, actual archive/restore/automation/duplicate/remove
 * capabilities, destinations, labels and command pending/disabled inputs. Inherited-state wording links
 * the admitted parent without changing its state; archive, automation and permanent deletion emit distinct
 * intents, while duplicate/export preserve ordinary link semantics. Confirmation, server admission and
 * uncertain-result recovery stay with the feature, and no personal Overview placement is edited here.
 */


import type {EntityLifecycleActionsEmits, EntityLifecycleActionsProps} from '../../../types/browser/FrontendEntityTypes';

import {RouterLink} from 'vue-router';
import {useFrontend} from '../../app/context';
import ActionButton from '../feedback/ActionButton.vue';

// The controller/feature supplies capabilities and destinations. This shared view
// keeps archival, duplicate navigation and permanent deletion as distinct actions.
defineProps<EntityLifecycleActionsProps>();
const emit = defineEmits<EntityLifecycleActionsEmits>();
const {messages} = useFrontend();
</script>

<template>

    <!-- Inherited archival explains the existing parent action without deleting any data. -->
    <section v-if="manageArchive" class="mb-4" data-entity-section="archival">
        <h3 class="fs-5">{{ messages.t('common.archival') }}</h3>
        <p>{{ inherited || direct ? labels.archivedHint : labels.activeHint }}</p>

        <!-- The gap comes from ms-1 alone; adjacent text/link avoids another collapsed space. -->
        <p v-if="inherited">
            {{ labels.inheritedHint }}<RouterLink v-if="eventUrl" class="ms-1" :to="eventUrl">{{ labels.openEvent }}</RouterLink>
        </p>
        <p v-if="contextHint">{{ contextHint }}</p>
        <p v-if="automation?.paused">{{ automation.pausedHint }}</p>
        <div class="frontend-action-row">
            <ActionButton v-if="canArchive" class="btn-sm" variant="outline-light" :disabled="disabled"
                :pending="pendingAction === 'archive'"
                @click="emit('archive', false, $event)">{{ messages.t('common.archive') }}</ActionButton
            ><ActionButton v-if="canRestore" class="btn-sm" variant="outline-light" :disabled="disabled"
                :pending="pendingAction === 'archive'"
                @click="emit('archive', true, $event)">{{ messages.t('common.restore') }}</ActionButton>
            <ActionButton v-if="automation" class="btn-sm" variant="outline-light" :disabled="disabled"
                :pending="pendingAction === 'automation'"
                @click="emit('automate', !automation.paused, $event)">{{ automation.paused ? automation.resumeLabel : automation.pauseLabel }}</ActionButton>
        </div>
    </section>

    <!-- Preserve ordinary duplicate-link semantics; deletion is a separately confirmed command. -->
    <section v-if="canDuplicate || duplicateUnavailableReason || canRemove || removeUnavailableReason || exportLink" data-entity-section="actions">
        <h3 class="fs-5">{{ labels.otherActions }}</h3>
        <div class="frontend-action-row">
            <RouterLink v-if="canDuplicate" class="btn btn-outline-light" :to="duplicateTo"
                :aria-disabled="duplicateDisabled || undefined">{{
                messages.t('common.duplicate')
            }}</RouterLink
            ><ActionButton v-else-if="duplicateUnavailableReason" variant="outline-light"
                :unavailable-reason="duplicateUnavailableReason">{{ messages.t('common.duplicate') }}</ActionButton
            ><a v-if="exportLink" class="btn btn-outline-light" :href="exportLink.url" target="_blank" rel="noopener">{{ exportLink.label }}</a
            ><ActionButton v-if="canRemove || removeUnavailableReason" variant="outline-danger" :disabled="disabled || removeDisabled"
                :unavailable-reason="removeUnavailableReason"
                :pending="pendingAction === 'remove'"
                @click="emit('remove', $event)">{{ labels.deletePermanently }}</ActionButton>
        </div>
    </section>
</template>
