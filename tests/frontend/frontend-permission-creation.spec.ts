// @vitest-environment happy-dom

/** Mounted prepared creation uses the real shared draft, admission, unknown-command and confirmed-navigation owners.
 * Controlled source/transport completions test client lifetime only; backend creation/policy authority has real persistence cases. */
import type {EntityCreationResultContract, NormalizedPermissionCreationContextContract, NormalizedPermissionCreationSettingsContract,
    PageEntryOutcomeContract, EntityAdministratorProfileOptionsContract} from '../../src/types/shared/ApiSchemas';
import type {PermissionCreationLabels, PermissionAccessMaintenanceLabels, PermissionCreationSource} from '../../src/types/browser/FrontendPermissionTypes';
import type {TestValueConsumer} from '../../src/types/tests/TestTypes';
import {describe, expect, it} from 'vitest';
import {defineComponent, h, ref} from 'vue';
import {mount} from '@vue/test-utils';
import {createMemoryHistory, createRouter} from 'vue-router';
import {VueQueryPlugin} from '@tanstack/vue-query';
import I18NextVue from 'i18next-vue';
import {permissionAudiences} from '../../src/common/generated/domainChoices';
import {permissionPairKey} from '../../src/common/lib/permissionIdentifiers';
import {createFrontendContext, frontendContextKey} from '../../src/frontend/app/context';
import {InvalidInputError, UnconfirmedResponseError} from '../../src/frontend/app/transport/errors';
import {usePermissionCreation} from '../../src/frontend/composables/entity/permissionCreation';
import {PermissionCreationDrafts} from '../../src/frontend/composables/entity/permissionCreationDraft';
import PermissionCreationEditor from '../../src/frontend/components/entity/PermissionCreationEditor.vue';
import {createFrontendEventSession} from '../factories/frontendEventFactory';
import {flushFrontendPromises} from '../support/frontendAsync';

const readKey = permissionPairKey('resource.read', 'use');
const exportKey = permissionPairKey('resource.export', 'use');
const labels: PermissionCreationLabels = {policies: 'Policies', local: 'Local', unselected: 'No selected starter',
    incomplete: 'Some starters have no selected default.', inheritance: 'Event inheritance', mandatory: 'Required connection inputs',
    incompatible: 'Definitions changed; keep this draft for review.', values: {allow: 'Allow', deny: 'Deny', inherit: 'Inherit'},
    audiences: {everyone: 'Everyone', profile: 'Profiles', guest: 'Guests', fullAccount: 'Accounts', participant: 'Participants'},
    responsibilities: {use: 'Use', share: 'Share', appoint: 'Appoint', pass: 'Pass'}};
const identityLabels: PermissionAccessMaintenanceLabels = {addPerson: 'Add person', removePerson: 'Remove person', search: 'Search',
    selectPerson: 'Choose a person', group: 'Group', createGroup: 'Create group', editGroup: 'Edit group', deleteGroup: 'Delete group',
    name: 'Name', members: 'Members', addMember: 'Add member', removeMember: 'Remove member', cancel: 'Discard local subject',
    selectedEffective: 'Selected results', acknowledge: 'Finish review'};

/** A controlled admitted definition includes both settled Inherit and one deliberately unresolved input. */
function definitions(): NormalizedPermissionCreationContextContract {
    const pairs: NormalizedPermissionCreationContextContract['pairs'] = [
        {capability: 'resource.read', responsibility: 'use', label: 'Read', help: 'Read this resource', editable: true},
        {capability: 'resource.export', responsibility: 'use', label: 'Export', help: 'No selected host starter', editable: true},
        {capability: 'resource.read', responsibility: 'share', label: 'Read', help: 'Share Read', editable: true},
        {capability: 'connections.read', responsibility: 'use', label: 'Connections', help: 'Read connection', editable: true},
        {capability: 'connections.manage', responsibility: 'use', label: 'Manage connections', help: 'Manage connection', editable: true},
    ];
    return {resourceType: 'packing', completeness: 'partial', pairs,
        unresolved: [{capability: 'resource.export', responsibility: 'use'}],
        optionalPairs: [{capability: 'resource.read', responsibility: 'use'}, {capability: 'resource.read', responsibility: 'share'}],
        mandatoryPairs: [{capability: 'connections.read', responsibility: 'use'}, {capability: 'connections.manage', responsibility: 'use'}],
        policies: permissionAudiences.map(audience => ({target: {kind: 'audience', audience},
            cells: pairs.filter(pair => pair.capability !== 'resource.export').map(pair => ({capability: pair.capability,
                responsibility: pair.responsibility, value: audience === 'profile' && pair.capability === 'resource.read'
                    && pair.responsibility === 'use' ? 'allow' : 'inherit'}))}))};
}

