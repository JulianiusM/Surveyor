import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as driversController from '../../src/backend/controller/driversController';
import * as entityAdminController from '../../src/backend/controller/entityAdminController';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {DriversAssignment} from '../../src/backend/modules/database/entities/drivers/DriversAssignment';
import * as driverService from '../../src/backend/modules/database/services/DriverService';
import {PERM} from '../../src/backend/modules/lib/permissions';
import {createDriversItemEntity} from '../factories/integrationEntityFactory';
import {assignDriversItem, createDriversListWithItem, createIntegrationEvent, persistIntegrationProfile,
    unassignDriversItem} from '../keywords/coreDomainKeywords';
import {closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture} from '../support/database';

let owner: Profile;
let participant: Profile;
let secondParticipant: Profile;

async function prepareDriversFixture(): Promise<void> {
    await initializeIntegrationDatabase();
    owner = await persistIntegrationProfile();
    participant = await persistIntegrationProfile();
    secondParticipant = await persistIntegrationProfile();
}
beforeAll(async () => { await withIntegrationDatabaseFixture(prepareDriversFixture)(); });
beforeEach(drainIntegrationDatabaseFixtures);
afterEach(drainIntegrationDatabaseFixtures);
afterAll(async () => {
    await drainIntegrationDatabaseFixtures();
    await closeIntegrationDatabase();
});

describe('drivers list user stories', () => {
    it('creates, edits, delegates and deletes an Event-linked list through its native owners', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Drivers event');
        const listId = await driverService.createDriversList(owner.id, 'Camp drivers', 'Shared rides', eventId);
        expect(await driverService.getDriversListById(listId)).toMatchObject({
            title: 'Camp drivers', ownerId: owner.id, event: {id: eventId, title: 'Drivers event'},
        });
        await driverService.updateDriversListTitle(listId, 'Updated drivers');
        await driversController.updateDescription(listId, {description: 'Updated rides'});
        await driverService.updateHeaderImage(listId, 'drivers.jpg');
        expect(await driverService.getDriversListById(listId)).toMatchObject({title: 'Updated drivers', description: 'Updated rides', headerImg: 'drivers.jpg'});
        expect((await driverService.getDriversListByProfileId(owner.id)).map(list => list.id)).toContain(listId);
        expect((await driverService.getDriversListByProfileId(participant.id)).map(list => list.id)).not.toContain(listId);
        await entityAdminController.addAdmin('drivers', listId, {profileId: participant.id, mask: PERM.ACCESS_ADMIN});
        expect((await driverService.getManagedListsForProfile(participant.id)).map(list => list.id)).toContain(listId);
        const list = await driverService.getDriversListById(listId);
        await driversController.deleteEntity(list!, {profile: owner});
        expect((await driverService.getDriversListByProfileId(owner.id)).map(list => list.id)).not.toContain(listId);
    }));

    it('creates, orders and edits the same persisted organizer journeys', withIntegrationDatabaseFixture(async () => {
        const [listId, item] = await createDriversListWithItem(owner.id);
        expect(await driverService.getDriversItemById(item.id)).toMatchObject({title: 'Airport journey', driverName: owner.name, assignedCount: 0});
        expect(await driverService.getLastDriversItemNumber(listId)).toBe(1);
        const list = await driverService.getDriversListById(listId);
        await driversController.quickAddItem(list!, createDriversItemEntity({title: 'Second journey', pos: 2}), {profile: owner} as never);
        expect((await driverService.getDriversItems(listId)).map(entry => entry.title)).toEqual(['Airport journey', 'Second journey']);
        const second = (await driverService.getDriversItems(listId)).find(entry => entry.title === 'Second journey')!;
        await driversController.reorderItems(listId, [{itemId: item.id, position: 2}, {itemId: second.id, position: 1}]);
        expect((await driverService.getDriversItems(listId)).map(entry => entry.title)).toEqual(['Second journey', 'Airport journey']);
        await driversController.updateItemAttr(item.id, {field: 'title', value: 'Changed journey'});
        await driversController.updateItemDescription(item.id, {description: 'Changed pickup'});
        await driversController.updateItemAttr(item.id, {field: 'maxAssignees', value: 5});
        expect(await driverService.getDriversItemById(item.id)).toMatchObject({title: 'Changed journey', description: 'Changed pickup', maxAssignees: 5, entityId: listId});
    }));

    it('retains idempotent membership, capacity, names and actual assignment deletion', withIntegrationDatabaseFixture(async () => {
        const [listId, item] = await createDriversListWithItem(owner.id);
        await driverService.updateDriversItem(item.id, {maxAssignees: 1});
        await assignDriversItem(item.id, participant.id);
        await assignDriversItem(item.id, participant.id);
        expect(await driverService.getDriversAssignments(listId, participant.id)).toEqual([item.id]);
        expect(await driverService.getDriversItemAssignees(listId)).toEqual({[item.id]: [expect.objectContaining({profileId: participant.id, name: participant.name})]});
        await expect(assignDriversItem(item.id, secondParticipant.id)).rejects.toMatchObject({status: 409});
        await driverService.updateDriversItem(item.id, {maxAssignees: 2});
        await assignDriversItem(item.id, secondParticipant.id);
        expect(await driverService.getDriversAssignmentCounts(listId)).toEqual({[item.id]: 2});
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
