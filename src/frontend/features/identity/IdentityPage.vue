<script setup lang="ts">

/**
 * Owns account/Guest sign-in, registration, password recovery/reset, activation and Guest mail-recovery presentation.
 * Shared identity-page admission selects configured local/provider entry and safe return paths; validated
 * document/command denials take precedence over a generic shell redirect. The mounted form alone owns
 * credentials and unfinished text. Registration/reset share generated Unicode/UTF-8 password policy,
 * while Login retains its distinct existing credential/native rules. Reset-token reads use one-time
 * document admission and cancellation/current-actor fences; confirmed completion cannot be reconstructed
 * from URL alone. Shared command/identity/navigation owners retain finality, unknown delivery and
 * read-only recovery. Server owners retain credential validation, token consumption, account/mail
 * effects and Session transitions; client labels and local field validity never confer those authorities.
 */



import {uuidKey} from '../../../common/lib/uuid';
import type {
    IdentityResultContract,
    MutationResultContract,
    PasswordResetCheckContract,
    ProblemContract,
} from '../../../types/shared/ApiSchemas';
import {
    fieldAttributes as registrationFields,
} from '../../../../.generated/api/v1/browser/validateRegistrationInput.mjs';
import {fieldAttributes as loginFields} from '../../../../.generated/api/v1/browser/validateLoginInput.mjs';
import {computed, onMounted, reactive, ref, shallowRef, watch} from 'vue';
import {RouterLink, useRoute, useRouter} from 'vue-router';
import type {WatchCallback} from 'vue';
import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {FrontendIdentityOperation} from '../../../types/shared/IdentityPresentationTypes';

import {useActionState, useFrontend} from '../../app/context';
import {useCommand} from '../../composables/commands/command';
import {problemMessage, useReadRetry, useReadRetryAt} from '../../composables/commands/feedback';
import {usePageTitle} from '../../composables/navigation/pageTitle';
import {completeIdentityEntry, completePageEntry, useConfirmedNavigation} from '../../composables/navigation/pageEntry';
import FormField from '../../components/forms/FormField.vue';
import ActionButton from '../../components/feedback/ActionButton.vue';
import CommandFeedback from '../../components/feedback/CommandFeedback.vue';
import PageMessage from '../../components/feedback/PageMessage.vue';
import LoadingSkeleton from '../../components/feedback/LoadingSkeleton.vue';
import {ApiFailure} from '../../app/transport/errors';
import {ObsoleteRequestError} from '../../app/transport/errors';
import {
    frontendDocumentUrl, frontendIdentityMessageFeedback, frontendIdentityPageEntry, frontendIdentityProblemKey,
    isNewPasswordValid, passwordCriteria, safeFrontendReturn,
} from '../../../common/lib/frontendIdentity';
import {newPasswordPolicy} from '../../../common/generated/passwordPolicy';
import {isPlainMessageKey} from '../../../common/localization/translator';

const context = useFrontend();
const {messages} = context;
const route = useRoute();
const router = useRouter();
const confirmedNavigation = useConfirmedNavigation();
const mode = computed(
    () => route.meta.identityMode as FrontendIdentityOperation,
);
const next = computed(() => safeFrontendReturn(route.query.next));
const initialBootstrap = context.initialDocumentFor(route.fullPath);

// New-password admission is shared by registration/reset. Login keeps accepting
// the exact existing credential without imposing the new-password policy.
// Passwords belong only to this mounted form; neither bootstrap nor persistent recovery stores them.
const fields = reactive({
    username: '',
    password: '',
    passwordRepeat: '',
    displayname: '',
    email: '',
});

// Preserve Login's current browser presentation independently of new-password
// code-point/byte policy. The Login API keeps its own existing admission.
const loginPasswordMinLength = 8;
const finished = ref(!!initialBootstrap?.identityFeedback && frontendIdentityMessageFeedback.includes(initialBootstrap.identityFeedback));

// Signup completion stays on this visit's existing message surface. SMTP failure
// changes its advisory text, never its confirmed account-creation outcome.
const registrationEmailFailed = ref(false);
const finishedMessage = computed(() => mode.value === 'register'
    ? registrationEmailFailed.value ? 'auth.registeredEmailFailed' : 'auth.registered'
    : mode.value === 'forgot' ? 'auth.resetSent' : 'auth.resetDone');
const identityConfigurationProblem = shallowRef<ProblemContract | null>(null);

