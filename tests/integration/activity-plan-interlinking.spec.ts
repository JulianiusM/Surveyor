/**
 * Exercises Activity commitments shared by sibling plans linked to the same actual Event.
 * Real native plan creation, attendance, assignments and recommendation rows supply overlap previews,
 * confirmation digests, required/free priority, saved provenance, private detail selection and worker freshness.
 * Cases retain actual Event/plan lock serialization, including simultaneous signups and a generated request
 * started during a held sibling transaction. Each fixture creates fresh related roots under distinct saved owner and
 * participant identities; tracked callbacks drain before closing the datasource. Direct feature calls do not establish browser or HTTP admission.
 */

import type {TestVoidCallback} from '../../src/types/tests/TestTypes';
import type {ActivityRecommendationReviewContract} from '../../src/types/shared/ApiSchemas';
import {quickAddSlot, addActivityRole, assignActivityAssignmentRole} from '../../src/backend/modules/activity/participation/slots';
import {previewPermissionActivitySelfAssignment} from '../../src/backend/modules/activity/management/selfAssignment';
import {previewPermissionActivityRecommendations} from '../../src/backend/modules/activity/management/recommendations';
import {
    applyRecommendations, getRecommendationWarningPreview,
} from '../../src/backend/modules/activity/recommendations/recommendations';
import {
    buildPlanRecommendationContext, saveGeneratedRecommendations,
} from '../../src/backend/modules/activity/allocation/autoAssignment';

import {afterAll, afterEach, beforeAll, describe, expect, it} from 'vitest';
import {randomUUID} from 'node:crypto';
import * as activityController from '../../src/backend/controller/activityController';
import {readPreparedPermissionAssociation, reviewPreparedPermissionAssociation,
    savePreparedPermissionAssociation} from '../../src/backend/controller/entity/access';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {generateFairRecommendations} from '../../src/backend/modules/activity/allocation/fairAssignment';
import {fingerprintRecommendationContext} from '../../src/backend/modules/activity/recommendations/recommendationFingerprint';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import * as activityService from '../../src/backend/modules/database/services/activity/ActivityService';
import * as recommendationService from '../../src/backend/modules/database/services/activity/ActivityRecommendationService';
import {createActivitySlotEntity} from '../factories/integrationEntityFactory';
import {createStayRequirementSchedule} from '../factories/activityRequirementFactory';
import {
    createIntegrationEvent, grantIntegrationActivitySignup, persistIntegrationPermissionSession, persistIntegrationProfile, registerEventAttendance,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let participant: Profile;
beforeAll(

    /**
     * Drain earlier registered database work before invoking this file's named owned setup through the tracker.
     * Await the complete schema/account preparation before any Activity case starts; setup failures remain
     * hook failures. The wrapper creates no per-case plan, expected authorization result or fake transaction.
     */
    async function prepareDatabase() {
        await drainIntegrationDatabaseFixtures();

        // Register and await guarded schema/account setup only after earlier registered work has drained.
        await withIntegrationDatabaseFixture(

            /**
             * Initialize the guarded disposable schema and persist separate owner and participant account Profiles.
             * Return only after both identities are actually saved under the outer tracked setup callback.
             * No Event, plan, attendance, collision graph or expected recommendation is supplied by this common preparation.
             */
            async function prepareOwnedFixture() {

                // Prepare the guarded schema before saving distinct owner and participant accounts for fresh per-case relationships.
                await initializeIntegrationDatabase();

                // Save separate real owner and attendee accounts before later cases allocate independent Event/plan relationships.
                owner = await persistIntegrationProfile();
                participant = await persistIntegrationProfile();

            })();
    });
afterEach(drainIntegrationDatabaseFixtures);
afterAll(

    /**
     * Drain all registered case/fixture work before closing this file's actual integration datasource.
     * Each case retains responsibility for its own held transaction barriers and temporary state restoration.
     * This hook does not cancel outstanding SQL or convert a feature/assertion failure into a successful outcome.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();
        await closeIntegrationDatabase();
    });

/**
 * Create one actual Event and register the saved participant for its three-day range.
 * Create two independent same-time Activity plans through native preprocessing and creation under that Event,
 * then return each persisted plan ID and loaded slot with the Event ID. Every invocation has fresh roots;
 * the helper supplies no collision result, assignment or generated recommendation.
 */
async function createLinkedFixture() {

    // Persist an actual Event and participant attendance before creating either same-time sibling plan.
    const eventId = await createIntegrationEvent(owner.id, 'Interlinked activity event');
    await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});

    /**
     * Create one titled Event-linked Activity plan with a fresh real slot at the shared collision time.
     * Serialize the slot form through native preprocessing, persist using the actual creator and reload its saved slot.
     * Return the actual plan/slot pair; validation or persistence failures propagate without providing a substitute plan.
     */
    async function createPlan(title: string) {

        // Build one fresh slot form and pass the complete Event-linked plan input through the native validator before real creation.
        const slot = createActivitySlotEntity({id: randomUUID(), day: '2027-06-02', startTime: '09:00', endTime: '10:00'});
        const input = activityController.preprocessCreate({
            title, description: 'Interlinked participant commitments', startDate: '2027-06-01', endDate: '2027-06-03', event_id: eventId,
            slots: JSON.stringify({'2027-06-02': [slot]}),
        });

        // Persist through the native creator, then reload the actual slot identity used by later relationship and collision operations.
        const planId = await activityController.createEntity(owner.id, input);
        return {id: planId, slot: (await activityService.getActivitySlotsFlat(planId))[0]};
    }

    // Create both independent roots sequentially and return their reloaded saved slots as the collision witnesses.
    return {eventId, first: await createPlan('Required duties'), second: await createPlan('Optional activity')};
}

