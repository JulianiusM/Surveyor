import {Equal, In, MoreThan, type EntityManager, type EntityTarget, type ObjectLiteral, type SelectQueryBuilder} from 'typeorm';
import type {PermissionCell} from '../../../../types/PermissionDraftTypes';
import type {PermissionPair, PermissionResourceReference} from '../../../../types/PermissionPolicyTypes';
import type {PermissionCellParent, PermissionCleanupReference, PermissionLinkInsert, PermissionLinkMetadataPatch, PermissionResourceVisitor, PermissionStoredLink} from '../../../../types/PermissionStorageTypes';
import {generateUniqueId, generateUniqueToken, isEntityType, isUuidIdentity, uuidKey} from '../../lib/util';
import {PERMISSION_LOCAL_VALUES, PERMISSION_RESPONSIBILITIES} from '../../permissions/values';
import {AppDataSource} from '../dataSource';
import {PermissionAcceptance} from '../entities/permissions/PermissionAcceptance';
import {PermissionAudienceDecision} from '../entities/permissions/PermissionAudienceDecision';
import {PermissionGroup} from '../entities/permissions/PermissionGroup';
import {PermissionGroupDecision} from '../entities/permissions/PermissionGroupDecision';
import {PermissionGroupMember} from '../entities/permissions/PermissionGroupMember';
import {PermissionLink} from '../entities/permissions/PermissionLink';
import {PermissionLinkPair} from '../entities/permissions/PermissionLinkPair';
import {PermissionPersonalDecision} from '../entities/permissions/PermissionPersonalDecision';
import {PermissionPersonalPolicy} from '../entities/permissions/PermissionPersonalPolicy';
import {PermissionAudiencePolicy} from '../entities/permissions/PermissionAudiencePolicy';
import {getRootEventColumn, getRootRepository} from './EntityLifecycleService';
import {assertProfileReferenceScope} from './UserService';

// This callback lifetime retains only the admitted root for containment. It does
// not stand in for SQL locks, Profile ownership, actor admission or authorization.
const permissionWriteRoots = new WeakMap<EntityManager, PermissionResourceReference>();

// Concrete normalized storage belongs here. Real parent FKs remove its scalar
// decisions, memberships and fixed link pairs; legacy policy tables are separate.
const permissionResourceTargets = [PermissionPersonalPolicy, PermissionAudiencePolicy, PermissionGroup,
    PermissionAcceptance, PermissionLink] as const;

/** Select an exact maintenance scope without requiring a present root or a normal Save's Profile references. */
function permissionCleanupWhere(manager: EntityManager, reference: PermissionResourceReference) {
    requirePermissionTransaction(manager);
    const ref = normalizePermissionResource(reference);
    if (!isUuidIdentity(reference.resourceId)) throw new TypeError('An exact permission resource identity is required');
    // Preserve the source's actual spelling as well as the application's canonical
    // identity. Cleanup does not rewrite a retained physical resource reference.
    return {resourceType: Equal(ref.resourceType), resourceId: In([...new Set([reference.resourceId, ref.resourceId])])};
}

/** Clear only the selected resource's optional pairs on the caller's already coordinated transaction. */
export async function clearPermissionAcceptedPairs(manager: EntityManager, reference: PermissionResourceReference): Promise<void> {
    await manager.getRepository(PermissionAcceptance).delete(permissionCleanupWhere(manager, reference));
}

/** Remove concrete normalized owners after the feature has selected this resource for cleanup. */
export async function deletePermissionResourceState(manager: EntityManager, reference: PermissionResourceReference): Promise<number> {
    const where = permissionCleanupWhere(manager, reference);
    let affected = 0;
    // Share this owner inventory with maintenance discovery. The feature owns
    // eligibility; this persistence operation neither reads nor decides root state.
    for (const target of permissionResourceTargets) {
        const result = await manager.getRepository<PermissionResourceReference>(target).delete(where);
        affected += result.affected ?? 0;
    }
    return affected;
}