// A URL is not evidence that a command succeeded. Enhanced completion is an in-memory
// receipt scoped to its actor and exact destination. Returning after another
// committed visit cannot reconstruct that old success from a URL alone.
const pageCompleted = computed(() => {
    const completion = context.pageCompletion.value;
    const messageKey = mode.value === 'recovery' ? 'auth.recoverySent'
        : mode.value === 'reset' ? 'auth.resetDone' : null;
    return messageKey !== null && completion !== null
        && completion.context === context.session.value?.context
        && frontendDocumentUrl(completion.destination) === frontendDocumentUrl(route.fullPath) && completion.messageKey === messageKey;
});
const showPasswordCriteria = ref(false);
const newPasswordMode = computed(() => mode.value === 'register' || mode.value === 'reset');
const criteria = computed(() => passwordCriteria(fields.password));
const newPasswordValid = computed(() => isNewPasswordValid(fields.password));
const newPasswordReady = computed(() => newPasswordValid.value && fields.password === fields.passwordRepeat);
const passwordState = computed(() => newPasswordMode.value && fields.password
    ? newPasswordValid.value ? 'valid' as const : 'invalid' as const : undefined);
const repeatState = computed(() => newPasswordMode.value && (fields.password || fields.passwordRepeat)
    ? fields.password === fields.passwordRepeat ? 'valid' as const : 'invalid' as const : undefined);
const sessionRetryAvailable = useReadRetry(() => context.sessionRead.value.error);
const command = useCommand(context.refreshSession, true, {dirty: isDirty,
    unknownMessage: 'auth.leaveUnknown', problemKey: identityProblemKey,
    recoveryEligible: () => sessionRetryAvailable.value});
const reconciling = command.recovering;

// The recovery form shares command protection with sign-in, but has its own
// initiating button and pending presentation.
const recoveringAccess = ref(false);

// The two mounted forms share one command lease. Only the submitted form owns
// pending focus; the other form retains its existing disabled-only fence.
const submittingIdentity = computed(() => command.pending.value && !recoveringAccess.value);
const submittingRecovery = computed(() => command.pending.value && recoveringAccess.value);
const formLocation = computed(() => {

    // A new return destination is a new form visit, even when Vue reuses its
    // component. Locale presentation and fragment movement retain the current draft.
    const {locale: _locale, ...query} = route.query;
    return router.resolve({path: route.path, query}).fullPath;
});
watch(() => [mode.value, formLocation.value], resetForm);

/**
 * Report any entered identity field while this visit has no local or retained confirmed completion.
 * Password-only, username-only and recovery-email drafts share the same departure
 * protection. This predicate does not normalize credentials, validate identity or infer
 * command success from a destination URL.
 */
function isDirty(): boolean {
    return !finished.value && !pageCompleted.value && Object.values(fields).some(Boolean);
}

/**
 * Release the old form after its committed mode/return-destination change passes route guards.
 * Acknowledge local command state, clear fields/completion/configuration presentation
 * and reset password guidance. An admitted browser activation visit retains its existing
 * explicit submit lifecycle; cancelled navigation never reaches this watcher.
 */
function resetForm(): void {
    command.acknowledge();
    clearFields();
    finished.value = false;
    registrationEmailFailed.value = false;
    identityConfigurationProblem.value = null;
    showPasswordCriteria.value = false;
    if (mode.value === 'activate' && context.browser && !identityDenial.value) void submit();
}

/**
 * Release all mounted identity credentials and other text fields together after accepted departure or confirmed submission.
 * Restore empty username/password/repetition/display-name/email without touching saved
 * accounts or Session state. Callers own release timing; local validation or unknown
 * delivery does not become permission to erase an unfinished secret here.
 */
function clearFields(): void {
    Object.assign(fields, {username: '', password: '', passwordRepeat: '', displayname: '', email: ''});
}

/**
 * Release password/repetition only for an actual confirmed ApiFailure rejection belonging to current captured scope.
 * Retain other form input and promote a validated disabled-local-login problem into this
 * visit's full admission error presentation. Local validation, obsolete responses and
 * unconfirmed delivery do not enter this secret-clearing path.
 */
function acceptIdentityRejection(failure: unknown, scope: FrontendRequestScope): void {
    if (!(failure instanceof ApiFailure) || !failure.confirmedRejection || !context.isCurrent(scope)) return;
    fields.password = '';
    fields.passwordRepeat = '';
    if (failure.problem?.code === 'LOCAL_LOGIN_DISABLED') identityConfigurationProblem.value = failure.problem;
}
const initialDocument = computed(() => context.initialDocumentFor(route.fullPath));
const configuredEntry = computed(() => context.session.value
    ? frontendIdentityPageEntry(mode.value, context.session.value.shell, next.value) : {kind: 'render' as const});

