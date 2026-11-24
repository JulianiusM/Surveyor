/** Compose prepared normalized audience drafts with the sole existing creation admission/command/navigation owner. */
import type {PermissionCreationSource, PermissionCreationIdentityController} from '../../../types/browser/FrontendPermissionTypes';
import type {NormalizedPermissionCreationContextContract, EntityAdministratorProfileOptionsContract} from '../../../types/shared/ApiSchemas';
import type {FrontendRequestScope, FrontendValueGetter} from '../../../types/browser/FrontendUiTypes';
import {computed, onBeforeUnmount, reactive, ref, shallowRef, watch} from 'vue';
import {useFrontend} from '../../app/context';
import {useCreationCommand} from './creation';
import {PermissionCreationDrafts} from './permissionCreationDraft';
import {validateEntityAdministratorProfileOptions} from '../../../../.generated/api/v1/browser/validateEntityAdministratorProfileOptions.mjs';

/** Keep actual root/collection/File getters and collector with one command; no submission, uncertainty or saved-state mirror is introduced. */
export function usePermissionCreation<Result>(source: PermissionCreationSource<Result>) {
    const context = useFrontend();
    const ownerEpoch = ref(context.epoch.value);
    const active = ref(true);
    onBeforeUnmount(() => { active.value = false; });
    const current = computed(() => active.value && ownerEpoch.value === context.epoch.value);
    const draft = shallowRef(source.context ? reactive(new PermissionCreationDrafts(source.context)) : undefined);
    const submission = useCreationCommand<Result>({...source,
        dirty: () => source.dirty() || !!draft.value?.dirty,
        eligible: () => current.value && !!draft.value?.available && draft.value.valid && source.eligible(),
        navigateEntry: (entry, scope, origin) => current.value ? source.navigateEntry(entry, scope, origin) : Promise.resolve(false)});
    const blocked = computed(() => !current.value || !draft.value?.available || submission.blocked.value);
    const query = ref('');
    const options = ref<EntityAdministratorProfileOptionsContract>([]);
    const selected = ref('');
    let candidateGeneration = 0;
    watch(query, () => { candidateGeneration++; options.value = []; selected.value = ''; }, {flush: 'sync'});
    const identity: PermissionCreationIdentityController = {query, options, selected, search: searchProfiles, addPersonal, addMember};

    /** Search the same admitted resource family before any resource or policy rows exist. */
    async function readProfiles(resourceType: NormalizedPermissionCreationContextContract['resourceType'],
        input: string, scope: FrontendRequestScope): Promise<EntityAdministratorProfileOptionsContract> {
        if (source.searchProfiles) return source.searchProfiles(input, scope);
        const response = await context.api.client.POST('/access/creation-profiles/{resourceType}', {
            params: {path: {resourceType}, header: context.api.headers(scope)}, body: {query: input}, cache: 'no-store',
        });
        return context.api.read('searchResourceCreationProfiles', response, validateEntityAdministratorProfileOptions,
            scope, undefined, true).data;
    }

    /** Use the existing creation command's read lifetime for actual account choices; no new command or identity cache is created. */
    async function searchProfiles(isCurrentPresentation: FrontendValueGetter<boolean>): Promise<void> {
        const resourceType = draft.value?.context.resourceType;
        if (blocked.value || !isCurrentPresentation() || !resourceType || !query.value.trim()) return;
        const input = query.value;
        const generation = candidateGeneration;
        const readScope = context.capture();
        const errorRenewal = submission.command.errorRenewal.value;
        try {
            const refreshed = await submission.command.recover(async (scope, isCurrentRead) => {

                // The actual source and this panel/query/locale must all survive before stable identities enter local selection.
                const rows = await readProfiles(resourceType, input, scope);
                if (isCurrentRead() && isCurrentPresentation() && current.value && draft.value?.available && context.isCurrent(scope, true) && generation === candidateGeneration) {
                    options.value = rows.map(row => ({...row}));
                }
            }, false);
            if (refreshed && current.value && isCurrentPresentation() && context.isCurrent(readScope, true)
                && generation === candidateGeneration && submission.command.errorRenewal.value === errorRenewal) {
                submission.command.clearRecoveredError('state.loadFailed');
            }
        } catch (failure) {
            if (current.value && isCurrentPresentation() && context.isCurrent(readScope, true) && generation === candidateGeneration) {
                submission.command.setReadError('state.loadFailed', failure);
            }
        }
    }

    /** Free text never supplies a Profile; only the exact currently delivered stable candidate can create a local header. */
    function addPersonal(): string | undefined {
        if (blocked.value || !draft.value) return;
        const profile = options.value.find(profile => profile.profileId === selected.value);
        if (!profile) return;
        const key = draft.value.addPersonal({id: profile.profileId, name: profile.name});
        query.value = '';
        return key;
    }

    /** Add a delivered stable identity to this local new Group only, with no enrollment or existing Group lookup. */
    function addMember(groupKey: string): void {
        if (blocked.value || !draft.value) return;
        const profile = options.value.find(profile => profile.profileId === selected.value);
        if (!profile) return;
        draft.value.setGroupMember(groupKey, {id: profile.profileId, name: profile.name}, true);
        query.value = '';
    }

    /** Accept a current admitted context, including a matching bootstrap before browser admission. */
    function receive(definitions: NormalizedPermissionCreationContextContract, scope?: FrontendRequestScope): void {
        if (!current.value || scope && !context.isCurrent(scope, true)) return;
        if (draft.value) draft.value.receive(definitions);
        else draft.value = reactive(new PermissionCreationDrafts(definitions));
    }

    /** Reset only after a committed creation visit or actor change releases that draft. */
    function reset(): void {
        submission.reset();
        ownerEpoch.value = context.epoch.value;
        draft.value = undefined;
        candidateGeneration++;
        query.value = '';
        options.value = [];
        selected.value = '';
    }

    /** Collect permission settings with the actual root/association selection only after common standalone admission succeeds. */
    function submit(): Promise<Result | undefined> {
        const selected = draft.value;
        if (!current.value || !selected) return Promise.resolve(undefined);
        return submission.submit(() => draft.value === selected ? source.collect(selected.submission(source.eventId())) : undefined);
    }
    return {...submission, get state() { return draft.value!; }, draft, current, blocked, identity, submit, receive, reset};
}
