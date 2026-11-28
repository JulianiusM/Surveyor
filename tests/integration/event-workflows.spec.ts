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

/**
 * Exercises native Event user stories through real feature/controller operations and TypeORM persistence.
 * The scenarios cover creation and sparse settings, owner-scoped discovery and actual linked-root
 * queries; registration identity/dietary replacement and chronological discovery; and capacity plus
 * locked deadline-link consumption. Existing child DBAL creators deliberately establish relationship
 * fixtures directly. Legacy owner-as-member admission remains distinct from an actual attendance row.
 * The deletion case supplies persisted Sessions to the current authority boundary. Tracked callbacks
 * and drain hooks own all database work without starting an HTTP server or browser.
 */

import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {randomUUID} from 'node:crypto';
import {deleteRegistration, removePreparedEvent} from '../../src/backend/controller/event/event';
import {deletePreparedList} from '../../src/backend/controller/lists/commands';
import {deleteEntity as deletePacking} from '../../src/backend/controller/lists/packing';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {
    canBypassDeadlineWithToken, isEventFull, listDeadlineBypassLinks, updateRegistrationDates,
} from '../../src/backend/modules/event/participation/registration';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import * as activityService from '../../src/backend/modules/database/services/activity/ActivityService';
import * as driverService from '../../src/backend/modules/database/services/lists/DriverService';
import {getListSnapshotRoot} from '../../src/backend/modules/database/services/lists/ListService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import * as eventService from '../../src/backend/modules/database/services/event/EventService';
import * as packingService from '../../src/backend/modules/database/services/lists/PackingService';
import {rotateFrontendSessionContext} from '../../src/backend/modules/lib/identity/frontendSession';
import {persistSession} from '../../src/backend/modules/lib/identity/session';
import {readPermissionListSettings} from '../../src/backend/modules/lists/metadata';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {
    createIntegrationEvent, persistIntegrationPermissionSession, persistIntegrationProfile, registerEventAttendance,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let participant: Profile;

/**
 * Initialize the guarded disposable schema and persist independent owner and participant Profiles.
 * The beforeAll caller registers this whole asynchronous lifetime with the shared fixture tracker.
 * Return only after both identities are saved; initialization/persistence failures remain hook failures
 * rather than supplying synthetic actors or modifying the normal native Event behavior.
 */
async function prepareNativeIntegrationFixture(): Promise<void> {

    // Rebuild only the guarded disposable schema before any story-specific Event or attendance can exist.
    await initializeIntegrationDatabase();

    // Keep the organizer and registering participant on separate persisted account/Profile relationships.
    owner = await persistIntegrationProfile();
    participant = await persistIntegrationProfile();
}
beforeAll(

    /**
     * Run the native fixture initializer through the existing integration database callback tracker.
     * Await actual schema and Profile preparation before any Event story starts under the existing hook budget.
     * The setup establishes no HTTP Session, attendance row or expected permission result.
     */
    async () => { await withIntegrationDatabaseFixture(prepareNativeIntegrationFixture)(); });
beforeEach(drainIntegrationDatabaseFixtures);
afterEach(drainIntegrationDatabaseFixtures);

afterAll(

    /**
     * Await all registered Event fixture callbacks before closing this file's integration datasource.
     * Cases retain their own native operation outcomes while the shared lifetime owner prevents teardown
     * from outrunning registered work. This hook performs no Event deletion or installed-data conversion.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();
        await closeIntegrationDatabase();
    });

/**
 * Register native Event stories covering saved creation/settings, attendance, discovery and deletion.
 * The cases reuse distinct prepared owner/participant Profiles but create their own Events and actual child rows.
 * Capacity and deadline-link observations remain separate persisted witnesses; owner-as-member admission does
 * not imply attendance. Setup, draining and datasource closure remain with this file's surrounding hooks.
 */
describe('event user stories', () => {

    /** Keep the original stored Session check even when authority comes entirely from Everyone. */
    it('rejects an obsolete Profile-less Session before a public Event deletion', withIntegrationDatabaseFixture(async function publicEventDeletion() {
        const eventId = await createIntegrationEvent(owner.id, 'Public Delete with a stored Session');
        const resource = {resourceType: 'event' as const, resourceId: eventId};
        await withLockedPermissionWrite(resource, [], manager =>
            writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'everyone'}, [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {capability: 'resource.delete', responsibility: 'use', value: 'allow'},
            ]));
        const request = await persistIntegrationPermissionSession();
        const previous = captureApiSessionAdmission(request);

        // Rotate only the stored request generation. The Everyone grants would otherwise permit deletion.
        rotateFrontendSessionContext(request.session);
        await persistSession(request.session);
        await expect(removePreparedEvent(eventId, previous)).rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
        expect(await eventService.getEventById(eventId)).not.toBeNull();
        await removePreparedEvent(eventId, captureApiSessionAdmission(request));
        expect(await eventService.getEventById(eventId)).toBeNull();
    }));

    /** An Event's Delete grant does not supply a linked tool's independent authority. */
    it('checks every linked tool owner before an Event cascade clears any rows or access', withIntegrationDatabaseFixture(async function eventCascadeAuthority() {
        const eventId = await createIntegrationEvent(owner.id, 'Protected Event cascade');
        const activityId = randomUUID();
        const packingId = randomUUID();
        await activityService.createActivityPlan(activityId, owner.id, 'Owned Activity', '', '2027-06-01', '2027-06-03', eventId);
        const driversId = await driverService.createDriversList(owner.id, 'Owned Drivers', '', eventId);
        await packingService.createPackingList(packingId, participant.id, 'Separately owned Packing', '', eventId);
        const groups = AppDataSource.getRepository(PermissionGroup);
        const permissionGroups = await groups.save([
            {id: randomUUID(), resourceType: 'event', resourceId: eventId, policyData: inlinePolicyData('event'), name: 'Event access'},
            {id: randomUUID(), resourceType: 'activity', resourceId: activityId, policyData: inlinePolicyData('activity'), name: 'Activity access'},
            {id: randomUUID(), resourceType: 'drivers', resourceId: driversId, policyData: inlinePolicyData('drivers'), name: 'Drivers access'},
            {id: randomUUID(), resourceType: 'packing', resourceId: packingId, policyData: inlinePolicyData('packing'), name: 'Packing access'},
        ]);
        const originalGroups = await Promise.all(permissionGroups.map(group => groups.findOneByOrFail({id: group.id})));

        // The named Packing editor can archive and share the title grant, while only the actual owner has Delete here.
        const packingResource = {resourceType: 'packing' as const, resourceId: packingId};
        await withLockedPermissionWrite(packingResource, [owner.id], manager =>
            writePermissionDecisions(manager, packingResource, {kind: 'personal', profileId: owner.id}, [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {capability: 'resource.title.edit', responsibility: 'use', value: 'allow'},
                {capability: 'resource.title.edit', responsibility: 'share', value: 'allow'},
                {capability: 'resource.archive.manage', responsibility: 'use', value: 'allow'},
            ]));
        const policies = AppDataSource.getRepository(PermissionPersonalPolicy);
        const delegate = await policies.findOneByOrFail({...packingResource, profile: {id: owner.id}});
        const organizer = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const packingOwner = captureApiSessionAdmission(await persistIntegrationPermissionSession(participant));
        expect(await readPermissionListSettings('packing', packingId, organizer)).toMatchObject({
            editableFields: expect.arrayContaining(['title']),
            capabilities: {manageArchive: true, managePermissions: true, remove: false},
        });
        await expect(removePreparedEvent(eventId, organizer)).rejects.toMatchObject({code: 'FORBIDDEN'});
        expect(await eventService.getEventById(eventId)).not.toBeNull();
        expect(await activityService.getActivityPlanById(activityId)).toMatchObject({eventId});
        expect(await getListSnapshotRoot('drivers', driversId)).toMatchObject({eventId});
        const packing = await getListSnapshotRoot('packing', packingId);
        expect(packing).toMatchObject({eventId, ownerId: participant.id});
        for (const group of originalGroups) {
            expect(await groups.findOneByOrFail({id: group.id})).toEqual(group);
        }
        expect(await policies.findOneByOrFail({id: delegate.id})).toEqual(delegate);

        // The independent owner can use native Delete. The Event owner can then cascade only through the remaining owned tools.
        await deletePreparedList(packingId, packingOwner, deletePacking);
        expect(await policies.existsBy({id: delegate.id})).toBe(false);
        await removePreparedEvent(eventId, organizer);
        expect(await eventService.getEventById(eventId)).toBeNull();
        expect(await activityService.getActivityPlanById(activityId)).toBeNull();
        expect(await getListSnapshotRoot('drivers', driversId)).toBeNull();
        expect(await getListSnapshotRoot('packing', packingId)).toBeNull();
        for (const group of originalGroups) {
            expect(await groups.existsBy({id: group.id})).toBe(false);
        }
    }));

    /**
     * Create an actual Event and a foreign owner's witness, then require owner-list filtering and saved creation fields.
     * Apply title/description and date/metadata changes through the existing DBAL methods, including opposite
     * flag transitions. Legacy owner membership is checked separately from attendance, and genuine Activity,
     * Packing and Drivers roots provide relationship-discovery witnesses without replacing their services.
     */
    it('creates, edits and discovers the actual Event and its linked modules', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Workflow event', 20);

        {

            // Inspect actual creation defaults and contrast a separately owned Event so owner-list filtering has a positive exclusion witness.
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

            // Update title and description through their native DBAL owners, then reread the saved Event instead of trusting the caller object.
            await eventService.updateEventTitle(eventId, 'Participant title');
            await eventService.updateEventDescription(eventId, 'Participant description');
            expect(await eventService.getEventById(eventId)).toMatchObject({
                title: 'Participant title',
                description: 'Participant description'
            });
        }

        {

            // Change saved dates and metadata, including form-to-column flag mappings and the opposite dietary option transition.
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

            // Check the native Event-owner membership exception separately; this does not create or count an attendance row.
            expect(await eventService.isRegisteredForEvent(owner.id, eventId)).toBe(true);
        }

        {

            // Create genuine linked Activity, Packing and Drivers roots through their services and require each relationship query to find its saved child.
            const activityId = await activityService.createActivityPlanTx(owner.id, 'Event activity', 'Shared', '2027-06-01', '2027-06-03', [], eventId);
            const packingId = await packingService.createPackingListTx(owner.id, 'Event packing', 'Shared', [], eventId);
            const driversId = await driverService.createDriversList(owner.id, 'Event drivers', 'Shared', eventId);
            expect((await eventService.getActivityPlansForEvent(eventId)).map((plan) => plan.id)).toContain(activityId);
            expect((await eventService.getPackingListsForEvent(eventId)).map((list) => list.id)).toContain(packingId);
            expect((await eventService.getDriverListsForEvent(eventId)).map((list) => list.id)).toContain(driversId);
        }
    }));

    /**
     * Register the participant through the native feature path and repeatedly update the same attendance identity.
     * Require dietary deduplication with saved allergy notes, then complete replacement by later scalar choices.
     * A later real Event supplies the chronological discovery witness; organizer date editing and deletion
     * finish against the original Event's registration with saved-date and absence checks.
     */
    it('retains native registration updates, dietary replacement, discovery and deletion', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Workflow event', 20);

        {

            // Register the actual participant through native admission and inspect its saved arrival and departure dates.
            await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            expect(await eventService.getRegistrationFor(participant.id, eventId)).toMatchObject({
                arrivalDate: '2027-06-01',
                departureDate: '2027-06-03'
            });
        }

        {

            // Update that same Profile/Event attendance repeatedly and require one registration rather than duplicate insertion.
            await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-02'});
            await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-02', departureDate: '2027-06-03'});
            expect(await eventService.getRegistrationsForEvent(eventId)).toHaveLength(1);
        }

        {

            // Submit duplicate dietary choices with allergy notes and inspect the canonical saved choices and supplementary text.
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

            // Replace earlier dietary state with successive scalar choices; the final saved set must contain only the latest choice.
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

            // Persist a later Event and real attendance on both so chronological participant discovery has two distinct dated witnesses.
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

            // Edit dates through the organizer registration operation using the actual saved registration ID and Event relationship.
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

            // Delete that actual registration through the native controller and reread absence under the same parent.
            await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            const registration = await eventService.getRegistrationFor(participant.id, eventId);
            const event = await eventService.getEventById(eventId);
            expect(await deleteRegistration(event!, String(registration!.id))).toBe(true);
            expect(await eventService.getRegistrationFor(participant.id, eventId)).toBeNull();
        }
    }));

    /**
     * Compare unlimited capacity with a one-place Event filled by the actual participant.
     * On a separate expired Event, issue a genuine one-use link and inspect it before native registration.
     * Submission must consume that token in the real registration transaction, after which link listing
     * reports consumed and the same bearer token no longer qualifies a deadline bypass.
     */
    it('retains unlimited and full capacity plus actual one-use deadline bypass consumption', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Unlimited event', null);

        {

            // Read unlimited capacity from the actual null-limit Event before any attendee is registered.
            expect(await isEventFull(eventId)).toBe(false);
        }

        {

            // Constrain that Event to one place, persist real attendance and require its current capacity calculation to report full.
            await eventService.updateEventMeta(eventId, {maxParticipants: 1});
            await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            expect(await isEventFull(eventId)).toBe(true);
        }

        {

            // Use a separate expired Event for the token story so capacity and deadline-use witnesses cannot accidentally share state.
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
