/**
 * Owns the prepared permission subsystem's single operational read dispatcher and freshness boundary.
 * Ordinary complete masks may use bounded process RAM; detailed provenance, inspection, command-
 * context and relational readers keep fresh source lifetimes. Captured misses can share bounded
 * same-actor batches, but masks publish only after their coherent snapshot finishes. Source DBAL
 * owns connection/admission limits and physical reads; this owner coordinates capture, classification
 * and reuse without granting Profile control or activating normalized consumers over legacy routes.
 */

import type {
    PermissionQueryAction,
    PermissionQueryVariantsAction,
    PermissionBatchEvaluationRequest,
    PermissionBatchEvaluationResult,
    PermissionEvaluationRequest,
    PermissionEvaluationResult,
    PermissionPair,
    PermissionQuerySelection,
    PermissionResourceType,
    PermissionQueryResult,
    PermissionQueryScope,
    PermissionFreshRead,
    PermissionPreparedRead,
    PermissionPreparedBatch,
    PermissionCheckResult,
    PermissionPreparedCheck,
    PermissionPreparedRequest,
    PermissionPreparedResult,
    PermissionPreparedBatchResult,
    PreparedPermissionMask,
    PermissionRecipient,
    PermissionResourceReference,
    PermissionSelectionMask,
    PermissionCompiledSourceStorage,
    PermissionPolicyCache,
    PermissionPolicyCacheStats
} from '../../../../types/server/PermissionTypes';

import type {EntityManager, ObjectLiteral, SelectQueryBuilder} from 'typeorm';

import {PermissionReadAdmissionError} from '../../database/errors';
import {reservePermissionReadBatch} from '../../database/services/permissions/reads/reading';
import {withPermissionReadSnapshot} from '../../database/services/permissions/reads/reading';
import {evaluatePermissionFacts, evaluatePermissionFactsBatch} from './evaluation';
import {assertPermissionPairs, assertPermissionRecipient, capturePermissionRecipient, samePermissionPair} from './resolution';
import {isIncompletePermissionSource, loadCompiledPermissionSources} from '../reading/sources';

import settings from '../../settings';
import {normalizePermissionResource} from '../../database/services/permissions/PermissionStorageService';
import {readCompiledPermissionSources} from '../../database/services/permissions/PermissionSourceService';
import {sameUuid} from '../../../../common/lib/uuid';
import {createHourlyJob} from '../../lib/jobs';
import {createPermissionPolicyCache, readPermissionCache} from '../reading/cache';
import {authorizePermissionQuery, authorizePermissionQueryVariants} from '../reading/query';
import {createPermissionQuery} from '../../database/services/permissions/PermissionQueryService';
import {
    PERMISSION_MAX_COMPILED_BYTES, PERMISSION_RUNTIME_CATALOGUE_KEY, prepareCompiledPermissionMask,
    preparePermissionSelection, preparedSelectionAllows,
} from './compilation';
import {PermissionCompiledFrameError} from '../errors';

let ordinaryPolicyCache: PermissionPolicyCache<PermissionPreparedRequest, PermissionPreparedResult> | undefined;

/**
 * Prepare a request's complete mask from one matching compiled source package.
 * Missing/mismatched resource evidence returns failed:incomplete; otherwise resolve through the
 * single complete-mask owner. Invalid compiled frames become unavailable and other source defects
 * incomplete. Group/relationship selection remains with source DBAL, and no failed value becomes
 * an empty cacheable policy.
 */
function prepareLoadedPolicy(request: PermissionPreparedRequest, source?: PermissionCompiledSourceStorage): PermissionPreparedResult {
    try {
        if (!source || source.input.resource.resourceType !== request.resource.resourceType
            || !sameUuid(source.input.resource.resourceId, request.resource.resourceId)) {
            return {status: 'failed', reason: 'incomplete'};
        }
        const policy = prepareCompiledPermissionMask(source, request.recipient);
        return Object.freeze({status: 'complete', policy} as const);
    } catch (error) {
        return {status: 'failed', reason: error instanceof PermissionCompiledFrameError ? 'unavailable' : 'incomplete'};
    }
}

/**
 * Load one request's compiled package on the normal fresh snapshot owner before returning its prepared mask.
 * Classify mechanical incomplete evidence separately from infrastructure/unavailable reads, and
 * require exactly one source result. Snapshot failure returns unavailable. Successful completion
 * finishes the read transaction before a caller/cache can retain the immutable mask.
 */
