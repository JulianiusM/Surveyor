<script setup lang="ts">
/** Edit only the optional source selection from the admitted Access visit, with its own review and Save. */
import type {NormalizedPermissionChangeReviewContract, NormalizedPermissionEditorPairContract} from '../../../types/shared/ApiSchemas';
import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {PreparedPermissionInheritanceDraft, PreparedPermissionInheritanceProps,
    PreparedPermissionInheritanceValues} from '../../../types/browser/FrontendPermissionTypes';
import {computed, onBeforeUnmount, ref, shallowRef, watch} from 'vue';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {isPermissionEditorChoiceVisible} from '../../../common/localization/permissionLabels';
import {sameUuid} from '../../../common/lib/uuid';
import {useFrontend} from '../../app/context';
import {ObsoleteRequestError} from '../../app/transport/errors';
import {isReadDenial} from '../../app/transport/transport';
import {useCommand, useCommandReview} from '../../composables/commands/command';
import {MetadataDraft} from '../../composables/entity/metadataDraft';
import ActionButton from '../feedback/ActionButton.vue';
import CommandFeedback from '../feedback/CommandFeedback.vue';
import PermissionAssociationReview from '../permissions/PermissionAssociationReview.vue';
import PermissionCapabilityText from '../permissions/PermissionCapabilityText.vue';
import {usePreparedAccessApi} from './preparedAccessApi';

const props = defineProps<PreparedPermissionInheritanceProps>();
const context = useFrontend();
const api = usePreparedAccessApi(context);
const owner = context.capture();
const resource = {...props.resource};
const active = ref(true);
onBeforeUnmount(() => { active.value = false; });
const current = computed(() => active.value && context.isCurrent(owner) && props.resource.resourceType === resource.resourceType
    && sameUuid(props.resource.resourceId, resource.resourceId));
const choices = computed(() => props.pairs.filter(pair => pair.optionalInheritance));
const draft = ref<PreparedPermissionInheritanceDraft>();
const presentedChoices = computed(() => choices.value.filter(pair => isPermissionEditorChoiceVisible(resource.resourceType, pair.capability)));
const editableChoices = computed(() => presentedChoices.value.filter(pair => pair.editable && draft.value?.baseline.editableFields.includes(keyOf(pair))));
const acceptedReadOnly = computed(() => presentedChoices.value.filter(pair => draft.value?.baseline.values[keyOf(pair)]
    && !editableChoices.value.includes(pair)));
const observedChoices = computed(() => choices.value.filter(pair => draft.value?.remote?.data.values[keyOf(pair)]));
const reviewed = shallowRef<NormalizedPermissionChangeReviewContract>();
const remedies = ref<InstanceType<typeof PermissionAssociationReview> | null>(null);
const dirty = computed(() => draft.value?.dirty === true);
const awaiting = computed(() => draft.value?.awaitingAuthority === true);
const command = useCommand(refreshAfterSave, true, {dirty: () => dirty.value, unknownMessage: 'draft.leaveUnknown'});
const busy = computed(() => command.pending.value || command.recovering.value || command.uncertain.value || awaiting.value || !!remedies.value?.busy);
const blocked = computed(() => !current.value || props.blocked || busy.value);
const canReview = computed(() => dirty.value && !blocked.value && !draft.value?.overlappingChanges
    && Object.keys(draft.value?.patch ?? {}).every(key => editableChoices.value.some(pair => keyOf(pair) === key)));
const unknown = useCommandReview(command, () => readCurrent(context.capture()), {
    eligible: () => current.value,
    release: () => { draft.value?.review(); },
});

// A different edited set, comparison or presentation language requires a new review.
watch(() => [JSON.stringify(draft.value?.values), draft.value?.etag, context.locale.value, current.value], () => {
    reviewed.value = undefined;
}, {flush: 'sync'});

/** Identify a selectable pair with the shared exact tuple key. */
function keyOf(pair: Pick<NormalizedPermissionEditorPairContract, 'capability' | 'responsibility'>): string {
    return permissionPairKey(pair.capability, pair.responsibility);
}

/** Capture current selections and eligible controls without obtaining connection or parent information. */
async function readCurrent(scope: FrontendRequestScope): Promise<void> {
    if (!current.value) throw new ObsoleteRequestError();
    const result = await api.inheritance(resource, scope).catch(failure => {
        if (!current.value || !context.isCurrent(scope, true)) throw new ObsoleteRequestError();
        if (isReadDenial(failure)) draft.value = undefined;
        throw failure;
    });
    if (!current.value || !context.isCurrent(scope, true)) throw new ObsoleteRequestError();
    const accepted = new Set(result.optionalPairs.map(keyOf));
    const values: PreparedPermissionInheritanceValues = Object.fromEntries(choices.value.map(pair => [keyOf(pair), accepted.has(keyOf(pair))]));
    const snapshot = {values, editableFields: choices.value.filter(pair => pair.editable).map(keyOf)};

    // Unknown delivery remains a separate outcome even after a successful observation.
    if (!draft.value) draft.value = new MetadataDraft(snapshot, result.editToken);
    else if (command.uncertain.value) draft.value.offerReview(snapshot, result.editToken);
    else draft.value.receiveIndependent(snapshot, result.editToken);
}

