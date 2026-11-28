/**
 * Owns finance-test submission/proof inputs, scenario expectations and document/DOM observation facades.
 * Public invoice and finance-view fixtures reference generated wire definitions; independent action matrices retain their explicitly expected saved states.
 * Proof paths and file bytes belong to fixture callers, while PDF observations select only fields consumed by assertions rather than duplicating the renderer's complete node model.
 * The controlled ledger interfaces model fixture callbacks, not a browser implementation, payment processor, persisted calculation or mail delivery.
 */

import type {FinanceInvoiceContract, FinanceViewContract} from '../shared/ApiSchemas';
import type {Event} from '../../backend/modules/database/entities/event/Event';

/**
 * Use the generated invoice response for mounted review fixtures while keeping each case's expected state independent.
 */
export type FrontendFinanceP8ReviewInvoice = FinanceInvoiceContract;

/**
 * Freeze the five invoice review journeys covered by the browser scenario matrix.
 * These are independent coverage cases, not a second application action contract.
 */
export type FrontendFinanceP8ReviewAction = 'approve' | 'decline' | 'revise' | 'reject' | 'close';

/**
 * Define one invoice review journey's chosen button, initial description, optional edits and independently expected final status.
 * closedPool selects a separate prepared state; omitted edits leave the fixture's original values in place.
 */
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

/**
 * Name the canonical Finance response used by settlement browser fixtures without copying pools, shares or participants.
 */
export type FrontendFinanceP9FinanceView = FinanceViewContract;

/**
 * Supply normalized numeric invoice data and separate proof-file metadata to the integration submission adapter.
 * The adapter constructs the native body and upload; this is not the versioned API's lexical amount request.
 */
export interface InvoiceSubmissionCase {
    amount: number;
    description: string;
    proofPath: string;
    proofOriginalName: string;
    proofMimeType: string;
}

/**
 * Retain the actually created Event and selected pool identifier shared by an invoice workflow fixture.
 */
export interface InvoiceWorkflowsInvoiceContext {
    event: Event;
    poolId: string;
}

/**
 * Record whether protected Finance text appeared during a browser observation, including transient disclosure before the final state.
 */
export type FrontendFinanceStateFinancePrivateTextAppeared = {
    financePrivateTextAppeared: boolean;
};

/**
 * Expose the actual form element inspected by the allocation fixture without a synthetic form-validity implementation.
 */
export type FrontendFinanceAllocationValidFormElement = {
    element: Element;
};

/**
 * Capture the allocation command's path and submitted payload for later independent request assertions.
 */
export type FrontendFinanceAllocationWritesPathData = {
    path: string;
    data: unknown;
};

/**
 * Retain the real AbortSignal observed at the Finance read boundary to test cancellation ownership.
 */
export type FrontendFinanceReadSnapshotSignal = {
    signal: AbortSignal;
};

/**
 * Supply a fixture proof's filename, MIME type and actual bytes to the upload keyword.
 */
export type FrontendFinanceE2EKeywordsSubmitFinanceInvoiceFixtureProofNameMimeType = {
    name: string;
    mimeType: string;
    buffer: Buffer;
};

/**
 * Select possible text and nested stack/column/table content from an actual PDF node for recursive visible-text observation.
 * Unknown values require runtime inspection and do not assert the renderer's complete node shape.
 */
export type InvoiceSharesPdfVisiblePdfTextTextStack = {
    text?: unknown;
    stack?: unknown;
    columns?: unknown;
    table?: {
        body?: unknown;
    };
};

/**
 * Select the nested containers inspected when locating formula rows in the actual PDF definition.
 */
export type InvoiceSharesPdfFormulaRowsStackColumns = {
    stack?: unknown;
    columns?: unknown[];
    table?: {
        body?: unknown;
    };
};

/**
 * Expose an optional unknown text member while the fixture determines whether a PDF node is an inline metric.
 */
export type InvoiceSharesPdfIsInlineMetricText = {
    text?: unknown;
};

/**
 * Expose only the actual table layout's padding and vertical-rule callbacks used by width assertions.
 * The independently bounded page-width oracle remains outside these observations.
 */
export type InvoiceSharesPdfLayoutPaddingLeftPaddingRight = {

    /**
     * Read the renderer-selected left cell padding used by the PDF width assertion.
     * Return its numeric layout value without recomputing column widths or producing an expected financial amount.
     * The enclosing case combines actual layout observations with independent page-width constraints.
     */
    paddingLeft: () => number;

    /**
     * Read the actual layout's right cell padding for the PDF width observation.
     * Return a numeric value without changing the PDF definition or duplicating its column-selection logic.
     * The test remains responsible for checking the complete composed width against available page space.
     */
    paddingRight: () => number;

    /**
     * Read the actual table layout's vertical rule width for the PDF geometry assertion.
     * This observation contributes to the independently bounded whole-table width and performs no rendering.
     * It neither edits cells nor supplies an expected share, balance or calculation formula.
     */
    vLineWidth: () => number;
};

/**
 * Freeze the four visible settlement action labels exercised by the browser coverage matrix.
 */
export type TestFrontendFinanceP9Action = 'Record payment' | 'Record refund' | 'Undo payment' | 'Undo refund';

/**
 * Select held, saved or denied command delivery in the controlled Finance fixture without defining server invoice states.
 */
export type TestFrontendFinanceMode = 'held' | 'saved' | 'denied';

/**
 * Select a deliberately held or unavailable locale response for Finance localization recovery scenarios.
 */
export type TestFrontendFinanceLocaleDelivery = 'held' | 'unavailable';

/**
 * Select the corrected and retracted notification cases independently exercised by invoice email tests.
 */
export type TestInvoiceNotificationsNotifyInvoice = 'corrected' | 'retracted';
