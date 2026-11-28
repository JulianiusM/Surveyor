<script setup lang="ts">

/**
 * Owns Activity's advanced recommendation workspace, local review and explicit generation/application workflow.
 * The page supplies its admitted plan/schedule, assignment-mode draft and disabled state; Query owns
 * saved workspace/job snapshots while local rows retain deliberate statuses and paired-operation choices.
 * Entry/Reload/explicit job completion use the existing maintenance command, whereas background refresh
 * and automatic deadline-job observation use pure reads. Generation is dispatched once and observed by
 * job identity without automatic replay. Warning previews are fenced separately from the frozen batch
 * and overlap digest reviewed for application. Access loss releases this private subtree/cache while
 * shared command receipts retain outcome/uncertainty lifetime. Server owners retain generation,
 * validation, comparison and actual assignment writes; local staging never applies assignments itself.
 */



import type {
    ActivityRecommendationApplicationContract,
    NormalizedActivityRecommendationApplyResultContract,
    ActivityWarningContract,
} from '../../../../types/shared/ApiSchemas';
import type {ActivityRecommendationsProps, ActivityRecommendationsEmits, ActivityRecommendationsJobIntervalQueryState, ActivityRecommendationWorkspace as Workspace, ActivityRecommendationPreview as Preview, ActivityRecommendationJob as Job, ActivityRecommendationDraftRow, ActivityRecommendationPairChoice, ActivityRecommendationReviewAction, ActivityRecommendationRow, ActivityRecommendationPendingAction, ActivityRecommendationStatus} from '../../../../types/browser/FrontendActivityTypes';

import type {FrontendQueryRefreshInterval, FrontendRequestScope} from '../../../../types/browser/FrontendUiTypes';
import {computed, onBeforeUnmount, ref, shallowRef, watch} from 'vue';
import {useQuery, type QueryFunctionContext} from '@tanstack/vue-query';
import {useActionState, useFrontend} from '../../../app/context';
import {activityKeys} from '../../../app/queries/queryKeys';
import {refetchFreshQuery, useQueryAdmission} from '../../../app/queries/queryCache';
import {isReadDenial} from '../../../app/transport/transport';
import {ApiFailure} from '../../../app/transport/errors';
import {ObsoleteRequestError} from '../../../app/transport/errors';
import {useCommand} from '../../../composables/commands/command';
import {useReadRetry} from '../../../composables/commands/feedback';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import AppDialog from '../../../components/navigation/AppDialog.vue';
import FormField from '../../../components/forms/FormField.vue';
import CommandFeedback from '../../../components/feedback/CommandFeedback.vue';
import StatusNotice from '../../../components/feedback/StatusNotice.vue';
import ActivityRecommendationSchedule from './ActivityRecommendationSchedule.vue';
import ActivityRecommendationEditor from './ActivityRecommendationEditor.vue';
import ActivityWarnings from '../schedule/ActivityWarnings.vue';
import {
    pairRecommendationRows, reconcileRecommendationRows, recommendationIdentity, recommendationPartners,
    recommendationRelationship, recommendationReview, revalidateRecommendationGroups,
} from './recommendationDraft';
import {activityParticipantName} from '../presentation';
import {useActivityApi} from '../api';

// Server snapshots live in Query; the local review owns independent values and
// its saved baseline. Maintenance is a single-attempt entry command, never a
// query function or background refetch. Explicit generation completion retains
// its entry trigger; automatic job completion reads only a pure snapshot.
const props = defineProps<ActivityRecommendationsProps>();
const emit = defineEmits<ActivityRecommendationsEmits>();
const context = useFrontend();
const {messages} = context;
const api = useActivityApi(context);
const key = computed(() => activityKeys.recommendations(context.session.value?.context, props.planId));
const loaded = ref(false);
const revoked = ref(false);
const rows = ref<ActivityRecommendationDraftRow[]>([]);
const baseline = ref('');
const warnings = shallowRef<Preview['warnings']>([]);
const previewFailed = ref(false);
const previewing = ref(false);

// Only the deliberate initiating action owns transient button focus. Its handler
// spans preview/command handoffs; background entry/job maintenance has no claim.
const pendingControl = ref<ActivityRecommendationPendingAction | null>(null);
const frozen = shallowRef<ActivityRecommendationApplicationContract | null>(null);
const confirmation = ref(false);
const manualSlot = ref<string | null>(null);
const pairChoice = shallowRef<ActivityRecommendationPairChoice | null>(null);
const pairSelection = ref('');
const pairStale = ref(false);
const jobId = ref<string | null>(null);
const jobStartedAt = ref(0);
const jobTimedOut = ref(false);
const jobTerminal = shallowRef<Job | null>(null);
const remoteChanged = ref(false);
const result = shallowRef<NormalizedActivityRecommendationApplyResultContract | null>(null);
const dirty = computed(() => JSON.stringify(recommendationReview(rows.value)) !== baseline.value && loaded.value);
let active = true;
let sequence = 0;
let rowSequence = 0;
let entered = false;
let previewAbort: AbortController | undefined;
const completed = new Set<string>();
const explicitlyDispatched = new Set<string>();
onBeforeUnmount(() => { active = false; sequence++; previewAbort?.abort(); });
const admission = useQueryAdmission(context, key, computed(() => loaded.value && !revoked.value));
const snapshot = useQuery({queryKey: key, ...admission, queryFn: readSnapshot, staleTime: Infinity});
const workspace = computed(() => revoked.value ? undefined : snapshot.data.value);
const reviewQualified = computed(() => workspace.value?.completeReview === true);
const command = useCommand(refreshSnapshot, true, {dirty: () => dirty.value,
    busy: () => previewing.value || confirmation.value, unknownMessage: 'draft.leaveUnknown'});
const reviewBlocked = computed(() => !!props.disabled || !reviewQualified.value
    || command.action.disabled.value || previewing.value || confirmation.value);
const blocked = computed(() => reviewBlocked.value || pairChoice.value !== null);
const pairOptions = computed(currentPairOptions);

