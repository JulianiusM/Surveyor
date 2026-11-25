<script setup lang="ts">

/**
 * Owns explicit Profile migration-token, token-holder preview/transfer, deactivation and account-deletion forms.
 * Shared page admission selects the current workflow without issuing a token or executing a mutation.
 * Bearer output and private preview stay in mounted feature state, while history carries only an
 * explicit public intent/preview marker. Captured preview reads fence actor/document/unmount;
 * destructive submission obtains sibling-draft departure consent and retains the exact submitted
 * operation/input. Shared command/identity completion owners preserve partial legacy/unknown outcomes
 * and confirmed navigation without replay. Server owners retain ownership, deletion/cleanup, token
 * consumption, Session changes and provider handoff; ordinary authority refresh never repeats those effects.
 */



import type {
    ProblemContract,
    ProfileWorkflowEntryContract,
} from '../../../types/shared/ApiSchemas';
import type {ProfileWorkflowPresentation, ProfileWorkflowWorkflowKind as WorkflowKind} from '../../../types/shared/IdentityPresentationTypes';
import type {FrontendCommonPage} from '../../../types/shared/FrontendTypes';
import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {PermissionConsequencePresentation, ProfileControlRemovalReviewVisit,
    ProfileTransferPreviewVisit} from '../../../types/browser/FrontendPermissionTypes';

import {computed, onBeforeUnmount, ref, shallowRef, watch} from 'vue';
import {RouterLink, useRoute, useRouter} from 'vue-router';
import {useActionState, useFrontend} from '../../app/context';
import {ApiFailure, ObsoleteRequestError} from '../../app/transport/errors';
import {identityAdministrationKeys} from '../../app/queries/queryKeys';
import {useCommand} from '../../composables/commands/command';
import {completeIdentityEntry, useConfirmedNavigation, usePageEntry} from '../../composables/navigation/pageEntry';
import {useReadRetry, useReadRetryAt} from '../../composables/commands/feedback';
import {usePageTitle} from '../../composables/navigation/pageTitle';
import {frontendDocumentUrl} from '../../../common/lib/frontendIdentity';
import {IdentityAdministrationApi} from './administrationApi';
import ActionButton from '../../components/feedback/ActionButton.vue';
import CommandFeedback from '../../components/feedback/CommandFeedback.vue';
import FormField from '../../components/forms/FormField.vue';
import PageMessage from '../../components/feedback/PageMessage.vue';
import StatusNotice from '../../components/feedback/StatusNotice.vue';
import LoadingSkeleton from '../../components/feedback/LoadingSkeleton.vue';
import RefreshButton from '../../components/feedback/RefreshButton.vue';
import PageHeading from '../../components/shell/PageHeading.vue';
import PermissionChangeReview from '../../components/permissions/PermissionChangeReview.vue';
import PermissionAssociationReview from '../../components/permissions/PermissionAssociationReview.vue';
import CommonPage from '../common/CommonPage.vue';

const context = useFrontend();
const {messages} = context;
const route = useRoute();
const router = useRouter();
const api = new IdentityAdministrationApi(context.api);
const completion = useConfirmedNavigation();
const routeKind = computed(() => route.meta.profileWorkflow as WorkflowKind);
const documentUrl = computed(() => frontendDocumentUrl(route.fullPath));
const initial = context.initialDocumentFor(route.fullPath);
const initialWorkflow = initial?.profileWorkflow;
const value = ref(initialWorkflow && 'value' in initialWorkflow ? initialWorkflow.value : '');
const baseline = ref(value.value);
const issuedToken = ref(initialWorkflow?.kind === 'token' ? initialWorkflow.token : '');
const previewHash = computed(() => route.meta.profilePreviewHash as string | undefined);
const preview = shallowRef<ProfileTransferPreviewVisit>();
const controlRemovalReview = shallowRef<ProfileControlRemovalReviewVisit>();
const removalReviewOwner = ref<InstanceType<typeof PermissionAssociationReview> | null>(null);
const reading = ref(false);
const readError = shallowRef<Error | null>(null);
const readRetryAvailable = useReadRetry(() => readError.value);
const readRetryAt = useReadRetryAt(() => readError.value, readRetryAvailable);
const finished = ref(false);
let active = true;
let acceptingInput = false;
let previewController: AbortController | undefined;

