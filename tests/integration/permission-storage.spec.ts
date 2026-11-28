/**
 * Exercises prepared normalized policy/storage owners directly over real synchronized storage and the existing
 * identity/root transaction entries. Controlled SQL scheduling retains actual rows, locks and native failures.
 * Lifecycle cleanup is shared with real feature deletion/relinking, while these fixtures do not activate normalized
 * routes or establish end-user grant admission merely by entering the storage transaction.
 */
import {generateUniqueId} from '../../src/backend/modules/lib/identity/generation';
import type {TestValueCallback, TestVoidCallback, TestValueFactory} from '../../src/types/tests/TestTypes';
import type {
    TestPermissionResourceColumn,
    TestPermissionSourceProjectionCollation,
    TestPermissionStorageHandles,
} from '../../src/types/tests/TestPermissionTypes';
import type {TestResourceReferenceRow} from '../../src/types/tests/TestDomainTypes';
import type {DataSource, EntityManager, QueryRunner} from 'typeorm';
import type {IdColumnMetadata} from '../../src/types/server/MigrationTypes';
import {QueryFailedError} from 'typeorm';
import type {PermissionCell, PermissionCompiledSourceRow, PermissionPair, PermissionResourceReference, PermissionCellParent, PermissionHeaderTarget, PermissionStoredDecision} from '../../src/types/server/PermissionTypes';

import type {EntityType} from '../../src/types/shared/UtilityTypes';
import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import * as activityController from '../../src/backend/controller/activityController';
import * as driversController from '../../src/backend/controller/lists/drivers';
import * as eventController from '../../src/backend/controller/event/event';
import * as packingController from '../../src/backend/controller/lists/packing';
import * as surveyController from '../../src/backend/controller/surveyController';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {getMigrationColumnStorage} from '../../src/backend/modules/database/utils/migrations/columns';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import {Survey} from '../../src/backend/modules/database/entities/surveys/Survey';
import {EntityPermissions} from '../fixtures/permissions/predecessorEntities';
import {
    PermissionPersonalPolicy,
} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {
    PermissionAudiencePolicy,
} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../../src/backend/modules/database/entities/permissions/PermissionGroupMember';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {PermissionLink} from '../../src/backend/modules/database/entities/permissions/PermissionLink';
import {PermissionLinkPair} from '../../src/backend/modules/database/entities/permissions/PermissionLinkPair';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {Session} from '../../src/backend/modules/database/entities/session/Session';
import * as admin from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import * as lifecycle from '../../src/backend/modules/database/services/EntityLifecycleService';
import * as storage from '../../src/backend/modules/database/services/permissions/PermissionStorageService';
import {PermissionStorageScopeError} from '../../src/backend/modules/database/errors';
import {readCompiledPermissionSources} from '../../src/backend/modules/database/services/permissions/PermissionSourceService';
import * as policies from '../../src/backend/modules/permissions/management/policies';
import {compilePermissionPolicy, PERMISSION_WORD_COUNT} from '../../src/backend/modules/permissions/evaluation/compilation';
import {readPermissionListSettings} from '../../src/backend/modules/lists/metadata';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import * as driverService from '../../src/backend/modules/database/services/lists/DriverService';
import {getListSnapshotRoot} from '../../src/backend/modules/database/services/lists/ListService';
import {lockEvent} from '../../src/backend/modules/database/services/event/EventService';
import * as activityService from '../../src/backend/modules/database/services/activity/ActivityService';
import * as packingService from '../../src/backend/modules/database/services/lists/PackingService';
import * as surveyService from '../../src/backend/modules/database/services/SurveyService';
import * as userService from '../../src/backend/modules/database/services/UserService';
import {applyPreparedPermissionAssociation, changePermissionAssociation, permissionConnectionUses, readPermissionAssociation,
    withPreparedPermissionAssociation} from '../../src/backend/modules/event/linkage';
import {setOwnedSurveyArchive} from '../../src/backend/modules/archive/lifecycle';
import {
    migrateProfile,
    deactivateProfile,
    updateProfile
} from '../../src/backend/modules/identity/profiles/lifecycle';
import {cleanupOrphanPermissionState, runPermissionCleanup} from '../../src/backend/modules/permissions/management/cleanup';
import {generateUniqueToken} from '../../src/backend/modules/lib/identity/generation';
import {PERM} from '../../src/backend/modules/lib/permissions';
import {persistIntegrationPermissionSession, persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';
import {withPermissionIdentityTextStorage, migratePermissionIdentityFixture, expectPermissionIdentityMigrationRefusal} from '../support/permissionIdentityStorage';
import {replayFixtureImplicitResourceType, snapshotMigrationDatabase} from '../support/migrationSnapshot';
import {createPredecessorPermissionTables, dropPredecessorPermissionTables,
    openPredecessorPermissionDataSource} from '../support/predecessorPermissionDatabase';
import {
    isProfileReferenceDiscoveryQuery, isSharedLockQuery, observeQuery, pauseAfterQuery, requireQueryAttempt,
} from '../support/queryScheduling';

const reading: PermissionPair = {capability: 'resource.read', responsibility: 'use'};
const description: PermissionPair = {capability: 'description.read', responsibility: 'use'};
const allowRead = {...reading, value: 'allow'} satisfies PermissionStoredDecision;
let predecessor: DataSource;

/** Read the actual policy row; a removed parent has no surviving canonical cells. */
async function policyCells(kind: PermissionCellParent['kind'], id: number | string | undefined, manager = AppDataSource.manager) {
    if (id === undefined) throw new Error('The physical fixture requires an exact policy ID');
    const entity = kind === 'personal' ? PermissionPersonalPolicy : kind === 'audience' ? PermissionAudiencePolicy : PermissionGroup;
    const row = await manager.getRepository<PermissionPersonalPolicy | PermissionAudiencePolicy | PermissionGroup>(entity)
        .findOneBy({id: id as never});
    return row?.policyData?.canonical ? storage.permissionCanonicalDocument(row.policyData.canonical).cells : [];
}

/** Deliberate physical fixtures write real canonical/compiled columns on the selected parent. */
async function setPolicyCells(kind: PermissionCellParent['kind'], id: number | string, cells: readonly PermissionStoredDecision[]) {
    const entity = kind === 'personal' ? PermissionPersonalPolicy : kind === 'audience' ? PermissionAudiencePolicy : PermissionGroup;
    const repository = AppDataSource.getRepository<PermissionPersonalPolicy | PermissionAudiencePolicy | PermissionGroup>(entity);
    const row = await repository.findOneByOrFail({id: id as never});
    const type = ['activity', 'drivers', 'event', 'packing', 'survey'].includes(row.resourceType) ? row.resourceType : 'survey';
    await repository.update(id as never, {policyData: inlinePolicyData(type, cells)});
}

/** Create real application roots, including a noninitial host, without inventing its business recipe. */
async function createResource(type: EntityType = 'packing', suppliedOwner?: Profile, eventId?: string, id: string = randomUUID()) {
    const owner = suppliedOwner ?? await persistIntegrationProfile();
    const values = {id, title: 'Permission persistence fixture', owner: {id: owner.id},
        startDate: '2027-06-01', endDate: '2027-06-03', ...(eventId ? {event: {id: eventId}} : {})};
    const root = await lifecycle.getRootRepository(AppDataSource.manager, type).save(values);
    return {owner, root, resource: {resourceType: type, resourceId: root.id} satisfies PermissionResourceReference};
}

/** Exercise the actual admitted feature command, keeping raw entity deletion a mechanical DBAL operation. */
async function deleteManagedResource(resource: PermissionResourceReference, owner: Profile, actorProfileId = owner.id): Promise<void> {
    const actor = {profile: {...owner, id: actorProfileId}, auth: {user: owner.user!}};
    switch (resource.resourceType) {
        case 'event': await eventController.removePreparedEvent(resource.resourceId,
            captureApiSessionAdmission(await persistIntegrationPermissionSession(actor.profile))); break;
        case 'activity': await activityController.removePermissionActivityPlan(resource.resourceId,
            captureApiSessionAdmission(await persistIntegrationPermissionSession(actor.profile))); break;
        case 'packing': await packingController.deletePackingList(resource.resourceId, actor); break;
        case 'drivers': await driversController.deleteDriversList(resource.resourceId, actor); break;
        case 'survey': await surveyController.deleteSurvey(resource.resourceId, actor); break;
    }
}

/** Enter through the actual admitted permission-write owner before Profile/FK/resource locks. */
function locked<T>(resource: PermissionResourceReference, action: TestValueCallback<EntityManager, Promise<T>>,
    profileIds: readonly string[] = [], options?: Parameters<typeof admin.withLockedPermissionWrite>[3]) {
    return admin.withLockedPermissionWrite(resource, profileIds, async (manager, context) => {
        expect(context.root).not.toBeNull();
        return action(manager);
    }, options);
}

/** Find a personal identity through its real inherited relation rather than a RelationId pseudo-column. */
function personalPolicy(resource: PermissionResourceReference, profileId: string) {
    return AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail({...resource, profile: {id: profileId}});
}

/** Populate every ordinary source family through the actual policy feature and DBAL on the root transaction. */
async function seedSources(resource: PermissionResourceReference, profileId: string) {
    return locked(resource, async manager => {
        await policies.ensurePermissionPolicy(manager, resource, {kind: 'personal', profileId}, 42);
        await policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId}, [allowRead]);
        await policies.ensurePermissionPolicy(manager, resource, {kind: 'audience', audience: 'profile'});
        await policies.writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'profile'}, [{...reading, value: 'deny'}]);
        const group = await policies.createPermissionGroup(manager, resource, 'Resource helpers');
        await storage.replacePermissionGroupMembers(manager, resource, group.id, [profileId]);
        await policies.writePermissionGroupDecisions(manager, resource, group.id, [allowRead]);
        const link = await storage.createPermissionLink(manager, {resource, issuerProfileId: profileId, pairs: [reading]});
        return {group, link};
    }, [profileId]);
}

/** One canonical marker proves an adapter's exact cleanup binding without repeating every shared source family. */
async function seedCleanupMarker(resource: PermissionResourceReference) {
    await locked(resource, manager => policies.writePermissionDecisions(manager, resource,
        {kind: 'audience', audience: 'profile'}, [allowRead]));
    return AppDataSource.getRepository(PermissionAudiencePolicy).findOneByOrFail({...resource, audience: 'profile'});
}

/** Assert all normalized families, while FK children are checked by their original aggregate IDs. */
async function expectSourcesRemoved(resource: PermissionResourceReference, groupId: string, linkId: string) {
    expect(await AppDataSource.getRepository(PermissionPersonalPolicy).countBy(resource)).toBe(0);
    expect(await AppDataSource.getRepository(PermissionAudiencePolicy).countBy(resource)).toBe(0);
    expect(await AppDataSource.getRepository(PermissionGroup).countBy(resource)).toBe(0);
    expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(resource)).toBe(0);
    expect(await AppDataSource.getRepository(PermissionLink).countBy(resource)).toBe(0);
    expect(await AppDataSource.getRepository(PermissionGroupMember).countBy({groupId})).toBe(0);
    expect((await policyCells('group', groupId)).length).toBe(0);
    expect(await AppDataSource.getRepository(PermissionLinkPair).countBy({linkId})).toBe(0);
}

/** Model retained physical evidence which ordinary admitted writers correctly refuse to create. */
async function seedPhysicalPermissionEvidence(resource: TestResourceReferenceRow, issuerProfileId: string) {
    const reference = {...resource, resourceType: resource.resourceType as EntityType};

    // Separate owners with the same physical reference expose destructive scope
    // expansion as well as discovery collapse; fixed selections must survive too.
    const group = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('survey'), ...reference, name: `Physical evidence ${randomUUID()}`});
    const link = await AppDataSource.getRepository(PermissionLink).save({id: generateUniqueId(), ...reference, token: generateUniqueToken(), issuerProfileId,
        remainingUses: 1, expiresAt: null, revoked: false});
    await AppDataSource.getRepository(PermissionLinkPair).insert({linkId: link.id, ...reading});
    return {group, link};
}

/** Drain prior fixture work and reject a leaked physical encoding before another canonical storage case runs. */
async function verifyPermissionStorageBaseline(): Promise<void> {
    await drainIntegrationDatabaseFixtures();
    const runner = AppDataSource.createQueryRunner();
    try {
        await runner.connect();
        expect(await getMigrationColumnStorage(runner, 'permission_groups', 'resource_id'))
            .toMatchObject({columnType: 'varchar(36)', characterSet: 'ascii', collation: 'ascii_general_ci'});
    } finally {await runner.release();}
}

/**
 * Restore one fixture-owned resource column from its exact native SHOW CREATE clause in the pre-change snapshot.
 * A resource-type caller may supply the separately checked MySQL default-inheriting replay definition.
 * UUID columns retain their exact captured ASCII/native clause; no snapshot evidence is normalized.
 */
async function restorePermissionGroupResourceColumn(runner: QueryRunner,
    before: Awaited<ReturnType<typeof snapshotMigrationDatabase>>, columnName: TestPermissionResourceColumn,
    replayDefinition?: string): Promise<void> {
    const definition = columnName === 'resource_type' && replayDefinition !== undefined ? replayDefinition
        : before.find(table => table.name === 'permission_groups')?.definition;
    const identifier = runner.dataSource.driver.escape(columnName);
    const clauses = definition?.split('\n').map(line => line.trim()).filter(line => line.startsWith(`${identifier} `));
    if (clauses?.length !== 1) throw new Error('Expected one captured native permission resource column');

    // The held fixture supplies the native clause or its separately checked default-inheriting replay.
    // Never reconstruct character attributes, defaults or nullability from cached ORM columns.
    await runner.query(`ALTER TABLE \`permission_groups\` MODIFY ${clauses[0]!.replace(/,$/u, '')}`);
}

/**
 * Inspect canonical persistence, reference/transaction scope, read snapshots and lifecycle cleanup through actual
 * production owners.
 */
