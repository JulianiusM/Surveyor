<script setup lang="ts">

/**
 * Presents admitted full-page info/success/warning/error outcomes with a stable heading and Home destination.
 * Caller props supply message text, receipt renewal, durability and optional read recovery action; the shared
 * StatusNotice owns the alert rendering while this page keeps only its local body visibility. Document URL
 * and explicit receipt identity renew that visibility, so translating existing text cannot resurrect an expired
 * outcome. Dismissal does not clear the feature's command/identity evidence, and slots retain authored extra content.
 */



import type {PageMessageProps, PageMessageEmits} from '../../../types/browser/FrontendFeedbackTypes';
import {computed, ref, watch} from 'vue';
import {RouterLink, useRoute} from 'vue-router';
import {useFrontend} from '../../app/context';
import {frontendDocumentUrl} from '../../../common/lib/frontendIdentity';
import StatusNotice from './StatusNotice.vue';

const props = withDefaults(defineProps<PageMessageProps>(), {transient: true, displayMessage: true, homeUrl: '/'});
const emit = defineEmits<PageMessageEmits>();
const {messages} = useFrontend();
const route = useRoute();
const documentUrl = computed(() => frontendDocumentUrl(route.fullPath));

// Document visits and explicit outcome receipts own renewal. Translated message
// text never resurrects an expired body or extends an already visible outcome.
const messageReceipt = computed(() => ({document: documentUrl.value, kind: props.kind,
    transient: props.transient, renewal: props.renewal}));
const messageVisible = ref(true);
const title = computed(() => messages.value.t(props.kind === 'info' ? 'common.infoTitle'
    : props.kind === 'success' ? 'common.successTitle'
        : props.kind === 'warning' ? 'common.warningTitle' : 'common.errorTitle'));

// Full message pages expire their alert body, while the heading and Home remain.
// Expiry is presentation only: never clear a command receipt or restart token admission.
// Callers explicitly preserve unresolved read warnings; no translated key determines policy.
watch(messageReceipt, revealMessage);

/**
 * Reveal this page's message body after its document/explicit outcome receipt watcher reports a new lifetime.
 * The watcher supplies no payload the method needs; set only local visibility to true and let the current
 * props/StatusNotice render the admitted message. This does not renew command authority, restart identity
 * completion or extend visibility merely because a translated label changed.
 */
function revealMessage(): void { messageVisible.value = true; }

/**
 * Hide only this mounted page's current message body after the notice dismisses or expires.
 * Set local visibility false without removing the heading, Home link or authored extra slot, and without
 * clearing a command/identity receipt owned elsewhere. A later document or explicit outcome receipt can
 * reveal a new body through the separate renewal watcher.
 */
function dismissMessage(): void { messageVisible.value = false; }
</script>

<template>

    <!-- Admitted full-page outcomes share the heading, message and Home layout.
         Their content notice uses the common renderer and receipt lifetime. -->
    <section class="frontend-page-message card bg-dark text-white mb-3">
        <h1 class="card-header text-center bg-dark text-light">
            <i class="bi me-2" :class="kind === 'error' ? 'bi-exclamation-triangle-fill'
                : kind === 'success' ? 'bi-check-circle-fill'
                    : kind === 'warning' ? 'bi-exclamation-circle-fill' : 'bi-info-circle-fill'" aria-hidden="true"></i>{{ title }}
        </h1>
        <div class="card-body">
            <StatusNotice v-if="displayMessage && messageVisible" :kind="kind === 'error' ? 'danger' : kind"
                :retry-at="retryAt" :read-error="readError" :action="action" @action="emit('action', $event)"
                :transient="transient" :renewal="messageReceipt" @dismiss="dismissMessage">{{ message }}</StatusNotice>
            <slot />
            <div class="frontend-action-row justify-content-center gap-3 mt-4">
                <RouterLink class="btn btn-primary" :to="homeUrl">
                    <i class="bi bi-house-door-fill me-1" aria-hidden="true"></i>{{ messages.t('app.home') }}
                </RouterLink>
            </div>
        </div>
    </section>
</template>
