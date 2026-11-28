<script setup lang="ts">

/**
 * Composes Event Finance's separately admitted participant or organizer projection, saved ledgers and feature dialogs.
 * The Event parent supplies audience/enabled lifetime; useEventSection owns current Finance data under
 * actor/Event/intent/locale keys. Same-audience locale transitions may retain mounted drafts, while
 * source/actor/denial retirement releases private selections and locale aliases. Each pool editor
 * retains its own form/command, with a shared draft registry informing calculation review. This
 * section keeps disclosure/read-selection identity and explicit frozen settlement/retraction intent,
 * without recomputing financial allocations. Saved shares, current inputs, pending takeovers and
 * recorded transfers remain distinct. Feature/server owners retain validation, authority, arithmetic
 * and persistence; section refresh updates saved delivery rather than replaying any financial command.
 */



import type {FinancePoolContract, NormalizedPermissionReviewInvoiceRemedyContract} from '../../../types/shared/ApiSchemas';
import type {FinanceSectionProps, FinanceSectionBreakdownRefresh, FinanceSectionEditorPoolIdKind, FinanceSectionReviewInvoiceAction, FinanceInvoice as Invoice, FinanceShare as Share} from '../../../types/browser/FrontendFinanceReviewTypes';
import type {PermissionFinanceReviewSaved} from '../../../types/browser/FrontendPermissionTypes';
import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';

import {computed, ref, useId, watch} from 'vue';
import {sameUuid} from '../../../common/lib/uuid';
import {useActionState, useFrontend} from '../../app/context';
import {eventKeys} from '../../app/queries/queryKeys';
import {evictQueryFamilies} from '../../app/queries/queryCache';
import {isReadDenial} from '../../app/transport/transport';
import {useCommand} from '../../composables/commands/command';
import {useEventSection} from '../event/reading/useEventSection';
import {useFinanceApi} from './api';
import {provideFinanceDrafts} from './pools/drafts';
import {financeMoney} from './presentation/presentation';
import FinanceBreakdown from './settlement/FinanceBreakdown.vue';
import FinanceCoverage from './settlement/FinanceCoverage.vue';
import FinanceHistory from './invoices/FinanceHistory.vue';
import FinanceShares from './settlement/FinanceShares.vue';
import FinanceSubmission from './invoices/FinanceSubmission.vue';
import FinanceTotals from './settlement/FinanceTotals.vue';
import FinancePoolActions from './pools/FinancePoolActions.vue';
import FinancePoolEditor from './pools/FinancePoolEditor.vue';
import FinanceOrganizerInvoice from './invoices/FinanceOrganizerInvoice.vue';
import FinanceInvoiceReview from './invoices/FinanceInvoiceReview.vue';
import FinanceAssignments from './pools/FinanceAssignments.vue';
import FinanceAdjustments from './pools/FinanceAdjustments.vue';
import FinanceTakeovers from './pools/FinanceTakeovers.vue';
import FinancePoolOutputs from './settlement/FinancePoolOutputs.vue';
import FinanceSettlement from './settlement/FinanceSettlement.vue';
import ActionButton from '../../components/feedback/ActionButton.vue';
import AppAccordionButton from '../../components/navigation/AppAccordionButton.vue';
import AppDialog from '../../components/navigation/AppDialog.vue';
import CommandFeedback from '../../components/feedback/CommandFeedback.vue';
import LoadingSkeleton from '../../components/feedback/LoadingSkeleton.vue';
import StatusNotice from '../../components/feedback/StatusNotice.vue';
import RefreshButton from '../../components/feedback/RefreshButton.vue';

// Event admission enables this independent private projection. Participant and
// organizer reads never share a representation, even for an actor with both roles.
const props = defineProps<FinanceSectionProps>();
const context = useFrontend();
const {messages, locale} = context;
const api = useFinanceApi(context);
const hasPendingEdits = provideFinanceDrafts();
const id = useId();
const open = ref(props.admin);
const submissionOpen = ref(false);
const openPools = ref(new Set<string>());

// Retain only mounted disclosure nodes so an explicit History intent can reveal
// its existing ledger without copying query data or controlling ordinary clicks.
const invoiceHistories = new Map<string, HTMLDetailsElement>();
const selectedShareId = ref<string | null>(null);
const breakdown = ref<FinanceSectionBreakdownRefresh | null>(null);
const retraction = ref<Invoice | null>(null);
let remedySaved: PermissionFinanceReviewSaved | undefined;
const creating = ref(false);
const editor = ref<FinanceSectionEditorPoolIdKind | null>(null);
const review = ref<FinanceSectionReviewInvoiceAction | null>(null);
const settlement = ref<Share | null>(null);
const settlementPending = ref(false);
const refreshVersion = ref(0);

// One shared section read serves all ledgers. Retain only its initiating display
// key so a neighboring Refresh/Close button cannot claim the user's focus.
const refreshingControl = ref<string | null>(null);
const key = computed(() => [...eventKeys.finance(context.session.value?.context, props.eventId, props.admin), locale.value]);
const section = useEventSection(key, readFinance, computed(() => props.enabled), computed(() => props.admin || open.value), retainLocaleSnapshot);
const selection = computed(() => section.data.value?.shares.find(share => share.id === selectedShareId.value) ?? null);
const command = useCommand(section.refresh, false, {dirty: () => false, unknownMessage: 'draft.leaveUnknown'});
const refreshAction = useActionState({eligible: () => section.readAction.isAvailable(),
    blocked: () => command.recoveryAction.disabled.value || refreshingControl.value !== null,
    pending: () => refreshingControl.value === 'section'
        || (refreshingControl.value === null && (section.query.isFetching.value || command.recovering.value))});
