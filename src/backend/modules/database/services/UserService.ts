/**
 * Owns account/Guest/Profile persistence, permission-review source reads and Session transaction coordination.
 * Identity features supply validated values and policy; this DBAL preserves hash/token storage, source
 * relationships and existing transaction order. Reference scopes retain the owner and Profile locks, and
 * permission review follows stored ownership and relationship references on the caller’s snapshot.
 */

import {ProfileReferenceScopeError} from '../errors';
import type {UtilityIdentityRow, EntityType} from '../../../../types/shared/UtilityTypes';
import type {DatabaseManagerAction} from '../../../../types/server/UtilTypes';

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

import type {
    IdentitySessionAction, IdentitySessionTransactionEntry, MigrationProfileAction, PermissionProfileCandidateSource,
    ProfilePermissionNoticeContact, ProfileReferenceAction, ProfileReferenceFact, ProfileReferenceLockState, ProfileReferenceScopeFailure,
} from '../../../../types/server/UserTypes';

import bcrypt from 'bcryptjs';
import {
    EntityManager, Equal, In, Like, MoreThan, Raw, type DeepPartial, type FindOptionsWhere,
    type ObjectLiteral, type SelectQueryBuilder,
} from 'typeorm';

import {archiveKey} from '../../archive/policy';
import {ENTITIES, isEntityType} from '../../../../common/lib/entityIdentity';
import {generateUniqueId, generateUniqueToken} from '../../lib/identity/generation';
import {canonicalUuid, isUuidIdentity, uuidKey} from '../../../../common/lib/uuid';
import {AppDataSource} from '../dataSource';
import settings from '../../settings';
import {Guest} from '../entities/user/Guest';
import {Profile} from '../entities/user/Profile';
import {User} from '../entities/user/User';
import {Session} from '../entities/session/Session';
import {sqlTextEqual} from '../utils/textComparison';
import {getRootEventColumn, getRootRepository, readPermissionReviewRootScope} from './EntityLifecycleService';

import type {PermissionAudience, PermissionResourceReference} from '../../../../types/server/PermissionTypes';
import type {PermissionReviewSubjectCandidates, PermissionReviewSubjectRow} from '../../../../types/server/PermissionReviewTypes';

import {PermissionPersonalPolicy} from '../entities/permissions/PermissionPersonalPolicy';
import {PermissionAudiencePolicy} from '../entities/permissions/PermissionAudiencePolicy';
import {PermissionGroup} from '../entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../entities/permissions/PermissionGroupMember';
import {PackingAssignment} from '../entities/packing/PackingAssignment';
import {DriversItem} from '../entities/drivers/DriversItem';
import {ActivityAssignment} from '../entities/activity/ActivityAssignment';
import {EventRegistration} from '../entities/event/EventRegistration';
import {PackingItem} from '../entities/packing/PackingItem';
import {DriversAssignment} from '../entities/drivers/DriversAssignment';
import {ActivitySlot} from '../entities/activity/ActivitySlot';
import {normalizePermissionResource, permissionResourceWhere} from './permissions/PermissionStorageService';
import {PermissionStorageScopeError} from '../errors';

/**
 * Keep the source-specific ownership and assignment tables for this root in one inventory.
 * Event registration is a saved source relationship and uses its Event FK.
 */
function permissionReviewRelationships(type: EntityType) {
    const item = type === 'packing' ? PackingItem : type === 'drivers' ? DriversItem : type === 'activity' ? ActivitySlot : null;
    const assignment = type === 'packing' ? PackingAssignment : type === 'drivers' ? DriversAssignment
        : type === 'activity' ? ActivityAssignment : type === 'event' ? EventRegistration : null;
    return {item, assignment, assignmentRoot: type === 'event' ? 'event_id' : 'entity_id'};
}

/**
 * Discover actual known subjects in exact resource/source scopes without Overview or business filtering.
 * Root/item ownership, personal entries, direct rosters and saved commitments
 * establish candidates. No interaction history, contact fields, authority or recipient locks are added.
 */
