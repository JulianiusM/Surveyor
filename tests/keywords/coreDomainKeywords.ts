/**
 * Creates native integration workflow fixtures through production domain operations and real ORM metadata.
 * Shared helpers cover independent accounts/Profiles, Events and attendance, linked Activity plans/assignments, list
 * participation and Survey ballots.
 * Schema/actor setup keeps its tracked lifetime; creators reuse native preprocessing, with the Event helper checking
 * its required creation fields explicitly.
 * These helpers retain feature validation and relation behavior; they do not substitute repositories, permission
 * calculations or network delivery.
 */

import {initializeIntegrationDatabase, withIntegrationDatabaseFixture} from '../support/database';
import type {TestDriversListItemResult, TestPackingListItemResult, TestSurveyCombinationsResult} from '../../src/types/tests/TestDomainTypes';
import type {SurveyAnswer} from '../../src/types/shared/SurveyTypes';
import type {ApiSessionAdmissionEvidence} from '../../src/types/server/ApiServerTypes';
import type {PermissionResourceReference} from '../../src/types/server/PermissionTypes';
import {Request} from 'express';
import type {SessionData} from 'express-session';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import * as activityController from '../../src/backend/controller/activityController';
import {assignActivityAssignmentRole} from '../../src/backend/modules/activity/participation/slots';
import * as driversController from '../../src/backend/controller/lists/drivers';
import * as eventController from '../../src/backend/controller/event/event';
import * as packingController from '../../src/backend/controller/lists/packing';
import * as surveyController from '../../src/backend/controller/surveyController';
import {readPreparedPermissionAssociation, reviewPreparedPermissionAssociation,
    savePreparedPermissionAssociation} from '../../src/backend/controller/entity/access';
import {submitResponses} from '../../src/backend/modules/survey/commands';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {DriversItem} from '../../src/backend/modules/database/entities/drivers/DriversItem';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {SurveyCombination} from '../../src/backend/modules/database/entities/surveys/SurveyCombination';
import {Guest} from '../../src/backend/modules/database/entities/user/Guest';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {User} from '../../src/backend/modules/database/entities/user/User';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import * as driverService from '../../src/backend/modules/database/services/lists/DriverService';
import {getListSnapshotRoot} from '../../src/backend/modules/database/services/lists/ListService';
import * as eventService from '../../src/backend/modules/database/services/event/EventService';
import * as packingService from '../../src/backend/modules/database/services/lists/PackingService';
import * as surveyService from '../../src/backend/modules/database/services/SurveyService';
import * as userService from '../../src/backend/modules/database/services/UserService';
import {createSessionStore} from '../../src/backend/modules/database/services/identity/sessionStore';
import {persistSession} from '../../src/backend/modules/lib/identity/session';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {WithRequired} from '../../src/types/shared/UtilityTypes';
import {
    createActivitySlotEntity, createDriversItemEntity, createPackingItemEntity, createProfileEntity,
    createUserEntity,
} from '../factories/integrationEntityFactory';

/**
 * Save an actual User and related Profile through their production repositories in the already initialized fixture
 * schema.
 * Construct defaults with the integration entity factory and apply the supplied account overrides before persistence.
 * Return the saved Profile with real foreign-key metadata; no cookie, Session store or public registration admission
 * is fabricated.
 */
export async function persistIntegrationProfile(overrides: Partial<User> = {}): Promise<Profile> {
    const user = await AppDataSource.getRepository(User).save(createUserEntity(overrides));
    const profile = createProfileEntity(user);

    // Factory allocation is create-only, just like the production UUID creators. Keep the explicit
    // relationship projection previously returned by save without installing fixture-only ORM hooks.
    profile.userId = user.id;
    await AppDataSource.getRepository(Profile).createQueryBuilder().insert().values(profile).useTransaction(true).execute();
    return profile;
}

/** Persist a genuine configured-store Session for a saved fixture Profile or an anonymous browser.
 * A supplied Profile retains uppercase serialized identity evidence.
 * The real library Session/cookie owns serialization and expiry. This supplies no HTTP authentication or current
 * permission authority; command consumers still capture and revalidate through the production admission helper. */
