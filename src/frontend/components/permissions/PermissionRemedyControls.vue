<script setup lang="ts">
/** Present guarded source actions inline, with their separate confirmation below the initiating report. */
import type {PermissionRemedyControlsProps} from '../../../types/browser/FrontendPermissionTypes';
import {useFrontend} from '../../app/context';
import ActionButton from '../feedback/ActionButton.vue';
import PermissionChangeReview from './PermissionChangeReview.vue';

defineProps<PermissionRemedyControlsProps>();
const {messages} = useFrontend();
const labels = {
    'packing-unassign': 'permissions.changeReview.leavePacking',
    'drivers-leave': 'permissions.changeReview.leaveRide',
    'drivers-remove-offer': 'permissions.changeReview.removeOffer',
    'activity-leave': 'permissions.changeReview.leaveActivity',
    'event-cancel-registration': 'permissions.changeReview.cancelRegistration',
} as const;
</script>

<template>
    <template v-if="options">
        <template v-for="option in options" :key="option.operation">
            <ActionButton v-if="review.usable(option)" :disabled="blocked || !!review.selected.value" data-permission-remedy
                @click="review.select(option)">{{ messages.t(labels[option.operation]) }}</ActionButton>
            <ActionButton v-else-if="'invoiceId' in option && review.operations()?.finance?.canOpenFinanceReview(option)"
                :disabled="blocked || !!review.selected.value" @click="review.openFinance(option)">
                {{ messages.t(option.operation === 'invoice-retract' ? 'finance.retractInvoice' : 'common.close') }}
            </ActionButton>
        </template>
    </template>
    <div v-else-if="review.selected.value" role="group" class="my-2">
        <p>{{ messages.t('permissions.changeReview.confirmRemedy') }}</p>
        <PermissionChangeReview v-if="review.registration.value" :report="review.registration.value" :presentation="presentation"
            :effective-labels="effectiveLabels" :responsibility-labels="responsibilityLabels" />
        <ActionButton :disabled="blocked || review.selected.value.operation === 'event-cancel-registration' && !review.registration.value"
            data-permission-remedy-confirm @click="review.apply">{{ messages.t(labels[review.selected.value.operation]) }}</ActionButton>
        <ActionButton :disabled="blocked" data-permission-remedy-cancel @click="review.clearSelection">{{ messages.t('common.cancel') }}</ActionButton>
    </div>
</template>
