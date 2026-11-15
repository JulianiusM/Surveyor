
/**
 * Exercises Packing's versioned read, metadata and desired self-assignment operations against real ORM rows.
 * The shared guarded schema contains distinct owner, editor and participant accounts; each tracked case
 * creates its own list/items and explicitly installs the native public-view default through the creation hook.
 * Projection assertions cover privacy, relation names, parent navigation and method-specific editing.
 * Current-field comparisons, revocation, relinking/archival and actual last-place races protect saved outcomes.
 * Calls go directly to production operations rather than through HTTP or browser controls; drain hooks retain
 * unfinished SQL before closing the datasource, and no fixture replaces authorization, locks or persistence.
 */

import type {BasicEntityMetadataPatchContract} from '../../src/types/shared/ApiSchemas';
import { normalizeListMetadataPatch as normalizePackingMetadataPatch } from '../../src/backend/controller/entity/properties';
import {afterAll, beforeAll, describe, expect, it, afterEach} from 'vitest';
afterEach(drainIntegrationDatabaseFixtures);
import * as packingController from '../../src/backend/controller/packingController';
import {changeEntityEvent} from '../../src/backend/modules/event/linkage';
import {
    archiveEntity, archiveExpiredEntities, restoreEntity, setAutomaticArchival,
} from '../../src/backend/modules/entityArchival';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as adminService from '../../src/backend/modules/database/services/EntityAdminService';
import * as eventService from '../../src/backend/modules/database/services/EventService';
import * as packingService from '../../src/backend/modules/database/services/PackingService';
import * as userService from '../../src/backend/modules/database/services/UserService';
import {PERM} from '../../src/backend/modules/lib/permissions';

import type {SessionLike} from '../../src/types/server/PermissionTypes';
import {
    createIntegrationEvent, createPackingListWithItem as createPackingFixture, persistIntegrationProfile,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, initializeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let editor: Profile;
let participant: Profile;

/**
 * Project a persisted account Profile and its existing User relation into the operation's SessionLike input.
 * The supplied Profile remains the actor for permission and comparison checks; no Session row, cookie or
 * authentication exchange is created. This fixture assumes its prepared account relation and does not
 * assert guest or anonymous admission, which the relevant cases supply separately.
 */
function sessionFor(profile: Profile): SessionLike {
    return {profile, auth: {user: profile.user!}};
}

/**
 * Normalize the supplied typed metadata body through the production HTTP field normalizer, then invoke Save.
 * Forward the list ID, optional comparison token and captured actor unchanged so authorization, sparse-field
 * comparison and persistence stay with the actual operation. The cast narrows the already typed scenario;
 * this helper does not exercise generated wire-shape rejection or convert operation failures into success.
 */
async function patchPackingMetadata(id: string, body: BasicEntityMetadataPatchContract, token: string | undefined, session: SessionLike) {
    const patch = normalizePackingMetadataPatch(body) as BasicEntityMetadataPatchContract;
    return packingController.patchPackingMetadata(id, patch, token, session);
}

/**
 * Create a real Packing list/item for ownerId and return the shared fixture's stored identities.
 * Then invoke the actual afterCreateItems hook with an explicit public ACCESS_VIEW selection, because
 * these versioned page-admission cases need the audience row omitted by the older direct-assignment fixture.
 * The hook remains production code; this helper neither fabricates a permission view nor grants item editing.
 */
async function createPackingListWithItem(ownerId: string) {
    const fixture = await createPackingFixture(ownerId);

    // The general fixture omits afterCreateItems because older controller tests exercise the
    // assignment operation directly. API admission needs the real persisted audience grant.
    await packingController.afterCreateItems(fixture[0], {_body: {defaultPerms: {public: ['ACCESS_VIEW']}}});
    return fixture;
}

beforeAll(

    /**
     * Drain any tracked work before invoking this file's named schema/account preparation under the fixture owner.
     * Await actual completion under the existing setup budget and retain only shared actors for later cases.
     * This hook does not begin an HTTP application or claim that schema preparation validates a case.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();
        await withIntegrationDatabaseFixture(

            /**
             * Initialize this file's guarded disposable schema and persist three separate account/Profile actors.
             * Retain owner, editor and participant for later cases without precreating a list, assignment or expected view.
             * The enclosing tracked preparation owns the promise through completion; schema/account failures propagate
             * under the unchanged hook budget and are not hidden by fixture drain.
             */
            async function prepareOwnedFixture() {
                await initializeIntegrationDatabase();
                owner = await persistIntegrationProfile({name: 'Packing owner'});
                editor = await persistIntegrationProfile({name: 'Packing editor'});
                participant = await persistIntegrationProfile({name: 'Packing participant'});

            })();
    }, 120_000);

