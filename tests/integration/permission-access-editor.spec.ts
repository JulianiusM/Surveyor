/** Exercise the prepared Access controller, current server baseline and atomic Save with real policy storage.
 * A Survey outside current business adoption proves common Access validity without inventing Survey operations.
 * Broad AD inspection and exact per-cell Use/delegation stay independent; presentation never discloses rosters. */
import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, describe, expect, it} from 'vitest';
import type {PermissionCell, PermissionResourceReference} from '../../src/types/server/PermissionTypes';
import type {NormalizedPermissionAccessSaveContract, NormalizedPermissionCellSaveContract} from '../../src/types/shared/ApiSchemas';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/EntityAdminService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {savePermissionAdministration} from '../../src/backend/modules/permissions/management/commands';
import {readPreparedEntityAccess, savePreparedEntityAccess, readPreparedPermissionPolicy,
    readPreparedPermissionGroup, readPreparedPermissionRecipient, searchPreparedPermissionProfiles,
    reviewPreparedEntityAccess, reviewPreparedEntityAccessMaintenance, savePreparedEntityAccessMaintenance} from '../../src/backend/controller/entity/access';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {initializeIntegrationDatabase, closeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture} from '../support/database';

const read = {capability: 'resource.read', responsibility: 'use'} as const;
const description = {capability: 'description.read', responsibility: 'use'} as const;
let profiles: readonly Profile[];

/** Supply only the real saved Profile/account facts consumed by the shared current-control admission. */
function actor(profile: Profile) { return {profile, auth: {user: profile.user!}}; }

/** Write explicit fixture decisions through the actual coordinated canonical/compiled writer. */
async function grant(resource: PermissionResourceReference, profile: Profile, changes: readonly PermissionCell[]) {
    await withLockedPermissionWrite(resource, [profile.id], manager =>
        writePermissionDecisions(manager, resource, {kind: 'personal', profileId: profile.id}, changes));
}

/** Exercise the actual human maintenance path with an explicit acknowledgement for its reviewed input. */
async function saveMaintenance(resource: PermissionResourceReference, profile: Profile, input: NormalizedPermissionAccessSaveContract) {
    const session = actor(profile);
    const {reviewToken, prospectiveGroupIds} = await reviewPreparedEntityAccessMaintenance(resource, session, input);
    return savePreparedEntityAccessMaintenance(resource, session, input, {reviewToken, prospectiveGroupIds});
}

