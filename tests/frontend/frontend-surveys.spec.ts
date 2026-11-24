// @vitest-environment happy-dom

/** Exercise Survey detail/create/duplicate consumers through real shared command, draft and query owners.
 * Controlled HTTP separates personal ballots, collaborative recurrence, omitted grants and uncertain
 * creation from later read recovery; fixtures establish no database persistence or server authorization. */

import type {SessionViewContract, SurveyViewContract} from '../../src/types/shared/ApiSchemas';
import type {TestValueFactory, TestValueCallback, TestValueConsumer} from '../../src/types/tests/TestTypes';
import type {TestSessionProof} from '../../src/types/tests/TestIdentityTypes';

import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';
import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {prepareFrontendInputContracts} from '../support/frontendContracts';
import {mount} from '@vue/test-utils';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import {defineComponent, type Component} from 'vue';
import {createMemoryHistory, createRouter} from 'vue-router';
import {VueQueryPlugin} from '@tanstack/vue-query';
import I18NextVue from 'i18next-vue';
import {createFrontendContext, observeInitialDocument, frontendContextKey} from '../../src/frontend/app/context';
import {surveyKeys} from '../../src/frontend/app/queries/queryKeys';
import SurveyPage from '../../src/frontend/features/surveys/SurveyPage.vue';
import SurveyCreatePage from '../../src/frontend/features/surveys/SurveyCreatePage.vue';

beforeAll(() => prepareFrontendInputContracts([
    'getSurvey',
    'submitSurveyBallot',
    'getSurveyCreateEntry',
    'createSurvey',
]));

const surveyId = '11111111-1111-4111-8111-111111111111';
const profileId = '22222222-2222-4222-8222-222222222222';
const copyId = '33333333-3333-4333-8333-333333333333';
const session: SessionViewContract & TestSessionProof = {
    kind: 'account', context: 'surveys-ui-context-1234567890', csrfToken: 'surveys-ui-csrf-1234567890', locale: 'en',
    deployment: {buildId: 'fixture', apiCompatibility},
    activeProfile: {id: profileId, name: 'Survey participant'}, profiles: [{id: profileId, name: 'Survey participant'}],
    loginUrl: '/users/login', logoutUrl: '/users/logout', shell: {version: 'test', imprintUrl: '/imprint',
        privacyPolicyUrl: '/privacy', localLoginEnabled: true, oidcEnabled: false, oidcName: 'SSO'},
};
const survey: SurveyViewContract = {
    entityType: 'survey', id: surveyId, title: 'Monthly gathering', description: null,
    headerUrl: null, headerVersion: null, archived: false, profileName: session.activeProfile!.name,
    combinations: [{id: '11', weekday: 'MON', nthWeek: '1'}, {id: '12', weekday: 'FRI', nthWeek: 'LAST'}],
    ownAnswers: {}, responses: [], capabilities: {manageSettings: false, addCombination: true, submitBallot: true},
};
const cleanups: Array<TestValueFactory<Promise<void>>> = [];

afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) await cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
});

/** Encode controlled same-actor JSON with the fixture's comparison token, leaving generated decoding active. */
function json(value: unknown, status = 200): Response {
    return new Response(JSON.stringify(value), {status, headers: {'Content-Type': 'application/json',
            'X-Surveyor-Context': session.context, ETag: '"survey-fixture"'}});
}

/** Mount the selected Survey owner with its real router, query and initial-document context.
 * Controlled HTTP supplies all results; creation destinations use a small landing component and detail
 * mounts await their admitted read. Registered teardown unmounts before stopping/canceling local owners. */
async function mounted(component: Component, handler: TestValueCallback<Request, Promise<Response>>,
    path = `/survey/${surveyId}`) {
    const request = vi.fn((input: RequestInfo | URL) => handler(input as Request));
    const context = createFrontendContext({session}, true, request);
    context.hydrated.value = true;
    const router = createRouter({history: createMemoryHistory(), routes: [
            {path: '/survey/create', component},
            {path: '/survey/:surveyId/duplicate', component},
            {path: '/survey/:surveyId', component: path.endsWith('/duplicate') || path.endsWith('/create')
                    ? defineComponent({template: '<p>Created survey</p>'}) : component},
            {path: '/', component: defineComponent({template: '<p>Overview</p>'})},
        ]});
    await router.push(path);
    const stopInitial = observeInitialDocument(context, router);
    const root = mount(defineComponent({template: '<RouterView />'}), {attachTo: document.body, global: {
            plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}], [I18NextVue, {i18next: context.i18next}]],
            provide: {[frontendContextKey as symbol]: context},
        }});
    await flushPromises();
    cleanups.push(async () => {root.unmount(); stopInitial(); await context.queryClient.cancelQueries(); context.queryClient.clear();});
    if (component === SurveyPage) {
        await vi.waitFor(() => expect(context.queryClient.getQueryState(surveyKeys.detail(session.context, surveyId)))
            .toMatchObject({status: 'success'}));
        await flushPromises();
    }
    return {root, wrapper: root.findComponent(component), request, context, router};
}

