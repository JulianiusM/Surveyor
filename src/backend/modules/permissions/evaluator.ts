/** Own the single permission read dispatcher, selecting ordinary mask reuse or fresh detailed and relational evaluation. */

import type {
    PermissionQueryAction, PermissionBatchEvaluationRequest, PermissionBatchEvaluationResult,
    PermissionEvaluationRequest, PermissionEvaluationResult, PermissionPair, PermissionQuerySelection,
    PermissionResourceType, PermissionQueryResult, PermissionQueryScope, PermissionFreshRead,
    PermissionPreparedRead, PermissionPreparedBatch, PermissionCheckResult, PermissionPreparedCheck,
    PermissionPreparedRequest, PermissionPreparedResult, PermissionSelectionMask, PermissionCompiledSourceStorage,
    PermissionPolicyCache, PermissionPolicyCacheStats,
} from '../../../types/PermissionTypes';

import type {EntityManager, ObjectLiteral, SelectQueryBuilder} from 'typeorm';

import {PermissionReadAdmissionError} from '../database/services/PermissionReadAdmissionError';
import {reservePermissionReadBatch} from '../database/services/PermissionReadSnapshotService';
import {withPermissionReadSnapshot} from '../database/services/PermissionReadSnapshotService';
import {evaluatePermissionFacts, evaluatePermissionFactsBatch} from './evaluation';
import {assertPermissionPairs, assertPermissionRecipient, capturePermissionRecipient} from './resolution';
import {isIncompletePermissionSource, loadCompiledPermissionSources} from './sources';

import settings from '../settings';
import {normalizePermissionResource} from '../database/services/PermissionStorageService';
import {readCompiledPermissionSources} from '../database/services/PermissionSourceService';
import {sameUuid, createHourlyJob} from '../lib/util';
import {createPermissionPolicyCache, readPermissionCache} from './cache';
import {authorizePermissionQuery} from './query';
import {createPermissionQuery} from '../database/services/PermissionQueryService';
import {
    PERMISSION_MAX_COMPILED_BYTES, PERMISSION_RUNTIME_CATALOGUE_KEY, prepareCompiledPermissionMask,
    preparePermissionSelection, preparedSelectionAllows,
} from './compilation';
import {PermissionCompiledFrameError} from './PermissionCompiledFrameError';

let ordinaryPolicyCache: PermissionPolicyCache<PermissionPreparedRequest, PermissionPreparedResult> | undefined;

/** One mask preparation owner is shared by point, batch, fresh and zero-queue reads. */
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

/** Load one coherent compiled package and finish its read transaction before a cache can retain the mask. */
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

