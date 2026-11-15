<script setup lang="ts">

/**
 * Owns the shared navigation header, actor label, locale preference selector and explicit logout workflow.
 * The admitted Session/context supplies shell and identity evidence, while Vue Router owns creation/account/
 * Help destinations and pending navigation indication. Locale changes use the serialized preference command
 * and synchronize a settled Help URL without discarding drafts or cancelling a newer lazy destination.
 * Logout retains the shared command receipt and confirmed identity/navigation recovery, including honest provider
 * handoff uncertainty. Local mobile disclosure and focus state retire with the component; server owners still
 * admit every destination and command rather than links or visible labels granting access.
 */



import type {EntryNoticeContract} from '../../../types/shared/ApiSchemas';
import type {AppHeaderEmits} from '../../../types/browser/FrontendComponentTypes';
import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {RouteLocationNormalized} from 'vue-router';

import type {Locale} from '../../../types/shared/LocalizationTypes';
import {computed, onBeforeUnmount, ref, watch} from 'vue';
import {RouterLink, useRoute, useRouter} from 'vue-router';
import {useActionState, useFrontend} from '../../app/context';
import {localeManifest} from '../../../common/localization/translator';
import {frontendOverviewPath, safeFrontendReturn} from '../../../common/lib/frontendIdentity';
import {frontendHelpUrl, resolveContextualHelpUrl} from '../../../common/lib/helpNavigation';
import {completeIdentityEntry, useConfirmedNavigation} from '../../composables/navigation/pageEntry';
import {useCommand} from '../../composables/commands/command';
import {useReadRetry} from '../../composables/commands/feedback';
import {observePageNavigation} from '../../composables/navigation/pageNavigation';
import {usePendingFocus} from '../../composables/presentation/pendingFocus';
import AppNavigationDropdown from './AppNavigationDropdown.vue';
import ActionButton from '../feedback/ActionButton.vue';
import StatusNotice from '../feedback/StatusNotice.vue';
import CommandFeedback from '../feedback/CommandFeedback.vue';

// All feature creation and identity destinations use the shared Vue router.
// Their existing backend owners retain admission and business decisions.
const emit = defineEmits<AppHeaderEmits>();
const context = useFrontend();
const {messages, session, locale, ready, hydrated} = context;
const route = useRoute();
const router = useRouter();
const completion = useConfirmedNavigation();
const sessionRetryAvailable = useReadRetry(() => context.sessionRead.value.error);
const logoutCommand = useCommand(context.refreshSession, true, {dirty: noHeaderDraft,
    unknownMessage: 'auth.leaveUnknown', recoveryEligible: () => sessionRetryAvailable.value});
const identityBlocked = computed(() => logoutCommand.action.disabled.value || completion.target.value !== null);
const expanded = ref(false);
const changingLocale = ref(false);
const localeAction = useActionState({eligible: () => ready.value, pending: () => changingLocale.value});
const localeControl = ref<HTMLSelectElement | null>(null);

// A confirmed language change retains this same selector. Its existing pending
// preference lifetime shares focus recovery without changing locale ownership,
// serialized requests or the user's current reading position.
usePendingFocus({element: localeControl, pending: localeAction.pending, isAvailable: localeAction.isAvailable});
let localeUrlNeedsSync = false;
let active = true;
const removeUpdateGuard = context.updates.registerGuard(() => !changingLocale.value);

// currentRoute changes only after a lazy destination finishes loading. Observe the
// earlier navigation phase so a late locale response cannot replace the old help
// URL and cancel the user's pending destination. Each completion clears only itself.
const navigation = observePageNavigation(router, {scope: 'all', finished: finishNavigation});
onBeforeUnmount(() => {
    active = false;
    removeUpdateGuard();
    navigation.dispose();
});

// One contextual target supplies route activation and locale-aware delivery.
// The URL adapter moves article paths into a doc query.
const contextualHelpTarget = computed(() => resolveContextualHelpUrl(route.path));
const helpRoute = computed(() => frontendHelpUrl(contextualHelpTarget.value, locale.value));

