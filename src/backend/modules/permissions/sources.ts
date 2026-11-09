/** Materialize complete immutable permission source facts from compiled storage for detailed evaluation and explanations. */

import type {
    PermissionReadFailureReason, PermissionEventSourceFacts, PermissionEvaluationRequest, PermissionPair,
    PermissionPolicyTarget, PermissionRecipient, PermissionResourceReference, PermissionSourceDecision,
    PermissionSourceFacts, PermissionSourceLoad, PermissionFactsInput, PermissionCompiledInputStorage,
} from '../../../types/PermissionTypes';
import type {EntityManager} from 'typeorm';

import {readCompiledPermissionSources} from '../database/services/PermissionSourceService';
import {RootIdentityScopeError} from '../database/services/EntityLifecycleService';
import {ProfileReferenceScopeError} from '../database/services/UserService';
import {normalizePermissionResource} from '../database/services/PermissionStorageService';
import {PermissionStorageScopeError} from '../database/services/PermissionStorageScopeError';
import {isUuidIdentity, sameUuid, uuidKey} from '../lib/util';
import {assertPermissionPairs, capturePermissionRecipient, permissionAudiencePosition} from './resolution';
import {PERMISSION_AUDIENCES, PERMISSION_EXPLICIT_VALUES} from './values';
import {permissionPairIndex, PERMISSION_MAX_COMPILED_BYTES, validateCompiledPermissionInput} from './compilation';
import {PermissionCompiledFrameError} from './PermissionCompiledFrameError';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {readStoredPermissionPairs} from './catalogue';

/** Classify stored identity/control evidence defects consistently for ordinary isolation and detailed projection.
 * Infrastructure failures remain unavailable and must never trigger source-isolating retries. */
export function isIncompletePermissionSource(error: unknown): boolean {
    return error instanceof PermissionStorageScopeError || error instanceof RootIdentityScopeError
        || error instanceof ProfileReferenceScopeError;
}

/** Validate retained storage before interpreting it; malformed evidence must not become an ordinary empty policy. */
function validateInput(input: PermissionFactsInput, recipient: PermissionRecipient): void {
    const type = input.resource.resourceType;
    if (input.ownerProfileId !== null && !isUuidIdentity(input.ownerProfileId)) throw new Error('Invalid stored owner identity');
    const policies = [...input.audiences, ...(input.personal ? [input.personal] : [])];
    for (const policy of policies) {
        if (policy.target.kind === 'audience') {
            if (!PERMISSION_AUDIENCES.includes(policy.target.audience)) throw new Error('Invalid stored permission audience');
        } else if (recipient.profileId === null || !sameUuid(policy.target.profileId, recipient.profileId)) {
            throw new Error('Unrelated personal policy in permission sources');
        }
    }

    // Validate complete decision collections and optional pairs, including currently inactive audiences.
    for (const source of [...policies, ...input.groups]) {
        assertPermissionPairs(type, source.decisions);
        if (source.decisions.some(decision => !PERMISSION_EXPLICIT_VALUES.includes(decision.value))) {
            throw new Error('Invalid stored explicit permission value');
        }
    }
    assertPermissionPairs(type, input.acceptedPairs);
    assertPermissionPairs('event', input.acceptedPairs);
}

/** Validate a complete minimal persistence projection and create immutable internal source evidence.
 * Inspection remains an optional extra projection; omitting it never omits a decision's validation. */
