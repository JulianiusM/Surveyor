import type {TestDriversListItemResult, TestPackingListItemResult, TestSurveyCombinationsResult} from '../../src/types/TestDomainTypes';
import type {SurveyAnswer} from '../../src/types/SurveyTypes';
import {Request} from 'express';
import {randomUUID} from 'node:crypto';
import * as activityController from '../../src/backend/controller/activityController';
import {assignActivityAssignmentRole} from '../../src/backend/modules/activity/slots';
import * as driversController from '../../src/backend/controller/driversController';
import * as eventController from '../../src/backend/controller/eventController';
import * as packingController from '../../src/backend/controller/packingController';
import * as surveyController from '../../src/backend/controller/surveyController';
import {submitResponses} from '../../src/backend/modules/survey';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {DriversItem} from '../../src/backend/modules/database/entities/drivers/DriversItem';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {SurveyCombination} from '../../src/backend/modules/database/entities/surveys/SurveyCombination';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {User} from '../../src/backend/modules/database/entities/user/User';
import * as driverService from '../../src/backend/modules/database/services/DriverService';
import * as eventService from '../../src/backend/modules/database/services/EventService';
import * as packingService from '../../src/backend/modules/database/services/PackingService';
import * as surveyService from '../../src/backend/modules/database/services/SurveyService';
import * as userService from '../../src/backend/modules/database/services/UserService';
import {WithRequired} from '../../src/types/UtilTypes';
import {
    createActivitySlotEntity,
    createDriversItemEntity,
    createPackingItemEntity,
    createProfileEntity,
    createUserEntity,
} from '../factories/integrationEntityFactory';

export async function persistIntegrationProfile(overrides: Partial<User> = {}): Promise<Profile> {
    const user = await AppDataSource.getRepository(User).save(createUserEntity(overrides));
    return await AppDataSource.getRepository(Profile).save(createProfileEntity(user));
}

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

export async function registerLocalAccount(label: string): Promise<WithRequired<Partial<User>, "email" | "id" | "username">> {
    const user = createUserEntity();
    const username = `${label}-${user.username}`;
    const email = `${label}-${user.email}`;
    const id = await userService.registerUser(username, user.name, 'initial-secret', email);
    return await userService.getUserById(id) ?? {email, id, username};
}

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

export async function createDriversListWithItem(ownerId: string): Promise<TestDriversListItemResult> {
    const list = driversController.preprocessCreate({title: 'Camp drivers', description: 'Shared rides'});
    const listId = await driversController.createEntity(ownerId, list);
    const persistedList = await driverService.getDriversListById(listId);
    await driversController.quickAddItem(
        persistedList!,
        createDriversItemEntity({title: 'Airport journey'}),
        {profile: {id: ownerId}} as never,
    );
    const [item] = await driverService.getDriversItems(listId);
    return [listId, item];
}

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

export async function registerEventAttendance(
    eventId: string,
    profile: Profile,
    body: Record<string, unknown>,
): Promise<void> {
    const event = await eventService.getEventById(eventId);
    await eventController.registerAttendance(event!, body, {session: {profile}} as Request);
}

export async function assignActivitySlot(itemId: string, profileId: string): Promise<void> {
    await assignActivityAssignmentRole(itemId, profileId);
}

export async function assignDriversItem(itemId: string, profileId: string): Promise<void> {
    await driversController.getAssignmentAccessMapping().assign({itemId}, profileId);
}

export async function unassignDriversItem(itemId: string, profileId: string): Promise<void> {
    await driversController.getAssignmentAccessMapping().unassign({itemId}, profileId);
}

export async function assignPackingItem(itemId: string, profileId: string): Promise<void> {
    await packingController.getAssignmentAccessMapping().assign({itemId}, profileId);
}

export async function unassignPackingItem(itemId: string, profileId: string): Promise<void> {
    await packingController.getAssignmentAccessMapping().unassign({itemId}, profileId);
}

export async function submitSurveyResponses(
    surveyId: string,
    profile: Profile,
    answers: Record<number, NonNullable<SurveyAnswer>>,
): Promise<void> {
    const survey = await surveyService.getSurveyById(surveyId);
    await submitResponses(survey!, {profile} as Request['session'], answers);
}
