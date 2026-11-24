
/**
 * Exercises existing feature administration over real legacy grants, persisted domain roots and reviewed comparison
 * tokens. UUID aliases identify the same stored target; absent and zero grants remain different evidence. These
 * direct controller calls retain method-specific public admission and required receipt transactions. The parent
 * alias case exercises the canonical reviewed association through its controller without sending HTTP.
 */
import type {PermissionDefaultsPatchContract} from '../../src/types/shared/ApiSchemas';
import type {SharedPermissionAdministrationPermissionFeature as PermissionFeature} from '../../src/types/tests/TestPermissionTypes';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';

import type {SessionLike} from '../../src/types/server/PermissionTypes';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import * as packing from '../../src/backend/controller/packingController';
import {reviewPreparedPermissionAssociation, savePreparedPermissionAssociation} from '../../src/backend/controller/entity/access';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import * as drivers from '../../src/backend/controller/driversController';
import * as events from '../../src/backend/controller/eventController';
import * as activity from '../../src/backend/controller/activityController';
import {eventFlow} from '../../src/backend/routes/eventFlow';
import * as adminService from '../../src/backend/modules/database/services/EntityAdminService';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {DriversList} from '../../src/backend/modules/database/entities/drivers/DriversList';
import {DriversItem} from '../../src/backend/modules/database/entities/drivers/DriversItem';
import {DriversAssignment} from '../../src/backend/modules/database/entities/drivers/DriversAssignment';
import {buildPermBundle, evaluateEntities, entityPermissionKey} from '../../src/backend/modules/permissions/legacy/evaluation';
import {PERM} from '../../src/backend/modules/lib/permissions';
import {
    createActivityPlanWithSlot, createDriversListWithItem, createIntegrationEvent, createPackingListWithItem,
    persistIntegrationPermissionSession, persistIntegrationProfile,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

const features: PermissionFeature[] = ['packing', 'drivers', 'event', 'activity'];
let owner: Profile;
let target: Profile;

/** Construct captured account/Profile authority from the saved test actor rather than submitted identity claims. */
function actor(profile: Profile): SessionLike {
    return {profile, auth: {user: profile.user!}};
}

/** Each fixture uses the production feature creator and real ORM metadata. */
async function fixture(type: PermissionFeature): Promise<string> {
    switch (type) {
        case 'packing': return (await createPackingListWithItem(owner.id))[0];
        case 'drivers': return (await createDriversListWithItem(owner.id))[0];
        case 'event': return createIntegrationEvent(owner.id, 'Shared administration');
        case 'activity': return createActivityPlanWithSlot(owner.id);
    }
}

/** Read the selected feature’s narrow defaults baseline through its real public method admission. */
function readDefaults(type: PermissionFeature, id: string, session: SessionLike) {
    switch (type) {
        case 'packing': return packing.readPackingDefaultsBaseline(id, session);
        case 'drivers': return drivers.readDriversDefaultsBaseline(id, session);
        case 'event': return events.readEventDefaultsBaseline(id, session);
        case 'activity': return activity.readActivityDefaultsBaseline(id, session);
    }
}

/** Read full settings through the feature’s independent page/actor admission and comparison projection. */
function readSettings(type: PermissionFeature, id: string, session: SessionLike) {
    switch (type) {
        case 'packing': return packing.readPackingSettings(id, session);
        case 'drivers': return drivers.readDriversSettings(id, session);
        case 'event': return events.readEventSettings(id, session);
        case 'activity': return activity.readActivitySettings(id, session);
    }
}

/** Clear a header through the actual feature method using its supplied sparse/full comparison evidence. */
function clearHeader(type: PermissionFeature, id: string, session: SessionLike, token: string) {
    switch (type) {
        case 'packing': return packing.setPackingHeader(id, undefined, session, token);
        case 'drivers': return drivers.setDriversHeader(id, undefined, session, token);
        case 'event': return events.setEventHeader(id, undefined, session, token);
        case 'activity': return activity.setActivityHeader(id, undefined, session, token);
    }
}

/** Apply only supplied audience fields through the feature’s reviewed defaults transaction. */
function updateDefaults(type: PermissionFeature, id: string, body: PermissionDefaultsPatchContract,
    session: SessionLike, token: string) {
    switch (type) {
        case 'packing': return packing.updatePackingDefaults(id, body, session, token);
        case 'drivers': return drivers.updateDriversDefaults(id, body, session, token);
        case 'event': return events.updateEventDefaults(id, body, session, token);
        case 'activity': return activity.setActivityDefaults(id, body, session, token);
    }
}

/** Read one target Profile’s narrow administrator evidence through actual method admission. */
function readAdmin(type: PermissionFeature, id: string, profileId: string, session: SessionLike) {
    switch (type) {
        case 'packing': return packing.readPackingAdminBaseline(id, profileId, session);
        case 'drivers': return drivers.readDriversAdminBaseline(id, profileId, session);
        case 'event': return events.readEventAdminBaseline(id, profileId, session);
        case 'activity': return activity.readActivityAdminBaseline(id, profileId, session);
    }
}

/**
 * Create/change/remove a real administrator grant, preserving absent-versus-zero semantics and the caller’s reviewed
 * token.
 */
function setAdmin(type: PermissionFeature, id: string, profileId: string, mask: number | null,
    session: SessionLike, token?: string) {
    switch (type) {
        case 'packing': return packing.setPackingAdmin(id, profileId, mask, session, token);
        case 'drivers': return drivers.setDriversAdmin(id, profileId, mask, session, token);
        case 'event': return events.setEventAdmin(id, profileId, mask, session, token);
        case 'activity': return activity.setActivityAdmin(id, profileId, mask, session, token);
    }
}

// Rebuilding the complete disposable schema can exceed two minutes during local
// MariaDB DDL. Only fixture initialization gets this bounded five-minute budget;
// individual tests and production operation deadlines retain their normal limits.

/** Initialize guarded storage and independent owner/target actors for real domain administration cases. */
async function prepareNativeIntegrationFixture(): Promise<void> {
    await initializeIntegrationDatabase();
    owner = await persistIntegrationProfile({name: 'Shared permission owner'});
    target = await persistIntegrationProfile({name: 'Shared permission target'});
}

/** Acquire the native fixture through tracked setup with its existing separate initialization budget. */
beforeAll(async () => { await withIntegrationDatabaseFixture(prepareNativeIntegrationFixture)(); }, 300_000);
beforeEach(drainIntegrationDatabaseFixtures);
afterEach(drainIntegrationDatabaseFixtures);
afterAll(async () => {

    /** Drain tracked work before closing the database owner. */
    await drainIntegrationDatabaseFixtures();
    await closeIntegrationDatabase();
});

/**
 * Compare actual feature controllers’ existing grants, UUID identity, evidence and precommit receipt boundaries.
 */
describe('shared permission administration through actual feature controllers', () => {

    /**
     * Resolve real root/item aliases through edits and membership removal, then retain item scope and current
     * admission refusals.
     */
    it.each(['packing', 'drivers'] as const)('%s resolves UUID aliases across item reads, commands and actual membership removal', withIntegrationDatabaseFixture(async type => {
        const id = await fixture(type);
        const session = actor(owner);
        const read = type === 'packing' ? packing.readPackingList : drivers.readDriversList;
        const first = (await read(id, session)).data.items[0]!;
        const upperRoot = id.toUpperCase();
        const upperItem = first.id.toUpperCase();
        const roots = AppDataSource.getRepository<PackingList | DriversList>(type === 'packing' ? PackingList : DriversList);
        const items = AppDataSource.getRepository<PackingItem | DriversItem>(type === 'packing' ? PackingItem : DriversItem);
        const assignments = AppDataSource.getRepository<PackingAssignment | DriversAssignment>(type === 'packing' ? PackingAssignment : DriversAssignment);

        // The real native UUID columns return their canonical stored identity;
        // alternate request spellings must resolve to those same persisted rows.
        const storedRoot = (await roots.findOneByOrFail({id: upperRoot})).id;
        const storedItem = (await items.findOneByOrFail({id: upperItem})).id;
        expect(storedRoot).toBe(id);
        expect(storedItem).toBe(first.id);
        const baseline = type === 'packing' ? packing.readPackingItemEditBaseline : drivers.readDriversItemEditBaseline;
        const patch = type === 'packing' ? packing.updatePackingItem : drivers.updateDriversItem;
        const remove = type === 'packing' ? packing.deletePackingItem : drivers.deleteDriversItem;
        const membership = type === 'packing' ? packing.setPackingSelfAssignment : drivers.setDriversSelfAssignment;
        const removeAssignment = type === 'packing' ? packing.deletePackingAssignment : drivers.deleteDriversAssignment;
        const review = await baseline(upperRoot, upperItem, session);
        expect(review.id).toBe(storedItem);
        await patch(upperRoot, upperItem, {description: 'Reviewed through UUID aliases'}, review.editToken, session);
        expect((await items.findOneByOrFail({id: first.id})).description).toBe('Reviewed through UUID aliases');
        await expect(patch(id, first.id, {description: 'Stale'}, review.editToken, session)).rejects.toMatchObject({status: 412});

        await adminService.updatePerms(type, id, {public: 0, guest: 0, authenticated: 0, participant: 0});
        await adminService.addAdmin(type, id, target.id, PERM.ACCESS_VIEW);
        await membership(upperRoot, upperItem, true, actor(target));
        expect(await assignments.findOneBy({item: {id: storedItem}, profile: {id: target.id}})).not.toBeNull();
        await membership(id, upperItem, false, actor(target));
        expect(await assignments.findOneBy({item: {id: storedItem}, profile: {id: target.id}})).toBeNull();
        await membership(upperRoot, storedItem, true, actor(target));
        const saved = await assignments.findOneByOrFail({item: {id: storedItem}, profile: {id: target.id}});
        await removeAssignment(upperRoot, String(saved.id), session);
        expect(await assignments.findOneBy({id: saved.id})).toBeNull();

        const foreign = await fixture(type);
        await expect(baseline(foreign.toUpperCase(), storedItem, session)).rejects.toMatchObject({status: 404});
        await expect(baseline(id, randomUUID(), session)).rejects.toMatchObject({status: 404});
        await expect(baseline(id, storedItem, actor(target))).rejects.toMatchObject({status: 403});
        await expect(remove(id, storedItem, actor(target))).rejects.toMatchObject({status: 403});
        expect(await items.findOneBy({id: storedItem})).not.toBeNull();
        await remove(upperRoot, upperItem, session);
        expect(await items.findOneBy({id: storedItem})).toBeNull();
    }));

    /**
     * Submit an aliased unchanged parent with a stale comparison and inspect the lock attempts and unchanged saved row.
     */
    it('locks one logical parent once and treats an aliased existing Event selection as an unchanged choice', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'UUID parent coordination');
        const [id] = await createPackingListWithItem(owner.id);
        await AppDataSource.getRepository(PackingList).update(id, {event: {id: eventId}});
        const before = await AppDataSource.getRepository(PackingList).findOneByOrFail({id});
        const resource = {resourceType: 'packing', resourceId: id.toUpperCase()} as const;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const draft = {eventId: eventId.toUpperCase(), expectedEventId: randomUUID()};
        const {reviewToken, prospectiveGroupIds} = await reviewPreparedPermissionAssociation(resource, admission, draft);
        const queries = vi.spyOn(AppDataSource.logger, 'logQuery');
        try {

            // The current and proposed aliases share one lock. The distinct reviewed ID receives its own lock attempt.
            const result = await savePreparedPermissionAssociation(resource, admission, draft, {reviewToken, prospectiveGroupIds});
            expect(result).toEqual({changed: false, eventId});
            expect(await AppDataSource.getRepository(PackingList).findOneByOrFail({id})).toEqual(before);
            const parentLocks = queries.mock.calls.filter(([query]) => query.includes('`events`') && query.includes('FOR UPDATE'));
            expect(parentLocks.map(([, parameters]) => parameters)).toEqual([eventId, draft.expectedEventId].sort().map(parent => [parent]));
        } finally {
            queries.mockRestore();
        }
    }));

    /**
     * Treat complete aliased item order as unchanged, refuse semantic duplicates and persist an explicitly reversed
     * valid order.
     */
    it.each(['packing', 'drivers'] as const)('%s complete ordering resolves actual IDs and still rejects semantic duplicates', withIntegrationDatabaseFixture(async type => {
        const id = await fixture(type);
        const session = actor(owner);
        if (type === 'packing') await packing.createPackingItem(id, {title: 'Second', description: null, maxAssignees: 2, requiredByAll: false}, session);
        else await drivers.createDriversItem(id, {title: 'Second', description: 'Second ride', maxAssignees: 2}, session);
        const baseline = type === 'packing' ? packing.readPackingItemOrderBaseline : drivers.readDriversItemOrderBaseline;
        const reorder = type === 'packing' ? packing.reorderPackingItems : drivers.reorderDriversItems;
        const current = await baseline(id, session);
        const [first, second] = current.items;
        expect((await reorder(id.toUpperCase(), {itemIds: current.items.map(item => item.id.toUpperCase())}, current.orderToken, session)).changed).toBe(false);
        await expect(reorder(id.toUpperCase(), {itemIds: [first!.id, first!.id.toUpperCase()]}, current.orderToken, session))
            .rejects.toMatchObject({status: 409});
        expect((await baseline(id, session)).items).toEqual(current.items);
        await reorder(id.toUpperCase(), {itemIds: [second!.id.toUpperCase(), first!.id.toUpperCase()]}, current.orderToken, session);
        expect((await baseline(id, session)).items.map(item => item.id)).toEqual([second!.id, first!.id]);
    }));

    /** Resolve the individual item grant across UUID spellings without granting the root or another item. */
    it('retains an individually granted item across UUID aliases without copying its grant to another item', withIntegrationDatabaseFixture(async () => {
        const [id, item] = await createPackingListWithItem(owner.id);
        const itemId = item.id;
        await adminService.updatePerms('packing', id, {public: 0, guest: 0, authenticated: 0, participant: 0});
        await adminService.addAdmin('packingItem', itemId.toUpperCase(), target.id.toUpperCase(), PERM.EDIT_DESC);
        const bundle = await buildPermBundle({entityType: 'packing', entityId: id, ownerId: owner.id},
            [{entityType: 'packingItem', entityId: itemId, ownerId: owner.id}], actor(target));
        expect(bundle.item(itemId.toUpperCase()).has('EDIT_DESC')).toBe(true);
        expect(bundle.item(randomUUID()).has('EDIT_DESC')).toBe(false);
        expect(bundle.entity.has('EDIT_DESC')).toBe(false);
        const views = await evaluateEntities([{entityType: 'packing', entityId: id.toUpperCase(), ownerId: owner.id}], actor(target));
        expect(views.get(entityPermissionKey('packing', id))).toBeDefined();
    }));

    /**
     * Refuse unauthorized private evidence first, then retain the existing public manage-permissions grant and
     * sparse audience writes.
     */
    it.each(features)('%s checks authority before evidence and retains public sparse-audience management', withIntegrationDatabaseFixture(async type => {
        const id = await fixture(type);
        const missingProfile = randomUUID();
        await adminService.updatePerms(type, id, {public: 0, guest: 0, authenticated: 0, participant: 0});

        // Neither an absent profile nor absent comparison evidence may disclose
        // private grants to an actor lacking the method's own public permission.
        await expect(readDefaults(type, id, {})).rejects.toMatchObject({status: 403});
        await expect(readAdmin(type, id, missingProfile, {})).rejects.toMatchObject({status: 403});
        await expect(setAdmin(type, id, missingProfile, 0, {})).rejects.toMatchObject({status: 403});

        // Page/profile admission stays independent from the existing public
        // manage-permissions grant. Omitted audiences retain their saved values.
        await adminService.updatePerms(type, id, {public: PERM.MANAGE_PERMISSIONS, authenticated: PERM.EDIT_DESC});
        const baseline = await readDefaults(type, id, {});
        await updateDefaults(type, id, {guest: PERM.ACCESS_VIEW}, {}, baseline.editToken);
        expect(await adminService.getDefaultPerms(type, id)).toMatchObject({
            public: PERM.MANAGE_PERMISSIONS, authenticated: PERM.EDIT_DESC, guest: PERM.ACCESS_VIEW, participant: 0,
        });
        await expect(updateDefaults(type, id, {guest: 0}, {}, baseline.editToken)).rejects.toMatchObject({status: 412});
        expect((await adminService.getDefaultPerms(type, id)).guest).toBe(PERM.ACCESS_VIEW);
    }));

    /**
     * Reuse full/narrow settings evidence across UUID aliases while retaining stale, exact-token and
     * revoked-current-authority refusals.
     */
    it.each(features)('%s shares UUID identity across full settings, audience writes and header writes', withIntegrationDatabaseFixture(async type => {
        const id = await fixture(type);
        const session = actor(owner);
        if (type === 'activity') await adminService.updatePerms(type, id, {public: PERM.ACCESS_VIEW, guest: 0});
        const baseline = await readDefaults(type, id, session);
        const upperId = id.toUpperCase();
        const upper = await readDefaults(type, upperId, session);

        // Typed resource components align across full/narrow producers and writes;
        // unrelated field changes still do not invalidate a sparse header comparison.
        expect(upper.editToken).toBe(baseline.editToken);
        const full = await readSettings(type, upperId, session);
        expect(full.settingsToken).toBe((await readSettings(type, id, session)).settingsToken);
        if (type === 'activity') expect(baseline.defaultPermissions).toEqual(full.access!.defaults);
        if (type === 'event') {
            expect(baseline.editToken).toBe((await events.readEventSettings(id, session)).settingsToken);
        }
        const guest = baseline.defaultPermissions.guest === 0 ? PERM.ACCESS_VIEW : 0;
        await updateDefaults(type, upperId, {guest}, session, full.settingsToken);
        expect((await adminService.getDefaultPerms(type, id)).guest).toBe(guest);
        if (type === 'activity') expect(await adminService.getDefaultPerms(type, id))
            .toMatchObject({public: PERM.ACCESS_VIEW, guest: PERM.ACCESS_VIEW});
        await expect(updateDefaults(type, id, {guest: baseline.defaultPermissions.guest}, session, full.settingsToken))
            .rejects.toMatchObject({status: 412});
        await clearHeader(type, upperId, session, full.settingsToken);
        if (type === 'activity') {
            const latest = await readSettings(type, upperId, session);
            await expect(updateDefaults(type, upperId, {guest: 0}, session, latest.settingsToken.toUpperCase()))
                .rejects.toMatchObject({status: 412});
            await expect(updateDefaults(type, upperId, {guest: 0}, actor(target), latest.settingsToken))
                .rejects.toMatchObject({status: 403});
            await adminService.addAdmin(type, id, target.id, PERM.MANAGE_PERMISSIONS);
            const delegated = await readSettings(type, upperId, actor(target));
            await adminService.updateAdminPerms(type, id, target.id, 0);
            await expect(updateDefaults(type, id, {guest: 0}, actor(target), delegated.settingsToken))
                .rejects.toMatchObject({status: 403});
            expect(await adminService.getDefaultPerms(type, id)).toMatchObject({public: PERM.ACCESS_VIEW, guest});
        }
    }));

    /**
     * Reject required Drivers admin/defaults receipts after tentative writes and retain exact saved grants including
     * absent audience rows.
     */
    it('keeps Drivers receipt preparation inside both existing administration transactions', withIntegrationDatabaseFixture(async () => {
        const id = await fixture('drivers');
        const session = actor(owner);
        const failure = new Error('Fixture receipt unavailable');

        /** Fail required receipt preparation inside each existing administration transaction. */
        function rejectReceipt(): never { throw failure; }
        const admin = await drivers.readDriversAdminBaseline(id, target.id, session);
        await expect(drivers.setDriversAdmin(id, target.id, 0, session, admin.editToken, rejectReceipt)).rejects.toBe(failure);
        expect(await adminService.getAdminGrant('drivers', id, target.id)).toBeNull();

        // Persistence may omit audience rows which the read DTO projects as zero.
        // Rollback must restore those exact saved rows, including their absence.
        const savedDefaults = await adminService.getDefaultPerms('drivers', id);
        const defaults = await drivers.readDriversDefaultsBaseline(id, session);
        const nextGuest = defaults.defaultPermissions.guest === 0 ? PERM.ACCESS_VIEW : 0;
        await expect(drivers.updateDriversDefaults(id, {guest: nextGuest}, session, defaults.editToken, rejectReceipt))
            .rejects.toBe(failure);
        expect(await adminService.getDefaultPerms('drivers', id)).toEqual(savedDefaults);
    }));

    /**
     * Compare full/narrow administrator tokens across absent, zero and changed grants, then retain feature-specific
     * current authority and page admission.
     */
    it.each(features)('%s resolves full-settings administrator evidence across UUID aliases while distinguishing absent and zero grants', withIntegrationDatabaseFixture(async type => {
        const id = await fixture(type);
        const upperId = id.toUpperCase();
        const upperProfileId = target.id.toUpperCase();
        const session = actor(owner);
        const absent = await readAdmin(type, id, target.id, session);
        const upperAbsent = await readAdmin(type, upperId, upperProfileId, session);
        expect(absent.mask).toBeNull();

        // Typed UUID components share identity; absent/new-grant evidence remains
        // distinct from an existing zero mask and does not acquire target authority.
        expect(upperAbsent.editToken).toBe(absent.editToken);
        const full = await readSettings(type, upperId, session);
        await setAdmin(type, upperId, upperProfileId, 0, session, full.settingsToken);
        expect((await adminService.getAdminGrant(type, id, target.id))?.perms).toBe(0);
        await expect(setAdmin(type, id, target.id, PERM.EDIT_DESC, session, full.settingsToken))
            .rejects.toMatchObject({status: 412});

        const zeroUpperProfile = await readAdmin(type, upperId, upperProfileId, session);
        expect(zeroUpperProfile.mask).toBe(0);
        const zeroOriginalRoot = await readAdmin(type, id, upperProfileId, session);
        expect(zeroUpperProfile.editToken).toBe(zeroOriginalRoot.editToken);
        const zeroOriginalProfile = await readAdmin(type, upperId, target.id, session);
        expect(zeroUpperProfile.editToken).toBe(zeroOriginalProfile.editToken);
        const row = (await readSettings(type, upperId, session)).access!.admins.find(admin => admin.profileId === target.id)!;
        expect(row.editToken).toBe(zeroUpperProfile.editToken);
        await setAdmin(type, id, upperProfileId, PERM.EDIT_DESC, session, row.editToken);
        expect((await adminService.getAdminGrant(type, id, target.id))?.perms).toBe(PERM.EDIT_DESC);
        await expect(setAdmin(type, upperId, upperProfileId, null, session, zeroUpperProfile.editToken))
            .rejects.toMatchObject({status: 412});
        if (type === 'packing' || type === 'drivers') {

            // The former separate full-settings fixture is the same committed
            // grant journey. Compare both root spellings to its narrow command
            // token, then retain the exact changed-mask/stale-token assertions.
            const canonical = await readSettings(type, id, session);
            const alternate = await readSettings(type, upperId, session);
            const canonicalToken = canonical.access!.admins.find(admin => admin.profileId === target.id)!.editToken;
            const alternateToken = alternate.access!.admins.find(admin => admin.profileId === target.id)!.editToken;
            expect(alternateToken).toBe(canonicalToken);
            expect((await readAdmin(type, upperId, target.id, session)).editToken).toBe(canonicalToken);
            await setAdmin(type, upperId, target.id, PERM.EDIT_TITLE, session, alternateToken);
            expect((await adminService.getAdminGrant(type, id, target.id))?.perms).toBe(PERM.EDIT_TITLE);
            await expect(setAdmin(type, id, target.id, 0, session, canonicalToken)).rejects.toMatchObject({status: 412});
            if (type === 'drivers') {
                const title = await drivers.readDriversAdminBaseline(id, target.id, session);
                await drivers.setDriversAdmin(id, target.id, 0, session, title.editToken);
                expect((await drivers.readDriversAdminBaseline(id, target.id, session)).mask).toBe(0);
                await expect(drivers.setDriversAdmin(id, target.id, PERM.ACCESS_VIEW, session, title.editToken))
                    .rejects.toMatchObject({status: 412});
                await expect(drivers.readDriversAdminBaseline(id, target.id, actor(target))).rejects.toMatchObject({status: 403});

                const previousDefaults = await adminService.getDefaultPerms('drivers', id);
                const defaults = await drivers.readDriversDefaultsBaseline(id, session);
                await drivers.updateDriversDefaults(id, {authenticated: PERM.ACCESS_VIEW}, session, defaults.editToken);
                expect(await adminService.getDefaultPerms('drivers', id))
                    .toEqual({...previousDefaults, authenticated: PERM.ACCESS_VIEW});
                await expect(drivers.updateDriversDefaults(id, {authenticated: 0}, session, defaults.editToken))
                    .rejects.toMatchObject({status: 412});
                await expect(drivers.readDriversDefaultsBaseline(id, actor(target))).rejects.toMatchObject({status: 403});
            }
        }
        if (type === 'activity') {
            const delegate = await persistIntegrationProfile({name: 'Activity delegated administrator'});
            const current = await readSettings(type, id, session);
            const currentRow = current.access!.admins.find(candidate => candidate.profileId === target.id)!;
            await expect(setAdmin(type, upperId, target.id, 0, actor(delegate), currentRow.editToken))
                .rejects.toMatchObject({status: 403});
            await setAdmin(type, upperId, upperProfileId, 0, session, currentRow.editToken);
            expect((await readAdmin(type, id, target.id, session)).mask).toBe(0);
            await adminService.addAdmin(type, id, delegate.id, PERM.MANAGE_PERMISSIONS);
            const delegated = await readSettings(type, upperId, actor(delegate));
            const delegatedRow = delegated.access!.admins.find(candidate => candidate.profileId === target.id)!;
            await adminService.updateAdminPerms(type, id, delegate.id, 0);
            await expect(setAdmin(type, id, upperProfileId, PERM.ACCESS_VIEW, actor(delegate), delegatedRow.editToken))
                .rejects.toMatchObject({status: 403});
            expect((await adminService.getAdminGrant(type, id, target.id))?.perms).toBe(0);
        }
        await setAdmin(type, upperId, upperProfileId, null, session, (await readAdmin(type, id, target.id, session)).editToken);
        expect(await adminService.getAdminGrant(type, id, target.id)).toBeNull();
        if (type === 'event') {
            const defaults = await events.readEventDefaultsBaseline(id, session);
            await events.updateEventDefaults(id, {public: PERM.ACCESS_PARTICIPANTS}, session, defaults.editToken);
            expect((await events.readEventParticipants(id, {})).participants).toEqual([]);
            const absent = await events.readEventAdminBaseline(id, target.id, session);
            await events.setEventAdmin(id, target.id, PERM.ACCESS_ADMIN, session, absent.editToken);
            expect((await eventFlow.readResourceEntry(id, 'admin', actor(target))).entry.kind).toBe('render');
            const saved = await events.readEventAdminBaseline(id, target.id, session);
            await events.setEventAdmin(id, target.id, null, session, saved.editToken);
            expect((await eventFlow.readResourceEntry(id, 'admin', actor(target))).entry.kind).toBe('denied');
        }
    }));
});
