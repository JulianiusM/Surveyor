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
import {Brackets, In, type EntityManager, type ObjectLiteral, type Repository, type SelectQueryBuilder, type WhereExpressionBuilder} from 'typeorm';
import type {Audience, EntityDescriptor, EntityPermissionInputs, EntityPermissionQueryScope, PermData} from '../../../../types/PermissionTypes';
import type {CombEntityType, EntityType} from '../../../../types/UtilTypes';
import {AppDataSource} from '../dataSource';
import {EntityAdminAssignment as ACL} from '../entities/permissions/EntityAdminAssignment';
import {EntityPermissions} from '../entities/permissions/EntityPermissions';
import {EventRegistration} from '../entities/event/EventRegistration';
import {lockEvent, readEventMembershipInputs} from './EventService';
import {sqlIdentityEqual, sqlTextEqual, sqlUuidCandidate, sqlUuidEqual} from '../utils/textComparison';
import type {PermissionCell} from '../../../../types/PermissionDraftTypes';
import type {PermissionResourceReference} from '../../../../types/PermissionPolicyTypes';
import type {PermissionAccessStorage, PermissionHeaderTarget, PermissionInputStorage, PermissionPolicyHandle, PermissionStoredDecision, PermissionStoredPolicy, PermissionWriteAction, PermissionWriteOptions} from '../../../../types/PermissionStorageTypes';
import type {ProfileReferenceFact} from '../../../../types/UserTypes';
import type {LockedArchiveContext} from '../../../../types/ArchiveTypes';
import {groupByUuid, isUuidIdentity, sameUuid, uuidKey, UUID_IDENTITY_PATTERN} from '../../lib/util';
import {PERMISSION_AUDIENCES} from '../../permissions/values';
import {PermissionPersonalPolicy} from '../entities/permissions/PermissionPersonalPolicy';
import {PermissionAudiencePolicy} from '../entities/permissions/PermissionAudiencePolicy';
import {PermissionPersonalDecision} from '../entities/permissions/PermissionPersonalDecision';
import {PermissionAudienceDecision} from '../entities/permissions/PermissionAudienceDecision';
import {PermissionGroup} from '../entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../entities/permissions/PermissionGroupMember';
import {PermissionGroupDecision} from '../entities/permissions/PermissionGroupDecision';
import {PermissionAcceptance} from '../entities/permissions/PermissionAcceptance';
import {assertPermissionResourceQueryScope, assertPermissionResourceScope, normalizePermissionResource, permissionResourceCandidates, permissionResourcePhysicalId, permissionResourceWhere, PermissionStorageScopeError, readPermissionResourceRows, requirePermissionResource, requirePermissionWriteResource, withPermissionWriteResource, writePermissionCells} from './PermissionStorageService';
import {getRootEventColumn, getRootRepository, lockRootIdentity, resolveRootIdentityIds, RootIdentityScopeError, withLockedArchiveTarget} from './EntityLifecycleService';
import {assertLoadedProfileReference, assertProfileReferenceScope, getProfileReferences, isSameProfileReference, lockIdentitySession, profileReferencePredicate, withProfileReferenceLocks} from './UserService';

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
        // Preserve the feature's established missing-Root outcome. An absent
        // source never creates a write binding that could admit a later birth.
        if (!context.root) return action(manager, {...context, profileReferences: profiles});
        return withPermissionWriteResource(manager, {...ref, resourceId: context.root.id},
            () => action(manager, {...context, profileReferences: profiles}));
    }
    return withLockedArchiveTarget({type: ref.resourceType, id: ref.resourceId}, write, [...(options?.additionalEventIds ?? [])], enter);
}

/** Keep opaque/numeric item IDs exact while applying the shared UUID-case rule to UUID-shaped identities. */
function legacyIdPredicate(column: string, parameter: string, id: string): string {
    // This legacy field is CHAR(36). PAD_CHAR_TO_FULL_LENGTH exposes structural
    // ASCII-space padding; compare its ordinary logical CHAR value, never trim input.
    const stored = `RTRIM(${column})`;
    return isUuidIdentity(id) ? sqlUuidEqual(stored, parameter) : sqlTextEqual(stored, parameter);
}

/** Decode only legacy CHAR(36) transport padding, independent of the connection's SQL mode. */
function legacyCharId(value: string): string {
    return value.replace(/ +$/, '');
}

