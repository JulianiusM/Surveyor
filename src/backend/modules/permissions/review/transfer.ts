/**
 * Review and confirm same-Profile transfers on the identity owner's held database view. Each review
 * assesses complete sources, then binds only the consequences the current receiver may see. The
 * existing identity operation retains token consumption, persistence and former-owner cleanup.
 */

import type {EntityManager} from 'typeorm';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {ProfileCleanupPreparation, ProfileMigrationReview, ProfileTransferReviewPresentation} from '../../../../types/server/IdentityTypes';
import type {NormalizedPermissionChangeReviewContract, NormalizedPermissionReviewAcknowledgementContract} from '../../../../types/shared/ApiSchemas';
import {uuidKey} from '../../../../common/lib/uuid';
import {contractValidator} from '../../api/contracts';
import {ApiProblem} from '../../api/errors';
import {comparisonToken, requireFieldComparison} from '../../api/transport';
import {migrateProfile, reviewProfileMigration} from '../../identity/profiles/lifecycle';
import {assessPermissionProfileTransfer} from './assessment';
import {permissionReviewMaterial} from './commands';
import {projectPermissionControlChange} from './projection';

/**
 * Assess both branches from complete current sources, then project through the receiver's actual authority.
 * Bind the migration capability and the exact admitted receiving Session to that projected material.
 * A change solely in hidden sources must not change the acknowledgement when the permitted report is the same.
 */
async function prepareTransferReview(manager: EntityManager, migration: ProfileMigrationReview, token: string,
    locale?: string): Promise<NormalizedPermissionChangeReviewContract> {
    const session = migration.admission.identity;
    const assessment = await assessPermissionProfileTransfer(manager, migration, locale);
    const report = await projectPermissionControlChange(manager, {session, recipient: migration.viewer}, assessment);

    // The target UUID stays in keyed material. The outer comparison uses the known receiving Profile.
    const material = permissionReviewMaterial({credential: token, sessionId: migration.admission.sessionId, session,
        targetProfileId: uuidKey(migration.profile.id)}, null, report);
    const reviewToken = comparisonToken('profile-transfer-review', uuidKey(migration.viewer.profileId), session, {material});
    return {...report, prospectiveGroupIds: [], reviewToken};
}

/**
 * Preview the exact transfer using the receiver's current Session and the actual capability source.
 * Return proposed consequences and their opaque confirmation without changing Profile control.
 */
export function reviewPermissionProfileTransfer(token: string, admission: ApiSessionAdmissionEvidence,
    locale?: string): Promise<NormalizedPermissionChangeReviewContract>;

/** Compose the completed report with the identity owner's separate presentation on the same held read. */
export function reviewPermissionProfileTransfer<Result>(token: string, admission: ApiSessionAdmissionEvidence, locale: string | undefined,
    present: ProfileTransferReviewPresentation<NormalizedPermissionChangeReviewContract, Result>): Promise<Result>;

/** Use the same current read and permission review regardless of whether identity presentation is requested. */
export function reviewPermissionProfileTransfer<Result>(token: string, admission: ApiSessionAdmissionEvidence, locale?: string,
    present?: ProfileTransferReviewPresentation<NormalizedPermissionChangeReviewContract, Result>):
    Promise<NormalizedPermissionChangeReviewContract | Result> {
    return reviewProfileMigration(token, admission, async function presentReview(manager, migration, profile, previousOwner) {
        const report = await prepareTransferReview(manager, migration, token, locale);
        return present ? present(profile, previousOwner, report) : report;
    });
}

/**
 * Verify the confirmed transfer consequences against the fresh identity transaction's view.
 * The identity owner checks expiry and applies the move after evidence matches, with the
 * caller's result prepared inside the same transaction. Later independent edits follow normal evaluation.
 */
export async function saveReviewedPermissionProfileTransfer<Result>(token: string, admission: ApiSessionAdmissionEvidence,
    acknowledgement: NormalizedPermissionReviewAcknowledgementContract, prepareResult: ProfileCleanupPreparation<Result>,
    locale?: string): Promise<Result> {
    if (!acknowledgement?.reviewToken) throw new ApiProblem('PRECONDITION_REQUIRED');
    if (!contractValidator('NormalizedPermissionReviewAcknowledgement')(acknowledgement) || acknowledgement.prospectiveGroupIds.length) {
        throw new ApiProblem('PRECONDITION_FAILED');
    }
    const expected = acknowledgement.reviewToken;

    // The held view is the cutoff. The comparison runs before the original writer receives control.
    return migrateProfile(admission, token, prepareResult, async function confirmTransfer(manager, migration) {
        const current = await prepareTransferReview(manager, migration, token, locale);
        requireFieldComparison(expected, current.reviewToken, ['material']);
    });
}
