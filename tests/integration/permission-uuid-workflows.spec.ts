import type {TestVoidCallback} from '../../src/types/TestTypes';
import type {QueryRunner} from 'typeorm';
import type {SessionLike} from '../../src/types/PermissionTypes';
import {randomUUID} from 'node:crypto';
import {In} from 'typeorm';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {ActivityAssignment} from '../../src/backend/modules/database/entities/activity/ActivityAssignment';
import {ActivityAssignmentRole} from '../../src/backend/modules/database/entities/activity/ActivityAssignmentRole';
import {ActivityRole} from '../../src/backend/modules/database/entities/activity/ActivityRole';
import {
    ActivityAssignmentRecommendation,
} from '../../src/backend/modules/database/entities/activity/ActivityAssignmentRecommendation';
import {ActivityPlanRequirement} from '../../src/backend/modules/database/entities/activity/ActivityPlanRequirement';
import {
    ActivityPlanRequirementOverride,
} from '../../src/backend/modules/database/entities/activity/ActivityPlanRequirementOverride';
import {
    ActivityPlanStayRequirement,
} from '../../src/backend/modules/database/entities/activity/ActivityPlanStayRequirement';
import {DriversItem} from '../../src/backend/modules/database/entities/drivers/DriversItem';
import {DriversAssignment} from '../../src/backend/modules/database/entities/drivers/DriversAssignment';
import {Survey} from '../../src/backend/modules/database/entities/surveys/Survey';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import * as admin from '../../src/backend/modules/database/services/EntityAdminService';
import * as activityService from '../../src/backend/modules/database/services/ActivityService';
import * as driverService from '../../src/backend/modules/database/services/DriverService';
import * as eventService from '../../src/backend/modules/database/services/EventService';
import * as packingService from '../../src/backend/modules/database/services/PackingService';
import {getLockedListAssignment} from '../../src/backend/modules/database/services/ListService';
import * as surveyService from '../../src/backend/modules/database/services/SurveyService';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import * as activityController from '../../src/backend/controller/activityController';
import * as driversController from '../../src/backend/controller/driversController';
import * as packingController from '../../src/backend/controller/packingController';
import * as surveyController from '../../src/backend/controller/surveyController';
import {
    buildLinkedPlanContext, buildPlanRecommendationContext, calculateBaselineRequirement,
    getActivityRequirementAnalysis, saveGeneratedRecommendations,
} from '../../src/backend/modules/activity/autoAssignment';
import {collectAssignmentWarnings, toAssignmentCandidate} from '../../src/backend/modules/activity/availability';
import {fingerprintRecommendationContext} from '../../src/backend/modules/activity/recommendationFingerprint';
import {
    addActivityRole, assignActivityAssignmentRole, unassignActivityAssignmentRole,
} from '../../src/backend/modules/activity/slots';
import {getRecommendations, updateRecommendations} from '../../src/backend/modules/activity/recommendations';
import * as recommendationService from '../../src/backend/modules/database/services/ActivityRecommendationService';
import * as requirementService from '../../src/backend/modules/database/services/ActivityRequirementService';
import {persistIntegrationProfile, registerEventAttendance} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';
import {snapshotMigrationDatabase} from '../support/migrationSnapshot';

let runner: QueryRunner;
const listIdentityCases = [
    {type: 'packing', table: 'packing_lists', item: PackingItem, assignment: PackingAssignment},
    {type: 'drivers', table: 'drivers_lists', item: DriversItem, assignment: DriversAssignment},
] as const;

async function createActivityActors() {
    return {owner: await persistIntegrationProfile(), participant: await persistIntegrationProfile()};
}
let sharedActivityActors: Awaited<ReturnType<typeof createActivityActors>> | undefined;
let collisionOwner: Awaited<ReturnType<typeof persistIntegrationProfile>> | undefined;

/** Build an ordinary generated-UUID Activity graph through the real creation and assignment owners. */
async function createActivityFixture() {
    const {owner, participant} = sharedActivityActors ??= await createActivityActors();
    const eventId = await eventService.createEventTx(owner.id, {title: 'Activity source Event', startDate: '2027-06-01', endDate: '2027-06-03'});
    await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
    const planId = await activityService.createActivityPlanTx(owner.id, 'Activity source', '', '2027-06-01', '2027-06-03', [
        {title: 'Saved commitment', day: '2027-06-01', pos: 0, startTime: '09:00', endTime: '10:00', maxAssignees: 1},
        {title: 'Proposed commitment', day: '2027-06-02', pos: 1, startTime: '09:00', endTime: '10:00', maxAssignees: 1},
    ], eventId);
    const slots = await activityService.getActivitySlotsFlat(planId);
    await assignActivityAssignmentRole(slots[0].id, participant.id);

    // The role list deliberately excludes the automatic default signup role.
    // Seed a real named role so the source comparison proves that list is populated.
    const plan = await activityService.getActivityPlanById(planId);
    const [role] = await addActivityRole(plan!, {name: 'Setup lead'});
    return {owner, participant, planId, slots, role, eventId, session: {profile: owner, auth: {user: owner.user!}} satisfies SessionLike};
}

