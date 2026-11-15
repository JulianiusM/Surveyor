<script setup lang="ts">

/**
 * Renders saved signed Finance share balances for organizer payer rows or the participant's admitted pool rows.
 * Props supply actual saved amount/status/caption/coverage facts, read-only/settlement admission and
 * parent refresh/version/pending evidence. Retain display IDs/order only, reading every rendered
 * financial value from current props. Status changes mark deferred filter refresh so a confirmed
 * settlement does not remove its initiating action row midinteraction; explicit controls/page/refresh
 * reapply membership/order. Search and pagination never recalculate allocations or change totals/
 * exports. Organizer settlement emits a reviewed-row intent only; parent dialogs/server own the
 * captured signed saved amount, payment-marker command and uncertain-delivery recovery.
 */


import type {FinanceSharesProps, FinanceSharesEmits, FinanceShare as Share} from '../../../../types/browser/FrontendFinanceReviewTypes';
import {computed, ref, useId, watch} from 'vue';
import {useFrontend} from '../../../app/context';
import {financeShareStatuses} from '../../../../common/generated/domainChoices';
import {financeMoney, financeSettlementMessages} from '../presentation/presentation';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import FormField from '../../../components/forms/FormField.vue';
import StatusNotice from '../../../components/feedback/StatusNotice.vue';
import FinanceLedgerFooter from '../presentation/FinanceLedgerFooter.vue';
import {useFinancePagination} from '../presentation/pagination';

// Organizer payer rows and personal pool rows share saved signed balances,
// display filters and paging. The server supplies status/caption/coverage facts.
const props = defineProps<FinanceSharesProps>();
const emit = defineEmits<FinanceSharesEmits>();
const {messages, locale} = useFrontend();
const id = useId();
const search = ref('');
const status = ref('');
const sort = ref('name');
const size = ref(25);
const refreshNeeded = ref(false);
const refreshNotice = ref(0);
const poolDescriptions = computed(() => new Map((props.pools ?? []).map(pool => [pool.id, pool.description ?? ''])));

// Only display identities are retained. Every rendered amount/status still comes
// directly from the current admitted read, without a second server-data store.
const selectedIds = ref(filteredShares().map(share => share.id));
const currentShares = computed(() => new Map(props.shares.map(share => [share.id, share])));
const filtered = computed(() => selectedIds.value.flatMap(id => {
    const share = currentShares.value.get(id);
    return share ? [share] : [];
}));
const {page, pages, visible} = useFinancePagination(() => filtered.value, size);
watch([search, status, sort, size, locale], resetDisplay);
watch(() => props.refreshVersion, applyDisplay);
watch(() => props.shares.map(share => share.id).join(','), resetDisplay);
watch(() => props.shares.map(share => `${share.id}:${share.status}`).join(','), markChangedFilter);

/**
 * Apply current search/status/sort to supplied saved shares and retain only their selected IDs/order.
 * Clear deferred-filter refresh guidance without copying amounts, status or another DTO store.
 * Rendered values continue to resolve from the current admitted props, preserving a live saved
 * row while membership/order waits for an explicit display reapplication.
 */
function applyDisplay(): void {

    // Store display order alone; financial values remain owned by the read.
    selectedIds.value = filteredShares().map(share => share.id);
    refreshNeeded.value = false;
}

/**
 * Return the local ledger to its first page and reapply current filter/order identities.
 * Search/status/sort/size/locale or admitted membership replacement use this display reset.
 * It changes no saved share, total or payment marker and performs no financial calculation
 * or parent refresh by itself.
 */
function resetDisplay(): void {page.value = 0; applyDisplay();}

/**
 * Mark display membership as needing deliberate reapplication when a saved status changes under an active status filter.
 * Leave the current selected ID order mounted so settlement feedback/focus retains its row.
 * Without a status filter no refresh hint is needed; this flag contains no copied amount
 * or evidence that the parent read or settlement command succeeded.
 */
function markChangedFilter(): void {if (status.value) refreshNeeded.value = true;}

