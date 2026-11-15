<script setup lang="ts">

/**
 * Owns the shared Vue shell's routed-content boundary, page notification host and startup/session feedback.
 * Header/footer and routed features consume the same application context; initialization/static-outcome
 * policy keeps SSR and first hydration aligned without mounting private interactive editors too early.
 * The shell preserves current route/drafts during lazy navigation, coordinates one whole-page departure
 * owner and exposes authoritative Session/update recovery without another timer or identity copy.
 * Captured native event guards preserve readable links/explicit Help GET forms before readiness, while
 * committed document changes and explicit dismissal retire only their matching notice/link receipts.
 */


import {computed, onBeforeUnmount, onMounted, provide, ref} from 'vue';
import {RouterLink, RouterView, useRoute, useRouter} from 'vue-router';
import type {NavigationFailure, RouteLocationNormalized} from 'vue-router';
import {useActionState, useFrontend} from './context';
import {isPlainMessageKey} from '../../common/localization/translator';
import {frontendDocumentUrl} from '../../common/lib/frontendIdentity';
import StatusNotice from '../components/feedback/StatusNotice.vue';
import ActionButton from '../components/feedback/ActionButton.vue';
import AppHeader from '../components/shell/AppHeader.vue';
import AppFooter from '../components/shell/AppFooter.vue';
import LoadingSkeleton from '../components/feedback/LoadingSkeleton.vue';
import CommonPage from '../features/common/CommonPage.vue';
import {useDraftProtection} from '../composables/commands/command';
import {noticeTargetKey, useReadRetry, useReadRetryAt} from '../composables/commands/feedback';
import {observePageNavigation} from '../composables/navigation/pageNavigation';

const context = useFrontend();
const noticeTarget = ref<HTMLElement | null>(null);
provide(noticeTargetKey, noticeTarget);
const {messages, session, epoch, ready, notice} = context;

// The bootstrap owner supplies both failure and receipt. The shared cooldown
// wakeup presents availability without another session request or timer policy.
const sessionRetryAvailable = useReadRetry(() => context.sessionRead.value.error);
const sessionRetryAt = useReadRetryAt(() => context.sessionRead.value.error, sessionRetryAvailable);
const sessionRetryAction = useActionState({eligible: () => sessionRetryAvailable.value,
    pending: () => context.sessionRead.value.pending});
const localeError = ref(false);
const router = useRouter();
const route = useRoute();

// SSR and the first browser render contain the identical skeleton. Feature owners
// mount only after initialization; later lazy navigation preserves mounted drafts.
const interactiveContent = computed(() => context.requiresClientInitialization(route));
const initialLoading = computed(() => !context.hydrated.value && !context.initialContentReady.value && interactiveContent.value);

// A document error can belong to an otherwise valid interactive route. Render its
// admitted outcome without mounting private editors; retirement follows the same
// initial-document/actor boundary as every other bootstrap projection.
const commonPage = computed(() => context.initialDocumentFor(route.fullPath)?.commonPage);

// Header commands and routed editors share one whole-page departure decision.
// Their fields stay with their own component; this shell contributes no draft.
useDraftProtection({dirty: noShellDraft, unknownMessage: 'draft.leaveUnknown'});

// The shared observer owns subscriptions and overlapping delivery. The shell
// contributes only its path-progress boundary and feedback commitment policy.
const navigation = observePageNavigation(router, {scope: 'path', finished: finishNavigation});
const pendingNavigation = navigation.destination;
const pageNoticeText = computed(() => {

    // Retain the receipt while translating its key reactively. Locale changes
    // update wording without renewing expiry or changing workflow authority.
    const key = context.pageNotice.value?.messageKey;
    return key ? messages.value.t(isPlainMessageKey(key) ? key : 'common.error') : null;
});
const personalLinkText = computed(() => context.personalLink.value
    ? messages.value.t('auth.personalLink', {link: context.personalLink.value}) : null);

/**
 * Report that the shell itself contributes no editable field values to whole-page draft protection.
 * Return false while routed/header owners independently contribute their actual dirty, pending and
 * unknown lifetimes through the shared protection owner. This does not approve departure from
 * those forms or classify an unresolved identity/feature command as failed.
 */
function noShellDraft(): boolean { return false; }

// Lazy route modules resolve before currentRoute commits. Keep that current view
// mounted, including its drafts and focused controls, while indicating delivery.
// These guards are application-owned, never shared between server-rendered requests.
onBeforeUnmount(() => {
    navigation.dispose();
    document.removeEventListener('click', keepInitialNativeNavigation, true);
    document.removeEventListener('submit', keepInitialNativeSubmission, true);
});
onMounted(() => {

    // A partially initialized tree can already have Vue handlers attached. Capture
    // first so readable Help/anchors keep their real browser behavior until success.
    document.addEventListener('click', keepInitialNativeNavigation, true);
    document.addEventListener('submit', keepInitialNativeSubmission, true);
});

