/**
 * Exercises ordinary generated UUID graphs through real List, Event, Activity and Survey persistence and native feature owners.
 * Cases distinguish uppercase request spelling from stored root/FK identity, detached calculation memory from warning sources,
 * and valid independent FKs from the stricter shared-parent containment required by assignments, recommendations and requirements.
 * Five creator probes retain actual native primary-key rejection without replacing existing metadata or writing children/defaults.
 * The two single-value uppercase matrices run only their declared true variant; other cases exercise their explicit ordinary inputs.
 * Guarded schema setup retains one snapshot runner, Activity fixtures cache their two actor Profiles and collision cases cache one owner,
 * while cases create their actual related roots. Tracked work drains before runner/datasource teardown; no historical encoding,
 * HTTP Session middleware, browser workflow or normalized permission cutover is installed by this file.
 */

import {generateUniqueId} from '../../src/backend/modules/lib/identity/generation';
import type {TestVoidCallback} from '../../src/types/tests/TestTypes';
import type {TestUuidOrmParent, TestUuidOrmChild, TestUuidOrmDetail, TestUuidOrmTag} from '../../src/types/tests/TestDomainTypes';
import type {QueryRunner} from 'typeorm';
import type {PermissionResourceReference, SessionLike} from '../../src/types/server/PermissionTypes';
import {randomUUID} from 'node:crypto';
import {DataSource, EntitySchema, In} from 'typeorm';
import {UUID_COLUMN_OPTIONS} from '../../src/backend/modules/database/utils/uuidColumns';
import {Guest} from '../../src/backend/modules/database/entities/user/Guest';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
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
import * as admin from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {PERMISSION_MAX_COMPILED_BYTES} from '../../src/backend/modules/permissions/evaluation/compilation';
import {ensurePermissionPolicy, writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import * as activityService from '../../src/backend/modules/database/services/activity/ActivityService';
import * as driverService from '../../src/backend/modules/database/services/lists/DriverService';
import * as eventService from '../../src/backend/modules/database/services/event/EventService';
import * as packingService from '../../src/backend/modules/database/services/lists/PackingService';
import {getLockedListAssignment} from '../../src/backend/modules/database/services/lists/ListService';
import * as surveyService from '../../src/backend/modules/database/services/SurveyService';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import * as activityController from '../../src/backend/controller/activityController';
import * as surveyController from '../../src/backend/controller/surveyController';
import {createPreparedActivity, createPreparedDrivers, createPreparedPacking, readPreparedCreationContext,
    readPreparedDuplicate} from '../../src/backend/controller/entity/creation';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {readPermissionListActionView, readPermissionListOrderBaseline} from '../../src/backend/modules/lists/reading';
import {createPermissionListItem, deletePermissionListAssignment, deletePermissionListItem, reorderPermissionListItems}
    from '../../src/backend/modules/lists/management/itemCommands';
import {
    buildLinkedPlanContext, buildPlanRecommendationContext, saveGeneratedRecommendations,
} from '../../src/backend/modules/activity/allocation/autoAssignment';
import {
    calculateBaselineRequirement, getActivityRequirementAnalysis,
} from '../../src/backend/modules/activity/participation/requirements';
import {collectAssignmentWarnings, toAssignmentCandidate} from '../../src/backend/modules/activity/participation/availability';
import {fingerprintRecommendationContext} from '../../src/backend/modules/activity/recommendations/recommendationFingerprint';
import {
    addActivityRole, assignActivityAssignmentRole, unassignActivityAssignmentRole,
} from '../../src/backend/modules/activity/participation/slots';
import {getRecommendations, updateRecommendations} from '../../src/backend/modules/activity/recommendations/recommendations';
import * as recommendationService from '../../src/backend/modules/database/services/activity/ActivityRecommendationService';
import * as userService from '../../src/backend/modules/database/services/UserService';
import * as requirementService from '../../src/backend/modules/database/services/activity/ActivityRequirementService';
import {persistIntegrationPermissionSession, persistIntegrationProfile, registerEventAttendance} from '../keywords/coreDomainKeywords';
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

/**
 * Persist separate owner and participant accounts for the compatible ordinary Activity fixture cohort.
 * Return their actual saved Profiles without creating Event attendance, a plan or a request Session.
 * createActivityFixture caches this returned pair, so these actors are deliberately shared even though each use creates fresh related roots.
 */
async function createActivityActors() {

    // Persist two distinct real identities before the compatible Activity fixture caches their returned pair.
    return {owner: await persistIntegrationProfile(), participant: await persistIntegrationProfile()};
}
let sharedActivityActors: Awaited<ReturnType<typeof createActivityActors>> | undefined;
let collisionOwner: Awaited<ReturnType<typeof persistIntegrationProfile>> | undefined;

/**
 * Create a fresh generated-UUID Event and two-slot Activity graph under the cached owner/participant pair.
 * Register the actual participant for the Event, save their first slot assignment and add one genuine named Setup lead role.
 * Return loaded slots, saved role/root identities and a plain native controller actor input; the owner receives no manufactured attendance.
 * The initialized schema and retained snapshot runner belong to the suite, while each invocation owns these new Event/plan rows.
 */
async function createActivityFixture() {

    // Reuse only the explicitly cached actors; this invocation still creates a new Event, attendance and Activity root graph.
    const {owner, participant} = sharedActivityActors ??= await createActivityActors();
    const eventId = await eventService.createEventTx(owner.id, {title: 'Activity source Event', startDate: '2027-06-01', endDate: '2027-06-03'});
    await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
    const planId = await activityService.createActivityPlanTx(owner.id, 'Activity source', '', '2027-06-01', '2027-06-03', [
        {title: 'Saved commitment', day: '2027-06-01', pos: 0, startTime: '09:00', endTime: '10:00', maxAssignees: 1},
        {title: 'Proposed commitment', day: '2027-06-02', pos: 1, startTime: '09:00', endTime: '10:00', maxAssignees: 1},
    ], eventId);

    // Load actual generated slots and persist the participant's first whole-slot membership before adding a named role.
    const slots = await activityService.getActivitySlotsFlat(planId);
    await assignActivityAssignmentRole(slots[0].id, participant.id);

    // The role list deliberately excludes the automatic default signup role.
    // Seed a real named role so the source comparison proves that list is populated.
    const plan = await activityService.getActivityPlanById(planId);
    const [role] = await addActivityRole(plan!, {name: 'Setup lead'});
    return {owner, participant, planId, slots, role, eventId, session: {profile: owner, auth: {user: owner.user!}} satisfies SessionLike};
}

describe('canonical UUID permission and domain workflows',

    /**
     * Register ordinary UUID spelling, shared-parent containment and creator-collision scenarios over actual persistence.
     * Native controller reads/writes and Activity calculation/requirement owners retain their real admission and storage behavior.
     * The suite shares schema/snapshot lifetime plus explicit compatible actor caches, while each scenario prepares its actual roots and saved evidence.
     * The definition neither installs historical text encoding nor provides an alternate identity resolver, permission evaluator or HTTP transport.
     */
    () => {
        beforeAll(

            /**
             * Drain earlier registered work before invoking the named schema/runner preparation through the shared fixture tracker.
             * Await its actual completion under the original 300 second hook budget before any UUID graph is created.
             * This hook creates no case actor and does not substitute database queries or initialize a historical migration predecessor.
             */
            async () => {
                await drainIntegrationDatabaseFixtures();
                await withIntegrationDatabaseFixture(

                    /**
                     * Initialize the guarded disposable schema and connect the suite-owned QueryRunner used by exact migration snapshots.
                     * The outer hook registers this full asynchronous preparation under its unchanged 300 second budget.
                     * Create no actor or root here: later ordinary cases persist them, with only the explicit Activity/collision actor caches shared.
                     * No historical column/FK rewrite or migration is applied by this preparation callback.
                     */
                    async function prepareOwnedFixture() {

                        // Share the ordinary schema; cases create their roots while the
                        // compatible Activity/collision cohorts explicitly cache their actors.
                        await initializeIntegrationDatabase();

                        // Retain one connected QueryRunner for complete real database snapshots across ordinary-schema scenarios.
                        runner = AppDataSource.createQueryRunner();
                        await runner.connect();

                    })();
            }, 300_000);

        // Cases create their roots; compatible Activity/collision actors are cached.
        // Keep prior rows as isolation sentinels rather than clearing the whole schema.
        beforeEach(drainIntegrationDatabaseFixtures);
        afterEach(drainIntegrationDatabaseFixtures);
        afterAll(

            /**
             * Drain all registered UUID scenarios before attempting release of the suite's retained snapshot QueryRunner and closing the datasource.
             * The existing calls remain sequential: a release rejection can skip datasource closure and is not converted into success.
             * Cases retain their own temporary spy restoration; no schema truncation, historical encoding restoration or new cancellation is introduced here.
             */
            async () => {
                await drainIntegrationDatabaseFixtures();

                // Attempt release of the retained snapshot runner after registered cases settle; datasource closure remains the next existing sequential step.
                if (runner && !runner.isReleased) await runner.release();
                await closeIntegrationDatabase();
            });

        /**
         * Real creator returns preserve typed defaults, timestamps and their finite RelationId projections
         * after explicit INSERT on either engine. Subsequent ordinary reads exercise owning/inverse one-to-one.
         */
        it('[mysql] preserves creator defaults and Profile RelationIds with ordinary UUID strings', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const guest = await userService.createGuest('Canonical UUID guest');
            expect(guest.id).toMatch(/^[0-9a-f-]{36}$/);
            expect(guest.profile.guestId).toBe(guest.id);
            expect(guest.profile.guest?.id).toBe(guest.id);
            expect(guest.profile.defaultForOwner).toBe(true);
            expect(guest.profile.migrationToken).toBeNull();
            expect(guest.profile.migrationTokenExpiration).toBeNull();
            expect(guest.track.createdAt).toBeInstanceOf(Date);
            expect(guest.profile.track.updatedAt).toBeInstanceOf(Date);
            const storedGuest = await AppDataSource.getRepository(Guest).findOneOrFail({where: {id: guest.id}, relations: {profile: true}});
            const storedProfile = await AppDataSource.getRepository(Profile).findOneOrFail({where: {id: guest.profile.id}, relations: {guest: true}});
            expect(storedGuest.profile.id).toBe(guest.profile.id);
            expect(storedProfile.guestId).toBe(guest.id);
            expect(storedProfile.guest!.id).toBe(guest.id);

            // An additional account Profile retains the native false default as an actual boolean.
            const additional = await userService.createProfile(owner.user!.id, 'Canonical additional Profile');
            expect(additional.userId).toBe(owner.user!.id);
            expect(additional.user?.id).toBe(owner.user!.id);
            expect(additional.defaultForOwner).toBe(false);
            expect(additional.track.createdAt).toBeInstanceOf(Date);
            expect(additional.migrationToken).toBeNull();
            const planId = await activityService.createActivityPlanTx(owner.id, 'Canonical text owner', '', '2027-06-01', '2027-06-03', []);
            const field = await activityService.createActivityPlanTextField(planId.toUpperCase(), 'Shared field', 'Saved text');
            expect(field.entityId).toBe(planId);
            expect(field.entity.id).toBe(planId);
            expect(field.track.createdAt).toBeInstanceOf(Date);
        }), 30_000);

        /**
         * Controller allocation occurs before DBAL creation. A controlled random candidate colliding with a
         * real item must be rejected by INSERT, without modifying that item, its root or permission rows.
         */
        it.each(['packing', 'drivers'] as const)('[mysql] rejects controller-allocated %s item collisions', withIntegrationDatabaseFixture(async type => {
            const owner = await persistIntegrationProfile();
            const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
            const rootId = randomUUID();
            if (type === 'packing') await packingService.createPackingList(rootId, owner.id, 'Collision list', '');
            else await driverService.createDriversList(owner.id, 'Collision list', '', undefined, null, rootId);
            const id = randomUUID();
            const repository = AppDataSource.getRepository<PackingItem | DriversItem>(type === 'packing' ? PackingItem : DriversItem);
            await repository.insert({id, title: 'Keep existing offer', entity: {id: rootId}, profile: {id: owner.id}, pos: 0, maxAssignees: 1});
            const before = await snapshotMigrationDatabase(runner);
            const random = vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValueOnce(id);
            try {
                const operation = type === 'packing'
                    ? createPermissionListItem('packing', rootId, {title: 'Must not replace', description: null, maxAssignees: 2, requiredByAll: false}, admission)
                    : createPermissionListItem('drivers', rootId, {title: 'Must not replace', description: null, maxAssignees: 2}, admission);
                await expect(operation).rejects.toMatchObject({name: 'QueryFailedError', driverError: {code: 'ER_DUP_ENTRY'}});
                expect(random).toHaveBeenCalledTimes(1);
            } finally { random.mockRestore(); }
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        }), 30_000);

        /**
         * Real mixed recommendation updates and full replacements cannot turn a candidate collision into an
         * existing-row overwrite. Both failures must preserve the complete original recommendation rows.
         */
        it('[mysql] rolls mixed candidate and foreign replacement collisions back atomically', withIntegrationDatabaseFixture(async () => {
            const {owner, participant, planId, slots} = await createActivityFixture();
            const candidate = randomUUID();
            const before = await snapshotMigrationDatabase(runner, name => name === 'activity_assignment_recommendations');
            const random = vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValueOnce(candidate);
            try {
                await expect(recommendationService.saveRecommendations(planId, [
                    {id: candidate, itemId: slots[1].id, profileId: participant.id, status: 'APPROVED'},
                    {itemId: slots[1].id, profileId: participant.id, status: 'PENDING'},
                ])).rejects.toMatchObject({name: 'QueryFailedError', driverError: {code: 'ER_DUP_ENTRY'}});
                expect(random).toHaveBeenCalledTimes(1);
            } finally { random.mockRestore(); }
            expect(await snapshotMigrationDatabase(runner, name => name === 'activity_assignment_recommendations')).toEqual(before);

            // A replacement may preserve this plan's IDs, but may never update another plan's row.
            const foreign = await activityService.createActivityPlanTx(owner.id, 'Foreign replacement', '', '2027-06-01', '2027-06-03',
                [{title: 'Foreign slot', day: '2027-06-01', pos: 0}]);
            const [foreignSlot] = await activityService.getActivitySlotsFlat(foreign);
            await recommendationService.saveRecommendations(foreign, [{itemId: foreignSlot.id, profileId: participant.id}]);
            const [foreignRow] = await recommendationService.getRecommendations(foreign);
            await recommendationService.saveRecommendations(planId, [{itemId: slots[1].id, profileId: participant.id}]);
            const retained = await snapshotMigrationDatabase(runner, name => name === 'activity_assignment_recommendations');
            await expect(recommendationService.replaceRecommendations(planId, [{id: foreignRow.id,
                itemId: slots[1].id, profileId: participant.id}]))
                .rejects.toMatchObject({name: 'QueryFailedError', driverError: {code: 'ER_DUP_ENTRY'}});
            expect(await snapshotMigrationDatabase(runner, name => name === 'activity_assignment_recommendations')).toEqual(retained);
        }), 30_000);

        /**
         * Exercise the current policy writers with uppercase root and Profile aliases. Empty Personal and audience
         * headers remain distinct from absence, and an unsupported item or malformed UUID cannot write a policy.
         * The existing item stays under its actual parent throughout the case.
         */
        it('[mysql] retains canonical policy identities and refuses malformed or item targets', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const subject = await persistIntegrationProfile();
            const itemId = randomUUID();
            const rootId = await packingService.createPackingListTx(owner.id, 'Canonical policy targets', '', [{id: itemId, title: 'UUID target'}]);
            const resource = {resourceType: 'packing', resourceId: rootId} as const;
            const alias = {...resource, resourceId: rootId.toUpperCase()};
            const subjectAlias = subject.id.toUpperCase();
            const personal = {kind: 'personal', profileId: subjectAlias} as const;
            const everyone = {kind: 'audience', audience: 'everyone'} as const;
            const guest = {kind: 'audience', audience: 'guest'} as const;
            const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;

            // Compare canonical evidence after both an initial write and reverting the explicit cell on the same header.
            const header = await admin.withLockedPermissionWrite(alias, [subjectAlias], async manager => {
                await writePermissionDecisions(manager, alias, personal, [read]);
                const existing = await ensurePermissionPolicy(manager, alias, personal);
                const allowed = await admin.readCurrentPermissionAccess(manager, alias, PERMISSION_MAX_COMPILED_BYTES);
                expect(allowed.personal).toMatchObject([{id: existing.id, target: {kind: 'personal', profileId: subject.id}, decisions: [read]}]);
                await writePermissionDecisions(manager, alias, personal, [{...read, value: 'inherit'}]);
                await ensurePermissionPolicy(manager, alias, everyone);
                await writePermissionDecisions(manager, alias, guest, [read]);
                return existing;
            });
            const [current] = await admin.readPermissionAccess([resource], PERMISSION_MAX_COMPILED_BYTES);
            expect(current).toMatchObject({resource, personal: [
                {id: header.id, target: {kind: 'personal', profileId: subject.id}, decisions: []},
            ]});
            expect(await AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail({id: header.id}))
                .toMatchObject({...resource, profileId: subject.id});
            expect(current!.audiences).toHaveLength(2);
            expect(current!.audiences).toEqual(expect.arrayContaining([
                expect.objectContaining({target: everyone, decisions: []}),
                expect.objectContaining({target: guest, decisions: [read]}),
            ]));

            const before = await snapshotMigrationDatabase(runner);
            await expect(async () => admin.withLockedPermissionWrite(alias, ['malformed-profile'], manager =>
                writePermissionDecisions(manager, alias, {...personal, profileId: 'malformed-profile'}, [read]))).rejects.toBeInstanceOf(TypeError);
            const malformed = {...resource, resourceId: rootId + '\n'};
            await expect(async () => admin.withLockedPermissionWrite(malformed, [], manager =>
                writePermissionDecisions(manager, malformed, everyone, [read]))).rejects.toBeInstanceOf(TypeError);
            const item = {resourceType: 'packingItem' as PermissionResourceReference['resourceType'], resourceId: itemId};
            await expect(async () => admin.withLockedPermissionWrite(item, [subjectAlias], manager =>
                writePermissionDecisions(manager, item, personal, [read]))).rejects.toBeInstanceOf(TypeError);
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);

            await admin.withLockedPermissionWrite(alias, [subjectAlias], manager => admin.removePermissionPolicy(manager, alias, personal));
            const [remaining] = await admin.readPermissionAccess([resource], PERMISSION_MAX_COMPILED_BYTES);
            expect(remaining).toMatchObject({resource, personal: [], audiences: current!.audiences});
            expect(await AppDataSource.getRepository(PackingItem).findOneByOrFail({id: itemId})).toMatchObject({entityId: rootId, title: 'UUID target'});
        }), 30_000);

        /**
         * Use ordinary shared UUID columns with real owning/inverse one-to-one, many-to-one, lazy
         * one-to-many and eager/inverse many-to-many metadata. Extra tables exist only in this guarded
         * disposable schema and are removed in FK order before the fixture source closes.
         */
        it('[mysql] round-trips ordinary UUID strings through every relation cardinality', withIntegrationDatabaseFixture(async () => {
            const database = process.env.TEST_DB_NAME ?? '';
            if (!/test/i.test(database) || AppDataSource.options.database !== database) throw new Error('UUID ORM fixture requires the selected disposable database');
            const parent = new EntitySchema<TestUuidOrmParent>({name: 'UuidOrmParent', tableName: 'uuid_orm_fixture_parents',
                columns: {id: {...UUID_COLUMN_OPTIONS, primary: true}, label: {type: 'varchar', length: 32}},
                relations: {
                    children: {type: 'one-to-many', target: 'UuidOrmChild', inverseSide: 'parent', lazy: true},
                    detail: {type: 'one-to-one', target: 'UuidOrmDetail', inverseSide: 'parent'},
                    tags: {type: 'many-to-many', target: 'UuidOrmTag', inverseSide: 'parents', eager: true,
                        joinTable: {name: 'uuid_orm_fixture_parent_tags'}, onDelete: 'CASCADE'},
                },
                relationIds: {childIds: {relationName: 'children'}, detailId: {relationName: 'detail'}, tagIds: {relationName: 'tags'}},
            });
            const child = new EntitySchema<TestUuidOrmChild>({name: 'UuidOrmChild', tableName: 'uuid_orm_fixture_children',
                columns: {id: {...UUID_COLUMN_OPTIONS, primary: true}},
                relations: {parent: {type: 'many-to-one', target: 'UuidOrmParent', inverseSide: 'children',
                    nullable: true, joinColumn: {name: 'parent_id'}, onDelete: 'SET NULL'}},
                relationIds: {parentId: {relationName: 'parent'}},
            });
            const detail = new EntitySchema<TestUuidOrmDetail>({name: 'UuidOrmDetail', tableName: 'uuid_orm_fixture_details',
                columns: {id: {...UUID_COLUMN_OPTIONS, primary: true}},
                relations: {parent: {type: 'one-to-one', target: 'UuidOrmParent', inverseSide: 'detail',
                    nullable: false, joinColumn: {name: 'parent_id'}, onDelete: 'CASCADE'}},
                relationIds: {parentId: {relationName: 'parent'}},
            });
            const tag = new EntitySchema<TestUuidOrmTag>({name: 'UuidOrmTag', tableName: 'uuid_orm_fixture_tags',
                columns: {id: {...UUID_COLUMN_OPTIONS, primary: true}},
                relations: {parents: {type: 'many-to-many', target: 'UuidOrmParent', inverseSide: 'tags', lazy: true, onDelete: 'CASCADE'}},
                relationIds: {parentIds: {relationName: 'parents'}},
            });
            const source = new DataSource({...AppDataSource.options, entities: [parent, child, detail, tag],
                migrations: [], subscribers: [], synchronize: false, dropSchema: false});
            const owned = ['uuid_orm_fixture_parent_tags', 'uuid_orm_fixture_details', 'uuid_orm_fixture_children',
                'uuid_orm_fixture_tags', 'uuid_orm_fixture_parents'];
            let fixtureRunner: QueryRunner | undefined;
            let ownsTables = false;
            try {
                await source.initialize();
                fixtureRunner = source.createQueryRunner();
                await fixtureRunner.connect();
                if (await fixtureRunner.getCurrentDatabase() !== database) throw new Error('UUID ORM fixture database changed');
                for (const table of owned) {
                    if (await fixtureRunner.hasTable(table)) throw new Error('UUID ORM fixture refuses a pre-existing table');
                }

                // All owned names were absent and the selected target is verified before schema writes.
                ownsTables = true;
                await source.synchronize();
                const parents = source.getRepository(parent);
                const children = source.getRepository(child);
                const details = source.getRepository(detail);
                const tags = source.getRepository(tag);
                const parentId = generateUniqueId();
                const childId = generateUniqueId();
                const detailId = generateUniqueId();
                const nil = '00000000-0000-0000-0000-000000000000';
                const allOnes = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
                await parents.insert({id: parentId, label: 'Inserted'});
                await parents.save({id: parentId, label: 'Saved existing'});
                await parents.update(parentId, {label: 'Updated existing'});
                await parents.upsert({id: parentId, label: 'Upsert existing'}, ['id']);
                await children.insert({id: childId});
                await details.insert({id: detailId, parent: {id: parentId}});
                await tags.insert([{id: nil}, {id: allOnes}]);

                // Relation commands consume the same canonical strings as entity and raw reads.
                await source.createQueryBuilder().relation(child, 'parent').of(childId).set(parentId);
                await source.createQueryBuilder().relation(parent, 'tags').of(parentId).add([nil, allOnes]);
                const loaded = await parents.findOneByOrFail({id: parentId});
                expect(loaded).toMatchObject({id: parentId, label: 'Upsert existing', childIds: [childId], detailId});
                expect(loaded.tagIds).toEqual(expect.arrayContaining([nil, allOnes]));
                expect(loaded.tags).toHaveLength(2);
                expect(await loaded.children).toMatchObject([{id: childId, parentId}]);
                const loadedTag = await tags.findOneByOrFail({id: nil});
                expect(loadedTag.parentIds).toEqual([parentId]);
                expect(await loadedTag.parents).toMatchObject([{id: parentId}]);
                expect(await details.findOneByOrFail({id: detailId})).toMatchObject({id: detailId, parentId});
                expect(await children.createQueryBuilder('child').select('child.parent_id', 'parentId').where({id: childId}).getRawOne())
                    .toEqual({parentId});
                const relationIds = await parents.createQueryBuilder('parent').loadAllRelationIds().where({id: parentId}).getOneOrFail();
                expect(relationIds.tags).toEqual(expect.arrayContaining([nil, allOnes]));
                expect(await relationIds.children).toEqual([childId]);
                expect(await parents.createQueryBuilder('parent').leftJoinAndSelect('parent.detail', 'detail').where({id: parentId}).getOneOrFail())
                    .toMatchObject({id: parentId, detail: {id: detailId, parentId}});

                // Native unique/FK failures remain real failures; nullable relation edits retain SQL NULL.
                await expect(parents.insert({id: parentId, label: 'Must not replace'})).rejects.toMatchObject({name: 'QueryFailedError'});
                await expect(children.insert({id: generateUniqueId(), parent: {id: generateUniqueId()}})).rejects.toMatchObject({name: 'QueryFailedError'});
                await source.createQueryBuilder().relation(child, 'parent').of(childId).set(null);
                expect(await children.findOneByOrFail({id: childId})).toMatchObject({parentId: null});
                await source.createQueryBuilder().relation(parent, 'tags').of(parentId).remove(allOnes);
                expect(await source.createQueryBuilder().relation(parent, 'tags').of(parentId).loadMany()).toMatchObject([{id: nil}]);
                await parents.delete(parentId);
                expect(await details.findOneBy({id: detailId})).toBeNull();
                expect(await tags.findOneBy({id: nil})).not.toBeNull();
            } finally {

                // Await each actual owned writer before removing only the admitted finite table set.
                try {
                    if (ownsTables && fixtureRunner && !fixtureRunner.isReleased) {
                        for (const table of owned) await fixtureRunner.dropTable(table, true);
                    }
                } finally {
                    try { if (fixtureRunner && !fixtureRunner.isReleased) await fixtureRunner.release(); }
                    finally { if (source.isInitialized) await source.destroy(); }
                }
            }
        }), 30_000);

        /**
         * Run the single declared uppercase=true variant for both real Packing and Drivers roots on the ordinary schema.
         * Persist two positioned items plus a membership, then require actual detail/order baselines and the Packing duplicate projection.
         * Create a third item through the native feature owner and require its physical parent and next position 10.
         * Use the current reviewed order token for a real reorder and compare every returned ID/position with the explicit submitted sequence.
         */
        it.each([true])(
            'uses ordinary UUID List keys through detail, order, duplicate and creation with uppercase input %s', withIntegrationDatabaseFixture(async uppercase => {
                const owner = await persistIntegrationProfile();
                const participant = await persistIntegrationProfile();
                const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
                for (const model of listIdentityCases) {

                    // Keep the actual persisted root key separate from this declared uppercase request spelling for both List families.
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
                    const view = await readPermissionListActionView(model.type, logicalId, admission);
                    expect(view.id).toBe(physicalId);
                    expect(view.items.map(item => ({id: item.id, position: item.position, assignedCount: item.assignedCount})))
                        .toEqual([{id: items[0].id, position: 2, assignedCount: 1}, {id: items[1].id, position: 9, assignedCount: 0}]);

                    // Inspect the native reviewed order baseline before any mutation; Packing alone also exposes its real duplicate projection.
                    const baseline = await readPermissionListOrderBaseline(model.type, logicalId, admission);
                    expect(baseline.items).toEqual(items.map(item => ({id: item.id, position: item.pos})));
                    if (model.type === 'packing') {
                        const duplicate = await readPreparedDuplicate('packing', logicalId, admission);
                        expect(duplicate.items.map(item => item.title)).toEqual(['First stored item', 'Last stored item']);
                    }

                    // Native creation must use both the physical parent FK and its
                    // current maximum before an actual reviewed reorder can follow.
                    const body = {title: 'Added through canonical URL', description: null, maxAssignees: 3};
                    const added = model.type === 'packing'
                        ? await createPermissionListItem('packing', logicalId, {...body, requiredByAll: false}, admission)
                        : await createPermissionListItem('drivers', logicalId, body, admission);
                    const addedRow = await AppDataSource.getRepository<PackingItem | DriversItem>(model.item).findOneByOrFail({id: added.id});
                    expect(addedRow).toMatchObject({entityId: physicalId, pos: 10});
                    const current = await readPermissionListOrderBaseline(model.type, logicalId, admission);

                    // Submit one complete explicit identity sequence under the current order token and compare all saved positions afterward.
                    const order = {itemIds: [added.id, items[1].id, items[0].id]};
                    const result = await reorderPermissionListItems(model.type, logicalId, order, current.orderToken, admission);
                    expect(result).toEqual({changed: true});
                    expect((await readPermissionListActionView(model.type, logicalId, admission)).items.map(item => ({id: item.id, position: item.position})))
                        .toEqual(order.itemIds.map((id, position) => ({id, position})));
                }
            }), 60_000);

        /**
         * Run the declared uppercase=true variant with actual same-Event local/sibling plans, committed and proposed overlapping work and a genuine named role.
         * Compare warning provenance with detached worker input, requiring normalized Profile/plan keys without mutating loaded slots, plan or recommendation rows.
         * Require unchanged database snapshots, a stable fingerprint when repeating that same uppercase request and preserved foreign source FKs.
         * Finally add an out-of-date-window sibling's real participants/proposals and require both actual context assemblers to retain only the original two local commitments.
         */
        it.each([true])(
            'assembles ordinary UUID recommendation contexts without mutating warnings with uppercase input %s', withIntegrationDatabaseFixture(async uppercase => {
                const owner = await persistIntegrationProfile();
                const participant = await persistIntegrationProfile();
                const profileId = participant.id;
                const eventId = await eventService.createEventTx(owner.id, {title: 'Actual assembly Event', startDate: '2027-06-01', endDate: '2027-06-03'});
                const eventPhysical = eventId;
                await registerEventAttendance(eventPhysical, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});

                // Create genuine same-Event local and overlapping sibling schedules before seeding committed/proposed source provenance.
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
                const proposal = await AppDataSource.getRepository(ActivityAssignmentRecommendation).save({id: generateUniqueId(),
                    entity: {id: siblingPhysical}, item: {id: foreignSlots[0].id}, sourceItem: {id: foreignSlots[1].id},
                    profile: {id: profileId}, status: 'PENDING', operation: 'REASSIGN', manual: true,
                });
                const localProposal = await AppDataSource.getRepository(ActivityAssignmentRecommendation).save({id: generateUniqueId(),
                    entity: {id: localPhysical}, item: {id: slot.id}, profile: {id: profileId}, status: 'REJECTED', operation: 'ASSIGN',
                });

                // Retain actual loaded recommendation objects and a complete database snapshot before building warning and detached calculation views.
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

                // Assemble the actual uppercase-input worker context and compare normalized values, source object separation and unchanged physical rows.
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

                // Repeat the same declared uppercase request and require the same
                // fingerprint without mutating captured warning or source rows.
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
                await AppDataSource.getRepository(ActivityAssignmentRecommendation).save({id: generateUniqueId(), entity: {id: outsideId}, item: {id: outside.id},
                    profile: {id: unused.toUpperCase()}, status: 'PENDING', operation: 'ASSIGN'});
                const guarded = await snapshotMigrationDatabase(runner);
                const currentPlan = (await activityService.getActivityPlanById(localId))!;
                expect((await buildLinkedPlanContext(currentPlan)).commitments[participantKey]).toHaveLength(2);
                expect((await buildPlanRecommendationContext(localId)).linkedPlans!.commitments[participantKey]).toHaveLength(2);
                expect(await snapshotMigrationDatabase(runner)).toEqual(guarded);
            }), 120_000);

        /**
         * For the selected List family, persist two actual roots/items plus one valid and one wrong-parent assignment whose independent FKs all exist.
         * Require snapshot/detail/count/membership/assignee/next-position reads to retain only the selected root's valid graph.
         * Scoped reorder must preserve the other List item; foreign item/assignment deletions must reject without changing the complete snapshot.
         * Move the valid membership to another Profile, inspect locked capacity versus this actor's absence, then remove only the actor's later restored valid row while retaining the wrong-parent assignment.
         */
        it.each(listIdentityCases)('keeps actual $type List rows, counts and mutations within shared-parent scope', withIntegrationDatabaseFixture(async model => {
            const owner = await persistIntegrationProfile();
            const participant = await persistIntegrationProfile();
            const otherParticipant = await persistIntegrationProfile();
            const profileId = participant.id;
            {

                // Create independent valid roots/items and both valid and wrong-parent memberships; SQL FK success alone does not establish graph containment.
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
                const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));

                // Capture the complete real predecessor before foreign item/assignment deletion refusal, then require all rows unchanged.
                const scopedBefore = await snapshotMigrationDatabase(runner);
                await expect(deletePermissionListItem(model.type, rootId, bad.id, admission)).rejects.toMatchObject({code: 'NOT_FOUND'});
                await expect(deletePermissionListAssignment(model.type, rootId, String(foreign.id), admission))
                    .rejects.toMatchObject({code: 'FORBIDDEN'});
                const readAssignment = model.type === 'packing' ? packingService.getPackingAssignmentById : driverService.getDriversAssignmentById;
                await expect(readAssignment(foreign.id, runner.manager)).rejects.toMatchObject({name: 'RootIdentityScopeError'});
                expect(await snapshotMigrationDatabase(runner)).toEqual(scopedBefore);

                // Move only the valid row to another actual participant so capacity and current-actor membership/removal can be checked independently.
                await assignmentRepo.update(own.id, {profile: {id: otherParticipant.id}});
                const before = await snapshotMigrationDatabase(runner);
                const lock = model.type === 'packing' ? packingService.withPackingAssignmentLock : driverService.withDriversAssignmentLock;
                await lock(good.id, profileId,

                    /**
                     * Inspect the actual item, actor-specific existing membership and complete capacity count on the supplied locked assignment callback.
                     * After moving the valid row to another Profile, require this actor's existing membership to be null while the other real participant still counts once.
                     * This callback performs no write or permission calculation; the surrounding family wrapper retains its real root/item lock ordering.
                     */
                    async (_manager, item, existing, count) => {
                        expect(item?.id).toBe(good.id);
                        expect(existing).toBeNull();
                        expect(count).toBe(1);
                    });
                const removed = model.type === 'packing' ? await packingService.unassignPackingItem(good.id, profileId)
                    : await driverService.unassignDriversItem(good.id, profileId);
                expect(removed).toBe(0);
                expect(await snapshotMigrationDatabase(runner)).toEqual(before);

                // Restore this actor's valid row through an explicit UUID alias, then remove exactly that row while the wrong-parent row survives.
                await assignmentRepo.update(own.id, {profile: {id: profileId.toUpperCase()}});
                expect(model.type === 'packing' ? await packingService.unassignPackingItem(good.id, profileId)
                    : await driverService.unassignDriversItem(good.id, profileId)).toBe(1);
                expect(await assignmentRepo.findOneByOrFail({id: foreign.id})).toMatchObject({entityId: wrongRoot, profileId});

            }
        }), 90_000);

        /**
         * For the selected one of five real creators, cache a genuine owner and insert a retained root with the fixed colliding UUID.
         * Keep actual Event/Packing audience headers, control only the external random UUID result and observe real modifying SQL.
         * Require the native ER_DUP_ENTRY QueryFailedError, exactly one controlled random call, no Activity completion and no child/policy/unrelated writes.
         * Packing/Activity additionally exercise explicit-ID collisions; exact scoped snapshots and the original retained root must survive, with both spies restored in finally.
         */
        it.each([
            {type: 'event', table: 'events',

                /**
                 * Attempt Event creation with the supplied existing owner through the actual generated-ID transaction.
                 * Pass genuine title/date input and deliberately ignore the uniform completion argument, since this creator accepts none.
                 * Return the real promise so the matrix observes native duplicate primary-key rejection rather than a mocked creator outcome.
                 */
                create: (ownerId: string, _complete: TestVoidCallback) => eventService.createEventTx(ownerId,
                    {title: 'New Event candidate', startDate: '2027-06-01', endDate: '2027-06-03'})},
            {type: 'activity', table: 'activity_plans',

                /**
                 * Attempt Activity creation with the supplied existing owner, one uncommitted child and the matrix's completion callback.
                 * Forward that callback to the real transactional creator; the colliding root INSERT must reject before child generation or completion.
                 * Return its actual promise unchanged, retaining the existing FK/transaction and native error behavior.
                 */
                create: (ownerId: string, complete: TestVoidCallback) => activityService.createActivityPlanTx(
                    ownerId, 'New Activity candidate', '', '2027-06-01', '2027-06-03', [{title: 'Uncommitted child', day: '2027-06-01', pos: 0}], undefined, undefined, complete)},
            {type: 'packing', table: 'packing_lists',

                /**
                 * Attempt transactional Packing creation for the supplied owner with one actual requested child.
                 * The uniform completion argument is deliberately unused because this DBAL creator has no completion parameter.
                 * Return the real generated-ID transaction so the case can detect any child/default write after the colliding root attempt.
                 */
                create: (ownerId: string, _complete: TestVoidCallback) => packingService.createPackingListTx(
                    ownerId, 'New Packing candidate', '', [{id: randomUUID(), title: 'Uncommitted child'}])},
            {type: 'drivers', table: 'drivers_lists',

                /**
                 * Attempt ordinary Drivers creation for the supplied owner using its actual default generated identity.
                 * Ignore the uniform completion argument, since this creator takes none, and return its real INSERT promise.
                 * The case retains native duplicate-key enforcement rather than implying a new transaction or completion hook for Drivers.
                 */
                create: (ownerId: string, _complete: TestVoidCallback) => driverService.createDriversList(ownerId, 'New Drivers candidate', '')},
            {type: 'survey', table: 'surveys',

                /**
                 * Attempt transactional Survey creation for the supplied owner with one genuine combination input.
                 * Ignore the uniform completion argument because this creator has no completion hook and return its real transaction promise.
                 * The colliding root INSERT must reject before combination persistence, preserving the existing native error and original evidence.
                 */
                create: (ownerId: string, _complete: TestVoidCallback) => surveyService.createSurveyTx(
                    ownerId, 'New Survey candidate', '', [{weekday: 'MON', week: '1'}])},
        ] as const)('uses native primary-key rejection for generated $type collisions without changing stored evidence', withIntegrationDatabaseFixture(async ({type, table, create}) => {

            // Reuse the collision cohort's one real owner while every creator variant owns a separate root table with its retained fixed-ID evidence.
            const owner = collisionOwner ??= await persistIntegrationProfile();
            const canonicalId = 'abcdef00-0000-4000-8000-000000000051';
            const retainedId = canonicalId;
            const repository = getRootRepository(AppDataSource.manager, type);
            const retained = {id: retainedId, title: 'Retained original Root', description: 'Preserved metadata', owner: {id: owner.id},
                startDate: '2027-06-01', endDate: '2027-06-03'};
            await repository.insert(retained);
            if (type === 'event' || type === 'packing') {

                // Preserve an actual empty audience header after a second creator hits the native PK.
                const resource = {resourceType: type, resourceId: canonicalId} as const;
                const target = {kind: 'audience', audience: 'everyone'} as const;
                const stored = await admin.withLockedPermissionWrite(resource, [], manager => ensurePermissionPolicy(manager, resource, target));
                const [access] = await admin.readPermissionAccess([resource], PERMISSION_MAX_COMPILED_BYTES);
                expect(access?.audiences).toEqual([{kind: 'audience', id: stored.id, target, decisions: []}]);
            }

            // Bound the collision snapshot to actual roots, dependent business rows and every permission-prefixed table.
            const evidenceTables = new Set([table, 'packing_items', 'drivers_items', 'activity_slots', 'survey_combinations']);

            /**
             * Select this case's actual root, shared item/slot/combination tables and every permission-prefixed owner.
             * The supplied physical table name is tested against the fixed evidence set or prefix without reading or changing storage.
             * snapshotMigrationDatabase uses this predicate to retain real scoped definitions/rows; the case's expected duplicate-key failure remains independent.
             */
            const relevantTable = (name: string) => evidenceTables.has(name) || name.startsWith('permission_');
            const before = await snapshotMigrationDatabase(runner, relevantTable);
            let completed = false;

            // Control the production UUID library's external randomUUID call only; real generator, creator, ORM and native PK enforcement still execute.
            const random = vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValueOnce(canonicalId);
            const unexpectedWrites: string[] = [];
            const logger = AppDataSource.logger;
            const logQuery = logger.logQuery;
            const observed = vi.spyOn(logger, 'logQuery').mockImplementation(

                /**
                 * Observe this creator's actual SQL dispatch while forwarding every query, parameter array and QueryRunner to the original logger.
                 * Record modifying statements except INSERT into the exact expected colliding root table; detect any child, policy or unrelated write.
                 * The observer returns no SQL result and fabricates no database rejection; its outer finally restores the original method.
                 */
                (query, parameters, queryRunner) => {
                    if (/^\s*(?:INSERT|UPDATE|DELETE|REPLACE|CREATE|ALTER|DROP|TRUNCATE)\b/i.test(query)) {
                        const insert = /^\s*INSERT\s+INTO\s+(?:`[^`]+`\.)?`([^`]+)`/i.exec(query);

                        // Only the real rejected root INSERT is expected. Catch any
                        // update, child or policy write, or unrelated DDL outside that guard.
                        if (insert?.[1] !== table) unexpectedWrites.push(query);
                    }
                    logQuery.call(logger, query, parameters, queryRunner);
                });
            try {
                try {
                    await expect(create(owner.id,

                        /**
                         * Record invocation of the uniform creator completion argument by setting the existing completed witness.
                         * Only the Activity matrix adapter forwards this callback into an actual production creator; the other four adapters deliberately ignore it.
                         * The case requires false after native root collision, without claiming every creator exposes a completion path.
                         */
                        () => { completed = true; })).rejects.toMatchObject({name: 'QueryFailedError', driverError: {code: 'ER_DUP_ENTRY'}});
                    expect(random).toHaveBeenCalledTimes(1);
                    expect(completed).toBe(false);
                } finally {
                    random.mockRestore();
                }

                // After the generated collision, Packing and Activity also challenge their explicit-ID insertion owners against the same unchanged predecessor.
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

        /**
         * Create an actual Event for another owner and capture its complete saved row.
         * Supply that existing ID and other owner inside metadata to a second real creation whose explicit owner argument differs.
         * Require a fresh generated key under the explicit owner and the original Event unchanged, proving metadata spread cannot overwrite creation identity.
         */
        it('keeps generated Event identity and explicit owner authoritative over metadata fields', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const other = await persistIntegrationProfile();

            // Retain a genuine other-owner Event before trying to smuggle its ID/owner through a new creation's metadata object.
            const existingId = await eventService.createEventTx(other.id, {title: 'Original Event', startDate: '2027-06-01', endDate: '2027-06-03'});
            const repository = AppDataSource.getRepository(Event);
            const before = await repository.findOneByOrFail({id: existingId});
            const id = await eventService.createEventTx(owner.id, {id: existingId, owner: other, title: 'Separate new Event',
                startDate: '2027-07-01', endDate: '2027-07-03'});
            expect(id).not.toBe(existingId);
            expect(await repository.findOneByOrFail({id})).toMatchObject({id, ownerId: owner.id, title: 'Separate new Event'});
            expect(await repository.findOneByOrFail({id: existingId})).toEqual(before);
        }), 30_000);

        /**
         * Create a real Event and submit the current Packing, Drivers or Activity form as its saved owner.
         * All initializer decisions explicitly return to Inherit. Verify the generated parent FK and every
         * persisted local audience header after the actual creator commits.
         */
        it.each(['packing', 'drivers', 'activity'] as const)('persists the ordinary generated Event key through real $type creation', withIntegrationDatabaseFixture(async type => {
            const owner = await persistIntegrationProfile();
            const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
            const event = await AppDataSource.getRepository(Event).save({id: generateUniqueId(), owner: {id: owner.id}, title: 'Ordinary creation parent',
                startDate: '2027-06-01', endDate: '2027-06-03'});

            // Prove explicit Inherit replaces a real initial Allow on each host without dropping its headers.
            const initial = readPreparedCreationContext(type, admission.identity).policies;
            expect(initial.flatMap(policy => policy.cells)).toContainEqual({capability: 'resource.read', responsibility: 'use', value: 'allow'});
            const policies = initial.map(policy => ({target: policy.target,
                cells: policy.cells.map(cell => ({...cell, value: 'inherit' as const}))}));
            const input = {title: 'Created with actual parent', description: '', eventId: event.id, permissions: {policies, groups: []}};

            // Use valid current feature inputs and the same stored actor for actual parent admission and initialization.
            const prepare = vi.fn();
            const created = type === 'packing' ? await createPreparedPacking({...input, items: [
                {title: 'Initial packing item', description: null, maxAssignees: 1, requiredByAll: false},
            ]}, undefined, admission, prepare)
                : type === 'drivers' ? await createPreparedDrivers(input, undefined, admission, prepare)
                    : await createPreparedActivity({...input, slots: [{id: randomUUID(), day: '2027-06-01', position: 0,
                            title: 'Initial activity', description: '', startTime: '09:00', endTime: '10:00', maxAssignees: 1}],
                        startDate: '2027-06-01', endDate: '2027-06-03'}, undefined, admission, prepare);
            expect(prepare).toHaveBeenCalledExactlyOnceWith(created);
            expect(await getRootRepository(AppDataSource.manager, type).createQueryBuilder('created')
                .select('created.event_id', 'eventId').where('created.id = :id', {id: created.id}).getRawOne()).toEqual({eventId: event.id});
            const [access] = await admin.readPermissionAccess([{resourceType: type, resourceId: created.id}], PERMISSION_MAX_COMPILED_BYTES);
            expect(access?.audiences).toHaveLength(policies.length);
            expect(access?.audiences).toEqual(expect.arrayContaining(policies.map(({target}) => expect.objectContaining({target, decisions: []}))));
            if (type === 'packing') expect(await packingService.getPackingItems(created.id)).toMatchObject([{title: 'Initial packing item'}]);
            if (type === 'activity') expect(await activityService.getActivitySlotsFlat(created.id)).toMatchObject([{title: 'Initial activity', day: '2027-06-01'}]);
        }), 30_000);

        /**
         * Create a real Activity fixture with one attending participant, saved assignment and named role.
         * Require populated worker slots/participants/assignments, a feasible baseline of two required shifts and the actual named role/assigned-shift count.
         * Save one genuine role requirement and extend the stored plan beyond normal work bounds, then require its native roles page to remain populated and read-only.
         */
        it('reads nonempty Activity contexts, baselines and requirement pages on ordinary UUIDs', withIntegrationDatabaseFixture(async () => {
            const {owner, participant, planId, slots, role} = await createActivityFixture();

            // Inspect populated actual assignment/participant/role sources before baseline calculation or the later oversized-plan paging branch.
            const physical = await buildPlanRecommendationContext(planId);
            expect(physical.slots.map(slot => slot.id)).toEqual(slots.map(slot => slot.id));
            expect(physical.participants).toEqual([expect.objectContaining({profileId: participant.id})]);
            expect(physical.existingAssignments[`profile:${participant.id}`]).toHaveLength(1);
            const baseline = await calculateBaselineRequirement(planId);
            expect(baseline).toMatchObject({feasible: true, totalRequiredShifts: 2});
            const analysis = await getActivityRequirementAnalysis(planId);
            expect(analysis.allRoles).toEqual([expect.objectContaining({id: role.id, title: 'Setup lead'})]);
            expect(analysis.calculation.assignedShiftCounts[`profile:${participant.id}`]).toBe(1);

            // Persist a real role requirement before extending the stored date range; bounded settings pages must retain that row.
            await AppDataSource.getRepository(ActivityPlanRequirement).save({entity: {id: planId}, role: {id: role.id}, requiredShifts: 1});
            await AppDataSource.getRepository(ActivityPlan).update(planId, {endDate: '2037-06-03'});
            const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
            expect(await activityController.readPermissionActivityRequirementWorkspace(planId, admission, 1, 'roles'))
                .toMatchObject({paging: {readOnly: true, total: 1}, roleRequirements: [{roleId: String(role.id), requiredShifts: 1}]});
        }), 30_000);

        /**
         * Save one generated pending recommendation through the actual writer and inspect its stored nonmanual provenance.
         * Read and approve that same row through native feature owners, requiring its genuine ID/parent and approved status retained.
         * Remove the existing first-slot assignment and rebuild worker context: no committed assignment remains, while the saved recommendation memory still contains one entry.
         */
        it('persists and reviews Activity recommendations on an ordinary generated UUID graph', withIntegrationDatabaseFixture(async () => {
            const {participant, planId, slots} = await createActivityFixture();

            // Persist one actual generated pending recommendation before native read/review and later detached memory inspection.
            await saveGeneratedRecommendations(planId, [{itemId: slots[1].id, profileId: participant.id, operation: 'ASSIGN', status: 'PENDING'}]);
            const [saved] = await recommendationService.getRecommendations(planId);
            expect(saved).toMatchObject({entityId: planId, status: 'PENDING', manual: false});
            expect((await getRecommendations(planId, false)).recommendations).toEqual([expect.objectContaining({id: saved.id})]);
            await updateRecommendations(planId, {recommendations: [{id: saved.id, itemId: slots[1].id, profileId: participant.id,
                    operation: 'ASSIGN', status: 'APPROVED', manual: false}]});
            expect(await recommendationService.getRecommendations(planId)).toEqual([expect.objectContaining({id: saved.id,
                entityId: planId, status: 'APPROVED'})]);

            // Remove only the saved committed first-slot membership and rebuild context while retaining the reviewed recommendation memory.
            await unassignActivityAssignmentRole(slots[0].id, participant.id);
            const context = await buildPlanRecommendationContext(planId);
            expect(context.existingAssignments[`profile:${participant.id}`] ?? []).toEqual([]);
            expect(context.existingRecommendations).toHaveLength(1);
        }), 30_000);

        /**
         * Persist generated, manual and reviewed local recommendations plus independent foreign pending/reviewed rows.
         * Compare single/plural/empty DBAL reads and detached worker memory before challenging cross-plan target and sourceItem endpoints.
         * Each malformed row must reject real single/plural/native reads without changing its snapshot and is removed in its own finally.
         * Then exercise generated-pending replacement, scoped apply/reject/delete and full local replacement, requiring exact foreign rows retained throughout.
         */
        it('keeps recommendation lifetime and both foreign endpoint refusals with ordinary UUIDs', withIntegrationDatabaseFixture(async () => {
            const {owner, participant, planId, slots} = await createActivityFixture();
            const repository = AppDataSource.getRepository(ActivityAssignmentRecommendation);

            // Create a genuine independent plan/slot before seeding local and foreign recommendation lifetimes.
            const foreignPlanId = await activityService.createActivityPlanTx(owner.id, 'Foreign recommendation endpoint', '',
                '2027-06-01', '2027-06-03', [{title: 'Foreign plan slot', day: '2027-06-02', pos: 0,
                    startTime: '11:00', endTime: '12:00', maxAssignees: 1}]);
            const [foreignSlot] = await activityService.getActivitySlotsFlat(foreignPlanId);
            const base = {item: {id: slots[1].id}, profile: {id: participant.id}, operation: 'ASSIGN' as const};
            const generated = await repository.save({id: generateUniqueId(), ...base, entity: {id: planId}, status: 'PENDING', manual: false});
            const manual = await repository.save({id: generateUniqueId(), ...base, entity: {id: planId}, status: 'PENDING', manual: true});
            const reviewed = await repository.save({id: generateUniqueId(), ...base, entity: {id: planId}, status: 'APPROVED', manual: false});
            const foreignPending = await repository.save({id: generateUniqueId(), ...base, entity: {id: foreignPlanId}, item: {id: foreignSlot.id}, status: 'PENDING', manual: false});
            const foreignReviewed = await repository.save({id: generateUniqueId(), ...base, entity: {id: foreignPlanId}, item: {id: foreignSlot.id}, status: 'APPROVED', manual: false});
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

            // Challenge actual cross-plan target and source endpoints separately, keeping every other FK valid and removing each malformed row in finally.
            for (const endpoint of ['item', 'sourceItem'] as const) {
                const crossPlan = await repository.save({id: generateUniqueId(), ...base, entity: {id: planId},
                    item: {id: endpoint === 'item' ? foreignSlot.id : slots[1].id},
                    sourceItem: endpoint === 'sourceItem' ? {id: foreignSlot.id} : null,
                    status: 'PENDING', operation: endpoint === 'sourceItem' ? 'REASSIGN' : 'ASSIGN'});
                try {
                    const before = await snapshotMigrationDatabase(runner);
                    for (const read of [

                        /**
                         * Read this plan's actual recommendation rows through the single-plan DBAL owner.
                         * Return its real promise so the shared loop observes endpoint scope rejection before accepting a partial collection.
                         * The callback neither edits the malformed row nor supplies an expected recommendation result.
                         */
                        () => recommendationService.getRecommendations(planId),

                        /**
                         * Read both actual local and foreign plans through the plural recommendation DBAL owner.
                         * Including both roots must still reject an endpoint belonging to the wrong parent of its individual recommendation.
                         * Return the actual failure unchanged rather than treating membership in the selected batch as containment.
                         */
                        () => recommendationService.getRecommendationsForPlans([planId, foreignPlanId]),

                        /**
                         * Read the same malformed plan through the native recommendation owner with maintenance disabled.
                         * Return the actual source refusal to the shared assertion loop without repairing the fixture.
                         */
                        () => getRecommendations(planId, false)]) {
                        await expect(read()).rejects.toMatchObject({name: 'ActivityRecommendationScopeError'});
                    }
                    expect(await snapshotMigrationDatabase(runner)).toEqual(before);
                } finally {

                    // Remove only the intentionally malformed endpoint row after success or failure so the next endpoint and lifecycle operations see their original graph.
                    await repository.delete(crossPlan.id);
                }
            }

            // Real generation owns only this Plan's generated pending rows. Manual/reviewed
            // history and actual foreign-Plan rows retain their independent lifetime.
            await saveGeneratedRecommendations(planId, []);
            expect(await repository.findOneBy({id: generated.id})).toBeNull();
            expect((await recommendationService.getRecommendations(planId)).map(row => row.id).sort())
                .toEqual([manual.id, reviewed.id].sort());

            // Apply/reject/delete requested IDs only within this plan, including foreign IDs as explicit refusal-to-broaden witnesses.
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

        /**
         * Persist genuine local role/override/stay settings plus separate foreign-plan equivalents and inspect every bounded page/configuration/analysis projection.
         * Challenge a local role requirement and override pointing to the foreign role; actual readers must reject without mutating snapshots before each malformed row is removed.
         * Replace local active requirements/settings, then clear role/override sets and require the real settings row to survive with empty optional joins.
         * A general nullable-role override must remain valid, and every independent foreign requirement/override/stay row must retain its saved identity/value.
         */
        it('keeps requirement configuration and both foreign reference refusals with ordinary UUIDs', withIntegrationDatabaseFixture(async () => {
            const {owner, participant, planId, role} = await createActivityFixture();

            // Persist a real foreign role/settings graph so requirement containment checks are stronger than missing-FK rejection.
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

                // Insert one real local requirement pointing to the foreign role, then compare all actual reader failures and complete storage preservation.
                const crossRole = await roles.save({entity: {id: planId}, role: {id: foreignRole.id}, requiredShifts: 1});
                try {
                    const crossRoleBefore = await snapshotMigrationDatabase(runner);
                    await expect(requirementService.getRequirementPage(planId, 'roles', 1)).rejects.toMatchObject({name: 'ActivityRequirementScopeError'});
                    await expect(requirementService.getRequirementConfiguration(planId)).rejects.toMatchObject({name: 'ActivityRequirementScopeError'});
                    await expect(getActivityRequirementAnalysis(planId)).rejects.toMatchObject({name: 'ActivityRequirementScopeError'});
                    expect(await snapshotMigrationDatabase(runner)).toEqual(crossRoleBefore);
                } finally {

                    // Remove the exact malformed role requirement in finally before inspecting a separate malformed override.
                    await roles.delete(crossRole.id);
                }
            }
            {

                // Keep a separate valid Profile and foreign role on the local override to challenge the same loaded-role scope independently.
                const crossOverride = await overrides.save({entity: {id: planId}, profile: {id: owner.id},
                    role: {id: foreignRole.id}, requiredShifts: 1});
                try {
                    const crossOverrideBefore = await snapshotMigrationDatabase(runner);
                    await expect(requirementService.getRequirementPage(planId, 'overrides', 1)).rejects.toMatchObject({name: 'ActivityRequirementScopeError'});
                    await expect(requirementService.getRequirementConfiguration(planId)).rejects.toMatchObject({name: 'ActivityRequirementScopeError'});
                    expect(await snapshotMigrationDatabase(runner)).toEqual(crossOverrideBefore);
                } finally {

                    // Remove only the malformed override after its actual page/configuration refusal checks.
                    await overrides.delete(crossOverride.id);
                }
            }

            // Replace local active collections/settings through the real transaction, retaining explicit saved override identity and independent foreign rows.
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

            // Persist the legitimate general override with no role after clearing optional role/override rows; a real nullable relation remains valid.
            const generalOverride = await overrides.save({entity: {id: planId}, profile: {id: participant.id}, role: null, requiredShifts: 1});
            expect(await requirementService.getRequirementConfiguration(planId))
                .toMatchObject({overrides: [{id: generalOverride.id, role: null, requiredShifts: 1}]});
            expect(await roles.findOneByOrFail({id: foreignRequirement.id})).toEqual(retained.role);
            expect(await overrides.findOneByOrFail({id: foreignOverride.id})).toEqual(retained.override);
            expect(await stays.findOneByOrFail({id: foreignStay.id})).toEqual(retained.stay);
        }), 30_000);

        /**
         * For both List families, persist an assignment whose real root differs from its item's actual parent.
         * Require locked membership/count absence, scoped assignment-read refusal and zero unassignment while preserving the complete snapshot.
         * Then persist Activity assignment, named-role, requirement and recommendation cross-plan references whose independent parents exist.
         * Actual assignment/locked-baseline/requirement/recommendation readers must reject their dedicated scope errors before any row changes.
         */
        it('enforces shared-parent containment with ordinary UUID rows and valid foreign keys', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            for (const model of listIdentityCases) {

                // Create two existing List roots and one item/assignment with mismatched raw parents so containment cannot be mistaken for FK existence.
                const roots = getRootRepository(AppDataSource.manager, model.type);
                const left = await roots.save({id: randomUUID(), title: 'Assignment parent', owner: {id: owner.id}});
                const right = await roots.save({id: randomUUID(), title: 'Item parent', owner: {id: owner.id}});
                const item = await AppDataSource.getRepository<PackingItem | DriversItem>(model.item).save({id: randomUUID(),
                    entity: {id: right.id}, profile: {id: owner.id}, title: 'Other parent item', pos: 0, maxAssignees: 1});
                const assignment = await AppDataSource.getRepository<PackingAssignment | DriversAssignment>(model.assignment)
                    .save({entity: {id: left.id}, item: {id: item.id}, profile: {id: owner.id}});
                const before = await snapshotMigrationDatabase(runner);
                await AppDataSource.transaction(

                    /**
                     * Read the actual List item and its parent-qualified membership/count on this transaction manager.
                     * The independently valid assignment FK points at another List, so require null existing membership and zero scoped count despite a real item.
                     * Return after those assertions without mutating storage; the surrounding case compares its complete real snapshot separately.
                     */
                    async manager => {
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

            // Build separate actual Activity plan and role/slot parents before seeding each independently valid but cross-plan relationship.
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
            await AppDataSource.getRepository(ActivityAssignmentRecommendation).save({id: generateUniqueId(), entity: {id: planId}, item: {id: otherSlot.id},
                profile: {id: owner.id}, status: 'PENDING', operation: 'ASSIGN'});
            const before = await snapshotMigrationDatabase(runner);
            await expect(activityService.getActivitySlotAssignmentById(crossSlot.id)).rejects.toMatchObject({name: 'RootIdentityScopeError'});
            await expect(AppDataSource.transaction(

                /**
                 * Lock this actual Activity plan and read its complete locked assignment baseline on the supplied transaction manager.
                 * Return the real baseline promise unchanged so malformed assignment/role parent evidence reaches the outer RootIdentityScopeError assertion.
                 * No alternate plan, repaired relationship or test-generated assignment set is supplied inside this transaction.
                 */
                async manager => {
                    await activityService.lockActivityPlan(manager, planId);
                    return activityService.getLockedPlanAssignments(manager, planId);
                })).rejects.toMatchObject({name: 'RootIdentityScopeError'});
            await expect(requirementService.getRequirementPage(planId, 'roles', 1)).rejects.toMatchObject({name: 'ActivityRequirementScopeError'});
            await expect(recommendationService.getRecommendations(planId)).rejects.toMatchObject({name: 'ActivityRecommendationScopeError'});
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        }), 30_000);
    });
