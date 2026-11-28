
/**
 * Exercises versioned Drivers feature operations with real persistence, generated DTO validation and native projection comparison.
 * Direct controller calls cover response preparation before commit, field/whole-set comparisons, scoped
 * passenger mutations, current grants, public method baselines, privacy and shared lifecycle adapters.
 * One schema/account setup supports an ordinary shared item cohort; list-wide/destructive/linked cases
 * create private roots. Actual deletion and drain ownership isolate retained work without repository mocks.
 * These tests invoke production operation seams directly rather than sending HTTP, hydrating a browser
 * or certifying normalized permission activation; native over-capacity assignment retention remains intentional.
 */

import type {NormalizedDriversCreateInputContract} from '../../src/types/shared/ApiSchemas';
import {updateRootHeader} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {afterAll, beforeAll, describe, expect, it, afterEach} from 'vitest';
afterEach(drainIntegrationDatabaseFixtures);
import * as drivers from '../../src/backend/controller/lists/drivers';
import {deletePreparedList} from '../../src/backend/controller/lists/commands';
import {createPreparedDrivers, readPreparedCreationContext, readPreparedDuplicate} from '../../src/backend/controller/entity/creation';
import {readPreparedEntityAccess, readPreparedPermissionAssociation, readPreparedPermissionPolicy, reviewPreparedPermissionAssociation,
    savePreparedPermissionAssociation, searchPreparedPermissionProfiles} from '../../src/backend/controller/entity/access';

import {archivePermissionEntity, restorePermissionEntity} from '../../src/backend/modules/archive/lifecycle';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {DriversAssignment} from '../../src/backend/modules/database/entities/drivers/DriversAssignment';
import {DriversList} from '../../src/backend/modules/database/entities/drivers/DriversList';
import {PermissionAudiencePolicy} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as adminService from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import * as driverService from '../../src/backend/modules/database/services/lists/DriverService';
import {getListSnapshotRoot} from '../../src/backend/modules/database/services/lists/ListService';
import * as eventService from '../../src/backend/modules/database/services/event/EventService';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {readPermissionHeaderBaseline, savePermissionHeader} from '../../src/backend/modules/entity/header';
import {readPermissionListDescription, readPermissionListMetadata, readPermissionListSettings,
    savePermissionListDescription, savePermissionListMetadata} from '../../src/backend/modules/lists/metadata';
import {readPermissionListActionView, readPermissionListItemEditBaseline, readPermissionListOrderBaseline} from '../../src/backend/modules/lists/reading';
import {createPermissionListItem, deletePermissionListAssignment, deletePermissionListItem, patchPermissionListItem,
    reorderPermissionListItems} from '../../src/backend/modules/lists/management/itemCommands';
import {setPermissionListSelfAssignment} from '../../src/backend/modules/lists/management/commands';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {readPermissionHeaderPath} from '../../src/backend/modules/permissions/reading/reading';