async function loadPreparedPolicy(request: PermissionPreparedRequest): Promise<PermissionPreparedResult> {
    try {
        return await withPermissionReadSnapshot(async manager => {

            // Classify source failures on this held snapshot before preparing any complete mask.
            let sources;
            try {
                sources = await readCompiledPermissionSources(manager, [request.resource], request.recipient.profileId, PERMISSION_MAX_COMPILED_BYTES);
            } catch (error) {
                return {status: 'failed', reason: isIncompletePermissionSource(error) ? 'incomplete' : 'unavailable'} as const;
            }
            return prepareLoadedPolicy(request, sources.length === 1 ? sources[0] : undefined);
        });
    } catch {
        return {status: 'failed', reason: 'unavailable'};
    }
}

/**
 * Load supplied captured requests as one compiled package on the caller's held snapshot.
 * Require matching result cardinality, then prepare each mask in request order. Only classified
 * malformed identity/control evidence permits per-key isolation on that same manager; infrastructure
 * failure escapes instead of retrying. No independent snapshot or partial successful transaction
 * publication is created by this source-isolation path.
 */
async function loadPreparedBatchOnManager(manager: EntityManager,
    requests: readonly PermissionPreparedRequest[]): Promise<PermissionPreparedResult[]> {

    // Read the complete selected package once on this held snapshot before resolving individual requested masks.
    try {
        return await readPreparedBatchOnManager(manager, requests);
    } catch (error) {
        if (!isIncompletePermissionSource(error)) throw error;
    }

    // Only classified malformed evidence permits per-key isolation, on this same snapshot; infrastructure failures already escaped.
    const results: PermissionPreparedResult[] = [];
    for (const request of requests) {
        try {
            const sources = await readCompiledPermissionSources(manager, [request.resource], request.recipient.profileId,
                PERMISSION_MAX_COMPILED_BYTES);
            results.push(prepareLoadedPolicy(request, sources.length === 1 ? sources[0] : undefined));
        } catch (error) {
            if (!isIncompletePermissionSource(error)) throw error;
            results.push({status: 'failed', reason: 'incomplete'});
        }
    }
    return results;
}

/**
 * Read one nonempty same-recipient collection through the compiled source owner on its held manager.
 * Require matching source/result cardinality and validate every complete mask through the existing compiler.
 * Propagate physical source errors to the caller, which owns all-or-failed output or the existing ordinary
 * cache's malformed-key isolation. No snapshot, fallback read, cache entry or provenance is created here.
 */
async function readPreparedBatchOnManager(manager: EntityManager,
    requests: readonly PermissionPreparedRequest[]): Promise<PermissionPreparedResult[]> {

    // The source service preserves the unique requested order and validates the whole selected namespace.
    const sources = await readCompiledPermissionSources(manager, requests.map(request => request.resource),
        requests[0]!.recipient.profileId, PERMISSION_MAX_COMPILED_BYTES);
    if (sources.length !== requests.length) return requests.map(() => ({status: 'failed', reason: 'incomplete'}));
    return requests.map((request, index) => prepareLoadedPolicy(request, sources[index]));
}

/**
 * Finish one reserved batch's snapshot and settle every queued entry after transaction completion.
 * admission.run supplies the held manager and owns commit/cleanup; any failure replaces all
 * provisional results with unavailable. Resolve entries only afterward so ordinary RAM cannot
 * retain an uncommitted mask. This callback performs no retry, new grouping or persistent write.
 */
async function finishPreparedBatch(batch: PermissionPreparedBatch): Promise<void> {
    let results: PermissionPreparedResult[];

    // Hold shared admission through the entire snapshot; a transaction failure replaces every provisional result.
    try {
        results = await batch.admission.run(manager => loadPreparedBatchOnManager(manager,
            batch.entries.map(entry => entry.request)));
    } catch {
        results = batch.entries.map(() => ({status: 'failed', reason: 'unavailable'}));
    }

    // Publish only after the admission owner confirms transaction completion, so RAM never retains uncommitted masks.
    for (const [index, entry] of batch.entries.entries()) entry.resolve(results[index]!);
}

/**
 * Create the process cache's source loader from initialized permission-read queue/batch settings.
 * Zero queue allowance retains immediate point loading. Otherwise group captured same-recipient/
 * context misses, charge each member to shared admission before retention and close a group at
 * its size bound or first microtask. The snapshot service still owns actual capacity/deadlines;
 * this factory neither starts a maintenance timer nor evaluates authority.
 */
