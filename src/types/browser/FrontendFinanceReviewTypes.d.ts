/**
 * Defines Finance's private browser composition for admitted ledgers, mounted pool forms and explicit invoice/calculation/settlement reviews.
 * Shared generated contracts own saved pools, participants, invoices, shares and calculation output; this owner adds only lexical
 * draft fields, frozen command intents, local pagination/disclosure and Vue props/events. Read callbacks always return to the actual
 * parent query owner, while row/dialog consumers reuse the same invoice review composable and the section's live draft registry.
 * Local action identities coordinate existing feature journeys without implementing accounting, permissions or automatic command replay.
 */

import type {
    FinanceCalculationContract,
    FinanceInvoiceContract,
    FinanceParticipantContract,
    FinancePoolContract,
    FinanceShareContract,
    FinanceSubmissionStateContract,
    FinanceViewContract,
} from '../shared/ApiSchemas';
import type {FinanceInvoiceReviewAction} from '../shared/FinanceTypes';
import type {FrontendCloseEmits} from './FrontendComponentTypes';

import type {FrontendPlainMessageKey, FrontendRequestScope} from './FrontendUiTypes';
import type {Component} from 'vue';

/**
 * Freeze one explicit pool submission-access transition with its Event/pool identity, requested state and expected revision.
 * The captured actor scope and visible pool name stay with the confirmation instead of following a newer source selection.
 * The existing Finance command still rechecks authority and classifies delivery; this value neither opens submissions nor grants access.
 */
export interface FinanceSubmissionAccessReview {
    readonly eventId: string;
    readonly poolId: string;
    readonly poolName: string;
    readonly status: FinanceSubmissionStateContract;
    readonly expectedRevision: number;
    readonly scope: FrontendRequestScope;
}

/**
 * Retain the saved adjustment identity and visible surcharge/rebate context selected for explicit removal confirmation.
 * The owning section captures Event/pool and actor scope once so subsequent reads cannot retarget the operation.
 * This local intent contains no complete adjustment graph and changes no amount until the existing server command commits.
 */
export interface FinanceAdjustmentRemovalReview {
    readonly eventId: string;
    readonly poolId: string;
    readonly adjustmentId: string;
    readonly name: string;
    readonly rebate: boolean;
    readonly scope: FrontendRequestScope;
}

/**
 * Provide the existing invoice review owner with its admitted invoice/pool, selected action and mounted presentation state.
 * currentInvoice supplies renewed source evidence separately from an explicitly captured review, while inline/participant select the
 * existing row or own-history workflow. The injected refresh retains parent read/recovery ownership rather than copying a finance cache.
 */
export interface FinanceInvoiceReviewInput {
    eventId: string;
    invoice: FinanceInvoiceContract;
    currentInvoice?: FinanceInvoiceContract;
    pool: FinancePoolContract;
    action: FinanceInvoiceReviewAction;
    open: boolean;
    active: boolean;
    inline?: boolean;

    /** Own-history Close uses its existing participant operation only. */
    participant?: boolean;

    /**
     * Read the parent Finance projection through its existing current-actor query owner.
     * Invoice review uses this after a confirmed write and for deliberate saved-data inspection without repeating the invoice mutation.
     * Failures retain the common command's confirmed-write versus failed-read distinction and propagate through its recovery surface.
     */
    refresh: () => Promise<void>;
}

/**
 * Return close and confirmed saved-notice intents from the common invoice review owner to its renderer.
 * Inline rows and dialog composition retain their actual disclosure/unmount and notice placement. These callbacks carry no second
 * invoice draft, mutation implementation or saved-state authority.
 */
export interface FinanceInvoiceReviewCallbacks {

    /** Notify the initiating surface after a confirmed write, regardless of the separate following read. */
    confirmed?: () => void;

    /**
     * Release this selected invoice review's disclosure through its actual parent renderer.
     * The common owner has already applied its pending/dirty/unknown departure rules before invoking the callback.
     * Closing presentation does not dispatch a mutation or erase another row's retained command status.
     */
    close: () => void;