/** Visit every stored resource scope in bounded keyset pages, without interpreting its validity or lifetime. */
export async function visitPermissionResourceReferences(visit: PermissionResourceVisitor, batchSize = 200): Promise<void> {
    if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 1000) throw new RangeError('Invalid permission cleanup batch size');
    for (const target of permissionResourceTargets) {
        let previous: PermissionCleanupReference | undefined;
        while (true) {
            const query = AppDataSource.getRepository<PermissionCleanupReference>(target).createQueryBuilder('stored')
                .select('stored.resourceType', 'resourceType').addSelect('stored.resourceId', 'resourceId').distinct(true)
                .orderBy('stored.resourceType', 'ASC').addOrderBy('stored.resourceId', 'ASC').limit(batchSize);
            if (previous) {
                query.where([{resourceType: MoreThan(previous.resourceType)},
                {resourceType: Equal(previous.resourceType), resourceId: MoreThan(previous.resourceId)}]);
            }
            const references = await query.getRawMany<PermissionCleanupReference>();
            if (!references.length) break;

            // The caller receives even unknown or malformed stored values. The
            // permission feature decides what to preserve, recheck or remove.
            for (const reference of references) await visit(reference);
            previous = references.at(-1)!;
        }
    }
}

/** Bind one admitted root after the actual identity/source lock owners have run; clear it on every exit. */
export async function withPermissionWriteResource<T>(manager: EntityManager, reference: PermissionResourceReference,
    action: () => Promise<T>): Promise<T> {
    assertProfileReferenceScope(manager, []);
    if (permissionWriteRoots.has(manager)) throw new Error('Nested permission write entry is not allowed');
    permissionWriteRoots.set(manager, Object.freeze(normalizePermissionResource(reference)));
    try {
        return await action();
    } finally {
        permissionWriteRoots.delete(manager);
    }
}

/** Require an actual callback-owned reference scope and the admitted root, not a fabricated manager flag. */
function permissionWriteRoot(manager: EntityManager, reference?: PermissionResourceReference): PermissionResourceReference {
    requirePermissionTransaction(manager);
    assertProfileReferenceScope(manager, []);
    const admitted = permissionWriteRoots.get(manager);
    if (!admitted || reference && (reference.resourceType !== admitted.resourceType || uuidKey(reference.resourceId) !== admitted.resourceId)) {
        throw new Error('Permission write is outside its admitted resource transaction');
    }
    return admitted;
}

/** Retain the actual root row after checking whole-command reference/root containment. */
export async function requirePermissionWriteResource(manager: EntityManager, reference: PermissionResourceReference): Promise<PermissionResourceReference> {
    return requirePermissionResource(manager, permissionWriteRoot(manager, normalizePermissionResource(reference)));
}

/** Guard the actual connection rather than a structural marker claiming that locks exist. */
export function requirePermissionTransaction(manager: EntityManager): void {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Permission persistence requires an active transaction');
}

/** Reject missing predicates before TypeORM can ignore them; identity belongs to the application. */
export function normalizePermissionResource(ref: PermissionResourceReference): PermissionResourceReference {
    if (!ref || !isEntityType(ref.resourceType) || typeof ref.resourceId !== 'string' || !ref.resourceId.length) {
        throw new TypeError('A complete application resource identity is required');
    }
    return {resourceType: ref.resourceType, resourceId: uuidKey(ref.resourceId)};
}

/** Reuse source transactions without adding a competing Event/child/account/Profile lock coordinator. */
export async function requirePermissionResource(manager: EntityManager, reference: PermissionResourceReference): Promise<PermissionResourceReference> {
    requirePermissionTransaction(manager);
    const ref = normalizePermissionResource(reference);
    // Existence and containment are mechanical storage preconditions, never proof of permission.
    const root = await getRootRepository(manager, ref.resourceType).findOne({
        where: {id: Equal(ref.resourceId)}, select: {id: true}, lock: {mode: 'pessimistic_write'},
    });
    if (!root) throw new Error('Permission resource does not exist');
    return ref;
}

