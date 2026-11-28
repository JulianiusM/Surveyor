/**
 * Owns one Vue application's or SSR request's shared Session/actor, locale, query and startup lifecycle.
 * Validated bootstrap initializes evidence without inventing an anonymous actor; captured scopes and
 * epochs fence private results, while read-dispatch readiness stays separate from already admitted
 * commands and mounted drafts. Authoritative Session recovery coalesces reads/deadlines, explicitly
 * confirmed identity results retain private delivery only for a matching actor, and serialized locale
 * writes cannot race cookie responses or erase newer language intent. Mounted page classifiers,
 * operation action state and release guards read their real owners instead of mirrored feature
 * permissions. Browser visibility/focus/reconnect/identity hints join this common lifetime; disposal
 * retires generations, subscriptions and queries without replaying commands or persisting private drafts.
 */


import type {EntryNoticeContract, SessionViewContract} from '../../types/shared/ApiSchemas';
import type {FrontendContextRouteScope} from '../../types/browser/FrontendAppTypes';
import type {FrontendActionInputs, FrontendActionState, FrontendContext, FrontendIdentityConfirmation, FrontendQueryRefreshInterval, FrontendRequestScope, FrontendValueGetter, FrontendVoidCallback} from '../../types/browser/FrontendUiTypes';
import type {InjectionKey, Ref} from 'vue';
import type {QueryCacheNotifyEvent} from '@tanstack/vue-query';
import type {FrontendBootstrap} from '../../types/shared/FrontendTypes';
import type {Locale, MessageKey} from '../../types/shared/LocalizationTypes';

import type {RouteLocationNormalized, Router} from 'vue-router';
import {computed, inject, onScopeDispose, ref, shallowRef, watch} from 'vue';
import {useTranslation} from 'i18next-vue';
import {QueryClient} from '@tanstack/vue-query';
import {createLocalizationInstance, createTranslator, resolveLocale} from '../../common/localization/translator';
import {FrontendApi} from './transport/api';
import {isTerminalReadFailure} from './transport/transport';
import {ApiFailure} from './transport/errors';
import {ObsoleteRequestError} from './transport/errors';
import {createUpdateCoordinator} from './updateCoordinator';
import {frontendDocumentUrl, frontendIdentityMessageFeedback} from '../../common/lib/frontendIdentity';
import {belongsToLocalizedQueryFamily} from './queries/queryKeys';

// Development SSR can invalidate the context module between app construction and a lazy route
// import. A stable key spans those module generations; the provided value remains app/request-local.
export const frontendContextKey: InjectionKey<FrontendContext> = Symbol.for('Surveyor frontend context');

/**
 * Expose the shared hydration-complete gate for JS-only controls in the current component scope.
 * Without a frontend injection, preserve standalone controls' existing available behavior.
 * The computed gate concerns client initialization only; real HTML navigation/search remain
 * native and resource/command admission stays with each operation's own action/source owner.
 */
export function useClientInitialization() {
    const context = inject(frontendContextKey, null);
    return computed(() => !context || context.hydrated.value);
}

/**
 * Derive reactive available/disabled/pending presentation and a deliberate-dispatch predicate from live operation inputs.
 * Compose optional eligible, blocked and pending getters with hydration and scope lifetime;
 * pending belongs only to this operation, not routine global Session checks. Scope disposal
 * retires future dispatch without cancelling/replaying already admitted promises or copying
 * request, retry, input or outcome state into this reusable control owner.
 */
export function useActionState(inputs: FrontendActionInputs = {}): FrontendActionState {
    const initialized = useClientInitialization();

    // Disposal retires only future admission. Pending promises keep their existing
    // command/read settlement owners and are never canceled or replayed here.
    let active = true;
    onScopeDispose(() => { active = false; });
    const pending = computed(() => inputs.pending?.() ?? false);

    // A read barrier is not itself progress on this action. Keep its spinner
    // tied to the owning operation rather than every routine session check.
    const available = computed(isAvailable);

    /**
     * Re-evaluate actual action lifetime and live input predicates at deliberate dispatch, beyond cached computed rendering.
     * Require active scope, client initialization, no current pending/block and optional eligibility.
     * A retained callback after final render/unmount therefore cannot admit new work; a false result
     * does not cancel an existing command or identify its server outcome.
     */
    function isAvailable(): boolean {
        return active && initialized.value && !(inputs.pending?.() ?? false)
            && !(inputs.blocked?.() ?? false) && (inputs.eligible?.() ?? true);
    }

    return {available, disabled: computed(() => !available.value), pending, isAvailable};
}

/**
 * Resolve the application/request context from Vue injection and add this component's reactive translation binding.
 * Throw a bounded internal error when the required provider is absent. Preserve all shared
 * context refs/owners while i18next-vue supplies locale/resource/HMR dependencies for messages;
 * this wrapper creates neither another Session nor another feature API transport.
 */