// A trusted GET denial belongs to this visit. Do not redirect a rejected entry
// merely because its configured counterpart normally enters an external provider.
const needsOidc = computed(() => initialDocument.value?.pageEntry?.kind !== 'denied'
    && !initialDocument.value?.identityProblem && configuredEntry.value.kind === 'redirect');

// Initial document/command denials take precedence over a shell's configured GET
// entry. This keeps a rejected entry on its complete error presentation instead
// of redirecting it to a provider or reopening a form under different settings.
const identityDenial = computed(() => {
    const entry = initialDocument.value?.pageEntry;
    if (entry?.kind === 'denied') {
        return messages.value.t(isPlainMessageKey(entry.messageKey) ? entry.messageKey : 'common.error');
    }
    const initial = initialDocument.value?.identityProblem;
    if (initial) return problemMessage(messages.value, initial, identityProblemKey);

    // Configuration may change after the page shell was read. Its validated command
    // rejection still owns the same complete Error document instead of an inline form.
    if (identityConfigurationProblem.value) {
        return problemMessage(messages.value, identityConfigurationProblem.value, identityProblemKey);
    }
    if (mode.value === 'error') return messages.value.t('common.error');
    if (configuredEntry.value.kind === 'denied') return messages.value.t(
        isPlainMessageKey(configuredEntry.value.messageKey) ? configuredEntry.value.messageKey : 'common.error');
    return null;
});

/**
 * Hand off to the configured document provider entry only for a requested browser redirect outcome.
 * Use the already selected shared admission URL rather than reproducing OIDC protocol
 * logic. This navigation issues no local identity command and ordinary trusted denial
 * precedence is decided before the watcher requests the handoff.
 */
function enterConfiguredProvider(redirect: boolean): void {
    const entry = configuredEntry.value;
    if (redirect && context.browser && entry.kind === 'redirect') window.location.assign(entry.url);
}
watch(needsOidc, enterConfiguredProvider, {immediate: true});

const resetAdmission = shallowRef<PasswordResetCheckContract | ProblemContract | null>(null);

// Keep the actual read failure so server cooldowns and validated diagnostics survive
// presentation. A boolean would allow enabled Retry while the transport still waits.
const resetReadFailure = shallowRef<Error | null>(null);
const resetRetryAvailable = useReadRetry(() => resetReadFailure.value);
const resetRetryAt = useReadRetryAt(() => resetReadFailure.value, resetRetryAvailable);
const resetAttempt = ref(0);
let usedInitialReset = false;

// Only this exact initial route may consume the server admission. Reused Vue routes
// must obtain their own read, and an obsolete token response cannot reveal a form.
watch(() => [mode.value, route.params.token, initialDocument.value, context.epoch.value, context.ready.value, resetAttempt.value, pageCompleted.value],
    refreshResetAdmission, {immediate: true});
watch(context.readsReady, resumeResetAdmission);

/**
 * Resume a reset route opened during bootstrap only when read admission becomes ready and no result/failure exists.
 * Advance its local read-attempt trigger for the ordinary watcher; retain any existing
 * admission and mounted password draft during Session revalidation. This callback neither
 * consumes the reset token nor resubmits a password command.
 */
function resumeResetAdmission(admitted: boolean): void {
    if (admitted && mode.value === 'reset' && !resetAdmission.value && !resetReadFailure.value) resetAttempt.value++;
}

/**
 * Read current reset-token admission for the watched route with an owned cancellation/current-actor fence.
 * Register cleanup before retiring prior result/error state, use matching initial
 * document evidence once and preserve exact confirmed success without rechecking a
 * consumed token. Later reads distinguish validated denial from cooldown/transport
 * failure; obsolete responses cannot reopen another token's form.
 */
async function refreshResetAdmission(_value: unknown, _previous: unknown, onCleanup: Parameters<WatchCallback>[2]): Promise<void> {
    const abort = new AbortController();
    let current = true;

    /**
     * Retire only the enclosing reset-admission watch invocation and abort its owned request.
     * The current flag prevents late result/error adoption after route or dependency
     * replacement. This cleanup neither consumes a token nor cancels an admitted password
     * write, and it provides no rollback or command-retry evidence.
     */
    function cancelRead(): void {
        current = false;
        abort.abort();
    }
    onCleanup(cancelRead);
    resetAdmission.value = null;
    resetReadFailure.value = null;

    // Use bootstrap only for its own first route. Later tokens and retry attempts read again.
    // A confirmed command has already consumed the token. Its exact message receipt
    // is the presentation authority; a new token check would incorrectly replace Success.
    if (mode.value !== 'reset' || identityDenial.value || pageCompleted.value) return;
    if (!usedInitialReset && initialDocument.value?.passwordReset) {
        usedInitialReset = true;
        resetAdmission.value = initialDocument.value.passwordReset;
        return;
    }
    if (!context.browser || !context.mayRead()) return;

    const scope = context.capture();
    try {
        const admission = await context.api.checkPasswordReset(String(route.params.token), scope, abort.signal);
        if (current && context.isCurrent(scope)) resetAdmission.value = admission;
    } catch (error) {
        if (!current || error instanceof ObsoleteRequestError || !context.isCurrent(scope)) return;
        if (error instanceof ApiFailure && error.confirmedRejection && error.problem && error.status !== 429) resetAdmission.value = error.problem;
        else resetReadFailure.value = error instanceof Error ? error : new Error('Password reset admission was unavailable.');
    }
}

