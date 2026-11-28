
/**
 * Exercises shared native and versioned Event operations directly against real metadata-backed persistence.
 * Cases protect legacy method-grant independence, privacy-selected generated views, creation/duplication
 * exclusions, scoped child deletion, current locked metadata and registration/capacity/deadline behavior.
 * Real concurrent registration and token-use contenders challenge the existing transaction owners;
 * generated response preparation is supplied as a controlled failing completion callback to test rollback.
 * An owned attendance-insert trigger identifies failure after token consumption, with saved rollback and
 * a successful registration control afterward. Legacy comparison cases keep real masks and defaults. Current attendance
 * commands use stored Sessions and explicit normalized grants without starting the HTTP application or a browser.
 */

import type {EventMetadataContract, NormalizedEventCreateInputContract} from '../../src/types/shared/ApiSchemas';
import {updateRootHeader} from '../../src/backend/modules/database/services/EntityLifecycleService';
import type {PermissionExplicitValue} from '../../src/types/server/PermissionTypes';
import {afterAll, beforeAll, describe, expect, it, afterEach} from 'vitest';
afterEach(drainIntegrationDatabaseFixtures);
import * as eventApi from '../../src/backend/controller/event/event';
import {eventFlow} from '../../src/backend/routes/eventFlow';
import {readPermissionPageEntry} from '../../src/backend/middleware/guestFlowFactory';
import {archivePermissionEntity, getArchiveStates, setPermissionAutomaticArchival} from '../../src/backend/modules/archive/lifecycle';
import {archiveKey} from '../../src/backend/modules/archive/policy';
import {readOverviewForProfile, saveOverviewVisibilityForProfile} from '../keywords/overviewKeywords';
import {readPreparedPermissionPolicy} from '../../src/backend/controller/entity/access';
import {createPreparedEvent, readPreparedCreationContext, readPreparedDuplicate} from '../../src/backend/controller/entity/creation';

import * as eventService from '../../src/backend/modules/database/services/event/EventService';
import * as adminService from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import * as invoiceService from '../../src/backend/modules/database/services/event/EventInvoiceService';
import {readEventRegistrationFinanceReview} from '../../src/backend/modules/invoice/reading/contributions';
import {readPermissionEventOrganizerEntry, readPermissionEventOrganizerView, readPermissionEventParticipantExport,
    readPermissionEventParticipantsView, readPermissionEventSettings, readPermissionEventThingsToDo,
    readPermissionEventView} from '../../src/backend/modules/event/reading/reading';
import {readPermissionEventMetadata, saveCurrentPermissionEventMetadata} from '../../src/backend/modules/event/management/metadata';
import {readPermissionHeaderPath} from '../../src/backend/modules/permissions/reading/reading';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {classifyApiError, validatedProblemBody} from '../../src/backend/modules/api/problem';
import {prepareValidatedJson} from '../../src/backend/modules/api/transport';
import type {Request} from 'express';

import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {randomUUID} from 'node:crypto';
import {
    registerAttendance, canBypassDeadlineWithToken, isEventFull, cancelRegistration, prepareEventAttendanceSave, applyEventAttendanceSave,
    createPermissionEventDeadlineLink, readPermissionEventDeadlineLinks, readPermissionEventRegistrationDates,
    revokePermissionEventDeadlineLink, savePermissionEventRegistrationDates,
} from '../../src/backend/modules/event/participation/registration';
import * as activityService from '../../src/backend/modules/database/services/activity/ActivityService';
import * as driverService from '../../src/backend/modules/database/services/lists/DriverService';
import {getListSnapshotRoot} from '../../src/backend/modules/database/services/lists/ListService';
import * as packingService from '../../src/backend/modules/database/services/lists/PackingService';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {EventInvoice} from '../../src/backend/modules/database/entities/event/EventInvoice';
import {EventInvoicePool} from '../../src/backend/modules/database/entities/event/EventInvoicePool';
import {EventRegBypassLink} from '../../src/backend/modules/database/entities/event/EventRegBypassLink';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import type {SessionLike} from '../../src/types/server/PermissionTypes';
import type {EventRegistrationReviewCommand} from '../../src/types/server/EventTypes';
import {persistSession} from '../../src/backend/modules/lib/identity/session';
import {rotateFrontendSessionContext} from '../../src/backend/modules/lib/identity/frontendSession';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {createIntegrationEvent, persistIntegrationPermissionSession, persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, initializeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let participant: Profile;
let other: Profile;
let editor: Profile;

/**
 * Project the supplied saved account Profile and its actual User relation into SessionLike.
 * Use the same explicit actor input for native/versioned method and ownership checks.
 * The helper creates no stored Session or cookie and does not independently authenticate or grant a permission.
 */
function sessionFor(profile: Profile): SessionLike {
    return {profile, auth: {user: profile.user!}};
}

/** Supply the current attendance contributor grants and persist the signer used by the real command. */
async function admitAttendanceContributor(id: string, profile: Profile) {
    const resource = {resourceType: 'event', resourceId: id} as const;
    await adminService.withLockedPermissionWrite(resource, [profile.id], manager =>
        writePermissionDecisions(manager, resource, {kind: 'personal', profileId: profile.id}, [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'self.contribute', responsibility: 'use', value: 'allow'},
        ]));
    return captureApiSessionAdmission(await persistIntegrationPermissionSession(profile));
}

/** Preview the real command and confirm the exact acknowledgement from its current report. */
async function confirmAttendance(id: string, admission: ReturnType<typeof captureApiSessionAdmission>, command: EventRegistrationReviewCommand) {
    const {reviewToken, prospectiveGroupIds} = await eventApi.reviewPreparedEventRegistrationChange(id, admission, command);
    return eventApi.savePreparedEventRegistrationChange(id, admission, command, {reviewToken, prospectiveGroupIds});
}

/**
 * Create an actual Event for this suite's saved owner with the supplied title and optional capacity.
 * The callers independently establish any attendance or permission needed for their story.
 */
function createEvent(title: string, capacity: number | null = 20): Promise<string> {
    return createIntegrationEvent(owner.id, title, capacity);
}

/**
 * Persist one independently named account/Profile pair with a fresh UUID-based username and email.
 * The name is display input while unique credentials preserve real account constraints even when a
 * local invocation reuses a prepared disposable schema. Return the actual saved Profile;
 * no shared seed account, surrounding rows or production identity constraint is replaced or deleted.
 */
function persistEventActor(name: string): Promise<Profile> {
    const identity = randomUUID();
    return persistIntegrationProfile({name, username: `event-${identity}`, email: `${identity}@example.invalid`});
}

beforeAll(

    /**
     * Drain earlier registered work and prepare the actual disposable schema and four actors inside the shared tracker.
     * Await preparation under the unchanged hook budget before versioned/native operation scenarios start.
     * This hook creates no HTTP app, current request Session, prevalidated output or permission evaluator mock.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();
        await withIntegrationDatabaseFixture(

            /**
             * Initialize the guarded disposable schema and save the owner, participant, other contender and editor.
             * The enclosing hook registers this complete asynchronous lifetime and retains its existing budget.
             * Each actor uses a unique real account identity; later cases create their own Events and explicit grants
             * rather than sharing an expected authorization or generated view result.
             */
            async function prepareOwnedFixture() {

                // Initialize only the guarded disposable schema before allocating identities for this operation cohort.
                await initializeIntegrationDatabase();

                // Keep owner, attendee, competing attendee and editor on distinct real accounts and Profiles.
                owner = await persistEventActor('Event owner');
                participant = await persistEventActor('Event participant');
                other = await persistEventActor('Other participant');
                editor = await persistEventActor('Event editor');

            })();
    }, 120_000);

