/**
 * Owns shared query registration, fresh-read evidence and selected-family retirement mechanics for Vue features.
 * Feature owners choose actual actor/resource keys, eligibility, denial policy and post-read publication;
 * this module never infers permission from a cache hit. A disabled observer may lease an existing
 * registered snapshot without copying its DTO, while explicit recovery certifies a different underlying
 * successful read Promise rather than retained cancellation results or manual aliases. Actual observer
 * metadata controls dependency dispatch and cooldown presentation. Denial/invalidation/eviction preserve
 * their distinct recovery lifetimes so private data retires promptly without losing mounted Retry or
 * allowing hidden/retired consumers to supply another feature's read callback.
 */

import type {FrontendQueryUpdateEvent, FrontendQuerySuccessAction} from '../../../types/browser/FrontendAppTypes';
import type {FrontendContext, FrontendQueryAdmission, FrontendQueryReadPolicy, FrontendQueryRefreshOptions, FrontendRetainedQuery, FrontendAsyncOperation, FrontendQueryEligibility, FrontendQueryReadObserver, FrontendValueGetter, FrontendVoidCallback} from '../../../types/browser/FrontendUiTypes';
import type {QueryCacheNotifyEvent, QueryClient, QueryFilters} from '@tanstack/vue-query';
import type {ComputedRef} from 'vue';
import {hashKey, matchQuery, QueryObserver} from '@tanstack/vue-query';
import {computed, onBeforeUnmount, ref, shallowRef, watch} from 'vue';
import {belongsToQueryFamily} from './queryKeys';
import {isReadDenial} from '../transport/transport';
import {ApiFailure} from '../transport/errors';
import {UnconfirmedResponseError} from '../transport/errors';

/**
 * Lease one caller-selected registered query while a replacement key waits or fails, exposing its actual data/timestamp.
 * The supplied eligibility predicate retains feature actor/resource/intent policy; shared checks
 * require registration identity, real data and no validated denial. A disabled observer prevents
 * inactive GC but cannot dispatch reads or become command-recovery authority. Key eligibility,
 * removal/clearing/denial and component retirement release the same lease without copying a DTO.
 */
