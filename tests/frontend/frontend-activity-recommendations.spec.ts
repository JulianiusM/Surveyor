/** Exercise mounted recommendation review, manual pairing and job observation through actual UI/query owners.
 * Controlled workspaces and HTTP outcomes separate local intent, preview/application payloads, dirty review
 * preservation and authority retirement; they do not run maintenance, generation workers or persisted assignments. */

import type {
    ActivityRecommendationApplicationContract,
    ActivityRecommendationJobContract,
    ActivityRecommendationReviewContract,
    ActivityRecommendationsContract,
    ActivityRecommendationWarningContract,
    ActivityViewContract,
    SessionViewContract,
} from '../../src/types/shared/ApiSchemas';
import {workspace, reciprocalWorkspace} from '../factories/frontendActivityFactory';

// @vitest-environment happy-dom
import type {TestValueFactory, TestValueCallback} from '../../src/types/tests/TestTypes';
import type {TestSessionProof} from '../../src/types/tests/TestIdentityTypes';

import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';
import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {prepareFrontendInputContracts} from '../support/frontendContracts';
import {mount} from '@vue/test-utils';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import {defineComponent, shallowRef} from 'vue';
import {createMemoryHistory, createRouter} from 'vue-router';
import {VueQueryPlugin} from '@tanstack/vue-query';
import I18NextVue from 'i18next-vue';
import {createFrontendContext, observeInitialDocument, frontendContextKey} from '../../src/frontend/app/context';
import {activityKeys} from '../../src/frontend/app/queries/queryKeys';
import ActivityRecommendations from '../../src/frontend/features/activity/recommendations/ActivityRecommendations.vue';
import ActivityWarnings from '../../src/frontend/features/activity/schedule/ActivityWarnings.vue';
import {manualRecommendationRows, recommendationReview} from '../../src/frontend/features/activity/recommendations/recommendationDraft';

beforeAll(() => prepareFrontendInputContracts([
    'enterActivityRecommendations',
    'getActivityRecommendations',
    'previewActivityRecommendations',
]));

const planId = '11111111-1111-4111-8111-111111111111';
const profileId = '22222222-2222-4222-8222-222222222222';
const slotId = '33333333-3333-4333-8333-333333333333';
const otherId = '44444444-4444-4444-8444-444444444444';
const recommendationId = '55555555-5555-4555-8555-555555555555';
const jobId = '66666666-6666-4666-8666-666666666666';
const nextId = '77777777-7777-4777-8777-777777777777';
const session: SessionViewContract & TestSessionProof = {
    kind: 'account', context: 'activity-review-context-1234567890', csrfToken: 'activity-review-csrf-1234567890', locale: 'en',
    deployment: {buildId: 'fixture', apiCompatibility}, activeProfile: {id: profileId, name: 'Alex'},
    profiles: [{id: profileId, name: 'Alex'}], loginUrl: '/users/login', logoutUrl: '/users/logout',
    shell: {version: 'test', imprintUrl: '/imprint', privacyPolicyUrl: '/privacy', localLoginEnabled: true, oidcEnabled: false, oidcName: 'SSO'},
};

/** Supply the recommendation component's admitted parent projection separately from its workspace reads. */
function view(): ActivityViewContract {
    return {entityType: 'activity', id: planId, title: 'Camp duties', description: '', startDate: '2030-06-01', endDate: '2030-06-01',
        headerUrl: null, headerVersion: null, currentEventId: nextId, currentEventUrl: '/event/' + nextId, archived: false, inheritedArchived: false,
        assignmentMode: 'REQUIRED', canSelfAssign: true, allowOverfillAfterFull: false, bindingDeadline: null, requirementProgress: null,
        weeks: [{start: '2030-05-27', days: ['2030-06-01']}], slots: workspace().slots.map(slot => ({...slot,
            position: 0, description: '', maxAssignees: 2, assignedCount: 0, selfAssigned: false, selfRoles: [], roles: [], assignees: [], editToken: '"fixture"',
            capabilities: {editTitle: true, editDescription: true, editMeta: true, editCapacity: true, editRoles: true, manageAssignments: true, remove: true, inlineMetadataAdmission: true}})),
        allRoles: [], textFields: [], participants: [], counters: {participants: 1, open: 2, empty: 2}, orderToken: '"order"',
        capabilities: {editTitle: true, editDescription: true, editDates: true, addSlot: true, reorderSlots: true, manageSettings: true,
            manageRequirements: true, manageRecommendations: true, exportSchedule: true, duplicate: true, remove: true, roleCreationAdmission: true, rulesWorkspace: true}};
}

/** Give one fixed job identity the selected observed status without running a worker or advancing its clock. */
function domainJob(status: ActivityRecommendationJobContract['status']): ActivityRecommendationJobContract {
    return {id: jobId, planId, status, createdAt: '2030-06-01T00:00:00.000Z', updatedAt: '2030-06-01T00:00:01.000Z'};
}

/** Encode controlled JSON/status with the fixture's same-actor response evidence. */
function json(value: unknown, status = 200): Response {
    return new Response(JSON.stringify(value), {status, headers: {'Content-Type': 'application/json', 'X-Surveyor-Context': session.context}});
}
const cleanups: Array<TestValueFactory<Promise<void>>> = [];
afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) await cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    document.body.innerHTML = '';
});

/** Mount actual review, query, command and generated transport owners against the supplied HTTP handler.
 * The reactive parent view can change independently of workspace delivery; return captured requests and
 * router/context for explicit reconciliation. Registered teardown retires document/query owners after unmount. */
/** Deliver the canonical qualified workspace envelope in browser fixtures. */
function workspaceResponse(view: ActivityRecommendationsContract): Response {
    return json({view, completeReview: true, disclosure: 'complete'});
}