    /**
     * Present the supplied plain localized notice after the existing invoice command confirms and its delivery path permits release.
     * The renderer owns notice placement and any following disclosure change; notice is a catalog identity, not arbitrary exception text.
     * This notification repeats no write and cannot independently acknowledge an uncertain command.
     */
    saved: (notice: FrontendPlainMessageKey) => void;
}

/**
 * Refer to the common invoice review composable's actual public return type.
 * Rows and dialogs pass this same owner instead of reproducing its lexical fields, command status or recovery operations.
 */
export type FinanceInvoiceReviewOwner = ReturnType<typeof import('../../frontend/features/finance/invoices/invoiceReview').useFinanceInvoiceReview>;

/**
 * Present an admitted invoice collection with its organizer/read-only context and optional existing editable-review composition.
 * The history owns local filtering/paging while parent reads retain the actual saved projection. Refresh and reviewComponent are
 * optional because read-only evidence can render without importing or creating an editable dialog.
 */
export interface FinanceHistoryProps {
    invoices: FinanceInvoiceContract[];
    admin?: boolean;
    disabled?: boolean;
    retroactiveUnavailable?: string;
    readOnly?: boolean;
    refreshing?: boolean;
    eventId?: string;
    pool?: FinancePoolContract;

    /**
     * Optionally supply the editable organizer row's existing invoice-review owner with its parent saved-data reader.
     * That owner uses this callback after confirmation and for deliberate read/recovery; a read-only ledger refresh emits its separate event.
     * The actual parent query retains actor admission and failure behavior, while the row keeps its own draft and command outcome.
     */
    refreshSaved?: () => Promise<void>;

    /** The parent composes editable review; read-only evidence imports no dialog. */
    reviewComponent?: Component;
}

/**
 * Pass the row's actual existing invoice-review owner through a presentation slot with its current disclosure state.
 * The slot does not create another draft or command. Filtering may hide presentation while the row owner keeps unresolved delivery
 * or dirty input for the surrounding section's departure/review rules.
 */
export interface FinanceInvoiceReviewSlot {
    owner: FinanceInvoiceReviewOwner;
    open: boolean;
}

/**
 * Extend the shared history presentation with the selected admitted invoice, row visibility and resolved recorder label.
 * Each row retains its own invoice-review owner independently of filtering. Parent read-only/action context remains inherited,
 * so presenting a row does not infer organizer permission or create a separate review lifecycle.
 */
export interface FinanceInvoiceRowProps extends Omit<FinanceHistoryProps, 'invoices' | 'refreshing'> {
    invoice: FinanceInvoiceContract;
    visible: boolean;
    recorderName: string;
}

/**
 * Register live pool identity and local blocked predicates for one mounted Finance form.
 * The section stores these callbacks, never the entered fields or saved DTO. Calculation review consults current dirty/pending/unknown
 * state for the selected pool, and unmount releases that registration without cancelling an already dispatched command.
 */
export interface FrontendFinanceDraft {

    /**
     * Return the form's currently selected pool identity, or undefined when it has no saved pool.
     * The section evaluates this getter at review time so a prior selection does not block an unrelated pool.
     * The getter reads local ownership only and neither looks up a pool nor supplies financial authority.
     */
    poolId: () => string | undefined;

    /**
     * Return whether this form currently has dirty input, pending work or unresolved delivery that should pause saved-input review.
     * The form defines those actual local states; the section does not inspect or copy its fields.
     * A false result only means no local review blocker and does not establish server admission or a fresh calculation revision.
     */
    blocked: () => boolean;
}

/**
 * Name one generated saved coverage group for Finance payer/beneficiary presentation.
 * The wire owner supplies the actual roster and amounts; local coverage controls do not calculate another responsibility graph.
 */
export type FinanceGroup = FinancePoolContract['coverageGroups'][number];

