// @vitest-environment happy-dom

/** Mounted generic-link controls use the real command and metadata draft; only the external delivery seam is controlled. */
import type {NormalizedPermissionLinkPageContract, NormalizedPermissionLinkViewContract,
    NormalizedPermissionLinkCreateContract, NormalizedPermissionLinkPatchContract,
    NormalizedPermissionLinkClaimConfirmationContract, NormalizedPermissionReviewPairContract, SessionViewContract} from '../../src/types/shared/ApiSchemas';
import type {PermissionLinkClaimProps, PermissionLinkClaimSource, PermissionLinksLabels,
    PermissionLinksSource} from '../../src/types/browser/FrontendPermissionLinkTypes';
import type {TestValueConsumer} from '../../src/types/tests/TestTypes';
import {describe, expect, it} from 'vitest';
import {defineComponent, h, ref} from 'vue';
import {mount} from '@vue/test-utils';
import {createMemoryHistory, createRouter} from 'vue-router';
import {VueQueryPlugin} from '@tanstack/vue-query';
import I18NextVue from 'i18next-vue';
import {createFrontendContext, frontendContextKey} from '../../src/frontend/app/context';
import {ApiFailure, UnconfirmedResponseError} from '../../src/frontend/app/transport/errors';
import {usePermissionLinks} from '../../src/frontend/composables/entity/permissionLinks';
import PermissionLinksEditor from '../../src/frontend/components/entity/PermissionLinksEditor.vue';
import PermissionLinkClaim from '../../src/frontend/components/permissions/PermissionLinkClaim.vue';
import PermissionLinkClaimPage from '../../src/frontend/components/permissions/PermissionLinkClaimPage.vue';
import {permissionLinkClaimPath, permissionPairKey} from '../../src/common/lib/permissionIdentifiers';
import {createFrontendEventSession} from '../factories/frontendEventFactory';
import {frontendEventButton, mountFrontendEvent} from '../keywords/frontendUiKeywords';
import {flushFrontendPromises} from '../support/frontendAsync';

const linkId = '11111111-1111-4111-8111-111111111111';
const readKey = permissionPairKey('resource.read', 'use');
const labels: PermissionLinksLabels = {title: 'Permission links', create: 'Create', remaining: 'Remaining uses',
    responsibilities: {use: 'Use', share: 'Share', appoint: 'Appoint', pass: 'Pass'},
    unlimited: 'Unlimited', invalidBudget: 'Enter a supported remaining use count.', expiry: 'Expires', expiryHint: 'Your local time; blank means no expiry.', save: 'Save', copy: 'Copy',
    discontinue: 'Discontinue', confirmDiscontinue: 'Discontinue this offer?', revoked: 'Discontinued', review: 'Review',
    mine: 'Mine', current: 'Current', refresh: 'Refresh', acknowledge: 'Finish review and close creation',
    unavailable: 'This row is not available in the current page.', discard: 'Discard local draft', previous: 'Previous', next: 'Next',
    manageable: count => String(count), insufficient: count => `${count} other links`};

/** Supply one actual token-free manageable fixed offer, independently of current grant-choice labels. */
function view(token = 'original', remainingUses: number | null = 4): NormalizedPermissionLinkViewContract {
    return {id: linkId, pairs: [{capability: 'resource.read', responsibility: 'use'}, {capability: 'resource.export', responsibility: 'use'}], remainingUses,
        expiresAt: null, revoked: false, editToken: token};
}

/** Keep the only approved hidden aggregate separate from manageable row metadata. */
function page(row = view()): NormalizedPermissionLinkPageContract {
    return {links: [row], manageableCount: 1, insufficientAccessCount: 2};
}

/** Mount the actual panel and single composition owner under its real Router/Session/feedback providers. */
async function fixture() {
    const context = createFrontendContext({session: createFrontendEventSession()}, true);
    context.hydrated.value = true;
    const creates: NormalizedPermissionLinkCreateContract[] = [];
    const edits: NormalizedPermissionLinkPatchContract[] = [];
    let copies = 0;
    const source: PermissionLinksSource = {resource: {resourceType: 'packing', resourceId: '22222222-2222-4222-8222-222222222222'},
        page: page(), pairs: [{capability: 'resource.read', responsibility: 'use', label: 'Read', help: 'Read', editable: true},
            {capability: 'resource.export', responsibility: 'use', label: 'Export', help: 'Export data', editable: true}],
        read: async () => page(view('fresh')),
        create: async input => { creates.push(input); return {...view('created', input.remainingUses ?? null), pairs: input.pairs}; },
        edit: async (_id, input) => { edits.push(input); return {...view('returned'), expiresAt: input.expiresAt ?? null}; },
        discontinue: async () => ({...view('discontinued'), revoked: true}),
        copy: async () => { copies++; }};
    let links!: ReturnType<typeof usePermissionLinks>;
    const visible = ref(true);
    const Host = defineComponent({setup() {
        links = usePermissionLinks(source);
        return () => visible.value ? h(PermissionLinksEditor, {links, labels}) : h('p', 'Closed panel');
    }});
    const router = createRouter({history: createMemoryHistory(), routes: [{path: '/', component: Host}]});
    await router.push('/');
    await router.isReady();
    const wrapper = mount(Host, {attachTo: document.body, global: {plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}],
        [I18NextVue, {i18next: context.i18next}]], provide: {[frontendContextKey as symbol]: context}}});
    await flushFrontendPromises();
    const surface = wrapper;

    /** Open the wired inline task with the exact current collection action. */
    async function openCreate() {
        await wrapper.get('[data-link-open-create]').trigger('click');
        await flushFrontendPromises();
        return surface.get('[data-link-create]');
    }

    /** Return the inline edit form for this admitted row only. */
    async function openEdit() {
        await wrapper.get('[data-link-row] [data-link-open-edit]').trigger('click');
        await flushFrontendPromises();
        return surface.get('[data-link-edit]');
    }

    /** Stage the exact Read pair via the native checkbox that offers it. */
    async function pickRead() {
        const action = surface.find('[data-link-offer-action]');
        if (action.exists()) await action.setValue('resource.read');
        await surface.get('[data-link-offer-responsibility="use"]').setValue(true);
        await surface.get('[data-link-add-permission]').trigger('click');
    }

    return {context, source, links, wrapper, surface, visible, creates, edits, openCreate, openEdit, pickRead, copies: () => copies};
}

