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

import bcrypt from 'bcryptjs';
import {TypeormStore} from 'connect-typeorm';
import {Brackets, EntityManager, Equal, In, Like, MoreThan, Raw, type DeepPartial, type FindOptionsWhere, type ObjectLiteral, type QueryRunner, type SelectQueryBuilder} from 'typeorm';
import type {ArchiveReference, PersonalVisibility} from '../../../../types/ArchiveTypes';
import type {Entity, OverviewCollection, OverviewQuery, OverviewReadResult, ProfileReferenceFact, ProfileReferenceScopeFailure} from '../../../../types/UserTypes';
import type {EntityType} from '../../../../types/UtilTypes';
import {archiveKey} from '../../archive/policy';
import {convertEntity, generateUniqueToken, isUuidIdentity, sameUuid, uuidKey, UUID_IDENTITY_PATTERN} from '../../lib/util';
import {AppDataSource} from '../dataSource';
import {Guest} from '../entities/user/Guest';
import {Profile} from '../entities/user/Profile';
import {User} from '../entities/user/User';
import {Session} from '../entities/session/Session';
import {EntityVisibilityPreference} from '../entities/archive/EntityVisibilityPreference';
import {BaseEntity} from '../entities/abstract/BaseEntity';
import {sqlCoercibleText, sqlIdentityEqual, sqlIdentityKey, sqlTextBytes, sqlTextEqual, sqlUuidIdentityEqual} from '../utils/textComparison';
import {getActivityParticipationQuery} from './ActivityService';
import {getDriversParticipationQuery} from './DriverService';
import {createManagedEntityQuery} from './EntityAdminService';
import {addOverviewArchiveProjection, getArchiveSnapshot, getRootRepository, RootIdentityScopeError, rootIdentityWhere} from './EntityLifecycleService';
import {getEventParticipationQuery} from './EventService';
import {getPackingParticipationQuery} from './PackingService';
import {getSurveyParticipationQuery} from './SurveyService';

/** Persist the account/default profile using standalone transaction scope or the supplied registration manager. */
export async function registerUser(username: string, name: string, password: string, email: string, manager?: EntityManager) {
    /** Retain existing password storage and both related writes within the caller's persistence unit. */
    async function saveUser(em: EntityManager) {
        // Password storage and identifiers retain their existing DBAL owner;
        // controller validation/activation preparation remain outside this module.
        const repo = em.getRepository(User);
        const hashed = await bcrypt.hash(password, 10);

        const user = repo.create({username, name, password: hashed, email, isActive: false});
        const result = await repo.save(user);

        const profileRepo = em.getRepository(Profile);
        const profile = profileRepo.create({name, defaultForOwner: true, user: result});
        await profileRepo.save(profile);
        return result.id;
    }
    return manager ? saveUser(manager) : AppDataSource.transaction(saveUser);
}

export async function getUserByUsername(username: string, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(User);
    return await repo.findOne({
        where: {username},
        select: {
            id: true,
            name: true,
            username: true,
            email: true,
            isActive: true
        },
        relations: {
            profiles: true,
        }
    });
}

export async function getUserByEmail(email: string, manager: EntityManager = AppDataSource.manager) {
    return await manager.getRepository(User).findOne({
        where: {email},
        select: {
            id: true,
            name: true,
            username: true,
            email: true,
            isActive: true
        },
        relations: {
            profiles: true,
        }
    });
}

export async function verifyPassword(userId: number, password: string) {
    const repo = AppDataSource.getRepository(User);
    const user = await repo.findOne({
        where: {id: userId}, select: {
            password: true
        }
    });
    if (!user?.password) return false;
    return bcrypt.compare(password, user.password);
}

export async function generateActivationToken(userId: number, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(User);
    const token = generateUniqueToken();
    const expiration = new Date(Date.now() + 3_600_000);
    await repo.update({id: userId}, {
        activationToken: token,
        activationTokenExpiration: expiration
    });
    return token;
}

/** Read current token evidence, optionally locking its row in a frontend completion transaction. */
export async function verifyActivationToken(token: string, manager: EntityManager = AppDataSource.manager, lock = false) {
    const repo = manager.getRepository(User);
    return await repo.findOne({
        where: {
            activationToken: token,
            activationTokenExpiration: MoreThan(new Date())
        },
        // Atomic frontend completion holds the token row as well as its session.
        // Distinct sessions therefore cannot both consume the same capability.
        ...(lock ? {lock: {mode: 'pessimistic_write' as const}} : {}),
        select: {
            id: true,
            name: true,
            username: true,
            email: true,
            isActive: true,
            ...(lock ? {activationTokenExpiration: true as const} : {}),
        }
    });
}

export async function activateUser(userId: number, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(User);
    await repo.update({id: userId}, {
        isActive: true,
        activationToken: null,
        activationTokenExpiration: null
    });
}

export async function generatePasswordResetToken(username: string, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(User);
    const token = generateUniqueToken();
    const expiration = new Date(Date.now() + 3_600_000);
    await repo.update({username}, {
        resetToken: token,
        resetTokenExpiration: expiration
    });
    return token;
}

/** Read reset-token evidence, optionally holding its user row throughout frontend consumption. */
export async function verifyPasswordResetToken(token: string, manager: EntityManager = AppDataSource.manager, lock = false) {
    const repo = manager.getRepository(User);
    return await repo.findOne({
        where: {
            resetToken: token,
            resetTokenExpiration: MoreThan(new Date())
        },
        // Ordinary reads keep their current projection; locked callers also need
        // expiry evidence to recheck a token after waiting for another consumer.
        ...(lock ? {lock: {mode: 'pessimistic_write' as const}} : {}),
        select: {
            id: true,
            name: true,
            username: true,
            email: true,
            isActive: true,
            ...(lock ? {resetTokenExpiration: true as const} : {}),
        }
    });
}

export async function resetPassword(username: string, newPassword: string, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(User);
    const hashed = await bcrypt.hash(newPassword, 10);
    await repo.update({username}, {
        password: hashed,
        resetToken: null,
        resetTokenExpiration: null
    });
}

// Guests

/**
 * Persist one guest and its profile together. Direct callers keep the existing
 * transaction; a controller already holding a guest/session transaction supplies
 * that same manager so all three records share its eventual commit or rollback.
 */
export async function createGuest(username: string, email: string | null = null, manager?: EntityManager) {
    /** Insert both related rows on this caller's transaction without selecting identity policy. */
    async function saveGuest(em: EntityManager) {
        // The controller has selected the name/contact details. This DBAL owns
        // identifiers and both related inserts, without any identity admission.
        const repo = em.getRepository(Guest);
        const token = generateUniqueToken();
        const guest = repo.create({username, email, token});
        const result = await repo.save(guest);

        // A guest's ordinary default profile is part of this same persistence
        // unit; return its existing relation for either session adapter.
        const profileRepo = em.getRepository(Profile);
        const profile = profileRepo.create({name: username, defaultForOwner: true, guest: guest});
        const profileRes = await profileRepo.save(profile);

        if (!result.profile) {
            result.profile = profileRes;
        }

        return result;
    }

    // Never open a second transaction/connection for a caller's atomic workflow.
    return manager ? saveGuest(manager) : AppDataSource.transaction(saveGuest);
}

/**
 * Configure ordinary and transaction-bound session stores in one place. A manager
 * supplied by an existing DBAL transaction binds every store query/write to that
 * same connection; constructing a store does not perform cleanup or open a pool.
 */
export function createSessionStore(manager: EntityManager): TypeormStore {
    // These are the existing application options. Cleanup runs only on set;
    // the library remains the owner of TTL, soft-delete and JSON semantics.
    const repository = manager.getRepository(Session);
    const ttl = 60 * 60 * 24;
    const store = new TypeormStore({cleanupLimit: 2, limitSubquery: false, ttl}).connect(repository);

    /** Acknowledge ordinary renewal once, after the existing expiry update settles. */
    store.touch = function renewStoredSession(sessionId, _session, callback): void {
        // connect-typeorm 2.0.0 acknowledges expiry-cookie sessions before this
        // write, then calls back again. Keep its fixed TTL and expiry-only SQL.
        // The promise boundary also catches synchronous query-builder failures.
        void Promise.resolve().then(function updateExpiration() {
            return repository.createQueryBuilder()
                .update({expiredAt: Date.now() + ttl * 1000})
                .whereInIds([sessionId])
                .execute();
        }).then(function renewed(): void {
            callback?.();
        }, function renewalFailed(error: unknown): void {
            callback?.(error);
            store.emit('disconnect', error);
        });
    };

    /** Complete destruction only when the same repository's soft deletion settles.
     * connect-typeorm 2.0.0 drops these promises from Promise.all, acknowledging
     * destruction early and leaking rejected deletes as unhandled rejections. */
    store.destroy = function destroyStoredSessions(sessionIds, callback): void {
        const ids = Array.isArray(sessionIds) ? sessionIds : [sessionIds];
        // Keep library soft-delete and multi-ID semantics on the caller's manager.
        // Starting from a promise also routes synchronous adapter failures here.
        const deletions = ids.map(id => Promise.resolve().then(() => repository.softDelete({id})));
        void Promise.all(deletions).then(function destroyed(): void {
            callback?.();
        }, function destructionFailed(error: unknown): void {
            // The factory has no custom onError; preserve the library's default
            // disconnect notification as well as its optional completion callback.
            callback?.(error);
            store.emit('disconnect', error);
        });
    };
    return store;
}

/**
 * Hold the existing session row before invoking the controller's identity operation.
 * Nullable evidence keeps expiry/context/error decisions in the controller/store;
 * READ COMMITTED allows the bound store to inspect current committed evidence.
 */
