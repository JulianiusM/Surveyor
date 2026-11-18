/**
 * Private retained-own finance projections composed by the shared contribution reader.
 * Existing finance wire and presentation contracts own invoice/share/amount meaning. These types add
 * only source context and explicitly identified current-versus-saved participation, without granting
 * mutations, exposing raw calculation snapshots or creating another retention store.
 */

import type {
    NormalizedPermissionReviewPoolContract, NormalizedPermissionReviewInvoiceContentContract,
    NormalizedPermissionReviewMembershipContract, NormalizedPermissionReviewAllocationContract,
    NormalizedPermissionReviewAdjustmentContract, NormalizedPermissionReviewPayerContract,
    NormalizedPermissionReviewCoverageContract,
} from '../shared/ApiSchemas';
import type {InvoiceFinancialComponent} from './InvoicePoolTypes';
import type {InvoiceSettledShareNoticePresentation} from './InvoicePoolTypes';
import type {PermissionOwnContribution, PermissionOwnContributionContext} from './PermissionTypes';

/** Internal handle consumed by the existing guarded own-invoice proof reader, never a filesystem path. */
export interface PermissionContributionProof {
    readonly eventId: string;
    readonly poolId: string;
    readonly invoiceId: number;
}

/** Source-owned pool identification does not expose its complete roster or global accounting inputs. */
export type PermissionContributionPool = Readonly<NormalizedPermissionReviewPoolContract>;

/** An invoice's existing presentation without unqualified mutation flags, contacts or a transport URL. */
export type PermissionContributionInvoice = Readonly<Omit<NormalizedPermissionReviewInvoiceContentContract, 'hasProof'>>
    & {readonly proof: PermissionContributionProof | null};

/** A source relationship remains distinct from unknown historical factor/exemption evidence. */
export type PermissionContributionMembership = Readonly<NormalizedPermissionReviewMembershipContract>;

/** Only the subject's applied allocation is selected from the complete saved calculation. */
export type PermissionContributionAllocation = Readonly<NormalizedPermissionReviewAllocationContract>;

/** Exact source-owned own adjustment; no unrelated participant's input is projected. */
export type PermissionContributionAdjustment = Readonly<NormalizedPermissionReviewAdjustmentContract>;

/** Payer rows reuse existing finance presentation/components; a beneficiary does not acquire its payer's balance. */
export type PermissionContributionPayer = Readonly<Omit<NormalizedPermissionReviewPayerContract, 'components'>>
    & {readonly components: readonly InvoiceFinancialComponent[]};

/** Financial facts without their containing Event context, supplied only after module relationship validation. */
export type PermissionFinanceContribution = {readonly pool: PermissionContributionPool} & (
    {readonly kind: 'own-invoice'; readonly sourceId: number; readonly invoice: PermissionContributionInvoice}
    | {readonly kind: 'financial-participation'; readonly sourceId: string;
        readonly membership: PermissionContributionMembership | null;
        readonly allocation: PermissionContributionAllocation | null;
        readonly adjustments: readonly PermissionContributionAdjustment[];
        readonly coverageKnown: boolean;
        readonly settledShareNotice: InvoiceSettledShareNoticePresentation | null;
        readonly coveredBy: Readonly<NormalizedPermissionReviewCoverageContract> | null;
        readonly payer: PermissionContributionPayer | null}
);

/** Actual input to Finance's registration review. Save carries the exact writer row or a new-row absence;
 * removal carries only the matching existing source IDs selected by the owning Event operation. */
export type EventRegistrationFinanceChange = {
    readonly kind: 'save';
    readonly profileId: string;
    readonly registrationId: number | null;
} | {
    readonly kind: 'remove';
    readonly registrationIds: readonly number[];
};

/** One actual registration's contribution transition, or a new enrollment with no allocated row ID. */
export interface EventRegistrationFinanceRecordChange {
    readonly profileId: string;
    readonly registrationId: number | null;
    readonly before: readonly PermissionFinanceContribution[];
    readonly proposed: readonly PermissionFinanceContribution[];
}

/** Private source evidence for registration review. Pending physical rows may have no rendered counterpart. */
export interface EventRegistrationFinanceReview {
    readonly registrations: readonly EventRegistrationFinanceRecordChange[];
    readonly pools: readonly {
        readonly poolId: string;
        readonly enrollDefault: boolean;
        readonly removedAssignmentIds: readonly number[];
        readonly removedInvoiceIds: readonly number[];
        readonly removedShareIds: readonly number[];
        readonly removedSurchargeIds: readonly number[];
        readonly removedTakeoverIds: readonly number[];
    }[];
}

/** Select a finance relationship removed by the exact registration cascade being assessed. */
export type RegistrationFinanceRemovalPredicate<Row> = (row: Row) => boolean;

/** Complete current own-source composition, separate from coordinator, transfer or consequence assessment. */
export interface PermissionOwnContributions {
    readonly scope: 'own-current-sources';
    readonly records: readonly (PermissionOwnContribution | (PermissionOwnContributionContext & PermissionFinanceContribution))[];
}
