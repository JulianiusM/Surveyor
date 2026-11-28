
/**
 * Exercises prepared normalized information projection through real resource, participant and financial rows.
 * Packing and Drivers distinguish occupancy from visible identities and actual counterpart relationships;
 * Activity separately selects shared text, workload, attendance enrichment and eligible roster candidates.
 * Event cases separate own registration, directory, contacts, complete summaries, attachment cards and exports.
 * Retained-own finance/proof entry remains independent from ordinary Event Read and recorder attribution;
 * contact permission must remove every email family before transport. Generated validators check the actual
 * view assemblers and protected fields are asserted absent. Canonical fixture writers and tracked schema hooks
 * retain production source boundaries without activating normalized routes, converting policy or serving proof bytes.
 */

import type {FinanceViewContract} from '../../src/types/shared/ApiSchemas';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {readPermissionEventView, readPermissionEventParticipantsView} from '../../src/backend/modules/event/reading/reading';
import {readPermissionPageEntry} from '../../src/backend/middleware/guestFlowFactory';
import {ordinaryPermissionSession} from '../../src/backend/modules/permissions/reading/reading';
import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import type {PermissionCell, PermissionHeaderTarget, PermissionResourceReference} from '../../src/types/server/PermissionTypes';

import {Profile} from '../../src/backend/modules/database/entities/user/Profile';

