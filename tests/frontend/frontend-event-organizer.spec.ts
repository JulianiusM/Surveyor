// @vitest-environment happy-dom

/** Exercise organizer settings, private rosters/links and typed child actions through real frontend owners.
 * Controlled projections and held delivery/cancellation expose draft protection, confirmed deletion recovery
 * and independent read authority. Browser persistence and backend authorization have separate fixtures. */

import type {
    EventParticipantContract,
    EventParticipantsContract,
    EventRegistrationLinkContract,
    EventSettingsContract,
    NormalizedPermissionChangeReviewContract,
    NormalizedPermissionParticipantContributionsContract,
    OverviewCardContract,
    PreparedEventRegistrationLinksContract,
} from '../../src/types/shared/ApiSchemas';
import type {TestValueFactory, TestValueCallback, TestVoidCallback, TestValueConsumer} from '../../src/types/tests/TestTypes';
import type {FrontendEventOrganizerWritesPathBody} from '../../src/types/tests/TestFrontendTypes';

import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {prepareFrontendInputContracts} from '../support/frontendContracts';
import {DOMWrapper, mount} from '@vue/test-utils';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import {defineComponent, ref, type Component} from 'vue';
import {createMemoryHistory, createRouter} from 'vue-router';
import {VueQueryPlugin} from '@tanstack/vue-query';
import I18NextVue from 'i18next-vue';
import {createFrontendContext, frontendContextKey} from '../../src/frontend/app/context';
import App from '../../src/frontend/app/App.vue';
import {useDraftProtection} from '../../src/frontend/composables/commands/command';
import {
    createFrontendEventSession, createFrontendEventView, frontendEventId as eventId,
} from '../factories/frontendEventFactory';
import {
    frontendEventJson as json, frontendEventButton as button, mountFrontendEvent,
} from '../keywords/frontendUiKeywords';
import {eventKeys, overviewKeys} from '../../src/frontend/app/queries/queryKeys';
import EventParticipants from '../../src/frontend/features/event/participants/EventParticipants.vue';
import EventBypassLinks from '../../src/frontend/features/event/registration/EventBypassLinks.vue';
import EventThingsToDo from '../../src/frontend/features/event/reading/EventThingsToDo.vue';
import EventSettings from '../../src/frontend/features/event/settings/EventSettings.vue';
import EventPage from '../../src/frontend/features/event/EventPage.vue';
import AppDialog from '../../src/frontend/components/navigation/AppDialog.vue';
import EntityLifecycleActions from '../../src/frontend/components/entity/EntityLifecycleActions.vue';

beforeAll(() => prepareFrontendInputContracts([
    'getEventThingsToDo',
    'getEventConnectionUnlink',
    'reviewEventConnectionUnlink',
    'saveEventConnectionUnlink',
    'deleteEventChild',
    'deleteEvent',
    'getEvent',
    'getEventSettings',
    'getEventParticipants',
    'listEventRegistrationLinks',
    'getEventOrganizerFinance',
]));

const childId = '22222222-2222-4222-8222-222222222222';
const linkId = '33333333-3333-4333-8333-333333333333';
const session = createFrontendEventSession();
const participant: EventParticipantContract = {id: '17', profileId: childId, name: '<A guest>',
    email: 'guest@example.test', arrivalDate: '2027-06-01', departureDate: '2027-06-03',
    dietary: [{choice: 'ALLERGIES', additionalInfo: '<peanuts>; lactose'}, {choice: 'MEAT', additionalInfo: null}]};
const roster: EventParticipantsContract = {participants: [participant],
    totals: [{key: 'ALLERGIES', count: 1}, {key: 'MEAT', count: 1}], dateTotals: [{date: '2027-06-01', count: 1}],
    allergies: ['<peanuts>', 'lactose'], comments: [], generatedAt: '2026-10-16T00:00:00Z'};
const organizerDatesPath = `/api/v1/events/${eventId}/registrations/${participant.id}/dates`;
const organizerDatesToken = '"edit-ZGF0ZXM"';
const link: EventRegistrationLinkContract = {id: linkId, token: 'real-row-token',
    createdAt: '2026-10-16T00:00:00Z', expiresAt: null, revokedAt: null, used: false, profileId: null, status: 'active'};
const card: OverviewCardContract = {id: childId, type: 'activity', title: 'Shared shifts',
    description: 'An archived plan', url: `/activity/${childId}`, headerUrl: null, headerVersion: null,
    eventContext: null, visibility: 'hidden', overviewHidden: true, archived: true, inheritedArchived: false,
    capabilities: {archive: false, restore: true, duplicate: false, remove: false}, children: null,
    automation: {paused: true, canManage: true}};
const thingsPath = `/api/v1/events/${eventId}/things-to-do`;
const unlinkPath = `/api/v1/access/events/${eventId}/connections/activity/${childId}`;
const unlinkEditToken = '"edit-dW5saW5r"';
const unlinkReport: NormalizedPermissionChangeReviewContract = {reviewToken: '"edit-cmV2aWV3"', prospectiveGroupIds: [],
    status: 'no-affected-contributions', disclosure: 'complete', accessChanges: [], contributions: [], warnings: []};
const cleanups: Array<TestValueFactory<Promise<void>>> = [];
beforeEach(() => { vi.stubGlobal('confirm', vi.fn(() => true)); });

afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) await cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    document.body.innerHTML = '';
});

/** Supply a validated same-actor forbidden read so private content retires through the actual transport boundary. */
function denied(): Response {
    return new Response(JSON.stringify({type: 'about:blank', title: 'Forbidden', status: 403,
        detail: 'Not allowed', code: 'FORBIDDEN', messageKey: 'api:errors.FORBIDDEN', params: {}, requestId: 'organizer-denial'}),
        {status: 403, headers: {'Content-Type': 'application/problem+json', 'X-Surveyor-Context': session.context}});
}

/** Supply the versioned comparison response independently of the current roster projection. */
function organizerDatesResponse(arrivalDate = participant.arrivalDate): Response {
    const response = json({registrationId: Number(participant.id), editToken: organizerDatesToken,
        values: {arrivalDate, departureDate: participant.departureDate}});
    response.headers.set('ETag', organizerDatesToken);
    return response;
}

/** Replace only HTTP delivery while mounting real generated adapters, query admission,
 * commands and dialogs; these client tests make no persistence/system-test claim. */
async function mounted(component: Component, handler: TestValueCallback<Request, Promise<Response>>, props: Record<string, unknown> = {}, withShell = false) {
    const mounted = await mountFrontendEvent(component, handler, {eventId, ...props}, undefined, withShell);
    cleanups.push(mounted.dispose);
    await vi.waitFor(() => expect(mounted.request).toHaveBeenCalled());
    await vi.waitFor(() => expect(mounted.context.queryClient.isFetching()).toBe(0));
    await flushPromises();
    return mounted;
}

