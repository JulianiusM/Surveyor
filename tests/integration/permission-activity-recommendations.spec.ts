/**
 * Exercise prepared recommendation dispatch/review through actual stored Sessions, normalized authority,
 * Activity graph locks and native FK writers. Only calculation delivery is held to expose asynchronous
 * revocation/coalescing; source/authority/persistence stay real. Canonical population remains separate
 * from public roster authority and the ordinary self-assignment cutoff.
 */

import type {PermissionCell, PermissionResourceReference} from '../../src/types/server/PermissionTypes';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import type {AutoAssignmentContext} from '../../src/types/server/ActivityTypes';
import type {TestVoidCallback} from '../../src/types/tests/TestTypes';
import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {ActivityAssignment} from '../../src/backend/modules/database/entities/activity/ActivityAssignment';
import {ActivityPlanStayRequirement} from '../../src/backend/modules/database/entities/activity/ActivityPlanStayRequirement';
import {ActivityAssignmentRecommendation} from '../../src/backend/modules/database/entities/activity/ActivityAssignmentRecommendation';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {persistSession} from '../../src/backend/modules/lib/identity/session';
import {ProfileReferenceScopeError} from '../../src/backend/modules/database/errors';
import {generateFairRecommendations} from '../../src/backend/modules/activity/allocation/fairAssignment';
import {getAutoRecommendationJob} from '../../src/backend/modules/activity/allocation/autoAssignment';
import {RecommendationWorkerExecutor} from '../../src/backend/modules/activity/recommendations/recommendationWorkerExecutor';
import {validateRecommendationTargets} from '../../src/backend/modules/activity/recommendations/recommendations';
import {queuePermissionActivityRecommendations, readPermissionActivityRecommendationJob,
    savePermissionActivityRecommendationReview, readPermissionActivityRecommendations, enterPermissionActivityRecommendations,
    previewPermissionActivityRecommendations, applyPermissionActivityRecommendations} from '../../src/backend/modules/activity/management/recommendations';
import {setPermissionActivitySelfAssignment} from '../../src/backend/modules/activity/management/selfAssignment';
import {readPermissionActivitySlotActionView} from '../../src/backend/modules/activity/reading/reading';
import {persistIntegrationProfile, persistIntegrationPermissionSession} from '../keywords/coreDomainKeywords';
import {initializeIntegrationDatabase, closeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture} from '../support/database';
import {pauseAfterQuery, requireQueryAttempt} from '../support/queryScheduling';

