import type {
    PermissionBatchEvaluationRequest, PermissionBatchEvaluationResult, PermissionEvaluationRequest,
    PermissionEvaluationResult, PermissionPair, PermissionResourceType,
} from '../../../types/PermissionPolicyTypes';
import {withPermissionReadSnapshot} from '../database/services/PermissionSourceService';
import {evaluatePermissionFactsBatch} from './evaluation';
import {assertPermissionPairs, assertPermissionRecipient, capturePermissionRecipient} from './resolution';
import {loadCompiledPermissionSources} from './sources';
import type {PermissionCheckResult, PermissionPreparedCheck, PermissionPreparedRequest, PermissionPreparedResult,
    PermissionSelectionMask} from '../../../types/PermissionCompiledTypes';
import type {PermissionPolicyCache, PermissionPolicyCacheStats} from '../../../types/PermissionCacheTypes';
import settings from '../settings';
import {normalizePermissionResource, PermissionStorageScopeError} from '../database/services/PermissionStorageService';
import {readCompiledPermissionSources} from '../database/services/PermissionSourceService';
import {RootIdentityScopeError} from '../database/services/EntityLifecycleService';
import {ProfileReferenceScopeError} from '../database/services/UserService';
import {sameUuid} from '../lib/util';
import {createPermissionPolicyCache} from './cache';
import {PERMISSION_COMPILED_LAYOUT, PermissionCompiledFrameError, prepareCompiledPermissionMask,
    preparePermissionSelection, preparedSelectionAllows} from './compilation';

let ordinaryPolicyCache: PermissionPolicyCache<PermissionPreparedRequest, PermissionPreparedResult> | undefined;
let cacheConfiguration = '';

/** Load one coherent compiled package and finish its read transaction before a cache can retain the mask. */
async function loadPreparedPolicy(request: PermissionPreparedRequest): Promise<PermissionPreparedResult> {
    try {
        return await withPermissionReadSnapshot(async manager => {
            let sources;
            try {
                sources = await readCompiledPermissionSources(manager, [request.resource], request.recipient.profileId);
            } catch (error) {
                return {status: 'failed', reason: error instanceof PermissionStorageScopeError || error instanceof RootIdentityScopeError
                    || error instanceof ProfileReferenceScopeError ? 'incomplete' : 'unavailable'} as const;
            }
            try {
                if (sources.length !== 1 || sources[0]!.input.resource.resourceType !== request.resource.resourceType
                    || !sameUuid(sources[0]!.input.resource.resourceId, request.resource.resourceId)) {
                    return {status: 'failed', reason: 'incomplete'} as const;
                }
                const policy = prepareCompiledPermissionMask(sources[0]!, request.recipient);
                return Object.freeze({status: 'complete', policy} as const);
            } catch (error) {
                // Invalid source identity remains incomplete; invalid/missing compiled evidence is unavailable.
                return {status: 'failed', reason: error instanceof PermissionCompiledFrameError ? 'unavailable' : 'incomplete'} as const;
            }
        });
    } catch {
        return {status: 'failed', reason: 'unavailable'};
    }
}

/** Create one lazy process cache from the settings owner; configuration reload closes only old RAM retention. */
function policyCache(): PermissionPolicyCache<PermissionPreparedRequest, PermissionPreparedResult> {
    const limits = settings.value;
    const configuration = [limits.permissionPolicyCacheTtlMs, limits.permissionPolicyCacheCleanupIntervalMs,
        limits.permissionPolicyCacheMaxEntries, limits.permissionPolicyCacheMaxBytes, limits.permissionPolicyCacheMaxPendingLoads].join(':');
    if (!ordinaryPolicyCache || configuration !== cacheConfiguration) {
        ordinaryPolicyCache?.close();
        ordinaryPolicyCache = createPermissionPolicyCache({load: loadPreparedPolicy, settings: limits,
            isCacheable: result => result.status === 'complete',
            sizeOf: result => result.status === 'complete' ? 256 + result.policy.allowed.length * 8
                + Buffer.byteLength(result.policy.resource.resourceId) + Buffer.byteLength(result.policy.recipient.profileId ?? '') : 0});
        cacheConfiguration = configuration;
    }
    return ordinaryPolicyCache;
}

/** Release the owned timer/RAM on shutdown or an explicitly cold diagnostic; pending reads settle normally. */
export function closePermissionPolicyCache(): void {
    ordinaryPolicyCache?.close();
    ordinaryPolicyCache = undefined;
    cacheConfiguration = '';
}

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

/** Share only already-captured input between prepared getters and cheap checks; privileged reads remain fresh. */
async function capturedPreparedPermissions(captured: PermissionPreparedRequest, inspection: boolean): Promise<PermissionPreparedResult> {
    // A read context cannot turn an ordinary cached boolean into current command/secret/disclosure authority.
    if (captured.context !== 'ordinary' || inspection) return loadPreparedPolicy(captured);
    // Resource input was normalized above. Retain the actor's exact captured spelling:
    // retained physical collations can expose different malformed raw FK candidates for a case variant.
    const key = JSON.stringify([PERMISSION_COMPILED_LAYOUT, captured.resource.resourceType, captured.resource.resourceId,
        captured.recipient.accountKind, captured.recipient.profileId, captured.context]);
    let cache;
    try {
        cache = policyCache();
    } catch {
        // Cache setup is bookkeeping; the normal source getter remains available if it cannot be installed.
        return loadPreparedPolicy(captured);
    }
    try {
        return await cache.get(key, captured);
    } catch {
        return {status: 'failed', reason: 'unavailable'};
    }
}

/** Prepare every supported bit once for an admitted actor/resource. Only ordinary single-resource reads reuse TTL.
 * Inputs are captured synchronously; this API never borrows an ambient manager or grants Profile control. */
export async function getPreparedPermissions(request: PermissionPreparedRequest): Promise<PermissionPreparedResult> {
    return capturedPreparedPermissions(capturePreparedRequest(request), Object.hasOwn(request, 'localPolicy'));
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
    const prepared = await capturedPreparedPermissions(captured, inspection);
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
 * This dormant P3 consumer does not replace live mask-based routes before the later cutover. */
export async function evaluatePermissionBatch(request: PermissionBatchEvaluationRequest): Promise<PermissionBatchEvaluationResult> {
    assertPermissionRecipient(request.recipient);
    for (const item of request.requests) assertPermissionPairs(item.resource.resourceType, item.pairs);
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
