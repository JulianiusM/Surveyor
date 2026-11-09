import type {TestVoidCallback} from '../../src/types/TestTypes';
import {getRecommendations, applyRecommendations} from '../../src/backend/modules/activity/recommendations';
import {
    buildPlanRecommendationContext, saveGeneratedRecommendations,
} from '../../src/backend/modules/activity/autoAssignment';

import {afterAll, beforeAll, describe, expect, it, afterEach} from 'vitest';
afterEach(drainIntegrationDatabaseFixtures);
import * as activityController from '../../src/backend/controller/activityController';
import {changeEntityEvent} from '../../src/backend/modules/event/linkage';

import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import * as activityService from '../../src/backend/modules/database/services/ActivityService';
import * as lifecycleService from '../../src/backend/modules/database/services/EntityLifecycleService';
import * as recommendationService from '../../src/backend/modules/database/services/ActivityRecommendationService';
import * as requirementService from '../../src/backend/modules/database/services/ActivityRequirementService';
import {createStayRequirementSchedule} from '../factories/activityRequirementFactory';
import {
    assignActivitySlot, createActivityPlanWithSlot, createEventActivityPlan, createIntegrationEvent,
    persistIntegrationProfile, registerEventAttendance,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, initializeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let previousParticipant: Profile;
let currentParticipant: Profile;

beforeAll(async function prepareDatabase() {
    await drainIntegrationDatabaseFixtures();
    await withIntegrationDatabaseFixture(async function prepareOwnedFixture() {
        await initializeIntegrationDatabase();
        owner = await persistIntegrationProfile();
        previousParticipant = await persistIntegrationProfile();
        currentParticipant = await persistIntegrationProfile();

    })();
});
afterAll(async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

describe('activity property and relationship integrity', () => {
    it('removes only explicitly named former-event overrides through the versioned shared settings operation', withIntegrationDatabaseFixture(async () => {
        const oldEventId = await createIntegrationEvent(owner.id, 'Override original event');
        const newEventId = await createIntegrationEvent(owner.id, 'Override destination event');
        await registerEventAttendance(oldEventId, previousParticipant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await registerEventAttendance(oldEventId, currentParticipant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const planId = await createEventActivityPlan(owner.id, oldEventId);
        await activityController.updateRequirements(planId, {assignmentMode: 'FREE', overrides: [
                {profileId: previousParticipant.id, requiredShifts: 2}, {profileId: currentParticipant.id, requiredShifts: 1},
            ]});
        const plan = (await activityService.getActivityPlanById(planId))!;
        const actor = {profile: owner, auth: {user: owner.user!}};
        await changeEntityEvent('activity', plan, {eventId: newEventId, expectedEventId: oldEventId}, actor);
        const config = await activityController.readActivityRequirements(planId, actor);
        const removed = config.overrides.find(row => row.profileId === previousParticipant.id)!;
        const retained = config.overrides.find(row => row.profileId === currentParticipant.id)!;
        const removedId = removed.id;
        const retainedId = retained.id;
        expect(removedId).toBeDefined();
        expect(retainedId).toBeDefined();
        if (!removedId || !retainedId) throw new Error('Saved overrides must expose their persisted identities');
        const input = {...config.plan, roleRequirements: config.roleRequirements, stayRequirements: config.stayRequirements, overrides: []};

        // Invalid, duplicated or contradictory identities fail before the same
        // controller-owned transaction writes either settings or override rows.
        await expect(activityController.saveActivityRequirements(planId, {...input, removedOverrideIds: ['999999999']}, actor))
            .rejects.toMatchObject({status: 400});
        await expect(activityController.saveActivityRequirements(planId, {...input, removedOverrideIds: [removedId, removedId]}, actor))
            .rejects.toMatchObject({status: 400});
        await expect(activityController.saveActivityRequirements(planId, {...input, overrides: [removed], removedOverrideIds: [removedId]}, actor))
            .rejects.toMatchObject({status: 400});
        expect((await requirementService.getRequirementConfiguration(planId))!.overrides).toHaveLength(2);

        // Omission retains both rows even for a versioned caller. Explicitly
        // removing one cannot erase the other row absent from this submission.
        await activityController.saveActivityRequirements(planId, input, actor);
        expect((await requirementService.getRequirementConfiguration(planId))!.overrides).toHaveLength(2);
        await activityController.saveActivityRequirements(planId, {...input, removedOverrideIds: [removedId]}, actor);
        expect((await requirementService.getRequirementConfiguration(planId))!.overrides).toEqual([
            expect.objectContaining({id: Number(retainedId), profileId: currentParticipant.id, requiredShifts: 1}),
        ]);
    }));

    it('saves a property patch atomically and refuses dates excluding committed slots', withIntegrationDatabaseFixture(async () => {
        const planId = await createActivityPlanWithSlot(owner.id);
        const plan = (await activityService.getActivityPlanById(planId))!;
        const [slot] = await activityService.getActivitySlotsFlat(planId);
        await assignActivitySlot(slot.id, previousParticipant.id);
        await expect(activityController.updateProperties(plan, {
            title: 'Should not persist', startDate: '2027-06-02',
        })).rejects.toMatchObject({status: 409});
        expect(await activityService.getActivityPlanById(planId)).toMatchObject({title: plan.title, startDate: plan.startDate});
        await expect(activityController.updateProperties(plan, {title: 'Also rejected', endDate: '2027-02-30'}))
            .rejects.toMatchObject({status: 400});
        await activityController.updateProperties(plan, {title: 'Expanded plan', description: '', endDate: '2027-06-04'});
        expect(await activityService.getActivityPlanById(planId)).toMatchObject({
            title: 'Expanded plan', description: null, startDate: plan.startDate, endDate: '2027-06-04',
        });
        expect(await activityService.getActivitySlotsFlat(planId)).toEqual([expect.objectContaining({id: slot.id, day: slot.day})]);
        expect(await activityService.getActivitySlotAssignments(planId, previousParticipant.id)).toEqual([slot.id]);
    }));

    it('preserves old-event overrides, assignments, manual drafts and review history while recalculating eligibility', withIntegrationDatabaseFixture(async () => {
        const oldEventId = await createIntegrationEvent(owner.id, 'Original activity event');
        const newEventId = await createIntegrationEvent(owner.id, 'Destination activity event');
        await registerEventAttendance(oldEventId, previousParticipant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await registerEventAttendance(newEventId, currentParticipant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const planId = await createEventActivityPlan(owner.id, oldEventId);
        const [morning, evening] = await activityService.getActivitySlotsFlat(planId);
        await assignActivitySlot(morning.id, previousParticipant.id);
        const settings = {
            assignmentMode: 'REQUIRED', stayRequirements: createStayRequirementSchedule(3, 1),
            roleRequirements: [], overrides: [{profileId: previousParticipant.id, requiredShifts: 2}],
        };
        await activityController.updateRequirements(planId, settings);
        const savedOverrides = (await requirementService.getRequirementConfiguration(planId))!.overrides;
        await recommendationService.replaceRecommendations(planId, [
            {itemId: morning.id, profileId: currentParticipant.id, status: 'PENDING'},
            {itemId: evening.id, profileId: previousParticipant.id, status: 'PENDING', manual: true},
            {itemId: evening.id, profileId: currentParticipant.id, status: 'APPROVED'},
            {itemId: morning.id, profileId: previousParticipant.id, status: 'APPLIED', hidden: true},
            {itemId: evening.id, profileId: owner.id, status: 'REJECTED', hidden: true},
        ]);
        const plan = (await activityService.getActivityPlanById(planId))!;
        await changeEntityEvent('activity', plan, {eventId: newEventId, expectedEventId: oldEventId}, {profile: owner, auth: {user: owner.user!}});
        expect(await activityService.getActivitySlotAssignments(planId, previousParticipant.id)).toEqual([morning.id]);
        expect(await recommendationService.getRecommendations(planId)).toEqual(expect.arrayContaining([
            expect.objectContaining({status: 'PENDING', manual: true}),
            expect.objectContaining({status: 'APPROVED'}),
            expect.objectContaining({status: 'APPLIED'}),
            expect.objectContaining({status: 'REJECTED'}),
        ]));
        expect(await recommendationService.getRecommendations(planId)).toHaveLength(4);

        // Omitted old-event targets are merged from saved rows, not silently removed by an unrelated save.
        await activityController.updateRequirements(planId, {...settings, overrides: [], allowOverfillAfterFull: true});
        const retained = (await requirementService.getRequirementConfiguration(planId))!.overrides;
        expect(retained).toEqual([expect.objectContaining({id: savedOverrides[0].id, profileId: previousParticipant.id, requiredShifts: 2})]);
        await expect(activityController.updateRequirements(planId, {
            ...settings, overrides: [{id: retained[0].id, profileId: previousParticipant.id, requiredShifts: 3}],
        })).rejects.toMatchObject({status: 400});
        await expect(activityController.updateRequirements(planId, {
            ...settings, overrides: [{profileId: previousParticipant.id, requiredShifts: 2}],
        })).rejects.toMatchObject({status: 400});

        const review = await getRecommendations(planId);
        expect((await activityController.getRequirements(planId)).participants).toContainEqual(expect.objectContaining({
            participantKey: `profile:${previousParticipant.id}`, name: previousParticipant.name, assignedShifts: 1,
        }));
        expect(review.participantOptions.map(function profileId(participant) { return participant.profileId; }))
            .toEqual([currentParticipant.id]);
        expect(review.warnings).toContainEqual(expect.objectContaining({
            recommendation: expect.objectContaining({profileId: previousParticipant.id}),
            warnings: expect.arrayContaining([{type: 'ineligible_participant'}]),
        }));
        await expect(applyRecommendations(planId, {recommendations: [{
                itemId: evening.id, profileId: previousParticipant.id, status: 'APPROVED', manual: true,
            }]})).rejects.toMatchObject({status: 400});
        expect((await buildPlanRecommendationContext(planId)).participants.map(function profileId(participant) { return participant.profileId; }))
            .toEqual([currentParticipant.id]);

        // The preserved assignee becomes eligible through the existing external policy, not through its override.
        await activityController.updateRequirements(planId, {...settings, overrides: [], allowExternalAssignees: true});
        expect((await buildPlanRecommendationContext(planId)).participants.map(function profileId(participant) { return participant.profileId; }))
            .toEqual(expect.arrayContaining([previousParticipant.id, currentParticipant.id]));
    }));

    it('rejects a generation result queued behind relinking under the same plan lock', withIntegrationDatabaseFixture(async () => {
        const oldEventId = await createIntegrationEvent(owner.id, 'Job original event');
        const newEventId = await createIntegrationEvent(owner.id, 'Job destination event');
        const planId = await createEventActivityPlan(owner.id, oldEventId);
        const plan = (await activityService.getActivityPlanById(planId))!;
        const [slot] = await activityService.getActivitySlotsFlat(planId);
        let releaseLink!: TestVoidCallback;
        let announceLocked!: TestVoidCallback;
        const locked = new Promise<void>(function captureLocked(resolve) { announceLocked = resolve; });
        const release = new Promise<void>(function captureRelease(resolve) { releaseLink = resolve; });

        // Hold the same DBAL root lock as the production controller. The earlier relink case
        // exercises the complete command; this fixture isolates a generated result queued
        // behind the write without adding a test hook to production authorization.
        const linking = activityService.withActivityTransaction(async function pauseLink(manager) {
            await activityService.lockActivityPlan(manager, planId);
            announceLocked();
            await release;
            await lifecycleService.updateEventAssociation(manager, {type: 'activity', id: planId}, newEventId);
        });
        let rejected: Promise<void> | undefined;
        try {
            await Promise.race([locked, linking]);
            const staleWrite = saveGeneratedRecommendations(planId, [{itemId: slot.id, profileId: currentParticipant.id}], {
                eventId: oldEventId, startDate: plan.startDate, endDate: plan.endDate,
            });
            rejected = expect(staleWrite).rejects.toMatchObject({status: 409, data: {reason: 'activity-context-changed'}});
            releaseLink();
            await linking;
            await rejected;
            expect(await recommendationService.getRecommendations(planId)).toEqual([]);

            // A cancelled job remains refused even when all its captured context now
            // matches the committed plan. Reuse the same actual plan and slot.
            const current = (await activityService.getActivityPlanById(planId))!;
            await expect(saveGeneratedRecommendations(planId, [{itemId: slot.id, profileId: currentParticipant.id}], {
                eventId: current.eventId ?? null, startDate: current.startDate, endDate: current.endDate,
                isCurrent: function cancelledJob() { return false; },
            })).rejects.toMatchObject({status: 409, data: {reason: 'activity-context-changed'}});
            expect(await recommendationService.getRecommendations(planId)).toEqual([]);
        } finally {
            releaseLink();
            await Promise.allSettled([linking, ...(rejected ? [rejected] : [])]);
        }
    }));

    it('invalidates generated work on date changes while retaining manual work and lifecycle settings', withIntegrationDatabaseFixture(async () => {
        const planId = await createActivityPlanWithSlot(owner.id);
        const [slot] = await activityService.getActivitySlotsFlat(planId);
        const archivedAt = new Date('2026-08-01T00:00:00Z');
        await AppDataSource.getRepository(ActivityPlan).update(planId, {archivedAt, autoArchivePaused: true});
        await recommendationService.replaceRecommendations(planId, [
            {itemId: slot.id, profileId: previousParticipant.id, status: 'PENDING'},
            {itemId: slot.id, profileId: currentParticipant.id, status: 'PENDING', manual: true},
        ]);
        const plan = (await activityService.getActivityPlanById(planId))!;
        await activityController.updateProperties(plan, {endDate: '2027-06-04'});
        expect(await recommendationService.getRecommendations(planId)).toEqual([expect.objectContaining({manual: true})]);
        expect(await activityService.getActivityPlanById(planId)).toMatchObject({archivedAt, autoArchivePaused: true});
    }));

});
