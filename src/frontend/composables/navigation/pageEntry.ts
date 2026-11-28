/**
 * Owns the common Vue boundary between server-owned page admission, explicit command completion and Router delivery.
 * Resource wrappers supply generated entry reads/query families and their denial dependencies; this owner
 * fences asynchronous results by actor, locale, visit and admission generation, retires denied private
 * presentation immediately, and keeps an already admitted editor mounted while redirect guards decide
 * about its draft. Separate in-memory receipts retain only already confirmed command destinations/read
 * dependencies across mounted consumers and failed delivery, so Retry repeats reads/navigation rather
 * than creation, identity changes or other irreversible commands. Feature authorization, form values,
 * protected query payloads and saved scroll state remain with their actual server/component/query owners.
 */


import type {EntryNoticeContract, PageEntryOutcomeContract} from '../../../types/shared/ApiSchemas';
import type {PageEntryCreateConfirmedNavigationDestinationScope, PageEntryUsePageEntryEntry, PageEntryUsePageEntryContextEpoch, PageEntryReadCurrentEntrySignalQueryKey, EntityEntryRetirement, EntityEntryRetirementSource, EntityRouteIntent} from '../../../types/browser/FrontendEntityTypes';
import type {FrontendConfirmedNavigation, FrontendContext, FrontendIdentityConfirmation, FrontendPageEntryDenial, FrontendPageEntrySource, FrontendRequestScope, FrontendVoidCallback} from '../../../types/browser/FrontendUiTypes';
import type {RouteLocationNormalized, Router} from 'vue-router';
import type {QueryCacheNotifyEvent} from '@tanstack/vue-query';

import type {MessageKey} from '../../../types/shared/LocalizationTypes';

import {computed, getCurrentInstance, onBeforeUnmount, ref, shallowRef, toRaw, watch} from 'vue';
import {isNavigationFailure, useRoute, useRouter} from 'vue-router';
import {hashKey, useQuery} from '@tanstack/vue-query';
import {frontendDocumentUrl, safeFrontendReturn} from '../../../common/lib/frontendIdentity';
import {isPlainMessageKey} from '../../../common/localization/translator';
import {canRetryRead, useActionState, useFrontend} from '../../app/context';
import {isReadDenial} from '../../app/transport/transport';
import {ApiFailure} from '../../app/transport/errors';
import {ObsoleteRequestError} from '../../app/transport/errors';
import {
    invalidateQueryFamilies, queryFamilyReadError, refetchFreshQueries, refetchFreshQuery, retireQueryFamily,
    useQueryAdmission,
} from '../../app/queries/queryCache';
import {belongsToQueryFamily} from '../../app/queries/queryKeys';
import {useReadRetry, useReadRetryAt} from '../commands/feedback';
import {observePageNavigation} from './pageNavigation';
import type {FrontendPageCompletion} from '../../../types/shared/FrontendTypes';

/**
 * Select list-resource query families that must retire after the supplied entry denial.
 * Use the feature's actual key constructors and captured actor/resource/intent plus additional dependencies.
 * Ordinary denials preserve independent public guest admission; a missing root additionally retires
 * the opposite entry intent, guest read and only inactive duplicate reads. Mounted copy drafts retain
 * their own lifetime, and the producing entry/creation owners perform actual cancellation and cleanup.
 */
export function entityEntryRetirement(source: EntityEntryRetirementSource): EntityEntryRetirement {
    const {status, actor, resource, intent, keys} = source;
    const families = [keys.detailFamily(actor, resource), keys.editors(actor, resource), ...source.additionalFamilies];

    // Ordinary denial does not revoke independent public guest admission. A
    // missing root invalidates both intents without broadening feature authority.
    if (status === 404) families.push(keys.entry(actor, resource, intent === 'guest' ? 'detail' : 'guest'), keys.guest(actor, resource));

    // Only inactive copies retire; an already mounted duplicate owns its draft.
    return {families, inactiveFamilies: status === 404 ? [keys.duplicate(actor, resource)] : []};
}

/**
 * Derive guest/admin/detail intent from Vue Router's canonical matched resource records.
 * Inspect declared route suffixes so accepted case and trailing-slash URL equivalents preserve the
 * same server-read/render intent. Route parameters, query values and history remain unchanged;
 * this classification supplies a feature read choice rather than deciding resource permission itself.
 */
export function resourceRouteIntent(route: RouteLocationNormalized): EntityRouteIntent {

    // Matched records retain their declared spelling even when the visitor's
    // path differs. No normalization changes parameters, query values or history.
    if (route.matched.some(record => record.path.endsWith('/guest'))) return 'guest';
    return route.matched.some(record => record.path.endsWith('/admin')) ? 'admin' : 'detail';
}

/**
 * Identify a primary unmodified click eligible for the shared SPA navigation path.
 * Use the supplied delegated anchor or currentTarget and reject prevented events, nonprimary buttons,
 * modifiers, download links and explicit non-self targets. False preserves native captured-href/tab
 * behavior; the predicate itself neither prevents default nor navigates, authorizes or rewrites a URL.
 */
export function isOrdinaryNavigation(event: MouseEvent, anchor?: HTMLAnchorElement): boolean {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return false;

    // Delegated content handlers supply the actual anchor; direct handlers use
    // currentTarget. Both retain one policy for modifiers, downloads and targets.
    const link = anchor ?? event.currentTarget as HTMLAnchorElement | null;
    return !link?.hasAttribute('download') && (!link?.target || link.target === '_self');
}

/**
 * Resolve a candidate destination through the existing same-application safe-return boundary and Router serializer.
 * Resolve the structured path/query/hash again so equivalent encoded return paths compare consistently
 * after Router redirects. Return the canonical fullPath without changing history or admitting a read;
 * invalid/external destinations follow safeFrontendReturn's established fallback policy.
 */
function pageDestination(router: Router, url: string): string {
    const resolved = router.resolve(safeFrontendReturn(url));

    // Router redirects may reserialize a decoded query. Resolve its structured location
    // once so equivalent encoded return paths do not appear to be a failed commitment.
    return router.resolve({path: resolved.path, query: resolved.query, hash: resolved.hash}).fullPath;
}

/**
 * Apply a generated server entry outcome only while the captured actor/locale and expected origin document remain current.
 * Denied returns false, render returns true, and redirect safely canonicalizes then replaces the URL.
 * Capture the exact admitted lazy-navigation object and live notice/personal-link feedback at commitment
 * so actor retirement cancels only this attempt and dismissed messages cannot reappear. Return false
 * for cancellation/delivery failure, release temporary Router guards in finally, and leave feature
 * policy and draft-discard decisions with their existing server and mounted guard owners.
 */
