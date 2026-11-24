/**
 * Shares admitted list-detail reads and command recovery for Packing, Drivers and other explicitly opted-in feature consumers.
 * Features supply actual API reads, query keys/resource families, denied-data dependencies, dirty rules
 * and generated mutations. This owner coordinates scoped polling, same-resource snapshot retention,
 * immediate denial closure, explicit fresh GET recovery and Settings-family retirement without storing
 * a second payload or permission mirror. Command helpers preserve confirmed-save/read-failure and
 * unknown-creation distinctions; only a successful current fresh read can support acknowledgement,
 * and feature commands are never replayed by shared read recovery.
 */


import type {ProblemContract} from '../../../types/shared/ApiSchemas';
import {computed, onBeforeUnmount, ref, shallowRef, watch} from 'vue';
import {useQuery, type QueryFunctionContext} from '@tanstack/vue-query';
import type {FrontendListCommandSource, FrontendListSettingsAdmissionSource, FrontendListSettingsRetirement,
    FrontendListSettingsRetirementSource, FrontendListSource} from '../../../types/browser/FrontendListTypes';
import type {FrontendEditorEmits} from '../../../types/browser/FrontendComponentTypes';
import type {FrontendCommandDraft, FrontendPlainMessageKey, FrontendRead} from '../../../types/browser/FrontendUiTypes';

import {sameUuid} from '../../../common/lib/uuid';
import {refreshInterval, useActionState, useFrontend} from '../../app/context';
import {belongsToQueryFamily} from '../../app/queries/queryKeys';
import {evictQueryFamilies, refetchFreshQuery, retireQueryFamily, useQueryAdmission, useQuerySnapshotRetention} from '../../app/queries/queryCache';
import {isReadDenial} from '../../app/transport/transport';
import {ObsoleteRequestError} from '../../app/transport/errors';
import {useCommand} from '../commands/command';
import {useReadRetry, useReadRetryAt} from '../commands/feedback';

/**
 * Create the feature's existing query with shared visibility/read admission, polling and same-family snapshot retention.
 * Keep a local revoked barrier so denied data cannot survive as placeholder/fallback presentation.
 * The feature retains endpoint, key construction and denial dependency policy; returned data is
 * its actual query-owned projection, with explicit fresh refresh and active-lifetime evidence.
 * No draft, business action or separately copied server snapshot is owned here.
 */
export function useListDetail<T>(source: FrontendListSource<T>) {
    const context = useFrontend();
    const jitter = context.browser ? Math.round(Math.random() * 3000) : 0;
    let active = true;
    const revoked = shallowRef(false);
    const previous = useQuerySnapshotRetention<FrontendRead<T>>(context.queryClient,
        query => !revoked.value && belongsToQueryFamily(query, source.resourceFamily()));
    onBeforeUnmount(() => { active = false; });
    const admission = useQueryAdmission(context, source.queryKey,
        computed(() => context.hydrated.value && context.visible.value && !revoked.value));
    const list = useQuery({
        queryKey: source.queryKey,
        ...admission,
        queryFn: read,
        refetchInterval: query => context.mayRead() && context.visible.value
            ? refreshInterval(query.state.error, query.state.fetchFailureCount, jitter) : false,
        refetchIntervalInBackground: false,

        /**
         * Retain a prior query value only when the shared snapshot lease accepts its actual query within this resource family.
         * Missing value/query or failed lease releases prior retention and returns undefined. Successful
         * retention preserves the query registration rather than copying another DTO, allowing the existing
         * admitted snapshot to remain available after ordinary terminal read failure without crossing denial.
         */
        placeholderData(value, query) {
            if (!value || !query || !previous.retain(query)) {
                previous.release();
                return undefined;
            }

            // TanStack releases placeholders after terminal failure. The shared
            // cache lease preserves only this actor/resource's registered Query.
            return value;
        },
    });
    const denied = computed(() => revoked.value || isReadDenial(list.error.value));
    const data = computed(() => {
        if (denied.value) return null;
        if (list.data.value && !list.isPlaceholderData.value) return list.data.value.data;
        return previous.data.value?.data;
    });

    /**
     * Call the feature detail read with current resource, captured actor scope, query AbortSignal and its existing cached read envelope.
     * After await reject inactive, cancelled, actor-retired or resource-replaced results with
     * ObsoleteRequestError. Only a current admitted response clears revocation and returns its envelope;
     * a cache hit or earlier retained placeholder cannot independently restore denied read authority.
     */
    async function read({signal, queryKey}: QueryFunctionContext<readonly unknown[]>): Promise<FrontendRead<T>> {
        const scope = context.capture();
        const resource = source.resourceId.value;
        const result = await source.read(resource, scope, signal, context.queryClient.getQueryData<FrontendRead<T>>(queryKey));
        if (!active || signal.aborted || !context.isCurrent(scope) || resource !== source.resourceId.value)
            throw new ObsoleteRequestError();
        revoked.value = false;
        return result;
    }

    /**
     * Dispatch a new detail GET through the shared fresh-query owner, including while revocation pauses polling.
     * Require active/shared admission before cancellation and recheck captured resource/scope before
     * replacement dispatch. Query errors retain their throwing contract; cached data is insufficient
     * evidence to restore authority or acknowledge an uncertain command.
     */
    async function refresh(): Promise<void> {
        if (!active || !context.mayRead()) throw new ObsoleteRequestError();
        const scope = context.capture();
        const resource = source.resourceId.value;
        await refetchFreshQuery<FrontendRead<T>>(context.queryClient, source.queryKey.value,
            () => list.refetch({throwOnError: true}),
            () => active && resource === source.resourceId.value && context.mayRead(scope));
    }

    watch(source.resourceId, () => { revoked.value = false; previous.release(); });
    watch([list.data, list.isPlaceholderData], releaseReplacedSnapshot, {flush: 'sync'});

    /**
     * Release the old retained-query lease once this query has a real nonplaceholder value.
     * Run synchronously with value/placeholder state so stale fallback cannot outlive its actual
     * replacement. The query still owns the new envelope, and this cleanup does not reset a draft,
     * clear denial or interpret command confirmation.
     */
    function releaseReplacedSnapshot(): void {
        if (list.data.value && !list.isPlaceholderData.value) previous.release();
    }
    watch(list.error, failure => {
        if (!isReadDenial(failure)) return;

        // Feature policy retires its settings/overview and personal state only
        // after the shared read owner has synchronously closed stale fallback.
        revoked.value = true;
        previous.release();
        source.denied(failure);
    }, {flush: 'sync'});

    return {list, data, denied, refresh,

    /**
     * Expose whether this mounted detail owner has not yet retired.
     * Related command/recovery owners use the live getter to avoid starting feature follow-up work
     * after unmount. A true result describes component lifetime only, leaving current actor/read
     * admission and server permission checks with their actual owners.
     */
    isActive: () => active};
}

