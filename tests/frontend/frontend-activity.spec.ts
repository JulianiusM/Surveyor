// @vitest-environment happy-dom

/** Exercise Activity schedule, participants, settings and creation through real shared UI/query owners.
 * Controlled projections, warning previews and command outcomes expose omitted private/action context,
 * draft retention, civil dates and delivery recovery; no fixture runs a worker or proves persisted assignments. */

import type {
    ActivityAssignmentInputContract,
    NormalizedActivityCreateInputContract,
    ActivityParticipantContract,
    ActivityRecommendationsContract,
    ActivitySettingsContract,
    ActivitySlotPatchContract,
    ActivitySlotViewContract,
    ActivityViewContract,
    SessionViewContract,
} from '../../src/types/shared/ApiSchemas';
import type {TestValueFactory, TestValueCallback, TestValueConsumer} from '../../src/types/tests/TestTypes';
import type {TestFrontendActivityDetailStatus, TestActivityActionView} from '../../src/types/tests/TestFrontendTypes';
import type {ActivitySlotViewWithActions} from '../../src/types/server/ActivityTypes';
import type {TestSessionProof} from '../../src/types/tests/TestIdentityTypes';

import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';
import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {permissionCreationFixture, prepareFrontendInputContracts} from '../support/frontendContracts';
import {DOMWrapper, mount} from '@vue/test-utils';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import {defineComponent, type Component} from 'vue';
import {createMemoryHistory, createRouter} from 'vue-router';
import {VueQueryPlugin} from '@tanstack/vue-query';
import I18NextVue from 'i18next-vue';
import {createFrontendContext, observeInitialDocument, frontendContextKey} from '../../src/frontend/app/context';
import {activityKeys} from '../../src/frontend/app/queries/queryKeys';
import App from '../../src/frontend/app/App.vue';
import ActivityPage from '../../src/frontend/features/activity/ActivityPage.vue';
import ActivityCreatePage from '../../src/frontend/features/activity/ActivityCreatePage.vue';

beforeAll(() => prepareFrontendInputContracts([
    'getActivityPlan',
    'previewActivityAssignment',
    'setActivityAssignment',
    'deleteActivityPlan',
    'getActivitySettings',
    'enterActivityRecommendations',
    'getActivityRecommendations',
]));

const planId = '11111111-1111-4111-8111-111111111111';
const slotId = '22222222-2222-4222-8222-222222222222';
const otherId = '33333333-3333-4333-8333-333333333333';
const session: SessionViewContract & TestSessionProof = {
    kind: 'account', context: 'activity-ui-context-1234567890', csrfToken: 'activity-ui-csrf-1234567890', locale: 'en',
    deployment: {buildId: 'fixture', apiCompatibility}, activeProfile: {id: otherId, name: 'Participant'},
    profiles: [{id: otherId, name: 'Participant'}], loginUrl: '/users/login', logoutUrl: '/users/logout',
    shell: {version: 'test', imprintUrl: '/imprint', privacyPolicyUrl: '/privacy', localLoginEnabled: true, oidcEnabled: false, oidcName: 'SSO'},
};
const definitions = permissionCreationFixture('activity');
const slot: ActivitySlotViewWithActions = {
    id: slotId, day: '2030-06-01', position: 0, title: 'Breakfast help', description: 'Kitchen duties',
    startTime: '09:00:00', endTime: '10:00:00', maxAssignees: 2, assignedCount: 0, selfAssigned: false, selfRoles: [],
    roles: [], assignees: [], editToken: '"slot-fixture"',
    capabilities: {editTitle: true, editDescription: true, editMeta: true, editCapacity: true, editRoles: true, manageAssignments: true, remove: true, inlineMetadataAdmission: true},
};
const view: TestActivityActionView = {
    entityType: 'activity', id: planId, title: 'Camp duties', description: 'Shared camp duties', startDate: '2030-06-01', endDate: '2030-06-02',
    headerUrl: null, headerVersion: null, currentEventId: null, currentEventUrl: null, archived: false, inheritedArchived: false,
    assignmentMode: 'FREE', canSelfAssign: true, allowOverfillAfterFull: false, bindingDeadline: null, requirementProgress: null,
    weeks: [{start: '2030-05-27', days: ['2030-06-01', '2030-06-02']}],
    slots: [slot, {...slot, id: otherId, title: 'Lunch help', day: '2030-06-02', selfAssigned: true, assignedCount: 1}],
    allRoles: [{id: '1', title: 'Kitchen lead', description: null}], textFields: [], participants: [],
    counters: {participants: 1, open: 2, empty: 1}, orderToken: '"order-fixture"',
    capabilities: {editTitle: true, editDescription: true, editDates: true, addSlot: true, reorderSlots: true,
        manageSettings: false, manageRequirements: true, manageText: true, manageRecommendations: false,
        exportSchedule: true, duplicate: true, remove: true, roleCreationAdmission: true, rulesWorkspace: false},
};
const cleanups: Array<TestValueFactory<Promise<void>>> = [];

afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) await cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.useRealTimers();
    document.body.innerHTML = '';
});

/** Encode controlled JSON/status and comparison evidence for the selected actor, including a null public scope. */
function json(value: unknown, status = 200, responseContext: SessionViewContract['context'] = session.context): Response {
    return new Response(JSON.stringify(value), {status, headers: {'Content-Type': 'application/json',
            ...(responseContext === null ? {} : {'X-Surveyor-Context': responseContext}), ETag: '"fixture"'}});
}

/** Mount the selected Activity owner with a real local router/query/initial-document lifetime.
 * The handler supplies all HTTP outcomes; optional stubs isolate named child boundaries and an optional
 * shell retains shared delivery receipts. Detail readiness can deliberately await a failed read.
 * Registered teardown unmounts, stops document observation and cancels/clears fixture-owned queries. */
async function mounted(component: Component, handler: TestValueCallback<Request, Promise<Response>>,
    path = `/activity/${planId}`, stubs: Record<string, boolean> = {}, detailStatus: TestFrontendActivityDetailStatus = 'success', shell?: Component) {
    const request = vi.fn((input: RequestInfo | URL) => handler(input as Request));
    const context = createFrontendContext({session}, true, request);
    context.hydrated.value = true;
    const router = createRouter({history: createMemoryHistory(), routes: [
            {path: '/activity/create', component}, {path: '/activity/:planId/duplicate', component},
            {path: '/activity/:planId', component: component === ActivityPage ? component : defineComponent({template: '<p>Created plan</p>'})},
            {path: '/', component: defineComponent({template: '<p>Overview</p>'})},
            ...(shell ? [{path: '/:pathMatch(.*)*', component: defineComponent({template: '<p>Unselected shell destination</p>'})}] : []),
        ]});
    await router.push(path);
    const stopInitial = observeInitialDocument(context, router);
    const root = mount(shell ?? defineComponent({template: '<RouterView />'}), {attachTo: document.body, global: {
            plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}], [I18NextVue, {i18next: context.i18next}]],
            provide: {[frontendContextKey as symbol]: context},
            stubs,
        }});
    await flushPromises();
    cleanups.push(async () => {root.unmount(); stopInitial(); await context.queryClient.cancelQueries(); context.queryClient.clear();});
    if (component === ActivityPage) {
        await vi.waitFor(() => expect(context.queryClient.getQueryState(activityKeys.detail(session.context, planId))).toMatchObject({status: detailStatus}));
        await flushPromises();
    }
    return {root, wrapper: root.findComponent(component), request, context, router};
}