const available = useActionState({eligible: () => props.enabled && section.current.value,
    blocked: () => command.action.disabled.value});
const organizerProfileUnavailable = computed(() => props.admin && section.current.value && !context.session.value?.activeProfile
    ? messages.value.t('common.actorPrerequisite.profile') : undefined);
watch([() => props.eventId, () => props.admin, context.epoch, () => context.session.value?.context], retireLocalState);
watch(section.denied, value => {if (value) retireLocalState();});
watch(section.query.error, retireDeniedFinance, {flush: 'sync'});
watch(section.data, retireMissingSelection);

/**
 * Read this Event's current participant/organizer Finance projection using supplied captured scope and section signal.
 * Delegate to the existing audience-specific API rather than sharing its representation
 * with another role. The section/transport retain admission/cancellation and validation;
 * this GET neither calculates shares nor issues an invoice, payment or pool command.
 */
function readFinance(scope: Parameters<typeof api.read>[2], signal: AbortSignal) {
    return api.read(props.eventId, props.admin, scope, signal);
}

/**
 * Determine whether previous/current Finance query keys differ only at their final locale segment.
 * Require identical length and every source/actor/Event/intent segment before allowing
 * shared read retention. Cache registration remains independently checked by the section
 * owner; this predicate admits no cross-audience or replacement-actor projection.
 */
function retainLocaleSnapshot(previousKey: readonly unknown[], currentKey: readonly unknown[]): boolean {

    // Only the final locale segment may differ. No data crosses a source/actor
    // boundary, and the shared read owner separately checks cache registration.
    return previousKey.length === currentKey.length
        && previousKey.slice(0, -1).every((part, index) => part === currentKey[index]);
}

/**
 * Retire every cached locale of this private Finance audience after a validated read denial.
 * Evict the actor/Event/intent family while preserving the producing observer's explicit
 * error/recovery surface. Ordinary failures retain their data/read owners; localized
 * aliases cannot revive a withdrawn grant and no saved financial data is deleted.
 */
function retireDeniedFinance(failure: Error | null): void {
    if (!isReadDenial(failure)) return;

    // Localized aliases cannot restore an earlier grant after a language switch.
    void evictQueryFamilies(context.queryClient,
        [eventKeys.finance(context.session.value?.context, props.eventId, props.admin)], 'all', key.value);
}

/**
 * Release private selection, captured dialog intents and disclosure-node references on actual source/actor retirement.
 * Clear section-local opening/pending presentation without copying a replacement saved
 * projection. Normal saved-data refresh retains disclosure and independent child drafts;
 * this reset sends no financial command and proves no rollback of pending/unknown work.
 */
function retireLocalState(): void {
    selectedShareId.value = null; retraction.value = null; openPools.value = new Set();
    remedySaved = undefined;
    invoiceHistories.clear();
    submissionOpen.value = false;
    creating.value = false; editor.value = null; review.value = null;
    settlement.value = null; settlementPending.value = false;
}

/**
 * Release a selected breakdown ID absent from current saved shares and a retraction whose invoice lost eligibility.
 * A surviving read-only selection resolves fresh values from current data; retraction
 * keeps its captured values/revision until no longer retractable. Other feature dialogs
 * retain their own current-row validation rather than being retargeted by this watcher.
 */
function retireMissingSelection(): void {

    // A retraction review deliberately keeps its captured values/revision until
    // its source loses eligibility, rather than adopting a newer reviewed draft.
    if (selectedShareId.value && !selection.value) selectedShareId.value = null;
    if (retraction.value && !section.data.value?.invoices.some(invoice => invoice.id === retraction.value?.id && invoice.canRetract)) {
        retraction.value = null;
        remedySaved = undefined;
    }
}

/**
 * Toggle the supplied pool ID in this section's local disclosure Set.
 * Publish a copied Set so Vue tracks the changed opening without modifying a saved pool
 * or selecting another editor. Disclosure affects presentation only and supplies no
 * pool management, invoice or settlement authority.
 */
function togglePool(poolId: string): void {
    const next = new Set(openPools.value);
    if (next.has(poolId)) next.delete(poolId); else next.add(poolId);
    openPools.value = next;
}

/**
 * Select current admitted invoices whose saved pool ID matches the supplied pool.
 * Return existing row references or an empty collection before data is available.
 * This groups editor/history inputs without deriving review status, duplicating saved
 * rows or fetching another audience's invoices.
 */
function invoicesForPool(poolId: string): Invoice[] {
    return section.data.value?.invoices.filter(invoice => invoice.poolId === poolId) ?? [];
}

/**
 * Select this pool's currently admitted saved shares for ledger, context and output presentation.
 * Return existing row references without recomputing allocations or payment balances.
 * The saved projection remains section-owned, and grouping grants no authority to
 * settle, recalculate or inspect another participant's private accounting.
 */
function sharesForPool(poolId: string): Share[] {
    return section.data.value?.shares.filter(share => share.poolId === poolId) ?? [];
}

