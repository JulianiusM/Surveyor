import type {EntityManager} from 'typeorm';
import type {
    PermissionPolicyTarget,
    PermissionRecipient,
    PermissionResourceReference,
    PermissionSourceDecision,
    PermissionSourceFacts,
    PermissionSourceLoad,
} from '../../../types/PermissionPolicyTypes';
import type {PermissionInputStorage} from '../../../types/PermissionStorageTypes';
import {readPermissionSources} from '../database/services/PermissionSourceService';
import {RootIdentityScopeError} from '../database/services/EntityLifecycleService';
import {ProfileReferenceScopeError} from '../database/services/UserService';
import {normalizePermissionResource, PermissionStorageScopeError} from '../database/services/PermissionStorageService';
import {isUuidIdentity, sameUuid, uuidKey} from '../lib/util';
import {assertPermissionPairs, assertPermissionRecipient, permissionAudiencePosition} from './resolution';
import {PERMISSION_AUDIENCES, PERMISSION_EXPLICIT_VALUES} from './values';

/** Validate retained storage before interpreting it; malformed evidence must not become an ordinary empty policy. */
function validateInput(input: PermissionInputStorage, recipient: PermissionRecipient): void {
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

/** Map the existing minimal persistence projection to internal source evidence without disclosing it. */
function sourceFacts(input: PermissionInputStorage, participant: boolean, recipient: PermissionRecipient): PermissionSourceFacts {
    validateInput(input, recipient);
    const decisions: PermissionSourceDecision[] = [];

    // Keep inactive audience rows for explicit local inspection; resolution alone decides their eligibility.
    for (const policy of input.audiences) {
        if (policy.target.kind !== 'audience') throw new Error('Invalid stored audience policy');
        const source = {origin: 'local' as const, resource: input.resource,
            position: permissionAudiencePosition(policy.target.audience), policy: policy.target, inheritance: 'none' as const};
        decisions.push(...policy.decisions.map(decision => ({...decision, source})));
    }
    if (input.personal) {
        const source = {origin: 'local' as const, resource: input.resource,
            position: 'personal' as const, policy: input.personal.target, inheritance: 'none' as const};
        decisions.push(...input.personal.decisions.map(decision => ({...decision, source})));
    }

    // Only direct groups already selected by the recipient-specific SQL read enter effective evidence.
    for (const group of input.groups) {
        const source = {origin: 'local' as const, resource: input.resource, position: 'group' as const,
            policy: {kind: 'group' as const, groupId: group.id}, inheritance: 'none' as const};
        decisions.push(...group.decisions.map(decision => ({...decision, source})));
    }
    return {resource: input.resource, ownerProfileId: input.ownerProfileId, recipient, participant,
        directGroupIds: input.groups.map(group => group.id), personalHeaderExists: input.personal !== null,
        decisions, localPolicies: [
            ...PERMISSION_AUDIENCES.map(audience => ({policy: {kind: 'audience', audience} as PermissionPolicyTarget,
                decisions: input.audiences.find(policy => policy.target.kind === 'audience' && policy.target.audience === audience)?.decisions ?? []})),
            ...(recipient.profileId ? [{policy: {kind: 'personal', profileId: recipient.profileId} as PermissionPolicyTarget,
                decisions: input.personal?.decisions ?? []}] : []),
            ...input.groups.map(group => ({policy: {kind: 'group', groupId: group.id} as PermissionPolicyTarget, decisions: group.decisions})),
        ], eventSource: null};
}

/**
 * Load complete same-recipient source facts for direct, batch and preview evaluation on one snapshot.
 * Infrastructure failures stay failures; absent roots and malformed evidence never resolve as Inherit.
 */
export async function loadPermissionSources(resources: readonly PermissionResourceReference[], recipient: PermissionRecipient,
    manager: EntityManager): Promise<readonly PermissionSourceLoad[]> {
    assertPermissionRecipient(recipient);
    const references = resources.map(normalizePermissionResource);
    const failed = (reason: 'unavailable' | 'incomplete'): readonly PermissionSourceLoad[] => references.map(resource => ({status: 'failed', resource, reason}));
    let rows;
    try {
        rows = await readPermissionSources(manager, references, recipient.profileId);
    } catch (error) {
        // Do not expose driver details or mislabel a failed membership/policy read as source absence.
        return failed(error instanceof PermissionStorageScopeError || error instanceof RootIdentityScopeError
            || error instanceof ProfileReferenceScopeError ? 'incomplete' : 'unavailable');
    }

    const byResource = new Map(rows.map(row => [`${row.input.resource.resourceType}:${uuidKey(row.input.resource.resourceId)}`, row]));
    return references.map(resource => {
        const row = byResource.get(`${resource.resourceType}:${uuidKey(resource.resourceId)}`);
        if (!row?.input.exists || row.input.eventId && !row.eventSource?.input.exists) {
            return {status: 'failed', resource, reason: 'incomplete'};
        }
        try {
            const facts = sourceFacts(row.input, row.participant, recipient);
            if (!row.eventSource) return {status: 'complete', facts};

            // Event resolution uses its own genuine registration and ordinary source facts, never child membership.
            const event = sourceFacts(row.eventSource.input, row.eventSource.participant, recipient);
            if (event.resource.resourceType !== 'event') throw new Error('Invalid source Event identity');
            return {status: 'complete', facts: {...facts, eventSource: {event: {...event,
                resource: {...event.resource, resourceType: 'event'}, eventSource: null}, acceptedPairs: row.input.acceptedPairs}}};
        } catch {
            return {status: 'failed', resource, reason: 'incomplete'};
        }
    });
}
