import type {FrontendCloseEmits} from './FrontendComponentTypes';
import type {components} from './api/v1';
import type {FrontendPlainMessageKey, FrontendRequestScope} from './FrontendUiTypes';
import type {Component} from 'vue';

/** One reviewed submission-access intent; later reads cannot retarget its command. */
export interface FinanceSubmissionAccessReview {
    readonly eventId: string;
    readonly poolId: string;
    readonly poolName: string;
    readonly status: 'OPEN' | 'ORGANIZER_ONLY';
    readonly expectedRevision: number;
    readonly scope: FrontendRequestScope;
}

/** Only the selected saved identity and visible operation context are retained. */
export interface FinanceAdjustmentRemovalReview {
    readonly eventId: string;
    readonly poolId: string;
    readonly adjustmentId: string;
    readonly name: string;
    readonly rebate: boolean;
    readonly scope: FrontendRequestScope;
}

/** Explicit admitted inputs shared by the invoice row and review dialog. */
export interface FinanceInvoiceReviewInput {
    eventId: string;
    invoice: components['schemas']['FinanceInvoice'];
    currentInvoice?: components['schemas']['FinanceInvoice'];
    pool: components['schemas']['FinancePool'];
    action: 'approve' | 'decline' | 'revise' | 'reject' | 'close';
    open: boolean;
    active: boolean;
    inline?: boolean;

    /** Own-history Close uses its existing participant operation only. */
    participant?: boolean;
    refresh: () => Promise<void>;
}

export interface FinanceInvoiceReviewCallbacks {
    close: () => void;
    saved: (notice: FrontendPlainMessageKey) => void;
}

/** The same feature owner is passed explicitly; neither renderer copies it. */
export type FinanceInvoiceReviewOwner = ReturnType<typeof import('../frontend/features/finance/invoiceReview').useFinanceInvoiceReview>;

export interface FinanceHistoryProps {
    invoices: components['schemas']['FinanceInvoice'][];
    admin?: boolean;
    disabled?: boolean;
    readOnly?: boolean;
    refreshing?: boolean;
    eventId?: string;
    pool?: components['schemas']['FinancePool'];
    refreshSaved?: () => Promise<void>;

    /** The parent composes editable review; read-only evidence imports no dialog. */
    reviewComponent?: Component;
}

/** Row-owned review state passes through presentation without a second owner. */
export interface FinanceInvoiceReviewSlot {
    owner: FinanceInvoiceReviewOwner;
    open: boolean;
}

export interface FinanceInvoiceRowProps extends Omit<FinanceHistoryProps, 'invoices' | 'refreshing'> {
    invoice: components['schemas']['FinanceInvoice'];
    visible: boolean;
    recorderName: string;
}

export interface FrontendFinanceDraft {
    poolId: () => string | undefined;
    blocked: () => boolean;
}

export type FinanceGroup = components['schemas']['FinancePool']['coverageGroups'][number];

export type FinanceInvoice = components['schemas']['FinanceInvoice'];

export type FinanceShare = components['schemas']['FinanceShare'];

export type FinanceAdjustmentsProps = {
    eventId: string;
    pool: components['schemas']['FinancePool'];
    participants: NonNullable<components['schemas']['FinanceView']['participants']>;
    open: boolean;
    active: boolean;
    refresh: () => Promise<void>;
};

export type FinanceAssignmentsDraftIdName = {id: string; name: string; email?: string | null; selected: boolean; factor: string; exempt: boolean};

export type FinanceBreakdownProps = {eventId: string; share: components['schemas']['FinanceShare']; admin: boolean};

export type FinanceCalculationProps = {calculation: components['schemas']['FinanceCalculation']; showTitle?: boolean};

export type FinanceCalculationReviewProps = {eventId: string; pool: components['schemas']['FinancePool']; open: boolean;
savedShares: components['schemas']['FinanceShare'][];
active: boolean; hasPendingEdits: () => boolean; refresh: () => Promise<void>};

export type FinanceCalculationReviewEmits = {close: []; saved: [notice: FrontendPlainMessageKey]};

export type FinanceCoverageProps = {groups: FinanceGroup[]; known: boolean; registrationId?: string | null; editable?: boolean; disabled?: boolean;
needsRecalculation?: boolean};

export type FinanceCoverageEmits = {edit: [payerId: string]};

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

export type FinanceEnrollmentFieldsEmits = {
    'update:assignAll': [value: boolean];
    'update:isDefault': [value: boolean];
    'update:subtractPersonalInvoices': [value: boolean];
};

export type FinanceHistoryEmits = {retract: [invoice: FinanceInvoice]; closeInvoice: [invoice: FinanceInvoice]; refresh: [];
review: [invoice: FinanceInvoice, action: 'approve' | 'decline' | 'revise' | 'reject' | 'close']};