// The admitted requirement form supplies its live mode, using the local
// Auto control. The server still decides generation from persisted settings.
const assignmentMode = computed(() => props.assignmentMode ?? props.view.assignmentMode);
const retryRead = useReadRetry(() => snapshot.error.value);
const jobKey = computed(() => activityKeys.recommendationJob(context.session.value?.context, props.planId, jobId.value ?? ''));
const jobAdmission = useQueryAdmission(context, jobKey, computed(() => !!jobId.value && !revoked.value && !jobTimedOut.value));
const job = useQuery({queryKey: jobKey, ...jobAdmission, queryFn: readJob, refetchInterval: jobInterval,
    refetchIntervalInBackground: false, retry: false});
const retryJob = useReadRetry(() => job.error.value);
const running = computed(() => !!jobId.value && !jobTimedOut.value && !job.error.value
    && (!job.data.value || isRunning(job.data.value)));
const generationBlocked = computed(() => blocked.value || running.value || assignmentMode.value === 'FREE' || props.view.window?.oversized === true);
const counts = computed(() => ({PENDING: rows.value.filter(row => row.value.status === 'PENDING').length,
    APPROVED: rows.value.filter(row => row.value.status === 'APPROVED').length,
    REJECTED: rows.value.filter(row => row.value.status === 'REJECTED').length}));
const statuses = ['PENDING', 'APPROVED', 'REJECTED'] as const;
const snapshotAction = useActionState({eligible: () => retryRead.value && !revoked.value,
    pending: () => snapshot.isFetching.value || command.recovering.value, blocked: () => command.recoveryAction.disabled.value});
const jobAction = useActionState({eligible: () => retryJob.value && !revoked.value,
    pending: () => job.isFetching.value});
const previewAction = useActionState({eligible: () => !blocked.value});

/**
 * Read the current plan's pure authorized recommendation projection for Query using its abort signal.
 * Capture actor scope and plan ID before dispatch; reject delivery after unmount, cancellation,
 * actor replacement or plan change. This query function performs no entry maintenance,
 * calculation dispatch or inference about an earlier command's missing receipt.
 */
async function readSnapshot({signal}: QueryFunctionContext): Promise<Workspace> {
    const scope = context.capture();
    const planId = props.planId;
    const value = await api.recommendations(planId, scope, signal);
    if (!active || signal.aborted || !context.isCurrent(scope) || planId !== props.planId) throw new ObsoleteRequestError();
    return value;
}

/**
 * Require a newly dispatched authorized workspace GET for deliberate command recovery or saved refresh.
 * Use the shared fresh-query owner so cache-only/cancelled delivery cannot satisfy recovery,
 * including structurally shared identical responses. Current mount/access/read admission
 * remains mandatory; this refresh neither discards local rows nor replays a command.
 */
async function refreshSnapshot(): Promise<void> {

    // The shared helper rejects canceled/cache-only delivery as fresh authority.
    await refetchFreshQuery<Workspace>(context.queryClient, key.value, () => snapshot.refetch({throwOnError: true}),
        () => active && !revoked.value && context.mayRead());
}

/**
 * Reconcile the supplied admitted saved workspace into this current mounted review.
 * Revalidate operation groups and observe any returned automatic job. Unless replace was
 * explicitly requested, dirty rows retain their choices and compare remote intent to the
 * original baseline; clean/replaced rows are cloned and reconciled with stable render keys.
 * Warnings and clean baseline advance without mutating Query's saved row objects.
 */
function receive(value: Workspace, replace = false): void {
    if (!active || revoked.value) return;

    // Saved legs may retire while intentional status edits remain local. Their
    // former partner must never attach itself to a different reverse operation.
    revalidateRecommendationGroups(rows.value, value.recommendations);

    // Entry may return an already queued deadline job. Observe its
    // identity without another dispatch or changing maintenance triggers.
    if (value.autoGenerationJob) observeJob(value.autoGenerationJob);
    if (dirty.value && !replace) {

        // Compare saved intent with the draft's original baseline. An unchanged
        // recovery read is not a remote conflict and never replaces local choices.
        const savedReview = recommendationReview(value.recommendations.map(value => ({key: '', value})));
        remoteChanged.value = JSON.stringify(savedReview) !== baseline.value;

        // Changed assignment/context inputs can change local warnings even when
        // saved review rows are equal. A frozen confirmation keeps its own digest.
        if (!confirmation.value && !previewing.value && !command.pending.value && context.mayRead()) void updateWarnings();
        return;
    }

    // Clone mutable review rows out of Query. Their status belongs to the draft;
    // the authorized server snapshot remains unchanged for other observers.
    rows.value = reconcileRecommendationRows(value.recommendations, rows.value, nextRecommendationKey);
    baseline.value = JSON.stringify(recommendationReview(rows.value));
    warnings.value = value.warnings;
    previewFailed.value = false;
    remoteChanged.value = false;
}

/**
 * Publish a known maintenance receipt for this active, still-admitted workspace.
 * Dismiss only generic notice presentation, receive the saved data with optional explicit
 * replacement and publish it under the current Query key before marking entry loaded.
 * This quiet load does not acknowledge uncertainty or claim a user edit was saved.
 */
function publishWorkspace(value: Workspace, replace = false): void {
    if (!active || revoked.value) return;

    // A successful workspace load is quiet. Retain command uncertainty
    // and errors, while removing only this confirmed load's generic success.
    command.feedback.dismissNotice();
    receive(value, replace);
    context.queryClient.setQueryData(key.value, value);
    loaded.value = true;
}
watch(snapshot.data, value => { if (value) receive(value); });
watch(() => props.view, () => {

    // Slots, assignments and Event context are inputs to the advanced snapshot.
    // Refresh only its pure projection; dirty rows survive the new remote data.
    if (loaded.value && !revoked.value) void context.queryClient.invalidateQueries({queryKey: key.value, exact: true});
});
watch([snapshot.error, () => job.error.value], ([snapshotFailure, jobFailure]) => {

    // An unavailable observed job does not revoke the independently admitted
    // workspace. Authentication/permission loss still retires its private data.
    const jobDenied = isReadDenial(jobFailure) && !(jobFailure instanceof ApiFailure && jobFailure.status === 404);
    if (!isReadDenial(snapshotFailure) && !jobDenied) return;
    retireAdvancedAccess();
}, {flush: 'sync'});

