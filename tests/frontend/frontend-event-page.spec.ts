// @vitest-environment happy-dom

/** Exercise Event page read dependencies, independent private sections and shared registration recovery.
 * Mounted production owners consume controlled HTTP and real Query observers; held dependent reads expose
 * progress/draft lifetimes, while these fixtures establish no server admission or persisted attendance. */

import type {
    EventMetadataContract,
    EventParticipantContract,
    EventViewContract,
    EventRegistrationReviewCommandContract,
    EventRegistrationReviewedInputContract,
    EventSettingsContract,
    FinanceViewContract,
    NormalizedPermissionAccessConfirmationContract,
    NormalizedPermissionAccessEditorContract,
    NormalizedPermissionChangeReviewContract,
    OverviewCardContract,
    PreparedEventRegistrationLinksContract,
} from '../../src/types/shared/ApiSchemas';
import type {TestValueFactory, TestVoidCallback} from '../../src/types/tests/TestTypes';
import type {FrontendEventPageDraftsControlValue} from '../../src/types/tests/TestFrontendTypes';

import {afterEach, describe, expect, it, vi} from 'vitest';
import {DOMWrapper} from '@vue/test-utils';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import {QueryObserver} from '@tanstack/vue-query';
import EventPage from '../../src/frontend/features/event/EventPage.vue';
import EventSummary from '../../src/frontend/features/event/reading/EventSummary.vue';
import EventThingsToDo from '../../src/frontend/features/event/reading/EventThingsToDo.vue';
import {eventKeys, overviewKeys} from '../../src/frontend/app/queries/queryKeys';
import {ApiFailure} from '../../src/frontend/app/transport/errors';
import {createFrontendEventSession, createFrontendEventView, frontendEventId} from '../factories/frontendEventFactory';
import {frontendEventJson as json, mountFrontendEvent} from '../keywords/frontendUiKeywords';

const cleanups: Array<TestValueFactory<Promise<void>>> = [];
afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) await cleanup();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
});

/** Mount the complete Event page, retaining real query, command and response owners.
 * Supply a reviewed registration and its next fresh detail through the HTTP boundary. */
async function registrationVisit() {
    const view: EventViewContract = createFrontendEventView({requireDietaryInfo: false,
        participationActions: {organizer: false, editAcceptedDates: false, removeRegistration: false,
            saveOwnRegistration: true, cancelOwnRegistration: false}});
    delete view.capabilities;
    const report: NormalizedPermissionChangeReviewContract = {reviewToken: '"edit-cmVnaXN0ZXI"', prospectiveGroupIds: [],
        status: 'informational', disclosure: 'limited', accessChanges: [], contributions: [], warnings: []};
    const reviews: EventRegistrationReviewCommandContract[] = [];
    const writes: EventRegistrationReviewedInputContract[] = [];
    const detailPath = `/api/v1/events/${frontendEventId}`;
    const reviewPath = `${detailPath}/registration/review`;
    const mounted = await mountFrontendEvent(EventPage, async request => {
        const path = new URL(request.url).pathname;
        if (request.method === 'POST') {
            expect(path).toBe(reviewPath);
            reviews.push(await request.json());
            return json(report);
        }
        if (request.method === 'PATCH') {
            expect(path).toBe(reviewPath);

            // The acknowledged write changes the next real feature GET rather
            // than installing a manual query-cache alias as read authority.
            writes.push(await request.json());
            view.registrationCount = 1;
            view.registration = {id: '17', arrivalDate: '2027-06-01', departureDate: '2027-06-03',
                dietary: [], allergyNotes: '', dietComment: ''};
            return json({changed: true});
        }
        expect(request.method).toBe('GET');
        expect(path).toBe(detailPath);
        return json(view);
    }, {});
    cleanups.push(mounted.dispose);
    return {...mounted, reviews, writes, report};
}

/** Deliberate submission exercises EventRegistration's actual EventPage follow-up. */
async function submitRegistration(mounted: Pick<Awaited<ReturnType<typeof registrationVisit>>, 'wrapper'>) {
    await mounted.wrapper.get('#arrivalDate').setValue('2027-06-01');
    await mounted.wrapper.get('#departureDate').setValue('2027-06-03');
    await mounted.wrapper.get('#registrationForm').trigger('submit');
    await flushPromises();
}

