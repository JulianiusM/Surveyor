/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Owns legacy ACL/default persistence and prepared normalized permission source/Access storage reads.
 * Mechanical source/reference coordination retains the existing Session, identity-owner, Profile,
 * Event and root order on one connection. Feature owners supply grants, compiler records, finite
 * vocabulary and admission; this DBAL reads actual physical evidence and refuses ambiguity without
 * selecting effective permission rules or activating the prepared permission system.
 */

import type {PermissionCompiledSourceKind, PermissionConnectionRecord, PermissionPolicySubjectKey, PermissionAccessReader, Audience, EntityDescriptor, EntityPermissionInputs, EntityPermissionQueryScope, PermData, LegacyPermissionDefaults, LegacyPermissionRow, ExistingPolicyRecord, PermissionCompiledInputStorage, PermissionCompiledPolicySource, PermissionCompiledReadTemplate, PermissionCompiledSourceRead, PermissionCompiledSourceRow, PermissionCompiledSourceTransportRow, PreparedPolicyRecord, PermissionAudience, PermissionResourceReference, PermissionAccessStorage, PermissionHeaderTarget, PermissionPolicyDataSourceRow, PermissionPolicyHandle, PermissionPolicySourceRow, PermissionStoredPolicy, PermissionStoredPolicyRows, PermissionStoredPair, PermissionWriteAction, PermissionWriteOptions} from '../../../../types/server/PermissionTypes';

import type {DeferredDatabaseAction, DatabaseManagerAction} from '../../../../types/server/UtilTypes';
import type {CombEntityType, EntityType} from '../../../../types/shared/UtilityTypes';

import {
    Brackets, Equal, In, type EntityManager, type FindOptionsWhere, type ObjectLiteral, type Repository,
    type SelectQueryBuilder, type WhereExpressionBuilder,
} from 'typeorm';

import {AppDataSource} from '../dataSource';
import settings from '../../settings';
import {EntityAdminAssignment as ACL} from '../entities/permissions/EntityAdminAssignment';
import {EntityPermissions} from '../entities/permissions/EntityPermissions';
import {EventRegistration} from '../entities/event/EventRegistration';
import {Event} from '../entities/event/Event';
import {PackingList} from '../entities/packing/PackingList';
import {getEventParticipationQuery, getEventRegistrationSourceQuery, lockEvent} from './EventService';
import {composedSubquery} from './QueryCompositionService';

