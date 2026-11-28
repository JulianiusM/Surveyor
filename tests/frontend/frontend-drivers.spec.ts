// @vitest-environment happy-dom

/** Exercise real Drivers detail/create/duplicate consumers, shared list controls and generated requests.
 * Controlled projections and command outcomes expose revoked action context, lexical/file drafts and
 * acknowledged versus uncertain writes; database persistence and browser drag geometry belong elsewhere. */

import type {
    DriversItemViewContract,
    DriversListViewContract,
    SessionViewContract,
} from '../../src/types/shared/ApiSchemas';
import type {TestValueFactory, TestValueCallback, TestValueConsumer} from '../../src/types/tests/TestTypes';
import type {TestSessionProof} from '../../src/types/tests/TestIdentityTypes';

import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';
import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {permissionCreationFixture, prepareFrontendInputContracts} from '../support/frontendContracts';
import {mount} from '@vue/test-utils';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import {defineComponent, type Component} from 'vue';
import {createMemoryHistory, createRouter} from 'vue-router';
import {VueQueryPlugin} from '@tanstack/vue-query';
import I18NextVue from 'i18next-vue';
import {createFrontendContext, observeInitialDocument, frontendContextKey} from '../../src/frontend/app/context';
import {driversKeys} from '../../src/frontend/app/queries/queryKeys';
import DriversPage from '../../src/frontend/features/drivers/DriversPage.vue';
import DriversCreatePage from '../../src/frontend/features/drivers/DriversCreatePage.vue';
import EntityAssignees from '../../src/frontend/components/entity/EntityAssignees.vue';
import EntityAssignmentActions from '../../src/frontend/components/entity/EntityAssignmentActions.vue';
import EntityListCreation from '../../src/frontend/components/entity/EntityListCreation.vue';

beforeAll(() => prepareFrontendInputContracts([
    'getDriversDuplicate',
    'getDriversCreateEntry',
    'createDriversList',
]));

const listId = '11111111-1111-4111-8111-111111111111';
const itemId = '22222222-2222-4222-8222-222222222222';
const secondId = '33333333-3333-4333-8333-333333333333';
const session: SessionViewContract & TestSessionProof = {
    kind: 'account', context: 'drivers-ui-context-1234567890', csrfToken: 'drivers-ui-csrf-1234567890', locale: 'en',
    deployment: {buildId: 'fixture', apiCompatibility},
    activeProfile: {id: secondId, name: 'Offering profile'}, profiles: [{id: secondId, name: 'Offering profile'}],
    loginUrl: '/users/login', logoutUrl: '/users/logout', shell: {version: 'test', imprintUrl: '/imprint',
        privacyPolicyUrl: '/privacy', localLoginEnabled: true, oidcEnabled: false, oidcName: 'SSO'},
};
const definitions = permissionCreationFixture('drivers', 'guest');
const item: DriversItemViewContract = {id: itemId, driverName: 'Offering profile', description: 'Outbound',
    position: 1, maxAssignees: 2, assignedCount: 1, selfAssigned: false, assignees: [{name: 'Passenger', assignmentId: '7'}],
    capabilities: {showCapacityEdit: true, editTitle: true, editDescription: true, editCapacity: true, removeItem: true, removeAssignments: true},
    editToken: '"edit-item-original"'};
const list: DriversListViewContract = {entityType: 'drivers', id: listId, title: 'Shared journeys',
    description: 'Two rides', headerUrl: null, headerVersion: null, orderToken: '"order-original"', currentEventId: null,
    currentEventUrl: null, archived: false, inheritedArchived: false, counters: {participants: 1, open: 2, empty: 1},
    capabilities: {editTitle: true, editDescription: true, selfAssign: true, addItem: true, reorder: true, manageSettings: true},
    items: [item, {...item, id: secondId, description: 'Return', position: 2, assignedCount: 0, assignees: []}]};
const cleanups: Array<TestValueFactory<Promise<void>>> = [];

afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) await cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
});

/** Encode controlled same-actor JSON with the original fixture comparison token. */
function json(value: unknown, status = 200): Response {
    return new Response(JSON.stringify(value), {status, headers: {'Content-Type': 'application/json',
            'X-Surveyor-Context': session.context, ETag: '"original"'}});
}

/** Mount the selected Drivers owner with real route/query/initial-document lifetimes and controlled HTTP.
 * Creation destinations use a small landing component; detail mounts wait for their admitted read.
 * Registered teardown unmounts, stops document observation and cancels/clears the fixture's query cache. */
