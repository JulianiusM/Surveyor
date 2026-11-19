<script setup lang="ts">

/**
 * Renders the server-authorized participant or organizer invoice history with local text/status filters and pagination.
 * Props provide actual invoice records, audience/read-only flags, current source identity and optional
 * shared review composition. Keep each admitted row mounted across display filtering/pages so its
 * lexical draft and command receipt survive, but key actor/source/audience replacement to retire
 * private row state. Search includes original/corrected/audit evidence without interpreting markup;
 * proof and participant/organizer commands retain their independent server admission. The history
 * view emits intent and stores no alternate saved ledger or permission mirror.
 */


import type {FinanceHistoryEmits, FinanceInvoice as Invoice, FinanceHistoryProps} from '../../../../types/browser/FrontendFinanceReviewTypes';
import {computed, ref, useId, watch} from 'vue';
import {useFrontend} from '../../../app/context';
import {financeInvoiceStatuses} from '../../../../common/generated/domainChoices';
import {invoiceStatus, invoiceStatusClass} from '../presentation/presentation';
import FormField from '../../../components/forms/FormField.vue';
import FinanceLedgerFooter from '../presentation/FinanceLedgerFooter.vue';
import {useFinancePagination} from '../presentation/pagination';
import FinanceInvoiceRow from './FinanceInvoiceRow.vue';

// Both audiences receive their server-authorized records. Filters affect this
// display only; proof access and participant commands keep their own authority.
const props = defineProps<FinanceHistoryProps>();
const emit = defineEmits<FinanceHistoryEmits>();
const context = useFrontend();
const {messages} = context;
const id = useId();
const search = ref('');
const status = ref('');
const pageSize = ref(25);
const ordered = computed(orderedInvoices);

// Locale-only reads retain lexical input. Actor/source/audience retirement must
// remount the rows even if another actor's same-resource cache is already warm.
const rowSource = computed(() => [context.epoch.value, context.session.value?.context, props.eventId,
props.pool?.id, !!props.admin, !!props.readOnly].join(':'));
const filtered = computed(filteredInvoices);
const {page, pages, visible} = useFinancePagination(() => filtered.value, pageSize);
watch([search, status, pageSize], () => {page.value = 0;});

/**
 * Filter the newest-first admitted records by selected status and trimmed case-insensitive search before pagination.
 * Search original/corrected amounts/descriptions, rejection reason, IDs, pool/participant identity
 * and admitted organizer-recorder/expense labels. Preserve record objects and audit evidence;
 * text is matched as text, with no markup interpretation, payload mutation or command admission inferred.
 */
function filteredInvoices(): Invoice[] {
    const needle = search.value.trim().toLocaleLowerCase();

    // Presentation searches all admitted records before paging, including audit
    // fields hidden inside a corrected row's secondary text.
    return ordered.value.filter(invoice => (!status.value || invoice.status === status.value)
        && (!needle || [invoice.id, invoice.poolName, invoice.participantName, invoice.participantEmail,
        invoice.organizerRecorded ? recorderName(invoice) : '',
        props.admin && invoice.participantName === null ? messages.value.t('finance.poolExpense') : '',
        invoice.amount, invoice.description, invoice.correctedAmount, invoice.correctedDescription,
        invoice.rejectionReason].join(' ').toLocaleLowerCase().includes(needle)));
}

/**
 * Copy the supplied admitted invoice array and sort that display container newest first.
 * Leave query-owned ordering and row objects untouched so source replacement, visibility and
 * per-row draft ownership remain independent. The same complete ordered set drives filters
 * and mounted rows rather than unmounting a genuine draft when the visible page changes.
 */
function orderedInvoices(): Invoice[] {

    // Copy the array for presentation; never reorder the admitted query value.
    return [...props.invoices].sort(newestInvoiceFirst);
}

/**
 * Compare two admitted invoices by descending parsed createdAt timestamps.
 * Missing or unparsable timestamps use zero through the existing fallback, and equal dates
 * return zero for ordinary sort behavior. The comparator changes no record fields and cannot
 * classify financial status, prove freshness or establish the command order that produced a row.
 */
function newestInvoiceFirst(left: Invoice, right: Invoice): number {
    return (Date.parse(right.createdAt ?? '') || 0) - (Date.parse(left.createdAt ?? '') || 0);
}

/**
 * Display the admitted historical organizer recorder's nonempty name or the current localized organizer fallback.
 * This is audit attribution, separate from an invoice's paid-by participant and authenticated
 * current actor. The label participates in rendering/search only and never supplies an identity
 * field, payer selection or permission for a review/close operation.
 */
function recorderName(invoice: Invoice): string {
    return invoice.recordedByName || messages.value.t('finance.organizer');
}
</script>

