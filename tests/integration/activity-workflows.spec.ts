import {quickAddSlot, updateSlotAttr, addActivityRole, authorizeSelfAssignment, assignActivityAssignmentRole} from '../../src/backend/modules/activity/slots';
import {getAssignmentWarnings} from '../../src/backend/modules/activity/recommendations';
import {getRecommendations, getRecommendationWarningPreview, updateRecommendations, applyRecommendations} from '../../src/backend/modules/activity/recommendations';
import {randomUUID} from 'node:crypto';
import {saveGeneratedRecommendations, projectActivityAssignees, calculateBaselineRequirement} from '../../src/backend/modules/activity/autoAssignment';

import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {Request} from 'express';
import * as activityController from '../../src/backend/controller/activityController';

import * as entityAdminController from '../../src/backend/controller/entityAdminController';
import * as adminService from '../../src/backend/modules/database/services/EntityAdminService';

import {Profile} from '../../src/backend/modules/database/entities/user/Profile';

import {ActivityAssignment} from '../../src/backend/modules/database/entities/activity/ActivityAssignment';
import {ActivityPlanRequirement} from '../../src/backend/modules/database/entities/activity/ActivityPlanRequirement';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PERM} from '../../src/backend/modules/lib/permissions';
import {buildPermBundle} from '../../src/backend/modules/permissionEngine';
import * as activityService from '../../src/backend/modules/database/services/ActivityService';
import * as requirementService from '../../src/backend/modules/database/services/ActivityRequirementService';
import * as recommendationService from '../../src/backend/modules/database/services/ActivityRecommendationService';

import {createStayRequirementSchedule} from '../factories/activityRequirementFactory';
import {assignActivitySlot, createActivityPlanWithSlot, createEventActivityPlan, createIntegrationEvent, persistIntegrationProfile, registerEventAttendance} from '../keywords/coreDomainKeywords';
import {closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase, withIntegrationDatabaseFixture} from '../support/database';

let owner: Profile;
let participant: Profile;
let secondParticipant: Profile;

