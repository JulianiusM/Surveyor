<script setup lang="ts">
/** Edit only the optional source selection from the admitted Access visit, with its own review and Save. */
import type {NormalizedPermissionChangeReviewContract, NormalizedPermissionEditorPairContract} from '../../../types/shared/ApiSchemas';
import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {PreparedPermissionInheritanceDraft, PreparedPermissionInheritanceProps,
    PreparedPermissionInheritanceValues} from '../../../types/browser/FrontendPermissionTypes';
import {computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch} from 'vue';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {isPermissionEditorChoiceVisible, permissionText} from '../../../common/localization/permissionLabels';
import {sameUuid} from '../../../common/lib/uuid';
import {useFrontend} from '../../app/context';
import {ObsoleteRequestError} from '../../app/transport/errors';
import {isReadDenial} from '../../app/transport/transport';
import {useCommand, useCommandReview} from '../../composables/commands/command';
import {MetadataDraft} from '../../composables/entity/metadataDraft';
import ActionButton from '../feedback/ActionButton.vue';
import CommandFeedback from '../feedback/CommandFeedback.vue';
import FormField from '../forms/FormField.vue';
import LoadingSkeleton from '../feedback/LoadingSkeleton.vue';
import StatusNotice from '../feedback/StatusNotice.vue';
import PermissionActionChooser from '../permissions/PermissionActionChooser.vue';
import PermissionAssociationReview from '../permissions/PermissionAssociationReview.vue';
import SettingsFooterActions from './SettingsFooterActions.vue';
import {permissionActionName} from '../permissions/permissionRuleTasks';
import {usePreparedAccessApi} from './preparedAccessApi';

const props = defineProps<PreparedPermissionInheritanceProps>();
const context = useFrontend();
const {messages} = context;
const id = useId();
const api = usePreparedAccessApi(context);
const owner = context.capture();
const resource = {...props.resource};
const active = ref(true);
onBeforeUnmount(() => { active.value = false; });
const current = computed(() => active.value && context.isCurrent(owner) && props.resource.resourceType === resource.resourceType
    && sameUuid(props.resource.resourceId, resource.resourceId));
const choices = computed(() => props.pairs.filter(pair => pair.optionalInheritance));
const draft = ref<PreparedPermissionInheritanceDraft>();
const firstRead = ref(true);
const presentedChoices = computed(() => choices.value.filter(pair => isPermissionEditorChoiceVisible(resource.resourceType, pair.capability)));
const editableChoices = computed(() => presentedChoices.value.filter(pair => pair.editable && draft.value?.baseline.editableFields.includes(keyOf(pair))));
const availableChoices = computed(() => presentedChoices.value.filter(pair => editableChoices.value.includes(pair)
    || draft.value?.baseline.values[keyOf(pair)]));
const responsibilityText = {
    use: 'permissions.eventAccess.use', share: 'permissions.eventAccess.share',
    appoint: 'permissions.eventAccess.appoint', pass: 'permissions.eventAccess.pass',
} as const;
const observedChoices = computed(() => choices.value.filter(pair => draft.value?.remote?.data.values[keyOf(pair)]));
const reviewed = shallowRef<NormalizedPermissionChangeReviewContract>();
const remedies = ref<InstanceType<typeof PermissionAssociationReview> | null>(null);
const fields = ref<HTMLFieldSetElement>();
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
onMounted(loadSelection);

// A different edited set, comparison or presentation language requires a new review.
watch(() => [JSON.stringify(draft.value?.values), draft.value?.etag, context.locale.value, current.value], () => {
    reviewed.value = undefined;
}, {flush: 'sync'});

/** Identify a selectable pair with the shared exact tuple key. */
function keyOf(pair: Pick<NormalizedPermissionEditorPairContract, 'capability' | 'responsibility'>): string {
    return permissionPairKey(pair.capability, pair.responsibility);
}

/** Present a saved or selectable action using the same plain label as the other Access tasks. */
function actionLabel(capability: string): string {
    const translate = messages.value.t;
    return permissionActionName(capability, permissionText(capability, translate, resource.resourceType).label, translate);
}

/** Start the existing actor-scoped read when the Settings tab first becomes active. */
async function loadSelection(): Promise<void> {
    try { await refresh(); }
    finally { firstRead.value = false; }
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
    if (!current.value || props.readLocked || command.pending.value || command.recovering.value || command.uncertain.value || remedies.value?.busy) return;
    const renewing = awaiting.value;
    const previousNotice = command.noticeRenewal.value;
    const previousError = command.errorRenewal.value;
    try {
        const recovered = await command.recover(async scope => {
            await readCurrent(scope);
            if (renewing) await props.refreshAccess();
        }, false);
        if (recovered && command.errorRenewal.value === previousError) command.clearRecoveredError('state.loadFailed');
        if (recovered && command.noticeRenewal.value === previousNotice && command.notice.value === 'state.savedRefreshFailed') command.notice.value = null;
    }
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
    await command.run(async scope => {
        const result = await api.saveInheritance(resource, input,
            {reviewToken: report.reviewToken, prospectiveGroupIds: report.prospectiveGroupIds}, scope);
        if (current.value && context.isCurrent(scope)) state.confirm({values: {...state.values}, editableFields: [...state.baseline.editableFields]});
        return result;
    });
    if (reviewed.value === report) reviewed.value = undefined;
}

/** Leave the comparison preview and bring the unchanged linked Event draft back into focus. */
async function backToChanges(): Promise<void> {
    if (blocked.value) return;
    reviewed.value = undefined;
    await nextTick();
    if (current.value) fields.value?.focus();
}

