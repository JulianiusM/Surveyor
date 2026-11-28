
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

import {updateRootHeader} from '../../src/backend/modules/database/services/EntityLifecycleService';
import type {
    NormalizedPackingDuplicateContract, NormalizedPermissionAccessSaveContract, NormalizedPermissionAssociationChangeContract,
    MutationResultContract, NormalizedPackingCreateInputContract,
} from '../../src/types/shared/ApiSchemas';
import type {PackingManagementApiRemovalsPathPersisted, PackingManagementApiCasesValueSaved} from '../../src/types/tests/TestDomainTypes';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';

import type {PermissionCell, PermissionHeaderTarget, PermissionResourceReference, SessionLike} from '../../src/types/server/PermissionTypes';
import type {ApiSessionAdmissionEvidence} from '../../src/types/server/ApiServerTypes';
import {isUuidIdentity} from '../../src/common/lib/uuid';
import {readPermissionEventPickerOptions} from '../../src/backend/modules/event/reading/discovery';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import fs from 'node:fs';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import * as adminService from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import * as packingService from '../../src/backend/modules/database/services/lists/PackingService';
import {getListSnapshotRoot} from '../../src/backend/modules/database/services/lists/ListService';
import * as userService from '../../src/backend/modules/database/services/UserService';
import * as lifecycleService from '../../src/backend/modules/database/services/EntityLifecycleService';
import {insertListAssignment} from '../../src/backend/modules/database/services/lists/ListService';
import * as packing from '../../src/backend/controller/lists/packing';
import {deletePreparedList} from '../../src/backend/controller/lists/commands';
import {packingFlow} from '../../src/backend/routes/packingFlow';
import {createPreparedEvent, createPreparedPacking, readPreparedCreationContext, readPreparedDuplicate} from '../../src/backend/controller/entity/creation';
import {readPreparedEntityAccess, readPreparedPermissionAssociation, readPreparedPermissionPolicy, reviewPreparedEntityAccessMaintenance,
    reviewPreparedPermissionAssociation, savePreparedEntityAccessMaintenance, savePreparedPermissionAssociation} from '../../src/backend/controller/entity/access';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {readPermissionHeaderBaseline, savePermissionHeader} from '../../src/backend/modules/entity/header';
import {readPermissionListActionView, readPermissionListItemEditBaseline, readPermissionListOrderBaseline} from '../../src/backend/modules/lists/reading';
import {createPermissionListItem, deletePermissionListAssignment, deletePermissionListItem, patchPermissionListItem,
    reorderPermissionListItems} from '../../src/backend/modules/lists/management/itemCommands';
import {setPermissionListSelfAssignment} from '../../src/backend/modules/lists/management/commands';
import {readPermissionListMetadata, readPermissionListSettings, savePermissionListMetadata} from '../../src/backend/modules/lists/metadata';
import {readPermissionPolicyEdit} from '../../src/backend/modules/permissions/delivery/access';
import {capturePermissionCommandAdmission} from '../../src/backend/modules/permissions/management/administration';
import {savePermissionAdministration} from '../../src/backend/modules/permissions/management/commands';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {grantOverviewPersonalRead, grantOverviewProfileRead, readOverviewForProfile, saveOverviewVisibilityForProfile} from '../keywords/overviewKeywords';

import {applyPreparedPermissionAssociation, changePermissionAssociation, withPreparedPermissionAssociation} from '../../src/backend/modules/event/linkage';
import {readPermissionSourceContext} from '../../src/backend/modules/permissions/reading/reading';
import {archivePermissionEntity, restorePermissionEntity} from '../../src/backend/modules/archive/lifecycle';

import {randomUUID} from 'node:crypto';
import {QueryFailedError} from 'typeorm';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {PERM} from '../../src/backend/modules/lib/permissions';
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
function creation(eventId: string | null = null): NormalizedPackingCreateInputContract {
    return {title: 'Complete packing', description: null, eventId,
        permissions: {policies: [], groups: []},
        items: [{title: 'Tent', description: 'Shared shelter', maxAssignees: 2, requiredByAll: false},
        {title: 'Water', description: null, maxAssignees: 1, requiredByAll: true}]};
}

/**
 * Create one real Packing list for the prepared account owner and return its stored root ID.
 * Reuse a caller's current owner admission when supplied. An explicitly attached fixture starts with no optional Event pairs.
 * Each call receives fresh creation input and invokes the actual versioned creator without an upload.
 * No ORM, permission, lock or transaction implementation is substituted, and production failures propagate.
 */
async function fixture(admission?: ApiSessionAdmissionEvidence, eventId: string | null = null) {
    const ownerAdmission = admission ?? captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
    const input = creation(eventId);
    if (eventId !== null) input.permissions.optionalPairs = [];
    return (await createPreparedPacking(input, undefined, ownerAdmission,
        result => expect(contractValidator('EntityCreationResult')(result)).toBe(true))).id;
}

const profilePolicy = {kind: 'audience', audience: 'profile'} as const;
const listRead = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
const itemDescription = {capability: 'items.description.edit', responsibility: 'use', value: 'allow'} as const;
const addItem = {capability: 'items.add', responsibility: 'use', value: 'allow'} as const;

/** Write only the stated decisions for an actual list and current policy target. */
function writePackingAuthority(id: string, target: PermissionHeaderTarget, cells: readonly PermissionCell[]): Promise<void> {
    const resource = {resourceType: 'packing', resourceId: id} as const;
    return adminService.withLockedPermissionWrite(resource, target.kind === 'personal' ? [target.profileId] : [], manager =>
        writePermissionDecisions(manager, resource, target, cells));
}

/** Require valid reviewed capacity on every copied item before submitting a creation draft. */
function copiedItems(items: NormalizedPackingDuplicateContract['items']): NormalizedPackingCreateInputContract['items'] {
    return items.map(item => {
        if (item.maxAssignees === null) throw new Error('Expected reviewed Packing capacity');
        return {...item, maxAssignees: item.maxAssignees};
    });
}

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

/** Confirm the finite Packing Access draft using the actual review and Save for one stored actor. */
async function savePackingPolicies(resource: PermissionResourceReference, admission: ApiSessionAdmissionEvidence,
    policies: NormalizedPermissionAccessSaveContract['policies']): Promise<void> {
    const draft = {policies, groups: []};
    const {reviewToken, prospectiveGroupIds} = await reviewPreparedEntityAccessMaintenance(resource, admission, draft);
    await savePreparedEntityAccessMaintenance(resource, admission, draft, {reviewToken, prospectiveGroupIds});
}

/**
 * Compare the stored order with native detail, versioned detail/order and the normalized Duplicate draft.
 * Use id to reload actual rows and stage only to label assertion failures; generated validators protect
 * response shapes. Expected native order comes from the existing real query because tied positions have
 * no invented insertion/UUID tiebreaker. Return those observed rows for the case's later independent writes.
 */
