/**
 * Exercises native Drivers list, ride and passenger workflows against production ORM entities and domain owners.
 * One guarded schema/three-account preparation supplies independent actors; each tracked scenario creates
 * its own list and real membership rows. Assertions cover Event linkage, root metadata/delegation, ride
 * ordering/edits, capacity/idempotence and actual assignment cascade deletion. Drain hooks retain SQL work
 * through settlement before connection teardown. These direct controller/service calls establish persisted
 * domain behavior, not HTTP parsing, browser controls or an authenticated cookie/session journey.
 */

import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {updateRootHeader} from '../../src/backend/modules/database/services/EntityLifecycleService';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as driversController from '../../src/backend/controller/lists/drivers';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {DriversAssignment} from '../../src/backend/modules/database/entities/drivers/DriversAssignment';
import * as driverService from '../../src/backend/modules/database/services/lists/DriverService';
import {getListSnapshotRoot} from '../../src/backend/modules/database/services/lists/ListService';
import {createDriversItemEntity} from '../factories/integrationEntityFactory';
import {
    assignDriversItem, createDriversListWithItem, createIntegrationEvent, persistIntegrationProfile, prepareIntegrationProfileFixture,
    unassignDriversItem,
} from '../keywords/coreDomainKeywords';
import {grantOverviewPersonalRead, readOverviewForProfile} from '../keywords/overviewKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let participant: Profile;
let secondParticipant: Profile;

beforeAll(

    /**
     * Initialize this file's guarded production-schema fixture and retain three independent persisted Profiles.
     * The shared preparation keyword tracks schema/actor work until settlement and returns owner/participant
     * identities for native workflow calls. This hook creates no list or mocked repository and propagates
     * setup failure; later cases own their distinct resource rows while common drain hooks fence teardown.
     */
    async function prepareWorkflowActors() {
        ({owner, participant, secondParticipant} = await prepareIntegrationProfileFixture());
    });
beforeEach(drainIntegrationDatabaseFixtures);
afterEach(drainIntegrationDatabaseFixtures);

