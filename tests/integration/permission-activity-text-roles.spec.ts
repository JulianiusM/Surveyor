/**
 * Exercise prepared Activity shared-text, role creation and nonpersonal workload requirements through real Session, permission and DBAL owners.
 * Separate information, title management and existing-content editing guard whole compared writes; omitted text
 * preserves physical null. Role creation uses its own action independently of owned slots and role configuration.
 * These real guarded fixtures activate no normalized HTTP route, timed self action or allocation workflow.
 */

import type {PermissionCell, PermissionResourceReference} from '../../src/types/server/PermissionTypes';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import type {ActivityNonpersonalRequirementInput} from '../../src/types/server/ActivityTypes';
import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, describe, expect, it} from 'vitest';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import {ActivityRole} from '../../src/backend/modules/database/entities/activity/ActivityRole';
import {ActivityPlanTextField} from '../../src/backend/modules/database/entities/activity/ActivityPlanTextField';
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {ActivityPlanRequirementOverride} from '../../src/backend/modules/database/entities/activity/ActivityPlanRequirementOverride';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {createPermissionActivityRole} from '../../src/backend/modules/activity/management/roles';
import {readPermissionActivityRequirements, savePermissionActivityRequirements} from '../../src/backend/modules/activity/management/requirements';
import {readPermissionActivitySlotBaseline} from '../../src/backend/modules/activity/management/slots';
import {
    createPermissionActivityTextField, deletePermissionActivityTextField, patchPermissionActivityTextField,
    readPermissionActivityTextBaseline,
} from '../../src/backend/modules/activity/management/text';
import {persistIntegrationProfile, persistIntegrationPermissionSession} from '../keywords/coreDomainKeywords';
import {initializeIntegrationDatabase, closeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture} from '../support/database';

const read: PermissionCell = {capability: 'resource.read', responsibility: 'use', value: 'allow'};
const textRead: PermissionCell = {capability: 'activity.sharedText.read', responsibility: 'use', value: 'allow'};
const manage: PermissionCell = {capability: 'activity.sharedText.manage', responsibility: 'use', value: 'allow'};
const edit: PermissionCell = {capability: 'activity.sharedText.edit', responsibility: 'use', value: 'allow'};

/** Persist explicit current fixture decisions through the actual coordinated canonical/compiled writer. */
async function grant(resource: PermissionResourceReference, profile: Profile, cells: readonly PermissionCell[]): Promise<void> {
    await withLockedPermissionWrite(resource, [profile.id], manager =>
        writePermissionDecisions(manager, resource, {kind: 'personal', profileId: profile.id}, cells));
}

/**
 * Persist two genuine linked configuration roots and an actor-owned slot without supplying permission results.
 * The production actor fixture supplies a configured stored Session; a sibling witnesses actual graph scope,
 * while its separate text field can establish foreign-child refusal through the requested plan's guarded lookup.
 */
async function configurationFixture() {
    const owner = await persistIntegrationProfile();
    const editor = await persistIntegrationProfile();
    const eventId = randomUUID();
    await getRootRepository(AppDataSource.manager, 'event').save({id: eventId, owner: {id: owner.id}, title: 'Configuration Event',
        startDate: '2027-06-01', endDate: '2027-06-03'});
    const planId = randomUUID();
    const otherPlanId = randomUUID();
    await getRootRepository(AppDataSource.manager, 'activity').save([planId, otherPlanId].map(id => ({id,
        owner: {id: owner.id}, event: {id: eventId}, title: 'Configuration plan', startDate: '2027-06-01', endDate: '2027-06-03'})));
    const slot = await AppDataSource.getRepository(ActivitySlot).save({id: randomUUID(), entity: {id: planId}, profile: {id: editor.id},
        title: 'Actor owned slot', day: '2027-06-01', pos: 1});
    return {editor, otherPlanId, slot, resource: {resourceType: 'activity', resourceId: planId} as const,
        request: await persistIntegrationPermissionSession(editor)};
}