/**
 * Retire this advanced subtree once when current read/command denial establishes lost access.
 * Release private rows, warnings, modals, job/result state and preview read; cancel/remove
 * its Query family and notify the page. Independently admitted schedule/participants remain
 * with the parent, while pending/unknown command receipts retain their shared outcome lifetime.
 */
function retireAdvancedAccess(): void {
    if (revoked.value) return;

    // The independently admitted schedule/participant projection remains owned
    // by the parent. This subtree releases every advanced draft and modal.
    revoked.value = true;
    rows.value = [];
    baseline.value = JSON.stringify([]);
    loaded.value = false;
    warnings.value = [];
    frozen.value = null;
    confirmation.value = false;
    manualSlot.value = null;
    cancelPairChoice();
    jobId.value = null;
    jobTerminal.value = null;
    result.value = null;
    previewAbort?.abort();

    // Job observations are children of the same recommendation query family;
    // cancellation and removal release their private cached projections too.
    void context.queryClient.cancelQueries({queryKey: key.value});
    context.queryClient.removeQueries({queryKey: key.value});
    emit('denied');
}

/**
 * Await the supplied advanced operation promise and preserve its result or original rejection.
 * On a validated read denial, retire advanced access only while its captured request scope
 * is still current and mounted. A late former actor cannot retire a replacement view;
 * this wrapper retries no operation and leaves failure presentation with the shared command owner.
 */
async function advancedCommand<T>(operation: Promise<T>, scope: FrontendRequestScope): Promise<T> {
    try {
        return await operation;
    } catch (failure) {

        // A late former actor's rejection cannot retire another actor's view.
        // The operation's validated denial, rather than localized feedback text,
        // establishes loss of this workspace's current access.
        if (active && context.isCurrent(scope) && isReadDenial(failure)) retireAdvancedAccess();
        throw failure;
    }
}

/**
 * Enter the advanced workspace once when hydration/read and command action admission permit it.
 * Latch the entry trigger before one maintenance dispatch and quietly publish a confirmed
 * receipt with explicit initial replacement. A missing/failed receipt does not reset the
 * latch or automatically replay entry; recovery remains a deliberate saved-read action.
 */
async function enterWorkspace(): Promise<void> {
    if (!active || entered || !context.mayRead() || !command.action.isAvailable()) return;
    entered = true;

    // Successful workspace loading is quiet. The shared notification host must
    // not announce a saved change when this entry only prepares the workspace.
    const value = await command.run(scope => advancedCommand(api.recommendationWorkspace(props.planId, scope), scope),
        false, true, {success: null});
    if (value) publishWorkspace(value, true);
}
watch(() => context.hydrated.value && context.mayRead(), ready => { if (ready) void enterWorkspace(); }, {immediate: true});

/**
 * Deliberately repeat workspace maintenance only after action admission and any dirty-discard confirmation.
 * Keep the initiating Reload focus marker through dispatch/publication and release it in
 * finally. Confirmed maintenance explicitly replaces local rows; cancelled discard, failure
 * or uncertainty retains the existing review and shared command receipt.
 */
async function reload(): Promise<void> {
    if (blocked.value || dirty.value && !window.confirm(messages.value.t('draft.discard'))) return;

    // Feature-specific maintenance starts only after accepted discard. Its
    // initiating Reload stays distinct from automatic entry/job maintenance.
    pendingControl.value = 'reload';
    try {
        const value = await command.run(scope => advancedCommand(api.recommendationWorkspace(props.planId, scope), scope),
            false, true, {success: null});
        if (value) publishWorkspace(value, true);
    } finally { pendingControl.value = null; }
}

/**
 * Observe the supplied retained generation job under its actual ID without issuing generation again.
 * An unchanged ID is ignored unless restart was explicitly requested by a deliberate dispatch;
 * otherwise reset its observation clock/timeout, retain a terminal result when appropriate
 * and seed the exact job Query key. This changes observation state, not saved recommendations.
 */
function observeJob(value: Job, restart = false): void {
    if (jobId.value === value.id && !restart) return;

    // A dispatch receipt chooses one observer key. A deliberate coalesced
    // dispatch may restart observation after an earlier unavailable GET.
    jobId.value = value.id;
    jobStartedAt.value = Date.now();
    jobTimedOut.value = false;
    jobTerminal.value = isRunning(value) ? null : value;
    context.queryClient.setQueryData(activityKeys.recommendationJob(context.session.value?.context, props.planId, value.id), value);
}

/**
 * Classify the supplied saved job as actively queued or running from its actual status.
 * Terminal statuses return false and are handled separately by completion presentation.
 * This predicate neither proves command failure nor stops a backend worker, and observing
 * a nonrunning job is not authority to dispatch generation again.
 */
function isRunning(value: Job): boolean { return value.status === 'QUEUED' || value.status === 'RUNNING'; }

/**
 * Choose the next status-observation interval from this job's current query and mounted/read/visibility state.
 * Stop polling on missing identity, error, prior timeout or elapsed ten-minute observation;
 * otherwise poll absent/queued/running data at500milliseconds and stop for terminal data.
 * The window limits client observation only, never cancels a backend job or retries generation.
 */
function jobInterval(query: ActivityRecommendationsJobIntervalQueryState): FrontendQueryRefreshInterval {

    // Use bounded ten-minute observation while honoring admission,
    // background visibility and any server read cooldown in shared transport.
    if (!jobId.value || !active || !context.mayRead() || !context.visible.value || query.state.error || jobTimedOut.value) return false;
    if (Date.now() - jobStartedAt.value >= 600_000) { jobTimedOut.value = true; return false; }
    return !query.state.data || isRunning(query.state.data) ? 500 : false;
}

/**
 * Read the currently observed job using Query's signal and a captured current request scope.
 * Retain its ID before dispatch and reject delivery after unmount, abort, actor change or
 * replacement by another observed job. This status GET creates no job and cannot infer
 * that a lost generation response means the original calculation never started.
 */
async function readJob({signal}: QueryFunctionContext): Promise<Job> {

    // Capture the observation identity before HTTP; Query cancellation alone
    // cannot establish that a response belongs to the current mounted job.
    const id = jobId.value!;
    const scope = context.capture();
    const value = await api.recommendationJob(props.planId, id, scope, signal);
    if (!active || signal.aborted || !context.isCurrent(scope) || id !== jobId.value) throw new ObsoleteRequestError();
    return value;
}

