/**
 * Exercises independently granted public Packing methods through real versioned operations and persistence.
 * Stored anonymous context IDs and stateless null context are tested separately from account/Profile actors;
 * public tokens compare only permitted fields and never substitute for a current method grant. Cases cover
 * item edits/order/deletion, audience defaults, one administrator, description, header cleanup and discovery,
 * while detail reads and personal commands stay profile-only. The guarded schema and tracked drain hooks
 * retain real ORM locks, constraints and writes. Only filesystem unlink is intercepted where explicitly
 * asserted; these direct operation scenarios do not claim HTTP/session-store or browser coverage.
 */

import type {TestPackingPublicActionsKind, PackingPublicActionsNormalizedDescription} from '../../src/types/tests/TestDomainTypes';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import type {ApiActor} from '../../src/types/server/ApiServerTypes';
import type {SessionLike} from '../../src/types/server/PermissionTypes';
import {insertListAssignment} from '../../src/backend/modules/database/services/ListService';
import { normalizeListMetadataPatch } from '../../src/backend/controller/entity/properties';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import * as packing from '../../src/backend/controller/packingController';
import {reviewPreparedPermissionAssociation, searchPreparedPermissionProfiles} from '../../src/backend/controller/entity/access';

import * as adminService from '../../src/backend/modules/database/services/EntityAdminService';
import * as packingService from '../../src/backend/modules/database/services/PackingService';
import * as userService from '../../src/backend/modules/database/services/UserService';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {DEFAULT_PERM, PERM} from '../../src/backend/modules/lib/permissions';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {createApiRequest} from '../factories/apiActionFactory';
import {createIntegrationEvent, persistIntegrationPermissionSession, persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let target: Profile;

/**
 * Project the supplied persisted account Profile and existing User relation into a personal operation actor.
 * This supplies the real owner only where a case needs setup or a contrasting private comparison scope.
 * No Session persistence, login request or cookie is created, and it does not make a public actor personal.
 */
function profileActor(profile: Profile): SessionLike { return {profile, auth: {user: profile.user!}}; }

/**
 * Build an ApiActor with a fresh stored-context identity or explicitly null stateless context, as requested.
 * The default stored branch intentionally creates a different UUID on every call so borrowed-token cases
 * exercise distinct comparison principals. Neither branch carries a Profile or creates a Session row;
 * method admission and the meaning of the supplied context remain with the production operation.
 */
function publicActor(kind: TestPackingPublicActionsKind = 'stored'): ApiActor {
    return {context: kind === 'stored' ? randomUUID() : null};
}

/**
 * Create a real owner-controlled list with native nonediting public defaults and return its saved items/parent ID.
 * When linked is true, first persist the private parent Event; itemCount selects zero, one or two explicit
 * item inputs before the actual creator runs. Later cases install only the method grants they examine.
 * Snapshot reads use the real manager, and no public authorization or expected projection is fabricated.
 */
async function fixture(linked = false, itemCount = 2) {
    const eventId = linked ? await createIntegrationEvent(owner.id, 'Private public-action parent') : null;
    const {id} = await packing.createPackingList({
        title: 'Private Packing title', description: 'Original root description', eventId,
        defaultPermissions: {public: DEFAULT_PERM.DEFAULT_ENTITY, guest: 0, authenticated: 0, participant: 0},
        items: [
            {title: 'Private first title', description: 'Original first description', maxAssignees: 2, requiredByAll: false},
            {title: 'Private second title', description: null, maxAssignees: 1, requiredByAll: true},
        ].slice(0, itemCount),
    }, undefined, profileActor(owner));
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
 * Register native-granted public Packing method scenarios in both anonymous and guest contexts.
 * Cases persist explicit legacy masks and inspect real generated metadata, order, assignment, administrator
 * and header operations without turning a public comparison token into authentication or permission.
 * The definition creates no stored public Session; guarded setup and case draining remain with surrounding hooks.
 */
describe('native-granted public Packing actions through versioned operations', () => {

    /**
     * Create a default list and a real assignment before trying each editing/administration operation anonymously.
     * Every method must reject without a grant, including its minimal baseline, rather than relying on page visibility.
     * Reload the item and assignment to show rejected public commands did not mutate those actual rows.
     */
    it.each(['stored'] as const)('denies editing and administration with normal defaults for %s public requests', withIntegrationDatabaseFixture(async kind => {
        const {id, items} = await fixture(false, 1);
        const actor = publicActor(kind);
        await insertListAssignment('packing', items[0].id, target.id);
        const assignment = await AppDataSource.getRepository(PackingAssignment).findOneByOrFail({item: {id: items[0].id}});

        // Ordinary public defaults admit no editing baseline or method; inspect both reads and attempted writes.
        await expect(packing.readPackingItemEditBaseline(id, items[0].id, actor)).rejects.toMatchObject({status: 403});
        await expect(packing.updatePackingItem(id, items[0].id, {title: 'Denied'}, undefined, actor)).rejects.toMatchObject({status: 403});
        await expect(packing.readPackingItemOrderBaseline(id, actor)).rejects.toMatchObject({status: 403});
        await expect(packing.reorderPackingItems(id, {itemIds: items.map(item => item.id)}, undefined, actor)).rejects.toMatchObject({status: 403});
        await expect(packing.deletePackingItem(id, items[0].id, actor)).rejects.toMatchObject({status: 403});
        await expect(packing.deletePackingAssignment(id, String(assignment.id), actor)).rejects.toMatchObject({status: 403});
        await expect(packing.readPackingDefaultsBaseline(id, actor)).rejects.toMatchObject({status: 403});
        await expect(packing.updatePackingDefaults(id, {guest: 0}, actor)).rejects.toMatchObject({status: 403});
        await expect(packing.readPackingAdminBaseline(id, target.id, actor)).rejects.toMatchObject({status: 403});
        await expect(packing.setPackingAdmin(id, target.id, PERM.EDIT_TITLE, actor)).rejects.toMatchObject({status: 403});
        const anonymous = captureApiSessionAdmission(createApiRequest());
        await expect(searchPreparedPermissionProfiles({resourceType: 'packing', resourceId: id}, anonymous,
            {kind: 'personalAdd'}, 'Public Packing')).rejects.toMatchObject({status: 403});
        await expect(packing.readPackingHeaderBaseline(id, actor)).rejects.toMatchObject({status: 403});
        await expect(packing.setPackingHeader(id, undefined, actor)).rejects.toMatchObject({status: 403});
        await expect(packing.readPackingDescription(id, actor)).rejects.toMatchObject({status: 403});
        await expect(packing.patchPackingDescription(id, {description: 'Denied'}, undefined, actor)).rejects.toMatchObject({status: 403});

        // Rejected methods must leave the independently reloaded item and assignment intact.
        expect(await packingService.getPackingItemById(items[0].id)).toMatchObject({title: 'Private first title'});
        expect(await packingService.getPackingAssignmentById(assignment.id)).not.toBeNull();
    }));

    /**
     * Grant the broad public administrator mask and retain an actor with no Profile.
     * Detail/settings/header reads, creation and personal/lifecycle commands must still require the feature's
     * actual personal admission. Include one explicit null-context read so a stored public context cannot
     * be confused with authentication or a stateless context bypass.
     */
    it.each(['stored'] as const)('keeps private reads and personal commands profile-only despite broad grants for %s requests', withIntegrationDatabaseFixture(async kind => {
        const {id, items} = await fixture(false, 1);
        const actor = publicActor(kind);
        await adminService.updatePerms('packing', id, {public: DEFAULT_PERM.ADMIN});

        // Even a public administrator mask supplies no Profile for private views or personal commands.
        await expect(packing.readPackingList(id, actor)).rejects.toMatchObject({status: 401});

        // Null public context has its own positive comparison/write witnesses
        // below; one actual profile-required refusal keeps transport adoption.
        await expect(packing.readPackingList(id, publicActor('stateless'))).rejects.toMatchObject({status: 401});
        await expect(packing.readPackingMetadata(id, actor)).rejects.toMatchObject({status: 401});
        await expect(packing.readPackingSettings(id, actor)).rejects.toMatchObject({status: 401});
        await expect(packing.readPackingHeaderPath(id, actor)).rejects.toMatchObject({status: 401});
        await expect(packing.patchPackingMetadata(id, {title: 'Denied properties'}, undefined, actor)).rejects.toMatchObject({status: 401});
        await expect(packing.createPackingItem(id, {title: 'Denied Quick Add', description: null, maxAssignees: 1, requiredByAll: false}, actor)).rejects.toMatchObject({status: 401});
        await expect(packing.setPackingSelfAssignment(id, items[0].id, true, actor)).rejects.toMatchObject({status: 401});

        // A public context does not qualify the current association's Profile-bound review.
        const publicRequest = createApiRequest();
        publicRequest.sessionID = randomUUID();
        publicRequest.session.frontendContext = actor.context ?? undefined;
        const admission = captureApiSessionAdmission(publicRequest);
        expect(() => reviewPreparedPermissionAssociation({resourceType: 'packing', resourceId: id}, admission,
            {eventId: null, expectedEventId: null})).toThrowError(expect.objectContaining({status: 401}));
        await expect(packing.setPackingArchived(id, true, actor)).rejects.toMatchObject({status: 401});
        await expect(packing.deletePackingList(id, actor)).rejects.toMatchObject({status: 401});
        expect(() => packing.requirePackingCreation(actor)).toThrowError(expect.objectContaining({status: 401}));
    }));

    /**
     * Grant only one child description and compare the minimal generated baseline and token field inventory.
     * Reject borrowed stored/personal evidence, another root and an ungranted title before saving a valid edit.
     * Revoke that description grant and require both old-token Save and fresh baseline admission to fail,
     * keeping parent/private values absent throughout the public projection.
     */
    it('allows only independently granted item fields and binds baselines to the actual public context', withIntegrationDatabaseFixture(async () => {
        const {id, items, eventId} = await fixture(true);
        const foreign = await fixture();
        const actor = publicActor();
        const other = publicActor();
        await adminService.updatePerms('packing', id, {public: 0});
        await adminService.updatePerms('packingItem', items[0].id, {public: PERM.EDIT_DESC});

        // Compare only the independently granted child description; validate its generated shape and token field scope.
        const baseline = await packing.readPackingItemEditBaseline(id, items[0].id, actor);
        expect(baseline).toEqual({id: items[0].id, values: {description: 'Original first description'},
            editableFields: ['description'], editToken: expect.any(String)});
        expect(tokenFields(baseline.editToken)).toEqual(['description']);
        expect(contractValidator('PackingItemEditBaseline')(baseline)).toBe(true);
        expect(JSON.stringify(baseline)).not.toContain(eventId!);
        await expect(packing.updatePackingItem(id, items[0].id, {description: 'Borrowed token'}, baseline.editToken, other)).rejects.toMatchObject({status: 412});
        await expect(packing.updatePackingItem(id, items[0].id, {description: 'Borrowed profile token'},
            (await packing.readPackingItemEditBaseline(id, items[0].id, profileActor(owner))).editToken, actor)).rejects.toMatchObject({status: 412});
        await expect(packing.updatePackingItem(id, items[0].id, {title: 'Private field'}, baseline.editToken, actor)).rejects.toMatchObject({status: 403});
        await expect(packing.updatePackingItem(foreign.id, items[0].id, {description: 'Wrong root'}, baseline.editToken, actor)).rejects.toMatchObject({status: 404});
        await expect(packing.updatePackingItem(id, items[0].id, {description: 'Different public scope'}, baseline.editToken, {})).rejects.toMatchObject({status: 412});
        await packing.updatePackingItem(id, items[0].id, {description: 'Publicly reviewed'}, baseline.editToken, actor);
        expect(await packingService.getPackingItemById(items[0].id)).toMatchObject({title: 'Private first title', description: 'Publicly reviewed', maxAssignees: 2});

        // Grant removal is a current authorization refusal for both Save and baseline read, regardless of old evidence.
        const latest = await packing.readPackingItemEditBaseline(id, items[0].id, actor);
        await adminService.updatePerms('packingItem', items[0].id, {public: 0});
        await expect(packing.updatePackingItem(id, items[0].id, {description: 'Revoked'}, latest.editToken, actor)).rejects.toMatchObject({status: 403});
        await expect(packing.readPackingItemEditBaseline(id, items[0].id, actor)).rejects.toMatchObject({status: 403});
    }));

    /**
     * Compare plain anonymous and explicit null actors on one granted description without a visitor identity.
     * Stored/personal evidence, another item/root and an ungranted field must not substitute for that baseline.
     * Changing projected grants invalidates old evidence; fresh public evidence permits the exact current edit,
     * and later revocation rejects Save instead of treating the token itself as authority.
     */
    it('reviews stateless public fields without a principal and never treats its token as permission', withIntegrationDatabaseFixture(async () => {
        const {id, items} = await fixture(true);
        const foreign = await fixture();
        const actor = publicActor('stateless');
        await adminService.updatePerms('packing', id, {public: 0});
        await adminService.updatePerms('packingItem', items[0].id, {public: PERM.EDIT_DESC});
        await adminService.updatePerms('packingItem', items[1].id, {public: PERM.EDIT_DESC});

        // A public projection has no visitor identity. Its available values and
        // comparison scope agree for plain anonymous and explicitly null actors.
        const baseline = await packing.readPackingItemEditBaseline(id, items[0].id, {});
        expect(baseline).toMatchObject({values: {description: 'Original first description'}, editableFields: ['description']});
        expect((await packing.readPackingItemEditBaseline(id, items[0].id, actor)).editToken).toBe(baseline.editToken);
        expect(contractValidator('PackingItemEditBaseline')(baseline)).toBe(true);
        expect(tokenFields(baseline.editToken)).toEqual(['description']);

        // Stored/profile comparisons cannot substitute for this public baseline;
        // another resource or an ungranted field still fails its own current check.
        const stored = await packing.readPackingItemEditBaseline(id, items[0].id, publicActor());
        const personal = await packing.readPackingItemEditBaseline(id, items[0].id, profileActor(owner));
        await expect(packing.updatePackingItem(id, items[0].id, {description: 'Stored scope'}, stored.editToken, actor)).rejects.toMatchObject({status: 412});
        await expect(packing.updatePackingItem(id, items[0].id, {description: 'Profile scope'}, personal.editToken, actor)).rejects.toMatchObject({status: 412});
        await expect(packing.updatePackingItem(id, items[1].id, {description: 'Other item'}, baseline.editToken, actor)).rejects.toMatchObject({status: 412});
        await expect(packing.updatePackingItem(foreign.id, items[0].id, {description: 'Other root'}, baseline.editToken, actor)).rejects.toMatchObject({status: 404});
        await expect(packing.updatePackingItem(id, items[0].id, {title: 'Ungrantable field'}, baseline.editToken, actor)).rejects.toMatchObject({status: 403});

        // Changing the available public fields retires that projection's token.
        // A fresh matching token permits only the current grant, without a profile.
        await adminService.updatePerms('packingItem', items[0].id, {public: PERM.EDIT_DESC | PERM.EDIT_META});
        await expect(packing.updatePackingItem(id, items[0].id, {description: 'Old projection'}, baseline.editToken, actor)).rejects.toMatchObject({status: 412});
        const latest = await packing.readPackingItemEditBaseline(id, items[0].id, actor);
        await packing.updatePackingItem(id, items[0].id, {description: 'Stateless public edit'}, latest.editToken, {});
        expect(await packingService.getPackingItemById(items[0].id)).toMatchObject({title: 'Private first title', description: 'Stateless public edit'});
        const reviewed = await packing.readPackingItemEditBaseline(id, items[0].id, actor);
        await adminService.updatePerms('packingItem', items[0].id, {public: 0});
        await expect(packing.updatePackingItem(id, items[0].id, {description: 'Revoked'}, reviewed.editToken, actor)).rejects.toMatchObject({status: 403});
    }));

    /**
     * Persist two assignments, then reduce capacity/enable Everyone through a public item-edit baseline.
     * Existing assignments remain intact. A separately authorized order baseline permits reordering only in
     * its stored public context and becomes stale afterward; grant removal then rejects a new order read.
     */
    it('retains item counts without a personal profile and independently reviews the public order', withIntegrationDatabaseFixture(async () => {
        const {id, items} = await fixture(true);
        const actor = publicActor();
        await adminService.updatePerms('packing', id, {public: PERM.ITEM_EDIT});
        await insertListAssignment('packing', items[0].id, owner.id);
        await insertListAssignment('packing', items[0].id, target.id);
        const baseline = await packing.readPackingItemEditBaseline(id, items[0].id, actor);
        const order = await packing.readPackingItemOrderBaseline(id, actor);
        expect(order).toEqual({items: items.map(item => ({id: item.id, position: item.pos})), orderToken: expect.any(String)});
        expect(contractValidator('ListOrderBaseline')(order)).toBe(true);
        await packing.updatePackingItem(id, items[0].id, {title: 'Reviewed title', maxAssignees: 1, requiredByAll: true}, baseline.editToken, actor);
        expect(await AppDataSource.getRepository(PackingAssignment).countBy({item: {id: items[0].id}})).toBe(2);

        // Order has its own reviewed collection and context; a token cannot move to another stored anonymous actor.
        const reversed = order.items.map(item => item.id).reverse();
        await expect(packing.reorderPackingItems(id, {itemIds: reversed}, order.orderToken, publicActor())).rejects.toMatchObject({status: 412});
        await packing.reorderPackingItems(id, {itemIds: reversed}, order.orderToken, actor);
        expect((await packingService.getPackingSnapshotItems(AppDataSource.manager, id)).map(item => item.id)).toEqual(reversed);
        await expect(packing.reorderPackingItems(id, {itemIds: reversed}, order.orderToken, actor)).rejects.toMatchObject({status: 412});
        await adminService.updatePerms('packing', id, {public: 0});
        await expect(packing.readPackingItemOrderBaseline(id, actor)).rejects.toMatchObject({status: 403});
    }));

    /**
     * Persist a target assignment and grant public assignment management without item deletion.
     * Reject a foreign-root handle and the ungranted item delete, then remove the real assignment.
     * After independently granting item deletion, delete the item and verify its assignment cascade in ORM rows.
     */
    it('removes only a method-authorized assignment or item within the requested root', withIntegrationDatabaseFixture(async () => {
        const {id, items} = await fixture();
        const foreign = await fixture();
        const actor = publicActor();
        await insertListAssignment('packing', items[0].id, target.id);
        const assignment = await AppDataSource.getRepository(PackingAssignment).findOneByOrFail({item: {id: items[0].id}});

        // Assignment management alone cannot delete the item; root containment is checked before the permitted removal.
        await adminService.updatePerms('packing', id, {public: PERM.MANAGE_ASSIGNMENTS});
        await expect(packing.deletePackingAssignment(foreign.id, String(assignment.id), actor)).rejects.toMatchObject({status: 404});
        await expect(packing.deletePackingItem(id, items[0].id, actor)).rejects.toMatchObject({status: 403});
        await packing.deletePackingAssignment(id, String(assignment.id), actor);
        expect(await packingService.getPackingAssignmentById(assignment.id)).toBeNull();

        // Grant item deletion separately and reload the real assignment cascade rather than assuming removal from status.
        await adminService.updatePerms('packing', id, {public: PERM.ITEM_DELETE});
        await insertListAssignment('packing', items[0].id, target.id);
        await packing.deletePackingItem(id, items[0].id, actor);
        expect(await packingService.getPackingItemById(items[0].id)).toBeNull();
        expect(await AppDataSource.getRepository(PackingAssignment).countBy({item: {id: items[0].id}})).toBe(0);
    }));

    /**
     * For stored and stateless public actors, expose only audience defaults and their field-comparison evidence.
     * Reject another context, permit independent audience edits from one baseline and reject a stale same-field edit.
     * Reload exact numeric masks, then remove the method grant so previous evidence cannot authorize another Save.
     */
    it('compares independent defaults in both actual public contexts', withIntegrationDatabaseFixture(async () => {
        const {id} = await fixture(false, 0);
        for (const kind of ['stored', 'stateless'] as const) {
            const actor = publicActor(kind);
            await adminService.updatePerms('packing', id, {public: PERM.MANAGE_PERMISSIONS, guest: 0, authenticated: 0, participant: 0});

            // Audience fields compare independently; one reviewed audience does not invalidate another unchanged audience.
            const baseline = await packing.readPackingDefaultsBaseline(id, actor);
            expect(Object.keys(baseline)).toEqual(['defaultPermissions', 'editToken']);
            expect(tokenFields(baseline.editToken).sort()).toEqual(['default:authenticated', 'default:guest', 'default:participant', 'default:public']);
            expect(contractValidator('EntityPermissionDefaultsBaseline')(baseline)).toBe(true);
            await expect(packing.updatePackingDefaults(id, {guest: PERM.ITEM_EDIT}, publicActor(), baseline.editToken)).rejects.toMatchObject({status: 412});
            await packing.updatePackingDefaults(id, {guest: PERM.ITEM_EDIT}, actor, baseline.editToken);
            await packing.updatePackingDefaults(id, {participant: PERM.ACCESS_VIEW}, actor, baseline.editToken);
            await expect(packing.updatePackingDefaults(id, {guest: 0}, actor, baseline.editToken)).rejects.toMatchObject({status: 412});
            expect(await adminService.getDefaultPerms('packing', id)).toMatchObject({public: PERM.MANAGE_PERMISSIONS, guest: PERM.ITEM_EDIT, participant: PERM.ACCESS_VIEW});
            await adminService.updatePerms('packing', id, {public: 0});
            await expect(packing.updatePackingDefaults(id, {participant: 0}, actor, baseline.editToken)).rejects.toMatchObject({status: 403});
        }
    }));

    /**
     * Review one known target's absent grant without disclosing a roster, then distinguish zero from no row.
     * Wrong targets/contexts and stale add/edit/remove tokens reject; fresh removal remains idempotent.
     * Regrant after removal and revoke public permission at the end so neither baseline reads nor old Save
     * evidence outlive actual method authority.
     */
    it('reviews one administrator without roster disclosure and preserves zero, add, remove and regrant semantics', withIntegrationDatabaseFixture(async () => {
        const {id} = await fixture(false, 0);
        const actor = publicActor();
        await adminService.updatePerms('packing', id, {public: PERM.MANAGE_PERMISSIONS});

        // Absent and zero-valued administrator rows have different comparison fields and persistence identities.
        const empty = await packing.readPackingAdminBaseline(id, target.id, actor);
        expect(empty).toEqual({mask: null, editToken: expect.any(String)});
        expect(tokenFields(empty.editToken)).toEqual(['newAdmin']);
        expect(contractValidator('EntityAdministratorBaseline')(empty)).toBe(true);
        await expect(packing.setPackingAdmin(id, randomUUID(), 0, actor)).rejects.toMatchObject({status: 404});
        await expect(packing.setPackingAdmin(id, target.id, 0, publicActor(), empty.editToken)).rejects.toMatchObject({status: 412});
        await packing.setPackingAdmin(id, target.id, 0, actor, empty.editToken);
        expect(await adminService.getAdminGrant('packing', id, target.id)).toMatchObject({perms: 0});
        await expect(packing.setPackingAdmin(id, target.id, 0, actor, empty.editToken)).rejects.toMatchObject({status: 412});

        // A fresh zero-row baseline permits editing its mask; stale evidence cannot remove the newly edited grant.
        const zero = await packing.readPackingAdminBaseline(id, target.id, actor);
        expect(zero.mask).toBe(0);
        expect(tokenFields(zero.editToken)).toEqual(['mask']);
        await packing.setPackingAdmin(id, target.id, PERM.EDIT_DESC, actor, zero.editToken);
        await expect(packing.setPackingAdmin(id, target.id, null, actor, zero.editToken)).rejects.toMatchObject({status: 412});
        const updated = await packing.readPackingAdminBaseline(id, target.id, actor);
        await packing.setPackingAdmin(id, target.id, null, actor, updated.editToken);
        expect(await adminService.getAdminGrant('packing', id, target.id)).toBeNull();

        // Removing an already absent grant is unchanged; a fresh add remains distinct from updating a present row.
        const removed = await packing.readPackingAdminBaseline(id, target.id, actor);
        await expect(packing.setPackingAdmin(id, target.id, null, actor, removed.editToken)).resolves.toEqual({changed: false});
        await packing.setPackingAdmin(id, target.id, PERM.EDIT_TITLE, actor, removed.editToken);
        expect(await adminService.getAdminGrant('packing', id, target.id)).toMatchObject({perms: PERM.EDIT_TITLE});
        await adminService.updatePerms('packing', id, {public: 0});
        await expect(packing.readPackingAdminBaseline(id, target.id, actor)).rejects.toMatchObject({status: 403});
        await expect(packing.setPackingAdmin(id, target.id, null, actor, removed.editToken)).rejects.toMatchObject({status: 403});
    }));

    /**
     * Persist an old private header path while projecting only its comparison evidence to the public writer.
     * Intercept unlink alone, reject borrowed evidence without unlinking, then replace/remove through the real operation.
     * Assert committed image references and cleanup of the replaced files; empty removal is unchanged, and
     * revocation rejects a later command. Always restore the external-side-effect spy.
     */
    it('supplies only header hashes to public writers and retains committed replacement cleanup', withIntegrationDatabaseFixture(async () => {
        const {id} = await fixture(false, 0);
        const actor = publicActor();
        await adminService.updatePerms('packing', id, {public: PERM.EDIT_META});
        const oldPath = 'uploads/private-public-action-header.png';
        const newPath = 'uploads/reviewed-public-action-header.png';
        await packingService.updateHeaderImage(id, oldPath);
        const baseline = await packing.readPackingHeaderBaseline(id, actor);
        expect(baseline).toEqual({editToken: expect.any(String)});
        expect(tokenFields(baseline.editToken)).toEqual(['header']);
        expect(JSON.stringify(baseline)).not.toContain(oldPath);
        expect(contractValidator('EntityHeaderBaseline')(baseline)).toBe(true);

        // Filesystem unlink is the external side effect; authorization, locking,
        // comparison and persisted replacement all use the production operation.
        const unlink = vi.spyOn(fs.promises, 'unlink').mockResolvedValue(undefined);
        try {
            await expect(packing.setPackingHeader(id, undefined, publicActor(), baseline.editToken)).rejects.toMatchObject({status: 412});
            expect(unlink).not.toHaveBeenCalled();
            await packing.setPackingHeader(id, {path: newPath, mimetype: 'image/png'} as Express.Multer.File, actor, baseline.editToken);
            expect(await packingService.getPackingListById(id)).toMatchObject({headerImg: newPath});
            expect(unlink).toHaveBeenCalledWith(oldPath);
            const latest = await packing.readPackingHeaderBaseline(id, actor);
            await packing.setPackingHeader(id, undefined, actor, latest.editToken);
            expect(await packingService.getPackingListById(id)).toMatchObject({headerImg: null});
            expect(unlink).toHaveBeenCalledWith(newPath);
            const empty = await packing.readPackingHeaderBaseline(id, actor);
            await expect(packing.setPackingHeader(id, undefined, actor, empty.editToken)).resolves.toEqual({changed: false});
            await adminService.updatePerms('packing', id, {public: 0});
            await expect(packing.setPackingHeader(id, undefined, actor, empty.editToken)).rejects.toMatchObject({status: 403});
        } finally {
            unlink.mockRestore();
        }
    }));

    /**
     * For both stored and stateless contexts, grant only description and validate the minimal generated baseline.
     * Reject borrowed and stale evidence, save a reviewed description and normalize an empty string to null.
     * Reload the unchanged title/parent/lifecycle fields and reject a read after replacing the description grant.
     */
    it('retains native description and private-field isolation in both public contexts', withIntegrationDatabaseFixture(async () => {
        const {id, eventId} = await fixture(true, 0);
        for (const kind of ['stored', 'stateless'] as const) {
            await packingService.updatePackingListDescription(id, 'Original root description');
            const actor = publicActor(kind);
            await adminService.updatePerms('packing', id, {public: PERM.EDIT_DESC});
            const baseline = await packing.readPackingDescription(id, actor);
            expect(baseline).toEqual({description: 'Original root description', editToken: expect.any(String)});
            expect(tokenFields(baseline.editToken)).toEqual(['description']);
            expect(contractValidator('EntityDescriptionBaseline')(baseline)).toBe(true);
            await expect(packing.patchPackingDescription(id, {description: 'Borrowed'}, baseline.editToken, publicActor())).rejects.toMatchObject({status: 412});
            const updated = await packing.patchPackingDescription(id, {description: 'Reviewed public description'}, baseline.editToken, actor);
            expect(updated.description).toBe('Reviewed public description');
            await expect(packing.patchPackingDescription(id, {description: 'Stale'}, baseline.editToken, actor)).rejects.toMatchObject({status: 412});
            const normalized = normalizeListMetadataPatch({description: ''}) as PackingPublicActionsNormalizedDescription;
            await packing.patchPackingDescription(id, normalized, updated.editToken, actor);
            expect(await packingService.getPackingListById(id)).toMatchObject({title: 'Private Packing title', description: null, eventId, archivedAt: null});
            await adminService.updatePerms('packing', id, {public: PERM.EDIT_META});
            await expect(packing.readPackingDescription(id, actor)).rejects.toMatchObject({status: 403});
        }
    }));

    /**
     * Keep Personal candidate discovery tied to current named authority even with broad legacy public management.
     * A qualified account Session can find the matching account, with no contact fields or matching Guest.
     * Remove only the matching Share grant and reject a fresh search from that same Session.
     */
    it('keeps scoped administrator discovery grant-bounded and account-only', withIntegrationDatabaseFixture(async () => {
        const {id} = await fixture(false, 0);
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const editor = await persistIntegrationProfile({name: 'Scoped search editor'});
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const anonymous = captureApiSessionAdmission(createApiRequest());
        const guest = await userService.createGuest('Public Packing guest must remain undiscoverable');
        const personal = {kind: 'personal', profileId: editor.id} as const;
        const purpose = {kind: 'personalAdd'} as const;
        const shareRead = {capability: 'resource.read', responsibility: 'share'} as const;
        await adminService.updatePerms('packing', id, {public: PERM.MANAGE_PERMISSIONS});

        // The superseded public mask supplies neither a controlled Profile nor normalized Personal maintenance authority.
        await expect(searchPreparedPermissionProfiles(resource, anonymous, purpose, 'Public Packing')).rejects.toMatchObject({status: 403});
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
