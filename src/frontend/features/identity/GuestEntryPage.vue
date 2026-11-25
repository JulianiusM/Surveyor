<script setup lang="ts">

/**
 * Owns the shared resource Guest-entry form, account alternatives and advisory existing-email choice.
 * The feature injects resource/query identity, admitted entry, destination and actual guest operation;
 * only the explicit Event presentation selects registration-specific guidance/confirmation. Local
 * name/email input stays mounted independently of public title reads. Email discovery may offer
 * recovery but does not block new Guest creation after an ordinary lookup failure. Shared command
 * and confirmed-navigation owners retain identity finality, unknown delivery and read-only recovery
 * without replaying registration/mail. Server owners retain actual Guest admission, email identity,
 * Session transitions and persistence; this component creates no second identity or saved resource projection.
 */



import type {GuestEntryContract, IdentityResultContract, MutationResultContract} from '../../../types/shared/ApiSchemas';
import {fieldAttributes as guestFields} from '../../../../.generated/api/v1/browser/validateGuestRegistrationInput.mjs';
import {computed, reactive, ref, watch} from 'vue';
import {useRoute, useRouter, RouterLink} from 'vue-router';

import type {FrontendRequestScope, FrontendValueGetter} from '../../../types/browser/FrontendUiTypes';
import type {FrontendGuestEntryProps} from '../../../types/browser/FrontendComponentTypes';
import {useQuery} from '@tanstack/vue-query';
import {useActionState, useFrontend} from '../../app/context';
import {useCommand} from '../../composables/commands/command';
import {useReadRetry, useReadRetryAt} from '../../composables/commands/feedback';
import {useQueryAdmission} from '../../app/queries/queryCache';
import {usePageTitle} from '../../composables/navigation/pageTitle';
import {completeIdentityEntry, completePageEntry, useConfirmedNavigation} from '../../composables/navigation/pageEntry';
import FormField from '../../components/forms/FormField.vue';
import ActionButton from '../../components/feedback/ActionButton.vue';
import AppDialog from '../../components/navigation/AppDialog.vue';
import StatusNotice from '../../components/feedback/StatusNotice.vue';
import CommandFeedback from '../../components/feedback/CommandFeedback.vue';
import LoadingSkeleton from '../../components/feedback/LoadingSkeleton.vue';
import {isReadDenial} from '../../app/transport/transport';

const props = defineProps<FrontendGuestEntryProps>();
const context = useFrontend();
const {messages} = context;

// Only the Event caller selects its linked-registration guidance and confirmation.
// Titles and routes never infer this context; admission and commands stay injected.
const eventPresentation = computed(() => props.presentation === 'event');
const permissionLinkPresentation = computed(() => props.presentation === 'permission-link');
const identityLinkAttributes = computed(() => permissionLinkPresentation.value ? {target: '_blank', rel: 'noopener noreferrer'} : {});
const route = useRoute();
const router = useRouter();
const completion = useConfirmedNavigation();
const resourceId = computed(() => props.resourceId);
const next = computed(() => props.destination);
const fields = reactive({name: '', email: ''});
const choiceOpen = ref(false);
const checkingEmail = ref(false);

// Registration and modal mail recovery share the command owner. Keep only the
// initiating presentation tag here; admission, drafts and request lifetime stay
// with the existing lookup and command fences.
const registeringGuest = ref(false);
const entryKey = computed(() => props.queryKey ?? ['permission-link-guest-entry']);
const readAdmission = useQueryAdmission(context, entryKey,
    computed(() => context.hydrated.value && !props.entry && !permissionLinkPresentation.value));
const entry = useQuery({
    queryKey: entryKey,
    ...readAdmission,

    /**
     * Read this Guest form's injected entry/title through the supplied query abort signal and captured current scope.
     * The feature chooses the actual resource API, while shared Query admission/transport own
     * current delivery and failure state. This public entry read neither creates a Guest nor
     * sends recovery mail, and it cannot resolve an earlier unknown identity command.
     */
    queryFn: ({signal}) => {
        if (!props.readEntry) throw new Error('Guest resource entry is unavailable');
        return props.readEntry(context.capture(), signal);
    },
    initialData: initialGuestEntry,
});
const guestEntryDenied = computed(() => !permissionLinkPresentation.value && !props.entry && isReadDenial(entry.error.value));
const guestEntry = computed(() => props.entry ?? (guestEntryDenied.value ? undefined : entry.data.value));
const titleRetryAvailable = useReadRetry(() => entry.error.value);
const titleRetryAt = useReadRetryAt(() => entry.error.value, titleRetryAvailable);
const sessionRetryAvailable = useReadRetry(() => context.sessionRead.value.error);
const command = useCommand(context.refreshSession, true, {
    dirty: isDirty,
    busy: isCheckingEmail,
    unknownMessage: 'auth.leaveUnknown',
    recoveryEligible: () => sessionRetryAvailable.value,
});
const reconciling = command.recovering;

