/**
 * Owns shared delivery and retirement mechanics for independently admitted Event and Finance subsections.
 * Features supply actual keys/readers, read eligibility, separate polling disclosure and optional
 * source-specific locale retention. The owner keeps query registration as the only payload/freshness
 * source, closes denied private display immediately, and fences slow results against actor/key/mount
 * replacement. Explicit recovery dispatches a new GET rather than treating warm aliases as command
 * reconciliation. The companion Event-denial selector identifies actual affected key families while
 * preserving independent roster/Settings/admin authority except when the Event root is missing.
 */

import {computed, onBeforeUnmount, ref, watch} from 'vue';
import type {ComputedRef} from 'vue';
import {hashKey, useQuery} from '@tanstack/vue-query';
import type {Query, QueryFunctionContext} from '@tanstack/vue-query';
import type {FrontendQueryRefreshInterval} from '../../../../types/browser/FrontendUiTypes';
import type {EntityEntryRetirement, EntityRouteIntent} from '../../../../types/browser/FrontendEntityTypes';
import {eventKeys, overviewKeys} from '../../../app/queries/queryKeys';
import {refreshInterval, useActionState, useFrontend} from '../../../app/context';
import {refetchFreshQuery, retireQueryFamily, useQueryAdmission, useQuerySnapshotRetention} from '../../../app/queries/queryCache';
import {isReadDenial} from '../../../app/transport/transport';
import {ObsoleteRequestError} from '../../../app/transport/errors';
import {readFailureMessage, useReadRetry, useReadRetryAt} from '../../../composables/commands/feedback';
import type {FrontendEventSectionRead, FrontendEventSectionRetention} from '../../../../types/browser/FrontendEventTypes';

/**
 * Select cached Event projections affected by the supplied actor/resource/route-intent denial status.
 * Guest denial selects guest scope; detail/admin selects its detail/things/finance scope. Ordinary
 * detail supplies Read to both Finance audiences, while organizer entry has additional requirements.
 * A missing root additionally retires other entry intents, private child/editor/finance projections
 * and Overview, plus only inactive producing-entry/duplicate aliases. The caller preserves its
 * live denial recovery query and mounted creation drafts keep their independent lifetime.
 */
export function eventDeniedQueries(actor: string | null | undefined, resource: string,
    intent: EntityRouteIntent, status: number): EntityEntryRetirement {
    const organizer = intent === 'admin';
    const families: (readonly unknown[])[] = intent === 'guest' ? [eventKeys.guest(actor, resource)]
        : [eventKeys.detail(actor, resource, organizer), eventKeys.things(actor, resource, organizer),
            organizer ? eventKeys.finance(actor, resource, true) : eventKeys.financeFamily(actor, resource)];
    if (status === 404) {

        // Other intents and token visits cannot retain a missing Event. The
        // producing owner separately preserves its live denial/recovery query.
        for (const view of ['detail', 'guest', 'admin'] as const) {
            if (view !== intent) families.push(eventKeys.entry(actor, resource, view));
        }
        families.push(eventKeys.guest(actor, resource));
        families.push(eventKeys.detail(actor, resource), eventKeys.detail(actor, resource, true),
            eventKeys.participants(actor, resource), eventKeys.links(actor, resource), eventKeys.things(actor, resource),
            eventKeys.things(actor, resource, true), eventKeys.editors(actor, resource), eventKeys.financeFamily(actor, resource),
            overviewKeys.all(actor));
    }

    // A mounted creation draft remains independent of its source's read authority.
    return {families, inactiveFamilies: status === 404
            ? [eventKeys.entry(actor, resource, intent), eventKeys.duplicate(actor, resource)] : []};
}

/**
 * Create one query-owned Event/Finance section from its live key, feature read and eligibility refs.
 * Separate polling disclosure from initial read eligibility, with optional feature-selected prior
 * locale registration retention. Expose admitted data/currentness/receipt/error and mounted Retry
 * without copying a DTO or editable draft. Denial releases fallback authority; a current successful
 * read alone restores it, and explicit recovery never repeats a feature mutation.
 */
