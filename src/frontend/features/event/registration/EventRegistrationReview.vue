<script setup lang="ts">
/** Show the existing consequence report before the one explicit current attendance confirmation. */

import type {EventRegistrationReviewDialogEmits, EventRegistrationReviewDialogProps} from '../../../../types/browser/FrontendEventTypes';
import type {PermissionConsequencePresentation} from '../../../../types/browser/FrontendPermissionTypes';
import {useFrontend} from '../../../app/context';
import AppDialog from '../../../components/navigation/AppDialog.vue';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import PermissionChangeReview from '../../../components/permissions/PermissionChangeReview.vue';

defineProps<EventRegistrationReviewDialogProps>();
const emit = defineEmits<EventRegistrationReviewDialogEmits>();
const {messages} = useFrontend();
const presentation: PermissionConsequencePresentation = {

    /** Display the authorized capability using its existing human vocabulary. */
    capabilityLabel(pair) {
        return pair.capability.replaceAll('.', ' ').replace(/(^| )\p{L}/gu, initial => initial.toUpperCase());
    },

    /** Follow the ordinary resource path only when the shared report grants Open. */
    openUrl(resource) { return `/${resource.resourceType}/${resource.resourceId}`; },
};
</script>

<template>
    <AppDialog :open="true" :title="label" :subtitle="subject" @close="emit('close')">
        <PermissionChangeReview :report="report" :presentation="presentation"
            :effective-labels="{allow: messages.t('permissions.changeReview.allowed'), unavailable: messages.t('permissions.changeReview.unavailable')}"
            :responsibility-labels="{use: messages.t('permissions.changeReview.use'), share: messages.t('permissions.changeReview.share'),
                appoint: messages.t('permissions.changeReview.appoint'), pass: messages.t('permissions.changeReview.pass')}" />
        <template #footer>
            <ActionButton variant="outline-light" @click="emit('close')">{{ messages.t('common.cancel') }}</ActionButton>
            <ActionButton data-event-registration-confirm @click="emit('confirm')">{{ label }}</ActionButton>
        </template>
    </AppDialog>
</template>