export async function navigatePageEntry(context: FrontendContext, router: Router,
    outcome: PageEntryOutcomeContract,
    scope: FrontendRequestScope = context.capture(),
    expectedRoute: string = router.currentRoute.value.fullPath): Promise<boolean> {
    if (!context.isCurrent(scope, true)
        || frontendDocumentUrl(router.currentRoute.value.fullPath) !== frontendDocumentUrl(expectedRoute)) return false;
    if (outcome.kind === 'denied') return false;
    if (outcome.kind === 'render') return true;

    // The existing return owner rejects external and malformed destinations. The server's
    // projection supplies the actual destination; frontend code only enforces that boundary.
    const destination = pageDestination(router, outcome.url);

    // A server-owned canonical redirect can follow an identity redirect before a page is
    // shown. Keep that transition's feedback until its rendered destination; ordinary user
    // departures still clear it in the shell, and identity retirement removes old notices.
    let notice = outcome.notice ?? context.pageNotice.value;
    let personalLink: string | null = null;

    // Header transitions can return to their current URL after changing identity.
    // That destination is already committed; a duplicated router replacement is not a
    // failed completion and must still publish its one-time feedback without new history.
    if (router.currentRoute.value.fullPath === destination) {
        context.pageNotice.value = notice;
        return true;
    }

    // Bind only this admitted Router attempt before lazy component delivery.
    // A later deliberate visit can have the same URL but a different route
    // object; this old actor must never cancel that newer user's navigation.
    let admittedNavigation: RouteLocationNormalized | undefined;
    const stopStart = router.beforeEach(

    /**
     * Capture the first Router destination object matching this redirect and its expected originating document.
     * The exact attempt identity lets the later guard distinguish an obsolete lazy admission from a
     * newer deliberate navigation to the same URL. This beforeEach observer changes no route or feedback
     * and cannot cancel an unrelated visit merely because its textual destination matches.
     */
    function captureEntryNavigation(to, from): void {
        if (!admittedNavigation && to.fullPath === destination
            && frontendDocumentUrl(from.fullPath) === frontendDocumentUrl(expectedRoute)) admittedNavigation = to;
    });

    // The shell retires document flashes on accepted departure. A canonical server
    // redirect carries those same flashes into its rendered destination. Capture at
    // the final commitment phase, so expiration/dismissal during lazy delivery cannot
    // revive an old message or private link when the destination eventually arrives.
    const stopCarry = router.beforeResolve(

    /**
     * Fence this captured lazy redirect against actor retirement and collect still-live feedback just before commitment.
     * Return false only for this exact obsolete admitted attempt; ignore nonmatching origin/destination
     * or noncurrent scope. Carry the outcome notice or current shared notice and personal link at this
     * late phase so dismissal/expiry during loading is not undone by a stale pre-navigation snapshot.
     */
    function carryDestinationFeedback(to, from): boolean | void {

        // Identity retirement can occur while a lazy Login module is loading.
        // Cancel this obsolete admission before commitment, rather than merely
        // hiding its notice after it has moved the new actor to the wrong page.
        if (to === admittedNavigation && !context.isCurrent(scope)) return false;
        if (to.fullPath !== destination || frontendDocumentUrl(from.fullPath) !== frontendDocumentUrl(expectedRoute)
            || !context.isCurrent(scope)) return;
        notice = outcome.notice ?? context.pageNotice.value;
        personalLink = context.personalLink.value;
    });
    try {
        const result = await router.replace(destination);
        if (isNavigationFailure(result) || !context.isCurrent(scope)
            || router.currentRoute.value.fullPath !== destination) return false;

        // Apply one-time feedback after commitment. A cancelled dirty-form guard leaves its input
        // and earlier notice untouched; the shell dismisses this notice on the next committed visit.
        context.pageNotice.value = notice;
        context.personalLink.value = personalLink;
        return true;
    } catch {

        // Failed lazy delivery is already reported by the router's application-owned error
        // handler. Admission must leave this visit intact rather than reject a watch callback.
        return false;
    } finally {
        stopStart();
        stopCarry();
    }
}

/**
 * Install a plain-message completion receipt for an already confirmed command and deliver its canonical destination.
 * Require the captured current actor/origin and a known plain message key; retain only context,
 * destination, key and presentation kind in application memory. Optional confirmed-navigation ownership
 * adds read-only delivery recovery. Without that owner, restore the previous receipt only if failed
 * delivery still owns the installed one; never overwrite feedback retired by an identity transition.
 */
export async function completePageEntry(context: FrontendContext, router: Router, destination: string,
    messageKey: MessageKey, kind: FrontendPageCompletion['kind'],
    scope: FrontendRequestScope = context.capture(),
    origin: string = router.currentRoute.value.fullPath,
    navigation?: FrontendConfirmedNavigation): Promise<boolean> {
    if (!context.isCurrent(scope) || frontendDocumentUrl(router.currentRoute.value.fullPath) !== frontendDocumentUrl(origin)
        || !isPlainMessageKey(messageKey)) return false;
    const previous = context.pageCompletion.value;
    const receipt = {context: scope.context, destination: pageDestination(router, destination), messageKey, kind};
    context.pageCompletion.value = receipt;
    const installed = context.pageCompletion.value;

    // A confirmed command belongs to its actor, not the language used to submit it.
    // Capture the current locale for navigation; the typed receipt translates reactively.
    const committed = await navigateConfirmedEntry(context, router,
        {kind: 'redirect', url: receipt.destination, notice: null}, origin, navigation);

    // Identity retirement may already have removed this receipt. Restore an earlier
    // presentation only when this unsuccessful navigation still owns the current one.
    if (!committed && !navigation && context.pageCompletion.value === installed) context.pageCompletion.value = previous;
    return committed;
}

// useFrontend returns a component-local translation binding around these same session refs.
// Key by that request/application owner so two confirmed transitions cannot resume old navigation.
const identityNavigations = new WeakMap<FrontendContext['session'], FrontendVoidCallback>();

/**
 * Retain only confirmed identity context and intended entry delivery after its authoritative bootstrap failed.
 * Observe the current application's Session readiness and Router completion from the original document.
 * A matching recovered actor resumes destination delivery once; mismatch or accepted departure retires
 * observers. The Session owner retains private command results, and Retry never replays login/registration.
 */
function retainIdentityNavigation(context: FrontendContext, router: Router, confirmedContext: string | null,
    outcome: PageEntryOutcomeContract, origin: string,
    completion?: FrontendConfirmedNavigation): void {
    const navigation = observePageNavigation(router, {finished: resumeNavigation});
    const stop = watch(() => [context.ready.value, context.session.value?.context, context.epoch.value], resumeNavigation);
    identityNavigations.set(context.session, retireNavigation);

    /**
     * Remove this retained identity-delivery readiness watcher and Router observer.
     * Delete the per-Session registry slot only if it still refers to this continuation, protecting
     * a successor's recovery registration. The operation clears no Session result, form fields or
     * confirmed command; it only retires delivery observation for this origin/context pair.
     */
    function retireNavigation(): void {
        stop();
        navigation.dispose();
        if (identityNavigations.get(context.session) === retireNavigation) identityNavigations.delete(context.session);
    }

    /**
     * Consume this confirmed identity destination only from its original document after matching Session readiness.
     * Wait while bootstrap or lazy navigation is pending; departure retires immediately. Once ready,
     * remove observers before comparing/delivering so another bootstrap cannot deliver it twice.
     * A context mismatch ends the continuation without navigating a superseding actor or replaying a write.
     */
    function resumeNavigation(): void {
        if (frontendDocumentUrl(router.currentRoute.value.fullPath) !== frontendDocumentUrl(origin)) {
            retireNavigation();
            return;
        }
        if (!context.ready.value || navigation.pending()) return;

        const matches = context.session.value?.context === confirmedContext;
        retireNavigation();
        if (matches) void navigateConfirmedEntry(context, router, outcome, origin, completion);
    }

    // A Retry can finish in the same tick that the failed command relinquishes its handler.
    resumeNavigation();
}