export async function getPermissionReviewSubjects(manager: EntityManager,
    references: readonly PermissionResourceReference[]): Promise<PermissionReviewSubjectCandidates> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Review discovery requires an active snapshot');
    const pending = references.map(normalizePermissionResource);
    const visited = new Set<string>();
    const profiles = new Set<string>();

    /** Validate each selected scalar without turning malformed retained attribution into a missing candidate. */
    function collect(rows: readonly PermissionReviewSubjectRow[], target: Set<string>): void {
        for (const row of rows) if (row.profileId !== null) {
            if (!isUuidIdentity(row.profileId)) throw new PermissionStorageScopeError();
            target.add(uuidKey(row.profileId));
        }
    }
    for (let index = 0; index < pending.length; index++) {
        const ref = pending[index]!;
        const key = `${ref.resourceType}:${ref.resourceId}`;
        if (visited.has(key)) continue;
        visited.add(key);
        const root = getRootRepository(manager, ref.resourceType);
        const eventColumn = getRootEventColumn(manager, ref.resourceType);
        collect(await root.createQueryBuilder('root').select('root.owner_id', 'profileId')
            .where({id: Equal(ref.resourceId)}).getRawMany<PermissionReviewSubjectRow>(), profiles);
        if (eventColumn) {
            const rows = await root.createQueryBuilder('root').select(`root.${manager.dataSource.driver.escape(eventColumn)}`, 'profileId')
                .where({id: Equal(ref.resourceId)}).getRawMany<PermissionReviewSubjectRow>();
            for (const row of rows) if (row.profileId !== null) pending.push({resourceType: 'event', resourceId: canonicalUuid(row.profileId)});
        }
        const where = permissionResourceWhere(ref);
        collect(await manager.getRepository(PermissionPersonalPolicy).createQueryBuilder('policy').select('policy.profile_id', 'profileId')
            .where(where).getRawMany<PermissionReviewSubjectRow>(), profiles);
        collect(await manager.getRepository(PermissionGroup).createQueryBuilder('permissionGroup')
            .innerJoin(PermissionGroupMember, 'member', 'member.group_id = permissionGroup.id').select('member.profile_id', 'profileId')
            .where(where).getRawMany<PermissionReviewSubjectRow>(), profiles);
        const {item, assignment, assignmentRoot} = permissionReviewRelationships(ref.resourceType);
        if (item) collect(await manager.getRepository<ObjectLiteral>(item).createQueryBuilder('item')
            .select('item.profile_id', 'profileId').where('item.entity_id = :reviewRoot', {reviewRoot: ref.resourceId})
            .getRawMany<PermissionReviewSubjectRow>(), profiles);
        if (assignment) collect(await manager.getRepository<ObjectLiteral>(assignment).createQueryBuilder('assignment')
            .select('assignment.profile_id', 'profileId').where('assignment.' + assignmentRoot + ' = :reviewRoot', {reviewRoot: ref.resourceId})
            .getRawMany<PermissionReviewSubjectRow>(), profiles);
    }
    return {referencedProfileIds: [...profiles].sort()};
}

/**
 * Discover exact source roots that can matter for this transferred Profile.
 * The caller supplies the audiences whose eligibility can change; DBAL adds actual Profile
 * relationships without any Overview placement, permitted output or effective policy filtering.
 */
