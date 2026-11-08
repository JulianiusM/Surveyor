import type {DeferredDatabaseAction} from '../../../../types/UtilTypes';
import type {PermissionRowSelection, PermissionLinkReader} from '../../../../types/PermissionStorageTypes';
import {Equal, In, Raw, type EntityManager, type EntityTarget, type FindOptionsWhere, type ObjectLiteral, type SelectQueryBuilder} from 'typeorm';
import type {CanonicalPolicyDocument, CompiledPermissionFrame, ExistingPolicyRecord, PreparedPolicyRecord} from '../../../../types/PermissionCompiledTypes';
import type {StoredCompiledPermissionFrame} from '../../../../types/PermissionCompiledTypes';
import type {PermissionPair, PermissionResourceReference} from '../../../../types/PermissionPolicyTypes';
import type {PermissionBoundedGroupRow, PermissionCellParent, PermissionCleanupReference, PermissionEventReferenceRow, PermissionLinkInsert, PermissionLinkMetadataPatch,
    PermissionPolicyDataSourceRow, PermissionPolicyOwnerRow, PermissionResourceCursor, PermissionResourceVisitor, PermissionStoredLink, PermissionStoredPair} from '../../../../types/PermissionStorageTypes';
import {generateUniqueId, generateUniqueToken, isEntityType, isUuidIdentity, sameUuid, uuidKey} from '../../lib/util';
import {isPermissionIdentifier, permissionPairKey} from '../../../../common/lib/permissionIdentifiers';
import {AppDataSource} from '../dataSource';
import settings from '../../settings';
import {PermissionAcceptance} from '../entities/permissions/PermissionAcceptance';
import {PermissionGroup} from '../entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../entities/permissions/PermissionGroupMember';
import {PermissionLink} from '../entities/permissions/PermissionLink';
import {PermissionLinkPair} from '../entities/permissions/PermissionLinkPair';
import {PermissionPolicyColumns} from '../entities/abstract/PermissionRecord';
import {PermissionPersonalPolicy} from '../entities/permissions/PermissionPersonalPolicy';
import {PermissionAudiencePolicy} from '../entities/permissions/PermissionAudiencePolicy';
import {getRootEventColumn, getRootRepository, lockRootIdentity, RootIdentityScopeError} from './EntityLifecycleService';
import {assertProfileReferenceScope} from './UserService';
import {sqlTextEqual, sqlUuidCandidate, sqlUuidEqual} from '../utils/textComparison';
import {assertPermissionCompiledByteExtent, decodePermissionWords, encodePermissionWords, permissionPolicySqlBytes,
    readStoredPermissionCanonical, storePermissionCanonical} from '../utils/permissionPolicyEncoding';

// This callback lifetime retains only the admitted root for containment. It does
// not stand in for SQL locks, Profile ownership, actor admission or authorization.
const permissionWriteRoots = new WeakMap<EntityManager, PermissionResourceReference>();

// Concrete permission storage belongs here. Inline policies leave with their actual
// owner row; parent FKs remove direct memberships and fixed link pairs. Legacy policies stay separate.
const permissionResourceTargets = [PermissionPersonalPolicy, PermissionAudiencePolicy, PermissionGroup,
    PermissionAcceptance, PermissionLink] as const;

/** Inconsistent or ambiguous stored permission identities are incomplete source evidence. */
export class PermissionStorageScopeError extends Error {
    constructor() {
        super('Stored permission identity is inconsistent or ambiguous');
        this.name = 'PermissionStorageScopeError';
    }
}

/** Missing or unrepresentable derived data is unavailable, distinct from a malformed identity/canonical scope. */
export class PermissionCompiledStorageError extends Error {
    constructor() {
        super('Stored permission compilation is unavailable');
        this.name = 'PermissionCompiledStorageError';
    }
}

/** Reject collation-expanded physical tuples before a source reader can drop them during exact grouping. */
export function assertPermissionResourceScope(rows: readonly PermissionCleanupReference[],
    references: readonly PermissionResourceReference[]): void {
    const requested = new Set(references.map(resource => `${resource.resourceType}:${uuidKey(resource.resourceId)}`));
    // UUID spelling remains equivalent; an unknown or altered resource type is never silently canonicalized.
    if (rows.some(row => !requested.has(`${row.resourceType}:${uuidKey(row.resourceId)}`))) {
        throw new PermissionStorageScopeError();
    }
}

