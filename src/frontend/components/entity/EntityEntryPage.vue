<script setup lang="ts">

/**
 * Owns the common resource-route admission boundary before mounting a feature's detail or guest subtree.
 * The feature supplies its actual entry read, query key, optional bootstrap outcome and denial-retirement
 * selection; the shared entry owner retains observer/recovery lifetime and admitted envelope. Denial
 * retires the feature-selected dependent cache families before exposing a full-page outcome, while transient
 * read failure can preserve an already admitted subtree and its drafts. The route's skeleton covers cold
 * admission and the guest slot value comes only from the admitted envelope rather than a warm private cache.
 */


import type {FrontendResponseStatus} from '../../../types/shared/FrontendTypes';

import type {EntityEntryPageProps} from '../../../types/browser/FrontendEntityTypes';
import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import {computed} from 'vue';
import {useRoute} from 'vue-router';
import {useFrontend} from '../../app/context';
import {evictQueryFamilies} from '../../app/queries/queryCache';
import {usePageEntry} from '../../composables/navigation/pageEntry';
import {usePageTitle} from '../../composables/navigation/pageTitle';
import {useReadRetryAt} from '../../composables/commands/feedback';
import {isPlainMessageKey} from '../../../common/localization/translator';
import PageMessage from '../feedback/PageMessage.vue';
import LoadingSkeleton from '../feedback/LoadingSkeleton.vue';
import StatusNotice from '../feedback/StatusNotice.vue';

// A feature supplies its actual admission and dependent invalidation.
// Matching resources share one recovery/feedback lifetime and admitted subtree.
const props = defineProps<EntityEntryPageProps>();
const context = useFrontend();
const route = useRoute();
const admission = usePageEntry({key: computed(() => props.queryKey), initial: props.initial,
    read: props.read, onDenied: retireDeniedProjections});
const admissionError = computed(admissionErrorText);
const commitment = computed(() => admission.outcome.value?.kind === 'denied' && admission.outcome.value.status === 403
    ? admission.outcome.value.commitment : undefined);
const recoverableRead = computed(() => !!admission.error.value && admission.outcome.value?.kind !== 'denied');
const retryAt = useReadRetryAt(() => admission.error.value, admission.retryAvailable);
usePageTitle(() => admissionError.value ? context.messages.value.t('common.errorTitle') : undefined);

/**
 * Retire the dependent query families selected by the feature for a validated entry denial and captured scope.
 * Capture this producing admission family, evict the selected ordinary families and optionally only inactive
 * copy families so a live creation draft can retain values. Await all retirements before denial publication;
 * the cache owner handles cancellation/removal while the feature retains actual intent/permission selection.
 */
async function retireDeniedProjections(entry: FrontendResponseStatus, scope: FrontendRequestScope): Promise<void> {
    const producingFamily = [...props.queryKey];
    const selection = props.deniedQueries(entry, scope);
    const retirements = [evictQueryFamilies(context.queryClient, selection.families)];

    // The caller owns which intents become invalid. The query-cache owner keeps
    // cancellation/removal consistent without inferring feature permissions here.
    if (selection.inactiveFamilies?.length) {
        retirements.push(evictQueryFamilies(context.queryClient, selection.inactiveFamilies, 'inactive', producingFamily));
    }
    await Promise.all(retirements);
}

/**
 * Choose the current entry outcome's safe full-page error text without replacing an admitted subtree on transient failure.
 * A denied outcome uses its plain catalog key or generic error fallback; a failed read without a render
 * outcome uses load-failed wording. Return undefined for admitted rendering, including a stale warning
 * handled alongside it, and never turn an unreadable response or cached data into new admission.
 */
function admissionErrorText(): string | undefined {
    const entry = admission.outcome.value;

    // Known catalog keys translate safely; future parameterized keys remain generic.
    if (entry?.kind === 'denied') return context.messages.value.t(isPlainMessageKey(entry.messageKey) ? entry.messageKey : 'common.error');
    return admission.error.value && entry?.kind !== 'render' ? context.messages.value.t('state.loadFailed') : undefined;
}
</script>

<template>
    <PageMessage v-if="admissionError" kind="error" :message="admissionError"
        :renewal="admission.outcome.value?.kind === 'denied' ? admission.outcome.value.messageKey : admission.error.value"
        :transient="admission.outcome.value?.kind === 'denied'" :retry-at="recoverableRead ? retryAt : undefined"
        :read-error="recoverableRead ? admission.error.value : undefined"
        :action="recoverableRead ? {state: admission.retryAction, label: context.messages.value.t('common.retry')} : undefined"
        @action="admission.retry">
        <div v-if="commitment">
            <p>{{ context.messages.value.t('permissions.ownContributions.deniedCommitment') }}</p>
            <p v-if="commitment.ownerName" class="mb-0">
                {{ context.messages.value.t('permissions.ownContributions.contactOwner', {owner: commitment.ownerName}) }}
            </p>
            <p v-else class="mb-0">{{ context.messages.value.t('permissions.ownContributions.contactOrganizer') }}</p>
        </div>
    </PageMessage>
    <template v-else-if="admission.outcome.value?.kind === 'render'">
        <StatusNotice v-if="recoverableRead" kind="warning" :last-updated-at="admission.admittedAt.value"
            :retry-at="retryAt" :read-error="admission.error.value"
            :action="{state: admission.retryAction, label: context.messages.value.t('common.retry')}" @action="admission.retry">
            {{ context.messages.value.t(admission.admittedAt.value ? 'state.stale' : 'state.loadFailed') }}
        </StatusNotice>

        <!-- Feature guest/detail branches consume this admitted envelope directly;
             a private detail never appears merely because its cache remains warm. -->
        <slot :guest="admission.data.value?.guest ?? undefined" />
    </template>
    <LoadingSkeleton v-else v-bind="route.meta.loadingSkeleton" page />
</template>