/** Mount the real identity panel/creation command with an independent current Session and an unfinished local Group. */
async function candidateFixture(searchProfiles: NonNullable<PermissionCreationSource<EntityCreationResultContract>['searchProfiles']>) {
    const context = createFrontendContext({session: createFrontendEventSession()}, true);
    context.hydrated.value = true;
    let creation!: ReturnType<typeof usePermissionCreation<EntityCreationResultContract>>;
    const visible = ref(true);
    const Host = defineComponent({setup() {
        creation = usePermissionCreation<EntityCreationResultContract>({context: definitions(), dirty: () => true, eligible: () => true,
            eventId: () => null, readEntry: async () => ({kind: 'render'}), navigateEntry: async () => false,
            destination: result => `/packing/${result.id}`, success: 'packing.created', unknownMessage: 'draft.leaveUnknown', searchProfiles,
            collect: () => async () => ({id: '33333333-3333-4333-8333-333333333333'})});
        return () => visible.value ? h(PermissionCreationEditor, {state: creation.state, labels, connected: false,
            blocked: creation.blocked.value, identity: creation.identity, identityLabels}) : h('p', 'Closed permission panel');
    }});
    const router = createRouter({history: createMemoryHistory(), routes: [{path: '/', component: Host}]});
    await router.push('/'); await router.isReady();
    const wrapper = mount(Host, {global: {plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}],
        [I18NextVue, {i18next: context.i18next}]], provide: {[frontendContextKey as symbol]: context}}});
    const key = creation.state.addGroup();
    creation.state.groups[key]!.draft.values.name = 'Unfinished team';
    await wrapper.find('[data-creation-profile-query]').setValue('Selected');
    return {context, creation, visible, wrapper, key};
}