describe('prepared normalized common Access editor', () => {
    beforeAll(async () => {
        await withIntegrationDatabaseFixture(async () => {
            await initializeIntegrationDatabase();
            profiles = [await persistIntegrationProfile(), await persistIntegrationProfile(), await persistIntegrationProfile()];
        })();
    }, 300_000);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

    it('keeps broad policy inspection separate from editable cells and saves explicit Inherit through the actual shared command', withIntegrationDatabaseFixture(async () => {
        const [owner, manager, subject] = profiles;
        const id = randomUUID();
        await getRootRepository(AppDataSource.manager, 'survey').insert({id, owner: {id: owner.id}, title: 'Common Access'});
        const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: id};
        await grant(resource, subject, [{...read, value: 'deny'}, {...description, value: 'allow'}]);
        await grant(resource, manager, [{...description, responsibility: 'share', value: 'allow'}]);
        await savePermissionAdministration({resource, session: actor(owner), policies: [], groups: [
            {operation: 'create', name: 'Visible policy, protected roster', members: [subject.id], changes: [{...read, value: 'deny'}]},
        ]});

        // A manager lacking all underlying Use can inspect exact Deny/Allow values and totals, without ordinary Read or roster admission.
        let editor = await readPreparedEntityAccess(resource, actor(manager));
        expect(editor.pairs.every(pair => !pair.editable)).toBe(true);
        const selected = editor.policies.find(entry => entry.baseline.target.kind === 'personal'
            && entry.baseline.target.profileId === subject.id)!;
        expect(selected.name).toBe(subject.name);
        expect(selected.baseline.cells).toEqual(expect.arrayContaining([{...read, value: 'deny'}, {...description, value: 'allow'}]));
        const group = editor.policies.find(entry => entry.baseline.target.kind === 'group')!;
        expect(group.memberCount).toBe(1);
        expect(group).not.toHaveProperty('members');
        expect(group).not.toHaveProperty('memberProfileIds');
        expect(editor.effective.every(pair => !('winners' in pair) && !('sources' in pair))).toBe(true);
        await expect(reviewPreparedEntityAccess(resource, actor(manager), {policies: [{target: selected.baseline.target,
            changes: [{...description, value: 'inherit'}], editToken: selected.baseline.editToken}]})).rejects.toMatchObject({status: 403});

        // Current underlying description Use plus Share permits its local edit even while ordinary resource Read stays unavailable.
        await grant(resource, manager, [{...description, value: 'allow'}]);
        editor = await readPreparedEntityAccess(resource, actor(manager));
        expect(editor.effective.find(pair => pair.capability === read.capability && pair.responsibility === read.responsibility)?.value).toBe('unavailable');
        expect(editor.pairs.find(pair => pair.capability === description.capability && pair.responsibility === description.responsibility)?.editable).toBe(true);
        const current = editor.policies.find(entry => entry.baseline.target.kind === 'personal'
            && entry.baseline.target.profileId === subject.id)!;
        const draft: NormalizedPermissionCellSaveContract = {policies: [{target: current.baseline.target,
            changes: [{...description, value: 'inherit'}], editToken: current.baseline.editToken}]};
        const {reviewToken, prospectiveGroupIds} = await reviewPreparedEntityAccess(resource, actor(manager), draft);
        const acknowledgement = {reviewToken, prospectiveGroupIds};

        // A current field token alone supplies neither acknowledgement nor permission to change the reviewed intent.
        await expect(async () => Reflect.apply(savePreparedEntityAccess, undefined, [resource, actor(manager), draft]))
            .rejects.toMatchObject({status: 428});
        const changed: NormalizedPermissionCellSaveContract = {policies: [{...draft.policies[0]!, changes: [{...description, value: 'deny'}]}]};
        await expect(savePreparedEntityAccess(resource, actor(manager), changed, acknowledgement)).rejects.toMatchObject({status: 412});
        expect((await readPreparedPermissionPolicy(resource, actor(manager), current.baseline.target)).cells).toEqual(current.baseline.cells);
        await savePreparedEntityAccess(resource, actor(manager), draft, acknowledgement);
        const after = await readPreparedEntityAccess(resource, actor(owner));
        expect(after.policies.find(entry => entry.baseline.target.kind === 'personal'
            && entry.baseline.target.profileId === subject.id)!.baseline.cells).toEqual([{...read, value: 'deny'}]);
    }));

    it('qualifies actual candidate discovery and complete Group maintenance independently from count-only inspection', withIntegrationDatabaseFixture(async () => {
        const [owner, manager, subject] = profiles;
        const id = randomUUID();
        await getRootRepository(AppDataSource.manager, 'survey').insert({id, owner: {id: owner.id}, title: 'Qualified identities'});
        const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: id};
        await grant(resource, manager, [{...description, responsibility: 'share', value: 'allow'}]);
        let editor = await readPreparedEntityAccess(resource, actor(manager));
        expect(editor.maintenance).toEqual({personalEntries: false, createGroup: false});
        await expect(searchPreparedPermissionProfiles(resource, actor(manager), {kind: 'personalAdd'}, '')).rejects.toMatchObject({status: 403});

        // Real account prefix matching returns only stable minimal choices, including matches on the existing email population.
        await grant(resource, manager, [{...description, value: 'allow'}]);
        editor = await readPreparedEntityAccess(resource, actor(manager));
        expect(editor.maintenance).toEqual({personalEntries: true, createGroup: true});
        const candidates = await searchPreparedPermissionProfiles(resource, actor(manager), {kind: 'personalAdd'}, subject.user!.username);
        expect(candidates).toContainEqual({profileId: subject.id, name: subject.name, username: subject.user!.username, isGuest: false});
        for (const candidate of candidates) expect(Object.keys(candidate).sort()).toEqual(['isGuest', 'name', 'profileId', 'username']);
        await expect(searchPreparedPermissionProfiles(resource, actor(manager), {kind: 'personalAdd'}, subject.user!.email))
            .resolves.toContainEqual({profileId: subject.id, name: subject.name, username: subject.user!.username, isGuest: false});

        // Empty Group creation needs a positive basis; adding a carried Read decision defeats this manager's maintenance authority.
        const result = await saveMaintenance(resource, owner, {policies: [], groups: [{
            operation: 'create', name: 'Exact stored spelling ', members: [subject.id], changes: [{...read, value: 'deny'}],
        }]});
        const groupId = result.createdGroupIds[0]!;
        await expect(readPreparedPermissionGroup(resource, actor(manager), groupId)).rejects.toMatchObject({status: 403});
        await expect(searchPreparedPermissionProfiles(resource, actor(manager), {kind: 'group', groupId, changes: []}, subject.user!.username))
            .rejects.toMatchObject({status: 403});
        await expect(searchPreparedPermissionProfiles(resource, actor(manager), {kind: 'group', changes: [{...read, value: 'deny'}]}, subject.user!.username))
            .rejects.toMatchObject({status: 403});
        const baseline = await readPreparedPermissionGroup(resource, actor(owner), groupId);
        expect(baseline.name).toBe('Exact stored spelling ');
        expect(baseline.members).toEqual([{id: subject.id, name: subject.name}]);
        expect(Object.keys(baseline.members[0]!).sort()).toEqual(['id', 'name']);
        expect(baseline.policyEditToken).not.toBe(baseline.editToken);
        await saveMaintenance(resource, owner, {policies: [], groups: [{operation: 'update', groupId,
            editToken: baseline.editToken, name: 'Renamed', members: [owner.id, subject.id], changes: [{...description, value: 'allow'}]}]});
        const changed = await readPreparedPermissionGroup(resource, actor(owner), groupId);
        expect(changed.name).toBe('Renamed');
        expect(new Set(changed.members.map(member => member.id))).toEqual(new Set([owner.id, subject.id]));
        expect(changed.cells).toEqual(expect.arrayContaining([{...read, value: 'deny'}, {...description, value: 'allow'}]));
        await expect(saveMaintenance(resource, owner, {policies: [], groups: [{operation: 'delete', groupId,
            editToken: baseline.editToken}]})).rejects.toMatchObject({status: 412});
    }));

    it('uses explicit personal Add/Remove intent and rolls every ordinary Save component back on a later failure', withIntegrationDatabaseFixture(async () => {
        const [owner, manager, subject] = profiles;
        const id = randomUUID();
        await getRootRepository(AppDataSource.manager, 'survey').insert({id, owner: {id: owner.id}, title: 'Atomic complete Access'});
        const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: id};
        const selected = {kind: 'personal' as const, profileId: subject.id};
        const absent = await readPreparedPermissionPolicy(resource, actor(owner), selected);
        expect(absent.exists).toBe(false);
        await expect(readPreparedPermissionRecipient(resource, actor(owner), subject.id)).rejects.toMatchObject({status: 404});
        await expect(savePermissionAdministration({resource, session: actor(owner), policies: [{target: selected, entry: 'add', changes: [],
            editToken: absent.editToken}], groups: [{operation: 'create', name: 'Must roll back', members: [], changes: []}],
            prepare() { throw new Error('Receipt preparation failed'); }})).rejects.toThrow('Receipt preparation failed');
        expect((await readPreparedPermissionPolicy(resource, actor(owner), selected)).exists).toBe(false);
        expect((await readPreparedEntityAccess(resource, actor(owner))).policies.filter(entry => entry.baseline.target.kind === 'group')).toEqual([]);

        // An explicitly added empty header survives; selected effective results use the real saved subject branch.
        await saveMaintenance(resource, owner, {policies: [{profileId: subject.id, entry: 'add', changes: [],
            editToken: absent.editToken}], groups: []});
        let baseline = await readPreparedPermissionPolicy(resource, actor(owner), selected);
        expect(baseline.exists).toBe(true);
        expect(baseline.cells).toEqual([]);
        const effective = await readPreparedPermissionRecipient(resource, actor(owner), subject.id);
        expect(effective.profile).toEqual({id: subject.id, name: subject.name});
        expect(effective.effective.every(pair => pair.value === 'unavailable')).toBe(true);
        expect(JSON.stringify(effective)).not.toMatch(/userId|guestId|email|winning|sources|members/);

        await grant(resource, subject, [{...read, value: 'deny'}]);
        await grant(resource, manager, [{...description, value: 'allow'}, {...description, responsibility: 'share', value: 'allow'}]);
        baseline = await readPreparedPermissionPolicy(resource, actor(manager), selected);
        await expect(saveMaintenance(resource, manager, {policies: [{profileId: subject.id, entry: 'remove', changes: [],
            editToken: baseline.editToken}], groups: []})).rejects.toMatchObject({status: 403});
        const ownerBaseline = await readPreparedPermissionPolicy(resource, actor(owner), selected);
        await saveMaintenance(resource, owner, {policies: [{profileId: subject.id, entry: 'remove', changes: [],
            editToken: ownerBaseline.editToken}], groups: []});
        expect((await readPreparedPermissionPolicy(resource, actor(owner), selected)).exists).toBe(false);
    }));
});
