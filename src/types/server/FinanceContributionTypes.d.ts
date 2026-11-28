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
    NormalizedPermissionReviewCoverageContract, NormalizedPermissionCommitmentGroupContract,
    NormalizedPermissionContributionRecordContract,
} from '../shared/ApiSchemas';
import type {InvoiceFinancialComponent} from './InvoicePoolTypes';
import type {InvoiceSettledShareNoticePresentation} from './InvoicePoolTypes';
import type {PermissionOwnContribution, PermissionOwnContributionContext} from './PermissionTypes';
import type {ProfileContributionEventAnchor, ProfileContributionPosition, ProfileGroupedDriversPosition} from './ContributionTypes';
import type {Event} from '../../backend/modules/database/entities/event/Event';
import type {EventInvoice} from '../../backend/modules/database/entities/event/EventInvoice';
import type {EventInvoicePool} from '../../backend/modules/database/entities/event/EventInvoicePool';
import type {EventRegistration} from '../../backend/modules/database/entities/event/EventRegistration';

/** A private seek independent of the resource ID, with a separate window for saved rows within one pool. */
export interface ContributionSettlementPosition {
    readonly poolId: string;
    readonly registrationId: number;
    readonly afterShare?: number;
}

/** Current families use their native stable source keys; encrypted browser continuations carry this position. */
export type ContributionPagePosition = ProfileContributionPosition
    | {readonly kind: 'invoices'; readonly after?: number; readonly root?: string}
    | {readonly kind: 'settlement'; readonly after?: ContributionSettlementPosition}
    | {readonly kind: 'drivers'; readonly after?: ProfileGroupedDriversPosition}
    | {readonly kind: 'finance'; readonly after?: GroupedFinanceContributionPosition};

/** Continue within one admitted Event or the standalone tail of the same filtered list. */
export interface ContributionEventPagePosition {
    readonly event: ProfileContributionEventAnchor | null;
    readonly position: ContributionPagePosition;
}

/** Compare actual own invoices and saved responsibility within the same pool before moving to a later pool. */
export type GroupedFinanceContributionPosition =
    | {readonly kind: 'invoice'; readonly poolId: string; readonly invoiceId: number}
    | GroupedSettlementContributionPosition;

/** One actual registered responsibility, optionally backed by a saved share. */
export interface GroupedSettlementContributionPosition {
    readonly kind: 'settlement';
    readonly poolId: string;
    readonly registrationId: number;
    readonly shareId: number;
}

/** Finance selects a bounded native key and hydrates the corresponding guarded record. */
export type GroupedFinanceContributionCandidate =
    | (Extract<GroupedFinanceContributionPosition, {kind: 'invoice'}> & {readonly invoice: EventInvoice})
    | GroupedSettlementContributionPosition;

/** Raw qualifying settlement key. A zero share marks membership without a saved share. */
export interface GroupedSettlementSourceKey {
    readonly poolId: string;
    readonly registrationId: string | number;
    readonly shareId: string | number;
}

/** Browser group metadata accompanies a contiguous segment of already admitted records. */
export interface PreparedCommitmentGroup {
    readonly group: NormalizedPermissionCommitmentGroupContract;
    readonly records: NormalizedPermissionContributionRecordContract[];
}

/** Finance projects the exact selected source before the shared owner adds its own admitted Event context. */
export interface SelectedFinanceContribution {
    readonly record: PermissionFinanceContribution;
    readonly event: Event;
}

/** Current exact settlement candidate and a single lookahead across eligible saved relationships. */
export interface SelectedContributionSettlementPool {
    readonly pool: EventInvoicePool;
    readonly registration: EventRegistration;
    readonly hasLater: boolean;
}

/** Finance's exact bounded rows plus its own native source seek. */
export interface SelectedFinanceContributionPage<Position> {
    readonly records: SelectedFinanceContribution[];
    readonly next: Position | null;
}

/** The shared feature window after composing current resource context and before encrypting the seek. */
export interface PermissionOwnContributionWindow {
    readonly records: PermissionOwnContributions['records'];
    readonly next?: ContributionPagePosition;
}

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
    {readonly kind: 'own-invoice'; readonly sourceId: number; readonly invoice: PermissionContributionInvoice;
        readonly registrationId: number; readonly canRetract: boolean; readonly canClose: boolean}
    | {readonly kind: 'financial-participation'; readonly sourceId: string;
        readonly membership: PermissionContributionMembership | null;
        readonly allocation: PermissionContributionAllocation | null;
        readonly adjustments: readonly PermissionContributionAdjustment[];
        readonly coverageKnown: boolean;
        readonly settledShareNotice: InvoiceSettledShareNoticePresentation | null;
        readonly coveredBy: Readonly<NormalizedPermissionReviewCoverageContract> | null;
        readonly payer: PermissionContributionPayer | null}
);

/** Exact own invoice with retained context and private original action-eligibility evidence. */
export type PermissionOwnInvoice = PermissionOwnContributionContext & Extract<PermissionFinanceContribution, {kind: 'own-invoice'}>;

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
