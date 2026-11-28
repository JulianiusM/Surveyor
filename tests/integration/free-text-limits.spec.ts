/**
 * Exercises long Unicode prose through actual Event, Activity and list input/persistence owners on the guarded schema.
 * Repository fixtures check short, null and long values in six inherited storage fields.
 * Native content journeys exercise the independent text, note and title limits.
 */

import type {FreeTextLimitsItemsEntityItem} from '../../src/types/tests/TestDomainTypes';
import {Request} from 'express';
import {randomUUID} from 'node:crypto';
import {afterAll, beforeAll, describe, expect, it, afterEach} from 'vitest';
afterEach(drainIntegrationDatabaseFixtures);
import * as activityController from '../../src/backend/controller/activityController';
import * as driversController from '../../src/backend/controller/lists/drivers';
import * as eventController from '../../src/backend/controller/event/event';
import * as packingController from '../../src/backend/controller/lists/packing';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {ActivityRole} from '../../src/backend/modules/database/entities/activity/ActivityRole';
import {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import {DriversItem} from '../../src/backend/modules/database/entities/drivers/DriversItem';
import {EventRegistrationDietary} from '../../src/backend/modules/database/entities/event/EventRegistrationDietary';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {SurveyCombination} from '../../src/backend/modules/database/entities/surveys/SurveyCombination';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as activityService from '../../src/backend/modules/database/services/activity/ActivityService';
import * as driverService from '../../src/backend/modules/database/services/lists/DriverService';
import {getListSnapshotRoot} from '../../src/backend/modules/database/services/lists/ListService';
import * as eventService from '../../src/backend/modules/database/services/event/EventService';
import * as packingService from '../../src/backend/modules/database/services/lists/PackingService';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {readPermissionEventMetadata, saveCurrentPermissionEventMetadata} from '../../src/backend/modules/event/management/metadata';
import {createActivitySlotEntity} from '../factories/integrationEntityFactory';
import {
    createActivityPlanWithSlot, createDriversListWithItem, createIntegrationEvent, createPackingListWithItem,
    createSurveyWithCombinations, persistIntegrationPermissionSession, persistIntegrationProfile, registerEventAttendance,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, initializeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';
import {createTextField, updateTextField} from '../../src/backend/modules/activity/participation/text';

let owner: Profile;

// Includes multiline prose, non-ASCII characters, and supplementary Unicode characters.
const description = 'Plan 食 🥜\n'.repeat(1600);
const notes = 'Allergies: ä 食 🥜\n'.repeat(250).slice(0, 4000);

/** Track schema initialization and one saved owner before the content and persistence cases start. */
beforeAll(async () => {
    await drainIntegrationDatabaseFixtures();

    /** Rebuild the guarded disposable schema and save the shared owner; setup failure propagates through the tracked promise. */
    await withIntegrationDatabaseFixture(async function prepareOwnedFixture() {
        await initializeIntegrationDatabase();
        owner = await persistIntegrationProfile();

    })();
});

/** Await registered SQL/cleanup before closing the shared datasource; draining does not change a failed case's verdict. */
afterAll(async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

/** Register storage and native content cases against the actual entity schema. */
describe('long free-text persistence and validation', () => {

    /** Read existing short and null values, then save long Unicode text in the six inherited fields. */
    it('stores short, null, and long content in inherited description and dietary columns', withIntegrationDatabaseFixture(async () => {

        // Save real feature rows and keep their initial descriptions for the persistence check.
        const planId = await createActivityPlanWithSlot(owner.id);
        const [slot] = await activityService.getActivitySlotsFlat(planId);
        const [role] = await activityService.ensureRoleId(planId, 'Preparation', false);
        const [, driver] = await createDriversListWithItem(owner.id);
        const [, packing] = await createPackingListWithItem(owner.id);
        const [, combinations] = await createSurveyWithCombinations(owner.id);
        const items: FreeTextLimitsItemsEntityItem[] = [
            {entity: ActivityRole, item: role},
            {entity: ActivitySlot, item: slot},
            {entity: DriversItem, item: driver},
            {entity: PackingItem, item: packing},
            {entity: SurveyCombination, item: combinations[0]},
        ];
        const originalDescriptions = items.map(({item}) => item.description ?? null);

        // Dietary ALLERGIES and MEAT provide independent short-text and null-value cases.
        const eventId = await createIntegrationEvent(owner.id, 'Dietary text storage');
        await registerEventAttendance(eventId, owner, {
            arrivalDate: '2027-06-01', departureDate: '2027-06-03',
            dietary: ['MEAT', 'ALLERGIES'], allergyNotes: 'Peanuts',
        });
        const registration = (await eventService.getRegistrationFor(owner.id, eventId))!;
        const allergy = registration.dietaryChoices.find(choice => choice.choice === 'ALLERGIES')!;
        const dietaryRepo = AppDataSource.getRepository(EventRegistrationDietary);
        const runner = AppDataSource.createQueryRunner();
        try {

            // Reload the initial values through the same repositories that will save the longer text.
            for (const [index, {entity, item}] of items.entries()) {
                const repo = AppDataSource.getRepository(entity);
                expect((await repo.findOneByOrFail({id: item.id})).description).toBe(originalDescriptions[index]);
            }
            expect((await dietaryRepo.findOneByOrFail({id: allergy.id})).additionalInfo).toBe('Peanuts');
            expect((await dietaryRepo.findOneByOrFail({id: registration.dietaryChoices.find(choice => choice.choice === 'MEAT')!.id})).additionalInfo).toBeNull();

            // Verify long text round-trips without widening the independent title fields.
            await dietaryRepo.update(allergy.id, {additionalInfo: notes});
            expect((await dietaryRepo.findOneByOrFail({id: allergy.id})).additionalInfo).toBe(notes);
            for (const {entity, item} of items) {
                const repo = AppDataSource.getRepository(entity);
                await repo.update(item.id, {description});
                expect((await repo.findOneByOrFail({id: item.id})).description).toBe(description);
                const table = await runner.getTable(repo.metadata.tableName);
                expect(table?.findColumnByName('title')?.length).toBe('255');
            }
        } finally {
            await runner.release();
        }
    }), 120_000);

    /** Create/edit long Event descriptions and save both dietary note families through native operations.
     * Reload exact Unicode content and reject above-limit descriptions/notes at their real input owners. */
    it('creates and edits long event descriptions and saves allergy details and comments without truncation', withIntegrationDatabaseFixture(async () => {
        const body = {
            title: 'Detailed event', description,
            startDate: '2027-06-01', endDate: '2027-06-03',
            requireDietaryInfo: 'on', allowDietComment: 'on',
        };
        const eventId = await eventController.createEntity(owner.id, {
            ...eventController.preprocessCreate(body),
            title: body.title, startDate: body.startDate, endDate: body.endDate,
        });
        let event = (await eventService.getEventById(eventId))!;
        expect(event.description).toBe(description);
        expect(() => eventController.preprocessCreate({...body, description: 'x'.repeat(16001)})).toThrow();
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const baseline = await readPermissionEventMetadata(eventId, admission);
        const edited = 'Updated!!\n' + description.slice(10);
        const metadata = await saveCurrentPermissionEventMetadata(eventId, {description: edited}, baseline.editToken, admission);
        event = (await eventService.getEventById(eventId))!;
        expect(event.description).toBe(edited);
        expect(() => saveCurrentPermissionEventMetadata(eventId, {description: 'x'.repeat(16001)}, metadata.editToken, admission))
            .toThrow(expect.objectContaining({status: 400, cause: 'EVENT_DESCRIPTION_TOO_LONG'}));


        // Registration note limits are independent of the wider root description contract.
        const attendance = {
            arrivalDate: '2027-06-01', departureDate: '2027-06-03',
            dietary: ['MEAT', 'ALLERGIES', 'COMMENT'], allergyNotes: notes, dietComment: notes,
        };
        await registerEventAttendance(eventId, owner, attendance);
        const registration = (await eventService.getRegistrationFor(owner.id, eventId))!;
        for (const choice of ['ALLERGIES', 'COMMENT']) {
            expect(registration.dietaryChoices.find(dietary => dietary.choice === choice)?.additionalInfo).toBe(notes.trim());
        }
        for (const field of ['allergyNotes', 'dietComment']) {
            await expect(eventController.registerAttendance(event, {...attendance, [field]: 'x'.repeat(4001)}, {
                session: {profile: owner},
            } as Request)).rejects.toThrow();
        }
    }));

    /** Persist long root/slot descriptions and create/edit shared information through the actual Activity owners.
     * Exact text survives reload, while independent description/text bounds and the shorter title limit reject oversized input. */
    it('creates and edits long activity descriptions and shared text while retaining short titles', withIntegrationDatabaseFixture(async () => {
        const slot = createActivitySlotEntity({id: randomUUID(), description, day: '2027-06-01'});
        const body = {
            title: 'Detailed activity plan', description,
            startDate: '2027-06-01', endDate: '2027-06-03',
            slots: JSON.stringify({'2027-06-01': [slot]}),
        };
        const planId = await activityController.createEntity(owner.id, activityController.preprocessCreate(body));
        expect((await activityService.getActivityPlanById(planId))?.description).toBe(description);
        expect((await activityService.getActivitySlotsFlat(planId))[0].description).toBe(description);
        expect(() => activityController.preprocessCreate({...body, description: 'x'.repeat(16001)})).toThrow();
        await activityController.updateDescription(planId, {description});
        await expect(activityController.updateDescription(planId, {description: 'x'.repeat(16001)})).rejects.toThrow();


        // The adopted shared-text feature enforces its own raw lengths, independently of root/slot storage widening.
        const field = await createTextField(planId, {title: 'Preparation', text: description});
        expect((await activityService.getActivityPlanTextFieldById(field.id))?.text).toBe(description);
        const edited = 'Updated!!\n' + description.slice(10);
        await updateTextField(planId, field.id, {text: edited});
        expect((await activityService.getActivityPlanTextFieldById(field.id))?.text).toBe(edited);
        await expect(createTextField(planId, {title: 'Notes', text: 'x'.repeat(16001)})).rejects.toThrow('Text too long');
        await expect(updateTextField(planId, field.id, {text: 'x'.repeat(16001)})).rejects.toThrow('Text too long');
        await expect(createTextField(planId, {title: 'x'.repeat(256), text: ''})).rejects.toThrow('Title too long');
    }));

    /** Submit the same long description through both list adapters and reload each actual root.
     * Their admitted shared metadata path must preserve Unicode prose and reject the existing upper bound. */
    it('edits long driver and packing list descriptions through their controllers', withIntegrationDatabaseFixture(async () => {
        const [driversId] = await createDriversListWithItem(owner.id);
        const [packingId] = await createPackingListWithItem(owner.id);
        await driversController.updateDescription(driversId, {description});
        await packingController.updateDescription(packingId, {description});
        expect((await getListSnapshotRoot('drivers', driversId))?.description).toBe(description);
        expect((await getListSnapshotRoot('packing', packingId))?.description).toBe(description);
        await expect(driversController.updateDescription(driversId, {description: 'x'.repeat(16001)})).rejects.toThrow();
        await expect(packingController.updateDescription(packingId, {description: 'x'.repeat(16001)})).rejects.toThrow();
    }));
});