const resetAllowed = computed(() => !!resetAdmission.value && 'valid' in resetAdmission.value);
const resetDenial = computed(() => {
    if (resetReadFailure.value) return messages.value.t('state.loadFailed');
    const problem = resetAdmission.value;
    if (!problem || !('code' in problem)) return null;
    return problemMessage(messages.value, problem, identityProblemKey);
});
const blocked = computed(() => command.action.disabled.value || !!confirmedNavigation.target.value);
const resetRetryAction = useActionState({eligible: mayRetryReset});

/**
 * Permit explicit reset-admission retry only with current read/cooldown admission and a retained read failure.
 * The action increments a watch trigger rather than dispatching mutation. Validated
 * denial and confirmed completion retain separate presentation, and this predicate
 * changes no token, password input or saved identity.
 */
function mayRetryReset(): boolean {
    return context.mayRead() && resetRetryAvailable.value && !!resetReadFailure.value;
}

/**
 * Trigger another read-only reset-token admission attempt only when its dedicated action is available.
 * Reuse the watcher cancellation/scope/cooldown path instead of consuming the token
 * or replaying password submission. Failed or obsolete reads keep their real outcome
 * with the admission owner and do not prove the password command failed.
 */
function retryResetAdmission(): void {
    if (resetRetryAction.isAvailable()) resetAttempt.value++;
}

/**
 * Reconcile current identity authority through shared protected Session-read recovery.
 * Keep pending/unknown command outcomes and mounted input under the existing owner.
 * This deliberate read never repeats mail, registration, token activation or sign-in,
 * and an unchanged Session is not proof of noncompletion.
 */
async function refreshIdentityState(): Promise<void> {
    await command.recover();
}

/**
 * Select this form operation's established local message key from a supplied validated API problem code.
 * Reuse the shared server/browser identity presentation mapping for initial denials and
 * enhanced commands. No exception prose or submitted credential becomes a message key,
 * and choosing wording changes no status, authority or persistence outcome.
 */
function identityProblemKey(problem: ProblemContract) {
    return frontendIdentityProblemKey(mode.value, problem.code);
}

// Page and submit presentation share one definition per existing identity form.
// Keeping label/icon choices together keeps each form definition explicit and reviewable.
const signInPresentation = {title: 'app.login', icon: 'bi-box-arrow-in-right',
    submit: 'app.login', submitIcon: 'bi-box-arrow-in-right'} as const;
const presentations = {
    login: signInPresentation,
    'guest-login': signInPresentation,
    register: {title: 'app.register', icon: 'bi-person-plus-fill', submit: 'app.register', submitIcon: 'bi-check-lg'},
    forgot: {title: 'auth.forgotTitle', documentTitle: 'auth.forgotDocumentTitle', icon: 'bi-lock-fill', submit: 'auth.sendReset', submitIcon: 'bi-send-check'},
    reset: {title: 'auth.resetTitle', documentTitle: 'auth.resetDocumentTitle', icon: 'bi-shield-lock-fill', submit: 'auth.changePassword', submitIcon: 'bi-check-lg'},
    activate: {title: 'auth.activationTitle', icon: 'bi-box-arrow-in-right',
        submit: 'auth.activationTitle', submitIcon: 'bi-box-arrow-in-right'},
    error: {title: 'common.errorTitle', icon: 'bi-box-arrow-in-right',
        submit: 'common.errorTitle', submitIcon: 'bi-box-arrow-in-right'},
    oidc: signInPresentation,
    recovery: {title: 'auth.recoveryTitle', icon: 'bi-envelope',
        submit: 'auth.requestAccess', submitIcon: 'bi-box-arrow-in-right'},
} as const;
const presentation = computed(() => presentations[mode.value]);

// Confirmed completion owns the success page; a current validated denial owns
// Error. Ordinary form labels are the fallback only while neither result applies.
const resultTitle = computed(() => {
    if (identityDenial.value || mode.value === 'reset' && resetDenial.value) return messages.value.t('common.errorTitle');
    if (pageCompleted.value) return messages.value.t('common.successTitle');
    if (finished.value) return messages.value.t(mode.value === 'register' ? 'common.infoTitle' : 'common.successTitle');
    return undefined;
});
const title = computed(() => resultTitle.value ?? messages.value.t(presentation.value.title));