describe('Survey production frontend consumers', () => {
    it('renders ordinary recurrence without inventing a personal ballot, empty result or action context', async () => {
        const ordinary: SurveyViewContract = structuredClone(survey);
        delete ordinary.description;
        delete ordinary.ownAnswers;
        delete ordinary.profileName;
        delete ordinary.responses;
        delete ordinary.capabilities;
        const {wrapper, request} = await mounted(SurveyPage, async () => json(ordinary));
        expect(wrapper.text()).toContain('Monthly gathering');
        expect(wrapper.text()).toContain('1. Monday of the month');
        expect(wrapper.find('#survey-ballot').exists()).toBe(false);
        expect(wrapper.find('#survey-add-combination').exists()).toBe(false);
        expect(wrapper.text()).not.toContain('No answers yet');
        expect(wrapper.find('input[type="radio"]').exists()).toBe(false);
        expect(wrapper.find('.alert-danger').exists()).toBe(false);
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
    });

    it('submits every displayed default No and keeps named results separate from the current ballot', async () => {
        let body: unknown;
        const {wrapper} = await mounted(SurveyPage, async request => {
            if (request.method === 'GET') return json({...survey, responses: [
                    {profileId: copyId, name: 'Another participant', answers: {'11': 'maybe'}},
                ]});
            body = await request.json();
            return json({changed: true});
        });
        expect(wrapper.get<HTMLInputElement>('#no-11').element.checked).toBe(true);
        expect(wrapper.get<HTMLInputElement>('#no-12').element.checked).toBe(true);
        expect(wrapper.text()).toContain('Another participant');
        expect(wrapper.findAll('table')[1]!.findAll('tbody td').map(cell => cell.text())).toEqual([
            'Another participant', 'maybe', 'no',
        ]);
        await wrapper.get('#survey-ballot').trigger('submit');
        await flushPromises();
        expect(body).toEqual({answers: {'11': 'no', '12': 'no'}});
    });

    it.each(['ballot', 'combination'] as const)('marks only the initiating %s form pending while the shared command blocks both', async kind => {

        // Hold the dispatched command independently of successful ordinary reads;
        // both forms share a lock, while only the initiating form owns progress.
        let settle!: TestValueConsumer<Response>;
        const {wrapper} = await mounted(SurveyPage, async request => {
            if (request.method === 'GET') return json(survey);
            return new Promise<Response>(resolve => { settle = resolve; });
        });
        const ballot = wrapper.get<HTMLButtonElement>('#survey-ballot button[type="submit"]');
        const combination = wrapper.get<HTMLButtonElement>('#survey-add-combination button[type="submit"]');
        const initiator = kind === 'ballot' ? ballot : combination;
        const sibling = kind === 'ballot' ? combination : ballot;
        if (kind === 'combination') await wrapper.get('#survey-add-weekday').setValue('TUE');
        await wrapper.get(kind === 'ballot' ? '#survey-ballot' : '#survey-add-combination').trigger('submit');
        await flushPromises();
        try {
            expect(initiator.element.disabled).toBe(true);
            expect(sibling.element.disabled).toBe(true);
            expect(initiator.attributes('aria-busy')).toBe('true');
            expect(sibling.attributes('aria-busy')).toBe('false');
            expect(initiator.find('.spinner-border').exists()).toBe(true);
            expect(sibling.find('.spinner-border').exists()).toBe(false);
        } finally {
            settle(json({changed: true}));
            await flushPromises();
        }
    });

    it('preserves a dirty ballot while admitting a newly added combination and named remote result', async () => {
        let current = structuredClone(survey);
        const {wrapper, context, request} = await mounted(SurveyPage, async () => json(current));
        expect(wrapper.text()).toContain('No answers yet…');
        await wrapper.get('#yes-11').setValue(true);
        const personalChoice = wrapper.get<HTMLInputElement>('#yes-11').element;
        delete current.capabilities;
        await context.queryClient.invalidateQueries({queryKey: surveyKeys.detail(session.context, surveyId)});
        await flushPromises();
        expect(wrapper.get('#yes-11').element).toBe(personalChoice);
        expect(personalChoice.checked).toBe(true);
        expect(personalChoice.disabled).toBe(true);
        expect(wrapper.find('#survey-ballot button[type="submit"]').exists()).toBe(false);
        await wrapper.get('#survey-ballot').trigger('submit');
        await flushPromises();
        expect(request.mock.calls.every(([sent]) => (sent as Request).method === 'GET')).toBe(true);
        current = {...survey, combinations: [...survey.combinations, {id: '13', weekday: 'SUN', nthWeek: '4'}],
            responses: [{profileId: copyId, name: 'Guest answer', answers: {'12': 'yes'}}]};
        await context.queryClient.invalidateQueries({queryKey: surveyKeys.detail(session.context, surveyId)});
        await flushPromises();
        expect(wrapper.get<HTMLInputElement>('#yes-11').element.checked).toBe(true);
        expect(wrapper.get<HTMLInputElement>('#no-13').element.checked).toBe(true);
        expect(wrapper.get<HTMLButtonElement>('#survey-ballot button[type="submit"]').element.disabled).toBe(false);
        expect(wrapper.text()).toContain('4. Sunday of the month');
        expect(wrapper.text()).toContain('Guest answer');
    });

    it('does not replay an uncertain ballot and retains its selected answers through recovery reads', async () => {
        const {wrapper, request, context} = await mounted(SurveyPage, async request => {
            if (request.method === 'GET') return json(survey);
            throw new TypeError('Ballot reply lost after dispatch');
        });
        await wrapper.get('#maybe-12').setValue(true);
        await wrapper.get('#survey-ballot').trigger('submit');
        await flushPromises();
        expect(wrapper.text()).toContain('The result is uncertain.');
        await wrapper.findAll('button').find(button => button.text() === 'Refresh')!.trigger('click');
        await flushPromises();
        expect(request.mock.calls.filter(([value]) => (value as Request).method === 'PUT')).toHaveLength(1);
        expect(wrapper.get<HTMLInputElement>('#maybe-12').element.checked).toBe(true);
    });

    it('submits the collaborative recurrence and retains it when its outcome is uncertain', async () => {
        let current: SurveyViewContract = structuredClone(survey);
        const bodies: unknown[] = [];
        const {wrapper, request, context} = await mounted(SurveyPage, async request => {
            if (request.method === 'GET') return json(current);
            bodies.push(await request.json());
            throw new TypeError('Combination reply lost');
        });
        expect(wrapper.find('button[aria-label="Entity settings"]').exists()).toBe(false);
        await wrapper.get('#survey-add-weekday').setValue('THU');
        await wrapper.get('#survey-add-nth').setValue('LAST');
        const weekday = wrapper.get<HTMLSelectElement>('#survey-add-weekday').element;
        delete current.capabilities;
        await context.queryClient.invalidateQueries({queryKey: surveyKeys.detail(session.context, surveyId)});
        await flushPromises();
        expect(wrapper.get('#survey-add-weekday').element).toBe(weekday);
        expect(weekday.value).toBe('THU');
        expect(weekday.disabled).toBe(true);
        expect(wrapper.find('#survey-add-combination button[type="submit"]').exists()).toBe(false);
        await wrapper.get('#survey-add-combination').trigger('submit');
        await flushPromises();
        expect(bodies).toEqual([]);
        current = structuredClone(survey);
        await context.queryClient.invalidateQueries({queryKey: surveyKeys.detail(session.context, surveyId)});
        await flushPromises();
        expect(wrapper.get('#survey-add-weekday').element).toBe(weekday);
        expect(wrapper.get<HTMLButtonElement>('#survey-add-combination button[type="submit"]').element.disabled).toBe(false);
        await wrapper.get('#survey-add-combination').trigger('submit');
        await flushPromises();
        expect(bodies).toEqual([{weekday: 'THU', nthWeek: 'LAST'}]);
        await context.queryClient.invalidateQueries({queryKey: surveyKeys.detail(session.context, surveyId)});
        await flushPromises();
        await wrapper.get('#survey-add-combination').trigger('submit');
        await flushPromises();
        expect(request.mock.calls.filter(([value]) => (value as Request).method === 'POST')).toHaveLength(1);
        expect(wrapper.get<HTMLSelectElement>('#survey-add-weekday').element.value).toBe('THU');
        expect(wrapper.get<HTMLSelectElement>('#survey-add-nth').element.value).toBe('LAST');
    });

    it('releases a confirmed ballot draft when the owning follow-up read fails', async () => {
        let saved = false;
        const {wrapper, router, request} = await mounted(SurveyPage, async request => {
            if (request.method === 'PUT') { saved = true; return json({changed: true}); }
            return saved ? failedRefresh() : json(survey);
        });
        await wrapper.get('#yes-11').setValue(true);
        await wrapper.get('#survey-ballot').trigger('submit');
        await flushPromises();
        expect(wrapper.get<HTMLInputElement>('#yes-11').element.checked).toBe(true);
        expect(wrapper.text()).toContain('Your change was saved, but the refreshed data could not be loaded.');
        const confirmation = vi.fn(() => false);
        vi.stubGlobal('confirm', confirmation);
        await router.push('/');
        await flushPromises();
        expect(router.currentRoute.value.path).toBe('/');
        expect(confirmation).not.toHaveBeenCalled();
        expect(request.mock.calls.filter(([value]) => (value as Request).method === 'PUT')).toHaveLength(1);
    });

    it('clears a confirmed new combination when its owning follow-up read fails', async () => {
        let saved = false;
        const {wrapper, request} = await mounted(SurveyPage, async request => {
            if (request.method === 'POST') { saved = true; return json({changed: true}); }
            return saved ? failedRefresh() : json(survey);
        });
        await wrapper.get('#survey-add-weekday').setValue('TUE');
        await wrapper.get('#survey-add-nth').setValue('LAST');
        await wrapper.get('#survey-add-combination').trigger('submit');
        await flushPromises();
        expect(wrapper.get<HTMLSelectElement>('#survey-add-weekday').element.value).toBe('MON');
        expect(wrapper.get<HTMLSelectElement>('#survey-add-nth').element.value).toBe('1');
        expect(wrapper.text()).toContain('Your change was saved, but the refreshed data could not be loaded.');
        expect(request.mock.calls.filter(([value]) => (value as Request).method === 'POST')).toHaveLength(1);
    });

    it('keeps identical recurrence rows independent when one row is removed', async () => {
        let submitted: unknown;
        const {wrapper} = await mounted(SurveyCreatePage, async request => {
            if (request.method === 'GET') return json({entry: {kind: 'render'}, context: {}});
            submitted = JSON.parse(String((await request.formData()).get('data')));
            return json({id: copyId}, 201);
        }, '/survey/create');
        await wrapper.get('#title').setValue('Independent recurring rows');
        await wrapper.get('#addCombinationBtn').trigger('click');
        const rows = wrapper.findAll('#combinationTable tr');
        expect(rows).toHaveLength(2);
        for (const row of rows) {
            expect(row.findAll('select').map(select => (select.element as HTMLSelectElement).value)).toEqual(['MON', '1']);
        }
        const retained = rows[1]!.element;

        // A recurrence value is not a DOM identity: removing its identical peer
        // must retain the other actual controls and their later independent edit.
        await rows[0]!.get('.remove-combination-btn').trigger('click');
        expect(wrapper.findAll('#combinationTable tr')).toHaveLength(1);
        expect(wrapper.get('#combinationTable tr').element).toBe(retained);
        await wrapper.get('#combinationTable tr').findAll('select')[0]!.setValue('THU');
        await wrapper.get('#combinationTable tr').findAll('select')[1]!.setValue('4');
        await wrapper.get('#surveyForm').trigger('submit');
        await flushPromises();
        expect(submitted).toEqual({title: 'Independent recurring rows', description: '',
            combinations: [{weekday: 'THU', nthWeek: '4'}]});
    });

    it('keeps the last recurring choice editable and submits the retained draft', async () => {
        let submitted: unknown;
        const {wrapper, request, router} = await mounted(SurveyCreatePage, async request => {
            if (request.method === 'GET') return json({entry: {kind: 'render'}, context: {}});
            submitted = JSON.parse(String((await request.formData()).get('data')));
            return json({id: copyId}, 201);
        }, '/survey/create');
        await wrapper.get('#title').setValue('Keep my survey');
        await wrapper.get('#description').setValue('Keep my entered instructions');
        expect(wrapper.get<HTMLButtonElement>('.remove-combination-btn').element.disabled).toBe(true);
        await wrapper.get('.remove-combination-btn').trigger('click');
        expect(wrapper.get<HTMLInputElement>('#title').element.value).toBe('Keep my survey');
        expect(wrapper.get<HTMLTextAreaElement>('#description').element.value).toBe('Keep my entered instructions');
        expect(router.currentRoute.value.path).toBe('/survey/create');
        expect(wrapper.findAll('#combinationTable tr')).toHaveLength(1);
        expect(wrapper.text()).not.toMatch(/Group Permissions|Administrators|Linked event/u);
        await wrapper.get('#addCombinationBtn').trigger('click');
        const second = wrapper.findAll('#combinationTable tr')[1]!;
        await second.findAll('select')[0]!.setValue('FRI');
        await second.findAll('select')[1]!.setValue('LAST');
        await wrapper.get('#surveyForm').trigger('submit');
        await flushPromises();
        expect(request.mock.calls.filter(([value]) => (value as Request).method === 'POST')).toHaveLength(1);
        expect(submitted).toEqual({title: 'Keep my survey', description: 'Keep my entered instructions',
            combinations: [{weekday: 'MON', nthWeek: '1'}, {weekday: 'FRI', nthWeek: 'LAST'}]});
        expect(router.currentRoute.value.path).toBe(`/survey/${copyId}`);
    });

    it('explains a duplicate existing combination through shared information feedback without writing', async () => {
        const {wrapper, request, context} = await mounted(SurveyPage, async () => json(survey));
        await wrapper.get('#survey-add-combination').trigger('submit');
        await flushPromises();
        expect(request.mock.calls.filter(([value]) => (value as Request).method === 'POST')).toHaveLength(0);
        const notice = wrapper.get('.alert-info');
        expect(notice.text()).toContain(context.messages.value.t('survey.combinationAlreadyPresent'));
        expect(wrapper.find('.alert-warning').exists()).toBe(false);
        expect(wrapper.get<HTMLSelectElement>('#survey-add-weekday').element.value).toBe('MON');

        // Message identity belongs to the common feedback owner, so translating
        // a retained result does not leave old-language feature text behind.
        context.locale.value = 'de';
        await flushPromises();
        expect(notice.text()).toContain(context.messages.value.t('survey.combinationAlreadyPresent'));
    });

    it('explains a duplicate added since the last read without an uncertainty warning or automatic replay', async () => {
        const {wrapper, request, context} = await mounted(SurveyPage, async request => {
            if (request.method === 'GET') return json(survey);
            return json({type: 'urn:surveyor:problem:survey-combination-exists', title: 'Already present', status: 409,
                detail: 'This combination is already present.', requestId: 'survey-duplicate',
                code: 'SURVEY_COMBINATION_EXISTS', messageKey: 'survey.combinationAlreadyPresent', params: {}}, 409);
        });
        await wrapper.get('#survey-add-weekday').setValue('TUE');
        await wrapper.get('#survey-add-combination').trigger('submit');
        await flushPromises();
        expect(wrapper.get('.alert-info').text()).toContain(context.messages.value.t('survey.combinationAlreadyPresent'));
        expect(wrapper.find('.alert-warning').exists()).toBe(false);
        expect(wrapper.get<HTMLButtonElement>('#survey-add-combination button').element.disabled).toBe(false);
        expect(wrapper.get<HTMLSelectElement>('#survey-add-weekday').element.value).toBe('TUE');
        expect(request.mock.calls.filter(([value]) => (value as Request).method === 'POST')).toHaveLength(1);
    });

    it.each(['title', 'duplicate'] as const)('explains %s creation validation and preserves the complete editable draft', async failure => {
        const {wrapper, request, context} = await mounted(SurveyCreatePage, async () => json({entry: {kind: 'render'}, context: {}}),
            '/survey/create');
        await wrapper.get('#title').setValue(failure === 'title' ? '   ' : 'Keep my survey');
        await wrapper.get('#description').setValue('Keep my instructions');
        if (failure === 'duplicate') await wrapper.get('#addCombinationBtn').trigger('click');
        await wrapper.get('#surveyForm').trigger('submit');
        await flushPromises();
        const key = failure === 'title' ? 'survey.titleInvalid' : 'survey.combinationAlreadyPresent';
        expect(wrapper.text()).toContain(context.messages.value.t(key));
        expect(request.mock.calls.filter(([value]) => (value as Request).method === 'POST')).toHaveLength(0);
        expect(wrapper.get<HTMLTextAreaElement>('#description').element.value).toBe('Keep my instructions');
        expect(wrapper.findAll('#combinationTable tr')).toHaveLength(failure === 'duplicate' ? 2 : 1);
        context.locale.value = 'de';
        await flushPromises();
        expect(wrapper.text()).toContain(context.messages.value.t(key));
    });

    it('keeps an uncertain creation and its selected File without automatic multipart replay', async () => {
        const {wrapper, request, context} = await mounted(SurveyCreatePage, async request => {
            if (request.method === 'GET') return json({entry: {kind: 'render'}, context: {}});
            throw new TypeError('Survey creation reply lost');
        }, '/survey/create');
        await wrapper.get('#title').setValue('Unconfirmed survey');
        const chooser = wrapper.get<HTMLInputElement>('#headerImg').element;
        const transfer = new DataTransfer();
        const file = new File(['header'], 'chosen.png', {type: 'image/png'});
        transfer.items.add(file);
        chooser.files = transfer.files;
        chooser.dispatchEvent(new Event('change', {bubbles: true}));
        await wrapper.get('#surveyForm').trigger('submit');
        await flushPromises();
        expect(wrapper.text()).toContain('Creation could not be confirmed.');
        await context.queryClient.invalidateQueries({queryKey: surveyKeys.creation(session.context)});
        await flushPromises();
        await wrapper.get('#surveyForm').trigger('submit');
        await flushPromises();
        expect(request.mock.calls.filter(([value]) => (value as Request).method === 'POST')).toHaveLength(1);
        expect(wrapper.get<HTMLInputElement>('#title').element.value).toBe('Unconfirmed survey');
        expect(chooser.files?.[0]).toBe(file);
    });

    it('seeds a duplicate with saved instructions and canonical occurrences while keeping the copy independent', async () => {
        const copied = {title: 'Saved recurring survey', description: 'Saved instructions\nChoose a recurring day',
            combinations: [{weekday: 'TUE', nthWeek: '3'}, {weekday: 'SAT', nthWeek: 'LAST'}]};
        let submitted: unknown;
        const {wrapper, context} = await mounted(SurveyCreatePage, async request => {
            if (request.method === 'GET') {
                return new URL(request.url).pathname.endsWith('/duplicate') ? json(copied)
                    : json({entry: {kind: 'render'}, context: {}});
            }
            submitted = JSON.parse(String((await request.formData()).get('data')));
            return json({id: copyId}, 201);
        }, `/survey/${surveyId}/duplicate`);

        // Every displayed field starts from the admitted copy. Ballots and the
        // original image never enter this new creation draft or chooser.
        const description = wrapper.get<HTMLTextAreaElement>('#description');
        expect(description.element.value).toBe(copied.description);
        const rows = wrapper.findAll('#combinationTable tr');
        expect(rows).toHaveLength(2);
        expect(rows[0]!.findAll('select').map(select => (select.element as HTMLSelectElement).value)).toEqual(['TUE', '3']);
        expect(rows[1]!.findAll('select').map(select => (select.element as HTMLSelectElement).value)).toEqual(['SAT', 'LAST']);
        expect(new Set(rows.map(row => row.attributes('id'))).size).toBe(2);
        expect(wrapper.get<HTMLInputElement>('#headerImg').element.files).toHaveLength(0);

        // Refreshing copy admission must retain edited instructions and the same
        // textarea node instead of reinitializing from a remote source again.
        await description.setValue('Local copy instructions');
        await context.queryClient.invalidateQueries({queryKey: surveyKeys.duplicate(session.context, surveyId)});
        await flushPromises();
        expect(wrapper.get('#description').element).toBe(description.element);
        expect(description.element.value).toBe('Local copy instructions');
        await wrapper.get('#surveyForm').trigger('submit');
        await flushPromises();
        expect(submitted).toEqual({...copied, description: 'Local copy instructions'});
    });
});

/** A known read rejection keeps saved state readable and has no retry timer. */
function failedRefresh(): Response {
    return json({type: 'about:blank', title: 'Refresh rejected', status: 400, detail: 'Refresh unavailable.',
        requestId: 'survey-follow-up', code: 'VALIDATION_FAILED', messageKey: 'api:errors.VALIDATION_FAILED', params: {}}, 400);
}
