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

// src/backend/modules/database/services/EntityAdminService.ts
import {Brackets, Equal, In, type EntityManager, type FindOptionsWhere, type ObjectLiteral, type Repository, type SelectQueryBuilder, type WhereExpressionBuilder} from 'typeorm';
import type {Audience, EntityDescriptor, EntityPermissionQueryScope, PermData} from '../../../../types/PermissionTypes';
import type {CombEntityType, EntityType} from '../../../../types/UtilTypes';
import {AppDataSource} from '../dataSource';
import {EntityAdminAssignment as ACL} from '../entities/permissions/EntityAdminAssignment';
import {EntityPermissions} from '../entities/permissions/EntityPermissions';
import {EventRegistration} from '../entities/event/EventRegistration';
import {Event} from '../entities/event/Event';
import {PackingList} from '../entities/packing/PackingList';
import {lockEvent} from './EventService';
import type {PermissionCell} from '../../../../types/PermissionDraftTypes';
import type {PermissionResourceReference} from '../../../../types/PermissionPolicyTypes';
import type {PermissionAccessStorage, PermissionHeaderTarget, PermissionInputStorage, PermissionPolicyHandle, PermissionStoredDecision, PermissionStoredPolicy, PermissionWriteAction, PermissionWriteOptions} from '../../../../types/PermissionStorageTypes';
import type {ProfileReferenceFact} from '../../../../types/UserTypes';
import type {LockedArchiveContext} from '../../../../types/ArchiveTypes';
import {groupByUuid, uuidKey} from '../../lib/util';
import {PERMISSION_AUDIENCES} from '../../permissions/values';
import {PermissionPersonalPolicy} from '../entities/permissions/PermissionPersonalPolicy';
import {PermissionAudiencePolicy} from '../entities/permissions/PermissionAudiencePolicy';
import {PermissionPersonalDecision} from '../entities/permissions/PermissionPersonalDecision';
import {PermissionAudienceDecision} from '../entities/permissions/PermissionAudienceDecision';
import {PermissionGroup} from '../entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../entities/permissions/PermissionGroupMember';
import {PermissionGroupDecision} from '../entities/permissions/PermissionGroupDecision';
import {PermissionAcceptance} from '../entities/permissions/PermissionAcceptance';
import {normalizePermissionResource, readPermissionResourceRows, requirePermissionResource, requirePermissionWriteResource, withPermissionWriteResource, writePermissionCells} from './PermissionStorageService';
import {getRootEventColumn, getRootRepository, withLockedArchiveTarget} from './EntityLifecycleService';
import {assertProfileReferenceScope, lockIdentitySession, withProfileReferenceLocks} from './UserService';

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
    async function enter(manager: EntityManager, acquireRootLocks: () => Promise<T>): Promise<T> {
        if (options?.session) {
            const stored = await lockIdentitySession(manager, options.session.id);
            await options.session.validate(stored);
        }
        return withProfileReferenceLocks(manager, profileIds, async function retainReferences(facts) {
            profiles = facts;
            return acquireRootLocks();
        });
    }
    /** Bind root containment only after the actual source lock owner has completed its SQL phase. */
    async function write(manager: EntityManager, context: LockedArchiveContext): Promise<T> {
        return withPermissionWriteResource(manager, ref, () => action(manager, {...context, profileReferences: profiles}));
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
export async function getEntityPermissionInputs(entities: EntityDescriptor[], profileId?: string | null, manager: EntityManager = AppDataSource.manager) {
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
    /** Persist the unchanged grant only after its owning root coordination. */
    async function persistGrant(transaction: EntityManager): Promise<void> {
        const repo = transaction.getRepository(ACL);
        await repo.save(repo.create({entityType, entityId, profile: {id: profileId}, perms, createdBy: createdBy ?? null}));
    }
    return withEntityAclWrite(entityType, entityId, manager, persistGrant);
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
    /** Preserve the existing unique-key upsert on the coordinated connection. */
    async function persistGrant(transaction: EntityManager): Promise<void> {
        const repo = transaction.getRepository(ACL);
        await repo.upsert(
            repo.create({entityType, entityId, profile: {id: profileId}, perms}),
            ['entityType', 'entityId', 'profile']
        );
    }
    return withEntityAclWrite(entityType, entityId, manager, persistGrant);
}

/** Remove only the selected grant. Packing and Event writers coordinate
 * against the root so an authorized command's ACL evidence survives to commit;
 * target existence and direct/versioned diagnostics remain controller-owned. */
export async function removeAdmin(entityType: CombEntityType, entityId: string, profileId: string, manager: EntityManager = AppDataSource.manager): Promise<void> {
    /** Remove only this supplied grant after any owning root wait completes. */
    async function deleteGrant(transaction: EntityManager): Promise<void> {
        await transaction.getRepository(ACL).delete({entityType, entityId, profile: {id: profileId}});
    }
    return withEntityAclWrite(entityType, entityId, manager, deleteGrant);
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
    /** Retain zero masks and the existing matching-row update after coordination. */
    async function updateGrant(transaction: EntityManager): Promise<void> {
        await transaction.getRepository(ACL).update({entityType, entityId, profile: {id: profileId}}, {perms});
    }
    return withEntityAclWrite(entityType, entityId, manager, updateGrant);
}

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
    opts: {
        guest?: number;
        participant?: number;
        authenticated?: number;
        public?: number;
    },
    manager: EntityManager = AppDataSource.manager,
): Promise<void> {
    /** Compare and upsert only supplied changed audiences under one root fence. */
    async function persistDefaults(transaction: EntityManager): Promise<void> {
        const repo = transaction.getRepository(EntityPermissions);

        const rows: Array<{ entityType: CombEntityType; entityId: string; audience: Audience; perms: number }> = [];

        const push = (aud: Audience, mask: number | undefined) => {
            if (mask === undefined) return;                  // untouched if not provided
            rows.push({entityType, entityId, audience: aud, perms: mask});
        };

        push('guest', opts.guest);
        push('participant', opts.participant);
        push('authenticated', opts.authenticated);
        push('public', opts.public);

        if (!rows.length) return;

        // Compare current persisted rows inside the same manager before upserting.
        // This is persistence evidence, not a permission or body-validation decision.
        const current = await getDefaultPerms(entityType, entityId, transaction);
        const changedRows = rows.filter((row) => current[row.audience] !== row.perms);
        if (!changedRows.length) return;

        await repo.upsert(changedRows, {
            // matches UNIQUE(entity_type, entity_id, audience)
            conflictPaths: ['entityType', 'entityId', 'audience'],
            skipUpdateIfNoValuesChanged: true,
        });
    }
    return withEntityAclWrite(entityType, entityId, manager, persistDefaults);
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
    write: (manager: EntityManager) => Promise<T>): Promise<T> {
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

/** Preserve separate existing header ownership, tracking and creator attribution in the dormant target store. */
export async function ensurePermissionPolicy(manager: EntityManager, reference: PermissionResourceReference,
    selected: PermissionHeaderTarget, createdBy?: number): Promise<PermissionPolicyHandle> {
    const target = requirePermissionTarget(selected);
    const ref = await requirePermissionWriteResource(manager, reference);
    // Personal and audience numeric IDs can coincide; choose their actual repositories explicitly.
    if (target.kind === 'personal') {
        if (createdBy !== undefined && !Number.isSafeInteger(createdBy)) throw new TypeError('Creator attribution must be a numeric User identity');
        const repository = manager.getRepository(PermissionPersonalPolicy);
        const [profile] = assertProfileReferenceScope(manager, [target.profileId]);
        // Filtering the physical FK avoids a relation JOIN whose FOR UPDATE would
        // upgrade our shared Profile lock after taking the resource lock.
        let header = await repository.createQueryBuilder('policy')
            .where('policy.resource_type = :type AND policy.resource_id = :id AND policy.profile_id = :profileId',
                {type: ref.resourceType, id: ref.resourceId, profileId: profile!.id})
            .setLock('pessimistic_write').getOne();
        if (!header) {
            header = repository.create({...ref, profile: {id: profile!.id}, createdBy: createdBy ?? null});
            await repository.save(header);
        }
        return {kind: 'personal', id: header.id};
    }
    const repository = manager.getRepository(PermissionAudiencePolicy);
    const where = {...ref, audience: target.audience};
    let header = await repository.findOne({where, lock: {mode: 'pessimistic_write'}});
    if (!header) {
        header = repository.create(where);
        await repository.save(header);
    }
    return {kind: 'audience', id: header.id};
}

/** Persist selected cells through the same scalar writer as groups; Inherit never removes a header. */
export async function writePermissionDecisions(manager: EntityManager, ref: PermissionResourceReference,
    target: PermissionHeaderTarget, cells: readonly PermissionCell[]): Promise<void> {
    const header = await ensurePermissionPolicy(manager, ref, target);
    await writePermissionCells(manager, header, cells);
}

/** Explicit removal is scoped by the real root and selected subject, never by an ambiguous numeric ID. */
export async function removePermissionPolicy(manager: EntityManager, reference: PermissionResourceReference,
    selected: PermissionHeaderTarget): Promise<void> {
    const target = requirePermissionTarget(selected);
    const ref = await requirePermissionWriteResource(manager, reference);
    // Real header FKs retire only that subject's children. Unrelated sources and legacy evidence remain.
    if (target.kind === 'personal') {
        const [profile] = assertProfileReferenceScope(manager, [target.profileId]);
        await manager.getRepository(PermissionPersonalPolicy).createQueryBuilder().delete()
            .where('resource_type = :type AND resource_id = :id AND profile_id = :profileId',
                {type: ref.resourceType, id: ref.resourceId, profileId: profile!.id}).execute();
    } else await manager.getRepository(PermissionAudiencePolicy).delete({...ref, audience: target.audience});
}

/** Batch scalar rows only for already selected headers, keeping the two numeric namespaces separate. */
async function readPolicyDecisions(manager: EntityManager, kind: 'personal' | 'audience', ids: readonly number[], current: boolean): Promise<Map<number, PermissionStoredDecision[]>> {
    const repository = manager.getRepository<PermissionPersonalDecision | PermissionAudienceDecision>(kind === 'personal' ? PermissionPersonalDecision : PermissionAudienceDecision);
    const result = new Map<number, PermissionStoredDecision[]>();
    // No empty IN fallback, one query per bounded header batch, and no per-cell ORM fetches.
    for (let offset = 0; offset < ids.length; offset += 100) {
        const rows = await repository.find({where: {policyId: In(ids.slice(offset, offset + 100))},
            select: {policyId: true, capability: true, responsibility: true, value: true}, lock: current ? {mode: 'pessimistic_read'} : undefined});
        for (const row of rows) {
            const decisions = result.get(row.policyId) ?? [];
            decisions.push({capability: row.capability, responsibility: row.responsibility, value: row.value});
            result.set(row.policyId, decisions);
        }
    }
    return result;
}

/** Materialize only policy facts, not ORM tracking/navigation or issuer/recipient information. */
async function readStoredPolicies(manager: EntityManager, refs: readonly PermissionResourceReference[],
    profileId: string | null | undefined, current: boolean): Promise<{personal: PermissionStoredPolicy[][]; audiences: PermissionStoredPolicy[][]}> {
    const personal = profileId === null ? [] : await readPermissionResourceRows(manager, PermissionPersonalPolicy, refs,
        profileId === undefined ? undefined : query => query.andWhere('LOWER(stored.profile_id) = :recipientProfileId', {recipientProfileId: uuidKey(profileId)}), current);
    const audiences = await readPermissionResourceRows(manager, PermissionAudiencePolicy, refs, undefined, current);
    const [personalCells, audienceCells] = await Promise.all([
        readPolicyDecisions(manager, 'personal', personal.map(row => row.id), current),
        readPolicyDecisions(manager, 'audience', audiences.map(row => row.id), current),
    ]);
    const personalByResource = groupByUuid(personal, permissionResourceKey);
    const audienceByResource = groupByUuid(audiences, permissionResourceKey);
    // Preserve empty headers and fail malformed stored subjects rather than inventing an audience or dropping data.
    return {
        personal: refs.map(ref => (personalByResource.get(permissionResourceKey(ref)) ?? []).map(row => {
            if (!row.profileId) throw new Error('Stored personal policy has no Profile identity');
            return {kind: 'personal', id: row.id, target: {kind: 'personal', profileId: row.profileId}, decisions: personalCells.get(row.id) ?? []};
        })),
        audiences: refs.map(ref => (audienceByResource.get(permissionResourceKey(ref)) ?? []).map(row => ({
            kind: 'audience', id: row.id, target: {kind: 'audience', audience: row.audience}, decisions: audienceCells.get(row.id) ?? [],
        }))),
    };
}

/** One application key for exact polymorphic identity; UUID spelling never creates another resource. */
function permissionResourceKey(ref: PermissionResourceReference): string {
    return `${ref.resourceType}:${uuidKey(ref.resourceId)}`;
}

/** Normalize one requested set before any storage access. */
function permissionReferences(refs: readonly PermissionResourceReference[]): PermissionResourceReference[] {
    return [...new Map(refs.map(normalizePermissionResource).map(ref => [permissionResourceKey(ref), ref])).values()];
}

/** Read group decisions in bounded batches without transferring entity/navigation details to the feature. */
async function readGroupDecisions(manager: EntityManager, ids: readonly string[], current: boolean): Promise<Map<string, PermissionStoredDecision[]>> {
    const result = new Map<string, PermissionStoredDecision[]>();
    for (let offset = 0; offset < ids.length; offset += 100) {
        const rows = await manager.getRepository(PermissionGroupDecision).find({where: {groupId: In(ids.slice(offset, offset + 100))},
            select: {groupId: true, capability: true, responsibility: true, value: true}, lock: current ? {mode: 'pessimistic_read'} : undefined});
        // Group identity keys use the same UUID normalization as selected direct memberships.
        for (const row of rows) {
            const decisions = result.get(uuidKey(row.groupId)) ?? [];
            decisions.push({capability: row.capability, responsibility: row.responsibility, value: row.value});
            result.set(uuidKey(row.groupId), decisions);
        }
    }
    return result;
}

/** Share the exact Access projection between an owned snapshot and the existing source's locked connection. */
function permissionAccessReader(references: readonly PermissionResourceReference[], current: boolean): (manager: EntityManager) => Promise<PermissionAccessStorage[]> {
    const refs = permissionReferences(references);
    /** Full member rosters belong only to this explicit internal review contract, never ordinary evaluation. */
    async function read(manager: EntityManager): Promise<PermissionAccessStorage[]> {
        const policies = await readStoredPolicies(manager, refs, undefined, current);
        const groups = await readPermissionResourceRows(manager, PermissionGroup, refs, undefined, current);
        const decisions = await readGroupDecisions(manager, groups.map(row => row.id), current);
        const members: PermissionGroupMember[] = [];
        for (let offset = 0; offset < groups.length; offset += 100) {
            members.push(...await manager.getRepository(PermissionGroupMember).find({where: {groupId: In(groups.slice(offset, offset + 100).map(row => row.id))},
                select: {groupId: true, profileId: true}, lock: current ? {mode: 'pessimistic_read'} : undefined}));
        }
        const accepted = await readPermissionResourceRows(manager, PermissionAcceptance, refs, undefined, current);
        const groupsByResource = groupByUuid(groups, permissionResourceKey);
        const membersByGroup = groupByUuid(members, row => row.groupId);
        const acceptedByResource = groupByUuid(accepted, permissionResourceKey);
        // Explicit projection excludes links/tokens and accidental future ORM columns.
        return refs.map((resource, index) => ({resource, personal: policies.personal[index]!, audiences: policies.audiences[index]!,
            groups: (groupsByResource.get(permissionResourceKey(resource)) ?? []).map(group => ({id: group.id, name: group.name,
                memberProfileIds: (membersByGroup.get(uuidKey(group.id)) ?? []).map(member => member.profileId), decisions: decisions.get(uuidKey(group.id)) ?? []})),
            acceptedPairs: (acceptedByResource.get(permissionResourceKey(resource)) ?? []).map(pair => ({capability: pair.capability, responsibility: pair.responsibility})),
        }));
    }
    return read;
}

/** Share minimal queries without a second interpreter or a public caller-selected isolation mode. */
function permissionInputReader(references: readonly PermissionResourceReference[], profileId: string | null | undefined,
    current: boolean): (manager: EntityManager) => Promise<PermissionInputStorage[]> {
    const refs = permissionReferences(references);
    if (profileId !== undefined && profileId !== null && (typeof profileId !== 'string' || !profileId.length)) throw new TypeError('Profile identity is invalid');
    /** Root source metadata, local policy rows and direct memberships all use this one repeatable snapshot. */
    async function read(manager: EntityManager): Promise<PermissionInputStorage[]> {
        // Read recipient identity from the root-scoped child FKs themselves. A parent
        // lookup could be stale on a previously pinned snapshot; locking it here would
        // invert the command's Profile-before-root order. Case folding supports retained
        // binary-text UUID spelling without rewriting the real key or loading a roster.
        const recipient = profileId ? uuidKey(profileId) : null;
        const policies = await readStoredPolicies(manager, refs, recipient, current);
        const matchingGroups: {groupId: string; resourceType: string; resourceId: string}[] = [];
        // Filter membership in SQL before reading decisions: a large unrelated roster is never hydrated.
        if (recipient) {
            for (let offset = 0; offset < refs.length; offset += 100) {
                const query = manager.getRepository(PermissionGroup).createQueryBuilder('sourceGroup')
                    .innerJoin(PermissionGroupMember, 'member', 'member.group_id = sourceGroup.id AND LOWER(member.profile_id) = :profileId', {profileId: recipient})
                    .select('sourceGroup.id', 'groupId').addSelect('sourceGroup.resource_type', 'resourceType').addSelect('sourceGroup.resource_id', 'resourceId')
                    .where(refs.slice(offset, offset + 100));
                if (current) query.setLock('pessimistic_read');
                matchingGroups.push(...await query.getRawMany());
            }
        }
        const groupDecisions = await readGroupDecisions(manager, matchingGroups.map(row => row.groupId), current);
        const accepted = await readPermissionResourceRows(manager, PermissionAcceptance, refs, undefined, current);
        const roots = new Map<string, {ownerProfileId: string | null; eventId: string | null}>();
        // Read each actual host in bounded batches; Survey has no fabricated Event column.
        for (const references of groupByUuid(refs, ref => ref.resourceType).values()) {
            const type = references[0]!.resourceType;
            const repository = getRootRepository(manager, type);
            const column = getRootEventColumn(manager, type);
            for (let offset = 0; offset < references.length; offset += 100) {
                const query = repository.createQueryBuilder('root').select('root.id', 'id').addSelect('root.owner_id', 'ownerProfileId')
                    .addSelect(column ? `root.${column}` : 'NULL', 'eventId')
                    .where('root.id IN (:...ids)', {ids: references.slice(offset, offset + 100).map(ref => ref.resourceId)});
                if (current) query.setLock('pessimistic_read');
                const rows = await query.getRawMany<{id: string; ownerProfileId: string | null; eventId: string | null}>();
                for (const row of rows) roots.set(permissionResourceKey({resourceType: type, resourceId: row.id}), row);
            }
        }
        const groupsByResource = groupByUuid(matchingGroups, group => `${group.resourceType}:${uuidKey(group.resourceId)}`);
        const acceptedByResource = groupByUuid(accepted, permissionResourceKey);
        const result: PermissionInputStorage[] = [];
        // Index once before assembling each root; no repeated scan of every source for every requested resource.
        for (const [index, ref] of refs.entries()) {
            const root = roots.get(permissionResourceKey(ref));
            result.push({resource: ref, exists: !!root, ownerProfileId: root?.ownerProfileId ?? null, eventId: root?.eventId ?? null,
                personal: policies.personal[index]![0] ?? null, audiences: policies.audiences[index]!,
                groups: (groupsByResource.get(permissionResourceKey(ref)) ?? [])
                    .map(group => ({id: group.groupId, decisions: groupDecisions.get(uuidKey(group.groupId)) ?? []})),
                acceptedPairs: (acceptedByResource.get(permissionResourceKey(ref)) ?? []).map(pair => ({capability: pair.capability, responsibility: pair.responsibility})),
            });
        }
        return result;
    }
    return read;
}

/** Public snapshot reads own their isolation; any ambient transaction cannot silently weaken consistency. */
export function readPermissionAccess(references: readonly PermissionResourceReference[]): Promise<PermissionAccessStorage[]> {
    return AppDataSource.transaction('REPEATABLE READ', permissionAccessReader(references, false));
}

/** Minimum recipient sources omit all link secrets, other personal policies and unrelated membership rosters. */
export function readPermissionInputs(references: readonly PermissionResourceReference[], profileId?: string | null): Promise<PermissionInputStorage[]> {
    return AppDataSource.transaction('REPEATABLE READ', permissionInputReader(references, profileId, false));
}

/** Reuse the actual source operation's transaction and retain the selected real root before current reads. */
export async function readCurrentPermissionAccess(manager: EntityManager, reference: PermissionResourceReference): Promise<PermissionAccessStorage> {
    const ref = await requirePermissionResource(manager, reference);
    const rows = await permissionAccessReader([ref], true)(manager);
    return rows[0]!;
}

/** Current source facts bypass a pre-lock discovery snapshot without opening a second connection or lock plan. */
export async function readCurrentPermissionInputs(manager: EntityManager, reference: PermissionResourceReference,
    profileId?: string | null): Promise<PermissionInputStorage> {
    const ref = await requirePermissionResource(manager, reference);
    const rows = await permissionInputReader([ref], profileId, true)(manager);
    return rows[0]!;
}