// Highlight contextual Help on Packing and Drivers pages. Feature precedence
// also applies when an article path contains another feature's name.
const contextualHelpActive = computed(

/**
 * Classify whether the current route should highlight the contextual Packing/Drivers Help destination.
 * Apply Survey precedence first, then Packing, and exclude Activity from the Drivers fallback so article
 * paths containing other feature names do not activate the wrong link. Return display state only; the
 * shared Help URL adapter separately supplies the actual locale-aware destination and no admission changes.
 */
function contextualHelpActivation() {
    const currentPath = route.path.toLowerCase();
    if (currentPath.includes('/survey')) return false;
    if (currentPath.includes('/packing')) return contextualHelpTarget.value.includes('/packing');
    return !currentPath.includes('/activity') && currentPath.includes('/drivers') && contextualHelpTarget.value.includes('/drivers');
});

// Header links prefer an explicit return destination, otherwise their current page.
// Apply the return boundary before using either value in forms or navigation.
const next = computed(() => safeFrontendReturn(typeof route.query.next === 'string' ? route.query.next : route.fullPath));
const profileLabel = computed(() =>
    session.value?.kind === 'guest'
        ? messages.value.t('app.guestLabel', {name: session.value.activeProfile?.name ?? ''})
        : (session.value?.activeProfile?.name ?? ''),
);
watch(
    () => route.fullPath,
    () => {
        expanded.value = false;
    },
);

/**
 * Schedule deferred Help-locale URL synchronization after a navigation finishes when a confirmed change waits.
 * The destination parameter is not needed because synchronization reads Vue Router's settled current route;
 * a microtask lets route notification finish before a query-only replace. A later navigation or unmount
 * still fences synchronization, so finishing this callback does not force an obsolete Help destination.
 */
function finishNavigation(_to: RouteLocationNormalized): void {

    // Let Vue Router finish notifying the destination before a query-only update.
    if (localeUrlNeedsSync) queueMicrotask(synchronizeHelpLocale);
}

/**
 * Deliver a confirmed locale preference into the current settled Help URL when this header is still active.
 * Wait through preference/navigation work, clear the pending URL marker, then preserve article path, other
 * query fields and fragment while replacing only locale when needed. Non-Help/already-matching routes do
 * nothing; failed replacement emits localeError only while mounted and never replays the preference command.
 */
function synchronizeHelpLocale(): void {
    if (!active || !localeUrlNeedsSync || changingLocale.value || navigation.pending()) return;
    localeUrlNeedsSync = false;
    const current = router.currentRoute.value;
    if (!current.meta.helpPage || current.query.locale === locale.value) return;

    // Help also supports locale-bearing links. Normalize the settled help
    // destination, preserving its article/search/fragment for a later reload.
    void router.replace({path: current.path, query: {...current.query, locale: locale.value}, hash: current.hash})
        .catch(() => { if (active) emit('localeError'); });
}

/**
 * Handle the selector's native change event only while its live action state admits activation.
 * Mark local preference work pending, await context.changeLocale's serialized command and emit recovered
 * or error honestly; only confirmed success marks Help URL synchronization pending. Release the fence in
 * finally and attempt delivery, preserving actor/drafts and any earlier confirmed update delayed by navigation.
 */
async function selectLocale(event: Event): Promise<void> {
    if (!localeAction.isAvailable()) return;
    changingLocale.value = true;
    try {

        // Confirm the shared serialized preference command before marking the
        // locale-bearing Help URL dirty; other mounted drafts keep their actor.
        await context.changeLocale((event.target as HTMLSelectElement).value as Locale);
        emit('localeRecovered');
        localeUrlNeedsSync = true;
    } catch {

        // A rejected/unavailable preference reports its failure without inventing
        // a confirmed language change or replacing the current article URL.
        emit('localeError');
    } finally {

        // Release the local command fence before attempting URL synchronization.
        // Its owner still checks confirmed intent and settled route navigation,
        // including an earlier successful change whose URL delivery was delayed.
        changingLocale.value = false;
        synchronizeHelpLocale();
    }
}