export async function withIdentitySessionTransaction<Result>(sessionId: string,
    operation: (manager: EntityManager, session: Session | null) => Promise<Result>): Promise<Result> {
    /** Acquire the session first and keep the supplied operation on that same connection. */
    async function createWithSession(manager: EntityManager): Promise<Result> {
        // Session writers use this same SQL row. Retain its lock through the
        // account/guest/profile or token writes, output preparation and optional session write.
        const stored = await lockIdentitySession(manager, sessionId);
        return operation(manager, stored);
    }

    return AppDataSource.transaction('READ COMMITTED', createWithSession);
}

/** Retain the existing Session row first on its owning transaction; no admission or Session write occurs here. */
export async function lockIdentitySession(manager: EntityManager, sessionId: string): Promise<Session | null> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Session identity locking requires an active transaction');
    if (typeof sessionId !== 'string' || !sessionId.length) throw new TypeError('A Session identity is required');
    if (profileReferenceEntries.has(manager)) throw new Error('Session identity locking must precede Profile reference locking');
    return manager.getRepository(Session).findOne({where: {id: sessionId}, lock: {mode: 'pessimistic_write'}});
}

export async function getGuestByToken(token: string, guestId: string, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(Guest);
    return await repo.findOne({
        where: {id: guestId, token: token},
        select: {
            id: true,
            username: true,
            email: true
        },
        relations: {
            profile: true
        }
    });
}

export async function getGuestInternal(guestId: string) {
    const repo = AppDataSource.getRepository(Guest);
    return await repo.findOne({
        where: {id: guestId},
        select: {
            id: true,
            username: true,
            email: true,
            token: true
        },
        relations: {
            profile: true
        }
    });
}

export async function getGuestLinkToken(guestId: string) {
    const guest = await getGuestInternal(guestId);
    return guest?.token || null;
}

export async function getGuestByEmail(email: string) {
    const normalizedEmail = email?.trim().toLowerCase();
    if (!normalizedEmail) return [];

    return await AppDataSource.getRepository(Guest)
        .createQueryBuilder('gl')
        .where('LOWER(TRIM(gl.email)) = :email', {email: normalizedEmail})
        .orderBy('gl.createdAt', 'DESC')
        .getMany();
}

/**
 * ---- SSO / OIDC helpers ----
 */

export async function usernameExists(username: string): Promise<boolean> {
    const repo = AppDataSource.getRepository(User);
    return repo.existsBy({username});
}

/** Share byte-exact provider identity comparison across full and projected
 * lookups. The ordinary predicate still narrows indexed candidates under the
 * installed collation; its common-encoding binary companion rejects case/Unicode/padding aliases. */
function oidcIdentityWhere(oidcIssuer: string, oidcSub: string): FindOptionsWhere<User> {
    // Keep both opaque identifiers unchanged. Parameter binding remains with
    // TypeORM; SQL identifier aliases come only from the ORM's own query builder.
    return {
        oidcIssuer: Raw(alias => `${alias} = :oidcIssuer AND ${sqlTextEqual(alias, ':oidcIssuer')}`, {oidcIssuer}),
        oidcSub: Raw(alias => `${alias} = :oidcSub AND ${sqlTextEqual(alias, ':oidcSub')}`, {oidcSub}),
    };
}

/** Find the existing deliberately projected account through exact issuer/subject identity. */
export async function getUserByOidc(oidcIssuer: string, oidcSub: string) {
    const repo = AppDataSource.getRepository(User);
    return await repo.findOne({
        where: oidcIdentityWhere(oidcIssuer, oidcSub),
        select: {
            id: true,
            name: true,
            username: true,
            email: true,
            isActive: true
        },
        relations: {
            profiles: true,
        }
    });
}

/**
 * Link an existing local user to an OIDC identity.
 * Useful if you want a one-time “Connect SSO” button.
 */
export async function linkUserToOidc(
    userId: number,
    oidcIssuer: string,
    oidcSub: string
) {
    const repo = AppDataSource.getRepository(User);
    await repo.update({id: userId}, {oidcIssuer, oidcSub});
}

/**
 * Optional: remove OIDC link (keeps the local account).
 */
export async function unlinkOidc(userId: number) {
    const repo = AppDataSource.getRepository(User);
    await repo.update({id: userId}, {oidcIssuer: null, oidcSub: null});
}

/**
 * Resolve by id | email | username.
 * Use only behind a permission check to avoid enumeration leaks.
 */
export async function findUserByNameOrEmail(identifier: string | number): Promise<User | null> {
    const repo = AppDataSource.getRepository(User);
    const raw = String(identifier).trim();

    if (/^\d+$/.test(raw)) {
        return await repo.findOne({where: {id: Number(raw)}});
    }

    if (raw.includes('@')) {
        // case-insensitive email; avoid LOWER() on column to keep indexes usable where possible
        const [user] = await repo.find({where: [{email: raw}, {email: Like(raw)}, {username: raw}]});
        return user ?? null;
    }

    // username exact, email fallback
    const [user] = await repo.find({where: [{username: raw}, {email: raw}]});
    return user ?? null;
}

/** Query admitted account-profile prefixes; callers own input limits and safe display projection. */
export async function queryUserProfiles(prefix: string, limit: number): Promise<Profile[]> {
    // Preserve the account-only join, prefix matching, visible-name order and row limit.
    const likePrefix = prefix + '%';
    return AppDataSource.getRepository(Profile).createQueryBuilder('p')
        .innerJoinAndSelect('p.user', 'u')
        .where({name: Like(likePrefix)})
        .orWhere({user: {email: Like(likePrefix)}})
        .orWhere({user: {username: Like(likePrefix)}})
        .orderBy('p.name', 'ASC').limit(limit).getMany();
}

/** Optional helpers you might find useful elsewhere */
export async function getUserById(id: number, manager: EntityManager = AppDataSource.manager): Promise<User | null> {
    return await manager.getRepository(User).findOne({where: {id}, relations: {profiles: true}});
}

export async function getProfileById(id: string, manager: EntityManager = AppDataSource.manager) {
    return await manager.getRepository(Profile).findOneBy({id});
}

/** Share bounded native UUID-case/opaque-exact selection without loading identity owners or contacts. */
function profileIdentityWhere(ids: readonly string[]): FindOptionsWhere<Profile>[] {
    return ids.map((id, index) => ({id: Raw(alias => sqlIdentityEqual(alias, `:profileIdentity${index}`, ':profileIdentityPattern'),
        {[`profileIdentity${index}`]: id, profileIdentityPattern: UUID_IDENTITY_PATTERN})}));
}

/** Resolve only requested names with complete UUID casing or opaque exact identity on the supplied read manager. */
export async function getProfilesByIds(ids: string[], manager: EntityManager = AppDataSource.manager): Promise<Pick<Profile, 'id' | 'name'>[]> {
    const uniqueIds = [...new Set(ids.filter(Boolean).map(uuidKey))];
    const profiles: Pick<Profile, 'id' | 'name'>[] = [];
    // Keep the same minimal projection and missing-row behavior. Bounded native
    // predicates include retained uppercase UUIDs without accepting CI aliases.
    for (let offset = 0; offset < uniqueIds.length; offset += 100) {
        const rows = await manager.getRepository(Profile).find({
            where: profileIdentityWhere(uniqueIds.slice(offset, offset + 100)),
            select: {id: true, name: true},
        });
        assertUniqueProfileIdentityIds(rows);
        profiles.push(...rows);
    }
    return profiles;
}

/** Bind requested Profile FKs to retained physical keys before native writes.
 * Exact references win; only a case-different fallback requires singularity.
 * Missing keys retain the request so existing native FK diagnostics still apply. */
export async function resolveProfileReferenceIds(profileIds: readonly string[],
    manager: EntityManager = AppDataSource.manager): Promise<ReadonlyMap<string, string>> {
    const requested = [...new Set(profileIds)];
    const keys = [...new Set(requested.map(uuidKey))];
    const physicalByKey = new Map<string, string[]>();
    // Read only IDs on the caller's manager, before its first dependent write.
    // This proof adds no owner eligibility, lock or serialized namespace claim.
    for (let offset = 0; offset < keys.length; offset += 100) {
        const rows = await manager.getRepository(Profile).find({
            where: profileIdentityWhere(keys.slice(offset, offset + 100)), select: {id: true},
        });
        for (const {id} of rows) {
            const key = uuidKey(id);
            const physical = physicalByKey.get(key) ?? [];
            physical.push(id);
            physicalByKey.set(key, physical);
        }
    }
    await assertProfilePhysicalMisses(manager, keys.filter(key => !physicalByKey.has(key)));
    const bindings = new Map<string, string>();
    for (const id of requested) {
        const physical = physicalByKey.get(uuidKey(id)) ?? [];
        if (physical.includes(id)) bindings.set(id, id);
        else {
            if (physical.length > 1) throw new ProfileReferenceScopeError('ambiguous-profile');
            bindings.set(id, physical[0] ?? id);
        }
    }
    return bindings;
}

/** Refuse a collation-only FK occupant while preserving genuine native FK absence. */
async function assertProfilePhysicalMisses(manager: EntityManager, keys: readonly string[]): Promise<void> {
    for (let offset = 0; offset < keys.length; offset += 100) {
        const batch = keys.slice(offset, offset + 100);
        const query = profileReferenceQuery(manager).select('profile.id', 'id').where({id: In(batch)});
        for (const [index, key] of batch.entries()) {
            query.addSelect(`profile.id = :profileMiss${index}`, `match${index}`).setParameter(`profileMiss${index}`, key);
        }
        // An IN result alone cannot associate each physical candidate with its
        // requested key. Private native-equality flags preserve that association
        // across CI aliases and valid rows newly visible on READ COMMITTED.
        const rows = await query.getRawMany<{id: string} & Record<string, unknown>>();
        for (const row of rows) {
            for (const [index, key] of batch.entries()) {
                if (Number(row[`match${index}`]) === 1 && !sameUuid(row.id, key)) {
                    throw new ProfileReferenceScopeError('ambiguous-profile');
                }
            }
        }
    }
}

