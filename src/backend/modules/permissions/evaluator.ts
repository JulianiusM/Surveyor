import type {
    PermissionBatchEvaluationRequest, PermissionBatchEvaluationResult, PermissionEvaluationRequest,
    PermissionEvaluationResult,
} from '../../../types/PermissionPolicyTypes';
import {withPermissionReadSnapshot} from '../database/services/PermissionSourceService';
import {evaluatePermissionFacts} from './evaluation';
import {assertPermissionPairs, assertPermissionRecipient} from './resolution';
import {loadPermissionSources} from './sources';

/** Evaluate one admitted recipient's batch in one fresh consistent read snapshot.
 * No authority cache crosses writes; the source owner reads discovered Event inputs on this manager too.
 * This dormant P3 consumer does not replace live mask-based routes before the later cutover. */
export async function evaluatePermissionBatch(request: PermissionBatchEvaluationRequest): Promise<PermissionBatchEvaluationResult> {
    assertPermissionRecipient(request.recipient);
    for (const item of request.requests) assertPermissionPairs(item.resource.resourceType, item.pairs);
    if (!request.requests.length) return {status: 'complete', entries: []};
    // The admitted identity and requested scalar scopes belong to this invocation,
    // not to later mutations of the caller's otherwise readonly input objects.
    const recipient = {...request.recipient};
    const requests = request.requests.map(item => ({...item, resource: {...item.resource}, pairs: item.pairs.map(pair => ({...pair})),
        ...(item.localPolicy ? {localPolicy: {...item.localPolicy}} : {})}));
    try {
        return await withPermissionReadSnapshot(async manager => {
            // Load all local and discovered Event facts together, rather than
            // reopening a source read for each resource or using stale request state.
            const loads = await loadPermissionSources(requests.map(item => item.resource), recipient, manager);
            const entries = [];
            for (const [index, item] of requests.entries()) {
                const load = loads[index];
                if (!load) return {status: 'failed', resource: item.resource, reason: 'incomplete'} as const;
                const result = evaluatePermissionFacts({...item, recipient}, load);
                if (result.status === 'failed') return {...result, resource: item.resource};
                entries.push({resource: item.resource, results: result.results});
            }
            return {status: 'complete', entries} as const;
        });
    } catch {
        // Connection/read failure is neither an empty selection nor evidence that
        // an upstream Deny is absent. No partial authority result escapes the batch.
        return {status: 'failed', resource: requests[0]!.resource, reason: 'unavailable'};
    }
}

/** Single-resource admission uses the batch owner so source lifetime and failure semantics cannot drift. */
export async function evaluatePermissions(request: PermissionEvaluationRequest): Promise<PermissionEvaluationResult> {
    const batch = await evaluatePermissionBatch({recipient: request.recipient, requests: [request]});
    if (batch.status === 'failed') return {status: 'failed', reason: batch.reason};
    return {status: 'complete', results: batch.entries[0]!.results};
}