// Recovery documents have their own titles; their visible form headings
// remain conversational. Confirmed/denied outcomes still share one result title.
const documentTitle = computed(() => resultTitle.value ?? messages.value.t(
    'documentTitle' in presentation.value ? presentation.value.documentTitle : presentation.value.title));

// Semantic denial identity renews a full message; translation alone changes its
// presentation. Initial page entries, configured denial and reset checks retain
// their existing owners instead of comparing translated text or inventing receipts.
const denialReceipt = computed(() => {
    const initial = initialDocument.value;
    if (initial?.pageEntry?.kind === 'denied') return initial.pageEntry.messageKey;
    if (initial?.identityProblem) return initial.identityProblem.code;
    if (identityConfigurationProblem.value) return identityConfigurationProblem.value.code;
    if (configuredEntry.value.kind === 'denied') return configuredEntry.value.messageKey;
    const reset = resetAdmission.value;
    return reset && 'code' in reset ? reset.code : mode.value;
});
usePageTitle(documentTitle);
const titleIcon = computed(() => presentation.value.icon);
const submitLabel = computed(() => messages.value.t(presentation.value.submit));
const submitIcon = computed(() => presentation.value.submitIcon);

/**
 * Dispatch one currently admitted identity form after shared blocking and operation-specific local validation.
 * Registration/reset require the generated new-password policy and matching repetition;
 * Login/Guest login retain separate existing credential admission. Confirmed sign-in
 * uses shared identity completion, while confirmed registration/mail/reset release input
 * and activation retains navigation to Login. Unknown delivery never automatically
 * replays a consumed token, created account or mail operation.
 */
async function submit(): Promise<void> {

    // A confirmed command awaiting destination delivery can only retry navigation.
    // The shared receipt survives the private view's identity-driven remount.
    if (blocked.value || finished.value) return;
    if (identityDenial.value || needsOidc.value || mode.value === 'reset' && !resetAllowed.value) return;
    if (newPasswordMode.value && !newPasswordReady.value) {

        // Both new-password forms use the same policy and retain unsent secrets
        // for correction. Only an actual server rejection clears those secrets.
        showPasswordCriteria.value = !newPasswordValid.value;
        command.setError(showPasswordCriteria.value ? 'auth.passwordRequirements' : 'auth.passwordMismatch', 'transient');
        return;
    }
    if (mode.value === 'login' || mode.value === 'guest-login') {
        const origin = route.fullPath;
        const destination = next.value;
        const result = await command.run(signIn, false);
        if (result) {
            clearFields();
            await completeIdentityEntry(context, router, result,
                {kind: 'redirect', url: destination, notice: {kind: 'success', messageKey: 'auth.loginDone'}}, origin, confirmedNavigation);
        }
        return;
    }
    const result = await command.run(submitIdentityForm, false);
    if (result) {

        // The generated receipt confirms registration independently of mail
        // acceptance. Release credentials once and never replay a completed form.
        if (mode.value === 'register') {
            registrationEmailFailed.value = 'emailDelivery' in result && result.emailDelivery === 'failed';
        }
        finished.value = mode.value !== 'activate';
        clearFields();
        if (mode.value === 'activate') {

            // Activation consumes a token. Delivery failure can retry the confirmed
            // login destination only; it must never run activation a second time.
            const destination = router.resolve({path: '/users/login', query: {next: next.value}}).fullPath;
            await confirmedNavigation.navigate(destination, context.capture(), route.fullPath,
                {kind: 'success', messageKey: 'auth.activated'});
        }
    }
}

/**
 * Perform account credentials or route-bound Guest bearer sign-in under the supplied captured command scope.
 * Return the actual identity result; an awaited confirmed rejection invokes current-
 * scope secret release before propagating unchanged. The server owns credential/token
 * validation and Session transition, with no local identity guess or retry.
 */
async function signIn(scope: FrontendRequestScope): Promise<IdentityResultContract> {
    try {
        if (mode.value === 'guest-login') {
            return await context.api.guestLogin({guestId: uuidKey(String(route.params.guestId)), token: String(route.params.token)}, scope);
        }
        return await context.api.login({username: fields.username, password: fields.password, next: next.value}, scope);
    } catch (failure) {
        acceptIdentityRejection(failure, scope);
        throw failure;
    }
}