afterAll(

    /**
     * Await all tracked database fixture operations before closing this file's integration datasource.
     * Connection teardown follows actual work settlement, including a case that failed or exceeded its
     * framework budget; it does not cancel SQL or turn failure into success. Persisted rows are not deleted
     * by this hook, and the next schema-owning fixture retains its separate initialization responsibility.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();
        await closeIntegrationDatabase();
    });

/**
 * Register native Drivers user stories for Event-linked list ownership, organizer journeys and passenger membership.
 * Each story creates its own actual list while reusing the independently saved owner and two participant identities.
 * The callbacks retain native service/controller behavior and persistence assertions; this group neither creates
 * an HTTP application nor grants authority beyond each story's explicit saved fixture state.
 */
describe('drivers list user stories', () => {

    /**
     * Persist an Event-linked list, update its actual metadata/header reference and delegate management to another Profile.
     * Compare reloaded values and owner/manager discovery before deleting through the real feature owner.
     * The resulting absent owner-list entry protects this native lifecycle; it does not exercise an HTTP route or image bytes.
     */
    it('creates, edits, delegates and deletes an Event-linked list through its native owners', withIntegrationDatabaseFixture(async () => {

        // Persist the real parent/child relationship before comparing the root's returned ownership and title.
        const eventId = await createIntegrationEvent(owner.id, 'Drivers event');
        const listId = await driverService.createDriversList(owner.id, 'Camp drivers', 'Shared rides', eventId);
        expect(await getListSnapshotRoot('drivers', listId)).toMatchObject({
            title: 'Camp drivers', ownerId: owner.id, event: {id: eventId, title: 'Drivers event'},
        });

        // Metadata and header references retain the native operation surface; no uploaded bytes are manufactured.
        await driverService.updateDriversListTitle(listId, 'Updated drivers');
        await driversController.updateDescription(listId, {description: 'Updated rides'});
        await updateRootHeader('drivers', listId, 'drivers.jpg');
        expect(await getListSnapshotRoot('drivers', listId)).toMatchObject({title: 'Updated drivers', description: 'Updated rides', headerImg: 'drivers.jpg'});

        // Ordinary owner discovery and explicit delegated management remain separate persisted relationships.
        expect((await driverService.getDriversListByProfileId(owner.id)).map(list => list.id)).toContain(listId);
        expect((await driverService.getDriversListByProfileId(participant.id)).map(list => list.id)).not.toContain(listId);
        await grantOverviewPersonalRead({type: 'drivers', id: listId}, participant);
        const managed = await readOverviewForProfile({collection: 'owner', region: 'main', type: 'drivers', q: 'Updated drivers'}, participant);
        expect(managed.items.map(list => list.id)).toContain(listId);

        // Use the actual deletion owner and verify the same root disappears from its original discovery path.
        const list = await getListSnapshotRoot('drivers', listId);
        await driversController.deleteEntity(list!, {profile: owner, auth: {user: owner.user!}});
        expect((await driverService.getDriversListByProfileId(owner.id)).map(list => list.id)).not.toContain(listId);
    }));

    /**
     * Create real organizer rides, reorder their saved identities and edit the original ride through native controller operations.
     * Compare database-backed order, titles, description, capacity and parent identity rather than reconstructing an expected list locally.
     * This scenario retains the existing native input/authorization boundary; versioned comparison-token behavior is covered separately.
     */
    it('creates, orders and edits the same persisted organizer journeys', withIntegrationDatabaseFixture(async () => {

        // Begin from the native creator's saved item rather than an expected projection assembled in the fixture.
        const [listId, item] = await createDriversListWithItem(owner.id);
        expect(await driverService.getDriversItemById(item.id)).toMatchObject({title: 'Airport journey', driverName: owner.name, assignedCount: 0});
        expect(await driverService.getLastDriversItemNumber(listId)).toBe(1);

        // A second real ride establishes stable identities whose persisted order can then be reversed.
        const list = await getListSnapshotRoot('drivers', listId);
        await driversController.quickAddItem(list!, createDriversItemEntity({title: 'Second journey', pos: 2}), {profile: owner} as never);
        expect((await driverService.getDriversItems(listId)).map(entry => entry.title)).toEqual(['Airport journey', 'Second journey']);
        const second = (await driverService.getDriversItems(listId)).find(entry => entry.title === 'Second journey')!;
        await driversController.reorderItems(listId, [{itemId: item.id, position: 2}, {itemId: second.id, position: 1}]);
        expect((await driverService.getDriversItems(listId)).map(entry => entry.title)).toEqual(['Second journey', 'Airport journey']);

        // Edit the original ride after reordering, proving that attribute updates still target its actual identity.
        await driversController.updateItemAttr(item.id, {field: 'title', value: 'Changed journey'});
        await driversController.updateItemDescription(item.id, {description: 'Changed pickup'});
        await driversController.updateItemAttr(item.id, {field: 'maxAssignees', value: 5});
        expect(await driverService.getDriversItemById(item.id)).toMatchObject({title: 'Changed journey', description: 'Changed pickup', maxAssignees: 5, entityId: listId});
    }));

    /**
     * Assign one real participant twice, reject another at capacity and then admit that participant after the actual capacity update.
     * Check persisted membership/count/name projections, remove and re-add a passenger, then delete the ride.
     * Independent repository and participant reads must show assignment cascade removal, beyond an empty rendered item collection.
     */
    it('retains idempotent membership, capacity, names and actual assignment deletion', withIntegrationDatabaseFixture(async () => {

        // Repeating the same membership consumes one place and retains the participant's actual persisted name.
        const [listId, item] = await createDriversListWithItem(owner.id);
        await driverService.updateDriversItem(item.id, {maxAssignees: 1});
        await assignDriversItem(item.id, participant.id);
        await assignDriversItem(item.id, participant.id);
        expect(await driverService.getDriversAssignments(listId, participant.id)).toEqual([item.id]);
        expect(await driverService.getDriversItemAssignees(listId)).toEqual({[item.id]: [expect.objectContaining({profileId: participant.id, name: participant.name})]});

        // Capacity rejection and a later admitted second passenger observe real rows rather than a test-only counter.
        await expect(assignDriversItem(item.id, secondParticipant.id)).rejects.toMatchObject({status: 409});
        await driverService.updateDriversItem(item.id, {maxAssignees: 2});
        await assignDriversItem(item.id, secondParticipant.id);
        expect(await driverService.getDriversAssignmentCounts(listId)).toEqual({[item.id]: 2});

        // Explicit unassignment removes only this passenger before the separate item-deletion cascade witness.
        await unassignDriversItem(item.id, participant.id);
        expect(await driverService.getDriversAssignments(listId, participant.id)).toEqual([]);

        // Re-add the removed participant so item deletion must retire actual
        // membership rows; an empty visible item list alone cannot prove cascade.
        await assignDriversItem(item.id, participant.id);
        await driversController.deleteItem(item.id);
        expect(await driverService.getDriversItems(listId)).toEqual([]);
        expect(await AppDataSource.getRepository(DriversAssignment).countBy({item: {id: item.id}})).toBe(0);
        expect(await driverService.getDriversAssignments(listId, secondParticipant.id)).toEqual([]);
    }));
});
