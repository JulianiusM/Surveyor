<script setup lang="ts">

/**
 * Owns the manual assignment/move/swap chooser inside Activity's recommendation review workspace.
 * The parent supplies an admitted slot/workspace, current draft rows, preview callback and disabled
 * state. Local selections are filtered by admitted attendance and roleless assignments, then passed
 * through the shared recommendation-draft owner to build complete operation legs. Generation-bound
 * warning reads describe the tentative batch; explicit staging emits all legs together to the parent
 * without persistence. The surrounding workspace retains actual save/review authority, while shared
 * draft protection covers unfinished input and the server retains final validation/assignment effects.
 */



import type {ActivityRecommendationsContract, ActivityWarningContract} from '../../../../types/shared/ApiSchemas';
import type {ActivityRecommendationEditorProps, ActivityRecommendationEditorEmits, ActivityManualRecommendation} from '../../../../types/browser/FrontendActivityTypes';

import type {FrontendPlainMessageKey} from '../../../../types/browser/FrontendUiTypes';
import {computed, onBeforeUnmount, reactive, ref, shallowRef, watch} from 'vue';
import {useFrontend} from '../../../app/context';
import {useDraftProtection} from '../../../composables/commands/command';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import StatusNotice from '../../../components/feedback/StatusNotice.vue';
import AppDialog from '../../../components/navigation/AppDialog.vue';
import FormField from '../../../components/forms/FormField.vue';
import {activityDateLabel, activityParticipantName, activityWarningLabel} from '../presentation';
import {manualRecommendationRows, rolelessRecommendationAssignments} from './recommendationDraft';
import {RecommendationDraftError} from './errors';

// A manual dialog retains its own selections. Preview never persists either leg;
// the containing review receives both rows together only after explicit staging.
const props = defineProps<ActivityRecommendationEditorProps>();
const emit = defineEmits<ActivityRecommendationEditorEmits>();
const context = useFrontend();
const {messages} = context;
const form = reactive<ActivityManualRecommendation>({targetSlotId: props.slotId, operation: 'ASSIGN', profileId: '', sourceItemId: '', swapProfileId: ''});
const warnings = shallowRef<ActivityWarningContract[]>([]);
const issue = ref<FrontendPlainMessageKey | null>(null);
let active = true;
let sequence = 0;
onBeforeUnmount(() => { active = false; sequence++; });
useDraftProtection({dirty: () => !!form.profileId || form.operation !== 'ASSIGN', unknownMessage: 'draft.leaveUnknown'});
const target = computed(() => props.workspace.slots.find(slot => slot.id === props.slotId));
const participants = computed(() => props.workspace.participantOptions.filter(isAvailableParticipant));

/**
 * Determine whether the supplied admitted participant may appear for the selected slot and operation.
 * Require a real profile ID, no existing target assignment and attendance including the target
 * day when bounds exist. Move/swap additionally need a roleless assignment elsewhere. This
 * option filter grants no command authority; server preview/save retain final validation.
 */
function isAvailableParticipant(person: ActivityRecommendationsContract['participantOptions'][number]): boolean {

    // Preserve the option filter. Warning and submission decisions remain
    // server-owned, including its attendance and roleless-source checks.
    if (!person.profileId || props.workspace.existingAssignments.some(assignment => assignment.item.id === props.slotId && assignment.profile.id === person.profileId)) return false;
    const day = target.value?.day;
    if (day && (person.arrivalDate && day < person.arrivalDate || person.departureDate && day > person.departureDate)) return false;
    return form.operation === 'ASSIGN' || rolelessRecommendationAssignments(props.workspace, person.profileId).some(assignment => assignment.item.id !== props.slotId);
}
const sources = computed(() => rolelessRecommendationAssignments(props.workspace, form.profileId).filter(assignment => assignment.item.id !== props.slotId));
const swaps = computed(() => rolelessRecommendationAssignments(props.workspace).filter(assignment => assignment.item.id === props.slotId));
const ready = computed(() => !!form.profileId && (form.operation === 'ASSIGN' || !!form.sourceItemId)
    && (form.operation !== 'SWAP' || !!form.swapProfileId));
watch([participants, sources, swaps], reconcileSelections);

/**
 * Reconcile local participant/source/swap choices against the latest computed admitted option sets.
 * Release an unavailable participant together with its dependent source, then clear invalid
 * source or counterpart IDs independently. Preserve the operation and all surviving choices;
 * this synchronization neither stages partial legs nor changes saved assignments.
 */