/**
 * Accept a confirmed identity result through the Session owner, then deliver its server-owned entry outcome.
 * Retire an older retained identity continuation first. If bootstrap leaves admission unready at the
 * original document, retain only matching-context destination recovery and return false; a superseding
 * actor cannot consume the old confirmation. Optional confirmed-navigation ownership preserves delivery
 * recovery, while the identity command itself remains complete and is never repeated here.
 */
export async function completeIdentityEntry(context: FrontendContext, router: Router,
    result: FrontendIdentityConfirmation,
    outcome: PageEntryOutcomeContract,
    origin: string = router.currentRoute.value.fullPath,
    navigation?: FrontendConfirmedNavigation): Promise<boolean> {
    identityNavigations.get(context.session)?.();
    try {
        await context.acceptIdentity(result);
    } catch {
        if (!context.ready.value && frontendDocumentUrl(router.currentRoute.value.fullPath) === frontendDocumentUrl(origin)) {
            retainIdentityNavigation(context, router, result.session.context, outcome, origin, navigation);
            return false;
        }

        // A superseding authoritative actor is never allowed to consume this confirmation.
        if (context.session.value?.context !== result.session.context) return false;
    }
    return navigateConfirmedEntry(context, router, outcome, origin, navigation);
}

/**
 * Deliver the caller's existing confirmed entry outcome from its captured origin.
 * Redirects use the optional confirmed-navigation receipt with a fresh presentation scope; render
 * and denial retain ordinary navigatePageEntry semantics. The adapter adds delivery recovery only,
 * without inventing a feature URL, message, permission decision or a second identity command.
 */
function navigateConfirmedEntry(context: FrontendContext, router: Router,
    outcome: PageEntryOutcomeContract, origin: string,
    navigation?: FrontendConfirmedNavigation): Promise<boolean> {
    if (navigation && outcome.kind === 'redirect') {
        return navigation.navigate(outcome.url, context.capture(), origin, outcome.notice);
    }
    return navigatePageEntry(context, router, outcome, context.capture(), origin);
}

// Identity admission replaces epoch-keyed route instances, including after a healthy
// bootstrap. This application-local owner keeps only canonical delivery receipts across
// those remounts. Separate SSR requests/browser apps have separate session ref keys.
const confirmedNavigations = new WeakMap<FrontendContext['session'], ReturnType<typeof createConfirmedNavigation>>();

/**
 * Create one application-local owner for already confirmed destination/read-delivery receipts.
 * Namespace logical consumers by component type and optional stable identity; retain no form or feature
 * read callback. Shared guards protect pending/retained delivery, query events expose existing causal
 * read deadlines, and mounted-consumer counts select fallback controls. Final consumer release retires
 * all subscriptions/receipts; separate Session-ref owners never share SSR requests or browser applications.
 */
