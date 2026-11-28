<script setup lang="ts">
/** Adopt the generic link editor within the current Access visit and shared browser delivery. */
import type {PermissionLinksLabels, PermissionLinksSource, PreparedPermissionLinksProps} from '../../../types/browser/FrontendPermissionLinkTypes';
import {computed, onMounted, ref, watch} from 'vue';
import {permissionLinkClaimPath} from '../../../common/lib/permissionIdentifiers';
import {copyClipboardText} from '../../app/clipboard';
import {useFrontend} from '../../app/context';
import {ObsoleteRequestError} from '../../app/transport/errors';
import {usePermissionLinks} from '../../composables/entity/permissionLinks';
import LoadingSkeleton from '../feedback/LoadingSkeleton.vue';
import PermissionLinksEditor from './PermissionLinksEditor.vue';
import {usePermissionLinksApi} from './permissionLinksApi';

const props = defineProps<PreparedPermissionLinksProps>();
const context = useFrontend();
const api = usePermissionLinksApi(context);
const source: PermissionLinksSource = {
    get resource() { return props.resource; },
    get pairs() { return props.pairs; },
    page: {links: [], manageableCount: 0, insufficientAccessCount: 0},
    read: (offset, scope) => api.page(props.resource, offset, scope),
    create: (input, scope) => api.create(props.resource, input, scope),
    edit: (id, input, scope) => api.edit(props.resource, id, input, scope),
    discontinue: (id, input, scope) => api.discontinue(props.resource, id, input, scope),
    blocked: () => props.blocked,

    /** Deliver the freshly admitted secret only while this resource, actor and command still own Copy. */
    async copy(id, scope, isCurrentDelivery) {
        const token = await api.credential(props.resource, id, scope);
        if (props.blocked || !isCurrentDelivery()) throw new ObsoleteRequestError();

        // Compose the document address at the clipboard boundary without keeping a bearer in view state.
        const url = new URL(permissionLinkClaimPath, window.location.origin);
        url.hash = token;
        await copyClipboardText(url.href);
        if (!props.blocked && isCurrentDelivery()) links.command.setNotice('permissions.links.copied');
    },
};
const links = usePermissionLinks(source);
const busy = computed(() => links.command.pending.value || links.command.recovering.value || links.command.uncertain.value);
const initialRead = ref(true);

// Access updates refresh local selection hints while leaving dirty and uncertain commands with their existing owner.
watch([() => props.pairs, busy, links.awaiting], () => {
    links.receive(links.page.value, props.pairs, context.capture());
});
onMounted(loadPage);

/** Wait for the first qualified read or its feedback before showing a page. */
async function loadPage(): Promise<void> {
    try { await links.refresh(); }
    finally { initialRead.value = false; }
}

/** Use the actual Access responsibility labels and the link controls' localized vocabulary. */
const labels = computed<PermissionLinksLabels>(() => {

    // Resolve wording from the current locale, while preserving the Access host's responsibility choices.
    const {t} = context.messages.value;
    return {
        responsibilities: props.responsibilities,
        title: t('permissions.links.title'),
        create: t('permissions.links.create'),
        remaining: t('permissions.links.remaining'),
        unlimited: t('permissions.links.unlimited'),
        invalidBudget: t('permissions.links.invalidBudget'),
        expiry: t('permissions.links.expiry'),
        expiryHint: t('permissions.links.expiryHint'),
        save: t('common.save'),
        copy: t('permissions.links.copy'),
        discontinue: t('permissions.links.discontinue'),
        confirmDiscontinue: t('permissions.links.confirmDiscontinue'),
        revoked: t('permissions.links.revoked'),
        review: t('draft.review'),
        mine: t('permissions.links.mine'),
        current: t('permissions.links.current'),
        refresh: t('common.refresh'),
        acknowledge: t('permissions.changeReview.acknowledge'),
        unavailable: t('permissions.links.unavailable'),
        discard: t('permissions.accessEditor.discard'),
        previous: t('permissions.links.previous'),
        next: t('permissions.links.next'),
        manageable: count => t('permissions.links.manageable', {count}),
        insufficient: count => t('permissions.links.insufficient', {count}),
    };
});

defineExpose({dirty: links.dirty, awaiting: links.awaiting, busy});
</script>

<template>
    <LoadingSkeleton v-if="initialRead" variant="form" :rows="2" />
    <PermissionLinksEditor v-else :links="links" :labels="labels" :footer-target="footerTarget" :navigation-locked="navigationLocked" />
</template>