/**
 * Seed entry presentation from explicit feature input or this current document's matching Guest resource.
 * Evaluate document eligibility when Query requests it so a warm/retired visit cannot
 * reuse another actor/resource title. Return undefined for a mismatched resource; seed
 * data grants no Guest creation authority and performs no command or lookup.
 */
function initialGuestEntry(): GuestEntryContract | undefined {
    const initial = context.initialDocumentFor(route.fullPath)?.guestEntry;
    return props.entry ?? (initial?.id === resourceId.value ? initial : undefined);
}

/**
 * Report unfinished Guest identity input when either local name or email has a value.
 * Name-only and email-only drafts receive the same shared departure protection. This
 * predicate changes no normalization, saved Guest or command outcome; it describes the
 * visible local form only and performs no email discovery.
 */
function isDirty(): boolean {
    return !!fields.name || !!fields.email;
}

/**
 * Report whether this form's advisory email lookup is still in flight.
 * The shared command/departure owner uses the flag to protect that ongoing interaction.
 * It does not prove a matching Guest exists or that registration is pending, and reading
 * the flag changes no request, input or identity state.
 */
function isCheckingEmail(): boolean {
    return checkingEmail.value;
}
watch(() => [resourceId.value, next.value], () => {

    // Guards have accepted leaving the previous entity. Preserve its unknown outcome until
    // that commitment, then start a clean guest form for the newly selected entity.
    command.acknowledge();
    Object.assign(fields, {name: '', email: ''});
    choiceOpen.value = false;
});

// The guest document uses its Join wording without an application suffix.
// Its admitted title remains text even when the resource name contains markup.
const entryTitle = computed(() => permissionLinkPresentation.value ? messages.value.t(props.titleKey)
    : messages.value.t('auth.join', {title: guestEntry.value?.title ?? messages.value.t(props.titleKey)}));
usePageTitle(() => entryTitle.value, true);
const blocked = computed(() => checkingEmail.value || command.action.disabled.value
    || completion.pending.value || completion.target.value !== null);
const registrationOffered = computed(() => eventPresentation.value || !guestEntryDenied.value);

// Generic registration requires the current admitted entry at both the form and the advisory-read handoff.
const mayRegister = computed(() => !blocked.value && (permissionLinkPresentation.value || eventPresentation.value || !!guestEntry.value));
const submittingGuest = computed(() => checkingEmail.value || command.pending.value && registeringGuest.value);
const titleRetryAction = useActionState({eligible: mayRetryTitle, pending: () => entry.isFetching.value});

/**
 * Permit a deliberate title retry only without injected entry data and with current read/cooldown admission.
 * The shared action owner adds pending presentation for the actual entry query. This
 * predicate is independent of Guest registration/mail outcome, changes no field value
 * and does not authorize another identity command.
 */
function mayRetryTitle(): boolean {
    return !permissionLinkPresentation.value && !props.entry && context.mayRead() && titleRetryAvailable.value;
}

/**
 * Recover current Guest-form authority through the shared protected identity-read operation.
 * The recovery owner spans Session refresh and any still-current entry read while retaining
 * the command's unknown outcome. A title response alone cannot prove registration failed
 * and this handler never repeats Guest creation or recovery mail.
 */
async function refreshIdentityState(): Promise<void> {
    await command.recover(readGuestAuthority);
}

/**
 * Refetch only this form's current entry/title after its dedicated read action admits the gesture.
 * Preserve mounted name/email values and every independent command receipt. Query owns
 * result/error presentation; retrying a title performs no identity transition, recovery
 * mail or automatic registration replay.
 */
async function retryGuestTitle(): Promise<void> {
    if (!titleRetryAction.isAvailable()) return;
    await entry.refetch();
}

