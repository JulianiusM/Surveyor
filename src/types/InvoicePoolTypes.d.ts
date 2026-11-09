/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type {
    EventInvoicePool, InvoicePoolDistributions,
} from '../backend/modules/database/entities/event/EventInvoicePool';
import type {EventRegistration} from '../backend/modules/database/entities/event/EventRegistration';
import type {ParticipantRow} from './EventTypes';
import type {EmailRecipient} from './EmailTypes';
import type {EntityManager} from 'typeorm';
import type {ApiOperationId} from './ApiTypes';
import type {getCalculationRows} from '../backend/modules/database/services/EventInvoiceService';
import type {SessionLike} from './PermissionTypes';
import type {EventInvoiceShare} from '../backend/modules/database/entities/event/EventInvoiceShare';
import type {Event} from '../backend/modules/database/entities/event/Event';
import type path from 'node:path';
import type {InvoiceProofFile} from '../backend/modules/database/entities/event/InvoiceProofFile';
import type {invoiceProofReconciliationActions} from '../backend/modules/invoice/requests';

/** Invoice Pool contracts. */

export type CalculationDto = {
    pool: EventInvoicePool;
    targetRegistrations: EventRegistration[];
    individualCosts: Map<number, {
        total: number;
        days?: number;
        factor?: number;
    }>;
    exemptIds: Set<number>;
    surchargeMap: Map<number, {
        amount: number;
        note: string;
    }[]>;
    invoiceCreditMap: Map<number, number>;
    takeoverMap: Map<number, number>;
    participantMap: Map<string | number, ParticipantRow>;
};

export type InvoiceCalculationSurcharge = {
    amount: number;
    note: string;
};

export type InvoicePayerCalculation = {
    base: number;
    surcharges: number;
    invoiceCredits: number;
    notes: string[];
    beneficiaries: number[];
    detailNotes: string[];
};

export type InvoiceIndividualCost = {
    total?: number;
    days?: number;
    factor?: number;
};

export type InvoiceDecimalValue = {
    coefficient: bigint;
    scale: number;
};

export type InvoiceWeightedParticipant = {
    registrationId: number;
    weight: number;
    factor: number;
};

export type InvoiceDecimalParticipant = {
    registrationId: number;
    coefficient: bigint;
    scale: number;
};

export type InvoiceIntegerWeightedParticipant = {
    registrationId: number;
    weight: bigint;
};

export type InvoicePdfNodeIdentity = {
    id?: string;
};

export type InvoiceNotificationCount = {
    count: number;
};

export type InvoiceRecipientMessages = {
    recipient: EmailRecipient;
    messages: string[];
};

export type InvoiceAdjustmentNotification = {
    amount: number;
    description?: string;
};

export type SavedPoolNoticeReason = Exclude<InvoiceSettlementNotice['reason'], 'responsibility-changed'>;

export type SavedInvoiceChangeAction = 'corrected' | 'rejected' | 'retracted';

export type CalculationRecords = Awaited<ReturnType<typeof getCalculationRows>>;

export type InvoiceRollbackOutcome = {
    needsRecalculation: boolean;
    externalChanges: boolean;
};

export type InvoicePoolStateAction<Result> = (manager: EntityManager, pool: EventInvoicePool | null) => Promise<Result>;

export type InvoiceReviewAction = 'approve' | 'decline' | 'close' | 'revise' | 'reject';

export type InvoiceReviewDecision = 'accept' | 'reject';

export type InvoiceReviewApiOperation = Extract<ApiOperationId, 'approveEventFinanceInvoice' | 'declineEventFinanceInvoice' | 'closeEventOrganizerInvoice' | 'reviseEventFinanceInvoice' | 'rejectAcceptedEventFinanceInvoice'>;

/** Captured management authority supplied only by admitted server callers.
 * Trusted internal operations may omit it; submitted bodies never select it. */
export interface InvoiceManagementContext {
    readonly eventId: string;
    readonly actor: SessionLike;
}

export type InvoicePoolStatus = 'OPEN' | 'ORGANIZER_ONLY' | 'CLOSED';

/** Pools may start with organizer invoices alone or participant submissions; either state can close directly. */
export type InvoicePoolSubmissionState = Exclude<InvoicePoolStatus, 'CLOSED'>;

export type InvoicePoolDistribution = (typeof InvoicePoolDistributions)[number];

