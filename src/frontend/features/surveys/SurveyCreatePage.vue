<script setup lang="ts">

/**
 * Owns Survey root creation and Duplicate as an admitted standalone draft of title, description, recurring rows and optional exact image File.
 * The common entry owner fences source reads, while feature initialization copies saved values once
 * and keeps stable local row keys through focused edits/background reads. Standalone submission
 * admission is checked separately from permission to read a duplicate source. The shared creation
 * owner collects this live draft once after current admission, classifies unknown delivery and
 * retains only a confirmed destination for navigation recovery. No registrations, votes or shared
 * result rows are copied, and cancelled departures retain the complete local form/chooser.
 */



import {uuidKey} from '../../../common/lib/uuid';
import type {SurveyCreateInputContract, SurveyCreatedContract} from '../../../types/shared/ApiSchemas';
import type {SurveyCreationRow} from '../../../types/browser/FrontendSurveyTypes';
import type {SurveysCreation as Creation} from '../../../types/browser/FrontendComponentTypes';

import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import {computed, reactive, ref, watch} from 'vue';
import {useRoute} from 'vue-router';
import {useFrontend} from '../../app/context';
import {surveyKeys} from '../../app/queries/queryKeys';
import {useCreationCommand} from '../../composables/entity/creation';
import {usePageEntry} from '../../composables/navigation/pageEntry';
import {usePageTitle} from '../../composables/navigation/pageTitle';
import {useReadRetryAt} from '../../composables/commands/feedback';
import {useSurveysApi} from './api';
import CombinationFields from './combinations/CombinationFields.vue';
import ActionButton from '../../components/feedback/ActionButton.vue';
import CommandFeedback from '../../components/feedback/CommandFeedback.vue';
import LoadingSkeleton from '../../components/feedback/LoadingSkeleton.vue';
import PageMessage from '../../components/feedback/PageMessage.vue';
import CreationAdmissionNotices from '../../components/feedback/CreationAdmissionNotices.vue';
import FormField from '../../components/forms/FormField.vue';
import FileField from '../../components/forms/FileField.vue';

// Survey creation is standalone: its feature draft contains recurring choices,
// title, description and bytes. The shared owner handles command admission,
// uncertainty, dirty departure and confirmed navigation for this distinct form.
const context = useFrontend();
const {messages} = context;
const api = useSurveysApi(context);
const route = useRoute();
const sourceId = computed(() => typeof route.params.surveyId === 'string' ? uuidKey(route.params.surveyId) : null);
const fields = reactive({title: '', description: ''});
const rows = ref<SurveyCreationRow[]>([]);
let rowKey = 0;
const baseline = ref<string | null>(null);
const image = ref<File | null>(null);
const entry = usePageEntry<Creation>({
    key: computed(() => sourceId.value ? surveyKeys.duplicate(context.session.value?.context, sourceId.value)
        : surveyKeys.creation(context.session.value?.context)),
    initial: initialCreation(), read: readCreation,
});
const admitted = computed(() => entry.outcome.value?.kind === 'render' && !!entry.data.value?.context);
const retryAt = useReadRetryAt(() => entry.error.value, entry.retryAvailable);
const submission = useCreationCommand<SurveyCreatedContract>({
    dirty: () => !!image.value || baseline.value !== null && snapshot() !== baseline.value,
    eligible: () => admitted.value && baseline.value !== null,
    readEntry: readSubmissionEntry, navigateEntry: entry.navigate,

    /**
     * Select the ordinary Survey detail URL from an already confirmed creation result's returned ID.
     * The shared confirmed-navigation owner supplies scope/origin and safe delivery/recovery.
     * This pure selector creates no Survey, copies no ballot and cannot treat a drafted or source
     * ID as proof that a new command saved.
     */
    destination: result => '/survey/' + result.id,
    success: 'survey.created', unknownMessage: 'survey.leaveUnknown',
});
const {command, blocked, createAction, submissionAdmissionError, submissionAdmittedAt,
    submissionRetryAt, submissionRetryAction, retrySubmissionAdmission} = submission;
watch([sourceId, context.epoch], resetCreation, {flush: 'sync'});
watch([entry.data, sourceId], receiveCreation, {immediate: true});
usePageTitle(() => messages.value.t('survey.createDocumentTitle'), true);

/**
 * Evaluate bootstrap admission/duplicate seed only for the current original document's eligible initial data.
 * Prefer actual duplicate saved values with local source identity, otherwise supplied create context
 * or an existing nonrender entry envelope. Return undefined after initial-document eligibility
 * retires, so later warm sources cannot revive old context, values or identity admission.
 */