/** Preserve unchanged selections alongside edits, including pairs the viewer can inspect but cannot change. */
function submission(state: PreparedPermissionInheritanceDraft) {
    const optionalPairs = choices.value.filter(pair => state.values[keyOf(pair)]).map(({capability, responsibility}) => ({capability, responsibility}));
    return {optionalPairs, editToken: state.etag};
}

defineExpose({dirty, awaiting, busy});
</script>

<template>
    <section v-if="current" class="vstack gap-3" data-permission-inheritance>
        <div class="d-flex flex-wrap align-items-start justify-content-between gap-2">
            <div>
                <h3 class="h5 mb-1">{{ messages.t('permissions.eventAccess.title') }}</h3>
                <p class="text-body-secondary mb-0">{{ messages.t('permissions.eventAccess.intro') }}</p>
            </div>
            <ActionButton variant="outline-light" class="btn-sm" :pending="command.recovering.value"
                :disabled="!!(props.readLocked || command.pending.value || command.uncertain.value || remedies?.busy)" @click="refresh">
                {{ labels.refresh }}
            </ActionButton>
        </div>
        <CommandFeedback :feedback="command.feedback" />
        <SettingsFooterActions v-if="command.uncertain.value" :target="footerTarget" :locked="navigationLocked">
            <ActionButton variant="outline-light" :disabled="command.recovering.value" @click="unknown.inspect">{{ labels.review }}</ActionButton>
            <ActionButton :disabled="!unknown.inspected.value || command.recovering.value" @click="unknown.acknowledge">
                {{ messages.t('permissions.changeReview.acknowledge') }}
            </ActionButton>
        </SettingsFooterActions>
        <LoadingSkeleton v-if="firstRead" variant="form" :rows="2" />
        <fieldset v-else-if="draft && availableChoices.length" ref="fields" tabindex="-1" :disabled="blocked" class="m-0">
            <p class="small text-body-secondary">{{ messages.t('permissions.eventAccess.draftContinuity') }}</p>
            <PermissionActionChooser :pairs="availableChoices" v-slot="{action, pairs: selectedChoices, actionName}">
                <div :key="action.capability" class="vstack gap-2">
                    <h4 class="h6 mb-0">{{ actionName }}</h4>
                    <FormField v-for="pair in selectedChoices.filter(pair => pair.responsibility === 'use')"
                        :id="id + '-' + keyOf(pair)" :key="keyOf(pair)" type="checkbox"
                        :label="messages.t(responsibilityText[pair.responsibility])" :checked="draft.values[keyOf(pair)]"
                        :disabled="!editableChoices.includes(pair)" @update:checked="draft.values[keyOf(pair)] = $event" />
                    <details v-if="selectedChoices.some(pair => pair.responsibility !== 'use')" class="border-top pt-2">
                        <summary class="fw-semibold">{{ messages.t('permissions.rules.management') }}</summary>
                        <div class="vstack gap-2 mt-2">
                            <FormField v-for="pair in selectedChoices.filter(pair => pair.responsibility !== 'use')"
                                :id="id + '-' + keyOf(pair)" :key="keyOf(pair)" type="checkbox"
                                :label="messages.t(responsibilityText[pair.responsibility])" :checked="draft.values[keyOf(pair)]"
                                :disabled="!editableChoices.includes(pair)" @update:checked="draft.values[keyOf(pair)] = $event" />
                        </div>
                    </details>
                </div>
            </PermissionActionChooser>
        </fieldset>
        <StatusNotice v-else-if="draft" kind="info" no-margin>{{ messages.t('permissions.eventAccess.noChoices') }}</StatusNotice>
        <section v-if="draft?.remote && command.uncertain.value" class="my-2">
            <h4>{{ context.messages.value.t('permissions.changeReview.current') }}</h4>
            <ul class="list-group list-group-flush">
                <li v-for="pair in observedChoices" :key="keyOf(pair)" class="list-group-item bg-transparent">
                    <strong>{{ actionLabel(pair.capability) }}</strong>
                    <small class="d-block text-body-secondary">{{ messages.t(responsibilityText[pair.responsibility]) }}</small>
                </li>
            </ul>
        </section>
        <StatusNotice v-if="draft?.overlappingChanges && !command.uncertain.value" kind="warning" no-margin>
            <p>{{ messages.t('permissions.eventAccess.changed') }}</p>
            <ActionButton variant="outline-light" :disabled="blocked" @click="draft.review()">{{ labels.review }}</ActionButton>
        </StatusNotice>
        <PermissionAssociationReview v-if="reviewed || remedies?.busy" ref="remedies" :report="reviewed" :presentation="presentation"
            :current-resource="resource" :effective-labels="labels.effective" :responsibility-labels="labels.responsibilities"
            :blocked="blocked" :refresh="review">
            <SettingsFooterActions :target="footerTarget" :locked="navigationLocked">
                <ActionButton variant="outline-light" :disabled="blocked" @click="backToChanges">{{ messages.t('permissions.accessEditor.backToChanges') }}</ActionButton>
                <ActionButton :disabled="!canReview" @click="save">{{ labels.save }}</ActionButton>
            </SettingsFooterActions>
        </PermissionAssociationReview>
        <SettingsFooterActions v-else-if="editableChoices.length && !command.uncertain.value" :target="footerTarget" :locked="navigationLocked">
            <ActionButton :disabled="!canReview" @click="review">{{ labels.review }}</ActionButton>
        </SettingsFooterActions>
    </section>
</template>