/** Load exact type/ID alternatives in bounded statements; an empty request never selects all rows. */
export async function readPermissionResourceRows<T extends ObjectLiteral & PermissionResourceReference>(manager: EntityManager, entity: EntityTarget<T>,
    references: readonly PermissionResourceReference[], selection?: (query: SelectQueryBuilder<T>) => void, current = false): Promise<T[]> {
    if (current) requirePermissionTransaction(manager);
    const resources = [...new Map(references.map(normalizePermissionResource).map(ref => [`${ref.resourceType}:${ref.resourceId}`, ref])).values()];
    const result: T[] = [];
    // Preserve paired polymorphic identities rather than cross-matching separate IN lists.
    for (let offset = 0; offset < resources.length; offset += 100) {
        const query = manager.getRepository(entity).createQueryBuilder('stored').where(resources.slice(offset, offset + 100));
        selection?.(query);
        if (current) query.setLock('pessimistic_read');
        result.push(...await query.getMany());
    }
    return result;
}

/** Check tuple mechanics once. Applicability and management authority stay in the permission feature. */
function requirePairs(pairs: readonly PermissionPair[]): void {
    const seen = new Set<string>();
    // Validate before any delete/insert so malformed input cannot partially replace a set.
    for (const pair of pairs) {
        if (!pair || typeof pair.capability !== 'string' || !pair.capability.length
            || !PERMISSION_RESPONSIBILITIES.includes(pair.responsibility)) throw new TypeError('Invalid permission pair');
        const key = `${pair.capability}:${pair.responsibility}`;
        if (seen.has(key)) throw new TypeError('Repeated permission pair');
        seen.add(key);
    }
}

/** Keep the current scalar budget representable without relying on the installation's SQL coercion mode. */
function requireLinkMetadata(patch: PermissionLinkMetadataPatch): void {
    if (patch.remainingUses !== undefined && patch.remainingUses !== null
        && (!Number.isInteger(patch.remainingUses) || patch.remainingUses < 0 || patch.remainingUses > 4_294_967_295)) {
        throw new RangeError('Remaining uses must be an unsigned integer or Unlimited');
    }
    if (patch.expiresAt !== undefined && patch.expiresAt !== null
        && (!(patch.expiresAt instanceof Date) || !Number.isFinite(patch.expiresAt.getTime()))) throw new TypeError('Invalid link expiry');
}

/** One sparse writer serves real separate FK owners without merging their identity namespaces. */
export async function writePermissionCells(manager: EntityManager, parent: PermissionCellParent, cells: readonly PermissionCell[]): Promise<void> {
    requirePermissionTransaction(manager);
    if (!parent || !['personal', 'audience', 'group'].includes(parent.kind)
        || (parent.kind === 'group' ? typeof parent.id !== 'string' || !parent.id.length
            : !Number.isSafeInteger(parent.id) || parent.id <= 0)) throw new TypeError('An exact permission parent identity is required');
    const ref = permissionWriteRoot(manager);
    const ownerEntity = parent.kind === 'personal' ? PermissionPersonalPolicy
        : parent.kind === 'audience' ? PermissionAudiencePolicy : PermissionGroup;
    // A valid numeric/UUID parent alone is insufficient: resolve its containing
    // root and scalar Profile FK without joining/upgrading the shared Profile lock.
    const owner = await manager.getRepository<ObjectLiteral>(ownerEntity).createQueryBuilder('owner')
        .select('owner.id', 'id').addSelect(parent.kind === 'personal' ? 'owner.profile_id' : 'NULL', 'profileId')
        .where('owner.id = :id', {id: parent.id})
        .andWhere('owner.resource_type = :type AND owner.resource_id = :resourceId', {type: ref.resourceType, resourceId: ref.resourceId})
        .setLock('pessimistic_write').getRawOne<{id: number | string; profileId: string | null}>();
    if (!owner) throw new Error('Permission parent does not belong to this admitted resource');
    if (parent.kind === 'personal') assertProfileReferenceScope(manager, [owner.profileId!]);
    requirePairs(cells);
    if (cells.some(cell => !PERMISSION_LOCAL_VALUES.includes(cell.value))) throw new TypeError('Invalid permission value');
    const entity = parent.kind === 'personal' ? PermissionPersonalDecision
        : parent.kind === 'audience' ? PermissionAudienceDecision : PermissionGroupDecision;
    const parentColumn = parent.kind === 'group' ? 'groupId' : 'policyId';
    const repository = manager.getRepository<ObjectLiteral>(entity);
    // Inherit removes precisely one tuple. Other cells and empty personal headers remain intact.
    for (const cell of cells) {
        const identity = {[parentColumn]: parent.id, capability: cell.capability, responsibility: cell.responsibility};
        if (cell.value === 'inherit') await repository.delete(identity);
        else await repository.upsert({...identity, value: cell.value}, [parentColumn, 'capability', 'responsibility']);
    }
}