/**
 * Name the generated admitted invoice row for Finance ledgers and explicit review selections.
 */
export type FinanceInvoice = FinanceInvoiceContract;

/**
 * Name the generated saved signed share for Finance ledgers, breakdown and settlement selections.
 */
export type FinanceShare = FinanceShareContract;

/**
 * Supply an admitted pool, participant options and mounted disclosure state to surcharge/rebate editing.
 * The form keeps its own lexical amount/note draft; the parent supplies actual read recovery after a confirmed adjustment command.
 */
export type FinanceAdjustmentsProps = {
    eventId: string;
    pool: FinancePoolContract;
    participants: NonNullable<FinanceViewContract['participants']>;
    open: boolean;
    active: boolean;

    /**
     * Refresh the actual parent Finance projection after a confirmed surcharge or rebate change.
     * The parent read owner retains current actor/resource admission and the saved collection; this callback supplies no copied DTO.
     * Failures follow the existing read/command recovery path and never imply that the financial write is safe to repeat.
     */
    refresh: () => Promise<void>;
};

/**
 * Retain the admitted Finance participant projection as the source for identity, name and optional private contact data.
 * Assignment editing adds only its independent local selection, lexical factor and exemption fields.
 * The shared wire contract owns participant shape changes; these draft fields neither widen contact admission
 * nor replace the saved assignment or calculated share projection.
 */
export type FinanceAssignmentsDraftIdName = FinanceParticipantContract & {selected: boolean; factor: string; exempt: boolean};

/**
 * Select a saved share for a lazily read Finance breakdown under the current Event and audience.
 * The breakdown reads source-owned evidence rather than deriving a new share or borrowing organizer authority from a visible row.
 */
export type FinanceBreakdownProps = {eventId: string; share: FinanceShareContract; admin: boolean};

/**
 * Render the generated calculation explanation with optional heading presentation.
 * The server's common formatter owns figures, formulas and localized text; this component lays them out without recalculating amounts.
 */
export type FinanceCalculationProps = {calculation: FinanceCalculationContract; showTitle?: boolean};

/**
 * Supply the selected admitted pool, saved shares and mounted/open state to the explicit calculation preview dialog.
 * The sibling-edit predicate and actual parent refresh remain injected so a saved-input preview cannot silently include unsaved
 * forms or repeat calculation after confirmation merely because its following read failed.
 */
export type FinanceCalculationReviewProps = {
    eventId: string;
    pool: FinancePoolContract;
    open: boolean;
    savedShares: FinanceShareContract[];
    active: boolean;

    /**
     * Check live sibling forms for the selected pool before and after a deliberate saved-input preview read.
     * A blocker prevents applying the displayed saved revision until the user resolves those independent local edits and refreshes.
     * This predicate changes no draft and computes neither participant allocation nor command permission.
     */
    hasPendingEdits: () => boolean;

    /**
     * Refresh the actual parent Finance projection after a confirmed pool close or recalculation.
     * The parent read owner retains current actor/resource admission and the saved collection; this callback supplies no copied DTO.
     * Failures follow the existing read/command recovery path and never imply that the financial write is safe to repeat.
     */
    refresh: () => Promise<void>
};

/**
 * Report explicit calculation-review close and confirmed saved-notice intent to the Finance section.
 * The dialog retains its frozen preview/revision until its command/recovery rules permit release, so events do not authorize replay.
 */
export type FinanceCalculationReviewEmits = {close: []; saved: [notice: FrontendPlainMessageKey]};

export type FinanceInvoiceReviewEmits = FinanceCalculationReviewEmits & {confirmed: []};

/**
 * Present generated payer/beneficiary groups with current roster identity and permitted editing/recalculation context.
 * known distinguishes unavailable coverage from an empty group set; presentation flags do not calculate responsibility or grant reassignment.
 */
export type FinanceCoverageProps = {groups: FinanceGroup[]; known: boolean; registrationId?: string | null; editable?: boolean; disabled?: boolean;
needsRecalculation?: boolean};