/** Exercise production admission and await its real queued job before asserting saved recommendations. */
async function generateQueuedRecommendations(planId: string): Promise<void> {
    const session = {profile: owner, auth: {user: owner.user!}};
    const queued = await activityController.generateActivityRecommendations(planId, session);
    // Observe the same bounded job API as clients; terminal failures must fail this test immediately.
    for (let attempt = 0; attempt < 100; attempt += 1) {
        const {job} = await activityController.readActivityRecommendationJob(planId, queued.job.id, session);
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
 * worker. Separate generation cases still observe the real queued COMPLETE job. */
async function prepareGeneratedReview(planId: string, profileId: string): Promise<void> {
    const slot = (await activityService.getActivitySlotsFlat(planId)).find(candidate => candidate.title === 'Dinner cleanup');
    expect(slot).toBeDefined();
    await saveGeneratedRecommendations(planId, [{itemId: slot!.id, profileId, operation: 'ASSIGN'}]);
}

async function prepareNativeIntegrationFixture(): Promise<void> {
    await initializeIntegrationDatabase();
    owner = await persistIntegrationProfile();
    participant = await persistIntegrationProfile();
    secondParticipant = await persistIntegrationProfile();
}
beforeAll(async () => { await withIntegrationDatabaseFixture(prepareNativeIntegrationFixture)(); });
beforeEach(drainIntegrationDatabaseFixtures);
afterEach(drainIntegrationDatabaseFixtures);

afterAll(async () => {
    await drainIntegrationDatabaseFixtures();
    await closeIntegrationDatabase();
});

describe('activity plan user stories', () => {
    it('retains transactional native creation, schedule ordering, delegated times and slot deletion', withIntegrationDatabaseFixture(async () => {
        const planId = await createActivityPlanWithSlot(owner.id);
        const [initialSlot] = await activityService.getActivitySlotsFlat(planId);
        async function restoreInitialSchedule(): Promise<void> {
            for (const slot of await activityService.getActivitySlotsFlat(planId)) {
                if (slot.id !== initialSlot.id) await activityController.deleteSlot(slot.id);
            }
            await activityService.updateActivitySlot(initialSlot.id, {title: initialSlot.title,
                maxAssignees: initialSlot.maxAssignees, startTime: initialSlot.startTime,
                endTime: initialSlot.endTime, pos: initialSlot.pos});
        }
        {

            expect(await activityService.getActivityPlanById(planId)).toMatchObject({title: 'Camp activity plan', ownerId: owner.id});
            expect(await activityService.getActivitySlotsFlat(planId)).toMatchObject([
                {title: 'Morning activity', day: '2027-06-01', maxAssignees: 2},
            ]);
        }
        {
            await restoreInitialSchedule();

            const plan = await activityService.getActivityPlanById(planId);
            await quickAddSlot(plan!, {date: '2027-06-01', title: 'Lunch'}, {profile: owner} as never);
            await quickAddSlot(plan!, {date: '2027-06-01', title: 'Dinner'}, {profile: owner} as never);
            expect((await activityService.getActivitySlotsFlat(planId)).map((slot) => slot.title)).toEqual(['Morning activity', 'Lunch', 'Dinner']);
        }
        {
            await restoreInitialSchedule();

            const plan = await activityService.getActivityPlanById(planId);
            await quickAddSlot(plan!, {date: '2027-06-01', title: 'Late', startTime: '18:00'}, {profile: owner} as never);
            await quickAddSlot(plan!, {date: '2027-06-01', title: 'Middle', startTime: '12:00'}, {profile: owner} as never);
            expect((await activityService.getActivitySlotsFlat(planId)).map((slot) => slot.title)).toEqual(['Morning activity', 'Middle', 'Late']);
        }
        {
            await restoreInitialSchedule();

            const plan = await activityService.getActivityPlanById(planId);
            await quickAddSlot(plan!, {date: '2027-06-02', title: 'Second day'}, {profile: owner} as never);
            expect(Object.keys(await activityService.getActivitySlots(planId))).toEqual(['2027-06-01', '2027-06-02']);
        }
        {
            await restoreInitialSchedule();

            const [slot] = await activityService.getActivitySlotsFlat(planId);
            const permissions = {itemAllow: () => true} as never;
            await updateSlotAttr(slot.id, {field: 'title', value: 'Updated activity'}, permissions);
            await updateSlotAttr(slot.id, {field: 'maxAssignees', value: 8}, permissions);
            expect(await activityService.getActivitySlotById(slot.id)).toMatchObject({title: 'Updated activity', maxAssignees: 8});
        }
        {
            await restoreInitialSchedule();
            const plan = await activityService.getActivityPlanById(planId);
            const [slot] = await activityService.getActivitySlotsFlat(planId);
            await entityAdminController.addAdmin('activity', planId, {
                profileId: participant.id,
                mask: PERM.ITEM_EDIT_META,
            });
            const permissions = await buildPermBundle({
                entityType: 'activity',
                entityId: planId,
                ownerId: plan!.ownerId,
            }, [{
                entityType: 'activitySlot',
                entityId: slot.id,
                ownerId: slot.profileId,
            }], {profile: participant});

            await updateSlotAttr(slot.id, {
                startTime: '10:00',
                endTime: '11:00',
            }, permissions);

            expect(await activityService.getActivitySlotById(slot.id)).toMatchObject({
                startTime: '10:00:00',
                endTime: '11:00:00',
            });
            await adminService.removeAdmin('activity', planId, participant.id);
        }
        {
            await restoreInitialSchedule();

            const plan = await activityService.getActivityPlanById(planId);
            await quickAddSlot(plan!, {
                date: '2027-06-01', title: 'First after reorder', startTime: '08:00', endTime: '09:00',
            }, {profile: owner} as never);
            const slots = await activityService.getActivitySlotsFlat(planId);
            await assignActivitySlot(slots[0].id, participant.id);
            const assignmentId = (await activityService.getActivitySlotAssigneeRows(planId).then(projectActivityAssignees))[slots[0].id][0].id;
            await updateSlotAttr(slots[0].id, {field: 'title', value: 'Updated activity'}, {itemAllow: () => true} as never);
            await activityController.reorderSlots(planId, [{slotId: slots[0].id, pos: 2}, {slotId: slots[1].id, pos: 1}]);
            expect(await activityService.getActivitySlotsFlat(planId)).toMatchObject([
                {title: 'First after reorder', pos: 1, assignedCount: 0},
                {title: 'Updated activity', pos: 2, assignedCount: 1},
            ]);
            expect((await activityService.getActivitySlotAssignmentById(assignmentId))?.id).toBe(assignmentId);
        }
        {
            await restoreInitialSchedule();

            const [slot] = await activityService.getActivitySlotsFlat(planId);
            await activityController.deleteSlot(slot.id);
            expect(await activityService.getActivitySlotsFlat(planId)).toEqual([]);
        }
    }));

    it('retains native assignment identity, role and information lifecycles before actual plan deletion', withIntegrationDatabaseFixture(async () => {
        const planId = await createActivityPlanWithSlot(owner.id);
        {

            const [slot] = await activityService.getActivitySlotsFlat(planId);
            await assignActivitySlot(slot.id, participant.id);
            const firstAssignmentId = (await activityService.getActivitySlotAssigneeRows(planId).then(projectActivityAssignees))[slot.id][0].id;
            await assignActivitySlot(slot.id, participant.id);
            expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toHaveLength(1);
            expect((await activityService.getActivitySlotAssigneeRows(planId).then(projectActivityAssignees))[slot.id][0].id).toBe(firstAssignmentId);
        }
        {

            const [slot] = await activityService.getActivitySlotsFlat(planId);
            await assignActivitySlot(slot.id, participant.id);
            expect((await activityService.getActivitySlotsFlat(planId))[0].assignedCount).toBe(1);
            expect((await activityService.getActivityPlansByParticipant(participant.id)).map((plan) => plan.id)).toContain(planId);
        }
        {

            const [slot] = await activityService.getActivitySlotsFlat(planId);
            await assignActivitySlot(slot.id, participant.id);
            const plan = await activityService.getActivityPlanById(planId);
            const [role] = await addActivityRole(plan!, {name: 'Coordinator'});
            await requirementService.replaceRoleRequirements(planId, [{roleId: role.id, requiredShifts: 2}]);
            const requirement = await AppDataSource.getRepository(ActivityPlanRequirement).findOneByOrFail({entity: {id: planId}});
            expect(requirement.roleId).toBe(role.id);
            expect(typeof requirement.roleId).toBe('number');
            // Configure the slot through its live shared edit operation with the
            // owner's actual grants before exercising named-role assignment.
            const permissions = await buildPermBundle({
                entityType: 'activity', entityId: planId, ownerId: plan!.ownerId,
            }, [{entityType: 'activitySlot', entityId: slot.id, ownerId: slot.profileId}], {profile: owner});
            await updateSlotAttr(slot.id, {roles: [role.id]}, permissions);
            await assignActivityAssignmentRole(slot.id, participant.id, 'Coordinator');
            const [participantRoles] = await activityService.getParticipantRolesForPlan(planId);
            expect(participantRoles.participantKey).toBe(`profile:${participant.id}`);
            expect(participantRoles.roleIds).toContain(role.id);
        }
        {

            const [slot] = await activityService.getActivitySlotsFlat(planId);
            await assignActivitySlot(slot.id, participant.id);
            const assignmentId = (await activityService.getActivitySlotAssigneeRows(planId).then(projectActivityAssignees))[slot.id][0].id;
            await activityController.deleteAssignment(assignmentId);
            expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toEqual([]);
        }
        {

            const field = await activityController.createTextField(planId, {title: 'Meeting point', text: 'Main entrance'});
            await activityController.updateTextField(planId, field.id, {text: 'Side entrance', title: 'Updated point'}, {entity: new Set(['MANAGE_REQUIREMENTS'])} as never);
            expect(await activityService.getActivityPlanTextFieldById(field.id)).toMatchObject({title: 'Updated point', text: 'Side entrance'});
            await activityController.deleteTextField(planId, field.id);
            expect(await activityService.getActivityPlanTextFields(planId)).toEqual([]);
        }
        {

            await activityController.updateDescription(planId, {description: 'Updated schedule'});
            await activityService.updateHeaderImage(planId, 'activity-header.jpg');
            expect(await activityService.getActivityPlanById(planId)).toMatchObject({description: 'Updated schedule', headerImg: 'activity-header.jpg'});
            // This reference owns no bytes. Clear it before the later actual root delete.
            await activityService.updateHeaderImage(planId, null);
        }
        {

            const plan = await activityService.getActivityPlanById(planId);
            await activityController.deleteEntity(plan!, {profile: owner});
            expect((await activityService.getActivityPlansByProfileId(owner.id)).map((plan) => plan.id)).not.toContain(planId);
        }
    }));

});

describe('activity schedule participant counts', () => {
    it('counts different same-name profiles separately in standalone print and detail views', withIntegrationDatabaseFixture(async () => {
        // Display names are not identities: both persisted profiles must survive
        // the print aggregation just as they do in the existing detail roster.
        const firstAlex = await persistIntegrationProfile({name: 'Alex'});
        const secondAlex = await persistIntegrationProfile({name: 'Alex'});
        const planId = await createActivityPlanWithSlot(owner.id);
        const [slot] = await activityService.getActivitySlotsFlat(planId);
        const plan = await activityService.getActivityPlanById(planId);
        const unrelatedEvent = await createIntegrationEvent(owner.id, 'Unrelated activity participants');
        await registerEventAttendance(unrelatedEvent, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        expect((await activityController.getScheduleExport(plan!)).counters.participants).toBe(0);
        expect((await activityController.fetchForView(plan!, {session: {profile: owner}} as Request)).counters.participants).toBe(0);
        await assignActivitySlot(slot.id, firstAlex.id);
        await quickAddSlot(plan!, {date: '2027-06-02', title: 'Second day'}, {profile: owner} as never);
        const secondSlot = (await activityService.getActivitySlotsFlat(planId)).find(candidate => candidate.id !== slot.id)!;
        await assignActivitySlot(secondSlot.id, firstAlex.id);
        const onePerson = await activityController.getScheduleExport(plan!);
        expect(onePerson.counters.participants).toBe(1);
        expect(onePerson.counters.slots).toBe(2);
        expect((await activityController.fetchForView(plan!, {session: {profile: owner}} as Request)).participantList)
            .toEqual([expect.objectContaining({participantKey: `profile:${firstAlex.id}`, assignedShifts: 2})]);
        await assignActivitySlot(slot.id, secondAlex.id);

        const printed = await activityController.getScheduleExport(plan!);
        const detail = await activityController.fetchForView(plan!, {session: {profile: owner}} as Request);

        expect(printed.counters.participants).toBe(2);
        expect(detail.counters.participants).toBe(2);
        expect(detail.participantList.map(person => person.participantKey)).toEqual(
            expect.arrayContaining([`profile:${firstAlex.id}`, `profile:${secondAlex.id}`]),
        );
        expect(detail.participantList.map(person => person.name)).toEqual(['Alex', 'Alex']);
    }));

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
        const printed = await activityController.getScheduleExport(plan!);
        const detail = await activityController.fetchForView(plan!, {session: {profile: owner}} as Request);

        expect(printed.counters.participants).toBe(3);
        expect(detail.counters.participants).toBe(3);
        expect(detail.participantList).toEqual(expect.arrayContaining([
            expect.objectContaining({participantKey: `profile:${assignedAlex.id}`, assignedShifts: 2}),
            expect.objectContaining({participantKey: `profile:${unassignedAlex.id}`, assignedShifts: 0}),
            expect.objectContaining({participantKey: `profile:${participant.id}`, assignedShifts: 1}),
        ]));
    }));

});