export interface InvoicePoolCalculationSnapshot {
    version: 1;
    settings: {
        distributionMethod: InvoicePoolDistribution;
        description: string | null;
        isDefault: boolean;
        assignAll: boolean;
        subtractPersonalInvoices: boolean;
        sendCalculationEmails: boolean;

        // Older snapshots predate configurable rounding and cannot certify the new calculation.
        roundUpShares?: boolean;
    };
    assignments: {registrationId: number; isExempt: boolean; factor: number}[];
    surcharges: {registrationId: number; amount: number; note: string; subtractFromPool: boolean}[];
    takeovers: InvoiceAppliedTakeover[];
    externalFingerprint: string;
    externalRegistrationIds: number[];

    // Numeric provenance belongs to the saved calculation, never to subsequently edited inputs.
    // Optional for installations whose existing calculations predate explainable base shares.
    explanation?: InvoiceCalculationExplanation;

    // Identify actual payers whose signed carried settlement is nonzero in this saved calculation.
    // Recalculation clears consumed credits and their IDs; no gross historical transfer amounts are inferred.
    settledRegistrationIds?: number[];
}

/** Applied coverage uses saved registration pairs rather than mutable database takeover row identifiers. */
export interface InvoiceAppliedTakeover {
    payerRegistrationId: number;
    beneficiaryRegistrationId: number;
}

/** Closed views select saved coverage; uncalculated views retain their current planning inputs. */
export interface InvoiceAppliedTakeoversInput {
    status?: string;
    takeovers?: readonly InvoiceAppliedTakeover[];
    calculationSnapshot?: {takeovers?: readonly InvoiceAppliedTakeover[]; explanation?: InvoiceCalculationExplanation;
        assignments?: readonly {registrationId: number; isExempt: boolean}[]; settledRegistrationIds?: readonly number[]} | null;
}

/** A payer with a nonzero carried settlement has restricted responsibility only from their frozen calculation. */
export interface InvoiceSettledShareImpact {
    registrationId: number;
    reason: 'exempt' | 'covered';
    payerRegistrationId?: number;
}

/** Compact state and its full explanation are formatted once for views, emails, and exports. */
export interface InvoiceSettledShareNoticePresentation {label: string; description: string}

export type InvoiceBalanceAudience = 'organizer' | 'participant';

/** Coverage notifications describe applied registration pairs without exposing database takeover identifiers. */
export interface InvoiceTakeoverChange {
    payerId: number;
    beneficiaryId: number;
}

export interface InvoiceTakeoverChanges {
    added: InvoiceTakeoverChange[];
    removed: InvoiceTakeoverChange[];
}

/** Closed-pool edits stage inputs; their locked result decides whether recipients may be notified immediately. */
export interface InvoiceTakeoverSaveResult extends InvoiceTakeoverChanges {
    applied: boolean;
}

/** The calculation transaction returns the actual applied delta only after shares and snapshot commit together. */
export interface InvoicePoolCalculationCommit {
    shares: EventInvoiceShare[];
    takeoverChanges: InvoiceTakeoverChanges;
    settledShareImpacts: InvoiceSettledShareImpact[];
    calculationSnapshot: InvoicePoolCalculationSnapshot;
}

/** Explicit responsibility notices select affected payers; optional bulk notices exclude those same recipients. */
export interface InvoiceSettlementNotificationSelection {
    registrationIds?: readonly number[];
    excludedRegistrationIds?: readonly number[];
}

export interface InvoiceCorrections {
    correctedAmount?: number | null;
    correctedDescription?: string | null;
}

export interface ConfirmedInvoiceChange {
    confirmed: boolean;
    expectedRevision: number;
}

export interface InvoiceRevision {
    correctedAmount: number | null;
    correctedDescription: string | null;
}

export interface InvoiceSharePayload {
    registrationId: number;
    baseShareAmount: number;
    extraAmount: number;
    invoiceCreditAmount: number;
    shareAmount: number;
    note?: string | null;
}

export interface ProjectedInvoiceShare extends InvoiceSharePayload {
    paymentCreditAmount: number;
    isPaid: boolean;
    paidAt: Date | null;
}

export type PreviousInvoiceShare = Pick<EventInvoiceShare, 'registrationId' | 'shareAmount' | 'isPaid'>
    & Partial<Pick<EventInvoiceShare, 'paymentCreditAmount' | 'paidAt'>>;

