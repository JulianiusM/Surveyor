<script setup lang="ts">
/**
 * Bind the current document fragment to the generic permission Link claim workflow.
 * The shell, SSR bootstrap, API URLs and rendered review never carry the credential.
 */
import type {PermissionLinkClaimSource} from '../../../types/browser/FrontendPermissionLinkTypes';
import {computed, ref, watch} from 'vue';
import {useRoute} from 'vue-router';
import {permissionLinkClaimPath} from '../../../common/lib/permissionIdentifiers';
import {useFrontend} from '../../app/context';
import PermissionLinkClaim from './PermissionLinkClaim.vue';
import {validateNormalizedPermissionLinkClaimPreview} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionLinkClaimPreview.mjs';
import {validateNormalizedPermissionLinkClaimResult} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionLinkClaimResult.mjs';

const context = useFrontend();
const route = useRoute();
const {messages} = context;
const receiverId = computed(() => context.session.value?.activeProfile?.id);
const credential = computed(() => route.hash.slice(1));
const visit = ref(0);

// Retire a changed offer or receiver without using its credential as a component key.
watch([receiverId, credential], () => { visit.value++; }, {flush: 'sync'});
const source = computed<PermissionLinkClaimSource | undefined>(() => {

    // The fragment stays in the hydrated browser and is usable only by the selected Profile.
    if (!context.hydrated.value || !receiverId.value) return;
    const token = credential.value;
    if (!/^[0-9a-f]{64}$/u.test(token)) return;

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

const labels = computed(() => ({effective: {
    allow: messages.value.t('permissions.changeReview.allowed'), unavailable: messages.value.t('permissions.changeReview.unavailable'),
}, responsibilities: {
    use: messages.value.t('permissions.changeReview.use'), share: messages.value.t('permissions.changeReview.share'),
    appoint: messages.value.t('permissions.changeReview.appoint'), pass: messages.value.t('permissions.changeReview.pass'),
}}));
</script>

<template>
    <main class="container py-4">
        <PermissionLinkClaim v-if="source" :key="context.epoch.value + ':' + visit" :source="source"
            :presentation="{openUrl: resource => `/${resource.resourceType}/${resource.resourceId}`}"
            :effective-labels="labels.effective" :responsibility-labels="labels.responsibilities" />
        <p v-else-if="context.hydrated.value">{{ messages.t(context.session.value?.activeProfile
            ? 'permissions.linkClaim.unavailable' : 'common.actorPrerequisite.profile') }}</p>
    </main>
</template>
