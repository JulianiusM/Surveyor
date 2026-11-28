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
 * Owns normalized permission source and Access storage reads and writes.
 * Mechanical source/reference coordination retains the existing Session, identity-owner, Profile,
 * Event and root order on one connection. Feature owners supply grants, compiler records, finite
 * vocabulary and admission; this DBAL reads actual physical evidence and refuses ambiguity without
 * selecting effective permission rules.
 */

import type {PermissionCompiledSourceKind, PermissionConnectionRecord, PermissionPolicySubjectKey, PermissionAccessReader, ExistingPolicyRecord, PermissionCompiledInputStorage, PermissionCompiledPolicySource, PermissionCompiledReadTemplate, PermissionCompiledSourceRead, PermissionCompiledSourceRow, PermissionCompiledSourceTransportRow, PreparedPolicyRecord, PermissionAudience, PermissionResourceReference, PermissionAccessStorage, PermissionHeaderTarget, PermissionPolicyDataSourceRow, PermissionPolicyHandle, PermissionPolicySourceRow, PermissionStoredPolicy, PermissionStoredPolicyRows, PermissionStoredPair, PermissionWriteAction, PermissionWriteOptions} from '../../../../../types/server/PermissionTypes';

import type {DeferredDatabaseAction} from '../../../../../types/server/UtilTypes';

import {
    In, type EntityManager, type ObjectLiteral, type SelectQueryBuilder,
} from 'typeorm';

import {AppDataSource} from '../../dataSource';
import settings from '../../../settings';
import {getEventParticipationQuery, getEventRegistrationSourceQuery} from '../event/EventService';
import {composedSubquery} from '../QueryCompositionService';

import type {ProfileReferenceFact} from '../../../../../types/server/UserTypes';
import type {LockedArchiveContext} from '../../../../../types/server/ArchiveTypes';
import {groupByUuid, isUuidIdentity, sameUuid, uuidKey} from '../../../../../common/lib/uuid';
import {PERMISSION_AUDIENCES} from '../../../permissions/catalogue/values';
import {PermissionPersonalPolicy} from '../../entities/permissions/PermissionPersonalPolicy';
import {PermissionAudiencePolicy} from '../../entities/permissions/PermissionAudiencePolicy';
import {PermissionGroup} from '../../entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../../entities/permissions/PermissionGroupMember';
import {PermissionAcceptance} from '../../entities/permissions/PermissionAcceptance';
import {
    assertPermissionResourceScope, normalizePermissionResource,
    permissionCanonicalDocument, permissionCompiledFrame, permissionPreparedColumns, permissionResourceCandidates,
    permissionResourceWhere, readPermissionResourceRows, requirePermissionResource, requirePermissionWriteResource,
    withPermissionWriteResource,
} from './PermissionStorageService';
import {PermissionStorageScopeError} from '../../errors';
import {getRootEventColumn, getRootRepository, rootIdentityWhere, withLockedArchiveTarget} from '../EntityLifecycleService';
import {RootIdentityScopeError} from '../../errors';
import {assertProfileReferenceScope, getProfileReferences, lockIdentitySession, withProfileReferenceLocks} from '../UserService';
import {
    assertPermissionCompiledByteExtent, decodePermissionIdentifier, permissionPolicySqlBytes,
} from '../../utils/permissionPolicyEncoding';

/**
 * Own one complete normalized Save's reference/source coordination. Admission has already selected its scope;
 * it is not authorization. A fresh existing source transaction prevents retrofitting this phase after root/FK
 * locks. Only callers already owning Session admission select that existing first stage; no Session is saved.
 */
export function withLockedPermissionWrite<T>(reference: PermissionResourceReference, profileIds: readonly string[],
    action: PermissionWriteAction<T>, options?: PermissionWriteOptions): Promise<T> {
    const ref = normalizePermissionResource(reference);
    if (options && (typeof options !== 'object' || Object.keys(options).some(key => key !== 'additionalEventIds'
        && key !== 'session' && key !== 'candidateProfileIds'))) {
        throw new TypeError('Permission writes require their transaction entry, not a supplied or already locked manager');
    }
    const candidateProfileIds = options?.candidateProfileIds?.slice();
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
        }, candidateProfileIds);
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

/** Read direct membership FKs for already selected physical Group parents, retaining the current Access lock when held. */
async function readPermissionGroupMembers(manager: EntityManager, groupIds: readonly string[], current: boolean): Promise<PermissionGroupMember[]> {
    assertPermissionGroupIdentityScope(groupIds);
    const members: PermissionGroupMember[] = [];
    const batchSize = settings.value.permissionSourceBatchSize;
    for (let offset = 0; offset < groupIds.length; offset += batchSize) {
        const ids = groupIds.slice(offset, offset + batchSize);
        const physicalParents = new Set(ids);

        // Qualify the native FK through its actual selected parent before accepting any Profile reference.
        const rows = await manager.getRepository(PermissionGroupMember).find({where: {groupId: In(ids)},
            relations: {group: true}, relationLoadStrategy: 'join', select: {groupId: true, profileId: true, group: {id: true}},
            lock: current ? {mode: 'pessimistic_read'} : undefined});
        if (rows.some(row => !row.group || !physicalParents.has(row.group.id)
            || !sameUuid(row.groupId, row.group.id) || !isUuidIdentity(row.profileId))) throw new PermissionStorageScopeError();
        members.push(...rows);
    }
    return members;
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
        const members = await readPermissionGroupMembers(manager, groups.map(group => group.id), current);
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

/**
 * Discover the existing direct Profile FKs for the supplied Group handles in this exact resource.
 * The repeatable-read connection selects only Group identities and membership keys for later lock planning.
 * Current Session admission, complete Access inspection and authoritative roster comparisons remain with the held command.
 */
export function readPermissionGroupRosterProfileIds(reference: PermissionResourceReference,
    groupIds: readonly string[]): Promise<readonly string[]> {
    assertPermissionGroupIdentityScope(groupIds);
    const requested = [...new Set(groupIds.map(uuidKey))];
    if (!requested.length) return Promise.resolve([]);
    const scope = permissionResourceWhere(reference);

    /** Select the actual physical Group IDs before reusing the shared FK projection on this snapshot. */
    async function read(manager: EntityManager): Promise<readonly string[]> {
        const repository = manager.getRepository(PermissionGroup);
        const physicalIds: string[] = [];
        const batchSize = settings.value.permissionSourceBatchSize;
        for (let offset = 0; offset < requested.length; offset += batchSize) {
            const groups = await repository.find({where: {...scope, id: In(requested.slice(offset, offset + batchSize))},
                select: {id: true}});
            physicalIds.push(...groups.map(group => group.id));
        }
        return (await readPermissionGroupMembers(manager, physicalIds, false)).map(row => row.profileId);
    }
    return AppDataSource.transaction('REPEATABLE READ', read);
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
