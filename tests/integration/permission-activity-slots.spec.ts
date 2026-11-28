/**
 * Exercise prepared normalized Activity slot admission and atomic editor writes against real metadata.
 * Current configured Session generation, actor control, Event/sibling graph containment, finite ordinary
 * or actual-owned fields, responsibility comparisons and offered-role lifetimes remain independent.
 * The native binding deadline closes own commands while separately authorized coordination can still use its guarded writers.
 */

import type {PermissionCell, PermissionResourceReference} from '../../src/types/server/PermissionTypes';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import type {TestValueFactory} from '../../src/types/tests/TestTypes';
import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, describe, expect, it} from 'vitest';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import {ActivityRole} from '../../src/backend/modules/database/entities/activity/ActivityRole';
import {ActivitySlotRole} from '../../src/backend/modules/database/entities/activity/ActivitySlotRole';
import {ActivityAssignment} from '../../src/backend/modules/database/entities/activity/ActivityAssignment';
import {ActivityAssignmentRole} from '../../src/backend/modules/database/entities/activity/ActivityAssignmentRole';
import {ActivityAssignmentRecommendation} from '../../src/backend/modules/database/entities/activity/ActivityAssignmentRecommendation';
import {Session} from '../../src/backend/modules/database/entities/session/Session';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {getActivitySlotRoles, saveActivityAssignmentRole, withActivityTransaction} from '../../src/backend/modules/database/services/activity/ActivityService';
import {register} from '../../src/backend/modules/database/services/event/EventService';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {persistSession} from '../../src/backend/modules/lib/identity/session';
import {readPermissionActivitySlotActionView} from '../../src/backend/modules/activity/reading/reading';
import {ActivityPlanTextField} from '../../src/backend/modules/database/entities/activity/ActivityPlanTextField';
import {readPermissionActivityMetadata, savePermissionActivityMetadata} from '../../src/backend/modules/activity/management/metadata';
import {previewPermissionActivityAssignment, previewPermissionActivitySelfAssignment,
    setPermissionActivitySelfAssignment} from '../../src/backend/modules/activity/management/selfAssignment';
import {deletePermissionActivityAssignment, replacePermissionActivityAssignmentRoles} from '../../src/backend/modules/activity/management/assignments';
import {applyActivityRecommendationOperations} from '../../src/backend/modules/activity/allocation/autoAssignment';
import baselineSchema from '../../src/backend/migrations/1790985600001-EstablishBaseline/schema.json';
import {PERM} from '../../src/backend/modules/lib/permissions';
import {
    createPermissionActivitySlot, deletePermissionActivitySlot, patchPermissionActivitySlot,
    readPermissionActivityOrderBaseline, readPermissionActivitySlotBaseline, reorderPermissionActivitySlots,
} from '../../src/backend/modules/activity/management/slots';
import {persistIntegrationProfile, persistIntegrationPermissionSession} from '../keywords/coreDomainKeywords';
import {EntityAdminAssignment} from '../fixtures/permissions/predecessorEntities';
import {createPredecessorPermissionTables, dropPredecessorPermissionTables,
    openPredecessorPermissionDataSource} from '../support/predecessorPermissionDatabase';
import {observeQuery} from '../support/queryScheduling';
import {initializeIntegrationDatabase, closeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture} from '../support/database';

const read: PermissionCell = {capability: 'resource.read', responsibility: 'use', value: 'allow'};
const own: PermissionCell = {capability: 'items.own.manage', responsibility: 'use', value: 'allow'};

/** Persist an explicit same-actor policy through the existing coordinated canonical/compiled writer. */
async function grant(resource: PermissionResourceReference, profile: Profile, cells: readonly PermissionCell[]): Promise<void> {
    await withLockedPermissionWrite(resource, [profile.id], manager =>
        writePermissionDecisions(manager, resource, {kind: 'personal', profileId: profile.id}, cells));
}

/**
 * Build linked real Activity roots, an attributed slot, its retained offer and a private committed participant.
 * A sibling exercises the existing Event-first graph owner. Role IDs retain genuine plan scope; no
 * generated input, permission mask, lock result or baseline is replaced by a test double.
 */
async function slotFixture() {
    const owner = await persistIntegrationProfile();
    const editor = await persistIntegrationProfile();
    const hidden = await persistIntegrationProfile();
    const eventId = randomUUID();
    await getRootRepository(AppDataSource.manager, 'event').save({id: eventId, owner: {id: owner.id}, title: 'Linked Event',
        startDate: '2027-06-01', endDate: '2027-06-03'});
    const planId = randomUUID();
    const siblingId = randomUUID();
    await getRootRepository(AppDataSource.manager, 'activity').save([planId, siblingId].map(id => ({id,
        owner: {id: owner.id}, event: {id: eventId}, title: 'Slot editor plan', startDate: '2027-06-01', endDate: '2027-06-03'})));
    const resource = {resourceType: 'activity', resourceId: planId} as const;
    const slot = await AppDataSource.getRepository(ActivitySlot).save({id: randomUUID(), entity: {id: planId},
        profile: {id: editor.id}, title: 'Initial title', description: 'Initial description', day: '2027-06-01',
        startTime: '10:00:00', endTime: '11:00:00', maxAssignees: 3, pos: 1});
    const roles = await AppDataSource.getRepository(ActivityRole).save(['Kept', 'Removed', 'Added'].map(title =>
        ({entity: {id: planId}, title, isDefault: false})));
    const foreignRole = await AppDataSource.getRepository(ActivityRole).save({entity: {id: siblingId}, title: 'Foreign', isDefault: false});
    const offers = await AppDataSource.getRepository(ActivitySlotRole).save(roles.slice(0, 2).map(role =>
        ({item: {id: slot.id}, role: {id: role.id}, maxQty: 3})));
    const assignment = await AppDataSource.getRepository(ActivityAssignment).save({entity: {id: planId}, item: {id: slot.id}, profile: {id: hidden.id}});
    return {owner, editor, hidden, resource, slot, eventId, roles, foreignRole, offers, assignment, request: await persistIntegrationPermissionSession(editor)};
}