/**
 * Start the shared explicit logout command only while identity controls and context admission allow it.
 * No arguments or local actor edits are needed; run logoutIdentity once through the retained command owner,
 * which protects departure/uncertainty and invokes the authoritative follow-up lifecycle. Confirmed
 * completion/navigation and pending state remain shared rather than a second header logout implementation.
 */
async function logout(): Promise<void> {
    if (identityBlocked.value || !context.mayChangeIdentity()) return;
    await logoutCommand.run(logoutIdentity, false);
}

/**
 * Report that this header has no editable field draft for the shared departure/command owner.
 * Return false without clearing any state; the logout command's unresolved result and recovery read still
 * participate independently in departure protection. A lack of header form edits therefore does not
 * establish that an uncertain logout failed or authorize another identity-changing request.
 */
function noHeaderDraft(): boolean { return false; }

/**
 * Perform one logout under the command's captured scope and complete its confirmed identity destination.
 * Capture origin and the safely bounded preferred next URL before dispatch; classify provider handoff
 * uncertainty into an honest notice after local sign-out, then use completeIdentityEntry for authoritative
 * Session admission and retained navigation delivery. Return the original result and never replay logout to
 * repair a failed read/redirect; the supplied scope and completion owner fence the actor transition.
 */
async function logoutIdentity(scope: FrontendRequestScope) {
    const origin = route.fullPath;
    const destination = next.value;
    const result = await context.api.logout(scope);

    // Next takes precedence over the provider's fallback logout URL.
    // Retry completes only this destination after the new actor is admitted.
    // Local sign-out is confirmed even when the provider's later handoff failed.
    // Keep its honest outcome through the existing shared notice/navigation owner.
    const notice: EntryNoticeContract = result.providerLogout === 'unconfirmed'
        ? {kind: 'info', messageKey: 'auth.providerLogoutUnconfirmed'}
        : {kind: 'success', messageKey: 'auth.logoutDone'};
    await completeIdentityEntry(context, router, result,
        {kind: 'redirect', url: destination, notice}, origin, completion);
    return result;
}

/**
 * Ask the retained logout command to reconcile its uncertain state through the authoritative read path.
 * Await recovery without dispatching another logout; discovering a changed actor can complete the existing
 * transition, while an unchanged Session cannot prove a lost command failed. The shared command/completion
 * owners retain receipts, cooldown and destination delivery rather than this header guessing an outcome.
 */
async function refreshLogoutState(): Promise<void> {
    await logoutCommand.recover();
}

/**
 * Retry only the retained Session-read/navigation delivery for an already confirmed identity command.
 * Await the shared completion owner's recovery operation, preserving its current destination and read
 * cooldown. This is not another logout or preference write, and it serves both mounted/retired initiating
 * forms through the same shell feedback surface without discarding their honest confirmation evidence.
 */
async function retryCompletion(): Promise<void> {
    await completion.retryRecovery();
}

</script>