export function useFrontend(): FrontendContext {
    const context = inject(frontendContextKey);
    if (!context) throw new Error('The frontend application context is missing.');
    const {t} = useTranslation();

    // Keep the application contract typed while letting the selected Vue binding own
    // translation dependencies, including changes to resources during development HMR.
    const messages = computed(() => createTranslator(context.locale.value, t));
    return {...context, messages};
}

/**
 * Choose a jittered temporary-query retry delay for the supplied zero-based failure attempt.
 * Apply a 75–100% factor to capped exponential seconds, yielding the existing two retry
 * windows and retaining the eight-second ceiling for later attempts. Query policy chooses
 * whether a retry is permitted; this pure delay selector starts no timer or command.
 */
function retryDelay(attempt: number): number {
    const delay = Math.min(1000 * 2 ** attempt, 8000);
    return Math.round(delay * (0.75 + Math.random() * 0.25));
}

/**
 * Create isolated reactive Session/locale/query/feedback owners from a validated bootstrap for browser or SSR use.
 * Optional requestFetch supplies real request transport and mayReloadAutomatically supplies live
 * route policy. Capture actual actor evidence and separate ready/readsReady/hydrated/content-ready
 * phases; keep feature data in QueryClient and drafts with components. Return explicit Session,
 * identity/locale, page-evidence and lifecycle operations; construction starts no browser listener
 * or identity polling until start, and separate requests/apps share no private state singleton.
 */
