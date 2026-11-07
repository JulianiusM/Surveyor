import type {TestValueCallback, TestVoidCallback, TestValueFactory} from '../../src/types/TestTypes';
import type {TestPermissionStorageHandles} from '../../src/types/TestPermissionTypes';
import type {TestResourceReferenceRow} from '../../src/types/TestDomainTypes';
import type {EntityManager, QueryRunner} from 'typeorm';
import {QueryFailedError} from 'typeorm';
import type {PermissionCell} from '../../src/types/PermissionDraftTypes';
import type {PermissionCompiledSourceRow} from '../../src/types/PermissionCompiledTypes';
import type {PermissionPair, PermissionResourceReference} from '../../src/types/PermissionPolicyTypes';
import type {PermissionCellParent, PermissionHeaderTarget, PermissionStoredDecision} from '../../src/types/PermissionStorageTypes';
import type {EntityType} from '../../src/types/UtilTypes';
import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import * as activityController from '../../src/backend/controller/activityController';
import * as driversController from '../../src/backend/controller/driversController';
import * as eventController from '../../src/backend/controller/eventController';
import * as packingController from '../../src/backend/controller/packingController';
import * as surveyController from '../../src/backend/controller/surveyController';
import {AddPermissionStorage1793923200000} from '../../src/backend/migrations/1793923200000-AddPermissionStorage';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {getMigrationColumnStorage} from '../../src/backend/modules/database/utils/migration-helper';
import {NumericProfileBase} from '../../src/backend/modules/database/entities/abstract/Base';
import {NumericBase, TrackedBase, UuidBase} from '../../src/backend/modules/database/entities/abstract/TrackedBase';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import {Survey} from '../../src/backend/modules/database/entities/surveys/Survey';
import {EntityPermissions} from '../../src/backend/modules/database/entities/permissions/EntityPermissions';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {PermissionAudiencePolicy} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../../src/backend/modules/database/entities/permissions/PermissionGroupMember';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {PermissionLink} from '../../src/backend/modules/database/entities/permissions/PermissionLink';
import {PermissionLinkPair} from '../../src/backend/modules/database/entities/permissions/PermissionLinkPair';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {Session} from '../../src/backend/modules/database/entities/session/Session';
import * as admin from '../../src/backend/modules/database/services/EntityAdminService';
import * as lifecycle from '../../src/backend/modules/database/services/EntityLifecycleService';
import * as storage from '../../src/backend/modules/database/services/PermissionStorageService';
import {readCompiledPermissionSources} from '../../src/backend/modules/database/services/PermissionSourceService';
import * as policies from '../../src/backend/modules/permissions/policies';
import {compilePermissionPolicy, PERMISSION_WORD_COUNT} from '../../src/backend/modules/permissions/compilation';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import * as driverService from '../../src/backend/modules/database/services/DriverService';
import * as activityService from '../../src/backend/modules/database/services/ActivityService';
import * as packingService from '../../src/backend/modules/database/services/PackingService';
import * as surveyService from '../../src/backend/modules/database/services/SurveyService';
import * as userService from '../../src/backend/modules/database/services/UserService';
import {changeEntityEvent} from '../../src/backend/modules/event/linkage';
import {archiveEntity} from '../../src/backend/modules/entityArchival';
import * as identity from '../../src/backend/modules/identity';
import {cleanupOrphanPermissionState, runPermissionCleanup} from '../../src/backend/modules/permissions/cleanup';
import {generateUniqueToken} from '../../src/backend/modules/lib/util';
import {PERM} from '../../src/backend/modules/lib/permissions';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture} from '../support/database';
import {withPermissionIdentityTextStorage} from '../support/permissionIdentityStorage';
import {isProfileReferenceDiscoveryQuery, isSharedLockQuery, observeQuery, pauseAfterQuery, requireQueryAttempt} from '../support/queryScheduling';
import {readPrimaryKeyColumns} from '../support/migrationSnapshot';

const reading: PermissionPair = {capability: 'resource.read', responsibility: 'use'};
const description: PermissionPair = {capability: 'description.read', responsibility: 'use'};
const allowRead: PermissionCell = {...reading, value: 'allow'};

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
        case 'event': await eventController.removeEvent(resource.resourceId, actor); break;
        case 'activity': await activityController.deleteActivityPlan(resource.resourceId, actor); break;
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

/** Populate every ordinary source family through production DBAL on the actual root transaction. */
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
    const group = await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('survey'), ...reference, name: `Physical evidence ${randomUUID()}`});
    const link = await AppDataSource.getRepository(PermissionLink).save({...reference, token: generateUniqueToken(), issuerProfileId,
        remainingUses: 1, expiresAt: null, revoked: false});
    await AppDataSource.getRepository(PermissionLinkPair).insert({linkId: link.id, ...reading});
    return {group, link};
}

