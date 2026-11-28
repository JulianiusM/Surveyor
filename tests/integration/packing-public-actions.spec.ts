/**
 * Exercises independently granted public Packing methods through real versioned operations and persistence.
 * Stored anonymous context IDs and stateless null context are tested separately from account/Profile actors;
 * public tokens compare only permitted fields and never substitute for a current method grant. Cases cover
 * item edits/order/deletion, audience defaults, one administrator, description, header cleanup and discovery,
 * while ordinary reads can be public and personal commands require a Profile. The guarded schema and tracked drain hooks
 * retain real ORM locks, constraints and writes. Only filesystem unlink is intercepted where explicitly
 * asserted; these direct operation scenarios do not claim HTTP/session-store or browser coverage.
 */

import type {TestPackingPublicActionsKind, PackingPublicActionsNormalizedDescription} from '../../src/types/tests/TestDomainTypes';
import {updateRootHeader} from '../../src/backend/modules/database/services/EntityLifecycleService';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import type {ApiSessionAdmissionEvidence} from '../../src/types/server/ApiServerTypes';
import type {EntityDescriptionBaselineContract, NormalizedPermissionAccessSaveContract} from '../../src/types/shared/ApiSchemas';
import type {PermissionCell, PermissionResourceReference} from '../../src/types/server/PermissionTypes';
import {insertListAssignment} from '../../src/backend/modules/database/services/lists/ListService';
import { normalizeListMetadataPatch } from '../../src/backend/modules/entity/properties';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {deleteEntity as deletePacking, requirePackingCreation} from '../../src/backend/controller/lists/packing';
import {deletePreparedList} from '../../src/backend/controller/lists/commands';
import {
    readPreparedPermissionPolicy, reviewPreparedEntityAccessMaintenance, reviewPreparedPermissionAssociation,
    savePreparedEntityAccessMaintenance, searchPreparedPermissionProfiles,
} from '../../src/backend/controller/entity/access';

import * as adminService from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import * as packingService from '../../src/backend/modules/database/services/lists/PackingService';
import {getListSnapshotRoot} from '../../src/backend/modules/database/services/lists/ListService';
import * as userService from '../../src/backend/modules/database/services/UserService';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {archivePermissionEntity} from '../../src/backend/modules/archive/lifecycle';
import {readPermissionHeaderBaseline, savePermissionHeader} from '../../src/backend/modules/entity/header';
import {readPermissionListDescription, readPermissionListMetadata, readPermissionListSettings,
    savePermissionListDescription, savePermissionListMetadata} from '../../src/backend/modules/lists/metadata';
import {readPermissionListActionView, readPermissionListItemEditBaseline, readPermissionListOrderBaseline} from '../../src/backend/modules/lists/reading';
import {createPermissionListItem, deletePermissionListAssignment, deletePermissionListItem, patchPermissionListItem, reorderPermissionListItems}
    from '../../src/backend/modules/lists/management/itemCommands';
import {setPermissionListSelfAssignment} from '../../src/backend/modules/lists/management/commands';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {ordinaryPermissionSession, readPermissionHeaderPath} from '../../src/backend/modules/permissions/reading/reading';
import {createApiRequest} from '../factories/apiActionFactory';
import {createIntegrationEvent, persistIntegrationPermissionSession, persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let target: Profile;
const publicRead = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
const publicItemDescription = {capability: 'items.description.edit', responsibility: 'use', value: 'allow'} as const;

/** Capture a genuine stored anonymous comparison context or a cookie-free new request. */
async function publicAdmission(kind: TestPackingPublicActionsKind) {
    if (kind === 'stateless') return captureApiSessionAdmission(createApiRequest());
    return captureApiSessionAdmission(await persistIntegrationPermissionSession());
}

/** Persist only the supplied Everyone decisions through the actual root policy writer. */
function writePublicPackingDecisions(id: string, cells: readonly PermissionCell[]): Promise<void> {
    const resource = {resourceType: 'packing', resourceId: id} as const;
    return adminService.withLockedPermissionWrite(resource, [], manager =>
        writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'everyone'}, cells));
}

/** Bind the actual Access review and Save to the same actor and sparse policy draft. */
async function saveReviewedPolicies(resource: PermissionResourceReference, admission: ApiSessionAdmissionEvidence,
    policies: NormalizedPermissionAccessSaveContract['policies']): Promise<void> {
    const draft = {policies, groups: []};
    const {reviewToken, prospectiveGroupIds} = await reviewPreparedEntityAccessMaintenance(resource, admission, draft);
    await savePreparedEntityAccessMaintenance(resource, admission, draft, {reviewToken, prospectiveGroupIds});
}

/** Check the same narrow response the mounted writer prepares before commit. */
function checkDescriptionReceipt(result: EntityDescriptionBaselineContract): void {
    expect(contractValidator('EntityDescriptionBaseline')(result)).toBe(true);
}

/**
 * Create real list and item rows with the existing lower persistence owner.
 * An optional private Event supplies the actual relationship. Cases install their own current authority.
 */
async function fixture(linked = false, itemCount = 2) {
    const eventId = linked ? await createIntegrationEvent(owner.id, 'Private public-action parent') : null;
    const input = [
        {title: 'Private first title', description: 'Original first description', maxAssignees: 2, requiredByAll: false, pos: 0},
        {title: 'Private second title', description: null, maxAssignees: 1, requiredByAll: true, pos: 1},
    ].slice(0, itemCount);
    const id = await packingService.createPackingListTx(owner.id, 'Private Packing title', 'Original root description', input, eventId);
    const items = await packingService.getPackingSnapshotItems(AppDataSource.manager, id);
    return {id, items, eventId};
}