export function useQuerySnapshotRetention<T>(client: QueryClient,
    eligible: FrontendQueryEligibility<T>) {
    const retained = shallowRef<FrontendRetainedQuery<T> | null>(null);
    const revision = ref(0);
    let disposeLease: FrontendVoidCallback | undefined;
    const unsubscribe = client.getQueryCache().subscribe(receiveRetainedState);

    // Query.state is not Vue state. Cache updates invalidate these projections;
    // the registered Query still supplies every displayed value and receipt.
    const data = computed(() => currentQuery()?.state.data);
    const updatedAt = computed(() => currentQuery()?.state.dataUpdatedAt);
    watch(retentionIsInvalid, releaseInvalidScope, {flush: 'sync'});
    onBeforeUnmount(retire);

    /**
     * Require the supplied query to be the cache's exact registered instance for its key, with data and no read denial.
     * Then apply the caller's complete source-eligibility predicate to that actual registration.
     * An old observer holding a removed/replaced Query cannot revive it by matching key text;
     * this check alone creates no observer, read, grant or independent server snapshot.
     */
    function mayRetain(query: FrontendRetainedQuery<T>): boolean {
        const registered = client.getQueryCache().find<T>({queryKey: query.queryKey, exact: true});
        if (!registered || registered !== query) return false;
        return query.state.data !== undefined && !isReadDenial(query.state.error) && eligible(registered);
    }

    /**
     * Read the retained query only while its current cache identity and caller eligibility remain valid.
     * Touch the revision so non-Vue cache updates invalidate derived data/timestamp projections.
     * Return undefined for retired evidence without copying values or performing cleanup recursively
     * inside computed evaluation; explicit lifecycle/watch handlers own lease release.
     */
    function currentQuery(): FrontendRetainedQuery<T> | undefined {
        void revision.value;
        return retained.value && mayRetain(retained.value) ? retained.value : undefined;
    }

    /**
     * Report whether an existing retained query has lost registration/data/denial/source eligibility.
     * Observe the cache revision so removal and state changes participate in the synchronous watcher.
     * No retained query is validly empty rather than invalid; this predicate performs no network
     * work, authority restoration or copied payload mutation.
     */
    function retentionIsInvalid(): boolean {
        void revision.value;
        return !!retained.value && !mayRetain(retained.value);
    }

    /**
     * Release the retained-query lease when its observed invalid flag becomes true.
     * A false flag changes nothing, leaving a still-admitted snapshot's existing lifetime intact.
     * The shared release operation clears reference before observer disposal, avoiding reentrant
     * cache notifications reviving or recursively disposing old evidence.
     */
    function releaseInvalidScope(invalid: boolean): void { if (invalid) release(); }

    /**
     * Acquire or reuse one disabled-observer lease for the supplied currently eligible registered query.
     * Reject/clean invalid sources before allocation, return true immediately for the existing
     * instance and release a prior lease before replacement. The observer has no query function
     * or recurring read policy; it prevents GC only and cannot certify command reconciliation.
     */
    function retain(query: FrontendRetainedQuery<T>): boolean {

        // Reject retired scopes before allocating an observer; repeated placeholder
        // evaluation of the same registered Query must not accumulate leases.
        if (!mayRetain(query)) { release(); return false; }
        if (retained.value === query) return true;
        release();
        retained.value = query;

        // The cache owns the response. This observer prevents GC only and cannot
        // dispatch a read or become an eligible command-refresh dependency.
        const lease = new QueryObserver(client, {queryKey: query.queryKey, enabled: false});
        disposeLease = lease.subscribe(() => {});
        return true;
    }

    /**
     * Forget the retained query before disposing and clearing its disabled observer subscription.
     * The order makes synchronous cache notifications harmless and repeated cleanup idempotent.
     * The cache remains sole payload owner; releasing presentation retention neither revokes another
     * consumer's admission nor cancels its command/read or invents a replacement snapshot.
     */
    function release(): void {
        retained.value = null;
        const dispose = disposeLease;
        disposeLease = undefined;
        dispose?.();
    }

    /**
     * Observe only removed/updated events for this exact retained Query object.
     * Release immediately for removal or lost data/denial/source eligibility; otherwise increment
     * revision so computed projections read current cache state. Other keys/observer-only events
     * cannot renew this lease, and no response body is copied into a parallel reactive store.
     */
    function receiveRetainedState(event: QueryCacheNotifyEvent): void {
        if (!retained.value || event.query !== retained.value
            || event.type !== 'removed' && event.type !== 'updated') return;

        // Invalidate derived values for live updates, or release before another
        // render can consume a removed/denied Query through its old observer.
        if (event.type === 'removed' || !mayRetain(retained.value)) release();
        else revision.value++;
    }

    /**
     * Release this component's retained registration lease and unsubscribe its cache event reader.
     * Unmount cleanup leaves no disabled observer pinning an old snapshot or receiving future
     * cache updates. It does not remove another owner's Query, clear feature drafts or acknowledge
     * unknown command delivery.
     */
    function retire(): void { release(); unsubscribe(); }

    return {data, updatedAt, retain, release};
}

/**
 * Project the supplied current key's actual cache invalidation flag into a computed ref.
 * Subscribe to exact-key identity/state changes and release the subscription at unmount.
 * Callers decide which controls need freshness; this helper stores no parallel authority flag,
 * query payload, failure or successful-recovery receipt.
 */