function initialCreation(): Creation | undefined {
    const initial = context.initialDocumentFor(route.fullPath);
    if (!initial) return;
    if (initial.surveyDuplicate) return {entry: initial.pageEntry ?? {kind: 'render'}, context: {},
        values: initial.surveyDuplicate, sourceId: sourceId.value};
    if (initial.surveyCreateContext) return {entry: initial.pageEntry ?? {kind: 'render'}, context: initial.surveyCreateContext};
    return initial.pageEntry ? {entry: initial.pageEntry, context: null} : undefined;
}

/**
 * Read the actual current create-entry decision or copied Survey source using the captured scope and AbortSignal.
 * Without source use the standalone create-entry operation and current return URL; with source
 * read only authorized duplicate values and wrap that read as render context. Neither read
 * persists a Survey, and permission to duplicate-read does not replace separate submission admission.
 */
async function readCreation(scope: FrontendRequestScope, signal: AbortSignal): Promise<Creation> {
    const source = sourceId.value;
    if (!source) return api.createEntry(scope, signal, route.fullPath);
    const values = await api.duplicate(source, scope, signal);
    return {entry: {kind: 'render'}, context: {}, values, sourceId: source};
}

/**
 * Initialize local fields/recurring rows once from an admitted matching source while no baseline exists.
 * Copy saved title/description and actual recurring pairs, or start one MON/first-week row when
 * none were supplied; assign monotonic local DOM keys and record the logical snapshot.
 * Later background reads leave the focused independent draft and exact image File untouched.
 */
function receiveCreation(): void {
    if (baseline.value !== null || !admitted.value || (entry.data.value?.sourceId ?? null) !== sourceId.value) return;
    const copy = entry.data.value?.values;
    fields.title = copy?.title ?? '';

    // The approved Vue-only duplicate correction seeds the actual saved values.
    // Later refreshes never replace these admitted, independently editable rows.
    fields.description = copy?.description ?? '';
    rows.value = copy?.combinations.length ? copy.combinations.map(item => ({key: rowKey++, weekday: item.weekday, nthWeek: item.nthWeek}))
        : [{key: rowKey++, weekday: 'MON', nthWeek: '1'}];
    baseline.value = snapshot();
}

/**
 * Serialize title/description and recurring pair values in current row order for dirty comparison.
 * Exclude stable DOM keys because they identify controls rather than submitted form values.
 * The same logical fields are later collected for creation, so adding/removing an untouched row
 * can return to the original draft without treating key allocation as a user edit.
 */
function snapshot(): string {

    // Serialize the same recurring fields collected for creation. Adding then
    // removing an untouched row therefore returns to the original clean draft.
    const combinations = rows.value.map(({weekday, nthWeek}) => ({weekday, nthWeek}));
    return JSON.stringify({fields, combinations});
}

/**
 * Release the old creation state after a committed source-ID or actor-epoch change.
 * Reset the shared creation presentation, baseline, exact image File, fields and local rows.
 * Failed/cancelled route delivery does not reach this watcher and must preserve the complete
 * visible draft; this reset itself dispatches no creation or admission read.
 */
function resetCreation(): void {
    submission.reset();
    baseline.value = null;
    image.value = null;
    fields.title = '';
    fields.description = '';
    rows.value = [];
}

/**
 * Append one new MON/first-week recurring draft row with a stable monotonic local key when creation is not blocked.
 * The template adds current read-admission disabling, while this operation preserves command/
 * preflight locks. Adding is local only, does not alter existing row keys/selections and leaves
 * structural/server validation for the eventual explicit creation operation.
 */
function addRow(): void { if (!blocked.value) rows.value.push({key: rowKey++, weekday: 'MON', nthWeek: '1'}); }

/**
 * Remove the supplied local row key only when creation is not blocked and at least one recurring row will remain.
 * Keep other rows' stable keys/focused controls unchanged and never mutate during preflight or
 * command delivery. This native minimum is a form affordance; generated/backend validation
 * remains authoritative for callers submitting outside these controls.
 */
function removeRow(key: number): void {

    // Never mutate rows while creation admission or delivery is in flight.
    if (!blocked.value && rows.value.length > 1) rows.value = rows.value.filter(row => row.key !== key);
}

/**
 * Read standalone Survey creation admission for the supplied captured scope and safe return destination.
 * Return only the generated entry outcome to the common preflight owner; do not use copied
 * source-read context as create authority. No draft is collected or Survey persisted by this
 * read, and scope/current-visit handling remains with the shared submission boundary.
 */
async function readSubmissionEntry(scope: FrontendRequestScope, returnTo: string) {
    return (await api.createEntry(scope, undefined, returnTo)).entry;
}

/**
 * Run deliberate form submission through the shared creation owner using this feature's collector.
 * The shared owner rechecks current admission before invoking collection once, preserves unknown
 * creation lock/review and hands off confirmed destination delivery. This event adapter neither
 * collects early nor adds a second command, field reset or automatic retry path.
 */
async function create(): Promise<void> { await submission.submit(collectCreation); }

