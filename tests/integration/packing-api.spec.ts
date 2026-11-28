
/**
 * Exercises Packing's versioned read, metadata and desired self-assignment operations against real ORM rows.
 * The shared guarded schema contains distinct owner, editor and participant accounts. Each tracked case
 * creates its own saved list/items and adds the exact audience or Personal policy it exercises.
 * Projection assertions cover privacy, relation names, parent navigation and method-specific editing.
 * Current-field comparisons, revocation, relinking/archival and actual last-place races protect saved outcomes.
 * Calls go directly to production operations rather than through HTTP or browser controls; drain hooks retain
 * unfinished SQL before closing the datasource, and no fixture replaces authorization, locks or persistence.
 */

import type {BasicEntityMetadataPatchContract} from '../../src/types/shared/ApiSchemas';
import {updateRootHeader} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {afterAll, beforeAll, describe, expect, it, afterEach} from 'vitest';
afterEach(drainIntegrationDatabaseFixtures);
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {readPermissionListActionView, readPermissionListItemEditBaseline} from '../../src/backend/modules/lists/reading';
import {setPermissionListSelfAssignment} from '../../src/backend/modules/lists/management/commands';
import {patchPermissionListItem} from '../../src/backend/modules/lists/management/itemCommands';
import {readPermissionListDescription, readPermissionListMetadata, savePermissionListDescription,
    savePermissionListMetadata} from '../../src/backend/modules/lists/metadata';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {
    archiveExpiredEntities, archivePermissionEntity, restorePermissionEntity, setPermissionAutomaticArchival,
} from '../../src/backend/modules/archive/lifecycle';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as adminService from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import * as eventService from '../../src/backend/modules/database/services/event/EventService';
import * as packingService from '../../src/backend/modules/database/services/lists/PackingService';
import {getListSnapshotRoot} from '../../src/backend/modules/database/services/lists/ListService';
import * as userService from '../../src/backend/modules/database/services/UserService';
import {
    changeIntegrationPermissionAssociation, createIntegrationEvent, createPackingListWithItem,
    persistIntegrationPermissionSession, persistIntegrationProfile,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, initializeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let editor: Profile;
let participant: Profile;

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
        await updateRootHeader('packing', id, 'uploads/private-storage-name.jpg');
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const editorAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const participantAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(participant));
        const ordinary = [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'self.contribute', responsibility: 'use', value: 'allow'},
        ] as const;
        await adminService.withLockedPermissionWrite(resource, [editor.id, participant.id], async manager => {
            await writePermissionDecisions(manager, resource, {kind: 'personal', profileId: editor.id}, [
                ...ordinary, {capability: 'participants.read', responsibility: 'use', value: 'allow'},
                {capability: 'resource.title.edit', responsibility: 'use', value: 'allow'},
            ]);
            await writePermissionDecisions(manager, resource, {kind: 'personal', profileId: participant.id}, ordinary);
        });
        await setPermissionListSelfAssignment('packing', id, item.id, true, participantAdmission);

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
        const view = await readPermissionListActionView('packing', id, editorAdmission);
        expect(view).toMatchObject({id, headerUrl: `/api/v1/packing-lists/${id}/header`,
            counters: {participants: 1, open: 0, empty: 0},
            capabilities: {editTitle: true, editDescription: false, selfAssign: true}});
        expect(view.items[0]).toMatchObject({selfAssigned: false, assignedCount: 1,
            assignees: [{name: participant.name}]});

        // Inspect the serialized boundary as well as selected fields so private values cannot hide elsewhere.
        const serialized = JSON.stringify(view);
        for (const hidden of ['ownerId', 'profileId', 'metadataRevision', 'email', 'private-storage-name', participant.id]) {
            expect(serialized).not.toContain(hidden);
        }

        // The edit representation admits only title; a mixed-field command must fail before any title write.
        const metadata = await readPermissionListMetadata('packing', id, editorAdmission);
        expect(metadata.values).toEqual({title: 'Camp packing list'});
        expect(metadata.view.editableFields).toEqual(['title']);
        await expect(savePermissionListMetadata('packing', id, {title: 'Must not save', description: 'Forged'},
            metadata.editToken, editorAdmission))
            .rejects.toMatchObject({status: 403});
        expect((await getListSnapshotRoot('packing', id))!.title).toBe('Camp packing list');
    }));

    /**
     * Attach the list to a real Event and qualify only Participant Read on the child.
     * Actual Event registration admits that participant's page without admitting a self-assignment.
     */
    it('admits registered event participants separately from assignment permission', withIntegrationDatabaseFixture(async () => {
        const [id, item] = await createPackingListWithItem(owner.id);
        const eventId = await createIntegrationEvent(owner.id, 'Packing admission');
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const editorAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const participantAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(participant));
        await changeIntegrationPermissionAssociation(resource, eventId, null, ownerAdmission);
        await adminService.withLockedPermissionWrite(resource, [], manager =>
            writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'participant'}, [read]));
        await expect(readPermissionListActionView('packing', id, editorAdmission)).rejects.toMatchObject({status: 403});
        await expect(readPermissionListActionView('packing', id, participantAdmission)).rejects.toMatchObject({status: 403});

        // Actual Event registration admits the linked page, independently of the self-assignment method grant.
        await eventService.register(eventId, '2027-06-01', '2027-06-03', participant.id);
        expect((await readPermissionListActionView('packing', id, participantAdmission)).capabilities.selfAssign).toBe(false);
        await expect(setPermissionListSelfAssignment('packing', id, item.id, true, participantAdmission)).rejects.toMatchObject({status: 403});
        await expect(readPermissionListActionView('packing', id, {})).rejects.toMatchObject({status: 403});
        expect(await packingService.getPackingAssignments(id, participant.id)).toEqual([]);
    }));

    /**
     * Grant a Guest only the child page and attach it to an Event with no broad audience grant.
     * Compare owner navigation with the Guest's hidden parent, then add separate management and Read grants.
     * Only parent Read shows its ID and URL. Withdrawing Read keeps the admitted child and saved relationship.
     */
    it('projects the event link only with independent parent view permission', withIntegrationDatabaseFixture(async () => {
        const [id] = await createPackingListWithItem(owner.id);
        const eventId = await createIntegrationEvent(owner.id, 'Private packing parent');
        const guest = await userService.createGuest('Packing-only guest');
        const profile = guest.profile;
        const child = {resourceType: 'packing', resourceId: id} as const;
        const parent = {resourceType: 'event', resourceId: eventId} as const;
        const personal = {kind: 'personal', profileId: profile.id} as const;
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        const navigate = {currentEventId: eventId, currentEventUrl: `/event/${eventId}`};
        const hidden = {currentEventId: null, currentEventUrl: null};
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const guestAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(profile));
        await adminService.withLockedPermissionWrite(child, [profile.id], manager =>
            writePermissionDecisions(manager, child, personal, [read]));
        await changeIntegrationPermissionAssociation(child, eventId, null, ownerAdmission);

        expect(await readPermissionListActionView('packing', id, ownerAdmission)).toMatchObject(navigate);
        expect(await readPermissionListActionView('packing', id, guestAdmission)).toMatchObject({id, ...hidden});
        await adminService.withLockedPermissionWrite(parent, [profile.id], manager =>
            writePermissionDecisions(manager, parent, personal, [
                {capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'},
            ]));
        expect(await readPermissionListActionView('packing', id, guestAdmission)).toMatchObject({id, ...hidden});

        await adminService.withLockedPermissionWrite(parent, [profile.id], manager => writePermissionDecisions(manager, parent, personal, [read]));
        expect(await readPermissionListActionView('packing', id, guestAdmission)).toMatchObject({id, ...navigate});
        await adminService.withLockedPermissionWrite(parent, [profile.id], manager =>
            writePermissionDecisions(manager, parent, personal, [{...read, value: 'inherit'}]));
        expect(await readPermissionListActionView('packing', id, guestAdmission)).toMatchObject({id, ...hidden});
        expect(await getListSnapshotRoot('packing', id)).toMatchObject({eventId});
    }));

    /** Bind each independent metadata case to its own persisted list and owner Session. */
    async function preparePackingMetadata() {
        const [id] = await createPackingListWithItem(owner.id);
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));

        /** Read the current metadata for the case's saved owner. */
        function read() { return readPermissionListMetadata('packing', id, ownerAdmission); }

        /** Bind the supplied sparse patch and comparison token to that same owner. */
        function save(patch: BasicEntityMetadataPatchContract, editToken: string | undefined) {
            return savePermissionListMetadata('packing', id, patch, editToken, ownerAdmission);
        }
        return {id, resource, ownerAdmission, read, save};
    }

    /** Exercise missing/weak evidence, normalization, and same-field versus disjoint metadata edits. */
    it('requires strong Packing metadata evidence and compares only the submitted fields', withIntegrationDatabaseFixture(async () => {
        const {read, save} = await preparePackingMetadata();
        const baseline = await read();
        await expect(save({title: 'No token'}, undefined)).rejects.toMatchObject({status: 428});
        await expect(save({title: 'Weak token'}, `W/${baseline.editToken}`)).rejects.toMatchObject({status: 412});

        // A valid matching token permits production normalization and returns the new current-field baseline.
        const saved = await save({title: '  Trimmed title  '}, baseline.editToken);
        expect(saved.values).toEqual({title: 'Trimmed title', description: 'Shared equipment'});
        expect(saved.editToken).not.toBe(baseline.editToken);

        // Title and description have independent baselines. A title edit must not reject an
        // untouched description, but a second edit to that same title remains a real conflict.
        await expect(save({title: 'Lost update'}, baseline.editToken)).rejects.toMatchObject({status: 412});
        const independent = await save({description: 'Independent description'}, baseline.editToken);
        const cleared = await save({description: ''}, independent.editToken);
        expect(cleared.values).toEqual({title: 'Trimmed title', description: null});
    }));

    /** Keep current-value evidence valid after restoration and reject competing writes to the touched field. */
    it('compares Packing metadata against service and narrow description writes', withIntegrationDatabaseFixture(async () => {
        const {id, ownerAdmission, read, save} = await preparePackingMetadata();
        const original = await read();
        await packingService.updatePackingListTitle(id, 'Intermediate title');
        await packingService.updatePackingListTitle(id, original.values.title!);
        expect(await read()).toEqual(original);
        await save({title: 'Current value still matches'}, original.editToken);

        // Both original description writers must invalidate a comparison of the changed description.
        const beforeServiceDescription = await read();
        await packingService.updatePackingListDescription(id, 'Service description');
        await expect(save({description: 'Stale'}, beforeServiceDescription.editToken)).rejects.toMatchObject({status: 412});

        const beforeNarrowDescription = await read();
        const narrow = await readPermissionListDescription('packing', id, ownerAdmission);
        await savePermissionListDescription('packing', id, {description: 'Description-only save'}, narrow.editToken,
            ownerAdmission, () => undefined);
        await expect(save({description: 'Stale'}, beforeNarrowDescription.editToken)).rejects.toMatchObject({status: 412});

        const beforeTitle = await read();
        await save({title: 'Current competing title'}, beforeTitle.editToken);
        await expect(save({title: 'Stale'}, beforeTitle.editToken)).rejects.toMatchObject({status: 412});
    }));

    /** Keep comparison evidence actor-bound and recheck current grants despite prior evidence. */
    it('binds Packing metadata evidence to its actor and rechecks revoked authority', withIntegrationDatabaseFixture(async () => {
        const {id, resource} = await preparePackingMetadata();
        const editorAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const participantAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(participant));
        const delegate = {kind: 'personal', profileId: editor.id} as const;
        const ordinary = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        const titleEdit = {capability: 'resource.title.edit', responsibility: 'use', value: 'allow'} as const;
        const descriptionEdit = {capability: 'resource.description.edit', responsibility: 'use', value: 'allow'} as const;
        await adminService.withLockedPermissionWrite(resource, [editor.id, participant.id], async manager => {
            await writePermissionDecisions(manager, resource, delegate, [ordinary, titleEdit]);
            await writePermissionDecisions(manager, resource, {kind: 'personal', profileId: participant.id}, [ordinary, titleEdit]);
        });
        const editorBaseline = await readPermissionListMetadata('packing', id, editorAdmission);
        await expect(savePermissionListMetadata('packing', id, {title: 'Other actor'}, editorBaseline.editToken, participantAdmission))
            .rejects.toMatchObject({status: 412});

        // An added independent field grant preserves the title comparison. Revoking Edit keeps ordinary Read only.
        await adminService.withLockedPermissionWrite(resource, [editor.id], manager => writePermissionDecisions(manager, resource, delegate, [
            descriptionEdit, {capability: 'description.read', responsibility: 'use', value: 'allow'},
        ]));
        await savePermissionListMetadata('packing', id, {title: 'Still authorized'}, editorBaseline.editToken, editorAdmission);
        const beforeRevocation = await readPermissionListMetadata('packing', id, editorAdmission);
        await adminService.withLockedPermissionWrite(resource, [editor.id], manager => writePermissionDecisions(manager, resource, delegate, [
            {...titleEdit, value: 'inherit'}, {...descriptionEdit, value: 'inherit'},
        ]));
        await expect(savePermissionListMetadata('packing', id, {title: 'Revoked'}, beforeRevocation.editToken, editorAdmission))
            .rejects.toMatchObject({status: 403});
        await expect(readPermissionListMetadata('packing', id, editorAdmission)).rejects.toMatchObject({status: 403});
        expect(await readPermissionListActionView('packing', id, editorAdmission)).toMatchObject({title: 'Still authorized'});
    }));

    /** A relink round trip and each archive/restore round trip restore the same comparison context. */
    it('restores Packing metadata evidence after relink and archive round trips', withIntegrationDatabaseFixture(async () => {
        const {id, resource, ownerAdmission, read, save} = await preparePackingMetadata();
        const eventId = await createIntegrationEvent(owner.id, 'Packing parent context');
        const baseline = await read();
        await changeIntegrationPermissionAssociation(resource, eventId, null, ownerAdmission);
        await changeIntegrationPermissionAssociation(resource, null, eventId, ownerAdmission);
        expect(await read()).toEqual(baseline);
        await save({title: 'After relink'}, baseline.editToken);

        // Verify the same comparison under both the direct and inherited archive path.
        await changeIntegrationPermissionAssociation(resource, eventId, null, ownerAdmission);
        for (const reference of [{type: 'packing' as const, id}, {type: 'event' as const, id: eventId}]) {
            const before = await read();
            await archivePermissionEntity(reference, ownerAdmission);
            await restorePermissionEntity(reference, ownerAdmission);
            expect(await read()).toEqual(before);
            await save({title: `${before.values.title} revised`}, before.editToken);
        }
    }));

    /** An automatic parent sweep changes inherited archival once and retains the untouched title comparison. */
    it('observes inherited Packing archival and repeat safety after an automatic parent sweep', withIntegrationDatabaseFixture(async () => {
        const {resource, ownerAdmission, read, save} = await preparePackingMetadata();
        const eventId = await createIntegrationEvent(owner.id, 'Packing automatic parent context');
        await changeIntegrationPermissionAssociation(resource, eventId, null, ownerAdmission);
        await setPermissionAutomaticArchival({type: 'event', id: eventId}, {paused: false}, ownerAdmission);
        await eventService.updateEventDates(eventId, '2000-01-01', '2000-01-02');
        const before = await read();
        await archiveExpiredEntities(0, new Date('2000-02-01T00:00:00Z'));
        const archived = await read();
        expect(archived.view.inheritedArchived).toBe(true);
        expect(archived.editToken).not.toBe(before.editToken);

        // A repeat sweep preserves the complete read result and an untouched title remains writable.
        await archiveExpiredEntities(0, new Date('2000-02-01T00:00:00Z'));
        expect(await read()).toEqual(archived);
        await save({title: 'After sweep'}, before.editToken);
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
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const editorAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const participantAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(participant));
        const resource = {resourceType: 'packing', resourceId: id} as const;
        await adminService.withLockedPermissionWrite(resource, [editor.id, participant.id], async manager => {
            for (const profile of [editor, participant]) await writePermissionDecisions(manager, resource, {kind: 'personal', profileId: profile.id}, [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {capability: 'self.contribute', responsibility: 'use', value: 'allow'},
            ]);
        });
        const metadata = await readPermissionListMetadata('packing', id, ownerAdmission);
        const view = await readPermissionListActionView('packing', id, participantAdmission);
        expect(view.items[0]).toMatchObject({selfAssigned: false, assignedCount: 0});

        // Desired membership is idempotent even at capacity; assignment changes do not change metadata evidence.
        for (let retry = 0; retry < 2; retry++) {
            expect(await setPermissionListSelfAssignment('packing', id, item.id, true, participantAdmission))
                .toEqual({listId: id, itemId: item.id, selfAssigned: true, assignedCount: 1, maxAssignees: 1});
        }
        expect(await readPermissionListMetadata('packing', id, ownerAdmission)).toEqual(metadata);
        const afterAssignment = await readPermissionListActionView('packing', id, participantAdmission);
        expect(afterAssignment.items[0]).toMatchObject({selfAssigned: true, assignedCount: 1});

        // A distinct account cannot take a full item; repeated removal still returns the actual empty membership.
        await expect(setPermissionListSelfAssignment('packing', id, item.id, true, editorAdmission)).rejects.toMatchObject({status: 409});
        for (let retry = 0; retry < 2; retry++) {
            expect(await setPermissionListSelfAssignment('packing', id, item.id, false, participantAdmission))
                .toMatchObject({selfAssigned: false, assignedCount: 0});
        }
        expect(await packingService.getPackingAssignments(id, participant.id)).toEqual([]);
        {

            // Run competing real transactions for one remaining place and inspect both outcomes and persisted count.
            const contenders = [editorAdmission, participantAdmission];
            const results = await Promise.allSettled(contenders.map(admission =>
                setPermissionListSelfAssignment('packing', id, item.id, true, admission)));
            expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
            expect(results.filter(result => result.status === 'rejected')).toEqual([
                expect.objectContaining({reason: expect.objectContaining({status: 409})}),
            ]);
            expect(await packingService.getPackingAssignmentCounts(id)).toEqual({[item.id]: 1});

            // End this actual race before the historical duplicate-row state.
            for (const admission of contenders) await setPermissionListSelfAssignment('packing', id, item.id, false, admission);
        }
        {
            const comparison = await readPermissionListItemEditBaseline('packing', id, item.id, ownerAdmission);
            await patchPermissionListItem('packing', id, item.id, {requiredByAll: true}, comparison.editToken, ownerAdmission);
            expect(Boolean((await packingService.getPackingItemById(item.id))!.requiredByAll)).toBe(true);

            // Old installations can contain duplicate assignments; the current command removes all
            // matching rows and must report the actual resulting count rather than subtracting one.
            await AppDataSource.getRepository(PackingAssignment).save([1, 2].map(() => ({
                entity: {id}, item: {id: item.id}, profile: {id: participant.id},
            })));
            expect((await readPermissionListActionView('packing', id, ownerAdmission)).counters).toEqual({participants: 0, open: 0, empty: 0});
            expect(await setPermissionListSelfAssignment('packing', id, item.id, false, participantAdmission)).toMatchObject({selfAssigned: false, assignedCount: 0});
            expect(await packingService.getPackingAssignments(id, participant.id)).toEqual([]);
        }
    }));

    /**
     * Reject an item submitted under a different real list before moving to a restricted Event.
     * Registration at the first Event does not qualify an assignment under the new Event.
     * Reload assignments after the refusal so the case protects unchanged persistence as well as status codes.
     */
    it('rejects a foreign item and uses current parent admission after relinking', withIntegrationDatabaseFixture(async () => {
        const [id, item] = await createPackingListWithItem(owner.id);
        const [otherId] = await createPackingListWithItem(owner.id);
        const sourceId = await createIntegrationEvent(owner.id, 'Original packing parent');
        const eventId = await createIntegrationEvent(owner.id, 'Restricted packing parent');
        const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(participant));
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const other = {resourceType: 'packing', resourceId: otherId} as const;
        const cells = [{capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'self.contribute', responsibility: 'use', value: 'allow'}] as const;
        await adminService.withLockedPermissionWrite(other, [participant.id], manager => writePermissionDecisions(
            manager, other, {kind: 'personal', profileId: participant.id}, cells));
        await expect(setPermissionListSelfAssignment('packing', otherId, item.id, true, admission)).rejects.toMatchObject({status: 404});

        await changeIntegrationPermissionAssociation(resource, sourceId, null, ownerAdmission);
        await eventService.register(sourceId, '2027-06-01', '2027-06-03', participant.id);
        await adminService.withLockedPermissionWrite(resource, [], manager => writePermissionDecisions(
            manager, resource, {kind: 'audience', audience: 'participant'}, cells));
        await expect(setPermissionListSelfAssignment('packing', id, item.id, true, admission)).resolves.toMatchObject({selfAssigned: true});
        await expect(setPermissionListSelfAssignment('packing', id, item.id, false, admission)).resolves.toMatchObject({selfAssigned: false});
        await changeIntegrationPermissionAssociation(resource, eventId, sourceId, ownerAdmission);
        expect(await getListSnapshotRoot('packing', id)).toMatchObject({eventId});
        await expect(setPermissionListSelfAssignment('packing', id, item.id, true, admission)).rejects.toMatchObject({status: 403});
        expect(await packingService.getPackingAssignments(id, participant.id)).toEqual([]);
    }));
});