function createPreparedPolicyLoader() {

    // Zero means no formation buffer: retain the existing immediate point loader,
    // including its free-slot/saturation behavior and the same RAM coalescing.
    if (settings.value.permissionReadQueueLimit === 0) return loadPreparedPolicy;
    const maxMembers = settings.value.permissionReadBatchSize;
    const forming = new Map<string, PermissionPreparedBatch>();

    /**
     * Close the supplied forming batch exactly once and remove it only if key still names that instance.
     * The key belongs to its captured actor/context group; a later group with the same spelling must
     * survive an older scheduled closure. Begin asynchronous finishing through its existing admission
     * owner without settling entries early or exposing provisional masks.
     */
    function close(key: string, batch: PermissionPreparedBatch): void {
        if (batch.closed) return;
        batch.closed = true;
        if (forming.get(key) === batch) forming.delete(key);
        void finishPreparedBatch(batch);
    }

    /**
     * Enqueue the supplied captured ordinary request into this loader's bounded same-actor/context batch.
     * Reserve/include admission before retaining its resolver; refusal resolves unavailable. Close at
     * the captured member limit or schedule the first member's microtask, preserving one source owner
     * and normal pending-cache coalescing. The returned promise settles only through batch completion.
     */
    return function enqueue(request: PermissionPreparedRequest): Promise<PermissionPreparedResult> {

        // Group only one captured actor/context and charge each member before retaining its callback.
        const key = JSON.stringify([request.recipient.profileId, request.recipient.accountKind, request.context]);
        let batch = forming.get(key);
        try {
            if (batch) batch.admission.include();
            else {
                batch = {entries: [], admission: reservePermissionReadBatch(), closed: false};
                forming.set(key, batch);
            }
        } catch {
            return Promise.resolve({status: 'failed', reason: 'unavailable'});
        }
        const selected = batch;
        return new Promise<PermissionPreparedResult>(resolve => {

            // Only the batch owner settles this reserved miss; successful masks become visible after commit.
            selected.entries.push({request, resolve});
            if (selected.entries.length >= maxMembers) close(key, selected);
            else if (selected.entries.length === 1) queueMicrotask(() => close(key, selected));
        });
    };
}

/**
 * Return the lazily created process cache configured from initialized permission settings.
 * Capture thresholds and the prepared-result size estimate once, counting both vectors and retained
 * scalar strings in addition to generic cache bookkeeping. Only complete results are cacheable.
 * Configuration changes require the documented process restart; creating this owner performs no
 * source load or scheduling by itself.
 */
function policyCache(): PermissionPolicyCache<PermissionPreparedRequest, PermissionPreparedResult> {
    if (!ordinaryPolicyCache) {
        const limits = settings.value;
        const preparedOverheadBytes = limits.permissionPolicyCachePreparedOverheadBytes;
        ordinaryPolicyCache = createPermissionPolicyCache({load: createPreparedPolicyLoader(), settings: limits,

            /**
             * Decide whether the supplied prepared result is complete enough for ordinary RAM retention.
             * Only status=complete returns true; controlled failures remain uncached and may be retried only
             * through their normal read owner. This predicate performs no source validation or new evaluation.
             */
            isCacheable: result => result.status === 'complete',

            // Both independently trimmed vectors and all retained scalar strings contribute to RAM retention.
            // The generic cache separately counts its key and entry bookkeeping; this remains an estimate.

            /**
             * Estimate retained payload bytes for the supplied complete prepared result, returning zero for failure values.
             * Count both independently trimmed number vectors, fixed prepared overhead and retained scalar
             * strings. The generic cache adds key/entry bookkeeping; this is an estimate rather than an exact
             * heap ceiling and does not load, refresh or mutate the policy.
             */
            sizeOf: result => result.status === 'complete' ? preparedOverheadBytes
                + (result.policy.allowed.length + result.policy.explicitDeny.length) * Float64Array.BYTES_PER_ELEMENT
                + Buffer.byteLength(result.policy.resource.resourceType) + Buffer.byteLength(result.policy.resource.resourceId)
                + Buffer.byteLength(result.policy.recipient.accountKind) + Buffer.byteLength(result.policy.recipient.profileId ?? '')
                + Buffer.byteLength(result.policy.layout) : 0});
    }
    return ordinaryPolicyCache;
}

/**
 * Close and forget the current process cache for an explicitly cold diagnostic lifetime.
 * There are no arguments. Retained masks are released and later ordinary reads may create a new
 * cache; already pending reads settle through their original loader. This does not cancel source
 * transactions, change stored policy or manufacture fresh authority from a retired cache.
 */
export function closePermissionPolicyCache(): void {
    ordinaryPolicyCache?.close();
    ordinaryPolicyCache = undefined;
}

