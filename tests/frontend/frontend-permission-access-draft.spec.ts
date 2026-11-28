// @vitest-environment happy-dom

/** Exercise sparse normalized Access draft behavior through the production MetadataDraft composition.
 * Literal server projections supply control hints only. These client tests verify lossless local review,
 * explicit Inherit, partial editability and saved-but-not-yet-authoritative state, not server authorization. */
import {describe, expect, it} from 'vitest';
import type {NormalizedPermissionAccessEditorContract, NormalizedPermissionCellSaveContract, SessionViewContract,
    NormalizedPermissionAccessSaveContract, NormalizedPermissionGroupEditorContract,
    NormalizedPermissionAccessSaveResultContract, NormalizedPermissionChangeReviewContract,
    NormalizedPermissionReviewAcknowledgementContract, NormalizedPermissionReviewContributionContract,
    NormalizedPermissionReviewContributionContentContract, NormalizedPermissionReviewPoolContract,
    NormalizedPermissionInheritanceChangeContract, NormalizedPermissionRecipientEditorContract} from '../../src/types/shared/ApiSchemas';
import type {PermissionAccessEditorLabels, PermissionAccessMaintenanceOperations, PermissionAccessEditorProps,
    PermissionConsequencePresentation, PermissionItemRemedyOperations} from '../../src/types/browser/FrontendPermissionTypes';
import type {TestSessionProof} from '../../src/types/tests/TestIdentityTypes';
import type {TestValueConsumer} from '../../src/types/tests/TestTypes';
import type {VueWrapper} from '@vue/test-utils';
import {defineComponent, h, ref} from 'vue';
import {mount} from '@vue/test-utils';
import {createMemoryHistory, createRouter} from 'vue-router';
import {VueQueryPlugin} from '@tanstack/vue-query';
import I18NextVue from 'i18next-vue';
import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';
import {createFrontendContext, frontendContextKey} from '../../src/frontend/app/context';
import {useCommand} from '../../src/frontend/composables/commands/command';
import PermissionAccessEditor from '../../src/frontend/components/entity/PermissionAccessEditor.vue';
import PreparedPermissionInheritance from '../../src/frontend/components/entity/PreparedPermissionInheritance.vue';
import PermissionOwnContributions from '../../src/frontend/components/permissions/PermissionOwnContributions.vue';
import {frontendEventButton, frontendEventJson, mountFrontendEvent} from '../keywords/frontendUiKeywords';
import {flushFrontendPromises} from '../support/frontendAsync';
import {permissionPairKey} from '../../src/common/lib/permissionIdentifiers';
import {PermissionAccessDrafts} from '../../src/frontend/composables/entity/permissionAccessDraft';
import {permissionAccessTargetKey} from '../../src/frontend/composables/entity/permissionAccessDraft';
import {ApiFailure} from '../../src/frontend/app/transport/errors';

const readKey = permissionPairKey('resource.read', 'use');
const shareKey = permissionPairKey('resource.read', 'share');

/** Use explicit admitted labels and destinations rather than rendering wire identities. */
const consequences: PermissionConsequencePresentation = {openUrl: () => '/actual-resource'};
const accessLabels: PermissionAccessEditorLabels = {policies: 'Policies', local: 'Local', yourEffective: 'Your result', sourceLimited: 'Limited',
    review: 'Review', save: 'Save', removed: 'Removed', discard: 'Discard', refresh: 'Refresh',
    values: {inherit: 'Inherit', allow: 'Allow', deny: 'Deny'}, audiences: {everyone: 'Everyone', profile: 'Profiles', guest: 'Guests', fullAccount: 'Accounts', participant: 'Participants'},
    responsibilities: {use: 'Use', share: 'Share', appoint: 'Appoint', pass: 'Pass'}, effective: {allow: 'Allowed', unavailable: 'Unavailable'}, memberCount: String};

/** Find the selected policy's single mounted ordinary Read control. */
function readUseControl(wrapper: VueWrapper) {
    return wrapper.get<HTMLSelectElement>(`[data-permission-rule='${readKey}'] select`);
}

/** Supply a complete literal server outcome for tests concentrating on the existing saved-state recovery. */
async function emptyAssessment(): Promise<NormalizedPermissionChangeReviewContract> {
    return {reviewToken: 'reviewed-access', prospectiveGroupIds: [], status: 'no-affected-contributions', disclosure: 'complete',
        accessChanges: [], contributions: [], warnings: []};
}

/** Build the seven admitted source variants without using stored IDs or raw proof paths as human labels. */
function reviewedContributions(): NormalizedPermissionReviewContributionContract[] {
    const pool: NormalizedPermissionReviewPoolContract = {id: '55555555-5555-4555-8555-555555555555', name: 'Travel pool',
        description: null, status: 'ORGANIZER_ONLY', needsRecalculation: true};
    const contents: NormalizedPermissionReviewContributionContentContract[] = [
        {kind: 'packing-assignment', item: {itemTitle: 'First aid kit', itemDescription: 'Collect from the front desk.'}},
        {kind: 'drivers-offer', item: {itemTitle: 'Station pickup', itemDescription: null}, capacity: 3, passengers: ['Admitted passenger']},
        {kind: 'drivers-passenger', item: {itemTitle: 'Return ride', itemDescription: null}, driver: 'Admitted driver'},
        {kind: 'activity-assignment', item: {itemTitle: 'Morning shift', itemDescription: 'Slot instructions'}, day: '2027-07-01',
            startTime: '08:00', endTime: '11:00', roles: [{title: 'Check-in', description: 'Role instructions'}],
            sharedText: [{title: 'Desk notes', text: 'Admitted shared instructions'}]},
        {kind: 'event-registration', startDate: '2027-07-01', endDate: '2027-07-03', location: 'Admitted event location',
            arrivalDate: '2027-07-01', departureDate: '2027-07-02', dietary: [{choice: 'VEGAN', additionalInfo: 'Admitted dietary note'}]},
        {kind: 'own-invoice', pool, invoice: {id: '37', poolId: pool.id, poolName: pool.name, revision: 2, status: 'APPROVED', amount: '9.00',
            description: 'Submitted ticket', correctedAmount: '8.00', correctedDescription: 'Corrected ticket', rejectionReason: null,
            createdAt: '2027-07-01T09:00:00.000Z', organizerRecorded: true, recordedByName: null, participantName: 'Visible subject',
            proofOriginalName: null, hasProof: true}},
        {kind: 'financial-participation', pool, membership: {basis: 'saved', factor: null, isExempt: null},
            allocation: {amount: '9.00', factor: 1, isExempt: false}, adjustments: [{amount: '1.00', note: 'Retained adjustment', subtractFromPool: true}],
            coverageKnown: false, settledShareNotice: {label: 'Saved terminology', description: 'Saved settlement note'}, coveredBy: null, payer: null},
        {kind: 'financial-participation', pool, membership: null, allocation: null, adjustments: [], coverageKnown: true,
            settledShareNotice: null, coveredBy: null, payer: {share: {id: '38', poolId: pool.id, poolName: pool.name, payerName: 'Visible subject',
                notes: ['Payer note'], needsRecalculation: true, amount: '9.00', status: 'due', statusLabel: 'Payment due', isPaid: false,
                caption: 'Saved payer share', settledShareNotice: null, coveredNames: ['Visible covered person'], coverageKnown: true},
                components: [{key: 'baseShareAmount', label: 'Saved base share', amount: 9}]}},
    ];

    // Grant ordinary Open for only the Packing row. All other facts have independent current admission.
    return contents.map((content, index) => ({content,
        context: {title: 'Admitted contribution resource', ownerName: 'Visible owner', mayOpen: index === 0,
            ...(index === 0 ? {resource: {resourceType: 'packing' as const, resourceId: '66666666-6666-4666-8666-666666666666'}} : {})},
        ...(content.kind === 'event-registration' ? {actions: [
            {action: 'registration-dates' as const, before: true, proposed: false},
            {action: 'registration-diet' as const, before: true, proposed: false},
            {action: 'event-cancel-registration' as const, before: true, proposed: true},
        ]} : {}),
        subjectName: 'Visible subject', pairs: [], warnings: [], remedies: []}));
}

/** Supply an editable Use and independently visible uneditable Share without deriving either from the client draft. */
function snapshot(): NormalizedPermissionAccessEditorContract {
    return {resource: {resourceType: 'packing', resourceId: '11111111-1111-4111-8111-111111111111'},
        pairs: [
            {capability: 'resource.read', responsibility: 'use', label: 'Read', help: 'Open the resource.', editable: true},
            {capability: 'resource.read', responsibility: 'share', label: 'Read', help: 'Share Read.', editable: false},
        ], policies: [{baseline: {target: {kind: 'audience', audience: 'profile'}, exists: true,
            cells: [{capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {capability: 'resource.read', responsibility: 'share', value: 'deny'}], editToken: 'original'},
            name: null, memberCount: null}], effective: [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'resource.read', responsibility: 'share', value: 'unavailable'},
        ]};
}

/** Mount the actual complete Access child with one real retained command and caller-controlled qualified operations. */
async function mountMaintenance(initial: NormalizedPermissionAccessEditorContract, maintenance: PermissionAccessMaintenanceOperations,
    read: PermissionAccessEditorProps['read'] = async () => initial, remedies?: PermissionItemRemedyOperations) {
    const session: SessionViewContract & TestSessionProof = {kind: 'account', deployment: {buildId: 'fixture', apiCompatibility},
        context: 'adverse-maintenance', csrfToken: 'adverse-csrf', locale: 'en',
        activeProfile: {id: '22222222-2222-4222-8222-222222222222', name: 'Editor'},
        profiles: [{id: '22222222-2222-4222-8222-222222222222', name: 'Editor'}], loginUrl: '/users/login', logoutUrl: '/users/logout',
        shell: {version: 'fixture', imprintUrl: '/imprint', privacyPolicyUrl: '/privacy', localLoginEnabled: true, oidcEnabled: false, oidcName: 'Provider'}};
    const context = createFrontendContext({session}, true);
    context.hydrated.value = true;
    const editor = ref<InstanceType<typeof PermissionAccessEditor> | null>(null);
    const projection = ref(initial);
    let command!: ReturnType<typeof useCommand>;
    const Host = defineComponent({setup() {
        command = useCommand(refreshRejectedAccess, false, {dirty: () => !!editor.value?.dirty, unknownMessage: 'draft.leaveUnknown'});
        return () => h(PermissionAccessEditor, {ref: editor, snapshot: projection.value, command, labels: accessLabels, blocked: false, read, maintenance, consequences, remedies,
            review: async () => { throw new Error('Complete maintenance must use the actual full review'); },
            save: async () => { throw new Error('Complete maintenance must use the actual full adapter'); },
            maintenanceLabels: {addPerson: 'Add person', removePerson: 'Remove person', search: 'Search', selectPerson: 'Select person',
                group: 'Group', createGroup: 'Create Group', editGroup: 'Edit Group', deleteGroup: 'Delete Group', name: 'Name', members: 'Members',
                addMember: 'Add member', removeMember: 'Remove member', cancel: 'Cancel', selectedEffective: 'Selected result', acknowledge: 'Acknowledge'}});

        /** Publish a fresh command reconciliation through the same rejection boundary as Settings. */
        async function refreshRejectedAccess(): Promise<void> {
            const scope = context.capture();
            const target = editor.value;
            const current = await read(scope);
            if (target === editor.value) target?.receive(current, scope, true);
        }
    }});
    const router = createRouter({history: createMemoryHistory(), routes: [{path: '/', component: Host}]});
    await router.push('/');
    await router.isReady();
    const wrapper = mount(Host, {attachTo: document.body, global: {plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}], [I18NextVue, {i18next: context.i18next}]],
        provide: {[frontendContextKey as symbol]: context}}});
    await flushFrontendPromises();
    return {wrapper, editor, projection, context, command: () => command};
}