export function useQueryInvalidation(client: QueryClient, key: ComputedRef<readonly unknown[]>): ComputedRef<boolean> {
    const revision = ref(0);
    const stopState = client.getQueryCache().subscribe(receiveState);
    onBeforeUnmount(stopState);

    /**
     * Invalidate the reactive projection only for added/updated/removed events matching the current exact logical key.
     * A previous locale/filter query cannot fence its successor merely because it remains stale.
     * The next computed evaluation reads QueryClient's own state; this callback performs no
     * invalidation, refetch or command-status change itself.
     */
    function receiveState(event: QueryCacheNotifyEvent): void {
        if ((event.type === 'updated' || event.type === 'added' || event.type === 'removed')
            && matchQuery({queryKey: key.value, exact: true}, event.query)) revision.value++;
    }

    return computed(() => {

        // Cache events invalidate this projection; every evaluation reads the
        // library's actual state instead of mirroring its flag into Vue state.
        void revision.value;
        return client.getQueryState(key.value)?.isInvalidated ?? false;
    });
}

/**
 * Provide automatic-query enabled state and live read-policy metadata for one mounted logical key visit.
 * A first actual GET may recover cached terminal failure; later resumes preserve its existing
 * terminal policy. Actual pending dispatch consumes first eligibility, including another observer's
 * fetching/paused read, while equal reconstructed tuples do not create a new visit. Scope/key/
 * feature eligibility stays with this observer so explicit dependents cannot resurrect retired consumers.
 */
export function useQueryAdmission(context: FrontendContext, key: ComputedRef<readonly unknown[]>,
    eligible: ComputedRef<boolean>): FrontendQueryAdmission {

    // A second observer can join an already dispatched/paused read without another
    // fetch action. That real pending operation consumes this visit's first admission.
    const dispatched = ref(hasPendingRead());
    let active = true;

    // Reactive session objects can recreate an equal tuple during a locale command.
    // Only the logical key starts another visit; an equal machine key keeps its failure policy.
    watch(() => hashKey(key.value), beginVisit, {flush: 'sync'});
    const stopReads = context.queryClient.getQueryCache().subscribe(receiveDispatch);
    onBeforeUnmount(retireObserver);

    /**
     * Reset first-read admission from the new key's actual existing fetching/paused state.
     * Run only for a changed hashed logical key, not a newly allocated equal tuple.
     * The new visit must still pass shared read and feature eligibility, and this operation
     * creates no GET, cache alias or successful-read evidence.
     */
    function beginVisit(): void {
        dispatched.value = hasPendingRead();
    }

    /**
     * Check whether the current key already owns an actual fetching or paused cache read.
     * Joining that operation consumes this visit's first-read allowance without requiring another
     * fetch action. Idle/manual data is not pending authority, and the predicate changes no
     * request, observer options or retained command outcome.
     */
    function hasPendingRead(): boolean {
        const status = context.queryClient.getQueryState(key.value)?.fetchStatus;
        return status === 'fetching' || status === 'paused';
    }

    /**
     * Mark first-read allowance consumed only for an actual fetch action on this observer's current exact key.
     * Manual data aliases and ordinary idle notifications do not count as a dispatched GET.
     * The flag governs later automatic terminal policy only, not successful read evidence or
     * permission to reuse a cached payload under another actor/resource.
     */
    function receiveDispatch(event: QueryCacheNotifyEvent): void {
        if (event.type === 'updated' && event.action.type === 'fetch'
            && matchQuery({queryKey: key.value, exact: true}, event.query)) dispatched.value = true;
    }

    /**
     * Validate this actual observer's active lifetime, feature eligibility, shared read admission and requested logical key.
     * Retained old observer options cannot authorize a retired key while Vue settles replacement.
     * This metadata callback permits explicit dependency recovery of terminal-paused observers only
     * when they remain genuinely eligible; it supplies neither a response nor server authorization.
     */
    function mayRead(requestedKey: readonly unknown[]): boolean {

        // A key transition can retain old observer options until Vue settles them.
        // Those options never authorize another read of the retired key.
        return active && eligible.value && context.mayRead() && hashKey(requestedKey) === hashKey(key.value);
    }

    /**
     * Close this observer's read-policy callback before removing its cache-dispatch subscription.
     * Query metadata can outlive the component, so future dependency selection must see inactive
     * state even if the old Query remains registered. Existing admitted read/command settlement
     * keeps its own owner and is not replayed or acknowledged here.
     */
    function retireObserver(): void {
        active = false;
        stopReads();
    }

    return {enabled: computed(() => active && eligible.value && context.mayObserve(key.value, !dispatched.value)),
        meta: {surveyorRead: {mayRead}}};
}

