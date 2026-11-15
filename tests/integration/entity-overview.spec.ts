/**
 * Exercises real heterogeneous overview membership, bounded Event-card grouping, private visibility and controller
 * projections over persisted fixtures. SQL candidate placement and canonical navigation are compared with
 * independent IDs/counts and the shared archive policy; direct controller views do not claim browser rendering or
 * authorization of unrelated commands.
 */
import type {Request} from 'express';
import {afterAll, afterEach, beforeAll, describe, expect, it} from 'vitest';
import * as userController from '../../src/backend/controller/userController';
import * as activityController from '../../src/backend/controller/activityController';
import * as driversController from '../../src/backend/controller/driversController';
import * as entityAdminController from '../../src/backend/controller/entity/access';
import * as eventController from '../../src/backend/controller/eventController';
import * as eventPoolController from '../../src/backend/controller/eventPoolController';
import * as packingController from '../../src/backend/controller/packingController';
import * as surveyController from '../../src/backend/controller/surveyController';
import {archiveKey, isEffectivelyArchived, isHiddenInOverview} from '../../src/backend/modules/archive/policy';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import {Survey} from '../../src/backend/modules/database/entities/surveys/Survey';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as activityService from '../../src/backend/modules/database/services/ActivityService';
import * as adminService from '../../src/backend/modules/database/services/EntityAdminService';
import {archiveEntity, getArchiveStates} from '../../src/backend/modules/entityArchival';
import * as driverService from '../../src/backend/modules/database/services/DriverService';
import * as eventService from '../../src/backend/modules/database/services/EventService';
import * as invoiceService from '../../src/backend/modules/database/services/EventInvoiceService';
import * as packingService from '../../src/backend/modules/database/services/PackingService';
import * as surveyService from '../../src/backend/modules/database/services/SurveyService';
import * as userService from '../../src/backend/modules/database/services/UserService';
import {PERM} from '../../src/backend/modules/lib/permissions';
import type {PersonalVisibility} from '../../src/types/server/ArchiveTypes';
import type {OverviewQuery} from '../../src/types/server/UserTypes';
import {
    createActivitySlotEntity, createDriversItemEntity, createPackingItemEntity, createProfileEntity,
} from '../factories/integrationEntityFactory';
import {
    assignActivitySlot, assignDriversItem, assignPackingItem, createActivityPlanWithSlot,
    createDriversListWithItem, createIntegrationEvent, createPackingListWithItem, createSurveyWithCombinations,
    persistIntegrationProfile, registerEventAttendance, submitSurveyResponses, unassignPackingItem,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

/** Build one bounded overview query; each exact-count case supplies its own persisted Profile scope. */
function overviewQuery(overrides: Partial<OverviewQuery> = {}): OverviewQuery {
    return {collection: 'owner', region: 'main', q: '', type: 'all', page: 1, childPage: 1, ...overrides};
}

/** Read one bounded page through the real multi-region overview query owner for this Profile. */
async function readOverview(profile: Profile, overrides: Partial<OverviewQuery> = {}) {
    const [result] = await userService.getOverviewPages(profile.id, [overviewQuery(overrides)]);
    return result;
}

/** Create a real UTC-dated Event with independent identity and ownership for the current case. */
async function createEvent(owner: Profile, title: string): Promise<string> {
    return eventService.createEventTx(owner.id, {title, startDate: '2027-06-01', endDate: '2027-06-03', timezone: 'UTC'});
}

/**
 * Create a real Packing root/item and optionally establish participant membership through the existing assignment
 * operation.
 */
async function createPacking(owner: Profile, title: string, eventId?: string, participant?: Profile): Promise<string> {
    const item = createPackingItemEntity();
    const id = await packingService.createPackingListTx(owner.id, title, '', [item], eventId);
    if (participant) await assignPackingItem(item.id, participant.id);
    return id;
}

/**
 * Establish the actual Event registration used by participant membership rather than fabricating overview cards.
 */
async function registerParticipant(eventId: string, profile: Profile): Promise<void> {
    await registerEventAttendance(eventId, profile, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
}

/** Initialize only through the guarded tracked database fixture owner. */
beforeAll(async () => {
    await withIntegrationDatabaseFixture(initializeIntegrationDatabase)();
}, 120_000);

afterEach(drainIntegrationDatabaseFixtures);

/** Drain tracked fixture work before releasing the database owner. */
afterAll(async () => {
    await drainIntegrationDatabaseFixtures();
    await closeIntegrationDatabase();
});

/**
 * Inspect real paged membership/grouping, placement, disclosure and canonical navigation without loading whole
 * collections into fixtures.
 */
describe('bounded event-card overview', () => {

    /**
     * Give owner/participant distinct child memberships and verify registration alone adds only the parent card.
     */
    it('keeps participation and administration children distinct without importing every event attachment', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const participant = await persistIntegrationProfile();
        const otherOwner = await persistIntegrationProfile();
        const eventId = await createEvent(owner, 'Membership event');
        await registerParticipant(eventId, participant);
        const sharedChild = await createPacking(owner, 'Both collections child', eventId, participant);
        const managedOnly = await createPacking(owner, 'Managed child only', eventId);
        const participatingOnly = await createPacking(otherOwner, 'Participating child only', eventId, participant);
        await createPacking(otherOwner, 'Unrelated attachment', eventId);

        const managed = await readOverview(owner);
        const participating = await readOverview(participant, {collection: 'participant'});
        expect(managed.items.map(item => item.id)).toEqual([eventId]);
        expect(participating.items.map(item => item.id)).toEqual([eventId]);
        expect(managed.items[0].overview).toMatchObject({total: 2, matching: 2});
        expect(participating.items[0].overview).toMatchObject({total: 2, matching: 2});
        expect(managed.collectionTotal).toBe(3);
        expect(participating.collectionTotal).toBe(3);

        const ownerChildren = await readOverview(owner, {eventId});
        const participantChildren = await readOverview(participant, {collection: 'participant', eventId});
        expect(ownerChildren.event?.id).toBe(eventId);
        expect(new Set(ownerChildren.items.map(item => item.id))).toEqual(new Set([sharedChild, managedOnly]));
        expect(new Set(participantChildren.items.map(item => item.id))).toEqual(new Set([sharedChild, participatingOnly]));
        expect(ownerChildren.items.some(item => item.type === 'event')).toBe(false);

        // Registration establishes the event card only. It cannot introduce sibling memberships.
        const registeredOnly = await persistIntegrationProfile();
        await registerParticipant(eventId, registeredOnly);
        const registered = await readOverview(registeredOnly, {collection: 'participant', eventId});
        expect(registered.items).toHaveLength(0);
        expect(registered.collectionTotal).toBe(1);
    }));

    /**
     * Retain each feature’s actual participation predicate and distinguish zero-mask administrator membership from
     * Survey ownership.
     */
    it('retains the feature-specific assignment, response, and zero-mask administration predicates', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const participant = await persistIntegrationProfile();
        const eventId = await createEvent(owner, 'Not registered');
        const packing = await createPacking(owner, 'Assigned packing', eventId, participant);
        const activity = await activityService.createActivityPlanTx(owner.id, 'Assigned activity', '', '2027-06-01', '2027-06-03', [createActivitySlotEntity()], eventId);
        const [slot] = await activityService.getActivitySlotsFlat(activity);
        await assignActivitySlot(slot.id, participant.id);
        const drivers = await driverService.createDriversList(owner.id, 'Passenger membership', '', eventId);
        const driverItem = createDriversItemEntity();
        await driverService.createDriversItem(drivers, owner.id, driverItem);
        await assignDriversItem(driverItem.id, participant.id);
        const survey = await surveyService.createSurveyTx(owner.id, 'Negative response still participates', '', [{weekday: 'MON', week: '1'}]);
        const [combination] = await surveyService.getCombinationsBySurveyId(survey);
        await surveyService.saveResponse(survey, participant.id, combination.id, 'no');

        const beforeDriverOwnership = await readOverview(participant, {collection: 'participant'});
        expect(new Set(beforeDriverOwnership.items.map(item => item.id))).toEqual(new Set([packing, activity, drivers, survey]));
        await driverService.createDriversItem(drivers, participant.id, createDriversItemEntity());
        const afterDriverOwnership = await readOverview(participant, {collection: 'participant'});
        expect(new Set(afterDriverOwnership.items.map(item => item.id))).toEqual(new Set([packing, activity, drivers, survey]));

        // Administrative assignment membership does not require a particular effective grant bit;
        // the survey exception remains owner-only even if a polymorphic ACL row exists for it.
        await adminService.addAdmin('packing', packing, participant.id, 0);
        await adminService.addAdmin('survey', survey, participant.id, PERM.ACCESS_ADMIN);
        await adminService.addAdmin('packing', packing, owner.id, PERM.ACCESS_ADMIN);
        const delegated = await readOverview(participant);
        expect(delegated.items.map(item => item.id)).toEqual([packing]);
        const ownerChildren = await readOverview(owner, {eventId});
        expect(ownerChildren.items.filter(item => item.id === packing)).toHaveLength(1);
    }));

    /**
     * Deduplicate offered/passenger memberships and require current target membership before saving a private
     * visibility choice.
     */
    it('discovers driver-only and passenger-only lists once and scopes personal visibility to the actual target', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const participant = await persistIntegrationProfile();
        const offered = await driverService.createDriversList(owner.id, 'Offered by participant', '');
        const taken = await driverService.createDriversList(owner.id, 'Taken by participant', '');
        const both = await driverService.createDriversList(owner.id, 'Both roles', '');
        const unrelated = await driverService.createDriversList(owner.id, 'Neither role', '');
        const offer = createDriversItemEntity();
        await driverService.createDriversItem(offered, participant.id, offer);
        await driverService.createDriversItem(offered, participant.id, createDriversItemEntity());
        const passengerItem = createDriversItemEntity();
        await driverService.createDriversItem(taken, owner.id, passengerItem);
        await assignDriversItem(passengerItem.id, participant.id);
        const sharedItem = createDriversItemEntity();
        await driverService.createDriversItem(both, participant.id, sharedItem);
        await assignDriversItem(sharedItem.id, participant.id);

        expect(new Set((await driverService.getDriversListByParticipant(participant.id)).map(list => list.id)))
            .toEqual(new Set([offered, taken, both]));
        const overview = await readOverview(participant, {collection: 'participant', type: 'drivers'});
        expect(new Set(overview.items.map(item => item.id))).toEqual(new Set([offered, taken, both]));
        expect(overview.collectionTotal).toBe(3);
        const session = {profile: participant, auth: {user: participant.user!}};
        for (const id of [offered, taken, both]) {
            expect(await userService.isOverviewMember(participant.id, {type: 'drivers', id}, AppDataSource.manager)).toBe(true);
            await expect(userController.setPersonalVisibility('drivers', id, {visibility: 'hidden'}, session)).resolves.toBeTruthy();
        }
        expect(await userService.isOverviewMember(participant.id, {type: 'drivers', id: unrelated}, AppDataSource.manager)).toBe(false);
        await expect(userController.setPersonalVisibility('drivers', unrelated, {visibility: 'hidden'}, session))
            .rejects.toMatchObject({status: 403});
    }));

    /**
     * Compare independent card/child pagination and clamp subsequent reads after the final card page is deleted.
     */
    it('pages one mixed card set and independently bounds the selected event children', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const eventId = await createEvent(owner, 'A event with later child pages');
        const children: string[] = [];
        for (let index = 0; index < 27; index++) {
            children.push(await createPacking(owner, `Linked ${String(index).padStart(2, '0')}`, eventId));
        }
        const standalone: string[] = [];
        for (let index = 0; index < 25; index++) {
            const title = `Card ${String(index).padStart(2, '0')}`;
            standalone.push(index % 2
                ? await createEvent(owner, title)
                : await createPacking(owner, title));
        }

        const first = await readOverview(owner);
        const second = await readOverview(owner, {page: 2});
        expect(first.pageSize).toBe(24);
        expect(first.items.map(item => item.id)).toEqual([eventId, ...standalone.slice(0, 23)]);
        expect(second.items.map(item => item.id)).toEqual(standalone.slice(23));
        expect(first.cardTotal).toBe(26);
        expect(first.matchingTotal).toBe(53);
        expect(new Set([...first.items, ...second.items].map(item => archiveKey(item))).size).toBe(26);
        expect((await readOverview(owner, {page: 999})).query.page).toBe(2);

        const firstChildren = await readOverview(owner, {eventId});
        const lastChildren = await readOverview(owner, {eventId, childPage: 999});
        expect(firstChildren.items.map(item => item.id)).toEqual(children.slice(0, 24));
        expect(lastChildren.items.map(item => item.id)).toEqual(children.slice(24));
        expect(lastChildren.query.childPage).toBe(2);
        expect(lastChildren.childTotal).toBe(27);

        // Deleting the last top-level page clamps the next read and never falls back to stale rows.
        await eventService.deleteEvent(standalone[23]);
        await packingService.deletePackingList(standalone[24]);
        const clamped = await readOverview(owner, {page: 2});
        expect(clamped.query.page).toBe(1);
        expect(clamped.cardTotal).toBe(24);
    }));

    /**
     * Find unloaded matching children through their parent card while retaining literal wildcard and exact type-name
     * search semantics.
     */
    it('finds unloaded children through event cards and treats SQL wildcard input literally', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const eventId = await createEvent(owner, 'Parent title does not match children');
        const matching = await createPacking(owner, '100%_complete\\receipt', eventId);
        await createPacking(owner, '100AXcomplete\\receipt', eventId);
        const independent = await createPacking(owner, 'Independent equipment');
        const found = await readOverview(owner, {q: '100%_complete\\receipt', type: 'packing'});
        expect(found.items.map(item => item.id)).toEqual([eventId]);
        expect(found.matchingTotal).toBe(1);
        expect(found.cardTotal).toBe(1);
        expect(found.items[0].overview).toMatchObject({total: 2, matching: 1});
        expect(found.types).toEqual(expect.arrayContaining(['event', 'packing']));
        const children = await readOverview(owner, {q: '100%_complete\\receipt', type: 'packing', eventId});
        expect(children.items.map(item => item.id)).toEqual([matching]);
        expect(children.childTotal).toBe(2);
        expect(children.event?.overview?.matching).toBe(1);
        const parentMatch = await readOverview(owner, {q: 'Parent title', eventId});
        expect(parentMatch.event?.id).toBe(eventId);
        expect(parentMatch.items).toHaveLength(0);
        expect(parentMatch.matchingTotal).toBe(1);
        expect((await readOverview(owner, {q: 'INDEPENDENT'})).items.map(item => item.id)).toEqual([independent]);

        // Type names participate in the same literal search as titles/descriptions. An
        // accent-insensitive connection collation must not turn "évènt" into "event".
        const accentedType = await readOverview(owner, {q: 'évènt'});
        expect(accentedType.matchingTotal).toBe(0);
        expect(accentedType.items).toEqual([]);
    }));

    /**
     * Hide/revoke a parent and verify still-owned children fall back to ordinary cards, then regroup from the
     * current saved relationship.
     */
    it('releases children into ordinary cards when their parent is hidden or its membership is revoked', withIntegrationDatabaseFixture(async () => {
        const parentOwner = await persistIntegrationProfile();
        const childOwner = await persistIntegrationProfile();
        const eventId = await createEvent(parentOwner, 'Delegated parent');
        const child = await createPacking(childOwner, 'Owned child', eventId);
        await adminService.addAdmin('event', eventId, childOwner.id, 0);
        expect((await readOverview(childOwner)).items.map(item => item.id)).toEqual([eventId]);
        await userService.setVisibility(childOwner.id, {type: 'event', id: eventId}, 'hidden');
        const hiddenParent = await readOverview(childOwner, {eventId});
        expect(hiddenParent.event).toBeUndefined();
        expect(hiddenParent.query.eventId).toBeUndefined();
        expect(hiddenParent.items.map(item => item.id)).toEqual([child]);
        expect((await readOverview(childOwner, {region: 'hidden'})).items.map(item => item.id)).toEqual([eventId]);
        await userService.setVisibility(childOwner.id, {type: 'event', id: eventId}, 'default');
        await adminService.removeAdmin('event', eventId, childOwner.id);
        expect((await readOverview(childOwner, {eventId})).items.map(item => item.id)).toEqual([child]);

        // Relinking is read from the actual relationship on the next request, not a saved card grouping.
        const replacement = await createEvent(childOwner, 'Replacement parent');
        await AppDataSource.getRepository(PackingList).update(child, {event: {id: replacement}});
        expect((await readOverview(childOwner)).items.map(item => item.id)).toEqual([replacement]);
        expect((await readOverview(childOwner, {eventId: replacement})).items.map(item => item.id)).toEqual([child]);
    }));

    /**
     * Compare each physical direct/inherited archive and private visibility combination with the shared pure
     * placement policy.
     */
    it('keeps SQL placement equivalent to the lifecycle policy for every archive and visibility combination', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const timestamp = new Date('2027-01-01T00:00:00Z');
        const choices: PersonalVisibility[] = ['default', 'hidden', 'shown'];
        const title = 'Matrix reused placement';
        const eventId = await createEvent(owner, `Parent ${title}`);
        const child = await createPacking(owner, title, eventId);

        // Keep every direct/inherited physical SQL witness on one real pair.
        // Native lifecycle commands are covered separately; only fixture flags
        // change here before observing the real paged placement query.
        for (const inherited of [false, true]) {
            for (const direct of [false, true]) {
                for (const visibility of choices) {
                    const label = `${inherited}-${direct}-${visibility}`;
                    await AppDataSource.getRepository(PackingList).update(child, {archivedAt: direct ? timestamp : null});
                    await AppDataSource.getRepository(Event).update(eventId, {archivedAt: inherited ? timestamp : null});
                    await userService.setVisibility(owner.id, {type: 'packing', id: child}, visibility);
                    const expectedHidden = isHiddenInOverview(isEffectivelyArchived(direct ? timestamp : null, inherited ? timestamp : null), visibility);
                    const results = await userService.getOverviewPages(owner.id, [
                        overviewQuery({q: title, type: 'packing', eventId}),
                        overviewQuery({q: title, type: 'packing', eventId, region: 'hidden'}),
                    ]);
                    expect(results[0].matchingTotal, label).toBe(expectedHidden ? 0 : 1);
                    expect(results[1].matchingTotal, label).toBe(expectedHidden ? 1 : 0);
                    const placed = results[expectedHidden ? 1 : 0];
                    expect(placed.items.map(item => item.id), label).toEqual([child]);
                    expect((await getArchiveStates([], placed.archiveSnapshot)).get(archiveKey({type: 'packing', id: child}))?.archived, label).toBe(direct || inherited);
                }
            }
        }
    }));

    /**
     * Keep Profile/Guest scopes and typed resource identities distinct even when two resource tables share one UUID.
     */
    it('isolates active profiles and guests and does not merge different entity types sharing a UUID', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const secondProfile = await AppDataSource.getRepository(Profile).save(createProfileEntity(owner.user!));
        const eventId = await createEvent(owner, 'Identity scope');
        const child = await createPacking(owner, 'Shared identity packing', eventId);
        await AppDataSource.getRepository(Survey).save({id: child, title: 'Shared identity survey', owner});
        const own = await readOverview(owner);
        expect(own.collectionTotal).toBe(3);
        expect(new Set(own.items.map(item => archiveKey(item)))).toEqual(new Set([`event:${eventId}`, `survey:${child}`]));
        expect((await readOverview(secondProfile)).collectionTotal).toBe(0);

        const guest = await userService.createGuest('Overview guest');
        await registerParticipant(eventId, guest.profile);
        const [item] = await packingService.getPackingItems(child);
        await assignPackingItem(item.id, guest.profile.id);
        const participating = await readOverview(guest.profile, {collection: 'participant', eventId});
        expect(participating.items.map(card => card.id)).toEqual([child]);
        expect(participating.collectionTotal).toBe(2);
        expect((await readOverview(guest.profile)).collectionTotal).toBe(0);
    }));

    /**
     * Disclose fallback parent context only after its own view grant, without inventing parent or sibling
     * membership.
     */
    it('redacts fallback parent context until the existing permission evaluator permits access', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const participant = await persistIntegrationProfile();
        const eventId = await createEvent(owner, 'Private parent context');
        const child = await createPacking(owner, 'Eligible child', eventId, participant);
        const session = {profile: participant, auth: {user: participant.user!}};
        const query = {collection: 'participant', region: 'main'};
        const restricted = await userController.getOverviewRegion(session, query);
        expect(restricted.items.map(item => item.id)).toEqual([child]);
        expect(JSON.stringify(restricted)).not.toContain('Private parent context');
        expect(JSON.stringify(restricted)).not.toContain(`/event/${eventId}`);
        await adminService.updatePerms('event', eventId, {public: PERM.ACCESS_VIEW});
        const permitted = await userController.getOverviewRegion(session, query);
        expect(JSON.stringify(permitted)).toContain('Private parent context');
        expect(JSON.stringify(permitted)).toContain(`/event/${eventId}`);

        // Event access still does not introduce event participation or unrelated child membership.
        expect(permitted.items.map(item => item.id)).toEqual([child]);
    }));

    /**
     * Refuse forged/unbounded navigation and normalize selected Event/page state while preserving other independent
     * region queries.
     */
    it('validates authenticated navigation and preserves bounded, independent URL state', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const eventId = await createEvent(owner, 'Navigation event');
        const session = {profile: owner, auth: {user: owner.user!}};
        const query = {collection: 'owner', region: 'main'};
        await expect(userController.getOverviewRegion({profile: owner}, query)).rejects.toMatchObject({status: 401});
        for (const invalid of [
            {profileId: owner.id}, {pageSize: '100000'}, {owner_main_q: ['one', 'two']},
            {owner_main_page: '-1'}, {owner_main_page: '1.5'}, {owner_main_page: '9007199254740992'},
            {owner_main_event: 'not-a-uuid'}, {region: 'other'},
        ]) {
            await expect(userController.getOverviewRegion(session, {...query, ...invalid})).rejects.toMatchObject({status: 400});
        }
        const hidden = await userController.getOverviewRegion(session, {collection: 'owner', region: 'hidden'});
        expect(hidden.loaded).toBe(true);
        expect(hidden.items).toEqual([]);
        expect(new URL(hidden.canonicalUrl, 'http://surveyor.test').searchParams.get('owner_hidden_open')).toBe('1');
        expect(hidden.searchFields).toContainEqual({name: 'owner_hidden_open', value: '1'});
        const selected = await userController.getOverviewRegion(session, {
            ...query, owner_main_event: eventId.toUpperCase(), owner_main_page: '999',
            participant_main_q: 'Keep this separate', owner_hidden_open: '1',
        });
        expect(selected.eventId).toBe(eventId);
        const canonical = new URL(selected.canonicalUrl, 'http://surveyor.test');
        expect(canonical.searchParams.get('owner_main_event')).toBe(eventId);
        expect(canonical.searchParams.has('owner_main_page')).toBe(false);
        expect(canonical.searchParams.get('participant_main_q')).toBe('Keep this separate');
        expect(canonical.searchParams.get('owner_hidden_open')).toBe('1');
        expect(new URL(selected.backUrl, 'http://surveyor.test').searchParams.has('owner_main_event')).toBe(false);
    }));
});