/** Isolate only classified invalid evidence using point reads on the same snapshot, never an infrastructure retry. */
async function loadPreparedBatchOnManager(manager: EntityManager,
    requests: readonly PermissionPreparedRequest[]): Promise<PermissionPreparedResult[]> {

    // Read the complete selected package once on this held snapshot before resolving individual requested masks.
    try {
        const sources = await readCompiledPermissionSources(manager, requests.map(request => request.resource),
            requests[0]!.recipient.profileId, PERMISSION_MAX_COMPILED_BYTES);
        if (sources.length !== requests.length) return requests.map(() => ({status: 'failed', reason: 'incomplete'}));
        return requests.map((request, index) => prepareLoadedPolicy(request, sources[index]));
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

/** Resolve cache loads only after commit; a failed transaction publishes no partial complete masks. */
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

/** Group only captured ordinary misses; the source service owns all capacity, deadlines and snapshots. */
function createPreparedPolicyLoader() {

    // Zero means no formation buffer: retain the existing immediate point loader,
    // including its free-slot/saturation behavior and the same RAM coalescing.
    if (settings.value.permissionReadQueueLimit === 0) return loadPreparedPolicy;
    const maxMembers = settings.value.permissionReadBatchSize;
    const forming = new Map<string, PermissionPreparedBatch>();

    /** Close before admission. An older scheduled closure cannot remove a younger group with the same identity. */
    function close(key: string, batch: PermissionPreparedBatch): void {
        if (batch.closed) return;
        batch.closed = true;
        if (forming.get(key) === batch) forming.delete(key);
        void finishPreparedBatch(batch);
    }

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

/** Keep one lazy process cache; configuration changes use the documented process restart. */
function policyCache(): PermissionPolicyCache<PermissionPreparedRequest, PermissionPreparedResult> {
    if (!ordinaryPolicyCache) {
        const limits = settings.value;
        const preparedOverheadBytes = limits.permissionPolicyCachePreparedOverheadBytes;
        ordinaryPolicyCache = createPermissionPolicyCache({load: createPreparedPolicyLoader(), settings: limits,
            isCacheable: result => result.status === 'complete',

            // Both independently trimmed vectors and all retained scalar strings contribute to RAM retention.
            // The generic cache separately counts its key and entry bookkeeping; this remains an estimate.
            sizeOf: result => result.status === 'complete' ? preparedOverheadBytes
                + (result.policy.allowed.length + result.policy.explicitDeny.length) * Float64Array.BYTES_PER_ELEMENT
                + Buffer.byteLength(result.policy.resource.resourceType) + Buffer.byteLength(result.policy.resource.resourceId)
                + Buffer.byteLength(result.policy.recipient.accountKind) + Buffer.byteLength(result.policy.recipient.profileId ?? '')
                + Buffer.byteLength(result.policy.layout) : 0});
    }
    return ordinaryPolicyCache;
}

/** Release retained RAM for an explicitly cold diagnostic; pending reads settle normally. */
export function closePermissionPolicyCache(): void {
    ordinaryPolicyCache?.close();
    ordinaryPolicyCache = undefined;
}

/** The shared job owns scheduling; maintenance never creates a cache, loads sources or recalculates a mask. */
export const startPermissionPolicyCacheCleanupJob = createHourlyJob(
    () => ordinaryPolicyCache?.purgeExpired(),
    error => console.error('[permission-policy-cache] Cleanup failed:', error),
    () => settings.value.permissionPolicyCacheCleanupIntervalMs);

/** Observe owned RAM bookkeeping without creating a cache, touching expiry or calling the source service. */
export function getPermissionPolicyCacheStats(): PermissionPolicyCacheStats | undefined {
    const snapshot = ordinaryPolicyCache?.stats();
    return snapshot ? Object.freeze(snapshot) : undefined;
}

/** Detach and validate the complete prepared-getter scope once before any asynchronous work. */
function capturePreparedRequest(request: PermissionPreparedRequest): PermissionPreparedRequest {
    return Object.freeze({resource: Object.freeze(normalizePermissionResource({
        resourceType: request.resource.resourceType, resourceId: request.resource.resourceId})),
        recipient: capturePermissionRecipient(request.recipient), context: request.context});
}

function dispatchPermissionRead(read: PermissionPreparedRead): Promise<PermissionPreparedResult>;
function dispatchPermissionRead<Value>(read: PermissionFreshRead<Value>): Promise<Value>;

/** Own every operational permission read's reuse/freshness decision before crossing the same cache boundary.
 * Fresh loaders retain their distinct result/provenance contracts and execute capture synchronously.
 * Neither the cache nor persistence readers re-enter this dispatcher. */
async function dispatchPermissionRead<Value>(read: PermissionPreparedRead | PermissionFreshRead<Value>): Promise<PermissionPreparedResult | Value> {

    // Detailed and relational consumers never borrow a prepared boolean or another read's snapshot.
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

/** Prepare every supported bit once for an admitted actor/resource. Only ordinary single-resource reads reuse TTL.
 * Inputs are captured synchronously; this API never borrows an ambient manager or grants Profile control. */
export async function getPreparedPermissions(request: PermissionPreparedRequest): Promise<PermissionPreparedResult> {
    return dispatchPermissionRead({kind: 'prepared', request: capturePreparedRequest(request), inspection: Object.hasOwn(request, 'localPolicy')});
}

/** Cheap ordinary checks consume the full prepared mask; detailed winner/inspection APIs remain fresh below. */
export async function checkPermissions(request: Omit<PermissionEvaluationRequest, 'localPolicy'>): Promise<PermissionCheckResult> {
    const inspection = Object.hasOwn(request, 'localPolicy');
    const captured = capturePreparedRequest(request);
    const selection = preparePermissionSelection(captured.resource.resourceType, request.pairs);

    // Structural callers can carry an inspection field despite Omit; retain the declared fresh boundary.
    return checkCapturedSelection(captured, selection, inspection);
}

/** Apply one validated mask through the same ordinary cache and fresh-context boundaries for every checker. */
async function checkCapturedSelection(captured: PermissionPreparedRequest, selection: PermissionSelectionMask,
    inspection: boolean): Promise<PermissionCheckResult> {
    if (captured.resource.resourceType !== selection.resourceType) throw new RangeError('Mismatched permission selection host');
    const prepared = await dispatchPermissionRead({kind: 'prepared', request: captured, inspection});
    if (prepared.status === 'failed') return prepared;
    return {status: 'complete', allowed: preparedSelectionAllows(prepared.policy, selection)};
}

/** Prepare a fixed operation requirement once, without attaching policy data to requests or repeating mask parsing.
 * The closure retains only immutable static bits. Every invocation captures its own actor/resource/context. */
export function createPermissionCheck(resourceType: PermissionResourceType, pairs: readonly PermissionPair[]): PermissionPreparedCheck {
    const selection = preparePermissionSelection(resourceType, pairs);
    return async function checkPreparedRequest(request): Promise<PermissionCheckResult> {

        // Static requirements never borrow later mutations to the caller's original pair array.
        return checkCapturedSelection(capturePreparedRequest(request), selection, Object.hasOwn(request, 'localPolicy'));
    };
}

/** Evaluate one admitted recipient's batch in one fresh consistent read snapshot.
 * No authority cache crosses writes; the source owner reads discovered Event inputs on this manager too.
 * This dormant normalized consumer does not replace live mask-based routes before the later cutover. */
export async function evaluatePermissionBatch(request: PermissionBatchEvaluationRequest): Promise<PermissionBatchEvaluationResult> {
    assertPermissionRecipient(request.recipient);
    for (const item of request.requests) assertPermissionPairs(item.resource.resourceType, item.pairs);
    return dispatchPermissionRead({kind: 'detailed', load: () => loadDetailedPermissions(request)});
}

/** Execute one detailed batch's normal admitted getter; only the evaluator dispatcher calls this loader. */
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

/** Single-resource admission uses the batch owner so source lifetime and failure semantics cannot drift. */
export async function evaluatePermissions(request: PermissionEvaluationRequest): Promise<PermissionEvaluationResult> {
    const batch = await evaluatePermissionBatch({recipient: request.recipient, requests: [request]});
    if (batch.status === 'failed') return {status: 'failed', reason: batch.reason};
    return {status: 'complete', results: batch.entries[0]!.results};
}

/** Resolve command/inspection authority on the caller's existing manager through the same fresh dispatcher.
 * Independent association consent validates the complete Event source before excluding its contribution. */
export async function evaluatePermissionsOnManager(manager: EntityManager, request: Omit<PermissionEvaluationRequest, 'localPolicy'>,
    independent = false): Promise<PermissionEvaluationResult> {
    const captured = {resource: normalizePermissionResource(request.resource), context: request.context,
        recipient: capturePermissionRecipient(request.recipient), pairs: request.pairs.map(pair => ({...pair}))};
    assertPermissionPairs(captured.resource.resourceType, captured.pairs);
    return dispatchPermissionRead({kind: 'detailed', load: async () => {
        const [load] = await loadCompiledPermissionSources([captured], captured.recipient, manager, false);
        if (!load) return {status: 'failed' as const, reason: 'incomplete' as const};
        const complete = evaluatePermissionFacts(captured, load);
        if (!independent || complete.status !== 'complete' || load.status !== 'complete') return complete;

        // This intentionally excludes upstream authority, never an upstream lookup error or malformed source.
        return evaluatePermissionFacts(captured, {status: 'complete', facts: {...load.facts, eventSource: null}});
    }});
}

/** Admit one explicit relational candidate scope through the same dispatcher as point and detailed reads.
 * The internal query feature owns SQL semantics; this entry owns input capture, freshness and read admission. */
export async function withPermissionQuery<T>(input: PermissionQuerySelection | readonly PermissionQuerySelection[],
    scope: PermissionQueryScope,
    action: PermissionQueryAction<T>): Promise<PermissionQueryResult<T>> {
    return dispatchPermissionRead({kind: 'query', load: () => loadPermissionQuery(input, scope, action)});
}

/** Compose relational authorization on a source owner's held snapshot through the same fresh dispatcher.
 * This internal entry does not admit an actor or open another transaction; its caller owns those prerequisites. */
export async function withPermissionQueryOnManager<T>(manager: EntityManager,
    input: PermissionQuerySelection | readonly PermissionQuerySelection[], scope: PermissionQueryScope,
    action: PermissionQueryAction<T>): Promise<PermissionQueryResult<T>> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Permission query requires an active source snapshot');
    const {selections, candidates} = capturePermissionQuery(input, scope);
    return dispatchPermissionRead({kind: 'query', load: () => authorizePermissionQuery(manager, selections, candidates, action)});
}

/** Validate and detach every composed mask and candidate binding before any admitted source work can wait. */
function capturePermissionQuery(input: PermissionQuerySelection | readonly PermissionQuerySelection[], scope: PermissionQueryScope) {
    const requested: readonly PermissionQuerySelection[] = Array.isArray(input) ? input : [input as PermissionQuerySelection];
    if (!requested.length) throw new TypeError('Permission query requires at least one selection');
    const type = requested[0]!.resourceType;

    // Every composed recipient and pair set shares one explicit root candidate scope.
    for (const selection of requested) {
        assertPermissionRecipient(selection.recipient);
        assertPermissionPairs(selection.resourceType, selection.requiredPairs);
        if (!selection.requiredPairs.length || selection.resourceType !== type) throw new TypeError('Permission query selections require pairs on one root kind');
    }
    const selections = requested.map(selection => ({resourceType: selection.resourceType, context: selection.context,
        recipient: capturePermissionRecipient(selection.recipient),
        requiredPairs: selection.requiredPairs.map(pair => ({capability: pair.capability, responsibility: pair.responsibility}))}));
    return {selections, candidates: createPermissionQuery(type, scope)};
}

/** Capture relational syntax and all recipient masks before the normal snapshot admission can yield. */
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