describe('Activity production frontend consumers', () => {
    it('accepts omitted information without text controls, roster totals or fabricated attendance', async () => {
        const limited: ActivityViewContract = {...view, counters: {open: 2, empty: 1},
            participants: [{participantKey: otherId, name: 'Visible committed participant', count: 1,
                assignedShifts: 1, roles: [], roleIds: [], requiredShifts: 0, remainingShifts: 0,
                source: 'none', assignmentMode: 'FREE'}],
            slots: [{...slot, assignedCount: 3, hiddenParticipantCount: 2}]};
        delete limited.description;
        delete limited.textFields;
        delete limited.currentEventId;
        delete limited.currentEventUrl;
        delete limited.requirementProgress;
        const {wrapper, request, context} = await mounted(ActivityPage, async () => json(limited));
        expect(wrapper.find('.text-field-content').exists()).toBe(false);
        expect(wrapper.find('#addTextFieldBtn').exists()).toBe(false);
        expect(wrapper.find('[data-participant-total]').exists()).toBe(false);
        expect(wrapper.text()).not.toContain('Shared camp duties');
        expect(wrapper.get('[data-hidden-participants]').text()).toBe("+2 participants you don't have the permission to view");
        expect(wrapper.get('[data-count]').text()).toBe('3');
        await wrapper.get('#activity-participants-tab').trigger('click');
        expect(wrapper.get('[data-participant-row]').text()).toContain('Visible committed participant');
        expect(wrapper.find('[data-participant-summary-stats]').exists()).toBe(false);
        expect(wrapper.find('[data-participant-attendance]').exists()).toBe(false);
        expect(wrapper.get('[data-participant-status]').text()).not.toContain('Full plan');
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);

        // Ordinary source content remains usable when no action or role-selector context was produced.
        delete limited.capabilities;
        delete limited.orderToken;
        delete limited.canSelfAssign;
        delete limited.allRoles;
        delete limited.slots[0].capabilities;
        delete limited.slots[0].editToken;
        await context.queryClient.refetchQueries({queryKey: activityKeys.detail(session.context, planId), exact: true});
        await flushPromises();
        expect(wrapper.text()).toContain('Breakfast help');
        expect(wrapper.find('[data-slot-edit], [data-action="assign"], [data-action="unassign"]').exists()).toBe(false);
        expect(wrapper.find('#activity-rules-tab').exists()).toBe(false);
        expect(wrapper.find('.alert-danger').exists()).toBe(false);
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
    });

    it('distinguishes Activity assignment unavailability from an actor prerequisite and full capacity', async () => {
        const slotSelector = `[data-slotid="${slotId}"]`;
        const noticeSelector = '#tab-schedule .alert-info';
        const joinSelector = `${slotSelector} [data-action="assign"]`;
        let actor = session;
        let current: ActivityViewContract = {...view, canSelfAssign: false, slots: [slot]};
        const {wrapper, request, context} = await mounted(ActivityPage, async input => {
            const path = new URL(input.url).pathname;
            return json(path === '/api/v1/session' ? actor : current, 200, actor.context);
        });

        // An admitted standalone schedule can withhold personal assignment without knowing a single reason.
        expect(wrapper.get(noticeSelector).text()).toBe('You can’t take a slot right now. Check your active profile or ask the organizer about access and the deadline.');
        expect(wrapper.get(slotSelector).text()).toContain('Participation unavailable');
        expect(wrapper.find(joinSelector).exists()).toBe(false);

        current = {...current, canSelfAssign: true, slots: [{...slot, assignedCount: slot.maxAssignees!}]};
        await context.queryClient.refetchQueries({queryKey: activityKeys.detail(actor.context, planId), exact: true});
        await flushPromises();
        expect(wrapper.find(noticeSelector).exists()).toBe(false);
        expect(wrapper.get(slotSelector).findAll('.badge').map(badge => badge.text())).toContain('Full');
        expect(wrapper.find(joinSelector).exists()).toBe(false);

        // A public plan can remain readable after changing to an account without a controlled Profile.
        actor = {...session, context: 'activity-profileless-context-1234567890', csrfToken: 'activity-profileless-csrf-1234567890',
            activeProfile: null, profiles: []};
        current = {...current, canSelfAssign: false, slots: [slot], blockedActions: {selfAssign: 'profile'}};
        await context.acceptIdentity({session: actor, personalLink: null});
        await vi.waitFor(() => expect(context.queryClient.getQueryState(activityKeys.detail(actor.context, planId)))
            .toMatchObject({status: 'success'}));
        await flushPromises();
        const reason = 'This action requires an active profile.';
        expect(wrapper.get(noticeSelector).text()).toBe(reason);
        const join = wrapper.get(joinSelector);
        expect(join.attributes('title')).toBe(reason);
        expect(join.attributes('aria-disabled')).toBe('true');
        await join.trigger('click');
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
    });

    it('keeps Activity commitments visible while hiding unavailable ordinary Leave controls', async () => {
        const role = {id: '1', name: 'Kitchen lead', maxQty: 1, assignedQty: 1, assignmentId: '17',
            assigneeName: 'Participant', self: true};
        const committed: ActivitySlotViewContract = {...slot, assignedCount: 1, selfAssigned: true,
            selfRoles: [role.name], roles: [role], assignees: [{assignmentId: '17', name: 'Participant', roles: [role.name]}],
            capabilities: {...slot.capabilities, editTitle: false, editCapacity: false, inlineMetadataAdmission: false}};
        const slotSelector = `[data-slotid="${slotId}"]`;
        const slotPath = `/api/v1/activity-plans/${planId}/slots/${slotId}`;
        const leaveRole = `${slotSelector} [data-action="leave-role"]`;
        const leaveSlot = `${slotSelector} [data-action="unassign"]`;
        let current: ActivityViewContract = {...view, canSelfAssign: false, slots: [committed]};
        const writes: ActivityAssignmentInputContract[] = [];
        let previews = 0;
        const {wrapper, context} = await mounted(ActivityPage, async request => {
            const path = new URL(request.url).pathname;
            if (path === `${slotPath}/warnings`) {
                expect(request.method).toBe('POST');
                expect(await request.json()).toEqual({});
                previews += 1;
                return json({warnings: [{type: 'overlap', confirmable: true}], overlapConfirmation: 'al1-review'});
            }
            if (request.method === 'GET') return json(current);
            expect(request.method).toBe('PUT');
            expect(path).toBe(`${slotPath}/self-assignment`);
            const input: ActivityAssignmentInputContract = await request.json();
            writes.push(input);

            // Leaving a named role keeps the saved slot membership. Leaving the slot removes that membership.
            const remaining = input.role ? [{...committed.assignees[0]!, roles: []}] : [];
            current = {...current, slots: [{...committed, selfAssigned: !!input.role, assignedCount: remaining.length,
                assignees: remaining, selfRoles: [], roles: [{...role, assignedQty: 0, assignmentId: null, assigneeName: null, self: false}]}]};
            return json({changed: true});
        });
        expect(wrapper.get(slotSelector).attributes('data-my')).toBe('1');
        expect(wrapper.get(`${slotSelector} [data-role-name="${role.name}"]`).text()).toContain(`${role.name}: Participant`);
        expect(wrapper.find(`${leaveRole}, ${leaveSlot}, ${slotSelector} [data-action="assign"], ${slotSelector} [data-action="take-role"]`).exists()).toBe(false);
        const readOnlySlot = wrapper.get(slotSelector);
        expect(readOnlySlot.get('[data-max]').text()).toBe('2');
        expect(readOnlySlot.find('[data-edit="Title"], [data-max][data-edit]').exists()).toBe(false);
        expect(readOnlySlot.get('[data-edit="Description"]').text()).toBe(slot.description);
        expect(writes).toHaveLength(0);

        current = {...current, canSelfAssign: true};
        await context.queryClient.refetchQueries({queryKey: activityKeys.detail(session.context, planId), exact: true});
        await flushPromises();
        await wrapper.get(leaveRole).trigger('click');
        await vi.waitFor(() => expect(wrapper.find(leaveRole).exists()).toBe(false));
        expect(wrapper.get(slotSelector).attributes('data-my')).toBe('1');
        await wrapper.get(leaveSlot).trigger('click');
        await vi.waitFor(() => expect(wrapper.find(leaveSlot).exists()).toBe(false));
        expect(wrapper.get(slotSelector).attributes('data-my')).toBeUndefined();
        expect(writes).toEqual([{assigned: false, role: role.name}, {assigned: false}]);

        // The open warning review survives a fresh denial without retaining its stale action control.
        await wrapper.get(`${slotSelector} [data-action="assign"]`).trigger('click');
        await vi.waitFor(() => expect(document.querySelector('#assignmentWarningConfirm')).not.toBeNull());
        expect(previews).toBe(1);
        const warnings = document.querySelector('#assignmentWarningList');
        expect(warnings?.querySelectorAll('li')).toHaveLength(1);
        current = {...current, canSelfAssign: false};
        await context.queryClient.refetchQueries({queryKey: activityKeys.detail(session.context, planId), exact: true});
        await flushPromises();
        expect(document.querySelector('#assignmentWarningList')).toBe(warnings);
        expect(document.querySelector('#assignmentWarningConfirm')).toBeNull();
        expect(document.querySelector('#assignmentWarningCancel')).not.toBeNull();
        expect(writes).toHaveLength(2);

        current = {...current, canSelfAssign: true};
        await context.queryClient.refetchQueries({queryKey: activityKeys.detail(session.context, planId), exact: true});
        await flushPromises();
        expect(document.querySelector('#assignmentWarningList')).toBe(warnings);
        expect(document.querySelector<HTMLButtonElement>('#assignmentWarningConfirm')?.disabled).toBe(false);
        expect(previews).toBe(1);
        expect(writes).toHaveLength(2);
    });

    it('reads selected oversized windows, fences inline drafts and retains independent shared text', async () => {
        const {wrapper, request} = await mounted(ActivityPage, async input => {
            const next = new URL(input.url).searchParams.get('windowStart') === '2030-07-13';
            const startDate = next ? '2030-07-13' : '2030-06-01';
            return json({...view, endDate: '2032-06-01',
                window: {startDate, endDate: next ? '2030-08-23' : '2030-07-12', previous: next ? '2030-06-01' : null,
                    next: next ? '2030-08-24' : '2030-07-13', oversized: true, maxDurationDays: 366},
                weeks: [{start: startDate, days: [startDate]}],
                slots: [{...slot, id: next ? otherId : slotId, day: startDate, title: next ? 'Later duty' : 'First duty'}],
                textFields: [{id: planId, title: 'Shared note', text: 'Saved note', editToken: '"text-fixture"',
                    capabilities: {edit: true, editText: true, editTitle: true, delete: true}}]});
        });
        const inline = wrapper.get(`[data-slotid="${slotId}"] small[tabindex="0"]`);
        await inline.trigger('dblclick');
        const inlineDraft = inline.get<HTMLInputElement>('input');
        await inlineDraft.setValue('Keep this row until canceled');
        const next = wrapper.findAll('button').find(button => button.text() === 'Next window')!;
        expect((next.element as HTMLButtonElement).disabled).toBe(true);
        await inlineDraft.trigger('keydown', {key: 'Escape'});
        await flushPromises();
        await wrapper.get('.text-field-content').trigger('dblclick');
        const sharedDraft = wrapper.get<HTMLTextAreaElement>('.text-field-content textarea');
        await sharedDraft.setValue('Keep this independent note');
        await next.trigger('click');
        await flushPromises();
        expect(wrapper.text()).toContain('Later duty');
        expect(wrapper.get<HTMLInputElement>('#activity-window-start').element.value).toBe('2030-07-13');
        expect(wrapper.get('.text-field-content textarea').element).toBe(sharedDraft.element);
        expect(sharedDraft.element.value).toBe('Keep this independent note');
        expect(request.mock.calls.some(([input]) => new URL((input as Request).url).searchParams.get('windowStart') === '2030-07-13')).toBe(true);
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
    });

    it('uses the admitted configurable maximum before enumerating creation drafts', async () => {
        const {wrapper} = await mounted(ActivityCreatePage, async request => new URL(request.url).pathname.endsWith('/events')
            ? json({items: [], nextCursor: null, previousCursor: null})
            : json({entry: {kind: 'render'}, context: {...definitions, maxDurationDays: 3}, selectedEvent: null}), '/activity/create');
        await wrapper.get('#startDate').setValue('2030-06-01');
        await wrapper.get('#endDate').setValue('2030-06-04');
        await flushPromises();
        expect(wrapper.get<HTMLInputElement>('#endDate').element.validationMessage).toContain('3');
        expect(wrapper.findAll('.add-slot')).toHaveLength(1);
        await wrapper.get('#startDate').setValue('1000-01-01');
        await wrapper.get('#endDate').setValue('9999-12-31');
        await flushPromises();
        expect(wrapper.findAll('.add-slot')).toHaveLength(1);
        await wrapper.get('#startDate').setValue('2030-06-01');
        await wrapper.get('#endDate').setValue('2030-06-03');
        await flushPromises();
        expect(wrapper.get<HTMLInputElement>('#endDate').element.validationMessage).toBe('');
        expect(wrapper.findAll('.add-slot')).toHaveLength(3);
    });

    it('refreshes a deleted slot after confirmation focus starts a session check', async () => {
        let current = {...view, slots: [slot]};
        let finishSession!: TestValueConsumer<Response>;
        const {wrapper, context, request} = await mounted(ActivityPage, async input => {
            if (new URL(input.url).pathname === '/api/v1/session')
                return new Promise<Response>(resolve => { finishSession = resolve; });
            if (input.method === 'DELETE') {
                current = {...current, slots: []};
                return json({changed: true});
            }
            return json(current);
        });
        const stop = context.start();
        cleanups.push(async () => { stop(); });
        vi.stubGlobal('confirm', () => {

            // Native dialog dismissal can deliver focus before DELETE settles.
            // Hold that session read through the confirmed response, as in the HAR.
            window.dispatchEvent(new Event('focus'));
            return true;
        });
        const remove = wrapper.get<HTMLButtonElement>('[data-delete-slot]');
        await remove.trigger('click');
        await flushPromises();
        expect(remove.element.disabled).toBe(true);
        expect(remove.attributes('aria-busy')).toBe('true');
        expect(wrapper.text()).not.toContain(context.messages.value.t('state.savedRefreshFailed'));
        expect(wrapper.find('[data-slotid="' + slotId + '"]').exists()).toBe(true);

        // Admission then allows the causal GET to deliver the new empty schedule.
        // The delete is never repeated and the successful read has no stale warning.
        finishSession(json(session));
        await flushPromises();
        expect(wrapper.find('[data-slotid="' + slotId + '"]').exists()).toBe(false);
        expect(wrapper.text()).toContain(context.messages.value.t('common.removed'));
        expect(wrapper.text()).not.toContain(context.messages.value.t('state.savedRefreshFailed'));
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'DELETE')).toHaveLength(1);
        expect(request.mock.calls.filter(([input]) => new URL((input as Request).url).pathname === '/api/v1/session')).toHaveLength(1);
    });

    it('previews same-day insertion edges while refusing another day and external drops', async () => {
        const writes: unknown[] = [];
        const current = {...view, slots: [{...slot, position: 1}, {...slot, id: planId, title: 'Evening help', startTime: '18:00:00', endTime: '19:00:00', position: 0}, view.slots[1]!]};
        const {wrapper} = await mounted(ActivityPage, async request => {
            if (request.method === 'PUT') { writes.push(await request.json()); return json({changed: true}); }
            return json(current);
        });
        expect(wrapper.findAll('.slot-container .slot').map(element => element.attributes('data-slotid'))).toEqual([slotId, planId, otherId]);
        const moving = wrapper.get('[data-slotid="' + slotId + '"]');
        const target = wrapper.get('[data-slotid="' + planId + '"]');
        const otherDay = wrapper.get('[data-slotid="' + otherId + '"]');
        vi.spyOn(target.element, 'getBoundingClientRect').mockReturnValue({top: 100, height: 60} as DOMRect);
        await target.trigger('dragover', {clientY: 150});
        await target.trigger('drop');
        expect(writes).toEqual([]);
        await moving.trigger('dragstart');
        await otherDay.trigger('dragover', {clientY: 150});
        expect(otherDay.classes()).not.toContain('frontend-reorder-after');
        await otherDay.trigger('drop');
        expect(writes).toEqual([]);

        await moving.trigger('dragstart');
        await target.trigger('dragover', {clientY: 110});
        expect(target.classes()).toContain('frontend-reorder-before');
        await target.trigger('dragover', {clientY: 150});
        expect(target.classes()).toContain('frontend-reorder-after');
        expect(target.classes()).not.toContain('frontend-reorder-before');
        expect(writes).toEqual([]);
        await target.trigger('drop');
        await flushPromises();
        expect(writes).toEqual([{order: [{slotId: planId, position: 0}, {slotId, position: 1}]}]);
        expect(wrapper.find('.frontend-reorder-before, .frontend-reorder-after, .frontend-reorder-dragging').exists()).toBe(false);
    });

    it.each([503])('recovers cold detail through Refresh after its server deadline without replacing later drafts (%s)', async status => {
        vi.useFakeTimers();
        vi.setSystemTime(Date.UTC(2026, 9, 23, 6, 0, 0));
        const issue = {type: 'urn:future:read', title: 'Read unavailable', status,
            detail: 'Wait before reading this activity again.', requestId: 'activity-cold-retry'};
        let unavailable = true;
        let holdRecovery = true;
        let finishRecovery: (TestValueConsumer<Response>) | undefined;
        let current = structuredClone(view);

        /** Supply a server cooldown, then hold the first permitted recovery response before ordinary
         * same-actor reads resume; the mounted owner controls availability and retained inline drafts. */
        const {wrapper, request, router} = await mounted(ActivityPage, async function readActivity() {
            if (unavailable) return new Response(JSON.stringify(issue), {status,
                headers: {'Content-Type': 'application/problem+json', 'X-Surveyor-Context': session.context, 'Retry-After': '5'}});
            if (holdRecovery) return new Promise<Response>(resolve => { finishRecovery = resolve; });
            return json(current);
        }, undefined, {}, 'error');
        const refresh = wrapper.get<HTMLButtonElement>('button[aria-label="Refresh"]');
        expect(wrapper.find('.slot').exists()).toBe(false);
        expect(wrapper.get('[data-read-issue]').text()).toBe(issue.detail);
        expect(wrapper.get('[data-read-retry-at] time').attributes('datetime')).toBe('2026-10-23T06:00:05.000Z');
        expect(refresh.element.disabled).toBe(true);
        await refresh.trigger('click');
        expect(request).toHaveBeenCalledOnce();

        // The existing read owner releases only availability at the server's
        // deadline. It starts no GET until this deliberate Refresh gesture.
        await vi.advanceTimersByTimeAsync(5001);
        await flushPromises();
        expect(refresh.element.disabled).toBe(false);
        expect(request).toHaveBeenCalledOnce();
        unavailable = false;
        await refresh.trigger('click');
        await flushPromises();
        expect(request).toHaveBeenCalledTimes(2);
        expect(refresh.element.disabled).toBe(true);
        await refresh.trigger('click');
        expect(request).toHaveBeenCalledTimes(2);
        finishRecovery!(json(current));
        await flushPromises();
        expect(wrapper.get('.slot').text()).toContain('Breakfast help');
        expect(wrapper.find('[data-read-issue]').exists()).toBe(false);
        expect(wrapper.get('button[aria-label="Refresh"]').element).toBe(refresh.element);
        expect(refresh.element.disabled).toBe(false);

        // Successful recovery enters the ordinary retained-data path. A later
        // Refresh keeps the actual unsaved inline input and current route.
        holdRecovery = false;
        const description = wrapper.get(`[data-slotid="${slotId}"] small[tabindex="0"]`);
        await description.trigger('dblclick');
        const draft = description.get<HTMLInputElement>('input');
        await draft.setValue('Unsaved recovered activity notes');
        current = {...current, title: 'Refreshed camp duties', slots: current.slots.map(saved => saved.id === slotId
            ? {...saved, description: null, editToken: '"remote-empty"'} : saved)};
        await refresh.trigger('click');
        await flushPromises();
        expect(wrapper.get(`[data-slotid="${slotId}"] small[tabindex="0"] input`).element).toBe(draft.element);
        expect(draft.element.value).toBe('Unsaved recovered activity notes');
        expect(wrapper.find('[data-slotid="' + slotId + '"] .frontend-inline-conflict').exists()).toBe(true);
        expect(request).toHaveBeenCalledTimes(3);
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
        expect(router.currentRoute.value.fullPath).toBe(`/activity/${planId}`);
    });

    it.each([404])('keeps Refresh absent after validated cold detail retirement (%s)', async status => {
        const issue = {type: 'urn:future:read', title: 'Activity unavailable', status,
            detail: 'This activity is unavailable.', requestId: 'activity-cold-denied'};
        const {wrapper, request, context} = await mounted(ActivityPage, async () => new Response(JSON.stringify(issue), {status,
            headers: {'Content-Type': 'application/problem+json', 'X-Surveyor-Context': session.context}}), undefined, {}, 'error');
        expect(wrapper.text()).toContain(context.messages.value.t('state.forbidden'));
        expect(wrapper.find('button[aria-label="Refresh"]').exists()).toBe(false);
        expect(wrapper.find('.slot').exists()).toBe(false);
        expect(request).toHaveBeenCalledOnce();
    });

    it('counts all saved slots independently of schedule filters through refreshed and empty data', async () => {
        let current: ActivityViewContract = {...view,
            slots: [slot, {...view.slots[1]!, maxAssignees: 1}], counters: {participants: 1, open: 1, empty: 1}};
        const {wrapper, context, request} = await mounted(ActivityPage, async () => json(current));
        expect(context.pageTitle.value).toBe('Camp duties | Activity planner');

        // The second slot is mine and full, so each filter selects a genuinely
        // different set while the total still describes the complete saved plan.
        for (const [filter, visible] of [['all', [slotId, otherId]], ['mine', [otherId]], ['open', [slotId]]] as const) {
            await wrapper.get(`[data-slot-filter="${filter}"]`).trigger('click');
            expect(wrapper.findAll('.slot:not(.d-none)').map(node => node.attributes('data-slotid'))).toEqual(visible);
            expect(wrapper.get('.bi-card-checklist + .badge').text()).toBe('2');
        }

        current = {...current, slots: [...current.slots, {...slot, id: planId, title: 'Dinner help', day: '2030-06-02'}],
            counters: {participants: 1, open: 2, empty: 2}};
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        expect(wrapper.get('[data-slot-filter="open"]').classes()).toContain('active');
        expect(wrapper.findAll('.slot:not(.d-none)')).toHaveLength(2);
        expect(wrapper.get('.bi-card-checklist + .badge').text()).toBe('3');

        // A newly admitted empty plan displays zero rather than retaining the
        // previous total or deriving it from a filtered DOM collection.
        current = {...current, slots: [], counters: {participants: 0, open: 0, empty: 0}};
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        expect(wrapper.get('[data-slot-filter="open"]').classes()).toContain('active');
        for (const filter of ['all', 'mine', 'open']) {
            await wrapper.get(`[data-slot-filter="${filter}"]`).trigger('click');
            expect(wrapper.findAll('.slot')).toHaveLength(0);
            expect(wrapper.get('.bi-card-checklist + .badge').text()).toBe('0');
        }
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
    });

    it('cancels warning review without writing and submits only the newly reviewed digest', async () => {

        // Give successive warning previews distinct confirmation digests; the
        // actual cancellation/confirmation controls decide which one may be sent.
        let previews = 0;
        const writes: unknown[] = [];
        const {wrapper} = await mounted(ActivityPage, async request => {
            if (request.method === 'GET') return json(view);
            if (new URL(request.url).pathname.endsWith('/warnings')) {
                previews += 1;
                return json({warnings: [{type: 'overlap', confirmable: previews > 1}], overlapConfirmation: 'review-' + previews});
            }
            writes.push(await request.json());
            return json({changed: true});
        });
        await wrapper.get(`[data-slotid="${slotId}"] [data-action="assign"]`).trigger('click');
        await flushPromises();
        expect(document.querySelector('#assignmentWarningSlot')?.textContent).toBe('Breakfast help on 2030-06-01 (09:00-10:00)');
        const blocked = document.querySelector<HTMLButtonElement>('#assignmentWarningConfirm')!;
        expect(blocked.disabled).toBe(true);
        blocked.click(); await flushPromises();
        expect(writes).toEqual([]);
        (document.querySelector('#assignmentWarningCancel') as HTMLButtonElement).click();
        await flushPromises();
        expect(writes).toEqual([]);
        await wrapper.get(`[data-slotid="${slotId}"] [data-action="assign"]`).trigger('click');
        await flushPromises();
        (document.querySelector('#assignmentWarningConfirm') as HTMLButtonElement).click();
        await flushPromises();
        expect(previews).toBe(2);
        expect(writes).toEqual([{assigned: true, overlapConfirmation: 'review-2'}]);
    });

    it('reviews warnings for an available named role even on an existing membership', async () => {
        let previews = 0;
        let writes = 0;
        const {wrapper} = await mounted(ActivityPage, async request => {
            if (request.method === 'GET') return json({...view, slots: [{...slot, selfAssigned: true, assignedCount: 1,
                    roles: [{id: '1', name: 'Kitchen lead', maxQty: 1, assignedQty: 0, assignmentId: null, assigneeName: null, self: false}]}]});
            if (new URL(request.url).pathname.endsWith('/warnings')) {
                previews += 1;
                return json({warnings: [{type: 'over_capacity'}]});
            }
            writes += 1;
            return json({changed: true});
        });
        await wrapper.get('[data-action="take-role"]').trigger('click');
        await flushPromises();
        expect(previews).toBe(1);
        expect(writes).toBe(0);
        expect(document.querySelector('#assignmentWarningModal')).not.toBeNull();
    });

    it('retains safe role occupancy when private assignee identities are redacted', async () => {
        const {wrapper} = await mounted(ActivityPage, async () => json({...view, slots: [{...slot,
                roles: [{id: '1', name: 'Kitchen lead', maxQty: 1, assignedQty: 1, assignmentId: null, assigneeName: null, self: false}]}]}));
        expect(wrapper.get('.role-assignment').text()).toBe('Kitchen lead: Assigned');
        expect(wrapper.find('[data-action="take-role"]').exists()).toBe(false);
    });

    it.each(([{reason: 'the last participant leaves', count: 0}, {reason: 'participant access is redacted', count: null}]).filter(row => row.count === null))(
        'restores Schedule when $reason without replacing independent drafts', async ({count}) => {
            const person: ActivityParticipantContract = {participantKey: otherId, name: 'Alex Participant', count: 1,
                assignedShifts: 1, roles: ['default'], roleIds: [], requiredShifts: 0, remainingShifts: 0,
                source: 'none', attendanceDays: 2, attendance: {arrivalDate: '2030-06-01', departureDate: '2030-06-02'}, assignmentMode: 'FREE'};
            let current: ActivityViewContract = {...view, participants: [person], textFields: [{id: otherId,
                    title: 'Shared notes', text: 'Saved instructions', editToken: '"text-fixture"',
                    capabilities: {edit: true, editText: true, editTitle: true, delete: true}}]};
            const {wrapper, context, request} = await mounted(ActivityPage, async () => json(current));

            // Shared text is a real independent business draft outside the panels.
            // A valid Participants selection and its local search also survive reads.
            await wrapper.get('.text-field-content').trigger('dblclick');
            await flushPromises();
            const draft = wrapper.get<HTMLTextAreaElement>('.text-field-content textarea');
            await draft.setValue('Independent unsaved instructions');
            await wrapper.get('#activity-participants-tab').trigger('click');
            const search = wrapper.get<HTMLInputElement>('[data-participant-search]');
            await search.setValue('Alex');
            current = {...current, title: 'Refreshed camp duties'};
            await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
            await flushPromises();
            expect(wrapper.get('#activity-participants-tab').attributes('aria-selected')).toBe('true');
            expect(wrapper.get('[data-participant-search]').element).toBe(search.element);
            expect(search.element.value).toBe('Alex');

            // Empty membership and denied disclosure produce the same absent panel,
            // while retained assignment counts distinguish their admitted snapshots.
            current = {...current, participants: [], counters: {...current.counters, participants: count},
                slots: current.slots.map(value => ({...value, assignees: [],
                    ...(count === null ? {} : {assignedCount: 0, selfAssigned: false})}))};
            await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
            await flushPromises();
            expect(wrapper.find('#activity-participants-tab').exists()).toBe(false);
            expect(wrapper.find('#tab-participants').exists()).toBe(false);
            expect(wrapper.get('#activity-schedule-tab').attributes('aria-selected')).toBe('true');
            expect(wrapper.get('#tab-schedule').isVisible()).toBe(true);
            expect(wrapper.get('.text-field-content textarea').element).toBe(draft.element);
            expect(draft.element.value).toBe('Independent unsaved instructions');

            // Restored participation adds an available tab without overriding the
            // now-valid Schedule selection or admitting any automatic mutation.
            current = {...current, participants: [person], counters: {...current.counters, participants: 1}};
            await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
            await flushPromises();
            expect(wrapper.find('#activity-participants-tab').exists()).toBe(true);
            expect(wrapper.get('#activity-schedule-tab').attributes('aria-selected')).toBe('true');
            expect(wrapper.get('.text-field-content textarea').element).toBe(draft.element);
            expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
        },
    );

    it('retains admitted Rules selection and restores Schedule when that workspace is withdrawn', async () => {
        let current: TestActivityActionView = {...view, slots: [], currentEventId: otherId,
            capabilities: {...view.capabilities, manageRequirements: false, manageRecommendations: false, rulesWorkspace: true}};
        const {wrapper, request, context, router} = await mounted(ActivityPage, async () => json(current));
        const rules = wrapper.findAll('button[role="tab"]').find(button => button.text() === 'Rules & auto-assign')!;
        expect(rules.exists()).toBe(true);
        expect(wrapper.find('a[href*="#tab-rules"]').exists()).toBe(false);
        await rules.trigger('click');
        expect(wrapper.get('#tab-rules').isVisible()).toBe(true);
        expect(router.currentRoute.value.path).toBe('/activity/' + planId);

        // A normal detail refresh preserves tab selection and cannot invoke a
        // method that this admitted actor does not hold.
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        expect(wrapper.get('#tab-rules').isVisible()).toBe(true);
        expect(request.mock.calls.some(([request]) => /\/(recommendations|requirements)(?:\/|$)/u.test(new URL((request as Request).url).pathname))).toBe(false);

        // The same admitted-tab reconciliation handles advanced access withdrawal;
        // it must not rely on a separate Rules-only selection mirror or watcher.
        current = {...current, currentEventId: null, capabilities: {...current.capabilities, rulesWorkspace: false}};
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        expect(wrapper.find('#tab-rules').exists()).toBe(false);
        expect(wrapper.get('#activity-schedule-tab').attributes('aria-selected')).toBe('true');
        expect(wrapper.get('#tab-schedule').isVisible()).toBe(true);
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
    });

    it('retires advanced caches on Event unlink even when independent grants remain enabled', async () => {
        let current: TestActivityActionView = {...view, currentEventId: otherId, capabilities: {...view.capabilities,
                manageRequirements: true, manageRecommendations: true, rulesWorkspace: true}};

        // Isolate the parent's admitted-subtree/cache ownership. Each advanced
        // child's actual read, draft and denial lifecycle has its own mounted cases.
        const {wrapper, context} = await mounted(ActivityPage, async () => json(current), undefined,
            {ActivityRequirements: true, ActivityRecommendations: true});
        const requirements = activityKeys.requirements(session.context, planId);
        const recommendations = activityKeys.recommendations(session.context, planId);
        const job = activityKeys.recommendationJob(session.context, planId, otherId);
        context.queryClient.setQueryData(requirements, {private: 'former Event requirements'});
        context.queryClient.setQueryData(recommendations, {private: 'former Event participants'});
        context.queryClient.setQueryData(job, {private: 'former Event job'});
        current = {...current, currentEventId: null, capabilities: {...current.capabilities, rulesWorkspace: false}};
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        expect(wrapper.find('#tab-rules').exists()).toBe(false);
        expect(context.queryClient.getQueryData(requirements)).toBeUndefined();
        expect(context.queryClient.getQueryData(recommendations)).toBeUndefined();
        expect(context.queryClient.getQueryData(job)).toBeUndefined();
        expect(context.queryClient.getQueryData(activityKeys.detail(session.context, planId))).toBeDefined();
    });

    it('retains only mounted advanced sources for the same plan and actor when parent hints are omitted', async () => {
        let current: ActivityViewContract = {...view, currentEventId: otherId,
            capabilities: {...view.capabilities, rulesWorkspace: true, manageRequirements: true}};
        let authoritativeSession = session;
        const {wrapper, context, router} = await mounted(ActivityPage, async request => {
            const body = new URL(request.url).pathname === '/api/v1/session' ? authoritativeSession : current;
            return json(body, 200, authoritativeSession.context);
        }, undefined,
            {ActivityRequirements: true, ActivityRecommendations: true});
        const child = wrapper.get('activity-requirements-stub').element;

        // Only a real existing child may retain its independently admitted source.
        delete current.capabilities;
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        expect(wrapper.get('activity-requirements-stub').element).toBe(child);

        // An ordinary-only response for another root cannot borrow that reference.
        current = {...current, id: otherId};
        await router.push('/activity/' + otherId);
        await flushPromises();
        expect(wrapper.find('activity-requirements-stub').exists()).toBe(false);
        expect(wrapper.find('#tab-rules').exists()).toBe(false);

        // Even the same resource must acquire a fresh child after actor retirement.
        current = {...view, id: otherId, currentEventId: planId,
            capabilities: {...view.capabilities, rulesWorkspace: true, manageRequirements: true}};
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, otherId)});
        await flushPromises();
        expect(wrapper.find('activity-requirements-stub').exists()).toBe(true);
        delete current.capabilities;
        const previousEpoch = context.epoch.value;
        authoritativeSession = {...session, context: 'activity-replacement-context-1234567890',
            csrfToken: 'activity-replacement-csrf-1234567890', activeProfile: {id: planId, name: 'Replacement participant'},
            profiles: [{id: planId, name: 'Replacement participant'}]};

        // The real identity owner retires cached positive receipts and performs
        // authoritative Session bootstrap before this actor's ordinary-only GET.
        await context.acceptIdentity({session: authoritativeSession, personalLink: null});
        await vi.waitFor(() => expect(context.queryClient.getQueryState(activityKeys.detail(authoritativeSession.context, otherId)))
            .toMatchObject({status: 'success'}));
        await flushPromises();
        expect(context.epoch.value).toBeGreaterThan(previousEpoch);
        expect(context.session.value?.context).toBe(authoritativeSession.context);
        expect(wrapper.find('activity-requirements-stub').exists()).toBe(false);
        expect(wrapper.find('#tab-rules').exists()).toBe(false);
    });

    it('releases removed role assignees and fields while keeping valid selections in the actual dialog', async () => {
        let current: ActivityViewContract = {...view, slots: [{...slot,
                roles: [{id: '1', name: 'Kitchen lead', maxQty: 1, assignedQty: 1, assignmentId: '10', assigneeName: 'Alex', self: false},
                {id: '2', name: 'Helper', maxQty: 1, assignedQty: 1, assignmentId: '11', assigneeName: 'Blair', self: false}],
                assignees: [{assignmentId: '10', name: 'Alex', roles: ['Kitchen lead']},
                {assignmentId: '11', name: 'Blair', roles: ['Helper']}]}]};
        const writes: unknown[] = [];
        const {wrapper, context} = await mounted(ActivityPage, async request => {
            if (request.method === 'GET') return json(current);
            writes.push(await request.json());
            return json({changed: true});
        });
        const opener = wrapper.findAll('button').find(button => button.text() === 'Manage role assignments')!;
        await opener.trigger('click');
        await flushPromises();
        expect(document.querySelector<HTMLSelectElement>('[data-role-name="Kitchen lead"] select')!.value).toBe('10');

        // An intentional empty choice survives omission. Only an actual released
        // handle may rebase from the restored admitted saved role assignment.
        const helper = new DOMWrapper(document.querySelector<HTMLSelectElement>('[data-role-name="Helper"] select')!);
        await helper.setValue('');
        const withHandles = structuredClone(current);
        current = {...current, slots: current.slots.map(saved => ({...saved,
            capabilities: {...saved.capabilities!, manageAssignments: false},
            roles: saved.roles.map(role => { const omitted = {...role}; delete omitted.assignmentId; return omitted; }),
            assignees: saved.assignees.map(person => { const omitted = {...person}; delete omitted.assignmentId; return omitted; }),
        }))};
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        expect(document.querySelector('#slotRoleAdminSave')).toBeNull();
        expect(document.querySelector<HTMLSelectElement>('[data-role-name="Helper"] select')).toBe(helper.element);
        expect((helper.element as HTMLSelectElement).value).toBe('');
        document.querySelector<HTMLFormElement>('#slotRoleAdminForm')!.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
        await flushPromises();
        expect(writes).toHaveLength(0);

        delete current.capabilities;
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        expect(document.querySelector('#slotRoleAdminSave')).toBeNull();
        expect(document.querySelector<HTMLSelectElement>('[data-role-name="Kitchen lead"] select')!.value).toBe('');
        current = withHandles;
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        expect(document.querySelector<HTMLSelectElement>('[data-role-name="Kitchen lead"] select')!.value).toBe('10');
        expect((helper.element as HTMLSelectElement).value).toBe('');
        expect(document.querySelector<HTMLButtonElement>('#slotRoleAdminSave')?.disabled).toBe(false);
        document.querySelector<HTMLFormElement>('#slotRoleAdminForm')!.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
        await flushPromises();
        expect(writes).toEqual([{assignments: [{role: 'Kitchen lead', assignmentId: '10'}, {role: 'Helper', assignmentId: null}]}]);
        writes.length = 0;
        await opener.trigger('click');
        await flushPromises();
        current = {...current, slots: [{...current.slots[0], assignees: [current.slots[0].assignees[1]]}]};
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        expect(document.querySelector<HTMLSelectElement>('[data-role-name="Kitchen lead"] select')!.value).toBe('');
        expect(document.querySelector<HTMLSelectElement>('[data-role-name="Helper"] select')!.value).toBe('11');
        current = {...current, slots: [{...current.slots[0], roles: [...current.slots[0].roles,
                {id: '3', name: 'constructor', maxQty: 1, assignedQty: 1, assignmentId: '11', assigneeName: 'Blair', self: false},
                {id: '4', name: '__proto__', maxQty: 1, assignedQty: 1, assignmentId: '11', assigneeName: 'Blair', self: false}]}]};
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        expect(document.querySelector<HTMLSelectElement>('[data-role-name="constructor"] select')!.value).toBe('11');
        expect(document.querySelector<HTMLSelectElement>('[data-role-name="__proto__"] select')!.value).toBe('11');
        current = {...current, slots: [{...current.slots[0], roles: [current.slots[0].roles[0]]}]};
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        expect(document.querySelector('[data-role-name="Helper"]')).toBeNull();

        // The visible blank must submit null, never the released assignment ID.
        document.querySelector<HTMLFormElement>('#slotRoleAdminForm')!.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
        await flushPromises();
        expect(writes).toEqual([{assignments: [{role: 'Kitchen lead', assignmentId: null}]}]);
    });

    it('retains opening slot fields and blocks partial saves after a live field grant is revoked', async () => {
        const savedView: TestActivityActionView = {...view, slots: view.slots.map(saved => ({...saved, roles: [
            {id: '1', name: 'Kitchen lead', maxQty: 1, assignedQty: 0, assignmentId: null, assigneeName: null, self: false},
        ]}))};
        let current: ActivityViewContract = {...savedView, slots: savedView.slots.map(saved => ({...saved, capabilities: {...saved.capabilities, inlineMetadataAdmission: false}}))};
        const writes: ActivitySlotPatchContract[] = [];
        const {wrapper, context, request} = await mounted(ActivityPage, async input => {
            if (input.method === 'PATCH') { writes.push(await input.json()); return json({changed: true}); }
            return json(current);
        });
        await wrapper.get('.slot .fw-bold').trigger('dblclick'); await flushPromises();
        expect(wrapper.find('.slot input').exists()).toBe(false);
        expect(request.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
        current = structuredClone(savedView);
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)}); await flushPromises();
        await wrapper.get('[data-slot-edit]').trigger('click');
        await flushPromises();
        const title = document.querySelector<HTMLInputElement>('#slotEditorTitleInput')!;
        title.value = 'My unsaved slot title';
        title.dispatchEvent(new Event('input', {bubbles: true}));
        current = {...savedView, slots: savedView.slots.map(slot => slot.id === slotId
                ? {...slot, editToken: '"revoked-title"', capabilities: {...slot.capabilities, editTitle: false}} : slot)};
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        const retained = document.querySelector<HTMLInputElement>('#slotEditorTitleInput')!;
        expect(retained).toBe(title);
        expect(retained.value).toBe('My unsaved slot title');
        expect(retained.disabled).toBe(true);
        expect(document.querySelector('#slotEditorSave')).toBeNull();

        // Losing command metadata and the role selector releases only those
        // fields; the independently readable title draft keeps its actual owner.
        current = structuredClone(savedView);
        delete current.capabilities;
        delete current.allRoles;
        for (const saved of current.slots) { delete saved.capabilities; delete saved.editToken; }
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        expect(document.querySelector('#slotEditorTitleInput')).toBe(title);
        expect(title.value).toBe('My unsaved slot title');
        expect(title.disabled).toBe(true);
        expect(document.querySelector('#slotEditorRoleInput')).toBeNull();
        expect(document.querySelector('#slotEditorSave')).toBeNull();

        // A fresh comparison still needs deliberate review before that retained
        // draft can be submitted against the restored current field context.
        current = {...savedView, slots: savedView.slots.map(saved => ({...saved, editToken: '"restored-slot"'}))};
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        expect(document.querySelector('#slotEditorTitleInput')).toBe(title);
        expect(title.value).toBe('My unsaved slot title');
        expect(document.querySelector<HTMLButtonElement>('#slotEditorSave')!.disabled).toBe(true);
        expect(request.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
        const review = new DOMWrapper(document.body).findAll('button').find(button => button.text() === context.messages.value.t('draft.review'));
        expect(review).toBeDefined();
        await review!.trigger('click');
        document.querySelector<HTMLButtonElement>('#slotEditorSave')!.click();
        await flushPromises();
        expect(writes).toHaveLength(1);
        expect(writes[0]).toMatchObject({title: 'My unsaved slot title', roles: ['1']});
    });

    it('submits an explicit empty role set after removing the final selected slot role', async () => {
        let current = {...view, slots: [{...slot, roles: [{id: '1', name: 'Kitchen lead', maxQty: 1,
                    assignedQty: 0, assignmentId: null, assigneeName: null, self: false}]}]};
        const patches: ActivitySlotPatchContract[] = [];
        let created: unknown;
        const {wrapper} = await mounted(ActivityPage, async request => {
            if (request.method === 'POST') { created = await request.json(); return json({changed: true}); }
            if (request.method === 'PATCH') {
                patches.push(await request.json());
                current = {...current, slots: [{...current.slots[0], roles: []}]};
                return json({changed: true});
            }
            return json(current);
        });
        await wrapper.get('[data-slot-edit]').trigger('click');
        await flushPromises();
        document.querySelector<HTMLButtonElement>('#slotEditorRoleChips button')!.click();
        await flushPromises();
        expect(document.querySelector('#slotEditorRoleChips .badge')).toBeNull();
        document.querySelector<HTMLFormElement>('#slotEditorForm')!.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
        await flushPromises();
        expect(patches).toHaveLength(1);
        expect(patches[0].roles).toEqual([]);
        await wrapper.get('[data-slot-edit]').trigger('click');
        await flushPromises();
        expect(document.querySelector('#slotEditorRoleChips .badge')).toBeNull();
        document.querySelector<HTMLButtonElement>('[role="dialog"] .modal-header .btn-close')!.click(); await flushPromises();
        await wrapper.findAll('[data-add-slot]')[0]!.trigger('click'); await flushPromises();
        const title = document.querySelector<HTMLInputElement>('#slotEditorTitleInput')!;
        title.value = 'Extra slot'; title.dispatchEvent(new Event('input', {bubbles: true}));
        const capacity = document.querySelector<HTMLInputElement>('#slotEditorCapacity')!;
        capacity.value = ''; capacity.dispatchEvent(new Event('input', {bubbles: true}));
        document.querySelector('#slotEditorForm')!.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
        await flushPromises();
        expect(created).toMatchObject({title: 'Extra slot', maxAssignees: 1});
    });

    it('retains a new slot draft through role catalogue withdrawal without inventing an existing-row comparison', async () => {
        let current: ActivityViewContract = structuredClone(view);
        const writes: unknown[] = [];
        const {wrapper, context} = await mounted(ActivityPage, async input => {
            if (input.method === 'POST') { writes.push(await input.json()); return json({changed: true}); }
            return json(current);
        });
        await wrapper.findAll('[data-add-slot]')[0]!.trigger('click');
        await flushPromises();
        const title = new DOMWrapper(document.querySelector<HTMLInputElement>('#slotEditorTitleInput')!);
        await title.setValue('New retained slot');
        delete current.allRoles;
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        expect(document.querySelector('#slotEditorTitleInput')).toBe(title.element);
        expect(document.querySelector('#slotEditorSave')).toBeNull();
        current = structuredClone(view);
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        expect(document.querySelector('#slotEditorTitleInput')).toBe(title.element);
        expect((title.element as HTMLInputElement).value).toBe('New retained slot');
        expect(document.querySelector<HTMLButtonElement>('#slotEditorSave')!.disabled).toBe(false);
        document.querySelector<HTMLButtonElement>('#slotEditorSave')!.click();
        await flushPromises();
        expect(writes).toEqual([expect.objectContaining({title: 'New retained slot', roles: []})]);
    });

    it('keeps dated settings, export and archival controls when only Access is withdrawn', async () => {
        let current: TestActivityActionView = {...view, preparedAccess: true,
            capabilities: {...view.capabilities, editTitle: false, editDescription: false, manageSettings: true,
                duplicate: false, remove: false}};
        const settings = {id: planId, title: view.title, headerUrl: null, headerVersion: null, editableFields: ['startDate', 'endDate'],
            settingsToken: '"edit-settings-fixture"', currentEvent: null, access: null,
            archive: {direct: false, inherited: false, archivedAt: null, autoArchivePaused: false, eventUrl: null, hasAutomaticSchedule: true},
            capabilities: {editHeader: false, linkEvent: false, managePermissions: false, duplicate: false, remove: false,
                manageArchive: true, archive: true, restore: false, manageAutomation: true, export: true}};
        let settingsResponse = settings;
        let holdSettings: Promise<void> | undefined;
        let settingsHeld = false;
        const {wrapper, context} = await mounted(ActivityPage, async request => {
            const path = new URL(request.url).pathname;
            if (path.endsWith(`/access/activity/${planId}`)) return json({
                resource: {resourceType: 'activity', resourceId: planId}, pairs: [], policies: [], effective: [],
            });
            if (path.endsWith('/settings')) {
                if (holdSettings) {
                    settingsHeld = true;
                    await holdSettings;
                }
                return json(settingsResponse);
            }
            if (path.endsWith('/metadata')) return json({entityType: 'activity', id: planId, values: {startDate: view.startDate, endDate: view.endDate},
                editableFields: ['startDate', 'endDate'], currentEventId: null, archived: false, inheritedArchived: false});
            return json(current);
        });
        await wrapper.findAll('button').find(button => button.text() === 'Entity settings')!.trigger('click');
        await flushPromises();
        expect(document.querySelector('#frontend-settings-tab-access')).not.toBeNull();
        const dateGroup = document.querySelector('#activity-metadata-form details');
        expect(dateGroup?.querySelector('summary')?.textContent).toBe('Dates and time');
        expect(dateGroup?.hasAttribute('open')).toBe(true);
        expect(dateGroup?.querySelectorAll('.col-md-6')).toHaveLength(2);
        const date = dateGroup!.querySelector<HTMLInputElement>('input')!;
        date.value = '2030-06-02';
        date.dispatchEvent(new Event('input', {bubbles: true}));

        // The same Settings draft survives explicit withdrawal of the independent Access panel.
        delete current.preparedAccess;
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        expect(document.querySelector('#frontend-settings-tab-access')).toBeNull();
        expect(document.querySelector('#activity-metadata-form input')).toBe(date);
        expect(date.value).toBe('2030-06-02');
        expect(date.disabled).toBe(false);
        (document.querySelector('#frontend-settings-tab-actions') as HTMLButtonElement).click();
        await flushPromises();
        expect(document.querySelector('#frontend-settings-actions')?.textContent).toContain('Pause automatic archival');
        const link = document.querySelector<HTMLAnchorElement>('#frontend-settings-actions a[target="_blank"]');
        expect(link?.getAttribute('href')).toBe('/activity/' + planId + '/export/schedule');
        expect(link?.textContent).toBe('Export schedule');

        // When only Access is admitted, the ordinary Settings panel and draft must retire.
        current = {...current, preparedAccess: true, capabilities: {...current.capabilities,
                editDates: false, manageSettings: false, exportSchedule: false}};
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await vi.waitFor(() => expect(document.querySelector('#frontend-settings-tab-access')).not.toBeNull());
        expect(document.querySelector('#activity-metadata-form')).toBeNull();
        expect(document.querySelector('#frontend-settings-actions')).toBeNull();

        // An export-only regrant cannot temporarily restore the retired date or archive controls.
        settingsResponse = {...settings, editableFields: [],
            capabilities: {...settings.capabilities, manageArchive: false, archive: false, manageAutomation: false}};
        let releaseSettings!: TestValueFactory<void>;
        holdSettings = new Promise<void>(resolve => { releaseSettings = resolve; });
        try {
            current = {...current, capabilities: {...current.capabilities, manageSettings: true, exportSchedule: true}};
            await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
            await vi.waitFor(() => expect(settingsHeld).toBe(true));
            expect(document.querySelector('#frontend-settings-tab-access')).not.toBeNull();
            expect(document.querySelector('#frontend-settings-tab-general')).toBeNull();
            expect(document.querySelector('#activity-metadata-form')).toBeNull();
            expect(document.querySelector('#frontend-settings-actions')).toBeNull();
        } finally {
            holdSettings = undefined;
            releaseSettings();
        }
        await vi.waitFor(() => expect(document.querySelector('#frontend-settings-tab-actions')).not.toBeNull());
        (document.querySelector('#frontend-settings-tab-actions') as HTMLButtonElement).click();
        await flushPromises();
        expect(document.querySelector('#activity-metadata-form')).toBeNull();
        const exportActions = document.querySelector('#frontend-settings-actions')!;
        expect(exportActions.textContent).not.toContain('Pause automatic archival');
        expect(exportActions.querySelector('a[target="_blank"]')?.getAttribute('href')).toBe('/activity/' + planId + '/export/schedule');

        current = {...current, capabilities: {...current.capabilities, manageSettings: false, exportSchedule: false}};
        delete current.preparedAccess;
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        expect(document.querySelector('[role="dialog"]')).toBeNull();
    });

    it('waits for fresh export-only Settings when reopening after both entry grants were withdrawn', async () => {
        const withoutSettings = {...view, capabilities: {...view.capabilities,
                editTitle: false, editDescription: false, editDates: false, manageSettings: false,
                exportSchedule: false, duplicate: false, remove: false}};
        let current: ActivityViewContract = {...withoutSettings, preparedAccess: true,
            capabilities: {...withoutSettings.capabilities, editDates: true, manageSettings: true}};
        const settings: ActivitySettingsContract = {id: planId, title: view.title, headerUrl: null, headerVersion: null,
            editableFields: ['startDate', 'endDate'], settingsToken: '"edit-retired-settings-fixture"', currentEvent: null, access: null,
            archive: {direct: false, inherited: false, archivedAt: null, autoArchivePaused: false, eventUrl: null, hasAutomaticSchedule: true},
            capabilities: {editHeader: false, linkEvent: false, managePermissions: false, duplicate: false, remove: false,
                manageArchive: true, archive: true, restore: false, manageAutomation: true, export: false}};
        const exportOnly: ActivitySettingsContract = {...settings, editableFields: [], settingsToken: '"edit-export-settings-fixture"',
            capabilities: {...settings.capabilities, manageArchive: false, archive: false, manageAutomation: false, export: true}};
        let heldSettings: Promise<void> | undefined;
        let freshSettingsRequested = false;
        const {wrapper, context} = await mounted(ActivityPage, async request => {
            const path = new URL(request.url).pathname;
            if (path.endsWith(`/access/activity/${planId}`)) return json({
                resource: {resourceType: 'activity', resourceId: planId}, pairs: [], policies: [], effective: [],
            });
            if (path.endsWith('/metadata')) return json({entityType: 'activity', id: planId,
                values: {startDate: view.startDate, endDate: view.endDate}, editableFields: ['startDate', 'endDate']});
            if (!path.endsWith('/settings')) return json(current);
            if (!heldSettings) return json(settings);

            // The second drawer has started a real request, whose result stays withheld until the assertions finish.
            freshSettingsRequested = true;
            await heldSettings;
            return json(exportOnly);
        });
        await wrapper.findAll('button').find(button => button.text() === 'Entity settings')!.trigger('click');
        await vi.waitFor(() => {
            expect(document.querySelector('#activity-metadata-form input')).not.toBeNull();
            expect(document.querySelector('#frontend-settings-actions')?.textContent).toContain('Pause automatic archival');
            expect(document.querySelector('#frontend-settings-tab-access')).not.toBeNull();
        });

        // Both grants disappear on the same ordinary detail read and the first drawer is destroyed.
        current = withoutSettings;
        const queryKey = activityKeys.detail(session.context, planId);
        await context.queryClient.invalidateQueries({queryKey});
        await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());

        // Regrant export only, opening a new drawer on the same plan and actor.
        let releaseSettings!: TestValueFactory<void>;
        heldSettings = new Promise<void>(resolve => { releaseSettings = resolve; });
        try {
            current = {...withoutSettings, capabilities: {...withoutSettings.capabilities, manageSettings: true, exportSchedule: true}};
            await context.queryClient.invalidateQueries({queryKey});
            await flushPromises();
            expect(document.querySelector('[role="dialog"]')).toBeNull();
            await wrapper.findAll('button').find(button => button.text() === 'Entity settings')!.trigger('click');
            await vi.waitFor(() => expect(freshSettingsRequested).toBe(true));
            expect(document.querySelector('[role="dialog"]')).not.toBeNull();
            expect(document.querySelector('#activity-metadata-form')).toBeNull();
            expect(document.querySelector('#frontend-settings-actions')).toBeNull();
        } finally {
            releaseSettings();
        }
        const exportUrl = '/activity/' + planId + '/export/schedule';
        await vi.waitFor(() => expect(document.querySelector('#frontend-settings-actions a[target="_blank"]')?.getAttribute('href')).toBe(exportUrl));
        expect(document.querySelector('#activity-metadata-form')).toBeNull();
        expect(document.querySelector('#frontend-settings-actions')?.textContent).not.toContain('Pause automatic archival');
    });

    it('retains confirmed deletion delivery while newly linked recommendation entry is pending and retries without another DELETE', async () => {
        let current: TestActivityActionView = {...view,
            capabilities: {...view.capabilities, editTitle: false, editDescription: false, editDates: false,
                manageSettings: true, manageRequirements: false}};
        const settings = {id: planId, title: view.title, headerUrl: null, headerVersion: null, editableFields: [],
            settingsToken: '"edit-delete-settings-fixture"', currentEvent: null, access: null,
            archive: {direct: false, inherited: false, archivedAt: null, autoArchivePaused: false, eventUrl: null, hasAutomaticSchedule: false},
            capabilities: {editHeader: false, linkEvent: false, managePermissions: false, duplicate: false, remove: true,
                manageArchive: false, archive: false, restore: false, manageAutomation: false, export: false}};
        const workspace: ActivityRecommendationsContract = {
            recommendations: [], slots: [], participantOptions: [], existingAssignments: [], warnings: [], autoGenerationJob: null};

        // Hold deletion acknowledgement and newly admitted recommendation entry
        // independently, preserving their separate production command lifetimes.
        let finishDelete!: TestValueConsumer<Response>;
        let finishEntry!: TestValueConsumer<Response>;
        const deletion = new Promise<Response>(resolve => { finishDelete = resolve; });
        const entry = new Promise<Response>(resolve => { finishEntry = resolve; });
        cleanups.push(async () => {
            finishDelete(json({changed: true}));
            finishEntry(json(workspace));
            await flushPromises();
        });
        vi.stubGlobal('confirm', () => true);
        const {root, wrapper, context, request, router} = await mounted(ActivityPage, async input => {
            const path = new URL(input.url).pathname;
            if (input.method === 'DELETE') return deletion;
            if (path.endsWith('/recommendations/entry')) return entry;
            if (path.endsWith('/recommendations')) return json(workspace);
            if (path.endsWith('/settings')) return json(settings);
            return json(current);
        }, undefined, {}, 'success', App);
        router.addRoute({path: '/users/dashboard', component: defineComponent({template: '<p>Overview after deletion</p>'})});
        await wrapper.findAll('button').find(button => button.text() === 'Entity settings')!.trigger('click');
        await vi.waitFor(() => expect(context.queryClient.getQueryState(activityKeys.settings(session.context, planId)))
            .toMatchObject({status: 'success'}));
        await vi.waitFor(() => expect(document.querySelector('#frontend-settings-actions')).not.toBeNull());
        const remove = new DOMWrapper(document.querySelector('#frontend-settings-actions')!)
            .findAll('button').find(button => button.text() === 'Delete permanently')!;
        await remove.trigger('click');
        await vi.waitFor(() => expect(request.mock.calls.filter(([input]) => (input as Request).method === 'DELETE')).toHaveLength(1));

        // The relink's detail refresh can arrive after deletion consent. It mounts
        // the real Rules subtree even while Schedule remains the selected tab.
        current = {...current, currentEventId: otherId, currentEventUrl: '/event/' + otherId,
            capabilities: {...current.capabilities, rulesWorkspace: true, manageRecommendations: true}};
        await context.queryClient.refetchQueries({queryKey: activityKeys.detail(session.context, planId), exact: true});
        await flushPromises();
        await vi.waitFor(() => expect(request.mock.calls.filter(([input]) =>
            new URL((input as Request).url).pathname.endsWith('/recommendations/entry'))).toHaveLength(1));
        expect(wrapper.get('#tab-rules').isVisible()).toBe(false);
        expect(wrapper.get<HTMLButtonElement>('[data-recommendations-refresh]').element.disabled).toBe(true);

        // A confirmed DELETE does not override the sibling command's pending
        // lifetime. The shared receipt retains explicit read-only recovery.
        finishDelete(json({changed: true}));
        await vi.waitFor(() => expect(root.text()).toContain(context.messages.value.t('state.deliveryFailed')));
        expect(context.mayRead()).toBe(true);
        expect(router.currentRoute.value.path).toBe('/activity/' + planId);
        expect(document.querySelector('#frontend-settings-actions')).toBeNull();
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'DELETE')).toHaveLength(1);

        finishEntry(json({view: workspace, completeReview: true, disclosure: 'complete'}));
        await vi.waitFor(() => expect(wrapper.get<HTMLButtonElement>('[data-recommendations-refresh]').element.disabled).toBe(false));
        const recovery = root.findAll('[role="status"]').find(notice =>
            notice.text().includes(context.messages.value.t('state.deliveryFailed')))!;
        await recovery.get('button').trigger('click');
        await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/users/dashboard'));
        expect(root.text()).toContain('Overview after deletion');
        expect(root.text()).not.toContain(context.messages.value.t('state.deliveryFailed'));
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'DELETE')).toHaveLength(1);
        expect(request.mock.calls.filter(([input]) =>
            new URL((input as Request).url).pathname.endsWith('/recommendations/entry'))).toHaveLength(1);
    });

    it('keeps role search visible while denying native root metadata admission before role creation', async () => {
        const {wrapper, request} = await mounted(ActivityPage, async () => json({...view,
            capabilities: {...view.capabilities, roleCreationAdmission: false}}));
        await wrapper.get('[data-slot-edit]').trigger('click');
        await flushPromises();
        const search = document.querySelector<HTMLInputElement>('#slotEditorRoleInput')!;
        search.value = 'New role';
        search.dispatchEvent(new Event('input', {bubbles: true}));
        await flushPromises();
        const suggestion = new DOMWrapper(document.body).get<HTMLButtonElement>('#slotEditorRoleSuggestions button');
        expect(suggestion.element.disabled).toBe(false);
        await suggestion.trigger('click');
        await flushPromises();
        expect(document.body.textContent).toContain('You need Edit Meta permission to create roles for this plan.');
        expect(search.value).toBe('New role');
        expect(request.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
    });

    it.each([
        {kind: 'existing', initial: 'Kitchen', completed: 'Kitchen lead'},
        {kind: 'new', initial: '仕', completed: '仕事'},
    ])('leaves composing role Enter untouched before normal Enter selects the $kind role', async ({kind, initial, completed}) => {
        let current = view;
        const writes: unknown[] = [];

        /** Capture only a generated role-creation POST and expose its result through later catalogue
         * reads; the real composing-key and slot-role draft owners decide whether dispatch is admitted. */
        const {wrapper, request} = await mounted(ActivityPage, async function roleTransport(input) {
            if (input.method === 'GET') return json(current);
            expect(input.method).toBe('POST');
            expect(new URL(input.url).pathname).toBe(`/api/v1/activity-plans/${planId}/roles`);
            writes.push(await input.json());
            current = {...current, allRoles: [...current.allRoles, {id: '2', title: completed, description: null}]};
            return json({changed: true});
        });
        await wrapper.get('[data-slot-edit]').trigger('click');
        await flushPromises();
        const search = document.querySelector<HTMLInputElement>('#slotEditorRoleInput')!;
        search.focus();
        search.value = initial;
        search.dispatchEvent(new Event('input', {bubbles: true}));
        await flushPromises();
        search.dispatchEvent(new Event('compositionstart', {bubbles: true}));
        search.value = completed;
        search.dispatchEvent(new InputEvent('input', {bubbles: true, isComposing: true,
            inputType: 'insertCompositionText', data: completed}));

        // A native composing key must neither select the old suggestion nor
        // submit the model's unfinished role name through the real transport.
        const composingEnter = new KeyboardEvent('keydown', {key: 'Enter', isComposing: true,
            bubbles: true, cancelable: true});
        expect(search.dispatchEvent(composingEnter)).toBe(true);
        await flushPromises();
        expect(composingEnter.defaultPrevented).toBe(false);
        expect(writes).toEqual([]);
        expect(document.querySelector('#slotEditorRoleChips .badge')).toBeNull();
        expect(document.querySelector('#slotEditorRoleInput')).toBe(search);
        expect(search.value).toBe(completed);

        search.dispatchEvent(new Event('compositionend', {bubbles: true}));
        search.dispatchEvent(new Event('input', {bubbles: true}));
        await flushPromises();
        search.blur();
        await flushPromises();

        // Blur still leaves suggestions and the unsaved role set untouched.
        expect(writes).toEqual([]);
        expect(document.querySelector('#slotEditorRoleChips .badge')).toBeNull();
        expect(document.querySelector('#slotEditorRoleSuggestions')).not.toBeNull();
        search.focus();
        const enter = new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true});
        expect(search.dispatchEvent(enter)).toBe(false);
        await flushPromises();
        expect(enter.defaultPrevented).toBe(true);
        expect(document.querySelector('#slotEditorRoleChips .badge')?.textContent?.trim()).toBe(completed);
        expect(document.querySelector('#slotEditorRoleInput')).toBe(search);
        expect(search.value).toBe('');
        expect(writes).toEqual(kind === 'new' ? [{name: completed}] : []);
        expect(request.mock.calls.filter(([input]) => (input as Request).method !== 'GET')).toHaveLength(kind === 'new' ? 1 : 0);
        expect(document.querySelector('#slotEditorForm')).not.toBeNull();
    });

    it('retains a shared-text title draft and blocks partial saving after title authority is lost even when Review is attempted', async () => {
        let current: ActivityViewContract = {...view, textFields: [{id: otherId,
                title: 'Saved title', text: 'Saved instructions', editToken: '"text-opening"',
                capabilities: {edit: true, editText: true, editTitle: true, delete: true}}]};
        const {wrapper, context, request} = await mounted(ActivityPage, async () => json(current));
        await wrapper.get('.text-field-edit').trigger('click');
        await flushPromises();
        const title = document.querySelector<HTMLInputElement>('#textFieldTitle')!;
        const text = document.querySelector<HTMLTextAreaElement>('#textFieldText')!;
        title.value = 'Keep my unfinished title';
        title.dispatchEvent(new Event('input', {bubbles: true}));
        text.value = 'Keep my unfinished instructions';
        text.dispatchEvent(new Event('input', {bubbles: true}));
        expect(current.textFields).toHaveLength(1);
        current = {...current, textFields: [{...current.textFields![0]!, editToken: '"text-without-title"',
                capabilities: {edit: true, editText: true, editTitle: false, delete: false}}]};
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        const review = new DOMWrapper(document.body).findAll('button')
            .find(control => control.text().trim() === context.messages.value.t('draft.review'));
        expect(review).toBeDefined();
        expect(review!.attributes('disabled')).toBeDefined();
        await review!.trigger('click');
        await flushPromises();

        // The opening grant loss blocks Review as well as Save. Attempting
        // that action cannot bypass the guard and omit the retained title.
        expect(document.querySelector('#textFieldTitle')).toBe(title);
        expect(title.value).toBe('Keep my unfinished title');
        expect(document.querySelector('#textFieldText')).toBe(text);
        expect(text.value).toBe('Keep my unfinished instructions');
        expect(document.querySelector<HTMLButtonElement>('[type="submit"][form="textFieldForm"]')!.disabled).toBe(true);
        document.querySelector<HTMLFormElement>('#textFieldForm')!.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
        await flushPromises();
        expect(request.mock.calls.every(([value]) => (value as Request).method === 'GET')).toBe(true);
        expect(document.querySelector('#textFieldForm')).not.toBeNull();

        // Omitted command metadata does not release the still-readable shared text or its user's draft.
        const savedField = {id: otherId, title: 'Saved title', text: 'Saved instructions'};
        delete current.capabilities;
        delete current.orderToken;
        delete current.canSelfAssign;
        current.textFields = [savedField];
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        expect(document.querySelector('#textFieldTitle')).toBe(title);
        expect(title.value).toBe('Keep my unfinished title');
        expect(document.querySelector('#textFieldText')).toBe(text);
        expect(text.value).toBe('Keep my unfinished instructions');
        expect(document.querySelector<HTMLButtonElement>('[type="submit"][form="textFieldForm"]')!.disabled).toBe(true);
        document.querySelector<HTMLFormElement>('#textFieldForm')!.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
        await flushPromises();
        expect(request.mock.calls.every(([value]) => (value as Request).method === 'GET')).toBe(true);

        // Restored action context still requires explicit review of its newly supplied comparison token.
        current = {...current, capabilities: {...view.capabilities}, orderToken: view.orderToken, canSelfAssign: true,
            textFields: [{...savedField, editToken: '"text-restored"', capabilities: {edit: true, editText: true, editTitle: true, delete: true}}]};
        await context.queryClient.invalidateQueries({queryKey: activityKeys.detail(session.context, planId)});
        await flushPromises();
        const restoredReview = new DOMWrapper(document.body).findAll('button')
            .find(control => control.text().trim() === context.messages.value.t('draft.review'));
        expect(restoredReview).toBeDefined();
        expect(restoredReview!.attributes('disabled')).toBeUndefined();
        await restoredReview!.trigger('click');
        await flushPromises();
        expect(title.value).toBe('Keep my unfinished title');
        expect(text.value).toBe('Keep my unfinished instructions');
        expect(document.querySelector<HTMLButtonElement>('[type="submit"][form="textFieldForm"]')!.disabled).toBe(false);
        expect(request.mock.calls.every(([value]) => (value as Request).method === 'GET')).toBe(true);
    });

    it('retains the failed role-creation suggestion focus without marking slot Save pending or changing its styling', async () => {
        let settle!: TestValueConsumer<Response>;
        const {wrapper, request, context} = await mounted(ActivityPage, async input => {
            if (input.method === 'GET') return json(view);
            return new Promise<Response>(resolve => { settle = resolve; });
        });
        await wrapper.get('[data-slot-edit]').trigger('click');
        await flushPromises();
        const search = document.querySelector<HTMLInputElement>('#slotEditorRoleInput')!;
        search.value = 'x'.repeat(256);
        search.dispatchEvent(new Event('input', {bubbles: true}));
        await flushPromises();

        // Let Vue Test Utils deliver the gesture immediately after the new
        // suggestion renders. Its timestamp handling keeps both listeners active.
        const dialog = new DOMWrapper(document.body);
        const overlongSuggestion = dialog.get<HTMLButtonElement>('#slotEditorRoleSuggestions button');
        expect(overlongSuggestion.element.disabled).toBe(false);
        await overlongSuggestion.trigger('click');
        await flushPromises();
        const feedback = document.querySelector('.alert-danger')!;
        expect(feedback.textContent).toContain('Role: Use no more than 255 characters.');
        expect(feedback.classList.contains('frontend-notification')).toBe(true);
        expect(document.querySelector('#slotEditorRoleInput')).toBe(search);
        expect(search.value).toBe('x'.repeat(256));
        expect(document.querySelector('#slotEditorForm')).not.toBeNull();
        expect(request.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
        context.locale.value = 'de'; await flushPromises();
        expect(feedback.textContent).toContain('Gib höchstens 255 Zeichen ein.');
        expect(search.value).toBe('x'.repeat(256));
        context.locale.value = 'en'; await flushPromises();
        search.value = 'New role';
        search.dispatchEvent(new Event('input', {bubbles: true}));
        await flushPromises();
        const suggestion = dialog.get<HTMLButtonElement>('#slotEditorRoleSuggestions button');
        const create = suggestion.element;
        const save = document.querySelector<HTMLButtonElement>('#slotEditorSave')!;
        create.focus();
        expect(create.disabled).toBe(false);
        await suggestion.trigger('click');
        await flushPromises();
        expect(create.disabled).toBe(true);
        expect(create.getAttribute('aria-busy')).toBe('true');
        expect(create.classList.contains('list-group-item-action')).toBe(true);
        expect(create.classList.contains('btn')).toBe(false);
        expect(create.querySelector('.spinner-border')).not.toBeNull();
        expect(save.disabled).toBe(true);
        expect(save.getAttribute('aria-busy')).toBe('false');
        expect(save.querySelector('.spinner-border')).toBeNull();

        // happy-dom does not perform Chromium's native disabled-button blur.
        // Simulate that boundary here; integrated Reload E2E verifies the real
        // browser mechanics against the built backend and persisted data.
        document.body.tabIndex = -1;
        document.body.focus();
        document.body.removeAttribute('tabindex');
        expect(document.activeElement).toBe(document.body);
        settle(new Response(JSON.stringify({type: 'about:blank', title: 'Validation failed', status: 400,
            detail: 'Role creation was rejected.', requestId: 'fixture', code: 'VALIDATION_FAILED',
            messageKey: 'api:errors.VALIDATION_FAILED', params: {}}),
            {status: 400, headers: {'Content-Type': 'application/problem+json', 'X-Surveyor-Context': session.context}}));
        await flushPromises();
        expect(create.isConnected).toBe(true);
        expect(create.disabled).toBe(false);
        expect(create.getAttribute('aria-busy')).toBe('false');
        expect(document.activeElement).toBe(create);
        expect(search.value).toBe('New role');
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'POST')).toHaveLength(1);
    });

    it('presents shared-text command feedback once and preserves its expiry when reopening the editor', async () => {
        vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
        vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'Date']});
        const {wrapper, context, request} = await mounted(ActivityPage, async captured =>
            captured.method === 'GET' ? json(view) : json({changed: true}));
        const add = wrapper.findAll('button').find(button => button.text() === context.messages.value.t('activity.addTextField'))!;
        await add.trigger('click');
        await flushPromises();
        const title = document.querySelector<HTMLInputElement>('#textFieldTitle')!;
        const text = document.querySelector<HTMLTextAreaElement>('#textFieldText')!;
        title.value = '   '; title.dispatchEvent(new Event('input', {bubbles: true}));
        text.value = 'Keep these instructions exactly.'; text.dispatchEvent(new Event('input', {bubbles: true}));
        document.querySelector<HTMLFormElement>('#textFieldForm')!.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
        await flushPromises();
        const feedback = document.querySelector('.alert-danger')!;
        expect(feedback.textContent).toContain('Title: Enter at least one non-space character.');
        expect(document.querySelectorAll('.alert-danger')).toHaveLength(1);
        expect(feedback.classList.contains('frontend-notification')).toBe(true);
        expect(title.value).toBe('   '); expect(text.value).toBe('Keep these instructions exactly.');
        expect(document.querySelector('#textFieldTitle')).toBe(title);
        expect(request.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
        title.value = 'Group announcements';
        title.dispatchEvent(new Event('input', {bubbles: true}));
        document.querySelector<HTMLFormElement>('#textFieldForm')!.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
        await flushPromises();
        expect(document.querySelector('#textFieldForm')).toBeNull();
        const success = document.querySelector('.alert-success')!;
        expect(success.textContent?.trim()).toBe(context.messages.value.t('activity.textCreated'));
        expect(document.querySelectorAll('.alert-success')).toHaveLength(1);

        await vi.advanceTimersByTimeAsync(6000);
        await add.trigger('click');
        await flushPromises();
        expect(document.querySelector('.alert-success')).toBe(success);
        expect(document.querySelectorAll('.alert-success')).toHaveLength(1);
        await vi.advanceTimersByTimeAsync(4001);
        await flushPromises();
        expect(document.querySelector('.alert-success')).toBeNull();
        expect(document.querySelector('#textFieldForm')).not.toBeNull();
        expect(request.mock.calls.filter(([captured]) => (captured as Request).method === 'POST')).toHaveLength(1);
    });

    it('defaults a one-day calendar and retains outside-range slot drafts during date recovery', async () => {
        vi.stubEnv('TZ', 'America/Los_Angeles');
        const {wrapper, context, request} = await mounted(ActivityCreatePage, async request => {
            return new URL(request.url).pathname.endsWith('/events') ? json({items: [], nextCursor: null, previousCursor: null})
                : json({entry: {kind: 'render'}, context: definitions, selectedEvent: null});
        }, '/activity/create');
        await wrapper.get('#startDate').setValue('2027-03-27');
        await flushPromises();
        expect(wrapper.get<HTMLInputElement>('#endDate').element.value).toBe('2027-03-27');
        expect(wrapper.findAll('.add-slot')).toHaveLength(1);
        await wrapper.get('#endDate').setValue('2027-03-30');
        await flushPromises();
        await wrapper.findAll('.add-slot')[1]!.trigger('click');
        const tables = wrapper.findAll('#slotArea table');
        expect(tables).toHaveLength(2);
        expect(tables[0].findAll('th').map(cell => cell.text())).toEqual(['Sat3/27/2027', 'Sun3/28/2027']);
        expect(tables[1].findAll('th').map(cell => cell.text())).toEqual(['Mon3/29/2027', 'Tue3/30/2027']);
        expect(wrapper.get<HTMLInputElement>('#startDate').element.value).toBe('2027-03-27');
        expect(wrapper.get<HTMLInputElement>('#endDate').element.value).toBe('2027-03-30');
        const fields = wrapper.findAll<HTMLInputElement>('.slot input');
        const values = ['Retained Sunday draft', 'Bring a lantern', '19:30', '20:45', '3'];
        const labels = ['packing.title', 'packing.description', 'activity.startTime', 'activity.endTime', 'activity.maxParticipants'] as const;
        for (const [index, field] of fields.entries()) await field.setValue(values[index]);

        // Visible shared labels identify every control, including time/number
        // inputs whose placeholders cannot explain their purpose to a reader.
        // Translation changes those labels without remounting or reinterpreting
        // the same local text/time/lexical-number values.
        for (const locale of ['en', 'de'] as const) {
            context.locale.value = locale;
            await flushPromises();
            const current = wrapper.findAll<HTMLInputElement>('.slot input');
            expect(current).toHaveLength(labels.length);
            for (const [index, field] of current.entries()) {
                expect(field.element).toBe(fields[index]!.element);
                expect(field.element.value).toBe(values[index]);
                expect(field.element.labels).toHaveLength(1);
                const label = field.element.labels![0]!;
                expect(label.control).toBe(field.element);
                expect(label.textContent?.trim()).toBe(context.messages.value.t(labels[index]!) + (index === 0 ? ' *' : ''));
                expect(label.classList.contains('visually-hidden')).toBe(false);
            }
            expect(wrapper.get('.slot button').attributes('aria-label')).toBe(context.messages.value.t('packing.removeRow'));
        }
        expect(fields[0]!.element.required).toBe(true);
        expect(fields.slice(2, 4).map(field => field.element.type)).toEqual(['time', 'time']);
        expect(fields[4]!.element.min).toBe('1');
        await wrapper.get('#endDate').setValue('2027-03-27');
        await flushPromises();
        expect(wrapper.find('.slot').exists()).toBe(false);
        await wrapper.get('#endDate').setValue('2027-03-30');
        await flushPromises();
        expect(wrapper.findAll<HTMLInputElement>('.slot input').map(field => field.element.value)).toEqual(values);
        await wrapper.get('#endDate').setValue('2027-03-26');
        await flushPromises();
        expect(wrapper.get<HTMLInputElement>('#endDate').element.validity.customError).toBe(true);
        expect(wrapper.findAll('.add-slot')).toHaveLength(4);
        expect(request.mock.calls.every(([value]) => (value as Request).method === 'GET')).toBe(true);
    });

    it.each([
        {field: 'slot-title', value: '   ', label: '6/2/2030, Slot 1 — Title', reason: 'Enter a value.'},
    ])('explains rejected Activity creation $field with its visible day/slot and retains drafts and image', async ({field, value, label, reason}) => {
        const {wrapper, context, request} = await mounted(ActivityCreatePage, async request => {
            return new URL(request.url).pathname.endsWith('/events') ? json({items: [], nextCursor: null, previousCursor: null})
                : json({entry: {kind: 'render'}, context: definitions, selectedEvent: null});
        }, '/activity/create');
        await wrapper.get('#title').setValue('Weekend duties');
        await wrapper.get('#startDate').setValue('2030-06-01');
        await wrapper.get('#endDate').setValue('2030-06-02');
        await flushPromises();

        // The flattened payload contains another day's slot first. Diagnostics
        // must identify the second day's first visible slot, not global row two.
        await wrapper.findAll('.add-slot')[0]!.trigger('click');
        await wrapper.findAll('.add-slot')[1]!.trigger('click');
        const slotInputs = wrapper.findAll('.slot input');
        await slotInputs[0]!.setValue('Breakfast');
        await slotInputs[5]!.setValue('Lunch');
        const control = wrapper.findAll<HTMLInputElement>('.slot input')[5]!;
        await control.setValue(value);
        const retained = control.element;
        const chooser = wrapper.get<HTMLInputElement>('#create-header').element;
        const file = new File(['header'], 'duties.png', {type: 'image/png'});
        Object.defineProperty(chooser, 'files', {configurable: true, value: [file]});
        chooser.dispatchEvent(new Event('change', {bubbles: true}));
        retained.focus();
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        const feedback = wrapper.get('.alert-danger');
        expect(feedback.text()).toBe(label + ': ' + reason);
        expect(feedback.classes()).toContain('frontend-notification');
        expect(retained.isConnected).toBe(true);
        expect(retained.value).toBe(value);
        expect(document.activeElement).toBe(retained);
        expect(chooser.files?.[0]).toBe(file);
        expect(request.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
        context.locale.value = 'de';
        await flushPromises();
        expect(feedback.text()).not.toBe(label + ': ' + reason);
        if (field.startsWith('slot-')) expect(feedback.text()).toContain('2.6.2030, Aktivität 1');
        expect(retained.value).toBe(value);
        expect(chooser.files?.[0]).toBe(file);
    });

    it('freezes injected root fields while the shared creation command is pending', async () => {
        let settle: (TestValueConsumer<Response>) | undefined;
        const {wrapper} = await mounted(ActivityCreatePage, async request => {
            if (request.method === 'POST') return new Promise<Response>(resolve => { settle = resolve; });
            return new URL(request.url).pathname.endsWith('/events') ? json({items: [], nextCursor: null, previousCursor: null})
                : json({entry: {kind: 'render'}, context: definitions, selectedEvent: null});
        }, '/activity/create');
        await wrapper.get('#title').setValue('Pending creation');
        await wrapper.get('#startDate').setValue('2030-06-01');
        await flushPromises();
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        expect(settle).toBeDefined();
        for (const id of ['title', 'startDate', 'endDate']) expect(wrapper.get('#' + id).attributes('disabled')).toBeDefined();

        // Pending presentation keeps each date input's real visible label;
        // the copied document POST names never identify these Vue controls.
        for (const [id, label] of [['startDate', 'Start date *'], ['endDate', 'End date *']]) {
            const control = wrapper.get<HTMLInputElement>('#' + id).element;
            expect(control.labels).toHaveLength(1);
            expect(control.labels![0]!.textContent?.trim()).toBe(label);
            expect(control.labels![0]!.control).toBe(control);
        }
        expect(wrapper.get('#create-description').attributes('name')).toBe('description');
        expect(wrapper.get('#create-header').attributes('name')).toBe('headerImg');
        settle!(json({id: otherId}, 201));
        await flushPromises();
    });

    it('renders read-only progress with native emphasis and filters admitted participant status locally', async () => {
        const person: ActivityParticipantContract = {participantKey: otherId, name: 'Alex Participant', count: 1,
            assignedShifts: 1, roles: ['default', 'Kitchen lead'], roleIds: ['1'], requiredShifts: 2, remainingShifts: 1,
            source: 'duration', attendanceDays: 2, attendance: {arrivalDate: '2030-06-01', departureDate: '2030-06-02'}, assignmentMode: 'REQUIRED'};
        const {wrapper, request} = await mounted(ActivityPage, async () => json({...view, assignmentMode: 'REQUIRED',
            requirementProgress: {assignedShifts: 1, requiredShifts: 2, remainingShifts: 1, complete: false},
            participants: [person, {...person, participantKey: planId, name: 'Sam Volunteer', assignedShifts: 0, requiredShifts: 0, remainingShifts: 0}]}));

        // Native strong margins supply visual separation without literal spaces
        // in these text nodes; preserve both emphasis and measured presentation.
        expect(wrapper.get('#my-requirement-progress').text()).toContain('You participate in1 of 2required slots.Take 1 more.');
        expect(wrapper.get('#my-requirement-progress').findAll('strong').map(element => element.text())).toEqual(['1 of 2', 'Take 1 more.']);

        // Read-only progress stays in content with its original warning styling;
        // sharing the notice shell must not turn it into dismissible feedback.
        const progress = wrapper.get('#my-requirement-progress');
        expect(progress.classes()).toEqual(expect.arrayContaining(['status-notice', 'alert-warning', 'mb-3']));
        expect(progress.attributes('role')).toBeUndefined();
        expect(progress.find('.btn-close').exists()).toBe(false);
        expect(progress.classes()).not.toContain('frontend-notification');
        await wrapper.findAll('[role="tab"]').find(button => button.text() === 'Participants')!.trigger('click');
        expect(wrapper.get('#participant-status-overview').text()).toContain('2030-06-01 – 2030-06-02');
        await wrapper.get('[data-participant-filter="needs-more"]').trigger('click');
        expect(wrapper.findAll('[data-participant-row]').map(row => row.text())).toHaveLength(1);
        await wrapper.get('[data-participant-search]').setValue('Sam');
        expect(wrapper.text()).toContain('No participants match the current search and filter.');
        expect(request.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
    });

    it('localizes explicit participant fallbacks and searches the displayed name while preserving literal names', async () => {
        vi.stubEnv('TZ', 'America/Los_Angeles');
        const person: ActivityParticipantContract = {participantKey: otherId, name: 'Participant', nameIsFallback: true,
            count: 0, assignedShifts: 0, requiredShifts: 2, remainingShifts: 2, source: 'general', roles: ['Kitchen lead'], roleIds: ['1'],
            attendanceDays: 2, attendance: null, assignmentMode: 'REQUIRED'};
        const {wrapper, context, request} = await mounted(ActivityPage, async () => json({...view, assignmentMode: 'REQUIRED', participants: [person,
                {...person, participantKey: planId, nameIsFallback: false, source: 'role'},
                {...person, participantKey: slotId, name: 'Profile #' + otherId, nameIsFallback: false, source: 'override'}]}));
        const header = wrapper.get('th[data-date="2030-06-01"]');
        expect(header.get('.day').text()).toBe('Sat'); expect(header.get('.date').text()).toBe('6/1/2030');
        await wrapper.findAll('[role="tab"]').find(button => button.text() === 'Participants')!.trigger('click');
        expect(wrapper.findAll('.participant-status-person strong').map(node => node.text()))
            .toEqual(['Participant', 'Participant', 'Profile #' + otherId]);
        const search = wrapper.get<HTMLInputElement>('[data-participant-search]');
        expect(search.attributes('aria-label')).toBe(context.messages.value.t('activity.participantSearch'));
        expect(wrapper.findAll('.badge.text-uppercase').map(node => node.text())).toEqual(['general', 'role', 'override']);
        context.locale.value = 'de';
        await flushPromises();
        expect(wrapper.findAll('.participant-status-person strong').map(node => node.text()))
            .toEqual(['Person', 'Participant', 'Profile #' + otherId]);
        expect(wrapper.get('th[data-date="2030-06-01"]').element).toBe(header.element);
        expect(header.get('.day').text()).toBe('Sa'); expect(header.get('.date').text()).toBe('1.6.2030');
        expect(wrapper.get('[data-participant-search]').element).toBe(search.element);
        expect(search.attributes('aria-label')).toBe(context.messages.value.t('activity.participantSearch'));
        expect(wrapper.findAll('.badge.text-uppercase').map(node => node.text())).toEqual(['allgemein', 'Rolle', 'individuell']);
        expect(wrapper.get('[data-participant-row]').attributes('data-participant-state')).toBe('unstarted');
        expect(wrapper.text()).toContain('Kitchen lead');
        await wrapper.get('[data-participant-search]').setValue('Person');
        expect(wrapper.findAll('[data-participant-row]')).toHaveLength(1);
        expect(wrapper.get('[data-participant-row]').attributes('data-participant-key')).toBe(otherId);
        expect(request.mock.calls.every(([value]) => (value as Request).method === 'GET')).toBe(true);
    });

    it('delegates a view-only shared text pencil to the inline textarea and preserves its token', async () => {
        let submitted: unknown;
        let token: string | null = null;
        const {wrapper} = await mounted(ActivityPage, async request => {
            if (request.method === 'GET') return json({...view, textFields: [{id: otherId, title: 'Notes', text: 'Original notes',
                    editToken: '"text-original"', capabilities: {edit: true, editText: true, editTitle: false, delete: false}}]});
            token = request.headers.get('If-Match');
            submitted = await request.json();
            return json({changed: true});
        });
        await wrapper.get('.text-field-edit').trigger('click');
        await flushPromises();
        expect(document.querySelector('#textFieldForm')).toBeNull();
        const textarea = wrapper.get('.text-field-content textarea');
        await textarea.setValue('Updated shared notes');
        await textarea.trigger('keydown', {key: 'Enter', ctrlKey: true});
        await flushPromises();
        expect(submitted).toEqual({text: 'Updated shared notes'});
        expect(token).toBe('"text-original"');
    });

    it('copies dated slots through shared creation without copying assignments or source identity', async () => {
        let submitted: NormalizedActivityCreateInputContract | undefined;
        const {wrapper, router} = await mounted(ActivityCreatePage, async request => {
            const path = new URL(request.url).pathname;
            if (path.endsWith('/duplicate')) return json({title: 'Copied duties', description: 'Copied description', eventId: null,
                startDate: view.startDate, endDate: view.endDate, slots: [{id: slotId, day: slot.day, position: 0, title: slot.title,
                    description: slot.description, startTime: slot.startTime, endTime: slot.endTime, maxAssignees: 2}],
                selectedEvent: null, formContext: definitions});
            if (path.endsWith('/create-entry')) return json({entry: {kind: 'render'}, context: definitions, selectedEvent: null});
            if (path.endsWith('/events')) return json({items: [], nextCursor: null, previousCursor: null});
            const form = await request.formData();
            submitted = JSON.parse(String(form.get('data')));
            return json({id: otherId}, 201);
        }, `/activity/${planId}/duplicate`);
        await vi.waitFor(() => expect(wrapper.find('#title').exists()).toBe(true));
        expect(wrapper.get<HTMLInputElement>('#title').element.value).toBe('Copied duties');
        expect(wrapper.get<HTMLInputElement>('.slot input').element.value).toBe('Breakfast help');
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        expect(submitted).toMatchObject({title: 'Copied duties', startDate: view.startDate, endDate: view.endDate,
            slots: [{title: 'Breakfast help', position: 0, day: slot.day, maxAssignees: 2}]});
        expect(submitted).not.toHaveProperty('assignments');
        expect(router.currentRoute.value.path).toBe('/activity/' + otherId);
    });
});