/**
 * Refresh Session authority, then refetch this form's entry only if the supplied recovery-current predicate still holds.
 * The shared read lease owns actor/document/mount fencing across both asynchronous steps.
 * An unchanged Session/title cannot identify a lost registration outcome, so this callback
 * acknowledges no unknown write or speculative Guest absence.
 */
async function readGuestAuthority(_scope: FrontendRequestScope, isCurrent: FrontendValueGetter<boolean>): Promise<void> {
    await context.refreshSession();
    if (!permissionLinkPresentation.value && isCurrent()) await entry.refetch({throwOnError: true});

    // An unchanged session and title cannot identify the lost registration's outcome.
    // The command remains unknown until an actor transition or acknowledged departure.
}

/**
 * Dispatch one deliberate Guest registration after shared blocking and any explicit Event confirmation.
 * Capture origin/destination and initiating-button lifetime, then let the injected operation
 * run under shared scope. Confirmed identity releases input and uses retained identity/
 * navigation completion; rejection or uncertainty preserves input and never replays registration
 * when later bootstrap or destination delivery fails.
 */
async function register(): Promise<void> {
    if (!mayRegister.value) return;
    choiceOpen.value = false;

    // Match the order: advisory email discovery/choice comes first, then
    // Event's configured confirmation. Cancel keeps the draft and starts no command.
    if (eventPresentation.value && !window.confirm(messages.value.t('auth.eventGuestConfirmation'))) return;
    const origin = route.fullPath;
    const destination = next.value;
    registeringGuest.value = true;
    try {
        const result = await command.run(registerIdentity, false);
        if (result) {
            Object.assign(fields, {name: '', email: ''});

            // The shared owner retains confirmed identity/navigation across a failed bootstrap;
            // Retry must complete this journey without replaying guest registration.
            const outcome = permissionLinkPresentation.value ? {kind: 'render' as const}
                : {kind: 'redirect' as const, url: destination, notice: null};
            await completeIdentityEntry(context, router, result, outcome, origin, completion);
        }
    } finally { registeringGuest.value = false; }
}

/**
 * Send the current displayed Guest name and existing trim/lowercase-or-null email normalization to the injected operation.
 * Use only the shared command-provided scope; feature binding owns actual resource identity
 * and server admission. The name is not trimmed here, and this adapter invents no Guest,
 * Session or recovery result and performs no automatic retry.
 */
function registerIdentity(scope: FrontendRequestScope): Promise<IdentityResultContract> {
    return props.registerGuest({username: fields.name,
        email: fields.email.trim().toLowerCase() || null}, scope);
}

/**
 * Handle Guest form submission with optional advisory discovery of the normalized email.
 * Fence lookup adoption by captured current actor scope, open the existing-email choice
 * when found and release the lookup marker in finally. Ordinary discovery failure still
 * allows deliberate new registration; obsolete identity stops the flow without sending
 * a former draft under a replacement actor.
 */
async function submit(): Promise<void> {
    if (!mayRegister.value) return;
    if (fields.email.trim()) {
        const scope = context.capture();
        checkingEmail.value = true;
        try {
            const result = await context.api.guestEmailExists({email: fields.email.trim().toLowerCase()}, scope);
            if (!context.isCurrent(scope)) return;
            if (result.exists) {
                choiceOpen.value = true;
                return;
            }
        } catch {

            // The lookup is advisory. A failed read must not prevent creating a new
            // guest, but an obsolete identity must never carry the form into another actor.
            if (!context.isCurrent(scope)) return;
        } finally {
            checkingEmail.value = false;
        }
    }
    await register();
}

/**
 * Request recovery mail from the existing-email choice only while shared form actions are unblocked.
 * Capture scope/origin, close the choice and send one shared command. Confirmed delivery
 * releases fields and completes the existing recovery message destination; rejection or
 * unknown delivery keeps input and explicit recovery rather than automatically sending mail again.
 */
async function recover(): Promise<void> {
    if (blocked.value) return;
    choiceOpen.value = false;
    const scope = context.capture();
    const origin = route.fullPath;
    if (await command.run(requestRecovery, false)) {
        Object.assign(fields, {name: '', email: ''});

        // A permission link remains in this document. Recovery mail points to the neutral identity destination.
        if (permissionLinkPresentation.value) {
            if (context.isCurrent(scope)) context.pageNotice.value = {kind: 'success', messageKey: 'auth.recoverySent'};
        } else {
            await completePageEntry(context, router, '/guest/recovery',
                'auth.recoverySent', 'success', scope, origin, completion);
        }
    }
}

