<script setup lang="ts">
/** Present the current Profile's staged offer, then let the existing scoped command confirm it explicitly. */
import type {NormalizedPermissionLinkClaimPreviewContract, NormalizedPermissionLinkClaimResultContract} from '../../../types/shared/ApiSchemas';
import type {PermissionLinkClaimProps} from '../../../types/browser/FrontendPermissionLinkTypes';
import type {FrontendRequestScope, FrontendValueGetter} from '../../../types/browser/FrontendUiTypes';
import {computed, nextTick, onBeforeUnmount, ref, shallowRef, watch} from 'vue';
import {useRoute} from 'vue-router';
import {frontendDocumentUrl} from '../../../common/lib/frontendIdentity';
import {sameUuid} from '../../../common/lib/uuid';
import {useFrontend} from '../../app/context';
import {ApiFailure, ObsoleteRequestError} from '../../app/transport/errors';
import {useCommand, useCommandReview} from '../../composables/commands/command';
import ActionButton from '../feedback/ActionButton.vue';
import CommandFeedback from '../feedback/CommandFeedback.vue';
import StatusNotice from '../feedback/StatusNotice.vue';
import PermissionActionSummary from './PermissionActionSummary.vue';
import PermissionCapabilityText from './PermissionCapabilityText.vue';
import PermissionChangeReview from './PermissionChangeReview.vue';

const props = defineProps<PermissionLinkClaimProps>();
const context = useFrontend();
const route = useRoute();
const ownerScope = context.capture();
const receiverId = context.session.value?.activeProfile?.id;
const source = props.source;
const documentUrl = frontendDocumentUrl(route.fullPath);
const active = ref(true);
const current = computed(() => active.value && props.source === source && receiverId !== undefined
    && sameUuid(receiverId, context.session.value?.activeProfile?.id)
    && frontendDocumentUrl(route.fullPath) === documentUrl && context.isCurrent(ownerScope));
const preview = shallowRef<NormalizedPermissionLinkClaimPreviewContract | null>(null);
const result = shallowRef<NormalizedPermissionLinkClaimResultContract | null>(null);
const unavailable = ref(false);
const previewHeading = ref<HTMLElement | null>(null);
let reviewGeneration = 0;

const command = useCommand(readCurrent, true, {dirty: () => false, recoveryEligible: () => current.value,
    unknownMessage: 'draft.leaveUnknown'});
const busy = computed(() => command.pending.value || command.recovering.value);
const unknown = useCommandReview(command, readCurrent, {eligible: () => current.value, blocked: () => !current.value,
    release: clearPreview});
const settingText = {
    inherit: 'permissions.linkClaim.willAllow',
    allow: 'permissions.linkClaim.alreadyAllowed',
    deny: 'permissions.linkClaim.protectedDeny',
} as const;
const {messages} = context;

watch(current, eligible => { if (!eligible) retire(); }, {flush: 'sync'});
watch(() => context.locale.value, clearPreview, {flush: 'sync'});
onBeforeUnmount(retire);

/** Discard confirmation and invalidate any localized read already underway. */
function clearPreview(): void {
    reviewGeneration++;
    preview.value = null;
    unavailable.value = false;
}

/** Retire this offer's presentation permanently after a Profile, offer or document change. */
function retire(): void {
    active.value = false;
    clearPreview();
    result.value = null;
}

/** Read actual current offer facts; recognized unavailability informs human review without guessing the outcome. */
async function readPreview(scope: FrontendRequestScope, isCurrentRead: FrontendValueGetter<boolean>): Promise<void> {
    if (!current.value) throw new ObsoleteRequestError();
    clearPreview();
    const generation = reviewGeneration;

    /** Require the same source, document, actor, locale and request before exposing receiver or offer facts. */
    function ownsRead(): boolean {
        return current.value && isCurrentRead() && context.isCurrent(scope, true) && generation === reviewGeneration;
    }

    try {
        const candidate = await source.preview(scope);
        if (!ownsRead() || !sameUuid(receiverId, candidate.receivingProfile.id)) throw new ObsoleteRequestError();
        preview.value = candidate;
    } catch (error) {
        if (!ownsRead()) throw new ObsoleteRequestError();
        if (!(error instanceof ApiFailure) || !error.confirmedRejection || error.status !== 404) throw error;

        // An expired or exhausted link can reflect many causes. Treat only unavailability as established.
        unavailable.value = true;
    }
}

