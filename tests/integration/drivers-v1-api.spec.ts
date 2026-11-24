
/**
 * Exercises versioned Drivers feature operations with real persistence, generated DTO validation and native projection comparison.
 * Direct controller calls cover response preparation before commit, field/whole-set comparisons, scoped
 * passenger mutations, current grants, public method baselines, privacy and shared lifecycle adapters.
 * One schema/account setup supports an ordinary shared item cohort; list-wide/destructive/linked cases
 * create private roots. Actual deletion and drain ownership isolate retained work without repository mocks.
 * These tests invoke production operation seams directly rather than sending HTTP, hydrating a browser
 * or certifying normalized permission activation; native over-capacity assignment retention remains intentional.
 */

import type {DriversCreateInputContract} from '../../src/types/shared/ApiSchemas';
import {afterAll, beforeAll, describe, expect, it, afterEach} from 'vitest';
afterEach(drainIntegrationDatabaseFixtures);
import * as drivers from '../../src/backend/controller/driversController';
import {readPreparedEntityAccess, readPreparedPermissionAssociation, reviewPreparedPermissionAssociation,
    savePreparedPermissionAssociation, searchPreparedPermissionProfiles} from '../../src/backend/controller/entity/access';

import {archiveEntity} from '../../src/backend/modules/entityArchival';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {DriversAssignment} from '../../src/backend/modules/database/entities/drivers/DriversAssignment';
import {DriversList} from '../../src/backend/modules/database/entities/drivers/DriversList';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as adminService from '../../src/backend/modules/database/services/EntityAdminService';
import * as driverService from '../../src/backend/modules/database/services/DriverService';
import * as eventService from '../../src/backend/modules/database/services/EventService';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {PERM} from '../../src/backend/modules/lib/permissions';
import {readPermissionListActionView} from '../../src/backend/modules/lists/reading';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';

import type {ApiActor} from '../../src/types/server/ApiServerTypes';
import type {SessionLike} from '../../src/types/server/PermissionTypes';
import {createApiRequest} from '../factories/apiActionFactory';
import {createIntegrationEvent, persistIntegrationPermissionSession, persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, initializeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let passenger: Profile;
let other: Profile;

/**
 * Project the supplied persisted account-owned Profile into the SessionLike fields read by Drivers operations.
 * Retain that exact Profile and its existing User relation without creating authentication, cookies or
 * a mutable Session store. Production operations still admit the actor and current grants; malformed
 * fixtures are not repaired or silently assigned another Profile by this helper.
 */
function actor(profile: Profile): SessionLike { return {profile, auth: {user: profile.user!}}; }

/**
 * Build a fresh named generated Drivers creation input with the supplied nullable Event association.
 * Keep fixed title/description and explicit public view/add defaults while all other audience masks
 * start at zero. This is test input only, with no persistence or authority calculation; the actual
 * creation operation validates association/account admission and stores its own resulting resource.
 */
function creation(eventId: string | null = null): DriversCreateInputContract {
    return {title: 'Shared journeys', description: 'Airport and station', eventId,
        defaultPermissions: {public: PERM.ACCESS_VIEW | PERM.ITEM_ADD, guest: 0, authenticated: 0, participant: 0}};
}

/**
 * Create a real Drivers root for owner using the generated input factory and optional Event ID.
 * Invoke the actual versioned creation operation without an uploaded image and return its saved ID.
 * No datasource or repository is substituted and production admission/transaction failures propagate;
 * callers choose private root lifetime versus the separate shared ordinary-item cohort.
 */
async function fixture(eventId: string | null = null): Promise<string> {
    return (await drivers.createDriversList(creation(eventId), undefined, actor(owner))).id;
}

let sharedItemList: string | undefined;

/**
 * Reuse one ordinary-item root while clearing its rides and the two test passengers' local admin entries.
 * Actual native item deletion removes persisted assignment rows; new ride UUIDs prevent retained
 * polymorphic item grants from selecting a later ride. Return the same root without resetting all
 * schema/data, so list-wide, destructive and Event-linked cases must keep their own private fixtures.
 */
async function itemFixture(): Promise<string> {
    const id = sharedItemList ??= await fixture();

    // Real item deletion retires memberships; unrelated old UUID-scoped grants cannot select newly created rides.
    for (const item of await driverService.getDriversItems(id)) await driverService.deleteDriversItem(item.id);

    // Reset only these two test actors' root-level delegation, preserving the cohort's owner and ordinary defaults.
    for (const profile of [passenger, other]) await adminService.removeAdmin('drivers', id, profile.id);
    return id;
}

/**
 * Create one real ride for id using the supplied offering Profile, description and passenger capacity.
 * Default to the prepared owner, Airport pickup and two places, using the Profile name as the submitted
 * ride title and the actor helper for the existing account branch. Return the saved item ID; production
 * item admission, persistence and failures remain with the feature operation rather than this fixture.
 */
async function offer(id: string, profile: Profile = owner, description = 'Airport pickup', capacity = 2): Promise<string> {
    return (await drivers.createDriversItem(id, {title: profile.name, description, maxAssignees: capacity}, actor(profile))).id;
}

beforeAll(

    /**
     * Drain earlier tracked work before invoking this file's named schema/account preparation fixture.
     * Await the original tracked promise under the existing hook budget; no timeout extension, SQL retry
     * or replacement repository is introduced. This hook creates the shared actor basis only, leaving
     * ordinary/private resource allocation and all behavior assertions inside their individual cases.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();
        await withIntegrationDatabaseFixture(

            /**
             * Initialize the guarded integration schema and persist three named independent account/Profile actors.
             * Run inside the existing tracked fixture lifetime so outer setup/teardown waits for SQL settlement.
             * No Drivers root, query result or application actor context is primed here; cases construct those
             * through their actual operations, and setup failures keep their native framework verdict.
             */
            async function prepareOwnedFixture() {
                await initializeIntegrationDatabase();
                owner = await persistIntegrationProfile({name: 'Journey owner'});
                passenger = await persistIntegrationProfile({name: 'Journey passenger'});
                other = await persistIntegrationProfile({name: 'Second passenger'});

            })();
    }, 120_000);

