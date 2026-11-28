<script setup lang="ts">

/**
 * Owns the shared modal presentation, focus entry/return and nearest notification host for feature dialogs.
 * The caller supplies controlled open/pending state, title/subtitle, geometry, optional focus options
 * and content/navigation/footer slots; Reka retains the actual portal, modal trap and dismissal lifecycle.
 * Each real opening captures its current invoker, while pending commands prevent outside/Escape closure and
 * features retain discard/unknown-result decisions. Notices use the same node/receipt and fall back to the
 * enclosing host after close, so confirmed command feedback can outlive a dialog without restarting expiry.
 */


import type {AppDialogProps, AppDialogEmits} from '../../../types/browser/FrontendComponentTypes';
import {DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogClose} from 'reka-ui';
import {computed, inject, provide, ref, watch} from 'vue';
import {useFrontend} from '../../app/context';
import {noticeTargetKey} from '../../composables/commands/feedback';

const props = withDefaults(
    defineProps<AppDialogProps>(),
    {fullscreenOnSmall: true},
);
const emit = defineEmits<AppDialogEmits>();
const {messages} = useFrontend();

// A modal owns a presentation host above its body, using the same notice renderer
// and receipts as the page. Visible receipts reserve space above the scroll body.
const inheritedNoticeTarget = inject(noticeTargetKey, null);
const noticeTarget = ref<HTMLElement | null>(null);

// Persistent feedback can outlive a confirmed dialog close. Move its same node
// back to the enclosing host without remounting its receipt or restarting expiry.
const activeNoticeTarget = computed(() => props.open ? noticeTarget.value : inheritedNoticeTarget?.value ?? null);
provide(noticeTargetKey, activeNoticeTarget);

// Features may open a modal from several buttons instead of one Reka DialogTrigger.
// Remember the actual invoker so Escape/cancel returns keyboard focus to the right control.
let opener: HTMLElement | null = null;

// A picker can stay mounted while closed. Capture each actual opening, rather than the
// element focused when its parent page was first created.
watch(
    () => props.open,
    (open) => {
        if (open && typeof document !== 'undefined' && document.activeElement instanceof HTMLElement)
            opener = document.activeElement;
    },
    {immediate: true, flush: 'sync'},
);

/**
 * Handle Reka's opening-focus event by focusing the requested descendant or the dialog container.
 * Require an actual HTMLElement event target, query the caller's optional valid selector and prevent
 * the default first-control selection before focusing without scroll. The caller owns whether its
 * selected target is usable; absent selector/match uses the container and no draft or command changes.
 */
function focusInitial(event: Event): void {
    if (!(event.target instanceof HTMLElement)) return;
    const target = props.initialFocus ? event.target.querySelector<HTMLElement>(props.initialFocus) : null;
    event.preventDefault();
    (target ?? event.target).focus({preventScroll: true});
}

/**
 * Forward a requested close to the feature only when the controlled dialog is not pending.
 * The supplied open=true notification requires no action; false emits close while leaving actual open
 * state and discard/uncertainty consent with the parent. This wrapper does not clear fields, accept a
 * confirmation or bypass the feature's departure guard when Reka reports a dismissal gesture.
 */
function requestOpen(open: boolean): void {
    if (!open && !props.pending) emit('close');
}

/**
 * Prevent the supplied Escape/outside event's default dismissal while the caller marks a command pending.
 * When idle leave Reka's normal lifecycle intact so requestOpen can reach the parent's close decision.
 * No open state, focus target or receipt is changed here; the guard protects an in-flight dialog's
 * actual operation rather than treating uncertainty alone as an unclosable command.
 */
function preventPending(event: Event): void {
    if (props.pending) event.preventDefault();
}

/**
 * Restore the original invoker when Reka reports closing autofocus. A feature whose operation removes
 * that control can supply a surviving focus target. For this opt-in restoration, leave focus where it
 * is if it has already moved to another control outside the closing dialog.
 */
function restoreFocus(event: Event): void {
    if (props.fallbackFocus && event.target instanceof HTMLElement) {
        const focused = document.activeElement;
        if (focused && focused !== opener && focused !== document.body && focused !== document.documentElement
            && !event.target.contains(focused)) {
            event.preventDefault();
            return;
        }
    }
    const target = opener?.isConnected ? opener : props.fallbackFocus?.();
    if (!target?.isConnected) return;
    event.preventDefault();
    target.focus({preventScroll: true});
}
</script>

<template>
    <DialogRoot :open="open" @update:open="requestOpen">
        <DialogPortal>
            <DialogOverlay class="frontend-dialog-backdrop" />
            <DialogContent
                :id="id"
                class="frontend-dialog modal-content bg-dark"
                :class="[contentClass ?? 'text-white', {'frontend-dialog-compact': compact, 'frontend-dialog-standard': standard, 'frontend-dialog-fullscreen': fullscreenOnSmall}]"
                :aria-describedby="undefined"
                @escape-key-down="preventPending"
                @pointer-down-outside="preventPending"
                @open-auto-focus="focusInitial"
                @close-auto-focus="restoreFocus"
            >
                <header class="modal-header">
                    <div>
                        <DialogTitle as="h2" class="modal-title" :class="[{'fs-5': !compact}, titleClass]"><i v-if="titleIcon" class="bi me-2" :class="titleIcon" aria-hidden="true"></i>{{ title }}</DialogTitle>
                        <p v-if="subtitle" class="small text-body-secondary mb-0 text-break">{{ subtitle }}</p>
                    </div>
                    <DialogClose
                        class="btn-close" :class="closeClass ?? 'btn-close-white'"
                        :disabled="pending"
                        :aria-label="messages.t('common.close')"
                    />
                </header>
                <slot name="navigation" />
                <div class="frontend-notice-region">
                    <div ref="noticeTarget" class="frontend-notice-stack" data-frontend-notices></div>
                </div>
                <div class="modal-body">
                    <slot />

                    <!-- Editors may finish within their scroll body.
                         The caller keeps the same actions and operation owners;
                         true confirmation/create footers retain their own slot. -->
                    <div v-if="$slots.bodyActions" class="frontend-action-row justify-content-end mt-3">
                        <slot name="bodyActions" />
                    </div>
                </div>
                <footer v-if="$slots.footer" class="modal-footer" :class="footerClass"><slot name="footer" /></footer>
            </DialogContent>
        </DialogPortal>

        <!-- Commands that finish by closing their dialog keep one feedback
             instance here. Ordinary form bodies retain their existing lifetime. -->
        <slot name="feedback" />
    </DialogRoot>
</template>