function reconcileSelections(): void {

    // Preserve the operation and every still-valid choice. Dependent source
    // input belongs to its selected participant and retires with that choice.
    if (form.profileId && !participants.value.some(person => person.profileId === form.profileId)) {
        form.profileId = '';
        form.sourceItemId = '';
    }
    if (form.sourceItemId && !sources.value.some(assignment => assignment.item.id === form.sourceItemId)) form.sourceItemId = '';
    if (form.swapProfileId && !swaps.value.some(assignment => assignment.profile.id === form.swapProfileId)) form.swapProfileId = '';
}

/**
 * Release dependent participant/source/counterpart choices after a deliberate operation change.
 * The selected ASSIGN/REASSIGN/SWAP mode already belongs to the form model and remains intact.
 * Clearing prevents hidden old selections from authorizing another operation; no draft rows
 * are staged and no recommendation or assignment is persisted.
 */
function changeOperation(): void {
    form.profileId = '';
    form.sourceItemId = '';
    form.swapProfileId = '';
}

/**
 * Release the old source assignment after a deliberate participant selection changes.
 * Keep the selected participant, operation and any separate swap choice; computed option
 * reconciliation handles choices that become unavailable. This local dependency reset sends
 * no warning request directly and does not stage or persist a move.
 */
function changeParticipant(): void { form.sourceItemId = ''; }

/**
 * Emit this manual chooser's close intent to its owning recommendation workspace.
 * The parent owns dialog lifetime and retained review rows; this handler stages no rows
 * and sends no persistence operation. Shared draft protection remains separately registered
 * for unfinished participant/operation input rather than being a second saved-data owner.
 */
function close(): void { emit('close'); }

/**
 * Preview warnings for the complete tentative manual batch under a new local generation.
 * Clear old warning/issue presentation, require ready selections, enabled parent state and
 * read admission, then build both swap legs before using the parent's preview callback.
 * Only the current still-mounted generation adopts warnings or a meaningful draft/read error;
 * this operation persists nothing and the parent owns request/context validation.
 */
async function checkWarnings(): Promise<void> {

    // Each option/workspace change replaces this warning generation before the next asynchronous preview.
    const request = ++sequence;
    warnings.value = [];
    issue.value = null;
    if (!ready.value || props.disabled || !context.mayRead()) return;
    try {

        // Build both swap legs before requesting the complete batch projection.
        const rows = manualRecommendationRows(props.workspace, props.rows, {...form});
        const result = await props.preview(rows);
        if (active && request === sequence) warnings.value = result;
    } catch (failure) {
        if (active && request === sequence) issue.value = failure instanceof RecommendationDraftError
            ? failure.messageKey : 'activity.recommendations.warningsFailed';
    }
}
watch(() => [form.operation, form.profileId, form.sourceItemId, form.swapProfileId, props.rows, props.workspace], checkWarnings);

/**
 * Emit complete manual recommendation rows into the parent's local review after current disabled/readiness checks.
 * Build every leg through the shared draft owner before publication so an invalid swap
 * cannot leave half an operation staged. Translate draft failures to local feedback;
 * staging itself saves nothing, and later workspace save must preview/acknowledge its exact batch.
 */
function stage(): void {
    if (props.disabled) return;
    if (!ready.value) { issue.value = 'activity.recommendations.selectEvery'; return; }
    try {

        // Construct every leg before publishing; a failed swap choice cannot
        // leave a half-operation in the containing draft.
        emit('stage', manualRecommendationRows(props.workspace, props.rows, {...form}));
    } catch (failure) {
        issue.value = failure instanceof RecommendationDraftError ? failure.messageKey : 'activity.recommendations.selectParticipant';
    }
}

/**
 * Render the supplied admitted participant name plus optional civil-day attendance bounds.
 * Use the shared fallback-aware name and date presenters, retaining localized start/end
 * wording for a missing bound. The plain display string remains separate from submitted
 * profile identity and performs no extra participant lookup or attendance validation.
 */
function participantLabel(person: ActivityRecommendationsContract['participantOptions'][number]): string {

    // Missing bounds retain start/end wording; the submitted profile ID
    // stays separate from this purely presentational label.
    const arrival = person.arrivalDate ? activityDateLabel(person.arrivalDate, messages.value.locale) : '';
    const departure = person.departureDate ? activityDateLabel(person.departureDate, messages.value.locale) : '';
    return activityParticipantName(person.label, messages.value.t, person.nameIsFallback, person.profileId)
        + (arrival || departure ? ` (${arrival || messages.value.t('activity.attendanceStart')} – ${departure || messages.value.t('activity.attendanceEnd')})` : '');
}
</script>