const read: PermissionCell = {capability: 'resource.read', responsibility: 'use', value: 'allow'};
const coordinate: PermissionCell = {capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'};

/** Change real canonical/compiled explicit decisions through the existing locked source owner. */
async function grant(resource: PermissionResourceReference, profile: Profile, cells: readonly PermissionCell[]): Promise<void> {
    await withLockedPermissionWrite(resource, [profile.id], manager =>
        writePermissionDecisions(manager, resource, {kind: 'personal', profileId: profile.id}, cells));
}

/** Create a valid external-disabled linked plan with one registrant and a distinct committed local person. */
async function recommendationFixture() {
    const owner = await persistIntegrationProfile();
    const editor = await persistIntegrationProfile();
    const later = await persistIntegrationProfile();
    const registered = await persistIntegrationProfile();
    const local = await persistIntegrationProfile();
    const outside = await persistIntegrationProfile();
    const eventId = randomUUID();
    const planId = randomUUID();
    await getRootRepository(AppDataSource.manager, 'event').save({id: eventId, owner: {id: owner.id}, title: 'Recommendation Event',
        startDate: '2027-06-01', endDate: '2027-06-01'});
    await getRootRepository(AppDataSource.manager, 'activity').save({id: planId, owner: {id: owner.id}, event: {id: eventId},
        title: 'Recommendation plan', startDate: '2027-06-01', endDate: '2027-06-01', assignmentMode: 'REQUIRED',
        allowExternalAssignees: false, allowArrivalDayEvening: true, allowDepartureDayMorning: true});
    await AppDataSource.getRepository(EventRegistration).save({event: {id: eventId}, profile: {id: registered.id},
        arrivalDate: '2027-06-01', departureDate: '2027-06-01'});
    await AppDataSource.getRepository(ActivityPlanStayRequirement).save({entity: {id: planId}, stayDays: 1, requiredShifts: 1});
    const slots = await AppDataSource.getRepository(ActivitySlot).save([1, 2].map(pos => ({id: randomUUID(), entity: {id: planId},
        profile: {id: owner.id}, title: 'Slot ' + pos, day: '2027-06-01', startTime: pos === 1 ? '09:00:00' : '11:00:00',
        endTime: pos === 1 ? '10:00:00' : '12:00:00', maxAssignees: 3, pos})));
    const assignment = await AppDataSource.getRepository(ActivityAssignment).save({entity: {id: planId},
        item: {id: slots[0].id}, profile: {id: local.id}});
    return {editor, later, registered, local, outside, slots, assignment, event: {resourceType: 'event', resourceId: eventId} as const,
        resource: {resourceType: 'activity', resourceId: planId} as const,
        request: await persistIntegrationPermissionSession(editor), laterRequest: await persistIntegrationPermissionSession(later)};
}

/** Await actual coordinator settlement before fixture teardown; this observes no private result through a public route. */
async function terminal(planId: string, jobId: string): Promise<string> {
    for (let attempt = 0; attempt < 500; attempt++) {
        const {job} = await getAutoRecommendationJob(planId, jobId);
        if (['COMPLETE', 'FAILED', 'STALE'].includes(job.status)) return job.status;
        await new Promise(resolve => setTimeout(resolve, 10));
    }
    throw new Error('Actual recommendation job did not settle');
}

describe('prepared normalized Activity recommendation authority', () => {
    beforeAll(async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

    it('keeps first-enqueue Session authority through coalescing, refuses revoked asynchronous persistence and hides canonical job counts', withIntegrationDatabaseFixture(async () => {
        const f = await recommendationFixture();
        const evidence = captureApiSessionAdmission(f.request);
        await grant(f.resource, f.editor, [read]);
        await expect(queuePermissionActivityRecommendations(f.resource.resourceId, evidence)).rejects.toMatchObject({code: 'FORBIDDEN', status: 403});
        await grant(f.resource, f.editor, [coordinate]);
        await grant(f.resource, f.later, [read, coordinate]);
        let release!: TestVoidCallback;
        let started!: TestVoidCallback;
        const calculation = new Promise<void>(resolve => { release = resolve; });
        const begun = new Promise<void>(resolve => { started = resolve; });
        let captured!: AutoAssignmentContext;
        const executor = vi.spyOn(RecommendationWorkerExecutor.prototype, 'execute').mockImplementationOnce(async context => {
            captured = context;
            started();
            await calculation;
            return generateFairRecommendations(context);
        });
        let jobId: string | undefined;
        try {
            await expect(queuePermissionActivityRecommendations(f.resource.resourceId, evidence,
                () => { throw new Error('Dispatch reply rejected'); })).rejects.toThrow('Dispatch reply rejected');
            expect(executor).not.toHaveBeenCalled();
            const first = await queuePermissionActivityRecommendations(f.resource.resourceId, evidence);
            jobId = first.job.id;
            expect(first.coalesced).toBe(false);
            await begun;
            expect(captured.participants.map(row => row.profileId).sort()).toEqual([f.local.id, f.registered.id].sort());
            const later = await queuePermissionActivityRecommendations(f.resource.resourceId, captureApiSessionAdmission(f.laterRequest));
            expect(later).toMatchObject({coalesced: true, job: {id: jobId}});
            await grant(f.resource, f.editor, [{...coordinate, value: 'deny'}]);
            release();
            expect(await terminal(f.resource.resourceId, jobId)).toBe('FAILED');
            expect(await AppDataSource.getRepository(ActivityAssignmentRecommendation).countBy({entity: {id: f.resource.resourceId}})).toBe(0);
            expect(await AppDataSource.getRepository(ActivityAssignment).countBy({entity: {id: f.resource.resourceId}})).toBe(1);
            const observed = await readPermissionActivityRecommendationJob(f.resource.resourceId, jobId, captureApiSessionAdmission(f.laterRequest));
            expect(observed.job).not.toHaveProperty('recommendationCount');
            expect(observed.job).not.toHaveProperty('error');
            expect(observed.job).not.toHaveProperty('executionScope');
        } finally {
            release();
            if (jobId) await terminal(f.resource.resourceId, jobId);
            executor.mockRestore();
        }
    }));

    it('saves complete AR03 local-assignee review independently of recipient self Use and rolls back a rejected receipt', withIntegrationDatabaseFixture(async () => {
        const f = await recommendationFixture();
        const evidence = captureApiSessionAdmission(f.request);
        await grant(f.resource, f.editor, [read, coordinate]);
        await grant(f.resource, f.local, [{capability: 'activity.assignments.own.manage', responsibility: 'use', value: 'deny'}]);
        const review = {recommendations: [{itemId: f.slots[1].id, profileId: f.local.id,
            status: 'PENDING' as const, operation: 'ASSIGN' as const, manual: true}]};

        // The old default external-registration policy remains exact; the normalized contract independently owns AR03.
        await expect(validateRecommendationTargets(f.resource.resourceId, review.recommendations, true))
            .rejects.toMatchObject({status: 400, cause: 'ACTIVITY_RECOMMENDATION_PARTICIPANT_REQUIRED'});
        await expect(savePermissionActivityRecommendationReview(f.resource.resourceId, review, evidence,
            () => { throw new Error('Review reply rejected'); })).rejects.toThrow('Review reply rejected');
        expect(await AppDataSource.getRepository(ActivityAssignmentRecommendation).countBy({entity: {id: f.resource.resourceId}})).toBe(0);
        const pending = savePermissionActivityRecommendationReview(f.resource.resourceId, review, evidence);
        review.recommendations[0].profileId = f.outside.id;
        await pending;
        const saved = await AppDataSource.getRepository(ActivityAssignmentRecommendation).findBy({entity: {id: f.resource.resourceId}});
        expect(saved).toHaveLength(1);
        expect(saved[0]).toMatchObject({profileId: f.local.id, itemId: f.slots[1].id, manual: true, status: 'PENDING'});
        await expect(savePermissionActivityRecommendationReview(f.resource.resourceId, review, evidence))
            .rejects.toMatchObject({status: 400, cause: 'ACTIVITY_RECOMMENDATION_PARTICIPANT_REQUIRED'});
        expect(await AppDataSource.getRepository(ActivityAssignmentRecommendation).countBy({entity: {id: f.resource.resourceId}})).toBe(1);
        expect(await AppDataSource.getRepository(ActivityAssignment).existsBy({id: f.assignment.id})).toBe(true);
    }));

    it('projects current local and Event information independently and keeps recovery read separate from deliberate maintenance', withIntegrationDatabaseFixture(async () => {
        const f = await recommendationFixture();
        const evidence = captureApiSessionAdmission(f.request);
        await grant(f.resource, f.editor, [read, coordinate]);
        await grant(f.event, f.editor, [{...read, value: 'deny'}]);
        const proposals = await AppDataSource.getRepository(ActivityAssignmentRecommendation).save([f.local, f.registered].map(profile =>
            ({id: randomUUID(), entity: {id: f.resource.resourceId}, item: {id: f.slots[1].id}, profile: {id: profile.id}, manual: true})));
        let current = await readPermissionActivityRecommendations(f.resource.resourceId, evidence);
        expect(current).toMatchObject({completeReview: false, disclosure: 'limited', view: {recommendations: [], participantOptions: [], existingAssignments: []}});
        for (const person of [f.local, f.registered]) expect(JSON.stringify(current)).not.toContain(person.id);

        // A real owned-slot counterpart supplies this known candidate, without revealing the person's unowned target proposal.
        await AppDataSource.getRepository(ActivitySlot).update(f.slots[0].id, {profile: {id: f.editor.id}});
        current = await readPermissionActivityRecommendations(f.resource.resourceId, evidence);
        expect(current.view.participantOptions.map(row => row.profileId)).toEqual([f.local.id]);
        expect(current.view.recommendations).toEqual([]);
        expect(current.view.participantOptions[0]).not.toHaveProperty('arrivalDate');
        expect(current.view.participantOptions[0]).not.toHaveProperty('departureDate');
        await grant(f.resource, f.editor, [{capability: 'participants.read', responsibility: 'use', value: 'allow'}]);
        current = await readPermissionActivityRecommendations(f.resource.resourceId, evidence);
        expect(current.view.recommendations.map(row => row.profile.id)).toEqual([f.local.id]);
        expect(current.completeReview).toBe(false);

        // Embedded Event information remains available independently of denied Event-page entry; denied dates stay truly omitted.
        await grant(f.event, f.editor, [{capability: 'participants.read', responsibility: 'use', value: 'allow'}]);
        current = await readPermissionActivityRecommendations(f.resource.resourceId, evidence);
        expect(current.completeReview).toBe(true);
        expect(current.view.recommendations.map(row => row.profile.id).sort()).toEqual([f.local.id, f.registered.id].sort());
        expect(current.view.participantOptions.every(row => !Object.hasOwn(row, 'arrivalDate') && !Object.hasOwn(row, 'departureDate'))).toBe(true);
        await grant(f.event, f.editor, [{capability: 'event.attendance.read', responsibility: 'use', value: 'allow'}]);
        current = await readPermissionActivityRecommendations(f.resource.resourceId, evidence);
        expect(current.view.participantOptions.find(row => row.profileId === f.registered.id)).toMatchObject({arrivalDate: '2027-06-01', departureDate: '2027-06-01'});
        expect(current.view.participantOptions.find(row => row.profileId === f.local.id)).toMatchObject({arrivalDate: null, departureDate: null});
        expect(current.disclosure).toBe('complete');

        // Recovery never writes; deliberate entry retains original fulfillment maintenance and rollback-capable reply preparation.
        await AppDataSource.getRepository(ActivityAssignmentRecommendation).delete(proposals.map(row => row.id));
        const fulfilled = await AppDataSource.getRepository(ActivityAssignmentRecommendation).save({id: randomUUID(),
            entity: {id: f.resource.resourceId}, item: {id: f.slots[0].id}, profile: {id: f.local.id}});
        await readPermissionActivityRecommendations(f.resource.resourceId, evidence);
        expect((await AppDataSource.getRepository(ActivityAssignmentRecommendation).findOneByOrFail({id: fulfilled.id})).status).toBe('PENDING');
        await expect(enterPermissionActivityRecommendations(f.resource.resourceId, evidence,
            () => { throw new Error('Entry reply rejected'); })).rejects.toThrow('Entry reply rejected');
        expect((await AppDataSource.getRepository(ActivityAssignmentRecommendation).findOneByOrFail({id: fulfilled.id})).status).toBe('PENDING');
        await enterPermissionActivityRecommendations(f.resource.resourceId, evidence);
        expect((await AppDataSource.getRepository(ActivityAssignmentRecommendation).findOneByOrFail({id: fulfilled.id})).status).toBe('APPLIED');
    }));

    it('lets a coordinator add their eligible Profile through Recommendations after ordinary Take and Leave close', withIntegrationDatabaseFixture(async () => {
        const f = await recommendationFixture();
        const planId = f.resource.resourceId;
        const slot = f.slots[1];
        const evidence = captureApiSessionAdmission(f.request);
        await grant(f.resource, f.editor, [read, coordinate,
            {capability: 'activity.assignments.own.manage', responsibility: 'use', value: 'allow'}]);
        await grant(f.event, f.editor, [read]);

        // Free mode retains manual Recommendations while excluding automatic generation from this witness.
        await AppDataSource.getRepository(ActivityPlan).update(planId, {assignmentMode: 'FREE', bindingDeadline: new Date('2020-01-01T00:00:00Z')});
        const assignments = AppDataSource.getRepository(ActivityAssignment);
        const placement = {entity: {id: planId}, item: {id: slot.id}, profile: {id: f.editor.id}};
        const input = {recommendations: [{itemId: slot.id, profileId: f.editor.id, status: 'APPROVED' as const,
            operation: 'ASSIGN' as const, manual: true}]};

        // The same saved Profile initially lacks both recommendation candidate sources: registration and a committed plan assignment.
        const before = await enterPermissionActivityRecommendations(planId, evidence);
        expect(before.view.participantOptions.map(row => row.profileId)).not.toContain(f.editor.id);
        await expect(applyPermissionActivityRecommendations(planId, input, evidence))
            .rejects.toMatchObject({status: 400, cause: 'ACTIVITY_RECOMMENDATION_PARTICIPANT_REQUIRED'});
        expect(await assignments.existsBy(placement)).toBe(false);

        const attendance = {arrivalDate: '2027-05-31', departureDate: '2027-06-02'};
        await AppDataSource.getRepository(Event).update(f.event.resourceId,
            {startDate: attendance.arrivalDate, endDate: attendance.departureDate});
        await AppDataSource.getRepository(EventRegistration).save({event: {id: f.event.resourceId}, profile: {id: f.editor.id}, ...attendance});
        expect(await readPermissionActivitySlotActionView(planId, evidence))
            .toMatchObject({canSelfAssign: false, currentEventId: f.event.resourceId,
                capabilities: {rulesWorkspace: true, manageRecommendations: true}});
        await expect(setPermissionActivitySelfAssignment(planId, slot.id, {assigned: true}, evidence)).rejects.toMatchObject({status: 403});

        // The workspace can now stage and apply a manual row for the eligible Profile through the held coordinator writer.
        const current = await enterPermissionActivityRecommendations(planId, evidence);
        expect(current.completeReview).toBe(true);
        expect(current.view.participantOptions.map(row => row.profileId)).toContain(f.editor.id);
        const preview = await previewPermissionActivityRecommendations(planId, input, evidence);
        expect(preview.warnings).toMatchObject([{recommendation: {itemId: slot.id, profileId: f.editor.id,
            status: 'APPROVED', operation: 'ASSIGN', manual: true}, warnings: []}]);
        await expect(applyPermissionActivityRecommendations(planId, {...input, overlapConfirmation: preview.overlapConfirmation}, evidence))
            .resolves.toMatchObject({changed: true, generationOutcome: 'not-required'});
        expect(await assignments.existsBy(placement)).toBe(true);
        await expect(setPermissionActivitySelfAssignment(planId, slot.id, {assigned: false}, evidence)).rejects.toMatchObject({status: 403});
        expect(await assignments.existsBy(placement)).toBe(true);
    }));

    it('prepares all Apply outcomes before native commit and retains committed AR03 assignments when the original Session changes before refresh', withIntegrationDatabaseFixture(async () => {
        const f = await recommendationFixture();
        const evidence = captureApiSessionAdmission(f.request);
        await grant(f.resource, f.editor, [read, coordinate]);
        await grant(f.resource, f.local, [{capability: 'activity.assignments.own.manage', responsibility: 'use', value: 'deny'}]);
        const input = {recommendations: [{itemId: f.slots[1].id, profileId: f.local.id, status: 'APPROVED' as const,
            operation: 'ASSIGN' as const, manual: true}]};
        const preview = await previewPermissionActivityRecommendations(f.resource.resourceId, input, evidence);
        expect(preview.warnings).toEqual([]);
        await expect(applyPermissionActivityRecommendations(f.resource.resourceId, input, evidence,
            () => { throw new Error('Apply reply rejected'); })).rejects.toThrow('Apply reply rejected');
        expect(await AppDataSource.getRepository(ActivityAssignment).countBy({entity: {id: f.resource.resourceId}})).toBe(1);
        expect(await AppDataSource.getRepository(ActivityAssignmentRecommendation).countBy({entity: {id: f.resource.resourceId}})).toBe(0);
        await AppDataSource.getRepository(ActivityPlan).update(f.resource.resourceId, {bindingDeadline: new Date('2020-01-01T00:00:00Z')});
        const held = pauseAfterQuery(query => query === 'COMMIT');
        const variants: string[] = [];
        const applying = applyPermissionActivityRecommendations(f.resource.resourceId, input, evidence, result => { variants.push(result.generationOutcome); });
        try {
            await requireQueryAttempt(held.reached, applying);
            expect(variants.sort()).toEqual(['complete', 'failed', 'not-required']);
            expect(await AppDataSource.getRepository(ActivityAssignment).countBy({entity: {id: f.resource.resourceId}})).toBe(2);
            expect((await AppDataSource.getRepository(ActivityAssignmentRecommendation).findOneByOrFail({entity: {id: f.resource.resourceId}})).status).toBe('APPLIED');
            f.request.session.frontendContext = randomUUID();
            await persistSession(f.request.session);
            held.release();
            const result = await applying;
            expect(result).toEqual({changed: true, generationOutcome: 'failed'});
            expect(result).not.toHaveProperty('applied');
            expect(result).not.toHaveProperty('skipped');
            expect(await AppDataSource.getRepository(ActivityAssignment).countBy({entity: {id: f.resource.resourceId}})).toBe(2);
        } finally {
            held.release(); held.stop();
            await applying.catch(() => undefined);
        }
    }));

    it('rejects a newly retained historical Profile reference after discovery without late locks or partial replacement', withIntegrationDatabaseFixture(async () => {
        const f = await recommendationFixture();
        const evidence = captureApiSessionAdmission(f.request);
        await grant(f.resource, f.editor, [read, coordinate]);
        const input = {recommendations: [{itemId: f.slots[1].id, profileId: f.local.id, operation: 'ASSIGN' as const, manual: true}]};
        const held = pauseAfterQuery(query => query.includes('FROM `activity_assignment_recommendations` `recommendation`') && query.includes(' AS `profileId`'));
        const saving = savePermissionActivityRecommendationReview(f.resource.resourceId, input, evidence);
        let historical: ActivityAssignmentRecommendation | undefined;
        try {
            await requireQueryAttempt(held.reached, saving);
            historical = await AppDataSource.getRepository(ActivityAssignmentRecommendation).save({id: randomUUID(),
                entity: {id: f.resource.resourceId}, item: {id: f.slots[1].id}, profile: {id: f.outside.id}, status: 'APPLIED'});
            held.release();
            await expect(saving).rejects.toBeInstanceOf(ProfileReferenceScopeError);
            expect(await AppDataSource.getRepository(ActivityAssignmentRecommendation).countBy({entity: {id: f.resource.resourceId}})).toBe(1);
            expect(await AppDataSource.getRepository(ActivityAssignmentRecommendation).existsBy({id: historical.id})).toBe(true);
            expect(await AppDataSource.getRepository(ActivityAssignment).existsBy({id: f.assignment.id})).toBe(true);
        } finally {
            held.release(); held.stop();
            await saving.catch(() => undefined);
        }
    }));
});