/** Give the saved participant own signup authority on the selected plan and capture its actual Session. */
async function prepareOwnWarnings(planId: string) {
    await grantIntegrationActivitySignup(planId, participant);
    return captureApiSessionAdmission(await persistIntegrationPermissionSession(participant));
}

/**
 * Assign the saved participant to the supplied actual slot using the native default-role operation.
 * Forward an optional overlap-confirmation digest unchanged so the still-locked production owner decides freshness.
 * Await real persistence; capacity, eligibility and collision refusals propagate without retries or cleanup that removes sibling assignments.
 */
async function assign(slotId: string, overlapConfirmation?: string): Promise<void> {
    await assignActivityAssignmentRole(slotId, participant.id, 'default', overlapConfirmation);
}

/**
 * Persist Required mode and a complete three-day one-shift stay schedule for the supplied actual plan.
 * Keep role requirements and personal overrides explicitly empty through the existing controller owner.
 * This fixture setting changes local requirements only; it creates no assignment or authority over a sibling plan.
 */
async function requireOneShift(planId: string): Promise<void> {
    await activityController.updateRequirements(planId, {
        assignmentMode: 'REQUIRED', stayRequirements: createStayRequirementSchedule(3, 1),
        roleRequirements: [], overrides: [],
    });
}

/**
 * Build one approved manual ASSIGN proposal for the supplied slot and this fixture's saved participant.
 * The returned row carries organizer draft intent without a saved row ID or actual assignment.
 * Review/application still reconcile persisted provenance, eligibility and collision confirmation before writes.
 */
function approvedManual(slotId: string): ActivityRecommendationReviewContract['recommendations'][number] {
    return {itemId: slotId, profileId: participant.id, status: 'APPROVED', operation: 'ASSIGN', manual: true};
}

