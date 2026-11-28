
/**
 * Exercises current feature administration over persisted policy rows, roots and reviewed comparisons.
 * UUID aliases identify the same stored target while an absent Personal policy and an empty one retain distinct evidence.
 * These direct calls exercise the current admission owners and receipt transactions.
 */
import type {NormalizedPermissionAccessSaveContract} from '../../src/types/shared/ApiSchemas';
import type {SharedPermissionAdministrationPermissionFeature as PermissionFeature} from '../../src/types/tests/TestPermissionTypes';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';

import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import {readPreparedEntityAccess, readPreparedPermissionPolicy, reviewPreparedEntityAccessMaintenance, reviewPreparedPermissionAssociation,
    savePreparedEntityAccessMaintenance, savePreparedPermissionAssociation} from '../../src/backend/controller/entity/access';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {readPermissionEventOrganizerEntry, readPermissionEventParticipantsView, readPermissionEventSettings} from '../../src/backend/modules/event/reading/reading';
import {readPermissionActivitySettings} from '../../src/backend/modules/activity/reading/reading';
import {readPermissionHeaderBaseline, savePermissionHeader} from '../../src/backend/modules/entity/header';
import {readPermissionListMetadata, readPermissionListSettings} from '../../src/backend/modules/lists/metadata';
import {readPermissionListActionView, readPermissionListItemEditBaseline, readPermissionListOrderBaseline} from '../../src/backend/modules/lists/reading';
import {setPermissionListSelfAssignment} from '../../src/backend/modules/lists/management/commands';
import {createPermissionListItem, deletePermissionListAssignment, deletePermissionListItem,
    patchPermissionListItem, reorderPermissionListItems} from '../../src/backend/modules/lists/management/itemCommands';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import * as adminService from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {DriversList} from '../../src/backend/modules/database/entities/drivers/DriversList';
import {DriversItem} from '../../src/backend/modules/database/entities/drivers/DriversItem';
import {DriversAssignment} from '../../src/backend/modules/database/entities/drivers/DriversAssignment';
import {createPackingItemEntity} from '../factories/integrationEntityFactory';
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