<template>
    <AppDialog
        id="addRecommendationModal"
        :open="true"
        :title="messages.t('activity.recommendations.add')"
        title-icon="bi-plus-circle"
        standard
        :fullscreen-on-small="false"
        :pending="disabled"
        @close="close">
        <div>
            <input id="addRecommendationSlotId" type="hidden" :value="slotId" />
            <FormField
                id="addRecommendationOperation"
                :label="messages.t('activity.recommendations.operation')"
                label-class=""
                class="mb-3">
                <template #control>
                    <select
                        id="addRecommendationOperation"
                        v-model="form.operation"
                        class="form-select form-select-sm text-bg-dark"
                        :disabled="disabled"
                        @change="changeOperation">
                        <option value="ASSIGN">{{ messages.t('activity.recommendations.newAssignment') }}</option>
                        <option value="REASSIGN">{{ messages.t('activity.recommendations.moveAssignment') }}</option>
                        <option value="SWAP">{{ messages.t('activity.recommendations.swapAssignments') }}</option>
                    </select>
                </template>
            </FormField>
            <FormField
                id="addRecommendationParticipant"
                :label="messages.t('activity.recommendations.participant')"
                label-class=""
                class="mb-3">
                <template #control>
                    <select
                        id="addRecommendationParticipant"
                        :value="form.profileId ? 'profile:' + form.profileId : ''"
                        required
                        class="form-select form-select-sm text-bg-dark"
                        :disabled="disabled"
                        @change="form.profileId = ($event.target as HTMLSelectElement).value.replace(/^profile:/, ''); changeParticipant()">
                        <option value="">{{ messages.t('activity.recommendations.choose') }}</option>
                        <option
                            v-for="person in participants"
                            :key="person.profileId ?? person.key"
                            :value="'profile:' + person.profileId">{{ participantLabel(person) }}</option>
                    </select>
                </template>
            </FormField>
            <FormField
                v-if="form.operation !== 'ASSIGN'"
                id="addRecommendationSource"
                :label="messages.t('activity.recommendations.source')"
                label-class=""
                class="mb-3"
                data-source-assignment-group>
                <template #control>
                    <select
                        id="addRecommendationSource"
                        v-model="form.sourceItemId"
                        class="form-select form-select-sm text-bg-dark"
                        :disabled="disabled">
                        <option value="">{{ messages.t('activity.recommendations.chooseSource') }}</option>
                        <option
                            v-for="assignment in sources"
                            :key="assignment.item.id"
                            :value="assignment.item.id">{{ assignment.item.title }}</option>
                    </select>
                </template>
            </FormField>
            <FormField
                v-if="form.operation === 'SWAP'"
                id="addRecommendationSwapParticipant"
                :label="messages.t('activity.recommendations.swapParticipant')"
                label-class=""
                class="mb-3"
                data-swap-assignment-group>
                <template #control>
                    <select
                        id="addRecommendationSwapParticipant"
                        v-model="form.swapProfileId"
                        class="form-select form-select-sm text-bg-dark"
                        :disabled="disabled">
                        <option value="">{{ messages.t('activity.recommendations.chooseSwap') }}</option>
                        <option
                            v-for="assignment in swaps"
                            :key="assignment.profile.id"
                            :value="assignment.profile.id">{{ assignment.profile.name }}</option>
                    </select>
                </template>
            </FormField>
            <StatusNotice
                v-if="form.operation === 'SWAP' && !swaps.length"
                kind="warning"
                class="py-2 px-3"
                data-add-warning>
                <i class="bi bi-exclamation-triangle me-2" aria-hidden="true"></i><span>{{ messages.t('activity.recommendations.swapNeedsSource') }}</span>
            </StatusNotice>
            <StatusNotice v-if="warnings.length" kind="warning" class="py-2 px-3" data-add-warning>
                <i class="bi bi-exclamation-triangle me-2" aria-hidden="true"></i><span>{{ warnings.map(warning => activityWarningLabel(warning, view.slots, messages.t)).join(' ') }}</span>
            </StatusNotice>
            <StatusNotice v-if="issue" kind="warning" class="py-2 px-3" data-add-warning>
                <i class="bi bi-exclamation-triangle me-2" aria-hidden="true"></i><span>{{ messages.t(issue) }}</span>
            </StatusNotice>
        </div>
        <template #footer>
            <ActionButton
                type="button"
                class="btn-sm" variant="outline-secondary"
                :disabled="disabled"
                @click="close">{{ messages.t('common.cancel') }}</ActionButton>
            <ActionButton
                id="addRecommendationConfirm"
                type="button"
                class="btn-sm" variant="primary"
                :disabled="disabled"
                @click="stage">
                <i class="bi bi-check2 me-1" aria-hidden="true"></i>{{ messages.t('activity.recommendations.stage') }}</ActionButton>
        </template>
    </AppDialog>
</template>