import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {ensureRoleId, saveActivityAssignmentRole} from '../../src/backend/modules/database/services/activity/ActivityService';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {DriversItem} from '../../src/backend/modules/database/entities/drivers/DriversItem';
import {DriversAssignment} from '../../src/backend/modules/database/entities/drivers/DriversAssignment';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {EventRegistrationDietary} from '../../src/backend/modules/database/entities/event/EventRegistrationDietary';
import {EventInvoicePool} from '../../src/backend/modules/database/entities/event/EventInvoicePool';
import {EventInvoice} from '../../src/backend/modules/database/entities/event/EventInvoice';
import {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import {ActivityAssignment} from '../../src/backend/modules/database/entities/activity/ActivityAssignment';
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {
    ActivityPlanStayRequirement,
} from '../../src/backend/modules/database/entities/activity/ActivityPlanStayRequirement';
import {
    ActivityPlanRequirementOverride,
} from '../../src/backend/modules/database/entities/activity/ActivityPlanRequirementOverride';
import {ActivityPlanTextField} from '../../src/backend/modules/database/entities/activity/ActivityPlanTextField';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {PermissionAudiencePolicy} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {readPermissionListActionView, readPermissionListContent, readPermissionListView} from '../../src/backend/modules/lists/reading';
import {setPermissionListSelfAssignment} from '../../src/backend/modules/lists/management/commands';
import {
    createPermissionListItem, deletePermissionListAssignment, deletePermissionListItem, deletePermissionOwnDriversOffer, patchPermissionListItem,
    reorderPermissionListItems,
} from '../../src/backend/modules/lists/management/itemCommands';
import {readPermissionDescription, readPermissionRootMetadata} from '../../src/backend/modules/permissions/delivery/metadata';
import {readPermissionListMetadata, savePermissionListMetadata} from '../../src/backend/modules/lists/metadata';
import {
    readPermissionActivityContent, readPermissionActivityExport, readPermissionActivityText, readPermissionActivityView,
} from '../../src/backend/modules/activity/reading/reading';
import {
    readPermissionEventAttachmentCards, readPermissionEventThingsToDo, readPermissionEventContent, readPermissionEventInformation,
    readPermissionEventParticipantExport,
} from '../../src/backend/modules/event/reading/reading';
import {
    projectPermissionInvoiceFinanceInformation, readPermissionOwnInvoice, readPermissionOwnInvoiceProof,
    readPermissionEventFinance,
} from '../../src/backend/modules/invoice/reading/reading';
import {withPermissionActorRead} from '../../src/backend/modules/permissions/reading/reading';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

const reading: PermissionCell = {capability: 'resource.read', responsibility: 'use', value: 'allow'};
const descriptions: PermissionCell = {capability: 'description.read', responsibility: 'use', value: 'allow'};

/**
 * Project the persisted Profile and its real User relation into the prepared information reader's Session input.
 * Keep the exact actor identity used by current control checks and context-specific disclosure.
 * This fixture projection creates neither a cookie/store row nor an evaluated permission result.
 */
function session(profile: Profile) {
    return {profile, auth: {user: profile.user!}};
}

/**
 * Persist an actual root of type with owner attribution, private title/description and fixture dates.
 * An optional eventId supplies the genuine root relationship; the return value retains its universal
 * resource identity for canonical grants and prepared readers. The helper installs no legacy defaults
 * or fabricated roster, inheritance or financial eligibility evidence.
 */
async function resource(type: PermissionResourceReference['resourceType'], owner: Profile, eventId?: string) {
    const row = await getRootRepository(AppDataSource.manager, type).save({id: randomUUID(), owner: {id: owner.id},
        title: `${type} content`, description: 'Private root description', startDate: '2027-06-01', endDate: '2027-06-03',
        ...(eventId ? {event: {id: eventId}} : {})});
    return {resourceType: type, resourceId: row.id} satisfies PermissionResourceReference;
}

/**
 * Persist the supplied personal or audience cells through the canonical/compiled policy writer.
 * Declare a personal target's Profile before shared source locking and reuse that exact held manager.
 * Await the real write and propagate its failure; later information readers still perform current
 * actor/source admission and independent permission selection instead of consuming a fixture mock.
 */
async function write(reference: PermissionResourceReference, target: PermissionHeaderTarget, cells: readonly PermissionCell[]) {
    await withLockedPermissionWrite(reference, target.kind === 'personal' ? [target.profileId] : [],

        /**
         * Persist the supplied cells through their canonical/compiled writer on this held manager.
         * The enclosing helper declares a personal target before coordination and awaits this returned promise.
         * Write errors remain real fixture failures; this callback does not supply a precomputed information or authority result.
         */
        manager =>
            writePermissionDecisions(manager, reference, target, cells));
}

/**
 * Register prepared normalized source-information projections over actual feature, identity and permission rows.
 * Cases distinguish readable content from participant/contact/text/export families, private parent links,
 * qualified Event attachments and retained-own invoice/proof access without borrowing unrelated grants.
 * The group does not activate route authorization; each tracked case creates its own witnesses under the guarded database hooks.
 */
describe('permission-scoped source information', () => {
    beforeAll(

        /**
         * Initialize the guarded disposable schema through the existing tracked integration fixture owner.
         * Await real metadata-backed setup under the unchanged hook budget before each scenario creates
         * its own roots, relationships and explicit policy cells. This hook seeds no permission or DTO result.
         */
        async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
    beforeEach(drainIntegrationDatabaseFixtures);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(

        /**
         * Drain registered information scenarios before closing this file's integration datasource.
         * Each callback owns its actual fixture writes and cleanup while its original case retains the outcome.
         * This hook performs no normalized permission activation, installed-data conversion or byte delivery.
         */
        async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

    /** Finite root fields require their own Reads/Uses and whole sparse comparison without disclosing the parent context. */
    it.each(['packing', 'drivers'] as const)('guards normalized %s root metadata and rolls back prepared sparse saves', type =>
        withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const event = await resource('event', owner);
            const root = await resource(type, owner, event.resourceId);
            const target: PermissionHeaderTarget = {kind: 'personal', profileId: viewer.id};
            await write(root, target, [reading,
                {capability: 'resource.title.edit', responsibility: 'use', value: 'allow'},
                {capability: 'resource.description.edit', responsibility: 'use', value: 'allow'}]);
            const titleOnly = await readPermissionListMetadata(type, root.resourceId, session(viewer));
            expect(titleOnly.values).toEqual({title: `${type} content`});
            expect(JSON.stringify(titleOnly)).not.toContain(event.resourceId);
            await expect(savePermissionListMetadata(type, root.resourceId, {title: 'Rejected mixed title', description: 'Hidden baseline'},
                titleOnly.editToken, session(viewer))).rejects.toMatchObject({code: 'FORBIDDEN'});
            expect((await getRootRepository(AppDataSource.manager, type).findOneByOrFail({id: root.resourceId})).title).toBe(`${type} content`);

            // Independent description Read admits the second field; an unrelated changed title does not stale its comparison.
            await write(root, target, [descriptions]);
            const baseline = await readPermissionListMetadata(type, root.resourceId, session(viewer));
            expect(baseline.values.description).toBe('Private root description');
            const saved = await savePermissionListMetadata(type, root.resourceId, {title: '  Normalized title  '}, baseline.editToken, session(viewer));
            expect(saved.values.title).toBe('Normalized title');
            await expect(savePermissionListMetadata(type, root.resourceId, {title: 'Stale title'}, baseline.editToken, session(viewer)))
                .rejects.toMatchObject({status: 412});
            await expect(savePermissionListMetadata(type, root.resourceId, {description: 'Rolled back description'}, baseline.editToken, session(viewer),

                /** Refuse this receipt while the same sparse write can still roll back. */
                () => { throw new Error('Root metadata preparation rejected'); })).rejects.toThrow('Root metadata preparation rejected');
            expect((await readPermissionListMetadata(type, root.resourceId, session(viewer))).values)
                .toEqual({title: 'Normalized title', description: 'Private root description'});
            expect((await savePermissionListMetadata(type, root.resourceId, {description: ''}, baseline.editToken, session(viewer))).values)
                .toEqual({title: 'Normalized title', description: null});

            // Losing ordinary Read removes the editor even when both mutation Uses remain present.
            await write(root, target, [{capability: 'resource.read', responsibility: 'use', value: 'deny'}]);
            await expect(readPermissionListMetadata(type, root.resourceId, session(viewer))).rejects.toMatchObject({code: 'FORBIDDEN'});
            await expect(savePermissionListMetadata(type, root.resourceId, {title: 'Forbidden after Read loss'}, saved.editToken, session(viewer)))
                .rejects.toMatchObject({code: 'FORBIDDEN'});
        })());

    /**
     * Compare registered and unregistered readers of actual linked Packing items with duplicate assignments and equal hidden names.
     * Occupancy counts retain every assignment while hidden roster counts deduplicate Profiles and only
     * the viewer's visible identity is returned. Required-by-all rows omit their participant roster, the
     * actual generated page omits controls/private context, and a named same-pair Event grant later admits the helper.
     */
    it('admits linked Packing contents only for qualified recipients and keeps hidden roster identities out of the payload', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const outsider = await persistIntegrationProfile();
        const hiddenA = await persistIntegrationProfile({name: 'Same hidden name'});
        const hiddenB = await persistIntegrationProfile({name: 'Same hidden name'});
        const event = await resource('event', owner);
        const root = await resource('packing', owner, event.resourceId);
        await write(event, {kind: 'audience', audience: 'profile'}, [reading]);
        await AppDataSource.getRepository(PermissionAcceptance).save({...root, capability: reading.capability, responsibility: reading.responsibility});
        await AppDataSource.getRepository(EventRegistration).save({event: {id: event.resourceId}, profile: {id: viewer.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});

        // Item ownership supplies no Packing-wide participant shortcut. Duplicate assignments and equal names
        // remain distinct occupancy rows but only two distinct hidden Profiles in this exact item roster.
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: root.resourceId},
            profile: {id: viewer.id}, title: 'Visible item title', description: 'Visible item description', maxAssignees: 1});
        await AppDataSource.getRepository(PackingAssignment).save([viewer, hiddenA, hiddenB, hiddenB].map(profile =>
            ({entity: {id: root.resourceId}, item: {id: item.id}, profile: {id: profile.id}})));
        const everyone = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: root.resourceId},
            profile: {id: owner.id}, title: 'Everyone item', requiredByAll: true, maxAssignees: 5, pos: 1});
        await AppDataSource.getRepository(PackingAssignment).save({entity: {id: root.resourceId}, item: {id: everyone.id}, profile: {id: hiddenA.id}});

        // Compare the unqualified helper with the real registrant before inspecting occupancy and permitted local identities.
        await expect(readPermissionListContent('packing', root.resourceId, session(outsider))).rejects.toMatchObject({status: 403});
        const content = await readPermissionListContent('packing', root.resourceId, session(viewer));
        expect(Object.hasOwn(content, 'description')).toBe(false);
        expect(content.counters).toEqual({open: 0, empty: 0});
        const visible = content.items.find(row => row.id === item.id)!;
        expect(visible).toMatchObject({title: item.title, description: item.description, assignedCount: 4, selfAssigned: true,
            participants: {rows: [{profileId: viewer.id, name: viewer.name, role: 'assignee'}], hiddenCount: 2}});
        expect(Object.hasOwn(content.items.find(row => row.id === everyone.id)!, 'participants')).toBe(false);
        const payload = JSON.stringify(content);
        for (const secret of [hiddenA.id, hiddenB.id, hiddenA.name, hiddenA.user!.email, 'Private root description']) {
            expect(payload).not.toContain(secret);
        }

        // The actual generated page representation preserves those same omissions and has no invented command context.
        const ordinaryView = await readPermissionListView('packing', root.resourceId, session(viewer));
        expect(contractValidator('PackingListView')(ordinaryView)).toBe(true);
        expect(ordinaryView.items.find(row => row.id === item.id)).toMatchObject({assignedCount: 4,
            assignees: [{name: viewer.name}], hiddenParticipantCount: 2});
        expect(Object.hasOwn(ordinaryView.items.find(row => row.id === everyone.id)!, 'assignees')).toBe(false);
        for (const field of ['description', 'capabilities', 'orderToken', 'currentEventId', 'inheritedArchived']) {
            expect(Object.hasOwn(ordinaryView, field)).toBe(false);
        }
        expect(JSON.stringify(ordinaryView)).not.toContain('assignmentId');
        expect(JSON.stringify(ordinaryView)).not.toContain('editToken');

        // A named same-pair Event grant admits the unregistered helper without opening the hidden roster.
        await write(event, {kind: 'personal', profileId: outsider.id}, [reading]);
        expect((await readPermissionListContent('packing', root.resourceId, session(outsider))).items).toHaveLength(2);
    }));

    /**
     * Read one actual ride as passenger, driver and unrelated explicitly admitted viewer while parent Event Read is denied.
     * A passenger sees the real driver and self; the driver sees actual passenger rows, including duplicates;
     * the unrelated viewer sees only occupancy and hidden counts. Source and generated views must omit
     * private peer identity, unauthorized driver name and protected parent/control fields.
     */
    it('uses actual Drivers counterpart relationships without exposing peer passengers or a private parent', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const driver = await persistIntegrationProfile({name: 'Actual driver'});
        const passenger = await persistIntegrationProfile({name: 'Actual passenger'});
        const peer = await persistIntegrationProfile({name: 'Private peer'});
        const outsider = await persistIntegrationProfile();
        const event = await resource('event', owner);
        const root = await resource('drivers', owner, event.resourceId);
        await write(event, {kind: 'audience', audience: 'profile'}, [{...reading, value: 'deny'}]);
        for (const profile of [driver, passenger, outsider]) await write(root, {kind: 'personal', profileId: profile.id}, [reading]);
        const offer = await AppDataSource.getRepository(DriversItem).save({id: randomUUID(), entity: {id: root.resourceId}, profile: {id: driver.id},
            title: 'Stored offer title', description: 'Offer logistics', maxAssignees: 2});
        await AppDataSource.getRepository(DriversAssignment).save([passenger, peer, peer].map(profile =>
            ({entity: {id: root.resourceId}, item: {id: offer.id}, profile: {id: profile.id}})));

        // Read the same offer as passenger, driver and unrelated viewer; each roster follows its actual counterpart relationship.
        const passengerView = await readPermissionListContent('drivers', root.resourceId, session(passenger));
        expect(passengerView.items[0]).toMatchObject({title: 'Stored offer title', assignedCount: 3, selfAssigned: true,
            participants: {rows: [{profileId: driver.id, name: driver.name, role: 'driver'},
                {profileId: passenger.id, name: passenger.name, role: 'passenger'}], hiddenCount: 1}});
        const payload = JSON.stringify(passengerView);
        expect(payload).not.toContain(peer.id);
        expect(payload).not.toContain(peer.name);
        expect(Object.hasOwn(passengerView, 'eventId')).toBe(false);
        expect(Object.hasOwn(passengerView.counters, 'participants')).toBe(false);
        const driverView = await readPermissionListContent('drivers', root.resourceId, session(driver));
        expect(driverView.items[0]!.participants).toMatchObject({hiddenCount: 0});
        expect(driverView.items[0]!.participants!.rows.map(row => row.profileId)).toEqual([driver.id, passenger.id, peer.id, peer.id]);
        const outsiderView = await readPermissionListContent('drivers', root.resourceId, session(outsider));
        expect(outsiderView.items[0]!.participants).toEqual({rows: [], hiddenCount: 3});
        expect(outsiderView.counters).toEqual({open: 0, empty: 0});

        // Validate the real Drivers view after filtering identity, retaining capacity while omitting private parent and control fields.
        const ordinaryView = await readPermissionListView('drivers', root.resourceId, session(outsider));
        expect(contractValidator('DriversListView')(ordinaryView)).toBe(true);
        expect(ordinaryView.items[0]).toMatchObject({assignedCount: 3, assignees: [], hiddenParticipantCount: 3});
        expect(Object.hasOwn(ordinaryView.items[0]!, 'driverName')).toBe(false);
        expect(Object.hasOwn(ordinaryView, 'currentEventId')).toBe(false);
        expect(Object.hasOwn(ordinaryView, 'inheritedArchived')).toBe(false);
        expect(Object.hasOwn(ordinaryView, 'capabilities')).toBe(false);
        expect(JSON.stringify(ordinaryView)).not.toContain(peer.name);
    }));

    /**
     * Prepare actual Packing command controls from independent current grants and saved ownership.
     * Own-item authoring survives denial of the ordinary alternative but never grants ordering,
     * Everyone flags or individual coordination. A later own-item denial leaves independently
     * allowed capacity editing intact; hidden assignments never acquire response handles.
     */
    it('prepares finite Packing own-item alternatives without broadening flags, ordering or participant handles', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const hidden = await persistIntegrationProfile({name: 'Private Packing assignee'});
        const root = await resource('packing', owner);
        const target: PermissionHeaderTarget = {kind: 'personal', profileId: viewer.id};
        await write(root, target, [reading,
            {capability: 'items.own.manage', responsibility: 'use', value: 'allow'},
            {capability: 'items.title.edit', responsibility: 'use', value: 'deny'},
            {capability: 'packing.requiredByAll.edit', responsibility: 'use', value: 'deny'},
            {capability: 'packing.items.order', responsibility: 'use', value: 'deny'}]);
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: root.resourceId},
            profile: {id: viewer.id}, title: 'Owned Packing item', maxAssignees: 3});
        const other = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: root.resourceId},
            profile: {id: owner.id}, title: 'Another item', pos: 1});
        const assignments = await AppDataSource.getRepository(PackingAssignment).save([viewer, hidden].map(profile =>
            ({entity: {id: root.resourceId}, item: {id: item.id}, profile: {id: profile.id}})));

        // The independently valid own route supplies finite fields/removal despite ordinary title Deny.
        const view = await readPermissionListActionView('packing', root.resourceId, session(viewer));
        expect(contractValidator('PackingListView')(view)).toBe(true);
        expect(view.capabilities).toMatchObject({reorder: false, selfAssign: false});
        expect(view.items.find(row => row.id === item.id)!.capabilities).toEqual({showTitleEdit: true,
            showCapacityEdit: true, editTitle: true, editDescription: true, editCapacity: true,
            editRequired: false, removeItem: true, removeAssignments: false});
        expect(view.items.find(row => row.id === other.id)!.capabilities).toMatchObject({editTitle: false, removeItem: false});
        expect(view.items.find(row => row.id === item.id)!.assignees).toEqual([{name: viewer.name, assignmentId: null}]);
        expect(JSON.stringify(view)).not.toContain(hidden.name);
        expect(JSON.stringify(view)).not.toContain(`"assignmentId":"${assignments[1]!.id}"`);

        // Revoking the own alternative cannot cancel a separately allowed ordinary capacity action.
        await write(root, target, [{capability: 'items.own.manage', responsibility: 'use', value: 'deny'},
            {capability: 'packing.items.capacity', responsibility: 'use', value: 'allow'}]);
        const current = await readPermissionListActionView('packing', root.resourceId, session(viewer));
        expect(current.items.find(row => row.id === item.id)!.capabilities).toMatchObject({editTitle: false,
            editCapacity: true, removeItem: false, editRequired: false});
    }));

    /**
     * Keep Drivers passenger coordination distinct from own-item authoring and local roster permission.
     * An actual offer owner with the specialized grant receives handles for their visible passengers,
     * including duplicates, while another offer remains unmanageable. Revocation removes every handle
     * without hiding the source-guaranteed driver/passenger counterpart information.
     */
    it('prepares Drivers own-offer removal only for actual saved offers and current authority', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const passenger = await persistIntegrationProfile({name: 'Actual passenger'});
        const root = await resource('drivers', owner);
        const target: PermissionHeaderTarget = {kind: 'personal', profileId: viewer.id};
        await write(root, target, [reading,
            {capability: 'drivers.assignments.ownOffers.manage', responsibility: 'use', value: 'allow'}]);
        const offer = await AppDataSource.getRepository(DriversItem).save({id: randomUUID(), entity: {id: root.resourceId},
            profile: {id: viewer.id}, title: 'Actual owned offer', maxAssignees: 3});
        const other = await AppDataSource.getRepository(DriversItem).save({id: randomUUID(), entity: {id: root.resourceId},
            profile: {id: owner.id}, title: 'Other offer', pos: 1});
        const assignments = await AppDataSource.getRepository(DriversAssignment).save([passenger, passenger].map(profile =>
            ({entity: {id: root.resourceId}, item: {id: offer.id}, profile: {id: profile.id}})));

        // Actual own-offer coordination exposes only this offer's currently visible passenger handles.
        const view = await readPermissionListActionView('drivers', root.resourceId, session(viewer));
        expect(contractValidator('DriversListView')(view)).toBe(true);
        expect(view.items.find(row => row.id === offer.id)!.capabilities).toMatchObject({removeAssignments: true,
            editTitle: false, removeItem: false});
        expect(view.items.find(row => row.id === other.id)!.capabilities).toMatchObject({removeAssignments: false});
        expect(view.items.find(row => row.id === offer.id)!.assignees).toEqual(assignments.map(assignment =>
            ({name: passenger.name, assignmentId: String(assignment.id)})));

        // Source relationships remain readable after coordination authority is revoked, without writable handles.
        await write(root, target, [{capability: 'drivers.assignments.ownOffers.manage', responsibility: 'use', value: 'deny'}]);
        const current = await readPermissionListActionView('drivers', root.resourceId, session(viewer));
        expect(current.items.find(row => row.id === offer.id)!.capabilities).toMatchObject({removeAssignments: false});
        expect(current.items.find(row => row.id === offer.id)!.assignees).toEqual([
            {name: passenger.name, assignmentId: null}, {name: passenger.name, assignmentId: null}]);
    }));

    /**
     * Execute both finite list families through their prepared normalized command and actual membership writers.
     * Current Read/self-contribution authorizes joining and leaving; denial cannot become an unconditional
     * release. Existing capacity/idempotence and duplicate-removal behavior remains, and fallible reply
     * preparation must roll back the write before this source transaction completes.
     */
    it.each(['packing', 'drivers'] as const)('guards normalized %s membership and prepares replies before commit', type =>
        withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const root = await resource(type, owner);
            const target: PermissionHeaderTarget = {kind: 'personal', profileId: viewer.id};
            const self: PermissionCell = {capability: 'self.contribute', responsibility: 'use', value: 'allow'};
            await write(root, target, [reading, self]);
            const item = type === 'packing'
                ? await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: root.resourceId},
                    profile: {id: owner.id}, title: 'Actual Packing item', maxAssignees: 1})
                : await AppDataSource.getRepository(DriversItem).save({id: randomUUID(), entity: {id: root.resourceId},
                    profile: {id: owner.id}, title: 'Actual Drivers offer', maxAssignees: 1});

            // Joining and an idempotent retry use the real capacity/idempotence owner on the held manager.
            expect(await setPermissionListSelfAssignment(type, root.resourceId, item.id, true, session(viewer)))
                .toMatchObject({selfAssigned: true, assignedCount: 1});
            expect(await setPermissionListSelfAssignment(type, root.resourceId, item.id, true, session(viewer)))
                .toMatchObject({selfAssigned: true, assignedCount: 1});

            // A reply that cannot be prepared is still a transaction rejection, so the assignment survives.
            await expect(setPermissionListSelfAssignment(type, root.resourceId, item.id, false, session(viewer),

                /** Reject this proposed receipt before commit to exercise membership rollback. */
                () => { throw new Error('Prepared membership receipt rejected'); }))
                .rejects.toThrow('Prepared membership receipt rejected');
            expect((await readPermissionListContent(type, root.resourceId, session(viewer))).items[0])
                .toMatchObject({selfAssigned: true, assignedCount: 1});

            // Neither removing the action nor removing ordinary Read permits a privileged release shortcut.
            await write(root, target, [{...self, value: 'deny'}]);
            await expect(setPermissionListSelfAssignment(type, root.resourceId, item.id, false, session(viewer)))
                .rejects.toMatchObject({code: 'FORBIDDEN'});
            await write(root, target, [self, {...reading, value: 'deny'}]);
            await expect(setPermissionListSelfAssignment(type, root.resourceId, item.id, false, session(viewer)))
                .rejects.toMatchObject({code: 'FORBIDDEN'});

            // Restoring current required grants enables the actual saved release, with no counter or replay.
            await write(root, target, [reading]);
            expect(await setPermissionListSelfAssignment(type, root.resourceId, item.id, false, session(viewer)))
                .toMatchObject({selfAssigned: false, assignedCount: 0});
        })());

    /**
     * Keep a self-contribution remedy bound to actual saved offer ownership despite broader ordinary Remove.
     * A changed owner or foreign offer must refuse under the original item lock; the generic command still
     * supports its separately authorized nonowned path. Preparation failure restores native dependants,
     * and successful own-offer removal needs no separate participant-information grant.
     */
    it('keeps own Drivers offer removal source-bound while retaining generic whole-item removal', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const passenger = await persistIntegrationProfile();
        const root = await resource('drivers', owner);
        await write(root, {kind: 'personal', profileId: viewer.id}, [reading,
            {capability: 'items.remove', responsibility: 'use', value: 'allow'}]);
        const own = await AppDataSource.getRepository(DriversItem).save({id: randomUUID(), entity: {id: root.resourceId},
            profile: {id: viewer.id}, title: 'Actual owned offer'});
        const foreign = await AppDataSource.getRepository(DriversItem).save({id: randomUUID(), entity: {id: root.resourceId},
            profile: {id: owner.id}, title: 'Separately removable foreign offer'});
        await AppDataSource.getRepository(DriversAssignment).save({entity: {id: root.resourceId}, item: {id: own.id}, profile: {id: passenger.id}});

        // Broad Remove cannot turn this exact self-source entry into a command against another person's offer.
        await expect(deletePermissionOwnDriversOffer(root.resourceId, foreign.id, session(viewer))).rejects.toMatchObject({code: 'FORBIDDEN'});
        await AppDataSource.getRepository(DriversItem).update(own.id, {profile: {id: owner.id}});
        await expect(deletePermissionOwnDriversOffer(root.resourceId, own.id, session(viewer))).rejects.toMatchObject({code: 'FORBIDDEN'});
        expect(await AppDataSource.getRepository(DriversAssignment).countBy({item: {id: own.id}})).toBe(1);
        expect(await deletePermissionListItem('drivers', root.resourceId, foreign.id, session(viewer))).toEqual({changed: true});
        await AppDataSource.getRepository(DriversItem).update(own.id, {profile: {id: viewer.id}});

        // The shared native deletion and synchronous receipt retain one rollback boundary for all actual dependants.
        await expect(deletePermissionOwnDriversOffer(root.resourceId, own.id, session(viewer),

            /** Refuse this exact self-source receipt before its item and passenger cascade commits. */
            () => { throw new Error('Own offer receipt rejected'); })).rejects.toThrow('Own offer receipt rejected');
        expect(await AppDataSource.getRepository(DriversItem).findOneBy({id: own.id})).not.toBeNull();
        expect(await AppDataSource.getRepository(DriversAssignment).countBy({item: {id: own.id}})).toBe(1);
        expect(await deletePermissionOwnDriversOffer(root.resourceId, own.id, session(viewer))).toEqual({changed: true});
        expect(await AppDataSource.getRepository(DriversAssignment).countBy({item: {id: own.id}})).toBe(0);
        expect(await AppDataSource.getRepository(Profile).findOneBy({id: passenger.id})).not.toBeNull();
    }));

    /**
     * Exercise sparse normalized item writes against the same real writer used by existing controllers.
     * Own-item edits use current saved ownership, stale same-field baselines reject, a preparation
     * failure rolls back and a mixed unauthorized patch remains wholly unsaved. Independent capacity
     * authority survives own-item revocation while saved assignments survive capacity reduction.
     */
    it.each(['packing', 'drivers'] as const)('guards normalized %s sparse item writes and retains assignments', type =>
        withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const root = await resource(type, owner);
            const target: PermissionHeaderTarget = {kind: 'personal', profileId: viewer.id};
            await write(root, target, [reading,
                {capability: 'items.own.manage', responsibility: 'use', value: 'allow'}]);
            const item = type === 'packing'
                ? await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: root.resourceId},
                    profile: {id: viewer.id}, title: 'Original title', description: 'Original logistics', maxAssignees: 3})
                : await AppDataSource.getRepository(DriversItem).save({id: randomUUID(), entity: {id: root.resourceId},
                    profile: {id: viewer.id}, title: 'Original title', description: 'Original logistics', maxAssignees: 3});
            if (type === 'packing') await AppDataSource.getRepository(PackingAssignment).save([viewer, owner].map(profile =>
                ({entity: {id: root.resourceId}, item: {id: item.id}, profile: {id: profile.id}})));
            else await AppDataSource.getRepository(DriversAssignment).save([viewer, owner].map(profile =>
                ({entity: {id: root.resourceId}, item: {id: item.id}, profile: {id: profile.id}})));
            const baseline = await readPermissionListActionView(type, root.resourceId, session(viewer));
            const editToken = baseline.items[0]!.editToken;

            // Same saved ownership supplies the finite title edit, then its old title comparison becomes stale.
            expect(await patchPermissionListItem(type, root.resourceId, item.id, {title: 'Saved title'}, editToken, session(viewer)))
                .toEqual({changed: true});
            await expect(patchPermissionListItem(type, root.resourceId, item.id, {title: 'Stale title'}, editToken, session(viewer)))
                .rejects.toMatchObject({status: 412});

            // A different unchanged field retains its baseline, but rejected preparation rolls that write back.
            await expect(patchPermissionListItem(type, root.resourceId, item.id, {description: 'Uncommitted text'}, editToken, session(viewer),

                /** Reject this prepared sparse-edit receipt before its enclosing transaction commits. */
                () => { throw new Error('Prepared item receipt rejected'); }))
                .rejects.toThrow('Prepared item receipt rejected');

            // Current ordinary capacity authority remains independent of the now denied ownership alternative.
            await write(root, target, [{capability: 'items.own.manage', responsibility: 'use', value: 'deny'},
                {capability: type === 'packing' ? 'packing.items.capacity' : 'drivers.items.capacity', responsibility: 'use', value: 'allow'}]);
            await expect(patchPermissionListItem(type, root.resourceId, item.id, {title: 'Forbidden title', maxAssignees: 1}, editToken, session(viewer)))
                .rejects.toMatchObject({code: 'FORBIDDEN'});
            expect((await readPermissionListContent(type, root.resourceId, session(viewer))).items[0]!.maxAssignees).toBe(3);
            expect(await patchPermissionListItem(type, root.resourceId, item.id, {maxAssignees: 1}, editToken, session(viewer)))
                .toEqual({changed: true});
            expect((await readPermissionListContent(type, root.resourceId, session(viewer))).items[0])
                .toMatchObject({title: 'Saved title', description: 'Original logistics', maxAssignees: 1, assignedCount: 2});
        })());

    /**
     * Keep finite whole-item authoring independent from collection ordering in both actual list families.
     * Owning all items supplies no ordering grant. Whole deletion retains dependent cascades without
     * requiring participant Read, and both new operations roll back if receipt preparation rejects.
     * Full-order comparison detects stale/partial sets and captured input cannot change while awaiting locks.
     */
    it.each(['packing', 'drivers'] as const)('separates normalized %s whole-item removal from complete ordering', type =>
        withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const hidden = await persistIntegrationProfile({name: 'Private saved assignment'});
            const root = await resource(type, owner);
            const target: PermissionHeaderTarget = {kind: 'personal', profileId: viewer.id};
            await write(root, target, [reading,
                {capability: 'items.own.manage', responsibility: 'use', value: 'allow'}]);
            const first = type === 'packing'
                ? await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: root.resourceId},
                    profile: {id: viewer.id}, title: 'First owned item', pos: 0})
                : await AppDataSource.getRepository(DriversItem).save({id: randomUUID(), entity: {id: root.resourceId},
                    profile: {id: viewer.id}, title: 'First owned offer', pos: 0});
            const second = type === 'packing'
                ? await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: root.resourceId},
                    profile: {id: viewer.id}, title: 'Second owned item', pos: 1})
                : await AppDataSource.getRepository(DriversItem).save({id: randomUUID(), entity: {id: root.resourceId},
                    profile: {id: viewer.id}, title: 'Second owned offer', pos: 1});
            if (type === 'packing') await AppDataSource.getRepository(PackingAssignment).save(
                {entity: {id: root.resourceId}, item: {id: first.id}, profile: {id: hidden.id}});
            else await AppDataSource.getRepository(DriversAssignment).save(
                {entity: {id: root.resourceId}, item: {id: first.id}, profile: {id: hidden.id}});
            const baseline = await readPermissionListActionView(type, root.resourceId, session(viewer));
            expect(baseline.capabilities.reorder).toBe(false);
            if (type === 'packing') expect(JSON.stringify(baseline)).not.toContain(hidden.name);

            // Owning every saved item is not collection authority, and a failed delete receipt restores dependants.
            await expect(reorderPermissionListItems(type, root.resourceId, {itemIds: [second.id, first.id]}, baseline.orderToken, session(viewer)))
                .rejects.toMatchObject({code: 'FORBIDDEN'});
            await expect(deletePermissionListItem(type, root.resourceId, first.id, session(viewer),

                /** Reject whole deletion's prepared reply before item/assignment cascades commit. */
                () => { throw new Error('Prepared deletion receipt rejected'); }))
                .rejects.toThrow('Prepared deletion receipt rejected');
            expect((await readPermissionListContent(type, root.resourceId, session(viewer))).items.find(item => item.id === first.id))
                .toMatchObject({assignedCount: 1});

            // The explicit order grant admits a captured complete set, retaining its original native dispatch.
            await write(root, target, [{capability: type === 'packing' ? 'packing.items.order' : 'drivers.items.order',
                responsibility: 'use', value: 'allow'}]);
            await expect(reorderPermissionListItems(type, root.resourceId, {itemIds: [second.id, first.id]}, baseline.orderToken, session(viewer),

                /** Reject order's prepared reply before saved positions commit. */
                () => { throw new Error('Prepared order receipt rejected'); }))
                .rejects.toThrow('Prepared order receipt rejected');
            const desired = [second.id, first.id];
            const pending = reorderPermissionListItems(type, root.resourceId, {itemIds: desired}, baseline.orderToken, session(viewer));
            desired.reverse();
            expect(await pending).toEqual({changed: true});
            const current = await readPermissionListActionView(type, root.resourceId, session(viewer));
            expect(current.items.map(item => item.id)).toEqual([second.id, first.id]);
            await expect(reorderPermissionListItems(type, root.resourceId, {itemIds: [first.id, second.id]}, baseline.orderToken, session(viewer)))
                .rejects.toMatchObject({status: 412});
            await expect(reorderPermissionListItems(type, root.resourceId, {itemIds: [second.id]}, current.orderToken, session(viewer)))
                .rejects.toMatchObject({code: 'RESOURCE_CONFLICT'});

            // Whole removal needs no extra roster grant and the original database cascade removes saved assignments.
            expect(await deletePermissionListItem(type, root.resourceId, first.id, session(viewer))).toEqual({changed: true});
            expect((await readPermissionListContent(type, root.resourceId, session(viewer))).items.map(item => item.id)).toEqual([second.id]);
            const remaining = type === 'packing'
                ? await AppDataSource.getRepository(PackingAssignment).countBy({item: {id: first.id}})
                : await AppDataSource.getRepository(DriversAssignment).countBy({item: {id: first.id}});
            expect(remaining).toBe(0);
        })());

    /**
     * Exercise complete Add independently of later item editing, and distinguish finite passenger coordination.
     * Packing initial true needs its genuine flag authority, while normal initial fields need only Add.
     * Saved creator attribution and captured payload survive waiting. Own-item authoring never permits
     * per-person removal; actual Drivers own-offer coordination or common authority does, within exact root
     * root/item scope without additional target Profile qualification. Receipt rejection rolls writes back.
     */
    it.each(['packing', 'drivers'] as const)('guards normalized %s Add and finite individual removal', type =>
        withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const root = await resource(type, owner);
            const target: PermissionHeaderTarget = {kind: 'personal', profileId: viewer.id};
            await write(root, target, [reading, {capability: 'items.add', responsibility: 'use', value: 'allow'}]);
            if (type === 'packing') {

                // The complete initial payload does not let Add or creator attribution bypass the special flag.
                await expect(createPermissionListItem('packing', root.resourceId, {title: 'Forbidden initial flag',
                    description: null, maxAssignees: 3, requiredByAll: true}, session(viewer)))
                    .rejects.toMatchObject({code: 'FORBIDDEN'});
                expect((await readPermissionListContent(type, root.resourceId, session(viewer))).items).toEqual([]);
            }
            const initial = type === 'packing'
                ? {title: 'Captured new item', description: 'Initial logistics', maxAssignees: 3, requiredByAll: false}
                : {title: 'Captured new offer', description: 'Initial logistics', maxAssignees: 3};

            // Add needs no later title/description/capacity authority, and a rejected receipt creates no record.
            await expect(createPermissionListItem(type, root.resourceId, initial, session(viewer),

                /** Reject creation's prepared reply before its new row can commit. */
                () => { throw new Error('Prepared creation receipt rejected'); }))
                .rejects.toThrow('Prepared creation receipt rejected');
            expect((await readPermissionListContent(type, root.resourceId, session(viewer))).items).toEqual([]);
            const title = initial.title;
            const pending = createPermissionListItem(type, root.resourceId, initial, session(viewer));
            initial.title = 'Retargeted caller draft';
            const created = await pending;
            const view = await readPermissionListActionView(type, root.resourceId, session(viewer));
            expect(view.items[0]!.capabilities).toMatchObject({editTitle: false, editDescription: false, editCapacity: false});
            expect((await readPermissionListContent(type, root.resourceId, session(viewer))).items[0]).toMatchObject({id: created.id, title});
            const assignment = type === 'packing'
                ? await AppDataSource.getRepository(PackingAssignment).save(
                    {entity: {id: root.resourceId}, item: {id: created.id}, profile: {id: owner.id}})
                : await AppDataSource.getRepository(DriversAssignment).save(
                    {entity: {id: root.resourceId}, item: {id: created.id}, profile: {id: owner.id}});
            await write(root, target, [{capability: 'items.own.manage', responsibility: 'use', value: 'allow'}]);

            // Owning/authoring the item supplies no individual removal, and malformed raw handles retain the old parser.
            await expect(deletePermissionListAssignment(type, root.resourceId, String(assignment.id), session(viewer)))
                .rejects.toMatchObject({code: 'FORBIDDEN'});
            await expect(deletePermissionListAssignment(type, root.resourceId, `0${assignment.id}`, session(viewer)))
                .rejects.toMatchObject({code: 'VALIDATION_FAILED'});
            await write(root, target, [{capability: type === 'packing' ? 'assignments.others.manage' : 'drivers.assignments.ownOffers.manage',
                responsibility: 'use', value: 'allow'}]);

            // Missing, stale and nonowned handles share the same refusal and cannot disclose another person's membership.
            await expect(deletePermissionListAssignment(type, root.resourceId, String(assignment.id + 100_000), session(viewer)))
                .rejects.toMatchObject({status: 403, code: 'FORBIDDEN'});
            if (type === 'drivers') {
                const other = await AppDataSource.getRepository(DriversItem).save({id: randomUUID(), entity: {id: root.resourceId},
                    profile: {id: owner.id}, title: 'Nonowned offer', pos: 5});
                const foreign = await AppDataSource.getRepository(DriversAssignment).save(
                    {entity: {id: root.resourceId}, item: {id: other.id}, profile: {id: owner.id}});
                await expect(deletePermissionListAssignment(type, root.resourceId, String(foreign.id), session(viewer)))
                    .rejects.toMatchObject({status: 403, code: 'FORBIDDEN'});
                expect(await AppDataSource.getRepository(DriversAssignment).countBy({id: foreign.id})).toBe(1);
            }
            const departed = await persistIntegrationProfile();
            const stale = type === 'packing'
                ? await AppDataSource.getRepository(PackingAssignment).save(
                    {entity: {id: root.resourceId}, item: {id: created.id}, profile: {id: departed.id}})
                : await AppDataSource.getRepository(DriversAssignment).save(
                    {entity: {id: root.resourceId}, item: {id: created.id}, profile: {id: departed.id}});
            await AppDataSource.getRepository(Profile).delete(departed.id);
            await expect(deletePermissionListAssignment(type, root.resourceId, String(stale.id), session(viewer)))
                .rejects.toMatchObject({status: 403, code: 'FORBIDDEN'});

            // Current finite coordination is rechecked, and preparation still precedes the actual removal commit.
            await expect(deletePermissionListAssignment(type, root.resourceId, String(assignment.id), session(viewer),

                /** Reject individual removal's prepared reply while its assignment can still roll back. */
                () => { throw new Error('Prepared removal receipt rejected'); }))
                .rejects.toThrow('Prepared removal receipt rejected');
            expect((await readPermissionListContent(type, root.resourceId, session(viewer))).items[0]!.assignedCount).toBe(1);
            expect(await deletePermissionListAssignment(type, root.resourceId, String(assignment.id), session(viewer))).toEqual({changed: true});
            expect((await readPermissionListContent(type, root.resourceId, session(viewer))).items[0]!.assignedCount).toBe(0);
        })());

    /**
     * Give the viewer ordinary Read and description editing while explicitly denying description disclosure.
     * Metadata and list projection must omit the protected field, and the dedicated reader must refuse.
     * Grant description Read, persist a null description and retain that admitted empty value explicitly;
     * finally revoke ordinary Read to prove a specialized information grant cannot replace entry authority.
     */
    it('omits denied root descriptions and distinguishes admitted empty values from missing information', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const root = await resource('packing', owner);
        const target = {kind: 'personal' as const, profileId: viewer.id};
        await write(root, target, [reading, {...descriptions, value: 'deny'},
            {capability: 'resource.description.edit', responsibility: 'use', value: 'allow'}]);

        // Description editing does not disclose prose: content and metadata omit it while the dedicated reader rejects.
        expect(Object.hasOwn(await readPermissionListContent('packing', root.resourceId, session(viewer)), 'description')).toBe(false);
        const request = {resource: root, session: session(viewer)};
        expect(await readPermissionRootMetadata(request)).toEqual({resource: root, title: 'packing content'});
        await expect(readPermissionDescription(request)).rejects.toMatchObject({status: 403});

        // Grant description Read explicitly and distinguish its saved nonempty value from a later admitted null.
        await write(root, target, [descriptions]);
        expect(await readPermissionDescription(request)).toEqual({description: 'Private root description'});
        expect((await readPermissionListContent('packing', root.resourceId, session(viewer))).description).toBe('Private root description');
        await getRootRepository(AppDataSource.manager, 'packing').update(root.resourceId, {description: null});
        const empty = await readPermissionListContent('packing', root.resourceId, session(viewer));
        expect(Object.hasOwn(empty, 'description')).toBe(true);
        expect(empty.description).toBeNull();
        expect(await readPermissionDescription(request)).toEqual({description: null});

        // Revoke ordinary root entry after allowing description disclosure; specialized Read alone cannot admit the dedicated reader.
        await write(root, target, [{...reading, value: 'deny'}]);
        await expect(readPermissionDescription(request)).rejects.toMatchObject({status: 403});
    }));

    /**
     * Persist a real Activity text field and grant the viewer ordinary Read plus text editing/management.
     * Those powers must not disclose even field metadata until independent shared-text Read is granted.
     * A second actor holding only shared-text Read still fails ordinary resource entry, preserving both gates.
     */
    it('withholds all Activity shared-text metadata without its independent Read, including from text authors', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const outsider = await persistIntegrationProfile();
        const root = await resource('activity', owner);
        const field = await AppDataSource.getRepository(ActivityPlanTextField).save({id: randomUUID(), entity: {id: root.resourceId},
            title: 'Private field title', text: 'Full private field contents'});
        const target = {kind: 'personal' as const, profileId: viewer.id};
        await write(root, target, [reading,
            {capability: 'activity.sharedText.edit', responsibility: 'use', value: 'allow'},
            {capability: 'activity.sharedText.manage', responsibility: 'use', value: 'allow'}]);

        // Keep edit/manage powers separate from text disclosure, then add shared-text Read and challenge an actor lacking entry.
        expect(await readPermissionActivityText(root.resourceId, session(viewer))).toEqual({});
        await write(root, target, [{capability: 'activity.sharedText.read', responsibility: 'use', value: 'allow'}]);
        expect(await readPermissionActivityText(root.resourceId, session(viewer)))
            .toEqual({textFields: [{id: field.id, title: field.title, text: field.text}]});
        await write(root, {kind: 'personal', profileId: outsider.id}, [{capability: 'activity.sharedText.read', responsibility: 'use', value: 'allow'}]);
        await expect(readPermissionActivityText(root.resourceId, session(outsider))).rejects.toMatchObject({status: 403});
    }));

    /**
     * Use two real registrations with different saved dietary details to compare own, contact-only and complete-summary projections.
     * Ordinary Event Read retains the viewer's registration and safe fullness without exposing hidden people
     * or exact counts. Contacts add names/emails independently from attendance/dietary; complete summaries
     * use all admitted source rows. Export additionally requires directory authority and still omits denied specialized families.
     */
    it('separates Event contextual identities and complete information families from directory and export grants', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const hidden = await persistIntegrationProfile({name: 'Private Event participant'});
        const event = await resource('event', owner);
        const target = {kind: 'personal' as const, profileId: viewer.id};
        await write(event, target, [reading]);
        const registrations = await AppDataSource.getRepository(EventRegistration).save([viewer, hidden].map(profile =>
            ({event: {id: event.resourceId}, profile: {id: profile.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-02'})));
        await AppDataSource.getRepository(EventRegistrationDietary).save([
            {registration: {id: registrations[0]!.id}, choice: 'MEAT'},
            {registration: {id: registrations[1]!.id}, choice: 'MEAT'},
            {registration: {id: registrations[1]!.id}, choice: 'FISH'},
            {registration: {id: registrations[1]!.id}, choice: 'ALLERGIES', additionalInfo: 'nuts; nuts; sesame'},
            {registration: {id: registrations[1]!.id}, choice: 'COMMENT', additionalInfo: 'Saved private food note'},
        ]);

        // Observe retained own attendance and diet while another saved participant and complete summaries remain protected.
        const own = await readPermissionEventInformation(event.resourceId, session(viewer));
        expect(own.participants).toMatchObject({hiddenCount: 1, rows: [{profileId: viewer.id,
            attendance: {arrivalDate: '2027-06-01', departureDate: '2027-06-02'}, dietaryChoices: [{choice: 'MEAT', additionalInfo: null}]}]});
        expect(Object.hasOwn(own, 'dateTotals')).toBe(false);
        expect(Object.hasOwn(own, 'dietary')).toBe(false);
        expect(JSON.stringify(own)).not.toContain(hidden.name);

        // The actual roster wire owner keeps own attendance/dietary while denied contacts, summaries and other identities stay absent.
        const ownRoster = await readPermissionEventParticipantsView(event.resourceId, session(viewer));
        expect(contractValidator('EventParticipants')(ownRoster)).toBe(true);
        expect(ownRoster.participants).toEqual([{id: String(registrations[0]!.id), profileId: viewer.id, name: viewer.name,
            arrivalDate: '2027-06-01', departureDate: '2027-06-02', dietary: [{choice: 'MEAT', additionalInfo: null}]}]);
        expect(ownRoster.hiddenParticipantCount).toBe(1);
        for (const family of ['totals', 'dateTotals', 'allergies', 'comments']) expect(Object.hasOwn(ownRoster, family)).toBe(false);
        expect(Number.isFinite(Date.parse(ownRoster.generatedAt))).toBe(true);

        // Persist ordinary Event facts and a full-capacity source; safe fullness and own registration need no private exact count.
        await AppDataSource.getRepository(Event).update(event.resourceId, {maxParticipants: 2, location: 'Actual Event location',
            bindingDeadline: '2027-05-01T12:00:00Z', timezone: 'Europe/Berlin', requireDietaryInfo: true});
        const page = await readPermissionEventContent(event.resourceId, session(viewer));
        expect(page).toMatchObject({resource: event, title: 'event content', startDate: '2027-06-01', endDate: '2027-06-03',
            location: 'Actual Event location', bindingDeadline: '2027-05-01T12:00:00.000Z', timezone: 'Europe/Berlin',
            maxParticipants: 2, isFull: true, requireDietaryInfo: true,
            registration: {registrationId: registrations[0]!.id, arrivalDate: '2027-06-01', departureDate: '2027-06-02',
                dietaryChoices: [{choice: 'MEAT', additionalInfo: null}]}});
        expect(Object.hasOwn(page, 'description')).toBe(false);
        expect(Object.hasOwn(page, 'registrationCount')).toBe(false);
        expect(Object.hasOwn(page, 'capabilities')).toBe(false);
        expect(JSON.stringify(page)).not.toContain(hidden.name);

        // The actual generated page DTO shares the source boundary and never fabricates command or finance evidence.
        const ordinaryView = await readPermissionEventView(event.resourceId, session(viewer));
        expect(contractValidator('EventView')(ordinaryView)).toBe(true);
        expect(ordinaryView).toMatchObject({id: event.resourceId, isFull: true,
            registration: {id: String(registrations[0]!.id), dietary: ['MEAT']}, hasInvoicePools: false,
            information: {participants: false, attachments: false}});
        for (const field of ['description', 'registrationCount', 'capabilities', 'resource']) {
            expect(Object.hasOwn(ordinaryView, field)).toBe(false);
        }
        expect(JSON.stringify(ordinaryView)).not.toContain(hidden.name);

        // Allow anonymous entry independently from the later contact grant and its contextual participant identity.
        const withoutProfile = {context: null, auth: {user: viewer.user!}};
        expect((await readPermissionPageEntry(event, withoutProfile)).entry).toMatchObject({kind: 'denied', status: 403});
        await write(event, {kind: 'audience', audience: 'everyone'}, [reading]);
        const anonymousPage = await readPermissionEventContent(event.resourceId, {});
        expect(anonymousPage).toMatchObject({isFull: true, registration: null});
        expect(Object.hasOwn(anonymousPage, 'registrationCount')).toBe(false);
        for (const actor of [{}, withoutProfile]) {
            const reader = ordinaryPermissionSession(actor);
            expect(await readPermissionPageEntry(event, actor)).toEqual({entry: {kind: 'render'}, guest: null});
            const prepared = await readPermissionEventView(event.resourceId, reader);
            expect(contractValidator('EventView')(prepared)).toBe(true);
            expect(prepared).toMatchObject({id: event.resourceId, registration: null, hasInvoicePools: false,
                information: {participants: false, attachments: false}});
            expect(Object.hasOwn(prepared, 'registrationCount')).toBe(false);
            await expect(readPermissionEventParticipantsView(event.resourceId, reader)).rejects.toMatchObject({status: 403});
        }
        await write(event, target, [{capability: 'event.contacts.read', responsibility: 'use', value: 'allow'}]);
        const contacts = await readPermissionEventInformation(event.resourceId, session(viewer));
        const contact = contacts.participants.rows.find(row => row.profileId === hidden.id)!;
        expect(contact).toEqual({registrationId: registrations[1]!.id, profileId: hidden.id, name: hidden.name, email: hidden.user!.email});
        expect(Object.hasOwn(contacts, 'dateTotals')).toBe(false);

        // Contact information grants contextual names without granting another person's attendance or dietary values.
        const contactRoster = await readPermissionEventParticipantsView(event.resourceId, session(viewer));
        expect(contractValidator('EventParticipants')(contactRoster)).toBe(true);
        expect(contactRoster.participants.find(person => person.profileId === hidden.id)).toEqual({id: String(registrations[1]!.id),
            profileId: hidden.id, name: hidden.name, email: hidden.user!.email});
        expect((await readPermissionEventView(event.resourceId, session(viewer))).information)
            .toEqual({participants: true, attachments: false, exportParticipants: false, organizerFinance: false});

        // Exchange contact disclosure for attendance/dietary summaries calculated from the full canonical source roster.
        await write(event, target, [{capability: 'event.attendance.read', responsibility: 'use', value: 'allow'},
            {capability: 'event.dietary.read', responsibility: 'use', value: 'allow'},
            {capability: 'event.contacts.read', responsibility: 'use', value: 'deny'}]);
        const information = await readPermissionEventInformation(event.resourceId, session(viewer));
        expect(information.dateTotals).toEqual({'2027-06-01': 2, '2027-06-02': 2, '2027-06-03': 0});
        expect(information.dietary).toEqual({totals: {JUST_MEAT: 1, MEAT_OR_FISH: 1, ALLERGIES: 1, COMMENT: 1},
            allergies: ['nuts', 'sesame'], comments: ['Saved private food note']});
        expect(information.participants.rows.every(row => !Object.hasOwn(row, 'email'))).toBe(true);

        // Specialized complete summaries flow through the shared real DTO assembler without a visible-roster recount.
        const informationRoster = await readPermissionEventParticipantsView(event.resourceId, session(viewer));
        expect(contractValidator('EventParticipants')(informationRoster)).toBe(true);
        expect(informationRoster.dateTotals).toEqual([{date: '2027-06-01', count: 2}, {date: '2027-06-02', count: 2}, {date: '2027-06-03', count: 0}]);
        expect([...informationRoster.totals!].sort((left, right) => left.key.localeCompare(right.key))).toEqual([
            {key: 'ALLERGIES', count: 1}, {key: 'COMMENT', count: 1},
            {key: 'JUST_MEAT', count: 1}, {key: 'MEAT_OR_FISH', count: 1}]);
        expect(informationRoster.allergies).toEqual(['nuts', 'sesame']);
        expect(informationRoster.comments).toEqual(['Saved private food note']);
        expect(informationRoster.participants.every(person => !Object.hasOwn(person, 'email'))).toBe(true);

        // Attendance export supplies contextual names without granting directory, dietary or contact output.
        await write(event, target, [{capability: 'resource.export', responsibility: 'use', value: 'allow'},
            {capability: 'event.dietary.read', responsibility: 'use', value: 'deny'}]);
        expect((await readPermissionEventView(event.resourceId, session(viewer))).information?.exportParticipants).toBe(true);
        const attendanceExport = await readPermissionEventParticipantExport(event.resourceId, session(viewer));
        expect(attendanceExport.dateTotals).toEqual({'2027-06-01': 2, '2027-06-02': 2, '2027-06-03': 0});
        expect(attendanceExport.participantCoverageComplete).toBe(true);
        expect(attendanceExport.participants).not.toHaveProperty('hiddenCount');
        const attendanceOther = attendanceExport.participants.rows.find(row => row.profileId === hidden.id);
        expect(attendanceOther).toMatchObject({name: hidden.name, attendance: expect.any(Object)});
        expect(attendanceOther).not.toHaveProperty('email');
        expect(attendanceOther).not.toHaveProperty('dietaryChoices');
        expect(attendanceExport).not.toHaveProperty('dietary');
        await write(event, target, [{capability: 'event.attendance.read', responsibility: 'use', value: 'deny'}]);
        const selfExport = await readPermissionEventParticipantExport(event.resourceId, session(viewer));
        expect(selfExport.participantCoverageComplete).toBe(false);
        expect(selfExport.participants).not.toHaveProperty('hiddenCount');
        expect(selfExport.participants.rows.map(row => row.profileId)).toEqual([viewer.id]);
        expect(selfExport).not.toHaveProperty('dateTotals');
        await write(event, target, [{capability: 'participants.read', responsibility: 'use', value: 'allow'},
            {capability: 'event.attendance.read', responsibility: 'use', value: 'deny'},
            {capability: 'event.dietary.read', responsibility: 'use', value: 'deny'}]);
        const exported = await readPermissionEventParticipantExport(event.resourceId, session(viewer));
        expect(exported).toMatchObject({startDate: page.startDate, endDate: page.endDate, location: page.location,
            bindingDeadline: page.bindingDeadline, timezone: page.timezone, maxParticipants: 2});
        expect((await readPermissionEventContent(event.resourceId, session(viewer))).registrationCount).toBe(2);
        expect(Object.hasOwn(exported, 'description')).toBe(false);
        expect(Object.hasOwn(exported, 'dateTotals')).toBe(false);
        expect(Object.hasOwn(exported, 'dietary')).toBe(false);
        const exportedOther = exported.participants.rows.find(row => row.profileId === hidden.id)!;
        expect(exportedOther).toEqual({registrationId: registrations[1]!.id, profileId: hidden.id, name: hidden.name});
    }));

    /**
     * Create real slot ownership, duplicate commitments, stay requirements and an individual workload override under a private Event.
     * Independent Event attendance may enrich already visible Activity rows while hidden and Event-only
     * identities stay absent. Revoke attendance and preserve occupancy/workload through export and the real
     * view; later Activity roster and Event directory grants qualify their respective candidates independently.
     */
    it('enriches only visible Activity commitments with actual Event attendance without requiring Event page Read', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const peer = await persistIntegrationProfile({name: 'Hidden Activity peer'});
        const eventOnly = await persistIntegrationProfile({name: 'Event-only person'});
        const event = await resource('event', owner);
        const plan = await resource('activity', owner, event.resourceId);
        await AppDataSource.getRepository(ActivityPlan).update(plan.resourceId, {assignmentMode: 'REQUIRED'});
        await AppDataSource.getRepository(ActivityPlanStayRequirement).save({entity: {id: plan.resourceId}, stayDays: 2, requiredShifts: 6});
        await AppDataSource.getRepository(ActivityPlanRequirementOverride).save({entity: {id: plan.resourceId},
            profile: {id: viewer.id}, requiredShifts: 9});
        const target = {kind: 'personal' as const, profileId: viewer.id};
        await write(event, target, [{...reading, value: 'deny'},
            {capability: 'event.attendance.read', responsibility: 'use', value: 'allow'}]);
        await write(plan, target, [reading, {capability: 'resource.export', responsibility: 'use', value: 'allow'}]);
        await AppDataSource.getRepository(EventRegistration).save([viewer, peer, eventOnly].map(profile =>
            ({event: {id: event.resourceId}, profile: {id: profile.id}, arrivalDate: '2027-06-02', departureDate: '2027-06-03'})));
        const slots = await AppDataSource.getRepository(ActivitySlot).save([
            {id: randomUUID(), entity: {id: plan.resourceId}, profile: {id: owner.id}, title: 'Other slot', day: '2027-06-02', pos: 0},
            {id: randomUUID(), entity: {id: plan.resourceId}, profile: {id: viewer.id}, title: 'Owned slot', day: '2027-06-02', pos: 1},
        ]);
        const [visibleAssignment] = await AppDataSource.getRepository(ActivityAssignment).save([
            ...[viewer, peer, peer].map(profile => ({entity: {id: plan.resourceId}, item: {id: slots[0]!.id}, profile: {id: profile.id}})),
            {entity: {id: plan.resourceId}, item: {id: slots[1]!.id}, profile: {id: peer.id}},
        ]);
        const [visibleRole] = await ensureRoleId(plan.resourceId, 'Visible shift lead', false);
        await saveActivityAssignmentRole(AppDataSource.manager, plan.resourceId, slots[0]!.id, viewer.id, visibleRole!.id, visibleAssignment!.id);

        // Parent entry stays denied while independent Event attendance enriches already visible Activity commitments and workload.
        await expect(readPermissionEventInformation(event.resourceId, session(viewer))).rejects.toMatchObject({status: 403});
        const content = await readPermissionActivityContent(plan.resourceId, session(viewer));
        expect(content.slots[0]).toMatchObject({assignedCount: 3, participants: {hiddenCount: 1, rows: [
            {profileId: viewer.id, attendance: {arrivalDate: '2027-06-02', departureDate: '2027-06-03'}}]}});
        expect(content.slots[1]!.participants).toMatchObject({hiddenCount: 0, rows: [{profileId: peer.id}]});
        expect(content.participants).toMatchObject({hiddenCount: 1, rows: [{profileId: viewer.id,
            workload: {assignedShifts: 1, requiredShifts: 9, remainingShifts: 8, source: 'override', assignmentMode: 'REQUIRED'}, attendanceDays: 2}]});
        expect(content.requirementProgress).toEqual({assignedShifts: 1, requiredShifts: 9, remainingShifts: 8,
            source: 'override', assignmentMode: 'REQUIRED'});
        expect(Object.hasOwn(content.slots[1]!.participants.rows[0]!, 'workload')).toBe(false);
        expect(JSON.stringify(content)).not.toContain(eventOnly.id);
        expect(JSON.stringify(content)).not.toContain(eventOnly.name);
        expect(JSON.stringify(content)).not.toContain(event.resourceId);

        // Remove attendance disclosure while preserving the roles and current occupancy prepared for the actual print renderer.
        await write(event, target, [{capability: 'event.attendance.read', responsibility: 'use', value: 'deny'}]);
        const exported = await readPermissionActivityExport(plan.resourceId, session(viewer));
        const printed = exported.days.flatMap(day => day.slots);
        expect(printed).toMatchObject([
            {title: 'Other slot', assignedCount: 3, assignees: [{name: viewer.name, roles: [visibleRole!.title]}], hiddenParticipantCount: 1},
            {title: 'Owned slot', assignedCount: 1, assignees: [{name: peer.name, roles: []}], hiddenParticipantCount: 0},
        ]);
        expect(printed.flatMap(slot => slot.assignees).every(row => !Object.hasOwn(row, 'attendance'))).toBe(true);
        expect(Object.hasOwn(exported, 'textFields')).toBe(false);
        expect(Object.hasOwn(exported.plan, 'description')).toBe(false);
        expect(Object.hasOwn(exported, 'participants')).toBe(false);
        expect(JSON.stringify(exported)).not.toContain(eventOnly.name);

        // Actual wire assembly retains canonical occupancy/workload while excluding denied source information and all controls.
        const ordinaryView = await readPermissionActivityView(plan.resourceId, session(viewer));
        expect(contractValidator('ActivityView')(ordinaryView)).toBe(true);
        expect(ordinaryView.slots[0]).toMatchObject({assignedCount: 3, assignees: [{name: viewer.name}], hiddenParticipantCount: 1});
        expect(ordinaryView.participants?.[0]).toMatchObject({assignedShifts: 1, requiredShifts: 9, remainingShifts: 8});
        for (const field of ['description', 'capabilities', 'orderToken', 'canSelfAssign', 'currentEventId', 'inheritedArchived', 'textFields', 'allRoles']) {
            expect(Object.hasOwn(ordinaryView, field)).toBe(false);
        }
        expect(ordinaryView.participants?.every(person => !Object.hasOwn(person, 'attendance') && !Object.hasOwn(person, 'attendanceDays'))).toBe(true);
        expect(JSON.stringify(ordinaryView)).not.toContain('assignmentId');
        expect(JSON.stringify(ordinaryView)).not.toContain('editToken');
        expect(JSON.stringify(ordinaryView)).not.toContain(eventOnly.name);

        // First reveal actual Activity assignees, then separately qualify Event-only candidates through Event directory authority.
        await write(plan, target, [{capability: 'participants.read', responsibility: 'use', value: 'allow'}]);
        const readableRoster = await readPermissionActivityContent(plan.resourceId, session(viewer));
        expect(readableRoster.participants).toMatchObject({hiddenCount: 0});
        expect(readableRoster.participants.rows.find(row => row.profileId === peer.id)!.workload)
            .toEqual({assignedShifts: 3, requiredShifts: 6, remainingShifts: 3, source: 'general', assignmentMode: 'REQUIRED'});
        expect(JSON.stringify(readableRoster)).not.toContain('roleRequirements');
        expect(JSON.stringify(readableRoster)).not.toContain('overrides');
        expect(JSON.stringify(readableRoster)).not.toContain(eventOnly.id);
        await write(event, target, [{capability: 'participants.read', responsibility: 'use', value: 'allow'}]);
        const qualifiedEventRoster = await readPermissionActivityContent(plan.resourceId, session(viewer));
        const qualifiedCandidate = qualifiedEventRoster.participants.rows.find(row => row.profileId === eventOnly.id)!;
        expect(qualifiedCandidate.workload).toEqual({assignedShifts: 0, requiredShifts: 6, remainingShifts: 6,
            source: 'general', assignmentMode: 'REQUIRED'});
        expect(Object.hasOwn(qualifiedCandidate, 'attendance')).toBe(false);
        expect(Object.hasOwn(qualifiedCandidate, 'attendanceDays')).toBe(false);
    }));

    /**
     * Give an unregistered viewer separate Event Read, card-display Read and one actual linked child's Read.
     * Only that child may produce a card; unreadable siblings and a readable foreign child remain absent.
     * The generated Things-to-do view preserves those omissions, description disclosure stays independent,
     * and removing either Event entry or card authority rejects the entire collection read.
     */
    it('authorizes actual Event attachment collections under all three gates before producing cards', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const event = await resource('event', owner);
        const readable = await resource('packing', owner, event.resourceId);
        const hidden = await resource('drivers', owner, event.resourceId);
        const foreignEvent = await resource('event', owner);
        const foreign = await resource('activity', owner, foreignEvent.resourceId);
        const target = {kind: 'personal' as const, profileId: viewer.id};
        await write(event, target, [reading, {capability: 'event.attachments.read', responsibility: 'use', value: 'allow'}]);
        await write(readable, target, [reading]);
        await write(foreign, target, [reading]);

        // This is an unregistered viewer with independent named grants, independent of Event registration.
        const cards = await readPermissionEventAttachmentCards(event.resourceId, session(viewer));
        expect(cards).toEqual([{resource: readable, title: 'packing content'}]);
        expect(JSON.stringify(cards)).not.toContain(hidden.resourceId);
        expect(JSON.stringify(cards)).not.toContain(foreign.resourceId);
        const ordinaryThings = await readPermissionEventThingsToDo(event.resourceId, session(viewer));
        expect(contractValidator('EventThingsToDo')(ordinaryThings)).toBe(true);
        expect(ordinaryThings.items.map(card => card.id)).toEqual([readable.resourceId]);
        expect(Object.hasOwn(ordinaryThings.items[0]!, 'capabilities')).toBe(false);
        expect(Object.hasOwn(ordinaryThings.items[0]!, 'inheritedArchived')).toBe(false);
        expect(JSON.stringify(ordinaryThings)).not.toContain(hidden.resourceId);

        // Add only the readable child description, then remove each Event collection gate and require whole-read rejection.
        await write(readable, target, [descriptions]);
        expect((await readPermissionEventAttachmentCards(event.resourceId, session(viewer)))[0]!.description).toBe('Private root description');
        await write(event, target, [{capability: 'event.attachments.read', responsibility: 'use', value: 'deny'}]);
        await expect(readPermissionEventAttachmentCards(event.resourceId, session(viewer))).rejects.toMatchObject({status: 403});
        await write(event, target, [{...reading, value: 'deny'}, {capability: 'event.attachments.read', responsibility: 'use', value: 'allow'}]);
        await expect(readPermissionEventAttachmentCards(event.resourceId, session(viewer))).rejects.toMatchObject({status: 403});
    }));

    /**
     * Load multiple independently described Packing attachments through the real Event collection API.
     * Add another readable sibling and require the same SELECT count within one transport batch, while
     * each card retains its own description decision. Corrupt a sibling's inactive audience frame and
     * require whole-output unavailability, restoring its exact original bytes before fixture cleanup.
     */
    it('batches attachment source work while keeping sibling descriptions and complete evidence independent', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const event = await resource('event', owner);
        const visible = await resource('packing', owner, event.resourceId);
        const concealed = await resource('packing', owner, event.resourceId);
        const target = {kind: 'personal' as const, profileId: viewer.id};
        await write(event, target, [reading, {capability: 'event.attachments.read', responsibility: 'use', value: 'allow'}]);
        await write(visible, target, [reading, descriptions]);
        await write(concealed, target, [reading, {...descriptions, value: 'deny'}]);
        const queries = vi.spyOn(AppDataSource.logger, 'logQuery');
        try {
            const before = await readPermissionEventAttachmentCards(event.resourceId, session(viewer));
            const beforeCount = queries.mock.calls.filter(([sql]) => /^\s*(SELECT|WITH)\b/iu.test(sql)).length;
            expect(before.find(card => card.resource.resourceId === visible.resourceId)?.description).toBe('Private root description');
            expect(Object.hasOwn(before.find(card => card.resource.resourceId === concealed.resourceId)!, 'description')).toBe(false);

            // Increasing this same actual family within its transport bound must not add one source graph read per child.
            const added = await resource('packing', owner, event.resourceId);
            await write(added, target, [reading, descriptions]);
            queries.mockClear();
            const after = await readPermissionEventAttachmentCards(event.resourceId, session(viewer));
            expect(queries.mock.calls.filter(([sql]) => /^\s*(SELECT|WITH)\b/iu.test(sql))).toHaveLength(beforeCount);
            expect(after.map(card => card.resource.resourceId).sort()).toEqual([visible, concealed, added].map(reference => reference.resourceId).sort());
            expect(after.find(card => card.resource.resourceId === added.resourceId)?.description).toBe('Private root description');
            expect(Object.hasOwn(after.find(card => card.resource.resourceId === concealed.resourceId)!, 'description')).toBe(false);

            // Complete source evidence still includes inactive audience frames, even after SQL has admitted each child's Read.
            const repository = AppDataSource.getRepository(PermissionAudiencePolicy);
            const original = inlinePolicyData('packing');
            const corrupt = await repository.save({...concealed, audience: 'guest', policyData: {...original, layout: 'invalid-layout'}});
            try {
                await expect(readPermissionEventAttachmentCards(event.resourceId, session(viewer))).rejects.toMatchObject({status: 503});
            } finally {
                await repository.update(corrupt.id, {policyData: original});
            }
        } finally {
            queries.mockRestore();
        }
    }));

    /**
     * Save a real own registration, pool and invoice attributed to a different recorder, using mixed UUID spellings.
     * Deny ordinary Event Read and retain only the actual invoice recipient's financial entry while withholding all
     * contact families and internal proof paths. Independent contact Read restores emails; foreign Event
     * projection, recorder-only access, a missing proof and mismatched parent remain distinct refusals.
     */
    it('retains actual own invoices and guarded proofs while independently omitting Event contacts', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const outsider = await persistIntegrationProfile();
        const event = await resource('event', owner);
        const foreignEvent = await resource('event', owner);

        // Retained binary text schemas keep this spelling; native UUID storage canonicalizes it. The caller
        // still submits the equivalent lowercase UUID, so every downstream prepared read needs actual keys.
        const storedEventId = event.resourceId.toUpperCase();
        await getRootRepository(AppDataSource.manager, 'event').update(event.resourceId, {id: storedEventId});
        const registration = await AppDataSource.getRepository(EventRegistration).save({event: {id: storedEventId},
            profile: {id: viewer.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const pool = await AppDataSource.getRepository(EventInvoicePool).save({id: randomUUID().toUpperCase(),
            event: {id: storedEventId}, name: 'Own invoice pool'});
        const invoice = await AppDataSource.getRepository(EventInvoice).save({pool: {id: pool.id}, registration: {id: registration.id},
            recordedByProfile: {id: outsider.id}, amount: '12.34', description: 'Saved own amount', status: 'NEW'});
        const target = {kind: 'personal' as const, profileId: viewer.id};
        await write(event, target, [{...reading, value: 'deny'}]);

        /**
         * Build an organizer-shaped finance input from actual saved pool, invoice and registration rows on one held actor snapshot.
         * The optional targetEventId challenges the projection adapter's source-identity validation; it does not
         * create organizer entry authority. Pass those actual financial values and initially present contact
         * families to the internal permission projection, which must preserve amounts while omitting denied
         * emails from participants, invoice contacts and coverage choices. Query or projection failures propagate.
         */
        async function financeProjection(targetEventId = event.resourceId) {
            return withPermissionActorRead(session(viewer),

                /**
                 * Load the actual saved pool, invoice and registration graph using this admitted actor snapshot manager.
                 * Build a generated organizer-shaped finance input from those rows, initially including participant, invoice
                 * and coverage-choice emails, then invoke the internal Event contact projection on the same manager.
                 * The target Event is validated by that adapter; this input does not establish organizer route admission.
                 */
                async (manager, recipient) => {

                    // Load the saved graph on this admitted manager before assembling the adapter's finance input.
                    const savedPool = await manager.getRepository(EventInvoicePool).findOneByOrFail({id: pool.id});
                    const savedInvoice = await manager.getRepository(EventInvoice).findOneByOrFail({id: invoice.id});
                    const savedRegistration = await manager.getRepository(EventRegistration).findOneOrFail({where: {id: registration.id},
                        relations: {profile: {user: true, guest: true}}});

                    // Start with actual accounting values and every contact family so omission is independently observable.
                    const person = {id: String(savedRegistration.id), name: savedRegistration.profile.name,
                        email: savedRegistration.profile.user?.email || savedRegistration.profile.guest?.email || null};
                    const view: FinanceViewContract = {audience: 'organizer', registrationId: person.id,
                        participants: [person], shares: [], pools: [{id: savedPool.id, name: savedPool.name,
                            description: savedPool.description ?? null, status: savedPool.status,
                            isDefault: Boolean(savedPool.isDefault), needsRecalculation: Boolean(savedPool.needsRecalculation),
                            hasPendingTakeovers: false, coverageKnown: false, coverageGroups: [], pendingCoverageGroups: [],
                            assignedCount: 1, assignAll: Boolean(savedPool.assignAll), revision: savedPool.calculationRevision,
                            canSubmit: savedPool.status === 'OPEN' && Boolean(savedPool.assignAll),
                            summary: null, calculation: null, exampleCalculation: null, coverageChoices: [person]}],
                        invoices: [{id: String(savedInvoice.id), poolId: savedPool.id, poolName: savedPool.name,
                            revision: savedPool.calculationRevision, status: savedInvoice.status, amount: savedInvoice.amount,
                            description: savedInvoice.description ?? null, correctedAmount: savedInvoice.correctedAmount ?? null,
                            correctedDescription: savedInvoice.correctedDescription ?? null, rejectionReason: savedInvoice.rejectionReason ?? null,
                            createdAt: savedInvoice.track.createdAt.toISOString(), organizerRecorded: Boolean(savedInvoice.recordedByProfileId),
                            recordedByName: savedInvoice.recordedByName ?? null, participantName: person.name, participantEmail: person.email,
                            proofOriginalName: savedInvoice.proofOriginalName ?? null, proofUrl: null,
                            canRetract: savedInvoice.status === 'NEW', canClose: savedInvoice.status === 'APPROVED'}]};

                    // The internal adapter validates Event containment and filters contacts without admitting an organizer route.
                    return projectPermissionInvoiceFinanceInformation(manager, targetEventId, recipient, view);
                });
        }

        // Compare retained-own invoice entry and the same-snapshot finance projection while ordinary Event Read remains denied.
        const content = await readPermissionOwnInvoice(event.resourceId, pool.id.toLowerCase(), invoice.id, session(viewer));
        expect(content).toMatchObject({amount: '12.34', participant: {registrationId: registration.id, name: viewer.name}});
        expect(Object.hasOwn(content.participant, 'email')).toBe(false);
        expect(JSON.stringify(content)).not.toContain('proofPath');
        const privateContacts = await financeProjection();
        expect(Object.hasOwn(privateContacts.participants![0]!, 'email')).toBe(false);
        expect(Object.hasOwn(privateContacts.invoices[0]!, 'participantEmail')).toBe(false);
        expect(Object.hasOwn(privateContacts.pools[0]!.coverageChoices![0]!, 'email')).toBe(false);
        expect(privateContacts.invoices[0]!.amount).toBe('12.34');
        expect(JSON.stringify(privateContacts)).not.toContain(viewer.user!.email);

        // Ordinary participant Finance has its own Event entry prerequisites, independently of saved invoice access.
        await expect(readPermissionEventFinance(event.resourceId, session(viewer))).rejects.toMatchObject({status: 403});
        await write(event, target, [reading]);
        await write(event, {kind: 'personal', profileId: outsider.id}, [reading]);

        // Admitted Finance reuses the accounting and roster owners while withholding private contacts.
        const finance = await readPermissionEventFinance(event.resourceId, session(viewer));
        expect(contractValidator('FinanceView')(finance)).toBe(true);
        expect(finance.invoices).toHaveLength(1);
        expect(finance.invoices[0]).toMatchObject({id: String(invoice.id), amount: '12.34', canRetract: true});
        expect(Object.hasOwn(finance.invoices[0]!, 'participantEmail')).toBe(false);
        expect(Object.hasOwn(finance.pools[0]!.coverageChoices![0]!, 'email')).toBe(false);
        expect(JSON.stringify(finance)).not.toContain(viewer.user!.email);
        await expect(readPermissionEventFinance(event.resourceId, session(outsider))).rejects.toMatchObject({code: 'FORBIDDEN'});

        // Grant contacts independently and require every supported email family, while foreign Event source validation still rejects.
        await write(event, target, [{capability: 'event.contacts.read', responsibility: 'use', value: 'allow'}]);
        expect((await readPermissionOwnInvoice(event.resourceId, pool.id.toLowerCase(), invoice.id, session(viewer))).participant.email).toBe(viewer.user!.email);
        const contacts = await financeProjection();
        expect(contacts.participants![0]!.email).toBe(viewer.user!.email);
        expect(contacts.invoices[0]!.participantEmail).toBe(viewer.user!.email);
        expect(contacts.pools[0]!.coverageChoices![0]!.email).toBe(viewer.user!.email);
        expect((await readPermissionEventFinance(event.resourceId, session(viewer))).pools[0]!.coverageChoices![0]!.email).toBe(viewer.user!.email);
        await expect(financeProjection(foreignEvent.resourceId)).rejects.toMatchObject({status: 503});

        // Recorder identity alone supplies no personal financial right or proof ownership.
        await expect(readPermissionOwnInvoice(event.resourceId, pool.id, invoice.id, session(outsider))).rejects.toMatchObject({status: 403});
        await expect(readPermissionOwnInvoiceProof(event.resourceId, pool.id, invoice.id, session(outsider))).rejects.toMatchObject({status: 403});
        await expect(readPermissionOwnInvoiceProof(event.resourceId, pool.id, invoice.id, session(viewer))).rejects.toMatchObject({status: 404});
        await expect(readPermissionOwnInvoice(foreignEvent.resourceId, pool.id, invoice.id, session(viewer))).rejects.toMatchObject({status: 404});
    }));

    /** Qualify the temporary organizer Finance role independently of Attendance Read and Contacts. */
    it('uses Event configuration for temporary organizer Finance', withIntegrationDatabaseFixture(async function organizerFinance() {
        const owner = await persistIntegrationProfile();
        const coordinator = await persistIntegrationProfile();
        const event = await resource('event', owner);
        const target = {kind: 'personal' as const, profileId: coordinator.id};
        await write(event, target, [reading,
            {capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'},
            {capability: 'event.attendance.read', responsibility: 'use', value: 'allow'}]);
        await expect(readPermissionEventFinance(event.resourceId, session(coordinator), 'organizer'))
            .rejects.toMatchObject({status: 403});

        // Configure supplies the temporary gate independently of coordination or a numeric administrator record.
        await write(event, target, [{capability: 'event.configure', responsibility: 'use', value: 'allow'},
            {capability: 'assignments.others.manage', responsibility: 'use', value: 'deny'}]);
        expect(await readPermissionEventFinance(event.resourceId, session(coordinator), 'organizer')).toMatchObject({
            audience: 'organizer', registrationId: null, participants: [], invoices: [],
        });
        await expect(readPermissionEventFinance(event.resourceId, session(coordinator), 'participant'))
            .rejects.toMatchObject({status: 403});
        await write(event, target, [{...reading, value: 'deny'}]);
        await expect(readPermissionEventFinance(event.resourceId, session(coordinator), 'organizer'))
            .rejects.toMatchObject({status: 403});
    }));
});