async function discoverProfileTransferReviewRoots(manager: EntityManager, profileId: string,
    audiences: readonly PermissionAudience[]): Promise<Map<string, PermissionResourceReference>> {
    const selected = new Map<string, PermissionResourceReference>();

    /** Validate the stored kind and UUID before accepting this actual source relationship. */
    function add(reference: PermissionResourceReference): void {
        if (!isEntityType(reference.resourceType) || !isUuidIdentity(reference.resourceId)) throw new PermissionStorageScopeError();
        const current = normalizePermissionResource(reference);
        selected.set(archiveKey({type: current.resourceType, id: current.resourceId}), current);
    }

    // A changed branch can affect resources with no known personal contribution or membership.
    // Only roots with actual selected audience rows are candidates on that basis.
    if (audiences.length) {
        const rows = await manager.getRepository(PermissionAudiencePolicy).createQueryBuilder('policy')
            .select('policy.resource_type', 'resourceType').addSelect('policy.resource_id', 'resourceId')
            .where('policy.audience IN (:...audiences)', {audiences}).getRawMany<PermissionResourceReference>();
        rows.forEach(add);
    }
    const personal = await manager.getRepository(PermissionPersonalPolicy).createQueryBuilder('policy')
        .select('policy.resource_type', 'resourceType').addSelect('policy.resource_id', 'resourceId')
        .where('policy.profile_id = :profileId', {profileId}).getRawMany<PermissionResourceReference>();
    personal.forEach(add);
    const groups = await manager.getRepository(PermissionGroupMember).createQueryBuilder('member')
        .leftJoin('member.group', 'permissionGroup')
        .select('permissionGroup.resource_type', 'resourceType').addSelect('permissionGroup.resource_id', 'resourceId')
        .where('member.profile_id = :profileId', {profileId}).getRawMany<PermissionResourceReference>();
    groups.forEach(add);

    /** Add only real root FKs from one already selected subject-owned relationship query. */
    async function addRoots<Row extends ObjectLiteral>(type: EntityType, query: SelectQueryBuilder<Row>, column: string): Promise<void> {
        const rows = await query.select(column, 'id').getRawMany<UtilityIdentityRow>();
        for (const row of rows) add({resourceType: type, resourceId: row.id});
    }

    for (const type of Object.values(ENTITIES)) {
        await addRoots(type, getRootRepository(manager, type).createQueryBuilder('root')
            .where('root.owner_id = :profileId', {profileId}), 'root.id');
        const {item, assignment, assignmentRoot} = permissionReviewRelationships(type);
        if (item) await addRoots(type, manager.getRepository<ObjectLiteral>(item).createQueryBuilder('item')
            .where('item.profile_id = :profileId', {profileId}), 'item.entity_id');
        if (assignment) await addRoots(type, manager.getRepository<ObjectLiteral>(assignment).createQueryBuilder('assignment')
            .where('assignment.profile_id = :profileId', {profileId}), 'assignment.' + assignmentRoot);
    }
    return selected;
}

/**
 * Select the complete finite transfer scope from one fresh committed view on the held identity transaction.
 * Existing source relationships and changed audience rows select candidates; actual source readers determine
 * their before/proposed consequences. The feature independently controls all viewer disclosure.
 */
export async function readProfileTransferReviewScope(manager: EntityManager, profileId: string,
    audiences: readonly PermissionAudience[]): Promise<readonly PermissionResourceReference[]> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Transfer review roots require an active snapshot');
    const discovered = await discoverProfileTransferReviewRoots(manager, canonicalUuid(profileId), audiences);
    return readPermissionReviewRootScope(manager, [...discovered.values()]);
}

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
        const profile = profileRepo.create({id: generateUniqueId(), name, defaultForOwner: true, user: result,
            migrationToken: null, migrationTokenExpiration: null});
        profile.userId = result.id;
        await profileRepo.insert(profile);
        return result.id;
    }
    return manager ? saveUser(manager) : AppDataSource.transaction(saveUser);
}

/** Read the username-selected account facts and Profile roster on the supplied manager; credential hash lookup remains separate and callers own disclosure. */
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

/** Read the email-selected account facts and Profile roster without deciding username/email precedence or linking eligibility. */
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

/** Read only this account's stored hash and compare via bcrypt; a missing account/hash returns false and no Session or activation state changes. */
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

/** Replace this account's activation capability with a fresh token and one-hour expiry on the selected manager; return the private token without sending mail. */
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

/** Set the selected account active and clear its activation token/expiry together; callers own valid-token admission and transaction timing. */
export async function activateUser(userId: number, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(User);
    await repo.update({id: userId}, {
        isActive: true,
        activationToken: null,
        activationTokenExpiration: null
    });
}

/** Replace the username-selected reset capability and one-hour expiry, returning only the new private token to its preparation owner. */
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