// This nonsecret navigation flag represents an actual Show token click. Consume
// it before dispatch so Back/Forward cannot issue another token or retry a failure.
let requestedToken = consumeTokenIntent() && !issuedToken.value;
const admission = usePageEntry<ProfileWorkflowEntryContract>({
    key: computed(() => identityAdministrationKeys.workflow(context.session.value?.context, routeKind.value)),
    initial: initialWorkflow ? {entry: initial?.pageEntry ?? {kind: 'render'}}
        : initial?.pageEntry ? {entry: initial.pageEntry} : undefined,
    read: readWorkflowEntry,
});
const admissionRetryAt = useReadRetryAt(() => admission.error.value, admission.retryAvailable);
const sessionRetryAvailable = useReadRetry(() => context.sessionRead.value.error);
const command = useCommand(refreshAdmission, true, {dirty: isDirty, busy: () => reading.value,
    unknownMessage: 'auth.leaveUnknown', problemKey: workflowProblemKey, recoveryEligible: mayRecoverWorkflow});

// Authority Refresh shares the existing recovery admission and lease. A sibling
// token/destructive command only blocks it; that command never owns its spinner.
const refreshAction = useActionState({eligible: () => command.recoveryAction.isAvailable(),
    pending: () => command.recovering.value});
const previewAction = useActionState({eligible: mayReadPreview, pending: () => reading.value});
const readMessage = computed(() => readError.value instanceof ApiFailure && readError.value.problem
    ? workflowProblemKey(readError.value.problem) : undefined);
const workflowAction = useActionState({eligible: maySubmitWorkflow,
    pending: () => reading.value || command.pending.value,

    // Session verification can finish before the fresh workflow entry read.
    // Keep the command owner's recovery fence visible throughout that gap.
    blocked: () => finished.value || command.recovering.value || command.uncertain.value
        || !!removalReviewOwner.value?.busy || completion.target.value !== null});
const previewVisit = computed(() => routeKind.value === 'entry' && route.hash === previewHash.value
    && preview.value?.input === value.value

    // A denial contains a message key, so it can be translated without readmitting a private preview.
    && context.isCurrent(preview.value.scope, preview.value.outcome.kind !== 'denied') ? preview.value.outcome : undefined);
const reviewPresentation: PermissionConsequencePresentation = {
    openUrl: resource => `/${resource.resourceType}/${encodeURIComponent(resource.resourceId)}`,
};
const reviewLabels = computed(() => ({
    effective: {allow: messages.value.t('permissions.changeReview.allowed'), unavailable: messages.value.t('permissions.changeReview.unavailable')},
    responsibilities: {use: messages.value.t('permissions.changeReview.use'), share: messages.value.t('permissions.changeReview.share'),
        appoint: messages.value.t('permissions.changeReview.appoint'), pass: messages.value.t('permissions.changeReview.pass')},
}));
const denied = computed(() => previewVisit.value?.kind === 'denied' ? previewVisit.value : undefined);
const workflow = computed(workflowPresentation);
const kind = computed(() => workflow.value?.kind ?? routeKind.value);
const confirmingTransfer = computed(() => kind.value === 'preview');
const denialPage = computed<FrontendCommonPage | undefined>(() => denied.value ? {kind: 'message', severity: 'error',
    status: denied.value.status, messageKey: denied.value.messageKey, message: ''} : undefined);
const heading = computed(() => messages.value.t(kind.value === 'token' ? 'profile.tokenHeading'
    : kind.value === 'entry' || confirmingTransfer.value ? 'profile.transferHeading'
        : kind.value === 'deactivate' ? 'profile.deactivateHeading' : 'profile.deleteAccountHeading'));
const title = computed(() => denied.value ? undefined : messages.value.t(kind.value === 'token' ? 'profile.tokenTitle'
    : kind.value === 'entry' || confirmingTransfer.value ? 'profile.transferTitle'
        : kind.value === 'deactivate' ? 'profile.deactivateTitle' : 'profile.deleteAccountTitle'));