import type {ApiSessionAdmissionEvidence} from '../../src/types/server/ApiServerTypes';
import type {PermissionCell, PermissionHeaderTarget, SessionLike} from '../../src/types/server/PermissionTypes';
import {createIntegrationEvent, persistIntegrationPermissionSession, persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, initializeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let passenger: Profile;
let other: Profile;
let ownerOfferAdmission: ApiSessionAdmissionEvidence;

/**
 * Project the supplied persisted account-owned Profile into the SessionLike fields read by Drivers operations.
 * Retain that exact Profile and its existing User relation without creating authentication, cookies or
 * a mutable Session store. Production operations still admit the actor and current grants; malformed
 * fixtures are not repaired or silently assigned another Profile by this helper.
 */
function actor(profile: Profile): SessionLike { return {profile, auth: {user: profile.user!}}; }

const profilePolicy = {kind: 'audience', audience: 'profile'} as const;
const creationCells = [
    {capability: 'resource.read', responsibility: 'use', value: 'allow'},
    {capability: 'items.add', responsibility: 'use', value: 'allow'},
] as const;

/** Build the Drivers draft with Profile Read and Add through the current creation catalogue. */
function creation(eventId: string | null = null): NormalizedDriversCreateInputContract {
    const policies = readPreparedCreationContext('drivers', actor(owner)).policies.map(policy => ({...policy,
        cells: policy.cells.map(cell => ({
            ...cell,
            value: policy.target.kind === 'audience' && policy.target.audience === 'profile'
                && creationCells.some(wanted => wanted.capability === cell.capability && wanted.responsibility === cell.responsibility)
                ? 'allow' as const : 'inherit' as const,
        })),
    }));
    return {title: 'Shared journeys', description: 'Airport and station', eventId,
        permissions: {policies, groups: []}};
}

/**
 * Create a real Drivers root for owner using the generated input factory and optional Event ID.
 * Invoke the actual versioned creation operation without an uploaded image and return its saved ID.
 * No datasource or repository is substituted and production admission/transaction failures propagate;
 * callers choose private root lifetime versus the separate shared ordinary-item cohort.
 */
async function fixture(eventId: string | null = null): Promise<string> {
    return (await createPreparedDrivers(creation(eventId), undefined, ownerOfferAdmission,
        result => expect(contractValidator('EntityCreationResult')(result)).toBe(true))).id;
}

let sharedItemList: string | undefined;

/**
 * Reuse one ordinary-item root while clearing its rides and persisted passengers through actual item deletion.
 * Seed only the Profile rights required by the independent assignment and information commands.
 * List-wide, destructive and Event-linked cases keep their own private fixtures.
 */
async function itemFixture(): Promise<string> {
    if (!sharedItemList) {
        const id = await fixture();
        await grantDriversParticipation(id);
        sharedItemList = id;
    }
    for (const item of await driverService.getDriversItems(sharedItemList)) await driverService.deleteDriversItem(item.id);
    return sharedItemList;
}

/**
 * Create one real ride through the current offer command using the saved owner's ordinary admission.
 * The actual other-Profile authoring path is exercised separately with its own independently granted admission.
 */
async function offer(id: string, description = 'Airport pickup', capacity = 2): Promise<string> {
    return (await createPermissionListItem('drivers', id, {title: owner.name, description, maxAssignees: capacity}, ownerOfferAdmission)).id;
}

/** Create an actual private list and offer with only the owner's inherent authority. */
async function createPrivateRide(admission: ApiSessionAdmissionEvidence, eventId: string | null = null) {
    const policies = readPreparedCreationContext('drivers', actor(owner)).policies.map(policy => ({...policy,
        cells: policy.cells.map(cell => ({...cell, value: 'inherit' as const}))}));
    const {id} = await createPreparedDrivers({title: 'Shared journeys', description: 'Airport and station', eventId,
        permissions: {policies, groups: [], optionalPairs: []}}, undefined, admission,
    result => expect(contractValidator('EntityCreationResult')(result)).toBe(true));
    const {id: itemId} = await createPermissionListItem('drivers', id,
        {title: owner.name, description: 'Airport pickup', maxAssignees: 2}, admission);
    return {id, itemId};
}

/** Change only the selected fixture authority on its real held root. */
function writeDriversAuthority(id: string, target: PermissionHeaderTarget, changes: readonly PermissionCell[]): Promise<void> {
    const resource = {resourceType: 'drivers', resourceId: id} as const;
    return adminService.withLockedPermissionWrite(resource, target.kind === 'personal' ? [target.profileId] : [], manager =>
        writePermissionDecisions(manager, resource, target, changes));
}

/** Give the ordinary list cohort its independently exercised admission, passenger and visible-roster rights. */
function grantDriversParticipation(id: string): Promise<void> {
    return writeDriversAuthority(id, {kind: 'audience', audience: 'profile'}, [
        {capability: 'resource.read', responsibility: 'use', value: 'allow'},
        {capability: 'self.contribute', responsibility: 'use', value: 'allow'},
        {capability: 'participants.read', responsibility: 'use', value: 'allow'},
    ]);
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
                ownerOfferAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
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
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const metadata = await readPermissionListMetadata('drivers', id, admission);
        const failure = new Error('Controlled metadata preparation failure');

        // The real callback observes the saved readback before throwing. The
        // surrounding production transaction must still roll back that write.
        await expect(savePermissionListMetadata('drivers', id, {title: 'Uncommitted title'}, metadata.editToken, admission,

            /**
             * Observe the real metadata transaction's prepared readback and deliberately reject before completion.
             * Require the submitted uncommitted title in result, then throw the exact case-owned sentinel.
             * The enclosing assertions reload persistence to prove rollback; this callback supplies no alternative
             * mutation, response or database implementation.
             */
            result => {
                expect(result.values.title).toBe('Uncommitted title');
                throw failure;
            })).rejects.toBe(failure);
        expect(await getListSnapshotRoot('drivers', id)).toMatchObject({title: 'Shared journeys'});
        expect(await readPermissionListMetadata('drivers', id, admission)).toEqual(metadata);

        const description = await readPermissionListDescription('drivers', id, admission);
        await expect(savePermissionListDescription('drivers', id, {description: 'Uncommitted description'}, description.editToken, admission,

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
        expect(await getListSnapshotRoot('drivers', id)).toMatchObject({description: 'Airport and station'});
        expect(await readPermissionListDescription('drivers', id, admission)).toEqual(description);
    }));

    /**
     * Compare root count around a forbidden destination selection and unauthenticated creation attempt.
     * Then create an admitted root and compare saved ownership/normalized defaults plus its empty versioned view.
     * Generated input shape and native persistence stay real; rejected input must not leave an orphan list.
     */
    it('creates with submitted sharing defaults and rejects unauthorized event selection before persistence', withIntegrationDatabaseFixture(async () => {
        const before = await AppDataSource.getRepository(DriversList).count();
        const forbidden = await createIntegrationEvent(other.id, 'Private destination');
        await expect(createPreparedDrivers(creation(forbidden), undefined, ownerOfferAdmission, () => {}))
            .rejects.toMatchObject({status: 403});
        expect(await AppDataSource.getRepository(DriversList).count()).toBe(before);
        const anonymous = captureApiSessionAdmission(await persistIntegrationPermissionSession());
        await expect(async () => createPreparedDrivers(creation(), undefined, anonymous, () => {}))
            .rejects.toMatchObject({status: 401});

        const id = await fixture();
        expect(await getListSnapshotRoot('drivers', id)).toMatchObject({ownerId: owner.id, title: 'Shared journeys'});
        expect((await readPreparedPermissionPolicy({resourceType: 'drivers', resourceId: id}, ownerOfferAdmission, profilePolicy)).cells)
            .toEqual(expect.arrayContaining([...creationCells]));
        const view = await readPermissionListActionView('drivers', id, ownerOfferAdmission);
        expect(view.items).toEqual([]);
    }));

    /**
     * Reject real creation and assignment completion seams after their provisional work has run.
     * Require no new root/default-policy effects and no saved passenger or count after the failures.
     * This checks atomic persistence rollback independently of the thrown response error, without replaying either command.
     */
    it('rolls back new adapter creation and assignment when declared response preparation fails', withIntegrationDatabaseFixture(async () => {
        const before = await AppDataSource.getRepository(DriversList).count();
        let createdId: string | undefined;
        await expect(createPreparedDrivers(creation(), undefined, ownerOfferAdmission,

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
        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).countBy({resourceType: 'drivers', resourceId: createdId!}))
            .toBe(0);

        const id = await itemFixture();
        const itemId = await offer(id);
        const passengerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(passenger));
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        await expect(setPermissionListSelfAssignment('drivers', id, itemId, true, passengerAdmission,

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
        expect((await readPermissionListActionView('drivers', id, ownerAdmission)).items[0].assignedCount).toBe(0);
    }));

    /**
     * Offer two real rides from one Profile and assign overlapping passengers to establish independent literal counter expectations.
     * Compare the generated view with the actual saved ride identities and passenger rows.
     * Require stable ride IDs/order while excluding private account/Profile data and unrelated Packing fields from the public result.
     */
    it('keeps offering profiles, passenger places and distinct summary counts separate across multiple rides', withIntegrationDatabaseFixture(async () => {
        const id = await itemFixture();
        const first = await offer(id);
        const second = await offer(id, 'Station pickup');
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const passengerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(passenger));
        const otherAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(other));
        let view = await readPermissionListActionView('drivers', id, ownerAdmission);
        expect(view.items.map(item => item.driverName)).toEqual([owner.name, owner.name]);
        expect(view.items.map(item => item.assignedCount)).toEqual([0, 0]);
        expect(view.counters).toEqual({participants: 0, open: 2, empty: 2});

        await setPermissionListSelfAssignment('drivers', id, first, true, passengerAdmission);
        await setPermissionListSelfAssignment('drivers', id, second, true, passengerAdmission);
        view = await readPermissionListActionView('drivers', id, passengerAdmission);
        expect(view.items.every(item => item.selfAssigned)).toBe(true);
        expect(view.counters).toEqual({participants: 1, open: 2, empty: 0});
        await setPermissionListSelfAssignment('drivers', id, first, true, otherAdmission);
        view = await readPermissionListActionView('drivers', id, ownerAdmission);
        expect(view.counters).toEqual({participants: 2, open: 1, empty: 0});
        expect(view.items.find(item => item.id === first)?.assignedCount).toBe(2);
        expect(contractValidator('DriversListView')(view)).toBe(true);

        expect(view.items.map(item => item.id)).toEqual((await driverService.getDriversItems(id)).map(item => item.id));
        expect(new Set(await driverService.getDriversAssignments(id, passenger.id))).toEqual(new Set([first, second]));
        expect(await driverService.getDriversAssignments(id, other.id)).toEqual([first]);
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
        const itemId = await offer(id, 'One passenger place', 1);
        const passengerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(passenger));
        const otherAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(other));
        const outcomes = await Promise.allSettled([
            setPermissionListSelfAssignment('drivers', id, itemId, true, passengerAdmission),
            setPermissionListSelfAssignment('drivers', id, itemId, true, otherAdmission),
        ]);
        expect(outcomes.filter(result => result.status === 'fulfilled')).toHaveLength(1);
        const rejected = outcomes.find(result => result.status === 'rejected') as PromiseRejectedResult;
        expect(rejected.reason).toMatchObject({status: 409});
        const assignments = await AppDataSource.getRepository(DriversAssignment).findBy({item: {id: itemId}});
        expect(assignments).toHaveLength(1);
        const winner = assignments[0].profileId === passenger.id ? passengerAdmission : otherAdmission;
        await expect(setPermissionListSelfAssignment('drivers', id, itemId, true, winner))
            .resolves.toMatchObject({itemId, selfAssigned: true, assignedCount: 1});
        expect(await AppDataSource.getRepository(DriversAssignment).countBy({item: {id: itemId}})).toBe(1);
        await setPermissionListSelfAssignment('drivers', id, itemId, false, winner);
        expect(await AppDataSource.getRepository(DriversAssignment).countBy({item: {id: itemId}})).toBe(0);
    }));

    /**
     * Register a passenger on an Event-linked private list while keeping self-assignment separately denied.
     * Grant another Profile description editing, then qualify its ordinary Read separately.
     * Reload the actual item after the narrow edit and rejected capacity change.
     */
    it('separates event page admission from passenger and independently granted edit methods', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Registered passengers');
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const passengerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(passenger));
        const editorAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(other));
        const {id, itemId} = await createPrivateRide(ownerAdmission, eventId);
        await writeDriversAuthority(id, {kind: 'audience', audience: 'participant'}, [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
        ]);
        await expect(readPermissionListActionView('drivers', id, passengerAdmission)).rejects.toMatchObject({status: 403});
        await eventService.register(eventId, '2027-06-01', '2027-06-03', passenger.id);
        expect((await readPermissionListActionView('drivers', id, passengerAdmission)).capabilities.selfAssign).toBe(false);
        await expect(setPermissionListSelfAssignment('drivers', id, itemId, true, passengerAdmission)).rejects.toMatchObject({status: 403});

        const editor = {kind: 'personal', profileId: other.id} as const;
        await writeDriversAuthority(id, editor, [{capability: 'items.description.edit', responsibility: 'use', value: 'allow'}]);
        await expect(readPermissionListActionView('drivers', id, editorAdmission)).rejects.toMatchObject({status: 403});
        await expect(readPermissionListItemEditBaseline('drivers', id, itemId, editorAdmission)).rejects.toMatchObject({status: 403});
        await writeDriversAuthority(id, editor, [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]);
        const baseline = await readPermissionListItemEditBaseline('drivers', id, itemId, editorAdmission);
        expect(baseline.editableFields).toEqual(['description']);
        expect(baseline.values).toEqual({description: 'Airport pickup'});
        expect(JSON.stringify(baseline)).not.toContain(owner.name);
        await patchPermissionListItem('drivers', id, itemId, {description: 'Delegated pickup'}, baseline.editToken, editorAdmission);
        await expect(patchPermissionListItem('drivers', id, itemId, {maxAssignees: 3}, baseline.editToken, editorAdmission))
            .rejects.toMatchObject({status: 403});
        expect(await driverService.getDriversItemById(itemId)).toMatchObject({description: 'Delegated pickup', maxAssignees: 2});
    }));

    /**
     * Inspect comparison-field names under read-only and description-only grants, retaining the private stored ride title.
     * Then exercise a public item method baseline whose token is bound to one exact API actor context.
     * Ordinary Read qualifies the public field action. Its comparison still belongs to the exact stored Session.
     */
    it('emits item comparison hashes only for fields the current actor may edit', withIntegrationDatabaseFixture(async () => {
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const passengerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(passenger));
        const {id, itemId} = await createPrivateRide(ownerAdmission);
        const reader = {kind: 'personal', profileId: passenger.id} as const;
        await writeDriversAuthority(id, reader, [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]);
        const readOnly = (await readPermissionListActionView('drivers', id, passengerAdmission)).items[0];
        expect(Object.keys(JSON.parse(Buffer.from(readOnly.editToken.slice(6, -1), 'base64url').toString('utf8')).fields)).toEqual([]);
        expect(readOnly).not.toHaveProperty('title');

        await writeDriversAuthority(id, reader, [{capability: 'items.description.edit', responsibility: 'use', value: 'allow'}]);
        const descriptionOnly = (await readPermissionListActionView('drivers', id, passengerAdmission)).items[0];
        const fields = Object.keys(JSON.parse(Buffer.from(descriptionOnly.editToken.slice(6, -1), 'base64url').toString('utf8')).fields);
        expect(fields).toEqual(['description']);
        expect(descriptionOnly).not.toHaveProperty('title');
        expect((await driverService.getDriversItemById(itemId)).title).toBe(owner.name);

        const everyone = {kind: 'audience', audience: 'everyone'} as const;
        const publicAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession());
        const foreignAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession());
        await writeDriversAuthority(id, everyone, [{capability: 'items.description.edit', responsibility: 'use', value: 'allow'}]);
        await expect(readPermissionListActionView('drivers', id, publicAdmission)).rejects.toMatchObject({status: 403});
        await expect(readPermissionListItemEditBaseline('drivers', id, itemId, publicAdmission)).rejects.toMatchObject({status: 403});
        await writeDriversAuthority(id, everyone, [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]);
        const baseline = await readPermissionListItemEditBaseline('drivers', id, itemId, publicAdmission);
        expect(baseline.values).toEqual({description: 'Airport pickup'});
        await expect(patchPermissionListItem('drivers', id, itemId, {description: 'Wrong public context'}, baseline.editToken,
            foreignAdmission)).rejects.toMatchObject({status: 412});
        await patchPermissionListItem('drivers', id, itemId, {description: 'Publicly delegated pickup'}, baseline.editToken, publicAdmission);
        expect((await driverService.getDriversItemById(itemId)).description).toBe('Publicly delegated pickup');
    }));

    /**
     * Apply an independent capacity change using an earlier description baseline, then reject stale touched description and missing review.
     * Also reject a foreign parent and revoked description grant before comparing saved description/capacity.
     * This protects field-specific current-value comparison and lock-time authority without asserting a global revision protocol.
     */
    it('reviews only changed ride fields and denies foreign roots or a removed grant', withIntegrationDatabaseFixture(async () => {
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const editorAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(other));
        const {id, itemId} = await createPrivateRide(ownerAdmission);
        const original = await readPermissionListItemEditBaseline('drivers', id, itemId, ownerAdmission);
        await patchPermissionListItem('drivers', id, itemId, {description: 'Current pickup'}, original.editToken, ownerAdmission);
        await patchPermissionListItem('drivers', id, itemId, {maxAssignees: 4}, original.editToken, ownerAdmission);
        await expect(patchPermissionListItem('drivers', id, itemId, {description: 'Obsolete pickup'}, original.editToken, ownerAdmission))
            .rejects.toMatchObject({status: 412});
        await expect(patchPermissionListItem('drivers', id, itemId, {description: 'Missing review'}, undefined, ownerAdmission))
            .rejects.toMatchObject({status: 428});
        const {id: foreign} = await createPrivateRide(ownerAdmission);
        await expect(patchPermissionListItem('drivers', foreign, itemId, {description: 'Wrong root'}, original.editToken, ownerAdmission))
            .rejects.toMatchObject({status: 404});
        await expect(setPermissionListSelfAssignment('drivers', foreign, itemId, true, ownerAdmission)).rejects.toMatchObject({status: 404});

        const editor = {kind: 'personal', profileId: other.id} as const;
        await writeDriversAuthority(id, editor, [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'items.description.edit', responsibility: 'use', value: 'allow'},
        ]);
        const delegated = await readPermissionListItemEditBaseline('drivers', id, itemId, editorAdmission);
        await writeDriversAuthority(id, editor, [{capability: 'items.description.edit', responsibility: 'use', value: 'inherit'}]);
        await expect(patchPermissionListItem('drivers', id, itemId, {description: 'Revoked pickup'}, delegated.editToken, editorAdmission))
            .rejects.toMatchObject({status: 403});
        expect(await driverService.getDriversItemById(itemId)).toMatchObject({description: 'Current pickup', maxAssignees: 4});
    }));

    /**
     * Populate two real passenger rows, then lower the ride's capacity to one through the current admitted update operation.
     * Require the versioned view and repository to retain both passengers beside the lower maximum.
     * The fixture preserves intentional native behavior rather than deleting assignments or introducing a new capacity repair.
     */
    it('retains assignments when inherited native capacity behavior lowers the displayed maximum', withIntegrationDatabaseFixture(async () => {
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const passengerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(passenger));
        const otherAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(other));
        const {id, itemId} = await createPrivateRide(ownerAdmission);
        await writeDriversAuthority(id, {kind: 'audience', audience: 'profile'}, [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'self.contribute', responsibility: 'use', value: 'allow'},
        ]);
        await setPermissionListSelfAssignment('drivers', id, itemId, true, passengerAdmission);
        await setPermissionListSelfAssignment('drivers', id, itemId, true, otherAdmission);
        const item = (await readPermissionListActionView('drivers', id, ownerAdmission)).items[0];
        await patchPermissionListItem('drivers', id, itemId, {maxAssignees: 1}, item.editToken, ownerAdmission);
        expect((await readPermissionListActionView('drivers', id, ownerAdmission)).items[0]).toMatchObject({maxAssignees: 1, assignedCount: 2});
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
        const second = await offer(id, 'Station pickup');
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const original = await readPermissionListOrderBaseline('drivers', id, admission);
        await reorderPermissionListItems('drivers', id, {itemIds: [second, first]}, original.orderToken, admission);
        expect((await driverService.getDriversItems(id)).map(item => item.id)).toEqual([second, first]);
        await expect(reorderPermissionListItems('drivers', id, {itemIds: [first, second]}, original.orderToken, admission))
            .rejects.toMatchObject({status: 412});
        const current = await readPermissionListOrderBaseline('drivers', id, admission);
        await expect(reorderPermissionListItems('drivers', id, {itemIds: [first]}, current.orderToken, admission))
            .rejects.toMatchObject({status: 409});
        expect((await driverService.getDriversItems(id)).map(item => item.id)).toEqual([second, first]);
    }));

    /**
     * Create a passenger-owned ride with another actor's real assignment and retain its disclosed assignment handle.
     * Reject foreign-root and unauthorized removal, then delete through admitted operations and recreate membership.
     * Deleting the offering Profile's ride must remove actual assignment rows, beyond hiding a table entry.
     */
    it('removes passengers and rides only through their scoped existing operations', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        await grantDriversParticipation(id);

        // Remove the fixture's broad Add so the offer requires the later Personal grant.
        await writeDriversAuthority(id, profilePolicy, [{capability: 'items.add', responsibility: 'use', value: 'inherit'}]);
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const offerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(passenger));
        const otherAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(other));
        const offerFields = {title: passenger.name, description: 'Airport pickup', maxAssignees: 2};
        await expect(createPermissionListItem('drivers', id, offerFields, offerAdmission)).rejects.toMatchObject({status: 403});
        expect(await driverService.getDriversItems(id)).toEqual([]);
        await writeDriversAuthority(id, {kind: 'personal', profileId: passenger.id}, [
            {capability: 'items.add', responsibility: 'use', value: 'allow'},
            {capability: 'items.own.manage', responsibility: 'use', value: 'allow'},
        ]);
        const {id: itemId} = await createPermissionListItem('drivers', id, offerFields, offerAdmission);
        expect(await driverService.getDriversItemById(itemId)).toMatchObject({profileId: passenger.id, entityId: id});
        await setPermissionListSelfAssignment('drivers', id, itemId, true, otherAdmission);
        const assignment = (await readPermissionListActionView('drivers', id, ownerAdmission)).items[0].assignees?.[0];
        expect(assignment?.assignmentId).toBeTruthy();
        const assignmentId = String(assignment?.assignmentId);
        const foreign = await fixture();
        await expect(deletePermissionListAssignment('drivers', foreign, assignmentId, ownerAdmission)).rejects.toMatchObject({status: 403});
        await expect(deletePermissionListAssignment('drivers', id, assignmentId, otherAdmission)).rejects.toMatchObject({status: 403});
        expect(await AppDataSource.getRepository(DriversAssignment).findOneByOrFail({id: Number(assignmentId)}))
            .toMatchObject({itemId, entityId: id, profileId: other.id});
        await deletePermissionListAssignment('drivers', id, assignmentId, ownerAdmission);
        expect(await driverService.getDriversAssignments(id, other.id)).toEqual([]);
        await setPermissionListSelfAssignment('drivers', id, itemId, true, otherAdmission);
        await deletePermissionListItem('drivers', id, itemId, offerAdmission);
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
        const passengerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(passenger));
        await writeDriversAuthority(id, {kind: 'personal', profileId: passenger.id}, [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'self.contribute', responsibility: 'use', value: 'allow'},
        ]);
        await setPermissionListSelfAssignment('drivers', id, itemId, true, passengerAdmission);
        await updateRootHeader('drivers', id, 'private-original.png');
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        await expect(archivePermissionEntity({type: 'drivers', id}, admission)).resolves.toEqual({changed: true});
        const duplicate = await readPreparedDuplicate('drivers', id, admission);
        expect(contractValidator('NormalizedDriversDuplicate')(duplicate)).toBe(true);
        expect(duplicate).toMatchObject({title: 'Shared journeys', description: 'Airport and station', eventId: null});
        expect(duplicate.formContext).toEqual(readPreparedCreationContext('drivers', actor(owner)));
        expect(duplicate).not.toHaveProperty('defaultPermissions');
        expect(duplicate).not.toHaveProperty('items');
        expect(JSON.stringify(duplicate)).not.toMatch(/private-original|assignedCount|driverName|archivedAt/u);
        const copy = await createPreparedDrivers({title: 'Copied journeys', description: duplicate.description ?? null,
            eventId: duplicate.eventId, permissions: {policies: duplicate.formContext.policies, groups: []}}, undefined, admission,
            result => expect(contractValidator('EntityCreationResult')(result)).toBe(true));
        expect(await getListSnapshotRoot('drivers', copy.id)).toMatchObject({title: 'Copied journeys', eventId: null, headerImg: null});
        expect(await readPermissionListActionView('drivers', copy.id, admission)).toMatchObject({items: [], archived: false, inheritedArchived: false});
        expect(await getListSnapshotRoot('drivers', id)).toMatchObject({eventId, headerImg: 'private-original.png', archivedAt: expect.any(Date)});
        expect(await AppDataSource.getRepository(DriversAssignment).countBy({item: {id: itemId}})).toBe(1);
    }));

    /**
     * Use a title-only grant and restricted settings, then link a private Event and independently admit child page Read.
     * Require the private parent URL to remain absent through actual archive/restore and retained ride data.
     * Finally reject another actor's root deletion and verify the owner's real deletion, keeping these operations' grants separate.
     */
    it('shares independent metadata, settings, event links and archive operations without disclosing private parent links', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        await offer(id);
        const resource = {resourceType: 'drivers', resourceId: id} as const;
        const otherAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(other));
        await adminService.withLockedPermissionWrite(resource, [other.id], manager =>
            writePermissionDecisions(manager, resource, {kind: 'personal', profileId: other.id}, [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {capability: 'resource.title.edit', responsibility: 'use', value: 'allow'},
            ]));
        const metadata = await readPermissionListMetadata('drivers', id, otherAdmission);
        expect(metadata.values).toEqual({title: 'Shared journeys'});
        await savePermissionListMetadata('drivers', id, {title: 'Updated journeys'}, metadata.editToken, otherAdmission);
        await expect(savePermissionListMetadata('drivers', id, {description: 'Forbidden'}, metadata.editToken, otherAdmission))
            .rejects.toMatchObject({status: 403});
        const restricted = await readPermissionListSettings('drivers', id, otherAdmission);
        expect(restricted).toMatchObject({editableFields: ['title'], access: null, capabilities: {managePermissions: false}});
        await expect(readPreparedEntityAccess(resource, otherAdmission)).rejects.toMatchObject({status: 403});
        const eventId = await createIntegrationEvent(owner.id, 'Private parent');
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const baseline = await readPreparedPermissionAssociation(resource, ownerAdmission);
        expect(baseline.connection.event).toBeNull();
        const draft = {eventId, expectedEventId: null, editToken: baseline.editToken};
        const {reviewToken, prospectiveGroupIds} = await reviewPreparedPermissionAssociation(resource, ownerAdmission, draft);
        await expect(savePreparedPermissionAssociation(resource, ownerAdmission, draft, {reviewToken, prospectiveGroupIds}))
            .resolves.toEqual({changed: true, eventId});

        // The independent child Read leaves the identified Event private to this Profile.
        expect(await readPermissionListActionView('drivers', id, ownerAdmission))
            .toMatchObject({currentEventId: eventId, currentEventUrl: `/event/${eventId}`});
        expect(await readPermissionListActionView('drivers', id, otherAdmission))
            .toMatchObject({id, currentEventId: null, currentEventUrl: null, inheritedArchived: false});

        await archivePermissionEntity({type: 'drivers', id}, ownerAdmission);
        expect((await readPermissionListActionView('drivers', id, ownerAdmission)).archived).toBe(true);
        await restorePermissionEntity({type: 'drivers', id}, ownerAdmission);
        expect((await readPermissionListActionView('drivers', id, ownerAdmission)).archived).toBe(false);
        expect((await driverService.getDriversItems(id))).toHaveLength(1);
        await expect(deletePreparedList(id, otherAdmission, drivers.deleteEntity)).rejects.toMatchObject({status: 403});
        expect(await getListSnapshotRoot('drivers', id)).toMatchObject({eventId});
        await deletePreparedList(id, ownerAdmission, drivers.deleteEntity);
        expect(await getListSnapshotRoot('drivers', id)).toBeNull();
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
     * Separate ordinary image Read from permission to write, which requires both Read and Header Edit.
     * Read the qualified editor's token-only baseline, then change only a stored path and reject the stale comparison.
     */
    it('keeps header write baselines independent from private image reads and requires current comparison', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Private header parent');
        const id = await fixture(eventId);
        const resource = {resourceType: 'drivers', resourceId: id} as const;
        const editorTarget = {kind: 'personal', profileId: other.id} as const;
        const readerTarget = {kind: 'personal', profileId: passenger.id} as const;
        const editor = captureApiSessionAdmission(await persistIntegrationPermissionSession(other));
        const reader = captureApiSessionAdmission(await persistIntegrationPermissionSession(passenger));
        const edit = {capability: 'resource.header.edit', responsibility: 'use', value: 'allow'} as const;
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        await adminService.withLockedPermissionWrite(resource, [other.id, passenger.id], async manager => {

            // Keep the editor and reader independent of the starter Profile Read in this fixture.
            await writePermissionDecisions(manager, resource, profilePolicy, [{...read, value: 'inherit'}]);
            await writePermissionDecisions(manager, resource, editorTarget, [edit]);
            await writePermissionDecisions(manager, resource, readerTarget, [read]);
        });
        await expect(readPermissionHeaderBaseline('drivers', id, editor)).rejects.toMatchObject({status: 403});
        await expect(readPermissionHeaderBaseline('drivers', id, reader)).rejects.toMatchObject({status: 403});
        await adminService.withLockedPermissionWrite(resource, [other.id], manager =>
            writePermissionDecisions(manager, resource, editorTarget, [read]));
        const baseline = await readPermissionHeaderBaseline('drivers', id, editor);
        expect(Object.keys(baseline)).toEqual(['editToken']);
        expect(await savePermissionHeader('drivers', id, undefined, baseline.editToken, editor)).toEqual({changed: false});

        // No bytes exist at this task-owned path. Change only its stored reference
        // to test stale review without opening or deleting any unrelated file.
        const storedPath = 'artifacts/p3/uncreated-header.png';
        await updateRootHeader('drivers', id, storedPath);
        expect(await readPermissionHeaderPath({resource, session: reader})).toBe(storedPath);
        await expect(savePermissionHeader('drivers', id, undefined, baseline.editToken, editor)).rejects.toMatchObject({status: 412});
        await adminService.withLockedPermissionWrite(resource, [other.id], manager =>
            writePermissionDecisions(manager, resource, editorTarget, [{...read, value: 'inherit'}]));
        await expect(readPermissionHeaderPath({resource, session: editor})).rejects.toMatchObject({status: 403});
        await expect(readPermissionHeaderBaseline('drivers', id, editor)).rejects.toMatchObject({status: 403});
        expect((await getListSnapshotRoot('drivers', id))!.headerImg).toBe(storedPath);
        await updateRootHeader('drivers', id, null);
    }));
});