/**
 * Detect previous settlement context from the supplied pool's actual saved-summary metric membership.
 * Use presence of paymentCreditAmount rather than a net balance guess, preserving
 * opposite credits whose total is zero. This matches shared saved-column presentation
 * and neither derives payments nor changes recorded transfers.
 */
function hasPreviousSettlement(pool: FinancePoolContract): boolean {

    // The domain summary retains this key when any saved payer has nonzero
    // rounded prior credit, including opposite credits whose total is zero.
    // That is the share-column condition; its net amount is irrelevant.
    return pool.summary?.saved.some(metric => metric.key === 'paymentCreditAmount') ?? false;
}

/**
 * Choose the existing default invoice-history disclosure for the supplied saved pool.
 * Nonclosed pools open history; closed pools prioritize shares unless a current invoice
 * still needs review. The mounted native details element retains ordinary reader
 * interaction, and this predicate changes no invoice status or saved pool state.
 */
function invoiceHistoryOpen(pool: FinancePoolContract): boolean {

    // Closed pools prioritize saved shares unless an invoice still needs review.
    return pool.status !== 'CLOSED' || invoicesForPool(pool.id).some(invoice => invoice.status === 'NEW');
}

/**
 * Describe the supplied pool's complete admitted invoice count and any NEW-review count before disclosure.
 * Use the existing localized caption variants independently of ledger search/pagination.
 * The caption performs no approval decision, financial total calculation or request
 * and cannot make a closed pool's folded pending review disappear from its wording.
 */
function invoiceHistoryCaption(poolId: string): string {
    const invoices = invoicesForPool(poolId);
    const awaitingReview = invoices.filter(invoice => invoice.status === 'NEW').length;

    // A pending review stays explicit even when the closed-pool ledger is folded.
    return awaitingReview
        ? messages.value.t('finance.invoiceCaptionAwaitingReview', {count: invoices.length, awaitingReview})
        : messages.value.t('finance.invoiceCaption', {count: invoices.length});
}

/**
 * Retain only the supplied pool's currently mounted native details node from Vue's ref callback.
 * Store an actual HTMLDetailsElement or remove its reference when released. No saved
 * invoice data or reader choice is copied, and a retired node cannot remain a later
 * explicit History target after its pool surface unmounts.
 */
function rememberInvoiceHistory(poolId: string, element: unknown): void {

    // Vue releases each ref on removal; these nodes never outlive their ledger.
    if (element instanceof HTMLDetailsElement) invoiceHistories.set(poolId, element);
    else invoiceHistories.delete(poolId);
}

/**
 * Open the supplied admitted pool's existing disclosure and invoice-history details after explicit History intent.
 * Add the pool opening and set its currently retained native node open when present.
 * This reveals the existing mounted ledger without refreshing data, copying invoices
 * or changing saved review state or another reader-selected disclosure.
 */
function revealPoolHistory(poolId: string): void {
    openPools.value.add(poolId);

    // Open the same DOM disclosure; ordinary reads and clicks retain its choice.
    const disclosure = invoiceHistories.get(poolId);
    if (disclosure) disclosure.open = true;
}

/**
 * Select the supplied admitted share ID for read-only breakdown only while section actions are available.
 * The computed selection resolves its current saved row and the child owns lazy
 * breakdown read/recovery. No amount is captured as a second live balance store and
 * this intent sends no settlement or recalculation command.
 */
function inspect(share: Share): void { if (available.isAvailable()) selectedShareId.value = share.id; }

/**
 * Open organizer settlement review from a currently admitted nonzero signed saved share.
 * Require organizer/section admission and no existing settlement pending marker, then
 * clone the reviewed row so later saved reads cannot retarget its intent. The child
 * and server retain current evidence, amount/marker confirmation and actual transfer authority.
 */
function beginSettlement(share: Share): void {
    if (!props.admin || !available.isAvailable() || settlementPending.value || Number(share.amount) === 0) return;

    // The organizer projection requires its independent management grant. The
    // command repeats authorization on the server against the captured share ID.
    settlement.value = {...share};
}

/**
 * Release this section's captured settlement selection and its local pending presentation after child close intent.
 * The settlement component owns departure/command guards before emitting that intent.
 * This callback sends no payment write or rollback and does not acknowledge an unrelated
 * financial receipt or change the saved share balance.
 */
function closeSettlement(): void {settlement.value = null; settlementPending.value = false;}

/**
 * Capture a participant's own admitted retractable invoice for explicit retraction review.
 * Require current section action admission and participant audience, then clone its
 * saved identity/values/revision. Opening dispatches no write; later current eligibility
 * and server comparison remain mandatory before persistence.
 */
function beginRetraction(invoice: Invoice): void {
    if (!available.isAvailable() || props.admin || !invoice.canRetract) return;
    remedySaved = undefined;
    retraction.value = {...invoice};
}

/**
 * Select the supplied admitted organizer invoice/action for the shared review component's frozen opening capture.
 * Require organizer/current section admission and retain the selected reference rather
 * than editing Query data. The mounted review owns exact revision/intent and current-
 * row validation through later saved reads; opening itself approves or rejects nothing.
 */
function beginReview(invoice: Invoice, action: FinanceSectionReviewInvoiceAction['action']): void {
    if (!props.admin || !available.isAvailable() || (action === 'revise' || action === 'reject') && organizerProfileUnavailable.value) return;

    // Keep only the selected reference here. The mounted review freezes its
    // evidence/revision once and owns that capture through later saved reads.
    review.value = {invoice, action};
}

