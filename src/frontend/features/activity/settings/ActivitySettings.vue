<script setup lang="ts">

/**
 * Supplies Activity-specific Settings bindings to the common resource dialog for an admitted plan.
 * Live props identify plan/title and metadata availability; the wrapper selects the Activity metadata
 * fields, scoped settings keys, header/archive/delete operations, Event discovery, automation labels
 * and schedule export destination. Shared owners retain form, permission,
 * image, lifecycle and command recovery; the wrapper forwards close/saved/accessLost to its page.
 * Export/automation labels describe admitted capabilities, while actual server operations retain policy.
 */


import type {FrontendEditorEmits} from '../../../../types/browser/FrontendComponentTypes';

import type {ActivitySettingsProps} from '../../../../types/browser/FrontendActivityTypes';
import type {EntityAutomationLabels} from '../../../../types/browser/FrontendEntityTypes';
import {computed} from 'vue';
import {useFrontend} from '../../../app/context';
import {activityKeys} from '../../../app/queries/queryKeys';
import {useActivityApi} from '../api';
import ActivityMetadataFields from './ActivityMetadataFields.vue';
import EntitySettingsDialog from '../../../components/entity/EntitySettingsDialog.vue';

// Activity supplies actual generated operations and its scoped query families.
// Shared settings, metadata, access, image, event and lifecycle owners retain
// their existing draft/command responsibilities without a second settings store.
const props = withDefaults(defineProps<ActivitySettingsProps>(), {metadataAvailable: undefined});
const emit = defineEmits<FrontendEditorEmits>();
const context = useFrontend();
const api = useActivityApi(context);
const key = computed(() => activityKeys.settings(context.session.value?.context, props.planId));
const metadataKey = computed(() => activityKeys.metadata(context.session.value?.context, props.planId));
const metadataProps = computed(() => ({planId: props.planId, planTitle: props.planTitle}));
const automationLabels = computed<EntityAutomationLabels>(() => ({pause: context.messages.value.t('event.organizer.pauseAutomation'),
    resume: context.messages.value.t('event.organizer.resumeAutomation'), pausedHint: context.messages.value.t('event.automationPausedHint'),
    confirmResume: 'event.organizer.confirmResumeAutomation', pausedSuccess: 'event.organizer.automationPaused', resumedSuccess: 'event.organizer.automationResumed'}));
const exportLink = computed(() => ({url: '/activity/' + props.planId + '/export/schedule', label: context.messages.value.t('activity.exportSchedule')}));

const operations = {settings: api.settings.bind(api), uploadHeader: api.uploadHeader.bind(api), removeHeader: api.removeHeader.bind(api),
    archive: api.archive.bind(api), automate: api.automate.bind(api), deleteResource: api.deleteActivity.bind(api),
    eventPicker: api.eventPicker};
</script>

<template>
    <EntitySettingsDialog
        :resource-id="planId"
        :resource-title="planTitle"
        :prepared-access="preparedAccess ? 'activity' : undefined"
        :prepared-settings="preparedSettings"
        association-resource-type="activity"
        :metadata-available="metadataAvailable"
        :metadata-component="ActivityMetadataFields"
        :metadata-props="metadataProps"
        :metadata-key="metadataKey"
        :operations="operations"
        :settings-key="key"
        :duplicate-to="'/activity/' + planId + '/duplicate'"
        deleted-key="activity.deleted"
        :automation-labels="automationLabels"
        :event-extra-hint="context.messages.value.t('activity.eventLinkHint')"
        :linked-event-archive-hint="context.messages.value.t('activity.linkedArchiveHint')"
        :export-link="exportLink"
        @close="emit('close')"
        @saved="$event ? emit('saved', $event) : emit('saved')"
        @access-lost="emit('accessLost')"
    />
</template>
