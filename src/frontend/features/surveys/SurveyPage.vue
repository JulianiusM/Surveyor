<script setup lang="ts">

/**
 * Owns the admitted Survey detail journey: recurring columns, the active profile's ballot draft, named results and owner Settings.
 * Read through shared list delivery/recovery while keeping personal answer baselines and the separate
 * new-combination draft local. Background reads update untouched answers, add No defaults for new
 * columns and remove foreign/deleted columns without replacing genuine edits; withdrawn personal
 * source or denied access releases that private draft immediately. Ballot replacement and combination
 * creation share one command but distinct initiating controls. Settings denial preserves independent
 * participation, and unknown combination creation requires explicit current-collection review rather
 * than inferred row identity or an automatic repeat.
 */



import {uuidKey} from '../../../common/lib/uuid';
import type {SurveyViewContract} from '../../../types/shared/ApiSchemas';
import type {SurveyCombinationDraft, SurveyPendingAction} from '../../../types/browser/FrontendSurveyTypes';

import type {SurveyAnswer} from '../../../types/shared/SurveyTypes';
import type {FrontendRead} from '../../../types/browser/FrontendUiTypes';
import {computed, onBeforeUnmount, reactive, ref, watch} from 'vue';
import {useRoute} from 'vue-router';
import {useActionState, useFrontend} from '../../app/context';
import {evictQueryFamilies, observeQueryReads, retireQueryFamily} from '../../app/queries/queryCache';
import {overviewKeys, surveyKeys} from '../../app/queries/queryKeys';
import {useListCommands, useListDetail} from '../../composables/entity/listDetail';
import {usePageTitle} from '../../composables/navigation/pageTitle';
import {useSurveysApi} from './api';
import {combinationIdentity} from './presentation';
import EntityHeader from '../../components/entity/EntityHeader.vue';
import EntityDescription from '../../components/entity/EntityDescription.vue';
import ActionButton from '../../components/feedback/ActionButton.vue';
import CommandFeedback from '../../components/feedback/CommandFeedback.vue';
import StatusNotice from '../../components/feedback/StatusNotice.vue';
import EntityDetailReadState from '../../components/entity/EntityDetailReadState.vue';
import RefreshButton from '../../components/feedback/RefreshButton.vue';
import SurveyBallot from './voting/SurveyBallot.vue';
import SurveyResults from './voting/SurveyResults.vue';
import SurveyCombinationHeaders from './combinations/SurveyCombinationHeaders.vue';
import CombinationFields from './combinations/CombinationFields.vue';
import SurveySettings from './SurveySettings.vue';

const context = useFrontend();
const {messages} = context;
const route = useRoute();
const api = useSurveysApi(context);
const surveyId = computed(() => uuidKey(String(route.params.surveyId)));
const key = computed(() => surveyKeys.detail(context.session.value?.context, surveyId.value));
const editorOpen = ref(false);
const answers = reactive<Record<string, Exclude<SurveyAnswer, null>>>({});
const baseline = ref<Record<string, Exclude<SurveyAnswer, null>>>({});
const combination = reactive<SurveyCombinationDraft>({weekday: 'MON', nthWeek: '1'});

// Both forms share command protection, but only the deliberate initiating form
// owns its pending spinner and temporary focus.
const pendingControl = ref<SurveyPendingAction | null>(null);
const ballotDirty = computed(() => Object.keys(answers).some(id => answers[id] !== baseline.value[id]));
const combinationDirty = computed(() => combination.weekday !== 'MON' || combination.nthWeek !== '1');
const {list, data, denied, refresh: readFresh, isActive} = useListDetail({
    resourceId: surveyId, queryKey: key, resourceFamily: () => surveyKeys.resource(context.session.value?.context, surveyId.value),
    read: api.survey.bind(api), denied: revokeAccess,
});
const {command, blocked, readAction, retryAt, refresh, retireSettingsAccess, reviewUnknownCreation} = useListCommands({
    active: isActive, denied: () => denied.value, reading: () => list.isFetching.value,
    error: () => list.error.value, refresh: refreshBallot,
}, {dirty: () => ballotDirty.value || combinationDirty.value, unknownMessage: 'draft.leaveUnknown'});
const canSubmitBallot = computed(() => !!data.value?.capabilities?.submitBallot
    && data.value.ownAnswers !== undefined && data.value.profileName !== undefined);