/** Refine an indexed text candidate to its exact stored bytes instead of collation-equivalent aliases. */
function exactPermissionText(value: string, parameter: string) {
    return Raw(alias => `${alias} = :${parameter} AND ${sqlTextEqual(alias, `:${parameter}`)}`, {[parameter]: value});
}

/** Select an admitted UUID value while preserving whichever physical spelling its owner stores. */
function permissionUuidIdentity(value: string, parameter: string) {
    if (!isUuidIdentity(value)) throw new TypeError('A complete permission UUID is required');
    // Ordinary SQL equality can admit accent/padding aliases or miss uppercase binary text.
    // The existing common-encoding comparison owns UUID case equivalence on every driver.
    return Raw(alias => sqlUuidEqual(alias, `:${parameter}`), {[parameter]: uuidKey(value)});
}

/** Bind one physical resource scope for normalized persistence without database-collation aliases. */
export function permissionResourceWhere(reference: PermissionResourceReference): FindOptionsWhere<PermissionResourceReference> {
    const ref = normalizePermissionResource(reference);
    // Keep the indexed kind candidate, then enforce its exact spelling. UUID
    // case-equivalence also covers arbitrary mixed-case binary-collated storage;
    // it cannot rely on an indexed canonical-ID candidate which would omit it.
    return {
        resourceType: exactPermissionText(ref.resourceType, 'permissionResourceType'),
        resourceId: Raw(alias => sqlUuidEqual(alias, ':permissionResourceId'),
            {permissionResourceId: ref.resourceId}),
    };
}

/** Retain both physical collation matches and legitimate UUID-case candidates for source inspection. */
function permissionResourceCandidate(reference: PermissionResourceReference, index: number, current: boolean): FindOptionsWhere<PermissionResourceReference> {
    const ref = normalizePermissionResource(reference);
    const parameter = `permissionSourceResource${index}`;
    // Ordinary comparison deliberately retains malformed collation aliases for
    // assertPermissionResourceScope; the second branch adds binary-text UUID cases.
    return {...ref, resourceId: Raw(alias => current
        ? `(${alias} = :${parameter} OR ${sqlUuidEqual(alias, `:${parameter}`)})`
        : sqlUuidCandidate(alias, `:${parameter}`),
        {[parameter]: ref.resourceId})};
}

/** Compose one nonempty source batch for ordinary readers and recipient-only membership joins alike. */
export function permissionResourceCandidates(references: readonly PermissionResourceReference[], current = false): FindOptionsWhere<PermissionResourceReference>[] {
    if (!references.length) throw new TypeError('A nonempty permission source scope is required');
    // Locking readers keep their established predicate and access-plan scope.
    return references.map((reference, index) => permissionResourceCandidate(reference, index, current));
}

/** Reject per-reference physical aliases before a complete batch can hide them behind another valid resource. */
export async function assertPermissionResourceQueryScope<T extends ObjectLiteral>(query: SelectQueryBuilder<T>,
    references: readonly PermissionResourceReference[], current = false): Promise<void> {
    // Single-resource reads retain their existing row guard. Actual current-read
    // callers are singletons, so this snapshot preflight introduces no lock stage.
    if (references.length < 2) return;
    const parameters = query.getParameters();
    let prefix = 'permissionScopeMismatch';
    while (Object.keys(parameters).some(key => key.startsWith(prefix))) prefix += '_';
    const mismatches: FindOptionsWhere<PermissionResourceReference>[] = [];
    for (const [index, reference] of references.entries()) {
        const ref = normalizePermissionResource(reference);
        const parameter = `${prefix}${index}`;
        // The physical candidate must be inspected separately for each admitted
        // reference. Belonging exactly to A cannot excuse being a CI alias of B.
        mismatches.push({resourceType: ref.resourceType, resourceId: Raw(alias => {
            const exact = sqlUuidEqual(alias, `:${parameter}`);
            const candidate = current ? `(${alias} = :${parameter} OR ${exact})` : sqlUuidCandidate(alias, `:${parameter}`);
            return `(${candidate} AND NOT ${exact})`;
        }, {[parameter]: ref.resourceId})});
    }
    // Clone the actual recipient/selection query. Unrelated policies or groups
    // never become a global blocker, and no projection tags escape this owner.
    if (await query.clone().select('1').distinct(false).andWhere(mismatches).limit(1).getRawOne()) {
        throw new PermissionStorageScopeError();
    }
}