/**
 * Bind startup catch-up and scheduled expiry reclamation to the shared configurable background-job owner.
 * The task touches an existing cache only; failure reporting and the initialized cleanup interval are
 * supplied independently. Importing this binding starts no timer, and maintenance never loads sources,
 * creates a cache or recalculates a permission mask.
 */
export const startPermissionPolicyCacheCleanupJob = createHourlyJob(
    () => ordinaryPolicyCache?.purgeExpired(),
    error => console.error('[permission-policy-cache] Cleanup failed:', error),
    () => settings.value.permissionPolicyCacheCleanupIntervalMs);

/**
 * Observe a frozen bookkeeping snapshot only when the process cache already exists.
 * No arguments are needed; undefined means it was never created or was explicitly closed.
 * The read neither purges expiry, loads policy nor creates a cache, allowing diagnostics to
 * observe ownership without changing the workload they measure.
 */
export function getPermissionPolicyCacheStats(): PermissionPolicyCacheStats | undefined {
    const snapshot = ordinaryPolicyCache?.stats();
    return snapshot ? Object.freeze(snapshot) : undefined;
}

/**
 * Detach a prepared request's resource, recipient and context scalars before source work can await.
 * Normalize the resource and structurally validate/canonicalize recipient UUID identity, then
 * freeze both nested identities and the outer projection. Other/private caller fields are not
 * retained. This capture does not authenticate the actor or prove current Profile control.
 */
function capturePreparedRequest(request: PermissionPreparedRequest): PermissionPreparedRequest {
    return Object.freeze({resource: Object.freeze(normalizePermissionResource({
        resourceType: request.resource.resourceType, resourceId: request.resource.resourceId})),
        recipient: capturePermissionRecipient(request.recipient), context: request.context});
}

/**
 * Dispatch a captured prepared-mask read with its inspection-presence flag through the single reuse boundary.
 * Ordinary noninspection context may use the complete-mask process cache; other contexts use a
 * fresh normal loader. Resolve a complete prepared mask or controlled failure, without returning
 * detailed provenance or borrowing an ambient manager.
 */
function dispatchPermissionRead(read: PermissionPreparedRead): Promise<PermissionPreparedResult>;

/**
 * Dispatch the supplied detailed/query loader through the fresh branch of the shared RAM boundary.
 * Its own normal loader retains capture, snapshot and result contracts; this overload preserves
 * the loader's value type without ordinary cache identity or coalescing. Errors follow that
 * loader rather than being converted to a cached permission boolean.
 */
function dispatchPermissionRead<Value>(read: PermissionFreshRead<Value>): Promise<Value>;

/**
 * Choose one operational read's cache/freshness path before crossing the shared RAM boundary.
 * Detailed/query loaders always execute fresh. Prepared reads bypass reuse for nonordinary context
 * or any inspection presence; ordinary keys include catalogue, resource, recipient and context.
 * Cache/admission failure returns unavailable. The dispatcher does not recompile policy, refresh
 * TTL on hits or admit actual Profile control for its caller.
 */
async function dispatchPermissionRead<Value>(read: PermissionPreparedRead | PermissionFreshRead<Value>): Promise<PermissionPreparedResult | Value> {

    // Detailed, relational and manager-bound mask consumers never borrow a cached boolean or another read's snapshot.
    if (read.kind !== 'prepared') return readPermissionCache({mode: 'fresh', load: read.load});
    const captured = read.request;
    const load = () => loadPreparedPolicy(captured);

    // A read context cannot turn an ordinary cached boolean into current command/secret/disclosure authority.
    if (captured.context !== 'ordinary' || read.inspection) return readPermissionCache({mode: 'fresh', load});

    // Capture normalizes resource and actor UUID values, so equivalent spellings share one complete mask.
    const key = JSON.stringify([PERMISSION_RUNTIME_CATALOGUE_KEY, captured.resource.resourceType, captured.resource.resourceId,
        captured.recipient.accountKind, captured.recipient.profileId, captured.context]);
    try {
        return await readPermissionCache({mode: 'ordinary', cache: policyCache, key, input: captured});
    } catch {
        return {status: 'failed', reason: 'unavailable'};
    }
}

/**
 * Prepare a complete supported-bit mask for the supplied admitted resource/recipient/context.
 * Capture identity synchronously before dispatch and retain runtime presence of localPolicy as
 * an inspection signal even for structural callers. Only ordinary noninspection reads may reuse
 * TTL masks; the API opens no ambient transaction and grants no actual Profile control.
 */
