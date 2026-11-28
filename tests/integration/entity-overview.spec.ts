/**
 * Exercises real heterogeneous overview membership, bounded Event-card grouping, private visibility and controller
 * projections over persisted fixtures. SQL candidate placement and canonical navigation are compared with
 * independent IDs/counts and the shared archive policy; direct controller views do not claim browser rendering or
 * authorization of unrelated commands.
 */
import type {Request} from 'express';
import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, describe, expect, it} from 'vitest';
import {readOverview as readOverviewRegion} from '../../src/backend/controller/overview';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {validateOperationRequest} from '../../src/backend/modules/api/transport';
import * as activityController from '../../src/backend/controller/activityController';
import {readPermissionActivityExport} from '../../src/backend/modules/activity/reading/reading';
import * as driversController from '../../src/backend/controller/lists/drivers';
import {searchPreparedPermissionProfiles} from '../../src/backend/controller/entity/access';
import {readPermissionEventParticipantExport} from '../../src/backend/modules/event/reading/reading';
import {readPermissionListActionView} from '../../src/backend/modules/lists/reading';
import * as eventPoolController from '../../src/backend/controller/event/finance';
import * as packingController from '../../src/backend/controller/lists/packing';
import * as surveyController from '../../src/backend/controller/surveyController';
import {archiveKey, isEffectivelyArchived, isHiddenInOverview} from '../../src/backend/modules/archive/policy';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import {Survey} from '../../src/backend/modules/database/entities/surveys/Survey';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as activityService from '../../src/backend/modules/database/services/activity/ActivityService';
import * as adminService from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {readPermissionOverview, readPermissionOverviewViews} from '../../src/backend/modules/permissions/delivery/discovery';
import {ensurePermissionPolicy} from '../../src/backend/modules/permissions/management/policies';
import * as driverService from '../../src/backend/modules/database/services/lists/DriverService';
import {getListSnapshotRoot} from '../../src/backend/modules/database/services/lists/ListService';
import * as eventService from '../../src/backend/modules/database/services/event/EventService';
import * as invoiceService from '../../src/backend/modules/database/services/event/EventInvoiceService';
import * as packingService from '../../src/backend/modules/database/services/lists/PackingService';
import * as surveyService from '../../src/backend/modules/database/services/SurveyService';
import * as userService from '../../src/backend/modules/database/services/UserService';
import {isPermissionOverviewMember, setVisibility} from '../../src/backend/modules/database/services/overview/OverviewService';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import type {PersonalVisibility} from '../../src/types/server/ArchiveTypes';
import type {OverviewQuery} from '../../src/types/server/OverviewTypes';
import {
    createActivitySlotEntity, createDriversItemEntity, createPackingItemEntity, createProfileEntity,
} from '../factories/integrationEntityFactory';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {
    assignActivitySlot, assignDriversItem, assignPackingItem, createActivityPlanWithSlot,
    createDriversListWithItem, createIntegrationEvent, createPackingListWithItem, createSurveyWithCombinations,
    persistIntegrationPermissionSession, persistIntegrationProfile, registerEventAttendance, submitSurveyResponses, unassignPackingItem,
} from '../keywords/coreDomainKeywords';
import {grantOverviewPersonalRead, grantOverviewProfileRead, readOverviewForProfile, saveOverviewVisibilityForProfile} from '../keywords/overviewKeywords';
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
    const [result] = await readOverviewPages(profile, overrides);
    return result;
}

/** Select stable regions for one actor through the normal held multi-region read. */
async function readOverviewPages(profile: Profile, ...regions: Partial<OverviewQuery>[]) {
    const session = captureApiSessionAdmission(await persistIntegrationPermissionSession(profile));
    return readPermissionOverview({session, queries: regions.map(overviewQuery)});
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
    if (participant) {
        await assignPackingItem(item.id, participant.id);
        await grantOverviewProfileRead({type: 'packing', id});
    }
    return id;
}

/**
 * Establish the actual Event registration used by participant membership rather than fabricating overview cards.
 */