/**
 * Preserve ordinary real href behavior while initialization is unavailable, including partial Vue mounting.
 * For a click inside an actual anchor stop enhanced handlers at capture time without preventing
 * browser default navigation or its leave guards. Hydrated documents and nonanchor targets keep
 * their normal owners; this method does not navigate programmatically or infer link admission.
 */
function keepInitialNativeNavigation(event: MouseEvent): void {
    if (context.hydrated.value || !(event.target instanceof Element) || !event.target.closest('a[href]')) return;
    event.stopImmediatePropagation();
}

/**
 * Keep only explicitly declared native HTML GET forms usable before successful client initialization.
 * Stop partially attached Vue submit handlers, allowing a case-insensitive explicit get method
 * through while preventing all other/default submissions. This avoids credentials becoming a
 * browser-default GET merely because a client-only form omitted method; no form is replayed or
 * submitted programmatically and hydrated handlers retain their normal feature ownership.
 */
function keepInitialNativeSubmission(event: Event): void {
    if (context.hydrated.value || !(event.target instanceof HTMLFormElement)) return;

    // Stop Vue's prevent/submit handler while retaining real Help GET behavior.
    // Every other submission waits for the same successful readiness boundary.
    event.stopImmediatePropagation();
    if (event.target.getAttribute('method')?.toLowerCase() !== 'get') event.preventDefault();
}

/**
 * Retire shell feedback only after an accepted canonical path/query document change.
 * Clear the previous visit's page notice/personal link and logout flash, preserving them through
 * failed/cancelled or fragment-only movement. A destination-bound completion survives its own
 * commitment and retires only on a later different accepted destination; the shared navigation
 * observer still owns overlapping subscriptions and the feature retains its actual command receipt.
 */
function finishNavigation(to: RouteLocationNormalized, from?: RouteLocationNormalized,
    failure?: NavigationFailure | void): void {

    // Redirect feedback is applied after its destination commits. Clear it on the next
    // accepted visit, never while a cancelled guard keeps the user on the same form.
    const changedDocument = from && frontendDocumentUrl(to.fullPath) !== frontendDocumentUrl(from.fullPath);
    if (!failure && changedDocument) {
        context.pageNotice.value = null;
        context.personalLink.value = null;
        if (notice.value === 'auth.logoutDone') notice.value = null;
    }

    // A command's full message belongs only to its admitted canonical destination.
    // Keep it through that commitment; the next accepted different visit retires it.
    if (!failure && changedDocument && context.pageCompletion.value
        && frontendDocumentUrl(context.pageCompletion.value.destination) !== frontendDocumentUrl(to.fullPath)) {
        context.pageCompletion.value = null;
    }
}

/**
 * Request the existing authoritative Session recovery read only while its live retry action is available.
 * Await context.refreshSession and let that owner retain any current failure rather than producing
 * another bootstrap warning; successful retry does not clear independent locale failures. This
 * issues no login/logout replay and never opens private content from an old cookie-context guess.
 */
async function retrySession(): Promise<void> {
    if (!sessionRetryAction.isAvailable()) return;
    try { await context.refreshSession(); }

    // Session recovery shares the authoritative read owner's failure lifetime.
    // Its successful Retry clears this warning without clearing locale failures.
    catch { /* The current bootstrap owner retains its single read failure. */ }
}

/**
 * Clear only the current context-owned page notice after its presentation requests dismissal.
 * No arguments or feature/identity mutation are needed; the notice renderer retains receipt expiry
 * and the command owner retains its own outcome. Dismissal does not consume a destination-bound
 * completion, change Session admission or trigger another read.
 */
function dismissPageNotice(): void { context.pageNotice.value = null; }

/**
 * Clear the shell's current ordinary context notice when its existing presentation dismisses it.
 * This changes only that local feedback slot, leaving authoritative Session-read failure metadata,
 * locale errors and command receipts with their actual owners. It creates no identity transition,
 * read retry or inferred confirmation merely because warning text is no longer shown.
 */
function dismissNotice(): void { notice.value = null; }

/**
 * Release the current one-visit private guest-link presentation when its shared notice expires or dismisses.
 * Clear only context.personalLink, retaining the actual guest identity and command/navigation outcome
 * elsewhere. No URL is followed, stored or replayed by dismissal, and the link cannot be reconstructed
 * from later route text or a translated message after this presentation lifetime ends.
 */
function dismissPersonalLink(): void {
    context.personalLink.value = null;
}
</script>