/** Read current authority on demand without dispatching a mutation or resetting a dirty draft. */
async function refresh(): Promise<void> {
    if (!current.value || command.pending.value || command.recovering.value || command.uncertain.value || remedies.value?.busy) return;
    try { await command.recover(readCurrent, false); }
    catch (failure) { if (current.value && !(failure instanceof ObsoleteRequestError)) command.setReadError('state.loadFailed', failure); }
}

/** Renew the saved optional selection and its containing Access projection after confirmation. */
async function refreshAfterSave(): Promise<void> {
    await readCurrent(context.capture());
    await props.refreshAccess();
}

/** Review the full selected set with the comparison from this exact draft. */
async function review(): Promise<void> {
    const currentDraft = draft.value;
    if (!currentDraft || !canReview.value) return;
    const input = submission(currentDraft);
    const scope = context.capture();
    const report = await command.run(actual => api.reviewInheritance(resource, input, actual), false, false);
    if (report && current.value && context.isCurrent(scope, true) && draft.value === currentDraft
        && JSON.stringify(input) === JSON.stringify(submission(currentDraft))) reviewed.value = report;
}

/** Save only the explicitly reviewed set and require a new authority read after its receipt. */
async function save(): Promise<void> {
    const state = draft.value;
    const report = reviewed.value;
    if (!state || !report || !canReview.value) return;
    const input = submission(state);
    reviewed.value = undefined;
    await command.run(async scope => {
        const result = await api.saveInheritance(resource, input,
            {reviewToken: report.reviewToken, prospectiveGroupIds: report.prospectiveGroupIds}, scope);
        if (current.value && context.isCurrent(scope)) state.confirm({values: {...state.values}, editableFields: [...state.baseline.editableFields]});
        return result;
    });
}

/** Preserve unchanged selections alongside edits, including pairs the viewer can inspect but cannot change. */
function submission(state: PreparedPermissionInheritanceDraft) {
    const optionalPairs = choices.value.filter(pair => state.values[keyOf(pair)]).map(({capability, responsibility}) => ({capability, responsibility}));
    return {optionalPairs, editToken: state.etag};
}

defineExpose({dirty, awaiting, busy});
</script>

<template>
    <section v-if="current" class="mt-3" data-permission-inheritance>
        <h3>{{ context.messages.value.t('permissions.creation.inheritance') }}</h3>
        <CommandFeedback :feedback="command.feedback" />
        <ActionButton :disabled="!!(props.blocked || command.pending.value || command.recovering.value || command.uncertain.value || remedies?.busy)" @click="refresh">
            {{ draft ? labels.refresh : labels.review }}
        </ActionButton>
        <template v-if="command.uncertain.value">
            <ActionButton :disabled="command.recovering.value" @click="unknown.inspect">{{ labels.review }}</ActionButton>
            <ActionButton :disabled="!unknown.inspected.value || command.recovering.value" @click="unknown.acknowledge">
                {{ context.messages.value.t('permissions.changeReview.acknowledge') }}
            </ActionButton>
        </template>
        <fieldset v-if="draft" :disabled="blocked">
            <label v-for="pair in editableChoices" :key="keyOf(pair)" class="d-block">
                <input v-model="draft.values[keyOf(pair)]" type="checkbox">
                <PermissionCapabilityText :capability="pair.capability" :resource-type="resource.resourceType"
                    :responsibility-label="labels.responsibilities[pair.responsibility]" />
            </label>
            <ul v-if="acceptedReadOnly.length">
                <li v-for="pair in acceptedReadOnly" :key="keyOf(pair)">
                    <PermissionCapabilityText :capability="pair.capability" :resource-type="resource.resourceType"
                        :responsibility-label="labels.responsibilities[pair.responsibility]" />
                </li>
            </ul>
        </fieldset>
        <section v-if="draft?.remote && command.uncertain.value" class="my-2">
            <h4>{{ context.messages.value.t('permissions.changeReview.current') }}</h4>
            <ul>
                <li v-for="pair in observedChoices" :key="keyOf(pair)">
                    <PermissionCapabilityText :capability="pair.capability" :resource-type="resource.resourceType"
                        :responsibility-label="labels.responsibilities[pair.responsibility]" />
                </li>
            </ul>
        </section>
        <ActionButton v-if="draft?.overlappingChanges && !command.uncertain.value" :disabled="blocked" @click="draft.review()">
            {{ labels.review }}
        </ActionButton>
        <PermissionAssociationReview v-if="reviewed || remedies?.busy" ref="remedies" :report="reviewed" :presentation="presentation"
            :effective-labels="labels.effective" :responsibility-labels="labels.responsibilities" :blocked="blocked" :refresh="review">
            <ActionButton :disabled="!canReview" @click="save">{{ labels.save }}</ActionButton>
        </PermissionAssociationReview>
        <ActionButton v-else-if="editableChoices.length && !command.uncertain.value" :disabled="!canReview" @click="review">{{ labels.review }}</ActionButton>
    </section>
</template>