/**
 * Dispatch this form's registration, reset-mail, activation or password-reset operation under shared command scope.
 * Await inside the rejection boundary so actual current confirmed failures release
 * secrets. An invalid reset token retires its admitted form, while unknown delivery
 * remains unresolved. The API/server retain account creation, mail and token effects;
 * this adapter does not normalize passwords or automatically replay them.
 */
async function submitIdentityForm(scope: FrontendRequestScope) {
    try {

        // Await inside this boundary so every confirmed server rejection releases secrets.
        // Returning an unawaited promise would bypass the redisplay handling below.
        if (mode.value === 'register') {
            return await context.api.register({
                username: fields.username,
                displayname: fields.displayname,
                email: fields.email,
                password: fields.password,
                password_repeat: fields.passwordRepeat,
                next: next.value,
            }, scope);
        }
        if (mode.value === 'forgot') {
            return await context.api.forgotPassword({username: fields.username, next: next.value}, scope);
        }
        if (mode.value !== 'reset') return await context.api.activate({token: String(route.params.token)}, scope);

        // Another client may consume the token after admission. A known denial immediately
        // closes this form, while transport failures keep the command's outcome unknown.
        return await context.api.resetPassword({token: String(route.params.token), password: fields.password,
            confirmPassword: fields.passwordRepeat}, scope);
    } catch (failure) {
        if (failure instanceof ApiFailure && failure.problem?.code === 'TOKEN_INVALID' && context.isCurrent(scope)) {
            resetAdmission.value = failure.problem;
        }
        acceptIdentityRejection(failure, scope);
        throw failure;
    }
}

/**
 * Send one Guest recovery-mail command from the current mounted form when unblocked.
 * Capture scope/origin and keep its distinct initiating-button lifetime through finally.
 * Confirmed delivery releases input and completes the existing success destination;
 * rejection or unknown delivery retains values and never resends mail during navigation recovery.
 */
async function recover(): Promise<void> {
    if (blocked.value) return;
    const scope = context.capture();
    const origin = route.fullPath;
    recoveringAccess.value = true;
    try {

        // The receipt controls whether input may be released. Destination
        // recovery never resends a mail request with uncertain delivery.
        if (await command.run(requestRecovery, false)) {
            clearFields();
            await completePageEntry(context, router, '/guest/recovery',
                'auth.recoverySent', 'success', scope, origin, confirmedNavigation);
        }
    } finally { recoveringAccess.value = false; }
}

/**
 * Dispatch the current displayed recovery email and safe return destination under command-provided scope.
 * Retain this form's existing email spelling rather than imposing another component's
 * normalizer. The actual recovery API owns lookup/mail policy, while the enclosing
 * command owns input release, feedback and confirmed destination handling.
 */
function requestRecovery(scope: FrontendRequestScope): Promise<MutationResultContract> {
    return context.api.recoverGuest({email: fields.email, next: next.value}, scope);
}
onMounted(() => {
    if (mode.value === 'activate' && !identityDenial.value) void submit();
});
</script>