/**
 * Decode the existing field-comparison token envelope and return only its compared field names.
 * The token comes from a production baseline; this observation protects hidden-field leakage without
 * asserting the hashing algorithm or treating decoded evidence as permission. Invalid fixture tokens
 * retain their native decoding failure rather than receiving an invented fallback.
 */
function tokenFields(token: string): string[] {
    const decoded = JSON.parse(Buffer.from(token.slice(6, -1), 'base64url').toString('utf8'));
    return Object.keys(decoded.fields);
}

/**
 * Initialize the guarded integration schema and persist distinct owner and target account/Profile actors.
 * No Packing root, administrator mask or baseline is shared between cases; the real creator supplies those.
 * The tracked setup wrapper retains completion and native failures under the existing hook budget.
 */
async function prepareNativeIntegrationFixture(): Promise<void> {
    await initializeIntegrationDatabase();
    owner = await persistIntegrationProfile({name: 'Public Packing owner'});
    target = await persistIntegrationProfile({name: 'Public Packing target'});
}
beforeAll(

    /**
     * Invoke the named guarded schema/account preparation through the tracked integration fixture owner.
     * Await its real promise under the existing setup budget so later cases cannot race schema initialization.
     * This hook creates actor records only and does not initialize public comparison state.
     */
    async () => { await withIntegrationDatabaseFixture(prepareNativeIntegrationFixture)(); }, 120_000);
