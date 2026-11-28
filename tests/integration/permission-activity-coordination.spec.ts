/**
 * Exercise prepared existing-person Activity coordination with actual same-slot assignments and offered roles.
 * Saved-slot coordination remains separate from item authoring, self actions, plan-role creation and roster Read.
 * Native deletion and the shared old/new role writer retain membership, quota and rollback behavior without
 * target Profile qualification. These fixtures expose no incomplete browser role-replacement form.
 */

import type {PermissionCell, PermissionResourceReference} from '../../src/types/server/PermissionTypes';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, describe, expect, it} from 'vitest';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import {ActivityRole} from '../../src/backend/modules/database/entities/activity/ActivityRole';
import {ActivitySlotRole} from '../../src/backend/modules/database/entities/activity/ActivitySlotRole';
import {ActivityAssignment} from '../../src/backend/modules/database/entities/activity/ActivityAssignment';
import {ActivityAssignmentRole} from '../../src/backend/modules/database/entities/activity/ActivityAssignmentRole';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {updateRoleAssignments} from '../../src/backend/modules/activity/participation/slots';
import {deletePermissionActivityAssignment, replacePermissionActivityAssignmentRoles} from '../../src/backend/modules/activity/management/assignments';
import {persistIntegrationProfile, persistIntegrationPermissionSession} from '../keywords/coreDomainKeywords';
import {initializeIntegrationDatabase, closeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture} from '../support/database';

const read: PermissionCell = {capability: 'resource.read', responsibility: 'use', value: 'allow'};
const own: PermissionCell = {capability: 'activity.assignments.ownSlots.manage', responsibility: 'use', value: 'allow'};

/** Write real explicit decisions through the existing coordinated canonical/compiled owner. */
async function grant(resource: PermissionResourceReference, profile: Profile, cells: readonly PermissionCell[]): Promise<void> {
    await withLockedPermissionWrite(resource, [profile.id], manager =>
        writePermissionDecisions(manager, resource, {kind: 'personal', profileId: profile.id}, cells));
}

/** Create actual hidden existing assignees, owned/unowned same-plan slots and configured role quotas without evaluated grants. */
async function coordinationFixture() {
    const owner = await persistIntegrationProfile();
    const editor = await persistIntegrationProfile();
    const people = [await persistIntegrationProfile(), await persistIntegrationProfile()];
    const eventId = randomUUID();
    await getRootRepository(AppDataSource.manager, 'event').save({id: eventId, owner: {id: owner.id}, title: 'Coordination Event',
        startDate: '2027-06-01', endDate: '2027-06-03'});
    const planId = randomUUID();
    await getRootRepository(AppDataSource.manager, 'activity').save({id: planId, owner: {id: owner.id}, event: {id: eventId},
        title: 'Coordination plan', startDate: '2027-06-01', endDate: '2027-06-03'});
    const slots = await AppDataSource.getRepository(ActivitySlot).save([editor, owner].map(profile => ({id: randomUUID(),
        entity: {id: planId}, profile: {id: profile.id}, title: 'Saved slot', day: '2027-06-01', pos: 1})));
    const roles = await AppDataSource.getRepository(ActivityRole).save(['A', 'B', 'default', 'Unoffered'].map(title =>
        ({entity: {id: planId}, title, isDefault: title === 'default'})));
    await AppDataSource.getRepository(ActivitySlotRole).save([0, 1, 2].map(index =>
        ({item: {id: slots[0].id}, role: {id: roles[index].id}, maxQty: index === 2 ? 0 : 1})));
    await AppDataSource.getRepository(ActivitySlotRole).save({item: {id: slots[1].id}, role: {id: roles[0].id}, maxQty: 1});
    const assignments = await AppDataSource.getRepository(ActivityAssignment).save(people.map(profile =>
        ({entity: {id: planId}, item: {id: slots[0].id}, profile: {id: profile.id}})));
    const other = await AppDataSource.getRepository(ActivityAssignment).save({entity: {id: planId}, item: {id: slots[1].id}, profile: {id: people[0].id}});
    await AppDataSource.getRepository(ActivityAssignmentRole).save(assignments.map((assignment, index) =>
        ({assignment: {id: assignment.id}, role: {id: roles[index].id}})));
    return {editor, people, slots, roles, assignments, other, resource: {resourceType: 'activity', resourceId: planId} as const,
        request: await persistIntegrationPermissionSession(editor)};
}

/** Read current role pairs through actual ORM relations, independently of the feature's replacement implementation. */
async function rolePairs(ids: readonly number[]) {
    const pairs: number[][] = [];
    for (const id of ids) {
        const rows = await AppDataSource.getRepository(ActivityAssignmentRole).findBy({assignment: {id}});
        pairs.push(...rows.map(row => [id, row.roleId]));
    }
    return pairs.sort((left, right) => left[0] - right[0] || left[1] - right[1]);
}

