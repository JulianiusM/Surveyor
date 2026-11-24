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


/**
 * Private Finance contracts for calculation inputs, saved provenance, signed settlement presentation and proof lifecycle.
 * Feature operations and DBAL pass real ORM entities or minimal row projections only inside the server. Calculation and
 * wording consumers share canonical API vocabularies and display contracts, while previews, saved snapshots and current
 * editable inputs remain distinct. Proof paths and reconciliation inventories are private operational evidence, never
 * browser download authority. These declarations perform no arithmetic, persistence, delivery or filesystem mutation.
 */

import type {FinanceCalculationContract, FinanceShareStatusContract, FinanceSubmissionStateContract, FinancePoolStatusContract, FinancePoolDistributionContract, FinanceInvoiceStatusContract, ProblemContract,
    FinanceShareNoticeContract, NormalizedPermissionReviewFinancialComponentContract} from '../shared/ApiSchemas';
import type {FinanceInvoiceReviewAction, FinanceCalculationSection, FinanceCalculationMetric, FinanceCalculationFormula, FinanceCalculationTerm} from '../shared/FinanceTypes';
import type {EventInvoicePool} from '../../backend/modules/database/entities/event/EventInvoicePool';
import type {EventRegistration} from '../../backend/modules/database/entities/event/EventRegistration';
import type {ParticipantRow} from './EventTypes';
import type {ApiSessionAdmissionEvidence} from './ApiServerTypes';
import type {EmailRecipient} from './EmailTypes';
import type {EntityManager} from 'typeorm';
import type {ApiOperationId} from '../shared/ApiTypes';
import type {getCalculationRows} from '../../backend/modules/database/services/EventInvoiceService';
import type {SessionLike} from './PermissionTypes';
import type {EventInvoiceShare} from '../../backend/modules/database/entities/event/EventInvoiceShare';
import type {Event} from '../../backend/modules/database/entities/event/Event';
import type path from 'node:path';
import type {InvoiceProofFile} from '../../backend/modules/database/entities/event/InvoiceProofFile';
import type {invoiceProofReconciliationActions} from '../../backend/modules/invoice/operations/requests';

/** Private calculation assembly over loaded pool/registration entities; arithmetic, persistence and authorization retain their separate owners. */

export type CalculationDto = {
    pool: EventInvoicePool;
    targetRegistrations: EventRegistration[];
    individualCosts: Map<number, InvoiceIndividualCost & Required<Pick<InvoiceIndividualCost, 'total'>>>;
    exemptIds: Set<number>;
    surchargeMap: Map<number, InvoiceCalculationSurcharge[]>;
    invoiceCreditMap: Map<number, number>;
    takeoverMap: Map<number, number>;
    participantMap: Map<string | number, ParticipantRow>;
};

/** One signed adjustment and its authored note, grouped by registration during the existing calculation. */
export type InvoiceCalculationSurcharge = {
    amount: number;
    note: string;
};

/** Mutable per-payer accumulation of beneficiary base costs, adjustments, credits and explanation notes before share persistence. */
export type InvoicePayerCalculation = {
    base: number;
    surcharges: number;
    invoiceCredits: number;
    notes: string[];
    beneficiaries: number[];
    detailNotes: string[];
};

/** Optional individual base-cost evidence used by calculation notes; absent fields retain the existing equal-cost fallback. */
export type InvoiceIndividualCost = {
    total?: number;
    days?: number;
    factor?: number;
};

/** An exact BigInt coefficient and decimal scale derived from an already admitted numeric weight, before money rounding. */
export type InvoiceDecimalValue = {
    coefficient: bigint;
    scale: number;
};

/** Registration-scoped attendance weight and bounded factor supplied to the one shared allocation algorithm. */
export type InvoiceWeightedParticipant = {
    registrationId: number;
    weight: number;
    factor: number;
};

/** An effective participant weight after applying the factor, still retaining its own decimal scale. */
export type InvoiceDecimalParticipant = {
    registrationId: number;
    coefficient: bigint;
    scale: number;
};

/** The same registration weight on the common integer scale used for exact allocation ratios. */
export type InvoiceIntegerWeightedParticipant = {
    registrationId: number;
    weight: bigint;
};

/** Optional PDF document-node identifier used for presentation links; it is not a financial or database identity. */
export type InvoicePdfNodeIdentity = {
    id?: string;
};