async function expectPackingReadOrder(id: string, stage: string) {
    const session = actor(owner);
    const list = (await getListSnapshotRoot('packing', id))!;
    const request = createApiRequest({profileId: owner.id});

    // Compare the detail, normalized Duplicate draft and minimal order baseline against stored rows.
    const nativeItems = await packingService.getPackingItems(id);
    const nativeView = await packing.fetchForView(list, request);
    const nativeIds = nativeItems.map(item => item.id);
    const nativeTitles = nativeItems.map(item => item.title);
    expect(nativeView.items.map(item => item.id), `${stage}: native detail`).toEqual(nativeIds);

    // These are production controller/DBAL reads, including their normal
    // authorization and generated response contracts; no repository is mocked.
    const versioned = (await readPermissionListActionView('packing', id, session));
    const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
    const duplicate = await readPreparedDuplicate('packing', id, admission);
    const order = await readPermissionListOrderBaseline('packing', id, admission);
    expect(contractValidator('PackingListView')(versioned)).toBe(true);
    expect(contractValidator('NormalizedPackingDuplicate')(duplicate)).toBe(true);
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

            // The native collector's position/pos difference leaves the submitted rows tied.
            const body = {
                title: 'Native tied-position reference', description: '', event_id: '',
                items: JSON.stringify([
                    {title: 'First submitted shelter', description: '', maxAssignees: 2, requiredByAll: false},
                    {title: 'Second submitted water', description: '', maxAssignees: 2, requiredByAll: false},
                    {title: 'Third submitted food', description: '', maxAssignees: 2, requiredByAll: false},
                ]),
            };
            const parsed = packing.preprocessCreate(body);
            const id = await packing.createEntity(owner.id, parsed);
            expect(await getListSnapshotRoot('packing', id)).toMatchObject({eventId: null});
            const initial = await expectPackingReadOrder(id, 'native creation');
            expect(initial).toHaveLength(3);
            expect(initial.map(item => item.pos)).toEqual([0, 0, 0]);

            // Native Quick Add also retains its original default position. Compare
            // both surfaces after the real write, without assuming its insertion rank.
            await packing.quickAddItem((await getListSnapshotRoot('packing', id))!,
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

            const list = (await getListSnapshotRoot('packing', id))!;
            await packing.deleteEntity(list, actor(owner));
            expect(await getListSnapshotRoot('packing', id)).toBeNull();
            expect(await packingService.getPackingItemById(initial[1].id)).toBeNull();
            expect(await getListSnapshotRoot('packing', unrelatedId)).toMatchObject({ownerId: owner.id});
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
            const entry = await packingFlow.readCreateEntry(currentActor, undefined, eventId, admission);
            const duplicate = await readPreparedDuplicate('packing', id, admission, eventId);
            const expectedId = eventId === allowed ? allowed : null;
            expect(entry.selectedEvent?.id ?? null).toBe(expectedId);
            expect(duplicate.selectedEvent?.id ?? null).toBe(expectedId);
            expect(duplicate.eventId).toBeNull();
            expect(contractValidator('NormalizedPermissionCreationEntry')(entry)).toBe(true);
            expect(contractValidator('NormalizedPackingDuplicate')(duplicate)).toBe(true);
            expect(Object.hasOwn(entry, 'selectedEvent')).toBe(eventId !== undefined);
            expect(Object.hasOwn(duplicate, 'selectedEvent')).toBe(eventId !== undefined);

            // The picker validates its submitted UUID separately from the lenient initial page seed.
            if (eventId === undefined || isUuidIdentity(eventId)) {
                const picker = await readPermissionEventPickerOptions(eventId === undefined ? {} : {selectedId: eventId}, admission);
                expect(picker.selected).toEqual(expectedId === null ? null : {id: expectedId, title: 'Allowed initial selection'});
                expect(picker.supportsDetailFilters).toBe(false);
            } else {
                await expect(async () => readPermissionEventPickerOptions({selectedId: eventId}, admission)).rejects.toMatchObject({status: 400});
            }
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
        expect((await readPermissionEventPickerOptions({selectedId: forbidden}, admission)).selected)
            .toEqual({id: forbidden, title: 'Private initial selection'});

        const granted = await readPermissionPolicyEdit(resource, target, issuer);
        await savePermissionAdministration({resource, ...issuerCommand, groups: [],
            policies: [{target, entry: 'remove', changes: [], editToken: granted.editToken}]});
        expect((await readPreparedDuplicate('packing', id, admission, forbidden)).selectedEvent).toBeNull();
        expect((await readPermissionEventPickerOptions({selectedId: forbidden}, admission)).selected).toBeNull();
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
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        await expect(createPreparedPacking(creation(forbiddenEvent), undefined, admission, () => {}))
            .rejects.toMatchObject({status: 403});
        expect(await AppDataSource.getRepository(PackingList).count()).toBe(before);

        // After rejecting the private parent, independently verify the admitted root's ownership, item order and saved defaults.
        const id = await fixture();
        expect(await getListSnapshotRoot('packing', id)).toMatchObject({ownerId: owner.id});
        const view = await readPermissionListActionView('packing', id, actor(owner));
        expect(view.items.map(item => [item.title, item.position])).toEqual([['Tent', 0], ['Water', 1]]);
        expect(view.items.every(item => item.assignedCount === 0)).toBe(true);
        expect((await readPreparedPermissionPolicy({resourceType: 'packing', resourceId: id}, admission, profilePolicy)).cells)
            .toContainEqual(listRead);
        expect(contractValidator('PackingListView')(view)).toBe(true);
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        expect(contractValidator('ListSettings')(await readPermissionListSettings('packing', id, ownerAdmission))).toBe(true);

        // Continue on this same successfully committed root.
        {
            const original = (await readPermissionListActionView('packing', id, actor(owner))).items[0];
            await patchPermissionListItem('packing', id, original.id, {title: ''}, original.editToken, actor(owner));
            expect((await packingService.getPackingItemById(original.id))!.title).toBe('');
            const view = (await readPermissionListActionView('packing', id, actor(owner)));
            expect(view.items.find(item => item.id === original.id)?.title).toBe('');
            expect(contractValidator('PackingListView')(view)).toBe(true);
            const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
            const duplicate = await readPreparedDuplicate('packing', id, admission);
            expect(duplicate.items[0].title).toBe('');
            expect(contractValidator('NormalizedPackingDuplicate')(duplicate)).toBe(true);
            const input = {title: duplicate.title, description: duplicate.description ?? null, eventId: duplicate.eventId,
                items: duplicate.items, permissions: {policies: duplicate.formContext.policies, groups: []}};
            expect(contractValidator('NormalizedPackingCreateInput')(input)).toBe(false);
            expect(contractValidator('NormalizedPackingCreateInput')({...input,
                items: [{...duplicate.items[0], title: 'Tent'}, ...duplicate.items.slice(1)]})).toBe(true);
            expect((await getListSnapshotRoot('packing', id))!.title).toBe(creation().title);
        }

        // Continue on this same successfully committed root.
        {
            const metadata = await readPermissionListMetadata('packing', id, ownerAdmission);
            const settings = await readPermissionListSettings('packing', id, ownerAdmission);

            // Metadata and Access comparisons exceed the retired request-only limit.
            // The independent Settings baseline contains only the current header comparison.
            expect(metadata.editToken.length).toBeGreaterThan(512);
            expect(contractValidator('ComparisonToken')(metadata.editToken)).toBe(true);
            expect(contractValidator('FieldComparisonToken')(settings.settingsToken)).toBe(true);
            expect(settings.settingsToken).toBe((await readPermissionHeaderBaseline('packing', id, ownerAdmission)).editToken);
            await expect(savePermissionListMetadata('packing', id, {title: 'Shared token accepted'}, metadata.editToken, ownerAdmission))
                .resolves.toMatchObject({values: {title: 'Shared token accepted'}});
            const resource = {resourceType: 'packing', resourceId: id} as const;
            const guest = {kind: 'audience', audience: 'guest'} as const;
            const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
            const guestPolicy = await readPreparedPermissionPolicy(resource, ownerAdmission, guest);
            expect(guestPolicy.editToken.length).toBeGreaterThan(512);
            expect(contractValidator('FieldComparisonToken')(guestPolicy.editToken)).toBe(true);
            await savePackingPolicies(resource, ownerAdmission, [{target: guest, editToken: guestPolicy.editToken, changes: [read]}]);
            expect((await readPreparedPermissionPolicy(resource, ownerAdmission, guest)).cells).toEqual([read]);

            // Oversized comparison evidence remains a 412 after authorization, with
            // no persisted change. Missing evidence retains its separate 428 outcome.
            await expect(savePermissionListMetadata('packing', id, {title: 'Must not save'}, 'x'.repeat(4097), ownerAdmission))
                .rejects.toMatchObject({status: 412});
            await expect(savePermissionListMetadata('packing', id, {title: 'Must not save'}, undefined, ownerAdmission))
                .rejects.toMatchObject({status: 428});
            expect((await getListSnapshotRoot('packing', id))!.title).toBe('Shared token accepted');
        }
    }));

    /**
     * Compare visible item values with independent title, capacity, description and Everyone edit authority.
     * A mixed patch rejects atomically when it includes a denied field. A valid title/capacity patch persists
     * and invalidates its old token. A later description-only grant supplies only its corresponding action.
     */
    it('requires independent title, capacity, description and Everyone permissions on Packing items', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const first = (await readPermissionListActionView('packing', id, actor(owner))).items[0];
        const target = {kind: 'personal', profileId: editor.id} as const;
        const title = {capability: 'items.title.edit', responsibility: 'use', value: 'allow'} as const;
        const capacity = {capability: 'packing.items.capacity', responsibility: 'use', value: 'allow'} as const;
        let view = await readPermissionListActionView('packing', id, actor(editor));
        expect(view.items[0].capabilities).toEqual({showTitleEdit: false, showCapacityEdit: false,
            editTitle: false, editDescription: false, editCapacity: false, editRequired: false, removeItem: false, removeAssignments: false});

        // Visible title and capacity do not qualify command authority.
        await expect(patchPermissionListItem('packing', id, first.id, {title: 'Display grant only'}, view.items[0].editToken, actor(editor)))
            .rejects.toMatchObject({status: 403});
        await writePackingAuthority(id, target, [title, capacity]);
        view = await readPermissionListActionView('packing', id, actor(editor));
        expect(view.items[0].capabilities).toMatchObject({showTitleEdit: true, showCapacityEdit: true, editTitle: true,
            editCapacity: true, editRequired: false});
        await expect(patchPermissionListItem('packing', id, first.id, {title: 'Must not save', description: 'Forbidden'}, view.items[0].editToken, actor(editor))).rejects.toMatchObject({status: 403});
        expect(await packingService.getPackingItemById(first.id)).toMatchObject({title: first.title, description: first.description});
        await patchPermissionListItem('packing', id, first.id, {title: 'My title', maxAssignees: 3}, view.items[0].editToken, actor(editor));
        await expect(patchPermissionListItem('packing', id, first.id, {title: 'Stale'}, view.items[0].editToken, actor(editor))).rejects.toMatchObject({status: 412});
        expect(await packingService.getPackingItemById(first.id)).toMatchObject({title: 'My title', maxAssignees: 3});
        await writePackingAuthority(id, target, [{...title, value: 'inherit'}, {...capacity, value: 'inherit'}, itemDescription]);
        view = await readPermissionListActionView('packing', id, actor(editor));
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
        await writePackingAuthority(id, {kind: 'personal', profileId: editor.id}, [addItem]);
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const baseline = await readPermissionListOrderBaseline('packing', id, admission);

        // Add through the real creator-owned operation; the new row must retire the old complete-order baseline.
        const created = await createPermissionListItem('packing', id, {title: 'Added by participant', description: null, maxAssignees: 2, requiredByAll: false}, actor(editor));
        const added = (await readPermissionListActionView('packing', id, actor(editor))).items.find(item => item.id === created.id)!;
        expect(added.position).toBe(2);
        expect(added.capabilities).toEqual({showTitleEdit: true, showCapacityEdit: true, editTitle: true,
            editDescription: true, editCapacity: true, editRequired: false, removeItem: true, removeAssignments: false});
        await expect(patchPermissionListItem('packing', foreign, created.id, {title: 'Foreign'}, added.editToken, actor(owner))).rejects.toMatchObject({status: 404});
        await expect(reorderPermissionListItems('packing', id, {itemIds: baseline.items.map(item => item.id).reverse()},
            baseline.orderToken, admission)).rejects.toMatchObject({status: 412});
        const current = await readPermissionListOrderBaseline('packing', id, admission);
        const order = current.items.map(item => item.id).reverse();
        await reorderPermissionListItems('packing', id, {itemIds: order}, current.orderToken, admission);
        expect((await readPermissionListOrderBaseline('packing', id, admission)).items.map(item => item.id)).toEqual(order);
    }));

    /**
     * Check the current creation and edit boundaries reject predecessor audience shapes.
     * A selected normalized Guest decision can be saved and cleared without changing the existing Everyone policy.
     */
    it('accepts only normalized audience edits and clears the exact selected decision', withIntegrationDatabaseFixture(async () => {
        const mask = PERM.ACCESS_VIEW | (1 << 24);
        const {title, description, items, eventId} = creation();
        const body = {title, description, items, eventId, defaultPermissions: {public: mask}};
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const everyone = {kind: 'audience', audience: 'everyone'} as const;
        const guest = {kind: 'audience', audience: 'guest'} as const;
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        const input = {title, description, items, eventId, permissions: {policies: [{target: everyone, cells: [read]}], groups: []}};
        expect(contractValidator('NormalizedPackingCreateInput')(body)).toBe(false);
        expect(contractValidator('NormalizedPackingCreateInput')(input)).toBe(true);
        const {id} = await createPreparedPacking(input, undefined, admission, result =>
            expect(contractValidator('EntityCreationResult')(result)).toBe(true));
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const everyoneBefore = await readPreparedPermissionPolicy(resource, admission, everyone);
        const guestBefore = await readPreparedPermissionPolicy(resource, admission, guest);
        expect(everyoneBefore.cells).toContainEqual(read);
        expect(guestBefore.cells).toEqual([]);
        expect(contractValidator('NormalizedPermissionAccessSave')({defaultPerms: {guest: ['ACCESS_VIEW']}})).toBe(false);
        const invalid = {groups: [], policies: [{target: guest, changes: mask, editToken: guestBefore.editToken}]};
        expect(contractValidator('NormalizedPermissionAccessSave')(invalid)).toBe(false);
        expect(() => reviewPreparedEntityAccessMaintenance(resource, admission, invalid as unknown as NormalizedPermissionAccessSaveContract))
            .toThrow('Invalid prepared Access input');
        expect(await readPreparedPermissionPolicy(resource, admission, guest)).toEqual(guestBefore);

        await savePackingPolicies(resource, admission, [{target: guest, changes: [read], editToken: guestBefore.editToken}]);
        const saved = await readPreparedPermissionPolicy(resource, admission, guest);
        expect(saved.cells).toEqual([read]);
        await savePackingPolicies(resource, admission, [{target: guest, changes: [{...read, value: 'inherit'}], editToken: saved.editToken}]);
        expect((await readPreparedPermissionPolicy(resource, admission, guest)).cells).toEqual([]);
        expect(await readPreparedPermissionPolicy(resource, admission, everyone)).toEqual(everyoneBefore);
    }));

    /**
     * Exercise native sparse, foreign and repeated item positions against real rows, then preserve its partial-write failure behavior.
     * A later invalid SQL scalar must not roll back an already committed native row.
     * Versioned reordering separately rejects revoked authority, incomplete sets and duplicates while keeping
     * the actual prior order; it must not silently impose those rules on the native writer.
     */
    it('retains native sparse positions and partial failures while versioned ordering requires current authority and a complete set', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const original = (await readPermissionListActionView('packing', id, actor(owner)));
        const first = original.items[0];
        const second = original.items[1];
        const foreign = await fixture();
        const foreignItem = (await readPermissionListActionView('packing', foreign, actor(owner))).items[0];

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

        const resource = {resourceType: 'packing', resourceId: id} as const;
        const target = {kind: 'personal', profileId: editor.id} as const;
        const order = {capability: 'packing.items.order', responsibility: 'use', value: 'allow'} as const;
        await adminService.withLockedPermissionWrite(resource, [editor.id], manager =>
            writePermissionDecisions(manager, resource, target, [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'}, order,
            ]));
        const editorAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const reviewed = await readPermissionListOrderBaseline('packing', id, editorAdmission);
        await adminService.withLockedPermissionWrite(resource, [editor.id], manager =>
            writePermissionDecisions(manager, resource, target, [{...order, value: 'inherit'}]));
        await expect(reorderPermissionListItems('packing', id, {itemIds: reviewed.items.map(item => item.id)}, reviewed.orderToken, editorAdmission))
            .rejects.toMatchObject({status: 403});
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const ownerReview = await readPermissionListOrderBaseline('packing', id, ownerAdmission);
        await expect(reorderPermissionListItems('packing', id, {itemIds: [first.id]}, ownerReview.orderToken, ownerAdmission))
            .rejects.toMatchObject({status: 409});
        await expect(reorderPermissionListItems('packing', id, {itemIds: [first.id, foreignItem.id]}, ownerReview.orderToken, ownerAdmission))
            .rejects.toMatchObject({status: 409});
        expect(() => reorderPermissionListItems('packing', id, {itemIds: [first.id, first.id]}, ownerReview.orderToken, ownerAdmission))
            .toThrowError(expect.objectContaining({code: 'VALIDATION_FAILED'}));
        expect((await readPermissionListOrderBaseline('packing', id, ownerAdmission)).items).toEqual(reviewed.items);
    }));

    /**
     * Preserve the native Everyone writer's omitted flag, raw numeric-string storage and strict-SQL textual rejection.
     * A proper versioned boolean can then clear the same saved value.
     * Missing native rows retain their distinct acknowledged Everyone and failed-description outcomes;
     * these assertions protect established operation differences rather than a new uniform decoder.
     */
    it('retains raw native Everyone persistence and its omitted-flag and vanished-row outcomes', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const item = (await readPermissionListActionView('packing', id, actor(owner))).items[0];
        await expect(packing.updateRequired(item.id, {})).resolves.toBe('Requirement updated');
        expect(Boolean((await packingService.getPackingItemById(item.id))!.requiredByAll)).toBe(false);

        // The native writer forwards raw values to a tinyint column. Textual
        // booleans are not JSON booleans and retain MariaDB's scalar rejection.
        await expect(packing.updateRequired(item.id, {flag: 'false'})).rejects.toBeInstanceOf(QueryFailedError);
        await expect(packing.updateRequired(item.id, {flag: '1'})).resolves.toBe('Requirement updated');
        expect(Boolean((await packingService.getPackingItemById(item.id))!.requiredByAll)).toBe(true);
        const current = (await readPermissionListActionView('packing', id, actor(owner))).items.find(row => row.id === item.id)!;
        await patchPermissionListItem('packing', id, item.id, {requiredByAll: false}, current.editToken, actor(owner));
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
        const item = (await readPermissionListActionView('packing', id, actor(owner))).items[0];
        await setPermissionListSelfAssignment('packing', id, item.id, true, actor(editor));
        expect((await readPermissionListActionView('packing', id, actor(editor))).items[0].assignees).toEqual([{name: editor.name, assignmentId: null}]);

        // Only the owner projection supplies removal handles; validate containment and authority before deleting the saved row.
        const roster = (await readPermissionListActionView('packing', id, actor(owner))).items[0].assignees;
        expect(roster).toBeDefined();
        if (!roster) throw new Error('The admitted named item must retain its actual participant roster.');
        const assignment = roster[0].assignmentId!;
        for (const terminator of ['\n', '\r', '\u2028', '\u2029']) {
            await expect(deletePermissionListAssignment('packing', id, assignment + terminator, actor(owner)))
                .rejects.toMatchObject({code: 'VALIDATION_FAILED'});
        }
        await expect(deletePermissionListAssignment('packing', foreign, assignment, actor(owner))).rejects.toMatchObject({status: 403});
        await expect(deletePermissionListAssignment('packing', id, assignment, actor(editor))).rejects.toMatchObject({status: 403});
        expect(await AppDataSource.getRepository(PackingAssignment).findOneByOrFail({id: Number(assignment)}))
            .toMatchObject({itemId: item.id, entityId: id, profileId: editor.id});
        await deletePermissionListAssignment('packing', id, assignment, actor(owner));
        await setPermissionListSelfAssignment('packing', id, item.id, true, actor(editor));
        await deletePermissionListItem('packing', id, item.id, actor(owner));
        expect(await packingService.getPackingAssignmentCounts(id)).not.toHaveProperty(item.id);
        expect(await packingService.getPackingItemById(item.id)).toBeNull();
    }));

    /**
     * A title editor sees no private Access. Require comparison evidence for the owner and refuse a stale audience draft.
     * A current selected Personal baseline permits a reviewed grant and removal. Header evidence cannot erase the grant.
     */
    it('keeps private access settings absent and refuses a stale draft after a concurrent policy write', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const personal = {kind: 'personal', profileId: editor.id} as const;
        const guest = {kind: 'audience', audience: 'guest'} as const;
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        const title = {capability: 'resource.title.edit', responsibility: 'use', value: 'allow'} as const;
        const add = {capability: 'items.add', responsibility: 'use', value: 'allow'} as const;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const editAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        await adminService.withLockedPermissionWrite(resource, [editor.id], manager =>
            writePermissionDecisions(manager, resource, personal, [read, title]));
        expect(await readPermissionListSettings('packing', id, editAdmission))
            .toMatchObject({editableFields: ['title'], capabilities: {managePermissions: false}, access: null});
        await expect(readPreparedEntityAccess(resource, editAdmission)).rejects.toMatchObject({status: 403});

        const initial = await readPreparedPermissionPolicy(resource, admission, guest);
        const missingToken = {target: guest, changes: [add]};
        expect(contractValidator('NormalizedPermissionAccessSave')({policies: [missingToken], groups: []})).toBe(false);
        await expect(savePermissionAdministration({resource, ...capturePermissionCommandAdmission(admission),
            policies: [{...missingToken, editToken: undefined}], groups: []})).rejects.toMatchObject({status: 428});
        expect(await readPreparedPermissionPolicy(resource, admission, guest)).toEqual(initial);
        await adminService.withLockedPermissionWrite(resource, [], manager => writePermissionDecisions(manager, resource, guest, [add]));
        await expect(savePackingPolicies(resource, admission, [{target: guest, changes: [{...add, value: 'inherit'}],
            editToken: initial.editToken}])).rejects.toMatchObject({status: 412});
        expect((await readPreparedPermissionPolicy(resource, admission, guest)).cells).toEqual([add]);

        const current = await readPreparedEntityAccess(resource, admission);
        const baseline = current.policies.find(({baseline}) => baseline.target.kind === 'personal' && baseline.target.profileId === editor.id)!.baseline;
        const share = {...read, responsibility: 'share'} as const;
        await savePackingPolicies(resource, admission, [{target: personal, changes: [share], editToken: baseline.editToken}]);
        const granted = await readPreparedPermissionPolicy(resource, admission, personal);
        expect(granted.cells).toContainEqual(share);
        const header = await readPermissionHeaderBaseline('packing', id, admission);
        const remove = {profileId: editor.id, entry: 'remove' as const, changes: []};
        await expect(savePackingPolicies(resource, admission, [{...remove, editToken: header.editToken}])).rejects.toMatchObject({status: 412});
        await savePackingPolicies(resource, admission, [{...remove, editToken: granted.editToken}]);
        expect(await readPreparedPermissionPolicy(resource, admission, personal)).toMatchObject({exists: false, cells: []});
    }));

    /**
     * Save independent item fields and audience policies from their original baselines, rejecting stale touched fields.
     * Header and Personal evidence remain valid across unrelated policy changes.
     * An independently added or edited entry cannot be replaced by its stale Add or edit baseline.
     */
    it('lets disjoint item and setup edits complete while rejecting changed touched fields', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const initial = (await readPermissionListActionView('packing', id, actor(owner)));
        const item = initial.items[0];
        await patchPermissionListItem('packing', id, item.id, {description: 'Another client description'}, item.editToken, actor(owner));
        await patchPermissionListItem('packing', id, item.id, {title: 'Independent title'}, item.editToken, actor(owner));
        await expect(patchPermissionListItem('packing', id, item.id, {description: 'Stale overwrite'}, item.editToken, actor(owner)))
            .rejects.toMatchObject({status: 412});
        expect(await packingService.getPackingItemById(item.id)).toMatchObject({title: 'Independent title', description: 'Another client description'});

        const resource = {resourceType: 'packing', resourceId: id} as const;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const guest = {kind: 'audience', audience: 'guest'} as const;
        const participant = {kind: 'audience', audience: 'participant'} as const;
        const everyone = {kind: 'audience', audience: 'everyone'} as const;
        const personal = {kind: 'personal', profileId: editor.id} as const;
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        const add = {capability: 'items.add', responsibility: 'use', value: 'allow'} as const;
        const title = {capability: 'resource.title.edit', responsibility: 'use', value: 'allow'} as const;
        const description = {capability: 'resource.description.edit', responsibility: 'use', value: 'allow'} as const;
        const guestBefore = await readPreparedPermissionPolicy(resource, admission, guest);
        const participantBefore = await readPreparedPermissionPolicy(resource, admission, participant);
        const absent = await readPreparedPermissionPolicy(resource, admission, personal);
        const header = await readPermissionHeaderBaseline('packing', id, admission);
        await savePackingPolicies(resource, admission, [{target: guest, changes: [add], editToken: guestBefore.editToken}]);
        await savePackingPolicies(resource, admission, [{target: participant, changes: [read], editToken: participantBefore.editToken}]);
        await expect(savePackingPolicies(resource, admission, [{target: guest, changes: [{...add, value: 'inherit'}],
            editToken: guestBefore.editToken}])).rejects.toMatchObject({status: 412});
        expect((await readPreparedPermissionPolicy(resource, admission, guest)).cells).toEqual([add]);
        expect((await readPreparedPermissionPolicy(resource, admission, participant)).cells).toEqual([read]);

        await expect(savePermissionHeader('packing', id, undefined, header.editToken, admission)).resolves.toEqual({changed: false});
        const addPersonal = {profileId: editor.id, entry: 'add' as const, editToken: absent.editToken};
        await savePackingPolicies(resource, admission, [{...addPersonal, changes: [title]}]);
        const named = await readPreparedPermissionPolicy(resource, admission, personal);
        const publicBefore = await readPreparedPermissionPolicy(resource, admission, everyone);
        await savePackingPolicies(resource, admission, [{target: everyone, changes: [read], editToken: publicBefore.editToken}]);
        const editPersonal = {target: personal, editToken: named.editToken};
        await savePackingPolicies(resource, admission, [{...editPersonal, changes: [description, {...title, value: 'inherit'}]}]);
        await expect(savePackingPolicies(resource, admission, [{...editPersonal, changes: [title]}])).rejects.toMatchObject({status: 412});

        // A stale Add cannot replace an independently saved entry, even with the same desired cell.
        await expect(savePackingPolicies(resource, admission, [{...addPersonal, changes: [description]}])).rejects.toMatchObject({status: 412});
        expect((await readPreparedPermissionPolicy(resource, admission, personal)).cells).toEqual([description]);
        expect((await readPreparedPermissionPolicy(resource, admission, everyone)).cells).toEqual([read, ...publicBefore.cells]);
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
        await updateRootHeader('packing', id, oldPath);
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const baseline = await readPermissionHeaderBaseline('packing', id, admission);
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
                const observation = getListSnapshotRoot('packing', id).then(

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
            await expect(savePermissionHeader('packing', id,
                {path: rejectedPath, mimetype: 'image/png'} as Express.Multer.File, 'stale-token', admission))
                .rejects.toMatchObject({status: 412});
            await Promise.all(observations);
            expect(removals).toEqual([{path: rejectedPath, persisted: oldPath}]);
            expect(await getListSnapshotRoot('packing', id)).toMatchObject({headerImg: oldPath});

            await expect(savePermissionHeader('packing', id,
                {path: newPath, mimetype: 'image/png'} as Express.Multer.File, baseline.editToken, admission))
                .resolves.toEqual({changed: true});
            await Promise.all(observations);
            expect(removals).toEqual([
                {path: rejectedPath, persisted: oldPath}, {path: oldPath, persisted: newPath},
            ]);
            expect(await getListSnapshotRoot('packing', id)).toMatchObject({headerImg: newPath});

            const current = await readPermissionHeaderBaseline('packing', id, admission);
            await expect(savePermissionHeader('packing', id, undefined, current.editToken, admission)).resolves.toEqual({changed: true});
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
        await writePackingAuthority(id, profilePolicy, [itemDescription]);
        const first = (await readPermissionListActionView('packing', id, actor(editor))).items[0];
        const second = (await readPermissionListActionView('packing', id, actor(owner))).items[0];

        // Run both real description writers together and retain each outcome before inspecting capacity behavior.
        const edits = await Promise.allSettled([
            patchPermissionListItem('packing', id, first.id, {description: 'Public edit'}, first.editToken, actor(editor)),
            patchPermissionListItem('packing', id, second.id, {description: 'Organizer edit'}, second.editToken, actor(owner)),
        ]);
        expect(edits.filter(result => result.status === 'fulfilled')).toHaveLength(1);
        expect(edits.filter(result => result.status === 'rejected')).toEqual([
            expect.objectContaining({reason: expect.objectContaining({status: 412})}),
        ]);

        // Capacity reduction preserves existing assignments and desired-membership idempotency, while excluding a new contender.
        await setPermissionListSelfAssignment('packing', id, first.id, true, actor(editor));
        await setPermissionListSelfAssignment('packing', id, first.id, true, actor(owner));
        expect(await packingService.getPackingAssignmentCounts(id)).toEqual({[first.id]: 2});
        const capacityBaseline = (await readPermissionListActionView('packing', id, actor(owner))).items[0];
        await patchPermissionListItem('packing', id, first.id, {maxAssignees: 1}, capacityBaseline.editToken, actor(owner));
        expect((await readPermissionListActionView('packing', id, actor(owner))).items[0]).toMatchObject({assignedCount: 2, maxAssignees: 1});
        expect(await setPermissionListSelfAssignment('packing', id, first.id, true, actor(owner))).toMatchObject({assignedCount: 2});
        const another = await persistIntegrationProfile({name: 'Capacity competitor'});
        await expect(setPermissionListSelfAssignment('packing', id, first.id, true, actor(another))).rejects.toMatchObject({status: 409});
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
            const before = (await readPermissionListActionView('packing', id, actor(owner))).items;
            const native = before[0];
            const versioned = before[1];
            const nativeWrite = packing.updateItemAttr(native.id,
                {field: 'maxAssignees', value: scenario.value});
            if (Object.hasOwn(scenario, 'saved')) await nativeWrite;
            else await expect(nativeWrite).rejects.toBeInstanceOf(QueryFailedError);
            const versionedWrite = patchPermissionListItem('packing', id, versioned.id, {maxAssignees: scenario.value}, versioned.editToken, actor(owner));
            if (Object.hasOwn(scenario, 'saved')) await versionedWrite;
            else await expect(versionedWrite).rejects.toBeInstanceOf(QueryFailedError);

            const after = (await readPermissionListActionView('packing', id, actor(owner))).items;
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
        await writePackingAuthority(id, profilePolicy, [itemDescription]);
        const frontendBaseline = (await readPermissionListActionView('packing', id, actor(editor))).items[0];
        await packing.updateItemDescription(frontendBaseline.id, {description: 'Native edit'});
        await expect(patchPermissionListItem('packing', id, frontendBaseline.id, {description: 'Stale frontend edit'}, frontendBaseline.editToken, actor(editor)))
            .rejects.toMatchObject({status: 412});
        const current = (await readPermissionListActionView('packing', id, actor(editor))).items[0];
        await patchPermissionListItem('packing', id, current.id, {description: 'Frontend edit'}, current.editToken, actor(editor));

        // Legacy item endpoints ignore extra expectedValue fields. A versioned
        // token must protect the API without silently adding native preconditions.
        await packing.updateItemDescription(current.id, {description: 'Stale native edit', expectedValue: current.description});
        expect((await packingService.getPackingItemById(current.id))!.description).toBe('Stale native edit');
        await expect(patchPermissionListItem('packing', id, current.id, {description: 'Stale frontend edit'}, current.editToken, actor(editor)))
            .rejects.toMatchObject({status: 412});
        await packing.updateItemAttr(current.id, {field: 'title', value: 'Updated item'});
        expect((await packingService.getPackingItemById(current.id))!.title).toBe('Updated item');

        const entity = (await getListSnapshotRoot('packing', id))!;
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const metadata = await readPermissionListMetadata('packing', id, ownerAdmission);
        await savePermissionListMetadata('packing', id, {title: 'Frontend setup edit'}, metadata.editToken, ownerAdmission);

        // Unlike item endpoints, original native properties reject unsupported
        // body keys through Joi. Their unchanged error is validation, not a new412.
        await expect(packing.updateProperties(entity, {title: 'Stale native setup', expectedValues: {title: entity.title}}))
            .rejects.toMatchObject({status: 400});
        await packing.updateProperties(entity, {description: 'Independent native setup'});
        expect(await getListSnapshotRoot('packing', id)).toMatchObject({title: 'Frontend setup edit', description: 'Independent native setup'});

        // A relink after native route discovery supersedes that route's permission
        // context. The original native root transaction rejects that stale captured
        // entity; the literal protects its unchanged native conflict wording.
        const eventId = await createIntegrationEvent(owner.id, 'Relinked metadata parent');
        await attachPackingFixture(id, eventId);
        const conflict = {status: 409, message: 'The linked event changed. Reload and try again.'};
        await expect(packing.updateProperties(entity, {title: 'Retired native context'})).rejects.toMatchObject(conflict);
        expect(await getListSnapshotRoot('packing', id)).toMatchObject({title: 'Frontend setup edit', eventId});
    }));

    /**
     * Attach a private parent and grant individual root/child methods without admitting the linked detail page.
     * Native properties/item/Quick Add/header hooks retain their original route-owned admission boundary.
     * The same actor needs both Read and Add for versioned item creation. Those two grants still
     * leave the Settings editor unavailable.
     */
    it('keeps native persistence hooks independent of versioned linked-page admission', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(owner.id, 'Private native mutation parent');
        const id = await fixture();
        await attachPackingFixture(id, eventId);
        await writePackingAuthority(id, profilePolicy, [{...listRead, value: 'inherit'}]);
        const item = (await readPermissionListActionView('packing', id, actor(owner))).items[0];
        await expect(readPermissionListActionView('packing', id, actor(editor))).rejects.toMatchObject({status: 403});
        const entity = (await getListSnapshotRoot('packing', id))!;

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
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const header = await readPermissionHeaderBaseline('packing', id, ownerAdmission);
        await expect(savePermissionHeader('packing', id, undefined, header.editToken, ownerAdmission)).resolves.toEqual({changed: false});
        expect(await getListSnapshotRoot('packing', id)).toMatchObject({title: 'Native title-only grant'});
        expect(await packingService.getPackingItemById(item.id)).toMatchObject({description: 'Native child grant'});
        const target = {kind: 'personal', profileId: editor.id} as const;
        const editorAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const input = {title: 'Versioned qualified grant', description: null, maxAssignees: 1, requiredByAll: false};
        await writePackingAuthority(id, target, [addItem]);
        await expect(readPermissionListActionView('packing', id, editorAdmission)).rejects.toMatchObject({status: 403});
        await expect(createPermissionListItem('packing', id, input, editorAdmission)).rejects.toMatchObject({status: 403});
        expect(await packingService.getPackingItems(id)).toHaveLength(4);

        await writePackingAuthority(id, target, [listRead]);
        const created = await createPermissionListItem('packing', id, input, editorAdmission);
        expect(await packingService.getPackingItemById(created.id)).toMatchObject({profileId: editor.id, pos: 2});
        expect((await readPermissionListActionView('packing', id, editorAdmission)).capabilities.addItem).toBe(true);
        await expect(readPermissionListSettings('packing', id, editorAdmission)).rejects.toMatchObject({status: 403});
    }));

    /**
     * Grant linked list Read, title editing and item description editing without readable parent or assignments.
     * Save the independent fields from sparse baselines, then replace their edit grants with one delegated Access cell.
     * Revoke and restore ordinary Read to check that the otherwise qualified Guest policy edit requires it.
     */
    it('shares independently granted metadata, item and access actions while keeping private projections bounded', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const eventId = await createIntegrationEvent(owner.id, 'Action-only linked parent');
        await attachPackingFixture(id, eventId);
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const personal = {kind: 'personal', profileId: editor.id} as const;
        const guest = {kind: 'audience', audience: 'guest'} as const;
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        const title = {capability: 'resource.title.edit', responsibility: 'use', value: 'allow'} as const;
        const description = {capability: 'items.description.edit', responsibility: 'use', value: 'allow'} as const;
        const add = {capability: 'items.add', responsibility: 'use', value: 'allow'} as const;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const local = [read, title, description] as const;
        await adminService.withLockedPermissionWrite(resource, [editor.id], async manager => {

            // Remove the starter Read grants so the editor can only enter through the named policy and cannot see the roster.
            await writePermissionDecisions(manager, resource, profilePolicy, [
                {...read, value: 'inherit'}, {capability: 'participants.read', responsibility: 'use', value: 'inherit'},
            ]);
            await writePermissionDecisions(manager, resource, personal, local);
        });
        const item = (await packingService.getPackingItems(id))[0];
        await insertListAssignment('packing', item.id, owner.id);
        const view = await readPermissionListActionView('packing', id, admission);
        expect(view).toMatchObject({currentEventId: null, currentEventUrl: null});
        expect(view.items.find(row => row.id === item.id)).toMatchObject({assignedCount: 1, assignees: []});

        const metadata = await readPermissionListMetadata('packing', id, admission);
        expect(metadata.values).toEqual({title: creation().title});
        await savePermissionListMetadata('packing', id, {title: 'Independent versioned title'}, metadata.editToken, admission);
        const entity = (await getListSnapshotRoot('packing', id))!;
        await packing.updateProperties(entity, {title: 'Independent native title'});
        expect(await getListSnapshotRoot('packing', id)).toMatchObject({title: 'Independent native title'});

        const itemBaseline = await readPermissionListItemEditBaseline('packing', id, item.id, admission);
        expect(itemBaseline.values).toEqual({description: 'Shared shelter'});
        expect(itemBaseline.editableFields).toEqual(['description']);
        await patchPermissionListItem('packing', id, item.id, {description: 'Independent versioned description'}, itemBaseline.editToken, admission);
        await packing.updateItemDescription(item.id, {description: 'Independent native description'});
        expect(await packingService.getPackingItemById(item.id)).toMatchObject({description: 'Independent native description'});
        const titleOnly = await readPermissionListSettings('packing', id, admission);
        expect(titleOnly.access).toBeNull();
        expect(titleOnly.editableFields).toEqual(['title']);
        await expect(readPreparedEntityAccess(resource, admission)).rejects.toMatchObject({status: 403});

        await adminService.withLockedPermissionWrite(resource, [editor.id], manager =>
            writePermissionDecisions(manager, resource, personal, [
                {...title, value: 'inherit'}, {...description, value: 'inherit'}, add, {...add, responsibility: 'share'},
            ]));
        const guestBefore = await readPreparedPermissionPolicy(resource, admission, guest);
        const guestChanges = [{target: guest, editToken: guestBefore.editToken, changes: [add]}];
        const guestDraft = {policies: guestChanges, groups: []};
        const {reviewToken, prospectiveGroupIds} = await reviewPreparedEntityAccessMaintenance(resource, admission, guestDraft);

        // A review prepared with Read cannot authorize Save once that Read is gone.
        await adminService.withLockedPermissionWrite(resource, [editor.id], manager =>
            writePermissionDecisions(manager, resource, personal, [{...read, value: 'inherit'}]));
        await expect(readPreparedPermissionPolicy(resource, admission, guest)).rejects.toMatchObject({status: 403});
        await expect(savePreparedEntityAccessMaintenance(resource, admission, guestDraft, {reviewToken, prospectiveGroupIds}))
            .rejects.toMatchObject({status: 403});
        await expect(readPermissionListActionView('packing', id, admission)).rejects.toMatchObject({status: 403});
        await expect(readPermissionListMetadata('packing', id, admission)).rejects.toMatchObject({status: 403});
        await expect(readPermissionListItemEditBaseline('packing', id, item.id, admission)).rejects.toMatchObject({status: 403});

        await adminService.withLockedPermissionWrite(resource, [editor.id], manager =>
            writePermissionDecisions(manager, resource, personal, [read]));
        expect((await readPreparedPermissionPolicy(resource, admission, guest)).cells).toEqual(guestBefore.cells);
        await savePackingPolicies(resource, admission, guestChanges);
        const guestSaved = await readPreparedPermissionPolicy(resource, admission, guest);
        expect(guestSaved.cells).toEqual([add]);
        const denyAdd = {...add, value: 'deny'} as const;
        await savePackingPolicies(resource, admission, [{target: guest, editToken: guestSaved.editToken, changes: [denyAdd]}]);
        expect((await readPreparedPermissionPolicy(resource, admission, guest)).cells).toEqual([denyAdd]);
    }));

    /**
     * For account and Guest Profiles, grant linked list Read and item description edits independently of the Event.
     * Validate that its baseline/token exposes only that field; hidden-field edits remain independent while
     * cross-actor/stale evidence and revoked methods reject. Separately grant ordering and save a complete
     * reviewed order without disclosing parent or assignment information in its response.
     */
    for (const identity of ['account', 'guest'] as const) it(`supplies minimal item and order baselines to a grant-only linked ${identity} actor`, withIntegrationDatabaseFixture(async () => {
        let profile = editor;
        if (identity === 'guest') {
            const guest = await userService.createGuest('Grant-only Packing editor');
            profile = guest.profile;
        }
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const eventId = await createIntegrationEvent(owner.id, 'Private edit-baseline parent');
        const id = await fixture(ownerAdmission, eventId);
        expect(await getListSnapshotRoot('packing', id)).toMatchObject({eventId});
        const foreign = identity === 'account' ? await fixture(ownerAdmission) : null;
        await writePackingAuthority(id, profilePolicy, [{...listRead, value: 'inherit'}]);
        const [first, second] = await packingService.getPackingSnapshotItems(AppDataSource.manager, id);
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(profile));
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const target = {kind: 'personal', profileId: profile.id} as const;
        await writePackingAuthority(id, target, [itemDescription]);
        await expect(readPermissionListItemEditBaseline('packing', id, first.id, admission)).rejects.toMatchObject({status: 403});
        await writePackingAuthority(id, target, [listRead]);

        // The readable list still has a private Event and the baseline discloses only the admitted field.
        const baseline = await readPermissionListItemEditBaseline('packing', id, first.id, admission);
        expect(baseline).toEqual({id: first.id, values: {description: 'Shared shelter'},
            editableFields: ['description'], editToken: expect.any(String)});
        expect(contractValidator('PackingItemEditBaseline')(baseline)).toBe(true);

        // Hashing a hidden, guessable field would disclose evidence even without its
        // raw value. Assert the actual public token payload contains only visible hashes.
        const payload = JSON.parse(Buffer.from(baseline.editToken.slice(6, -1), 'base64url').toString('utf8'));
        expect(Object.keys(payload.fields)).toEqual(['description']);
        if (identity === 'account') {
            expect(await readPermissionListItemEditBaseline('packing', id, second.id, admission))
                .toMatchObject({id: second.id, values: {description: null}, editableFields: ['description']});
            await expect(readPermissionListItemEditBaseline('packing', foreign!, first.id, admission))
                .rejects.toMatchObject({status: 404});
            const anonymous = captureApiSessionAdmission(await persistIntegrationPermissionSession());
            await expect(readPermissionListItemEditBaseline('packing', id, first.id, anonymous)).rejects.toMatchObject({status: 403});
            await expect(readPermissionListOrderBaseline('packing', id, admission)).rejects.toMatchObject({status: 403});
            await expect(readPermissionListOrderBaseline('packing', id, anonymous))
                .rejects.toMatchObject({status: 403});
            await expect(patchPermissionListItem('packing', id, first.id, {title: 'Unqualified title edit'}, baseline.editToken, admission))
                .rejects.toMatchObject({status: 403});
        }

        // A visible field's token remains useful after an independent hidden-field
        // edit. Cross-actor evidence and stale writes to that same field still fail.
        const ownerBaseline = await readPermissionListItemEditBaseline('packing', id, first.id, ownerAdmission);
        await expect(patchPermissionListItem('packing', id, first.id, {description: 'Wrong actor evidence'}, ownerBaseline.editToken, admission))
            .rejects.toMatchObject({status: 412});
        await patchPermissionListItem('packing', id, first.id, {title: 'Independent owner title'}, ownerBaseline.editToken, ownerAdmission);
        await patchPermissionListItem('packing', id, first.id, {description: 'Grant-only description'}, baseline.editToken, admission);
        if (identity === 'account') await expect(patchPermissionListItem('packing', id, first.id, {description: 'Stale description'}, baseline.editToken, admission))
            .rejects.toMatchObject({status: 412});
        expect(await packingService.getPackingItemById(first.id)).toMatchObject({
            title: 'Independent owner title', description: 'Grant-only description',
        });

        // Removing the edit grant revokes baseline admission and invalidates the old comparison.
        if (identity === 'account') {
            await writePackingAuthority(id, target, [{...itemDescription, value: 'inherit'}]);
            await expect(readPermissionListItemEditBaseline('packing', id, first.id, admission)).rejects.toMatchObject({status: 403});
            await expect(patchPermissionListItem('packing', id, first.id, {description: 'Revoked field'}, baseline.editToken, admission))
                .rejects.toMatchObject({status: 403});
        }

        // Independent ordering needs child Read and leaves the Event's identity and URL private.
        await adminService.withLockedPermissionWrite(resource, [profile.id], manager =>
            writePermissionDecisions(manager, resource, target, [{capability: 'packing.items.order', responsibility: 'use', value: 'allow'}]));
        expect(await readPermissionListActionView('packing', id, admission)).toMatchObject({currentEventId: null, currentEventUrl: null});
        const order = await readPermissionListOrderBaseline('packing', id, admission);
        expect(order).toEqual({items: [{id: first.id, position: 0}, {id: second.id, position: 1}], orderToken: expect.any(String)});
        expect(contractValidator('ListOrderBaseline')(order)).toBe(true);
        if (identity === 'account') await expect(readPermissionListOrderBaseline('packing', foreign!, admission))
            .rejects.toMatchObject({status: 403});
        const currentOwnerBaseline = await readPermissionListItemEditBaseline('packing', id, first.id, ownerAdmission);
        await patchPermissionListItem('packing', id, first.id, {description: 'Independent of order'}, currentOwnerBaseline.editToken, ownerAdmission);
        await reorderPermissionListItems('packing', id, {itemIds: [second.id, first.id]}, order.orderToken, admission);
        if (identity === 'account') await expect(reorderPermissionListItems('packing', id, {itemIds: [first.id, second.id]}, order.orderToken, admission))
            .rejects.toMatchObject({status: 412});
        expect((await readPermissionListOrderBaseline('packing', id, admission)).items).toEqual([
            {id: second.id, position: 0}, {id: first.id, position: 1},
        ]);
    }), identity === 'account' ? 15_000 : undefined);

    /**
     * Create a real Guest/Profile and grant its administrator mask on an existing root.
     * It may read the admitted settings and duplicate draft, but create remains account-only and removal
     * remains ownership-bound. Validate the actual generated duplicate shape rather than inferring rights
     * from a settings capability label or allowing a draft to authorize creation.
     */
    it('preserves guest administration and duplicate GET but prohibits account-only creation', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const guest = await userService.createGuest('Packing guest administrator');
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(guest.profile));
        await adminService.withLockedPermissionWrite(resource, [guest.profile.id], manager =>
            writePermissionDecisions(manager, resource, {kind: 'personal', profileId: guest.profile.id}, [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {capability: 'resource.read', responsibility: 'share', value: 'allow'},
                {capability: 'resource.duplicate', responsibility: 'use', value: 'allow'},
                {capability: 'resource.header.edit', responsibility: 'use', value: 'allow'},
            ]));
        const settings = await readPermissionListSettings('packing', id, admission);
        expect(settings.capabilities).toMatchObject({duplicate: false, duplicateRequiresAccount: true, remove: false,
            managePermissions: true, editHeader: true});

        // An admitted Guest duplicate draft remains separate from account-only creation and ownership-only deletion.
        const duplicate = await readPreparedDuplicate('packing', id, admission);
        expect(duplicate).toMatchObject({title: 'Complete packing', formContext: {resourceType: 'packing', policies: expect.any(Array)}});
        expect(contractValidator('NormalizedPackingDuplicate')(duplicate)).toBe(true);
        const input = {title: duplicate.title, description: duplicate.description ?? null, eventId: duplicate.eventId,
            items: copiedItems(duplicate.items), permissions: {policies: duplicate.formContext.policies, groups: []}};
        expect(contractValidator('NormalizedPackingCreateInput')(input)).toBe(true);
        await expect(Promise.resolve().then(() => createPreparedPacking(input, undefined, admission,
            () => { throw new Error('Creation must not prepare a Guest receipt'); }))).rejects.toMatchObject({status: 403});
    }));

    /** Seed existing Account or Guest ownership and its current Session without using the creation command. */
    async function preparePackingOwnership(guestOwner: boolean) {
        const overviewProfile = guestOwner ? (await userService.createGuest('Packing guest owner')).profile
            : await persistIntegrationProfile({name: 'Scoped Packing account owner'});
        const [id, item] = await createPackingListWithItem(overviewProfile.id);
        const title = `Native ${guestOwner ? 'guest' : 'account'} overview ownership`;
        await packingService.updatePackingListTitle(id, title);
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(overviewProfile));
        return {overviewProfile, id, item, title, admission};
    }

    /** Witness owner controls, private hiding and the account-only creation boundary independently of deletion. */
    it.each(['account', 'guest'] as const)('projects controls and private placement for a persisted %s Packing owner', withIntegrationDatabaseFixture(async identity => {
        const {overviewProfile, id, admission} = await preparePackingOwnership(identity === 'guest');
        const overview = await readOverviewForProfile({collection: 'owner', region: 'main'}, overviewProfile);
        expect(contractValidator('OverviewRegion')(overview)).toBe(true);
        expect(overview.items).toHaveLength(1);
        expect(overview.items[0]).toMatchObject({id, capabilities: {duplicate: identity === 'account', remove: true,
            ...(identity === 'guest' ? {duplicateRequiresAccount: true} : {})}});
        const settings = await readPermissionListSettings('packing', id, admission);
        expect(settings.capabilities).toMatchObject({remove: true, duplicate: identity === 'account'});
        expect(contractValidator('ListSettings')(settings)).toBe(true);
        expect((await readPermissionListActionView('packing', id, admission)).capabilities.manageSettings).toBe(true);
        if (identity === 'guest') {
            await expect(async () => createPreparedPacking(creation(), undefined, admission, () => {}))
                .rejects.toMatchObject({status: 403});
        }
        await saveOverviewVisibilityForProfile({type: 'packing', id}, 'hidden', overviewProfile);
        const hidden = await readOverviewForProfile({collection: 'owner', region: 'hidden'}, overviewProfile);
        expect(hidden.items[0]).toMatchObject({id, capabilities: {duplicate: identity === 'account', remove: true}});
        expect(await getListSnapshotRoot('packing', id)).toMatchObject({ownerId: overviewProfile.id});
    }));

    /** Grant independent management to an actual nonowner while preserving the real profile and Session. */
    async function grantPackingDeletionWitness(id: string, guestOwner: boolean) {
        const profile = guestOwner ? editor : (await userService.createGuest('Packing guest nonowner')).profile;
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(profile));
        const target = {kind: 'personal', profileId: profile.id} as const;
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        const manage = [{...read, responsibility: 'share'}, {capability: 'resource.header.edit', responsibility: 'use', value: 'allow'}] as const;
        await adminService.withLockedPermissionWrite(resource, [profile.id], manager =>
            writePermissionDecisions(manager, resource, target, [read, ...manage]));
        return {profile, resource, admission, target, manage};
    }

    /** Revoke management while retaining the same nonowner's ordinary Overview membership. */
    it.each(['account', 'guest'] as const)('retains read-only Packing Overview membership after management by a nonowner of a %s root ends', withIntegrationDatabaseFixture(async identity => {
        const {id, title} = await preparePackingOwnership(identity === 'guest');
        const {profile, resource, target, manage} = await grantPackingDeletionWitness(id, identity === 'guest');
        await adminService.withLockedPermissionWrite(resource, [profile.id], manager =>
            writePermissionDecisions(manager, resource, target, manage.map(cell => ({...cell, value: 'inherit'}))));
        const delegated = await readOverviewForProfile({collection: 'owner', region: 'main', q: title}, profile);
        expect(delegated.items).toHaveLength(1);
        expect(delegated.items[0]).toMatchObject({id});
        expect(delegated.items[0].capabilities).toBeUndefined();
    }));

    /** Require Read and Delete for a nonowner and exercise the actual root, item and assignment writer. */
    it.each(['account', 'guest'] as const)('requires ordinary Read and Delete for permanent Packing deletion by a delegated %s profile', withIntegrationDatabaseFixture(async identity => {
        const {overviewProfile, id, item, admission} = await preparePackingOwnership(identity === 'guest');
        const {profile, resource, target, admission: administratorAdmission} = await grantPackingDeletionWitness(id, identity === 'guest');
        const read = {capability: 'resource.read', responsibility: 'use'} as const;
        const remove = {capability: 'resource.delete', responsibility: 'use', value: 'allow'} as const;

        // Full administrative grants deliberately do not imply ownership, for either
        // account or guest profiles. Denied deletions leave the persisted root intact.
        expect((await readPermissionListSettings('packing', id, administratorAdmission)).capabilities)
            .toMatchObject({remove: false, editHeader: true, managePermissions: true});
        expect(await readPreparedEntityAccess(resource, administratorAdmission)).toMatchObject({maintenance: {personalEntries: true}});
        await expect(deletePreparedList(id, administratorAdmission, packing.deleteEntity)).rejects.toMatchObject({status: 403});
        expect(await getListSnapshotRoot('packing', id)).toMatchObject({ownerId: overviewProfile.id});

        // Grant Delete while denying Read. Its authorization must be refreshed after the later Read grant.
        await adminService.withLockedPermissionWrite(resource, [profile.id], manager =>
            writePermissionDecisions(manager, resource, target, [remove, {...read, value: 'deny'}]));
        await expect(deletePreparedList(id, administratorAdmission, packing.deleteEntity)).rejects.toMatchObject({status: 403});
        expect(await getListSnapshotRoot('packing', id)).toMatchObject({ownerId: overviewProfile.id});

        await setPermissionListSelfAssignment('packing', id, item.id, true, admission);
        expect(await AppDataSource.getRepository(PackingAssignment).countBy({entity: {id}})).toBe(1);
        await adminService.withLockedPermissionWrite(resource, [profile.id], manager =>
            writePermissionDecisions(manager, resource, target, [{...read, value: 'allow'}]));
        expect((await readPermissionListSettings('packing', id, administratorAdmission)).capabilities.remove).toBe(true);
        await deletePreparedList(id, administratorAdmission, packing.deleteEntity);
        expect(await getListSnapshotRoot('packing', id)).toBeNull();
        expect((await packingService.getPackingListByProfileId(overviewProfile.id)).map(list => list.id)).not.toContain(id);
        expect(await AppDataSource.getRepository(PackingItem).countBy({entity: {id}})).toBe(0);
        expect(await AppDataSource.getRepository(PackingAssignment).countBy({entity: {id}})).toBe(0);
    }));

    /**
     * Persist participation, a historical null capacity and archival before reading the actual duplicate draft.
     * The draft preserves supported content and ordinary destination settings without saved assignment, Profile, image or archive state.
     * After deliberately choosing a valid new capacity, create the copy and require fresh unarchived state
     * and zero assignments, distinguishing a readable historical draft from stricter new creation input.
     */
    it('duplicates content and defaults without assignments, files, or lifecycle; retains historical nullable capacity in the draft', withIntegrationDatabaseFixture(async () => {
        const id = await fixture();
        const item = (await readPermissionListActionView('packing', id, actor(owner))).items[0];
        await setPermissionListSelfAssignment('packing', id, item.id, true, actor(editor));
        await packingService.updatePackingItem(item.id, {maxAssignees: null});
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        await archivePermissionEntity({type: 'packing', id}, admission);
        const duplicate = await readPreparedDuplicate('packing', id, admission);
        expect(duplicate).toMatchObject({title: 'Complete packing', eventId: null});
        expect(duplicate.items[0].maxAssignees).toBeNull();
        expect(contractValidator('NormalizedPackingDuplicate')(duplicate)).toBe(true);
        const {formContext, ...copiedContent} = duplicate;
        expect(formContext).toEqual(readPreparedCreationContext('packing', actor(owner)));
        expect(copiedContent).not.toHaveProperty('defaultPermissions');
        expect(JSON.stringify(copiedContent)).not.toMatch(/header|archive|assigned|profile/);

        // Choose a valid new capacity explicitly before creating the copy; the historical draft alone is not a valid new input.
        duplicate.items[0].maxAssignees = 1;
        const items = copiedItems(duplicate.items);
        const copied = await createPreparedPacking({title: duplicate.title, description: duplicate.description ?? null,
            eventId: duplicate.eventId, items, permissions: {policies: formContext.policies, groups: []}}, undefined, admission,
            result => expect(contractValidator('EntityCreationResult')(result)).toBe(true));
        const view = await readPermissionListActionView('packing', copied.id, admission);
        expect(view).toMatchObject({headerUrl: null, archived: false, inheritedArchived: false});
        expect(view.items.every(row => row.assignedCount === 0)).toBe(true);
        expect(await getListSnapshotRoot('packing', id)).toMatchObject({archivedAt: expect.any(Date)});
        expect(await packingService.getPackingItemById(item.id)).toMatchObject({maxAssignees: null});
        expect(await AppDataSource.getRepository(PackingAssignment).countBy({item: {id: item.id}})).toBe(1);
    }));

    it('rolls back a relink when preparing its resulting admission receipt fails', withIntegrationDatabaseFixture(

        /**
         * Invoke the held association operation used by reviewed Save and fail before it commits.
         * Observe the new association and current ordinary Read on its actual transaction manager,
         * then verify the original row and tracking are restored.
         */
        async function rejectedRelinkCompletion() {
            const id = await fixture();
            const eventId = await createIntegrationEvent(owner.id, 'Packing completion rollback parent');
            const resource = {resourceType: 'packing', resourceId: id} as const;
            const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
            const {session, sessionEntry} = capturePermissionCommandAdmission(admission);
            const before = (await getListSnapshotRoot('packing', id))!;
            const baseline = await readPreparedPermissionAssociation(resource, admission);
            const failure = new Error('Controlled completion failure');
            const draft = {eventId, expectedEventId: null, editToken: baseline.editToken};

            /**
             * Observe the persisted relationship and current ordinary admission before failing this transaction.
             */
            await expect(withPreparedPermissionAssociation(resource, draft, session, async function rejectPreparedAdmission(manager, context, effect) {
                const outcome = await applyPreparedPermissionAssociation(manager, context, effect);
                expect(manager.queryRunner?.isTransactionActive).toBe(true);
                expect(outcome).toEqual({changed: true, eventId});
                expect((await getListSnapshotRoot('packing', id, manager))?.eventId).toBe(eventId);
                expect((await readPermissionSourceContext(manager, resource, context.recipient)).resource).toEqual(resource);
                throw failure;
            }, sessionEntry)).rejects.toBe(failure);
            expect(await getListSnapshotRoot('packing', id)).toEqual(before);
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

            // Test connection-only authority by removing the starter Profile Read on this child.
            await writePackingAuthority(id, profilePolicy, [{...listRead, value: 'inherit'}]);
            await setConnectionUses(resource, 'allow');
            await setConnectionUses(event, 'allow');
            const baseline = await readPreparedPermissionAssociation(resource, editorAdmission);
            const ownerBaseline = await readPreparedPermissionAssociation(resource, ownerAdmission);

            // The independent connection grant admits the move while the resulting ordinary detail stays private.
            await expect(confirm({eventId, expectedEventId: null, editToken: baseline.editToken}))
                .resolves.toEqual({changed: true, eventId});
            expect((await getListSnapshotRoot('packing', id))?.eventId).toBe(eventId);
            await expect(readPermissionListActionView('packing', id, editorAdmission)).rejects.toMatchObject({status: 403});
            expect(await readPermissionListActionView('packing', id, ownerAdmission)).toMatchObject({currentEventId: eventId});

            // A no-op still requires current connection authority. Only a changed relation compares the token.
            const beforeNoOp = (await getListSnapshotRoot('packing', id))!;
            const unchanged = {eventId, expectedEventId: null};
            await expect(confirm(unchanged)).resolves.toEqual({changed: false, eventId});
            await expect(confirm({...unchanged, editToken: ownerBaseline.editToken}, ownerAdmission))
                .resolves.toEqual({changed: false, eventId});
            for (const editToken of ['', '*', `W/${ownerBaseline.editToken}`]) {
                expect(() => reviewPreparedPermissionAssociation(resource, ownerAdmission, {...unchanged, editToken}))
                    .toThrowError(expect.objectContaining({code: 'VALIDATION_FAILED'}));
            }
            expect(await changePermissionAssociation(resource, unchanged, ownerAdmission.identity)).toEqual({changed: false, eventId});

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
            expect(await getListSnapshotRoot('packing', id)).toEqual(beforeNoOp);

            // Regrant connection authority, unlink through fresh evidence and recheck the independent ordinary Read.
            await setConnectionUses(resource, 'allow');
            const linked = await readPreparedPermissionAssociation(resource, editorAdmission);
            expect(linked.connection.event?.id).toBe(eventId);
            await expect(confirm({...unlink, editToken: linked.editToken})).resolves.toEqual({changed: true, eventId: null});
            expect((await getListSnapshotRoot('packing', id))?.eventId).toBeNull();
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
            const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
            const failure = new Error('Controlled lifecycle completion failure');
            const archivedAt = new Date('2026-10-13T12:00:00.000Z');
            const before = (await getListSnapshotRoot('packing', id))!;
            const originalWrite = lifecycleService.updateLifecycleMetadata;
            const provisional: (Date | null | undefined)[] = [];
            const observeWrite = vi.spyOn(lifecycleService, 'updateLifecycleMetadata').mockImplementation(
                async function observeLifecycleWrite(manager, target, patch) {
                    await originalWrite(manager, target, patch);
                    expect(target).toEqual(reference);
                    expect(manager.queryRunner?.isTransactionActive).toBe(true);
                    provisional.push((await getListSnapshotRoot('packing', id, manager))?.archivedAt);
                });

            /** Check the actual stored provisional marker when the command prepares its reply. */
            function rejectPreparedArchive(result: MutationResultContract): never {
                expect(result).toEqual({changed: true});
                expect(provisional.at(-1)).toEqual(archivedAt);
                throw failure;
            }

            /** Fail only after the genuine current restore writes null in the same transaction. */
            function rejectPreparedRestore(result: MutationResultContract): never {
                expect(result).toEqual({changed: true});
                expect(provisional.at(-1)).toBeNull();
                throw failure;
            }

            try {
                await expect(archivePermissionEntity(reference, admission, rejectPreparedArchive, archivedAt)).rejects.toBe(failure);
                expect(await getListSnapshotRoot('packing', id)).toEqual(before);

                await expect(archivePermissionEntity(reference, admission, undefined, archivedAt)).resolves.toEqual({changed: true});
                const archived = (await getListSnapshotRoot('packing', id))!;
                expect(archived.archivedAt).toEqual(archivedAt);
                await expect(archivePermissionEntity(reference, admission)).resolves.toEqual({changed: false});
                expect(await getListSnapshotRoot('packing', id)).toEqual(archived);
                expect(provisional).toEqual([archivedAt, archivedAt]);

                await expect(restorePermissionEntity(reference, admission, rejectPreparedRestore)).rejects.toBe(failure);
                expect(await getListSnapshotRoot('packing', id)).toEqual(archived);
                await expect(restorePermissionEntity(reference, admission)).resolves.toEqual({changed: true});
                await expect(restorePermissionEntity(reference, admission)).resolves.toEqual({changed: true});
                expect((await getListSnapshotRoot('packing', id))?.archivedAt).toBeNull();
                expect((await readPermissionListSettings('packing', id, admission)).archive).toMatchObject({direct: false, inherited: false});
                expect(provisional).toEqual([archivedAt, archivedAt, null, null, null]);
            } finally {
                observeWrite.mockRestore();
            }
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
        expect(await getListSnapshotRoot('packing', id)).toMatchObject({eventId});
        await archivePermissionEntity({type: 'event', id: eventId}, admission);
        const inherited = await readPermissionListSettings('packing', id, admission);
        expect(inherited.capabilities).toMatchObject({manageArchive: true, restore: false});
        expect(inherited.archive.inherited).toBe(true);
        await expect(restorePermissionEntity({type: 'packing', id}, admission))
            .rejects.toMatchObject({status: 409, code: 'ARCHIVE_INHERITED'});
        const item = (await readPermissionListActionView('packing', id, actor(owner))).items[0];
        await patchPermissionListItem('packing', id, item.id, {description: 'Archival does not freeze packing'}, item.editToken, actor(owner));
        await deletePreparedList(id, admission, packing.deleteEntity);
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

    /** Create one independently owned Event and attached Packing list for real Overview reads. */
    async function preparePackingOverview() {
        const isolatedOwner = await persistIntegrationProfile({name: 'Scoped overview owner'});
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(isolatedOwner));
        const eventId = await createIntegrationEvent(isolatedOwner.id, 'Container for packing');
        const {id} = await createPreparedPacking({...creation(eventId), title: 'Scoped packing overview'}, undefined, admission,
            result => expect(contractValidator('EntityCreationResult')(result)).toBe(true));
        return {isolatedOwner, admission, eventId, id};
    }

    /** Add a real Packing assignment without establishing membership in the containing Event. */
    async function preparePackingOverviewParticipant(id: string) {
        const isolatedParticipant = await persistIntegrationProfile({name: 'Scoped overview participant'});
        const participantAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(isolatedParticipant));
        const [item] = await packingService.getPackingItems(id);
        await setPermissionListSelfAssignment('packing', id, item.id, true, participantAdmission);
        await grantOverviewProfileRead({type: 'packing', id});
        return isolatedParticipant;
    }

    it('keeps owned Event containers and Packing children in the shared Overview path', withIntegrationDatabaseFixture(async () => {
        const {isolatedOwner, eventId, id} = await preparePackingOverview();
        const overview = await readOverviewForProfile({collection: 'owner', region: 'main'}, isolatedOwner);
        expect(contractValidator('OverviewRegion')(overview)).toBe(true);
        expect(overview.items.map(card => [card.type, card.id])).toEqual([['event', eventId]]);
        const children = await readOverviewForProfile({collection: 'owner', region: 'main', eventId}, isolatedOwner);

        // The selected Event encloses the child collection as a complete migrated
        // card. Its destination and permitted owner actions use the same shared projection
        // as the main Overview; child membership and private placement stay independent.
        expect(contractValidator('OverviewRegion')(children)).toBe(true);
        expect(children.parent).toMatchObject({id: eventId, type: 'event', title: 'Container for packing',
            description: 'A production-shaped integration workflow', url: `/event/${eventId}`,
            visibility: 'default', overviewHidden: false, children: {total: 1, matching: 1},
            capabilities: {archive: true, restore: false, duplicate: true, remove: true}});
        expect(children).toMatchObject({totalChildren: 1, childPage: 1, hasPrevious: false, hasNext: false});
        await saveOverviewVisibilityForProfile({type: 'event', id: eventId}, 'shown', isolatedOwner);
        expect((await readOverviewForProfile({collection: 'owner', region: 'main', eventId}, isolatedOwner)).parent)
            .toMatchObject({id: eventId, visibility: 'shown', overviewHidden: false});
        expect(children.items.map(card => card.id)).toEqual([id]);
        expect(children.items[0].url).toBe(`/packing/${id}`);
        expect(children.items[0].capabilities).toEqual({archive: true, restore: false, duplicate: true, remove: true});
        expect(JSON.stringify(children)).not.toMatch(/"(?:ownerId|profileId|email|headerImg)"/u);
    }), 10_000);

    it('keeps Packing participant membership separate from Event membership and ownership', withIntegrationDatabaseFixture(async () => {
        const {eventId, id} = await preparePackingOverview();
        const isolatedParticipant = await preparePackingOverviewParticipant(id);
        const participantView = await readOverviewForProfile({collection: 'participant', region: 'main'}, isolatedParticipant);
        expect(participantView.items.map(card => card.id)).toEqual([id]);
        expect(participantView.items[0].eventContext).toBeNull();
        expect(participantView.parent).toBeNull();
        expect((await readOverviewForProfile({collection: 'owner', region: 'main'}, isolatedParticipant)).items).toEqual([]);
        await expect(saveOverviewVisibilityForProfile({type: 'event', id: eventId}, 'hidden', isolatedParticipant)).rejects.toMatchObject({status: 403});
        expect(JSON.stringify(participantView)).not.toMatch(/"(?:ownerId|profileId|email|headerImg)"/u);
    }));

    it('keeps Packing participant placement private across repeated hiding', withIntegrationDatabaseFixture(async () => {
        const {id} = await preparePackingOverview();
        const isolatedParticipant = await preparePackingOverviewParticipant(id);
        for (let retry = 0; retry < 2; retry++) expect(await saveOverviewVisibilityForProfile({type: 'packing', id: id}, 'hidden', isolatedParticipant))
            .toEqual({visibility: 'hidden', overviewHidden: true, archived: false});
        expect((await readOverviewForProfile({collection: 'participant', region: 'main'}, isolatedParticipant)).items).toEqual([]);
        expect((await readOverviewForProfile({collection: 'participant', region: 'hidden'}, isolatedParticipant)).items.map(card => card.id)).toEqual([id]);
        expect((await readOverviewForProfile({collection: 'owner', region: 'hidden'}, isolatedParticipant)).items).toEqual([]);
    }));

    it('preserves the owner Event collection and empty search after private Packing placement', withIntegrationDatabaseFixture(async () => {
        const {isolatedOwner, admission, eventId, id} = await preparePackingOverview();
        const isolatedParticipant = await preparePackingOverviewParticipant(id);
        await saveOverviewVisibilityForProfile({type: 'packing', id}, 'hidden', isolatedParticipant);
        expect((await readOverviewForProfile({collection: 'owner', region: 'main', eventId}, isolatedOwner)).items.map(card => card.id)).toEqual([id]);
        expect((await readPermissionListActionView('packing', id, admission)).archived).toBe(false);
        await saveOverviewVisibilityForProfile({type: 'packing', id: id}, 'default', isolatedParticipant);
        const search = await readOverviewForProfile({collection: 'participant', region: 'main', q: 'missing', page: '999'}, isolatedParticipant);
        expect(search).toMatchObject({page: 1, items: [], matchingEntities: 0, hasNext: false, hasPrevious: false});
    }));

    it('keeps explicit shown Packing placement across archive and default restoration', withIntegrationDatabaseFixture(async () => {
        const {admission, id} = await preparePackingOverview();
        const isolatedParticipant = await preparePackingOverviewParticipant(id);
        // "Shown" is an explicit preference even for an active card. Later shared archival
        // must keep that card in this profile's main region without pretending it was restored.
        expect(await saveOverviewVisibilityForProfile({type: 'packing', id: id}, 'shown', isolatedParticipant))
            .toEqual({visibility: 'shown', overviewHidden: false, archived: false});
        await archivePermissionEntity({type: 'packing', id}, admission);
        const shownArchived = await readOverviewForProfile({collection: 'participant', region: 'main'}, isolatedParticipant);
        expect(shownArchived.items).toHaveLength(1);
        expect(shownArchived.items[0]).toMatchObject({id, visibility: 'shown', overviewHidden: false, archived: true});
        await saveOverviewVisibilityForProfile({type: 'packing', id: id}, 'default', isolatedParticipant);
        expect((await readOverviewForProfile({collection: 'participant', region: 'main'}, isolatedParticipant)).items).toEqual([]);
        expect((await readOverviewForProfile({collection: 'participant', region: 'hidden'}, isolatedParticipant)).items[0])
            .toMatchObject({id, visibility: 'default', overviewHidden: true, archived: true});
        expect(JSON.stringify(shownArchived)).not.toMatch(/"(?:ownerId|profileId|email|headerImg)"/u);
    }));

    /**
     * Create actual standalone Survey and Event-hosted Activity/Packing resources for one isolated owner.
     * Mixed Overview totals/types/cards and Event-child results must include every eligible real domain.
     * Filtering narrows matching children without changing total ownership, while private Survey hiding
     * and unmatched search preserve actual region counts and standalone destinations.
     */
    it('shows standalone Survey membership and its destination without a filter', withIntegrationDatabaseFixture(async () => {
        const isolatedOwner = await persistIntegrationProfile({name: 'Mixed overview owner'});
        const [surveyId] = await createSurveyWithCombinations(isolatedOwner.id);
        const surveyOnly = await readOverviewForProfile({collection: 'owner', region: 'main'}, isolatedOwner);
        expect(contractValidator('OverviewRegion')(surveyOnly)).toBe(true);
        expect(surveyOnly).toMatchObject({type: 'all', availableTypes: ['survey'], totalEntities: 1,
            matchingEntities: 1, totalCards: 1});

        // Survey and Activity destinations stay inside the frontend even
        // when discovered through the mixed Overview or its Event children.
        expect(surveyOnly.items).toMatchObject([{id: surveyId, type: 'survey', url: `/survey/${surveyId}`}]);
    }));

    /** Seed all four domain types and both linked children without assuming either region or search placement. */
    async function prepareMixedPackingOverview() {
        const isolatedOwner = await persistIntegrationProfile({name: 'Mixed overview owner'});
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(isolatedOwner));
        const [surveyId] = await createSurveyWithCombinations(isolatedOwner.id);
        const eventId = await createIntegrationEvent(isolatedOwner.id, 'Mixed trip');
        const activityId = await createEventActivityPlan(isolatedOwner.id, eventId);
        const {id: packingId} = await createPreparedPacking(creation(eventId), undefined, admission,
            result => expect(contractValidator('EntityCreationResult')(result)).toBe(true));
        return {isolatedOwner, surveyId, eventId, activityId, packingId};
    }

    describe('read-only mixed Event membership', () => {
        let mixed: Awaited<ReturnType<typeof prepareMixedPackingOverview>>;

        // The read cases share one immutable, independently owned cohort and its real creation receipt.
        beforeAll(async function seedReadOnlyMembership() {
            await withIntegrationDatabaseFixture(async function prepareOwnedMembership() {
                mixed = await prepareMixedPackingOverview();
            })();
        });

        it('counts all four resource types on the mixed Overview main region', withIntegrationDatabaseFixture(async () => {
            const {isolatedOwner, eventId} = mixed;
            const overview = await readOverviewForProfile({collection: 'owner', region: 'main'}, isolatedOwner);
            expect(contractValidator('OverviewRegion')(overview)).toBe(true);
            expect(overview).toMatchObject({type: 'all', totalEntities: 4, matchingEntities: 4, totalCards: 2});
            expect(new Set(overview.availableTypes)).toEqual(new Set(['event', 'activity', 'packing', 'survey']));
            expect(overview.items.find(card => card.id === eventId)?.children).toEqual({total: 2, matching: 2});
        }));

        it('includes every eligible Event child in the mixed Overview', withIntegrationDatabaseFixture(async () => {
            const {isolatedOwner, eventId, activityId, packingId} = mixed;
            const children = await readOverviewForProfile({collection: 'owner', region: 'main', eventId}, isolatedOwner);
            expect(children.parent?.children).toEqual({total: 2, matching: 2});
            expect(new Set(children.items.map(card => card.id))).toEqual(new Set([activityId, packingId]));
            expect(children.items.find(card => card.id === activityId)?.url).toBe(`/activity/${activityId}`);
            expect(children.items.find(card => card.id === packingId)?.url).toBe(`/packing/${packingId}`);
        }));

        it('filters mixed Overview Event children by Activity independently of total membership', withIntegrationDatabaseFixture(async () => {
            const {isolatedOwner, eventId, activityId} = mixed;
            const filtered = await readOverviewForProfile({collection: 'owner', region: 'main', type: 'activity'}, isolatedOwner);
            expect(filtered).toMatchObject({type: 'activity', totalEntities: 4, matchingEntities: 1, totalCards: 1});
            expect(filtered.items).toMatchObject([{id: eventId, type: 'event', children: {total: 2, matching: 1}}]);
            const filteredChildren = await readOverviewForProfile({collection: 'owner', region: 'main', type: 'activity', eventId}, isolatedOwner);
            expect(filteredChildren.items.map(card => card.id)).toEqual([activityId]);
        }));
    });

    it('retains mixed Overview totals when a Survey is hidden or a search matches no title', withIntegrationDatabaseFixture(async () => {
        const {isolatedOwner, surveyId} = await prepareMixedPackingOverview();
        await saveOverviewVisibilityForProfile({type: 'survey', id: surveyId}, 'hidden', isolatedOwner);
        const hidden = await readOverviewForProfile({collection: 'owner', region: 'hidden'}, isolatedOwner);
        expect(hidden).toMatchObject({type: 'all', totalEntities: 4, hiddenEntities: 1, matchingEntities: 1});
        expect(hidden.items).toMatchObject([{id: surveyId, type: 'survey', visibility: 'hidden'}]);
        const missing = await readOverviewForProfile({collection: 'owner', region: 'main', q: 'no such title'}, isolatedOwner);
        expect(missing).toMatchObject({type: 'all', totalEntities: 4, matchingEntities: 0, items: []});
    }));
});