describe('activity plan interlinking',

    /**
     * Register actual same-Event sibling-plan collision and recommendation scenarios for one prepared participant.
     * Every case creates fresh related roots and changes real saved assignments, proposal states or plan metadata.
     * Preview privacy, confirmation freshness and required/free behavior remain separate assertions, while
     * held transactions and simultaneous writers exercise the existing Event/plan lock owners without replacing them.
     */
    () => {

        /**
         * Persist the participant's assignment in one sibling and request the other slot's native warning preview.
         * Require a confirmable overlap digest, reject unacknowledged signup and then accept that same current digest.
         * Both actual assignments must remain; the existing-placement repeat is accepted without a fresh acknowledgement.
         */
        it('warns for participant signups and requires confirmation without removing either assignment', withIntegrationDatabaseFixture(async () => {
            const {first, second} = await createLinkedFixture();
            const evidence = await prepareOwnWarnings(first.id);
            await assign(second.slot.id);

            // Inspect the actual participant preview before requiring a current confirmation digest for the new conflicting placement.
            const preview = await previewPermissionActivitySelfAssignment(first.id, first.slot.id, evidence);
            expect(preview.warnings).toContainEqual(expect.objectContaining({type: 'overlap', confirmable: true}));
            expect(preview.overlapConfirmation).toMatch(/^[a-f0-9]{64}$/);
            await expect(assign(first.slot.id)).rejects.toMatchObject({status: 409});
            expect(await activityService.getActivitySlotAssignments(first.id, participant.id)).toEqual([]);

            // Submit the server-produced current digest and independently reread both saved assignments before the existing-placement idempotence check.
            await assign(first.slot.id, preview.overlapConfirmation);
            expect(await activityService.getActivitySlotAssignments(first.id, participant.id)).toEqual([first.slot.id]);
            expect(await activityService.getActivitySlotAssignments(second.id, participant.id)).toEqual([second.slot.id]);

            // Existing assignment/role additions remain idempotent and need no fresh placement acknowledgement.
            await assign(first.slot.id);
        }));

        /**
         * Persist a conflicting sibling assignment and a new real Coordinator role on the target slot.
         * Require that named-role signup to reject without confirmation, then reuse the actual warning digest to admit it.
         * Inspect the participant's saved role IDs rather than treating the preview alone as a committed role assignment.
         */
        it('confirms a newly taken named role through the same collision checks', withIntegrationDatabaseFixture(async () => {
            const {first, second} = await createLinkedFixture();
            const evidence = await prepareOwnWarnings(first.id);
            await assign(second.slot.id);
            const plan = (await activityService.getActivityPlanById(first.id))!;

            // Persist the actual named role on the target slot, then challenge the same conflict gate before accepting its current warning digest.
            const [role] = await addActivityRole(plan, {name: 'Coordinator'});
            await activityService.addActivitySlotRoles(first.slot.id, [role.id]);
            await expect(assignActivityAssignmentRole(first.slot.id, participant.id, 'Coordinator'))
                .rejects.toMatchObject({status: 409});
            const preview = await previewPermissionActivitySelfAssignment(first.id, first.slot.id, evidence);
            await assignActivityAssignmentRole(first.slot.id, participant.id, 'Coordinator', preview.overlapConfirmation);
            expect((await activityService.getParticipantRolesForPlan(first.id))[0].roleIds).toContain(role.id);
        }));

        /**
         * Persist each proposal status on the sibling and compare actual overlap warnings against its expected commitment meaning.
         * An unassigned UNASSIGN proposal supplies no conflict; a saved occupied source remains visible until removal commits.
         * Then add a real destination and pending reassignment, align the target time and require its reserved destination details
         * without moving the actual source assignment. Finally clear the sibling's stored recommendations.
         */
        it('retains every proposal status, occupied removal source and reserved reassignment target on one graph', withIntegrationDatabaseFixture(async () => {
            const {first, second} = await createLinkedFixture();
            const evidence = await prepareOwnWarnings(first.id);
            try {

                // Change only the stored proposal status in turn and compare overlap presence with independently stated active-proposal expectations.
                for (const status of ['PENDING', 'APPROVED', 'REJECTED', 'APPLIED'] as const) {
                    await recommendationService.replaceRecommendations(second.id, [{itemId: second.slot.id, profileId: participant.id, status}]);
                    const preview = await previewPermissionActivitySelfAssignment(first.id, first.slot.id, evidence);
                    expect(preview.warnings.some((warning) => warning.type === 'overlap')).toBe(status === 'PENDING' || status === 'APPROVED');
                }

                // Separate an unoccupied removal proposal from a real saved assignment whose source stays occupied until removal commits.
                await recommendationService.replaceRecommendations(second.id, [{
                    itemId: second.slot.id, profileId: participant.id, status: 'PENDING', operation: 'UNASSIGN', manual: true,
                }]);
                expect((await previewPermissionActivitySelfAssignment(first.id, first.slot.id, evidence)).overlapConfirmation).toBeUndefined();

                {

                    // Establish an actual occupied source before checking pending removal and reserved reassignment-destination commitments.
                    await assign(second.slot.id);
                    await recommendationService.replaceRecommendations(second.id, [{
                        itemId: second.slot.id, profileId: participant.id, status: 'APPROVED', operation: 'UNASSIGN', manual: true,
                    }]);
                    expect((await previewPermissionActivitySelfAssignment(first.id, first.slot.id, evidence)).overlapConfirmation).toBeDefined();
                    const plan = (await activityService.getActivityPlanById(second.id))!;

                    // Persist a later actual destination and reserve it with pending reassignment while retaining the occupied source in the shared graph.
                    await quickAddSlot(plan, {
                        date: '2027-06-02', title: 'Proposed destination', startTime: '11:00', endTime: '12:00',
                    }, {profile: owner} as never);
                    const target = (await activityService.getActivitySlotsFlat(second.id)).find((slot) => slot.title === 'Proposed destination')!;
                    await recommendationService.replaceRecommendations(second.id, [{
                        itemId: target.id, profileId: participant.id, sourceItemId: second.slot.id,
                        status: 'PENDING', operation: 'REASSIGN', manual: true,
                    }]);
                    await activityService.updateActivitySlot(first.slot.id, {startTime: '11:00', endTime: '12:00'});
                    const editor = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
                    const preview = await previewPermissionActivityRecommendations(first.id, {
                        recommendations: [approvedManual(first.slot.id)],
                    }, editor);
                    expect(preview.warnings[0].warnings).toContainEqual(expect.objectContaining({
                        type: 'overlap', overlapDetails: [expect.objectContaining({id: target.id, operation: 'REASSIGN'})],
                    }));
                    expect(await activityService.getActivitySlotAssignments(second.id, participant.id)).toEqual([second.slot.id]);
                }
            } finally {
                await recommendationService.replaceRecommendations(second.id, []);
            }
        }));

        /**
         * Make the sibling Required and persist its real assignment before preparing a manual target recommendation.
         * Require a confirmable nonpriority overlap with owner-visible details, reject application without acknowledgement
         * and preserve the empty target history. Accepted current confirmation saves manual APPLIED history while the sibling assignment survives.
         */
        it('keeps manual recommendation overlaps confirmable in Required plans and preserves provenance/history', withIntegrationDatabaseFixture(async () => {
            const {first, second} = await createLinkedFixture();
            await requireOneShift(second.id);
            await assign(second.slot.id);
            const body = {recommendations: [approvedManual(first.slot.id)]};
            const editor = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
            const preview = await previewPermissionActivityRecommendations(first.id, body, editor);
            expect(preview.warnings[0].warnings).toContainEqual(expect.objectContaining({
                type: 'overlap', confirmable: true, requiredPriority: false,
                overlapDetails: expect.arrayContaining([expect.objectContaining({planId: second.id, title: second.slot.title})]),
            }));
            await expect(applyRecommendations(first.id, body)).rejects.toMatchObject({status: 409});
            expect(await recommendationService.getRecommendations(first.id)).toEqual([]);

            // Apply only after the real confirmation refusal, then inspect manual APPLIED provenance and preserved sibling slot commitment.
            const applied = await applyRecommendations(first.id, {...body, overlapConfirmation: preview.overlapConfirmation});
            expect(applied).toMatchObject({applied: 1, skipped: 0});
            expect(await recommendationService.getRecommendations(first.id)).toEqual([expect.objectContaining({manual: true, status: 'APPLIED'})]);
            expect(await activityService.getActivitySlotAssignments(second.id, participant.id)).toEqual([second.slot.id]);
        }));

        /**
         * Make only the target Required while a real assignment occupies the Free sibling.
         * Require local assignment counts to stay empty and the sibling commitment to appear separately in the worker context.
         * Generate/save actual work, require its priority overlap acknowledgement and reject omission before accepting it;
         * the real sibling assignment remains after the target recommendation applies.
         */
        it('generates Required-over-Free fallback with a mandatory confirmable warning and local counts only', withIntegrationDatabaseFixture(async () => {
            const {first, second} = await createLinkedFixture();
            await requireOneShift(first.id);
            await assign(second.slot.id);

            // Capture real algorithm input with local assignments separated from sibling commitments before pure generation and guarded persistence.
            const context = await buildPlanRecommendationContext(first.id);
            expect(context.existingAssignments).toEqual({});
            expect(context.linkedPlans?.commitments['profile:' + participant.id]).toHaveLength(1);
            const generated = generateFairRecommendations(context);
            expect(generated).toHaveLength(1);
            await saveGeneratedRecommendations(first.id, generated);

            // Use the actual saved generated-row ID for review, requiring priority collision acknowledgement without rewriting its provenance.
            const saved = (await recommendationService.getRecommendations(first.id))[0];
            const body = {recommendations: [{...generated[0], id: saved.id, status: 'APPROVED' as const}]};
            const preview = await getRecommendationWarningPreview(first.id, body);
            expect(preview.warnings[0].warnings).toContainEqual(expect.objectContaining({type: 'overlap', requiredPriority: true, confirmable: true}));
            await expect(applyRecommendations(first.id, body)).rejects.toMatchObject({status: 409});
            const applied = await applyRecommendations(first.id, {...body, overlapConfirmation: preview.overlapConfirmation});
            expect(applied).toMatchObject({applied: 1, skipped: 0});
            expect(await activityService.getActivitySlotAssignments(second.id, participant.id)).toEqual([second.slot.id]);
        }));

        /**
         * Make both linked plans Required and persist the sibling conflict so fresh fair generation returns no candidate.
         * Save an earlier generated proposal and submit a manual claim against that saved ID.
         * Preview must retain the stored generated provenance and unconfirmable conflict; application skips the assignment
         * while saving approved review state without rewriting manual=false.
         */
        it('blocks generated Required-over-Required work even if a client claims manual provenance', withIntegrationDatabaseFixture(async () => {
            const {first, second} = await createLinkedFixture();
            await requireOneShift(first.id);
            await requireOneShift(second.id);
            await assign(second.slot.id);
            expect(generateFairRecommendations(await buildPlanRecommendationContext(first.id))).toEqual([]);

            // A previously computed proposal may encounter a sibling conflict only at review time.
            await recommendationService.replaceRecommendations(first.id, [{
                itemId: first.slot.id, profileId: participant.id, status: 'PENDING', manual: false,
            }]);
            const [saved] = await recommendationService.getRecommendations(first.id);

            // Submit the manual claim against an existing generated ID so production reconciliation must retain its real saved origin.
            const body = {recommendations: [{id: saved.id, ...approvedManual(first.slot.id)}]};
            const preview = await getRecommendationWarningPreview(first.id, body);
            expect(preview.overlapConfirmation).toBeUndefined();
            expect(preview.warnings[0].warnings).toContainEqual(expect.objectContaining({type: 'overlap', confirmable: false}));
            expect(await applyRecommendations(first.id, body)).toMatchObject({applied: 0, skipped: 1});
            expect((await recommendationService.getRecommendations(first.id))[0]).toMatchObject({manual: false, status: 'APPROVED'});
        }));

        /**
         * Capture a genuine overlap digest, then change the target slot's saved end time.
         * Application with the old digest must refuse before review history or target assignment appears.
         * A fresh preview must produce different comparison evidence and permit application with that current digest.
         */
        it('rejects stale overlap confirmation before any review, assignment or history write', withIntegrationDatabaseFixture(async () => {
            const {first, second} = await createLinkedFixture();
            await assign(second.slot.id);
            const body = {recommendations: [approvedManual(first.slot.id)]};
            const preview = await getRecommendationWarningPreview(first.id, body);

            // Change an actual digest input after preview; stale confirmation must refuse before review, history or assignment persistence.
            await activityService.updateActivitySlot(first.slot.id, {endTime: '10:30'});
            await expect(applyRecommendations(first.id, {...body, overlapConfirmation: preview.overlapConfirmation}))
                .rejects.toMatchObject({status: 409});
            expect(await recommendationService.getRecommendations(first.id)).toEqual([]);
            expect(await activityService.getActivitySlotAssignments(first.id, participant.id)).toEqual([]);

            // Obtain new server evidence from the changed predecessor and use only that fresh digest for the admitted application.
            const fresh = await getRecommendationWarningPreview(first.id, body);
            expect(fresh.overlapConfirmation).not.toBe(preview.overlapConfirmation);
            await applyRecommendations(first.id, {...body, overlapConfirmation: fresh.overlapConfirmation});
        }));

        /**
         * Persist a sibling assignment and archive its real plan without removing the commitment.
         * Compare generic domain output, a coordinator without sibling permission and the owner. Limited readers
         * receive the same confirmable evidence without sibling IDs, and the owner sees permitted plan details.
         * The digest stays identical across presentation redaction because it covers the same underlying conflict.
         */
        it('includes archived siblings while disclosing foreign details only through their permissions', withIntegrationDatabaseFixture(async () => {
            const {eventId, first, second} = await createLinkedFixture();
            await assign(second.slot.id);
            await AppDataSource.getRepository(ActivityPlan).update(second.id, {archivedAt: new Date()});
            const body = {recommendations: [approvedManual(first.slot.id)]};

            const generic = await getRecommendationWarningPreview(first.id, body);
            const viewer = await persistIntegrationProfile();
            const viewerEvidence = captureApiSessionAdmission(await persistIntegrationPermissionSession(viewer));
            await expect(previewPermissionActivityRecommendations(first.id, body, viewerEvidence)).rejects.toMatchObject({status: 403});

            // The limited coordinator may inspect the selected plan and its registered participant. The sibling remains private.
            const plan = {resourceType: 'activity', resourceId: first.id} as const;
            const event = {resourceType: 'event', resourceId: eventId} as const;
            const subject = {kind: 'personal', profileId: viewer.id} as const;
            await withLockedPermissionWrite(plan, [viewer.id], manager => writePermissionDecisions(manager, plan, subject, [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {capability: 'participants.read', responsibility: 'use', value: 'allow'},
                {capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'},
            ]));
            await withLockedPermissionWrite(event, [viewer.id], manager => writePermissionDecisions(manager, event, subject, [
                {capability: 'participants.read', responsibility: 'use', value: 'allow'},
            ]));
            const limited = await previewPermissionActivityRecommendations(first.id, body, viewerEvidence);
            const ownerEvidence = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
            const specific = await previewPermissionActivityRecommendations(first.id, body, ownerEvidence);
            const warning = generic.warnings[0].warnings.find((entry) => entry.type === 'overlap')!;
            expect(warning).toMatchObject({confirmable: true, conflicts: [], overlapDetails: []});
            expect(limited.warnings[0].warnings).toContainEqual(expect.objectContaining({type: 'overlap', confirmable: true, conflicts: [], overlapDetails: []}));
            for (const result of [generic, limited]) {
                expect(JSON.stringify(result)).not.toContain(second.id);
                expect(JSON.stringify(result)).not.toContain(second.slot.id);
            }
            expect(specific.warnings[0].warnings).toContainEqual(expect.objectContaining({
                overlapDetails: expect.arrayContaining([expect.objectContaining({planId: second.id, planTitle: 'Optional activity'})]),
            }));
            expect(limited.overlapConfirmation).toBe(specific.overlapConfirmation);
            expect(generic.overlapConfirmation).toBe(specific.overlapConfirmation);
        }));

        /**
         * Persist the sibling conflict and establish the target's actual overlap digest before relinking.
         * Preview and confirm the shared connection command against the actual parent and a stored Session.
         * A failed receipt leaves the warning graph intact. A successful move removes the conflict and preserves the assignment.
         */
        it('updates the interlinking scope immediately when a plan moves to another event', withIntegrationDatabaseFixture(async () => {
            const {eventId, first, second} = await createLinkedFixture();
            const ownEvidence = await prepareOwnWarnings(first.id);
            await assign(second.slot.id);
            const originalWarning = await previewPermissionActivitySelfAssignment(first.id, first.slot.id, ownEvidence);
            expect(originalWarning.overlapConfirmation).toBeDefined();

            // The shared browser command reads the current connection before reviewing the selected destination.
            const destination = await createIntegrationEvent(owner.id, 'Other activity event');
            const resource = {resourceType: 'activity', resourceId: second.id} as const;
            const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
            const baseline = await readPreparedPermissionAssociation(resource, admission);
            expect(baseline.connection).toMatchObject({resource, event: {id: eventId}});
            const draft = {eventId: destination, expectedEventId: baseline.connection.event?.id ?? null, editToken: baseline.editToken};
            const {reviewToken, prospectiveGroupIds} = await reviewPreparedPermissionAssociation(resource, admission, draft);
            const acknowledgement = {reviewToken, prospectiveGroupIds};
            expect((await activityService.getActivityPlanById(second.id))?.eventId).toBe(eventId);

            // A rejected receipt must roll back the real move under the same locks, leaving the exact original warning.
            await expect(savePreparedPermissionAssociation(resource, admission, draft, acknowledgement, undefined, () => {
                throw new Error('Controlled Activity connection receipt failure');
            })).rejects.toThrow('Controlled Activity connection receipt failure');
            expect((await activityService.getActivityPlanById(second.id))?.eventId).toBe(eventId);
            expect(await previewPermissionActivitySelfAssignment(first.id, first.slot.id, ownEvidence)).toEqual(originalWarning);

            // Confirm unchanged evidence and inspect both the old collision scope and the moved plan's saved assignment.
            await expect(savePreparedPermissionAssociation(resource, admission, draft, acknowledgement))
                .resolves.toEqual({changed: true, eventId: destination});
            expect((await activityService.getActivityPlanById(second.id))?.eventId).toBe(destination);
            expect((await previewPermissionActivitySelfAssignment(first.id, first.slot.id, ownEvidence)).overlapConfirmation).toBeUndefined();
            expect(await activityService.getActivitySlotAssignments(second.id, participant.id)).toEqual([second.slot.id]);
        }));

        /**
         * Start two genuine native signups for conflicting sibling slots and observe both settled outcomes.
         * Exactly one succeeds and the other rejects with conflict; independently read both plans afterward.
         * Their total actual assignment count must be one, preserving the shared Event lock's cross-plan serialization.
         */
        it('serializes simultaneous signups to different plans so the second writer observes the first', withIntegrationDatabaseFixture(async () => {
            const {first, second} = await createLinkedFixture();

            // Run both genuine signups concurrently and retain both settled outcomes before independently counting actual saved assignments across the plans.
            const attempts = await Promise.allSettled([assign(first.slot.id), assign(second.slot.id)]);
            expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
            const rejected = attempts.find((attempt) => attempt.status === 'rejected') as PromiseRejectedResult;
            expect(rejected.reason).toMatchObject({status: 409});
            const firstAssignments = await activityService.getActivitySlotAssignments(first.id, participant.id);
            const secondAssignments = await activityService.getActivitySlotAssignments(second.id, participant.id);
            expect(firstAssignments.length + secondAssignments.length).toBe(1);
        }));

        /**
         * Capture a real recommendation context/fingerprint, then hold the sibling's actual Event/plan context lock.
         * Start generated persistence with that fingerprint while the sibling transaction holds its context lock.
         * Release and require the stale result's context-changed refusal with no target recommendations saved;
         * finally release the real barrier and settle all started writer/assertion promises even on failure.
         */
        it('rejects worker output when sibling inputs change while it waits for the event lock', withIntegrationDatabaseFixture(async () => {
            const {first, second} = await createLinkedFixture();
            await requireOneShift(first.id);
            await assign(second.slot.id);
            const context = await buildPlanRecommendationContext(first.id);
            let announceLocked!: TestVoidCallback;
            let releaseWrite!: TestVoidCallback;
            const locked = new Promise<void>(

                /**
                 * Capture the supplied Promise resolver as announceLocked without resolving the milestone early.
                 * The later transaction callback invokes it only after its actual database lock query succeeds.
                 * This executor creates no lock, SQL, timeout or artificial transaction-completion result.
                 */
                function captureLocked(resolve) { announceLocked = resolve; });
            const release = new Promise<void>(

                /**
                 * Retain the supplied Promise resolver as releaseWrite for this case's owned transaction barrier.
                 * The transaction awaits the Promise until the schedule or finally invokes that resolver.
                 * This executor performs no database work, and resolving the barrier does not itself establish commit success.
                 */
                function captureRelease(resolve) { releaseWrite = resolve; });

            // Hold the real sibling context transaction while the generated result retains its original source fingerprint.
            const changing = activityService.withActivityTransaction(

                /**
                 * Acquire this sibling's actual Event/plan context lock before publishing the scheduling milestone.
                 * Wait for the case-owned release barrier, then persist the sibling slot's changed end time on the supplied manager.
                 * The existing transaction owns commit/rollback; the target worker must later compare its original fingerprint with these real changed inputs.
                 */
                async function changeSibling(manager) {
                    await activityService.lockActivityContext(manager, second.id);

                    // Publish actual Event/plan-lock acquisition before waiting on the case-owned release barrier.
                    announceLocked();
                    await release;

                    // Persist the actual sibling input change on this held manager after release, preserving transaction completion with its existing owner.
                    await manager.getRepository(ActivitySlot).update(second.slot.id, {endTime: '11:00'});
                });
            const pending: Promise<unknown>[] = [changing];
            try {

                // A failed lock acquisition must reject rather than leave the test
                // waiting for an announcement its transaction can no longer make.
                await Promise.race([locked, changing]);

                // Start guarded worker persistence while the Event lock is held, attach its rejection observation and retain both promises before releasing the sibling write.
                const stale = saveGeneratedRecommendations(first.id, generateFairRecommendations(context), {
                    eventId: context.plan.eventId ?? null, startDate: context.plan.startDate, endDate: context.plan.endDate,
                    inputFingerprint: fingerprintRecommendationContext(context),
                });
                const rejected = expect(stale).rejects.toMatchObject({status: 409, data: {reason: 'activity-context-changed'}});
                pending.push(stale, rejected);
                releaseWrite();
                await changing;
                await rejected;
                expect(await recommendationService.getRecommendations(first.id)).toEqual([]);
            } finally {

                // Release the actual transaction even if scheduling or assertions
                // fail, then await both writers before the datasource can retire.
                releaseWrite();
                await Promise.allSettled(pending);
            }
        }));
    });
