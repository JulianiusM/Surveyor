<script setup lang="ts">

/**
 * Loads and renders one selected saved Finance share's protected calculation explanation in a read-only dialog.
 * Props contain Event/pool/share identity and organizer-versus-participant intent, not an explanation
 * payload. Mounting admits its own locale-scoped breakdown read through the shared Event-section
 * owner, whose healthy polling, stale receipt, deadline and explicit Retry remain authoritative.
 * Render server-supplied signed components/status/calculation/notes and settled/recalculation warnings;
 * a denial retires aliases of only that selected payer/intent. Closing remains available during
 * loading/recovery and no allocation, settlement or permission calculation is performed in the browser.
 */


import type {FrontendCloseEmits} from '../../../../types/browser/FrontendComponentTypes';

import type {FinanceBreakdownProps} from '../../../../types/browser/FrontendFinanceReviewTypes';
import {computed, watch} from 'vue';
import {useFrontend} from '../../../app/context';
import {eventKeys} from '../../../app/queries/queryKeys';
import {evictQueryFamilies} from '../../../app/queries/queryCache';
import {isReadDenial} from '../../../app/transport/transport';
import {useEventSection} from '../../event/reading/useEventSection';
import {useFinanceApi} from '../api';
import {financeMoney} from '../presentation/presentation';
import FinanceCalculation from './FinanceCalculation.vue';
import AppDialog from '../../../components/navigation/AppDialog.vue';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import LoadingSkeleton from '../../../components/feedback/LoadingSkeleton.vue';
import StatusNotice from '../../../components/feedback/StatusNotice.vue';

// Selection contains the admitted row identity only. Every explanation is loaded
// from its own protected saved-data read when the shared dialog is opened.
const props = defineProps<FinanceBreakdownProps>();
const emit = defineEmits<FrontendCloseEmits>();
const context = useFrontend();
const {messages, locale} = context;
const api = useFinanceApi(context);
const key = computed(() => [...eventKeys.financeBreakdown(context.session.value?.context, props.eventId, props.share.poolId, props.share.id, props.admin), locale.value]);

// Mounting is the lazy boundary; an open read-only explanation retains the same
// healthy saved-data refresh cadence as the visible Event subsections.
const section = useEventSection(key, read, computed(() => true));
defineExpose({refresh: section.refresh});
watch(section.query.error, retireDeniedBreakdown, {flush: 'sync'});

/**
 * On a validated read denial, evict localized aliases of this exact Event/pool/share/admin breakdown family.
 * Preserve the producing key's observer so its validated denial and explicit recovery remain
 * visible. Ignore other failures and leave independently admitted pools/other payers untouched;
 * this cleanup does not revoke broader Finance admission or change a saved share.
 */
function retireDeniedBreakdown(failure: Error | null): void {
    if (!isReadDenial(failure)) return;

    // Keep this observer so explicit recovery still renders the validated denial.
    void evictQueryFamilies(context.queryClient, [eventKeys.financeBreakdown(context.session.value?.context,
        props.eventId, props.share.poolId, props.share.id, props.admin)], 'all', key.value);
}

/**
 * Read the selected share's generated breakdown under the supplied captured scope and AbortSignal.
 * Use live Event/pool/share/admin props at feature dispatch; useEventSection fences key/actor
 * retirement around completion. Return the actual API result/failure without recalculating inputs
 * or deriving organizer authority from the selected row identity.
 */
function read(scope: Parameters<typeof api.breakdown>[4], signal: AbortSignal) {
    return api.breakdown(props.eventId, props.share.poolId, props.share.id, props.admin, scope, signal);
}

/**
 * Attempt this dialog's ordinary fresh protected breakdown read through its existing section owner.
 * Consume event-handler rejection because the query retains its own failure, deadline and Retry
 * notice. The exposed section.refresh keeps its original throwing contract for related callers;
 * this local handler starts no settlement/allocation command and never turns a stale explanation into fresh evidence.
 */
async function refresh(): Promise<void> {
    try { await section.refresh(); } catch { /* The query retains its own retry notice. */ }
}
</script>

<template>
    <AppDialog content-class="text-white finance-dialog"
        open
        :title="messages.t('finance.poolDialogTitle', {
            title: messages.t('finance.shareBreakdown'), name: admin ? share.poolName : messages.t('finance.yourPoolShares'),
        })"
        @close="emit('close')"
    >
        <h3 class="fs-6">{{ admin ? share.payerName : share.poolName }}</h3>
        <LoadingSkeleton v-if="section.loading.value" variant="form" :rows="3" />
        <StatusNotice
            v-if="section.query.error.value"
            :read-error="section.query.error.value"
            kind="warning"
            :retry-at="section.retryAt.value"
            :last-updated-at="section.updatedAt.value"
            :action="{state: section.readAction, label: messages.t('common.refresh')}"
            @action="refresh"
        >
            {{ section.failure.value }}
        </StatusNotice>
        <template v-if="section.data.value">
            <p v-if="!admin && section.data.value.needsRecalculation" class="small text-warning">
                {{ messages.t('finance.recalculationRequiredTheseAmountsAndCalculationInputsAreFrom') }}
            </p>
            <p v-if="section.data.value.settledShareNotice" class="small text-warning">
                {{ section.data.value.settledShareNotice.description }}
            </p>
            <dl class="invoice-share-breakdown small mt-3 mb-3">
                <template v-for="component in section.data.value.components" :key="component.key">
                    <dt>{{ component.label }}</dt>
                    <dd>{{ financeMoney(component.amount, locale) }}</dd>
                </template>
                <dt>{{ messages.t('finance.paymentStatus') }}</dt>
                <dd>{{ section.data.value.statusLabel }}</dd>
            </dl>
            <details class="small mb-3">
                <summary class="text-info">{{ section.data.value.calculation.title }}</summary>
                <div class="mt-3">
                    <FinanceCalculation :calculation="section.data.value.calculation" :show-title="false" />
                </div>
            </details>
            <details v-if="section.data.value.notes.length" class="small">
                <summary class="text-info">{{ messages.t('finance.calculationNotes') }}</summary>
                <ul class="ps-3 mt-2 mb-0">
                    <li v-for="(note, index) in section.data.value.notes" :key="index" class="text-secondary">{{ note }}</li>
                </ul>
            </details>
        </template>

        <!-- Read-only breakdowns finish within the scrolling content.
             Keep this same close action available while loading or recovering. -->
        <div class="frontend-action-row justify-content-end mt-3">
            <ActionButton variant="secondary" @click="emit('close')">{{ messages.t('common.close') }}</ActionButton>
        </div>
    </AppDialog>
</template>