// The feature services own participation rules. Reuse their queries for the
// profile's single-target check instead of duplicating predicates or loading a dashboard.
// In particular, participation differs by feature (registrations, assignments or
// responses); private visibility must follow those existing definitions exactly.
const participationQueries = {
    activity: getActivityParticipationQuery,
    drivers: getDriversParticipationQuery,
    event: getEventParticipationQuery,
    packing: getPackingParticipationQuery,
    survey: getSurveyParticipationQuery,
};

// These limits describe rendered pages, never the total number of memberships.
// Four regions can be requested together, each with at most 24 cards or a parent
// and 24 children. No caller can request an unbounded dashboard through this API.
const OVERVIEW_PAGE_SIZE = 24;
const OVERVIEW_TYPES: EntityType[] = ['survey', 'activity', 'packing', 'drivers', 'event'];

/** Flat CTE ownership stays private: TypeORM does not support a builder containing nested CTEs. */
interface OverviewSource {
    expressions: {alias: string; query: SelectQueryBuilder<ObjectLiteral> | string}[];
    parameters: ObjectLiteral;
}

interface OverviewRootRow {
    id: string;
    type: EntityType;
    eventId: string | null;
    visibility: 'HIDDEN' | 'SHOWN' | null;
}

interface OverviewDisplayRow {
    id: string;
    title: string;
    description: string | null;
    headerImg: string | null;
    ownerId: string;
}

interface OverviewTypeCount {
    type: EntityType;
    overviewHidden: number | string;
    total: number | string;
}

interface OverviewChildCount {
    eventId: string;
    total: number | string;
    matching: number | string;
}

/** Reuse exactly the predicates also used to authorize personal visibility writes. */
function overviewMembershipQuery(manager: EntityManager, profileId: string, collection: OverviewCollection, type: EntityType): SelectQueryBuilder<BaseEntity> {
    if (collection === 'owner') {
        return createManagedEntityQuery(getRootRepository(manager, type), type, profileId);
    }
    return participationQueries[type](profileId, manager) as SelectQueryBuilder<BaseEntity>;
}

/**
 * Project memberships to a common SQL shape without hydrating their relations.
 * Shared membership factories retain their own parameter names; the generated
 * UNION composition below namespaces those binds before combining branches.
 */
function overviewRootQuery(manager: EntityManager, profileId: string, collection: OverviewCollection, type: EntityType, input: OverviewQuery, parent = false): SelectQueryBuilder<BaseEntity> {
    const query = overviewMembershipQuery(manager, profileId, collection, type);
    const alias = query.alias;
    // Heterogeneous Root IDs need one lossless text representation, including
    // retained opaque keys. The parent lookup keeps its native primary key bare
    // for indexed joins; only the representative result arm converts it below.
    query.select(parent ? `${alias}.id` : `CONVERT(${alias}.id USING utf8mb4) COLLATE utf8mb4_bin`, 'id')
        .addSelect(':overviewCardType', 'type')
        .addSelect(`CONVERT(${alias}.id USING utf8mb4)`, 'physicalRootId')
        .leftJoin(EntityVisibilityPreference, 'overviewPreference',
            `${profileReferencePredicate(manager, 'overviewPreference.profile_id', ':overviewActor', ':overviewUuidPattern')}`
            + ` AND ${visibilityPreferenceTargetPredicate('overviewPreference', ':overviewCardType', `${alias}.id`, ':overviewUuidPattern')}`)
        .addSelect('overviewPreference.id', 'preferenceId')
        .addSelect('overviewPreference.visibility', 'visibility')
        .setParameters({overviewCardType: type, overviewActor: profileId, overviewUuidPattern: UUID_IDENTITY_PATTERN});
    // Membership selects candidate identities, not permission to choose one of
    // their physical UUID spellings. A companion owned by another actor must
    // still refuse before counts, title joins or bounded display hydration.
    query.addSelect(companion => companion.select('COUNT(*)')
        .from(getRootRepository(manager, type).target, 'overviewIdentityCompanion')
        .where(sqlIdentityEqual('overviewIdentityCompanion.id', `${alias}.id`, ':overviewUuidPattern')), 'identityCount');
    addOverviewArchiveProjection(query, type);
    addOverviewMatchProjection(query, type, input);
    return query;
}

/**
 * Compose only ORM-generated branch queries, giving each resource its own bind
 * namespace. TypeORM has no UNION API; its driver's parameter token grammar
 * identifies registered scalar/spread binds without interpolating any values.
 */
function overviewUnionBranch(query: SelectQueryBuilder<BaseEntity>, type: EntityType) {
    const generated = query.getQuery();
    const parameters = query.getParameters();
    const scoped: ObjectLiteral = {};
    const sql = generated.replaceAll(/:(\.\.\.)?([A-Za-z0-9_.]+)/g, namespaceParameter);

    /** Rename only known binds, retaining spread syntax and the driver's own lexical rules. */
    function namespaceParameter(token: string, spread: string | undefined, key: string): string {
        if (!Object.hasOwn(parameters, key)) return token;
        const scopedKey = `overview_${type}_${key}`;
        scoped[scopedKey] = parameters[key];
        return `:${spread ?? ''}${scopedKey}`;
    }
    return {sql, parameters: scoped};
}

/** Attach ordered native CTEs and the generated UNION's distinct binds to one executable builder. */
function withOverviewSource<T extends ObjectLiteral>(query: SelectQueryBuilder<T>, source: OverviewSource): SelectQueryBuilder<T> {
    // Every CTE refers only to an earlier sibling. Only the UNION needs generated
    // SQL composition; placement, filtering and grouping remain native builders.
    for (const expression of source.expressions) query.addCommonTableExpression(expression.query, expression.alias);
    return query.setParameters(source.parameters);
}

/** Build heterogeneous membership with native CTEs and one composition of ORM-generated UNION branches. */
function overviewSource(manager: EntityManager, profileId: string, input: OverviewQuery): OverviewSource {
    const branches: string[] = [];
    const parameters: ObjectLiteral = {};
    // Branch-local namespaces prevent a later resource from replacing an earlier
    // type/profile/search bind. Ordinary membership callers keep their existing API.
    for (const type of OVERVIEW_TYPES) {
        const query = overviewRootQuery(manager, profileId, input.collection, type, input);
        const branch = overviewUnionBranch(query, type);
        branches.push(branch.sql);
        Object.assign(parameters, branch.parameters);
    }

    // Parent membership is a small event-only relation. Joining the complete
    // heterogeneous union again would materialize every child a second time.
    const eventQuery = overviewRootQuery(manager, profileId, input.collection, 'event', input, true);
    // This is the single SQL translation of isHiddenInOverview. Parent preference
    // does not occur here: only shared parent archival affects a child's default.
    return {
        expressions: [
            {alias: 'overview_roots', query: branches.join('\nUNION ALL\n')},
            {alias: 'overview_eligible', query: overviewPlacementQuery(manager, 'overview_roots')},
            {alias: 'overview_event_roots', query: eventQuery},
            {alias: 'overview_events', query: overviewPlacementQuery(manager, 'overview_event_roots')},
        ],
        parameters,
    };
}

/** Refuse ambiguous identities contributing to this actor's returned cards or collection counters. */
async function assertOverviewIdentityScope(manager: EntityManager, source: OverviewSource): Promise<void> {
    // The existing source already limits actual membership for this actor. Its
    // Event branch also owns every possible member parent used by child placement.
    // Counts include all those members even when search/type filters hide their cards.
    const roots = `COUNT(DISTINCT ${sqlTextBytes('root.physicalRootId')})`;
    const companions = 'MAX(root.identityCount)';
    const parents = `COUNT(DISTINCT ${sqlTextBytes('root.archiveParentId')})`;
    // An empty stored key/FK is not a complete Root reference. Refuse before
    // SQL placement can disagree with lifecycle's absence handling or hide the
    // bad reference behind a different requested title/page.
    const incomplete = 'MAX(CASE WHEN OCTET_LENGTH(root.physicalRootId) = 0 OR '
        + '(root.eventId IS NOT NULL AND OCTET_LENGTH(root.eventId) = 0) THEN 1 ELSE 0 END)';
    const preferences = 'COUNT(DISTINCT root.preferenceId)';
    const query = manager.createQueryBuilder().from('overview_roots', 'root')
        .select(roots, 'rootCount').addSelect(companions, 'identityCount')
        .addSelect(parents, 'parentCount').addSelect(incomplete, 'incomplete').addSelect(preferences, 'preferenceCount')
        .groupBy(sqlTextBytes('root.type'))
        .addGroupBy(sqlIdentityKey('root.physicalRootId', ':overviewIntegrityUuidPattern'))
        .having(`${roots} > 1 OR ${companions} > 1 OR ${parents} > 1 OR ${incomplete} > 0 OR ${preferences} > 1`).limit(1)
        .setParameter('overviewIntegrityUuidPattern', UUID_IDENTITY_PATTERN);
    const ambiguous = await withOverviewSource(query, source).getRawOne<{
        rootCount: number | string; identityCount: number | string; parentCount: number | string;
        incomplete: number | string; preferenceCount: number | string;
    }>();
    if (ambiguous && (Number(ambiguous.rootCount) > 1 || Number(ambiguous.identityCount) > 1
        || Number(ambiguous.parentCount) > 1 || Number(ambiguous.incomplete) > 0)) {
        throw new RootIdentityScopeError();
    }
    if (ambiguous) throw new VisibilityPreferenceScopeError();
}

/** Project personal placement without turning the CTE itself into a handwritten query. */
function overviewPlacementQuery(manager: EntityManager, source: string): SelectQueryBuilder<ObjectLiteral> {
    // source is one of the private CTE identifiers above, never request input.
    return manager.createQueryBuilder().from(source, 'root').select('root.*')
        .addSelect(`CASE WHEN root.visibility = 'HIDDEN' THEN 1
             WHEN root.visibility = 'SHOWN' THEN 0
             ELSE root.effectiveArchived END`, 'overviewHidden');
}