/**
 * Capture current title/description, ordered recurring pairs and the exact selected image once after submission admission.
 * Exclude local DOM keys and return a scoped creation function without dispatching it yet.
 * Generated structural validation and existing controller normalization/business rules remain
 * authoritative, preserving the editable draft when rejected or when delivery is unknown.
 */
function collectCreation() {
    const input: SurveyCreateInputContract = {title: fields.title, description: fields.description,
        combinations: rows.value.map(({weekday, nthWeek}) => ({weekday, nthWeek}))};
    const selectedImage = image.value;

    /**
     * Create a Survey from this collector's captured wire input and exact optional image under the command-provided scope.
     * Return the actual API result/failure to shared one-shot command handling. The closure reads
     * no later mutable rows or chooser value, so pending input cannot silently alter the submitted
     * intent; confirmed navigation and unknown-result review retain their existing owners.
     */
    return function createSurvey(scope: FrontendRequestScope) { return api.createSurvey(input, selectedImage, scope); };
}
</script>

<template>
    <CommandFeedback :feedback="command.feedback" :part="command.uncertain.value ? 'uncertain' : 'error'"
        error-kind="danger" unknown-message="survey.creationUnknown" />
    <PageMessage v-if="entry.outcome.value?.kind === 'denied'" kind="error" :message="messages.t('common.notAllowed')"
        :renewal="entry.outcome.value" />
    <section v-else class="card bg-dark text-white mb-3">
        <h1 class="card-header text-center"><i class="bi bi-clipboard-plus-fill me-2" aria-hidden="true"></i>{{ messages.t('survey.create') }}</h1>
        <div class="card-body">
            <CreationAdmissionNotices
                :read="{error: entry.error.value, lastUpdatedAt: entry.admittedAt.value, retryAt,
                    action: entry.retryAction, stale: admitted}"
                :submission="{error: submissionAdmissionError, lastUpdatedAt: submissionAdmittedAt,
                    retryAt: submissionRetryAt, action: submissionRetryAction}"
                @retry-read="entry.retry" @retry-submission="retrySubmissionAdmission" />
            <LoadingSkeleton v-if="!admitted && baseline === null" v-bind="route.meta.loadingSkeleton" />

            <!-- Native uses the row gutters directly on its form. Each stable
                 row keeps its selections while add/remove changes neighboring rows. -->
            <form v-if="baseline !== null" id="surveyForm" class="row gy-4 justify-content-center" @submit.prevent="create">
                <FormField id="title" v-model="fields.title" name="title" class="col-md-12" :label="messages.t('survey.title')"
                    label-icon="bi-tag" required :disabled="blocked || !admitted"
                    :pending="createAction.pending.value" />
                <FormField id="description" v-model="fields.description" name="description" class="col-md-12"
                    :label="messages.t('survey.description')" label-icon="bi-pencil-square" label-class="" multiline :disabled="blocked || !admitted"
                    :pending="createAction.pending.value" />
                <FileField id="headerImg" name="headerImg" class="col-12" :label="messages.t('survey.headerOptional')"
                    label-icon="bi-card-image" :selected-file="image" :disabled="blocked || !admitted" hydration-draft @choose="image = $event" />
                <div class="col-12">
                    <span class="form-label mb-2 d-inline-block"><i class="bi bi-calendar4-week me-1" aria-hidden="true"></i>{{ messages.t('survey.selectCombinations') }}</span>
                    <div class="table-responsive">
                        <table class="table table-dark table-hover table-bordered align-middle">
                            <thead><tr><th class="text-center w-50">{{ messages.t('survey.weekdayLabel') }}</th><th class="text-center w-40">{{ messages.t('survey.weekOfMonth') }}</th><th class="text-center w-10">{{ messages.t('packing.action') }}</th></tr></thead>
                            <tbody id="combinationTable"><tr v-for="row in rows" :key="row.key" :id="'row-' + row.key">
                                <CombinationFields v-model:weekday="row.weekday" v-model:nth-week="row.nthWeek" :prefix="'combinations[' + row.key + ']'"
                                    creation :disabled="blocked || !admitted" />
                                <td class="text-center"><ActionButton variant="danger" class="btn-sm remove-combination-btn" :disabled="blocked || !admitted || rows.length <= 1" @click="removeRow(row.key)">{{ messages.t('survey.remove') }}</ActionButton></td>
                            </tr></tbody>
                        </table>
                    </div>
                </div>
                <div class="frontend-action-row justify-content-between">
                    <ActionButton id="addCombinationBtn" variant="outline-info" :disabled="blocked || !admitted" @click="addRow"><i class="bi bi-plus-circle me-1" aria-hidden="true"></i>{{ messages.t('survey.addCombination') }}</ActionButton>
                    <ActionButton type="submit" variant="success" :state="createAction"><i class="bi bi-check-lg me-1" aria-hidden="true"></i>{{ messages.t('survey.create') }}</ActionButton>
                </div>
            </form>
        </div>
    </section>
</template>
