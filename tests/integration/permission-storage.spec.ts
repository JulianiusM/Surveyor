import {randomUUID} from 'node:crypto';
import type {EntityManager, QueryRunner} from 'typeorm';
import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest';
import * as activityController from '../../src/backend/controller/activityController';
import * as driversController from '../../src/backend/controller/driversController';
import * as eventController from '../../src/backend/controller/eventController';
import * as packingController from '../../src/backend/controller/packingController';
import * as surveyController from '../../src/backend/controller/surveyController';
import {AddNormalizedPermissionStorage1793318400000} from '../../src/backend/migrations/1793318400000-AddNormalizedPermissionStorage';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {NumericProfileBase} from '../../src/backend/modules/database/entities/abstract/Base';
import {NumericBase, TrackedBase, UuidBase} from '../../src/backend/modules/database/entities/abstract/TrackedBase';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import {Survey} from '../../src/backend/modules/database/entities/surveys/Survey';
import {EntityPermissions} from '../../src/backend/modules/database/entities/permissions/EntityPermissions';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {PermissionAudiencePolicy} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {PermissionPersonalDecision} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalDecision';
import {PermissionAudienceDecision} from '../../src/backend/modules/database/entities/permissions/PermissionAudienceDecision';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../../src/backend/modules/database/entities/permissions/PermissionGroupMember';
import {PermissionGroupDecision} from '../../src/backend/modules/database/entities/permissions/PermissionGroupDecision';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {PermissionLink} from '../../src/backend/modules/database/entities/permissions/PermissionLink';
import {PermissionLinkPair} from '../../src/backend/modules/database/entities/permissions/PermissionLinkPair';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {Session} from '../../src/backend/modules/database/entities/session/Session';
import * as admin from '../../src/backend/modules/database/services/EntityAdminService';
import * as lifecycle from '../../src/backend/modules/database/services/EntityLifecycleService';
import * as storage from '../../src/backend/modules/database/services/PermissionStorageService';
import * as driverService from '../../src/backend/modules/database/services/DriverService';
import * as userService from '../../src/backend/modules/database/services/UserService';
import {changeEntityEvent} from '../../src/backend/modules/event/linkage';
import {archiveEntity} from '../../src/backend/modules/entityArchival';
import * as identity from '../../src/backend/modules/identity';
import {cleanupOrphanPermissionState, runPermissionCleanup} from '../../src/backend/modules/permissions/cleanup';
import {generateUniqueToken} from '../../src/backend/modules/lib/util';
import type {PermissionCell} from '../../src/types/PermissionDraftTypes';
import type {PermissionPair, PermissionResourceReference} from '../../src/types/PermissionPolicyTypes';
import type {PermissionHeaderTarget} from '../../src/types/PermissionStorageTypes';
import type {EntityType} from '../../src/types/UtilTypes';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {closeIntegrationDatabase, initializeIntegrationDatabase} from '../support/database';
import {observeQuery, pauseAfterQuery, requireQueryAttempt} from '../support/queryScheduling';

const reading: PermissionPair = {capability: 'resource.read', responsibility: 'use'};
const description: PermissionPair = {capability: 'description.read', responsibility: 'use'};
const allowRead: PermissionCell = {...reading, value: 'allow'};

/** Create real application roots, including a noninitial host, without inventing its business recipe. */
async function createResource(type: EntityType = 'packing', suppliedOwner?: Profile, eventId?: string) {
    const owner = suppliedOwner ?? await persistIntegrationProfile();
    const values = {id: randomUUID(), title: 'Permission persistence fixture', owner: {id: owner.id},
        startDate: '2027-06-01', endDate: '2027-06-03', ...(eventId ? {event: {id: eventId}} : {})};
    const root = await lifecycle.getRootRepository(AppDataSource.manager, type).save(values);
    return {owner, root, resource: {resourceType: type, resourceId: root.id} satisfies PermissionResourceReference};
}

/** Exercise the actual admitted feature command, keeping raw entity deletion a mechanical DBAL operation. */
async function deleteManagedResource(resource: PermissionResourceReference, owner: Profile): Promise<void> {
    const actor = {profile: owner, auth: {user: owner.user!}};
    switch (resource.resourceType) {
        case 'event': await eventController.removeEvent(resource.resourceId, actor); break;
        case 'activity': await activityController.deleteActivityPlan(resource.resourceId, actor); break;
        case 'packing': await packingController.deletePackingList(resource.resourceId, actor); break;
        case 'drivers': await driversController.deleteDriversList(resource.resourceId, actor); break;
        case 'survey': await surveyController.deleteSurvey(resource.resourceId, actor); break;
    }
}

