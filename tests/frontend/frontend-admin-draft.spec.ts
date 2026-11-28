// @vitest-environment happy-dom

/**
 * Preserves the former administrator draft regressions through the canonical Packing Access editor.
 * A fresh Access read removes Personal entries. The mounted editor retains one dirty policy for deliberate
 * re-selection or discard and retires the clean entry. Transport and the dialog shell are fixture-owned.
 */


import type {NormalizedPermissionAccessEditorContract, NormalizedPermissionChangeReviewContract, NormalizedPermissionPolicyBaselineContract,
    SessionViewContract} from '../../src/types/shared/ApiSchemas';
import type {TestSessionProof} from '../../src/types/tests/TestIdentityTypes';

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

const listId = '11111111-1111-4111-8111-111111111111';
const profileId = '22222222-2222-4222-8222-222222222222';
const adminId = '33333333-3333-4333-8333-333333333333';
const pristineAdminId = '44444444-4444-4444-8444-444444444444';
const target = {kind: 'personal', profileId: adminId} as const;
const allowed = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
const absent = {target, exists: false, cells: [], editToken: '"edit-personal-absent"'};
const report: NormalizedPermissionChangeReviewContract = {status: 'no-affected-contributions', disclosure: 'complete',
    reviewToken: '"edit-personal-reviewed"', prospectiveGroupIds: [], accessChanges: [], contributions: [], warnings: []};
const session: SessionViewContract & TestSessionProof = {
    kind: 'account', deployment: {buildId: 'fixture', apiCompatibility},
    context: 'component-context-1234567890', csrfToken: 'component-csrf-1234567890', locale: 'en',
    activeProfile: {id: profileId, name: 'Owner'}, profiles: [{id: profileId, name: 'Owner'}],
    loginUrl: '/users/login', logoutUrl: '/users/logout', shell: {version: 'test', imprintUrl: '/imprint',
        privacyPolicyUrl: '/privacy', localLoginEnabled: true, oidcEnabled: false, oidcName: 'Single sign-on'},
};

afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = ''; });

/**
 * Mount actual Packing Settings with an admitted account and the canonical Access transport.
 * Changing the server fixture's policy inventory supplies the same observer read that drives mounted reconciliation.
 */
