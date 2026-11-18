/** Compose prepared normalized audience drafts with the sole existing creation admission/command/navigation owner. */
import type {PermissionCreationSource, PermissionCreationIdentityController} from '../../../types/browser/FrontendPermissionTypes';
import type {NormalizedPermissionCreationContextContract, EntityAdministratorProfileOptionsContract} from '../../../types/shared/ApiSchemas';
import type {FrontendRequestScope, FrontendValueGetter} from '../../../types/browser/FrontendUiTypes';
import {computed, onBeforeUnmount, reactive, ref, watch} from 'vue';
import {useFrontend} from '../../app/context';
import {useCreationCommand} from './creation';
import {PermissionCreationDrafts} from './permissionCreationDraft';

/** Keep actual root/collection/File getters and collector with one command; no submission, uncertainty or saved-state mirror is introduced. */
export function usePermissionCreation<Result>(source: PermissionCreationSource<Result>) {
    const context = useFrontend();
    const ownerScope = context.capture();
    const active = ref(true);
    onBeforeUnmount(() => { active.value = false; });
    const current = computed(() => active.value && context.isCurrent(ownerScope));
    const state = reactive(new PermissionCreationDrafts(source.context));
    const submission = useCreationCommand<Result>({...source,
        dirty: () => source.dirty() || state.dirty,
        eligible: () => current.value && state.available && state.valid && source.eligible(),
        navigateEntry: (entry, scope, origin) => current.value ? source.navigateEntry(entry, scope, origin) : Promise.resolve(false)});
    const blocked = computed(() => !current.value || !state.available || submission.blocked.value);
    const query = ref('');
    const options = ref<EntityAdministratorProfileOptionsContract>([]);
    const selected = ref('');
    let candidateGeneration = 0;
    watch(query, () => { candidateGeneration++; options.value = []; selected.value = ''; }, {flush: 'sync'});
    const identity: PermissionCreationIdentityController | undefined = source.searchProfiles
        ? {query, options, selected, search: searchProfiles, addPersonal, addMember} : undefined;

    /** Use the existing creation command's read lifetime for actual account choices; no new command or identity cache is created. */
    async function searchProfiles(isCurrentPresentation: FrontendValueGetter<boolean>): Promise<void> {
        if (blocked.value || !isCurrentPresentation() || !source.searchProfiles || !query.value.trim()) return;
        const input = query.value;
        const generation = candidateGeneration;
        const readScope = context.capture();
        const errorRenewal = submission.command.errorRenewal.value;
        try {
            const refreshed = await submission.command.recover(async (scope, isCurrentRead) => {

                // The actual source and this panel/query/locale must all survive before stable identities enter local selection.
                const rows = await source.searchProfiles!(input, scope);
                if (isCurrentRead() && isCurrentPresentation() && current.value && state.available && context.isCurrent(scope, true) && generation === candidateGeneration) {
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
        if (blocked.value) return;
        const profile = options.value.find(profile => profile.profileId === selected.value);
        if (!profile) return;
        const key = state.addPersonal({id: profile.profileId, name: profile.name});
        query.value = '';
        return key;
    }

    /** Add a delivered stable identity to this local new Group only, with no enrollment or existing Group lookup. */
    function addMember(groupKey: string): void {
        if (blocked.value) return;
        const profile = options.value.find(profile => profile.profileId === selected.value);
        if (!profile) return;
        state.setGroupMember(groupKey, {id: profile.profileId, name: profile.name}, true);
        query.value = '';
    }

    /** Apply only an actual current localized definition read, preserving this actor's initialized machine values. */
    function receive(definitions: NormalizedPermissionCreationContextContract, scope: FrontendRequestScope): void {
        if (current.value && context.isCurrent(scope, true)) state.receive(definitions);
    }

    /** Collect permission settings with the actual root/association selection only after common standalone admission succeeds. */
    function submit(): Promise<Result | undefined> {
        if (!current.value) return Promise.resolve(undefined);
        return submission.submit(() => source.collect(state.submission(source.eventId())));
    }
    return {state, current, ...submission, blocked, identity, submit, receive};
}
