// @vitest-environment happy-dom

/** Exercise Rules requirements through real draft, coverage, query and parent-page consumers.
 * Controlled HTTP/paging failures expose retained-page leases, dirty reconciliation and explicit override
 * removal; local analysis and acknowledged UI state establish neither saved database values nor new grants. */

import type {
    ActivityRequirementsContract,
    ActivityRequirementsInputContract,
    ActivityViewContract,
    SessionViewContract,
} from '../../src/types/shared/ApiSchemas';
import type {TestValueFactory, TestValueCallback, TestValueConsumer} from '../../src/types/tests/TestTypes';
import type {TestSessionProof} from '../../src/types/tests/TestIdentityTypes';

import type {FrontendContext} from '../../src/types/browser/FrontendUiTypes';
import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {mount} from '@vue/test-utils';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import {defineComponent, type Component} from 'vue';
import {createMemoryHistory, createRouter} from 'vue-router';
import {VueQueryPlugin} from '@tanstack/vue-query';
import I18NextVue from 'i18next-vue';
import {createFrontendContext, observeInitialDocument, frontendContextKey} from '../../src/frontend/app/context';
import {activityKeys} from '../../src/frontend/app/queries/queryKeys';
import {ApiFailure} from '../../src/frontend/app/transport/errors';
import ActivityRequirements from '../../src/frontend/features/activity/requirements/ActivityRequirements.vue';
import ActivityPage from '../../src/frontend/features/activity/ActivityPage.vue';
import * as requirementDraft from '../../src/frontend/features/activity/requirements/requirements';

const planId = '11111111-1111-4111-8111-111111111111';
const profileId = '22222222-2222-4222-8222-222222222222';
const outsideId = '33333333-3333-4333-8333-333333333333';
const session: SessionViewContract & TestSessionProof = {
    kind: 'account', context: 'activity-requirement-context-123456', csrfToken: 'activity-requirement-csrf-123456', locale: 'en',
    deployment: {buildId: 'fixture', apiCompatibility}, activeProfile: {id: profileId, name: 'Alex'},
    profiles: [{id: profileId, name: 'Alex'}], loginUrl: '/users/login', logoutUrl: '/users/logout',
    shell: {version: 'test', imprintUrl: '/imprint', privacyPolicyUrl: '/privacy', localLoginEnabled: true, oidcEnabled: false, oidcName: 'SSO'},
};

/** One admitted linked-event settings projection; no ORM or native frontend is imported. */
function configuration(): ActivityRequirementsContract {
    return {
        plan: {id: planId, assignmentMode: 'REQUIRED', generalRequiredShifts: 2, roundingMode: 'CEIL', bindingDeadline: null,
            startDate: '2030-06-01', endDate: '2030-06-02', allowOverfillAfterFull: false, allowExternalAssignees: false,
            allowArrivalDayEvening: true, allowDepartureDayMorning: true},
        roleRequirements: [], stayRequirements: [{stayDays: 1, requiredShifts: 1}, {stayDays: 2, requiredShifts: 2}], overrides: [],
        allRoles: [{id: '7', title: 'Kitchen lead', description: null}],
        participants: [{participantKey: 'profile:' + profileId, name: 'Alex', roleIds: ['7'], roles: ['Kitchen lead'], requiredShifts: 2,
            assignedShifts: 0, remainingShifts: 2, source: 'general', attendanceDays: 2, attendance: {arrivalDate: null, departureDate: null}, assignmentMode: 'REQUIRED'}],
        capacitySummary: {availableSlots: 2, requiredSlots: 2, difference: 0, configurationComplete: true},
        calculationContext: {participants: [{profileId, name: 'Alex', roleIds: ['7'], arrivalDate: null, departureDate: null}],
            assignedShiftCounts: {['profile:' + profileId]: 0}, slots: [{id: planId, day: '2030-06-01', startTime: null, endTime: null, maxAssignees: 2, roles: []}]},
        overrideTargets: [{key: 'profile:' + profileId, profileId, label: 'Alex', arrivalDate: null, departureDate: null}],
    };
}

/** Admit the real Rules child through its production schedule parent. Both
 * projections describe the same fixture participants, dates and slot capacity. */