/** Hash the admitted replacement with the existing bcrypt cost, then update password and retire reset evidence on the caller's selected manager. */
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
        const guest = repo.create({id: generateUniqueId(), username, email, token});
        await repo.insert(guest);
        const result = guest;

        // A guest's ordinary default profile is part of this same persistence
        // unit; return its existing relation for either session adapter.
        const profileRepo = em.getRepository(Profile);
        const profile = profileRepo.create({id: generateUniqueId(), name: username, defaultForOwner: true, guest,
            migrationToken: null, migrationTokenExpiration: null});

        // INSERT prepares defaults but does not run save's RelationId projection. Preserve the
        // returned Guest/Profile contract directly from this operation's known relationship.
        profile.guestId = guest.id;
        await profileRepo.insert(profile);

        // MariaDB RETURNING exposes a numeric boolean in direct INSERT maps. Keep the established
        // returned Profile contract without a driver patch, general hydrator or another database read.
        profile.defaultForOwner = Boolean(profile.defaultForOwner);
        const profileRes = profile;

        if (!result.profile) {
            result.profile = profileRes;
        }

        return result;
    }

    // Never open a second transaction/connection for a caller's atomic workflow.
    return manager ? saveGuest(manager) : AppDataSource.transaction(saveGuest);
}

/**
 * Hold the existing session row before invoking the controller's identity operation.
 * Nullable evidence keeps expiry/context/error decisions in the controller/store;
 * ordinary operations use READ COMMITTED. Prepared identity reviews retain one
 * consistent view after acquiring the Session and original identity-owner locks.
 */
export async function withIdentitySessionTransaction<Result>(sessionId: string,
    operation: IdentitySessionAction<Result>, reviewSnapshot = false): Promise<Result> {

    /** Acquire the session first and keep the supplied operation on that same connection. */
    async function createWithSession(manager: EntityManager): Promise<Result> {

        // Session writers use this same SQL row. Retain its lock through the
        // account/guest/profile or token writes, output preparation and optional session write.
        const stored = await lockIdentitySession(manager, sessionId);
        return operation(manager, stored);
    }

    return AppDataSource.transaction(reviewSnapshot ? 'REPEATABLE READ' : 'READ COMMITTED', createWithSession);
}

/** Retain the existing Session row first on its owning transaction; no admission or Session write occurs here. */
export async function lockIdentitySession(manager: EntityManager, sessionId: string): Promise<Session | null> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Session identity locking requires an active transaction');
    if (typeof sessionId !== 'string' || !sessionId.length) throw new TypeError('A Session identity is required');
    if (profileReferenceEntries.has(manager)) throw new Error('Session identity locking must precede Profile reference locking');
    return manager.getRepository(Session).findOne({where: {id: sessionId}, lock: {mode: 'pessimistic_write'}});
}

/** Read private claim comparison state on the transaction that already holds the receiving Session. */
export async function readLockedPermissionLinkConfirmation(manager: EntityManager, sessionId: string): Promise<string | null> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Claim confirmation requires a held Session transaction');
    const row = await manager.getRepository(Session).findOneOrFail({where: {id: sessionId},
        select: {id: true, permissionLinkConfirmation: true}});
    return row.permissionLinkConfirmation;
}

/** Invalidate earlier claim confirmations on the same held Session without saving its serialized identity. */
export async function replaceLockedPermissionLinkConfirmation(manager: EntityManager, sessionId: string): Promise<void> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Claim confirmation requires a held Session transaction');
    const result = await manager.getRepository(Session).update({id: sessionId}, {permissionLinkConfirmation: generateUniqueToken()});
    if (result.affected !== 1) throw new Error('Receiving Session missing during claim confirmation');
}

/** Match the supplied guest ID and private capability together, returning its contact/Profile evidence without changing the acting identity. */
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

/** Read this guest's explicitly private token/contact projection and Profile relation; public consumers must project an admitted subset. */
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

/** Return the selected guest's existing private editing capability or null; this lookup neither issues a token nor grants its caller permission. */
export async function getGuestLinkToken(guestId: string) {
    const guest = await getGuestInternal(guestId);
    return guest?.token || null;
}

/** Normalize the recovery address and read all matching guests newest first; blank input avoids a query and callers own disclosure/mail policy. */
export async function getGuestByEmail(email: string) {
    const normalizedEmail = email?.trim().toLowerCase();
    if (!normalizedEmail) return [];

    return await AppDataSource.getRepository(Guest)
        .createQueryBuilder('gl')
        .where('LOWER(TRIM(gl.email)) = :email', {email: normalizedEmail})
        .orderBy('gl.createdAt', 'DESC')
        .getMany();
}