async function mounted(handler: TestValueCallback<Request, Promise<Response>>) {
    const requests: Request[] = [];
    const context = createFrontendContext({session}, true, (input: RequestInfo | URL) => {
        requests.push(input as Request);
        return handler(input as Request);
    });
    context.hydrated.value = true;
    const currentView = shallowRef(view());
    const router = createRouter({history: createMemoryHistory(), routes: [
            {path: '/activity/:planId', component: ActivityRecommendations, props: () => ({planId, view: currentView.value})},
            {path: '/', component: defineComponent({template: '<p>Overview</p>'})},
        ]});
    await router.push('/activity/' + planId);
    const stopInitial = observeInitialDocument(context, router);
    const root = mount(defineComponent({template: '<RouterView />'}), {attachTo: document.body, global: {
            plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}], [I18NextVue, {i18next: context.i18next}]],
            provide: {[frontendContextKey as symbol]: context},
        }});
    cleanups.push(async () => {root.unmount(); stopInitial(); await context.queryClient.cancelQueries(); context.queryClient.clear();});
    await flushPromises();
    await vi.waitFor(() => expect(root.find('[data-recommendations-schedule]').exists()).toBe(true));
    await flushPromises();
    return {root, context, requests, router, currentView};
}
function path(request: Request): string { return new URL(request.url).pathname; }
function button(root: ReturnType<typeof mount>, title: string) {
    return root.findAll('button').find(button => button.attributes('title') === title)!;
}

/** Teleported dialogs retain real native selects and their public change event. */
async function selectDialogValue(id: string, value: string): Promise<void> {
    const select = document.querySelector<HTMLSelectElement>('#' + id)!;
    select.value = value;
    select.dispatchEvent(new Event('change', {bubbles: true}));
    await flushPromises();
}

/** Inspect the review status rather than a move/swap operation badge. */
function reviewStatus(root: ReturnType<typeof mount>, id: string): string {
    return root.get(`[data-rec-id="${id}"]`).findAll('.badge').at(-1)!.text();
}

/** Stage through the actual editor so its SWAP/single distinction reaches the
 * production draft owner, including the real server preview boundary. */
async function stageMove(root: ReturnType<typeof mount>, profile: string, counterpart?: string,
    sourceSlot = slotId, targetSlot = otherId): Promise<void> {
    await root.get(`[data-add-recommendation][data-slot-id="${targetSlot}"]`).trigger('click');
    await flushPromises();
    await selectDialogValue('addRecommendationOperation', counterpart ? 'SWAP' : 'REASSIGN');
    await selectDialogValue('addRecommendationParticipant', 'profile:' + profile);
    await selectDialogValue('addRecommendationSource', sourceSlot);
    if (counterpart) await selectDialogValue('addRecommendationSwapParticipant', counterpart);
    document.querySelector<HTMLButtonElement>('#addRecommendationConfirm')!.click();
    await flushPromises();
}

