import {CannotExecuteNotConnectedError, type EntityManager} from 'typeorm';
import type {PermissionResourceReference} from '../../../../types/PermissionPolicyTypes';
import type {PermissionSourceStorage} from '../../../../types/PermissionSourceTypes';
import {isUuidIdentity, uuidKey} from '../../lib/util';
import {AppDataSource} from '../dataSource';
import {readPermissionInputsOnManager} from './EntityAdminService';
import {getEventParticipationQuery, getEventRegistrationSourceQuery} from './EventService';
import {sqlTextBytes} from '../utils/textComparison';
import {PermissionStorageScopeError} from './PermissionStorageService';
import {RootIdentityScopeError, rootIdentityWhere} from './EntityLifecycleService';
import {getProfileIdentityQuery, ProfileReferenceScopeError} from './UserService';

/** Keep all source and permission queries on one repeatable read without adding locks or persistent cache. */
export async function withPermissionReadSnapshot<T>(action: (manager: EntityManager) => Promise<T>): Promise<T> {
    // Report disconnected storage through the ORM's existing infrastructure error, before opening a snapshot.
    if (!AppDataSource?.isInitialized) throw new CannotExecuteNotConnectedError();
    const runner = AppDataSource.createQueryRunner();
    try {
        // Pool acquisition can reject before TypeORM wraps a query error. Normalize only that infrastructure
        // phase; callback/programming failures retain their original identity through the ORM transaction owner.
        try {
            await runner.connect();
        } catch {
            throw new CannotExecuteNotConnectedError();
        }
        return await runner.manager.transaction('REPEATABLE READ', action);
    } finally {
        // The manager reuses this runner, so this owner releases it after both successful and failed snapshots.
        await runner.release();
    }
}

/** One exact root identity is shared by the requested resources and their real Event inputs. */
function sourceKey(reference: PermissionResourceReference): string {
    return `${reference.resourceType}:${uuidKey(reference.resourceId)}`;
}

/** Read actual Event registrations in bounded batches; local assignments/ownership never create this audience. */
async function readEventParticipation(manager: EntityManager, references: readonly PermissionResourceReference[],
    profileId: string | null): Promise<Set<string>> {
    const participants = new Set<string>();
    if (!profileId) return participants;

    // Reuse the Event owner's real registration predicate. Policy Participant is D03's Event audience,
    // independent of the broader local-assignee populations used by overview and participant outputs.
    for (let offset = 0; offset < references.length; offset += 100) {
        const batch = references.slice(offset, offset + 100).map(resource => resource.resourceId);
        const expected = new Set(batch.map(uuidKey));
        const registered = getEventRegistrationSourceQuery(profileId, manager, true);
        const uuidIds = batch.filter(isUuidIdentity).map(uuidKey);
        const uuidCandidates = uuidIds.length ? ` OR ${sqlTextBytes(`LOWER(${registered.alias}.event_id)`)} IN (:...permissionCanonicalSourceIds)` : '';
        const identities = await registered.select(`${registered.alias}.profile_id`, 'profileId')
            .addSelect(`${registered.alias}.event_id`, 'eventId')
            .andWhere(`(${registered.alias}.event_id IN (:...permissionSourceIds)${uuidCandidates})`,
                {permissionSourceIds: batch, permissionCanonicalSourceIds: uuidIds})
            .getRawMany<{profileId: string; eventId: string}>();
        // SQL FK/collation equality is not application UUID identity. Validate the
        // selected physical evidence before the existing participation query can grant it.
        if (identities.some(row => uuidKey(row.profileId) !== uuidKey(profileId) || !expected.has(uuidKey(row.eventId)))) {
            throw new PermissionStorageScopeError();
        }
        const query = getEventParticipationQuery(profileId, manager);
        const rows = await query.select(`${query.alias}.id`, 'id')
            .andWhere(rootIdentityWhere(batch)).getRawMany<{id: string}>();
        for (const row of rows) participants.add(sourceKey({resourceType: 'event', resourceId: row.id}));
    }
    return participants;
}

/**
 * Combine existing minimal policy/root reads with actual Event registration on one caller-owned snapshot.
 * This DBAL returns absence as facts, never as a permission decision, and performs no locking or writes.
 */
export async function readPermissionSources(manager: EntityManager, references: readonly PermissionResourceReference[],
    profileId: string | null): Promise<readonly PermissionSourceStorage[]> {
    // Establish the caller's snapshot contract before any identity or policy read.
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Permission source reads require a snapshot transaction');
    if (!references.length) return [];
    // P3 consumes a logical recipient identity. Distinct physical Profiles for
    // that UUID are incomplete evidence even when one policy or owner would
    // otherwise grant. This checks IDs only, not account/Guest eligibility, and
    // deliberately introduces no missing-Profile requirement or namespace lock.
    if (profileId && (await getProfileIdentityQuery(manager, profileId).limit(2).getRawMany()).length > 1) {
        throw new ProfileReferenceScopeError('ambiguous-profile');
    }
    const inputs = await readPermissionInputsOnManager(manager, references, profileId);
    // A nonnull relationship must name a requestable Event. Empty retained text
    // keys are invalid evidence, not an absent association or infrastructure outage.
    if (inputs.some(input => input.eventId === '')) throw new RootIdentityScopeError();
    const eventReferences = [...new Map(inputs.filter(input => input.eventId !== null).map(input => {
        const resource = {resourceType: 'event' as const, resourceId: input.eventId!};
        return [sourceKey(resource), resource] as const;
    })).values()];

    // Read only actual related Events, including one shared by many children; never infer them from policy rows.
    const eventInputs = await readPermissionInputsOnManager(manager, eventReferences, profileId);
    const eventById = new Map(eventInputs.map(input => [sourceKey(input.resource), input]));
    const participantReferences = [...new Map([...eventReferences,
        ...inputs.filter(input => input.resource.resourceType === 'event').map(input => input.resource)]
        .map(reference => [sourceKey(reference), reference])).values()];
    const participantKeys = await readEventParticipation(manager, participantReferences, profileId);

    // Preserve absent Event facts so the feature can fail a dangling relationship rather than silently drop inheritance.
    return inputs.map(input => ({input, participant: input.resource.resourceType === 'event'
        ? participantKeys.has(sourceKey(input.resource))
        : input.eventId !== null && participantKeys.has(sourceKey({resourceType: 'event', resourceId: input.eventId})),
        eventSource: input.eventId ? {
            input: eventById.get(sourceKey({resourceType: 'event', resourceId: input.eventId}))!,
            participant: participantKeys.has(sourceKey({resourceType: 'event', resourceId: input.eventId})),
        } : null,
    }));
}
