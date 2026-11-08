import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import type {PermissionCell} from '../../src/types/PermissionDraftTypes';
import type {PermissionResourceReference} from '../../src/types/PermissionPolicyTypes';
import type {PermissionPolicyMutation} from '../../src/types/PermissionAdministrationTypes';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {Guest} from '../../src/backend/modules/database/entities/user/Guest';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {readPermissionAccess, withLockedPermissionWrite} from '../../src/backend/modules/database/services/EntityAdminService';
import {PERMISSION_MAX_COMPILED_BYTES} from '../../src/backend/modules/permissions/compilation';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/policies';
import {readPermissionGroupEdit, readPermissionPolicyEdit} from '../../src/backend/modules/permissions/administration';
import {savePermissionAdministration} from '../../src/backend/modules/permissions/commands';
import {readPermissionAssociation} from '../../src/backend/modules/event/linkage';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase, withIntegrationDatabaseFixture} from '../support/database';

const reading: PermissionCell = {capability: 'resource.read', responsibility: 'use', value: 'allow'};
const sharing: PermissionCell = {...reading, responsibility: 'share'};
const description: PermissionCell = {capability: 'description.read', responsibility: 'use', value: 'allow'};

function actor(profile: Profile) {
    return {profile, auth: {user: profile.user!}};
}

/** A Survey witnesses universal administration beyond the initially adopted operational hosts. */
async function fixture() {
    const owner = await persistIntegrationProfile();
    const manager = await persistIntegrationProfile();
    const subject = await persistIntegrationProfile();
    const root = await getRootRepository(AppDataSource.manager, 'survey').save({id: randomUUID(), owner: {id: owner.id}, title: 'P4 guarded administration'});
    const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: root.id};
    return {owner, manager, subject, resource};
}

/** Fixture grants use the existing writer and real transaction; no mocked permission result authorizes a command. */
async function grant(resource: PermissionResourceReference, profile: Profile, changes: readonly PermissionCell[]) {
    await withLockedPermissionWrite(resource, [profile.id], transaction =>
        writePermissionDecisions(transaction, resource, {kind: 'personal', profileId: profile.id}, changes));
}

async function save(resource: PermissionResourceReference, profile: Profile, policies: readonly PermissionPolicyMutation[]) {
    return savePermissionAdministration({resource, session: actor(profile), policies, groups: []});
}