/**
 * Open the supplied organizer pool editor kind only while current section actions are available.
 * Retain pool/kind selection, leaving each mounted editor's lexical draft/command owner
 * independent of sibling dialogs. Selecting an editor grants no new backend method
 * authority and performs no settings, allocation or invoice write.
 */
function editPool(poolId: string, kind: FinanceSectionEditorPoolIdKind['kind']): void {
    if (props.admin && available.isAvailable() && (kind !== 'expense' || !organizerProfileUnavailable.value)) {
        editor.value = {poolId, kind};
    }
}

/**
 * Open organizer takeover editing for the supplied pool and exact payer shortcut when locally admitted.
 * Retain those identities as dialog intent; the takeover owner validates current choices
 * and saved-input recovery before adopting another payer. This callback changes no
 * coverage mapping, applied share or recorded payment.
 */
function editCoverage(poolId: string, payerId: string): void {
    if (props.admin && available.isAvailable()) editor.value = {poolId, kind: 'takeovers', payerId};
}

/**
 * Release retraction display only when this section command is neither pending nor recovering.
 * The shared receipt remains rendered outside the closed dialog if its outcome still
 * needs recovery. This local close neither repeats retraction nor treats unknown
 * delivery as nonpersistence or changes another invoice's state.
 */
function closeRetraction(): void {
    if (command.pending.value || command.recovering.value) return;
    remedySaved = undefined;
    retraction.value = null;
}

/**
 * Retract the captured participant invoice only with current section admission and participant audience.
 * Use its captured pool/invoice revision in this Event section through one existing shared command.
 * Confirmed persistence releases the review; failure or uncertainty retains its intent
 * and no subsequent saved read can substitute another invoice or replay the write.
 */
async function retract(): Promise<void> {
    const invoice = retraction.value;
    if (!invoice || !available.isAvailable() || props.admin) return;
    const onSaved = remedySaved;

    // Preserve the review's identity/revision until the operation settles.
    const result = await command.run(scope => api.retract(props.eventId, invoice.poolId, invoice.id, invoice.revision, scope),
        true, false, {success: 'finance.invoiceRetracted'});
    if (result) {
        closeRetraction();
        onSaved?.();
    }
}

/**
 * Open the shared final Close gate for the supplied admitted participant-history invoice when its canClose flag permits.
 * Retain its selected row/action without dispatching a command. The shared review
 * owns capture, current comparison and participant-specific API operation; this gate
 * never silently adopts organizer authority or treats cancellation as completion.
 */
function closeInvoice(invoice: Invoice): void {
    if (!available.isAvailable() || props.admin || !invoice.canClose) return;

    // Opening or canceling the gate does not dispatch. The shared review owner
    // selects api.close and retains its own pending/unknown recovery lifetime.
    remedySaved = undefined;
    review.value = {invoice, action: 'close'};
}

/** Resolve an exact remedy from the mounted participant's current native Finance projection. */
function financeRemedyInvoice(option: NormalizedPermissionReviewInvoiceRemedyContract): Invoice | undefined {
    if (props.admin || !section.current.value || option.resource.resourceType !== 'event'
        || !sameUuid(option.resource.resourceId, props.eventId)) return;
    const finance = section.data.value;
    if (!finance?.pools.some(pool => sameUuid(pool.id, option.poolId))) return;
    const invoice = finance.invoices.find(row => row.id === option.invoiceId && sameUuid(row.poolId, option.poolId));
    return (option.operation === 'invoice-retract' ? invoice?.canRetract : invoice?.canClose) ? invoice : undefined;
}

function canOpenFinanceReview(option: NormalizedPermissionReviewInvoiceRemedyContract): boolean {
    return financeRemedyInvoice(option) !== undefined;
}

/** Hand off only to the existing confirmation for this exact eligible row, without submitting it. */
function openFinanceReview(option: NormalizedPermissionReviewInvoiceRemedyContract, scope: FrontendRequestScope, onSaved: PermissionFinanceReviewSaved): void {
    if (!context.isCurrent(scope, true) || !available.isAvailable() || retraction.value || review.value) return;
    const invoice = financeRemedyInvoice(option);
    if (!invoice) return;
    if (option.operation === 'invoice-retract') beginRetraction(invoice);
    else closeInvoice(invoice);
    remedySaved = onSaved;
}

/** Refresh the initiating Access review after native Close confirms, even if the Finance read failed. */
function invoiceReviewConfirmed(): void {
    const onSaved = remedySaved;
    remedySaved = undefined;
    onSaved?.();
}

function retireInvoiceReview(): void {
    remedySaved = undefined;
    review.value = null;
}

defineExpose({canOpenFinanceReview, openFinanceReview});

/**
 * Refresh saved Finance delivery for the supplied deliberate initiating surface when the shared read action permits.
 * Retain only its display key through protected command reconciliation and release
 * that marker in finally. The read/command owners preserve actor authority and
 * confirmed/unknown distinctions, so sibling controls cannot claim its pending focus.
 */
async function refresh(source = 'section'): Promise<void> {
    if (!refreshAction.isAvailable()) return;

    // Keep only this display key; the existing read/command owners still capture
    // actor authority and distinguish confirmed saves from uncertain writes.
    refreshingControl.value = source;
    try {
        await command.reconcileSafely(readSavedLedgers);
    } finally { refreshingControl.value = null; }
}

