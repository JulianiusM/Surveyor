
/**
 * Exercises Packing management and mixed Overview projection through real native/versioned operations and ORM rows.
 * Cases cover creation/duplicate inputs, Event selection, field-specific actions, ordering/capacity/Everyone,
 * audience and administrator comparisons, uploaded-image cleanup, ownership, lifecycle and receipt rollback.
 * Native compatibility remains deliberate: sparse ordering, raw SQL scalar outcomes and existing overwrite
 * behavior are compared without silently imposing versioned preconditions on native hooks. Distinct persisted
 * actors and isolated per-case roots retain real authorization, transactions, constraints and cascades.
 * The mixed Overview cases also exercise independent membership and private placement across real domains.
 * Filesystem unlink alone is intercepted; selected receipt cases also supply controlled failing completion
 * callbacks through the real precommit extension. These direct operations do not establish HTTP or browser
 * behavior. Guarded schema setup and tracked drain hooks retain unfinished work before teardown.
 */

import type {NormalizedPermissionAssociationChangeContract, PackingCreateInputContract} from '../../src/types/shared/ApiSchemas';
import type {PackingManagementApiRemovalsPathPersisted, PackingManagementApiCasesValueSaved} from '../../src/types/tests/TestDomainTypes';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';

import type {PermissionCell, PermissionResourceReference, SessionLike} from '../../src/types/server/PermissionTypes';
import type {EntityMutationOutcome} from '../../src/types/server/EntityTypes';
import {readEventLinkSelection} from '../../src/backend/modules/event/linkage';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import fs from 'node:fs';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import * as adminService from '../../src/backend/modules/database/services/EntityAdminService';
import * as packingService from '../../src/backend/modules/database/services/PackingService';
import * as userService from '../../src/backend/modules/database/services/UserService';
import * as packing from '../../src/backend/controller/packingController';
import {packingFlow} from '../../src/backend/routes/packingFlow';
import {createPreparedEvent, createPreparedPacking, readPreparedDuplicate} from '../../src/backend/controller/entity/creation';
import {readPreparedPermissionAssociation, reviewPreparedPermissionAssociation,
    savePreparedPermissionAssociation} from '../../src/backend/controller/entity/access';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {readPermissionListActionView} from '../../src/backend/modules/lists/reading';
import {readPermissionPolicyEdit} from '../../src/backend/modules/permissions/delivery/access';
import {capturePermissionCommandAdmission} from '../../src/backend/modules/permissions/management/administration';
import {savePermissionAdministration} from '../../src/backend/modules/permissions/management/commands';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {readOverview, setOverviewVisibility} from '../../src/backend/controller/userController';

import {changeEntityEvent, getEntityViewAdmission} from '../../src/backend/modules/event/linkage';
import {archiveEntity, restoreEntity} from '../../src/backend/modules/entityArchival';

