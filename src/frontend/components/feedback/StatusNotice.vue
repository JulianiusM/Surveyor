<script setup lang="ts">

/**
 * Owns shared content and page/dialog notification presentation for command outcomes and read warnings.
 * Props supply kind, durability/renewal, timestamps, diagnostic error and optional action; injected dialog/page
 * hosts select placement while caller DOM attributes remain on the actual notice node. The shared feedback
 * helpers coordinate exact-error duplicate suppression and transient expiry, with contextual localization or
 * English fallback for standalone flashes. Dismiss/action events return to the receipt/read owner; rendering
 * never acknowledges uncertainty, clears a query error or starts an independent cooldown/recovery command.
 */


import type {StatusNoticeProps, StatusNoticeEmits, StatusNoticeReadTimeDatetimeLabel, FrontendNoticeTimeKey} from '../../../types/browser/FrontendFeedbackTypes';
import {computed, inject, ref} from 'vue';
import {createTranslator, formatReadTime} from '../../../common/localization/translator';
import {frontendContextKey, useClientInitialization, useFrontend} from '../../app/context';
import {
    isElementVisible, noticeTargetKey, readFailureMessage, useNoticePresentation, useTransientNotice,
} from '../../composables/commands/feedback';
import ActionButton from './ActionButton.vue';

// Teleport has no DOM element for automatic fallthrough. Preserve the original
// alert's caller classes, IDs, ARIA attributes and listeners on its actual node.
defineOptions({inheritAttrs: false});

const props = withDefaults(defineProps<StatusNoticeProps>(), {kind: 'info', noMargin: false, marginBottom: 3, transient: false, placement: 'content', disabled: false});
const emit = defineEmits<StatusNoticeEmits>();
const element = ref<HTMLElement | null>(null);

// The nearest shared dialog overrides the page host. No feature captures DOM
// invokers or moves focus/scroll when an asynchronous result arrives.
const notificationTarget = inject(noticeTargetKey, null);

// Standalone flashes do not require an application context. Mounted frontend notices
// localize Close, read diagnostics and timestamps; standalone callers retain the
// catalog's English fallback without a second literal owner.
const context = inject(frontendContextKey, null);
const initialized = useClientInitialization();

// Contextual notices use the same selected Vue binding as every feature. Its
// resource-event dependency updates cached labels/diagnostics during catalog HMR;
// the raw fixed translator would react only to a language change. Standalone
// flashes retain their no-context fallback without a second adapter.
const messages = context ? useFrontend().messages : computed(() => createTranslator('en'));
const dismissLabel = computed(() => messages.value.t('common.dismissNotification'));
const lastRefresh = computed(() => readTime(props.lastUpdatedAt ?? readPresentation.value?.lastUpdatedAt(), 'state.lastSuccessfulRefresh'));
const retryDeadline = computed(() => readTime(props.retryAt ?? readPresentation.value?.retryAt(), 'state.retryAvailableAt'));
const readIssue = computed(() => readFailureMessage(messages.value, props.readError));

/**
 * Format a supplied numeric timestamp as machine datetime plus the selected localized read-time label.
 * Return undefined for absent/falsy, nonfinite or invalid Date values, so missing evidence cannot imply
 * freshness or retry availability; otherwise format in the current message locale using key. The method
 * creates presentation only and neither adjusts the read owner's deadline nor starts a timer.
 */
function readTime(timestamp: number | undefined, key: FrontendNoticeTimeKey):
    StatusNoticeReadTimeDatetimeLabel | undefined {
    if (!timestamp || !Number.isFinite(timestamp)) return;
    const instant = new Date(timestamp);
    if (!Number.isFinite(instant.getTime())) return;
    return {datetime: instant.toISOString(),
        label: messages.value.t(key, {time: formatReadTime(timestamp, messages.value.locale)})};
}

// All command consumers share this classification. Confirmed save feedback is
// transient success; unknown outcomes and failed follow-up reads remain durable.
const transientNotice = computed(() => props.transient || props.notice === 'state.saved');
const noticeKind = computed(() => props.notice === 'state.saved' ? 'success' : props.kind);

// Explicit notification placement selects the shared page/dialog host for every
// command outcome. Durability still owns expiry and dismissal independently.
const notification = computed(() => props.placement !== 'content');
const dismissibleNotification = computed(() => notification.value && transientNotice.value);