import type {ProfileReferenceFact} from '../../../../types/server/UserTypes';
import type {LockedArchiveContext} from '../../../../types/server/ArchiveTypes';
import {canonicalUuid, groupByUuid, isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {ENTITY_ITEMS, isEntityType} from '../../../../common/lib/entityIdentity';
import {PERMISSION_AUDIENCES} from '../../permissions/catalogue/values';
import {PermissionPersonalPolicy} from '../entities/permissions/PermissionPersonalPolicy';
import {PermissionAudiencePolicy} from '../entities/permissions/PermissionAudiencePolicy';
import {PermissionGroup} from '../entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../entities/permissions/PermissionGroupMember';
import {PermissionAcceptance} from '../entities/permissions/PermissionAcceptance';
import {
    assertPermissionResourceScope, normalizePermissionResource,
    permissionCanonicalDocument, permissionCompiledFrame, permissionPreparedColumns, permissionResourceCandidates,
    permissionResourceWhere, readPermissionResourceRows, requirePermissionResource, requirePermissionWriteResource,
    withPermissionWriteResource,
} from './PermissionStorageService';
import {PermissionStorageScopeError} from '../errors';
import {getRootEventColumn, getRootRepository, rootIdentityWhere, withLockedArchiveTarget} from './EntityLifecycleService';
import {RootIdentityScopeError} from '../errors';
import {assertProfileReferenceScope, getProfileReferences, lockIdentitySession, withProfileReferenceLocks} from './UserService';
import {
    assertPermissionCompiledByteExtent, decodePermissionIdentifier, permissionPolicySqlBytes,
} from '../utils/permissionPolicyEncoding';

/**
 * Own one complete normalized Save's reference/source coordination. Admission has already selected its scope;
 * it is not authorization. A fresh existing source transaction prevents retrofitting this phase after root/FK
 * locks. Only callers already owning Session admission select that existing first stage; no Session is saved.
 */
export function withLockedPermissionWrite<T>(reference: PermissionResourceReference, profileIds: readonly string[],
    action: PermissionWriteAction<T>, options?: PermissionWriteOptions): Promise<T> {
    const ref = normalizePermissionResource(reference);
    if (options && (typeof options !== 'object' || Object.keys(options).some(key => key !== 'additionalEventIds' && key !== 'session'))) {
        throw new TypeError('Permission writes require their transaction entry, not a supplied or already locked manager');
    }
    let profiles: readonly ProfileReferenceFact[] = [];

    /** Preserve existing actor/Session order, then retain every declared owner/Profile before any source lock. */
    async function enter(manager: EntityManager, acquireRootLocks: DeferredDatabaseAction<T>): Promise<T> {
        if (options?.session) {
            const stored = await lockIdentitySession(manager, options.session.id);
            await options.session.validate(stored, manager);
        }
        return withProfileReferenceLocks(manager, profileIds,

        /** Retain the actual locked reference facts for the later source callback, then enter the existing root-lock stage on this connection. */
        async function retainReferences(facts) {
            profiles = facts;
            return acquireRootLocks();
        });
    }

    /** Bind root containment only after the actual source lock owner has completed its SQL phase. */
    async function write(manager: EntityManager, context: LockedArchiveContext): Promise<T> {

        // Preserve the feature's established missing-Root outcome. An absent
        // source never creates a write binding that could admit a later birth.
        if (!context.root) return action(manager, {...context, profileReferences: profiles});
        return withPermissionWriteResource(manager, {...ref, resourceId: context.root.id},
            () => action(manager, {...context, profileReferences: profiles}));
    }
    return withLockedArchiveTarget({type: ref.resourceType, id: ref.resourceId}, write, [...(options?.additionalEventIds ?? [])], enter);
}

/**
 * Share overview membership between full discovery and a single-target visibility write.
 * An assignment places a card in administration; it does not authorize lifecycle actions.
 * Those still require the permission engine's effective EDIT_META grant.
 * Return a query builder using the stable alias "entity" so callers can add a target ID
 * or choose their own result shape. Use the supplied repository's manager to preserve any
 * caller transaction rather than silently switching membership checks to the global manager.
 */
export function createManagedEntityQuery<T extends ObjectLiteral>(repo: Repository<T>, entityType: EntityType, profileId: string) {
    const query = repo.createQueryBuilder('entity');

    // Group owner OR assignment before callers append conditions; an ID restriction must
    // apply to both membership routes, not only to the final side of the OR expression.
    query.where(new Brackets(where => {
        where.where('entity.owner_id = :overviewProfileId', {overviewProfileId: profileId});

        // Surveys deliberately remain owner-only; their peer features' ACLs do not apply.
        if (entityType !== 'survey') {

            // EXISTS answers membership without multiplying root rows through an ACL join.
            // Include both type and ID because assignments address several entity tables.
            const assignments = repo.manager.getRepository(ACL).createQueryBuilder('overviewAdmin')
                .select('1')
                .where('overviewAdmin.entity_id = entity.id')
                .andWhere('overviewAdmin.entity_type = :overviewEntityType', {overviewEntityType: entityType})
                .andWhere('overviewAdmin.profile_id = :overviewProfileId', {overviewProfileId: profileId});
            where.orWhere(`EXISTS (${assignments.getQuery()})`, assignments.getParameters());
        }
    }));
    return query;
}

/**
 * Load permission inputs in batches, without introducing another authorization rule.
 * The existing permission engine still combines owner, individual and audience grants.
 * Event registration is needed for participant-audience grants on linked entities too.
 * Return raw grants, registrations and parent-event ownership for request-local caches.
 * Root ownership already lives in descriptors; parent ownership needs its own batched read
 * because a child can be owned by another profile and still use event membership defaults.
 */
export async function getEntityPermissionInputs(entities: EntityDescriptor[], profileId?: string | null, manager: EntityManager = AppDataSource.manager): Promise<EntityPermissionInputs> {
    if (!entities.length) {

        // An empty TypeORM where-array must never become an unrestricted permission-table read.
        return {individual: [], defaults: [], registrations: [], ownedEvents: []};
    }
    const targets: FindOptionsWhere<EntityPermissions>[] = [];
    const profileTargets: FindOptionsWhere<ACL>[] = [];
    const eventIds = new Set<string>();

    // TypeORM treats each where-array element as an alternative. Keep type and ID together
    // in each element so an ID from one entity kind cannot select another kind's grants.
    // A Set collapses the repeated event membership input from multiple attached roots.
    for (const entity of entities) {
        const target = {entityType: entity.entityType, entityId: entity.entityId};
        targets.push(target);
        if (profileId) {
            profileTargets.push({...target, profile: {id: profileId}});
        }
        if (entity.eventId) {
            eventIds.add(entity.eventId);
        }
    }

    // The independent inputs can load together. Anonymous viewers still need audience
    // defaults, but have no individual grants or event registrations to look up. Registration
    // projection includes the event ID because that, not the registration ID, keys the cache.
    // Event ownership is a separate raw input: the permission engine decides how ownership
    // contributes to membership, including for children owned by another profile.
    const [individual, defaults, registrations, ownedEvents] = await Promise.all([
        profileId ? manager.getRepository(ACL).find({where: profileTargets}) : [],
        manager.getRepository(EntityPermissions).find({where: targets}),
        profileId && eventIds.size ? manager.getRepository(EventRegistration).find({
            where: {profile: {id: profileId}, event: {id: In(Array.from(eventIds))}},
            select: {id: true, event: {id: true}},
            relations: {event: true},
        }) : [],
        profileId && eventIds.size ? manager.getRepository(Event).find({
            where: {id: In(Array.from(eventIds)), owner: {id: profileId}}, select: {id: true},
        }) : [],
    ]);
    return {individual, defaults, registrations, ownedEvents};
}

/**
 * Translate engine-provided candidate scope to SQL before LIMIT. No session or audience
 * policy is inferred here. EXISTS preserves one root row even when multiple ACL rows match;
 * all polymorphic lookups constrain both type and ID. The event expression is an internal
 * schema expression supplied by a service, never request text or an authorization decision.
 */
export function addEntityPermissionCandidates<T extends ObjectLiteral>(query: SelectQueryBuilder<T>, type: EntityType, scope: EntityPermissionQueryScope, eventIdExpression: string): void {
    const alias = query.alias;
    const manager = query.dataSource.manager;

    // One requested permission bit means a matching grant row is sufficient. Numeric masks
    // and active-profile identity come from the engine, while these clauses only read storage.
    const assignments = manager.getRepository(ACL).createQueryBuilder('permissionAssignment')
        .select('1').where(`permissionAssignment.entity_id = ${alias}.id`)
        .andWhere('permissionAssignment.entity_type = :permissionEntityType')
        .andWhere('permissionAssignment.profile_id = :permissionProfileId')
        .andWhere('(permissionAssignment.perms & :permissionMask) <> 0');
    const registrations = manager.getRepository(EventRegistration).createQueryBuilder('permissionRegistration')
        .select('1').where(`permissionRegistration.event_id = ${eventIdExpression}`)
        .andWhere('permissionRegistration.profile_id = :permissionProfileId');
    const defaults = manager.getRepository(EntityPermissions).createQueryBuilder('permissionDefault')
        .select('1').where(`permissionDefault.entity_id = ${alias}.id`)
        .andWhere('permissionDefault.entity_type = :permissionEntityType')
        .andWhere('(permissionDefault.perms & :permissionMask) <> 0');
    const audiencePredicate = 'permissionDefault.audience IN (:...permissionAudiences)';

    // Nonparticipant audiences are already selected by the engine. Participant rows also
    // need a matching registration; its EXISTS uses the same profile and current event ID.
    defaults.andWhere(scope.profileId
        ? `(${audiencePredicate} OR (permissionDefault.audience = 'participant' AND EXISTS (${registrations.getQuery()})))`
        : audiencePredicate);

    /** Group the engine-selected audiences with this profile's owner/direct grants. */
    function alternatives(where: WhereExpressionBuilder): void {

        // Anonymous scopes have audience evidence only; profile-specific alternatives
        // stay inside these brackets so subsequent filters apply to every branch.
        where.where(`EXISTS (${defaults.getQuery()})`);
        if (scope.profileId) {
            where.orWhere(`${alias}.owner_id = :permissionProfileId`);
            where.orWhere(`EXISTS (${assignments.getQuery()})`);
        }
    }

    // Group alternatives before search/date conditions are appended, so no owner/grant
    // alternative can accidentally bypass a filter. All values use bound parameters.
    query.andWhere(new Brackets(alternatives)).setParameters({permissionEntityType: type,
        permissionProfileId: scope.profileId, permissionMask: scope.requiredMask, permissionAudiences: scope.audiences});
}

/**
 * Admit the UUID-valued branches of the existing legacy type/ID identity before any write or lock.
 * Numeric item keys and unknown kinds retain their exact evidence; a polymorphic type alone never
 * acquires a new foreign key, root lifetime or permission meaning here.
 */
function legacyPermissionIdentity(type: CombEntityType, id: string): string {
    const uuidItem = type === ENTITY_ITEMS.ACTIVITY || type === ENTITY_ITEMS.PACKING || type === ENTITY_ITEMS.DRIVERS;
    return isEntityType(type) || uuidItem ? canonicalUuid(id) : id;
}

/** Insert the controller-approved grant and creator attribution. Root
 * coordination is shared by Packing and Event writers; an active supplied
 * manager is reused rather than starting a separate ACL transaction. */
export async function addAdmin(
    entityType: CombEntityType,
    entityId: string,
    profileId: string,
    perms: number,
    createdBy?: number,
    manager: EntityManager = AppDataSource.manager
): Promise<void> {
    const targetId = legacyPermissionIdentity(entityType, entityId);
    const subjectId = canonicalUuid(profileId);

    /** Persist the unchanged grant only after its owning root coordination. */
    async function persistGrant(transaction: EntityManager): Promise<void> {
        const repo = transaction.getRepository(ACL);
        await repo.save(repo.create({entityType, entityId: targetId, profile: {id: subjectId}, perms, createdBy: createdBy ?? null}));
    }
    return withEntityAclWrite(entityType, targetId, manager, persistGrant);
}

/** Upsert one grant through the established entity/profile unique key.
 * Packing and Event use shared root coordination; this DBAL does
 * not interpret fields, decide authority or convert numeric masks. */
export async function upsertAdmin(
    entityType: CombEntityType,
    entityId: string,
    profileId: string,
    perms: number,
    manager: EntityManager = AppDataSource.manager
): Promise<void> {
    const targetId = legacyPermissionIdentity(entityType, entityId);
    const subjectId = canonicalUuid(profileId);

    /** Preserve the existing unique-key upsert on the coordinated connection. */
    async function persistGrant(transaction: EntityManager): Promise<void> {
        const repo = transaction.getRepository(ACL);
        await repo.upsert(
            repo.create({entityType, entityId: targetId, profile: {id: subjectId}, perms}),
            ['entityType', 'entityId', 'profile']
        );
    }
    return withEntityAclWrite(entityType, targetId, manager, persistGrant);
}

/** Remove only the selected grant. Packing and Event writers coordinate
 * against the root so an authorized command's ACL evidence survives to commit;
 * target existence and direct/versioned diagnostics remain controller-owned. */
export async function removeAdmin(entityType: CombEntityType, entityId: string, profileId: string, manager: EntityManager = AppDataSource.manager): Promise<void> {
    const targetId = legacyPermissionIdentity(entityType, entityId);
    const subjectId = canonicalUuid(profileId);

    /** Remove only this supplied grant after any owning root wait completes. */
    async function deleteGrant(transaction: EntityManager): Promise<void> {
        await transaction.getRepository(ACL).delete({entityType, entityId: targetId, profile: {id: subjectId}});
    }
    return withEntityAclWrite(entityType, targetId, manager, deleteGrant);
}

/** Load roster evidence through the caller's manager for an admitted setup
 * projection. The controller determines which profile fields may leave the server. */
export async function listAdmins(entityType: CombEntityType, entityId: string, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(ACL);

    // The admitted controller needs both account/guest associations for roster
    // presentation. Single-target mask reads avoid these joins via getAdminGrant.
    return await repo.find({
        where: {entityType, entityId}, relations: {
            profile: {
                user: true,
                guest: true,
            }
        }
    });
}

/** Read one authored grant without loading the administrator roster or profile data.
 * Null distinguishes an absent assignment from an explicitly stored zero mask. */
export async function getAdminGrant(entityType: CombEntityType, entityId: string, profileId: string, manager: EntityManager = AppDataSource.manager) {
    return manager.getRepository(ACL).findOneBy({entityType, entityId, profile: {id: profileId}});
}

/** Store the reviewed grant mask, including zero, without changing other rows.
 * Packing and Event reuse the same root coordination as other ACL writes. */
export async function updateAdminPerms(
    entityType: CombEntityType,
    entityId: string,
    profileId: string,
    perms: number,
    manager: EntityManager = AppDataSource.manager
): Promise<void> {
    const targetId = legacyPermissionIdentity(entityType, entityId);
    const subjectId = canonicalUuid(profileId);

    /** Retain zero masks and the existing matching-row update after coordination. */
    async function updateGrant(transaction: EntityManager): Promise<void> {
        await transaction.getRepository(ACL).update({entityType, entityId: targetId, profile: {id: subjectId}}, {perms});
    }
    return withEntityAclWrite(entityType, targetId, manager, updateGrant);
}

/** Test only whether this exact legacy direct assignment row exists; a stored zero mask still exists and effective method authority is evaluated elsewhere. */
export async function isAdmin(entityType: CombEntityType, entityId: string, profileId: string) {
    const repo = AppDataSource.getRepository(ACL);
    return await repo.exists({where: {entityType, entityId, profile: {id: profileId}}});
}

/** The permission engine treats a missing individual grant as zero. Minimal
 * editing baselines use getAdminGrant directly to retain absent-versus-zero evidence. */
export async function getProfilePerms(entityType: CombEntityType, entityId: string, profileId: string, manager: EntityManager = AppDataSource.manager): Promise<number> {
    const row = await getAdminGrant(entityType, entityId, profileId, manager);
    return row?.perms ?? 0;
}

/** Read authored audience rows in the current manager. Missing audiences remain
 * absent evidence here; projection defaults and sparse-write choices belong upstream. */
export async function getDefaultPerms(entityType: CombEntityType, entityId: string, manager: EntityManager = AppDataSource.manager): Promise<PermData> {
    const rows = await manager.getRepository(EntityPermissions).find({where: {entityType, entityId}});
    const out: Partial<Record<Audience, number>> = {};
    for (const r of rows) out[r.audience] = r.perms;
    return out; // keys: participant, guest, authenticated, public
}

/**
 * Upsert default permissions (bitmask) for the given entity and audience(s).
 * - Only audiences provided in `opts` are touched.
 * - To clear an audience, pass mask 0 for that audience.
 * Reuse a supplied active transaction; Packing retains its existing root lock,
 * and every Event writer acquires the Finance fence before comparing or writing.
 * Skip unchanged rows so a no-op does not rewrite metadata.
 */
export async function updatePerms(
    entityType: CombEntityType,
    entityId: string,
    opts: LegacyPermissionDefaults,
    manager: EntityManager = AppDataSource.manager,
): Promise<void> {
    const targetId = legacyPermissionIdentity(entityType, entityId);

    /** Compare and upsert only supplied changed audiences under one root fence. */
    async function persistDefaults(transaction: EntityManager): Promise<void> {
        const repo = transaction.getRepository(EntityPermissions);

        const rows: LegacyPermissionRow[] = [];

        /** Collect a supplied audience mask, including zero, while leaving undefined audiences untouched. */
        const push = (aud: Audience, mask: number | undefined) => {
            if (mask === undefined) return;                  // untouched if not provided
            rows.push({entityType, entityId: targetId, audience: aud, perms: mask});
        };

        push('guest', opts.guest);
        push('participant', opts.participant);
        push('authenticated', opts.authenticated);
        push('public', opts.public);

        if (!rows.length) return;

        // Compare current persisted rows inside the same manager before upserting.
        // This is persistence evidence, not a permission or body-validation decision.
        const current = await getDefaultPerms(entityType, targetId, transaction);
        const changedRows = rows.filter((row) => current[row.audience] !== row.perms);
        if (!changedRows.length) return;

        await repo.upsert(changedRows, {

            // matches UNIQUE(entity_type, entity_id, audience)
            conflictPaths: ['entityType', 'entityId', 'audience'],
            skipUpdateIfNoValuesChanged: true,
        });
    }
    return withEntityAclWrite(entityType, targetId, manager, persistDefaults);
}

/** Read entity identifiers whose stored direct grant contains all requested bits. */
export async function getIds(entityType: CombEntityType, profileId: string, mask: number = 0): Promise<Array<string>> {

    // Keep the zero-mask query meaningful: it still selects only this profile's
    // stored grant rows, rather than discovering additional roots or default grants.
    const repo = AppDataSource.getRepository(ACL);
    const ids = await repo.createQueryBuilder("e")
        .where('(e.perms & :mask) = :mask', {mask})
        .andWhere({profile: {id: Equal(profileId)}, entityType: Equal(entityType)})
        .select("e.entity_id").getRawMany();
    return (ids ?? []).map(i => i.entity_id);
}

/**
 * Polymorphic ACL/default rows have no owning-root foreign-key lock. Packing
 * retains its original root coordination; Event writers additionally share the
 * Finance authorization fence, including callers with an already active manager.
 * Other entity writers retain their previous transaction and persistence scope.
 */
async function withEntityAclWrite<T>(type: CombEntityType, id: string, manager: EntityManager,
    write: DatabaseManagerAction<T>): Promise<T> {
    const active = Boolean(manager.queryRunner?.isTransactionActive);
    if (type !== 'event' && (type !== 'packing' || active)) return write(manager);

    /** Retain the correct root until the same connection completes its ACL write. */
    async function persistAcl(transaction: EntityManager): Promise<T> {
        if (type === 'event') await lockEvent(transaction, id);
        else await transaction.getRepository(PackingList).findOne({where: {id}, lock: {mode: 'pessimistic_write'}});

        // A supplied active Event manager must acquire this fence too; a nested
        // transaction or a lock on another pooled connection would release it early.
        return write(transaction);
    }
    return active ? persistAcl(manager) : AppDataSource.transaction(persistAcl);
}

/** Refuse incomplete or wrong-kind subjects before an ignored undefined predicate can broaden a lookup. */
function requirePermissionTarget(target: PermissionHeaderTarget): PermissionHeaderTarget {
    if (target?.kind === 'personal' && typeof target.profileId === 'string' && target.profileId.length) {
        return {kind: 'personal', profileId: uuidKey(target.profileId)};
    }
    if (target?.kind === 'audience' && PERMISSION_AUDIENCES.includes(target.audience)) return target;
    throw new TypeError('An exact personal or audience policy target is required');
}

/** Resolve one existing header under its root lock, rejecting collation-expanded subject evidence. */
async function findPermissionPolicy(manager: EntityManager, ref: PermissionResourceReference,
    target: PermissionHeaderTarget): Promise<PermissionPersonalPolicy | PermissionAudiencePolicy | null> {
    if (target.kind === 'personal') {
        const [profile] = assertProfileReferenceScope(manager, [target.profileId]);

        // Filtering the physical FK avoids a relation JOIN whose FOR UPDATE would
        // upgrade our shared Profile lock after taking the resource lock.
        const repository = manager.getRepository(PermissionPersonalPolicy);
        const query = repository.createQueryBuilder('policy')
            .select(repository.metadata.columns.filter(column => !column.propertyPath.startsWith('policyData.'))
                .map(column => 'policy.' + column.propertyPath))
            .where(permissionResourceWhere(ref)).andWhere('policy.profile_id = :profileId', {profileId: profile!.id})
            .setLock('pessimistic_write').limit(2);
        const headers = await query.getMany();
        assertUniquePolicyHeaders(headers, row => uuidKey(row.profileId));
        const header = headers[0] ?? null;
        if (headers.some(row => !sameUuid(row.profileId, profile!.id))) throw new PermissionStorageScopeError();
        return header;
    }
    const repository = manager.getRepository(PermissionAudiencePolicy);
    const query = repository.createQueryBuilder('policy')
        .select(repository.metadata.columns.filter(column => !column.propertyPath.startsWith('policyData.'))
            .map(column => 'policy.' + column.propertyPath))
        .where({...permissionResourceWhere(ref), audience: target.audience}).setLock('pessimistic_write').limit(2);
    const headers = await query.getMany();
    assertUniquePolicyHeaders(headers, row => row.audience);
    const header = headers[0] ?? null;
    if (headers.some(row => row.audience !== target.audience)) throw new PermissionStorageScopeError();
    return header;
}

/** Preserve separate existing header ownership, tracking and creator attribution in the dormant target store. */
export async function ensurePermissionPolicy(manager: EntityManager, reference: PermissionResourceReference,
    selected: PermissionHeaderTarget, initial: PreparedPolicyRecord, createdBy?: number): Promise<PermissionPolicyHandle> {
    const target = requirePermissionTarget(selected);
    const ref = await requirePermissionWriteResource(manager, reference);
    if (target.kind === 'personal' && createdBy !== undefined && !Number.isSafeInteger(createdBy)) {
        throw new TypeError('Creator attribution must be a numeric User identity');
    }
    const existing = await findPermissionPolicy(manager, ref, target);
    if (existing) return {kind: target.kind, id: existing.id};

    // Personal and audience numeric IDs can coincide; create through the actual
    // namespace only after the selected physical resource/subject was resolved.
    if (target.kind === 'personal') {
        const [profile] = assertProfileReferenceScope(manager, [target.profileId]);
        const repository = manager.getRepository(PermissionPersonalPolicy);
        const header = repository.create({...ref, profile: {id: profile!.id}, createdBy: createdBy ?? null,
            policyData: permissionPreparedColumns(initial)});
        await repository.save(header);
        return {kind: 'personal', id: header.id};
    }
    const repository = manager.getRepository(PermissionAudiencePolicy);
    const header = repository.create({...ref, audience: target.audience, policyData: permissionPreparedColumns(initial)});
    await repository.save(header);
    return {kind: 'audience', id: header.id};
}

/** Read a current policy value on its admitted root transaction, before feature-owned merging and compilation. */
export async function readPermissionPolicyForWrite(manager: EntityManager, reference: PermissionResourceReference,
    selected: PermissionHeaderTarget, maxCompiledBytes: number): Promise<ExistingPolicyRecord | null> {
    assertPermissionCompiledByteExtent(maxCompiledBytes);
    const target = requirePermissionTarget(selected);
    const ref = await requirePermissionWriteResource(manager, reference);
    const row = await findPermissionPolicy(manager, ref, target);
    if (!row) return null;

    // The exact selected parent is already locked above. Project bounded bytes before the driver materializes them.
    const entity = target.kind === 'personal' ? PermissionPersonalPolicy : PermissionAudiencePolicy;
    const query = manager.getRepository(entity).createQueryBuilder('stored').select([])
        .where('stored.id = :policyId', {policyId: row.id}).setLock('pessimistic_write');
    selectPolicyData(query, 'stored', maxCompiledBytes);
    const data = await query.getRawOne<PermissionPolicyDataSourceRow>();
    if (!data) throw new PermissionStorageScopeError();
    return {parent: {kind: target.kind, id: row.id}, canonical: permissionCanonicalDocument(data.canonical),
        compiled: sourceFrame(data, maxCompiledBytes)};
}

/** Explicit removal is scoped by the real root and selected subject, never by an ambiguous numeric ID. */
export async function removePermissionPolicy(manager: EntityManager, reference: PermissionResourceReference,
    selected: PermissionHeaderTarget): Promise<void> {
    const target = requirePermissionTarget(selected);
    const ref = await requirePermissionWriteResource(manager, reference);

    // Select the exact physical parent first; deleting by its numeric PK cannot
    // expand to unsupported resource/subject aliases under a text collation.
    const header = await findPermissionPolicy(manager, ref, target);
    if (!header) return;
    const entity = target.kind === 'personal' ? PermissionPersonalPolicy : PermissionAudiencePolicy;
    await manager.getRepository(entity).delete(header.id);
}

/** Retain logical subject uniqueness, including headers whose policy is empty. */
function assertUniquePolicyHeaders<Row extends PermissionResourceReference>(rows: readonly Row[], subject: PermissionPolicySubjectKey<Row>): void {
    const seen = new Set<string>();
    for (const row of rows) {

        // Resource and subject together identify one policy; numeric header families remain separate.
        const key = permissionResourceKey(row) + ':' + subject(row);
        if (seen.has(key)) throw new PermissionStorageScopeError();
        seen.add(key);
    }
}

/** Select canonical editor/current data with bounded binary evidence before driver materialization. */
function selectPolicyData<T extends ObjectLiteral>(query: SelectQueryBuilder<T>, alias: string, maxCompiledBytes: number): void {
    assertPermissionCompiledByteExtent(maxCompiledBytes);
    query.addSelect(alias + '.policy_layout', 'layout');
    for (const kind of ['allow', 'deny'] as const) query.addSelect(permissionPolicySqlBytes(alias, kind, 'sourceMaxCompiledBytes'), kind);
    query.setParameter('sourceMaxCompiledBytes', maxCompiledBytes);
    query.addSelect(alias + '.policy_json', 'canonical');
}

/** Reconstitute physical columns only; catalogue and source precedence remain feature-owned. */
function sourceFrame(row: PermissionPolicyDataSourceRow, maxCompiledBytes: number) {
    return permissionCompiledFrame(row, maxCompiledBytes);
}

/** Read each actual numeric policy once, retaining empty rows, exact subjects and per-reference alias refusal. */
async function readInlinePolicyRows(manager: EntityManager, kind: PermissionHeaderTarget['kind'],
    refs: readonly PermissionResourceReference[], current: boolean, maxCompiledBytes: number): Promise<PermissionPolicySourceRow[]> {
    const headers = new Map<number, PermissionPolicySourceRow>();
    const entity = kind === 'personal' ? PermissionPersonalPolicy : PermissionAudiencePolicy;
    const batchSize = settings.value.permissionSourceBatchSize;
    for (let offset = 0; offset < refs.length; offset += batchSize) {
        const batch = refs.slice(offset, offset + batchSize);
        const query = manager.getRepository(entity).createQueryBuilder('stored')
            .select('stored.id', 'id').addSelect('stored.resource_type', 'resourceType')
            .addSelect('stored.resource_id', 'resourceId')
            .addSelect(kind === 'personal' ? 'stored.profile_id' : 'NULL', 'profileId')
            .addSelect(kind === 'audience' ? 'stored.audience' : 'NULL', 'audience')
            .where(permissionResourceCandidates(batch));
        selectPolicyData(query, 'stored', maxCompiledBytes);
        if (current) query.setLock('pessimistic_read');
        const rows = await query.getRawMany<PermissionPolicySourceRow>();
        assertPermissionResourceScope(rows, batch);
        for (const row of rows) {
            if (kind === 'personal' && !row.profileId
                || kind === 'audience' && row.audience === null) throw new PermissionStorageScopeError();

            // Empty policies require complete physical frames, never invented zero masks.
            sourceFrame(row, maxCompiledBytes);
            headers.set(row.id, row);
        }
    }
    const rows = [...headers.values()];
    assertUniquePolicyHeaders(rows, row => kind === 'personal' ? uuidKey(row.profileId!) : row.audience!);
    return rows;
}

/** Preserve selected subjects without merging personal and audience numeric namespaces. */
function inlinePolicyTarget(kind: PermissionHeaderTarget['kind'], row: PermissionPolicySourceRow): PermissionHeaderTarget {
    return kind === 'personal' ? {kind, profileId: row.profileId!} : {kind, audience: row.audience!};
}

/** Canonical editor/current projections retain finite cells; DBAL does not compile their meaning. */
async function readStoredPolicies(manager: EntityManager, refs: readonly PermissionResourceReference[],
    current: boolean, maxCompiledBytes: number): Promise<PermissionStoredPolicyRows> {
    const personal = await readInlinePolicyRows(manager, 'personal', refs, current, maxCompiledBytes);
    const audiences = await readInlinePolicyRows(manager, 'audience', refs, current, maxCompiledBytes);
    const personalByResource = groupByUuid(personal, permissionResourceKey);
    const audienceByResource = groupByUuid(audiences, permissionResourceKey);

    /** Project one checked numeric header's own canonical cells and subject while preserving separate personal/audience namespaces. */
    function project(kind: PermissionHeaderTarget['kind'], row: PermissionPolicySourceRow): PermissionStoredPolicy {
        return {kind, id: row.id, target: inlinePolicyTarget(kind, row),
            decisions: permissionCanonicalDocument(row.canonical).cells};
    }
    return {
        personal: refs.map(ref => (personalByResource.get(permissionResourceKey(ref)) ?? []).map(row => project('personal', row))),
        audiences: refs.map(ref => (audienceByResource.get(permissionResourceKey(ref)) ?? []).map(row => project('audience', row))),
    };
}

/** Validate UUID grammar for every selected Group, including empty policy owners. */
export function assertPermissionGroupIdentityScope(ids: readonly string[]): void {
    if (ids.some(id => !isUuidIdentity(id))) throw new PermissionStorageScopeError();
}

/** One application key for exact polymorphic identity; UUID spelling never creates another resource. */
function permissionResourceKey(ref: PermissionResourceReference): string {
    return `${ref.resourceType}:${uuidKey(ref.resourceId)}`;
}

/** Normalize one requested set before any storage access. */
function permissionReferences(refs: readonly PermissionResourceReference[]): PermissionResourceReference[] {
    return [...new Map(refs.map(normalizePermissionResource).map(ref => [permissionResourceKey(ref), ref])).values()];
}

/** Share the Access projection between an owned snapshot and the existing source's locked connection. */
function permissionAccessReader(references: readonly PermissionResourceReference[], current: boolean,
    maxCompiledBytes: number): PermissionAccessReader {
    assertPermissionCompiledByteExtent(maxCompiledBytes);
    const refs = permissionReferences(references);

    /** Read this captured resource set's checked policy/Group/roster/acceptance projection on the supplied snapshot or current transaction. */
    async function read(manager: EntityManager): Promise<PermissionAccessStorage[]> {
        const policies = await readStoredPolicies(manager, refs, current, maxCompiledBytes);
        const groups = await readPermissionResourceRows(manager, PermissionGroup, refs, undefined, current, maxCompiledBytes);
        assertPermissionGroupIdentityScope(groups.map(group => group.id));
        const members: PermissionGroupMember[] = [];
        const batchSize = settings.value.permissionSourceBatchSize;
        for (let offset = 0; offset < groups.length; offset += batchSize) {
            const ids = groups.slice(offset, offset + batchSize).map(row => row.id);
            const physicalParents = new Set(ids);

            // Current Access already holds these parents; retain the existing roster predicate and lock.
            const rows = await manager.getRepository(PermissionGroupMember).find({where: {groupId: In(ids)},
                relations: {group: true}, relationLoadStrategy: 'join', select: {groupId: true, profileId: true, group: {id: true}},
                lock: current ? {mode: 'pessimistic_read'} : undefined});
            if (rows.some(row => !row.group || !physicalParents.has(row.group.id)
                || !sameUuid(row.groupId, row.group.id) || !isUuidIdentity(row.profileId))) throw new PermissionStorageScopeError();
            members.push(...rows);
        }
        const accepted = await readPermissionResourceRows(manager, PermissionAcceptance, refs, undefined, current);
        const groupsByResource = groupByUuid(groups, permissionResourceKey);
        const membersByGroup = groupByUuid(members, row => row.group!.id);
        const acceptedByResource = groupByUuid(accepted, permissionResourceKey);

        /** Project this selected Group's own policy and already-qualified direct roster only. */
        function storedGroup(group: PermissionGroup): PermissionAccessStorage['groups'][number] {

            // Missing physical words remain unavailable even when the canonical cell list is empty.
            permissionCompiledFrame(group.policyData, maxCompiledBytes);
            return {id: group.id, name: group.name,
                memberProfileIds: (membersByGroup.get(uuidKey(group.id)) ?? []).map(member => member.profileId),
                decisions: permissionCanonicalDocument(group.policyData?.canonical).cells};
        }

        // Only this explicit internal projection contains direct rosters and Group names.
        return refs.map((resource, index) => ({resource, personal: policies.personal[index]!, audiences: policies.audiences[index]!,
            groups: (groupsByResource.get(permissionResourceKey(resource)) ?? []).map(storedGroup),
            acceptedPairs: (acceptedByResource.get(permissionResourceKey(resource)) ?? []).map(pair => ({capability: pair.capability, responsibility: pair.responsibility})),
        }));
    }
    return read;
}

const COMPILED_REQUEST_ROOTS = 'compiledRequestedRoots';
const COMPILED_ASSOCIATED_EVENTS = 'compiledAssociatedEvents';
const COMPILED_TEMPLATE_RESOURCE_UUID = '11111111-1111-4111-8111-111111111111';
const COMPILED_TEMPLATE_PROFILE = 'aAaAaAaA-aAaA-4aAa-8aAa-aAaAaAaAaAaA';
const compiledReadTemplates = new WeakMap<EntityManager['dataSource'], Map<string, PermissionCompiledReadTemplate>>();
const COMPILED_SOURCE_COLUMNS: readonly (keyof PermissionCompiledSourceRow)[] = [
    'kind', 'scopeType', 'scopeId', 'resourceType', 'resourceId', 'policyId', 'groupId', 'profileId', 'memberGroupId',
    'audience', 'capability', 'responsibility', 'ownerProfileId', 'eventId', 'layout', 'allow', 'deny',
];

/** Transport non-UUID labels and layouts as text before UNION can coerce their metadata. */
function compiledReadText(column: string): string {
    return `CONVERT(${column} USING utf8mb4)`;
}

/** Keep one explicit positional transport for every generated ORM branch, including empty scalar slots. */
function compiledReadProjection(query: SelectQueryBuilder<ObjectLiteral>, kind: PermissionCompiledSourceRow['kind'],
    fields: Partial<Record<keyof PermissionCompiledSourceRow, string>>): SelectQueryBuilder<ObjectLiteral> {
    query.select([]).setParameter('compiledRowKind', kind);

    // Parentheses/functions keep these projections outside TypeORM's entity-column reordering.
    // All branches therefore retain exactly this order without selecting canonical JSON or hidden fields.
    for (const column of COMPILED_SOURCE_COLUMNS) {

        // Keep an integer placeholder; the raw boundary also normalizes driver decimal-text metadata.
        const empty = column === 'policyId' ? 'NULLIF(0,0)' : 'NULL';
        query.addSelect(column === 'kind' ? ':compiledRowKind' : fields[column] ?? empty, column);
    }
    return query;
}

/** Bind a nonempty admitted UUID selection without expanding one query branch per identity.
 * Singleton syntax keeps scalar template slots; batches use the same column's native IN predicate. */
function compiledUuidSelection(query: SelectQueryBuilder<ObjectLiteral>, column: string,
    ids: readonly string[], parameter: string): string {
    if (!ids.length) throw new TypeError('A nonempty compiled UUID scope is required');
    query.setParameter(parameter, ids.length === 1 ? ids[0] : [...ids]);
    return ids.length === 1 ? `${column} = :${parameter}` : `${column} IN (:...${parameter})`;
}

/** Read one requested host or its actual associated Event through native indexed UUID columns.
 * Root identities supply their own scope projection; absent requested roots remain represented by the caller's input inventory. */
function compiledRootQuery(manager: EntityManager, type: PermissionResourceReference['resourceType'],
    ids?: readonly string[]): SelectQueryBuilder<ObjectLiteral> {
    const repository = getRootRepository(manager, type);
    const query = repository.createQueryBuilder('compiledRoot') as SelectQueryBuilder<ObjectLiteral>;
    query.setParameter('compiledRootType', type);

    // Requested keys form one bounded host selection. Associated Event keys come only from the real
    // selected roots in this same statement, including missing parents as separate caller-visible facts.
    if (ids) query.where(compiledUuidSelection(query, 'compiledRoot.id', ids, 'compiledRootIds'));
    else query.innerJoin(COMPILED_ASSOCIATED_EVENTS, 'associatedEvent', 'compiledRoot.id = associatedEvent.resourceKey');
    const eventColumn = getRootEventColumn(manager, type);
    return compiledReadProjection(query, 'root', {
        scopeType: ':compiledRootType', scopeId: '(compiledRoot.id)', resourceType: ':compiledRootType',
        resourceId: "(compiledRoot.id)", ownerProfileId: "(compiledRoot.owner_id)",
        eventId: eventColumn ? `(compiledRoot.${manager.dataSource.driver.escape(eventColumn)})` : 'NULL',
    });
}

/** Add one root branch per requested host and one deduplicated actual Event relationship relation.
 * Request cardinality affects only native bound IN values, never a literal UNION tree. No source read executes here. */
function attachCompiledReadScope(query: SelectQueryBuilder<ObjectLiteral>, manager: EntityManager,
    references: readonly PermissionResourceReference[], includesAssociatedEvents: boolean): void {
    const rootRows: string[] = [];
    for (const group of groupByUuid(references, reference => reference.resourceType).values()) {
        rootRows.push(composedSubquery(query, compiledRootQuery(manager, group[0]!.resourceType,
            group.map(reference => reference.resourceId)), 'requestedRoot'));
    }

    // Policy scope below independently includes requested keys, even when their root is missing.
    // This CTE therefore contains actual root facts only, without turning orphan policies into absence.
    query.addCommonTableExpression(rootRows.join(' UNION ALL '), COMPILED_REQUEST_ROOTS);
    if (!includesAssociatedEvents) return;
    const associated = manager.createQueryBuilder().select('requested.eventId', 'resourceKey').distinct(true)
        .from(COMPILED_REQUEST_ROOTS, 'requested').where('requested.eventId IS NOT NULL AND CHAR_LENGTH(requested.eventId) > 0');

    // Shared Events contribute one source even when several selected roots refer to them. A dangling
    // relationship remains a selected key, so its missing parent is not confused with a standalone root.
    query.addCommonTableExpression(associated, COMPILED_ASSOCIATED_EVENTS);
}

/** Return the same statement's actual associated Event IDs as a composed ORM subquery. */
function compiledAssociatedEventSelection(query: SelectQueryBuilder<ObjectLiteral>, manager: EntityManager): string {
    const associated = manager.createQueryBuilder().select('associatedEvent.resourceKey')
        .from(COMPILED_ASSOCIATED_EVENTS, 'associatedEvent');
    return composedSubquery(query, associated, 'associatedScope');
}

/** Apply paired host/UUID selections and return the expected canonical host independently from stored type text.
 * Missing roots do not hide their selected policy rows; malformed type/UUID evidence still reaches the existing decoder. */
function compiledPolicyScope(query: SelectQueryBuilder<ObjectLiteral>, manager: EntityManager,
    references: readonly PermissionResourceReference[], includesAssociatedEvents: boolean): string {
    const expectedTypes: string[] = [];
    const alternatives: string[] = [];
    for (const [index, group] of [...groupByUuid(references, reference => reference.resourceType).values()].entries()) {
        const parameter = `compiledScopeType${index}`;
        query.setParameter(parameter, group[0]!.resourceType);
        const ids = compiledUuidSelection(query, 'compiledPolicy.resource_id', group.map(reference => reference.resourceId), `compiledScopeIds${index}`);
        alternatives.push(`(compiledPolicy.resource_type = :${parameter} AND ${ids})`);
        expectedTypes.push(`WHEN compiledPolicy.resource_type = :${parameter} THEN :${parameter}`);
    }
    if (includesAssociatedEvents) {
        query.setParameter('compiledEventType', 'event');
        alternatives.push('(compiledPolicy.resource_type = :compiledEventType AND compiledPolicy.resource_id IN '
            + compiledAssociatedEventSelection(query, manager) + ')');
        expectedTypes.push('WHEN compiledPolicy.resource_type = :compiledEventType THEN :compiledEventType');
    }

    // Each actual policy row is read once even when requested directly and inherited through a child.
    // The expected host remains a bound canonical value; actual resource_type is transported separately.
    query.andWhere(`(${alternatives.join(' OR ')})`);
    return `(CASE ${expectedTypes.join(' ')} ELSE NULL END)`;
}

/** Select one physical policy/acceptance family within the complete requested and actual Event scopes. */
function compiledPolicyQuery(manager: EntityManager, kind: PermissionCompiledSourceKind,
    references: readonly PermissionResourceReference[], includesAssociatedEvents: boolean,
    recipient: string | null, maxCompiledBytes: number): SelectQueryBuilder<ObjectLiteral> {
    const entity = kind === 'personal' ? PermissionPersonalPolicy : kind === 'audience' ? PermissionAudiencePolicy
        : kind === 'group' ? PermissionGroup : PermissionAcceptance;
    const query = manager.getRepository(entity).createQueryBuilder('compiledPolicy') as SelectQueryBuilder<ObjectLiteral>;
    const expectedType = compiledPolicyScope(query, manager, references, includesAssociatedEvents);
    if (kind === 'personal') query.andWhere("(compiledPolicy.profile_id = :compiledRecipient)", {compiledRecipient: recipient});
    if (kind === 'group') query.innerJoin(PermissionGroupMember, 'compiledMember', 'compiledMember.group_id = compiledPolicy.id')
        .andWhere("(compiledMember.profile_id = :compiledRecipient)", {compiledRecipient: recipient});
    const fields: Partial<Record<keyof PermissionCompiledSourceRow, string>> = {
        scopeType: expectedType, scopeId: '(compiledPolicy.resource_id)', resourceType: compiledReadText('compiledPolicy.resource_type'),
        resourceId: "(compiledPolicy.resource_id)",
        groupId: kind === 'group' ? "(compiledPolicy.id)" : 'NULL',
        profileId: kind === 'personal' ? "(compiledPolicy.profile_id)"
            : kind === 'group' ? "(compiledMember.profile_id)" : 'NULL',
        memberGroupId: kind === 'group' ? "(compiledMember.group_id)" : 'NULL',
        audience: kind === 'audience' ? compiledReadText('compiledPolicy.audience') : 'NULL',

        // Sparse symbolic keys stay binary through UNION metadata; strict UTF-8 decoding happens after transfer.
        capability: kind === 'accepted' ? 'BINARY compiledPolicy.capability' : 'NULL',
        responsibility: kind === 'accepted' ? 'BINARY compiledPolicy.responsibility' : 'NULL',
    };
    if (kind === 'personal' || kind === 'audience') fields.policyId = '(compiledPolicy.id)';
    if (kind !== 'accepted') {
        fields.layout = compiledReadText('compiledPolicy.policy_layout');

        // Binary projections never enter the identity transport's UTF-8 conversion.
        // Explicit BINARY keeps UNION metadata byte-preserving, including partial words and empty buffers.
        for (const decision of ['allow', 'deny'] as const) fields[decision] = permissionPolicySqlBytes('compiledPolicy', decision, 'compiledMaxBytes');
        query.setParameter('compiledMaxBytes', maxCompiledBytes);
    }
    return compiledReadProjection(query, kind, fields);
}

/** Restrict Event evidence to directly requested Events or actual relationships, without loading another snapshot. */
function compiledEventScope(query: SelectQueryBuilder<ObjectLiteral>, manager: EntityManager, column: string,
    references: readonly PermissionResourceReference[], includesAssociatedEvents: boolean): void {
    const ids = references.filter(reference => reference.resourceType === 'event').map(reference => reference.resourceId);
    const alternatives: string[] = [];
    if (ids.length) alternatives.push(compiledUuidSelection(query, column, ids, 'compiledEventIds'));
    if (includesAssociatedEvents) alternatives.push(`${column} IN ${compiledAssociatedEventSelection(query, manager)}`);
    query.andWhere(`(${alternatives.join(' OR ')})`);
}

/** Reuse the actual User/Event source queries; raw registration candidates remain distinct from participation. */
function compiledIdentityQueries(manager: EntityManager, profileId: string,
    references: readonly PermissionResourceReference[], includesAssociatedEvents: boolean): SelectQueryBuilder<ObjectLiteral>[] {

    // Recipient admission is checked by the caller; reads add no Profile existence requirement.
    if (!includesAssociatedEvents && !references.some(reference => reference.resourceType === 'event')) return [];
    const registered = getEventRegistrationSourceQuery(profileId, manager) as SelectQueryBuilder<ObjectLiteral>;

    // Raw registration evidence stays within the selected canonical Event set.
    // Validate its attribution after all transport chunks have been folded.
    compiledEventScope(registered, manager, 'registration.event_id', references, includesAssociatedEvents);
    compiledReadProjection(registered, 'registration', {profileId: "(registration.profile_id)", resourceId: "(registration.event_id)"});
    const participation = getEventParticipationQuery(profileId, manager) as SelectQueryBuilder<ObjectLiteral>;
    compiledEventScope(participation, manager, 'event.id', references, includesAssociatedEvents);
    compiledReadProjection(participation, 'participant', {resourceId: "(event.id)"});
    return [registered, participation];
}

/** Construct the complete graph relation with native ORM builders; this function never executes it. */
function compiledSourceQuery(manager: EntityManager, references: readonly PermissionResourceReference[],
    profileId: string | null, maxCompiledBytes: number): SelectQueryBuilder<ObjectLiteral> {
    const query = manager.createQueryBuilder();
    const includesAssociatedEvents = references.some(reference => getRootEventColumn(manager, reference.resourceType) !== null);
    attachCompiledReadScope(query, manager, references, includesAssociatedEvents);
    const localRoots = manager.createQueryBuilder().select('localRoot.*').from(COMPILED_REQUEST_ROOTS, 'localRoot');
    const branches = [localRoots];

    // Requested Event roots already supplied their complete physical identity proof.
    // Only relationship-capable hosts can add a different Event source to that scope.
    if (includesAssociatedEvents) branches.push(compiledRootQuery(manager, 'event'));
    const recipient = profileId ? uuidKey(profileId) : null;
    for (const kind of ['personal', 'audience', 'group', 'accepted'] as const) {
        if (!recipient && (kind === 'personal' || kind === 'group')) continue;
        branches.push(compiledPolicyQuery(manager, kind, references, includesAssociatedEvents, recipient, maxCompiledBytes));
    }
    if (profileId) branches.push(...compiledIdentityQueries(manager, profileId, references, includesAssociatedEvents));
    const union = branches.map(branch => composedSubquery(query, branch, 'compiledSource')).join(' UNION ALL ');
    return query.select('source.*').from(`(${union})`, 'source');
}

/** Reuse only generated SQL syntax, never request data, a query runner, source facts or effective authority. */
function compiledReadTemplate(manager: EntityManager, references: readonly PermissionResourceReference[],
    profileId: string | null): PermissionCompiledReadTemplate | null {

    // Admitted point reads have a finite host/actor shape. Batches retain the ordinary builder path.
    if (references.length !== 1) return null;
    const maxEntries = settings.value.permissionSourceTemplateCacheMaxEntries;
    const reference = references[0]!;
    const key = JSON.stringify([reference.resourceType, profileId !== null]);
    const templates = compiledReadTemplates.get(manager.dataSource) ?? new Map<string, PermissionCompiledReadTemplate>();
    const existing = templates.get(key);
    if (existing) {
        templates.delete(key);
        templates.set(key, existing);
        return existing;
    }
    const resourceId = COMPILED_TEMPLATE_RESOURCE_UUID;
    const rawProfile = profileId === null ? null : COMPILED_TEMPLATE_PROFILE;

    // Construct from the datasource's unbound manager and known dummy values. The retained
    // object contains strings/scalars only; this caller's held snapshot is never captured.
    const built = compiledSourceQuery(manager.dataSource.manager, [{resourceType: reference.resourceType, resourceId}], rawProfile, 0);
    const sql = built.getQuery();
    const constants: Record<string, string | number | boolean | null> = {};
    const bindings: PermissionCompiledReadTemplate['bindings'][number][] = [];
    for (const [parameter, value] of Object.entries(built.getParameters())) {
        if (parameter.endsWith('_compiledMaxBytes')) bindings.push({parameter, input: 'maxCompiledBytes'});
        else if (value === resourceId) bindings.push({parameter, input: 'resourceId'});
        else if (rawProfile !== null && value === rawProfile) bindings.push({parameter, input: 'profileId'});
        else if (rawProfile !== null && value === uuidKey(rawProfile)) bindings.push({parameter, input: 'canonicalProfileId'});
        else if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') constants[parameter] = value;
        else return null;
    }

    // A future builder that interpolates/embeds a dummy instead of binding it must not
    // silently create a constant-actor query. Fall back to its ordinary per-call construction.
    const dummies = [resourceId, ...(rawProfile === null ? [] : [rawProfile, uuidKey(rawProfile)])];
    if (dummies.some(dummy => sql.includes(dummy)) || Object.values(constants).some(value => typeof value === 'string'
        && dummies.some(dummy => value.includes(dummy)))) return null;
    const template = Object.freeze({sql, constants: Object.freeze(constants), bindings: Object.freeze(bindings.map(binding => Object.freeze(binding)))});
    if (templates.size >= maxEntries) templates.delete(templates.keys().next().value!);
    templates.set(key, template);
    compiledReadTemplates.set(manager.dataSource, templates);
    return template;
}

/** Bind every request slot afresh, preserving raw versus canonical Profile lookup scope. */
function compiledReadParameters(template: PermissionCompiledReadTemplate, reference: PermissionResourceReference,
    profileId: string | null, maxCompiledBytes: number): ObjectLiteral {
    const parameters: ObjectLiteral = {...template.constants};
    for (const binding of template.bindings) parameters[binding.parameter] = binding.input === 'resourceId' ? reference.resourceId
        : binding.input === 'profileId' ? profileId : binding.input === 'maxCompiledBytes' ? maxCompiledBytes
            : profileId === null ? null : uuidKey(profileId);
    return parameters;
}

/** Execute one bounded, coherent compiled graph statement on the caller's existing snapshot. */
async function readCompiledSourceRows(manager: EntityManager, references: readonly PermissionResourceReference[],
    profileId: string | null, maxCompiledBytes: number): Promise<PermissionCompiledSourceRow[]> {
    let template: PermissionCompiledReadTemplate | null;
    try {
        template = compiledReadTemplate(manager, references, profileId);
    } catch {

        // Syntax-template bookkeeping cannot add a permission failure or new admission rule.
        // The ordinary source builder retains its normal errors and current snapshot below.
        template = null;
    }
    const query = template ? manager.createQueryBuilder().select('compiledSource.*').from(`(${template.sql})`, 'compiledSource')
        .setParameters(compiledReadParameters(template, references[0]!, profileId, maxCompiledBytes))
        : compiledSourceQuery(manager, references, profileId, maxCompiledBytes);
    const rows = await query.getRawMany<PermissionCompiledSourceTransportRow>();
    return rows.map(row => ({...row, policyId: compiledPolicyId(row.policyId)}));
}

/** Preserve one physical signed INT identity across driver UNION representations, without lossy coercion. */
function compiledPolicyId(value: unknown): number | null {
    if (value === null) return null;
    let id: number;
    if (typeof value === 'number') id = value;
    else if (typeof value === 'string' && value.length <= 11 && /^-?(0|[1-9][0-9]*)$/.test(value)) {
        id = Number(value);
        if (String(id) !== value) throw new PermissionStorageScopeError();
    } else throw new PermissionStorageScopeError();
    if (!Number.isInteger(id) || id < -2_147_483_648 || id > 2_147_483_647) throw new PermissionStorageScopeError();
    return id;
}

/** Decode physical acceptance keys once; invalid UTF-8 is incomplete source evidence, never replacement text. */
function compiledAcceptedPair(row: PermissionCompiledSourceRow): PermissionStoredPair {
    try {
        return {capability: decodePermissionIdentifier(row.capability, 'capability'),
            responsibility: decodePermissionIdentifier(row.responsibility, 'responsibility')};
    } catch (error) {
        if (error instanceof TypeError) throw new PermissionStorageScopeError();
        throw error;
    }
}

/** Return one complete local/Event compiled source graph with one SELECT per bounded transport chunk.
 * No canonical JSON, full rosters, permission decisions, new locks or persistence are introduced here. */
export async function readCompiledPermissionInputsOnManager(manager: EntityManager, references: readonly PermissionResourceReference[],
    profileId: string | null | undefined, maxCompiledBytes: number): Promise<PermissionCompiledSourceRead> {
    assertPermissionCompiledByteExtent(maxCompiledBytes);
    const refs = permissionReferences(references);
    if (profileId !== undefined && profileId !== null && !isUuidIdentity(profileId)) throw new TypeError('Profile identity is invalid');
    const recipient = profileId ? uuidKey(profileId) : null;
    const rows: PermissionCompiledSourceRow[] = [];
    const batchSize = settings.value.permissionSourceBatchSize;
    for (let offset = 0; offset < refs.length; offset += batchSize) rows.push(...await readCompiledSourceRows(manager, refs.slice(offset, offset + batchSize), profileId ?? null, maxCompiledBytes));

    const resources = new Map(refs.map(ref => [permissionResourceKey(ref), ref]));
    const roots = new Map<string, PermissionCompiledSourceRow>();
    for (const row of rows) {
        if (row.kind !== 'root') continue;
        if (!row.scopeType || !isUuidIdentity(row.scopeId) || !isUuidIdentity(row.resourceId)
            || !sameUuid(row.resourceId, row.scopeId)) {
            throw new RootIdentityScopeError();
        }
        if (row.eventId !== null && !isUuidIdentity(row.eventId)) throw new RootIdentityScopeError();
        const ref = normalizePermissionResource({resourceType: row.scopeType as PermissionResourceReference['resourceType'], resourceId: row.scopeId});
        const key = permissionResourceKey(ref);
        resources.set(key, ref);
        roots.set(key, row);
        if (row.eventId !== null) {
            const event = normalizePermissionResource({resourceType: 'event', resourceId: row.eventId});
            resources.set(permissionResourceKey(event), event);
        }
    }
    const policiesByResource = new Map<string, PermissionCompiledPolicySource[]>();
    const acceptedByResource = new Map<string, PermissionCompiledInputStorage['acceptedPairs'][number][]>();
    const personal = new Map<number, PermissionCompiledSourceRow>();
    const audiences = new Map<number, PermissionCompiledSourceRow>();
    const groups = new Map<string, PermissionCompiledSourceRow>();
    const accepted = new Set<string>();
    for (const row of rows) {
        if (!['personal', 'audience', 'group', 'accepted'].includes(row.kind)) continue;
        if (!row.scopeType || !isUuidIdentity(row.scopeId) || row.resourceType !== row.scopeType || !isUuidIdentity(row.resourceId)
            || !sameUuid(row.resourceId, row.scopeId)) throw new PermissionStorageScopeError();
        const ref = normalizePermissionResource({resourceType: row.scopeType as PermissionResourceReference['resourceType'], resourceId: row.scopeId});
        const key = permissionResourceKey(ref);
        if (row.kind === 'personal') {
            if (row.profileId === null || !sameUuid(row.profileId, recipient) || row.policyId === null) throw new PermissionStorageScopeError();
            personal.set(row.policyId, row);
        } else if (row.kind === 'audience') {
            if (row.audience === null || row.policyId === null) throw new PermissionStorageScopeError();
            audiences.set(row.policyId, row);
        } else if (row.kind === 'group') {
            if (row.groupId === null || row.profileId === null || row.memberGroupId === null
                || !sameUuid(row.profileId, recipient) || !sameUuid(row.memberGroupId, row.groupId)) throw new PermissionStorageScopeError();

            // Every joined raw FK was proved before retaining one actual parent's policy.
            assertPermissionGroupIdentityScope([row.groupId]);
            groups.set(row.groupId, row);
        } else {
            const pair = compiledAcceptedPair(row);
            const identity = JSON.stringify([key, pair.capability, pair.responsibility, row.resourceId]);

            // Several requested children may transport the same Event acceptance.
            // Retain its exact pair once while preserving source attribution.
            if (accepted.has(identity)) continue;
            accepted.add(identity);
            const pairs = acceptedByResource.get(key) ?? [];
            if (pairs.some(previous => previous.capability === pair.capability && previous.responsibility === pair.responsibility)) throw new PermissionStorageScopeError();
            pairs.push(pair);
            acceptedByResource.set(key, pairs);
        }
    }

    /** Keep separate numeric namespaces and every actual empty policy while checking logical uniqueness. */
    function append(row: PermissionCompiledSourceRow, policy: PermissionCompiledPolicySource): void {
        const key = permissionResourceKey({resourceType: row.scopeType as PermissionResourceReference['resourceType'], resourceId: row.scopeId!});
        const values = policiesByResource.get(key) ?? [];
        values.push(policy);
        policiesByResource.set(key, values);
    }
    const headers = new Set<string>();
    for (const [kind, selected] of [['personal', personal], ['audience', audiences]] as const) {
        for (const row of selected.values()) {
            const identity = JSON.stringify([kind, row.scopeType, row.scopeId, kind === 'personal' ? uuidKey(row.profileId!) : row.audience]);
            if (headers.has(identity)) throw new PermissionStorageScopeError();
            headers.add(identity);
            append(row, {target: kind === 'personal' ? {kind, profileId: row.profileId!}
                : {kind, audience: row.audience as PermissionAudience}, compiled: sourceFrame(row, maxCompiledBytes)});
        }
    }
    for (const row of groups.values()) append(row, {target: {kind: 'group', groupId: row.groupId!}, compiled: sourceFrame(row, maxCompiledBytes)});
    const inputs = [...resources.values()].map(resource => {

        // Missing actual roots remain explicit facts, including a dangling associated Event.
        const key = permissionResourceKey(resource);
        const root = roots.get(key);
        return {resource, exists: !!root, ownerProfileId: root?.ownerProfileId ?? null, eventId: root?.eventId ?? null,
            policies: policiesByResource.get(key) ?? [], acceptedPairs: acceptedByResource.get(key) ?? []};
    });
    return {inputs, registrationReferences: rows.filter(row => row.kind === 'registration').map(row => ({profileId: row.profileId!, eventId: row.resourceId!})),
        participantEventIds: rows.filter(row => row.kind === 'participant').map(row => row.resourceId!)};
}

/** Public snapshot reads own their isolation; any ambient transaction cannot silently weaken consistency. */
export function readPermissionAccess(references: readonly PermissionResourceReference[], maxCompiledBytes: number): Promise<PermissionAccessStorage[]> {
    return AppDataSource.transaction('REPEATABLE READ', permissionAccessReader(references, false, maxCompiledBytes));
}

/** Keep protected projection and its permission checks on the caller's one admitted snapshot. */
export function readPermissionAccessOnManager(manager: EntityManager, references: readonly PermissionResourceReference[],
    maxCompiledBytes: number): Promise<PermissionAccessStorage[]> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Permission inspection requires an active snapshot');
    return permissionAccessReader(references, false, maxCompiledBytes)(manager);
}