/** Apply paired legacy tuple identities without broad database-collation aliases or empty-scope fallback. */
function constrainLegacyTargets<T extends ObjectLiteral>(query: SelectQueryBuilder<T>,
    targets: readonly {entityType: CombEntityType; entityId: string}[], inspectCollationAliases = false): SelectQueryBuilder<T> {
    if (!targets.length) return query.andWhere('0');
    query.andWhere(new Brackets(where => {
        // Keep each kind/ID alternative complete and isolate its bound values;
        // later query conditions must constrain every selected tuple.
        for (const [index, target] of targets.entries()) {
            const type = `legacyType${index}`;
            const id = `legacyId${index}`;
            const identity = inspectCollationAliases
                ? isUuidIdentity(target.entityId) ? sqlUuidCandidate(`${query.alias}.entity_id`, `:${id}`) : `${query.alias}.entity_id = :${id}`
                : legacyIdPredicate(`${query.alias}.entity_id`, `:${id}`, target.entityId);
            const kind = inspectCollationAliases ? `${query.alias}.entity_type = :${type}`
                : `(${query.alias}.entity_type = :${type} AND ${sqlTextEqual(`${query.alias}.entity_type`, `:${type}`)})`;
            where.orWhere(`(${kind} AND ${identity})`,
                {[type]: target.entityType, [id]: target.entityId});
        }
    }));
    return query;
}

/** Build raw-FK grant evidence; optional roster hydration never determines whose grant is selected. */
function legacyGrantQuery(manager: EntityManager, profileId?: string, roster = false): SelectQueryBuilder<ACL> {
    const query = manager.getRepository(ACL).createQueryBuilder('legacyGrant');
    if (profileId !== undefined) query.andWhere(profileReferencePredicate(manager, 'legacyGrant.profile_id', ':legacyProfileId', ':legacyProfileUuidPattern'),
        {legacyProfileId: profileId, legacyProfileUuidPattern: UUID_IDENTITY_PATTERN});
    if (roster) query.leftJoinAndSelect('legacyGrant.profile', 'legacyProfile')
        .leftJoinAndSelect('legacyProfile.user', 'legacyUser').leftJoinAndSelect('legacyProfile.guest', 'legacyGuest');
    return query;
}

/** Refuse ambiguous logical grants and malformed raw FK evidence before returning masks or contact projections. */
async function readLegacyGrants(query: SelectQueryBuilder<ACL>, roster = false): Promise<ACL[]> {
    const entities = await query.getMany();
    const seen = new Set<string>();
    // Numeric parent IDs remain separate records. Equivalent resource/Profile
    // spellings cannot silently choose a survivor or recombine different masks.
    for (const row of entities) {
        row.entityId = legacyCharId(row.entityId);
        // NumericProfileBase's RelationId is hydrated from the parent raw FK,
        // independently of a possibly collation-expanded joined Profile key.
        const profileId = row.profileId;
        if (!isUuidIdentity(profileId) || roster && !row.profile) throw new PermissionStorageScopeError();
        if (roster) assertLoadedProfileReference(profileId, row.profile, () => new PermissionStorageScopeError());
        const key = JSON.stringify([row.entityType, uuidKey(row.entityId), uuidKey(profileId)]);
        if (seen.has(key)) throw new PermissionStorageScopeError();
        seen.add(key);
    }
    return entities;
}

/** Read actual default rows once, retaining explicit zero and rejecting duplicate logical audience owners. */
async function readLegacyDefaults(query: SelectQueryBuilder<EntityPermissions>): Promise<EntityPermissions[]> {
    const rows = await query.getMany();
    const seen = new Set<string>();
    for (const row of rows) {
        row.entityId = legacyCharId(row.entityId);
        const key = JSON.stringify([row.entityType, uuidKey(row.entityId), row.audience]);
        if (seen.has(key)) throw new PermissionStorageScopeError();
        seen.add(key);
    }
    return rows;
}

