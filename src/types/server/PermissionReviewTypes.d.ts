/** Private, invocation-owned consequences of a fully qualified permission command. Never browser authority. */
import type {
    PermissionAdministrationContext, PermissionCellParent, PermissionGroupMutation,
    PermissionAssociationChange, PermissionAssociationContext,
    PermissionHeaderTarget, PermissionPolicyMutation, PermissionPolicyTarget,
    PermissionStoredGroup, PreparedPolicyRecord,
    PermissionPairResult, PermissionResourceReference, PermissionRecipient,
    PermissionAdministrationSave,
    PermissionStoredPair,
    PermissionOwnContribution,
    SessionLike,
} from './PermissionTypes';
import type {EntityManager} from 'typeorm';
import type {ProfileContributionSources} from './ContributionTypes';
import type {PermissionOwnContributions, PermissionFinanceContribution} from './FinanceContributionTypes';
import type {EventAttendanceSavePlan, EventRegistrationRemovalTarget} from './EventTypes';
import type {NormalizedPermissionChangeReviewContract, NormalizedPermissionLinkClaimPreviewContract, NormalizedPermissionReviewRegistrationContract} from '../shared/ApiSchemas';

/** Admitted consequences before the existing comparison owner adds its evidence and prospective identities. */
export type PermissionProjectedLocalChange = Omit<NormalizedPermissionChangeReviewContract, 'reviewToken' | 'prospectiveGroupIds'>;

/** Command-specific comparison inputs. Keep qualified material private to the existing keyed receipt. */
export interface PermissionReviewMaterialOptions {
    readonly prospectiveGroupIds?: readonly string[];
    readonly claim?: boolean;
    readonly directed?: PermissionDirectedReviewEvidence;
    readonly limitedFinanceTargetProfileId?: string;
}

/** Mixed Access may depend on the actual governing Event even when the draft submits no association edit. */
export interface PermissionMixedAccessEvidence {
    readonly directed: PermissionDirectedReviewEvidence;
    readonly eventId: string | null;
}

/** The Event organizer's finance basis belongs only to confirmation; the wire carries the admitted report. */
export interface PermissionOrganizerRemovalProjection {
    readonly report: PermissionProjectedLocalChange;
    readonly financeVisible: boolean;
}

/** Consume one freshly reviewed offer using the current locked receiver and resource transaction. */
export type PermissionLinkClaimAction<Result> = (manager: EntityManager, plan: PermissionPreparedLocalSave,
    preview: NormalizedPermissionLinkClaimPreviewContract, offerId: string) => Promise<Result>;

/** Raw exact-scope scalar selection for actual sources and committed relationships. */
export interface PermissionReviewSubjectRow { readonly profileId: string | null; }
export interface PermissionReviewSubjectCandidates {
    readonly referencedProfileIds: readonly string[];
}

/** Source-owned identifying context; the feature still decides whether its actual viewer may receive it. */
export interface PermissionReviewRootHeader {
    readonly resource: PermissionResourceReference;
    readonly title: string;
    readonly description: string | null;
    readonly ownerProfileId: string | null;
    readonly ownerName: string | null;
}

export interface PermissionReviewRootRow {
    readonly id: string;
    readonly title: string;
    readonly description: string | null;
    readonly ownerProfileId: string | null;
    readonly actualOwnerId: string | null;
    readonly ownerName: string | null;
}

/** Exact source relationship admission, without a whole-roster grant or hidden-person total. */
export interface PermissionContributionReviewVisibility {
    readonly visible: boolean;
    readonly passengers?: readonly string[];
}

/** Exact final policy effect; absent headers and unchanged policies have no fabricated writes. */
export type PermissionPreparedPolicyEffect = {
    readonly operation: 'remove';
    readonly target: PermissionHeaderTarget;
} | {
    readonly operation: 'store';
    readonly target: PermissionPolicyTarget;
    readonly parent: PermissionCellParent | null;
    readonly prepared: PreparedPolicyRecord;
    readonly createdBy?: number;
};

/** One actual Group's final fields, with its unchanged policy frame left untouched. */
export type PermissionPreparedGroupEffect = {
    readonly operation: 'create';
    readonly group: PermissionStoredGroup;
    readonly prepared: PreparedPolicyRecord;
} | {
    readonly operation: 'update';
    readonly group: PermissionStoredGroup;
    readonly name?: string;
    readonly members?: readonly string[];
    readonly policy?: PermissionPreparedPolicyEffect;
} | {
    readonly operation: 'delete';
    readonly group: PermissionStoredGroup;
};

/** Qualified local effects shared by assessment and the sole transactional persistence continuation. */
export interface PermissionPreparedLocalSave {
    readonly resource: PermissionAdministrationContext['resource'];
    readonly policies: readonly PermissionPreparedPolicyEffect[];
    readonly groups: readonly PermissionPreparedGroupEffect[];
    readonly association?: PermissionPreparedAssociationEffect;
}

