/**
 * Assess Profile detachment and account deletion before the existing guarded identity writers.
 * Exact affected Profile identities bind confirmation privately. Projection uses the admitted
 * actor's current controlled Profile and keeps another Profile's retained data qualified.
 */

import type {EntityManager} from 'typeorm';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {IdentityNameEvidence, IdentityUsernameEvidence, ProfileDeactivationReview,
    ProfileRemovalReviewAction} from '../../../../types/server/IdentityTypes';
import type {PermissionRecipient} from '../../../../types/server/PermissionTypes';
import type {ProfileReferenceFact} from '../../../../types/server/UserTypes';
import type {NormalizedPermissionChangeReviewContract, NormalizedPermissionReviewAcknowledgementContract} from '../../../../types/shared/ApiSchemas';
import {sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {contractValidator} from '../../api/contracts';
import {ApiProblem} from '../../api/errors';
import {comparisonToken, requireFieldComparison} from '../../api/transport';
import {reviewAccountDeletion, reviewProfileDeactivation} from '../../identity/profiles/lifecycle';
import {captureFrontendSessionIdentity} from '../../lib/identity/frontendSession';
import {assessPermissionProfileRemoval} from './assessment';
import {permissionReviewMaterial} from './commands';
import {projectPermissionControlChange} from './projection';

/** Freeze the same current Session identity used for scope, projection and comparison. */
function captureAdmission(admission: ApiSessionAdmissionEvidence): ApiSessionAdmissionEvidence {
    return Object.freeze({...admission, identity: captureFrontendSessionIdentity(admission.identity)});
}

/** Establish actual controlling scope on the identity transaction before evaluating the permitted report. */
function removalViewer(admission: ApiSessionAdmissionEvidence, profiles: readonly ProfileReferenceFact[]): PermissionRecipient {
    const session = admission.identity;
    if (!session.profile) return {accountKind: 'anonymous', profileId: null};
    const profile = profiles.find(reference => sameUuid(reference.id, session.profile?.id));
    if (!profile) throw new ApiProblem('SESSION_CONTEXT_CHANGED');
    return {accountKind: session.auth?.user ? 'fullAccount' : 'guest', profileId: profile.id};
}

/**
 * Bind the affected roster and qualified consequences to the operation and current Session.
 * Private subject identifiers enter keyed comparison material without entering the report.
 */
async function prepareRemovalReview(manager: EntityManager, domain: string, confirmation: unknown,
    admission: ApiSessionAdmissionEvidence, profiles: readonly ProfileReferenceFact[],
    locale?: string): Promise<NormalizedPermissionChangeReviewContract> {
    const session = admission.identity;
    const recipient = removalViewer(admission, profiles);
    const assessment = await assessPermissionProfileRemoval(manager, profiles, recipient, locale);
    const report = await projectPermissionControlChange(manager, {session, recipient}, assessment);
    const material = permissionReviewMaterial({confirmation, sessionId: admission.sessionId, session,
        profiles: profiles.map(profile => uuidKey(profile.id)).sort()}, null, report);
    const reviewToken = comparisonToken(domain, recipient.profileId ?? admission.sessionId, session, {material});
    return {...report, prospectiveGroupIds: [], reviewToken};
}

/** Reject missing or unrelated acknowledgement before entering the identity writer. */
function confirmationToken(acknowledgement: NormalizedPermissionReviewAcknowledgementContract): string {
    if (!acknowledgement?.reviewToken) throw new ApiProblem('PRECONDITION_REQUIRED');
    if (!contractValidator('NormalizedPermissionReviewAcknowledgement')(acknowledgement) || acknowledgement.prospectiveGroupIds.length) {
        throw new ApiProblem('PRECONDITION_FAILED');
    }
    return acknowledgement.reviewToken;
}

/** Preview detachment on the selected Profile's existing guarded identity transaction. */
export function reviewPermissionProfileDeactivation(input: IdentityNameEvidence, evidence: ApiSessionAdmissionEvidence,
    locale?: string): Promise<NormalizedPermissionChangeReviewContract> {
    const admission = captureAdmission(evidence);
    const body = {name: input.name};
    return reviewProfileDeactivation(body, admission, (manager, profiles) =>
        prepareRemovalReview(manager, 'profile-deactivation-review', body.name, admission, profiles, locale));
}

/** Bind the reviewed intent before entering detachment and the original cleanup and delivery. */
export function preparePermissionProfileDeactivationConfirmation(input: IdentityNameEvidence, evidence: ApiSessionAdmissionEvidence,
    acknowledgement: NormalizedPermissionReviewAcknowledgementContract, locale?: string): ProfileDeactivationReview {
    const admission = captureAdmission(evidence);
    return {admission, confirm: confirmRemoval('profile-deactivation-review', input.name, admission, acknowledgement, locale)};
}

/** Preview the exact principal deletion and its retained roster without changing identity or delivering mail. */
export function reviewPermissionAccountDeletion(input: IdentityUsernameEvidence, evidence: ApiSessionAdmissionEvidence,
    locale?: string): Promise<NormalizedPermissionChangeReviewContract> {
    const admission = captureAdmission(evidence);
    const body = {username: input.username};
    return reviewAccountDeletion(body, admission, (manager, profiles) =>
        prepareRemovalReview(manager, 'account-deletion-review', body.username, admission, profiles, locale));
}

/** Prepare the comparison that the existing account deletion writer invokes on its held view. */
export function preparePermissionAccountDeletionConfirmation(input: IdentityUsernameEvidence, evidence: ApiSessionAdmissionEvidence,
    acknowledgement: NormalizedPermissionReviewAcknowledgementContract, locale?: string): ProfileRemovalReviewAction<void> {
    return confirmRemoval('account-deletion-review', input.username, captureAdmission(evidence), acknowledgement, locale);
}

/** Require an exact confirmation of the current report before either identity writer can proceed. */
function confirmRemoval(domain: string, submittedConfirmation: unknown, admission: ApiSessionAdmissionEvidence,
    acknowledgement: NormalizedPermissionReviewAcknowledgementContract, locale?: string): ProfileRemovalReviewAction<void> {
    const expected = confirmationToken(acknowledgement);

    /** A changed qualified report or owner roster requires explicit re-review before mutation. */
    return async function confirmControlRemoval(manager, profiles) {
        const current = await prepareRemovalReview(manager, domain, submittedConfirmation, admission, profiles, locale);
        requireFieldComparison(expected, current.reviewToken, ['material']);
    };
}