describe('prepared normalized Activity text and plan roles', () => {
    beforeAll(async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

    it('separates text information, title management and contents while preserving omission, comparisons and whole-save rollback', withIntegrationDatabaseFixture(async () => {
        const {editor, otherPlanId, resource, request} = await configurationFixture();
        const evidence = captureApiSessionAdmission(request);
        const field = await AppDataSource.getRepository(ActivityPlanTextField).save({id: randomUUID(), entity: {id: resource.resourceId},
            title: 'Stored title', text: null});
        const foreign = await AppDataSource.getRepository(ActivityPlanTextField).save({id: randomUUID(), entity: {id: otherPlanId},
            title: 'Foreign title', text: 'Foreign contents'});
        await grant(resource, editor, [read, manage]);
        await expect(readPermissionActivityTextBaseline(resource.resourceId, field.id, evidence)).rejects.toMatchObject({code: 'FORBIDDEN', status: 403});
        await expect(createPermissionActivityTextField(resource.resourceId, {title: 'Unread creation', text: ''}, evidence))
            .rejects.toMatchObject({code: 'FORBIDDEN', status: 403});
        await grant(resource, editor, [textRead]);
        for (const schema of ['ActivityTextFieldPatch', 'NormalizedActivityTextPatch'] as const) {
            const validate = contractValidator(schema);
            expect(validate({title: 'Rename only'}), schema).toBe(true);
            expect(validate({}), schema).toBe(false);
        }
        let baseline = await readPermissionActivityTextBaseline(resource.resourceId, field.id, evidence);
        expect(baseline.values).toEqual({title: 'Stored title'});
        expect(baseline.editableFields).toEqual(['title']);
        await patchPermissionActivityTextField(resource.resourceId, field.id, {title: '  Renamed  '}, baseline.editToken, evidence);
        expect(await AppDataSource.getRepository(ActivityPlanTextField).findOneByOrFail({id: field.id})).toMatchObject({title: 'Renamed', text: null});
        baseline = await readPermissionActivityTextBaseline(resource.resourceId, field.id, evidence);
        await expect(patchPermissionActivityTextField(resource.resourceId, field.id, {title: 'Mixed denied', text: 'Unauthorized'}, baseline.editToken, evidence))
            .rejects.toMatchObject({code: 'FORBIDDEN', status: 403});
        expect(await AppDataSource.getRepository(ActivityPlanTextField).findOneByOrFail({id: field.id})).toMatchObject({title: 'Renamed', text: null});
        await expect(readPermissionActivityTextBaseline(resource.resourceId, foreign.id, evidence)).rejects.toMatchObject({code: 'NOT_FOUND', status: 404});

        // Existing-content Edit supplies no title, creation or whole-field removal authority.
        await grant(resource, editor, [{...manage, value: 'inherit'}, edit]);
        baseline = await readPermissionActivityTextBaseline(resource.resourceId, field.id, evidence);
        expect(baseline.values).toEqual({text: ''});
        await patchPermissionActivityTextField(resource.resourceId, field.id, {text: 'Saved contents'}, baseline.editToken, evidence);
        await expect(deletePermissionActivityTextField(resource.resourceId, field.id, evidence)).rejects.toMatchObject({code: 'FORBIDDEN', status: 403});
        await expect(createPermissionActivityTextField(resource.resourceId, {title: 'No structure authority', text: ''}, evidence))
            .rejects.toMatchObject({code: 'FORBIDDEN', status: 403});
        await grant(resource, editor, [manage]);
        baseline = await readPermissionActivityTextBaseline(resource.resourceId, field.id, evidence);
        await patchPermissionActivityTextField(resource.resourceId, field.id, {text: 'Independent contents'}, baseline.editToken, evidence);
        await patchPermissionActivityTextField(resource.resourceId, field.id, {title: 'Independent title'}, baseline.editToken, evidence);
        await expect(patchPermissionActivityTextField(resource.resourceId, field.id, {text: 'Stale'}, baseline.editToken, evidence))
            .rejects.toMatchObject({code: 'PRECONDITION_FAILED', status: 412});
        baseline = await readPermissionActivityTextBaseline(resource.resourceId, field.id, evidence);
        await expect(patchPermissionActivityTextField(resource.resourceId, field.id, {title: 'Rolled back title', text: 'Rolled back contents'}, baseline.editToken, evidence,
            () => { throw new Error('Text receipt rejected'); })).rejects.toThrow('Text receipt rejected');
        expect(await AppDataSource.getRepository(ActivityPlanTextField).findOneByOrFail({id: field.id}))
            .toMatchObject({title: 'Independent title', text: 'Independent contents'});

        // Initial complete creation belongs to Manage even when later contents Edit is absent.
        await grant(resource, editor, [{...edit, value: 'inherit'}]);
        const input = {title: '  Captured field  ', text: 'Initial contents'};
        const creation = createPermissionActivityTextField(resource.resourceId, input, evidence);
        input.title = 'Late mutation';
        await creation;
        const added = await AppDataSource.getRepository(ActivityPlanTextField).findOneByOrFail({entity: {id: resource.resourceId}, title: 'Captured field'});
        expect(added.text).toBe('Initial contents');
        await expect(createPermissionActivityTextField(resource.resourceId, {title: 'Rollback creation', text: 'Initial'}, evidence,
            () => { throw new Error('Create receipt rejected'); })).rejects.toThrow('Create receipt rejected');
        expect(await AppDataSource.getRepository(ActivityPlanTextField).existsBy({entity: {id: resource.resourceId}, title: 'Rollback creation'})).toBe(false);
        await expect(deletePermissionActivityTextField(resource.resourceId, added.id, evidence,
            () => { throw new Error('Delete receipt rejected'); })).rejects.toThrow('Delete receipt rejected');
        expect(await AppDataSource.getRepository(ActivityPlanTextField).existsBy({id: added.id})).toBe(true);
        await deletePermissionActivityTextField(resource.resourceId, added.id, evidence);
        expect(await AppDataSource.getRepository(ActivityPlanTextField).existsBy({id: added.id})).toBe(false);
        expect(await AppDataSource.getRepository(ActivityPlanTextField).findOneByOrFail({id: foreign.id})).toMatchObject({text: 'Foreign contents'});
    }));

    it('uses its own plan-role creation grant without slot authoring and preserves reserved names, existing roles and rollback', withIntegrationDatabaseFixture(async () => {
        const {editor, resource, slot, request} = await configurationFixture();
        const evidence = captureApiSessionAdmission(request);
        await grant(resource, editor, [read, {capability: 'items.own.manage', responsibility: 'use', value: 'allow'}]);
        await expect(createPermissionActivityRole(resource.resourceId, {name: 'Owned slot supplies no role creation'}, evidence))
            .rejects.toMatchObject({code: 'FORBIDDEN', status: 403});
        await grant(resource, editor, [{capability: 'items.own.manage', responsibility: 'use', value: 'inherit'},
            {capability: 'activity.slots.roles.configure', responsibility: 'use', value: 'deny'},
            {capability: 'activity.roles.create', responsibility: 'use', value: 'allow'}]);
        await expect(readPermissionActivitySlotBaseline(resource.resourceId, slot.id, evidence)).rejects.toMatchObject({code: 'FORBIDDEN', status: 403});
        const input = {name: '  Raw named role  ', description: 'Original description', isDefault: true};
        const creation = createPermissionActivityRole(resource.resourceId, input, evidence);
        input.name = 'Late changed name';
        await creation;
        const role = await AppDataSource.getRepository(ActivityRole).findOneByOrFail({entity: {id: resource.resourceId}, title: '  Raw named role  '});
        expect(role).toMatchObject({title: '  Raw named role  ', description: 'Original description'});
        expect(Number(role.isDefault)).toBe(1);
        await createPermissionActivityRole(resource.resourceId, {name: role.title, description: 'Must not replace', isDefault: false}, evidence);
        expect(await AppDataSource.getRepository(ActivityRole).findOneByOrFail({id: role.id}))
            .toMatchObject({title: role.title, description: 'Original description', isDefault: role.isDefault});
        await expect(createPermissionActivityRole(resource.resourceId, {name: 'default'}, evidence)).rejects.toMatchObject({status: 400});
        await expect(createPermissionActivityRole(resource.resourceId, {name: 'Rolled back role'}, evidence,
            () => { throw new Error('Role receipt rejected'); })).rejects.toThrow('Role receipt rejected');
        expect(await AppDataSource.getRepository(ActivityRole).countBy({entity: {id: resource.resourceId}})).toBe(1);
    }));

    /** Check that a workload manager can edit the five intended inputs without receiving or replacing a private override. */
    it('guards nonpersonal workload requirements and preserves private overrides and timing', withIntegrationDatabaseFixture(async () => {
        const {editor, resource, request} = await configurationFixture();
        const evidence = captureApiSessionAdmission(request);
        const subject = await persistIntegrationProfile();
        const plans = AppDataSource.getRepository(ActivityPlan);
        const overrides = AppDataSource.getRepository(ActivityPlanRequirementOverride);
        const role = await AppDataSource.getRepository(ActivityRole).save({entity: {id: resource.resourceId},
            title: 'Workload role', description: 'Outside the workload projection'});
        const savedOverride = await overrides.save({entity: {id: resource.resourceId}, profile: {id: subject.id},
            role: {id: role.id}, requiredShifts: 0});
        const retained = await overrides.findOneByOrFail({id: savedOverride.id});
        const bindingDeadline = new Date('2027-05-31T18:00:00.000Z');
        await plans.update({id: resource.resourceId}, {bindingDeadline, allowExternalAssignees: true});
        const workload: PermissionCell = {capability: 'activity.requirements.manage', responsibility: 'use', value: 'allow'};
        await grant(resource, editor, [read]);
        await expect(readPermissionActivityRequirements(resource.resourceId, evidence)).rejects.toMatchObject({code: 'FORBIDDEN'});
        await grant(resource, editor, [workload]);

        // The authorized baseline exposes only editable configuration, dates and finite role labels.
        const original = await readPermissionActivityRequirements(resource.resourceId, evidence);
        expect(original.roles).toEqual([{id: String(role.id), title: 'Workload role'}]);
        expect(JSON.stringify(original)).not.toContain(subject.id);
        expect(original.values).toEqual({assignmentMode: 'FREE', generalRequiredShifts: null, roundingMode: null,
            roleRequirements: [], stayRequirements: []});
        const input: ActivityNonpersonalRequirementInput = {assignmentMode: 'REQUIRED', generalRequiredShifts: 3, roundingMode: 'CEIL',
            roleRequirements: [{roleId: String(role.id), requiredShifts: 0}],
            stayRequirements: [{stayDays: 1, requiredShifts: 0}, {stayDays: 2, requiredShifts: 1}, {stayDays: 3, requiredShifts: 3}]};
        const unauthorized = {...input, bindingDeadline: null};
        expect(() => savePermissionActivityRequirements(resource.resourceId, unauthorized, original.editToken, evidence))
            .toThrow(expect.objectContaining({code: 'VALIDATION_FAILED'}));

        // A valid save uses the existing range checks. A prior comparison and a revoked current grant both refuse another write.
        const saved = await savePermissionActivityRequirements(resource.resourceId, input, original.editToken, evidence);
        expect(saved.values).toEqual(input);
        const later = {...input, generalRequiredShifts: 6};
        await expect(savePermissionActivityRequirements(resource.resourceId, later, original.editToken, evidence))
            .rejects.toMatchObject({code: 'PRECONDITION_FAILED'});
        await grant(resource, editor, [{...workload, value: 'inherit'}]);
        await expect(savePermissionActivityRequirements(resource.resourceId, later, saved.editToken, evidence)).rejects.toMatchObject({code: 'FORBIDDEN'});
        expect(await overrides.findBy({entity: {id: resource.resourceId}})).toEqual([retained]);
        const plan = await plans.findOneByOrFail({id: resource.resourceId});
        expect(plan).toMatchObject({bindingDeadline, generalRequiredShifts: 3});
        expect(Boolean(plan.allowExternalAssignees)).toBe(true);
    }));
});