/** Select an exact maintenance scope without requiring a present root or a normal Save's Profile references. */
function permissionCleanupWhere(manager: EntityManager, reference: PermissionResourceReference) {
    requirePermissionTransaction(manager);
    if (!reference || !isUuidIdentity(reference.resourceId)) throw new TypeError('An exact permission resource identity is required');
    return permissionResourceWhere(reference);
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
export async function visitPermissionResourceReferences(visit: PermissionResourceVisitor, batchSize = settings.value.permissionCleanupBatchSize): Promise<void> {
    if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > settings.value.permissionCleanupMaxBatchSize) throw new RangeError('Invalid permission cleanup batch size');
    for (const target of permissionResourceTargets) {
        let previous: PermissionResourceCursor | undefined;
        while (true) {
            const query = AppDataSource.getRepository<PermissionCleanupReference>(target).createQueryBuilder('stored')
                .select('stored.resourceType', 'resourceType').addSelect('stored.resourceId', 'resourceId')
                .addSelect('HEX(stored.resourceType)', 'resourceTypeBytes').addSelect('HEX(stored.resourceId)', 'resourceIdBytes')
                .distinct(true).orderBy('resourceTypeBytes', 'ASC').addOrderBy('resourceIdBytes', 'ASC').limit(batchSize);
            if (previous) {
                // Use the same byte ordering for DISTINCT, ordering and the page
                // boundary so unsupported aliases cannot disappear behind a valid tuple.
                // Bind the returned ASCII byte keys themselves. Re-encoding a
                // logical value under the connection charset can change its bytes.
                query.where('(HEX(stored.resourceType) > :resourceTypeBytes OR (HEX(stored.resourceType) = :resourceTypeBytes'
                    + ' AND HEX(stored.resourceId) > :resourceIdBytes))', previous);
            }
            const references = await query.getRawMany<PermissionCleanupReference & PermissionResourceCursor>();
            if (!references.length) break;

            // The caller receives even unknown or malformed stored values. The
            // permission feature decides what to preserve, recheck or remove.
            for (const {resourceType, resourceId} of references) await visit({resourceType, resourceId});
            const last = references.at(-1)!;
            previous = {resourceTypeBytes: last.resourceTypeBytes, resourceIdBytes: last.resourceIdBytes};
        }
    }
}