export async function persistIntegrationPermissionSession(profile?: Profile): Promise<Request> {
    const user = profile?.user ?? (profile?.userId ? await AppDataSource.getRepository(User).findOneByOrFail({id: profile.userId}) : undefined);
    const guest = profile?.guest ?? (profile?.guestId ? await AppDataSource.getRepository(Guest).findOneByOrFail({id: profile.guestId}) : undefined);
    const store = createSessionStore(AppDataSource.manager);
    const request = {sessionID: randomUUID(), sessionStore: store, headers: {cookie: 'fixture-present'}} as unknown as Request;
    store.createSession(request, {cookie: {expires: new Date(Date.now() + 86_400_000), originalMaxAge: 86_400_000,
        httpOnly: true, secure: false, path: '/', sameSite: 'lax'}} as SessionData);
    if (profile) {
        request.session.auth = user ? {user} : guest ? {guest} : undefined;
        request.session.profile = {...profile, id: profile.id.toUpperCase()};
    }
    request.session.frontendContext = randomUUID();
    request.session.frontendCsrfToken = randomUUID();
    await persistSession(request.session);
    return request;
}

/** Give a saved actor Activity Read and own-assignment Use on one fixture plan through the current policy writer. */
export async function grantIntegrationActivitySignup(planId: string, profile: Profile): Promise<void> {
    const resource = {resourceType: 'activity', resourceId: planId} as const;
    await withLockedPermissionWrite(resource, [profile.id], manager =>
        writePermissionDecisions(manager, resource, {kind: 'personal', profileId: profile.id}, [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'activity.assignments.own.manage', responsibility: 'use', value: 'allow'},
        ]));
}

/** Carry the resource's actual previous Event through its adopted association review and one explicit Save. */
export async function changeIntegrationPermissionAssociation(resource: PermissionResourceReference, eventId: string | null,
    expectedEventId: string | null, admission: ApiSessionAdmissionEvidence): Promise<void> {
    const current = await readPreparedPermissionAssociation(resource, admission);
    assert.equal(current.connection.event?.id ?? null, expectedEventId);
    const draft = {eventId, expectedEventId, editToken: current.editToken};
    const {reviewToken, prospectiveGroupIds} = await reviewPreparedPermissionAssociation(resource, admission, draft);
    const saved = await savePreparedPermissionAssociation(resource, admission, draft, {reviewToken, prospectiveGroupIds});
    assert.deepEqual(saved, {changed: true, eventId});
}

/**
 * Run actual Event preprocessing for the selected owner/title/capacity and fixed native date/settings fields.
 * Require the preprocessor's mandatory title/date outputs before invoking the real creator with those exact normalized
 * fields.
 * Return the saved Event ID; validation and creation failures propagate instead of supplying a replacement resource.
 */
export async function createIntegrationEvent(
    ownerId: string,
    title: string,
    capacity: number | null = 20,
): Promise<string> {
    const event = eventController.preprocessCreate({
        title,
        description: 'A production-shaped integration workflow',
        startDate: '2027-06-01',
        endDate: '2027-06-03',
        location: 'Lakeside',
        requireDietaryInfo: 'on',
        allowDietComment: 'on',
        maxParticipants: capacity ?? '',
        deadlineTz: 'UTC',
    });

    // Creation requires the normalized values returned by preprocessing. Fail
    // at this fixture boundary if its broad Partial<Event> contract omits one.
    if (event.title === undefined || event.startDate === undefined || event.endDate === undefined) {
        throw new Error('Integration event preprocessing omitted a required creation field.');
    }
    return await eventController.createEntity(ownerId, {
        ...event, title: event.title, startDate: event.startDate, endDate: event.endDate,
    });
}

/**
 * Persist a uniquely labeled local account through the existing UserService registration operation.
 * Derive username/email from a fresh entity fixture, then read the actual saved account by its returned ID.
 * Return that row or the explicitly declared minimal ID/username/email fallback; this fixture is not
 * HTTP/password-policy or Session admission.
 */
export async function registerLocalAccount(label: string): Promise<WithRequired<Partial<User>, "email" | "id" | "username">> {
    const user = createUserEntity();
    const username = `${label}-${user.username}`;
    const email = `${label}-${user.email}`;
    const id = await userService.registerUser(username, user.name, 'initial-secret', email);
    return await userService.getUserById(id) ?? {email, id, username};
}

