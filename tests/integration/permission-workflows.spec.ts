import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {randomUUID} from 'node:crypto';

import * as activityController from '../../src/backend/controller/activityController';
import * as driversController from '../../src/backend/controller/driversController';
import * as entityAdminController from '../../src/backend/controller/entityAdminController';

import * as eventController from '../../src/backend/controller/eventController';
import * as packingController from '../../src/backend/controller/packingController';

import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {PERM} from '../../src/backend/modules/lib/permissions';
import * as activityService from '../../src/backend/modules/database/services/ActivityService';
import * as adminService from '../../src/backend/modules/database/services/EntityAdminService';

import * as surveyService from '../../src/backend/modules/database/services/SurveyService';

import {createActivityPlanWithSlot, createDriversListWithItem, createIntegrationEvent, createPackingListWithItem, persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase, withIntegrationDatabaseFixture} from '../support/database';

let owner: Profile;
let participant: Profile;
let secondParticipant: Profile;

async function prepareNativeIntegrationFixture(): Promise<void> {
    await initializeIntegrationDatabase();
    owner = await persistIntegrationProfile();
    participant = await persistIntegrationProfile();
    secondParticipant = await persistIntegrationProfile();
}
beforeAll(async () => { await withIntegrationDatabaseFixture(prepareNativeIntegrationFixture)(); });
beforeEach(drainIntegrationDatabaseFixtures);
afterEach(drainIntegrationDatabaseFixtures);

afterAll(async () => {
    await drainIntegrationDatabaseFixtures();
    await closeIntegrationDatabase();
});