function linkedPlan(config: ActivityRequirementsContract): ActivityViewContract {

    // Recommendations stay outside this requirement-form journey; entering the
    // parent must perform only its detail and independent requirement GETs.
    return {
        entityType: 'activity', id: planId, title: 'Camp duties', description: null,
        startDate: config.plan.startDate, endDate: config.plan.endDate,
        headerUrl: null, headerVersion: null, currentEventId: outsideId, currentEventUrl: null,
        archived: false, inheritedArchived: false, assignmentMode: config.plan.assignmentMode,
        canSelfAssign: true, allowOverfillAfterFull: config.plan.allowOverfillAfterFull,
        bindingDeadline: config.plan.bindingDeadline, requirementProgress: null,
        weeks: [{start: '2030-05-27', days: [config.plan.startDate, config.plan.endDate]}],
        slots: config.calculationContext.slots.map(slot => ({...slot, position: 0, title: 'Kitchen duties', description: null,
            assignedCount: 0, selfAssigned: false, selfRoles: [], roles: [], assignees: [], editToken: '"fixture"',
            capabilities: {editTitle: true, editDescription: true, editMeta: true, editCapacity: true, editRoles: true,
                manageAssignments: true, remove: true, inlineMetadataAdmission: true}})),
        allRoles: config.allRoles, textFields: [], participants: config.participants.map(person => ({...person, name: person.name ?? '', count: 0})),
        counters: {participants: config.participants.length, open: config.capacitySummary.availableSlots, empty: config.calculationContext.slots.length},
        orderToken: '"fixture"',
        capabilities: {editTitle: true, editDescription: true, editDates: true, addSlot: true, reorderSlots: true,
            manageSettings: false, manageRequirements: true, manageRecommendations: false, exportSchedule: true,
            duplicate: true, remove: true, roleCreationAdmission: true, rulesWorkspace: true},
    };
}
const cleanups: Array<TestValueFactory<Promise<void>>> = [];
afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) await cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
});

/** Encode a controlled same-actor JSON/status result while retaining the generated response boundary. */
function json(value: unknown, status = 200): Response {
    return new Response(JSON.stringify(value), {status, headers: {'Content-Type': 'application/json', 'X-Surveyor-Context': session.context}});
}

/** Mount Rules directly or through its actual Activity parent against the supplied HTTP handler.
 * Optional preparation configures this fixture's context before mount; await the selected readiness marker.
 * Registered teardown unmounts before stopping document observation and canceling/clearing local queries. */
async function mounted(handler: TestValueCallback<Request, Promise<Response>>, component: Component = ActivityRequirements,
    readySelector = '#requirementForm', prepare?: TestValueConsumer<FrontendContext>) {
    const request = vi.fn((input: RequestInfo | URL) => handler(input as Request));
    const context = createFrontendContext({session}, true, request);
    context.hydrated.value = true;
    prepare?.(context);
    const router = createRouter({history: createMemoryHistory(), routes: [
            {path: '/activity/:planId', component, props: component === ActivityRequirements},
            {path: '/', component: defineComponent({template: '<p>Overview</p>'})},
        ]});
    await router.push('/activity/' + planId);
    const stopInitial = observeInitialDocument(context, router);
    const root = mount(defineComponent({template: '<RouterView />'}), {attachTo: document.body, global: {
            plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}], [I18NextVue, {i18next: context.i18next}]],
            provide: {[frontendContextKey as symbol]: context},
        }});
    cleanups.push(async () => { root.unmount(); stopInitial(); await context.queryClient.cancelQueries(); context.queryClient.clear(); });
    await flushPromises();
    await vi.waitFor(() => expect(root.find(readySelector).exists()).toBe(true));
    await flushPromises();
    return {root, wrapper: root.findComponent(ActivityRequirements), context, request, router};
}

