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
import {getEventParticipationQuery, getEventRegistrationSourceQuery, lockEvent, readEventMembershipInputs} from './EventService';
import {sqlCoercibleText, sqlIdentityCandidate, sqlIdentityEqual, sqlIdentityKey, sqlTextBytes, sqlTextEqual, sqlUuidCandidate, sqlUuidEqual, sqlUuidLowerCandidate} from '../utils/textComparison';
import {composedSubquery} from './QueryCompositionService';
import type {ExistingPolicyRecord, PermissionCompiledInputStorage, PermissionCompiledPolicySource, PermissionCompiledReadTemplate, PermissionCompiledSourceRead,
    PermissionCompiledSourceRow, PermissionCompiledSourceTransportRow, PermissionCompiledWordColumn, PreparedPolicyRecord} from '../../../../types/PermissionCompiledTypes';
import type {PermissionAudience, PermissionResourceReference} from '../../../../types/PermissionPolicyTypes';
import type {PermissionAccessStorage, PermissionGroupSourceRow, PermissionHeaderTarget, PermissionInputStorage, PermissionPolicyDataSourceRow, PermissionPolicyHandle, PermissionPolicySourceRow, PermissionStoredPolicy, PermissionWriteAction, PermissionWriteOptions} from '../../../../types/PermissionStorageTypes';
import type {ProfileReferenceFact} from '../../../../types/UserTypes';
import type {LockedArchiveContext} from '../../../../types/ArchiveTypes';
import {groupByUuid, isUuidIdentity, sameUuid, uuidKey, UUID_IDENTITY_PATTERN} from '../../lib/util';
import {PERMISSION_AUDIENCES} from '../../permissions/values';
import {PermissionPersonalPolicy} from '../entities/permissions/PermissionPersonalPolicy';
import {PermissionAudiencePolicy} from '../entities/permissions/PermissionAudiencePolicy';
import {PermissionPolicyColumns} from '../entities/abstract/PermissionRecord';
import {PermissionGroup} from '../entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../entities/permissions/PermissionGroupMember';
import {PermissionAcceptance} from '../entities/permissions/PermissionAcceptance';
import {assertPermissionResourceQueryScope, assertPermissionResourceScope, normalizePermissionResource, permissionCanonicalDocument, permissionCompiledFrame, permissionPreparedColumns, permissionResourceCandidates, permissionResourcePhysicalId, permissionResourceWhere, PermissionStorageScopeError, readPermissionResourceRows, requirePermissionResource, requirePermissionWriteResource, withPermissionWriteResource} from './PermissionStorageService';
import {getRootEventColumn, getRootRepository, lockRootIdentity, resolveRootIdentityIds, rootIdentityWhere, RootIdentityScopeError, withLockedArchiveTarget} from './EntityLifecycleService';
import {assertLoadedProfileReference, assertProfileReferenceScope, getProfileIdentityQuery, getProfileReferences, isSameProfileReference,
    lockIdentitySession, profileReferencePredicate, ProfileReferenceScopeError, withProfileReferenceLocks} from './UserService';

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
    selected: PermissionHeaderTarget): Promise<ExistingPolicyRecord | null> {
    const target = requirePermissionTarget(selected);
    const ref = await requirePermissionWriteResource(manager, reference);
    const row = await findPermissionPolicy(manager, ref, target);
    if (!row) return null;
    return {parent: {kind: target.kind, id: row.id}, canonical: permissionCanonicalDocument(row.policyData?.canonical),
        compiled: permissionCompiledFrame(row.policyData)};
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

/** Reject duplicate logical headers, including empty owners with different physical UUID spellings. */
function assertUniquePolicyHeaders<Row extends PermissionResourceReference>(rows: readonly Row[], subject: (row: Row) => string): void {
    const seen = new Set<string>();
    for (const row of rows) {
        // Physical uniqueness can be weaker than the application's conditional UUID identity.
        const key = permissionResourceKey(row) + ':' + subject(row);
        if (seen.has(key)) throw new PermissionStorageScopeError();
        seen.add(key);
    }
}

/** Select inline words explicitly; ordinary reads never transfer the potentially large canonical document. */
function selectPolicyData<T extends ObjectLiteral>(query: SelectQueryBuilder<T>, alias: string, canonical: boolean): void {
    query.addSelect(alias + '.policy_layout', 'layout');
    for (let word = 0; word < 6; word++) {
        query.addSelect(alias + '.allow_' + word, 'allow' + word);
        query.addSelect(alias + '.deny_' + word, 'deny' + word);
    }
    if (canonical) query.addSelect(alias + '.policy_json', 'canonical');
}

/** Reconstitute physical columns only; catalogue and source precedence remain feature-owned. */
function sourceFrame(row: PermissionPolicyDataSourceRow) {
    return permissionCompiledFrame(Object.assign(new PermissionPolicyColumns(), row));
}

/** Read each actual numeric policy once, retaining empty rows, exact subjects and per-reference alias refusal. */
async function readInlinePolicyRows(manager: EntityManager, kind: 'personal' | 'audience',
    refs: readonly PermissionResourceReference[], profileId: string | null | undefined, current: boolean,
    canonical: boolean): Promise<PermissionPolicySourceRow[]> {
    const headers = new Map<number, PermissionPolicySourceRow>();
    if (kind === 'personal' && profileId === null) return [];
    const entity = kind === 'personal' ? PermissionPersonalPolicy : PermissionAudiencePolicy;
    for (let offset = 0; offset < refs.length; offset += 100) {
        const batch = refs.slice(offset, offset + 100);
        const query = manager.getRepository(entity).createQueryBuilder('stored')
            .select('stored.id', 'id').addSelect('stored.resource_type', 'resourceType')
            .addSelect('stored.resource_id', 'resourceId')
            .addSelect(kind === 'personal' ? 'stored.profile_id' : 'NULL', 'profileId')
            .addSelect(kind === 'audience' ? 'stored.audience' : 'NULL', 'audience')
            .where(permissionResourceCandidates(batch, current));
        selectPolicyData(query, 'stored', canonical);
        if (kind === 'personal' && profileId !== undefined) {
            // Preserve the established locking predicate. Plain native UUID reads keep their indexed candidate.
            const subject = !current && isUuidIdentity(profileId)
                ? sqlUuidLowerCandidate('stored.profile_id', ':recipientProfileId') : 'LOWER(stored.profile_id) = :recipientProfileId';
            query.andWhere(subject, {recipientProfileId: uuidKey(profileId!)});
        }
        if (current) query.setLock('pessimistic_read');
        await assertPermissionResourceQueryScope(query, batch, current);
        const rows = await query.getRawMany<PermissionPolicySourceRow>();
        assertPermissionResourceScope(rows, batch);
        for (const row of rows) {
            if (kind === 'personal' && (!row.profileId || profileId !== undefined && !sameUuid(row.profileId, profileId!))
                || kind === 'audience' && row.audience === null) throw new PermissionStorageScopeError();
            // Empty policies require complete physical frames, never invented zero masks.
            sourceFrame(row);
            headers.set(row.id, row);
        }
    }
    const rows = [...headers.values()];
    assertUniquePolicyHeaders(rows, row => kind === 'personal' ? uuidKey(row.profileId!) : row.audience!);
    return rows;
}

/** Preserve selected subjects without merging personal and audience numeric namespaces. */
function inlinePolicyTarget(kind: 'personal' | 'audience', row: PermissionPolicySourceRow): PermissionHeaderTarget {
    return kind === 'personal' ? {kind, profileId: row.profileId!} : {kind, audience: row.audience!};
}

/** Canonical editor/current projections retain finite cells; DBAL does not compile their meaning. */
async function readStoredPolicies(manager: EntityManager, refs: readonly PermissionResourceReference[],
    profileId: string | null | undefined, current: boolean): Promise<{personal: PermissionStoredPolicy[][]; audiences: PermissionStoredPolicy[][]}> {
    const personal = await readInlinePolicyRows(manager, 'personal', refs, profileId, current, true);
    const audiences = await readInlinePolicyRows(manager, 'audience', refs, profileId, current, true);
    const personalByResource = groupByUuid(personal, permissionResourceKey);
    const audienceByResource = groupByUuid(audiences, permissionResourceKey);
    function project(kind: 'personal' | 'audience', row: PermissionPolicySourceRow): PermissionStoredPolicy {
        return {kind, id: row.id, target: inlinePolicyTarget(kind, row),
            decisions: permissionCanonicalDocument(row.canonical).cells};
    }
    return {
        personal: refs.map(ref => (personalByResource.get(permissionResourceKey(ref)) ?? []).map(row => project('personal', row))),
        audiences: refs.map(ref => (audienceByResource.get(permissionResourceKey(ref)) ?? []).map(row => project('audience', row))),
    };
}

/** Read only the recipient's actual Group/member bindings and inline policies, never the Group roster. */
async function readRecipientGroupRows(manager: EntityManager, refs: readonly PermissionResourceReference[],
    recipient: string | null, current: boolean, canonical: boolean): Promise<PermissionGroupSourceRow[]> {
    if (!recipient) return [];
    const selected = new Map<string, PermissionGroupSourceRow>();
    const physicalIds = new Map<string, string>();
    const subject = !current && isUuidIdentity(recipient) ? sqlUuidLowerCandidate('member.profile_id', ':profileId')
        : 'LOWER(member.profile_id) = :profileId';
    for (let offset = 0; offset < refs.length; offset += 100) {
        const batch = refs.slice(offset, offset + 100);
        const query = manager.getRepository(PermissionGroup).createQueryBuilder('sourceGroup')
            .innerJoin(PermissionGroupMember, 'member', 'member.group_id = sourceGroup.id AND ' + subject, {profileId: recipient})
            .select('sourceGroup.id', 'groupId').addSelect('sourceGroup.resource_type', 'resourceType')
            .addSelect('sourceGroup.resource_id', 'resourceId').addSelect('member.profile_id', 'memberProfileId')
            .addSelect('member.group_id', 'memberGroupId').where(permissionResourceCandidates(batch, current));
        selectPolicyData(query, 'sourceGroup', canonical);
        if (current) query.setLock('pessimistic_read');
        await assertPermissionResourceQueryScope(query, batch, current);
        const rows = await query.getRawMany<PermissionGroupSourceRow>();
        assertPermissionResourceScope(rows, batch);
        for (const row of rows) {
            retainPermissionGroupIdentity(physicalIds, row.groupId);
            // Prove the raw FK against its actual returned parent, not a global selected-ID set.
            if (uuidKey(row.memberProfileId) !== recipient || !sameUuid(row.memberGroupId, row.groupId)) {
                throw new PermissionStorageScopeError();
            }
            sourceFrame(row);
            // Every raw membership is proved above; equivalent memberships still name one actual policy.
            selected.set(row.groupId, row);
        }
    }
    return [...selected.values()];
}

/** Refuse competing physical owners only within the actual selected group scope. */
function retainPermissionGroupIdentity(physicalIds: Map<string, string>, id: string): void {
    // A selected empty owner is incomplete evidence even without decisions.
    // Preserve nonempty opaque text, including spaces, without a new UUID gate.
    if (typeof id !== 'string' || id.length === 0) throw new PermissionStorageScopeError();
    const key = uuidKey(id);
    const previous = physicalIds.get(key);
    // Repeated joined cells/members of one physical group are harmless; a
    // UUID-case companion is a different owner and must never contribute cells.
    if (previous !== undefined && previous !== id) throw new PermissionStorageScopeError();
    physicalIds.set(key, id);
}

/** Validate only selected physical group owners across a complete local/associated-Event source scope. */
export function assertPermissionGroupIdentityScope(ids: readonly string[]): void {
    const physicalIds = new Map<string, string>();
    // Repeated references to the same physical Event group remain one owner.
    // This assertion queries no global namespace and grants no authority.
    for (const id of ids) retainPermissionGroupIdentity(physicalIds, id);
}

/** One application key for exact polymorphic identity; UUID spelling never creates another resource. */
function permissionResourceKey(ref: PermissionResourceReference): string {
    return `${ref.resourceType}:${uuidKey(ref.resourceId)}`;
}

/** Normalize one requested set before any storage access. */
function permissionReferences(refs: readonly PermissionResourceReference[]): PermissionResourceReference[] {
    return [...new Map(refs.map(normalizePermissionResource).map(ref => [permissionResourceKey(ref), ref])).values()];
}

/** Read actual root facts through the shared identity proof for canonical and compiled projections. */
async function readPermissionRootFacts(manager: EntityManager, refs: readonly PermissionResourceReference[],
    sourceKeys: ReadonlyMap<string, string>, current: boolean): Promise<Map<string, {ownerProfileId: string | null; eventId: string | null}>> {
    const roots = new Map<string, {ownerProfileId: string | null; eventId: string | null}>();
    // Read each actual host in bounded batches; Survey has no fabricated Event column.
    for (const references of groupByUuid(refs, ref => ref.resourceType).values()) {
        const type = references[0]!.resourceType;
        const repository = getRootRepository(manager, type);
        const column = getRootEventColumn(manager, type);
        for (let offset = 0; offset < references.length; offset += 100) {
            const batch = references.slice(offset, offset + 100);
            const ids: readonly string[] = batch.map(ref => current
                ? permissionResourcePhysicalId(manager, {...ref, resourceId: sourceKeys.get(permissionResourceKey(ref)) ?? ref.resourceId}) : ref.resourceId);
            const query = repository.createQueryBuilder('root').select('root.id', 'id').addSelect('root.owner_id', 'ownerProfileId')
                .addSelect(column ? `root.${column}` : 'NULL', 'eventId')
                .where(current ? 'root.id IN (:...ids)' : rootIdentityWhere(ids), current ? {ids} : undefined);
            if (current) query.setLock('pessimistic_read');
            else {
                // The logical resolver and the subsequent physical IN read
                // used to be separate statements. Keep both scopes visible:
                // each exact root supplies facts, while its ordinary physical
                // equality still exposes a malformed CI-expanded candidate.
                query.leftJoin(repository.metadata.target, 'physicalCandidate', 'physicalCandidate.id = root.id')
                    .addSelect('physicalCandidate.id', 'physicalCandidateId');
            }
            const rows = await query.getRawMany<{id: string; ownerProfileId: string | null; eventId: string | null; physicalCandidateId?: string}>();
            const physicalIds = new Map<string, string>();
            for (const row of rows) {
                if (!batch.some(ref => sameUuid(row.id, ref.resourceId))
                    || row.physicalCandidateId !== undefined && !batch.some(ref => sameUuid(row.physicalCandidateId, ref.resourceId))) {
                    throw new PermissionStorageScopeError();
                }
                const key = permissionResourceKey({resourceType: type, resourceId: row.id});
                const previous = physicalIds.get(key);
                // Joined repetition is one physical root; two UUID-case
                // spellings remain ambiguous before owner/relationship use.
                if (!current && previous !== undefined && previous !== row.id) throw new RootIdentityScopeError();
                physicalIds.set(key, row.id);
                roots.set(key, row);
            }
        }
    }
    return roots;
}

/** Share the Access projection between an owned snapshot and the existing source's locked connection. */
function permissionAccessReader(references: readonly PermissionResourceReference[], current: boolean): (manager: EntityManager) => Promise<PermissionAccessStorage[]> {
    const refs = permissionReferences(references);
    async function read(manager: EntityManager): Promise<PermissionAccessStorage[]> {
        const policies = await readStoredPolicies(manager, refs, undefined, current);
        const groups = await readPermissionResourceRows(manager, PermissionGroup, refs, undefined, current);
        assertPermissionGroupIdentityScope(groups.map(group => group.id));
        const members: PermissionGroupMember[] = [];
        for (let offset = 0; offset < groups.length; offset += 100) {
            const ids = groups.slice(offset, offset + 100).map(row => row.id);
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
            permissionCompiledFrame(group.policyData);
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

/** Share canonical facts with current editor/provenance callers without changing their snapshot owner. */
function permissionInputReader(references: readonly PermissionResourceReference[], profileId: string | null | undefined,
    current: boolean): (manager: EntityManager) => Promise<PermissionInputStorage[]> {
    const refs = permissionReferences(references);
    const sourceKeys = new Map(references.map(reference => [permissionResourceKey(normalizePermissionResource(reference)), reference.resourceId]));
    if (profileId !== undefined && profileId !== null && (typeof profileId !== 'string' || !profileId.length)) throw new TypeError('Profile identity is invalid');
    async function read(manager: EntityManager): Promise<PermissionInputStorage[]> {
        const recipient = profileId ? uuidKey(profileId) : null;
        const policies = await readStoredPolicies(manager, refs, recipient, current);
        const groups = await readRecipientGroupRows(manager, refs, recipient, current, true);
        const accepted = await readPermissionResourceRows(manager, PermissionAcceptance, refs, undefined, current);
        const roots = await readPermissionRootFacts(manager, refs, sourceKeys, current);
        const groupsByResource = groupByUuid(groups, permissionResourceKey);
        const acceptedByResource = groupByUuid(accepted, permissionResourceKey);
        /** Assemble one canonical input without requerying or mixing a different root's source inventory. */
        function canonicalInput(ref: PermissionResourceReference, index: number): PermissionInputStorage {
            // Empty rows and genuinely absent roots remain distinct during linear assembly.
            const root = roots.get(permissionResourceKey(ref));
            return {resource: ref, exists: !!root, ownerProfileId: root?.ownerProfileId ?? null, eventId: root?.eventId ?? null,
                personal: policies.personal[index]![0] ?? null, audiences: policies.audiences[index]!,
                groups: (groupsByResource.get(permissionResourceKey(ref)) ?? []).map(group => ({
                    id: group.groupId, decisions: permissionCanonicalDocument(group.canonical).cells})),
                acceptedPairs: (acceptedByResource.get(permissionResourceKey(ref)) ?? []).map(pair => ({capability: pair.capability, responsibility: pair.responsibility})),
            };
        }
        return refs.map(canonicalInput);
    }
    return read;
}

const COMPILED_READ_SEED = 'compiledReadSeed';
const COMPILED_REQUEST_KEYS = 'compiledRequestedKeys';
const COMPILED_REQUEST_ROOTS = 'compiledRequestedRoots';
const COMPILED_SOURCE_KEYS = 'compiledSourceKeys';
const COMPILED_TEMPLATE_RESOURCE_UUID = '11111111-1111-4111-8111-111111111111';
const COMPILED_TEMPLATE_RESOURCE_OPAQUE = 'Opaque:compiled-template-root';
const COMPILED_TEMPLATE_PROFILE = 'aAaAaAaA-aAaA-4aAa-8aAa-aAaAaAaAaAaA';
const COMPILED_TEMPLATE_LIMIT = 20;
const compiledReadTemplates = new WeakMap<EntityManager['dataSource'], Map<string, PermissionCompiledReadTemplate>>();
const COMPILED_SOURCE_COLUMNS: readonly (keyof PermissionCompiledSourceRow)[] = [
    'kind', 'scopeType', 'scopeId', 'resourceType', 'resourceId', 'policyId', 'groupId', 'profileId', 'memberGroupId',
    'audience', 'capability', 'responsibility', 'ownerProfileId', 'eventId', 'physicalCandidateId', 'layout',
    ...Array.from({length: 6}, (_, word) => ['allow' + word, 'deny' + word]).flat() as (keyof PermissionCompiledSourceRow)[],
];

/** Transport identities as text before UNION; native UUID/numeric coercion must never reinterpret opaque keys. */
function compiledReadText(column: string): string {
    return `CONVERT(${column} USING utf8mb4)`;
}

/** Keep one explicit positional transport for every generated ORM branch, including empty scalar slots. */
function compiledReadProjection(query: SelectQueryBuilder<ObjectLiteral>, kind: PermissionCompiledSourceRow['kind'],
    fields: Partial<Record<keyof PermissionCompiledSourceRow, string>>): SelectQueryBuilder<ObjectLiteral> {
    query.select([]).setParameter('compiledRowKind', kind);
    // Parentheses/functions keep these projections outside TypeORM's entity-column reordering.
    // All branches therefore retain exactly this order without selecting canonical JSON or hidden fields.
    for (const column of COMPILED_SOURCE_COLUMNS) query.addSelect(column === 'kind' ? ':compiledRowKind' : fields[column] ?? 'NULL', column);
    return query;
}

/** Bind the actual root's scalar relationships and its physical-collation companions, without choosing a survivor. */
function compiledRootQuery(manager: EntityManager, type: PermissionResourceReference['resourceType'],
    relation: string, ids?: readonly string[]): SelectQueryBuilder<ObjectLiteral> {
    const repository = getRootRepository(manager, type);
    const query = repository.createQueryBuilder('compiledRoot') as SelectQueryBuilder<ObjectLiteral>;
    const key = compiledReadText('sourceKey.resourceKey');
    query.innerJoin(relation, 'sourceKey', 'sourceKey.resourceType = :compiledRootType AND '
        + sqlIdentityEqual('compiledRoot.id', key, ':compiledRootUuidPattern'))
        .leftJoin(repository.metadata.target, 'physicalCandidate', 'physicalCandidate.id = compiledRoot.id')
        .setParameters({compiledRootType: type, compiledRootUuidPattern: UUID_IDENTITY_PATTERN});
    // Explicit requested IDs retain the existing native indexed root predicate. Associated
    // Event IDs come from the real relationship in the same statement, never another snapshot.
    if (ids) query.where(rootIdentityWhere(ids));
    const eventColumn = getRootEventColumn(manager, type);
    return compiledReadProjection(query, 'root', {
        scopeType: 'sourceKey.resourceType', scopeId: key, resourceType: ':compiledRootType',
        resourceId: compiledReadText('compiledRoot.id'), ownerProfileId: compiledReadText('compiledRoot.owner_id'),
        eventId: eventColumn ? compiledReadText(`compiledRoot.${manager.dataSource.driver.escape(eventColumn)}`) : 'NULL',
        physicalCandidateId: compiledReadText('physicalCandidate.id'),
    });
}

/** Add local request keys and actual associated Event keys to one statement, preserving opaque bytes in DISTINCT. */
function attachCompiledReadScope(query: SelectQueryBuilder<ObjectLiteral>, manager: EntityManager,
    references: readonly PermissionResourceReference[], includesAssociatedEvents: boolean): void {
    const first = references[0]!;
    // COUNT over an impossible predicate supplies one seed even when the requested root table is empty.
    // No permission absence can accidentally suppress the statement's independent identity evidence.
    const seed = getRootRepository(manager, first.resourceType).createQueryBuilder('compiledSeed').select('COUNT(*)', 'seed').where('0');
    query.addCommonTableExpression(seed, COMPILED_READ_SEED);
    const keyRows = references.map(reference => manager.createQueryBuilder().select(':compiledType', 'resourceType')
        .addSelect(sqlTextBytes(':compiledId'), 'resourceKey').from(COMPILED_READ_SEED, 'seed')
        .setParameters({compiledType: reference.resourceType, compiledId: reference.resourceId}));
    query.addCommonTableExpression(keyRows.map(row => composedSubquery(query, row, 'requestedKey')).join(' UNION ALL '), COMPILED_REQUEST_KEYS);
    const rootRows: string[] = [];
    for (const group of groupByUuid(references, reference => reference.resourceType).values()) {
        rootRows.push(composedSubquery(query, compiledRootQuery(manager, group[0]!.resourceType, COMPILED_REQUEST_KEYS,
            group.map(reference => reference.resourceId)), 'requestedRoot'));
    }
    query.addCommonTableExpression(rootRows.join(' UNION ALL '), COMPILED_REQUEST_ROOTS);
    const requested = manager.createQueryBuilder().select('requested.resourceType', 'resourceType')
        .addSelect('requested.resourceKey', 'resourceKey').from(COMPILED_REQUEST_KEYS, 'requested');
    if (!includesAssociatedEvents) {
        // Without an Event relationship in the selected host metadata, actual requested
        // roots are the whole source scope. Keep the old UNION's byte-exact deduplication.
        query.addCommonTableExpression(composedSubquery(query, requested.distinct(true), 'localKey'), COMPILED_SOURCE_KEYS);
        return;
    }
    const associated = manager.createQueryBuilder().select(':compiledEventType', 'resourceType')
        .addSelect(sqlIdentityKey('requested.eventId', ':compiledEventUuidPattern'), 'resourceKey')
        .from(COMPILED_REQUEST_ROOTS, 'requested').where('requested.eventId IS NOT NULL AND CHAR_LENGTH(requested.eventId) > 0')
        .setParameters({compiledEventType: 'event', compiledEventUuidPattern: UUID_IDENTITY_PATTERN});
    // The key itself is binary common text. UUID aliases deduplicate; case-distinct opaque
    // references remain separate, including in retained accent/case-sensitive schemas.
    query.addCommonTableExpression(composedSubquery(query, requested, 'localKey') + ' UNION '
        + composedSubquery(query, associated, 'associatedKey'), COMPILED_SOURCE_KEYS);
}

/** Select one physical policy/acceptance family against each actual logical source reference. */
function compiledPolicyQuery(manager: EntityManager, kind: 'personal' | 'audience' | 'group' | 'accepted',
    recipient: string | null): SelectQueryBuilder<ObjectLiteral> {
    const entity = kind === 'personal' ? PermissionPersonalPolicy : kind === 'audience' ? PermissionAudiencePolicy
        : kind === 'group' ? PermissionGroup : PermissionAcceptance;
    const query = manager.getRepository(entity).createQueryBuilder('compiledPolicy') as SelectQueryBuilder<ObjectLiteral>;
    const key = compiledReadText('sourceKey.resourceKey');
    query.innerJoin(COMPILED_SOURCE_KEYS, 'sourceKey', `compiledPolicy.resource_type = ${sqlCoercibleText('sourceKey.resourceType')} AND `
        + sqlIdentityCandidate('compiledPolicy.resource_id', key,
            sqlIdentityEqual('compiledPolicy.resource_id', key, ':compiledPolicyUuidPattern')))
        .setParameter('compiledPolicyUuidPattern', UUID_IDENTITY_PATTERN);
    if (kind === 'personal') query.andWhere(recipient && isUuidIdentity(recipient)
        ? sqlUuidLowerCandidate('compiledPolicy.profile_id', ':compiledRecipient') : 'LOWER(compiledPolicy.profile_id) = :compiledRecipient', {compiledRecipient: recipient});
    if (kind === 'group') query.innerJoin(PermissionGroupMember, 'compiledMember', 'compiledMember.group_id = compiledPolicy.id')
        .andWhere(recipient && isUuidIdentity(recipient)
            ? sqlUuidLowerCandidate('compiledMember.profile_id', ':compiledRecipient') : 'LOWER(compiledMember.profile_id) = :compiledRecipient', {compiledRecipient: recipient});
    const fields: Partial<Record<keyof PermissionCompiledSourceRow, string>> = {
        scopeType: 'sourceKey.resourceType', scopeId: key, resourceType: compiledReadText('compiledPolicy.resource_type'),
        resourceId: compiledReadText('compiledPolicy.resource_id'),
        policyId: kind === 'personal' || kind === 'audience' ? '(compiledPolicy.id)' : 'NULL',
        groupId: kind === 'group' ? compiledReadText('compiledPolicy.id') : 'NULL',
        profileId: kind === 'personal' ? compiledReadText('compiledPolicy.profile_id')
            : kind === 'group' ? compiledReadText('compiledMember.profile_id') : 'NULL',
        memberGroupId: kind === 'group' ? compiledReadText('compiledMember.group_id') : 'NULL',
        audience: kind === 'audience' ? compiledReadText('compiledPolicy.audience') : 'NULL',
        capability: kind === 'accepted' ? compiledReadText('compiledPolicy.capability') : 'NULL',
        responsibility: kind === 'accepted' ? compiledReadText('compiledPolicy.responsibility') : 'NULL',
    };
    if (kind !== 'accepted') {
        fields.layout = compiledReadText('compiledPolicy.policy_layout');
        for (let word = 0; word < 6; word++) {
            fields[('allow' + word) as keyof PermissionCompiledSourceRow] = `(compiledPolicy.allow_${word})`;
            fields[('deny' + word) as keyof PermissionCompiledSourceRow] = `(compiledPolicy.deny_${word})`;
        }
    }
    return compiledReadProjection(query, kind, fields);
}

/** Reuse the actual User/Event source queries; raw registration candidates remain distinct from participation. */
function compiledIdentityQueries(manager: EntityManager, profileId: string, includesEventSources: boolean): SelectQueryBuilder<ObjectLiteral>[] {
    const profiles = compiledReadProjection(getProfileIdentityQuery(manager, profileId) as SelectQueryBuilder<ObjectLiteral>, 'profile',
        {profileId: compiledReadText('profile.id')}).limit(2);
    // Profile namespace evidence is independent of Event participation. With neither
    // requested Events nor an actual Event relationship, no registration can be selected.
    if (!includesEventSources) return [profiles];
    const registered = getEventRegistrationSourceQuery(profileId, manager, true) as SelectQueryBuilder<ObjectLiteral>;
    const key = compiledReadText('sourceKey.resourceKey');
    // Keep broad, canonical UUID lookup scope for raw evidence. Its final any-exact
    // validation is over all selected Event keys after every transport chunk is folded.
    registered.innerJoin(COMPILED_SOURCE_KEYS, 'sourceKey', "sourceKey.resourceType = 'event' AND "
        + sqlIdentityCandidate('registration.event_id', key,
            sqlIdentityEqual('registration.event_id', key, ':compiledRegistrationUuidPattern')))
        .setParameter('compiledRegistrationUuidPattern', UUID_IDENTITY_PATTERN);
    compiledReadProjection(registered, 'registration', {profileId: compiledReadText('registration.profile_id'), resourceId: compiledReadText('registration.event_id')});
    const participation = getEventParticipationQuery(profileId, manager) as SelectQueryBuilder<ObjectLiteral>;
    participation.innerJoin(COMPILED_SOURCE_KEYS, 'sourceKey', "sourceKey.resourceType = 'event' AND "
        + sqlIdentityEqual('event.id', key, ':compiledParticipationUuidPattern'))
        .setParameter('compiledParticipationUuidPattern', UUID_IDENTITY_PATTERN);
    compiledReadProjection(participation, 'participant', {resourceId: compiledReadText('event.id')});
    return [profiles, registered, participation];
}

/** Construct the complete graph relation with native ORM builders; this function never executes it. */
function compiledSourceQuery(manager: EntityManager, references: readonly PermissionResourceReference[],
    profileId: string | null): SelectQueryBuilder<ObjectLiteral> {
    const query = manager.createQueryBuilder();
    const includesAssociatedEvents = references.some(reference => getRootEventColumn(manager, reference.resourceType) !== null);
    const includesEventSources = includesAssociatedEvents || references.some(reference => reference.resourceType === 'event');
    attachCompiledReadScope(query, manager, references, includesAssociatedEvents);
    const localRoots = manager.createQueryBuilder().select('localRoot.*').from(COMPILED_REQUEST_ROOTS, 'localRoot');
    const branches = [localRoots];
    // Requested Event roots already supplied their complete physical identity proof.
    // Only relationship-capable hosts can add a different Event source to that scope.
    if (includesAssociatedEvents) branches.push(compiledRootQuery(manager, 'event', COMPILED_SOURCE_KEYS));
    const recipient = profileId ? uuidKey(profileId) : null;
    for (const kind of ['personal', 'audience', 'group', 'accepted'] as const) {
        if (!recipient && (kind === 'personal' || kind === 'group')) continue;
        branches.push(compiledPolicyQuery(manager, kind, recipient));
    }
    if (profileId) branches.push(...compiledIdentityQueries(manager, profileId, includesEventSources));
    const union = branches.map(branch => composedSubquery(query, branch, 'compiledSource')).join(' UNION ALL ');
    return query.select('source.*').from(`(${union})`, 'source');
}

/** Reuse only generated SQL syntax, never request data, a query runner, source facts or effective authority. */
function compiledReadTemplate(manager: EntityManager, references: readonly PermissionResourceReference[],
    profileId: string | null): PermissionCompiledReadTemplate | null {
    // Normal point reads have a finite host/actor/UUID-shape vocabulary. Large batches and
    // unsupported structural actor inputs keep the ordinary builder path without retention.
    if (references.length !== 1 || profileId !== null && !isUuidIdentity(profileId)) return null;
    const reference = references[0]!;
    const uuid = isUuidIdentity(reference.resourceId);
    const key = JSON.stringify([reference.resourceType, profileId !== null, uuid]);
    const templates = compiledReadTemplates.get(manager.dataSource) ?? new Map<string, PermissionCompiledReadTemplate>();
    const existing = templates.get(key);
    if (existing) {
        templates.delete(key);
        templates.set(key, existing);
        return existing;
    }
    const resourceId = uuid ? COMPILED_TEMPLATE_RESOURCE_UUID : COMPILED_TEMPLATE_RESOURCE_OPAQUE;
    const rawProfile = profileId === null ? null : COMPILED_TEMPLATE_PROFILE;
    // Construct from the datasource's unbound manager and known dummy values. The retained
    // object contains strings/scalars only; this caller's held snapshot is never captured.
    const built = compiledSourceQuery(manager.dataSource.manager, [{resourceType: reference.resourceType, resourceId}], rawProfile);
    const sql = built.getQuery();
    const constants: Record<string, string | number | boolean | null> = {};
    const bindings: {parameter: string; input: 'resourceId' | 'profileId' | 'canonicalProfileId'}[] = [];
    for (const [parameter, value] of Object.entries(built.getParameters())) {
        if (value === resourceId) bindings.push({parameter, input: 'resourceId'});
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
    if (templates.size >= COMPILED_TEMPLATE_LIMIT) templates.delete(templates.keys().next().value!);
    templates.set(key, template);
    compiledReadTemplates.set(manager.dataSource, templates);
    return template;
}

/** Bind every request slot afresh, preserving raw versus canonical Profile lookup scope. */
function compiledReadParameters(template: PermissionCompiledReadTemplate, reference: PermissionResourceReference,
    profileId: string | null): ObjectLiteral {
    const parameters: ObjectLiteral = {...template.constants};
    for (const binding of template.bindings) parameters[binding.parameter] = binding.input === 'resourceId' ? reference.resourceId
        : binding.input === 'profileId' ? profileId : profileId === null ? null : uuidKey(profileId);
    return parameters;
}

/** Execute one bounded, coherent compiled graph statement on the caller's existing snapshot. */
async function readCompiledSourceRows(manager: EntityManager, references: readonly PermissionResourceReference[],
    profileId: string | null): Promise<PermissionCompiledSourceRow[]> {
    let template: PermissionCompiledReadTemplate | null;
    try {
        template = compiledReadTemplate(manager, references, profileId);
    } catch {
        // Syntax-template bookkeeping cannot add a permission failure or new admission rule.
        // The ordinary source builder retains its normal errors and current snapshot below.
        template = null;
    }
    const query = template ? manager.createQueryBuilder().select('compiledSource.*').from(`(${template.sql})`, 'compiledSource')
        .setParameters(compiledReadParameters(template, references[0]!, profileId)) : compiledSourceQuery(manager, references, profileId);
    const rows = await query.getRawMany<PermissionCompiledSourceTransportRow>();
    return rows.map(compiledNumericTransport);
}

/** Decode exact numeric protocol text without rounding, clamping or inventing missing words. */
function compiledNumericTransport(row: PermissionCompiledSourceTransportRow): PermissionCompiledSourceRow {
    const words = {} as Record<PermissionCompiledWordColumn, number | null>;
    for (let word = 0; word < 6; word++) {
        for (const value of ['allow', 'deny'] as const) {
            const column: PermissionCompiledWordColumn = `${value}${word}` as PermissionCompiledWordColumn;
            const stored = row[column];
            // UINT32 values fit exactly in Number. Unsupported decimal spellings remain NaN
            // evidence for the existing complete frame guard; null/range checks stay unchanged.
            words[column] = typeof stored === 'string' ? /^(0|[1-9][0-9]*)$/.test(stored) ? Number(stored) : Number.NaN : stored;
        }
    }
    return {...row, ...words};
}

/** Return one complete local/Event compiled source graph with one SELECT per bounded transport chunk.
 * No canonical JSON, full rosters, permission decisions, new locks or persistence are introduced here. */
export async function readCompiledPermissionInputsOnManager(manager: EntityManager, references: readonly PermissionResourceReference[],
    profileId?: string | null): Promise<PermissionCompiledSourceRead> {
    const refs = permissionReferences(references);
    if (profileId !== undefined && profileId !== null && (typeof profileId !== 'string' || !profileId.length)) throw new TypeError('Profile identity is invalid');
    const recipient = profileId ? uuidKey(profileId) : null;
    const rows: PermissionCompiledSourceRow[] = [];
    for (let offset = 0; offset < refs.length; offset += 100) rows.push(...await readCompiledSourceRows(manager, refs.slice(offset, offset + 100), profileId ?? null));
    // Namespace ambiguity must fail before reconstituting any compiled policy, without adding
    // a missing-Profile requirement or exposing owner/contact information from that namespace.
    const profiles = new Set(rows.filter(row => row.kind === 'profile').map(row => row.profileId));
    if (profiles.size > 1) throw new ProfileReferenceScopeError('ambiguous-profile');
    const resources = new Map(refs.map(ref => [permissionResourceKey(ref), ref]));
    const roots = new Map<string, PermissionCompiledSourceRow>();
    const physicalRoots = new Map<string, string>();
    for (const row of rows) {
        if (row.kind !== 'root') continue;
        if (!row.scopeType || row.scopeId === null || row.resourceId === null
            || !sameUuid(row.resourceId, row.scopeId) || row.physicalCandidateId === null || !sameUuid(row.physicalCandidateId, row.scopeId)) {
            throw new RootIdentityScopeError();
        }
        const ref = normalizePermissionResource({resourceType: row.scopeType as PermissionResourceReference['resourceType'], resourceId: row.scopeId});
        const key = permissionResourceKey(ref);
        const previous = physicalRoots.get(key);
        if (previous !== undefined && previous !== row.resourceId) throw new RootIdentityScopeError();
        physicalRoots.set(key, row.resourceId);
        resources.set(key, ref);
        roots.set(key, row);
        if (row.eventId !== null && row.eventId !== '') {
            const event = normalizePermissionResource({resourceType: 'event', resourceId: row.eventId});
            resources.set(permissionResourceKey(event), event);
        }
    }
    const policiesByResource = new Map<string, PermissionCompiledPolicySource[]>();
    const acceptedByResource = new Map<string, PermissionCompiledInputStorage['acceptedPairs'][number][]>();
    const personal = new Map<number, PermissionCompiledSourceRow>();
    const audiences = new Map<number, PermissionCompiledSourceRow>();
    const groups = new Map<string, PermissionCompiledSourceRow>();
    const groupIdentities = new Map<string, string>();
    const accepted = new Set<string>();
    for (const row of rows) {
        if (!['personal', 'audience', 'group', 'accepted'].includes(row.kind)) continue;
        if (!row.scopeType || row.scopeId === null || row.resourceType !== row.scopeType || row.resourceId === null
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
            retainPermissionGroupIdentity(groupIdentities, row.groupId);
            groups.set(row.groupId, row);
        } else {
            if (row.capability === null || row.responsibility === null) throw new PermissionStorageScopeError();
            const identity = JSON.stringify([key, row.capability, row.responsibility, row.resourceId]);
            // Repeated transport of one Event source is harmless. Two physical UUID-case
            // spellings of its acceptance are distinct raw rows and remain a duplicate failure.
            if (accepted.has(identity)) continue;
            accepted.add(identity);
            const pairs = acceptedByResource.get(key) ?? [];
            if (pairs.some(pair => pair.capability === row.capability && pair.responsibility === row.responsibility)) throw new PermissionStorageScopeError();
            pairs.push({capability: row.capability as PermissionCompiledInputStorage['acceptedPairs'][number]['capability'],
                responsibility: row.responsibility as PermissionCompiledInputStorage['acceptedPairs'][number]['responsibility']});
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
                : {kind, audience: row.audience as PermissionAudience}, compiled: sourceFrame(row)});
        }
    }
    for (const row of groups.values()) append(row, {target: {kind: 'group', groupId: row.groupId!}, compiled: sourceFrame(row)});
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