function createConfirmedNavigation(context: FrontendContext, router: Router) {
    const receipt = shallowRef<PageEntryCreateConfirmedNavigationDestinationScope>();
    const pending = ref(false);

    // Query remains the only read/error owner. Cache events make that existing
    // state reactive for mounted Retry controls without copying projections or
    // retaining a feature callback in this application-owned receipt.
    const readRevision = ref(0);
    const stopReadState = context.queryClient.getQueryCache().subscribe(receiveDependencyState);
    const mountedOwners = shallowRef(new Map<unknown, number>());
    const logicalOwners = new Map<unknown, Map<string, object>>();
    let owners = 0;
    let disposed = false;

    /**
     * Resolve a logical receipt owner from component type and an optional stable repeated-region identity.
     * Without identity use component type directly; otherwise intern an opaque token in that component's
     * application-local identity map. Callers rendering simultaneous instances of one type must provide
     * distinct stable identities; no field values, resource policy or private data enter these owner tokens.
     */
    function identifyOwner(component: unknown, identity?: string): unknown {
        if (identity === undefined) return component;
        let identities = logicalOwners.get(component);
        if (!identities) {
            identities = new Map();
            logicalOwners.set(component, identities);
        }
        let owner = identities.get(identity);
        if (!owner) {
            owner = {};
            identities.set(identity, owner);
        }
        return owner;
    }

    // A release update must not silently reload the old creation form while its confirmed
    // entity's destination is still awaiting delivery. No receipt is persisted or replayed.
    const removeUpdateGuard = context.updates.registerGuard(canReload);
    const removeIdentityGuard = context.registerIdentityGuard(canChangeIdentity);
    const removeNavigationGuard = router.beforeEach(admitNavigation);
    const removeNavigationFinish = router.afterEach(retireDepartedReceipt);
    const stopIdentity = watch(() => [context.ready.value, context.session.value?.context, context.epoch.value], retireObsoleteReceipt);
    if (context.browser) window.addEventListener('beforeunload', protectPendingDeparture);

    /**
     * Permit automatic release reload only when neither destination delivery nor a retained confirmed receipt exists.
     * Failed delivery still retains its receipt and therefore keeps reload closed, preventing return to
     * a repeatable creation form. This pure guard prompts no user and does not alter the confirmed
     * business result, target URL or command availability itself.
     */
    function canReload(): boolean {
        return !pending.value && receipt.value === undefined;
    }

    /**
     * Allow identity transition only while confirmed destination delivery is not currently pending.
     * An idle retained receipt does not itself block a deliberate identity change; the scope watcher
     * then retires obsolete ownership. The predicate protects in-flight delivery without replaying a
     * command, discarding fields or treating a failed delivery as an unconfirmed write.
     */
    function canChangeIdentity(): boolean {
        return !pending.value;
    }

    /**
     * Report whether this shared owner has an empty delivery slot and is neither disposed nor pending.
     * Feature commands use this independent receipt-based admission before another irreversible result
     * would need delivery. Mounted component existence alone cannot reopen a slot containing a confirmed
     * destination, and this predicate does not establish permission to execute the business command.
     */
    function mayNavigate(): boolean {
        return !disposed && !pending.value && receipt.value === undefined;
    }

    /**
     * Guard Router departure while this owner's confirmed destination delivery is pending.
     * Allow the receipt's actual target and fragment-only same-document movement; otherwise block a
     * competing transition until delivery settles. An idle retained receipt leaves deliberate navigation
     * to normal draft guards, and actual commitment later retires a receipt whose origin was left.
     */
    function admitNavigation(to: RouteLocationNormalized, from: RouteLocationNormalized): boolean {
        return !pending.value || to.fullPath === receipt.value?.destination
            || frontendDocumentUrl(to.fullPath) === frontendDocumentUrl(from.fullPath);
    }

    /**
     * Request native browser departure protection when pending or retained confirmed delivery makes automatic reload unsafe.
     * Use the same canReload predicate for failed-delivery receipts and active attempts. Browser prompt
     * behavior stays native; this handler neither acknowledges a business command nor clears its target
     * when reload/close is attempted.
     */
    function protectPendingDeparture(event: BeforeUnloadEvent): void {

        // Failed delivery retains the confirmed destination too. Browser reload/close must
        // ask for deliberate departure instead of silently returning to a repeatable form.
        if (canReload()) return;
        event.preventDefault();
        event.returnValue = '';
    }

    /**
     * Forget retained confirmed delivery only after a successful Router commitment leaves its originating document.
     * Failed/cancelled navigation and fragment-only movement preserve recovery. The receipt's business
     * operation remains confirmed regardless of removal; this observer does not reset a creation draft
     * or start a replacement command, read or navigation.
     */
    function retireDepartedReceipt(_to: RouteLocationNormalized, _from: RouteLocationNormalized,
        failure?: unknown): void {

        // Failed/canceled navigation still belongs to the form that confirmed the write.
        if (!failure && receipt.value
            && frontendDocumentUrl(router.currentRoute.value.fullPath) !== frontendDocumentUrl(receipt.value.origin)) {
            receipt.value = undefined;
        }
    }

    /**
     * Clear a retained receipt when its captured actor/context scope is no longer current.
     * The watcher shares actual Session readiness/context/epoch state rather than maintaining another
     * identity store. Removing obsolete delivery cannot publish its notice or destination under a
     * replacement actor, and it never reverses or repeats the already confirmed operation.
     */
    function retireObsoleteReceipt(): void {
        if (receipt.value && !context.isCurrent(receipt.value.scope)) receipt.value = undefined;
    }

    /**
     * Observe cache events only for query families selected by the current confirmed receipt.
     * Increment a presentation revision when an event's query belongs to those actual family owners,
     * including removal/observer retirement that can release a deadline. Retain no query payload/error
     * copy; reactive consumers still obtain failure and cooldown from the existing Session/query owners.
     */
    function receiveDependencyState(event: QueryCacheNotifyEvent): void {
        const families = receipt.value?.readFamilies;
        if (families?.some(family => belongsToQueryFamily(event.query, family))) readRevision.value++;
    }

    /**
     * Read the current confirmed receipt's real Session/dependency failures and choose the most restrictive server deadline.
     * Touch the cache revision so mounted consumers react to nonreactive cache changes. A requested
     * Session refresh and dependency reads must both be retryable; return their later-deadline failure
     * without storing another error/clock. No receipt yields null, and selecting a failure performs no GET.
     */
    function retryError(): Error | null {

        // Subscribe reactive consumers to actual cache changes before reading
        // the existing query-owned errors through this nonreactive cache API.
        void readRevision.value;
        const confirmed = receipt.value;
        if (!confirmed) return null;
        const sessionFailure = confirmed.refreshSession ? context.sessionRead.value.error : null;
        const dependencyFailure = queryFamilyReadError(context.queryClient, confirmed.readFamilies);

        // Both serial read requirements must be ready. The later server
        // deadline supplies the one existing availability wakeup and display.
        const sessionDeadline = sessionFailure instanceof ApiFailure ? sessionFailure.retryAt ?? 0 : 0;
        const dependencyDeadline = dependencyFailure instanceof ApiFailure ? dependencyFailure.retryAt ?? 0 : 0;
        return sessionDeadline > dependencyDeadline ? sessionFailure : dependencyFailure ?? sessionFailure;
    }

    /**
     * Report retry admission for the supplied logical owner of the retained confirmed receipt.
     * Require matching opaque owner identity, no pending attempt and shared delivery eligibility.
     * Mounted controls add their own action lifetime/deadline wakeup; this predicate alone neither
     * performs navigation nor allows another owner to announce or consume a sibling's result.
     */
    function mayRetry(owner: unknown): boolean {
        const confirmed = receipt.value;
        return !!confirmed && !pending.value && confirmed.owner === owner && mayDeliver();
    }

    /**
     * Evaluate actual hydration, disposal, read-admission and server-cooldown requirements for retained delivery.
     * A requested Session refresh may establish read admission itself; dependency-only recovery instead
     * requires the current shared read barrier. Dependency cancellation/invalidation is a separate first-
     * handoff step that may occur while GET dispatch is paused; this predicate starts no work itself.
     */
    function mayDeliver(): boolean {
        const confirmed = receipt.value;

        // Session-refresh delivery can establish its own admission. A
        // dependency-only retry instead uses the existing shared barrier.
        return !!confirmed && !disposed && context.hydrated.value
            && (!confirmed.readFamilies.length || confirmed.refreshSession || context.mayRead(confirmed.scope))
            && canRetryRead(retryError());
    }

    /**
     * Admit fallback retry only when a receipt exists and no mounted consumer currently owns its logical identity.
     * Delegate actual scope/read/deadline/pending admission to mayRetry. Consumer counts determine
     * presentation responsibility only, not command authority or saved-state success; the fallback
     * repeats delivery of the same confirmed result rather than invoking its original operation.
     */
    function mayRetryFallback(): boolean {
        const confirmed = receipt.value;
        return !!confirmed && !mountedOwners.value.has(confirmed.owner) && mayRetry(confirmed.owner);
    }

    /**
     * Deliver the supplied owner's retained confirmed target, returning false for stale scope/origin, paused reads or failure.
     * The initial handoff may cancel/invalidate selected families once before dispatch admission; later
     * Retry repeats only required Session refresh, eligible active dependency reads and Router delivery.
     * Recheck receipt identity/actor/visit around every await and preserve confirmed success on failure.
     * Use the current locale for navigation, clear only the same committed receipt, and finally release
     * pending state plus only that receipt's exact still-live success notice when recovery remains needed.
     */
    async function retry(owner: unknown, invalidateDependencies = false): Promise<boolean> {
        const confirmed = receipt.value;
        if (!confirmed || disposed || !context.hydrated.value || pending.value || confirmed.owner !== owner
            || !invalidateDependencies && !mayDeliver()) return false;

        // A receipt may survive a remount, but cannot cross another actor or an
        // accepted departure from its originating form. Retire that obsolete
        // continuation before attempting delivery; the business command stays done.
        if (!context.isCurrent(confirmed.scope)
            || frontendDocumentUrl(router.currentRoute.value.fullPath) !== frontendDocumentUrl(confirmed.origin)) {
            receipt.value = undefined;
            return false;
        }

        pending.value = true;
        try {

            // The first confirmed handoff owns cancellation/invalidation before
            // yielding. Sibling removals see this same receipt throughout that
            // await; cooldowns pause GETs without leaving old snapshots current.
            // Later Retry repeats only delivery reads, not this broad invalidation.
            if (invalidateDependencies && confirmed.readFamilies.length) {
                try { await invalidateQueryFamilies(context.queryClient, confirmed.readFamilies); }
                catch { return false; }
                if (receipt.value !== confirmed || !context.isCurrent(confirmed.scope)) return false;
            }
            if (!mayDeliver()) return false;

            // Keep this serial display requirement in the shared receipt rather
            // than retaining a feature callback after its component has retired.
            // Failure retains confirmed success; Retry repeats only reads/delivery.
            if (confirmed.refreshSession) {
                try { await context.refreshSession(true); }
                catch { return false; }
                if (receipt.value !== confirmed || !context.isCurrent(confirmed.scope)) return false;
            }
            if (confirmed.readFamilies.length) {
                try {

                    // Reuse eligible mounted read owners, including their own
                    // cancellation/authority checks. Closed or absent families
                    // stay untouched; destination mounting admits its cold GET.
                    await refetchFreshQueries(context.queryClient, {type: 'active', predicate: belongsToDependency},
                        ownsDependencyRead, {allowEmpty: true});
                } catch { return false; }
                if (!ownsDependencyRead()) return false;
            }

            // Retry only destination delivery with the current presentation
            // language. Clear this exact receipt after commitment; a newer owner
            // or failed navigation must not lose its retained recovery state.
            const committed = await navigatePageEntry(context, router,

                // Carry only feedback that is still live at Router commitment.
                // A dismissed/expired initial success must never return on Retry.
                {kind: 'redirect', url: confirmed.destination, notice: null}, context.capture(), confirmed.origin);
            if (committed && receipt.value === confirmed) receipt.value = undefined;
            return committed;
        } finally {
            pending.value = false;

            // An idle retained receipt means delivery needs deliberate recovery.
            // Its common warning already explains the confirmed operation; remove
            // only that operation's exact success to avoid two alerts for one
            // action. Equal message keys from a newer receipt remain independent.
            if (receipt.value === confirmed && confirmed.notice
                && toRaw(context.pageNotice.value) === toRaw(confirmed.notice)) context.pageNotice.value = null;
        }

        /**
         * Match a cache query against the family prefixes captured with this confirmed receipt.
         * Delegate tuple interpretation to belongsToQueryFamily rather than assuming feature-specific positions.
         * The selection supports fresh reads of existing active owners only; matching a key grants no read
         * authority and retains no feature callback or protected payload in the delivery receipt.
         */
        function belongsToDependency(query: Parameters<typeof belongsToQueryFamily>[0]): boolean {

            // These keys were captured with confirmation, before any await.
            return confirmed!.readFamilies.some(family => belongsToQueryFamily(query, family));
        }

        /**
         * Require the exact confirmed receipt, its current read admission and its original document before dependency recovery continues.
         * A paused Session or retired origin cannot treat an empty active-query selection as successful
         * authoritative recovery. This predicate fences the shared refetch owner without cancelling the
         * confirmed business result or permitting a command replay.
         */
        function ownsDependencyRead(): boolean {
            return receipt.value === confirmed && context.mayRead(confirmed!.scope)
                && frontendDocumentUrl(router.currentRoute.value.fullPath) === frontendDocumentUrl(confirmed!.origin);
        }
    }

    /**
     * Retain an already confirmed target for the supplied logical owner, current scope and originating document.
     * Canonicalize the destination, copy selected read-family key arrays and record optional notice/Session
     * refresh requirements before awaiting. Announce a supplied success notice once, then perform the
     * initial invalidation/read/destination handoff through retry. A nonempty slot or obsolete origin
     * returns false; later recovery never re-executes the operation that produced this confirmation.
     */
    async function navigate(owner: unknown, destination: string, scope: FrontendRequestScope = context.capture(),
        origin: string = router.currentRoute.value.fullPath,
        notice: EntryNoticeContract | null = null, refreshSession = false,
        readFamilies: readonly (readonly unknown[])[] = []): Promise<boolean> {
        if (!mayNavigate() || !context.isCurrent(scope)
            || frontendDocumentUrl(router.currentRoute.value.fullPath) !== frontendDocumentUrl(origin)) return false;

        // Copy only the selected key arrays so later caller mutation cannot
        // replace the dependencies of this already confirmed command receipt.
        receipt.value = {destination: pageDestination(router, destination), scope, origin, notice, owner, refreshSession,
            readFamilies: readFamilies.map(family => [...family])};

        // The write has already confirmed this result. Announce it once through
        // the common host even if its following read/navigation later fails;
        // that delivery failure has a separate read-only recovery warning.
        if (notice) context.pageNotice.value = notice;
        return retry(owner, true);
    }

    /**
     * Return the retained canonical destination only when the supplied logical owner owns the current receipt.
     * Return null for another owner or an empty slot so sibling forms cannot present one another's result.
     * The projection performs no navigation and does not expose query data, feature callbacks or a
     * second command-status store.
     */
    function target(owner: unknown): string | null {
        const confirmed = receipt.value;
        return confirmed && confirmed.owner === owner ? confirmed.destination : null;
    }

    /**
     * Return this logical owner's retained confirmed notice or null when its receipt is absent/owned elsewhere.
     * Retaining semantic notice identity lets actor remounts translate the established result without
     * a separate feedback store. Reading the notice neither republishes an expired success into the
     * shell nor infers confirmation for another operation.
     */
    function notice(owner: unknown): EntryNoticeContract | null {
        const confirmed = receipt.value;
        return confirmed && confirmed.owner === owner ? confirmed.notice : null;
    }

    /**
     * Expose the retained destination only when its logical consumer has no mounted registration.
     * This selects fallback delivery presentation from actual consumer counts; it does not clear the
     * receipt or alter the original command's confirmation. A still-mounted owner keeps its ordinary
     * target controls, and an empty slot returns null.
     */
    function fallbackTarget(): string | null {
        const confirmed = receipt.value;
        return confirmed && !mountedOwners.value.has(confirmed.owner) ? confirmed.destination : null;
    }

    /**
     * Expose the retained destination for the shell's common confirmed-delivery recovery notice.
     * The same receipt remains authoritative whether or not its originating form is mounted.
     * This target is presentation/retry metadata only; it does not reopen the form's business command
     * or copy another owner's protected query state.
     */
    function recoveryTarget(): string | null {
        return receipt.value?.destination ?? null;
    }

    /**
     * Evaluate common-shell retry eligibility using the actual logical owner of the current receipt.
     * An empty slot returns false; otherwise mayRetry enforces pending/read/deadline ownership rules.
     * The shell does not invent a feature command or a separate recovery state simply because the
     * originating form retired.
     */
    function mayRetryRecovery(): boolean {
        const confirmed = receipt.value;
        return !!confirmed && mayRetry(confirmed.owner);
    }

    /**
     * Retry required reads and destination delivery for the current receipt through its actual logical owner.
     * Return a resolved false Promise when no confirmed receipt exists. The shell uses this shared
     * path independently of originating-view mount, retaining all captured scope/origin and cooldown
     * checks without re-running the already confirmed command.
     */
    function retryRecovery(): Promise<boolean> {
        const confirmed = receipt.value;
        return confirmed ? retry(confirmed.owner) : Promise.resolve(false);
    }

    /**
     * Retry delivery only for an existing receipt whose logical owner currently has no mounted consumer.
     * Return false when the ordinary consumer still exists or no receipt remains; otherwise delegate
     * the same read-only recovery to retry. Fallback controls cannot steal a mounted form's receipt
     * or repeat creation/deletion/identity commands.
     */
    function retryFallback(): Promise<boolean> {
        const confirmed = receipt.value;
        if (!confirmed || mountedOwners.value.has(confirmed.owner)) return Promise.resolve(false);
        return retry(confirmed.owner);
    }

    /**
     * Register one mounted consumer of the supplied logical identity and publish a fresh reactive count map.
     * Return that registration's release callback for its single unmount lifecycle. Counts retain no
     * form fields or authorization snapshots; they only decide ordinary versus fallback presentation
     * and keep the shared delivery owner alive while consumers remain.
     */
    function retain(owner: unknown): FrontendVoidCallback {

        // Publish a fresh count map for reactive fallback delivery, retaining no form values.
        owners++;
        const counts = new Map(mountedOwners.value);
        counts.set(owner, (counts.get(owner) ?? 0) + 1);
        mountedOwners.value = counts;
        return releaseOwner;

        /**
         * Release this captured mounted-consumer registration through the shared release operation.
         * The caller installs it for one component unmount and must invoke it once, matching retain's count.
         * It clears no feature fields and does not directly acknowledge the command; shared final-consumer
         * cleanup decides whether the application's receipt/subscriptions must retire.
         */
        function releaseOwner(): void {
            release(owner);
        }
    }

    /**
     * Release one previously retained mounted consumer and update its logical identity count.
     * Call exactly once per registration. Remaining consumers preserve the shared owner; the final
     * release disposes guards/watchers/cache subscription/native listener, clears receipts/identity tokens
     * and removes only this exact owner from the Session registry. No successor registry entry or
     * independent application is removed, and no confirmed business operation is replayed or undone.
     */
    function release(owner: unknown): void {
        const counts = new Map(mountedOwners.value);
        const count = (counts.get(owner) ?? 1) - 1;
        if (count > 0) counts.set(owner, count);
        else counts.delete(owner);
        mountedOwners.value = counts;

        if (--owners > 0) return;
        disposed = true;
        receipt.value = undefined;
        logicalOwners.clear();
        removeUpdateGuard();
        removeIdentityGuard();
        removeNavigationGuard();
        removeNavigationFinish();
        stopIdentity();
        stopReadState();
        if (context.browser) window.removeEventListener('beforeunload', protectPendingDeparture);
        if (confirmedNavigations.get(context.session) === navigation) confirmedNavigations.delete(context.session);
    }
    const navigation = {pending, target, notice, fallbackTarget, recoveryTarget, navigate, retry, retryFallback,
        retryRecovery, retain, identifyOwner, mayNavigate, mayRetry, mayRetryFallback, mayRetryRecovery, retryError};
    return navigation;
}