const destructive = computed(() => kind.value === 'deactivate' || kind.value === 'delete-account');
const currentRemovalReview = computed(() => destructive.value && controlRemovalReview.value?.input === value.value
    && context.isCurrent(controlRemovalReview.value.scope, true) ? controlRemovalReview.value : undefined);
const field = computed(() => kind.value === 'entry'
    ? {name: 'token', label: 'profile.migrationToken', placeholder: 'profile.tokenPlaceholder', icon: 'bi-key'} as const
    : kind.value === 'deactivate'
        ? {name: 'name', label: 'profile.profileName', placeholder: 'profile.profileNamePlaceholder', icon: 'bi-person-circle'} as const
        : {name: 'username', label: 'auth.username', placeholder: 'profile.usernamePlaceholder', icon: 'bi-person-circle'} as const);
const submitLabel = computed(() => messages.value.t(kind.value === 'entry' ? 'profile.showMigrationProfile'
    : confirmingTransfer.value ? 'profile.executeMigration'
        : !currentRemovalReview.value ? 'permissions.changeReview.heading'
            : kind.value === 'deactivate' ? 'profile.executeDeactivation' : 'profile.executeAccountDeletion'));
const back = computed(() => kind.value === 'deactivate' ? '/users/profile'
    : kind.value === 'delete-account' ? '/' : '/users/profile/manage');
usePageTitle(title);
watch([documentUrl, context.epoch], retireVisit, {flush: 'sync'});
watch(value, retireRemovalReviewOnEdit, {flush: 'sync'});
watch([() => admission.outcome.value?.kind, context.readsReady, context.hydrated], issueRequestedToken, {immediate: true});
onBeforeUnmount(retirePreviewRead);

/**
 * Read the current workflow kind/return destination through supplied captured scope and optional Query signal.
 * Return the generated admission outcome without obtaining a migration token or executing
 * transfer/deactivation/deletion. Shared page-entry/transport owners retain validation,
 * current delivery, read cooldown and actual denial/redirect behavior.
 */
function readWorkflowEntry(scope: FrontendRequestScope, signal: AbortSignal) {
    return api.workflowEntry(routeKind.value, route.fullPath, scope, signal);
}

/**
 * Select mounted form presentation only after shared workflow admission renders the visit.
 * Use the private token-holder preview for its marker, otherwise current token/entry or
 * destructive confirmation state. Secret output remains local rather than a Query snapshot,
 * and selecting presentation performs no mutation or additional token request.
 */
function workflowPresentation(): ProfileWorkflowPresentation | undefined {
    if (admission.outcome.value?.kind !== 'render') return;
    if (previewVisit.value?.kind === 'preview') return previewVisit.value;
    if (routeKind.value === 'token') return {kind: 'token', token: issuedToken.value};
    if (routeKind.value === 'entry') return {kind: 'entry'};
    return {kind: routeKind.value, value: value.value};
}

/**
 * Consume only an explicit public Show-token history flag in the browser before any issuance dispatch.
 * Replace that flag with false while retaining other history state and current URL.
 * Return whether intent existed; no bearer token enters history, and Back/Forward cannot
 * automatically regenerate a failed or already consumed request intent.
 */
function consumeTokenIntent(): boolean {
    if (!context.browser || window.history.state?.profileTokenRequest !== true) return false;
    window.history.replaceState({...window.history.state, profileTokenRequest: false}, '', window.location.href);
    return true;
}

/**
 * Dispatch a retained explicit token intent only on the token workflow after current workflow admission.
 * Consume the local intent before calling the guarded token operation, preventing a
 * watch reentry from issuing twice. Ordinary refresh/locale/history movement grants no
 * new intent, and no automatic retry is scheduled for unknown token delivery.
 */
function issueRequestedToken(): void {
    if (!requestedToken || routeKind.value !== 'token' || !maySubmitWorkflow()) return;
    requestedToken = false;
    void requestToken();
}

/**
 * Issue a migration token only from a currently available workflow action when none is already retained.
 * Use the shared command once and adopt confirmed token output in mounted private state.
 * Failure/uncertainty stays with that owner; this operation adds no URL/query/history
 * bearer storage or automatic issuance during later read recovery.
 */