export function createFrontendContext(bootstrap: FrontendBootstrap, browser: boolean,
    requestFetch?: typeof fetch,
    mayReloadAutomatically: FrontendValueGetter<boolean> = () => false): FrontendContext {
    const session = shallowRef(bootstrap.session);
    const epoch = ref(0);
    const locale = ref<Locale>(resolveLocale(bootstrap.session.locale));
    const i18next = createLocalizationInstance(locale.value);
    const stopLanguage = watch(locale, next => { void i18next.changeLanguage(next); }, {flush: 'sync'});
    const visible = ref(browser && document.visibilityState !== 'hidden');
    const ready = ref(true);

    // The validated document initially admits reads. A later session check can pause
    // dispatch while the same authorized tree, server snapshot and local drafts remain.
    const readsReady = ref(true);

    // Construction accepts the validated initial document's session receipt,
    // matching query initialData. A failed later GET must retain that observation.
    const sessionRead = shallowRef<FrontendContext['sessionRead']['value']>({error: null, updatedAt: Date.now(), pending: false});
    const initialDocumentActive = ref(true);
    const initialDocumentUrl = bootstrap.initialUrl === undefined ? undefined : frontendDocumentUrl(bootstrap.initialUrl);
    const hydrated = ref(false);

    // Mounting feature owners is distinct from proving initialization succeeded.
    // Only hydrated enables client controls/reads; this signal releases the initial
    // skeleton while the entry owner still captures setup/render/mounted failures.
    const initialContentReady = ref(false);
    const notice = ref<MessageKey | null>(bootstrap.identityFeedback === 'auth.logoutDone' ? bootstrap.identityFeedback : null);

    // Entry feedback is a typed one-time page notice. Session/read conditions keep their
    // existing independent lifetime and must not replace an admission notice's severity.
    const pageNotice = ref<EntryNoticeContract | null>(bootstrap.pageNotice
        ?? (bootstrap.identityFeedback === 'auth.activated' ? {kind: 'success', messageKey: 'auth.activated'} : null));

    // A confirmed command can finish on a message destination without another
    // write. This presentation receipt is memory-only and belongs to the current actor.
    const pageCompletion = ref<FrontendContext['pageCompletion']['value']>(
        bootstrap.pageCompletion?.context === bootstrap.session.context ? bootstrap.pageCompletion : null,
    );
    const personalLink = ref<string | null>(bootstrap.personalLink ?? null);
    const messages = computed(() => createTranslator(locale.value, i18next.getFixedT(locale.value)));
    const pageTitle = ref('Surveyor');

    // The application supplies live route eligibility before Router starts.
    // Contexts without a route owner retain explicit recovery only.
    const updates = createUpdateCoordinator(bootstrap.session.deployment, browser, mayReloadAutomatically);
    const queryClient = new QueryClient({defaultOptions: {
            queries: {
                staleTime: 15_000,
                gcTime: 60_000,
                refetchOnWindowFocus: false,
                refetchOnReconnect: false,
                retry: (failures, error) => !(error instanceof ObsoleteRequestError)
                    && (!(error instanceof ApiFailure) || (error.status >= 500 && !error.retryAfter)) && failures < 2,
                retryDelay,
            },
            mutations: {retry: false},
        }});
    const queryStateRevision = ref(0);
    const stopQueryState = queryClient.getQueryCache().subscribe(receiveQueryState);

    /**
     * Renew the presentation revision only for actual query state-updated cache events.
     * mayObserve then reads the cache owner's current failure instead of copying it.
     * Observer/options notifications do not increment this signal, avoiding a reactive options
     * update loop; no protected payload or command outcome is retained in the revision.
     */
    function receiveQueryState(event: QueryCacheNotifyEvent): void {
        if (event.type === 'updated') queryStateRevision.value++;
    }
    let bootstrapRequest: Promise<void> | undefined;
    let localeRequest: Promise<void> | undefined;
    let desiredLocale: Locale | null = null;

    // Retain only a confirmed identity receipt while its authoritative session read
    // is unavailable. Retry can deliver the private link without replaying registration.
    let pendingIdentity: FrontendIdentityConfirmation | undefined;

    // Identity and language have independent ordering. A confirmed language command retires
    // only older locale projections, without discarding authoritative identity/deployment data.
    let localeGeneration = 0;
    let channel: BroadcastChannel | undefined;
    let disposed = false;
    const identityGuards = new Set<FrontendValueGetter<boolean>>();

    // Admission keeps its query/denial descriptor. Context retains only a live
    // presentation predicate and its actor fence, shared by rendering and reload.
    const pageOutcomes = shallowRef(new Set<FrontendContextRouteScope>());

    /**
     * Register one mounted draft/retained command's live decision for an intentional cookie-changing control.
     * Return cleanup for that exact set entry rather than capture a clean/dirty snapshot.
     * External authoritative actor changes still retire private state immediately; this guard
     * applies deliberate UI transitions only and neither grants identity authority nor changes fields.
     */
    function registerIdentityGuard(guard: FrontendValueGetter<boolean>): FrontendVoidCallback {
        identityGuards.add(guard);
        return () => { identityGuards.delete(guard); };
    }

    /**
     * Require every currently registered live identity guard to admit an intentional actor transition.
     * Guards own pending/dirty/unknown prompts and may return false without any command dispatch.
     * The aggregate stores no form values and does not govern authoritative other-tab/session
     * replacement, which must close old private presentation independently of local consent.
     */
    function mayChangeIdentity(): boolean {
        return [...identityGuards].every(guard => guard());
    }

    /**
     * Capture the current server-projected context/CSRF pair, selected locale and application epoch for one operation.
     * Preserve a legitimate null pair rather than manufacturing stored anonymous identity evidence.
     * The snapshot has ordinary actor/visit/draft lifetime but is not a permission grant; callers
     * recheck currentness/read admission and server operations enforce actual authorization.
     */
    function capture(): FrontendRequestScope {
        return {context: session.value.context, csrfToken: session.value.csrfToken,
            locale: locale.value, epoch: epoch.value};
    }

    /**
     * Return the original validated document bootstrap only while its eligibility, ready actor and path/query still match.
     * Fragments remain within the same server document and do not consume admission.
     * A later visit to an already retired identical URL cannot revive this seed; feature readers
     * retain any additional locale/source checks and must obtain fresh GET-style admission after retirement.
     */
    function initialDocumentFor(url: string): FrontendBootstrap | undefined {

        // A fragment selects content within the same document; it is not sent to Express.
        // Path and query still identify the original request and may never revive on return.
        if (!initialDocumentActive.value || !ready.value || initialDocumentUrl !== frontendDocumentUrl(url)
            || bootstrap.session.context !== session.value.context) return;
        return bootstrap;
    }

    /**
     * Permanently retire original bootstrap seeding on a committed different document destination or explicit fresh-admission replacement.
     * Omitting destination forces retirement; a same-document fragment/canonical commitment leaves
     * existing eligibility unchanged. Actor retirement separately revokes the seed even at the same
     * URL. This marker clears no independent mounted draft or current server read evidence.
     */
    function retireInitialDocument(destination?: string): void {
        if (destination === undefined || frontendDocumentUrl(destination) !== initialDocumentUrl) initialDocumentActive.value = false;
    }

    /**
     * Register a mounted admission owner's live document-route/static predicate with its captured actor scope.
     * Publish a replacement reactive Set even during setup so seeded denial can classify presentation
     * after bootstrap eligibility retires. Return an owner-specific cleanup; retain no DTO, error
     * copy or command status and confer no read/permission admission through static classification.
     */
    function registerPageOutcome(route: Readonly<Ref<string>>, isStatic: FrontendValueGetter<boolean>): FrontendVoidCallback {
        const source = {scope: capture(), route, isStatic};

        // Publish registration reactively: a seeded denial can retire bootstrap
        // during setup, before the shell has observed this mounted owner once.
        pageOutcomes.value = new Set([...pageOutcomes.value, source]);

        /**
         * Remove this captured mounted page-classification source using a replacement reactive Set.
         * Repeated cleanup leaves successor/other registrations intact.
         * The operation clears no query data or completion receipt and cannot classify a replacement
         * actor/document once this source is gone.
         */
        return function retirePageOutcome(): void {
            const remaining = new Set(pageOutcomes.value);
            remaining.delete(source);
            pageOutcomes.value = remaining;
        };
    }

    /**
     * Determine whether this route currently presents an admitted static message/denial rather than interactive startup content.
     * Check matching actor/destination completion, eligible initial-document message/error outcomes,
     * then current mounted route classifiers. Read actual live predicates without copying a snapshot;
     * ordinary field feedback cannot make an interactive page static. This shared render/reload
     * classification admits no resource read and bypasses no deliberate-recovery draft protection.
     */
    function hasStaticPageOutcome(route: Pick<RouteLocationNormalized, 'meta' | 'fullPath'>): boolean {
        const initial = initialDocumentFor(route.fullPath);
        const destination = frontendDocumentUrl(route.fullPath);
        const completion = pageCompletion.value;

        // Completion belongs to its current actor/destination. Ordinary field
        // feedback cannot turn an interactive form into a static document.
        const completed = !!completion && completion.context === session.value.context
            && frontendDocumentUrl(completion.destination) === destination;
        if (completed || (!!initial?.identityFeedback && frontendIdentityMessageFeedback.includes(initial.identityFeedback))
            || initial?.commonPage || initial?.pageEntry?.kind === 'denied' || initial?.packingError
            || initial?.identityProblem || (initial?.passwordReset && 'status' in initial.passwordReset)) return true;

        // Read the actual mounted owner's reactive classification rather than a
        // copied snapshot. Other actors, resources and disposed owners cannot
        // classify this document; fresh admission can restore dynamic content.
        for (const source of pageOutcomes.value) {
            if (isCurrent(source.scope) && source.route.value === destination && source.isStatic()) return true;
        }
        return false;
    }

    /**
     * Require startup skeleton gating only for routes marked javascriptRequired that lack a current static admitted outcome.
     * Static messages/denials remain readable while client initialization proceeds.
     * This predicate chooses presentation, not permissions or request dispatch, and shares the same
     * actual page classification used by automatic release recovery.
     */
    function requiresClientInitialization(route: Pick<RouteLocationNormalized, 'meta' | 'fullPath'>): boolean {
        return route.meta.javascriptRequired === true && !hasStaticPageOutcome(route);
    }

    /**
     * Validate a captured request scope against live application disposal/readiness, actor epoch/context and optional selected locale.
     * checkLocale defaults false so actor-owned confirmed results can survive presentation-language
     * changes; localized reads opt into stricter comparison. Currentness does not itself require
     * read-dispatch readiness, browser visibility or hydration and does not establish server permission.
     */
    function isCurrent(scope: FrontendRequestScope, checkLocale = false): boolean {
        return !disposed && ready.value && scope.epoch === epoch.value && scope.context === session.value.context
            && (!checkLocale || scope.locale === locale.value);
    }

    /**
     * Check shared new-read dispatch readiness and optional captured actor/locale scope.
     * Require undisposed ready context plus readsReady; observers separately own visibility/hydration.
     * Session revalidation may pause this gate while mounted admitted data/drafts and already
     * admitted writes retain their actual lifetimes, so a closed read barrier is not a rejected command.
     */
    function mayRead(scope?: FrontendRequestScope, checkLocale = false): boolean {
        return !disposed && readsReady.value && ready.value && (!scope || isCurrent(scope, checkLocale));
    }

    /**
     * Admit an enabled query observer only while shared reads are open and its existing error policy permits automatic dispatch.
     * Read the actual cache state after touching its revision, preserving confirmed terminal rejection
     * through Session checks. firstRead and already-fetching state retain their declared exceptions;
     * explicit Retry uses mayRead and its own deadline rather than being mistaken for automatic polling.
     */
    function mayObserve(key: readonly unknown[], firstRead = false): boolean {

        // Track cache changes without mirroring QueryClient's current failure state.
        void queryStateRevision.value;
        const state = queryClient.getQueryState(key);
        return mayRead() && (firstRead || state?.fetchStatus === 'fetching' || !isTerminalReadFailure(state?.error));
    }

    /**
     * Close old actor presentation before accepting replacement cookie authority by retiring bootstrap, private links/notices/completion and queries.
     * Clear retained identity delivery/read receipts, pause ready/read dispatch, drop page classifiers
     * and advance epoch so completed HTTP cannot republish old data. Keep existing Session evidence
     * until authoritative replacement rather than inventing an anonymous actor. Cancellation alone
     * is insufficient; the epoch fence protects all pending response/status owners as well.
     */
    function clearIdentity(): void {
        initialDocumentActive.value = false;
        pendingIdentity = undefined;
        personalLink.value = null;
        pageNotice.value = null;
        pageCompletion.value = null;

        // A previous actor's successful read and cooldown cannot describe the new
        // identity. The bootstrap promise is still drained by its existing owner.
        sessionRead.value = {error: null, pending: false};
        ready.value = false;
        readsReady.value = false;
        pageOutcomes.value = new Set();
        epoch.value++;
        void queryClient.cancelQueries();
        queryClient.clear();
        notice.value = 'state.sessionChanged';
    }

    /**
     * Close a currently ready actor after transport signals validated identity loss, then request authoritative Session recovery.
     * Already closed contexts avoid another unnecessary epoch advance.
     * Consume this background recovery rejection because refreshSession owns its warning/deadline;
     * private presentation stays closed until a successful admitted bootstrap, with no command replay.
     */
    function invalidateIdentity(): void {
        if (ready.value) clearIdentity();
        void refreshSession().catch(() => { /* Keep the private view closed until bootstrap succeeds. */ });
    }

    const api = new FrontendApi(isCurrent, invalidateIdentity, requestFetch, mayRead);

    /**
     * Publish a coherent current Session and selected locale, then observe its actual deployment metadata.
     * If an older Session read lost locale authority, preserve its useful actor/settings/deployment
     * fields while retaining the newer selected locale. Translation follows the shared locale ref;
     * this method performs no cookie command, feature read or private identity transition by itself.
     */
    function receiveSession(current: SessionViewContract, selectedLocale: Locale): void {

        // Keep the public session and the reactive translation owner in agreement. When an old
        // read loses its language authority, its remaining session fields are still useful.
        session.value = current.locale === selectedLocale ? current : {...current, locale: selectedLocale};
        locale.value = selectedLocale;
        updates.observe(current.deployment);
    }

    /**
     * Coalesce authoritative Session reads while synchronously closing new resource dispatch until recovery succeeds.
     * Honor the existing Session failure's server cooldown; return that rejection instead of a
     * skipped-success signal. fresh requests drain an older in-flight bootstrap before requesting
     * subsequent authority. Capture epoch and independent locale generation so actor evidence
     * remains authoritative while an overtaken language cannot replace newer preference. Failures
     * retain readable same-actor state and the original read warning; no identity command is repeated.
     */
    function refreshSession(fresh = false): Promise<void> {

        // Close dispatch synchronously, before visibility can re-enable a stale query.
        // Failure and server cooldown retain this barrier; presentation stays mounted.
        readsReady.value = false;
        if (disposed) return Promise.reject(new ObsoleteRequestError());
        if (bootstrapRequest) {

            // Confirmed commands need a read started after their acknowledgement.
            // Drain an older bootstrap before requesting that fresh display data.
            return fresh ? bootstrapRequest.catch(ignoreEarlierBootstrapFailure).then(refreshAfterEarlierBootstrap) : bootstrapRequest;
        }

        // Every session caller shares the existing server deadline. Reject with
        // the retained failure rather than implying that a skipped GET succeeded.
        if (!canRetryRead(sessionRead.value.error)) return Promise.reject(sessionRead.value.error);
        const generation = epoch.value;
        const capturedLocaleGeneration = localeGeneration;
        sessionRead.value = {...sessionRead.value, pending: true};

        /**
         * Adopt this successful Session read only for its still-live captured application generation.
         * Capture a matching confirmed-identity receipt before actor retirement, clear old private state
         * for actual context replacement, and choose locale according to independent locale generation.
         * Open readiness/read dispatch with a real successful timestamp; publish only the matching private
         * link/optional email-failure advisory, broadcast the identity hint and clear only the Session
         * read's stale notice. A different actor never receives another confirmation's private result.
         */
        function receiveBootstrap(current: SessionViewContract): void {
            if (disposed || generation !== epoch.value) return;

            // Capture the matching receipt before ordinary actor retirement clears private
            // state. A different authoritative actor never receives another guest's link.
            const confirmedIdentity = pendingIdentity?.session.context === current.context ? pendingIdentity : undefined;

            // An actual actor transition remains authoritative even when a language command
            // overtook this read. It must clear private queries and drafts in the usual way.
            if (current.context !== session.value.context) clearIdentity();
            const selectedLocale = capturedLocaleGeneration === localeGeneration
                ? resolveLocale(current.locale) : locale.value;
            receiveSession(current, selectedLocale);
            ready.value = true;
            readsReady.value = true;
            sessionRead.value = {error: null, updatedAt: Date.now(), pending: false};
            pendingIdentity = undefined;

            if (confirmedIdentity) {
                personalLink.value = confirmedIdentity.personalLink;

                // Registration is already committed when optional mail delivery
                // fails. Publish that advisory outcome through the existing scoped
                // notice before navigation, retaining the identity/link and never
                // turning destination recovery into another registration attempt.
                if (confirmedIdentity.emailDelivery === 'failed') {
                    pageNotice.value = {kind: 'info', messageKey: 'auth.guestEmailFailed'};
                }
                notice.value = null;
                channel?.postMessage({kind: 'identity'});
            }

            // This notice belongs to the session read, not any feature's resource read.
            // Clear only that recovered failure; logout/identity feedback remains separate.
            if (notice.value === 'state.stale') notice.value = null;
        }

        /**
         * Record a Session-read failure only while this bootstrap's application generation remains current.
         * Retain safe Error identity, pending false and the shared stale warning without discarding
         * same-actor readable content or a matching pending identity receipt. Rethrow the original
         * rejection to awaiting callers; obsolete/disposed reads cannot replace another actor's diagnostics.
         */
        function rejectBootstrap(failure: unknown): never {

            // Obsolete responses cannot replace the current actor's read notice or
            // revive a retired receipt. Ordinary failures preserve readable state.
            if (!disposed && generation === epoch.value) {
                const error = failure instanceof Error ? failure : new Error('The session read failed.');
                sessionRead.value = {...sessionRead.value, error, pending: false};
                notice.value = 'state.stale';
            }
            throw failure;
        }

        /**
         * Release this shared bootstrap Promise slot after settlement.
         * If an identity hint retired its generation while admission remains closed, queue the existing
         * replacement recovery after the old Promise drains rather than waiting for another timer.
         * A newer successful read makes that continuation inert; this cleanup replays no cookie command.
         */
        function finishBootstrap(): void {
            bootstrapRequest = undefined;

            // An identity hint can obsolete an already pending bootstrap. Its result is ignored,
            // but a second check must follow rather than leaving recovery stalled until the next timer.
            if (!disposed && !ready.value && generation !== epoch.value) {
                queueMicrotask(resumeRetiredBootstrap);
            }
        }

        /**
         * Request replacement authoritative Session recovery after a retired generation drains, only while still undisposed/unready.
         * Recheck live state in the microtask so a newer successful bootstrap suppresses duplicate work.
         * Consume failure through the existing recovery owner without adding a separate toast, read
         * clock, command replay or private-result publication.
         */
        function resumeRetiredBootstrap(): void {

            // A newer bootstrap may already have restored admission before this microtask.
            if (!disposed && !ready.value) void refreshSession().catch(keepBootstrapRecovery);
        }

        /**
         * Intentionally consume the background replacement bootstrap rejection after its real owner records warning/cooldown.
         * This callback owns no new feedback or retry state and returns no successful-read evidence.
         * The closed/current context follows refreshSession's recovery rules rather than an unhandled
         * background Promise or automatic repetition of an identity command.
         */
        function keepBootstrapRecovery(): void {

            // refreshSession already publishes the current failure and cooldown.
        }

        bootstrapRequest = api.bootstrap().then(receiveBootstrap).catch(rejectBootstrap).finally(finishBootstrap);
        return bootstrapRequest;
    }

    /**
     * Consume an older bootstrap rejection only while draining it for a requested subsequent authoritative read.
     * Its existing Session owner retains the actual failure and server deadline.
     * The next refreshSession invocation still enforces that deadline; swallowing here never
     * claims the earlier GET succeeded or allows a command replay.
     */
    function ignoreEarlierBootstrapFailure(): void {

        // The existing bootstrap owner retains its failure and retry deadline.
    }

    /**
     * Request the ordinary authoritative Session read after an older in-flight Promise has drained.
     * Reuse shared coalescing/current deadline instead of opening a second bootstrap implementation.
     * Return its existing Promise/failure so the confirmed-result delivery caller observes actual
     * read outcome, not a warm cache snapshot or a skipped callback.
     */
    function refreshAfterEarlierBootstrap(): Promise<void> {
        return refreshSession();
    }

    /**
     * Serialize explicit locale preference writes and return shared completion for rapid successive choices.
     * Ignore while actor admission is unready; otherwise keep only the latest desired locale and
     * retain one release-update command lease across the sequence. Mounted drafts/current actor
     * remain intact, and only a confirmed preference retires dependent translated query families.
     * This prevents racing cookie responses rather than relying only on response-publication guards.
     */
    function changeLocale(nextLocale: Locale): Promise<void> {
        if (!ready.value) return Promise.resolve();
        desiredLocale = nextLocale;
        if (localeRequest) return localeRequest;
        const finishUpdateCommand = updates.commandStarted();

        // Serialize cookie-writing commands, coalescing clicks to the latest desired preference.
        // A response guard alone cannot prevent an older HTTP response overwriting the newer cookie.

        /**
         * Consume queued locale choices serially, skipping the already selected locale and capturing actor scope per actual write.
         * A confirmed current response advances locale generation, publishes coherent Session/translation
         * and cancels/invalidates only actual localized families for that actor. Actor retirement stops
         * further writes; failure propagates to the explicit caller without optimistic language adoption
         * or erasing a valid older Session read's independent authority.
         */
        async function updateLocalePreference(): Promise<void> {
            while (desiredLocale !== null) {

                // Consume this choice before awaiting so later clicks coalesce
                // into the next iteration rather than race this cookie response.
                const requested = desiredLocale;
                desiredLocale = null;
                if (requested === locale.value) continue;
                const scope = capture();
                const current = await api.setLocale(requested, scope);
                if (!isCurrent(scope)) { desiredLocale = null; return; }

                // Locale does not change actor identity: keep dirty editors and their focus mounted.
                // Increment only on confirmation: a failed preference must not silence a valid read.
                localeGeneration++;
                receiveSession(current, resolveLocale(current.locale));

                // Machine projections have locale-free keys and keep their current reads.
                // Retire translated families only; their new keys receive selected-language data.
                const translated = {predicate: isTranslatedQuery};
                await queryClient.cancelQueries(translated);
                await queryClient.invalidateQueries(translated);

                /**
                 * Select actual locale-dependent query families for the actor captured by this confirmed language preference.
                 * Delegate key interpretation to the canonical localized-family matcher.
                 * Machine projections retain their locale-free keys/reads, and this predicate grants no new
                 * feature admission or authority to retain another actor's translated DTO.
                 */
                function isTranslatedQuery(query: Parameters<typeof belongsToLocalizedQueryFamily>[0]): boolean {
                    return belongsToLocalizedQueryFamily(query, scope.context);
                }
            }
        }

        /**
         * Clear the shared locale-write Promise slot and release this sequence's update-command lease.
         * Run after success or failure so deliberate controls and guarded release recovery observe
         * settlement without overlapping cookie writes. The cleanup neither retries a rejected preference
         * nor marks an unconfirmed language saved.
         */
        function finishLocalePreference(): void {
            localeRequest = undefined;
            finishUpdateCommand();
        }

        localeRequest = updateLocalePreference().finally(finishLocalePreference);
        return localeRequest;
    }

    /**
     * Accept a confirmed cookie-changing result only through a subsequent authoritative Session read.
     * Close old actor evidence/queries, retain the bounded confirmation privately, drain any bootstrap
     * that could have captured the earlier cookie and request fresh authority. Require resulting
     * Session context to match or throw obsolete; only a matching read publishes its private guest
     * link/advisory, and recovery never repeats registration/login itself.
     */
    async function acceptIdentity(result: FrontendIdentityConfirmation): Promise<void> {

        // A focus/bootstrap read may have captured the cookie before the command changed it.
        // Retire that generation and drain its promise before asking for authoritative new state.
        // Reusing it would incorrectly compare a successful login to the old anonymous context.
        clearIdentity();
        pendingIdentity = result;
        if (bootstrapRequest) await bootstrapRequest.catch(() => {});
        await refreshSession();
        if (session.value.context !== result.session.context) throw new ObsoleteRequestError();
    }

    /**
     * Start the shared browser hydration/Session visibility-focus-online-identity lifecycle and return its disposer.
     * Browser startup enables hydration, joins authoritative Session before resource recovery, observes
     * other-tab identity hints and polls identity only every thirty seconds. SSR installs no native
     * effects and returns request-local cleanup. Both disposers retire epochs before releasing query/
     * translation/update/page references; admitted command callbacks cannot publish into the disposed
     * application, and no private draft or receipt is persisted across documents.
     */
    function start(): FrontendVoidCallback {
        if (!browser) return () => {
            disposed = true;
            readsReady.value = false;
            stopQueryState();
            epoch.value++;
            stopLanguage();
            updates.dispose();
            pageOutcomes.value = new Set();
            queryClient.clear();
        };
        hydrated.value = true;
        let checking = false;
        let foregroundPending = false;

        /**
         * Join authoritative Session recovery before optional active-resource recovery while visible and not already checking/disposed.
         * Default refreshReads true for focus/reconnect; the periodic identity check supplies false.
         * Join observers already resumed by admission with cancelRefetch false, retaining their own
         * server deadlines. Consume failure at the existing bootstrap/query surface. A foreground
         * event received during this cycle may start one later check through the same admission.
         */
        async function revalidate(refreshReads = true): Promise<void> {
            if (disposed || checking || document.visibilityState === 'hidden') return;
            checking = true;
            try {
                await refreshSession();

                // Reopening admission can already start stale observers. Join those
                // reads; ordinary focus recovery must not cancel and issue them twice.
                if (ready.value && refreshReads) await queryClient.refetchQueries({type: 'active',
                    predicate: query => canRetryRead(query.state.error)}, {cancelRefetch: false});
            } catch {

                // The bootstrap owner records only a current failure. A retired
                // request must never create another actor's warning here.
            } finally {
                checking = false;
                drainForeground();
            }
        }

        /** Consume one retained event only after its earlier cycle settles, then recheck visibility and disposal. */
        function drainForeground(): void {
            if (!foregroundPending) return;
            foregroundPending = false;
            onForeground();
        }

        /**
         * Revalidate on focus, reconnect or return to visibility. Coalesce foreground events during a running
         * refresh into one later Session check, including a bootstrap started by another caller. The event
         * carries no actor or request data; the usual admission and retry deadlines apply again after settlement.
         */
        function onForeground(): void {
            if (disposed || document.visibilityState === 'hidden') return;
            if (checking) { foregroundPending = true; return; }
            if (bootstrapRequest) {

                // A direct Session read might otherwise absorb this event into its earlier response.
                if (!foregroundPending) {
                    foregroundPending = true;
                    void bootstrapRequest.then(drainForeground, drainForeground);
                }
                return;
            }
            void revalidate();
        }

        /**
         * Publish actual document visibility and revalidate on restoration.
         * Close readsReady before making visible true because synchronous image/disclosure watchers
         * may otherwise dispatch with an old cookie context. Hidden state starts no recovery;
         * resource drafts and already admitted command results retain their existing owners.
         */
        function visibilityChanged(): void {
            const resumed = document.visibilityState !== 'hidden';

            // Synchronous image/disclosure watchers can dispatch in this assignment.
            // Close admission before publishing visibility, then bootstrap normally.
            if (resumed) readsReady.value = false;
            visible.value = resumed;
            if (visible.value) onForeground();
        }

        /**
         * Treat a browser identity-channel hint as authority to retire the old local actor view, then revalidate actual Session.
         * Broadcast payload is not trusted as replacement identity evidence.
         * Epoch/query retirement fences old private results immediately; the authoritative GET decides
         * the new actor and no local consent guard can preserve another actor's stale private data.
         */
        function identityHint(): void {
            clearIdentity();
            void revalidate();
        }

        document.addEventListener('visibilitychange', visibilityChanged);
        window.addEventListener('focus', onForeground);
        window.addEventListener('online', onForeground);
        if ('BroadcastChannel' in window) {
            channel = new BroadcastChannel('surveyor-identity');
            channel.addEventListener('message', identityHint);
        }
        const timer = window.setInterval(() => { void revalidate(false); }, 30_000);
        return () => {
            disposed = true;
            foregroundPending = false;
            readsReady.value = false;
            stopQueryState();

            // Retained operation statuses observe actor generations. Retire every
            // scope on application disposal too, so detached guards release even
            // when an unresolved HTTP operation never settles after page departure.
            epoch.value++;
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', visibilityChanged);
            window.removeEventListener('focus', onForeground);
            window.removeEventListener('online', onForeground);
            channel?.close();
            stopLanguage();
            updates.dispose();
            identityGuards.clear();
            pageOutcomes.value = new Set();
            void queryClient.cancelQueries();
            queryClient.clear();
        };
    }

    return {api, bootstrap, browser, queryClient, session, epoch, locale, i18next, visible, hydrated, initialContentReady, ready, readsReady, sessionRead, notice, pageNotice, pageCompletion, personalLink, messages, pageTitle, updates,
        capture, initialDocumentFor, retireInitialDocument, registerPageOutcome, hasStaticPageOutcome, requiresClientInitialization,
        isCurrent, mayRead, mayObserve, refreshSession, acceptIdentity, registerIdentityGuard, mayChangeIdentity,
        changeLocale, invalidateIdentity, start};
}