/**
 * Refresh the section's one audience projection, then reapply explicit ledger presentation and any visible breakdown read.
 * Increment display refresh version only after the section read succeeds, leaving
 * unselected breakdowns lazy. Routine command refresh uses its narrower existing
 * path; this operation replays no settlement, invoice or pool command.
 */
async function readSavedLedgers(): Promise<void> {
    await section.refresh();

    // Explicit Refresh adopts current ledger ordering/status filters. Routine
    // command reads leave the action row in its original position.
    refreshVersion.value++;
    await breakdown.value?.refresh();
}

/**
 * Reveal the participant's existing submission/history accordion after an explicit child History intent.
 * Keep the same mounted form/ledger and their independent draft/receipt lifetimes.
 * This presentation change performs no invoice read or write by itself and supplies
 * no submission, retraction or settlement permission.
 */
function revealHistory(): void { submissionOpen.value = true; }
</script>

<template>
    <section v-if="enabled" class="mb-3" :class="admin ? undefined : 'accordion accordion-dark'" data-finance-section>
        <div v-if="!retraction">
            <CommandFeedback
                :feedback="command.feedback"
                part="uncertain"
                :action="{state: refreshAction, label: messages.t('common.refresh')}"
                @action="refresh()"
            />
        </div>
        <div :class="admin ? 'card bg-dark text-white border-secondary-subtle' : 'accordion-item bg-dark text-white border-secondary-subtle'">

            <!-- Organizer management is a persistent dashboard card.
                 Its existing creation/read owners share this header. -->
            <div v-if="admin" class="card-header py-2 d-flex flex-wrap align-items-center justify-content-between gap-2" data-finance-management-header>
                <div class="d-flex align-items-center gap-2">
                    <i class="bi bi-receipt" aria-hidden="true"></i>
                    <span>{{ messages.t('finance.invoicePools') }}</span>
                </div>
                <div class="frontend-action-row justify-content-end">
                    <RefreshButton :state="refreshAction" @refresh="refresh()" />
                    <ActionButton variant="primary" class="btn-sm" :state="available" @click="creating = true">
                        <i class="bi bi-plus-circle me-1" aria-hidden="true"></i>{{ messages.t('finance.createPool') }}
                    </ActionButton>
                </div>
            </div>
            <h2 v-else class="accordion-header frontend-accordion-heading d-flex align-items-center">
                <AppAccordionButton class="text-white" :expanded="open" :controls="`${id}-finance`" @click="open = !open">
                    <i class="bi bi-cash-coin me-2" aria-hidden="true"></i>
                    {{ messages.t('finance.invoicePoolsAndPayments') }}
                </AppAccordionButton>
                <RefreshButton class="mx-2" :state="refreshAction" @refresh="refresh()" />
            </h2>
            <div v-show="admin || open" :id="`${id}-finance`" :class="admin ? 'card-body' : 'accordion-collapse'">
                <div :class="admin ? undefined : 'accordion-body'">
                    <LoadingSkeleton v-if="section.loading.value" variant="table" :columns="4" :rows="3" />
                    <StatusNotice
                        v-if="section.query.error.value"
                        :read-error="section.query.error.value"
                        kind="warning"
                        :retry-at="section.retryAt.value"
                        :last-updated-at="section.updatedAt.value"
                        :action="{state: refreshAction, label: messages.t('common.refresh')}"
                        @action="refresh()"
                    >
                        {{ section.failure.value }}
                    </StatusNotice>
                    <template v-if="section.data.value">
                        <template v-if="admin">
                            <FinancePoolEditor
                                :event-id="eventId" :participants="section.data.value.participants ?? []" :pools="section.data.value.pools"
                                :open="creating" :active="available.available.value" :refresh="section.refresh"
                                @close="creating = false"
                            />
                            <p v-if="section.data.value.pools.length" class="text-secondary small mb-3">
                                {{ messages.t('finance.openAPoolToReviewInvoicesAndSettlementUse') }}
                            </p>
                            <p v-else class="text-secondary mb-0">{{ messages.t('finance.noInvoicePoolsCreatedYet') }}</p>
                            <div class="accordion accordion-dark">
                                <section
                                    v-for="pool in section.data.value.pools"
                                    :key="pool.id"
                                    class="accordion-item bg-dark text-white border-secondary-subtle invoice-pool"
                                    :data-finance-pool="pool.id"
                                >
                                    <h3 class="accordion-header">
                                        <AppAccordionButton
                                            class="text-white"
                                            :expanded="openPools.has(pool.id)"
                                            :controls="`${id}-pool-${pool.id}`"
                                            @click="togglePool(pool.id)"
                                        >
                                            <span
                                                class="pool-header-summary d-flex align-items-center w-100 justify-content-between flex-wrap gap-3"
                                            >
                                                <span class="d-flex flex-column flex-grow-1">
                                                    <span class="d-flex align-items-center flex-wrap gap-2">
                                                        <strong>{{ pool.name }}</strong>
                                                        <span v-if="pool.isDefault" class="badge bg-primary text-dark">
                                                            {{ messages.t('finance.default') }}
                                                        </span>
                                                        <span v-if="pool.needsRecalculation" class="badge bg-warning text-dark" data-finance-recalculation>
                                                            {{ messages.t('finance.recalculationRequired') }}
                                                        </span>
                                                        <span
                                                            v-if="pool.hasPendingTakeovers"
                                                            class="badge bg-warning text-dark"
                                                        >
                                                            {{ messages.t('finance.takeoverChangesPendingIndicator') }}
                                                        </span>
                                                    </span>
                                                    <small class="text-secondary">
                                                        {{ pool.description || messages.t('finance.sharedEventCosts') }}
                                                    </small>
                                                </span>
                                                <span class="d-flex flex-wrap align-items-center gap-3 me-2">
                                                    <span
                                                        v-for="metric in pool.summary?.primary.filter(metric => ['totalAmount', 'outstandingAmount', 'creditAmount'].includes(metric.key))"
                                                        :key="metric.key"
                                                        class="text-end"
                                                    >
                                                        <small class="text-secondary d-block">{{ metric.label }}</small>
                                                        <strong>{{ financeMoney(metric.amount, locale) }}</strong>
                                                    </span>
                                                    <span class="badge bg-info text-dark">
                                                        {{ messages.t(pool.status === 'OPEN' ? 'finance.openForInvoices' : pool.status === 'ORGANIZER_ONLY' ? 'finance.organizerInvoicesOnly' : 'finance.closed') }}
                                                    </span>
                                                </span>
                                            </span>
                                        </AppAccordionButton>
                                    </h3>
                                    <div
                                        v-show="openPools.has(pool.id)"
                                        :id="`${id}-pool-${pool.id}`"
                                        class="accordion-collapse"
                                    >
                                        <div class="accordion-body">

                                            <!-- This persistent saved-state warning is independent of
                                                 transient command receipts and their shared host. -->
                                            <StatusNotice v-if="pool.needsRecalculation" kind="warning">
                                                <strong>{{ messages.t('finance.recalculationRequired2') }}</strong>{{ messages.t('finance.savedChangesHaveNotBeenAppliedToTheShares') }}
                                            </StatusNotice>
                                            <FinancePoolActions :event-id="eventId" :pool="pool"
                                                                :active="available.available.value" :refresh="section.refresh"
                                                                :expense-unavailable="organizerProfileUnavailable"
                                                                @edit="kind => editPool(pool.id, kind)" />

                                            <!-- Each editor retains its own mounted
                                                 draft through sibling saves and reads. -->
                                            <FinancePoolEditor :event-id="eventId" :pool="pool" :participants="section.data.value.participants ?? []"
                                                               :open="editor?.poolId === pool.id && editor.kind === 'settings'"
                                                               :active="available.available.value" :refresh="section.refresh" @close="editor = null" />
                                            <FinanceOrganizerInvoice :event-id="eventId" :pool="pool" :participants="section.data.value.participants ?? []"
                                                                      :invoices="invoicesForPool(pool.id)"
                                                                     :open="editor?.poolId === pool.id && editor.kind === 'expense'"
                                                                     :active="available.available.value && !organizerProfileUnavailable" :refresh="section.refresh"
                                                                      @history="revealPoolHistory(pool.id)" @close="editor = null" />
                                            <FinanceAssignments :event-id="eventId" :pool="pool" :participants="section.data.value.participants ?? []"
                                                                :open="editor?.poolId === pool.id && editor.kind === 'assignments'"
                                                                :active="available.available.value" :refresh="section.refresh" @close="editor = null" />
                                            <FinanceAdjustments :event-id="eventId" :pool="pool" :participants="section.data.value.participants ?? []"
                                                                :open="editor?.poolId === pool.id && editor.kind === 'adjustments'"
                                                                :active="available.available.value" :refresh="section.refresh" @close="editor = null" />
                                            <FinanceTakeovers :event-id="eventId" :pool="pool" :registration-id="section.data.value.registrationId" admin
                                                              :initial-payer-id="editor?.poolId === pool.id ? editor.payerId : undefined"
                                                              :open="editor?.poolId === pool.id && editor.kind === 'takeovers'"
                                                              :active="available.available.value" :refresh="section.refresh" @close="editor = null" />
                                            <FinanceTotals :pool="pool" />
                                            <section
                                                class="border border-secondary-subtle rounded-3 p-3 mt-3"
                                                data-finance-pool-coverage
                                            >
                                                <h4 class="fs-6 mb-2">{{ messages.t('finance.takeovers') }}</h4>
                                                <FinanceCoverage
                                                    :groups="pool.coverageGroups"
                                                    :known="pool.coverageKnown"
                                                    :needs-recalculation="pool.status !== 'CLOSED' && pool.needsRecalculation"
                                                    :editable="pool.status !== 'CLOSED'" :disabled="available.disabled.value"
                                                    @edit="payerId => editCoverage(pool.id, payerId)"
                                                    data-finance-coverage-kind="applied"
                                                />
                                                <template
                                                    v-if="pool.status === 'CLOSED' && (!pool.coverageKnown || pool.hasPendingTakeovers)"
                                                >
                                                    <h4 class="fs-6 mt-3 mb-2">
                                                        {{ messages.t(pool.coverageKnown ? 'finance.pendingTakeoverChanges' : 'finance.takeoversForNextCalculation') }}
                                                    </h4>
                                                    <StatusNotice v-if="pool.hasPendingTakeovers" kind="warning" data-pool-takeover-pending>
                                                        <strong class="d-block">{{ messages.t('finance.takeoverChangesPendingIndicator') }}</strong>
                                                        <small>{{ messages.t('finance.takeoverChangesPendingDescription') }}</small>
                                                    </StatusNotice>
                                                    <FinanceCoverage
                                                        :groups="pool.pendingCoverageGroups"
                                                        known
                                                        :needs-recalculation="pool.needsRecalculation"
                                                        editable :disabled="available.disabled.value"
                                                        @edit="payerId => editCoverage(pool.id, payerId)"
                                                        data-finance-coverage-kind="pending"
                                                    />
                                                </template>
                                            </section>

                                            <!-- Native details preserves the reader's open choice on
                                                 ordinary updates while keeping the ledger mounted. -->
                                            <details :ref="element => rememberInvoiceHistory(pool.id, element)" class="mt-3"
                                                     :open="invoiceHistoryOpen(pool)" data-finance-invoice-disclosure>
                                                <summary class="fw-semibold">{{ invoiceHistoryCaption(pool.id) }}</summary>
                                                <FinanceHistory
                                                    :invoices="invoicesForPool(pool.id)"
                                                    :event-id="eventId" :pool="pool" :refresh-saved="section.refresh"
                                                    :review-component="FinanceInvoiceReview"
                                                    admin
                                                    :disabled="refreshAction.disabled.value"
                                                    :retroactive-unavailable="organizerProfileUnavailable"
                                                    :refreshing="refreshingControl === 'history:' + pool.id"
                                                    @review="beginReview"
                                                    @refresh="refresh('history:' + pool.id)"
                                                />
                                            </details>

                                            <!-- Saved settlement context remains distinct from current
                                                 source costs and the calculation commands below it. -->
                                            <section v-if="pool.status === 'CLOSED'" class="mt-4" data-finance-settlement-context>
                                                <template v-if="sharesForPool(pool.id).length">
                                                    <h4 class="fs-6 mb-2">{{ messages.t('finance.sharesSettlement') }}</h4>
                                                    <p v-if="pool.needsRecalculation" class="text-warning small">
                                                        {{ messages.t('finance.recalculationRequiredTheseAreThePreviousCalculatedAmountsYou') }}
                                                    </p>
                                                    <p v-if="hasPreviousSettlement(pool)" class="text-secondary small">
                                                        {{ messages.t('finance.previouslySettledRecordsPaymentsReceivedPositiveOrRefundsPaid') }}
                                                    </p>
                                                </template>
                                                <p v-else class="text-secondary small">{{ messages.t('finance.noParticipantSharesWereGenerated') }}</p>
                                                <FinanceShares
                                                    :shares="sharesForPool(pool.id)"
                                                    admin
                                                    settlement
                                                    :pending-share-id="settlementPending ? settlement?.id : null"
                                                    :refresh-version="refreshVersion"
                                                    :refreshing="refreshingControl === 'shares:' + pool.id"
                                                    :disabled="available.disabled.value"
                                                    @inspect="inspect"
                                                    @settle="beginSettlement"
                                                    @refresh="refresh('shares:' + pool.id)"
                                                >

                                                    <!-- Downloads describe these saved shares, independently
                                                         of the update/calculation commands below them. -->
                                                    <template #actions>
                                                        <a class="btn btn-outline-light btn-sm"
                                                           :href="`/event/${eventId}/export/invoice-pools/${pool.id}/shares`"
                                                           :aria-label="messages.t('finance.exportNamedSharesPdfWithExample', {poolName: pool.name})" download>
                                                            <i class="bi bi-file-earmark-pdf me-1" aria-hidden="true"></i>{{ messages.t('finance.exportPdfWithExample') }}
                                                        </a>
                                                        <a class="btn btn-outline-light btn-sm"
                                                           :href="`/event/${eventId}/export/invoice-pools/${pool.id}/shares?example=false`"
                                                           :aria-label="messages.t('finance.exportNamedSharesPdfWithoutExample', {poolName: pool.name})" download>
                                                            <i class="bi bi-file-earmark-pdf me-1" aria-hidden="true"></i>{{ messages.t('finance.exportPdfWithoutExample') }}
                                                        </a>
                                                    </template>
                                                </FinanceShares>
                                            </section>
                                            <FinancePoolOutputs :event-id="eventId" :pool="pool" :active="available.available.value"
                                                                :shares="sharesForPool(pool.id)"
                                                                :refresh="section.refresh" :has-pending-edits="() => hasPendingEdits(pool.id)"
                                                                @saved="command.setNotice" />
                                        </div>
                                    </div>
                                </section>
                            </div>
                        </template>
                        <template v-else>
                            <div class="accordion accordion-dark">
                                <div class="accordion-item bg-dark text-white border-secondary-subtle">
                                    <h3 class="accordion-header">
                                        <AppAccordionButton
                                            class="text-white"
                                            :expanded="submissionOpen"
                                            :controls="`${id}-submission`"
                                            @click="submissionOpen = !submissionOpen"
                                        >
                                            <i class="bi bi-receipt me-2" aria-hidden="true"></i>
                                            {{ messages.t('finance.submitAnInvoiceHistory') }}
                                        </AppAccordionButton>
                                    </h3>
                                    <div v-show="submissionOpen" :id="`${id}-submission`" class="accordion-collapse">
                                        <div class="accordion-body">
                                            <FinanceSubmission
                                                :event-id="eventId"
                                                :pools="section.data.value.pools"
                                                :refresh="section.refresh"
                                                :active="available.available.value"
                                                @history="revealHistory"
                                            />
                                            <FinanceHistory
                                                :invoices="section.data.value.invoices"
                                                :disabled="available.disabled.value"
                                                :refreshing="refreshingControl === 'history'"
                                                @retract="beginRetraction"
                                                @close-invoice="closeInvoice"
                                                @refresh="refresh('history')"
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <section v-if="section.data.value.pools.some(pool => pool.canSubmit)" class="mt-4">
                                <h3 class="fs-6">{{ messages.t('finance.takeovers') }}</h3>
                                <p class="small text-secondary mb-2">{{ messages.t('finance.chooseWhoseShareYouWillCoverInEachPool') }}</p>
                                <article
                                    v-for="pool in section.data.value.pools.filter(pool => pool.canSubmit)"
                                    :key="pool.id"
                                    class="border border-secondary-subtle rounded-3 p-3 mb-2"
                                    :data-finance-participant-pool="pool.id"
                                >
                                    <h4 class="fs-6 mb-1">{{ pool.name }}</h4>
                                    <p class="small text-secondary">
                                        {{ pool.assignAll ? messages.t('finance.allParticipantsCovered') : messages.t('finance.participantsCovered', {count: pool.assignedCount}) }}
                                    </p>
                                    <FinanceCoverage
                                        :groups="pool.coverageGroups"
                                        :known="pool.coverageKnown"
                                        :registration-id="section.data.value.registrationId"
                                    />
                                    <ActionButton
                                        variant="outline-light" class="btn-sm mt-2" :state="available"
                                        @click="editor = {poolId: pool.id, kind: 'takeovers'}"
                                    >
                                        <i class="bi bi-person-check me-1" aria-hidden="true"></i>
                                        {{ messages.t('finance.manageTakeovers2') }}
                                    </ActionButton>
                                    <FinanceTakeovers :event-id="eventId" :pool="pool" :registration-id="section.data.value.registrationId" :admin="false"
                                                      :open="editor?.poolId === pool.id && editor.kind === 'takeovers'"
                                                      :active="available.available.value" :refresh="section.refresh" @close="editor = null" />
                                </article>
                            </section>
                            <FinanceShares
                                :shares="section.data.value.shares"
                                :pools="section.data.value.pools"
                                :disabled="available.disabled.value"
                                :refresh-version="refreshVersion"
                                :refreshing="refreshingControl === 'shares'"
                                @inspect="inspect"
                                @refresh="refresh('shares')"
                            />
                        </template>
                    </template>
                </div>
            </div>
        </div>
        <FinanceInvoiceReview
            v-if="review && section.data.value?.pools.some(pool => pool.id === review?.invoice.poolId)"
            :event-id="eventId" :invoice="review.invoice" :action="review.action"
            :current-invoice="section.data.value!.invoices.find(invoice => invoice.id === review!.invoice.id)"
            :pool="section.data.value!.pools.find(pool => pool.id === review!.invoice.poolId)!"
            :participant="!admin"
            open :active="available.available.value && (review.action !== 'revise' && review.action !== 'reject' || !organizerProfileUnavailable)"
            :refresh="section.refresh" @close="retireInvoiceReview"
            @confirmed="invoiceReviewConfirmed" @saved="command.setNotice"
        />
        <FinanceBreakdown
            v-if="selection && section.data.value"
            ref="breakdown"
            :key="selection.id"
            :event-id="eventId"
            :share="selection"
            :admin="admin"
            @close="selectedShareId = null"
        />
        <FinanceSettlement v-if="settlement && section.data.value" :key="settlement.id" :event-id="eventId" :share="settlement"
                           :current-share="section.data.value.shares.find(share => share.id === settlement?.id)" open
                           :active="available.available.value" :refresh="section.refresh" @close="closeSettlement"
                           @pending="settlementPending = $event" @saved="command.setNotice" />
        <AppDialog content-class="text-white finance-dialog"
            :open="!!retraction"
            :title="messages.t('finance.retractInvoice')"
            :pending="command.pending.value || command.recovering.value"
            @close="closeRetraction"
        >

            <!-- One renderer keeps the same receipt and expiry as its host moves
                 between an open retraction dialog and the common page region. -->
            <template #feedback>
                <CommandFeedback :feedback="command.feedback" :part="command.uncertain.value ? 'error' : 'all'" />
            </template>
            <CommandFeedback
                :feedback="command.feedback"
                part="uncertain"
                :action="{state: refreshAction, label: messages.t('common.refresh')}"
                @action="refresh()"
            />
            <template v-if="retraction">
                <p class="fw-semibold">
                    {{ messages.t('finance.countedInvoiceDetails', {invoiceId: retraction.id, amount: financeMoney(retraction.amount, locale)}) }}
                    —
                    {{ retraction.poolName }}
                </p>
                <p>{{ retraction.description }}</p>
                <p>{{ messages.t('finance.retractionWarning') }}</p>
            </template>
            <template #footer>
                <ActionButton
                    variant="secondary"
                    :disabled="command.pending.value || command.recovering.value"
                    @click="closeRetraction"
                >
                    {{ messages.t('common.cancel') }}
                </ActionButton>
                <ActionButton variant="danger" :state="available" :pending="command.pending.value" @click="retract">{{ messages.t('finance.confirmRetraction') }}</ActionButton>
            </template>
        </AppDialog>
    </section>
</template>
