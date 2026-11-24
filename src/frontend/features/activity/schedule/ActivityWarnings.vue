<script setup lang="ts">

/**
 * Presents the explicit Activity assignment-warning review dialog from an already redacted server preview.
 * The feature supplies visible slot labels, warnings, pending/block/confirm policy and optional button
 * wording; shared warning presentation formats only those admitted values as text. Close/confirm
 * events return to the real assignment/recommendation owner, which retains the submitted intent and
 * opaque acknowledgement evidence. This dialog neither looks up hidden sibling plans/slots nor turns
 * preview visibility or a clicked continue control into server assignment authority.
 */



import type {ActivityWarningContract} from '../../../../types/shared/ApiSchemas';
import type {ActivityWarningsProps, ActivityWarningsEmits} from '../../../../types/browser/FrontendActivityTypes';

import {useFrontend} from '../../../app/context';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import AppDialog from '../../../components/navigation/AppDialog.vue';
import {activityWarningLabel} from '../presentation';

// Warnings are already permission-redacted by the server. Render user content
// as text and never look up hidden sibling plans/slots from an identifier.
const props = defineProps<ActivityWarningsProps>();
const emit = defineEmits<ActivityWarningsEmits>();
const {messages} = useFrontend();

/**
 * Format one server-admitted warning using only the supplied visible slots and current catalog translator.
 * Delegate to the shared Activity warning-label owner so redacted/missing details keep their established
 * wording without another identifier lookup. Return display text only; the explicit feature command
 * retains warning acknowledgement, current-source validation and any blocked-assignment outcome.
 */
function description(warning: ActivityWarningContract): string {
    return activityWarningLabel(warning, props.slots, messages.value.t);
}
</script>

<template>
    <AppDialog
        :open="open"
        :title="messages.t('activity.assignmentWarnings')"
        title-icon="bi-exclamation-triangle"
        close-class=""
        standard
        :fullscreen-on-small="false"
        :pending="pending"
        @close="emit('close')">
        <div id="assignmentWarningModal">
            <p class="small text-secondary mb-2">{{ messages.t('activity.reviewWarnings') }}</p>
            <strong id="assignmentWarningSlot" class="d-block mb-2">{{ title }}</strong>
            <ul id="assignmentWarningList" class="list-group list-group-flush">
                <li
                    v-for="(warning, index) in warnings"
                    :key="index"
                    class="list-group-item text-bg-dark d-flex align-items-start gap-2">
                    <i class="bi bi-exclamation-triangle text-warning" aria-hidden="true"></i>
                    <span>{{ description(warning) }}</span>
                </li>
            </ul>
            <p v-if="blocked" class="small text-danger mt-2 mb-0">{{ messages.t('activity.warningBlocked') }}</p>
            <p v-if="confirmVisible === false" class="small text-secondary mt-2 mb-0">{{ messages.t('activity.assignmentUnavailableHint') }}</p>
        </div>
        <template #footer>
            <ActionButton
                id="assignmentWarningCancel"
                type="button"
                variant="outline-secondary"
                :disabled="pending"
                @click="emit('close')">{{ messages.t('common.cancel') }}</ActionButton>
            <ActionButton
                v-if="confirmVisible !== false"
                id="assignmentWarningConfirm"
                type="button"
                variant="warning"
                :pending="pending"
                :disabled="pending || blocked || confirmDisabled"
                :unavailable-reason="confirmUnavailableReason"
                @click="emit('confirm')">{{ confirmLabel ?? messages.t('activity.continueAnyway') }}</ActionButton>
        </template>
    </AppDialog>
</template>