/** Each fixture uses the production feature creator and real ORM metadata. */
async function fixture(type: PermissionFeature): Promise<string> {
    switch (type) {
        case 'packing': return (await createPackingListWithItem(owner.id))[0];
        case 'drivers': return (await createDriversListWithItem(owner.id))[0];
        case 'event': return createIntegrationEvent(owner.id, 'Shared administration');
        case 'activity': return createActivityPlanWithSlot(owner.id);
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
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const participant = captureApiSessionAdmission(await persistIntegrationPermissionSession(target));
        const first = (await readPermissionListActionView(type, id, admission)).items[0]!;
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
        const review = await readPermissionListItemEditBaseline(type, upperRoot, upperItem, admission);
        expect(review.id).toBe(storedItem);
        await patchPermissionListItem(type, upperRoot, upperItem, {description: 'Reviewed through UUID aliases'}, review.editToken, admission);
        expect((await items.findOneByOrFail({id: first.id})).description).toBe('Reviewed through UUID aliases');
        await expect(patchPermissionListItem(type, id, first.id, {description: 'Stale'}, review.editToken, admission))
            .rejects.toMatchObject({status: 412});

        const resource = {resourceType: type, resourceId: id};
        await adminService.withLockedPermissionWrite(resource, [target.id], manager =>
            writePermissionDecisions(manager, resource, {kind: 'personal', profileId: target.id}, [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {capability: 'self.contribute', responsibility: 'use', value: 'allow'},
            ]));
        await setPermissionListSelfAssignment(type, upperRoot, upperItem, true, participant);
        expect(await assignments.findOneBy({item: {id: storedItem}, profile: {id: target.id}})).not.toBeNull();
        await setPermissionListSelfAssignment(type, id, upperItem, false, participant);
        expect(await assignments.findOneBy({item: {id: storedItem}, profile: {id: target.id}})).toBeNull();
        await setPermissionListSelfAssignment(type, upperRoot, storedItem, true, participant);
        const saved = await assignments.findOneByOrFail({item: {id: storedItem}, profile: {id: target.id}});
        await deletePermissionListAssignment(type, upperRoot, String(saved.id), admission);
        expect(await assignments.findOneBy({id: saved.id})).toBeNull();

        const foreign = await fixture(type);
        await expect(readPermissionListItemEditBaseline(type, foreign.toUpperCase(), storedItem, admission)).rejects.toMatchObject({status: 404});
        await expect(readPermissionListItemEditBaseline(type, id, randomUUID(), admission)).rejects.toMatchObject({status: 404});
        await expect(readPermissionListItemEditBaseline(type, id, storedItem, participant)).rejects.toMatchObject({status: 403});
        await expect(deletePermissionListItem(type, id, storedItem, participant)).rejects.toMatchObject({status: 403});
        expect(await items.findOneBy({id: storedItem})).not.toBeNull();
        await deletePermissionListItem(type, upperRoot, upperItem, admission);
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
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        if (type === 'packing') await createPermissionListItem(type, id, {title: 'Second', description: null, maxAssignees: 2, requiredByAll: false}, admission);
        else await createPermissionListItem(type, id, {title: 'Second', description: 'Second ride', maxAssignees: 2}, admission);
        const current = await readPermissionListOrderBaseline(type, id, admission);
        const [first, second] = current.items;
        expect((await reorderPermissionListItems(type, id.toUpperCase(), {itemIds: current.items.map(item => item.id.toUpperCase())},
            current.orderToken, admission)).changed).toBe(false);
        await expect(reorderPermissionListItems(type, id.toUpperCase(), {itemIds: [first!.id, first!.id.toUpperCase()]},
            current.orderToken, admission))
            .rejects.toMatchObject({status: 409});
        expect((await readPermissionListOrderBaseline(type, id, admission)).items).toEqual(current.items);
        await reorderPermissionListItems(type, id.toUpperCase(), {itemIds: [second!.id.toUpperCase(), first!.id.toUpperCase()]},
            current.orderToken, admission);
        expect((await readPermissionListOrderBaseline(type, id, admission)).items.map(item => item.id)).toEqual([second!.id, first!.id]);
    }));

    /** Scope own-item authority to actual saved Packing attribution across root and item UUID spellings. */
    it('retains own Packing item editing across UUID aliases without granting other items or the list', withIntegrationDatabaseFixture(async () => {
        const [id, sibling] = await createPackingListWithItem(owner.id);
        const repository = AppDataSource.getRepository(PackingItem);
        const owned = await repository.save({...createPackingItemEntity({profile: target, title: 'Owned Packing item',
            description: 'Original owned description', pos: sibling.pos + 1}), entity: {id}});
        const resource = {resourceType: 'packing', resourceId: id} as const;
        await adminService.withLockedPermissionWrite(resource, [target.id], manager =>
            writePermissionDecisions(manager, resource, {kind: 'personal', profileId: target.id}, [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {capability: 'items.own.manage', responsibility: 'use', value: 'allow'},
            ]));
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(target));
        const baseline = await readPermissionListItemEditBaseline('packing', id, owned.id, admission);
        expect(baseline.values.description).toBe('Original owned description');
        expect(await readPermissionListItemEditBaseline('packing', id.toUpperCase(), owned.id.toUpperCase(), admission)).toEqual(baseline);
        await patchPermissionListItem('packing', id.toUpperCase(), owned.id.toUpperCase(), {description: 'Only the owned item changed'},
            baseline.editToken, admission);
        await expect(readPermissionListItemEditBaseline('packing', id, sibling.id, admission)).rejects.toMatchObject({status: 403});
        await expect(patchPermissionListItem('packing', id, sibling.id, {description: 'Forbidden'}, baseline.editToken, admission))
            .rejects.toMatchObject({status: 403});
        await expect(readPermissionListMetadata('packing', id, admission)).rejects.toMatchObject({status: 403});
        expect((await repository.findOneByOrFail({id: owned.id})).description).toBe('Only the owned item changed');
        expect((await repository.findOneByOrFail({id: sibling.id})).description).toBe(sibling.description);
    }));

    it.each(features)('%s qualifies Access before private evidence and preserves sparse audience changes', withIntegrationDatabaseFixture(async type => {
        const id = await fixture(type);
        const resource = {resourceType: type, resourceId: id};
        const missingProfile = randomUUID();
        const protectedPolicy = {kind: 'personal', profileId: owner.id} as const;
        const delegate = {kind: 'personal', profileId: target.id} as const;
        const everyone = {kind: 'audience', audience: 'everyone'} as const;
        const fullAccount = {kind: 'audience', audience: 'fullAccount'} as const;
        const guest = {kind: 'audience', audience: 'guest'} as const;
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        await adminService.withLockedPermissionWrite(resource, [owner.id, target.id], async manager => {
            await writePermissionDecisions(manager, resource, protectedPolicy, [read]);
            await writePermissionDecisions(manager, resource, delegate, [read]);
            await writePermissionDecisions(manager, resource, everyone, [read]);
            await writePermissionDecisions(manager, resource, fullAccount,
                [{capability: 'description.read', responsibility: 'use', value: 'allow'}]);
        });
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const delegateAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(target));
        const anonymous = captureApiSessionAdmission(await persistIntegrationPermissionSession());
        const protectedBaseline = await readPreparedPermissionPolicy(resource, ownerAdmission, protectedPolicy);
        const publicBefore = await readPreparedPermissionPolicy(resource, ownerAdmission, everyone);
        const separateBefore = await readPreparedPermissionPolicy(resource, ownerAdmission, fullAccount);
        expect(protectedBaseline).toMatchObject({exists: true, cells: [read]});

        // Ordinary Read leaves private evidence unavailable without a qualified, controlled Profile.
        await expect(readPreparedPermissionPolicy(resource, anonymous, protectedPolicy)).rejects.toMatchObject({status: 403});
        await expect(readPreparedPermissionPolicy(resource, delegateAdmission, protectedPolicy)).rejects.toMatchObject({status: 403});
        for (const profileId of [owner.id, missingProfile]) {
            const draft = {groups: [], policies: [{profileId, entry: 'add' as const, changes: [], editToken: protectedBaseline.editToken}]};
            await expect(reviewPreparedEntityAccessMaintenance(resource, delegateAdmission, draft)).rejects.toMatchObject({status: 403});
        }

        await adminService.withLockedPermissionWrite(resource, [target.id], manager =>
            writePermissionDecisions(manager, resource, delegate, [{...read, responsibility: 'share'}]));
        const baseline = await readPreparedPermissionPolicy(resource, delegateAdmission, guest);
        const draft = {groups: [], policies: [{target: guest, changes: [read], editToken: baseline.editToken}]};
        const acknowledgement = await reviewPreparedEntityAccessMaintenance(resource, delegateAdmission, draft);
        await savePreparedEntityAccessMaintenance(resource, delegateAdmission, draft,
            {reviewToken: acknowledgement.reviewToken, prospectiveGroupIds: acknowledgement.prospectiveGroupIds});
        await expect(reviewPreparedEntityAccessMaintenance(resource, delegateAdmission, {groups: [], policies: [
            {target: guest, changes: [{...read, value: 'inherit'}], editToken: baseline.editToken},
        ]})).rejects.toMatchObject({status: 412});
        expect((await readPreparedPermissionPolicy(resource, ownerAdmission, guest)).cells).toEqual([read]);
        expect(await readPreparedPermissionPolicy(resource, ownerAdmission, protectedPolicy)).toEqual(protectedBaseline);
        expect(await readPreparedPermissionPolicy(resource, ownerAdmission, everyone)).toEqual(publicBefore);
        expect(await readPreparedPermissionPolicy(resource, ownerAdmission, fullAccount)).toEqual(separateBefore);
    }));

    /**
     * Reuse full/narrow settings evidence across UUID aliases while retaining stale, exact-token and
     * revoked-current-authority refusals.
     */
    it.each(features)('%s shares UUID identity across full settings, audience writes and header writes', withIntegrationDatabaseFixture(async type => {
        const id = await fixture(type);
        const upperId = id.toUpperCase();
        const resource = {resourceType: type, resourceId: id};
        const upperResource = {...resource, resourceId: upperId};
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const guest = {kind: 'audience', audience: 'guest'} as const;
        const everyone = {kind: 'audience', audience: 'everyone'} as const;
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        await adminService.withLockedPermissionWrite(resource, [], manager => writePermissionDecisions(manager, resource, everyone, [read]));
        const header = await readPermissionHeaderBaseline(type, upperId, admission);

        /** Reuse the mounted Settings projection for this host and the same saved owner. */
        function settingsFor(rootId: string) {
            if (type === 'event') return readPermissionEventSettings(rootId, admission);
            if (type === 'activity') return readPermissionActivitySettings(rootId, admission);
            return readPermissionListSettings(type, rootId, admission);
        }

        expect(await readPermissionHeaderBaseline(type, id, admission)).toEqual(header);
        expect((await settingsFor(id)).settingsToken).toBe(header.editToken);
        expect((await settingsFor(upperId)).settingsToken).toBe(header.editToken);
        const before = await readPreparedPermissionPolicy(resource, admission, guest);
        const other = await readPreparedPermissionPolicy(resource, admission, everyone);
        expect(await readPreparedPermissionPolicy(upperResource, admission, guest)).toEqual(before);
        const changed = {...read, value: before.cells.some(cell => cell.capability === read.capability
            && cell.responsibility === read.responsibility && cell.value === 'allow') ? 'deny' as const : 'allow' as const};
        const draft = {groups: [], policies: [{target: guest, changes: [changed], editToken: before.editToken}]};
        const receipt = await reviewPreparedEntityAccessMaintenance(upperResource, admission, draft);
        await savePreparedEntityAccessMaintenance(upperResource, admission, draft,
            {reviewToken: receipt.reviewToken, prospectiveGroupIds: receipt.prospectiveGroupIds});
        const saved = await readPreparedPermissionPolicy(resource, admission, guest);
        expect(saved.cells).toContainEqual(changed);
        const inherit = {...read, value: 'inherit' as const};
        const stale = {groups: [], policies: [{target: guest, changes: [inherit], editToken: before.editToken}]};
        await expect(reviewPreparedEntityAccessMaintenance(resource, admission, stale)).rejects.toMatchObject({status: 412});

        // The independent header method accepts the same current header evidence after a policy change.
        expect((await settingsFor(upperId)).settingsToken).toBe(header.editToken);
        expect(await savePermissionHeader(type, upperId, undefined, header.editToken, admission)).toEqual({changed: false});
        if (type === 'activity') {
            const delegate = captureApiSessionAdmission(await persistIntegrationPermissionSession(target));
            const replace = {groups: [], policies: [{target: guest, changes: [inherit], editToken: saved.editToken}]};
            await expect(reviewPreparedEntityAccessMaintenance(upperResource, admission, {groups: [], policies: [
                {target: guest, changes: [inherit], editToken: saved.editToken.toUpperCase()},
            ]})).rejects.toMatchObject({status: 412});
            await expect(reviewPreparedEntityAccessMaintenance(upperResource, delegate, replace)).rejects.toMatchObject({status: 403});

            const person = {kind: 'personal', profileId: target.id} as const;
            await adminService.withLockedPermissionWrite(resource, [target.id], manager =>
                writePermissionDecisions(manager, resource, person, [read, {...read, responsibility: 'share'}]));
            const delegated = await readPreparedPermissionPolicy(upperResource, delegate, guest);
            const delegatedDraft = {groups: [], policies: [{target: guest, changes: [inherit], editToken: delegated.editToken}]};
            const reviewed = await reviewPreparedEntityAccessMaintenance(upperResource, delegate, delegatedDraft);
            await adminService.withLockedPermissionWrite(resource, [target.id], manager => adminService.removePermissionPolicy(manager, resource, person));
            await expect(savePreparedEntityAccessMaintenance(resource, delegate, delegatedDraft,
                {reviewToken: reviewed.reviewToken, prospectiveGroupIds: reviewed.prospectiveGroupIds})).rejects.toMatchObject({status: 403});
        }
        expect(await readPreparedPermissionPolicy(resource, admission, guest)).toEqual(saved);
        expect(await readPreparedPermissionPolicy(resource, admission, everyone)).toEqual(other);
    }));

    it('rolls back Drivers Personal and audience policy writes when receipt preparation fails', withIntegrationDatabaseFixture(async () => {
        const resource = {resourceType: 'drivers', resourceId: await fixture('drivers')} as const;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const failure = new Error('Fixture receipt unavailable');
        const personal = {kind: 'personal', profileId: target.id} as const;
        const audience = {kind: 'audience', audience: 'guest'} as const;

        /** Reject serialization only after preparing the actual reviewed Save on the shared transaction. */
        async function rejectSave(policies: NormalizedPermissionAccessSaveContract['policies']): Promise<void> {
            const draft = {policies, groups: []};
            const {reviewToken, prospectiveGroupIds} = await reviewPreparedEntityAccessMaintenance(resource, admission, draft);
            await expect(savePreparedEntityAccessMaintenance(resource, admission, draft, {reviewToken, prospectiveGroupIds}, undefined,
                () => { throw failure; })).rejects.toBe(failure);
        }

        const absent = await readPreparedPermissionPolicy(resource, admission, personal);
        expect(absent).toMatchObject({exists: false, cells: []});
        await rejectSave([{profileId: target.id, entry: 'add', changes: [], editToken: absent.editToken}]);
        expect(await readPreparedPermissionPolicy(resource, admission, personal)).toEqual(absent);

        const savedAudience = await readPreparedPermissionPolicy(resource, admission, audience);
        const read = {capability: 'resource.read', responsibility: 'use'} as const;
        const alreadyAllowed = savedAudience.cells.some(cell => cell.capability === read.capability
            && cell.responsibility === read.responsibility && cell.value === 'allow');
        await rejectSave([{target: audience, changes: [{...read, value: alreadyAllowed ? 'deny' : 'allow'}], editToken: savedAudience.editToken}]);
        expect(await readPreparedPermissionPolicy(resource, admission, audience)).toEqual(savedAudience);
    }));

    /** Compare full and narrow Access with actual named policies and independent action admission. */
    for (const type of features) it(`${type} distinguishes absent and empty Personal policies across Access UUID aliases`, withIntegrationDatabaseFixture(async () => {
        const id = await fixture(type);
        const resource = {resourceType: type, resourceId: id};
        const upperResource = {...resource, resourceId: id.toUpperCase()};
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const personal = {kind: 'personal', profileId: target.id} as const;
        const upperPersonal = {...personal, profileId: target.id.toUpperCase()};
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        const description = {capability: 'resource.description.edit', responsibility: 'use', value: 'allow'} as const;
        const title = {capability: 'resource.title.edit', responsibility: 'use', value: 'allow'} as const;

        /** Execute the exact acknowledged change under the original owner at the supplied UUID spelling. */
        async function save(policies: NormalizedPermissionAccessSaveContract['policies'], reference = upperResource): Promise<void> {
            const draft = {policies, groups: []};
            const {reviewToken, prospectiveGroupIds} = await reviewPreparedEntityAccessMaintenance(reference, admission, draft);
            await savePreparedEntityAccessMaintenance(reference, admission, draft, {reviewToken, prospectiveGroupIds});
        }

        /** Select the same saved Personal entry from the actual full Access editor. */
        async function fullBaseline(reference = upperResource) {
            const editor = await readPreparedEntityAccess(reference, admission);
            return editor.policies.find(({baseline}) => baseline.target.kind === 'personal' && baseline.target.profileId === target.id)?.baseline;
        }

        const absent = await readPreparedPermissionPolicy(resource, admission, personal);
        expect(absent).toMatchObject({exists: false, cells: []});
        expect(await readPreparedPermissionPolicy(upperResource, admission, upperPersonal)).toEqual(absent);
        expect(await fullBaseline()).toBeUndefined();
        await save([{profileId: upperPersonal.profileId, entry: 'add', changes: [], editToken: absent.editToken}]);
        const empty = await readPreparedPermissionPolicy(upperResource, admission, upperPersonal);
        expect(empty).toMatchObject({exists: true, cells: []});
        expect(empty.editToken).not.toBe(absent.editToken);
        expect(await readPreparedPermissionPolicy(resource, admission, upperPersonal)).toEqual(empty);
        expect(await readPreparedPermissionPolicy(upperResource, admission, personal)).toEqual(empty);
        expect(await fullBaseline()).toEqual(empty);
        await expect(save([{target: personal, changes: [description], editToken: absent.editToken}], resource))
            .rejects.toMatchObject({status: 412});
        await save([{target: upperPersonal, changes: [description], editToken: empty.editToken}], resource);
        const edited = await readPreparedPermissionPolicy(resource, admission, personal);
        expect(edited.cells).toEqual([description]);
        await expect(save([{profileId: upperPersonal.profileId, entry: 'remove', changes: [], editToken: empty.editToken}]))
            .rejects.toMatchObject({status: 412});
        if (type === 'packing' || type === 'drivers') {
            expect(await fullBaseline(resource)).toEqual(edited);
            expect(await fullBaseline(upperResource)).toEqual(edited);
            await save([{target: personal, changes: [title, {...description, value: 'inherit'}], editToken: edited.editToken}]);
            const titleOnly = await readPreparedPermissionPolicy(resource, admission, personal);
            expect(titleOnly.cells).toEqual([title]);
            await expect(save([{target: personal, changes: [{...title, value: 'inherit'}], editToken: edited.editToken}], resource))
                .rejects.toMatchObject({status: 412});
            if (type === 'drivers') {
                await save([{target: personal, changes: [{...title, value: 'inherit'}], editToken: titleOnly.editToken}], resource);
                expect(await readPreparedPermissionPolicy(resource, admission, personal)).toMatchObject({exists: true, cells: []});
                await expect(save([{target: personal, changes: [read], editToken: titleOnly.editToken}], resource)).rejects.toMatchObject({status: 412});
                const unqualified = captureApiSessionAdmission(await persistIntegrationPermissionSession(target));
                await expect(readPreparedPermissionPolicy(resource, unqualified, personal)).rejects.toMatchObject({status: 403});

                const audience = {kind: 'audience', audience: 'fullAccount'} as const;
                const before = await readPreparedPermissionPolicy(resource, admission, audience);
                await save([{target: audience, changes: [read], editToken: before.editToken}], resource);
                expect((await readPreparedPermissionPolicy(resource, admission, audience)).cells).toContainEqual(read);
                await expect(save([{target: audience, changes: [{...read, value: 'inherit'}], editToken: before.editToken}], resource))
                    .rejects.toMatchObject({status: 412});
                await expect(readPreparedPermissionPolicy(resource, unqualified, audience)).rejects.toMatchObject({status: 403});
            }
        }
        if (type === 'activity') {
            const delegate = await persistIntegrationProfile({name: 'Activity delegated contributor'});
            const delegateAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(delegate));
            const clear = {target: upperPersonal, changes: [{...description, value: 'inherit' as const}], editToken: edited.editToken};
            await expect(reviewPreparedEntityAccessMaintenance(upperResource, delegateAdmission, {groups: [], policies: [clear]}))
                .rejects.toMatchObject({status: 403});
            await save([clear]);
            const cleared = await readPreparedPermissionPolicy(resource, admission, personal);
            expect(cleared).toMatchObject({exists: true, cells: []});
            const policy = {kind: 'personal', profileId: delegate.id} as const;
            await adminService.withLockedPermissionWrite(resource, [delegate.id], manager =>
                writePermissionDecisions(manager, resource, policy, [read, {...read, responsibility: 'share'}]));
            const delegated = await readPreparedPermissionPolicy(upperResource, delegateAdmission, upperPersonal);
            const draft = {groups: [], policies: [{target: upperPersonal, changes: [read], editToken: delegated.editToken}]};
            const {reviewToken, prospectiveGroupIds} = await reviewPreparedEntityAccessMaintenance(upperResource, delegateAdmission, draft);
            await adminService.withLockedPermissionWrite(resource, [delegate.id], manager => adminService.removePermissionPolicy(manager, resource, policy));
            await expect(savePreparedEntityAccessMaintenance(resource, delegateAdmission, draft, {reviewToken, prospectiveGroupIds}))
                .rejects.toMatchObject({status: 403});
            expect(await readPreparedPermissionPolicy(resource, admission, personal)).toEqual(cleared);
        }
        const current = await readPreparedPermissionPolicy(resource, admission, personal);
        await save([{profileId: upperPersonal.profileId, entry: 'remove', changes: [], editToken: current.editToken}]);
        const removed = await readPreparedPermissionPolicy(resource, admission, personal);
        expect(removed).toEqual(absent);
        await expect(save([{profileId: personal.profileId, entry: 'remove', changes: [], editToken: removed.editToken}], resource))
            .rejects.toMatchObject({status: 404});
        if (type === 'event') {
            const resource = {resourceType: 'event', resourceId: id} as const;
            await adminService.withLockedPermissionWrite(resource, [], manager => writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'everyone'}, [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {capability: 'participants.read', responsibility: 'use', value: 'allow'},
            ]));
            expect((await readPermissionEventParticipantsView(id, {})).participants).toEqual([]);
            const personal = {kind: 'personal', profileId: target.id} as const;
            const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(target));
            await adminService.withLockedPermissionWrite(resource, [target.id], manager => writePermissionDecisions(manager, resource, personal, [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'},
            ]));
            expect((await readPermissionEventOrganizerEntry(id, admission)).entry.kind).toBe('render');
            await adminService.withLockedPermissionWrite(resource, [target.id], manager => adminService.removePermissionPolicy(manager, resource, personal));
            expect((await readPermissionEventOrganizerEntry(id, admission)).entry.kind).toBe('denied');
        }
    }), type === 'drivers' ? 15_000 : undefined);
});
