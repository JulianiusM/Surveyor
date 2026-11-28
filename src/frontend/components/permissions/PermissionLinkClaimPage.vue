<script setup lang="ts">
/**
 * Bind the current document fragment to the generic permission Link claim workflow.
 * The shell, SSR bootstrap, API URLs and rendered review never carry the credential.
 */
import type {PermissionLinkClaimSource} from '../../../types/browser/FrontendPermissionLinkTypes';
import {computed, ref, watch} from 'vue';
import {useRoute} from 'vue-router';
import {permissionLinkClaimPath} from '../../../common/lib/permissionIdentifiers';
import type {GuestRegistrationInputContract, PermissionLinkGuestRegistrationInputContract} from '../../../types/shared/ApiSchemas';
import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import {useFrontend} from '../../app/context';
import {ObsoleteRequestError} from '../../app/transport/errors';
import LoadingSkeleton from '../feedback/LoadingSkeleton.vue';
import StatusNotice from '../feedback/StatusNotice.vue';
import PageHeading from '../shell/PageHeading.vue';
import GuestEntryPage from '../../features/identity/GuestEntryPage.vue';
import PermissionLinkClaim from './PermissionLinkClaim.vue';
import {validateNormalizedPermissionLinkClaimPreview} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionLinkClaimPreview.mjs';
import {validateNormalizedPermissionLinkClaimResult} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionLinkClaimResult.mjs';

const context = useFrontend();
const route = useRoute();
const {messages} = context;
const receiverId = computed(() => context.session.value?.activeProfile?.id);
const credential = computed(() => route.hash.slice(1));
const validCredential = computed(() => /^[0-9a-f]{64}$/u.test(credential.value));
const visit = ref(0);

// Retire a changed offer or receiver without using its credential as a component key.
watch([receiverId, credential], () => { visit.value++; }, {flush: 'sync'});
const guestRegistration = computed(() => {
    if (!context.hydrated.value || context.session.value?.kind !== 'anonymous' || !validCredential.value) return;
    const token = credential.value;
    const generation = visit.value;

    /** Retain this form's original link even if its advisory identity lookup has to wait. */
    return function registerGuest(identity: GuestRegistrationInputContract, scope: FrontendRequestScope) {
        return registerClaimGuest(token, generation, identity, scope);
    };
});
const source = computed<PermissionLinkClaimSource | undefined>(() => {

    // The fragment stays in the hydrated browser and is usable only by the selected Profile.
    if (!context.hydrated.value || !receiverId.value || !validCredential.value) return;
    const token = credential.value;

    return {
        async preview(scope) {
            const response = await context.api.client.POST(permissionLinkClaimPath, {
                params: {header: context.api.headers(scope)}, body: {token}, cache: 'no-store',
            });
            return context.api.read('previewPermissionLink', response, validateNormalizedPermissionLinkClaimPreview, scope, undefined, true).data;
        },
        async confirm(input, scope) {
            const response = await context.api.client.PATCH(permissionLinkClaimPath, {
                params: {header: context.api.headers(scope)}, body: {...input, token}, cache: 'no-store',
            });
            return context.api.read('claimPermissionLink', response, validateNormalizedPermissionLinkClaimResult, scope).data;
        },
    };
});

/** Submit the current offer in a private Guest request, letting the existing identity form adopt the committed Session. */
async function registerClaimGuest(token: string, generation: number, identity: GuestRegistrationInputContract, scope: FrontendRequestScope) {
    if (generation !== visit.value || context.session.value?.kind !== 'anonymous' || !context.isCurrent(scope)) throw new ObsoleteRequestError();

    // Neither the identity destination nor the returned Guest sign-in link carries this visit's bearer.
    const body: PermissionLinkGuestRegistrationInputContract = {identity, token};
    const response = await context.api.client.POST('/permission-links/guest', {
        params: {header: context.api.headers(scope)}, body, cache: 'no-store',
    });
    return context.api.identity('createPermissionLinkClaimGuest', response, scope);
}

const labels = computed(() => ({effective: {
    allow: messages.value.t('permissions.changeReview.allowed'), unavailable: messages.value.t('permissions.changeReview.unavailable'),
}, responsibilities: {
    use: messages.value.t('permissions.changeReview.use'), share: messages.value.t('permissions.changeReview.share'),
    appoint: messages.value.t('permissions.changeReview.appoint'), pass: messages.value.t('permissions.changeReview.pass'),
}}));
</script>

<template>
    <div class="container py-4">
        <GuestEntryPage v-if="guestRegistration" :key="visit" presentation="permission-link" destination="/users/dashboard"
            title-key="permissions.linkClaim.review" :register-guest="guestRegistration" />
        <section v-else class="card bg-dark text-white">
            <PageHeading class="card-header" :title="messages.t('permissions.linkClaim.title')" icon="bi-link-45deg" />
            <div class="card-body">
                <PermissionLinkClaim v-if="source" :key="context.epoch.value + ':' + visit" :source="source"
                    :presentation="{openUrl: resource => `/${resource.resourceType}/${resource.resourceId}`}"
                    :effective-labels="labels.effective" :responsibility-labels="labels.responsibilities" />
                <StatusNotice v-else-if="context.hydrated.value" kind="warning" no-margin>
                    {{ messages.t(validCredential ? 'common.actorPrerequisite.profile' : 'permissions.linkClaim.unavailable') }}
                </StatusNotice>
                <LoadingSkeleton v-else variant="form" :rows="1" />
            </div>
        </section>
    </div>
</template>
