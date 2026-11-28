/**
 * Exercises native Activity creation/editing, participant identity/counts and linked requirement/recommendation workflows.
 * Real ORM fixtures and shared feature owners retain assignments, role/text lifetimes, attendance, saved provenance and
 * review/application effects. Queued-generation stories observe the real coordinator/executor, using its compiled worker
 * or source fallback; seeded review stories use the generated writer without claiming calculation coverage.
 * Direct sessions/grants do not establish HTTP or login behavior.
 */

import {updateRootHeader} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {
    quickAddSlot, addActivityRole, assignActivityAssignmentRole,
} from '../../src/backend/modules/activity/participation/slots';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {readPermissionActivityExport, readPermissionActivitySlotActionView} from '../../src/backend/modules/activity/reading/reading';
import {
    deletePermissionActivitySlot, patchPermissionActivitySlot, readPermissionActivityOrderBaseline, readPermissionActivitySlotBaseline,
    reorderPermissionActivitySlots,
} from '../../src/backend/modules/activity/management/slots';
import {deletePermissionActivityAssignment} from '../../src/backend/modules/activity/management/assignments';
import {patchPermissionActivityTextField, readPermissionActivityTextBaseline} from '../../src/backend/modules/activity/management/text';
import {previewPermissionActivitySelfAssignment, setPermissionActivitySelfAssignment} from '../../src/backend/modules/activity/management/selfAssignment';
import {queuePermissionActivityRecommendations, readPermissionActivityRecommendationJob} from '../../src/backend/modules/activity/management/recommendations';
import {
    getRecommendations, getRecommendationWarningPreview, updateRecommendations, applyRecommendations,
} from '../../src/backend/modules/activity/recommendations/recommendations';
import {randomUUID} from 'node:crypto';
import {
    saveGeneratedRecommendations, projectActivityAssignees,
} from '../../src/backend/modules/activity/allocation/autoAssignment';
import {calculateBaselineRequirement} from '../../src/backend/modules/activity/participation/requirements';

import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import * as activityController from '../../src/backend/controller/activityController';

import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';

import {Profile} from '../../src/backend/modules/database/entities/user/Profile';

import {ActivityAssignment} from '../../src/backend/modules/database/entities/activity/ActivityAssignment';
import {ActivityPlanRequirement} from '../../src/backend/modules/database/entities/activity/ActivityPlanRequirement';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import * as activityService from '../../src/backend/modules/database/services/activity/ActivityService';
import * as requirementService from '../../src/backend/modules/database/services/activity/ActivityRequirementService';
import * as recommendationService from '../../src/backend/modules/database/services/activity/ActivityRecommendationService';