/** Retain exact root containment for every group mutation, including deletion. */
async function requireGroup(manager: EntityManager, reference: PermissionResourceReference, groupId: string): Promise<PermissionGroup> {
    const ref = await requirePermissionWriteResource(manager, reference);
    if (typeof groupId !== 'string' || !groupId.length) throw new TypeError('Group identity is required');
    const group = await manager.getRepository(PermissionGroup).findOne({
        where: {...ref, id: Equal(uuidKey(groupId))}, lock: {mode: 'pessimistic_write'},
    });
    if (!group) throw new Error('Permission group does not belong to this resource');
    return group;
}

/** Create a genuinely new selectable identity without enrolling members or manufacturing grants. */
export async function createPermissionGroup(manager: EntityManager, reference: PermissionResourceReference, name: string): Promise<PermissionGroup> {
    const ref = await requirePermissionWriteResource(manager, reference);
    const repository = manager.getRepository(PermissionGroup);
    const group = repository.create({...ref, id: generateUniqueId(), name});
    await repository.insert(group);
    return group;
}

/** Rename this resource's group after the feature's maintenance checks. */
export async function renamePermissionGroup(manager: EntityManager, ref: PermissionResourceReference, groupId: string, name: string): Promise<void> {
    const group = await requireGroup(manager, ref, groupId);
    await manager.getRepository(PermissionGroup).update(group.id, {name});
}

/** Apply set differences so unchanged memberships retain their original tracking. */
export async function replacePermissionGroupMembers(manager: EntityManager, ref: PermissionResourceReference, groupId: string, profileIds: readonly string[]): Promise<void> {
    const group = await requireGroup(manager, ref, groupId);
    if (profileIds.some(id => typeof id !== 'string' || !id.length)) throw new TypeError('Member identity is required');
    const repository = manager.getRepository(PermissionGroupMember);
    const existing = await repository.find({where: {groupId: group.id}, lock: {mode: 'pessimistic_write'}});
    const facts = assertProfileReferenceScope(manager, [...profileIds, ...existing.map(row => row.profileId)]);
    const storedIds = new Map(facts.map(fact => [uuidKey(fact.id), fact.id]));
    const desired = new Set(profileIds.map(uuidKey));
    const previous = new Set(existing.map(row => uuidKey(row.profileId)));
    // A failed insertion/FK rolls this complete replacement back on the caller's transaction.
    for (const row of existing) if (!desired.has(uuidKey(row.profileId))) await repository.delete({groupId: group.id, profileId: row.profileId});
    const added = [...desired].filter(id => !previous.has(id)).sort();
    for (let offset = 0; offset < added.length; offset += 100) {
        await repository.insert(added.slice(offset, offset + 100).map(profileId => ({groupId: group.id, profileId: storedIds.get(profileId)!})));
    }
}

/** Share scalar mechanics without moving group authorization into the DBAL. */
export async function writePermissionGroupDecisions(manager: EntityManager, ref: PermissionResourceReference, groupId: string, cells: readonly PermissionCell[]): Promise<void> {
    const group = await requireGroup(manager, ref, groupId);
    await writePermissionCells(manager, {kind: 'group', id: group.id}, cells);
}

/** Group FKs remove its decisions/members only, leaving independent personal settings untouched. */
export async function deletePermissionGroup(manager: EntityManager, ref: PermissionResourceReference, groupId: string): Promise<void> {
    const group = await requireGroup(manager, ref, groupId);
    await manager.getRepository(PermissionGroup).delete(group.id);
}

