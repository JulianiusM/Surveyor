import type {components} from './api/v1';
import type {Event} from '../backend/modules/database/entities/event/Event';

/** Test-only invoice fixtures and expected results; production declarations stay at their domain owners. */
export type FrontendFinanceP8ReviewInvoice = components['schemas']['FinanceInvoice'];

export type FrontendFinanceP8ReviewAction = 'approve' | 'decline' | 'revise' | 'reject' | 'close';

export interface FrontendFinanceP8ReviewScene {
    action: FrontendFinanceP8ReviewAction;
    button: string;
    originalDescription: string;
    amount?: string;
    description?: string;
    reason?: string;
    closedPool?: boolean;
    status: FrontendFinanceP8ReviewInvoice['status'];
}

export type FrontendFinanceP9FinanceView = components['schemas']['FinanceView'];

export interface InvoiceSubmissionCase {
    amount: number;
    description: string;
    proofPath: string;
    proofOriginalName: string;
    proofMimeType: string;
}

export interface InvoiceWorkflowsInvoiceContext {
    event: Event;
    poolId: string;
}

export interface InvoiceLedgerControl {
    value: string;
    disabled: boolean;
    textContent: string;
    addEventListener(eventName: string, handler: EventListener): void;
    trigger(eventName: string): void;
}

export interface InvoiceLedgerRow {
    dataset: {
        invoiceSearch: string;
        invoiceStatus: string;
    };
    hidden: boolean;
}

export interface InvoiceLedgerFixture {
    ledger: HTMLElement;
    rows: InvoiceLedgerRow[];
    search: InvoiceLedgerControl;
    status: InvoiceLedgerControl;
    pageSize: InvoiceLedgerControl;
    previous: InvoiceLedgerControl;
    next: InvoiceLedgerControl;
    summary: InvoiceLedgerControl;
    empty: InvoiceLedgerControl;
}

export type FrontendFinanceStateFinancePrivateTextAppeared = {
    financePrivateTextAppeared: boolean;
};

export type FrontendFinanceAllocationValidFormElement = {
    element: Element;
};

export type FrontendFinanceAllocationWritesPathData = {
    path: string;
    data: unknown;
};

export type FrontendFinanceReadSnapshotSignal = {
    signal: AbortSignal;
};

export type FrontendFinanceE2EKeywordsSubmitFinanceInvoiceFixtureProofNameMimeType = {
    name: string;
    mimeType: string;
    buffer: Buffer;
};

export type InvoiceSharesPdfVisiblePdfTextTextStack = {
    text?: unknown;
    stack?: unknown;
    columns?: unknown;
    table?: {
        body?: unknown;
    };
};

export type InvoiceSharesPdfFormulaRowsStackColumns = {
    stack?: unknown;
    columns?: unknown[];
    table?: {
        body?: unknown;
    };
};

export type InvoiceSharesPdfIsInlineMetricText = {
    text?: unknown;
};

export type InvoiceSharesPdfLayoutPaddingLeftPaddingRight = {
    paddingLeft: () => number;
    paddingRight: () => number;
    vLineWidth: () => number;
};

export type TestFrontendFinanceP9Action = 'Record payment' | 'Record refund' | 'Undo payment' | 'Undo refund';

export type TestFrontendFinanceMode = 'held' | 'saved' | 'denied';

export type TestFrontendFinanceLocaleDelivery = 'held' | 'unavailable';

export type TestInvoiceNotificationsNotifyInvoice = 'corrected' | 'retracted';