afterAll(

    /**
     * Drain registered Event scenarios before closing this file's integration datasource.
     * Real operation, transaction and assertion outcomes remain with their cases.
     * The hook neither cancels a running writer nor activates normalized permission storage or routes.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();
        await closeIntegrationDatabase();
    });

/**
 * Register direct Event operation scenarios spanning generated views, independent legacy grants and native policy parity.
 * Each case creates its own persisted Event for the prepared actors and retains real metadata, registration,
 * child-scope and token transactions; controlled response preparation fails inside its existing completion seam.
 * This group defines the scenarios without HTTP/session middleware, and the vanished-Profile probe retains
 * its explicitly limited failure-phase evidence rather than establishing a post-consumption rollback witness.
 */
describe('versioned Event projections and native operation adoption', () => {

    /**
     * Admit the participant export in page and Settings with its own Use and ordinary Read.
     * The export includes a real attendee only after participant Read independently applies.
     * Revoking either required Use defeats the export without conferring organizer authority.
     */
    it('keeps Event participant export, information and Settings admission independent', withIntegrationDatabaseFixture(async () => {
        const id = await createIntegrationEvent(owner.id, 'Independent participant export');
        await eventService.register(id, '2027-06-01', '2027-06-03', participant.id);
        const resource = {resourceType: 'event', resourceId: id} as const;
        const target = {kind: 'personal', profileId: editor.id} as const;
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        const exportPeople = {capability: 'resource.export', responsibility: 'use', value: 'allow'} as const;
        await adminService.withLockedPermissionWrite(resource, [editor.id], manager =>
            writePermissionDecisions(manager, resource, target, [read, exportPeople]));
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));

        const view = await readPermissionEventView(id, admission);
        expect(view).toMatchObject({preparedSettings: true, information: {exportParticipants: true, participants: false},
            participationActions: {organizer: false}});
        const settings = await readPermissionEventSettings(id, admission);
        expect(settings.capabilities).toMatchObject({export: true, editHeader: false, managePermissions: false, duplicate: false, remove: false});
        expect(settings.editableFields).toEqual([]);
        expect(settings.access).toBeNull();
        expect(contractValidator('EventSettings')(settings)).toBe(true);
        await expect(readPermissionEventOrganizerView(id, admission)).rejects.toMatchObject({status: 403});
        expect(await readPermissionEventParticipantExport(id, admission)).toMatchObject({participants: {rows: []},
            participantCoverageComplete: false});

        // Participant Read adds names to the same export while attendance, contacts and dietary choices remain private.
        await adminService.withLockedPermissionWrite(resource, [editor.id], manager => writePermissionDecisions(manager, resource, target, [
            {capability: 'participants.read', responsibility: 'use', value: 'allow'},
        ]));
        const exportResult = await readPermissionEventParticipantExport(id, admission);
        expect(exportResult.participants.rows.map(row => row.profileId)).toEqual([participant.id]);
        expect(exportResult.participants.rows[0]).not.toHaveProperty('attendance');
        expect(exportResult.participants.rows[0]).not.toHaveProperty('email');
        expect(exportResult.participants.rows[0]).not.toHaveProperty('dietaryChoices');

        // The retained information grant cannot admit export or an otherwise empty Settings drawer.
        await adminService.withLockedPermissionWrite(resource, [editor.id], manager =>
            writePermissionDecisions(manager, resource, target, [{...exportPeople, value: 'inherit'}]));
        const rosterOnly = await readPermissionEventView(id, admission);
        expect(rosterOnly.information).toMatchObject({participants: true, exportParticipants: false});
        expect(rosterOnly).not.toHaveProperty('preparedSettings');
        await expect(readPermissionEventParticipantExport(id, admission)).rejects.toMatchObject({status: 403});
        await expect(readPermissionEventSettings(id, admission)).rejects.toMatchObject({status: 403});

        await adminService.withLockedPermissionWrite(resource, [editor.id], manager =>
            writePermissionDecisions(manager, resource, target, [{...read, value: 'inherit'}, exportPeople]));
        await expect(readPermissionEventParticipantExport(id, admission)).rejects.toMatchObject({status: 403});
    }));

    /**
     * Create from the generated input and inspect actual saved business fields and source permissions.
     * Save real source attendance and private archival/visibility state so those duplication exclusions
     * are observable. Create from the permitted copied form with independent destination audience defaults,
     * and independently check native normalization omits lifecycle/private state while the source survives.
     * Invalid date order and absent creation identity retain their own admission failures.
     */
    it('creates and duplicates through native Event validation with fresh destination permissions', withIntegrationDatabaseFixture(async () => {
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const everyone = {kind: 'audience', audience: 'everyone'} as const;
        const personal = {kind: 'personal', profileId: other.id} as const;
        const sourceRead = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        const sourceDescription = {capability: 'description.read', responsibility: 'use', value: 'deny'} as const;
        const values: NormalizedEventCreateInputContract = {title: 'Generated Event creator',
            startDate: '2027-06-01', endDate: '2027-06-03', maxParticipants: '24',
            bindingDeadline: '2027-05-20T12:30', deadlineTz: 'Europe/Berlin', requireDietaryInfo: true,
            allowDietComment: true, permissions: {policies: [{target: everyone, cells: [sourceRead]},
                {target: personal, cells: [sourceDescription]}], groups: []}};
        const result = await createPreparedEvent(values, undefined, admission,
            data => { expect(contractValidator('EntityCreationResult')(data)).toBe(true); });
        const sourceResource = {resourceType: 'event', resourceId: result.id} as const;

        // Native tinyint columns retain numeric flags; the bounded wire copy
        // below independently projects those same true and false values.
        expect(await eventService.getEventById(result.id)).toMatchObject({title: values.title, ownerId: owner.id,
            maxParticipants: 24, requireDietaryInfo: 1, allowDietComment: 1,
            allowRegDietUpdateAfterDeadline: 0, timezone: 'Europe/Berlin'});
        expect((await readPreparedPermissionPolicy(sourceResource, admission, everyone)).cells).toContainEqual(sourceRead);
        expect((await readPreparedPermissionPolicy(sourceResource, admission, personal)).cells).toEqual([sourceDescription]);

        // A real saved attendee makes exclusion observable. An empty source
        // cannot detect accidental copying or destructive movement of attendance.
        const savedOriginal = (await eventService.getEventById(result.id))!;
        await registerAttendance(savedOriginal, {arrivalDate: values.startDate, departureDate: values.endDate,
            dietary: ['MEAT']}, sessionFor(participant));
        const sourceAttendance = await eventService.getRegistrationsForEvent(result.id);
        expect(sourceAttendance).toHaveLength(1);
        expect(sourceAttendance[0]).toMatchObject({profileId: participant.id,
            arrivalDate: values.startDate, departureDate: values.endDate});

        const original = {type: 'event' as const, id: result.id};
        await archivePermissionEntity(original, admission);
        await setPermissionAutomaticArchival(original, {paused: true}, admission);
        await saveOverviewVisibilityForProfile(original, 'hidden', owner);

        const duplicate = await readPreparedDuplicate('event', result.id, admission);
        expect(duplicate.values).toMatchObject({requireDietaryInfo: true, allowDietComment: true,
            allowRegDietUpdateAfterDeadline: false, bindingDeadline: '', deadlineTz: 'Europe/Berlin'});
        expect(duplicate.formContext).toEqual(readPreparedCreationContext('event', admission.identity));
        const second = await createPreparedEvent({...duplicate.values,
            permissions: {policies: duplicate.formContext.policies, groups: []}}, undefined, admission,
        data => { expect(contractValidator('EntityCreationResult')(data)).toBe(true); });
        expect(second.id).not.toBe(result.id);
        expect(await eventService.getEventById(second.id)).toMatchObject({title: values.title, headerImg: null});
        const destination = {resourceType: 'event', resourceId: second.id} as const;
        const destinationEveryone = await readPreparedPermissionPolicy(destination, admission, everyone);
        expect(destinationEveryone.cells).toContainEqual({capability: 'description.read', responsibility: 'use', value: 'allow'});
        expect(destinationEveryone.cells).not.toContainEqual(sourceRead);
        expect(await readPreparedPermissionPolicy(destination, admission, personal)).toMatchObject({exists: false, cells: []});
        expect(await eventService.getRegistrationsForEvent(second.id)).toEqual([]);
        expect(await eventService.getRegistrationsForEvent(result.id)).toEqual(sourceAttendance);

        // Exercise the real native prefilled-create normalization too: hostile
        // lifecycle fields must never copy the original's archival/private state.
        const archivedOriginal = (await eventService.getEventById(result.id))!;
        const nativeInput = {title: `${values.title} native duplicate lifecycle`, startDate: archivedOriginal.startDate,
            endDate: archivedOriginal.endDate};
        const normalized = eventApi.preprocessCreate({...nativeInput,
            archivedAt: archivedOriginal.archivedAt, autoArchivePaused: archivedOriginal.autoArchivePaused});
        const nativeId = await eventApi.createEntity(owner.id, {...nativeInput, ...normalized});
        expect(nativeId).not.toBe(second.id);

        // Both destinations share one lifecycle comparison and one filtered native Overview read.
        const copies = [
            {type: 'event' as const, id: second.id, title: values.title},
            {type: 'event' as const, id: nativeId, title: nativeInput.title},
        ];
        const archiveStates = await getArchiveStates([original, ...copies]);
        const cards = await readOverviewForProfile({collection: 'owner', region: 'main', type: 'event', q: values.title}, owner);
        for (const copy of copies) {
            expect(archiveStates.get(archiveKey(copy))).toMatchObject({archived: false, autoArchivePaused: false});
            expect(cards.items.find(card => card.id === copy.id))
                .toMatchObject({title: copy.title, visibility: 'default', overviewHidden: false});
        }
        expect(archiveStates.get(archiveKey(original))?.archived).toBe(true);

        // Native cross-field rejection finishes before the creator is entered;
        // this outcome is confirmed validation rather than uncertain completion.
        await expect(async () => createPreparedEvent({...values, startDate: '2027-06-05'}, undefined, admission, () => undefined))
            .rejects.toMatchObject({name: 'ValidationError'});
        const anonymous = captureApiSessionAdmission(await persistIntegrationPermissionSession());
        await expect(async () => createPreparedEvent(values, undefined, anonymous, () => undefined)).rejects.toMatchObject({status: 401});
    }), 15_000);

    /**
     * Create genuine Activity, Packing and Drivers children and challenge a foreign parent plus a separately owned child.
     * Neither Event ownership nor a scoped URL may delete an unrelated or unowned resource.
     * Delete only the currently linked owned children through their existing operations and require their
     * rows to vanish while the parent Event remains present.
     */
    it('hard-deletes only currently linked owned children through their existing feature operations', withIntegrationDatabaseFixture(async () => {
        const id = await createEvent('Scoped hard deletion');
        const foreignId = await createEvent('Foreign deletion host');
        const activityId = randomUUID();
        const packingId = randomUUID();
        await activityService.createActivityPlan(activityId, owner.id, 'Delete Activity child', '', '2027-06-01', '2027-06-03', id);
        await packingService.createPackingList(packingId, owner.id, 'Delete Packing child', '', id);
        const driversId = await driverService.createDriversList(owner.id, 'Delete Drivers child', '', id);
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));

        // Challenge the foreign parent before deleting anything; the actual Activity row must survive that scoped refusal.
        await expect(eventApi.deletePreparedEventChild(foreignId, 'activity', activityId, admission, 'admin'))
            .rejects.toMatchObject({status: 404});
        expect(await activityService.getActivityPlanById(activityId)).not.toBeNull();

        // Event ownership or administration does not confer ownership of a child.
        const otherChild = randomUUID();
        await activityService.createActivityPlan(otherChild, participant.id, 'Other profile child', '', '2027-06-01', '2027-06-03', id);
        const otherResource = {resourceType: 'activity', resourceId: otherChild} as const;
        await adminService.withLockedPermissionWrite(otherResource, [owner.id], manager => writePermissionDecisions(manager,
            otherResource, {kind: 'personal', profileId: owner.id}, [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]));
        expect((await readPermissionEventThingsToDo(id, admission, true)).items.map(card => card.id)).toContain(otherChild);
        await expect(eventApi.deletePreparedEventChild(id, 'activity', otherChild, admission, 'admin'))
            .rejects.toMatchObject({status: 403});
        expect(await activityService.getActivityPlanById(otherChild)).not.toBeNull();

        for (const [type, childId] of [['activity', activityId], ['packing', packingId], ['drivers', driversId]] as const) {
            await eventApi.deletePreparedEventChild(id, type, childId, admission, 'admin');
        }
        expect(await activityService.getActivityPlanById(activityId)).toBeNull();
        expect(await getListSnapshotRoot('packing', packingId)).toBeNull();
        expect(await getListSnapshotRoot('drivers', driversId)).toBeNull();
        expect(await eventService.getEventById(id)).not.toBeNull();
    }));

    /**
     * Persist one real attendee, then write null, zero, reached and spare capacity limits directly as stored edge cases.
     * Read ordinary and organizer detail alongside the shared capacity operation on that same stored Event.
     * All three must agree on fullness while both admitted views retain the actual registration count.
     * Creation's separate positive-limit rule remains outside these direct fixture changes.
     */
    it('keeps ordinary and organizer Event views aligned with native capacity for absent, zero and reached limits', withIntegrationDatabaseFixture(async () => {
        const id = await createIntegrationEvent(owner.id, 'Shared Event capacity policy', 20);
        await eventService.register(id, '2027-06-01', '2027-06-03', participant.id);
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));

        // Persist the edge limits directly: creation still independently requires
        // positive capacity, while existing stored zero and NULL retain their meaning.
        for (const {limit, full} of [{limit: null, full: false}, {limit: 0, full: true},
        {limit: 1, full: true}, {limit: 2, full: false}]) {
            await eventService.updateEventProperties(id, {maxParticipants: limit});
            expect(await readPermissionEventView(id, admission)).toMatchObject({isFull: full, registrationCount: 1});
            expect(await readPermissionEventOrganizerView(id, admission)).toMatchObject({isFull: full, registrationCount: 1});
            expect(await isEventFull(id)).toBe(full);
        }
    }));

    /**
     * Keep the Event organizer and child Read gates separate from Event attachment display.
     * Actual attendance qualifies the Participant display grant. Once attendance ends, a named
     * display grant admits the same linked Activity without making the viewer a participant.
     */
    it('keeps Event coordination and Participant qualification separate from ordinary attachment Read', withIntegrationDatabaseFixture(async () => {
        const id = await createIntegrationEvent(owner.id, 'Shared Event child admission');
        const activityId = randomUUID();
        await activityService.createActivityPlan(activityId, owner.id, 'Related activity', '', '2027-06-01', '2027-06-03', id);
        const event = {resourceType: 'event', resourceId: id} as const;
        const activity = {resourceType: 'activity', resourceId: activityId} as const;
        const target = {kind: 'personal', profileId: editor.id} as const;
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        const attachments = {capability: 'event.attachments.read', responsibility: 'use', value: 'allow'} as const;
        await adminService.withLockedPermissionWrite(event, [editor.id], manager => writePermissionDecisions(manager, event, target, [
            read, {capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'},
        ]));
        await adminService.withLockedPermissionWrite(event, [], manager =>
            writePermissionDecisions(manager, event, {kind: 'audience', audience: 'participant'}, [attachments]));
        await adminService.withLockedPermissionWrite(activity, [editor.id], manager =>
            writePermissionDecisions(manager, activity, target, [read]));
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));

        /**
         * Read both Things-to-do views through their shared owner after each applicable grant change.
         * Denial withholds the collection. When admitted, only the actual attached Activity is returned.
         */
        async function expectRelatedContent(admitted: boolean): Promise<void> {
            for (const organizer of [false, true]) {
                const result = readPermissionEventThingsToDo(id, admission, organizer);
                if (admitted) expect((await result).items.map(item => item.id)).toEqual([activityId]);
                else await expect(result).rejects.toMatchObject({status: 403});
            }
        }

        // Coordination admits the organizer page without qualifying the Participant card-display grant.
        expect((await readPermissionEventOrganizerEntry(id, admission)).entry.kind).toBe('render');
        await expectRelatedContent(false);
        await eventService.register(id, '2027-06-01', '2027-06-03', editor.id);
        await expectRelatedContent(true);
        await eventService.deleteRegistrationFor(id, editor.id);
        await expectRelatedContent(false);
        await adminService.withLockedPermissionWrite(event, [editor.id], manager =>
            writePermissionDecisions(manager, event, target, [attachments]));
        expect(await eventService.getRegistrationFor(editor.id, id)).toBeNull();
        await expectRelatedContent(true);
    }));

    /**
     * Save two actual registrations, private dietary notes and an internal header path, then read as one participant.
     * The page retains own attendance and fullness, with the count admitted separately. It withholds the
     * other identity, roster, pool names and storage path. Header lookup, Finance eligibility, restricted
     * own-roster details and anonymous detail refusal remain independently observable.
     */
    it('projects only own attendance and counts without roster, invoice, account or storage details', withIntegrationDatabaseFixture(async () => {
        const id = await createIntegrationEvent(owner.id, 'Private Event projections');
        await updateRootHeader('event', id, 'uploads/private-event-storage.png');

        // Binary delivery resolves the internal path only under actual ordinary Read on this Event.
        const resource = {resourceType: 'event', resourceId: id} as const;
        await adminService.withLockedPermissionWrite(resource, [participant.id], manager =>
            writePermissionDecisions(manager, resource, {kind: 'personal', profileId: participant.id}, [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            ]));
        const participantAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(participant));
        expect(await readPermissionHeaderPath({resource, session: participantAdmission})).toBe('uploads/private-event-storage.png');
        await expect(readPermissionHeaderPath({resource, session: {}})).rejects.toMatchObject({status: 403});
        await eventService.register(id, '2027-06-01', '2027-06-03', participant.id, ['VEGAN']);
        await eventService.register(id, '2027-06-02', '2027-06-02', other.id, ['MEAT', 'ALLERGIES'], 'Private allergy');

        // Read as the actual participant and inspect the whitelist independently of the raw Event and other registration rows.
        const view = await readPermissionEventView(id, participantAdmission);
        expect(contractValidator('EventView')(view)).toBe(true);
        expect(view).toMatchObject({id, isFull: false, hasInvoicePools: false,
            registration: {arrivalDate: '2027-06-01', departureDate: '2027-06-03', dietary: ['VEGAN']},
            information: {participants: false, organizerFinance: false},
            participationActions: {organizer: false, removeRegistration: false}});
        expect(view).not.toHaveProperty('registrationCount');
        const serialized = JSON.stringify(view);
        for (const hidden of ['ownerId', 'participants', 'invoicePools', 'Private allergy', other.id,
            other.user!.email, 'private-event-storage']) {

            // The participants capability key is expected; a roster collection is forbidden.
            if (hidden !== 'participants') expect(serialized).not.toContain(hidden);
        }
        expect(view).not.toHaveProperty('participants');

        // Add a genuine pool to test the destination flag without exposing its private name or granting owner-only finance entry.
        await invoiceService.createPool(id, 'Private pool name', undefined, 'EQUAL', false, false, false);
        const withFinanceDestination = await readPermissionEventView(id, participantAdmission);
        expect(withFinanceDestination.hasInvoicePools).toBe(true);
        expect(JSON.stringify(withFinanceDestination)).not.toContain('Private pool name');
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        expect((await readPermissionEventView(id, ownerAdmission)).hasInvoicePools).toBe(false);
        const ownRoster = await readPermissionEventParticipantsView(id, participantAdmission);
        expect(ownRoster.participants.map(row => row.profileId)).toEqual([participant.id]);
        expect(ownRoster.participants[0]).toMatchObject({arrivalDate: '2027-06-01', departureDate: '2027-06-03',
            dietary: [{choice: 'VEGAN', additionalInfo: null}]});
        expect(ownRoster.hiddenParticipantCount).toBe(1);
        expect(ownRoster).not.toHaveProperty('dateTotals');
        expect(ownRoster).not.toHaveProperty('totals');
        await expect(readPermissionEventView(id, {})).rejects.toMatchObject({status: 403});

        // Admit the saved count without adding another attendee's private fields to ordinary detail.
        await adminService.withLockedPermissionWrite(resource, [participant.id], manager =>
            writePermissionDecisions(manager, resource, {kind: 'personal', profileId: participant.id}, [
                {capability: 'participants.read', responsibility: 'use', value: 'allow'},
            ]));
        const withCount = await readPermissionEventView(id, participantAdmission);
        expect(withCount.registrationCount).toBe(2);
        expect(JSON.stringify(withCount)).not.toContain(other.id);
    }));

    /**
     * Give an editor admin entry without roster authority, then replace it with roster authority alone.
     * The first state admits the admin page but refuses participant output; the second admits actual
     * participant/detail reads while refusing admin entry and registration removal. No neighboring method
     * permission substitutes for the operation under test.
     */
    it('keeps page, administration, roster and registration-management grants independent', withIntegrationDatabaseFixture(async () => {
        const id = await createEvent('Independent Event grants');
        await eventService.register(id, '2027-06-01', '2027-06-03', participant.id);

        const event = {resourceType: 'event', resourceId: id} as const;
        const target = {kind: 'personal', profileId: editor.id} as const;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));

        // Coordination permits organizer entry independently of complete roster information.
        await adminService.withLockedPermissionWrite(event, [editor.id], manager => writePermissionDecisions(manager, event, target, [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'},
        ]));
        expect((await readPermissionEventOrganizerEntry(id, admission)).entry.kind).toBe('render');
        await expect(readPermissionEventParticipantsView(id, admission)).rejects.toMatchObject({status: 403});

        // Switch to ordinary Read and roster-only authority, keeping both organizer and removal independently denied.
        await adminService.withLockedPermissionWrite(event, [editor.id], manager => writePermissionDecisions(manager, event, target, [
            {capability: 'assignments.others.manage', responsibility: 'use', value: 'deny'},
            {capability: 'participants.read', responsibility: 'use', value: 'allow'},
        ]));
        expect((await readPermissionEventOrganizerEntry(id, admission)).entry).toMatchObject({kind: 'denied', status: 403});
        const roster = await readPermissionEventParticipantsView(id, admission);
        expect(contractValidator('EventParticipants')(roster)).toBe(true);
        expect(roster.participants).toHaveLength(1);
        await expect(confirmAttendance(id, admission, {kind: 'remove', registrationId: roster.participants[0]!.id}))
            .rejects.toMatchObject({code: 'FORBIDDEN'});
        expect(await eventService.getRegistrationFor(participant.id, id)).not.toBeNull();
        expect((await readPermissionPageEntry(event, sessionFor(editor), admission)).entry.kind).toBe('render');
    }));

    /**
     * Persist a known deadline instant and Event zone, then compare title-only editor and owner metadata baselines.
     * The owner sees the local deadline representation, while the limited actor cannot edit hidden fields.
     * A title-only patch must preserve the stored instant, zone and omitted policy flag; replaying its
     * old current-value token after the title changes must reject.
     */
    it('preserves local deadline meaning and omitted metadata through a title-only locked update', withIntegrationDatabaseFixture(async () => {
        const id = await createIntegrationEvent(owner.id, 'Zoned Event metadata');
        await eventService.updateEventProperties(id, {bindingDeadline: '2027-06-01T10:20:30Z', timezone: 'Europe/Berlin',
            allowRegDietUpdateAfterDeadline: true});
        const event = {resourceType: 'event', resourceId: id} as const;
        await adminService.withLockedPermissionWrite(event, [editor.id], manager =>
            writePermissionDecisions(manager, event, {kind: 'personal', profileId: editor.id}, [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {capability: 'resource.title.edit', responsibility: 'use', value: 'allow'},
            ]));
        const editorAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const limited = await readPermissionEventMetadata(id, editorAdmission);
        expect(limited.values).toEqual({title: 'Zoned Event metadata'});
        await expect(saveCurrentPermissionEventMetadata(id, {location: 'Hidden update'}, limited.editToken, editorAdmission))
            .rejects.toMatchObject({status: 403});

        // Read the owner baseline with local deadline wording, then patch only title while preserving omitted stored policy and instant fields.
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const baseline = await readPermissionEventMetadata(id, ownerAdmission);
        expect(contractValidator('EventMetadata')({id, ...baseline, editableFields: Object.keys(baseline.values)})).toBe(true);
        expect(baseline.values).toMatchObject({bindingDeadline: '2027-06-01T12:20:30', deadlineTz: 'Europe/Berlin',
            allowRegDietUpdateAfterDeadline: true});
        await saveCurrentPermissionEventMetadata(id, {title: 'Changed Event title'}, baseline.editToken, ownerAdmission);
        const saved = (await eventService.getEventById(id))!;
        expect(new Date(saved.bindingDeadline!).toISOString()).toBe('2027-06-01T10:20:30.000Z');
        expect(saved.timezone).toBe('Europe/Berlin');
        expect(Boolean(saved.allowRegDietUpdateAfterDeadline)).toBe(true);
        await expect(saveCurrentPermissionEventMetadata(id, {title: 'Stale title'}, baseline.editToken, ownerAdmission))
            .rejects.toMatchObject({status: 412});
    }));

    /**
     * Submit generated-schema-valid but domain-invalid capacity, calendar, title and Unicode description inputs.
     * Require the actual feature rejection code and localized generated Problem representation in both locales.
     * Public detail must use localized explanations rather than the internal error message or submitted prose,
     * and every rejected input leaves the saved Event fields unchanged.
     */
    it('explains structurally valid metadata rejections after real admission without changing saved Event properties', withIntegrationDatabaseFixture(async () => {
        const id = await createIntegrationEvent(owner.id, 'Saved Event before invalid metadata');
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const baseline = await readPermissionEventMetadata(id, admission);
        const original = (await eventService.getEventById(id))!;

        // Keep transport-shape validity separate from real domain validation and inspect the localized failure without leaking submitted values.
        for (const {body, code} of [
            {body: {maxParticipants: 0}, code: 'EVENT_PARTICIPANT_LIMIT_INVALID'},
            {body: {startDate: '2030-02-30'}, code: 'EVENT_CALENDAR_DATE_INVALID'},
            {body: {title: '   '}, code: 'EVENT_TITLE_INVALID'},
            {body: {description: '😀'.repeat(8001)}, code: 'EVENT_DESCRIPTION_TOO_LONG'},
        ]) {
            expect(contractValidator('EventMetadataPatch')(body)).toBe(true);
            const error = await Promise.resolve()
                .then(() => saveCurrentPermissionEventMetadata(id, body, baseline.editToken, admission)).catch(failure => failure);
            expect(error).toMatchObject({name: 'APIError', status: 400, cause: code, data: {}});
            const problem = classifyApiError(error);
            for (const locale of ['en', 'de']) {
                const response = validatedProblemBody(problem, locale, 'persisted-event-metadata');
                expect(contractValidator('Problem')(response)).toBe(true);
                expect(response).toMatchObject({code, status: 400, params: {}});
                expect(response.detail).not.toContain('submitted values');
                expect(response.detail).not.toBe(error.message);
            }
            expect(await eventService.getEventById(id)).toMatchObject({title: original.title, description: original.description,
                maxParticipants: original.maxParticipants, startDate: original.startDate, endDate: original.endDate});
        }
    }));

    /**
     * Register the participant in a one-place Event and update that same saved attendance with later dates/diet.
     * Require a single registration with deduplicated/replaced dietary choices and saved allergy notes.
     * A different participant must still fail capacity admission rather than reusing the existing row's update exception.
     */
    it('updates existing attendance at capacity without duplicate registrations and replaces dietary choices', withIntegrationDatabaseFixture(async () => {
        const id = await createEvent('Full Event update', 1);
        const attendee = await admitAttendanceContributor(id, participant);
        const contender = await admitAttendanceContributor(id, other);
        await confirmAttendance(id, attendee, {kind: 'save', input: {arrivalDate: '2027-06-01', departureDate: '2027-06-03',
            dietary: ['MEAT', 'MEAT']}});
        expect((await eventService.getRegistrationFor(participant.id, id))?.dietaryChoices).toMatchObject([{choice: 'MEAT'}]);

        // Update the existing participant at full capacity and replace its dietary set rather than creating another registration.
        await confirmAttendance(id, attendee, {kind: 'save', input: {arrivalDate: '2027-06-02', departureDate: '2027-06-03',
            dietary: ['VEGAN', 'ALLERGIES'], allergyNotes: 'Peanuts'}});
        expect(await eventService.getRegistrationsForEvent(id)).toHaveLength(1);
        expect((await eventService.getRegistrationFor(participant.id, id))?.dietaryChoices)
            .toMatchObject([{choice: 'VEGAN'}, {choice: 'ALLERGIES', additionalInfo: 'Peanuts'}]);
        await expect(confirmAttendance(id, contender, {kind: 'save', input: {arrivalDate: '2027-06-01', departureDate: '2027-06-03'}}))
            .rejects.toMatchObject({status: 403, cause: 'EVENT_FULL'});
    }));

    /**
     * Race two genuine registration operations for a one-place Event and inspect both actual settled outcomes.
     * Exactly one succeeds and the other reports Event full; persistence contains only the winning Profile.
     * The winner can then update its existing registration without consuming another place or duplicating attendance.
     */
    it('serializes two new registrations for the final place and preserves the winner’s updates', withIntegrationDatabaseFixture(async () => {
        const id = await createEvent('One remaining Event place', 1);
        const body = {arrivalDate: '2027-06-01', departureDate: '2027-06-03'};
        const command = {kind: 'save', input: body} as const;
        const participantAdmission = await admitAttendanceContributor(id, participant);
        const otherAdmission = await admitAttendanceContributor(id, other);
        const participantReview = await eventApi.reviewPreparedEventRegistrationChange(id, participantAdmission, command);
        const otherReview = await eventApi.reviewPreparedEventRegistrationChange(id, otherAdmission, command);

        // Race two previously valid confirmations for the final place, requiring the exact full-capacity cause for the loser.
        const results = await Promise.allSettled([
            eventApi.savePreparedEventRegistrationChange(id, participantAdmission, command,
                {reviewToken: participantReview.reviewToken, prospectiveGroupIds: participantReview.prospectiveGroupIds}),
            eventApi.savePreparedEventRegistrationChange(id, otherAdmission, command,
                {reviewToken: otherReview.reviewToken, prospectiveGroupIds: otherReview.prospectiveGroupIds}),
        ]);
        expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
        expect(results.filter(result => result.status === 'rejected')).toEqual([
            expect.objectContaining({reason: expect.objectContaining({status: 403, cause: 'EVENT_FULL'})}),
        ]);
        const rows = await eventService.getRegistrationsForEvent(id);
        expect(rows).toHaveLength(1);

        // Recover the winning Profile from actual persistence, then require its existing-row update to preserve one attendance identity.
        const winner = rows[0]!.profileId === participant.id ? participant : other;
        const winnerAdmission = winner === participant ? participantAdmission : otherAdmission;
        await confirmAttendance(id, winnerAdmission, {kind: 'save', input: {...body, departureDate: '2027-06-02'}});
        expect(await eventService.getRegistrationsForEvent(id)).toHaveLength(1);
        expect(await eventService.getRegistrationFor(winner.id, id)).toMatchObject({departureDate: '2027-06-02'});
    }));

    /**
     * Capture an earlier Event with spare capacity, then persist an attendee and reduce the actual limit.
     * Invoke native registration with the stale captured row and require the locked current capacity to reject.
     * The existing attendance remains the sole saved registration, proving the caller's earlier projection does not decide the write.
     */
    it('uses locked current capacity instead of an earlier Event snapshot', withIntegrationDatabaseFixture(async () => {
        const id = await createEvent('Changed Event capacity', 20);
        const before = (await eventService.getEventById(id))!;
        await eventService.register(id, '2027-06-01', '2027-06-03', participant.id);
        await eventService.updateEventProperties(id, {maxParticipants: 1});

        // Submit the earlier caller row after capacity changed; only the current root under the real registration lock may decide admission.
        await expect(eventApi.registerAttendance(before,
            {arrivalDate: '2027-06-01', departureDate: '2027-06-03'}, {session: sessionFor(other)}))
            .rejects.toMatchObject({status: 403, cause: 'EVENT_FULL'});
        expect(await eventService.getRegistrationsForEvent(id)).toHaveLength(1);
    }));

    /**
     * Save an ordinary diet, close dietary changes and keep date updates allowed on the actual Event.
     * Omitted, empty and whitespace-only unused notes must remain equivalent while dates change.
     * Adding a real comment still rejects with the dedicated closed-dietary-policy cause and preserves saved choices.
     */
    it('accepts absent or blank unchanged dietary notes after the deadline without allowing real dietary edits', withIntegrationDatabaseFixture(async () => {
        const id = await createEvent('Dietary note equivalence');
        const body = {arrivalDate: '2027-06-01', departureDate: '2027-06-03', dietary: ['MEAT'] as const};
        const attendee = await admitAttendanceContributor(id, participant);
        await confirmAttendance(id, attendee, {kind: 'save', input: {...body, dietary: [...body.dietary]}});
        await eventService.updateEventProperties(id, {bindingDeadline: '2000-01-01T00:00:00Z',
            allowRegDateUpdatesAfterDeadline: true, allowRegDietUpdateAfterDeadline: false});

        // Treat unused omitted/empty/whitespace notes as equivalent while preserving independent closed-dietary and open-date policies.
        for (const notes of [{}, {allergyNotes: '', dietComment: ''}, {allergyNotes: '  ', dietComment: '  '}]) {
            await confirmAttendance(id, attendee, {kind: 'save', input: {...body, dietary: [...body.dietary], ...notes,
                departureDate: '2027-06-02'}});
        }
        expect(await eventService.getRegistrationFor(participant.id, id)).toMatchObject({departureDate: '2027-06-02',
            dietaryChoices: [{choice: 'MEAT', additionalInfo: null}]});
        await expect(confirmAttendance(id, attendee, {kind: 'save', input: {...body, dietary: ['MEAT', 'COMMENT'], dietComment: 'A real change'}}))
            .rejects.toMatchObject({status: 403, cause: 'EVENT_DIET_UPDATES_CLOSED'});
    }));

    /**
     * Compare native and reviewed own cancellation before attendance and after repeated successful removal.
     * After closing cancellation, both an actual registrant and an absent attendee must receive the same
     * policy refusal before deletion. Existing attendance remains, and missing Profile authentication retains its separate failure.
     */
    it('preserves native own-profile cancellation no-ops and checks the deadline before deleting attendance', withIntegrationDatabaseFixture(async () => {
        const id = await createEvent('Cancellation parity');
        const event = (await eventService.getEventById(id))!;
        const attendee = await admitAttendanceContributor(id, participant);
        const absent = await admitAttendanceContributor(id, other);
        const command = {kind: 'cancel'} as const;

        // An admitted profile without attendance is a successful native no-op,
        // including a second cancellation after another tab removed its row.
        await expect(cancelRegistration(event, sessionFor(participant))).resolves.toBe('Registration cancelled');
        await expect(confirmAttendance(id, attendee, command)).resolves.toEqual({changed: true});
        await eventService.register(id, '2027-06-01', '2027-06-03', participant.id);
        await expect(confirmAttendance(id, attendee, command)).resolves.toEqual({changed: true});
        await expect(confirmAttendance(id, attendee, command)).resolves.toEqual({changed: true});
        expect(await eventService.getRegistrationFor(participant.id, id)).toBeNull();

        await eventService.register(id, '2027-06-01', '2027-06-03', participant.id);
        await eventService.updateEventProperties(id, {bindingDeadline: '2000-01-01T00:00:00Z', allowRegCancelationAfterDeadline: false});
        const closed = (await eventService.getEventById(id))!;
        for (const [profile, admission] of [[participant, attendee], [other, absent]] as const) {
            await expect(cancelRegistration(closed, sessionFor(profile)))
                .rejects.toMatchObject({status: 403, cause: 'EVENT_CANCELLATION_CLOSED'});
            await expect(confirmAttendance(id, admission, command))
                .rejects.toMatchObject({status: 403, cause: 'EVENT_CANCELLATION_CLOSED'});
        }
        expect(await eventService.getRegistrationFor(participant.id, id)).not.toBeNull();
        const anonymous = captureApiSessionAdmission({sessionID: randomUUID(), session: {}, headers: {}} as Request);
        await expect(confirmAttendance(id, anonymous, command)).rejects.toMatchObject({status: 401});
    }));

    /**
     * Grant Everyone description editing and verify that ordinary Event Read is also required.
     * Once admitted, anonymous metadata exposes only the description and refuses a title edit.
     * Revoking description Edit defeats both a new baseline and the old token while preserving ordinary Read.
     */
    it('requires ordinary Read for anonymously granted Event metadata and withholds unrelated fields', withIntegrationDatabaseFixture(async () => {
        const id = await createIntegrationEvent(owner.id, 'Public Event description method');
        const resource = {resourceType: 'event', resourceId: id} as const;
        const everyone = {kind: 'audience', audience: 'everyone'} as const;
        const descriptionEdit = {capability: 'resource.description.edit', responsibility: 'use', value: 'allow'} as const;
        const anonymous = captureApiSessionAdmission({sessionID: randomUUID(), session: {}, headers: {}} as Request);
        await adminService.withLockedPermissionWrite(resource, [], manager => writePermissionDecisions(manager, resource, everyone, [
            {capability: 'description.read', responsibility: 'use', value: 'allow'}, descriptionEdit,
        ]));
        await expect(readPermissionEventView(id, anonymous)).rejects.toMatchObject({status: 403});
        await expect(readPermissionEventMetadata(id, anonymous)).rejects.toMatchObject({status: 403});
        await adminService.withLockedPermissionWrite(resource, [], manager => writePermissionDecisions(manager, resource, everyone, [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
        ]));
        const baseline = await readPermissionEventMetadata(id, anonymous);
        expect(baseline.values).toEqual({description: 'A production-shaped integration workflow'});
        await expect(saveCurrentPermissionEventMetadata(id, {title: 'Forbidden title'}, baseline.editToken, anonymous))
            .rejects.toMatchObject({status: 403});
        await saveCurrentPermissionEventMetadata(id, {description: 'Publicly edited description'}, baseline.editToken, anonymous);
        expect((await eventService.getEventById(id))!.description).toBe('Publicly edited description');

        // Revoke the actual public method and require current admission to defeat both a new metadata read and the old token.
        await adminService.withLockedPermissionWrite(resource, [], manager => writePermissionDecisions(manager, resource, everyone, [
            {...descriptionEdit, value: 'inherit'},
        ]));
        await expect(readPermissionEventMetadata(id, anonymous)).rejects.toMatchObject({status: 403});
        await expect(saveCurrentPermissionEventMetadata(id, {description: 'Revoked write'}, baseline.editToken, anonymous))
            .rejects.toMatchObject({status: 403});
        const ordinary = await readPermissionEventView(id, anonymous);
        expect(ordinary.title).toBe('Public Event description method');
        expect(ordinary).not.toHaveProperty('registrationCount');
        expect(ordinary).not.toHaveProperty('participants');
    }));

    /**
     * Use the real metadata baseline and title patch with a supplied precommit response-preparation callback.
     * That callback corrupts the outgoing generated shape and invokes the actual closed output validator.
     * Require its internal-error refusal and independently reread the original title, keeping the transaction
     * and validator real while controlling only the completion input.
     */
    it('rolls back a metadata write when its actual generated response preparation rejects', withIntegrationDatabaseFixture(async () => {
        const id = await createIntegrationEvent(owner.id, 'Event before failed delivery preparation');
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const baseline = await readPermissionEventMetadata(id, admission);
        await expect(saveCurrentPermissionEventMetadata(id, {title: 'Must roll back'}, baseline.editToken, admission,

            /**
             * Prepare a deliberately malformed generated response from the actual saved metadata supplied before commit.
             * Replace only its outgoing title with a numeric value and call the real closed response validator.
             * The expected internal-error rejection must roll back the actual title write; this callback starts
             * no HTTP delivery, second transaction, repository substitution or retry.
             */
            saved => {

                // Deliberately malformed output reaches the production generated validator,
                // exercising its failure while the actual metadata transaction is still open.
                const malformed = {id, ...saved, editableFields: Object.keys(saved.values),
                    values: {...saved.values, title: 42}} as unknown as EventMetadataContract;
                return prepareValidatedJson({} as Request, 'updateEventMetadata', 200, malformed);
            })).rejects.toMatchObject({code: 'INTERNAL_ERROR'});
        expect((await eventService.getEventById(id))!.title).toBe('Event before failed delivery preparation');
    }));

    /**
     * Issue a genuine one-use link for an expired Event and carry its bearer token through actual detail/guest entry reads.
     * Redirect and guest context inspection must leave saved usedCount zero and retain bypass validity.
     * A later real registration consumes the token, and both validity and management projection expose exhaustion afterward.
     */
    it('carries a bypass token through entry reads without consumption and spends it only on submission', withIntegrationDatabaseFixture(async () => {
        const id = await createEvent('Token continuity');
        await eventService.updateEventProperties(id, {bindingDeadline: '2000-01-01T00:00:00Z'});
        const organizer = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const attendee = await admitAttendanceContributor(id, participant);
        const link = await createPermissionEventDeadlineLink(id, {maxUses: 1}, organizer);

        // The canonical ordinary entry feeds the copied token into the same explicit guest projection used by the router.
        expect((await readPermissionPageEntry({resourceType: 'event', resourceId: id}, {}, undefined, link.token)).entry)
            .toMatchObject({kind: 'redirect', url: `/event/${id}/guest?regToken=${link.token}`});
        expect((await eventFlow.readGuestPageEntry(id, {}, link.token)).guest).toEqual({id, title: 'Token continuity'});
        expect(await canBypassDeadlineWithToken(id, link.token)).toEqual({ok: true, linkId: link.id});
        const storedLink = (await eventService.listDeadlineBypassLinks(id))[0];
        expect(storedLink.usedCount).toBe(0);
        expect(storedLink.maxUses).toBe(1);

        // Spend the token only through the actual admitted registration command, then inspect validity and management exhaustion.
        await confirmAttendance(id, attendee, {kind: 'save', input: {arrivalDate: '2027-06-01', departureDate: '2027-06-03', regToken: link.token}});
        expect(await canBypassDeadlineWithToken(id, link.token)).toEqual({ok: false});
        expect((await readPermissionEventDeadlineLinks(id, organizer)).items[0])
            .toMatchObject({status: 'consumed', token: link.token, remainingUses: 0});
    }));

    /**
     * Issue a two-use link, consume its first use through actual registration and verify remaining validity.
     * Race two different real Profiles for the final use and require one success plus one rejection.
     * The Event must retain two attendance rows and exactly two consumed uses, after which the same token is exhausted.
     */
    it('honors requested link uses and admits only one contender for its final use', withIntegrationDatabaseFixture(async () => {
        const id = await createEvent('Two-use Event link');
        await eventService.updateEventProperties(id, {bindingDeadline: '2000-01-01T00:00:00Z'});
        const organizer = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const link = await createPermissionEventDeadlineLink(id, {maxUses: 2}, organizer);
        const initial = await admitAttendanceContributor(id, participant);
        const first = await admitAttendanceContributor(id, other);
        const second = await admitAttendanceContributor(id, editor);
        const command = {kind: 'save', input: {arrivalDate: '2027-06-01', departureDate: '2027-06-03', regToken: link.token}} as const;
        await confirmAttendance(id, initial, command);
        expect((await eventService.listDeadlineBypassLinks(id))[0]).toMatchObject({maxUses: 2, usedCount: 1});
        expect(await canBypassDeadlineWithToken(id, link.token)).toMatchObject({ok: true});

        // Race two valid reviews for the final token use. Confirmation must check the budget after the competing write.
        const firstReview = await eventApi.reviewPreparedEventRegistrationChange(id, first, command);
        const secondReview = await eventApi.reviewPreparedEventRegistrationChange(id, second, command);
        const results = await Promise.allSettled([
            eventApi.savePreparedEventRegistrationChange(id, first, command,
                {reviewToken: firstReview.reviewToken, prospectiveGroupIds: firstReview.prospectiveGroupIds}),
            eventApi.savePreparedEventRegistrationChange(id, second, command,
                {reviewToken: secondReview.reviewToken, prospectiveGroupIds: secondReview.prospectiveGroupIds}),
        ]);
        expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
        expect(results.filter(result => result.status === 'rejected')).toEqual([
            expect.objectContaining({reason: expect.objectContaining({status: 403, cause: 'EVENT_DEADLINE_PASSED'})}),
        ]);
        expect(await eventService.getRegistrationsForEvent(id)).toHaveLength(2);
        const winner = results[0]?.status === 'fulfilled' ? other : editor;
        const loser = winner === other ? editor : other;
        expect(await eventService.getRegistrationFor(winner.id, id)).not.toBeNull();
        expect(await eventService.getRegistrationFor(loser.id, id)).toBeNull();
        expect((await eventService.listDeadlineBypassLinks(id))[0]).toMatchObject({maxUses: 2, usedCount: 2});
        expect(await canBypassDeadlineWithToken(id, link.token)).toEqual({ok: false});
    }));

    /**
     * Compare default one-use issuance with genuine expired and revoked links against a closed deadline.
     * Those invalid links must refuse through the feature's deadline cause. A valid Profile then reaches an owned
     * attendance-insert trigger after token consumption. Require that exact failure, unused token and absent attendance;
     * after removing the trigger, the same real Profile and token must successfully register and consume one use.
     */
    it('preserves default single-use issuance, expiry and revocation and rolls back consumption on a failed attendance write', withIntegrationDatabaseFixture(async () => {
        const id = await createEvent('Event link boundaries');
        const organizer = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const attendee = await admitAttendanceContributor(id, participant);
        const ordinary = await createPermissionEventDeadlineLink(id, {}, organizer);
        const expired = await createPermissionEventDeadlineLink(id, {maxUses: 2, expiresAt: '2000-01-01T00:00:00Z'}, organizer);
        const revoked = await createPermissionEventDeadlineLink(id, {maxUses: 2}, organizer);
        await revokePermissionEventDeadlineLink(id, revoked.id, organizer);
        await eventService.updateEventProperties(id, {bindingDeadline: '2000-01-01T00:00:00Z'});

        // Require actual expiry and revocation to refuse against the closed Event deadline before the separate write-failure probe.
        for (const link of [expired, revoked]) {
            await expect(confirmAttendance(id, attendee,
                {kind: 'save', input: {arrivalDate: '2027-06-01', departureDate: '2027-06-03', regToken: link.token}}))
                .rejects.toMatchObject({status: 403, cause: 'EVENT_DEADLINE_PASSED'});
        }

        // A valid Profile allows consumption to complete before the real attendance INSERT reaches this case-owned failure.
        const trigger = `reject_event_attendance_${randomUUID().replaceAll('-', '')}`;
        const failure = 'Controlled attendance write failure';
        const body = {arrivalDate: '2027-06-01', departureDate: '2027-06-03'};
        const command = {kind: 'save', input: {...body, regToken: ordinary.token}} as const;
        try {
            await AppDataSource.query(`CREATE TRIGGER ${trigger} BEFORE INSERT ON event_registrations FOR EACH ROW
                BEGIN IF NEW.event_id = '${id}' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = '${failure}'; END IF; END`);
            await expect(confirmAttendance(id, attendee, command)).rejects.toMatchObject({
                name: 'QueryFailedError', query: expect.stringMatching(/^INSERT INTO `event_registrations`/u),
                driverError: {sqlState: '45000', sqlMessage: failure},
            });
        } finally {
            await AppDataSource.query(`DROP TRIGGER IF EXISTS ${trigger}`);
        }
        const stored = (await eventService.listDeadlineBypassLinks(id)).find(link => link.id === ordinary.id)!;
        expect(stored).toMatchObject({maxUses: 1, usedCount: 0, usedAt: null});
        expect(await eventService.getRegistrationsForEvent(id)).toHaveLength(0);

        // Removing only the failure source must allow the unchanged token and Profile to complete the same real operation.
        await confirmAttendance(id, attendee, command);
        expect((await eventService.listDeadlineBypassLinks(id)).find(link => link.id === ordinary.id))
            .toMatchObject({usedCount: 1, profileId: participant.id});
        expect(await eventService.getRegistrationFor(participant.id, id)).toMatchObject(body);
    }));

    /**
     * Qualify a real deadline-bypass registration without writing attendance, token use or membership.
     * Prepare again on a new held transaction, then apply through the existing writer. Inspect the resulting
     * registration, dietary and default assignment records to prove the preview and write share admission only.
     */
    it('prepares attendance without writes before applying the same rules and real default-pool writer', withIntegrationDatabaseFixture(async () => {
        const id = await createEvent('Prepared attendance', 1);
        await eventService.updateEventProperties(id, {bindingDeadline: '2000-01-01T00:00:00Z'});
        const issuer = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const offer = await createPermissionEventDeadlineLink(id, {}, issuer);
        const poolId = await invoiceService.createPool(id, 'Default attendance pool', undefined, 'EQUAL', true, false, false);
        const body = {arrivalDate: '2027-06-01', departureDate: '2027-06-03', dietary: ['VEGAN', 'ALLERGIES'], allergyNotes: '  Soy  '};

        // Preview releases the held token without spending it and does not allocate an attendance row.
        await eventService.withLockedRegistration(id, async (manager, event) => {
            const plan = await prepareEventAttendanceSave(manager, event!, participant.id, body, offer.token);
            expect(plan).toMatchObject({profileId: participant.id, priorRegistrationId: null, allergyNotes: 'Soy',
                deadlineLink: {id: offer.id, maxUses: 1, usedCount: 0}});
            expect(JSON.stringify(plan)).not.toContain(offer.token);

            // The actual default pool can be projected without inventing a registration, payable share or receipt.
            const finance = await readEventRegistrationFinanceReview(manager, id, {kind: 'save', profileId: participant.id, registrationId: null});
            expect(finance).toMatchObject({registrations: [{registrationId: null, profileId: participant.id, before: [], proposed: [
                {kind: 'financial-participation', pool: {id: poolId}, membership: {factor: 1, isExempt: false}, payer: null},
            ]}], pools: [{poolId, enrollDefault: true}]});
        });
        expect(await eventService.getRegistrationFor(participant.id, id)).toBeNull();
        expect(await eventService.getDeadlineBypassToken(id, offer.token)).toMatchObject({usedCount: 0});
        expect(await invoiceService.listPools(id)).toEqual([expect.objectContaining({id: poolId, assignments: [], calculationRevision: 0})]);

        // Independently qualify the live state again and commit attendance, token use and enrollment together.
        await eventService.withLockedRegistration(id, async (manager, event) => {
            const plan = await prepareEventAttendanceSave(manager, event!, participant.id, body, offer.token);
            await applyEventAttendanceSave(manager, plan, null);
        });
        const stored = await eventService.getRegistrationFor(participant.id, id);
        expect(stored).toMatchObject({arrivalDate: body.arrivalDate, departureDate: body.departureDate, dietaryChoices: expect.arrayContaining([
            expect.objectContaining({choice: 'VEGAN'}), expect.objectContaining({choice: 'ALLERGIES', additionalInfo: 'Soy'}),
        ])});
        expect(await eventService.getDeadlineBypassToken(id, offer.token)).toMatchObject({usedCount: 1, profileId: participant.id});
        expect(await invoiceService.listPools(id)).toEqual([expect.objectContaining({id: poolId, calculationRevision: 1,
            assignments: [expect.objectContaining({registrationId: stored!.id})]})]);
    }));

    /**
     * Preserve multiple historical rows and their separate numeric scope. An organizer removal declines
     * a foreign Event row and removes only the selected local row. Own cancellation removes the remaining
     * local Profile rows. A shared transaction rollback restores attendance and cascaded pool membership.
     */
    it('keeps exact registration removal scopes and cascades on a supplied transaction', withIntegrationDatabaseFixture(async () => {
        const id = await createEvent('Prepared cancellation');
        const otherId = await createEvent('Foreign registration');
        const poolId = await invoiceService.createPool(id, 'Cancellation pool', undefined, 'EQUAL', true, false, false);
        const initial = await eventService.register(id, '2027-06-01', '2027-06-03', participant.id);
        const foreign = await eventService.register(otherId, '2027-06-01', '2027-06-03', participant.id);
        const registrationRepo = AppDataSource.getRepository(EventRegistration);

        // The current writer reuses an existing registration; persist a valid second row to witness historical multiplicity.
        const duplicate = await registrationRepo.save(registrationRepo.create({event: {id}, profile: {id: participant.id},
            arrivalDate: '2027-06-02', departureDate: '2027-06-03'}));
        const rolledBack = new Error('Controlled cancellation rollback');
        await expect(eventService.withLockedRegistration(id, async (manager) => {
            const target = {profileId: participant.id};
            const selected = await eventService.getEventRegistrationsForRemoval(manager, id, target);
            expect(selected.map(row => row.id)).toEqual([initial, duplicate.id]);
            expect(await eventService.deleteRegistration(id, foreign, manager)).toBe(false);
            expect(await eventService.deleteRegistration(id, duplicate.id, manager)).toBe(true);
            expect((await eventService.getEventRegistrationsForRemoval(manager, id, target)).map(row => row.id)).toEqual([initial]);

            // Self cancellation deletes the remaining row and the real default assignment on the same held manager.
            await eventService.deleteRegistrationFor(id, participant.id, manager);
            expect(await eventService.getEventRegistrationsForRemoval(manager, id, target)).toEqual([]);
            expect(await invoiceService.listPools(id, manager)).toEqual([expect.objectContaining({id: poolId, assignments: []})]);
            throw rolledBack;
        })).rejects.toBe(rolledBack);

        // Rollback restores both local rows and their real dependent assignment, with the foreign row always untouched.
        expect((await eventService.getRegistrationsForEvent(id)).map(row => row.id).sort((left, right) => left - right)).toEqual([initial, duplicate.id]);
        expect(await eventService.getRegistrationFor(participant.id, otherId)).toMatchObject({id: foreign});
        expect(await invoiceService.listPools(id)).toEqual([expect.objectContaining({id: poolId, calculationRevision: 1,
            assignments: [expect.objectContaining({registrationId: initial})]})]);
    }));

    /** Prepare a saved Session and a late registration command with a real deadline link and Finance pool. */
    async function prepareReviewedEventRegistration() {
        const id = await createEvent('Reviewed Event registration', 1);
        const resource = {resourceType: 'event', resourceId: id} as const;
        await eventService.updateEventProperties(id, {bindingDeadline: '2000-01-01T00:00:00Z', allowRegCancelationAfterDeadline: true});
        const issuance = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const token = await createPermissionEventDeadlineLink(id, {}, issuance);
        const poolId = await invoiceService.createPool(id, 'Private finance pool for current attendance', undefined, 'EQUAL', true, false, false);

        /** Change only the selected actor's ordinary rights on this real Event. */
        function setRegistrationRights(value: PermissionExplicitValue) {
            return adminService.withLockedPermissionWrite(resource, [participant.id], manager => writePermissionDecisions(manager, resource,
                {kind: 'personal', profileId: participant.id}, [
                    {capability: 'resource.read', responsibility: 'use', value}, {capability: 'self.contribute', responsibility: 'use', value},
                ]));
        }
        await setRegistrationRights('allow');
        const request = await persistIntegrationPermissionSession(participant);
        const admission = captureApiSessionAdmission(request);
        const command = {kind: 'save', input: {arrivalDate: '2027-06-01', departureDate: '2027-06-03',
            dietary: ['VEGAN'], regToken: token.token}} satisfies EventRegistrationReviewCommand;
        return {id, poolId, token, request, admission, command, setRegistrationRights};
    }

    /** Compare actual live sources, protect proposed information, and spend the token only on a committed save. */
    it('reviews persisted Event registration sources before spending a deadline token', withIntegrationDatabaseFixture(async () => {
        const {id, poolId, token, admission, command} = await prepareReviewedEventRegistration();
        const childId = randomUUID();
        const child = {resourceType: 'packing', resourceId: childId} as const;
        await packingService.createPackingList(childId, owner.id, 'Private child for genuine participants', '', id);
        await adminService.withLockedPermissionWrite(child, [], manager => writePermissionDecisions(manager, child,
            {kind: 'audience', audience: 'participant'}, [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]));

        // Proposed authority cannot disclose the linked child or pool, even when actual attendance will grant access.
        const preview = await eventApi.reviewPreparedEventRegistrationChange(id, admission, command);
        expect(preview.disclosure).toBe('limited');
        expect(preview.contributions).toEqual(expect.arrayContaining([expect.objectContaining({sourceEffect: 'added',
            content: expect.objectContaining({kind: 'event-registration', arrivalDate: '2027-06-01'})})]));
        const presented = JSON.stringify(preview);
        for (const hidden of [token.token, childId, poolId, 'Private child for genuine participants', 'Private finance pool for current attendance']) {
            expect(presented).not.toContain(hidden);
        }
        const ack = {reviewToken: preview.reviewToken, prospectiveGroupIds: []};
        expect(await eventService.getRegistrationFor(participant.id, id)).toBeNull();
        await expect(eventApi.savePreparedEventRegistrationChange(id, admission,
            {...command, input: {...command.input, arrivalDate: '2027-06-02'}}, ack)).rejects.toMatchObject({code: 'PRECONDITION_FAILED'});

        // A recalculation-only invalidation must not retire this registration's unchanged enrollment and confirmation.
        await eventService.withLockedRegistration(id, manager => invoiceService.invalidateEventPools(manager, id));
        expect(await invoiceService.listPools(id)).toEqual([expect.objectContaining({id: poolId, calculationRevision: 1})]);
        expect(await eventApi.reviewPreparedEventRegistrationChange(id, admission, command)).toEqual(preview);

        // A failed fallible receipt rolls back attendance, the deadline use and default-pool enrollment together.
        const failure = new Error('Controlled prepared registration receipt failure');
        await expect(eventApi.savePreparedEventRegistrationChange(id, admission, command, ack, undefined, () => { throw failure; })).rejects.toBe(failure);
        expect(await eventService.getRegistrationFor(participant.id, id)).toBeNull();
        expect(await eventService.getDeadlineBypassToken(id, token.token)).toMatchObject({usedCount: 0});
        expect(await eventApi.savePreparedEventRegistrationChange(id, admission, command, ack)).toEqual({changed: true});
        const stored = await eventService.getRegistrationFor(participant.id, id);
        expect(stored).toMatchObject({arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        expect(await eventService.getDeadlineBypassToken(id, token.token)).toMatchObject({usedCount: 1});
    }));

    /** Seed late attendance and its attached invoice through held native writers for each cancellation case. */
    async function prepareReviewedCancellation() {
        const fixture = await prepareReviewedEventRegistration();
        const {id, poolId, token, command} = fixture;
        await eventService.withLockedRegistration(id, async (manager, event) => {
            const plan = await prepareEventAttendanceSave(manager, event!, participant.id, command.input, token.token);
            await applyEventAttendanceSave(manager, plan, null);
        });
        const stored = await eventService.getRegistrationFor(participant.id, id);
        const invoice = await AppDataSource.getRepository(EventInvoice).save({pool: {id: poolId}, registration: {id: stored!.id},
            amount: '12.34', description: 'Existing registration invoice'});
        return {...fixture, invoice};
    }

    /** Compare an actual invoice amount without binding an unrelated Finance calculation revision. */
    it('compares saved invoice effects independently of recalculation during own Event cancellation', withIntegrationDatabaseFixture(async () => {
        const {id, admission, command, invoice, setRegistrationRights} = await prepareReviewedCancellation();

        // An attendance update does not project deletion of the attached invoice.
        const update = await eventApi.reviewPreparedEventRegistrationChange(id, admission, command);
        expect(update.contributions.some(record => record.content.kind === 'own-invoice')).toBe(false);

        await setRegistrationRights('deny');
        const cancel = {kind: 'cancel'} as const;
        const cancellation = await eventApi.reviewPreparedEventRegistrationChange(id, admission, cancel);
        const oldAck = {reviewToken: cancellation.reviewToken, prospectiveGroupIds: []};
        await eventService.withLockedRegistration(id, manager => invoiceService.invalidateEventPools(manager, id));
        expect((await eventApi.reviewPreparedEventRegistrationChange(id, admission, cancel)).reviewToken).toBe(oldAck.reviewToken);

        // A changed amount is a genuinely different deletion consequence, so the same acknowledgement must now fail.
        await AppDataSource.getRepository(EventInvoice).update(invoice.id, {amount: '21.00'});
        await expect(eventApi.savePreparedEventRegistrationChange(id, admission, cancel, oldAck)).rejects.toMatchObject({code: 'PRECONDITION_FAILED'});
        await AppDataSource.getRepository(EventInvoice).update(invoice.id, {amount: '12.34'});
        expect((await eventApi.reviewPreparedEventRegistrationChange(id, admission, cancel)).reviewToken).toBe(oldAck.reviewToken);
    }));

    /** Keep own cancellation available after ordinary permission loss and require a fresh Session-bound review. */
    it('retains guarded own Event cancellation after ordinary permission loss and Session rotation', withIntegrationDatabaseFixture(async () => {
        const {id, token, request, admission, invoice, setRegistrationRights} = await prepareReviewedCancellation();
        await setRegistrationRights('deny');
        const cancel = {kind: 'cancel'} as const;
        const cancellation = await eventApi.reviewPreparedEventRegistrationChange(id, admission, cancel);
        expect(cancellation.contributions).toEqual(expect.arrayContaining([expect.objectContaining({sourceEffect: 'removed',
            content: expect.objectContaining({kind: 'event-registration'})}), expect.objectContaining({sourceEffect: 'removed',
            content: expect.objectContaining({kind: 'own-invoice', invoice: expect.objectContaining({id: String(invoice.id), amount: '12.34'})})})]));
        const oldAck = {reviewToken: cancellation.reviewToken, prospectiveGroupIds: []};

        // An older Session generation and an acknowledgement borrowed into the new generation each refuse.
        rotateFrontendSessionContext(request.session);
        await persistSession(request.session);
        await expect(eventApi.savePreparedEventRegistrationChange(id, admission, cancel, oldAck)).rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
        const current = captureApiSessionAdmission(request);
        await expect(eventApi.savePreparedEventRegistrationChange(id, current, cancel, oldAck)).rejects.toMatchObject({code: 'PRECONDITION_FAILED'});
        const reviewed = await eventApi.reviewPreparedEventRegistrationChange(id, current, cancel);
        expect(await eventApi.savePreparedEventRegistrationChange(id, current, cancel,
            {reviewToken: reviewed.reviewToken, prospectiveGroupIds: []})).toEqual({changed: true});
        expect(await eventService.getRegistrationFor(participant.id, id)).toBeNull();
        expect(await AppDataSource.getRepository(EventInvoice).existsBy({id: invoice.id})).toBe(false);
        expect(await eventService.getDeadlineBypassToken(id, token.token)).toMatchObject({usedCount: 1});
    }));

    /** An issued deadline link remains valid for both receivers after the issuer loses the Event authority. */
    it('keeps issued Event deadline uses independent of the issuer after permission loss', withIntegrationDatabaseFixture(async function issuedDeadlineLink() {
        const id = await createEvent('Deadline link after issuer permission loss');
        const resource = {resourceType: 'event', resourceId: id} as const;
        const issuer = {kind: 'personal', profileId: editor.id} as const;
        const recipient = {kind: 'personal', profileId: other.id} as const;
        const secondRecipient = {kind: 'personal', profileId: participant.id} as const;
        await eventService.updateEventProperties(id, {bindingDeadline: '2000-01-01T00:00:00Z'});
        /** Change only the issuer's separately qualified normalized Read and Coordination. */
        function setIssuerRights(value: PermissionExplicitValue) {
            return adminService.withLockedPermissionWrite(resource, [editor.id], manager => writePermissionDecisions(manager, resource, issuer, [
                {capability: 'resource.read', responsibility: 'use', value},
                {capability: 'assignments.others.manage', responsibility: 'use', value},
            ]));
        }
        await setIssuerRights('allow');
        const issuerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const link = await createPermissionEventDeadlineLink(id, {maxUses: 2}, issuerAdmission);
        expect((await readPermissionEventDeadlineLinks(id, issuerAdmission)).items).toEqual([
            expect.objectContaining({id: link.id, token: link.token, status: 'active'}),
        ]);

        const body = {arrivalDate: '2027-06-01', departureDate: '2027-06-03', regToken: link.token};
        const command = {kind: 'save', input: body} satisfies EventRegistrationReviewCommand;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(other));
        const secondAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(participant));
        await adminService.withLockedPermissionWrite(resource, [other.id], manager => writePermissionDecisions(manager, resource, recipient,
            [{capability: 'self.contribute', responsibility: 'use', value: 'allow'}]));
        await expect(eventApi.reviewPreparedEventRegistrationChange(id, admission, command)).rejects.toMatchObject({code: 'FORBIDDEN'});
        await adminService.withLockedPermissionWrite(resource, [other.id], manager => writePermissionDecisions(manager, resource, recipient,
            [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]));
        const review = await eventApi.reviewPreparedEventRegistrationChange(id, admission, command);

        // The issuer loses current management, independently of validity for each issued use.
        await setIssuerRights('deny');
        await expect(createPermissionEventDeadlineLink(id, {maxUses: 2}, issuerAdmission)).rejects.toMatchObject({code: 'FORBIDDEN'});
        await expect(readPermissionEventDeadlineLinks(id, issuerAdmission)).rejects.toMatchObject({code: 'FORBIDDEN'});
        await adminService.withLockedPermissionWrite(resource, [participant.id], manager =>
            writePermissionDecisions(manager, resource, secondRecipient, [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]));
        await expect(confirmAttendance(id, secondAdmission, command)).rejects.toMatchObject({code: 'FORBIDDEN'});
        // Seed a distinct prior update time so a same-second save cannot conceal the existing tracking update.
        await AppDataSource.query('UPDATE event_reg_links SET updated_at = ? WHERE id = ?', ['2000-01-01 00:00:00', link.id]);
        const unused = await eventService.getDeadlineBypassToken(id, link.token);
        expect(unused).toMatchObject({usedCount: 0, maxUses: 2, usedAt: null, track: {updatedAt: expect.any(Date)}});

        // The prepared permission check does not change native use accounting or last-recipient attribution.
        await expect(eventApi.savePreparedEventRegistrationChange(id, admission, command,
            {reviewToken: review.reviewToken, prospectiveGroupIds: []})).resolves.toEqual({changed: true});
        const preparedUse = await eventService.getDeadlineBypassToken(id, link.token);
        expect(preparedUse).toMatchObject({usedCount: 1, profileId: other.id, usedAt: expect.any(Date)});
        expect(preparedUse!.track.updatedAt.getTime()).toBeGreaterThan(unused!.track.updatedAt.getTime());
        await adminService.withLockedPermissionWrite(resource, [participant.id], manager =>
            writePermissionDecisions(manager, resource, secondRecipient, [{capability: 'self.contribute', responsibility: 'use', value: 'allow'}]));
        await expect(confirmAttendance(id, secondAdmission, command)).resolves.toEqual({changed: true});
        expect(await eventService.getRegistrationFor(other.id, id)).not.toBeNull();
        expect(await eventService.getRegistrationFor(participant.id, id)).not.toBeNull();
        expect(await eventService.getDeadlineBypassToken(id, link.token)).toMatchObject({usedCount: 2, maxUses: 2,
            profileId: participant.id, usedAt: expect.any(Date)});
    }));

    /** Recheck native capacity on confirmation even if the actor holds both setup grants. */
    it('refuses a new registration at capacity even with Overbooking and a previously valid review', withIntegrationDatabaseFixture(async () => {
        const id = await createEvent('Reviewed capacity', 2);
        const resource = {resourceType: 'event', resourceId: id} as const;
        await eventService.register(id, '2027-06-01', '2027-06-03', owner.id);
        const target = {kind: 'personal', profileId: participant.id} as const;
        await adminService.withLockedPermissionWrite(resource, [participant.id], manager => writePermissionDecisions(manager, resource, target, [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'self.contribute', responsibility: 'use', value: 'allow'},
            {capability: 'event.configure', responsibility: 'use', value: 'allow'},
            {capability: 'event.overbooking.allow', responsibility: 'use', value: 'allow'},
        ]));
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(participant));
        const command = {kind: 'save', input: {arrivalDate: '2027-06-01', departureDate: '2027-06-03'}} satisfies EventRegistrationReviewCommand;
        const preview = await eventApi.reviewPreparedEventRegistrationChange(id, admission, command);
        await eventService.register(id, '2027-06-01', '2027-06-03', editor.id);
        await expect(eventApi.reviewPreparedEventRegistrationChange(id, admission, command))
            .rejects.toMatchObject({cause: 'EVENT_FULL', status: 403});
        await expect(eventApi.savePreparedEventRegistrationChange(id, admission, command,
            {reviewToken: preview.reviewToken, prospectiveGroupIds: []})).rejects.toMatchObject({cause: 'EVENT_FULL', status: 403});
        expect(await eventService.getRegistrationFor(participant.id, id)).toBeNull();
        expect(await eventService.getEventRegistrationCount(id, AppDataSource.manager)).toBe(2);
    }));

    /** An organizer needs actual Attendance Read for exact accepted dates, including edits of their own row. */
    it('prepares a scoped organizer date correction with live Coordination and Attendance Read', withIntegrationDatabaseFixture(async () => {
        const id = await createEvent('Scoped organizer correction');
        const foreign = await createEvent('Foreign organizer correction');
        const resource = {resourceType: 'event', resourceId: id} as const;
        const target = {kind: 'personal', profileId: editor.id} as const;
        const row = await eventService.register(id, '2027-06-01', '2027-06-03', editor.id);
        const foreignRow = await eventService.register(foreign, '2027-06-01', '2027-06-03', editor.id);
        await adminService.withLockedPermissionWrite(resource, [editor.id], manager => writePermissionDecisions(manager, resource, target, [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'},
            {capability: 'self.contribute', responsibility: 'use', value: 'deny'},
            {capability: 'participants.read', responsibility: 'use', value: 'deny'},
        ]));
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const proposed = {arrivalDate: '2027-06-02', departureDate: '2027-06-03'};
        await expect(readPermissionEventRegistrationDates(id, row, admission)).rejects.toMatchObject({code: 'FORBIDDEN'});
        await expect(savePermissionEventRegistrationDates(id, row, proposed, undefined, admission)).rejects.toMatchObject({code: 'FORBIDDEN'});
        await adminService.withLockedPermissionWrite(resource, [editor.id], manager => writePermissionDecisions(manager, resource, target,
            [{capability: 'event.attendance.read', responsibility: 'use', value: 'allow'}]));

        const initial = await readPermissionEventRegistrationDates(id, row, admission);
        expect(initial).toEqual({registrationId: row, values: {arrivalDate: '2027-06-01', departureDate: '2027-06-03'},
            editToken: expect.any(String)});
        await expect(readPermissionEventRegistrationDates(id, foreignRow, admission)).rejects.toMatchObject({code: 'NOT_FOUND'});
        await eventService.updateRegistrationDates(id, row, '2027-06-01', '2027-06-02');
        await expect(savePermissionEventRegistrationDates(id, row, proposed, initial.editToken, admission))
            .rejects.toMatchObject({code: 'PRECONDITION_FAILED'});
        const current = await readPermissionEventRegistrationDates(id, row, admission);
        await expect(savePermissionEventRegistrationDates(id, row, proposed, current.editToken, admission, () => {
            throw new Error('Date receipt preparation denied');
        })).rejects.toThrow('Date receipt preparation denied');
        expect(await readPermissionEventRegistrationDates(id, row, admission)).toEqual(current);
        const saved = await savePermissionEventRegistrationDates(id, row, proposed, current.editToken, admission);
        expect(saved).toEqual({registrationId: row, values: proposed, editToken: expect.any(String)});
        expect(await eventService.getRegistrationFor(editor.id, foreign)).toMatchObject({id: foreignRow, arrivalDate: '2027-06-01'});

        // A valid exact-repeat save still invalidates the saved revisions with the native status-specific result.
        const pools = AppDataSource.getRepository(EventInvoicePool);
        await pools.insert([{id: randomUUID(), name: 'Open date correction', event: {id}, status: 'OPEN', calculationRevision: 7},
            {id: randomUUID(), name: 'Closed date correction', event: {id}, status: 'CLOSED', calculationRevision: 7}]);
        await expect(savePermissionEventRegistrationDates(id, row, proposed, saved.editToken, admission)).resolves.toEqual(saved);
        const invalidated = (await pools.findBy({event: {id}})).map(pool => ({status: pool.status,
            calculationRevision: pool.calculationRevision, needsRecalculation: Boolean(pool.needsRecalculation)}));
        expect(invalidated).toEqual(expect.arrayContaining([
            expect.objectContaining({status: 'OPEN', calculationRevision: 8, needsRecalculation: false}),
            expect.objectContaining({status: 'CLOSED', calculationRevision: 8, needsRecalculation: true}),
        ]));
    }));

    /** Native deadline administration discloses its own current terms without exposing who used a link. */
    it('prepares native deadline-link management without recipient or result history', withIntegrationDatabaseFixture(async () => {
        const id = await createEvent('Guarded deadline link');
        const foreign = await createEvent('Foreign deadline link');
        const resource = {resourceType: 'event', resourceId: id} as const;
        const target = {kind: 'personal', profileId: editor.id} as const;
        await adminService.withLockedPermissionWrite(resource, [editor.id], manager => writePermissionDecisions(manager, resource, target,
            [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]));
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const input = {maxUses: 2, expiresAt: null};
        await expect(readPermissionEventDeadlineLinks(id, admission)).rejects.toMatchObject({code: 'FORBIDDEN'});
        await expect(createPermissionEventDeadlineLink(id, input, admission)).rejects.toMatchObject({code: 'FORBIDDEN'});
        await adminService.withLockedPermissionWrite(resource, [editor.id], manager => writePermissionDecisions(manager, resource, target,
            [{capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'}]));

        await expect(createPermissionEventDeadlineLink(id, input, admission, () => {
            throw new Error('Link receipt preparation denied');
        })).rejects.toThrow('Link receipt preparation denied');
        expect(await readPermissionEventDeadlineLinks(id, admission)).toEqual({items: []});
        const link = await createPermissionEventDeadlineLink(id, input, admission);
        const foreignLink = await eventService.createDeadlineBypassLink(foreign, owner.user!.id);
        const createdAt = (await eventService.getDeadlineBypassToken(id, link.token))!.track.createdAt.toISOString();
        await AppDataSource.transaction(manager => eventService.consumeDeadlineBypassToken(link.id, participant.id, manager));
        expect(await readPermissionEventDeadlineLinks(id, admission)).toEqual({items: [{...link, createdAt, expiresAt: null, remainingUses: 1,
            status: 'active'}]});
        await expect(revokePermissionEventDeadlineLink(id, foreignLink.id, admission)).resolves.toEqual({changed: true});
        await expect(revokePermissionEventDeadlineLink(id, randomUUID(), admission)).resolves.toEqual({changed: true});
        await expect(revokePermissionEventDeadlineLink(id, link.id, admission)).resolves.toEqual({changed: true});
        const earlier = new Date('2000-01-01T00:00:00.000Z');
        await AppDataSource.getRepository(EventRegBypassLink).update(link.id, {revokedAt: earlier});
        await expect(revokePermissionEventDeadlineLink(id, link.id, admission)).resolves.toEqual({changed: true});
        expect((await eventService.getDeadlineBypassToken(id, link.token))!.revokedAt!.getTime()).toBeGreaterThan(earlier.getTime());
        expect(await readPermissionEventDeadlineLinks(id, admission)).toEqual({items: [{...link, createdAt, expiresAt: null,
            remainingUses: 1, status: 'revoked'}]});
        expect(await eventService.getDeadlineBypassToken(foreign, foreignLink.token)).toMatchObject({id: foreignLink.id, usedCount: 0, revokedAt: null});
    }));

    /** Prepare equivalent Finance and event roles for the independent own and delegated removal cases. */
    async function prepareOrganizerRemoval() {
        const id = await createEvent('Organizer removal with protected finance');
        const resource = {resourceType: 'event', resourceId: id} as const;
        const poolId = await invoiceService.createPool(id, 'Protected removal pool', undefined, 'EQUAL', false, false, false);
        await adminService.withLockedPermissionWrite(resource, [editor.id], manager => writePermissionDecisions(manager, resource,
            {kind: 'personal', profileId: editor.id}, [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {capability: 'participants.read', responsibility: 'use', value: 'allow'},
                {capability: 'event.attendance.read', responsibility: 'use', value: 'allow'},
                {capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'},
            ]));
        const limited = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        return {id, poolId, limited};
    }

    /** Keep an organizer's attendance review actionable while concealing unrelated Finance effects. */
    it('protects concealed finance dependencies while comparing visible organizer removal effects', withIntegrationDatabaseFixture(async () => {
        const {id, poolId, limited} = await prepareOrganizerRemoval();
        const registrationId = await eventService.register(id, '2027-06-01', '2027-06-03', participant.id);
        const command = {kind: 'remove', registrationId: String(registrationId)} as const;
        const before = await eventApi.reviewPreparedEventRegistrationChange(id, limited, command);
        expect(before.warnings).toContain('registration-removal-finance');
        expect(before.contributions).toEqual(expect.arrayContaining([expect.objectContaining({subjectName: participant.name,
            sourceEffect: 'removed', content: expect.objectContaining({kind: 'event-registration'})})]));
        const acknowledgement = {reviewToken: before.reviewToken, prospectiveGroupIds: []};

        // A new finance dependency changes neither the report nor the receipt of the registration-only organizer.
        const invoices = AppDataSource.getRepository(EventInvoice);
        const privateInvoice = await invoices.save({pool: {id: poolId}, registration: {id: registrationId},
            amount: '34.56', description: 'Concealed attachment added after registration review'});
        expect(await eventApi.reviewPreparedEventRegistrationChange(id, limited, command)).toEqual(before);
        await invoices.update(privateInvoice.id, {amount: '67.89'});

        // A changed attendance record still requires new confirmation, independently of concealed finance.
        const registrations = AppDataSource.getRepository(EventRegistration);
        await registrations.update(registrationId, {arrivalDate: '2027-06-02'});
        await expect(eventApi.savePreparedEventRegistrationChange(id, limited, command, acknowledgement))
            .rejects.toMatchObject({code: 'PRECONDITION_FAILED'});
        await registrations.update(registrationId, {arrivalDate: '2027-06-01'});
        expect(await eventApi.reviewPreparedEventRegistrationChange(id, limited, command)).toEqual(before);
        expect(await eventApi.savePreparedEventRegistrationChange(id, limited, command, acknowledgement)).toEqual({changed: true});
        expect(await eventService.getRegistrationFor(participant.id, id)).toBeNull();
        expect(await invoices.existsBy({id: privateInvoice.id})).toBe(false);
    }));

    /** Compare the actual invoice deletion effect when the organizer has independent Finance authority. */
    it('compares a visible invoice amount during Finance-qualified organizer removal', withIntegrationDatabaseFixture(async () => {
        const {id, poolId} = await prepareOrganizerRemoval();
        const registrationId = await eventService.register(id, '2027-06-01', '2027-06-03', participant.id);
        const qualified = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const command = {kind: 'remove', registrationId: String(registrationId)} as const;
        const invoices = AppDataSource.getRepository(EventInvoice);
        const invoice = await invoices.save({pool: {id: poolId}, registration: {id: registrationId},
            amount: '34.56', description: 'Visible Finance removal dependency'});

        // The actual invoice appears for this viewer. A changed amount requires a fresh review before removal.
        const visible = await eventApi.reviewPreparedEventRegistrationChange(id, qualified, command);
        expect(visible.warnings).not.toContain('registration-removal-finance');
        expect(visible.contributions).toEqual(expect.arrayContaining([expect.objectContaining({sourceEffect: 'removed',
            content: expect.objectContaining({kind: 'own-invoice', invoice: expect.objectContaining({amount: '34.56'})})})]));
        await invoices.update(invoice.id, {amount: '67.89'});
        await expect(eventApi.savePreparedEventRegistrationChange(id, qualified, command,
            {reviewToken: visible.reviewToken, prospectiveGroupIds: []})).rejects.toMatchObject({code: 'PRECONDITION_FAILED'});
    }));

    /** Preserve a same-viewer Finance contribution and its stale comparison through organizer removal. */
    it('compares an organizer’s own retained invoice during registration removal', withIntegrationDatabaseFixture(async () => {
        const {id, poolId, limited} = await prepareOrganizerRemoval();
        const invoices = AppDataSource.getRepository(EventInvoice);

        // A removal submitted through the organizer path can still carry the same viewer's retained finance records.
        const ownRegistrationId = await eventService.register(id, '2027-06-01', '2027-06-03', editor.id);
        const ownInvoice = await invoices.save({pool: {id: poolId}, registration: {id: ownRegistrationId},
            amount: '12.34', description: 'Organizer’s own finance evidence'});
        const own = {kind: 'remove', registrationId: String(ownRegistrationId)} as const;
        const ownReport = await eventApi.reviewPreparedEventRegistrationChange(id, limited, own);
        expect(ownReport.warnings).toContain('registration-removal-finance');
        expect(ownReport.contributions).toEqual(expect.arrayContaining([expect.objectContaining({sourceEffect: 'removed',
            content: expect.objectContaining({kind: 'own-invoice', invoice: expect.objectContaining({amount: '12.34'})})})]));
        await invoices.update(ownInvoice.id, {amount: '23.45'});
        await expect(eventApi.savePreparedEventRegistrationChange(id, limited, own,
            {reviewToken: ownReport.reviewToken, prospectiveGroupIds: []})).rejects.toMatchObject({code: 'PRECONDITION_FAILED'});
        expect(await invoices.existsBy({id: ownInvoice.id})).toBe(true);
    }));

    /**
     * Save attendance under another Event and submit its registration ID through the current owner's different Event.
     * Both organizer date editing and removal must return scoped not-found rather than modifying that row.
     * Independently reread the original attendance date through its real parent afterward.
     */
    it('rejects foreign-event organizer edits and removals without changing the actual registration', withIntegrationDatabaseFixture(async () => {
        const id = await createEvent('Organizer target');
        const foreignId = await createEvent('Other Event');
        await eventService.register(foreignId, '2027-06-01', '2027-06-03', participant.id);
        const registration = (await eventService.getRegistrationFor(participant.id, foreignId))!;
        const organizer = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));

        // Keep the saved foreign registration under its actual parent while challenging organizer edit and removal through another Event.
        await expect(readPermissionEventRegistrationDates(id, registration.id, organizer)).rejects.toMatchObject({status: 404});
        await expect(savePermissionEventRegistrationDates(id, registration.id,
            {arrivalDate: '2027-06-02', departureDate: '2027-06-03'}, undefined, organizer)).rejects.toMatchObject({status: 404});
        await expect(confirmAttendance(id, organizer, {kind: 'remove', registrationId: String(registration.id)}))
            .rejects.toMatchObject({status: 404});
        expect((await eventService.getRegistrationFor(participant.id, foreignId))?.arrivalDate).toBe('2027-06-01');
    }));

    /**
     * Create actual Activity and Drivers children and read their admin and detail card projections as the Event owner.
     * Admin cards retain child-owner duplicate/delete controls while ordinary participant cards omit them.
     * A foreign Event URL must not archive one of those children, and its saved archive state remains unchanged.
     */
    it('retains organizer owner actions for Activity and Drivers children independently of participant cards', withIntegrationDatabaseFixture(async () => {
        const id = await createEvent('Mixed Event children');
        const activityId = randomUUID();
        await activityService.createActivityPlan(activityId, owner.id, 'Event activity', '', '2027-06-01', '2027-06-03', id);
        const driversId = await driverService.createDriversList(owner.id, 'Event drivers', '', id);
        await eventService.register(id, '2027-06-01', '2027-06-03', owner.id);
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));

        // Compare admin child-owner actions with ordinary detail cards while retaining the same persisted children and actor.
        const admin = await readPermissionEventThingsToDo(id, admission, true);
        expect(contractValidator('EventThingsToDo')(admin)).toBe(true);
        expect(admin.items.map(card => card.id)).toEqual(expect.arrayContaining([activityId, driversId]));
        for (const card of admin.items) expect(card.capabilities).toMatchObject({duplicate: true, remove: true});
        const detail = await readPermissionEventThingsToDo(id, admission);
        expect(detail.items.map(card => card.id)).toEqual(expect.arrayContaining([activityId, driversId]));
        for (const card of detail.items) {
            expect(card.capabilities?.duplicate ?? false).toBe(false);
            expect(card.capabilities?.remove ?? false).toBe(false);
        }

        // A scoped URL cannot archive a card belonging to another Event.
        const foreignEvent = await createEvent('Foreign child scope');
        await expect(eventApi.setPreparedEventChildArchived(foreignEvent, 'activity', activityId, true, admission, 'admin'))
            .rejects.toMatchObject({status: 404});
        expect((await activityService.getActivityPlanById(activityId))!.archivedAt).toBeNull();
    }));
});
