/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import * as eventController from '../../src/backend/controller/eventController';
import {
    canBypassDeadlineWithToken, isEventFull, listDeadlineBypassLinks, updateRegistrationDates,
} from '../../src/backend/modules/event/registration';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as activityService from '../../src/backend/modules/database/services/ActivityService';
import * as driverService from '../../src/backend/modules/database/services/DriverService';
import * as eventService from '../../src/backend/modules/database/services/EventService';
import * as packingService from '../../src/backend/modules/database/services/PackingService';
import {
    createIntegrationEvent, persistIntegrationProfile, registerEventAttendance,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let participant: Profile;

async function prepareNativeIntegrationFixture(): Promise<void> {
    await initializeIntegrationDatabase();
    owner = await persistIntegrationProfile();
    participant = await persistIntegrationProfile();
}
beforeAll(async () => { await withIntegrationDatabaseFixture(prepareNativeIntegrationFixture)(); });
beforeEach(drainIntegrationDatabaseFixtures);
afterEach(drainIntegrationDatabaseFixtures);

afterAll(async () => {
    await drainIntegrationDatabaseFixtures();
    await closeIntegrationDatabase();
});

describe('event user stories', () => {
    it('creates, edits and discovers the actual Event and its linked modules', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Workflow event', 20);
        {
            expect(await eventService.getEventById(eventId)).toMatchObject({
                id: eventId,
                title: 'Workflow event',
                ownerId: owner.id,
                location: 'Lakeside',
                timezone: 'UTC',
                maxParticipants: 20
            });

            // A persisted event belonging to another organizer makes the owner-list
            // assertion detect a missing ownership predicate, rather than an empty list.
            const otherEventId = await createIntegrationEvent(participant.id, 'Other organizer event');
            const ownedIds = (await eventService.getEventsByOwnerId(owner.id)).map(event => event.id);
            expect(ownedIds).toContain(eventId);
            expect(ownedIds).not.toContain(otherEventId);
        }
        {
            await eventService.updateEventTitle(eventId, 'Participant title');
            await eventService.updateEventDescription(eventId, 'Participant description');
            expect(await eventService.getEventById(eventId)).toMatchObject({
                title: 'Participant title',
                description: 'Participant description'
            });
        }
        {
            await eventService.updateEventDates(eventId, '2027-07-01', '2027-07-05');
            await eventService.updateEventMeta(eventId, {
                location: 'Mountain',
                maxParticipants: 12,
                requireDietaryInfo: false,
                allowDietComment: false,
                allowDietUpdateAfterDeadline: true,
                allowRegCancelAfterDeadline: true,
                allowRegDateUpdateAfterDeadline: true
            });
            const event = await eventService.getEventById(eventId);
            expect(event).toMatchObject({
                startDate: '2027-07-01',
                endDate: '2027-07-05',
                location: 'Mountain',
                maxParticipants: 12
            });

            // The form names differ from the persisted columns for these deadline
            // policies; assert the database result as well as the visible metadata.
            expect(Boolean(event?.requireDietaryInfo)).toBe(false);
            expect(Boolean(event?.allowDietComment)).toBe(false);
            expect(Boolean(event?.allowRegDietUpdateAfterDeadline)).toBe(true);
            expect(Boolean(event?.allowRegCancelationAfterDeadline)).toBe(true);
            expect(Boolean(event?.allowRegDateUpdatesAfterDeadline)).toBe(true);

            // Verify the opposite transition on the same persisted event: checking
            // both values catches an update that silently ignores an enabled option.
            await eventService.updateEventMeta(eventId, {
                requireDietaryInfo: true,
                allowDietComment: true
            });
            const enabled = await eventService.getEventById(eventId);
            expect(Boolean(enabled?.requireDietaryInfo)).toBe(true);
            expect(Boolean(enabled?.allowDietComment)).toBe(true);
        }
        {
            expect(await eventService.isRegisteredForEvent(owner.id, eventId)).toBe(true);
        }
        {
            const activityId = await activityService.createActivityPlanTx(owner.id, 'Event activity', 'Shared', '2027-06-01', '2027-06-03', [], eventId);
            const packingId = await packingService.createPackingListTx(owner.id, 'Event packing', 'Shared', [], eventId);
            const driversId = await driverService.createDriversList(owner.id, 'Event drivers', 'Shared', eventId);
            expect((await eventService.getActivityPlansForEvent(eventId)).map((plan) => plan.id)).toContain(activityId);
            expect((await eventService.getPackingListsForEvent(eventId)).map((list) => list.id)).toContain(packingId);
            expect((await eventService.getDriverListsForEvent(eventId)).map((list) => list.id)).toContain(driversId);
        }
    }));

    it('retains native registration updates, dietary replacement, discovery and deletion', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Workflow event', 20);
        {
            await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            expect(await eventService.getRegistrationFor(participant.id, eventId)).toMatchObject({
                arrivalDate: '2027-06-01',
                departureDate: '2027-06-03'
            });
        }
        {
            await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-02'});
            await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-02', departureDate: '2027-06-03'});
            expect(await eventService.getRegistrationsForEvent(eventId)).toHaveLength(1);
        }
        {
            await registerEventAttendance(eventId, participant, {
                arrivalDate: '2027-06-01', departureDate: '2027-06-03',
                dietary: ['VEGETARIAN', 'VEGETARIAN', 'ALLERGIES'], allergyNotes: 'Peanuts',
            });
            const registration = await eventService.getRegistrationFor(participant.id, eventId);
            expect(registration?.dietaryChoices).toHaveLength(2);
            expect(registration?.dietaryChoices).toContainEqual(expect.objectContaining({
                choice: 'ALLERGIES',
                additionalInfo: 'Peanuts'
            }));
        }
        {
            await registerEventAttendance(eventId, participant, {
                arrivalDate: '2027-06-01',
                departureDate: '2027-06-03',
                dietary: 'VEGETARIAN'
            });
            await registerEventAttendance(eventId, participant, {
                arrivalDate: '2027-06-01',
                departureDate: '2027-06-03',
                dietary: 'VEGAN'
            });
            expect((await eventService.getRegistrationFor(participant.id, eventId))?.dietaryChoices).toMatchObject([{choice: 'VEGAN'}]);
        }
        {
            const laterId = await eventService.createEventTx(owner.id, {
                title: 'Later event',
                startDate: '2027-08-01',
                endDate: '2027-08-03'
            });
            await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            await registerEventAttendance(laterId, participant, {arrivalDate: '2027-08-01', departureDate: '2027-08-03'});
            const registered = await eventService.getRegisteredEventsFor(participant.id);
            expect(registered.findIndex((event) => event.id === laterId)).toBeLessThan(registered.findIndex((event) => event.id === eventId));
        }
        {
            await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-02'});
            const registration = await eventService.getRegistrationFor(participant.id, eventId);
            const event = await eventService.getEventById(eventId);
            await updateRegistrationDates(event!, String(registration!.id), {
                arrivalDate: '2027-06-02',
                departureDate: '2027-06-03'
            });
            expect(await eventService.getRegistrationFor(participant.id, eventId)).toMatchObject({
                arrivalDate: '2027-06-02',
                departureDate: '2027-06-03'
            });
        }
        {
            await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            const registration = await eventService.getRegistrationFor(participant.id, eventId);
            const event = await eventService.getEventById(eventId);
            expect(await eventController.deleteRegistration(event!, String(registration!.id))).toBe(true);
            expect(await eventService.getRegistrationFor(participant.id, eventId)).toBeNull();
        }
    }));

    it('retains unlimited and full capacity plus actual one-use deadline bypass consumption', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Unlimited event', null);
        {
            expect(await isEventFull(eventId)).toBe(false);
        }
        {
            await eventService.updateEventMeta(eventId, {maxParticipants: 1});
            await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            expect(await isEventFull(eventId)).toBe(true);
        }
        {
            const eventId = await createIntegrationEvent(owner.id, 'Workflow event', 20);

            const link = await eventService.createDeadlineBypassLink(eventId, owner.user!.id, {maxUses: 1});
            expect(await canBypassDeadlineWithToken(eventId, link.token)).toEqual({ok: true, linkId: link.id});

            // Exercise consumption through the controller transaction, including its policy
            // check under the token lock and its real registration write in the same commit.
            await eventService.updateEventProperties(eventId, {bindingDeadline: '2000-01-01T00:00:00Z'});
            await registerEventAttendance(eventId, participant, {
                arrivalDate: '2027-06-01', departureDate: '2027-06-03', regToken: link.token,
            });
            const event = (await eventService.getEventById(eventId))!;
            expect((await listDeadlineBypassLinks(event))[0]).toMatchObject({
                id: link.id,
                status: 'consumed'
            });
            expect(await canBypassDeadlineWithToken(eventId, link.token)).toEqual({ok: false});
        }
    }));

});