const canAddCombination = computed(() => !!data.value?.capabilities?.addCombination);
const ballotAction = useActionState({eligible: () => canSubmitBallot.value,
    pending: () => command.pending.value && pendingControl.value === 'ballot', blocked: () => blocked.value});
const combinationAction = useActionState({eligible: () => canAddCombination.value,
    pending: () => command.pending.value && pendingControl.value === 'combination', blocked: () => blocked.value});
usePageTitle(() => messages.value.t('survey.documentTitle', {title: data.value?.title ?? messages.value.t('app.survey')}), true);
watch(data, value => receiveBallot(value), {immediate: true});
const stopReads = observeQueryReads<FrontendRead<SurveyViewContract>>(context.queryClient, () => key.value, result => {

    // Equal successful responses can refresh untouched personal values too.
    // Reads concurrent with a command cannot replace its confirmed baseline;
    // the command's causal follow-up below adopts only its own fresh response.
    if (isActive()) receiveBallot(result.data);
});
onBeforeUnmount(stopReads);
watch([surveyId, context.epoch], resetDrafts, {flush: 'sync'});

/**
 * Merge a supplied admitted Survey projection into personal answer state, optionally accepting the causal confirmed/recovery read.
 * Withdrawn ownAnswers/profileName clears personal values immediately, while omitted action metadata
 * alone does not. Ordinary reads during command/recovery cannot replace its baseline. For current
 * columns, default missing answers to No, update only untouched/new local values, remove deleted
 * columns and advance the saved personal baseline independently of retained deliberate selections.
 */
function receiveBallot(value: SurveyViewContract | null | undefined, confirmedRead = false): void {
    if (!value) return;

    // Personal source withdrawal releases those values, while action metadata
    // omission alone retains the current readable ballot and its local draft.
    if (value.ownAnswers === undefined || value.profileName === undefined) {
        for (const id of Object.keys(answers)) delete answers[id];
        baseline.value = {};
        return;
    }
    if (!confirmedRead && (command.pending.value || command.recovering.value)) return;

    // Compare each local answer against its previous admitted personal value,
    // then advance the baseline independently of any retained local edit.
    const current: Record<string, Exclude<SurveyAnswer, null>> = {};
    for (const item of value.combinations) {
        const remote = value.ownAnswers[item.id] ?? 'no';
        current[item.id] = remote;
        if (!(item.id in answers) || answers[item.id] === baseline.value[item.id]) answers[item.id] = remote;
    }
    for (const id of Object.keys(answers)) if (!(id in current)) delete answers[id];
    baseline.value = current;
}

/**
 * Release Survey-local editor, personal ballot and new-combination state after committed resource or actor-epoch change.
 * Acknowledge settled shared command state, clear answer baseline and restore MON/first-week defaults.
 * The departure owner has already guarded the actual transition; cancelled navigation does not
 * reach this watcher or discard the existing draft, and pending command settlement keeps its own lifetime.
 */
function resetDrafts(): void {

    // Scope change follows the root departure decision, so these personal
    // values cannot appear for a different survey or active profile.
    command.acknowledge();
    editorOpen.value = false;
    for (const id of Object.keys(answers)) delete answers[id];
    baseline.value = {};
    Object.assign(combination, {weekday: 'MON', nthWeek: '1'});
}

/**
 * Close private Settings and erase personal answers/baseline immediately after the shared detail owner validates denial.
 * Retire the actual Survey resource query family and evict actor Overview aliases asynchronously
 * through existing cache owners. Denial presentation stays with the read owner; no broader Profile
 * identity is inferred, and the independent new-combination selection is not represented as personal saved data.
 */
