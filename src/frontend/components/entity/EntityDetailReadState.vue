<script setup lang="ts">

/**
 * Presents the shared denied, cold-load, stale-data and background-refresh states around an entity detail.
 * The feature supplies its actual read outcome, data presence, successful timestamp, retry evidence and
 * skeleton geometry; this component chooses notices without creating a query, receipt, timer or authority
 * snapshot. The recovery slot remains feature-owned and existing admitted content/drafts stay mounted during
 * background reads, with a reserved small progress row preventing periodic status from shifting controls.
 */


import type {EntityDetailReadStateProps} from '../../../types/browser/FrontendComponentTypes';
import {useFrontend} from '../../app/context';
import LoadingSkeleton from '../feedback/LoadingSkeleton.vue';
import StatusNotice from '../feedback/StatusNotice.vue';

// Detail owners supply their admitted/read state and successful timestamp. This
// composition presents the same denial, stale/cold warning and missing-data shape
// without another query, receipt, retry timer, data store or authority decision.
defineProps<EntityDetailReadStateProps>();
const {messages} = useFrontend();
</script>

<template>
    <StatusNotice v-if="denied" kind="danger" :retry-at="retryAt" :read-error="error">
        {{ messages.t('state.forbidden') }}
    </StatusNotice>
    <StatusNotice v-else-if="error" kind="warning" :last-updated-at="lastUpdatedAt"
        :retry-at="retryAt" :read-error="error">{{ messages.t(hasData ? 'state.stale' : 'state.loadFailed') }}</StatusNotice>

    <!-- Features may supply contextual recovery while heading Refresh remains
         independent. The fragment never replaces admitted data or mounted drafts
         during background reads. -->
    <slot />
    <LoadingSkeleton v-if="!hasData && !denied && pending" v-bind="skeleton" />

    <!-- Background reads retain usable content and drafts. Reserve one small
         status row so periodic progress never shifts the controls below it. -->
    <div v-else-if="hasData && !denied" style="min-height: 1.5rem">
        <span v-if="refreshing" class="d-inline-flex align-items-center gap-2 small text-body-secondary" role="status">
            <span class="spinner-border spinner-border-sm" aria-hidden="true"></span>
            {{ messages.t('common.loading') }}
        </span>
    </div>
</template>