/**
 * Handle each known terminal job ID once when no pending/unknown command prevents completion work.
 * Retain its terminal presentation, then for successful current work distinguish automatic
 * observation's pure refresh from explicit dispatch's maintenance call. Dirty choices remain
 * independent unless explicitly replaced; failed pure reads stay with Query rather than
 * triggering another calculation or discarding the local review.
 */
async function finishObservedJob(): Promise<void> {
    const value = job.data.value;
    if (!value || isRunning(value) || completed.has(value.id) || command.pending.value || command.uncertain.value) return;
    completed.add(value.id);
    jobTerminal.value = value;
    if (value.status !== 'COMPLETE' || !active || revoked.value) return;

    // Preserve edits made while generation ran; a late response is not consent
    // to discard them. An explicit Reload can adopt the new saved proposals.
    if (!explicitlyDispatched.has(value.id)) {
        try {

            // Observing automatic work must never enqueue another calculation.
            // Query owns a failed result read and its deliberate retry control.
            await refreshSnapshot();
        } catch {

            // Retain the terminal job and draft; the snapshot presents its error.
        }
        return;
    }
    const refreshed = await command.run(scope => advancedCommand(api.recommendationWorkspace(props.planId, scope), scope),
        false, true, {success: null});
    if (refreshed) publishWorkspace(refreshed);
}
watch([job.data, command.pending, command.uncertain], finishObservedJob);

/**
 * Dispatch generation once after current generation admission and deliberate dirty-discard confirmation.
 * A confirmed active receipt advances the local clean comparison point, records explicit
 * dispatch identity and restarts only that job's observation. Release the initiating button
 * marker in finally; later edits survive completion and unknown dispatch is never replayed automatically.
 */
async function generate(): Promise<void> {
    if (generationBlocked.value) return;
    if (dirty.value && !window.confirm(messages.value.t('draft.discard'))) return;
    pendingControl.value = 'generate';
    try {
        const value = await command.run(scope => advancedCommand(api.generateRecommendations(props.planId, scope), scope), false, true);
        if (value && active) {

            // Confirmed dispatch consumes the deliberate discard decision. Edits
            // made after this baseline still survive the eventual job completion.
            baseline.value = JSON.stringify(recommendationReview(rows.value));
            explicitlyDispatched.add(value.job.id);
            observeJob(value.job, true);
        }
    } finally { pendingControl.value = null; }
}

/**
 * Preview the current serialized review plus supplied additional manual rows under captured request scope.
 * Use the shared advanced operation wrapper so current denials retire private access.
 * This helper returns the server preview without publishing it; its chooser caller owns
 * local generation fencing, and no recommendation or assignment write is performed.
 */
async function previewRows(additional: ActivityRecommendationRow[] = []): Promise<Preview> {
    const scope = context.capture();
    const all = [...rows.value, ...additional.map(value => ({key: '', value}))];
    return advancedCommand(api.previewRecommendations(props.planId, recommendationReview(all), scope), scope);
}

/**
 * Refresh local warning presentation for one exact serialized review, request generation and actor.
 * Abort an older warning read, capture body/scope and adopt success only while the body
 * and generation still match. Current failures expose retry guidance without replacing rows;
 * this read supplies no saved baseline and cannot authorize a different final apply batch.
 */
async function updateWarnings(): Promise<void> {
    if (!active || revoked.value) return;
    const request = ++sequence;
    previewAbort?.abort();
    previewAbort = new AbortController();
    const scope = context.capture();
    const body = recommendationReview(rows.value);
    const serialized = JSON.stringify(body);
    try {

        // Cancellation and generation checks protect this read; the exact same
        // feature serializer is used by the final save preview below.
        const preview = await advancedCommand(api.previewRecommendations(props.planId, body, scope, previewAbort.signal), scope);
        if (active && request === sequence && context.isCurrent(scope) && serialized === JSON.stringify(recommendationReview(rows.value))) {
            warnings.value = preview.warnings;
            previewFailed.value = false;
        }
    } catch {
        if (active && !revoked.value && request === sequence && context.isCurrent(scope)) previewFailed.value = true;
    }
}

/**
 * Request the supplied local row's desired review status through the shared relationship-action resolver.
 * That resolver checks current row identity and saved-operation lifetime, then applies a
 * known pair atomically or opens explicit counterpart choice. This entry point writes no
 * saved recommendation and never guesses a swap from the first reverse endpoint.
 */
function changeStatus(row: ActivityRecommendationDraftRow, status: ActivityRecommendationStatus): void {
    requestReviewAction(row, {kind: 'status', status});
}

/**
 * Request local cancellation only for a supplied manual recommendation row.
 * Use the same relationship-action resolver as status changes so a known reciprocal leg
 * is handled together and ambiguous saved relationships require review. Automatic rows
 * are retained, and this local removal sends no saved assignment or recommendation delete.
 */
function remove(row: ActivityRecommendationDraftRow): void {
    if (row.value.manual) requestReviewAction(row, {kind: 'remove'});
}

/**
 * Allocate a monotonic string key for this mounted workspace's newly reconciled/staged render row.
 * The key keeps local DOM identity independent of saved operation identity and grouping.
 * It is not a database ID, comparison token or permission, and allocation itself changes
 * no recommendation values or persisted assignments.
 */
function nextRecommendationKey(): string { return String(++rowSequence); }

/**
 * Determine whether the supplied row is newly local or still represented by the current admitted saved workspace.
 * Saved rows must retain matching shared operation identity; newly staged rows have no saved
 * identity to retire yet. This predicate protects review lifetime but does not grant
 * application authority or compare a historical revision counter.
 */
function currentSavedOperation(row: ActivityRecommendationDraftRow): boolean {
    return !row.value.id || !!workspace.value?.recommendations.some(value => recommendationIdentity(value) === recommendationIdentity(row.value));
}

/**
 * Capture the supplied row's operation identity/local status and corresponding current saved identity/status.
 * Serialize absent saved operations explicitly while local unsaved rows retain a local marker.
 * This evidence distinguishes changed or retired legs during counterpart review without
 * binding names or locale; it is local chooser evidence, not a server comparison token.
 */