async function requestToken(): Promise<void> {
    if (!workflowAction.isAvailable() || issuedToken.value) return;
    const result = await command.run(api.migrationToken.bind(api), false);
    if (result) issuedToken.value = result.token;
}

/**
 * Release former actor/document input, token and private preview when its visit identity changes.
 * Abort the pending preview read, clear local presentation/baseline/completion state and
 * consume only any new explicit public token intent. Running mutations retain their shared
 * receipts; clearing local values neither cancels persistence nor proves a lost operation failed.
 */
function retireVisit(): void {
    retirePreview();
    issuedToken.value = '';
    value.value = '';
    baseline.value = '';
    finished.value = false;
    requestedToken = consumeTokenIntent();
}

/** Release results owned by the retired document and keep any entered transfer token local. */
function retirePreview(): void {
    previewController?.abort();
    preview.value = undefined;
    controlRemovalReview.value = undefined;
    readError.value = null;
}

/** Release prior removal evidence when the user changes confirmation text, keeping their new draft. */
function retireRemovalReviewOnEdit(): void {
    if (destructive.value) retirePreview();
}

/**
 * Mark this mounted workflow inactive and abort its preview read during component teardown.
 * Subsequent read adoption checks reject this retired owner. The callback starts no
 * replacement read, issues no token and cannot cancel an admitted destructive operation
 * or turn its uncertain result into a safe automatic retry.
 */
function retirePreviewRead(): void {
    active = false;
    previewController?.abort();
}

/**
 * Report unfinished confirmation/token input for a live non-token workflow relative to its local baseline.
 * Suppress this form's own discard check only during synchronous accepted-input preparation,
 * while sibling draft guards remain separate. This predicate grants no mutation authority
 * and changes no secret, saved Profile or command outcome.
 */
function isDirty(): boolean { return !acceptingInput && !finished.value && routeKind.value !== 'token' && value.value !== baseline.value; }

/**
 * Permit a deliberate current workflow preview under read cooldown and identity admission.
 * Transfer requires its public marker. Control removal retains its own form without adding a URL marker.
 * Actual confirmation text, bearer validation and identity ownership remain server decisions.
 */
function mayReadPreview(): boolean {
    const supportsPreview = routeKind.value === 'entry' ? !!previewHash.value : destructive.value;
    return active && !finished.value && readRetryAvailable.value && context.mayRead() && supportsPreview
        && admission.outcome.value?.kind === 'render'
        && !command.pending.value && !command.uncertain.value && !command.recovering.value;
}

/**
 * Report current local workflow action admission from mount/completion/read/page-entry and pending/unknown/read state.
 * A shared rendered outcome is required before any explicit workflow operation. This
 * predicate does not validate destructive confirmation text or bearer ownership; native
 * form constraints and actual server operations retain those independent checks.
 */
function maySubmitWorkflow(): boolean {
    return active && !finished.value && context.mayRead() && admission.outcome.value?.kind === 'render'
        && !command.pending.value && !command.uncertain.value && !reading.value;
}

/**
 * Combine the existing Session and workflow-entry retry deadlines for shared authority recovery.
 * Recovery may itself restore Session admission, so this predicate does not require the
 * ordinary mutation gate. It changes no token/input or outcome, and availability is
 * never evidence that an irreversible or mail operation did not complete.
 */
function mayRecoverWorkflow(): boolean {
    return sessionRetryAvailable.value && admission.retryAvailable.value;
}

/**
 * Choose operation-specific local wording only for a supplied validated workflow VALIDATION_FAILED problem.
 * Deactivation/account deletion retain distinct confirmation messages; other codes/workflows
 * return undefined for shared problem presentation. No controller prose or submitted
 * secret is parsed, and selecting wording changes no status or saved operation outcome.
 */
function workflowProblemKey(problem: ProblemContract) {
    if (problem.code !== 'VALIDATION_FAILED') return;
    if (routeKind.value === 'deactivate') return 'profile.invalidDeactivation' as const;
    if (routeKind.value === 'delete-account') return 'profile.invalidAccountDeletion' as const;
}