beforeEach(drainIntegrationDatabaseFixtures);
afterEach(drainIntegrationDatabaseFixtures);
afterAll(

    /**
     * Drain registered public Packing operations before closing the file's integration datasource.
     * Original outcomes remain with their cases while outstanding SQL settles, including failure cleanup.
     * This hook neither resets another fixture's schema nor cancels work to meet a test deadline.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();
        await closeIntegrationDatabase();
    });

/**
 * Exercise current Packing actions with actual stored anonymous, stateless and identified actors.
 * Cases persist explicit normalized policy decisions and check each operation's current admission and comparison.
 */
describe('native-granted public Packing actions through versioned operations', () => {

    /**
     * Create a default list and a real assignment before trying each editing/administration operation anonymously.
     * Every method must reject without a grant, including its minimal baseline, rather than relying on page visibility.
     * Reload the item and assignment to show rejected public commands did not mutate those actual rows.
     */
    it.each(['stored'] as const)('denies editing and administration with normal defaults for %s public requests', withIntegrationDatabaseFixture(async kind => {
        const {id, items} = await fixture(false, 1);
        const current = await publicAdmission(kind);
        await insertListAssignment('packing', items[0].id, target.id);
        const assignment = await AppDataSource.getRepository(PackingAssignment).findOneByOrFail({item: {id: items[0].id}});

        // Ordinary public defaults admit no editing baseline or method; inspect both reads and attempted writes.
        await expect(readPermissionListItemEditBaseline('packing', id, items[0].id, current)).rejects.toMatchObject({status: 403});
        await expect(patchPermissionListItem('packing', id, items[0].id, {title: 'Denied'}, undefined, current))
            .rejects.toMatchObject({status: 403});
        await expect(readPermissionListOrderBaseline('packing', id, current)).rejects.toMatchObject({status: 403});
        await expect(reorderPermissionListItems('packing', id, {itemIds: items.map(item => item.id)}, undefined, current))
            .rejects.toMatchObject({status: 403});
        await expect(deletePermissionListItem('packing', id, items[0].id, current)).rejects.toMatchObject({status: 403});
        await expect(deletePermissionListAssignment('packing', id, String(assignment.id), current)).rejects.toMatchObject({status: 403});
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const guest = {kind: 'audience', audience: 'guest'} as const;
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const guestBaseline = await readPreparedPermissionPolicy(resource, ownerAdmission, guest);
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        await expect(readPreparedPermissionPolicy(resource, current, guest)).rejects.toMatchObject({status: 403});
        await expect(saveReviewedPolicies(resource, current, [{target: guest, editToken: guestBaseline.editToken, changes: [read]}]))
            .rejects.toMatchObject({status: 401});
        expect(await readPreparedPermissionPolicy(resource, ownerAdmission, guest)).toEqual(guestBaseline);
        const personal = {kind: 'personal', profileId: target.id} as const;
        const personalBaseline = await readPreparedPermissionPolicy(resource, ownerAdmission, personal);
        await expect(readPreparedPermissionPolicy(resource, current, personal)).rejects.toMatchObject({status: 403});
        await expect(saveReviewedPolicies(resource, current, [{profileId: personal.profileId, entry: 'add',
            editToken: personalBaseline.editToken, changes: [read]}])).rejects.toMatchObject({status: 401});
        expect(await readPreparedPermissionPolicy(resource, ownerAdmission, personal)).toEqual(personalBaseline);
        const anonymous = captureApiSessionAdmission(createApiRequest());
        await expect(searchPreparedPermissionProfiles({resourceType: 'packing', resourceId: id}, anonymous,
            {kind: 'personalAdd'}, 'Public Packing')).rejects.toMatchObject({status: 403});
        await expect(readPermissionHeaderBaseline('packing', id, current)).rejects.toMatchObject({status: 403});
        await expect(savePermissionHeader('packing', id, undefined, undefined, current)).rejects.toMatchObject({status: 403});
        await expect(readPermissionListDescription('packing', id, current)).rejects.toMatchObject({status: 403});
        await expect(savePermissionListDescription('packing', id, {description: 'Denied'}, undefined, current,
            checkDescriptionReceipt)).rejects.toMatchObject({status: 403});

        // Rejected methods must leave the independently reloaded item and assignment intact.
        expect(await packingService.getPackingItemById(items[0].id)).toMatchObject({title: 'Private first title'});
        expect(await packingService.getPackingAssignmentById(assignment.id)).not.toBeNull();
    }));

    /**
     * Admit public list and image Read while preserving the separate Profile prerequisites of personal commands.
     * A public action grant cannot create a Profile or make the caller a controlled owner.
     */
    it.each(['stored'] as const)('requires a Profile for personal Packing commands despite public grants for %s requests', withIntegrationDatabaseFixture(async kind => {
        const {id, items} = await fixture(false, 1);
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const admission = await publicAdmission(kind);
        const stateless = await publicAdmission('stateless');
        const session = ordinaryPermissionSession(admission.identity, admission);
        const path = 'artifacts/p3/packing-private-header.png';
        await updateRootHeader('packing', id, path);
        await expect(readPermissionListActionView('packing', id, admission)).rejects.toMatchObject({status: 403});
        await expect(readPermissionListActionView('packing', id, stateless)).rejects.toMatchObject({status: 403});
        await expect(readPermissionHeaderPath({resource, session})).rejects.toMatchObject({status: 403});
        await writePublicPackingDecisions(id, [publicRead,
            {capability: 'items.add', responsibility: 'use', value: 'allow'},
            {capability: 'self.contribute', responsibility: 'use', value: 'allow'},
        ]);

        for (const current of [admission, stateless]) {
            const view = await readPermissionListActionView('packing', id, current);
            expect(view).toMatchObject({id, capabilities: {addItem: false, selfAssign: false}});
            expect(view).not.toHaveProperty('description');
            expect(() => createPermissionListItem('packing', id,
                {title: 'Denied Quick Add', description: null, maxAssignees: 1, requiredByAll: false}, current))
                .toThrowError(expect.objectContaining({status: 401}));
            expect(() => setPermissionListSelfAssignment('packing', id, items[0].id, true, current))
                .toThrowError(expect.objectContaining({status: 401}));
        }
        expect(() => reviewPreparedPermissionAssociation(resource, admission,
            {eventId: null, expectedEventId: null})).toThrowError(expect.objectContaining({status: 401}));
        expect(() => requirePackingCreation(admission.identity)).toThrowError(expect.objectContaining({status: 401}));
        await expect(deletePreparedList(id, admission, deletePacking)).rejects.toMatchObject({status: 403});
        await expect(archivePermissionEntity({type: 'packing', id}, admission)).rejects.toMatchObject({status: 403});

        expect(await readPermissionHeaderPath({resource, session})).toBe(path);
        await expect(readPermissionListSettings('packing', id, admission)).rejects.toMatchObject({status: 403});
        await expect(readPermissionListMetadata('packing', id, admission)).rejects.toMatchObject({status: 403});
        await expect(savePermissionListMetadata('packing', id, {title: 'Denied properties'}, undefined, admission))
            .rejects.toMatchObject({status: 403});
        expect(await getListSnapshotRoot('packing', id)).toMatchObject({title: 'Private Packing title', archivedAt: null, headerImg: path});
        expect(await packingService.getPackingSnapshotItems(AppDataSource.manager, id)).toHaveLength(1);
        expect(await AppDataSource.getRepository(PackingAssignment).countBy({item: {id: items[0].id}})).toBe(0);
        await updateRootHeader('packing', id, null);
    }));

    /**
     * Grant item description editing and qualify ordinary Read independently before checking the minimal baseline.
     * Reject borrowed stored/personal evidence, another root and an ungranted title before saving a valid edit.
     * Revoke that description grant and require both old-token Save and fresh baseline admission to fail,
     * keeping parent/private values absent throughout the public projection.
     */
    it('allows only independently granted item fields and binds baselines to the actual public context', withIntegrationDatabaseFixture(async () => {
        const {id, items, eventId} = await fixture(true);
        const foreign = await fixture();
        const actor = await publicAdmission('stored');
        const other = await publicAdmission('stored');
        const stateless = await publicAdmission('stateless');
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        await writePublicPackingDecisions(id, [publicItemDescription]);
        await expect(readPermissionListItemEditBaseline('packing', id, items[0].id, actor)).rejects.toMatchObject({status: 403});
        await writePublicPackingDecisions(id, [publicRead]);
        await writePublicPackingDecisions(foreign.id, [publicRead]);

        // Compare only the independently granted child description; validate its generated shape and token field scope.
        const baseline = await readPermissionListItemEditBaseline('packing', id, items[0].id, actor);
        expect(baseline).toEqual({id: items[0].id, values: {description: 'Original first description'},
            editableFields: ['description'], editToken: expect.any(String)});
        expect(tokenFields(baseline.editToken)).toEqual(['description']);
        expect(contractValidator('PackingItemEditBaseline')(baseline)).toBe(true);
        expect(JSON.stringify(baseline)).not.toContain(eventId!);
        await expect(patchPermissionListItem('packing', id, items[0].id, {description: 'Borrowed token'}, baseline.editToken, other))
            .rejects.toMatchObject({status: 412});
        const ownerToken = (await readPermissionListItemEditBaseline('packing', id, items[0].id, ownerAdmission)).editToken;
        await expect(patchPermissionListItem('packing', id, items[0].id, {description: 'Borrowed profile token'}, ownerToken, actor))
            .rejects.toMatchObject({status: 412});
        await expect(patchPermissionListItem('packing', id, items[0].id, {title: 'Private field'}, baseline.editToken, actor))
            .rejects.toMatchObject({status: 403});
        await expect(patchPermissionListItem('packing', foreign.id, items[0].id, {description: 'Wrong root'}, baseline.editToken, actor))
            .rejects.toMatchObject({status: 404});
        await expect(patchPermissionListItem('packing', id, items[0].id, {description: 'Different public scope'}, baseline.editToken, stateless))
            .rejects.toMatchObject({status: 412});
        await patchPermissionListItem('packing', id, items[0].id, {description: 'Publicly reviewed'}, baseline.editToken, actor);
        expect(await packingService.getPackingItemById(items[0].id)).toMatchObject({title: 'Private first title', description: 'Publicly reviewed', maxAssignees: 2});

        // Grant removal is a current authorization refusal for both Save and baseline read, regardless of old evidence.
        const latest = await readPermissionListItemEditBaseline('packing', id, items[0].id, actor);
        await writePublicPackingDecisions(id, [{...publicItemDescription, value: 'inherit'}]);
        await expect(patchPermissionListItem('packing', id, items[0].id, {description: 'Revoked'}, latest.editToken, actor))
            .rejects.toMatchObject({status: 403});
        await expect(readPermissionListItemEditBaseline('packing', id, items[0].id, actor)).rejects.toMatchObject({status: 403});
    }));

    /**
     * Compare independent stateless requests on one granted description without a visitor identity.
     * Stored/personal evidence, another item/root and an ungranted field must not substitute for that baseline.
     * Changing projected grants invalidates old evidence; fresh public evidence permits the exact current edit,
     * and later revocation rejects Save instead of treating the token itself as authority.
     */
    it('reviews stateless public fields without a principal and never treats its token as permission', withIntegrationDatabaseFixture(async () => {
        const {id, items} = await fixture(true);
        const foreign = await fixture();
        const actor = await publicAdmission('stateless');
        const anotherStateless = await publicAdmission('stateless');
        await writePublicPackingDecisions(id, [publicRead, publicItemDescription]);
        await writePublicPackingDecisions(foreign.id, [publicRead]);

        // Separate stateless requests share the same field scope without creating an actor identity.
        const baseline = await readPermissionListItemEditBaseline('packing', id, items[0].id, anotherStateless);
        expect(baseline).toMatchObject({values: {description: 'Original first description'}, editableFields: ['description']});
        expect((await readPermissionListItemEditBaseline('packing', id, items[0].id, actor)).editToken).toBe(baseline.editToken);
        expect(contractValidator('PackingItemEditBaseline')(baseline)).toBe(true);
        expect(tokenFields(baseline.editToken)).toEqual(['description']);

        // Stored/profile comparisons cannot substitute for this public baseline;
        // another resource or an ungranted field still fails its own current check.
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const stored = await readPermissionListItemEditBaseline('packing', id, items[0].id, await publicAdmission('stored'));
        const personal = await readPermissionListItemEditBaseline('packing', id, items[0].id, ownerAdmission);
        await expect(patchPermissionListItem('packing', id, items[0].id, {description: 'Stored scope'}, stored.editToken, actor))
            .rejects.toMatchObject({status: 412});
        await expect(patchPermissionListItem('packing', id, items[0].id, {description: 'Profile scope'}, personal.editToken, actor))
            .rejects.toMatchObject({status: 412});
        await expect(patchPermissionListItem('packing', id, items[1].id, {description: 'Other item'}, baseline.editToken, actor))
            .rejects.toMatchObject({status: 412});
        await expect(patchPermissionListItem('packing', foreign.id, items[0].id, {description: 'Other root'}, baseline.editToken, actor))
            .rejects.toMatchObject({status: 404});
        await expect(patchPermissionListItem('packing', id, items[0].id, {title: 'Ungrantable field'}, baseline.editToken, actor))
            .rejects.toMatchObject({status: 403});

        // Changing the available public fields retires that projection's token.
        // A fresh matching token permits only the current grant, without a profile.
        await writePublicPackingDecisions(id, [{capability: 'items.title.edit', responsibility: 'use', value: 'allow'}]);
        await expect(patchPermissionListItem('packing', id, items[0].id, {description: 'Old projection'}, baseline.editToken, actor))
            .rejects.toMatchObject({status: 412});
        const latest = await readPermissionListItemEditBaseline('packing', id, items[0].id, actor);
        expect(latest.editableFields).toEqual(['title', 'description']);
        await patchPermissionListItem('packing', id, items[0].id, {description: 'Stateless public edit'}, latest.editToken, anotherStateless);
        expect(await packingService.getPackingItemById(items[0].id)).toMatchObject({title: 'Private first title', description: 'Stateless public edit'});
        const reviewed = await readPermissionListItemEditBaseline('packing', id, items[0].id, actor);
        await writePublicPackingDecisions(id, [{...publicItemDescription, value: 'inherit'}]);
        await expect(patchPermissionListItem('packing', id, items[0].id, {description: 'Revoked'}, reviewed.editToken, actor))
            .rejects.toMatchObject({status: 403});
        expect((await readPermissionListItemEditBaseline('packing', id, items[0].id, actor)).editableFields).toEqual(['title']);
    }));

    /**
     * Persist two assignments, then reduce capacity/enable Everyone through a public item-edit baseline.
     * Existing assignments remain intact. A separately authorized order baseline permits reordering only in
     * its stored public context and becomes stale afterward; grant removal then rejects a new order read.
     */
    it('retains item counts without a personal profile and independently reviews the public order', withIntegrationDatabaseFixture(async () => {
        const {id, items} = await fixture(true);
        const orderGrant = {capability: 'packing.items.order', responsibility: 'use', value: 'allow'} as const;
        await writePublicPackingDecisions(id, [publicRead, orderGrant,
            {capability: 'items.title.edit', responsibility: 'use', value: 'allow'},
            {capability: 'packing.items.capacity', responsibility: 'use', value: 'allow'},
            {capability: 'packing.requiredByAll.edit', responsibility: 'use', value: 'allow'},
        ]);
        const admission = await publicAdmission('stored');
        const other = await publicAdmission('stored');
        await insertListAssignment('packing', items[0].id, owner.id);
        await insertListAssignment('packing', items[0].id, target.id);
        const baseline = await readPermissionListItemEditBaseline('packing', id, items[0].id, admission);
        const order = await readPermissionListOrderBaseline('packing', id, admission);
        expect(order).toEqual({items: items.map(item => ({id: item.id, position: item.pos})), orderToken: expect.any(String)});
        expect(contractValidator('ListOrderBaseline')(order)).toBe(true);
        await patchPermissionListItem('packing', id, items[0].id, {title: 'Reviewed title', maxAssignees: 1, requiredByAll: true},
            baseline.editToken, admission);
        expect(await AppDataSource.getRepository(PackingAssignment).countBy({item: {id: items[0].id}})).toBe(2);
        const saved = await packingService.getPackingItemById(items[0].id);
        expect(saved).toMatchObject({title: 'Reviewed title', maxAssignees: 1});
        expect(Boolean(saved?.requiredByAll)).toBe(true);

        // Order has its own reviewed collection and context; a token cannot move to another stored anonymous actor.
        const reversed = order.items.map(item => item.id).reverse();
        await expect(reorderPermissionListItems('packing', id, {itemIds: reversed}, order.orderToken, other))
            .rejects.toMatchObject({status: 412});
        await reorderPermissionListItems('packing', id, {itemIds: reversed}, order.orderToken, admission);
        expect((await packingService.getPackingSnapshotItems(AppDataSource.manager, id)).map(item => item.id)).toEqual(reversed);
        await expect(reorderPermissionListItems('packing', id, {itemIds: reversed}, order.orderToken, admission))
            .rejects.toMatchObject({status: 412});
        await writePublicPackingDecisions(id, [{...orderGrant, value: 'inherit'}]);
        await expect(readPermissionListOrderBaseline('packing', id, admission)).rejects.toMatchObject({status: 403});
        await expect(reorderPermissionListItems('packing', id, {itemIds: reversed}, order.orderToken, admission))
            .rejects.toMatchObject({status: 403});
    }));

    /**
     * Persist a target assignment and grant public assignment management without item deletion.
     * Reject a foreign-root handle and the ungranted item delete, then remove the real assignment.
     * After independently granting item deletion, delete the item and verify its assignment cascade in ORM rows.
     */
    it('removes only a method-authorized assignment or item within the requested root', withIntegrationDatabaseFixture(async () => {
        const {id, items} = await fixture();
        const foreign = await fixture();
        const actor = await publicAdmission('stored');
        await insertListAssignment('packing', items[0].id, target.id);
        const assignment = await AppDataSource.getRepository(PackingAssignment).findOneByOrFail({item: {id: items[0].id}});

        // Foreign handles stay concealed even after current authority on the other root.
        const coordinate = {capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'} as const;
        await writePublicPackingDecisions(id, [publicRead, coordinate]);
        await expect(deletePermissionListAssignment('packing', foreign.id, String(assignment.id), actor)).rejects.toMatchObject({status: 403});
        await writePublicPackingDecisions(foreign.id, [publicRead, coordinate]);
        await expect(deletePermissionListAssignment('packing', foreign.id, String(assignment.id), actor)).rejects.toMatchObject({status: 403});
        expect(await packingService.getPackingAssignmentById(assignment.id)).not.toBeNull();
        await expect(deletePermissionListItem('packing', id, items[0].id, actor)).rejects.toMatchObject({status: 403});
        await deletePermissionListAssignment('packing', id, String(assignment.id), actor);
        expect(await packingService.getPackingAssignmentById(assignment.id)).toBeNull();

        // Grant item deletion separately and reload the real assignment cascade rather than assuming removal from status.
        await writePublicPackingDecisions(id, [{...coordinate, value: 'inherit'},
            {capability: 'items.remove', responsibility: 'use', value: 'allow'}]);
        await insertListAssignment('packing', items[0].id, target.id);
        await deletePermissionListItem('packing', id, items[0].id, actor);
        expect(await packingService.getPackingItemById(items[0].id)).toBeNull();
        expect(await AppDataSource.getRepository(PackingAssignment).countBy({item: {id: items[0].id}})).toBe(0);
    }));

    /**
     * Compare separate audience targets under a qualified Profile and keep public ordinary Read separate from Access.
     * Check actor-bound evidence, independent sparse edits, stale same-target evidence and exact Share revocation.
     */
    it('compares independent defaults in both actual public contexts', withIntegrationDatabaseFixture(async () => {
        const {id} = await fixture(false, 0);
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const everyone = {kind: 'audience', audience: 'everyone'} as const;
        const guest = {kind: 'audience', audience: 'guest'} as const;
        const participant = {kind: 'audience', audience: 'participant'} as const;
        const editor = {kind: 'personal', profileId: target.id} as const;
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        const order = {capability: 'packing.items.order', responsibility: 'use', value: 'allow'} as const;
        const shares = [{...read, responsibility: 'share'}, {...order, responsibility: 'share'}] as const;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(target));
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        await adminService.withLockedPermissionWrite(resource, [target.id], async manager => {
            await writePermissionDecisions(manager, resource, everyone, [read]);
            await writePermissionDecisions(manager, resource, editor, [read, order, ...shares]);
        });
        for (const kind of ['stored', 'stateless'] as const) {
            await expect(readPreparedPermissionPolicy(resource, await publicAdmission(kind), guest)).rejects.toMatchObject({status: 403});
        }

        const guestBefore = await readPreparedPermissionPolicy(resource, admission, guest);
        const participantBefore = await readPreparedPermissionPolicy(resource, admission, participant);
        const everyoneBefore = await readPreparedPermissionPolicy(resource, ownerAdmission, everyone);
        expect(guestBefore).toEqual({target: guest, exists: false, cells: [], editToken: expect.any(String)});
        expect(participantBefore).toEqual({target: participant, exists: false, cells: [], editToken: expect.any(String)});
        const guestEdit = {target: guest, editToken: guestBefore.editToken, changes: [order]};
        await expect(saveReviewedPolicies(resource, ownerAdmission, [guestEdit])).rejects.toMatchObject({status: 412});
        await saveReviewedPolicies(resource, admission, [guestEdit]);
        await saveReviewedPolicies(resource, admission, [{target: participant, editToken: participantBefore.editToken, changes: [read]}]);
        await expect(saveReviewedPolicies(resource, admission, [{...guestEdit, changes: [{...order, value: 'inherit'}]}]))
            .rejects.toMatchObject({status: 412});
        const guestSaved = await readPreparedPermissionPolicy(resource, admission, guest);
        const participantSaved = await readPreparedPermissionPolicy(resource, admission, participant);
        expect(guestSaved.cells).toEqual([order]);
        expect(participantSaved.cells).toEqual([read]);
        expect(await readPreparedPermissionPolicy(resource, ownerAdmission, everyone)).toEqual(everyoneBefore);

        await adminService.withLockedPermissionWrite(resource, [target.id], manager => writePermissionDecisions(
            manager, resource, editor, shares.map(cell => ({...cell, value: 'inherit'}))));
        await expect(readPreparedPermissionPolicy(resource, admission, participant)).rejects.toMatchObject({status: 403});
        await expect(saveReviewedPolicies(resource, admission, [{target: participant, editToken: participantSaved.editToken,
            changes: [{...read, value: 'inherit'}]}])).rejects.toMatchObject({status: 403});
        expect((await readPreparedPermissionPolicy(resource, ownerAdmission, editor)).cells).toEqual([read, order]);
        expect((await readPreparedPermissionPolicy(resource, ownerAdmission, participant)).cells).toEqual([read]);
    }));

    /**
     * Read one selected Personal policy without disclosing a roster, distinguishing absence from an empty entry.
     * Check missing candidates, actor-bound evidence, stale comparisons, explicit removal and a fresh grant.
     * A saved acknowledgement must lose write authority when the delegate loses Share.
     */
    it('reviews one administrator without roster disclosure and preserves zero, add, remove and regrant semantics', withIntegrationDatabaseFixture(async () => {
        const {id} = await fixture(false, 0);
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const personal = {kind: 'personal', profileId: target.id} as const;
        const missing = {kind: 'personal', profileId: randomUUID()} as const;
        const delegate = await persistIntegrationProfile({name: 'Packing Personal delegate'});
        const delegatePolicy = {kind: 'personal', profileId: delegate.id} as const;
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        const description = {capability: 'resource.description.edit', responsibility: 'use', value: 'allow'} as const;
        const title = {capability: 'resource.title.edit', responsibility: 'use', value: 'allow'} as const;
        const shares = [{...read, responsibility: 'share'}, {...title, responsibility: 'share'}] as const;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const delegateAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(delegate));
        await adminService.withLockedPermissionWrite(resource, [delegate.id], manager =>
            writePermissionDecisions(manager, resource, delegatePolicy, [read, title, ...shares]));

        const absent = await readPreparedPermissionPolicy(resource, admission, personal);
        const missingBaseline = await readPreparedPermissionPolicy(resource, admission, missing);
        expect(absent).toEqual({target: personal, exists: false, cells: [], editToken: expect.any(String)});
        await expect(saveReviewedPolicies(resource, admission, [{profileId: missing.profileId, entry: 'add',
            editToken: missingBaseline.editToken, changes: []}])).rejects.toMatchObject({status: 404, code: 'NOT_FOUND'});
        expect(await readPreparedPermissionPolicy(resource, admission, missing)).toEqual(missingBaseline);
        const add = {profileId: target.id, entry: 'add' as const, editToken: absent.editToken, changes: []};
        await expect(saveReviewedPolicies(resource, delegateAdmission, [add])).rejects.toMatchObject({status: 412});
        await saveReviewedPolicies(resource, admission, [add]);
        const empty = await readPreparedPermissionPolicy(resource, admission, personal);
        expect(empty).toMatchObject({target: personal, exists: true, cells: []});
        expect(empty.editToken).not.toBe(absent.editToken);
        await expect(saveReviewedPolicies(resource, admission, [add])).rejects.toMatchObject({status: 412});

        await saveReviewedPolicies(resource, admission, [{target: personal, editToken: empty.editToken, changes: [description]}]);
        await expect(saveReviewedPolicies(resource, admission, [{target: personal, editToken: empty.editToken, changes: [title]}]))
            .rejects.toMatchObject({status: 412});
        const remove = {profileId: target.id, entry: 'remove', editToken: empty.editToken} as const;
        await expect(saveReviewedPolicies(resource, admission, [{...remove, changes: []}])).rejects.toMatchObject({status: 412});
        const edited = await readPreparedPermissionPolicy(resource, admission, personal);
        expect(edited.cells).toEqual([description]);
        await saveReviewedPolicies(resource, admission, [{...remove, editToken: edited.editToken, changes: []}]);
        expect(await readPreparedPermissionPolicy(resource, admission, personal)).toEqual(absent);
        await expect(saveReviewedPolicies(resource, admission, [{...remove, editToken: absent.editToken, changes: []}]))
            .rejects.toMatchObject({status: 404});
        await saveReviewedPolicies(resource, admission, [{...add, changes: [title]}]);
        const granted = await readPreparedPermissionPolicy(resource, admission, personal);
        expect(granted.cells).toEqual([title]);

        const delegated = await readPreparedPermissionPolicy(resource, delegateAdmission, personal);
        const draft: NormalizedPermissionAccessSaveContract = {policies: [{...remove, editToken: delegated.editToken, changes: []}], groups: []};
        const {reviewToken, prospectiveGroupIds} = await reviewPreparedEntityAccessMaintenance(resource, delegateAdmission, draft);
        await adminService.withLockedPermissionWrite(resource, [delegate.id], manager => writePermissionDecisions(
            manager, resource, delegatePolicy, shares.map(cell => ({...cell, value: 'inherit'}))));
        await expect(readPreparedPermissionPolicy(resource, delegateAdmission, personal)).rejects.toMatchObject({status: 403});
        await expect(savePreparedEntityAccessMaintenance(resource, delegateAdmission, draft, {reviewToken, prospectiveGroupIds}))
            .rejects.toMatchObject({status: 403});
        expect(await readPreparedPermissionPolicy(resource, admission, personal)).toEqual(granted);
    }));

    /**
     * Persist an old private header path while projecting only its comparison evidence to the public writer.
     * Intercept unlink alone, reject borrowed evidence without unlinking, then replace/remove through the real operation.
     * Assert committed image references and cleanup of the replaced files; empty removal is unchanged, and
     * revocation rejects a later command. Always restore the external-side-effect spy.
     */
    it('supplies only header hashes to public writers and retains committed replacement cleanup', withIntegrationDatabaseFixture(async () => {
        const {id} = await fixture(false, 0);
        const admission = await publicAdmission('stored');
        const other = await publicAdmission('stored');
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const everyone = {kind: 'audience', audience: 'everyone'} as const;
        const headerEdit = {capability: 'resource.header.edit', responsibility: 'use', value: 'allow'} as const;
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        await adminService.withLockedPermissionWrite(resource, [], manager =>
            writePermissionDecisions(manager, resource, everyone, [read, headerEdit]));
        const oldPath = 'uploads/private-public-action-header.png';
        const newPath = 'uploads/reviewed-public-action-header.png';
        await updateRootHeader('packing', id, oldPath);
        const baseline = await readPermissionHeaderBaseline('packing', id, admission);
        expect(baseline).toEqual({editToken: expect.any(String)});
        expect(tokenFields(baseline.editToken)).toEqual(['header']);
        expect(JSON.stringify(baseline)).not.toContain(oldPath);
        expect(contractValidator('EntityHeaderBaseline')(baseline)).toBe(true);

        // Filesystem unlink is the external side effect; authorization, locking,
        // comparison and persisted replacement all use the production operation.
        const unlink = vi.spyOn(fs.promises, 'unlink').mockResolvedValue(undefined);
        try {
            await expect(savePermissionHeader('packing', id, undefined, baseline.editToken, other)).rejects.toMatchObject({status: 412});
            expect(unlink).not.toHaveBeenCalled();
            await savePermissionHeader('packing', id, {path: newPath, mimetype: 'image/png'} as Express.Multer.File, baseline.editToken, admission);
            expect(await getListSnapshotRoot('packing', id)).toMatchObject({headerImg: newPath});
            expect(unlink).toHaveBeenCalledWith(oldPath);
            const latest = await readPermissionHeaderBaseline('packing', id, admission);
            await savePermissionHeader('packing', id, undefined, latest.editToken, admission);
            expect(await getListSnapshotRoot('packing', id)).toMatchObject({headerImg: null});
            expect(unlink).toHaveBeenCalledWith(newPath);
            const empty = await readPermissionHeaderBaseline('packing', id, admission);
            await expect(savePermissionHeader('packing', id, undefined, empty.editToken, admission)).resolves.toEqual({changed: false});
            await adminService.withLockedPermissionWrite(resource, [], manager =>
                writePermissionDecisions(manager, resource, everyone, [{...headerEdit, value: 'inherit'}]));
            await expect(readPermissionHeaderBaseline('packing', id, admission)).rejects.toMatchObject({status: 403});
            await expect(savePermissionHeader('packing', id, undefined, empty.editToken, admission)).rejects.toMatchObject({status: 403});
        } finally {
            unlink.mockRestore();
        }
    }));

    /**
     * For both stored and stateless contexts, grant description editing with its required Reads and validate the minimal baseline.
     * Reject borrowed and stale evidence, save a reviewed description and normalize an empty string to null.
     * Reload the unchanged title/parent/lifecycle fields and reject a read after replacing the description grant.
     */
    it('retains native description and private-field isolation in both public contexts', withIntegrationDatabaseFixture(async () => {
        const {id, eventId} = await fixture(true, 0);
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const everyone = {kind: 'audience', audience: 'everyone'} as const;
        const other = await publicAdmission('stored');
        for (const kind of ['stored', 'stateless'] as const) {
            await packingService.updatePackingListDescription(id, 'Original root description');
            const actor = await publicAdmission(kind);
            await adminService.withLockedPermissionWrite(resource, [], manager =>
                writePermissionDecisions(manager, resource, everyone, [
                    {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                    {capability: 'description.read', responsibility: 'use', value: 'allow'},
                    {capability: 'resource.description.edit', responsibility: 'use', value: 'allow'},
                    {capability: 'resource.title.edit', responsibility: 'use', value: 'inherit'},
                ]));
            const baseline = await readPermissionListDescription('packing', id, actor);
            expect(baseline).toEqual({description: 'Original root description', editToken: expect.any(String)});
            expect(tokenFields(baseline.editToken)).toEqual(['description']);
            expect(contractValidator('EntityDescriptionBaseline')(baseline)).toBe(true);
            await expect(savePermissionListDescription('packing', id, {description: 'Borrowed'}, baseline.editToken, other,
                checkDescriptionReceipt)).rejects.toMatchObject({status: 412});
            const updated = await savePermissionListDescription('packing', id, {description: 'Reviewed public description'},
                baseline.editToken, actor, checkDescriptionReceipt);
            expect(updated.description).toBe('Reviewed public description');
            await expect(savePermissionListDescription('packing', id, {description: 'Stale'}, baseline.editToken, actor,
                checkDescriptionReceipt)).rejects.toMatchObject({status: 412});
            const normalized = normalizeListMetadataPatch({description: ''}) as PackingPublicActionsNormalizedDescription;
            await savePermissionListDescription('packing', id, normalized, updated.editToken, actor, checkDescriptionReceipt);
            expect(await getListSnapshotRoot('packing', id)).toMatchObject({title: 'Private Packing title', description: null, eventId, archivedAt: null});
            await adminService.withLockedPermissionWrite(resource, [], manager =>
                writePermissionDecisions(manager, resource, everyone, [
                    {capability: 'resource.description.edit', responsibility: 'use', value: 'inherit'},
                    {capability: 'resource.title.edit', responsibility: 'use', value: 'allow'},
                ]));
            await expect(readPermissionListDescription('packing', id, actor)).rejects.toMatchObject({status: 403});
        }
    }));

    /**
     * Keep Personal candidate discovery tied to a controlled Profile even with public Read and Share.
     * A qualified account Session can find the matching account, with no contact fields or matching Guest.
     * Remove only the matching Share grant and reject a fresh search from that same Session.
     */
    it('keeps scoped administrator discovery grant-bounded and account-only', withIntegrationDatabaseFixture(async () => {
        const {id} = await fixture(false, 0);
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const editor = await persistIntegrationProfile({name: 'Scoped search editor'});
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const anonymous = await publicAdmission('stored');
        const guest = await userService.createGuest('Public Packing guest must remain undiscoverable');
        const personal = {kind: 'personal', profileId: editor.id} as const;
        const purpose = {kind: 'personalAdd'} as const;
        const shareRead = {capability: 'resource.read', responsibility: 'share'} as const;
        await writePublicPackingDecisions(id, [publicRead, {...shareRead, value: 'allow'}]);
        await expect(searchPreparedPermissionProfiles(resource, anonymous, purpose, 'Public Packing')).rejects.toMatchObject({status: 403});
        await writePublicPackingDecisions(id, [{...shareRead, value: 'inherit'}]);
        await adminService.withLockedPermissionWrite(resource, [editor.id], manager =>
            writePermissionDecisions(manager, resource, personal, [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {...shareRead, value: 'allow'},
            ]));

        // Account-only discovery includes the matching account and excludes the separate matching Guest and contact fields.
        const options = await searchPreparedPermissionProfiles(resource, admission, purpose, 'Public Packing');
        expect(options).toContainEqual({profileId: target.id, name: target.name, username: target.user!.username, isGuest: false});
        expect(options.some(option => option.profileId === guest.profile.id)).toBe(false);
        for (const option of options) expect(Object.keys(option).sort()).toEqual(['isGuest', 'name', 'profileId', 'username']);

        await adminService.withLockedPermissionWrite(resource, [editor.id], manager =>
            writePermissionDecisions(manager, resource, personal, [{...shareRead, value: 'inherit'}]));
        await expect(searchPreparedPermissionProfiles(resource, admission, purpose, 'Public Packing')).rejects.toMatchObject({status: 403});
    }));
});
