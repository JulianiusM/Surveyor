
/**
 * Exercises direct property admission, real persistence and Event discovery/reassociation with captured server-side
 * Profile actors. Existing legacy grant evaluation, destination authority and page-admission rules stay distinct.
 * These direct callers cover persisted fields and narrowed projections, not HTTP transport or browser controls.
 */
import {authorizeEventLink, getEventLinkOptions} from '../../src/backend/modules/event/linkage';
import {afterAll, afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import * as eventController from '../../src/backend/controller/eventController';
import * as packingController from '../../src/backend/controller/packingController';
import * as surveyController from '../../src/backend/controller/surveyController';
import { getEntityPropertyPresentation, requireEntityPropertyUpdate } from '../../src/backend/controller/entity/properties';
import {canAccessEntityView, changeEntityEvent} from '../../src/backend/modules/event/linkage';
import {archiveEntity} from '../../src/backend/modules/entityArchival';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {EntityAdminAssignment} from '../../src/backend/modules/database/entities/permissions/EntityAdminAssignment';
import {EntityPermissions} from '../../src/backend/modules/database/entities/permissions/EntityPermissions';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as adminService from '../../src/backend/modules/database/services/EntityAdminService';
import * as eventService from '../../src/backend/modules/database/services/EventService';
import * as packingService from '../../src/backend/modules/database/services/PackingService';
import * as surveyService from '../../src/backend/modules/database/services/SurveyService';
import {PERM} from '../../src/backend/modules/lib/permissions';
import {buildPermBundle} from '../../src/backend/modules/permissions/legacy/evaluation';
import type {SessionLike} from '../../src/types/server/PermissionTypes';
import {
    createIntegrationEvent, createPackingListWithItem, createSurveyWithCombinations, persistIntegrationProfile,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

let owner: Profile;
let editor: Profile;
let outsider: Profile;

/** Build the direct caller’s account/Profile authority from its persisted fixture identity. */
function sessionFor(profile: Profile): SessionLike {
    return {profile, auth: {user: profile.user!}};
}

/** Evaluate the saved Event subject through the real legacy permission bundle for the selected Profile. */
async function eventPermissions(event: Event, profile: Profile) {
    return buildPermBundle({entityType: 'event', entityId: event.id, ownerId: event.ownerId, eventId: event.id}, [], sessionFor(profile));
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
        await adminService.addAdmin('packing', id, editor.id, PERM.EDIT_TITLE);
        const list = (await packingService.getPackingListById(id))!;
        const projection = await getEntityPropertyPresentation('packing', list, sessionFor(editor));
        expect(projection.editableFields).toEqual(['title']);
        expect(projection.values).toEqual({title: list.title});
        expect(projection).toMatchObject({canLinkEvent: false, canEditHeader: false, canDelete: false});
        await expect(requireEntityPropertyUpdate('packing', list, {title: 'Allowed', description: 'Forbidden'}, sessionFor(editor)))
            .rejects.toMatchObject({status: 403});
        await requireEntityPropertyUpdate('packing', list, {title: 'Saved title'}, sessionFor(editor));
        await packingController.updateProperties(list, {title: 'Saved title'});
        expect(await packingService.getPackingListById(id)).toMatchObject({title: 'Saved title', description: list.description});
    }));

    /**
     * Refuse an invalid combined patch before either field saves, then exercise explicit empty-description clearing.
     */
    it('validates the entire basic property update before saving either field', withIntegrationDatabaseFixture(async () => {
        const [id] = await createPackingListWithItem(owner.id);
        const list = (await packingService.getPackingListById(id))!;
        await expect(packingController.updateProperties(list, {title: 'Must not save', description: 'x'.repeat(16001)})).rejects.toMatchObject({status: 400});
        expect(await packingService.getPackingListById(id)).toMatchObject({title: list.title, description: list.description});
        await packingController.updateDescription(id, {description: ''});
        expect((await packingService.getPackingListById(id))!.description).toBeNull();
    }));

    /** Retain Survey’s owner-only field rule despite polymorphic general permission rows for another Profile. */
    it('keeps survey property writes owner-only despite general permission rows', withIntegrationDatabaseFixture(async () => {
        const [id] = await createSurveyWithCombinations(owner.id);
        const survey = (await surveyService.getSurveyById(id))!;
        await adminService.addAdmin('survey', id, editor.id, PERM.EDIT_TITLE | PERM.EDIT_DESC);
        expect((await getEntityPropertyPresentation('survey', survey, sessionFor(editor))).editableFields).toEqual([]);
        await expect(requireEntityPropertyUpdate('survey', survey, {title: 'Forbidden'}, sessionFor(editor))).rejects.toMatchObject({status: 403});
        await requireEntityPropertyUpdate('survey', survey, {title: 'Owner title'}, sessionFor(owner));
        await surveyController.updateProperties(survey, {title: 'Owner title'});
        expect((await surveyService.getSurveyById(id))!.title).toBe('Owner title');
    }));

    /**
     * Evaluate distinct Event flag grants and permit only requirements-related settings for the selected editor.
     */
    it('checks canonical event flag permissions and allows a requirements-only editor', withIntegrationDatabaseFixture(async () => {
        const id = await createIntegrationEvent(owner.id, 'Canonical property permissions');
        const event = (await eventService.getEventById(id))!;
        await adminService.addAdmin('event', id, editor.id, PERM.MANAGE_REQUIREMENTS);
        const permissions = await eventPermissions(event, editor);
        await expect(eventController.updateEventSettings(event, {allowRegDateUpdatesAfterDeadline: 'on'}, permissions)).rejects.toMatchObject({status: 403});
        await expect(eventController.updateEventSettings(event, {allowRegCancelationAfterDeadline: 'on'}, permissions)).rejects.toMatchObject({status: 403});
        await eventController.updateEventSettings(event, {allowRegDietUpdateAfterDeadline: 'on', requireDietaryInfo: false}, permissions);
        const saved = (await eventService.getEventById(id))!;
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
        const projection = await getEntityPropertyPresentation('event', event, sessionFor(owner));
        expect(projection.values.bindingDeadline).toBe('2027-06-01T12:30:00');
        const permissions = await eventPermissions(event, owner);
        await expect(eventController.updateEventSettings(event, {title: 'Must not save', startDate: '2027-08-01'}, permissions)).rejects.toMatchObject({status: 400});
        expect((await eventService.getEventById(id))!.title).toBe(event.title);
        await eventController.updateEventSettings(event, {title: 'Only title'}, permissions);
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
        const result = await getEventLinkOptions({q: '100%_done!'}, sessionFor(editor));
        expect(result.items.map(item => item.id)).toEqual([exact]);
    }));

    /**
     * Discover an ended archived destination through real participant authority and refuse an unrelated Profile.
     */
    it('includes archived ended destinations and participant-derived attachment grants', withIntegrationDatabaseFixture(async () => {
        const id = await createIntegrationEvent(owner.id, 'Historical picker destination');
        await eventService.updateEventDates(id, '2000-01-01', '2000-01-02');
        await archiveEntity({type: 'event', id}, {}, sessionFor(owner));
        await adminService.updatePerms('event', id, {participant: PERM.MANAGE_ASSIGNMENTS});
        await eventService.register(id, '2000-01-01', '2000-01-02', editor.id);
        const result = await getEventLinkOptions({q: 'Historical picker destination', period: 'ended', archive: 'archived'}, sessionFor(editor));
        expect(result.items).toEqual([expect.objectContaining({id, archived: true})]);
        expect((await authorizeEventLink(id, sessionFor(editor)))!.id).toBe(id);
        await expect(authorizeEventLink(id, sessionFor(outsider))).rejects.toMatchObject({status: 403});
    }));

    /**
     * Inspect real SQL candidate results and bounded private cursors across all grant sources after a denied prefix.
     */
    it('prefilters a denied prefix and pages every grant source without exposing denied events', withIntegrationDatabaseFixture(async () => {
        const events: Array<Partial<Event>> = [];
        const assignments: Array<Partial<EntityAdminAssignment>> = [];
        const defaults: Array<Partial<EntityPermissions>> = [];
        const registrations: Array<Partial<EventRegistration>> = [];
        const expectedIds: string[] = [];
        const deniedIds: string[] = [];

        // Reuse one identity per distinct denial/cursor boundary. Checking every
        // denied row would repeat the same privacy oracle thousands of times.
        const deniedBoundaryIndices = [
            1, // Matches the denied-only terminal search below.
            97, // Last ordinary dense-prefix denial.
            98, // Participant grant without the required registration.
            99, // View-only administrator immediately before authorized rows.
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
                title: `Scale picker ${allowed ? 'allowed' : 'private'} ${index}`,
                startDate: '2000-01-01', endDate: '2000-01-02'});
            if (allowed) expectedIds.push(id);
            else if (deniedBoundaryIndices.includes(index)) deniedIds.push(id);
            if (grant === 1 || grant === 7) assignments.push({entityType: 'event', entityId: id,
                profile: editor, perms: grant === 1 ? PERM.MANAGE_ASSIGNMENTS : PERM.ACCESS_VIEW});
            if (grant >= 2 && grant <= 6) {
                const audiences = {2: 'public', 3: 'authenticated', 4: 'guest', 5: 'participant', 6: 'participant'} as const;
                defaults.push({entityType: 'event', entityId: id, audience: audiences[grant as keyof typeof audiences], perms: PERM.MANAGE_ASSIGNMENTS});
            }

            // Participant defaults alone do not qualify: the adjacent grant=6 rows have
            // the same bit but no registration. This catches an overly broad SQL prefilter.
            if (grant === 5) registrations.push({event: {id} as Event, profile: editor,
                arrivalDate: '2000-01-01', departureDate: '2000-01-02'});
        }
        await AppDataSource.getRepository(Event).insert(events);
        await AppDataSource.getRepository(EntityAdminAssignment).insert(assignments);
        await AppDataSource.getRepository(EntityPermissions).insert(defaults);
        await AppDataSource.getRepository(EventRegistration).insert(registrations);

        const received: string[] = [];
        let cursor: string | undefined;
        const pageSizes: number[] = [];

        // Spy without a replacement implementation: each observation is the
        // production query's actual database result, before final authorization.
        const candidateQueries = vi.spyOn(eventService, 'getEventLinkCandidates');
        try {
            do {
                const previousQueries = candidateQueries.mock.results.length;
                const page = await getEventLinkOptions({q: 'Scale picker', cursor}, sessionFor(editor));
                const observations = candidateQueries.mock.results.slice(previousQueries);
                expect(observations).toHaveLength(1);
                const observation = observations[0]!;
                if (observation.type !== 'return') throw new Error('The actual candidate query did not return');
                const candidates = await observation.value;
                expect(candidates.map(candidate => candidate.id)).toEqual(expectedIds.slice(received.length));
                const serializedPage = JSON.stringify(page);
                expect(serializedPage).not.toContain('Scale picker private');

                // Representative denied identities must be absent from the entire
                // response, including cursor metadata, not only the visible items.
                for (const deniedId of deniedIds) expect(serializedPage).not.toContain(deniedId);
                pageSizes.push(page.items.length);
                received.push(...page.items.map(item => item.id));
                if (!cursor && page.nextCursor) {

                    // Tokens bind navigation to the original filter/profile and disclose no
                    // plaintext candidate identity, including when a private ID shares its date.
                    expect(page.nextCursor).not.toContain(expectedIds[24]);
                    await expect(getEventLinkOptions({q: 'Other filter', cursor: page.nextCursor}, sessionFor(editor))).rejects.toMatchObject({status: 400});
                    await expect(getEventLinkOptions({q: 'Scale picker', cursor: page.nextCursor}, sessionFor(owner))).rejects.toMatchObject({status: 400});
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
            const terminal = await getEventLinkOptions({q: 'Scale picker private 1'}, sessionFor(editor));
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
        const list = (await packingService.getPackingListById(id))!;
        await expect(changeEntityEvent('packing', list, {eventId: targetId, expectedEventId: null}, sessionFor(owner))).rejects.toMatchObject({status: 403});
        await adminService.updatePerms('event', targetId, {authenticated: PERM.MANAGE_ASSIGNMENTS});
        await archiveEntity({type: 'event', id: targetId}, {}, sessionFor(outsider));
        const result = await changeEntityEvent('packing', list, {eventId: targetId, expectedEventId: null}, sessionFor(owner));
        expect(result.archive).toMatchObject({archived: true, directArchived: false});
        expect((await packingService.getPackingListById(id))!.eventId).toBe(targetId);
        expect((await packingService.getPackingItems(id)).map(row => row.id)).toContain(item.id);
        await archiveEntity({type: 'packing', id}, {}, sessionFor(owner));
        const unlink = await changeEntityEvent('packing', list, {eventId: null, expectedEventId: targetId}, sessionFor(owner));
        expect(unlink.archive).toMatchObject({archived: true, directArchived: true});
        expect((await packingService.getPackingListById(id))!.eventId).toBeNull();
    }));

    /**
     * Evaluate participant grants against the old relationship and refuse stale relink/property writes after another
     * association commits.
     */
    it('checks child grants against the old event and blocks stale relationship/property writes', withIntegrationDatabaseFixture(async () => {
        const [id] = await createPackingListWithItem(owner.id);
        const sourceId = await createIntegrationEvent(owner.id, 'Source event');
        const targetId = await createIntegrationEvent(owner.id, 'Target event');
        const list = (await packingService.getPackingListById(id))!;
        await adminService.updatePerms('packing', id, {participant: PERM.EDIT_META | PERM.EDIT_TITLE});
        await adminService.updatePerms('event', targetId, {participant: PERM.MANAGE_ASSIGNMENTS});
        await eventService.register(targetId, '2027-06-01', '2027-06-03', editor.id);
        await expect(changeEntityEvent('packing', list, {eventId: targetId, expectedEventId: null}, sessionFor(editor))).rejects.toMatchObject({status: 403});
        await changeEntityEvent('packing', list, {eventId: sourceId, expectedEventId: null}, sessionFor(owner));
        const oldSnapshot = (await packingService.getPackingListById(id))!;
        await changeEntityEvent('packing', oldSnapshot, {eventId: targetId, expectedEventId: sourceId}, sessionFor(owner));
        await expect(changeEntityEvent('packing', oldSnapshot, {eventId: null, expectedEventId: sourceId}, sessionFor(owner))).rejects.toMatchObject({status: 409});
        await expect(packingController.updateProperties(oldSnapshot, {title: 'Stale participant edit'})).rejects.toMatchObject({status: 409});
        expect((await packingService.getPackingListById(id))!.title).toBe(list.title);
    }));

    /** Remove parent authority after linking and retain only its identity in editable-field presentation. */
    it('does not reveal an unviewable parent in projected edit data', withIntegrationDatabaseFixture(async () => {
        const [id] = await createPackingListWithItem(owner.id);
        const targetId = await createIntegrationEvent(outsider.id, 'Private parent title');
        await adminService.addAdmin('event', targetId, owner.id, PERM.MANAGE_ASSIGNMENTS);
        const list = (await packingService.getPackingListById(id))!;
        await changeEntityEvent('packing', list, {eventId: targetId, expectedEventId: null}, sessionFor(owner));
        await adminService.removeAdmin('event', targetId, owner.id);
        const projection = await getEntityPropertyPresentation('packing', (await packingService.getPackingListById(id))!, sessionFor(owner));
        expect(projection.currentEvent).toEqual({id: targetId});
        await expect(changeEntityEvent('packing', list, {eventId: randomUUID(), expectedEventId: targetId}, sessionFor(owner))).rejects.toMatchObject({status: 404});
    }));

    /**
     * Re-evaluate the resulting page admission after moving/unlinking the child and select the existing safe
     * redirect behavior.
     */
    it('uses the page admission rule after linking and unlinking with changed participant grants', withIntegrationDatabaseFixture(async () => {
        const sourceId = await createIntegrationEvent(owner.id, 'Admission source');
        const targetId = await createIntegrationEvent(outsider.id, 'Admission destination');
        const id = await packingService.createPackingListTx(owner.id, 'Admission child', '', [], sourceId);
        await eventService.register(sourceId, '2027-06-01', '2027-06-03', editor.id);
        await adminService.addAdmin('packing', id, editor.id, PERM.EDIT_META);
        await adminService.updatePerms('packing', id, {participant: PERM.ACCESS_VIEW});
        await adminService.addAdmin('event', targetId, editor.id, PERM.MANAGE_ASSIGNMENTS);
        const list = (await packingService.getPackingListById(id))!;
        expect(await canAccessEntityView('packing', list, sessionFor(editor))).toBe(true);

        // Source membership does not survive moving the child. The successful mutation
        // redirects before reloading a destination page which would reject this profile.
        const linked = await changeEntityEvent('packing', list, {eventId: targetId, expectedEventId: sourceId}, sessionFor(editor));
        expect(linked.redirectUrl).toBe('/users/dashboard');
        const moved = (await packingService.getPackingListById(id))!;
        expect(await canAccessEntityView('packing', moved, sessionFor(editor))).toBe(false);

        // Standalone roots retain the app's existing active-profile admission rule.
        // Losing participant-derived ACCESS_VIEW must not invent a new standalone gate.
        const unlinked = await changeEntityEvent('packing', moved, {eventId: null, expectedEventId: targetId}, sessionFor(editor));
        expect(unlinked.redirectUrl).toBeUndefined();
        expect(await canAccessEntityView('packing', (await packingService.getPackingListById(id))!, sessionFor(editor))).toBe(true);
    }));

    /**
     * Keep batched relink authority equivalent to ordinary legacy evaluation for an Event owner without a
     * registration.
     */
    it('keeps batched participant grants equivalent for an event owner without registration', withIntegrationDatabaseFixture(async () => {
        const eventId = await createIntegrationEvent(editor.id, 'Owner membership parity');
        const id = await packingService.createPackingListTx(owner.id, 'Other owner child', '', [], eventId);
        await adminService.updatePerms('packing', id, {participant: PERM.EDIT_META});
        const list = (await packingService.getPackingListById(id))!;
        const ordinary = await buildPermBundle({entityType: 'packing', entityId: id, ownerId: owner.id, eventId}, [], sessionFor(editor));
        expect(ordinary.entity.has('EDIT_META')).toBe(true);
        expect((await getEntityPropertyPresentation('packing', list, sessionFor(editor))).canLinkEvent).toBe(true);

        // The write evaluates the same authority in its transaction's batched evaluator.
        // Without the ownership input, the modal would offer a change which its API denies.
        expect(await changeEntityEvent('packing', list, {eventId: null, expectedEventId: eventId}, sessionFor(editor)))
            .toMatchObject({changed: true});
    }));
});
