<script setup lang="ts">
/** Present a single staged offer to its current receiving Profile and own only its explicit confirmation. */
import type {NormalizedPermissionLinkClaimPreviewContract, NormalizedPermissionLinkClaimResultContract} from '../../../types/shared/ApiSchemas';
import type {PermissionLinkClaimProps} from '../../../types/browser/FrontendPermissionLinkTypes';
import type {FrontendRequestScope, FrontendValueGetter} from '../../../types/browser/FrontendUiTypes';
import {computed, onBeforeUnmount, ref, shallowRef, watch} from 'vue';
import {useRoute} from 'vue-router';
import {frontendDocumentUrl} from '../../../common/lib/frontendIdentity';
import {sameUuid} from '../../../common/lib/uuid';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {useFrontend} from '../../app/context';
import {ApiFailure, ObsoleteRequestError} from '../../app/transport/errors';
import {useCommand, useCommandReview} from '../../composables/commands/command';
import CommandFeedback from '../feedback/CommandFeedback.vue';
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
async function review(): Promise<void> {
    if (!current.value || busy.value || command.uncertain.value || result.value) return;
    await command.recover(readPreview);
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
    <section v-if="current" data-permission-link-claim>
        <CommandFeedback :feedback="command.feedback" />
        <template v-if="command.uncertain.value">
            <button type="button" :disabled="busy" @click="unknown.inspect">{{ context.messages.value.t('permissions.linkClaim.inspect') }}</button>
            <button type="button" :disabled="busy || !unknown.inspected.value" @click="unknown.acknowledge">{{ context.messages.value.t('permissions.linkClaim.acknowledge') }}</button>
        </template>
        <p v-else-if="result" role="status">
            {{ context.messages.value.t(result.applied.length ? 'permissions.linkClaim.applied' : 'permissions.linkClaim.unchanged') }}
        </p>
        <button v-else-if="!preview" type="button" :disabled="busy" @click="review">{{ context.messages.value.t('permissions.linkClaim.review') }}</button>
        <p v-if="unavailable">{{ context.messages.value.t('permissions.linkClaim.unavailable') }}</p>
        <form v-if="preview" @submit.prevent="confirm">
            <h3>{{ context.messages.value.t('permissions.linkClaim.receiving', {name: preview.receivingProfile.name}) }}</h3>
            <ul>
                <li v-for="setting in preview.selectedSettings" :key="permissionPairKey(setting.capability, setting.responsibility)">
                    <PermissionCapabilityText :capability="setting.capability"
                        :responsibility-label="responsibilityLabels[setting.responsibility]" />
                    <div>{{ context.messages.value.t(settingText[setting.value]) }}</div>
                </li>
            </ul>
            <PermissionChangeReview :report="preview.consequences" :presentation="presentation" :effective-labels="effectiveLabels"
                :responsibility-labels="responsibilityLabels" />
            <button type="submit" :disabled="busy || command.uncertain.value">
                {{ context.messages.value.t('permissions.linkClaim.confirm', {name: preview.receivingProfile.name}) }}
            </button>
        </form>
    </section>
</template>
