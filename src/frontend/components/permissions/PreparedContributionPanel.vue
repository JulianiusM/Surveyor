<script setup lang="ts">
/**
 * Loads the approved contribution projection only while its prepared host is open. The shared
 * query owner fences results against the current Session, locale and selected target. Overview
 * owns its own Event filter and page position. Organizer inspection always stays on one row.
 */
import type {PreparedContributionPanelProps} from '../../../types/browser/FrontendPermissionTypes';
import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {NormalizedPermissionOwnContributionPageContract, NormalizedPermissionParticipantContributionsContract}
    from '../../../types/shared/ApiSchemas';
import {computed, onBeforeUnmount, ref, useId, watch} from 'vue';
import {canonicalUuid, isUuidIdentity} from '../../../common/lib/uuid';
import {useFrontend} from '../../app/context';
import {useEventSection} from '../../features/event/reading/useEventSection';
import ActionButton from '../feedback/ActionButton.vue';
import LoadingSkeleton from '../feedback/LoadingSkeleton.vue';
import StatusNotice from '../feedback/StatusNotice.vue';
import PermissionOwnContributions from './PermissionOwnContributions.vue';

const props = defineProps<PreparedContributionPanelProps>();
const context = useFrontend();
const {messages} = context;
const id = useId();
const filterDraft = ref('');
const filterInvalid = ref(false);
const eventFilter = ref<string>();
const cursors = ref<(string | undefined)[]>([undefined]);
const openUrl = computed(() => props.own?.openUrl ?? props.participant?.operations.openUrl);
const queryFamily = ['permission-contributions', id] as const;
const key = computed(() => [...queryFamily, context.session.value?.context, context.epoch.value, context.locale.value,
    props.participant ? ['participant', props.participant.eventId, props.participant.registrationId]
        : ['own', eventFilter.value, cursors.value.at(-1)]]);
const section = useEventSection<NormalizedPermissionOwnContributionPageContract | NormalizedPermissionParticipantContributionsContract>(
    key, read, computed(() => !!props.participant || !!context.session.value?.activeProfile), computed(() => false));
const next = computed(() => section.data.value?.scope === 'own-current-sources' ? section.data.value.nextCursor : null);
watch(context.epoch, retireFilter, {flush: 'sync'});
onBeforeUnmount(retirePages);

/** Discard this opened panel's private pages so reopening requires one fresh source request. */
function retirePages(): void { context.queryClient.removeQueries({queryKey: queryFamily}); }

/** Select only the mounted caller's prepared adapter for this exact captured browser query. */
function read(scope: FrontendRequestScope, signal: AbortSignal) {
    const target = props.participant;
    if (target) return target.operations.read(target.eventId, target.registrationId, scope, signal);
    return props.own!.read({eventId: eventFilter.value, cursor: cursors.value.at(-1)}, scope, signal);
}

/** Reset local filter/page values when Session control changes, including an A to B to A switch. */
function retireFilter(): void {
    filterDraft.value = '';
    filterInvalid.value = false;
    eventFilter.value = undefined;
    cursors.value = [undefined];
}

/** Accept a copied local Event link or exact identity, without performing another discovery request. */
function applyFilter(): void {
    const value = filterDraft.value.trim();
    let selected = value;
    if (value && !isUuidIdentity(value)) {
        try {
            const target = new URL(value, window.location.origin);
            selected = target.origin === window.location.origin ? /^\/event\/([^/]+)\/?$/iu.exec(target.pathname)?.[1] ?? '' : '';
        } catch {
            selected = '';
        }
    }
    filterInvalid.value = !!value && !isUuidIdentity(selected);
    if (filterInvalid.value) return;
    eventFilter.value = selected ? canonicalUuid(selected) : undefined;
    cursors.value = [undefined];
}

/** Navigate using the current success receipt's opaque continuation, with an in-memory Back path. */
function advance(): void {
    if (next.value) cursors.value = [...cursors.value, next.value];
}

/** Return to the previous source selection without interpreting or persisting its cursor. */
function previous(): void {
    if (cursors.value.length > 1) cursors.value = cursors.value.slice(0, -1);
}
</script>

<template>
    <div data-permission-contribution-panel>
        <form v-if="own" class="mb-3" @submit.prevent="applyFilter">
            <label class="form-label" :for="id">{{ messages.t('permissions.ownContributions.eventFilter') }}</label>
            <div class="input-group">
                <input :id="id" v-model="filterDraft" class="form-control" type="text" maxlength="2048"
                    :aria-invalid="filterInvalid" data-permission-contribution-event />
                <button class="btn btn-outline-light" type="submit">{{ messages.t('permissions.ownContributions.applyFilter') }}</button>
            </div>
            <p v-if="filterInvalid" class="text-warning mb-0" role="alert">{{ messages.t('permissions.ownContributions.invalidEvent') }}</p>
        </form>
        <p v-if="participant">{{ messages.t('permissions.ownContributions.limited') }}</p>
        <StatusNotice v-if="section.query.error.value" kind="warning"
            :read-error="section.query.error.value" :retry-at="section.retryAt.value"
            :action="{state: section.readAction, label: messages.t('common.retry')}" @action="section.refresh">
            {{ section.failure.value }}
        </StatusNotice>
        <LoadingSkeleton v-else-if="section.loading.value" />
        <template v-if="section.data.value && openUrl">
            <PermissionOwnContributions v-if="section.data.value.records.length || (!next && cursors.length === 1 && own)"
                :contributions="section.data.value" :open-url="openUrl" :proof-url="own?.proofUrl" />
            <p v-else-if="own">{{ messages.t('permissions.ownContributions.emptyPage') }}</p>
        </template>
        <div v-if="own && (cursors.length > 1 || next)" class="d-flex gap-2">
            <ActionButton :disabled="cursors.length <= 1 || section.query.isFetching.value" @click="previous">
                {{ messages.t('permissions.ownContributions.previousPage') }}
            </ActionButton>
            <ActionButton :disabled="!next || section.query.isFetching.value" data-permission-contribution-next @click="advance">
                {{ messages.t('permissions.ownContributions.nextPage') }}
            </ActionButton>
        </div>
    </div>
</template>
