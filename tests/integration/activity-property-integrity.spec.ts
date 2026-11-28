/**
 * Exercises Activity property and relationship integrity through real controller transactions and persisted feature rows.
 * Cases protect explicit saved-ID override removal, atomic date/property validation, retained old-Event work,
 * current participant eligibility and stale generated-result refusal after relinking or date changes.
 * Actual held root locks isolate queued worker persistence without replacing the transaction owner.
 * Distinct saved owner/previous/current participant Profiles support real relationship witnesses; tracked
 * setup and cases drain before datasource closure. These calls create no HTTP Session or normalized permission activation.
 */

import type {TestVoidCallback} from '../../src/types/tests/TestTypes';
import {getRecommendations, applyRecommendations} from '../../src/backend/modules/activity/recommendations/recommendations';
import {
    buildPlanRecommendationContext, saveGeneratedRecommendations,
} from '../../src/backend/modules/activity/allocation/autoAssignment';

import {afterAll, beforeAll, describe, expect, it, afterEach} from 'vitest';
afterEach(drainIntegrationDatabaseFixtures);
import * as activityController from '../../src/backend/controller/activityController';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';

import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import * as activityService from '../../src/backend/modules/database/services/activity/ActivityService';
import * as lifecycleService from '../../src/backend/modules/database/services/EntityLifecycleService';
import * as recommendationService from '../../src/backend/modules/database/services/activity/ActivityRecommendationService';
import * as requirementService from '../../src/backend/modules/database/services/activity/ActivityRequirementService';
import {createStayRequirementSchedule} from '../factories/activityRequirementFactory';
import {
    assignActivitySlot, changeIntegrationPermissionAssociation, createActivityPlanWithSlot, createEventActivityPlan, createIntegrationEvent,
    persistIntegrationPermissionSession, persistIntegrationProfile, registerEventAttendance,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, initializeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let previousParticipant: Profile;
let currentParticipant: Profile;

beforeAll(

    /**
     * Drain earlier registered database work before invoking this file's named owned setup through the tracker.
     * Await the complete schema/account preparation before any Activity case starts; setup failures remain
     * hook failures. The wrapper creates no per-case plan, expected authorization result or fake transaction.
     */
    async function prepareDatabase() {
        await drainIntegrationDatabaseFixtures();

        // Register and await the complete schema/account setup after draining earlier fixture work.
        await withIntegrationDatabaseFixture(

            /**
             * Initialize the guarded disposable schema and persist separate owner, previous-participant and current-participant accounts.
             * The outer beforeAll callback registers this full asynchronous setup lifetime and retains its existing budget.
             * Later cases create their own Event memberships and Activity roots, so these saved identities do not
             * manufacture eligibility, override authority or recommendation output.
             */
            async function prepareOwnedFixture() {

                // Prepare the guarded schema before saving independent owner, former-participant and current-participant identities.
                await initializeIntegrationDatabase();

                // Save separate real accounts for ownership, retained old membership and current Event eligibility witnesses.
                owner = await persistIntegrationProfile();
                previousParticipant = await persistIntegrationProfile();
                currentParticipant = await persistIntegrationProfile();

            })();
    });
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

describe('activity property and relationship integrity',

    /**
     * Register real Activity property/settings and relationship scenarios over independently created roots.
     * Cases distinguish omitted versus explicitly removed overrides, saved commitments versus current eligibility,
     * atomic date patches and lock-time refusal of stale generated work while retaining manual/lifecycle state.
     * The definition creates no alternate persistence path; surrounding hooks own schema preparation and tracked teardown.
     */
    () => {

        /**
         * Persist two old-Event overrides and relink the plan. The current workspace hides the former targets.
         * The trusted requirements writer rejects invalid removal identities, retains omitted rows and removes
         * only the requested saved override.
         */
        it('hides former-Event overrides from current Rules and retains exact native removal', withIntegrationDatabaseFixture(async () => {

            // Persist old/destination roots and two genuine old-Event memberships before saving overrides that the relink must retain.
            const oldEventId = await createIntegrationEvent(owner.id, 'Override original event');
            const newEventId = await createIntegrationEvent(owner.id, 'Override destination event');
            await registerEventAttendance(oldEventId, previousParticipant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            await registerEventAttendance(oldEventId, currentParticipant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            const planId = await createEventActivityPlan(owner.id, oldEventId);
            await activityController.updateRequirements(planId, {assignmentMode: 'FREE', overrides: [
                    {profileId: previousParticipant.id, requiredShifts: 2}, {profileId: currentParticipant.id, requiredShifts: 1},
                ]});
            const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
            await changeIntegrationPermissionAssociation({resourceType: 'activity', resourceId: planId}, newEventId, oldEventId, admission);

            // The current workspace hides both former Event overrides while their saved records remain intact.
            const current = await activityController.readPermissionActivityRequirementWorkspace(planId, admission, 1, 'stays');
            expect(current.overrides).toEqual([]);
            const {id: _id, startDate: _startDate, endDate: _endDate, ...settings} = current.plan;
            const input = {...settings, roleRequirements: current.roleRequirements, stayRequirements: current.stayRequirements, overrides: []};
            const before = (await requirementService.getRequirementConfiguration(planId))!.overrides;
            const removed = before.find(row => row.profileId === previousParticipant.id)!;
            const retained = before.find(row => row.profileId === currentParticipant.id)!;
            expect(removed.id).toBeDefined();
            expect(retained.id).toBeDefined();
            const removedId = String(removed.id);
            const prepare = () => { throw new Error('An out-of-scope removal must not prepare a receipt'); };
            await expect(activityController.savePermissionActivityRequirementWorkspace(planId, {...input, removedOverrideIds: [removedId]}, admission, prepare))
                .rejects.toMatchObject({status: 403});
            expect((await requirementService.getRequirementConfiguration(planId))!.overrides).toEqual(before);

            // Invalid, duplicated or contradictory identities fail before the same
            // trusted transaction writes either settings or override rows.
            await expect(activityController.updateRequirements(planId, input, ['999999999']))
                .rejects.toMatchObject({status: 400});
            await expect(activityController.updateRequirements(planId, input, [removedId, removedId]))
                .rejects.toMatchObject({status: 400});
            const removedInput = {id: removedId, profileId: removed.profileId, roleId: removed.roleId ?? null, requiredShifts: removed.requiredShifts};
            await expect(activityController.updateRequirements(planId, {...input, overrides: [removedInput]}, [removedId]))
                .rejects.toMatchObject({status: 400});
            expect((await requirementService.getRequirementConfiguration(planId))!.overrides).toEqual(before);

            // The trusted writer retains omitted rows and removes only the exact requested saved identity.
            await activityController.updateRequirements(planId, input);
            const after = (await requirementService.getRequirementConfiguration(planId))!.overrides;
            // Native replacement recreates tracking timestamps while retaining the omitted rows' identities and values.
            expect(after.map(({track, ...row}) => row)).toEqual(before.map(({track, ...row}) => row));
            await activityController.updateRequirements(planId, input, [removedId]);
            expect((await requirementService.getRequirementConfiguration(planId))!.overrides).toEqual([
                expect.objectContaining({id: retained.id, profileId: currentParticipant.id, requiredShifts: 1}),
            ]);
        }));

        /**
         * Persist a real slot assignment, then submit a title/date patch whose range excludes that committed slot.
         * Require atomic refusal with the original title/dates retained, and separately reject an impossible calendar date.
         * An admitted expansion normalizes empty description to null while preserving the actual slot day and assignment.
         */
        it('saves a property patch atomically and refuses dates excluding committed slots', withIntegrationDatabaseFixture(async () => {
            const planId = await createActivityPlanWithSlot(owner.id);
            const plan = (await activityService.getActivityPlanById(planId))!;
            const [slot] = await activityService.getActivitySlotsFlat(planId);
            await assignActivitySlot(slot.id, previousParticipant.id);

            // Challenge atomic range validation with a real committed slot, then reread unchanged fields before the independently invalid calendar input.
            await expect(activityController.updateProperties(plan, {
                title: 'Should not persist', startDate: '2027-06-02',
            })).rejects.toMatchObject({status: 409});
            expect(await activityService.getActivityPlanById(planId)).toMatchObject({title: plan.title, startDate: plan.startDate});
            await expect(activityController.updateProperties(plan, {title: 'Also rejected', endDate: '2027-02-30'}))
                .rejects.toMatchObject({status: 400});

            // Admit a valid sparse expansion and inspect normalized description, unchanged slot day and the actual existing assignment.
            await activityController.updateProperties(plan, {title: 'Expanded plan', description: '', endDate: '2027-06-04'});
            expect(await activityService.getActivityPlanById(planId)).toMatchObject({
                title: 'Expanded plan', description: null, startDate: plan.startDate, endDate: '2027-06-04',
            });
            expect(await activityService.getActivitySlotsFlat(planId)).toEqual([expect.objectContaining({id: slot.id, day: slot.day})]);
            expect(await activityService.getActivitySlotAssignments(planId, previousParticipant.id)).toEqual([slot.id]);
        }));

        /**
         * Persist distinct old/new Event participants, an old assignee, saved override and mixed generated/manual/review-history rows.
         * Relink the actual plan and require commitments, retained overrides and manual/approved/applied/rejected history to survive
         * while ordinary generated pending work disappears. Omitted old targets are retained, but editing or reintroducing an
         * ineligible target rejects. Current Event membership selects new work until explicit external-assignee policy admits the old assignee.
         */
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

            // Retain the saved override identity and prepare mixed generated/manual/review-history rows before changing their real Event relationship.
            const savedOverrides = (await requirementService.getRequirementConfiguration(planId))!.overrides;
            await recommendationService.replaceRecommendations(planId, [
                {itemId: morning.id, profileId: currentParticipant.id, status: 'PENDING'},
                {itemId: evening.id, profileId: previousParticipant.id, status: 'PENDING', manual: true},
                {itemId: evening.id, profileId: currentParticipant.id, status: 'APPROVED'},
                {itemId: morning.id, profileId: previousParticipant.id, status: 'APPLIED', hidden: true},
                {itemId: evening.id, profileId: owner.id, status: 'REJECTED', hidden: true},
            ]);

            // Relink through the actual owner command, then inspect surviving commitment and four retained recommendation-history categories.
            const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
            await changeIntegrationPermissionAssociation({resourceType: 'activity', resourceId: planId}, newEventId, oldEventId, admission);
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

            // Compare retained old assignments and warnings with the current Event-only review/worker eligibility; retained overrides cannot supply new participants.
            const review = await getRecommendations(planId);
            expect((await activityController.getRequirements(planId)).participants).toContainEqual(expect.objectContaining({
                participantKey: `profile:${previousParticipant.id}`, name: previousParticipant.name, assignedShifts: 1,
            }));
            expect(review.participantOptions.map(

                /**
                 * Select each actual recommendation-review option's Profile ID for the independent eligible-roster assertion.
                 * The input comes from the real review owner after relinking; returning only its ID discards display fields.
                 * This projection neither adds a participant nor derives expected eligibility from the implementation.
                 */
                function profileId(participant) { return participant.profileId; }))
                .toEqual([currentParticipant.id]);
            expect(review.warnings).toContainEqual(expect.objectContaining({
                recommendation: expect.objectContaining({profileId: previousParticipant.id}),
                warnings: expect.arrayContaining([{type: 'ineligible_participant'}]),
            }));
            await expect(applyRecommendations(planId, {recommendations: [{
                    itemId: evening.id, profileId: previousParticipant.id, status: 'APPROVED', manual: true,
                }]})).rejects.toMatchObject({status: 400});
            expect((await buildPlanRecommendationContext(planId)).participants.map(

                /**
                 * Select each participant ID from the real post-relink worker context for its current-Event eligibility assertion.
                 * The input retains production registration and external-assignee selection before this simple projection.
                 * Returning the existing ID does not grant eligibility or let the retained override create a participant.
                 */
                function profileId(participant) { return participant.profileId; }))
                .toEqual([currentParticipant.id]);

            // The preserved assignee becomes eligible through the existing external policy, not through its override.
            await activityController.updateRequirements(planId, {...settings, overrides: [], allowExternalAssignees: true});
            expect((await buildPlanRecommendationContext(planId)).participants.map(

                /**
                 * Select each participant ID after the explicit external-assignee policy was saved on the actual plan.
                 * The surrounding assertion requires both retained external and current-Event witnesses in the real worker context.
                 * This projection returns existing IDs only and creates no participant or assignment.
                 */
                function profileId(participant) { return participant.profileId; }))
                .toEqual(expect.arrayContaining([previousParticipant.id, currentParticipant.id]));
        }));

        /**
         * Hold the real plan root lock, announce acquisition and start generated persistence carrying the old Event/date context.
         * Release the relink transaction and require the queued result's context-changed refusal with no saved recommendations.
         * Then use matching current context with an explicitly cancelled job and require the same refusal.
         * Finally release the barrier and settle every started transaction/assertion promise owned by this schedule.
         */
        it('rejects a generation result queued behind relinking under the same plan lock', withIntegrationDatabaseFixture(async () => {
            const oldEventId = await createIntegrationEvent(owner.id, 'Job original event');
            const newEventId = await createIntegrationEvent(owner.id, 'Job destination event');
            const planId = await createEventActivityPlan(owner.id, oldEventId);
            const plan = (await activityService.getActivityPlanById(planId))!;
            const [slot] = await activityService.getActivitySlotsFlat(planId);
            let releaseLink!: TestVoidCallback;
            let announceLocked!: TestVoidCallback;

            // Allocate case-owned lock/release milestones without announcing acquisition until the transaction has actually locked the plan.
            const locked = new Promise<void>(

                /**
                 * Capture the supplied Promise resolver as announceLocked without resolving the milestone early.
                 * The later transaction callback invokes it only after its actual database lock query succeeds.
                 * This executor creates no lock, SQL, timeout or artificial transaction-completion result.
                 */
                function captureLocked(resolve) { announceLocked = resolve; });
            const release = new Promise<void>(

                /**
                 * Retain the supplied Promise resolver as releaseLink for this case's owned transaction barrier.
                 * The transaction awaits the Promise until the schedule or finally invokes that resolver.
                 * This executor performs no database work, and resolving the barrier does not itself establish commit success.
                 */
                function captureRelease(resolve) { releaseLink = resolve; });

            // Hold the same DBAL root lock as the production controller. The earlier relink case
            // exercises the complete command; this fixture isolates a generated result queued
            // behind the write without adding a test hook to production authorization.
            const linking = activityService.withActivityTransaction(

                /**
                 * Acquire the supplied manager's actual plan root lock before announcing this relink schedule.
                 * Wait for the case-owned release barrier, then update the real Event association through the lifecycle DBAL owner.
                 * The surrounding transaction retains commit/rollback; this callback isolates queued worker freshness without installing an authorization hook.
                 */
                async function pauseLink(manager) {
                    await activityService.lockActivityPlan(manager, planId);

                    // Publish actual plan-lock acquisition before retaining the writer on the case-owned release barrier.
                    announceLocked();
                    await release;

                    // Persist the changed association on the already held transaction manager after release, leaving commit/rollback to the real owner.
                    await lifecycleService.updateEventAssociation(manager, {type: 'activity', id: planId}, newEventId);
                });
            let rejected: Promise<void> | undefined;
            try {
                await Promise.race([locked, linking]);

                // Start generated persistence with the earlier relationship/date context while the actual relink lock is held, and attach its refusal assertion before release.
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

                    /**
                     * Report that this otherwise current generated job is no longer eligible to persist.
                     * The actual save owner consults this captured cancellation predicate under its context check before writes.
                     * Returning false supplies cancellation intent only; it does not replace Event/date freshness or manufacture a saved recommendation result.
                     */
                    isCurrent: function cancelledJob() { return false; },
                })).rejects.toMatchObject({status: 409, data: {reason: 'activity-context-changed'}});
                expect(await recommendationService.getRecommendations(planId)).toEqual([]);
            } finally {

                // Release the held writer and await every started owned promise even when the scheduling assertion or generation check fails.
                releaseLink();
                await Promise.allSettled([linking, ...(rejected ? [rejected] : [])]);
            }
        }));

        /**
         * Persist generated and manual pending recommendations plus explicit archived/automatic-archival state on a real plan.
         * Apply an admitted date expansion through the property transaction and require only the manual recommendation to remain.
         * Independently reread the same archivedAt and pause values so generated-work invalidation cannot erase lifecycle metadata.
         */
        it('invalidates generated work on date changes while retaining manual work and lifecycle settings', withIntegrationDatabaseFixture(async () => {
            const planId = await createActivityPlanWithSlot(owner.id);
            const [slot] = await activityService.getActivitySlotsFlat(planId);

            // Persist explicit lifecycle values and distinct generated/manual pending work so date invalidation has positive preservation witnesses.
            const archivedAt = new Date('2026-08-01T00:00:00Z');
            await AppDataSource.getRepository(ActivityPlan).update(planId, {archivedAt, autoArchivePaused: true});
            await recommendationService.replaceRecommendations(planId, [
                {itemId: slot.id, profileId: previousParticipant.id, status: 'PENDING'},
                {itemId: slot.id, profileId: currentParticipant.id, status: 'PENDING', manual: true},
            ]);
            const plan = (await activityService.getActivityPlanById(planId))!;

            // Perform the actual date write, then inspect only manual pending work and the unchanged persisted archival state.
            await activityController.updateProperties(plan, {endDate: '2027-06-04'});
            expect(await recommendationService.getRecommendations(planId)).toEqual([expect.objectContaining({manual: true})]);
            expect(await activityService.getActivityPlanById(planId)).toMatchObject({archivedAt, autoArchivePaused: true});
        }));

    });