function revokeAccess(failure: Error): void {

    // Close private presentation before asynchronous cache retirement starts.
    editorOpen.value = false;
    for (const id of Object.keys(answers)) delete answers[id];
    baseline.value = {};
    const actor = context.session.value?.context;
    void retireQueryFamily(context.queryClient, surveyKeys.resource(actor, surveyId.value), failure);
    void evictQueryFamilies(context.queryClient, [overviewKeys.all(actor)]);
}

/**
 * Close the owner Settings presentation and retire only this Survey's selected editor query family.
 * Use the shared Settings-retirement owner to await cancellation then recheck actor/resource before
 * refreshing independently admitted detail. Losing owner capability alone does not revoke ballot
 * participation or named-results access, and no Settings mutation is repeated during recovery.
 */
async function settingsAccessLost(): Promise<void> {
    editorOpen.value = false;
    const actor = context.session.value?.context;
    await retireSettingsAccess({resourceId: surveyId.value, currentResource: () => surveyId.value,
        families: [surveyKeys.editors(actor, surveyId.value)]});
}

/**
 * Read a genuinely fresh current detail response through the shared list reader, then merge its admitted personal answers.
 * The reader fences visit/actor/cancellation; only an active nondenied completion may use the
 * confirmedRead path while command recovery is pending. Retained cache/placeholder state cannot
 * acknowledge unknown delivery or restore personal authority without that actual GET.
 */
async function refreshBallot(): Promise<void> {

    // readFresh enforces the current visit and actual network receipt before
    // this explicit path adopts radio values while command recovery is pending.
    await readFresh();
    if (isActive() && !denied.value) receiveBallot(data.value, true);
}

/**
 * Capture exactly the visible admitted combination IDs and current radio choices, defaulting absent choices to No.
 * Require actual ballot action/source admission and retain only that form's pending presentation.
 * Execute the legacy full personal-ballot replacement once; current mutation confirmation releases
 * its submitted local baseline before the causal saved read supplies shared results/authority.
 * Finally clear initiating presentation without replaying the write or discarding a newer actor's draft.
 */
async function submitBallot(): Promise<void> {
    if (!ballotAction.isAvailable() || !data.value) return;
    const submitted = Object.fromEntries(data.value.combinations.map(item => [item.id, answers[item.id] ?? 'no']));
    pendingControl.value = 'ballot';
    try {
        await command.run(async scope => {
            const result = await api.submitBallot(surveyId.value, {answers: submitted}, scope);

            // Mutation confirmation is sufficient to release local edits, but only
            // the fresh GET below supplies the next shared result/authority snapshot.
            if (isActive() && context.isCurrent(scope)) baseline.value = {...submitted};
            return result;
        }, true, false, {success: 'survey.ballotSaved'});
    } finally { pendingControl.value = null; }
}

/**
 * Create the captured recurring weekday/week choice once when the current capability/action permits it.
 * A matching admitted pair is a local informational no-op that preserves both drafts. Otherwise
 * copy both values before command dispatch, use explicit unknown-creation review and map the known
 * concurrent-duplicate rejection to informational wording. Reset only a truthy confirmed creation
 * to MON/first-week defaults; rejection/unknown delivery preserves selection and finally releases
 * only this form's pending presentation.
 */
async function addCombination(): Promise<void> {
    if (!combinationAction.isAvailable()) return;

    // An already displayed choice needs no write or recovery warning. Compare
    // both recurring fields against the admitted data, retaining the selection
    // and ballot while the shared notice owner presents this ordinary no-op.
    const identity = combinationIdentity(combination);
    if (data.value?.combinations.some(item => combinationIdentity(item) === identity)) {
        command.setInformation('survey.combinationAlreadyPresent');
        return;
    }

    // Capture both select values before sending. Only confirmed creation releases
    // them; rejected and unknown outcomes retain the visible combination draft.
    const submitted = {...combination};
    pendingControl.value = 'combination';
    try {
        const result = await command.run(scope => api.addCombination(surveyId.value, submitted, scope), true, true,
            {success: 'survey.combinationAdded', rejectionInformation: {SURVEY_COMBINATION_EXISTS: 'survey.combinationAlreadyPresent'}});
        if (result) Object.assign(combination, {weekday: 'MON', nthWeek: '1'});
    } finally { pendingControl.value = null; }
}
</script>