/**
 * Admit a native-valid explicit workflow form submission and retain its exact operation/input before dispatch.
 * Entry submits a read-only preview; destructive execution obtains whole-page sibling-
 * draft departure consent while accepting this form's own confirmation. Confirmed results
 * release secrets/input and complete retained application navigation or the existing provider
 * handoff. Unknown/partial failures remain protected; finally releases originating consent
 * without replaying an irreversible command.
 */
async function submitWorkflow(event: Event): Promise<void> {
    if (event.defaultPrevented) return;
    event.preventDefault();
    const element = event.currentTarget;
    if (!(element instanceof HTMLFormElement) || !element.checkValidity() || !workflowAction.isAvailable()) return;
    if (workflow.value?.kind === 'entry') return requestPreview();
    if (destructive.value && !currentRemovalReview.value) return requestRemovalReview();
    if (destructive.value && !removalReviewOwner.value?.canConfirm) return;

    // Obtain whole-page departure consent before irreversible work, including
    // sibling drafts. A rejected write releases consent; confirmed delivery keeps it.
    // This form accepts its own confirmation text. Only sibling drafts need
    // discard consent; do not ask to discard the exact input being submitted.
    acceptingInput = true;
    const releaseDeparture = command.prepareDeparture();
    acceptingInput = false;
    if (!releaseDeparture) return;

    // Retain this accepted operation and secret/confirmation value before any asynchronous command or navigation.
    const origin = route.fullPath;
    const submitted = workflow.value;
    const submittedKind = submitted?.kind;
    const submittedValue = value.value;
    const reviewed = preview.value;
    const reviewedRemoval = currentRemovalReview.value;

    /**
     * Dispatch the enclosing submission's captured preview-transfer, deactivation or account-deletion input under scope.
     * Use the captured kind/value rather than later mutable form or route state. The actual
     * identity API/server own validation, ownership and partial completion; this closure
     * performs no speculative rollback, extra Session write or automatic command retry.
     */
    async function performWorkflow(scope: FrontendRequestScope) {
        if (submitted?.kind === 'preview') {
            if (!reviewed || preview.value !== reviewed || reviewed.input !== submittedValue || !context.isCurrent(reviewed.scope, true)) {
                throw new ObsoleteRequestError();
            }
            const {reviewToken, prospectiveGroupIds} = submitted.consequences;
            return api.transfer(submitted.token, {reviewToken, prospectiveGroupIds}, scope);
        }
        if (!reviewedRemoval || currentRemovalReview.value !== reviewedRemoval) throw new ObsoleteRequestError();
        const {reviewToken, prospectiveGroupIds} = reviewedRemoval.report;
        const acknowledgement = {reviewToken, prospectiveGroupIds};
        return submittedKind === 'deactivate' ? api.deactivate(submittedValue, acknowledgement, scope)
            : api.deleteAccount(submittedValue, acknowledgement, scope);
    }
    try {
        const result = await command.run(performWorkflow, false);
        if (!result) {

            // A rejected or uncertain confirmation never makes the old review reusable. Keep the submitted input for a deliberate reread.
            if (submittedKind === 'preview' && preview.value === reviewed) preview.value = undefined;
            if (controlRemovalReview.value === reviewedRemoval) controlRemovalReview.value = undefined;
            return;
        }

        // Only confirmation releases entered values. A partial legacy failure or
        // lost response remains unknown and cannot fall through to this completion.
        finished.value = true;
        value.value = '';
        preview.value = undefined;
        controlRemovalReview.value = undefined;
        issuedToken.value = '';
        command.acknowledge();
        if (result.redirect) {

            // The existing provider logout destination is the sole external handoff.
            window.location.assign(result.redirect);
            return;
        }

        // Keep the semantic notice receipt so the shared shell can translate its
        // exact completion detail without renewing feedback or replaying work.
        await completeIdentityEntry(context, router, {session: {context: result.resultingContext}, personalLink: null},
            {kind: 'redirect', url: result.destination, notice: result.notice}, origin, completion);
    } finally {

        // Shared confirmed navigation retains its own receipt after failure or
        // actor remount. This originating consent is idempotent and is never replay.
        releaseDeparture();
    }
}

