/** Compose one fresh prepared Access projection and its existing editor operations for the common Settings drawer. */

import type {PreparedAccessResource, PermissionAccessEditorProps, PermissionFinanceReviewOperations} from '../../../types/browser/FrontendPermissionTypes';
import type {FrontendRequestScope, FrontendValueGetter} from '../../../types/browser/FrontendUiTypes';
import {computed, onBeforeUnmount, useId, type Ref} from 'vue';
import {useQuery} from '@tanstack/vue-query';
import {sameUuid} from '../../../common/lib/uuid';
import {refreshInterval, useFrontend} from '../../app/context';
import {refetchFreshQuery, useQueryAdmission} from '../../app/queries/queryCache';
import {ObsoleteRequestError} from '../../app/transport/errors';
import {isReadDenial} from '../../app/transport/transport';
import {usePreparedAccessApi} from './preparedAccessApi';
import type PermissionAccessEditor from './PermissionAccessEditor.vue';

/** Scope the private initial drawer read to this visit, same Session and exact selected resource. */
export function usePreparedAccessSettings(resource: FrontendValueGetter<PreparedAccessResource | undefined>,
    financeReview?: FrontendValueGetter<PermissionFinanceReviewOperations | undefined>) {
    const context = useFrontend();
    const {messages} = context;
    const api = usePreparedAccessApi(context);
    const visit = useId();
    const owner = computed(() => context.session.value && resource() ? context.capture() : undefined);
    let active = true;
    onBeforeUnmount(() => { active = false; });
    const jitter = context.browser ? Math.round(Math.random() * 3000) : 0;

    // Access projections supply machine draft baselines. Keep the draft mounted on locale changes.
    const key = computed(() => {
        const target = resource();
        return ['prepared-access', visit, owner.value?.context, owner.value?.epoch, target?.resourceType, target?.resourceId];
    });
    const admission = useQueryAdmission(context, key, computed(() =>
        !!owner.value && context.hydrated.value && context.visible.value && context.isCurrent(owner.value)));
    const query = useQuery({queryKey: key, ...admission, gcTime: 0,
        queryFn: ({signal}) => api.editor(requireResource(), context.capture(), signal),
        refetchInterval: observer => owner.value && context.mayRead(owner.value) && context.visible.value
            ? refreshInterval(observer.state.error, observer.state.fetchFailureCount, jitter) : false});

    /** Resolve a configured prepared target or retire the already abandoned observer read. */
    function requireResource(): PreparedAccessResource {
        const target = resource();
        if (!target || !active || !owner.value || !context.isCurrent(owner.value)) throw new ObsoleteRequestError();
        return target;
    }

    /** Refetch a real snapshot after confirmation or deliberate recovery under the original owning scope. */
    async function read(scope: FrontendRequestScope) {
        const requested = requireResource();
        return refetchFreshQuery<PermissionAccessEditorProps['snapshot']>(context.queryClient, key.value,
            () => query.refetch({throwOnError: true}), stillOwnsRead);

        /** Check the original actor, target and locale again after cancellation yields. */
        function stillOwnsRead(): boolean {
            const current = resource();
            return active && !!owner.value && context.isCurrent(owner.value)
                && current?.resourceType === requested.resourceType && sameUuid(current.resourceId, requested.resourceId)
                && context.mayRead(scope, true);
        }
    }

    /** Offer the existing fresh command read to the same mounted editor; it admits only a known rejection. */
    async function readAfterCommand(scope: FrontendRequestScope,
        currentEditor: Readonly<Ref<InstanceType<typeof PermissionAccessEditor> | null>>): Promise<void> {
        const editor = currentEditor.value;
        const snapshot = await read(scope);
        if (editor && editor === currentEditor.value) editor.receive(snapshot, scope, true);
    }

    /** Reuse the shared editor's existing draft, review, candidate and maintenance operations. */
    const editor = computed<Omit<PermissionAccessEditorProps, 'command' | 'blocked'> | undefined>(() => {
        const snapshot = query.data.value;
        const target = resource();

        // A rekeyed query can still hold its earlier result. A real denial also retires retained private data.
        if (!owner.value || !context.isCurrent(owner.value) || isReadDenial(query.error.value) || !snapshot || !target || snapshot.resource.resourceType !== target.resourceType
            || !sameUuid(snapshot.resource.resourceId, target.resourceId)) return undefined;
        const {t} = messages.value;
        const maintenance: NonNullable<PermissionAccessEditorProps['maintenance']> = {
            readPolicy: (policy, scope) => api.policy(target, policy, scope),
            readGroup: (group, scope) => api.group(target, group, scope),
            readRecipient: (profile, scope) => api.recipient(target, profile, scope),
            candidates: (purpose, search, scope) => api.candidates(target, purpose, search, scope),
            review: (draft, scope) => api.review(target, draft, scope),
            save: (draft, acknowledgement, scope) => api.save(target, draft, acknowledgement, scope),
        };
        return {
            snapshot, read, maintenance, linkResource: target,
            remedies: {
                finance: financeReview?.(),
                apply: (remedy, scope) => api.applyItemRemedy(remedy, scope),
                inspect: (remedy, scope) => api.remedyPresence(remedy, scope),
                registration: {
                    review: (remedy, scope) => api.reviewRegistrationRemedy(remedy, scope),
                    apply: (remedy, acknowledgement, scope) => api.applyRegistrationRemedy(remedy, acknowledgement, scope),
                    inspect: (remedy, scope) => api.remedyPresence(remedy, scope),
                },
            },
            review: (draft, scope) => maintenance.review({...draft, groups: []}, scope),
            save: (draft, acknowledgement, scope) => maintenance.save({...draft, groups: []}, acknowledgement, scope),
            labels: {
                policies: t('packing.access'), local: t('permissions.accessEditor.local'),
                yourEffective: t('permissions.accessEditor.yourEffective'), sourceLimited: t('permissions.accessEditor.sourceLimited'),
                review: t('draft.review'), save: t('common.save'), removed: t('permissions.accessEditor.removed'),
                discard: t('permissions.accessEditor.discard'), refresh: t('common.refresh'),
                values: {inherit: t('permissions.accessEditor.inherit'), allow: t('permissions.changeReview.allowed'),
                    deny: t('permissions.accessEditor.deny')},
                audiences: {everyone: t('permissions.accessEditor.everyone'), profile: t('permissions.accessEditor.profile'),
                    guest: t('permissions.accessEditor.guest'), fullAccount: t('permissions.accessEditor.fullAccount'),
                    participant: t('permissions.accessEditor.participant')},
                responsibilities: {use: t('permissions.changeReview.use'), share: t('permissions.changeReview.share'),
                    appoint: t('permissions.changeReview.appoint'), pass: t('permissions.changeReview.pass')},
                effective: {allow: t('permissions.changeReview.allowed'), unavailable: t('permissions.changeReview.unavailable')},
                memberCount: count => t('permissions.accessEditor.memberCount', {count}),
            },
            maintenanceLabels: {
                addPerson: t('permissions.accessEditor.addPerson'), removePerson: t('permissions.accessEditor.removePerson'),
                search: t('permissions.accessEditor.search'), selectPerson: t('permissions.accessEditor.selectPerson'),
                group: t('permissions.accessEditor.group'), createGroup: t('permissions.accessEditor.createGroup'),
                editGroup: t('permissions.accessEditor.editGroup'), deleteGroup: t('permissions.accessEditor.deleteGroup'),
                name: t('permissions.accessEditor.name'), members: t('permissions.accessEditor.members'),
                addMember: t('permissions.accessEditor.addMember'), removeMember: t('permissions.accessEditor.removeMember'),
                cancel: t('common.cancel'), selectedEffective: t('permissions.accessEditor.selectedEffective'),
                acknowledge: t('permissions.changeReview.acknowledge'),
            },
            consequences: {
                openUrl: resource => `/${resource.resourceType}/${resource.resourceId}`,
            },
        };
    });
    return {editor, query, read, readAfterCommand};
}