/**
 * Subscribe to actual successful network read actions for the caller's live exact-key getter.
 * Forward that action's validated query data and actual dataUpdatedAt, including structurally
 * equal reads. Cancellation-retained values and manual cache aliases do not qualify; return
 * cleanup so the feature controls its mounted lifetime and whether current data may be adopted.
 */
export function observeQueryReads<T>(client: QueryClient, key: FrontendValueGetter<readonly unknown[]>,
    receive: FrontendQueryReadObserver<T>): FrontendVoidCallback {
    return client.getQueryCache().subscribe(

    /**
     * Forward only a nonmanual successful read action matching the caller's current exact key.
     * Use the action data captured for that success rather than a later manual alias.
     * The feature's validated query function owns the generic data contract, and the feature
     * receiver retains actor/resource/current-command adoption rules after this notification.
     */
    function receiveRead(event): void {
        if (!isNetworkReadSuccess(event) || !matchQuery({queryKey: key(), exact: true}, event.query)) return;

        // The feature's validated query function owns this key's data contract.
        // Capture this success action, rather than a later manual cache alias.
        receive(event.action.data as T, event.query.state.dataUpdatedAt);
    });
}

/**
 * Certify one new successful underlying query read for the supplied exact key.
 * Capture its previous Promise, cancel first, then invoke mayRead once after cancellation and
 * before the supplied refetch. Capture the new underlying Promise synchronously and await both
 * observer/actual read; absent/reused Promise or undefined data throws unconfirmed evidence.
 * Return the actual read's data, never a retained observer snapshot. The feature query and
 * caller still own result-shape/current-actor/resource publication checks after delivery.
 */
export async function refetchFreshQuery<T>(client: QueryClient, key: readonly unknown[],
    refetch: FrontendAsyncOperation, mayRead: FrontendValueGetter<boolean>): Promise<T> {
    const filter = {queryKey: key, exact: true};
    const previous = client.getQueryCache().find(filter)?.promise;
    await client.cancelQueries(filter);

    // Cancellation yields. The feature's captured actor/resource/lifecycle must
    // still admit dispatch; an observer may now belong to a different current key.
    if (!mayRead()) throw new UnconfirmedResponseError();
    const observerRead = refetch();

    // Capture synchronously after dispatch. A warm replacement can reuse fetching
    // status without a new fetch action, but its public promise still changes.
    const current = client.getQueryCache().find(filter)?.promise;
    const [, data] = await Promise.all([observerRead, current]);
    if (!current || current === previous || data === undefined) throw new UnconfirmedResponseError();

    // The feature's validated query function supplies this key's data contract.
    // Use its successful result, never the observer's possibly retained snapshot.
    return data as T;
}

/**
 * Fresh-read each caller-selected eligible query independently, including currently readable terminal-paused observers.
 * Use actual observer policy for active selections, rechecking selected scope after cancellation
 * and choosing an eligible observer's queryFn rather than the last writer's options. Empty
 * selection throws unless allowEmpty explicitly follows the caller's own required authority read.
 * Await all already dispatched reads even after the first observed failure, then propagate that
 * failure so pending presentation spans the whole dependency lifetime without replaying mutations.
 */