import {randomUUID} from 'node:crypto';
import {QueryFailedError, type EntityManager} from 'typeorm';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {DEFAULT_PERM, PERM} from '../../src/backend/modules/lib/permissions';
import {createApiRequest} from '../factories/apiActionFactory';
import {
    createEventActivityPlan, createIntegrationEvent, createPackingListWithItem, createSurveyWithCombinations,
    persistIntegrationProfile, persistIntegrationPermissionSession,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let editor: Profile;

/**
 * Project the supplied persisted account Profile and its existing User relation into a SessionLike operation input.
 * The exact actor remains available to ownership, method admission and comparison checks.
 * No Session row, authentication request or cookie is created; Guest scenarios explicitly construct their own actor.
 */
function actor(profile: Profile): SessionLike { return {profile, auth: {user: profile.user!}}; }

/**
 * Build fresh generated Packing creation input with an optional submitted Event ID and explicit defaults/items.
 * Tent and Water retain independent positions, descriptions, capacities and Everyone choices for later oracles.
 * This helper persists nothing, grants no authority and leaves parent admission, generated decoding and
 * transaction ownership with the actual creation operation and its normal adapters.
 */
function creation(eventId: string | null = null): PackingCreateInputContract {
    return {title: 'Complete packing', description: null, eventId,
        defaultPermissions: {public: PERM.ACCESS_VIEW, guest: 0, authenticated: 0, participant: 0},
        items: [{title: 'Tent', description: 'Shared shelter', maxAssignees: 2, requiredByAll: false},
        {title: 'Water', description: null, maxAssignees: 1, requiredByAll: true}]};
}

/**
 * Create one real standalone Packing list for the prepared account owner and return its stored root ID.
 * Each call receives fresh creation input and invokes the actual versioned creator without an upload.
 * No ORM, permission, lock or transaction implementation is substituted, and production failures propagate.
 */
async function fixture() { return (await packing.createPackingList(creation(), undefined, actor(owner))).id; }

/** Attach a fixture list through the current association baseline and confirmed review. */
async function attachPackingFixture(id: string, eventId: string): Promise<void> {
    const resource = {resourceType: 'packing', resourceId: id} as const;
    const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
    const baseline = await readPreparedPermissionAssociation(resource, admission);
    expect(baseline.connection.event).toBeNull();
    const draft = {eventId, expectedEventId: null, editToken: baseline.editToken};
    const {reviewToken, prospectiveGroupIds} = await reviewPreparedPermissionAssociation(resource, admission, draft);
    await expect(savePreparedPermissionAssociation(resource, admission, draft, {reviewToken, prospectiveGroupIds}))
        .resolves.toEqual({changed: true, eventId});
}

/**
 * Compare native detail/duplicate reads with versioned detail/duplicate/order baselines for one current list.
 * Use id to reload actual rows and stage only to label assertion failures; generated validators protect
 * response shapes. Expected native order comes from the existing real query because tied positions have
 * no invented insertion/UUID tiebreaker. Return those observed rows for the case's later independent writes.
 */
async function expectPackingReadOrder(id: string, stage: string) {
    const session = actor(owner);
    const list = (await packingService.getPackingListById(id))!;
    const request = createApiRequest({profileId: owner.id});

    // Read through both existing native consumers before comparing the API's
    // detail, duplicate draft and minimal order baseline on the same fixture.
    const nativeItems = await packingService.getPackingItems(id);
    const nativeView = await packing.fetchForView(list, request);
    const nativeDuplicate = await packing.fetchForDuplicate(list);
    const nativeIds = nativeItems.map(item => item.id);
    const nativeTitles = nativeItems.map(item => item.title);
    expect(nativeView.items.map(item => item.id), `${stage}: native detail`).toEqual(nativeIds);
    expect(nativeDuplicate.map(item => item.id), `${stage}: native duplicate`).toEqual(nativeIds);

    // These are production controller/DBAL reads, including their normal
    // authorization and generated response contracts; no repository is mocked.
    const versioned = (await packing.readPackingList(id, session)).data;
    const duplicate = await packing.readPackingDuplicate(id, session);
    const order = await packing.readPackingItemOrderBaseline(id, session);
    expect(contractValidator('PackingListView')(versioned)).toBe(true);
    expect(contractValidator('PackingDuplicate')(duplicate)).toBe(true);
    expect(contractValidator('ListOrderBaseline')(order)).toBe(true);
    expect(versioned.items.map(item => item.id), `${stage}: versioned detail`).toEqual(nativeIds);
    expect(duplicate.items.map(item => item.title), `${stage}: versioned duplicate`).toEqual(nativeTitles);
    expect(order.items.map(item => item.id), `${stage}: versioned order baseline`).toEqual(nativeIds);
    return nativeItems;
}

/**
 * Initialize this file's guarded disposable production-schema fixture and persist owner/editor account Profiles.
 * Cases create their own lists, grants, parent contexts and comparison evidence after this shared actor setup.
 * The tracked hook retains the real setup promise and failures under the unchanged framework budget.
 */
async function preparePackingManagementFixture(): Promise<void> {
    await initializeIntegrationDatabase();
    owner = await persistIntegrationProfile({name: 'Complete packing owner'});
    editor = await persistIntegrationProfile({name: 'Complete packing editor'});
}

beforeAll(

    /**
     * Drain previously tracked work before invoking this file's named schema/account preparation.
     * The shared wrapper retains its actual promise and errors under the existing hook budget.
     * No case-specific list, expected projection or private comparison state is shared through this setup.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();
        await withIntegrationDatabaseFixture(preparePackingManagementFixture)();
    }, 120_000);
beforeEach(drainIntegrationDatabaseFixtures);
afterEach(drainIntegrationDatabaseFixtures);
afterAll(

    /**
     * Await all registered management/Overview operations before closing the integration datasource.
     * This retains transaction and external-observation cleanup after failures without replacing test verdicts.
     * The hook performs no extra reset, retry or cancellation under a possibly unfinished SQL writer.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();
        await closeIntegrationDatabase();
    });

/**
 * Register direct Packing management scenarios that compare generated adapters with their current native owners.
 * Real persisted fixtures cover creation/order, field and method independence, current comparisons, capacity,
 * assignments, files, access settings, relinking and lifecycle completion; only the unlink seam is mocked globally.
 * Selected supplied precommit callbacks deliberately fail response preparation inside real transactions.
 * This group defines cases while surrounding hooks own database lifetime and each case retains its own outcomes.
 */
describe('complete versioned packing management', () => {
    it('preserves actual native tied-position order through detail, duplicate and order-baseline reads', withIntegrationDatabaseFixture(

        /**
         * Create through the actual native collector and post-create hook, retaining tied default positions.
         * Compare all native/versioned read orders after creation, Quick Add and partial sparse reorder without
         * asserting a new tie policy. Finish with native item/root deletion and verify unrelated roots/items survive;
         * these persistence checks preserve native compatibility rather than repairing its position/pos difference.
         */
        async function nativeTiedPositionParity() {

            // Exercise the native collector and creation hooks. Their inherited
            // position/pos mismatch intentionally leaves these three positions zero;
            // this transport comparison retains that existing creation-order behavior.
            const body = {
                title: 'Native tied-position reference', description: '', event_id: '',
                defaultPerms: {public: ['ACCESS_VIEW'], guest: []},
                items: JSON.stringify([
                    {title: 'First submitted shelter', description: '', maxAssignees: 2, requiredByAll: false},
                    {title: 'Second submitted water', description: '', maxAssignees: 2, requiredByAll: false},
                    {title: 'Third submitted food', description: '', maxAssignees: 2, requiredByAll: false},
                ]),
            };
            const parsed = Object.assign(packing.preprocessCreate(body), {_body: body});
            const id = await packing.createEntity(owner.id, parsed);
            expect(await packingService.getPackingListById(id)).toMatchObject({eventId: null});
            expect(await adminService.getDefaultPerms('packing', id)).toEqual({});
            await packing.afterCreateItems(id, parsed);
            expect(await adminService.getDefaultPerms('packing', id)).toMatchObject({public: PERM.ACCESS_VIEW, guest: 0});
            await adminService.updatePerms('packing', id, {public: PERM.ACCESS_VIEW | PERM.ITEM_EDIT, guest: PERM.ITEM_ADD});
            await packing.afterCreateItems(id, parsed);
            expect(await adminService.getDefaultPerms('packing', id)).toMatchObject({public: PERM.ACCESS_VIEW, guest: 0});
            const initial = await expectPackingReadOrder(id, 'native creation');
            expect(initial).toHaveLength(3);
            expect(initial.map(item => item.pos)).toEqual([0, 0, 0]);

            // Native Quick Add also retains its original default position. Compare
            // both surfaces after the real write, without assuming its insertion rank.
            await packing.quickAddItem((await packingService.getPackingListById(id))!,
                {title: 'Fourth quick-added torch', description: '', maxAssignees: '2'}, actor(owner));
            const added = await expectPackingReadOrder(id, 'native Quick Add');
            expect(added).toHaveLength(4);
            expect(added.map(item => item.pos)).toEqual([0, 0, 0, 0]);

            // Partial, non-dense native ordering can leave several tied rows. Its
            // existing adapter must remain intact while each API read matches it.
            await packing.reorderItems(id, [
                {itemId: added[0].id, position: 7},
                {itemId: added[1].id, position: 7},
            ]);
            const reordered = await expectPackingReadOrder(id, 'native partial reorder');
            expect(reordered.map(item => item.pos)).toEqual([0, 0, 7, 7]);

            // Native targeted hooks now consume the already observed tied-position root.
            const [unrelatedId, unrelatedItem] = await createPackingListWithItem(owner.id);
            await packing.deleteItem(initial[0].id);
            expect(await packingService.getPackingItemById(initial[0].id)).toBeNull();
            expect(await packingService.getPackingItemById(initial[1].id)).toMatchObject({entityId: id});
            expect(await packingService.getPackingItemById(unrelatedItem.id)).toMatchObject({entityId: unrelatedId});

            const list = (await packingService.getPackingListById(id))!;
            await packing.deleteEntity(list, createApiRequest({profileId: owner.id}).session);
            expect(await packingService.getPackingListById(id)).toBeNull();
            expect(await packingService.getPackingItemById(initial[1].id)).toBeNull();
            expect(await packingService.getPackingListById(unrelatedId)).toMatchObject({ownerId: owner.id});
            expect(await packingService.getPackingItemById(unrelatedItem.id)).toMatchObject({entityId: unrelatedId});

        }));

    /**
     * Compare native Event selection with create-entry and duplicate drafts for omitted, invalid, absent, private and allowed inputs.
     * Generated responses must preserve the distinction between omitted selectedEvent and explicit null.
     * A temporary parent grant permits discovery only while current; revocation removes the seed without
     * changing the source list or turning discovery into a lasting attachment grant.
     */
    it('shares native initial event admission for create and duplicate while rechecking grants after revocation', withIntegrationDatabaseFixture(async () => {
        const currentActor = actor(owner);
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const issuer = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const fields = {startDate: '2027-06-01', endDate: '2027-06-03', deadlineTz: 'UTC', permissions: {policies: [], groups: []}};
        const {id: allowed} = await createPreparedEvent({...fields, title: 'Allowed initial selection'}, undefined, admission, () => undefined);
        const {id: forbidden} = await createPreparedEvent({...fields, title: 'Private initial selection'}, undefined, issuer, () => undefined);
        const {id} = await createPreparedPacking({title: 'Source list', description: null, eventId: null,
            items: [{title: 'Source item', description: null, maxAssignees: 1, requiredByAll: false}],
            permissions: {policies: [], groups: []}}, undefined, admission, () => undefined);

        for (const eventId of [undefined, '', 'invalid-initial-selection', randomUUID(), forbidden, allowed]) {
            const native = await readEventLinkSelection(eventId, currentActor);
            const entry = await packingFlow.readCreateEntry(currentActor, undefined, eventId, admission);
            const duplicate = await readPreparedDuplicate('packing', id, admission, eventId);
            const expectedId = eventId === allowed ? allowed : null;
            expect(native?.id ?? null).toBe(expectedId);
            expect(entry.selectedEvent?.id ?? null).toBe(expectedId);
            expect(duplicate.selectedEvent?.id ?? null).toBe(expectedId);
            expect(duplicate.eventId).toBeNull();
            expect(contractValidator('NormalizedPermissionCreationEntry')(entry)).toBe(true);
            expect(contractValidator('NormalizedPackingDuplicate')(duplicate)).toBe(true);
            expect(Object.hasOwn(entry, 'selectedEvent')).toBe(eventId !== undefined);
            expect(Object.hasOwn(duplicate, 'selectedEvent')).toBe(eventId !== undefined);
        }

        // Discovery/admission is a current read, never a lasting attachment grant.
        // A later revocation removes the new URL seed without changing the source.
        const resource = {resourceType: 'event', resourceId: forbidden} as const;
        const target = {kind: 'personal', profileId: owner.id} as const;
        const issuerCommand = capturePermissionCommandAdmission(issuer);
        const baseline = await readPermissionPolicyEdit(resource, target, issuer);
        await savePermissionAdministration({resource, ...issuerCommand, groups: [], policies: [{target, entry: 'add',
            changes: [{capability: 'connections.read', responsibility: 'use', value: 'allow'},
                {capability: 'connections.manage', responsibility: 'use', value: 'allow'}], editToken: baseline.editToken}]});
        expect((await packingFlow.readCreateEntry(currentActor, undefined, forbidden, admission)).selectedEvent?.id).toBe(forbidden);

        const granted = await readPermissionPolicyEdit(resource, target, issuer);
        await savePermissionAdministration({resource, ...issuerCommand, groups: [],
            policies: [{target, entry: 'remove', changes: [], editToken: granted.editToken}]});
        expect((await readPreparedDuplicate('packing', id, admission, forbidden)).selectedEvent).toBeNull();
        const anonymous = {sessionId: 'anonymous-creation', identity: {}, recognized: false, cookiePresent: false};
        expect((await packingFlow.readCreateEntry({}, undefined, allowed, anonymous)).selectedEvent).toBeNull();
    }));

    /**
     * Reject a private parent before any new root persists, then create ordered items/defaults through the real operation.
     * On that same committed root, preserve the difference between editable empty item titles and stricter new inputs.
     * Use actual metadata/settings evidence above the old request-only size limit, while missing or oversized
     * evidence still rejects without changing the saved title.
     */
    it('commits creation order and audience defaults together and denies an unauthorized parent without partial rows', withIntegrationDatabaseFixture(async () => {
        const before = await AppDataSource.getRepository(PackingList).count();
        const forbiddenEvent = await createIntegrationEvent(editor.id, 'Private target');
        await expect(packing.createPackingList(creation(forbiddenEvent), undefined, actor(owner))).rejects.toMatchObject({status: 403});
        expect(await AppDataSource.getRepository(PackingList).count()).toBe(before);

        // After rejecting the private parent, independently verify the admitted root's ownership, item order and saved defaults.
        const id = await fixture();
        expect(await packingService.getPackingListById(id)).toMatchObject({ownerId: owner.id});
        const view = await packing.readPackingList(id, actor(owner));
        expect(view.data.items.map(item => [item.title, item.position])).toEqual([['Tent', 0], ['Water', 1]]);
        expect(view.data.items.every(item => item.assignedCount === 0)).toBe(true);
        expect(await adminService.getDefaultPerms('packing', id)).toEqual(creation().defaultPermissions);
        expect(contractValidator('PackingListView')(view.data)).toBe(true);
        expect(contractValidator('ListSettings')(await packing.readPackingSettings(id, actor(owner)))).toBe(true);

        // Continue on this same successfully committed root.
        {
            const original = (await packing.readPackingList(id, actor(owner))).data.items[0];
            await packing.updatePackingItem(id, original.id, {title: ''}, original.editToken, actor(owner));
            expect((await packingService.getPackingItemById(original.id))!.title).toBe('');
            const view = (await packing.readPackingList(id, actor(owner))).data;
            expect(view.items.find(item => item.id === original.id)?.title).toBe('');
            expect(contractValidator('PackingListView')(view)).toBe(true);
            const duplicate = await packing.readPackingDuplicate(id, actor(owner));
            expect(duplicate.items[0].title).toBe('');
            expect(contractValidator('PackingDuplicate')(duplicate)).toBe(true);
            expect(contractValidator('PackingCreateInput')({...creation(), items: duplicate.items})).toBe(false);
            expect((await packingService.getPackingListById(id))!.title).toBe(creation().title);
        }

        // Continue on this same successfully committed root.
        {
            const session = actor(owner);
            const metadata = await packing.readPackingMetadata(id, session);
            const settings = await packing.readPackingSettings(id, session);

            // Exercise actual controller projections, including private access-field
            // hashes. These usable baselines exceed the retired request-only limit.
            expect(metadata.etag.length).toBeGreaterThan(512);
            expect(settings.settingsToken.length).toBeGreaterThan(512);
            expect(contractValidator('ComparisonToken')(metadata.etag)).toBe(true);
            expect(contractValidator('FieldComparisonToken')(settings.settingsToken)).toBe(true);
            await expect(packing.patchPackingMetadata(id, {title: 'Shared token accepted'}, metadata.etag, session)).resolves.toBeDefined();
            await expect(packing.updatePackingDefaults(id, {guest: PERM.ACCESS_VIEW}, session, settings.settingsToken)).resolves.toEqual({changed: true});

            // Oversized comparison evidence remains a 412 after authorization, with
            // no persisted change. Missing evidence retains its separate 428 outcome.
            await expect(packing.patchPackingMetadata(id, {title: 'Must not save'}, 'x'.repeat(4097), session)).rejects.toMatchObject({status: 412});
            await expect(packing.patchPackingMetadata(id, {title: 'Must not save'}, undefined, session)).rejects.toMatchObject({status: 428});
            expect((await packingService.getPackingListById(id))!.title).toBe('Shared token accepted');
        }
    }));

    /**
     * Compare root and child display grants with Packing's actual metadata-method requirement.
     * Ungrantable mixed fields reject atomically; a valid child title/capacity edit persists and invalidates its old token.
     * Finally replace the root grant with description-only permission and inspect independently projected child capabilities.
     */
    it('preserves independent child fields and the packing ITEM_EDIT_META exception', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const first = (await packing.readPackingList(id, actor(owner))).data.items[0];
        await adminService.addAdmin('packing', id, editor.id, PERM.ITEM_EDIT_META);
        let view = (await packing.readPackingList(id, actor(editor))).data;
        expect(view.items[0].capabilities).toEqual({showTitleEdit: false, showCapacityEdit: false,
            editTitle: false, editDescription: false, editCapacity: false, editRequired: false, removeItem: false, removeAssignments: false});

        // Child display bits alone still lack Packing's metadata method grant; inspect capabilities before adding it.
        await adminService.addAdmin('packingItem', first.id, editor.id, PERM.EDIT_TITLE | PERM.EDIT_CAPACITY);
        view = (await packing.readPackingList(id, actor(editor))).data;
        expect(view.items[0].capabilities).toMatchObject({showTitleEdit: false, showCapacityEdit: false,
            editTitle: false, editCapacity: false, editDescription: false, editRequired: false});

        // Display-only grants expose readable values, while both editor
        // availability and mutation retain the actual metadata method grant.
        await expect(packing.updatePackingItem(id, first.id, {title: 'Display grant only'}, view.items[0].editToken, actor(editor)))
            .rejects.toMatchObject({status: 403});
        await adminService.updateAdminPerms('packingItem', first.id, editor.id, PERM.EDIT_TITLE | PERM.EDIT_CAPACITY | PERM.EDIT_META);
        view = (await packing.readPackingList(id, actor(editor))).data;
        expect(view.items[0].capabilities).toMatchObject({showTitleEdit: true, showCapacityEdit: true, editTitle: true, editCapacity: true});
        await expect(packing.updatePackingItem(id, first.id, {title: 'Must not save', description: 'Forbidden'}, view.items[0].editToken, actor(editor))).rejects.toMatchObject({status: 403});
        await packing.updatePackingItem(id, first.id, {title: 'My title', maxAssignees: 3}, view.items[0].editToken, actor(editor));
        await expect(packing.updatePackingItem(id, first.id, {title: 'Stale'}, view.items[0].editToken, actor(editor))).rejects.toMatchObject({status: 412});
        expect((await packingService.getPackingItemById(first.id))!.title).toBe('My title');
        await adminService.updateAdminPerms('packing', id, editor.id, PERM.ITEM_EDIT_DESC);
        view = (await packing.readPackingList(id, actor(editor))).data;
        expect(view.items[1].capabilities).toMatchObject({editTitle: false, editDescription: true, editRequired: false});
    }));

    /**
     * Grant item addition to the editor and verify saved creator-derived actions plus the appended position.
     * Reject the created item under another root and reject an order captured before that addition.
     * A fresh complete order then persists exactly as submitted through the actual locked versioned command.
     */
    it('preserves quick-add creator ownership, validates root scope, and rejects stale ordering after additions', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const foreign = await fixture();
        await adminService.addAdmin('packing', id, editor.id, PERM.ITEM_ADD);
        const baseline = (await packing.readPackingList(id, actor(owner))).data;

        // Add through the real creator-owned operation; the new row must retire the old complete-order baseline.
        const created = await packing.createPackingItem(id, {title: 'Added by participant', description: null, maxAssignees: 2, requiredByAll: false}, actor(editor));
        const added = (await packing.readPackingList(id, actor(editor))).data.items.find(item => item.id === created.id)!;
        expect(added.position).toBe(2);
        expect(Object.values(added.capabilities).every(Boolean)).toBe(true);
        await expect(packing.updatePackingItem(foreign, created.id, {title: 'Foreign'}, added.editToken, actor(owner))).rejects.toMatchObject({status: 404});
        await expect(packing.reorderPackingItems(id, {itemIds: baseline.items.map(item => item.id).reverse()}, baseline.orderToken, actor(owner))).rejects.toMatchObject({status: 412});
        const current = (await packing.readPackingList(id, actor(owner))).data;
        const order = current.items.map(item => item.id).reverse();
        await packing.reorderPackingItems(id, {itemIds: order}, current.orderToken, actor(owner));
        expect((await packing.readPackingList(id, actor(owner))).data.items.map(item => item.id)).toEqual(order);
    }));

    /**
     * Create and update defaults containing a real named bit plus an otherwise unnamed numeric bit.
     * Versioned numeric-mask writes must preserve every authored bit in stored defaults.
     * The native matrix decoder retains its named-key format: submitting the raw number there clears only
     * the selected audience and does not reinterpret or overwrite unrelated masks.
     */
    it('preserves all authored numeric default-mask bits without changing the native permission-key decoder', withIntegrationDatabaseFixture(async () => {

        // Use a literal unnamed bit to detect accidental loss when the versioned adapter stores numeric masks.
        const mask = PERM.ACCESS_VIEW | (1 << 24);
        const body = creation();
        body.defaultPermissions.public = mask;
        const id = (await packing.createPackingList(body, undefined, actor(owner))).id;
        expect(await adminService.getDefaultPerms('packing', id)).toMatchObject({public: mask});
        const settings = await packing.readPackingSettings(id, actor(owner));
        await packing.updatePackingDefaults(id, {guest: mask}, actor(owner), settings.settingsToken);
        expect(await adminService.getDefaultPerms('packing', id)).toMatchObject({public: mask, guest: mask});

        // Native matrix fields have always carried named keys. A raw numeric
        // scalar remains an unknown key and clears only its submitted audience.
        await packing.updateSettings(id, {defaultPerms: {guest: mask}});
        expect(await adminService.getDefaultPerms('packing', id)).toMatchObject({public: mask, guest: 0});
    }));

    /**
     * Exercise native sparse, foreign and repeated item positions against real rows, then preserve its partial-write failure behavior.
     * A later invalid SQL scalar must not roll back an already committed native row.
     * Versioned reordering separately rejects revoked authority, incomplete sets and duplicates while keeping
     * the actual prior order; it must not silently impose those rules on the native writer.
     */
    it('retains native sparse positions and partial failures while versioned ordering requires current authority and a complete set', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const original = (await packing.readPackingList(id, actor(owner))).data;
        const first = original.items[0];
        const second = original.items[1];
        const foreign = await fixture();
        const foreignItem = (await packing.readPackingList(foreign, actor(owner))).data.items[0];

        // Original native ordering accepts explicit, sparse positions and ignores
        // rows outside its root. It has never required a complete rendered table.
        await packing.reorderItems(id, [{itemId: first.id, position: 7}, {itemId: foreignItem.id, position: 9}]);
        expect(await packingService.getPackingItemById(first.id)).toMatchObject({pos: 7});
        expect(await packingService.getPackingItemById(second.id)).toMatchObject({pos: 1});
        expect(await packingService.getPackingItemById(foreignItem.id)).toMatchObject({pos: 0});
        await packing.reorderItems(id, [{itemId: first.id, position: 8}, {itemId: first.id, position: 9}]);
        expect(await packingService.getPackingItemById(first.id)).toMatchObject({pos: 9});

        // A later malformed SQL scalar must not retroactively roll back a native
        // row already saved. Only the versioned command owns an atomic full order.
        await expect(packing.reorderItems(id, [{itemId: first.id, position: 11},
        {itemId: second.id, position: 'not-a-number'}])).rejects.toBeInstanceOf(QueryFailedError);
        expect(await packingService.getPackingItemById(first.id)).toMatchObject({pos: 11});
        expect(await packingService.getPackingItemById(second.id)).toMatchObject({pos: 1});

        await adminService.addAdmin('packing', id, editor.id, PERM.ITEM_EDIT);
        const reviewed = (await packing.readPackingList(id, actor(editor))).data;
        await adminService.removeAdmin('packing', id, editor.id);
        await expect(packing.reorderPackingItems(id, {itemIds: reviewed.items.map(item => item.id)}, reviewed.orderToken, actor(editor)))
            .rejects.toMatchObject({status: 403});
        const ownerReview = (await packing.readPackingList(id, actor(owner))).data;
        await expect(packing.reorderPackingItems(id, {itemIds: [first.id]}, ownerReview.orderToken, actor(owner)))
            .rejects.toMatchObject({status: 409});
        await expect(packing.reorderPackingItems(id, {itemIds: [first.id, first.id]}, ownerReview.orderToken, actor(owner)))
            .rejects.toMatchObject({status: 409});
        expect((await packing.readPackingList(id, actor(owner))).data.items.map(item => item.id)).toEqual(reviewed.items.map(item => item.id));
    }));

    /**
     * Preserve the native Everyone writer's omitted flag, raw numeric-string storage and strict-SQL textual rejection.
     * A proper versioned boolean can then clear the same saved value.
     * Missing native rows retain their distinct acknowledged Everyone and failed-description outcomes;
     * these assertions protect established operation differences rather than a new uniform decoder.
     */
    it('retains raw native Everyone persistence and its omitted-flag and vanished-row outcomes', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const item = (await packing.readPackingList(id, actor(owner))).data.items[0];
        await expect(packing.updateRequired(item.id, {})).resolves.toBe('Requirement updated');
        expect(Boolean((await packingService.getPackingItemById(item.id))!.requiredByAll)).toBe(false);

        // The native writer forwards raw values to a tinyint column. Textual
        // booleans are not JSON booleans and retain MariaDB's scalar rejection.
        await expect(packing.updateRequired(item.id, {flag: 'false'})).rejects.toBeInstanceOf(QueryFailedError);
        await expect(packing.updateRequired(item.id, {flag: '1'})).resolves.toBe('Requirement updated');
        expect(Boolean((await packingService.getPackingItemById(item.id))!.requiredByAll)).toBe(true);
        const current = (await packing.readPackingList(id, actor(owner))).data.items.find(row => row.id === item.id)!;
        await packing.updatePackingItem(id, item.id, {requiredByAll: false}, current.editToken, actor(owner));
        expect(Boolean((await packingService.getPackingItemById(item.id))!.requiredByAll)).toBe(false);
        await expect(packing.updateRequired(randomUUID(), {flag: true})).resolves.toBe('Requirement updated');
        await expect(packing.updateItemDescription(randomUUID(), {description: 'Vanished row'}))
            .rejects.toMatchObject({status: 500, message: 'Unknown error while saving'});
    }));

    /**
     * Compare a participant's hidden removal handle with the actual owner-visible assignment ID.
     * Foreign-root, noncanonical and unauthorized removal reject; the owner can remove the row and later delete the assigned item.
     * Reload actual items/counts to verify the assignment cascade beyond a success acknowledgement.
     */
    it('reveals assignment handles only for allowed removal, rejects foreign handles, and cascades item deletion', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const foreign = await fixture();
        const item = (await packing.readPackingList(id, actor(owner))).data.items[0];
        await packing.setPackingSelfAssignment(id, item.id, true, actor(editor));
        expect((await packing.readPackingList(id, actor(editor))).data.items[0].assignees).toEqual([{name: editor.name, assignmentId: null}]);

        // Only the owner projection supplies removal handles; validate containment and authority before deleting the saved row.
        const roster = (await packing.readPackingList(id, actor(owner))).data.items[0].assignees;
        expect(roster).toBeDefined();
        if (!roster) throw new Error('The admitted named item must retain its actual participant roster.');
        const assignment = roster[0].assignmentId!;
        for (const terminator of ['\n', '\r', '\u2028', '\u2029']) {
            await expect(packing.deletePackingAssignment(id, assignment + terminator, actor(owner)))
                .rejects.toMatchObject({code: 'VALIDATION_FAILED'});
        }
        await expect(packing.deletePackingAssignment(foreign, assignment, actor(owner))).rejects.toMatchObject({status: 404});
        await expect(packing.deletePackingAssignment(id, assignment, actor(editor))).rejects.toMatchObject({status: 403});
        await packing.deletePackingAssignment(id, assignment, actor(owner));
        await packing.setPackingSelfAssignment(id, item.id, true, actor(editor));
        await packing.deletePackingItem(id, item.id, actor(owner));
        expect(await packingService.getPackingAssignmentCounts(id)).not.toHaveProperty(item.id);
        expect(await packingService.getPackingItemById(item.id)).toBeNull();
    }));

    /**
     * A title-only administrator sees no private access settings while the owner's baseline requires comparison evidence.
     * A native default change invalidates old settings; a fresh target-specific administrator token permits granting.
     * Stale broad evidence cannot erase that grant, while a freshly reviewed per-admin token removes it.
     */
    it('keeps private access settings absent and refuses ACL drafts invalidated by a legacy writer', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        await adminService.addAdmin('packing', id, editor.id, PERM.EDIT_TITLE);
        expect((await packing.readPackingSettings(id, actor(editor))).access).toBeNull();

        // Capture the actual settings baseline before a native writer changes the compared audience state.
        const initial = await packing.readPackingSettings(id, actor(owner));
        await expect(packing.updatePackingDefaults(id, creation().defaultPermissions, actor(owner))).rejects.toMatchObject({status: 428});
        await adminService.updatePerms('packing', id, {guest: PERM.ITEM_ADD});
        await expect(packing.updatePackingDefaults(id, creation().defaultPermissions, actor(owner), initial.settingsToken)).rejects.toMatchObject({status: 412});
        const current = await packing.readPackingSettings(id, actor(owner));
        await packing.setPackingAdmin(id, editor.id, PERM.MANAGE_PERMISSIONS, actor(owner), current.access!.admins.find(admin => admin.profileId === editor.id)!.editToken);
        await expect(packing.setPackingAdmin(id, editor.id, 0, actor(owner), current.settingsToken)).rejects.toMatchObject({status: 412});
        const fresh = await packing.readPackingSettings(id, actor(owner));
        await packing.setPackingAdmin(id, editor.id, null, actor(owner), fresh.access!.admins.find(admin => admin.profileId === editor.id)!.editToken);
        expect(await adminService.isAdmin('packing', id, editor.id)).toBe(false);
    }));

    /**
     * Save independent item fields and audience defaults from their original baselines, rejecting only stale touched fields.
     * Header and administrator evidence remain valid across unrelated ACL changes.
     * An independently added or edited grant cannot be silently replaced by an old add/update baseline,
     * even when desired numeric masks happen to match.
     */
    it('lets disjoint item and setup edits complete while rejecting changed touched fields', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const initial = (await packing.readPackingList(id, actor(owner))).data;
        const item = initial.items[0];
        await packing.updatePackingItem(id, item.id, {description: 'Another client description'}, item.editToken, actor(owner));
        await packing.updatePackingItem(id, item.id, {title: 'Independent title'}, item.editToken, actor(owner));
        await expect(packing.updatePackingItem(id, item.id, {description: 'Stale overwrite'}, item.editToken, actor(owner)))
            .rejects.toMatchObject({status: 412});
        expect(await packingService.getPackingItemById(item.id)).toMatchObject({title: 'Independent title', description: 'Another client description'});

        // Audience cells compare independently just like item fields; a stale touched audience must still reject.
        const settings = await packing.readPackingSettings(id, actor(owner));
        await packing.updatePackingDefaults(id, {guest: PERM.ITEM_ADD}, actor(owner), settings.settingsToken);
        await packing.updatePackingDefaults(id, {participant: PERM.ACCESS_VIEW}, actor(owner), settings.settingsToken);
        await expect(packing.updatePackingDefaults(id, {guest: 0}, actor(owner), settings.settingsToken)).rejects.toMatchObject({status: 412});

        // An independent ACL edit never invalidates a header or another administrator's mask.
        await packing.setPackingHeader(id, undefined, actor(owner), settings.settingsToken);
        await packing.setPackingAdmin(id, editor.id, PERM.EDIT_TITLE, actor(owner), settings.settingsToken);
        const adminBaseline = (await packing.readPackingSettings(id, actor(owner))).access!.admins.find(admin => admin.profileId === editor.id)!;
        await packing.updatePackingDefaults(id, {public: PERM.ACCESS_VIEW | PERM.ITEM_ADD}, actor(owner),
            (await packing.readPackingSettings(id, actor(owner))).settingsToken);
        await packing.setPackingAdmin(id, editor.id, PERM.EDIT_DESC, actor(owner), adminBaseline.editToken);
        await expect(packing.setPackingAdmin(id, editor.id, PERM.EDIT_TITLE, actor(owner), adminBaseline.editToken)).rejects.toMatchObject({status: 412});

        // A stale add cannot silently replace an independently added grant, even if desired masks match.
        await expect(packing.setPackingAdmin(id, editor.id, PERM.EDIT_DESC, actor(owner), settings.settingsToken)).rejects.toMatchObject({status: 412});
    }));

    /**
     * Intercept unlink alone and observe the actual saved image reference at every cleanup call.
     * A failed token removes only its unaccepted upload; successful replacement unlinks the old path after
     * the new one persists. Native deletion clears the committed reference too; finally awaits observations
     * and restores the spy so neither asynchronous reloads nor a filesystem replacement escape the case.
     */
    it('shares native image replacement policy while v1 cleans only failed uploads and unlinks the old image after commit', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const oldPath = 'uploads/existing-packing-header.jpg';
        const newPath = 'uploads/approved-packing-header.png';
        const rejectedPath = 'uploads/rejected-packing-header.png';
        await packingService.updateHeaderImage(id, oldPath);
        const baseline = await packing.readPackingSettings(id, actor(owner));
        const removals: PackingManagementApiRemovalsPathPersisted[] = [];
        const observations: Promise<void>[] = [];

        // File unlink is the true external side effect. Keep the controller,
        // TypeORM metadata, locked transaction and committed image column real.
        const unlink = vi.spyOn(fs.promises, 'unlink').mockImplementation(

            /**
             * Replace only filesystem unlink with an observation of the real list's currently persisted header path.
             * Capture the supplied path and retain the asynchronous reload in observations so the case can await
             * completion on success and failure. Authorization, locked Save and commit remain production operations;
             * this callback records their visible state at cleanup rather than pretending a file was physically removed.
             */
            function observeUnlink(path) {
                const observation = packingService.getPackingListById(id).then(

                    /**
                     * Record the requested unlink path beside the actual list header returned by the observation's ORM read.
                     * Both values are kept for later ordering assertions distinguishing failed-upload cleanup from postcommit
                     * replacement cleanup. The callback does not write the list, remove a file or alter the Save result.
                     */
                    function recordPersistedHeader(list) {
                        removals.push({path: String(path), persisted: list?.headerImg});
                    });
                observations.push(observation);
                return observation;
            });
        try {
            await expect(packing.setPackingHeader(id,
                {path: rejectedPath, mimetype: 'image/png'} as Express.Multer.File, actor(owner), 'stale-token'))
                .rejects.toMatchObject({status: 412});
            await Promise.all(observations);
            expect(removals).toEqual([{path: rejectedPath, persisted: oldPath}]);
            expect(await packingService.getPackingListById(id)).toMatchObject({headerImg: oldPath});

            await expect(packing.setPackingHeader(id,
                {path: newPath, mimetype: 'image/png'} as Express.Multer.File, actor(owner), baseline.settingsToken))
                .resolves.toEqual({changed: true});
            await Promise.all(observations);
            expect(removals).toEqual([
                {path: rejectedPath, persisted: oldPath}, {path: oldPath, persisted: newPath},
            ]);
            expect(await packingService.getPackingListById(id)).toMatchObject({headerImg: newPath});

            const nativeEntity = (await packingService.getPackingListById(id))!;
            await expect(packing.deleteHeaderImg(nativeEntity)).resolves.toBe('Image deleted');
            await Promise.all(observations);
            expect(removals.at(-1)).toEqual({path: newPath, persisted: null});
        } finally {
            await Promise.allSettled(observations);
            unlink.mockRestore();
        }
    }));

    /**
     * Race an editor and owner changing the same description and require one committed result plus one real conflict.
     * Persist two assignments, reduce capacity below their count and retain both historical rows.
     * An already assigned owner remains idempotently assigned, while a new competitor receives the actual
     * full-capacity refusal instead of displacing existing participants.
     */
    it('serializes public description edits and retains assignments when reducing a capacity', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        await adminService.updatePerms('packing', id, {public: PERM.ACCESS_VIEW | PERM.ITEM_EDIT_DESC});
        const first = (await packing.readPackingList(id, actor(editor))).data.items[0];
        const second = (await packing.readPackingList(id, actor(owner))).data.items[0];

        // Run both real description writers together and retain each outcome before inspecting capacity behavior.
        const edits = await Promise.allSettled([
            packing.updatePackingItem(id, first.id, {description: 'Public edit'}, first.editToken, actor(editor)),
            packing.updatePackingItem(id, second.id, {description: 'Organizer edit'}, second.editToken, actor(owner)),
        ]);
        expect(edits.filter(result => result.status === 'fulfilled')).toHaveLength(1);
        expect(edits.filter(result => result.status === 'rejected')).toEqual([
            expect.objectContaining({reason: expect.objectContaining({status: 412})}),
        ]);

        // Capacity reduction preserves existing assignments and desired-membership idempotency, while excluding a new contender.
        await packing.setPackingSelfAssignment(id, first.id, true, actor(editor));
        await packing.setPackingSelfAssignment(id, first.id, true, actor(owner));
        expect(await packingService.getPackingAssignmentCounts(id)).toEqual({[first.id]: 2});
        const capacityBaseline = (await packing.readPackingList(id, actor(owner))).data.items[0];
        await packing.updatePackingItem(id, first.id, {maxAssignees: 1}, capacityBaseline.editToken, actor(owner));
        expect((await packing.readPackingList(id, actor(owner))).data.items[0]).toMatchObject({assignedCount: 2, maxAssignees: 1});
        expect(await packing.setPackingSelfAssignment(id, first.id, true, actor(owner))).toMatchObject({assignedCount: 2});
        const another = await persistIntegrationProfile({name: 'Capacity competitor'});
        await expect(packing.setPackingSelfAssignment(id, first.id, true, actor(another))).rejects.toMatchObject({status: 409});
    }));

    /**
     * Apply an explicit matrix of raw numeric/null/text/overflow inputs to two independently saved items.
     * The real SQL boundary determines rounding or rejection; both native and versioned reads must match
     * literal expected saved values and keep rejected rows unchanged. No mocked coercion, engine setting
     * change or application clamp substitutes for the supported strict-SQL fixture behavior.
     */
    it('preserves native and versioned capacity inputs through strict MariaDB rounding and rollback', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const cases: PackingManagementApiCasesValueSaved[] = [
            {value: '0', saved: 0}, {value: '-1', saved: -1}, {value: null, saved: null},
            {value: ''}, {value: 'not-a-number'},
            {value: '1.5', saved: 2}, {value: '-1.5', saved: -2},
            {value: '2.499', saved: 2}, {value: '2.5', saved: 3},
            {value: '-2147483648', saved: -2147483648}, {value: '2147483647', saved: 2147483647},
            {value: '-2147483648.4', saved: -2147483648}, {value: '2147483647.4', saved: 2147483647},
            {value: '-2147483649'}, {value: '2147483648'},
            {value: 0, saved: 0}, {value: -1.5, saved: -2},
        ];

        // Two independent rows expose shared JS coercion mistakes as literal SQL outcomes.
        // Native persistence and the v1 transaction remain real; no SQL boundary is mocked.
        // Blank/overflow rejection requires the supported strict-SQL test environment.
        // The runtime forwards raw values and does not impose that server setting.
        for (const scenario of cases) {
            const before = (await packing.readPackingList(id, actor(owner))).data.items;
            const native = before[0];
            const versioned = before[1];
            const nativeWrite = packing.updateItemAttr(native.id,
                {field: 'maxAssignees', value: scenario.value});
            if (Object.hasOwn(scenario, 'saved')) await nativeWrite;
            else await expect(nativeWrite).rejects.toBeInstanceOf(QueryFailedError);
            const versionedWrite = packing.updatePackingItem(id, versioned.id, {maxAssignees: scenario.value}, versioned.editToken, actor(owner));
            if (Object.hasOwn(scenario, 'saved')) await versionedWrite;
            else await expect(versionedWrite).rejects.toBeInstanceOf(QueryFailedError);

            const after = (await packing.readPackingList(id, actor(owner))).data.items;
            expect(after[0]).toMatchObject({maxAssignees: Object.hasOwn(scenario, 'saved') ? scenario.saved : native.maxAssignees, assignedCount: 0});
            expect(after[1]).toMatchObject({maxAssignees: Object.hasOwn(scenario, 'saved') ? scenario.saved : versioned.maxAssignees, assignedCount: 0});
        }
    }));

    /**
     * Native description changes invalidate versioned evidence, while native item hooks retain their existing overwrite semantics.
     * Native properties independently reject unsupported body keys and preserve unrelated fields.
     * After real relinking, a previously captured native entity context must retain its established conflict
     * status/message rather than receiving a silently added versioned comparison protocol.
     */
    it('rejects stale versioned edits after native writes while retaining original native overwrite and property-context behavior', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        await adminService.updatePerms('packing', id, {public: PERM.ACCESS_VIEW | PERM.ITEM_EDIT_DESC});
        const frontendBaseline = (await packing.readPackingList(id, actor(editor))).data.items[0];
        await packing.updateItemDescription(frontendBaseline.id, {description: 'Native edit'});
        await expect(packing.updatePackingItem(id, frontendBaseline.id, {description: 'Stale frontend edit'}, frontendBaseline.editToken, actor(editor)))
            .rejects.toMatchObject({status: 412});
        const current = (await packing.readPackingList(id, actor(editor))).data.items[0];
        await packing.updatePackingItem(id, current.id, {description: 'Frontend edit'}, current.editToken, actor(editor));

        // Legacy item endpoints ignore extra expectedValue fields. A versioned
        // token must protect the API without silently adding native preconditions.
        await packing.updateItemDescription(current.id, {description: 'Stale native edit', expectedValue: current.description});
        expect((await packingService.getPackingItemById(current.id))!.description).toBe('Stale native edit');
        await expect(packing.updatePackingItem(id, current.id, {description: 'Stale frontend edit'}, current.editToken, actor(editor)))
            .rejects.toMatchObject({status: 412});
        await packing.updateItemAttr(current.id, {field: 'title', value: 'Updated item'});
        expect((await packingService.getPackingItemById(current.id))!.title).toBe('Updated item');

        const entity = (await packingService.getPackingListById(id))!;
        const metadata = await packing.readPackingMetadata(id, actor(owner));
        await packing.patchPackingMetadata(id, {title: 'Frontend setup edit'}, metadata.etag, actor(owner));

        // Unlike item endpoints, original native properties reject unsupported
        // body keys through Joi. Their unchanged error is validation, not a new412.
        await expect(packing.updateProperties(entity, {title: 'Stale native setup', expectedValues: {title: entity.title}}))
            .rejects.toMatchObject({status: 400});
        await packing.updateProperties(entity, {description: 'Independent native setup'});
        expect(await packingService.getPackingListById(id)).toMatchObject({title: 'Frontend setup edit', description: 'Independent native setup'});

        // A relink after native route discovery supersedes that route's permission
        // context. The original native root transaction rejects that stale captured
        // entity; the literal protects its unchanged native conflict wording.
        const eventId = await createIntegrationEvent(owner.id, 'Relinked metadata parent');
        await attachPackingFixture(id, eventId);
        const conflict = {status: 409, message: 'The linked event changed. Reload and try again.'};
        await expect(packing.updateProperties(entity, {title: 'Retired native context'})).rejects.toMatchObject(conflict);
        expect(await packingService.getPackingListById(id)).toMatchObject({title: 'Frontend setup edit', eventId});
    }));

    /**
     * Attach a private parent and grant individual root/child methods without admitting the linked detail page.
     * Native properties/item/Quick Add/header hooks retain their original route-owned admission boundary.
     * Versioned item addition can independently use its current method grant and creator/position behavior,
     * while the same actor still cannot read the linked page or unrelated settings.
     */
    it('keeps native persistence hooks independent of versioned linked-page admission', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Private native mutation parent');
        const id = await fixture();
        await attachPackingFixture(id, eventId);
        await adminService.updatePerms('packing', id, {public: 0, guest: 0, authenticated: 0, participant: 0});
        await adminService.addAdmin('packing', id, editor.id, PERM.EDIT_TITLE | PERM.ITEM_ADD | PERM.EDIT_META);
        const item = (await packing.readPackingList(id, actor(owner))).data.items[0];
        await adminService.addAdmin('packingItem', item.id, editor.id, PERM.EDIT_DESC);
        await expect(packing.readPackingList(id, actor(editor))).rejects.toMatchObject({status: 403});
        const entity = (await packingService.getPackingListById(id))!;

        // Native route middleware owns field grants; these original controller
        // hooks must not add the v1 detail-page admission check as a second policy.
        await packing.updateProperties(entity, {title: 'Native title-only grant'});
        await packing.updateItemDescription(item.id, {description: 'Native child grant'});
        await packing.quickAddItem(entity, {title: 'Native add-only grant'}, actor(editor));
        await packing.quickAddItem(entity, {title: 'Another native addition'}, actor(editor));
        const items = await packingService.getPackingItems(id);
        expect(items.map(entry => entry.title)).toEqual(expect.arrayContaining(['Tent', 'Water', 'Native add-only grant', 'Another native addition']));
        expect(items).toHaveLength(4);
        expect(items.filter(entry => entry.profileId === editor.id)).toEqual([
            expect.objectContaining({pos: 0}), expect.objectContaining({pos: 0}),
        ]);
        await packing.deleteHeaderImg(entity);
        expect(await packingService.getPackingListById(id)).toMatchObject({title: 'Native title-only grant'});
        expect(await packingService.getPackingItemById(item.id)).toMatchObject({description: 'Native child grant'});
        await adminService.updateAdminPerms('packing', id, editor.id, PERM.ITEM_ADD);
        await expect(packing.readPackingList(id, actor(editor))).rejects.toMatchObject({status: 403});
        const created = await packing.createPackingItem(id,
            {title: 'Versioned add-only grant', description: null, maxAssignees: 1, requiredByAll: false}, actor(editor));
        expect(await packingService.getPackingItemById(created.id)).toMatchObject({profileId: editor.id, pos: 2});
        await expect(packing.readPackingSettings(id, actor(editor))).rejects.toMatchObject({status: 403});
    }));

    /**
     * Grant only title and one child description on a linked root whose detail page stays private.
     * Minimal metadata/item baselines permit exactly those actual native/versioned writes without leaking other values.
     * Replace the actor's grant with permission management, save defaults through both adapters and retain
     * private page/metadata refusals instead of treating settings authority as general content access.
     */
    it('shares independently granted metadata, item and access actions while keeping private projections bounded', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const eventId = await createIntegrationEvent(owner.id, 'Action-only linked parent');
        await attachPackingFixture(id, eventId);
        await adminService.updatePerms('packing', id, {public: 0, guest: 0, authenticated: 0, participant: 0});
        await adminService.addAdmin('packing', id, editor.id, PERM.EDIT_TITLE);
        const item = (await packingService.getPackingItems(id))[0];
        await adminService.addAdmin('packingItem', item.id, editor.id, PERM.EDIT_DESC);

        // Child actions do not imply access to the linked page or its assignment rows.
        await expect(packing.readPackingList(id, actor(editor))).rejects.toMatchObject({status: 403});
        const metadata = await packing.readPackingMetadata(id, actor(editor));
        expect(metadata.data.values).toEqual({title: creation().title});
        await packing.patchPackingMetadata(id, {title: 'Independent versioned title'}, metadata.etag, actor(editor));
        const entity = (await packingService.getPackingListById(id))!;
        await packing.updateProperties(entity, {title: 'Independent native title'});
        expect(await packingService.getPackingListById(id)).toMatchObject({title: 'Independent native title'});

        // Obtain only this action's permitted current values. The actor never had
        // ACCESS_VIEW and cannot borrow a token from a previously visible full page.
        const itemBaseline = await packing.readPackingItemEditBaseline(id, item.id, actor(editor));
        expect(itemBaseline.values).toEqual({description: 'Shared shelter'});
        expect(itemBaseline.editableFields).toEqual(['description']);
        await packing.updatePackingItem(id, item.id, {description: 'Independent versioned description'}, itemBaseline.editToken, actor(editor));
        await packing.updateItemDescription(item.id, {description: 'Independent native description'});
        expect(await packingService.getPackingItemById(item.id)).toMatchObject({description: 'Independent native description'});
        const titleOnly = await packing.readPackingSettings(id, actor(editor));
        expect(titleOnly.access).toBeNull();
        expect(titleOnly.editableFields).toEqual(['title']);

        await adminService.updateAdminPerms('packing', id, editor.id, PERM.MANAGE_PERMISSIONS);
        const management = await packing.readPackingSettings(id, actor(editor));
        expect(management.editableFields).toEqual([]);
        expect(management.access).not.toBeNull();
        await packing.updatePackingDefaults(id, {guest: PERM.ITEM_ADD}, actor(editor), management.settingsToken);
        await packing.updateSettings(id, {defaultPerms: {guest: ['ITEM_EDIT']}});
        expect(await adminService.getDefaultPerms('packing', id)).toMatchObject({guest: PERM.ITEM_EDIT});
        await expect(packing.readPackingList(id, actor(editor))).rejects.toMatchObject({status: 403});
        await expect(packing.readPackingMetadata(id, actor(editor))).rejects.toMatchObject({status: 403});
    }));

    /**
     * For account and Guest Profiles, grant an item description without linked-page admission.
     * Validate that its baseline/token exposes only that field; hidden-field edits remain independent while
     * cross-actor/stale evidence and revoked methods reject. Separately grant ordering and save a complete
     * reviewed order without disclosing page, assignment or parent information.
     */
    it.each(['account', 'guest'] as const)('supplies minimal item and order baselines to a grant-only linked %s actor', withIntegrationDatabaseFixture(async identity => {
        let session = actor(editor);
        if (identity === 'guest') {
            const guest = await userService.createGuest('Grant-only Packing editor');
            session = {auth: {guest}, profile: guest.profile};
        }
        const id = await fixture();
        const foreign = identity === 'account' ? await fixture() : null;
        const eventId = await createIntegrationEvent(owner.id, 'Private edit-baseline parent');
        await attachPackingFixture(id, eventId);
        await adminService.updatePerms('packing', id, {public: 0, guest: 0, authenticated: 0, participant: 0});
        const [first, second] = await packingService.getPackingSnapshotItems(AppDataSource.manager, id);
        await adminService.addAdmin('packingItem', first.id, session.profile!.id, PERM.EDIT_DESC);

        // The actor has never read the linked page. The baseline discloses no other
        // item values, assignment identities/counts, parent context or list metadata.
        await expect(packing.readPackingList(id, session)).rejects.toMatchObject({status: 403});
        const baseline = await packing.readPackingItemEditBaseline(id, first.id, session);
        expect(baseline).toEqual({id: first.id, values: {description: 'Shared shelter'},
            editableFields: ['description'], editToken: expect.any(String)});
        expect(contractValidator('PackingItemEditBaseline')(baseline)).toBe(true);

        // Hashing a hidden, guessable field would disclose evidence even without its
        // raw value. Assert the actual public token payload contains only visible hashes.
        const payload = JSON.parse(Buffer.from(baseline.editToken.slice(6, -1), 'base64url').toString('utf8'));
        expect(Object.keys(payload.fields)).toEqual(['description']);
        if (identity === 'account') {
            await expect(packing.readPackingItemEditBaseline(id, second.id, session)).rejects.toMatchObject({status: 403});
            await expect(packing.readPackingItemEditBaseline(foreign!, first.id, session)).rejects.toMatchObject({status: 404});
            await expect(packing.readPackingItemEditBaseline(id, first.id, {})).rejects.toMatchObject({status: 403});
            await expect(packing.readPackingItemOrderBaseline(id, session)).rejects.toMatchObject({status: 403});
            await expect(packing.readPackingItemOrderBaseline(id, {})).rejects.toMatchObject({status: 403});
            await expect(packing.updatePackingItem(id, first.id, {title: 'Hidden title edit'}, baseline.editToken, session))
                .rejects.toMatchObject({status: 403});
        }

        // A visible field's token remains useful after an independent hidden-field
        // edit. Cross-actor evidence and stale writes to that same field still fail.
        const ownerBaseline = await packing.readPackingItemEditBaseline(id, first.id, actor(owner));
        await expect(packing.updatePackingItem(id, first.id, {description: 'Wrong actor evidence'}, ownerBaseline.editToken, session))
            .rejects.toMatchObject({status: 412});
        await packing.updatePackingItem(id, first.id, {title: 'Independent owner title'}, ownerBaseline.editToken, actor(owner));
        await packing.updatePackingItem(id, first.id, {description: 'Grant-only description'}, baseline.editToken, session);
        if (identity === 'account') await expect(packing.updatePackingItem(id, first.id, {description: 'Stale description'}, baseline.editToken, session))
            .rejects.toMatchObject({status: 412});
        expect(await packingService.getPackingItemById(first.id)).toMatchObject({
            title: 'Independent owner title', description: 'Grant-only description',
        });

        // Display controls and command grants retain the native asymmetry. Removing
        // the method grant revokes baseline admission and invalidates old edit authority.
        if (identity === 'account') {
            await adminService.updateAdminPerms('packingItem', first.id, session.profile!.id, PERM.EDIT_TITLE | PERM.EDIT_CAPACITY);
            await expect(packing.readPackingItemEditBaseline(id, first.id, session)).rejects.toMatchObject({status: 403});
            await expect(packing.updatePackingItem(id, first.id, {description: 'Revoked field'}, baseline.editToken, session))
                .rejects.toMatchObject({status: 403});
        }

        // ITEM_EDIT alone authorizes order review/action while linked detail and
        // parent information stay private. The same ordered query/token owns both reads.
        await adminService.addAdmin('packing', id, session.profile!.id, PERM.ITEM_EDIT);
        await expect(packing.readPackingList(id, session)).rejects.toMatchObject({status: 403});
        const order = await packing.readPackingItemOrderBaseline(id, session);
        expect(order).toEqual({items: [{id: first.id, position: 0}, {id: second.id, position: 1}], orderToken: expect.any(String)});
        expect(contractValidator('ListOrderBaseline')(order)).toBe(true);
        if (identity === 'account') await expect(packing.readPackingItemOrderBaseline(foreign!, session)).rejects.toMatchObject({status: 403});
        const currentOwnerBaseline = await packing.readPackingItemEditBaseline(id, first.id, actor(owner));
        await packing.updatePackingItem(id, first.id, {description: 'Independent of order'}, currentOwnerBaseline.editToken, actor(owner));
        await packing.reorderPackingItems(id, {itemIds: [second.id, first.id]}, order.orderToken, session);
        if (identity === 'account') await expect(packing.reorderPackingItems(id, {itemIds: [first.id, second.id]}, order.orderToken, session))
            .rejects.toMatchObject({status: 412});
        expect((await packing.readPackingItemOrderBaseline(id, session)).items).toEqual([
            {id: second.id, position: 0}, {id: first.id, position: 1},
        ]);
    }));

    /**
     * Create a real Guest/Profile and grant its administrator mask on an existing root.
     * It may read the admitted settings and duplicate draft, but create remains account-only and removal
     * remains ownership-bound. Validate the actual generated duplicate shape rather than inferring rights
     * from a settings capability label or allowing a draft to authorize creation.
     */
    it('preserves guest administration and duplicate GET but prohibits account-only creation', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const guest = await userService.createGuest('Packing guest administrator');
        const session: SessionLike = {auth: {guest}, profile: guest.profile};
        await adminService.addAdmin('packing', id, guest.profile.id, DEFAULT_PERM.ADMIN);
        const settings = await packing.readPackingSettings(id, session);
        expect(settings.capabilities).toMatchObject({duplicate: false, remove: false, managePermissions: true, editHeader: true});
        await expect(packing.createPackingList(creation(), undefined, session)).rejects.toMatchObject({status: 403});

        // An admitted Guest duplicate draft remains separate from account-only creation and ownership-only deletion.
        const duplicate = await packing.readPackingDuplicate(id, session);
        expect(duplicate).toMatchObject({title: 'Complete packing', formContext: {permissions: expect.any(Array)}});
        expect(contractValidator('PackingDuplicate')(duplicate)).toBe(true);
    }));

    /**
     * Establish actual account/Guest ownership through a trusted existing-data fixture, without granting Guest creation.
     * Compare owner management/Overview actions with a fully privileged nonowner administrator.
     * Private hiding preserves the root; only actual ownership permits permanent deletion, whose real
     * foreign-key cascades must remove child items and assignments without affecting the account boundary.
     */
    it.each(['account', 'guest'] as const)('permits a persisted %s profile owner to delete without granting that authority to administrators', withIntegrationDatabaseFixture(async identity => {
        let session: SessionLike;
        if (identity === 'guest') {
            const guest = await userService.createGuest('Packing guest owner');
            session = {auth: {guest}, profile: guest.profile};
        } else session = actor(await persistIntegrationProfile({name: 'Scoped Packing account owner'}));

        // The trusted domain fixture establishes existing profile ownership, including a
        // guest-owned record. It must not grant guests permission to create new lists today.
        const [id, item] = await createPackingListWithItem(session.profile!.id);
        const title = `Native ${identity} overview ownership`;
        await packingService.updatePackingListTitle(id, title);
        const overview = await readOverview({collection: 'owner', region: 'main'}, session);
        expect(contractValidator('OverviewRegion')(overview)).toBe(true);
        expect(overview.items).toHaveLength(1);
        expect(overview.items[0]).toMatchObject({id, capabilities: {duplicate: true, remove: true}});
        const settings = await packing.readPackingSettings(id, session);
        expect(settings.capabilities).toMatchObject({remove: true, duplicate: identity === 'account'});
        expect(contractValidator('ListSettings')(settings)).toBe(true);
        expect((await packing.readPackingList(id, session)).data.capabilities.manageSettings).toBe(true);
        if (identity === 'guest') {
            await expect(packing.createPackingList(creation(), undefined, session)).rejects.toMatchObject({status: 403});
        }

        // Full administrative grants deliberately do not imply ownership, for either
        // account or guest profiles. Denied deletions leave the persisted root intact.
        let administratorSession = actor(editor);
        if (identity === 'account') {
            const administrator = await userService.createGuest('Packing guest nonowner');
            administratorSession = {auth: {guest: administrator}, profile: administrator.profile};
        }
        await adminService.addAdmin('packing', id, administratorSession.profile!.id, DEFAULT_PERM.ADMIN);
        expect((await packing.readPackingSettings(id, administratorSession)).capabilities.remove).toBe(false);
        await expect(packing.deletePackingList(id, administratorSession)).rejects.toMatchObject({status: 403});
        expect((await packingService.getManagedLists(administratorSession.profile!.id)).map(list => list.id)).toContain(id);
        const delegated = await readOverview({collection: 'owner', region: 'main', q: title}, administratorSession);
        expect(delegated.items).toHaveLength(1);
        expect(delegated.items[0]).toMatchObject({id, capabilities: {duplicate: false, remove: false}});
        await setOverviewVisibility('packing', id, {visibility: 'hidden'}, session);
        const hidden = await readOverview({collection: 'owner', region: 'hidden'}, session);
        expect(hidden.items[0]).toMatchObject({id, capabilities: {duplicate: true, remove: true}});
        expect(await packingService.getPackingListById(id)).toMatchObject({ownerId: session.profile!.id});

        // Exercise the real repository deletion and foreign-key cascades, rather than
        // replacing the persistence boundary or treating deletion as archival.
        await packing.setPackingSelfAssignment(id, item.id, true, session);
        expect(await AppDataSource.getRepository(PackingAssignment).countBy({entity: {id}})).toBe(1);
        expect(await packing.deletePackingList(id, session)).toEqual({changed: true});
        expect(await packingService.getPackingListById(id)).toBeNull();
        expect((await packingService.getPackingListByProfileId(session.profile!.id)).map(list => list.id)).not.toContain(id);
        expect(await AppDataSource.getRepository(PackingItem).countBy({entity: {id}})).toBe(0);
        expect(await AppDataSource.getRepository(PackingAssignment).countBy({entity: {id}})).toBe(0);
    }));

    /**
     * Persist participation, a historical null capacity and archival before reading the actual duplicate draft.
     * The draft preserves supported content/defaults without saved assignment, Profile, image or archive state.
     * After deliberately choosing a valid new capacity, create the copy and require fresh unarchived state
     * and zero assignments, distinguishing a readable historical draft from stricter new creation input.
     */
    it('duplicates content and defaults without assignments, files, or lifecycle; retains historical nullable capacity in the draft', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const item = (await packing.readPackingList(id, actor(owner))).data.items[0];
        await packing.setPackingSelfAssignment(id, item.id, true, actor(editor));
        await packingService.updatePackingItem(item.id, {maxAssignees: null});
        await packing.setPackingArchived(id, true, actor(owner));
        const duplicate = await packing.readPackingDuplicate(id, actor(owner));
        expect(duplicate).toMatchObject({title: 'Complete packing', eventId: null, defaultPermissions: creation().defaultPermissions});
        expect(duplicate.items[0].maxAssignees).toBeNull();
        expect(contractValidator('PackingDuplicate')(duplicate)).toBe(true);
        expect(JSON.stringify(duplicate)).not.toMatch(/header|archive|assigned|profile/);

        // Choose a valid new capacity explicitly before creating the copy; the historical draft alone is not a valid new input.
        duplicate.items[0].maxAssignees = 1;
        const copied = await packing.createPackingList(duplicate as PackingCreateInputContract, undefined, actor(owner));
        const view = (await packing.readPackingList(copied.id, actor(owner))).data;
        expect(view).toMatchObject({headerUrl: null, archived: false, inheritedArchived: false});
        expect(view.items.every(row => row.assignedCount === 0)).toBe(true);
    }));

    it('rolls back a relink when preparing its resulting admission receipt fails', withIntegrationDatabaseFixture(

        /**
         * Invoke the real relink operation with a controlled failure at its public precommit receipt boundary.
         * The completion callback observes the new association and its actual admission on the transaction manager,
         * then rejects. Reload the complete original row afterward to require rollback of the association and
         * tracking rather than equating a rejected promise with unchanged persistence.
         */
        async function rejectedRelinkCompletion() {
            const id = await fixture();
            const eventId = await createIntegrationEvent(owner.id, 'Packing completion rollback parent');
            const session = actor(owner);
            const before = (await packingService.getPackingListById(id))!;
            const failure = new Error('Controlled completion failure');

            // Use the public feature-completion boundary with real reads on the supplied
            // ORM manager. The association is visible here, but must never escape a rejection.

            /**
             * Inspect the relink's changed outcome and actual linked row on its active transaction manager.
             * Require the resulting view admission, then throw the case's exact controlled failure before commit.
             * This replaces only receipt preparation; real discovery, authorization, locking and relationship write
             * remain intact, allowing the outer case to verify complete rollback independently.
             */
            async function rejectPreparedAdmission(manager: EntityManager, outcome: EntityMutationOutcome): Promise<never> {
                expect(manager.queryRunner?.isTransactionActive).toBe(true);
                expect(outcome).toMatchObject({changed: true, root: {id, eventId}});
                expect((await packingService.getPackingSnapshotRoot(manager, id))?.eventId).toBe(eventId);
                expect(await getEntityViewAdmission('packing', outcome.root, session, manager)).toBe('render');
                throw failure;
            }
            await expect(changeEntityEvent('packing', before, {eventId, expectedEventId: null}, session,
                undefined, undefined, {prepare: rejectPreparedAdmission})).rejects.toBe(failure);
            expect(await packingService.getPackingListById(id)).toEqual(before);
        }));

    it('prepares the Packing relink receipt for the resulting association and retains authorized no-op order', withIntegrationDatabaseFixture(

        /**
         * Relink through the current Connection Uses and compare the saved relation and independent Read.
         * Confirm authorized no-ops with absent or valid stale comparisons and refuse malformed or revoked requests.
         * Unlink through a fresh comparison and preserve native no-op parity on the same stored list.
         */
        async function resultingRelinkReceipt() {
            const eventId = await createIntegrationEvent(owner.id, 'Packing receipt without event membership');
            const id = await fixture();
            const resource = {resourceType: 'packing', resourceId: id} as const;
            const event = {resourceType: 'event', resourceId: eventId} as const;
            const editorAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
            const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
            await setConnectionUses(resource, 'allow');
            await setConnectionUses(event, 'allow');
            const baseline = await readPreparedPermissionAssociation(resource, editorAdmission);
            const ownerBaseline = await readPreparedPermissionAssociation(resource, ownerAdmission);

            // The independent connection grant admits the move while the resulting ordinary detail stays private.
            await expect(confirm({eventId, expectedEventId: null, editToken: baseline.editToken}))
                .resolves.toEqual({changed: true, eventId});
            expect((await packingService.getPackingListById(id))?.eventId).toBe(eventId);
            await expect(readPermissionListActionView('packing', id, editorAdmission)).rejects.toMatchObject({status: 403});
            expect(await readPermissionListActionView('packing', id, ownerAdmission)).toMatchObject({currentEventId: eventId});

            // A no-op still requires current connection authority. Only a changed relation compares the token.
            const beforeNoOp = (await packingService.getPackingListById(id))!;
            const unchanged = {eventId, expectedEventId: null};
            await expect(confirm(unchanged)).resolves.toEqual({changed: false, eventId});
            await expect(confirm({...unchanged, editToken: ownerBaseline.editToken}, ownerAdmission))
                .resolves.toEqual({changed: false, eventId});
            for (const editToken of ['', '*', `W/${ownerBaseline.editToken}`]) {
                expect(() => reviewPreparedPermissionAssociation(resource, ownerAdmission, {...unchanged, editToken}))
                    .toThrowError(expect.objectContaining({code: 'VALIDATION_FAILED'}));
            }
            expect((await changeEntityEvent('packing', beforeNoOp, unchanged, actor(owner))).changed).toBe(false);

            // Revoke both the child grant and its inherited Event authority before challenging the no-op.
            await setConnectionUses(resource, 'inherit');
            await setConnectionUses(event, 'inherit');
            await expect(reviewPreparedPermissionAssociation(resource, editorAdmission, unchanged)).rejects.toMatchObject({status: 403});

            // A changed selection must pass its own current comparison.
            const unlink = {eventId: null, expectedEventId: eventId};
            await expect(reviewPreparedPermissionAssociation(resource, ownerAdmission, unlink))
                .rejects.toMatchObject({code: 'PRECONDITION_REQUIRED'});
            await expect(reviewPreparedPermissionAssociation(resource, ownerAdmission, {...unlink, editToken: ownerBaseline.editToken}))
                .rejects.toMatchObject({code: 'PRECONDITION_FAILED'});
            expect(await packingService.getPackingListById(id)).toEqual(beforeNoOp);

            // Regrant connection authority, unlink through fresh evidence and recheck the independent ordinary Read.
            await setConnectionUses(resource, 'allow');
            const linked = await readPreparedPermissionAssociation(resource, editorAdmission);
            expect(linked.connection.event?.id).toBe(eventId);
            await expect(confirm({...unlink, editToken: linked.editToken})).resolves.toEqual({changed: true, eventId: null});
            expect((await packingService.getPackingListById(id))?.eventId).toBeNull();
            await expect(readPermissionListActionView('packing', id, editorAdmission)).rejects.toMatchObject({status: 403});

            /** Update exactly two Connection Uses on the selected stored resource. */
            async function setConnectionUses(reference: PermissionResourceReference, value: PermissionCell['value']): Promise<void> {
                await adminService.withLockedPermissionWrite(reference, [editor.id], manager =>
                    writePermissionDecisions(manager, reference, {kind: 'personal', profileId: editor.id}, [
                        {capability: 'connections.read', responsibility: 'use', value},
                        {capability: 'connections.manage', responsibility: 'use', value},
                    ]));
            }

            /** Confirm the exact draft on the same stored Session used to generate the consequence review. */
            async function confirm(draft: NormalizedPermissionAssociationChangeContract, admission = editorAdmission) {
                const {reviewToken, prospectiveGroupIds} = await reviewPreparedPermissionAssociation(resource, admission, draft);
                return savePreparedPermissionAssociation(resource, admission, draft, {reviewToken, prospectiveGroupIds});
            }
        }));

    it('rolls back archive and restore completion failures and preserves repeated command acknowledgements', withIntegrationDatabaseFixture(

        /**
         * Inject separate archive and restore receipt failures after their real transaction-local marker writes.
         * Require complete row rollback, then compare successful native/versioned commands and repeated acknowledgements.
         * Restore failure must retain the previously committed archive marker; the final real restore clears it
         * without inventing a changed:false acknowledgement or altering lifecycle ownership.
         */
        async function lifecycleCompletionFinality() {
            const id = await fixture();
            const reference = {type: 'packing' as const, id};
            const session = actor(owner);
            const failure = new Error('Controlled lifecycle completion failure');
            const archivedAt = new Date('2026-10-13T12:00:00.000Z');
            const before = (await packingService.getPackingListById(id))!;

            // A receipt failure occurs after the real direct-marker write on this manager.
            // The transaction must roll back that marker and its timestamp completely.

            /**
             * Observe an active lifecycle transaction containing the case's expected direct archive timestamp.
             * Require the changed outcome and real transaction-local root value, then throw the exact controlled error.
             * The outer operation must roll back before its promise rejects; this callback does not commit or remove data.
             */
            async function rejectPreparedArchive(manager: EntityManager, outcome: EntityMutationOutcome): Promise<never> {
                expect(manager.queryRunner?.isTransactionActive).toBe(true);
                expect(outcome).toMatchObject({changed: true, root: {id, archivedAt}});
                expect((await packingService.getPackingSnapshotRoot(manager, id))?.archivedAt).toEqual(archivedAt);
                throw failure;
            }
            await expect(archiveEntity(reference, {}, session, archivedAt, {prepare: rejectPreparedArchive})).rejects.toBe(failure);
            expect(await packingService.getPackingListById(id)).toEqual(before);

            // The native overload retains its archive DTO. Packing's receipt remains the
            // established acknowledgement even when retrying an already archived root.
            expect(await archiveEntity(reference, {}, session, archivedAt)).toMatchObject({archived: true, directArchived: true});
            const archived = (await packingService.getPackingListById(id))!;
            await expect(packing.setPackingArchived(id, true, session)).resolves.toEqual({changed: true});
            expect(await packingService.getPackingListById(id)).toEqual(archived);

            // Restoration also prepares before commit; a rejection must retain the
            // previously committed direct marker rather than falsely reporting a rollback.

            /**
             * Observe the real restored marker as null on the supplied active lifecycle transaction manager.
             * Verify the changed outcome, then throw the case's controlled error before the restore commits.
             * The outer case independently reloads the previously committed archived row to distinguish rollback
             * from a falsely acknowledged restoration or loss of earlier state.
             */
            async function rejectPreparedRestore(manager: EntityManager, outcome: EntityMutationOutcome): Promise<never> {
                expect(manager.queryRunner?.isTransactionActive).toBe(true);
                expect(outcome).toMatchObject({changed: true, root: {id, archivedAt: null}});
                expect((await packingService.getPackingSnapshotRoot(manager, id))?.archivedAt).toBeNull();
                throw failure;
            }
            await expect(restoreEntity(reference, {}, session, {prepare: rejectPreparedRestore})).rejects.toBe(failure);
            expect(await packingService.getPackingListById(id)).toEqual(archived);
            await expect(packing.setPackingArchived(id, false, session)).resolves.toEqual({changed: true});
            expect((await packingService.getPackingListById(id))?.archivedAt).toBeNull();
            expect(await restoreEntity(reference, {}, session)).toMatchObject({archived: false, directArchived: false});
        }));

    /**
     * Relink with a current association baseline and review, then reject reuse of the stale comparison.
     * Archive the actual parent and retain inherited archival management without inventing a child restore action.
     * Item editing remains usable while archived; permanent owner deletion still removes the actual child rows.
     */
    it('checks event relink drafts under the shared lock and retains inherited archive management without a restore action', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const eventId = await createIntegrationEvent(owner.id, 'Packing lifecycle parent');
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const baseline = await readPreparedPermissionAssociation(resource, admission);
        expect(baseline.connection.event).toBeNull();
        const draft = {eventId, expectedEventId: null, editToken: baseline.editToken};
        const {reviewToken, prospectiveGroupIds} = await reviewPreparedPermissionAssociation(resource, admission, draft);
        await expect(savePreparedPermissionAssociation(resource, admission, draft, {reviewToken, prospectiveGroupIds}))
            .resolves.toEqual({changed: true, eventId});
        await expect(reviewPreparedPermissionAssociation(resource, admission,
            {eventId: null, expectedEventId: eventId, editToken: baseline.editToken})).rejects.toMatchObject({code: 'PRECONDITION_FAILED'});
        expect(await packingService.getPackingListById(id)).toMatchObject({eventId});
        await archiveEntity({type: 'event', id: eventId}, {}, actor(owner));
        const inherited = await packing.readPackingSettings(id, actor(owner));
        expect(inherited.capabilities).toMatchObject({manageArchive: true, restore: false});
        expect(inherited.archive.inherited).toBe(true);
        await expect(packing.setPackingArchived(id, false, actor(owner))).rejects.toMatchObject({status: 409, code: 'ARCHIVE_INHERITED'});
        const item = (await packing.readPackingList(id, actor(owner))).data.items[0];
        await packing.updatePackingItem(id, item.id, {description: 'Archival does not freeze packing'}, item.editToken, actor(owner));
        await packing.deletePackingList(id, actor(owner));
        expect(await AppDataSource.getRepository(PackingItem).countBy({entity: {id}})).toBe(0);
    }));
});