/**
 * Compute search as a boolean while reading the root, before UNION materialization.
 * Copying TEXT descriptions into temporary tables forced disk-backed work even
 * for a 24-card page. Only matching and identity fields belong in this stage;
 * even titles are loaded after grouping so wide strings cannot inflate it.
 */
function addOverviewMatchProjection(builder: SelectQueryBuilder<BaseEntity>, type: EntityType, query: OverviewQuery): void {
    const alias = builder.alias;
    const conditions: string[] = [];
    if (query.type !== 'all' && query.type !== type) {
        builder.addSelect('0', 'matches');
        return;
    }
    if (query.q) {
        // Use an explicit escape character rather than depending on the server's
        // NO_BACKSLASH_ESCAPES mode. A user's percent/underscore is ordinary text.
        const pattern = `%${query.q.toLowerCase().replace(/[!%_]/g, '!$&')}%`;
        conditions.push(`(
            LOWER(CONVERT(${alias}.title USING utf8mb4)) COLLATE utf8mb4_bin LIKE :overviewPattern ESCAPE '!'
            OR LOWER(CONVERT(COALESCE(${alias}.description, '') USING utf8mb4)) COLLATE utf8mb4_bin LIKE :overviewPattern ESCAPE '!'
            OR CONVERT(:overviewCardType USING utf8mb4) COLLATE utf8mb4_bin LIKE :overviewPattern ESCAPE '!'
        )`);
        builder.setParameter('overviewPattern', pattern);
    }
    builder.addSelect(conditions.length ? conditions.join(' AND ') : '1', 'matches');
}

/** Filter both ordinary roots and eligible parents to the requested private placement region. */
function overviewRegionSource(manager: EntityManager, source: OverviewSource, query: OverviewQuery): OverviewSource {
    const hidden = query.region === 'hidden' ? 1 : 0;
    return {
        expressions: [...source.expressions,
        {alias: 'overview_region', query: manager.createQueryBuilder().from('overview_eligible', 'eligible')
                .select('eligible.*').where('eligible.overviewHidden = :overviewRegionHidden', {overviewRegionHidden: hidden})},
        {alias: 'overview_parent_region', query: manager.createQueryBuilder().from('overview_events', 'parent')
                .select('parent.*').where('parent.overviewHidden = :overviewRegionHidden', {overviewRegionHidden: hidden})},
        ],
        parameters: source.parameters,
    };
}

/**
 * A child is represented by its event only when that event is independently in
 * this same collection and visibility region. Search applies to underlying roots;
 * an event can therefore remain as navigation to a matching child. This mapping
 * occurs before the mixed-grid LIMIT, so large events occupy one overview slot.
 */
function overviewRepresentativeSource(manager: EntityManager, source: OverviewSource): OverviewSource {
    return {
        expressions: [...source.expressions,
        {alias: 'overview_matches', query: manager.createQueryBuilder().from('overview_region', 'item')
                .select('item.*').where('item.matches = :overviewMatchFlag', {overviewMatchFlag: 1})},
        {alias: 'overview_representatives', query: manager.createQueryBuilder().from('overview_matches', 'item')
                // Archive projection already resolved this exact physical parent
                // while preserving every logical companion for the scope check.
                .leftJoin('overview_parent_region', 'parent', `parent.id = ${sqlCoercibleText('item.archiveParentId')}`
                    + ` AND ${sqlIdentityEqual('parent.id', 'item.eventId', ':overviewRepresentativeUuidPattern')}`)
                // A native UUID result arm would coerce a text-only opaque child
                // identity to NULL even when that parent arm was not selected.
                .select('CASE WHEN parent.id IS NULL THEN item.id ELSE CONVERT(parent.id USING utf8mb4) COLLATE utf8mb4_bin END', 'id')
                .addSelect('CASE WHEN parent.id IS NULL THEN item.type ELSE parent.type END', 'type')
                .addSelect('CASE WHEN parent.id IS NULL THEN item.eventId ELSE NULL END', 'eventId')
                .addSelect('CASE WHEN parent.id IS NULL THEN item.visibility ELSE parent.visibility END', 'visibility')
                .setParameter('overviewRepresentativeUuidPattern', UUID_IDENTITY_PATTERN)},
        {alias: 'overview_cards', query: manager.createQueryBuilder().from('overview_representatives', 'representative')
                .select('representative.id', 'id').addSelect('representative.type', 'type')
                .addSelect('representative.eventId', 'eventId').addSelect('representative.visibility', 'visibility')
                // Opaque case, accents and trailing bytes remain distinct even
                // when a derived column has a PAD SPACE comparison collation.
                .addSelect('COUNT(*)', 'matchingCount').groupBy('representative.id').addGroupBy(sqlTextBytes('representative.id'))
                .addGroupBy('representative.type').addGroupBy('representative.eventId')
                .addGroupBy(sqlTextBytes('representative.eventId')).addGroupBy('representative.visibility')},
        ],
        parameters: source.parameters,
    };
}

function clampOverviewPage(page: number, count: number): number {
    return Math.max(1, Math.min(page, Math.ceil(count / OVERVIEW_PAGE_SIZE)));
}

function overviewCard(row: OverviewRootRow & OverviewDisplayRow, visibility: Map<string, PersonalVisibility>): Entity {
    const card = convertEntity(row, row.type);
    const preference = row.visibility === 'HIDDEN' ? 'hidden' : row.visibility === 'SHOWN' ? 'shown' : 'default';
    visibility.set(archiveKey(card), preference);
    return card;
}

/** Load full display fields only for a selected page, in at most one query per type. */
async function loadOverviewCards(manager: EntityManager, rows: OverviewRootRow[], visibility: Map<string, PersonalVisibility>): Promise<Entity[]> {
    const fields = new Map<string, OverviewDisplayRow>();
    // Hydrate only selected identities, batching by physical resource table.
    // Wide descriptions/images stay outside membership UNION/pagination queries.
    for (const type of OVERVIEW_TYPES) {
        const ids: string[] = [];
        for (const row of rows) if (row.type === type) ids.push(row.id);
        if (!ids.length) continue;
        const displayRows = await getRootRepository(manager, type).createQueryBuilder('display')
            .select('display.id', 'id').addSelect('display.title', 'title')
            .addSelect('display.description', 'description').addSelect('display.header_img', 'headerImg')
            .addSelect('display.owner_id', 'ownerId')
            .where(rootIdentityWhere(ids)).getRawMany<OverviewDisplayRow>();
        for (const row of displayRows) fields.set(archiveKey({type, id: row.id}), row);
    }
    // Rejoin display data in the page's original mixed order. A disappeared row
    // contributes no placeholder card or new membership.
    const cards: Entity[] = [];
    for (const row of rows) {
        const display = fields.get(archiveKey(row));
        if (display) cards.push(overviewCard({...row, ...display}, visibility));
    }
    return cards;
}

/**
 * Sort representative identities using indexed root lookups after grouping.
 * Keeping title strings outside the membership union avoids large temporary
 * tables for profiles with many linked children. Type-qualified joins preserve
 * polymorphic identities even when two root tables contain the same UUID.
 */
function overviewCardPage(manager: EntityManager, query: OverviewQuery, children = false): SelectQueryBuilder<ObjectLiteral> {
    const page = manager.createQueryBuilder().select('card.*')
        .from(children ? 'overview_region' : 'overview_cards', 'card');
    // Resource-qualified title lookups avoid collisions between table-local IDs
    // while retaining the deterministic title/type/id ordering before LIMIT.
    const titles: string[] = [];
    for (const type of OVERVIEW_TYPES) {
        const alias = `overviewTitle_${type}`;
        const parameter = `overviewTitleType_${type}`;
        // The representative carries its actual Root/parent PK spelling. Keep
        // that indexed physical candidate and the independent logical guard;
        // the type arm prevents an opaque peer key being parsed as native UUID.
        const physicalKey = sqlCoercibleText(`CASE WHEN card.type = :${parameter} THEN card.id ELSE NULL END`);
        page.leftJoin(getRootRepository(manager, type).metadata.tablePath, alias,
            `card.type = :${parameter} AND ${alias}.id = ${physicalKey}`
            + ` AND ${sqlIdentityEqual(`${alias}.id`, 'card.id', ':overviewPageUuidPattern')}`,
            {[parameter]: type, overviewPageUuidPattern: UUID_IDENTITY_PATTERN});
        titles.push(`${alias}.title`);
    }
    const title = `COALESCE(${titles.join(', ')})`;
    page.orderBy(`LOWER(CONVERT(${title} USING utf8mb4)) COLLATE utf8mb4_bin`)
        .addOrderBy('card.type').addOrderBy(sqlTextBytes('card.id'))
        .limit(OVERVIEW_PAGE_SIZE)
        .offset(((children ? query.childPage : query.page) - 1) * OVERVIEW_PAGE_SIZE);
    // A child page is constrained to the selected event and current search;
    // representative pages use the already grouped eligible card set.
    if (children) page.where(`${sqlIdentityEqual('card.eventId', ':overviewSelectedEvent', ':overviewPageUuidPattern')} AND card.matches = 1`,
        {overviewSelectedEvent: query.eventId});
    return page;
}

/** Count only eligible children of the bounded set of displayed event cards. */
async function overviewChildCounts(manager: EntityManager, source: OverviewSource, eventIds: string[]): Promise<Map<string, OverviewChildCount>> {
    const counts = new Map<string, OverviewChildCount>();
    if (!eventIds.length) return counts;
    // Count each logical Event once across valid retained UUID spellings. The
    // private returned key is canonical only for UUIDs; opaque text stays exact.
    const eventKey = sqlIdentityKey('child.eventId', ':overviewChildUuidPattern');
    const query = manager.createQueryBuilder().from('overview_region', 'child')
        .select(`CONVERT(${eventKey} USING utf8mb4)`, 'eventId').addSelect('COUNT(*)', 'total').addSelect('SUM(child.matches)', 'matching')
        .where(new Brackets(scope => {
            // A page contains at most 24 parents. Bind each complete identity
            // separately; an opaque value must never become a UUID-case alias.
            for (const [index, eventId] of eventIds.entries()) {
                const parameter = `overviewChildEvent${index}`;
                scope.orWhere(sqlIdentityEqual('child.eventId', `:${parameter}`, ':overviewChildUuidPattern'), {[parameter]: eventId});
            }
        })).groupBy(eventKey).setParameter('overviewChildUuidPattern', UUID_IDENTITY_PATTERN);
    const rows = await withOverviewSource(query, source).getRawMany<OverviewChildCount>();
    for (const row of rows) counts.set(uuidKey(row.eventId), row);
    return counts;
}