describe('canonical permission persistence', () => {

    /**
     * Initialize the guarded synchronized schema through tracked setup; physical migration equivalence remains a
     * separate rehearsal.
     */
    beforeAll(async function preparePermissionStorage() {

        // Runtime cases use the synchronized application schema. Open read/write metadata for the
        // predecessor sentinels separately and prepare their tables only within the cases using them.
        await withIntegrationDatabaseFixture(async function openPermissionStorageFixture() {
            await initializeIntegrationDatabase();
            predecessor = await openPredecessorPermissionDataSource();
        })();
    }, 60_000); // Guarded full-schema DDL took 34s on the measured MySQL fixture; case budgets stay unchanged.
    beforeEach(verifyPermissionStorageBaseline);
    afterEach(verifyPermissionStorageBaseline);

    /** Drain tracked operations before closing this file’s database owner. */
    afterAll(async () => {
        await drainIntegrationDatabaseFixtures();
        try { if (predecessor?.isInitialized) await predecessor.destroy(); }
        finally { await closeIntegrationDatabase(); }
    });

    /**
     * Discover independent orphan source families over bounded pages, remove their actual FK children and retain an
     * archived live root’s sources.
     */
    it('discovers every independent source family across root types in one bounded orphan sweep', withIntegrationDatabaseFixture(async () => {
        const live = await createResource('survey');
        const liveSources = await seedSources(live.resource, live.owner.id);
        await setOwnedSurveyArchive(live.root.id, true, {profile: live.owner, auth: {user: live.owner.user!}});
        expect((await AppDataSource.getRepository(Survey).findOneByOrFail({id: live.root.id})).archivedAt).not.toBeNull();

        // One complete graph owns common parent/FK-child deletion. The five
        // additional references are deliberately disjoint: another family's
        // inventory cannot accidentally discover their absent roots for them.
        const complete: PermissionResourceReference = {resourceType: 'packing', resourceId: randomUUID()};
        const personal = await AppDataSource.getRepository(PermissionPersonalPolicy).save({policyData: inlinePolicyData('survey'), ...complete, profile: {id: live.owner.id}});
        const audience = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('survey'), ...complete, audience: 'profile'});
        await setPolicyCells('personal', personal.id, [allowRead]);
        await setPolicyCells('audience', audience.id, [{...reading, value: 'deny'}]);
        const group = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('survey'), ...complete, name: 'Complete orphan graph'});
        await AppDataSource.getRepository(PermissionGroupMember).insert({groupId: group.id, profileId: live.owner.id});
        await setPolicyCells('group', group.id, [allowRead]);
        await AppDataSource.getRepository(PermissionAcceptance).insert({...complete, ...reading});
        const link = await AppDataSource.getRepository(PermissionLink).save({id: generateUniqueId(), ...complete, token: generateUniqueToken(), issuerProfileId: live.owner.id,
            remainingUses: 1, expiresAt: null, revoked: false});
        await AppDataSource.getRepository(PermissionLinkPair).insert({linkId: link.id, ...reading});
        const singleOwners = [];
        for (const [family, resourceType] of [
            ['personal', 'event'], ['audience', 'activity'], ['group', 'packing'],
            ['acceptance', 'drivers'], ['link', 'survey'],
        ] as const) {
            const resource: PermissionResourceReference = {resourceType, resourceId: randomUUID()};
            let policyId: number | undefined;
            let groupId: string | undefined;
            let linkId: string | undefined;
            switch (family) {
                case 'personal': {
                    const header = await AppDataSource.getRepository(PermissionPersonalPolicy).save({policyData: inlinePolicyData('survey'), ...resource, profile: {id: live.owner.id}});
                    policyId = header.id;
                    await setPolicyCells('personal', policyId, [allowRead]);
                    break;
                }
                case 'audience': {
                    const header = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('survey'), ...resource, audience: 'profile'});
                    policyId = header.id;
                    await setPolicyCells('audience', policyId, [{...reading, value: 'deny'}]);
                    break;
                }
                case 'group': {
                    const header = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('survey'), ...resource, name: 'Group-only orphan'});
                    groupId = header.id;
                    await AppDataSource.getRepository(PermissionGroupMember).insert({groupId, profileId: live.owner.id});
                    await setPolicyCells('group', groupId, [allowRead]);
                    break;
                }
                case 'acceptance': await AppDataSource.getRepository(PermissionAcceptance).insert({...resource, ...reading}); break;
                case 'link': {
                    const header = await AppDataSource.getRepository(PermissionLink).save({id: generateUniqueId(), ...resource, token: generateUniqueToken(), issuerProfileId: live.owner.id,
                        remainingUses: 1, expiresAt: null, revoked: false});
                    linkId = header.id;
                    await AppDataSource.getRepository(PermissionLinkPair).insert({linkId, ...reading});
                    break;
                }
            }
            singleOwners.push({family, resource, policyId, groupId, linkId});
        }
        expect((await cleanupOrphanPermissionState(2)).removedResources).toBe(6);
        await expectSourcesRemoved(complete, group.id, link.id);
        expect(await policyCells('personal', personal.id)).toEqual([]);
        expect(await policyCells('audience', audience.id)).toEqual([]);
        for (const orphan of singleOwners) {
            for (const entity of [PermissionPersonalPolicy, PermissionAudiencePolicy, PermissionGroup, PermissionAcceptance, PermissionLink]) {
                expect(await AppDataSource.getRepository<PermissionResourceReference>(entity).countBy(orphan.resource), orphan.family).toBe(0);
            }
            if (orphan.family === 'personal') expect(await policyCells('personal', orphan.policyId)).toEqual([]);
            if (orphan.family === 'audience') expect(await policyCells('audience', orphan.policyId)).toEqual([]);
            if (orphan.groupId) {
                expect(await AppDataSource.getRepository(PermissionGroupMember).countBy({groupId: orphan.groupId})).toBe(0);
                expect(await policyCells('group', orphan.groupId)).toEqual([]);
            }
            if (orphan.linkId) expect(await AppDataSource.getRepository(PermissionLinkPair).countBy({linkId: orphan.linkId})).toBe(0);
        }
        expect(await runPermissionCleanup()).toBe(0);
        expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: liveSources.group.id})).not.toBeNull();
        expect(await AppDataSource.getRepository(PermissionLink).findOneBy({id: liveSources.link.id})).not.toBeNull();
        expect(await personalPolicy(live.resource, live.owner.id)).toBeDefined();
    }));

    /**
     * Preserve malformed/future byte-distinct references while one-row cursors still progress through later
     * canonical orphan state.
     */
    it('preserves every distinct malformed reference while deleting later canonical orphan pages', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const runner = AppDataSource.createQueryRunner();
        try {
            await runner.connect();

            // Non-ASCII UUID evidence cannot enter canonical ASCII storage. Prove the native rejection leaves
            // every permission row and physical definition unchanged before exercising representable bad references.
            const before = await snapshotMigrationDatabase(runner, table => table.startsWith('permission_'));
            await expect(AppDataSource.getRepository(PermissionGroup).insert({id: generateUniqueId(),
                policyData: inlinePolicyData('survey'), resourceType: 'packing',
                resourceId: `á${randomUUID().slice(1)}`, name: 'Unrepresentable UUID evidence'}))
                .rejects.toBeInstanceOf(QueryFailedError);
            expect(await snapshotMigrationDatabase(runner, table => table.startsWith('permission_'))).toEqual(before);
        } finally {await runner.release();}
        const fixtures = [];
        for (const variant of ['accented-kind', 'uppercase-kind', 'trailing-kind', 'non-hex-id', 'future-kind', 'short-id'] as const) {
            const resource: PermissionResourceReference = {resourceType: 'packing', resourceId: 'a' + randomUUID().slice(1)};
            const kinds = {'accented-kind': 'pácking', 'uppercase-kind': 'PACKING', 'trailing-kind': 'packing ',
                'non-hex-id': 'packing', 'future-kind': 'future-extension', 'short-id': 'packing'};
            const retained = await seedPhysicalPermissionEvidence({resourceType: kinds[variant],
                resourceId: variant === 'non-hex-id' ? 'g' + resource.resourceId.slice(1)
                    : variant === 'short-id' ? 'preserved-legacy-source' : resource.resourceId}, owner.id);
            const canonical = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('survey'), ...resource, name: 'Canonical progress after ' + variant});
            fixtures.push({variant, retained, canonical});
        }
        try {

            // Page one crosses every byte-distinct tuple. The canonical sentinels
            // prove progress instead of only observing that invalid rows survived.
            const result = await cleanupOrphanPermissionState(1);
            expect(result.removedResources).toBe(6);
            expect(result.preservedReferences).toBe(12);
            for (const {variant, retained, canonical} of fixtures) {
                expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: canonical.id}), variant).toBeNull();
                expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: retained.group.id}), variant).not.toBeNull();
                expect(await AppDataSource.getRepository(PermissionLink).findOneBy({id: retained.link.id}), variant).not.toBeNull();
                expect(await AppDataSource.getRepository(PermissionLinkPair).countBy({linkId: retained.link.id}), variant).toBe(1);
            }
        } finally {
            for (const {retained, canonical} of fixtures) {
                await AppDataSource.getRepository(PermissionGroup).delete(canonical.id);
                await AppDataSource.getRepository(PermissionGroup).delete(retained.group.id);
                await AppDataSource.getRepository(PermissionLink).delete(retained.link.id);
            }
        }
    }), 10_000);

    /**
     * Hold the real missing-root fence, queue a same-ID creator and verify cleanup/creation plus later managed
     * deletion remain correctly scoped.
     */
    it('protects a same-ID creator against an orphan sweep holding the real missing-root gap lock', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const resource: PermissionResourceReference = {resourceType: 'drivers', resourceId: randomUUID()};
        const orphan = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('survey'), ...resource, name: 'Prior orphan metadata'});
        const held = pauseAfterQuery((query, parameters) => query.includes('FROM `drivers_lists`')
            && query.includes('FOR UPDATE') && Boolean(parameters?.includes(resource.resourceId)));
        const sweep = cleanupOrphanPermissionState(2);
        let creating: Promise<string> | undefined;
        let attempt: ReturnType<typeof observeQuery> | undefined;
        try {
            await Promise.race([held.reached, sweep.then(() => { throw new Error('Sweep bypassed the real absent-root lock'); })]);
            attempt = observeQuery((query, parameters) => query.startsWith('INSERT INTO `drivers_lists`')
                && Boolean(parameters?.includes(resource.resourceId)));

            // Creation itself must wait for the worker's absent-PK fence. A
            // normalized Save admits the actual born Root through its own entry;
            // an earlier absent-root callback supplies no later write authority.
            creating = driverService.createDriversList(owner.id, 'Concurrent same-ID creation', '',
                undefined, undefined, resource.resourceId);
            const outcomes = Promise.allSettled([sweep, creating]);
            await requireQueryAttempt(attempt.reached, creating);
            held.release();
            const result = await outcomes;
            expect(result[0]).toMatchObject({status: 'fulfilled'});
            expect(result[1]).toEqual({status: 'fulfilled', value: resource.resourceId});
            expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: orphan.id})).toBeNull();
            await locked(resource, manager => policies.writePermissionDecisions(manager, resource,
                {kind: 'personal', profileId: owner.id}, [allowRead]), [owner.id]);
            expect(await personalPolicy(resource, owner.id)).toBeDefined();
            expect((await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4))[0]?.personal
                .find(policy => policy.target.kind === 'personal' && policy.target.profileId === owner.id)?.decisions).toEqual([allowRead]);

            // A later managed deletion and sweep may overlap, but both must remain idempotent.
            await Promise.all([deleteManagedResource(resource, owner), runPermissionCleanup()]);
            expect(await AppDataSource.getRepository(PermissionPersonalPolicy).countBy(resource)).toBe(0);
            expect(await lifecycle.getRootRepository(AppDataSource.manager, 'drivers').findOneBy({id: resource.resourceId})).toBeNull();
        } finally {
            held.release();
            await Promise.allSettled([sweep, ...(creating ? [creating] : [])]);
            attempt?.stop();
            held.stop();
        }
    }));

    /**
     * Vary actual reference charset/storage and require unchanged, exact-once historical byte-cursor visits.
     * Explicitly reconstruct canonical UUID storage before destructive cleanup, retaining native accent refusal,
     * malformed ASCII/future-kind survival and exact final fixture restoration without replaying a migration here.
     */
    it('uses returned byte cursors through both physical columns and charsets without repeating pages', withIntegrationDatabaseFixture(async () => {
        const live = await createResource('survey');
        await seedSources(live.resource, live.owner.id);
        const runner = AppDataSource.createQueryRunner();
        try {
            await runner.connect();
            for (const [columnName, charset, collation] of [
                ['resource_type', 'latin1', 'latin1_swedish_ci'], ['resource_id', 'latin1', 'latin1_swedish_ci'],
                ['resource_type', 'ucs2', 'ucs2_general_ci'], ['resource_id', 'ucs2', 'ucs2_general_ci'],
            ] as const) {
                const table = (await runner.getTable('permission_groups'))!;
                const before = await snapshotMigrationDatabase(runner, name => name.startsWith('permission_'));
                const physical = (await getMigrationColumnStorage(runner, 'permission_groups', columnName))!;
                let replayDefinition: string | undefined;
                if (columnName === 'resource_type') {
                    const defaults = await runner.query(`SELECT c.CHARACTER_SET_NAME AS characterSet, t.TABLE_COLLATION AS collation
                        FROM information_schema.TABLES t JOIN information_schema.COLLATIONS c ON c.COLLATION_NAME = t.TABLE_COLLATION
                        WHERE t.TABLE_SCHEMA = DATABASE() AND BINARY t.TABLE_NAME = BINARY ?`, ['permission_groups']) as Array<Pick<IdColumnMetadata, 'characterSet' | 'collation'>>;
                    expect(defaults).toHaveLength(1);
                    replayDefinition = replayFixtureImplicitResourceType(before.find(item => item.name === 'permission_groups')!.definition,
                        physical, defaults[0]!, runner.dataSource.options.type);
                }
                const original = table.findColumnByName(columnName)!.clone();
                original.charset = physical.characterSet ?? undefined;
                original.collation = physical.collation ?? undefined;
                const encoded = original.clone();
                encoded.charset = charset;
                encoded.collation = collation;
                const resourceId = randomUUID();
                const groups: string[] = [];
                const references = columnName === 'resource_type'
                    ? ['packing', 'pácking', 'q-future'].map(resourceType => ({resourceType: resourceType as EntityType, resourceId}))
                    : ['a', 'á', 'ÿ'].map(prefix => ({resourceType: 'packing' as const, resourceId: `${prefix}${resourceId.slice(1)}`}));
                const expected = new Set(references.map(reference => `${reference.resourceType}:${reference.resourceId}`));
                let changed = false;
                try {
                    await runner.changeColumn(table, original, encoded);
                    changed = true;
                    expect(await getMigrationColumnStorage(runner, 'permission_groups', columnName)).toMatchObject({characterSet: charset, collation});
                    for (const reference of references) {
                        const group = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('survey'), ...reference, name: 'Physical charset cursor evidence'});
                        groups.push(group.id);
                    }
                    const historical = await snapshotMigrationDatabase(runner, name => name.startsWith('permission_'));
                    const seen = new Set<string>();
                    await storage.visitPermissionResourceReferences(async reference => {
                        const key = `${reference.resourceType}:${reference.resourceId}`;
                        if (!expected.has(key)) return;

                        // Stop a regression immediately instead of leaving an unbounded
                        // background scan running after the test runner's timeout.
                        if (seen.has(key)) throw new Error('Cleanup cursor repeated a physical reference');
                        seen.add(key);
                        expect(Object.keys(reference).sort()).toEqual(['resourceId', 'resourceType']);
                    }, 1);
                    expect([...seen].sort()).toEqual([...expected].sort());
                    expect(await snapshotMigrationDatabase(runner, name => name.startsWith('permission_'))).toEqual(historical);
                    if (columnName === 'resource_id') {

                        // Historical accent aliases remain unchanged through the read-only cursor witness above.
                        // Only this disposable fixture replaces its two known malformed values with distinct ASCII
                        // evidence, retaining row identity, policy and audit facts before restoring the captured target.
                        for (const [index, prefix] of ['g', 'z'].entries()) {
                            await runner.query('UPDATE `permission_groups` SET resource_id = ?, updated_at = updated_at WHERE id = ?',
                                [`${prefix}${resourceId.slice(1)}`, groups[index + 1]!]);
                        }
                        await restorePermissionGroupResourceColumn(runner, before, columnName);
                        expect(await getMigrationColumnStorage(runner, 'permission_groups', columnName)).toEqual(physical);
                        expect(physical).toMatchObject({columnType: 'varchar(36)', characterSet: 'ascii', collation: 'ascii_general_ci'});

                        // Canonical storage must reject both former accent spellings without replacing any evidence.
                        // Migration conversion/refusal has its own real fixtures; this case owns cursor and cleanup scope.
                        const canonical = await snapshotMigrationDatabase(runner, name => name.startsWith('permission_'));
                        for (const [index, reference] of references.slice(1).entries()) {
                            await expect(AppDataSource.getRepository(PermissionGroup).update(groups[index + 1]!,
                                {resourceId: reference.resourceId})).rejects.toBeInstanceOf(QueryFailedError);
                            expect(await snapshotMigrationDatabase(runner, name => name.startsWith('permission_'))).toEqual(canonical);
                        }
                    }
                    const swept = await cleanupOrphanPermissionState(1);
                    expect(swept.preservedReferences).toBeGreaterThanOrEqual(2);
                    expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: groups[0]!})).toBeNull();
                    for (const id of groups.slice(1)) expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id})).not.toBeNull();
                } finally {
                    try {
                        if (groups.length) await AppDataSource.getRepository(PermissionGroup).delete(groups);
                    } finally {
                        if (changed) {

                            // Restore exact native spelling, preserving MySQL's captured implicit-default character attributes.
                            await restorePermissionGroupResourceColumn(runner, before, columnName, replayDefinition);
                            const restored = await getMigrationColumnStorage(runner, 'permission_groups', columnName);
                            expect(restored).toEqual(physical);
                            if (columnName === 'resource_id') {
                                expect(restored).toMatchObject({characterSet: 'ascii', collation: 'ascii_general_ci'});
                            }
                            expect(await snapshotMigrationDatabase(runner, name => name.startsWith('permission_'))).toEqual(before);
                        }
                    }
                }
            }
        } finally {await runner.release();}
    }), 25_000);

    /**
     * Keep numeric policy namespaces separate, remove only submitted inherit cells and retain an empty personal
     * header’s creator/audit identity.
     */
    it('preserves separate numeric policy namespaces, creator attribution and empty personal headers', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await createResource();
        const originalTime = new Date('2020-01-01T00:00:00.000Z');
        const personal = await AppDataSource.getRepository(PermissionPersonalPolicy).save({policyData: inlinePolicyData('survey'), id: 7001,
            ...resource, profile: {id: owner.id}, createdBy: 42, track: {createdAt: originalTime, updatedAt: originalTime}});
        const audience = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('survey'), id: 7001,
            ...resource, audience: 'profile'});
        const target: PermissionHeaderTarget = {kind: 'personal', profileId: owner.id};
        await locked(resource, async manager => {
            expect(await policies.ensurePermissionPolicy(manager, resource, target)).toEqual({kind: 'personal', id: personal.id});
            await policies.writePermissionDecisions(manager, resource, target, [allowRead,
                {...reading, responsibility: 'share', value: 'deny'}, {...description, value: 'allow'}]);
            await policies.writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'profile'}, [{...reading, value: 'deny'}]);
            await policies.writePermissionDecisions(manager, resource, target, [{...reading, value: 'inherit'}]);
        }, [owner.id]);
        expect(await policyCells('personal', personal.id))
            .toEqual(expect.arrayContaining([expect.objectContaining({responsibility: 'share', value: 'deny'}),
                expect.objectContaining({capability: 'description.read', value: 'allow'})]));
        expect((await policyCells('personal', personal.id)).length).toBe(2);
        for (const cell of await policyCells('personal', personal.id)) {
            expect(Object.keys(cell).sort()).toEqual(['capability', 'responsibility', 'value']);
        }
        expect((await policyCells('audience', audience.id))[0])
            .toMatchObject({value: 'deny'});
        await locked(resource, manager => policies.writePermissionDecisions(manager, resource, target, [
            {...reading, responsibility: 'share', value: 'inherit'}, {...description, value: 'inherit'}]), [owner.id]);
        expect((await policyCells('personal', personal.id)).length).toBe(0);
        const emptyPersonal = await personalPolicy(resource, owner.id);
        expect(emptyPersonal).toMatchObject({id: personal.id, createdBy: 42, track: {createdAt: originalTime}});
        expect(emptyPersonal.track.updatedAt.getTime()).toBeGreaterThan(originalTime.getTime());
        await locked(resource, manager => admin.removePermissionPolicy(manager, resource, {kind: 'audience', audience: 'profile'}));
        expect(await personalPolicy(resource, owner.id)).toMatchObject({id: personal.id});
        expect((await policyCells('audience', audience.id)).length).toBe(0);
    }));

    /**
     * Refuse missing/wrong subjects, absent roots and unowned transaction use without broadening the persisted
     * source scope.
     */
    it('rejects missing/wrong subjects and missing roots instead of broadening storage predicates', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await createResource();
        await seedSources(resource, owner.id);
        const before = await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4);
        for (const target of [{kind: 'personal'}, {kind: 'audience'}, {kind: 'group', groupId: randomUUID()},
            {kind: 'personal', profileId: ''}, {kind: 'audience', audience: 'unknown'}]) {
            await expect(locked(resource, manager => policies.ensurePermissionPolicy(manager, resource, target as PermissionHeaderTarget)))
                .rejects.toThrow();
            await expect(locked(resource, manager => admin.removePermissionPolicy(manager, resource, target as PermissionHeaderTarget)))
                .rejects.toThrow();
        }
        await expect(AppDataSource.transaction(manager => policies.ensurePermissionPolicy(manager,
            {...resource, resourceId: randomUUID()}, {kind: 'personal', profileId: owner.id}))).rejects.toThrow();
        await expect(policies.ensurePermissionPolicy(AppDataSource.manager, resource, {kind: 'personal', profileId: owner.id}))
            .rejects.toThrow('transaction');
        expect(await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4)).toEqual(before);
    }));

    /**
     * Attempt SQL null writes at each required policy position and compare exact saved fields/audit values and
     * authority afterward.
     */
    it('rejects NULL in all thirteen required policy positions without changing stored authority', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await createResource();
        const {group} = await seedSources(resource, owner.id);
        const personal = await personalPolicy(resource, owner.id);
        const audience = await AppDataSource.getRepository(PermissionAudiencePolicy).findOneByOrFail({...resource, audience: 'profile'});
        const fields = ['policy_json', 'policy_layout', 'policy_allow', 'policy_deny'];
        const targets = [
            {table: 'permission_personal_policies', id: personal.id, fields: [...fields, 'profile_id']},
            {table: 'permission_audience_policies', id: audience.id, fields},
            {table: 'permission_groups', id: group.id, fields},
        ];
        const beforeAccess = await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4);
        for (const target of targets) {
            const select = `SELECT *, CAST(created_at AS CHAR) AS exactCreatedAt, CAST(updated_at AS CHAR) AS exactUpdatedAt
                FROM \`${target.table}\` WHERE id = ?`;
            const before = await AppDataSource.query(select, [target.id]);
            for (const field of target.fields) {
                await expect(AppDataSource.query(`UPDATE \`${target.table}\` SET \`${field}\` = ? WHERE id = ?`, [null, target.id]))
                    .rejects.toBeInstanceOf(QueryFailedError);
                expect(await AppDataSource.query(select, [target.id])).toEqual(before);
            }
        }
        expect(await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4)).toEqual(beforeAccess);
    }), 30_000);

    /**
     * Exercise real subject uniqueness/FKs and reject duplicate/invalid canonical decisions without replacing
     * retained valid cells.
     */
    it('keeps SQL subject uniqueness and rejects duplicate or invalid canonical cells before persistence', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await createResource();
        const personal = await AppDataSource.getRepository(PermissionPersonalPolicy).save({policyData: inlinePolicyData('survey'),
            ...resource, profile: {id: owner.id}});
        await expect(AppDataSource.getRepository(PermissionPersonalPolicy).insert({policyData: inlinePolicyData('survey'),
            ...resource, profile: {id: owner.id}})).rejects.toThrow();
        await expect(AppDataSource.getRepository(PermissionPersonalPolicy).insert({policyData: inlinePolicyData('survey'),
            ...resource, profile: {id: randomUUID()}})).rejects.toThrow();
        const audience = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('survey'),
            ...resource, audience: 'profile'});
        await expect(AppDataSource.getRepository(PermissionAudiencePolicy).insert({policyData: inlinePolicyData('survey'),
            ...resource, audience: 'profile'})).rejects.toThrow();
        const target = {kind: 'personal', profileId: owner.id} as const;
        await locked(resource, manager => policies.writePermissionDecisions(manager, resource, target,
            [allowRead, {...reading, responsibility: 'share', value: 'deny'}]), [owner.id]);
        for (const cells of [[allowRead, {...reading, value: 'deny'}],
            [{...reading, responsibility: 'owner', value: 'allow'}], [{...reading, value: 'unknown'}]]) {
            await expect(locked(resource, manager => policies.writePermissionDecisions(manager, resource, target,
                cells as PermissionCell[]), [owner.id])).rejects.toThrow();
        }
        await setPolicyCells('audience', audience.id, [{...reading, value: 'deny'}]);
        expect((await policyCells('personal', personal.id)).length).toBe(2);
        expect(await policyCells('audience', audience.id)).toEqual([{...reading, value: 'deny'}]);
    }));

    /**
     * Enter independent sparse updates concurrently and require one personal header containing both responsibility
     * cells.
     */
    it('serializes concurrent sparse writes through the existing source owner without losing independent cells', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await createResource();
        const target: PermissionHeaderTarget = {kind: 'personal', profileId: owner.id};
        const handles = await Promise.all(['use', 'share'].map(responsibility => locked(resource, async manager => {
            const header = await policies.ensurePermissionPolicy(manager, resource, target, 42);
            await policies.writePermissionDecisions(manager, resource, target, [{...reading,
                responsibility: responsibility as TestPermissionStorageHandles, value: 'allow'}]);
            return header;
        }, [owner.id])));
        expect(handles[0]).toEqual(handles[1]);
        expect(await AppDataSource.getRepository(PermissionPersonalPolicy).countBy({...resource, profile: {id: owner.id}})).toBe(1);
        expect(await policyCells('personal', handles[0]!.id))
            .toEqual(expect.arrayContaining([expect.objectContaining({responsibility: 'use', value: 'allow'}),
                expect.objectContaining({responsibility: 'share', value: 'allow'})]));
    }));

    /**
     * Update/delete the actual referenced Profile and retain Group/Link definitions and issuer attribution
     * independently of Profile-FK children.
     */
    it('preserves the existing Profile FK update/delete behavior without cascading a creator lifecycle into links', withIntegrationDatabaseFixture(async () => {
        const {resource} = await createResource();
        const subject = await persistIntegrationProfile();
        const {group, link} = await seedSources(resource, subject.id);
        const header = await personalPolicy(resource, subject.id);
        const nextId = randomUUID();
        const runner = AppDataSource.createQueryRunner();
        await runner.connect();
        try {

            // This controlled FK fixture exercises actual SQL actions, rather than inferring
            // them from TypeScript navigation or a successful metadata synchronization.
            await runner.query('UPDATE profiles SET id = ? WHERE id = ?', [nextId, subject.id]);
        } finally {
            await runner.release();
        }
        expect(await AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail({id: header.id}))
            .toMatchObject({profileId: nextId, createdBy: 42});
        expect(await AppDataSource.getRepository(PermissionGroupMember).findOneByOrFail({groupId: group.id}))
            .toMatchObject({profileId: nextId});
        await AppDataSource.getRepository(Profile).delete(nextId);
        expect(await AppDataSource.getRepository(PermissionPersonalPolicy).findOneBy({id: header.id})).toBeNull();
        expect((await policyCells('personal', header.id)).length).toBe(0);
        expect(await AppDataSource.getRepository(PermissionGroupMember).countBy({groupId: group.id})).toBe(0);
        expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: group.id})).not.toBeNull();
        expect(await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: link.id}))
            .toMatchObject({issuerProfileId: subject.id, token: link.token});
        expect(await AppDataSource.getRepository(PermissionLinkPair).findBy({linkId: link.id})).toEqual([expect.objectContaining(reading)]);
    }));

    /**
     * Control the held SQL connection clock and retain unchanged set-member audit values while adding/removing exact
     * members/pairs.
     */
    it('preserves unchanged membership/accepted-pair creation times when replacing sets', withIntegrationDatabaseFixture(async () => {
        const {owner} = await createResource();
        const event = await createResource('event', owner);
        const {resource} = await createResource('packing', owner, event.root.id);
        const added = await persistIntegrationProfile();
        await locked(resource, async manager => {
            const clock = manager.queryRunner!;
            try {
                await clock.query('SET timestamp = 1700000000');
                const group = await policies.createPermissionGroup(manager, resource, 'Tracked group');
                await storage.replacePermissionGroupMembers(manager, resource, group.id, [owner.id]);
                await storage.replacePermissionAcceptedPairs(manager, resource, [reading]);
                const beforeMember = await manager.getRepository(PermissionGroupMember).findOneByOrFail({groupId: group.id, profileId: owner.id});
                const beforePair = await manager.getRepository(PermissionAcceptance).findOneByOrFail({...resource, ...reading});
                await clock.query('SET timestamp = 1700000060');
                await storage.replacePermissionGroupMembers(manager, resource, group.id, [owner.id.toUpperCase(), owner.id, added.id]);
                await storage.replacePermissionAcceptedPairs(manager, resource, [reading, description]);
                expect((await manager.getRepository(PermissionGroupMember).findOneByOrFail({groupId: group.id, profileId: owner.id})).track)
                    .toEqual(beforeMember.track);
                expect((await manager.getRepository(PermissionAcceptance).findOneByOrFail({...resource, ...reading})).track).toEqual(beforePair.track);
                expect((await manager.getRepository(PermissionGroupMember).findOneByOrFail({groupId: group.id, profileId: added.id})).track.createdAt)
                    .toEqual(new Date(1700000060 * 1000));
                await storage.replacePermissionGroupMembers(manager, resource, group.id, [added.id]);
                await storage.replacePermissionAcceptedPairs(manager, resource, [description]);
                expect(await manager.getRepository(PermissionGroupMember).countBy({groupId: group.id})).toBe(1);
                expect(await manager.getRepository(PermissionAcceptance).countBy(resource)).toBe(1);
            } finally {
                await clock.query('SET timestamp = DEFAULT');
            }
        }, [owner.id, added.id]);
    }));

    /**
     * Persist delimiter-colliding future tuples at the mechanical boundary and retain/remove only their exact pair
     * identities.
     */
    it('retains and removes exact accepted tuples even when their former delimiter keys collide', withIntegrationDatabaseFixture(async () => {
        const event = await createResource('event');
        const child = await createResource('packing', event.owner, event.root.id);
        const first: PermissionPair = {capability: 'a:b' as PermissionPair['capability'], responsibility: 'c' as PermissionPair['responsibility']};
        const second: PermissionPair = {capability: 'a' as PermissionPair['capability'], responsibility: 'b:c' as PermissionPair['responsibility']};
        try {

            // These are deliberately future symbolic identities at the mechanical
            // DBAL boundary. The feature separately owns finite catalogue admission.
            await locked(child.resource, manager => storage.replacePermissionAcceptedPairs(manager, child.resource, [first, second]));
            const [both] = await admin.readPermissionAccess([child.resource], PERMISSION_WORD_COUNT * 4);
            expect(both!.acceptedPairs).toEqual(expect.arrayContaining([first, second]));
            expect(both!.acceptedPairs).toHaveLength(2);
            await locked(child.resource, manager => storage.replacePermissionAcceptedPairs(manager, child.resource, [second]));
            expect((await admin.readPermissionAccess([child.resource], PERMISSION_WORD_COUNT * 4))[0]!.acceptedPairs).toEqual([second]);
            await locked(child.resource, manager => storage.replacePermissionAcceptedPairs(manager, child.resource, [first]));
            expect((await admin.readPermissionAccess([child.resource], PERMISSION_WORD_COUNT * 4))[0]!.acceptedPairs).toEqual([first]);
        } finally {
            await locked(child.resource, manager => storage.replacePermissionAcceptedPairs(manager, child.resource, []));
        }
    }));

    /**
     * Compare ORM binary bytes and reconstructed UTF-8 pair identities, then remove only selected transformer-backed
     * primary-key values.
     */
    it('[mysql] round-trips exact UTF-8 acceptance and link identities through actual ORM binary mappings', withIntegrationDatabaseFixture(async () => {
        const event = await createResource('event');
        const child = await createResource('packing', event.owner, event.root.id);
        const identities = [['Future.Key', 'review'], ['future.key', 'review'], ['future.key ', 'review'],
            ['future.key', 'review '], ['\uFEFF第五😀', '第五责任'], ['é', 'é'], ['e\u0301', 'é']] as const;
        const pairs: PermissionPair[] = identities.map(([capability, responsibility]) => ({
            capability: capability as PermissionPair['capability'], responsibility: responsibility as PermissionPair['responsibility'],
        }));
        const link = await locked(child.resource, async manager => {
            await storage.replacePermissionAcceptedPairs(manager, child.resource, pairs);
            return storage.createPermissionLink(manager, {resource: child.resource, issuerProfileId: child.owner.id, pairs});
        });
        try {
            const rows = await AppDataSource.getRepository(PermissionAcceptance).createQueryBuilder('stored')
                .select('stored.capability', 'capability').addSelect('stored.responsibility', 'responsibility')
                .where(child.resource).getRawMany<Pick<PermissionCompiledSourceRow, 'capability' | 'responsibility'>>();
            expect(rows).toHaveLength(pairs.length);
            expect(rows).toEqual(expect.arrayContaining(identities.map(([capability, responsibility]) => ({
                capability: Buffer.from(capability, 'utf8'), responsibility: Buffer.from(responsibility, 'utf8'),
            }))));
            const [access] = await admin.readPermissionAccess([child.resource], PERMISSION_WORD_COUNT * 4);
            expect(access!.acceptedPairs).toHaveLength(pairs.length);
            expect(access!.acceptedPairs).toEqual(expect.arrayContaining(pairs));
            const stored = (await storage.readPermissionLinks(child.resource)).find(value => value.id === link.id)!;
            expect(stored.pairs).toHaveLength(pairs.length);
            expect(stored.pairs).toEqual(expect.arrayContaining(pairs));

            // Transformer-backed WHERE parameters remove only their actual binary primary-key values.
            await locked(child.resource, manager => storage.replacePermissionAcceptedPairs(manager, child.resource, [pairs[0]!, pairs[3]!]));
            expect((await admin.readPermissionAccess([child.resource], PERMISSION_WORD_COUNT * 4))[0]!.acceptedPairs)
                .toEqual(expect.arrayContaining([pairs[0], pairs[3]]));
            expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(child.resource)).toBe(2);
        } finally {
            await locked(child.resource, async manager => {
                await storage.replacePermissionAcceptedPairs(manager, child.resource, []);
                await manager.getRepository(PermissionLink).delete({id: link.id});
            });
        }
    }));

    /** Refuse cross-root Group/Link IDs and absent membership Profiles before replacing any current set. */
    it('rejects cross-root group/link operations and missing membership references before replacement', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await createResource();
        const other = await createResource('packing', owner);
        const {group, link} = await seedSources(resource, owner.id);
        await expect(locked(other.resource, manager => storage.deletePermissionGroup(manager, other.resource, group.id))).rejects.toThrow();
        await expect(locked(other.resource, manager => storage.updatePermissionLinkMetadata(manager, other.resource, link.id, {remainingUses: 99})))
            .rejects.toThrow();
        const missingProfile = randomUUID();
        await expect(locked(resource, manager => storage.replacePermissionGroupMembers(manager, resource, group.id, [missingProfile]), [owner.id, missingProfile]))
            .rejects.toThrow();
        expect(await AppDataSource.getRepository(PermissionGroupMember).findBy({groupId: group.id}))
            .toEqual([expect.objectContaining({profileId: owner.id})]);
        expect(await storage.readPermissionLinkToken(other.resource, link.id)).toBeNull();
        expect(await storage.readPermissionLinkToken(resource, link.id)).toBe(link.token);
    }));

    /**
     * Seed historical text storage, prove unchanged refusal for malformed/colliding parents and children,
     * then convert valid evidence once before exercising canonical Group/Link reads and guarded writes.
     * Restore exact storage and all retained evidence after removing this fixture's records.
     */
    const exerciseGroupAndLinkUuidStorage = withIntegrationDatabaseFixture(async function preservesPermissionUuidStorage(
        collation: TestPermissionSourceProjectionCollation): Promise<void> {

        // One physical fixture serves all admission, read/write and adverse cases for this encoding.
        // Existing suite preparation and the fixture's exact restoration replace per-assertion schema resets.

        /**
         * Preserve historical refusal evidence, then exercise the real migrated rows through ordinary UUID predicates.
         * Retire only this fixture's managed root before exact restoration.
         */
        await withPermissionIdentityTextStorage(async function exerciseUuidStorage(runner) {
            const {owner, resource} = await createResource();
            const {group, link} = await seedSources(resource, owner.id);
            let groupId = `ABCDEF${group.id.slice(6).toUpperCase()}`;
            let linkId = `ABCDEF${link.id.slice(6).toUpperCase()}`;
            try {

                // ORM PK writes expose a legitimate retained uppercase spelling; real FK cascades
                // govern the direct memberships/pairs without rewriting any unrelated fixture row.
                await AppDataSource.getRepository(PermissionGroup).update(group.id, {id: groupId});
                await AppDataSource.getRepository(PermissionLink).update(link.id, {id: linkId});

                // Historical malformed references and competing owners must refuse conversion unchanged.
                if (collation === 'utf8mb4_general_ci') {
                    const malformedGroup = `À${groupId.slice(1)}`;
                    const members = AppDataSource.getRepository(PermissionGroupMember);
                    try {

                        // A physically resolving FK still needs the selected Group's actual UUID value.
                        await members.update({groupId}, {groupId: malformedGroup});
                        expect(await members.findBy({groupId})).toEqual([expect.objectContaining({groupId: malformedGroup})]);
                        await expectPermissionIdentityMigrationRefusal(runner);
                    } finally {
                        await members.update({groupId: malformedGroup}, {groupId});
                    }
                    const malformedChild = `À${linkId.slice(1)}`;
                    const pairs = AppDataSource.getRepository(PermissionLinkPair);
                    try {

                        // The real CI FK still resolves, but its malformed logical ID cannot erase a fixed operation.
                        await pairs.update({linkId}, {linkId: malformedChild});
                        expect(await pairs.findBy({linkId})).toEqual([expect.objectContaining({linkId: malformedChild})]);
                        await expectPermissionIdentityMigrationRefusal(runner);
                    } finally {
                        await pairs.update({linkId: malformedChild}, {linkId});
                    }
                }

                if (collation === 'utf8mb4_bin') {
                    await AppDataSource.getRepository(PermissionGroup).insert({...resource, id: groupId.toLowerCase(),
                        name: 'Competing physical Group', policyData: inlinePolicyData(resource.resourceType)});
                    await expectPermissionIdentityMigrationRefusal(runner);
                    await AppDataSource.getRepository(PermissionGroup).delete(groupId.toLowerCase());
                    await AppDataSource.getRepository(PermissionLink).insert({...resource, id: linkId.toLowerCase(), token: generateUniqueToken(),
                        issuerProfileId: owner.id, remainingUses: 99, revoked: false});
                    await expectPermissionIdentityMigrationRefusal(runner);
                    await AppDataSource.getRepository(PermissionLink).delete(linkId.toLowerCase());
                }

                // Convert valid historical parents and their real cascading children exactly once.
                await migratePermissionIdentityFixture(runner);
                groupId = groupId.toLowerCase();
                linkId = linkId.toLowerCase();
                expect(await AppDataSource.getRepository(PermissionGroupMember).findBy({groupId}))
                    .toEqual([expect.objectContaining({groupId, profileId: owner.id})]);
                expect(await AppDataSource.getRepository(PermissionLinkPair).findBy({linkId}))
                    .toEqual([expect.objectContaining({linkId, ...reading})]);

                // Target ASCII storage rejects the former malformed FK aliases without losing a member or fixed pair.
                const canonicalRows = await snapshotMigrationDatabase(runner, name => name.startsWith('permission_'));
                await expect(AppDataSource.getRepository(PermissionGroupMember).update({groupId}, {groupId: `À${groupId.slice(1)}`}))
                    .rejects.toThrow();
                expect(await snapshotMigrationDatabase(runner, name => name.startsWith('permission_'))).toEqual(canonicalRows);
                await expect(AppDataSource.getRepository(PermissionLinkPair).update({linkId}, {linkId: `À${linkId.slice(1)}`}))
                    .rejects.toThrow();
                expect(await snapshotMigrationDatabase(runner, name => name.startsWith('permission_'))).toEqual(canonicalRows);

                // The canonical PK contract rejects competing spellings without changing the original owner.
                await expect(AppDataSource.getRepository(PermissionGroup).insert({...resource, id: groupId.toUpperCase(),
                    name: 'Must not replace', policyData: inlinePolicyData(resource.resourceType)})).rejects.toThrow();
                expect(await snapshotMigrationDatabase(runner, name => name.startsWith('permission_'))).toEqual(canonicalRows);
                await expect(AppDataSource.getRepository(PermissionLink).insert({...resource, id: linkId.toUpperCase(),
                    token: generateUniqueToken(), issuerProfileId: owner.id, remainingUses: 99, revoked: false})).rejects.toThrow();
                expect(await snapshotMigrationDatabase(runner, name => name.startsWith('permission_'))).toEqual(canonicalRows);

                for (const selected of [groupId.toUpperCase(), groupId]) {

                    /**
                     * Resolve the chosen Group alias under the admitted transaction and retain its actual physical
                     * parent during sparse/prepared policy writes.
                     */
                    await locked(resource, async function updateSelectedGroup(manager) {
                        await storage.renamePermissionGroup(manager, resource, selected, 'Same UUID Group');
                        await storage.replacePermissionGroupMembers(manager, resource, selected, [owner.id]);
                        await policies.writePermissionGroupDecisions(manager, resource, selected, [{...description, value: 'allow'}]);
                        const current = await storage.readPermissionGroupPolicyForWrite(manager, resource, selected, PERMISSION_WORD_COUNT * 4);
                        expect(current.parent).toEqual({kind: 'group', id: groupId});
                        expect(current.canonical.cells).toEqual(expect.arrayContaining([allowRead, {...description, value: 'allow'}]));

                        // A direct prepared Group write must resolve the same canonical parent too.
                        await storage.writePreparedPermissionPolicy(manager, {kind: 'group', id: selected},
                            compilePermissionPolicy(resource.resourceType, current.canonical.cells));
                    }, [owner.id]);
                }
                expect(await AppDataSource.getRepository(PermissionGroup).findOneByOrFail({id: groupId})).toMatchObject({id: groupId, name: 'Same UUID Group'});
                for (const selected of [linkId.toUpperCase(), linkId]) {
                    expect(await storage.readPermissionLinkToken(resource, selected)).toBe(link.token);

                    /**
                     * Resolve the chosen Link alias under the transaction before reading its token, changing
                     * metadata and accounting for one use.
                     */
                    await locked(resource, async function updateSelectedLink(manager) {
                        expect(await storage.readCurrentPermissionLinkToken(manager, resource, selected)).toBe(link.token);
                        await storage.updatePermissionLinkMetadata(manager, resource, selected, {remainingUses: 3});
                        expect(await storage.decrementPermissionLink(manager, resource, selected)).toBe(true);
                    });
                }
                expect(await storage.readPermissionLinks(resource)).toEqual([expect.objectContaining({id: linkId,
                    remainingUses: 2, pairs: [reading]})]);
                expect(await storage.readPermissionLinkToken(resource, randomUUID())).toBeNull();

                // Syntax admission still precedes SQL. Exercise each input boundary once;
                // both historical encodings now use the same target column contract.
                if (collation === 'utf8mb4_general_ci') {
                    for (const selected of [`À${groupId.slice(1)}`, `${groupId} `]) {
                        await expect(locked(resource, manager => storage.renamePermissionGroup(manager, resource, selected, 'Must not save')))
                            .rejects.toBeInstanceOf(TypeError);
                        await expect(locked(resource, manager => storage.writePreparedPermissionPolicy(manager, {kind: 'group', id: selected},
                            compilePermissionPolicy(resource.resourceType, [])))).rejects.toBeInstanceOf(TypeError);
                    }
                    for (const selected of [`À${linkId.slice(1)}`, `${linkId} `]) {
                        await expect(storage.readPermissionLinkToken(resource, selected)).rejects.toBeInstanceOf(TypeError);
                        await expect(locked(resource, manager => storage.readCurrentPermissionLinkToken(manager, resource, selected)))
                            .rejects.toBeInstanceOf(TypeError);
                        await expect(locked(resource, manager => storage.updatePermissionLinkMetadata(manager, resource, selected, {remainingUses: 99})))
                            .rejects.toBeInstanceOf(TypeError);
                        await expect(locked(resource, manager => storage.createPermissionLink(manager,
                            {resource, issuerProfileId: selected, pairs: [reading]}))).rejects.toBeInstanceOf(TypeError);
                    }
                }
                expect(await AppDataSource.getRepository(PermissionGroup).findOneByOrFail({id: groupId})).toMatchObject({name: 'Same UUID Group'});
                expect(await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: linkId})).toMatchObject({remainingUses: 2, revoked: false});
                expect(await AppDataSource.getRepository(PermissionLink).countBy(resource)).toBe(1);

                /**
                 * Revoke the resolved Link and delete only the selected Group through the same guarded storage
                 * entry.
                 */
                await locked(resource, async function finishSelectedRecords(manager) {
                    await storage.revokePermissionLink(manager, resource, linkId.toLowerCase());
                    await storage.deletePermissionGroup(manager, resource, groupId.toLowerCase());
                }, [owner.id]);
                expect(await AppDataSource.getRepository(PermissionGroupMember).countBy({groupId})).toBe(0);
                expect(await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: linkId})).toMatchObject({id: linkId, revoked: true});
            } finally {

                // Remove only this fixture's Root through its actual cleanup/deletion owner before exact restoration.
                await deleteManagedResource(resource, owner);
            }
        }, collation, [PermissionGroup, PermissionLink]);
    });

    for (const collation of ['utf8mb4_general_ci', 'utf8mb4_bin'] as const) {
        it(`[mysql] preserves Group and Link UUID values on ${collation} storage`,
            () => exerciseGroupAndLinkUuidStorage(collation), collation === 'utf8mb4_general_ci' ? 60_000 : 30_000);
    }

    /**
     * Retain accepted pairs for an unchanged parent, roll back failed completion and clear optional selection only
     * with a committed actual relink/unlink.
     */
    it('clears optional selection through the actual guarded relationship feature and preserves unchanged Event edits', withIntegrationDatabaseFixture(async () => {
        const {owner, root, resource} = await createResource();
        const first = await createResource('event', owner);
        const next = await createResource('event', owner);
        const actor = {profile: owner, auth: {user: owner.user!}};

        /** Capture the saved association and optional choices for this actor's next deliberate change. */
        async function currentToken(): Promise<string> {
            return (await readPermissionAssociation(resource, actor)).editToken;
        }

        await changePermissionAssociation(resource, {eventId: first.root.id, expectedEventId: null, editToken: await currentToken()}, actor);
        await locked(resource, manager => storage.replacePermissionAcceptedPairs(manager, resource, [reading]));
        expect(await changePermissionAssociation(resource, {eventId: first.root.id, expectedEventId: null}, actor))
            .toEqual({changed: false, eventId: first.root.id});
        expect(await AppDataSource.getRepository(PermissionAcceptance).findBy(resource)).toEqual([expect.objectContaining(reading)]);

        // Use the same held association effect and fallible completion boundary as a reviewed Save.
        const move = {eventId: next.root.id, expectedEventId: first.root.id, editToken: await currentToken()};
        await expect(withPreparedPermissionAssociation(resource, move, actor, async function rejectReceipt(manager, context, effect) {
            await applyPreparedPermissionAssociation(manager, context, effect);
            throw new Error('Reject before commit');
        })).rejects.toThrow('Reject before commit');
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(resource)).toBe(1);
        expect((await AppDataSource.getRepository(PackingList).findOneByOrFail({id: root.id})).eventId).toBe(first.root.id);
        await changePermissionAssociation(resource, move, actor);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(resource)).toBe(0);
        await changePermissionAssociation(resource, {eventId: first.root.id, expectedEventId: next.root.id,
            editToken: await currentToken()}, actor);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(resource)).toBe(0);
        await locked(resource, manager => storage.replacePermissionAcceptedPairs(manager, resource, [description]));
        await changePermissionAssociation(resource, {eventId: null, expectedEventId: first.root.id, editToken: await currentToken()}, actor);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(resource)).toBe(0);
    }));

    /**
     * Retain accented-kind evidence while atomically clearing UUID-case-equivalent accepted state for the actual
     * changed resource.
     */
    it('limits real relink resets to exact resource kinds and retains UUID-case equivalence atomically', withIntegrationDatabaseFixture(async () => {
        const {owner, root, resource} = await createResource('packing', undefined, undefined, `abcdef${randomUUID().slice(6)}`);
        const first = await createResource('event', owner);
        const next = await createResource('event', owner);
        const actor = {profile: owner, auth: {user: owner.user!}};
        const repository = AppDataSource.getRepository(PermissionAcceptance);
        const initial = await readPermissionAssociation(resource, actor);
        await changePermissionAssociation(resource, {eventId: first.root.id, expectedEventId: null, editToken: initial.editToken}, actor);
        const current = await readPermissionAssociation(resource, actor);

        /** Exercise the physical reset on both real held Event roots and the actual child. */
        async function resetPhysicalAssociation(manager: EntityManager): Promise<void> {
            await lifecycle.updateEventAssociation(manager, {type: 'packing', id: root.id}, next.root.id);
            await storage.clearPermissionAcceptedPairs(manager, resource);
        }

        /** Read the two fixture decisions in the same semantic order across physical scan plans. */
        function readPhysicalPairs() {
            return repository.find({where: {resourceId: root.id}, order: {capability: 'ASC'}});
        }

        // The supported case-only spelling belongs to this root. The accented kind
        // remains separate evidence even though ordinary MariaDB equality matches it.
        await repository.insert([{...resource, resourceId: resource.resourceId.toUpperCase(), ...reading},
            {...resource, resourceType: 'pácking' as EntityType, ...description}]);
        try {
            const storedPairs = await readPhysicalPairs();
            expect(storedPairs).toHaveLength(2);
            await expect(changePermissionAssociation(resource, {eventId: first.root.id, expectedEventId: null}, actor))
                .rejects.toMatchObject({status: 503});
            await expect(changePermissionAssociation(resource, {eventId: next.root.id, expectedEventId: first.root.id,
                editToken: current.editToken}, actor)).rejects.toMatchObject({status: 503});
            expect(await readPhysicalPairs()).toEqual(storedPairs);
            expect((await AppDataSource.getRepository(PackingList).findOneByOrFail({id: root.id})).eventId).toBe(first.root.id);

            // Preserve the underlying exact-key and rollback witness on malformed input without bypassing the real command refusal.
            const eventLocks = {additionalEventIds: [first.root.id, next.root.id]};
            await expect(locked(resource, async function rejectResetBeforeCommit(manager) {
                await resetPhysicalAssociation(manager);
                throw new Error('Reject physical reset before commit');
            }, [], eventLocks)).rejects.toThrow('Reject physical reset before commit');
            expect(await readPhysicalPairs()).toEqual(storedPairs);
            expect((await AppDataSource.getRepository(PackingList).findOneByOrFail({id: root.id})).eventId).toBe(first.root.id);

            await locked(resource, resetPhysicalAssociation, [], eventLocks);
            expect((await AppDataSource.getRepository(PackingList).findOneByOrFail({id: root.id})).eventId).toBe(next.root.id);
            expect(await readPhysicalPairs())
                .toEqual([expect.objectContaining({resourceType: 'pácking', ...description})]);
        } finally {
            await repository.delete({resourceId: root.id});
        }
    }));

    /**
     * Delete the issuer Profile without cascading permanent Link definitions/fixed pairs or another subject’s
     * already accepted personal policy.
     */
    it('keeps permanent link definitions, issuer identity and accepted personal grants after issuer deletion', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await createResource();
        const issuer = await persistIntegrationProfile();
        const link = await locked(resource, async manager => {
            const created = await storage.createPermissionLink(manager, {resource, issuerProfileId: issuer.id, pairs: [reading]});
            await storage.updatePermissionLinkMetadata(manager, resource, created.id, {remainingUses: null});
            await policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: owner.id}, [allowRead]);
            return created;
        }, [owner.id]);
        await AppDataSource.getRepository(Profile).delete(issuer.id);
        expect(await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: link.id}))
            .toMatchObject({issuerProfileId: issuer.id, token: link.token, remainingUses: null, revoked: false});
        expect(await locked(resource, manager => storage.decrementPermissionLink(manager, resource, link.id))).toBe(true);
        expect(await AppDataSource.getRepository(PermissionLinkPair).findBy({linkId: link.id})).toEqual([expect.objectContaining(reading)]);
        const header = await personalPolicy(resource, owner.id);
        expect((await policyCells('personal', header.id))[0]).toMatchObject({value: 'allow'});
        expect(AppDataSource.getMetadata(PermissionPersonalPolicy).columns.map(column => column.databaseName))
            .toEqual(expect.not.arrayContaining(['link_id', 'issuer_profile_id', 'claim_id']));
    }));

    /**
     * Hold a real Profile transfer, compose policy/membership references through planned owners and retain Link
     * definitions after later Profile deactivation.
     */
    it('composes a combined policy/member Save with actual Profile transfer and retains definitions after deactivation', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await createResource();
        const {group} = await seedSources(resource, owner.id);
        const guest = await userService.createGuest('Permission membership transfer');
        const recipient = await persistIntegrationProfile();
        const token = await userService.generateMigrationToken(guest.profile.id);
        const link = await locked(resource, manager => storage.createPermissionLink(manager,
            {resource, issuerProfileId: guest.profile.id, pairs: [reading]}));
        const entered = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        const attempted = Promise.withResolvers<void>();
        const realLogQuery = AppDataSource.logger.logQuery.bind(AppDataSource.logger);
        const observer = vi.spyOn(AppDataSource.logger, 'logQuery').mockImplementation((query, parameters, runner) => {
            if (query.includes('FROM `users`') && query.includes('FOR UPDATE') && parameters?.includes(recipient.user!.id)) attempted.resolve();
            realLogQuery(query, parameters, runner);
        });
        const transfer = migrateProfile(recipient.user!.id, token, async cleanup => {
            entered.resolve();
            await release.promise;
            return cleanup;
        });

        // Reject the callback-arrival signal if transfer fails before its held cleanup hook is reached.
        void transfer.catch(entered.reject);
        let membership: Promise<void> | undefined;
        let settled = false;
        let timeout: ReturnType<typeof setTimeout> | undefined;
        try {
            await entered.promise;
            membership = locked(resource, async manager => {
                await storage.replacePermissionGroupMembers(manager, resource, group.id, [owner.id, guest.profile.id]);
                await policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: recipient.id}, [allowRead]);
            }, [owner.id, guest.profile.id, recipient.id])
                .finally(() => { settled = true; });

            // The receiver is a real second policy target of this same Save, so its owner
            // legitimately belongs to the complete planned set. Transfer retains that owner.
            await Promise.race([attempted.promise,
                membership.then(() => { throw new Error('Membership unexpectedly bypassed the owner lock'); }),
                new Promise<never>((_resolve, reject) => { timeout = setTimeout(() => reject(new Error('Missing membership owner-lock attempt')), 2500); })]);
            expect(settled).toBe(false);
            release.resolve();
            await expect(transfer).resolves.toBe('guest-deleted');
            await membership;
        } finally {
            release.resolve();
            if (timeout) clearTimeout(timeout);
            await Promise.allSettled([transfer, ...(membership ? [membership] : [])]);
            observer.mockRestore();
        }
        const transferred = await userService.getProfileById(guest.profile.id);
        expect(transferred).toMatchObject({id: guest.profile.id, userId: recipient.user!.id, guestId: null});
        expect(await AppDataSource.getRepository(PermissionGroupMember).findOneBy({groupId: group.id, profileId: guest.profile.id})).not.toBeNull();
        expect(await personalPolicy(resource, recipient.id)).toBeDefined();
        const actor = {profile: transferred!, auth: {user: recipient.user!}} as Parameters<typeof deactivateProfile>[1];
        await deactivateProfile({name: transferred!.name}, actor);
        await runPermissionCleanup();
        expect(await userService.getProfileById(guest.profile.id)).toMatchObject({id: guest.profile.id, userId: null, guestId: null});
        expect(await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: link.id}))
            .toMatchObject({issuerProfileId: guest.profile.id, token: link.token, remainingUses: 1});
        expect(await AppDataSource.getRepository(PermissionLinkPair).findBy({linkId: link.id})).toEqual([expect.objectContaining(reading)]);
    }));

    /**
     * Hold real default editing before a multi-batch membership Save and require both operations to commit without
     * acquiring membership FK locks early.
     */
    it('commits both Profile-default editing and a multi-batch membership Save through the existing owner order', withIntegrationDatabaseFixture(async () => {
        const accountProfile = await persistIntegrationProfile();
        const sibling = await userService.createProfile(accountProfile.user!.id, 'Other default candidate');
        const selectedId = [accountProfile.id, sibling.id].sort().at(-1)!;
        const selected = (await userService.getProfileById(selectedId))!;
        const padding = await AppDataSource.getRepository(Profile).save(Array.from({length: 99}, (_, index) => ({
            id: `00000000-0000-0000-0000-${(index + 1).toString(16).padStart(12, '0')}`,
            name: 'Concurrent membership candidate', user: {id: accountProfile.user!.id}, defaultForOwner: false,
        })));
        const memberIds = [accountProfile.id, sibling.id, ...padding.map(profile => profile.id)].sort();
        const {resource} = await createResource();
        const group = await locked(resource, manager => policies.createPermissionGroup(manager, resource, 'Default-lock composition'));
        const held = pauseAfterQuery((query, parameters) => query.includes('FROM `profiles`') && query.includes('FOR UPDATE')
            && parameters?.includes(selectedId) === true);
        const ownerAttempt = Promise.withResolvers<void>();
        const realLogQuery = AppDataSource.logger.logQuery.bind(AppDataSource.logger);
        let insertsStarted = false;
        let membershipSettled = false;
        let waitingForMembershipOwner = false;

        // The default edit retains its real owner/Profile locks. The permission command
        // must now wait at that SAME owner, before retaining any membership FK locks.
        const queryObserver = vi.spyOn(AppDataSource.logger, 'logQuery').mockImplementation((query, parameters, runner) => {
            if (waitingForMembershipOwner && query.includes('FROM `users`') && query.includes('FOR UPDATE')
                && parameters?.includes(accountProfile.user!.id)) ownerAttempt.resolve();
            if (query.startsWith('INSERT INTO `permission_group_members`')) insertsStarted = true;
            realLogQuery(query, parameters, runner);
        });
        const defaultEdit = userService.withUserTransaction(manager => updateProfile({isDefault: true},
            {profile: selected, auth: {user: accountProfile.user!}}, manager));
        let membership: Promise<void> | undefined;
        try {
            await requireQueryAttempt(held.reached, defaultEdit);
            waitingForMembershipOwner = true;
            membership = locked(resource, manager => storage.replacePermissionGroupMembers(manager, resource, group.id, memberIds), memberIds)
                .finally(() => { membershipSettled = true; });
            await requireQueryAttempt(ownerAttempt.promise, membership);
            expect(insertsStarted).toBe(false);
            expect(membershipSettled).toBe(false);
            held.release();
            await Promise.all([defaultEdit, membership]);

            // Both complete operations must commit; accepting a native rollback would
            // hide the exact cycle this production-owner regression is intended to fix.
            expect(await AppDataSource.getRepository(PermissionGroupMember).countBy({groupId: group.id})).toBe(memberIds.length);
            const current = await userService.getProfileById(selectedId);
            expect(current!.defaultForOwner).toBe(true);
        } finally {
            held.release();
            await Promise.allSettled([defaultEdit, ...(membership ? [membership] : [])]);
            held.stop();
            queryObserver.mockRestore();
        }
    }), 30_000);

    /**
     * Lock current account/Guest/detached Profile references and return only identity-owner facts while refusing
     * absent or untransactional scope.
     */
    it('retains only minimal current Profile facts through the existing identity reference owner', withIntegrationDatabaseFixture(async () => {
        const account = await persistIntegrationProfile();
        const guest = await userService.createGuest('Reference scope guest');
        const detached = await AppDataSource.getRepository(Profile).save({id: randomUUID(), name: 'Retained detached Profile'});
        const facts = await userService.withUserTransaction(manager => userService.lockProfileReferences(manager,
            [guest.profile.id.toUpperCase(), account.id, detached.id, account.id.toUpperCase()]));
        expect(facts).toHaveLength(3);
        expect(facts).toEqual(expect.arrayContaining([
            {id: account.id, userId: account.user!.id, guestId: null},
            {id: guest.profile.id, userId: null, guestId: guest.id},
            {id: detached.id, userId: null, guestId: null},
        ]));
        for (const fact of facts) expect(Object.keys(fact).sort()).toEqual(['guestId', 'id', 'userId']);
        await expect(userService.lockProfileReferences(AppDataSource.manager, [account.id])).rejects.toThrow('transaction');
        await expect(userService.withUserTransaction(manager => userService.lockProfileReferences(manager, [randomUUID()])))
            .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'missing-profile'});
    }));

    /**
     * Enter reciprocal multi-owner Saves and inspect each real runner’s numeric User then UUID Guest lock order
     * before both membership sets persist.
     */
    it('commits reciprocal multi-owner Saves with the same numeric User then UUID Guest order', withIntegrationDatabaseFixture(async () => {
        const accounts = await Promise.all([persistIntegrationProfile(), persistIntegrationProfile()]);
        const guests = await Promise.all([userService.createGuest('First reciprocal Guest'), userService.createGuest('Second reciprocal Guest')]);
        const roots = await Promise.all([createResource(), createResource()]);
        const profileIds = [...accounts.map(profile => profile.id), ...guests.map(guest => guest.profile.id)];
        const expectedOwners = [...accounts.map(profile => profile.user!.id).sort((left, right) => left - right).map(id => `user:${id}`),
            ...guests.map(guest => guest.id).sort().map(id => `guest:${id}`)];
        const byRunner = new Map<QueryRunner, string[]>();
        const realLogQuery = AppDataSource.logger.logQuery.bind(AppDataSource.logger);
        const observer = vi.spyOn(AppDataSource.logger, 'logQuery').mockImplementation((query, parameters, runner) => {
            if (runner && Array.isArray(parameters) && query.includes('FOR UPDATE') && (query.includes('FROM `users`') || query.includes('FROM `guests`'))) {
                const stages = byRunner.get(runner) ?? [];
                stages.push(`${query.includes('FROM `users`') ? 'user' : 'guest'}:${parameters[0]}`);
                byRunner.set(runner, stages);
            }
            realLogQuery(query, parameters, runner);
        });
        const discovery = pauseAfterQuery(isProfileReferenceDiscoveryQuery, 2);
        const writers = roots.map(({resource}, index) => locked(resource, async manager => {
            const group = await policies.createPermissionGroup(manager, resource, 'Reciprocal owner set');
            await storage.replacePermissionGroupMembers(manager, resource, group.id, [...profileIds].reverse());
            await policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: accounts[index].id}, [allowRead]);
            return group;
        }, index === 0 ? profileIds : [...profileIds].reverse()));
        const writes = Promise.all(writers);
        try {
            await requireQueryAttempt(discovery.reached, writes);
            discovery.release();
            const groups = await writes;
            expect(byRunner.size).toBe(2);
            for (const order of byRunner.values()) expect(order).toEqual(expectedOwners);
            for (const group of groups) expect(await AppDataSource.getRepository(PermissionGroupMember).countBy({groupId: group.id})).toBe(4);
        } finally {
            discovery.release();

            // A failed aggregate may precede its sibling; retain both actual transactions through settlement.
            await Promise.allSettled(writers);
            discovery.stop();
            observer.mockRestore();
        }
    }));

    /**
     * Move discovery to an unplanned owner and refuse the complete Save before its callback or any permission
     * mutation begins.
     */
    it('rejects an entire combined Save when discovery moves to an unplanned owner before any permission writes', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await createResource();
        const {group, link} = await seedSources(resource, owner.id);
        const guest = await userService.createGuest('Whole Save unplanned owner');
        const recipient = await persistIntegrationProfile();
        const token = await userService.generateMigrationToken(guest.profile.id);
        const before = await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4);
        const discovery = pauseAfterQuery((query, parameters) => isProfileReferenceDiscoveryQuery(query)
            && parameters?.includes(guest.profile.id) === true);
        let callbackEntered = false;
        const save = locked(resource, async manager => {
            callbackEntered = true;
            await storage.renamePermissionGroup(manager, resource, group.id, 'Must never be persisted');
            await storage.replacePermissionGroupMembers(manager, resource, group.id, [guest.profile.id]);
            await policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: guest.profile.id}, [allowRead]);
            await storage.updatePermissionLinkMetadata(manager, resource, link.id, {remainingUses: 23});
        }, [owner.id, guest.profile.id]);
        try {
            await requireQueryAttempt(discovery.reached, save);
            await migrateProfile(recipient.user!.id, token, async cleanup => cleanup);
            discovery.release();
            await expect(save).rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'unplanned-owner'});
        } finally {
            discovery.release();
            await Promise.allSettled([save]);
            discovery.stop();
        }
        expect(callbackEntered).toBe(false);
        expect(await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4)).toEqual(before);
        expect(await AppDataSource.getRepository(PermissionGroup).findOneByOrFail({id: group.id})).toMatchObject({name: group.name});
        expect(await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: link.id})).toMatchObject({remainingUses: 1});
    }));

    /**
     * Change all supplied policy/member/Group/Link fields then reject the single entry-owned transaction and compare
     * the prior complete access state.
     */
    it('[mysql] rolls back personal cells, membership, group metadata and link metadata on the one entry-owned transaction', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await createResource();
        const {group, link} = await seedSources(resource, owner.id);
        const proposed = await persistIntegrationProfile();
        const before = await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4);
        await expect(locked(resource, async manager => {
            await storage.renamePermissionGroup(manager, resource, group.id, 'Rolled-back group name');
            await storage.replacePermissionGroupMembers(manager, resource, group.id, [proposed.id]);
            await policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: proposed.id}, [{...reading, value: 'deny'}]);
            await storage.updatePermissionLinkMetadata(manager, resource, link.id, {remainingUses: 42});
            throw new Error('Reject whole permission Save');
        }, [owner.id, proposed.id])).rejects.toThrow('Reject whole permission Save');
        expect(await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4)).toEqual(before);
        expect(await AppDataSource.getRepository(PermissionGroup).findOneByOrFail({id: group.id})).toMatchObject({name: group.name});
        expect(await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: link.id})).toMatchObject({remainingUses: 1});
    }));

    /**
     * Observe Session validation before reference-owner/Profile/root locks on one runner, then refuse changed stored
     * admission without permission writes.
     */
    it('retains the existing Session lock before reference owners and the root on the same real connection', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await createResource();
        const session = await AppDataSource.getRepository(Session).save({id: generateUniqueToken(), expiredAt: Date.now() + 60_000, json: '{"admitted":true}'});
        const stages: string[] = [];
        const runners = new Set<QueryRunner>();
        let callbackRunner: QueryRunner | undefined;
        const realLogQuery = AppDataSource.logger.logQuery.bind(AppDataSource.logger);
        const observer = vi.spyOn(AppDataSource.logger, 'logQuery').mockImplementation((query, parameters, runner) => {
            let stage: string | undefined;
            if (query.includes('FOR UPDATE') && query.includes('FROM `session`')) stage = 'session';
            else if (query.includes('FOR UPDATE') && query.includes('FROM `users`')) stage = 'owner';
            else if (isSharedLockQuery(query) && query.includes('FROM `profiles`')) stage = 'profile';
            else if (query.includes('FOR UPDATE') && query.includes('FROM `packing_lists`')) stage = 'root';
            else if (query.startsWith('INSERT INTO `permission_group_members`')) stage = 'membership';
            if (stage) {
                stages.push(stage);
                if (runner) runners.add(runner);
            }
            realLogQuery(query, parameters, runner);
        });
        try {
            await admin.withLockedPermissionWrite(resource, [owner.id], async (manager, context) => {
                callbackRunner = manager.queryRunner;
                expect(context.profileReferences).toEqual([{id: owner.id, userId: owner.user!.id, guestId: null}]);
                const group = await policies.createPermissionGroup(manager, resource, 'Session-owned admitted Save');
                await storage.replacePermissionGroupMembers(manager, resource, group.id, [owner.id]);
            }, {session: {id: session.id, validate: stored => {
                stages.push('admission');
                expect(stored).toMatchObject({id: session.id, json: '{"admitted":true}'});
            }}});
        } finally {
            observer.mockRestore();
        }
        expect(stages.slice(0, 5)).toEqual(['session', 'admission', 'owner', 'profile', 'root']);
        expect(stages.at(-1)).toBe('membership');
        expect(runners).toEqual(new Set([callbackRunner]));
        const before = await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4);
        await expect(admin.withLockedPermissionWrite(resource, [owner.id], async manager => {
            await policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: owner.id}, [allowRead]);
        }, {session: {id: session.id, validate: () => { throw new Error('Stored admission changed'); }}})).rejects.toThrow('Stored admission changed');
        expect(await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4)).toEqual(before);
    }));

    /**
     * Select valid scalar policy/Group identities from another root and roll back earlier writes instead of widening
     * the admitted scope.
     */
    it('rejects a valid scalar policy or group identity belonging to another admitted root', withIntegrationDatabaseFixture(async () => {
        const first = await createResource();
        const second = await createResource();
        const {group} = await seedSources(second.resource, second.owner.id);
        const header = await personalPolicy(second.resource, second.owner.id);
        const audience = await locked(second.resource, manager => policies.ensurePermissionPolicy(manager, second.resource,
            {kind: 'audience', audience: 'guest'}));
        const before = await admin.readPermissionAccess([first.resource, second.resource], PERMISSION_WORD_COUNT * 4);
        for (const parent of [{kind: 'personal' as const, id: header.id}, audience, {kind: 'group' as const, id: group.id}]) {
            await expect(locked(first.resource, async manager => {
                await policies.createPermissionGroup(manager, first.resource, 'Must roll back before wrong-parent write');
                await storage.writePreparedPermissionPolicy(manager, parent, compilePermissionPolicy(first.resource.resourceType, [{...reading, value: 'deny'}]));
            }, [second.owner.id])).rejects.toThrow();
        }
        expect(await admin.readPermissionAccess([first.resource, second.resource], PERMISSION_WORD_COUNT * 4)).toEqual(before);
    }));

    /**
     * Reject late caller transactions, omitted references and an expired entry manager while preserving current root
     * and permission state.
     */
    it('rejects late root/FK transactions and omitted current or proposed Profile references without replacement', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await createResource();
        const {group} = await seedSources(resource, owner.id);
        const proposed = await persistIntegrationProfile();
        const before = await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4);
        const title = (await AppDataSource.getRepository(PackingList).findOneByOrFail({id: resource.resourceId})).title;
        await expect(lifecycle.withLockedArchiveTarget({type: resource.resourceType, id: resource.resourceId}, async manager => {
            await manager.getRepository(PackingList).update(resource.resourceId, {title: 'Must roll back with late scope'});
            await storage.renamePermissionGroup(manager, resource, group.id, 'Late root must roll back');
            await storage.replacePermissionGroupMembers(manager, resource, group.id, [proposed.id]);
        })).rejects.toThrow();
        await lifecycle.withLockedArchiveTarget({type: resource.resourceType, id: resource.resourceId}, async manager => {
            await expect(async () => admin.withLockedPermissionWrite(resource, [owner.id], async () => undefined,
                {manager} as unknown as Parameters<typeof admin.withLockedPermissionWrite>[3])).rejects.toThrow();
        });
        await expect(locked(resource, async manager => {
            await storage.renamePermissionGroup(manager, resource, group.id, 'Rollback before omitted current reference');
            await storage.replacePermissionGroupMembers(manager, resource, group.id, [proposed.id]);
        }, [proposed.id])).rejects.toThrow();
        await expect(locked(resource, manager => storage.replacePermissionGroupMembers(manager, resource, group.id, [owner.id, proposed.id]), [owner.id]))
            .rejects.toThrow();
        await expect(locked(resource, manager => storage.deletePermissionGroup(manager, resource, group.id), [proposed.id]))
            .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'unplanned-profile'});
        await expect(AppDataSource.transaction(async manager => {

            // This real INSERT has already acquired its Profile FK lock. Supplying
            // that transaction to the entry must fail rather than acquire owners late.
            await manager.getRepository(PermissionGroupMember).insert({groupId: group.id, profileId: proposed.id});
            await admin.withLockedPermissionWrite(resource, [owner.id, proposed.id], async () => undefined,
                {manager} as unknown as Parameters<typeof admin.withLockedPermissionWrite>[3]);
        })).rejects.toThrow();
        let formerManager: EntityManager | undefined;
        await locked(resource, async manager => { formerManager = manager; }, [owner.id]);
        await expect(policies.ensurePermissionPolicy(formerManager!, resource, {kind: 'personal', profileId: owner.id})).rejects.toThrow();
        expect(await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4)).toEqual(before);
        expect(await AppDataSource.getRepository(PermissionGroup).findOneByOrFail({id: group.id})).toMatchObject({name: group.name});
        expect(await AppDataSource.getRepository(PackingList).findOneByOrFail({id: resource.resourceId})).toMatchObject({title});
    }));

    /**
     * Hold two detached-Profile shared locks concurrently and require both independent-root personal policies to
     * commit without a joined lock upgrade.
     */
    it('commits different-resource personal policies sharing a detached Profile without upgrading its shared lock', withIntegrationDatabaseFixture(async () => {
        const subject = await AppDataSource.getRepository(Profile).save({id: randomUUID(), name: 'Detached shared policy subject'});
        const first = await createResource();
        const second = await createResource();
        const held = pauseAfterQuery((query, parameters) => query.includes('FROM `profiles`') && isSharedLockQuery(query)
            && parameters?.includes(subject.id) === true, 2);
        const writers = [first.resource, second.resource].map(resource => locked(resource,
            manager => policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: subject.id}, [allowRead]), [subject.id]));
        const writes = Promise.all(writers);
        try {

            // Both real transactions retain their Profile S lock before either header
            // lookup. A joined FOR UPDATE would now create a reproducible S→X cycle.
            await requireQueryAttempt(held.reached, writes);
            held.release();
            await writes;
        } finally {
            held.release();

            // Drain each transaction even when the shared success aggregate has already rejected.
            await Promise.allSettled(writers);
            held.stop();
        }
        expect(await personalPolicy(first.resource, subject.id)).toBeDefined();
        expect(await personalPolicy(second.resource, subject.id)).toBeDefined();
    }));

    /**
     * Transfer a discovered Profile to an already planned owner and return its current locked facts instead of the
     * earlier discovery snapshot.
     */
    it('revalidates transfer to an already planned owner using current facts rather than a stale discovery snapshot', withIntegrationDatabaseFixture(async () => {
        const guest = await userService.createGuest('Already planned reference owner');
        const recipient = await persistIntegrationProfile();
        const token = await userService.generateMigrationToken(guest.profile.id);
        const discovery = pauseAfterQuery((query, parameters) => isProfileReferenceDiscoveryQuery(query)
            && parameters?.includes(guest.profile.id) === true);
        const referenceLock = userService.withUserTransaction(manager => userService.lockProfileReferences(manager,
            [guest.profile.id, recipient.id]));
        try {
            await requireQueryAttempt(discovery.reached, referenceLock);
            await migrateProfile(recipient.user!.id, token, async cleanup => cleanup);
            discovery.release();
            expect(await referenceLock).toEqual(expect.arrayContaining([
                {id: guest.profile.id, userId: recipient.user!.id, guestId: null},
                {id: recipient.id, userId: recipient.user!.id, guestId: null},
            ]));
        } finally {
            discovery.release();
            await Promise.allSettled([referenceLock]);
            discovery.stop();
        }
    }));

    /**
     * Transfer between two real Users after discovery and let the combined Save commit only from revalidated planned
     * ownership.
     */
    it('commits a combined Save after a real User-to-User Profile transfer between discovery and locks', withIntegrationDatabaseFixture(async () => {

        // No mail is prepared for this fixture's former owner. A spare Profile keeps
        // that actual User alive, so this test concerns transfer rather than cleanup.
        const source = await persistIntegrationProfile({email: ''});
        await userService.createProfile(source.user!.id, 'Retain former User owner');
        const recipient = await persistIntegrationProfile();
        const {owner, resource} = await createResource();
        const {group} = await seedSources(resource, owner.id);
        const token = await userService.generateMigrationToken(source.id);
        const discovery = pauseAfterQuery((query, parameters) => isProfileReferenceDiscoveryQuery(query)
            && parameters?.includes(source.id) === true);
        const save = admin.withLockedPermissionWrite(resource, [owner.id, source.id, recipient.id], async (manager, context) => {
            expect(context.profileReferences).toContainEqual({id: source.id, userId: recipient.user!.id, guestId: null});
            await storage.replacePermissionGroupMembers(manager, resource, group.id, [owner.id, source.id, recipient.id]);
            await policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: source.id}, [allowRead]);
        });
        try {
            await requireQueryAttempt(discovery.reached, save);
            await expect(migrateProfile(recipient.user!.id, token, async cleanup => cleanup)).resolves.toBe('none');
            discovery.release();
            await save;
        } finally {
            discovery.release();
            await Promise.allSettled([save]);
            discovery.stop();
        }
        expect(await AppDataSource.getRepository(PermissionGroupMember).countBy({groupId: group.id})).toBe(3);
        expect(await personalPolicy(resource, source.id)).toBeDefined();
    }));

    /**
     * Roll policy/use accounting back together, serialize one remaining use and preserve revocation/fixed-pair
     * definition lifetime.
     */
    it('rolls personal writes and finite-use accounting back together, without reversing revocation or fixed pairs', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await createResource();
        const link = await locked(resource, manager => storage.createPermissionLink(manager, {resource, issuerProfileId: owner.id, pairs: [reading]}));
        expect(link.token).toMatch(/^[0-9a-f]{64}$/);
        expect(link).toMatchObject({remainingUses: 1, expiresAt: null, revoked: false});
        await expect(locked(resource, async manager => {
            await policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: owner.id}, [allowRead]);
            expect(await storage.decrementPermissionLink(manager, resource, link.id)).toBe(true);
            throw new Error('Abort initiating operation');
        }, [owner.id])).rejects.toThrow('Abort initiating operation');
        expect(await AppDataSource.getRepository(PermissionPersonalPolicy).countBy(resource)).toBe(0);
        expect((await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: link.id})).remainingUses).toBe(1);
        const outcomes = await Promise.all([0, 1].map(() => locked(resource, manager => storage.decrementPermissionLink(manager, resource, link.id))));
        expect(outcomes.sort()).toEqual([false, true]);
        await locked(resource, async manager => {
            await storage.revokePermissionLink(manager, resource, link.id);
            await storage.updatePermissionLinkMetadata(manager, resource, link.id, {expiresAt: new Date('2040-08-01T00:00:00Z')});
        });
        expect(await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: link.id}))
            .toMatchObject({remainingUses: 0, revoked: true, expiresAt: new Date('2040-08-01T00:00:00Z')});
        expect(await AppDataSource.getRepository(PermissionLinkPair).findBy({linkId: link.id})).toEqual([expect.objectContaining(reading)]);
    }));

    /**
     * Read recipient-scoped compiled inputs without other personal sources, credentials, roster labels or bearer
     * tokens; compare the separate administration projection.
     */
    it('returns minimal recipient facts without roster, other personal policies, link tokens or Profile credentials', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await createResource();
        const outsider = await persistIntegrationProfile();
        const {group, link} = await seedSources(resource, owner.id);
        const privateMigrationToken = 'private-profile-recovery-evidence';
        await AppDataSource.getRepository(Profile).update(owner.id, {migrationToken: privateMigrationToken});
        await locked(resource, async manager => {
            await storage.replacePermissionGroupMembers(manager, resource, group.id, [owner.id, outsider.id]);
            await policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: outsider.id}, [{...reading, value: 'deny'}]);
        }, [owner.id, outsider.id]);
        const [source] = await AppDataSource.transaction('REPEATABLE READ', manager =>
            readCompiledPermissionSources(manager, [resource], owner.id, PERMISSION_WORD_COUNT * 4));
        const inputs = source!.input;
        const allowed = compilePermissionPolicy(resource.resourceType, [{...reading, value: 'allow'}]).compiled;
        expect(inputs).toMatchObject({resource, exists: true, ownerProfileId: owner.id});
        expect(inputs.policies).toEqual(expect.arrayContaining([
            {target: {kind: 'personal', profileId: owner.id}, compiled: allowed},
            {target: {kind: 'group', groupId: group.id}, compiled: allowed},
        ]));
        expect(JSON.stringify(inputs)).not.toContain(outsider.id);
        expect(JSON.stringify(inputs)).not.toContain(privateMigrationToken);
        expect(JSON.stringify(inputs)).not.toContain(link.token);
        expect(JSON.stringify(inputs)).not.toContain('Resource helpers');
        const [anonymous] = await AppDataSource.transaction('REPEATABLE READ', manager =>
            readCompiledPermissionSources(manager, [resource], null, PERMISSION_WORD_COUNT * 4));
        expect(anonymous!.input.policies.every(policy => policy.target.kind === 'audience')).toBe(true);
        const access = await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4);
        expect(JSON.stringify(access)).toContain(outsider.id);
        expect(JSON.stringify(access)).not.toContain(link.token);
        expect(JSON.stringify(await storage.readPermissionLinks(resource))).not.toContain(link.token);
    }));

    /**
     * Pause one real reader after its personal fetch, commit replacement sources and retain a coherent old snapshot
     * followed by a fresh complete read.
     */
    it('keeps one coherent reader snapshot when a real concurrent writer replaces headers and group cells', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await createResource();
        const {group} = await seedSources(resource, owner.id);
        const originalHeader = await personalPolicy(resource, owner.id);
        let releaseReader!: TestVoidCallback;
        let headerRead!: TestVoidCallback;
        const gate = new Promise<void>(resolve => { releaseReader = resolve; });
        const paused = new Promise<void>(resolve => { headerRead = resolve; });
        const realCreateRunner = AppDataSource.createQueryRunner.bind(AppDataSource);
        let selectedReader = false;
        let intercepted = false;

        // This is scheduling instrumentation only: every query and returned row remains real.
        // Pausing after a personal-policy fetch exposes a personal/Group mismatch
        // deterministically if the later statements leave the original snapshot.

        /**
         * Wrap only the first real reader runner, returning actual SQL results after the selected fetch gate
         * releases.
         */
        const runnerFactory = vi.spyOn(AppDataSource, 'createQueryRunner').mockImplementation(mode => {
            const runner = realCreateRunner(mode);
            if (!selectedReader) {
                selectedReader = true;
                const realQuery = runner.query.bind(runner);

                /**
                 * Execute the actual query before pausing its selected personal-source result; no row data or
                 * snapshot is substituted.
                 */
                runner.query = async (...args: Parameters<typeof runner.query>) => {
                    const result = await realQuery(...args);
                    if (!intercepted && args[0].startsWith('SELECT') && args[0].includes('permission_personal_policies')) {
                        intercepted = true;
                        headerRead();
                        await gate;
                    }
                    return result;
                };
            }
            return runner;
        });
        const readingInputs = admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4);
        try {
            await Promise.race([paused, readingInputs.then(() => { throw new Error('Reader did not reach the scheduling boundary'); })]);
            await locked(resource, async manager => {
                await admin.removePermissionPolicy(manager, resource, {kind: 'personal', profileId: owner.id});
                await policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: owner.id}, [{...reading, value: 'deny'}]);
                await policies.writePermissionGroupDecisions(manager, resource, group.id, [{...reading, value: 'deny'}]);
            }, [owner.id]);
            releaseReader();
            const [before] = await readingInputs;
            expect(before?.personal).toMatchObject([{id: originalHeader.id, decisions: [allowRead]}]);
            expect(before?.groups).toMatchObject([{id: group.id, decisions: [allowRead]}]);
            const [after] = await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4);
            expect(after?.personal[0]?.id).not.toBe(originalHeader.id);
            expect(after?.personal[0]?.decisions).toEqual([{...reading, value: 'deny'}]);
            expect(after?.groups).toMatchObject([{id: group.id, decisions: [{...reading, value: 'deny'}]}]);
        } finally {
            releaseReader();
            await readingInputs.catch(() => undefined);
            runnerFactory.mockRestore();
        }
    }));

    /**
     * Pin an older repeatable-read snapshot, commit fresh sources elsewhere and inspect current locking reads on the
     * supplied manager without granting late write scope.
     */
    it('reads current facts on the supplied locked manager despite its older repeatable-read snapshot', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await createResource();
        const {group, link} = await seedSources(resource, owner.id);
        const original = await personalPolicy(resource, owner.id);
        const supplied = AppDataSource.createQueryRunner();
        try {
            await supplied.connect();
            await supplied.startTransaction('REPEATABLE READ');

            // Pin a real old consistent snapshot before a different source transaction commits.
            expect((await policyCells('personal', original.id, supplied.manager))[0])
                .toMatchObject({value: 'allow'});

            // The same pinned snapshot also predates this Profile. Current source
            // reads must not discard its new personal policy or Group membership.
            const recipient = await persistIntegrationProfile();
            await locked(resource, async manager => {
                await policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: owner.id}, [{...reading, value: 'deny'}]);
                await policies.writePermissionGroupDecisions(manager, resource, group.id, [{...reading, value: 'deny'}]);
                await policies.ensurePermissionPolicy(manager, resource, {kind: 'audience', audience: 'guest'});
                await storage.updatePermissionLinkMetadata(manager, resource, link.id, {remainingUses: 9});
                await storage.replacePermissionGroupMembers(manager, resource, group.id, [owner.id, recipient.id]);
                await policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: recipient.id}, [allowRead]);
            }, [owner.id, recipient.id]);
            expect((await policyCells('personal', original.id, supplied.manager))[0])
                .toMatchObject({value: 'allow'});
            expect(await supplied.manager.getRepository(Profile).findOneBy({id: recipient.id})).toBeNull();
            const current = await admin.readCurrentPermissionAccess(supplied.manager, resource, PERMISSION_WORD_COUNT * 4);
            expect(current.personal.find(policy => policy.target.kind === 'personal' && policy.target.profileId === owner.id)?.decisions)
                .toEqual([{...reading, value: 'deny'}]);
            expect(current.groups).toMatchObject([{id: group.id, decisions: [{...reading, value: 'deny'}]}]);
            expect(current.personal.find(policy => policy.target.kind === 'personal' && policy.target.profileId === recipient.id)?.decisions).toEqual([allowRead]);
            expect(current.groups.find(candidate => candidate.id === group.id)?.memberProfileIds).toContain(recipient.id);
            expect(current.audiences).toContainEqual(expect.objectContaining({target: {kind: 'audience', audience: 'guest'}}));
            const guest = current.audiences.find(policy => policy.target.kind === 'audience' && policy.target.audience === 'guest');
            expect(guest).toBeDefined();

            // Current reads may compose with an existing source transaction, but a write
            // cannot retrofit its identity scope after that transaction has root locks.
            await expect(policies.ensurePermissionPolicy(supplied.manager, resource, {kind: 'audience', audience: 'guest'}))
                .rejects.toThrow();
            await expect(storage.renamePermissionGroup(supplied.manager, resource, group.id, 'Unadmitted command name')).rejects.toThrow();
            expect(await storage.readCurrentPermissionLinks(supplied.manager, resource))
                .toContainEqual(expect.objectContaining({id: link.id, remainingUses: 9}));
            expect(await storage.readCurrentPermissionLinkToken(supplied.manager, resource, link.id)).toBe(link.token);
            await supplied.commitTransaction();
        } finally {
            try {
                if (supplied.isTransactionActive) await supplied.rollbackTransaction();
            } finally {
                await supplied.release();
            }
        }
        await expect(locked(resource, async manager => {
            await storage.renamePermissionGroup(manager, resource, group.id, 'Uncommitted command name');
            expect((await admin.readCurrentPermissionAccess(manager, resource, PERMISSION_WORD_COUNT * 4)).groups)
                .toContainEqual(expect.objectContaining({id: group.id, name: 'Uncommitted command name'}));
            expect((await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4))[0]?.groups)
                .toContainEqual(expect.objectContaining({id: group.id, name: 'Resource helpers'}));
            throw new Error('Rollback current-read fixture');
        })).rejects.toThrow('Rollback current-read fixture');
        await expect(admin.readCurrentPermissionAccess(AppDataSource.manager, resource, PERMISSION_WORD_COUNT * 4)).rejects.toThrow('transaction');
        await expect(storage.readCurrentPermissionLinks(AppDataSource.manager, resource)).rejects.toThrow('transaction');
        await expect(storage.readCurrentPermissionLinkToken(AppDataSource.manager, resource, link.id)).rejects.toThrow('transaction');
    }));

    /**
     * Cross a real read-batch boundary while keeping same-UUID resource types distinct and retaining Survey’s
     * generic prepared source storage.
     */
    it('keeps exact root-type/UUID boundaries beyond a read batch and adopts Survey generic policy storage', withIntegrationDatabaseFixture(async () => {
        const {owner, root, resource} = await createResource();
        await AppDataSource.getRepository(Survey).save({id: root.id, title: 'Same UUID Survey', owner: {id: owner.id}});
        await AppDataSource.getRepository(Event).save({id: root.id, title: 'Same UUID Event', owner: {id: owner.id},
            startDate: '2027-06-01', endDate: '2027-06-03'});
        const survey = {...resource, resourceType: 'survey' as const};
        const event = {...resource, resourceType: 'event' as const};
        await locked(resource, manager => policies.writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'profile'}, [allowRead]));
        await locked(survey, manager => policies.writePermissionDecisions(manager, survey, {kind: 'audience', audience: 'guest'}, [{...reading, value: 'deny'}]));
        await locked(event, manager => policies.writePermissionDecisions(manager, event, {kind: 'audience', audience: 'everyone'}, [allowRead]));
        const surveySources = await seedSources(survey, owner.id);
        await expect(locked(survey, manager => storage.replacePermissionAcceptedPairs(manager, survey, [reading])))
            .rejects.toThrow('Event relationship');
        const extra = await AppDataSource.getRepository(PackingList).save(Array.from({length: 98}, () => ({
            id: randomUUID(), title: 'Batch root', owner: {id: owner.id},
        })));
        const refs: PermissionResourceReference[] = [resource, survey, event,
            ...extra.map(item => ({resourceType: 'packing' as const, resourceId: item.id}))];
        const inputs = await admin.readPermissionAccess(refs, PERMISSION_WORD_COUNT * 4);
        expect(inputs).toHaveLength(refs.length);
        expect(inputs.find(item => item.resource.resourceType === 'packing' && item.resource.resourceId === root.id)?.audiences)
            .toEqual([expect.objectContaining({target: {kind: 'audience', audience: 'profile'}, decisions: [allowRead]})]);
        expect(inputs.find(item => item.resource.resourceType === 'event')?.audiences)
            .toEqual([expect.objectContaining({target: {kind: 'audience', audience: 'everyone'}})]);
        expect(inputs.find(item => item.resource.resourceType === 'survey')?.groups).toMatchObject([{id: surveySources.group.id, decisions: [allowRead]}]);
        expect(await admin.readPermissionAccess([resource, {...resource, resourceId: resource.resourceId.toUpperCase()}], PERMISSION_WORD_COUNT * 4)).toHaveLength(1);
        expect(await admin.readPermissionAccess([], PERMISSION_WORD_COUNT * 4)).toEqual([]);
    }));

    /**
     * Change the held root’s current owner after the feature row was captured and refuse deletion without clearing
     * normalized state.
     */
    it.each(['activity', 'packing', 'drivers', 'survey'] as const)('refuses a captured %s deletion after the held owner changed', withIntegrationDatabaseFixture(async type => {
        const {owner, resource} = await createResource(type);
        const nextOwner = await persistIntegrationProfile();
        await seedCleanupMarker(resource);
        const actor = {profile: owner, auth: {user: owner.user!}};
        let remove: TestValueFactory<Promise<unknown>>;

        // Each real hook receives the previously loaded feature row. Admission
        // must consume the later locked row rather than trust that captured owner.
        switch (type) {
            case 'activity': {
                const captured = await activityService.getActivityPlanById(resource.resourceId);
                remove = () => activityController.deleteEntity(captured!, actor);
                break;
            }
            case 'packing': {
                const captured = await getListSnapshotRoot('packing', resource.resourceId);
                remove = () => packingController.deleteEntity(captured!, actor);
                break;
            }
            case 'drivers': {
                const captured = await getListSnapshotRoot('drivers', resource.resourceId);
                remove = () => driversController.deleteEntity(captured!, actor);
                break;
            }
            case 'survey': {
                const captured = await surveyService.getSurveyById(resource.resourceId);
                remove = () => surveyController.deleteEntity(captured!, actor);
                break;
            }
        }
        const roots = lifecycle.getRootRepository(AppDataSource.manager, type);
        await roots.update(resource.resourceId, {owner: {id: nextOwner.id}});
        const rootBefore = await roots.findOneByOrFail({id: resource.resourceId});
        const accessBefore = await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4);
        await expect(remove()).rejects.toMatchObject({status: 403});
        expect(await roots.findOneByOrFail({id: resource.resourceId})).toEqual(rootBefore);
        expect(await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4)).toEqual(accessBefore);
    }));

    /**
     * Delete each root through its actual feature owner, remove exact normalized state and retain same-ID
     * foreign-type and legacy-grant sentinels.
     */
    it.each(['event', 'activity', 'packing', 'drivers', 'survey'] as const)('cleans normalized state through the actual %s feature deletion owner', withIntegrationDatabaseFixture(async type => {
        const {owner, resource} = await createResource(type);

        // Packing is the complete normalized-family witness. Every other native
        // adapter still proves its own binding with a target marker and an actual
        // same-UUID root of another type whose marker must survive.
        const sources = type === 'packing' ? await seedSources(resource, owner.id) : undefined;
        const marker = sources ? undefined : await seedCleanupMarker(resource);
        const survivor = await createResource(type === 'survey' ? 'packing' : 'survey', owner, undefined, resource.resourceId);
        const survivorMarker = await seedCleanupMarker(survivor.resource);
        const historical = predecessor.getRepository(EntityPermissions);
        const scope = {entityType: type, entityId: resource.resourceId, audience: 'public' as const};
        await createPredecessorPermissionTables(predecessor);
        try {
            const sentinelId = (await historical.save({...scope, perms: 1})).id;

            // Ownership is the same UUID identity even when Session spelling differs
            // from the native FK; every actual hook retains this positive admission.
            await deleteManagedResource(resource, owner, owner.id.toUpperCase());
            expect(await lifecycle.getRootRepository(AppDataSource.manager, type).findOneBy({id: resource.resourceId})).toBeNull();
            if (sources) await expectSourcesRemoved(resource, sources.group.id, sources.link.id);
            else expect(await AppDataSource.getRepository(PermissionAudiencePolicy).findOneBy({id: marker!.id})).toBeNull();
            expect(await AppDataSource.getRepository(PermissionAudiencePolicy).findOneBy({id: survivorMarker.id})).toMatchObject({id: survivorMarker.id});
            expect(await lifecycle.getRootRepository(AppDataSource.manager, survivor.resource.resourceType).findOneBy({id: survivor.root.id})).not.toBeNull();
            expect(await historical.findBy(scope)).toEqual([expect.objectContaining({id: sentinelId, perms: 1})]);
        } finally {
            await dropPredecessorPermissionTables(predecessor);
        }
    }));

    /**
     * Delete each actual Event-hosted child while clearing its state and retaining the parent and same-ID
     * foreign-type root.
     */
    it.each(['activity', 'drivers', 'packing'] as const)('cleans permission state through the actual Event-hosted %s deletion hook', withIntegrationDatabaseFixture(async type => {
        const parent = await createResource('event');
        const child = await createResource(type, parent.owner, parent.root.id);
        const marker = await seedCleanupMarker(child.resource);
        const survivor = await createResource('survey', parent.owner, undefined, child.root.id);
        const survivorMarker = await seedCleanupMarker(survivor.resource);
        await locked(child.resource, manager => storage.replacePermissionAcceptedPairs(manager, child.resource, [reading]));
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(parent.owner));
        await eventController.deletePreparedEventChild(parent.root.id, type, child.root.id, admission);
        expect(await lifecycle.getRootRepository(AppDataSource.manager, type).findOneBy({id: child.root.id})).toBeNull();
        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).findOneBy({id: marker.id})).toBeNull();
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(child.resource)).toBe(0);
        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).findOneBy({id: survivorMarker.id})).not.toBeNull();
        expect(await AppDataSource.getRepository(Survey).findOneBy({id: survivor.root.id})).not.toBeNull();
        expect(await AppDataSource.getRepository(Event).findOneBy({id: parent.root.id})).not.toBeNull();
    }));

    /**
     * Hold the actual Event root after child relationship discovery, change registration or association and refuse Event-hosted
     * deletion without changing retained sources.
     */
    it.each(['registration', 'relationship'] as const)('refuses Event-hosted Packing deletion after current %s changed', withIntegrationDatabaseFixture(async change => {
        const parent = await createResource('event');
        const child = await createResource('packing', await persistIntegrationProfile(), parent.root.id);
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(child.owner));
        const sources = await seedSources(child.resource, child.owner.id);
        await locked(parent.resource, async manager => {
            await policies.writePermissionDecisions(manager, parent.resource, {kind: 'audience', audience: 'profile'}, [allowRead]);
            await policies.writePermissionDecisions(manager, parent.resource, {kind: 'audience', audience: 'participant'},
                [{capability: 'event.attachments.read', responsibility: 'use', value: 'allow'}]);
        });
        const registrations = AppDataSource.getRepository(EventRegistration);
        const registration = await registrations.save({event: {id: parent.root.id}, profile: {id: child.owner.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const before = await admin.readPermissionAccess([child.resource], PERMISSION_WORD_COUNT * 4);
        const fence = AppDataSource.createQueryRunner();
        let deletion: Promise<void> | undefined;
        let refused: Promise<void> | undefined;
        let waiting: ReturnType<typeof observeQuery> | undefined;
        try {
            await fence.connect();
            await fence.startTransaction();
            await lockEvent(fence.manager, parent.root.id);

            // The guarded command discovers the child's old parent before it attempts this real Event lock.
            waiting = observeQuery((query, parameters) => query.includes('FROM `events`') && query.includes('FOR UPDATE')
                && parameters?.includes(parent.root.id) === true);
            deletion = eventController.deletePreparedEventChild(parent.root.id, 'packing', child.root.id, admission);
            refused = expect(deletion).rejects.toMatchObject(change === 'registration'
                ? {status: 403} : {status: 409, code: 'ENTITY_CONTEXT_CHANGED'});
            await requireQueryAttempt(waiting.reached, deletion);
            if (change === 'registration') await fence.manager.getRepository(EventRegistration).delete(registration.id);
            else await fence.manager.createQueryBuilder().relation(PackingList, 'event').of(child.root.id).set(null);
            await fence.commitTransaction();
            await refused;

            const current = await getListSnapshotRoot('packing', child.root.id);
            expect(current).toMatchObject({id: child.root.id, ownerId: child.owner.id});
            expect(current?.eventId ?? null).toBe(change === 'registration' ? parent.root.id : null);
            expect(await admin.readPermissionAccess([child.resource], PERMISSION_WORD_COUNT * 4)).toEqual(before);
            expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: sources.group.id})).not.toBeNull();
            expect(await AppDataSource.getRepository(PermissionLink).findOneBy({id: sources.link.id})).not.toBeNull();
        } finally {
            try {
                try { if (fence.isTransactionActive) await fence.rollbackTransaction(); }
                finally { await fence.release(); }
            } finally {
                try { await Promise.allSettled([deletion, refused]); }
                finally { waiting?.stop(); }
            }
        }
    }));

    /**
     * Delete an Event with actual child cascades and clear their exact normalized state while retaining same-ID
     * Survey sources.
     */
    it('cleans Event-cascaded children while preserving a different root type with the same UUID', withIntegrationDatabaseFixture(async () => {
        const parent = await createResource('event');
        const children = [];
        for (const type of ['packing', 'drivers', 'activity'] as const) {
            const child = await createResource(type, parent.owner, parent.root.id);
            const sources = await seedSources(child.resource, parent.owner.id);
            await locked(child.resource, manager => storage.replacePermissionAcceptedPairs(manager, child.resource, [reading]));
            children.push({...child, ...sources});
        }
        const first = children[0]!;
        await AppDataSource.getRepository(Survey).save({id: first.root.id, title: 'Surviving same-ID Survey', owner: {id: parent.owner.id}});
        const survey = {resourceType: 'survey' as const, resourceId: first.root.id};
        const surveySources = await seedSources(survey, parent.owner.id);
        await deleteManagedResource(parent.resource, parent.owner);
        for (const child of children) await expectSourcesRemoved(child.resource, child.group.id, child.link.id);
        expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: surveySources.group.id})).not.toBeNull();
        expect(await AppDataSource.getRepository(PermissionLink).findOneBy({id: surveySources.link.id})).not.toBeNull();
    }));

    it('requires each actual Event child to grant ordinary Read and local Delete before cascading', withIntegrationDatabaseFixture(async () => {
        const actor = await persistIntegrationProfile();
        const parent = await createResource('event');
        const child = await createResource('packing', parent.owner, parent.root.id);
        const deletion: PermissionPair = {capability: 'resource.delete', responsibility: 'use'};
        const target = {kind: 'personal' as const, profileId: actor.id};
        await locked(parent.resource, manager => policies.writePermissionDecisions(manager, parent.resource, target,
            [allowRead, {...deletion, value: 'allow'}]), [actor.id]);
        await locked(child.resource, manager => storage.replacePermissionAcceptedPairs(manager, child.resource, [reading, deletion]));

        // The ordinary child writer would accept inherited Delete, but the Event cascade needs independent local consent.
        const actorAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(actor));
        expect((await readPermissionListSettings('packing', child.root.id, actorAdmission)).capabilities.remove).toBe(true);
        await expect(deleteManagedResource(parent.resource, actor)).rejects.toMatchObject({status: 403});
        expect(await AppDataSource.getRepository(Event).countBy({id: parent.root.id})).toBe(1);
        expect(await AppDataSource.getRepository(PackingList).countBy({id: child.root.id})).toBe(1);

        await locked(child.resource, manager => policies.writePermissionDecisions(manager, child.resource, target,
            [{...deletion, value: 'allow'}, {...reading, value: 'deny'}]), [actor.id]);
        await expect(deleteManagedResource(parent.resource, actor)).rejects.toMatchObject({status: 403});
        expect(await AppDataSource.getRepository(PackingList).countBy({id: child.root.id})).toBe(1);

        await locked(child.resource, manager => policies.writePermissionDecisions(manager, child.resource, target,
            [{...reading, value: 'inherit'}]), [actor.id]);
        await deleteManagedResource(parent.resource, actor);
        expect(await AppDataSource.getRepository(Event).countBy({id: parent.root.id})).toBe(0);
        expect(await AppDataSource.getRepository(PackingList).countBy({id: child.root.id})).toBe(0);
    }));

    /**
     * Reject real root deletion with a fixture trigger and verify prior normalized cleanup rolls back with it,
     * including physical identity sentinels.
     */
    it('rolls cleanup back if the owning root deletion fails', withIntegrationDatabaseFixture(async function verifiesDeletionRollback() {
        const {owner, resource} = await createResource();
        const {group, link} = await seedSources(resource, owner.id);
        const uppercase = await seedPhysicalPermissionEvidence({...resource, resourceId: resource.resourceId.toUpperCase()}, owner.id);
        const unsupported = await seedPhysicalPermissionEvidence({...resource, resourceType: 'pácking'}, owner.id);
        const runner = AppDataSource.createQueryRunner();
        let triggerCreated = false;
        try {

            // Own setup as well as behavior: a privilege/setup refusal must still release this runner.
            await runner.connect();
            await runner.query("CREATE TRIGGER permission_test_reject_root_delete BEFORE DELETE ON packing_lists FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'fixture root delete rejection'");
            triggerCreated = true;
            await expect(deleteManagedResource(resource, owner)).rejects.toThrow('fixture root delete rejection');
            expect(await personalPolicy(resource, owner.id)).toBeDefined();
            expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: group.id})).not.toBeNull();
            expect(await AppDataSource.getRepository(PermissionLink).findOneBy({id: link.id})).not.toBeNull();
            for (const evidence of [uppercase, unsupported]) {
                expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: evidence.group.id})).not.toBeNull();
                expect(await AppDataSource.getRepository(PermissionLink).findOneBy({id: evidence.link.id})).not.toBeNull();
                expect(await AppDataSource.getRepository(PermissionLinkPair).countBy({linkId: evidence.link.id})).toBe(1);
            }
            expect(await AppDataSource.getRepository(PackingList).findOneBy({id: resource.resourceId})).not.toBeNull();
        } finally {
            try {

                // Remove only a trigger this fixture proved it created, never a pre-existing same-named object.
                if (triggerCreated) await runner.query('DROP TRIGGER permission_test_reject_root_delete');
            } finally {
                try {
                    if (!runner.isReleased) await runner.release();
                } finally {

                    // A DROP/release failure cannot bypass cleanup of this case's independent retained evidence.
                    for (const evidence of [uppercase, unsupported]) {
                        await AppDataSource.getRepository(PermissionGroup).delete(evidence.group.id);
                        await AppDataSource.getRepository(PermissionLink).delete(evidence.link.id);
                    }
                }
            }
        }
    }));

    /**
     * Delete actual canonical/UUID-case state through the feature owner while retaining unsupported-kind definitions
     * and fixed pairs.
     */
    it('removes canonical and UUID-case state through real deletion while preserving an unsupported kind', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await createResource('packing', undefined, undefined, `abcdef${randomUUID().slice(6)}`);
        const canonical = await seedSources(resource, owner.id);
        const uppercase = await seedPhysicalPermissionEvidence({...resource, resourceId: resource.resourceId.toUpperCase()}, owner.id);
        const unsupported = await seedPhysicalPermissionEvidence({...resource, resourceType: 'pácking'}, owner.id);
        try {
            await deleteManagedResource(resource, owner);
            expect(await AppDataSource.getRepository(PackingList).findOneBy({id: resource.resourceId})).toBeNull();
            for (const removed of [canonical, uppercase]) {
                expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: removed.group.id})).toBeNull();
                expect(await AppDataSource.getRepository(PermissionLink).findOneBy({id: removed.link.id})).toBeNull();
                expect(await AppDataSource.getRepository(PermissionLinkPair).countBy({linkId: removed.link.id})).toBe(0);
            }
            expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: unsupported.group.id})).not.toBeNull();
            expect(await AppDataSource.getRepository(PermissionLink).findOneBy({id: unsupported.link.id})).not.toBeNull();
            expect(await AppDataSource.getRepository(PermissionLinkPair).countBy({linkId: unsupported.link.id})).toBe(1);
        } finally {
            for (const evidence of [uppercase, unsupported]) {
                await AppDataSource.getRepository(PermissionGroup).delete(evidence.group.id);
                await AppDataSource.getRepository(PermissionLink).delete(evidence.link.id);
            }
        }
    }));

    /**
     * Temporarily use binary reference collation and verify managed deletion removes a legitimate mixed-case
     * reference after full offline UUID conversion, then restore physical attributes. The case deadline covers
     * that schema rehearsal as well as deletion; it is not an application latency allowance.
     */
    it('removes legitimate mixed-case references through real deletion on binary-collated storage', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await createResource('packing', undefined, undefined, `abcdef${randomUUID().slice(6)}`);
        const live = await createResource('survey');
        await seedSources(live.resource, live.owner.id);
        const runner = AppDataSource.createQueryRunner();
        try {
            await runner.connect();
            const table = (await runner.getTable('permission_groups'))!;
            const before = await snapshotMigrationDatabase(runner, name => name.startsWith('permission_'));
            const physical = await getMigrationColumnStorage(runner, 'permission_groups', 'resource_id');
            if (!physical) throw new Error('Expected physical resource reference column');
            const original = table.findColumnByName('resource_id')!.clone();

            // The ORM omits attributes matching server defaults. Snapshot actual storage
            // before changing it so restoration explicitly reinstates those attributes.
            original.charset = physical.characterSet ?? undefined;
            original.collation = physical.collation ?? undefined;
            const binary = original.clone();
            binary.charset = 'utf8mb4';
            binary.collation = 'utf8mb4_bin';
            let changed = false;
            let groupId: string | undefined;
            try {

                // The native same-type column change preserves physical rows/attributes.
                // Only this disposable fixture's text comparison is changed temporarily.
                await runner.changeColumn(table, original, binary);
                changed = true;
                const group = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('survey'), ...resource,
                    resourceId: `AbCdEf${resource.resourceId.slice(6)}`, name: 'Mixed-case binary reference'});
                groupId = group.id;
                await migratePermissionIdentityFixture(runner);
                expect((await AppDataSource.getRepository(PermissionGroup).findOneByOrFail({id: groupId})).resourceId)
                    .toBe(resource.resourceId);
                await deleteManagedResource(resource, owner);
                expect(await AppDataSource.getRepository(PackingList).findOneBy({id: resource.resourceId})).toBeNull();
                expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: group.id})).toBeNull();
            } finally {
                try {
                    if (groupId) await AppDataSource.getRepository(PermissionGroup).delete(groupId);
                } finally {

                    // Physical restoration and outer release must still run after fixture-row removal fails.
                    if (changed) {
                        await restorePermissionGroupResourceColumn(runner, before, 'resource_id');
                        const restored = await getMigrationColumnStorage(runner, 'permission_groups', 'resource_id');
                        expect(restored).toEqual(physical);
                        expect(restored).toMatchObject({characterSet: 'ascii', collation: 'ascii_general_ci'});
                        expect(await snapshotMigrationDatabase(runner, name => name.startsWith('permission_'))).toEqual(before);
                    }
                }
            }
        } finally {
            await runner.release();
        }
    }), 30_000);

    /**
     * Reject non-ASCII UUID storage natively, then distinguish a valid other-resource UUID from an accented
     * legacy kind alias. Local canonical policy creation stays valid while selected foreign handles retain
     * their attribution, decisions and lifetimes outside every admitted write.
     */
    it.each(['kind', 'resourceId'] as const)('refuses normalized writes outside the physical %s scope', withIntegrationDatabaseFixture(async malformed => {
        const owner = await persistIntegrationProfile();
        const parent = await createResource('event', owner);
        const {resource} = await createResource('packing', owner, parent.root.id, `abcdef${randomUUID().slice(6)}`);
        const personalRepository = AppDataSource.getRepository(PermissionPersonalPolicy);
        if (malformed === 'resourceId') {

            // Canonical ASCII columns reject malformed physical UUID text before it can become source evidence.
            // This is a native storage refusal, separate from later valid wrong-resource handle isolation.
            const before = await personalRepository.find({order: {id: 'ASC'}});
            await expect(personalRepository.insert({policyData: inlinePolicyData('survey'), ...resource,
                resourceId: `á${resource.resourceId.slice(1)}`, profile: {id: owner.id}, createdBy: 42}))
                .rejects.toBeInstanceOf(QueryFailedError);
            expect(await personalRepository.find({order: {id: 'ASC'}})).toEqual(before);
        }
        const otherResource = malformed === 'resourceId'
            ? (await createResource('packing', owner, parent.root.id)).resource : resource;
        if (malformed === 'resourceId') expect(otherResource.resourceId).not.toBe(resource.resourceId);
        const physical = {...resource, resourceType: malformed === 'kind' ? 'pácking' as EntityType : resource.resourceType,
            resourceId: otherResource.resourceId};
        const personal = await personalRepository.save({policyData: inlinePolicyData('survey'), ...physical, profile: {id: owner.id}, createdBy: 42});
        const audience = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('survey'), ...physical, audience: 'profile'});
        const localPersonalIds: number[] = [];
        const localAudienceIds: number[] = [];
        const {group, link} = await seedPhysicalPermissionEvidence(physical, owner.id);
        await setPolicyCells('personal', personal.id, [{...reading, value: 'allow'}]);
        await setPolicyCells('audience', audience.id, [{...reading, value: 'allow'}]);
        await setPolicyCells('group', group.id, [{...reading, value: 'allow'}]);
        await AppDataSource.getRepository(PermissionGroupMember).insert({groupId: group.id, profileId: owner.id});
        await AppDataSource.getRepository(PermissionAcceptance).insert({...physical, ...reading});
        try {

            // Go through the real admitted reference/root-lock entry. A numeric
            // parent or separately selected group/link ID cannot widen that scope.
            for (const target of [{kind: 'personal', profileId: owner.id}, {kind: 'audience', audience: 'profile'}] as const) {
                if (malformed === 'kind') {
                    await expect(locked(resource, manager => policies.ensurePermissionPolicy(manager, resource, target), [owner.id])).rejects.toThrow();
                    await expect(locked(resource, manager => policies.writePermissionDecisions(manager, resource, target, [{...reading, value: 'deny'}]), [owner.id]))
                        .rejects.toThrow();
                } else {

                    // A distinct canonical UUID is another resource, not an alias that poisons local admission.
                    // Ensure/write selects genuine local rows and must never reuse either foreign numeric handle.
                    const local = await locked(resource, manager => policies.ensurePermissionPolicy(manager, resource, target), [owner.id]);
                    expect(local.kind).toBe(target.kind);
                    expect(local.id).not.toBe(target.kind === 'personal' ? personal.id : audience.id);
                    if (local.kind === 'personal') localPersonalIds.push(local.id);
                    if (local.kind === 'audience') localAudienceIds.push(local.id);
                    await locked(resource, manager => policies.writePermissionDecisions(manager, resource, target, [{...reading, value: 'deny'}]), [owner.id]);
                    expect((await policyCells(local.kind, local.id))[0]).toMatchObject({value: 'deny'});
                }
                await locked(resource, manager => admin.removePermissionPolicy(manager, resource, target), [owner.id]);
            }
            for (const selected of [{kind: 'personal', id: personal.id}, {kind: 'audience', id: audience.id}, {kind: 'group', id: group.id}] as const) {
                await expect(locked(resource, manager => storage.writePreparedPermissionPolicy(manager, selected, compilePermissionPolicy(resource.resourceType, [{...reading, value: 'deny'}])), [owner.id]))
                    .rejects.toThrow();
            }
            await expect(locked(resource, manager => storage.renamePermissionGroup(manager, resource, group.id, 'Changed'))).rejects.toThrow();
            await expect(locked(resource, manager => storage.replacePermissionGroupMembers(manager, resource, group.id, []), [owner.id])).rejects.toThrow();
            await expect(locked(resource, manager => policies.writePermissionGroupDecisions(manager, resource, group.id, [{...reading, value: 'deny'}])))
                .rejects.toThrow();
            await expect(locked(resource, manager => storage.deletePermissionGroup(manager, resource, group.id))).rejects.toThrow();
            await expect(locked(resource, manager => storage.updatePermissionLinkMetadata(manager, resource, link.id, {remainingUses: 99}))).rejects.toThrow();
            await expect(locked(resource, manager => storage.revokePermissionLink(manager, resource, link.id))).rejects.toThrow();
            await expect(locked(resource, manager => storage.decrementPermissionLink(manager, resource, link.id))).rejects.toThrow();
            expect(await storage.readPermissionLinks(resource)).toEqual([]);
            expect(await storage.readPermissionLinkToken(resource, link.id)).toBeNull();

            // Replacement still creates/removes genuine local rows and leaves the
            // other physical reference untouched, rather than importing its prior set.
            await locked(resource, manager => storage.replacePermissionAcceptedPairs(manager, resource, [description]));
            await locked(resource, manager => storage.replacePermissionAcceptedPairs(manager, resource, []));
            expect(await AppDataSource.getRepository(PermissionAcceptance).findBy({resourceId: physical.resourceId}))
                .toEqual([expect.objectContaining({...physical, ...reading})]);
            if (malformed === 'resourceId') {
                expect(await AppDataSource.getRepository(PermissionAcceptance).findBy({resourceId: resource.resourceId})).toEqual([]);
            }
            expect(await AppDataSource.getRepository(PermissionPersonalPolicy).findOneBy({id: personal.id})).toMatchObject({createdBy: 42});
            expect(await AppDataSource.getRepository(PermissionAudiencePolicy).findOneBy({id: audience.id})).not.toBeNull();
            expect(((await policyCells('personal', personal.id))[0] ?? null)).toMatchObject({value: 'allow'});
            expect(((await policyCells('audience', audience.id))[0] ?? null)).toMatchObject({value: 'allow'});
            expect(((await policyCells('group', group.id))[0] ?? null)).toMatchObject({value: 'allow'});
            expect(await AppDataSource.getRepository(PermissionGroupMember).countBy({groupId: group.id, profileId: owner.id})).toBe(1);
            expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: group.id})).not.toBeNull();
            expect(await AppDataSource.getRepository(PermissionLink).findOneBy({id: link.id})).toMatchObject({remainingUses: 1, revoked: false});
            expect(await AppDataSource.getRepository(PermissionLinkPair).countBy({linkId: link.id})).toBe(1);
        } finally {
            await AppDataSource.getRepository(PermissionPersonalPolicy).delete(personal.id);
            await AppDataSource.getRepository(PermissionAudiencePolicy).delete(audience.id);
            if (localPersonalIds.length) await AppDataSource.getRepository(PermissionPersonalPolicy).delete(localPersonalIds);
            if (localAudienceIds.length) await AppDataSource.getRepository(PermissionAudiencePolicy).delete(localAudienceIds);
            await AppDataSource.getRepository(PermissionGroup).delete(group.id);
            await AppDataSource.getRepository(PermissionLink).delete(link.id);
            await AppDataSource.getRepository(PermissionAcceptance).delete({resourceId: resource.resourceId});
            if (physical.resourceId !== resource.resourceId) {
                await AppDataSource.getRepository(PermissionAcceptance).delete({resourceId: physical.resourceId});
            }
        }
    }));

    /**
     * Persist enum-accepted input spellings and use the actual canonical stored audience for ensure/write/removal.
     */
    it.each(['Profile', 'profile '] as const)('uses the actual canonical audience stored by the native enum for input %j', withIntegrationDatabaseFixture(async audience => {
        const {resource} = await createResource();
        const repository = AppDataSource.getRepository(PermissionAudiencePolicy);
        const header = await repository.save({...resource, audience: audience as 'profile', policyData: inlinePolicyData('survey')});
        await setPolicyCells('audience', header.id, [{...reading, value: 'deny'}]);
        const target = {kind: 'audience', audience: 'profile'} as const;
        try {

            // MariaDB's real enum canonicalizes these accepted spellings. The
            // persisted value, not the attempted fixture text, defines this header.
            expect(await repository.findOneBy({id: header.id})).toMatchObject({audience: 'profile'});
            expect(await locked(resource, manager => policies.ensurePermissionPolicy(manager, resource, target)))
                .toEqual({kind: 'audience', id: header.id});
            await locked(resource, manager => policies.writePermissionDecisions(manager, resource, target, [allowRead]));
            expect(((await policyCells('audience', header.id))[0] ?? null)).toMatchObject({value: 'allow'});
            await locked(resource, manager => admin.removePermissionPolicy(manager, resource, target));
            expect(await repository.findOneBy({id: header.id})).toBeNull();
            expect((await policyCells('audience', header.id)).length).toBe(0);
        } finally {
            await repository.delete(header.id);
        }
    }));

    /**
     * Corrupt only retained canonical cells and require each sparse writer to refuse rather than silently replacing
     * invalid evidence.
     */
    it.each(['personal', 'audience', 'group'] as const)('refuses invalid retained canonical cells before a sparse %s writer can replace them', withIntegrationDatabaseFixture(async kind => {
        const {owner, resource} = await createResource();
        const target = kind === 'personal' ? {kind, profileId: owner.id} as const
            : kind === 'audience' ? {kind, audience: 'profile'} as const : null;
        const parent = await locked(resource, async manager => {
            if (kind === 'group') return {kind, id: (await policies.createPermissionGroup(manager, resource, 'Sparse physical source')).id} as const;
            return policies.ensurePermissionPolicy(manager, resource, target!);
        }, [owner.id]);
        const entity = kind === 'personal' ? PermissionPersonalPolicy : kind === 'audience' ? PermissionAudiencePolicy : PermissionGroup;
        const repository = AppDataSource.getRepository<PermissionPersonalPolicy | PermissionAudiencePolicy | PermissionGroup>(entity);
        const invalid = [{...reading, capability: 'resource.read ' as PermissionPair['capability'], value: 'deny' as const},
            {...description, value: 'deny' as const}];
        const data = inlinePolicyData(resource.resourceType);
        data.canonical = {version: 1, cells: invalid.map(cell => [cell.capability, cell.responsibility, cell.value])};
        await repository.update(parent.id as never, {policyData: data});

        // This deliberate canonical-only maintenance corruption is rejected by the fresh writer;
        // ordinary compact reads are governed by their separate compiled-frame contract.
        for (const value of ['inherit', 'allow'] as const) {
            await expect(locked(resource, manager => policies.writePermissionPolicy(manager, resource,
                target ?? {kind: 'group', groupId: String(parent.id)}, [{...description, value: 'allow'}, {...reading, value}]),
            [owner.id])).rejects.toThrow();
            expect(await policyCells(kind, parent.id)).toEqual(invalid);
        }
    }));

    /**
     * Schedule real Event deletion and child relinking in both orders, preserving whichever operation’s held context
     * legitimately commits first.
     */
    it.each(['delete-first', 'relink-first'] as const)('coordinates Event deletion and actual child relinking with %s', withIntegrationDatabaseFixture(async order => {
        const first = await createResource('event');
        const next = await createResource('event', first.owner);
        const child = await createResource('packing', first.owner, first.root.id);
        const {group, link} = await seedSources(child.resource, first.owner.id);
        await locked(child.resource, manager => storage.replacePermissionAcceptedPairs(manager, child.resource, [reading]));

        // Both commands must reach the real Event lock. An independently controlled linker avoids serializing at their actor locks.
        const linker = await persistIntegrationProfile();
        const actor = {profile: linker, auth: {user: linker.user!}};
        const connections = permissionConnectionUses.map(pair => ({...pair, value: 'allow' as const}));
        for (const resource of [child.resource, next.resource]) {
            await locked(resource, manager => policies.writePermissionDecisions(manager, resource,
                {kind: 'personal', profileId: linker.id}, connections), [linker.id]);
        }
        const {editToken} = await readPermissionAssociation(child.resource, actor);
        const draft = {eventId: next.root.id, expectedEventId: first.root.id, editToken};
        if (order === 'delete-first') {
            const held = pauseAfterQuery((query, parameters) => query.includes('FROM `events`')
                && query.includes('FOR UPDATE') && Boolean(parameters?.includes(first.root.id)));
            const deleting = deleteManagedResource(first.resource, first.owner);
            let linking: Promise<unknown> | undefined;
            let attempt: ReturnType<typeof observeQuery> | undefined;
            try {
                await Promise.race([held.reached, deleting.then(() => { throw new Error('Deletion bypassed its real Event lock'); })]);
                attempt = observeQuery((query, parameters) => query.includes('FROM `events`')
                    && query.includes('FOR UPDATE') && Boolean(parameters?.includes(first.root.id)));
                linking = changePermissionAssociation(child.resource, draft, actor);
                const outcomes = Promise.allSettled([deleting, linking]);
                await requireQueryAttempt(attempt.reached, linking);
                held.release();
                const result = await outcomes;
                expect(result[0]).toMatchObject({status: 'fulfilled'});
                expect(result[1]).toMatchObject({status: 'rejected', reason: {status: 404}});
                expect(await AppDataSource.getRepository(PackingList).findOneBy({id: child.root.id})).toBeNull();
                await expectSourcesRemoved(child.resource, group.id, link.id);
            } finally {
                held.release();
                await Promise.allSettled([deleting, ...(linking ? [linking] : [])]);
                attempt?.stop();
                held.stop();
            }
        } else {
            const prepared = Promise.withResolvers<void>();
            const release = Promise.withResolvers<void>();

            /**
             * Hold the actual prepared relink before commit so concurrent parent deletion must wait at the
             * existing Event lock.
             */
            const linking = withPreparedPermissionAssociation(child.resource, draft, actor,
                async function retainRelinkBeforeCommit(manager, context, effect) {
                await applyPreparedPermissionAssociation(manager, context, effect);
                prepared.resolve();
                await release.promise;
                return true;
            });

            // A precommit failure must reject arrival rather than strand this held fixture callback.
            void linking.catch(prepared.reject);
            let deleting: Promise<void> | undefined;
            let attempt: ReturnType<typeof observeQuery> | undefined;
            try {
                await prepared.promise;
                attempt = observeQuery((query, parameters) => query.includes('FROM `events`')
                    && query.includes('FOR UPDATE') && Boolean(parameters?.includes(first.root.id)));
                deleting = deleteManagedResource(first.resource, first.owner);
                const outcomes = Promise.allSettled([linking, deleting]);
                await requireQueryAttempt(attempt.reached, deleting);
                release.resolve();
                expect(await outcomes).toEqual([{status: 'fulfilled', value: true}, {status: 'fulfilled', value: undefined}]);
                expect(await AppDataSource.getRepository(PackingList).findOneByOrFail({id: child.root.id}))
                    .toMatchObject({eventId: next.root.id});
                expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: group.id})).not.toBeNull();
                expect(await AppDataSource.getRepository(PermissionLink).findOneBy({id: link.id})).not.toBeNull();
                expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(child.resource)).toBe(0);
            } finally {
                release.resolve();
                await Promise.allSettled([linking, ...(deleting ? [deleting] : [])]);
                attempt?.stop();
            }
        }
        expect(await AppDataSource.getRepository(Event).findOneBy({id: next.root.id})).not.toBeNull();
    }));

});