/** The same exact integer ratios drive rounding and its explanation; BigInts serialize as strings. */
export interface InvoiceDistributionResult {
    amounts: Map<number, number>;
    totalWeight: string;
    weights: Map<number, string>;
}

export interface InvoiceBaseContribution {
    registrationId: number;
    payerRegistrationId: number;
    name: string;
    attendanceWeight: number;
    factor: number;
    isExempt: boolean;
    effectiveWeight: number;
    weightNumerator: string;
    baseShareAmount: number;
}

/** Signed source categories remain distinct even when surcharges and rebates cancel out. */
export interface InvoiceAdjustmentTotals {
    redistributedSurcharges: number;
    redistributedRebates: number;
    additionalSurcharges: number;
    additionalRebates: number;
}

/** Numeric adjustment provenance; saved views receive snapshot inputs, never editable adjustments. */
export interface InvoiceAdjustmentInput {
    registrationId: number;
    amount: number | string;
    subtractFromPool: boolean;
}

export type InvoiceFinancialKey = 'baseShareAmount' | 'extraAmount' | 'invoiceCreditAmount' | 'paymentCreditAmount' | 'shareAmount';

export interface InvoiceFinancialColumn {key: InvoiceFinancialKey; label: string}

export interface InvoiceFinancialComponent {
    key: InvoiceFinancialKey | keyof InvoiceAdjustmentTotals;
    label: string;
    amount: number;
}

/** The presenter accepts persisted numeric shares and the existing decimal-string preview contract. */
export interface InvoiceCalculationShare {
    registrationId?: number;
    name?: string;
    payerName?: string;
    isPaid?: boolean | number;
    baseShareAmount: number | string;
    extraAmount: number | string;
    invoiceCreditAmount: number | string;
    paymentCreditAmount?: number | string;
    shareAmount: number | string;
}

/** Plain presentation values keep formula rendering consistent without embedding HTML or PDF details. */
export interface InvoiceCalculationMetric {label: string; value: string}

export interface InvoiceCalculationTerm extends InvoiceCalculationMetric {
    operator?: '+' | '−' | '×' | '÷';
}

export interface InvoiceCalculationFormula {
    terms: InvoiceCalculationTerm[];
    result: InvoiceCalculationMetric;
    note?: string;
}

export interface InvoiceCalculationSection {
    key: string;
    title: string;
    description?: string;
    items?: string[];
    metrics?: InvoiceCalculationMetric[];
    formula?: InvoiceCalculationFormula;
}

export interface InvoiceCalculationDisplay {
    title: string;
    description?: string;
    sections: InvoiceCalculationSection[];
}

/** A factual overview lists the saved inputs and results; explanations and equations belong to the example. */
export interface InvoiceCalculationOverview {
    title: string;
    sections: Array<Pick<InvoiceCalculationSection, 'key' | 'title'> & {metrics: InvoiceCalculationMetric[]}>;
}

export interface InvoiceMoneyMetric {key: string; label: string; amount: number}

export interface InvoicePoolSummary {
    primary: InvoiceMoneyMetric[];
    details: InvoiceMoneyMetric[];
    saved: InvoiceMoneyMetric[];
}

/** Current-source amounts and saved shares are deliberately separate presentation inputs. */
export interface InvoicePoolSummaryInput {
    status?: string;
    needsRecalculation?: boolean;
    totalAmount?: number | string;
    invoiceAmount?: number | string;
    payableAmount?: number | string;
    openAmount?: number | string;
    outstandingAmount?: number | string;
    creditAmount?: number | string;
    additionalAmount?: number | string;
    surchargeOffsetAmount?: number | string;
    surcharges?: readonly InvoiceAdjustmentInput[];
    shares?: readonly InvoiceCalculationShare[];
    calculationSnapshot?: {explanation?: InvoiceCalculationExplanation; surcharges?: readonly InvoiceAdjustmentInput[]} | null;
}

/** One selected personal row is rendered lazily in the existing shared breakdown dialog. */
export interface InvoiceShareBreakdownData {
    components: InvoiceFinancialComponent[];
    calculation: InvoiceCalculationDisplay;
    notes: string[];
    statusLabel: string;
    needsRecalculation?: boolean;
    settledShareNotice?: InvoiceSettledShareNoticePresentation | null;
}