/**
 * Recheck Session authority and then require a newly dispatched scoped workflow-entry read.
 * A cookie-changing legacy command may have completed despite lost delivery, so Session
 * verification precedes entry recovery. Existing resumed reads do not substitute for fresh
 * recovery evidence and this operation executes no mutation or token issuance.
 */
async function refreshAdmission(): Promise<void> {

    // Cookie-changing legacy operations can have completed despite lost delivery.
    // Let the sole authoritative session reader retire that actor before recovery.
    await context.refreshSession(true);

    // Reopening session admission can already resume the entry GET. Its UI Retry
    // state cannot certify recovery; the shared owner requires a fresh scoped read.
    await admission.readFreshAdmission();
}

/**
 * Run shared protected recovery for current Session/workflow authority without resubmitting the workflow.
 * Keep issued token, private preview and unfinished local input unless their actual visit/
 * actor lifecycle retires them. Unchanged authority reads cannot prove noncompletion,
 * so this handler does not reopen submission by acknowledging an unknown irreversible write.
 */
async function refreshWorkflowAuthority(): Promise<void> {

    // Reading cannot prove that an irreversible legacy operation failed. Keep
    // uncertainty until deliberate guarded departure; never reopen submission here.
    await command.recover();
}

/**
 * Read one exact submitted bearer preview under captured actor/document/controller ownership.
 * Retire an expired public marker before dispatch, adopt only a still-owned result and
 * push the nonsecret preview fragment afterward. Keep bearer/private projection in local
 * state, expose current read failures for deliberate retry and release only this controller's
 * busy marker in finally; neither history traversal nor reload automatically repeats the read.
 */
async function requestPreview(): Promise<void> {
    if (!previewAction.isAvailable() || !value.value) return;
    const scope = context.capture();
    const origin = documentUrl.value;
    const controller = new AbortController();
    previewController = controller;
    const submittedToken = value.value;
    reading.value = true;
    readError.value = null;
    try {

        // Remove an expired public marker before recording another explicit preview.
        if (route.hash === previewHash.value && !previewVisit.value) await router.replace(origin);
        if (!ownsPreviewRead(scope, controller, origin)) return;

        // The admitted response keeps the explicit identity preview and the receiver's independently qualified report together.
        const outcome = await api.preview(submittedToken, scope, controller.signal);
        if (!ownsPreviewRead(scope, controller, origin) || !context.isCurrent(scope, true) || value.value !== submittedToken) return;
        preview.value = {outcome, input: submittedToken, scope};
        await router.push(origin + previewHash.value);
    } catch (failure) {
        if (ownsPreviewRead(scope, controller, origin)) readError.value = failure instanceof Error ? failure : new Error('The profile preview could not be read.');
    } finally {
        if (previewController === controller) {
            previewController = undefined;
            reading.value = false;
        }
    }
}

/** Preview the current Profile/account removal under its exact input, visit and actor before enabling confirmation. */
async function requestRemovalReview(): Promise<void> {
    const kind = routeKind.value;
    if ((kind !== 'deactivate' && kind !== 'delete-account') || !previewAction.isAvailable() || !value.value) return;
    const scope = context.capture();
    const origin = documentUrl.value;
    const controller = new AbortController();
    const input = value.value;
    previewController = controller;
    reading.value = true;
    readError.value = null;
    try {

        // The preview grants no authority. Publish it only for the still-current intent and Session.
        const report = await api.reviewControlRemoval(kind, input, scope, controller.signal);
        if (ownsPreviewRead(scope, controller, origin, kind) && context.isCurrent(scope, true) && value.value === input) {
            controlRemovalReview.value = {input, scope, report};
        }
    } catch (failure) {
        if (ownsPreviewRead(scope, controller, origin, kind)) {
            readError.value = failure instanceof Error ? failure : new Error('The control-removal review could not be read.');
        }
    } finally {
        if (previewController === controller) {
            previewController = undefined;
            reading.value = false;
        }
    }
}

/** Retry only the presently admitted read; the original removal confirmation still needs an explicit submit. */
function retryPreview(): Promise<void> {
    return destructive.value ? requestRemovalReview() : requestPreview();
}