function pairVersion(row: ActivityRecommendationDraftRow): string {

    // Retain local review status and fresh saved status as separate evidence;
    // either can change while the operation's stable identity remains equal.
    const saved = row.value.id ? workspace.value?.recommendations.find(value => value.id === row.value.id) : undefined;
    return JSON.stringify([recommendationIdentity(row.value), row.value.status,
    row.value.id ? saved ? [recommendationIdentity(saved), saved.status] : null : 'local']);
}

/**
 * Resolve this chooser's still-valid opposite-move candidates from current rows and captured context.
 * Require the initiating row's saved lifetime/version, an actually ambiguous shared relationship
 * and each candidate's captured identity/version. Invalid choices disappear without replacing
 * dirty review values; known pairs/independent moves cannot be borrowed as another counterpart.
 */
function currentPairOptions(): ActivityRecommendationDraftRow[] {
    const choice = pairChoice.value;
    if (!choice || !context.isCurrent(choice.scope)) return [];
    const row = rows.value.find(value => recommendationIdentity(value.value) === choice.rowIdentity);
    if (!row || !currentSavedOperation(row) || pairVersion(row) !== choice.rowVersion) return [];

    // Only the relationship owner selects eligible opposite moves. A known
    // local pair or explicit single move cannot be borrowed by this chooser.
    const relationship = recommendationRelationship(rows.value, row);
    if (relationship.kind !== 'ambiguous') return [];
    const candidates: ActivityRecommendationDraftRow[] = [];
    for (const candidate of relationship.candidates) {
        const captured = choice.candidates.find(value => value.identity === recommendationIdentity(candidate.value));
        if (captured && currentSavedOperation(candidate) && captured.version === pairVersion(candidate)) candidates.push(candidate);
    }
    return candidates;
}

/**
 * Admit the supplied row/action against the current mounted unblocked local review and saved operation lifetime.
 * Reject retired partners, capture ambiguous candidates with actor/version evidence or preserve
 * an established explicit pair before applying the action. No status/removal occurs until
 * relationship resolution is known, and no server write is dispatched by this resolver.
 */
function requestReviewAction(row: ActivityRecommendationDraftRow, action: ActivityRecommendationReviewAction): void {
    if (!active || blocked.value || !rows.value.includes(row)) return;
    const relationship = recommendationRelationship(rows.value, row);

    // Dirty snapshots retain values for review, but cannot revive retired saved
    // operations or apply a paired action to a replaced leg.
    if (!relationship.partners.every(currentSavedOperation)) {
        command.setError('activity.recommendations.pairStale');
        return;
    }
    if (relationship.kind === 'ambiguous') {
        pairSelection.value = '';
        pairStale.value = false;
        pairChoice.value = {scope: context.capture(), rowIdentity: recommendationIdentity(row.value),
            rowVersion: pairVersion(row), action, candidates: relationship.candidates.map(candidate =>
                ({identity: recommendationIdentity(candidate.value), version: pairVersion(candidate)}))};
        return;
    }

    // Preserve an already explicit pair through status changes and fresh reads.
    if (relationship.kind === 'paired') pairRecommendationRows(row, relationship.partners.find(partner => partner !== row)!);
    applyReviewAction(row, action);
}

/**
 * Apply an already admitted status/remove intent to exactly the supplied row's resolved local partners.
 * Status changes update every partner; removal releases only those same row objects and
 * publishes local notice presentation. Then refresh warnings without persistence; another
 * reverse-slot operation cannot lose a leg through an unrelated relationship guess.
 */
function applyReviewAction(row: ActivityRecommendationDraftRow, action: ActivityRecommendationReviewAction): void {
    const partners = recommendationPartners(rows.value, row);
    if (action.kind === 'status') {
        for (const partner of partners) partner.value.status = action.status;
    } else if (action.kind === 'remove') {

        // Object identity selects this current draft's exact legs; no first
        // reverse-slot match can delete a participant from another swap.
        rows.value = rows.value.filter(candidate => !partners.includes(candidate));
        command.setNotice('activity.recommendations.removed');
    }
    void updateWarnings();
}

/**
 * Release counterpart chooser capture, selected option and stale guidance without changing review rows.
 * Cancellation neither chooses independence nor groups a pair, and sends no warning/save
 * command by itself. Any later review action must capture fresh current actor/operation
 * evidence through the ordinary resolver again.
 */
function cancelPairChoice(): void {
    pairChoice.value = null;
    pairSelection.value = '';
    pairStale.value = false;
}

/**
 * Revalidate the captured chooser intent immediately before grouping or changing the local review.
 * Require current mount/context/action state and unchanged initiating/counterpart evidence;
 * explicit independence clears grouping only for that valid row. Stale choices retain
 * review values and show guidance; a valid choice releases capture then applies its saved action.
 */
function confirmPairChoice(): void {
    const choice = pairChoice.value;
    if (!active || !choice || reviewBlocked.value || !context.isCurrent(choice.scope)) return;

    // Resolve again against current draft and authority. A former option's
    // identity alone cannot confirm a changed saved status or endpoint.
    const row = rows.value.find(value => recommendationIdentity(value.value) === choice.rowIdentity);
    if (pairSelection.value === '__independent__') {
        if (!row || !currentSavedOperation(row) || pairVersion(row) !== choice.rowVersion) {
            pairSelection.value = '';
            pairStale.value = true;
            return;
        }
        row.swapGroup = null;
        const action = choice.action;
        cancelPairChoice();
        applyReviewAction(row, action);
        return;
    }
    const partner = pairOptions.value.find(value => recommendationIdentity(value.value) === pairSelection.value);
    if (!row || !partner || pairVersion(row) !== choice.rowVersion || !pairRecommendationRows(row, partner)) {
        pairSelection.value = '';
        pairStale.value = true;
        return;
    }

    // Only this final admission records a group and releases the captured action.
    // Cancellation and every earlier failure leave the review untouched.
    const action = choice.action;
    cancelPairChoice();
    applyReviewAction(row, action);
}

/**
 * Reconcile open counterpart review with current rows, workspace, actor and command admission.
 * Retired authority or initiating evidence closes the chooser; a disappeared selected candidate
 * clears only that option and marks stale guidance. No candidate is inferred or review
 * value changed merely because a background source replacement occurred.
 */