/**
 * Request editing for the deliberately selected payer identity through the parent coverage form.
 * The actual participant/organizer operation retains subject admission and persistence; this event changes no saved relationship.
 */
export type FinanceCoverageEmits = {edit: [payerId: string]};

/**
 * Bind the existing pool enrollment and personal-invoice-offset booleans to caller-owned IDs, names and labels.
 * The shared controls render those local draft values without owning the pool form, participant selection or allocation calculation.
 */
export type FinanceEnrollmentFieldsProps = {
    assignAll: boolean;
    isDefault: boolean;
    subtractPersonalInvoices: boolean;
    allId: string;
    defaultId: string;
    subtractId: string;
    allName: string;
    defaultName: string;
    subtractName: string;
    allLabel: string;
    defaultLabel: string;
    subtractLabel: string;
    subtractClass?: string;
};

/**
 * Return deliberate enrollment/default/offset control edits to the pool form's local draft.
 * These model updates persist nothing until the parent explicitly saves through its existing Finance operation.
 */
export type FinanceEnrollmentFieldsEmits = {
    'update:assignAll': [value: boolean];
    'update:isDefault': [value: boolean];
    'update:subtractPersonalInvoices': [value: boolean];
};

/**
 * Send selected invoice retract/close/review intent or an explicit read refresh to the owning Finance section.
 * The ledger retains only filtering/paging; the section captures the actual invoice/action context and chooses the guarded operation.
 */
export type FinanceHistoryEmits = {retract: [invoice: FinanceInvoice]; closeInvoice: [invoice: FinanceInvoice]; refresh: [];
review: [invoice: FinanceInvoice, action: FinanceInvoiceReviewInput['action']]};

/**
 * Let an inline invoice row supply its retained common review owner to the dialog renderer.
 * A standalone dialog with no supplied owner constructs that same shared composable once from its selected input and callbacks.
 * The optional injection reuses the originating row's draft/command lifetime instead of creating a second owner for that row.
 */
export type FinanceInvoiceReviewProps = {owner?: FinanceInvoiceReviewOwner};

/**
 * Allow the parent history renderer to place a row's existing review owner through its optional presentation composition.
 * The slot receives local owner/open state and returns rendering only, preserving the row's actual command and draft lifetime.
 */
export type FinanceInvoiceRowSlots = {

    /**
     * Render the supplied row-owned review owner and open state through the parent's selected presentation slot.
     * props identifies an existing owner rather than parameters for constructing another review engine.
     * The slot result belongs to Vue rendering; command, input and unresolved-outcome lifetimes stay with that row owner.
     */
    review(props: FinanceInvoiceReviewSlot): unknown
};

/**
 * Report the row's explicit retract, close or review selection to the shared history/section composition.
 * Action identities and saved invoice shape follow the existing history contract rather than a second row-specific workflow vocabulary.
 */
export type FinanceInvoiceRowEmits = Omit<FinanceHistoryEmits, 'refresh'>;

/**
 * Present current local page/size/totals and the selected ledger's optional refresh or coverage hints.
 * Disabled/pending describe the caller's actual operation; the footer owns no paging source, network request or financial state.
 */
export type FinanceLedgerFooterProps = {page: number; size: number; total: number; pages: number;
invoices?: boolean; coverage?: boolean; refreshable?: boolean; refreshNeeded?: boolean; disabled?: boolean; pending?: boolean};

/**
 * Return deliberate previous, next or read-refresh gestures to the actual ledger owner.
 * The parent keeps page bounds, row selection, current admission and refresh dispatch.
 */
export type FinanceLedgerFooterEmits = {previous: []; next: []; refresh: []};

/**
 * Supply one admitted pool and participant options to organizer expense entry with current disclosure/lifetime state.
 * Optional current invoices support existing duplicate/history presentation; the form owns lexical fields and selected proof until confirmation.
 */