<template>
    <PageMessage v-if="identityDenial || (mode === 'reset' && resetDenial)" kind="error"
        :renewal="denialReceipt"
        :message="identityDenial || resetDenial || ''" :transient="!!identityDenial || !resetReadFailure"
        :read-error="identityDenial ? undefined : resetReadFailure" :retry-at="identityDenial ? undefined : resetRetryAt"
        :action="resetReadFailure && !identityDenial ? {state: resetRetryAction, label: messages.t('common.retry')} : undefined"
        @action="retryResetAdmission" />
    <PageMessage v-else-if="finished" :kind="mode === 'register' ? 'info' : 'success'" :message="messages.t(finishedMessage)" />
    <PageMessage v-else-if="pageCompleted" kind="success" :renewal="context.pageCompletion.value"
        :message="messages.t(mode === 'reset' ? 'auth.resetDone' : 'auth.recoverySent')" />
    <template v-else>

        <!-- Identity validation and activation feedback occupy the same shared region
             above the form card as account pages. Keep it outside the form. -->
        <CommandFeedback :feedback="command.feedback" part="error" error-kind="danger"
            :disabled="command.pending.value || command.recovering.value" />
        <section class="card bg-dark text-white mb-3">
            <h1 class="card-header text-center">
                <i class="bi me-2" :class="titleIcon" aria-hidden="true"></i>{{ title }}
            </h1>
            <div class="card-body">

                <!-- After initial JavaScript initialization, only admission-dependent
                     fields wait. Errors retain their existing presentation owner. -->
                <LoadingSkeleton v-if="needsOidc || mode === 'reset' && !resetAllowed"
                    v-bind="route.meta.loadingSkeleton" />
                <CommandFeedback :feedback="command.feedback" part="uncertain"
                    :action="{state: command.recoveryAction, label: messages.t('common.refresh'), class: 'ms-2'}"
                    @action="refreshIdentityState">
                    <template #uncertain>{{ ' ' + messages.t('auth.unconfirmedRequest') }}</template>
                </CommandFeedback>
                <template v-if="mode === 'login' && !needsOidc"
                    ><h2 class="text-center">{{ messages.t('auth.loginIntroTitle') }}</h2>
                    <p class="text-center">{{ messages.t('auth.loginIntro') }}</p></template
                >
                <p v-if="mode === 'forgot'" class="lead text-center mb-4"><i class="bi bi-envelope-at-fill me-1" aria-hidden="true"></i>{{ messages.t('auth.forgotIntro') }}</p>
                <form v-if="mode !== 'recovery' && !needsOidc && (mode !== 'reset' || resetAllowed)" class="row gy-3 justify-content-center"
                    @submit.prevent="submit">
                    <template v-if="context.session.value?.shell.localLoginEnabled || mode === 'guest-login'">

                        <!-- Registration name limits count Unicode code points in the
                             shared generated validator. Native maxlength counts UTF-16
                             units and would reject valid supplementary characters;
                             Login retains its separate existing native bound. -->
                        <FormField
                            v-if="['login', 'register', 'forgot'].includes(mode)"
                            id="username"
                            v-model="fields.username"
                            class="col-md-6"
                            :label="messages.t(mode === 'forgot' ? 'auth.recoveryUsernameOrEmail' : mode === 'login' ? 'auth.usernameOrEmail' : 'auth.username')"
                            label-icon="bi-person-circle"
                            :placeholder="messages.t(mode === 'register' ? 'auth.chooseUsername' : mode === 'forgot' ? 'auth.forgotUsernamePlaceholder' : 'auth.usernamePlaceholder')"
                            required
                            :max-length="mode === 'login' ? loginFields.username.maxLength : undefined"
                            autocomplete="username"
                            :disabled="blocked"
                            :pending="submittingIdentity"
                        />
                        <FormField
                            v-if="mode === 'register'"
                            id="displayname"
                            v-model="fields.displayname"
                            class="col-md-6"
                            :label="messages.t('auth.displayName')"
                            label-icon="bi-person-circle"
                            :placeholder="messages.t('auth.chooseDisplayName')"
                            required
                            autocomplete="nickname"
                            :disabled="blocked"
                            :pending="submittingIdentity"
                        />
                        <FormField
                            v-if="mode === 'register'"
                            id="email"
                            v-model="fields.email"
                            class="col-md-6"
                            :label="messages.t('auth.email')"
                            label-icon="bi-envelope"
                            :placeholder="messages.t('auth.accountEmailPlaceholder')"
                            type="email"
                            required
                            :max-length="registrationFields.email.maxLength"
                            autocomplete="email"
                            :disabled="blocked"
                            :pending="submittingIdentity"
                        />
                        <FormField
                            v-if="['login', 'register', 'reset'].includes(mode)"
                            id="password"
                            v-model="fields.password"
                            class="col-md-6"
                            :label="messages.t(mode === 'reset' ? 'auth.newPassword' : 'auth.password')"
                            :label-icon="mode === 'reset' ? 'bi-key-fill' : 'bi-shield-lock'"
                            :placeholder="mode === 'login' ? undefined : messages.t('auth.passwordPlaceholder', {
                                min: newPasswordPolicy.minLength, max: newPasswordPolicy.maxUtf8Bytes})"
                            :state="passwordState"
                            :described-by="newPasswordMode && showPasswordCriteria ? 'password-info' : undefined"
                            @focus="showPasswordCriteria = newPasswordMode"
                            @blur="showPasswordCriteria = newPasswordMode && !newPasswordValid"
                            type="password"
                            required
                            :min-length="mode === 'login' ? loginPasswordMinLength : undefined"
                            :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
                            :disabled="blocked"
                            :pending="submittingIdentity"
                        >
                            <small v-if="newPasswordMode && showPasswordCriteria" id="password-info" class="form-text">
                                <ul class="list-unstyled mb-0 mt-1">
                                    <li v-for="criterion in (['length', 'bytes'] as const)" :key="criterion" class="small" :class="criteria[criterion] ? 'text-success' : 'text-danger'">
                                        <i class="bi" :class="criteria[criterion] ? 'bi-check-circle-fill' : 'bi-x-circle'" aria-hidden="true"></i>
                                        {{ criterion === 'length'
                                            ? messages.t('auth.passwordLength', {min: newPasswordPolicy.minLength})
                                            : messages.t('auth.passwordByteLimit', {max: newPasswordPolicy.maxUtf8Bytes}) }}
                                    </li>
                                </ul>
                            </small>
                        </FormField>
                        <FormField
                            v-if="['register', 'reset'].includes(mode)"
                            id="password-repeat"
                            :name="mode === 'reset' ? 'confirmPassword' : 'password_repeat'"
                            v-model="fields.passwordRepeat"
                            class="col-md-6"
                            :label="messages.t(mode === 'reset' ? 'auth.confirmPassword' : 'auth.repeatPassword')"
                            :label-icon="mode === 'reset' ? 'bi-key' : 'bi-shield-lock'"
                            :placeholder="mode === 'reset' ? messages.t('auth.repeatPlaceholder') : undefined"
                            :state="repeatState"
                            :described-by="repeatState === 'invalid' ? 'password-repeat-info' : undefined"
                            type="password"
                            required
                            autocomplete="new-password"
                            :disabled="blocked"
                            :pending="submittingIdentity"
                        ><div v-if="repeatState === 'invalid'" id="password-repeat-info" class="invalid-feedback d-block">{{ messages.t('auth.passwordMismatch') }}</div></FormField>
                        <div v-if="mode === 'register'" class="col-md-6"></div>
                        <div class="d-grid mt-2" :class="['forgot', 'reset'].includes(mode) ? 'col-12' : 'col-12 col-sm-6'">
                            <ActionButton
                                type="submit"
                                variant="success"
                                :pending="submittingIdentity"
                                :disabled="blocked || newPasswordMode && !newPasswordReady"
                                ><i class="bi me-1" :class="submitIcon" aria-hidden="true"></i>{{ submitLabel }}</ActionButton
                            >
                        </div>
                        <div v-if="['forgot', 'reset'].includes(mode)" class="col-12 text-center mt-3">
                            <RouterLink class="text-decoration-none" :to="{path: '/users/login', query: {next}}"><i class="bi bi-arrow-left-circle me-1" aria-hidden="true"></i>{{ messages.t('auth.backLogin') }}</RouterLink>
                        </div>
                    </template>
                    <p v-else class="text-center">{{ messages.t('auth.loginDisabled') }}</p>
                    <div
                        v-if="context.session.value?.shell.oidcEnabled && ['login', 'register'].includes(mode)"
                        class="col-12 col-sm-6 d-grid mt-2"
                    >
                        <a
                            class="btn btn-primary"
                            :href="'/users/oidc/login?next=' + encodeURIComponent(next)"
                            ><i class="bi bi-person-vcard me-1" aria-hidden="true"></i>{{
                                messages.t('auth.oidcLogin', {provider: context.session.value.shell.oidcName})
                            }}</a
                        >
                    </div>
                    <div
                        v-if="mode === 'login' && context.session.value?.shell.localLoginEnabled"
                        class="col-6 text-center mt-3"
                    >
                        <RouterLink
                            class="text-decoration-none"
                            :to="{path: '/users/forgot-password', query: {next}}"
                            ><i class="bi bi-arrow-left-circle me-1" aria-hidden="true"></i
                            >{{ messages.t('auth.forgotPassword') }}</RouterLink
                        >
                    </div>
                </form>

                <!-- Both entry points share the same form, draft and command.
                     A direct recovery visit never starts a provider/login flow. -->
                <template v-if="mode === 'recovery' || mode === 'login' && !needsOidc">
                    <hr v-if="mode === 'login'" />
                    <h2 v-if="mode === 'login'" class="text-center">{{ messages.t('auth.recoveryTitle') }}</h2>
                    <p class="text-center">{{ messages.t('auth.recoveryIntro') }}</p>
                    <form class="row gy-3 justify-content-center" @submit.prevent="recover">
                        <FormField
                            id="recovery-email"
                            name="email"
                            v-model="fields.email"
                            class="col-md-6"
                            :label="messages.t('auth.email')"
                            label-icon="bi-envelope"
                            type="email"
                            required
                            autocomplete="email"
                            :disabled="blocked"
                            :pending="submittingRecovery"
                        />
                        <div class="col-md-6 mt-auto">
                            <div class="d-grid">
                                <ActionButton type="submit" variant="outline-primary" :disabled="blocked"
                                    :pending="submittingRecovery"><i class="bi bi-box-arrow-in-right me-1" aria-hidden="true"></i>{{
                                    messages.t('auth.requestAccess')
                                }}</ActionButton>
                            </div>
                        </div>
                    </form>
                </template>
                <p v-if="finished" class="text-center mt-3">
                    <RouterLink :to="{path: '/users/login', query: {next}}">{{
                        messages.t('auth.backLogin')
                    }}</RouterLink>
                </p>
            </div>
        </section>
    </template>
</template>