/** Enter through the actual admitted permission-write owner before Profile/FK/resource locks. */
function locked<T>(resource: PermissionResourceReference, action: (manager: EntityManager) => Promise<T>,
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
        await admin.ensurePermissionPolicy(manager, resource, {kind: 'personal', profileId}, 42);
        await admin.writePermissionDecisions(manager, resource, {kind: 'personal', profileId}, [allowRead]);
        await admin.ensurePermissionPolicy(manager, resource, {kind: 'audience', audience: 'profile'});
        await admin.writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'profile'}, [{...reading, value: 'deny'}]);
        const group = await storage.createPermissionGroup(manager, resource, 'Resource helpers');
        await storage.replacePermissionGroupMembers(manager, resource, group.id, [profileId]);
        await storage.writePermissionGroupDecisions(manager, resource, group.id, [allowRead]);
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
    expect(await AppDataSource.getRepository(PermissionGroupDecision).countBy({groupId})).toBe(0);
    expect(await AppDataSource.getRepository(PermissionLinkPair).countBy({linkId})).toBe(0);
}

describe('normalized permission persistence', () => {
    beforeAll(async () => {
        await initializeIntegrationDatabase();
        const runner = AppDataSource.createQueryRunner();
        await runner.connect();
        try {
            await new AddNormalizedPermissionStorage1793318400000().up(runner);
        } finally {
            await runner.release();
        }
    });
    afterAll(closeIntegrationDatabase);

    it('preserves separate numeric policy namespaces, creator attribution and empty personal headers', async () => {
        const {owner, resource} = await createResource();
        const personal = await AppDataSource.getRepository(PermissionPersonalPolicy).save({id: 7001,
            ...resource, profile: {id: owner.id}, createdBy: 42});
        const audience = await AppDataSource.getRepository(PermissionAudiencePolicy).save({id: 7001,
            ...resource, audience: 'profile'});
        const target: PermissionHeaderTarget = {kind: 'personal', profileId: owner.id};
        await locked(resource, async manager => {
            expect(await admin.ensurePermissionPolicy(manager, resource, target)).toEqual({kind: 'personal', id: personal.id});
            await admin.writePermissionDecisions(manager, resource, target, [allowRead,
                {...reading, responsibility: 'share', value: 'deny'}, {...description, value: 'allow'}]);
            await admin.writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'profile'}, [{...reading, value: 'deny'}]);
            await admin.writePermissionDecisions(manager, resource, target, [{...reading, value: 'inherit'}]);
        }, [owner.id]);
        expect(await AppDataSource.getRepository(PermissionPersonalDecision).findBy({policyId: personal.id}))
            .toEqual(expect.arrayContaining([expect.objectContaining({responsibility: 'share', value: 'deny'}),
                expect.objectContaining({capability: 'description.read', value: 'allow'})]));
        expect(await AppDataSource.getRepository(PermissionPersonalDecision).countBy({policyId: personal.id})).toBe(2);
        expect(await AppDataSource.getRepository(PermissionAudienceDecision).findOneByOrFail({policyId: audience.id}))
            .toMatchObject({value: 'deny'});
        await locked(resource, manager => admin.writePermissionDecisions(manager, resource, target, [
            {...reading, responsibility: 'share', value: 'inherit'}, {...description, value: 'inherit'}]), [owner.id]);
        expect(await AppDataSource.getRepository(PermissionPersonalDecision).countBy({policyId: personal.id})).toBe(0);
        expect(await personalPolicy(resource, owner.id)).toMatchObject({id: personal.id, createdBy: 42});
        await locked(resource, manager => admin.removePermissionPolicy(manager, resource, {kind: 'audience', audience: 'profile'}));
        expect(await personalPolicy(resource, owner.id)).toMatchObject({id: personal.id});
        expect(await AppDataSource.getRepository(PermissionAudienceDecision).countBy({policyId: audience.id})).toBe(0);
    });

    it('rejects missing/wrong subjects and missing roots instead of broadening storage predicates', async () => {
        const {owner, resource} = await createResource();
        await seedSources(resource, owner.id);
        const before = await admin.readPermissionAccess([resource]);
        for (const target of [{kind: 'personal'}, {kind: 'audience'}, {kind: 'group', groupId: randomUUID()},
            {kind: 'personal', profileId: ''}, {kind: 'audience', audience: 'unknown'}]) {
            await expect(locked(resource, manager => admin.ensurePermissionPolicy(manager, resource, target as PermissionHeaderTarget)))
                .rejects.toThrow();
            await expect(locked(resource, manager => admin.removePermissionPolicy(manager, resource, target as PermissionHeaderTarget)))
                .rejects.toThrow();
        }
        await expect(AppDataSource.transaction(manager => admin.ensurePermissionPolicy(manager,
            {...resource, resourceId: randomUUID()}, {kind: 'personal', profileId: owner.id}))).rejects.toThrow();
        await expect(admin.ensurePermissionPolicy(AppDataSource.manager, resource, {kind: 'personal', profileId: owner.id}))
            .rejects.toThrow('transaction');
        expect(await admin.readPermissionAccess([resource])).toEqual(before);
    });

    it('uses inherited bases and owner-first real SQL keys without adding surrogate tuple IDs', async () => {
        expect(PermissionPersonalPolicy.prototype instanceof NumericProfileBase).toBe(true);
        expect(PermissionAudiencePolicy.prototype instanceof NumericBase).toBe(true);
        for (const entity of [PermissionGroup, PermissionLink]) expect(entity.prototype instanceof UuidBase).toBe(true);
        for (const entity of [PermissionPersonalDecision, PermissionAudienceDecision, PermissionGroupMember,
            PermissionGroupDecision, PermissionAcceptance, PermissionLinkPair]) expect(entity.prototype instanceof TrackedBase).toBe(true);
        const expectedKeys = new Map([
            ['permission_personal_decisions', ['policy_id', 'capability', 'responsibility']],
            ['permission_audience_decisions', ['policy_id', 'capability', 'responsibility']],
            ['permission_group_members', ['group_id', 'profile_id']],
            ['permission_group_decisions', ['group_id', 'capability', 'responsibility']],
            ['permission_acceptances', ['resource_type', 'resource_id', 'capability', 'responsibility']],
            ['permission_link_pairs', ['link_id', 'capability', 'responsibility']],
        ]);
        const runner = AppDataSource.createQueryRunner();
        await runner.connect();
        try {
            for (const [name, keys] of expectedKeys) {
                const table = (await runner.getTable(name))!;
                expect(table.primaryColumns.map(column => column.name)).toEqual(keys);
                expect(table.findColumnByName('id')).toBeUndefined();
                expect(table.findColumnByName('created_at')).toMatchObject({type: 'timestamp', precision: 6, isNullable: false});
                expect(table.findColumnByName('updated_at')).toMatchObject({type: 'timestamp', precision: 6, isNullable: false,
                    onUpdate: 'CURRENT_TIMESTAMP(6)'});
            }
            expect(await runner.hasTable('permission_associations')).toBe(false);
            expect(await runner.hasTable('permission_policies')).toBe(false);
        } finally {
            await runner.release();
        }
    });

    it('enforces independent scalar uniqueness and keeps policy ID namespaces separate in MariaDB', async () => {
        const {owner, resource} = await createResource();
        const personal = await AppDataSource.getRepository(PermissionPersonalPolicy).save({...resource, profile: {id: owner.id}});
        await expect(AppDataSource.getRepository(PermissionPersonalPolicy).insert({...resource, profile: {id: owner.id}})).rejects.toThrow();
        await expect(AppDataSource.getRepository(PermissionPersonalPolicy).insert({...resource, profile: {id: randomUUID()}})).rejects.toThrow();
        const audience = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...resource, audience: 'profile'});
        await expect(AppDataSource.getRepository(PermissionAudiencePolicy).insert({...resource, audience: 'profile'})).rejects.toThrow();
        const identity = {policyId: personal.id, ...reading};
        await AppDataSource.getRepository(PermissionPersonalDecision).insert({...identity, value: 'allow'});
        await expect(AppDataSource.getRepository(PermissionPersonalDecision).insert({...identity, value: 'deny'})).rejects.toThrow();
        await AppDataSource.getRepository(PermissionPersonalDecision).insert({...identity, responsibility: 'share', value: 'deny'});
        await AppDataSource.getRepository(PermissionAudienceDecision).insert({policyId: audience.id, ...reading, value: 'deny'});
        await expect(AppDataSource.getRepository(PermissionPersonalDecision).insert({...identity,
            responsibility: 'owner' as never, value: 'allow'})).rejects.toThrow();
        await expect(AppDataSource.getRepository(PermissionPersonalDecision).insert({...identity,
            responsibility: 'appoint', value: 'inherit' as never})).rejects.toThrow();
        expect(await AppDataSource.getRepository(PermissionPersonalDecision).countBy({policyId: personal.id})).toBe(2);
    });

    it('serializes concurrent sparse writes through the existing source owner without losing independent cells', async () => {
        const {owner, resource} = await createResource();
        const target: PermissionHeaderTarget = {kind: 'personal', profileId: owner.id};
        const handles = await Promise.all(['use', 'share'].map(responsibility => locked(resource, async manager => {
            const header = await admin.ensurePermissionPolicy(manager, resource, target, 42);
            await admin.writePermissionDecisions(manager, resource, target, [{...reading,
                responsibility: responsibility as 'use' | 'share', value: 'allow'}]);
            return header;
        }, [owner.id])));
        expect(handles[0]).toEqual(handles[1]);
        expect(await AppDataSource.getRepository(PermissionPersonalPolicy).countBy({...resource, profile: {id: owner.id}})).toBe(1);
        expect(await AppDataSource.getRepository(PermissionPersonalDecision).findBy({policyId: handles[0]!.id}))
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
        expect(await AppDataSource.getRepository(PermissionPersonalDecision).countBy({policyId: header.id})).toBe(0);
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
                const group = await storage.createPermissionGroup(manager, resource, 'Tracked group');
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

    it('keeps permanent link definitions, issuer identity and accepted personal grants after issuer deletion', async () => {
        const {owner, resource} = await createResource();
        const issuer = await persistIntegrationProfile();
        const link = await locked(resource, async manager => {
            const created = await storage.createPermissionLink(manager, {resource, issuerProfileId: issuer.id, pairs: [reading]});
            await storage.updatePermissionLinkMetadata(manager, resource, created.id, {remainingUses: null});
            await admin.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: owner.id}, [allowRead]);
            return created;
        }, [owner.id]);
        await AppDataSource.getRepository(Profile).delete(issuer.id);
        expect(await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: link.id}))
            .toMatchObject({issuerProfileId: issuer.id, token: link.token, remainingUses: null, revoked: false});
        expect(await locked(resource, manager => storage.decrementPermissionLink(manager, resource, link.id))).toBe(true);
        expect(await AppDataSource.getRepository(PermissionLinkPair).findBy({linkId: link.id})).toEqual([expect.objectContaining(reading)]);
        const header = await personalPolicy(resource, owner.id);
        expect(await AppDataSource.getRepository(PermissionPersonalDecision).findOneByOrFail({policyId: header.id})).toMatchObject({value: 'allow'});
        expect(AppDataSource.getMetadata(PermissionPersonalDecision).columns.map(column => column.databaseName))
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
                await admin.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: recipient.id}, [allowRead]);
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
        const group = await locked(resource, manager => storage.createPermissionGroup(manager, resource, 'Default-lock composition'));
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
        const discovery = pauseAfterQuery(query => query.includes('FROM `profiles`') && query.includes(' IN (')
            && !query.includes('FOR UPDATE') && !query.includes('LOCK IN SHARE MODE'), 2);
        const writes = Promise.all(roots.map(({resource}, index) => locked(resource, async manager => {
            const group = await storage.createPermissionGroup(manager, resource, 'Reciprocal owner set');
            await storage.replacePermissionGroupMembers(manager, resource, group.id, [...profileIds].reverse());
            await admin.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: accounts[index].id}, [allowRead]);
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
        const before = await admin.readPermissionAccess([resource]);
        const discovery = pauseAfterQuery((query, parameters) => query.includes('FROM `profiles`') && query.includes(' IN (')
            && !query.includes('FOR UPDATE') && !query.includes('LOCK IN SHARE MODE') && parameters?.includes(guest.profile.id) === true);
        let callbackEntered = false;
        const save = locked(resource, async manager => {
            callbackEntered = true;
            await storage.renamePermissionGroup(manager, resource, group.id, 'Must never be persisted');
            await storage.replacePermissionGroupMembers(manager, resource, group.id, [guest.profile.id]);
            await admin.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: guest.profile.id}, [allowRead]);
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
        expect(await admin.readPermissionAccess([resource])).toEqual(before);
        expect(await AppDataSource.getRepository(PermissionGroup).findOneByOrFail({id: group.id})).toMatchObject({name: group.name});
        expect(await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: link.id})).toMatchObject({remainingUses: 1});
    });

    it('rolls back personal cells, membership, group metadata and link metadata on the one entry-owned transaction', async () => {
        const {owner, resource} = await createResource();
        const {group, link} = await seedSources(resource, owner.id);
        const proposed = await persistIntegrationProfile();
        const before = await admin.readPermissionAccess([resource]);
        await expect(locked(resource, async manager => {
            await storage.renamePermissionGroup(manager, resource, group.id, 'Rolled-back group name');
            await storage.replacePermissionGroupMembers(manager, resource, group.id, [proposed.id]);
            await admin.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: proposed.id}, [{...reading, value: 'deny'}]);
            await storage.updatePermissionLinkMetadata(manager, resource, link.id, {remainingUses: 42});
            throw new Error('Reject whole permission Save');
        }, [owner.id, proposed.id])).rejects.toThrow('Reject whole permission Save');
        expect(await admin.readPermissionAccess([resource])).toEqual(before);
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
            else if (query.includes('LOCK IN SHARE MODE') && query.includes('FROM `profiles`')) stage = 'profile';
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
                const group = await storage.createPermissionGroup(manager, resource, 'Session-owned admitted Save');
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
        const before = await admin.readPermissionAccess([resource]);
        await expect(admin.withLockedPermissionWrite(resource, [owner.id], async manager => {
            await admin.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: owner.id}, [allowRead]);
        }, {session: {id: session.id, validate: () => { throw new Error('Stored admission changed'); }}})).rejects.toThrow('Stored admission changed');
        expect(await admin.readPermissionAccess([resource])).toEqual(before);
    });

    it('rejects a valid scalar policy or group identity belonging to another admitted root', async () => {
        const first = await createResource();
        const second = await createResource();
        const {group} = await seedSources(second.resource, second.owner.id);
        const header = await personalPolicy(second.resource, second.owner.id);
        const audience = await locked(second.resource, manager => admin.ensurePermissionPolicy(manager, second.resource,
            {kind: 'audience', audience: 'guest'}));
        const before = await admin.readPermissionAccess([first.resource, second.resource]);
        for (const parent of [{kind: 'personal' as const, id: header.id}, audience, {kind: 'group' as const, id: group.id}]) {
            await expect(locked(first.resource, async manager => {
                await storage.createPermissionGroup(manager, first.resource, 'Must roll back before wrong-parent write');
                await storage.writePermissionCells(manager, parent, [{...reading, value: 'deny'}]);
            }, [second.owner.id])).rejects.toThrow();
        }
        expect(await admin.readPermissionAccess([first.resource, second.resource])).toEqual(before);
    });

    it('rejects late root/FK transactions and omitted current or proposed Profile references without replacement', async () => {
        const {owner, resource} = await createResource();
        const {group} = await seedSources(resource, owner.id);
        const proposed = await persistIntegrationProfile();
        const before = await admin.readPermissionAccess([resource]);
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
        await expect(admin.ensurePermissionPolicy(formerManager!, resource, {kind: 'personal', profileId: owner.id})).rejects.toThrow();
        expect(await admin.readPermissionAccess([resource])).toEqual(before);
        expect(await AppDataSource.getRepository(PermissionGroup).findOneByOrFail({id: group.id})).toMatchObject({name: group.name});
        expect(await AppDataSource.getRepository(PackingList).findOneByOrFail({id: resource.resourceId})).toMatchObject({title});
    });

    it('commits different-resource personal policies sharing a detached Profile without upgrading its shared lock', async () => {
        const subject = await AppDataSource.getRepository(Profile).save({id: randomUUID(), name: 'Detached shared policy subject'});
        const first = await createResource();
        const second = await createResource();
        const held = pauseAfterQuery((query, parameters) => query.includes('FROM `profiles`') && query.includes('LOCK IN SHARE MODE')
            && parameters?.includes(subject.id) === true, 2);
        const writes = Promise.all([first.resource, second.resource].map(resource => locked(resource,
            manager => admin.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: subject.id}, [allowRead]), [subject.id])));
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
        const discovery = pauseAfterQuery((query, parameters) => query.includes('FROM `profiles`')
            && !query.includes('FOR UPDATE') && !query.includes('LOCK IN SHARE MODE') && parameters?.includes(guest.profile.id) === true);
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
        const discovery = pauseAfterQuery((query, parameters) => query.includes('FROM `profiles`')
            && !query.includes('FOR UPDATE') && !query.includes('LOCK IN SHARE MODE') && parameters?.includes(guest.profile.id) === true);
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
        const discovery = pauseAfterQuery((query, parameters) => query.includes('FROM `profiles`') && query.includes(' IN (')
            && !query.includes('FOR UPDATE') && !query.includes('LOCK IN SHARE MODE') && parameters?.includes(source.id) === true);
        const save = admin.withLockedPermissionWrite(resource, [owner.id, source.id, recipient.id], async (manager, context) => {
            expect(context.profileReferences).toContainEqual({id: source.id, userId: recipient.user!.id, guestId: null});
            await storage.replacePermissionGroupMembers(manager, resource, group.id, [owner.id, source.id, recipient.id]);
            await admin.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: source.id}, [allowRead]);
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
            await admin.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: owner.id}, [allowRead]);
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
            await admin.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: outsider.id}, [{...reading, value: 'deny'}]);
        }, [owner.id, outsider.id]);
        const [inputs] = await admin.readPermissionInputs([resource], owner.id);
        expect(inputs).toMatchObject({resource, exists: true, ownerProfileId: owner.id,
            personal: {target: {kind: 'personal', profileId: owner.id}, decisions: [allowRead]},
            groups: [{id: group.id, decisions: [allowRead]}]});
        expect(JSON.stringify(inputs)).not.toContain(outsider.id);
        expect(JSON.stringify(inputs)).not.toContain(privateMigrationToken);
        expect(JSON.stringify(inputs)).not.toContain(link.token);
        expect(JSON.stringify(inputs)).not.toContain('Resource helpers');
        const [anonymous] = await admin.readPermissionInputs([resource], null);
        expect(anonymous).toMatchObject({personal: null, groups: []});
        const access = await admin.readPermissionAccess([resource]);
        expect(JSON.stringify(access)).toContain(outsider.id);
        expect(JSON.stringify(access)).not.toContain(link.token);
        expect(JSON.stringify(await storage.readPermissionLinks(resource))).not.toContain(link.token);
    });

    it('keeps one coherent reader snapshot when a real concurrent writer replaces headers and group cells', async () => {
        const {owner, resource} = await createResource();
        const {group} = await seedSources(resource, owner.id);
        const originalHeader = await personalPolicy(resource, owner.id);
        let releaseReader!: () => void;
        let headerRead!: () => void;
        const gate = new Promise<void>(resolve => { releaseReader = resolve; });
        const paused = new Promise<void>(resolve => { headerRead = resolve; });
        const realCreateRunner = AppDataSource.createQueryRunner.bind(AppDataSource);
        let selectedReader = false;
        let intercepted = false;
        // This is scheduling instrumentation only: every query and returned row remains real.
        // Pausing after a header fetch forces the old RC header/child mismatch deterministically.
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
        const readingInputs = admin.readPermissionInputs([resource], owner.id);
        try {
            await Promise.race([paused, readingInputs.then(() => { throw new Error('Reader did not reach the scheduling boundary'); })]);
            await locked(resource, async manager => {
                await admin.removePermissionPolicy(manager, resource, {kind: 'personal', profileId: owner.id});
                await admin.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: owner.id}, [{...reading, value: 'deny'}]);
                await storage.writePermissionGroupDecisions(manager, resource, group.id, [{...reading, value: 'deny'}]);
            }, [owner.id]);
            releaseReader();
            const [before] = await readingInputs;
            expect(before?.personal).toMatchObject({id: originalHeader.id, decisions: [allowRead]});
            expect(before?.groups).toEqual([{id: group.id, decisions: [allowRead]}]);
            const [after] = await admin.readPermissionInputs([resource], owner.id);
            expect(after?.personal?.id).not.toBe(originalHeader.id);
            expect(after?.personal?.decisions).toEqual([{...reading, value: 'deny'}]);
            expect(after?.groups).toEqual([{id: group.id, decisions: [{...reading, value: 'deny'}]}]);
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
            expect(await supplied.manager.getRepository(PermissionPersonalDecision).findOneByOrFail({policyId: original.id}))
                .toMatchObject({value: 'allow'});
            await locked(resource, async manager => {
                await admin.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: owner.id}, [{...reading, value: 'deny'}]);
                await storage.writePermissionGroupDecisions(manager, resource, group.id, [{...reading, value: 'deny'}]);
                await admin.ensurePermissionPolicy(manager, resource, {kind: 'audience', audience: 'guest'});
                await storage.updatePermissionLinkMetadata(manager, resource, link.id, {remainingUses: 9});
            }, [owner.id]);
            expect(await supplied.manager.getRepository(PermissionPersonalDecision).findOneByOrFail({policyId: original.id}))
                .toMatchObject({value: 'allow'});
            const current = await admin.readCurrentPermissionInputs(supplied.manager, resource, owner.id);
            expect(current.personal?.decisions).toEqual([{...reading, value: 'deny'}]);
            expect(current.groups).toEqual([{id: group.id, decisions: [{...reading, value: 'deny'}]}]);
            expect(current.audiences).toContainEqual(expect.objectContaining({target: {kind: 'audience', audience: 'guest'}}));
            const guest = current.audiences.find(policy => policy.target.kind === 'audience' && policy.target.audience === 'guest');
            expect(guest).toBeDefined();
            // Current reads may compose with an existing source transaction, but a write
            // cannot retrofit its identity scope after that transaction has root locks.
            await expect(admin.ensurePermissionPolicy(supplied.manager, resource, {kind: 'audience', audience: 'guest'}))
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
            expect((await admin.readCurrentPermissionAccess(manager, resource)).groups)
                .toContainEqual(expect.objectContaining({id: group.id, name: 'Uncommitted command name'}));
            expect((await admin.readPermissionAccess([resource]))[0]?.groups)
                .toContainEqual(expect.objectContaining({id: group.id, name: 'Resource helpers'}));
            throw new Error('Rollback current-read fixture');
        })).rejects.toThrow('Rollback current-read fixture');
        await expect(admin.readCurrentPermissionAccess(AppDataSource.manager, resource)).rejects.toThrow('transaction');
        await expect(admin.readCurrentPermissionInputs(AppDataSource.manager, resource, owner.id)).rejects.toThrow('transaction');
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
                await admin.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: recipient.id}, [allowRead]);
            }, [owner.id, recipient.id]);
            expect(await supplied.manager.getRepository(Profile).findOneBy({id: recipient.id})).toBeNull();
            const current = await admin.readCurrentPermissionInputs(supplied.manager, resource, recipient.id);
            expect(current.personal?.decisions).toEqual([allowRead]);
            expect(current.groups).toEqual([{id: group.id, decisions: [allowRead]}]);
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
        await locked(resource, manager => admin.writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'profile'}, [allowRead]));
        await locked(survey, manager => admin.writePermissionDecisions(manager, survey, {kind: 'audience', audience: 'guest'}, [{...reading, value: 'deny'}]));
        await locked(event, manager => admin.writePermissionDecisions(manager, event, {kind: 'audience', audience: 'everyone'}, [allowRead]));
        const surveySources = await seedSources(survey, owner.id);
        await expect(locked(survey, manager => storage.replacePermissionAcceptedPairs(manager, survey, [reading])))
            .rejects.toThrow('Event relationship');
        const extra = await AppDataSource.getRepository(PackingList).save(Array.from({length: 102}, () => ({
            id: randomUUID(), title: 'Batch root', owner: {id: owner.id},
        })));
        const refs: PermissionResourceReference[] = [resource, survey, event,
            ...extra.map(item => ({resourceType: 'packing' as const, resourceId: item.id}))];
        const inputs = await admin.readPermissionInputs(refs, owner.id);
        expect(inputs).toHaveLength(refs.length);
        expect(inputs.find(item => item.resource.resourceType === 'packing' && item.resource.resourceId === root.id)?.audiences)
            .toEqual([expect.objectContaining({target: {kind: 'audience', audience: 'profile'}, decisions: [allowRead]})]);
        expect(inputs.find(item => item.resource.resourceType === 'event')?.audiences)
            .toEqual([expect.objectContaining({target: {kind: 'audience', audience: 'everyone'}})]);
        expect(inputs.find(item => item.resource.resourceType === 'survey')?.groups).toEqual([{id: surveySources.group.id, decisions: [allowRead]}]);
        expect(await admin.readPermissionInputs([resource, {...resource, resourceId: resource.resourceId.toUpperCase()}], owner.id)).toHaveLength(1);
        expect(await admin.readPermissionInputs([], owner.id)).toEqual([]);
    });

    it.each(['event', 'activity', 'packing', 'drivers', 'survey'] as const)('cleans normalized state through the actual %s feature deletion owner', async type => {
        const {owner, resource} = await createResource(type);
        const {group, link} = await seedSources(resource, owner.id);
        const personal = await personalPolicy(resource, owner.id);
        const audience = await AppDataSource.getRepository(PermissionAudiencePolicy).findOneByOrFail({...resource, audience: 'profile'});
        await AppDataSource.getRepository(EntityPermissions).save({entityType: type, entityId: resource.resourceId, audience: 'public', perms: 1});
        await deleteManagedResource(resource, owner);
        expect(await lifecycle.getRootRepository(AppDataSource.manager, type).findOneBy({id: resource.resourceId})).toBeNull();
        await expectSourcesRemoved(resource, group.id, link.id);
        expect(await AppDataSource.getRepository(PermissionPersonalDecision).countBy({policyId: personal.id})).toBe(0);
        expect(await AppDataSource.getRepository(PermissionAudienceDecision).countBy({policyId: audience.id})).toBe(0);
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

    it('rolls cleanup back if the owning root deletion fails', async () => {
        const {owner, resource} = await createResource();
        const {group, link} = await seedSources(resource, owner.id);
        const runner = AppDataSource.createQueryRunner();
        await runner.connect();
        await runner.query("CREATE TRIGGER permission_test_reject_root_delete BEFORE DELETE ON packing_lists FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'fixture root delete rejection'");
        try {
            await expect(deleteManagedResource(resource, owner)).rejects.toThrow('fixture root delete rejection');
            expect(await personalPolicy(resource, owner.id)).toBeDefined();
            expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: group.id})).not.toBeNull();
            expect(await AppDataSource.getRepository(PermissionLink).findOneBy({id: link.id})).not.toBeNull();
            expect(await AppDataSource.getRepository(PackingList).findOneBy({id: resource.resourceId})).not.toBeNull();
        } finally {
            await runner.query('DROP TRIGGER permission_test_reject_root_delete');
            await runner.release();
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
        const orphan = await AppDataSource.getRepository(PermissionGroup).save({...resource, name: 'Prior orphan metadata'});
        const held = pauseAfterQuery((query, parameters) => query.includes('FROM `drivers_lists`')
            && query.includes('FOR UPDATE') && Boolean(parameters?.includes(resource.resourceId)));
        const sweep = cleanupOrphanPermissionState(2);
        let creating: Promise<string> | undefined;
        let attempt: ReturnType<typeof observeQuery> | undefined;
        try {
            await Promise.race([held.reached, sweep.then(() => { throw new Error('Sweep bypassed the real absent-root lock'); })]);
            attempt = observeQuery((query, parameters) => query.startsWith('INSERT INTO `drivers_lists`')
                && Boolean(parameters?.includes(resource.resourceId)));
            creating = admin.withLockedPermissionWrite(resource, [owner.id], async (manager, context) => {
                expect(context.root).toBeNull();
                const id = await driverService.createDriversList(owner.id, 'Concurrent same-ID creation', '',
                    undefined, undefined, resource.resourceId, manager);
                await admin.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: owner.id}, [allowRead]);
                return id;
            });
            const outcomes = Promise.allSettled([sweep, creating]);
            await requireQueryAttempt(attempt.reached, creating);
            held.release();
            const result = await outcomes;
            expect(result[0]).toMatchObject({status: 'fulfilled'});
            expect(result[1]).toEqual({status: 'fulfilled', value: resource.resourceId});
            expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: orphan.id})).toBeNull();
            expect(await personalPolicy(resource, owner.id)).toBeDefined();
            expect((await admin.readPermissionInputs([resource], owner.id))[0]?.personal?.decisions).toEqual([allowRead]);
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
            const personal = await AppDataSource.getRepository(PermissionPersonalPolicy).save({...resource, profile: {id: live.owner.id}});
            const audience = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...resource, audience: 'profile'});
            await AppDataSource.getRepository(PermissionPersonalDecision).insert({policyId: personal.id, ...reading, value: 'allow'});
            await AppDataSource.getRepository(PermissionAudienceDecision).insert({policyId: audience.id, ...reading, value: 'deny'});
            const group = await AppDataSource.getRepository(PermissionGroup).save({...resource, name: 'Orphan source'});
            await AppDataSource.getRepository(PermissionGroupMember).insert({groupId: group.id, profileId: live.owner.id});
            await AppDataSource.getRepository(PermissionGroupDecision).insert({groupId: group.id, ...reading, value: 'allow'});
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
            expect(await AppDataSource.getRepository(PermissionPersonalDecision).countBy({policyId: orphan.personal.id})).toBe(0);
            expect(await AppDataSource.getRepository(PermissionAudienceDecision).countBy({policyId: orphan.audience.id})).toBe(0);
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
                const header = await AppDataSource.getRepository(PermissionPersonalPolicy).save({...resource, profile: {id: owner.id}});
                policyId = header.id;
                await AppDataSource.getRepository(PermissionPersonalDecision).insert({policyId, ...reading, value: 'allow'});
                break;
            }
            case 'audience': {
                const header = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...resource, audience: 'profile'});
                policyId = header.id;
                await AppDataSource.getRepository(PermissionAudienceDecision).insert({policyId, ...reading, value: 'deny'});
                break;
            }
            case 'group': {
                const group = await AppDataSource.getRepository(PermissionGroup).save({...resource, name: 'Only orphan family'});
                groupId = group.id;
                await AppDataSource.getRepository(PermissionGroupMember).insert({groupId, profileId: owner.id});
                await AppDataSource.getRepository(PermissionGroupDecision).insert({groupId, ...reading, value: 'allow'});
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
        if (family === 'personal') expect(await AppDataSource.getRepository(PermissionPersonalDecision).countBy({policyId})).toBe(0);
        if (family === 'audience') expect(await AppDataSource.getRepository(PermissionAudienceDecision).countBy({policyId})).toBe(0);
        if (groupId) {
            expect(await AppDataSource.getRepository(PermissionGroupMember).countBy({groupId})).toBe(0);
            expect(await AppDataSource.getRepository(PermissionGroupDecision).countBy({groupId})).toBe(0);
        }
        if (linkId) expect(await AppDataSource.getRepository(PermissionLinkPair).countBy({linkId})).toBe(0);
    });

    it('preserves unsupported kinds and malformed identity evidence while continuing later cleanup pages', async () => {
        const unsupported = await AppDataSource.getRepository(PermissionGroup).save({
            resourceType: 'future-extension' as EntityType, resourceId: randomUUID(), name: 'Unknown source evidence'});
        const malformed = await AppDataSource.getRepository(PermissionGroup).save({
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
});