function sourceFacts(input: PermissionFactsInput, participant: boolean, recipient: PermissionRecipient,
    includeInspection: boolean): PermissionSourceFacts {
    validateInput(input, recipient);
    const decisions: PermissionSourceDecision[] = [];
    const resource = Object.freeze({...input.resource});

    // Keep inactive audience rows for explicit local inspection; resolution alone decides their eligibility.
    for (const policy of input.audiences) {
        if (policy.target.kind !== 'audience') throw new Error('Invalid stored audience policy');
        const source = Object.freeze({origin: 'local' as const, resource,
            position: permissionAudiencePosition(policy.target.audience), policy: Object.freeze({...policy.target}), inheritance: 'none' as const});
        for (const decision of policy.decisions) decisions.push(Object.freeze({...decision, source}));
    }
    if (input.personal) {
        const source = Object.freeze({origin: 'local' as const, resource,
            position: 'personal' as const, policy: Object.freeze({...input.personal.target}), inheritance: 'none' as const});
        for (const decision of input.personal.decisions) decisions.push(Object.freeze({...decision, source}));
    }

    // Only direct groups already selected by the recipient-specific SQL read enter effective evidence.
    for (const group of input.groups) {
        const source = Object.freeze({origin: 'local' as const, resource, position: 'group' as const,
            policy: Object.freeze({kind: 'group' as const, groupId: group.id}), inheritance: 'none' as const});
        for (const decision of group.decisions) decisions.push(Object.freeze({...decision, source}));
    }

    // Ordinary evaluation needs the complete explicit decisions, not an additional
    // editor projection. Direct loader callers retain that projection by default.
    const localPolicies = includeInspection ? [
            ...PERMISSION_AUDIENCES.map(audience => ({policy: {kind: 'audience', audience} as PermissionPolicyTarget,
                decisions: input.audiences.find(policy => policy.target.kind === 'audience' && policy.target.audience === audience)?.decisions ?? []})),
            ...(recipient.profileId ? [{policy: {kind: 'personal', profileId: recipient.profileId} as PermissionPolicyTarget,
                decisions: input.personal?.decisions ?? []}] : []),
            ...input.groups.map(group => ({policy: {kind: 'group', groupId: group.id} as PermissionPolicyTarget, decisions: group.decisions})),
        ] : undefined;

    // Source facts are immutable throughout one batch. This allows a shared Event
    // to be validated/indexed once without trusting mutable caller-owned evidence.
    if (localPolicies) {
        for (const scope of localPolicies) {
            for (const cell of scope.decisions) Object.freeze(cell);
            Object.freeze(scope.policy);
            Object.freeze(scope.decisions);
            Object.freeze(scope);
        }
        Object.freeze(localPolicies);
    }
    return Object.freeze({resource, ownerProfileId: input.ownerProfileId, recipient, participant,
        directGroupIds: Object.freeze(input.groups.map(group => group.id)), personalHeaderExists: input.personal !== null,
        decisions: Object.freeze(decisions), ...(localPolicies ? {localPolicies} : {}), eventSource: null});
}

/** Load persisted words for detailed evaluation, projecting only requested cells after complete frame validation.
 * No artificial SQL header identity or Inherit row is made. */