/** Bind one admitted root after the actual identity/source lock owners have run; clear it on every exit. */
export async function withPermissionWriteResource<T>(manager: EntityManager, reference: PermissionResourceReference,
    action: DeferredDatabaseAction<T>): Promise<T> {
    assertProfileReferenceScope(manager, []);
    if (permissionWriteRoots.has(manager)) throw new Error('Nested permission write entry is not allowed');
    const ref = normalizePermissionResource(reference);
    permissionWriteRoots.set(manager, Object.freeze({...ref, resourceId: reference.resourceId}));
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
    if (!admitted || reference && (reference.resourceType !== admitted.resourceType || !sameUuid(reference.resourceId, admitted.resourceId))) {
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
    if (!ref || !isEntityType(ref.resourceType) || !isUuidIdentity(ref.resourceId)) {
        throw new TypeError('A complete application resource identity is required');
    }
    return {resourceType: ref.resourceType, resourceId: uuidKey(ref.resourceId)};
}

/** Select an already admitted physical key without discovering through the supplied manager's older snapshot. */
export function permissionResourcePhysicalId(manager: EntityManager, reference: PermissionResourceReference): string {
    const ref = normalizePermissionResource(reference);
    const admitted = permissionWriteRoots.get(manager);
    // The existing command binding retains its actual locked spelling. Other
    // current readers receive a source-prepared physical key from their caller.
    return admitted && admitted.resourceType === ref.resourceType && sameUuid(admitted.resourceId, ref.resourceId)
        ? admitted.resourceId : reference.resourceId;
}

/** Retain the source-prepared physical Root key or the existing admitted write binding.
 * On retained text storage an unbound reference carries the actual stored spelling, resolved by
 * its RC/pre-BEGIN source entry. Never discover an unknown key through this manager's older RR
 * snapshot or add a competing Event/child/account/Profile lock coordinator or connection. */
export async function requirePermissionResource(manager: EntityManager, reference: PermissionResourceReference): Promise<PermissionResourceReference> {
    requirePermissionTransaction(manager);
    const ref = normalizePermissionResource(reference);
    // Existence and containment are mechanical storage preconditions, never proof of permission.
    try {
        const physical = await lockRootIdentity(manager, {type: ref.resourceType, id: permissionResourcePhysicalId(manager, reference)});
        if (!physical) throw new Error('Permission resource does not exist');
    } catch (error) {
        // Keep permission-source failure classification at this existing owner.
        if (error instanceof RootIdentityScopeError) throw new PermissionStorageScopeError();
        throw error;
    }
    return ref;
}

/** Load exact type/ID alternatives in bounded statements; an empty request never selects all rows. */
export async function readPermissionResourceRows<T extends ObjectLiteral & PermissionResourceReference>(manager: EntityManager, entity: EntityTarget<T>,
    references: readonly PermissionResourceReference[], selection?: PermissionRowSelection<T>, current = false,
    maxCompiledBytes?: number): Promise<T[]> {
    if (current) requirePermissionTransaction(manager);
    const resources = [...new Map(references.map(normalizePermissionResource).map(ref => [`${ref.resourceType}:${ref.resourceId}`, ref])).values()];
    const result: T[] = [];
    const batchSize = settings.value.permissionStorageBatchSize;
    // Preserve paired polymorphic identities rather than cross-matching separate IN lists.
    for (let offset = 0; offset < resources.length; offset += batchSize) {
        const batch = resources.slice(offset, offset + batchSize);
        const query = manager.getRepository(entity).createQueryBuilder('stored').where(permissionResourceCandidates(batch, current));
        selection?.(query);
        if (current) query.setLock('pessimistic_read');
        await assertPermissionResourceQueryScope(query, batch, current);
        if (entity === PermissionGroup && maxCompiledBytes === undefined) {
            // An unqualified Group read is identity/metadata only. Policy consumers supply
            // the feature's explicit extent and take the bounded path below.
            query.select(query.expressionMap.mainAlias!.metadata.columns.filter(column => !column.propertyPath.startsWith('policyData.'))
                .map(column => `${query.alias}.${column.propertyPath}`));
        }
        const rows = entity === PermissionGroup && maxCompiledBytes !== undefined
            ? await readBoundedGroupRows(query, maxCompiledBytes) : await query.getMany();
        // MariaDB's case/accent-insensitive text equality may return an unknown stored type.
        // Reject it before exact JavaScript grouping can discard a source; retain UUID spelling as evidence.
        assertPermissionResourceScope(rows, batch);
        result.push(...rows);
    }
    return result;
}

/** Hydrate normal Group metadata while explicitly attaching only bounded raw binary companions.
 * CASE aliases alone do not opt columns into TypeORM hydration; native BLOB columns are never selected. */
async function readBoundedGroupRows<T extends ObjectLiteral>(query: SelectQueryBuilder<T>, maxCompiledBytes: number): Promise<T[]> {
    assertPermissionCompiledByteExtent(maxCompiledBytes);
    const alias = query.alias;
    const metadata = query.expressionMap.mainAlias!.metadata;
    query.select(metadata.columns.filter(column => !['policy_allow', 'policy_deny'].includes(column.databaseName))
        .map(column => `${alias}.${column.propertyPath}`));
    query.addSelect(`${alias}.id`, 'permissionPolicyId')
        .addSelect(permissionPolicySqlBytes(alias, 'allow', 'permissionGroupMaxBytes'), 'permissionPolicyAllow')
        .addSelect(permissionPolicySqlBytes(alias, 'deny', 'permissionGroupMaxBytes'), 'permissionPolicyDeny')
        .setParameter('permissionGroupMaxBytes', maxCompiledBytes);
    const {entities, raw} = await query.getRawAndEntities<PermissionBoundedGroupRow>();
    const companions = new Map(raw.map(row => [row.permissionPolicyId, row]));
    for (const entity of entities) {
        // This helper is selected only for PermissionGroup's repository above. Raw physical IDs
        // map its own rows exactly; scope/UUID ambiguity checks still run at the existing owner.
        const group = entity as unknown as PermissionGroup;
        const row = companions.get(group.id);
        if (!row) throw new PermissionStorageScopeError();
        // A bounded CASE may return NULL for invalid evidence even though physical columns are required.
        // Refuse it before assigning projected values to the complete persisted-entity contract.
        if (!Buffer.isBuffer(row.permissionPolicyAllow) || !Buffer.isBuffer(row.permissionPolicyDeny)) {
            throw new PermissionCompiledStorageError();
        }
        group.policyData = Object.assign(group.policyData ?? new PermissionPolicyColumns(),
            {allow: row.permissionPolicyAllow, deny: row.permissionPolicyDeny});
    }
    return entities;
}

/** Check tuple mechanics once. Applicability and management authority stay in the permission feature. */
function requirePairs(pairs: readonly PermissionStoredPair[]): void {
    const seen = new Set<string>();
    // Validate before any delete/insert so malformed input cannot partially replace a set.
    for (const pair of pairs) {
        if (!pair || !isPermissionIdentifier(pair.capability, 'capability')
            || !isPermissionIdentifier(pair.responsibility, 'responsibility')) throw new TypeError('Invalid permission pair');
        const key = permissionPairKey(pair.capability, pair.responsibility);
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

/** Decode only the stored JSON envelope; finite vocabulary and policy meaning belong to the feature. */
export function permissionCanonicalDocument(value: unknown): CanonicalPolicyDocument {
    try {
        return readStoredPermissionCanonical(value);
    } catch {
        // A malformed tuple/envelope is retained invalid evidence, never an empty policy.
        throw new PermissionStorageScopeError();
    }
}

/** Extract physical binary vectors without interpreting their catalogue applicability or authority. */
export function permissionCompiledFrame(data: StoredCompiledPermissionFrame, maxCompiledBytes: number): CompiledPermissionFrame {
    assertPermissionCompiledByteExtent(maxCompiledBytes);
    if (typeof data?.layout !== 'string' || !data.layout.length) throw new PermissionCompiledStorageError();
    if (!Buffer.isBuffer(data.allow) || !Buffer.isBuffer(data.deny)
        || data.allow.length > maxCompiledBytes || data.deny.length > maxCompiledBytes) throw new PermissionCompiledStorageError();
    try {
        return {layout: data.layout, allow: decodePermissionWords(data.allow), deny: decodePermissionWords(data.deny)};
    } catch {
        // Null/text/broken transport cannot be coerced into an all-zero permission source.
        throw new PermissionCompiledStorageError();
    }
}

/** Pack one feature-prepared record into the same compact canonical/binary columns on every policy family. */
export function permissionPreparedColumns(record: PreparedPolicyRecord): PermissionPolicyColumns {
    if (!record || !record.compiled || typeof record.compiled.layout !== 'string'
        || !record.compiled.layout.length || record.compiled.layout.length > 64) {
        throw new TypeError('A physically representable prepared policy record is required');
    }
    const data = Object.assign(new PermissionPolicyColumns(), {canonical: storePermissionCanonical(record.canonical),
        layout: record.compiled.layout, allow: encodePermissionWords(record.compiled.allow), deny: encodePermissionWords(record.compiled.deny)});
    // Reject physically unrepresentable values before UPDATE; this is not catalogue validation or compilation.
    return data;
}

/** Persist one final feature-prepared value on its existing policy row and held root transaction.
 * The feature has merged current state and compiled it; this DBAL never interprets submitted cell deltas. */
export async function writePreparedPermissionPolicy(manager: EntityManager, parent: PermissionCellParent, record: PreparedPolicyRecord): Promise<void> {
    requirePermissionTransaction(manager);
    if (!parent || !['personal', 'audience', 'group'].includes(parent.kind)
        || (parent.kind === 'group' ? !isUuidIdentity(parent.id)
            : !Number.isSafeInteger(parent.id) || parent.id <= 0)) throw new TypeError('An exact permission parent identity is required');
    const ref = permissionWriteRoot(manager);
    const ownerEntity = parent.kind === 'personal' ? PermissionPersonalPolicy
        : parent.kind === 'audience' ? PermissionAudiencePolicy : PermissionGroup;
    // A valid numeric/UUID parent alone is insufficient: resolve its containing
    // root and scalar Profile FK without joining/upgrading the shared Profile lock.
    const owners = await manager.getRepository<ObjectLiteral>(ownerEntity).createQueryBuilder('owner')
        .select('owner.id', 'id').addSelect(parent.kind === 'personal' ? 'owner.profile_id' : 'NULL', 'profileId')
        .where({...permissionResourceWhere(ref), id: parent.kind === 'group'
            ? permissionUuidIdentity(parent.id, 'permissionPolicyGroupId') : Equal(parent.id)})
        .setLock('pessimistic_write').limit(2).getRawMany<PermissionPolicyOwnerRow>();
    // Distinct physical spellings of one UUID cannot select an arbitrary writable owner.
    if (owners.length > 1) throw new PermissionStorageScopeError();
    const owner = owners[0];
    if (!owner || parent.kind === 'group' && uuidKey(String(owner.id)) !== uuidKey(parent.id)) {
        throw new Error('Permission parent does not belong to this admitted resource');
    }
    if (parent.kind === 'personal') assertProfileReferenceScope(manager, [owner.profileId!]);
    // Canonical JSON and all words update together; normal row tracking belongs to this actual SQL policy.
    await manager.getRepository<ObjectLiteral>(ownerEntity).update(owner.id, {policyData: permissionPreparedColumns(record)});
}

/** Retain exact root containment for every group mutation, including deletion. */
async function requireGroup(manager: EntityManager, reference: PermissionResourceReference, groupId: string): Promise<PermissionGroup> {
    const ref = await requirePermissionWriteResource(manager, reference);
    const groups = await manager.getRepository(PermissionGroup).find({
        where: {...permissionResourceWhere(ref), id: permissionUuidIdentity(groupId, 'permissionGroupId')}, lock: {mode: 'pessimistic_write'},
        select: {id: true, resourceType: true, resourceId: true, name: true}, take: 2,
    });
    // The selection stays inside this resource; no unrelated Group namespace is scanned.
    if (groups.length > 1) throw new PermissionStorageScopeError();
    const group = groups[0];
    if (!group || uuidKey(group.id) !== uuidKey(groupId)) throw new Error('Permission group does not belong to this resource');
    return group;
}

/** Create a genuinely new selectable identity without enrolling members or manufacturing grants. */
export async function createPermissionGroup(manager: EntityManager, reference: PermissionResourceReference, name: string,
    initial: PreparedPolicyRecord): Promise<PermissionGroup> {
    const ref = await requirePermissionWriteResource(manager, reference);
    const repository = manager.getRepository(PermissionGroup);
    const group = repository.create({...ref, id: generateUniqueId(), name, policyData: permissionPreparedColumns(initial)});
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
    // Native FK equality can return malformed CI aliases; they cannot count as this Group's members.
    // Inspect only the already selected roster without discovering another identity namespace.
    if (existing.some(row => !isUuidIdentity(row.groupId) || !sameUuid(row.groupId, group.id))) throw new PermissionStorageScopeError();
    const facts = assertProfileReferenceScope(manager, [...profileIds, ...existing.map(row => row.profileId)]);
    const storedIds = new Map(facts.map(fact => [uuidKey(fact.id), fact.id]));
    const desired = new Set(profileIds.map(uuidKey));
    const previous = new Set(existing.map(row => uuidKey(row.profileId)));
    // A failed insertion/FK rolls this complete replacement back on the caller's transaction.
    for (const row of existing) if (!desired.has(uuidKey(row.profileId))) await repository.delete({groupId: group.id, profileId: row.profileId});
    const added = [...desired].filter(id => !previous.has(id)).sort();
    const batchSize = settings.value.permissionStorageBatchSize;
    for (let offset = 0; offset < added.length; offset += batchSize) {
        await repository.insert(added.slice(offset, offset + batchSize).map(profileId => ({groupId: group.id, profileId: storedIds.get(profileId)!})));
    }
}

/** Return current raw canonical/compiled data after the existing Group/root lock and scope proof. */
export async function readPermissionGroupPolicyForWrite(manager: EntityManager, ref: PermissionResourceReference, groupId: string,
    maxCompiledBytes: number): Promise<ExistingPolicyRecord> {
    assertPermissionCompiledByteExtent(maxCompiledBytes);
    const group = await requireGroup(manager, ref, groupId);
    // The identity query already retains this exact Group lock. Fetch current canonical/bounded
    // bytes under the same manager without hydrating or transferring an unsupported BLOB.
    const query = manager.getRepository(PermissionGroup).createQueryBuilder('policyGroup')
        .select('policyGroup.policy_json', 'canonical').addSelect('policyGroup.policy_layout', 'layout')
        .addSelect(permissionPolicySqlBytes('policyGroup', 'allow', 'permissionGroupWriteMaxBytes'), 'allow')
        .addSelect(permissionPolicySqlBytes('policyGroup', 'deny', 'permissionGroupWriteMaxBytes'), 'deny')
        .where({id: Equal(group.id)}).setParameter('permissionGroupWriteMaxBytes', maxCompiledBytes).setLock('pessimistic_write');
    const stored = await query.getRawOne<PermissionPolicyDataSourceRow>();
    if (!stored) throw new PermissionStorageScopeError();
    return {parent: {kind: 'group', id: group.id}, canonical: permissionCanonicalDocument(stored.canonical),
        compiled: permissionCompiledFrame(stored, maxCompiledBytes)};
}

/** Group FKs remove its decisions/members only, leaving independent personal settings untouched. */
export async function deletePermissionGroup(manager: EntityManager, ref: PermissionResourceReference, groupId: string): Promise<void> {
    const group = await requireGroup(manager, ref, groupId);
    await manager.getRepository(PermissionGroup).delete(group.id);
}

/** Replace optional selections on the real current association, retaining unchanged pair timestamps. */
export async function replacePermissionAcceptedPairs(manager: EntityManager, reference: PermissionResourceReference, pairs: readonly PermissionStoredPair[]): Promise<void> {
    const ref = await requirePermissionWriteResource(manager, reference);
    requirePairs(pairs);
    const repository = getRootRepository(manager, ref.resourceType);
    const column = getRootEventColumn(manager, ref.resourceType);
    if (!column) throw new Error('Resource has no Event relationship');
    const root = await repository.createQueryBuilder('root').select(`root.${column}`, 'eventId')
        .where('root.id = :id', {id: permissionResourcePhysicalId(manager, reference)}).setLock('pessimistic_write').getRawOne<PermissionEventReferenceRow>();
    if (!root?.eventId) throw new Error('Optional inheritance requires a current Event relationship');
    const accepted = manager.getRepository(PermissionAcceptance);
    const where = permissionResourceWhere(ref);
    const existing = await accepted.find({where, lock: {mode: 'pessimistic_write'}});
    // Mandatory connection inputs come from the relationship and never become optional rows.
    const desired = new Set(pairs.map(pair => permissionPairKey(pair.capability, pair.responsibility)));
    const previous = new Set(existing.map(pair => permissionPairKey(pair.capability, pair.responsibility)));
    for (const pair of existing) {
        if (!desired.has(permissionPairKey(pair.capability, pair.responsibility))) {
            // Remove only this exact tuple, including meaningful trailing spaces.
            // Native equality uses the same binary transformer as inserts and reads.
            await accepted.delete({...where, capability: pair.capability, responsibility: pair.responsibility});
        }
    }
    const added = pairs.filter(pair => !previous.has(permissionPairKey(pair.capability, pair.responsibility)));
    const batchSize = settings.value.permissionStorageBatchSize;
    for (let offset = 0; offset < added.length; offset += batchSize) await accepted.insert(added.slice(offset, offset + batchSize).map(pair => ({...ref, ...pair})));
}

/** Persist a fixed operation definition independently of creator lifespan and accepted personal policies. */
export async function createPermissionLink(manager: EntityManager, input: PermissionLinkInsert): Promise<PermissionLink> {
    const ref = await requirePermissionWriteResource(manager, input.resource);
    requirePairs(input.pairs);
    requireLinkMetadata(input);
    if (!isUuidIdentity(input.issuerProfileId)) throw new TypeError('Creator UUID is required');
    const token = input.token ?? generateUniqueToken();
    if (!/^[0-9a-f]{64}$/.test(token)) throw new TypeError('Permission tokens use the existing 64-character hexadecimal mechanism');
    const repository = manager.getRepository(PermissionLink);
    const link = repository.create({...ref, id: generateUniqueId(), token, issuerProfileId: uuidKey(input.issuerProfileId),
        remainingUses: input.remainingUses === undefined ? 1 : input.remainingUses, expiresAt: input.expiresAt ?? null, revoked: false});
    await repository.insert(link);
    const batchSize = settings.value.permissionStorageBatchSize;
    for (let offset = 0; offset < input.pairs.length; offset += batchSize) {
        await manager.getRepository(PermissionLinkPair).insert(input.pairs.slice(offset, offset + batchSize).map(pair => ({linkId: link.id, ...pair})));
    }
    // Hydration normalizes MariaDB raw INSERT returning values before result preparation.
    return repository.findOneByOrFail({id: Equal(link.id)});
}

/** Retain root containment and the real row lock for each selected link mutation. */
async function requireLink(manager: EntityManager, reference: PermissionResourceReference, linkId: string): Promise<PermissionLink> {
    const ref = await requirePermissionWriteResource(manager, reference);
    const links = await manager.getRepository(PermissionLink).find({where: {...permissionResourceWhere(ref),
        id: permissionUuidIdentity(linkId, 'permissionLinkId')}, lock: {mode: 'pessimistic_write'}, take: 2});
    // Ambiguous physical rows cannot donate either their budget or fixed definition.
    if (links.length > 1) throw new PermissionStorageScopeError();
    const link = links[0];
    if (!link || uuidKey(link.id) !== uuidKey(linkId)) throw new Error('Permission link does not belong to this resource');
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
function permissionLinkReader(reference: PermissionResourceReference, current: boolean): PermissionLinkReader {
    const ref = normalizePermissionResource(reference);
    /** Explicit columns prevent later ORM additions from broadening this operation's projection. */
    async function read(manager: EntityManager): Promise<PermissionStoredLink[]> {
        const links = await manager.getRepository(PermissionLink).find({where: permissionResourceWhere(ref),
            select: {id: true, issuerProfileId: true, remainingUses: true, expiresAt: true, revoked: true}, lock: current ? {mode: 'pessimistic_read'} : undefined});
        const linkIds = new Set<string>();
        // A selected resource cannot expose two fixed definitions for one logical Link UUID.
        // Inspect only its returned owners before pair grouping could combine their evidence.
        for (const link of links) {
            if (!isUuidIdentity(link.id) || linkIds.has(uuidKey(link.id))) throw new PermissionStorageScopeError();
            linkIds.add(uuidKey(link.id));
        }
        const pairsByLink = new Map<string, PermissionStoredPair[]>();
        const batchSize = settings.value.permissionStorageBatchSize;
        // Bound statements without issuing one dependent query per offer.
        for (let offset = 0; offset < links.length; offset += batchSize) {
            const selectedLinks = links.slice(offset, offset + batchSize);
            const selectedIds = new Set(selectedLinks.map(link => uuidKey(link.id)));
            const pairs = await manager.getRepository(PermissionLinkPair).find({where: {linkId: In(selectedLinks.map(link => link.id))},
                select: {linkId: true, capability: true, responsibility: true}, lock: current ? {mode: 'pessimistic_read'} : undefined});
            for (const pair of pairs) {
                // A CI FK can physically resolve malformed accent/padding aliases. Such a child is
                // incomplete identity evidence, never an absent operation or another Link's fixed pair.
                if (!isUuidIdentity(pair.linkId) || !selectedIds.has(uuidKey(pair.linkId))) throw new PermissionStorageScopeError();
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
    const links = await manager.getRepository(PermissionLink).find({where: {...permissionResourceWhere(ref),
        id: permissionUuidIdentity(linkId, 'permissionTokenLinkId')}, select: {id: true, token: true},
        lock: current ? {mode: 'pessimistic_read'} : undefined, take: 2});
    // Keep the selected identity private while refusing duplicate physical owners before secret delivery.
    if (links.length > 1) throw new PermissionStorageScopeError();
    const link = links[0];
    if (link && !sameUuid(link.id, linkId)) throw new PermissionStorageScopeError();
    return link?.token ?? null;
}

/** Nonsecret link metadata owns a coherent snapshot; the feature still qualifies manageable rows. */
export function readPermissionLinks(reference: PermissionResourceReference): Promise<PermissionStoredLink[]> {
    return AppDataSource.transaction('REPEATABLE READ', permissionLinkReader(reference, false));
}

/** Current link facts retain the command's connection and prepared physical Root key.
 * Outside the admitted write binding, callers supply the actual stored spelling prepared at
 * their RC/pre-BEGIN source entry; this current primitive does not resolve unknown RR keys. */
export async function readCurrentPermissionLinks(manager: EntityManager, reference: PermissionResourceReference): Promise<PermissionStoredLink[]> {
    const ref = await requirePermissionResource(manager, reference);
    return permissionLinkReader(ref, true)(manager);
}

/** Secret delivery is separately qualified, never bundled into evaluator or Access inputs. */
export function readPermissionLinkToken(reference: PermissionResourceReference, linkId: string): Promise<string | null> {
    return permissionLinkToken(AppDataSource.manager, normalizePermissionResource(reference), linkId, false);
}

/** Token delivery retains the guarded command's manager and prepared physical Root key.
 * Outside the admitted write binding the source entry supplies the stored reference spelling;
 * logical-key discovery belongs at RC/pre-BEGIN entry, never inside an older RR snapshot. */
export async function readCurrentPermissionLinkToken(manager: EntityManager, reference: PermissionResourceReference, linkId: string): Promise<string | null> {
    const ref = await requirePermissionResource(manager, reference);
    return permissionLinkToken(manager, ref, linkId, true);
}