/**
 * Dispatch the displayed normalized email and current injected destination under shared command scope.
 * Return the actual Guest recovery API acknowledgement, retaining server identity lookup
 * and mail policy. This callback clears no fields, guesses no recipient identity and
 * performs no navigation or automatic replay on uncertain delivery.
 */
function requestRecovery(scope: FrontendRequestScope): Promise<MutationResultContract> {
    return context.api.recoverGuest({email: fields.email.trim().toLowerCase(), next: next.value}, scope);
}
</script>

<template>
    <section class="card bg-dark text-white mb-3">
        <h1 class="card-header text-center py-3 mb-0">
            <i class="bi bi-door-open-fill me-2" aria-hidden="true"></i
            >{{ entryTitle }}
        </h1>
        <div class="card-body">

            <!-- The entry title loads independently of the generic identity choices and
                 editable draft. Never replace those mounted fields during a title refresh. -->
            <LoadingSkeleton v-if="!permissionLinkPresentation && !guestEntry && !entry.error.value" :rows="1" />
            <CommandFeedback :feedback="command.feedback" part="error" error-kind="danger" />
            <StatusNotice v-if="entry.error.value && !props.entry" kind="danger"
                :read-error="entry.error.value" :retry-at="titleRetryAt"
                :last-updated-at="guestEntry ? entry.dataUpdatedAt.value : undefined"
                :action="{state: titleRetryAction, label: messages.t('common.retry')}" @action="retryGuestTitle">{{
                messages.t(guestEntry ? 'state.stale' : 'state.loadFailed')
            }}</StatusNotice>
            <CommandFeedback :feedback="command.feedback" part="uncertain"
                :action="{state: command.recoveryAction, label: messages.t('common.refresh'), class: 'ms-2'}"
                @action="refreshIdentityState">
                <template #uncertain>{{ ' ' + messages.t('auth.unconfirmedRequest') }}</template>
            </CommandFeedback>

            <!-- Event guests need the warning about access to their registration
                 and linked planning data; other features retain their generic guidance. -->
            <StatusNotice v-if="eventPresentation" kind="info" class="text-center border-info" :margin-bottom="4">
                <div class="d-flex">
                    <i class="bi bi-info-circle-fill me-2" aria-hidden="true"></i>
                    <div class="flex-grow-1"></div>
                    <div><strong>{{ messages.t('auth.eventAccountRecommendationTitle') }}: </strong>{{
                        messages.t('auth.eventAccountRecommendation')
                    }}</div>
                    <div class="flex-grow-1"></div>
                </div>
            </StatusNotice>
            <div class="text-center mb-4">
                <h3 class="mb-2">{{ messages.t('auth.guestIntro') }}</h3>
                <ul class="list-unstyled small d-inline-block text-start mb-0">
                    <li
                        v-for="key in ['benefitCreate', 'benefitLogin', 'benefitProfiles', 'benefitManage']"
                        :key="key"
                        :class="{'mb-1': key !== 'benefitManage'}"
                    >
                        <i class="bi bi-check-circle-fill me-2" aria-hidden="true"></i
                        >{{ messages.t(('auth.' + key) as 'auth.benefitCreate') }}
                    </li>
                </ul>
            </div>
            <div class="frontend-action-row justify-content-center mb-4">
                <RouterLink class="btn btn-primary d-inline-flex align-items-center gap-2" :to="{path: '/users/login', query: {next}}"
                    v-bind="identityLinkAttributes"
                    ><i class="bi bi-box-arrow-in-right" aria-hidden="true"></i
                    >{{ messages.t('auth.logIn') }}</RouterLink
                ><RouterLink
                    class="btn btn-outline-warning d-inline-flex align-items-center gap-2"
                    :to="{path: '/users/login', query: {next}}"
                    v-bind="identityLinkAttributes"
                    ><i class="bi bi-envelope" aria-hidden="true"></i
                    >{{ messages.t('auth.recoverGuest') }}</RouterLink
                ><RouterLink
                    class="btn btn-outline-primary d-inline-flex align-items-center gap-2"
                    :to="{path: '/users/register', query: {next}}"
                    v-bind="identityLinkAttributes"
                    ><i class="bi bi-person-plus" aria-hidden="true"></i
                    >{{ messages.t('auth.createAccount') }}</RouterLink
                >
            </div>
            <p v-if="permissionLinkPresentation" class="text-center">{{ messages.t('permissions.linkClaim.returnAfterSignIn') }}</p>
            <div class="position-relative text-center my-4">
                <hr />
                <span
                    class="position-absolute top-50 start-50 translate-middle px-3 bg-body-tertiary rounded-pill text-muted small"
                    >{{ messages.t('auth.orGuest') }}</span
                >
            </div>
            <StatusNotice kind="warning" class="text-center border-warning" :margin-bottom="4">
                <div class="d-flex">
                    <i class="bi bi-exclamation-triangle-fill me-2" aria-hidden="true"></i>
                    <div class="flex-grow-1"></div>
                    <div><strong>{{ messages.t('auth.headsUp') }}: </strong>{{
                        messages.t(eventPresentation ? 'auth.eventGuestWarning' : 'auth.guestWarning')
                    }}</div>
                    <div class="flex-grow-1"></div>
                </div>
            </StatusNotice>
            <form class="row gx-3 gy-3 justify-content-center" autocomplete="on" @submit.prevent="submit">

                <!-- Name admission shares the generated code-point rule with
                     account/profile names. Native maxlength counts UTF-16 units
                     and would incorrectly prevent valid supplementary characters. -->
                <FormField
                    id="guest-name"
                    name="username"
                    v-model="fields.name"
                    class="col-12 col-md-8"
                    :label="messages.t('auth.displayName')"
                    label-icon="bi-person-circle"
                    input-icon="bi-person"
                    large-group
                    :placeholder="messages.t('auth.yourName')"
                    required
                    autocomplete="nickname"
                    :disabled="blocked"
                    :pending="submittingGuest"
                    ><div class="form-text text-bg-dark">{{ messages.t('auth.nameHint') }}</div></FormField
                >
                <FormField
                    id="guest-email"
                    name="email"
                    v-model="fields.email"
                    class="col-12 col-md-8"
                    :label="messages.t('auth.emailOptional')"
                    label-icon="bi-envelope-at"
                    input-icon="bi-envelope"
                    large-group
                    :placeholder="messages.t('auth.guestEmailPlaceholder')"
                    input-mode="email"
                    type="email"
                    :max-length="guestFields.email.maxLength"
                    autocomplete="email"
                    :disabled="blocked"
                    :pending="submittingGuest"
                    ><div class="form-text text-bg-dark">{{
                        messages.t(eventPresentation ? 'auth.eventEmailHint' : 'auth.emailHint')
                    }}</div></FormField
                >
                <div v-if="registrationOffered" class="col-12 col-md-8 mt-2">
                    <div class="d-grid">
                        <ActionButton
                            type="submit"
                            variant="success"
                            class="btn-lg d-inline-flex align-items-center justify-content-center gap-2"
                            :disabled="!mayRegister || (!permissionLinkPresentation && !guestEntry)"
                            :pending="submittingGuest"
                            ><i class="bi bi-check-lg" aria-hidden="true"></i
                            >{{ messages.t('auth.continueGuest') }}</ActionButton
                        >
                    </div>
                </div>
            </form>
            <div class="text-center mt-4">
                <RouterLink
                    class="text-decoration-none me-3"
                    :to="{path: '/users/login', query: {next}}"
                    v-bind="identityLinkAttributes"
                    ><i class="bi bi-arrow-left-circle me-1" aria-hidden="true"></i>{{ messages.t('auth.backLogin') }}</RouterLink
                ><RouterLink
                    class="text-decoration-none"
                    :to="{path: '/users/register', query: {next}}"
                    v-bind="identityLinkAttributes"
                    ><i class="bi bi-person-plus me-1" aria-hidden="true"></i>{{ messages.t('auth.fullAccount') }}</RouterLink
                >
            </div>
        </div>
    </section>
    <AppDialog
        v-if="choiceOpen"
        :open="true"
        :title="messages.t('auth.guestFound')"
        :pending="blocked"
        compact
        @close="choiceOpen = false"
        ><p class="mb-0">{{ messages.t('auth.guestFoundHint') }}</p>
        <template #footer
            ><ActionButton v-if="registrationOffered" variant="outline-secondary" :disabled="!eventPresentation && !mayRegister" @click="register">{{
                messages.t('auth.newGuest')
            }}</ActionButton
            ><ActionButton variant="warning" @click="recover">{{
                messages.t('auth.recoverGuest')
            }}</ActionButton></template
        ></AppDialog
    >
</template>