/**
 * Create one standalone Activity plan with a real factory slot and fresh UUID through native preprocessing/creation.
 * Encode its dated slot input as the established JSON collection rather than inserting a synthetic saved assignment.
 * Return the saved plan ID while production creation owns normalization, persistence and ordinary defaults.
 */
export async function createActivityPlanWithSlot(ownerId: string): Promise<string> {
    const slot = createActivitySlotEntity({id: randomUUID(), title: 'Morning activity', day: '2027-06-01'});
    const plan = activityController.preprocessCreate({
        title: 'Camp activity plan',
        description: 'Shared schedule',
        startDate: '2027-06-01',
        endDate: '2027-06-03',
        slots: JSON.stringify({'2027-06-01': [slot]}),
    });
    return await activityController.createEntity(ownerId, plan);
}

/**
 * Create an actual Event-linked Activity plan with two independently identified morning/evening slots.
 * Use the supplied owner/Event IDs and native preprocessing to preserve association, dates and serialized slot input.
 * Return the real saved plan ID without allocating recommendations or assigning participants in this helper.
 */
export async function createEventActivityPlan(ownerId: string, eventId: string): Promise<string> {
    const morning = createActivitySlotEntity({
        id: randomUUID(), title: 'Breakfast setup', day: '2027-06-01', startTime: '08:00', endTime: '09:00',
    });
    const evening = createActivitySlotEntity({
        id: randomUUID(), title: 'Dinner cleanup', day: '2027-06-02', startTime: '18:00', endTime: '19:00', pos: 1,
    });
    const plan = activityController.preprocessCreate({
        title: 'Automatic camp duties',
        description: 'Shared participant duties',
        startDate: '2027-06-01',
        endDate: '2027-06-03',
        event_id: eventId,
        slots: JSON.stringify({'2027-06-01': [morning], '2027-06-02': [evening]}),
    });
    return await activityController.createEntity(ownerId, plan);
}

/**
 * Create a Drivers list through native preprocessing/creation and add its first ride through the real quick-add
 * operation.
 * Reload the saved root for the controller call, then read its persisted items and return the root ID plus first
 * actual ride.
 * The supplied owner ID selects the native actor input; this helper provides no independent permission or expected
 * projection.
 */
export async function createDriversListWithItem(ownerId: string): Promise<TestDriversListItemResult> {
    const list = driversController.preprocessCreate({title: 'Camp drivers', description: 'Shared rides'});
    const listId = await driversController.createEntity(ownerId, list);
    const persistedList = await getListSnapshotRoot('drivers', listId);
    await driversController.quickAddItem(
        persistedList!,
        createDriversItemEntity({title: 'Airport journey'}),
        {profile: {id: ownerId}} as never,
    );
    const [item] = await driverService.getDriversItems(listId);
    return [listId, item];
}

/**
 * Create a Packing list through its actual initial-item preprocessing and creation path.
 * Serialize one real entity-factory item into the native form input, then read saved items from the production
 * service.
 * Return the list ID and first persisted item without replacing assignment/capacity policy or inventing its generated
 * fields.
 */
export async function createPackingListWithItem(ownerId: string): Promise<TestPackingListItemResult> {
    const itemInput = createPackingItemEntity({title: 'Group tent'});
    const list = packingController.preprocessCreate({
        title: 'Camp packing list',
        description: 'Shared equipment',
        items: JSON.stringify([itemInput]),
    });
    const listId = await packingController.createEntity(ownerId, list);
    const [item] = await packingService.getPackingItems(listId);
    return [listId, item];
}

/**
 * Create a Survey through native preprocessing with two explicit recurring weekday/occurrence choices.
 * Read the actual saved combinations after creation and return them alongside the saved Survey ID.
 * No ballot or expected comparison identity is generated by a parallel test implementation.
 */
export async function createSurveyWithCombinations(ownerId: string): Promise<TestSurveyCombinationsResult> {
    const survey = surveyController.preprocessCreate({
        title: 'Camp date survey',
        description: 'Choose dates',
        combinations: [
            {weekday: 'MON', week: '1'},
            {weekday: 'FRI', week: 'LAST'},
        ],
    });
    const surveyId = await surveyController.createEntity(ownerId, survey);
    const combinations = await surveyService.getCombinationsBySurveyId(surveyId);
    return [surveyId, combinations];
}