/**
 * Check that the supplied scope/controller/origin still identify this active mounted workflow preview.
 * Require no abort, the same owned controller, current actor and unchanged document URL.
 * This fences read adoption after asynchronous navigation; it validates no bearer itself
 * and supplies no authority to transfer, deactivate or delete an account.
 */
function ownsPreviewRead(scope: FrontendRequestScope, controller: AbortController, origin: string, kind: WorkflowKind = 'entry'): boolean {
    return active && !controller.signal.aborted && previewController === controller && context.isCurrent(scope)
        && documentUrl.value === origin && routeKind.value === kind;
}
</script>

<template>

    <!-- Warm router visits have no document-owned secret or POST result. Offer an
         explicit real request rather than issuing a token or repeating a preview. -->
    <PageMessage v-if="admission.outcome.value?.kind === 'denied'" kind="error" :message="messages.t('common.notAllowed')" :renewal="admission.outcome.value" />
    <StatusNotice v-else-if="admission.error.value && !workflow" kind="warning" :read-error="admission.error.value" :retry-at="admissionRetryAt"
        :action="{state: admission.retryAction, label: messages.t('common.retry')}" @action="admission.retry">{{ messages.t('state.loadFailed') }}</StatusNotice>
    <LoadingSkeleton v-else-if="!workflow" v-bind="route.meta.loadingSkeleton" page />
    <CommonPage v-else-if="denialPage" :page="denialPage" />
    <template v-else-if="workflow">

        <!-- A temporary authority-read failure retains the admitted form and its
             local secret/input nodes. Only the entry owner's denial or actor/
             visit retirement can release them; Retry repeats the read alone. -->
        <StatusNotice v-if="admission.error.value" kind="warning" :read-error="admission.error.value"
            :retry-at="admissionRetryAt" :last-updated-at="admission.admittedAt.value"
            :action="{state: admission.retryAction, label: messages.t('common.retry')}" @action="admission.retry">
            {{ messages.t('state.stale') }}
        </StatusNotice>
        <StatusNotice v-if="readError" kind="danger" :read-error="readError" :retry-at="readRetryAt"
            :action="readMessage ? undefined : {state: previewAction, label: messages.t('common.retry'), class: 'ms-2'}" @action="retryPreview">
            {{ messages.t(readMessage ?? 'state.loadFailed') }}
        </StatusNotice>
        <CommandFeedback :feedback="command.feedback" part="error" />
        <CommandFeedback :feedback="command.feedback" part="uncertain"
            :action="{state: refreshAction, label: messages.t('common.refresh')}" @action="refreshWorkflowAuthority">
            <template #uncertain>{{ ' ' + messages.t('auth.unconfirmedRequest') }}</template>
        </CommandFeedback>
        <section class="card bg-dark text-white mb-3">
            <PageHeading class="card-header" :title="heading" :icon="destructive ? 'bi-trash-fill' : 'bi-archive-fill'">
                <template #actions><RefreshButton :state="refreshAction" @refresh="refreshWorkflowAuthority" /></template>
            </PageHeading>
            <div class="card-body">
                <template v-if="workflow.kind === 'token'">
                    <div class="text-center mb-4">
                        <p class="lead">{{ messages.t('profile.tokenIntro', {name: context.session.value?.activeProfile?.name ?? ''}) }}</p>
                        <p>{{ messages.t('profile.tokenOwnerWarning') }}</p>
                        <p>{{ messages.t('profile.tokenPrivacyWarning') }}</p>
                    </div>
                    <hr />
                    <h2 class="text-center">{{ messages.t('profile.tokenLabel') }}</h2>
                    <h3 v-if="workflow.token" class="text-center">{{ workflow.token }}</h3>
                    <div v-else class="text-center"><ActionButton :state="workflowAction" @click="requestToken">{{ messages.t('profile.showMigrationToken') }}</ActionButton></div>
                </template>
                <template v-else>
                    <p v-if="workflow.kind === 'entry'" class="lead text-center mb-4"><i class="bi bi-exclamation-diamond-fill me-1" aria-hidden="true"></i>{{ messages.t('profile.transferIntro') }}</p>
                    <template v-else-if="workflow.kind === 'preview'">
                        <p class="lead text-center">{{ messages.t('profile.previewIntro') }}</p>
                        <p class="text-center">{{ messages.t('profile.previewOwnerWarning') }}</p>

                        <!-- The token holder sees exactly the explicit owner
                             projection. Plain interpolation escapes every supplied field. -->
                        <div class="row gy-3 justify-content-center">
                            <div class="col-md-6"><h4>{{ messages.t('profile.previewName') }}</h4><p>{{ workflow.profile.name }}</p></div>
                            <div class="col-md-6"><h4>{{ messages.t('profile.previewId') }}</h4><p>{{ workflow.profile.id }}</p></div>
                            <div class="col-md-6">
                                <h4>{{ messages.t('profile.previewOwner') }}</h4>
                                <p v-if="workflow.profile.owner?.kind === 'account'">{{ workflow.profile.owner.name }} ({{ workflow.profile.owner.username }} | {{ workflow.profile.owner.email }})</p>
                                <p v-else-if="workflow.profile.owner?.kind === 'guest'">{{ workflow.profile.owner.username }} ({{ workflow.profile.owner.email || '-' }})</p>
                                <p v-else>{{ messages.t('profile.previewNoOwner') }}</p>
                            </div>
                            <div class="col-md-6"></div>
                        </div>
                        <PermissionChangeReview :report="workflow.consequences" :presentation="reviewPresentation"
                            :effective-labels="reviewLabels.effective" :responsibility-labels="reviewLabels.responsibilities" informational />
                    </template>
                    <p v-else class="lead text-center mb-4"><i class="bi bi-exclamation-diamond-fill me-1" aria-hidden="true"></i>{{ messages.t(workflow.kind === 'deactivate' ? 'profile.deactivateIntro' : 'profile.deleteAccountIntro') }}</p>
                    <!-- Field names and layout stay mounted; JSON commands retain the same mounted document. -->
                    <form id="forgotForm" class="row gy-3 justify-content-center" @submit="submitWorkflow">
                        <div v-if="workflow.kind === 'preview'" class="col-md-6">
                            <input id="token" class="form-control text-bg-dark" type="text" name="token" :value="workflow.token" hidden />
                        </div>
                        <FormField v-else :id="field.name" v-model="value" class="col-md-6" :name="field.name" required
                            :label="messages.t(field.label)" :label-icon="field.icon" :placeholder="messages.t(field.placeholder)"
                            :disabled="!!removalReviewOwner?.busy" />
                        <div v-if="controlRemovalReview" class="col-12">
                            <PermissionAssociationReview ref="removalReviewOwner" :report="currentRemovalReview?.report"
                                :presentation="reviewPresentation" :effective-labels="reviewLabels.effective"
                                :responsibility-labels="reviewLabels.responsibilities" :blocked="!workflowAction.isAvailable()"
                                :refresh="requestRemovalReview">
                                <div class="d-grid gap-2 mt-2">
                                    <ActionButton type="submit" variant="danger" :state="workflowAction">
                                        <i class="bi bi-trash me-1" aria-hidden="true"></i>{{ submitLabel }}
                                    </ActionButton>
                                    <ActionButton variant="outline-light" @click="retirePreview">{{ messages.t('common.cancel') }}</ActionButton>
                                </div>
                            </PermissionAssociationReview>
                        </div>
                        <div v-if="!currentRemovalReview" class="col-12 d-grid mt-2">
                            <ActionButton type="submit" :variant="confirmingTransfer ? 'warning' : 'primary'" :state="workflowAction">
                                <i class="bi me-1" :class="confirmingTransfer ? 'bi-exclamation-triangle' : 'bi-binoculars'" aria-hidden="true"></i>{{ submitLabel }}
                            </ActionButton>
                        </div>
                        <div class="col-12 text-center mt-3"><RouterLink class="text-decoration-none" :to="back"><i class="bi bi-arrow-left-circle me-1" aria-hidden="true"></i>{{ messages.t('profile.backHome') }}</RouterLink></div>
                    </form>
                </template>
            </div>
        </section>
    </template>
</template>
