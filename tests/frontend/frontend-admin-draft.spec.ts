// @vitest-environment happy-dom

/**
 * Exercises administrator grant draft retention in the actual Packing settings component and shared command/query
 * owners.
 * Controlled HTTP responses remove remote grants while preserving one dirty local editor, forcing explicit review
 * before a fresh-token regrant.
 * Discarding a retained draft sends no write and restores no grant; pristine removed editors disappear. The fixture
 * replaces delivery and dialog shell only, retaining real validation, forms and query lifetimes.
 */


import type {ListSettingsContract, SessionViewContract} from '../../src/types/shared/ApiSchemas';
import type {TestSessionProof, FrontendAdminDraftMountSettingsProfileIdMask} from '../../src/types/tests/TestIdentityTypes';

import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {mount} from '@vue/test-utils';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import {defineComponent} from 'vue';
import {createMemoryHistory, createRouter} from 'vue-router';
import {VueQueryPlugin} from '@tanstack/vue-query';
import I18NextVue from 'i18next-vue';
import PackingSettings from '../../src/frontend/features/packing/PackingSettings.vue';
import {createFrontendContext, frontendContextKey} from '../../src/frontend/app/context';
import {packingKeys} from '../../src/frontend/app/queries/queryKeys';

const listId = '11111111-1111-4111-8111-111111111111';
const profileId = '22222222-2222-4222-8222-222222222222';
const adminId = '33333333-3333-4333-8333-333333333333';
const pristineAdminId = '44444444-4444-4444-8444-444444444444';
const session: SessionViewContract & TestSessionProof = {
    kind: 'account', deployment: {buildId: 'fixture', apiCompatibility},
    context: 'component-context-1234567890', csrfToken: 'component-csrf-1234567890', locale: 'en',
    activeProfile: {id: profileId, name: 'Owner'}, profiles: [{id: profileId, name: 'Owner'}],
    loginUrl: '/users/login', logoutUrl: '/users/logout', shell: {version: 'test', imprintUrl: '/imprint',
        privacyPolicyUrl: '/privacy', localLoginEnabled: true, oidcEnabled: false, oidcName: 'Single sign-on'},
};

afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = ''; });

/**
 * Mount the actual Packing settings route with an admitted account context and controlled current settings delivery.
 * Capture real POST Requests and update returned grant/token evidence while production query observers own
 * reconciliation and draft retention.
 * Open the administrator editor and return removal/disposal controls; no database grant or external server is mutated.
 */