import {createStayRequirementSchedule} from '../factories/activityRequirementFactory';
import {
    assignActivitySlot, createActivityPlanWithSlot, createEventActivityPlan, createIntegrationEvent, grantIntegrationActivitySignup,
    persistIntegrationPermissionSession, persistIntegrationProfile, prepareIntegrationProfileFixture, registerEventAttendance,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';
import {createTextField, deleteTextField} from '../../src/backend/modules/activity/participation/text';

let owner: Profile;
let participant: Profile;
let secondParticipant: Profile;

/** Exercise production admission and await its real queued job before asserting saved recommendations.
 * Executor selection may be the compiled worker or source fallback; terminal job observation does not prove thread selection. */
async function generateQueuedRecommendations(planId: string): Promise<void> {
    const evidence = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
    const queued = await queuePermissionActivityRecommendations(planId, evidence);

    // Observe the same bounded job API as clients; terminal failures must fail this test immediately.
    for (let attempt = 0; attempt < 100; attempt += 1) {
        const {job} = await readPermissionActivityRecommendationJob(planId, queued.job.id, evidence);
        if (!['QUEUED', 'RUNNING'].includes(job.status)) {
            expect(job.status).toBe('COMPLETE');
            return;
        }
        await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error('Recommendation job did not finish before the existing observation deadline');
}

/** Seed review/application inputs through the actual generated-recommendation writer.
 * These cases inspect saved provenance and review effects, not the calculation
 * executor. Separate generation cases still observe the real queued COMPLETE job. */
async function prepareGeneratedReview(planId: string, profileId: string): Promise<void> {
    const slot = (await activityService.getActivitySlotsFlat(planId)).find(candidate => candidate.title === 'Dinner cleanup');
    expect(slot).toBeDefined();
    await saveGeneratedRecommendations(planId, [{itemId: slot!.id, profileId, operation: 'ASSIGN'}]);
}

/** Prepare the guarded schema and three saved account/Profile actors; individual stories own their resource graphs. */
beforeAll(async function prepareWorkflowActors() {
    ({owner, participant, secondParticipant} = await prepareIntegrationProfileFixture());
});
beforeEach(drainIntegrationDatabaseFixtures);
afterEach(drainIntegrationDatabaseFixtures);

/** Drain registered fixture work, including owned cleanup, before closing this file's datasource. */
afterAll(async () => {
    await drainIntegrationDatabaseFixtures();
    await closeIntegrationDatabase();
});

/** Register native schedule and dependent-row lifecycles through actual controller, feature and DBAL entry points. */
describe('activity plan user stories', () => {

    /** Create a native plan and exercise append/time/day ordering, granted sparse edits, reorder identity and slot deletion.
     * Each phase restores only this story's starting schedule so its next assertion has an explicit persisted baseline. */
    it('retains transactional native creation, schedule ordering, delegated times and slot deletion', withIntegrationDatabaseFixture(async () => {
        const planId = await createActivityPlanWithSlot(owner.id);
        const editor = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const [initialSlot] = await activityService.getActivitySlotsFlat(planId);

        /** Delete this story's added slots and restore its original slot fields without replacing the actual plan identity. */
        async function restoreInitialSchedule(): Promise<void> {

            // Keep the initial identity while removing only additions owned by this scenario.
            for (const slot of await activityService.getActivitySlotsFlat(planId)) {
                if (slot.id !== initialSlot.id) await activityService.deleteActivitySlot(slot.id);
            }

            // Restore mutable values instead of rebuilding a substitute schedule graph.
            await activityService.updateActivitySlot(initialSlot.id, {title: initialSlot.title,
                maxAssignees: initialSlot.maxAssignees, startTime: initialSlot.startTime,
                endTime: initialSlot.endTime, pos: initialSlot.pos});
        }

        // Native creation returns persisted owner, date and initial-slot values.
        {

            expect(await activityService.getActivityPlanById(planId)).toMatchObject({title: 'Camp activity plan', ownerId: owner.id});
            expect(await activityService.getActivitySlotsFlat(planId)).toMatchObject([
                {title: 'Morning activity', day: '2027-06-01', maxAssignees: 2},
            ]);
        }
        {
            await restoreInitialSchedule();

            const plan = await activityService.getActivityPlanById(planId);

            // Untimed additions retain creation order within their civil day.
            await quickAddSlot(plan!, {date: '2027-06-01', title: 'Lunch'}, {profile: owner} as never);
            await quickAddSlot(plan!, {date: '2027-06-01', title: 'Dinner'}, {profile: owner} as never);
            expect((await activityService.getActivitySlotsFlat(planId)).map((slot) => slot.title)).toEqual(['Morning activity', 'Lunch', 'Dinner']);
        }
        {
            await restoreInitialSchedule();

            const plan = await activityService.getActivityPlanById(planId);

            // Timed additions sort by their saved start time rather than insertion order.
            await quickAddSlot(plan!, {date: '2027-06-01', title: 'Late', startTime: '18:00'}, {profile: owner} as never);
            await quickAddSlot(plan!, {date: '2027-06-01', title: 'Middle', startTime: '12:00'}, {profile: owner} as never);
            expect((await activityService.getActivitySlotsFlat(planId)).map((slot) => slot.title)).toEqual(['Morning activity', 'Middle', 'Late']);
        }
        {
            await restoreInitialSchedule();

            const plan = await activityService.getActivityPlanById(planId);

            // Another civil date creates another grouped schedule key.
            await quickAddSlot(plan!, {date: '2027-06-02', title: 'Second day'}, {profile: owner} as never);
            expect(Object.keys(await activityService.getActivitySlots(planId))).toEqual(['2027-06-01', '2027-06-02']);
        }
        {
            await restoreInitialSchedule();

            const [slot] = await activityService.getActivitySlotsFlat(planId);

            // Title and capacity compare their own original values through the same scoped slot baseline.
            const before = await readPermissionActivitySlotBaseline(planId, slot.id, editor);
            await patchPermissionActivitySlot(planId, slot.id, {title: 'Updated activity'}, before.editToken, editor);
            await patchPermissionActivitySlot(planId, slot.id, {maxAssignees: 8}, before.editToken, editor);
            expect(await activityService.getActivitySlotById(slot.id)).toMatchObject({title: 'Updated activity', maxAssignees: 8});
        }
        {
            await restoreInitialSchedule();
            const [slot] = await activityService.getActivitySlotsFlat(planId);

            // The real delegate can edit only the two time fields through the current slot operation.
            const resource = {resourceType: 'activity' as const, resourceId: planId};
            const subject = {kind: 'personal' as const, profileId: participant.id};
            const grants = [{capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {capability: 'activity.slots.times.edit', responsibility: 'use', value: 'allow'}] as const;
            await withLockedPermissionWrite(resource, [participant.id], manager =>
                writePermissionDecisions(manager, resource, subject, grants));
            const delegate = captureApiSessionAdmission(await persistIntegrationPermissionSession(participant));
            const before = await readPermissionActivitySlotBaseline(planId, slot.id, delegate);
            expect(before.editableFields).toEqual(['startTime', 'endTime']);
            await patchPermissionActivitySlot(planId, slot.id, {startTime: '10:00', endTime: '11:00'}, before.editToken, delegate);

            expect(await activityService.getActivitySlotById(slot.id)).toMatchObject({
                startTime: '10:00:00',
                endTime: '11:00:00',
            });
            await withLockedPermissionWrite(resource, [participant.id], manager =>
                writePermissionDecisions(manager, resource, subject, grants.map(grant => ({...grant, value: 'inherit' as const}))));
        }
        {
            await restoreInitialSchedule();

            const plan = await activityService.getActivityPlanById(planId);
            await quickAddSlot(plan!, {
                date: '2027-06-01', title: 'First after reorder', startTime: '08:00', endTime: '09:00',
            }, {profile: owner} as never);
            const slots = await activityService.getActivitySlotsFlat(planId);
            await assignActivitySlot(slots[0].id, participant.id);

            // Reordering changes positions without replacing the existing assignment identity.
            const assignmentId = (await activityService.getActivitySlotAssigneeRows(planId).then(projectActivityAssignees))[slots[0].id][0].id;
            const before = await readPermissionActivitySlotBaseline(planId, slots[0].id, editor);
            await patchPermissionActivitySlot(planId, slots[0].id, {title: 'Updated activity'}, before.editToken, editor);
            const ordered = await readPermissionActivityOrderBaseline(planId, editor);
            await reorderPermissionActivitySlots(planId, {order: [
                {slotId: slots[0].id, position: 2}, {slotId: slots[1].id, position: 1},
            ]}, ordered.editToken, editor);
            expect(await activityService.getActivitySlotsFlat(planId)).toMatchObject([
                {title: 'First after reorder', pos: 1, assignedCount: 0},
                {title: 'Updated activity', pos: 2, assignedCount: 1},
            ]);
            expect((await activityService.getActivitySlotAssignmentById(assignmentId))?.id).toBe(assignmentId);
        }
        {
            await restoreInitialSchedule();

            const [slot] = await activityService.getActivitySlotsFlat(planId);

            // Native deletion removes the final saved slot from this unchanged plan.
            await deletePermissionActivitySlot(planId, slot.id, editor);
            expect(await activityService.getActivitySlotsFlat(planId)).toEqual([]);
        }
    }));

    /** Follow one native plan through idempotent signup, participant discovery, named roles, assignment/text removal and deletion.
     * Dependent identities are reloaded from real persistence; the header-only reference owns no bytes and is cleared before deletion. */
    it('retains native assignment identity, role and information lifecycles before actual plan deletion', withIntegrationDatabaseFixture(async () => {
        const planId = await createActivityPlanWithSlot(owner.id);
        {

            const [slot] = await activityService.getActivitySlotsFlat(planId);
            await assignActivitySlot(slot.id, participant.id);

            // Repeated signup must preserve the first real membership row, not merely its visible count.
            const firstAssignmentId = (await activityService.getActivitySlotAssigneeRows(planId).then(projectActivityAssignees))[slot.id][0].id;
            await assignActivitySlot(slot.id, participant.id);
            expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toHaveLength(1);
            expect((await activityService.getActivitySlotAssigneeRows(planId).then(projectActivityAssignees))[slot.id][0].id).toBe(firstAssignmentId);
        }
        {

            const [slot] = await activityService.getActivitySlotsFlat(planId);
            await assignActivitySlot(slot.id, participant.id);
            expect((await activityService.getActivitySlotsFlat(planId))[0].assignedCount).toBe(1);

            // Discovery follows actual membership, independently of the participant's ownership list.
            expect((await activityService.getActivityPlansByParticipant(participant.id)).map((plan) => plan.id)).toContain(planId);
        }
        {

            const [slot] = await activityService.getActivitySlotsFlat(planId);
            await assignActivitySlot(slot.id, participant.id);
            const plan = await activityService.getActivityPlanById(planId);

            // Requirement rows and named assignment roles share the actual numeric role identity.
            const [role] = await addActivityRole(plan!, {name: 'Coordinator'});
            await requirementService.replaceRoleRequirements(planId, [{roleId: role.id, requiredShifts: 2}]);
            const requirement = await AppDataSource.getRepository(ActivityPlanRequirement).findOneByOrFail({entity: {id: planId}});
            expect(requirement.roleId).toBe(role.id);
            expect(typeof requirement.roleId).toBe('number');

            // Configure the slot through its live shared edit operation with the
            // owner's actual grants before exercising named-role assignment.
            const editor = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
            const before = await readPermissionActivitySlotBaseline(planId, slot.id, editor);
            await patchPermissionActivitySlot(planId, slot.id, {roles: [String(role.id)]}, before.editToken, editor);
            await assignActivityAssignmentRole(slot.id, participant.id, 'Coordinator');
            const [participantRoles] = await activityService.getParticipantRolesForPlan(planId);
            expect(participantRoles.participantKey).toBe(`profile:${participant.id}`);
            expect(participantRoles.roleIds).toContain(role.id);
        }
        {

            const [slot] = await activityService.getActivitySlotsFlat(planId);
            await assignActivitySlot(slot.id, participant.id);
            const assignmentId = (await activityService.getActivitySlotAssigneeRows(planId).then(projectActivityAssignees))[slot.id][0].id;

            // Deleting the saved assignment clears membership without deleting its owning schedule.
            const editor = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
            await deletePermissionActivityAssignment(planId, String(assignmentId), editor);
            expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toEqual([]);
            expect((await activityService.getActivitySlotsFlat(planId)).map(current => current.id)).toEqual([slot.id]);
        }
        {


            // Shared information uses the adopted text feature, including the independent title-management grant.
            const field = await createTextField(planId, {title: 'Meeting point', text: 'Main entrance'});
            const editor = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
            const baseline = await readPermissionActivityTextBaseline(planId, field.id, editor);
            await patchPermissionActivityTextField(planId, field.id,
                {text: 'Side entrance', title: 'Updated point'}, baseline.editToken, editor);
            expect(await activityService.getActivityPlanTextFieldById(field.id)).toMatchObject({title: 'Updated point', text: 'Side entrance'});
            await deleteTextField(planId, field.id);
            expect(await activityService.getActivityPlanTextFields(planId)).toEqual([]);
        }
        {

            await activityController.updateDescription(planId, {description: 'Updated schedule'});
            await updateRootHeader('activity', planId, 'activity-header.jpg');
            expect(await activityService.getActivityPlanById(planId)).toMatchObject({description: 'Updated schedule', headerImg: 'activity-header.jpg'});

            // This reference owns no bytes. Clear it before the later actual root delete.
            await updateRootHeader('activity', planId, null);
        }
        {

            const plan = await activityService.getActivityPlanById(planId);
            await activityController.deleteEntity(plan!, {profile: owner, auth: {user: owner.user!}});
            expect((await activityService.getActivityPlansByProfileId(owner.id)).map((plan) => plan.id)).not.toContain(planId);
        }
    }));

});

/** Register UUID-based aggregation stories and preserve registration and actual-assignment membership scopes. */
describe('activity schedule participant counts', () => {

    /** Assign the same saved Profile across slots, then another Profile with the identical name.
     * Canonical counts must deduplicate by UUID, exclude unrelated registration and retain both distinct people. */
    it('counts different same-name profiles separately in standalone print and detail views', withIntegrationDatabaseFixture(async () => {

        // Both saved Profiles must survive aggregation and the existing detail roster despite their identical names.
        const firstAlex = await persistIntegrationProfile({name: 'Alex'});
        const secondAlex = await persistIntegrationProfile({name: 'Alex'});
        const planId = await createActivityPlanWithSlot(owner.id);
        const [slot] = await activityService.getActivitySlotsFlat(planId);
        const plan = await activityService.getActivityPlanById(planId);
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const unrelatedEvent = await createIntegrationEvent(owner.id, 'Unrelated activity participants');
        await registerEventAttendance(unrelatedEvent, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        expect(await activityService.countActivityPlanParticipants(planId, null)).toBe(0);
        expect((await readPermissionActivitySlotActionView(planId, admission)).participants).toEqual([]);
        await assignActivitySlot(slot.id, firstAlex.id);
        await quickAddSlot(plan!, {date: '2027-06-02', title: 'Second day'}, {profile: owner} as never);
        const secondSlot = (await activityService.getActivitySlotsFlat(planId)).find(candidate => candidate.id !== slot.id)!;
        await assignActivitySlot(secondSlot.id, firstAlex.id);
        expect(await activityService.countActivityPlanParticipants(planId, null)).toBe(1);
        expect((await readPermissionActivityExport(planId, admission)).counters.slots).toBe(2);
        expect((await readPermissionActivitySlotActionView(planId, admission)).participants)
            .toEqual([expect.objectContaining({participantKey: `profile:${firstAlex.id}`, assignedShifts: 2})]);
        await assignActivitySlot(slot.id, secondAlex.id);

        const detail = await readPermissionActivitySlotActionView(planId, admission);

        expect(await activityService.countActivityPlanParticipants(planId, null)).toBe(2);
        expect(detail.participants).toHaveLength(2);
        expect(detail.participants?.map(person => person.participantKey)).toEqual(
            expect.arrayContaining([`profile:${firstAlex.id}`, `profile:${secondAlex.id}`]),
        );
        expect(detail.participants?.map(person => person.name)).toEqual(['Alex', 'Alex']);
    }));

    /** Combine Event registration and Activity assignments for two same-name Profiles plus one external assignee.
     * Canonical counts and detail must unify one person's two sources while retaining the unassigned registrant and actual external member. */
    it('unifies registered and assigned UUIDs while retaining an unassigned registration with the same name', withIntegrationDatabaseFixture(async () => {
        const assignedAlex = await persistIntegrationProfile({name: 'Alex'});
        const unassignedAlex = await persistIntegrationProfile({name: 'Alex'});
        const eventId = await createIntegrationEvent(owner.id, 'Same-name activity participants');
        await registerEventAttendance(eventId, assignedAlex, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await registerEventAttendance(eventId, unassignedAlex, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const planId = await createEventActivityPlan(owner.id, eventId);
        const slots = await activityService.getActivitySlotsFlat(planId);
        await assignActivitySlot(slots[0].id, assignedAlex.id);
        await assignActivitySlot(slots[1].id, assignedAlex.id);

        // An assigned external profile remains part of the original membership
        // scope even without an event registration; the owner alone does not.
        await assignActivitySlot(slots[1].id, participant.id);

        const plan = await activityService.getActivityPlanById(planId);
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const detail = await readPermissionActivitySlotActionView(planId, admission);

        expect(await activityService.countActivityPlanParticipants(planId, plan!.event!.id)).toBe(3);
        expect(detail.participants).toHaveLength(3);
        expect(detail.participants).toEqual(expect.arrayContaining([
            expect.objectContaining({participantKey: `profile:${assignedAlex.id}`, assignedShifts: 2}),
            expect.objectContaining({participantKey: `profile:${unassignedAlex.id}`, assignedShifts: 0}),
            expect.objectContaining({participantKey: `profile:${participant.id}`, assignedShifts: 1}),
        ]));
    }));

});

/** Register linked eligibility, requirements, real generation and saved review/application stories with independent fixture graphs. */
describe('automatic activity assignment user stories', () => {

    /** Read a genuinely assigned external owner's name from its Profile when no Event registration can supply a label.
     * Requirement membership comes from that assignment, without inventing registration or self-signup eligibility. */
    it('uses the profile name for an assignee who is not registered for the linked event', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'External provider activity event');
        const planId = await createEventActivityPlan(owner.id, eventId);
        const [slot] = await activityService.getActivitySlotsFlat(planId);
        await assignActivitySlot(slot.id, owner.id);

        const requirements = await activityController.getRequirements(planId);

        expect(requirements.participants).toEqual([
            expect.objectContaining({
                participantKey: `profile:${owner.id}`,
                name: owner.name,
                assignedShifts: 1,
            }),
        ]);
    }));

    /** Require own assignment permission on the linked plan independently of Event registration. */
    it('applies current own-assignment authority to an unregistered activity signup', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Participant-only activity event');
        const planId = await createEventActivityPlan(owner.id, eventId);
        const [slot] = await activityService.getActivitySlotsFlat(planId);
        const evidence = captureApiSessionAdmission(await persistIntegrationPermissionSession(participant));

        await expect(setPermissionActivitySelfAssignment(planId, slot.id, {assigned: true}, evidence)).rejects.toMatchObject({status: 403});
        await grantIntegrationActivitySignup(planId, participant);
        await setPermissionActivitySelfAssignment(planId, slot.id, {assigned: true}, evidence);
        expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toEqual([slot.id]);
    }));

    /** Save the native requirements flag and verify the same own-action authority still governs the external Profile. */
    it('preserves external-assignee settings independently of ordinary Activity Take', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'External provider opt-in event');
        const planId = await createEventActivityPlan(owner.id, eventId);
        const [slot] = await activityService.getActivitySlotsFlat(planId);
        await activityController.updateRequirements(planId, {
            allowExternalAssignees: true,
            roleRequirements: [],
            stayRequirements: [],
            overrides: [],
        });

        expect(Boolean((await activityController.getRequirements(planId)).plan.allowExternalAssignees)).toBe(true);
        const evidence = captureApiSessionAdmission(await persistIntegrationPermissionSession(participant));
        await expect(setPermissionActivitySelfAssignment(planId, slot.id, {assigned: true}, evidence)).rejects.toMatchObject({status: 403});
        expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toEqual([]);
    }));

    /** Submit a foreign plan's slot and an unconfigured role to actual self-assignment admission.
     * Scope failure and invalid role are distinct rejections before either request creates membership. */
    it('rejects slots from another activity plan and unconfigured role names', withIntegrationDatabaseFixture(async () => {
        const firstPlanId = await createActivityPlanWithSlot(owner.id);
        const secondPlanId = await createActivityPlanWithSlot(owner.id);
        const [firstSlot] = await activityService.getActivitySlotsFlat(firstPlanId);
        const [secondSlot] = await activityService.getActivitySlotsFlat(secondPlanId);

        await grantIntegrationActivitySignup(firstPlanId, participant);
        const evidence = captureApiSessionAdmission(await persistIntegrationPermissionSession(participant));
        await expect(setPermissionActivitySelfAssignment(firstPlanId, secondSlot.id, {assigned: true}, evidence))
            .rejects.toMatchObject({status: 404});
        await expect(setPermissionActivitySelfAssignment(firstPlanId, firstSlot.id, {assigned: true, role: 'Injected role'}, evidence))
            .rejects.toMatchObject({status: 400});
        expect(await activityService.getActivitySlotAssignments(firstPlanId, participant.id)).toEqual([]);
        expect(await activityService.getActivitySlotAssignments(secondPlanId, participant.id)).toEqual([]);
    }));

    /** Submit real foreign-slot and unregistered-target references to the native recommendation writer.
     * Shared target validation must reject both rather than trusting the review's selected identifiers. */
    it('rejects tampered recommendations that target another plan or a non-participant', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Scoped recommendation event');
        await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const planId = await createEventActivityPlan(owner.id, eventId);
        const otherPlanId = await createActivityPlanWithSlot(owner.id);
        const [slot] = await activityService.getActivitySlotsFlat(planId);
        const [otherSlot] = await activityService.getActivitySlotsFlat(otherPlanId);

        await expect(updateRecommendations(planId, {recommendations: [{
                itemId: otherSlot.id,
                profileId: participant.id,
            }]})).rejects.toMatchObject({status: 400});
        await expect(updateRecommendations(planId, {recommendations: [{
                itemId: slot.id,
                profileId: owner.id,
            }]})).rejects.toMatchObject({status: 400});
    }));

    /** Fill a real one-person slot and attempt a second Profile through both admission and the assignment keyword.
     * With overfill disabled, neither boundary may admit the additional membership. */
    it('enforces a full activity slot as a hard cap when overfill is disabled', withIntegrationDatabaseFixture(async () => {
        const planId = await createActivityPlanWithSlot(owner.id);
        const [slot] = await activityService.getActivitySlotsFlat(planId);
        await activityService.updateActivitySlot(slot.id, {maxAssignees: 1});
        await assignActivitySlot(slot.id, participant.id);

        await grantIntegrationActivitySignup(planId, secondParticipant);
        const evidence = captureApiSessionAdmission(await persistIntegrationPermissionSession(secondParticipant));
        await expect(setPermissionActivitySelfAssignment(planId, slot.id, {assigned: true}, evidence)).rejects.toMatchObject({status: 409});
        await expect(assignActivitySlot(slot.id, secondParticipant.id)).rejects.toMatchObject({status: 409});
    }));

    /** Enable warned overfill on a full linked slot with two registered participants.
     * The warning projection must report capacity while actual admission/write permit the explicit exception. */
    it('warns before allowing a participant to overfill an activity slot', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Overfill warning event');
        await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await registerEventAttendance(eventId, secondParticipant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const planId = await createEventActivityPlan(owner.id, eventId);
        const [slot] = await activityService.getActivitySlotsFlat(planId);
        await activityService.updateActivitySlot(slot.id, {maxAssignees: 1});
        await assignActivitySlot(slot.id, participant.id);
        await activityController.updateRequirements(planId, {
            allowOverfillAfterFull: true,
            roleRequirements: [],
            stayRequirements: [],
            overrides: [],
        });

        await grantIntegrationActivitySignup(planId, secondParticipant);
        const evidence = captureApiSessionAdmission(await persistIntegrationPermissionSession(secondParticipant));
        const warning = await previewPermissionActivitySelfAssignment(planId, slot.id, evidence);

        // Preview reports the capacity warning and explicitly enabled overfill keeps Take available.
        expect(warning.warnings).toContainEqual({type: 'over_capacity'});
        await setPermissionActivitySelfAssignment(planId, slot.id, {assigned: true, overlapConfirmation: warning.overlapConfirmation}, evidence);
        expect((await activityService.getActivitySlotAssigneeRows(planId).then(projectActivityAssignees))[slot.id]).toHaveLength(2);
    }));

    /** Save a complete required-mode schedule and read an unassigned registrant's native detail projection.
     * Progress must expose its literal required/remaining count before any assignment exists. */
    it('shows required progress before a participant takes their first slot', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Required progress event');
        await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const planId = await createEventActivityPlan(owner.id, eventId);
        await activityController.updateRequirements(planId, {
            assignmentMode: 'REQUIRED',
            generalRequiredShifts: 2,
            stayRequirements: createStayRequirementSchedule(3, 2),
            roleRequirements: [],
            overrides: [],
        });

        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(participant));
        await expect(readPermissionActivitySlotActionView(planId, admission)).rejects.toMatchObject({status: 403});
        await grantIntegrationActivitySignup(planId, participant);
        const participantView = await readPermissionActivitySlotActionView(planId, admission);

        expect(participantView.requirementProgress).toEqual({
            assignedShifts: 0,
            requiredShifts: 2,
            remainingShifts: 2,
            complete: false,
        });
    }));

    /** Submit only the longest stay row for a multi-day required plan and require validation failure.
     * Missing durations must not become an implicit rounded requirement at calculation time. */
    it('rejects incomplete stay-duration tables in required mode', withIntegrationDatabaseFixture(async () => {

        // Protects runtime calculations from silently rounding a missing attendance duration.
        const eventId = await createIntegrationEvent(owner.id, 'Incomplete duties event');
        const planId = await createEventActivityPlan(owner.id, eventId);

        await expect(activityController.updateRequirements(planId, {
            assignmentMode: 'REQUIRED',
            stayRequirements: [{stayDays: 3, requiredShifts: 2}],
            roleRequirements: [],
            overrides: [],
        })).rejects.toMatchObject({status: 400});
    }));

    /** Request actual generation on an unchanged FREE plan and require admission conflict before a worker result.
     * This protects the explicit no-optimization mode rather than a simulated recommendation writer. */
    it('rejects automatic recommendations in free mode', withIntegrationDatabaseFixture(async () => {

        // Protects FREE mode as a no-optimization path in controller workflows.
        const eventId = await createIntegrationEvent(owner.id, 'Free duties event');
        const planId = await createEventActivityPlan(owner.id, eventId);

        await expect(generateQueuedRecommendations(planId)).rejects.toMatchObject({status: 409});
    }));

    /** Calculate a baseline from two real full-stay registrations and saved required settings/capacity.
     * Independent literal totals and stay rows check the returned suggestion, without persisting that calculated schedule. */
    it('calculates a realistic baseline requirement for registered participants', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Automatic duties event');
        await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await registerEventAttendance(eventId, secondParticipant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const planId = await createEventActivityPlan(owner.id, eventId);
        await activityController.updateRequirements(planId, {
            assignmentMode: 'REQUIRED', generalRequiredShifts: 1, roundingMode: 'CEIL',
            stayRequirements: createStayRequirementSchedule(3, 1),
            roleRequirements: [], overrides: [],
        });

        const baseline = await calculateBaselineRequirement(planId);

        expect(baseline).toMatchObject({feasible: true, totalRequiredShifts: 4, remainingShifts: 4});
        expect(baseline.participants).toHaveLength(2);
        expect(baseline.stayRequirements).toEqual([
            {stayDays: 1, requiredShifts: 1},
            {stayDays: 2, requiredShifts: 2},
            {stayDays: 3, requiredShifts: 2},
        ]);
    }));

    /** Save custom stay rows and compare organizer coverage, participant progress and actual queued generation. */
    it('persists an adjusted stay-duration requirement and uses it for recommendations', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Adjusted duties event');
        await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-02'});
        const planId = await createEventActivityPlan(owner.id, eventId);
        const [arrivalSlot] = await activityService.getActivitySlotsFlat(planId);
        await activityService.updateActivitySlot(arrivalSlot.id, {startTime: '12:00', endTime: '13:00'});

        await activityController.updateRequirements(planId, {
            assignmentMode: 'REQUIRED', generalRequiredShifts: 6, roundingMode: 'CEIL',
            allowArrivalDayEvening: true,
            stayRequirements: [
                {stayDays: 1, requiredShifts: 1},
                {stayDays: 2, requiredShifts: 1},
                {stayDays: 3, requiredShifts: 6},
            ],
            roleRequirements: [], overrides: [],
        });


        // Saved custom rows, rather than the general fallback, determine this participant's two-day requirement.
        const requirements = await activityController.getRequirements(planId);
        expect(requirements.stayRequirements.map(({stayDays, requiredShifts}) => ({stayDays, requiredShifts}))).toEqual([
            {stayDays: 1, requiredShifts: 1},
            {stayDays: 2, requiredShifts: 1},
            {stayDays: 3, requiredShifts: 6},
        ]);
        expect(requirements.participants[0].requiredShifts).toBe(1);
        expect(requirements.participants[0].attendanceDays).toBe(2);
        expect(requirements.capacitySummary).toMatchObject({
            availableSlots: 4,
            requiredSlots: 1,
            difference: 3,
            configurationComplete: true,
        });

        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(participant));
        const target = {kind: 'personal', profileId: participant.id} as const;
        const activity = {resourceType: 'activity', resourceId: planId} as const;
        const event = {resourceType: 'event', resourceId: eventId} as const;
        const directory = {capability: 'participants.read', responsibility: 'use', value: 'allow'} as const;
        await withLockedPermissionWrite(activity, [participant.id], manager => writePermissionDecisions(manager, activity, target, [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'}, directory,
        ]));
        await withLockedPermissionWrite(event, [participant.id], manager => writePermissionDecisions(manager, event, target, [
            directory, {capability: 'event.attendance.read', responsibility: 'use', value: 'allow'},
        ]));
        const participantView = await readPermissionActivitySlotActionView(planId, admission);
        expect(participantView.requirementProgress).toEqual({
            assignedShifts: 0,
            requiredShifts: 1,
            remainingShifts: 1,
            complete: false,
        });
        expect(participantView.participants).toEqual([
            expect.objectContaining({
                name: participant.name,
                assignedShifts: 0,
                requiredShifts: 1,
                remainingShifts: 1,
                attendanceDays: 2,
                roles: [],
                assignmentMode: 'REQUIRED',
            }),
        ]);

        // Observe the public COMPLETE job and saved participant IDs from the
        // actual coordinator/executor under these custom stay inputs.
        await registerEventAttendance(eventId, secondParticipant, {arrivalDate: '2027-06-01', departureDate: '2027-06-02'});
        await generateQueuedRecommendations(planId);
        const generated = await getRecommendations(planId);
        expect(generated.recommendations).toHaveLength(2);
        expect(generated.recommendations.map(recommendation => recommendation.profileId))
            .toEqual(expect.arrayContaining([participant.id, secondParticipant.id]));

        // Both two-day stays use the allowed noon arrival slot. The real
        // warning owner retains its informational boundary while reporting no
        // restricted-time, attendance, capacity or overlap warning.
        expect(generated.warnings).toHaveLength(2);
        expect(generated.warnings.map(entry => entry.warnings.map(warning => warning.type)))
            .toEqual([['arrival_day'], ['arrival_day']]);

        const [slot] = await activityService.getActivitySlotsFlat(planId);
        await assignActivitySlot(slot.id, participant.id);
        const completedView = await readPermissionActivitySlotActionView(planId, admission);
        expect(completedView.requirementProgress).toEqual({
            assignedShifts: 1,
            requiredShifts: 1,
            remainingShifts: 0,
            complete: true,
        });
        expect(completedView.participants?.find(person => person.participantKey === `profile:${participant.id}`)).toMatchObject({
            assignedShifts: 1,
            requiredShifts: 1,
            remainingShifts: 0,
        });
    }));

    /** Generate interior-day recommendations through the real queue for a separate plan with full stays. */
    it('generates interior-day Activity recommendations without warnings for full stays', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Interior-day duties event');
        for (const profile of [participant, secondParticipant]) {
            await registerEventAttendance(eventId, profile, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        }
        const planId = await createEventActivityPlan(owner.id, eventId);
        await activityController.updateRequirements(planId, {
            assignmentMode: 'REQUIRED', generalRequiredShifts: 1, roundingMode: 'CEIL', allowArrivalDayEvening: true,
            stayRequirements: createStayRequirementSchedule(3, 1), roleRequirements: [], overrides: [],
        });
        await generateQueuedRecommendations(planId);
        const interior = await getRecommendations(planId);
        expect(interior.recommendations).toHaveLength(2);
        expect(interior.recommendations.map(recommendation => recommendation.profileId))
            .toEqual(expect.arrayContaining([participant.id, secondParticipant.id]));
        expect(interior.warnings.every(entry => entry.warnings.length === 0)).toBe(true);
    }));

    /** Seed one recommendation through the actual generated writer, approve it and apply through the native feature.
     * Assert the resulting real membership and application feedback, without claiming calculation-worker coverage. */
    it('applies approved recommendations as participant assignments', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Approved duties event');
        await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const planId = await createEventActivityPlan(owner.id, eventId);
        await activityController.updateRequirements(planId, {
            assignmentMode: 'REQUIRED', generalRequiredShifts: 1,
            stayRequirements: createStayRequirementSchedule(3, 1),
            roleRequirements: [], overrides: [],
        });

        // Seed through the real generated writer without dispatching a calculation worker in this application story.
        await prepareGeneratedReview(planId, participant.id);
        const generated = await getRecommendations(planId);
        const recommendation = generated.recommendations[0];


        // Application persists the submitted approval through the existing feature transaction.
        const result = await applyRecommendations(planId, {recommendations: [{
                itemId: recommendation.item.id,
                profileId: recommendation.profileId,
                status: 'APPROVED',
            }]});

        expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toContain(recommendation.item.id);
        expect(result.message).toContain('Applied 1 recommendation');
    }));

    /** Reject a saved generated row and require hidden automatic rejection memory with no assignment.
     * A later simulated in-flight generated write must encounter that memory rather than erase the organizer's decision. */
    it('keeps rejected recommendations out of participant schedules', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Rejected duties event');
        await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const planId = await createEventActivityPlan(owner.id, eventId);
        await activityController.updateRequirements(planId, {
            assignmentMode: 'REQUIRED', generalRequiredShifts: 1,
            stayRequirements: createStayRequirementSchedule(3, 1),
            roleRequirements: [], overrides: [],
        });
        await prepareGeneratedReview(planId, participant.id);
        const generated = await getRecommendations(planId);
        const recommendation = generated.recommendations[0];

        await applyRecommendations(planId, {recommendations: [{
                id: recommendation.id,
                itemId: recommendation.item.id,
                profileId: recommendation.profileId,
                status: 'REJECTED',
            }]});

        expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toEqual([]);
        expect((await getRecommendations(planId)).recommendations).toEqual([]);
        expect(await recommendationService.getRecommendations(planId)).toEqual([
            expect.objectContaining({status: 'REJECTED', hidden: true, manual: false}),
        ]);

        // Simulates an in-flight generation result that was calculated before the rejection was saved.
        await saveGeneratedRecommendations(planId, [{
            itemId: recommendation.item.id,
            profileId: recommendation.profileId,
            status: 'PENDING',
            operation: 'ASSIGN',
        }]);
        expect((await getRecommendations(planId)).recommendations).toEqual([
            expect.objectContaining({status: 'REJECTED', hidden: false, manual: false}),
        ]);
    }));

    /** Reject a genuinely saved manual proposal while submitting a contradictory manual flag.
     * Persisted provenance must cause removal, not automatic rejection memory or a participant assignment. */
    it('discards a persisted manual operation when it is submitted as rejected', withIntegrationDatabaseFixture(async () => {

        // Protects manual work from becoming automatic rejection memory when an organizer declines it.
        const eventId = await createIntegrationEvent(owner.id, 'Rejected manual recommendation event');
        await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const planId = await createEventActivityPlan(owner.id, eventId);
        const dinner = (await activityService.getActivitySlotsFlat(planId))
            .find((slot) => slot.title === 'Dinner cleanup')!;
        await updateRecommendations(planId, {recommendations: [{
                itemId: dinner.id,
                profileId: participant.id,
                status: 'PENDING',
                operation: 'ASSIGN',
                manual: true,
            }]});
        const [manualRecommendation] = (await getRecommendations(planId)).recommendations;
        expect(manualRecommendation).toMatchObject({manual: true, status: 'PENDING'});

        // The saved row's manual origin wins over the contradictory submitted flag during rejection.
        await applyRecommendations(planId, {recommendations: [{
                id: manualRecommendation.id,
                itemId: dinner.id,
                profileId: participant.id,
                status: 'REJECTED',
                operation: 'ASSIGN',
                manual: false,
            }]});

        expect(await recommendationService.getRecommendations(planId)).toEqual([]);
        expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toEqual([]);
    }));

    /** Run identical provenance vectors through both live review writers, retaining foreign saved evidence per writer cohort. */
    describe.each([
        {name: 'review update', write: updateRecommendations},
        {name: 'review application', write: applyRecommendations},
    ])('$name provenance resolution', ({write}) => {
        let planId: string;
        let slot: Awaited<ReturnType<typeof activityService.getActivitySlotsFlat>>[number];
        let foreignPlanId: string;
        let foreignSlot: Awaited<ReturnType<typeof activityService.getActivitySlotsFlat>>[number];
        let foreign: Awaited<ReturnType<typeof recommendationService.getRecommendations>>[number];


        /** Persist local and foreign roots/slots plus one foreign manual row; no client-supplied ID owns that foreign history. */
        async function prepareProvenanceFixture(): Promise<void> {
            planId = await createActivityPlanWithSlot(owner.id);
            [slot] = await activityService.getActivitySlotsFlat(planId);
            foreignPlanId = await createActivityPlanWithSlot(owner.id);
            [foreignSlot] = await activityService.getActivitySlotsFlat(foreignPlanId);
            await recommendationService.saveRecommendations(foreignPlanId, [{itemId: foreignSlot.id,
                profileId: secondParticipant.id, status: 'PENDING', manual: true}]);
            [foreign] = await recommendationService.getRecommendations(foreignPlanId);
        }

        /** Track this writer cohort's real two-root setup before its parameterized vectors. */
        beforeAll(async () => { await withIntegrationDatabaseFixture(prepareProvenanceFixture)(); });

        /** Drain prior work and reset only local recommendations/assignments, retaining the independent foreign row. */
        beforeEach(async () => {
            await drainIntegrationDatabaseFixtures();

            /** Clear only this cohort's mutable local review/membership rows within the tracked fixture lifetime. */
            await withIntegrationDatabaseFixture(async function restoreLocalProvenanceRows() {

                // Only this writer cohort's mutable rows are reset. The foreign
                // recommendation remains real retained evidence across every vector.
                await recommendationService.replaceRecommendations(planId, []);
                await AppDataSource.getRepository(ActivityAssignment).delete({entity: {id: planId}});
            })();
        });

        /** Resolve absent, unknown or case-aliased supplied IDs against the saved manual assignment details.
         * Preview stays read-only; rejection through either writer discards the owned manual row without assigning anyone. */
        it.each(['absent', 'stale', 'uppercase'] as const)(
            'retains manual provenance with an %s supplied row identity', withIntegrationDatabaseFixture(async (identity) => {
                await updateRecommendations(planId, {recommendations: [{itemId: slot.id, profileId: participant.id,
                        status: 'PENDING', operation: 'ASSIGN', manual: true}]});
                const [saved] = await recommendationService.getRecommendations(planId);
                const id = identity === 'absent' ? undefined : identity === 'uppercase' ? saved.id.toUpperCase() : randomUUID();
                const review = {id, itemId: slot.id.toUpperCase(), profileId: participant.id.toUpperCase(),
                    status: 'PENDING', operation: 'ASSIGN', manual: false};

                // Preview resolves the same owned provenance but must not save the submitted status or identity.
                const preview = await getRecommendationWarningPreview(planId, {recommendations: [review]});
                expect(preview.warnings).toMatchObject([{recommendation: {id: saved.id, manual: true,
                        itemId: review.itemId, profileId: review.profileId}}]);
                expect(await recommendationService.getRecommendations(planId)).toMatchObject([{id: saved.id, status: 'PENDING'}]);
                await write(planId, {recommendations: [{...review, status: 'REJECTED'}]});

                expect(await recommendationService.getRecommendations(planId)).toEqual([]);
                expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toEqual([]);
            }),
        );

        /** Resolve the same identity variants against generated provenance despite the submitted manual flag.
         * Rejection must retain automatic memory across a later generated write and never create membership. */
        it.each(['absent', 'stale', 'uppercase'] as const)(
            'retains generated rejection memory with an %s supplied row identity', withIntegrationDatabaseFixture(async (identity) => {
                await recommendationService.saveRecommendations(planId, [{itemId: slot.id, profileId: participant.id,
                    status: 'PENDING', operation: 'ASSIGN', manual: false}]);
                const [saved] = await recommendationService.getRecommendations(planId);
                const id = identity === 'absent' ? undefined : identity === 'uppercase' ? saved.id.toUpperCase() : randomUUID();
                const review = {id, itemId: slot.id.toUpperCase(), profileId: participant.id.toUpperCase(),
                    status: 'PENDING', operation: 'ASSIGN', manual: true};

                // Preview and the selected writer resolve the same saved generated identity despite the submitted origin flag.
                const preview = await getRecommendationWarningPreview(planId, {recommendations: [review]});
                expect(preview.warnings).toMatchObject([{recommendation: {id: saved.id, manual: false,
                        itemId: review.itemId, profileId: review.profileId}}]);
                await write(planId, {recommendations: [{...review, status: 'REJECTED'}]});

                expect(await recommendationService.getRecommendations(planId)).toMatchObject([
                    {id: saved.id, status: 'REJECTED', hidden: true, manual: false},
                ]);
                expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toEqual([]);

                // A generation result calculated before this review still encounters the saved rejection memory.
                await saveGeneratedRecommendations(planId, [{itemId: slot.id, profileId: participant.id,
                    status: 'PENDING', operation: 'ASSIGN'}]);
                expect(await recommendationService.getRecommendations(planId)).toMatchObject([
                    {status: 'REJECTED', manual: false},
                ]);
            }),
        );

        /** Edit a known manual ID so its details collide with a generated row, then reject it through each writer.
         * Owned ID-first provenance must win over detail matching and discard the manual operation without assigning either Profile. */
        it('preserves known owned identity priority when its edited details match another row', withIntegrationDatabaseFixture(async () => {
            await recommendationService.saveRecommendations(planId, [
                {itemId: slot.id, profileId: participant.id, manual: true, status: 'PENDING'},
                {itemId: slot.id, profileId: secondParticipant.id, manual: false, status: 'PENDING'},
            ]);
            const saved = (await recommendationService.getRecommendations(planId)).find(row => row.manual)!;

            await write(planId, {recommendations: [{id: saved.id.toUpperCase(), itemId: slot.id,
                    profileId: secondParticipant.id, status: 'REJECTED', manual: false}]});

            // ID-first editing still selects the saved manual row, so rejection discards it rather than inventing memory.
            expect(await recommendationService.getRecommendations(planId)).toEqual([]);
            expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toEqual([]);
            expect(await activityService.getActivitySlotAssignments(planId, secondParticipant.id)).toEqual([]);
        }));

        /** Submit fresh or foreign unknown IDs for a new local manual proposal and require a newly owned saved identity.
         * Update/application retain their own status/membership effects while the actual foreign row remains unchanged. */
        it.each(['fresh', 'foreign'] as const)('retains a genuinely new manual proposal with a %s unknown ID safely', withIntegrationDatabaseFixture(async (identity) => {
            const id = identity === 'fresh' ? randomUUID() : foreign.id.toUpperCase();
            const applies = write === applyRecommendations;

            // Unknown client IDs may describe a new proposal but may not select another plan's existing row.
            await write(planId, {recommendations: [{id, itemId: slot.id.toUpperCase(),
                    profileId: participant.id.toUpperCase(), status: applies ? 'APPROVED' : 'PENDING', manual: true}]});

            const saved = await recommendationService.getRecommendations(planId);
            expect(saved).toHaveLength(1);
            expect(saved[0]).toMatchObject({entityId: planId, item: {id: slot.id}, profile: {id: participant.id},
                status: applies ? 'APPLIED' : 'PENDING', hidden: applies, manual: true});
            expect(saved[0].id.toLowerCase()).not.toBe(id.toLowerCase());
            expect(await recommendationService.getRecommendations(foreignPlanId)).toMatchObject([
                {id: foreign.id, entityId: foreignPlanId, item: {id: foreignSlot.id},
                    profile: {id: secondParticipant.id}, status: 'PENDING', manual: true},
            ]);
            expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toEqual(applies ? [slot.id] : []);
        }));
    });

    /** Save a paired manual reassignment between full slots, then reject only one submitted leg.
     * Provenance/pairing must discard both operations and retain each participant's original real assignment. */
    it('discards both manual swap legs when either leg is submitted as rejected', withIntegrationDatabaseFixture(async () => {

        // Protects the server from applying a half-swap submitted by a stale or tampered client.
        const eventId = await createIntegrationEvent(owner.id, 'Rejected manual swap event');
        await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await registerEventAttendance(eventId, secondParticipant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const planId = await createEventActivityPlan(owner.id, eventId);
        const plan = await activityService.getActivityPlanById(planId);
        await quickAddSlot(plan!, {
            date: '2027-06-02', title: 'Lunch cleanup', startTime: '12:00', endTime: '13:00', maxAssignees: 1,
        }, {profile: owner} as never);
        const slots = await activityService.getActivitySlotsFlat(planId);
        const dinner = slots.find((slot) => slot.title === 'Dinner cleanup')!;
        const lunch = slots.find((slot) => slot.title === 'Lunch cleanup')!;
        await activityService.updateActivitySlot(dinner.id, {maxAssignees: 1});
        await assignActivitySlot(dinner.id, participant.id);
        await assignActivitySlot(lunch.id, secondParticipant.id);
        await updateRecommendations(planId, {recommendations: [
                {
                    itemId: lunch.id,
                    sourceItemId: dinner.id,
                    profileId: participant.id,
                    status: 'PENDING',
                    operation: 'REASSIGN',
                    manual: true,
                    swapGroup: 'rejected-manual-swap',
                },
                {
                    itemId: dinner.id,
                    sourceItemId: lunch.id,
                    profileId: secondParticipant.id,
                    status: 'PENDING',
                    operation: 'REASSIGN',
                    manual: true,
                    swapGroup: 'rejected-manual-swap',
                },
            ]});
        const staged = (await getRecommendations(planId)).recommendations;

        // Reject one leg after resolving the actual saved swap pair; neither participant may be moved alone.
        await applyRecommendations(planId, {recommendations: staged.map((recommendation, index) => ({
                id: recommendation.id,
                itemId: recommendation.item.id,
                sourceItemId: recommendation.sourceItem?.id,
                profileId: recommendation.profile.id,
                status: index === 0 ? 'REJECTED' : 'APPROVED',
                operation: 'REASSIGN',
                manual: false,
            }))});

        expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toEqual([dinner.id]);
        expect(await activityService.getActivitySlotAssignments(planId, secondParticipant.id)).toEqual([lunch.id]);
        expect(await recommendationService.getRecommendations(planId)).toEqual([]);
    }));

    /** Apply a manual approval on a required plan whose binding deadline remains in the future.
     * Keep applied history while returning no surprise generated review work during the still-open manual period. */
    it('does not regenerate after a manual approval before the binding deadline', withIntegrationDatabaseFixture(async () => {

        // Protects organizers from receiving surprise automatic work while manual review is still open.
        const eventId = await createIntegrationEvent(owner.id, 'Future recommendation deadline event');
        await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const planId = await createEventActivityPlan(owner.id, eventId);
        const plan = await activityService.getActivityPlanById(planId);
        await quickAddSlot(plan!, {
            date: '2027-06-02', title: 'Lunch cleanup', startTime: '12:00', endTime: '13:00',
        }, {profile: owner} as never);
        await activityController.updateRequirements(planId, {
            assignmentMode: 'REQUIRED', generalRequiredShifts: 2,
            bindingDeadline: '2037-06-01T00:00:00.000Z',
            stayRequirements: createStayRequirementSchedule(3, 2),
            roleRequirements: [], overrides: [],
        });
        const dinner = (await activityService.getActivitySlotsFlat(planId))
            .find((slot) => slot.title === 'Dinner cleanup')!;

        await applyRecommendations(planId, {recommendations: [{
                itemId: dinner.id,
                profileId: participant.id,
                status: 'APPROVED',
                operation: 'ASSIGN',
            }]});

        const recommendations = (await getRecommendations(planId)).recommendations;
        expect(recommendations).toEqual([]);
        expect(await recommendationService.getRecommendations(planId)).toEqual([
            expect.objectContaining({status: 'APPLIED', operation: 'ASSIGN'}),
        ]);
    }));

    /** Stage a real manual unassignment, then submit an empty reviewed batch to cancel it.
     * Both visible and stored review rows disappear while the existing participant membership survives. */
    it('persists cancellation of a staged unassignment without removing the assignment', withIntegrationDatabaseFixture(async () => {

        // Protects the review GUI's remove-then-save workflow for manual unassignments.
        const eventId = await createIntegrationEvent(owner.id, 'Canceled unassignment event');
        await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const planId = await createEventActivityPlan(owner.id, eventId);
        const dinner = (await activityService.getActivitySlotsFlat(planId))
            .find((slot) => slot.title === 'Dinner cleanup')!;
        await assignActivitySlot(dinner.id, participant.id);
        await updateRecommendations(planId, {recommendations: [{
                itemId: dinner.id,
                profileId: participant.id,
                status: 'APPROVED',
                operation: 'UNASSIGN',
            }]});

        expect((await getRecommendations(planId)).recommendations).toHaveLength(1);

        // An explicit empty review cancels staged work; it does not mean unassign every current participant.
        await applyRecommendations(planId, {recommendations: []});

        expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toEqual([dinner.id]);
        expect((await getRecommendations(planId)).recommendations).toEqual([]);
        expect(await recommendationService.getRecommendations(planId)).toEqual([]);
    }));

    /** Apply an approved paired swap between two occupied one-person slots, then unassign one moved participant.
     * Reload exact final memberships to check coordinated capacity ordering and isolation of the other participant's assignment. */
    it('applies staged swaps and unassignments atomically', withIntegrationDatabaseFixture(async () => {

        // Protects recommendation-GUI operations from capacity ordering failures or partial participant moves.
        const eventId = await createIntegrationEvent(owner.id, 'Recommendation operation event');
        await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await registerEventAttendance(eventId, secondParticipant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const planId = await createEventActivityPlan(owner.id, eventId);
        const plan = await activityService.getActivityPlanById(planId);
        await quickAddSlot(plan!, {
            date: '2027-06-02', title: 'Lunch cleanup', startTime: '12:00', endTime: '13:00', maxAssignees: 1,
        }, {profile: owner} as never);
        const slots = await activityService.getActivitySlotsFlat(planId);
        const dinner = slots.find((slot) => slot.title === 'Dinner cleanup')!;
        const lunch = slots.find((slot) => slot.title === 'Lunch cleanup')!;
        await activityService.updateActivitySlot(dinner.id, {maxAssignees: 1});
        await assignActivitySlot(dinner.id, participant.id);
        await assignActivitySlot(lunch.id, secondParticipant.id);

        // Coordinated reassignment vacates both full slots before their reviewed destinations are filled.
        await applyRecommendations(planId, {recommendations: [
                {
                    itemId: lunch.id,
                    sourceItemId: dinner.id,
                    profileId: participant.id,
                    status: 'APPROVED',
                    operation: 'REASSIGN',
                    swapGroup: 'atomic-reviewed-swap',
                },
                {
                    itemId: dinner.id,
                    sourceItemId: lunch.id,
                    profileId: secondParticipant.id,
                    status: 'APPROVED',
                    operation: 'REASSIGN',
                    swapGroup: 'atomic-reviewed-swap',
                },
            ]});

        expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toEqual([lunch.id]);
        expect(await activityService.getActivitySlotAssignments(planId, secondParticipant.id)).toEqual([dinner.id]);

        // A later approved removal affects only the selected participant's new destination.
        await applyRecommendations(planId, {recommendations: [{
                itemId: lunch.id,
                profileId: participant.id,
                status: 'APPROVED',
                operation: 'UNASSIGN',
            }]});

        expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toEqual([]);
        expect(await activityService.getActivitySlotAssignments(planId, secondParticipant.id)).toEqual([dinner.id]);
    }));

    /** Submit a new assignment proposal for an already saved participant/slot membership through the native review writer.
     * Shared validation must reject that duplicate instead of creating stale/manual work for the existing assignment. */
    it('rejects an assignment recommendation for an already assigned slot', withIntegrationDatabaseFixture(async () => {

        // Protects both manual and stale automatic payloads from duplicating an existing assignment.
        const eventId = await createIntegrationEvent(owner.id, 'Duplicate recommendation event');
        await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const planId = await createEventActivityPlan(owner.id, eventId);
        const dinner = (await activityService.getActivitySlotsFlat(planId))
            .find((slot) => slot.title === 'Dinner cleanup')!;
        await assignActivitySlot(dinner.id, participant.id);

        await expect(updateRecommendations(planId, {recommendations: [{
                itemId: dinner.id,
                profileId: participant.id,
                status: 'PENDING',
                operation: 'ASSIGN',
            }]})).rejects.toMatchObject({status: 409});
    }));
});