/** Read one surface using a caller-owned transaction, never an event's full relations. */
async function readOverviewRegion(manager: EntityManager, profileId: string, input: OverviewQuery): Promise<OverviewReadResult> {
    // Navigation is validated and normalized by userController before this DBAL call.
    // Keep a local copy because bounded pagination adjusts page numbers in the read result.
    const query = {...input};
    const source = overviewSource(manager, profileId, query);
    await assertOverviewIdentityScope(manager, source);
    const region = overviewRegionSource(manager, source, query);
    const representatives = overviewRepresentativeSource(manager, region);
    const typeCounts = manager.createQueryBuilder().from('overview_eligible', 'eligible')
        .select('eligible.type', 'type').addSelect('eligible.overviewHidden', 'overviewHidden')
        .addSelect('COUNT(*)', 'total').groupBy('eligible.type').addGroupBy('eligible.overviewHidden');
    const counts = await withOverviewSource(typeCounts, source).getRawMany<OverviewTypeCount>();
    const result: OverviewReadResult = {
        query, items: [], collectionTotal: 0, hiddenTotal: 0, regionTotal: 0,
        matchingTotal: 0, cardTotal: 0, childTotal: 0, types: [], pageSize: OVERVIEW_PAGE_SIZE,
        archiveSnapshot: new Map(), visibility: new Map(), contextEvents: [],
    };
    for (const count of counts) {
        const total = Number(count.total);
        const hidden = Number(count.overviewHidden) === 1;
        result.collectionTotal += total;
        if (hidden) result.hiddenTotal += total;
        if (hidden === (query.region === 'hidden')) {
            result.regionTotal += total;
            result.types.push(count.type);
        }
    }
    // Empty collections need no representative or card queries. Counts still let
    // the renderer distinguish a genuinely empty collection from hidden content.
    if (!result.regionTotal) {
        result.query = {...query, page: 1, childPage: 1, eventId: undefined};
        return result;
    }

    const cardTotals = manager.createQueryBuilder().from('overview_cards', 'card')
        .select('COALESCE(SUM(card.matchingCount), 0)', 'matchingTotal').addSelect('COUNT(*)', 'cardTotal');
    const totals = await withOverviewSource(cardTotals, representatives).getRawOne<{matchingTotal: number | string; cardTotal: number | string}>();
    result.matchingTotal = Number(totals!.matchingTotal);
    result.cardTotal = Number(totals!.cardTotal);
    query.page = clampOverviewPage(query.page, result.cardTotal);

    if (query.eventId) {
        // A stale/forged selection cannot act as a container. Its surviving
        // children naturally reappear in the mixed grid through the same query.
        const parent = manager.createQueryBuilder().from('overview_parent_region', 'parent')
            .select('parent.*').where(sqlIdentityEqual('parent.id', ':overviewSelectedEvent', ':overviewSelectedUuidPattern'),
                {overviewSelectedEvent: query.eventId, overviewSelectedUuidPattern: UUID_IDENTITY_PATTERN}).limit(1);
        const parents = await withOverviewSource(parent, region).getRawMany<OverviewRootRow>();
        if (parents.length) {
            [result.event] = await loadOverviewCards(manager, parents, result.visibility);
            const childCounts = await overviewChildCounts(manager, region, [query.eventId]);
            const count = childCounts.get(uuidKey(query.eventId));
            const matching = Number(count?.matching ?? 0);
            result.childTotal = Number(count?.total ?? 0);
            result.event.overview = {total: result.childTotal, matching};
            query.childPage = clampOverviewPage(query.childPage, matching);
            const page = overviewCardPage(manager, query, true);
            const rows = await withOverviewSource(page, region).getRawMany<OverviewRootRow>();
            result.items = await loadOverviewCards(manager, rows, result.visibility);
            return result;
        }
        query.eventId = undefined;
    }

    query.childPage = 1;
    const page = overviewCardPage(manager, query);
    const rows = await withOverviewSource(page, representatives).getRawMany<OverviewRootRow>();
    const eventIds: string[] = [];
    result.items = await loadOverviewCards(manager, rows, result.visibility);
    for (const card of result.items) {
        if (card.type === 'event') eventIds.push(card.id);
    }
    const childCounts = await overviewChildCounts(manager, region, eventIds);
    for (const card of result.items) {
        const count = card.type === 'event' ? childCounts.get(uuidKey(card.id)) : undefined;
        if (count) card.overview = {total: Number(count.total), matching: Number(count.matching)};
    }
    return result;
}

/**
 * Read only bounded card pages and their lifecycle inputs in a common snapshot.
 * Context parents are presentation inputs, never additional overview members;
 * the controller must check their ACCESS_VIEW before revealing a title/link.
 */
export async function getOverviewPages(profileId: string, queries: OverviewQuery[]): Promise<OverviewReadResult[]> {
    /** Read ordered bounded surfaces, then attach one shared lifecycle and context-parent snapshot. */
    async function readPages(manager: EntityManager): Promise<OverviewReadResult[]> {
        const results: OverviewReadResult[] = [];
        const references: ArchiveReference[] = [];
        const contextIds = new Set<string>();
        // Sequential reads share one connection/snapshot; parallel transaction
        // queries do not gain database concurrency and obscure read ordering.
        for (const query of queries) {
            const result = await readOverviewRegion(manager, profileId, query);
            results.push(result);
            for (const item of result.items) {
                references.push(item);
                if (item.eventId) contextIds.add(item.eventId);
            }
            if (result.event) references.push(result.event);
        }
        // Batch lifecycle/context inputs after page selection. Repeated parent
        // IDs need one context read; these parents never become extra members.
        const archives = await getArchiveSnapshot(references, manager);
        const contextEvents: Entity[] = [];
        if (contextIds.size) {
            const parents = await getRootRepository(manager, 'event').createQueryBuilder('parent')
                .select('parent.id', 'id').addSelect('parent.title', 'title').addSelect('parent.owner_id', 'ownerId')
                .where(rootIdentityWhere(Array.from(contextIds))).getRawMany<Pick<OverviewDisplayRow, 'id' | 'title' | 'ownerId'>>();
            for (const parent of parents) contextEvents.push(convertEntity(parent, 'event'));
        }
        // Every returned surface receives the same completed context objects
        // from this connection, rather than racing a later page-specific read.
        for (const result of results) {
            result.archiveSnapshot = archives;
            result.contextEvents = contextEvents;
        }
        return results;
    }
    return AppDataSource.transaction('REPEATABLE READ', readPages);
}

/** Test actual managed-or-participating overview membership on the visibility writer's manager, without granting generic view access. */
export async function isOverviewMember(profileId: string, ref: ArchiveReference, manager: EntityManager): Promise<boolean> {
    // Either overview permits a private choice. The managed query already includes
    // ownership and explicit administration assignments, so do not reduce
    // this to an owner check or accept an arbitrary entity just because it is viewable.
    const repository = getRootRepository(manager, ref.type);
    const managed = createManagedEntityQuery(repository, ref.type, profileId)
        .andWhere({id: Equal(ref.id)});
    if (await managed.getExists()) {
        return true;
    }

    // Use the same transaction manager as the preference write. The query's existing
    // joins/predicates remain the single source of truth for current participation.
    const participation = participationQueries[ref.type](profileId, manager);
    participation.andWhere({id: Equal(ref.id)});
    return participation.getExists();
}

/** Compare a preference's paired kind/Root using trusted SQL expressions and bound values. */
function visibilityPreferenceTargetPredicate(alias: string, type: string, id: string, uuidPattern: string): string {
    // Only this known CHAR(36) field loses structural transport padding. Kinds
    // remain exact, and the shared identity helper preserves opaque Root spelling.
    return `(${alias}.entity_type = ${type} AND ${sqlTextEqual(`${alias}.entity_type`, type)}`
        + ` AND ${sqlIdentityEqual(`RTRIM(${alias}.entity_id)`, id, uuidPattern)})`;
}

/**
 * Personal visibility belongs to a profile, not to shared entity state.
 * Only apply preferences to entities already discovered through current membership;
 * a retained preference must never create a card or grant access on its own.
 * Root IDs are polymorphic, so a normal domain DELETE can leave a preference row.
 * That row has no visible effect without an existing, discovered root; newly created
 * or duplicated entities receive fresh UUIDs. Deleting the profile removes its rows
 * through the profile foreign key. Do not use this table to discover overview entities.
 */