describe('canonical permission persistence', () => {
    beforeAll(async () => {
        await initializeIntegrationDatabase();
        const runner = AppDataSource.createQueryRunner();
        await runner.connect();
        try {
            await new AddPermissionStorage1793923200000().up(runner);
        } finally {
            await runner.release();
        }
    });
    beforeEach(drainIntegrationDatabaseFixtures);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(async () => {
        await drainIntegrationDatabaseFixtures();
        await closeIntegrationDatabase();
    });

    it('preserves separate numeric policy namespaces, creator attribution and empty personal headers', async () => {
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
    });

    it('rejects missing/wrong subjects and missing roots instead of broadening storage predicates', async () => {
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
    });

    it('uses inherited bases and owner-first real SQL keys without adding surrogate tuple IDs', async () => {
        expect(PermissionPersonalPolicy.prototype instanceof NumericBase).toBe(true);
        expect(PermissionPersonalPolicy.prototype instanceof NumericProfileBase).toBe(false);
        expect(PermissionAudiencePolicy.prototype instanceof NumericBase).toBe(true);
        for (const entity of [PermissionGroup, PermissionLink]) expect(entity.prototype instanceof UuidBase).toBe(true);
        for (const entity of [PermissionGroupMember, PermissionAcceptance, PermissionLinkPair]) expect(entity.prototype instanceof TrackedBase).toBe(true);
        const expectedKeys = new Map([
            ['permission_group_members', ['group_id', 'profile_id']],
            ['permission_acceptances', ['resource_type', 'resource_id', 'capability', 'responsibility']],
            ['permission_link_pairs', ['link_id', 'capability', 'responsibility']],
        ]);
        const runner = AppDataSource.createQueryRunner();
        await runner.connect();
        try {
            for (const [name, keys] of expectedKeys) {
                const table = (await runner.getTable(name))!;
                expect(table.primaryColumns).toHaveLength(keys.length);
                expect(new Set(table.primaryColumns.map(column => column.name))).toEqual(new Set(keys));
                expect(await readPrimaryKeyColumns(runner, name)).toEqual(keys);
                expect(table.findColumnByName('id')).toBeUndefined();
                expect(table.findColumnByName('created_at')).toMatchObject({type: 'timestamp', precision: 6, isNullable: false});
                expect(table.findColumnByName('updated_at')).toMatchObject({type: 'timestamp', precision: 6, isNullable: false,
                    onUpdate: 'CURRENT_TIMESTAMP(6)'});
            }
            expect(await runner.hasTable('permission_associations')).toBe(false);
            expect(await runner.hasTable('permission_policies')).toBe(false);
            for (const name of ['permission_personal_policies', 'permission_audience_policies', 'permission_groups']) {
                const table = (await runner.getTable(name))!;
                expect(table.findColumnByName('policy_json')).toMatchObject({isNullable: false});
                expect(table.findColumnByName('policy_layout')).toMatchObject({type: 'varchar', length: '64', isNullable: false});
                for (const value of ['allow', 'deny']) {
                    expect(table.findColumnByName('policy_' + value)).toMatchObject({type: 'longblob', isNullable: false});
                }
            }
            for (const name of ['permission_personal_decisions', 'permission_audience_decisions', 'permission_group_decisions']) {
                expect(await runner.hasTable(name)).toBe(false);
            }
        } finally {
            await runner.release();
        }
    });

    it('rejects NULL in all thirteen required policy positions without changing stored authority', async () => {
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
    }, 30_000);

    it('keeps SQL subject uniqueness and rejects duplicate or invalid canonical cells before persistence', async () => {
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
    });

    it('serializes concurrent sparse writes through the existing source owner without losing independent cells', async () => {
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
    });

    it('preserves the existing Profile FK update/delete behavior without cascading a creator lifecycle into links', async () => {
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
    });

    it('preserves unchanged membership/accepted-pair creation times when replacing sets', async () => {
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
    });

    it('retains and removes exact accepted tuples even when their former delimiter keys collide', async () => {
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
    });

    it('round-trips exact UTF-8 acceptance and link identities through actual ORM binary mappings', async () => {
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
    });

    it('rejects cross-root group/link operations and missing membership references before replacement', async () => {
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
    });

    it.each(['utf8mb4_general_ci', 'utf8mb4_bin'] as const)('preserves Group and Link UUID values on %s storage', async function preservesPermissionUuidStorage(collation) {
        // One physical fixture serves all admission, read/write and adverse cases for this encoding.
        // Existing suite preparation and the fixture's exact restoration replace per-assertion schema resets.
        await withPermissionIdentityTextStorage(async function exerciseUuidStorage() {
            const {owner, resource} = await createResource();
            const {group, link} = await seedSources(resource, owner.id);
            const groupId = `ABCDEF${group.id.slice(6).toUpperCase()}`;
            const linkId = `ABCDEF${link.id.slice(6).toUpperCase()}`;
            try {
                // ORM PK writes expose a legitimate retained uppercase spelling; real FK cascades
                // govern the direct memberships/pairs without rewriting any unrelated fixture row.
                await AppDataSource.getRepository(PermissionGroup).update(group.id, {id: groupId});
                await AppDataSource.getRepository(PermissionLink).update(link.id, {id: linkId});
                for (const selected of [groupId, groupId.toLowerCase()]) {
                    await locked(resource, async function updateSelectedGroup(manager) {
                        await storage.renamePermissionGroup(manager, resource, selected, 'Same UUID Group');
                        await storage.replacePermissionGroupMembers(manager, resource, selected, [owner.id]);
                        await policies.writePermissionGroupDecisions(manager, resource, selected, [{...description, value: 'allow'}]);
                        const current = await storage.readPermissionGroupPolicyForWrite(manager, resource, selected, PERMISSION_WORD_COUNT * 4);
                        expect(current.parent).toEqual({kind: 'group', id: groupId});
                        expect(current.canonical.cells).toEqual(expect.arrayContaining([allowRead, {...description, value: 'allow'}]));
                        // A direct prepared Group write must resolve the same physical parent too.
                        await storage.writePreparedPermissionPolicy(manager, {kind: 'group', id: selected},
                            compilePermissionPolicy(resource.resourceType, current.canonical.cells));
                    }, [owner.id]);
                }
                expect(await AppDataSource.getRepository(PermissionGroup).findOneByOrFail({id: groupId})).toMatchObject({id: groupId, name: 'Same UUID Group'});
                for (const selected of [linkId, linkId.toLowerCase()]) {
                    expect(await storage.readPermissionLinkToken(resource, selected)).toBe(link.token);
                    await locked(resource, async function updateSelectedLink(manager) {
                        expect(await storage.readCurrentPermissionLinkToken(manager, resource, selected)).toBe(link.token);
                        await storage.updatePermissionLinkMetadata(manager, resource, selected, {remainingUses: 3});
                        expect(await storage.decrementPermissionLink(manager, resource, selected)).toBe(true);
                    });
                }
                expect(await storage.readPermissionLinks(resource)).toEqual([expect.objectContaining({id: linkId,
                    remainingUses: 2, pairs: [reading]})]);
                expect(await storage.readPermissionLinkToken(resource, randomUUID())).toBeNull();

                if (collation === 'utf8mb4_general_ci') {
                    const malformedGroup = `À${groupId.slice(1)}`;
                    const members = AppDataSource.getRepository(PermissionGroupMember);
                    try {
                        // A physically resolving FK still needs the selected Group's actual UUID value.
                        await members.update({groupId}, {groupId: malformedGroup});
                        expect(await members.findBy({groupId})).toEqual([expect.objectContaining({groupId: malformedGroup})]);
                        await expect(locked(resource, manager => storage.replacePermissionGroupMembers(manager, resource, groupId, [owner.id]), [owner.id]))
                            .rejects.toBeInstanceOf(storage.PermissionStorageScopeError);
                    } finally {
                        await members.update({groupId: malformedGroup}, {groupId});
                    }
                    const malformedChild = `À${linkId.slice(1)}`;
                    const pairs = AppDataSource.getRepository(PermissionLinkPair);
                    try {
                        // The real CI FK still resolves, but its malformed logical ID cannot erase a fixed operation.
                        await pairs.update({linkId}, {linkId: malformedChild});
                        expect(await pairs.findBy({linkId})).toEqual([expect.objectContaining({linkId: malformedChild})]);
                        await expect(storage.readPermissionLinks(resource)).rejects.toBeInstanceOf(storage.PermissionStorageScopeError);
                        await expect(locked(resource, manager => storage.readCurrentPermissionLinks(manager, resource)))
                            .rejects.toBeInstanceOf(storage.PermissionStorageScopeError);
                    } finally {
                        await pairs.update({linkId: malformedChild}, {linkId});
                    }
                    expect(await storage.readPermissionLinks(resource)).toEqual([expect.objectContaining({id: linkId, pairs: [reading]})]);
                }

                // SQL collation cannot turn malformed external text into another Group's state or a Link secret.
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
                expect(await AppDataSource.getRepository(PermissionGroup).findOneByOrFail({id: groupId})).toMatchObject({name: 'Same UUID Group'});
                expect(await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: linkId})).toMatchObject({remainingUses: 2, revoked: false});
                expect(await AppDataSource.getRepository(PermissionLink).countBy(resource)).toBe(1);

                if (collation === 'utf8mb4_bin') {
                    // Distinct binary spellings are corrupt duplicate owners, never an arbitrary selected winner.
                    await AppDataSource.getRepository(PermissionGroup).insert({...resource, id: groupId.toLowerCase(),
                        name: 'Competing physical Group', policyData: inlinePolicyData(resource.resourceType)});
                    await AppDataSource.getRepository(PermissionLink).insert({...resource, id: linkId.toLowerCase(), token: generateUniqueToken(),
                        issuerProfileId: owner.id, remainingUses: 99, revoked: false});
                    await expect(locked(resource, manager => storage.renamePermissionGroup(manager, resource, groupId, 'Must refuse ambiguity')))
                        .rejects.toBeInstanceOf(storage.PermissionStorageScopeError);
                    await expect(locked(resource, manager => storage.writePreparedPermissionPolicy(manager, {kind: 'group', id: groupId},
                        compilePermissionPolicy(resource.resourceType, [])))).rejects.toBeInstanceOf(storage.PermissionStorageScopeError);
                    await expect(storage.readPermissionLinkToken(resource, linkId)).rejects.toBeInstanceOf(storage.PermissionStorageScopeError);
                    await expect(storage.readPermissionLinks(resource)).rejects.toBeInstanceOf(storage.PermissionStorageScopeError);
                    await expect(locked(resource, manager => storage.updatePermissionLinkMetadata(manager, resource, linkId, {remainingUses: 1})))
                        .rejects.toBeInstanceOf(storage.PermissionStorageScopeError);
                    await AppDataSource.getRepository(PermissionGroup).delete(groupId.toLowerCase());
                    await AppDataSource.getRepository(PermissionLink).delete(linkId.toLowerCase());
                }
                await locked(resource, async function finishSelectedRecords(manager) {
                    await storage.revokePermissionLink(manager, resource, linkId.toLowerCase());
                    await storage.deletePermissionGroup(manager, resource, groupId.toLowerCase());
                });
                expect(await AppDataSource.getRepository(PermissionGroupMember).countBy({groupId})).toBe(0);
                expect(await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: linkId})).toMatchObject({id: linkId, revoked: true});
            } finally {
                // Remove only this fixture's Root through its actual cleanup/deletion owner before exact restoration.
                await deleteManagedResource(resource, owner);
            }
        }, collation, [PermissionGroup, PermissionLink]);
    }, 30_000);

    it('clears optional selection through the actual guarded relationship feature and preserves unchanged Event edits', async () => {
        const {owner, root, resource} = await createResource();
        const first = await createResource('event', owner);
        const next = await createResource('event', owner);
        const actor = {profile: owner, auth: {user: owner.user!}};
        await changeEntityEvent('packing', root, {eventId: first.root.id, expectedEventId: null}, actor);
        await locked(resource, manager => storage.replacePermissionAcceptedPairs(manager, resource, [reading]));
        await changeEntityEvent('packing', root, {eventId: first.root.id, expectedEventId: null}, actor);
        expect(await AppDataSource.getRepository(PermissionAcceptance).findBy(resource)).toEqual([expect.objectContaining(reading)]);
        await expect(changeEntityEvent('packing', root, {eventId: next.root.id, expectedEventId: first.root.id}, actor,
            undefined, undefined, {prepare: async function rejectReceipt() { throw new Error('Reject before commit'); }}))
            .rejects.toThrow('Reject before commit');
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(resource)).toBe(1);
        expect((await AppDataSource.getRepository(PackingList).findOneByOrFail({id: root.id})).eventId).toBe(first.root.id);
        await changeEntityEvent('packing', root, {eventId: next.root.id, expectedEventId: first.root.id}, actor);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(resource)).toBe(0);
        await changeEntityEvent('packing', root, {eventId: first.root.id, expectedEventId: next.root.id}, actor);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(resource)).toBe(0);
        await locked(resource, manager => storage.replacePermissionAcceptedPairs(manager, resource, [description]));
        await changeEntityEvent('packing', root, {eventId: null, expectedEventId: first.root.id}, actor);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(resource)).toBe(0);
    });

    it('limits real relink resets to exact resource kinds and retains UUID-case equivalence atomically', async () => {
        const {owner, root, resource} = await createResource('packing', undefined, undefined, `abcdef${randomUUID().slice(6)}`);
        const first = await createResource('event', owner);
        const next = await createResource('event', owner);
        const actor = {profile: owner, auth: {user: owner.user!}};
        const repository = AppDataSource.getRepository(PermissionAcceptance);
        await changeEntityEvent('packing', root, {eventId: first.root.id, expectedEventId: null}, actor);
        // The supported case-only spelling belongs to this root. The accented kind
        // remains separate evidence even though ordinary MariaDB equality matches it.
        await repository.insert([{...resource, resourceId: resource.resourceId.toUpperCase(), ...reading},
            {...resource, resourceType: 'pácking' as EntityType, ...description}]);
        try {
            await changeEntityEvent('packing', root, {eventId: first.root.id, expectedEventId: null}, actor);
            expect(await repository.findBy({resourceId: root.id})).toHaveLength(2);
            await expect(changeEntityEvent('packing', root, {eventId: next.root.id, expectedEventId: first.root.id}, actor,
                undefined, undefined, {prepare: async function rejectReceipt() { throw new Error('Reject physical reset before commit'); }}))
                .rejects.toThrow('Reject physical reset before commit');
            expect(await repository.findBy({resourceId: root.id})).toHaveLength(2);
            expect((await AppDataSource.getRepository(PackingList).findOneByOrFail({id: root.id})).eventId).toBe(first.root.id);

            await changeEntityEvent('packing', root, {eventId: next.root.id, expectedEventId: first.root.id}, actor);
            expect(await repository.findBy({resourceId: root.id}))
                .toEqual([expect.objectContaining({resourceType: 'pácking', ...description})]);
        } finally {
            await repository.delete({resourceId: root.id});
        }
    });

    it('keeps permanent link definitions, issuer identity and accepted personal grants after issuer deletion', async () => {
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
    });

    it('composes a combined policy/member Save with actual Profile transfer and retains definitions after deactivation', async () => {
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
        const transfer = identity.migrateProfile(recipient.user!.id, token, async cleanup => {
            entered.resolve();
            await release.promise;
            return cleanup;
        });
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
        const actor = {profile: transferred!, auth: {user: recipient.user!}} as Parameters<typeof identity.deactivateProfile>[1];
        await identity.deactivateProfile({name: transferred!.name}, actor);
        await runPermissionCleanup();
        expect(await userService.getProfileById(guest.profile.id)).toMatchObject({id: guest.profile.id, userId: null, guestId: null});
        expect(await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: link.id}))
            .toMatchObject({issuerProfileId: guest.profile.id, token: link.token, remainingUses: 1});
        expect(await AppDataSource.getRepository(PermissionLinkPair).findBy({linkId: link.id})).toEqual([expect.objectContaining(reading)]);
    });

    it('commits both Profile-default editing and a multi-batch membership Save through the existing owner order', async () => {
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
        const defaultEdit = userService.withUserTransaction(manager => identity.updateProfile({isDefault: true},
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
    }, 30_000);

    it('retains only minimal current Profile facts through the existing identity reference owner', async () => {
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
    });

    it('commits reciprocal multi-owner Saves with the same numeric User then UUID Guest order', async () => {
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
        const writes = Promise.all(roots.map(({resource}, index) => locked(resource, async manager => {
            const group = await policies.createPermissionGroup(manager, resource, 'Reciprocal owner set');
            await storage.replacePermissionGroupMembers(manager, resource, group.id, [...profileIds].reverse());
            await policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: accounts[index].id}, [allowRead]);
            return group;
        }, index === 0 ? profileIds : [...profileIds].reverse())));
        try {
            await requireQueryAttempt(discovery.reached, writes);
            discovery.release();
            const groups = await writes;
            expect(byRunner.size).toBe(2);
            for (const order of byRunner.values()) expect(order).toEqual(expectedOwners);
            for (const group of groups) expect(await AppDataSource.getRepository(PermissionGroupMember).countBy({groupId: group.id})).toBe(4);
        } finally {
            discovery.release();
            await Promise.allSettled([writes]);
            discovery.stop();
            observer.mockRestore();
        }
    });

    it('rejects an entire combined Save when discovery moves to an unplanned owner before any permission writes', async () => {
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
            await identity.migrateProfile(recipient.user!.id, token, async cleanup => cleanup);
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
    });

    it('rolls back personal cells, membership, group metadata and link metadata on the one entry-owned transaction', async () => {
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
    });

    it('retains the existing Session lock before reference owners and the root on the same real connection', async () => {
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
    });

    it('rejects a valid scalar policy or group identity belonging to another admitted root', async () => {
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
    });

    it('rejects late root/FK transactions and omitted current or proposed Profile references without replacement', async () => {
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
    });

    it('commits different-resource personal policies sharing a detached Profile without upgrading its shared lock', async () => {
        const subject = await AppDataSource.getRepository(Profile).save({id: randomUUID(), name: 'Detached shared policy subject'});
        const first = await createResource();
        const second = await createResource();
        const held = pauseAfterQuery((query, parameters) => query.includes('FROM `profiles`') && isSharedLockQuery(query)
            && parameters?.includes(subject.id) === true, 2);
        const writes = Promise.all([first.resource, second.resource].map(resource => locked(resource,
            manager => policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: subject.id}, [allowRead]), [subject.id])));
        try {
            // Both real transactions retain their Profile S lock before either header
            // lookup. A joined FOR UPDATE would now create a reproducible S→X cycle.
            await requireQueryAttempt(held.reached, writes);
            held.release();
            await writes;
        } finally {
            held.release();
            await Promise.allSettled([writes]);
            held.stop();
        }
        expect(await personalPolicy(first.resource, subject.id)).toBeDefined();
        expect(await personalPolicy(second.resource, subject.id)).toBeDefined();
    });

    it('rejects transfer to an unplanned owner after real Profile reference discovery without exposing stale facts', async () => {
        const guest = await userService.createGuest('Unplanned reference owner');
        const recipient = await persistIntegrationProfile();
        const token = await userService.generateMigrationToken(guest.profile.id);
        const discovery = pauseAfterQuery((query, parameters) => isProfileReferenceDiscoveryQuery(query)
            && parameters?.includes(guest.profile.id) === true);
        const referenceLock = userService.withUserTransaction(manager => userService.lockProfileReferences(manager, [guest.profile.id]));
        try {
            await requireQueryAttempt(discovery.reached, referenceLock);
            await identity.migrateProfile(recipient.user!.id, token, async cleanup => cleanup);
            discovery.release();
            await expect(referenceLock).rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'unplanned-owner'});
        } finally {
            discovery.release();
            await Promise.allSettled([referenceLock]);
            discovery.stop();
        }
        expect(await userService.getProfileById(guest.profile.id)).toMatchObject({userId: recipient.user!.id, guestId: null});
    });

    it('revalidates transfer to an already planned owner using current facts rather than a stale discovery snapshot', async () => {
        const guest = await userService.createGuest('Already planned reference owner');
        const recipient = await persistIntegrationProfile();
        const token = await userService.generateMigrationToken(guest.profile.id);
        const discovery = pauseAfterQuery((query, parameters) => isProfileReferenceDiscoveryQuery(query)
            && parameters?.includes(guest.profile.id) === true);
        const referenceLock = userService.withUserTransaction(manager => userService.lockProfileReferences(manager,
            [guest.profile.id, recipient.id]));
        try {
            await requireQueryAttempt(discovery.reached, referenceLock);
            await identity.migrateProfile(recipient.user!.id, token, async cleanup => cleanup);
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
    });

    it('commits a combined Save after a real User-to-User Profile transfer between discovery and locks', async () => {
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
            await expect(identity.migrateProfile(recipient.user!.id, token, async cleanup => cleanup)).resolves.toBe('none');
            discovery.release();
            await save;
        } finally {
            discovery.release();
            await Promise.allSettled([save]);
            discovery.stop();
        }
        expect(await AppDataSource.getRepository(PermissionGroupMember).countBy({groupId: group.id})).toBe(3);
        expect(await personalPolicy(resource, source.id)).toBeDefined();
    });

    it('rolls personal writes and finite-use accounting back together, without reversing revocation or fixed pairs', async () => {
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
    });

    it('returns minimal recipient facts without roster, other personal policies, link tokens or Profile credentials', async () => {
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
    });

    it('keeps one coherent reader snapshot when a real concurrent writer replaces headers and group cells', async () => {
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
        const runnerFactory = vi.spyOn(AppDataSource, 'createQueryRunner').mockImplementation(mode => {
            const runner = realCreateRunner(mode);
            if (!selectedReader) {
                selectedReader = true;
                const realQuery = runner.query.bind(runner);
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
    });

    it('reads current facts on the supplied locked manager despite its older repeatable-read snapshot', async () => {
        const {owner, resource} = await createResource();
        const {group, link} = await seedSources(resource, owner.id);
        const original = await personalPolicy(resource, owner.id);
        const supplied = AppDataSource.createQueryRunner();
        await supplied.connect();
        await supplied.startTransaction('REPEATABLE READ');
        try {
            // Pin a real old consistent snapshot before a different source transaction commits.
            expect((await policyCells('personal', original.id, supplied.manager))[0])
                .toMatchObject({value: 'allow'});
            await locked(resource, async manager => {
                await policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: owner.id}, [{...reading, value: 'deny'}]);
                await policies.writePermissionGroupDecisions(manager, resource, group.id, [{...reading, value: 'deny'}]);
                await policies.ensurePermissionPolicy(manager, resource, {kind: 'audience', audience: 'guest'});
                await storage.updatePermissionLinkMetadata(manager, resource, link.id, {remainingUses: 9});
            }, [owner.id]);
            expect((await policyCells('personal', original.id, supplied.manager))[0])
                .toMatchObject({value: 'allow'});
            const current = await admin.readCurrentPermissionAccess(supplied.manager, resource, PERMISSION_WORD_COUNT * 4);
            expect(current.personal.find(policy => policy.target.kind === 'personal' && policy.target.profileId === owner.id)?.decisions)
                .toEqual([{...reading, value: 'deny'}]);
            expect(current.groups).toMatchObject([{id: group.id, decisions: [{...reading, value: 'deny'}]}]);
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
            if (supplied.isTransactionActive) await supplied.rollbackTransaction();
            await supplied.release();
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
    });

    it('reads current personal and membership inputs for a Profile created after the supplied snapshot', async () => {
        const {owner, resource} = await createResource();
        const {group} = await seedSources(resource, owner.id);
        const supplied = AppDataSource.createQueryRunner();
        await supplied.connect();
        await supplied.startTransaction('REPEATABLE READ');
        try {
            // Pin the transaction before the recipient exists. A current permission read
            // must not use an ordinary Profile snapshot to discard that recipient later.
            expect(await supplied.manager.getRepository(Profile).findOneByOrFail({id: owner.id})).toMatchObject({id: owner.id});
            const recipient = await persistIntegrationProfile();
            await locked(resource, async manager => {
                await storage.replacePermissionGroupMembers(manager, resource, group.id, [owner.id, recipient.id]);
                await policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: recipient.id}, [allowRead]);
            }, [owner.id, recipient.id]);
            expect(await supplied.manager.getRepository(Profile).findOneBy({id: recipient.id})).toBeNull();
            const current = await admin.readCurrentPermissionAccess(supplied.manager, resource, PERMISSION_WORD_COUNT * 4);
            expect(current.personal.find(policy => policy.target.kind === 'personal' && policy.target.profileId === recipient.id)?.decisions).toEqual([allowRead]);
            expect(current.groups).toMatchObject([{id: group.id, decisions: [allowRead]}]);
            expect(current.groups.find(candidate => candidate.id === group.id)?.memberProfileIds).toContain(recipient.id);
            await supplied.commitTransaction();
        } finally {
            if (supplied.isTransactionActive) await supplied.rollbackTransaction();
            await supplied.release();
        }
    });

    it('keeps exact root-type/UUID boundaries beyond a read batch and adopts Survey generic policy storage', async () => {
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
        const extra = await AppDataSource.getRepository(PackingList).save(Array.from({length: 102}, () => ({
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
    });

    it.each(['activity', 'packing', 'drivers', 'survey'] as const)('refuses a captured %s deletion after the held owner changed', async type => {
        const {owner, resource} = await createResource(type);
        const nextOwner = await persistIntegrationProfile();
        await seedSources(resource, owner.id);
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
                const captured = await packingService.getPackingListById(resource.resourceId);
                remove = () => packingController.deleteEntity(captured!, actor);
                break;
            }
            case 'drivers': {
                const captured = await driverService.getDriversListById(resource.resourceId);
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
    });

    it.each(['event', 'activity', 'packing', 'drivers', 'survey'] as const)('cleans normalized state through the actual %s feature deletion owner', async type => {
        const {owner, resource} = await createResource(type);
        const {group, link} = await seedSources(resource, owner.id);
        const personal = await personalPolicy(resource, owner.id);
        const audience = await AppDataSource.getRepository(PermissionAudiencePolicy).findOneByOrFail({...resource, audience: 'profile'});
        await AppDataSource.getRepository(EntityPermissions).save({entityType: type, entityId: resource.resourceId, audience: 'public', perms: 1});
        // Ownership is the same UUID identity even when Session spelling differs
        // from the native FK; every actual hook retains this positive admission.
        await deleteManagedResource(resource, owner, owner.id.toUpperCase());
        expect(await lifecycle.getRootRepository(AppDataSource.manager, type).findOneBy({id: resource.resourceId})).toBeNull();
        await expectSourcesRemoved(resource, group.id, link.id);
        expect((await policyCells('personal', personal.id)).length).toBe(0);
        expect((await policyCells('audience', audience.id)).length).toBe(0);
        expect(await AppDataSource.getRepository(EntityPermissions).countBy({entityType: type, entityId: resource.resourceId})).toBe(1);
    });

    it.each(['activity', 'drivers', 'packing'] as const)('cleans permission state through the actual Event-hosted %s deletion hook', async type => {
        const parent = await createResource('event');
        const child = await createResource(type, parent.owner, parent.root.id);
        const {group, link} = await seedSources(child.resource, parent.owner.id);
        await locked(child.resource, manager => storage.replacePermissionAcceptedPairs(manager, child.resource, [reading]));
        const actor = {profile: parent.owner, auth: {user: parent.owner.user!}};
        await eventController.deleteEventChild(parent.root.id, type, child.root.id, actor);
        expect(await lifecycle.getRootRepository(AppDataSource.manager, type).findOneBy({id: child.root.id})).toBeNull();
        await expectSourcesRemoved(child.resource, group.id, link.id);
        expect(await AppDataSource.getRepository(Event).findOneBy({id: parent.root.id})).not.toBeNull();
    });

    it.each(['registration', 'relationship'] as const)('refuses Event-hosted Packing deletion after current %s changed', async change => {
        const parent = await createResource('event');
        const child = await createResource('packing', await persistIntegrationProfile(), parent.root.id);
        const actor = {profile: child.owner, auth: {user: child.owner.user!}};
        const sources = await seedSources(child.resource, child.owner.id);
        await AppDataSource.getRepository(EntityPermissions).save({entityType: 'event', entityId: parent.root.id,
            audience: 'public', perms: PERM.ACCESS_ITEMS});
        const registrations = AppDataSource.getRepository(EventRegistration);
        const registration = await registrations.save({event: {id: parent.root.id}, profile: {id: child.owner.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        // Pause the real post-discovery child read before its current root lock.
        // The former host admission cannot outlive a lost relationship or attendance.
        // Native relation loading first selects DISTINCT ids; only its later
        // full-row result has captured the old relationship used by this case.
        const held = pauseAfterQuery((query, parameters) => query.includes('FROM `packing_lists`')
            && query.includes('header_img') && !query.startsWith('SELECT DISTINCT')
            && !query.includes('FOR UPDATE') && parameters?.includes(child.root.id) === true);
        const deletion = eventController.deleteEventChild(parent.root.id, 'packing', child.root.id, actor);
        // The complete child read has already returned its old relationship at
        // this boundary. Its later held Root must reject the relink; attendance
        // is independently rechecked during the same current admission.
        const refused = expect(deletion).rejects.toMatchObject({code: change === 'registration' ? 'FORBIDDEN' : 'ENTITY_CONTEXT_CHANGED'});
        try {
            await requireQueryAttempt(held.reached, deletion);
            if (change === 'registration') await registrations.delete(registration.id);
            else await AppDataSource.createQueryBuilder().relation(PackingList, 'event').of(child.root.id).set(null);
            const current = await packingService.getPackingListById(child.root.id);
            const before = await admin.readPermissionAccess([child.resource], PERMISSION_WORD_COUNT * 4);
            held.release();
            await refused;
            expect(await packingService.getPackingListById(child.root.id)).toEqual(current);
            expect(await admin.readPermissionAccess([child.resource], PERMISSION_WORD_COUNT * 4)).toEqual(before);
            expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: sources.group.id})).not.toBeNull();
            expect(await AppDataSource.getRepository(PermissionLink).findOneBy({id: sources.link.id})).not.toBeNull();
        } finally {
            held.release();
            await Promise.allSettled([deletion, refused]);
            held.stop();
        }
    });

    it('cleans Event-cascaded children while preserving a different root type with the same UUID', async () => {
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
    });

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

    it('removes canonical and UUID-case state through real deletion while preserving an unsupported kind', async () => {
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
    });

    it('removes legitimate mixed-case references through real deletion on binary-collated storage', async () => {
        const {owner, resource} = await createResource('packing', undefined, undefined, `abcdef${randomUUID().slice(6)}`);
        const runner = AppDataSource.createQueryRunner();
        await runner.connect();
        const table = (await runner.getTable('permission_groups'))!;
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
            const group = await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('survey'), ...resource,
                resourceId: `AbCdEf${resource.resourceId.slice(6)}`, name: 'Mixed-case binary reference'});
            groupId = group.id;
            await deleteManagedResource(resource, owner);
            expect(await AppDataSource.getRepository(PackingList).findOneBy({id: resource.resourceId})).toBeNull();
            expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: group.id})).toBeNull();
        } finally {
            if (groupId) await AppDataSource.getRepository(PermissionGroup).delete(groupId);
            if (changed) {
                await runner.changeColumn('permission_groups', 'resource_id', original);
                expect(await getMigrationColumnStorage(runner, 'permission_groups', 'resource_id')).toEqual(physical);
            }
            await runner.release();
        }
    });

    it.each([
        ['resource_type', 'latin1', 'latin1_swedish_ci'], ['resource_id', 'latin1', 'latin1_swedish_ci'],
        ['resource_type', 'ucs2', 'ucs2_general_ci'], ['resource_id', 'ucs2', 'ucs2_general_ci'],
    ] as const)('uses returned byte cursors for %s in %s without repeating pages', async (columnName, charset, collation) => {
        const runner = AppDataSource.createQueryRunner();
        await runner.connect();
        const table = (await runner.getTable('permission_groups'))!;
        const physical = (await getMigrationColumnStorage(runner, 'permission_groups', columnName))!;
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
                const group = await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('survey'), ...reference, name: 'Physical charset cursor evidence'});
                groups.push(group.id);
            }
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
            const swept = await cleanupOrphanPermissionState(1);
            expect(swept.preservedReferences).toBeGreaterThanOrEqual(2);
            expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: groups[0]!})).toBeNull();
            for (const id of groups.slice(1)) expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id})).not.toBeNull();
        } finally {
            if (groups.length) await AppDataSource.getRepository(PermissionGroup).delete(groups);
            if (changed) {
                await runner.changeColumn('permission_groups', columnName, original);
                expect(await getMigrationColumnStorage(runner, 'permission_groups', columnName)).toEqual(physical);
            }
            await runner.release();
        }
    });

    it.each(['kind', 'resourceId'] as const)('refuses normalized writes outside the physical %s scope', async malformed => {
        const owner = await persistIntegrationProfile();
        const parent = await createResource('event', owner);
        const {resource} = await createResource('packing', owner, parent.root.id, `abcdef${randomUUID().slice(6)}`);
        const physical = {...resource, resourceType: malformed === 'kind' ? 'pácking' as EntityType : resource.resourceType,
            resourceId: malformed === 'resourceId' ? `á${resource.resourceId.slice(1)}` : resource.resourceId};
        const personal = await AppDataSource.getRepository(PermissionPersonalPolicy).save({policyData: inlinePolicyData('survey'), ...physical, profile: {id: owner.id}, createdBy: 42});
        const audience = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('survey'), ...physical, audience: 'profile'});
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
                await expect(locked(resource, manager => policies.ensurePermissionPolicy(manager, resource, target), [owner.id])).rejects.toThrow();
                await expect(locked(resource, manager => policies.writePermissionDecisions(manager, resource, target, [{...reading, value: 'deny'}]), [owner.id]))
                    .rejects.toThrow();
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
            expect(await AppDataSource.getRepository(PermissionAcceptance).findBy({resourceId: resource.resourceId}))
                .toEqual([expect.objectContaining({...physical, ...reading})]);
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
            await AppDataSource.getRepository(PermissionGroup).delete(group.id);
            await AppDataSource.getRepository(PermissionLink).delete(link.id);
            await AppDataSource.getRepository(PermissionAcceptance).delete({resourceId: resource.resourceId});
        }
    });

    it.each(['Profile', 'profile '] as const)('uses the actual canonical audience stored by the native enum for input %j', async audience => {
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
    });

    it.each(['personal', 'audience', 'group'] as const)('refuses invalid retained canonical cells before a sparse %s writer can replace them', async kind => {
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
    });

    it.each(['delete-first', 'relink-first'] as const)('coordinates Event deletion and actual child relinking with %s', async order => {
        const first = await createResource('event');
        const next = await createResource('event', first.owner);
        const child = await createResource('packing', first.owner, first.root.id);
        const {group, link} = await seedSources(child.resource, first.owner.id);
        await locked(child.resource, manager => storage.replacePermissionAcceptedPairs(manager, child.resource, [reading]));
        const actor = {profile: first.owner, auth: {user: first.owner.user!}};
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
                linking = changeEntityEvent('packing', child.root, {eventId: next.root.id, expectedEventId: first.root.id}, actor);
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
            const linking = changeEntityEvent('packing', child.root, {eventId: next.root.id, expectedEventId: first.root.id}, actor,
                undefined, undefined, {prepare: async function retainRelinkBeforeCommit() {
                    prepared.resolve();
                    await release.promise;
                    return true;
                }});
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
    });

    it('protects a same-ID creator against an orphan sweep holding the real missing-root gap lock', async () => {
        const owner = await persistIntegrationProfile();
        const resource: PermissionResourceReference = {resourceType: 'drivers', resourceId: randomUUID()};
        const orphan = await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('survey'), ...resource, name: 'Prior orphan metadata'});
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
    });

    it('regularly scans all normalized source families in bounded batches without deleting archived live state', async () => {
        const live = await createResource('survey');
        const liveSources = await seedSources(live.resource, live.owner.id);
        await archiveEntity({type: 'survey', id: live.root.id}, {}, {profile: live.owner, auth: {user: live.owner.user!}});
        const orphans = [];
        // These deliberate out-of-band fixtures model interrupted/indirect deletion; public writers
        // correctly refuse creating metadata for absent roots. Every family must be discoverable.
        for (const type of ['event', 'activity', 'packing', 'drivers', 'survey'] as const) {
            const resource = {resourceType: type, resourceId: randomUUID()};
            const personal = await AppDataSource.getRepository(PermissionPersonalPolicy).save({policyData: inlinePolicyData('survey'), ...resource, profile: {id: live.owner.id}});
            const audience = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('survey'), ...resource, audience: 'profile'});
            await setPolicyCells('personal', personal.id, [{...reading, value: 'allow'}]);
            await setPolicyCells('audience', audience.id, [{...reading, value: 'deny'}]);
            const group = await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('survey'), ...resource, name: 'Orphan source'});
            await AppDataSource.getRepository(PermissionGroupMember).insert({groupId: group.id, profileId: live.owner.id});
            await setPolicyCells('group', group.id, [{...reading, value: 'allow'}]);
            await AppDataSource.getRepository(PermissionAcceptance).insert({...resource, ...reading});
            const link = await AppDataSource.getRepository(PermissionLink).save({...resource, token: generateUniqueToken(), issuerProfileId: live.owner.id,
                remainingUses: 1, expiresAt: null, revoked: false});
            await AppDataSource.getRepository(PermissionLinkPair).insert({linkId: link.id, ...reading});
            orphans.push({resource, personal, audience, group, link});
        }
        await cleanupOrphanPermissionState(2);
        await runPermissionCleanup();
        for (const orphan of orphans) {
            await expectSourcesRemoved(orphan.resource, orphan.group.id, orphan.link.id);
            expect((await policyCells('personal', orphan.personal.id)).length).toBe(0);
            expect((await policyCells('audience', orphan.audience.id)).length).toBe(0);
        }
        expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: liveSources.group.id})).not.toBeNull();
        expect(await AppDataSource.getRepository(PermissionLink).findOneBy({id: liveSources.link.id})).not.toBeNull();
        expect(await personalPolicy(live.resource, live.owner.id)).toBeDefined();
    });

    it.each(['personal', 'audience', 'group', 'acceptance', 'link'] as const)('discovers an orphan whose only owner family is %s', async family => {
        const owner = await persistIntegrationProfile();
        const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: randomUUID()};
        let groupId: string | undefined;
        let linkId: string | undefined;
        let policyId: number | undefined;
        // Separate owner-only fixtures prevent a sweep of personal headers alone from appearing
        // to cover groups/links/acceptances merely because the first root cleanup deletes them all.
        switch (family) {
            case 'personal': {
                const header = await AppDataSource.getRepository(PermissionPersonalPolicy).save({policyData: inlinePolicyData('survey'), ...resource, profile: {id: owner.id}});
                policyId = header.id;
                await setPolicyCells('personal', policyId, [{...reading, value: 'allow'}]);
                break;
            }
            case 'audience': {
                const header = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('survey'), ...resource, audience: 'profile'});
                policyId = header.id;
                await setPolicyCells('audience', policyId, [{...reading, value: 'deny'}]);
                break;
            }
            case 'group': {
                const group = await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('survey'), ...resource, name: 'Only orphan family'});
                groupId = group.id;
                await AppDataSource.getRepository(PermissionGroupMember).insert({groupId, profileId: owner.id});
                await setPolicyCells('group', groupId, [{...reading, value: 'allow'}]);
                break;
            }
            case 'acceptance': await AppDataSource.getRepository(PermissionAcceptance).insert({...resource, ...reading}); break;
            case 'link': {
                const link = await AppDataSource.getRepository(PermissionLink).save({...resource,
                    token: generateUniqueToken(), issuerProfileId: owner.id, remainingUses: 1, expiresAt: null, revoked: false});
                linkId = link.id;
                await AppDataSource.getRepository(PermissionLinkPair).insert({linkId, ...reading});
                break;
            }
        }
        expect((await cleanupOrphanPermissionState(2)).removedResources).toBeGreaterThanOrEqual(1);
        for (const entity of [PermissionPersonalPolicy, PermissionAudiencePolicy, PermissionGroup, PermissionAcceptance, PermissionLink]) {
            expect(await AppDataSource.getRepository<PermissionResourceReference>(entity).countBy(resource)).toBe(0);
        }
        if (family === 'personal') expect((await policyCells('personal', policyId)).length).toBe(0);
        if (family === 'audience') expect((await policyCells('audience', policyId)).length).toBe(0);
        if (groupId) {
            expect(await AppDataSource.getRepository(PermissionGroupMember).countBy({groupId})).toBe(0);
            expect((await policyCells('group', groupId)).length).toBe(0);
        }
        if (linkId) expect(await AppDataSource.getRepository(PermissionLinkPair).countBy({linkId})).toBe(0);
    });

    it('preserves unsupported kinds and malformed identity evidence while continuing later cleanup pages', async () => {
        const unsupported = await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('survey'),
            resourceType: 'future-extension' as EntityType, resourceId: randomUUID(), name: 'Unknown source evidence'});
        const malformed = await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('survey'),
            resourceType: 'survey', resourceId: 'preserved-legacy-source', name: 'Malformed source evidence'});
        try {
            const result = await cleanupOrphanPermissionState(1);
            expect(result.preservedReferences).toBeGreaterThanOrEqual(2);
            expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: unsupported.id})).not.toBeNull();
            expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: malformed.id})).not.toBeNull();
        } finally {
            await AppDataSource.getRepository(PermissionGroup).delete(unsupported.id);
            await AppDataSource.getRepository(PermissionGroup).delete(malformed.id);
        }
    });

    it.each(['accented-kind', 'uppercase-kind', 'trailing-kind', 'accented-id'] as const)(
        'keeps distinct %s evidence through actual orphan discovery and deletion', async variant => {
            const owner = await persistIntegrationProfile();
            const resource: PermissionResourceReference = {resourceType: 'packing', resourceId: `a${randomUUID().slice(1)}`};
            const kinds = {'accented-kind': 'pácking', 'uppercase-kind': 'PACKING', 'trailing-kind': 'packing ', 'accented-id': 'packing'};
            const retained = await seedPhysicalPermissionEvidence({resourceType: kinds[variant],
                resourceId: variant === 'accented-id' ? `á${resource.resourceId.slice(1)}` : resource.resourceId}, owner.id);
            const canonical = await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('survey'), ...resource, name: 'Canonical orphan evidence'});
            try {
                // A page of one forces both DISTINCT and page-boundary comparisons
                // to retain byte-distinct references within the same owner family.
                const result = await cleanupOrphanPermissionState(1);
                expect(result.removedResources).toBeGreaterThanOrEqual(1);
                expect(result.preservedReferences).toBeGreaterThanOrEqual(2);
                expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: canonical.id})).toBeNull();
                expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: retained.group.id})).not.toBeNull();
                expect(await AppDataSource.getRepository(PermissionLink).findOneBy({id: retained.link.id})).not.toBeNull();
                expect(await AppDataSource.getRepository(PermissionLinkPair).countBy({linkId: retained.link.id})).toBe(1);
            } finally {
                await AppDataSource.getRepository(PermissionGroup).delete(canonical.id);
                await AppDataSource.getRepository(PermissionGroup).delete(retained.group.id);
                await AppDataSource.getRepository(PermissionLink).delete(retained.link.id);
            }
        });
});