/** Use the current detail's two independent grants to open, retain or retire the Settings drawer. */
export function useListSettingsAdmission(source: FrontendListSettingsAdmissionSource) {
    const context = useFrontend();
    const open = ref(false);
    const detail = computed(() => sameUuid(source.detail.value?.id, source.resourceId.value) ? source.detail.value : null);
    const access = computed(() => detail.value?.preparedAccess === true);
    const ordinary = computed(() => detail.value?.capabilities?.manageSettings === true);
    const available = computed(() => access.value || ordinary.value);

    /** An actual same-resource withdrawal retires warm ordinary reads before a later grant can reopen the drawer. */
    watch(available, allowed => {
        if (allowed) return;
        open.value = false;
        if (!detail.value) return;

        // Route changes and detail denial have their own cleanup. A manual close never changes the current hints.
        const actor = context.session.value?.context;
        const id = source.resourceId.value;
        const retired = new ObsoleteRequestError();
        void retireQueryFamily(context.queryClient, source.keys.settings(actor, id), retired);
        void retireQueryFamily(context.queryClient, source.keys.metadata(actor, id), retired);
    }, {flush: 'sync'});
    return {open, available, access, ordinary};
}

/**
 * Create a shared Settings-denial cleanup operation from the feature's live active predicate and fresh-detail reader.
 * Retire only caller-selected editor families before attempting independent detail recovery.
 * Dialog closing, feature policy and current query/draft ownership remain with callers; this
 * helper creates no additional command, cache projection or permission state.
 */
export function useSettingsAccessRetirement(source: FrontendListSettingsRetirementSource) {
    const context = useFrontend();

    /**
     * Evict the supplied editor families under a captured actor scope, then conditionally refresh current detail authority.
     * Await cancellation/removal before recovery and recheck feature lifetime, selected/current resource
     * and shared read admission afterward. Obsolete continuations end silently; current refresh
     * failures propagate to the caller's existing surface, without repeating a Settings mutation.
     */
    return async function retireSettingsAccess(selection: FrontendListSettingsRetirement): Promise<void> {
        const scope = context.capture();

        // Cancellation/removal finishes before recovery can admit related data.
        // Resource/actor changes make this continuation obsolete.
        await evictQueryFamilies(context.queryClient, selection.families);
        if (!source.active() || selection.resourceId !== selection.currentResource() || !context.mayRead(scope)) return;
        await source.refresh();
    };
}

/**
 * Compose the feature's existing fresh read and dirty policy with shared command/recovery behavior.
 * Expose one mounted read action whose pending lifetime spans query delivery and reconciliation,
 * actual cooldown presentation, selected Settings retirement and explicit unknown-creation review.
 * Feature mutations and any specialized merge remain injected; this owner stores no extra server
 * snapshot and never repeats those mutations during read recovery.
 */