export async function getVisibilityPreferences(profileId: string, refs: ArchiveReference[]): Promise<Map<string, PersonalVisibility>> {
    const preferences = new Map<string, PersonalVisibility>();
    // An absent actor never owns a choice, even if historical text storage
    // contains an empty Profile key/FK. This supplies no Root-shape restriction.
    if (!profileId) return preferences;
    // Administration and participation may contain the same root. Resolve its one
    // profile-specific choice once, then apply it to both existing appearances.
    const unique = new Map<string, ArchiveReference>();
    for (const ref of refs) {
        unique.set(archiveKey(ref), ref);
    }
    const references = Array.from(unique.values());
    const repository = AppDataSource.getRepository(EntityVisibilityPreference);

    // Bound the OR conditions for large overviews. Each condition includes the profile
    // and the complete type/id pair; separate IN lists could match unintended pairs.
    // An empty reference list naturally performs no query and returns no preferences.
    for (let offset = 0; offset < references.length; offset += 250) {
        const query = repository.createQueryBuilder('preference')
            .where(profileReferencePredicate(repository.manager, 'preference.profile_id', ':preferenceProfileId', ':preferenceUuidPattern'),
                {preferenceProfileId: profileId, preferenceUuidPattern: UUID_IDENTITY_PATTERN})
            .andWhere(new Brackets(where => {
                // Keep each complete kind/Root pair inside this actor's exact FK
                // scope; independent lists could attach another tuple's choice.
                for (const [index, ref] of references.slice(offset, offset + 250).entries()) {
                    const type = `preferenceType${index}`;
                    const id = `preferenceId${index}`;
                    where.orWhere(visibilityPreferenceTargetPredicate('preference', `:${type}`, `:${id}`, ':preferenceUuidPattern'),
                        {[type]: ref.type, [id]: ref.id});
                }
            }));
        const rows = await query.getMany();
        for (const row of rows) {
            // Translate the storage enum at this boundary. Missing map entries mean
            // 'default'. Refuse duplicate logical choices instead of last-row wins.
            const key = archiveKey({type: row.entityType, id: row.entityId.replace(/ +$/, '')});
            if (preferences.has(key)) throw new VisibilityPreferenceScopeError();
            preferences.set(key, row.visibility === 'HIDDEN' ? 'hidden' : 'shown');
        }
    }
    return preferences;
}

/** Refuse colliding physical evidence without selecting a survivor or changing another preference. */
class VisibilityPreferenceScopeError extends Error {
    constructor() {
        super('Personal visibility preference identity is ambiguous or outside the selected scope');
        this.name = 'VisibilityPreferenceScopeError';
    }
}

/** Write one admitted preference on the caller's existing manager, preserving retained tuple spelling and tracking. */
export async function setVisibility(profileId: string, ref: ArchiveReference, visibility: PersonalVisibility, manager: EntityManager = AppDataSource.manager): Promise<void> {
    const repository = manager.getRepository(EntityVisibilityPreference);
    // Native unique-key collisions must be inspected as well as exact identities:
    // a CI alias must never become an upsert target or a broader default deletion.
    const rows = await repository.createQueryBuilder('preference')
        .where('preference.entity_type = :type', {type: ref.type})
        .andWhere(`(preference.profile_id = :profileId OR ${sqlIdentityEqual('preference.profile_id', ':profileId', ':uuidPattern')})`)
        .andWhere(`(preference.entity_id = :entityId OR ${sqlIdentityEqual('RTRIM(preference.entity_id)', ':entityId', ':uuidPattern')})`)
        .setParameters({profileId, entityId: ref.id, uuidPattern: UUID_IDENTITY_PATTERN}).limit(2).getMany();
    // Only this known CHAR(36) field loses structural ASCII-space padding.
    // Submitted opaque IDs and the VARCHAR kind retain their exact spelling.
    if (rows.length > 1 || rows.some(row => row.entityType !== ref.type || !sameUuid(row.profileId, profileId)
        || !sameUuid(row.entityId.replace(/ +$/, ''), ref.id))) throw new VisibilityPreferenceScopeError();
    // Broad collision inspection must retain the candidate above. Membership
    // in this Root does not let a case-different actor change another physical
    // Profile's private choice when their logical identity is ambiguous.
    for (const row of rows) {
        if (!await isSameProfileReference(manager, row.profileId, profileId)) throw new VisibilityPreferenceScopeError();
    }
    const existing = rows[0];

    // Absence represents the default. An existing numeric PK identifies exactly
    // the tuple selected above, independently of its physical column collation.
    if (visibility === 'default') {
        if (existing) await repository.delete(existing.id);
        return;
    }
    const target = {entityType: existing?.entityType ?? ref.type, entityId: existing?.entityId ?? uuidKey(ref.id),
        profile: {id: existing?.profileId ?? profileId}};
    const storedVisibility = visibility === 'hidden' ? 'HIDDEN' : 'SHOWN';
    // Retain one native tuple upsert and let the current write decide no-op
    // tracking. A prior snapshot's equal value cannot suppress a requested write.
    await repository.upsert({...target, visibility: storedVisibility}, ['profile', 'entityType', 'entityId']);
}

/** Replace one migration capability on the caller's already admitted transaction. */
export async function generateMigrationToken(profileId: string, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(Profile);
    // Token generation and its lifetime stay in the established persistence owner.
    const token = generateUniqueToken();
    const expiration = new Date(Date.now() + (3_600_000 * 24));
    await repo.update({id: profileId}, {
        migrationToken: token,
        migrationTokenExpiration: expiration
    });
    return token;
}

export async function verifyMigrationToken(token: string) {
    const repo = AppDataSource.getRepository(Profile);
    return await repo.findOne({
        where: {
            migrationToken: token,
            migrationTokenExpiration: MoreThan(new Date())
        },
        relations: {
            user: true,
            guest: true,
        }
    });
}

/** Hold the profile row while the feature checks current ownership or consumes its token. */
export function withMigrationProfileTransaction<Result>(profileId: string,
    operation: (manager: EntityManager, profile: Profile | null) => Promise<Result>,
    source?: Pick<Profile, 'userId' | 'guestId'>, recipientId?: number): Promise<Result> {
    /** Reissuance and consumption serialize on the same profile, with no request or policy dependency. */
    async function lockProfile(manager: EntityManager): Promise<Result> {
        // Share the established lock order with manager-bound profile editing;
        // this standalone migration entry retains its original transaction.
        const profile = await lockProfileForOwner(profileId, manager, source, recipientId);
        return operation(manager, profile);
    }
    return AppDataSource.transaction('READ COMMITTED', lockProfile);
}

/** Lock supplied owner rows before the selected Profile on an existing transaction.
 * Business callers decide whether the returned profile still belongs to that owner. */
export async function lockProfileForOwner(profileId: string, manager: EntityManager,
    source?: Pick<Profile, 'userId' | 'guestId'>, recipientId?: number): Promise<Profile | null> {
    // Transfers and edits share owner-before-profile ordering with deletion's
    // FK writes. Stable User order also serializes reciprocal transfers.
    const userIds = [...new Set([source?.userId, recipientId].filter((id): id is number => typeof id === 'number'))].sort((a, b) => a - b);
    for (const id of userIds) {
        await lockIdentityOwner({userId: id}, manager);
    }
    if (source?.guestId) {
        await lockIdentityOwner({guestId: source.guestId}, manager);
    }
    return manager.getRepository(Profile).findOne({where: {id: profileId}, lock: {mode: 'pessimistic_write'}});
}

/** Read/retain an identity owner lock on the caller's transaction. */
export async function lockIdentityOwner(profile: Pick<Profile, 'userId' | 'guestId'>, manager: EntityManager): Promise<User | Guest | null> {
    // Transfer prelocks candidate owner rows before its profile; deletion calls
    // this before its FK changes. READ COMMITTED observes prior committed cleanup.
    // A preserved numeric zero is still a User reference; only nullish values mean absence.
    if (profile.userId !== undefined && profile.userId !== null) {
        return manager.getRepository(User).findOne({where: {id: profile.userId}, lock: {mode: 'pessimistic_write'}});
    }
    if (profile.guestId) {
        return manager.getRepository(Guest).findOne({where: {id: profile.guestId}, lock: {mode: 'pessimistic_write'}});
    }
    return null;
}

/** Mechanical scope failure; the feature owns any request error, status and deliberate-review response. */
export class ProfileReferenceScopeError extends Error {
    readonly reason: ProfileReferenceScopeFailure;

    constructor(reason: ProfileReferenceScopeFailure) {
        super(reason === 'missing-profile' ? 'Profile reference scope contains a missing Profile'
            : reason === 'unplanned-owner' ? 'Profile reference moved to an unplanned owner'
                : reason === 'ambiguous-profile' ? 'Profile references have ambiguous UUID identity'
                    : reason === 'ambiguous-owner' ? 'Profile references have ambiguous owner identity' : 'Profile reference is outside the admitted command scope');
        this.name = 'ProfileReferenceScopeError';
        this.reason = reason;
    }
}

/** Validate a present already-loaded Guest reference without resolving or requiring an identity owner. */
export function assertProfileGuestReference(profile: Profile | null | undefined): void {
    // Nullable/deleted Guest relations and numeric User ownership retain their
    // existing meaning; a CI join cannot select another Guest's contact details.
    if (profile?.guest && !sameUuid(profile.guestId, profile.guest.id)) throw new ProfileReferenceScopeError('ambiguous-owner');
}

/** Validate an already-loaded raw Profile/contact projection, retaining the caller's mismatch error category. */
export function assertLoadedProfileReference(reference: string | null | undefined, profile: Profile | null | undefined,
    mismatchError?: () => Error): void {
    // Nullable or omitted relations keep their existing fallback. The owning
    // projection may retain its established domain error for a false Profile
    // join; Guest contact identity still has this one shared validation owner.
    if (profile && !sameUuid(reference, profile.id)) throw mismatchError?.() ?? new ProfileReferenceScopeError('ambiguous-profile');
    assertProfileGuestReference(profile);
}

/** Keep discovery and current re-reads on the same minimal owner-fact projection. */
function profileReferenceQuery(manager: EntityManager): SelectQueryBuilder<Profile> {
    return manager.getRepository(Profile).createQueryBuilder('profile')
        .select('profile.id', 'id').addSelect('profile.user_id', 'userId').addSelect('profile.guest_id', 'guestId');
}

/** Missing owner columns are failed evidence, never an apparently detached Profile. */
function normalizeProfileReference(row: ProfileReferenceFact): ProfileReferenceFact {
    const validUser = row.userId === null || typeof row.userId === 'number' && Number.isSafeInteger(row.userId);
    const validGuest = row.guestId === null || isUuidIdentity(row.guestId);
    if (!isUuidIdentity(row.id) || !validUser || !validGuest) throw new Error('Profile reference facts are incomplete');
    return {id: row.id, userId: row.userId, guestId: row.guestId};
}