async function registerParticipant(eventId: string, profile: Profile): Promise<void> {
    await registerEventAttendance(eventId, profile, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
}

/** Seed exact ordered root counts for page reads without creating unrelated Packing items or permissions. */
async function preparePageRoots(owner: Profile, eventId: string, includeStandalone: boolean) {
    const children = Array.from({length: 27}, (_, index) => ({
        id: randomUUID(), owner, event: {id: eventId}, title: `Linked ${String(index).padStart(2, '0')}`,
    }));
    const standalone = includeStandalone ? Array.from({length: 25}, (_, index) => ({
        id: randomUUID(), owner, title: `Card ${String(index).padStart(2, '0')}`,
    })) : [];
    await AppDataSource.getRepository(PackingList).insert([...children, ...standalone.filter((_, index) => index % 2 === 0)]);
    const events = standalone.filter((_, index) => index % 2 === 1);
    if (events.length) await AppDataSource.getRepository(Event).insert(events.map(event => ({
        ...event, startDate: '2027-06-01', endDate: '2027-06-03', timezone: 'UTC',
    })));
    return {children: children.map(child => child.id), standalone: standalone.map(root => root.id)};
}

/** Create an owned child grouped under a separately owned, readable Event with an empty Personal header. */
async function prepareGroupedChild() {
    const parentOwner = await persistIntegrationProfile();
    const childOwner = await persistIntegrationProfile();
    const eventId = await createEvent(parentOwner, 'Delegated parent');
    const child = await createPacking(childOwner, 'Owned child', eventId);
    await grantOverviewProfileRead({type: 'event', id: eventId});
    const resource = {resourceType: 'event', resourceId: eventId} as const;
    const target = {kind: 'personal', profileId: childOwner.id} as const;
    await adminService.withLockedPermissionWrite(resource, [childOwner.id], manager => ensurePermissionPolicy(manager, resource, target));
    expect((await readOverview(childOwner)).items.map(item => item.id)).toEqual([eventId]);
    return {childOwner, eventId, child, resource, target};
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
     * Give owner and participant distinct child memberships under one independently admitted Event.
     */
    it('keeps owner and participant Event child membership distinct from other attachments', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const participant = await persistIntegrationProfile();
        const otherOwner = await persistIntegrationProfile();
        const eventId = await createEvent(owner, 'Membership event');
        await registerParticipant(eventId, participant);
        await grantOverviewProfileRead({type: 'event', id: eventId});
        const sharedChild = await createPacking(owner, 'Both collections child', eventId, participant);
        const managedOnly = await createPacking(owner, 'Managed child only', eventId);
        const participatingOnly = await createPacking(otherOwner, 'Participating child only', eventId, participant);
        await createPacking(otherOwner, 'Unrelated attachment', eventId);

        // The two real actors query the same persisted attachments so their independently visible collections can be compared.
        for (const {collection, profile, exclusiveChild} of [
            {collection: 'owner', profile: owner, exclusiveChild: managedOnly},
            {collection: 'participant', profile: participant, exclusiveChild: participatingOnly},
        ] as const) {
            const overview = await readOverview(profile, {collection});
            const children = await readOverview(profile, {collection, eventId});
            expect.soft(overview.items.map(item => item.id), collection).toEqual([eventId]);
            expect.soft(overview.items[0]?.overview, collection).toMatchObject({total: 2, matching: 2});
            expect.soft(overview.collectionTotal, collection).toBe(3);

            expect.soft(children.event?.id, collection).toBe(eventId);
            expect.soft(new Set(children.items.map(item => item.id)), collection).toEqual(new Set([sharedChild, exclusiveChild]));
            expect.soft(children.items.some(item => item.type === 'event'), collection).toBe(false);
        }
    }), 15_000);

    /** Registration alone establishes the Event card without introducing a child's membership. */
    it('keeps a registered-only actor out of Event child membership', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const registeredOnly = await persistIntegrationProfile();
        const eventId = await createEvent(owner, 'Registration without child membership');
        await createPacking(owner, 'Attachment with another member', eventId, owner);
        await registerParticipant(eventId, registeredOnly);
        await grantOverviewProfileRead({type: 'event', id: eventId});
        const registered = await readOverview(registeredOnly, {collection: 'participant', eventId});
        expect(registered.items).toHaveLength(0);
        expect(registered.collectionTotal).toBe(1);
    }));

    /**
     * Retain each feature's actual participation predicate and deduplicate a Driver appearing in both roles.
     */
    it('retains feature-specific assignment and response membership', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const participant = await persistIntegrationProfile();
        const eventId = await createEvent(owner, 'Not registered');
        const packing = await createPacking(owner, 'Assigned packing', eventId, participant);
        const activity = await activityService.createActivityPlanTx(owner.id, 'Assigned activity', '', '2027-06-01', '2027-06-03', [createActivitySlotEntity()], eventId);
        const [slot] = await activityService.getActivitySlotsFlat(activity);
        await assignActivitySlot(slot.id, participant.id);
        const drivers = await driverService.createDriversList(owner.id, 'Passenger membership', '', eventId);
        await grantOverviewProfileRead({type: 'activity', id: activity});
        await grantOverviewProfileRead({type: 'drivers', id: drivers});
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
    }));

    /** Prove Personal header discovery uses separate ordinary Read and does not transfer Survey ownership. */
    it('retains empty Personal header membership independently of ownership and Read', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const participant = await persistIntegrationProfile();
        const eventId = await createEvent(owner, 'Managed child with empty headers');
        const packing = await createPacking(owner, 'Readable delegated packing', eventId);
        await grantOverviewProfileRead({type: 'packing', id: packing});
        const survey = await surveyService.createSurveyTx(owner.id, 'Personal header is not Survey ownership', '', [{weekday: 'MON', week: '1'}]);
        const [combination] = await surveyService.getCombinationsBySurveyId(survey);
        await surveyService.saveResponse(survey, participant.id, combination.id, 'no');
        const resource = {resourceType: 'packing', resourceId: packing} as const;
        await adminService.withLockedPermissionWrite(resource, [participant.id, owner.id], async manager => {
            await ensurePermissionPolicy(manager, resource, {kind: 'personal', profileId: participant.id});
            await ensurePermissionPolicy(manager, resource, {kind: 'personal', profileId: owner.id});
        });
        await AppDataSource.getRepository(PermissionPersonalPolicy).insert({resourceType: 'survey', resourceId: survey,
            profile: {id: participant.id}, policyData: inlinePolicyData('survey')});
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
        for (const id of [offered, taken, both, unrelated]) await grantOverviewProfileRead({type: 'drivers', id});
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
        for (const id of [offered, taken, both]) {
            expect(await isPermissionOverviewMember(AppDataSource.manager, participant.id, {type: 'drivers', id})).toBe(true);
            await expect(saveOverviewVisibilityForProfile({type: 'drivers', id}, 'hidden', participant)).resolves.toBeTruthy();
        }
        expect(await isPermissionOverviewMember(AppDataSource.manager, participant.id, {type: 'drivers', id: unrelated})).toBe(false);
        await expect(saveOverviewVisibilityForProfile({type: 'drivers', id: unrelated}, 'hidden', participant))
            .rejects.toMatchObject({status: 403});
    }));

    /**
     * Compare mixed card navigation to stable page boundaries and counts before writes.
     */
    it('pages one mixed card set and clamps an oversized page request', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const eventId = await createEvent(owner, 'A event with later child pages');
        const {standalone} = await preparePageRoots(owner, eventId, true);

        const first = await readOverview(owner);
        const second = await readOverview(owner, {page: 2});
        const overflow = await readOverview(owner, {page: 999});
        expect(first.pageSize).toBe(24);
        expect(first.items.map(item => item.id)).toEqual([eventId, ...standalone.slice(0, 23)]);
        expect(second.items.map(item => item.id)).toEqual(standalone.slice(23));
        expect(first.cardTotal).toBe(26);
        expect(first.matchingTotal).toBe(53);
        expect(new Set([...first.items, ...second.items].map(item => archiveKey(item))).size).toBe(26);
        expect(overflow.query.page).toBe(2);
    }), 15_000);

    /** A mixed card page that disappears after a delete must not come back through stale grouping. */
    it('clamps mixed card navigation after deleting the last top-level page', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const eventId = await createEvent(owner, 'A remaining grouped Event');
        const {standalone} = await preparePageRoots(owner, eventId, true);
        expect((await readOverview(owner, {page: 2})).items.map(item => item.id)).toEqual(standalone.slice(23));
        // Deleting the last top-level page clamps the next read and never falls back to stale rows.
        await eventService.deleteEvent(standalone[23]);
        await packingService.deletePackingList(standalone[24]);
        const clamped = await readOverview(owner, {page: 2});
        expect(clamped.query.page).toBe(1);
        expect(clamped.cardTotal).toBe(24);
    }));

    /** Bound and clamp children of a selected parent independently of its top-level page. */
    it('bounds and clamps child pages for a selected Event', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const eventId = await createEvent(owner, 'Event with later child pages');
        const {children} = await preparePageRoots(owner, eventId, false);
        const firstChildren = await readOverview(owner, {eventId});
        const lastChildren = await readOverview(owner, {eventId, childPage: 999});
        expect(firstChildren.items.map(item => item.id)).toEqual(children.slice(0, 24));
        expect(lastChildren.items.map(item => item.id)).toEqual(children.slice(24));
        expect(lastChildren.query.childPage).toBe(2);
        expect(lastChildren.childTotal).toBe(27);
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
        await createPacking(owner, 'Independent equipment');
        const found = await readOverview(owner, {q: '100%_complete\\receipt', type: 'packing'});
        const children = await readOverview(owner, {q: '100%_complete\\receipt', type: 'packing', eventId});
        const parentMatch = await readOverview(owner, {q: 'Parent title', eventId});
        expect(found.items.map(item => item.id)).toEqual([eventId]);
        expect(found.matchingTotal).toBe(1);
        expect(found.cardTotal).toBe(1);
        expect(found.items[0].overview).toMatchObject({total: 2, matching: 1});
        expect(found.types).toEqual(expect.arrayContaining(['event', 'packing']));
        expect(children.items.map(item => item.id)).toEqual([matching]);
        expect(children.childTotal).toBe(2);
        expect(children.event?.overview?.matching).toBe(1);
        expect(parentMatch.event?.id).toBe(eventId);
        expect(parentMatch.items).toHaveLength(0);
        expect(parentMatch.matchingTotal).toBe(1);
    }), 15_000);

    /** Search literal case and accents without treating type-name accents as equivalent. */
    it('matches standalone titles across case but keeps accents literal in type names', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        await createEvent(owner, 'Parent title does not match standalone equipment');
        const independent = await createPacking(owner, 'Independent equipment');
        const caseInsensitive = await readOverview(owner, {q: 'INDEPENDENT'});
        const accentedType = await readOverview(owner, {q: 'évènt'});
        expect(caseInsensitive.items.map(item => item.id)).toEqual([independent]);

        // Type names participate in the same literal search as titles/descriptions. An
        // accent-insensitive connection collation must not turn "évènt" into "event".
        expect(accentedType.matchingTotal).toBe(0);
        expect(accentedType.items).toEqual([]);
    }));

    /**
     * Hide the parent and verify the still-owned child falls back to an ordinary card.
     */
    it('releases children into ordinary cards when their parent is hidden', withIntegrationDatabaseFixture(async () => {
        const {childOwner, eventId, child} = await prepareGroupedChild();
        await setVisibility(childOwner.id, {type: 'event', id: eventId}, 'hidden');
        const [hiddenParent, hiddenRegion] = await readOverviewPages(childOwner, {eventId}, {region: 'hidden'});
        expect(hiddenParent.event).toBeUndefined();
        expect(hiddenParent.query.eventId).toBeUndefined();
        expect(hiddenParent.items.map(item => item.id)).toEqual([child]);
        expect(hiddenRegion.items.map(item => item.id)).toEqual([eventId]);
    }), 15_000);

    /** Revoking parent membership alone changes the next selection of the same child. */
    it('releases children into ordinary cards when their parent membership is revoked', withIntegrationDatabaseFixture(async () => {
        const {childOwner, eventId, child, resource, target} = await prepareGroupedChild();
        await adminService.withLockedPermissionWrite(resource, [childOwner.id], manager => adminService.removePermissionPolicy(manager, resource, target));
        expect((await readOverview(childOwner, {eventId})).items.map(item => item.id)).toEqual([child]);
    }));

    /** Read fresh grouping from the actual relinked relationship. */
    it('regroups an owned child under its actual replacement Event', withIntegrationDatabaseFixture(async () => {
        const {childOwner, child, resource, target} = await prepareGroupedChild();
        await adminService.withLockedPermissionWrite(resource, [childOwner.id], manager => adminService.removePermissionPolicy(manager, resource, target));
        const replacement = await createEvent(childOwner, 'Replacement parent');
        await AppDataSource.getRepository(PackingList).update(child, {event: {id: replacement}});
        const relinked = await readOverview(childOwner);
        const relinkedChildren = await readOverview(childOwner, {eventId: replacement});
        expect(relinked.items.map(item => item.id)).toEqual([replacement]);
        expect(relinkedChildren.items.map(item => item.id)).toEqual([child]);
    }), 15_000);

    /**
     * Compare each physical direct/inherited archive and private visibility combination with the shared pure
     * placement policy.
     */
    const choices: PersonalVisibility[] = ['default', 'hidden', 'shown'];
    const placements = [false, true].flatMap(inherited => [false, true].flatMap(direct =>
        choices.map(visibility => ({inherited, direct, visibility}))));
    it.each(placements)('keeps SQL placement equivalent to lifecycle policy with inherited=$inherited direct=$direct visibility=$visibility', withIntegrationDatabaseFixture(async ({inherited, direct, visibility}) => {
        const owner = await persistIntegrationProfile();
        const timestamp = new Date('2027-01-01T00:00:00Z');
        const title = 'Matrix reused placement';
        const eventId = await createEvent(owner, `Parent ${title}`);
        const child = await createPacking(owner, title, eventId);
        const session = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));

        // Each physical combination has its own fixture. Lifecycle commands are exercised separately.
        await AppDataSource.getRepository(PackingList).update(child, {archivedAt: direct ? timestamp : null});
        await AppDataSource.getRepository(Event).update(eventId, {archivedAt: inherited ? timestamp : null});
        await setVisibility(owner.id, {type: 'packing', id: child}, visibility);
        const expectedHidden = isHiddenInOverview(isEffectivelyArchived(direct ? timestamp : null, inherited ? timestamp : null), visibility);
        const results = await readPermissionOverviewViews({session, queries: [
            overviewQuery({q: title, type: 'packing', eventId}),
            overviewQuery({q: title, type: 'packing', eventId, region: 'hidden'}),
        ]});
        expect(results[0].matchingEntities).toBe(expectedHidden ? 0 : 1);
        expect(results[1].matchingEntities).toBe(expectedHidden ? 1 : 0);
        const placed = results[expectedHidden ? 1 : 0];
        expect(placed.items.map(item => item.id)).toEqual([child]);
        expect(placed.items[0].archived).toBe(direct || inherited);
    }));

    /**
     * Keep sibling Profile ownership scopes and typed card identities distinct.
     */
    it('isolates active Profiles and does not merge different entity types sharing a UUID', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const secondProfile = await AppDataSource.getRepository(Profile).save(createProfileEntity(owner.user!));
        const eventId = await createEvent(owner, 'Identity scope');
        const child = await createPacking(owner, 'Shared identity packing', eventId);
        await AppDataSource.getRepository(Survey).save({id: child, title: 'Shared identity survey', owner});
        const own = await readOverview(owner);
        expect(own.collectionTotal).toBe(3);
        expect(new Set(own.items.map(item => archiveKey(item)))).toEqual(new Set([`event:${eventId}`, `survey:${child}`]));
        expect((await readOverview(secondProfile)).collectionTotal).toBe(0);
    }));

    /** Keep the Guest's participation scoped even when a different resource uses the child's UUID. */
    it('isolates a Guest collection from ownership and unrelated resources sharing a UUID', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const eventId = await createEvent(owner, 'Guest identity scope');
        const child = await createPacking(owner, 'Shared identity Guest packing', eventId);
        await AppDataSource.getRepository(Survey).save({id: child, title: 'Shared identity Guest Survey', owner});
        const guest = await userService.createGuest('Overview guest');
        await registerParticipant(eventId, guest.profile);
        await grantOverviewProfileRead({type: 'event', id: eventId});
        await grantOverviewProfileRead({type: 'packing', id: child});
        const [item] = await packingService.getPackingItems(child);
        await assignPackingItem(item.id, guest.profile.id);
        const [participating, managed] = await readOverviewPages(guest.profile, {collection: 'participant', eventId}, {});
        expect(participating.items.map(card => card.id)).toEqual([child]);
        expect(participating.collectionTotal).toBe(2);
        expect(managed.collectionTotal).toBe(0);
    }));

    /**
     * Disclose fallback parent context only after its own view grant, without inventing parent or sibling
     * membership.
     */
    it('redacts fallback parent context until the Event is independently readable', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const participant = await persistIntegrationProfile();
        const eventId = await createEvent(owner, 'Private parent context');
        const child = await createPacking(owner, 'Eligible child', eventId, participant);
        const query = {collection: 'participant', region: 'main'} as const;
        const restricted = await readOverviewForProfile(query, participant);
        expect(restricted.items.map(item => item.id)).toEqual([child]);
        expect(JSON.stringify(restricted)).not.toContain('Private parent context');
        expect(JSON.stringify(restricted)).not.toContain(`/event/${eventId}`);
        await grantOverviewProfileRead({type: 'event', id: eventId});
        const permitted = await readOverviewForProfile(query, participant);
        expect(JSON.stringify(permitted)).toContain('Private parent context');
        expect(JSON.stringify(permitted)).toContain(`/event/${eventId}`);

        // Event access still does not introduce event participation or unrelated child membership.
        expect(permitted.items.map(item => item.id)).toEqual([child]);
    }));

    /** Reject forged and unbounded generated navigation, then normalize the selected Event and bounded page. */
    it('validates authenticated navigation and returns the canonical bounded region', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const eventId = await createEvent(owner, 'Navigation event');
        const query = {collection: 'owner', region: 'main'} as const;
        const anonymous = captureApiSessionAdmission({session: {}, headers: {}} as Request);
        await expect(readOverviewRegion(query, anonymous)).rejects.toMatchObject({status: 401});
        for (const invalid of [
            {profileId: owner.id}, {pageSize: '100000'}, {q: ['one', 'two']},
            {page: '-1'}, {page: '1.5'}, {page: '9007199254740992'},
            {eventId: 'not-a-uuid'}, {region: 'other'},
        ]) {
            const request = {params: {}, query: {...query, ...invalid}, get: () => undefined} as unknown as Request;
            expect(() => validateOperationRequest(request, 'getOverview')).toThrow(expect.objectContaining({status: 400}));
        }
        const hidden = await readOverviewForProfile({collection: 'owner', region: 'hidden'}, owner);
        expect(hidden).toMatchObject({region: 'hidden', items: [], eventId: null, page: 1});
        const selected = await readOverviewForProfile({...query, eventId: eventId.toUpperCase(), page: '999'}, owner);
        expect(selected).toMatchObject({eventId, page: 1, childPage: 1, parent: {id: eventId}, hasNext: false});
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

        const dashboard = await readOverviewForProfile({collection: 'owner', region: 'main'}, owner);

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
        const driversList = await getListSnapshotRoot('drivers', driversId);
        await driversController.quickAddItem(driversList!, {title: 'Participant journey'}, {profile: participant} as never);
        const participantJourney = (await driverService.getDriversItems(driversId)).find((item) => item.title === 'Participant journey')!;
        await assignDriversItem(participantJourney.id, participant.id);
        await assignPackingItem(packingItem.id, participant.id);
        expect((await packingService.getPackingListByParticipant(participant.id)).map(list => list.id)).toContain(packingId);
        await submitSurveyResponses(surveyId, participant, {[combinations[0].id]: 'yes'});
        await grantOverviewProfileRead({type: 'event', id: eventId});
        await grantOverviewProfileRead({type: 'activity', id: planId});
        await grantOverviewProfileRead({type: 'drivers', id: driversId});
        await grantOverviewProfileRead({type: 'packing', id: packingId});
        const dashboard = await readOverviewForProfile({collection: 'participant', region: 'main'}, participant);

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

    /** Build the admitted Activity schedule export and inspect days, slot count and week grouping. */
    it('exports a complete activity schedule through the controller', withIntegrationDatabaseFixture(async () => {
        const planId = await createActivityPlanWithSlot(owner.id);
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const schedule = await readPermissionActivityExport(planId, admission);

        expect(schedule.days).toHaveLength(3);
        expect(schedule.counters.slots).toBe(1);
        expect(schedule.weeks.length).toBeGreaterThan(0);
    }));

    /**
     * Read Drivers coordination after real assignment and inspect the current participant and empty-place counters.
     */
    it('returns driver coordination counters and the current volunteer assignment', withIntegrationDatabaseFixture(async () => {
        const [listId, item] = await createDriversListWithItem(owner.id);
        await assignDriversItem(item.id, participant.id);
        expect(await driverService.getDriversAssignments(listId, participant.id)).toEqual([item.id]);
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(participant));
        await grantOverviewPersonalRead({type: 'drivers', id: listId}, participant);
        const view = await readPermissionListActionView('drivers', listId, admission);
        expect(view.items).toMatchObject([{id: item.id, selfAssigned: true, assignedCount: 1}]);
        expect(view.counters).toMatchObject({empty: 0});
        expect(view.counters).not.toHaveProperty('participants');
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        expect((await readPermissionListActionView('drivers', listId, ownerAdmission)).counters)
            .toMatchObject({participants: 1, empty: 0});
    }));

    /**
     * Verify Packing idempotency/capacity and current view counters, then remove membership without reverting an
     * edited item.
     */
    it('returns packing counters and the current participant assignment', withIntegrationDatabaseFixture(async () => {
        const [listId, item] = await createPackingListWithItem(owner.id);
        const list = await getListSnapshotRoot('packing', listId);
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
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const exportData = await readPermissionEventParticipantExport(eventId, admission);

        expect(exportData.participants.rows.map(row => row.profileId)).toEqual([participant.id]);
        expect(exportData.dietary?.totals).toMatchObject({VEGETARIAN: 1});
        expect(exportData.dateTotals).toMatchObject({'2027-06-01': 1, '2027-06-02': 1, '2027-06-03': 1});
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

    it('finds account Profiles through qualified Access without disclosing contact data', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const profile = await persistIntegrationProfile();
        const account = (await userService.getUserById(profile.user!.id))!;
        expect(account.profiles).toHaveLength(1);
        const resourceId = await createPacking(owner, 'Access candidate search');
        const session = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));

        const results = await searchPreparedPermissionProfiles({resourceType: 'packing', resourceId}, session,
            {kind: 'personalAdd'}, account.username);

        expect(results).toContainEqual({
            profileId: profile.id,
            name: profile.name,
            username: account.username,
            isGuest: false,
        });
    }));

});