async function mountSettings() {

    const alex = {baseline: {...absent, exists: true, cells: [{...allowed, value: 'deny' as const}], editToken: '"edit-personal-original"'},
        name: 'Alex', memberCount: null};
    let projection: NormalizedPermissionAccessEditorContract = {resource: {resourceType: 'packing', resourceId: listId},
        maintenance: {personalEntries: true, createGroup: false},
        pairs: [{capability: allowed.capability, responsibility: allowed.responsibility, label: 'Read', help: '', editable: true}],
        policies: [alex, {baseline: {...absent, target: {kind: 'personal', profileId: pristineAdminId}, exists: true,
            editToken: '"edit-personal-pristine"'}, name: 'Pristine', memberCount: null}], effective: [],
    };
    const selections: unknown[] = [];
    const searches: unknown[] = [];
    const reviews: unknown[] = [];
    const confirmations: unknown[] = [];
    const accessPath = `/api/v1/access/packing/${listId}`;
    let selectedRead: NormalizedPermissionPolicyBaselineContract = absent;

    /** Supply only generated Access responses on the fixture's admitted Session. */
    function json(data: object): Response {
        return new Response(JSON.stringify(data), {headers: {'Content-Type': 'application/json', 'X-Surveyor-Context': session.context}});
    }

    /** Capture actual candidate lookup, current selected baseline, consequence review and confirmed Save separately. */
    async function request(input: RequestInfo | URL) {
        const captured = input as Request;
        const pathname = new URL(captured.url).pathname;
        if (pathname === `${accessPath}/links` && captured.method === 'GET') {
            return json({links: [], manageableCount: 0, insufficientAccessCount: 0});
        }
        expect(pathname).toBe(accessPath);
        if (captured.method === 'GET') {
            const selection = captured.headers.get('X-Surveyor-Access-Selection');
            if (!selection) return json(projection);
            selections.push(JSON.parse(selection));
            const baseline = selectedRead;
            selectedRead = absent;
            return json(baseline);
        }
        const body = await captured.json();
        if (captured.method === 'POST') {
            if (body.kind === 'candidates') {
                searches.push(body);
                return json([{profileId: adminId, name: alex.name, username: 'alex', isGuest: false}]);
            }
            reviews.push(body);
            return json(report);
        }
        expect(captured.method).toBe('PATCH');
        confirmations.push(body);
        projection = {...projection, policies: [{...alex, baseline: {...alex.baseline, cells: [allowed], editToken: '"edit-personal-saved"'}}]};
        return json({createdGroupIds: []});
    }

    // Use the real routed settings component and query owner with delivery bound
    // to this fixture; only the dialog shell is replaced for local inspection.
    const context = createFrontendContext({session}, true, request);
    context.hydrated.value = true;
    const router = createRouter({history: createMemoryHistory(), routes: [
            {path: '/packing/:listId', component: PackingSettings, props: {listId, preparedAccess: true, preparedSettings: false}},
        ]});
    await router.push(`/packing/${listId}`);
    await router.isReady();
    const wrapper = mount(defineComponent({template: '<RouterView />'}), {attachTo: document.body, global: {
            plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}], [I18NextVue, {i18next: context.i18next}]],
            provide: {[frontendContextKey as symbol]: context},
            stubs: {AppDialog: defineComponent({template: '<section><slot name="navigation" /><slot /><slot name="footer" /></section>'})},
        }});
    await flushPromises();
    const panel = wrapper.find('#frontend-settings-access');
    const footer = wrapper.get('[data-settings-footer-actions]');
    const {t} = context.messages.value;
    const caption = t('permissions.rules.useQuestion');

    /** List the current Personal policy options; an empty section has no recipient picker. */
    function policyOptions() { return panel.findAll('[data-permission-recipient] option').map(option => option.text()); }

    /** Find the exact Use rule, including the retained read-only value after the policy disappears. */
    function readRule() {
        const rule = panel.findAll('[data-permission-rule]').find(item =>
            item.attributes('data-permission-rule') === JSON.stringify([allowed.capability, allowed.responsibility]));
        expect(rule, caption).toBeDefined();
        return rule!;
    }

    /** Select the accessible input while the exact retained rule is still editable. */
    function readCell() {
        const cell = readRule().get<HTMLSelectElement>('select');
        expect(readRule().get(`label[for="${cell.element.id}"]`).text()).toBe(caption);
        return cell;
    }

    /** Refetch the current Access inventory while the mounted draft still contains local edits. */
    async function removeRemotePersonal() {
        projection = {...projection, policies: []};
        await context.queryClient.refetchQueries({predicate: query => query.queryKey[0] === 'prepared-access'});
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
    return {panel, footer, policyOptions, readRule, readCell, searches, selections, reviews, confirmations, removeRemotePersonal, dispose,
        respondWithSibling: () => { selectedRead = {...absent, target: {...target, profileId: pristineAdminId}}; }};
}