export function useEventSection<T>(key: ComputedRef<readonly unknown[]>,
    read: FrontendEventSectionRead<T>,
    eligible: ComputedRef<boolean>,
    polling: ComputedRef<boolean> = eligible,
    retainPrevious?: FrontendEventSectionRetention) {
    const context = useFrontend();
    const revoked = ref(false);

    // The shared cache owner retains a registered locale Query without copying
    // its DTO or granting this visit current-language command authority.
    const previous = useQuerySnapshotRetention<T>(context.queryClient, mayRetain);
    const confirmedKey = ref<string | null>(null);
    let mounted = true;
    const admission = useQueryAdmission(context, key,
        computed(() => eligible.value && context.hydrated.value && context.visible.value && !revoked.value));
    const jitter = context.browser ? Math.round(Math.random() * 3000) : 0;
    const query = useQuery({queryKey: key, ...admission, queryFn: readSection,

        /**
         * Retain the feature-selected previous registered query while the new key waits, returning its existing value.
         * Reject missing/out-of-scope registrations and release the prior lease before returning undefined.
         * The retention owner independently checks query lifetime; this placeholder supplies display only,
         * not current-language command authority or proof that a new read succeeded.
         */
        placeholderData(value, previousQuery) {

            // Check the complete caller scope before pinning the prior Query.
            if (!previousQuery || !previous.retain(previousQuery)) {
                previous.release();
                return undefined;
            }
            return value;
        },

        // The option itself must react to disclosure; reading it only inside the
        // interval callback leaves an existing timer running after a collapse.
        refetchInterval: computed(() => polling.value ? refreshSectionInterval : false),
        refetchIntervalInBackground: false});
    const retryAvailable = useReadRetry(() => query.error.value);
    const retryAt = useReadRetryAt(() => query.error.value, retryAvailable);
    const denied = computed(() => revoked.value || isReadDenial(query.error.value));
    const data = computed(() => {
        if (denied.value || !eligible.value) return null;

        // TanStack drops placeholder data after a failed new-language read. Keep
        // that same admitted cache reference mounted until recovery or denial.
        if (query.data.value && !query.isPlaceholderData.value) return query.data.value;
        return previous.data.value;
    });
    const current = computed(() => !denied.value && eligible.value && !!query.data.value && !query.isPlaceholderData.value
        && (!retainPrevious || confirmedKey.value === hashKey(key.value)));
    const updatedAt = computed(() => {
        if (!data.value) return undefined;

        // A failed cold locale key has no successful timestamp of its own. The
        // displayed cache Query supplies its existing receipt without a mirror.
        return query.data.value && !query.isPlaceholderData.value ? query.dataUpdatedAt.value
            : previous.updatedAt.value;
    });
    const loading = computed(() => !denied.value && !data.value && query.isPending.value);
    const failure = computed(() => readFailureMessage(context.messages.value, query.error.value));
    const readAction = useActionState({eligible: mayRefresh, pending: () => query.isFetching.value});
    watch(() => hashKey(key.value), resetVisit, {flush: 'sync'});
    watch(query.error, retireDenied, {flush: 'sync'});
    watch([query.data, query.isPlaceholderData], releaseReplacedSnapshot, {flush: 'sync'});
    watch(eligible, retireHiddenRead, {flush: 'sync'});
    onBeforeUnmount(retire);

    /**
     * Choose the shared bounded polling interval from this query's error/failure count and owner jitter.
     * Require current feature eligibility, browser visibility and shared read admission; otherwise
     * return false. The separately reactive polling option stops existing disclosure timers, and
     * this callback changes neither saved payload nor the server's retry/deadline policy.
     */
    function refreshSectionInterval(state: Query<T>): FrontendQueryRefreshInterval {
        return eligible.value && context.visible.value && context.mayRead()
            ? refreshInterval(state.state.error, state.state.fetchFailureCount, jitter) : false;
    }

    /**
     * Ask the optional feature retention selector whether the previous/current keys represent the same eligible admitted source.
     * Require current eligibility and no revoked barrier first. Query registration/read retirement
     * remain enforced by the shared retention owner; matching key policy retains display evidence
     * only and cannot establish a current read, grant or command token.
     */
    function mayRetain(previousQuery: Query<T>): boolean {
        return !!retainPrevious && eligible.value && !revoked.value
            && retainPrevious(previousQuery.queryKey, key.value);
    }

    /**
     * Release prior locale registration retention only after a real nonplaceholder result confirmed this exact current key.
     * A merely warm alias cannot replace authority or advance the current-language receipt.
     * The query remains the sole payload owner and mounted forms preserve their independent genuine
     * drafts; this cleanup neither submits values nor adopts a new feature comparison token.
     */
    function releaseReplacedSnapshot(): void {
        if (query.data.value && !query.isPlaceholderData.value
            && confirmedKey.value === hashKey(key.value)) previous.release();
    }

    /**
     * Call the feature reader with captured actor scope and query AbortSignal, then fence publication by mount/eligibility/key identity.
     * Reject cancellation, actor replacement or changed machine key with ObsoleteRequestError even if
     * HTTP completed. Only a matching successful read clears revocation and records the confirmed
     * key; a warm locale alias may display but cannot stand in for this visit's positive read evidence.
     */
    async function readSection({signal, queryKey}: QueryFunctionContext<readonly unknown[]>): Promise<T> {
        const scope = context.capture();
        const result = await read(scope, signal);

        // Keep cancellation and component/key retirement distinct from rejection.
        if (!mounted || !eligible.value || signal.aborted || !context.isCurrent(scope) || hashKey(queryKey) !== hashKey(key.value))
            throw new ObsoleteRequestError();
        revoked.value = false;

        // A warm locale alias may retain display but cannot enable commands until
        // this visit's read has positively confirmed its current representation.
        confirmedKey.value = hashKey(queryKey);
        return result;
    }

    /**
     * Clear local revocation and confirmed-key evidence when the actual machine key changes.
     * The new query/feature eligibility must provide its own admitted result; resetting does not copy
     * old data into a replacement actor or mark the new key current. Prior display retention remains
     * subject to the feature selector and shared query-registration owner.
     */
    function resetVisit(): void {
        revoked.value = false;
        confirmedKey.value = null;
    }

    /**
     * Mark this section's mounted lifetime inactive when its component retires.
     * Already completing reads and explicit refresh predicates then reject obsolete publication.
     * Query observers/retention own their normal scope cleanup; this marker neither clears another
     * section's data nor cancels or acknowledges an independently admitted command.
     */
    function retire(): void { mounted = false; }

    /**
     * Require a mounted eligible section, shared read admission and the current failure's real retry deadline.
     * The mounted read action additionally accounts for query pending state. This predicate starts
     * no GET and cannot promote a retained placeholder or initial count read into current-language
     * command authority; dispatch still uses the section's captured fresh-read owner.
     */
    function mayRefresh(): boolean { return mounted && eligible.value && context.mayRead() && retryAvailable.value; }

    /**
     * On lost read eligibility, release prior snapshot retention before cancelling this exact key's current read.
     * Ignore restored eligibility here; ordinary query admission handles subsequent dispatch.
     * This is eligibility retirement, while a simple disclosure collapse only changes polling when
     * the feature keeps eligibility true. Feature drafts and other admitted sections are untouched.
     */
    function retireHiddenRead(visible: boolean): void {
        if (!visible) {

            // Release the cache lease before a canceled read can notify observers.
            previous.release();
            void context.queryClient.cancelQueries({queryKey: key.value, exact: true});
        }
    }

    /**
     * Close private section presentation synchronously for a validated read denial, then retire its exact query family.
     * Set revoked and release retained display before cancellation yields to observers.
     * Keep the live query's original failure/recovery surface so only a new successful admitted GET
     * restores authority; ordinary transient errors do not trigger this denial cleanup.
     */
    function retireDenied(error: Error | null): void {
        if (!isReadDenial(error)) return;

        // Mark display/read authority before cancellation yields to another read.
        revoked.value = true;
        previous.release();
        void retireQueryFamily(context.queryClient, key.value, error!);
    }

    /**
     * Dispatch a new GET for this currently admitted section through the shared fresh-query owner, including after denial.
     * Capture actor and hashed machine key before cancellation, then recheck eligibility/read scope
     * and exact key around replacement dispatch. Failure preserves the query's throwing contract;
     * a cancelled/warm cache alias cannot masquerade as authoritative unknown-command recovery.
     */
    async function refresh(): Promise<void> {
        if (!mayRefresh()) throw new ObsoleteRequestError();
        const scope = context.capture();
        const admittedKey = hashKey(key.value);

        // Select this observer after cancellation so a sibling cannot supply its read.
        await refetchFreshQuery<T>(context.queryClient, key.value, refetch, isCurrent);

        /**
         * Refetch this section's own observer with throwOnError after shared fresh-read cancellation/admission checks.
         * Return the actual query result Promise so failures remain with the existing caller/query surface.
         * A sibling observer cannot substitute its skipped read, and this adapter starts no feature
         * mutation, automatic command replay or independent read cache.
         */
        function refetch(): Promise<unknown> { return query.refetch({throwOnError: true}); }

        /**
         * Fence this explicit refresh to the mounted eligible section, captured actor read scope and original hashed key.
         * Evaluate after cancellation as well as before dispatch so a replaced resource/actor cannot
         * consume a warm alias as successful recovery. This predicate changes no query data or command
         * state and relies on the caller's existing admission/cooldown checks for starting the refresh.
         */
        function isCurrent(): boolean {
            return mounted && eligible.value && context.mayRead(scope) && hashKey(key.value) === admittedKey;
        }
    }
    return {query, data, current, updatedAt, denied, loading, failure, retryAt, retryAvailable, readAction, refresh};
}