export type FinanceInvoiceReviewProps = {owner?: FinanceInvoiceReviewOwner};

export type FinanceInvoiceRowSlots = {review(props: FinanceInvoiceReviewSlot): unknown};

export type FinanceInvoiceRowEmits = {retract: [invoice: FinanceInvoice]; closeInvoice: [invoice: FinanceInvoice];
review: [invoice: FinanceInvoice, action: 'approve' | 'decline' | 'revise' | 'reject' | 'close']};

export type FinanceLedgerFooterProps = {page: number; size: number; total: number; pages: number;
invoices?: boolean; coverage?: boolean; refreshable?: boolean; refreshNeeded?: boolean; disabled?: boolean; pending?: boolean};

export type FinanceLedgerFooterEmits = {previous: []; next: []; refresh: []};

export type FinanceOrganizerInvoiceProps = {
    eventId: string;
    pool: components['schemas']['FinancePool'];
    participants: NonNullable<components['schemas']['FinanceView']['participants']>;
    invoices?: components['schemas']['FinanceInvoice'][];
    open: boolean;
    active: boolean;
    refresh: () => Promise<void>;
};

export type FinanceOrganizerInvoiceEmits = {close: []; history: []};

export type FinancePoolActionsProps = {eventId: string; pool: components['schemas']['FinancePool']; active: boolean; refresh: () => Promise<void>};

export type FinancePoolActionsEmits = {edit: [kind: 'settings' | 'expense' | 'assignments' | 'adjustments' | 'takeovers']};

export type FinancePoolEditorProps = {
    eventId: string;
    pool?: components['schemas']['FinancePool'];
    participants: NonNullable<components['schemas']['FinanceView']['participants']>;
    pools?: components['schemas']['FinancePool'][];
    open: boolean;
    active: boolean;
    refresh: () => Promise<void>;
};

export type FinancePoolEditorEmits = {close: []; saved: []};

export type FinancePoolOutputsProps = {eventId: string; pool: components['schemas']['FinancePool']; active: boolean;
shares: components['schemas']['FinanceShare'][];
hasPendingEdits: () => boolean; refresh: () => Promise<void>};

export type FinancePoolOutputsEmits = {saved: [notice: FrontendPlainMessageKey]};

export type FinanceSectionProps = {eventId: string; admin: boolean; enabled: boolean};

export type FinanceSectionBreakdownRefresh = {refresh: () => Promise<void>};

export type FinanceSectionEditorPoolIdKind = {poolId: string; kind: 'settings' | 'expense' | 'assignments' | 'adjustments' | 'takeovers'; payerId?: string};

export type FinanceSectionReviewInvoiceAction = {invoice: FinanceInvoice; action: 'approve' | 'decline' | 'revise' | 'reject' | 'close'};

export type FinanceSettlementProps = {
    eventId: string;
    share: components['schemas']['FinanceShare'];
    currentShare?: components['schemas']['FinanceShare'];
    open: boolean;
    active: boolean;
    refresh: () => Promise<void>;
};

export type FinanceSettlementEmits = {close: []; saved: [notice: FrontendPlainMessageKey]; pending: [pending: boolean]};

export type FinanceSharesProps = {shares: FinanceShare[]; admin?: boolean; disabled?: boolean; readOnly?: boolean;
settlement?: boolean; pendingShareId?: string | null; refreshVersion?: number; refreshing?: boolean;
pools?: Pick<components['schemas']['FinancePool'], 'id' | 'description'>[]};

export type FinanceSharesEmits = {inspect: [share: FinanceShare]; settle: [share: FinanceShare]; refresh: []};

export type FinanceSubmissionProps = {eventId: string; pools: components['schemas']['FinancePool'][]; refresh: () => Promise<void>; active: boolean};

export type FinanceSubmissionEmits = {history: []};

export type FinanceTakeoversProps = {
    eventId: string;
    pool: components['schemas']['FinancePool'];
    registrationId: string | null;
    initialPayerId?: string;
    admin: boolean;
    open: boolean;
    active: boolean;
    refresh: () => Promise<void>;
};

export type FinanceTotalsProps = {pool: components['schemas']['FinancePool']};

export type InvoiceReviewUseFinanceInvoiceReviewActionAmount = {action: 'approve'; amount: string; description: string};

export type InvoiceReviewUseFinanceInvoiceReviewActionReason = {action: 'decline'; reason: string};

/** Finance drafts and row presentation keep their own exact callback and action subsets. */

export type FinanceDraftGuard = (poolId: string) => boolean;

export type FinancePaginationRows<T> = () => readonly T[];

export type FinanceInvoiceDecision = Extract<FinanceInvoiceReviewInput['action'], 'approve' | 'decline'>;

export type FinancePoolOutputAction = 'calculation' | 'notify' | 'rollback';