/** Minimal numeric evidence: no receipt contents, proof paths, or additional attendance dates. */
export interface InvoiceCalculationExplanation {
    version: 1;
    distributionMethod: InvoicePoolDistribution;
    roundUpShares: boolean;
    invoiceAmount: number;
    redistributedAmount: number;
    distributableAmount: number;
    assignedParticipants: number;
    exemptParticipants: number;
    attendanceUnits: number;
    eligibleAttendanceUnits: number;
    effectiveWeight: number;
    weightDenominator: string;
    contributions: InvoiceBaseContribution[];

    // Optional for older saved explanations. The frozen snapshot's adjustments are their fallback.
    adjustmentTotals?: InvoiceAdjustmentTotals;
}

export type InvoiceSettlementStatus = 'due' | 'refund' | 'settled';

export interface InvoiceSharePresentation {
    calculatedAmount: number;
    originalBalance: number;
    settledAmount: number;
    remainingAmount: number;
    status: InvoiceSettlementStatus;
    statusLabel: string;
    actionLabel: string;
}

export interface InvoiceSettlementNotice {
    eventTitle: string;
    poolName: string;
    eventUrl: string;
    actor: string;
    reason: 'closed' | 'recalculated' | 'requested' | 'responsibility-changed';
    needsRecalculation: boolean;
    explanation?: InvoiceCalculationExplanation;
    savedAdjustments?: readonly InvoiceAdjustmentInput[];
    payerName?: string;
    settledShareNotice?: InvoiceSettledShareNoticePresentation | null;
    share: Pick<EventInvoiceShare, 'baseShareAmount' | 'extraAmount' | 'invoiceCreditAmount'
        | 'paymentCreditAmount' | 'shareAmount' | 'isPaid' | 'note'> & {registrationId?: number};
}

/** Read-only export preferences affect presentation only; omitting the example never changes saved financial data. */
export interface InvoiceSharesPdfOptions {
    includeExampleCalculation?: boolean;
}

export interface InvoiceSharesPdfData {
    event: Pick<Event, 'title' | 'timezone'>;
    pool: Pick<EventInvoicePool, 'id' | 'name' | 'closedAt' | 'needsRecalculation'>;
    explanation?: InvoiceCalculationExplanation;
    savedAdjustments?: readonly InvoiceAdjustmentInput[];
    shares: Array<Pick<EventInvoiceShare, 'registrationId' | 'baseShareAmount' | 'extraAmount' | 'invoiceCreditAmount'
        | 'paymentCreditAmount' | 'shareAmount' | 'isPaid' | 'paidAt' | 'note'> & {name: string;
            settledShareNotice?: InvoiceSettledShareNoticePresentation | null}>;
    generatedAt: string;
    pdfOptions?: InvoiceSharesPdfOptions;
}

export type InvoiceLabels = ReturnType<typeof import('../backend/modules/invoice/wording').getInvoiceLabels>;

export interface PoolCalculationShare {
    registrationId: number;
    payerName: string;
    baseShareAmount: number | string;
    extraAmount: number | string;
    invoiceCreditAmount: number | string;
    paymentCreditAmount: number | string;
    shareAmount: number | string;
    isPaid: boolean;
    note?: string | null;
    baseCalculationLines?: string[];
    calculation?: InvoiceCalculationDisplay;
}

export interface PoolCalculationPreview {
    revision: number;
    shares: PoolCalculationShare[];
    labels?: InvoiceLabels;
    explanation?: InvoiceCalculationExplanation;
    settledRegistrationIds?: number[];
    basisLines?: string[];
    calculation?: InvoiceCalculationDisplay;
    totals?: {
        invoiceAmount: number;
        redistributedAmount: number;
        distributableAmount: number;
        allocatedBaseAmount: number;
        roundingDifference: number;
        adjustmentAmount: number;
        grossAmount: number;
        invoiceCreditAmount: number;
        expectedNetAmount: number;
        calculatedAmount: number;
        paymentCreditAmount: number;
        outstandingAmount: number;
        creditAmount: number;
    };
}

export type InvoiceProof = {path: string; originalName: string; mimeType: string} | null;

/** Organizer entry keeps its recorder audit separate from an optional participant who paid the invoice. */
export interface InvoiceOrganizerRequest {
    amount: number;
    description: string;
    registrationId?: number;
}