/**
 * Bind one mounted command consumer to the application's already-confirmed delivery owner.
 * Optional identity separates simultaneous instances of the same component type; component type
 * alone is the default logical identity. Expose shared receipt/pending state plus mounted action
 * controls and real read-deadline presentation. Actor remounts can observe an existing owner while
 * its consumers retain it; unmount releases exactly this consumer, with no feature draft/DTO copied.
 */
export function useConfirmedNavigation(identity?: string): FrontendConfirmedNavigation {
    const context = useFrontend();
    const router = useRouter();
    const component = getCurrentInstance()?.type ?? {};
    let shared = confirmedNavigations.get(context.session);
    if (!shared) {
        shared = createConfirmedNavigation(context, router);
        confirmedNavigations.set(context.session, shared);
    }
    const navigation = shared;
    const owner = navigation.identifyOwner(component, identity);
    onBeforeUnmount(navigation.retain(owner));
    const target = computed(() => navigation.target(owner));
    const available = computed(navigation.mayNavigate);
    const notice = computed(() => navigation.notice(owner));
    const fallbackTarget = computed(navigation.fallbackTarget);
    const recoveryTarget = computed(navigation.recoveryTarget);
    const retryAvailable = useReadRetry(navigation.retryError);
    const readRetryAt = useReadRetryAt(navigation.retryError, retryAvailable);
    const retryAt = computed(() => target.value ? readRetryAt.value : undefined);
    const fallbackRetryAt = computed(() => fallbackTarget.value ? readRetryAt.value : undefined);
    const recoveryRetryAt = computed(() => recoveryTarget.value ? readRetryAt.value : undefined);
    const recoveryReadError = computed(navigation.retryError);

    // These states belong to each mounted control, while the receipt and its
    // dispatch guard remain application-owned across originating-view retirement.
    const retryAction = useActionState({eligible: () => retryAvailable.value
            && navigation.mayRetry(owner), pending: () => navigation.pending.value});
    const fallbackRetryAction = useActionState({eligible: () => retryAvailable.value
            && navigation.mayRetryFallback(), pending: () => navigation.pending.value});
    const recoveryAction = useActionState({eligible: () => retryAvailable.value
            && navigation.mayRetryRecovery(), pending: () => navigation.pending.value});

    /**
     * Submit this mounted logical owner's already-confirmed destination and optional notice/read dependencies to shared delivery.
     * Default scope/origin are captured at invocation; caller-supplied Session refresh and family keys
     * remain the sole extra delivery requirements. Return the shared current/failure boolean without
     * executing the original feature operation or creating independent navigation/recovery state.
     */
    async function navigate(destination: string, scope: FrontendRequestScope = context.capture(),
        origin: string = router.currentRoute.value.fullPath,
        notice: EntryNoticeContract | null = null, refreshSession = false,
        readFamilies: readonly (readonly unknown[])[] = []): Promise<boolean> {
        return navigation.navigate(owner, destination, scope, origin, notice, refreshSession, readFamilies);
    }

    /**
     * Repeat only this logical owner's confirmed read/destination delivery when its mounted Retry action is available.
     * The action combines mounted dispatch admission, shared pending state and the real cooldown wakeup.
     * Otherwise return false immediately; a successful retry does not represent another command save
     * and never resubmits the feature's captured draft.
     */
    function retry(): Promise<boolean> {
        if (!retryAction.isAvailable()) return Promise.resolve(false);
        return navigation.retry(owner);
    }

    /**
     * Invoke shared fallback read/destination delivery only when this mounted fallback action is available.
     * Return false for cooldown, pending or lifecycle barriers; the shared owner additionally requires
     * no mounted originating consumer. This control repeats delivery of a confirmed result and cannot
     * recreate its business resource or acknowledge an unrelated unknown command.
     */
    function retryFallback(): Promise<boolean> {
        return fallbackRetryAction.isAvailable() ? navigation.retryFallback() : Promise.resolve(false);
    }

    /**
     * Invoke common confirmed-delivery recovery only while this mounted shell action is available.
     * Delegate to the same shared receipt owner, retaining actual scope/origin/deadline checks.
     * An unavailable control returns false without requests, and the original confirmed command is
     * never repeated even if Session refresh or destination delivery fails again.
     */
    function retryRecovery(): Promise<boolean> {
        return recoveryAction.isAvailable() ? navigation.retryRecovery() : Promise.resolve(false);
    }
    return {pending: navigation.pending, available, target, notice, fallbackTarget, navigate, retry, retryFallback,
        retryAction, fallbackRetryAction, retryAt, fallbackRetryAt,
        recoveryTarget, recoveryAction, recoveryRetryAt, recoveryReadError, retryRecovery};
}