async function mounted(component: Component, handler: TestValueCallback<Request, Promise<Response>>,
    path = `/drivers/${listId}`) {
    const request = vi.fn((input: RequestInfo | URL) => handler(input as Request));
    const context = createFrontendContext({session}, true, request);
    context.hydrated.value = true;
    const router = createRouter({history: createMemoryHistory(), routes: [
            {path: '/drivers/create', component},
            {path: '/drivers/:listId/duplicate', component},
            {path: '/drivers/:listId', component: path.endsWith('/duplicate') || path.endsWith('/create')
                    ? defineComponent({template: '<p>Created</p>'}) : component},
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
    if (component === DriversPage) {
        await vi.waitFor(() => expect(context.queryClient.getQueryState(driversKeys.detail(session.context, listId)))
            .toMatchObject({status: 'success'}));
        await flushPromises();
    }
    return {root, wrapper: root.findComponent(component), request, context, router};
}

describe('Drivers production frontend consumers', () => {
    it('retires both shared personal actions when refreshed method authority is denied', async () => {
        const projection = {...list, items: [item, {...item, id: secondId, selfAssigned: true}]};
        const {wrapper, context, request} = await mounted(DriversPage, async () => json(projection));
        expect(wrapper.findAllComponents(EntityAssignmentActions).every(action => action.find('button').exists())).toBe(true);

        // Preserve list and row readability while withdrawing actual write authority, including a stale capacity display hint.
        const withdrawn = {...item, capabilities: {...item.capabilities!, editCapacity: false, showCapacityEdit: true}};
        context.queryClient.setQueryData(driversKeys.detail(session.context, listId),
            {data: {...projection, items: [withdrawn, projection.items[1]!],
                capabilities: {...list.capabilities, selfAssign: false}}, etag: '"revoked"'});
        await flushPromises();
        const actions = wrapper.findAllComponents(EntityAssignmentActions);
        expect(actions.every(action => !action.find('button').exists())).toBe(true);
        for (const action of actions) action.vm.$emit('toggle');
        const capacity = wrapper.get(`[data-item-id="${itemId}"]`).findAll('td')[3]!;
        expect(capacity.attributes('data-edit')).toBeUndefined();
        await capacity.trigger('dblclick');
        await flushPromises();
        expect(capacity.find('input').exists()).toBe(false);
        expect(wrapper.text()).toContain('Passenger');
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
    });

    it.each(([
        {control: '#quick-description', value: 'x'.repeat(65536), message: 'Description: Use no more than 65535 characters.'},
        {control: '#quick-max', value: '2147483648', message: 'Max #: Enter a number no greater than 2147483647.'},
    ]).filter(row => row.control === '#quick-description'))('explains rejected ride input in $control while retaining the readonly driver and draft', async ({control, value, message}) => {
        const {wrapper, request} = await mounted(DriversPage, async () => json(list));
        await wrapper.get(control).setValue(value);
        const retained = wrapper.get<HTMLInputElement>(control).element;
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        expect(wrapper.get('.alert-danger').text()).toBe(message);
        expect(wrapper.get('.alert-danger').classes()).toContain('frontend-notification');
        expect(wrapper.get<HTMLInputElement>(control).element).toBe(retained);
        expect(retained.value).toBe(value);
        expect(wrapper.get<HTMLInputElement>('#quick-title').element.value).toBe(session.activeProfile!.name);
        expect(request.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
    });

    it.each(['before'] as const)('previews the %s edge and submits that exact Drivers position once', async edge => {
        const writes: unknown[] = [];
        const {wrapper} = await mounted(DriversPage, async request => {
            if (request.method === 'PUT') { writes.push(await request.json()); return json({changed: true}); }
            return json(list);
        });
        const moving = wrapper.get('[data-item-id="' + secondId + '"]');
        const target = wrapper.get('[data-item-id="' + itemId + '"]');
        vi.spyOn(target.element, 'getBoundingClientRect').mockReturnValue({top: 100, height: 60} as DOMRect);
        await moving.trigger('dragstart');
        await target.trigger('dragover', {clientY: 110});
        expect(moving.classes()).toContain('frontend-reorder-dragging');
        expect(target.classes()).toContain('frontend-reorder-' + edge);
        expect(writes).toEqual([]);
        await target.trigger('drop');
        await flushPromises();
        expect(writes).toEqual([{itemIds: [secondId, itemId]}]);
        expect(wrapper.find('.frontend-reorder-before, .frontend-reorder-after, .frontend-reorder-dragging').exists()).toBe(false);
        await target.trigger('drop');
        expect(writes).toHaveLength(1);
    });

    it('clears Drivers insertion feedback when the real reorder capability is revoked', async () => {
        const {wrapper, context, request} = await mounted(DriversPage, async () => json(list));
        const moving = wrapper.get('[data-item-id="' + secondId + '"]');
        const target = wrapper.get('[data-item-id="' + itemId + '"]');
        await moving.trigger('dragstart');
        await target.trigger('dragover', {clientY: 0});
        expect(target.classes()).toContain('frontend-reorder-before');
        context.queryClient.setQueryData(driversKeys.detail(session.context, listId),
            {data: {...list, capabilities: {...list.capabilities, reorder: false}}, etag: '"revoked"'});
        await flushPromises();
        expect(wrapper.find('.frontend-reorder-before, .frontend-reorder-after, .frontend-reorder-dragging').exists()).toBe(false);
        await target.trigger('drop');
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
    });

    it('renders ordinary ride content without fabricated action context or removal handles', async () => {
        const limited: DriversListViewContract = structuredClone(list);
        delete limited.capabilities;
        delete limited.orderToken;
        delete limited.inheritedArchived;
        for (const offer of limited.items) {
            delete offer.capabilities;
            delete offer.editToken;
            for (const person of offer.assignees) delete person.assignmentId;
        }
        const {wrapper, request} = await mounted(DriversPage, async () => json(limited));
        expect(wrapper.text()).toContain('Offering profile');
        expect(wrapper.text()).toContain('Passenger');
        expect(wrapper.find('#quick-title').exists()).toBe(false);
        expect(wrapper.find('tbody button').exists()).toBe(false);
        expect(wrapper.find('tbody input').exists()).toBe(false);
        expect(wrapper.find('.alert-danger').exists()).toBe(false);
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
    });

    it('renders offering identity and passenger controls through the shared list presentation', async () => {
        const writes: string[] = [];
        const {wrapper} = await mounted(DriversPage, async request => {
            if (request.method === 'GET') return json(list);
            writes.push(request.method + ' ' + new URL(request.url).pathname);
            return json({itemId, assigned: true, assignedCount: 2});
        });
        expect(wrapper.findAllComponents(EntityAssignees)).toHaveLength(2);
        expect(wrapper.findAllComponents(EntityAssignmentActions)).toHaveLength(2);
        expect(wrapper.findAll('thead th').map(cell => cell.text())).toEqual(['Driver', 'Description', 'Assignees', 'Assigned / Max', 'Action']);
        expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false);
        expect(wrapper.get<HTMLInputElement>('#quick-title').element.value).toBe('Offering profile');
        expect(wrapper.get('#quick-title').attributes('readonly')).toBeDefined();
        const row = wrapper.get(`[data-item-id="${itemId}"]`);
        expect(row.findAll('td')[0]!.text()).toBe('Offering profile');
        expect(row.findAll('td')[0]!.attributes('tabindex')).toBeUndefined();
        await row.findAll('button').find(button => button.text() === 'Take')!.trigger('click');
        await flushPromises();
        expect(writes).toEqual([`PUT /api/v1/drivers-lists/${listId}/items/${itemId}/self-assignment`]);
    });

    it('keeps the initiating list control busy and focused when a blocked sibling emits another assignment', async () => {

        // Hold only assignment delivery; the real parent must reject a delayed
        // sibling event while preserving the first control's operation identity.
        let complete!: TestValueConsumer<Response>;
        const {wrapper, request} = await mounted(DriversPage, async request => {
            if (request.method === 'PUT') return new Promise<Response>(resolve => {complete = resolve;});
            return json(list);
        });
        await wrapper.get('#quick-description').setValue('Keep this separate offer draft');
        const assignments = wrapper.findAllComponents(EntityAssignmentActions);
        const first = assignments[0]!.get<HTMLButtonElement>('button');
        first.element.focus();
        await first.trigger('click');
        await flushPromises();
        expect(first.attributes('aria-busy')).toBe('true');
        expect(assignments[1]!.get('button').attributes('aria-busy')).toBe('false');

        // A delayed child event must still meet the parent's current admission.
        // It cannot replace the active initiator merely because it was rendered earlier.
        assignments[1]!.vm.$emit('toggle');
        await flushPromises();
        expect(first.attributes('aria-busy')).toBe('true');
        expect(assignments[1]!.get('button').attributes('aria-busy')).toBe('false');
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'PUT')).toHaveLength(1);

        complete(json({listId, itemId, selfAssigned: true, assignedCount: 2, maxAssignees: 2}));
        await flushPromises();
        expect(first.attributes('aria-busy')).toBe('false');
        expect(document.activeElement).toBe(first.element);
        expect(wrapper.get<HTMLInputElement>('#quick-description').element.value).toBe('Keep this separate offer draft');
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'POST')).toHaveLength(0);
    });

    it('keeps an uncertain passenger command separate from manual review of a new ride offer', async () => {
        const {wrapper, request, context} = await mounted(DriversPage, async request => {
            if (request.method === 'GET') return json(list);
            throw new TypeError('Assignment response lost after send');
        });
        const row = wrapper.get(`[data-item-id="${itemId}"]`);
        await row.findAll('button').find(button => button.text() === 'Take')!.trigger('click');
        await flushPromises();
        expect(wrapper.text()).toContain('The result is uncertain.');
        expect(wrapper.text()).not.toContain(context.messages.value.t('drivers.reviewUnknownItem'));
        expect(wrapper.findAll('button').filter(button => button.text() === 'Review changes')).toHaveLength(0);
        expect(request.mock.calls.filter(([value]) => (value as Request).method === 'PUT')).toHaveLength(1);
    });

    it('duplicates root fields and permissions through the shared form without copying rides', async () => {
        let submitted: unknown;
        const {wrapper, router} = await mounted(DriversCreatePage, async request => {
            const url = new URL(request.url);
            if (url.pathname.endsWith('/duplicate')) return json({title: 'Copied journeys', description: 'Copied description', eventId: null,
                selectedEvent: null, formContext: definitions});
            if (url.pathname.endsWith('/create-entry')) return json({entry: {kind: 'render'}, context: definitions, selectedEvent: null});
            if (url.pathname.endsWith('/events')) return json({items: [], nextCursor: null, previousCursor: null});
            const form = await request.formData();
            submitted = JSON.parse(String(form.get('data')));
            return json({id: secondId}, 201);
        }, `/drivers/${listId}/duplicate`);
        expect(wrapper.findComponent(EntityListCreation).exists()).toBe(true);
        expect(wrapper.get<HTMLInputElement>('#create-title').element.value).toBe('Copied journeys');
        expect(wrapper.findAll('tbody tr')).toHaveLength(0);
        const permissions = wrapper.get('[data-creation-permissions]');
        const toggle = permissions.get('.accordion-header > button');
        expect(toggle.attributes('aria-expanded')).toBe('false');
        expect(permissions.get('[role="region"]').isVisible()).toBe(false);
        await toggle.trigger('click');
        await permissions.get('[data-creation-permission-audience]').setValue('guest');
        const guestPermission = permissions.get<HTMLSelectElement>('[data-creation-capability="resource.read"]');
        await guestPermission.setValue('allow');
        await toggle.trigger('click');
        expect(permissions.get('[role="region"]').isVisible()).toBe(false);
        await toggle.trigger('click');
        expect(permissions.get('[data-creation-capability="resource.read"]').element).toBe(guestPermission.element);
        expect(permissions.get<HTMLSelectElement>('[data-creation-permission-audience]').element.value).toBe('guest');
        await toggle.trigger('click');
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        expect(submitted).toEqual({title: 'Copied journeys', description: 'Copied description', eventId: null,
            permissions: {groups: [], policies: [{target: {kind: 'audience', audience: 'guest'},
                cells: [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]}]}});
        expect(router.currentRoute.value.path).toBe(`/drivers/${secondId}`);
    });

    it('supplies the offering profile and native raw Quick Add values without Packing controls', async () => {
        let current: DriversListViewContract = structuredClone(list);
        const submitted: unknown[] = [];
        const {wrapper, context} = await mounted(DriversPage, async request => {
            if (request.method === 'POST') {
                submitted.push(await request.json());
                return json({id: itemId}, 201);
            }
            return json(current);
        });
        expect(wrapper.get<HTMLInputElement>('#quick-title').element.value).toBe(session.activeProfile!.name);
        expect(wrapper.get<HTMLInputElement>('#quick-title').element.readOnly).toBe(true);
        expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false);
        expect(wrapper.text()).not.toContain('Everyone');
        const capacity = wrapper.get<HTMLInputElement>('#quick-max');
        const original = capacity.element;
        original.focus();
        await capacity.setValue('01');
        await wrapper.get('#quick-description').setValue('  pickup stays padded  ');
        expect(wrapper.get('#quick-max').element).toBe(original);
        expect(document.activeElement).toBe(original);

        // Missing command context keeps this dirty form mounted and disabled;
        // deliberate restoration does not submit or replace its raw values.
        delete current.capabilities;
        await context.queryClient.invalidateQueries({queryKey: driversKeys.detail(session.context, listId)});
        await flushPromises();
        expect(wrapper.get('#quick-max').element).toBe(original);
        expect(wrapper.get<HTMLInputElement>('#quick-description').element.value).toBe('  pickup stays padded  ');
        expect(original.disabled).toBe(true);
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        expect(submitted).toEqual([]);
        current = structuredClone(list);
        await context.queryClient.invalidateQueries({queryKey: driversKeys.detail(session.context, listId)});
        await flushPromises();

        // The original native Vue number input normalizes 01 to 1 on change
        // and on an unrelated rerender; the shared chooser keeps that lifecycle.
        expect(original.value).toBe('1');
        expect(capacity.attributes('name')).toBeUndefined();
        expect(capacity.attributes('min')).toBe('1');
        expect(wrapper.get('#quick-title').attributes('name')).toBeUndefined();
        expect(wrapper.get('#quick-description').attributes('name')).toBeUndefined();
        await capacity.setValue('');
        await wrapper.get('form').trigger('submit'); await flushPromises();
        expect(submitted).toEqual([{title: session.activeProfile!.name, description: '  pickup stays padded  ', maxAssignees: 1}]);
        expect(wrapper.get<HTMLInputElement>('#quick-description').element.value).toBe('');
        expect(wrapper.get<HTMLInputElement>('#quick-max').element.value).toBe('1');
        await wrapper.get('form').trigger('submit'); await flushPromises();
        expect(submitted).toEqual([{title: session.activeProfile!.name, description: '  pickup stays padded  ', maxAssignees: 1},
            {title: session.activeProfile!.name, description: '', maxAssignees: 1}]);
    });

    it('keeps a pending or uncertain ride offer and never replays it during read recovery', async () => {

        // Reject only after the generated creation request has dispatched. Later
        // reads are successful projections, never acknowledgement of that offer.
        let reject!: TestValueConsumer<Error>;
        const {wrapper, request, context} = await mounted(DriversPage, async request => {
            if (request.method === 'POST') return new Promise<Response>((_resolve, failure) => {reject = failure;});
            return json(list);
        });
        await wrapper.get('#quick-description').setValue('Unconfirmed pickup');
        await wrapper.get('form').trigger('submit'); await flushPromises();
        expect(wrapper.get('#quick-description').attributes('disabled')).toBeDefined();
        await wrapper.get('form').trigger('submit'); await flushPromises();
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'POST')).toHaveLength(1);
        reject(new Error('Reply lost after dispatch')); await flushPromises();
        expect(wrapper.text()).toContain('The result is uncertain.');
        expect(wrapper.get<HTMLInputElement>('#quick-description').element.value).toBe('Unconfirmed pickup');
        await context.queryClient.invalidateQueries({queryKey: driversKeys.detail(session.context, listId)});
        await flushPromises();
        await wrapper.get('form').trigger('submit'); await flushPromises();
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'POST')).toHaveLength(1);
        expect(wrapper.get<HTMLInputElement>('#quick-description').element.value).toBe('Unconfirmed pickup');
        vi.stubGlobal('confirm', vi.fn(() => true));
        await wrapper.findAll('button').find(button => button.text() === 'Review changes')!.trigger('click');
        await flushPromises();
        expect(wrapper.get('#quick-description').attributes('disabled')).toBeUndefined();
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'POST')).toHaveLength(1);
    });

    it('releases a confirmed ride draft even when its owning follow-up read fails', async () => {
        let saved = false;
        const {wrapper, request} = await mounted(DriversPage, async request => {
            if (request.method === 'POST') {saved = true; return json({id: itemId}, 201);}
            if (saved) return json({type: 'about:blank', title: 'Read rejected', status: 400, detail: 'Refresh unavailable.',
                requestId: 'drivers-follow-up', code: 'VALIDATION_FAILED', messageKey: 'api:errors.VALIDATION_FAILED', params: {}}, 400);
            return json(list);
        });
        await wrapper.get('#quick-description').setValue('Confirmed pickup');
        await wrapper.get('#quick-max').setValue('3');
        await wrapper.get('form').trigger('submit'); await flushPromises();
        expect(wrapper.get<HTMLInputElement>('#quick-description').element.value).toBe('');
        expect(wrapper.get<HTMLInputElement>('#quick-max').element.value).toBe('1');
        expect(wrapper.text()).toContain('Your change was saved, but the refreshed data could not be loaded.');
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'POST')).toHaveLength(1);
    });

    it.each(([
        {control: '#create-title', value: 'x'.repeat(256), message: 'Title: Use no more than 255 characters.'},
        {control: '#create-description', value: 'x'.repeat(65536), message: 'Description: Use no more than 65535 characters.'},
    ]).filter(row => row.control === '#create-title'))('explains a pasted Drivers creation error in $control before uploading its retained image', async ({control, value, message}) => {
        const {wrapper, request, context} = await mounted(DriversCreatePage, creationRead, '/drivers/create');
        await wrapper.get('#create-title').setValue('Weekend journeys');
        await wrapper.get(control).setValue(value);
        const chooser = wrapper.get<HTMLInputElement>('#create-header').element;
        const file = chooseImage(chooser);
        const retained = wrapper.get<HTMLInputElement>(control).element;
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        const feedback = wrapper.get('.alert-danger');
        expect(feedback.text()).toBe(message);
        expect(feedback.classes()).toContain('frontend-notification');
        expect(wrapper.get<HTMLInputElement>(control).element).toBe(retained);
        expect(retained.value).toBe(value);
        expect(chooser.files?.[0]).toBe(file);
        expect(request.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
        context.locale.value = 'de';
        await flushPromises();
        expect(feedback.text()).toContain('Gib höchstens');
        expect(retained.value).toBe(value);
        expect(chooser.files?.[0]).toBe(file);
    });

    it('retains the entered list and exact File after uncertain creation without replaying a multipart command', async () => {
        const {wrapper, request, context} = await mounted(DriversCreatePage, async request => {
            if (request.method === 'POST') throw new Error('Creation reply lost');
            return creationRead(request);
        }, '/drivers/create');
        await wrapper.get('#create-title').setValue('Unconfirmed journeys');
        const chooser = wrapper.get<HTMLInputElement>('#create-header').element;
        const file = chooseImage(chooser);
        await wrapper.get('form').trigger('submit'); await flushPromises();
        expect(wrapper.text()).toContain('Creation could not be confirmed.');
        expect(wrapper.get<HTMLInputElement>('#create-title').element.value).toBe('Unconfirmed journeys');
        expect(chooser.files?.[0]).toBe(file);
        await context.queryClient.invalidateQueries({queryKey: driversKeys.creation(session.context)}); await flushPromises();
        await wrapper.get('form').trigger('submit'); await flushPromises();
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'POST')).toHaveLength(1);
        expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined();
        expect(chooser.files?.[0]).toBe(file);
    });

    it('replaces a warm Drivers duplicate source and clears the same chooser for the new copy', async () => {
        const start = `/drivers/${listId}/duplicate`;
        const {wrapper, router} = await mounted(DriversCreatePage, creationRead, start);
        vi.stubGlobal('confirm', vi.fn(() => true));
        await router.push(`/drivers/${secondId}/duplicate`); await flushPromises();
        await router.push(start); await flushPromises();
        await wrapper.get('#create-title').setValue('Entered duplicate');
        const chooser = wrapper.get<HTMLInputElement>('#create-header').element;
        const file = chooseImage(chooser);
        await router.push(`/drivers/${secondId}/duplicate`); await flushPromises();
        const nextChooser = wrapper.get<HTMLInputElement>('#create-header').element;
        expect(nextChooser).toBe(chooser);
        expect(nextChooser.files).toHaveLength(0);
        expect(wrapper.get<HTMLInputElement>('#create-title').element.value).toBe('Second copy');
    });
});

/** Supply valid authored read shapes without representing persistence. */
function creationRead(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path.endsWith('/duplicate')) return Promise.resolve(json({title: path.includes(secondId) ? 'Second copy' : 'First copy',
        description: null, eventId: null, formContext: definitions}));
    if (path.endsWith('/create-entry')) return Promise.resolve(json({entry: {kind: 'render'}, context: definitions}));
    if (path.endsWith('/events')) return Promise.resolve(json({items: [], nextCursor: null, previousCursor: null}));
    throw new Error(`Unexpected creation read: ${path}`);
}

/** Keep the exact browser-selected File through the feature's release boundary. */
function chooseImage(input: HTMLInputElement): File {
    const transfer = new DataTransfer();
    const file = new File(['header'], 'chosen.png', {type: 'image/png'});
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', {bubbles: true}));
    return file;
}