/**
 * Register mixed Overview projections using actual Event containers and linked feature roots.
 * The cases distinguish owner, administrator and participant membership, personal placement and inherited
 * archive visibility while requiring eligible non-Packing children to remain discoverable.
 * This group reuses prepared identities and real projection owners; it does not substitute cards or install browser routes.
 */
describe('frontend mixed overview projection', () => {

    /**
     * Use isolated owner/participant Profiles to compare an Event container with its actual Packing child.
     * Child assignment creates participant membership without leaking parent navigation or owner placement.
     * Private hide/show/default preferences remain actor-scoped and distinct from shared archival; search
     * pagination and serialized keys must retain bounded counts, actions and private-field exclusions.
     */
    it('keeps event containers, private placement and actor membership in the shared overview path', withIntegrationDatabaseFixture(async () => {
        const isolatedOwner = await persistIntegrationProfile({name: 'Scoped overview owner'});
        const isolatedParticipant = await persistIntegrationProfile({name: 'Scoped overview participant'});
        const session = actor(isolatedOwner);
        const participantSession = actor(isolatedParticipant);
        const eventId = await createIntegrationEvent(isolatedOwner.id, 'Container for packing');
        const id = (await packing.createPackingList({...creation(eventId), title: 'Scoped packing overview'}, undefined, session)).id;
        const overview = await readOverview({collection: 'owner', region: 'main'}, session);
        expect(contractValidator('OverviewRegion')(overview)).toBe(true);
        expect(overview.items.map(card => [card.type, card.id])).toEqual([['event', eventId]]);
        const children = await readOverview({collection: 'owner', region: 'main', eventId}, session);

        // The selected Event encloses the child collection as a complete migrated
        // card. Its destination and permitted owner actions use the same shared projection
        // as the main Overview; child membership and private placement stay independent.
        expect(contractValidator('OverviewRegion')(children)).toBe(true);
        expect(children.parent).toMatchObject({id: eventId, type: 'event', title: 'Container for packing',
            description: 'A production-shaped integration workflow', url: `/event/${eventId}`,
            visibility: 'default', overviewHidden: false, children: {total: 1, matching: 1},
            capabilities: {archive: true, restore: false, duplicate: true, remove: true}});
        expect(children).toMatchObject({totalChildren: 1, childPage: 1, hasPrevious: false, hasNext: false});
        await setOverviewVisibility('event', eventId, {visibility: 'shown'}, session);
        expect((await readOverview({collection: 'owner', region: 'main', eventId}, session)).parent)
            .toMatchObject({id: eventId, visibility: 'shown', overviewHidden: false});
        expect(children.items.map(card => card.id)).toEqual([id]);
        expect(children.items[0].url).toBe(`/packing/${id}`);
        expect(children.items[0].capabilities).toEqual({archive: true, restore: false, duplicate: true, remove: true});
        const item = (await packing.readPackingList(id, session)).data.items[0];
        await packing.setPackingSelfAssignment(id, item.id, true, participantSession);
        const participantView = await readOverview({collection: 'participant', region: 'main'}, participantSession);
        expect(participantView.items.map(card => card.id)).toEqual([id]);
        expect(participantView.items[0].eventContext).toBeNull();
        expect(participantView.parent).toBeNull();
        expect((await readOverview({collection: 'owner', region: 'main'}, participantSession)).items).toEqual([]);
        await expect(setOverviewVisibility('event', eventId, {visibility: 'hidden'}, participantSession)).rejects.toMatchObject({status: 403});
        for (let retry = 0; retry < 2; retry++) expect(await setOverviewVisibility('packing', id, {visibility: 'hidden'}, participantSession))
            .toEqual({visibility: 'hidden', overviewHidden: true, archived: false});
        expect((await readOverview({collection: 'participant', region: 'main'}, participantSession)).items).toEqual([]);
        expect((await readOverview({collection: 'participant', region: 'hidden'}, participantSession)).items.map(card => card.id)).toEqual([id]);
        expect((await readOverview({collection: 'owner', region: 'hidden'}, participantSession)).items).toEqual([]);
        expect((await readOverview({collection: 'owner', region: 'main', eventId}, session)).items.map(card => card.id)).toEqual([id]);
        expect((await packing.readPackingList(id, session)).data.archived).toBe(false);
        await setOverviewVisibility('packing', id, {visibility: 'default'}, participantSession);
        const search = await readOverview({collection: 'participant', region: 'main', q: 'missing', page: '999'}, participantSession);
        expect(search).toMatchObject({page: 1, items: [], matchingEntities: 0, hasNext: false, hasPrevious: false});

        // "Shown" is an explicit preference even for an active card. Later shared archival
        // must keep that card in this profile's main region without pretending it was restored.
        expect(await setOverviewVisibility('packing', id, {visibility: 'shown'}, participantSession))
            .toEqual({visibility: 'shown', overviewHidden: false, archived: false});
        await packing.setPackingArchived(id, true, session);
        const shownArchived = await readOverview({collection: 'participant', region: 'main'}, participantSession);
        expect(shownArchived.items).toHaveLength(1);
        expect(shownArchived.items[0]).toMatchObject({id, visibility: 'shown', overviewHidden: false, archived: true});
        await setOverviewVisibility('packing', id, {visibility: 'default'}, participantSession);
        expect((await readOverview({collection: 'participant', region: 'main'}, participantSession)).items).toEqual([]);
        expect((await readOverview({collection: 'participant', region: 'hidden'}, participantSession)).items[0])
            .toMatchObject({id, visibility: 'default', overviewHidden: true, archived: true});
        const serialized = JSON.stringify([participantView, children, shownArchived]);
        for (const privateKey of ['ownerId', 'profileId', 'email', 'headerImg']) expect(serialized).not.toContain(`"${privateKey}"`);
    }));

    /**
     * Create actual standalone Survey and Event-hosted Activity/Packing resources for one isolated owner.
     * Mixed Overview totals/types/cards and Event-child results must include every eligible real domain.
     * Filtering narrows matching children without changing total ownership, while private Survey hiding
     * and unmatched search preserve actual region counts and standalone destinations.
     */
    it('shows non-packing membership without a filter and includes every eligible event child', withIntegrationDatabaseFixture(async () => {
        const isolatedOwner = await persistIntegrationProfile({name: 'Mixed overview owner'});
        const session = actor(isolatedOwner);
        const [surveyId] = await createSurveyWithCombinations(isolatedOwner.id);
        const surveyOnly = await readOverview({collection: 'owner', region: 'main'}, session);
        expect(contractValidator('OverviewRegion')(surveyOnly)).toBe(true);
        expect(surveyOnly).toMatchObject({type: 'all', availableTypes: ['survey'], totalEntities: 1,
            matchingEntities: 1, totalCards: 1});

        // Survey and Activity destinations stay inside the frontend even
        // when discovered through the mixed Overview or its Event children.
        expect(surveyOnly.items).toMatchObject([{id: surveyId, type: 'survey', url: `/survey/${surveyId}`}]);

        const eventId = await createIntegrationEvent(isolatedOwner.id, 'Mixed trip');
        const activityId = await createEventActivityPlan(isolatedOwner.id, eventId);
        const packingId = (await packing.createPackingList(creation(eventId), undefined, session)).id;
        const overview = await readOverview({collection: 'owner', region: 'main'}, session);
        expect(contractValidator('OverviewRegion')(overview)).toBe(true);
        expect(overview).toMatchObject({type: 'all', totalEntities: 4, matchingEntities: 4, totalCards: 2});
        expect(new Set(overview.availableTypes)).toEqual(new Set(['event', 'activity', 'packing', 'survey']));
        expect(overview.items.find(card => card.id === eventId)?.children).toEqual({total: 2, matching: 2});
        const children = await readOverview({collection: 'owner', region: 'main', eventId}, session);
        expect(children.parent?.children).toEqual({total: 2, matching: 2});
        expect(new Set(children.items.map(card => card.id))).toEqual(new Set([activityId, packingId]));
        expect(children.items.find(card => card.id === activityId)?.url).toBe(`/activity/${activityId}`);
        expect(children.items.find(card => card.id === packingId)?.url).toBe(`/packing/${packingId}`);

        const filtered = await readOverview({collection: 'owner', region: 'main', type: 'activity'}, session);
        expect(filtered).toMatchObject({type: 'activity', totalEntities: 4, matchingEntities: 1, totalCards: 1});
        expect(filtered.items).toMatchObject([{id: eventId, type: 'event', children: {total: 2, matching: 1}}]);
        const filteredChildren = await readOverview({collection: 'owner', region: 'main', type: 'activity', eventId}, session);
        expect(filteredChildren.items.map(card => card.id)).toEqual([activityId]);

        await setOverviewVisibility('survey', surveyId, {visibility: 'hidden'}, session);
        const hidden = await readOverview({collection: 'owner', region: 'hidden'}, session);
        expect(hidden).toMatchObject({type: 'all', totalEntities: 4, hiddenEntities: 1, matchingEntities: 1});
        expect(hidden.items).toMatchObject([{id: surveyId, type: 'survey', visibility: 'hidden'}]);
        const missing = await readOverview({collection: 'owner', region: 'main', q: 'no such title'}, session);
        expect(missing).toMatchObject({type: 'all', totalEntities: 4, matchingEntities: 0, items: []});
    }));
});
