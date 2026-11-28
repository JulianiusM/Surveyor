/**
 * Exercises Activity production boundary cases through actual controllers, domain operations, migrations and ORM persistence.
 * The cases cover explicit legacy recommendation pairing, bounded handling of oversized saved plans,
 * reviewed reassignment intent and independent versus deliberately paired reciprocal moves.
 * Each tracked scenario creates its own roots and actors after guarded schema setup; migrations run only
 * on that disposable schema and cleanup restores their added columns. This file makes direct calls,
 * without an HTTP application, browser workflow or alternate assignment/pairing implementation.
 */

import {afterAll, beforeAll, describe, expect, it, afterEach} from 'vitest';
afterEach(drainIntegrationDatabaseFixtures);
import * as activityController from '../../src/backend/controller/activityController';
import {readPermissionActivityExport, readPermissionActivitySlotActionView} from '../../src/backend/modules/activity/reading/reading';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {calculateBaselineRequirement} from '../../src/backend/modules/activity/participation/requirements';

import {applyRecommendations, updateRecommendations} from '../../src/backend/modules/activity/recommendations/recommendations';
import * as activityService from '../../src/backend/modules/database/services/activity/ActivityService';
import * as recommendationService from '../../src/backend/modules/database/services/activity/ActivityRecommendationService';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {generateUniqueId} from '../../src/backend/modules/lib/identity/generation';
import {
    ActivityPlanStayRequirement,
} from '../../src/backend/modules/database/entities/activity/ActivityPlanStayRequirement';
import {ActivityAssignment} from '../../src/backend/modules/database/entities/activity/ActivityAssignment';
import {
    ActivityAssignmentRecommendation,
} from '../../src/backend/modules/database/entities/activity/ActivityAssignmentRecommendation';
import {
    AddActivityRecommendationPairing1793232000000,
} from '../../src/backend/migrations/1793232000000-AddActivityRecommendationPairing';
import settings from '../../src/backend/modules/settings';
import {
    assignActivitySlot, createEventActivityPlan, createIntegrationEvent, persistIntegrationPermissionSession, persistIntegrationProfile,
    registerEventAttendance,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, initializeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';
import {observeQuery} from '../support/queryScheduling';

beforeAll(

    /**
     * Initialize the guarded disposable application schema through the shared tracked fixture wrapper.
     * Await its real completion before any case creates roots or invokes a migration; initialization failures
     * remain hook failures. This hook starts no HTTP listener or browser and supplies no synthetic business result.
     */
    async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); });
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