/**
 * Create the common server-owned admission read/navigation boundary from a feature's generated source contract.
 * Key reads by actual family plus actor/epoch/document/locale, seed only the eligible initial document,
 * and fence every asynchronous decision against replacement and admission generation. Denial retires
 * private presentation immediately and invokes feature-owned dependency cleanup; only a new validated
 * render read can restore it. Retain an admitted subtree through language/redirect review without
 * copying its payload, and expose ordinary Retry plus a strict fresh-render recovery operation.
 */
export function usePageEntry<T extends PageEntryUsePageEntryEntry>(source: FrontendPageEntrySource<T>) {
    const context = useFrontend();
    const route = useRoute();
    const router = useRouter();
    let active = true;
    const documentRoute = computed(() => frontendDocumentUrl(route.fullPath));
    const initialRoute = documentRoute.value;
    const initialContext = context.session.value?.context;
    const initialLocale = context.locale.value;
    let admissionGeneration = 0;

    // A validated transport denial removes admission too, without inventing a
    // server-owned page outcome or message key. Retain either original descriptor
    // until a fresh admitted read restores this actor/resource's authority.
    const deniedEntry = shallowRef<FrontendPageEntryDenial | ApiFailure>();
    const renderedScope = shallowRef<PageEntryUsePageEntryContextEpoch>();
    let followed: PageEntryOutcomeContract | undefined;
    const navigation = observePageNavigation(router);
    const queryKey = computed(() => [...source.key.value, {context: context.session.value?.context,
        epoch: context.epoch.value, route: documentRoute.value, locale: context.locale.value}]);

    /**
     * Hash the feature's current admission family with actor context/epoch to identify an independent authority generation.
     * Locale alone is excluded from this extra generation key, allowing an already admitted editor to
     * retain its lifetime during translation reads. The ordinary query key still includes locale/route;
     * this hash neither admits a read nor authorizes reuse of denied cached payloads.
     */
    function admissionIdentity(): string {
        return hashKey([...source.key.value, {context: context.session.value?.context, epoch: context.epoch.value}]);
    }

    /**
     * Advance the authority generation and clear this owner's denial, retained render decision and followed-outcome identity.
     * The watcher invokes it for a changed admission family or actor, fencing old asynchronous work
     * even before its cancellation settles. Query payloads and feature drafts remain with their own
     * owners; clearing local decision state cannot confer admission on a replacement resource.
     */
    function retireAdmission(): void {
        admissionGeneration++;
        deniedEntry.value = undefined;
        renderedScope.value = undefined;
        followed = undefined;
    }
    watch(admissionIdentity, retireAdmission, {flush: 'sync'});

    onBeforeUnmount(() => {
        active = false;
        navigation.dispose();
    });

    /**
     * Verify this read still belongs to the active component, nonpending document visit and captured admission generation.
     * Require the expected document URL and full actor/locale request scope as well. Apply the same
     * check before and after asynchronous cancellation/denial cleanup so an old response cannot redirect
     * or publish private data into another actor, language or resource visit.
     */
    function isCurrentEntry(scope: FrontendRequestScope, expectedRoute: string, generation: number): boolean {
        return active && !navigation.pending() && generation === admissionGeneration
            && documentRoute.value === expectedRoute && context.isCurrent(scope, true);
    }

    /**
     * Execute the feature's generated admission read with the query's AbortSignal and captured key/scope/visit/generation.
     * Reject obsolete success/failure with ObsoleteRequestError. Current validated transport or typed
     * denials invoke the same immediate barrier/feature retirement path; a newly read render decision
     * may clear denial and retire stale language-family snapshots. Recheck the expected increment after
     * cleanup before returning, so cached SSR/locale hits alone cannot restore revoked admission.
     */
    async function readCurrentEntry({signal, queryKey: capturedKey}: PageEntryReadCurrentEntrySignalQueryKey): Promise<T> {
        const expectedRoute = documentRoute.value;
        const scope = context.capture();
        const generation = admissionGeneration;
        const family = source.key.value;
        let value: T;
        try {
            value = await source.read(scope, signal);
        } catch (failure) {

            // Failed old reads must not publish into a departed document any more
            // than successful ones. Only a current, validated read denial retires
            // the admission family and invokes its feature-owned dependencies.
            if (!isCurrentEntry(scope, expectedRoute, generation)) throw new ObsoleteRequestError();
            if (isReadDenial(failure)) {
                await denyAdmission(failure, scope, family, capturedKey);
                if (!isCurrentEntry(scope, expectedRoute, generation + 1)) throw new ObsoleteRequestError();
            }
            throw failure;
        }
        if (!isCurrentEntry(scope, expectedRoute, generation)) throw new ObsoleteRequestError();
        if (value.entry.kind === 'denied') {
            await denyAdmission(value.entry, scope, family, capturedKey);
            if (!isCurrentEntry(scope, expectedRoute, generation + 1)) throw new ObsoleteRequestError();
        } else if (value.entry.kind === 'render') {

            // Only a newly validated server read restores admission after denial. A
            // locale cache hit or captured SSR seed cannot clear this authority barrier.
            if (deniedEntry.value) {
                admissionGeneration++;
                deniedEntry.value = undefined;

                // Fresh restoration supersedes cached denials too. Returning to that
                // language must read new admission rather than reinstate an old denial.
                await retireQueryFamily(context.queryClient, family, new ObsoleteRequestError(), capturedKey);
                if (!isCurrentEntry(scope, expectedRoute, generation + 1)) throw new ObsoleteRequestError();
            }
        }
        return value;
    }

    /**
     * Retire rendered admission synchronously and record the original typed/transport denial before awaiting cleanup.
     * Advance generation, clear retained render evidence and retire initial-document eligibility; invoke
     * the feature's onDenied callback in this turn with captured scope. Retire the entry family in
     * parallel, preserving a typed denial's producing key but removing private payload for a thrown
     * transport denial. The original descriptor remains available through cancellation for safe presentation.
     */
    async function denyAdmission(entry: FrontendPageEntryDenial | ApiFailure, scope: FrontendRequestScope,
        family: readonly unknown[], capturedKey: readonly unknown[]): Promise<void> {
        admissionGeneration++;
        deniedEntry.value = entry;
        renderedScope.value = undefined;
        context.retireInitialDocument();
        const preservedKey = entry instanceof ApiFailure ? undefined : capturedKey;
        const error = entry instanceof ApiFailure ? entry : new ObsoleteRequestError();
        await Promise.all([retireQueryFamily(context.queryClient, family, error, preservedKey),
        source.onDenied?.(entry, scope)]);
    }

    /**
     * Return the feature's supplied SSR/initial payload only while initial-document eligibility still matches this seed.
     * Require the original document route, actor context and locale at evaluation time. Return undefined
     * after retirement or a changed visit so cache eviction/Back cannot revive a permanently captured
     * seed; fresh GET-style admission remains necessary, and no browser cache is promoted to authority.
     */
    function initialData(): T | undefined {
        return context.initialDocumentFor(initialRoute) && documentRoute.value === initialRoute
            && context.session.value?.context === initialContext && context.locale.value === initialLocale ? source.initial : undefined;
    }

    const readAdmission = useQueryAdmission(context, queryKey,
        computed(() => context.hydrated.value && source.enabled?.value !== false));
    const query = useQuery<T>({
        queryKey,
        ...readAdmission,
        queryFn: readCurrentEntry,
        initialData,
    });

    /**
     * Remember only a still-admitted render decision and its actual successful query timestamp for this actor/resource route.
     * A language read or guarded redirect may retain the subtree without copying its localized payload.
     * Fetching/error states preserve the previous receipt time rather than fabricating new freshness;
     * initial/retained typed denials enter the same retirement path unless already handled by the
     * current read. This keeps draft guards mounted while denial still removes interactive admission immediately.
     */
    function rememberRender(): void {
        const entry = query.data.value?.entry;
        if (entry?.kind === 'render' && !deniedEntry.value) {
            const previous = currentRenderedScope.value;
            const updatedAt = !query.isFetching.value && !query.error.value
                ? query.dataUpdatedAt.value : previous?.updatedAt;
            renderedScope.value = {context: context.session.value?.context, epoch: context.epoch.value,
                route: documentRoute.value, updatedAt};
        } else if (entry?.kind === 'denied') {

            // Initial or retained typed denials follow the same retirement rule as
            // network decisions. Do not repeat cleanup for the response just handled.
            if (!(deniedEntry.value instanceof ApiFailure) && entry !== deniedEntry.value)
                void denyAdmission(entry, context.capture(), source.key.value, queryKey.value);
        }
    }
    const currentRenderedScope = computed(() => {
        const rendered = renderedScope.value;
        return rendered && rendered.context === context.session.value?.context && rendered.epoch === context.epoch.value
            && rendered.route === documentRoute.value ? rendered : undefined;
    });

    // Structural sharing can retain the exact entry object after a successful
    // equal read. Observe its completed query state as well as its payload so
    // retained admission reports the latest real receipt after a later failure.
    watch([query.data, query.dataUpdatedAt, query.isFetching, query.error], rememberRender, {immediate: true});

    // Presentation can retain only an admitted render decision, never a denied
    // resource's private payload. A redirect waits behind that subtree's existing
    // departure guards; a current denial always wins over the retained decision.
    const outcome = computed<PageEntryOutcomeContract | undefined>(() => {
        if (deniedEntry.value) return deniedEntry.value instanceof ApiFailure ? undefined : deniedEntry.value;
        const entry = query.data.value?.entry;
        if (entry?.kind === 'denied' || entry?.kind === 'render') return entry;
        return currentRenderedScope.value ? {kind: 'render'} : entry;
    });

    // The denial barrier keeps authority retired independently of presentation.
    // A newer failed recovery owns its diagnostic/deadline; an empty locale key
    // falls back to the original denial without reviving an old render snapshot.
    const error = computed(() => query.error.value
        ?? (deniedEntry.value instanceof ApiFailure ? deniedEntry.value : null));

    // The denial owner already fences current actor/resource/read generations.
    // Publish only its visible static classification, so retiring private initial
    // data cannot make this error look interactive or eligible for automatic reload.
    const retirePageOutcome = context.registerPageOutcome(documentRoute, hasStaticOutcome);
    onBeforeUnmount(retirePageOutcome);

    /**
     * Classify the current entry as static when the server outcome or validated transport failure denies admission.
     * Publish only that visible classification through the application's page-outcome registration.
     * The denial owner retains its actor/resource/generation fences; this predicate does not expose
     * private data, make a failed page interactive or permit an automatic release reload.
     */
    function hasStaticOutcome(): boolean {
        return outcome.value?.kind === 'denied' || isReadDenial(error.value);
    }

    // A denied resource/actor may not present an earlier successful read as its
    // current authority. No command confirmation or copied form value is a receipt.
    const admittedAt = computed(() => context.ready.value && !deniedEntry.value && !isReadDenial(error.value)
        ? currentRenderedScope.value?.updatedAt : undefined);
    const pending = computed(() => !outcome.value && !error.value && query.isPending.value);

    /**
     * Automatically follow only a new current server redirect on the browser's active, nonpending visit.
     * Record the exact outcome identity before awaiting to avoid repeatedly following one response.
     * Render/denied outcomes stay on feature presentation; cancelled or failed delivery preserves
     * the admitted subtree and its draft guards instead of replaying a form command.
     */
    async function followEntry(entry: PageEntryOutcomeContract | undefined): Promise<void> {
        if (!context.browser || !active || navigation.pending() || !entry || entry === followed) return;
        followed = entry;
        if (entry.kind === 'redirect') await navigatePageEntry(context, router, entry);
    }

    // Follow the raw server decision while the presentation retains any admitted draft.
    // A canceled or failed redirect keeps that subtree and its guards intact.
    watch(() => query.data.value?.entry, followEntry, {immediate: true});

    /**
     * Apply a caller-supplied generated entry outcome through the same shared page-entry navigation boundary.
     * Optional scope and expected origin preserve a confirmed form submission's captured admission.
     * Return the common boolean result without introducing feature URL policy, copying read state
     * or bypassing mounted draft guards and current actor/locale checks.
     */
    function navigate(entry: PageEntryOutcomeContract, scope?: FrontendRequestScope,
        expectedRoute?: string): Promise<boolean> {
        return navigatePageEntry(context, router, entry, scope, expectedRoute);
    }
    const retryAvailable = useReadRetry(() => error.value);
    const retryAction = useActionState({eligible: mayRetryEntry, pending: () => query.isFetching.value});

    /**
     * Allow explicit admission Retry only for the active nonpending visit with current read admission and enabled feature source.
     * Require the real server-deadline availability even though a direct query refetch can bypass
     * automatic enabled handling. This predicate starts no read, replays no redirect/command and
     * does not treat an earlier successful cached entry as current permission.
     */
    function mayRetryEntry(): boolean {
        return active && !navigation.pending() && context.mayRead()
            && source.enabled?.value !== false && retryAvailable.value;
    }

    /**
     * Refetch admission itself only when its mounted Retry action is available.
     * The existing query/read operation owns errors, cancellation and actor/route/generation fencing;
     * the shared predicate preserves feature enabled state and server cooldown before direct refetch.
     * Return after that read attempt without replaying prior navigation or any feature form command.
     */
    async function retry(): Promise<void> {
        if (!retryAction.isAvailable()) return;
        await query.refetch();
    }

    /**
     * Require a new authoritative render admission for this exact visit before a recovery caller proceeds.
     * Capture query identity, actor/locale, generation and prior denial; replace an already pending read
     * through the shared fresh-query owner rather than accepting retained data or a skipped callback.
     * Recheck enabled/read/deadline admission around cancellation and completion, permitting only the
     * expected denial-restoration generation increment. Denial, redirect or any replacement throws
     * ObsoleteRequestError and cannot certify that protected recovery is safe to continue.
     */
    async function readFreshAdmission(): Promise<void> {
        const scope = context.capture();
        const expectedRoute = documentRoute.value;
        const generation = admissionGeneration;
        const key = queryKey.value;
        const identity = hashKey(key);
        const denial = deniedEntry.value;

        // A cancellation yields before replacement dispatch. Recheck the same
        // actor, visit, locale, enabled source and server deadline on both sides.

        /**
         * Fence replacement-read dispatch before and after cancellation against the exact captured admission/query identity.
         * Require active visit/generation, hydration, strict actor/locale read admission, enabled source
         * and real cooldown availability. A held cancellation cannot open a replacement request under
         * a newer key or actor; the predicate itself never advances admission or acknowledges a command.
         */
        function mayReadFresh(): boolean {
            return isCurrentEntry(scope, expectedRoute, generation) && hashKey(queryKey.value) === identity
                && context.hydrated.value && context.mayRead(scope, true)
                && source.enabled?.value !== false && retryAvailable.value;
        }
        if (!mayReadFresh()) throw new ObsoleteRequestError();
        const value = await refetchFreshQuery<T>(context.queryClient, key, () => query.refetch(), mayReadFresh);

        // A fresh denial or redirect is retained by its existing owner, but
        // cannot certify recovery. Only this read restoring its captured denial
        // may advance the generation; any other transition remains obsolete.
        const expectedGeneration = generation + (denial ? 1 : 0);
        const admitted = value.entry.kind === 'render' && !deniedEntry.value;
        if (!isCurrentEntry(scope, expectedRoute, expectedGeneration) || hashKey(queryKey.value) !== identity
            || !context.hydrated.value || !context.mayRead(scope, true) || source.enabled?.value === false
            || !retryAvailable.value || !admitted) throw new ObsoleteRequestError();
    }

    return {data: query.data, dataUpdatedAt: query.dataUpdatedAt, error,
        pending, reading: query.isFetching, outcome, admittedAt, navigate, retry, retryAction, retryAvailable, readFreshAdmission};
}