/** Return raw username uniqueness evidence under the database's existing comparison rules, without choosing a registration or provider fallback name. */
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

/** Persist the supplied issuer/subject binding on this account; the identity feature must admit linking/rebinding before this raw update. */
export async function linkUserToOidc(
    userId: number,
    oidcIssuer: string,
    oidcSub: string
) {
    const repo = AppDataSource.getRepository(User);
    await repo.update({id: userId}, {oidcIssuer, oidcSub});
}

/** Clear only the stored issuer/subject binding while retaining the account and its local fields; caller policy owns permission to unlink. */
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

/** Select minimal account Profile candidates on the caller's admitted manager. */
export function queryUserProfiles(prefix: string, limit: number, manager: EntityManager): Promise<PermissionProfileCandidateSource[]> {
    const likePrefix = prefix + '%';
    return manager.getRepository(Profile).createQueryBuilder('p').innerJoin('p.user', 'u')
        .select('p.id', 'profileId').addSelect('p.name', 'name').addSelect('u.username', 'username')
        .where({name: Like(likePrefix)})
        .orWhere({user: {email: Like(likePrefix)}})
        .orWhere({user: {username: Like(likePrefix)}})
        .orderBy('p.name', 'ASC').limit(limit).getRawMany<PermissionProfileCandidateSource>();
}

/** Read this numeric account and its Profile roster on the selected manager without choosing an active Profile or authenticating the caller. */
export async function getUserById(id: number, manager: EntityManager = AppDataSource.manager): Promise<User | null> {
    return await manager.getRepository(User).findOne({where: {id}, relations: {profiles: true}});
}

/** Read one Profile by its stored key on the selected manager; current ownership and ambiguity-sensitive reference admission have separate operations. */
export async function getProfileById(id: string, manager: EntityManager = AppDataSource.manager) {
    return await manager.getRepository(Profile).findOneBy({id});
}

/** Resolve only requested Profile UUIDs on the supplied read manager. */
export async function getProfilesByIds(ids: string[], manager: EntityManager = AppDataSource.manager): Promise<Pick<Profile, 'id' | 'name'>[]> {
    const uniqueIds = [...new Set(ids.filter(isUuidIdentity).map(canonicalUuid))];
    const profiles: Pick<Profile, 'id' | 'name'>[] = [];
    const batchSize = settings.value.identityLookupBatchSize;

    // Malformed lookup values remain misses. Valid aliases share canonical native membership, the same bounded
    // minimal projection and the existing missing-row behavior.
    for (let offset = 0; offset < uniqueIds.length; offset += batchSize) {
        const rows = await manager.getRepository(Profile).find({
            where: {id: In(uniqueIds.slice(offset, offset + batchSize))},
            select: {id: true, name: true},
        });
        profiles.push(...rows);
    }
    return profiles;
}

/** Replace one migration capability on the caller's already admitted transaction. */
export async function generateMigrationToken(profileId: string, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(Profile);

    // Token generation and its lifetime stay in the established persistence owner.
    const token = generateUniqueToken();
    const expiration = new Date(Date.now() + (3_600_000 * 24));
    await repo.update({id: canonicalUuid(profileId)}, {
        migrationToken: token,
        migrationTokenExpiration: expiration
    });
    return token;
}

/** Read the currently unexpired migration capability and both possible owner relations without consuming it or holding a transfer lock. */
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

/**
 * Hold the same Profile while the feature checks ownership or consumes its capability.
 * The prepared preview takes the Session first and all existing identity row locks before its
 * first consistent read. Other identity writers retain their original READ COMMITTED entry.
 */
