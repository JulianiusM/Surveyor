/**
 * Exercises persisted legacy administrator and audience-default workflows through actual feature and DBAL owners.
 * Shared account/Profile actors use per-case roots across Packing, Drivers, Event, Activity and Survey.
 * Cases protect missing-target/comparison diagnostic order, delegated grant lifecycle, root isolation,
 * sparse named audience updates and permission-filtered discovery. Survey is a genuine polymorphic
 * storage witness without asserting that its native feature has a general administrator UI. These are
 * direct operation/database tests, without HTTP/session-store or normalized-policy activation claims.
 * Tracked scenarios and drain hooks retain unfinished SQL before closing this file's guarded fixture.
 */

import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {randomUUID} from 'node:crypto';

import * as activityController from '../../src/backend/controller/activityController';
import * as driversController from '../../src/backend/controller/driversController';
import * as entityAdminController from '../../src/backend/controller/entity/access';

import * as eventController from '../../src/backend/controller/eventController';
import * as packingController from '../../src/backend/controller/packingController';

import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {PERM} from '../../src/backend/modules/lib/permissions';
import * as activityService from '../../src/backend/modules/database/services/ActivityService';
import * as adminService from '../../src/backend/modules/database/services/EntityAdminService';

import * as surveyService from '../../src/backend/modules/database/services/SurveyService';

import {
    createActivityPlanWithSlot, createDriversListWithItem, createIntegrationEvent, createPackingListWithItem,
    persistIntegrationProfile, prepareIntegrationProfileFixture,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let participant: Profile;
let secondParticipant: Profile;

beforeAll(

    /**
     * Prepare the shared guarded schema and persist three independent account/Profile actors for this file.
     * The common keyword owns tracked database setup; later cases allocate their own roots and grant rows.
     * No expected permission projection or mutable Session is shared, and setup failures keep their real outcome.
     */
    async function prepareWorkflowActors() {
        ({owner, participant, secondParticipant} = await prepareIntegrationProfileFixture());
    });
beforeEach(drainIntegrationDatabaseFixtures);
afterEach(drainIntegrationDatabaseFixtures);

afterAll(

    /**
     * Drain every registered legacy permission scenario before closing the integration datasource.
     * Retain actual SQL completion and original case failures rather than cancelling work at a deadline.
     * This hook starts no new schema reset, permission write or automatic repair attempt.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();
        await closeIntegrationDatabase();
    });

/**
 * Register active legacy permission user stories across real Event, Packing, Activity and Survey roots.
 * Cases persist administrator masks and audience defaults, then inspect delegation, sparse updates, revocation
 * and resource-scoped management discovery through the existing service/controller owners.
 * The group defines tests over guarded fixtures and does not activate or populate normalized permission authority.
 */
describe('permission user stories', () => {
    it.each(['packing', 'drivers', 'event', 'activity'] as const)(
        '%s preserves administrator target and comparison rejection order', withIntegrationDatabaseFixture(

            /**
             * For each real host, use its public administrator command and target-specific baseline on persisted roots.
             * Absent Profiles and missing/stale comparison evidence retain Activity's review-first versus other hosts'
             * Profile-first diagnostics. Native direct administration separately checks Profile before a missing mask.
             * Reload grants after every rejection so no missing target or rejected zero command creates a row.
             */
            async function retainsAdministratorAdmissionOrder(type) {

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

    /**
     * Persist a real Event grant and inspect both individual-mask and roster reads.
     * Saving the same mask retains the delegated row before upgrades and the exact administrator-only mask.
     * Native revocation must remove membership and permission-filtered discovery for that same actual Event.
     */
    it('delegates, lists, updates and revokes event administration while accepting an unchanged mask', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Permission workflow event');
        const viewAdmin = PERM.ACCESS_VIEW;

        // Create and reload the actual delegated grant before comparing unchanged Save and later revocation.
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

    /**
     * Grant one Profile a real Event view bit, then create a second independent Event.
     * The second root's individual permission must remain zero rather than borrowing the first grant.
     * Both use actual DBAL persistence; no shared test permission map stands in for root isolation.
     */
    it('keeps permissions isolated between entities', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Permission workflow event');
        const viewAdmin = PERM.ACCESS_VIEW;
        await entityAdminController.addAdmin('event', eventId, {profileId: participant.id, mask: viewAdmin});

        // A separate root must not inherit another root's individual administrator assignment.
        const otherEventId = await createIntegrationEvent(owner.id, 'Permission isolation event');
        expect(await adminService.getProfilePerms('event', otherEventId, participant.id)).toBe(0);
    }));

    /**
     * Save all four named legacy audience selections through the actual Event settings collector.
     * Repeat unchanged input, then change only public and explicitly clear it with an empty selection.
     * Reload exact masks after every stage so omitted audiences remain intact and zero is distinct from omission.
     */
    it('persists all audience keys through unchanged, sparse update and explicit zero stages', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Audience permission lifecycle');
        const body = {defaultPerms: {public: ['ACCESS_VIEW'], authenticated: ['ACCESS_CREATE'],
                guest: ['ACCESS_VIEW'], participant: ['ACCESS_VIEW']}};
        const original = {public: PERM.ACCESS_VIEW, authenticated: PERM.ACCESS_CREATE,
            guest: PERM.ACCESS_VIEW, participant: PERM.ACCESS_VIEW};

        // Keep every audience's independently expected mask while exercising unchanged, sparse and explicit-empty inputs.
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

    /**
     * Persist one view-only Event grant and query actual DBAL discovery with two different required masks.
     * The view query includes that root while the administrator query excludes it.
     * The expected bits are explicit fixture values, independent of the discovery implementation's result.
     */
    it('finds only entities matching the requested permission mask', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Permission workflow event');
        const viewAdmin = PERM.ACCESS_VIEW;
        await entityAdminController.addAdmin('event', eventId, {profileId: participant.id, mask: viewAdmin});

        expect(await adminService.getIds('event', participant.id, PERM.ACCESS_VIEW)).toContain(eventId);
        expect(await adminService.getIds('event', participant.id, PERM.ACCESS_ADMIN)).not.toContain(eventId);
    }));

    /**
     * Create a real Activity plan and delegate ACCESS_ADMIN to a nonowner account/Profile.
     * Read the actual managed-plan collection for that delegate and require the saved plan ID.
     * This protects delegated management discovery without treating the delegated row as resource ownership.
     */
    it('includes owned and delegated activity plans in management', withIntegrationDatabaseFixture(async () => {

        const planId = await activityService.createActivityPlanTx(owner.id, 'Delegated activity', 'Shared', '2027-06-01', '2027-06-03', []);
        await entityAdminController.addAdmin('activity', planId, {profileId: participant.id, mask: PERM.ACCESS_ADMIN});
        expect((await activityService.getManagedPlans(participant.id)).map((plan) => plan.id)).toContain(planId);
    }));

    /**
     * Create a real Survey with a recurring choice outside the legacy list/activity fixture hosts.
     * Persist distinct public and authenticated masks through polymorphic audience storage and reload them exactly.
     * This is a storage contract witness; it neither grants a Survey administrator workflow nor activates
     * prepared normalized authorization for Survey reads.
     */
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
