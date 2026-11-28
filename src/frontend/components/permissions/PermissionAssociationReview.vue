<script setup lang="ts">
/** Let an association host refresh its initiating review after an independently confirmed source remedy. */
import type {PermissionAssociationReviewProps} from '../../../types/browser/FrontendPermissionTypes';
import {computed, onBeforeUnmount, shallowRef, watch} from 'vue';
import {useFrontend} from '../../app/context';
import {useCommand, useCommandReview} from '../../composables/commands/command';
import {usePermissionRemedyReview} from '../../composables/entity/permissionRemedyReview';
import {usePreparedAccessApi} from '../entity/preparedAccessApi';
import ActionButton from '../feedback/ActionButton.vue';
import CommandFeedback from '../feedback/CommandFeedback.vue';
import PermissionChangeReview from './PermissionChangeReview.vue';
import PermissionRemedyControls from './PermissionRemedyControls.vue';

const props = defineProps<PermissionAssociationReviewProps>();
const context = useFrontend();
const {messages} = context;
const operations = usePreparedAccessApi(context).remedies();
const owner = context.capture();
let mounted = true;
onBeforeUnmount(() => { mounted = false; });
const invalidated = shallowRef<PermissionAssociationReviewProps['report']>();
const report = computed(() => props.report !== invalidated.value && context.isCurrent(owner) ? props.report : undefined);
const command = useCommand(context.refreshSession, true, {dirty: () => false, unknownMessage: 'draft.leaveUnknown'});
const busy = computed(() => context.isCurrent(owner) && (command.pending.value || command.recovering.value || command.uncertain.value));
const blocked = computed(() => props.blocked || busy.value);
const remedy = usePermissionRemedyReview({report: () => report.value, operations: () => operations,
    current: currentVisit, blocked: () => blocked.value,
    invalidate: () => { invalidated.value = props.report; }, refresh: refreshInvalidated,
    beforeWrite: () => { unknown.inspected.value = false; },
}, command);
const unknown = useCommandReview(command, () => remedy.inspect(context.capture(), currentVisit), {
    eligible: currentVisit, release: acknowledgeRemedy,
});
const canConfirm = computed(() => !!report.value && !remedy.selected.value && !blocked.value);
watch(() => props.report, report => { if (report) invalidated.value = undefined; });

/** Retire the original visit's callbacks before any settled write can target a replacement host. */
function currentVisit(): boolean { return mounted && context.isCurrent(owner); }

/** Only the same initiating review may be automatically refreshed after a remedy settles. */
async function refreshInvalidated(): Promise<void> {
    if (currentVisit() && invalidated.value && props.report === invalidated.value) await props.refresh();
}

/** After the human inspects and releases uncertainty, ask the initiating owner for new authority. */
function acknowledgeRemedy(): void {
    remedy.release();
    void refreshInvalidated();
}

defineExpose({busy, canConfirm});
</script>

<template>
    <CommandFeedback v-if="context.isCurrent(owner)" :feedback="command.feedback" />
    <template v-if="context.isCurrent(owner) && command.uncertain.value">
        <ActionButton :disabled="command.recovering.value" @click="unknown.inspect">{{ messages.t('draft.review') }}</ActionButton>
        <p v-if="remedy.present.value !== null" role="status">
            {{ messages.t(remedy.present.value ? 'permissions.changeReview.remedyPresent' : 'permissions.changeReview.remedyAbsent') }}
        </p>
        <ActionButton :disabled="!unknown.inspected.value || command.recovering.value" @click="unknown.acknowledge">
            {{ messages.t('permissions.changeReview.acknowledge') }}
        </ActionButton>
    </template>
    <template v-if="report">
        <PermissionChangeReview :report="report" :presentation="presentation" :current-resource="currentResource" :effective-labels="effectiveLabels"
            :responsibility-labels="responsibilityLabels">
            <template #remedies="{options}">
                <PermissionRemedyControls :options="options" :review="remedy" :blocked="blocked" :presentation="presentation"
                    :effective-labels="effectiveLabels" :responsibility-labels="responsibilityLabels" />
            </template>
        </PermissionChangeReview>
        <PermissionRemedyControls v-if="remedy.selected.value" :review="remedy" :blocked="blocked" :presentation="presentation"
            :effective-labels="effectiveLabels" :responsibility-labels="responsibilityLabels" />
        <slot v-else />
    </template>
    <ActionButton v-else-if="invalidated && !busy && context.isCurrent(owner)" :disabled="blocked" @click="refresh">
        {{ messages.t('draft.review') }}
    </ActionButton>
</template>