describe('prepared normalized Activity existing-person coordination', () => {
    beforeAll(async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

    it('separates whole-item authoring from own-slot removal and keeps missing or unmanageable handles indistinguishable', withIntegrationDatabaseFixture(async () => {
        const {editor, people, slots, assignments, other, resource, request} = await coordinationFixture();
        const evidence = captureApiSessionAdmission(request);
        await grant(resource, editor, [read, {capability: 'items.own.manage', responsibility: 'use', value: 'allow'}]);
        await expect(deletePermissionActivityAssignment(resource.resourceId, String(assignments[0].id), evidence))
            .rejects.toMatchObject({code: 'FORBIDDEN', status: 403});
        await grant(resource, editor, [own]);
        for (const handle of [String(other.id), '2147483647']) {
            await expect(deletePermissionActivityAssignment(resource.resourceId, handle, evidence))
                .rejects.toMatchObject({code: 'FORBIDDEN', status: 403});
        }
        expect(() => deletePermissionActivityAssignment(resource.resourceId, '0', evidence))
            .toThrow(expect.objectContaining({code: 'VALIDATION_FAILED', status: 400}));
        await grant(resource, people[0], [{capability: 'activity.assignments.own.manage', responsibility: 'use', value: 'deny'}]);
        await expect(deletePermissionActivityAssignment(resource.resourceId, String(assignments[0].id), evidence,
            () => { throw new Error('Removal receipt rejected'); })).rejects.toThrow('Removal receipt rejected');
        expect(await AppDataSource.getRepository(ActivityAssignment).existsBy({id: assignments[0].id})).toBe(true);
        expect(await AppDataSource.getRepository(ActivityAssignmentRole).countBy({assignment: {id: assignments[0].id}})).toBe(1);
        await deletePermissionActivityAssignment(resource.resourceId, String(assignments[0].id), evidence);
        expect(await AppDataSource.getRepository(ActivityAssignment).existsBy({id: assignments[0].id})).toBe(false);
        expect(await AppDataSource.getRepository(ActivityAssignmentRole).countBy({assignment: {id: assignments[0].id}})).toBe(0);
        expect(await AppDataSource.getRepository(ActivityAssignment).existsBy({id: assignments[1].id})).toBe(true);
        expect(await AppDataSource.getRepository(ActivitySlot).existsBy({id: slots[0].id})).toBe(true);

        // Common coordination qualifies the actual unowned slot without borrowing its recipient's self action.
        await grant(resource, editor, [{capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'}]);
        await deletePermissionActivityAssignment(resource.resourceId, String(other.id), evidence);
        expect(await AppDataSource.getRepository(ActivityAssignment).existsBy({id: other.id})).toBe(false);
    }));

    it('reuses whole same-slot role replacement with current members, original quotas and default semantics and atomic preparation', withIntegrationDatabaseFixture(async () => {
        const {editor, slots, roles, assignments, other, resource, request} = await coordinationFixture();
        const evidence = captureApiSessionAdmission(request);
        const ids = assignments.map(row => row.id);
        const original = [[ids[0], roles[0].id], [ids[1], roles[1].id]];
        await grant(resource, editor, [read, own]);
        const input = {assignments: [{role: 'A', assignmentId: String(ids[0])}, {role: 'B', assignmentId: String(ids[1])}]};
        const save = replacePermissionActivityAssignmentRoles(resource.resourceId, slots[0].id, input, evidence);
        input.assignments[0].role = 'Unoffered';
        input.assignments[0].assignmentId = String(other.id);
        await save;
        expect(await rolePairs(ids)).toEqual(original);
        await expect(replacePermissionActivityAssignmentRoles(resource.resourceId, slots[0].id,
            {assignments: ids.map(id => ({role: 'A', assignmentId: String(id)}))}, evidence)).rejects.toMatchObject({status: 409});
        await expect(replacePermissionActivityAssignmentRoles(resource.resourceId, slots[0].id,
            {assignments: [{role: 'A', assignmentId: String(other.id)}]}, evidence)).rejects.toMatchObject({status: 400});
        await expect(replacePermissionActivityAssignmentRoles(resource.resourceId, slots[0].id,
            {assignments: [{role: 'Unoffered', assignmentId: String(ids[0])}]}, evidence)).rejects.toMatchObject({status: 400});
        expect(await rolePairs(ids)).toEqual(original);
        await expect(replacePermissionActivityAssignmentRoles(resource.resourceId, slots[1].id, {assignments: []}, evidence))
            .rejects.toMatchObject({code: 'FORBIDDEN', status: 403});
        await expect(replacePermissionActivityAssignmentRoles(resource.resourceId, slots[0].id, {assignments: []}, evidence,
            () => { throw new Error('Role replacement receipt rejected'); })).rejects.toThrow('Role replacement receipt rejected');
        expect(await rolePairs(ids)).toEqual(original);

        // A saved default offer has the same finite capacity as any other configured role.
        const defaultRoles = {assignments: ids.map(id => ({role: 'default', assignmentId: String(id)}))};
        await expect(replacePermissionActivityAssignmentRoles(resource.resourceId, slots[0].id, defaultRoles, evidence))
            .rejects.toMatchObject({status: 409, cause: 'ACTIVITY_ROLE_FULL'});
        expect(await rolePairs(ids)).toEqual(original);

        const offers = AppDataSource.getRepository(ActivitySlotRole);
        const defaultOffer = await offers.findOneByOrFail({item: {id: slots[0].id}, role: {id: roles[2].id}});
        await offers.update(defaultOffer.id, {maxQty: ids.length});
        await replacePermissionActivityAssignmentRoles(resource.resourceId, slots[0].id, defaultRoles, evidence);
        expect(await rolePairs(ids)).toEqual(ids.map(id => [id, roles[2].id]));
        expect(await AppDataSource.getRepository(ActivityAssignment).countBy({item: {id: slots[0].id}})).toBe(2);
        expect(await AppDataSource.getRepository(ActivityRole).countBy({entity: {id: resource.resourceId}})).toBe(4);
        expect(await AppDataSource.getRepository(ActivitySlotRole).countBy({item: {id: slots[0].id}})).toBe(3);

        // The real old caller adopts the same core, retaining its original permissive parseInt/null interpretation.
        await updateRoleAssignments(slots[0].id, {assignments: [{role: 'A', assignmentId: `${ids[0]} suffix`}, {role: 'B', assignmentId: null}]});
        expect(await rolePairs(ids)).toEqual([[ids[0], roles[0].id]]);
        expect(await AppDataSource.getRepository(ActivityAssignment).countBy({item: {id: slots[0].id}})).toBe(2);
    }));
});