/**
 * Apply the footer-supplied page delta, then re-evaluate current filter/order identities for the ledger.
 * The footer supplies bounded Previous/Next intent; this method does not independently clamp
 * arbitrary input. Page movement affects display only, preserving saved balances and parent
 * command/read ownership without changing complete-accounting totals or exports.
 */
function changePage(difference: number): void {page.value += difference; applyDisplay();}

/**
 * Reapply current filter/order on the existing page when no disabled/pending-share barrier exists.
 * Renew the local filters-applied presentation receipt and emit explicit refresh intent to
 * the parent saved-read owner. This local acknowledgement proves display rules were applied,
 * not that a new GET already succeeded; no settlement command or automatic write retry is sent.
 */
function refreshDisplay(): void {
    if (props.disabled || props.pendingShareId) return;

    // Preserve the current page and focus; no command or implicit retry is sent.
    applyDisplay();
    refreshNotice.value++;
    emit('refresh');
}

/**
 * Emit the selected saved share for organizer settlement review only under explicit admin/settlement and current control admission.
 * Reject read-only, disabled, already-pending or zero-balance rows.
 * The parent captures signed amount/marker and owns the dialog/command lifetime; participant
 * ledgers emit no settlement write and this handler changes no local isPaid/status optimistically.
 */
function settle(share: Share): void {
    if (!props.admin || props.readOnly || !props.settlement || props.disabled || props.pendingShareId || Number(share.amount) === 0) return;

    // The parent owns the dialog lifetime; personal ledgers never emit commands.
    emit('settle', share);
}

/**
 * Filter only supplied admitted saved rows by selected status and normalized search text, then sort the new display array.
 * Use filter's copied container so sorting cannot mutate the query/prop source.
 * Return original row objects without deriving allocations, broadening another participant's
 * projection or changing complete saved totals/export accounting.
 */
function filteredShares(): Share[] {
    const needle = search.value.trim().toLocaleLowerCase();

    // Clone via filter before sorting so display state cannot mutate the query.
    return props.shares.filter(share => (!status.value || share.status === status.value)
        && (!needle || shareSearchText(share).toLocaleLowerCase().includes(needle)))
        .sort(compareShares);
}

/**
 * Compare supplied saved balances numerically for requested ascending/descending amount order, otherwise by displayed name.
 * Equal/non-differing balances use locale-aware case-insensitive payer or pool name as tie-breaker.
 * The comparator changes no amount/status and makes no inference about who paid or what
 * new allocation should be calculated.
 */
function compareShares(left: Share, right: Share): number {
    const difference = Number(left.amount) - Number(right.amount);

    // Sort balances only when they differ, then retain the name rule for
    // both equal balances and the explicit alphabetical ordering option.
    if (difference && sort.value === 'amount-desc') return -difference;
    if (difference && sort.value === 'amount-asc') return difference;
    return (props.admin ? left.payerName : left.poolName).localeCompare(
        props.admin ? right.payerName : right.poolName, locale.value, {sensitivity: 'base'});
}

/**
 * Build plain searchable text from this audience's admitted saved context and calculation notes.
 * Organizer rows include payer/covered names; participant rows include pool name and its
 * admitted description. No additional roster/participant lookup or cross-audience data is
 * introduced, and the resulting string never becomes markup or a financial input.
 */
function shareSearchText(share: Share): string {

    // Organizer search includes applied covered names; personal search includes
    // its admitted pool description. Both retain saved calculation notes.
    const terms = props.admin ? [share.payerName, ...share.coveredNames]
        : [share.poolName, poolDescriptions.value.get(share.poolId) ?? ''];
    return [...terms, ...share.notes].join(' ');
}

/**
 * Translate due/refund filter labels and use the settled filter label for the remaining supported status.
 * This is local filter wording, distinct from each row's actual server-supplied statusLabel.
 * It changes no saved state, infers no payment confirmation and performs no status validation
 * or command admission.
 */
function statusLabel(status: string): string {
    return status === 'due' ? messages.value.t('finance.due') : status === 'refund'
        ? messages.value.t('finance.refund') : messages.value.t('finance.settledFilter');
}
</script>