/**
 * Reload the actual Event and invoke native attendance registration with the supplied body and persisted Profile.
 * Provide only the minimal request Session shape required by that controller; its parser, deadline/capacity checks and
 * persistence remain real.
 * Propagate admission/write failures without treating the selected Profile argument as an authenticated cookie
 * journey.
 */
export async function registerEventAttendance(
    eventId: string,
    profile: Profile,
    body: Record<string, unknown>,
): Promise<void> {
    const event = await eventService.getEventById(eventId);
    await eventController.registerAttendance(event!, body, {session: {profile}} as Request);
}

/**
 * Invoke the existing Activity slot-role assignment operation for the supplied item and Profile IDs.
 * Use its ordinary default-role behavior without inserting or calculating an assignment in the fixture.
 * Production validation, capacity and persistence errors propagate to the consuming workflow case.
 */
export async function assignActivitySlot(itemId: string, profileId: string): Promise<void> {
    await assignActivityAssignmentRole(itemId, profileId);
}

/**
 * Assign the supplied Profile to the actual Drivers item through its native assignment mapping.
 * Pass only the selected item identity while production business checks and persistence retain their established
 * behavior.
 * This helper constructs no assignment row, count or permission result.
 */
export async function assignDriversItem(itemId: string, profileId: string): Promise<void> {
    await driversController.getAssignmentAccessMapping().assign({itemId}, profileId);
}

/**
 * Release the selected Profile's passenger membership through Drivers' native assignment mapping.
 * Pass the actual item/Profile IDs and await its persisted operation rather than mutating a fixture array.
 * Errors propagate and other passengers remain governed by the production unassignment owner.
 */
export async function unassignDriversItem(itemId: string, profileId: string): Promise<void> {
    await driversController.getAssignmentAccessMapping().unassign({itemId}, profileId);
}

/**
 * Assign the supplied Profile through Packing's native item-assignment mapping.
 * Preserve the real capacity/idempotence and stored-row behavior instead of directly inserting an expected assignment.
 * Return only operation completion and propagate production failures to the scenario.
 */
export async function assignPackingItem(itemId: string, profileId: string): Promise<void> {
    await packingController.getAssignmentAccessMapping().assign({itemId}, profileId);
}

/**
 * Release the supplied Profile's actual Packing assignment through the native mapping.
 * Await production unassignment using the selected item identity without deleting unrelated rows or replacing policy.
 * The consuming case must independently inspect persistence or public results to establish the outcome.
 */
export async function unassignPackingItem(itemId: string, profileId: string): Promise<void> {
    await packingController.getAssignmentAccessMapping().unassign({itemId}, profileId);
}

/**
 * Reload the actual Survey and submit the supplied numeric-choice answer map through its real replacement operation.
 * Provide the persisted Profile in the minimal Session contract; response validation, identity comparison and writes
 * remain production behavior.
 * The helper supplies no tally, fabricated ballot receipt or HTTP authentication evidence.
 */
export async function submitSurveyResponses(
    surveyId: string,
    profile: Profile,
    answers: Record<number, NonNullable<SurveyAnswer>>,
): Promise<void> {
    const survey = await surveyService.getSurveyById(surveyId);
    await submitResponses(survey!, {profile} as Request['session'], answers);
}

/**
 * Track one guarded schema initialization and creation of three independent real account/Profile actors.
 * Return the original tracked preparation promise so file hooks retain ownership until setup actually settles.
 * Individual scenarios still create their own resources; this helper cancels no SQL and introduces no synthetic
 * framework fixture parameters.
 */
export function prepareIntegrationProfileFixture() {
    return withIntegrationDatabaseFixture(

        /**
         * Initialize the selected guarded integration schema before persisting owner and two participant
         * accounts/Profiles.
         * Run all setup inside the shared tracked operation and return those exact saved actor references.
         * Native setup failures propagate through the original promise while drain hooks retain its full database
         * lifetime.
         */
        async function prepareActors() {

            // Keep schema reset and actor setup tracked while native hooks expose no
            // synthetic variadic fixture parameters to the framework's context parser.
            await initializeIntegrationDatabase();
            const owner = await persistIntegrationProfile();
            const participant = await persistIntegrationProfile();
            const secondParticipant = await persistIntegrationProfile();
            return {owner, participant, secondParticipant};
        })();
}