<template>
    <header class="frontend-app-header">
        <nav class="navbar navbar-expand-lg navbar-dark bg-dark shadow-sm">
            <div class="container">
                <RouterLink class="navbar-brand d-flex align-items-center" to="/">
                    <img :src="'/img/logo.png'" :alt="messages.t('app.title')" height="30" class="me-2" />
                    <span class="fw-semibold">{{ messages.t('app.title') }}</span>

                    <!-- Reserve a small header slot so lazy delivery never inserts
                         a false page skeleton or shifts the brand/navigation. -->
                    <span class="frontend-navigation-indicator" aria-hidden="true">
                        <span v-if="navigation.destination.value" class="spinner-border"></span>
                    </span>
                </RouterLink>

                <!-- Before initialization the ordinary navigation stays expanded,
                     including on mobile. Its collapse button requires JavaScript. -->
                <button v-if="hydrated"
                    class="navbar-toggler"
                    type="button"
                    aria-controls="frontend-navbar-main"
                    :aria-expanded="expanded"
                    :aria-label="messages.t('app.toggleNavigation')"
                    @click="expanded = !expanded"
                >
                    <span class="navbar-toggler-icon"></span>
                </button>
                <div id="frontend-navbar-main" class="collapse navbar-collapse" :class="{show: expanded || !hydrated}">
                    <ul class="navbar-nav me-auto mb-2 mb-lg-0">
                        <li class="nav-item">
                            <RouterLink class="nav-link" to="/"
                                ><i class="bi bi-house-fill me-1" aria-hidden="true"></i
                                >{{ messages.t('app.home') }}</RouterLink
                            >
                        </li>
                        <AppNavigationDropdown :label="messages.t('app.new')" icon="bi-plus-circle">
                            <li>
                                <h6 class="dropdown-header">{{ messages.t('app.planDecide') }}</h6>
                            </li>
                            <li>
                                <RouterLink class="dropdown-item" to="/survey/create"
                                    ><i class="bi bi-bar-chart-steps me-2" aria-hidden="true"></i
                                    >{{ messages.t('app.survey') }}</RouterLink
                                >
                            </li>
                            <li>
                                <RouterLink class="dropdown-item" to="/activity/create"
                                    ><i class="bi bi-calendar2-check me-2" aria-hidden="true"></i
                                    >{{ messages.t('app.activity') }}</RouterLink
                                >
                            </li>
                            <li>
                                <RouterLink class="dropdown-item" to="/event/create"
                                    ><i class="bi bi-calendar2-event me-2" aria-hidden="true"></i
                                    >{{ messages.t('app.event') }}</RouterLink
                                >
                            </li>
                            <li><hr class="dropdown-divider" /></li>
                            <li>
                                <h6 class="dropdown-header">{{ messages.t('app.organizeShare') }}</h6>
                            </li>
                            <li>
                                <RouterLink class="dropdown-item" to="/packing/create"
                                    ><i class="bi bi-bag-plus me-2" aria-hidden="true"></i
                                    >{{ messages.t('app.packing') }}</RouterLink
                                >
                            </li>
                            <li>
                                <RouterLink class="dropdown-item" to="/drivers/create"
                                    ><i class="bi bi-car-front me-2" aria-hidden="true"></i
                                    >{{ messages.t('app.drivers') }}</RouterLink
                                >
                            </li>
                        </AppNavigationDropdown>
                        <AppNavigationDropdown :label="messages.t('app.overview')" icon="bi-collection">
                            <li>
                                <RouterLink class="dropdown-item" :to="frontendOverviewPath"
                                    ><i class="bi bi-speedometer2 me-2" aria-hidden="true"></i
                                    >{{ messages.t('app.yourOverview') }}</RouterLink
                                >
                            </li>
                        </AppNavigationDropdown>
                        <li class="nav-item">
                            <RouterLink
                                class="nav-link"
                                :class="{active: contextualHelpActive}"
                                :to="helpRoute"
                                :aria-label="messages.t('app.helpForPage')"
                                :title="messages.t('app.openHelpForPage')"
                            >
                                <i class="bi bi-question-circle me-1" aria-hidden="true"></i
                                >{{ messages.t('app.help') }}
                            </RouterLink>
                        </li>
                    </ul>
                    <ul class="navbar-nav ms-auto">
                        <AppNavigationDropdown
                            v-if="ready && session?.activeProfile && hydrated"
                            :label="profileLabel"
                            icon="bi-person-circle"
                            align-end
                        >

                            <!-- The menu dismisses after Logout is clicked.
                                 Keep that same command's progress visible on
                                 its retained profile trigger while it settles. -->
                            <template #trigger>
                                <span v-if="logoutCommand.pending.value" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
                                <i v-else class="bi bi-person-circle me-1" aria-hidden="true"></i>{{ profileLabel }}
                            </template>
                            <li>
                                <RouterLink class="dropdown-item" :to="frontendOverviewPath"
                                    ><i class="bi bi-speedometer2 me-1" aria-hidden="true"></i
                                    >{{ messages.t('app.yourOverview') }}</RouterLink
                                >
                            </li>
                            <li>
                                <RouterLink class="dropdown-item" to="/users/profile"
                                    ><i class="bi bi-gear-fill me-1" aria-hidden="true"></i
                                    >{{ messages.t('app.profileSettings') }}</RouterLink
                                >
                            </li>
                            <li v-if="session.kind === 'account'">
                                <RouterLink class="dropdown-item" to="/users/profile/manage"
                                    ><i class="bi bi-person-lines-fill me-1" aria-hidden="true"></i
                                    >{{ messages.t('app.yourProfiles') }}</RouterLink
                                >
                            </li>
                            <li><hr class="dropdown-divider" /></li>
                            <li>
                                <form @submit.prevent="logout">
                                    <ActionButton unstyled
                                        class="dropdown-item text-danger"
                                        type="submit"
                                        :disabled="identityBlocked"
                                        :pending="logoutCommand.pending.value"
                                        @click.prevent="logout"
                                    >
                                        <i class="bi bi-box-arrow-right me-1" aria-hidden="true"></i
                                        >{{ messages.t('app.logout') }}
                                    </ActionButton>
                                </form>
                            </li>
                            <li>
                                <RouterLink class="dropdown-item text-danger" to="/users/account/delete"
                                    ><i class="bi bi-trash me-1" aria-hidden="true"></i
                                    >{{ messages.t('app.deleteAccount') }}</RouterLink
                                >
                            </li>
                        </AppNavigationDropdown>

                        <!-- Profile actions change browser-owned identity. Keep only
                             its readable label until those handlers initialize. -->
                        <li v-else-if="ready && session?.activeProfile" class="nav-item">
                            <span class="nav-link"><i class="bi bi-person-circle me-1" aria-hidden="true"></i>{{ profileLabel }}</span>
                        </li>
                        <template v-else>
                            <li class="nav-item me-1">
                                <RouterLink
                                    class="nav-link"
                                    :to="{path: '/users/login', query: {next}}"
                                    ><i class="bi bi-box-arrow-in-right me-1" aria-hidden="true"></i
                                    >{{ messages.t('app.login') }}</RouterLink
                                >
                            </li>
                            <li class="nav-item">
                                <RouterLink
                                    class="nav-link"
                                    :to="{path: '/users/register', query: {next}}"
                                    ><i class="bi bi-person-plus me-1" aria-hidden="true"></i
                                    >{{ messages.t('app.register') }}</RouterLink
                                >
                            </li>
                        </template>
                        <li class="nav-item d-flex align-items-center ms-lg-2">
                            <label class="visually-hidden" for="frontend-locale">{{
                                messages.t('app.locale')
                            }}</label>
                            <select
                                id="frontend-locale"
                                ref="localeControl"
                                class="form-select form-select-sm frontend-locale"
                                :value="locale"
                                :disabled="localeAction.disabled.value"
                                @change="selectLocale"
                            >
                                <option
                                    v-for="available in localeManifest"
                                    :key="available.locale"
                                    :value="available.locale"
                                    :lang="available.locale"
                                    :selected="available.locale === locale"
                                >
                                    {{ available.nativeName }}
                                </option>
                            </select>
                        </li>
                    </ul>
                </div>
            </div>

            <!-- A rejected logout owns one feedback receipt. Translating its body must
                 keep the original expiry; a repeated rejection supplies a new receipt. -->
            <CommandFeedback :feedback="logoutCommand.feedback" part="error" error-kind="danger" no-margin />
            <CommandFeedback :feedback="logoutCommand.feedback" part="uncertain" no-margin
                :action="{state: logoutCommand.recoveryAction, label: messages.t('common.refresh'), class: 'ms-2'}"
                @action="refreshLogoutState" />
        </nav>

        <!-- A confirmed write supplies one success receipt. Only failed delivery
             adds this durable warning; its explicit action retries no command. -->
        <StatusNotice v-if="!completion.pending.value && completion.recoveryTarget.value" kind="warning" no-margin
            placement="notification" :retry-at="completion.recoveryRetryAt.value"
            :read-error="completion.recoveryReadError.value"
            :action="{state: completion.recoveryAction, label: messages.t('common.retry')}" @action="retryCompletion">
            {{ messages.t('state.deliveryFailed') }}
        </StatusNotice>
    </header>
</template>
