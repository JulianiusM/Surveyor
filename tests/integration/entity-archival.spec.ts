
/**
 * Exercises shared archival features, private overview placement and permanent deletion over real guarded database
 * fixtures. Explicit clocks and observed SQL waits separate eligibility discovery from locked rechecks. Temporary
 * file fixtures verify byte/reference retention; direct controller/feature callers do not claim HTTP/browser
 * behavior or whole-workflow atomicity beyond their actual transactions.
 */
import {generateUniqueId} from '../../src/backend/modules/lib/identity/generation';
import type {OverviewVisibilityResultContract} from '../../src/types/shared/ApiSchemas';
import type {OverviewCollection} from '../../src/types/server/UserTypes';
import type {EntityArchivalCountPrimaryLockWaitersInfo} from '../../src/types/tests/TestDomainTypes';
import type {Request} from 'express';
import type {ArchiveReference, PersonalVisibility} from '../../src/types/server/ArchiveTypes';
import type {EntityType} from '../../src/types/shared/UtilityTypes';
import type {SessionLike} from '../../src/types/server/PermissionTypes';

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {afterAll, beforeAll, beforeEach, describe, expect, it, afterEach} from 'vitest';
import * as eventController from '../../src/backend/controller/eventController';
import * as userController from '../../src/backend/controller/userController';
import * as entityArchival from '../../src/backend/modules/entityArchival';
import * as activityApi from '../../src/backend/controller/activityController';
import * as driversApi from '../../src/backend/controller/driversController';
import * as packingApi from '../../src/backend/controller/packingController';
import * as surveyApi from '../../src/backend/controller/surveyController';

import {archiveKey} from '../../src/backend/modules/archive/policy';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {prepareValidatedJson} from '../../src/backend/modules/api/transport';

import {projectEntityCard} from '../../src/backend/modules/lib/presentation/entityCards';
import {isOwner} from '../../src/backend/modules/permissions/legacy/evaluation';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {
    EntityVisibilityPreference,
} from '../../src/backend/modules/database/entities/archive/EntityVisibilityPreference';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {EventInvoice} from '../../src/backend/modules/database/entities/event/EventInvoice';
import {EventInvoicePool} from '../../src/backend/modules/database/entities/event/EventInvoicePool';
import {EventInvoiceShare} from '../../src/backend/modules/database/entities/event/EventInvoiceShare';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as activityService from '../../src/backend/modules/database/services/ActivityService';
import * as driverService from '../../src/backend/modules/database/services/DriverService';
import * as adminService from '../../src/backend/modules/database/services/EntityAdminService';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import * as eventService from '../../src/backend/modules/database/services/EventService';
import * as packingService from '../../src/backend/modules/database/services/PackingService';
import * as surveyService from '../../src/backend/modules/database/services/SurveyService';
import * as userService from '../../src/backend/modules/database/services/UserService';
import {PERM} from '../../src/backend/modules/lib/permissions';
import {
    createActivitySlotEntity, createPackingItemEntity, createProfileEntity,
} from '../factories/integrationEntityFactory';
import {persistIntegrationProfile, registerEventAttendance} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, initializeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';

import {observeQuery, requireQueryAttempt} from '../support/queryScheduling';

let owner: Profile;
let participant: Profile;
let temporaryDirectory: string;
const standaloneDeletionCase = 'preserves standalone roots during archive and restore but permanently removes them through existing delete operations';
let standaloneDeletionInput: Awaited<ReturnType<typeof prepareStandaloneDeletion>> | undefined;

/** Exercise shared lifecycle feature policy with real DBAL operations and the fixture owner's identity. */
function archiveAsOwner(reference: ArchiveReference, now?: Date) {
    return entityArchival.archiveEntity(reference, {}, {profile: owner, auth: {user: owner.user!}}, now);
}

/** Restore the actual root as its fixture owner through shared lifecycle policy and locked persistence. */
function restoreAsOwner(reference: ArchiveReference) {
    return entityArchival.restoreEntity(reference, {}, {profile: owner, auth: {user: owner.user!}});
}

/** Set only the real independent-schedule pause through the existing lifecycle feature. */
function pauseAsOwner(reference: ArchiveReference, paused: boolean) {
    return entityArchival.setAutomaticArchival(reference, {paused}, {profile: owner, auth: {user: owner.user!}});
}

/** The controller/feature checks current membership and target lifetime before the pure preference writer. */
async function setVisibility(profileId: string, reference: ArchiveReference, visibility: PersonalVisibility) {
    const profile = (await userService.getProfileById(profileId))!;
    const auth = profile.userId ? {user: {id: profile.userId}} : {guest: {id: profile.guestId!}};
    return userController.setPersonalVisibility(reference.type, reference.id, {visibility}, {profile, auth});
}

/** Supply only the actual response preparer's request metadata; business reads and writes stay real. */
function visibilityApiRequest(session: SessionLike): Request {
    return {apiActor: {...session, context: 'visibility-completion-context'},
        get: function localeHeader() { return 'en'; }} as unknown as Request;
}

// Create through the existing domain service so IDs, defaults, and ownership match
// real application entities. Tests choose an explicit clock rather than today's date.
async function createEvent(title: string, endDate = '2027-06-03'): Promise<ArchiveReference> {
    return {type: 'event', id: await eventService.createEventTx(owner.id, {
            title, startDate: '2027-06-01', endDate, timezone: 'UTC',
        })};
}

/** Create one actual root per domain without introducing a second lifecycle owner. */
async function createLifecycleRoot(type: EntityType): Promise<ArchiveReference> {
    switch (type) {
        case 'event': return createEvent('UUID identity Event');
        case 'activity': return {type, id: await activityService.createActivityPlanTx(
                owner.id, 'UUID identity Activity', '', '2027-06-01', '2027-06-03', [])};
        case 'packing': return {type, id: await packingService.createPackingListTx(owner.id, 'UUID identity Packing', '', [])};
        case 'drivers': return {type, id: await driverService.createDriversList(owner.id, 'UUID identity Drivers', '')};
        case 'survey': return {type, id: await surveyService.createSurveyTx(owner.id, 'UUID identity Survey', '', [])};
    }
}