/**
 * Observe actual Router commitments for one context, independently of whichever feature component is mounted.
 * Return the Router subscription cleanup for browser startup or SSR rendering lifetime.
 * Failed/cancelled navigation does not consume initial evidence; the context compares committed
 * path/query with the original document while preserving same-document fragments.
 */
export function observeInitialDocument(context: FrontendContext, router: Router): FrontendVoidCallback {
    return router.afterEach(

    /**
     * Retire original bootstrap eligibility only after this Router transition commits without failure.
     * Pass the actual destination fullPath to the context's single document-boundary owner.
     * The observer clears no feature draft/feedback and cannot consume initial evidence for a
     * blocked guard, failed chunk or navigation that never became current.
     */
    function retireCommittedDocument(to, _from, failure): void {
        if (!failure) context.retireInitialDocument(to.fullPath);
    });
}

/**
 * Choose automatic visible-read cadence from the actual failure, count and per-owner jitter.
 * Obsolete or confirmed terminal rejection stops polling. A server retryAt remains authoritative
 * with at least the ordinary thirty-second interval; other failures use bounded thirty/sixty
 * second backoff, and healthy reads add jitter. This selector schedules nothing and cannot
 * bypass the transport's shared deadline or establish current read success.
 */
export function refreshInterval(error: Error | null, failures: number, jitter: number): FrontendQueryRefreshInterval {
    if (error instanceof ObsoleteRequestError) return false;
    if (error instanceof ApiFailure) {
        if (error.retryAt !== null) return Math.max(error.retryAt - Date.now(), 30_000);

        // Only a validated rejection can make a client/input error terminal. An
        // unusable proxy response retains ordinary bounded read recovery instead
        // of leaving a visible shared view permanently stale after its raw 4xx.
        if (isTerminalReadFailure(error)) return false;
    }
    return error ? Math.min(30_000 * 2 ** Math.min(failures, 1), 60_000) : 30_000 + jitter;
}

/**
 * Check only whether an ApiFailure's retained server retryAt is absent or already reached.
 * Other errors remain explicitly retryable; terminal automatic-retry policy is a distinct owner.
 * Focus/manual/polling callers combine this deadline with their own admission/lifetime guards,
 * and true neither dispatches a request nor proves recovered authority or command rejection.
 */
export function canRetryRead(error: Error | null): boolean {
    return !(error instanceof ApiFailure) || error.retryAt === null || error.retryAt <= Date.now();
}