/** Qualified final real association/acceptance effects from the existing linkage business owner. */
export interface PermissionPreparedAssociationEffect {
    readonly resource: PermissionResourceReference;
    readonly previousEventId: string | null;
    readonly eventId: string | null;
    readonly acceptedPairs: readonly PermissionStoredPair[];
    readonly relationshipChanged: boolean;
    readonly acceptanceChanged: boolean;
}

/** Consume one exact qualified association effect and captured intent during its original actor and root transaction. */
export type PermissionPreparedAssociationAction<Result> = (manager: EntityManager, context: PermissionAssociationContext,
    effect: PermissionPreparedAssociationEffect, captured: PermissionAssociationChange) => Promise<Result>;

/** Captured drafts, not validated effects or permission to apply them. */
export interface PermissionLocalSaveDraft {
    readonly policies: readonly PermissionPolicyMutation[];
    readonly groups: readonly PermissionGroupMutation[];
}

/** Complete private current/proposed results retain winning sources for later admitted explanation. */
export interface PermissionSubjectResourceChange {
    readonly resource: PermissionResourceReference;

    /** The subject can have no controller before a transfer or after detachment. */
    readonly before: readonly PermissionPairResult[] | null;
    readonly proposed: readonly PermissionPairResult[] | null;

    /** Qualification through a separately intended effect in a combined audience draft. */
    readonly reviewPairs?: ReadonlySet<string>;
}

/** No-current-controller is factual absence, not an invented anonymous/Guest Session. */
export interface PermissionSubjectAssessment {
    readonly profileId: string;
    readonly recipient: PermissionRecipient | null;

    /** A genuine new controller can affect retained sources even when policy winners stay the same. */
    readonly controllerChanged?: true;

    /** Source effects that differ even when every permission pair keeps its current winner. */
    readonly registrationEffects?: readonly PermissionRegistrationContributionEffect[];
    readonly access: readonly PermissionSubjectResourceChange[];
    readonly sources: ProfileContributionSources;
    readonly contributions: PermissionOwnContributions | null;
    /** Retained sources without a current controller are still validated and inventoried privately. */
    readonly uncontrolledFinance: readonly PermissionAssessmentFinancialSources[];
    readonly uncontrolledRecords: readonly PermissionOwnContribution[];
}

export interface PermissionAssessmentFinancialSources {
    readonly resource: PermissionResourceReference;
    readonly registrationId: number;
    readonly records: readonly PermissionFinanceContribution[];
}

/** Exact effect on one actual Event registration or one finance record. A new registration has no numeric ID yet. */
export interface PermissionRegistrationContributionEffect {
    readonly resource: PermissionResourceReference;
    readonly registrationId: number | null;
    readonly before: PermissionOwnContribution | PermissionFinanceContribution | null;
    readonly proposed: NormalizedPermissionReviewRegistrationContract | PermissionFinanceContribution | null;
}

/** The original attendance writer's qualified data or the exact current cancellation/removal rows. */
export type PermissionEventRegistrationChange = {
    readonly kind: 'save';
    readonly plan: EventAttendanceSavePlan;
    readonly registrationId: number | null;
} | {
    readonly kind: 'remove';
    readonly removal: EventRegistrationRemovalTarget;
    readonly registrationIds: readonly number[];
};

/** Current actor or receiver authority, independent of the subject being reviewed. */
export interface PermissionReviewViewer {
    readonly recipient: PermissionRecipient;
    readonly session: SessionLike;
}

/** Local review adds qualified Access disclosure to the current viewer where the command owns that basis. */
export interface PermissionReviewLocalDisclosure {
    readonly context: Pick<PermissionAdministrationContext, 'resource' | 'authority' | 'access' | 'write'>;
    readonly groupsVisible: boolean;
}

/** Collect permitted material effects of actual Personal edits during the same mixed Access projection. */
export interface PermissionDirectedReviewEvidence {
    readonly targets: ReadonlyMap<string, ReadonlySet<string>>;
    readonly onlyNamed: boolean;
    readonly accessChanges: {profileId: string; change: NormalizedPermissionChangeReviewContract['accessChanges'][number]}[];
    readonly contributions: {profileId: string; change: NormalizedPermissionChangeReviewContract['contributions'][number]}[];
}

/** Supply only the admitted operation's coverage and callback-local comparison needs to the shared projector. */
export interface PermissionReviewProjectionOptions {
    readonly complete?: boolean;
    readonly local?: PermissionReviewLocalDisclosure;
    readonly independentGroups?: boolean;
    readonly directed?: PermissionDirectedReviewEvidence;
    readonly organizerRemoval?: {readonly eventId: string; readonly financeVisible: boolean};
}

/** Private source-complete consequence assessment; callers must independently project the actual viewer. */
export interface PermissionLocalChangeAssessment {
    readonly scope: readonly PermissionResourceReference[];
    readonly subjects: readonly PermissionSubjectAssessment[];
}

/** Continuation on the existing admission transaction; it may read assessment or persist that same plan. */
export type PermissionPreparedLocalSaveAction<Result> = (manager: EntityManager, context: PermissionAdministrationContext,
    plan: PermissionPreparedLocalSave, captured: PermissionAdministrationSave) => Promise<Result>;