/** Reuse the source transaction and lock the admitted canonical root before current reads.
 * The existing RC/pre-BEGIN entry discovers references. This primitive neither discovers
 * through an older RR snapshot nor borrows another connection. */
export async function readCurrentPermissionAccess(manager: EntityManager, reference: PermissionResourceReference,
    maxCompiledBytes: number): Promise<PermissionAccessStorage> {
    const ref = await requirePermissionResource(manager, reference);
    const rows = await permissionAccessReader([ref], true, maxCompiledBytes)(manager);
    return rows[0]!;
}

/** Select only the source-owned connection presentation fields needed by the feature.
 * The caller owns snapshot/control/permission admission; this projection never supplies it. */
export async function readPermissionConnection(manager: EntityManager,
    reference: PermissionResourceReference): Promise<PermissionConnectionRecord> {
    return (await readPermissionConnections(manager, reference.resourceType, [reference.resourceId]))[0]!;
}

/** Project one already admitted same-kind window in its supplied identity order. */
export async function readPermissionConnections(manager: EntityManager, type: PermissionResourceReference['resourceType'],
    ids: readonly string[]): Promise<readonly PermissionConnectionRecord[]> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Connection projection requires an admitted transaction');
    if (!ids.length) return [];
    const refs = ids.map(id => normalizePermissionResource({resourceType: type, resourceId: id}).resourceId);
    const expected = new Set(refs);
    if (expected.size !== refs.length) throw new PermissionStorageScopeError();
    const eventColumn = getRootEventColumn(manager, type);

    // The application root owner supplies the actual repository and relationship metadata.
    // A root without Event support has no implicit association or invented Event fields.
    const query = getRootRepository(manager, type).createQueryBuilder('connectionRoot')
        .select('connectionRoot.id', 'id').addSelect('connectionRoot.title', 'title')
        .leftJoin('connectionRoot.owner', 'connectionOwner').addSelect('connectionOwner.name', 'ownerName')
        .where(rootIdentityWhere(refs));
    if (eventColumn) {
        query.leftJoin('connectionRoot.event', 'connectionEvent')
            .addSelect(`connectionRoot.${eventColumn}`, 'eventId').addSelect('connectionEvent.title', 'eventTitle');
    } else {
        query.addSelect('NULL', 'eventId').addSelect('NULL', 'eventTitle');
    }
    const rows = await query.getRawMany<PermissionConnectionRecord>();
    const byIdentity = new Map<string, PermissionConnectionRecord>();

    // Missing roots, ownership and dangling Events are incomplete
    // evidence. Do not return a possibly unrelated title after a source disappears.
    for (const row of rows) {
        if (!isUuidIdentity(row.id)) throw new PermissionStorageScopeError();
        const id = uuidKey(row.id);
        if (!expected.has(id) || byIdentity.has(id) || typeof row.title !== 'string' || typeof row.ownerName !== 'string'
            || row.eventId !== null && typeof row.eventTitle !== 'string') throw new PermissionStorageScopeError();
        byIdentity.set(id, row);
    }
    if (byIdentity.size !== expected.size) throw new PermissionStorageScopeError();
    return refs.map(id => byIdentity.get(id)!);
}