/** A notification query count consumed without exposing the selected recipient identities. */
export type InvoiceNotificationCount = {
    count: number;
};

/** Prepared messages grouped under one admitted email recipient; this grouping performs no delivery or authority check. */
export type InvoiceRecipientMessages = {
    recipient: EmailRecipient;
    messages: string[];
};

/** The signed amount and optional description included in an already selected adjustment notice. */
export type InvoiceAdjustmentNotification = {
    amount: number;
    description?: string;
};

/** Saved-pool notice reasons excluding the separately composed responsibility-change workflow. */
export type SavedPoolNoticeReason = Exclude<InvoiceSettlementNotice['reason'], 'responsibility-changed'>;

/** The three existing accepted-invoice change reasons used when describing recalculation consequences. */
export type SavedInvoiceChangeAction = 'corrected' | 'rejected' | 'retracted';

/** The actual DBAL calculation-row result, referenced directly so feature preparation cannot drift from its persistence input. */
export type CalculationRecords = Awaited<ReturnType<typeof getCalculationRows>>;

/** Whether reversing the current calculation requires another calculation or encountered changed external inputs. */
export type InvoiceRollbackOutcome = {
    needsRecalculation: boolean;
    externalChanges: boolean;
};

/** Run feature-owned pool decisions on the supplied locked transaction and nullable pool; rejection retains that transaction owner. */
export type InvoicePoolStateAction<Result> = (manager: EntityManager, pool: EventInvoicePool | null) => Promise<Result>;

/**
 * Name the shared Finance invoice-review intent used by existing server operation dispatch.
 * The browser selects the same vocabulary, while current permission, invoice-state and validation rules remain server owned.
 * No new request field, endpoint or transition is introduced by this alias.
 */
export type InvoiceReviewAction = FinanceInvoiceReviewAction;

/** The existing accept/reject review branch; selecting it does not satisfy current management or invoice-state admission. */
export type InvoiceReviewDecision = 'accept' | 'reject';

/** Canonical API operations whose finance invoice-review failures share the existing controller error projection. */
export type InvoiceReviewApiOperation = Extract<ApiOperationId, 'approveEventFinanceInvoice' | 'declineEventFinanceInvoice' | 'closeEventOrganizerInvoice' | 'reviseEventFinanceInvoice' | 'rejectAcceptedEventFinanceInvoice'>;

/** Captured management authority supplied only by admitted server callers.
 * Trusted internal operations may omit it; submitted bodies never select it. */
export interface InvoiceManagementContext {
    readonly eventId: string;
    readonly actor: SessionLike;
    readonly admission?: ApiSessionAdmissionEvidence;
}

/** Prepared Finance callers carry the same original Session into preflight and command commit. */
export type FinanceActor = SessionLike | {
    readonly actor: SessionLike;
    readonly admission: ApiSessionAdmissionEvidence;
};

/** One protected organizer read on the snapshot that established the Finance gate. */
export type FinanceOrganizerRead<Result> = (manager: EntityManager, event: Event) => Promise<Result>;

/** One participant read on the snapshot holding ordinary Event Read and the current registration. */
export type FinanceParticipantRead<Result> = (manager: EntityManager, event: Event, registration: EventRegistration) => Promise<Result>;

/** Exact registration and original Session selected before a participant command waits for its locks. */
export interface InvoiceParticipantContext {
    readonly eventId: string;
    readonly registrationId: number;
    readonly admission: ApiSessionAdmissionEvidence;
}

/** The audience-specific authority to recheck inside a shared pool operation. */
export type InvoicePoolAuthority = InvoiceManagementContext | InvoiceParticipantContext;

/** The shared API pool-state vocabulary used by server persistence and client presentation. */
export type InvoicePoolStatus = FinancePoolStatusContract;

/** Pools may start with organizer invoices alone or participant submissions; either state can close directly. */
export type InvoicePoolSubmissionState = FinanceSubmissionStateContract;

/** The shared authored distribution vocabulary; the calculation owner retains each mode's arithmetic. */
export type InvoicePoolDistribution = FinancePoolDistributionContract;

/** Versioned frozen calculation inputs and provenance saved with the shares; later editable inputs must not redefine a closed result. */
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