function reconcilePairChoice(): void {
    const choice = pairChoice.value;
    if (!choice) return;

    // Authority/command retirement closes the whole chooser before any action.
    if (!active || revoked.value || reviewBlocked.value || !context.isCurrent(choice.scope)) {
        cancelPairChoice();
        return;
    }

    // Losing one candidate clears only that selection; losing the requested
    // operation or all evidence retires the intent instead of guessing a partner.
    const row = rows.value.find(value => recommendationIdentity(value.value) === choice.rowIdentity);
    if (!row || !currentSavedOperation(row) || pairVersion(row) !== choice.rowVersion) {
        cancelPairChoice();
        command.setError('activity.recommendations.pairStale');
    } else if (pairSelection.value && pairSelection.value !== '__independent__'
        && !pairOptions.value.some(row => recommendationIdentity(row.value) === pairSelection.value)) {
        pairSelection.value = '';
        pairStale.value = true;
    }
}
watch([rows, workspace, reviewBlocked, context.epoch], reconcilePairChoice, {flush: 'sync'});

/**
 * Present the supplied counterpart using admitted fallback-aware participant and source/target slot labels.
 * Localize the complete plain-text phrase without exposing opaque group keys as user wording.
 * Names/locale change presentation only; the selected option retains operation identity
 * and no extra participant/source lookup or row mutation occurs.
 */
function pairOptionLabel(row: ActivityRecommendationDraftRow): string {
    return messages.value.t('activity.recommendations.pairOption', {
        name: activityParticipantName(row.value.profile.name, messages.value.t, row.value.profile.nameIsFallback, row.value.profile.id),
        source: row.value.sourceItem?.title ?? '', target: row.value.item.title,
    });
}

/**
 * Append the supplied already constructed manual operation rows to the local review when unblocked.
 * Allocate render keys, retain explicit independence for single moves and pair two-leg input
 * together before publication. Close the manual chooser and refresh warnings; staging
 * performs no saved assignment change and later Save still previews the complete batch.
 */
function stage(values: ActivityRecommendationRow[]): void {
    if (blocked.value) return;

    // Construction supplies both swap legs together. A single staged move is
    // explicitly independent, even if a later separate move has reverse endpoints.
    const staged: ActivityRecommendationDraftRow[] = values.map(value => ({key: nextRecommendationKey(), value,
        swapGroup: value.swapGroup === undefined ? null : value.swapGroup}));
    if (staged.length === 2) pairRecommendationRows(staged[0]!, staged[1]!);
    rows.value.push(...staged);
    manualSlot.value = null;
    void updateWarnings();
}

/**
 * Stage removal of the supplied slot/profile placement only from an admitted existing assignment.
 * Reject a duplicate local intent for that placement; otherwise build one approved manual
 * UNASSIGN row and reuse ordinary staging. This request changes local review only and
 * never directly removes the saved assignment or fabricates participant identity.
 */
function unassign(slotId: string, profileId: string): void {
    if (blocked.value || !workspace.value) return;

    // Preserve the single-intent-per-placement guard and admitted identity.
    if (rows.value.some(row => row.value.item.id === slotId && row.value.profile?.id === profileId)) {
        command.setError('activity.recommendations.duplicate');
        return;
    }
    const assignment = workspace.value.existingAssignments.find(item => item.item.id === slotId && item.profile.id === profileId);
    if (assignment) stage([{item: assignment.item, profile: assignment.profile, sourceItem: null,
        status: 'APPROVED', operation: 'UNASSIGN', manual: true}]);
}

/**
 * Preview supplied manual rows together with the whole current review through the existing read owner.
 * Return only warnings matching each new leg's item/profile/operation/source identity,
 * including both reciprocal swap legs. The manual chooser owns warning-generation adoption;
 * this filter writes nothing and does not replace the workspace's saved proposal baseline.
 */
async function manualPreview(values: ActivityRecommendationRow[]): Promise<ActivityWarningContract[]> {
    const preview = await previewRows(values);

    // Return only new operation warnings, including each reciprocal swap leg.
    return preview.warnings.filter(entry => values.some(value => value.item.id === entry.recommendation.itemId
        && value.profile?.id === entry.recommendation.profileId
        && value.operation === (entry.recommendation.operation ?? 'ASSIGN')
        && (value.sourceItem?.id ?? null) === (entry.recommendation.sourceItemId ?? null))).flatMap(entry => entry.warnings);
}

/**
 * Prepare one immutable complete review for explicit application after current workspace/action admission.
 * Resolve an unpaired approved legacy move through deliberate choice before another Save,
 * then retire speculative reads and preview the captured actor/body. Freeze that exact
 * body with any server overlap digest; require overlap confirmation or apply directly.
 * Current failures retain safe guidance and rows, with no write replay or mutable-batch substitution.
 */
async function save(): Promise<void> {
    if (blocked.value || !workspace.value) return;

    // Resolve one legacy intent per deliberate action. Saving is never resumed
    // automatically after the chooser; the organizer reviews and selects Save again.
    const unresolved = rows.value.find(row => row.value.operation === 'REASSIGN'
        && row.value.status === 'APPROVED' && row.swapGroup === undefined && row.value.swapGroup === undefined);
    if (unresolved) { requestReviewAction(unresolved, {kind: 'resolve'}); return; }
    pendingControl.value = 'save';

    // Retire speculative warning reads before capturing this complete batch;
    // only its own current actor's preview may open the confirmation gate.
    previewing.value = true;
    sequence++;
    previewAbort?.abort();
    const scope = context.capture();
    const body = recommendationReview(rows.value);
    try {
        const preview = await advancedCommand(api.previewRecommendations(props.planId, body, scope), scope);
        if (!active || !context.isCurrent(scope) || !reviewQualified.value) return;
        warnings.value = preview.warnings;
        previewFailed.value = false;

        // Freeze the server's digest with these values. Later edits cannot
        // replace the batch which the human acknowledges before application.
        frozen.value = {...body, ...(preview.overlapConfirmation ? {overlapConfirmation: preview.overlapConfirmation} : {})};
        if (preview.overlapConfirmation) confirmation.value = true;
        else {
            previewing.value = false;
            await applyFrozen();
        }
    } catch {

        // Preview failure uses the existing localized warning; raw transport
        // diagnostics never replace the review's safe, feature-owned feedback.
        // A retired response cannot clear another visit's frozen draft or
        // publish feedback after that observer has lost its read authority.
        if (active && !revoked.value && context.isCurrent(scope)) {
            frozen.value = null;
            previewFailed.value = true;
            command.setError('activity.recommendations.warningsFailed');
        }
    } finally {
        previewing.value = false;
        pendingControl.value = null;
    }
}