describe('Activity requirements production frontend', () => {
    it('retains the actual prior page through cache GC and releases it on explicit eviction', async () => {
        const saved = configuration();
        const {root, context, request} = await mounted(readPage, ActivityRequirements, '[data-requirement-readonly]');
        const previousKey = activityKeys.requirements(session.context, planId);
        const snapshot = context.queryClient.getQueryData(previousKey);
        context.queryClient.setQueryDefaults(previousKey, {retry: false});
        await root.findAll('button').find(button => button.text() === 'Next page')!.trigger('click');
        await flushPromises();
        expect(root.find('[data-requirement-readonly]').exists()).toBe(true);

        // A replacement failure may outlast inactive GC. The retained Query is
        // still registered and has a disabled lease, without starting more GETs.
        context.visible.value = false;
        await flushPromises();
        const reads = request.mock.calls.length;
        vi.useFakeTimers();
        await vi.advanceTimersByTimeAsync(61_000);
        expect(context.queryClient.getQueryData(previousKey)).toBe(snapshot);
        expect(root.find('[data-requirement-readonly]').exists()).toBe(true);
        expect(request).toHaveBeenCalledTimes(reads);

        // Explicit retirement owns the snapshot lifetime, even while the new
        // page is idle after failure. A detached DTO cannot revive that table.
        context.queryClient.removeQueries({queryKey: previousKey, exact: true});
        await flushPromises();
        expect(context.queryClient.getQueryData(previousKey)).toBeUndefined();
        expect(root.find('[data-requirement-readonly]').exists()).toBe(false);

        /** Supply only the first bounded page and fail later reads so the real retained-query lease,
         * rather than a replacement DTO, owns the visible prior-page table. */
        async function readPage(input: Request): Promise<Response> {
            if (Number(new URL(input.url).searchParams.get('page')) > 1) throw new TypeError('Temporary page failure');
            return json({...saved, paging: {readOnly: true, section: 'stays', page: 1, pages: 2,
                    total: 105, pageSize: 100, maxDurationDays: 366}});
        }
    });

    it('retires a pending page placeholder on eviction and accepts only its fresh replacement', async () => {
        const saved = configuration();
        let complete!: TestValueConsumer<Response>;
        const nextPage = new Promise<Response>(resolve => { complete = resolve; });
        const fresh = {...saved, stayRequirements: [{stayDays: 101, requiredShifts: 3}],
            paging: {readOnly: true, section: 'stays', page: 2, pages: 2, total: 105, pageSize: 100, maxDurationDays: 366}};
        const {root, context, request} = await mounted(async input => Number(new URL(input.url).searchParams.get('page')) > 1
            ? nextPage : json({...saved, paging: {...fresh.paging, page: 1}}), ActivityRequirements, '[data-requirement-readonly]');
        try {
            await root.findAll('button').find(button => button.text() === 'Next page')!.trigger('click');
            await flushPromises();
            expect(request).toHaveBeenCalledTimes(2);
            expect(root.find('[data-requirement-readonly]').exists()).toBe(true);
            context.queryClient.removeQueries({queryKey: activityKeys.requirements(session.context, planId), exact: true});
            await flushPromises();
            expect(root.find('[data-requirement-readonly]').exists()).toBe(false);
            complete(json(fresh));
            await flushPromises();
            expect(root.get('[data-requirement-readonly] tbody').text()).toContain('101');
            expect(root.findAll('[data-requirement-readonly] tbody tr')).toHaveLength(1);
        } finally { complete(json(fresh)); }
    });

    it.each(['denial', 'resource'] as const)(
        'releases the registered prior-page lease after %s retirement', async retirement => {
            const saved = configuration();
            const {root, context, router} = await mounted(readPage, ActivityRequirements, '[data-requirement-readonly]');
            const previousKey = activityKeys.requirements(session.context, planId);
            const previous = context.queryClient.getQueryCache().find({queryKey: previousKey, exact: true})!;
            context.queryClient.setQueryDefaults(previousKey, {retry: false});
            await root.findAll('button').find(button => button.text() === 'Next page')!.trigger('click');
            await flushPromises();
            expect(root.find('[data-requirement-readonly]').exists()).toBe(true);
            expect(previous.getObserversCount()).toBe(1);

            // Exercise real cache-state and mounted scope transitions. These
            // fixture changes never replace the production retention owner.
            if (retirement === 'denial') previous.setState({error: new ApiFailure(403, null, null, 'Denied', true), status: 'error'});
            if (retirement === 'resource') await router.push('/activity/' + outsideId);
            await flushPromises();
            expect(root.find('[data-requirement-readonly]').exists()).toBe(false);
            expect(previous.getObserversCount()).toBe(0);

            /** Keep the original resource's first page readable; later pages/resources fail so actual
             * cache denial or route retirement must release its registered observer lease. */
            async function readPage(input: Request): Promise<Response> {
                const url = new URL(input.url);
                if (Number(url.searchParams.get('page')) > 1 || !url.pathname.includes(planId)) throw new TypeError('Temporary page failure');
                return json({...saved, paging: {readOnly: true, section: 'stays', page: 1, pages: 2,
                        total: 105, pageSize: 100, maxDurationDays: 366}});
            }
        },
    );

    it('reads only requested 100-row pages and never creates an oversized editable duration table', async () => {

        // Observe the real allocation boundary without substituting its result.
        // Hidden DOM alone cannot prove that a huge draft was never allocated.
        const allocation = vi.spyOn(requirementDraft, 'createRequirementDraft');
        const saved = configuration();
        saved.plan.startDate = '1000-01-01';
        saved.plan.endDate = '9999-12-31';
        const {root, request} = await mounted(async input => {
            const page = Number(new URL(input.url).searchParams.get('page') ?? 1);
            return json({...saved, paging: {readOnly: true, section: 'stays', page, pages: 2, total: 105, pageSize: 100, maxDurationDays: 366},
                stayRequirements: Array.from({length: page === 1 ? 100 : 5}, (_, index) => ({stayDays: (page - 1) * 100 + index + 1, requiredShifts: 2}))});
        }, ActivityRequirements, '[data-requirement-readonly]');
        expect(root.findAll('[data-requirement-readonly] tbody tr')).toHaveLength(100);
        expect(root.find('#stayRequirementList').exists()).toBe(false);
        expect(root.get<HTMLButtonElement>('[data-requirements-save]').element.disabled).toBe(true);
        await root.get('[data-requirements-refresh]').trigger('click');
        await flushPromises();
        expect(root.find('#stayRequirementList').exists()).toBe(false);
        expect(root.findAll('[data-requirement-readonly] tbody tr')).toHaveLength(100);
        await root.findAll('button').find(button => button.text() === 'Next page')!.trigger('click');
        await flushPromises();
        expect(root.findAll('[data-requirement-readonly] tbody tr')).toHaveLength(5);
        expect(request.mock.calls.map(([value]) => new URL((value as Request).url).searchParams.get('page'))).toContain('2');
        expect(request.mock.calls.some(([value]) => (value as Request).method !== 'GET')).toBe(false);
        expect(allocation).not.toHaveBeenCalled();
    });

    it('retains a dirty requirement draft while a changed duration policy suspends editing', async () => {
        const saved = configuration();
        let oversized = false;
        const {root, context} = await mounted(async () => json(oversized ? {...saved,
            plan: {...saved.plan, startDate: '1000-01-01', endDate: '9999-12-31'},
            paging: {readOnly: true, section: 'stays', page: 1, pages: 1, total: 2, pageSize: 100, maxDurationDays: 366}} : saved));
        await root.get<HTMLInputElement>('#requiredShifts').setValue('8');
        oversized = true;
        await context.queryClient.invalidateQueries({queryKey: activityKeys.requirements(session.context, planId)});
        await flushPromises();
        expect(root.find('[data-requirement-readonly]').exists()).toBe(true);
        expect(root.find('#requirementForm').exists()).toBe(false);
        oversized = false;
        await context.queryClient.invalidateQueries({queryKey: activityKeys.requirements(session.context, planId)});
        await flushPromises();
        expect(root.get<HTMLInputElement>('#requiredShifts').element.value).toBe('8');
    });

    it.each(['fresh', 'stale'] as const)('restores saved requirement controls and coverage on %s cached plan re-entry',
        async function restoreCachedRequirements(cacheState) {
            const saved = configuration();
            const view = linkedPlan(saved);
            let requirementReads = 0;
            const {root, router, context, request} = await mounted(readPlan, ActivityPage);
            const key = activityKeys.requirements(session.context, planId);
            const cached = context.queryClient.getQueryData(key);

            /** Keep real generated decoding and cache structural sharing; only
             * HTTP delivery is substituted for this client's two projections. */
            async function readPlan(request: Request): Promise<Response> {
                if (new URL(request.url).pathname.endsWith('/requirements')) {
                    requirementReads++;
                    return json(saved);
                }
                return json(view);
            }

            // Depart through the actual router so the production parent and its
            // requirement draft are disposed while the QueryClient stays alive.
            await router.push('/');
            await flushPromises();
            if (cacheState === 'stale') {

                // A normal stale visit must also work when its successful GET
                // returns equal JSON and Query retains the original data object.
                await context.queryClient.invalidateQueries({queryKey: key, refetchType: 'none'});
            }
            await router.push('/activity/' + planId);
            await vi.waitFor(() => expect(root.find('#requirementForm').exists()).toBe(true));
            if (cacheState === 'stale') await vi.waitFor(() => expect(requirementReads).toBe(2));
            await flushPromises();

            // Restored controls belong to the same admitted Rules workspace,
            // include its saved baseline and live coverage, and require no Save.
            await root.get('#activity-rules-tab').trigger('click');
            expect(root.get('#requirementForm').isVisible()).toBe(true);
            expect(root.get<HTMLSelectElement>('#assignmentMode').element.value).toBe('REQUIRED');
            expect(root.get<HTMLInputElement>('#requiredShifts').element.value).toBe('2');
            expect(root.get<HTMLInputElement>('#stayRequirement-2').element.value).toBe('2');
            expect(root.get('[data-requirements-dirty]').text()).toBe('Saved');
            expect(root.get('[data-coverage-state]').attributes('data-coverage-state')).toBe('exact');
            expect(root.get('#requirement-participant-status').text()).toContain('Alex');
            expect(root.get('[data-requirements-save]').attributes('disabled')).toBeDefined();
            expect(requirementReads).toBe(cacheState === 'fresh' ? 1 : 2);
            expect(context.queryClient.getQueryData(key)).toBe(cached);
            expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
        },
    );

    it('associates role and override controls with their visible labels across languages without releasing drafts', async () => {
        const {wrapper, context, request} = await mounted(async () => json(configuration()));
        await wrapper.get('[data-add-override]').trigger('click');
        const role = wrapper.get<HTMLInputElement>('#roleRequirement-7');
        const participant = wrapper.get<HTMLSelectElement>('[data-override-target="participant"]');
        const overrideRole = wrapper.get<HTMLSelectElement>('[data-override-target="role"]');
        const required = wrapper.get<HTMLInputElement>('[data-override-target="required"]');
        await role.setValue('3');
        await participant.setValue('profile:' + profileId);
        await overrideRole.setValue('7');
        await required.setValue('0');

        // Exercise the browser's real label/control associations, including the
        // slotted controls. Translation updates wording on the same dirty nodes.
        for (const locale of ['en', 'de'] as const) {
            context.locale.value = locale;
            await flushPromises();
            const labels = [
                [role.element, 'Kitchen lead'],
                [participant.element, context.messages.value.t('activity.participant')],
                [overrideRole.element, context.messages.value.t('activity.requirements.optionalRole')],
                [required.element, context.messages.value.t('activity.requirements.requiredShifts')],
            ] as const;
            for (const [control, text] of labels) {
                expect(control.labels).toHaveLength(1);
                const label = control.labels![0]!;
                expect(label.textContent?.trim()).toBe(text);
                expect(label.control).toBe(control);
            }
            expect(wrapper.get('#roleRequirement-7').element).toBe(role.element);
            expect(wrapper.get('[data-override-target="participant"]').element).toBe(participant.element);
            expect([role.element.value, participant.element.value, overrideRole.element.value, required.element.value])
                .toEqual(['3', 'profile:' + profileId, '7', '0']);
        }
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
    });

    it('uses localized provenance in the live Rules coverage consumer', async () => {
        const config = configuration();
        config.calculationContext.participants[0].arrivalDate = '2030-06-01';
        config.calculationContext.participants[0].departureDate = '2030-06-02';
        config.calculationContext.participants[0].name = null;
        config.participants[0].name = null;
        config.overrideTargets[0].label = 'Participant';
        config.overrideTargets[0].nameIsFallback = false;
        const {wrapper, context} = await mounted(async () => json(config));
        const attendance = wrapper.findAll('#requirement-participant-status .participant-status-cell')[3]!;
        expect(attendance.text()).toContain('6/1/2030 – 6/2/2030');
        expect(attendance.text()).toContain('2 days');
        expect(wrapper.get('#requirement-participant-status .badge.text-uppercase').text()).toBe('general');
        expect(wrapper.get('#requirement-participant-status .participant-status-person strong').text()).toBe('Participant');
        await wrapper.get('[data-add-override]').trigger('click');
        context.locale.value = 'de';
        await flushPromises();
        expect(attendance.text()).toContain('1.6.2030 – 2.6.2030');
        expect(attendance.text()).toContain(context.messages.value.t('activity.dayCount', {count: 2}));
        expect(wrapper.get('#requirement-participant-status .badge.text-uppercase').text()).toBe('allgemein');
        expect(wrapper.get('#requirement-participant-status .participant-status-person strong').text()).toBe('Person');
        expect(wrapper.get('[data-override-target="participant"] option[value="profile:' + profileId + '"]').text()).toContain('Participant');
        expect(wrapper.get('[data-participant-row]').attributes('data-participant-key')).toBe('profile:' + profileId);
    });

    it('updates unsaved coverage while retaining dirty controls across background reads and cancelled departures', async () => {
        let saved = configuration();
        const {wrapper, context, router, request} = await mounted(async () => json(saved));
        await wrapper.get('#stayRequirement-2').setValue('4');
        expect(wrapper.get('[data-coverage-title]').text()).toBe('Hard slot capacity exceeded by 2');
        expect(wrapper.get('[data-requirements-dirty]').text()).toBe('Unsaved changes');
        saved = configuration();
        saved.stayRequirements[1].requiredShifts = 9;
        await context.queryClient.invalidateQueries({queryKey: activityKeys.requirements(session.context, planId)});
        await flushPromises();
        expect((wrapper.get('#stayRequirement-2').element as HTMLInputElement).value).toBe('4');
        const confirm = vi.fn(() => false);
        vi.stubGlobal('confirm', confirm);
        const reads = request.mock.calls.length;
        await wrapper.get('[data-requirements-refresh]').trigger('click');
        await router.push('/');
        expect(confirm).toHaveBeenCalledTimes(2);
        expect(router.currentRoute.value.path).toBe('/activity/' + planId);
        expect(request.mock.calls.length).toBe(reads);
        expect((wrapper.get('#stayRequirement-2').element as HTMLInputElement).value).toBe('4');
        confirm.mockReturnValue(true);
        await wrapper.get('[data-requirements-refresh]').trigger('click');
        await flushPromises();
        expect((wrapper.get('#stayRequirement-2').element as HTMLInputElement).value).toBe('9');
        expect(wrapper.get('[data-requirements-dirty]').text()).toBe('Saved');
    });

    it('explains invalid indexed stay requirements without writing or replacing the bilingual draft', async () => {
        const invalid = {selector: '#stayRequirement-2', value: '1.5'};
        const {wrapper, context, request} = await mounted(async () => json(configuration()));
        const control = wrapper.get<HTMLInputElement>(invalid.selector);
        await control.setValue(invalid.value);
        await wrapper.get('[data-requirements-save]').trigger('click');
        await flushPromises();

        for (const locale of ['en', 'de'] as const) {
            context.locale.value = locale;
            await flushPromises();
            const field = context.messages.value.t('validation.rowField', {
                        row: context.messages.value.t('activity.requirements.stays'), number: 2,
                        field: context.messages.value.t('activity.requirements.requiredShifts'),
                    });
            const reason = context.messages.value.t('validation.integer');
            expect(wrapper.get('.frontend-notification.alert-danger').text())
                .toContain(context.messages.value.t('validation.fieldError', {field, reason}));
            expect(wrapper.get(invalid.selector).element).toBe(control.element);
            expect(control.element.value).toBe(invalid.value);
            expect(wrapper.get('[data-requirements-dirty]').text())
                .toBe(context.messages.value.t('activity.requirements.unsaved'));
        }
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
    });

    it('calculates only a draft and saves zero personal overrides through the generated operation', async () => {
        let saved = configuration();
        const writes: ActivityRequirementsInputContract[] = [];
        const {wrapper} = await mounted(async request => {
            if (request.method === 'GET') return json(saved);
            const input = await request.json() as ActivityRequirementsInputContract;
            writes.push(input);
            saved = {...saved, plan: {...saved.plan, ...input}, roleRequirements: input.roleRequirements,
                stayRequirements: input.stayRequirements, overrides: input.overrides.map(row => ({...row, profileName: null}))};
            return json({changed: true});
        });
        await wrapper.get('[data-requirements-baseline-calc]').trigger('click');
        expect(writes).toEqual([]);
        expect((wrapper.get('#requiredShifts').element as HTMLInputElement).value).toBe('2');
        await wrapper.get('[data-add-override]').trigger('click');
        await wrapper.get('[data-override-target="participant"]').setValue('profile:' + profileId);
        expect(wrapper.get('#requirement-participant-status [data-participant-row]').text()).toContain('0 required');
        await wrapper.get('[data-requirements-save]').trigger('click');
        await flushPromises();
        expect(writes).toHaveLength(1);
        expect(writes[0]).toMatchObject({assignmentMode: 'REQUIRED', overrides: [{profileId, roleId: null, requiredShifts: 0}],
            allowArrivalDayEvening: true, allowDepartureDayMorning: true});
        expect(wrapper.emitted('changed')).toHaveLength(1);
        expect(wrapper.get('[data-requirements-dirty]').text()).toBe('Saved');
    });

    it('dismisses calculation feedback without releasing its unsaved requirement values', async () => {
        const {wrapper, request} = await mounted(async () => json(configuration()));
        vi.useFakeTimers();
        vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{} as DOMRect] as unknown as DOMRectList);
        try {
            await wrapper.get('[data-requirements-baseline-calc]').trigger('click');
            const calculated = (wrapper.get('#requiredShifts').element as HTMLInputElement).value;
            expect(wrapper.find('.frontend-notification').exists()).toBe(true);
            await wrapper.get('.frontend-notification .btn-close').trigger('click');
            expect(wrapper.find('.frontend-notification').exists()).toBe(false);
            expect((wrapper.get('#requiredShifts').element as HTMLInputElement).value).toBe(calculated);
            expect(wrapper.get('[data-requirements-dirty]').text()).toBe('Unsaved changes');

            expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
        } finally { vi.useRealTimers(); }
    });

    it('preserves an outside-event override without silently selecting a registered profile', async () => {
        const saved = configuration();
        saved.overrides = [{id: '8', profileId: outsideId, profileName: 'Former participant', roleId: null, requiredShifts: 0}];
        const writes: unknown[] = [];
        const {wrapper} = await mounted(async request => {
            if (request.method === 'GET') return json(saved);
            writes.push(await request.json());
            return json({changed: true});
        });
        expect((wrapper.get('[data-override-target="participant"]').element as HTMLSelectElement).value).toBe('profile:' + outsideId);
        expect(wrapper.get('[data-retained]').text()).toBe('Former participant');
        expect(wrapper.get('[data-override-target="required"]').attributes('disabled')).toBeDefined();
        expect(wrapper.get('.override-row button').attributes('disabled')).toBeUndefined();
        await wrapper.get('#allowExternalAssignees').setValue(true);
        await wrapper.get('[data-requirements-save]').trigger('click');
        await flushPromises();
        expect(writes).toEqual([expect.objectContaining({overrides: [{id: '8', profileId: outsideId, roleId: null, requiredShifts: 0}]})]);
    });

    it.each([false])('saves deliberate outside-event override removal while retaining other settings (current targets: %s)', async hasTargets => {
        let saved = configuration();
        if (!hasTargets) saved.overrideTargets = [];
        saved.overrides = [{id: '8', profileId: outsideId, profileName: 'Former participant', roleId: null, requiredShifts: 0}];
        const writes: ActivityRequirementsInputContract[] = [];
        const {wrapper} = await mounted(async request => {
            if (request.method === 'GET') return json(saved);
            const input = await request.json() as ActivityRequirementsInputContract;
            writes.push(input);
            saved = {...saved, overrides: []};
            return json({changed: true});
        });
        expect(wrapper.get('[data-retained]').text()).toBe('Former participant');
        expect(wrapper.get('[data-override-target="required"]').attributes('disabled')).toBeDefined();
        await wrapper.get('.override-row button').trigger('click');
        expect(wrapper.find('.override-row').exists()).toBe(false);
        expect(wrapper.get('[data-requirements-dirty]').text()).toBe('Unsaved changes');
        expect(writes).toEqual([]);
        await wrapper.get('[data-requirements-save]').trigger('click');
        await flushPromises();
        expect(writes).toEqual([expect.objectContaining({overrides: [], removedOverrideIds: ['8'], assignmentMode: 'REQUIRED',
            stayRequirements: [{stayDays: 1, requiredShifts: 1}, {stayDays: 2, requiredShifts: 2}]})]);
        expect(wrapper.get('[data-requirements-dirty]').text()).toBe('Saved');
        expect(wrapper.find('.override-row').exists()).toBe(false);
    });

    it('keeps an unconfirmed explicit removal in the draft until save succeeds or reload is accepted', async () => {
        const saved = configuration();
        saved.overrides = [{id: '8', profileId: outsideId, profileName: 'Former participant', roleId: null, requiredShifts: 0}];
        const writes: ActivityRequirementsInputContract[] = [];
        const {wrapper} = await mounted(async request => {
            if (request.method === 'GET') return json(saved);
            writes.push(await request.json() as ActivityRequirementsInputContract);
            return new Response(JSON.stringify({type: 'about:blank', title: 'Invalid settings', status: 400,
                detail: 'Reload these requirements before saving.', requestId: 'override-removal-rejected'}),
                {status: 400, headers: {'Content-Type': 'application/problem+json', 'X-Surveyor-Context': session.context}});
        });
        await wrapper.get('.override-row button').trigger('click');
        await wrapper.get('[data-requirements-save]').trigger('click');
        await flushPromises();
        expect(writes).toEqual([expect.objectContaining({overrides: [], removedOverrideIds: ['8']})]);
        expect(wrapper.find('.override-row').exists()).toBe(false);
        expect(wrapper.get('[data-requirements-dirty]').text()).toBe('Unsaved changes');
        vi.stubGlobal('confirm', vi.fn(() => true));
        await wrapper.get('[data-requirements-refresh]').trigger('click');
        await flushPromises();
        expect(wrapper.get('[data-retained]').text()).toBe('Former participant');
        expect(wrapper.get('[data-requirements-dirty]').text()).toBe('Saved');
    });

    it('does not resend confirmed removal IDs after a failed follow-up read', async () => {
        const saved = configuration();
        saved.overrides = [{id: '8', profileId: outsideId, profileName: 'Former participant', roleId: null, requiredShifts: 0}];
        const writes: ActivityRequirementsInputContract[] = [];
        const {wrapper} = await mounted(async request => {
            if (request.method === 'GET') {
                if (writes.length) throw new TypeError('Network unavailable');
                return json(saved);
            }
            writes.push(await request.json() as ActivityRequirementsInputContract);
            return json({changed: true});
        }, undefined, undefined, context => {
            context.queryClient.setQueryDefaults(activityKeys.requirements(session.context, planId), {retry: false});
        });
        await wrapper.get('.override-row button').trigger('click');
        await wrapper.get('#stayRequirement-2').setValue('3');
        await wrapper.get('[data-requirements-save]').trigger('click');
        await flushPromises();
        expect(writes).toEqual([expect.objectContaining({removedOverrideIds: ['8']})]);
        expect(wrapper.get('[data-requirements-dirty]').text()).toBe('Saved');
        expect((wrapper.get('#stayRequirement-2').element as HTMLInputElement).value).toBe('3');
        expect(wrapper.get('[data-requirements-save]').attributes('disabled')).toBeDefined();
        expect(wrapper.text()).toContain('saved');

        // This fixture observes confirmed local input, not retry backoff. Its
        // exact requirements key uses retry:false; production defaults stay real.
        await vi.waitFor(() => expect(wrapper.get<HTMLInputElement>('#allowExternalAssignees').element.disabled).toBe(false));
        await wrapper.get('#allowExternalAssignees').setValue(true);
        await wrapper.get('[data-requirements-save]').trigger('click');
        await flushPromises();
        expect(writes).toHaveLength(2);
        expect(writes[1]).toMatchObject({overrides: [], allowExternalAssignees: true});
        expect(writes[1]).not.toHaveProperty('removedOverrideIds');
    });

    it('retires private settings and entered values after a validated read denial', async () => {
        let denied = false;
        const {wrapper, context} = await mounted(async () => {
            if (!denied) return json(configuration());
            return new Response(JSON.stringify({type: 'about:blank', title: 'Forbidden', status: 403, detail: 'Not allowed',
                requestId: 'fixture', code: 'FORBIDDEN', messageKey: 'api:errors.FORBIDDEN', params: {}}),
                {status: 403, headers: {'Content-Type': 'application/problem+json', 'X-Surveyor-Context': session.context}});
        });
        await wrapper.get('#stayRequirement-2').setValue('7');
        denied = true;
        await context.queryClient.invalidateQueries({queryKey: activityKeys.requirements(session.context, planId)});
        await flushPromises();
        expect(wrapper.find('#requirementForm').exists()).toBe(false);
        expect(wrapper.find('#requirement-participant-status').exists()).toBe(false);
        expect(wrapper.emitted('denied')).toHaveLength(1);
        expect(context.queryClient.getQueryData(activityKeys.requirements(session.context, planId))).toBeUndefined();
        denied = false;
        await wrapper.get('[data-requirements-refresh]').trigger('click');
        await flushPromises();
        expect(wrapper.find('#requirementForm').exists()).toBe(true);
        expect((wrapper.get('#stayRequirement-2').element as HTMLInputElement).value).toBe('2');
        expect(wrapper.get('[data-requirements-dirty]').text()).toBe('Saved');
    });

    it('releases the requirement draft and coverage when its admitted actor retires', async () => {
        const {wrapper, context, request} = await mounted(async () => json(configuration()));
        await wrapper.get('#stayRequirement-2').setValue('7');
        expect(wrapper.get('[data-requirements-dirty]').text()).toBe('Unsaved changes');
        const reads = request.mock.calls.length;

        // The shared identity owner closes readiness and advances this epoch
        // before admitting another actor. This editor must release both saved
        // calculation context and unsaved values, even while still mounted.
        context.ready.value = false;
        context.epoch.value++;
        await flushPromises();

        expect(wrapper.find('#requirementForm').exists()).toBe(false);
        expect(wrapper.find('#requirement-participant-status').exists()).toBe(false);
        expect(wrapper.find('[data-coverage-state]').exists()).toBe(false);
        expect(request.mock.calls.length).toBe(reads);
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
    });
});