/** Replace optional selections on the real current association, retaining unchanged pair timestamps. */
export async function replacePermissionAcceptedPairs(manager: EntityManager, reference: PermissionResourceReference, pairs: readonly PermissionPair[]): Promise<void> {
    const ref = await requirePermissionWriteResource(manager, reference);
    requirePairs(pairs);
    const repository = getRootRepository(manager, ref.resourceType);
    const column = getRootEventColumn(manager, ref.resourceType);
    if (!column) throw new Error('Resource has no Event relationship');
    const root = await repository.createQueryBuilder('root').select(`root.${column}`, 'eventId')
        .where('root.id = :id', {id: ref.resourceId}).setLock('pessimistic_write').getRawOne<{eventId: string | null}>();
    if (!root?.eventId) throw new Error('Optional inheritance requires a current Event relationship');
    const accepted = manager.getRepository(PermissionAcceptance);
    const existing = await accepted.find({where: ref, lock: {mode: 'pessimistic_write'}});
    // Mandatory connection inputs come from the relationship and never become optional rows.
    const desired = new Set(pairs.map(pair => `${pair.capability}:${pair.responsibility}`));
    const previous = new Set(existing.map(pair => `${pair.capability}:${pair.responsibility}`));
    for (const pair of existing) {
        if (!desired.has(`${pair.capability}:${pair.responsibility}`)) await accepted.delete({...ref, capability: pair.capability, responsibility: pair.responsibility});
    }
    const added = pairs.filter(pair => !previous.has(`${pair.capability}:${pair.responsibility}`));
    for (let offset = 0; offset < added.length; offset += 100) await accepted.insert(added.slice(offset, offset + 100).map(pair => ({...ref, ...pair})));
}

/** Persist a fixed operation definition independently of creator lifespan and accepted personal policies. */
export async function createPermissionLink(manager: EntityManager, input: PermissionLinkInsert): Promise<PermissionLink> {
    const ref = await requirePermissionWriteResource(manager, input.resource);
    requirePairs(input.pairs);
    requireLinkMetadata(input);
    if (typeof input.issuerProfileId !== 'string' || !input.issuerProfileId.length) throw new TypeError('Creator identity is required');
    const token = input.token ?? generateUniqueToken();
    if (!/^[0-9a-f]{64}$/.test(token)) throw new TypeError('Permission tokens use the existing 64-character hexadecimal mechanism');
    const repository = manager.getRepository(PermissionLink);
    const link = repository.create({...ref, id: generateUniqueId(), token, issuerProfileId: uuidKey(input.issuerProfileId),
        remainingUses: input.remainingUses === undefined ? 1 : input.remainingUses, expiresAt: input.expiresAt ?? null, revoked: false});
    await repository.insert(link);
    for (let offset = 0; offset < input.pairs.length; offset += 100) {
        await manager.getRepository(PermissionLinkPair).insert(input.pairs.slice(offset, offset + 100).map(pair => ({linkId: link.id, ...pair})));
    }
    // Hydration normalizes MariaDB raw INSERT returning values before result preparation.
    return repository.findOneByOrFail({id: Equal(link.id)});
}

/** Retain root containment and the real row lock for each selected link mutation. */
async function requireLink(manager: EntityManager, reference: PermissionResourceReference, linkId: string): Promise<PermissionLink> {
    const ref = await requirePermissionWriteResource(manager, reference);
    if (typeof linkId !== 'string' || !linkId.length) throw new TypeError('Link identity is required');
    const link = await manager.getRepository(PermissionLink).findOne({where: {...ref, id: Equal(uuidKey(linkId))}, lock: {mode: 'pessimistic_write'}});
    if (!link) throw new Error('Permission link does not belong to this resource');
    return link;
}

/** Change only submitted metadata; expiry-only edits preserve the actual remaining budget. */
export async function updatePermissionLinkMetadata(manager: EntityManager, ref: PermissionResourceReference, linkId: string, patch: PermissionLinkMetadataPatch): Promise<void> {
    requireLinkMetadata(patch);
    const link = await requireLink(manager, ref, linkId);
    const changes = {...(patch.remainingUses !== undefined ? {remainingUses: patch.remainingUses} : {}),
        ...(patch.expiresAt !== undefined ? {expiresAt: patch.expiresAt} : {})};
    if (Object.keys(changes).length) await manager.getRepository(PermissionLink).update(link.id, changes);
}

/** Metadata edits cannot clear deliberate revocation. */
export async function revokePermissionLink(manager: EntityManager, ref: PermissionResourceReference, linkId: string): Promise<void> {
    const link = await requireLink(manager, ref, linkId);
    await manager.getRepository(PermissionLink).update(link.id, {revoked: true});
}