/**
 * Release only the pending overlap confirmation flag and frozen application batch.
 * Keep editable review rows, saved snapshot and command receipts intact. Cancellation
 * applies no assignment and does not acknowledge unknown delivery; another Save must
 * obtain a new exact preview before a later application can proceed.
 */
function cancelConfirmation(): void { confirmation.value = false; frozen.value = null; }

/**
 * Consume the captured reviewed application batch once when the complete workspace and shared command still admit it.
 * Release the confirmation capture before dispatch, preserve unknown/failure receipts and
 * refresh warnings only for an admitted known failure. Confirmed application records result/
 * warnings and a clean local baseline, emits changed, then performs its separate workspace
 * maintenance call; failed subsequent delivery never causes another apply attempt.
 */
async function applyFrozen(): Promise<void> {
    const body = frozen.value;
    if (!body || !reviewQualified.value || props.disabled || command.action.disabled.value) return;
    confirmation.value = false;
    frozen.value = null;
    const value = await command.run(scope => advancedCommand(api.applyRecommendations(props.planId, body, scope), scope), false, true);
    if (!active || !value) {

        // An admitted known failure refreshes warnings; uncertainty or retired
        // authority keeps its existing command/recovery owner without another read.
        if (!command.uncertain.value && active && !revoked.value) await updateWarnings();
        return;
    }

    // A confirmed application releases only this submitted review. A later read
    // failure cannot turn it into another apply attempt or clear sibling drafts.
    result.value = value;
    if (value.warnings !== undefined) warnings.value = value.warnings;
    baseline.value = JSON.stringify(recommendationReview(rows.value));
    emit('changed');

    // A confirmed apply performs one workspace-entry maintenance call.
    // Keep that explicit lifecycle step separate from pure background reads.
    const refreshed = await command.run(scope => advancedCommand(api.recommendationWorkspace(props.planId, scope), scope),
        false, true, {success: null});
    if (refreshed) publishWorkspace(refreshed);
}

/**
 * Obtain a genuine pure saved-workspace read before allowing deliberate unknown-result acknowledgement.
 * Require successful current mounted workspace delivery and explicit human confirmation.
 * Neither an unchanged proposal list nor absent job receipt proves noncompletion, so this
 * review never repeats generation, entry maintenance or recommendation application automatically.
 */
async function reviewUnknown(): Promise<void> {

    // Fresh saved proposals allow deliberate review, but do not identify a lost
    // dispatch response or prove that its calculation has stopped.
    const current = await command.reconcileSafely(refreshSnapshot);
    if (!current || !active || !workspace.value) return;
    loaded.value = true;
    if (window.confirm(messages.value.t('activity.recommendations.reviewedUnknown'))) command.acknowledge();
}

/**
 * Translate the supplied supported review status into the matching approved/rejected/pending label.
 * Use the existing pending fallback for the remaining supported case without changing the
 * status stored in local rows. Label presentation performs no validation, pairing decision
 * or saved recommendation transition.
 */
function statusLabel(status: typeof statuses[number]): string {
    return messages.value.t(status === 'APPROVED' ? 'activity.recommendations.approved'
        : status === 'REJECTED' ? 'activity.recommendations.rejected' : 'activity.recommendations.pending');
}
</script>