<template>

    <!-- A genuinely empty admitted history has the audience-specific
         message alone. Keep its ledger mounted so fresh snapshots retain the
         same filter controls and local input, including filtered-empty views. -->
    <section v-show="invoices.length > 0" class="invoice-ledger border border-secondary-subtle rounded-3 bg-black p-3 mt-3" data-finance-history>
        <div class="invoice-ledger-toolbar d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
            <div class="d-flex flex-wrap align-items-center gap-2">
                <h3 class="fs-6 mb-0">{{ messages.t(admin ? 'finance.invoiceAdministration' : 'finance.yourInvoiceHistory') }}</h3>
                <span class="badge bg-secondary">{{ messages.t('finance.total', {length: invoices.length}) }}</span>
                <template v-for="state in financeInvoiceStatuses" :key="state">
                    <span
                        v-if="invoices.some(invoice => invoice.status === state)"
                        class="badge"
                        :class="invoiceStatusClass(state)"
                    >
                        {{ invoices.filter(invoice => invoice.status === state).length }}
                        {{ invoiceStatus(state, messages) }}
                    </span>
                </template>
            </div>
            <div class="invoice-ledger-controls d-flex flex-wrap gap-2">
                <FormField
                    :id="`${id}-search`"
                    v-model="search"
                    type="search"
                    class="mb-0 finance-filter-search invoice-ledger-search"
                    label-class="visually-hidden"
                    control-class="form-control-sm"
                    :label="messages.t('finance.searchInvoices')"
                    :placeholder="messages.t('finance.searchInvoices')"
                />
                <label class="visually-hidden" :for="`${id}-status`">{{ messages.t('finance.filterInvoiceStatus') }}</label>
                <select :id="`${id}-status`" v-model="status" class="form-select form-select-sm text-bg-dark">
                    <option value="">{{ messages.t('finance.allStatuses') }}</option>
                    <option v-for="state in financeInvoiceStatuses" :key="state" :value="state">{{ invoiceStatus(state, messages) }}</option>
                </select>
                <label class="visually-hidden" :for="`${id}-size`">{{ messages.t('finance.invoicesPerPage') }}</label>
                <select :id="`${id}-size`" v-model="pageSize" class="form-select form-select-sm text-bg-dark">
                    <option v-for="size in [25, 50, 100]" :key="size" :value="size">
                        {{ messages.t('finance.pageSizeOption', {count: size}) }}
                    </option>
                </select>
            </div>
        </div>
        <div class="table-responsive invoice-ledger-table">
            <table class="table table-dark table-hover align-middle mb-0">
                <thead>
                    <tr>
                        <th>{{ messages.t('finance.invoice2') }}</th>
                        <th>{{ messages.t(admin ? 'finance.participantSource' : 'finance.pool') }}</th>
                        <th>{{ messages.t(admin ? 'finance.submittedDetails' : 'finance.amount') }}</th>
                        <th>{{ messages.t(admin ? 'finance.organizerReview' : 'finance.description') }}</th>
                        <th>{{ messages.t('finance.status') }}</th>
                        <th>{{ messages.t('finance.proof') }}</th>
                        <th v-if="!readOnly">{{ messages.t('finance.actions') }}</th>
                    </tr>
                </thead>
                <tbody>

                    <!-- Every admitted row keeps one lifetime through filters,
                         paging and saved status updates. No private row survives
                         removal from the admitted source/audience. -->
                    <FinanceInvoiceRow v-for="invoice in ordered" :key="`${rowSource}:${invoice.id}`"
                        :invoice="invoice" :visible="visible.includes(invoice)" :recorder-name="recorderName(invoice)"
                        :admin="admin" :read-only="readOnly" :disabled="disabled"
                        :retroactive-unavailable="retroactiveUnavailable"
                        :event-id="eventId" :pool="pool" :refresh-saved="refreshSaved"
                        @retract="emit('retract', $event)" @close-invoice="emit('closeInvoice', $event)"
                        @review="(row, action) => emit('review', row, action)">

                        <!-- The parent supplies dialog composition. Row keeps its
                             one owner; read-only inspection stays acyclic. -->
                        <template #review="{owner, open}">
                            <component :is="reviewComponent" v-if="reviewComponent && eventId && pool && refreshSaved"
                                :owner="owner" :event-id="eventId" :invoice="invoice" :current-invoice="invoice" :pool="pool"
                                action="approve" inline :open="open" :active="!disabled" :refresh="refreshSaved" />
                        </template>
                    </FinanceInvoiceRow>
                </tbody>
            </table>
        </div>
        <p v-if="!visible.length" class="text-secondary small py-3 text-center mb-0">
            {{ messages.t('finance.noInvoicesMatchTheseFilters') }}
        </p>
        <FinanceLedgerFooter
            class="invoice-ledger-footer"
            :page="page"
            :size="pageSize"
            :total="filtered.length"
            :pages="pages"
            :disabled="disabled"
            invoices
            :pending="refreshing"
            @previous="page--"
            @next="page++"
            @refresh="emit('refresh')"
        />
    </section>
    <p v-if="!invoices.length" class="text-secondary mb-0" :class="admin ? 'mt-3' : 'small'" data-finance-history-empty>
        {{ messages.t(admin ? 'finance.noInvoicesYet' : 'finance.youHaveNotSubmittedAnyInvoicesYet') }}
    </p>
</template>