describe('guarded normalized permission administration', () => {
    beforeAll(async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
    beforeEach(drainIntegrationDatabaseFixtures);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

    it('retains personal identity, empty headers, omitted cells and atomic Add/Remove qualification', withIntegrationDatabaseFixture(async () => {
        const {owner, manager, subject, resource} = await fixture();
        const target = {kind: 'personal' as const, profileId: subject.id};
        const first = await readPermissionPolicyEdit(resource, target, actor(owner));
        await save(resource, owner, [{target, entry: 'add', changes: [reading, {...description, responsibility: 'share', value: 'deny'}], editToken: first.editToken}]);
        const header = await AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail({...resource, profile: {id: subject.id}});
        await grant(resource, manager, [reading, sharing]);
        const partial = await readPermissionPolicyEdit(resource, target, actor(manager));
        // A positive basis alone cannot remove an unrelated Deny and widen the subject's authority.
        await expect(save(resource, manager, [{target, entry: 'remove', changes: [], editToken: partial.editToken}])).rejects.toMatchObject({status: 403});
        expect((await readPermissionPolicyEdit(resource, target, actor(owner))).cells).toEqual(partial.cells);
        let baseline = await readPermissionPolicyEdit(resource, target, actor(owner));
        await save(resource, owner, [{target, changes: [{...reading, value: 'inherit'}], editToken: baseline.editToken}]);
        baseline = await readPermissionPolicyEdit(resource, target, actor(owner));
        expect(baseline.cells).toEqual([{...description, responsibility: 'share', value: 'deny'}]);
        await save(resource, owner, [{target, changes: [{...description, responsibility: 'share', value: 'inherit'}], editToken: baseline.editToken}]);
        expect((await AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail({...resource, profile: {id: subject.id}})).id).toBe(header.id);
        baseline = await readPermissionPolicyEdit(resource, target, actor(owner));
        expect(baseline.cells).toEqual([]);
        await grant(resource, manager, [sharing, {...reading, value: 'inherit'}]);
        const denied = await readPermissionPolicyEdit(resource, target, actor(manager));
        await expect(save(resource, manager, [{target, entry: 'remove', changes: [], editToken: denied.editToken}])).rejects.toMatchObject({status: 403});
        await save(resource, owner, [{target, entry: 'remove', changes: [], editToken: baseline.editToken}]);
        expect(await AppDataSource.getRepository(PermissionPersonalPolicy).findOneBy({...resource, profile: {id: subject.id}})).toBeNull();
        expect(await AppDataSource.getRepository(Profile).findOneBy({id: subject.id})).not.toBeNull();
    }));

    it('rejects a partly authorized Save in full and never authorizes later cells from proposed grants', withIntegrationDatabaseFixture(async () => {
        const {owner, manager, resource} = await fixture();
        await grant(resource, manager, [reading, sharing]);
        const target = {kind: 'audience' as const, audience: 'profile' as const};
        const baseline = await readPermissionPolicyEdit(resource, target, actor(manager));
        await expect(save(resource, manager, [{target, changes: [reading, description], editToken: baseline.editToken}]))
            .rejects.toMatchObject({status: 403});
        expect((await readPermissionPolicyEdit(resource, target, actor(owner))).cells).toEqual([]);
        const self = {kind: 'personal' as const, profileId: manager.id};
        const ownBaseline = await readPermissionPolicyEdit(resource, self, actor(manager));
        await expect(save(resource, manager, [
            {target: self, changes: [{...description, responsibility: 'share'}], editToken: ownBaseline.editToken},
            {target, changes: [description], editToken: baseline.editToken},
        ])).rejects.toMatchObject({status: 403});
        expect((await readPermissionPolicyEdit(resource, target, actor(owner))).cells).toEqual([]);
    }));

    it('permits an independent higher management basis without manufacturing Share or allowing missing Use', withIntegrationDatabaseFixture(async () => {
        const {manager, subject, resource} = await fixture();
        await grant(resource, manager, [reading, {...reading, responsibility: 'appoint'}]);
        const target = {kind: 'personal' as const, profileId: subject.id};
        const baseline = await readPermissionPolicyEdit(resource, target, actor(manager));
        await save(resource, manager, [{target, entry: 'add', changes: [], editToken: baseline.editToken}]);
        const created = await savePermissionAdministration({resource, session: actor(manager), policies: [], groups: [
            {operation: 'create', name: 'Independent Appoint basis', members: [], changes: []},
        ]});
        expect(created.createdGroupIds).toHaveLength(1);
        const current = await readPermissionPolicyEdit(resource, target, actor(manager));
        await expect(save(resource, manager, [{target, changes: [reading], editToken: current.editToken}])).rejects.toMatchObject({status: 403});
        await grant(resource, manager, [{...reading, value: 'inherit'}]);
        await expect(savePermissionAdministration({resource, session: actor(manager), policies: [], groups: [
            {operation: 'create', name: 'No positive Use', members: [], changes: []},
        ]})).rejects.toMatchObject({status: 403});
    }));

    it('keeps association consent independent of the same Save and rolls back association consequences on stale local edits', withIntegrationDatabaseFixture(async () => {
        const {owner, manager} = await fixture();
        const events = [];
        for (let index = 0; index < 2; index++) events.push(await getRootRepository(AppDataSource.manager, 'event').save({
            id: randomUUID(), owner: {id: owner.id}, title: 'Consent Event', startDate: '2027-06-01', endDate: '2027-06-03',
        }));
        const child = await getRootRepository(AppDataSource.manager, 'packing').save({id: randomUUID(), owner: {id: owner.id},
            title: 'Independent consent', event: {id: events[0]!.id}});
        const resource: PermissionResourceReference = {resourceType: 'packing', resourceId: child.id};
        const first: PermissionResourceReference = {resourceType: 'event', resourceId: events[0]!.id};
        const second: PermissionResourceReference = {resourceType: 'event', resourceId: events[1]!.id};
        const uses: readonly PermissionCell[] = [
            {capability: 'connections.read', responsibility: 'use', value: 'allow'},
            {capability: 'connections.manage', responsibility: 'use', value: 'allow'},
        ];
        const shares = uses.map(cell => ({...cell, responsibility: 'share' as const}));
        await grant(first, manager, [...uses, ...shares]);
        await grant(second, manager, uses);
        await grant(resource, manager, uses.map(cell => ({...cell, value: 'deny'})));
        await AppDataSource.getRepository(PermissionAcceptance).save(shares.map(pair => ({...resource, capability: pair.capability, responsibility: pair.responsibility})));
        const target = {kind: 'personal' as const, profileId: manager.id};
        let policy = await readPermissionPolicyEdit(resource, target, actor(manager));
        const association = await readPermissionAssociation(resource, actor(manager));
        const change = {eventId: second.resourceId, expectedEventId: first.resourceId, editToken: association.editToken};
        await expect(savePermissionAdministration({resource, session: actor(manager), groups: [], association: change,
            policies: [{target, changes: uses, editToken: policy.editToken}]})).rejects.toMatchObject({status: 403});
        expect((await AppDataSource.getRepository(PackingList).findOneByOrFail({id: child.id})).eventId).toBe(first.resourceId);
        expect((await readPermissionPolicyEdit(resource, target, actor(owner))).cells).toEqual(uses.map(cell => ({...cell, value: 'deny'})));

        // A separately committed grant supplies real independent consent. A later ordinary Save still must not
        // commit its association when another submitted component has a stale responsibility baseline.
        await save(resource, manager, [{target, changes: uses, editToken: policy.editToken}]);
        policy = await readPermissionPolicyEdit(resource, target, actor(manager));
        await grant(resource, manager, [description]);
        await expect(savePermissionAdministration({resource, session: actor(manager), groups: [], association: change,
            policies: [{target, changes: [{...uses[0]!, value: 'deny'}], editToken: policy.editToken}]})).rejects.toMatchObject({status: 412});
        expect((await AppDataSource.getRepository(PackingList).findOneByOrFail({id: child.id})).eventId).toBe(first.resourceId);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(resource)).toBe(2);
    }));

    it('compares responsibility blocks, preserves independent edits and accepts change-then-restore current values', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await fixture();
        const target = {kind: 'audience' as const, audience: 'profile' as const};
        const original = await readPermissionPolicyEdit(resource, target, actor(owner));
        await save(resource, owner, [{target, changes: [reading], editToken: original.editToken}]);
        const baseline = await readPermissionPolicyEdit(resource, target, actor(owner));
        await save(resource, owner, [{target, changes: [sharing], editToken: baseline.editToken}]);
        await save(resource, owner, [{target, changes: [{...reading, value: 'deny'}], editToken: baseline.editToken}]);
        let current = await readPermissionPolicyEdit(resource, target, actor(owner));
        expect(current.cells).toContainEqual(sharing);
        await save(resource, owner, [{target, changes: [description], editToken: current.editToken}]);
        await expect(save(resource, owner, [{target, changes: [reading], editToken: current.editToken}])).rejects.toMatchObject({status: 412});
        current = await readPermissionPolicyEdit(resource, target, actor(owner));
        await save(resource, owner, [{target, changes: [{...description, value: 'inherit'}], editToken: current.editToken}]);
        current = await readPermissionPolicyEdit(resource, target, actor(owner));
        await save(resource, owner, [{target, changes: [reading], editToken: current.editToken}]);
        const before = await readPermissionPolicyEdit(resource, target, actor(owner));
        await save(resource, owner, [{target, changes: [{...reading, value: 'deny'}], editToken: before.editToken}]);
        current = await readPermissionPolicyEdit(resource, target, actor(owner));
        await save(resource, owner, [{target, changes: [reading], editToken: current.editToken}]);
        await save(resource, owner, [{target, changes: [description], editToken: before.editToken}]);
        expect((await readPermissionPolicyEdit(resource, target, actor(owner))).cells).toContainEqual(description);
    }));

    it('checks every current and proposed Group decision for maintenance but keeps policy-only editing granular', withIntegrationDatabaseFixture(async () => {
        const {owner, manager, subject, resource} = await fixture();
        await grant(resource, manager, [reading, sharing]);
        const created = await savePermissionAdministration({resource, session: actor(owner), policies: [], groups: [
            {operation: 'create', name: 'Mixed responsibility', members: [subject.id], changes: [reading, {...description, value: 'deny'}]},
        ]});
        const id = created.createdGroupIds[0]!;
        const group = await readPermissionGroupEdit(resource, id, actor(owner));
        await expect(readPermissionGroupEdit(resource, id, actor(manager))).rejects.toMatchObject({status: 403});
        await expect(savePermissionAdministration({resource, session: actor(manager), policies: [], groups: [
            {operation: 'update', groupId: id, name: 'Escalated', members: [manager.id],
                changes: [{...description, value: 'inherit'}], editToken: group.editToken},
        ]})).rejects.toMatchObject({status: 403});
        const policy = await readPermissionPolicyEdit(resource, {kind: 'group', groupId: id}, actor(manager));
        await save(resource, manager, [{target: policy.target, changes: [{...reading, value: 'deny'}], editToken: policy.editToken}]);
        const current = await readPermissionGroupEdit(resource, id, actor(owner));
        expect(current.name).toBe('Mixed responsibility');
        expect(current.memberProfileIds).toEqual([subject.id]);
        expect(current.decisions).toContainEqual({...description, value: 'deny'});
    }));

    it('compares whole member sets and rolls back preceding policy writes on a stale Group component', withIntegrationDatabaseFixture(async () => {
        const {owner, manager, subject, resource} = await fixture();
        const created = await savePermissionAdministration({resource, session: actor(owner), policies: [], groups: [
            {operation: 'create', name: 'Membership', members: [subject.id], changes: []},
        ]});
        const id = created.createdGroupIds[0]!;
        const original = await readPermissionGroupEdit(resource, id, actor(owner));
        await savePermissionAdministration({resource, session: actor(owner), policies: [], groups: [
            {operation: 'update', groupId: id, members: [subject.id, manager.id], editToken: original.editToken},
        ]});
        const target = {kind: 'audience' as const, audience: 'profile' as const};
        const policy = await readPermissionPolicyEdit(resource, target, actor(owner));
        await expect(savePermissionAdministration({resource, session: actor(owner), policies: [
            {target, changes: [reading], editToken: policy.editToken},
        ], groups: [{operation: 'update', groupId: id, members: [], editToken: original.editToken}]})).rejects.toMatchObject({status: 412});
        expect((await readPermissionPolicyEdit(resource, target, actor(owner))).cells).toEqual([]);
        expect([...(await readPermissionGroupEdit(resource, id, actor(owner))).memberProfileIds].sort()).toEqual([subject.id, manager.id].sort());
    }));

    it('rechecks revoked authority after the actual command waits behind existing source locks', withIntegrationDatabaseFixture(async () => {
        const {manager, resource} = await fixture();
        await grant(resource, manager, [reading, sharing]);
        const target = {kind: 'audience' as const, audience: 'profile' as const};
        const baseline = await readPermissionPolicyEdit(resource, target, actor(manager));
        let pending: Promise<unknown> | undefined;
        await withLockedPermissionWrite(resource, [manager.id], async transaction => {
            // The command starts while this real source writer retains identity/root locks.
            pending = save(resource, manager, [{target, changes: [reading], editToken: baseline.editToken}]).catch(error => error);
            await writePermissionDecisions(transaction, resource, {kind: 'personal', profileId: manager.id}, [{...reading, value: 'deny'}]);
        });
        expect(await pending).toMatchObject({status: 403});
        const [stored] = await readPermissionAccess([resource], PERMISSION_MAX_COMPILED_BYTES);
        expect(stored!.audiences).toEqual([]);
    }));

    it('admits a real Guest controller and rejects another Guest authentication before writing', withIntegrationDatabaseFixture(async () => {
        const {resource} = await fixture();
        const guest = await AppDataSource.getRepository(Guest).save({id: randomUUID(), username: 'P4 guest actor', token: randomUUID()});
        const other = await AppDataSource.getRepository(Guest).save({id: randomUUID(), username: 'Other guest actor', token: randomUUID()});
        const profile = await AppDataSource.getRepository(Profile).save({id: randomUUID(), name: 'Guest manager', guest});
        await grant(resource, profile, [reading, sharing]);
        const session = {profile, auth: {guest}};
        const target = {kind: 'audience' as const, audience: 'profile' as const};
        const before = await readPermissionPolicyEdit(resource, target, session);
        await savePermissionAdministration({resource, session, groups: [], policies: [
            {target, changes: [reading], editToken: before.editToken},
        ]});
        const current = await readPermissionPolicyEdit(resource, target, session);
        expect(current.cells).toEqual([reading]);
        await expect(savePermissionAdministration({resource, session: {profile, auth: {guest: other}}, groups: [], policies: [
            {target, changes: [{...reading, value: 'deny'}], editToken: current.editToken},
        ]})).rejects.toMatchObject({status: 403});
        expect((await readPermissionPolicyEdit(resource, target, session)).cells).toEqual([reading]);
    }));
});