/** Inspect native unique-key collisions before any legacy write can target a retained alias. */
async function legacyGrantForWrite(manager: EntityManager, entityType: CombEntityType, entityId: string, profileId: string): Promise<ACL | null> {
    if (!isUuidIdentity(profileId)) throw new PermissionStorageScopeError();
    const query = constrainLegacyTargets(legacyGrantQuery(manager), [{entityType, entityId}], true)
        .andWhere(sqlUuidCandidate('legacyGrant.profile_id', ':writeProfileId'), {writeProfileId: profileId});
    const rows = await readLegacyGrants(query);
    for (const grant of rows) {
        if (grant.entityType !== entityType || uuidKey(grant.entityId) !== uuidKey(entityId) || !sameUuid(grant.profileId, profileId)) {
            throw new PermissionStorageScopeError();
        }
        // Broad inspection must retain a peer's evidence. Qualify any UUID-case
        // fallback before a PK-targeted update/removal can select that record.
        if (!await isSameProfileReference(manager, grant.profileId, profileId)) throw new PermissionStorageScopeError();
    }
    return rows[0] ?? null;
}

/** Resolve the admitted Profile's real FK spelling without introducing another identity or lock owner. */
async function legacyProfileForWrite(manager: EntityManager, profileId: string): Promise<string> {
    if (!isUuidIdentity(profileId)) throw new PermissionStorageScopeError();
    const [profile] = await getProfileReferences(manager, [profileId]);
    if (!profile) throw new PermissionStorageScopeError();
    return profile.id;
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
    // The absence sentinel is never a retained empty Profile/owner identity.
    if (!profileId) return query.where('0');
    query.setParameter('overviewUuidPattern', UUID_IDENTITY_PATTERN);
    // Group owner OR assignment before callers append conditions; an ID restriction must
    // apply to both membership routes, not only to the final side of the OR expression.
    query.where(new Brackets(where => {
        where.where(profileReferencePredicate(repo.manager, 'entity.owner_id', ':overviewProfileId', ':overviewUuidPattern'), {overviewProfileId: profileId});
        // Surveys deliberately remain owner-only; their peer features' ACLs do not apply.
        if (entityType !== 'survey') {
            // EXISTS answers membership without multiplying root rows through an ACL join.
            // Include both type and ID because assignments address several entity tables.
            const assignments = repo.manager.getRepository(ACL).createQueryBuilder('overviewAdmin')
                .select('1')
                // Root rows supply the key grammar: only actual UUIDs have case
                // equivalence. Decode structural legacy CHAR padding on storage.
                .where(sqlIdentityEqual('RTRIM(overviewAdmin.entity_id)', 'entity.id', ':overviewUuidPattern'))
                .setParameter('overviewUuidPattern', UUID_IDENTITY_PATTERN)
                .andWhere('overviewAdmin.entity_type = :overviewEntityType', {overviewEntityType: entityType})
                .andWhere(sqlTextEqual('overviewAdmin.entity_type', ':overviewEntityType'))
                .andWhere(profileReferencePredicate(repo.manager, 'overviewAdmin.profile_id', ':overviewProfileId', ':overviewUuidPattern'), {overviewProfileId: profileId});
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
        // Empty requested scope must never become an unrestricted permission-table read.
        return {individual: [], defaults: [], registrations: [], ownedEvents: []};
    }
    const individual: EntityPermissionInputs['individual'] = [];
    const defaults: EntityPermissionInputs['defaults'] = [];
    const registrations: EntityPermissionInputs['registrations'] = [];
    const ownedEvents: EntityPermissionInputs['ownedEvents'] = [];
    const eventIds = new Set<string>();
    // Target reads keep each kind/ID pair together so one kind cannot select
    // another kind's grants. A Set collapses repeated parent-Event membership inputs.
    for (const entity of entities) {
        if (entity.eventId) {
            eventIds.add(entity.eventId);
        }
    }

    // Bound tuple reads rather than issuing per-card queries. Raw grant FKs and
    // duplicate checks are shared with single reads and admitted roster projections.
    for (let offset = 0; offset < entities.length; offset += 100) {
        const targets = entities.slice(offset, offset + 100);
        const [grants, audiences] = await Promise.all([
            profileId ? readLegacyGrants(constrainLegacyTargets(legacyGrantQuery(manager, profileId), targets)) : [],
            readLegacyDefaults(constrainLegacyTargets(manager.getRepository(EntityPermissions).createQueryBuilder('legacyDefault'), targets)),
        ]);
        individual.push(...grants);
        defaults.push(...audiences);
    }
    const ids = [...eventIds];
    // The Event owner qualifies both actual sources against each requested
    // spelling. Returned IDs are cache keys, never prepared physical write keys;
    // only the engine decides how membership activates the subject's own mask.
    if (profileId) {
        const membership = await readEventMembershipInputs(profileId, ids, manager);
        registrations.push(...membership.registrations);
        ownedEvents.push(...membership.ownedEvents);
    }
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
        .select('1').where(sqlUuidCandidate('permissionAssignment.entity_id', `${alias}.id`))
        .andWhere('permissionAssignment.entity_type = :permissionEntityType')
        .andWhere(sqlUuidCandidate('permissionAssignment.profile_id', ':permissionProfileId'))
        .andWhere('(permissionAssignment.perms & :permissionMask) <> 0');
    const registrations = manager.getRepository(EventRegistration).createQueryBuilder('permissionRegistration')
        .select('1').where(sqlUuidCandidate('permissionRegistration.event_id', eventIdExpression))
        .andWhere(sqlUuidCandidate('permissionRegistration.profile_id', ':permissionProfileId'));
    const defaults = manager.getRepository(EntityPermissions).createQueryBuilder('permissionDefault')
        .select('1').where(sqlUuidCandidate('permissionDefault.entity_id', `${alias}.id`))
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
            where.orWhere(sqlUuidCandidate(`${alias}.owner_id`, ':permissionProfileId'));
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
        if (await legacyGrantForWrite(transaction, entityType, entityId, profileId)) throw new PermissionStorageScopeError();
        const actualProfileId = await legacyProfileForWrite(transaction, profileId);
        await repo.save(repo.create({entityType, entityId: uuidKey(entityId), profile: {id: actualProfileId}, perms, createdBy: createdBy ?? null}));
    }
    return withEntityAclWrite(entityType, entityId, manager, persistGrant);
}

/** Remove only the selected grant. Packing and Event writers coordinate
 * against the root so an authorized command's ACL evidence survives to commit;
 * target existence and direct/versioned diagnostics remain controller-owned. */
export async function removeAdmin(entityType: CombEntityType, entityId: string, profileId: string, manager: EntityManager = AppDataSource.manager): Promise<void> {
    /** Remove only this supplied grant after any owning root wait completes. */
    async function deleteGrant(transaction: EntityManager): Promise<void> {
        const existing = await legacyGrantForWrite(transaction, entityType, entityId, profileId);
        if (existing) await transaction.getRepository(ACL).delete(existing.id);
    }
    return withEntityAclWrite(entityType, entityId, manager, deleteGrant);
}

/** Load roster evidence through the caller's manager for an admitted setup
 * projection. The controller determines which profile fields may leave the server. */
export async function listAdmins(entityType: CombEntityType, entityId: string, manager: EntityManager = AppDataSource.manager) {
    // The admitted controller needs both account/guest associations for roster
    // presentation. Single-target mask reads avoid these joins via getAdminGrant.
    return readLegacyGrants(constrainLegacyTargets(legacyGrantQuery(manager, undefined, true), [{entityType, entityId}]), true);
}

/** Read one authored grant without loading the administrator roster or profile data.
 * Null distinguishes an absent assignment from an explicitly stored zero mask. */
export async function getAdminGrant(entityType: CombEntityType, entityId: string, profileId: string, manager: EntityManager = AppDataSource.manager) {
    if (!isUuidIdentity(profileId)) return null;
    const rows = await readLegacyGrants(constrainLegacyTargets(legacyGrantQuery(manager, profileId), [{entityType, entityId}]));
    return rows[0] ?? null;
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
        const existing = await legacyGrantForWrite(transaction, entityType, entityId, profileId);
        if (existing) await transaction.getRepository(ACL).update(existing.id, {perms});
    }
    return withEntityAclWrite(entityType, entityId, manager, updateGrant);
}

export async function isAdmin(entityType: CombEntityType, entityId: string, profileId: string) {
    return await getAdminGrant(entityType, entityId, profileId) !== null;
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
    const rows = await readLegacyDefaults(constrainLegacyTargets(manager.getRepository(EntityPermissions).createQueryBuilder('legacyDefault'),
        [{entityType, entityId}]));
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
 * Native unchanged-value upserts retain no-op metadata without trusting an older read snapshot.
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
    /** Inspect identities and upsert only supplied audiences under one root fence. */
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

        // Inspect persisted tuple evidence through the same manager before upserting.
        // This snapshot determines physical keys, never whether to skip a submitted mask.
        const current = await readLegacyDefaults(constrainLegacyTargets(repo.createQueryBuilder('legacyDefault'),
            [{entityType, entityId}], true).andWhere('legacyDefault.audience IN (:...writeAudiences)', {writeAudiences: rows.map(row => row.audience)}));
        if (current.some(row => row.entityType !== entityType || uuidKey(row.entityId) !== uuidKey(entityId))) throw new PermissionStorageScopeError();
        const byAudience = new Map(current.map(row => [row.audience, row]));
        const storedRows = rows.map(row => {
            const existing = byAudience.get(row.audience);
            return {...row, entityType: existing?.entityType ?? row.entityType, entityId: existing?.entityId ?? uuidKey(row.entityId)};
        });

        // No runtime writer deletes or rekeys these tuples. Preserve the original
        // single bulk statement and its concurrent-insert/atomicity behavior; omit
        // numeric IDs and tracking from payloads even when retaining source casing.
        // Every supplied mask reaches the current native write. An older RR
        // snapshot may agree with a request while a concurrent writer does not.
        await repo.upsert(storedRows, {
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
    if (!isUuidIdentity(profileId)) return [];
    const query = legacyGrantQuery(AppDataSource.manager, profileId)
        .andWhere('legacyGrant.entity_type = :legacyEntityType', {legacyEntityType: entityType})
        .andWhere(sqlTextEqual('legacyGrant.entity_type', ':legacyEntityType'));
    // Duplicate identity is checked before filtering masks: a zero-mask alias
    // cannot disappear and leave an arbitrary nonzero survivor in discovery.
    return (await readLegacyGrants(query)).filter(row => ((row.perms & mask) >>> 0) === mask).map(row => row.entityId);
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

    let physicalId = id;
    let preparedExisting = false;
    let identityFailure: {error: unknown} | undefined;
    if (!active) {
        // Resolve only the physical key before the fresh default-RR transaction
        // checks out its connection. This plain read cannot authorize the write.
        try {
            const [resolved] = await resolveRootIdentityIds(manager, type, [id]);
            physicalId = resolved ?? uuidKey(id);
            preparedExisting = resolved !== undefined;
        } catch (error) {
            identityFailure = {error};
        }
    }

    /** Retain the correct root until the same connection completes its ACL write. */
    async function persistAcl(transaction: EntityManager): Promise<T> {
        // Discovery failures remain at this existing Root stage. An active caller
        // already supplies its prepared key; no RR snapshot or pooled lookup is added.
        if (identityFailure) throw identityFailure.error;
        const lockedId = type === 'event' ? (await lockEvent(transaction, physicalId))?.id
            : await lockRootIdentity(transaction, {type: 'packing', id: physicalId});
        // A known physical root lost before its current lock cannot justify an
        // orphan write or an unfenced replacement at another spelling.
        if (preparedExisting && !lockedId) throw new RootIdentityScopeError();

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
        const headers = await manager.getRepository(PermissionPersonalPolicy).createQueryBuilder('policy')
            .where(permissionResourceWhere(ref)).andWhere('policy.profile_id = :profileId', {profileId: profile!.id})
            .setLock('pessimistic_write').limit(2).getMany();
        assertUniquePolicyHeaders(headers, row => uuidKey(row.profileId));
        const header = headers[0] ?? null;
        if (headers.some(row => !sameUuid(row.profileId, profile!.id))) throw new PermissionStorageScopeError();
        return header;
    }
    const headers = await manager.getRepository(PermissionAudiencePolicy).find({
        where: {...permissionResourceWhere(ref), audience: target.audience}, lock: {mode: 'pessimistic_write'}, take: 2,
    });
    assertUniquePolicyHeaders(headers, row => row.audience);
    const header = headers[0] ?? null;
    if (headers.some(row => row.audience !== target.audience)) throw new PermissionStorageScopeError();
    return header;
}

/** Preserve separate existing header ownership, tracking and creator attribution in the dormant target store. */
export async function ensurePermissionPolicy(manager: EntityManager, reference: PermissionResourceReference,
    selected: PermissionHeaderTarget, createdBy?: number): Promise<PermissionPolicyHandle> {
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
        const header = repository.create({...ref, profile: {id: profile!.id}, createdBy: createdBy ?? null});
        await repository.save(header);
        return {kind: 'personal', id: header.id};
    }
    const repository = manager.getRepository(PermissionAudiencePolicy);
    const header = repository.create({...ref, audience: target.audience});
    await repository.save(header);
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
    // Select the exact physical parent first; deleting by its numeric PK cannot
    // expand to unsupported resource/subject aliases under a text collation.
    const header = await findPermissionPolicy(manager, ref, target);
    if (!header) return;
    const entity = target.kind === 'personal' ? PermissionPersonalPolicy : PermissionAudiencePolicy;
    await manager.getRepository(entity).delete(header.id);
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

/** Reject duplicate logical headers, including empty owners with different physical UUID spellings. */
function assertUniquePolicyHeaders<Row extends PermissionResourceReference>(rows: readonly Row[], subject: (row: Row) => string): void {
    const seen = new Set<string>();
    // Physical uniqueness under binary collation need not establish the application's
    // resource/subject identity. Count headers themselves, not their decision rows.
    for (const row of rows) {
        const key = `${permissionResourceKey(row)}:${subject(row)}`;
        if (seen.has(key)) throw new PermissionStorageScopeError();
        seen.add(key);
    }
}

/** Materialize only policy facts, not ORM tracking/navigation or issuer/recipient information. */
async function readStoredPolicies(manager: EntityManager, refs: readonly PermissionResourceReference[],
    profileId: string | null | undefined, current: boolean): Promise<{personal: PermissionStoredPolicy[][]; audiences: PermissionStoredPolicy[][]}> {
    const personal = profileId === null ? [] : await readPermissionResourceRows(manager, PermissionPersonalPolicy, refs,
        profileId === undefined ? undefined : query => query.andWhere('LOWER(stored.profile_id) = :recipientProfileId', {recipientProfileId: uuidKey(profileId)}), current);
    const audiences = await readPermissionResourceRows(manager, PermissionAudiencePolicy, refs, undefined, current);
    assertUniquePolicyHeaders(personal, row => uuidKey(row.profileId));
    assertUniquePolicyHeaders(audiences, row => row.audience);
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
        const batch = ids.slice(offset, offset + 100);
        const parentIds = new Set(batch.map(uuidKey));
        const rows = await manager.getRepository(PermissionGroupDecision).find({where: {groupId: In(batch)},
            select: {groupId: true, capability: true, responsibility: true, value: true}, lock: current ? {mode: 'pessimistic_read'} : undefined});
        // Group identity keys use the same UUID normalization as selected direct memberships.
        for (const row of rows) {
            // Collation-expanded FK spellings must not disappear into another map bucket and silently lose a Deny.
            if (!parentIds.has(uuidKey(row.groupId))) throw new PermissionStorageScopeError();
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
            const ids = groups.slice(offset, offset + 100).map(row => row.id);
            const expected = new Set(ids.map(uuidKey));
            const rows = await manager.getRepository(PermissionGroupMember).find({where: {groupId: In(ids)},
                select: {groupId: true, profileId: true}, lock: current ? {mode: 'pessimistic_read'} : undefined});
            if (rows.some(row => !expected.has(uuidKey(row.groupId)) || !isUuidIdentity(row.profileId))) throw new PermissionStorageScopeError();
            members.push(...rows);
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
    const sourceKeys = new Map(references.map(reference => [permissionResourceKey(normalizePermissionResource(reference)), reference.resourceId]));
    if (profileId !== undefined && profileId !== null && (typeof profileId !== 'string' || !profileId.length)) throw new TypeError('Profile identity is invalid');
    /** Root source metadata, local policy rows and direct memberships all use this one repeatable snapshot. */
    async function read(manager: EntityManager): Promise<PermissionInputStorage[]> {
        // Read recipient identity from the root-scoped child FKs themselves. A parent
        // lookup could be stale on a previously pinned snapshot; locking it here would
        // invert the command's Profile-before-root order. Case folding supports retained
        // binary-text UUID spelling without rewriting the real key or loading a roster.
        const recipient = profileId ? uuidKey(profileId) : null;
        const policies = await readStoredPolicies(manager, refs, recipient, current);
        const matchingGroups: {groupId: string; resourceType: string; resourceId: string; memberProfileId: string; memberGroupId: string}[] = [];
        // Filter membership in SQL before reading decisions: a large unrelated roster is never hydrated.
        if (recipient) {
            for (let offset = 0; offset < refs.length; offset += 100) {
                const batch = refs.slice(offset, offset + 100);
                const query = manager.getRepository(PermissionGroup).createQueryBuilder('sourceGroup')
                    .innerJoin(PermissionGroupMember, 'member', 'member.group_id = sourceGroup.id AND LOWER(member.profile_id) = :profileId', {profileId: recipient})
                    .select('sourceGroup.id', 'groupId').addSelect('sourceGroup.resource_type', 'resourceType').addSelect('sourceGroup.resource_id', 'resourceId')
                    .addSelect('member.profile_id', 'memberProfileId').addSelect('member.group_id', 'memberGroupId')
                    .where(permissionResourceCandidates(batch));
                if (current) query.setLock('pessimistic_read');
                await assertPermissionResourceQueryScope(query, batch);
                const rows = await query.getRawMany<{groupId: string; resourceType: string; resourceId: string; memberProfileId: string; memberGroupId: string}>();
                // Recipient-only joins still require the same physical scope guard as ordinary resource reads.
                assertPermissionResourceScope(rows, batch);
                if (rows.some(row => uuidKey(row.memberProfileId) !== recipient || uuidKey(row.memberGroupId) !== uuidKey(row.groupId))) {
                    throw new PermissionStorageScopeError();
                }
                matchingGroups.push(...rows);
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
                const batch = references.slice(offset, offset + 100);
                let ids: readonly string[] = batch.map(ref => current
                    ? permissionResourcePhysicalId(manager, {...ref, resourceId: sourceKeys.get(permissionResourceKey(ref)) ?? ref.resourceId}) : ref.resourceId);
                if (!current) {
                    // Plain P3 sources may resolve retained binary UUID spelling,
                    // but only physical keys cross the generic boundary. This
                    // owner retains its minimal owner/relationship projection.
                    ids = await resolveRootIdentityIds(manager, type, ids);
                    if (!ids.length) continue;
                }
                const query = repository.createQueryBuilder('root').select('root.id', 'id').addSelect('root.owner_id', 'ownerProfileId')
                    .addSelect(column ? `root.${column}` : 'NULL', 'eventId')
                    .where('root.id IN (:...ids)', {ids});
                if (current) query.setLock('pessimistic_read');
                const rows = await query.getRawMany<{id: string; ownerProfileId: string | null; eventId: string | null}>();
                if (rows.some(row => !batch.some(ref => sameUuid(row.id, ref.resourceId)))) throw new PermissionStorageScopeError();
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

/** Reuse the same minimal reader within a caller-owned snapshot spanning domain and policy facts. */
export function readPermissionInputsOnManager(manager: EntityManager, references: readonly PermissionResourceReference[],
    profileId?: string | null): Promise<PermissionInputStorage[]> {
    // The source operation owns isolation; this adapter adds neither locks nor another connection.
    return permissionInputReader(references, profileId, false)(manager);
}

/** Reuse the source transaction and retain its prepared physical Root key before current reads.
 * Outside an admitted write binding, reference.resourceId must carry the source-selected spelling
 * on retained text storage. The RC/pre-BEGIN entry resolves logical IDs; this current primitive
 * neither discovers through an older RR snapshot nor borrows another connection. */
export async function readCurrentPermissionAccess(manager: EntityManager, reference: PermissionResourceReference): Promise<PermissionAccessStorage> {
    const ref = await requirePermissionResource(manager, reference);
    const rows = await permissionAccessReader([ref], true)(manager);
    return rows[0]!;
}

/** Read current facts using the source-prepared physical Root key or the admitted write binding.
 * The source entry resolves logical IDs at its RC/pre-BEGIN stage. Outside that binding, callers
 * retain the actual stored reference spelling; this primitive cannot discover an unknown spelling
 * through an already pinned RR view and never opens a second connection or lock plan. */
export async function readCurrentPermissionInputs(manager: EntityManager, reference: PermissionResourceReference,
    profileId?: string | null): Promise<PermissionInputStorage> {
    await requirePermissionResource(manager, reference);
    const rows = await permissionInputReader([reference], profileId, true)(manager);
    return rows[0]!;
}