/** Merge real persisted identities, refusing two textual keys that spell the same application UUID. */
function collectProfileReferences(result: Map<string, ProfileReferenceFact>, rows: readonly ProfileReferenceFact[]): void {
    for (const row of rows) {
        const fact = normalizeProfileReference(row);
        const key = uuidKey(fact.id);
        const previous = result.get(key);
        if (previous && previous.id !== fact.id) throw new ProfileReferenceScopeError('ambiguous-profile');
        result.set(key, fact);
    }
}

/**
 * Resolve minimal Profile facts on the caller's snapshot, retaining exact stored key spelling.
 * Every bounded batch uses complete UUID equivalence, so a canonical hit cannot hide a retained
 * mixed-case companion. Native UUID keys retain the shared bare-PK comparison branch.
 */
export async function getProfileReferences(manager: EntityManager = AppDataSource.manager, profileIds: readonly string[]): Promise<readonly ProfileReferenceFact[]> {
    if (!Array.isArray(profileIds)) throw new TypeError('Profile references must be an array');
    for (const id of profileIds) if (!isUuidIdentity(id)) throw new TypeError('Profile references require complete UUID identities');
    const ids = [...new Set(profileIds.map(uuidKey))].sort();
    const result = new Map<string, ProfileReferenceFact>();
    // Keep the same minimal facts and read phase; do not select a survivor before
    // existing owner/Profile locking or hide aliases behind a partial fast lookup.
    for (let offset = 0; offset < ids.length; offset += 100) {
        const rows = await constrainProfileIdentities(profileReferenceQuery(manager), ids.slice(offset, offset + 100))
            .getRawMany<ProfileReferenceFact>();
        collectProfileReferences(result, rows);
    }
    return ids.flatMap(id => result.has(id) ? [result.get(id)!] : []);
}

/** Apply complete UUID scope through the existing native/text identity owner to a Profile query. */
function constrainProfileIdentities(query: SelectQueryBuilder<Profile>, ids: readonly string[]): SelectQueryBuilder<Profile> {
    if (!ids.length) return query.andWhere('0');
    return query.andWhere(new Brackets(where => {
        // Callers establish UUID equivalence before entering this private query;
        // every value remains bound and arbitrary physical casing stays visible.
        for (const [index, id] of ids.entries()) {
            const parameter = `profileIdentity${index}`;
            where.orWhere(sqlUuidIdentityEqual(`${query.alias}.id`, `:${parameter}`), {[parameter]: id});
        }
    }));
}

/** Build a complete id-only Profile lookup on the caller's manager, without contact or owner eligibility. */
export function getProfileIdentityQuery(manager: EntityManager, profileId: string): SelectQueryBuilder<Profile> {
    const query = profileReferenceQuery(manager).select('profile.id', 'id');
    if (!profileId) return query.where('0');
    return query.where(sqlIdentityEqual('profile.id', ':profileIdentityKey', ':profileIdentityUuidPattern'),
        {profileIdentityKey: profileId, profileIdentityUuidPattern: UUID_IDENTITY_PATTERN});
}

/** Refuse only ambiguous physical UUIDs actually entering a consumer's canonical Profile index. */
export async function assertUnambiguousProfileIdentities(profileIds: readonly (string | null | undefined)[],
    manager: EntityManager = AppDataSource.manager): Promise<void> {
    const ids = [...new Set(profileIds.filter(isUuidIdentity).map(uuidKey))];
    // Exact opaque keys do not acquire UUID-case aliases. Missing Profiles keep
    // their existing absence/race behavior; neither owner nor contact is read.
    for (let offset = 0; offset < ids.length; offset += 100) {
        const rows = await constrainProfileIdentities(profileReferenceQuery(manager).select('profile.id', 'id'), ids.slice(offset, offset + 100))
            .getRawMany<{id: string}>();
        assertUniqueProfileIdentityIds(rows);
    }
}

/** Check complete identity projections without requiring User/Guest facts or choosing a surviving spelling. */
function assertUniqueProfileIdentityIds(rows: readonly Pick<Profile, 'id'>[]): void {
    const identities = new Set<string>();
    for (const row of rows) {
        const key = uuidKey(row.id);
        if (identities.has(key)) throw new ProfileReferenceScopeError('ambiguous-profile');
        identities.add(key);
    }
}

/** Compose Profile-FK identity inside an existing query; only case fallback requires one physical Profile. */
export function profileReferencePredicate(manager: EntityManager, stored: string, key: string, uuidPattern: string): string {
    // Expressions are trusted DBAL identifiers/binds. The native generated count
    // shares this statement/snapshot and adds no Profile, owner or contact read stage.
    const count = profileReferenceQuery(manager).select('COUNT(*)')
        .where(sqlIdentityEqual('profile.id', key, uuidPattern));
    return qualifiedProfileReference(stored, key, uuidPattern, `(${count.getQuery()}) = 1`);
}

/** Apply the shared selected-actor predicate directly to an owning Profile FK in native ORM reads. */
export function profileReference(manager: EntityManager, profileId: string) {
    // Keep bound actor names separate from Root FK scopes in the same query.
    // This plain-read operator is not used inside originally unlocked DML.
    return Raw(alias => profileId ? profileReferencePredicate(manager, alias, ':selectedProfileId', ':selectedProfileUuidPattern') : '0',
        {selectedProfileId: profileId, selectedProfileUuidPattern: UUID_IDENTITY_PATTERN});
}

/** Share exact-reference retention and conditional UUID casing between source queries and prepared writes. */
function qualifiedProfileReference(stored: string, key: string, uuidPattern: string, caseFallback: string): string {
    // Keep the shared outer predicate visible for native FK index lookup. Exact
    // bytes retain legacy behavior, including opaque references, without a new gate.
    return `(${sqlIdentityEqual(stored, key, uuidPattern)} AND (${sqlTextEqual(stored, key)} OR ${caseFallback}))`;
}

/** Prepare the case-only reference proof on a plain read before an originally unlocked native mutation. */
export async function prepareProfileReference(manager: EntityManager, profileId: string) {
    // Exact/opaque references remain usable even when no current Profile exists
    // or its UUID has companions. Only added UUID-case equivalence needs proof.
    // Keep this SELECT outside the mutation: a subquery in DELETE can acquire
    // implicit source locks under MariaDB's statement/mixed logging modes.
    const rows = isUuidIdentity(profileId)
        ? await getProfileIdentityQuery(manager, profileId).limit(2).getRawMany<{id: string}>() : [];
    return Raw(alias => profileId ? qualifiedProfileReference(alias, ':preparedProfileId', ':preparedProfileUuidPattern', ':preparedProfileCase = 1') : '0',
        {preparedProfileId: profileId, preparedProfileUuidPattern: UUID_IDENTITY_PATTERN, preparedProfileCase: rows.length === 1 ? 1 : 0});
}

/** Compare present Profile references, proving singularity only when UUID casing differs. */
export async function isSameProfileReference(manager: EntityManager | undefined, left: string | null | undefined,
    right: string | null | undefined, ambiguity: 'refuse' | 'unmatched' = 'refuse'): Promise<boolean> {
    // Preserve exact physical/opaque identity and absence behavior. Only a new
    // case-equivalence decision needs the minimal same-manager identity proof.
    if (typeof left !== 'string' || !left || typeof right !== 'string' || !right) return false;
    if (left === right) return true;
    if (!sameUuid(left, right)) return false;
    const matches = await getProfileIdentityQuery(manager ?? AppDataSource.manager, left).limit(2).getRawMany<{id: string}>();
    if (matches.length > 1) {
        if (ambiguity === 'unmatched') return false;
        throw new ProfileReferenceScopeError('ambiguous-profile');
    }
    return matches.length === 1;
}

/**
 * Retain the complete admitted Profile-reference scope before resource locks or Profile FK writes.
 * Existing actor/Session admission precedes this operation. It owns no transaction and must run
 * at the command's entry, never as a late correction inside an already resource/FK-locked callback.
 * Only actual Profile facts/FKs belong in this scope; immutable creator UUID evidence alone does not.
 */
export async function lockProfileReferences(manager: EntityManager, profileIds: readonly string[]): Promise<readonly ProfileReferenceFact[]> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Profile reference locking requires an active transaction');
    const discovered = await getProfileReferences(manager, profileIds);
    const ids = [...new Set(profileIds.map(uuidKey))].sort();
    if (discovered.length !== ids.length) throw new ProfileReferenceScopeError('missing-profile');
    const byId = new Map(discovered.map(profile => [uuidKey(profile.id), profile]));

    // Use the actual identity-owner primitive and established User-before-Guest order.
    // Sorting the entire owner set first avoids reciprocal multi-owner lock acquisition.
    const users = new Set(discovered.flatMap(profile => profile.userId === null ? [] : [profile.userId]));
    const guests = new Map<string, string>();
    for (const profile of discovered) {
        if (profile.guestId === null) continue;
        const key = uuidKey(profile.guestId);
        const previous = guests.get(key);
        // Canonical ordering cannot merge distinct binary-text owner keys. Refuse
        // observed ambiguity before locking rather than silently dropping a fence.
        if (previous !== undefined && previous !== profile.guestId) throw new ProfileReferenceScopeError('ambiguous-owner');
        guests.set(key, profile.guestId);
    }
    for (const userId of [...users].sort((left, right) => left - right)) await lockIdentityOwner({userId}, manager);
    for (const guestKey of [...guests.keys()].sort()) await lockIdentityOwner({guestId: guests.get(guestKey)!}, manager);

    const current: ProfileReferenceFact[] = [];
    // Shared Profile reads are current even after stale discovery. A control change to
    // another planned owner is revalidated normally; never chase an unplanned owner late.
    for (const id of ids) {
        const row = await profileReferenceQuery(manager)
            .where('profile.id = :id', {id: byId.get(id)!.id}).setLock('pessimistic_read').getRawOne<ProfileReferenceFact>();
        if (!row) throw new ProfileReferenceScopeError('missing-profile');
        const fact = normalizeProfileReference(row);
        if (fact.userId !== null && !users.has(fact.userId)
            || fact.guestId !== null && guests.get(uuidKey(fact.guestId)) !== fact.guestId) {
            throw new ProfileReferenceScopeError('unplanned-owner');
        }
        current.push(fact);
    }
    return current;
}

