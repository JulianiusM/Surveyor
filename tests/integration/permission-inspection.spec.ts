import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import type {PermissionCell} from '../../src/types/PermissionDraftTypes';
import type {PermissionHeaderTarget} from '../../src/types/PermissionStorageTypes';
import type {PermissionRecipient, PermissionResourceReference} from '../../src/types/PermissionPolicyTypes';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {Guest} from '../../src/backend/modules/database/entities/user/Guest';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/EntityAdminService';
import {replacePermissionGroupMembers} from '../../src/backend/modules/database/services/PermissionStorageService';
import {inspectPermissionAccess, inspectPermissionGroupMembers, inspectPermissionRecipient} from '../../src/backend/modules/permissions/inspection';
import {checkPermissions} from '../../src/backend/modules/permissions/evaluator';
import * as policies from '../../src/backend/modules/permissions/policies';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase, withIntegrationDatabaseFixture} from '../support/database';

const reading = {capability: 'resource.read' as const, responsibility: 'use' as const};
const sharing = {...reading, responsibility: 'share' as const};
const description = {capability: 'description.read' as const, responsibility: 'use' as const};

/** Use a genuine root outside the first operational hosts; inspection remains an application-wide policy contract. */
async function root(ownerId: string): Promise<PermissionResourceReference> {
    const resource = await getRootRepository(AppDataSource.manager, 'survey').save({id: randomUUID(), owner: {id: ownerId},
        title: 'Inspection fixture', description: 'Private business content'});
    return {resourceType: 'survey', resourceId: resource.id};
}

/** Keep source preparation on the established writer rather than inserting a competing canonical/compiled shape. */
async function write(resource: PermissionResourceReference, target: PermissionHeaderTarget, changes: readonly PermissionCell[]) {
    await withLockedPermissionWrite(resource, target.kind === 'personal' ? [target.profileId] : [],
        manager => policies.writePermissionDecisions(manager, resource, target, changes));
}

/** Select an admitted full-account actor without sharing a mutable Session with the dormant feature. */
function viewer(profileId: string): PermissionRecipient {
    return {accountKind: 'fullAccount', profileId};
}