/** Exercise remaining native controller projections against real persisted domain membership and content. */
describe('remaining high-value controller workflows', () => {
    let owner: Profile;
    let participant: Profile;
    let secondParticipant: Profile;

    /** Reuse this file's admitted schema while isolating the controller cohort's actors. */
    async function prepareControllerActors(): Promise<void> {
        owner = await persistIntegrationProfile();
        participant = await persistIntegrationProfile();
        secondParticipant = await persistIntegrationProfile();
    }

    /** Prepare independent actors for this controller cohort through the existing tracked fixture boundary. */
    beforeAll(async () => {
        await withIntegrationDatabaseFixture(prepareControllerActors)();
    });

    /** Create owned roots in every collaborative domain and inspect the native owner-region projection. */
    it('builds an owner dashboard across all collaborative modules', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Dashboard event');
        const planId = await createActivityPlanWithSlot(owner.id);
        const [driversId] = await createDriversListWithItem(owner.id);
        const [packingId] = await createPackingListWithItem(owner.id);
        const [surveyId] = await createSurveyWithCombinations(owner.id);

        const dashboard = await userController.getOverviewRegion(
            {profile: owner, auth: {user: owner.user!}}, {collection: 'owner', region: 'main'},
        );

        expect(dashboard.items).toEqual(expect.arrayContaining([
            expect.objectContaining({type: 'event', id: eventId}),
            expect.objectContaining({type: 'activity', id: planId}),
            expect.objectContaining({type: 'drivers', id: driversId}),
            expect.objectContaining({type: 'packing', id: packingId}),
            expect.objectContaining({type: 'survey', id: surveyId}),
        ]));
    }));

    /**
     * Establish actual domain participation and verify each collaborative root appears in the participant region.
     */
    it('builds a participant dashboard from controller-driven assignments', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Participant dashboard event');
        const planId = await createActivityPlanWithSlot(owner.id);
        const [driversId] = await createDriversListWithItem(owner.id);
        const [packingId, packingItem] = await createPackingListWithItem(owner.id);
        const [surveyId, combinations] = await createSurveyWithCombinations(owner.id);
        await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await assignActivitySlot((await activityService.getActivitySlotsFlat(planId))[0].id, participant.id);
        const driversList = await driverService.getDriversListById(driversId);
        await driversController.quickAddItem(driversList!, {title: 'Participant journey'}, {profile: participant} as never);
        const participantJourney = (await driverService.getDriversItems(driversId)).find((item) => item.title === 'Participant journey')!;
        await assignDriversItem(participantJourney.id, participant.id);
        await assignPackingItem(packingItem.id, participant.id);
        expect((await packingService.getPackingListByParticipant(participant.id)).map(list => list.id)).toContain(packingId);
        await submitSurveyResponses(surveyId, participant, {[combinations[0].id]: 'yes'});

        const dashboard = await userController.getOverviewRegion(
            {profile: participant, auth: {user: participant.user!}}, {collection: 'participant', region: 'main'},
        );

        expect(dashboard.items).toEqual(expect.arrayContaining([
            expect.objectContaining({type: 'event', id: eventId}),
            expect.objectContaining({type: 'activity', id: planId}),
            expect.objectContaining({type: 'drivers', id: driversId}),
            expect.objectContaining({type: 'packing', id: packingId}),
            expect.objectContaining({type: 'survey', id: surveyId}),
        ]));
    }));

    /** Read an Activity view after real assignment and inspect its selected slot and capacity counters. */
    it('returns an activity view model with assignments and capacity counters', withIntegrationDatabaseFixture(async () => {
        const planId = await createActivityPlanWithSlot(owner.id);
        const plan = await activityService.getActivityPlanById(planId);
        const [slot] = await activityService.getActivitySlotsFlat(planId);
        await assignActivitySlot(slot.id, participant.id);

        const view = await activityController.fetchForView(plan!, {session: {profile: participant}} as Request);

        expect(view.assignments).toContain(slot.id);
        expect(view.counters).toMatchObject({participants: 1, empty: 0});
    }));

    /** Build the real Activity schedule export and inspect days, slot count and week grouping. */
    it('exports a complete activity schedule through the controller', withIntegrationDatabaseFixture(async () => {
        const planId = await createActivityPlanWithSlot(owner.id);
        const plan = await activityService.getActivityPlanById(planId);

        const schedule = await activityController.getScheduleExport(plan!);

        expect(schedule.days).toHaveLength(3);
        expect(schedule.counters.slots).toBe(1);
        expect(schedule.weeks.length).toBeGreaterThan(0);
    }));

    /**
     * Read Drivers coordination after real assignment and inspect the current participant and empty-place counters.
     */
    it('returns driver coordination counters and the current volunteer assignment', withIntegrationDatabaseFixture(async () => {
        const [listId, item] = await createDriversListWithItem(owner.id);
        const list = await driverService.getDriversListById(listId);
        await assignDriversItem(item.id, participant.id);

        const view = await driversController.fetchForView(list!, {session: {profile: participant}} as Request);

        expect(view.assignments).toContain(item.id);
        expect(view.counters).toMatchObject({participants: 1, empty: 0});
    }));

    /**
     * Verify Packing idempotency/capacity and current view counters, then remove membership without reverting an
     * edited item.
     */
    it('returns packing counters and the current participant assignment', withIntegrationDatabaseFixture(async () => {
        const [listId, item] = await createPackingListWithItem(owner.id);
        const list = await packingService.getPackingListById(listId);
        await assignPackingItem(item.id, participant.id);
        await assignPackingItem(item.id, participant.id);
        expect(await packingService.getPackingAssignments(listId, participant.id)).toEqual([item.id]);
        await expect(assignPackingItem(item.id, secondParticipant.id)).rejects.toMatchObject({status: 409});
        expect(await packingService.getPackingItemAssignees(listId)).toEqual({[item.id]: [expect.objectContaining({name: participant.name})]});

        const view = await packingController.fetchForView(list!, {session: {profile: participant}} as Request);

        expect(view.assignments).toContain(item.id);
        expect(view.counters).toMatchObject({participants: 1, empty: 0});

        // Legacy membership removal must preserve a concurrently edited item as well as
        // clearing the assignment. Reuse this persisted fixture rather than another smoke story.
        await packingService.updatePackingItem(item.id, {title: 'Updated tent'});
        await unassignPackingItem(item.id, participant.id);
        expect(await packingService.getPackingAssignments(listId, participant.id)).toEqual([]);
        expect(await packingService.getPackingItemById(item.id)).toMatchObject({title: 'Updated tent'});
    }));

    /** Persist a Survey response and inspect native combinations and grouped participant answers. */
    it('returns survey choices and grouped participant responses', withIntegrationDatabaseFixture(async () => {
        const [surveyId, combinations] = await createSurveyWithCombinations(owner.id);
        const survey = await surveyService.getSurveyById(surveyId);
        await submitSurveyResponses(surveyId, participant, {[combinations[0].id]: 'yes'});

        const view = await surveyController.fetchForView(survey!);

        expect(view.combinations).toHaveLength(2);
        expect(view.responses[participant.id]).toMatchObject([{answer: 'yes'}]);
    }));

    /** Register real attendance/diet data and inspect organizer export rows and inclusive daily totals. */
    it('returns event participants and dietary totals for organizer exports', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Participant export event');
        await registerEventAttendance(eventId, participant, {
            arrivalDate: '2027-06-01', departureDate: '2027-06-03', dietary: 'VEGETARIAN',
        });
        const event = await eventService.getEventById(eventId);

        const exportData = await eventController.getParticipantsExtended(event!);

        expect(exportData.participants).toHaveLength(1);
        expect(exportData.totals).toMatchObject({VEGETARIAN: 1});
        expect(exportData.dateTotals).toMatchObject({'2027-06-01': 1, '2027-06-03': 1});
    }));

    /**
     * Create/update an invoice pool through actual controller validation and inspect saved distribution/settings.
     */
    it('creates and updates an invoice pool through controller validation', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Shared costs event');
        await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const event = await eventService.getEventById(eventId);
        const registration = await eventService.getRegistrationFor(participant.id, eventId);

        const poolId = await eventPoolController.createInvoicePool(event!, {
            name: 'Food costs', description: 'Shared meals', distribution: 'EQUAL', registrations: [registration!.id],
        });
        await eventPoolController.updatePoolSettings(event!, poolId, {
            description: 'All shared meals',
            distribution: 'NIGHTS'
        });

        expect(await invoiceService.getPoolWithInvoices(poolId)).toMatchObject({
            id: poolId, name: 'Food costs', description: 'All shared meals', distributionMethod: 'NIGHTS',
        });
    }));

    /**
     * Search a real account through the administrator controller and inspect narrowed Profile data with obscured
     * email.
     */
    it('finds users through the secure administrator search controller', withIntegrationDatabaseFixture(async () => {
        const profile = await persistIntegrationProfile();
        const account = (await userService.getUserById(profile.user!.id))!;
        expect(account.profiles).toHaveLength(1);

        const results = await entityAdminController.searchUsers(account.username, 5);

        expect(results[0]).toMatchObject({
            id: profile.id,
            name: profile.name,
            username: account.username
        });
        expect(results[0].email).not.toBe(account.email);
    }));

});