export type FinanceOrganizerInvoiceProps = {
    eventId: string;
    pool: FinancePoolContract;
    participants: NonNullable<FinanceViewContract['participants']>;
    invoices?: FinanceInvoiceContract[];
    open: boolean;
    active: boolean;

    /**
     * Refresh the actual parent Finance projection after a confirmed organizer-recorded invoice.
     * The parent read owner retains current actor/resource admission and the saved collection; this callback supplies no copied DTO.
     * Failures follow the existing read/command recovery path and never imply that the financial write is safe to repeat.
     */
    refresh: () => Promise<void>;
};

/**
 * Report organizer-entry close or a request to reveal saved invoice history to the section.
 * The expense command and proof lifetime remain with the existing form owner rather than these presentation events.
 */
export type FinanceOrganizerInvoiceEmits = {close: []; history: []};

/**
 * Present the selected admitted pool's entry actions under the current Event and mounted section lifetime.
 * The existing refresh callback follows confirmed submission-access changes, while selected editing opens the section-owned form.
 */
export type FinancePoolActionsProps = {
    eventId: string;
    pool: FinancePoolContract;
    active: boolean;
    expenseUnavailable?: string;

    /**
     * Refresh the actual parent Finance projection after a confirmed submission-access transition.
     * The parent read owner retains current actor/resource admission and the saved collection; this callback supplies no copied DTO.
     * Failures follow the existing read/command recovery path and never imply that the financial write is safe to repeat.
     */
    refresh: () => Promise<void>
};

/**
 * Request the specified existing pool editor from the owning Finance section.
 * This finite presentation vocabulary selects settings, expense, assignments, adjustments or takeovers; opening a form changes no pool.
 */
export type FinancePoolActionsEmits = {edit: [kind: FinancePoolEditorKind]};

/**
 * Provide the pool settings/create form with admitted participant/pool choices and mounted disclosure state.
 * An absent pool denotes new-pool input; existing pool fields seed an independent local draft whose confirmed result uses parent refresh.
 */
export type FinancePoolEditorProps = {
    eventId: string;
    pool?: FinancePoolContract;
    participants: NonNullable<FinanceViewContract['participants']>;
    pools?: FinancePoolContract[];
    open: boolean;
    active: boolean;

    /**
     * Refresh the actual parent Finance projection after a confirmed pool creation or settings change.
     * The parent read owner retains current actor/resource admission and the saved collection; this callback supplies no copied DTO.
     * Failures follow the existing read/command recovery path and never imply that the financial write is safe to repeat.
     */
    refresh: () => Promise<void>;
};

/**
 * Report explicit settings-form close or confirmed saved completion to its parent composition.
 * The actual pool create/update command owns validation, delivery outcome and when draft release is safe.
 */
export type FinancePoolEditorEmits = {close: []; saved: []};

/**
 * Present calculation, saved notification and rollback entry controls for one admitted pool and saved share collection.
 * The live sibling-edit predicate belongs to the mounted section; actual refresh belongs to its query owner. Output entry never
 * creates a second calculation baseline or assumes that visible saved shares grant command authority.
 */
export type FinancePoolOutputsProps = {
    eventId: string;
    pool: FinancePoolContract;
    active: boolean;
    shares: FinanceShareContract[];

    /**
     * Check current registered pool forms before entering a saved-input output review.
     * The section's existing guard keeps unfinished settings/assignments/adjustments/coverage separate from saved calculation evidence.
     * This getter performs no save, discard or permission check and cannot refresh a stale server revision.
     */
    hasPendingEdits: () => boolean;

    /**
     * Refresh the actual parent Finance projection after a confirmed notification or rollback command.
     * The parent read owner retains current actor/resource admission and the saved collection; this callback supplies no copied DTO.
     * Failures follow the existing read/command recovery path and never imply that the financial write is safe to repeat.
     */
    refresh: () => Promise<void>
};