describe('Activity recommendation review production frontend', () => {
    it('disables whole-plan generation on oversized plans while retaining manual review', async () => {
        const {root, currentView, requests} = await mounted(async request => path(request).endsWith('/warnings')
            ? json({warnings: []}) : workspaceResponse(workspace()));
        currentView.value = {...currentView.value, startDate: '1000-01-01', endDate: '9999-12-31',
            window: {startDate: '1000-01-01', endDate: '1000-02-11', previous: null, next: '1000-02-12', oversized: true, maxDurationDays: 366}};
        await flushPromises();
        expect(root.get<HTMLButtonElement>('[data-recommendations-auto]').element.disabled).toBe(true);
        await root.get('[data-recommendations-auto]').trigger('click');
        await button(root, 'Approve').trigger('click');
        await flushPromises();
        expect(reviewStatus(root, recommendationId)).toBe('Approved');
        expect(requests.some(request => path(request).endsWith('/auto'))).toBe(false);
    });

    it('attaches authored warning responses to stored uppercase UUID rows and the manual preview dialog', async () => {
        const saved = workspace();
        const storedProfile = 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA';
        const storedSlot = 'BBBBBBBB-BBBB-4BBB-8BBB-BBBBBBBBBBBB';
        const storedTarget = 'CCCCCCCC-CCCC-4CCC-8CCC-CCCCCCCCCCCC';
        const storedConflict = 'EEEEEEEE-EEEE-4EEE-8EEE-EEEEEEEEEEEE';
        saved.slots = saved.slots.map((slot, index) => ({...slot, id: index === 0 ? storedSlot : storedTarget}));
        saved.slots.push({...saved.slots[0], id: storedConflict, title: 'Shared briefing', startTime: '08:00', endTime: '14:00'});
        saved.recommendations[0] = {...saved.recommendations[0], item: saved.slots[0],
            profile: {id: storedProfile, name: 'Alex'}};
        saved.participantOptions = [{...saved.participantOptions[0], key: 'profile:' + storedProfile, profileId: storedProfile}];
        saved.existingAssignments = [
            {item: saved.slots[0], profile: {id: storedProfile, name: 'Alex'}, roles: ['default']},
            {item: saved.slots[2], profile: {id: storedProfile, name: 'Alex'}, roles: ['Coordinator']},
        ];

        /** Supply the authored wire response, keeping UI identity/label binding
         * separate from backend warning calculation. The real producer's uppercase
         * ASSIGN/REASSIGN vectors live in activity-recommendation-input unit tests. */
        function warningResponse(input: ActivityRecommendationReviewContract): ActivityRecommendationWarningContract[] {
            return input.recommendations.map(recommendation => {
                const target = saved.slots.find(slot => slot.id.toLowerCase() === recommendation.itemId.toLowerCase());
                if (!target) throw new Error('Unexpected warning fixture target: ' + recommendation.itemId);
                return {recommendation, warnings: [{type: 'overlap', conflicts: [storedConflict],

                    // A titleless stored reference requires the actual UI to
                    // resolve Shared briefing from its admitted slot projection.
                    overlapDetails: [{id: storedConflict, day: '2030-06-01', startTime: '08:00', endTime: '14:00'}],
                    overlapTarget: {id: target.id, day: target.day, startTime: target.startTime, endTime: target.endTime}}]};
            });
        }
        saved.warnings = warningResponse({recommendations: [{id: recommendationId, itemId: storedSlot,
                profileId: storedProfile, status: 'PENDING', operation: 'ASSIGN', manual: false}]});
        const {root, currentView, requests} = await mounted(async request => {
            if (path(request).endsWith('/warnings')) {
                return json({warnings: warningResponse(await request.json())});
            }
            return workspaceResponse(saved);
        });
        currentView.value = {...currentView.value, slots: saved.slots.map((slot, index) =>
                ({...(currentView.value.slots[index] ?? currentView.value.slots[0]!), ...slot}))};
        await flushPromises();

        expect(root.get('[data-recommendation-warnings]').text()).toContain('overlap');
        expect(root.get('[data-recommendation-warnings]').text()).toContain('Shared briefing');
        await root.get(`[data-add-recommendation][data-slot-id="${storedSlot}"]`).trigger('click');
        await flushPromises();
        const duplicateOptions = document.querySelector<HTMLSelectElement>('#addRecommendationParticipant')!;
        expect(Array.from(duplicateOptions.options, option => option.value)).not.toContain('profile:' + storedProfile);
        document.querySelector<HTMLButtonElement>('#addRecommendationModal .modal-header .btn-close')!.click();
        await flushPromises();
        await root.get(`[data-add-recommendation][data-slot-id="${storedTarget}"]`).trigger('click');
        await flushPromises();
        await selectDialogValue('addRecommendationOperation', 'REASSIGN');
        await selectDialogValue('addRecommendationParticipant', 'profile:' + storedProfile);
        const sources = document.querySelector<HTMLSelectElement>('#addRecommendationSource')!;
        expect(Array.from(sources.options, option => option.value)).toContain(storedSlot);
        await selectDialogValue('addRecommendationSource', storedSlot);

        expect(document.querySelector('[data-add-warning]')?.textContent).toContain('overlap');
        expect(document.querySelector('[data-add-warning]')?.textContent).toContain('Shared briefing');
        expect(requests.some(request => path(request).endsWith('/apply'))).toBe(false);
    });

    it('shows stored civil days in both locales without replacing a pending recommendation', async () => {
        vi.stubEnv('TZ', 'America/Los_Angeles');
        const {root, context, requests} = await mounted(async request => path(request).endsWith('/warnings') ? json({warnings: []}) : workspaceResponse(workspace()));
        const header = root.get('[data-recommendations-schedule] th[data-date="2030-06-01"]');
        expect(header.get('.day').text()).toBe('Sat');
        expect(header.get('.date').text()).toBe('6/1/2030');
        await button(root, 'Approve').trigger('click');
        await flushPromises();
        const recommendation = root.get('[data-rec-id]');
        context.locale.value = 'de';
        await flushPromises();
        expect(root.get('[data-recommendations-schedule] th[data-date="2030-06-01"]').element).toBe(header.element);
        expect(header.get('.day').text()).toBe('Sa');
        expect(header.get('.date').text()).toBe('1.6.2030');
        expect(root.get('[data-rec-id]').element).toBe(recommendation.element);
        expect(recommendation.get('.badge').text()).toBe('Genehmigt');
        expect(requests.some(request => path(request).endsWith('/apply'))).toBe(false);
    });

    it('retains fallback provenance through manual staging and later translation without changing literal names', async () => {
        const saved = workspace();
        saved.participantOptions = [
            {...saved.participantOptions[0], label: 'Profile #' + profileId, nameIsFallback: true},
            {key: 'profile:' + otherId, profileId: otherId, label: 'Participant', nameIsFallback: false,
                arrivalDate: null, departureDate: null},
        ];
        const {root, context, requests} = await mounted(async request => path(request).endsWith('/warnings') ? json({warnings: []}) : workspaceResponse(saved));
        await root.get(`[data-add-recommendation][data-slot-id="${otherId}"]`).trigger('click');
        await flushPromises();
        const select = document.querySelector<HTMLSelectElement>('#addRecommendationParticipant')!;
        expect(Array.from(select.options, option => option.text)).toContain('Profile #' + profileId);
        select.value = 'profile:' + profileId;
        select.dispatchEvent(new Event('change', {bubbles: true}));
        await flushPromises();
        context.locale.value = 'de';
        await flushPromises();
        expect(document.querySelector('#addRecommendationParticipant')).toBe(select);
        expect(select.value).toBe('profile:' + profileId);
        expect(Array.from(select.options, option => option.text)).toEqual(expect.arrayContaining(['Profil #' + profileId, 'Participant']));
        document.querySelector<HTMLButtonElement>('#addRecommendationConfirm')!.click();
        await flushPromises();
        const staged = root.get('[data-rec-id=""]');
        expect(staged.text()).toContain('Profil #' + profileId);
        context.locale.value = 'en';
        await flushPromises();
        expect(root.get('[data-rec-id=""]').element).toBe(staged.element);
        expect(staged.text()).toContain('Profile #' + profileId);
        expect(staged.findAll('button').some(control => control.attributes('aria-label')?.includes('Profile #' + profileId))).toBe(true);
        expect(requests.some(request => path(request).endsWith('/apply'))).toBe(false);

        const values = manualRecommendationRows(saved, [], {targetSlotId: otherId, operation: 'ASSIGN', profileId,
            sourceItemId: '', swapProfileId: ''});
        expect(values[0].profile.nameIsFallback).toBe(true);
        const payload = recommendationReview(values.map((value, index) => ({key: String(index), value})));
        expect(JSON.stringify(payload)).not.toMatch(/nameIsFallback|Profile #|Participant/u);
        expect(payload.recommendations[0].profileId).toBe(profileId);
    });

    it('runs maintenance once on entry and uses pure reads without replacing dirty review', async () => {
        const saved = workspace();
        const {root, context, requests, currentView} = await mounted(async request => path(request).endsWith('/warnings') ? json({warnings: []}) : workspaceResponse(saved));
        await button(root, 'Approve').trigger('click');
        await flushPromises();
        saved.recommendations[0].status = 'REJECTED';
        await context.queryClient.invalidateQueries({queryKey: activityKeys.recommendations(session.context, planId)});
        await flushPromises();
        expect(root.get('[data-rec-id] .badge').text()).toBe('Approved');
        expect(root.text()).toContain('your unsaved changes are retained');
        expect(requests.filter(request => path(request).endsWith('/entry'))).toHaveLength(1);
        expect(requests.some(request => request.method === 'GET' && path(request).endsWith('/recommendations'))).toBe(true);
        currentView.value = {...view(), currentEventId: otherId};
        await flushPromises();
        expect(root.get('[data-rec-id] .badge').text()).toBe('Approved');
        expect(requests.filter(request => path(request).endsWith('/entry'))).toHaveLength(1);
    });

    it('never repeats uncertain generation and reconciles only by deliberate pure read', async () => {
        const {root, requests} = await mounted(async request => {
            if (path(request).endsWith('/auto')) throw new TypeError('Connection lost');
            return workspaceResponse(workspace());
        });
        await root.get('[data-recommendations-auto]').trigger('click');
        await flushPromises();
        expect(root.text()).toContain('may have completed');
        expect(root.get('[data-recommendations-auto]').attributes('disabled')).toBeDefined();
        vi.stubGlobal('confirm', vi.fn(() => true));
        const review = root.findAll('button').find(button => button.text() === 'Review changes')!;
        await review.trigger('click');
        await flushPromises();
        expect(requests.filter(request => path(request).endsWith('/auto'))).toHaveLength(1);
        expect(requests.filter(request => path(request).endsWith('/entry'))).toHaveLength(1);
        expect(requests.filter(request => request.method === 'GET' && path(request).endsWith('/recommendations')).length).toBeGreaterThan(0);
    });

    it.each([false, true])('observes an automatic deadline job through pure completion while preserving dirty=%s', async dirty => {

        // Change only the observed job result and later workspace identity. The
        // real job observer must perform a pure reread without another generation.
        vi.useFakeTimers({toFake: ['setInterval', 'clearInterval']});
        const saved = workspace();
        saved.autoGenerationJob = domainJob('QUEUED');
        let complete = false;
        const {root, context, requests} = await mounted(async request => {
            if (path(request).endsWith('/entry')) return workspaceResponse(saved);
            if (path(request).includes('/auto/')) return json({job: domainJob(complete ? 'COMPLETE' : 'RUNNING')});
            if (path(request).endsWith('/warnings')) return json({warnings: []});
            const current = workspace();
            if (complete) current.recommendations[0].id = nextId;
            return workspaceResponse(current);
        });
        if (dirty) {
            await button(root, 'Approve').trigger('click');
            await flushPromises();
        }
        complete = true;
        await context.queryClient.refetchQueries({queryKey: activityKeys.recommendationJob(session.context, planId, jobId), exact: true});
        await flushPromises();
        await vi.waitFor(() => expect(requests.some(request => request.method === 'GET' && path(request).endsWith('/recommendations'))).toBe(true));
        expect(root.get('[data-rec-id]').attributes('data-rec-id')).toBe(dirty ? recommendationId : nextId);
        if (dirty) expect(root.get('[data-rec-id] .badge').text()).toBe('Approved');
        expect(requests.filter(request => path(request).endsWith('/entry'))).toHaveLength(1);
        expect(requests.some(request => request.method === 'POST' && path(request).endsWith('/auto'))).toBe(false);
        expect(requests.filter(request => path(request).includes('/auto/')).every(request => path(request).endsWith('/auto/' + jobId))).toBe(true);
        if (!dirty) {
            const count = requests.length;
            root.unmount();
            await vi.advanceTimersByTimeAsync(501);
            expect(requests).toHaveLength(count);
        }
    });

    it.each(([['FAILED', 'Recommendation generation failed'], ['STALE', 'The plan changed; generate recommendations again']] as const).filter(([status]) => status === 'FAILED'))(
        'shows an automatic %s terminal result without another dispatch or maintenance', async (status, message) => {
            const saved = workspace();
            saved.autoGenerationJob = domainJob('QUEUED');
            const {root, requests} = await mounted(async request => path(request).includes('/auto/')
                ? json({job: domainJob(status)}) : workspaceResponse(saved));
            await vi.waitFor(() => expect(root.text()).toContain(message));
            expect(root.find('[data-rec-id]').exists()).toBe(true);
            expect(requests.filter(request => path(request).endsWith('/entry'))).toHaveLength(1);
            expect(requests.some(request => request.method === 'POST' && path(request).endsWith('/auto'))).toBe(false);
        });

    it('adopts explicitly generated rows after accepted discard', async () => {
        const saved = workspace();
        let complete = false;
        const {root, context, requests} = await mounted(async request => {
            if (path(request).endsWith('/auto')) return json({job: domainJob('QUEUED'), coalesced: false}, 202);
            if (path(request).includes('/auto/')) return json({job: domainJob(complete ? 'COMPLETE' : 'RUNNING')});
            if (path(request).endsWith('/warnings')) return json({warnings: []});
            return workspaceResponse(saved);
        });
        await button(root, 'Approve').trigger('click');
        await flushPromises();
        vi.stubGlobal('confirm', vi.fn(() => true));
        await root.get('[data-recommendations-auto]').trigger('click');
        await flushPromises();
        saved.recommendations[0].id = nextId;
        complete = true;
        await context.queryClient.refetchQueries({queryKey: activityKeys.recommendationJob(session.context, planId, jobId), exact: true});
        await flushPromises();
        await vi.waitFor(() => expect(root.get('[data-rec-id]').attributes('data-rec-id')).toBe(nextId));
        expect(requests.filter(request => path(request).endsWith('/entry'))).toHaveLength(2);
        expect(root.text()).toContain(context.messages.value.t('activity.recommendations.jobComplete'));
        expect(root.text()).not.toMatch(/\bSaved\b/u);
    });

    it('keeps edits made after dispatch when a completed job returns newer proposals', async () => {
        const saved = workspace();
        let complete = false;
        const {root, context} = await mounted(async request => {
            if (path(request).endsWith('/auto')) return json({job: domainJob('QUEUED'), coalesced: false}, 202);
            if (path(request).includes('/auto/')) return json({job: domainJob(complete ? 'COMPLETE' : 'RUNNING')});
            if (path(request).endsWith('/warnings')) return json({warnings: []});
            return workspaceResponse(saved);
        });
        await root.get('[data-recommendations-auto]').trigger('click');
        await flushPromises();
        await button(root, 'Approve').trigger('click');
        await flushPromises();
        saved.recommendations[0].id = nextId;
        complete = true;
        await context.queryClient.refetchQueries({queryKey: activityKeys.recommendationJob(session.context, planId, jobId), exact: true});
        await flushPromises();
        expect(root.get('[data-rec-id]').attributes('data-rec-id')).toBe(recommendationId);
        expect(root.get('[data-rec-id] .badge').text()).toBe('Approved');
        expect(root.text()).toContain('your unsaved changes are retained');
    });

    it('keeps the review after an unavailable job and permits a deliberate new dispatch', async () => {
        const {root, requests} = await mounted(async request => {
            if (path(request).includes('/auto/')) return new Response(JSON.stringify({type: 'about:blank', title: 'Not found', status: 404,
                detail: 'Job is unavailable.', requestId: 'missing-domain-job', code: 'NOT_FOUND', messageKey: 'api:errors.NOT_FOUND', params: {}}),
                {status: 404, headers: {'Content-Type': 'application/problem+json', 'X-Surveyor-Context': session.context}});
            if (path(request).endsWith('/auto')) return json({job: domainJob('QUEUED'), coalesced: false}, 202);
            return workspaceResponse(workspace());
        });
        await root.get('[data-recommendations-auto]').trigger('click');
        await flushPromises();
        await vi.waitFor(() => expect(root.text()).toContain('job status is unavailable'));
        expect(root.find('[data-rec-id]').exists()).toBe(true);
        expect(root.get('[data-recommendations-auto]').attributes('disabled')).toBeUndefined();
        expect(requests.filter(request => request.method === 'POST' && path(request).endsWith('/auto'))).toHaveLength(1);
        await root.get('[data-recommendations-auto]').trigger('click');
        await flushPromises();
        expect(requests.filter(request => request.method === 'POST' && path(request).endsWith('/auto'))).toHaveLength(2);
    });

    it.each(([['FAILED', 'Recommendation generation failed'], ['STALE', 'The plan changed; generate recommendations again']] as const).filter(([status]) => status === 'STALE'))(
        'shows the %s terminal job without replaying generation', async (status, message) => {
            const {root, requests} = await mounted(async request => {
                if (path(request).endsWith('/auto')) return json({job: domainJob('QUEUED'), coalesced: false}, 202);
                if (path(request).includes('/auto/')) return json({job: domainJob(status)});
                return workspaceResponse(workspace());
            });
            await root.get('[data-recommendations-auto]').trigger('click');
            await flushPromises();
            await vi.waitFor(() => expect(root.text()).toContain(message));
            expect(root.get('[data-recommendations-auto]').attributes('disabled')).toBeUndefined();
            expect(requests.filter(request => request.method === 'POST' && path(request).endsWith('/auto'))).toHaveLength(1);
            expect(requests.filter(request => path(request).endsWith('/entry'))).toHaveLength(1);
        });

    it('retires a removed manual source without staging a hidden stale selection', async () => {
        const saved = workspace();
        saved.existingAssignments = [{item: saved.slots[0], profile: {id: profileId, name: 'Alex'}, roles: ['default']}];
        const {root, context, requests} = await mounted(async request => path(request).endsWith('/warnings') ? json({warnings: []}) : workspaceResponse(saved));
        await root.get(`[data-add-recommendation][data-slot-id="${otherId}"]`).trigger('click');
        await flushPromises();
        const confirm = vi.fn(() => false); vi.stubGlobal('confirm', confirm);
        const stage = document.querySelector<HTMLButtonElement>('#addRecommendationConfirm')!;
        expect(stage.disabled).toBe(false);
        stage.click(); await flushPromises();
        expect(document.querySelector('[data-add-warning]')?.textContent).toContain('Select every assignment required for this operation.');
        document.querySelector<HTMLButtonElement>('#addRecommendationModal .modal-header .btn-close')!.click();
        await flushPromises();
        expect(document.querySelector('#addRecommendationModal')).toBeNull();
        expect(confirm).not.toHaveBeenCalled();
        expect(requests.filter(request => path(request).endsWith('/apply'))).toHaveLength(0);
        await root.get('[data-add-recommendation][data-slot-id="' + otherId + '"]').trigger('click');
        await flushPromises();
        await selectDialogValue('addRecommendationOperation', 'REASSIGN');
        await selectDialogValue('addRecommendationParticipant', 'profile:' + profileId);
        await selectDialogValue('addRecommendationSource', slotId);
        expect(document.querySelector<HTMLSelectElement>('#addRecommendationSource')!.value).toBe(slotId);
        saved.existingAssignments = [];
        await context.queryClient.invalidateQueries({queryKey: activityKeys.recommendations(session.context, planId)});
        await flushPromises();
        expect(document.querySelector<HTMLSelectElement>('#addRecommendationOperation')!.value).toBe('REASSIGN');
        expect(document.querySelector<HTMLSelectElement>('#addRecommendationParticipant')!.value).toBe('');
        expect(document.querySelector<HTMLSelectElement>('#addRecommendationSource')!.value).toBe('');
        document.querySelector<HTMLButtonElement>('#addRecommendationConfirm')!.click();
        await flushPromises();
        expect(document.querySelector('[data-add-warning]')?.textContent).toContain('Select every assignment required for this operation.');
        expect(root.findAll('[data-rec-id]')).toHaveLength(1);
        expect(requests.filter(request => path(request).endsWith('/apply'))).toHaveLength(0);
    });

    it('freezes preview and application as the same reviewed batch and keeps cancellation local', async () => {

        // Capture both real wire payloads independently: local warning cancellation
        // must send no application, and accepted confirmation must retain its preview.
        const previews: ActivityRecommendationReviewContract[] = [];
        const applications: ActivityRecommendationApplicationContract[] = [];
        const {root} = await mounted(async request => {
            if (path(request).endsWith('/warnings')) {
                const body = await request.json() as ActivityRecommendationReviewContract;
                previews.push(body);
                return json({warnings: [{recommendation: body.recommendations[0], warnings: [{type: 'overlap', conflicts: [otherId], confirmable: true}]}], overlapConfirmation: 'reviewed-overlap'});
            }
            if (path(request).endsWith('/apply')) {
                applications.push(await request.json());
                return json({changed: true, applied: 1, skipped: 0, warnings: [], generationOutcome: 'not-required'});
            }
            return workspaceResponse(workspace());
        });
        await button(root, 'Approve').trigger('click');
        await flushPromises();
        await root.get('[data-recommendations-apply]').trigger('click');
        await flushPromises();
        await vi.waitFor(() => expect(document.querySelector('#assignmentWarningCancel')).not.toBeNull());
        document.querySelector<HTMLButtonElement>('#assignmentWarningCancel')!.click();
        await flushPromises();
        await vi.waitFor(() => expect(document.querySelector('#assignmentWarningConfirm')).toBeNull());
        expect(applications).toHaveLength(0);
        expect(root.get('[data-recommendation-warnings]').text()).toContain('overlap');
        expect(root.get('[data-rec-id] .badge').text()).toBe('Approved');
        await root.get('[data-recommendations-apply]').trigger('click');
        await flushPromises();
        await vi.waitFor(() => expect(document.querySelector('#assignmentWarningConfirm')).not.toBeNull());
        document.querySelector<HTMLButtonElement>('#assignmentWarningConfirm')!.click();
        await flushPromises();
        expect(applications).toEqual([{...previews.at(-1), overlapConfirmation: 'reviewed-overlap'}]);
        expect(root.text()).toContain('Applied 1; skipped 0');
        expect(root.text()).not.toMatch(/\bSaved\b/u);
    });

    it('withholds an open overlap confirmation after a partial workspace refresh and preserves its draft', async () => {
        await prepareFrontendInputContracts(['applyActivityRecommendations']);
        const saved = workspace();
        let complete = true;
        const {root, context, requests} = await mounted(async request => {
            if (path(request).endsWith('/warnings')) {
                const body: ActivityRecommendationReviewContract = await request.json();
                return json({warnings: [{recommendation: body.recommendations[0],
                    warnings: [{type: 'overlap', conflicts: [otherId], confirmable: true}]}], overlapConfirmation: 'opened-overlap'});
            }
            return complete ? workspaceResponse(saved)
                : json({view: {...saved, recommendations: []}, completeReview: false, disclosure: 'limited'});
        });
        await button(root, 'Approve').trigger('click');
        await flushPromises();
        await root.get('[data-recommendations-apply]').trigger('click');
        await vi.waitFor(() => expect(document.querySelector('#assignmentWarningConfirm')).not.toBeNull());

        // A real successful same-actor read supplies a narrower projection while the prior warning stays open.
        complete = false;
        const queryKey = activityKeys.recommendations(session.context, planId);
        await context.queryClient.invalidateQueries({queryKey, exact: true});
        await flushPromises();
        expect(context.queryClient.getQueryData(queryKey)).toMatchObject({completeReview: false});
        expect(document.querySelector('#assignmentWarningConfirm')).toBeNull();
        expect(document.querySelector('#assignmentWarningList')?.textContent).toContain('overlap');
        expect(root.get('[data-rec-id] .badge').text()).toBe('Approved');

        // A retained handler cannot submit the formerly qualified batch after the current read withdraws completeness.
        root.getComponent(ActivityWarnings).vm.$emit('confirm');
        await flushPromises();
        expect(requests.filter(request => path(request).endsWith('/apply'))).toHaveLength(0);
        document.querySelector<HTMLButtonElement>('#assignmentWarningCancel')!.click();
        await flushPromises();
        expect(document.querySelector('#assignmentWarningModal')).toBeNull();
        expect(root.get('[data-rec-id] .badge').text()).toBe('Approved');
    });

    it('retains applied success and shows failed suggestion refresh without replaying application', async () => {
        const {root, requests} = await mounted(async request => {
            if (path(request).endsWith('/warnings')) return json({warnings: []});
            if (path(request).endsWith('/apply')) return json({changed: true, applied: 1, skipped: 0, warnings: [], generationOutcome: 'failed'});
            return workspaceResponse(workspace());
        });
        await button(root, 'Approve').trigger('click');
        await flushPromises();
        await root.get('[data-recommendations-apply]').trigger('click');
        await flushPromises();
        expect(root.text()).toContain('Applied 1; skipped 0');
        expect(root.text()).toContain('Assignments were applied, but suggestions could not be refreshed.');
        const action = root.get('[data-recommendations-auto]').text();
        expect(root.text()).toContain(`Use ${action} to try refreshing suggestions again.`);
        expect(requests.filter(request => path(request).endsWith('/apply'))).toHaveLength(1);
        expect(requests.some(request => path(request).endsWith('/auto'))).toBe(false);
    });

    it('keeps two staged swaps independent across status, removal and serialization', async () => {
        const saved = reciprocalWorkspace();
        saved.recommendations = [];
        const previews: ActivityRecommendationReviewContract[] = [];
        const {root} = await mounted(async request => {
            if (path(request).endsWith('/warnings')) {
                previews.push(await request.json());
                return json({warnings: []});
            }
            return workspaceResponse(saved);
        });
        await stageMove(root, profileId, otherId);
        await stageMove(root, nextId, jobId);
        expect(root.findAll('[data-rec-id]')).toHaveLength(4);
        const third = root.get(`[data-rec-id][data-profile-id="${nextId}"]`);
        await third.get('button[title="Revert to Pending"]').trigger('click');
        await flushPromises();
        for (const person of [profileId, otherId]) expect(root.get(`[data-rec-id][data-profile-id="${person}"]`).text()).toContain('Approved');
        for (const person of [nextId, jobId]) expect(root.get(`[data-rec-id][data-profile-id="${person}"]`).text()).toContain('Pending');
        expect(document.querySelector('#recommendationPairDialog')).toBeNull();
        await third.get('button[title="Remove manual operation"]').trigger('click');
        await flushPromises();
        expect(root.findAll('[data-rec-id]').map(row => row.attributes('data-profile-id')).sort()).toEqual([profileId, otherId].sort());
        expect(JSON.stringify(previews)).not.toMatch(/rowIdentity|rowVersion|"key"/u);
        expect(previews.at(-1)?.recommendations.every(row => typeof row.swapGroup === 'string')).toBe(true);
        expect(previews.at(-1)?.recommendations.map(row => row.profileId).sort()).toEqual([profileId, otherId].sort());
    });

    it('requires an explicit counterpart before saved ambiguous status/removal and keeps cancellation unchanged', async () => {
        const saved = reciprocalWorkspace();
        const previews: ActivityRecommendationReviewContract[] = [];
        const {root, context, requests} = await mounted(async request => {
            if (path(request).endsWith('/warnings')) {
                previews.push(await request.json());
                return json({warnings: []});
            }
            return workspaceResponse(saved);
        });
        const third = root.get(`[data-rec-id="${nextId}"]`);
        const original = root.findAll('[data-rec-id]').map(row => row.text());
        await third.get('button[title="Approve"]').trigger('click');
        await flushPromises();
        expect(document.querySelector('#recommendationPairDialog')?.textContent).toContain('Choose swap counterpart');
        expect(root.findAll('[data-rec-id]').map(row => row.text())).toEqual(original);
        expect(previews).toHaveLength(0);
        document.querySelector<HTMLButtonElement>('#recommendationPairCancel')!.click();
        await flushPromises();
        expect(root.findAll('[data-rec-id]').map(row => row.text())).toEqual(original);

        // Renaming/relocalizing a fresh saved read retains the pending chooser,
        // its selected machine identity and the row's real DOM identity.
        await third.get('button[title="Approve"]').trigger('click');
        await flushPromises();
        const select = document.querySelector<HTMLSelectElement>('#recommendationPairCounterpart')!;
        const selected = Array.from(select.options).find(option => option.textContent?.startsWith('Dana'))!.value;
        await selectDialogValue('recommendationPairCounterpart', selected);
        saved.recommendations[3]!.profile.name = 'Dana renamed';
        await context.queryClient.invalidateQueries({queryKey: activityKeys.recommendations(session.context, planId)});
        await flushPromises();
        context.locale.value = 'de';
        await flushPromises();
        expect(document.querySelector('#recommendationPairCounterpart')).toBe(select);
        expect(select.value).toBe(selected);
        expect(select.textContent).toContain('Dana renamed');
        expect(root.get(`[data-rec-id="${nextId}"]`).element).toBe(third.element);
        document.querySelector<HTMLButtonElement>('#recommendationPairConfirm')!.click();
        await flushPromises();
        expect(reviewStatus(root, recommendationId)).toBe('Ausstehend');
        expect(reviewStatus(root, jobId)).toBe('Ausstehend');
        expect(reviewStatus(root, nextId)).toBe('Genehmigt');
        expect(reviewStatus(root, '88888888-8888-4888-8888-888888888888')).toBe('Genehmigt');

        // Dirty reconciliation preserves the known pair through another fresh
        // server receipt; removal now acts once on exactly that chosen pair.
        await context.queryClient.invalidateQueries({queryKey: activityKeys.recommendations(session.context, planId)});
        await flushPromises();
        await root.get(`[data-rec-id="${nextId}"] button[title="Manuellen Vorgang entfernen"]`).trigger('click');
        await flushPromises();
        expect(root.findAll('[data-rec-id]').map(row => row.attributes('data-rec-id')).sort()).toEqual([recommendationId, jobId].sort());
        expect(document.querySelector('#recommendationPairDialog')).toBeNull();
        expect(JSON.stringify(previews)).not.toMatch(/rowIdentity|rowVersion|"key"/u);
        expect(requests.some(request => path(request).endsWith('/apply'))).toBe(false);
    });

    it('keeps separately staged opposite moves independent through their real review controls', async () => {
        const saved = reciprocalWorkspace();
        saved.recommendations = [];
        const {root} = await mounted(async request => path(request).endsWith('/warnings') ? json({warnings: []}) : workspaceResponse(saved));
        await stageMove(root, profileId);
        await stageMove(root, otherId, undefined, otherId, slotId);
        const first = root.get(`[data-rec-id][data-profile-id="${profileId}"]`);
        const second = root.get(`[data-rec-id][data-profile-id="${otherId}"]`);
        expect(first.text()).toContain('REASSIGNMENT');
        expect(second.text()).toContain('REASSIGNMENT');
        await first.get('button[title="Revert to Pending"]').trigger('click');
        await flushPromises();
        expect(first.text()).toContain('Pending');
        expect(second.text()).toContain('Approved');
        expect(document.querySelector('#recommendationPairDialog')).toBeNull();
        await first.get('button[title="Remove manual operation"]').trigger('click');
        await flushPromises();
        expect(root.findAll('[data-rec-id]').map(row => row.attributes('data-profile-id'))).toEqual([otherId]);
    });

    it('rejects a stale chosen saved leg without changing any review status', async () => {
        const saved = reciprocalWorkspace();
        const {root, context, requests} = await mounted(async request => path(request).endsWith('/warnings') ? json({warnings: []}) : workspaceResponse(saved));
        await root.get(`[data-rec-id="${nextId}"] button[title="Approve"]`).trigger('click');
        await flushPromises();
        const select = document.querySelector<HTMLSelectElement>('#recommendationPairCounterpart')!;
        const selected = Array.from(select.options).find(option => option.textContent?.startsWith('Dana'))!.value;
        await selectDialogValue('recommendationPairCounterpart', selected);
        saved.recommendations[3]!.status = 'REJECTED';
        await context.queryClient.invalidateQueries({queryKey: activityKeys.recommendations(session.context, planId)});
        await flushPromises();
        expect(select.value).toBe('');
        expect(document.querySelector<HTMLButtonElement>('#recommendationPairConfirm')!.disabled).toBe(true);
        expect(reviewStatus(root, nextId)).toBe('Pending');
        expect(reviewStatus(root, '88888888-8888-4888-8888-888888888888')).toBe('Rejected');
        document.querySelector<HTMLButtonElement>('#recommendationPairConfirm')!.click();
        await flushPromises();
        expect(reviewStatus(root, nextId)).toBe('Pending');
        expect(requests.some(request => path(request).endsWith('/warnings') || path(request).endsWith('/apply'))).toBe(false);
    });

    it('retires an unresolved chooser when its admitted permission retires', async () => {
        const saved = reciprocalWorkspace();
        let denied = false;
        let denyEntry = false;
        const {root, context, requests, router} = await mounted(async request => {
            if (denied && request.method === 'GET' || denyEntry && path(request).endsWith('/entry')) return new Response(JSON.stringify({type: 'about:blank', title: 'Forbidden', status: 403,
                detail: 'Access denied.', requestId: 'pair-grant-revoked', code: 'FORBIDDEN', messageKey: 'api:errors.FORBIDDEN', params: {}}),
                {status: 403, headers: {'Content-Type': 'application/problem+json', 'X-Surveyor-Context': session.context}});
            return workspaceResponse(saved);
        });
        await root.get(`[data-rec-id="${nextId}"] button[title="Approve"]`).trigger('click');
        await flushPromises();
        denied = true;
        await context.queryClient.invalidateQueries({queryKey: activityKeys.recommendations(session.context, planId)});
        await flushPromises();
        expect(document.querySelector('#recommendationPairDialog')).toBeNull();
        expect(root.find('[data-rec-id]').exists()).toBe(false);
        expect(requests.some(request => path(request).endsWith('/warnings') || path(request).endsWith('/apply'))).toBe(false);
        expect(context.queryClient.getQueryData(activityKeys.recommendations(session.context, planId))).toBeUndefined();
        denied = false;
        await router.push('/'); await flushPromises();
        await router.push('/activity/' + planId); await flushPromises();
        await vi.waitFor(() => expect(root.find('[data-rec-id]').exists()).toBe(true));
        denyEntry = true;
        await root.get('[data-recommendations-refresh]').trigger('click'); await flushPromises();
        expect(root.find('[data-rec-id]').exists()).toBe(false);
        expect(root.text()).not.toContain('Alex');
        expect(context.queryClient.getQueryData(activityKeys.recommendations(session.context, planId))).toBeUndefined();
    });

    it.each(['status', 'operation', 'removed'] as const)('retires pending intent when its saved row is %s', async change => {
        const saved = reciprocalWorkspace();
        const {root, context, requests} = await mounted(async () => workspaceResponse(saved));
        await root.get(`[data-rec-id="${nextId}"] button[title="Approve"]`).trigger('click');
        await flushPromises();
        if (change === 'status') saved.recommendations[2]!.status = 'REJECTED';
        else if (change === 'operation') {
            saved.recommendations[2]!.operation = 'ASSIGN';
            saved.recommendations[2]!.sourceItem = null;
        } else saved.recommendations.splice(2, 1);
        await context.queryClient.invalidateQueries({queryKey: activityKeys.recommendations(session.context, planId)});
        await flushPromises();
        expect(document.querySelector('#recommendationPairDialog')).toBeNull();
        expect(reviewStatus(root, recommendationId)).toBe('Pending');
        expect(reviewStatus(root, jobId)).toBe('Pending');
        expect(reviewStatus(root, '88888888-8888-4888-8888-888888888888')).toBe('Pending');
        expect(requests.some(request => path(request).endsWith('/warnings') || path(request).endsWith('/apply'))).toBe(false);
    });

    it('releases a pending counterpart choice through the real actor bootstrap boundary', async () => {
        const saved = reciprocalWorkspace();
        const otherSession = {...session, context: 'another-activity-actor-context', csrfToken: 'another-activity-actor-csrf'};
        let switched = false;
        const {root, context, requests} = await mounted(async request => {
            if (path(request).endsWith('/session')) switched = true;

            // Post-switch reads belong to the new actor too. An old response
            // header would correctly trigger another identity-recovery cycle.
            const projection = path(request).endsWith('/session') ? otherSession
                : {view: saved, completeReview: true, disclosure: 'complete'};
            return new Response(JSON.stringify(projection), {status: 200,
                headers: {'Content-Type': 'application/json', 'X-Surveyor-Context': switched ? otherSession.context : session.context}});
        });
        await root.get(`[data-rec-id="${nextId}"] button[title="Approve"]`).trigger('click');
        await flushPromises();
        expect(document.querySelector('#recommendationPairDialog')).not.toBeNull();
        await context.refreshSession(true);
        await flushPromises();
        expect(context.session.value?.context).toBe(otherSession.context);
        expect(document.querySelector('#recommendationPairDialog')).toBeNull();
        expect(requests.some(request => path(request).endsWith('/warnings') || path(request).endsWith('/apply'))).toBe(false);
    });
});