<template>
    <CommandFeedback :feedback="command.feedback" :disabled="command.pending.value || command.recovering.value"
        :creation-review="{required: command.reviewRequired.value, message: 'survey.reviewUnknownCombination', state: readAction}"
        @review-creation="reviewUnknownCreation('survey.confirmUnknownReviewed')" />
    <section class="card bg-dark text-white mb-3">
        <EntityHeader :resource-id="surveyId" :title="data?.title ?? messages.t('app.survey')" icon="bi-clipboard-check"
            :image-version="data?.headerVersion" :image-enabled="!!data && !denied" :image-query-key="key" :read-image="api.header.bind(api)"
            :settings-available="!!data?.capabilities?.manageSettings" :settings-disabled="blocked" @settings="editorOpen = true">
            <template #actions><RefreshButton :state="readAction" @refresh="refresh" /></template>
        </EntityHeader>
        <div class="card-body">
            <EntityDetailReadState :denied="denied" :error="list.error.value" :has-data="!!data" :pending="list.isPending.value" :refreshing="list.isFetching.value"
                :last-updated-at="data ? list.dataUpdatedAt.value : undefined" :retry-at="retryAt" :skeleton="route.meta.loadingSkeleton">
            </EntityDetailReadState>
            <template v-if="data">
                <StatusNotice v-if="data.archived" kind="info">{{ messages.t('packing.archived') }}</StatusNotice>

                <!-- Saved instructions use the same escaped multiline presentation as matching lists. -->
                <EntityDescription :description="data.description" />
                <div v-if="(data.ownAnswers === undefined || data.profileName === undefined) && data.responses === undefined" class="table-responsive">
                    <table class="table table-bordered table-dark"><thead><tr>
                        <SurveyCombinationHeaders :combinations="data.combinations" />
                    </tr></thead></table>
                </div>
                <SurveyBallot v-if="data.ownAnswers !== undefined && data.profileName !== undefined"
                    :combinations="data.combinations" :answers="answers" :profile-name="data.profileName" :can-submit="canSubmitBallot"
                    :disabled="!ballotAction.available.value" :action="ballotAction"
                    @answer="(id, answer) => answers[id] = answer" @submit="submitBallot" />
                <SurveyResults v-if="data.responses !== undefined" :combinations="data.combinations" :responses="data.responses" />
                <template v-if="canAddCombination || combinationDirty || combinationAction.pending.value">
                    <h2 class="text-center mt-5 mb-3"><i class="bi bi-calendar-plus-fill me-2" aria-hidden="true"></i>{{ messages.t('survey.addNewCombination') }}</h2>
                    <form id="survey-add-combination" class="row g-3 justify-content-center" @submit.prevent="addCombination">
                        <CombinationFields v-model:weekday="combination.weekday" v-model:nth-week="combination.nthWeek" prefix="survey-add" :disabled="!combinationAction.available.value" />
                        <div v-if="canAddCombination || combinationAction.pending.value" class="col-12 text-center d-grid mt-3">
                            <ActionButton type="submit" variant="outline-primary" :state="combinationAction"><i class="bi bi-plus-lg me-1" aria-hidden="true"></i>{{ messages.t('survey.add') }}</ActionButton>
                        </div>
                    </form>
                </template>
            </template>
        </div>
    </section>
    <SurveySettings v-if="editorOpen && !denied" :key="surveyId" :survey-id="surveyId" :survey-title="data?.title"
        @close="editorOpen = false" @saved="refresh" @access-lost="settingsAccessLost" />
</template>