afterAll(

    /**
     * Drain every tracked Drivers fixture operation before closing the integration datasource.
     * The connection lifetime remains owned through actual SQL cleanup/settlement after success or failure.
     * This neither cancels native work nor marks a timed-out case passed, and it performs no new schema
     * reset or broad filesystem cleanup.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();
        await closeIntegrationDatabase();
    });

/**
 * Register real Drivers operation scenarios for generated projections, comparison-bound edits and native behavior parity.
 * The cases create their own persisted lists and rides under the file's prepared account actors, then exercise
 * sharing, capacity, assignment, lifecycle and controlled response-preparation failures through real operations.
 * This definition installs tests only; database setup/draining remains in the surrounding hooks and no HTTP middleware is run.
 */
describe('versioned Drivers production operations', () => {

    /**
     * Throw from actual metadata/description completion callbacks only after observing their provisional readbacks.
     * Require the original sentinel rejection and independently reload unchanged title, description and baseline.
     * These assertions protect precommit response preparation with real transactions, not HTTP transport failure after commit.
     */
    it('keeps metadata and description response preparation inside their existing transaction', withIntegrationDatabaseFixture(async () => {
        const id = await itemFixture();
        const session = actor(owner);
        const metadata = await drivers.readDriversMetadata(id, session);
        const failure = new Error('Controlled metadata preparation failure');

        // The real callback observes the saved readback before throwing. The
        // surrounding production transaction must still roll back that write.
        await expect(drivers.patchDriversMetadata(id, {title: 'Uncommitted title'}, metadata.etag, session,

            /**
             * Observe the real metadata transaction's prepared readback and deliberately reject before completion.
             * Require the submitted uncommitted title in result, then throw the exact case-owned sentinel.
             * The enclosing assertions reload persistence to prove rollback; this callback supplies no alternative
             * mutation, response or database implementation.
             */
            result => {
                expect(result.data.values.title).toBe('Uncommitted title');
                throw failure;
            })).rejects.toBe(failure);
        expect(await driverService.getDriversListById(id)).toMatchObject({title: 'Shared journeys'});

        const description = await drivers.readDriversDescription(id, session);
        await expect(drivers.patchDriversDescription(id, {description: 'Uncommitted description'}, description.editToken, session,

            /**
             * Observe the production description readback while its real write transaction is still provisional.
             * Require the uncommitted text and throw the same controlled sentinel used by the case.
             * Subsequent native reads must retain the earlier description and baseline, establishing rollback
             * rather than merely asserting that response preparation rejected.
             */
            result => {
                expect(result.description).toBe('Uncommitted description');
                throw failure;
            })).rejects.toBe(failure);
        expect(await driverService.getDriversListById(id)).toMatchObject({description: 'Airport and station'});
        expect(await drivers.readDriversDescription(id, session)).toEqual(description);
    }));

    /**
     * Compare root count around a forbidden destination selection and unauthenticated creation attempt.
     * Then create an admitted root and compare saved ownership/default masks plus its empty versioned view.
     * Generated input shape and native persistence stay real; rejected input must not leave an orphan list.
     */
    it('creates with native sharing defaults and rejects unauthorized event selection before persistence', withIntegrationDatabaseFixture(async () => {
        const before = await AppDataSource.getRepository(DriversList).count();
        const forbidden = await createIntegrationEvent(other.id, 'Private destination');
        await expect(drivers.createDriversList(creation(forbidden), undefined, actor(owner))).rejects.toMatchObject({status: 403});
        expect(await AppDataSource.getRepository(DriversList).count()).toBe(before);
        await expect(drivers.createDriversList(creation(), undefined, {})).rejects.toMatchObject({status: 401});

        const id = await fixture();
        expect(await driverService.getDriversListById(id)).toMatchObject({ownerId: owner.id, title: 'Shared journeys'});
        expect(await adminService.getDefaultPerms('drivers', id)).toEqual(creation().defaultPermissions);
        expect((await drivers.readDriversList(id, actor(owner))).data.items).toEqual([]);
    }));

    /**
     * Reject real creation and assignment completion seams after their provisional work has run.
     * Require no new root/default-policy effects and no saved passenger or count after the failures.
     * This checks atomic persistence rollback independently of the thrown response error, without replaying either command.
     */
    it('rolls back new adapter creation and assignment when declared response preparation fails', withIntegrationDatabaseFixture(async () => {
        const before = await AppDataSource.getRepository(DriversList).count();
        let createdId: string | undefined;
        await expect(drivers.createDriversList(creation(), undefined, actor(owner),

            /**
             * Capture the actual provisional created ID, then reject the operation's response preparation boundary.
             * Throw the case's controlled failure before transaction completion without creating a substitute result.
             * The surrounding repository/default-policy assertions require all new resource effects to roll back,
             * so a rejected callback alone cannot satisfy the scenario.
             */
            result => {

                // This is the adapter's real completion seam. A failed generated
                // response check must still be able to roll back its shared writes.
                createdId = result.id;
                throw new Error('Creation response cannot be prepared');
            })).rejects.toThrow('Creation response cannot be prepared');
        expect(createdId).toBeTruthy();
        expect(await AppDataSource.getRepository(DriversList).count()).toBe(before);
        expect(await adminService.getDefaultPerms('drivers', createdId!)).toEqual({});

        const id = await itemFixture();
        const itemId = await offer(id);
        await expect(drivers.setDriversSelfAssignment(id, itemId, true, actor(passenger),

            /**
             * Reject the actual self-assignment response preparation before its shared transaction can commit.
             * Throw a controlled error without changing membership or manufacturing a response body.
             * The enclosing native assignment/count reads must show no saved passenger, protecting atomic
             * rollback at this real completion seam rather than a mocked persistence call.
             */
            () => {
                throw new Error('Assignment response cannot be prepared');
            })).rejects.toThrow('Assignment response cannot be prepared');
        expect(await driverService.getDriversAssignments(id, passenger.id)).toEqual([]);
        expect((await drivers.readDriversList(id, actor(owner))).data.items[0].assignedCount).toBe(0);
    }));

    /**
     * Offer two real rides from one Profile and assign overlapping passengers to establish independent literal counter expectations.
     * Compare generated view validity and the actual native controller projection over those same rows.
     * Require stable ride IDs/order while excluding private account/Profile data and unrelated Packing fields from the public result.
     */
    it('keeps offering profiles, passenger places and distinct summary counts separate across multiple rides', withIntegrationDatabaseFixture(async () => {
        const id = await itemFixture();
        const first = await offer(id);
        const second = await offer(id, owner, 'Station pickup');
        let view = (await drivers.readDriversList(id, actor(owner))).data;
        expect(view.items.map(item => item.driverName)).toEqual([owner.name, owner.name]);
        expect(view.items.map(item => item.assignedCount)).toEqual([0, 0]);
        expect(view.counters).toEqual({participants: 0, open: 2, empty: 2});

        await drivers.setDriversSelfAssignment(id, first, true, actor(passenger));
        await drivers.setDriversSelfAssignment(id, second, true, actor(passenger));
        view = (await drivers.readDriversList(id, actor(passenger))).data;
        expect(view.items.every(item => item.selfAssigned)).toBe(true);
        expect(view.counters).toEqual({participants: 1, open: 2, empty: 0});
        await drivers.setDriversSelfAssignment(id, first, true, actor(other));
        view = (await drivers.readDriversList(id, actor(owner))).data;
        expect(view.counters).toEqual({participants: 2, open: 1, empty: 0});
        expect(view.items.find(item => item.id === first)?.assignedCount).toBe(2);
        expect(contractValidator('DriversListView')(view)).toBe(true);

        // The native controller is the counter oracle, using the same persisted
        // rows and actor rather than a second formula in the migration tests.
        const native = await drivers.fetchForView((await driverService.getDriversListById(id))!,
            createApiRequest({profileId: owner.id}));
        expect(view.counters).toEqual(native.counters);
        expect(view.items.map(item => item.id)).toEqual(native.items.map(item => item.id));
        for (const hidden of ['ownerId', 'profileId', 'email', 'password', owner.id, passenger.id]) {
            expect(JSON.stringify(view)).not.toContain(hidden);
        }
        expect(JSON.stringify(view)).not.toMatch(/requiredByAll|packed/iu);
    }));

    /**
     * Race two real actors for one remaining place, requiring one fulfillment, one capacity conflict and one persisted assignment.
     * Repeat the winner's assignment to protect idempotence even when full, then remove it and inspect storage.
     * The scenario uses native concurrent operations and final rows rather than repository-call counts or a test capacity formula.
     */
    it('keeps idempotent assignment before capacity and serializes the final passenger place', withIntegrationDatabaseFixture(async () => {
        const id = await itemFixture();
        const itemId = await offer(id, owner, 'One passenger place', 1);
        const outcomes = await Promise.allSettled([
            drivers.setDriversSelfAssignment(id, itemId, true, actor(passenger)),
            drivers.setDriversSelfAssignment(id, itemId, true, actor(other)),
        ]);
        expect(outcomes.filter(result => result.status === 'fulfilled')).toHaveLength(1);
        const rejected = outcomes.find(result => result.status === 'rejected') as PromiseRejectedResult;
        expect(rejected.reason).toMatchObject({status: 409});
        const assignments = await AppDataSource.getRepository(DriversAssignment).findBy({item: {id: itemId}});
        expect(assignments).toHaveLength(1);
        const winner = assignments[0].profileId === passenger.id ? passenger : other;
        await expect(drivers.setDriversSelfAssignment(id, itemId, true, actor(winner))).resolves.toBeDefined();
        expect(await AppDataSource.getRepository(DriversAssignment).countBy({item: {id: itemId}})).toBe(1);
        await drivers.setDriversSelfAssignment(id, itemId, false, actor(winner));
        expect(await AppDataSource.getRepository(DriversAssignment).countBy({item: {id: itemId}})).toBe(0);
    }));

    /**
     * Register a passenger on an Event-linked private list while keeping self-assignment separately denied.
     * Grant another Profile description editing without page Read, use its narrow method baseline and reject a capacity edit.
     * Reload the actual item to distinguish page admission, field authority and unchanged unrelated values.
     */
    it('separates event page admission from passenger and independently granted edit methods', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Registered passengers');
        const id = await fixture(eventId);
        const itemId = await offer(id);
        await adminService.updatePerms('drivers', id, {public: 0, authenticated: 0, participant: 0});
        await expect(drivers.readDriversList(id, actor(passenger))).rejects.toMatchObject({status: 403});
        await eventService.register(eventId, '2027-06-01', '2027-06-03', passenger.id);
        expect((await drivers.readDriversList(id, actor(passenger))).data.capabilities.selfAssign).toBe(false);
        await expect(drivers.setDriversSelfAssignment(id, itemId, true, actor(passenger))).rejects.toMatchObject({status: 403});

        await adminService.addAdmin('drivers', id, other.id, PERM.ITEM_EDIT_DESC);
        await expect(drivers.readDriversList(id, actor(other))).rejects.toMatchObject({status: 403});
        const baseline = await drivers.readDriversItemEditBaseline(id, itemId, actor(other));
        expect(baseline.values).toEqual({description: 'Airport pickup'});
        expect(JSON.stringify(baseline)).not.toContain(owner.name);
        await drivers.updateDriversItem(id, itemId, {description: 'Delegated pickup'}, baseline.editToken, actor(other));
        await expect(drivers.updateDriversItem(id, itemId, {maxAssignees: 3}, baseline.editToken, actor(other)))
            .rejects.toMatchObject({status: 403});
        expect(await driverService.getDriversItemById(itemId)).toMatchObject({description: 'Delegated pickup', maxAssignees: 2});
    }));

    /**
     * Inspect comparison-field names under read-only and description-only grants, retaining the private stored ride title.
     * Then exercise a public item method baseline whose token is bound to one exact API actor context.
     * Wrong-context writes and page reads remain rejected while the admitted description method succeeds independently.
     */
    it('emits item comparison hashes only for fields the current actor may edit', withIntegrationDatabaseFixture(async () => {
        const id = await itemFixture();
        const itemId = await offer(id);
        const readOnly = (await drivers.readDriversList(id, actor(passenger))).data.items[0];
        expect(Object.keys(JSON.parse(Buffer.from(readOnly.editToken.slice(6, -1), 'base64url').toString('utf8')).fields)).toEqual([]);
        expect(readOnly).not.toHaveProperty('title');

        await adminService.addAdmin('drivers', id, passenger.id, PERM.ITEM_EDIT_DESC);
        const descriptionOnly = (await drivers.readDriversList(id, actor(passenger))).data.items[0];
        const fields = Object.keys(JSON.parse(Buffer.from(descriptionOnly.editToken.slice(6, -1), 'base64url').toString('utf8')).fields);
        expect(fields).toEqual(['description']);
        expect(descriptionOnly).not.toHaveProperty('title');
        expect((await driverService.getDriversItemById(itemId)).title).toBe(owner.name);

        // A public item grant admits its method baseline, never the protected
        // detail page. Its reviewed token belongs to that exact public context.
        await adminService.updatePerms('driversItem', itemId, {public: PERM.EDIT_DESC});
        const publicActor: ApiActor = {context: 'drivers-public-a'};
        const baseline = await drivers.readDriversItemEditBaseline(id, itemId, publicActor);
        expect(baseline.values).toEqual({description: 'Airport pickup'});
        await expect(drivers.readDriversList(id, publicActor)).rejects.toMatchObject({status: 401});
        await expect(drivers.updateDriversItem(id, itemId, {description: 'Wrong public context'}, baseline.editToken,
            {context: 'drivers-public-b'} as ApiActor)).rejects.toMatchObject({status: 412});
        await drivers.updateDriversItem(id, itemId, {description: 'Publicly delegated pickup'}, baseline.editToken, publicActor);
        expect((await driverService.getDriversItemById(itemId)).description).toBe('Publicly delegated pickup');
    }));

    /**
     * Apply an independent capacity change using an earlier description baseline, then reject stale touched description and missing review.
     * Also reject a foreign parent and revoked description grant before comparing saved description/capacity.
     * This protects field-specific current-value comparison and lock-time authority without asserting a global revision protocol.
     */
    it('reviews only changed ride fields and denies foreign roots or a removed grant', withIntegrationDatabaseFixture(async () => {
        const id = await itemFixture();
        const itemId = await offer(id);
        const original = (await drivers.readDriversList(id, actor(owner))).data.items[0];
        await drivers.updateDriversItem(id, itemId, {description: 'Current pickup'}, original.editToken, actor(owner));
        await drivers.updateDriversItem(id, itemId, {maxAssignees: 4}, original.editToken, actor(owner));
        await expect(drivers.updateDriversItem(id, itemId, {description: 'Obsolete pickup'}, original.editToken, actor(owner)))
            .rejects.toMatchObject({status: 412});
        await expect(drivers.updateDriversItem(id, itemId, {description: 'Missing review'}, undefined, actor(owner)))
            .rejects.toMatchObject({status: 428});
        const foreign = await fixture();
        await expect(drivers.updateDriversItem(foreign, itemId, {description: 'Wrong root'}, original.editToken, actor(owner)))
            .rejects.toMatchObject({status: 404});
        await expect(drivers.setDriversSelfAssignment(foreign, itemId, true, actor(owner))).rejects.toMatchObject({status: 404});

        await adminService.addAdmin('drivers', id, other.id, PERM.ITEM_EDIT_DESC);
        const delegated = await drivers.readDriversItemEditBaseline(id, itemId, actor(other));
        await adminService.removeAdmin('drivers', id, other.id);
        await expect(drivers.updateDriversItem(id, itemId, {description: 'Revoked pickup'}, delegated.editToken, actor(other)))
            .rejects.toMatchObject({status: 403});
        expect(await driverService.getDriversItemById(itemId)).toMatchObject({description: 'Current pickup', maxAssignees: 4});
    }));

    /**
     * Populate two real passenger rows, then lower the ride's capacity to one through the current admitted update operation.
     * Require the versioned view and repository to retain both passengers beside the lower maximum.
     * The fixture preserves intentional native behavior rather than deleting assignments or introducing a new capacity repair.
     */
    it('retains assignments when inherited native capacity behavior lowers the displayed maximum', withIntegrationDatabaseFixture(async () => {
        const id = await itemFixture();
        const itemId = await offer(id);
        await drivers.setDriversSelfAssignment(id, itemId, true, actor(passenger));
        await drivers.setDriversSelfAssignment(id, itemId, true, actor(other));
        const item = (await drivers.readDriversList(id, actor(owner))).data.items[0];

        // Lowering capacity must neither silently discard
        // passengers nor introduce an unauthorized legacy capacity repair.
        await drivers.updateDriversItem(id, itemId, {maxAssignees: 1}, item.editToken, actor(owner));
        expect((await drivers.readDriversList(id, actor(owner))).data.items[0]).toMatchObject({maxAssignees: 1, assignedCount: 2});
        expect(await AppDataSource.getRepository(DriversAssignment).countBy({item: {id: itemId}})).toBe(2);
    }));

    /**
     * Reverse two persisted rides with the current whole-order token, then retry a stale order and an incomplete current set.
     * Require the distinct comparison/set rejection statuses and independently reload the unchanged successful order.
     * No partial position writes, optimistic array mutation or relaxed token can satisfy these real persistence assertions.
     */
    it('reorders the complete reviewed set and rejects a changed set without partial persistence', withIntegrationDatabaseFixture(async () => {
        const id = await itemFixture();
        const first = await offer(id);
        const second = await offer(id, owner, 'Station pickup');
        const original = (await drivers.readDriversList(id, actor(owner))).data;
        await drivers.reorderDriversItems(id, {itemIds: [second, first]}, original.orderToken, actor(owner));
        expect((await driverService.getDriversItems(id)).map(item => item.id)).toEqual([second, first]);
        await expect(drivers.reorderDriversItems(id, {itemIds: [first, second]}, original.orderToken, actor(owner)))
            .rejects.toMatchObject({status: 412});
        const current = (await drivers.readDriversList(id, actor(owner))).data;
        await expect(drivers.reorderDriversItems(id, {itemIds: [first]}, current.orderToken, actor(owner)))
            .rejects.toMatchObject({status: 409});
        expect((await driverService.getDriversItems(id)).map(item => item.id)).toEqual([second, first]);
    }));

    /**
     * Create a passenger-owned ride with another actor's real assignment and retain its disclosed assignment handle.
     * Reject foreign-root and unauthorized removal, then delete through admitted operations and recreate membership.
     * Deleting the offering Profile's ride must remove actual assignment rows, beyond hiding a table entry.
     */
    it('removes passengers and rides only through their scoped existing operations', withIntegrationDatabaseFixture(async () => {
        const id = await itemFixture();
        const itemId = await offer(id, passenger);
        await drivers.setDriversSelfAssignment(id, itemId, true, actor(other));
        const assignment = (await drivers.readDriversList(id, actor(owner))).data.items[0].assignees[0];
        expect(assignment.assignmentId).toBeTruthy();
        const foreign = await fixture();
        await expect(drivers.deleteDriversAssignment(foreign, String(assignment.assignmentId), actor(owner)))
            .rejects.toMatchObject({status: 404});
        await expect(drivers.deleteDriversAssignment(id, String(assignment.assignmentId), actor(other)))
            .rejects.toMatchObject({status: 403});
        await drivers.deleteDriversAssignment(id, String(assignment.assignmentId), actor(owner));
        expect(await driverService.getDriversAssignments(id, other.id)).toEqual([]);
        await drivers.setDriversSelfAssignment(id, itemId, true, actor(other));
        await drivers.deleteDriversItem(id, itemId, actor(passenger));
        expect(await driverService.getDriversItems(id)).toEqual([]);
        expect(await AppDataSource.getRepository(DriversAssignment).countBy({entity: {id}})).toBe(0);
    }));

    /**
     * Populate, link, image-reference and archive a source before reading its generated duplicate projection.
     * Require copied form text but no ride/assignment/image/lifecycle evidence, then create a distinct unlinked active empty root.
     * Actual persisted source state supplies the exclusion witness; no test-only copy implementation constructs the result.
     */
    it('duplicates the native form surface while excluding rides, assignments, image, event and lifecycle', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Original parent');
        const id = await fixture(eventId);
        const itemId = await offer(id);
        await drivers.setDriversSelfAssignment(id, itemId, true, actor(passenger));
        await driverService.updateHeaderImage(id, 'private-original.png');
        await archiveEntity({type: 'drivers', id}, {}, actor(owner));
        const duplicate = await drivers.readDriversDuplicate(id, actor(owner));
        expect(contractValidator('DriversDuplicate')(duplicate)).toBe(true);
        expect(duplicate).toMatchObject({title: 'Shared journeys', description: 'Airport and station', eventId: null});
        expect(JSON.stringify(duplicate)).not.toMatch(/private-original|assignedCount|driverName|archivedAt/u);
        const copy = await drivers.createDriversList({...creation(), ...duplicate, title: 'Copied journeys'}, undefined, actor(owner));
        expect(await driverService.getDriversListById(copy.id)).toMatchObject({title: 'Copied journeys', eventId: null, headerImg: null});
        expect((await drivers.readDriversList(copy.id, actor(owner))).data).toMatchObject({items: [], archived: false, inheritedArchived: false});
    }));

    /**
     * Use a title-only grant and restricted settings, then link a private Event and independently admit child page Read.
     * Require the private parent URL to remain absent through actual archive/restore and retained ride data.
     * Finally reject another actor's root deletion and verify the owner's real deletion, keeping these operations' grants separate.
     */
    it('shares independent metadata, settings, event links and archive operations without disclosing private parent links', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        await offer(id);
        await adminService.addAdmin('drivers', id, other.id, PERM.EDIT_TITLE);
        const metadata = await drivers.readDriversMetadata(id, actor(other));
        expect(metadata.data.values).toEqual({title: 'Shared journeys'});
        await drivers.patchDriversMetadata(id, {title: 'Updated journeys'}, metadata.etag, actor(other));
        await expect(drivers.patchDriversMetadata(id, {description: 'Forbidden'}, metadata.etag, actor(other)))
            .rejects.toMatchObject({status: 403});
        const restricted = await drivers.readDriversSettings(id, actor(other));
        expect(restricted.access).toBeNull();
        const eventId = await createIntegrationEvent(owner.id, 'Private parent');
        await adminService.updatePerms('event', eventId, {public: 0, authenticated: 0, participant: 0});
        const resource = {resourceType: 'drivers', resourceId: id} as const;
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const baseline = await readPreparedPermissionAssociation(resource, ownerAdmission);
        expect(baseline.connection.event).toBeNull();
        const draft = {eventId, expectedEventId: null, editToken: baseline.editToken};
        const {reviewToken, prospectiveGroupIds} = await reviewPreparedPermissionAssociation(resource, ownerAdmission, draft);
        await expect(savePreparedPermissionAssociation(resource, ownerAdmission, draft, {reviewToken, prospectiveGroupIds}))
            .resolves.toEqual({changed: true, eventId});

        // The independent child Read leaves the identified Event private to this Profile.
        await adminService.withLockedPermissionWrite(resource, [other.id], manager =>
            writePermissionDecisions(manager, resource, {kind: 'personal', profileId: other.id}, [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            ]));
        const otherAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(other));
        expect(await readPermissionListActionView('drivers', id, ownerAdmission))
            .toMatchObject({currentEventId: eventId, currentEventUrl: `/event/${eventId}`});
        expect(await readPermissionListActionView('drivers', id, otherAdmission))
            .toMatchObject({id, currentEventId: null, currentEventUrl: null, inheritedArchived: false});

        await adminService.updateAdminPerms('drivers', id, other.id, PERM.EDIT_TITLE | PERM.ACCESS_VIEW);
        expect((await drivers.readDriversList(id, actor(other))).data.currentEventUrl).toBeNull();
        await drivers.setDriversArchived(id, true, actor(owner));
        expect((await drivers.readDriversList(id, actor(owner))).data.archived).toBe(true);
        await drivers.setDriversArchived(id, false, actor(owner));
        expect((await drivers.readDriversList(id, actor(owner))).data.archived).toBe(false);
        expect((await driverService.getDriversItems(id))).toHaveLength(1);
        await expect(drivers.deleteDriversList(id, actor(other))).rejects.toMatchObject({status: 403});
        await drivers.deleteDriversList(id, actor(owner));
        expect(await driverService.getDriversListById(id)).toBeNull();
    }));

    it('qualifies Drivers Personal candidate search independently and revokes the same Session', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const resource = {resourceType: 'drivers', resourceId: id} as const;
        const target = {kind: 'personal', profileId: other.id} as const;
        const purpose = {kind: 'personalAdd'} as const;
        const shareRead = {capability: 'resource.read', responsibility: 'share'} as const;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(other));
        const account = passenger.user!;

        // Independent Read and count-only inspection leave the Personal candidate population private.
        await adminService.withLockedPermissionWrite(resource, [other.id], manager =>
            writePermissionDecisions(manager, resource, target, [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {capability: 'description.read', responsibility: 'use', value: 'deny'},
                {capability: 'description.read', responsibility: 'share', value: 'allow'},
            ]));
        expect(await readPermissionListActionView('drivers', id, admission)).toMatchObject({id});
        expect(await readPreparedEntityAccess(resource, admission)).toMatchObject({maintenance: {personalEntries: false}});
        await expect(searchPreparedPermissionProfiles(resource, admission, purpose, account.email)).rejects.toMatchObject({status: 403});

        // A matching Use and Share qualifies the same Session. Email matching returns only the minimal stable choice.
        await adminService.withLockedPermissionWrite(resource, [other.id], manager =>
            writePermissionDecisions(manager, resource, target, [{...shareRead, value: 'allow'}]));
        await expect(searchPreparedPermissionProfiles(resource, admission, purpose, account.email)).resolves.toEqual([
            {profileId: passenger.id, name: passenger.name, username: account.username, isGuest: false},
        ]);

        await adminService.withLockedPermissionWrite(resource, [other.id], manager =>
            writePermissionDecisions(manager, resource, target, [{...shareRead, value: 'inherit'}]));
        expect(await readPermissionListActionView('drivers', id, admission)).toMatchObject({id});
        expect(await readPreparedEntityAccess(resource, admission)).toMatchObject({maintenance: {personalEntries: false}});
        await expect(searchPreparedPermissionProfiles(resource, admission, purpose, account.email)).rejects.toMatchObject({status: 403});
    }));

    /**
     * Give metadata editing without private image Read and require a token-only write baseline with an unchanged no-op.
     * Change only an uncreated stored path to make that baseline stale, then reject removal and reload the retained reference.
     * Reset the reference explicitly; no uploaded bytes or unrelated filesystem path is needed to establish this comparison boundary.
     */
    it('keeps header write baselines independent from private image reads and requires current comparison', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Private header parent');
        const id = await fixture(eventId);
        await adminService.updatePerms('drivers', id, {public: 0, authenticated: 0, participant: 0});
        await adminService.addAdmin('drivers', id, other.id, PERM.EDIT_META);
        const baseline = await drivers.readDriversHeaderBaseline(id, actor(other));
        expect(Object.keys(baseline)).toEqual(['editToken']);
        await expect(drivers.readDriversHeaderPath(id, actor(other))).rejects.toMatchObject({status: 403});
        await expect(drivers.readDriversHeaderBaseline(id, actor(passenger))).rejects.toMatchObject({status: 403});
        expect(await drivers.setDriversHeader(id, undefined, actor(other), baseline.editToken)).toEqual({changed: false});

        // No bytes exist at this task-owned path. Change only its stored reference
        // to test stale review without opening or deleting any unrelated file.
        await driverService.updateHeaderImage(id, 'artifacts/p3/uncreated-header.png');
        await expect(drivers.setDriversHeader(id, undefined, actor(other), baseline.editToken)).rejects.toMatchObject({status: 412});
        expect((await driverService.getDriversListById(id))!.headerImg).toBe('artifacts/p3/uncreated-header.png');
        await driverService.updateHeaderImage(id, null);
    }));
});