describe('Event organizer workflows', () => {
    /** Read both exact link-list contracts from the canonical URL and fence cached tokens by the admitted host. */
    it('keeps canonical Event link controls on their exact native or prepared list shape', async () => {
        const nativeKey = eventKeys.links(session.context, eventId);
        const preparedKey = [...nativeKey, 'management'];
        let delivered: unknown = {projection: 'management', items: []};
        const {wrapper, context, dispose} = await mountFrontendEvent(EventBypassLinks, async request => {
            expect(request.method).toBe('GET');
            expect(new URL(request.url).pathname).toBe(`/api/v1/events/${eventId}/links`);
            return json(delivered);
        }, {prepared: true, eventId}, undefined, false,

        /** Observe the first actual decoder rejection on this fixture's link family without retry timing. */
        (context) => context.queryClient.setQueryDefaults(nativeKey, {retry: false}));
        cleanups.push(dispose);
        await vi.waitFor(() => expect(context.queryClient.getQueryState(preparedKey)?.status).toBe('success'));
        await wrapper.get('.accordion-button').trigger('click');
        expect(wrapper.text()).toContain('No links yet.');

        const terms: PreparedEventRegistrationLinksContract = {projection: 'management', items: [
            {id: linkId, token: 'visible-active-fixture-link', createdAt: '2026-08-06T00:00:00.000Z',
                expiresAt: null, remainingUses: 2, status: 'active'},
            {id: childId, token: 'visible-revoked-fixture-link', createdAt: '2026-08-06T00:00:00.000Z',
                expiresAt: null, remainingUses: 1, status: 'revoked'},
            {id: '44444444-4444-4444-8444-444444444444', token: 'visible-expired-fixture-link', createdAt: '2000-08-06T00:00:00.000Z',
                expiresAt: '2000-08-07T00:00:00.000Z', remainingUses: 1, status: 'expired'},
            {id: '55555555-5555-4555-8555-555555555555', token: 'visible-consumed-fixture-link', createdAt: '2026-08-06T00:00:00.000Z',
                expiresAt: null, remainingUses: 0, status: 'consumed'},
        ]};
        delivered = terms;
        await context.queryClient.refetchQueries({queryKey: preparedKey, exact: true});
        await flushPromises();
        expect(wrapper.text()).toContain('Remaining uses');
        for (const link of terms.items) {
            const row = wrapper.get(`[data-link-id="${link.id}"]`);
            expect(row.get('code').text()).toBe(link.token);
            expect(row.get('td:nth-child(3)').text()).toBe(String(link.remainingUses));
            expect(button(row, 'Copy').attributes('disabled') !== undefined).toBe(link.status !== 'active');
        }

        delivered = {...terms, items: [{...terms.items[0], profileId: childId}]};
        await context.queryClient.refetchQueries({queryKey: preparedKey, exact: true});
        expect(context.queryClient.getQueryState(preparedKey)?.status).toBe('error');

        // An empty prepared envelope is valid only in prepared mode and cannot renew the legacy query.
        delivered = {projection: 'management', items: []};
        await wrapper.setProps({prepared: false});
        await vi.waitFor(() => expect(context.queryClient.getQueryState(nativeKey)?.status).toBe('error'));
        expect(wrapper.text()).not.toContain('visible-active-fixture-link');
        expect(wrapper.text()).not.toContain('visible-revoked-fixture-link');
        delivered = {items: []};
        await context.queryClient.refetchQueries({queryKey: nativeKey, exact: true});
        await vi.waitFor(() => expect(wrapper.text()).toContain('No links yet.'));
    });

    /** Current organizer controls consume the selected baseline and one explicitly accepted review. */
    it('uses prepared date and removal receipts instead of legacy organizer attendance mutations', async () => {
        const dateRoot = `/api/v1/events/${eventId}/registrations/${participant.id}/dates`;
        const reviewRoot = `/api/v1/events/${eventId}/registration/review`;
        const dateToken = '"edit-ZGF0ZXM"';
        const review: NormalizedPermissionChangeReviewContract = {reviewToken: '"edit-cmV2aWV3"', prospectiveGroupIds: [],
            status: 'review', disclosure: 'limited', accessChanges: [], contributions: [], warnings: ['registration-removal-finance']};
        const dateWrites: FrontendEventOrganizerWritesPathBody[] = [];
        const removals: FrontendEventOrganizerWritesPathBody[] = [];
        const {wrapper} = await mounted(EventParticipants, async request => {
            const path = new URL(request.url).pathname;
            if (path === dateRoot) {
                const changed = request.method === 'PATCH';
                if (changed) {
                    expect(request.headers.get('If-Match')).toBe(dateToken);
                    dateWrites.push({path, body: await request.json()});
                }
                const response = json({registrationId: Number(participant.id), editToken: dateToken,
                    values: {arrivalDate: changed ? '2027-06-01' : '2027-06-02', departureDate: '2027-06-03'}});
                response.headers.set('ETag', dateToken);
                return response;
            }
            if (path === reviewRoot && request.method === 'POST') {
                expect(await request.json()).toEqual({kind: 'remove', registrationId: participant.id});
                return json(review);
            }
            if (path === reviewRoot && request.method === 'PATCH') {
                removals.push({path, body: await request.json()});
                return json({changed: true});
            }
            expect(request.method).toBe('GET');
            return json(roster);
        }, {startDate: '2027-06-01', endDate: '2027-06-03',
            registrationManagement: {editAcceptedDates: true, removeRegistration: true}});

        await wrapper.get('.accordion-button').trigger('click');
        await button(wrapper, 'Edit dates').trigger('click');
        await flushPromises();
        const arrival = document.querySelector<HTMLInputElement>('[role="dialog"] [name="arrivalDate"]')!;
        expect(arrival.value).toBe('2027-06-02');
        arrival.value = '2027-06-01';
        arrival.dispatchEvent(new Event('input', {bubbles: true}));
        document.querySelector<HTMLFormElement>('[role="dialog"] form')!
            .dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
        await flushPromises();
        expect(dateWrites).toEqual([{path: dateRoot, body: {arrivalDate: '2027-06-01', departureDate: '2027-06-03'}}]);

        // Participant-directory admission survives while the separate Attendance Read and date editor retire.
        await button(wrapper, 'Edit dates').trigger('click');
        await flushPromises();
        const reopened = document.querySelector<HTMLInputElement>('[role="dialog"] [name="arrivalDate"]')!;
        expect(reopened.value).toBe('2027-06-02');
        await wrapper.setProps({registrationManagement: {editAcceptedDates: false, removeRegistration: true}});
        expect(reopened.isConnected).toBe(false);
        expect(document.querySelector('[role="dialog"] [name="arrivalDate"]')).toBeNull();
        expect(document.querySelector('[role="dialog"] [name="departureDate"]')).toBeNull();
        expect(wrapper.text()).toContain(participant.name);

        await button(wrapper, 'Delete').trigger('click');
        await flushPromises();
        expect(removals).toHaveLength(0);
        expect(document.querySelector('[data-permission-consequence-review]')?.textContent).toContain('associated finance records');
        document.querySelector<HTMLButtonElement>('[data-event-registration-confirm]')!.click();
        await flushPromises();
        expect(removals).toEqual([{path: reviewRoot, body: {command: {kind: 'remove', registrationId: participant.id},
            acknowledgement: {reviewToken: review.reviewToken, prospectiveGroupIds: []}}}]);
    });

    /** One currently admitted row opens the prepared inspection and retires it when the row disappears. */
    it('opens a single participant contribution read and retires it with the selected roster row', async () => {
        const result: NormalizedPermissionParticipantContributionsContract = {scope: 'event-participant', coverage: 'limited',
            records: [{context: {title: 'Visible roster commitment', ownerName: null, mayOpen: false},
                content: {kind: 'packing-assignment', item: {itemTitle: 'Visible packing work', itemDescription: null}}}]};
        let current = roster;
        const read = vi.fn().mockResolvedValue(result);
        const {wrapper, context} = await mounted(EventParticipants, async () => json(current),
            {startDate: '2027-06-01', endDate: '2027-06-03',
                contributionInspection: {read, openUrl: () => '/not-admitted'}});
        expect(read).not.toHaveBeenCalled();
        await wrapper.get('.accordion-button').trigger('click');
        await wrapper.get('[data-permission-participant-contributions]').trigger('click');
        await flushPromises();
        expect(read).toHaveBeenCalledExactlyOnceWith(eventId, participant.id,
            expect.objectContaining({context: session.context}), expect.any(AbortSignal));
        const panel = document.querySelector('[data-permission-contribution-panel]')!;
        expect(panel.textContent).toContain('Visible packing work');
        expect(panel.textContent).toContain('only the contribution details');
        expect(panel.querySelector('a[href="/not-admitted"]')).toBeNull();
        current = {...roster, participants: []};
        await context.queryClient.refetchQueries({queryKey: eventKeys.participants(session.context, eventId)});
        await flushPromises();
        expect(document.querySelector('[data-permission-contribution-panel]')).toBeNull();
    });

    it.each([true, false])('shows the localized shared settings export only with its admitted capability (%s)', async exportAllowed => {
        const settings: EventSettingsContract = {id: eventId, title: 'Limited Event', settingsToken: 'settings-export-fixture',
            headerUrl: null, headerVersion: null, editableFields: [], access: null,
            capabilities: {editHeader: false, managePermissions: false, duplicate: !exportAllowed, remove: false,
                manageArchive: false, archive: false, restore: false, manageAutomation: false, export: exportAllowed},
            archive: {direct: false, inherited: false, archivedAt: null, autoArchivePaused: false, eventUrl: null}};
        const result = await mounted(EventSettings, async request => {
            expect(request.method).toBe('GET');
            expect(new URL(request.url).pathname).toBe(`/api/v1/events/${eventId}/settings`);
            return json(settings);
        });

        // Export-only admission has no general fields or permission editor. The
        // real portal and common Actions panel still expose its document output.
        const surface = new DOMWrapper(document.body);
        const destination = `/event/${eventId}/export/participants`;
        expect(surface.find(`[href="${destination}"]`).exists()).toBe(exportAllowed);

        // A single admitted panel keeps its accessible label without drawing
        // redundant tab navigation; the shared dialog owns that presentation.
        expect(surface.findAll('[role="tab"]')).toHaveLength(0);
        expect(surface.get('#frontend-settings-tab-actions').text()).toBe('Actions');
        const panels = surface.findAll('[role="tabpanel"]');
        expect(panels).toHaveLength(1);
        expect(panels[0]!.attributes('aria-labelledby')).toBe('frontend-settings-tab-actions');
        expect(panels[0]!.isVisible()).toBe(true);
        if (exportAllowed) {
            const link = surface.get(`[href="${destination}"]`);
            expect(link.text()).toBe('Participants (PDF)');
            expect(link.attributes('target')).toBe('_blank');
            expect(link.attributes('rel')).toBe('noopener');
            result.context.locale.value = 'de';
            await flushPromises();
            expect(surface.get(`[href="${destination}"]`).text()).toBe('Teilnehmende (PDF)');
        }
        expect(result.request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
    });

    /** Exercise a confirmed Profile-less removal through the Event Settings control and the shared destination owner. */
    it('delivers a confirmed anonymous Event deletion to public home', async () => {
        const settings: EventSettingsContract = {id: eventId, title: 'Public Event', settingsToken: 'public-settings-fixture',
            headerUrl: null, headerVersion: null, editableFields: [], access: null,
            capabilities: {editHeader: false, managePermissions: false, duplicate: false, remove: true,
                manageArchive: false, archive: false, restore: false, manageAutomation: false, export: false},
            archive: {direct: false, inherited: false, archivedAt: null, autoArchivePaused: false, eventUrl: null}};

        /** Supply context-free replies for the admitted Settings read and exactly the normal Event DELETE. */
        async function respond(request: Request): Promise<Response> {
            const path = new URL(request.url).pathname;
            expect(request.headers.get('X-Surveyor-Context')).toBeNull();
            expect(request.headers.get('X-CSRF-Token')).toBeNull();
            if (request.method === 'DELETE') {
                expect(path).toBe(`/api/v1/events/${eventId}`);
                return new Response(JSON.stringify({changed: true}), {headers: {'Content-Type': 'application/json'}});
            }
            expect(path).toBe(`/api/v1/events/${eventId}/settings`);
            return new Response(JSON.stringify(settings), {headers: {'Content-Type': 'application/json'}});
        }

        /** Give the mounted browser a current anonymous Session view without adding a Profile or server permissions. */
        function selectPublicActor(context: ReturnType<typeof createFrontendContext>): void {
            context.session.value = {...session, kind: 'anonymous', context: null, csrfToken: null, activeProfile: null,
                profiles: [], logoutUrl: null};
        }

        const {router, wrapper, request, context, dispose} = await mountFrontendEvent(EventSettings, respond,
            {eventId, eventTitle: settings.title, preparedSettings: true}, undefined, true, selectPublicActor);
        cleanups.push(dispose);
        router.addRoute({path: '/', component: defineComponent({template: '<p>Public home</p>'})});
        const surface = new DOMWrapper(document.body);
        await vi.waitFor(() => expect(button(surface, 'Delete permanently').attributes('disabled')).toBeUndefined());
        expect(surface.find(`[href="/event/${eventId}/duplicate"]`).exists()).toBe(false);

        // Anonymous success leaves the deleted page and announces the result without reading private Overview.
        await button(surface, 'Delete permanently').trigger('click');
        await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/'));
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'DELETE')).toHaveLength(1);
        expect(request.mock.calls.some(([input]) => new URL((input as Request).url).pathname.endsWith('/overview'))).toBe(false);
        expect(wrapper.get('[data-frontend-notices] .alert-success').text()).toContain(context.messages.value.t('event.deleted'));
    });

    it('shows qualified organizer linked actions and omits them from Event participant cards', async () => {
        const previouslyOwned = {...card, capabilities: {...card.capabilities, duplicate: true, remove: true}};
        const unrelatedHint: OverviewCardContract = {...card, id: linkId, type: 'packing', title: 'Shared supplies',
            url: '/packing/' + linkId, archived: false, capabilities: {archive: false, restore: false,
                duplicate: false, remove: false, duplicateRequiresAccount: true}, automation: undefined};

        for (const admin of [false, true]) {
            const {wrapper, request} = await mounted(EventThingsToDo, async received => {
                const url = new URL(received.url);
                expect(received.method).toBe('GET');
                expect(url.pathname).toBe('/api/v1/events/' + eventId + '/things-to-do');
                expect(url.searchParams.get('view')).toBe(admin ? 'admin' : 'detail');
                return json({items: [previouslyOwned, unrelatedHint], mayUnlink: true});
            }, {admin});
            if (admin) await wrapper.findAll('.dashboard-accordion-button')[1]!.trigger('click');
            expect(wrapper.get('a[href="' + card.url + '"]').text()).toContain(card.title);
            expect(wrapper.get('a[href="' + unrelatedHint.url + '"]').text()).toContain(unrelatedHint.title);
            if (admin) {
                const ownedRow = wrapper.findAll('.dashboard-list .list-group-item').find(row => row.text().includes(card.title))!;
                expect(ownedRow.get('a[href="' + card.url + '/duplicate"]').text()).toBe('Duplicate');
                expect(button(ownedRow, 'Delete').attributes('disabled')).toBeUndefined();
                expect(button(ownedRow, 'Unlink from event').attributes('disabled')).toBeUndefined();
                const otherRow = wrapper.findAll('.dashboard-list .list-group-item').find(row => row.text().includes(unrelatedHint.title))!;
                expect(otherRow.find('a[href$="/duplicate"], button.btn-outline-danger, button[aria-disabled="true"]').exists()).toBe(false);
            } else {
                expect(wrapper.find('a[href$="/duplicate"]').exists()).toBe(false);
                expect(wrapper.findAll('button').map(action => action.text().trim())
                    .some(label => ['Delete', 'Unlink from event', 'Restore for everyone'].includes(label)
                        || label.startsWith('Duplicate'))).toBe(false);
            }
            expect(request).toHaveBeenCalledOnce();
        }
    });

    it('reviews organizer unlink in a modal and writes only after explicit confirmation', async () => {
        const assessed: unknown[] = [];
        const writes: unknown[] = [];
        let finishSave: TestVoidCallback | undefined;
        let finishRead: TestVoidCallback | undefined;
        let holdRead = true;
        let unlinked = false;
        const {wrapper} = await mounted(EventThingsToDo, respond, {admin: true});

        /** Hold the write and the replacement projection at separate gates. */
        async function respond(request: Request): Promise<Response> {
            const {pathname} = new URL(request.url);
            if (pathname !== unlinkPath) {
                expect(pathname).toBe(thingsPath);
                expect(request.method).toBe('GET');
                if (!unlinked || !holdRead) return json({items: unlinked ? [] : [card], mayUnlink: true});
                return new Promise<Response>(resolve => {
                    finishRead = () => resolve(json({items: [], mayUnlink: true}));
                });
            }
            if (request.method === 'GET') return json({eventId: null, expectedEventId: eventId, side: 'event', editToken: unlinkEditToken});
            if (request.method === 'POST') {
                assessed.push(await request.json());
                return json(unlinkReport);
            }
            expect(request.method).toBe('PATCH');
            writes.push(await request.json());
            return new Promise<Response>(resolve => {
                finishSave = () => { unlinked = true; resolve(json({changed: true})); };
            });
        }

        const groupTrigger = wrapper.findAll('.dashboard-accordion-button')[1]!;
        await groupTrigger.trigger('click');
        const opener = button(wrapper, 'Unlink from event');
        expect(opener.classes()).toContain('btn-outline-light');
        const surface = new DOMWrapper(document.body);
        opener.element.focus();
        await opener.trigger('click');
        await vi.waitFor(() => expect(surface.find('[data-event-unlink-confirm]').exists()).toBe(true));
        const dialog = surface.get('[role="dialog"]');
        expect(dialog.get('.modal-title').text()).toBe('Unlink from event');
        expect(dialog.text()).toContain(card.title);
        expect(dialog.text()).toContain('No contributions are affected');
        expect(writes).toEqual([]);

        await dialog.get('footer [data-event-unlink-cancel]').trigger('click');
        await vi.waitFor(() => {
            expect(surface.find('[role="dialog"]').exists()).toBe(false);
            expect(document.activeElement).toBe(opener.element);
        });
        expect(writes).toEqual([]);

        await opener.trigger('click');
        await vi.waitFor(() => expect(surface.find('[data-event-unlink-confirm]').exists()).toBe(true));
        expect(assessed).toEqual([{editToken: unlinkEditToken}, {editToken: unlinkEditToken}]);
        try {
            await surface.get('footer [data-event-unlink-confirm]').trigger('click');
            await vi.waitFor(() => expect(finishSave).toBeDefined());
            expect(writes).toEqual([{editToken: unlinkEditToken,
                acknowledgement: {reviewToken: unlinkReport.reviewToken, prospectiveGroupIds: []}}]);
            expect(wrapper.find(`a[href="${card.url}"]`).exists()).toBe(true);
            const pending = surface.get('[role="dialog"]');
            expect(pending.text()).toContain(card.title);
            expect(pending.get('[role="status"]').text()).toBe('Loading…');
            expect(pending.get('button.btn-close').attributes('disabled')).toBeDefined();
            expect(pending.find('[data-event-unlink-cancel], [data-event-unlink-confirm]').exists()).toBe(false);
            expect(pending.text()).not.toContain('No contributions are affected');
            await pending.trigger('keydown', {key: 'Escape'});
            expect(surface.find('[role="dialog"]').exists()).toBe(true);

            finishSave?.();
            await vi.waitFor(() => expect(finishRead).toBeDefined());
            expect(surface.find('[role="dialog"] [data-loading-skeleton]').exists()).toBe(true);
        } finally {
            holdRead = false;
            finishSave?.();
            finishRead?.();
        }
        await vi.waitFor(() => {
            expect(wrapper.find(`a[href="${card.url}"]`).exists()).toBe(false);
            expect(surface.find('[role="dialog"]').exists()).toBe(false);
            expect(document.activeElement).toBe(groupTrigger.element);
        });
        expect(writes).toHaveLength(1);
    });

    it('approves sibling drafts before deleting a captured child and retries only confirmed navigation', async () => {
        const host = defineComponent({inheritAttrs: false, components: {EventThingsToDo}, setup() {
                const draft = ref('');
                useDraftProtection({dirty: () => !!draft.value, unknownMessage: 'draft.leaveUnknown'});
                return {draft, eventId};
            }, template: '<input data-test="sibling-draft" v-model="draft" /><EventThingsToDo :event-id="eventId" admin />'});
        const owned = {...card, capabilities: {...card.capabilities, remove: true}};
        let finishDelete: (TestVoidCallback) | undefined;
        const {wrapper, request, router, context} = await mounted(host, async req => {
            if (req.method === 'DELETE') {
                expect(new URL(req.url).pathname).toBe(`/api/v1/events/${eventId}/things-to-do/activity/${childId}`);
                expect(new URL(req.url).searchParams.get('view')).toBe('admin');
                return new Promise<Response>(resolve => {finishDelete = () => resolve(json({changed: true}));});
            }
            return json({items: [owned]});
        }, {}, true);

        // Closed Overview variants stay cached without a live read owner. A
        // confirmed child deletion makes them stale without forcing discovery
        // or retiring the Event section's independently mounted observer.
        const cachedOverview = [overviewKeys.region(session.context, 'en', {collection: 'owner', region: 'main'}),
        overviewKeys.region(session.context, 'de', {collection: 'participant', region: 'hidden'})];
        for (const key of cachedOverview) context.queryClient.setQueryData(key, {items: [owned]});
        router.addRoute({path: '/users/dashboard', component: defineComponent({template: '<p>Overview</p>'})});
        router.onError(() => {});
        await wrapper.findAll('.accordion-button')[1]!.trigger('click');
        await wrapper.get('[data-test="sibling-draft"]').setValue('Retain this draft');
        const confirmation = vi.mocked(window.confirm);
        confirmation.mockReturnValue(false);
        await button(wrapper, 'Delete').trigger('click'); await flushPromises();
        expect(confirmation).toHaveBeenCalledWith('Discard changes?');
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'DELETE')).toHaveLength(0);

        confirmation.mockReset().mockReturnValueOnce(true).mockReturnValueOnce(false);
        await button(wrapper, 'Delete').trigger('click'); await flushPromises();
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'DELETE')).toHaveLength(0);
        expect(wrapper.get<HTMLInputElement>('[data-test="sibling-draft"]').element.value).toBe('Retain this draft');

        confirmation.mockReset().mockReturnValue(true);
        const stopFailure = router.beforeResolve(to => {if (to.path === '/users/dashboard') throw new Error('Destination chunk unavailable');});
        await button(wrapper, 'Delete').trigger('click'); await flushPromises();
        expect(finishDelete).toBeTypeOf('function');
        expect(button(wrapper, 'Delete').attributes('disabled')).toBeDefined();
        finishDelete!(); await flushPromises();
        for (const key of cachedOverview) expect(context.queryClient.getQueryState(key)?.isInvalidated).toBe(true);
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'GET')).toHaveLength(1);
        expect(wrapper.get('[data-frontend-notices] .alert-warning').text()).toContain(context.messages.value.t('state.deliveryFailed'));
        expect(wrapper.find('.alert-success').exists()).toBe(false);
        expect(router.currentRoute.value.path).toBe(`/event/${eventId}`);
        stopFailure();

        // The first delivery attempt used the original approval. Retry must
        // reconsider even that earlier sibling draft through its current guard.
        confirmation.mockClear().mockReturnValue(false);
        await button(wrapper, 'Try again').trigger('click'); await flushPromises();
        expect(confirmation).toHaveBeenCalledWith('Discard changes?');
        expect(router.currentRoute.value.path).toBe(`/event/${eventId}`);
        expect(wrapper.get<HTMLInputElement>('[data-test="sibling-draft"]').element.value).toBe('Retain this draft');
        expect(button(wrapper, 'Delete').attributes('disabled')).toBeDefined();
        confirmation.mockReturnValue(true);
        await button(wrapper, 'Try again').trigger('click'); await flushPromises();
        expect(router.currentRoute.value.path).toBe('/users/dashboard');
        expect(confirmation).toHaveBeenCalledTimes(2);
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'DELETE')).toHaveLength(1);
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'GET')).toHaveLength(1);
    });

    it.each([true])('protects sibling deletion and a new attendance draft after confirmed child deletion (held invalidation: %s)', async heldInvalidation => {
        const event = createFrontendEventView({preparedSettings: true,
            information: {participants: true, attachments: true, exportParticipants: false, organizerFinance: true},
            participationActions: {organizer: true, editAcceptedDates: true, removeRegistration: true,
                saveOwnRegistration: true, cancelOwnRegistration: false}});
        const settings: EventSettingsContract = {id: eventId, title: event.title,
            settingsToken: 'organizer-settings-token', headerUrl: null, headerVersion: null, editableFields: [], access: null,
            capabilities: {editHeader: false, managePermissions: false, duplicate: false, remove: true,
                manageArchive: true, archive: true, restore: false, manageAutomation: false, export: false},
            archive: event.archive};

        // These are actual organizer capabilities: the backend's admin child
        // projection exposes owner actions, independently of roster management.
        const owned = {...card, capabilities: {...card.capabilities, duplicate: true, remove: true}};

        /** Acknowledge only the captured child DELETE and independently supply admitted organizer reads;
         * the real App/route owners handle failed navigation and later attendance-draft protection. */
        const request = vi.fn(async function serveOrganizerJourney(input: RequestInfo | URL): Promise<Response> {
            const received = input as Request;
            const url = new URL(received.url);
            if (received.method === 'DELETE') {
                expect(url.pathname).toBe(`/api/v1/events/${eventId}/things-to-do/activity/${childId}`);
                expect(url.searchParams.get('view')).toBe('admin');
                return json({changed: true});
            }
            if (url.pathname === organizerDatesPath) return organizerDatesResponse();
            if (url.pathname.endsWith('/participants')) return json(roster);
            if (url.pathname.endsWith('/settings')) return json(settings);
            if (url.pathname.endsWith('/links')) return json({projection: 'management', items: []});
            if (url.pathname.endsWith('/things-to-do')) return json({items: [owned]});
            if (url.pathname.endsWith('/finance/organizer')) return json({audience: 'organizer', registrationId: null,
                pools: [], invoices: [], shares: []});
            return json(event);
        });
        const context = createFrontendContext({session}, true, request);
        context.hydrated.value = true;
        context.visible.value = true;
        const placeholder = defineComponent({template: '<p>Destination</p>'});
        const router = createRouter({history: createMemoryHistory(), routes: [
                {path: '/event/:eventId/admin', component: EventPage},
                {path: '/users/dashboard', component: placeholder},
                {path: '/help', component: placeholder},
                {path: '/:pathMatch(.*)*', component: placeholder},
            ]});
        const origin = `/event/${eventId}/admin`;
        await router.push('/help');
        await router.push(origin);
        const wrapper = mount(App, {attachTo: document.body, global: {
                plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}], [I18NextVue, {i18next: context.i18next}]],
                provide: {[frontendContextKey as symbol]: context},
            }});
        let releaseInvalidation: (TestVoidCallback) | undefined;
        cleanups.push(async function disposeOrganizerJourney(): Promise<void> {
            releaseInvalidation?.();
            wrapper.unmount();
            await context.queryClient.cancelQueries();
            context.queryClient.clear();
            context.updates.dispose();
        });
        await flushPromises();

        // A real query cancellation can finish after the DELETE response. Hold
        // only that completion to exercise the shared receipt handoff as well
        // as its settled failed-navigation state, without holding HTTP authority.
        if (heldInvalidation) {
            const cancelQueries = context.queryClient.cancelQueries.bind(context.queryClient);

            /** Complete actual query cancellation first, then hold only its acknowledgement so the
             * confirmed deletion receipt remains in handoff while another draft can appear. */
            vi.spyOn(context.queryClient, 'cancelQueries').mockImplementationOnce(async function holdCancellation(filters, options): Promise<void> {
                await cancelQueries(filters, options);
                await new Promise<void>(resolve => { releaseInvalidation = resolve; });
            });
        }
        router.onError(() => {});
        router.beforeResolve(function rejectOverview(to): void {
            if (to.path === '/users/dashboard') throw new Error('Controlled Overview delivery failure');
        });
        const confirmation = vi.mocked(window.confirm);
        await wrapper.findAll('.dashboard-accordion-button')[1]!.trigger('click');
        const removal = button(wrapper.findAll('.dashboard-accordion-body')[1]!, 'Delete');
        await removal.trigger('click');
        await flushPromises();
        expect(confirmation).toHaveBeenCalledWith('Delete this item?');
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'DELETE')).toHaveLength(1);
        expect(router.currentRoute.value.path).toBe(origin);
        if (heldInvalidation) expect(releaseInvalidation).toBeTypeOf('function');
        expect(removal.attributes('disabled')).toBeDefined();

        // The first delivery is still pending only in the held variant. A real
        // failed delivery replaces its own success with one common warning.
        if (heldInvalidation) {
            expect(wrapper.get('[data-frontend-notices] .alert-success').text()).toContain(context.messages.value.t('event.organizer.activityDeleted'));
            expect(wrapper.find('[data-frontend-notices] .alert-warning').exists()).toBe(false);
        } else {
            expect(wrapper.get('[data-frontend-notices] .alert-warning').text()).toContain(context.messages.value.t('state.deliveryFailed'));
            expect(wrapper.find('.alert-success').exists()).toBe(false);
        }

        // The parent retains independently admitted Settings and archival, but
        // cannot commit a second irreversible write into the child's exclusive
        // delivery receipt. Check both the visible control and its public event
        // boundary; a disabled button alone cannot protect programmatic dispatch.
        await button(wrapper, 'Entity settings').trigger('click');
        await flushPromises();
        const surface = new DOMWrapper(document.body);
        const parentRemoval = button(surface, 'Delete permanently');
        expect(parentRemoval.attributes('disabled')).toBeDefined();
        expect(button(surface, 'Archive for everyone').attributes('disabled')).toBeUndefined();
        confirmation.mockClear();
        wrapper.findComponent(EntityLifecycleActions).vm.$emit('remove', new MouseEvent('click'));
        await flushPromises();
        expect(confirmation).not.toHaveBeenCalled();
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'DELETE')).toHaveLength(1);
        await button(surface, 'Close').trigger('click');
        await flushPromises();
        releaseInvalidation?.();
        await flushPromises();
        expect(wrapper.get('[data-frontend-notices] .alert-warning').text()).toContain(context.messages.value.t('state.deliveryFailed'));
        expect(wrapper.find('.alert-success').exists()).toBe(false);

        // This genuine roster dialog starts after the failed first delivery.
        // The earlier deletion approval cannot authorize discarding its new input.
        await wrapper.get('.event-participants .accordion-button').trigger('click');
        await button(wrapper.get('.event-participants'), 'Edit dates').trigger('click');
        await flushPromises();
        const departure = surface.get<HTMLInputElement>('.frontend-dialog input[name="departureDate"]');
        expect(departure.element.disabled).toBe(false);
        await departure.setValue('2027-06-02');
        confirmation.mockClear().mockReturnValue(false);
        router.back();
        await vi.waitFor(() => expect(confirmation).toHaveBeenCalledOnce());
        await flushPromises();
        expect(confirmation).toHaveBeenCalledWith('Discard changes?');
        expect(router.currentRoute.value.path).toBe(origin);
        expect(departure.element.isConnected).toBe(true);
        expect(departure.element.value).toBe('2027-06-02');

        // A later deliberate acceptance releases this draft through ordinary
        // route departure; the confirmed deletion never becomes repeatable.
        confirmation.mockClear().mockReturnValue(true);
        router.back();
        await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/help'));
        expect(confirmation).toHaveBeenCalledOnce();
        expect(departure.element.isConnected).toBe(false);
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'DELETE')).toHaveLength(1);
        expect(request.mock.calls.every(([input]) => ['GET', 'DELETE'].includes((input as Request).method))).toBe(true);
    });

    it.each([
        {name: 'participant roster', component: EventParticipants, value: roster,
            props: {startDate: '2027-06-01', endDate: '2027-06-03'}, initiallyOpen: false},
        {name: 'registration links', component: EventBypassLinks, value: {items: [link]}, props: {}, initiallyOpen: false},
        {name: 'participant things', component: EventThingsToDo, value: {items: [card]}, props: {}, initiallyOpen: true},
        {name: 'organizer child groups', component: EventThingsToDo, value: {items: [card]}, props: {admin: true}, initiallyOpen: false},
    ])('reads initial $name counts but polls only while disclosed and visible', async ({name, component, value, props, initiallyOpen}) => {

        // Preserve real asynchronous delivery and control events while advancing
        // only recurring intervals; no timer may manufacture a network response.
        vi.useFakeTimers({toFake: ['setInterval', 'clearInterval']});
        vi.spyOn(Math, 'random').mockReturnValue(0);
        const {wrapper, request, context} = await mounted(component, async () => json(value), props);
        const disclosure = wrapper.findAll('.accordion-button')[0]!;
        if (initiallyOpen) await disclosure.trigger('click');
        await flushPromises();

        // These rows cover initial counts and disclosure without another read;
        // the participant-things row below owns the advanced timer/visibility witness.
        if (name !== 'participant things') {
            expect(request).toHaveBeenCalledOnce();
            expect(disclosure.get('.badge').text()).toBe(component === EventThingsToDo && props.admin ? '0' : '1');
            expect(disclosure.attributes('aria-expanded')).toBe('false');
            await disclosure.trigger('click'); await flushPromises();
            expect(disclosure.attributes('aria-expanded')).toBe('true');
            const key = component === EventParticipants ? eventKeys.participants(session.context, eventId)
                : component === EventBypassLinks ? eventKeys.links(session.context, eventId) : eventKeys.things(session.context, eventId, true);
            expect(context.queryClient.getQueryData(key)).toEqual(value);
            await disclosure.trigger('click'); await flushPromises();
            expect(disclosure.attributes('aria-expanded')).toBe('false');
            expect(request).toHaveBeenCalledOnce();
            return;
        }
        await vi.advanceTimersByTimeAsync(60_000);
        await flushPromises();
        expect(request).toHaveBeenCalledOnce();
        expect(disclosure.get('.badge').text()).toBe(component === EventThingsToDo && props.admin ? '0' : '1');

        await disclosure.trigger('click');
        await flushPromises();
        await vi.advanceTimersByTimeAsync(30_000);
        await flushPromises();
        expect(request).toHaveBeenCalledTimes(2);
        context.visible.value = false;
        await flushPromises();
        await vi.advanceTimersByTimeAsync(60_000);
        expect(request).toHaveBeenCalledTimes(2);
        context.visible.value = true;
        await flushPromises();
        await vi.advanceTimersByTimeAsync(30_000);
        await flushPromises();
        expect(request).toHaveBeenCalledTimes(3);
        await disclosure.trigger('click');
        await flushPromises();
        await vi.advanceTimersByTimeAsync(60_000);
        expect(request).toHaveBeenCalledTimes(3);
    });

    it.each([
        {name: 'roster', component: EventParticipants, value: {participants: [], totals: [], dateTotals: [],
                allergies: [], comments: [], generatedAt: '2026-10-16T00:00:00Z'},
            props: {startDate: '2027-06-01', endDate: '2027-06-03'}},
    ])('distinguishes an unknown $name count from an admitted empty result and retires it on denial', async ({component, value, props}) => {
        let finishRead: (TestValueConsumer<Response>) | undefined;
        let rejectRead = false;
        const result = await mountFrontendEvent(component, async () => rejectRead ? denied()
            : new Promise<Response>(resolve => {finishRead = resolve;}), {eventId, ...props});
        cleanups.push(result.dispose);
        const badge = result.wrapper.get('.accordion-button .badge');
        expect(badge.text()).toBe('Unknown');
        finishRead!(json(value));
        await flushPromises();
        expect(badge.text()).toBe('0');
        rejectRead = true;
        await result.context.queryClient.refetchQueries();
        await flushPromises();
        expect(badge.text()).toBe('Unknown');
    });

    it.each([true])('omits the native notes-summary action when no notes exist (populated=%s)', async populated => {
        const emptyNotes = {...roster, participants: populated ? [{...participant, dietary: [{choice: 'MEAT', additionalInfo: null}]}] : [],
            allergies: [], comments: []};
        const {wrapper} = await mounted(EventParticipants, async () => json(emptyNotes),
            {startDate: '2027-06-01', endDate: '2027-06-03'});
        await wrapper.get('.accordion-button').trigger('click');
        expect(wrapper.findAll('button').some(control => control.text().trim() === 'Allergy / Comment Details')).toBe(false);
        expect(document.querySelector('[role="dialog"]')).toBeNull();
    });

    it('localizes dietary badges and search while retaining date totals as civil dates', async () => {
        vi.stubEnv('TZ', 'America/Los_Angeles');
        const {wrapper, context, request} = await mounted(EventParticipants, async () => json(roster),
            {startDate: '2027-06-01', endDate: '2027-06-03'});
        await wrapper.get('.accordion-button').trigger('click');
        const row = wrapper.get('[data-registration-id="17"]');
        expect(row.findAll('td')[2]!.text()).toBe('6/1/2027 → 6/3/2027');
        context.locale.value = 'de';
        await flushPromises();
        expect(wrapper.get('[data-registration-id="17"]').element).toBe(row.element);
        expect(row.findAll('td')[2]!.text()).toBe('1.6.2027 → 3.6.2027');
        expect(wrapper.get('.js-totals').text()).toContain('ALLERGIEN: 1');
        expect(wrapper.get('.js-date-totals').text()).toContain('2027-06-01: 1');
        await wrapper.get('.js-filter').setValue('Fleisch');
        expect(wrapper.findAll('tbody tr')).toHaveLength(1);
        expect(request).toHaveBeenCalledOnce();
    });

    it('accepts an exact partial roster without specialized fields, aggregates or date prefill', async () => {
        const limited: EventParticipantsContract = {participants: [
            {id: '17', profileId: childId, name: 'Permitted participant'}], hiddenParticipantCount: 2,
            generatedAt: roster.generatedAt};
        let current = limited;
        const {wrapper, request, context} = await mounted(EventParticipants, async request =>
            new URL(request.url).pathname === organizerDatesPath ? organizerDatesResponse() : json(current),
            {startDate: '2027-06-01', endDate: '2027-06-03',
                registrationManagement: {editAcceptedDates: true, removeRegistration: true}});
        await wrapper.get('.accordion-button').trigger('click');
        expect(wrapper.text()).toContain('Permitted participant');
        expect(wrapper.find('.accordion-button .badge').exists()).toBe(false);
        expect(wrapper.get('[data-hidden-participants]').text()).toBe("+2 participants you don't have the permission to view");
        expect(wrapper.find('.js-totals').exists()).toBe(false);
        expect(wrapper.find('.js-date-totals').exists()).toBe(false);
        expect(wrapper.findAll('th').map(heading => heading.text())).toEqual(['Name', 'Actions']);
        expect(wrapper.findAll('button').some(control => control.text().includes('Edit dates'))).toBe(false);
        await wrapper.get('.js-filter').setValue('guest@example.test');
        expect(wrapper.findAll('tbody tr')).toHaveLength(0);
        expect(wrapper.get('[data-hidden-participants]').text()).toContain('+2');
        expect(request).toHaveBeenCalledOnce();

        // A newly admitted date draft survives an admitted refresh, then retires with its source fields.
        current = roster;
        await context.queryClient.refetchQueries({queryKey: eventKeys.participants(session.context, eventId)});
        await flushPromises();
        await button(wrapper, 'Edit dates').trigger('click');
        await flushPromises();
        const arrival = document.querySelector<HTMLInputElement>('[role="dialog"] [name="arrivalDate"]')!;
        arrival.value = '2027-06-02';
        arrival.dispatchEvent(new Event('input', {bubbles: true}));
        current = {...roster, generatedAt: '2026-10-17T00:00:00Z'};
        await context.queryClient.refetchQueries({queryKey: eventKeys.participants(session.context, eventId)});
        await flushPromises();
        expect(arrival.value).toBe('2027-06-02');
        const staleForm = document.querySelector<HTMLFormElement>('[role="dialog"] form')!;
        current = limited;
        await context.queryClient.refetchQueries({queryKey: eventKeys.participants(session.context, eventId)});
        await flushPromises();
        expect(document.querySelector('[role="dialog"]')).toBeNull();
        expect(wrapper.findAll('button').some(control => control.text().includes('Edit dates'))).toBe(false);
        staleForm.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
        await flushPromises();
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
    });

    it('keeps the participant roster read-only and its full totals independent of local search', async () => {
        const {wrapper, request} = await mounted(EventParticipants, async () => json(roster),
            {startDate: '2027-06-01', endDate: '2027-06-03'});
        await wrapper.get('.accordion-button').trigger('click');
        expect(wrapper.text()).toContain('<A guest>');
        expect(wrapper.find('a-guest').exists()).toBe(false);
        expect(wrapper.findAll('button').some(item => item.text().includes('Edit dates'))).toBe(false);
        expect(wrapper.findAll('button').some(item => item.text().trim() === 'Delete')).toBe(false);
        await wrapper.get('.js-filter').setValue('no-match');
        expect(wrapper.findAll('tbody tr')).toHaveLength(0);
        expect(wrapper.get('.js-totals').text()).toContain('MEAT: 1');
        expect(wrapper.get('.js-date-totals').text()).toContain('2027-06-01: 1');
        expect(request).toHaveBeenCalledOnce();
        await button(wrapper, 'Allergy / Comment Details').trigger('click');
        await flushPromises();
        expect(document.querySelector('[role="dialog"]')!.textContent).toContain('<peanuts>');
        expect(document.querySelector('[role="dialog"] peanuts')).toBeNull();
    });

    it('updates an open participant notes selection from fresh admitted rows and closes it after removal', async () => {
        let current = roster;
        const {wrapper, context, request} = await mounted(EventParticipants, async () => json(current),
            {startDate: '2027-06-01', endDate: '2027-06-03'});
        await wrapper.get('.accordion-button').trigger('click');
        await button(wrapper, 'Details').trigger('click');
        await flushPromises();
        expect(document.querySelector('[role="dialog"]')!.textContent).toContain('<peanuts>');

        // Search is presentation only. A fresh full-roster read updates an open
        // participant selection even while its table row is filtered away.
        await wrapper.get('.js-filter').setValue('no-match');
        current = {...roster, participants: [{...participant, dietary: [
                    {choice: 'ALLERGIES', additionalInfo: ' sesame ; soy '},
                    {choice: 'COMMENT', additionalInfo: 'No tomatoes'},
                ]}], allergies: ['sesame', 'soy'], comments: ['No tomatoes']};
        await context.queryClient.refetchQueries({queryKey: eventKeys.participants(session.context, eventId)});
        await flushPromises();
        const dialog = document.querySelector('[role="dialog"]')!;
        expect(dialog.textContent).toContain('sesame');
        expect(dialog.textContent).toContain('soy');
        expect(dialog.textContent).toContain('No tomatoes');
        expect(dialog.textContent).not.toContain('<peanuts>');
        expect(wrapper.findAll('tbody tr')).toHaveLength(0);

        // A removed registration retires the selected identity. Returning data
        // later must not reopen an old read-only dialog automatically.
        current = {...roster, participants: [], allergies: [], comments: []};
        await context.queryClient.refetchQueries({queryKey: eventKeys.participants(session.context, eventId)});
        await flushPromises();
        expect(document.querySelector('[role="dialog"]')).toBeNull();
        current = roster;
        await context.queryClient.refetchQueries({queryKey: eventKeys.participants(session.context, eventId)});
        await flushPromises();
        expect(document.querySelector('[role="dialog"]')).toBeNull();
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
    });

    it('updates an open whole-roster notes summary and closes it when admitted notes become empty', async () => {
        let current = roster;
        const {wrapper, context} = await mounted(EventParticipants, async () => json(current),
            {startDate: '2027-06-01', endDate: '2027-06-03'});
        await wrapper.get('.accordion-button').trigger('click');
        await button(wrapper, 'Allergy / Comment Details').trigger('click');
        await flushPromises();
        expect(document.querySelector('[role="dialog"]')!.textContent).toContain('<peanuts>');

        // Summary membership belongs to the server projection, not the search
        // result or a copied list retained when its dialog first opened.
        await wrapper.get('.js-filter').setValue('no-match');
        current = {...roster, allergies: ['Updated allergy'], comments: ['Updated comment']};
        await context.queryClient.refetchQueries({queryKey: eventKeys.participants(session.context, eventId)});
        await flushPromises();
        expect(document.querySelector('[role="dialog"]')!.textContent).toContain('Updated allergy');
        expect(document.querySelector('[role="dialog"]')!.textContent).toContain('Updated comment');
        expect(document.querySelector('[role="dialog"]')!.textContent).not.toContain('<peanuts>');

        current = {...roster, allergies: [], comments: []};
        await context.queryClient.refetchQueries({queryKey: eventKeys.participants(session.context, eventId)});
        await flushPromises();
        expect(document.querySelector('[role="dialog"]')).toBeNull();
    });

    it('preserves an organizer date draft through a fresh roster read and sends the captured registration once', async () => {
        const writes: FrontendEventOrganizerWritesPathBody[] = [];
        const {wrapper, context} = await mounted(EventParticipants, async request => {
            const path = new URL(request.url).pathname;
            if (path === organizerDatesPath) {
                if (request.method === 'PATCH') {
                    expect(request.headers.get('If-Match')).toBe(organizerDatesToken);
                    writes.push({path, body: await request.json()});
                    return organizerDatesResponse('2027-06-02');
                }
                return organizerDatesResponse();
            }
            return json(roster);
        }, {startDate: '2027-06-01', endDate: '2027-06-03',
            registrationManagement: {editAcceptedDates: true, removeRegistration: true}});
        await wrapper.get('.accordion-button').trigger('click');
        await button(wrapper, 'Edit dates').trigger('click');
        await flushPromises();
        const dialog = wrapper.findAllComponents(AppDialog).find(value => value.props('open'))!;
        const arrival = document.querySelector<HTMLInputElement>('[role="dialog"] [name="arrivalDate"]')!;
        arrival.value = '2027-06-02';
        arrival.dispatchEvent(new Event('input', {bubbles: true}));
        await context.queryClient.refetchQueries({queryKey: eventKeys.participants(session.context, eventId)});
        await flushPromises();
        expect(arrival.value).toBe('2027-06-02');
        const form = document.querySelector<HTMLFormElement>('[role="dialog"] form')!;
        form.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
        await flushPromises();
        expect(writes).toEqual([{path: organizerDatesPath, body: {arrivalDate: '2027-06-02', departureDate: '2027-06-03'}}]);
        expect(dialog.props('open')).toBe(false);
        expect(wrapper.text()).toContain('Attendance dates updated');
        const notices = document.querySelectorAll<HTMLElement>('.frontend-notification.alert-success');
        expect(notices).toHaveLength(1);
        expect(notices[0]!.closest('[role="dialog"]')).toBeNull();
        expect(notices[0]!.querySelector('.frontend-notice-actions')).toBeNull();
    });

    it('retires the comparison when prepared date management is revoked and requires a fresh opening', async () => {
        const {wrapper, request} = await mounted(EventParticipants, async request =>
            new URL(request.url).pathname === organizerDatesPath ? organizerDatesResponse() : json(roster),
            {startDate: '2027-06-01', endDate: '2027-06-03',
                registrationManagement: {editAcceptedDates: true, removeRegistration: true}});
        await wrapper.get('.accordion-button').trigger('click');
        await button(wrapper, 'Edit dates').trigger('click');
        await flushPromises();
        const arrival = document.querySelector<HTMLInputElement>('[role="dialog"] [name="arrivalDate"]')!;
        arrival.value = '2027-06-02';
        arrival.dispatchEvent(new Event('input', {bubbles: true}));
        const staleForm = document.querySelector<HTMLFormElement>('[role="dialog"] form')!;
        await wrapper.setProps({registrationManagement: {editAcceptedDates: false, removeRegistration: true}});
        expect(arrival.isConnected).toBe(false);
        expect(wrapper.text()).toContain('<A guest>');
        staleForm.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
        await flushPromises();
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'PATCH')).toHaveLength(0);
        await wrapper.setProps({registrationManagement: {editAcceptedDates: true, removeRegistration: true}});
        expect(document.querySelector('[role="dialog"] [name="arrivalDate"]')).toBeNull();
        await button(wrapper, 'Edit dates').trigger('click');
        await flushPromises();
        expect(document.querySelector<HTMLInputElement>('[role="dialog"] [name="arrivalDate"]')?.value).toBe(participant.arrivalDate);
    });

    it('removes only the confirmed row and retires private roster/modal content after a real denial', async () => {
        let fail = false;
        const review: NormalizedPermissionChangeReviewContract = {reviewToken: '"edit-cmV2aWV3"', prospectiveGroupIds: [],
            status: 'review', disclosure: 'limited', accessChanges: [], contributions: [], warnings: ['registration-removal-finance']};
        const {wrapper, context, request} = await mounted(EventParticipants, async req => {
            if (req.method === 'POST') return json(review);
            if (req.method === 'PATCH') return json({changed: true});
            return fail ? denied() : json(roster);
        }, {startDate: '2027-06-01', endDate: '2027-06-03',
            registrationManagement: {editAcceptedDates: true, removeRegistration: true}});
        await wrapper.get('.accordion-button').trigger('click');
        await button(wrapper, 'Delete').trigger('click');
        await flushPromises();
        [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')]
            .find(control => control.textContent?.trim() === 'Cancel')!.click();
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'PATCH')).toHaveLength(0);
        await button(wrapper, 'Delete').trigger('click');
        await flushPromises();
        document.querySelector<HTMLButtonElement>('[data-event-registration-confirm]')!.click();
        await flushPromises();
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'PATCH')).toHaveLength(1);
        await button(wrapper, 'Details').trigger('click');
        fail = true;
        await context.queryClient.refetchQueries({queryKey: eventKeys.participants(session.context, eventId)});
        await flushPromises();
        expect(wrapper.text()).not.toContain('<A guest>');
        expect(document.querySelector('[role="dialog"]')).toBeNull();
    });

    it('copies the actual listed token explicitly and preserves editable native Uses without promising automatic copy', async () => {
        const copied = vi.fn(async () => {});
        vi.stubGlobal('navigator', {...navigator, clipboard: {writeText: copied}});
        const expiring = {...link, expiresAt: '2026-11-01T01:30:00Z'};
        let phase = 'held';
        let finishRead!: TestValueConsumer<Response>;
        const initialRead = new Promise<Response>(resolve => { finishRead = resolve; });
        const writes: unknown[] = [];
        const result = await mountFrontendEvent(EventBypassLinks, async request => {
            if (request.method === 'POST') {writes.push(await request.json()); return json({id: linkId, token: 'created-token'});}
            if (phase === 'held') return initialRead;
            if (phase === 'denied') return denied();
            return json({items: [expiring]});
        }, {eventId});
        cleanups.push(result.dispose);
        const {wrapper, context, request} = result;
        const badge = wrapper.get('.accordion-button .badge');
        try { expect(badge.text()).toBe('Unknown'); }
        finally { phase = 'links'; finishRead(json({items: []})); await flushPromises(); }
        expect(badge.text()).toBe('0');
        await context.queryClient.refetchQueries({queryKey: eventKeys.links(session.context, eventId)}); await flushPromises();
        await wrapper.get('.accordion-button').trigger('click');
        await button(wrapper, 'Copy').trigger('click');
        await flushPromises();
        expect(copied.mock.calls[0]).toEqual([`${location.origin}/event/${eventId}?regToken=real-row-token`]);
        const row = wrapper.get('[data-link-id="' + linkId + '"]');
        expect(row.findAll('td')[1]!.text()).toContain('10/16/2026');
        expect(row.findAll('td')[2]!.text()).toContain('11/1/2026');
        const beforeLocale = request.mock.calls.length;
        context.locale.value = 'de'; await flushPromises();
        expect(wrapper.get('[data-link-id="' + linkId + '"]').element).toBe(row.element);
        expect(row.findAll('td')[1]!.text()).toContain('16.10.2026');
        expect(row.findAll('td')[2]!.text()).toContain('1.11.2026');
        expect(row.get('code').text()).toBe(link.token);
        expect(expiring.createdAt).toBe(link.createdAt); expect(expiring.expiresAt).toBe('2026-11-01T01:30:00Z');
        expect(request).toHaveBeenCalledTimes(beforeLocale);
        context.locale.value = 'en'; await flushPromises();
        await button(wrapper, 'Create link').trigger('click');
        await flushPromises();
        const input = document.querySelector<HTMLInputElement>('[role="dialog"] input[type="number"]')!;
        expect(input.readOnly).toBe(false);
        input.value = '3';
        input.dispatchEvent(new Event('input', {bubbles: true}));
        document.querySelector<HTMLFormElement>('[role="dialog"] form')!.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
        await flushPromises();
        expect(writes).toEqual([{maxUses: 3}]);
        expect(copied).toHaveBeenCalledOnce();
        expect(document.querySelector('[role="dialog"]')).toBeNull();
        const notices = document.querySelectorAll<HTMLElement>('.frontend-notification.alert-success');
        expect(notices).toHaveLength(1);
        expect(notices[0]!.textContent).toContain('Link created.');
        expect(notices[0]!.querySelector('.frontend-notice-actions')).toBeNull();
        phase = 'denied';
        await context.queryClient.refetchQueries({queryKey: eventKeys.links(session.context, eventId)}); await flushPromises();
        expect(badge.text()).toBe('Unknown');
    });

    it('does not replay an unknown link creation during explicit list recovery', async () => {
        const {wrapper, request} = await mounted(EventBypassLinks, async req => {
            if (req.method === 'POST') throw new Error('Connection lost after dispatch');
            return json({items: [link]});
        });
        vi.mocked(window.confirm).mockReturnValue(true);
        await wrapper.get('.accordion-button').trigger('click');
        await button(wrapper, 'Create link').trigger('click');
        await flushPromises();
        document.querySelector<HTMLFormElement>('[role="dialog"] form')!.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
        await flushPromises();
        expect(document.body.textContent).toContain('The result is uncertain.');

        // Recovery belongs inside the actual open portal. The background list
        // intentionally has no duplicate action while the creation dialog is open.
        const recovery = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')]
            .find(control => control.textContent?.trim() === 'Refresh');
        expect(recovery).toBeDefined();
        recovery!.click();
        await flushPromises();
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'POST')).toHaveLength(1);
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'GET')).toHaveLength(2);
        expect(document.querySelector('[role="dialog"]')).toBeNull();
    });

    it('shares ungrouped participant cards while preserving native links, archive status and local filters', async () => {
        const {wrapper, request} = await mounted(EventThingsToDo, async req => {
            expect(req.method).toBe('GET');
            return json({items: [card], mayUnlink: true});
        });
        expect(wrapper.get('article .card-body').attributes('href')).toBe(`/activity/${childId}`);
        expect(wrapper.text()).not.toContain('Only my overview');
        expect(wrapper.text()).not.toContain('Hidden for me');
        expect(wrapper.text()).toContain('Shared shifts');
        await wrapper.get('input[type="search"]').setValue('no-match');
        expect(wrapper.findAll('article')).toHaveLength(0);
        expect(request).toHaveBeenCalledOnce();
        await wrapper.get('input[type="search"]').setValue('');
        expect(wrapper.get('article').text()).toContain('Archived');
        expect(wrapper.get('article').findAll('button')).toHaveLength(0);
        expect(request).toHaveBeenCalledOnce();
    });

    it('inspects an uncertain organizer unlink by rereading the section without replaying the write', async () => {
        let unlinked = false;
        const writes: unknown[] = [];
        const {wrapper, request} = await mounted(EventThingsToDo, respond, {admin: true});

        /** Deliver the lost write through the same section command now used by organizer unlink. */
        async function respond(input: Request): Promise<Response> {
            const {pathname} = new URL(input.url);
            if (pathname === thingsPath) {
                expect(input.method).toBe('GET');
                return json({items: unlinked ? [] : [card], mayUnlink: true});
            }
            expect(pathname).toBe(unlinkPath);
            if (input.method === 'GET') return json({eventId: null, expectedEventId: eventId, side: 'event', editToken: unlinkEditToken});
            if (input.method === 'POST') return json(unlinkReport);
            expect(input.method).toBe('PATCH');
            writes.push(await input.json());
            unlinked = true;
            throw new Error('Connection lost after dispatch');
        }

        await wrapper.findAll('.dashboard-accordion-button')[1]!.trigger('click');
        const opener = button(wrapper, 'Unlink from event');
        opener.element.focus();
        await opener.trigger('click');
        const surface = new DOMWrapper(document.body);
        await vi.waitFor(() => expect(surface.find('[data-event-unlink-confirm]').exists()).toBe(true));
        await surface.get('[data-event-unlink-confirm]').trigger('click');
        await vi.waitFor(() => {
            expect(surface.find('[role="dialog"]').exists()).toBe(false);
            expect(document.activeElement).toBe(opener.element);
        });
        expect(wrapper.text()).toContain('The result is uncertain.');
        expect(opener.attributes('aria-disabled')).toBe('true');
        expect(wrapper.find(`a[href="${card.url}"]`).exists()).toBe(true);
        expect(writes).toEqual([{editToken: unlinkEditToken,
            acknowledgement: {reviewToken: unlinkReport.reviewToken, prospectiveGroupIds: []}}]);
        await opener.trigger('click');
        expect(surface.find('[role="dialog"]').exists()).toBe(false);

        // Recovery must select the existing organizer projection instead of replaying an uncertain PATCH.
        await button(wrapper, 'Refresh').trigger('click');
        await flushPromises();
        const reads = request.mock.calls.filter(([input]) => new URL((input as Request).url).pathname === thingsPath);
        expect(reads).toHaveLength(2);
        expect(reads.every(([input]) => new URL((input as Request).url).searchParams.get('view') === 'admin')).toBe(true);
        expect(writes).toHaveLength(1);
        expect(wrapper.find(`a[href="${card.url}"]`).exists()).toBe(false);
        expect(wrapper.text()).not.toContain('The result is uncertain.');
    });
});