describe('administrator permission drafts', () => {
    it('keeps a removed administrator draft and requires review plus an explicit save before regranting', async () => {
        const mounted = await mountSettings();
        try {
            const {panel, footer} = mounted;
            const requestReview = footer.get('[data-permission-review-request]');
            expect(mounted.policyOptions()).toEqual(['Alex', 'Pristine']);
            await mounted.readCell().setValue('allow');
            await mounted.removeRemotePersonal();
            expect(mounted.policyOptions()).toEqual(['Alex · Draft']);
            expect(mounted.readRule().text()).toContain('Allowed');
            expect(mounted.readRule().find('select').exists()).toBe(false);
            expect(panel.text()).toContain('This permission entry is no longer available.');
            expect(requestReview.attributes('disabled')).toBeDefined();
            expect(mounted.selections).toEqual([]);
            expect(mounted.reviews).toEqual([]);
            expect(mounted.confirmations).toEqual([]);

            // Recover the same profile only through an actual candidate and its freshly selected absent policy.
            await panel.findAll('[role="tab"]').find(tab => tab.text() === 'People')!.trigger('click');
            await panel.get('[data-permission-open-person]').trigger('click');
            await panel.get('[data-permission-search]').setValue('Alex');
            const candidate = `[data-permission-candidate="${adminId}"]`;
            await vi.waitFor(() => expect(panel.find(candidate).exists()).toBe(true));
            expect(mounted.searches).toEqual([{kind: 'candidates', purpose: {kind: 'personalAdd'}, query: 'Alex'}]);

            // A valid policy envelope for a different Profile cannot acquire the chosen name or stage that Profile.
            mounted.respondWithSibling();
            await panel.get(candidate).trigger('click');
            await flushPromises();
            expect(mounted.selections).toEqual([{kind: 'policy', target}]);
            expect(panel.get(candidate).isVisible()).toBe(true);
            expect(mounted.reviews).toEqual([]);
            expect(mounted.confirmations).toEqual([]);

            await panel.get(candidate).trigger('click');
            await flushPromises();
            expect(mounted.selections).toEqual([{kind: 'policy', target}, {kind: 'policy', target}]);
            expect(mounted.readCell().element.value).toBe('allow');
            expect(requestReview.attributes('disabled')).toBeDefined();
            expect(mounted.reviews).toEqual([]);
            expect(mounted.confirmations).toEqual([]);

            // The former Deny and current Inherit differ. Use the shared conflict review before the consequence review.
            const choice = panel.findAll('select').find(select => select.find('option[value="mine"]').exists());
            expect(choice).toBeDefined();
            await choice!.setValue('mine');
            const conflictReview = panel.findAll('button').find(button => button.text() === 'Review changes'
                && button.attributes('data-permission-review-request') === undefined);
            expect(conflictReview).toBeDefined();
            await conflictReview!.trigger('click');
            expect(mounted.reviews).toEqual([]);
            expect(requestReview.attributes('disabled')).toBeUndefined();
            await requestReview.trigger('click');
            await flushPromises();
            const draft = {policies: [{profileId: adminId, entry: 'add', changes: [allowed], editToken: absent.editToken}], groups: []};
            expect(mounted.reviews).toEqual([draft]);
            expect(mounted.confirmations).toEqual([]);
            await footer.get('[data-permission-review-confirm]').trigger('click');
            await flushPromises();
            expect(mounted.confirmations).toEqual([{draft, acknowledgement: {reviewToken: report.reviewToken, prospectiveGroupIds: []}}]);
            expect(mounted.policyOptions()).toEqual(['Alex']);
            expect(mounted.readCell().element.value).toBe('allow');
            expect(panel.text()).not.toContain('This permission entry is no longer available.');
        } finally { await mounted.dispose(); }
    });

    it('allows discarding the retained draft without restoring the removed grant', async () => {
        const mounted = await mountSettings();
        try {
            await mounted.readCell().setValue('allow');
            await mounted.removeRemotePersonal();
            expect(mounted.policyOptions()).toEqual(['Alex · Draft']);
            await mounted.panel.findAll('button').find(button => button.text() === 'Discard draft')!.trigger('click');
            expect(mounted.policyOptions()).toEqual([]);
            expect(mounted.panel.find('[data-permission-recipient]').exists()).toBe(false);
            const selectedTab = mounted.panel.get('[role="tab"][aria-selected="true"]');
            expect(selectedTab.text()).toBe('People');
            const selectedPanel = mounted.panel.get(`[id="${selectedTab.attributes('aria-controls')}"]`);
            expect(selectedPanel.get('[role="status"]').text()).toBe('There are no settings for anyone here yet.');
            expect(mounted.panel.text()).not.toContain('This permission entry is no longer available.');
            expect(mounted.selections).toEqual([]);
            expect(mounted.reviews).toEqual([]);
            expect(mounted.confirmations).toEqual([]);
        } finally { await mounted.dispose(); }
    });

});