/**
 * Present the supplied plain localized success identity after an existing Finance output command confirms.
 * The section chooses notice placement; this event recalculates nothing and acknowledges no uncertain delivery.
 */
export type FinancePoolOutputsEmits = {saved: [notice: FrontendPlainMessageKey]};

/**
 * Select the Event, organizer/participant audience and whether this mounted Finance section is enabled.
 * The section coordinates independent reads/forms under those identities; these props alone supply no saved data or server permission.
 */
export type FinanceSectionProps = {eventId: string; admin: boolean; enabled: boolean};

/**
 * Expose the mounted saved-share breakdown's existing protected reader back to its containing Finance section.
 * After refreshing its own audience ledger, the section awaits this child read when the breakdown is present.
 * The breakdown query retains its own evidence/failure lifetime; refreshing it settles no share and calculates no pool.
 */
export type FinanceSectionBreakdownRefresh = {

    /**
     * Refresh this mounted breakdown through its actual protected Event-section reader after the parent's ledger refresh.
     * The exposed reader preserves its throwing contract, allowing the parent to retain incomplete related-read recovery.
     * It changes no settlement/allocation and repeats no write; the child's own query remains owner of its data and read failure.
     */
    refresh: () => Promise<void>
};

/**
 * Retain the selected pool editor kind and optional initial payer identity inside the mounted Finance section.
 * The current admitted pool is resolved separately; this presentation selection stores no copied pool draft or command authority.
 */
export type FinanceSectionEditorPoolIdKind = {poolId: string; kind: FinancePoolEditorKind; payerId?: string};

/**
 * Retain the admitted invoice and selected review action while the section composes the existing review owner.
 * Its shape is the corresponding selection from the common review input, so history/row/dialog workflow identities cannot drift.
 */
export type FinanceSectionReviewInvoiceAction = Pick<FinanceInvoiceReviewInput, 'invoice' | 'action'>;

/**
 * Supply the selected saved share, optional renewed current row and mounted disclosure state to settlement review.
 * The owner captures signed amount/status and the desired inverse isPaid intent, while currentShare stays independent inspection evidence.
 * The command sends only that desired marker; parent refresh and actual confirmation retain their separate outcomes.
 */
export type FinanceSettlementProps = {
    eventId: string;
    share: FinanceShareContract;
    currentShare?: FinanceShareContract;
    open: boolean;
    active: boolean;

    /**
     * Refresh the actual parent Finance projection after a confirmed saved-share settlement transition.
     * The parent read owner retains current actor/resource admission and the saved collection; this callback supplies no copied DTO.
     * Failures follow the existing read/command recovery path and never imply that the financial write is safe to repeat.
     */
    refresh: () => Promise<void>;
};

/**
 * Report settlement disclosure close, confirmed saved notice and the actual pending-command lifetime to the parent section.
 * These events preserve the selected share's initiating presentation; they do not mutate another row or infer successful delivery.
 */
export type FinanceSettlementEmits = {close: []; saved: [notice: FrontendPlainMessageKey]; pending: [pending: boolean]};

/**
 * Present admitted saved shares with audience/read-only, settlement and exact pending-row context.
 * Optional pool labels and refresh version support existing filter/disclosure reconciliation; the ledger does not calculate shares or settle them locally.
 */
export type FinanceSharesProps = {shares: FinanceShare[]; admin?: boolean; disabled?: boolean; readOnly?: boolean;
settlement?: boolean; pendingShareId?: string | null; refreshVersion?: number; refreshing?: boolean;
pools?: Pick<FinancePoolContract, 'id' | 'description'>[]};

/**
 * Request selected saved-share inspection or settlement, or explicit parent read refresh.
 * The section captures actual scope and composes the source-owned breakdown/settlement workflow rather than the ledger dispatching APIs.
 */
export type FinanceSharesEmits = {inspect: [share: FinanceShare]; settle: [share: FinanceShare]; refresh: []};