describe('permission user stories', () => {
    it.each(['packing', 'drivers', 'event', 'activity'] as const)(
        '%s preserves administrator target and comparison rejection order', withIntegrationDatabaseFixture(async function retainsAdministratorAdmissionOrder(type) {
            // Use each public feature command and real persisted root. Activity's
            // direct path deliberately reviews comparison evidence before the profile;
            // the other roots retain their locked profile-first diagnostics.
            let entityId: string;
            if (type === 'packing') [entityId] = await createPackingListWithItem(owner.id);
            else if (type === 'drivers') [entityId] = await createDriversListWithItem(owner.id);
            else if (type === 'activity') entityId = await createActivityPlanWithSlot(owner.id);
            else entityId = await createIntegrationEvent(owner.id, 'Administrator admission order');
            const session = {profile: owner, auth: {user: owner.user!}};
            const commands = {
                packing: packingController.setPackingAdmin,
                drivers: driversController.setDriversAdmin,
                event: eventController.setEventAdmin,
                activity: activityController.setActivityAdmin,
            };
            const baselines = {
                packing: packingController.readPackingAdminBaseline,
                drivers: driversController.readDriversAdminBaseline,
                event: eventController.readEventAdminBaseline,
                activity: activityController.readActivityAdminBaseline,
            };
            expect((await baselines[type](entityId, participant.id, session)).mask).toBeNull();
            const missingProfile = randomUUID();
            await expect(baselines[type](entityId, missingProfile, session)).rejects.toMatchObject({status: 404});

            // A missing target and invalid comparison must not silently exchange
            // diagnostic precedence when the business owner moves between modules.
            await expect(commands[type](entityId, missingProfile, 0, session))
                .rejects.toMatchObject({status: type === 'activity' ? 428 : 404});
            await expect(commands[type](entityId, missingProfile, 0, session, 'stale-token'))
                .rejects.toMatchObject({status: type === 'activity' ? 412 : 404});
            expect(await adminService.getAdminGrant(type, entityId, missingProfile)).toBeNull();

            // Direct administration also retains profile-before-mask errors. No
            // rejected command may create an absent grant, including a zero grant.
            await expect(entityAdminController.updateAdmin(type, entityId, missingProfile, {}))
                .rejects.toThrow('Not Found');
            await expect(entityAdminController.updateAdmin(type, entityId, participant.id, {}))
                .rejects.toThrow('Either mask or perms must be provided');
            expect(await adminService.getAdminGrant(type, entityId, participant.id)).toBeNull();
        }),
    );

    it('delegates, lists, updates and revokes event administration while accepting an unchanged mask', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Permission workflow event');
        const viewAdmin = PERM.ACCESS_VIEW;
        await entityAdminController.addAdmin('event', eventId, {profileId: participant.id, mask: viewAdmin});
        expect(await adminService.getProfilePerms('event', eventId, participant.id)).toBe(viewAdmin);
        expect(await adminService.listAdmins('event', eventId)).toContainEqual(expect.objectContaining({profile: expect.objectContaining({id: participant.id})}));

        // Save without checkbox changes must preserve the same delegated row before
        // an actual upgrade. Reuse its persisted state instead of creating another event.
        await entityAdminController.updateAdmin('event', eventId, participant.id, {mask: viewAdmin});
        expect(await adminService.getProfilePerms('event', eventId, participant.id)).toBe(viewAdmin);
        expect(await adminService.isAdmin('event', eventId, participant.id)).toBe(true);
        await entityAdminController.updateAdmin('event', eventId, participant.id, {mask: viewAdmin | PERM.ACCESS_ADMIN});
        expect(await adminService.getProfilePerms('event', eventId, participant.id)).toBe(viewAdmin | PERM.ACCESS_ADMIN);

        // Match the original revocation fixture's exact administrator-only mask.
        // Both membership and permission-filtered discovery must forget this row.
        const adminMask = PERM.ACCESS_ADMIN;
        await entityAdminController.updateAdmin('event', eventId, participant.id, {mask: adminMask});
        expect(await adminService.getProfilePerms('event', eventId, participant.id)).toBe(adminMask);
        expect(await adminService.getIds('event', participant.id, PERM.ACCESS_ADMIN)).toContain(eventId);

        await entityAdminController.removeAdmin('event', eventId, participant.id);
        expect(await adminService.isAdmin('event', eventId, participant.id)).toBe(false);
        expect(await adminService.getIds('event', participant.id, PERM.ACCESS_ADMIN)).not.toContain(eventId);
    }));

    it('keeps permissions isolated between entities', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Permission workflow event');
        const viewAdmin = PERM.ACCESS_VIEW;
        await entityAdminController.addAdmin('event', eventId, {profileId: participant.id, mask: viewAdmin});

        const otherEventId = await createIntegrationEvent(owner.id, 'Permission isolation event');
        expect(await adminService.getProfilePerms('event', otherEventId, participant.id)).toBe(0);
    }));

    it('persists all audience keys through unchanged, sparse update and explicit zero stages', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Audience permission lifecycle');
        const body = {defaultPerms: {public: ['ACCESS_VIEW'], authenticated: ['ACCESS_CREATE'],
                guest: ['ACCESS_VIEW'], participant: ['ACCESS_VIEW']}};
        const original = {public: PERM.ACCESS_VIEW, authenticated: PERM.ACCESS_CREATE,
            guest: PERM.ACCESS_VIEW, participant: PERM.ACCESS_VIEW};
        await eventController.updateSettings(eventId, body);
        expect(await adminService.getDefaultPerms('event', eventId)).toEqual(original);
        await eventController.updateSettings(eventId, body);
        expect(await adminService.getDefaultPerms('event', eventId)).toEqual(original);
        await eventController.updateSettings(eventId, {defaultPerms: {public: ['ACCESS_VIEW', 'ACCESS_REGISTRATION']}});
        expect(await adminService.getDefaultPerms('event', eventId)).toEqual({...original,
            public: PERM.ACCESS_VIEW | PERM.ACCESS_REGISTRATION});
        await eventController.updateSettings(eventId, {defaultPerms: {public: []}});
        expect(await adminService.getDefaultPerms('event', eventId)).toEqual({...original, public: 0});
    }));

    it('finds only entities matching the requested permission mask', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Permission workflow event');
        const viewAdmin = PERM.ACCESS_VIEW;
        await entityAdminController.addAdmin('event', eventId, {profileId: participant.id, mask: viewAdmin});

        expect(await adminService.getIds('event', participant.id, PERM.ACCESS_VIEW)).toContain(eventId);
        expect(await adminService.getIds('event', participant.id, PERM.ACCESS_ADMIN)).not.toContain(eventId);
    }));

    it('includes owned and delegated activity plans in management', withIntegrationDatabaseFixture(async () => {

        const planId = await activityService.createActivityPlanTx(owner.id, 'Delegated activity', 'Shared', '2027-06-01', '2027-06-03', []);
        await entityAdminController.addAdmin('activity', planId, {profileId: participant.id, mask: PERM.ACCESS_ADMIN});
        expect((await activityService.getManagedPlans(participant.id)).map((plan) => plan.id)).toContain(planId);
    }));

    it('persists audience permissions under a survey resource type', withIntegrationDatabaseFixture(async () => {
        // Retain the polymorphic storage boundary formerly checked by the general
        // service suite. Packing and Drivers management remain in their own workflows.
        const surveyId = await surveyService.createSurveyTx(owner.id, 'Shared survey', 'Visibility', [
            {weekday: 'WED', week: '3'},
        ]);
        await adminService.updatePerms('survey', surveyId, {
            public: PERM.ACCESS_VIEW, authenticated: PERM.ACCESS_VIEW | PERM.ITEM_ADD,
        });
        expect(await adminService.getDefaultPerms('survey', surveyId)).toEqual({
            public: PERM.ACCESS_VIEW, authenticated: PERM.ACCESS_VIEW | PERM.ITEM_ADD,
        });
    }));

});