describe('automatic activity assignment user stories', () => {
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

    it('blocks self-assignment by profiles who are not registered for the linked event', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Participant-only activity event');
        const planId = await createEventActivityPlan(owner.id, eventId);
        const [slot] = await activityService.getActivitySlotsFlat(planId);

        await expect(authorizeSelfAssignment(
            planId,
            slot.id,
            owner.id,
            'assign',
        )).rejects.toMatchObject({status: 403});
    }));

    it('allows explicitly enabled external profiles to take linked-plan slots', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'External provider opt-in event');
        const planId = await createEventActivityPlan(owner.id, eventId);
        const [slot] = await activityService.getActivitySlotsFlat(planId);
        await activityController.updateRequirements(planId, {
            allowExternalAssignees: true,
            roleRequirements: [],
            stayRequirements: [],
            overrides: [],
        });

        await expect(authorizeSelfAssignment(
            planId,
            slot.id,
            owner.id,
            'assign',
        )).resolves.toBeUndefined();
        expect(Boolean((await activityController.getRequirements(planId)).plan.allowExternalAssignees)).toBe(true);
    }));

    it('rejects slots from another activity plan and unconfigured role names', withIntegrationDatabaseFixture(async () => {
        const firstPlanId = await createActivityPlanWithSlot(owner.id);
        const secondPlanId = await createActivityPlanWithSlot(owner.id);
        const [firstSlot] = await activityService.getActivitySlotsFlat(firstPlanId);
        const [secondSlot] = await activityService.getActivitySlotsFlat(secondPlanId);

        await expect(authorizeSelfAssignment(
            firstPlanId,
            secondSlot.id,
            participant.id,
            'assign',
        )).rejects.toMatchObject({status: 404});
        await expect(authorizeSelfAssignment(
            firstPlanId,
            firstSlot.id,
            participant.id,
            'assign',
            'Injected role',
        )).rejects.toMatchObject({status: 400});
    }));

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

    it('enforces a full activity slot as a hard cap when overfill is disabled', withIntegrationDatabaseFixture(async () => {
        const planId = await createActivityPlanWithSlot(owner.id);
        const [slot] = await activityService.getActivitySlotsFlat(planId);
        await activityService.updateActivitySlot(slot.id, {maxAssignees: 1});
        await assignActivitySlot(slot.id, participant.id);

        await expect(authorizeSelfAssignment(
            planId,
            slot.id,
            secondParticipant.id,
            'assign',
        )).rejects.toMatchObject({status: 409});
        await expect(assignActivitySlot(slot.id, secondParticipant.id)).rejects.toMatchObject({status: 409});
    }));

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

        const session = ({session: {profile: secondParticipant}} as Request).session;
        const warnings = await getAssignmentWarnings(planId, slot.id, session);

        // Canary: the override keeps joining possible, but only after the participant sees the capacity risk.
        expect(warnings).toContainEqual({type: 'over_capacity'});
        await expect(authorizeSelfAssignment(
            planId,
            slot.id,
            secondParticipant.id,
            'assign',
        )).resolves.toBeUndefined();
        await assignActivitySlot(slot.id, secondParticipant.id);
        expect((await activityService.getActivitySlotAssigneeRows(planId).then(projectActivityAssignees))[slot.id]).toHaveLength(2);
    }));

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

        const plan = await activityService.getActivityPlanById(planId);
        const participantView = await activityController.fetchForView(
            plan!,
            {session: {profile: participant}} as Request,
        );

        expect(participantView.requirementProgress).toEqual({
            assignedShifts: 0,
            requiredShifts: 2,
            remainingShifts: 2,
            complete: false,
        });
    }));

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

    it('rejects automatic recommendations in free mode', withIntegrationDatabaseFixture(async () => {
        // Protects FREE mode as a no-optimization path in controller workflows.
        const eventId = await createIntegrationEvent(owner.id, 'Free duties event');
        const planId = await createEventActivityPlan(owner.id, eventId);

        await expect(generateQueuedRecommendations(planId)).rejects.toMatchObject({status: 409});
    }));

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

        const plan = await activityService.getActivityPlanById(planId);
        const participantView = await activityController.fetchForView(
            plan!,
            {session: {profile: participant}} as Request,
        );
        expect(participantView.requirementProgress).toEqual({
            assignedShifts: 0,
            requiredShifts: 1,
            remainingShifts: 1,
            complete: false,
        });
        expect(participantView.participantList).toEqual([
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

        // The same custom-stay generation now proves both participant IDs and
        // the public COMPLETE job, replacing a second ordinary worker fixture.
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
        const completedView = await activityController.fetchForView(
            plan!,
            {session: {profile: participant}} as Request,
        );
        expect(completedView.requirementProgress).toEqual({
            assignedShifts: 1,
            requiredShifts: 1,
            remainingShifts: 0,
            complete: true,
        });
        expect(completedView.participantList.find(person => person.participantKey === `profile:${participant.id}`)).toMatchObject({
            assignedShifts: 1,
            requiredShifts: 1,
            remainingShifts: 0,
        });

        // Preserve the former independent interior-day worker oracle on this
        // same owned graph after the custom-stay/progress assertions completed.
        const assignment = await AppDataSource.getRepository(ActivityAssignment).findOneByOrFail({
            entity: {id: planId}, item: {id: slot.id}, profile: {id: participant.id},
        });
        await activityController.deleteAssignment(assignment.id);
        await recommendationService.replaceRecommendations(planId, []);
        await activityService.updateActivitySlot(arrivalSlot.id, {startTime: '08:00', endTime: '09:00'});
        for (const profile of [participant, secondParticipant]) {
            await registerEventAttendance(eventId, profile, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        }
        await activityController.updateRequirements(planId, {
            assignmentMode: 'REQUIRED', generalRequiredShifts: 1,
            stayRequirements: createStayRequirementSchedule(3, 1), roleRequirements: [], overrides: [],
        });
        await generateQueuedRecommendations(planId);
        const interior = await getRecommendations(planId);
        expect(interior.recommendations).toHaveLength(2);
        expect(interior.recommendations.map(recommendation => recommendation.profileId))
            .toEqual(expect.arrayContaining([participant.id, secondParticipant.id]));
        expect(interior.warnings.every(entry => entry.warnings.length === 0)).toBe(true);
    }));

    it('applies approved recommendations as participant assignments', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Approved duties event');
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

        const result = await applyRecommendations(planId, {recommendations: [{
                itemId: recommendation.item.id,
                profileId: recommendation.profileId,
                status: 'APPROVED',
            }]});

        expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toContain(recommendation.item.id);
        expect(result.message).toContain('Applied 1 recommendation');
    }));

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

    describe.each([
        {name: 'review update', write: updateRecommendations},
        {name: 'review application', write: applyRecommendations},
    ])('$name provenance resolution', ({write}) => {
        let planId: string;
        let slot: Awaited<ReturnType<typeof activityService.getActivitySlotsFlat>>[number];
        let foreignPlanId: string;
        let foreignSlot: Awaited<ReturnType<typeof activityService.getActivitySlotsFlat>>[number];
        let foreign: Awaited<ReturnType<typeof recommendationService.getRecommendations>>[number];

        async function prepareProvenanceFixture(): Promise<void> {
            planId = await createActivityPlanWithSlot(owner.id);
            [slot] = await activityService.getActivitySlotsFlat(planId);
            foreignPlanId = await createActivityPlanWithSlot(owner.id);
            [foreignSlot] = await activityService.getActivitySlotsFlat(foreignPlanId);
            await recommendationService.saveRecommendations(foreignPlanId, [{itemId: foreignSlot.id,
                profileId: secondParticipant.id, status: 'PENDING', manual: true}]);
            [foreign] = await recommendationService.getRecommendations(foreignPlanId);
        }
        beforeAll(async () => { await withIntegrationDatabaseFixture(prepareProvenanceFixture)(); });
        beforeEach(async () => {
            await drainIntegrationDatabaseFixtures();
            await withIntegrationDatabaseFixture(async function restoreLocalProvenanceRows() {
                // Only this writer cohort's mutable rows are reset. The foreign
                // recommendation remains real retained evidence across every vector.
                await recommendationService.replaceRecommendations(planId, []);
                await AppDataSource.getRepository(ActivityAssignment).delete({entity: {id: planId}});
            })();
        });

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

        it.each(['absent', 'stale', 'uppercase'] as const)(
            'retains generated rejection memory with an %s supplied row identity', withIntegrationDatabaseFixture(async (identity) => {
                await recommendationService.saveRecommendations(planId, [{itemId: slot.id, profileId: participant.id,
                    status: 'PENDING', operation: 'ASSIGN', manual: false}]);
                const [saved] = await recommendationService.getRecommendations(planId);
                const id = identity === 'absent' ? undefined : identity === 'uppercase' ? saved.id.toUpperCase() : randomUUID();
                const review = {id, itemId: slot.id.toUpperCase(), profileId: participant.id.toUpperCase(),
                    status: 'PENDING', operation: 'ASSIGN', manual: true};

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

        it.each(['fresh', 'foreign'] as const)('retains a genuinely new manual proposal with a %s unknown ID safely', withIntegrationDatabaseFixture(async (identity) => {
            const id = identity === 'fresh' ? randomUUID() : foreign.id.toUpperCase();
            const applies = write === applyRecommendations;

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

        await applyRecommendations(planId, {recommendations: []});

        expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toEqual([dinner.id]);
        expect((await getRecommendations(planId)).recommendations).toEqual([]);
        expect(await recommendationService.getRecommendations(planId)).toEqual([]);
    }));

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

        await applyRecommendations(planId, {recommendations: [{
                itemId: lunch.id,
                profileId: participant.id,
                status: 'APPROVED',
                operation: 'UNASSIGN',
            }]});

        expect(await activityService.getActivitySlotAssignments(planId, participant.id)).toEqual([]);
        expect(await activityService.getActivitySlotAssignments(planId, secondParticipant.id)).toEqual([dinner.id]);
    }));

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