export async function getPreparedPermissions(request: PermissionPreparedRequest): Promise<PermissionPreparedResult> {
    return dispatchPermissionRead({kind: 'prepared', request: capturePreparedRequest(request), inspection: Object.hasOwn(request, 'localPolicy')});
}

/**
 * Resolve complete masks for one recipient and ordered resources on the caller's active snapshot.
 * Capture the recipient and canonical resource identities before awaiting source work, deduplicate physical
 * reads, then restore every original position, including UUID aliases. The existing compiled source/compiler
 * owners validate complete local/Event evidence before any mask collection is returned. One failed source
 * fails this whole read, without malformed-key retries, another transaction or ordinary process-cache reuse.
 * The caller owns current Profile control and may expose only its independently authorized output fields.
 */
export function getPreparedPermissionBatchOnManager(manager: EntityManager, recipient: PermissionRecipient,
    resources: readonly PermissionResourceReference[]): Promise<PermissionPreparedBatchResult> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Permission masks require an active source snapshot');
    const capturedRecipient = capturePermissionRecipient(recipient);
    const requested = resources.map(resource => capturePreparedRequest({resource, recipient: capturedRecipient, context: 'ordinary'}));

    // Full masks have no requested subset or context-specific grant. These canonical value keys only
    // reconnect one operation's deduplicated source rows to its detached ordered input positions.
    const keys = requested.map(request => JSON.stringify(request.resource));
    const selected = new Map<string, PermissionPreparedRequest>(keys.map((key, index) => [key, requested[index]!]));
    return dispatchPermissionRead({kind: 'mask', load: async () => {
        if (!selected.size) return {status: 'complete', policies: Object.freeze([])} as const;
        try {
            const results = await readPreparedBatchOnManager(manager, [...selected.values()]);
            const policies = new Map<string, PreparedPermissionMask>();
            for (const [index, key] of [...selected.keys()].entries()) {

                // A malformed frame or missing source cannot become a partial successful output or an
                // empty mask. Every requested resource must validate before the collection is released.
                const result = results[index]!;
                if (result.status !== 'complete') return result;
                policies.set(key, result.policy);
            }
            return Object.freeze({status: 'complete', policies: Object.freeze(keys.map(key => policies.get(key)!))} as const);
        } catch (error) {

            // Unknown/inconsistent source identity and infrastructure failure retain their distinct
            // controlled classifications. Neither starts a narrower reread on this held transaction.
            return {status: 'failed', reason: isIncompletePermissionSource(error) ? 'incomplete' : 'unavailable'} as const;
        }
    }});
}

/**
 * Resolve one complete mask through the same fresh manager-bound collection owner.
 * The supplied resource/recipient identify source facts; context supplies no extra grant or cache lease.
 * Reject an inactive transaction and preserve the collection's controlled failure without opening another
 * snapshot. A complete immutable mask remains internal permission evidence, never detailed attribution.
 */
export async function getPreparedPermissionsOnManager(manager: EntityManager,
    request: Pick<PermissionPreparedRequest, 'resource' | 'recipient'>): Promise<PermissionPreparedResult> {
    const result = await getPreparedPermissionBatchOnManager(manager, request.recipient, [request.resource]);
    if (result.status !== 'complete') return result;
    return Object.freeze({status: 'complete', policy: result.policies[0]!} as const);
}

/**
 * Check a request's finite required pairs through the same complete-mask dispatcher.
 * Capture resource/recipient/context and a detached validated selection before waiting, preserving
 * any runtime localPolicy presence as a fresh-read requirement despite the Omit type. Return
 * allowed only from a complete result; failed source evidence remains a controlled failure.
 */
export async function checkPermissions(request: Omit<PermissionEvaluationRequest, 'localPolicy'>): Promise<PermissionCheckResult> {
    const inspection = Object.hasOwn(request, 'localPolicy');
    const captured = capturePreparedRequest(request);
    const selection = preparePermissionSelection(captured.resource.resourceType, request.pairs);

    // Structural callers can carry an inspection field despite Omit; retain the declared fresh boundary.
    return checkCapturedSelection(captured, selection, inspection);
}

/**
 * Apply the supplied immutable selection to a matching captured request through the normal read dispatcher.
 * Host mismatch throws RangeError. Propagate failed preparation; a complete mask yields the
 * selection containment result. inspection selects the existing fresh boundary rather than
 * borrowing an ordinary cached result for management or source disclosure.
 */
