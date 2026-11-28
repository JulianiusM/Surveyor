<script setup lang="ts">

/**
 * Presents the creation page's independently owned definition-read and submission-read warnings.
 * Event, Survey and list creation supply their admitted read states, timestamps, retry deadlines and action
 * availability; this component chooses stale-versus-load-failed wording and emits the matching retry event.
 * It creates no query, timer, command, draft or authority snapshot, so retained creation values and the choice
 * to reconcile each read remain with the mounted feature's admission/submission owners.
 */


import type {CreationAdmissionNoticesEmits, FrontendCreationAdmissionNoticesProps} from '../../../types/browser/FrontendComponentTypes';

import {useFrontend} from '../../app/context';
import StatusNotice from './StatusNotice.vue';

// Event, standalone Survey and list creation keep their admitted definitions,
// local drafts and retry operations. This owner presents their matching read
// warnings only; it creates no query, command, timer or authority snapshot.
defineProps<FrontendCreationAdmissionNoticesProps>();
const emit = defineEmits<CreationAdmissionNoticesEmits>();
const {messages} = useFrontend();
</script>

<template>
    <StatusNotice
        v-if="read.error"
        :kind="read.kind ?? 'warning'"
        :last-updated-at="read.lastUpdatedAt"
        :retry-at="read.retryAt"
        :read-error="read.error"
        :action="{state: read.action, label: messages.t('common.retry')}"
        @action="emit('retryRead')"
    >
        {{ messages.t(read.stale ? 'state.stale' : 'state.loadFailed') }}
    </StatusNotice>
    <StatusNotice
        v-if="submission.error"
        kind="warning"
        :last-updated-at="submission.lastUpdatedAt"
        :retry-at="submission.retryAt"
        :read-error="submission.error"
        :action="{state: submission.action, label: messages.t('common.retry')}"
        @action="emit('retrySubmission')"
    >
        {{ messages.t(submission.lastUpdatedAt ? 'state.stale' : 'state.loadFailed') }}
    </StatusNotice>
</template>