describe('guarded permission inspection', () => {
    beforeAll(async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
    beforeEach(drainIntegrationDatabaseFixtures);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(async () => {
        await drainIntegrationDatabaseFixtures();
        await closeIntegrationDatabase();
    });

    it('shows every local header and exact Group totals to an AD manager without Use while withholding roster and private fields', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const manager = await persistIntegrationProfile();
        const denied = await persistIntegrationProfile();
        const hiddenMember = await persistIntegrationProfile();
        const guest = await AppDataSource.getRepository(Guest).save({id: randomUUID(), username: 'Private guest',
            email: 'hidden-guest@example.test', token: randomUUID()});
        const guestProfile = await AppDataSource.getRepository(Profile).save({id: randomUUID(), name: 'Empty guest header', guest});
        const resource = await root(owner.id);
        await write(resource, {kind: 'personal', profileId: manager.id}, [{...sharing, value: 'allow'}]);
        await write(resource, {kind: 'personal', profileId: denied.id}, [{...description, value: 'deny'},
            {...description, responsibility: 'pass', value: 'deny'}]);
        await withLockedPermissionWrite(resource, [guestProfile.id, hiddenMember.id], async writer => {
            await policies.ensurePermissionPolicy(writer, resource, {kind: 'personal', profileId: guestProfile.id});
            const group = await policies.createPermissionGroup(writer, resource, 'Private direct roster');
            await policies.writePermissionGroupDecisions(writer, resource, group.id, [{...description, value: 'deny'}]);
            await replacePermissionGroupMembers(writer, resource, group.id, [guestProfile.id, hiddenMember.id]);
            await policies.createPermissionGroup(writer, resource, 'Empty group');
        });

        const request = {resource, recipient: viewer(manager.id)};
        const inspection = await inspectPermissionAccess(request);
        expect(inspection.effective.find(result => result.capability === reading.capability && result.responsibility === 'use'))
            .toMatchObject({effectiveValue: 'unavailable', attribution: {status: 'limited'}});
        expect(new Set(inspection.personal.map(policy => policy.target.profileId))).toEqual(new Set([manager.id, denied.id, guestProfile.id]));
        expect(inspection.personal.find(policy => policy.target.profileId === guestProfile.id))
            .toEqual({target: {kind: 'personal', profileId: guestProfile.id}, name: guestProfile.name, decisions: []});
        expect(inspection.personal.find(policy => policy.target.profileId === denied.id)?.decisions)
            .toEqual([{...description, value: 'deny'}, {...description, responsibility: 'pass', value: 'deny'}]);
        expect(inspection.audiences).toHaveLength(5);
        expect(inspection.groups).toHaveLength(2);
        const populated = inspection.groups.find(group => group.name === 'Private direct roster')!;
        const empty = inspection.groups.find(group => group.name === 'Empty group')!;
        expect(populated).toMatchObject({memberCount: 2, decisions: [{...description, value: 'deny'}]});
        expect(empty).toMatchObject({memberCount: 0, decisions: []});
        expect(Object.keys(populated).sort()).toEqual(['decisions', 'id', 'memberCount', 'name']);
        const wire = JSON.stringify(inspection);
        for (const secret of [hiddenMember.id, guest.token, guest.email!, manager.user!.email]) expect(wire).not.toContain(secret);
        expect(inspection.effective.every(result => result.attribution.status === 'limited')).toBe(true);
        await expect(inspectPermissionGroupMembers(request, populated.id)).rejects.toMatchObject({status: 403});
        await expect(inspectPermissionGroupMembers(request, empty.id)).rejects.toMatchObject({status: 403});
    }));

    it('requires every carried Group decision for roster access and rechecks lost underlying Use', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const manager = await persistIntegrationProfile();
        const member = await persistIntegrationProfile();
        const resource = await root(owner.id);
        await write(resource, {kind: 'personal', profileId: manager.id}, [{...reading, value: 'allow'}, {...sharing, value: 'allow'}]);
        const group = await withLockedPermissionWrite(resource, [member.id], async writer => {
            const created = await policies.createPermissionGroup(writer, resource, 'Qualified roster');
            await policies.writePermissionGroupDecisions(writer, resource, created.id, [{...description, value: 'deny'}]);
            await replacePermissionGroupMembers(writer, resource, created.id, [member.id]);
            return created;
        });
        const request = {resource, recipient: viewer(manager.id)};
        await expect(inspectPermissionGroupMembers(request, group.id)).rejects.toMatchObject({status: 403});
        await write(resource, {kind: 'personal', profileId: manager.id}, [{...description, value: 'allow'},
            {...description, responsibility: 'share', value: 'allow'}]);
        expect(await inspectPermissionGroupMembers(request, group.id.toUpperCase()))
            .toEqual({groupId: group.id, members: [{id: member.id, name: member.name}]});

        // An independent positive basis survives, but it cannot replace Use for the carried description decision.
        await write(resource, {kind: 'personal', profileId: manager.id}, [{...description, value: 'inherit'}]);
        await expect(inspectPermissionGroupMembers(request, group.id)).rejects.toMatchObject({status: 403});
        expect((await inspectPermissionAccess(request)).groups[0]!.memberCount).toBe(1);
    }));

    it('derives each named subject account branch and does not turn header inspection into arbitrary Profile lookup', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const account = await persistIntegrationProfile();
        const unknown = await persistIntegrationProfile();
        const guest = await AppDataSource.getRepository(Guest).save({id: randomUUID(), username: 'Guest subject', token: randomUUID()});
        const guestProfile = await AppDataSource.getRepository(Profile).save({id: randomUUID(), name: 'Guest subject', guest});
        const resource = await root(owner.id);
        await write(resource, {kind: 'audience', audience: 'guest'}, [{...reading, value: 'allow'}]);
        await withLockedPermissionWrite(resource, [account.id, guestProfile.id], async writer => {
            await policies.ensurePermissionPolicy(writer, resource, {kind: 'personal', profileId: account.id});
            await policies.ensurePermissionPolicy(writer, resource, {kind: 'personal', profileId: guestProfile.id});
        });
        const request = {resource, recipient: viewer(owner.id)};
        const accountResult = await inspectPermissionRecipient(request, account.id);
        const guestResult = await inspectPermissionRecipient(request, guestProfile.id.toUpperCase());
        expect(accountResult.effective.find(result => result.capability === reading.capability && result.responsibility === 'use')?.effectiveValue)
            .toBe('unavailable');
        expect(guestResult.effective.find(result => result.capability === reading.capability && result.responsibility === 'use')?.effectiveValue)
            .toBe('allow');
        expect(Object.keys(guestResult).sort()).toEqual(['effective', 'id', 'name']);
        expect(guestResult.effective.every(result => result.attribution.status === 'limited')).toBe(true);
        await expect(inspectPermissionRecipient(request, unknown.id)).rejects.toMatchObject({status: 404});
    }));

    it('rejects ordinary readers and anonymous viewers and does not borrow a cached management result after revocation', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const manager = await persistIntegrationProfile();
        const resource = await root(owner.id);
        await write(resource, {kind: 'audience', audience: 'everyone'}, [{...reading, value: 'allow'}]);
        const request = {resource, recipient: viewer(manager.id)};
        await expect(inspectPermissionAccess(request)).rejects.toMatchObject({status: 403});
        await expect(inspectPermissionAccess({resource, recipient: {accountKind: 'anonymous', profileId: null}}))
            .rejects.toMatchObject({status: 403});
        await write(resource, {kind: 'personal', profileId: manager.id}, [{...sharing, value: 'allow'}]);
        expect(await checkPermissions({...request, context: 'ordinary', pairs: [sharing]})).toEqual({status: 'complete', allowed: true});
        await inspectPermissionAccess(request);
        await write(resource, {kind: 'personal', profileId: manager.id}, [{...sharing, value: 'inherit'}]);
        await expect(inspectPermissionAccess(request)).rejects.toMatchObject({status: 403});
    }));
});