async function checkCapturedSelection(captured: PermissionPreparedRequest, selection: PermissionSelectionMask,
    inspection: boolean): Promise<PermissionCheckResult> {
    if (captured.resource.resourceType !== selection.resourceType) throw new RangeError('Mismatched permission selection host');
    const prepared = await dispatchPermissionRead({kind: 'prepared', request: captured, inspection});
    if (prepared.status === 'failed') return prepared;
    return {status: 'complete', allowed: preparedSelectionAllows(prepared.policy, selection)};
}

/**
 * Prepare a fixed operation requirement once from resourceType and its admitted pair collection.
 * The returned async checker retains only frozen static bits, while each invocation captures
 * its own resource/recipient/context and inspection presence. Invalid static selection throws
 * during construction; no actor policy, request marker or source snapshot is retained in the closure.
 */
export function createPermissionCheck(resourceType: PermissionResourceType, pairs: readonly PermissionPair[]): PermissionPreparedCheck {
    const selection = preparePermissionSelection(resourceType, pairs);

    /**
     * Check one supplied request against the enclosing fixed immutable operation selection.
     * Capture this invocation's actor/resource/context before dispatch and preserve runtime inspection
     * presence. The original pair array can no longer retarget the check, while actual source lifetime
     * and ordinary-versus-fresh reuse remain with the shared checker/dispatcher.
     */
    return async function checkPreparedRequest(request): Promise<PermissionCheckResult> {

        // Static requirements never borrow later mutations to the caller's original pair array.
        return checkCapturedSelection(capturePreparedRequest(request), selection, Object.hasOwn(request, 'localPolicy'));
    };
}

/**
 * Evaluate one recipient's detailed request batch through the fresh dispatcher and normal snapshot owner.
 * Validate structural recipient/pair requirements first, then load complete local/discovered Event
 * facts on one coherent manager. No ordinary cached boolean supplies winners or inspection data,
 * and this prepared normalized consumer does not replace active legacy routes.
 */
export async function evaluatePermissionBatch(request: PermissionBatchEvaluationRequest): Promise<PermissionBatchEvaluationResult> {
    assertPermissionRecipient(request.recipient);
    for (const item of request.requests) assertPermissionPairs(item.resource.resourceType, item.pairs);
    return dispatchPermissionRead({kind: 'detailed', load: () => loadDetailedPermissions(request)});
}

/**
 * Load and resolve one detailed batch with synchronous capture before admitted asynchronous source work.
 * An empty batch returns complete with no entries. Otherwise retain failure scope, detach requested
 * resources/pairs/optional inspection targets and evaluate loaded facts in original order. Any
 * failed entry stops the complete batch; connection/read failure returns unavailable without
 * exposing provisional authority or reopening a per-resource snapshot.
 */
async function loadDetailedPermissions(request: PermissionBatchEvaluationRequest): Promise<PermissionBatchEvaluationResult> {
    if (!request.requests.length) return {status: 'complete', entries: []};

    // Preserve the failure scope even when capacity refuses the larger selection
    // before it can be cloned. No asynchronous reread of caller objects follows.
    const failureResource = {...request.requests[0]!.resource};
    try {
        return await withPermissionReadSnapshot(async (manager, {recipient, requests}) => {

            // Load all local and discovered Event facts together, rather than
            // reopening a source read for each resource or using stale request state.
            const loads = await loadCompiledPermissionSources(requests, recipient, manager,
                requests.some(item => item.localPolicy !== undefined));
            const results = evaluatePermissionFactsBatch(requests.map((item, index) => ({request: {...item, recipient},
                load: loads[index] ?? {status: 'failed' as const, resource: item.resource, reason: 'incomplete' as const}})));
            const entries = [];
            for (const [index, item] of requests.entries()) {
                const result = results[index]!;
                if (result.status === 'failed') return {...result, resource: item.resource};
                entries.push({resource: item.resource, results: result.results});
            }
            return {status: 'complete', entries} as const;
        }, () => ({recipient: capturePermissionRecipient(request.recipient), requests: request.requests.map(item => ({...item,
            resource: {...item.resource}, pairs: item.pairs.map(pair => ({...pair})),
            ...(item.localPolicy ? {localPolicy: {...item.localPolicy}} : {})}))}));
    } catch {

        // Connection/read failure is neither an empty selection nor evidence that
        // an upstream Deny is absent. No partial authority result escapes the batch.
        return {status: 'failed', resource: failureResource, reason: 'unavailable'};
    }
}