<template>

    <!-- Personal shares retain the heading outside the ledger border.
         Organizer exports and payer count remain associated with their table. -->
    <h6 v-if="shares.length && !admin" class="mt-3">{{ messages.t('finance.yourPoolShares') }}</h6>
    <section
        v-if="shares.length"
        class="share-ledger border border-secondary-subtle rounded-3 p-3"
        :class="{'mt-3': admin}"
        data-finance-shares
    >

        <!-- The parent supplies only admitted actions for these saved rows;
             this shared heading owns their responsive association with the ledger. -->
        <div v-if="admin" class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3" data-finance-shares-heading>
            <h3 class="fs-6 mb-0">
                {{ messages.t('finance.calculatedShares') }}
                <span v-if="admin" class="badge bg-secondary ms-2" data-finance-payer-count>{{ messages.t('finance.payersCount', {count: shares.length}) }}</span>
            </h3>
            <div v-if="$slots.actions" class="frontend-action-row"><slot name="actions" /></div>
        </div>
        <p v-if="admin" class="text-secondary small">{{ messages.t('finance.statusDescribesPayer') }}</p>
        <StatusNotice v-if="refreshNotice" placement="notification" transient :renewal="refreshNotice" @dismiss="refreshNotice = 0">
            {{ messages.t('finance.theCurrentFiltersAndOrderingHaveBeenApplied') }}
        </StatusNotice>
        <div class="share-ledger-controls d-flex flex-wrap gap-2 mb-3">
            <FormField
                :id="`${id}-search`"
                v-model="search"
                type="search"
                class="mb-0 finance-filter-search"
                label-class="visually-hidden"
                control-class="form-control-sm"
                :label="messages.t('finance.searchShares')"
                :placeholder="messages.t(admin ? 'finance.searchPayersOrCalculationNotes' : 'finance.searchPoolsOrCalculationNotes')"
                :disabled="disabled || !!pendingShareId"
            />
            <label class="visually-hidden" :for="`${id}-status`">{{ messages.t('finance.filterShareStatus') }}</label>
            <select :id="`${id}-status`" v-model="status" class="form-select form-select-sm text-bg-dark" :disabled="disabled || !!pendingShareId">
                <option value="">{{ messages.t('finance.allStatuses') }}</option>
                <option v-for="value in financeShareStatuses" :key="value" :value="value">{{ statusLabel(value) }}</option>
            </select>
            <label class="visually-hidden" :for="`${id}-sort`">{{ messages.t(admin ? 'finance.sortShares' : 'finance.sortPools') }}</label>
            <select :id="`${id}-sort`" v-model="sort" class="form-select form-select-sm text-bg-dark" :disabled="disabled || !!pendingShareId">
                <option value="name">{{ messages.t(admin ? 'finance.payerAZ' : 'finance.poolAZ') }}</option>
                <option value="amount-desc">{{ messages.t('finance.amountHighToLow') }}</option>
                <option value="amount-asc">{{ messages.t('finance.amountLowToHigh') }}</option>
            </select>
            <label class="visually-hidden" :for="`${id}-size`">{{ messages.t('finance.sharesPerPage') }}</label>
            <select :id="`${id}-size`" v-model="size" class="form-select form-select-sm text-bg-dark" :disabled="disabled || !!pendingShareId">
                <option v-for="value in [25, 50, 100]" :key="value" :value="value">
                    {{ messages.t('finance.pageSizeOption', {count: value}) }}
                </option>
            </select>
        </div>
        <div class="table-responsive share-ledger-table">
            <table class="table table-dark table-hover align-middle mb-0">
                <caption v-if="admin" class="visually-hidden">{{ messages.t('finance.calculatedPayerSharesAndSettlementStatus') }}</caption>
                <thead>
                    <tr>
                        <th scope="col">{{ messages.t(admin ? 'finance.payer' : 'finance.pool') }}</th>
                        <th scope="col">{{ messages.t('finance.original') }}</th>
                        <th scope="col">{{ messages.t('finance.status') }}</th>
                        <th v-if="!readOnly" scope="col">{{ messages.t('finance.calculationDetails') }}</th>
                        <th v-if="admin && settlement && !readOnly" scope="col">{{ messages.t('finance.settlement') }}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="share in visible" :key="share.id" :data-finance-share="share.id">
                        <td :data-label="messages.t(admin ? 'finance.payer' : 'finance.pool')">
                            <strong class="d-block">{{ admin ? share.payerName : share.poolName }}</strong>

                            <!-- Organizer context warns once for the saved pool;
                                 personal ledgers retain their per-pool stale label. -->
                            <small v-if="!admin && share.needsRecalculation" class="text-warning d-block">
                                {{ messages.t('finance.recalculationRequired') }}
                            </small>
                            <small v-if="admin" class="text-secondary">
                                {{ !share.coverageKnown ? messages.t('finance.coverageInSavedNotes') : share.coveredNames.length ? share.coveredNames.join(', ') : messages.t('finance.ownShare') }}
                            </small>
                        </td>
                        <td :data-label="messages.t('finance.original')">
                            <strong class="fs-5">{{ financeMoney(share.amount, locale) }}</strong>
                            <small class="d-block text-secondary">{{ share.caption }}</small>
                        </td>
                        <td :data-label="messages.t('finance.status')">
                            <span
                                class="badge"
                                :class="share.status === 'settled' ? 'bg-success' : share.status === 'refund' ? 'bg-info text-dark' : 'bg-warning text-dark'"
                            >
                                {{ share.statusLabel }}
                            </span>
                            <small v-if="share.settledShareNotice" class="text-warning d-block mt-1">
                                {{ share.settledShareNotice.label }}
                            </small>
                        </td>
                        <td v-if="!readOnly" :data-label="messages.t('finance.calculationDetails')">
                            <ActionButton
                                variant="outline-light"
                                class="btn-sm"
                                :disabled="disabled || !!pendingShareId"
                                :aria-label="admin ? messages.t('finance.viewBreakdownFor', {payerName: share.payerName}) : messages.t('finance.viewBreakdownForPool', {poolName: share.poolName})"
                                @click="emit('inspect', share)"
                            >
                                <i class="bi bi-calculator me-1" aria-hidden="true"></i>
                                {{ messages.t('finance.viewBreakdown') }}
                            </ActionButton>
                        </td>
                        <td v-if="admin && settlement && !readOnly" :data-label="messages.t('finance.settlement')"
                            :class="Number(share.amount) === 0 ? 'd-none d-lg-table-cell' : undefined">

                            <!-- Stable keyed rows retain their compact control while
                                 the shared dialog command owns pending and recovery. -->
                            <ActionButton v-if="Number(share.amount) !== 0" variant="outline-light" class="btn-sm"
                                :disabled="disabled || !!pendingShareId"
                                :aria-label="`${messages.t(financeSettlementMessages(share).action)} · ${share.payerName}`"
                                :data-finance-settle="share.id" :aria-busy="pendingShareId === share.id" @click="settle(share)">
                                <span class="d-inline-block me-1" style="width: 1em" aria-hidden="true">
                                    <span v-if="pendingShareId === share.id" class="spinner-border spinner-border-sm" style="width: .875em; height: .875em" data-finance-settlement-pending></span>
                                    <i v-else class="bi" :class="share.isPaid ? 'bi-arrow-counterclockwise' : 'bi-check2-circle'"></i>
                                </span>
                                {{ messages.t(financeSettlementMessages(share).action) }}
                            </ActionButton>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
        <p v-if="!visible.length" class="text-secondary small mb-0 py-3 text-center">{{ messages.t('finance.noSharesMatchTheseFilters') }}</p>
        <FinanceLedgerFooter
            :page="page"
            :size="size"
            :total="filtered.length"
            :pages="pages"
            :disabled="disabled || !!pendingShareId"
            :refresh-needed="refreshNeeded"
            :pending="refreshing"
            @previous="changePage(-1)"
            @next="changePage(1)"
            @refresh="refreshDisplay"
        />
    </section>
</template>
