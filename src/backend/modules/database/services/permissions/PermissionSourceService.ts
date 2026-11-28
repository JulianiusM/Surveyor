/**
 * Assembles compiled permission source rows from one caller-owned committed snapshot.
 * DBAL readers supply raw policies, actual Event links and registration facts; this owner validates
 * selected-set identity attribution and preserves missing-root placeholders. It performs no effective
 * grant evaluation, public projection or independent transaction/admission lifecycle.
 */

import type {EntityManager} from 'typeorm';
import type {PermissionResourceReference, PermissionCompiledSourceStorage} from '../../../../../types/server/PermissionTypes';

import {uuidKey} from '../../../../../common/lib/uuid';
import {assertPermissionGroupIdentityScope, readCompiledPermissionInputsOnManager} from './EntityAdminService';
import {normalizePermissionResource} from './PermissionStorageService';
import {PermissionStorageScopeError} from '../../errors';

/** One exact root identity is shared by the requested resources and their real Event inputs. */
function sourceKey(reference: PermissionResourceReference): string {
    return `${reference.resourceType}:${uuidKey(reference.resourceId)}`;
}

/** Read only compiled policy words plus required live facts, on one caller-owned committed snapshot.
 * Canonical JSON and privileged editor/roster projections are not selected by this ordinary source path. */
export async function readCompiledPermissionSources(manager: EntityManager, references: readonly PermissionResourceReference[],
    profileId: string | null, maxCompiledBytes: number): Promise<readonly PermissionCompiledSourceStorage[]> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Permission source reads require a snapshot transaction');
    if (!references.length) return [];
    const selected = [...new Map(references.map(normalizePermissionResource).map(reference => [sourceKey(reference), reference])).values()];
    const read = await readCompiledPermissionInputsOnManager(manager, selected, profileId, maxCompiledBytes);
    const inputs = new Map(read.inputs.map(input => [sourceKey(input.resource), input]));

    // All actual local/associated sources and raw identity evidence came from the same
    // held snapshot. Transport chunks cannot split the selected Event or Group namespaces.
    assertPermissionGroupIdentityScope(read.inputs.flatMap(input => input.policies.flatMap(policy =>
        policy.target.kind === 'group' ? [policy.target.groupId] : [])));
    const events = new Set(read.inputs.filter(input => input.resource.resourceType === 'event').map(input => uuidKey(input.resource.resourceId)));
    for (const row of read.registrationReferences) {

        // Preserve whole-selected-set attribution: belonging exactly to another selected
        // Event is allowed here, unlike a policy header's stricter per-reference proof.
        if (typeof row.profileId !== 'string' || typeof row.eventId !== 'string'
            || !profileId || uuidKey(row.profileId) !== uuidKey(profileId) || !events.has(uuidKey(row.eventId))) {
            throw new PermissionStorageScopeError();
        }
    }
    const participants = new Set(read.participantEventIds.map(uuidKey));
    if ([...participants].some(id => !events.has(id))) throw new PermissionStorageScopeError();
    return selected.map(reference => {

        // Return genuine missing roots/Event placeholders to the feature; source absence
        // never becomes a synthesized zero policy or a dropped inherited Deny.
        const input = inputs.get(sourceKey(reference));
        if (!input) throw new PermissionStorageScopeError();
        const event = input.eventId === null ? null : inputs.get(sourceKey({resourceType: 'event', resourceId: input.eventId}));
        if (input.eventId !== null && !event) throw new PermissionStorageScopeError();
        return {input, participant: input.resource.resourceType === 'event' ? participants.has(uuidKey(input.resource.resourceId))
            : input.eventId !== null && participants.has(uuidKey(input.eventId)),
        eventSource: event ? {input: event, participant: participants.has(uuidKey(event.resource.resourceId))} : null};
    });
}