/** Consume current finite availability in the transaction containing actual personal writes, never a preview. */
export async function decrementPermissionLink(manager: EntityManager, ref: PermissionResourceReference, linkId: string): Promise<boolean> {
    const link = await requireLink(manager, ref, linkId);
    if (link.remainingUses === null) return true;
    if (link.remainingUses <= 0) return false;
    const result = await manager.getRepository(PermissionLink).createQueryBuilder().update()
        .set({remainingUses: () => 'remaining_uses - 1'}).where('id = :id AND remaining_uses > 0', {id: link.id}).execute();
    return result.affected === 1;
}

/** Share the exact nonsecret projection between snapshots and current source-owned transactions. */
function permissionLinkReader(reference: PermissionResourceReference, current: boolean): (manager: EntityManager) => Promise<PermissionStoredLink[]> {
    const ref = normalizePermissionResource(reference);
    /** Explicit columns prevent later ORM additions from broadening this operation's projection. */
    async function read(manager: EntityManager): Promise<PermissionStoredLink[]> {
        const links = await manager.getRepository(PermissionLink).find({where: ref,
            select: {id: true, issuerProfileId: true, remainingUses: true, expiresAt: true, revoked: true}, lock: current ? {mode: 'pessimistic_read'} : undefined});
        const pairsByLink = new Map<string, PermissionPair[]>();
        // Bound statements without issuing one dependent query per offer.
        for (let offset = 0; offset < links.length; offset += 100) {
            const pairs = await manager.getRepository(PermissionLinkPair).find({where: {linkId: In(links.slice(offset, offset + 100).map(link => link.id))},
                select: {linkId: true, capability: true, responsibility: true}, lock: current ? {mode: 'pessimistic_read'} : undefined});
            for (const pair of pairs) {
                const selected = pairsByLink.get(uuidKey(pair.linkId)) ?? [];
                selected.push({capability: pair.capability, responsibility: pair.responsibility});
                pairsByLink.set(uuidKey(pair.linkId), selected);
            }
        }
        return links.map(link => ({id: link.id, issuerProfileId: link.issuerProfileId, remainingUses: link.remainingUses,
            expiresAt: link.expiresAt, revoked: link.revoked, pairs: pairsByLink.get(uuidKey(link.id)) ?? []}));
    }
    return read;
}

/** One explicit token query avoids leaking the secret through a general metadata projection. */
async function permissionLinkToken(manager: EntityManager, ref: PermissionResourceReference, linkId: string, current: boolean): Promise<string | null> {
    if (typeof linkId !== 'string' || !linkId.length) throw new TypeError('Link identity is required');
    const link = await manager.getRepository(PermissionLink).findOne({where: {...ref, id: Equal(uuidKey(linkId))},
        select: {token: true}, lock: current ? {mode: 'pessimistic_read'} : undefined});
    return link?.token ?? null;
}

/** Nonsecret link metadata owns a coherent snapshot; the feature still qualifies manageable rows. */
export function readPermissionLinks(reference: PermissionResourceReference): Promise<PermissionStoredLink[]> {
    return AppDataSource.transaction('REPEATABLE READ', permissionLinkReader(reference, false));
}

/** Current link facts remain on the source command's actual connection/root lock. */
export async function readCurrentPermissionLinks(manager: EntityManager, reference: PermissionResourceReference): Promise<PermissionStoredLink[]> {
    const ref = await requirePermissionResource(manager, reference);
    return permissionLinkReader(ref, true)(manager);
}

/** Secret delivery is separately qualified, never bundled into evaluator or Access inputs. */
export function readPermissionLinkToken(reference: PermissionResourceReference, linkId: string): Promise<string | null> {
    return permissionLinkToken(AppDataSource.manager, normalizePermissionResource(reference), linkId, false);
}

/** Token delivery during a guarded command retains that command's real locked manager. */
export async function readCurrentPermissionLinkToken(manager: EntityManager, reference: PermissionResourceReference, linkId: string): Promise<string | null> {
    const ref = await requirePermissionResource(manager, reference);
    return permissionLinkToken(manager, ref, linkId, true);
}