export function useListCommands(source: FrontendListCommandSource, draft: FrontendCommandDraft) {
    const context = useFrontend();
    const retryAvailable = useReadRetry(source.error);
    const retryAt = useReadRetryAt(source.error, retryAvailable);
    const command = useCommand(refreshAfterCommand, false, draft);
    const blocked = computed(() => command.action.disabled.value);

    // Fresh query delivery can settle before reconciliation releases the command
    // recovery lock. Keep the initiating read pending through that whole lifetime.
    const readAction = useActionState({eligible: mayRefresh, pending: () => source.reading() || command.recovering.value,
        blocked: () => command.recoveryAction.disabled.value});
    const retireSettingsAccess = useSettingsAccessRetirement({active: source.active, refresh});

    /**
     * Require the supplied feature to remain active, shared read admission to be open and the real read deadline to allow retry.
     * The read action additionally enforces pending/recovery dispatch locks. This predicate changes
     * no query, draft or uncertainty state and cannot treat a retained collection snapshot as a
     * new authoritative read.
     */
    function mayRefresh(): boolean { return source.active() && context.mayRead() && retryAvailable.value; }

    /**
     * Perform the feature's normal saved-state refresh only while its view remains active and not denied.
     * An already confirmed write can settle after a concurrent denial/unmount; skip new private
     * follow-up work for that retired view without undoing confirmation. Explicit recovery remains
     * separate and may re-establish admission through the existing feature read.
     */
    async function refreshAfterCommand(): Promise<void> {

        // Explicit recovery below can regain access. Automatic post-command
        // reads must first retain the current mounted resource's admission.
        if (!source.active() || source.denied()) return;
        await source.refresh();
    }

    /**
     * Reconcile a manual/recovery read through the command only when its mounted read action is available.
     * Return false on current read failure, preserving query-owned stale/denied presentation and any
     * unknown-write status. Renew only an existing savedRefreshFailed warning with the new causal
     * failure; independent validation/uncertainty remains intact, and failed GET supplies no evidence
     * that a prior write failed or should be repeated.
     */
    async function refresh(): Promise<boolean> {
        if (!readAction.isAvailable()) return false;
        try {
            return await command.reconcile(source.refresh);
        } catch (failure) {

            // A failed GET supplies no evidence about a previously sent write.
            // An ordinary manual read already has its query-owned stale/denied
            // surface. Only an existing confirmed-write warning needs the new
            // causal identity; uncertainty and independent validation stay intact.
            if (command.notice.value === 'state.savedRefreshFailed') command.setReadNotice('state.savedRefreshFailed', failure);
            return false;
        }
    }

    /** Replace older detail reads after a confirmed Access Save without reconciling unrelated page commands. */
    async function refreshSettingsSaved(cause: FrontendEditorEmits['saved'][0]): Promise<void> {
        if (cause !== 'access') {
            await refresh();
            return;
        }
        try {
            await refreshAfterCommand();
        } catch {

            // The detail query owns current denial or read failure. This notification follows a confirmed write.
        }
    }

    /**
     * Read the current authoritative collection and require its successful reconciliation before asking explicit unknown-result acknowledgement.
     * Use the supplied localized confirmation key only when no current source error remains.
     * Acknowledgement clears shared status, not proof of a particular created row; input/feature
     * release remains caller-owned and no creation is inferred, repeated or automatically discarded.
     */
    async function reviewUnknownCreation(confirmation: FrontendPlainMessageKey): Promise<void> {
        const reconciled = await refresh();

        // Keep input/status protected unless a fresh read succeeded and the user
        // deliberately acknowledges it. No creation is inferred or replayed.
        if (reconciled && !source.error() && window.confirm(context.messages.value.t(confirmation))) command.acknowledge();
    }

    /**
     * Present the established transient list inline-metadata denial for a local guard failure.
     * Use the shared command feedback receipt/lifetime without changing viewport, creating a write
     * lease or issuing HTTP. A visible title/capacity affordance is separate from current write
     * authority, and actual saves still require feature/server authorization.
     */
    function denyInlineEdit(): void {

        // No operation, status lease or HTTP request is created for this local
        // guard. Server authorization still protects every actual field save.
        command.setError('packing.inlineMetadataDenied', 'transient');
    }

    return {command, blocked, readAction, retryAt, refresh, refreshSettingsSaved, retireSettingsAccess, reviewUnknownCreation, denyInlineEdit};
}

/**
 * Select the established common permission wording for a validated known list Problem.
 * Return common.notAllowed for FORBIDDEN and undefined for every other code so the shared
 * Problem decoder retains its normal known/future fallback. This presentation selector changes
 * no read/write admission and never guesses catalog keys from unvalidated server text.
 */
export function listProblemKey(problem: ProblemContract): FrontendPlainMessageKey | undefined {
    if (problem.code === 'FORBIDDEN') return 'common.notAllowed';
}