describe('canonical UUID permission and domain workflows', () => {
    beforeAll(async () => {
        await drainIntegrationDatabaseFixtures();
        await withIntegrationDatabaseFixture(async function prepareOwnedFixture() {

            // Canonical workflows share schema preparation; every scenario owns its
            // roots and actors, with no historical column or FK rewrite.
            await initializeIntegrationDatabase();
            runner = AppDataSource.createQueryRunner();
            await runner.connect();

        })();
    }, 300_000);

    // Every root/actor is case-owned; no historical encoding is installed here.
    // Keep prior rows as isolation sentinels rather than clearing the whole schema.
    beforeEach(drainIntegrationDatabaseFixtures);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(async () => {
        await drainIntegrationDatabaseFixtures();
        if (runner && !runner.isReleased) await runner.release();
        await closeIntegrationDatabase();
    });

    it.each([true])(
        'uses ordinary UUID List keys through detail, order, duplicate and creation with uppercase input %s', withIntegrationDatabaseFixture(async uppercase => {
            const owner = await persistIntegrationProfile();
            const participant = await persistIntegrationProfile();
            const session = {profile: owner, auth: {user: owner.user!}} satisfies SessionLike;
            for (const model of listIdentityCases) {
                const physicalId = randomUUID();
                const logicalId = uppercase ? physicalId.toUpperCase() : physicalId;
                const rootValues = {id: physicalId, title: 'Ordinary List source', owner: {id: owner.id}};
                await getRootRepository(AppDataSource.manager, model.type).save(rootValues);
                const items = await AppDataSource.getRepository<PackingItem | DriversItem>(model.item).save([
                    {id: randomUUID(), entity: {id: physicalId}, profile: {id: owner.id}, title: 'First stored item', pos: 2, maxAssignees: 3},
                    {id: randomUUID(), entity: {id: physicalId}, profile: {id: owner.id}, title: 'Last stored item', pos: 9, maxAssignees: 3},
                ]);
                await AppDataSource.getRepository<PackingAssignment | DriversAssignment>(model.assignment).save({
                    entity: {id: physicalId}, item: {id: items[0].id}, profile: {id: participant.id},
                });

                // Exercise the actual public callers on the declared schema;
                // case-equivalent input needs no physical namespace preparation.
                const read = model.type === 'packing' ? packingController.readPackingList : driversController.readDriversList;
                const view = await read(logicalId, session);
                expect(view.data.id).toBe(physicalId);
                expect(view.data.items.map(item => ({id: item.id, position: item.position, assignedCount: item.assignedCount})))
                    .toEqual([{id: items[0].id, position: 2, assignedCount: 1}, {id: items[1].id, position: 9, assignedCount: 0}]);
                const baseline = model.type === 'packing'
                    ? await packingController.readPackingItemOrderBaseline(logicalId, session)
                    : await driversController.readDriversItemOrderBaseline(logicalId, session);
                expect(baseline.items).toEqual(items.map(item => ({id: item.id, position: item.pos})));
                if (model.type === 'packing') {
                    const duplicate = await packingController.readPackingDuplicate(logicalId, session);
                    expect(duplicate.items.map(item => item.title)).toEqual(['First stored item', 'Last stored item']);
                }

                // Native creation must use both the physical parent FK and its
                // current maximum before an actual reviewed reorder can follow.
                const body = {title: 'Added through canonical URL', description: null, maxAssignees: 3, requiredByAll: false};
                const added = model.type === 'packing'
                    ? await packingController.createPackingItem(logicalId, body, session)
                    : await driversController.createDriversItem(logicalId, body, session);
                const addedRow = await AppDataSource.getRepository<PackingItem | DriversItem>(model.item).findOneByOrFail({id: added.id});
                expect(addedRow).toMatchObject({entityId: physicalId, pos: 10});
                const current = model.type === 'packing'
                    ? await packingController.readPackingItemOrderBaseline(logicalId, session)
                    : await driversController.readDriversItemOrderBaseline(logicalId, session);
                const order = {itemIds: [added.id, items[1].id, items[0].id]};
                const result = model.type === 'packing'
                    ? await packingController.reorderPackingItems(logicalId, order, current.orderToken, session)
                    : await driversController.reorderDriversItems(logicalId, order, current.orderToken, session);
                expect(result).toEqual({changed: true});
                expect((await read(logicalId, session)).data.items.map(item => ({id: item.id, position: item.position})))
                    .toEqual(order.itemIds.map((id, position) => ({id, position})));
            }
        }), 60_000);

    it.each([true])(
        'assembles ordinary UUID recommendation contexts without mutating warnings with uppercase input %s', withIntegrationDatabaseFixture(async uppercase => {
            const owner = await persistIntegrationProfile();
            const participant = await persistIntegrationProfile();
            const profileId = participant.id;
            const eventId = await eventService.createEventTx(owner.id, {title: 'Actual assembly Event', startDate: '2027-06-01', endDate: '2027-06-03'});
            const eventPhysical = eventId;
            await registerEventAttendance(eventPhysical, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            const localId = await activityService.createActivityPlanTx(owner.id, 'Local assembly source', '', '2027-06-01', '2027-06-03', [
                {title: 'Local commitment', day: '2027-06-01', pos: 0, startTime: '09:00', endTime: '10:00', maxAssignees: 2},
            ], eventPhysical);
            const siblingId = await activityService.createActivityPlanTx(owner.id, 'Foreign assembly source', '', '2027-06-01', '2027-06-03', [
                {title: 'Foreign commitment', day: '2027-06-01', pos: 0, startTime: '09:30', endTime: '10:30', maxAssignees: 2},
                {title: 'Foreign source', day: '2027-06-02', pos: 0, startTime: '12:00', endTime: '13:00', maxAssignees: 2},
            ], eventPhysical);
            const localPhysical = localId;
            const siblingPhysical = siblingId;
            const requestedLocalId = uppercase ? localId.toUpperCase() : localId;
            const [slot] = await activityService.getActivitySlotsFlat(localPhysical);
            const foreignSlots = await activityService.getActivitySlotsFlat(siblingPhysical);
            await assignActivityAssignmentRole(slot.id, profileId);
            const plan = (await activityService.getActivityPlanById(localPhysical))!;
            const [role] = await addActivityRole(plan, {name: 'Actual named assembly role'});
            await activityService.addActivitySlotRoles(slot.id, [role.id]);
            await assignActivityAssignmentRole(slot.id, profileId, role.title);
            const foreign = await AppDataSource.getRepository(ActivityAssignment).save({
                entity: {id: siblingPhysical}, item: {id: foreignSlots[0].id}, profile: {id: profileId},
            });
            const proposal = await AppDataSource.getRepository(ActivityAssignmentRecommendation).save({
                entity: {id: siblingPhysical}, item: {id: foreignSlots[0].id}, sourceItem: {id: foreignSlots[1].id},
                profile: {id: profileId}, status: 'PENDING', operation: 'REASSIGN', manual: true,
            });
            const localProposal = await AppDataSource.getRepository(ActivityAssignmentRecommendation).save({
                entity: {id: localPhysical}, item: {id: slot.id}, profile: {id: profileId}, status: 'REJECTED', operation: 'ASSIGN',
            });
            const loadedRecommendations = await recommendationService.getRecommendations(localPhysical);
            const before = await snapshotMigrationDatabase(runner);
            const participantKey = `profile:${profileId.toLowerCase()}`;

            // Actual DBAL/feature assemblers retain the loaded source values;
            // calculation normalization must not mutate their warning references.
            const linked = await buildLinkedPlanContext(plan, runner.manager);
            expect(linked.plans.map(row => row.id)).toEqual([siblingPhysical]);
            const warning = collectAssignmentWarnings(toAssignmentCandidate(slot), {profileId: profileId.toLowerCase()},
                linked.commitments[participantKey]).find(row => row.type === 'overlap')!;
            expect(warning.conflicts).toEqual([foreignSlots[0].id, foreignSlots[0].id]);
            expect(warning.overlapDetails![1]).toMatchObject({id: foreignSlots[0].id, planId: siblingPhysical,
                recommendationId: proposal.id, sourceItemId: foreignSlots[1].id});
            const context = await buildPlanRecommendationContext(requestedLocalId, loadedRecommendations);
            expect(context.existingAssignments[participantKey][0].id).toBe(slot.id);
            expect(context.slots[0].id).toBe(slot.id);
            expect(context.participants[0]).toMatchObject({profileId: profileId.toLowerCase(), roleIds: [role.id]});
            expect(context.linkedPlans!.plans[0].id).toBe(siblingPhysical.toLowerCase());
            expect(context.linkedPlans!.commitments[participantKey][1]).toMatchObject({id: foreignSlots[0].id,
                planId: siblingPhysical.toLowerCase(), recommendationId: proposal.id, sourceItemId: foreignSlots[1].id});
            expect(linked.commitments[participantKey][1].planId).toBe(siblingPhysical);
            expect(plan.id).toBe(localPhysical);
            expect(slot.entityId).toBe(localPhysical);
            expect(context.existingAssignments[participantKey][0]).not.toBe(slot);
            expect(context.existingRecommendations![0]).not.toBe(loadedRecommendations[0]);
            expect(context.existingRecommendations![0]).toMatchObject({profileId: profileId.toLowerCase(), itemId: slot.id});
            expect(context.existingRecommendations![0]).not.toHaveProperty('id');
            expect(loadedRecommendations[0]).toMatchObject({id: localProposal.id, profile: {id: profileId}, item: {id: slot.id}});
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);

            // Repeating through the other ordinary UUID input spelling has the
            // same logical fingerprint and does not mutate captured source rows.
            const fingerprint = fingerprintRecommendationContext(context);
            expect(fingerprintRecommendationContext(await buildPlanRecommendationContext(localId.toUpperCase()))).toBe(fingerprint);
            expect(context.linkedPlans!.commitments[participantKey][1].planId).toBe(siblingPhysical.toLowerCase());
            expect((await AppDataSource.getRepository(ActivityAssignment).findOneByOrFail({id: foreign.id})).entityId)
                .toBe(siblingPhysical.toLowerCase());

            // Another sibling's genuine participants outside the local civil-day
            // window never enter local commitments.
            const unusedFirst = await persistIntegrationProfile();
            const unused = unusedFirst.id;
            const outsideId = await activityService.createActivityPlanTx(owner.id, 'Out-of-range sibling source', '', '2027-06-10', '2027-06-11', [
                {title: 'Unused foreign commitment', day: '2027-06-10', pos: 0, maxAssignees: 2},
            ], eventPhysical.toLowerCase());
            const [outside] = await activityService.getActivitySlotsFlat(outsideId);
            await AppDataSource.getRepository(ActivityAssignment).save({entity: {id: outsideId}, item: {id: outside.id}, profile: {id: unused.toUpperCase()}});
            await AppDataSource.getRepository(ActivityAssignmentRecommendation).save({entity: {id: outsideId}, item: {id: outside.id},
                profile: {id: unused.toUpperCase()}, status: 'PENDING', operation: 'ASSIGN'});
            const guarded = await snapshotMigrationDatabase(runner);
            const currentPlan = (await activityService.getActivityPlanById(localId))!;
            expect((await buildLinkedPlanContext(currentPlan)).commitments[participantKey]).toHaveLength(2);
            expect((await buildPlanRecommendationContext(localId)).linkedPlans!.commitments[participantKey]).toHaveLength(2);
            expect(await snapshotMigrationDatabase(runner)).toEqual(guarded);
        }), 120_000);

    it.each(listIdentityCases)('keeps actual $type List rows, counts and mutations within shared-parent scope', withIntegrationDatabaseFixture(async model => {
        const owner = await persistIntegrationProfile();
        const participant = await persistIntegrationProfile();
        const otherParticipant = await persistIntegrationProfile();
        const profileId = participant.id;
        {
            const rootId = randomUUID();
            const wrongRoot = randomUUID();
            const rootValues = {id: rootId, title: 'Exact List FK scope', owner: {id: owner.id}};
            await getRootRepository(AppDataSource.manager, model.type).save(rootValues);
            await getRootRepository(AppDataSource.manager, model.type).save({...rootValues, id: wrongRoot, title: 'Other actual List'});
            const itemRepo = AppDataSource.getRepository<PackingItem | DriversItem>(model.item);
            const assignmentRepo = AppDataSource.getRepository<PackingAssignment | DriversAssignment>(model.assignment);
            const good = await itemRepo.save({id: randomUUID(), entity: {id: rootId.toUpperCase()}, profile: {id: owner.id},
                title: 'Actual item', pos: 7, maxAssignees: 4});
            const bad = await itemRepo.save({id: randomUUID(), entity: {id: wrongRoot}, profile: {id: owner.id},
                title: 'Other List item', pos: 99, maxAssignees: 4});
            const own = await assignmentRepo.save({entity: {id: rootId.toUpperCase()}, item: {id: good.id}, profile: {id: profileId.toUpperCase()}});
            const foreign = await assignmentRepo.save({entity: {id: wrongRoot}, item: {id: good.id}, profile: {id: profileId}});

            // Every independent FK is valid, but the assignment's selected List
            // still has to agree with its item's actual parent.
            const rows = model.type === 'packing' ? await packingService.getPackingSnapshotRows(runner.manager, rootId)
                : await driverService.getDriversSnapshotRows(runner.manager, rootId);
            expect(rows.items.map(item => item.id)).toEqual([good.id]);
            expect(rows.assignments.map(assignment => assignment.id)).toEqual([own.id]);
            const items = model.type === 'packing' ? await packingService.getPackingItems(rootId) : await driverService.getDriversItems(rootId);
            expect(items.map(item => ({id: item.id, assignedCount: item.assignedCount}))).toEqual([{id: good.id, assignedCount: 1}]);
            if (model.type === 'drivers') expect(await driverService.getDriversItemById(good.id)).toMatchObject({id: good.id, assignedCount: 1});
            const counts = model.type === 'packing' ? await packingService.getPackingAssignmentCounts(rootId)
                : await driverService.getDriversAssignmentCounts(rootId);
            expect(counts).toEqual({[good.id]: 1});
            const assignments = model.type === 'packing' ? await packingService.getPackingAssignments(rootId, profileId)
                : await driverService.getDriversAssignments(rootId, profileId);
            expect(assignments).toEqual([good.id]);
            const assignees = model.type === 'packing' ? await packingService.getPackingItemAssignees(rootId)
                : await driverService.getDriversItemAssignees(rootId);
            expect(assignees[good.id].map(assignment => assignment.id)).toEqual([own.id]);
            expect(model.type === 'packing' ? await packingService.getLastPackingItemNumber(rootId, runner.manager)
                : await driverService.getLastDriversItemNumber(rootId, runner.manager)).toBe(7);
            const order = [{itemId: good.id, position: 3}, {itemId: bad.id, position: 4}];
            if (model.type === 'packing') await packingService.reorderPackingItems(rootId, order, runner.manager);
            else await driverService.reorderDriversItems(rootId, order, runner.manager);
            expect(await itemRepo.findOneByOrFail({id: good.id})).toMatchObject({pos: 3});
            expect(await itemRepo.findOneByOrFail({id: bad.id})).toMatchObject({entityId: wrongRoot, pos: 99});
            const session = {profile: owner, auth: {user: owner.user!}} satisfies SessionLike;
            const scopedBefore = await snapshotMigrationDatabase(runner);
            const deleteForeignItem = model.type === 'packing' ? packingController.deletePackingItem(rootId, bad.id, session)
                : driversController.deleteDriversItem(rootId, bad.id, session);
            await expect(deleteForeignItem).rejects.toMatchObject({code: 'NOT_FOUND'});
            const deleteForeignAssignment = model.type === 'packing' ? packingController.deletePackingAssignment(rootId, String(foreign.id), session)
                : driversController.deleteDriversAssignment(rootId, String(foreign.id), session);
            await expect(deleteForeignAssignment).rejects.toMatchObject({name: 'RootIdentityScopeError'});
            expect(await snapshotMigrationDatabase(runner)).toEqual(scopedBefore);

            // Another actual Profile's assignment counts toward capacity without
            // becoming the current actor's selected membership/removal target.
            await assignmentRepo.update(own.id, {profile: {id: otherParticipant.id}});
            const before = await snapshotMigrationDatabase(runner);
            const lock = model.type === 'packing' ? packingService.withPackingAssignmentLock : driverService.withDriversAssignmentLock;
            await lock(good.id, profileId, async (_manager, item, existing, count) => {
                expect(item?.id).toBe(good.id);
                expect(existing).toBeNull();
                expect(count).toBe(1);
            });
            const removed = model.type === 'packing' ? await packingService.unassignPackingItem(good.id, profileId)
                : await driverService.unassignDriversItem(good.id, profileId);
            expect(removed).toBe(0);
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            await assignmentRepo.update(own.id, {profile: {id: profileId.toUpperCase()}});
            expect(model.type === 'packing' ? await packingService.unassignPackingItem(good.id, profileId)
                : await driverService.unassignDriversItem(good.id, profileId)).toBe(1);
            expect(await assignmentRepo.findOneByOrFail({id: foreign.id})).toMatchObject({entityId: wrongRoot, profileId});

        }
    }), 90_000);

    it.each([
        {type: 'event', table: 'events', create: (ownerId: string, _complete: TestVoidCallback) => eventService.createEventTx(ownerId,
                {title: 'New Event candidate', startDate: '2027-06-01', endDate: '2027-06-03'})},
        {type: 'activity', table: 'activity_plans', create: (ownerId: string, complete: TestVoidCallback) => activityService.createActivityPlanTx(
                ownerId, 'New Activity candidate', '', '2027-06-01', '2027-06-03', [{title: 'Uncommitted child', day: '2027-06-01', pos: 0}], undefined, undefined, complete)},
        {type: 'packing', table: 'packing_lists', create: (ownerId: string, _complete: TestVoidCallback) => packingService.createPackingListTx(
                ownerId, 'New Packing candidate', '', [{id: randomUUID(), title: 'Uncommitted child'}])},
        {type: 'drivers', table: 'drivers_lists', create: (ownerId: string, _complete: TestVoidCallback) => driverService.createDriversList(ownerId, 'New Drivers candidate', '')},
        {type: 'survey', table: 'surveys', create: (ownerId: string, _complete: TestVoidCallback) => surveyService.createSurveyTx(
                ownerId, 'New Survey candidate', '', [{weekday: 'MON', week: '1'}])},
    ] as const)('uses native primary-key rejection for generated $type collisions without changing stored evidence', withIntegrationDatabaseFixture(async ({type, table, create}) => {
        const owner = collisionOwner ??= await persistIntegrationProfile();
        const canonicalId = 'abcdef00-0000-4000-8000-000000000051';
        const retainedId = canonicalId;
        const repository = getRootRepository(AppDataSource.manager, type);
        const retained = {id: retainedId, title: 'Retained original Root', description: 'Preserved metadata', owner: {id: owner.id},
            startDate: '2027-06-01', endDate: '2027-06-03'};
        await repository.insert(retained);
        if (type === 'event' || type === 'packing') {

            // Preserve the actual existing default row when ordinary PK
            // enforcement rejects a second creation of that same generated ID.
            await admin.updatePerms(type, canonicalId, {public: 0});
            expect(await admin.getDefaultPerms(type, canonicalId)).toEqual({public: 0});
        }
        const evidenceTables = new Set([table, 'packing_items', 'drivers_items', 'activity_slots', 'survey_combinations',
            'entity_permissions', 'entity_admin_assignments']);
        const relevantTable = (name: string) => evidenceTables.has(name) || name.startsWith('permission_');
        const before = await snapshotMigrationDatabase(runner, relevantTable);
        let completed = false;

        // Control only external randomness. The real app generator, creator,
        // TypeORM queries, transaction, constraints and completion path remain intact.
        const random = vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValueOnce(canonicalId);
        const unexpectedWrites: string[] = [];
        const logger = AppDataSource.logger;
        const logQuery = logger.logQuery;
        const observed = vi.spyOn(logger, 'logQuery').mockImplementation((query, parameters, queryRunner) => {
            if (/^\s*(?:INSERT|UPDATE|DELETE|REPLACE|CREATE|ALTER|DROP|TRUNCATE)\b/i.test(query)) {
                const insert = /^\s*INSERT\s+INTO\s+(?:`[^`]+`\.)?`([^`]+)`/i.exec(query);

                // Only the real rejected root INSERT is expected. Catch any
                // update, child/default write or unrelated DDL outside that guard.
                if (insert?.[1] !== table) unexpectedWrites.push(query);
            }
            logQuery.call(logger, query, parameters, queryRunner);
        });
        try {
            try {
                await expect(create(owner.id, () => { completed = true; })).rejects.toMatchObject({name: 'QueryFailedError', driverError: {code: 'ER_DUP_ENTRY'}});
                expect(random).toHaveBeenCalledTimes(1);
                expect(completed).toBe(false);
            } finally {
                random.mockRestore();
            }
            if (type === 'packing') await expect(packingService.createPackingList(canonicalId, owner.id, 'Explicit collision', ''))
                .rejects.toMatchObject({name: 'QueryFailedError', driverError: {code: 'ER_DUP_ENTRY'}});
            if (type === 'activity') await expect(activityService.createActivityPlan(canonicalId, owner.id, 'Explicit collision', '', '2027-06-01', '2027-06-03'))
                .rejects.toMatchObject({name: 'QueryFailedError', driverError: {code: 'ER_DUP_ENTRY'}});
            expect(unexpectedWrites).toEqual([]);
            expect(await snapshotMigrationDatabase(runner, relevantTable)).toEqual(before);
        } finally {
            random.mockRestore();
            observed.mockRestore();
        }
        expect(await repository.findOneBy({id: canonicalId})).toMatchObject({id: retainedId, title: retained.title});
    }), 30_000);

    it('keeps generated Event identity and explicit owner authoritative over metadata fields', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const other = await persistIntegrationProfile();
        const existingId = await eventService.createEventTx(other.id, {title: 'Original Event', startDate: '2027-06-01', endDate: '2027-06-03'});
        const repository = AppDataSource.getRepository(Event);
        const before = await repository.findOneByOrFail({id: existingId});
        const id = await eventService.createEventTx(owner.id, {id: existingId, owner: other, title: 'Separate new Event',
            startDate: '2027-07-01', endDate: '2027-07-03'});
        expect(id).not.toBe(existingId);
        expect(await repository.findOneByOrFail({id})).toMatchObject({id, ownerId: owner.id, title: 'Separate new Event'});
        expect(await repository.findOneByOrFail({id: existingId})).toEqual(before);
    }), 30_000);

    it.each(['packing', 'drivers', 'activity'] as const)('persists the ordinary generated Event key through real $type creation', withIntegrationDatabaseFixture(async type => {
        const owner = await persistIntegrationProfile();
        const session = {profile: owner, auth: {user: owner.user!}} satisfies SessionLike;
        const event = await AppDataSource.getRepository(Event).save({owner: {id: owner.id}, title: 'Ordinary creation parent',
            startDate: '2027-06-01', endDate: '2027-06-03'});
        const input = {title: 'Created with actual parent', description: '', eventId: event.id,
            defaultPermissions: {public: 0, guest: 0, authenticated: 0, participant: 0}};

        // Exercise actual admission/controllers, creation, parent FK and defaults
        // on the declared schema without a wider physical-Root discovery promise.
        const created = type === 'packing' ? await packingController.createPackingList({...input, items: []}, undefined, session)
            : type === 'drivers' ? await driversController.createDriversList(input, undefined, session)
                : await activityController.createActivityPlan({...input, slots: [{id: randomUUID(), day: '2027-06-01', position: 0,
                        title: 'Initial activity', description: '', startTime: '09:00', endTime: '10:00', maxAssignees: 1}],
                    startDate: '2027-06-01', endDate: '2027-06-03'}, undefined, session);
        expect(await getRootRepository(AppDataSource.manager, type).createQueryBuilder('created')
            .select('created.event_id', 'eventId').where('created.id = :id', {id: created.id}).getRawOne()).toEqual({eventId: event.id});
        expect(await admin.getDefaultPerms(type, created.id)).toEqual(input.defaultPermissions);
    }), 30_000);

    it('reads nonempty Activity contexts, baselines and requirement pages on ordinary UUIDs', withIntegrationDatabaseFixture(async () => {
        const {participant, planId, slots, role, session} = await createActivityFixture();
        const physical = await buildPlanRecommendationContext(planId);
        expect(physical.slots.map(slot => slot.id)).toEqual(slots.map(slot => slot.id));
        expect(physical.participants).toEqual([expect.objectContaining({profileId: participant.id})]);
        expect(physical.existingAssignments[`profile:${participant.id}`]).toHaveLength(1);
        const baseline = await calculateBaselineRequirement(planId);
        expect(baseline).toMatchObject({feasible: true, totalRequiredShifts: 2});
        const analysis = await getActivityRequirementAnalysis(planId);
        expect(analysis.allRoles).toEqual([expect.objectContaining({id: role.id, title: 'Setup lead'})]);
        expect(analysis.calculation.assignedShiftCounts[`profile:${participant.id}`]).toBe(1);

        // The actual controller retains populated requirement sources when the
        // long plan's bounded page becomes read-only.
        await AppDataSource.getRepository(ActivityPlanRequirement).save({entity: {id: planId}, role: {id: role.id}, requiredShifts: 1});
        await AppDataSource.getRepository(ActivityPlan).update(planId, {endDate: '2037-06-03'});
        expect(await activityController.readActivityRequirements(planId, session, 1, 'roles'))
            .toMatchObject({paging: {readOnly: true, total: 1}, roleRequirements: [{roleId: String(role.id), requiredShifts: 1}]});
    }), 30_000);

    it('persists and reviews Activity recommendations on an ordinary generated UUID graph', withIntegrationDatabaseFixture(async () => {
        const {participant, planId, slots, session} = await createActivityFixture();
        await saveGeneratedRecommendations(planId, [{itemId: slots[1].id, profileId: participant.id, operation: 'ASSIGN', status: 'PENDING'}]);
        const [saved] = await recommendationService.getRecommendations(planId);
        expect(saved).toMatchObject({entityId: planId, status: 'PENDING', manual: false});
        expect((await getRecommendations(planId, session, false)).recommendations).toEqual([expect.objectContaining({id: saved.id})]);
        await updateRecommendations(planId, {recommendations: [{id: saved.id, itemId: slots[1].id, profileId: participant.id,
                operation: 'ASSIGN', status: 'APPROVED', manual: false}]}, session);
        expect(await recommendationService.getRecommendations(planId)).toEqual([expect.objectContaining({id: saved.id,
            entityId: planId, status: 'APPROVED'})]);
        await unassignActivityAssignmentRole(slots[0].id, participant.id);
        const context = await buildPlanRecommendationContext(planId);
        expect(context.existingAssignments[`profile:${participant.id}`] ?? []).toEqual([]);
        expect(context.existingRecommendations).toHaveLength(1);
    }), 30_000);

    it('keeps recommendation lifetime and both foreign endpoint refusals with ordinary UUIDs', withIntegrationDatabaseFixture(async () => {
        const {owner, participant, planId, slots, session} = await createActivityFixture();
        const repository = AppDataSource.getRepository(ActivityAssignmentRecommendation);
        const foreignPlanId = await activityService.createActivityPlanTx(owner.id, 'Foreign recommendation endpoint', '',
            '2027-06-01', '2027-06-03', [{title: 'Foreign plan slot', day: '2027-06-02', pos: 0,
                startTime: '11:00', endTime: '12:00', maxAssignees: 1}]);
        const [foreignSlot] = await activityService.getActivitySlotsFlat(foreignPlanId);
        const base = {item: {id: slots[1].id}, profile: {id: participant.id}, operation: 'ASSIGN' as const};
        const generated = await repository.save({...base, entity: {id: planId}, status: 'PENDING', manual: false});
        const manual = await repository.save({...base, entity: {id: planId}, status: 'PENDING', manual: true});
        const reviewed = await repository.save({...base, entity: {id: planId}, status: 'APPROVED', manual: false});
        const foreignPending = await repository.save({...base, entity: {id: foreignPlanId}, item: {id: foreignSlot.id}, status: 'PENDING', manual: false});
        const foreignReviewed = await repository.save({...base, entity: {id: foreignPlanId}, item: {id: foreignSlot.id}, status: 'APPROVED', manual: false});
        const retained = await repository.find({where: {id: In([foreignPending.id, foreignReviewed.id])}, order: {id: 'ASC'}});
        expect(retained.map(row => row.entityId)).toEqual([foreignPlanId, foreignPlanId]);
        const selected = [generated.id, manual.id, reviewed.id].sort();
        expect((await recommendationService.getRecommendations(planId)).map(row => row.id).sort()).toEqual(selected);
        expect((await recommendationService.getRecommendationsForPlans([planId])).map(row => row.id).sort()).toEqual(selected);
        expect(await recommendationService.getRecommendationsForPlans([])).toEqual([]);
        const context = await buildPlanRecommendationContext(planId);

        // Worker memory exposes the operation facts used by calculation.
        expect(context.existingRecommendations).toHaveLength(3);
        for (const [status, manual] of [['PENDING', false], ['PENDING', true], ['APPROVED', false]] as const) {
            expect(context.existingRecommendations).toContainEqual(expect.objectContaining({itemId: slots[1].id,
                profileId: participant.id, operation: 'ASSIGN', status, manual}));
        }

        for (const endpoint of ['item', 'sourceItem'] as const) {
            const crossPlan = await repository.save({...base, entity: {id: planId},
                item: {id: endpoint === 'item' ? foreignSlot.id : slots[1].id},
                sourceItem: endpoint === 'sourceItem' ? {id: foreignSlot.id} : null,
                status: 'PENDING', operation: endpoint === 'sourceItem' ? 'REASSIGN' : 'ASSIGN'});
            try {
                const before = await snapshotMigrationDatabase(runner);
                for (const read of [() => recommendationService.getRecommendations(planId),
                () => recommendationService.getRecommendationsForPlans([planId, foreignPlanId]),
                () => getRecommendations(planId, session, false)]) {
                    await expect(read()).rejects.toMatchObject({name: 'ActivityRecommendationScopeError'});
                }
                expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            } finally {
                await repository.delete(crossPlan.id);
            }
        }

        // Real generation owns only this Plan's generated pending rows. Manual/reviewed
        // history and actual foreign-Plan rows retain their independent lifetime.
        await saveGeneratedRecommendations(planId, []);
        expect(await repository.findOneBy({id: generated.id})).toBeNull();
        expect((await recommendationService.getRecommendations(planId)).map(row => row.id).sort())
            .toEqual([manual.id, reviewed.id].sort());
        await recommendationService.markRecommendationsApplied(planId, [manual.id, foreignPending.id]);
        expect(await repository.findOneByOrFail({id: manual.id})).toMatchObject({status: 'APPLIED', hidden: true});
        await recommendationService.markRecommendationsRejected(planId, [reviewed.id, foreignReviewed.id]);
        expect(await repository.findOneByOrFail({id: reviewed.id})).toMatchObject({status: 'REJECTED'});
        await recommendationService.deleteRecommendations(planId, [manual.id, foreignPending.id]);
        expect(await repository.findOneBy({id: manual.id})).toBeNull();
        await recommendationService.replaceRecommendations(planId, []);
        expect(await recommendationService.getRecommendations(planId)).toEqual([]);
        expect(await repository.find({where: {id: In([foreignPending.id, foreignReviewed.id])}, order: {id: 'ASC'}})).toEqual(retained);
    }), 30_000);

    it('keeps requirement configuration and both foreign reference refusals with ordinary UUIDs', withIntegrationDatabaseFixture(async () => {
        const {owner, participant, planId, role} = await createActivityFixture();
        const foreignPlanId = await activityService.createActivityPlanTx(owner.id, 'Foreign requirement role', '',
            '2027-06-01', '2027-06-03', [{title: 'Foreign role slot', day: '2027-06-02', pos: 0,
                startTime: '11:00', endTime: '12:00', maxAssignees: 1}]);
        const foreignPlan = await activityService.getActivityPlanById(foreignPlanId);
        const [foreignRole] = await addActivityRole(foreignPlan!, {name: 'Other plan role'});
        const roles = AppDataSource.getRepository(ActivityPlanRequirement);
        const overrides = AppDataSource.getRepository(ActivityPlanRequirementOverride);
        const stays = AppDataSource.getRepository(ActivityPlanStayRequirement);
        const requirement = await roles.save({entity: {id: planId}, role: {id: role.id}, requiredShifts: 1});
        const override = await overrides.save({entity: {id: planId}, profile: {id: participant.id}, role: {id: role.id}, requiredShifts: 2});
        const stay = await stays.save({entity: {id: planId}, stayDays: 1, requiredShifts: 1});
        const foreignRequirement = await roles.save({entity: {id: foreignPlanId}, role: {id: foreignRole.id}, requiredShifts: 99});
        const foreignOverride = await overrides.save({entity: {id: foreignPlanId}, profile: {id: owner.id}, role: {id: foreignRole.id}, requiredShifts: 99});
        const foreignStay = await stays.save({entity: {id: foreignPlanId}, stayDays: 2, requiredShifts: 99});
        const retained = {
            role: await roles.findOneByOrFail({id: foreignRequirement.id}), override: await overrides.findOneByOrFail({id: foreignOverride.id}),
            stay: await stays.findOneByOrFail({id: foreignStay.id}),
        };
        expect([retained.role.entityId, retained.override.entityId, retained.stay.entityId]).toEqual([foreignPlanId, foreignPlanId, foreignPlanId]);
        expect(await requirementService.getRequirementPage(planId, 'roles', 1))
            .toMatchObject({total: 1, roleRequirements: [{id: requirement.id}]});
        expect(await requirementService.getRequirementPage(planId, 'overrides', 1))
            .toMatchObject({total: 1, overrides: [{id: override.id}]});
        expect(await requirementService.getRequirementPage(planId, 'stays', 1))
            .toMatchObject({total: 1, stayRequirements: [{id: stay.id}]});
        expect(await requirementService.getRequirementConfiguration(planId))
            .toMatchObject({plan: {id: planId}, roleRequirements: [{id: requirement.id}], overrides: [{id: override.id}],
                stayRequirements: [{id: stay.id}]});
        expect(await requirementService.getRequirementConfiguration(planId, AppDataSource.manager, false))
            .toMatchObject({stayRequirements: []});
        expect((await getActivityRequirementAnalysis(planId)).requirementConfig)
            .toMatchObject({roleRequirements: [{id: requirement.id}], overrides: [{id: override.id}], stayRequirements: [{id: stay.id}]});

        {
            const crossRole = await roles.save({entity: {id: planId}, role: {id: foreignRole.id}, requiredShifts: 1});
            try {
                const crossRoleBefore = await snapshotMigrationDatabase(runner);
                await expect(requirementService.getRequirementPage(planId, 'roles', 1)).rejects.toMatchObject({name: 'ActivityRequirementScopeError'});
                await expect(requirementService.getRequirementConfiguration(planId)).rejects.toMatchObject({name: 'ActivityRequirementScopeError'});
                await expect(getActivityRequirementAnalysis(planId)).rejects.toMatchObject({name: 'ActivityRequirementScopeError'});
                expect(await snapshotMigrationDatabase(runner)).toEqual(crossRoleBefore);
            } finally {
                await roles.delete(crossRole.id);
            }
        }
        {
            const crossOverride = await overrides.save({entity: {id: planId}, profile: {id: owner.id},
                role: {id: foreignRole.id}, requiredShifts: 1});
            try {
                const crossOverrideBefore = await snapshotMigrationDatabase(runner);
                await expect(requirementService.getRequirementPage(planId, 'overrides', 1)).rejects.toMatchObject({name: 'ActivityRequirementScopeError'});
                await expect(requirementService.getRequirementConfiguration(planId)).rejects.toMatchObject({name: 'ActivityRequirementScopeError'});
                expect(await snapshotMigrationDatabase(runner)).toEqual(crossOverrideBefore);
            } finally {
                await overrides.delete(crossOverride.id);
            }
        }

        await requirementService.replaceRequirements(planId, [{roleId: role.id, requiredShifts: 2}],
            [{id: override.id, profileId: participant.id, roleId: role.id, requiredShifts: 3}], {generalRequiredShifts: 2},
            [{stayDays: 1, requiredShifts: 2}], undefined, 1);
        expect(await requirementService.getRequirementConfiguration(planId))
            .toMatchObject({plan: {generalRequiredShifts: 2}, roleRequirements: [{requiredShifts: 2}],
                overrides: [{id: override.id, requiredShifts: 3}], stayRequirements: [{stayDays: 1, requiredShifts: 2}]});
        await requirementService.replaceRoleRequirements(planId, []);
        await requirementService.replaceRequirementOverrides(planId, []);

        // A plan with no optional child rows remains a real settings row;
        // another Plan's rows cannot make either LEFT JOIN mandatory.
        expect(await requirementService.getRequirementConfiguration(planId))
            .toMatchObject({plan: {id: planId}, roleRequirements: [], overrides: []});
        expect(await requirementService.getRequirementPage(planId, 'roles', 1)).toMatchObject({total: 0, roleRequirements: []});
        const generalOverride = await overrides.save({entity: {id: planId}, profile: {id: participant.id}, role: null, requiredShifts: 1});
        expect(await requirementService.getRequirementConfiguration(planId))
            .toMatchObject({overrides: [{id: generalOverride.id, role: null, requiredShifts: 1}]});
        expect(await roles.findOneByOrFail({id: foreignRequirement.id})).toEqual(retained.role);
        expect(await overrides.findOneByOrFail({id: foreignOverride.id})).toEqual(retained.override);
        expect(await stays.findOneByOrFail({id: foreignStay.id})).toEqual(retained.stay);
    }), 30_000);

    it('enforces shared-parent containment with ordinary UUID rows and valid foreign keys', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        for (const model of listIdentityCases) {
            const roots = getRootRepository(AppDataSource.manager, model.type);
            const left = await roots.save({id: randomUUID(), title: 'Assignment parent', owner: {id: owner.id}});
            const right = await roots.save({id: randomUUID(), title: 'Item parent', owner: {id: owner.id}});
            const item = await AppDataSource.getRepository<PackingItem | DriversItem>(model.item).save({id: randomUUID(),
                entity: {id: right.id}, profile: {id: owner.id}, title: 'Other parent item', pos: 0, maxAssignees: 1});
            const assignment = await AppDataSource.getRepository<PackingAssignment | DriversAssignment>(model.assignment)
                .save({entity: {id: left.id}, item: {id: item.id}, profile: {id: owner.id}});
            const before = await snapshotMigrationDatabase(runner);
            await AppDataSource.transaction(async manager => {
                const locked = await getLockedListAssignment(model.type, manager, item.id, owner.id);
                expect(locked.item?.id).toBe(item.id);
                expect(locked.existing).toBeNull();
                expect(locked.count).toBe(0);
            });
            const readAssignment = model.type === 'packing' ? packingService.getPackingAssignmentById : driverService.getDriversAssignmentById;
            await expect(readAssignment(assignment.id)).rejects.toMatchObject({name: 'RootIdentityScopeError'});
            const counts = model.type === 'packing' ? await packingService.getPackingAssignmentCounts(right.id)
                : await driverService.getDriversAssignmentCounts(right.id);
            expect(counts).toEqual({});
            const remove = model.type === 'packing' ? packingService.unassignPackingItem : driverService.unassignDriversItem;
            expect(await remove(item.id, owner.id)).toBe(0);
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        }

        const planId = await activityService.createActivityPlanTx(owner.id, 'Assignment plan', '', '2027-06-01', '2027-06-03', []);
        const otherPlanId = await activityService.createActivityPlanTx(owner.id, 'Slot and role plan', '', '2027-06-01', '2027-06-03', []);
        const slots = AppDataSource.getRepository(ActivitySlot);
        const ownSlot = await slots.save({id: randomUUID(), entity: {id: planId}, profile: {id: owner.id},
            title: 'Own-plan slot', day: '2027-06-01', pos: 0});
        const otherSlot = await slots.save({id: randomUUID(), entity: {id: otherPlanId}, profile: {id: owner.id},
            title: 'Other-plan slot', day: '2027-06-01', pos: 0});
        const assignments = AppDataSource.getRepository(ActivityAssignment);
        const crossSlot = await assignments.save({entity: {id: planId}, item: {id: otherSlot.id}, profile: {id: owner.id}});
        const ownAssignment = await assignments.save({entity: {id: planId}, item: {id: ownSlot.id}, profile: {id: owner.id}});
        const otherRole = await AppDataSource.getRepository(ActivityRole).save({entity: {id: otherPlanId}, title: 'Other-plan role', isDefault: false});
        await AppDataSource.getRepository(ActivityAssignmentRole).save({assignment: {id: ownAssignment.id}, role: {id: otherRole.id}});
        await AppDataSource.getRepository(ActivityPlanRequirement).save({entity: {id: planId}, role: {id: otherRole.id}, requiredShifts: 1});
        await AppDataSource.getRepository(ActivityAssignmentRecommendation).save({entity: {id: planId}, item: {id: otherSlot.id},
            profile: {id: owner.id}, status: 'PENDING', operation: 'ASSIGN'});
        const before = await snapshotMigrationDatabase(runner);
        await expect(activityService.getActivitySlotAssignmentById(crossSlot.id)).rejects.toMatchObject({name: 'RootIdentityScopeError'});
        await expect(AppDataSource.transaction(async manager => {
            await activityService.lockActivityPlan(manager, planId);
            return activityService.getLockedPlanAssignments(manager, planId);
        })).rejects.toMatchObject({name: 'RootIdentityScopeError'});
        await expect(requirementService.getRequirementPage(planId, 'roles', 1)).rejects.toMatchObject({name: 'ActivityRequirementScopeError'});
        await expect(recommendationService.getRecommendations(planId)).rejects.toMatchObject({name: 'ActivityRecommendationScopeError'});
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    }), 30_000);
});