/** Apply title-only search and bounded ordering to an already authorized Event connection relation.
 * Dates, descriptions and archival/deadline state never influence no-Read connection choices. */
export function getPermissionEventConnectionChoiceIds(query: SelectQueryBuilder<ObjectLiteral>, term: string, limit: number,
    position?: Pick<PermissionConnectionRecord, 'id' | 'title'>): Promise<Pick<PermissionConnectionRecord, 'id'>[]> {
    const alias = query.alias;
    const pattern = `%${term.toLowerCase().replace(/[!%_]/g, '!$&')}%`;
    const titleOrder = `LOWER(CONVERT(${alias}.title USING utf8mb4)) COLLATE utf8mb4_bin`;

    // Seek on the same public title/id ordering as the admitted result. The cursor carries no calendar,
    // description, archival or deadline input, and bound values cannot alter this relation.
    if (position) query.andWhere(`(${titleOrder} > LOWER(CONVERT(:connectionCursorTitle USING utf8mb4)) COLLATE utf8mb4_bin
        OR (${titleOrder} = LOWER(CONVERT(:connectionCursorTitle USING utf8mb4)) COLLATE utf8mb4_bin AND ${alias}.id > :connectionCursorId))`,
    {connectionCursorTitle: position.title, connectionCursorId: position.id});
    return query.select(`${alias}.id`, 'id')
        .andWhere(`LOWER(CONVERT(${alias}.title USING utf8mb4)) COLLATE utf8mb4_bin LIKE :connectionChoiceTitle ESCAPE '!'`, {connectionChoiceTitle: pattern})
        .orderBy(titleOrder).addOrderBy(`${alias}.id`)
        .limit(limit).getRawMany<Pick<PermissionConnectionRecord, 'id'>>();
}