/** Create the four independent roots before timing their unchanged archive, restore and delete chains. */
async function prepareStandaloneDeletion() {
    const activityId = await activityService.createActivityPlanTx(owner.id, 'Delete plan', '', '2027-06-01', '2027-06-03', []);
    const packingId = await packingService.createPackingListTx(owner.id, 'Delete packing', '', []);
    const driversId = await driverService.createDriversList(owner.id, 'Delete drivers', '');
    const surveyId = await surveyService.createSurveyTx(owner.id, 'Delete survey', '', []);
    return [
        {ref: {type: 'activity', id: activityId}, load: activityService.getActivityPlanById, remove: activityService.deleteActivityPlan},
        {ref: {type: 'packing', id: packingId}, load: packingService.getPackingListById, remove: packingService.deletePackingList},
        {ref: {type: 'drivers', id: driversId}, load: driverService.getDriversListById, remove: driverService.deleteDriversList},
        {ref: {type: 'survey', id: surveyId}, load: surveyService.getSurveyById, remove: surveyService.deleteSurvey},
    ] as const;
}

/** Full settings retain each feature's actual admission and wire projection. */
function readLifecycleSettings(reference: ArchiveReference, session: SessionLike) {
    switch (reference.type) {
        case 'event': return eventController.readEventSettings(reference.id, session);
        case 'activity': return activityApi.readActivitySettings(reference.id, session);
        case 'packing': return packingApi.readPackingSettings(reference.id, session);
        case 'drivers': return driversApi.readDriversSettings(reference.id, session);
        case 'survey': return surveyApi.readSurveySettings(reference.id, session);
    }
}

/** Observe queued primary-row reads without advancing either competing writer. */
async function expectPrimaryLockWaiters(id: string, expectedCount: number): Promise<void> {

    /**
     * Count matching currently executing locking reads in MariaDB’s process list without releasing either writer.
     */
    async function countPrimaryLockWaiters(): Promise<number> {
        const processes: EntityArchivalCountPrimaryLockWaitersInfo[] = await AppDataSource.query('SHOW FULL PROCESSLIST');
        let count = 0;
        for (const process of processes) {
            if (process.Info?.includes('FOR UPDATE') && process.Info.includes(id)) count++;
        }
        return count;
    }

    await expect.poll(countPrimaryLockWaiters, {timeout: 5000}).toBe(expectedCount);
}

/** Read the actual lifecycle snapshot and require the requested typed resource to remain present. */
async function state(ref: ArchiveReference) {
    const states = await entityArchival.getArchiveStates([ref]);
    expect(states.has(archiveKey(ref))).toBe(true);
    return states.get(archiveKey(ref))!;
}

// Inspect the actual controller projection, including membership and private placement.
// A preference row by itself must never be enough for this helper to find a card.
async function card(profile: Profile, ref: ArchiveReference, collection: OverviewCollection = 'owner') {
    const states = await entityArchival.getArchiveStates([ref]);
    const parentId = states.get(archiveKey(ref))?.eventId;
    const auth = profile.userId ? {user: {id: profile.userId}} : {guest: {id: profile.guestId!}};

    // Follow the same paged navigation as the UI. Children may be in an event sub-view or
    // ordinary fallback cards when the parent belongs to another region or is not a member.
    for (const region of ['main', 'hidden'] as const) {
        const prefix = `${collection}_${region}_`;
        let page = 1;
        let lastPage = 1;
        do {
            const view = await userController.getOverviewRegion({profile, auth}, {
                collection, region, [`${prefix}type`]: ref.type,
                [`${prefix}page`]: String(page), [`${prefix}childPage`]: String(page),
                ...(parentId ? {[`${prefix}event`]: parentId} : {}),
            });
            const found = [...view.items, ...(view.parent ? [view.parent] : [])]
                .find(item => item.type === ref.type && item.id === ref.id);
            if (found) return found;
            const count = view.parent ? view.parent.overview?.matching ?? 0 : view.totalCards;
            lastPage = Math.ceil(count / view.pageSize);
            page++;
        } while (page <= lastPage);
    }
    return undefined;
}

/** Prepare tracked schema/actors and the separate temporary file directory before lifecycle operations. */
beforeAll(async () => {
    await drainIntegrationDatabaseFixtures();

    /**
     * Initialize guarded storage and allocate actors/file ownership; the fixture wrapper retains asynchronous setup
     * failure/lifetime.
     */
    await withIntegrationDatabaseFixture(async function prepareOwnedFixture() {

        // The shared initializer verifies the dedicated disposable schema before rebuilding it.
        // File-preservation fixtures have their own OS-created directory, never the real uploads.
        await initializeIntegrationDatabase();
        owner = await persistIntegrationProfile({name: 'Archive organizer'});
        participant = await persistIntegrationProfile({name: 'Archive participant'});
        temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'surveyor-archival-test-'));

    })();
}, 120_000);

/** Drain preceding work and prepare only the selected standalone-deletion case’s prerequisite roots. */
beforeEach(async ({task}) => {
    await drainIntegrationDatabaseFixtures();
    standaloneDeletionInput = undefined;

    // Track only this selected case's prerequisite writes; every actual lifecycle
    // transition and its persistence/privacy oracle remains inside the test budget.
    if (task.name === standaloneDeletionCase) {
        standaloneDeletionInput = await withIntegrationDatabaseFixture(prepareStandaloneDeletion)();
    }
});
afterEach(drainIntegrationDatabaseFixtures);

/** Drain tracked operations, remove only this file’s allocated directory and close the database owner. */
afterAll(async () => {
    await drainIntegrationDatabaseFixtures();

    // Remove only the directory allocated by this suite, then release all DB connections.
    try {
        if (temporaryDirectory) await fs.rm(temporaryDirectory, {recursive: true, force: true});
    } finally { await closeIntegrationDatabase(); }
});

/**
 * Keep resource archival, current authority, personal placement and permanent removal distinct across real
 * concurrent operations.
 */