export async function refetchFreshQueries(client: QueryClient, filter: QueryFilters, mayRead: FrontendValueGetter<boolean>,
    options: FrontendQueryRefreshOptions = {}): Promise<void> {
    const reads: Promise<unknown>[] = [];

    // TanStack's active filter excludes a terminal-paused observer. Inspect its
    // existing observer metadata instead; a closed region remains ineligible.
    const selectedFamily = filter.type === 'active' ? {...filter, type: 'all' as const} : filter;
    for (const query of client.getQueryCache().findAll(selectedFamily)) {
        if (!mayRefreshQuery(query, filter.type === 'active')) continue;

        // A sibling can retire during cancellation. Preserve the caller's active
        // filter at dispatch instead of resurrecting that inactive cached observer.
        const selected = {...filter, queryKey: query.queryKey, exact: true};
        reads.push(refetchFreshQuery(client, query.queryKey, refetchSelectedQuery, mayReadSelected));

        /**
         * Dispatch the selected query through its currently eligible actual observer with throwOnError when one exists.
         * Otherwise use the caller's exact QueryClient filter for permitted nonobserver recovery.
         * This avoids hidden/retired last-writer query options substituting another mounted consumer's
         * read; actual currentness and generated data validation remain with the selected query function.
         */
        function refetchSelectedQuery(): Promise<unknown> {

            // Query-level options belong to the last writer. Select the actually
            // eligible observer so a hidden/retired sibling's queryFn is never used.
            const observer = eligibleReadObserver(query);
            return observer ? observer.refetch({throwOnError: true}) : client.refetchQueries(selected, {throwOnError: true});
        }

        /**
         * Recheck the caller's recovery fence and this selected query's actual eligible observer/disabled state after cancellation.
         * Active-family requests require a live eligible observer, while nonactive filters may use
         * an enabled ordinary query. This prevents an inactive sibling from being resurrected during
         * an await and establishes dispatch eligibility only, not success or command acknowledgement.
         */
        function mayReadSelected(): boolean {
            return mayRead() && (filter.type !== 'active' && !query.isDisabled() || hasEligibleReadObserver(query));
        }
    }

    // An empty/disabled family has performed no authority read. Required recovery
    // must not acknowledge an unknown command merely because Promise.all([])
    // resolves. Optional refresh is for a caller whose own required read succeeded.
    if (!reads.length && !options.allowEmpty) throw new UnconfirmedResponseError();
    try {
        await Promise.all(reads);
    } catch (error) {

        // Preserve the first observed failure, but keep the initiating action
        // pending until every already-dispatched dependent read has settled.
        await Promise.allSettled(reads);
        throw error;
    }
}

/**
 * Read the real failures of the same eligible selected-family observers that explicit dependency refresh would dispatch.
 * Choose the failure with the latest actual server deadline so multi-region Retry waits for
 * all required reads. Hidden/static/inactive-ineligible snapshots cannot impose unrelated cooldown;
 * return the original Error or null without copying it into a navigation receipt or scheduling work.
 */
export function queryFamilyReadError(client: QueryClient, families: readonly (readonly unknown[])[]): Error | null {
    let failure: Error | null = null;

    // Inspect actual query state rather than copying errors into a navigation
    // receipt. Terminal-paused but eligible mounted readers still participate.
    for (const query of client.getQueryCache().getAll()) {
        if (!belongsToSelectedFamily(query, families) || !mayRefreshQuery(query, true) || !query.state.error) continue;
        const candidate = query.state.error;
        const selectedDeadline = failure instanceof ApiFailure ? failure.retryAt ?? 0 : 0;
        const candidateDeadline = candidate instanceof ApiFailure ? candidate.retryAt ?? 0 : 0;
        if (!failure || candidateDeadline > selectedDeadline) failure = candidate;
    }
    return failure;
}

/**
 * Exclude static queries and require a genuinely eligible observer when active-only or disabled query state demands one.
 * Ordinary enabled nonactive queries retain QueryClient's existing behavior.
 * Use this same contract for explicit dependency dispatch and deadline presentation so a
 * terminal pause is recoverable without reopening hidden/retired/static projections.
 */