export function withMigrationProfileTransaction<Result>(profileId: string,
    operation: MigrationProfileAction<Result>,
    source?: Pick<Profile, 'userId' | 'guestId'>, recipientId?: number,
    session?: IdentitySessionTransactionEntry): Promise<Result> {

    /** Retain only identity rows here so a legacy root writer can complete its Profile FK checks. */
    async function lockProfile(manager: EntityManager): Promise<Result> {
        const stored = session ? await lockIdentitySession(manager, session.id) : null;
        const profile = await lockProfileForOwner(profileId, manager, source, recipientId);

        // This configured-store read anchors the reviewed transaction's view after all
        // current locks. Its identity and source reads share that one committed view.
        if (session) await session.validate(manager, stored);
        return operation(manager, profile);
    }
    return AppDataSource.transaction(session ? 'REPEATABLE READ' : 'READ COMMITTED', lockProfile);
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

/**
 * Read the exact roster of the caller's already locked account or Guest before its deletion.
 * The same Profile rows survive the owner FK change. No Session or domain authority is inferred here.
 */
export async function readOwnedProfileReferences(manager: EntityManager,
    owner: Pick<Profile, 'userId' | 'guestId'>): Promise<readonly ProfileReferenceFact[]> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Profile roster requires its held identity transaction');
    const query = profileReferenceQuery(manager);
    if (owner.userId != null) query.where('profile.user_id = :ownerId', {ownerId: owner.userId});
    else if (owner.guestId) query.where('profile.guest_id = :ownerId', {ownerId: canonicalUuid(owner.guestId)});
    else throw new TypeError('Profile roster requires its stored owner');
    const rows = await query.orderBy('profile.id', 'ASC').getRawMany<ProfileReferenceFact>();
    const references = new Map<string, ProfileReferenceFact>();
    collectProfileReferences(references, rows);
    return [...references.values()];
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
 * Resolve only requested minimal Profile facts on the caller's snapshot in bounded canonical UUID batches.
 * These reads retain the actual owner evidence needed by subsequent lock planning; they do not grant authority
 * or replace current locked rereads with the earlier discovery snapshot.
 */
export async function getProfileReferences(manager: EntityManager = AppDataSource.manager, profileIds: readonly string[]): Promise<readonly ProfileReferenceFact[]> {
    if (!Array.isArray(profileIds)) throw new TypeError('Profile references must be an array');
    for (const id of profileIds) if (!isUuidIdentity(id)) throw new TypeError('Profile references require complete UUID identities');
    const ids = [...new Set(profileIds.map(uuidKey))].sort();
    const result = new Map<string, ProfileReferenceFact>();
    const batchSize = settings.value.identityLookupBatchSize;

    // Keep discovery before existing owner/Profile locking and retain the same minimal factual projection.
    for (let offset = 0; offset < ids.length; offset += batchSize) {
        const rows = await constrainProfileIdentities(profileReferenceQuery(manager), ids.slice(offset, offset + batchSize))
            .getRawMany<ProfileReferenceFact>();
        collectProfileReferences(result, rows);
    }
    return ids.flatMap(id => result.has(id) ? [result.get(id)!] : []);
}

/** Add only the admitted canonical Profile set without replacing the query's existing source constraints. */
function constrainProfileIdentities(query: SelectQueryBuilder<Profile>, ids: readonly string[]): SelectQueryBuilder<Profile> {
    return query.andWhere({id: In([...new Set(ids.map(canonicalUuid))])});
}

/**
 * Read current delivery details for an exact, already selected Profile set after an Access Save commits.
 * Fetch the actual current controller and its address together in bounded identity batches. A User
 * association is authoritative when present, so it cannot fall back to a prior Guest address.
 */
export async function getProfilePermissionNoticeContacts(profileIds: readonly string[]): Promise<ProfilePermissionNoticeContact[]> {
    const ids = [...new Set(profileIds.map(uuidKey))];
    const contacts: ProfilePermissionNoticeContact[] = [];
    const batchSize = settings.value.identityLookupBatchSize;
    for (let offset = 0; offset < ids.length; offset += batchSize) {
        const query = profileReferenceQuery(AppDataSource.manager)
            .leftJoin('profile.user', 'noticeUser').leftJoin('profile.guest', 'noticeGuest')
            .addSelect('profile.name', 'name')
            .addSelect('CASE WHEN profile.user_id IS NOT NULL THEN noticeUser.email ELSE noticeGuest.email END', 'email');
        contacts.push(...await constrainProfileIdentities(query, ids.slice(offset, offset + batchSize))
            .getRawMany<ProfilePermissionNoticeContact>());
    }
    return contacts;
}

/** Admit an owning Profile FK to ordinary canonical equality without reading its namespace or contacts. */
export function profileReference(profileId: string) {
    return profileId ? Equal(canonicalUuid(profileId)) : In<string>([]);
}

/**
 * Retain the complete admitted Profile-reference scope before resource locks or Profile FK writes.
 * Existing actor/Session admission precedes this operation. It owns no transaction and must run
 * at the command's entry, never as a late correction inside an already resource/FK-locked callback.
 * Only actual Profile facts/FKs belong in this scope; immutable creator UUID evidence alone does not.
 */
export async function lockProfileReferences(manager: EntityManager, profileIds: readonly string[],
    candidateProfileIds: readonly string[] = []): Promise<readonly ProfileReferenceFact[]> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Profile reference locking requires an active transaction');
    if (!Array.isArray(profileIds)) throw new TypeError('Profile references must be an array');
    const requiredProfileIds = profileIds.slice();
    const submitted = [...requiredProfileIds, ...candidateProfileIds];
    const discovered = await getProfileReferences(manager, submitted);
    const ids = [...new Set(submitted.map(uuidKey))].sort();
    const required = new Set(requiredProfileIds.map(uuidKey));
    const byId = new Map(discovered.map(profile => [uuidKey(profile.id), profile]));
    if ([...required].some(id => !byId.has(id))) throw new ProfileReferenceScopeError('missing-profile');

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
        const previous = byId.get(id);
        if (!previous) continue;
        const row = await profileReferenceQuery(manager)
            .where('profile.id = :id', {id: previous.id}).setLock('pessimistic_read').getRawOne<ProfileReferenceFact>();
        if (!row) {
            if (required.has(id)) throw new ProfileReferenceScopeError('missing-profile');
            continue;
        }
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
const profileReferenceScopes = new WeakMap<EntityManager, ProfileReferenceLockState>();

// Entry reservation rejects overlap before the asynchronous locking phase. It contains
// no facts and never satisfies a reference assertion or claims that SQL locks exist.
const profileReferenceEntries = new WeakSet<EntityManager>();

/**
 * Compose the actual reference locks with the command's body on one transaction/connection.
 * The transaction owner controls commit/rollback; this callback must not commit, restart or
 * nest its transaction or mutate Profiles. Profile edits retain their existing identity owner.
 * Access checks submitted candidates after current scoped admission. The retained facts contain
 * only actual locked Profiles, and a candidate that also belongs to the strict scope remains required.
 */
export async function withProfileReferenceLocks<Result>(manager: EntityManager, profileIds: readonly string[],
    action: ProfileReferenceAction<Result>, candidateProfileIds: readonly string[] = []): Promise<Result> {
    if (profileReferenceEntries.has(manager)) throw new Error('Profile reference scopes cannot be nested, overlapped or extended');
    const runner = manager.queryRunner;
    if (!runner?.isTransactionActive || runner.isReleased) throw new Error('Profile reference locking requires an active transaction');
    profileReferenceEntries.add(manager);
    try {
        const locked = await lockProfileReferences(manager, profileIds, candidateProfileIds);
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

/** Assign the selected account FK on the supplied/default manager; source detachment, ownership admission and token retirement remain with the transfer operation. */
export async function addProfileToUser(profileId: string, userId: number, em?: EntityManager) {
    const repo = em ? em.getRepository(Profile) : AppDataSource.getRepository(Profile);
    await repo.update({id: canonicalUuid(profileId)}, {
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
        await repo.update({id: canonicalUuid(profileId)}, {user: null, defaultForOwner: false});
    } else if (profile?.guest) {
        owner = profile.guest;
        await repo.update({id: canonicalUuid(profileId)}, {guest: null, defaultForOwner: false});
    }

    return owner;
}

/** Clear only this Profile's migration capability/expiry on the selected manager, preserving all other Profile state. */
export async function removeMigrationToken(profileId: string, em?: EntityManager) {
    const repo = em ? em.getRepository(Profile) : AppDataSource.getRepository(Profile);
    await repo.update({id: canonicalUuid(profileId)}, {migrationToken: null, migrationTokenExpiration: null});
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

/** Read then delete the selected account on the caller's manager and return its prior row or null; feature confirmation, mail and cleanup decisions stay upstream. */
export async function deleteUser(userId: number, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(User);
    const deleted = await repo.findOneBy({id: userId});
    await repo.delete({id: userId});
    return deleted;
}

/** Read then delete the selected guest on the caller's manager and return its prior row or null without selecting a Session transition. */
export async function deleteGuest(guestId: string, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(Guest);
    const deleted = await repo.findOneBy({id: guestId});
    await repo.delete({id: canonicalUuid(guestId)});
    return deleted;
}

/** Read the supplied account's stored Profile roster on the selected manager without enforcing or changing its default selection. */
export async function getProfilesForUser(userId: number, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(Profile);
    return await repo.findBy({user: {id: userId}});
}

/** Update the exact supplied name on the caller's connection. */
export async function updateProfileName(profileId: string, name: string, manager: EntityManager = AppDataSource.manager) {

    // Atomic editing supplies its completion manager; other callers retain the
    // ordinary sparse write without starting another transaction.
    const repo = manager.getRepository(Profile);
    await repo.update({id: canonicalUuid(profileId)}, {name: name});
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
                await repo.update({guest: {id: canonicalUuid(profile.guestId)}}, {defaultForOwner: false});
            }
        }

        // Unselecting skips peer lookups/updates entirely; selecting preserves
        // the existing user and guest owner branches in their original order.
        await repo.update({id: canonicalUuid(profileId)}, {defaultForOwner: isDefault});
    }

    // A supplied manager is already inside the approved editing transaction.
    // Direct DBAL callers retain the existing standalone default transaction.
    if (manager) await saveDefault(manager);
    else await AppDataSource.transaction(saveDefault);
}

/** Persist a new account-linked Profile with the supplied validated name; creation neither selects it nor changes another Profile's default flag. */
export async function createProfile(userId: number, name: string) {
    const repo = AppDataSource.getRepository(Profile);
    const profile = repo.create({id: generateUniqueId(), user: {id: userId}, name,
        migrationToken: null, migrationTokenExpiration: null});
    profile.userId = userId;
    await repo.createQueryBuilder().insert().values(profile).useTransaction(true).execute();
    profile.defaultForOwner = Boolean(profile.defaultForOwner);
    return profile;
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
export function withUserTransaction<T>(operation: DatabaseManagerAction<T>): Promise<T> {
    return AppDataSource.transaction(operation);
}

/** Persist the selected account values and propagate native constraint evidence. */
export function saveOidcAccount(user: User, manager: EntityManager = AppDataSource.manager): Promise<User> {
    return manager.getRepository(User).save(user);
}

/** Insert a newly provisioned Profile before the account, preserving the established relation-copy order. */
export async function saveProvisionedProfile(profile: Profile, manager: EntityManager): Promise<Profile> {

    // Provisioning owns this new Profile object; normalize only its actual UUID roles.
    // User IDs, provider evidence and Session state are outside this operation.
    if (profile.guest) profile.guest.id = canonicalUuid(profile.guest.id);
    const repository = manager.getRepository(Profile);

    // This creation-only owner never upgrades a candidate collision into an existing-row update.
    // Project only its finite returned relationships; do not change OIDC's account-copy/provision order.
    profile.id = profile.id === undefined ? generateUniqueId() : canonicalUuid(profile.id);
    profile.migrationToken ??= null;
    profile.migrationTokenExpiration ??= null;
    if (profile.user?.id !== undefined) profile.userId = profile.user.id;
    if (profile.guest) profile.guestId = profile.guest.id;
    await repository.createQueryBuilder().insert().values(profile).useTransaction(true).execute();
    profile.defaultForOwner = Boolean(profile.defaultForOwner);
    return profile;
}

/** Materialize caller-selected records with the original ORM relation-copy semantics. */
export function prepareOidcRecords(manager: EntityManager, values: DeepPartial<User>,
    profileValues: Pick<Profile, 'name' | 'defaultForOwner'>) {
    const user = manager.getRepository(User).create(values);
    const profile = manager.getRepository(Profile).create({...profileValues, user});
    return {user, profile};
}