describe('authoritative archival and personal overview visibility', () => {

    /**
     * Resolve UUID aliases for every root type and recheck owner/delegated authority across archive, restore and
     * eligible scheduling commands.
     */
    it.each(['event', 'activity', 'packing', 'drivers', 'survey'] as const)(
        '%s settings and lifecycle commands preserve authority across UUID spellings', withIntegrationDatabaseFixture(async type => {
            const reference = await createLifecycleRoot(type);
            const alternate = {...reference, id: reference.id.toUpperCase()};
            const session: SessionLike = {profile: owner, auth: {user: owner.user!}};
            const canonical = await readLifecycleSettings(reference, session);
            const upper = await readLifecycleSettings(alternate, session);
            expect(upper.capabilities).toEqual(canonical.capabilities);
            expect(upper.archive).toEqual(canonical.archive);
            expect(upper.capabilities.manageArchive).toBe(true);

            // Alternate spelling changes neither the target nor its actual owner/grants.
            const outsider: SessionLike = {profile: participant, auth: {user: participant.user!}};
            await expect(entityArchival.archiveEntity(alternate, {}, outsider)).rejects.toMatchObject({status: 403});
            expect((await state(reference)).directArchived).toBe(false);
            expect(await archiveAsOwner(alternate)).toMatchObject({directArchived: true, canManage: true});
            expect((await readLifecycleSettings(alternate, session)).archive.direct).toBe(true);
            expect(await restoreAsOwner(alternate)).toMatchObject({directArchived: false, canManage: true});

            if (type === 'event' || type === 'activity') {
                expect(await pauseAsOwner(alternate, false)).toMatchObject({autoArchivePaused: false, canManageAutomation: true});
            }

            // Survey remains owner-only. Each other concrete domain exercises its
            // real grant/revoke path on the same root after owner restoration.
            if (type !== 'survey') {
                await adminService.addAdmin(type, reference.id, participant.id, PERM.EDIT_META);
                const delegate: SessionLike = {profile: participant, auth: {user: participant.user!}};
                expect(await entityArchival.archiveEntity(alternate, {}, delegate))
                    .toMatchObject({directArchived: true, canManage: true});
                await adminService.removeAdmin(type, reference.id, participant.id);
                await expect(entityArchival.restoreEntity(alternate, {}, delegate)).rejects.toMatchObject({status: 403});
                expect((await state(reference)).directArchived).toBe(true);
            }
        }),
    );

    let childParent: ArchiveReference;
    let foreignChildParent: ArchiveReference;

    /**
     * Use parent/child UUID aliases for Event-scoped lifecycle/deletion while refusing a foreign parent and
     * linked-child schedule.
     */
    it.each(['activity', 'packing', 'drivers'] as const)(
        'keeps %s Event-child lifecycle and deletion scoped across UUID spellings', withIntegrationDatabaseFixture(async function preservesChildUuidIdentity(type) {
            const parent = childParent ??= await createEvent('UUID identity parent');
            const id = type === 'activity'
                ? await activityService.createActivityPlanTx(owner.id, 'UUID child Activity', '', '2027-06-01', '2027-06-03', [], parent.id)
                : type === 'packing'
                    ? await packingService.createPackingListTx(owner.id, 'UUID child Packing', '', [], parent.id)
                    : await driverService.createDriversList(owner.id, 'UUID child Drivers', '', parent.id);
            const reference = {type, id};
            const session: SessionLike = {profile: owner, auth: {user: owner.user!}};

            await eventController.setEventChildArchived(parent.id.toUpperCase(), type, id.toUpperCase(), true, session);
            expect((await state(reference)).directArchived).toBe(true);
            await eventController.setEventChildArchived(parent.id, type, id.toUpperCase(), false, session);
            expect((await state(reference)).directArchived).toBe(false);

            // Case equivalence does not invent an independent schedule for a linked child.
            await expect(eventController.setEventChildAutomaticArchival(parent.id.toUpperCase(), type, id.toUpperCase(),
                {paused: true}, session)).rejects.toMatchObject({status: 409, cause: 'ARCHIVE_SCHEDULE_UNAVAILABLE'});
            const foreign = foreignChildParent ??= await createEvent('Different UUID identity parent');
            await expect(eventController.setEventChildArchived(foreign.id.toUpperCase(), type, id.toUpperCase(), true, session))
                .rejects.toMatchObject({status: 404});
            expect((await state(reference)).directArchived).toBe(false);

            await eventController.deleteEventChild(parent.id.toUpperCase(), type, id.toUpperCase(), session);
            expect(await getRootRepository(AppDataSource.manager, type).findOneBy({id})).toBeNull();
        }),
    );

    /**
     * Compare native and generated Overview projections, disclosing independent scheduling controls only to their
     * currently admitted managers.
     */
    it('projects native schedule controls only for admitted personal Overview actors and independent roots', withIntegrationDatabaseFixture(async function projectsOverviewSchedules() {
        const event = await createEvent('Projected Overview Event');
        const activity: ArchiveReference = {type: 'activity', id: await activityService.createActivityPlanTx(
                owner.id, 'Projected standalone Activity', '', '2027-06-01', '2027-06-03', [],
            )};
        const linked: ArchiveReference = {type: 'activity', id: await activityService.createActivityPlanTx(
                owner.id, 'Projected linked Activity', '', '2027-06-01', '2027-06-03', [], event.id,
            )};
        const packing: ArchiveReference = {type: 'packing', id: await packingService.createPackingListTx(owner.id, 'Projected Packing', '', [])};
        const drivers: ArchiveReference = {type: 'drivers', id: await driverService.createDriversList(owner.id, 'Projected Drivers', '')};
        const survey: ArchiveReference = {type: 'survey', id: await surveyService.createSurveyTx(owner.id, 'Projected Survey', '', [])};
        const ownerSession: SessionLike = {profile: owner, auth: {user: owner.user!}};

        // Native controller cards supply the authoritative schedule/capability
        // snapshot. Exercise the actual personal read, not an opt-in DTO fixture.
        for (const reference of [event, activity, linked, packing, drivers, survey]) {
            const native = (await card(owner, reference))!;
            expect(native).toBeDefined();
            const view = await userController.readOverview({collection: 'owner', region: 'main', type: reference.type,
                q: native.title, ...(reference === linked ? {eventId: event.id} : {})}, ownerSession);
            const projected = [...view.items, ...(view.parent ? [view.parent] : [])]
                .find(item => item.id === reference.id && item.type === reference.type);
            expect(projected, native.title).toBeDefined();
            expect(contractValidator('OverviewRegion')(view)).toBe(true);
            const scheduled = reference === event || reference === activity;
            expect(native.archive?.hasAutomaticSchedule).toBe(scheduled);
            expect(native.archive?.canManageAutomation).toBe(scheduled);
            expect(projected!.automation).toEqual(scheduled ? {paused: false, canManage: true} : undefined);
        }

        // A real participant can see the same Event while lacking its private
        // scheduler controls. Personal reads must omit even the pause state.
        await registerEventAttendance(event.id, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await pauseAsOwner(event, true);
        const participantSession: SessionLike = {profile: participant, auth: {user: participant.user!}};
        const nativeParticipant = (await card(participant, event, 'participant'))!;
        expect(nativeParticipant.archive).toMatchObject({hasAutomaticSchedule: true, autoArchivePaused: true, canManageAutomation: false});
        const participantView = await userController.readOverview({collection: 'participant', region: 'main', type: 'event', q: nativeParticipant.title}, participantSession);
        expect(participantView.items.find(item => item.id === event.id)?.automation).toBeUndefined();
        expect(projectEntityCard(nativeParticipant, isOwner(participantSession, nativeParticipant.ownerId)).automation).toBeUndefined();

        // Event Things to do keeps its established explicit schedule context,
        // including a false management flag. Personal admission remains separate.
        expect(projectEntityCard(nativeParticipant, isOwner(participantSession, nativeParticipant.ownerId), false, true).automation)
            .toEqual({paused: true, canManage: false});
        await adminService.addAdmin('event', event.id, participant.id, PERM.EDIT_META);
        const admitted = await userController.readOverview({collection: 'participant', region: 'main', type: 'event', q: nativeParticipant.title}, participantSession);
        expect(admitted.items.find(item => item.id === event.id)?.automation).toEqual({paused: true, canManage: true});
    }));

    /**
     * Archive a parent without copying child timestamps, then restore inheritance while preserving a child’s
     * separate archive choice and content.
     */
    it('archives every event attachment immediately and restores only inherited state', withIntegrationDatabaseFixture(async () => {
        const event = await createEvent('Archive inheritance');
        const activity: ArchiveReference = {type: 'activity', id: await activityService.createActivityPlanTx(
                owner.id, 'Longer linked plan', '', '2027-06-01', '2028-01-01', [createActivitySlotEntity()], event.id,
            )};
        const packing: ArchiveReference = {type: 'packing', id: await packingService.createPackingListTx(
                owner.id, 'Independent archive', '', [createPackingItemEntity()], event.id,
            )};
        const drivers: ArchiveReference = {type: 'drivers', id: await driverService.createDriversList(owner.id, 'Linked rides', '', event.id)};
        const refs = [event, activity, packing, drivers];

        // Give one child independent state before archiving the event. Restoration must
        // release inheritance for the other children while preserving that separate choice.
        await archiveAsOwner(packing);
        await archiveAsOwner(event);
        const archived = await entityArchival.getArchiveStates(refs);
        for (const ref of refs) expect(archived.get(archiveKey(ref))?.archived).toBe(true);
        expect(archived.get(archiveKey(activity))).toMatchObject({directArchived: false, inheritedFromEventId: event.id});
        expect(archived.get(archiveKey(packing))).toMatchObject({directArchived: true, inheritedFromEventId: event.id});
        await expect(restoreAsOwner(activity)).rejects.toThrow();

        // Inheritance also applies to children created after archival; no copied flag
        // or one-off cascade update may be required to make the new child archived.
        const newChild: ArchiveReference = {type: 'drivers', id: await driverService.createDriversList(owner.id, 'Added after archive', '', event.id)};
        expect(await state(newChild)).toMatchObject({archived: true, directArchived: false, inheritedFromEventId: event.id});
        await restoreAsOwner(event);
        expect(await state(event)).toMatchObject({archived: false, autoArchivePaused: true});
        for (const ref of [activity, drivers, newChild]) expect((await state(ref)).archived).toBe(false);
        expect(await state(packing)).toMatchObject({archived: true, directArchived: true, inheritedFromEventId: null});
        await restoreAsOwner(packing);
        expect((await state(packing)).archived).toBe(false);
        await archiveAsOwner(activity);
        expect(await restoreAsOwner(activity)).toMatchObject({
            archived: false, directArchived: false, autoArchivePaused: false, hasAutomaticSchedule: false,
        });
        expect(await state(activity)).toMatchObject({autoArchivePaused: false});
        expect(await activityService.getActivitySlotsFlat(activity.id)).toHaveLength(1);
        expect(await packingService.getPackingItems(packing.id)).toHaveLength(1);
    }));

    /**
     * Sweep explicit inclusive cutoff boundaries, skip linked Activity schedules and retain manual restoration
     * pauses until resumed.
     */
    it('uses inclusive date deadlines, skips linked plans, and preserves manual restoration across later jobs', withIntegrationDatabaseFixture(async () => {
        const event = await createEvent('Automatic boundary');
        const standalone: ArchiveReference = {type: 'activity', id: await activityService.createActivityPlanTx(owner.id, 'Independent dates', '', '2027-06-01', '2027-06-03', [])};
        const laterEvent = await createEvent('Later parent', '2027-12-31');
        const linked: ArchiveReference = {type: 'activity', id: await activityService.createActivityPlanTx(owner.id, 'Earlier child', '', '2027-06-01', '2027-06-03', [], laterEvent.id)};

        // Check both sides of the inclusive end-day plus complete-day delay boundary.
        // The linked plan remains governed by its later event despite its earlier dates.
        await entityArchival.archiveExpiredEntities(30, new Date('2027-07-03T23:59:59Z'));
        for (const ref of [event, standalone, linked]) expect((await state(ref)).archived).toBe(false);
        await entityArchival.archiveExpiredEntities(30, new Date('2027-07-04T00:00:00Z'));
        expect((await state(event)).archived).toBe(true);
        expect((await state(standalone)).archived).toBe(true);
        expect((await state(linked)).archived).toBe(false);
        const timestamp = (await eventService.getEventById(event.id))!.archivedAt;
        await archiveAsOwner(event, new Date('2027-07-05T00:00:00Z'));
        expect((await eventService.getEventById(event.id))!.archivedAt).toEqual(timestamp);

        // A manual restoration pauses the independent schedule until explicitly resumed.
        await restoreAsOwner(event);
        await restoreAsOwner(standalone);
        await entityArchival.archiveExpiredEntities(0, new Date('2027-08-01T12:00:00Z'));
        for (const ref of [event, standalone]) expect(await state(ref)).toMatchObject({archived: false, autoArchivePaused: true});
        await pauseAsOwner(event, false);
        await entityArchival.archiveExpiredEntities(0, new Date('2027-08-01T12:00:00Z'));
        expect((await state(event)).archived).toBe(true);
        await expect(pauseAsOwner(linked, true)).rejects.toThrow();
    }));

    /**
     * Persist independent Profile choices and apply one choice consistently across that Profile’s owner/participant
     * collections.
     */
    it('keeps persisted show/hide overrides independent for profiles and shared between their two collections', withIntegrationDatabaseFixture(async () => {
        const event = await createEvent('Private precedence');
        await registerEventAttendance(event.id, owner, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await registerEventAttendance(event.id, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await setVisibility(owner.id, event, 'shown');
        await setVisibility(participant.id, event, 'hidden');
        await archiveAsOwner(event);

        // The owner participates too: both appearances consume one saved preference.
        // The second profile's explicit hiding remains independent of that choice.
        for (const collection of ['owner', 'participant'] as const) {
            expect(await card(owner, event, collection)).toMatchObject({overviewHidden: false, visibility: 'shown', archive: {archived: true}});
        }
        expect(await card(participant, event, 'participant')).toMatchObject({overviewHidden: true, visibility: 'hidden'});
        await restoreAsOwner(event);
        expect(await card(participant, event, 'participant')).toMatchObject({overviewHidden: true, visibility: 'hidden', archive: {archived: false}});
        await setVisibility(participant.id, event, 'default');
        expect(await card(participant, event, 'participant')).toMatchObject({overviewHidden: false, visibility: 'default'});
        await archiveAsOwner(event);
        await setVisibility(owner.id, event, 'default');
        expect(await card(owner, event)).toMatchObject({overviewHidden: true, visibility: 'default'});
    }));

    /** Hide only the chosen Event and retain visible child/other-Profile placement. */
    it('does not propagate personal event hiding to children and isolates profiles of the same account', withIntegrationDatabaseFixture(async () => {
        const event = await createEvent('Private event only');
        const child: ArchiveReference = {type: 'drivers', id: await driverService.createDriversList(owner.id, 'Visible child', '', event.id)};
        const otherProfile = await AppDataSource.getRepository(Profile).save(createProfileEntity(owner.user!));
        await adminService.addAdmin('event', event.id, otherProfile.id, PERM.ACCESS_ADMIN);
        await setVisibility(owner.id, event, 'hidden');
        expect(await card(owner, event)).toMatchObject({overviewHidden: true});
        expect(await card(owner, child)).toMatchObject({overviewHidden: false});
        expect(await card(otherProfile, event)).toMatchObject({overviewHidden: false, visibility: 'default'});
    }));

    /**
     * Submit uppercase visibility references and verify canonical saved identity plus explicit default-preference
     * removal.
     */
    it('normalizes uppercase UUIDs at the visibility controller boundary before saving and presenting state', withIntegrationDatabaseFixture(async () => {
        const event: ArchiveReference = {type: 'event', id: 'a103fc16-052d-4269-8abc-432853059a6c'};
        await AppDataSource.getRepository(Event).save({
            id: event.id, owner, title: 'Canonical visibility identity', startDate: '2027-06-01', endDate: '2027-06-03',
        });
        await archiveAsOwner(event);
        const session = {profile: owner, auth: {user: owner.user!}};

        const response = await userController.setPersonalVisibility('event', event.id.toUpperCase(), {visibility: 'shown'}, session);
        expect(response).toMatchObject({archive: {archived: true}, visibility: 'shown', overviewHidden: false});
        const saved = await AppDataSource.getRepository(EntityVisibilityPreference).findOneByOrFail({
            profile: {id: owner.id}, entityType: 'event', entityId: event.id,
        });
        expect(saved.entityId).toBe(event.id);
        expect(await card(owner, event)).toMatchObject({visibility: 'shown', overviewHidden: false, archive: {archived: true}});

        await userController.setPersonalVisibility('event', event.id.toUpperCase(), {visibility: 'default'}, session);
        expect(await userService.getVisibilityPreferences(owner.id, [event])).toEqual(new Map());
        expect(await card(owner, event)).toMatchObject({visibility: 'default', overviewHidden: true});
    }));

    /**
     * Fail actual permission projection after the tentative preference write and retain the previous committed
     * choice.
     */
    it('rolls back a frontend preference when the actual archival permission projection fails', withIntegrationDatabaseFixture(async () => {
        const event = await createEvent('Visibility projection rollback');
        await registerEventAttendance(event.id, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await setVisibility(participant.id, event, 'shown');
        const projectionFailure = new Error('Visibility projection fixture failed');

        // Admission and membership need this existing profile's ID. The ordinary
        // permission evaluator later reads its audience relation during projection;
        // this failing input leaves that actual pipeline and its DBAL queries intact.
        const session: SessionLike = {auth: {user: participant.user!}, profile: {
                id: participant.id, get user(): never { throw projectionFailure; },
            }};

        await expect(userController.setOverviewVisibility('event', event.id, {visibility: 'hidden'}, session)).rejects.toBe(projectionFailure);
        expect(await userService.getVisibilityPreferences(participant.id, [event])).toEqual(new Map([[archiveKey(event), 'shown']]));
        expect(await card(participant, event, 'participant')).toMatchObject({visibility: 'shown', overviewHidden: false});
    }));

    /**
     * Reject a generated completion after the tentative preference write/projection and retain the previous saved
     * preference.
     */
    it('rolls back a frontend preference when the generated response preparation rejects its completion', withIntegrationDatabaseFixture(async () => {
        const event = await createEvent('Visibility output rollback');
        const session = {profile: owner, auth: {user: owner.user!}};
        await setVisibility(owner.id, event, 'shown');
        const req = visibilityApiRequest(session);
        let projected: OverviewVisibilityResultContract | undefined;

        /**
         * Capture projected values, add an unknown output field and invoke the real closed generated validator
         * before commit.
         */
        function prepareInvalidResponse(result: OverviewVisibilityResultContract) {
            projected = {...result};

            // Exercise the real closed output validator after the real preference
            // write/projection. No repository, core service or validator is replaced.
            Object.defineProperty(result, 'unexpectedField', {value: true, enumerable: true});
            return prepareValidatedJson(req, 'setOverviewVisibility', 200, result);
        }

        await expect(userController.setOverviewVisibility('event', event.id, {visibility: 'hidden'}, session, prepareInvalidResponse))
            .rejects.toMatchObject({code: 'INTERNAL_ERROR'});
        expect(projected).toEqual({visibility: 'hidden', overviewHidden: true, archived: false});
        expect(await userService.getVisibilityPreferences(owner.id, [event])).toEqual(new Map([[archiveKey(event), 'shown']]));
        expect(await card(owner, event)).toMatchObject({visibility: 'shown', overviewHidden: false});
    }));

    /**
     * Compare native versus narrowed frontend completion, then retain immutable prepared output after later
     * archive/actor changes.
     */
    it('preserves native visibility presentation and the exact frontend DTO while preparing immutable transport output', withIntegrationDatabaseFixture(async () => {
        const event = await createEvent('Visibility completion values');
        await archiveAsOwner(event);
        const session = {profile: owner, auth: {user: owner.user!}};
        const native = await userController.setPersonalVisibility('event', event.id, {visibility: 'shown'}, session);
        expect(native).toMatchObject({visibility: 'shown', overviewHidden: false,
            archive: {archived: true, directArchived: true, canRestore: true}});
        expect(await userController.setOverviewVisibility('event', event.id, {visibility: 'hidden'}, session))
            .toEqual({visibility: 'hidden', overviewHidden: true, archived: true});

        const req = visibilityApiRequest(session);

        /**
         * Serialize the actual narrowed visibility result at the required precommit transport preparation boundary.
         */
        function prepareResponse(result: OverviewVisibilityResultContract) {
            return prepareValidatedJson(req, 'setOverviewVisibility', 200, result);
        }
        const prepared = await userController.setOverviewVisibility('event', event.id, {visibility: 'default'}, session, prepareResponse);
        expect(await userService.getVisibilityPreferences(owner.id, [event])).toEqual(new Map());

        // A later shared restoration or request actor cannot change the already
        // prepared completion, trigger another projection or reopen the command.
        await restoreAsOwner(event);
        req.apiActor!.context = 'later-visibility-context';
        const result = JSON.parse(prepared.json);
        expect(result).toEqual({visibility: 'default', overviewHidden: true, archived: true});
        expect(contractValidator('OverviewVisibilityResult')(result)).toBe(true);
        expect(prepared).toMatchObject({status: 200, locale: 'en', context: 'visibility-completion-context'});
        expect(Object.isFrozen(prepared)).toBe(true);
        expect(await state(event)).toMatchObject({archived: false});
    }));

    /**
     * Move the same Guest Profile to an account and detach it while retaining its Profile-owned placement
     * preference.
     */
    it('retains guest preferences when their profile transfers to a registered account', withIntegrationDatabaseFixture(async () => {
        const guest = await userService.createGuest('Archive guest');
        const event = await createEvent('Guest transfer');
        await registerEventAttendance(event.id, guest.profile, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await setVisibility(guest.profile.id, event, 'hidden');
        expect(await card(guest.profile, event, 'participant')).toMatchObject({overviewHidden: true});
        await userService.moveProfileToUserTx(guest.profile.id, participant.user!.id);
        const transferred = (await userService.getProfileById(guest.profile.id))!;
        expect(await card(transferred, event, 'participant')).toMatchObject({overviewHidden: true, visibility: 'hidden'});
        await userService.removeProfileFromOwner(transferred.id);
        expect(await card(transferred, event, 'participant')).toMatchObject({visibility: 'hidden'});
    }));

    /**
     * Keep historical delegated roots discoverable but require current membership despite a retained shown
     * preference.
     */
    it('keeps historical delegated events discoverable but never lets a preference retain revoked membership', withIntegrationDatabaseFixture(async () => {
        const event = await createEvent('Historical administration', '2027-06-03');
        await eventService.updateEventDates(event.id, '2000-01-01', '2000-01-02');
        await adminService.addAdmin('event', event.id, participant.id, PERM.ACCESS_ADMIN);
        await archiveAsOwner(event);
        expect(await card(participant, event)).toMatchObject({overviewHidden: true});
        await setVisibility(participant.id, event, 'shown');
        expect(await card(participant, event)).toMatchObject({overviewHidden: false});
        await adminService.removeAdmin('event', event.id, participant.id);
        expect(await card(participant, event)).toBeUndefined();
        await expect(setVisibility(participant.id, event, 'hidden')).rejects.toThrow();
        await adminService.addAdmin('event', event.id, participant.id, PERM.ACCESS_ADMIN);
        expect(await card(participant, event)).toMatchObject({visibility: 'shown'});
        expect((await eventService.getActiveManagedEvents(participant.id)).some(item => item.id === event.id)).toBe(false);
    }));

    /**
     * Exercise archive/restore/sweep/private hiding and compare saved financial/registration/grant records plus
     * allocated header/proof bytes.
     */
    it('leaves registrations, financial records, header images and proof bytes untouched', withIntegrationDatabaseFixture(async () => {
        const event = await createEvent('Retained event data');
        await registerEventAttendance(event.id, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const registration = (await eventService.getRegistrationFor(participant.id, event.id))!;
        await adminService.addAdmin('event', event.id, participant.id, PERM.ACCESS_ADMIN | PERM.EDIT_META);
        const permissions = await adminService.getProfilePerms('event', event.id, participant.id);
        const proofPath = path.join(temporaryDirectory, 'invoice-proof.pdf');
        const headerPath = path.join(temporaryDirectory, 'event-header.png');
        await fs.writeFile(proofPath, '%PDF-1.4 archival proof');
        await fs.writeFile(headerPath, 'archival header fixture');
        await eventService.updateHeaderImage(event.id, headerPath);
        const pool = await AppDataSource.getRepository(EventInvoicePool).save({id: generateUniqueId(),
            event: {id: event.id}, name: 'Closed shared costs', status: 'CLOSED', totalAmount: 25, invoiceAmount: 25,
        });
        const invoice = await AppDataSource.getRepository(EventInvoice).save({
            pool: {id: pool.id}, registration: {id: registration.id}, amount: '25.00', status: 'CLOSED', proofPath,
        });
        const share = await AppDataSource.getRepository(EventInvoiceShare).save({
            pool: {id: pool.id}, registration: {id: registration.id}, baseShareAmount: 25, shareAmount: 25, isPaid: true,
        });
        const before = {
            pool: await AppDataSource.getRepository(EventInvoicePool).findOneByOrFail({id: pool.id}),
            invoice: await AppDataSource.getRepository(EventInvoice).findOneByOrFail({id: invoice.id}),
            share: await AppDataSource.getRepository(EventInvoiceShare).findOneByOrFail({id: share.id}),
        };
        await archiveAsOwner(event);
        await restoreAsOwner(event);
        await pauseAsOwner(event, false);
        await entityArchival.archiveExpiredEntities(0, new Date('2027-07-01T00:00:00Z'));
        expect((await state(event)).archived).toBe(true);
        await restoreAsOwner(event);
        await setVisibility(participant.id, event, 'hidden');
        expect(await AppDataSource.getRepository(EventInvoicePool).findOneByOrFail({id: pool.id})).toEqual(before.pool);
        expect(await AppDataSource.getRepository(EventInvoice).findOneByOrFail({id: invoice.id})).toEqual(before.invoice);
        expect(await AppDataSource.getRepository(EventInvoiceShare).findOneByOrFail({id: share.id})).toEqual(before.share);
        expect((await eventService.getEventById(event.id))!.headerImg).toBe(headerPath);
        expect((await eventService.getRegistrationFor(participant.id, event.id))!.id).toBe(registration.id);
        expect(await adminService.getProfilePerms('event', event.id, participant.id)).toBe(permissions);
        expect(await fs.readFile(proofPath, 'utf8')).toBe('%PDF-1.4 archival proof');
        expect(await fs.readFile(headerPath, 'utf8')).toBe('archival header fixture');
    }));

    /**
     * Hold a real root lock, extend dates before releasing the sweep and require its locked eligibility recheck to
     * skip archival.
     */
    it('rechecks dates after an automatic candidate waits for a concurrent organizer edit', withIntegrationDatabaseFixture(async () => {
        const event = await createEvent('Concurrent date extension');
        const editor = AppDataSource.createQueryRunner();
        let sweep: ReturnType<typeof entityArchival.archiveExpiredEntities> | undefined;
        try {
            await editor.connect();
            await editor.startTransaction();
            await editor.manager.getRepository(Event).findOneOrFail({where: {id: event.id}, lock: {mode: 'pessimistic_write'}});
            sweep = entityArchival.archiveExpiredEntities(0, new Date('2027-07-01T00:00:00Z'));
            void sweep.catch(() => undefined);

            // Observe the real MariaDB connection waiting on our row lock: the candidate
            // has been read, but its conditional write cannot yet see the new dates.
            await expectPrimaryLockWaiters(event.id, 1);
            await editor.manager.getRepository(Event).update(event.id, {endDate: '2027-12-31'});
            await editor.commitTransaction();
        } finally {
            try {
                try { if (editor.isTransactionActive) await editor.rollbackTransaction(); }
                finally { await editor.release(); }
            } finally { await sweep; }
        }
        expect(await state(event)).toMatchObject({archived: false, autoArchivePaused: false});
    }));

    /**
     * Queue restore before sweeps on each dated-root table, retain the committed pause and count only one later
     * concurrent archive.
     */
    it.each(['event', 'activity'] as const)('serializes %s restoration with concurrent automatic jobs and keeps repeated sweeps harmless', withIntegrationDatabaseFixture(async (type) => {

        // Events and standalone plans have separate eligibility indexes and write
        // paths. One representative per table protects their common lock protocol.
        const reference: ArchiveReference = type === 'event'
            ? await createEvent('Concurrent restore')
            : {type, id: await activityService.createActivityPlanTx(
                    owner.id, 'Concurrent standalone restore', '', '2027-06-01', '2027-06-03', [createActivitySlotEntity()],
                )};
        const blocker = AppDataSource.createQueryRunner();
        let restore: ReturnType<typeof restoreAsOwner> | undefined;
        let sweep: Promise<number> | undefined;
        try {
            await blocker.connect();
            await blocker.startTransaction();
            await getRootRepository(blocker.manager, type).findOneOrFail({where: {id: reference.id}, lock: {mode: 'pessimistic_write'}});
            restore = restoreAsOwner(reference);
            void restore.catch(() => undefined);

            // Queue restoration first, then observe both writers waiting for the
            // same primary row. Releasing it tests the real database ordering: the sweep
            // must recheck the newly committed pause instead of using stale eligibility.
            await expectPrimaryLockWaiters(reference.id, 1);
            sweep = entityArchival.archiveExpiredEntities(0, new Date('2027-07-01T00:00:00Z'));
            void sweep.catch(() => undefined);
            await expectPrimaryLockWaiters(reference.id, 2);
            await blocker.commitTransaction();
        } finally {
            try {
                try { if (blocker.isTransactionActive) await blocker.rollbackTransaction(); }
                finally { await blocker.release(); }
            } finally {
                try { await Promise.all([restore, sweep]); }
                finally { await Promise.allSettled([restore, sweep]); }
            }
        }
        expect(await state(reference)).toMatchObject({archived: false, autoArchivePaused: true});
        await pauseAsOwner(reference, false);
        const counts = await Promise.all([
            entityArchival.archiveExpiredEntities(0, new Date('2027-07-01T00:00:00Z')),
            entityArchival.archiveExpiredEntities(0, new Date('2027-07-01T00:00:00Z')),
        ]);
        expect(counts.reduce((sum, count) => sum + count, 0)).toBe(1);
        expect((await state(reference)).archived).toBe(true);
    }));

    /**
     * Permanently delete an archived parent/child and verify preferences grant no inventory, then exercise
     * independent Profile-FK cascade cleanup.
     */
    it('deletes archived events with their children and keeps profile preference cleanup independent', withIntegrationDatabaseFixture(async () => {
        const event = await createEvent('Actual deletion');
        const child: ArchiveReference = {type: 'packing', id: await packingService.createPackingListTx(owner.id, 'Deleted child', '', [], event.id)};
        await setVisibility(owner.id, event, 'hidden');
        await setVisibility(owner.id, child, 'shown');
        await archiveAsOwner(event);
        expect(await eventService.getEventById(event.id)).not.toBeNull();
        expect(await packingService.getPackingListById(child.id)).not.toBeNull();
        await eventService.deleteEvent(event.id);
        expect(await eventService.getEventById(event.id)).toBeNull();
        expect(await card(owner, event)).toBeUndefined();
        expect(await packingService.getPackingListById(child.id)).toBeNull();
        expect(await card(owner, child)).toBeUndefined();

        // Stored preferences are not an entity inventory. They cannot restore a deleted
        // root, grant access to it, or make an event-cascaded child reappear as a card.
        expect(await entityArchival.getArchiveStates([event, child])).toEqual(new Map());
        await expect(setVisibility(owner.id, child, 'shown')).rejects.toMatchObject({status: 404});
        await expect(restoreAsOwner(event)).rejects.toMatchObject({status: 404});
        await expect(eventService.deleteEvent(event.id)).resolves.toBeUndefined();

        // Normal creation generates a fresh identity; it never reuses a deleted root's
        // preference key. Use a surviving root to verify the separate profile FK below.
        const newChild: ArchiveReference = {
            type: 'packing',
            id: await packingService.createPackingListTx(owner.id, 'Fresh target', '', []),
        };
        expect(await card(owner, newChild)).toMatchObject({visibility: 'default'});

        const transient = await AppDataSource.getRepository(Profile).save(createProfileEntity(owner.user!));

        // Unlike the polymorphic entity reference, profile_id is a real cascading FK.
        // Recreating only the profile proves that the database removed its preferences.
        await adminService.addAdmin('packing', newChild.id, transient.id, PERM.ACCESS_ADMIN);
        await setVisibility(transient.id, newChild, 'hidden');
        await AppDataSource.getRepository(Profile).delete(transient.id);
        await AppDataSource.getRepository(Profile).save(createProfileEntity(owner.user!, {id: transient.id}));
        await adminService.addAdmin('packing', newChild.id, transient.id, PERM.ACCESS_ADMIN);
        expect(await card(transient, newChild)).toMatchObject({visibility: 'default'});
    }));

    /**
     * Use prepared standalone roots to compare non-destructive archive/restore with permanent removal and retained
     * missing-row semantics.
     */
    it(standaloneDeletionCase, withIntegrationDatabaseFixture(async () => {
        if (!standaloneDeletionInput) throw new Error('Standalone deletion preparation did not complete.');
        const cases = standaloneDeletionInput;

        for (const {ref, load, remove} of cases) {
            await setVisibility(owner.id, ref, 'hidden');
            await archiveAsOwner(ref);
            expect(await load(ref.id)).not.toBeNull();
            await restoreAsOwner(ref);
            expect(await load(ref.id)).not.toBeNull();
            expect(await userService.getVisibilityPreferences(owner.id, [ref])).toEqual(new Map([[archiveKey(ref), 'hidden']]));

            await remove(ref.id);
            expect(await load(ref.id)).toBeNull();
            expect(await entityArchival.getArchiveStates([ref])).toEqual(new Map());
            expect(await card(owner, ref)).toBeUndefined();
            await expect(setVisibility(owner.id, ref, 'shown')).rejects.toMatchObject({status: 404});

            // Preserve the original repository.delete semantics for a missing row too.
            await expect(remove(ref.id)).resolves.toBeUndefined();
        }
    }));

    /**
     * Execute real parent deletion/cascade under a held transaction, queue visibility behind it and refuse the
     * now-missing target.
     */
    it('rejects a visibility write queued behind direct event deletion', withIntegrationDatabaseFixture(async () => {
        const event = await createEvent('Concurrent deletion');
        const child: ArchiveReference = {type: 'drivers', id: await driverService.createDriversList(owner.id, 'Concurrent preference', '', event.id)};
        const deletion = AppDataSource.createQueryRunner();
        const waiting = observeQuery((query, parameters) => query.includes('FROM `events`')
            && query.includes('FOR UPDATE') && parameters?.includes(event.id) === true);
        let preference: Promise<void> | undefined;
        try {
            await deletion.connect();
            await deletion.startTransaction();

            // Execute the actual DELETE and its child cascade before starting
            // visibility. The uncommitted transaction now owns the parent lock;
            // waiter arrival order can no longer choose the winner accidentally.
            await eventService.deleteEvent(event.id, deletion.manager);
            preference = expect(setVisibility(owner.id, child, 'hidden')).rejects.toMatchObject({status: 404});
            await requireQueryAttempt(waiting.reached, preference);
            await deletion.commitTransaction();
            await preference;
        } finally {

            // Unblock and drain the real writer even if scheduling or an oracle
            // fails, before the next case or shared schema teardown proceeds.
            try {
                try { if (deletion.isTransactionActive) await deletion.rollbackTransaction(); }
                finally { await deletion.release(); }
            } finally {
                try { await Promise.allSettled(preference ? [preference] : []); }
                finally { waiting.stop(); }
            }
        }
        expect(await userService.getVisibilityPreferences(owner.id, [event, child])).toEqual(new Map());
        expect(await driverService.getDriversListById(child.id)).toBeNull();
        expect(await card(owner, child)).toBeUndefined();
    }));
});
