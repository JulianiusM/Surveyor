
/**
 * Exercises direct property admission, real persistence and Event discovery/reassociation with captured server-side
 * Profile actors. Child consent, destination authority and ordinary page admission stay distinct.
 * These direct callers cover persisted fields and narrowed projections, not HTTP transport or browser controls.
 */
import {afterAll, afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import * as surveyController from '../../src/backend/controller/surveyController';
import {readPreparedPermissionAssociation, reviewPreparedPermissionAssociation,
    savePreparedPermissionAssociation} from '../../src/backend/controller/entity/access';
import {changePermissionAssociation, readPermissionAssociation} from '../../src/backend/modules/event/linkage';
import {archivePermissionEntity} from '../../src/backend/modules/archive/lifecycle';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {PermissionAudiencePolicy} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as adminService from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import * as eventService from '../../src/backend/modules/database/services/event/EventService';
import * as packingService from '../../src/backend/modules/database/services/lists/PackingService';
import {getListSnapshotRoot} from '../../src/backend/modules/database/services/lists/ListService';
import * as surveyService from '../../src/backend/modules/database/services/SurveyService';
import type {PermissionStoredDecision, SessionLike} from '../../src/types/server/PermissionTypes';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {readPermissionEventMetadata, saveCurrentPermissionEventMetadata} from '../../src/backend/modules/event/management/metadata';
import {readPermissionEventPickerOptions} from '../../src/backend/modules/event/reading/discovery';
import {readPermissionListDescription, readPermissionListMetadata, readPermissionListSettings,
    savePermissionListDescription, savePermissionListMetadata} from '../../src/backend/modules/lists/metadata';
import {readPermissionListActionView} from '../../src/backend/modules/lists/reading';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {ordinaryPermissionSession, readPermissionResourceEntry} from '../../src/backend/modules/permissions/reading/reading';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {
    createIntegrationEvent, createPackingListWithItem, createSurveyWithCombinations, persistIntegrationPermissionSession, persistIntegrationProfile,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let editor: Profile;
let outsider: Profile;

const eventConnectionUses: PermissionStoredDecision[] = [
    {capability: 'connections.read', responsibility: 'use', value: 'allow'},
    {capability: 'connections.manage', responsibility: 'use', value: 'allow'},
];

/** Build the direct caller’s account/Profile authority from its persisted fixture identity. */
function sessionFor(profile: Profile): SessionLike {
    return {profile, auth: {user: profile.user!}};
}

/**
 * Initialize the guarded schema and independent owner/editor/outsider actors used by property and linkage cases.
 */
const preparePropertyFixture = withIntegrationDatabaseFixture(async () => {
    await initializeIntegrationDatabase();
    owner = await persistIntegrationProfile({name: 'Property owner'});
    editor = await persistIntegrationProfile({name: 'Property editor'});
    outsider = await persistIntegrationProfile({name: 'Other property owner'});
});

// Expose a zero-argument suite hook to Vitest while retaining the tracked initializer's complete lifetime.
beforeAll(async () => { await preparePropertyFixture(); }, 120_000);

afterEach(drainIntegrationDatabaseFixtures);

/** Drain fixture work before closing the shared database owner. */
afterAll(async () => {
    await drainIntegrationDatabaseFixtures();
    await closeIntegrationDatabase();
});

/** Separate field-level presentation/admission from whole-patch validation and actual property persistence. */
describe('entity property permissions and atomic persistence', () => {

    /**
     * Grant only title editing, refuse forged metadata before writing and verify an authorized title preserves
     * description.
     */
    it('projects only title data for a title-only editor and rejects forged metadata', withIntegrationDatabaseFixture(async () => {
        const [id] = await createPackingListWithItem(owner.id);
        const resource = {resourceType: 'packing', resourceId: id} as const;
        await adminService.withLockedPermissionWrite(resource, [editor.id], manager =>
            writePermissionDecisions(manager, resource, {kind: 'personal', profileId: editor.id}, [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {capability: 'resource.title.edit', responsibility: 'use', value: 'allow'},
            ]));
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const list = (await getListSnapshotRoot('packing', id))!;
        const projection = await readPermissionListMetadata('packing', id, admission);
        expect(projection.view.editableFields).toEqual(['title']);
        expect(projection.values).toEqual({title: list.title});
        expect((await readPermissionListSettings('packing', id, admission)).capabilities)
            .toMatchObject({linkEvent: false, editHeader: false, remove: false});
        await expect(savePermissionListMetadata('packing', id, {title: 'Allowed', description: 'Forbidden'}, projection.editToken, admission))
            .rejects.toMatchObject({status: 403});
        expect(await getListSnapshotRoot('packing', id)).toMatchObject({title: list.title, description: list.description});
        await savePermissionListMetadata('packing', id, {title: 'Saved title'}, projection.editToken, admission);
        expect(await getListSnapshotRoot('packing', id)).toMatchObject({title: 'Saved title', description: list.description});
    }));

    /**
     * Refuse an invalid combined patch before either field saves, then exercise explicit empty-description clearing.
     */
    it('validates the entire basic property update before saving either field', withIntegrationDatabaseFixture(async () => {
        const [id] = await createPackingListWithItem(owner.id);
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const initial = await readPermissionListMetadata('packing', id, admission);
        const saved = await savePermissionListMetadata('packing', id, {title: '  Saved title  ', description: 'Saved description'},
            initial.editToken, admission);
        expect(saved.values).toEqual({title: 'Saved title', description: 'Saved description'});
        await expect(async () => savePermissionListMetadata('packing', id, {title: 'Must not save', description: 'x'.repeat(16001)},
            saved.editToken, admission)).rejects.toMatchObject({status: 400});
        expect(await getListSnapshotRoot('packing', id)).toMatchObject(saved.values);
        const description = await readPermissionListDescription('packing', id, admission);
        const prepare = vi.fn();
        const cleared = await savePermissionListDescription('packing', id, {description: ''}, description.editToken, admission, prepare);
        expect(prepare).toHaveBeenCalledExactlyOnceWith(cleared);
        expect(cleared.description).toBeNull();
        expect(await getListSnapshotRoot('packing', id)).toMatchObject({title: 'Saved title', description: null});
    }));

    /** Retain Survey’s owner-only metadata rule even when another Profile has a named policy. */
    it('keeps survey property writes owner-only despite general permission rows', withIntegrationDatabaseFixture(async () => {
        const [id] = await createSurveyWithCombinations(owner.id);
        const resource = {resourceType: 'survey', resourceId: id} as const;
        await adminService.withLockedPermissionWrite(resource, [editor.id], manager =>
            writePermissionDecisions(manager, resource, {kind: 'personal', profileId: editor.id}, [
                {capability: 'resource.title.edit', responsibility: 'use', value: 'allow'},
            ]));
        await expect(surveyController.readSurveyMetadata(id, sessionFor(editor))).rejects.toMatchObject({status: 403});
        await expect(surveyController.patchSurveyMetadata(id, {title: 'Forbidden'}, sessionFor(editor))).rejects.toMatchObject({status: 403});
        await surveyController.patchSurveyMetadata(id, {title: 'Owner title'}, sessionFor(owner));
        expect((await surveyService.getSurveyById(id))!.title).toBe('Owner title');
    }));

    /**
     * Require Configure Event for registration flags, and keep other native flags unchanged during a sparse dietary edit.
     */
    it('requires Configure Event for registration flags and keeps sparse dietary edits independent', withIntegrationDatabaseFixture(async () => {
        const id = await createIntegrationEvent(owner.id, 'Canonical property permissions');
        await eventService.updateEventProperties(id, {allowRegDateUpdatesAfterDeadline: false,
            allowRegCancelationAfterDeadline: false, allowRegDietUpdateAfterDeadline: false, requireDietaryInfo: true});
        const resource = {resourceType: 'event', resourceId: id} as const;
        const target = {kind: 'personal', profileId: editor.id} as const;
        await adminService.withLockedPermissionWrite(resource, [editor.id], manager =>
            writePermissionDecisions(manager, resource, target, [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]));
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const diet = {allowRegDietUpdateAfterDeadline: true, requireDietaryInfo: false};
        for (const patch of [{allowRegDateUpdatesAfterDeadline: true}, {allowRegCancelationAfterDeadline: true}, diet]) {
            await expect(saveCurrentPermissionEventMetadata(id, patch, undefined, admission)).rejects.toMatchObject({status: 403});
        }
        await adminService.withLockedPermissionWrite(resource, [editor.id], manager =>
            writePermissionDecisions(manager, resource, target, [{capability: 'event.configure', responsibility: 'use', value: 'allow'}]));
        const baseline = await readPermissionEventMetadata(id, admission);
        expect(baseline.values).toMatchObject({allowRegDateUpdatesAfterDeadline: false, allowRegCancelationAfterDeadline: false,
            allowRegDietUpdateAfterDeadline: false, requireDietaryInfo: true});
        await saveCurrentPermissionEventMetadata(id, diet, baseline.editToken, admission);
        const saved = (await eventService.getEventById(id))!;
        expect(Boolean(saved.allowRegDateUpdatesAfterDeadline)).toBe(false);
        expect(Boolean(saved.allowRegCancelationAfterDeadline)).toBe(false);
        expect(Boolean(saved.allowRegDietUpdateAfterDeadline)).toBe(true);
        expect(Boolean(saved.requireDietaryInfo)).toBe(false);
    }));

    /**
     * Project the saved zoned deadline, refuse invalid combined dates and retain untouched dates/zone on a
     * title-only write.
     */
    it('keeps dates and zoned deadline untouched on title-only saves and rejects invalid combined dates atomically', withIntegrationDatabaseFixture(async () => {
        const id = await createIntegrationEvent(owner.id, 'Atomic event properties');
        await eventService.updateEventProperties(id, {bindingDeadline: '2027-06-01T10:30:00Z', timezone: 'Europe/Berlin'});
        const event = (await eventService.getEventById(id))!;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const projection = await readPermissionEventMetadata(id, admission);
        expect(projection.values.bindingDeadline).toBe('2027-06-01T12:30:00');
        await expect(saveCurrentPermissionEventMetadata(id, {title: 'Must not save', startDate: '2027-08-01'},
            projection.editToken, admission)).rejects.toMatchObject({status: 400});
        expect((await eventService.getEventById(id))!.title).toBe(event.title);
        await saveCurrentPermissionEventMetadata(id, {title: 'Only title'}, projection.editToken, admission);
        const saved = (await eventService.getEventById(id))!;
        expect(saved.startDate).toBe(event.startDate);
        expect(saved.bindingDeadline).toEqual(event.bindingDeadline);
        expect(saved.timezone).toBe('Europe/Berlin');
    }));
});

/** Keep candidate discovery private and recheck current source/destination authority during reassociation. */
describe('authorized event discovery and reassociation', () => {

    /** Search a literal wildcard-containing title and exclude a similarly named ordinary title. */
    it('treats search wildcard characters as literal title text', withIntegrationDatabaseFixture(async () => {
        const exact = await createIntegrationEvent(editor.id, 'Picker literal 100%_done!');
        await createIntegrationEvent(editor.id, 'Picker literal 100-percent-done!');
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const result = await readPermissionEventPickerOptions({q: '100%_done!'}, admission);
        expect(result.items.map(item => item.id)).toEqual([exact]);
    }));

    /**
     * Discover an ended archived destination through real participant authority and refuse an unrelated Profile.
     */
    it('includes archived ended destinations and participant-derived attachment grants', withIntegrationDatabaseFixture(async () => {
        const id = await createIntegrationEvent(owner.id, 'Historical picker destination');
        await eventService.updateEventDates(id, '2000-01-01', '2000-01-02');
        await archivePermissionEntity({type: 'event', id}, captureApiSessionAdmission(await persistIntegrationPermissionSession(owner)));
        await eventService.register(id, '2000-01-01', '2000-01-02', editor.id);
        const resource = {resourceType: 'event', resourceId: id} as const;
        await adminService.withLockedPermissionWrite(resource, [], manager =>
            writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'participant'}, eventConnectionUses));
        const admitted = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const denied = captureApiSessionAdmission(await persistIntegrationPermissionSession(outsider));
        const result = await readPermissionEventPickerOptions({q: 'Historical picker destination', selectedId: id}, admitted);
        expect(result).toEqual({items: [{id, title: 'Historical picker destination'}],
            selected: {id, title: 'Historical picker destination'}, nextCursor: null, supportsDetailFilters: false});
        expect((await eventService.getEventById(id))!).toMatchObject({endDate: '2000-01-02', archivedAt: expect.any(Date)});
        const unrelated = await readPermissionEventPickerOptions({q: 'Historical picker destination', selectedId: id}, denied);
        expect(unrelated).toMatchObject({items: [], selected: null, nextCursor: null});
    }));

    /**
     * Inspect real SQL candidate results and bounded private cursors across all grant sources after a denied prefix.
     */
    it('prefilters a denied prefix and pages every grant source without exposing denied events', withIntegrationDatabaseFixture(async () => {
        const events: Array<Partial<Event>> = [];
        const personal: Array<Partial<PermissionPersonalPolicy>> = [];
        const audiences: Array<Partial<PermissionAudiencePolicy>> = [];
        const registrations: Array<Partial<EventRegistration>> = [];
        const expectedIds: string[] = [];
        const deniedIds: string[] = [];

        // Reuse one identity per distinct denial/cursor boundary. Checking every
        // denied row would repeat the same privacy oracle thousands of times.
        const deniedBoundaryIndices = [
            1, // Matches the denied-only terminal search below.
            97, // Last ordinary dense-prefix denial.
            98, // Participant grant without the required registration.
            99, // Read-only connection immediately before jointly authorized rows.
            172, // Last ungranted row beyond the authorized cursor range.
        ];

        // One entire raw candidate batch is denied before 72 authorized roots.
        // The actual candidate-query observations below distinguish SQL filtering
        // from silently scanning extra batches in application memory.
        for (let index = 0; index < 173; index++) {
            const id = `eac00000-0000-4000-8000-${String(index).padStart(12, '0')}`;
            const grant = index === 98 ? 6 : index === 99 ? 7
                : index < 100 || index === 172 ? -1 : (index - 100) % 6;
            const allowed = grant >= 0 && grant < 6;
            events.push({id, owner: grant === 0 ? editor : outsider,
                title: `Scale picker ${allowed ? 'z-allowed' : 'private'} ${index}`,
                startDate: '2000-01-01', endDate: '2000-01-02'});
            if (allowed) expectedIds.push(id);
            else if (deniedBoundaryIndices.includes(index)) deniedIds.push(id);
            if (grant === 1 || grant === 7) personal.push({resourceType: 'event', resourceId: id,
                profile: editor, policyData: inlinePolicyData('event', grant === 1 ? eventConnectionUses : eventConnectionUses.slice(0, 1))});
            if (grant >= 2 && grant <= 6) {
                const selected = {2: 'everyone', 3: 'profile', 4: 'fullAccount', 5: 'participant', 6: 'participant'} as const;
                audiences.push({resourceType: 'event', resourceId: id, audience: selected[grant as keyof typeof selected],
                    policyData: inlinePolicyData('event', eventConnectionUses)});
            }

            // Participant defaults alone do not qualify: the adjacent grant=6 rows have
            // the same bit but no registration. This catches an overly broad SQL prefilter.
            if (grant === 5) registrations.push({event: {id} as Event, profile: editor,
                arrivalDate: '2000-01-01', departureDate: '2000-01-02'});
        }
        await AppDataSource.getRepository(Event).insert(events);
        await AppDataSource.getRepository(PermissionPersonalPolicy).insert(personal);
        await AppDataSource.getRepository(PermissionAudiencePolicy).insert(audiences);
        await AppDataSource.getRepository(EventRegistration).insert(registrations);
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const otherProfile = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));

        const received: string[] = [];
        let cursor: string | undefined;
        const pageSizes: number[] = [];

        // Observe actual SQL authorizing IDs before page and lookahead projection.
        const candidateQueries = vi.spyOn(adminService, 'getPermissionEventConnectionChoiceIds');
        try {
            do {
                const previousQueries = candidateQueries.mock.results.length;
                const page = await readPermissionEventPickerOptions({q: 'Scale picker', cursor}, admission);
                const observations = candidateQueries.mock.results.slice(previousQueries);
                expect(observations).toHaveLength(1);
                const observation = observations[0]!;
                if (observation.type !== 'return') throw new Error('The actual candidate query did not return');
                const candidates = await observation.value;
                expect(candidates.map(candidate => candidate.id)).toEqual(expectedIds.slice(received.length, received.length + 26));
                const serializedPage = JSON.stringify(page);
                expect(serializedPage).not.toContain('Scale picker private');

                // Representative denied identities must be absent from the entire
                // response, including cursor metadata, not only the visible items.
                for (const deniedId of deniedIds) expect(serializedPage).not.toContain(deniedId);
                pageSizes.push(page.items.length);
                received.push(...page.items.map(item => item.id));
                if (!cursor && page.nextCursor) {

                    // Tokens bind navigation to the original title filter and Profile without disclosing plaintext identities.
                    expect(page.nextCursor).not.toContain(expectedIds[24]);
                    await expect(readPermissionEventPickerOptions({q: 'Other filter', cursor: page.nextCursor}, admission)).rejects.toMatchObject({status: 400});
                    await expect(readPermissionEventPickerOptions({q: 'Scale picker', cursor: page.nextCursor}, otherProfile)).rejects.toMatchObject({status: 400});
                }
                cursor = page.nextCursor ?? undefined;
                expect(pageSizes.length).toBeLessThanOrEqual(3);
            } while (cursor);
            expect(pageSizes).toEqual([25, 25, 22]);
            expect(received).toEqual(expectedIds);
            expect(new Set(received).size).toBe(received.length);

            // Reuse the same denied rows to protect an empty authorized result and
            // terminal cursor, without a second expensive sparse-discovery fixture.
            const previousQueries = candidateQueries.mock.results.length;
            const terminal = await readPermissionEventPickerOptions({q: 'Scale picker private 1'}, admission);
            expect(candidateQueries.mock.results.length - previousQueries).toBe(1);
            const terminalQuery = candidateQueries.mock.results[previousQueries]!;
            if (terminalQuery.type !== 'return') throw new Error('The actual terminal query did not return');
            expect(await terminalQuery.value).toEqual([]);
            expect(terminal).toMatchObject({items: [], nextCursor: null});
            const serializedTerminal = JSON.stringify(terminal);
            for (const deniedId of deniedIds) expect(serializedTerminal).not.toContain(deniedId);
        } finally {
            candidateQueries.mockRestore();
        }
    }));

    /**
     * Require destination attachment authority independently of child ownership while preserving items and direct
     * versus inherited archive state.
     */
    it('requires destination authority even for a child owner and preserves committed items', withIntegrationDatabaseFixture(async () => {
        const [id, item] = await createPackingListWithItem(owner.id);
        const targetId = await createIntegrationEvent(outsider.id, 'Other owner destination');
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const destination = {resourceType: 'event', resourceId: targetId} as const;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const destinationOwner = captureApiSessionAdmission(await persistIntegrationPermissionSession(outsider));
        const baseline = await readPermissionAssociation(resource, sessionFor(owner));
        const draft = {eventId: targetId, expectedEventId: null, editToken: baseline.editToken};
        await expect(changePermissionAssociation(resource, draft, sessionFor(owner))).rejects.toMatchObject({status: 403});
        await adminService.withLockedPermissionWrite(destination, [owner.id], manager =>
            writePermissionDecisions(manager, destination, {kind: 'personal', profileId: owner.id}, [
                ...eventConnectionUses, {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            ]));
        await archivePermissionEntity({type: 'event', id: targetId}, destinationOwner);
        await expect(changePermissionAssociation(resource, draft, sessionFor(owner))).resolves.toEqual({changed: true, eventId: targetId});
        expect((await readPermissionListSettings('packing', id, admission)).archive).toMatchObject({inherited: true, direct: false});
        expect((await getListSnapshotRoot('packing', id))!.eventId).toBe(targetId);
        expect((await packingService.getPackingItems(id)).map(row => row.id)).toContain(item.id);
        await archivePermissionEntity({type: 'packing', id}, admission);
        const linked = await readPermissionAssociation(resource, sessionFor(owner));
        await expect(changePermissionAssociation(resource, {eventId: null, expectedEventId: targetId, editToken: linked.editToken},
            sessionFor(owner))).resolves.toEqual({changed: true, eventId: null});
        expect((await readPermissionListSettings('packing', id, admission)).archive).toMatchObject({inherited: false, direct: true});
        expect((await getListSnapshotRoot('packing', id))!.eventId).toBeNull();
    }));

    /**
     * Evaluate participant grants against the old relationship and refuse stale relink/property writes after another
     * association commits.
     */
    it('checks child grants against the old event and blocks stale relationship/property writes', withIntegrationDatabaseFixture(async () => {
        const [id] = await createPackingListWithItem(owner.id);
        const sourceId = await createIntegrationEvent(owner.id, 'Source event');
        const targetId = await createIntegrationEvent(owner.id, 'Target event');
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const destination = {resourceType: 'event', resourceId: targetId} as const;
        await adminService.withLockedPermissionWrite(resource, [], manager =>
            writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'participant'}, eventConnectionUses));
        await adminService.withLockedPermissionWrite(destination, [], manager =>
            writePermissionDecisions(manager, destination, {kind: 'audience', audience: 'participant'}, eventConnectionUses));
        await eventService.register(targetId, '2027-06-01', '2027-06-03', editor.id);
        await expect(changePermissionAssociation(resource, {eventId: targetId, expectedEventId: null},
            sessionFor(editor))).rejects.toMatchObject({status: 403});
        const initial = await readPermissionAssociation(resource, sessionFor(owner));
        await changePermissionAssociation(resource, {eventId: sourceId, expectedEventId: null, editToken: initial.editToken}, sessionFor(owner));
        const source = await readPermissionAssociation(resource, sessionFor(owner));
        const oldMetadata = await readPermissionListMetadata('packing', id, sessionFor(owner));
        await changePermissionAssociation(resource, {eventId: targetId, expectedEventId: sourceId, editToken: source.editToken}, sessionFor(owner));
        await expect(changePermissionAssociation(resource, {eventId: null, expectedEventId: sourceId, editToken: source.editToken},
            sessionFor(owner))).rejects.toMatchObject({status: 412});
        const current = await readPermissionAssociation(resource, sessionFor(owner));
        await expect(changePermissionAssociation(resource, {eventId: null, expectedEventId: sourceId, editToken: current.editToken},
            sessionFor(owner))).rejects.toMatchObject({status: 409});

        // An association comparison protects the relationship. The sparse property writer compares only submitted fields.
        const currentMetadata = await readPermissionListMetadata('packing', id, sessionFor(owner));
        await savePermissionListMetadata('packing', id, {title: 'Current title'}, currentMetadata.editToken, sessionFor(owner));
        await expect(savePermissionListMetadata('packing', id, {title: 'Stale title'}, oldMetadata.editToken,
            sessionFor(owner))).rejects.toMatchObject({status: 412});
        expect(await getListSnapshotRoot('packing', id)).toMatchObject({eventId: targetId, title: 'Current title'});
    }));

    /** Withdraw ordinary parent authority while retaining the independently admitted connection comparison. */
    it('does not reveal an unviewable parent in projected edit data', withIntegrationDatabaseFixture(async () => {
        const [id] = await createPackingListWithItem(owner.id);
        const targetId = await createIntegrationEvent(outsider.id, 'Private parent title');
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const destination = {resourceType: 'event', resourceId: targetId} as const;
        const personal = {kind: 'personal', profileId: owner.id} as const;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        await adminService.withLockedPermissionWrite(destination, [owner.id], manager =>
            writePermissionDecisions(manager, destination, personal, [
                ...eventConnectionUses, {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            ]));
        const initial = await readPermissionAssociation(resource, sessionFor(owner));
        await changePermissionAssociation(resource, {eventId: targetId, expectedEventId: null, editToken: initial.editToken}, sessionFor(owner));
        expect((await readPermissionListSettings('packing', id, admission)).currentEvent).toMatchObject({id: targetId, url: `/event/${targetId}`});
        await adminService.withLockedPermissionWrite(destination, [owner.id], manager =>
            writePermissionDecisions(manager, destination, personal, [{capability: 'resource.read', responsibility: 'use', value: 'deny'}]));
        const projection = await readPermissionListSettings('packing', id, admission);
        expect(projection.currentEvent).toEqual({id: targetId, title: 'Private parent title', startDate: null, endDate: null, url: null});
        const current = await readPermissionAssociation(resource, sessionFor(owner));
        await expect(changePermissionAssociation(resource, {eventId: randomUUID(), expectedEventId: targetId, editToken: current.editToken},
            sessionFor(owner))).rejects.toMatchObject({status: 404});
    }));

    /**
     * Re-evaluate actual ordinary page admission after moving or unlinking the child under a separate grant.
     */
    it('uses the page admission rule after linking and unlinking with changed participant grants', withIntegrationDatabaseFixture(async () => {
        const sourceId = await createIntegrationEvent(owner.id, 'Admission source');
        const targetId = await createIntegrationEvent(outsider.id, 'Admission destination');
        const id = await packingService.createPackingListTx(owner.id, 'Admission child', '', [], sourceId);
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const destination = {resourceType: 'event', resourceId: targetId} as const;
        const personal = {kind: 'personal', profileId: editor.id} as const;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const reader = ordinaryPermissionSession(sessionFor(editor), admission);
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        await eventService.register(sourceId, '2027-06-01', '2027-06-03', editor.id);
        await adminService.withLockedPermissionWrite(resource, [editor.id], async manager => {
            await writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'participant'}, [read]);
            await writePermissionDecisions(manager, resource, personal, eventConnectionUses);
        });
        await adminService.withLockedPermissionWrite(destination, [editor.id], manager =>
            writePermissionDecisions(manager, destination, personal, eventConnectionUses));
        expect(await readPermissionListActionView('packing', id, reader)).toMatchObject({id, title: 'Admission child'});

        // The source registration stops admitting ordinary child content after a confirmed move.
        const source = await readPreparedPermissionAssociation(resource, admission);
        const move = {eventId: targetId, expectedEventId: sourceId, editToken: source.editToken};
        const moveReview = await reviewPreparedPermissionAssociation(resource, admission, move);
        expect(await savePreparedPermissionAssociation(resource, admission, move,
            {reviewToken: moveReview.reviewToken, prospectiveGroupIds: moveReview.prospectiveGroupIds})).toEqual({changed: true, eventId: targetId});
        expect(await readPermissionResourceEntry({resource, session: reader})).toMatchObject({kind: 'denied', status: 403});
        await expect(readPermissionListActionView('packing', id, reader)).rejects.toMatchObject({status: 403});

        // Connection authority still allows unlinking. Standalone content needs its own approved Read.
        const linked = await readPreparedPermissionAssociation(resource, admission);
        const unlink = {eventId: null, expectedEventId: targetId, editToken: linked.editToken};
        const unlinkReview = await reviewPreparedPermissionAssociation(resource, admission, unlink);
        expect(await savePreparedPermissionAssociation(resource, admission, unlink,
            {reviewToken: unlinkReview.reviewToken, prospectiveGroupIds: unlinkReview.prospectiveGroupIds})).toEqual({changed: true, eventId: null});
        expect(await readPermissionResourceEntry({resource, session: reader})).toMatchObject({kind: 'denied', status: 403});
        await adminService.withLockedPermissionWrite(resource, [], manager =>
            writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'profile'}, [read]));
        expect(await readPermissionListActionView('packing', id, reader)).toMatchObject({id, title: 'Admission child'});
    }));

    /**
     * Prove an Event owner's mandatory connection access while ordinary Participant Read needs registration.
     */
    it('qualifies an Event owner without registration for the linked child connection only', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(editor.id, 'Owner membership parity');
        const id = await packingService.createPackingListTx(owner.id, 'Other owner child', '', [], eventId);
        const resource = {resourceType: 'packing', resourceId: id} as const;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(editor));
        const reader = ordinaryPermissionSession(sessionFor(editor), admission);
        await adminService.withLockedPermissionWrite(resource, [], manager =>
            writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'participant'}, [
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            ]));
        expect(await eventService.getRegistrationFor(editor.id, eventId)).toBeNull();
        await expect(readPermissionListActionView('packing', id, reader)).rejects.toMatchObject({status: 403});
        const current = await readPreparedPermissionAssociation(resource, admission);
        expect(current.connection).toEqual({resource, title: 'Other owner child', ownerName: owner.name,
            event: {id: eventId, title: 'Owner membership parity'}});
        const draft = {eventId: null, expectedEventId: eventId, editToken: current.editToken};
        const review = await reviewPreparedPermissionAssociation(resource, admission, draft);
        expect(await savePreparedPermissionAssociation(resource, admission, draft,
            {reviewToken: review.reviewToken, prospectiveGroupIds: review.prospectiveGroupIds})).toEqual({changed: true, eventId: null});
        expect((await getListSnapshotRoot('packing', id))!.eventId).toBeNull();
    }));
});