<template>
    <hr />
    <StatusNotice v-if="view.window?.oversized" kind="info" :role="null">
        {{ messages.t('activity.requirements.oversized', {days: view.window.maxDurationDays}) }}
    </StatusNotice>
    <div class="mb-3">
        <span class="badge bg-light text-dark me-2">{{ messages.t('activity.recommendations.step') }}</span><span class="fw-semibold">{{ messages.t('activity.recommendations.stepTitle') }}</span>
    </div>
    <div id="recommendationPanel" class="card text-bg-dark border border-secondary-subtle">
        <div class="card-header d-flex justify-content-between align-items-center">
            <span class="d-flex align-items-center gap-2">
                <i class="bi bi-magic me-1" aria-hidden="true"></i><span>{{ messages.t('activity.recommendations.title') }}</span>
            </span>
            <div class="frontend-action-row">
                <ActionButton
                    type="button"
                    class="btn-sm" variant="outline-secondary"
                    data-recommendations-refresh
                    :pending="pendingControl === 'reload'"
                    :disabled="blocked"
                    @click="reload"><i class="bi bi-arrow-clockwise me-1" aria-hidden="true"></i>{{ messages.t('activity.recommendations.reload') }}</ActionButton>
                <ActionButton
                    type="button"
                    class="btn-sm" variant="outline-primary"
                    data-recommendations-auto
                    :pending="pendingControl === 'generate'"
                    :disabled="generationBlocked"
                    :title="view.window?.oversized ? messages.t('activity.requirements.oversized', {days: view.window.maxDurationDays})
                        : assignmentMode === 'FREE' ? messages.t('activity.recommendations.freeHint') : ''"
                    @click="generate"><i class="bi bi-stars me-1" aria-hidden="true"></i>{{ messages.t('activity.recommendations.auto') }}</ActionButton>
                <ActionButton
                    type="button"
                    class="btn-sm" variant="primary"
                    data-recommendations-apply
                    :pending="pendingControl === 'save'"
                    :disabled="blocked || !workspace"
                    @click="save"><i class="bi bi-save me-1" aria-hidden="true"></i>{{ messages.t('activity.saveChanges') }}</ActionButton>
            </div>
        </div>
        <div class="card-body">
            <p class="text-secondary small">{{ messages.t('activity.recommendations.description') }}</p>
            <StatusNotice kind="warning" class="small">{{ messages.t('activity.recommendations.linkedWarning') }}</StatusNotice>
            <div class="frontend-section-heading mb-2">
                <p class="text-secondary small mb-0">{{ messages.t('activity.recommendations.reviewHint') }}</p>
                <small id="recommendationSummaryStats" class="text-secondary">
                    <span v-if="!rows.length" class="text-secondary">{{ messages.t('activity.recommendations.empty') }}</span>
                    <template v-else>
                        <span
                            v-for="status in statuses"
                            :key="status"
                            class="badge text-white me-1"
                            :class="status === 'APPROVED' ? 'bg-success' : status === 'REJECTED' ? 'bg-danger' : 'bg-secondary'">{{ messages.t('activity.recommendations.count', {status: statusLabel(status), count: counts[status]}) }}</span>
                    </template>
                </small>
            </div>
            <CommandFeedback :feedback="command.feedback" />
            <StatusNotice
                v-if="command.uncertain.value"
                kind="warning"
                :action="{label: messages.t('draft.review'), state: command.recoveryAction}"
                @action="reviewUnknown">{{ messages.t('activity.recommendations.unknownReview') }}</StatusNotice>
            <StatusNotice
                v-if="snapshot.error.value"
                :read-error="snapshot.error.value"
                kind="warning"
                :action="{label: messages.t('common.retry'), state: snapshotAction}"
                @action="command.recover(refreshSnapshot)">{{ messages.t('state.loadFailed') }}</StatusNotice>
            <StatusNotice v-if="remoteChanged" kind="warning">{{ messages.t('activity.recommendations.draftChanged') }}</StatusNotice>
            <StatusNotice
                v-if="previewFailed"
                kind="warning"
                :action="{label: messages.t('common.retry'), state: previewAction}"
                @action="updateWarnings">{{ messages.t('activity.recommendations.warningsFailed') }}</StatusNotice>
            <StatusNotice v-if="!loaded && command.pending.value" kind="info">{{ messages.t('activity.recommendations.loading') }}</StatusNotice>
            <StatusNotice v-if="running" kind="info">{{ messages.t(job.data.value?.status === 'RUNNING' ? 'activity.recommendations.jobRunning' : 'activity.recommendations.jobQueued') }}</StatusNotice>
            <StatusNotice
                v-if="job.error.value"
                :read-error="job.error.value"
                kind="warning"
                :action="{label: messages.t('activity.recommendations.jobRetry'), state: jobAction}"
                @action="job.refetch()">{{ messages.t('activity.recommendations.jobReadFailed') }}</StatusNotice>
            <StatusNotice v-if="jobTimedOut" kind="warning">{{ messages.t('activity.recommendations.jobTimeout') }}</StatusNotice>
            <StatusNotice
                v-if="jobTerminal"
                :kind="jobTerminal.status === 'COMPLETE' ? 'success' : 'warning'">{{ messages.t(jobTerminal.status === 'COMPLETE' ? 'activity.recommendations.jobComplete' : jobTerminal.status === 'STALE' ? 'activity.recommendations.jobStale' : 'activity.recommendations.jobFailed') }}</StatusNotice>
            <StatusNotice v-if="result" kind="info">{{ result.applied !== undefined && result.skipped !== undefined
                ? messages.t('activity.recommendations.saved', {applied: result.applied, skipped: result.skipped})
                : messages.t('common.updated') }}</StatusNotice>
            <StatusNotice v-if="result?.generationOutcome === 'failed'" kind="warning">{{ messages.t('activity.recommendations.refreshFailed', {action: messages.t('activity.recommendations.auto')}) }}</StatusNotice>
            <ActivityRecommendationSchedule
                v-if="workspace"
                :view="view"
                :workspace="workspace"
                :rows="rows"
                :warnings="warnings"
                :disabled="blocked"
                @status="changeStatus"
                @remove="remove"
                @add="manualSlot = $event"
                @unassign="unassign"
            />
        </div>
    </div>
    <ActivityRecommendationEditor
        v-if="manualSlot && workspace"
        :key="manualSlot"
        :slot-id="manualSlot"
        :workspace="workspace"
        :view="view"
        :rows="rows"
        :disabled="blocked"
        :preview="manualPreview"
        @close="manualSlot = null"
        @stage="stage"
    />

    <!-- Legacy wire rows have unknown swap identity. This shared dialog asks for
         the missing relationship before changing status or removing either leg. -->
    <AppDialog id="recommendationPairDialog" :open="pairChoice !== null"
        :title="messages.t('activity.recommendations.pairTitle')" standard :fullscreen-on-small="false"
        :pending="reviewBlocked" initial-focus="#recommendationPairCounterpart" @close="cancelPairChoice">
        <p>{{ messages.t('activity.recommendations.pairHint') }}</p>
        <FormField id="recommendationPairCounterpart" :label="messages.t('activity.recommendations.pairCounterpart')" label-class="">
            <template #control>
                <select id="recommendationPairCounterpart" v-model="pairSelection" class="form-select text-bg-dark" :disabled="reviewBlocked">
                    <option value="">{{ messages.t('activity.recommendations.pairChoose') }}</option>
                    <option value="__independent__">{{ messages.t('activity.recommendations.independent') }}</option>
                    <option v-for="candidate in pairOptions" :key="candidate.key" :value="recommendationIdentity(candidate.value)">{{ pairOptionLabel(candidate) }}</option>
                </select>
            </template>
        </FormField>
        <StatusNotice v-if="pairStale" kind="warning">{{ messages.t('activity.recommendations.pairStale') }}</StatusNotice>
        <template #footer>
            <ActionButton id="recommendationPairCancel" variant="outline-secondary" :disabled="reviewBlocked" @click="cancelPairChoice">{{ messages.t('common.cancel') }}</ActionButton>
            <ActionButton id="recommendationPairConfirm" variant="primary" :disabled="reviewBlocked || !pairSelection" @click="confirmPairChoice">{{ messages.t('activity.recommendations.pairConfirm') }}</ActionButton>
        </template>
    </AppDialog>
    <ActivityWarnings
        :open="confirmation"
        title=""
        :warnings="warnings.filter(entry => entry.recommendation.status === 'APPROVED').flatMap(entry => entry.warnings.filter(warning => warning.type === 'overlap' && warning.confirmable))"
        :slots="view.slots"
        :pending="command.pending.value"
        :confirm-visible="confirmation && reviewQualified"
        :confirm-disabled="command.action.disabled.value || !!disabled"
        :confirm-label="messages.t('activity.recommendations.confirmOverlap')"
        @close="cancelConfirmation"
        @confirm="applyFrozen"
    />
</template>