afterAll(

    /**
     * Await all registered Packing operations before closing the integration datasource.
     * Drain preserves the original test promise and failure while preventing a deadline from leaving SQL live
     * under connection teardown. No additional schema reset, retry or filesystem cleanup occurs here.
     */
    async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

/**
 * Register direct Packing read and metadata scenarios for safe generated projections and sparse current-value comparisons.
 * The cases prepare real lists, items, parent links and legacy grants, then contrast page admission, method entry
 * and independently allowed parent disclosure. Native writers and current lifecycle changes challenge stale drafts.
 * The group only defines cases; surrounding hooks own the guarded database lifetime and no HTTP app is created.
 */
describe('versioned packing projections and metadata preconditions', () => {

    /**
     * Persist an assignment, private image path and title-only administrator, then inspect real ORM relations.
     * Compare the projected header/counters/assignee fields while excluding storage names and private identities.
     * The metadata view must expose only the granted title; a mixed authorized/forbidden patch rejects
     * without changing that title, distinguishing field admission from detail-page visibility.
     */
    it('projects safe list fields and only the metadata fields the actor can edit', withIntegrationDatabaseFixture(async () => {
        const [id, item] = await createPackingListWithItem(owner.id);
        await packingService.updateHeaderImage(id, 'uploads/private-storage-name.jpg');
        await adminService.addAdmin('packing', id, editor.id, PERM.EDIT_TITLE);
        await packingController.setPackingSelfAssignment(id, item.id, true, sessionFor(participant));

        // Reload actual relation metadata and rows before checking the independently projected response.
        const loaded = await AppDataSource.getRepository(PackingList).findOneOrFail({where: {id}, relations: {items: true, assignments: true}});
        expect(loaded.items.map(row => row.id)).toEqual([item.id]);
        expect(loaded.assignments).toHaveLength(1);
        expect(loaded.assignments[0]).toMatchObject({itemId: item.id, profileId: participant.id});
        const relations = AppDataSource.getMetadata(PackingList).relations.map(row => row.propertyPath);
        expect(relations).toEqual(expect.arrayContaining(['items', 'assignments']));
        expect(relations).not.toContain('packingItems');
        expect(relations).not.toContain('packingAssignments');

        // Read as the title-only editor; private storage and Profile identity must stay outside this view.
        const view = await packingController.readPackingList(id, sessionFor(editor));
        expect(view.data).toMatchObject({id, headerUrl: `/api/v1/packing-lists/${id}/header`,
            counters: {participants: 1, open: 0, empty: 0},
            capabilities: {editTitle: true, editDescription: false, selfAssign: true}});
        expect(view.data.items[0]).toMatchObject({selfAssigned: false, assignedCount: 1,
            assignees: [{name: participant.name}]});

        // Inspect the serialized boundary as well as selected fields so private values cannot hide elsewhere.
        const serialized = JSON.stringify(view.data);
        for (const hidden of ['ownerId', 'profileId', 'metadataRevision', 'email', 'private-storage-name', participant.id]) {
            expect(serialized).not.toContain(hidden);
        }

        // The edit representation admits only title; a mixed-field command must fail before any title write.
        const metadata = await packingController.readPackingMetadata(id, sessionFor(editor));
        expect(metadata.data.values).toEqual({title: 'Camp packing list'});
        expect(metadata.data.editableFields).toEqual(['title']);
        await expect(patchPackingMetadata(id, {title: 'Must not save', description: 'Forged'}, metadata.etag, sessionFor(editor)))
            .rejects.toMatchObject({status: 403});
        expect((await packingService.getPackingListById(id))!.title).toBe('Camp packing list');
    }));

    /**
     * Attach the list to a real Event and remove its direct audience masks before comparing two account actors.
     * An unregistered editor cannot read; actual Event registration admits the participant's page but grants
     * no self-assignment action. Anonymous page admission retains its separate authentication failure.
     */
    it('admits registered event participants separately from assignment permission', withIntegrationDatabaseFixture(async () => {
        const [id, item] = await createPackingListWithItem(owner.id);
        const eventId = await createIntegrationEvent(owner.id, 'Packing admission');
        await changeEntityEvent('packing', (await packingService.getPackingListById(id))!,
            {eventId, expectedEventId: null}, sessionFor(owner));
        await adminService.updatePerms('packing', id, {public: 0, authenticated: 0, participant: 0});
        await expect(packingController.readPackingList(id, sessionFor(editor))).rejects.toMatchObject({status: 403});

        // Actual Event registration admits the linked page, independently of the self-assignment method grant.
        await eventService.register(eventId, '2027-06-01', '2027-06-03', participant.id);
        expect((await packingController.readPackingList(id, sessionFor(participant))).data.capabilities.selfAssign).toBe(false);
        await expect(packingController.setPackingSelfAssignment(id, item.id, true, sessionFor(participant))).rejects.toMatchObject({status: 403});
        await expect(packingController.readPackingList(id, {})).rejects.toMatchObject({status: 401});
    }));

    /**
     * Grant a Guest only the child page and attach it to an Event with no broad audience grant.
     * Compare owner navigation with the Guest's hidden parent URL, then add management-only and actual view grants.
     * Only parent view makes the destination visible and changes the projection token; removing it hides
     * the URL again while preserving the admitted child and its actual relationship identity.
     */
    it('projects the event link only with independent parent view permission', withIntegrationDatabaseFixture(async () => {
        const [id] = await createPackingListWithItem(owner.id);
        const eventId = await createIntegrationEvent(owner.id, 'Private packing parent');
        const guest = await userService.createGuest('Packing-only guest');
        const guestSession: SessionLike = {auth: {guest}, profile: guest.profile};
        await adminService.updatePerms('packing', id, {public: 0, authenticated: 0, participant: 0});
        await adminService.updatePerms('event', eventId, {public: 0, authenticated: 0, participant: 0});
        await adminService.addAdmin('packing', id, guest.profile.id, PERM.ACCESS_VIEW);
        await changeEntityEvent('packing', (await packingService.getPackingListById(id))!,
            {eventId, expectedEventId: null}, sessionFor(owner));

        // This versioned projection supplies the migrated Event destination;
        // the shared native owner still decides whether parent navigation is admitted.
        expect((await packingController.readPackingList(id, sessionFor(owner))).data.currentEventUrl).toBe(`/event/${eventId}`);

        // Child-only authority retains the relationship ID while hiding the unadmitted parent destination.
        const childOnly = await packingController.readPackingList(id, guestSession);
        expect(childOnly.data).toMatchObject({currentEventId: eventId, currentEventUrl: null});

        // Assignment-management metadata exposure remains distinct from page-navigation authority.
        await adminService.addAdmin('event', eventId, guest.profile.id, PERM.MANAGE_ASSIGNMENTS);
        expect((await packingController.readPackingList(id, guestSession)).data.currentEventUrl).toBeNull();

        // Replace the management-only mask with parent view, then revoke it to observe both navigation transitions.
        await adminService.updateAdminPerms('event', eventId, guest.profile.id, PERM.ACCESS_VIEW);
        const parentView = await packingController.readPackingList(id, guestSession);
        expect(parentView.data.currentEventUrl).toBe(`/event/${eventId}`);
        expect(parentView.etag).not.toBe(childOnly.etag);
        await adminService.removeAdmin('event', eventId, guest.profile.id);
        expect((await packingController.readPackingList(id, guestSession)).data.currentEventUrl).toBeNull();
    }));

    /**
     * Exercise missing/weak evidence, trimming, disjoint fields and same-field conflicts on one persisted list.
     * Native/DBAL writers must invalidate the touched field, while change-and-restore keeps current-value validity.
     * Cross-actor evidence and current grant removal remain distinct refusals; relink/archive round trips and
     * a real automatic parent sweep check which current lifecycle facts affect the comparison without revisions.
     */
    it('retains sparse current-field review, actual legacy writers, actor revocation and parent lifecycle changes', withIntegrationDatabaseFixture(async () => {
        const [id] = await createPackingListWithItem(owner.id);
        let linkedEventId!: string;
        const baseline = await packingController.readPackingMetadata(id, sessionFor(owner));
        await expect(patchPackingMetadata(id, {title: 'No token'}, undefined, sessionFor(owner))).rejects.toMatchObject({status: 428});
        await expect(patchPackingMetadata(id, {title: 'Weak token'}, `W/${baseline.etag}`, sessionFor(owner))).rejects.toMatchObject({status: 412});

        // A valid matching token permits production normalization and returns the new current-field baseline.
        const saved = await patchPackingMetadata(id, {title: '  Trimmed title  '}, baseline.etag, sessionFor(owner));
        expect(saved.data.values).toEqual({title: 'Trimmed title', description: 'Shared equipment'});
        expect(saved.etag).not.toBe(baseline.etag);

        // Title and description have independent baselines. A title edit must not reject an
        // untouched description, but a second edit to that same title remains a real conflict.
        await expect(patchPackingMetadata(id, {title: 'Lost update'}, baseline.etag, sessionFor(owner))).rejects.toMatchObject({status: 412});
        const independent = await patchPackingMetadata(id, {description: 'Independent description'}, baseline.etag, sessionFor(owner));
        const cleared = await patchPackingMetadata(id, {description: ''}, independent.etag, sessionFor(owner));
        expect(cleared.data.values).toEqual({title: 'Trimmed title', description: null});
        {

            // Returning a field to its reviewed value preserves validity; no historical revision is compared.
            const original = await packingController.readPackingMetadata(id, sessionFor(owner));
            await packingService.updatePackingListTitle(id, 'Intermediate title');
            await packingService.updatePackingListTitle(id, original.data.values.title!);
            expect((await packingController.readPackingMetadata(id, sessionFor(owner))).data).toEqual(original.data);
            await patchPackingMetadata(id, {title: 'Current value still matches'}, original.etag, sessionFor(owner));
            const writers = [
                {
                    field: 'description',
                    run:

                        /**
                         * Write one independent description through the real DBAL owner for the surrounding stale-baseline check.
                         * The closure captures this case's list and does not perform authorization itself; the subsequent versioned
                         * Save must independently detect that its reviewed description changed after the baseline was captured.
                         */
                        () => packingService.updatePackingListDescription(id, 'Service description')
                },
                {
                    field: 'description',
                    run:

                        /**
                         * Write the same case's description through the native controller hook, retaining its existing admission boundary.
                         * The surrounding versioned command then compares actual current persistence against its prior baseline.
                         * This callback supplies the competing write only and does not invent a native comparison token.
                         */
                        () => packingController.updateDescription(id, {description: 'Legacy description'})
                },
                {
                    field: 'title',
                    run:

                        /**
                         * Reload this case's current list and change its title through the native properties controller hook.
                         * The fresh entity preserves the native relationship context; the surrounding versioned Save must reject
                         * a stale title baseline. Persistence and controller failures propagate rather than being synthesized.
                         */
                        async () => packingController.updateProperties((await packingService.getPackingListById(id))!, {title: 'Legacy form title'})
                },
            ];
            for (const write of writers) {
                const before = await packingController.readPackingMetadata(id, sessionFor(owner));
                await write.run();
                await expect(patchPackingMetadata(id, {[write.field]: 'Stale'}, before.etag, sessionFor(owner))).rejects.toMatchObject({status: 412});
            }
        }
        {

            // Comparison evidence is actor-bound, and the current grant is rechecked independently of old evidence.
            await adminService.addAdmin('packing', id, editor.id, PERM.EDIT_TITLE);
            await adminService.addAdmin('packing', id, participant.id, PERM.EDIT_TITLE);
            const editorBaseline = await packingController.readPackingMetadata(id, sessionFor(editor));
            await expect(patchPackingMetadata(id, {title: 'Other actor'}, editorBaseline.etag, sessionFor(participant))).rejects.toMatchObject({status: 412});
            await adminService.updateAdminPerms('packing', id, editor.id, PERM.EDIT_TITLE | PERM.EDIT_DESC);
            await patchPackingMetadata(id, {title: 'Still authorized'}, editorBaseline.etag, sessionFor(editor));
            const beforeRevocation = await packingController.readPackingMetadata(id, sessionFor(editor));
            await adminService.removeAdmin('packing', id, editor.id);
            await expect(patchPackingMetadata(id, {title: 'Revoked'}, beforeRevocation.etag, sessionFor(editor))).rejects.toMatchObject({status: 403});
            expect((await packingController.readPackingMetadata(id, sessionFor(editor))).data.values).toEqual({});
        }
        {

            // A relink round trip and archive/restore round trips restore the same current comparison context.
            const eventId = linkedEventId = await createIntegrationEvent(owner.id, 'Packing parent context');
            const baseline = await packingController.readPackingMetadata(id, sessionFor(owner));
            await changeEntityEvent('packing', (await packingService.getPackingListById(id))!, {eventId, expectedEventId: null}, sessionFor(owner));
            await changeEntityEvent('packing', (await packingService.getPackingListById(id))!, {eventId: null, expectedEventId: eventId}, sessionFor(owner));
            expect((await packingController.readPackingMetadata(id, sessionFor(owner))).data).toEqual(baseline.data);
            await patchPackingMetadata(id, {title: 'After relink'}, baseline.etag, sessionFor(owner));
            await changeEntityEvent('packing', (await packingService.getPackingListById(id))!, {eventId, expectedEventId: null}, sessionFor(owner));
            for (const reference of [{type: 'packing' as const, id}, {type: 'event' as const, id: eventId}]) {
                const before = await packingController.readPackingMetadata(id, sessionFor(owner));
                await archiveEntity(reference, {}, sessionFor(owner));
                await restoreEntity(reference, {}, sessionFor(owner));
                expect((await packingController.readPackingMetadata(id, sessionFor(owner))).data).toEqual(before.data);
                await patchPackingMetadata(id, {title: `${before.data.values.title} revised`}, before.etag, sessionFor(owner));
            }
        }
        {

            // The automatic parent sweep changes inherited archival once; repeating it must preserve the read result.
            const eventId = linkedEventId;
            await setAutomaticArchival({type: 'event', id: eventId}, {paused: false}, sessionFor(owner));
            await eventService.updateEventDates(eventId, '2000-01-01', '2000-01-02');
            const before = await packingController.readPackingMetadata(id, sessionFor(owner));
            await archiveExpiredEntities(0, new Date('2000-02-01T00:00:00Z'));
            expect((await packingController.readPackingMetadata(id, sessionFor(owner))).data.inheritedArchived).toBe(true);
            const archived = await packingController.readPackingMetadata(id, sessionFor(owner));
            expect(archived.etag).not.toBe(before.etag);
            await archiveExpiredEntities(0, new Date('2000-02-01T00:00:00Z'));
            expect(await packingController.readPackingMetadata(id, sessionFor(owner))).toEqual(archived);
            await patchPackingMetadata(id, {title: 'After sweep'}, before.etag, sessionFor(owner));
        }
    }));

});

/**
 * Register real Packing self-assignment scenarios for idempotent membership, the last available place and legacy Everyone cleanup.
 * Each case owns its saved list/items and competing registration work while using the file's distinct prepared actors.
 * Versioned commands retain current parent admission and requested-root checks; this definition supplies neither
 * an expected lock result nor a replacement assignment implementation.
 */
describe('versioned packing self-assignment commands', () => {

    /**
     * Repeat desired add/remove commands and compare independent metadata/detail tokens and persisted counts.
     * Race two accounts for one remaining place and require exactly one successful writer plus one capacity refusal.
     * After draining that race, seed historical duplicate assignments on an Everyone item and require removal
     * of every matching row with the actual resulting count, preserving the separate Everyone counter behavior.
     */
    it('retains idempotent membership, actual last-place serialization and historical Everyone cleanup', withIntegrationDatabaseFixture(async () => {
        const [id, item] = await createPackingListWithItem(owner.id);
        const metadata = await packingController.readPackingMetadata(id, sessionFor(owner));
        const view = await packingController.readPackingList(id, sessionFor(participant));

        // Desired membership is idempotent even at capacity; assignment changes do not change metadata evidence.
        for (let retry = 0; retry < 2; retry++) {
            expect(await packingController.setPackingSelfAssignment(id, item.id, true, sessionFor(participant)))
                .toEqual({listId: id, itemId: item.id, selfAssigned: true, assignedCount: 1, maxAssignees: 1});
        }
        expect(await packingController.readPackingMetadata(id, sessionFor(owner))).toEqual(metadata);
        expect((await packingController.readPackingList(id, sessionFor(participant))).etag).not.toBe(view.etag);

        // A distinct account cannot take a full item; repeated removal still returns the actual empty membership.
        await expect(packingController.setPackingSelfAssignment(id, item.id, true, sessionFor(editor))).rejects.toMatchObject({status: 409});
        for (let retry = 0; retry < 2; retry++) {
            expect(await packingController.setPackingSelfAssignment(id, item.id, false, sessionFor(participant)))
                .toMatchObject({selfAssigned: false, assignedCount: 0});
        }
        expect(await packingService.getPackingAssignments(id, participant.id)).toEqual([]);
        {

            // Run competing real transactions for one remaining place and inspect both outcomes and persisted count.
            const results = await Promise.allSettled([editor, participant].map(

                /**
                 * Start the real self-assignment command for each supplied saved Profile against this same list and item.
                 * Returning each command promise lets the surrounding allSettled observe both genuine contenders for the
                 * last place. This callback adds no retry, synthetic outcome or extra permission beyond that Profile's actual Session.
                 */
                profile =>
                    packingController.setPackingSelfAssignment(id, item.id, true, sessionFor(profile))));
            expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
            expect(results.filter(result => result.status === 'rejected')).toEqual([
                expect.objectContaining({reason: expect.objectContaining({status: 409})}),
            ]);
            expect(await packingService.getPackingAssignmentCounts(id)).toEqual({[item.id]: 1});

            // End this actual race before the historical duplicate-row state.
            for (const profile of [editor, participant]) await packingController.setPackingSelfAssignment(id, item.id, false, sessionFor(profile));
        }
        {
            await packingController.updateRequired(item.id, {flag: true});
            expect(Boolean((await packingService.getPackingItemById(item.id))!.requiredByAll)).toBe(true);

            // Old installations can contain duplicate assignments; the current command removes all
            // matching rows and must report the actual resulting count rather than subtracting one.
            await AppDataSource.getRepository(PackingAssignment).save([1, 2].map(() => ({
                entity: {id}, item: {id: item.id}, profile: {id: participant.id},
            })));
            expect((await packingController.readPackingList(id, sessionFor(participant))).data.counters).toEqual({participants: 0, open: 0, empty: 0});
            expect(await packingController.setPackingSelfAssignment(id, item.id, false, sessionFor(participant))).toMatchObject({selfAssigned: false, assignedCount: 0});
        }
    }));

    /**
     * Reject an item submitted under a different real list before testing a newly attached restricted Event.
     * The participant's prior standalone access must not authorize the current linked assignment command.
     * Reload assignments after the refusal so the case protects unchanged persistence as well as status codes.
     */
    it('rejects a foreign item and uses current parent admission after relinking', withIntegrationDatabaseFixture(async () => {
        const [id, item] = await createPackingListWithItem(owner.id);
        const [otherId] = await createPackingListWithItem(owner.id);
        await expect(packingController.setPackingSelfAssignment(otherId, item.id, true, sessionFor(participant))).rejects.toMatchObject({status: 404});

        // Relink before the command so current parent admission, rather than the former standalone context, governs.
        const eventId = await createIntegrationEvent(owner.id, 'Restricted packing parent');
        await adminService.updatePerms('packing', id, {public: 0, authenticated: 0, participant: PERM.ACCESS_VIEW});
        await changeEntityEvent('packing', (await packingService.getPackingListById(id))!, {eventId, expectedEventId: null}, sessionFor(owner));
        await expect(packingController.setPackingSelfAssignment(id, item.id, true, sessionFor(participant))).rejects.toMatchObject({status: 403});
        expect(await packingService.getPackingAssignments(id, participant.id)).toEqual([]);
    }));
});