function mayRefreshQuery(query: Parameters<typeof matchQuery>[1], activeOnly: boolean): boolean {
    return !query.isStatic() && (!(activeOnly || query.isDisabled()) || hasEligibleReadObserver(query));
}

/**
 * Match a query against any caller-selected canonical family prefix using the key owner's matcher.
 * Return false for an empty/nonmatching selection and interpret no feature tuple positions locally.
 * Family membership chooses cleanup/read scope only; it conveys no actor permission, current
 * read receipt or authority to invoke a business operation.
 */
function belongsToSelectedFamily(query: Parameters<typeof belongsToQueryFamily>[0], families: readonly (readonly unknown[])[]): boolean {
    for (const family of families) {
        if (belongsToQueryFamily(query, family)) return true;
    }
    return false;
}

/**
 * Select the first actual observer whose live surveyorRead policy permits this key, or whose legacy result is enabled.
 * Read observer-level options because query-level metadata may belong to a later hidden consumer.
 * Return undefined when no mounted reader qualifies; selection copies no data and does not
 * authorize dispatch beyond the caller's separate recovery/currentness fence.
 */
function eligibleReadObserver(query: Parameters<typeof matchQuery>[1]): Parameters<typeof matchQuery>[1]['observers'][number] | undefined {

    // Select from actual observer options: the query-level metadata may belong
    // to a later hidden consumer, and legacy enabled observers still participate.
    for (const observer of query.observers) {
        const policy = observer.options.meta?.surveyorRead as FrontendQueryReadPolicy | undefined;
        if (policy ? policy.mayRead(query.queryKey) : observer.getCurrentResult().isEnabled) return observer;
    }
}

/**
 * Report whether this query currently has an observer meeting the shared actual-read eligibility selector.
 * Reuse that single selector for dependency admission and deadline display rather than duplicating
 * visibility/disposal rules. The boolean starts no request and grants no success or permission
 * merely because a Query is retained in cache.
 */
function hasEligibleReadObserver(query: Parameters<typeof matchQuery>[1]): boolean {
    return eligibleReadObserver(query) !== undefined;
}

/**
 * Narrow a cache event only for an updated success action whose manual flag is false.
 * This public action distinction separates successful query reads from setQueryData aliases.
 * It does not independently validate a DTO, actor scope or destination; the actual query
 * function and feature receiver retain those contracts.
 */
function isNetworkReadSuccess(event: QueryCacheNotifyEvent): event is Extract<QueryCacheNotifyEvent, FrontendQueryUpdateEvent>
    & FrontendQuerySuccessAction {
    return event.type === 'updated' && event.action.type === 'success' && !event.action.manual;
}

/**
 * Mark only caller-selected projections stale after confirmed work while preserving mounted recovery observers.
 * Start cancellation before no-refetch invalidation in the same turn so a held older response
 * cannot restore the precommand representation. Await both without launching hidden/inactive
 * GETs; the confirmed delivery/read owner separately admits any needed fresh requests.
 */
export async function invalidateQueryFamilies(client: QueryClient, families: readonly (readonly unknown[])[]): Promise<void> {

    /**
     * Select only queries in the family prefixes captured for this invalidation operation.
     * Delegate canonical matching to the shared selected-family helper.
     * This closure keeps cancellation/invalidation on one exact caller scope and performs no
     * feature policy inference, query dispatch or data transformation.
     */
    function belongsToAffectedFamily(query: Parameters<typeof belongsToQueryFamily>[0]): boolean {
        return belongsToSelectedFamily(query, families);
    }
    const filter = {predicate: belongsToAffectedFamily};

    // Both mutations begin in this turn. Cancellation reverts a held fetch before
    // invalidation, and invalidation never launches a GET outside read admission.
    const cancellation = client.cancelQueries(filter);
    const invalidation = client.invalidateQueries({...filter, refetchType: 'none'});
    await Promise.all([cancellation, invalidation]);
}