/** Minimal current registration/name read used only to select finance-owned counterpart display names. */
export interface InvoiceParticipantName {
    readonly id: number;
    readonly name: string | null;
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
export type InvoiceSettledShareNoticePresentation = FinanceShareNoticeContract;

/** The existing organizer or participant wording context for signed balance presentation. */
export type InvoiceBalanceAudience = 'organizer' | 'participant';

/** Coverage notifications describe applied registration pairs without exposing database takeover identifiers. */
export interface InvoiceTakeoverChange {
    payerId: number;
    beneficiaryId: number;
}

/** Added and removed applied payer/beneficiary pairs, kept separate from editable takeover-row identities. */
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

/** Optional submitted amount/description corrections; null and omission retain their distinct existing update meanings. */
export interface InvoiceCorrections {
    correctedAmount?: number | null;
    correctedDescription?: string | null;
}

/** Explicit confirmation and the expected invoice revision checked before a consequential accepted-invoice change. */
export interface ConfirmedInvoiceChange {
    confirmed: boolean;
    expectedRevision: number;
}

/** The complete corrected amount/description state selected for an existing invoice revision. */
export interface InvoiceRevision {
    correctedAmount: number | null;
    correctedDescription: string | null;
}

/** Calculated per-registration share values submitted to persistence before carried settlement/payment state is projected. */
export interface InvoiceSharePayload {
    registrationId: number;
    baseShareAmount: number;
    extraAmount: number;
    invoiceCreditAmount: number;
    shareAmount: number;
    note?: string | null;
}

/** A calculated share together with its projected carried credit and payment state; it does not execute settlement. */
export interface ProjectedInvoiceShare extends InvoiceSharePayload {
    paymentCreditAmount: number;
    isPaid: boolean;
    paidAt: Date | null;
}

/** The persisted fields needed to carry a prior share's settlement into recalculation, including compatibility with older payment metadata. */
export type PreviousInvoiceShare = Pick<EventInvoiceShare, 'registrationId' | 'shareAmount' | 'isPaid'>
    & Partial<Pick<EventInvoiceShare, 'paymentCreditAmount' | 'paidAt'>>;

/** The same exact integer ratios drive rounding and its explanation; BigInts serialize as strings. */
export interface InvoiceDistributionResult {
    amounts: Map<number, number>;
    totalWeight: string;
    weights: Map<number, string>;
}

/** Frozen participant and payer attribution for one base allocation, including the exact weight numerator used by explanations. */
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

/** Stable numeric share-component names used by server money columns and breakdown presentation. */
export type InvoiceFinancialKey = 'baseShareAmount' | 'extraAmount' | 'invoiceCreditAmount' | 'paymentCreditAmount' | 'shareAmount';

/** A selected financial component and its rendered column label, without an independent amount calculation. */
export interface InvoiceFinancialColumn {key: InvoiceFinancialKey; label: string}

/** One labeled signed amount drawn from a share component or preserved adjustment category. */
export interface InvoiceFinancialComponent extends Omit<NormalizedPermissionReviewFinancialComponentContract, 'key'> {
    key: InvoiceFinancialKey | keyof InvoiceAdjustmentTotals;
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

/**
 * Reuse the shared generated calculation metric for server formatting and document/email renderers.
 * Required label/value strings have one API owner instead of separate server and browser definitions.
 * This alias carries formatted presentation only and performs no numeric calculation.
 */
export type InvoiceCalculationMetric = FinanceCalculationMetric;

/**
 * Reuse the shared generated formula term, including its optional authored operator.
 * Server output helpers and browser rendering therefore consume identical labels, values and symbols.
 * Term construction remains in the existing formatter and changes no saved allocation.
 */
export type InvoiceCalculationTerm = FinanceCalculationTerm;

/**
 * Reuse the shared generated formula's terms, result metric and optional note for server output.
 * The existing formatter prepares the same values for browser, PDF and email consumers.
 * This alias supplies no second equation shape or arithmetic implementation.
 */
export type InvoiceCalculationFormula = FinanceCalculationFormula;

/**
 * Reuse the shared generated calculation section for all server output adapters.
 * Required key/title and optional description/items/metrics/formula keep their authored API shape.
 * The existing presentation owner selects complete sections without duplicating the browser contract.
 */
export type InvoiceCalculationSection = FinanceCalculationSection;

/**
 * Name the complete generated Finance calculation explanation produced by the existing server formatter.
 * Browser, PDF and email output retain the same required title/sections and optional description.
 * Saved numeric calculation evidence and private arithmetic inputs remain distinct server contracts.
 */
export type InvoiceCalculationDisplay = FinanceCalculationContract;

/** A factual overview lists the saved inputs and results; explanations and equations belong to the example. */
export interface InvoiceCalculationOverview {
    title: string;
    sections: Array<Pick<InvoiceCalculationSection, 'key' | 'title'> & {metrics: InvoiceCalculationMetric[]}>;
}

/** A named, labeled numeric amount for the existing pool-summary formatter. */
export interface InvoiceMoneyMetric {key: string; label: string; amount: number}

/** Prepared primary, detail and saved money groups; their separation prevents live inputs from replacing a saved calculation. */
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

/** Saved signed-balance presentation status from the same API contract used by browser ledger filters. */
export type InvoiceSettlementStatus = FinanceShareStatusContract;

/** Derived original, settled and remaining balances with shared status and action wording for one share. */
export interface InvoiceSharePresentation {
    calculatedAmount: number;
    originalBalance: number;
    settledAmount: number;
    remainingAmount: number;
    status: InvoiceSettlementStatus;
    statusLabel: string;
    actionLabel: string;
}

/** Prepared event/pool/share facts for an already selected settlement notification; private proof paths and receipt bytes are excluded. */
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

/** Selected saved financial facts and visible names for one PDF export; generation time and display options do not mutate the pool. */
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

/** The actual shared invoice-wording result, referenced from its formatter rather than copied into a second label contract. */
export type InvoiceLabels = ReturnType<typeof import('../../backend/modules/invoice/wording').getInvoiceLabels>;

/** One read-only preview row combining numeric share values, payer wording and optional prepared explanation. */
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

/** A revision-bound read-only preview and its optional totals/provenance; it is not a persisted calculation or permission to commit. */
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

/** An admitted proof upload's private path/name/media evidence, or explicit absence; this value grants no download authority. */
export type InvoiceProof = {path: string; originalName: string; mimeType: string} | null;

/** Organizer entry keeps its recorder audit separate from an optional participant who paid the invoice. */
export interface InvoiceOrganizerRequest {
    amount: number;
    description: string;
    registrationId?: number;
}

/** Locale catalogs retain the same stable keys while translated values remain unrestricted strings. */
export type InvoiceTextKey = keyof typeof import('../../backend/modules/invoice/locales/en').englishInvoiceCatalog;

/** Only authored Finance Problem messages can annotate a controller rejection.
 * The generated contract remains the runtime code/status/parameter allowlist. */
export type InvoiceRejectionKey = Extract<ProblemContract,
    {code: `FINANCE_${string}`}>['messageKey'] extends `finance.${infer Key}` ? Key : never;

/** A required plural fallback plus optional locale plural forms for the existing wording formatter. */
export type InvoicePluralText = Readonly<{other: string} & Partial<Record<Intl.LDMLPluralRule, string>>>;

/** The complete stable invoice-key catalog with translated strings or plural forms; this is wording, not business policy. */
export type InvoiceCatalog = Readonly<Record<InvoiceTextKey, string | InvoicePluralText>>;

/** Named scalar substitutions for invoice wording; contextual output owners still perform appropriate escaping. */
export type InvoiceTextParameters = Readonly<Record<string, string | number>>;

/** Per-call interface wording; existing invoice outputs retain their English default. */
export type InvoiceTextFormatter = (key: InvoiceTextKey, parameters?: InvoiceTextParameters) => string;

/** The shared API invoice-state vocabulary, reused rather than independently redeclared by server workflows. */
export type InvoiceStatus = FinanceInvoiceStatusContract;

/** Numeric share fields required by signed-balance presentation, with optional carried credit for older inputs. */
export type InvoiceShareAmounts = {
    baseShareAmount: number;
    extraAmount: number;
    invoiceCreditAmount: number;
    shareAmount: number;
    isPaid: boolean;
    paymentCreditAmount?: number;
};

/** The selected payer/beneficiary numeric evidence and feature flags used to choose a human calculation example. */
export type InvoicePayerContribution = {
    share: InvoiceCalculationShare;
    contribution: InvoiceCalculationExplanation['contributions'][number];
    contributions: InvoiceCalculationExplanation['contributions'];
    beneficiaryCount: number;
    features: number;
    ownRedistributedSurcharge: boolean;
};

/** Existing email-selection and revision input for a pool operation; options do not admit a recipient or bypass locked state checks. */
export type InvoiceEmailOptions = {
    sendEmails?: boolean | 'on' | '';
    expectedRevision?: number;
};

/** Submitted pool status plus the revision expected by the existing submission transition. */
export type InvoiceSubmissionRevision = {
    status: InvoicePoolSubmissionState;
    expectedRevision: number;
};

/** The existing input/conflict HTTP statuses accepted by finance rejection presentation. */
export type InvoiceRejectionStatus = 400 | 409;

/** Minimal private DBAL proof-path projection; consumers retain filesystem confinement and ownership checks. */
export type InvoiceFilePathRow = {
    path: string;
};

/** Minimal DBAL invoice identity plus private proof path for owned file-maintenance scans. */
export type InvoiceFileIdentityRow = {
    id: number;
    path: string;
};

/** Nullable numeric-or-text aggregate evidence returned by the configured SQL driver. */
export type InvoiceNullableCountRow = {
    value: number | string | null;
};

/** A prepared result wrapped by the existing proof-maintenance lock owner while its guarded work completes. */
export type InvoicePreparedOperation<Result> = {
    result: Result;
};

/** The selected registration's stored exemption and factor, without recalculating attendance weight. */
export type InvoiceParticipantFactorRow = {
    registrationId: number;
    isExempt: boolean;
    factor: number;
};

/** Raw per-registration signed adjustment facts, including whether the amount is redistributed from the pool. */
export type InvoiceSurchargeRow = {
    registrationId: number;
    amount: number;
    note: string;
    subtractFromPool: boolean;
};

/** The same finite payer/beneficiary identity shape used by applied-change reporting, returned as a DBAL row. */
export type InvoiceTakeoverRow = InvoiceTakeoverChange;

/** Planned coverage expressed with the same registration-pair identity as applied snapshot evidence. */
export type InvoicePendingTakeoverRow = InvoiceAppliedTakeover;

/** Run on the DBAL-owned pool transaction; the optional Event is supplied only by the existing Event-first management path. */
export type InvoicePoolLockAction<T> = (manager: EntityManager, pool: EventInvoicePool | null, event?: Event | null) => Promise<T>;

/** The two existing advisory-lock actions used by proof maintenance; callers own lock lifetime and cleanup. */
export type ProofMaintenanceLockOperation = 'acquire' | 'release';

/** Invoice Proof contracts. */

/** Durable lifecycle state is independent of invoice cascades. */
export type InvoiceProofFileState = 'STAGED' | 'ATTACHED' | 'DELETING' | 'QUARANTINING' | 'QUARANTINED' | 'RESTORING' | 'PRESERVED';

/** Business decisions execute while the DBAL retains this proof's row lock. */
export type InvoiceProofOperation<Result> = (manager: EntityManager, row: InvoiceProofFile | null) => Promise<Result>;

/** One inventoried file's byte and filesystem identity evidence; target root and database belong to the enclosing manifest. */
export interface InvoiceProofReconciliationEntry {
    path: string;
    size: number;
    mtimeMs: number;
    device: string;
    inode: string;
    sha256: string;
}

/** An explicitly selected database/root inventory and recovery horizon, used to admit reconciliation before filesystem mutation. */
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

/** Counts of processed and skipped inventory entries; they do not imply every stored proof was inspected. */
export interface InvoiceProofReconciliationResult {
    processed: number;
    skipped: number;
}

/** The existing authored reconciliation-action vocabulary, referenced from its runtime dispatcher. */
export type InvoiceProofReconciliationAction = (typeof invoiceProofReconciliationActions)[number];

/** Feature-facing name for the existing minimal private proof-path projection. */
export type InvoiceProofPath = InvoiceFilePathRow;

/** Feature-facing name for the existing invoice-identity/private-proof-path projection. */
export type InvoiceProofIdentity = InvoiceFileIdentityRow;

/** Automatic deletion checks protected/active owners; explicit reconciliation additionally checks every durable ledger owner. */
export type InvoiceProofOwnershipMode = 'automatic' | 'reconciliation';