/**
 * Evaluate one supplied detailed request through the batch owner rather than a separate source lifetime.
 * Wrap its resource/pairs under the same recipient, then unwrap a complete first result or retain
 * the controlled failure reason. This fresh path returns internal winners, requiring appropriate
 * explanation projection before public output and no ordinary TTL authority reuse.
 */
export async function evaluatePermissions(request: PermissionEvaluationRequest): Promise<PermissionEvaluationResult> {
    const batch = await evaluatePermissionBatch({recipient: request.recipient, requests: [request]});
    if (batch.status === 'failed') return {status: 'failed', reason: batch.reason};
    return {status: 'complete', results: batch.entries[0]!.results};
}

/**
 * Evaluate current detailed authority for a supplied request on the caller's existing manager.
 * Capture/validate identity and pairs, then load complete compiled-derived facts through the fresh
 * dispatcher without opening another transaction. Independent evaluation retains complete actual Event
 * evidence and excludes its contribution for all pairs or only the supplied subset. This supports
 * independent association consent and local Delete alongside ordinary child Read on the same snapshot.
 */
export async function evaluatePermissionsOnManager(manager: EntityManager, request: Omit<PermissionEvaluationRequest, 'localPolicy'>,
    independent: boolean | readonly PermissionPair[] = false): Promise<PermissionEvaluationResult> {
    const captured = {resource: normalizePermissionResource(request.resource), context: request.context,
        recipient: capturePermissionRecipient(request.recipient), pairs: request.pairs.map(pair => ({...pair}))};
    assertPermissionPairs(captured.resource.resourceType, captured.pairs);
    const localPairs = independent === true ? captured.pairs : independent === false ? [] : independent.map(pair => ({...pair}));
    assertPermissionPairs(captured.resource.resourceType, localPairs);
    if (localPairs.some(pair => !captured.pairs.some(requested => samePermissionPair(pair, requested)))) {
        throw new TypeError('Independent evaluation requires requested permission pairs');
    }
    const ordinaryPairs = localPairs.length
        ? captured.pairs.filter(pair => !localPairs.some(local => samePermissionPair(local, pair))) : captured.pairs;
    return dispatchPermissionRead({kind: 'detailed', load: async () => {
        const [load] = await loadCompiledPermissionSources([captured], captured.recipient, manager, false);
        if (!load) return {status: 'failed' as const, reason: 'incomplete' as const};
        const complete = evaluatePermissionFacts({...captured, pairs: ordinaryPairs}, load);
        if (!localPairs.length || complete.status !== 'complete' || load.status !== 'complete') return complete;

        // Ordinary validation still checks the complete Event. Resolve the independent pairs only against local input.
        const local = evaluatePermissionFacts({...captured, pairs: localPairs}, {status: 'complete', facts: {...load.facts, eventSource: null}});
        if (local.status !== 'complete' || independent === true) return local;
        return {status: 'complete' as const,
            results: captured.pairs.map(pair => local.results.find(result => samePermissionPair(result, pair))
                ?? complete.results.find(result => samePermissionPair(result, pair))!)};
    }});
}

/**
 * Read the actual source packages for a before/proposed assessment on its existing held manager.
 * Keep the caller's exact Profile spelling for DBAL and capture the selected typed resource scope before loading.
 * The caller evaluates alternatives against these same packages. No ordinary mask, new snapshot or authority is created.
 */
export async function readPermissionAssessmentSourcesOnManager(manager: EntityManager,
    references: readonly PermissionResourceReference[], profileId: string): Promise<readonly PermissionCompiledSourceStorage[]> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Permission source reads require a snapshot transaction');
    const captured = references.map(reference => Object.freeze(normalizePermissionResource(reference)));

    // The held assessment can reuse these current source rows for every modeled alternative without an ordinary cache lease.
    return dispatchPermissionRead({kind: 'detailed',
        load: () => readCompiledPermissionSources(manager, captured, profileId, PERMISSION_MAX_COMPILED_BYTES)});
}

/**
 * Authorize the supplied selection(s) over one explicit candidate scope through the fresh dispatcher.
 * The normal query loader owns detached masks, candidate construction and snapshot admission;
 * the action sees only its authorized relation on that manager. Return a controlled relation
 * failure rather than an empty collection when source evidence is unavailable.
 */
export async function withPermissionQuery<T>(input: PermissionQuerySelection | readonly PermissionQuerySelection[],
    scope: PermissionQueryScope,
    action: PermissionQueryAction<T>): Promise<PermissionQueryResult<T>> {
    return dispatchPermissionRead({kind: 'query', load: () => loadPermissionQuery(input, scope, action)});
}