describe('prepared normalized creation composition', () => {
    it('submits named and new Group choices with the same root/File command and retains them through validation and unknown delivery', async () => {
        const context = createFrontendContext({session: createFrontendEventSession()}, true);
        context.hydrated.value = true;
        const profileId = '44444444-4444-4444-8444-444444444444';
        const file = new File(['retained bytes'], 'selected.png', {type: 'image/png'});
        const captured: NormalizedPermissionCreationSettingsContract[] = [];
        const files: File[] = [];
        let writes = 0;
        let creation!: ReturnType<typeof usePermissionCreation<EntityCreationResultContract>>;
        const Host = defineComponent({setup() {
            creation = usePermissionCreation<EntityCreationResultContract>({context: definitions(), dirty: () => true, eligible: () => true,
                eventId: () => null, readEntry: async () => ({kind: 'render'}), navigateEntry: async () => false,
                destination: result => `/packing/${result.id}`, success: 'packing.created', unknownMessage: 'draft.leaveUnknown',
                searchProfiles: async () => [{profileId, name: 'Selected account', username: 'selected-account', isGuest: false}],
                collect: settings => {
                    captured.push(settings);
                    files.push(file);
                    return async () => { writes++; if (writes === 1) throw new InvalidInputError('Form rejected'); throw new UnconfirmedResponseError(); };
                }});
            return () => h(PermissionCreationEditor, {state: creation.state, labels, connected: false, blocked: creation.blocked.value,
                identity: creation.identity, identityLabels});
        }});
        const router = createRouter({history: createMemoryHistory(), routes: [{path: '/', component: Host}]});
        await router.push('/'); await router.isReady();
        const wrapper = mount(Host, {global: {plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}],
            [I18NextVue, {i18next: context.i18next}]], provide: {[frontendContextKey as symbol]: context}}});
        try {
            creation.identity!.selected.value = profileId;
            expect(creation.identity!.addPersonal()).toBeUndefined();
            await wrapper.find('[data-creation-profile-query]').setValue('Selected');
            await wrapper.find('[data-creation-profile-search]').trigger('click');
            await flushFrontendPromises();
            await wrapper.find('[data-creation-profile-choice]').setValue(profileId);
            await wrapper.find('[data-creation-personal]').trigger('click');
            const personal = Object.values(creation.state.personal)[0]!;
            personal.draft.values[readKey] = 'deny';
            expect(personal.draft.etag).toBeUndefined();
            await wrapper.find('[data-creation-group]').trigger('click');
            await wrapper.find('[data-creation-group-name]').setValue('Working team');
            const group = Object.values(creation.state.groups)[0]!;
            group.policy.values[readKey] = 'allow';
            await wrapper.find('[data-creation-profile-query]').setValue('Selected');
            await wrapper.find('[data-creation-profile-search]').trigger('click');
            await flushFrontendPromises();
            await wrapper.find('[data-creation-profile-choice]').setValue(profileId);
            await wrapper.find('[data-creation-member]').trigger('click');
            await creation.submit();
            expect(writes).toBe(1);
            expect(creation.command.uncertain.value).toBe(false);
            expect(group.draft.values.name).toBe('Working team');
            expect(personal.draft.values[readKey]).toBe('deny');
            context.locale.value = 'de';
            creation.receive(definitions(), context.capture());
            await creation.submit();
            expect(writes).toBe(2);
            expect(creation.command.uncertain.value).toBe(true);
            const personalBody = captured[1]!.policies.find(policy => policy.target.kind === 'personal')!;
            expect(personalBody.target).toEqual({kind: 'personal', profileId});
            expect(personalBody.cells).toContainEqual({capability: 'resource.read', responsibility: 'use', value: 'deny'});
            expect(personalBody.cells).toContainEqual({capability: 'resource.export', responsibility: 'use', value: 'inherit'});
            expect(captured[1]!.groups).toHaveLength(1);
            expect(captured[1]!.groups[0]).toMatchObject({name: 'Working team', members: [profileId]});
            expect(captured[1]!.groups[0]!.cells).toContainEqual({capability: 'resource.read', responsibility: 'use', value: 'allow'});
            expect(captured[1]!.groups[0]).not.toHaveProperty('groupId');
            expect(JSON.stringify(captured[1])).not.toContain('new:');
            expect(group.draft.etag).toBeUndefined();
            expect(group.policy.etag).toBeUndefined();
            expect(files).toEqual([file, file]);
            await creation.submit();
            expect(writes).toBe(2);
            expect(group.draft.values.name).toBe('Working team');
        } finally { wrapper.unmount(); context.queryClient.clear(); }
    });

    it.each(['query', 'locale', 'actor', 'panel'] as const)('withholds a pending creation candidate after %s retirement without changing local Group values', async retirement => {
        let finish!: TestValueConsumer<EntityAdministratorProfileOptionsContract>;
        const {creation, context, visible, wrapper, key} = await candidateFixture(() => new Promise(resolve => { finish = resolve; }));
        try {
            await wrapper.find('[data-creation-profile-search]').trigger('click');
            await flushFrontendPromises();
            if (retirement === 'query') creation.identity!.query.value = 'Changed';
            else if (retirement === 'locale') context.locale.value = 'de';
            else if (retirement === 'actor') context.epoch.value++;
            else { visible.value = false; await flushFrontendPromises(); }
            finish([{profileId: '44444444-4444-4444-8444-444444444444', name: 'Selected', username: 'selected', isGuest: false}]);
            await flushFrontendPromises();
            expect(creation.identity!.options.value).toEqual([]);
            expect(creation.state.groups[key]!.draft.values.name).toBe('Unfinished team');
            if (retirement === 'actor') expect(creation.blocked.value).toBe(true);
        } finally { wrapper.unmount(); context.queryClient.clear(); }
    });

    it.each(['query', 'locale', 'actor', 'panel'] as const)('withholds rejected candidate feedback after %s retirement', async retirement => {
        let fail!: TestValueConsumer<unknown>;
        const {creation, context, visible, wrapper, key} = await candidateFixture(() => new Promise((_resolve, reject) => { fail = reject; }));
        try {
            await wrapper.find('[data-creation-profile-search]').trigger('click');
            await flushFrontendPromises();
            if (retirement === 'query') creation.identity!.query.value = 'Changed';
            else if (retirement === 'locale') context.locale.value = 'de';
            else if (retirement === 'actor') context.epoch.value++;
            else { visible.value = false; await flushFrontendPromises(); }
            fail(new Error('Old lookup failed'));
            await flushFrontendPromises();
            expect(creation.command.error.value).toBeNull();
            expect(creation.command.uncertain.value).toBe(false);
            expect(creation.identity!.options.value).toEqual([]);
            expect(creation.state.groups[key]!.draft.values.name).toBe('Unfinished team');
        } finally { wrapper.unmount(); context.queryClient.clear(); }
    });

    it('presents a current candidate failure through existing read feedback without making creation uncertain', async () => {
        let unavailable = true;
        const {creation, context, wrapper, key} = await candidateFixture(async () => {
            if (unavailable) throw new Error('Current lookup failed');
            return [{profileId: '44444444-4444-4444-8444-444444444444', name: 'Selected', username: 'selected', isGuest: false}];
        });
        try {
            await wrapper.find('[data-creation-profile-search]').trigger('click');
            await flushFrontendPromises();
            expect(creation.command.error.value).not.toBeNull();
            expect(creation.command.uncertain.value).toBe(false);
            expect(creation.state.groups[key]!.draft.values.name).toBe('Unfinished team');
            unavailable = false;
            await wrapper.find('[data-creation-profile-search]').trigger('click');
            await flushFrontendPromises();
            expect(creation.command.error.value).toBeNull();
            expect(creation.identity!.options.value).toHaveLength(1);
        } finally { wrapper.unmount(); context.queryClient.clear(); }
    });
    it('retains root/File/permission choices through admission Retry, validation and failed confirmed navigation without replay', async () => {
        const context = createFrontendContext({session: createFrontendEventSession()}, true);
        context.hydrated.value = true;
        const title = ref('Entered root');
        const file = ref<File | null>(new File(['chosen bytes'], 'chosen.png', {type: 'image/png'}));
        const collection = ref(['Entered item']);
        const eventId = ref<string | null>('22222222-2222-4222-8222-222222222222');
        const settings: NormalizedPermissionCreationSettingsContract[] = [];
        const rootValues: string[] = [];
        const selectedFiles: (File | null)[] = [];
        const collectionValues: string[][] = [];
        let reads = 0, writes = 0;
        let destinationLoads = 0;
        let failAdmission = true, invalid = true;
        let creation!: ReturnType<typeof usePermissionCreation<EntityCreationResultContract>>;

        /** Preserve an existing default and selection for a shared pair without a current Packing operation. */
        function connectedDefinitions(): NormalizedPermissionCreationContextContract {
            const fixture = definitions();
            fixture.pairs.push({capability: 'items.remove', responsibility: 'use', label: 'Remove items', help: 'Remove entries', editable: true});
            fixture.unresolved = [{capability: 'items.remove', responsibility: 'use'}];
            fixture.optionalPairs.push({capability: 'resource.export', responsibility: 'use'});
            fixture.policies.find(policy => policy.target.kind === 'audience' && policy.target.audience === 'profile')!
                .cells.push({capability: 'resource.export', responsibility: 'use', value: 'deny'});
            return fixture;
        }
        const Host = defineComponent({setup() {
            creation = usePermissionCreation<EntityCreationResultContract>({context: connectedDefinitions(),
                dirty: () => !!title.value || !!file.value, eligible: () => !!title.value, eventId: () => eventId.value,
                readEntry: async () => { reads++; if (failAdmission) throw new Error('Admission unavailable'); return {kind: 'render'}; },
                navigateEntry: async () => false, destination: result => `/packing/${result.id}`,
                success: 'packing.created', unknownMessage: 'draft.leaveUnknown', collect: value => {
                    settings.push(value);
                    rootValues.push(title.value);
                    selectedFiles.push(file.value);
                    collectionValues.push([...collection.value]);
                    return async () => { writes++; if (invalid) throw new InvalidInputError('Rejected form'); return {id: '33333333-3333-4333-8333-333333333333'}; };
                }});
            return () => h(PermissionCreationEditor, {state: creation.state, labels, connected: eventId.value !== null,
                blocked: creation.blocked.value});
        }});
        const router = createRouter({history: createMemoryHistory(), routes: [{path: '/', component: Host},
            {path: '/packing/:id', component: async () => { destinationLoads++; throw new Error('Destination module unavailable'); }}]});
        router.onError(() => {});
        await router.push('/');
        await router.isReady();
        const wrapper = mount(Host, {global: {plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}],
            [I18NextVue, {i18next: context.i18next}]], provide: {[frontendContextKey as symbol]: context}}});
        try {
            await flushFrontendPromises();
            await wrapper.get('button[aria-expanded="false"]').trigger('click');
            const audience = wrapper.get('[data-creation-permission-audience]');
            await audience.setValue('profile');
            expect(wrapper.get('[data-permission-audience-guide]').text()).toContain('Includes people signed in as guests or with an account.');
            expect(wrapper.get('[data-permission-draft-continuity]').text()).toContain('Your choices stay in this form');
            await wrapper.get('[data-permission-action]').setValue('resource.read');
            await wrapper.get('[data-creation-capability="resource.read"][data-creation-responsibility="use"]').setValue('inherit');
            await audience.setValue('guest');
            expect(wrapper.get('[data-permission-audience-guide]').text()).toContain('Includes people who signed in as guests.');
            await audience.setValue('profile');
            await wrapper.get('[data-permission-action]').setValue('resource.read');
            expect(wrapper.get<HTMLSelectElement>('[data-creation-capability="resource.read"][data-creation-responsibility="use"]').element.value).toBe('inherit');
            expect(wrapper.find('[data-creation-capability="resource.export"]').exists()).toBe(false);
            expect(wrapper.text()).not.toContain('Export data');
            await wrapper.get('[data-permission-task="organize"]').trigger('click');
            await wrapper.get('[data-creation-capability="items.remove"][data-creation-responsibility="use"]').setValue('inherit');
            for (const checkbox of wrapper.findAll('input[type="checkbox"]')) await checkbox.setValue(false);
            await creation.submit();
            expect(reads).toBe(1);
            expect(writes).toBe(0);
            expect(settings).toEqual([]);
            failAdmission = false;
            await creation.retrySubmissionAdmission();
            expect(reads).toBe(2);
            expect(writes).toBe(0);
            expect(file.value?.name).toBe('chosen.png');
            expect(title.value).toBe('Entered root');

            // Locale wording and refreshed starters cannot overwrite already
            // displayed explicit choices or create a synthetic comparison token.
            const oldScope = context.capture();
            context.locale.value = 'de';
            const localized = connectedDefinitions();
            localized.pairs[0]!.label = 'Lesen';
            localized.policies.find(policy => policy.target.kind === 'audience' && policy.target.audience === 'profile')!.cells[0]!.value = 'deny';
            creation.receive(localized, oldScope);
            expect(creation.state.context.pairs[0]!.label).toBe('Read');
            creation.receive(localized, context.capture());
            expect(creation.state.context.pairs[0]!.label).toBe('Lesen');
            await flushFrontendPromises();
            expect(wrapper.get('[data-permission-audience-guide]').text()).toContain('als Gast oder mit einem Konto angemeldet');
            expect(wrapper.get('[data-permission-draft-continuity]').text()).toContain('Deine Einstellungen bleiben im Formular');
            expect(creation.state.audiences.find(row => row.audience === 'profile')!.draft.values[readKey]).toBe('inherit');
            expect(creation.state.audiences.every(row => row.draft.etag === undefined)).toBe(true);
            const retainedInheritance = [{capability: 'resource.export', responsibility: 'use'}];
            expect(creation.state.submission(eventId.value).optionalPairs).toEqual(retainedInheritance);
            eventId.value = null;
            expect(creation.state.submission(eventId.value)).not.toHaveProperty('optionalPairs');
            eventId.value = '22222222-2222-4222-8222-222222222222';
            expect(creation.state.submission(eventId.value).optionalPairs).toEqual(retainedInheritance);

            await creation.submit();
            expect(writes).toBe(1);
            expect(creation.command.outcome.value?.confirmation).toBe('rejected');
            expect(settings[0]!.policies.find(policy => policy.target.kind === 'audience' && policy.target.audience === 'profile')!.cells)
                .toEqual(expect.arrayContaining([{capability: 'resource.read', responsibility: 'use', value: 'inherit'},
                    {capability: 'items.remove', responsibility: 'use', value: 'inherit'},
                    {capability: 'resource.export', responsibility: 'use', value: 'deny'}]));
            expect(settings[0]!.policies.find(policy => policy.target.kind === 'audience' && policy.target.audience === 'everyone')!.cells
                .some(cell => cell.capability === 'resource.export')).toBe(false);
            expect(settings[0]!.groups).toEqual([]);
            expect(file.value?.name).toBe('chosen.png');
            invalid = false;
            expect(await creation.submit()).toMatchObject({id: '33333333-3333-4333-8333-333333333333'});
            expect(writes).toBe(2);
            expect(creation.command.outcome.value?.confirmation).toBe('confirmed');
            expect(creation.destination.target.value).toBe('/packing/33333333-3333-4333-8333-333333333333');
            expect(destinationLoads).toBe(1);
            expect(router.currentRoute.value.fullPath).toBe('/');
            expect(creation.blocked.value).toBe(true);
            await creation.submit();
            await creation.destination.retry();
            expect(writes).toBe(2);
            expect(destinationLoads).toBe(2);
            expect(router.currentRoute.value.fullPath).toBe('/');
            expect(rootValues).toEqual(['Entered root', 'Entered root']);
            expect(selectedFiles).toEqual([file.value, file.value]);
            expect(collectionValues).toEqual([['Entered item'], ['Entered item']]);
        } finally {
            wrapper.unmount();
            await context.queryClient.cancelQueries();
            context.queryClient.clear();
        }
    });

    it('keeps unknown creation nonreplayable after a fresh admission read and retires controls with the actor', async () => {
        const context = createFrontendContext({session: createFrontendEventSession()}, true);
        context.hydrated.value = true;
        let reads = 0, writes = 0;
        let creation!: ReturnType<typeof usePermissionCreation<EntityCreationResultContract>>;
        const Host = defineComponent({setup() {
            creation = usePermissionCreation<EntityCreationResultContract>({context: definitions(), dirty: () => true,
                eligible: () => true, eventId: () => null, readEntry: async () => { reads++; return {kind: 'render'}; },
                navigateEntry: async () => false, destination: result => `/created/${result.id}`, success: 'packing.created',
                unknownMessage: 'draft.leaveUnknown', collect: () => async () => { writes++; throw new UnconfirmedResponseError(); }});
            return () => h(PermissionCreationEditor, {state: creation.state, labels, connected: false, blocked: creation.blocked.value});
        }});
        const router = createRouter({history: createMemoryHistory(), routes: [{path: '/', component: Host}]});
        await router.push('/');
        await router.isReady();
        const wrapper = mount(Host, {global: {plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}],
            [I18NextVue, {i18next: context.i18next}]], provide: {[frontendContextKey as symbol]: context}}});
        try {
            await flushFrontendPromises();
            await wrapper.get('[data-permission-action]').setValue('resource.read');
            await wrapper.get('[data-creation-capability="resource.read"][data-creation-responsibility="use"]').setValue('deny');
            await creation.submit();
            expect(creation.command.uncertain.value).toBe(true);
            expect(creation.blocked.value).toBe(true);
            await creation.retrySubmissionAdmission();
            await creation.submit();
            expect(reads).toBe(2);
            expect(writes).toBe(1);
            expect(creation.command.uncertain.value).toBe(true);
            expect(creation.state.audiences[0]!.draft.values[readKey]).toBe('deny');

            // A current source read cannot turn an unknown write into a known
            // failed creation, and actor retirement cannot reopen these fields.
            creation.receive(definitions(), context.capture());
            context.epoch.value++;
            await flushFrontendPromises();
            expect(creation.current.value).toBe(false);
            expect(creation.blocked.value).toBe(true);
            expect(wrapper.find('fieldset').element).toHaveProperty('disabled', true);
            await creation.submit();
            expect(writes).toBe(1);
            expect(reads).toBe(2);
        } finally {
            wrapper.unmount();
            await context.queryClient.cancelQueries();
            context.queryClient.clear();
        }
    });

    it.each(['render', 'redirect'] as const)('withholds incompatible definitions and retires a pending %s admission without navigation or collection', async kind => {
        const context = createFrontendContext({session: createFrontendEventSession()}, true);
        context.hydrated.value = true;
        let creation!: ReturnType<typeof usePermissionCreation<EntityCreationResultContract>>;
        let finishRead!: TestValueConsumer<PageEntryOutcomeContract>;
        let collected = 0, navigated = 0;
        const Host = defineComponent({setup() {
            creation = usePermissionCreation<EntityCreationResultContract>({context: definitions(), dirty: () => true,
                eligible: () => true, eventId: () => null, readEntry: () => new Promise(resolve => { finishRead = resolve; }),
                navigateEntry: async () => { navigated++; return false; }, destination: result => `/created/${result.id}`, success: 'packing.created',
                unknownMessage: 'draft.leaveUnknown', collect: () => { collected++; return async () => ({id: 'unused'}); }});
            return () => h(PermissionCreationEditor, {state: creation.state, labels, connected: false, blocked: creation.blocked.value});
        }});
        const router = createRouter({history: createMemoryHistory(), routes: [{path: '/', component: Host}]});
        await router.push('/');
        await router.isReady();
        const wrapper = mount(Host, {global: {plugins: [router, [VueQueryPlugin, {queryClient: context.queryClient}],
            [I18NextVue, {i18next: context.i18next}]], provide: {[frontendContextKey as symbol]: context}}});
        let operation: Promise<EntityCreationResultContract | undefined> | undefined;
        try {
            await flushFrontendPromises();
            const row = creation.state.audiences[0]!;
            row.draft.values[readKey] = 'deny';
            for (const changedKind of ['mandatory', 'unresolved', 'audiences'] as const) {
                const changed = definitions();
                if (changedKind === 'mandatory') changed.mandatoryPairs.length = 0;
                else if (changedKind === 'unresolved') changed.unresolved.length = 0;
                else changed.policies.pop();
                creation.receive(changed, context.capture());
                expect(creation.blocked.value).toBe(true);
                expect(row.draft.values[readKey]).toBe('deny');
                expect(() => creation.state.submission(null)).toThrow('Creation definitions changed');
                creation.receive(definitions(), context.capture());
            }
            operation = creation.submit();
            await flushFrontendPromises();
            wrapper.unmount();
            finishRead(kind === 'render' ? {kind: 'render'} : {kind: 'redirect', url: '/users/login', notice: null});
            await operation;
            expect(collected).toBe(0);
            expect(navigated).toBe(0);
            expect(row.draft.values[readKey]).toBe('deny');
        } finally {
            wrapper.unmount();
            finishRead?.({kind: 'render'});
            await operation;
            await context.queryClient.cancelQueries();
            context.queryClient.clear();
        }
    });

    it('never turns unselected starter omissions into Inherit while settled defaults remain explicit creation input', () => {
        const state = new PermissionCreationDrafts(definitions());
        const row = state.audiences.find(row => row.audience === 'profile')!;
        expect(row.draft.values[exportKey]).toBeUndefined();
        expect(row.draft.etag).toBeUndefined();
        expect(state.submission(null).policies.find(policy => policy.target.kind === 'audience' && policy.target.audience === 'profile')!.cells)
            .toContainEqual({capability: 'resource.read', responsibility: 'share', value: 'inherit'});
        row.draft.values[exportKey] = 'inherit';
        expect(state.dirty).toBe(true);
        expect(state.submission(null).policies.find(policy => policy.target.kind === 'audience' && policy.target.audience === 'profile')!.cells)
            .toContainEqual({capability: 'resource.export', responsibility: 'use', value: 'inherit'});
        expect(state.submission(null)).not.toHaveProperty('optionalPairs');
    });
});