/**
 * Retire a caller-denied family after its presentation/read generation has already closed.
 * Optionally preserve the producing typed-denial key; evict inactive queries and synchronously
 * clear observed data into the supplied error state while keeping their Retry attachment.
 * Begin cancellation before that same-turn retirement, then await it without later cache mutation
 * that could overwrite newly admitted data. The caller owns the denial/resource decision; this
 * helper redacts no DTO into a fake authorized snapshot.
 */
export async function retireQueryFamily(client: QueryClient, family: readonly unknown[], error: Error,
    preservedKey?: readonly unknown[]): Promise<void> {

    // A typed denial may itself be a successful response inside this family. Preserve
    // that producing query: canceling it here would discard its decision and recovery read.

    /**
     * Match this captured denied family except an optionally preserved exact producing key.
     * Typed denial may itself be a successful entry response whose observer must retain the decision
     * and recovery read. The predicate excludes unrelated resource/actor keys and makes no new
     * permission decision or data mutation on its own.
     */
    function isRetiredQuery(query: Parameters<typeof belongsToQueryFamily>[0]): boolean {
        return belongsToQueryFamily(query, family)
            && (!preservedKey || !matchQuery({queryKey: preservedKey, exact: true}, query));
    }
    const filter = {predicate: isRetiredQuery};
    const queries = client.getQueryCache().findAll(filter);

    // Cancellation starts synchronously. Clear snapshots in the same turn after its
    // revert, before an observer can display previous data or another read can start.
    const cancellation = client.cancelQueries(filter);
    for (const query of queries) {
        if (!query.getObserversCount()) {
            client.removeQueries({queryKey: query.queryKey, exact: true});
            continue;
        }
        query.setState({data: undefined, dataUpdatedAt: 0, error, errorUpdatedAt: Date.now(),
            fetchFailureCount: 1, fetchFailureReason: error, fetchStatus: 'idle', status: 'error'});
    }

    // Await cancellation only after retirement; no later cache mutation can erase a
    // newly admitted response or another actor's replacement of this family.
    await cancellation;
}

/**
 * Cancel and remove only feature-selected families using the requested active/inactive/all filter.
 * Preserve an optional producing admission prefix even when its observer counts inactive during
 * startup. Inactive snapshots leave synchronously in the denial turn; other removals wait for
 * cancellation so caller-retired controls/generations can settle. Features must select actual
 * resource/containing projections and close their authority first; no DTO is replaced by an
 * unauthoritative redacted value or unrelated family removed.
 */
export async function evictQueryFamilies(client: QueryClient, families: readonly (readonly unknown[])[],
    type: NonNullable<QueryFilters['type']> = 'all',
    preservedFamily?: readonly unknown[]): Promise<void> {

    /**
     * Select this eviction's caller families while excluding the optional producing admission family prefix.
     * A paused producer retains its denial receipt until its subtree can render/recover.
     * Delegate all other tuple matching to canonical family ownership; the predicate changes
     * no query data, feature draft, identity or recovery admission itself.
     */
    function belongsToAffectedFamily(query: Parameters<typeof belongsToQueryFamily>[0]): boolean {

        // A producing denial belongs to the admission owner. Removing a paused
        // observer here would lose that receipt before its subtree can render it.
        if (preservedFamily && belongsToQueryFamily(query, preservedFamily)) return false;
        return belongsToSelectedFamily(query, families);
    }

    const filter = {predicate: belongsToAffectedFamily, type};

    // Inactive snapshots must leave in the denial turn, before a cold observer can
    // consume them. Active owners first retire their controls/read generation; allow
    // their reactive disabled/unmounted state to settle before removing those queries.
    const cancellation = client.cancelQueries(filter);
    if (type === 'inactive') client.removeQueries(filter);
    await cancellation;
    if (type !== 'inactive') client.removeQueries(filter);
}