describe('Activity production boundaries',

    /**
     * Register actual persisted Activity pairing and scale-boundary scenarios.
     * Each case creates its own Event/plan and explicitly saved recommendation or assignment witnesses.
     * Temporary configuration changes and migration reversal are restored by the owning case; the surrounding
     * hooks own schema setup and registered-work teardown, with all existing operation failures retained.
     */
    () => {

        /**
         * Persist a genuine legacy reassignment row, remove only the pairing columns and run the actual upgrade twice.
         * Require the synchronized column order and keep the saved operation pairing-unknown with no inferred swap group.
         * Then save known reviewed intent and require downgrade refusal before either column disappears;
         * finally restore the upgrade and release the owned QueryRunner even after a failure.
         */
        it('migrates saved legacy operations without guessing pairing and remains repeatable', withIntegrationDatabaseFixture(async () => {

            // Save an actual legacy recommendation predecessor before asking the migration to remove and restore only its new pairing fields.
            const owner = await persistIntegrationProfile();
            const eventId = await createIntegrationEvent(owner.id, 'Legacy pairing schema');
            const planId = await createEventActivityPlan(owner.id, eventId);
            const [first, second] = await activityService.getActivitySlotsFlat(planId);
            const repository = AppDataSource.getRepository(ActivityAssignmentRecommendation);
            const candidate = repository.create({id: generateUniqueId(), entity: {id: planId}, item: {id: second.id}, sourceItem: {id: first.id},
                profile: {id: owner.id}, operation: 'REASSIGN', status: 'PENDING', manual: true});
            await repository.insert(candidate);
            const legacy = await repository.findOneByOrFail({id: candidate.id});

            // Own a real runner for the schema reversal/upgrade exercise and retain restoration plus release in the following finally.
            const runner = AppDataSource.createQueryRunner();
            const migration = new AddActivityRecommendationPairing1793232000000();
            try {

                // Read the synchronized layout from the actual database before removing the pairing fields.
                const selectColumnOrder = `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
                    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'activity_assignment_recommendations'
                    ORDER BY ORDINAL_POSITION`;
                const synchronizedColumns = await runner.query(selectColumnOrder);

                // Remove only the new columns on the guarded disposable schema,
                // reproducing a real pre-upgrade recommendation table with saved data.
                await migration.down(runner);
                await migration.up(runner);
                await migration.up(runner);

                // The repeated upgrade must restore the same complete column order and keep the legacy intent unknown.
                expect(await runner.query(selectColumnOrder)).toEqual(synchronizedColumns);
                expect(await repository.findOneByOrFail({id: legacy.id})).toMatchObject({
                    id: legacy.id, pairingKnown: false, swapGroup: null, operation: 'REASSIGN', status: 'PENDING', manual: true,
                });

                // Reverting reviewed intent removes the two new fields and retains the recommendations.
                await recommendationService.saveRecommendations(planId, [{itemId: second.id, profileId: owner.id,
                    operation: 'ASSIGN', status: 'PENDING', swapGroup: null}]);
                expect((await recommendationService.getRecommendations(planId)).find(row => row.pairingKnown))
                    .toMatchObject({pairingKnown: true, swapGroup: null});
                const stored = 'SELECT id, operation, status FROM activity_assignment_recommendations WHERE entity_id = ? ORDER BY id';
                const beforeDown = await runner.query(stored, [planId]);
                await migration.down(runner);
                expect(await runner.hasColumn('activity_assignment_recommendations', 'pairing_known')).toBe(false);
                expect(await runner.hasColumn('activity_assignment_recommendations', 'swap_group')).toBe(false);
                expect(await runner.query(stored, [planId])).toEqual(beforeDown);
            } finally {
                try { await migration.up(runner); } finally { await runner.release(); }
            }
        }));

        /**
         * Temporarily constrain new-plan duration, require preprocessing refusal and seed an oversized historical range through DBAL.
         * Persist 205 actual stay requirements and an assignment, then inspect the fixed visible window, final export day
         * and bounded requirement pages. Full oversized calculation/edit entry points must independently refuse.
         * Rejected work must preserve rows; accepted shortening and later expansion retain the established requirement policy.
         * Finally restore the original duration setting after success or failure.
         */
        it('enforces the configured new-plan limit before writes while retaining oversized saved data in bounded windows/pages', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const eventId = await createIntegrationEvent(owner.id, 'Oversized saved plan');
            const planId = await createEventActivityPlan(owner.id, eventId);

            // Retain the original duration limit before constraining new admission; the same finally restores it after every later observation.
            const originalMaximum = settings.value.activityMaxDurationDays;
            try {
                settings.value.activityMaxDurationDays = 30;
                expect(() => activityController.preprocessCreate({startDate: '2027-01-01', endDate: '2027-02-01', slots: '{}'}))
                    .toThrowError(expect.objectContaining({cause: 'ACTIVITY_DURATION_LIMIT'}));

                // Seed an existing long range through DBAL, never through newly restricted admission.
                await activityService.updateActivityPlanProperties(planId, {startDate: '2027-06-01', endDate: '2028-06-01'});
                const repository = AppDataSource.getRepository(ActivityPlanStayRequirement);
                await repository.save(Array.from({length: 205}, (_, index) => repository.create({
                    entity: {id: planId}, stayDays: index + 1, requiredShifts: index % 5,
                })));
                await registerEventAttendance(eventId, owner, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
                const dinner = (await activityService.getActivitySlotsFlat(planId)).find(slot => slot.title === 'Dinner cleanup')!;
                await assignActivitySlot(dinner.id, owner.id);
                expect(await activityService.getActivitySlotAssignments(planId, owner.id)).toEqual([dinner.id]);

                // Inspect the ordinary calendar window, bounded print queries and paged requirement rows on the oversized plan.
                const plan = (await activityService.getActivityPlanById(planId))!;
                const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
                const view = await readPermissionActivitySlotActionView(planId, admission, '2028-01-01');
                expect(view.weeks.flatMap(week => week.days)).toHaveLength(42);
                expect(view.slots).toEqual([]);
                expect(view.startDate).toBe('2027-06-01');
                expect(view.endDate).toBe('2028-06-01');
                const finalDay = '2028-06-01';
                const windows = {slots: [] as boolean[], assignments: [] as boolean[]};
                const observer = observeQuery((query, parameters) => {
                    const family = /FROM (?:`[^`]+`\.)?`activity_slots` `s`/i.test(query) ? 'slots'
                        : /FROM (?:`[^`]+`\.)?`activity_assignments` `aa`/i.test(query) ? 'assignments' : undefined;
                    if (family) windows[family].push(/`day`\s+BETWEEN\b/i.test(query)
                        && parameters?.filter(value => value === finalDay).length === 2);
                    return false;
                });
                try {
                    const print = await readPermissionActivityExport(planId, admission, finalDay);
                    expect(print.days).toEqual([{date: finalDay, dayIndex: 3, slots: []}]);
                    expect(print.counters).toEqual({slots: 0, open: 0, empty: 0});
                } finally {
                    observer.stop();
                }
                expect(windows.slots).toContain(true);
                expect(windows.assignments).toContain(true);
                expect(windows.slots).not.toContain(false);
                expect(windows.assignments).not.toContain(false);
                const first = await activityController.readPermissionActivityRequirementWorkspace(planId, admission, 1, 'stays');
                const last = await activityController.readPermissionActivityRequirementWorkspace(planId, admission, 3, 'stays');
                expect(first.paging).toMatchObject({readOnly: true, page: 1, pages: 3, total: 205, maxDurationDays: 30});
                expect(first.stayRequirements).toHaveLength(100);
                expect(last.stayRequirements).toHaveLength(5);
                expect(last.stayRequirements[0]!.stayDays).toBe(201);

                // Challenge the full calculation and write entry points separately from bounded reads; both must reject oversized requirement work.
                await expect(calculateBaselineRequirement(planId)).rejects.toMatchObject({cause: 'ACTIVITY_REQUIREMENTS_OVERSIZED'});
                await expect(activityController.updateRequirements(planId, {stayRequirements: []})).rejects.toMatchObject({cause: 'ACTIVITY_REQUIREMENTS_OVERSIZED'});

                // Rejected editing/calculation and bounded reads must preserve every saved duration.
                expect(await repository.countBy({entity: {id: planId}})).toBe(205);

                // Reject further growth but allow historical shortening; once within the limit, update requirements and inspect their retained/defaulted rows.
                await expect(activityController.updateProperties(plan, {endDate: '2029-06-01'})).rejects.toMatchObject({cause: 'ACTIVITY_DURATION_LIMIT'});
                await expect(activityController.updateProperties(plan, {endDate: '2028-05-01'})).resolves.toBe('Activity plan updated');
                await activityController.updateProperties(plan, {endDate: '2027-06-10'});
                await activityController.updateRequirements(planId, {stayRequirements: [{stayDays: 1, requiredShifts: 4}]});
                expect(await repository.countBy({entity: {id: planId}})).toBe(196);
                expect(await repository.findOneBy({entity: {id: planId}, stayDays: 201})).toMatchObject({requiredShifts: 0});
                const shortened = (await activityService.getActivityPlanById(planId))!;
                await activityController.updateProperties(shortened, {endDate: '2027-06-20'});
                const restored = await activityController.readPermissionActivityRequirementWorkspace(planId, admission, 1, 'stays');
                expect(restored.stayRequirements).toContainEqual({stayDays: 20, requiredShifts: 4});
                expect(restored.stayRequirements.some(row => row.stayDays > 20)).toBe(false);
            } finally {
                settings.value.activityMaxDurationDays = originalMaximum;
            }
        }));

        /**
         * Persist an actual approved legacy move with pairing unknown and require application refusal before the original assignment changes.
         * Submit explicit independent-move review through the real recommendation owner and inspect its saved known/null-group provenance.
         * Apply that reviewed move and require the actual participant's sole assignment to move from source to destination.
         */
        it('requires explicit legacy move intent and preserves stored pairing through review and application', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const person = await persistIntegrationProfile();
            const eventId = await createIntegrationEvent(owner.id, 'Legacy pairing intent');
            await registerEventAttendance(eventId, person, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            const planId = await createEventActivityPlan(owner.id, eventId);
            const [first, second] = await activityService.getActivitySlotsFlat(planId);
            await assignActivitySlot(first.id, person.id);
            const repository = AppDataSource.getRepository(ActivityAssignmentRecommendation);
            const candidate = repository.create({id: generateUniqueId(), entity: {id: planId}, item: {id: second.id}, sourceItem: {id: first.id},
                profile: {id: person.id}, operation: 'REASSIGN', status: 'APPROVED', manual: true});
            await repository.insert(candidate);
            const legacy = await repository.findOneByOrFail({id: candidate.id});

            // Establish that the saved legacy move is unresolved, then require refusal with its actual source assignment intact.
            expect(legacy.pairingKnown).toBe(false);
            await expect(applyRecommendations(planId)).rejects.toMatchObject({cause: 'ACTIVITY_SWAP_PAIR_REQUIRED'});
            expect(await activityService.getActivitySlotAssignments(planId, person.id)).toEqual([first.id]);

            // Persist explicit independent-move review before applying; reciprocal IDs alone must never supply that intent.
            await updateRecommendations(planId, {recommendations: [{id: legacy.id, itemId: second.id, sourceItemId: first.id,
                    profileId: person.id, status: 'APPROVED', operation: 'REASSIGN', manual: true, swapGroup: null}]});
            const saved = await recommendationService.getRecommendations(planId);
            expect(saved).toHaveLength(1);
            expect(saved[0]).toMatchObject({pairingKnown: true, swapGroup: null});
            expect((await applyRecommendations(planId)).applied).toBe(1);
            expect(await activityService.getActivitySlotAssignments(planId, person.id)).toEqual([second.id]);
        }));

        /**
         * Persist four participants and reciprocal source assignments, with only the first participant's destination outside attendance policy.
         * Submit four explicitly independent approved moves with null swap groups through the actual application owner.
         * Require three applied and one skipped, retaining the blocked source while another reciprocal operation proceeds;
         * matching endpoints must not invent a paired-swap relationship.
         */
        it('does not block independent reciprocal moves when one participant cannot attend its target', withIntegrationDatabaseFixture(async () => {

            // Reproduce against public backend operations and real persisted assignments.
            // These are four explicitly independent moves, not two inferred swaps.
            const owner = await persistIntegrationProfile();
            const people = await Promise.all(Array.from({length: 4}, () => persistIntegrationProfile()));
            const eventId = await createIntegrationEvent(owner.id, 'Independent reciprocal moves');

            // Save genuine differing attendance windows before constructing the independent reciprocal-move predecessor.
            for (const [index, person] of people.entries()) {
                await registerEventAttendance(eventId, person, {
                    arrivalDate: '2027-06-01', departureDate: index === 0 ? '2027-06-02' : '2027-06-03',
                });
            }
            const planId = await createEventActivityPlan(owner.id, eventId);
            const [first, second] = await activityService.getActivitySlotsFlat(planId);

            // Arrival-day mornings are independently forbidden. Use an admitted
            // evening source so only the first person's departure-evening target blocks.
            await activityService.updateActivitySlot(first.id, {maxAssignees: 3, startTime: '18:00', endTime: '19:00'});
            await activityService.updateActivitySlot(second.id, {maxAssignees: 3});
            await assignActivitySlot(first.id, people[0]!.id);
            await assignActivitySlot(second.id, people[1]!.id);
            await assignActivitySlot(first.id, people[2]!.id);
            await assignActivitySlot(second.id, people[3]!.id);

            // Submit four independent null-group moves through the real application transaction rather than synthesizing paired intent.
            const result = await applyRecommendations(planId, {recommendations: people.map((person, index) => ({
                    itemId: index % 2 === 0 ? second.id : first.id,
                    sourceItemId: index % 2 === 0 ? first.id : second.id,
                    profileId: person.id, status: 'APPROVED', operation: 'REASSIGN', manual: true, swapGroup: null,
                }))});

            // The first target is a forbidden departure evening. Other independent moves
            // fit after projection; reciprocal endpoints cannot supply pair intent.
            expect(result.applied).toBe(3);
            expect(result.skipped).toBe(1);
            expect(await activityService.getActivitySlotAssignments(planId, people[0]!.id)).toEqual([first.id]);
            expect(await activityService.getActivitySlotAssignments(planId, people[2]!.id)).toEqual([second.id]);
        }));

        /**
         * Persist two explicit reciprocal swap groups, one containing an attendance-blocked participant and one independently admissible.
         * For each payload order, reset the actual recommendation/assignment predecessor before invoking the real application.
         * Require both legs of only the blocked group to stay put, both other legs to move and the admitted group's
         * saved known pairing/APPLIED provenance to survive. No expected result is computed from the implementation.
         */
        it('blocks only the explicitly paired swap in both payload orders on the same actual predecessor', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const people = await Promise.all(Array.from({length: 4}, () => persistIntegrationProfile()));
            const eventId = await createIntegrationEvent(owner.id, 'Distinct persisted swap pairs');
            for (const [index, person] of people.entries()) {
                await registerEventAttendance(eventId, person, {
                    arrivalDate: '2027-06-01', departureDate: index === 0 ? '2027-06-02' : '2027-06-03',
                });
            }
            const planId = await createEventActivityPlan(owner.id, eventId);
            const [first, second] = await activityService.getActivitySlotsFlat(planId);
            await activityService.updateActivitySlot(first.id, {maxAssignees: 2, startTime: '18:00', endTime: '19:00'});
            await activityService.updateActivitySlot(second.id, {maxAssignees: 2});

            // Rebuild the same actual predecessor for each payload order so permutation checks do not reuse already-applied assignments or history.
            for (const reverse of [false, true]) {
                await recommendationService.replaceRecommendations(planId, []);
                await AppDataSource.getRepository(ActivityAssignment).delete({entity: {id: planId}});
                for (const [index, person] of people.entries()) await assignActivitySlot(index % 2 ? second.id : first.id, person.id);

                // Give each reciprocal pair its own explicit group, keeping the attendance-blocked group independent of the admissible pair.
                const recommendations = people.map((person, index) => ({
                    itemId: index % 2 === 0 ? second.id : first.id, sourceItemId: index % 2 === 0 ? first.id : second.id,
                    profileId: person.id, status: 'APPROVED', operation: 'REASSIGN', manual: true,
                    swapGroup: index < 2 ? 'first-pair' : 'second-pair',
                }));
                const result = await applyRecommendations(planId, {recommendations: reverse ? recommendations.reverse() : recommendations});

                // Read exact outcomes and every participant source/destination after application, then verify saved known/APPLIED provenance for the admitted pair.
                expect(result).toMatchObject({applied: 2, skipped: 2});
                expect(await activityService.getActivitySlotAssignments(planId, people[0]!.id)).toEqual([first.id]);
                expect(await activityService.getActivitySlotAssignments(planId, people[1]!.id)).toEqual([second.id]);
                expect(await activityService.getActivitySlotAssignments(planId, people[2]!.id)).toEqual([second.id]);
                expect(await activityService.getActivitySlotAssignments(planId, people[3]!.id)).toEqual([first.id]);
                expect((await recommendationService.getRecommendations(planId)).filter(row => row.swapGroup === 'second-pair'))
                    .toEqual(expect.arrayContaining([expect.objectContaining({pairingKnown: true, status: 'APPLIED'})]));
            }
        }));
    });