/**
 * Compose supplied relational selections over a source owner's already held transaction snapshot.
 * Reject an inactive manager before capture, then detach masks/candidate syntax and use the same
 * fresh dispatcher/semantic query owner. This entry opens no second transaction and does not
 * authenticate an actor; its caller owns those prerequisites before the authorized action runs.
 */
export async function withPermissionQueryOnManager<T>(manager: EntityManager,
    input: PermissionQuerySelection | readonly PermissionQuerySelection[], scope: PermissionQueryScope,
    action: PermissionQueryAction<T>): Promise<PermissionQueryResult<T>> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Permission query requires an active source snapshot');
    const {selections, candidates} = capturePermissionQuery(input, scope);
    return dispatchPermissionRead({kind: 'query', load: () => authorizePermissionQuery(manager, selections, candidates, action)});
}

/**
 * Prepare independent authorized relation variants from one captured candidate snapshot.
 * Require the caller's active manager, then detach each variant's recipient/pairs and the shared scope
 * before fresh authorization. The query owner validates complete evidence once per Profile, while each
 * resulting builder keeps its own required mask. Unlike composed selections these variants are not
 * conjoined; the caller consumes all private builders on this same manager and owns output projection.
 */
export async function withPermissionQueryVariantsOnManager<T>(manager: EntityManager,
    input: readonly PermissionQuerySelection[], scope: PermissionQueryScope,
    action: PermissionQueryVariantsAction<T>): Promise<PermissionQueryResult<T>> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Permission query requires an active source snapshot');

    // One synchronous capture prevents later mutation from changing either a variant or its candidate scope.
    const {selections, candidates} = capturePermissionQuery(input, scope);
    return dispatchPermissionRead({kind: 'query', load: () => authorizePermissionQueryVariants(manager, selections, candidates, action)});
}

/**
 * Validate and detach composed recipients/required-pair masks for one known root candidate kind.
 * Require at least one selection and nonempty applicable pairs on the same host, then copy exact
 * recipient/pair/context values and build the scope's candidate query. Structural errors throw
 * before source work waits; the scope owner still supplies actual relationship/business admission.
 */
function capturePermissionQuery(input: PermissionQuerySelection | readonly PermissionQuerySelection[], scope: PermissionQueryScope) {
    const requested: readonly PermissionQuerySelection[] = Array.isArray(input) ? input : [input as PermissionQuerySelection];
    if (!requested.length) throw new TypeError('Permission query requires at least one selection');
    const type = requested[0]!.resourceType;

    // Every composed recipient and pair set shares one explicit root candidate scope.
    for (const selection of requested) {
        assertPermissionRecipient(selection.recipient);
        assertPermissionPairs(selection.resourceType, selection.requiredPairs);
        if (!selection.requiredPairs.length || selection.resourceType !== type) throw new TypeError('Permission query selections require pairs on one root kind');
        if (selection.match !== undefined && selection.match !== 'all' && selection.match !== 'any') {
            throw new TypeError('Unknown permission query match');
        }
    }
    const selections = requested.map(selection => ({resourceType: selection.resourceType, context: selection.context,
        match: selection.match,
        recipient: capturePermissionRecipient(selection.recipient),
        requiredPairs: selection.requiredPairs.map(pair => ({capability: pair.capability, responsibility: pair.responsibility}))}));
    return {selections, candidates: createPermissionQuery(type, scope)};
}

/**
 * Run one relational read through normal snapshot admission with captured selection/candidate syntax.
 * Reserve admission before copying a large selection or invoking the scope callback. The query
 * owner performs complete source validation before action execution. Admission/driver/disconnection
 * failures become unavailable, while other programming/scope errors propagate rather than being
 * misreported as an empty authorized relation.
 */
async function loadPermissionQuery<T>(input: PermissionQuerySelection | readonly PermissionQuerySelection[], scope: PermissionQueryScope,
    action: PermissionQueryAction<T>): Promise<PermissionQueryResult<T>> {
    return withPermissionReadSnapshot((manager, {selections, candidates}) =>
        authorizePermissionQuery(manager, selections, candidates, action), () => {

        // Admission reserves capacity before copying large selections or invoking the scope callback.
        return capturePermissionQuery(input, scope);
    }).catch(error => {

        // Infrastructure/admission failure is not an empty authorized relation; programming failures stay visible.
        if (error instanceof PermissionReadAdmissionError || error && typeof error === 'object'
            && ('driverError' in error || error.name === 'CannotExecuteNotConnectedError')) {
            return {status: 'failed', reason: 'unavailable'} as const;
        }
        throw error;
    });
}