export async function loadCompiledPermissionSources(requests: readonly Omit<PermissionEvaluationRequest, 'recipient'>[],
    recipient: PermissionRecipient, manager: EntityManager, includeInspection: boolean): Promise<readonly PermissionSourceLoad[]> {
    const admitted = capturePermissionRecipient(recipient);
    const references = requests.map(request => normalizePermissionResource(request.resource));
    let rows;
    try {
        rows = await readCompiledPermissionSources(manager, references, admitted.profileId, PERMISSION_MAX_COMPILED_BYTES);
    } catch (error) {
        const reason = isIncompletePermissionSource(error) ? 'incomplete' : 'unavailable';
        return references.map(resource => ({status: 'failed', resource, reason}));
    }
    const byResource = new Map(rows.map(row => [`${row.input.resource.resourceType}:${uuidKey(row.input.resource.resourceId)}`, row]));
    const selections = new Map<PermissionCompiledInputStorage, Map<string, PermissionPair>>();
    for (const [index, reference] of references.entries()) {

        // DBAL deduplicates physical reads. Repeated requests still contribute
        // all their pairs and keep their original result order below.
        const row = byResource.get(`${reference.resourceType}:${uuidKey(reference.resourceId)}`);
        if (!row) continue;
        for (const input of [row.input, row.eventSource?.input]) {
            if (!input) continue;
            let pairs = selections.get(input);
            if (!pairs) selections.set(input, pairs = new Map());
            for (const pair of requests[index]!.pairs) pairs.set(permissionPairKey(pair.capability, pair.responsibility), pair);
        }
    }
    const factsByInput = new Map<PermissionCompiledInputStorage, PermissionSourceFacts>();
    const invalid = new Map<PermissionCompiledInputStorage, PermissionReadFailureReason>();

    /** Validate every frame once, then share immutable requested-pair evidence for an Event reused in this batch. */
    function materialize(input: PermissionCompiledInputStorage, participant: boolean): PermissionSourceFacts {
        if (invalid.has(input)) throw new Error('Invalid shared compiled source');
        const previous = factsByInput.get(input);
        if (previous) return previous;
        try {
            validateCompiledPermissionInput(input, admitted, participant);
            const selected = [...(selections.get(input)?.values() ?? [])];
            const policies = input.policies.map(policy => {

                // Full-frame validation precedes this bounded requested-cell provenance projection.
                const decisions = selected.flatMap(pair => {
                    const index = permissionPairIndex(pair);
                    const word = Math.floor(index / 32);
                    const bit = 1 << (index % 32);
                    const allow = ((policy.compiled.allow[word] ?? 0) & bit) !== 0;
                    const deny = ((policy.compiled.deny[word] ?? 0) & bit) !== 0;
                    return allow || deny ? [{...pair, value: allow ? 'allow' as const : 'deny' as const}] : [];
                });
                return {target: policy.target, decisions};
            });

            // No numeric parent ID is synthesized: sourceFacts consumes logical policy identity only.
            const projected: PermissionFactsInput = {resource: input.resource, exists: input.exists,
                ownerProfileId: input.ownerProfileId, eventId: input.eventId,
                acceptedPairs: readStoredPermissionPairs(input.resource.resourceType, input.acceptedPairs),
                personal: policies.find(policy => policy.target.kind === 'personal') as PermissionFactsInput['personal'] ?? null,
                audiences: policies.filter(policy => policy.target.kind === 'audience') as PermissionFactsInput['audiences'],
                groups: policies.flatMap(policy => policy.target.kind === 'group'
                    ? [{id: policy.target.groupId, decisions: policy.decisions}] : [])};
            const facts = sourceFacts(projected, participant, admitted, includeInspection);
            factsByInput.set(input, facts);
            return facts;
        } catch (error) {
            invalid.set(input, error instanceof PermissionCompiledFrameError ? 'unavailable' : 'incomplete');
            throw error;
        }
    }
    return references.map(resource => {

        // Reassemble original request order from shared physical inputs, with independent failure scope.
        const row = byResource.get(`${resource.resourceType}:${uuidKey(resource.resourceId)}`);
        if (!row?.input.exists || row.input.eventId !== null && !row.eventSource?.input?.exists) {
            return {status: 'failed', resource, reason: 'incomplete'};
        }
        try {
            const local = materialize(row.input, row.participant);
            if (!row.eventSource) return {status: 'complete', facts: local};
            const event = materialize(row.eventSource.input, row.eventSource.participant);
            if (event.resource.resourceType !== 'event' || !sameUuid(event.resource.resourceId, row.input.eventId)
                || event.eventSource !== null) throw new Error('Unrelated actual Event source');
            return {status: 'complete', facts: Object.freeze({...local, eventSource: Object.freeze({
                event: event as PermissionEventSourceFacts['event'],
                acceptedPairs: readStoredPermissionPairs(row.input.resource.resourceType, row.input.acceptedPairs),
            })})};
        } catch {
            return {status: 'failed', resource, reason: invalid.get(row.input)
                ?? (row.eventSource && invalid.get(row.eventSource.input)) ?? 'incomplete'};
        }
    });
}
