<script setup lang="ts">

/**
 * Presents the common range, refresh and previous/next controls for finance histories, shares and coverage lists.
 * Parents supply zero-based page, positive page size, total/pages, pending/disabled state and audience
 * wording; the range uses those current values and zero for an empty collection. Events return local
 * paging/refresh intents to the actual filter/read owner, while refreshNeeded changes only its emphasis.
 * The footer stores no rows, page history, financial snapshot, query admission or separate refresh command.
 */


import type {FinanceLedgerFooterProps, FinanceLedgerFooterEmits} from '../../../../types/browser/FrontendFinanceReviewTypes';
import {useFrontend} from '../../../app/context';
import ActionButton from '../../../components/feedback/ActionButton.vue';

// Matching histories and share ledgers retain their own filtering/paging state.
// This common footer renders only the supplied visible range and local actions.
withDefaults(defineProps<FinanceLedgerFooterProps>(), {refreshable: true});
const emit = defineEmits<FinanceLedgerFooterEmits>();
const {messages} = useFrontend();
</script>

<template>
    <div class="frontend-action-row justify-content-between mt-3">
        <small class="text-secondary" role="status">
            {{ messages.t('finance.pageSummary', {
            start: total ? page * size + 1 : 0, end: Math.min((page + 1) * size, total), total,
        }) }}
        </small>
        <ActionButton
            v-if="refreshable"
            :variant="refreshNeeded ? 'warning' : 'outline-light'"
            class="btn-sm"
            :pending="pending"
            :disabled="disabled"
            data-finance-ledger-refresh
            @click="emit('refresh')"
        >
            {{ messages.t('finance.refreshList') }}
        </ActionButton>
        <div
            class="btn-group btn-group-sm"
            role="group"
            :aria-label="messages.t(coverage ? 'finance.takeoverPages' : invoices ? 'finance.invoicePages' : 'finance.sharePages')"
        >
            <ActionButton variant="outline-light" :disabled="disabled || page === 0" @click="emit('previous')">
                {{ messages.t('finance.previous2') }}
            </ActionButton>
            <ActionButton variant="outline-light" :disabled="disabled || page + 1 >= pages" @click="emit('next')">
                {{ messages.t('finance.next') }}
            </ActionButton>
        </div>
    </div>
</template>