describe('Event page read dependencies', () => {
    it('admits newly granted Event Settings in the open Access drawer and retires both on withdrawal', async () => {
        const view: EventViewContract = createFrontendEventView({preparedAccess: true, information: {participants: false, attachments: false},
            participationActions: {organizer: false, editAcceptedDates: false, removeRegistration: false,
                saveOwnRegistration: false, cancelOwnRegistration: false}});
        delete view.capabilities;
        const settings: EventSettingsContract = {id: frontendEventId, title: view.title, settingsToken: 'event-settings-fixture',
            headerUrl: null, headerVersion: null, editableFields: ['title'], access: null,
            capabilities: {editHeader: false, managePermissions: false, duplicate: true, remove: false,
                manageArchive: false, archive: false, restore: false, manageAutomation: false, export: false}, archive: view.archive};
        const access: NormalizedPermissionAccessEditorContract = {
            resource: {resourceType: 'event', resourceId: frontendEventId}, pairs: [], policies: [], effective: [],
        };
        const metadata: EventMetadataContract = {id: frontendEventId, values: {title: view.title}, editableFields: ['title'],
            editToken: '"edit-event-settings-title"'};
        let holdMetadata = false;
        let releaseMetadata: TestVoidCallback | undefined;
        const requests: string[] = [];
        const path = `/api/v1/events/${frontendEventId}`;
        const settingsPath = `${path}/settings`;
        const metadataPath = `${path}/metadata`;
        const accessPath = `/api/v1/access/event/${frontendEventId}`;
        const mounted = await mountFrontendEvent(EventPage, async request => {
            expect(request.method).toBe('GET');
            const requestedPath = new URL(request.url).pathname;
            requests.push(requestedPath);
            if (requestedPath === settingsPath) return json(settings);
            if (requestedPath === metadataPath) {
                const response = json(metadata);
                response.headers.set('ETag', metadata.editToken);
                if (holdMetadata) return new Promise<Response>(resolve => { releaseMetadata = () => resolve(response); });
                return response;
            }
            if (requestedPath === accessPath) return json(access);
            if (requestedPath === `${accessPath}/links`) return json({links: [], manageableCount: 0, insufficientAccessCount: 0});
            expect(requestedPath).toBe(path);
            return json(view);
        }, {});
        cleanups.push(mounted.dispose);
        const surface = new DOMWrapper(document.body);
        const actor = mounted.context.session.value?.context;
        const editor = eventKeys.settings(actor, frontendEventId);
        const metadataKey = eventKeys.metadata(actor, frontendEventId);
        const gear = 'button.entity-header-settings';

        /** Publish the latest ordinary Event hints through the production page observer. */
        async function refreshDetail() {
            await mounted.context.queryClient.refetchQueries({queryKey: eventKeys.detail(actor, frontendEventId, false)});
            await flushPromises();
        }

        await mounted.wrapper.get(gear).trigger('click');
        await flushPromises();
        expect(surface.find('#frontend-settings-tab-access').exists()).toBe(true);
        expect(requests).toContain(accessPath);
        expect(requests).not.toContain(settingsPath);

        view.preparedSettings = true;
        view.preparedMetadata = true;
        await refreshDetail();
        expect(surface.find('#frontend-settings-tab-actions').exists()).toBe(true);
        expect(surface.find('#frontend-settings-tab-access').exists()).toBe(true);
        expect(requests.filter(value => value === settingsPath)).toHaveLength(1);
        expect(mounted.context.queryClient.getQueryData(editor)).toEqual(settings);

        await surface.get('#frontend-settings-tab-general').trigger('click');
        await flushPromises();
        await surface.get('[name="title"]').setValue('Unsaved Event title');
        delete view.preparedMetadata;
        await refreshDetail();
        expect(surface.find('[name="title"]').exists()).toBe(false);
        expect(surface.find('#frontend-settings-tab-actions').exists()).toBe(true);
        expect(mounted.context.queryClient.getQueryData(metadataKey)).toBeUndefined();

        holdMetadata = true;
        view.preparedMetadata = true;
        await refreshDetail();
        await surface.get('#frontend-settings-tab-general').trigger('click');
        await vi.waitFor(() => expect(releaseMetadata).toBeDefined());
        expect(surface.find('[name="title"]').exists()).toBe(false);
        releaseMetadata!();
        await flushPromises();
        expect(surface.get<HTMLInputElement>('[name="title"]').element.value).toBe('Unsaved Event title');

        delete view.preparedSettings;
        delete view.preparedAccess;
        await refreshDetail();
        expect(mounted.wrapper.find(gear).exists()).toBe(false);
        expect(surface.find('#frontend-settings-tab-access').exists()).toBe(false);
        expect(mounted.context.queryClient.getQueryData(editor)).toBeUndefined();
        expect(mounted.context.queryClient.getQueryData(metadataKey)).toBeUndefined();
    });

    it('keeps Event Actions open after a metadata-only denial and reads a later grant independently', async () => {
        const view: EventViewContract = createFrontendEventView({preparedSettings: true, preparedMetadata: true,
            information: {participants: false, attachments: false}, participationActions: {organizer: false,
                editAcceptedDates: false, removeRegistration: false, saveOwnRegistration: false, cancelOwnRegistration: false}});
        delete view.capabilities;
        const settings: EventSettingsContract = {id: frontendEventId, title: view.title, settingsToken: 'event-actions-fixture',
            headerUrl: null, headerVersion: null, editableFields: [], access: null, archive: view.archive,
            capabilities: {editHeader: false, managePermissions: false, duplicate: true, remove: false,
                manageArchive: false, archive: false, restore: false, manageAutomation: false, export: false}};
        const metadata: EventMetadataContract = {id: frontendEventId, values: {title: view.title}, editableFields: ['title'],
            editToken: '"edit-event-metadata-regrant"'};
        let metadataReads = 0;
        let metadataDenied = true;
        const detailPath = `/api/v1/events/${frontendEventId}`;
        const mounted = await mountFrontendEvent(EventPage, async request => {
            expect(request.method).toBe('GET');
            const path = new URL(request.url).pathname;
            if (path === `${detailPath}/settings`) return json(settings);
            if (path === `${detailPath}/metadata`) {
                metadataReads++;
                if (metadataDenied) {
                    return new Response(JSON.stringify({type: 'about:blank', title: 'Forbidden', status: 403,
                        detail: 'Metadata unavailable', requestId: 'event-metadata-denial', code: 'FORBIDDEN',
                        messageKey: 'api:errors.FORBIDDEN', params: {}}), {status: 403, headers: {
                        'Content-Type': 'application/problem+json', 'X-Surveyor-Context': createFrontendEventSession().context}});
                }
                const response = json(metadata);
                response.headers.set('ETag', metadata.editToken);
                return response;
            }
            expect(path).toBe(detailPath);
            return json(view);
        }, {});
        cleanups.push(mounted.dispose);
        const surface = new DOMWrapper(document.body);
        const actor = mounted.context.session.value?.context;
        const detail = eventKeys.detail(actor, frontendEventId, false);
        const ordinary = eventKeys.settings(actor, frontendEventId);
        const metadataKey = eventKeys.metadata(actor, frontendEventId);

        await mounted.wrapper.get('button.entity-header-settings').trigger('click');
        await flushPromises();
        expect(metadataReads).toBe(1);
        expect(surface.find('#frontend-settings-tab-actions').exists()).toBe(true);
        expect(surface.find('#frontend-settings-tab-general').exists()).toBe(false);
        expect(mounted.context.queryClient.getQueryData(ordinary)).toEqual(settings);

        // A later detail records a new grant even though the independently cached Settings still lists no fields.
        delete view.preparedMetadata;
        await mounted.context.queryClient.refetchQueries({queryKey: detail});
        metadataDenied = false;
        view.preparedMetadata = true;
        await mounted.context.queryClient.refetchQueries({queryKey: detail});
        await flushPromises();
        await surface.get('#frontend-settings-tab-general').trigger('click');
        await flushPromises();
        expect(metadataReads).toBe(2);
        expect(surface.get<HTMLInputElement>('[name="title"]').element.value).toBe(view.title);
        expect(mounted.context.queryClient.getQueryData(ordinary)).toEqual(settings);

        // If the detail never saw an intervening withdrawal, a fresh positive Settings read can reopen discovery.
        metadataDenied = true;
        await mounted.context.queryClient.refetchQueries({queryKey: metadataKey});
        await flushPromises();
        expect(surface.find('#frontend-settings-tab-general').exists()).toBe(false);
        expect(surface.find('#frontend-settings-tab-actions').exists()).toBe(true);
        metadataDenied = false;
        settings.editableFields = ['title'];
        await mounted.context.queryClient.refetchQueries({queryKey: ordinary});
        await flushPromises();
        await surface.get('#frontend-settings-tab-general').trigger('click');
        await flushPromises();
        expect(metadataReads).toBe(4);
        expect(surface.get<HTMLInputElement>('[name="title"]').element.value).toBe(view.title);
    });

    /** Exercise both real Finance mounts on one ordinary Event and retire only the withdrawn audience. */
    it('keeps participant Finance when organizer authority is withdrawn from the same Event', async () => {
        const view: EventViewContract = createFrontendEventView({hasInvoicePools: true,
            registration: {id: '17', arrivalDate: '2027-06-01', departureDate: '2027-06-03',
                dietary: [], allergyNotes: '', dietComment: ''},
            information: {participants: false, attachments: false, organizerFinance: true},
            participationActions: {organizer: false, editAcceptedDates: false, removeRegistration: false,
                saveOwnRegistration: false, cancelOwnRegistration: false}});
        delete view.capabilities;
        const participant: FinanceViewContract = {audience: 'participant', registrationId: '17', pools: [], invoices: [], shares: []};
        const organizer: FinanceViewContract = {audience: 'organizer', registrationId: null, pools: [], invoices: [], shares: []};
        const reads: string[] = [];
        const mounted = await mountFrontendEvent(EventPage, async request => {
            const path = new URL(request.url).pathname;
            reads.push(path);
            if (path.endsWith('/finance')) return json(participant);
            if (path.endsWith('/finance/organizer')) return json(organizer);
            return json(view);
        }, {});
        cleanups.push(mounted.dispose);
        const actor = mounted.context.session.value?.context;
        const detail = `/api/v1/events/${frontendEventId}`;
        const participantKey = [...eventKeys.finance(actor, frontendEventId), 'en'];
        const organizerKey = [...eventKeys.finance(actor, frontendEventId, true), 'en'];
        const organizerBreakdown = [...eventKeys.financeBreakdown(actor, frontendEventId, frontendEventId, '1', true), 'en'];

        // A registered Configure delegate who lacks Coordination can use both audiences from ordinary detail.
        expect(mounted.wrapper.findAll('[data-finance-section]')).toHaveLength(2);
        expect(mounted.wrapper.find('[data-finance-management-header]').exists()).toBe(true);
        expect(mounted.context.queryClient.getQueryData(participantKey)).toEqual(participant);
        expect(mounted.context.queryClient.getQueryData(organizerKey)).toEqual(organizer);
        mounted.context.queryClient.setQueryData(organizerBreakdown, {private: 'organizer explanation'});

        // An omitted hint does not admit a private section or revoke either cached result.
        const admittedInformation = view.information;
        delete view.information;
        delete view.hasInvoicePools;
        reads.length = 0;
        const detailKey = eventKeys.detail(actor, frontendEventId);
        await mounted.context.queryClient.refetchQueries({queryKey: detailKey, exact: true});
        await flushPromises();
        expect(reads).toEqual([detail]);
        expect(mounted.wrapper.findAll('[data-finance-section]')).toHaveLength(0);
        expect(mounted.context.queryClient.getQueryData(participantKey)).toEqual(participant);
        expect(mounted.context.queryClient.getQueryData(organizerKey)).toEqual(organizer);
        expect(mounted.context.queryClient.getQueryData(organizerBreakdown)).toEqual({private: 'organizer explanation'});

        view.hasInvoicePools = true;
        view.information = admittedInformation;
        await mounted.context.queryClient.refetchQueries({queryKey: detailKey, exact: true});
        await flushPromises();
        expect(mounted.wrapper.findAll('[data-finance-section]')).toHaveLength(2);

        // Refresh after a grant withdrawal must retire both organizer cache levels and read the remaining audience.
        view.information = {participants: false, attachments: false, organizerFinance: false};
        reads.length = 0;
        await mounted.wrapper.get('button[aria-label="Refresh"]').trigger('click');
        await flushPromises();
        expect(reads).toEqual([detail, `${detail}/finance`]);
        expect(mounted.wrapper.findAll('[data-finance-section]')).toHaveLength(1);
        expect(mounted.wrapper.find('[data-finance-management-header]').exists()).toBe(false);
        expect(mounted.context.queryClient.getQueryData(participantKey)).toEqual(participant);
        expect(mounted.context.queryClient.getQueryData(organizerKey)).toBeUndefined();
        expect(mounted.context.queryClient.getQueryData(organizerBreakdown)).toBeUndefined();

        // Losing the current registration closes and retires the participant projection at the next Event read.
        view.registration = null;
        view.hasInvoicePools = false;
        await mounted.context.queryClient.refetchQueries({queryKey: eventKeys.detail(actor, frontendEventId), exact: true});
        await flushPromises();
        expect(mounted.wrapper.find('[data-finance-section]').exists()).toBe(false);
        expect(mounted.context.queryClient.getQueryData(participantKey)).toBeUndefined();
    });

    /** A full Event hides new registration. An open place uses the shared confirmation and cutoff recovery. */
    it('hides new registration at capacity and confirms a reviewed save when a place opens', async () => {
        const view: EventViewContract = createFrontendEventView({requireDietaryInfo: false, isFull: true, maxParticipants: 1});
        delete view.capabilities;
        let saved = false;
        let cutoffClosed = false;
        view.participationActions = {organizer: false, editAcceptedDates: false, removeRegistration: false,
            saveOwnRegistration: false, cancelOwnRegistration: false};
        const report: NormalizedPermissionChangeReviewContract = {reviewToken: '"edit-Y2FwYWNpdHk"', prospectiveGroupIds: [],
            status: 'review', disclosure: 'limited', accessChanges: [], contributions: [],
            warnings: ['remaining-contributions']};
        const proposals: EventRegistrationReviewCommandContract[] = [];
        const accepted: EventRegistrationReviewedInputContract[] = [];
        const mounted = await mountFrontendEvent(EventPage, async request => {
            const path = new URL(request.url).pathname;
            if (path.endsWith('/registration/review') && request.method === 'POST') {
                const proposal: EventRegistrationReviewCommandContract = await request.json();
                proposals.push(proposal);
                return json(proposal.kind === 'cancel'
                    ? {...report, reviewToken: '"edit-Y2FuY2Vs"', warnings: []} : report);
            }
            if (path.endsWith('/registration/review') && request.method === 'PATCH') {
                const input: EventRegistrationReviewedInputContract = await request.json();
                accepted.push(input);
                if (input.command.kind === 'cancel') {
                    cutoffClosed = true;
                    return new Response(JSON.stringify({type: 'about:blank', title: 'Cancellation closed', status: 403,
                        detail: 'Cancellation is not allowed after registration deadline has passed', code: 'EVENT_CANCELLATION_CLOSED',
                        messageKey: 'api:errors.EVENT_CANCELLATION_CLOSED', params: {}, requestId: 'late-event-cutoff'}),
                    {status: 403, headers: {'Content-Type': 'application/problem+json', 'X-Surveyor-Context': createFrontendEventSession().context}});
                }
                saved = true;
                return json({changed: true});
            }
            expect(request.method).toBe('GET');
            return json(saved ? {...view, participationActions: {...view.participationActions, cancelOwnRegistration: !cutoffClosed},
                ...(cutoffClosed ? {bindingDeadline: '2000-01-01T12:00:00Z', ownCancellationClosed: {ownerName: 'Actual Event owner'}} : {}),
                registration: {id: '17', arrivalDate: '2027-06-01', departureDate: '2027-06-03',
                    dietary: [], allergyNotes: '', dietComment: ''}} : view);
        }, {});
        cleanups.push(mounted.dispose);
        await vi.waitFor(() => expect(mounted.wrapper.text()).toContain('Event fixture'));
        expect(mounted.wrapper.find('#registrationForm').exists()).toBe(false);
        expect(proposals).toHaveLength(0);

        view.isFull = false;
        view.participationActions.saveOwnRegistration = true;
        await mounted.context.queryClient.refetchQueries({queryKey: eventKeys.detail(createFrontendEventSession().context, frontendEventId, false)});
        await submitRegistration(mounted);
        expect(proposals).toEqual([{kind: 'save', input: {arrivalDate: '2027-06-01', departureDate: '2027-06-03', dietary: []}}]);
        expect(accepted).toHaveLength(0);
        expect(document.querySelector('[data-permission-consequence-review]')).not.toBeNull();
        document.querySelector<HTMLButtonElement>('[data-event-registration-confirm]')!.click();
        await flushPromises();
        expect(accepted).toEqual([{command: proposals[0], acknowledgement: {reviewToken: report.reviewToken, prospectiveGroupIds: []}}]);

        // A cutoff reached after opening the review refreshes the still-current owner guidance without replaying Cancel.
        await mounted.wrapper.get('#cancelRegistrationBtn').trigger('click');
        await flushPromises();
        expect(proposals[1]).toEqual({kind: 'cancel'});
        expect(accepted).toHaveLength(1);
        document.querySelector<HTMLButtonElement>('[data-event-registration-confirm]')!.click();
        await vi.waitFor(() => expect(mounted.wrapper.text()).toContain('No cancellation instructions are available.'));
        expect(accepted.filter(input => input.command.kind === 'cancel')).toHaveLength(1);
        expect(mounted.wrapper.text()).toContain('Cancellation is not allowed after registration deadline has passed');
        expect(mounted.wrapper.text()).toContain('Contact the owner, Actual Event owner, through a channel you already know.');
        expect(mounted.wrapper.find('#cancelRegistrationBtn').exists()).toBe(false);
    });

    it('enters independently admitted participant and attachment reads without command context', async () => {
        const ordinary: EventViewContract = {...createFrontendEventView(),
            information: {participants: true, attachments: true, exportParticipants: true}};
        delete ordinary.capabilities;
        delete ordinary.hasInvoicePools;
        const paths: string[] = [];
        const mounted = await mountFrontendEvent(EventPage, async request => {
            const path = new URL(request.url).pathname;
            paths.push(path);
            if (path.endsWith('/participants')) return json({participants: [], generatedAt: '2026-11-08T00:00:00Z'});
            if (path.endsWith('/things-to-do')) return json({items: []});
            return json(ordinary);
        }, {});
        cleanups.push(mounted.dispose);
        await vi.waitFor(() => expect(paths.some(path => path.endsWith('/participants'))).toBe(true));
        await vi.waitFor(() => expect(paths.some(path => path.endsWith('/things-to-do'))).toBe(true));
        expect(paths.some(path => path.includes('/finance'))).toBe(false);
        expect(mounted.wrapper.find('button[aria-label="Entity settings"]').exists()).toBe(false);
        expect(mounted.wrapper.get(`a[href="/event/${frontendEventId}/export/participants"]`).attributes('target')).toBe('_blank');
        expect(mounted.wrapper.find('.alert-danger').exists()).toBe(false);
    });

    it('refreshes admitted Event Things after Access Save without refreshing Finance', async () => {
        const view: EventViewContract = createFrontendEventView({preparedAccess: true, hasInvoicePools: true, registrationCount: 1,
            registration: {id: '17', arrivalDate: '2027-06-01', departureDate: '2027-06-03',
                dietary: [], allergyNotes: '', dietComment: ''},
            information: {participants: false, attachments: true, organizerFinance: true},
            participationActions: {organizer: false, editAcceptedDates: false, removeRegistration: false,
                saveOwnRegistration: false, cancelOwnRegistration: false}});
        delete view.capabilities;
        const childId = '22222222-2222-4222-8222-222222222222';
        const child: OverviewCardContract = {id: childId, type: 'packing', title: 'Child list',
            description: null, url: `/packing/${childId}`, headerUrl: null, headerVersion: null,
            eventContext: null, visibility: 'shown', overviewHidden: false, archived: false, inheritedArchived: false,
            capabilities: {archive: false, restore: false, duplicate: false, remove: false}, children: null,
            automation: {paused: false, canManage: false}};
        const participant: FinanceViewContract = {audience: 'participant', registrationId: '17', pools: [], invoices: [], shares: []};
        const organizer: FinanceViewContract = {audience: 'organizer', registrationId: null, pools: [], invoices: [], shares: []};
        const pair = {capability: 'connections.manage', responsibility: 'use'} as const;
        const target = {kind: 'audience', audience: 'fullAccount'} as const;
        const editToken = '"edit-event-connection-access"';
        const report: NormalizedPermissionChangeReviewContract = {status: 'informational', disclosure: 'complete',
            reviewToken: '"edit-event-connection-review"', prospectiveGroupIds: [], accessChanges: [], contributions: [], warnings: []};
        const detailPath = `/api/v1/events/${frontendEventId}`;
        const thingsPath = `${detailPath}/things-to-do`;
        const participantFinancePath = `${detailPath}/finance`;
        const organizerFinancePath = `${participantFinancePath}/organizer`;
        const accessPath = `/api/v1/access/event/${frontendEventId}`;
        const reads: string[] = [];
        const reviews: NormalizedPermissionAccessConfirmationContract['draft'][] = [];
        const writes: NormalizedPermissionAccessConfirmationContract[] = [];
        const mounted = await mountFrontendEvent(EventPage, async request => {
            const path = new URL(request.url).pathname;
            if (request.method === 'POST') {
                expect(path).toBe(accessPath);
                reviews.push(await request.json());
                return json(report);
            }
            if (request.method === 'PATCH') {
                expect(path).toBe(accessPath);
                writes.push(await request.json());
                return json({createdGroupIds: []});
            }
            expect(request.method).toBe('GET');
            reads.push(path);
            if (path === thingsPath) return json({items: [child], ...(!writes.length ? {mayUnlink: true} : {})});
            if (path === participantFinancePath) return json(participant);
            if (path === organizerFinancePath) return json(organizer);
            if (path === `${accessPath}/links`) return json({links: [], manageableCount: 0, insufficientAccessCount: 0});
            if (path === accessPath) {
                const access: NormalizedPermissionAccessEditorContract = {resource: {resourceType: 'event', resourceId: frontendEventId},
                    pairs: [{...pair, label: 'Manage Event connections', help: '', editable: true}], effective: [],
                    policies: [{baseline: {target, exists: true, cells: writes.length ? [] : [{...pair, value: 'allow'}],
                        editToken: writes.length ? '"edit-event-connection-saved"' : editToken}, name: null, memberCount: null}]};
                return json(access);
            }
            expect(path).toBe(detailPath);
            return json(view);
        }, {});
        cleanups.push(mounted.dispose);
        const things = mounted.wrapper.getComponent(EventThingsToDo);
        const childLink = `a[href="${child.url}"]`;
        const unlinkText = mounted.context.messages.value.t('event.organizer.unlinkChild');
        expect(things.get(childLink).text()).toContain(child.title);
        expect(things.findAll('button').some(button => button.text() === unlinkText)).toBe(false);
        expect(mounted.wrapper.findAll('[data-finance-section]')).toHaveLength(2);
        expect(reads.filter(path => path === participantFinancePath)).toHaveLength(1);
        expect(reads.filter(path => path === organizerFinancePath)).toHaveLength(1);

        await mounted.wrapper.get('button.entity-header-settings').trigger('click');
        await flushPromises();
        const surface = new DOMWrapper(document.body);
        const cell = surface.get<HTMLSelectElement>(`[data-permission-rule='["connections.manage","use"]'] select`);
        expect(cell.element.value).toBe('allow');
        await cell.setValue('inherit');
        await surface.get('[data-permission-review-request]').trigger('click');
        await flushPromises();
        const draft = {policies: [{target, editToken, changes: [{...pair, value: 'inherit'}]}], groups: []};
        expect(reviews).toEqual([draft]);
        expect(writes).toHaveLength(0);
        expect(reads.filter(path => path === thingsPath)).toHaveLength(1);

        // Only confirmation renews the live Things projection. Its card and both separately admitted Finance readers survive.
        reads.length = 0;
        await surface.get('[data-permission-review-confirm]').trigger('click');
        await vi.waitFor(() => expect(reads.filter(path => path === detailPath || path === thingsPath)).toEqual([detailPath, thingsPath]));
        expect(writes).toEqual([{draft, acknowledgement: {reviewToken: report.reviewToken, prospectiveGroupIds: []}}]);
        expect(things.findAll('button').some(button => button.text() === unlinkText)).toBe(false);
        expect(things.get(childLink).text()).toContain(child.title);
        expect(mounted.wrapper.findAll('[data-finance-section]')).toHaveLength(2);
        expect(reads).not.toContain(participantFinancePath);
        expect(reads).not.toContain(organizerFinancePath);
    });

    it('keeps ordinary Event facts readable without action or finance context and makes no private subsection requests', async () => {
        const view: EventViewContract = createFrontendEventView({registration: {
            id: '17', arrivalDate: '2027-06-01', departureDate: '2027-06-03', dietary: [], allergyNotes: '', dietComment: '',
        }});
        if (!view.capabilities) throw new Error('Expected the predecessor capability fixture');
        Object.assign(view.capabilities, {participants: true, items: true, manageAssignments: true});
        delete view.hasInvoicePools;
        const paths: string[] = [];
        const mounted = await mountFrontendEvent(EventPage, async request => {
            paths.push(new URL(request.url).pathname);
            return json(view);
        }, {});
        cleanups.push(mounted.dispose);

        // The organizer URL and predecessor page flags supply no current private subsection admission.
        mounted.router.addRoute({path: '/event/:eventId/admin', component: EventPage});
        await mounted.router.push(`/event/${frontendEventId}/admin`);
        await flushPromises();
        expect(mounted.wrapper.text()).toContain('Event fixture');
        expect(mounted.wrapper.find('#registrationForm').exists()).toBe(false);
        expect(mounted.wrapper.find('.reg-links').exists()).toBe(false);
        expect(mounted.wrapper.find('.alert-danger').exists()).toBe(false);
        expect(paths.every(path => !/\/(?:participants|things-to-do|finance|links|settings)(?:\/|$)/.test(path))).toBe(true);
    });

    it('keeps page Refresh pending after one dependent read fails while another selected read is held', async () => {
        const view: EventViewContract = createFrontendEventView({requireDietaryInfo: false,
            registration: {id: '17', arrivalDate: '2027-06-01', departureDate: '2027-06-03',
                dietary: [], allergyNotes: '', dietComment: ''},
            information: {participants: true, attachments: true},
            participationActions: {organizer: false, editAcceptedDates: false, removeRegistration: false,
                saveOwnRegistration: true, cancelOwnRegistration: true}});
        delete view.capabilities;
        let refreshing = false;
        let finishThings: (TestVoidCallback) | undefined;
        const roster = {participants: [], totals: [], dateTotals: [], allergies: [], comments: [],
            generatedAt: '2026-10-16T00:00:00Z'};
        const mounted = await mountFrontendEvent(EventPage, async request => {
            const path = new URL(request.url).pathname;
            if (path.endsWith('/things-to-do')) {
                if (!refreshing) return json({items: []});
                return new Promise<Response>(resolve => { finishThings = () => resolve(json({items: []})); });
            }
            if (!path.endsWith('/participants')) return json(view);
            if (!refreshing) return json(roster);
            return new Response(JSON.stringify({type: 'about:blank', title: 'Please wait', status: 429,
                code: 'RATE_LIMITED', messageKey: 'api:errors.RATE_LIMITED', params: {},
                detail: 'The roster is temporarily unavailable.', requestId: 'dependent-refresh-failure'}),
                {status: 429, headers: {'Content-Type': 'application/problem+json', 'Retry-After': '1',
                        'X-Surveyor-Context': createFrontendEventSession().context}});
        }, {});
        cleanups.push(mounted.dispose);
        await vi.waitFor(() => expect(mounted.context.queryClient.isFetching()).toBe(0));
        const refresh = mounted.wrapper.get<HTMLButtonElement>('button[aria-label="Refresh"]');
        const draft = mounted.wrapper.get<HTMLInputElement>('#departureDate');
        await draft.setValue('2027-06-02');
        const before = mounted.request.mock.calls.length;
        refreshing = true;
        await refresh.trigger('click');
        await vi.waitFor(() => expect(finishThings).toBeTypeOf('function'));
        try {

            // Real roster decoding has already published a query-owned error.
            // The separate Things GET still belongs to this same page gesture.
            const actor = mounted.context.session.value?.context;
            await vi.waitFor(() => expect(mounted.context.queryClient.getQueryState(
                eventKeys.participants(actor, frontendEventId))?.error).toBeInstanceOf(ApiFailure));
            expect(mounted.context.queryClient.getQueryState(eventKeys.detail(actor, frontendEventId))?.fetchStatus).toBe('idle');
            expect(mounted.context.queryClient.getQueryState(eventKeys.things(actor, frontendEventId))?.fetchStatus).toBe('fetching');
            expect(refresh.attributes('aria-busy')).toBe('true');
            expect(refresh.element.disabled).toBe(true);
            refresh.element.click();
            await flushPromises();
            expect(mounted.request.mock.calls.length).toBe(before + 3);
            expect(draft.element.value).toBe('2027-06-02');
        } finally {
            refreshing = false;
            finishThings!();
            await flushPromises();
        }
        expect(refresh.attributes('aria-busy')).toBe('false');
        expect(mounted.wrapper.get('#departureDate').element).toBe(draft.element);
        expect(draft.element.value).toBe('2027-06-02');
        expect(mounted.context.queryClient.getQueryState(eventKeys.participants(
            mounted.context.session.value?.context, frontendEventId))?.error).toBeInstanceOf(ApiFailure);
    });

    it.each((['unclaimed', 'deliberate focus', 'retired actor'] as const).filter(gesture => gesture !== 'deliberate focus'))(
        'keeps page Refresh pending through a held roster read and respects %s', async completion => {
            const view: EventViewContract = createFrontendEventView({requireDietaryInfo: false,
                registration: {id: '17', arrivalDate: '2027-06-01', departureDate: '2027-06-03',
                    dietary: [], allergyNotes: '', dietComment: ''},
                information: {participants: true, attachments: false},
                participationActions: {organizer: false, editAcceptedDates: false, removeRegistration: false,
                    saveOwnRegistration: true, cancelOwnRegistration: true}});
            delete view.capabilities;
            let holdRoster = false;
            let finishRoster: (TestVoidCallback) | undefined;
            const roster = {participants: [], totals: [], dateTotals: [], allergies: [], comments: [],
                generatedAt: '2026-10-16T00:00:00Z'};
            const mounted = await mountFrontendEvent(EventPage, async request => {
                if (!new URL(request.url).pathname.endsWith('/participants')) return json(view);
                if (!holdRoster) return json(roster);
                return new Promise<Response>(resolve => { finishRoster = () => resolve(json(roster)); });
            }, {});
            cleanups.push(mounted.dispose);
            await vi.waitFor(() => expect(mounted.context.queryClient.isFetching()).toBe(0));
            const refresh = mounted.wrapper.get<HTMLButtonElement>('button[aria-label="Refresh"]');
            const departure = mounted.wrapper.get<HTMLInputElement>('#departureDate');
            await departure.setValue('2027-06-02');
            const before = mounted.request.mock.calls.length;
            const focus = vi.spyOn(refresh.element, 'focus');
            refresh.element.focus();
            focus.mockClear();
            holdRoster = true;
            await refresh.trigger('click');
            await vi.waitFor(() => expect(finishRoster).toBeTypeOf('function'));
            try {

                // The primary Event GET is already complete. Only its selected
                // dependent roster read is held; it still belongs to this click.
                expect(mounted.context.queryClient.getQueryState(eventKeys.detail(
                    mounted.context.session.value?.context, frontendEventId))?.fetchStatus).toBe('idle');
                expect(refresh.element.disabled).toBe(true);
                expect(refresh.attributes('aria-busy')).toBe('true');
                expect(focus).not.toHaveBeenCalled();
                refresh.element.click();
                await flushPromises();
                expect(mounted.request.mock.calls.length).toBe(before + 2);
                expect(departure.element.value).toBe('2027-06-02');

                // happy-dom retains focus on disabling; model the browser's
                // BODY release explicitly before checking the shared owner.
                document.body.tabIndex = -1;
                document.body.focus();
                document.body.removeAttribute('tabindex');
                expect(document.activeElement).toBe(document.body);
                if (completion === 'retired actor') mounted.context.epoch.value++;
            } finally {
                holdRoster = false;
                finishRoster!();
                await flushPromises();
            }
            expect(mounted.wrapper.get('button[aria-label="Refresh"]').element).toBe(refresh.element);
            expect(refresh.attributes('aria-busy')).toBe('false');
            expect(departure.element.value).toBe(completion === 'retired actor' ? '' : '2027-06-02');
            if (completion === 'unclaimed') {
                expect(document.activeElement).toBe(refresh.element);
                expect(focus).toHaveBeenCalledExactlyOnceWith({preventScroll: true});
            } else {
                expect(focus).not.toHaveBeenCalled();
            }
        });

    it.each([
        {zone: 'UTC', english: '12:34:00 PM', german: '12:34:00'},
        {zone: 'Europe/Berlin', english: '2:34:00 PM', german: '14:34:00'},
        {zone: 'America/Los_Angeles', english: '5:34:00 AM', german: '05:34:00'},
        {zone: 'Asia/Tokyo', english: '9:34:00 PM', german: '21:34:00'},
    ])('retranslates civil summary dates and instant deadlines in $zone without changing values', async ({zone, english, german}) => {
        const nativeFormat = Date.prototype.toLocaleString;

        /**
         * Supply this simulated viewer's default zone at the native Date boundary.
         * Preserve the formatter, locale, options and any explicit Event zone.
         * A Vitest thread's environment changes do not control its native default zone.
         */
        const formatter = vi.spyOn(Date.prototype, 'toLocaleString').mockImplementation(
            function formatInViewerZone(this: Date, locales, options) {
                return nativeFormat.call(this, locales, {...options, timeZone: options?.timeZone ?? zone});
            });
        try {
            const view = createFrontendEventView({bindingDeadline: '2027-06-01T12:34:00Z', timezone: 'Europe/Berlin'});
            const mounted = await mountFrontendEvent(EventSummary, async () => json(view), {event: view});
            cleanups.push(mounted.dispose);
            expect(mounted.wrapper.get('dl dd').text()).toBe('Tuesday, June 1, 2027→Thursday, June 3, 2027');
            const [eventDeadline, viewerDeadline] = mounted.wrapper.findAll('dl dd').at(-1)!.findAll('p');
            expect(eventDeadline!.text()).toContain('2:34:00 PM');
            expect(viewerDeadline!.text()).toContain(english);

            mounted.context.locale.value = 'de';
            await flushPromises();
            expect(mounted.wrapper.get('dl dd').text()).toBe('Dienstag, 1. Juni 2027→Donnerstag, 3. Juni 2027');
            expect(eventDeadline!.text()).toContain('14:34:00');
            expect(viewerDeadline!.text()).toContain(german);
            expect(eventDeadline!.text()).not.toContain('June');
            expect(viewerDeadline!.text()).not.toContain('June');
            expect(view.bindingDeadline).toBe('2027-06-01T12:34:00Z');
            expect(view.timezone).toBe('Europe/Berlin');
            expect(mounted.request).not.toHaveBeenCalled();
        } finally {
            formatter.mockRestore();
        }
    });

    it.each(['registration', 'dates', 'links'] as const)('refreshes every admitted page section and retains the %s draft', async draftKind => {
        const admin = draftKind !== 'registration';
        const childId = '22222222-2222-4222-8222-222222222222';
        const view: EventViewContract = createFrontendEventView({registration: {id: '17', arrivalDate: '2027-06-01',
            departureDate: '2027-06-03', dietary: [], allergyNotes: '', dietComment: ''},
            information: {participants: true, attachments: true},
            participationActions: {organizer: admin, editAcceptedDates: admin, removeRegistration: admin,
                saveOwnRegistration: true, cancelOwnRegistration: true}});
        delete view.capabilities;
        const person: EventParticipantContract = {id: '17', profileId: childId, name: 'Guest',
            email: null, arrivalDate: '2027-06-01', departureDate: '2027-06-03', dietary: []};
        const link: PreparedEventRegistrationLinksContract['items'][number] = {id: childId, token: 'retained-token',
            createdAt: '2026-10-16T00:00:00Z', expiresAt: null, remainingUses: 1, status: 'active'};
        const child: OverviewCardContract = {id: childId, type: 'packing', title: 'Child list',
            description: null, url: `/packing/${childId}`, headerUrl: null, headerVersion: null,
            eventContext: null, visibility: 'shown', overviewHidden: false, archived: false, inheritedArchived: false,
            capabilities: {archive: false, restore: false, duplicate: false, remove: false}, children: null,
            automation: {paused: false, canManage: false}};
        const reads: string[] = [];
        const detailPath = `/api/v1/events/${frontendEventId}`;
        const datesPath = `${detailPath}/registrations/${person.id}/dates`;
        let holdDetail = false;
        let finishDetail: (TestVoidCallback) | undefined;
        const mounted = await mountFrontendEvent(EventPage, async request => {
            const url = new URL(request.url);
            reads.push(url.pathname + url.search);
            if (url.pathname.endsWith('/things-to-do')) return json({items: [child]});
            if (url.pathname.endsWith('/links')) return json({projection: 'management', items: [link]});
            if (url.pathname.endsWith('/participants')) return json({participants: [person], totals: [], dateTotals: [],
                allergies: [], comments: [], generatedAt: '2026-10-16T00:00:00Z'});
            if (url.pathname === datesPath) {
                const editToken = '"edit-ZGF0ZXM"';
                const response = json({registrationId: Number(person.id), editToken,
                    values: {arrivalDate: person.arrivalDate, departureDate: person.departureDate}});
                response.headers.set('ETag', editToken);
                return response;
            }

            // Hold the real detail delivery so a user can open a subsection
            // editor after starting Refresh, before its dependent reads settle.
            if (holdDetail) return new Promise<Response>(resolve => {finishDetail = () => resolve(json(view));});
            return json(view);
        }, {});
        cleanups.push(mounted.dispose);
        if (admin) {
            mounted.router.addRoute({path: '/event/:eventId/admin', component: EventPage});
            await mounted.router.push(`/event/${frontendEventId}/admin`);
            await flushPromises();
        }
        const roster = mounted.wrapper.get('.event-participants');
        await roster.get('.accordion-button').trigger('click');
        const rosterFilter = roster.get<HTMLInputElement>('.js-filter');
        await rosterFilter.setValue('Guest');
        const things = mounted.wrapper.getComponent(EventThingsToDo);
        if (admin) await things.get('.accordion-button').trigger('click');
        const thingsFilter = things.get<HTMLInputElement>('input[type="search"]');
        await thingsFilter.setValue('Child');
        if (admin) await mounted.wrapper.get('.reg-links .accordion-button').trigger('click');
        await flushPromises();
        const before = reads.length;
        view.title = 'Fresh Event title';
        person.name = 'Fresh Guest';
        child.title = 'Fresh Child list';
        link.status = 'revoked';
        holdDetail = true;
        await mounted.wrapper.get('button[aria-label="Refresh"]').trigger('click');
        await flushPromises();
        expect(finishDetail).toBeTypeOf('function');

        // These are genuine independent inputs, introduced while the page read
        // is in flight. Dependent section GETs must never clear or submit them.
        const drafts: Array<FrontendEventPageDraftsControlValue> = [];
        if (draftKind === 'registration') {
            drafts.push({control: mounted.wrapper.get('[name="departureDate"]'), value: '2027-06-02'});
        } else if (draftKind === 'dates') {
            await roster.findAll('button').find(control => control.text().trim() === 'Edit dates')!.trigger('click');
            await flushPromises();
            drafts.push({control: new DOMWrapper(document.querySelector<HTMLInputElement>('[role="dialog"] [name="arrivalDate"]')!),
                value: '2027-06-02'});
        } else {
            await mounted.wrapper.get('.reg-links').findAll('button').find(control => control.text().trim() === 'Create link')!.trigger('click');
            await flushPromises();
            drafts.push({control: new DOMWrapper(document.querySelector<HTMLInputElement>('[role="dialog"] input[type="number"]')!), value: '7'},
                {control: new DOMWrapper(document.querySelector<HTMLInputElement>('[role="dialog"] input[type="datetime-local"]')!), value: '2027-12-01T12:30'});
        }
        for (const draft of drafts) await draft.control.setValue(draft.value);
        holdDetail = false;
        finishDetail!();
        await flushPromises();

        const intentQuery = '?view=' + (admin ? 'admin' : 'detail');
        const expected = [detailPath + intentQuery, `${detailPath}/participants`,
            `${detailPath}/things-to-do` + intentQuery, ...(admin ? [`${detailPath}/links`] : []), ...(draftKind === 'dates' ? [datesPath] : [])];
        expect(reads.slice(before)).toHaveLength(expected.length);
        expect(reads.slice(before)).toEqual(expect.arrayContaining(expected));
        expect(mounted.wrapper.get('.card-header').text()).toContain(view.title);
        expect(roster.text()).toContain(person.name);
        expect(things.text()).toContain(child.title);
        expect(rosterFilter.element.value).toBe('Guest');
        expect(thingsFilter.element.value).toBe('Child');
        for (const draft of drafts) {
            expect(draft.control.element.isConnected).toBe(true);
            expect(document.getElementById(draft.control.element.id)).toBe(draft.control.element);
            expect(draft.control.element.value).toBe(draft.value);
        }
        if (admin) {
            expect(mounted.wrapper.get('.reg-links').text()).toContain('Revoked');
            expect(mounted.wrapper.get('.reg-links code').text()).toBe(link.token);
        }
        expect(mounted.request.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
    });

    it.each([403, 404])('retires only affected Event projections after detail denial %s and keeps explicit recovery attached', async status => {
        const view = createFrontendEventView({requireDietaryInfo: false});
        let denied = false;
        const mounted = await mountFrontendEvent(EventPage, async request => new URL(request.url).pathname.endsWith('/things-to-do')
            ? json({items: []}) : denied
                ? new Response(JSON.stringify({type: 'about:blank', title: 'Unavailable', status,
                    detail: 'Event projection unavailable', requestId: 'event-detail-denial',
                    code: status === 404 ? 'NOT_FOUND' : 'FORBIDDEN',
                    messageKey: status === 404 ? 'api:errors.NOT_FOUND' : 'api:errors.FORBIDDEN', params: {}}),
                    {status, headers: {'Content-Type': 'application/problem+json', 'X-Surveyor-Context': createFrontendEventSession().context}})
                : json({...view, information: {participants: false,
                    attachments: new URL(request.url).searchParams.get('view') === 'admin'}}), {});
        cleanups.push(mounted.dispose);
        mounted.router.addRoute({path: '/event/:eventId/admin', component: EventPage});
        await mounted.router.push(`/event/${frontendEventId}/admin`);
        await flushPromises();
        const actor = mounted.context.session.value?.context;
        const detail = eventKeys.detail(actor, frontendEventId, true);
        const siblings = [eventKeys.things(actor, frontendEventId, true), eventKeys.things(actor, frontendEventId),
        eventKeys.participants(actor, frontendEventId), eventKeys.links(actor, frontendEventId), eventKeys.editors(actor, frontendEventId)];
        for (const key of siblings) mounted.context.queryClient.setQueryData(key, {private: key});
        const errors = vi.fn();
        mounted.wrapper.vm.$.appContext.config.errorHandler = errors;
        denied = true;
        await mounted.context.queryClient.refetchQueries({queryKey: detail, exact: true});
        await flushPromises();

        for (const [index, key] of siblings.entries()) {
            if (status === 404 || index === 0) expect(mounted.context.queryClient.getQueryData(key)).toBeUndefined();
            else expect(mounted.context.queryClient.getQueryData(key)).toEqual({private: key});
        }
        expect(mounted.context.queryClient.getQueryState(detail)?.error).toBeInstanceOf(ApiFailure);
        expect(mounted.context.queryClient.getQueryData(detail)).toBeUndefined();
        const readsBeforeRetry = mounted.request.mock.calls.length;
        await mounted.wrapper.findAll('button').find(control => control.text().trim() === 'Refresh')!.trigger('click');
        await flushPromises();
        expect(mounted.request.mock.calls.length).toBe(readsBeforeRetry + 1);
        expect(errors).not.toHaveBeenCalled();
        expect(mounted.context.queryClient.getQueryState(detail)?.error).toBeInstanceOf(ApiFailure);
    });

    it.each([null, 'First line\nBring <strong>your own</strong> lunch.'])('retains the native description column for %j', async description => {
        const view = createFrontendEventView({description});
        const mounted = await mountFrontendEvent(EventSummary, async () => json(view), {event: view});
        cleanups.push(mounted.dispose);
        const label = mounted.context.messages.value.t('event.descriptionLabel');
        const descriptionLabels = mounted.wrapper.findAll('.form-label').filter(item => item.text() === label);

        // Native omits both label and paragraph for null/empty descriptions.
        // Nonempty Event text keeps its own column, ordinary p margins and no
        // list-specific ID, while sharing the escaped newline implementation.
        expect(descriptionLabels).toHaveLength(description ? 1 : 0);
        expect(mounted.wrapper.find('#planDesc').exists()).toBe(false);
        if (description) {
            const paragraph = mounted.wrapper.get('p');
            expect(paragraph.element.previousElementSibling).toBe(descriptionLabels[0]!.element);
            expect(paragraph.element.parentElement?.classList.contains('col-md-6')).toBe(true);
            expect(paragraph.attributes('id')).toBeUndefined();
            expect(paragraph.classes()).not.toContain('mb-0');
            expect(paragraph.classes()).not.toContain('mt-2');
            expect(paragraph.element.textContent).toBe(description.replace('\n', ''));
            expect(paragraph.findAll('br')).toHaveLength(1);
            expect(paragraph.find('strong').exists()).toBe(false);
        }
    });

    it('confirms attendance without refreshing unrelated active page-only sections', async () => {
        const mounted = await registrationVisit();
        const actor = mounted.context.session.value?.context;
        const unrelatedRead = vi.fn(async () => { throw new Error('Page-only section must not affect command success'); });
        const observers = [eventKeys.links(actor, frontendEventId), eventKeys.things(actor, frontendEventId)]
            .map(queryKey => new QueryObserver(mounted.context.queryClient, {queryKey, queryFn: unrelatedRead,
                initialData: {admitted: true}, staleTime: Infinity}));
        const unsubscribes = observers.map(observer => observer.subscribe(() => {}));
        const inactiveRead = vi.fn(async () => ({fixture: true}));
        const inactiveKey = overviewKeys.region(actor, 'en', {collection: 'owned', region: 'active'});
        await mounted.context.queryClient.fetchQuery({queryKey: inactiveKey, queryFn: inactiveRead});
        expect(mounted.context.queryClient.getQueryCache().find({queryKey: inactiveKey, exact: true})?.getObserversCount()).toBe(0);
        try {

            // These families are genuinely active, so accidentally selecting the
            // explicit-page mode would dispatch them and fail the causal read.
            await submitRegistration(mounted);
            expect(mounted.reviews).toEqual([{kind: 'save', input: {
                arrivalDate: '2027-06-01', departureDate: '2027-06-03', dietary: []}}]);
            expect(mounted.writes).toHaveLength(0);
            const confirm = new DOMWrapper(document.body).get('[data-event-registration-confirm]');
            await confirm.trigger('click');
            await flushPromises();
            expect(mounted.writes).toEqual([{command: mounted.reviews[0],
                acknowledgement: {reviewToken: mounted.report.reviewToken, prospectiveGroupIds: []}}]);
            const current = mounted.context.queryClient.getQueryData(eventKeys.detail(actor,
                frontendEventId)) as ReturnType<typeof createFrontendEventView>;
            expect(current.registration?.id).toBe('17');
            expect(unrelatedRead).not.toHaveBeenCalled();
            expect(inactiveRead).toHaveBeenCalledOnce();
            expect(mounted.wrapper.text()).not.toContain(mounted.context.messages.value.t('state.savedRefreshFailed'));
            expect(mounted.wrapper.text()).toContain(mounted.context.messages.value.t('event.registration.saved'));
        } finally { for (const unsubscribe of unsubscribes) unsubscribe(); }
    });

    it('recovers a terminal missing header on an equal successful background detail read and retains its healthy URL', async () => {
        vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:event-recovered');
        const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
        const view = createFrontendEventView({headerUrl: `/api/v1/events/${frontendEventId}/header`, headerVersion: 'same-version'});
        let headerReads = 0;
        const mounted = await mountFrontendEvent(EventPage, async request => {
            if (new URL(request.url).pathname.endsWith('/header')) {
                headerReads++;
                if (headerReads === 1) return new Response(JSON.stringify({type: 'about:blank', title: 'Not Found', status: 404,
                    detail: 'Image unavailable', requestId: 'event-image-recovery', code: 'NOT_FOUND', messageKey: 'api:errors.NOT_FOUND', params: {}}),
                    {status: 404, headers: {'Content-Type': 'application/problem+json', 'X-Surveyor-Context': createFrontendEventSession().context}});
                return new Response(new Blob(['image']), {headers: {'Content-Type': 'image/png', 'X-Surveyor-Context': createFrontendEventSession().context}});
            }
            return json(view);
        }, {});
        cleanups.push(mounted.dispose);
        expect(headerReads).toBe(1);
        const key = eventKeys.detail(mounted.context.session.value?.context, frontendEventId);

        // Structural sharing keeps this Event/version equal. The actual success
        // receipt still reaches the image owner, unlike a manual data alias.
        await mounted.context.queryClient.refetchQueries({queryKey: key, exact: true});
        await flushPromises();
        expect(headerReads).toBe(2);
        expect(mounted.wrapper.get('.card-header img').attributes('src')).toBe('blob:event-recovered');
        await mounted.context.queryClient.refetchQueries({queryKey: key, exact: true});
        await flushPromises();
        expect(headerReads).toBe(2);
        expect(revoke).not.toHaveBeenCalled();
    });
});
