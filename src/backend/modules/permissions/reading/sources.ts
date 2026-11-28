/**
 * Converts compiled persistence projections into immutable source facts for detailed permission evaluation.
 * The source DBAL supplies actual roots, current participation, recipient-selected direct Groups and
 * local/Event policy frames. This owner validates complete frames before projecting requested pairs,
 * shares validated Event inputs within one batch and optionally attaches local inspection values.
 * Physical/identity defects and infrastructure failures retain distinct controlled results, preserving
 * request order without canonical recompilation, fabricated SQL header identities or roster disclosure.
 */

import type {
    PermissionReadFailureReason,
    PermissionEventSourceFacts,
    PermissionEvaluationRequest,
    PermissionPair,
    PermissionPolicyTarget,
    PermissionRecipient,
    PermissionResourceReference,
    PermissionSourceDecision,
    PermissionSourceFacts,
    PermissionSourceLoad,
    PermissionFactsInput,
    PermissionCompiledInputStorage,
    PermissionCompiledSourceStorage
} from '../../../../types/server/PermissionTypes';
import type {EntityManager} from 'typeorm';

import {readCompiledPermissionSources} from '../../database/services/permissions/PermissionSourceService';
import {RootIdentityScopeError} from '../../database/errors';
import {ProfileReferenceScopeError} from '../../database/errors';
import {normalizePermissionResource} from '../../database/services/permissions/PermissionStorageService';
import {PermissionStorageScopeError} from '../../database/errors';
import {isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {assertPermissionPairs, capturePermissionRecipient, permissionAudiencePosition} from '../evaluation/resolution';
import {PERMISSION_AUDIENCES, PERMISSION_EXPLICIT_VALUES} from '../catalogue/values';
import {permissionPairIndex, PERMISSION_MAX_COMPILED_BYTES, validateCompiledPermissionInput} from '../evaluation/compilation';
import {PermissionCompiledFrameError} from '../errors';
import {permissionPairKey} from '../../../../common/lib/permissionIdentifiers';
import {readStoredPermissionPairs} from '../catalogue/catalogue';

/**
 * Recognize stored resource/Profile identity-scope defects that make permission evidence incomplete.
 * Only the dedicated storage, root and Profile scope errors qualify. Return false for infrastructure
 * failures so callers classify them as unavailable instead of isolating/retrying them as an ordinary
 * bad source; this predicate neither repairs evidence nor converts an error into an empty policy.
 */
export function isIncompletePermissionSource(error: unknown): boolean {
    return error instanceof PermissionStorageScopeError || error instanceof RootIdentityScopeError
        || error instanceof ProfileReferenceScopeError;
}

/**
 * Validate every retained projected policy and acceptance pair before interpreting source facts.
 * Check the optional owner UUID, fixed audience names, personal target/recipient identity, duplicate/
 * applicable pairs and explicit values, including currently inactive audiences. Invalid evidence throws;
 * the caller still owns actual source existence, current participation and full compiled-frame validation.
 */
function validateInput(input: PermissionFactsInput, recipient: PermissionRecipient): void {

    // Validate source identity/namespace before interpreting any audience eligibility or explicit decision.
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

/**
 * Construct frozen local source evidence from a validated persistence projection and current participation.
 * Validate supplied decisions, attach exact audience/personal/direct-Group provenance and optionally
 * include local policy inspection values. Freeze the evidence used across the batch, including nested
 * inspection cells and targets. Eligibility, inherited Event resolution and effective authority remain
 * with evaluators; SQL-selected direct Groups are not expanded into a disclosed membership roster.
 */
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

    // Ordinary evaluation needs complete explicit decisions without another editor projection.
    // The caller's explicit includeInspection flag opts into that additional local-policy view.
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

/** Validate a complete physical frame, then project requested facts through the ordinary source owner. */
export function materializeCompiledPermissionInput(input: PermissionCompiledInputStorage, participant: boolean,
    recipient: PermissionRecipient, selected: readonly PermissionPair[], includeInspection = false): PermissionSourceFacts {
    validateCompiledPermissionInput(input, recipient, participant);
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
    return sourceFacts(projected, participant, recipient, includeInspection);
}

/** Materialize an invocation-owned current/proposed package without reading, recompiling or persisting it. */
export function materializeCompiledPermissionPackage(source: PermissionCompiledSourceStorage, recipient: PermissionRecipient,
    pairs: readonly PermissionPair[]): PermissionSourceFacts {
    if (!source.input.exists || source.input.eventId !== null && !source.eventSource?.input.exists) {
        throw new Error('Incomplete permission source package');
    }
    const local = materializeCompiledPermissionInput(source.input, source.participant, recipient, pairs);
    if (!source.eventSource) return local;
    const event = materializeCompiledPermissionInput(source.eventSource.input, source.eventSource.participant, recipient, pairs);
    if (event.resource.resourceType !== 'event' || !sameUuid(event.resource.resourceId, source.input.eventId)) {
        throw new Error('Unrelated actual Event source');
    }
    return Object.freeze({...local, eventSource: Object.freeze({event: event as PermissionEventSourceFacts['event'],
        acceptedPairs: readStoredPermissionPairs(source.input.resource.resourceType, source.input.acceptedPairs)})});
}

/**
 * Load compiled sources for the ordered requests and one captured recipient on the supplied manager.
 * Let the DBAL deduplicate physical roots, union requested pairs across shared inputs, and validate each
 * complete frame before bounded provenance projection. Reassemble results in original order, isolating
 * defective local/Event inputs while classifying physical load failures for the entire batch. Optional
 * inspection adds values, never skips validation; canonical compilation and persistent repair do not run.
 */
export async function loadCompiledPermissionSources(requests: readonly Omit<PermissionEvaluationRequest, 'recipient'>[],
    recipient: PermissionRecipient, manager: EntityManager, includeInspection: boolean): Promise<readonly PermissionSourceLoad[]> {
    const admitted = capturePermissionRecipient(recipient);
    const references = requests.map(request => normalizePermissionResource(request.resource));
    let rows;

    // One physical batch failure cannot establish partial success or permission absence for any reference.
    try {
        rows = await readCompiledPermissionSources(manager, references, admitted.profileId, PERMISSION_MAX_COMPILED_BYTES);
    } catch (error) {
        const reason = isIncompletePermissionSource(error) ? 'incomplete' : 'unavailable';
        return references.map(resource => ({status: 'failed', resource, reason}));
    }

    // Union requested pairs by shared physical input while retaining the caller's original output order.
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

    // Success and failure are memoized separately so a shared defective Event is never silently reinterpreted.
    const factsByInput = new Map<PermissionCompiledInputStorage, PermissionSourceFacts>();
    const invalid = new Map<PermissionCompiledInputStorage, PermissionReadFailureReason>();

    /**
     * Validate one complete compiled input and memoize its immutable requested-pair facts for this batch.
     * Reuse prior success or prior failure by physical input identity, including a shared upstream Event.
     * Only after frame validation inspect the unioned requested bits and attach logical policy targets;
     * record frame defects as unavailable and other evidence defects as incomplete. No artificial numeric
     * header, Inherit row or source roster is synthesized to fit the detailed evaluator's fact contract.
     */
    function materialize(input: PermissionCompiledInputStorage, participant: boolean): PermissionSourceFacts {
        if (invalid.has(input)) throw new Error('Invalid shared compiled source');
        const previous = factsByInput.get(input);
        if (previous) return previous;
        try {
            const facts = materializeCompiledPermissionInput(input, participant, admitted,
                [...(selections.get(input)?.values() ?? [])], includeInspection);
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