/** Locale catalogs retain the same stable keys while translated values remain unrestricted strings. */
export type InvoiceTextKey = keyof typeof import('../backend/modules/invoice/locales/en').englishInvoiceCatalog;

/** Only authored Finance Problem messages can annotate a controller rejection.
 * The generated contract remains the runtime code/status/parameter allowlist. */
export type InvoiceRejectionKey = Extract<import('./api/v1').components['schemas']['Problem'],
    {code: `FINANCE_${string}`}>['messageKey'] extends `finance.${infer Key}` ? Key : never;

export type InvoicePluralText = Readonly<{other: string} & Partial<Record<Intl.LDMLPluralRule, string>>>;

export type InvoiceCatalog = Readonly<Record<InvoiceTextKey, string | InvoicePluralText>>;

export type InvoiceTextParameters = Readonly<Record<string, string | number>>;

/** Per-call interface wording; existing invoice outputs retain their English default. */
export type InvoiceTextFormatter = (key: InvoiceTextKey, parameters?: InvoiceTextParameters) => string;

export type InvoiceStatus = 'NEW' | 'APPROVED' | 'REJECTED' | 'CLOSED' | 'RETRACTED';

export type InvoiceShareAmounts = {
    baseShareAmount: number;
    extraAmount: number;
    invoiceCreditAmount: number;
    shareAmount: number;
    isPaid: boolean;
    paymentCreditAmount?: number;
};

export type InvoicePayerContribution = {
    share: InvoiceCalculationShare;
    contribution: InvoiceCalculationExplanation['contributions'][number];
    contributions: InvoiceCalculationExplanation['contributions'];
    beneficiaryCount: number;
    features: number;
    ownRedistributedSurcharge: boolean;
};

export type InvoiceEmailOptions = {
    sendEmails?: boolean | 'on' | '';
    expectedRevision?: number;
};

export type InvoiceSubmissionRevision = {
    status: InvoicePoolSubmissionState;
    expectedRevision: number;
};

export type InvoiceRejectionStatus = 400 | 409;

export type InvoiceFilePathRow = {
    path: string;
};

export type InvoiceFileIdentityRow = {
    id: number;
    path: string;
};

export type InvoiceNullableCountRow = {
    value: number | string | null;
};

export type InvoicePreparedOperation<Result> = {
    result: Result;
};

export type InvoiceParticipantFactorRow = {
    registrationId: number;
    isExempt: boolean;
    factor: number;
};

export type InvoiceSurchargeRow = {
    registrationId: number;
    amount: number;
    note: string;
    subtractFromPool: boolean;
};

export type InvoiceTakeoverRow = {
    payerId: number;
    beneficiaryId: number;
};

export type InvoicePendingTakeoverRow = {
    payerRegistrationId: number;
    beneficiaryRegistrationId: number;
};

export type InvoicePoolLockAction<T> = (manager: EntityManager, pool: EventInvoicePool | null, event?: Event | null) => Promise<T>;

export type ProofMaintenanceLockOperation = 'acquire' | 'release';

/** Invoice Proof contracts. */

/** Durable lifecycle state is independent of invoice cascades. */
export type InvoiceProofFileState = 'STAGED' | 'ATTACHED' | 'DELETING' | 'QUARANTINING' | 'QUARANTINED' | 'RESTORING' | 'PRESERVED';

/** Business decisions execute while the DBAL retains this proof's row lock. */
export type InvoiceProofOperation<Result> = (manager: EntityManager, row: InvoiceProofFile | null) => Promise<Result>;

/** An explicitly selected inventory identifies bytes, target and database without credentials. */
export interface InvoiceProofReconciliationEntry {
    path: string;
    size: number;
    mtimeMs: number;
    device: string;
    inode: string;
    sha256: string;
}

export interface InvoiceProofReconciliationManifest {
    version: 1;
    id: string;
    createdAt: string;
    root: string;
    database: string;
    recoveryDays: number;
    files: InvoiceProofReconciliationEntry[];
    ignored: string[];
}

export interface InvoiceProofReconciliationResult {
    processed: number;
    skipped: number;
}

export type InvoiceProofReconciliationAction = (typeof invoiceProofReconciliationActions)[number];

export type InvoiceProofPath = {path: string};

export type InvoiceProofIdentity = {id: number; path: string};

export type InvoiceProofOwnershipMode = 'automatic' | 'reconciliation';