<template>
    <div class="frontend-app d-flex flex-column min-vh-100 bg-secondary">
        <AppHeader @locale-error="localeError = true" @locale-recovered="localeError = false" />

        <!-- SSR and hydration own this same notice directly below navigation.
             The independent monitor selects its visibility through root startup
             attributes; neither it nor the entry replaces Vue-owned markup. -->
        <section id="surveyor-frontend-javascript-required" class="container-fluid py-3">
            <div id="surveyor-frontend-startup-recovery" class="alert alert-warning" role="alert">
                <p>{{ messages.t('state.javascriptRequired') }}</p>
                <p data-frontend-startup-failure>{{ messages.t('state.startupFailed') }}</p>
                <div class="frontend-action-row">
                    <a class="btn btn-outline-light" :href="`/help?locale=${context.locale.value}`">{{ messages.t('app.help') }}</a>

                    <!-- Entry exposes this existing node only after attaching its
                         deliberately guarded reload callback. Without that module
                         the notice keeps functional Help navigation alone. -->
                    <button type="button" class="btn btn-outline-light" data-frontend-startup-reload>
                        <i class="bi bi-arrow-clockwise me-1" aria-hidden="true"></i>{{ messages.t('state.refreshPage') }}
                    </button>
                </div>
            </div>
        </section>
        <main id="frontend-main" class="container-fluid flex-grow-1 py-3" tabindex="-1"
            :data-frontend-interactive="interactiveContent ? '' : undefined">

            <!-- The shared sticky host reserves space for visible results at its
                 origin. Receipt changes never focus a control or request a scroll. -->
            <div class="frontend-notice-region">
                <div ref="noticeTarget" class="frontend-notice-stack" data-frontend-notices>

                    <!-- Guest registration delivers the one-visit transient flash.
                         The matching identity receipt can restore it after failed bootstrap. -->
                    <StatusNotice v-if="context.personalLink.value && personalLinkText" kind="success"
                        transient placement="hosted" :renewal="context.personalLink.value" @dismiss="dismissPersonalLink">

                        <!-- Guest feedback is an escaped plain-text sentence.
                             Its private URL shares the flash's expiry and visit lifetime. -->
                        {{ personalLinkText }}
                    </StatusNotice>
                    <StatusNotice v-if="pageNoticeText" :kind="context.pageNotice.value?.kind === 'error'
                        ? 'danger' : context.pageNotice.value?.kind ?? 'info'"
                        transient placement="hosted" :renewal="context.pageNotice.value" @dismiss="dismissPageNotice">
                        {{ pageNoticeText }}
                    </StatusNotice>
                    <StatusNotice v-if="notice === 'auth.logoutDone'" kind="success" transient placement="hosted"
                        :renewal="notice" @dismiss="dismissNotice">{{ messages.t(notice) }}</StatusNotice>
                </div>
            </div>
            <div class="frontend-page-notices">
                <StatusNotice v-if="notice && notice !== 'auth.logoutDone'" kind="warning"
                    :renewal="notice"
                    :last-updated-at="notice === 'state.stale' && ready ? context.sessionRead.value.updatedAt : undefined"
                    :retry-at="notice === 'state.stale' ? sessionRetryAt : undefined"
                    :read-error="notice === 'state.stale' ? context.sessionRead.value.error : undefined"
                    :action="notice === 'state.stale' && ready
                        ? {state: sessionRetryAction, label: messages.t('common.retry')} : undefined"
                    @action="retrySession"
                    @dismiss="dismissNotice">{{ messages.t(notice) }}

                    <!-- Ordinary session failure keeps the mounted route and its drafts.
                         Offer the same explicit recovery as the closed identity view. -->
                </StatusNotice>
                <StatusNotice v-if="localeError" kind="danger">{{ messages.t('common.error') }}</StatusNotice>
                <StatusNotice v-if="context.updates.available.value" kind="warning"
                    :action="{label: messages.t('state.refreshPage')}" @action="context.updates.requestRecoveryReload">
                    {{ messages.t('state.updateAvailable') }}
                </StatusNotice>
            </div>

            <!-- Route delivery retains the mounted page and its drafts. Keep
                 progress visible in the viewport without inserting a page row,
                 stealing focus or creating another navigation lifetime. -->
            <span v-if="ready && pendingNavigation" class="frontend-navigation-loading" role="status">
                <span class="spinner-border spinner-border-sm" aria-hidden="true"></span>
                {{ messages.t('common.loading') }}
            </span>

            <!-- Route presentation selects the same public layout for SSR and hydration.
                 The renderer owns shared geometry; no private read or command is implied. -->
            <LoadingSkeleton v-if="ready && initialLoading" data-frontend-initial-loading v-bind="route.meta.loadingSkeleton" page />
            <CommonPage v-else-if="ready && commonPage" :page="commonPage" />
            <RouterView v-else-if="ready" :key="epoch" />
            <section v-else class="card bg-dark text-white p-4">
                <p>{{ messages.t('state.sessionChanged') }}</p>
                <RouterLink class="btn btn-primary align-self-start" to="/users/login">
                    {{ messages.t('common.reauthenticate') }}
                </RouterLink>
                <ActionButton class="align-self-start mt-2" variant="outline-light"
                    :state="sessionRetryAction" @click="retrySession">
                    {{ messages.t('common.retry') }}
                </ActionButton>
            </section>
        </main>
        <AppFooter />
    </div>
</template>