/**
 * Provide current admitted pools and Event/lifetime context to participant invoice submission.
 * The form owns entered expense and selected proof; the actual parent read supplies current saved history after confirmed submission.
 */
export type FinanceSubmissionProps = {
    eventId: string;
    pools: FinancePoolContract[];

    /**
     * Refresh the actual parent Finance projection after a confirmed participant invoice submission.
     * The parent read owner retains current actor/resource admission and the saved collection; this callback supplies no copied DTO.
     * Failures follow the existing read/command recovery path and never imply that the financial write is safe to repeat.
     */
    refresh: () => Promise<void>;
    active: boolean
};

/**
 * Request revealing saved participant invoice history after the submission workflow's explicit navigation intent.
 * The parent owns disclosure; the event performs no invoice or financial write.
 */
export type FinanceSubmissionEmits = {history: []};

/**
 * Supply the selected pool, subject registration, optional initial payer and participant/organizer context to coverage editing.
 * The form retains its local responsibility draft while the existing distinct operations own actual subject admission and saved graph validation.
 */
export type FinanceTakeoversProps = {
    eventId: string;
    pool: FinancePoolContract;
    registrationId: string | null;
    initialPayerId?: string;
    admin: boolean;
    open: boolean;
    active: boolean;

    /**
     * Refresh the actual parent Finance projection after a confirmed payer-coverage change.
     * The parent read owner retains current actor/resource admission and the saved collection; this callback supplies no copied DTO.
     * Failures follow the existing read/command recovery path and never imply that the financial write is safe to repeat.
     */
    refresh: () => Promise<void>;
};

/**
 * Present the generated pool's current totals and saved/calculation state through existing Finance formatting.
 * The component does not infer recalculated amounts from local enrollment or overwrite a signed saved share.
 */
export type FinanceTotalsProps = {pool: FinancePoolContract};

/**
 * Freeze the explicitly reviewed NEW-invoice acceptance fields as lexical amount/description plus the selected approve action.
 * The common review owner retains these values through its confirmation gate; later row updates do not silently replace the intended input.
 */
export type InvoiceReviewUseFinanceInvoiceReviewActionAmount = {action: 'approve'; amount: string; description: string};

/**
 * Freeze the explicitly reviewed NEW-invoice decline reason with its selected action.
 * The common review owner retains this local text through confirmation without turning arbitrary parser or transport text into display feedback.
 */
export type InvoiceReviewUseFinanceInvoiceReviewActionReason = {action: 'decline'; reason: string};

/**
 * Check whether the specified poolId has any registered mounted form with dirty, pending or unknown state.
 * Return a local review-readiness boolean using live form getters; no saved allocation or server permission is calculated here.
 * This callable keeps sibling pools independent and stores no entered values or persisted draft.
 */

export type FinanceDraftGuard = (poolId: string) => boolean;

/**
 * Return the caller's current read-only row collection for local Finance pagination.
 * The generic T remains the admitted row type; the pagination owner slices it without copying saved data or fetching a server page.
 * Search, sorting and deliberate page resets stay with the caller rather than becoming a second collection owner.
 */
export type FinancePaginationRows<T> = () => readonly T[];

/**
 * Select only approve/decline from the common review input's existing action identities for NEW-invoice decisions.
 */
export type FinanceInvoiceDecision = Extract<FinanceInvoiceReviewInput['action'], 'approve' | 'decline'>;

/**
 * Identify which explicit calculation, notification or rollback entry owns local Finance output presentation.
 */
export type FinancePoolOutputAction = 'calculation' | 'notify' | 'rollback';

/**
 * Select one existing Finance pool editor journey for section disclosure and its matching action event.
 * The finite vocabulary is owned here once; the actual forms retain their independent drafts, admission and commands.
 * Choosing a kind opens presentation only and creates no financial operation or permission.
 */
export type FinancePoolEditorKind = 'settings' | 'expense' | 'assignments' | 'adjustments' | 'takeovers';