/** Open a recipient type through the actual Access navigation before selecting a policy. */
async function openRecipientType(wrapper: VueWrapper, label: string): Promise<void> {
    await wrapper.findAll('[role="tab"]').find(tab => tab.text() === label)!.trigger('click');
}

describe('prepared normalized Access drafts', () => {
    it('searches all admitted person policies across pages without staging an edit or performing account discovery', async () => {
        const initial = snapshot();
        for (let index = 1; index <= 240; index++) {
            const suffix = String(index).padStart(12, '0');
            initial.policies.push({baseline: {target: {kind: 'personal', profileId: `33333333-3333-4333-8333-${suffix}`},
                exists: true, cells: [], editToken: `person-${index}`}, name: `Profile ${String(index).padStart(3, '0')}`, memberCount: null});
        }
        const unexpected = async () => { throw new Error('Browsing local policies must not request candidate or write authority'); };
        const harness = await mountMaintenance(initial, {readPolicy: unexpected, readRecipient: unexpected,
            candidates: unexpected, readGroup: unexpected, review: unexpected, save: unexpected});
        const {wrapper} = harness;
        try {
            expect(wrapper.get('[data-permission-recipient]').text()).not.toContain('Profile 001');
            expect(wrapper.text()).toContain('Includes people signed in as guests or with an account.');
            const guide = wrapper.get('[data-permission-audience-guide]');
            expect(guide.findAll('ol li').map(step => step.text())).toEqual(['Everyone', 'Profiles', 'Guests or Accounts', 'Participants']);
            expect(guide.get<HTMLDetailsElement>('details').element.open).toBe(false);
            await openRecipientType(wrapper, 'People');
            const picker = wrapper.get<HTMLSelectElement>('[data-permission-recipient]');
            expect(picker.element.options.length).toBeLessThanOrEqual(13);
            expect(picker.text()).not.toContain('Profile 240');
            await wrapper.get('nav[aria-label="People pages"]').findAll('button')[1]!.trigger('click');
            expect(picker.text()).toContain('Profile 013');
            await wrapper.get('[data-permission-people-search]').setValue('pRoFiLe 240');
            expect(picker.text()).toContain('Profile 240');
            expect(picker.text()).not.toContain('Profile 013');
            const target = initial.policies.at(-1)!.baseline.target;
            await picker.setValue(permissionAccessTargetKey(target));
            expect(wrapper.get('h3').text()).toContain('Profile 240');
            await openRecipientType(wrapper, 'Audiences');
            expect(wrapper.get('[data-permission-recipient]').text()).not.toContain('Profile 240');
            await openRecipientType(wrapper, 'People');
            expect(picker.element.value).toBe(permissionAccessTargetKey(target));
            expect(harness.editor.value!.dirty).toBe(false);
        } finally { wrapper.unmount(); harness.context.queryClient.clear(); }
    });

    it('shows short distinguishing labels for saved people with the same name', async () => {
        const initial = snapshot();
        const people = ['aaaaaa11-1111-4111-8111-111111111111', 'aaaaaa22-2222-4222-8222-222222222222'];
        for (const profileId of people) {
            initial.policies.push({baseline: {target: {kind: 'personal', profileId}, exists: true, cells: [], editToken: 'person'},
                name: 'Alex', memberCount: null});
        }
        async function unexpected(): Promise<never> { throw new Error('Choosing a saved person does not query a directory'); }
        const harness = await mountMaintenance(initial, {readPolicy: unexpected, readRecipient: unexpected,
            candidates: unexpected, readGroup: unexpected, review: unexpected, save: unexpected});
        const {wrapper} = harness;
        try {
            await openRecipientType(wrapper, 'People');
            const picker = wrapper.get('[data-permission-recipient]');
            expect(picker.findAll('option').map(option => option.text())).toEqual(['Alex (aaaaaa1)', 'Alex (aaaaaa2)']);
            await picker.setValue(permissionAccessTargetKey({kind: 'personal', profileId: people[1]!}));
            expect(wrapper.get('h3').text()).toBe('Alex (aaaaaa2)');
            expect(harness.editor.value!.dirty).toBe(false);
        } finally { wrapper.unmount(); harness.context.queryClient.clear(); }
    });

    it('preserves hidden and read-only inheritance choices during a different visible edit', async () => {
        const initial = snapshot();
        const resource = {resourceType: 'packing' as const, resourceId: initial.resource.resourceId};
        const editToken = '"edit-' + 'a'.repeat(43) + '"';
        const nextEditToken = '"edit-' + 'b'.repeat(43) + '"';
        const reviewToken = '"edit-' + 'c'.repeat(43) + '"';
        const selected = [{capability: 'description.read', responsibility: 'use'}, {capability: 'resource.export', responsibility: 'use'}] as const;
        const visible = {capability: 'resource.read', responsibility: 'use'} as const;
        const pairs = [visible, ...selected].map(pair => ({...pair,
            label: pair.capability === 'description.read' ? 'Read general description' : 'Permission',
            help: 'Meaning', optionalInheritance: true,
            editable: pair.capability !== 'description.read'}));
        let baseline: NormalizedPermissionInheritanceChangeContract = {optionalPairs: [...selected], editToken};
        const reviewed: unknown[] = [];
        const saved: unknown[] = [];
        let followUpFails = false;
        let refreshedAccess = 0;
        const form = await mountFrontendEvent(PreparedPermissionInheritance, async request => {
            expect(new URL(request.url).pathname).toBe(`/api/v1/access/packing/${resource.resourceId}/inheritance`);
            if (request.method === 'GET' && followUpFails) {
                followUpFails = false;
                throw new TypeError('Temporarily unavailable after save');
            }
            if (request.method === 'GET') return frontendEventJson(baseline);
            if (request.method === 'POST') {
                reviewed.push(await request.json());
                return frontendEventJson({...await emptyAssessment(), reviewToken});
            }
            expect(request.method).toBe('PATCH');
            const input = await request.json();
            saved.push(input);
            baseline = {...input.draft, editToken: nextEditToken};
            followUpFails = true;
            return frontendEventJson({changed: true});
        }, {resource, pairs, labels: accessLabels, presentation: consequences, blocked: false, refreshAccess: async () => { refreshedAccess++; }});
        try {
            await flushFrontendPromises();
            expect(form.wrapper.text()).not.toContain('Export data');
            expect(form.wrapper.text()).toContain('Read general description');
            const action = form.wrapper.get('[data-permission-action]');
            expect(form.wrapper.find('input[type="checkbox"]').exists()).toBe(false);
            await action.setValue('description.read');
            expect(form.wrapper.get<HTMLInputElement>('input[type="checkbox"]').element.disabled).toBe(true);
            expect(form.wrapper.get<HTMLInputElement>('input[type="checkbox"]').element.checked).toBe(true);
            await action.setValue('resource.read');
            expect(form.wrapper.findAll('input[type="checkbox"]')).toHaveLength(1);
            await form.wrapper.get('input[type="checkbox"]').setValue(true);
            await frontendEventButton(form.wrapper, 'Review').trigger('click');
            await flushFrontendPromises();
            const draft = {optionalPairs: [visible, ...selected], editToken};
            expect(reviewed).toEqual([draft]);
            expect(saved).toEqual([]);
            await frontendEventButton(form.wrapper, 'Save').trigger('click');
            await flushFrontendPromises();
            expect(saved).toEqual([{draft, acknowledgement: {reviewToken, prospectiveGroupIds: []}}]);
            expect(form.wrapper.get('fieldset').attributes('disabled')).toBeDefined();
            expect(refreshedAccess).toBe(0);
            await frontendEventButton(form.wrapper, 'Refresh').trigger('click');
            await flushFrontendPromises();
            expect(form.wrapper.get('fieldset').attributes('disabled')).toBeUndefined();
            expect(refreshedAccess).toBe(1);
            expect(saved).toHaveLength(1);
        } finally { await form.dispose(); }
    });

    it('retains independent source outcomes when an inheritance review is refreshed or retired', async () => {
        const resource = snapshot().resource;
        const editToken = '"edit-' + 'a'.repeat(43) + '"';
        const pair = {capability: 'resource.read', responsibility: 'use'} as const;
        const baseline = {optionalPairs: [pair], editToken};
        const source = reviewedContributions()[0]!;
        const remedies = ['77777777-7777-4777-8777-777777777777', '88888888-8888-4888-8888-888888888888']
            .map(itemId => ({operation: 'packing-unassign' as const, resource, itemId}));
        const present = new Set(remedies.map(remedy => remedy.itemId));
        const titles = ['First aid kit', 'Water bottle'];
        const reviews: unknown[] = [];
        const writes: unknown[] = [];
        const inspections: unknown[] = [];
        const form = await mountFrontendEvent(PreparedPermissionInheritance, async request => {
            const pathname = new URL(request.url).pathname;
            if (pathname === '/api/v1/access/contribution-remedies') {
                const input = await request.json();
                if (request.method === 'POST') {
                    inspections.push(input);
                    expect(input).toEqual({kind: 'inspect', remedy: remedies[1]});
                    return frontendEventJson({present: present.has(input.remedy.itemId)});
                }
                expect(request.method).toBe('PATCH');
                expect(input).toEqual(remedies[writes.length]);
                writes.push(input);
                expect(present.delete(input.itemId)).toBe(true);
                if (writes.length === 2) throw new TypeError('Response lost after source write');
                return frontendEventJson({changed: true});
            }
            expect(pathname).toBe(`/api/v1/access/packing/${resource.resourceId}/inheritance`);
            if (request.method === 'GET') return frontendEventJson(baseline);
            expect(request.method).toBe('POST');
            reviews.push(await request.json());
            const reviewToken = '"edit-' + String(reviews.length).repeat(43) + '"';
            const report: NormalizedPermissionChangeReviewContract = {...await emptyAssessment(), reviewToken};
            const contributions = remedies.flatMap<NormalizedPermissionReviewContributionContract>((remedy, index) =>
                present.has(remedy.itemId) ? [{...source, context: {...source.context, resource},
                    content: {kind: 'packing-assignment', item: {itemTitle: titles[index]!, itemDescription: null}}, remedies: [remedy]}] : []);
            return frontendEventJson(contributions.length ? {...report, status: 'review', contributions, warnings: ['remaining-contributions']} : report);
        }, {resource, pairs: [{...pair, label: 'Read', help: 'Open the resource.', optionalInheritance: true, editable: true}],
            labels: accessLabels, presentation: consequences, blocked: false, refreshAccess: async () => {}});

        try {
            await flushFrontendPromises();
            const choice = form.wrapper.get('input[type="checkbox"]');
            await choice.setValue(false);
            await frontendEventButton(form.wrapper, 'Review').trigger('click');
            await flushFrontendPromises();
            expect(form.wrapper.text()).toContain(titles[0]);
            expect(form.wrapper.text()).toContain(titles[1]);
            await form.wrapper.findAll('[data-permission-remedy]')[0]!.trigger('click');
            expect(writes).toEqual([]);
            expect(form.wrapper.findAll('button').some(button => button.text() === 'Save')).toBe(false);
            await form.wrapper.get('[data-permission-remedy-confirm]').trigger('click');
            await flushFrontendPromises();

            // Only the separate source effect changes. The initiating draft receives a fresh report.
            expect(writes).toEqual([remedies[0]]);
            expect(reviews).toHaveLength(2);
            expect(form.wrapper.text()).not.toContain(titles[0]);
            expect(form.wrapper.text()).toContain(titles[1]);
            expect(frontendEventButton(form.wrapper, 'Save').attributes('disabled')).toBeUndefined();
            expect(choice.element).toHaveProperty('checked', false);
            await form.wrapper.get('[data-permission-remedy]').trigger('click');
            await form.wrapper.get('[data-permission-remedy-confirm]').trigger('click');
            await flushFrontendPromises();

            // Retire the host's report without replacing the current actor or its independent recovery controls.
            form.context.locale.value = 'de';
            await flushFrontendPromises();
            form.context.locale.value = 'en';
            await flushFrontendPromises();
            expect(frontendEventButton(form.wrapper, 'Refresh').attributes('disabled')).toBeDefined();
            expect(frontendEventButton(form.wrapper, 'Continue after inspection').attributes('disabled')).toBeDefined();
            expect(reviews).toHaveLength(2);
            await frontendEventButton(form.wrapper, 'Review changes').trigger('click');
            await flushFrontendPromises();
            expect(form.wrapper.text()).toContain('Your contribution is absent from the current records.');
            await frontendEventButton(form.wrapper, 'Continue after inspection').trigger('click');
            await flushFrontendPromises();
            expect(reviews).toHaveLength(2);
            await frontendEventButton(form.wrapper, 'Review').trigger('click');
            await flushFrontendPromises();
            expect(form.wrapper.text()).toContain('No contributions are affected by these changes.');

            // Abandon the still-local inheritance change by restoring the original selection.
            await choice.setValue(true);
            expect(form.wrapper.findAll('button').some(button => button.text() === 'Save')).toBe(false);
            expect(reviews).toEqual(Array.from({length: 3}, () => ({optionalPairs: [], editToken})));
            expect(writes).toEqual(remedies);
            expect(inspections).toEqual([{kind: 'inspect', remedy: remedies[1]}]);
            expect(present.size).toBe(0);
        } finally { await form.dispose(); }
    });

    /** Explain actual audience settings without implying individual consequences were assessed. */
    it('presents general audience settings and possible effects without a person list', async () => {
        const initial = snapshot();
        const appointKey = permissionPairKey('resource.read', 'appoint');
        initial.pairs.push({capability: 'resource.read', responsibility: 'appoint', label: 'Read', help: '', editable: true});
        initial.pairs.push({capability: 'resource.read', responsibility: 'pass', label: 'Read', help: '', editable: true});
        initial.pairs.push({capability: 'description.read', responsibility: 'use', label: 'Description', help: '', editable: true});
        initial.pairs.push({capability: 'resource.export', responsibility: 'use', label: 'Export', help: 'Export data', editable: true});
        initial.policies[0]!.baseline.cells.push({capability: 'resource.export', responsibility: 'use', value: 'allow'});
        initial.effective[0]!.attribution = {status: 'visible', sources: [{kind: 'owner'}]};
        initial.effective.push({capability: 'resource.delete', responsibility: 'use', value: 'unavailable', attribution: {status: 'visible'}});
        const harness = await mountMaintenance(initial, {
            readPolicy: async () => { throw new Error('Unexpected policy request'); },
            readGroup: async () => { throw new Error('Unexpected Group request'); },
            readRecipient: async () => { throw new Error('Unexpected Profile request'); },
            candidates: async () => [],
            review: async () => ({...await emptyAssessment(), status: 'informational', disclosure: 'limited',
                audienceChanges: [
                    {audience: 'profile', pair: {capability: 'resource.read', responsibility: 'use'}, before: 'allow', proposed: 'deny'},
                    {audience: 'profile', pair: {capability: 'resource.read', responsibility: 'appoint'}, before: 'inherit', proposed: 'allow'},
                ]}),
            save: async () => { throw new Error('Opening review must not save'); },
        });
        try {
            expect(harness.wrapper.text()).not.toContain('Export data');
            const saved = harness.wrapper.get('[data-permission-saved-choices]');
            expect(saved.get('summary').text()).toBe('Settings saved here (2)');
            saved.get<HTMLElement>('summary').element.click();
            expect(saved.findAll('[data-permission-action-summary="resource.read"]')).toHaveLength(1);
            expect(saved.findAll('dd').map(choice => choice.text())).toEqual(['Allow', 'Deny']);
            expect(harness.wrapper.find(`[data-permission-rule='${readKey}']`).exists()).toBe(false);
            expect(harness.wrapper.get('[data-permission-draft-continuity]').text()).toContain('Your choices stay in this draft');
            const action = harness.wrapper.get('[data-permission-action]');
            await action.setValue('resource.read');
            const fields = harness.wrapper.get('fieldset[data-permission-action-fields="resource.read"]');
            expect(fields.get('legend').text()).toBe('Open this page');
            expect(fields.findAll('[data-permission-rule]')).toHaveLength(4);
            const management = harness.wrapper.get<HTMLDetailsElement>('[data-permission-management]');
            expect(management.element.open).toBe(false);
            expect(harness.wrapper.text()).toContain('Can they do this themselves?');
            management.get<HTMLElement>('summary').element.click();
            const share = management.get(`[data-permission-rule='${shareKey}']`);
            expect(share.text()).toContain('Can they give this ability to other people?');
            expect(share.text()).toContain('Deny');
            expect(share.find('select').exists()).toBe(false);
            await readUseControl(harness.wrapper).setValue('deny');
            await management.get(`[data-permission-rule='${appointKey}'] select`).setValue('allow');
            await action.setValue('description.read');
            await action.setValue('resource.read');
            expect(readUseControl(harness.wrapper).element.value).toBe('deny');
            const reopenedManagement = harness.wrapper.get<HTMLDetailsElement>('[data-permission-management]');
            expect(reopenedManagement.element.open).toBe(false);
            reopenedManagement.get<HTMLElement>('summary').element.click();
            expect(reopenedManagement.get<HTMLSelectElement>(`[data-permission-rule='${appointKey}'] select`).element.value).toBe('allow');
            expect(saved.findAll('dd').map(choice => choice.text())).toEqual(['Allow', 'Deny']);

            const viewer = harness.wrapper.get<HTMLDetailsElement>('[data-permission-viewer-result]');
            expect(viewer.element.open).toBe(false);
            viewer.get<HTMLElement>('summary').element.click();
            expect(viewer.find('select').exists()).toBe(false);
            expect(viewer.findAll('[data-permission-action-summary]')).toHaveLength(2);
            const openPage = viewer.get('[data-permission-action-summary="resource.read"]');
            expect(openPage.text()).toContain('Open this page');
            expect(openPage.text()).toContain('Give others this ability');
            expect(openPage.text()).toContain('Resource owner');
            expect(openPage.text()).toContain('Allowed');
            expect(viewer.get('[data-permission-action-summary="resource.delete"]').text()).toContain('No setting grants this');

            await harness.wrapper.get('[data-permission-review-request]').trigger('click');
            await flushFrontendPromises();
            const report = harness.wrapper.get('[data-permission-consequence-review]');
            expect(report.text()).toContain('Audience settings and possible effects');
            expect(report.text()).toContain('Profiles');
            const actions = report.findAll('[data-permission-action-summary]');
            expect(actions).toHaveLength(1);
            expect(actions[0]!.text()).toContain('Open this page');
            expect(actions[0]!.get('dl').findAll('dd').map(choice => choice.text())).toEqual(['Allow → Deny', 'No choice here → Allow']);
            expect(report.text()).toContain('leaves saved registrations, assignments and invoices in place');
            expect(report.text()).not.toContain('No contributions are affected');
            expect(report.text()).not.toContain('There are no consequences visible');
            expect(report.findAll('article')).toHaveLength(0);
            expect(harness.wrapper.get('[data-permission-review-confirm]').attributes('disabled')).toBeUndefined();
            await harness.wrapper.get('[data-permission-review-cancel]').trigger('click');
            const pending = harness.wrapper.get<HTMLDetailsElement>('[data-permission-pending-changes]');
            expect(pending.element.open).toBe(true);
            expect(document.activeElement).toBe(pending.get('summary').element);
            const pendingRecipient = pending.get('button[aria-label="Open settings for Profiles · Draft"]');
            expect(pendingRecipient.classes()).toContain('btn-outline-light');
            const pendingAction = pending.get('[data-permission-pending-action="resource.read"]');
            expect(pendingAction.classes()).toContain('btn-outline-light');
            expect(pendingAction.attributes('aria-label')).toBe('Edit “Open this page” for Profiles · Draft');
            expect(pending.text()).toContain('Deny');
            expect(pending.text()).toContain('Allow');
            await pendingAction.trigger('click');
            await flushFrontendPromises();
            expect(document.activeElement).toBe(harness.wrapper.get('fieldset[data-permission-action-fields="resource.read"]').element);
            expect(harness.wrapper.get<HTMLDetailsElement>('[data-permission-management]').element.open).toBe(true);
            expect(readUseControl(harness.wrapper).element.value).toBe('deny');
        } finally {
            harness.wrapper.unmount();
            harness.context.queryClient.clear();
        }
    });

    /** Exercise separate action confirmation, unknown source inspection and preservation of the actual initiating draft. */
    it.each(['confirmed', 'unknown'] as const)('preserves the initiating draft during a %s independent source action', async delivery => {
        const initial = snapshot();
        const savedSource = reviewedContributions()[0]!;
        const sourceAction = {operation: 'packing-unassign', resource: savedSource.context.resource!,
            itemId: '77777777-7777-4777-8777-777777777777'} as const;
        savedSource.remedies.push(sourceAction);
        let present = true;
        let policyWrites = 0;
        let sourceWrites = 0;
        let reviews = 0;
        let inspections = 0;
        const harness = await mountMaintenance(initial, {readPolicy: async () => { throw new Error('Unexpected policy read'); },
            readGroup: async () => { throw new Error('Unexpected Group read'); }, readRecipient: async () => { throw new Error('Unexpected recipient read'); },
            candidates: async () => [],
            review: async () => {
                reviews++;
                const baseline = await emptyAssessment();
                return present ? {...baseline, status: 'review', contributions: [savedSource], warnings: ['remaining-contributions']} : baseline;
            },
            save: async () => { policyWrites++; return {createdGroupIds: []}; }}, undefined, {
            apply: async input => {
                expect(input).toEqual(sourceAction);
                sourceWrites++;
                present = false;
                if (delivery === 'unknown') throw new Error('Source delivery unknown');
                return {changed: true};
            },
            inspect: async input => {
                expect(input).toEqual(sourceAction);
                inspections++;
                if (inspections === 1) throw new ApiFailure(503, null, null, 'Current source unavailable', true);
                return present;
            },
        });
        try {
            await readUseControl(harness.wrapper).setValue('deny');
            await harness.wrapper.get('[data-permission-review-request]').trigger('click');
            await flushFrontendPromises();

            // Opening and cancelling the separate remedy confirmation performs neither source nor policy write.
            await harness.wrapper.get('[data-permission-remedy]').trigger('click');
            expect(harness.wrapper.find('[data-permission-review-confirm]').exists()).toBe(false);
            await harness.wrapper.get('[data-permission-remedy-cancel]').trigger('click');
            expect(sourceWrites).toBe(0);
            expect(policyWrites).toBe(0);
            await harness.wrapper.get('[data-permission-remedy]').trigger('click');
            await harness.wrapper.get('[data-permission-remedy-confirm]').trigger('click');
            await flushFrontendPromises();

            if (delivery === 'unknown') {
                expect(harness.command().uncertain.value).toBe(true);
                expect(harness.wrapper.find('[data-permission-review-confirm]').exists()).toBe(false);
                expect(harness.wrapper.get('[data-permission-acknowledge]').attributes('disabled')).toBeDefined();

                // A failed actual source read never becomes absence or an available acknowledgement.
                await harness.wrapper.get('[data-permission-inspect]').trigger('click');
                await flushFrontendPromises();
                expect(harness.wrapper.get('[data-permission-acknowledge]').attributes('disabled')).toBeDefined();
                expect(harness.wrapper.text()).not.toContain('absent from the current records');
                await harness.wrapper.get('[data-permission-inspect]').trigger('click');
                await flushFrontendPromises();
                expect(harness.wrapper.text()).toContain('Your contribution is absent from the current records.');
                await harness.wrapper.get('[data-permission-acknowledge]').trigger('click');
                expect(harness.command().uncertain.value).toBe(false);
                expect(harness.wrapper.find('[data-permission-review-confirm]').exists()).toBe(false);
                await harness.wrapper.get('[data-permission-review-request]').trigger('click');
                await flushFrontendPromises();
            }

            // The initiating review is now current and can be abandoned without repeating the committed source action.
            expect(reviews).toBe(2);
            expect(harness.wrapper.find('[data-permission-remedy]').exists()).toBe(false);
            await harness.wrapper.get('[data-permission-review-cancel]').trigger('click');
            expect(harness.editor.value!.dirty).toBe(true);
            expect(readUseControl(harness.wrapper).element).toHaveProperty('value', 'deny');
            expect(present).toBe(false);
            expect(sourceWrites).toBe(1);
            expect(policyWrites).toBe(0);
        } finally {
            harness.wrapper.unmount();
            harness.context.queryClient.clear();
        }
    });

    it('withholds retired locale failures from refresh and selected Profile inspection while reporting current failures', async () => {
        const initial = snapshot();
        const profileId = '33333333-3333-4333-8333-333333333333';
        const target = {kind: 'personal' as const, profileId};
        initial.policies.push({baseline: {target, exists: true, cells: [], editToken: 'personal'}, name: 'Reviewed Profile', memberCount: null});

        // Hold each actual adapter call so failure occurs after the mounted editor changes its locale.
        let rejectRead: TestValueConsumer<Error> | undefined;
        let resolveRefresh: TestValueConsumer<NormalizedPermissionAccessEditorContract> | undefined;
        let resolveRecipient: TestValueConsumer<NormalizedPermissionRecipientEditorContract> | undefined;
        let recipientReads = 0;
        const harness = await mountMaintenance(initial, {
            readPolicy: async () => { throw new Error('Unexpected policy request'); },
            readGroup: async () => { throw new Error('Unexpected Group request'); },
            readRecipient: () => new Promise((resolve, reject) => {
                recipientReads++;
                resolveRecipient = resolve;
                rejectRead = reject;
            }),
            candidates: async () => [],
            review: emptyAssessment,
            save: async () => { throw new Error('Inspection must not write'); },
        }, () => new Promise((resolve, reject) => {
            resolveRefresh = resolve;
            rejectRead = reject;
        }));
        const failure = new ApiFailure(503, null, null, 'Source temporarily unavailable', true);
        try {
            const command = harness.command();
            const refresh = harness.editor.value!.refresh();
            expect(rejectRead).toBeTypeOf('function');
            harness.context.locale.value = 'de';
            rejectRead!(failure);
            await refresh;
            expect(command.feedback.errorReadError.value).toBeNull();

            // The same failure belongs to the current editor when its actual captured locale survives.
            const retry = harness.editor.value!.refresh();
            rejectRead!(failure);
            await retry;
            expect(command.feedback.errorReadError.value).toBe(failure);

            const recovered = harness.editor.value!.refresh();
            expect(resolveRefresh).toBeTypeOf('function');
            resolveRefresh!(initial);
            await recovered;
            expect(command.feedback.errorReadError.value).toBeNull();

            await flushFrontendPromises();
            await openRecipientType(harness.wrapper, harness.context.messages.value.t('permissions.accessEditor.people'));
            await harness.wrapper.get('[data-permission-recipient]').setValue(permissionAccessTargetKey(target));
            const inspect = harness.wrapper.findAll('button').find(button => button.text() === 'Selected result')!;
            rejectRead = undefined;
            await inspect.trigger('click');
            expect(rejectRead).toBeTypeOf('function');
            harness.context.locale.value = 'en';
            rejectRead!(failure);
            await flushFrontendPromises();
            expect(command.feedback.errorReadError.value).toBeNull();
            expect(harness.editor.value!.dirty).toBe(false);

            const effective: NormalizedPermissionRecipientEditorContract = {profile: {id: profileId, name: 'Reviewed Profile'}, effective: [
                {capability: 'resource.delete', responsibility: 'use', value: 'unavailable', attribution: {status: 'visible'}},
                {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                {capability: 'resource.read', responsibility: 'share', value: 'unavailable',
                    attribution: {status: 'visible', sources: [{kind: 'personal'}]}},
                {capability: 'description.read', responsibility: 'use', value: 'unavailable', attribution: {status: 'limited'}},
            ]};
            const result = harness.wrapper.get('[data-permission-recipient-result]');
            expect(result.isVisible()).toBe(false);
            await inspect.trigger('click');
            resolveRecipient!(effective);
            await flushFrontendPromises();
            expect(inspect.attributes('aria-expanded')).toBe('true');
            expect(result.find('select').exists()).toBe(false);
            expect(result.findAll('[data-permission-action-summary]')).toHaveLength(3);
            const deletePage = result.get('[data-permission-action-summary="resource.delete"]');
            expect(deletePage.text()).toContain('Delete this page');
            expect(deletePage.text()).toContain('No setting grants this');
            const openPage = result.get('[data-permission-action-summary="resource.read"]');
            const outcomes = openPage.findAll('dd').map(outcome => outcome.text());
            expect(outcomes).toEqual(['Allowed', expect.stringMatching(/Denied by a saved setting\s*Set for this person/u)]);
            const description = result.get('[data-permission-action-summary="description.read"]');
            expect(description.text()).toContain('Not allowed by current settings');
            expect(description.text()).toContain('Limited');
            await inspect.trigger('click');
            expect(result.isVisible()).toBe(false);
            expect(result.text()).not.toContain('Delete this page');
            await inspect.trigger('click');
            expect(recipientReads).toBe(3);
            resolveRecipient!(effective);
            await flushFrontendPromises();
        } finally {
            harness.wrapper.unmount();
            harness.context.queryClient.clear();
        }
    });

    it('permanently retires unborn drafts and callbacks on a same-actor resource transition', async () => {
        const initial = snapshot();
        initial.maintenance = {personalEntries: true, createGroup: true};
        let operations = 0;
        const harness = await mountMaintenance(initial, {readPolicy: async () => { throw new Error('Unexpected read'); },
            readGroup: async () => { throw new Error('Unexpected read'); }, readRecipient: async () => { throw new Error('Unexpected read'); },
            candidates: async () => { operations++; return []; }, review: emptyAssessment,
            save: async () => { operations++; return {createdGroupIds: []}; }},
        async () => { operations++; return initial; });
        try {
            await openRecipientType(harness.wrapper, 'Groups');
            await harness.wrapper.findAll('button').find(button => button.text() === 'Create Group')!.trigger('click');
            await harness.wrapper.find('[data-permission-group] input').setValue('Must remain at original resource');
            harness.projection.value = {...initial, resource: {...initial.resource, resourceId: '55555555-5555-4555-8555-555555555555'}};
            await flushFrontendPromises();
            expect(harness.wrapper.find('section').exists()).toBe(false);
            await harness.editor.value!.refresh();
            harness.projection.value = initial;
            await flushFrontendPromises();
            expect(harness.wrapper.find('section').exists()).toBe(false);
            expect(operations).toBe(0);
        } finally { harness.wrapper.unmount(); harness.context.queryClient.clear(); }
    });

    it('requires deliberate actual Access inspection before releasing an uncertain Group creation without replay', async () => {
        const initial = snapshot();
        initial.maintenance = {personalEntries: true, createGroup: true};
        let writes = 0;
        let reads = 0;
        const harness = await mountMaintenance(initial, {readPolicy: async () => { throw new Error('Unexpected read'); },
            readGroup: async () => { throw new Error('Unexpected read'); }, readRecipient: async () => { throw new Error('Unexpected read'); }, candidates: async () => [],
            review: async () => ({...await emptyAssessment(), prospectiveGroupIds: ['44444444-4444-4444-8444-444444444444']}),
            save: async () => { writes++; throw new Error('Delivery did not confirm creation'); }}, async () => { reads++; return initial; });
        try {
            await openRecipientType(harness.wrapper, 'Groups');
            await harness.wrapper.findAll('button').find(button => button.text() === 'Create Group')!.trigger('click');
            await harness.wrapper.find('[data-permission-group] input').setValue('Uncertain birth');
            await harness.wrapper.get('[data-permission-review-request]').trigger('click');
            await flushFrontendPromises();
            await harness.wrapper.get('[data-permission-review-confirm]').trigger('click');
            await flushFrontendPromises();
            expect(harness.command().uncertain.value).toBe(true);
            expect(reads).toBe(0);
            expect(harness.wrapper.findAll('button').find(button => button.text() === 'Acknowledge')!.attributes('disabled')).toBeDefined();
            await harness.wrapper.findAll('button').find(button => button.text() === 'Review')!.trigger('click');
            await flushFrontendPromises();
            expect(reads).toBe(1);
            expect(harness.command().uncertain.value).toBe(true);
            await harness.wrapper.findAll('button').find(button => button.text() === 'Acknowledge')!.trigger('click');
            await flushFrontendPromises();
            expect(harness.command().uncertain.value).toBe(false);
            expect(harness.wrapper.find('[data-permission-group]').exists()).toBe(false);
            expect(harness.editor.value!.dirty).toBe(false);
            expect(writes).toBe(1);
        } finally { harness.wrapper.unmount(); harness.context.queryClient.clear(); }
    });

    it('reconciles a rejected Personal removal while preserving a separate Audience edit', async () => {
        const initial = snapshot();
        initial.maintenance = {personalEntries: true, createGroup: true};
        const personal = {kind: 'personal' as const, profileId: '33333333-3333-4333-8333-333333333333'};
        const audience = initial.policies[0]!.baseline.target;
        initial.policies.push({baseline: {target: personal, exists: true, cells: [], editToken: 'personal-policy'},
            name: 'Concurrent person', memberCount: null});
        const current = {...initial, policies: [{...initial.policies[0]!,
            baseline: {...initial.policies[0]!.baseline, editToken: 'renewed-audience'}}]};
        const reviews: NormalizedPermissionAccessSaveContract[] = [];
        const writes: NormalizedPermissionAccessSaveContract[] = [];
        let readback = 0;
        const harness = await mountMaintenance(initial, {
            readPolicy: async () => { throw new Error('Unexpected policy read'); },
            readGroup: async () => { throw new Error('Unexpected Group read'); },
            readRecipient: async () => { throw new Error('Unexpected recipient read'); }, candidates: async () => [],
            async review(input) {
                reviews.push(input);
                return {...await emptyAssessment(), reviewToken: `review-${reviews.length}`};
            },
            async save(input, acknowledgement) {
                writes.push(input);
                expect(acknowledgement.reviewToken).toBe(`review-${writes.length}`);
                if (writes.length === 1) throw new ApiFailure(412, null, null, 'Concurrent change', true);
                current.policies[0]!.baseline.cells = [{capability: 'resource.read', responsibility: 'use', value: 'deny'}];
                return {createdGroupIds: []};
            },
        }, async () => { readback++; return current; });
        try {
            await readUseControl(harness.wrapper).setValue('deny');
            await openRecipientType(harness.wrapper, 'People');
            await harness.wrapper.get('[data-permission-recipient]').setValue(permissionAccessTargetKey(personal));
            await harness.wrapper.findAll('button').find(button => button.text() === 'Remove person')!.trigger('click');
            expect(harness.wrapper.find(`[data-permission-rule='${readKey}'] select`).exists()).toBe(false);

            // A newly unavailable removal can still be canceled without erasing the unrelated draft.
            harness.projection.value = {...initial, maintenance: {personalEntries: false, createGroup: true}};
            await flushFrontendPromises();
            await harness.wrapper.findAll('button').find(button => button.text() === 'Cancel')!.trigger('click');
            expect(harness.editor.value!.dirty).toBe(true);
            harness.projection.value = {...initial};
            await flushFrontendPromises();
            await harness.wrapper.findAll('button').find(button => button.text() === 'Remove person')!.trigger('click');
            await harness.wrapper.get('[data-permission-review-request]').trigger('click');
            await flushFrontendPromises();
            expect(reviews[0]?.policies).toContainEqual({profileId: personal.profileId, entry: 'remove', editToken: 'personal-policy', changes: []});

            // A known comparison rejection returns the complete current snapshot without the Personal header.
            await harness.wrapper.get('[data-permission-review-confirm]').trigger('click');
            await flushFrontendPromises();
            expect(writes).toEqual([reviews[0]]);
            expect(readback).toBe(1);
            expect(harness.wrapper.text()).not.toContain('Concurrent person');
            expect(harness.wrapper.find('[data-permission-review-confirm]').exists()).toBe(false);
            expect(harness.editor.value!.dirty).toBe(true);
            await openRecipientType(harness.wrapper, 'Audiences');
            expect(harness.wrapper.get('[data-permission-recipient]').element).toHaveProperty('value', permissionAccessTargetKey(audience));
            expect(readUseControl(harness.wrapper).element).toHaveProperty('value', 'deny');

            // A new human review includes only the preserved edit under its fresh comparison.
            await harness.wrapper.get('[data-permission-review-request]').trigger('click');
            await flushFrontendPromises();
            expect(reviews[1]).toEqual({policies: [{target: audience, editToken: 'renewed-audience',
                changes: [{capability: 'resource.read', responsibility: 'use', value: 'deny'}]}], groups: []});
            expect(writes).toHaveLength(1);
            await harness.wrapper.get('[data-permission-review-confirm]').trigger('click');
            await flushFrontendPromises();
            expect(writes).toEqual(reviews);
            expect(readback).toBe(2);
            expect(harness.editor.value!.dirty).toBe(false);
        } finally { harness.wrapper.unmount(); harness.context.queryClient.clear(); }
    });

    it('preserves an unknown Personal removal until its absence is inspected and acknowledged', async () => {
        const initial = snapshot();
        initial.maintenance = {personalEntries: true, createGroup: true};
        const personal = {kind: 'personal' as const, profileId: '33333333-3333-4333-8333-333333333333'};
        initial.policies.push({baseline: {target: personal, exists: true, cells: [], editToken: 'personal-policy'},
            name: 'Removed person', memberCount: null});
        const present = {...initial, policies: [initial.policies[0]!]};
        const reviews: NormalizedPermissionAccessSaveContract[] = [];
        let writeCount = 0;
        const harness = await mountMaintenance(initial, {
            readPolicy: async () => { throw new Error('Unexpected policy read'); },
            readGroup: async () => { throw new Error('Unexpected Group read'); },
            readRecipient: async () => { throw new Error('Unexpected recipient read'); }, candidates: async () => [],
            async review(input) { reviews.push(input); return emptyAssessment(); },
            async save() { writeCount++; throw new Error('Unconfirmed delivery'); },
        }, async () => present);
        try {
            await readUseControl(harness.wrapper).setValue('deny');
            await openRecipientType(harness.wrapper, 'People');
            await harness.wrapper.get('[data-permission-recipient]').setValue(permissionAccessTargetKey(personal));
            await harness.wrapper.findAll('button').find(button => button.text() === 'Remove person')!.trigger('click');
            await harness.wrapper.get('[data-permission-review-request]').trigger('click');
            await flushFrontendPromises();
            await harness.wrapper.get('[data-permission-review-confirm]').trigger('click');
            await flushFrontendPromises();

            // A successful read establishes current absence, while the write outcome stays unknown.
            expect(harness.command().uncertain.value).toBe(true);
            await harness.wrapper.get('[data-permission-inspect]').trigger('click');
            await flushFrontendPromises();
            expect(harness.command().uncertain.value).toBe(true);
            expect(harness.wrapper.find('[data-permission-review-request]').exists()).toBe(false);
            expect(harness.wrapper.text()).toContain('Removed person');

            // Only explicit acknowledgement releases the attempted removal. It sends no write.
            await harness.wrapper.get('[data-permission-acknowledge]').trigger('click');
            await flushFrontendPromises();
            expect(harness.command().uncertain.value).toBe(false);
            expect(harness.wrapper.text()).not.toContain('Removed person');
            expect(harness.wrapper.get('[role="tab"][aria-selected="true"]').text()).toBe('People');
            await openRecipientType(harness.wrapper, 'Audiences');
            expect(readUseControl(harness.wrapper).element).toHaveProperty('value', 'deny');
            await harness.wrapper.get('[data-permission-review-request]').trigger('click');
            await flushFrontendPromises();
            expect(reviews[1]?.policies).toEqual([{
                target: initial.policies[0]!.baseline.target, editToken: 'original',
                changes: [{capability: 'resource.read', responsibility: 'use', value: 'deny'}],
            }]);
            expect(writeCount).toBe(1);
        } finally { harness.wrapper.unmount(); harness.context.queryClient.clear(); }
    });

    it('renews a confirmed policy Save when a previously qualified Group becomes count-only', async () => {
        const initial = snapshot();
        initial.maintenance = {personalEntries: true, createGroup: true};
        const groupId = '44444444-4444-4444-8444-444444444444';
        const target = {kind: 'group' as const, groupId};
        initial.policies.push({baseline: {target, exists: true, cells: [], editToken: 'group-policy'}, name: 'Count-only after Save', memberCount: 1});
        const group: NormalizedPermissionGroupEditorContract = {groupId, name: 'Count-only after Save', members: [{id: '33333333-3333-4333-8333-333333333333', name: 'Protected roster name'}],
            cells: [], editToken: 'qualified-group', policyEditToken: 'group-policy'};
        let saved = false;
        let groupReads = 0;
        const after = {...initial, pairs: initial.pairs.map(pair => ({...pair, editable: false})), policies: initial.policies.map(entry => ({...entry,
            baseline: {...entry.baseline, editToken: 'after-' + entry.baseline.editToken,
                cells: entry.baseline.target.kind === 'audience' ? [{capability: 'resource.read', responsibility: 'use', value: 'deny'} as const] : []}}))};
        const harness = await mountMaintenance(initial, {readPolicy: async () => { throw new Error('Unexpected read'); },
            readRecipient: async () => { throw new Error('Unexpected read'); }, candidates: async () => [],
            readGroup: async () => { groupReads++; if (saved) throw new ApiFailure(403, null, null, 'Forbidden', true); return group; },
            review: emptyAssessment, save: async () => { saved = true; return {createdGroupIds: []}; }}, async () => after);
        try {
            await openRecipientType(harness.wrapper, 'Groups');
            await harness.wrapper.get('[data-permission-recipient]').setValue(permissionAccessTargetKey(target));
            await harness.wrapper.findAll('button').find(button => button.text() === 'Edit Group')!.trigger('click');
            await flushFrontendPromises();
            expect(harness.wrapper.text()).toContain('Protected roster name');
            await harness.wrapper.findAll('button').find(button => button.text() === 'Delete Group')!.trigger('click');
            expect(harness.wrapper.get('[data-permission-group] input').attributes('disabled')).toBeDefined();
            expect(harness.wrapper.find('[data-permission-search]').exists()).toBe(false);
            expect(harness.wrapper.find(`[data-permission-rule='${readKey}'] select`).exists()).toBe(false);

            // The broad Access observer conceals the Group's roster, but Cancel remains a local action.
            harness.projection.value = {...initial};
            await flushFrontendPromises();
            expect(harness.wrapper.find('[data-permission-group]').exists()).toBe(false);
            expect(harness.wrapper.text()).not.toContain('Protected roster name');
            await harness.wrapper.findAll('button').find(button => button.text() === 'Cancel')!.trigger('click');
            expect(harness.editor.value!.dirty).toBe(false);
            await harness.wrapper.findAll('button').find(button => button.text() === 'Edit Group')!.trigger('click');
            await flushFrontendPromises();
            expect(harness.wrapper.text()).toContain('Protected roster name');
            expect(harness.wrapper.get('[data-permission-group] input').attributes('disabled')).toBeUndefined();
            await openRecipientType(harness.wrapper, 'Audiences');
            await readUseControl(harness.wrapper).setValue('deny');
            await harness.wrapper.get('[data-permission-review-request]').trigger('click');
            await flushFrontendPromises();
            await harness.wrapper.get('[data-permission-review-confirm]').trigger('click');
            await flushFrontendPromises();
            expect(saved).toBe(true);
            expect(groupReads).toBe(3);
            expect(harness.editor.value!.awaitingAuthority).toBe(false);
            expect(harness.editor.value!.dirty).toBe(false);
            expect(harness.wrapper.find('[data-permission-group]').exists()).toBe(false);
            expect(harness.wrapper.text()).not.toContain('Protected roster name');
            await openRecipientType(harness.wrapper, 'Groups');
            expect(harness.wrapper.text()).toContain('Count-only after Save');
        } finally { harness.wrapper.unmount(); harness.context.queryClient.clear(); }
    });

    it('keeps every new Group selectable with only the selected Group fields visible', async () => {
        const initial = snapshot();
        initial.maintenance = {personalEntries: true, createGroup: true};
        const reviewed: NormalizedPermissionAccessSaveContract[] = [];
        const harness = await mountMaintenance(initial, {readPolicy: async () => { throw new Error('Unexpected policy read'); },
            readRecipient: async () => { throw new Error('Unexpected recipient read'); }, candidates: async () => [],
            readGroup: async () => { throw new Error('Unborn groups have no roster endpoint'); },
            async review(input) {
                reviewed.push(input);
                return emptyAssessment();
            },
            save: async () => { throw new Error('The draft must remain unsubmitted'); }});
        const {wrapper} = harness;
        try {
            // Creation selects each local draft without exposing search on entry or replacing earlier drafts.
            expect(wrapper.find('[data-permission-search]').exists()).toBe(false);
            expect(readUseControl(wrapper).isVisible()).toBe(true);
            expect(wrapper.get<HTMLDetailsElement>('[data-permission-management]').element.open).toBe(false);
            await openRecipientType(wrapper, 'Groups');
            const create = wrapper.findAll('button').find(control => control.text() === 'Create Group')!;
            await create.trigger('click');
            const policies = wrapper.get<HTMLSelectElement>('[data-permission-recipient]');
            const first = policies.element.value;
            await wrapper.get('[data-permission-group] input').setValue('First group');
            await readUseControl(wrapper).setValue('allow');
            await create.trigger('click');
            const second = policies.element.value;
            await wrapper.get('[data-permission-group] input').setValue('Second group');
            expect(first).not.toBe(second);

            // Switching between groups and then an audience restores the exact selected draft and hides unrelated maintenance.
            await policies.setValue(first);
            expect(wrapper.get<HTMLInputElement>('[data-permission-group] input').element.value).toBe('First group');
            expect(readUseControl(wrapper).element.value).toBe('allow');
            await openRecipientType(wrapper, 'Audiences');
            expect(wrapper.find('[data-permission-group]').exists()).toBe(false);
            expect(wrapper.find('[data-permission-search]').exists()).toBe(false);
            await wrapper.get('[data-permission-review-request]').trigger('click');
            await flushFrontendPromises();
            expect(reviewed).toEqual([{policies: [], groups: [
                {operation: 'create', name: 'First group', members: [], changes: [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]},
                {operation: 'create', name: 'Second group', members: [], changes: []},
            ]}]);
        } finally { harness.wrapper.unmount(); harness.context.queryClient.clear(); }
    });

    it('keeps a new Group draft and stable candidate identity in one mounted atomic Save with postconfirmation recovery', async () => {
        const session: SessionViewContract & TestSessionProof = {kind: 'account', deployment: {buildId: 'fixture', apiCompatibility},
            context: 'maintenance-context', csrfToken: 'maintenance-csrf', locale: 'en',
            activeProfile: {id: '22222222-2222-4222-8222-222222222222', name: 'Editor'},
            profiles: [{id: '22222222-2222-4222-8222-222222222222', name: 'Editor'}], loginUrl: '/users/login', logoutUrl: '/users/logout',
            shell: {version: 'fixture', imprintUrl: '/imprint', privacyPolicyUrl: '/privacy', localLoginEnabled: true, oidcEnabled: false, oidcName: 'Provider'}};
        const labels: PermissionAccessEditorLabels = {policies: 'Policies', local: 'Local', yourEffective: 'Your result', sourceLimited: 'Limited source details',
            review: 'Review', save: 'Save', removed: 'Removed', discard: 'Discard', refresh: 'Refresh',
            values: {inherit: 'Inherit', allow: 'Allow', deny: 'Deny'}, audiences: {everyone: 'Everyone', profile: 'Profiles', guest: 'Guests', fullAccount: 'Accounts', participant: 'Participants'},
            responsibilities: {use: 'Use', share: 'Share', appoint: 'Appoint', pass: 'Pass'}, effective: {allow: 'Allowed', unavailable: 'Unavailable'}, memberCount: String};
        const context = createFrontendContext({session}, true);
        context.hydrated.value = true;
        const editor = ref<InstanceType<typeof PermissionAccessEditor> | null>(null);
        const person = {profileId: '33333333-3333-4333-8333-333333333333', name: 'Selected person', username: 'selected', isGuest: false};
        const groupId = '44444444-4444-4444-8444-444444444444';
        const writes: NormalizedPermissionAccessSaveContract[] = [];
        const reviews: NormalizedPermissionAccessSaveContract[] = [];
        const acknowledgements: NormalizedPermissionReviewAcknowledgementContract[] = [];
        let finishSave!: TestValueConsumer<NormalizedPermissionAccessSaveResultContract>;
        let failRead = true;
        const baseline: NormalizedPermissionGroupEditorContract = {groupId, name: 'Retained Group', members: [{id: person.profileId, name: person.name}],
            cells: [{capability: 'resource.read', responsibility: 'use', value: 'deny'}], editToken: 'group-after', policyEditToken: 'policy-after'};
        const Host = defineComponent({setup() {
            const command = useCommand(async () => {}, false, {dirty: () => !!editor.value?.dirty, unknownMessage: 'draft.leaveUnknown'});
            const initial = snapshot();
            initial.maintenance = {personalEntries: true, createGroup: true};
            initial.pairs.push({capability: 'description.read', responsibility: 'use', label: 'Description', help: '', editable: false});
            return () => h(PermissionAccessEditor, {ref: editor, snapshot: initial, command, labels, blocked: false, consequences,
                review: async () => { throw new Error('Cell-only review must not receive complete maintenance'); },
                save: async () => { throw new Error('Cell-only adapter must not receive complete maintenance'); },
                read: async () => {
                    if (failRead) throw new Error('Fresh read failed');
                    return {...initial, policies: [...initial.policies, {baseline: {target: {kind: 'group' as const, groupId}, exists: true,
                        cells: baseline.cells, editToken: baseline.policyEditToken}, name: baseline.name, memberCount: 1}]};
                },
                maintenanceLabels: {addPerson: 'Add person', removePerson: 'Remove person', search: 'Search', selectPerson: 'Select person',
                    group: 'Group', createGroup: 'Create Group', editGroup: 'Edit Group', deleteGroup: 'Delete Group', name: 'Name',
                    members: 'Members', addMember: 'Add member', removeMember: 'Remove member', cancel: 'Cancel', selectedEffective: 'Selected result', acknowledge: 'Acknowledge'},
                maintenance: {readPolicy: async () => { throw new Error('No personal Add in this case'); }, readGroup: async () => baseline,
                    readRecipient: async () => { throw new Error('No selected recipient in this case'); }, candidates: async () => [person],
                    review: async input => { reviews.push(input); return {...await emptyAssessment(), prospectiveGroupIds: [groupId]}; },
                    save: (input, acknowledgement) => {
                        writes.push(input);
                        acknowledgements.push(acknowledgement);
                        return new Promise(resolve => { finishSave = resolve; });
                    }}});
        }});
        const router = createRouter({history: createMemoryHistory(), routes: [{path: '/', component: Host}]});
        await router.push('/');
        await router.isReady();
        const wrapper = mount(Host, {attachTo: document.body, global: {plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}], [I18NextVue, {i18next: context.i18next}]],
            provide: {[frontendContextKey as symbol]: context}}});
        try {
            await flushFrontendPromises();
            await wrapper.findAll('[role="tab"]').find(tab => tab.text() === 'Groups')!.trigger('click');
            const createGroup = () => wrapper.findAll('button').find(button => button.text() === 'Create Group')!;
            await createGroup().trigger('click');
            const name = wrapper.get<HTMLInputElement>('[data-permission-group] input');
            const draftTarget = wrapper.get<HTMLSelectElement>('[data-permission-recipient]').element.value;
            expect(document.activeElement).toBe(name.element);
            await createGroup().trigger('click');
            expect(wrapper.get<HTMLSelectElement>('[data-permission-recipient]').element.value).toBe(draftTarget);
            expect(document.activeElement).toBe(name.element);
            await name.setValue('Retained Group');
            await wrapper.findAll('button').find(button => button.text() === 'Add member')!.trigger('click');
            await wrapper.find('[data-permission-search]').setValue('Selected');
            await new Promise(resolve => setTimeout(resolve, 350));
            await flushFrontendPromises();
            const candidate = `[data-permission-candidate="${person.profileId}"]`;
            expect(wrapper.find(candidate).exists()).toBe(true);
            await wrapper.find('[data-permission-search]').setValue('Changed text');
            await flushFrontendPromises();
            expect(wrapper.find(candidate).exists()).toBe(false);
            await wrapper.find('[data-permission-search]').setValue('Selected');
            await new Promise(resolve => setTimeout(resolve, 350));
            await flushFrontendPromises();
            await wrapper.get(candidate).trigger('click');

            // The incomplete fixed task cannot stage a partial recipe. Bulk Use changes only the draft's editable cell.
            const actions = wrapper.get('[data-permission-draft-actions]');
            actions.get<HTMLElement>('summary').element.click();
            await actions.get('[data-permission-draft-mode]').setValue('task');
            const actionSelect = (label: string) => actions.findAll('label').find(field => field.text().startsWith(label))!.get('select');
            const stage = () => actions.findAll('button').find(button => button.text() === 'Apply to draft')!;
            await actionSelect('Choose a common setup').setValue('basic-reading');
            expect(actions.text()).toContain('Excluded permissions');
            expect(stage().attributes('disabled')).toBeDefined();
            await actions.get('[data-permission-draft-mode]').setValue('bulk');
            await actions.get('[data-permission-bulk-responsibility]').setValue('use');
            expect(actions.get('table').text()).toContain('View only');
            const read = actions.get<HTMLSelectElement>(`[data-permission-bulk-pair='${readKey}']`);
            await read.setValue('allow');
            expect(actions.get('[data-permission-bulk-apply]').attributes('disabled')).toBeDefined();
            await actions.get('[data-permission-bulk-value]').setValue('deny');
            await actions.get('[data-permission-bulk-apply]').trigger('click');
            expect(read.element.value).toBe('deny');
            expect(reviews).toEqual([]);
            expect(writes).toEqual([]);
            await wrapper.get('[data-permission-review-request]').trigger('click');
            await flushFrontendPromises();
            expect(writes).toEqual([]);
            expect(wrapper.text()).toContain('No contributions are affected by these changes.');
            await wrapper.get('[data-permission-review-confirm]').trigger('click');
            expect(writes).toEqual([{policies: [], groups: [{operation: 'create', name: 'Retained Group', members: [person.profileId],
                changes: [{capability: 'resource.read', responsibility: 'use', value: 'deny'}]}]}]);
            expect(reviews).toEqual(writes);
            expect(acknowledgements).toEqual([{reviewToken: 'reviewed-access', prospectiveGroupIds: [groupId]}]);
            finishSave({createdGroupIds: [groupId]});
            await flushFrontendPromises();
            expect(editor.value!.awaitingAuthority).toBe(true);
            expect((wrapper.find('[data-permission-group] input').element as HTMLInputElement).value).toBe('Retained Group');
            expect(wrapper.text()).toContain(person.name);
            expect(wrapper.get('[data-permission-review-request]').attributes('disabled')).toBeDefined();
            failRead = false;
            await editor.value!.refresh();
            await flushFrontendPromises();
            expect(editor.value!.awaitingAuthority).toBe(false);
            expect(editor.value!.dirty).toBe(false);
            expect(writes).toHaveLength(1);
        } finally { wrapper.unmount(); context.queryClient.clear(); }
    });

    it('keeps policy-only Group edits available without a roster and compares complete membership as a logical set', () => {
        const initial = snapshot();
        initial.maintenance = {personalEntries: true, createGroup: true};
        const groupId = '44444444-4444-4444-8444-444444444444';
        const memberId = 'ABCDEFAB-CDEF-4ABC-8DEF-ABCDEFABCDEF';
        initial.policies[0]!.baseline.target = {kind: 'group', groupId};
        initial.policies[0]!.name = 'Policy only';
        initial.policies[0]!.memberCount = 7;
        const state = new PermissionAccessDrafts(initial);
        const key = Object.keys(state.rows)[0]!;
        state.rows[key]!.draft.values[readKey] = 'deny';
        expect(state.maintenanceSubmission()).toEqual({policies: [{target: {kind: 'group', groupId},
            changes: [{capability: 'resource.read', responsibility: 'use', value: 'deny'}], editToken: 'original'}], groups: []});
        expect(state.groups[key]).toBeUndefined();
        state.receiveGroup({groupId, name: 'Policy only', members: [{id: memberId, name: 'Actual member'}],
            cells: initial.policies[0]!.baseline.cells, editToken: 'whole-group', policyEditToken: 'same-policy'});
        state.setMember(key, {id: memberId.toLowerCase(), name: 'Actual member'}, true);
        expect(state.groups[key]!.draft.dirty).toBe(false);
        state.groups[key]!.draft.values.name = 'Renamed';
        expect(state.maintenanceSubmission()).toEqual({policies: [], groups: [{operation: 'update', groupId,
            editToken: 'whole-group', name: 'Renamed', changes: [{capability: 'resource.read', responsibility: 'use', value: 'deny'}]}]});
    });

    /** The same presenter renders retained facts without a root reference and offers only the guarded proof action. */
    it('opens retained proof independently of ordinary resource navigation', async () => {
        const session: SessionViewContract = {kind: 'anonymous', deployment: {buildId: 'fixture', apiCompatibility},
            context: null, csrfToken: null, locale: 'en', activeProfile: null, profiles: [], loginUrl: '/users/login', logoutUrl: null,
            shell: {version: 'fixture', imprintUrl: '/imprint', privacyPolicyUrl: '/privacy', localLoginEnabled: true,
                oidcEnabled: false, oidcName: 'Provider'}};
        const context = createFrontendContext({session}, true);

        // Use the literal admitted sources from the review fixture, with proof available after loss of ordinary Read.
        const records = reviewedContributions().map(({context, content}) => ({context, content}));
        const wrapper = mount(PermissionOwnContributions, {props: {contributions: {scope: 'own-current-sources', records},
            openUrl: () => '/allowed-open', proofUrl: ({poolId, invoiceId}) => `/private-proof/${poolId}/${invoiceId}`},
        global: {plugins: [[I18NextVue, {i18next: context.i18next}]], provide: {[frontendContextKey as symbol]: context}}});
        try {
            await flushFrontendPromises();
            const proof = wrapper.get('a[href^="/private-proof/"]');
            expect(proof.attributes('href')).toBe('/private-proof/55555555-5555-4555-8555-555555555555/37');
            const invoice = proof.element.closest('article');
            expect(invoice?.textContent).toContain('Corrected ticket');
            expect(invoice?.querySelector('a[href="/allowed-open"]')).toBeNull();
            expect(wrapper.find('a[href="/allowed-open"]').exists()).toBe(true);
        } finally { wrapper.unmount(); }
    });

    it('does not revive precommit observer authority after a confirmed Save and failed postconfirmation read', async () => {
        const session: SessionViewContract & TestSessionProof = {kind: 'account', deployment: {buildId: 'fixture', apiCompatibility},
            context: 'prepared-access-context', csrfToken: 'prepared-access-csrf', locale: 'en',
            activeProfile: {id: '22222222-2222-4222-8222-222222222222', name: 'Editor'},
            profiles: [{id: '22222222-2222-4222-8222-222222222222', name: 'Editor'}], loginUrl: '/users/login', logoutUrl: '/users/logout',
            shell: {version: 'fixture', imprintUrl: '/imprint', privacyPolicyUrl: '/privacy', localLoginEnabled: true, oidcEnabled: false, oidcName: 'Provider'}};
        const labels: PermissionAccessEditorLabels = {policies: 'Policies', local: 'Local setting', yourEffective: 'Your current result',
            sourceLimited: 'Source details are limited.', review: 'Review', save: 'Save', removed: 'Entry removed', discard: 'Discard', refresh: 'Refresh',
            values: {inherit: 'Inherit', allow: 'Allow', deny: 'Deny'},
            audiences: {everyone: 'Everyone', profile: 'Profiles', guest: 'Guests', fullAccount: 'Accounts', participant: 'Participants'},
            responsibilities: {use: 'Use', share: 'Share', appoint: 'Appoint', pass: 'Pass'},
            effective: {allow: 'Allowed', unavailable: 'Unavailable'}, memberCount: count => String(count)};
        const context = createFrontendContext({session}, true);
        context.hydrated.value = true;
        const editor = ref<InstanceType<typeof PermissionAccessEditor> | null>(null);
        const writes: NormalizedPermissionCellSaveContract[] = [];
        const acknowledgements: NormalizedPermissionReviewAcknowledgementContract[] = [];
        const reviews: NormalizedPermissionCellSaveContract[] = [];
        let completeReview!: TestValueConsumer<NormalizedPermissionChangeReviewContract>;
        let finishSave!: TestValueConsumer<NormalizedPermissionAccessSaveResultContract>;
        let failRead = true;
        let reads = 0;
        const visible = ref(true);
        const actual = snapshot();
        actual.policies[0]!.baseline.cells[0]!.value = 'deny';
        actual.policies[0]!.baseline.editToken = 'post-confirmation';
        const Host = defineComponent({setup() {
            const command = useCommand(async () => {}, false, {dirty: () => !!editor.value?.dirty, unknownMessage: 'draft.leaveUnknown'});
            return () => visible.value ? h(PermissionAccessEditor, {ref: editor, snapshot: snapshot(), command, labels, blocked: false, consequences,
                review: input => { reviews.push(input); return new Promise(resolve => { completeReview = resolve; }); },
                save: (input, acknowledgement) => {
                    writes.push(input);
                    acknowledgements.push(acknowledgement);
                    return new Promise(resolve => { finishSave = resolve; });
                },
                read: async () => { reads++; if (failRead) throw new Error('Fresh read failed'); return actual; }}) : h('p', 'Closed');
        }});
        const router = createRouter({history: createMemoryHistory(), routes: [{path: '/', component: Host}]});
        await router.push('/');
        await router.isReady();
        const wrapper = mount(Host, {attachTo: document.body, global: {
            plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}], [I18NextVue, {i18next: context.i18next}]],
            provide: {[frontendContextKey as symbol]: context},
        }});
        try {
            await flushFrontendPromises();
            await readUseControl(wrapper).setValue('deny');

            // A retired locale review cannot confirm or replace the preserved sparse draft.
            await wrapper.get('[data-permission-review-request]').trigger('click');
            context.locale.value = 'de';
            completeReview(await emptyAssessment());
            await flushFrontendPromises();
            expect(wrapper.find('[data-permission-review-confirm]').exists()).toBe(false);
            expect(writes).toEqual([]);
            context.locale.value = 'en';

            // Show actual admitted values and warnings without granting a link or rendering comparison material.
            await wrapper.get('[data-permission-review-request]').trigger('click');
            const report = await emptyAssessment();
            completeReview({...report, status: 'limited', disclosure: 'limited', warnings: ['disclosure-limited'],
                accessChanges: [{context: {title: 'Reviewed resource', ownerName: null, mayOpen: false},
                    subjectName: 'Visible subject', pairs: [{pair: {capability: 'resource.read', responsibility: 'use'},
                        before: {value: 'allow', attribution: 'limited'}, proposed: {value: 'unavailable', attribution: 'limited'}}]},
                {context: {title: 'Settings page currently open', ownerName: null, mayOpen: true, resource: snapshot().resource},
                    subjectName: 'Visible subject', pairs: [
                        {pair: {capability: 'resource.read', responsibility: 'use'},
                            before: {value: 'allow', attribution: 'limited', protectedOwner: true},
                            proposed: {value: 'unavailable', attribution: 'limited'}},
                        {pair: {capability: 'resource.delete', responsibility: 'use'},
                            before: {value: 'allow', attribution: 'limited'},
                            proposed: {value: 'unavailable', attribution: 'limited', explicitDeny: true}},
                    ]}],
                contributions: reviewedContributions()});
            await flushFrontendPromises();
            const reviewPanel = wrapper.get('[data-permission-consequence-review]');
            const loss = reviewPanel.get('[data-permission-review-loss]');
            expect(loss.text()).toContain('Visible subject will no longer be able to open Reviewed resource.');
            expect(loss.text()).toContain('Change arrival or departure dates');
            expect(loss.text()).toContain('Change dietary choices');
            expect(loss.text()).not.toContain('Cancel registration');
            const registration = reviewPanel.findAll('article').find(article => article.text().includes('Admitted dietary note'))!;
            expect(registration.text()).toContain('This commitment stays saved.');
            const cancellation = registration.findAll('dt').find(term => term.text() === 'Cancel registration')!;
            expect(cancellation.element.nextElementSibling?.textContent?.trim()).toBe('Still available');
            expect(registration.text()).toContain('01/07/2027 – 03/07/2027');
            expect(reviewPanel.text()).toContain('Visible subject');
            expect(reviewPanel.text()).toContain('Allowed → Unavailable');
            const currentPage = reviewPanel.findAll('article').find(article => article.get('h4').text() === 'Settings page currently open')!;
            expect(currentPage.text()).toContain('Allowed (protected owner access) → Unavailable');
            expect(currentPage.get('[data-permission-action-summary="resource.delete"]').text()).toContain('Allowed → Denied');
            expect(currentPage.find('a').exists()).toBe(false);
            for (const visible of ['Collect from the front desk.', 'Admitted passenger', 'Admitted driver', 'Role instructions',
                'Admitted shared instructions', 'Admitted dietary note', 'Corrected ticket', 'Proof attached',
                'Retained adjustment', 'Saved settlement note', 'Visible covered person', 'Payer note']) {
                expect(reviewPanel.text()).toContain(visible);
            }
            const exemptions = reviewPanel.findAll('dt').filter(term => term.text() === 'Exempt from payment');
            expect(exemptions.map(term => term.element.nextElementSibling?.textContent?.trim())).toEqual(['Unknown', 'No']);
            const payer = reviewPanel.findAll('article').find(article => article.text().includes('Saved payer share'))!;
            expect(payer.get('strong.fs-5').text()).toBe('9.00');
            expect(payer.get('.badge').text()).toBe('Payment due');
            const baseShare = payer.findAll('dt').find(term => term.text() === 'Saved base share')!;
            expect(baseShare.element.nextElementSibling?.textContent?.trim()).toBe('9.00');
            expect(reviewPanel.text()).not.toContain(report.reviewToken);
            expect(reviewPanel.text()).not.toContain('55555555-5555-4555-8555-555555555555');
            expect(reviewPanel.findAll('a').map(link => link.attributes('href'))).toEqual(['/actual-resource']);
            expect(writes).toEqual([]);
            await wrapper.get('[data-permission-review-confirm]').trigger('click');
            expect(reviews).toEqual([writes[0], writes[0]]);
            expect(acknowledgements).toEqual([{reviewToken: report.reviewToken, prospectiveGroupIds: []}]);

            // This actual observer completion predates confirmation and must never become its later comparison baseline.
            const precommit = snapshot();
            precommit.policies[0]!.baseline.editToken = 'precommit-observer';
            editor.value!.receive(precommit);
            finishSave({createdGroupIds: []});
            await flushFrontendPromises();
            expect(reads).toBe(1);
            expect(writes[0]!.policies[0]!.editToken).toBe('original');
            expect(editor.value!.awaitingAuthority).toBe(true);
            expect(readUseControl(wrapper).element).toHaveProperty('value', 'deny');
            editor.value!.receive(precommit);
            expect(editor.value!.awaitingAuthority).toBe(true);

            // Only the deliberate new postconfirmation read can restore editing after a failed refresh.
            failRead = false;
            await wrapper.findAll('button').find(button => button.text() === 'Refresh')!.trigger('click');
            await flushFrontendPromises();
            expect(reads).toBe(2);
            expect(editor.value!.awaitingAuthority).toBe(false);
            expect(editor.value!.dirty).toBe(false);
            expect(writes).toHaveLength(1);

            // Save a personal policy while another policy is selected, then observe its actual removal in the causal read.
            const withPersonal = snapshot();
            withPersonal.policies[0]!.baseline.cells[0]!.value = 'deny';
            withPersonal.policies[0]!.baseline.editToken = 'post-confirmation';
            withPersonal.policies.push({baseline: {target: {kind: 'personal', profileId: session.activeProfile!.id},
                exists: true, cells: [{capability: 'resource.read', responsibility: 'use', value: 'allow'}], editToken: 'personal-before-save'},
                name: 'Pat', memberCount: null});
            editor.value!.receive(withPersonal, context.capture());
            await flushFrontendPromises();
            const personalValue = permissionAccessTargetKey(withPersonal.policies[1]!.baseline.target);
            await openRecipientType(wrapper, 'People');
            await wrapper.get('[data-permission-recipient]').setValue(personalValue);
            await readUseControl(wrapper).setValue('deny');
            await openRecipientType(wrapper, 'Audiences');
            await wrapper.get('[data-permission-review-request]').trigger('click');
            completeReview(await emptyAssessment());
            await flushFrontendPromises();
            await wrapper.get('[data-permission-review-confirm]').trigger('click');
            finishSave({createdGroupIds: []});
            await flushFrontendPromises();
            expect(reads).toBe(3);
            expect(editor.value!.awaitingAuthority).toBe(true);
            expect(writes).toHaveLength(2);

            // Withheld comparisons cannot trap a removed row behind disabled selection or prevent local discard.
            expect(wrapper.get('[data-permission-recipient]').attributes('disabled')).toBeUndefined();
            await openRecipientType(wrapper, 'People');
            await wrapper.get('[data-permission-recipient]').setValue(personalValue);
            expect(wrapper.text()).toContain('Entry removed');
            const discard = wrapper.findAll('button').find(button => button.text() === 'Discard')!;
            expect(discard.attributes('disabled')).toBeUndefined();
            await discard.trigger('click');
            expect(editor.value!.awaitingAuthority).toBe(false);
            expect(editor.value!.dirty).toBe(false);
            expect(wrapper.find('[data-permission-recipient]').exists()).toBe(false);
            expect(reads).toBe(3);
            expect(writes).toHaveLength(2);

            // A language change retains machine input; an old-language observer cannot replace its reviewed comparison.
            await openRecipientType(wrapper, 'Audiences');
            await readUseControl(wrapper).setValue('inherit');
            const oldLocale = context.capture();
            context.locale.value = 'de';
            await flushFrontendPromises();
            expect(wrapper.find('section').exists()).toBe(true);
            expect(editor.value!.dirty).toBe(true);
            editor.value!.receive(precommit, oldLocale);
            await wrapper.get('[data-permission-review-request]').trigger('click');
            completeReview(await emptyAssessment());
            await flushFrontendPromises();
            await wrapper.get('[data-permission-review-confirm]').trigger('click');
            expect(writes[2]!.policies[0]!.editToken).toBe('post-confirmation');

            // Closing only the child leaves its enclosing real command mounted but forbids a retired panel's new private read.
            visible.value = false;
            await flushFrontendPromises();
            finishSave({createdGroupIds: []});
            await flushFrontendPromises();
            expect(reads).toBe(3);
        } finally {
            wrapper.unmount();
            await context.queryClient.cancelQueries();
            context.queryClient.clear();
        }
    });

    it('submits explicit Inherit once while preserving visible uneditable Deny and omitted tuples', () => {
        const original = snapshot();
        const state = new PermissionAccessDrafts(original);
        const row = Object.values(state.rows)[0]!;
        row.draft.values[readKey] = 'inherit';
        row.draft.values[shareKey] = 'allow';

        // Even direct local mutation cannot make a disabled tuple part of the sparse authorized patch.
        expect(state.submission()).toEqual({policies: [{target: {kind: 'audience', audience: 'profile'},
            changes: [{capability: 'resource.read', responsibility: 'use', value: 'inherit'}], editToken: 'original'}]});
        expect(row.draft.baseline.values[shareKey]).toBe('deny');
        expect(original.policies[0]!.baseline.cells[0]!.value).toBe('allow');
    });

    it('retains conflicting local values until deliberate Mine/Current review uses the new responsibility baseline', () => {
        const state = new PermissionAccessDrafts(snapshot());
        const row = Object.values(state.rows)[0]!;
        row.draft.values[readKey] = 'inherit';
        const current = snapshot();
        current.policies[0]!.baseline.cells[0]!.value = 'deny';
        current.policies[0]!.baseline.editToken = 'current';
        state.receive(current);

        // Background data cannot replace the old token while the same tuple changed differently.
        expect(row.draft.values[readKey]).toBe('inherit');
        expect(row.draft.etag).toBe('original');
        expect(() => state.submission()).toThrow('review');
        expect(row.draft.review()).toBe(false);
        row.draft.choices[readKey] = 'mine';
        expect(row.draft.review()).toBe(true);
        expect(state.submission().policies[0]!.editToken).toBe('current');
        expect(state.submission().policies[0]!.changes[0]!.value).toBe('inherit');
    });

    it('adopts lost editability for an untouched Access cell while preserving review for a touched cell', () => {
        const initial = snapshot();
        initial.resource.resourceType = 'packing';
        const title = {capability: 'resource.title.edit', responsibility: 'use'} as const;
        const titleKey = permissionPairKey(title.capability, title.responsibility);
        initial.pairs.push({...title, label: 'Title', help: '', editable: true});
        initial.policies[0]!.baseline.cells.push({...title, value: 'deny'});
        const current: NormalizedPermissionAccessEditorContract = {...initial,
            pairs: initial.pairs.map(pair => pair.capability === title.capability ? {...pair, editable: false} : pair),
            policies: initial.policies.map(policy => ({...policy, baseline: {...policy.baseline, editToken: 'current',
                cells: policy.baseline.cells.map(cell => cell.capability === title.capability ? {...cell, value: 'allow'} : cell)}}))};
        const expected = {policies: [{target: initial.policies[0]!.baseline.target,
            changes: [{capability: 'resource.read', responsibility: 'use', value: 'inherit'}], editToken: 'current'}]};

        const untouched = new PermissionAccessDrafts(initial);
        const untouchedRow = Object.values(untouched.rows)[0]!.draft;
        untouchedRow.values[readKey] = 'inherit';
        untouched.receive(current);
        expect(untouchedRow.values[titleKey]).toBe('allow');
        expect(untouchedRow.baseline.editableFields).not.toContain(titleKey);
        expect(untouchedRow.remote).toBeNull();
        expect(untouched.submission()).toEqual(expected);

        const touched = new PermissionAccessDrafts(initial);
        const touchedRow = Object.values(touched.rows)[0]!.draft;
        touchedRow.values[readKey] = 'inherit';
        touchedRow.values[titleKey] = 'inherit';
        touched.receive(current);
        expect(touchedRow.values[titleKey]).toBe('inherit');
        expect(touchedRow.etag).toBe('original');
        expect(() => touched.submission()).toThrow('review');
        expect(touchedRow.review()).toBe(true);
        expect(touchedRow.values[titleKey]).toBe('allow');
        expect(touchedRow.baseline.editableFields).not.toContain(titleKey);
        expect(touched.submission()).toEqual(expected);
    });

    it('keeps removed dirty headers without implicit recreation and never transfers drafts to another resource', () => {
        const state = new PermissionAccessDrafts(snapshot());
        const row = Object.values(state.rows)[0]!;
        row.draft.values[readKey] = 'deny';
        const removed = snapshot();
        removed.policies = [];
        state.receive(removed);
        expect(row.present).toBe(false);
        expect(row.draft.values[readKey]).toBe('deny');
        expect(() => state.submission()).toThrow('review');

        const unrelated = snapshot();
        unrelated.resource.resourceId = '22222222-2222-4222-8222-222222222222';
        expect(state.receive(unrelated)).toBe(false);
        expect(row.present).toBe(false);
    });

    it('keeps confirmed values awaiting actual authority without silently issuing another changed patch', () => {
        const state = new PermissionAccessDrafts(snapshot());
        const row = Object.values(state.rows)[0]!;
        row.draft.values[readKey] = 'deny';
        state.confirm(state.capture());
        expect(row.draft.awaitingAuthority).toBe(true);
        expect(state.submission()).toEqual({policies: []});
        expect(row.draft.etag).toBe('original');
        const actual = snapshot();
        actual.policies[0]!.baseline.cells[0]!.value = 'deny';
        actual.policies[0]!.baseline.editToken = 'after-save';
        state.receive(actual);
        expect(row.draft.awaitingAuthority).toBe(false);
        expect(row.draft.etag).toBe('after-save');
        expect(row.draft.dirty).toBe(false);
    });

    it('withholds a confirmed removed header comparison while retaining its saved values for deliberate local discard', () => {
        const original = snapshot();
        original.policies[0]!.baseline.target = {kind: 'personal', profileId: '22222222-2222-4222-8222-222222222222'};
        original.policies[0]!.name = 'Pat';
        const state = new PermissionAccessDrafts(original);
        const row = Object.values(state.rows)[0]!;
        row.draft.values[readKey] = 'deny';
        state.confirm(state.capture());

        // A complete postconfirmation read proves absence, not a current comparison or implicit regrant.
        const removed = snapshot();
        removed.policies = [];
        state.receive(removed);
        expect(row.present).toBe(false);
        expect(row.draft.awaitingAuthority).toBe(true);
        expect(row.draft.values[readKey]).toBe('deny');
        expect(row.draft.etag).toBe('original');
        expect(state.submission()).toEqual({policies: []});
    });
});
