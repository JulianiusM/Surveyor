<script setup lang="ts">

/**
 * Adapts admitted Event root Settings to the shared dialog while preserving Event-specific metadata and lifecycle journeys.
 * Props identify Event/title and independent metadata availability. Actual API bindings cover
 * settings/profile/admin/default permissions, header, archive/restore, automation and deletion;
 * Event metadata fields, duplication destination, participant export and Event-specific archive/restore
 * confirmations are supplied explicitly. Shared dialog/editors own drafts, commands, capability display
 * and recovery; close/saved/accessLost events return to the Event page without a second settings store.
 */


import type {FrontendEditorEmits} from '../../../../types/browser/FrontendComponentTypes';

import type {EventSettingsProps} from '../../../../types/browser/FrontendEventTypes';
import type {EntityAutomationLabels} from '../../../../types/browser/FrontendEntityTypes';
import {computed} from 'vue';
import {useFrontend} from '../../../app/context';
import {eventKeys} from '../../../app/queries/queryKeys';
import {useEventApi} from '../api';
import MetadataFields from './EventMetadataFields.vue';
import EntitySettingsDialog from '../../../components/entity/EntitySettingsDialog.vue';

// The feature supplies generated operation selection, actual metadata fields and
// scoped cache families. The shared dialog owns all matching root-settings flows.
const props = withDefaults(defineProps<EventSettingsProps>(), {metadataAvailable: undefined, preparedMetadata: undefined});
const emit = defineEmits<FrontendEditorEmits>();
const context = useFrontend();
const api = useEventApi(context);
const key = computed(() => eventKeys.settings(context.session.value?.context, props.eventId));
const metadataKey = computed(() => eventKeys.metadata(context.session.value?.context, props.eventId));
const metadataProps = computed(() => ({eventId: props.eventId, eventTitle: props.eventTitle}));
const automationLabels = computed<EntityAutomationLabels>(() => ({pause: context.messages.value.t('event.organizer.pauseAutomation'),
    resume: context.messages.value.t('event.organizer.resumeAutomation'), pausedHint: context.messages.value.t('event.automationPausedHint'),
    confirmResume: 'event.organizer.confirmResumeAutomation', pausedSuccess: 'event.organizer.automationPaused', resumedSuccess: 'event.organizer.automationResumed'}));

// The existing document export remains available through its independent document
// grants. The shared dialog checks the admitted capability before showing it.
const exportLink = computed(() => ({url: '/event/' + props.eventId + '/export/participants',
    label: context.messages.value.t('event.participantsPdf')}));

// Bind methods to the feature's existing adapter; no shared control constructs endpoints.
const operations = {settings: api.settings.bind(api), uploadHeader: api.uploadHeader.bind(api), removeHeader: api.removeHeader.bind(api),
    archive: api.archive.bind(api), automate: api.automate.bind(api), deleteResource: api.deleteEvent.bind(api)};
</script>

<template>
    <EntitySettingsDialog :resource-id="eventId" :resource-title="eventTitle"
        :metadata-available="preparedSettings ? preparedMetadata : metadataAvailable" :prepared-settings="preparedSettings"
        :prepared-access="preparedAccess ? 'event' : undefined"
        :finance-review="financeReview"
        :metadata-component="MetadataFields" :metadata-props="metadataProps" :operations="operations"
        :metadata-key="metadataKey"
        :settings-key="key"
        :automation-labels="automationLabels" :export-link="exportLink"
        :duplicate-to="'/event/' + eventId + '/duplicate'" deleted-key="event.deleted" restore-confirmation="event.confirmRestore" archive-confirmation="event.confirmArchive"
        @close="emit('close')" @saved="$event ? emit('saved', $event) : emit('saved')" @access-lost="emit('accessLost')" />
</template>