// A common command receipt can explain this same GET more accurately than its
// ordinary stale warning. Match only live presentation and exact Error identity;
// query state and every independent read/unknown outcome remain untouched.
const {duplicate, readPresentation} = useNoticePresentation(context, {
    readError: () => props.readError,
    common: () => notification.value,
    presented: () => element.value !== null && isElementVisible(element.value),
    lastUpdatedAt: () => props.lastUpdatedAt,
    retryAt: () => props.retryAt,
});

// The caller owns the message and clears it on dismissal. Never remove Vue's node
// directly, and never expire a durable uncertainty/read/update warning by default.
useTransientNotice(element, () => transientNotice.value, () => props.renewal ?? props.notice, expire);

/**
 * Emit dismiss when the shared transient-notice lifetime expires for this mounted presentation.
 * No arguments or local receipt changes are needed; the caller owns removal/clearing through the event.
 * Timed expiry is independent of the manual disabled guard and does not acknowledge a durable uncertain
 * command or retire its underlying recovery evidence.
 */
function expire(): void { emit('dismiss'); }

/**
 * Emit a user-requested dismissal only after client initialization and while the caller has not disabled it.
 * The current props/initialization guard prevent a pending owner from losing its manual notification
 * control; this method never removes Vue's DOM node directly. Timed expiry follows its separate helper
 * path and feature-owned receipts, query errors and uncertain outcomes are not mutated here.
 */
function dismiss(): void {

    // A pending owner can lock dismissal. Timed expiry remains independent of
    // that interaction guard and never acknowledges command uncertainty.
    if (!props.disabled && initialized.value) emit('dismiss');
}
</script>

<template>

    <!-- Before the scope host mounts, SSR/first hydration reserve notice height
         locally. The shared host retains that natural space after relocation.
         Ordinary durable/content notices keep display:contents at this boundary. -->
    <div class="frontend-notice-origin" :class="{'frontend-notice-region': placement === 'notification' && notification && !notificationTarget}">
        <Teleport :to="notificationTarget ?? 'body'" :disabled="!notification || placement === 'hosted' || !notificationTarget">
            <div v-if="!duplicate" v-bind="$attrs" ref="element" :class="[transientNotice ? 'alert' : 'status-notice', `alert-${noticeKind}`, `mb-${noMargin ? 0 : marginBottom}`,
                 {'frontend-notification': notification, 'alert-dismissible': dismissibleNotification,
                     'frontend-notice-with-action': !!action || !!$slots.actions, fade: dismissibleNotification, show: dismissibleNotification}]"
                 :role="role === null ? undefined : role ?? (transientNotice || noticeKind === 'danger' ? 'alert' : 'status')">

                <!-- Text and diagnostics share one flexible column. The action's
                     own column cannot interrupt wrapping or squeeze a long label. -->
                <div class="frontend-notice-body">
                    <slot />
                    <div v-if="readIssue" class="mt-2" data-read-issue>{{ readIssue }}</div>

                    <!-- This is the last successful read, not the time of the failed retry.
                         Its owner omits it after actor/resource changes or confirmed denial. -->
                    <div v-if="lastRefresh" class="small mt-2" data-last-successful-refresh>
                        <time :datetime="lastRefresh.datetime">{{ lastRefresh.label }}</time>
                    </div>

                    <!-- Availability and this deadline share the read owner's single cooldown.
                         Its existing wakeup removes the timing line when retry becomes available. -->
                    <div v-if="retryDeadline" class="small mt-2" data-read-retry-at>
                        <time :datetime="retryDeadline.datetime">{{ retryDeadline.label }}</time>
                    </div>
                </div>
                <div v-if="action || $slots.actions" class="frontend-notice-actions">
                    <ActionButton v-if="action" :class="action.class ?? 'btn-sm'" variant="outline-light"
                        :state="action.state" @click="emit('action', $event)">{{ action.label }}</ActionButton>
                    <slot name="actions" />
                </div>

                <!-- Vue owns removal. Bootstrap's data-bs-dismiss would remove the node
                     independently and leave the reactive message/timer state behind. -->
                <button v-if="dismissibleNotification" type="button" class="btn-close" :disabled="disabled || !initialized"
                    :aria-label="dismissLabel" @click="dismiss"></button>
            </div>
        </Teleport>
    </div>
</template>