describe('prepared generic permission-link presentation', () => {
    it('shows the grant before adding the only management choice for an action', async () => {
        const f = await fixture();
        f.links.receive(page(), [{capability: 'resource.read', responsibility: 'share', label: 'Read', help: 'Open the page', editable: true}],
            f.context.capture());
        try {
            const form = await f.openCreate();
            const choice = form.get<HTMLInputElement>('[data-link-offer-responsibility="share"]');
            expect(choice.isVisible()).toBe(true);
            expect(choice.element.checked).toBe(false);
            expect(form.get(`label[for="${choice.element.id}"]`).text()).toBe('Give others this ability');
            expect(form.get('[data-link-add-permission]').attributes('disabled')).toBeDefined();
            await choice.setValue(true);
            await form.get('[data-link-add-permission]').trigger('click');
            const selected = form.get('[data-permission-action-summary="resource.read"]');
            expect(selected.get('.permission-summary-title').text()).toBe('Open this page');
            expect(selected.findAll('dt').map(term => term.text())).toEqual(['Give others this ability']);
            expect(choice.isVisible()).toBe(true);
            expect(f.creates).toEqual([]);
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    it('keeps the action and its roles visible after adding them and discards only the creation draft', async () => {
        const f = await fixture();
        const share = {capability: 'resource.read', responsibility: 'share', label: 'Read', help: '', editable: true} as const;
        const description = {capability: 'description.read', responsibility: 'use', label: 'Read description', help: '', editable: true} as const;
        f.links.receive(page(), [...f.source.pairs, share, description], f.context.capture());
        f.links.rows[linkId]!.draft.values.remainingUses = '9';
        try {
            const form = await f.openCreate();
            const action = form.get<HTMLSelectElement>('[data-link-offer-action]');
            await action.setValue('resource.read');
            const use = form.get<HTMLInputElement>('[data-link-offer-responsibility="use"]');
            const give = form.get<HTMLInputElement>('[data-link-offer-responsibility="share"]');
            expect(use.element.checked).toBe(true);
            expect(give.element.checked).toBe(false);
            await give.setValue(true);
            await form.get('[data-link-add-permission]').trigger('click');
            expect(action.element.value).toBe('resource.read');
            expect(use.isVisible()).toBe(true);
            expect(give.isVisible()).toBe(true);
            expect(form.text()).toContain('Selected permissions: 2');
            await form.get('input[name="remainingUses"]').setValue('3');
            const keepDraft = f.surface.get('[data-link-close-task]');
            expect(keepDraft.text()).toBe('Keep draft and go back');
            await keepDraft.trigger('click');
            expect(document.activeElement).toBe(f.wrapper.get('[data-link-open-create]').element);
            const retained = await f.openCreate();
            expect(retained.text()).toContain('Selected permissions: 2');
            expect(retained.get<HTMLInputElement>('input[name="remainingUses"]').element.value).toBe('3');
            await f.surface.get('[data-link-discard-creation]').trigger('click');
            expect(f.surface.find('[data-link-task]').exists()).toBe(false);
            expect(document.activeElement).toBe(f.wrapper.get('[data-link-open-create]').element);
            const reopened = await f.openCreate();
            expect(reopened.text()).toContain('Selected permissions: 0');
            expect(reopened.get<HTMLInputElement>('input[name="remainingUses"]').element.value).toBe('1');
            expect(f.links.rows[linkId]!.draft.values.remainingUses).toBe('9');
            expect(f.creates).toEqual([]);
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    it('retains the admitted action across refreshed choices without carrying checks to a different action', async () => {
        const f = await fixture();
        const open = [f.source.pairs[0]!, {capability: 'resource.read', responsibility: 'share', label: 'Read', help: '', editable: true}] as const;
        const description = [{capability: 'description.read', responsibility: 'use', label: 'Description', help: '', editable: true},
            {capability: 'description.read', responsibility: 'share', label: 'Description', help: '', editable: true}] as const;
        f.links.receive(page(), [...open], f.context.capture());
        try {
            const form = await f.openCreate();
            const share = () => form.get<HTMLInputElement>('[data-link-offer-responsibility="share"]');
            await share().setValue(true);
            f.links.receive(page(), [...open, ...description], f.context.capture());
            await flushFrontendPromises();
            expect(form.get<HTMLSelectElement>('[data-link-offer-action]').element.value).toBe('resource.read');
            expect(share().element.checked).toBe(true);

            f.links.receive(page(), [...description], f.context.capture());
            await flushFrontendPromises();
            expect(share().element.checked).toBe(false);
            expect(form.text()).toContain('Selected permissions: 0');
            await form.get('[data-link-add-permission]').trigger('click');
            expect(f.links.selection.values[permissionPairKey('description.read', 'use')]).toBe(true);
            expect(f.links.selection.values[permissionPairKey('description.read', 'share')]).toBe(false);
            expect(f.creates).toEqual([]);
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    /** Retain a private claim visit through confirmed guest creation and a later authority change. */
    it('keeps signed-out identity continuations on the original permission link without applying it', async () => {
        const account = createFrontendEventSession();
        const anonymous: SessionViewContract = {...account, kind: 'anonymous', activeProfile: null, profiles: [], logoutUrl: null,
            context: null, csrfToken: null};
        const profile = {id: '33333333-3333-4333-8333-333333333333', name: 'New guest'};
        const guest: SessionViewContract = {...account, kind: 'guest', activeProfile: profile, profiles: [profile],
            context: 'new-permission-guest-context', csrfToken: 'new-permission-guest-csrf'};
        const token = 'a'.repeat(64);
        const route = `${permissionLinkClaimPath}#${token}`;
        let current: SessionViewContract = anonymous;
        const requests: string[] = [];

        /** Simulate only external delivery. The real page still performs request validation, adoption and review. */
        async function request(input: RequestInfo | URL) {
            const incoming = input as Request;
            const url = new URL(incoming.url);
            expect(url.href).not.toContain(token);
            requests.push(`${incoming.method} ${url.pathname}`);
            let value: unknown;
            if (url.pathname === '/api/v1/permission-links/guest') {
                expect(await incoming.json()).toEqual({token, identity: {username: profile.name, email: null}});
                current = guest;
                value = {session: guest, personalLink: null, redirect: null, emailDelivery: 'not-requested'};
            } else if (url.pathname === '/api/v1/session') {
                value = current;
            } else if (url.pathname === '/api/v1/permission-links/claim') {
                expect(incoming.method).toBe('POST');
                expect(await incoming.json()).toEqual({token});
                value = {receivingProfile: current.activeProfile, reviewToken: `"edit-${'1'.repeat(43)}"`,
                    selectedSettings: [{capability: 'resource.read', responsibility: 'use', value: 'inherit'}],
                    consequences: {status: 'no-affected-contributions', disclosure: 'complete', accessChanges: [], contributions: [], warnings: []}};
            } else throw new Error(`Unexpected request ${incoming.method} ${url.pathname}`);
            return new Response(JSON.stringify(value), {headers: {'Content-Type': 'application/json',
                ...(current.context ? {'X-Surveyor-Context': current.context} : {})}});
        }

        const context = createFrontendContext({session: anonymous}, true, request);
        context.hydrated.value = true;
        context.visible.value = true;
        const identityDestination = defineComponent({template: '<div />'});
        const router = createRouter({history: createMemoryHistory(), routes: [
            {path: permissionLinkClaimPath, component: PermissionLinkClaimPage},
            {path: '/users/login', component: identityDestination}, {path: '/users/register', component: identityDestination},
        ]});
        await router.push(route);
        const wrapper = mount(PermissionLinkClaimPage, {global: {plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}],
            [I18NextVue, {i18next: context.i18next}]], provide: {[frontendContextKey as symbol]: context}}});
        try {
            await flushFrontendPromises();
            const login = wrapper.get('a[href*="/users/login"]');
            expect(login.attributes()).toMatchObject({target: '_blank', rel: 'noopener noreferrer'});
            expect(new URL(login.attributes('href')!, 'http://localhost').searchParams.get('next')).toBe('/users/dashboard');
            expect(wrapper.html()).not.toContain(token);
            expect(requests).toEqual([]);

            // Creating a guest does not dispatch a claim, and the result must refresh actor state in this tab.
            await wrapper.get('input[name="username"]').setValue(profile.name);
            await wrapper.get('form').trigger('submit');
            await flushFrontendPromises();
            expect(router.currentRoute.value.fullPath).toBe(route);
            expect(context.session.value?.activeProfile).toEqual(profile);
            expect(requests).toEqual(['POST /api/v1/permission-links/guest', 'GET /api/v1/session']);
            await frontendEventButton(wrapper, context.messages.value.t('permissions.linkClaim.review')).trigger('click');
            await flushFrontendPromises();
            expect(wrapper.get('form').text()).toContain(profile.name);

            // A Session refreshed after an identity transition in another tab retires the old review.
            current = account;
            await context.refreshSession(true);
            await flushFrontendPromises();
            expect(wrapper.find('form').exists()).toBe(false);
            expect(router.currentRoute.value.fullPath).toBe(route);
            await frontendEventButton(wrapper, context.messages.value.t('permissions.linkClaim.review')).trigger('click');
            await flushFrontendPromises();
            expect(wrapper.get('form').text()).toContain(account.activeProfile!.name);
            expect(requests.filter(path => path.startsWith('POST'))).toEqual([
                'POST /api/v1/permission-links/guest', 'POST /api/v1/permission-links/claim', 'POST /api/v1/permission-links/claim',
            ]);
        } finally {
            wrapper.unmount();
            await context.queryClient.cancelQueries();
            context.queryClient.clear();
            context.updates.dispose();
            router.options.history.destroy();
        }
    });

    it('requires a fresh receiver review after unknown claim delivery without replaying confirmation', async () => {
        const receiver = createFrontendEventSession().activeProfile!;
        const granted = {capability: 'resource.read', responsibility: 'use'} as const;
        const protectedDenial = {capability: 'description.read', responsibility: 'use'} as const;
        const contribution = {capability: 'self.contribute', responsibility: 'use'} as const;
        const packingId = '22222222-2222-4222-8222-222222222222';
        const contributionEffect: NormalizedPermissionReviewPairContract = {pair: contribution,
            before: {value: 'unavailable', attribution: 'limited'}, proposed: {value: 'allow', attribution: 'limited'}};
        const confirmations: NormalizedPermissionLinkClaimConfirmationContract[] = [];
        const reviewTokens: string[] = [];
        const source: PermissionLinkClaimSource = {

            /** Supply distinct authoritative previews without pretending to serve a live claim route. */
            async preview() {
                const reviewToken = `"edit-${String(reviewTokens.length).repeat(43)}"`;
                reviewTokens.push(reviewToken);
                return {receivingProfile: receiver, reviewToken,
                    selectedSettings: [{...granted, value: 'inherit'}, {...protectedDenial, value: 'deny'}, {...contribution, value: 'inherit'}],
                    consequences: {status: 'review', disclosure: 'limited', accessChanges: [{
                        context: {title: 'Retained work', ownerName: null, mayOpen: false}, subjectName: receiver.name,
                        pairs: [contributionEffect],
                    }, {
                        context: {title: 'Equipment', ownerName: null, mayOpen: true, resource: {resourceType: 'packing', resourceId: packingId}},
                        subjectName: receiver.name, pairs: [contributionEffect],
                    }], contributions: [], warnings: []}};
            },

            /** Lose the first delivery, then acknowledge only the next explicitly submitted confirmation. */
            async confirm(input) {
                confirmations.push(input);
                if (confirmations.length === 1) throw new UnconfirmedResponseError();
                return {applied: [granted, contribution], protectedDenials: [protectedDenial]};
            },
        };
        const f = await mountFrontendEvent(PermissionLinkClaim, async () => { throw new Error('Unexpected HTTP request'); }, {
            source, presentation: {openUrl: resource => `/${resource.resourceType}/${resource.resourceId}`},
            effectiveLabels: {allow: 'Allowed', unavailable: 'Unavailable'}, responsibilityLabels: labels.responsibilities,
        } satisfies PermissionLinkClaimProps);

        /** Compare the same capability across the unscoped offer, a concealed result and an admitted Packing result. */
        function expectWording(readLabel: string, genericLabel: string, packingLabel: string): void {
            const {t} = f.context.messages.value;
            const genericHelp = t('permissions.capability.self.contribute.help');

            // The offer has no resource kind. Only the admitted result may reveal what contributing means there.
            const offer = f.wrapper.get('form > .card');
            expect(offer.get('[data-permission-action-summary="resource.read"]').text()).toContain(readLabel);
            const selected = offer.get('[data-permission-action-summary="self.contribute"]');
            expect(selected.get('.permission-summary-title > .fw-semibold').text()).toBe(genericLabel);
            expect(selected.get('dt').text()).toBe(t('permissions.rules.summaryUse'));
            expect(selected.get('small').text()).toBe(genericHelp);

            const results = f.wrapper.get('[data-permission-consequence-review]').findAll('article');
            expect(results).toHaveLength(2);
            const [concealed, admitted] = results;
            const action = '[data-permission-action-summary="self.contribute"]';
            const concealedAction = concealed!.get(action);
            const admittedAction = admitted!.get(action);
            expect(concealedAction.get('div.fw-semibold').text()).toBe(genericLabel);
            expect(concealedAction.text()).not.toContain(packingLabel);
            expect(concealed!.find('a').exists()).toBe(false);
            expect(admittedAction.get('div.fw-semibold').text()).toBe(packingLabel);
            expect(admitted!.get('a').attributes('href')).toBe(`/packing/${packingId}`);
            for (const group of [concealedAction, admittedAction]) {
                expect(group.get('dt').text()).toBe(t('permissions.rules.summaryUse'));
                expect(group.get('dd').text()).toBe(t('permissions.changeReview.transition', {before: 'Unavailable', proposed: 'Allowed'}));
                expect(group.find('small').exists()).toBe(false);
            }
        }

        try {

            // Only the actual preview names the receiving Profile and describes the selected personal denial.
            const review = () => frontendEventButton(f.wrapper, f.context.messages.value.t('permissions.linkClaim.review'));
            await review().trigger('click');
            await flushFrontendPromises();
            expect(f.wrapper.get('form').text()).toContain(receiver.name);
            expect(f.wrapper.get('form').text()).toContain('Ask a coordinator');
            expectWording('Open this page', 'Contribute for oneself', 'Take or release Packing items');
            await f.wrapper.get('form').trigger('submit');
            await flushFrontendPromises();
            expect(confirmations).toEqual([{reviewToken: reviewTokens[0]}]);
            expect(f.wrapper.find('form').exists()).toBe(false);

            // Read the outcome deliberately, then discard the inspection baseline on acknowledgement.
            const acknowledge = () => frontendEventButton(f.wrapper, f.context.messages.value.t('permissions.linkClaim.acknowledge'));
            expect(acknowledge().attributes('disabled')).toBeDefined();
            await frontendEventButton(f.wrapper, f.context.messages.value.t('permissions.linkClaim.inspect')).trigger('click');
            await flushFrontendPromises();
            expect(reviewTokens).toHaveLength(2);
            expect(f.wrapper.get('form button[type="submit"]').attributes('disabled')).toBeDefined();
            await acknowledge().trigger('click');
            await flushFrontendPromises();
            expect(f.wrapper.find('form').exists()).toBe(false);
            expect(confirmations).toHaveLength(1);

            // Retire an open review when its locale changes, and require a newly displayed preview before submitting again.
            await review().trigger('click');
            await flushFrontendPromises();
            expect(f.wrapper.find('form').exists()).toBe(true);
            f.context.locale.value = 'de';
            await flushFrontendPromises();
            expect(f.wrapper.find('form').exists()).toBe(false);
            await review().trigger('click');
            await flushFrontendPromises();
            expect(reviewTokens).toHaveLength(4);
            expectWording('Diese Seite öffnen', 'Selbst teilnehmen', 'Packlisteneinträge übernehmen oder freigeben');
            await f.wrapper.get('form').trigger('submit');
            await flushFrontendPromises();
            expect(confirmations).toEqual([{reviewToken: reviewTokens[0]}, {reviewToken: reviewTokens[3]}]);
            expect(f.wrapper.get('[role="status"]').text()).toBe(f.context.messages.value.t('permissions.linkClaim.applied'));
        } finally { await f.dispose(); }
    });

    it('preserves sparse expiry intent and confirmed values until an actual later read, with fresh secret delivery on each Copy', async () => {
        const f = await fixture();
        let failRead = true;
        f.source.read = async () => { if (failRead) throw new Error('Unavailable'); return page({...view('authoritative', 9), expiresAt: f.edits[0]!.expiresAt ?? null}); };
        try {
            const createForm = await f.openCreate();
            expect(createForm.text()).not.toContain('Download the data');
            await f.surface.get('[data-link-close-task]').trigger('click');
            await flushFrontendPromises();
            expect(f.wrapper.get('[data-link-row]').text()).toContain('Download the data');
            const editForm = await f.openEdit();
            await editForm.get('input[name="expiresAt"]').setValue('2030-06-07T12:34:56.123');
            await editForm.trigger('submit');
            await flushFrontendPromises();
            expect(f.edits).toHaveLength(1);
            expect(f.edits[0]).toEqual({editToken: 'original', expiresAt: new Date('2030-06-07T12:34:56.123').toISOString()});
            expect(f.links.rows[linkId]!.draft.etag).toBe('original');
            expect(f.links.awaiting.value).toBe(true);
            expect(f.links.rows[linkId]!.draft.values.expiresAt).toContain('12:34:56.123');

            // A delayed old observer is not the command's post-confirmation read.
            f.links.receive(page(view('precommit', 2)), undefined, f.context.capture());
            expect(f.links.rows[linkId]!.draft.etag).toBe('original');
            failRead = false;
            await f.links.refresh();
            expect(f.links.rows[linkId]!.draft.etag).toBe('authoritative');
            expect(f.links.rows[linkId]!.draft.values.remainingUses).toBe('9');
            expect(f.links.awaiting.value).toBe(false);
            expect(f.links.dirty.value).toBe(false);
            await f.links.copy(linkId);
            await f.links.copy(linkId);
            expect(f.copies()).toBe(2);
            expect(f.wrapper.html()).not.toContain('secret');
            expect(f.links.rows[linkId]!.view).not.toHaveProperty('token');
            expect(f.wrapper.text()).toContain('2 other links');
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    it('requires a new finite budget after Unlimited and withholds removed or unqualified choices without losing local input', async () => {
        const f = await fixture();
        try {
            const form = await f.openCreate();
            await f.pickRead();
            const unlimited = form.get('input[id$="-unlimited"]');
            await unlimited.setValue(true);
            expect(f.links.creation.values.remainingUses).toBe('');
            await unlimited.setValue(false);
            expect(f.links.creation.values.remainingUses).toBe('');
            await form.trigger('submit');
            await flushFrontendPromises();
            expect(f.creates).toEqual([]);
            await form.get('input[name="remainingUses"]').setValue('0');
            await form.trigger('submit');
            await flushFrontendPromises();
            expect(f.creates).toEqual([{pairs: [{capability: 'resource.read', responsibility: 'use'}], remainingUses: 0, expiresAt: null}]);

            // Select the actual current choice before the next read removes it and the saved link row.
            await f.openCreate();
            await f.pickRead();
            await f.surface.get('[data-link-close-task]').trigger('click');
            await flushFrontendPromises();
            f.links.rows[linkId]!.draft.values.remainingUses = '12';
            f.links.receive({links: [], manageableCount: 0, insufficientAccessCount: 3}, [], f.context.capture());
            await flushFrontendPromises();
            expect(f.links.rows[linkId]!.present).toBe(false);
            expect(f.wrapper.text()).toContain('3 other links');
            const unavailableDraft = f.wrapper.findAll('.list-group-item').find(row => row.text().includes(labels.unavailable))!;
            expect(unavailableDraft.get('button').text()).toBe(labels.discard);
            expect(f.wrapper.text()).not.toContain('Download the data');
            expect(f.wrapper.html()).not.toContain(linkId);
            expect(f.wrapper.findAll('button').some(button => button.text() === labels.copy)).toBe(false);
            await f.links.save(linkId);
            await f.links.copy(linkId);
            expect(f.edits).toEqual([]);
            expect(f.copies()).toBe(0);
            expect(f.links.rows[linkId]!.draft.values.remainingUses).toBe('12');
            await unavailableDraft.get('button').trigger('click');
            expect(f.links.rows[linkId]).toBeUndefined();

            // A revoked creation choice can be deliberately cleared, but cannot be submitted using the old hint.
            expect(f.links.pairs.value.find(pair => pair.capability === 'resource.read')?.editable).toBe(false);
            expect(f.links.mayCreate.value).toBe(false);
            await f.links.create();
            expect(f.creates).toHaveLength(1);
            f.links.selection.values[readKey] = false;
            expect(f.links.dirty.value).toBe(false);
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    it('withdraws the qualified Link page only after a confirmed denial and restores it through a fresh read', async () => {
        const f = await fixture();
        try {
            f.links.rows[linkId]!.draft.values.remainingUses = '12';
            f.source.read = async () => { throw new Error('Temporarily unavailable'); };
            await f.links.refresh();
            await flushFrontendPromises();
            expect(f.wrapper.get('[data-link-row]').text()).toContain('Download the data');

            f.source.read = async () => { throw new ApiFailure(403, null, null, 'Forbidden', true); };
            await f.links.refresh();
            await flushFrontendPromises();
            expect(f.wrapper.html()).not.toContain(linkId);
            expect(f.wrapper.text()).not.toContain('Download the data');
            expect(f.wrapper.text()).not.toContain('2 other links');
            expect(f.wrapper.text()).toContain(labels.unavailable);
            expect(f.links.mayCreate.value).toBe(false);

            // A previously observed page cannot override a known denial or renew the saved draft's comparison.
            f.links.receive(page(view('stale')), undefined, f.context.capture());
            expect(f.links.rows[linkId]!.present).toBe(false);
            expect(f.links.rows[linkId]!.draft.etag).toBe('original');
            expect(f.links.rows[linkId]!.draft.values.remainingUses).toBe('12');
            await f.links.copy(linkId);
            expect(f.copies()).toBe(0);

            f.source.read = async () => page(view('qualified-again'));
            await f.links.refresh();
            await flushFrontendPromises();
            expect(f.wrapper.get('[data-link-row]').text()).toContain('Download the data');
            expect(f.links.rows[linkId]!.draft.etag).toBe('qualified-again');
            expect(f.links.rows[linkId]!.draft.values.remainingUses).toBe('12');
            expect(f.edits).toEqual([]);
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    it('withdraws only the exact row rejected by Copy and requires a fresh Link page to restore it', async () => {
        const f = await fixture();
        const otherId = '44444444-4444-4444-8444-444444444444';
        const qualified = {...page(), manageableCount: 2, links: [view(), {...view('other'), id: otherId}]};
        const attempts: string[] = [];
        let failure: Error = new Error('Temporarily unavailable');
        f.source.copy = async id => {
            attempts.push(id);
            if (id === linkId) throw failure;
        };
        try {
            f.links.receive(qualified, undefined, f.context.capture());
            f.links.rows[linkId]!.draft.values.remainingUses = '12';
            await f.links.copy(linkId);
            await flushFrontendPromises();
            expect(f.wrapper.find(`[data-link-row="${linkId}"]`).exists()).toBe(true);

            failure = new ApiFailure(404, null, null, 'Link not found', true);
            await f.links.copy(linkId);
            await flushFrontendPromises();
            expect(f.wrapper.html()).not.toContain(linkId);
            expect(f.wrapper.get(`[data-link-row="${otherId}"]`).text()).toContain('Download the data');
            expect(f.wrapper.text()).toContain('2 other links');
            expect(f.wrapper.text()).toContain(labels.unavailable);
            expect(f.links.rows[linkId]!.draft.values.remainingUses).toBe('12');

            f.links.receive(qualified, undefined, f.context.capture());
            await f.links.copy(linkId);
            await f.links.copy(otherId);
            expect(f.links.rows[linkId]!.present).toBe(false);
            expect(attempts).toEqual([linkId, linkId, otherId]);

            f.source.read = async () => qualified;
            await f.links.refresh();
            await flushFrontendPromises();
            expect(f.wrapper.find(`[data-link-row="${linkId}"]`).exists()).toBe(true);
            expect(f.links.rows[linkId]!.draft.values.remainingUses).toBe('12');
            expect(attempts).toEqual([linkId, linkId, otherId]);
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    it('retains unknown creation for actual saved-state inspection and explicit acknowledgement without replay', async () => {
        const f = await fixture();
        let attempts = 0;
        f.source.create = async () => { attempts++; throw new UnconfirmedResponseError(); };
        try {
            f.links.selection.values[readKey] = true;
            f.links.creation.values.remainingUses = '7';
            await f.links.create();
            expect(f.links.command.uncertain.value).toBe(true);
            expect(f.links.creation.values.remainingUses).toBe('7');
            f.links.reviewUnknown.acknowledge();
            expect(f.links.command.uncertain.value).toBe(true);
            await f.links.reviewUnknown.inspect();
            expect(f.links.reviewUnknown.inspected.value).toBe(true);
            expect(f.links.command.uncertain.value).toBe(true);
            expect(attempts).toBe(1);
            f.links.reviewUnknown.acknowledge();
            expect(f.links.command.uncertain.value).toBe(false);
            expect(f.links.selection.values[readKey]).toBe(false);
            expect(attempts).toBe(1);
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    it('uses the generated native budget boundary before any outbound request while accepting its exact maximum', async () => {
        const f = await fixture();
        try {
            const form = await f.openCreate();
            await f.pickRead();
            const budget = form.get('input[name="remainingUses"]');
            await budget.setValue('4294967296');
            expect((budget.element as HTMLInputElement).checkValidity()).toBe(false);
            await form.trigger('submit');
            await flushFrontendPromises();
            expect(f.creates).toEqual([]);
            await budget.setValue('4294967295');
            expect((budget.element as HTMLInputElement).checkValidity()).toBe(true);
            await form.trigger('submit');
            await flushFrontendPromises();
            expect(f.creates).toEqual([{pairs: [{capability: 'resource.read', responsibility: 'use'}], remainingUses: 4_294_967_295, expiresAt: null}]);
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    it('confirms discontinuation in the same Settings task while retaining unsubmitted metadata', async () => {
        const f = await fixture();
        const discontinued = {...view('discontinued'), revoked: true};
        const requests: unknown[] = [];
        let finish = () => {};
        f.source.discontinue = async (id, input) => {
            requests.push({id, input});
            return new Promise(resolve => {
                finish = () => {
                    f.source.read = async () => page(discontinued);
                    resolve(discontinued);
                };
            });
        };
        try {
            const form = await f.openEdit();
            await form.get('input[name="expiresAt"]').setValue('2030-06-07T12:34:56.123');
            await form.findAll('button').find(button => button.text() === labels.discontinue)!.trigger('click');
            const task = f.surface.get('[data-link-task]');
            expect(task.text()).toContain(labels.confirmDiscontinue);
            expect(task.text()).toContain('Open this page');
            expect(task.find('[role="dialog"]').exists()).toBe(false);
            expect(document.activeElement).toBe(task.get('button[id$="-cancel-discontinue"]').element);
            expect(requests).toEqual([]);

            await task.get('button[id$="-cancel-discontinue"]').trigger('click');
            expect(f.surface.get<HTMLInputElement>('[data-link-edit] input[name="expiresAt"]').element.value).toBe('2030-06-07T12:34:56.123');
            expect(requests).toEqual([]);
            await f.surface.get('[data-link-edit]').findAll('button').find(button => button.text() === labels.discontinue)!.trigger('click');
            await task.get('[data-link-confirm-discontinue]').trigger('click');
            expect(requests).toEqual([{id: linkId, input: {editToken: 'original'}}]);
            expect(task.get('button[id$="-cancel-discontinue"]').attributes('disabled')).toBeDefined();
            expect(task.get('[data-link-confirm-discontinue]').attributes('disabled')).toBeDefined();

            finish();
            await flushFrontendPromises();
            expect(f.surface.find('[data-link-task]').exists()).toBe(false);
            expect(f.links.rows[linkId]!.view.revoked).toBe(true);
            expect(f.links.rows[linkId]!.draft.values.expiresAt).toBe('2030-06-07T12:34:56.123');
            expect(f.edits).toEqual([]);
        } finally { finish(); f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    it('discontinues only the saved offer while retaining unsubmitted metadata and unrelated creation through a failed refresh', async () => {
        const f = await fixture();
        f.source.read = async () => { throw new Error('Fresh read unavailable'); };
        try {
            f.links.rows[linkId]!.draft.values.remainingUses = '11';
            f.links.rows[linkId]!.draft.values.expiresAt = '2030-06-07T12:34:56';
            f.links.creation.values.remainingUses = '7';
            f.links.selection.values[readKey] = true;
            await f.links.discontinue(linkId);
            expect(f.links.rows[linkId]!.view.revoked).toBe(true);
            expect(f.links.rows[linkId]!.draft.etag).toBe('original');
            expect(f.links.rows[linkId]!.draft.values).toEqual({remainingUses: '11', unlimited: false, expiresAt: '2030-06-07T12:34:56'});
            expect(f.links.creation.values.remainingUses).toBe('7');
            expect(f.links.selection.values[readKey]).toBe(true);
            expect(f.edits).toEqual([]);
            f.source.read = async () => page({...view('current-after-discontinue'), revoked: true});
            await f.links.refresh();
            expect(f.links.rows[linkId]!.draft.values.remainingUses).toBe('11');
            expect(f.links.rows[linkId]!.draft.values.expiresAt).toBe('2030-06-07T12:34:56');
            expect(f.links.rows[linkId]!.draft.dirty).toBe(true);
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    it.each(['save', 'discontinue'] as const)('never discards unrelated creation when an unknown row %s is inspected and acknowledged', async operation => {
        const f = await fixture();
        let attempts = 0;
        f.source.edit = f.source.discontinue = async () => { attempts++; throw new UnconfirmedResponseError(); };
        try {
            f.links.creation.values.remainingUses = '7';
            f.links.creation.values.expiresAt = '2030-06-07T12:34:56';
            f.links.selection.values[readKey] = true;
            f.links.rows[linkId]!.draft.values.remainingUses = '11';
            if (operation === 'save') await f.links.save(linkId);
            else await f.links.discontinue(linkId);
            expect(f.links.command.uncertain.value).toBe(true);
            await f.links.reviewUnknown.inspect();
            f.links.reviewUnknown.acknowledge();
            expect(f.links.command.uncertain.value).toBe(false);
            expect(f.links.creation.values).toEqual({remainingUses: '7', unlimited: false, expiresAt: '2030-06-07T12:34:56'});
            expect(f.links.selection.values[readKey]).toBe(true);
            expect(f.links.rows[linkId]!.draft.values.remainingUses).toBe('11');
            expect(attempts).toBe(1);
            expect(f.creates).toEqual([]);
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    it.each(['actor', 'resource', 'unmount'] as const)('retires a pending authority read with the %s and never publishes its comparisons', async retirement => {
        const f = await fixture();
        let finish!: TestValueConsumer<NormalizedPermissionLinkPageContract>;
        f.source.read = () => new Promise(resolve => { finish = resolve; });
        try {
            f.links.rows[linkId]!.draft.values.remainingUses = '11';
            const reading = f.links.refresh();
            await flushFrontendPromises();
            expect(f.links.rows[linkId]!.draft.values.remainingUses).toBe('11');
            if (retirement === 'actor') f.context.epoch.value++;
            else if (retirement === 'resource') f.source.resource.resourceId = '33333333-3333-4333-8333-333333333333';
            else { f.visible.value = false; await flushFrontendPromises(); }
            finish(page(view('obsolete')));
            await reading;
            expect(f.links.current.value).toBe(false);
            expect(f.links.blocked.value).toBe(true);
            expect(f.links.rows[linkId]!.draft.etag).toBe('original');
            await f.links.copy(linkId);
            expect(f.copies()).toBe(0);
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    it.each(['actor', 'resource', 'unmount'] as const)('fences external Copy delivery after %s retirement while its qualified read settles', async retirement => {
        const f = await fixture();
        let finish!: TestValueConsumer<string>;
        const delivered: string[] = [];
        f.source.copy = async (_id, _scope, isCurrentDelivery) => {
            const secret = await new Promise<string>(resolve => { finish = resolve; });
            if (isCurrentDelivery()) delivered.push(secret);
        };
        try {
            const copying = f.links.copy(linkId);
            await flushFrontendPromises();
            if (retirement === 'actor') f.context.epoch.value++;
            else if (retirement === 'resource') f.source.resource.resourceId = '33333333-3333-4333-8333-333333333333';
            else { f.visible.value = false; await flushFrontendPromises(); }
            finish('freshly-qualified-secret');
            await copying;
            expect(delivered).toEqual([]);
            expect(f.links.rows[linkId]!.view).not.toHaveProperty('token');
            expect(f.links.command.uncertain.value).toBe(false);
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    it('keeps machine values on locale change while withholding an older localized authority read', async () => {
        const f = await fixture();
        let finish!: TestValueConsumer<NormalizedPermissionLinkPageContract>;
        f.source.read = () => new Promise(resolve => { finish = resolve; });
        try {
            f.links.rows[linkId]!.draft.values.remainingUses = '11';
            const reading = f.links.refresh();
            await flushFrontendPromises();
            f.context.locale.value = 'de';
            finish(page(view('old-locale')));
            await reading;
            expect(f.links.current.value).toBe(true);
            expect(f.links.rows[linkId]!.draft.etag).toBe('original');
            expect(f.links.rows[linkId]!.draft.values.remainingUses).toBe('11');
            f.source.read = async () => page(view('current-locale'));
            await f.links.refresh();
            expect(f.links.rows[linkId]!.draft.etag).toBe('current-locale');
            expect(f.links.rows[linkId]!.draft.values.remainingUses).toBe('11');
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    it.each([
        ['refresh', 'locale'], ['refresh', 'actor'], ['refresh', 'resource'], ['refresh', 'unmount'],
        ['copy', 'locale'], ['copy', 'actor'], ['copy', 'resource'], ['copy', 'unmount'],
    ] as const)('withholds rejected %s feedback after %s retirement', async (operation, retirement) => {
        const f = await fixture();
        let rejectRead!: TestValueConsumer<unknown>;
        f.source.read = () => new Promise((_, reject) => { rejectRead = reject; });
        f.source.copy = () => new Promise((_, reject) => { rejectRead = reject; });
        const previousFailure = new Error('Prior current read');
        f.links.command.setReadError('state.loadFailed', previousFailure);
        const previousError = f.links.command.errorRenewal.value;
        const previousNotice = f.links.command.noticeRenewal.value;
        try {
            f.links.rows[linkId]!.draft.values.remainingUses = '11';
            const reading = operation === 'refresh' ? f.links.refresh() : f.links.copy(linkId);
            await flushFrontendPromises();
            if (retirement === 'locale') f.context.locale.value = 'de';
            else if (retirement === 'actor') f.context.epoch.value++;
            else if (retirement === 'resource') f.source.resource.resourceId = '33333333-3333-4333-8333-333333333333';
            else { f.visible.value = false; await flushFrontendPromises(); }
            rejectRead(new Error('Obsolete localized failure'));
            await reading;
            expect(f.links.command.errorRenewal.value).toBe(previousError);
            expect(f.links.command.feedback.errorReadError.value).toBe(previousFailure);
            expect(f.links.command.noticeRenewal.value).toBe(previousNotice);
            expect(f.links.rows[linkId]!.draft.values.remainingUses).toBe('11');
            expect(f.links.rows[linkId]!.draft.etag).toBe('original');
            expect(f.links.command.uncertain.value).toBe(false);
            expect(f.creates).toEqual([]);
            expect(f.edits).toEqual([]);
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    it.each(['refresh', 'copy'] as const)('presents a current %s rejection and keeps recovery with the existing read owner', async operation => {
        const f = await fixture();
        const failure = new Error('Current read failed');
        f.source.read = async () => { throw failure; };
        f.source.copy = async () => { throw failure; };
        try {
            f.links.rows[linkId]!.draft.values.remainingUses = '11';
            if (operation === 'refresh') await f.links.refresh();
            else await f.links.copy(linkId);
            expect(f.links.command.error.value).toBe(f.context.messages.value.t('state.loadFailed'));
            expect(f.links.command.feedback.errorReadError.value).toBe(failure);
            expect(f.links.command.uncertain.value).toBe(false);
            expect(f.links.rows[linkId]!.draft.etag).toBe('original');
            f.source.copy = async () => {};
            await f.links.copy(linkId);
            expect(f.links.command.feedback.errorReadError.value).toBe(failure);
            f.source.read = async () => page(view('current-retry'));
            await f.links.refresh();
            expect(f.links.command.feedback.errorReadError.value).toBeNull();
            expect(f.links.rows[linkId]!.draft.etag).toBe('current-retry');
            expect(f.links.rows[linkId]!.draft.values.remainingUses).toBe('11');
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    it.each(['refresh', 'copy'] as const)('retains newer feedback when an older current %s rejects', async operation => {
        const f = await fixture();
        let rejectRead!: TestValueConsumer<unknown>;
        f.source.read = () => new Promise((_, reject) => { rejectRead = reject; });
        f.source.copy = () => new Promise((_, reject) => { rejectRead = reject; });
        try {
            const reading = operation === 'refresh' ? f.links.refresh() : f.links.copy(linkId);
            await flushFrontendPromises();
            const newerError = new Error('Newer current error');
            const newerNotice = new Error('Newer current notice');
            f.links.command.setReadError('state.loadFailed', newerError);
            f.links.command.setReadNotice('state.savedRefreshFailed', newerNotice);
            const errorRenewal = f.links.command.errorRenewal.value;
            const noticeRenewal = f.links.command.noticeRenewal.value;
            rejectRead(new Error('Older current failure'));
            await reading;
            expect(f.links.command.errorRenewal.value).toBe(errorRenewal);
            expect(f.links.command.noticeRenewal.value).toBe(noticeRenewal);
            expect(f.links.command.feedback.errorReadError.value).toBe(newerError);
            expect(f.links.command.feedback.noticeReadError.value).toBe(newerNotice);
            expect(f.links.command.uncertain.value).toBe(false);
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    it('accepts current page authority without clearing feedback renewed during that read', async () => {
        const f = await fixture();
        let finish!: TestValueConsumer<NormalizedPermissionLinkPageContract>;
        f.source.read = () => new Promise(resolve => { finish = resolve; });
        try {
            f.links.rows[linkId]!.draft.values.remainingUses = '11';
            const reading = f.links.refresh();
            await flushFrontendPromises();
            const error = new Error('Newer current error');
            const notice = new Error('Newer current notice');
            f.links.command.setReadError('state.loadFailed', error);
            f.links.command.setReadNotice('state.savedRefreshFailed', notice);
            const errorRenewal = f.links.command.errorRenewal.value;
            const noticeRenewal = f.links.command.noticeRenewal.value;
            finish(page(view('fresh-with-new-feedback')));
            await reading;
            expect(f.links.rows[linkId]!.draft.etag).toBe('fresh-with-new-feedback');
            expect(f.links.rows[linkId]!.draft.values.remainingUses).toBe('11');
            expect(f.links.command.errorRenewal.value).toBe(errorRenewal);
            expect(f.links.command.noticeRenewal.value).toBe(noticeRenewal);
            expect(f.links.command.feedback.errorReadError.value).toBe(error);
            expect(f.links.command.feedback.noticeReadError.value).toBe(notice);
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    it('retains confirmed saved values when a postconfirmation read rejects after a locale change', async () => {
        const f = await fixture();
        let rejectRead!: TestValueConsumer<unknown>;
        f.source.read = () => new Promise((_, reject) => { rejectRead = reject; });
        try {
            f.links.rows[linkId]!.draft.values.expiresAt = '2030-06-07T12:34:56.123';
            const saving = f.links.save(linkId);
            await flushFrontendPromises();
            expect(f.edits).toHaveLength(1);
            expect(f.links.awaiting.value).toBe(true);
            const notice = f.links.command.noticeRenewal.value;
            const error = f.links.command.errorRenewal.value;
            f.context.locale.value = 'de';
            rejectRead(new Error('Old-locale saved refresh failed'));
            await saving;
            expect(f.links.command.noticeRenewal.value).toBe(notice);
            expect(f.links.command.errorRenewal.value).toBe(error);
            expect(f.links.awaiting.value).toBe(true);
            expect(f.links.rows[linkId]!.draft.values.expiresAt).toContain('12:34:56.123');
            expect(f.links.rows[linkId]!.draft.etag).toBe('original');
            expect(f.links.command.uncertain.value).toBe(false);
            f.source.read = async () => page({...view('later-authority'), expiresAt: f.edits[0]!.expiresAt ?? null});
            await f.links.refresh();
            expect(f.links.awaiting.value).toBe(false);
            expect(f.links.rows[linkId]!.draft.etag).toBe('later-authority');
            expect(f.edits).toHaveLength(1);
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });

    it('leaves unknown inspection closed when its actual saved-state read rejects after locale retirement', async () => {
        const f = await fixture();
        let attempts = 0;
        let rejectRead!: TestValueConsumer<unknown>;
        f.source.create = async () => { attempts++; throw new UnconfirmedResponseError(); };
        try {
            f.links.selection.values[readKey] = true;
            f.links.creation.values.remainingUses = '7';
            await f.links.create();
            expect(f.links.command.uncertain.value).toBe(true);
            f.source.read = () => new Promise((_, reject) => { rejectRead = reject; });
            const notice = f.links.command.noticeRenewal.value;
            const inspecting = f.links.reviewUnknown.inspect();
            await flushFrontendPromises();
            f.context.locale.value = 'de';
            rejectRead(new Error('Old-locale inspection failed'));
            await inspecting;
            expect(f.links.reviewUnknown.inspected.value).toBe(false);
            expect(f.links.command.noticeRenewal.value).toBe(notice);
            f.links.reviewUnknown.acknowledge();
            expect(f.links.command.uncertain.value).toBe(true);
            expect(f.links.selection.values[readKey]).toBe(true);
            expect(f.links.creation.values.remainingUses).toBe('7');
            f.source.read = async () => page(view('actual-inspection'));
            await f.links.reviewUnknown.inspect();
            expect(f.links.reviewUnknown.inspected.value).toBe(true);
            expect(f.links.command.uncertain.value).toBe(true);
            expect(attempts).toBe(1);
        } finally { f.wrapper.unmount(); f.context.queryClient.clear(); }
    });
});