/** The common command owner calls this after a known conflict or during deliberate unknown-outcome inspection. */
function readCurrent(): Promise<void> {
    return readPreview(context.capture(), () => current.value);
}

/** Start one explicit review read or recover its current authenticated scope through the shared command owner. */
async function review(event: MouseEvent): Promise<void> {
    if (!current.value || busy.value || command.uncertain.value || result.value) return;
    const trigger = event.currentTarget;
    const hadFocus = trigger === document.activeElement;
    await command.recover(readPreview);

    // Replace the originating focus only if it still belongs to Review or the removed button left it on the body.
    await nextTick();
    if (hadFocus && current.value && preview.value && (document.activeElement === trigger || document.activeElement === document.body)) {
        previewHeading.value?.focus();
    }
}

/** Submit the currently displayed receiver's review token once and publish only an owned confirmed result. */
async function confirm(): Promise<void> {
    if (!current.value || busy.value || command.uncertain.value || !preview.value || result.value) return;
    const {reviewToken} = preview.value;
    clearPreview();
    unknown.inspected.value = false;

    // The scoped command handles known, unknown and obsolete outcomes. A fresh review never replays this write.
    const confirmed = await command.run(scope => source.confirm({reviewToken}, scope), false, true, {success: null});
    if (current.value && confirmed) result.value = confirmed;
}
</script>

<template>
    <section v-if="current" class="vstack gap-3" data-permission-link-claim>
        <CommandFeedback :feedback="command.feedback" />
        <div v-if="command.uncertain.value" class="frontend-action-row">
            <ActionButton variant="outline-light" :pending="busy" @click="unknown.inspect">{{ messages.t('permissions.linkClaim.inspect') }}</ActionButton>
            <ActionButton variant="outline-light" :disabled="busy || !unknown.inspected.value" @click="unknown.acknowledge">
                {{ messages.t('permissions.linkClaim.acknowledge') }}
            </ActionButton>
        </div>
        <StatusNotice v-else-if="result" :kind="result.applied.length ? 'success' : 'info'" no-margin>
            {{ messages.t(result.applied.length ? 'permissions.linkClaim.applied' : 'permissions.linkClaim.unchanged') }}
        </StatusNotice>
        <div v-else-if="!preview" class="vstack gap-3">
            <StatusNotice v-if="unavailable" kind="warning" no-margin>{{ messages.t('permissions.linkClaim.unavailable') }}</StatusNotice>
            <p v-else-if="!command.pending.value" class="text-body-secondary mb-0">{{ messages.t('permissions.linkClaim.intro') }}</p>
            <div class="frontend-action-row">
                <ActionButton :pending="busy" @click="review">
                    {{ messages.t(command.pending.value ? 'permissions.linkClaim.applying' : 'permissions.linkClaim.review') }}
                </ActionButton>
            </div>
        </div>
        <form v-if="preview" class="vstack gap-3" @submit.prevent="confirm">
            <div class="card bg-dark border-secondary">
                <h2 ref="previewHeading" class="card-header h5 text-break mb-0" tabindex="-1">
                    {{ messages.t('permissions.linkClaim.receiving', {name: preview.receivingProfile.name}) }}
                </h2>
                <div class="card-body">
                    <PermissionActionSummary :pairs="preview.selectedSettings">
                        <template #title="{capability, title}"><PermissionCapabilityText :capability="capability" :title="title" /></template>
                        <template #default="{pair}">{{ messages.t(settingText[pair.value]) }}</template>
                    </PermissionActionSummary>
                </div>
            </div>
            <PermissionChangeReview :report="preview.consequences" :presentation="presentation" :effective-labels="effectiveLabels"
                :responsibility-labels="responsibilityLabels" />
            <div class="frontend-action-row">
                <ActionButton type="submit" :disabled="busy || command.uncertain.value">
                    {{ messages.t('permissions.linkClaim.confirm', {name: preview.receivingProfile.name}) }}
                </ActionButton>
            </div>
        </form>
    </section>
</template>