// This private callback registry admits only the exact reference set whose SQL owner/Profile
// locks were just acquired. It is not authorization, a Session mirror or a substitute for locks.
const profileReferenceScopes = new WeakMap<EntityManager, {runner: QueryRunner; facts: ReadonlyMap<string, ProfileReferenceFact>}>();
// Entry reservation rejects overlap before the asynchronous locking phase. It contains
// no facts and never satisfies a reference assertion or claims that SQL locks exist.
const profileReferenceEntries = new WeakSet<EntityManager>();

/**
 * Compose the actual reference locks with the command's body on one transaction/connection.
 * The transaction owner controls commit/rollback; this callback must not commit, restart or
 * nest its transaction or mutate Profiles. Profile edits retain their existing identity owner.
 */
export async function withProfileReferenceLocks<Result>(manager: EntityManager, profileIds: readonly string[],
    action: (facts: readonly ProfileReferenceFact[]) => Promise<Result>): Promise<Result> {
    if (profileReferenceEntries.has(manager)) throw new Error('Profile reference scopes cannot be nested, overlapped or extended');
    const runner = manager.queryRunner;
    if (!runner?.isTransactionActive || runner.isReleased) throw new Error('Profile reference locking requires an active transaction');
    profileReferenceEntries.add(manager);
    try {
        const locked = await lockProfileReferences(manager, profileIds);
        if (manager.queryRunner !== runner || !runner.isTransactionActive || runner.isReleased) {
            throw new Error('Profile reference locking requires the same active transaction');
        }
        const facts = locked.map(fact => Object.freeze({...fact}));
        // Register only after the real database locks exist, never from caller flags or structural evidence.
        profileReferenceScopes.set(manager, {runner, facts: new Map(facts.map(fact => [uuidKey(fact.id), fact]))});
        return await action(Object.freeze(facts));
    } finally {
        // The callback lifetime cannot admit later writes when a manager/connection is reused.
        profileReferenceScopes.delete(manager);
        profileReferenceEntries.delete(manager);
    }
}

/** Verify mechanical containment in the real entry's retained reference set; this never grants permission. */
export function assertProfileReferenceScope(manager: EntityManager, profileIds: readonly string[]): readonly ProfileReferenceFact[] {
    const scope = profileReferenceScopes.get(manager);
    if (!scope || manager.queryRunner !== scope.runner || !scope.runner.isTransactionActive || scope.runner.isReleased) {
        throw new ProfileReferenceScopeError('unplanned-profile');
    }
    // Empty sets still require the actual entry callback; a root-only legacy transaction is not an entry.
    if (!Array.isArray(profileIds)) throw new ProfileReferenceScopeError('unplanned-profile');
    for (const id of profileIds) {
        if (!isUuidIdentity(id) || !scope.facts.has(uuidKey(id))) throw new ProfileReferenceScopeError('unplanned-profile');
    }
    return profileIds.map(id => scope.facts.get(uuidKey(id))!);
}

export async function addProfileToUser(profileId: string, userId: number, em?: EntityManager) {
    const repo = em ? em.getRepository(Profile) : AppDataSource.getRepository(Profile);
    await repo.update({id: profileId}, {
        user: {id: userId},
    })
}

/** Clear a profile's existing account/guest association and default flag.
 * Return the former owner for shared feature cleanup, using the caller's
 * transaction when supplied; absent profiles/associations remain undefined. */
export async function removeProfileFromOwner(profileId: string, em?: EntityManager) {
    // Read both possible ownership relations through the same selected manager.
    const repo = em ? em.getRepository(Profile) : AppDataSource.getRepository(Profile);
    const profile = await repo.findOne({where: {id: profileId}, relations: {user: true, guest: true}});
    let owner;
    // Preserve user-first selection and clear only that stored association.
    if (profile?.user) {
        owner = profile.user;
        await repo.update({id: profileId}, {user: null, defaultForOwner: false});
    } else if (profile?.guest) {
        owner = profile.guest;
        await repo.update({id: profileId}, {guest: null, defaultForOwner: false});
    }

    return owner;
}

export async function removeMigrationToken(profileId: string, em?: EntityManager) {
    const repo = em ? em.getRepository(Profile) : AppDataSource.getRepository(Profile);
    await repo.update({id: profileId}, {migrationToken: null, migrationTokenExpiration: null});
}

/** Move ownership and retire its token on the supplied transaction, or one standalone transaction. */
export async function moveProfileToUserTx(profileId: string, userId: number, manager?: EntityManager) {
    /** Preserve the existing mutation order; feature admission and cleanup use the same manager when supplied. */
    async function moveProfile(em: EntityManager) {
        // Clear the source/default relationship before assigning the destination.
        const owner = await removeProfileFromOwner(profileId, em);
        await addProfileToUser(profileId, userId, em);
        // Retire the same capability before any transfer transaction can commit.
        await removeMigrationToken(profileId, em);
        return owner;
    }
    return manager ? moveProfile(manager) : AppDataSource.transaction(moveProfile);
}

export async function deleteUser(userId: number, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(User);
    const deleted = await repo.findOneBy({id: userId});
    await repo.delete({id: userId});
    return deleted;
}

export async function deleteGuest(guestId: string, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(Guest);
    const deleted = await repo.findOneBy({id: guestId});
    await repo.delete({id: guestId});
    return deleted;
}

export async function getProfilesForUser(userId: number, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(Profile);
    return await repo.findBy({user: {id: userId}});
}

/** Update the exact supplied name on the caller's connection. */
export async function updateProfileName(profileId: string, name: string, manager: EntityManager = AppDataSource.manager) {
    // Atomic editing supplies its completion manager; other callers retain the
    // ordinary sparse write without starting another transaction.
    const repo = manager.getRepository(Profile);
    await repo.update({id: profileId}, {name: name});
}

/** Change a profile's default flag atomically, clearing peer defaults only when selecting it. */
export async function updateProfileDefault(profileId: string, isDefault: boolean, manager?: EntityManager) {
    /** Clear defaults for this profile's stored account/guest owner before updating the selected row. */
    async function saveDefault(em: EntityManager): Promise<void> {
        const repo = em.getRepository(Profile);
        if (isDefault) {
            // Remove all other defaults for the owner of this profile if a new one is set
            const profile = await repo.findOneByOrFail({id: profileId});
            if (profile.userId !== undefined && profile.userId !== null) {
                // The equality operator keeps zero present while TypeORM maps
                // the User relation to its existing stored foreign key.
                await repo.update({user: {id: Equal(profile.userId)}}, {defaultForOwner: false});
            }
            if (profile.guestId) {
                await repo.update({guest: {id: profile.guestId}}, {defaultForOwner: false});
            }
        }
        // Unselecting skips peer lookups/updates entirely; selecting preserves
        // the existing user and guest owner branches in their original order.
        await repo.update({id: profileId}, {defaultForOwner: isDefault});
    }
    // A supplied manager is already inside the approved editing transaction.
    // Direct DBAL callers retain the existing standalone default transaction.
    if (manager) await saveDefault(manager);
    else await AppDataSource.transaction(saveDefault);
}

export async function createProfile(userId: number, name: string) {
    const repo = AppDataSource.getRepository(Profile);
    const profile = repo.create({user: {id: userId}, name: name});
    return await repo.save(profile);
}

/** Read the same full account/profile projection used by provider identity policy. */
export function findOidcAccount(oidcIssuer: string, oidcSub: string): Promise<User | null> {
    return AppDataSource.getRepository(User).findOne({where: oidcIdentityWhere(oidcIssuer, oidcSub), relations: {profiles: true}});
}

/** Read the email candidate on the caller's transaction, optionally fencing its
 * account row before loading the unchanged profile roster. Identity policy stays
 * with the feature operation; locking never activates or replaces a binding. */
export async function findOidcEmailAccount(email: string, manager: EntityManager = AppDataSource.manager,
    lock = false): Promise<User | null> {
    // Only the account row needs the write fence. Separate roster loading keeps
    // profile rows out of the new linking lock while retaining their projection.
    const user = await manager.getRepository(User).findOne({where: {email},
        ...(lock ? {lock: {mode: 'pessimistic_write' as const}} : {relations: {profiles: true}})});
    if (user && lock) user.profiles = await getProfilesForUser(user.id, manager);
    return user;
}

/** Raw uniqueness evidence; the identity owner chooses any fallback address. */
export function accountEmailExists(email: string): Promise<boolean> {
    return AppDataSource.getRepository(User).exists({where: {email}});
}

/** Run caller-owned User work on the existing datasource transaction and default isolation. */
export function withUserTransaction<T>(operation: (manager: EntityManager) => Promise<T>): Promise<T> {
    return AppDataSource.transaction(operation);
}

/** Persist the selected account values and propagate native constraint evidence. */
export function saveOidcAccount(user: User, manager: EntityManager = AppDataSource.manager): Promise<User> {
    return manager.getRepository(User).save(user);
}

/** Store the selected profile before the account, preserving the established provision order. */
export function saveProvisionedProfile(profile: Profile, manager: EntityManager): Promise<Profile> {
    return manager.getRepository(Profile).save(profile);
}

/** Materialize caller-selected records with the original ORM relation-copy semantics. */
export function prepareOidcRecords(manager: EntityManager, values: DeepPartial<User>,
    profileValues: Pick<Profile, 'name' | 'defaultForOwner'>) {
    const user = manager.getRepository(User).create(values);
    const profile = manager.getRepository(Profile).create({...profileValues, user});
    return {user, profile};
}