describe('prepared normalized Activity slot commands', () => {
    beforeAll(async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

    it('admits unregistered own Take and Leave through one current grant while preserving the native late-action cutoff', withIntegrationDatabaseFixture(async () => {
        const {resource, slot, editor, hidden, assignment, request} = await slotFixture();
        const admission = captureApiSessionAdmission(request);
        const configured = AppDataSource.getRepository(ActivityPlan);
        await configured.update({id: resource.resourceId}, {allowExternalAssignees: false, bindingDeadline: null});
        const anyOwn = {capability: 'activity.assignments.own.manage', responsibility: 'use', value: 'allow'} as const;
        await grant(resource, editor, [read, own]);
        await expect(setPermissionActivitySelfAssignment(resource.resourceId, slot.id, {assigned: true}, admission))
            .rejects.toMatchObject({status: 403});

        // The actor has no Event registration and no plan-role creation grant. AR01 and the existing default-role writer suffice.
        await grant(resource, editor, [anyOwn]);
        const actor = {profile: editor, auth: {user: editor.user!}};
        expect((await readPermissionActivitySlotActionView(resource.resourceId, actor)).canSelfAssign).toBe(true);
        const warning = await previewPermissionActivitySelfAssignment(resource.resourceId, slot.id, admission);
        const key = {item: {id: slot.id}, profile: {id: editor.id}};
        const assignments = AppDataSource.getRepository(ActivityAssignment);
        const take = {assigned: true, overlapConfirmation: warning.overlapConfirmation};
        await expect(setPermissionActivitySelfAssignment(resource.resourceId, slot.id, take, admission, () => {
            throw new Error('Receipt preparation failed');
        })).rejects.toThrow('Receipt preparation failed');
        expect(await assignments.existsBy(key)).toBe(false);
        await setPermissionActivitySelfAssignment(resource.resourceId, slot.id, take, admission);
        await setPermissionActivitySelfAssignment(resource.resourceId, slot.id, take, admission);
        expect(await assignments.countBy(key)).toBe(1);

        // Leave requires the exact same current normalized authority, even for an existing signup.
        await grant(resource, editor, [{...anyOwn, value: 'deny'}]);
        expect((await readPermissionActivitySlotActionView(resource.resourceId, actor)).canSelfAssign).toBe(false);
        await expect(setPermissionActivitySelfAssignment(resource.resourceId, slot.id, {assigned: false}, admission))
            .rejects.toMatchObject({status: 403});

        // Neither current coordination nor a retained legacy grant can reopen the ordinary self-service path.
        await grant(resource, editor, [anyOwn, {capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'}]);
        await configured.update({id: resource.resourceId}, {bindingDeadline: new Date('2000-01-01T00:00:00.000Z')});
        const predecessor = await openPredecessorPermissionDataSource();
        let ownsPredecessorTables = false;
        try {
            await createPredecessorPermissionTables(predecessor);
            ownsPredecessorTables = true;
            await predecessor.getRepository(EntityAdminAssignment).insert({entityType: 'activity', entityId: resource.resourceId,
                profile: {id: editor.id}, perms: PERM.MANAGE_ASSIGNMENTS});
            expect((await readPermissionActivitySlotActionView(resource.resourceId, admission)).canSelfAssign).toBe(false);
            await expect(previewPermissionActivitySelfAssignment(resource.resourceId, slot.id, admission))
                .rejects.toMatchObject({status: 403});
            await expect(setPermissionActivitySelfAssignment(resource.resourceId, slot.id, take, admission))
                .rejects.toMatchObject({status: 403});
            await expect(setPermissionActivitySelfAssignment(resource.resourceId, slot.id, {assigned: false}, admission))
                .rejects.toMatchObject({status: 403});
            expect(await assignments.existsBy(key)).toBe(true);
        } finally {
            try { if (ownsPredecessorTables) await dropPredecessorPermissionTables(predecessor); }
            finally { await predecessor.destroy(); }
        }

        // The coordinator can still inspect a contained visible assignment and intentionally remove it.
        await expect(previewPermissionActivityAssignment(resource.resourceId, slot.id, hidden.id, admission))
            .resolves.toMatchObject({warnings: expect.any(Array)});
        await deletePermissionActivityAssignment(resource.resourceId, String(assignment.id), admission);
        expect(await assignments.existsBy({id: assignment.id})).toBe(false);
        expect(await assignments.existsBy(key)).toBe(true);

        // Reopening the deadline restores the original ordinary Leave for the same authorized actor.
        await configured.update({id: resource.resourceId}, {bindingDeadline: null});
        await setPermissionActivitySelfAssignment(resource.resourceId, slot.id, {assigned: false}, admission);
        expect(await assignments.existsBy(key)).toBe(false);
    }));

    it('keeps finite root title and description editing separate from slot ownership and unreadable description contents', withIntegrationDatabaseFixture(async () => {
        const {resource, editor, request} = await slotFixture();
        await grant(resource, editor, [read, own]);
        const evidence = captureApiSessionAdmission(request);
        await expect(readPermissionActivityMetadata(resource.resourceId, evidence)).rejects.toMatchObject({status: 403});
        await grant(resource, editor, [{capability: 'resource.title.edit', responsibility: 'use', value: 'allow'},
            {capability: 'resource.description.edit', responsibility: 'use', value: 'allow'}]);
        let baseline = await readPermissionActivityMetadata(resource.resourceId, evidence);
        expect(baseline.values).toEqual({title: 'Slot editor plan'});
        expect(Object.keys(baseline).sort()).toEqual(['editToken', 'values']);
        await expect(savePermissionActivityMetadata(resource.resourceId, {title: 'Must not save', description: 'Unreadable'}, baseline.editToken, evidence))
            .rejects.toMatchObject({status: 403});
        expect((await getRootRepository(AppDataSource.manager, 'activity').findOneByOrFail({id: resource.resourceId})).title).toBe('Slot editor plan');
        baseline = await savePermissionActivityMetadata(resource.resourceId, {title: '  Trimmed root title  '}, baseline.editToken, evidence);
        expect(baseline.values).toEqual({title: 'Trimmed root title'});

        // Independent description Read supplies only that existing field's editor; an untouched concurrent title is preserved.
        await grant(resource, editor, [{capability: 'description.read', responsibility: 'use', value: 'allow'}]);
        baseline = await readPermissionActivityMetadata(resource.resourceId, evidence);
        await getRootRepository(AppDataSource.manager, 'activity').update({id: resource.resourceId}, {title: 'Concurrent title', description: 'Concurrent description'});
        await expect(savePermissionActivityMetadata(resource.resourceId, {description: ''}, baseline.editToken, evidence)).rejects.toMatchObject({status: 412});
        baseline = await readPermissionActivityMetadata(resource.resourceId, evidence);
        await getRootRepository(AppDataSource.manager, 'activity').update({id: resource.resourceId}, {title: 'Later title'});
        const result = await savePermissionActivityMetadata(resource.resourceId, {description: ''}, baseline.editToken, evidence);
        expect(result.values).toEqual({title: 'Later title', description: null});
        await expect(savePermissionActivityMetadata(resource.resourceId, {title: 'Rejected receipt'}, result.editToken, evidence,
            () => { throw new Error('Metadata receipt failed'); })).rejects.toThrow('Metadata receipt failed');
        expect((await getRootRepository(AppDataSource.manager, 'activity').findOneByOrFail({id: resource.resourceId})).title).toBe('Later title');
    }));

    it('preserves every saved slot and assignment while date-only authority invalidates generated work inside the original rollback boundary', withIntegrationDatabaseFixture(async () => {
        const {resource, editor, hidden, slot, assignment, request} = await slotFixture();
        await grant(resource, editor, [read, {capability: 'activity.dates.edit', responsibility: 'use', value: 'allow'},
            {capability: 'assignments.others.manage', responsibility: 'use', value: 'deny'}]);
        const evidence = captureApiSessionAdmission(request);
        const baseline = await readPermissionActivityMetadata(resource.resourceId, evidence);
        expect(baseline.values).toEqual({startDate: '2027-06-01', endDate: '2027-06-03'});
        const recommendations = await AppDataSource.getRepository(ActivityAssignmentRecommendation).save([
            {id: randomUUID(), entity: {id: resource.resourceId}, item: {id: slot.id}, profile: {id: hidden.id}, manual: false},
            {id: randomUUID(), entity: {id: resource.resourceId}, item: {id: slot.id}, profile: {id: hidden.id}, manual: true},
        ]);
        await expect(savePermissionActivityMetadata(resource.resourceId, {startDate: '2027-06-02'}, baseline.editToken, evidence))
            .rejects.toMatchObject({status: 409, cause: 'ACTIVITY_DATE_RANGE_EXCLUDES_ACTIVITIES'});
        expect(await AppDataSource.getRepository(ActivitySlot).existsBy({id: slot.id})).toBe(true);
        for (const recommendation of recommendations) expect(await AppDataSource.getRepository(ActivityAssignmentRecommendation).existsBy({id: recommendation.id})).toBe(true);
        await expect(savePermissionActivityMetadata(resource.resourceId, {endDate: '2027-06-04'}, baseline.editToken, evidence,
            () => { throw new Error('Date receipt failed'); })).rejects.toThrow('Date receipt failed');
        expect((await AppDataSource.getRepository(ActivityPlan).findOneByOrFail({id: resource.resourceId})).endDate).toBe('2027-06-03');
        expect(await AppDataSource.getRepository(ActivityAssignmentRecommendation).existsBy({id: recommendations[0]!.id})).toBe(true);
        const after = await savePermissionActivityMetadata(resource.resourceId, {endDate: '2027-06-04'}, baseline.editToken, evidence);
        expect(after.values).toEqual({startDate: '2027-06-01', endDate: '2027-06-04'});
        expect(await AppDataSource.getRepository(ActivityAssignmentRecommendation).existsBy({id: recommendations[0]!.id})).toBe(false);
        expect(await AppDataSource.getRepository(ActivityAssignmentRecommendation).existsBy({id: recommendations[1]!.id})).toBe(true);
        expect(await AppDataSource.getRepository(ActivityAssignment).existsBy({id: assignment.id})).toBe(true);
        expect((await AppDataSource.getRepository(ActivitySlot).findOneByOrFail({id: slot.id})).day).toBe('2027-06-01');
    }));

    it('admits saved own-field alternatives, retains offered-role identities and rolls back the complete compared save', withIntegrationDatabaseFixture(async () => {
        const fixture = await slotFixture();
        const {resource, editor, slot, roles, foreignRole, offers, assignment, request} = fixture;
        await grant(resource, editor, [read, own,
            {capability: 'activity.slots.roles.configure', responsibility: 'use', value: 'deny'},
            {capability: 'activity.slots.capacity', responsibility: 'use', value: 'deny'}]);
        const evidence = captureApiSessionAdmission(request);
        expect(evidence.identity.profile?.id).toBe(editor.id.toUpperCase());
        const before = await readPermissionActivitySlotBaseline(resource.resourceId, slot.id, evidence);
        expect(contractValidator('ActivitySlotBaseline')(before)).toBe(true);
        expect(before.editableFields).toEqual(['title', 'description', 'startTime', 'endTime', 'maxAssignees', 'roles']);
        const input = {title: 'Captured title', maxAssignees: 0, roles: [String(roles[0].id), String(roles[2].id)]};
        const save = patchPermissionActivitySlot(resource.resourceId, slot.id, input, before.editToken, evidence);
        input.title = 'Late mutation';
        input.roles.splice(0, input.roles.length, String(foreignRole.id));
        expect(await save).toEqual({changed: true});
        expect(await AppDataSource.getRepository(ActivitySlot).findOneByOrFail({id: slot.id}))
            .toMatchObject({title: 'Captured title', maxAssignees: null});
        const currentOffers = await AppDataSource.getRepository(ActivitySlotRole).findBy({item: {id: slot.id}});
        expect(currentOffers.find(row => row.roleId === roles[0].id)).toMatchObject({id: offers[0].id, maxQty: 3});
        expect(currentOffers.find(row => row.roleId === roles[2].id)).toMatchObject({maxQty: 1});
        expect(currentOffers.some(row => row.roleId === roles[1].id)).toBe(false);
        expect(await AppDataSource.getRepository(ActivityAssignment).existsBy({id: assignment.id})).toBe(true);

        // An unrelated field update does not invalidate a submitted title comparison; a changed title does.
        const baseline = await readPermissionActivitySlotBaseline(resource.resourceId, slot.id, evidence);
        await patchPermissionActivitySlot(resource.resourceId, slot.id, {description: 'Independent'}, baseline.editToken, evidence);
        await patchPermissionActivitySlot(resource.resourceId, slot.id, {title: 'Compared title'}, baseline.editToken, evidence);
        await expect(patchPermissionActivitySlot(resource.resourceId, slot.id, {title: 'Stale title'}, baseline.editToken, evidence))
            .rejects.toMatchObject({code: 'PRECONDITION_FAILED', status: 412});

        // Invalid foreign-role membership and failed precommit preparation both leave scalar and offer rows intact.
        const current = await readPermissionActivitySlotBaseline(resource.resourceId, slot.id, evidence);
        await expect(patchPermissionActivitySlot(resource.resourceId, slot.id, {title: 'Invalid role save', roles: [String(foreignRole.id)]}, current.editToken, evidence))
            .rejects.toMatchObject({status: 400});
        await expect(patchPermissionActivitySlot(resource.resourceId, slot.id, {title: 'Rolled back', roles: []}, current.editToken, evidence,
            () => { throw new Error('Receipt rejected'); })).rejects.toThrow('Receipt rejected');
        expect(await AppDataSource.getRepository(ActivitySlot).findOneByOrFail({id: slot.id})).toMatchObject({title: 'Compared title'});
        expect((await AppDataSource.getRepository(ActivitySlotRole).findBy({item: {id: slot.id}})).map(row => row.id).sort())
            .toEqual(currentOffers.map(row => row.id).sort());
        expect(await AppDataSource.getRepository(ActivityAssignment).existsBy({id: assignment.id})).toBe(true);
        await patchPermissionActivitySlot(resource.resourceId, slot.id, {roles: []}, current.editToken, evidence);
        expect(await AppDataSource.getRepository(ActivitySlotRole).countBy({item: {id: slot.id}})).toBe(0);
        expect(await AppDataSource.getRepository(ActivityRole).countBy({entity: {id: resource.resourceId}})).toBe(3);
    }));

    it('rechecks partial field authority and exact stored Session generation before any slot or role side effect', withIntegrationDatabaseFixture(async () => {
        const {resource, editor, slot, roles, offers, request} = await slotFixture();
        await grant(resource, editor, [read, {capability: 'items.title.edit', responsibility: 'use', value: 'allow'}]);
        const evidence = captureApiSessionAdmission(request);
        const baseline = await readPermissionActivitySlotBaseline(resource.resourceId, slot.id, evidence);
        expect(baseline.editableFields).toEqual(['title']);
        expect(baseline.values).toEqual({title: 'Initial title'});
        await expect(patchPermissionActivitySlot(resource.resourceId, slot.id,
            {title: 'Mixed denied', roles: [String(roles[0].id)]}, baseline.editToken, evidence))
            .rejects.toMatchObject({code: 'FORBIDDEN', status: 403});
        await patchPermissionActivitySlot(resource.resourceId, slot.id, {title: 'Title only'}, baseline.editToken, evidence);

        // Raw exact Session evidence remains distinct from case-insensitive current business identity.
        const storedBefore = await AppDataSource.getRepository(Session).findOneByOrFail({id: request.sessionID});
        expect(JSON.parse(storedBefore.json).profile.id).toBe(editor.id.toUpperCase());
        request.session.profile = {...editor, id: editor.id.toLowerCase()};
        await persistSession(request.session);
        await expect(readPermissionActivitySlotBaseline(resource.resourceId, slot.id, evidence))
            .rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED', status: 409});
        const currentEvidence = captureApiSessionAdmission(request);
        const current = await readPermissionActivitySlotBaseline(resource.resourceId, slot.id, currentEvidence);
        request.session.frontendContext = randomUUID();
        await persistSession(request.session);
        await expect(patchPermissionActivitySlot(resource.resourceId, slot.id, {title: 'Old generation'}, current.editToken, currentEvidence))
            .rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED', status: 409});
        expect(await AppDataSource.getRepository(ActivitySlot).findOneByOrFail({id: slot.id})).toMatchObject({title: 'Title only'});
        expect((await AppDataSource.getRepository(ActivitySlotRole).findBy({item: {id: slot.id}})).map(row => row.id).sort())
            .toEqual(offers.map(row => row.id).sort());

        // The same initial title authority cannot save after current Read is revoked.
        await grant(resource, editor, [{...read, value: 'deny'}]);
        await expect(patchPermissionActivitySlot(resource.resourceId, slot.id, {title: 'Read revoked'}, current.editToken,
            captureApiSessionAdmission(request))).rejects.toMatchObject({code: 'FORBIDDEN', status: 403});
    }));

    it('uses Add for complete initial fields and removes a whole owned populated slot with its native dependent cascades', withIntegrationDatabaseFixture(async () => {
        const {resource, editor, hidden, slot, roles, foreignRole, offers, assignment, request} = await slotFixture();
        const evidence = captureApiSessionAdmission(request);
        await grant(resource, editor, [read, {capability: 'items.add', responsibility: 'use', value: 'allow'},
            {capability: 'activity.slots.roles.configure', responsibility: 'use', value: 'deny'},
            {capability: 'activity.slots.times.edit', responsibility: 'use', value: 'deny'}]);
        const input = {day: '2027-06-01', title: 'Captured new slot', description: 'Initial content', startTime: '12:00',
            endTime: '13:00', maxAssignees: 2, roles: [String(roles[0].id)]};
        const create = createPermissionActivitySlot(resource.resourceId, input, evidence);
        input.title = 'Late changed title';
        input.roles.splice(0, input.roles.length, String(foreignRole.id));
        expect(await create).toEqual({changed: true});
        const added = await AppDataSource.getRepository(ActivitySlot).findOneByOrFail({entity: {id: resource.resourceId}, title: 'Captured new slot'});
        expect(added).toMatchObject({profileId: editor.id, pos: 2, maxAssignees: 2, description: 'Initial content'});
        expect((await AppDataSource.getRepository(ActivitySlotRole).findBy({item: {id: added.id}})).map(row => row.roleId)).toEqual([roles[0].id]);
        expect(await AppDataSource.getRepository(ActivityAssignment).countBy({item: {id: added.id}})).toBe(0);
        await expect(readPermissionActivitySlotBaseline(resource.resourceId, added.id, evidence)).rejects.toMatchObject({code: 'FORBIDDEN', status: 403});

        // All initial payload validation completes before writes; rejected receipt preparation rolls back both new rows.
        const valid = {...input, title: 'Rollback new slot', roles: [String(roles[0].id)]};
        await expect(createPermissionActivitySlot(resource.resourceId, {...valid, startTime: '14:00', endTime: '13:00'}, evidence)).rejects.toMatchObject({status: 400});
        await expect(createPermissionActivitySlot(resource.resourceId, {...valid, day: '2027-06-04'}, evidence)).rejects.toMatchObject({status: 400});
        await expect(createPermissionActivitySlot(resource.resourceId, {...valid, roles: [String(foreignRole.id)]}, evidence)).rejects.toMatchObject({status: 400});
        await expect(createPermissionActivitySlot(resource.resourceId, valid, evidence,
            () => { throw new Error('Add receipt rejected'); })).rejects.toThrow('Add receipt rejected');
        expect(await AppDataSource.getRepository(ActivitySlot).countBy({entity: {id: resource.resourceId}})).toBe(2);

        // Whole saved own-item removal needs neither participant Read nor individual assignment coordination.
        await grant(resource, editor, [own]);
        const assignedRole = await AppDataSource.getRepository(ActivityAssignmentRole).save({assignment: {id: assignment.id}, role: {id: roles[0].id}});
        const proposals = await AppDataSource.getRepository(ActivityAssignmentRecommendation).save([
            {id: randomUUID(), entity: {id: resource.resourceId}, item: {id: slot.id}, profile: {id: hidden.id}},
            {id: randomUUID(), entity: {id: resource.resourceId}, item: {id: added.id}, sourceItem: {id: slot.id}, profile: {id: hidden.id}},
        ]);
        await expect(deletePermissionActivitySlot(resource.resourceId, slot.id, evidence,
            () => { throw new Error('Delete receipt rejected'); })).rejects.toThrow('Delete receipt rejected');
        expect(await AppDataSource.getRepository(ActivitySlot).existsBy({id: slot.id})).toBe(true);
        expect(await AppDataSource.getRepository(ActivityAssignmentRole).existsBy({id: assignedRole.id})).toBe(true);
        expect(await AppDataSource.getRepository(ActivitySlotRole).countBy({item: {id: slot.id}})).toBe(offers.length);
        for (const proposal of proposals) expect(await AppDataSource.getRepository(ActivityAssignmentRecommendation).existsBy({id: proposal.id})).toBe(true);
        await deletePermissionActivitySlot(resource.resourceId, slot.id, evidence);
        expect(await AppDataSource.getRepository(ActivitySlot).existsBy({id: slot.id})).toBe(false);
        expect(await AppDataSource.getRepository(ActivityAssignment).existsBy({id: assignment.id})).toBe(false);
        expect(await AppDataSource.getRepository(ActivityAssignmentRole).existsBy({id: assignedRole.id})).toBe(false);
        expect(await AppDataSource.getRepository(ActivitySlotRole).countBy({item: {id: slot.id}})).toBe(0);
        for (const proposal of proposals) expect(await AppDataSource.getRepository(ActivityAssignmentRecommendation).existsBy({id: proposal.id})).toBe(false);
        expect(await AppDataSource.getRepository(ActivityRole).countBy({entity: {id: resource.resourceId}})).toBe(3);
        expect(await AppDataSource.getRepository(ActivitySlot).existsBy({id: added.id})).toBe(true);
    }));

    it('keeps collection ordering independent from owning every slot and preserves partial repeated positions and whole-scope comparisons', withIntegrationDatabaseFixture(async () => {
        const {resource, editor, slot, request} = await slotFixture();
        const evidence = captureApiSessionAdmission(request);
        const other = await AppDataSource.getRepository(ActivitySlot).save({id: randomUUID(), entity: {id: resource.resourceId},
            profile: {id: editor.id}, title: 'Other owned slot', day: slot.day, startTime: '12:00:00', endTime: '13:00:00', pos: 2});
        await grant(resource, editor, [read, own]);
        await expect(readPermissionActivityOrderBaseline(resource.resourceId, evidence)).rejects.toMatchObject({code: 'FORBIDDEN', status: 403});
        await grant(resource, editor, [{capability: 'activity.slots.order', responsibility: 'use', value: 'allow'}]);
        const before = await readPermissionActivityOrderBaseline(resource.resourceId, evidence);
        expect(contractValidator('ActivityOrderBaseline')(before)).toBe(true);
        const input = {order: [{slotId: slot.id, position: -3}, {slotId: slot.id, position: -3}]};
        const save = reorderPermissionActivitySlots(resource.resourceId, input, before.editToken, evidence);
        input.order[0].position = 100;
        input.order.splice(1, 1, {slotId: other.id, position: 100});
        await save;
        expect(await AppDataSource.getRepository(ActivitySlot).findOneByOrFail({id: slot.id})).toMatchObject({pos: -3});
        expect(await AppDataSource.getRepository(ActivitySlot).findOneByOrFail({id: other.id})).toMatchObject({pos: 2});
        await expect(reorderPermissionActivitySlots(resource.resourceId, {order: [{slotId: other.id, position: 5}]}, before.editToken, evidence))
            .rejects.toMatchObject({code: 'PRECONDITION_FAILED', status: 412});
        const current = await readPermissionActivityOrderBaseline(resource.resourceId, evidence);
        await expect(reorderPermissionActivitySlots(resource.resourceId, {order: [{slotId: randomUUID(), position: 4}]}, current.editToken, evidence))
            .rejects.toMatchObject({code: 'NOT_FOUND', status: 404});
        await expect(reorderPermissionActivitySlots(resource.resourceId, {order: [{slotId: other.id, position: 8}]}, current.editToken, evidence,
            () => { throw new Error('Order receipt rejected'); })).rejects.toThrow('Order receipt rejected');
        expect(await AppDataSource.getRepository(ActivitySlot).findOneByOrFail({id: other.id})).toMatchObject({pos: 2});
        await reorderPermissionActivitySlots(resource.resourceId, {order: []}, current.editToken, evidence);
        expect((await readPermissionActivityOrderBaseline(resource.resourceId, evidence)).order).toEqual(current.order);
    }));

    it('assembles only implemented slot controls on the actual ordinary snapshot and refuses incomplete normalized role sources', withIntegrationDatabaseFixture(async () => {
        const {resource, editor, hidden, slot, roles, foreignRole, assignment, request} = await slotFixture();
        await grant(resource, editor, [read,
            {capability: 'items.title.edit', responsibility: 'use', value: 'allow'},
            {capability: 'activity.slots.order', responsibility: 'use', value: 'allow'},
            {capability: 'activity.assignments.own.manage', responsibility: 'use', value: 'allow'},
            {capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'},
            {capability: 'activity.sharedText.read', responsibility: 'use', value: 'allow'}]);
        await AppDataSource.getRepository(ActivityPlanTextField).save({id: randomUUID(), entity: {id: resource.resourceId}, title: 'Visible text', text: 'Ordinary contents'});
        await AppDataSource.getRepository(ActivityAssignmentRole).save({assignment: {id: assignment.id}, role: {id: roles[0].id}});
        const peer = await AppDataSource.getRepository(ActivitySlot).save({id: randomUUID(), entity: {id: resource.resourceId},
            profile: {id: hidden.id}, title: 'Peer slot', day: '2027-06-02', pos: 2});
        const peerAssignments = await AppDataSource.getRepository(ActivityAssignment).save([editor, hidden].map(profile => ({
            entity: {id: resource.resourceId}, item: {id: peer.id}, profile: {id: profile.id},
        })));
        const outside = await AppDataSource.getRepository(ActivitySlot).save({id: randomUUID(), entity: {id: resource.resourceId},
            profile: {id: editor.id}, title: 'Historical outside date', day: '2027-06-04', pos: 8});
        const evidence = captureApiSessionAdmission(request);
        const baseline = await readPermissionActivitySlotBaseline(resource.resourceId, slot.id, evidence);
        const order = await readPermissionActivityOrderBaseline(resource.resourceId, evidence);
        const view = await readPermissionActivitySlotActionView(resource.resourceId, request.session);
        expect(contractValidator('ActivityView')(view)).toBe(true);
        expect(view.orderToken).toBe(order.editToken);
        expect(order.order.some(row => row.slotId === outside.id)).toBe(true);
        expect(view.slots.some(row => row.id === outside.id)).toBe(false);
        expect(view.slots[0].editToken).toBe(baseline.editToken);
        expect(view.slots[0].capabilities).toEqual({editTitle: true, editCapacity: false, editDescription: false,
            editMeta: false, inlineMetadataAdmission: true, editRoles: false, remove: false, manageAssignments: true});
        expect(view.slots[0].assignees).toEqual([{assignmentId: String(assignment.id), name: hidden.name, roles: ['Kept']}]);
        expect(view.slots[0].roles.find(role => role.id === String(roles[0].id))).toMatchObject({assignmentId: String(assignment.id)});
        const peerView = view.slots.find(row => row.id === peer.id)!;
        expect(peerView.hiddenParticipantCount).toBe(1);
        expect(peerView.assignees).toEqual([{assignmentId: String(peerAssignments[0].id), name: editor.name, roles: []}]);
        expect(peerView.capabilities).not.toHaveProperty('manageAssignments');
        expect(view.canSelfAssign).toBe(true);
        expect(view.textFields?.[0]).toMatchObject({title: 'Visible text', text: 'Ordinary contents'});
        expect(view.textFields?.[0]).not.toHaveProperty('capabilities');
        expect(view.textFields?.[0]).not.toHaveProperty('editToken');
        for (const person of view.slots[0].assignees) expect(person).not.toHaveProperty('id');

        // Anonymous ordinary entry renders the same schedule safely without borrowing an identified command route.
        await withLockedPermissionWrite(resource, [], manager => writePermissionDecisions(manager, resource,
            {kind: 'audience', audience: 'everyone'}, [read]));
        const anonymous = await readPermissionActivitySlotActionView(resource.resourceId, {});
        expect(contractValidator('ActivityView')(anonymous)).toBe(true);
        expect(Object.values(anonymous.slots[0].capabilities!).every(value => value === false)).toBe(true);
        expect(anonymous.slots[0].capabilities).not.toHaveProperty('manageAssignments');
        expect(anonymous).not.toHaveProperty('orderToken');
        expect(anonymous.canSelfAssign).toBe(false);

        // Offered roles have set semantics even when created in the opposite order from their numeric identities.
        await grant(resource, editor, [own]);
        let ownBaseline = await readPermissionActivitySlotBaseline(resource.resourceId, slot.id, evidence);
        await patchPermissionActivitySlot(resource.resourceId, slot.id, {roles: []}, ownBaseline.editToken, evidence);
        ownBaseline = await readPermissionActivitySlotBaseline(resource.resourceId, slot.id, evidence);
        await patchPermissionActivitySlot(resource.resourceId, slot.id, {roles: [String(roles[2].id), String(roles[0].id)]}, ownBaseline.editToken, evidence);
        ownBaseline = await readPermissionActivitySlotBaseline(resource.resourceId, slot.id, evidence);
        expect(ownBaseline.values.roles).toEqual([String(roles[0].id), String(roles[2].id)]);
        expect((await readPermissionActivitySlotActionView(resource.resourceId, request.session)).slots[0].editToken).toBe(ownBaseline.editToken);

        // Independent slot/role FKs permit this malformed source; normalized consumers must refuse its whole projection.
        const malformed = await AppDataSource.getRepository(ActivitySlotRole).save({item: {id: slot.id}, role: {id: foreignRole.id}, maxQty: 2});
        try {
            const legacy = await getActivitySlotRoles(resource.resourceId);
            expect(legacy[slot.id].some(role => role.id === foreignRole.id)).toBe(false);
            await expect(readPermissionActivitySlotActionView(resource.resourceId, request.session)).rejects.toMatchObject({status: 503});
            expect(await AppDataSource.getRepository(ActivitySlotRole).existsBy({id: malformed.id})).toBe(true);
        } finally {
            await AppDataSource.getRepository(ActivitySlotRole).delete(malformed.id);
        }
    }));

    it('enforces configured default role quotas in Activity writers and retains the SQL backstop', withIntegrationDatabaseFixture(async () => {
        const {resource, slot, eventId, owner, editor, hidden, assignment, request} = await slotFixture();
        const planId = resource.resourceId;
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const editorAdmission = captureApiSessionAdmission(request);
        const hiddenAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(hidden));
        const take = {assigned: true};
        const role = await AppDataSource.getRepository(ActivityRole).save({entity: {id: planId}, title: 'default', isDefault: true});
        const offers = AppDataSource.getRepository(ActivitySlotRole);
        const offer = await offers.save({item: {id: slot.id}, role: {id: role.id}, maxQty: 1});
        const assignments = AppDataSource.getRepository(ActivityAssignment);
        const links = AppDataSource.getRepository(ActivityAssignmentRole);
        const ownerAssignment = {item: {id: slot.id}, profile: {id: owner.id}};
        const runner = AppDataSource.createQueryRunner();
        try {
            await runner.query('DROP TRIGGER IF EXISTS trg_check_slot_role_limit');
            await runner.query(baselineSchema.triggerDdl);
            expect(await runner.query("SHOW TRIGGERS WHERE `Trigger` = 'trg_check_slot_role_limit'")).toHaveLength(1);
        } finally { await runner.release(); }
        for (const profile of [editor, hidden]) {
            await grant(resource, profile, [read, {capability: 'activity.assignments.own.manage', responsibility: 'use', value: 'allow'}]);
        }

        /** A feature refusal precedes assignment persistence even while the database trigger is armed. */
        async function expectRoleFull(operation: TestValueFactory<Promise<unknown>>): Promise<void> {
            const writes: string[] = [];
            const observer = observeQuery(query => {
                if (/^(?:INSERT INTO|UPDATE|DELETE FROM)\s+(?:`[^`]+`\.)?`activity_(?:assignments|assignment_roles)`/iu.test(query)) {
                    writes.push(query);
                }
                return false;
            });
            try { await expect(operation()).rejects.toMatchObject({status: 409, cause: 'ACTIVITY_ROLE_FULL'}); }
            finally { observer.stop(); }
            expect(writes).toEqual([]);
        }

        // An implicit default uses the saved quota, and retrying the existing link remains a no-op.
        await setPermissionActivitySelfAssignment(planId, slot.id, take, editorAdmission);
        await setPermissionActivitySelfAssignment(planId, slot.id, take, editorAdmission);
        await expectRoleFull(() => setPermissionActivitySelfAssignment(planId, slot.id, take, ownerAdmission));
        expect(await assignments.existsBy(ownerAssignment)).toBe(false);
        const editorAssignment = await assignments.findOneByOrFail({item: {id: slot.id}, profile: {id: editor.id}});
        expect(await links.countBy({assignment: {id: editorAssignment.id}, role: {id: role.id}})).toBe(1);

        // A coordinator replaces the whole link set only if its final capacity qualifies.
        const move = {assignmentId: String(assignment.id), role: 'default'};
        const keep = {assignmentId: String(editorAssignment.id), role: 'default'};
        await expectRoleFull(() => replacePermissionActivityAssignmentRoles(planId, slot.id, {assignments: [move, keep]}, ownerAdmission));
        expect(await links.countBy({assignment: {id: assignment.id}, role: {id: role.id}})).toBe(0);
        expect(await links.countBy({assignment: {id: editorAssignment.id}, role: {id: role.id}})).toBe(1);
        await replacePermissionActivityAssignmentRoles(planId, slot.id, {assignments: [move]}, ownerAdmission);

        await register(eventId, '2027-06-01', '2027-06-03', owner.id);
        const add = {itemId: slot.id, profileId: owner.id, operation: 'ASSIGN' as const};
        const remove = {itemId: slot.id, profileId: hidden.id, operation: 'UNASSIGN' as const};
        await expectRoleFull(() => applyActivityRecommendationOperations(planId, [add]));
        await offers.update(offer.id, {maxQty: 0});
        await setPermissionActivitySelfAssignment(planId, slot.id, take, hiddenAdmission);
        await expectRoleFull(() => applyActivityRecommendationOperations(planId, [remove, add], undefined, undefined, 'registered-and-committed'));
        expect(await assignments.existsBy({id: assignment.id})).toBe(true);
        expect(await assignments.existsBy(ownerAssignment)).toBe(false);

        // Releasing the existing default frees a quota in the same reviewed batch.
        await offers.update(offer.id, {maxQty: 1});
        await applyActivityRecommendationOperations(planId, [remove, add], undefined, undefined, 'registered-and-committed');
        expect(await assignments.existsBy({id: assignment.id})).toBe(false);
        const accepted = await assignments.findOneByOrFail(ownerAssignment);
        expect(await links.countBy({assignment: {id: accepted.id}, role: {id: role.id}})).toBe(1);

        // A direct persistence attempt still hits the independent database limit.
        await expect(withActivityTransaction(manager => saveActivityAssignmentRole(manager, planId, slot.id,
            editor.id, role.id, editorAssignment.id))).rejects.toThrow('Role capacity reached for this slot');
        expect(await links.countBy({assignment: {id: editorAssignment.id}, role: {id: role.id}})).toBe(0);
    }));
});
