<script setup lang="ts">

/**
 * Renders a feature's admitted header image, balanced title, parent link and explicit settings/action controls.
 * The feature supplies resource/version identity, binary reader, matching JSON query key and capability
 * presentation; the authorized-image helper owns actor/cancellation admission, cooldown and Object URLs.
 * Actual successful query-read receipts can recover missing bytes after new props reach the component,
 * without a cached query or visible button establishing server authority. The query observer retires on
 * unmount and injected action slots retain their own read/command lifetimes.
 */


import type {EntityHeaderEmits} from '../../../types/browser/FrontendComponentTypes';
import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {EntityHeaderProps} from '../../../types/browser/FrontendEntityTypes';
import {computed, nextTick, onBeforeUnmount} from 'vue';
import {RouterLink} from 'vue-router';
import {hashKey} from '@tanstack/vue-query';
import {useFrontend} from '../../app/context';
import {observeQueryReads} from '../../app/queries/queryCache';
import {useAuthorizedImage} from '../../composables/entity/authorizedImage';
import ActionButton from '../feedback/ActionButton.vue';
import PageHeading from '../shell/PageHeading.vue';

// Features retain their admitted title, parent URL, image version and settings
// capability. This owner shares the displayed layout and binary-image lifecycle;
// neither a cached query nor a visible settings action grants server authority.
const props = defineProps<EntityHeaderProps>();
const emit = defineEmits<EntityHeaderEmits>();
const context = useFrontend();
const {messages} = context;
const image = useAuthorizedImage(
    computed(() => props.resourceId),
    computed(() => props.imageVersion),
    readHeader,
    computed(() => props.imageEnabled !== false),
);
const source = image.source;
const stopReads = observeQueryReads(context.queryClient, () => props.imageQueryKey, recoverHeaderAfterRead);
onBeforeUnmount(stopReads);

/**
 * Delegate the authorized-image helper's id, captured actor scope and AbortSignal to the feature reader.
 * Return its Blob Promise without adding another endpoint, parser or cache; the helper owns image response
 * fencing and URL disposal. The supplied readImage contract remains the feature's explicit declaration
 * and does not derive binary authority from the visible title, settings button or parent link.
 */
function readHeader(id: string, scope: FrontendRequestScope, signal: AbortSignal): Promise<Blob> {
    return props.readImage(id, scope, signal);
}

/**
 * Recover missing header bytes after a successful receipt for the supplied feature JSON query.
 * Capture current resource/key, wait one Vue tick for the parent's admitted image/version props, then
 * abandon recovery if that resource or key changed. Refresh only while imageEnabled remains true; actor,
 * version, cooldown, cancellation and healthy-URL retention stay with the existing image owner.
 */
async function recoverHeaderAfterRead(): Promise<void> {
    const resource = props.resourceId;
    const key = hashKey(props.imageQueryKey);

    // Query receipts arrive before a parent's next render passes new props. Let
    // that admitted image absence/version reach this owner before recovering it.
    await nextTick();
    if (resource !== props.resourceId || key !== hashKey(props.imageQueryKey)) return;

    // The image owner retains actor/resource/version admission, cooldown,
    // cancellation and URL disposal. This component stores no server snapshot.
    if (props.imageEnabled !== false) await image.refresh();
}
</script>

<template>
    <div class="card-header p-0">
        <img
            v-if="source"
            :src="source"
            :alt="title"
            class="card-img-top"
            style="object-fit: cover; height: 250px"
        />
        <PageHeading :title="title" :icon="icon">
            <template v-if="parentUrl" #parent>
                <RouterLink class="btn btn-outline-light entity-header-parent" :to="parentUrl">
                    <i class="bi bi-arrow-left-circle me-1" aria-hidden="true"></i>{{ messages.t('packing.goToEvent') }}
                </RouterLink>
            </template>

            <!-- Features own availability and pending state. Opening settings is
                 an explicit presentation event, never an inferred permission.
                 Injected actions retain the feature's existing read lifecycle. -->
            <template #actions>
                <ActionButton
                    v-if="settingsAvailable"
                    class="entity-header-settings"
                    variant="outline-light"
                    :disabled="settingsDisabled"
                    @click="emit('settings')"
                >
                    <i class="bi bi-gear me-1" aria-hidden="true"></i>{{ messages.t('packing.edit') }}
                </ActionButton>
                <slot name="actions" />
            </template>
        </PageHeading>
    </div>
</template>

<style scoped>

/* Parent navigation fills its mobile row. Settings and Refresh use the same
   shared phone action rows, with all admission retained by their feature. */
@media (max-width: 767.98px) {
    .entity-header-parent { width: 100%; }
    .entity-header-settings { flex: 1 1 auto; }
}
</style>