async function mountSettings() {

    // Seed a current grant projection with one editable and one pristine row.
    let settings: ListSettingsContract = {
        id: listId, title: 'Shared equipment', settingsToken: '"edit-settingsOriginal"', headerUrl: null,
        headerVersion: null, editableFields: [], currentEvent: null,
        archive: {direct: false, inherited: false, archivedAt: null, autoArchivePaused: false, eventUrl: null},
        capabilities: {editHeader: false, linkEvent: false, managePermissions: true, duplicate: false,
            remove: false, archive: false, restore: false, manageArchive: false},
        access: {defaults: {public: 0, guest: 0, authenticated: 0, participant: 0},
            permissions: [{key: 'ACCESS_VIEW', bit: 1}], presets: [],
            admins: [{profileId: adminId, name: 'Alex', isGuest: false, mask: 0, editToken: '"edit-adminOriginal"'},
                {profileId: pristineAdminId, name: 'Pristine', isGuest: false, mask: 0, editToken: '"edit-pristine"'}]},
    };

    // Capture actual serialized writes; subsequent reads expose the controlled
    // remote grant/token change without directly editing component draft state.
    const writes: Request[] = [];

    /**
     * Deliver this fixture's current settings and capture actual serialized POST commands.
     * A POST replaces only the controlled remote grant/token projection; the mounted component still owns
     * validation, draft reconciliation and whether to submit. This callback performs no database authorization.
     */
    const request = vi.fn(async (input: RequestInfo | URL) => {
        const captured = input as Request;
        if (captured.method === 'POST') {
            writes.push(captured.clone());
            const body = await captured.json() as FrontendAdminDraftMountSettingsProfileIdMask;
            settings = {...settings, access: {...settings.access!, admins: [{profileId: body.profileId,
                        name: 'Alex', isGuest: false, mask: body.mask, editToken: '"edit-adminRegranted"'}]}};
        }
        return new Response(JSON.stringify(captured.method === 'POST' ? {changed: true} : settings), {
            headers: {'Content-Type': 'application/json', 'X-Surveyor-Context': session.context},
        });
    });

    // Use the real routed settings component and query owner with delivery bound
    // to this fixture; only the dialog shell is replaced for local inspection.
    const context = createFrontendContext({session}, true, request);
    context.hydrated.value = true;
    const router = createRouter({history: createMemoryHistory(), routes: [
            {path: '/packing/:listId', component: PackingSettings, props: {listId}},
        ]});
    await router.push(`/packing/${listId}`);
    await router.isReady();
    const wrapper = mount(defineComponent({template: '<RouterView />'}), {attachTo: document.body, global: {
            plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}], [I18NextVue, {i18next: context.i18next}]],
            provide: {[frontendContextKey as symbol]: context},
            stubs: {AppDialog: defineComponent({template: '<section><slot name="navigation" /><slot /></section>'})},
        }});
    await flushPromises();

    // Open the actual administrator panel before the case changes its checkbox.
    await wrapper.findAll('button').find(button => button.text() === 'Administrators')!.trigger('click');
    await wrapper.get('.accordion-button').trigger('click');

    /**
     * Replace only this fixture's remote settings projection with an empty administrator list and fresh token.
     * Refetch the actual settings query and flush component updates so production reconciliation sees removal during
     * editing.
     * This simulates a later read; it neither edits the local draft nor sends an application permission command.
     */
    async function removeRemoteAdmin() {
        settings = {...settings, settingsToken: '"edit-settingsAfterRemoval"', access: {...settings.access!, admins: []}};
        await context.queryClient.refetchQueries({queryKey: packingKeys.settings(session.context, listId)});
        await flushPromises();
    }

    /**
     * Unmount this settings fixture, await cancellation of its pending query work and clear the query client.
     * Retain production component teardown and cancellation order before the next case reuses the DOM.
     * This releases only local test resources and performs no grant rollback or network mutation.
     */
    async function dispose() {
        wrapper.unmount();
        await context.queryClient.cancelQueries();
        context.queryClient.clear();
    }
    return {wrapper, writes, removeRemoteAdmin, dispose};
}

describe('administrator permission drafts', () => {
    it('keeps a removed administrator draft and requires review plus an explicit save before regranting', async () => {
        const mounted = await mountSettings();
        try {
            await mounted.wrapper.get(`#admin-${adminId}-ACCESS_VIEW`).setValue(true);
            await mounted.removeRemoteAdmin();
            expect(mounted.wrapper.findAll('.accordion-button')).toHaveLength(1);
            expect(mounted.wrapper.text()).not.toContain('Pristine');
            expect(mounted.wrapper.find(`#admin-${pristineAdminId}-ACCESS_VIEW`).exists()).toBe(false);
            expect(mounted.wrapper.get('.accordion-button').text()).toContain('Alex');
            expect(mounted.wrapper.get<HTMLInputElement>(`#admin-${adminId}-ACCESS_VIEW`).element.checked).toBe(true);
            expect(mounted.wrapper.text()).toContain('This administrator was removed while you were editing.');
            const save = mounted.wrapper.findAll('button').find(button => button.text() === 'Save')!;
            expect(save.attributes('disabled')).toBeDefined();
            expect(mounted.writes).toHaveLength(0);
            await mounted.wrapper.findAll('button').find(button => button.text() === 'Review before adding again')!.trigger('click');
            expect(save.attributes('disabled')).toBeUndefined();
            expect(mounted.writes).toHaveLength(0);
            await save.trigger('click');
            await flushPromises();
            expect(mounted.writes).toHaveLength(1);
            expect(mounted.writes[0]!.headers.get('If-Match')).toBe('"edit-settingsAfterRemoval"');
            expect(await mounted.writes[0]!.json()).toEqual({profileId: adminId, mask: 1});
            expect(mounted.wrapper.text()).not.toContain('This administrator was removed while you were editing.');
        } finally { await mounted.dispose(); }
    });

    it('allows discarding the retained draft without restoring the removed grant', async () => {
        const mounted = await mountSettings();
        try {
            await mounted.wrapper.get(`#admin-${adminId}-ACCESS_VIEW`).setValue(true);
            await mounted.removeRemoteAdmin();
            await mounted.wrapper.findAll('button').find(button => button.text() === 'Discard changes')!.trigger('click');
            expect(mounted.wrapper.findAll('.accordion-button')).toHaveLength(0);
            expect(mounted.writes).toHaveLength(0);
        } finally { await mounted.dispose(); }
    });

});
