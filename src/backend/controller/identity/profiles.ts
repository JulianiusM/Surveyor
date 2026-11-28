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
 * Coordinates Profile settings, selection, transfer, deactivation and account-removal responses.
 * Identity and permission features own the rules and review fences used by these workflows.
 * This controller binds admitted actors to those operations, prepares reply receipts and updates Session authority
 * through the existing completion mechanisms. It never selects another person’s current Profile.
 */

import type {
    AccountDeletionInputContract,
    ApiOperationMap,
    NormalizedPermissionChangeReviewContract,
    NormalizedPermissionReviewAcknowledgementContract,
    PageEntryOutcomeContract,
    ProfileDeactivationInputContract,
    ProfileManagementContract,
    ProfileMigrationPreviewContract,
    ProfileMigrationPreviewOutcomeContract,
    ProfileMigrationTokenContract,
    ProfileSettingsContract,
    ProfileWorkflowCompletionContract,
    ProfileWorkflowEntryContract,
} from '../../../types/shared/ApiSchemas';
import type {ProfileWorkflowWorkflowKind} from '../../../types/shared/IdentityPresentationTypes';
import type {ProfileWorkflowNoticeKind, ProfileMigrationTokenPreparation} from '../../../types/server/UserTypes';
import {Request} from 'express';
import type {EntityManager} from 'typeorm';
import {Guest} from '../../modules/database/entities/user/Guest';
import {Profile} from '../../modules/database/entities/user/Profile';
import {User} from '../../modules/database/entities/user/User';
import * as userService from '../../modules/database/services/UserService';
import {requireIdentityName} from '../../modules/identity/validation';
import {selectAccountProfile} from '../../modules/identity/profiles/selection';
import {
    deactivateProfile as identityDeactivateProfile,
    updateProfile,
    issueMigrationToken,
    migrateProfile,
    isDeactivationOwnershipRejection,
    prepareAccountDeletion,
    deliverPreparedIdentityEmails
} from '../../modules/identity/profiles/lifecycle';
import {ExpectedError, ValidationError} from '../../modules/lib/errors';
import {persistSession} from '../../modules/lib/identity/session';
import {rotateFrontendSessionContext} from '../../modules/lib/identity/frontendSession';
import {safeFrontendReturn} from '../../../common/lib/frontendIdentity';
import type {IdentityCompletionOptions, IdentityCompletionReceipt, IdentityTransitionOptions, ProfileDeactivationExecution,
    ProfileDeactivationPresentation, ProfileOwnerCleanup, ProfileRemovalReviewAction, ProfileTransferExecution,
    ProfileWorkflowPreparation} from '../../../types/server/IdentityTypes';
import type {MessageKey} from '../../../types/shared/LocalizationTypes';
import {ApiProblem} from '../../modules/api/errors';
import {captureApiSessionAdmission} from '../../modules/api/session';
import {reviewPermissionProfileTransfer, saveReviewedPermissionProfileTransfer} from '../../modules/permissions/review/transfer';
import {preparePermissionAccountDeletionConfirmation, preparePermissionProfileDeactivationConfirmation,
    reviewPermissionAccountDeletion, reviewPermissionProfileDeactivation} from '../../modules/permissions/review/controlRemoval';
import * as oidc from '../../modules/identity/authentication/oidcProtocol';
import type {SessionLike} from '../../../types/server/PermissionTypes';
import {getAccountPageEntry} from './authentication';
import {commitIdentityCompletion} from './completion';

/** Direct callers retain the original English suffix, including its empty value.
 * Only the existing controller's semantic result selects this presentation. */
function profileOwnerCleanupMessage(cleanup: ProfileOwnerCleanup): string {
    if (cleanup === 'account-deleted') return 'Previous user account permanently deleted!';
    if (cleanup === 'guest-deleted') return 'Previous guest account permanently deleted!';
    return '';
}

/** Coordinate shared deactivation and preserve the native string receipt, including its existing cleanup suffix. */
export function deactivateProfile(body: any, session: Request['session']): Promise<string>;

/** Return the same completed former-owner cleanup fact for typed presentation without parsing the native English receipt. */
export function deactivateProfile(body: any, session: Request['session'], presentation: ProfileDeactivationPresentation): Promise<ProfileOwnerCleanup>;

/** Preserve confirmation, ownership removal and former-owner cleanup.
 * The optional API projection reports facts after the same completed sequence;
 * default callers retain their exact original string and trailing empty suffix. */
export async function deactivateProfile(body: any, session: Request['session'], presentation?: ProfileDeactivationPresentation): Promise<string> {

    // The feature owns confirmation, detach and cleanup; this controller selects presentation only.
    const cleanup = await identityDeactivateProfile(body, session);
    return presentation === 'facts' ? cleanup : `Profile successfully deactivated. ${profileOwnerCleanupMessage(cleanup)}`;
}

/**
 * Select an account-owned profile, or its existing default, before replacing the
 * active profile. The optional API guard rechecks the originally admitted context
 * after persistence reads; profile selection and diagnostics remain unchanged.
 */
export async function changeActiveProfile(session: Request['session'], profileId?: string, beforeTransition?: NonNullable<IdentityTransitionOptions['beforeTransition']>,
    manager?: EntityManager) {
    const profile = await selectAccountProfile(session, profileId, manager);

    // Reads may have waited while another tab changed identity. Only current
    // admission permits replacing the profile and rotating/persisting its context.
    await beforeTransition?.();
    session.profile = profile;
    rotateFrontendSessionContext(session);
    await persistSession(session);
}

/** Commit an account-owned profile selection with its prepared frontend completion, preserving shared rules. */
export async function changeActiveProfileWithSession<Result>(profileId: string, req: Request,
    options: IdentityCompletionOptions<Result>): Promise<IdentityCompletionReceipt<Result>> {

    /** Keep profile ownership reads and the eventual session write on the same locked manager. */
    async function prepareProfileChange(manager: EntityManager, session: Request['session']): Promise<Result> {
        await changeActiveProfile(session, profileId, undefined, manager);
        return options.prepareResult(session, manager);
    }
    return commitIdentityCompletion(req, options.context, prepareProfileChange, true);
}

/** Complete current-profile fields, required Session refresh and the prepared
 * acknowledgement together, preserving the admitted generation without rotation. */
export async function updateProfileWithSession<Result>(body: any, req: Request,
    options: IdentityCompletionOptions<Result>): Promise<IdentityCompletionReceipt<Result>> {

    /** The existing completion owner supplies current staged authority and one manager. */
    async function prepareProfileEdit(manager: EntityManager, session: Request['session']): Promise<Result> {

        // Shared feature policy checks locked ownership and saves the fields;
        // only this completion coordinator installs their required Session view.
        session.profile = await updateProfile(body, session, manager);
        return options.prepareResult(session, manager);
    }
    return commitIdentityCompletion(req, options.context, prepareProfileEdit, true);
}

/** Read the supplied account's Profile roster through DBAL; callers must supply their already admitted account identity. */
export async function getProfilesForUser(userId: number) {
    return await userService.getProfilesForUser(userId);
}

/** Reject the original blank-name case before creating an account-owned profile;
 * selection and session changes remain with their existing separate workflows. */
export async function createProfile(body: any, userId: number) {
    const {name} = body;

    // Keep submitted form data on form rejection without entering persistence.
    if (name?.trim()?.length === 0) {
        throw new ValidationError("users/profile/create", "Invalid profile name", body, {cause: 'PROFILE_NAME_REQUIRED'});
    }
    requireIdentityName(name);
    return await userService.createProfile(userId, name);
}

/**
 * Project only editable profile fields after verifying their current owner.
 * Sessions and ORM rows contain capabilities and credentials which never belong
 * in this administration projection.
 */
export async function getIdentityProfile(session: SessionLike): Promise<ProfileSettingsContract> {

    // A persisted session label is not authority after transfer or deletion.
    const profile = session.profile ? await userService.getProfileById(session.profile.id) : null;
    if (!profile || !(session.auth?.user || session.auth?.guest)
        || (session.auth?.user ? profile.userId !== session.auth.user.id : profile.guestId !== session.auth?.guest?.id)) {
        throw new ApiProblem('AUTH_REQUIRED');
    }
    return {id: profile.id, name: profile.name, isDefault: profile.defaultForOwner};
}

/** Read an account's own profiles; guests retain their separate single-profile workflow. */
export async function getIdentityProfiles(session: SessionLike): Promise<ProfileManagementContract> {

    // Identity is server-selected. No request field can choose another account.
    if (!session.auth?.user) throw new ApiProblem(session.auth?.guest ? 'FORBIDDEN' : 'AUTH_REQUIRED');
    const profiles = await userService.getProfilesForUser(session.auth.user.id);
    return {profiles: profiles.map(profile => ({id: profile.id, name: profile.name, isDefault: profile.defaultForOwner})),
        activeProfileId: session.profile?.id ?? null};
}

/**
 * Present the actual token-admitted identity alongside the receiver-qualified consequences from the same read.
 * Only the identity projection receives the held former owner. Resource review uses its separate receiver scope.
 */
function presentProfileMigration(profile: Profile, previousOwner: User | Guest | null,
    consequences: NormalizedPermissionChangeReviewContract): ProfileMigrationPreviewContract {

    // Token holders see exactly the existing preview fields. Never expose
    // ORM account credentials, private guest links or unrelated relationships.
    let owner: ProfileMigrationPreviewContract['profile']['owner'] = null;
    if (previousOwner instanceof User) {
        owner = {kind: 'account', name: previousOwner.name, username: previousOwner.username, email: previousOwner.email};
    } else if (previousOwner) {
        owner = {kind: 'guest', username: previousOwner.username, email: previousOwner.email ?? null};
    }
    return {kind: 'preview', token: profile.migrationToken!, profile: {id: profile.id, name: profile.name, owner}, consequences};
}

/** Share document and mounted-navigation admission without returning private fields. */
export function getProfileAdministrationEntry(session: SessionLike,
    view: ApiOperationMap['getProfileAdministrationEntry']['parameters']['query']['view'], returnTo?: unknown): PageEntryOutcomeContract {

    // A guest remains a valid identity when a full-account page redirects to login.
    // The adapter supplies the view; the established account owner decides admission.
    const defaultPath = view === 'edit' ? '/users/profile' : `/users/profile/${view}`;
    const destination = safeFrontendReturn(returnTo ?? defaultPath);
    if (view !== 'edit') return getAccountPageEntry(session, '/users/login', destination);
    return session.profile ? {kind: 'render'}
        : {kind: 'redirect', url: `/users/login?next=${encodeURIComponent(destination)}`, notice: null};
}

/** Read-only workflow admission; selecting a page never issues or consumes its capability. */
export function getProfileWorkflowEntry(session: SessionLike,
    kind: ProfileWorkflowWorkflowKind, returnTo?: unknown): ProfileWorkflowEntryContract {

    // Token issuance and account deletion retain guest support. Transfer and
    // deactivation remain full-account workflows, independently of page rendering.
    const view = kind === 'entry' || kind === 'deactivate' ? 'manage' : 'edit';
    return {entry: getProfileAdministrationEntry(session, view, returnTo)};
}

/** Preserve account/guest admission without a second identity or session owner. */
function requireProfileWorkflow(session: SessionLike, accountOnly: boolean): void {
    if (!session.profile || !(session.auth?.user || session.auth?.guest)) throw new ApiProblem('AUTH_REQUIRED');
    if (accountOnly && !session.auth?.user) throw new ApiProblem('FORBIDDEN');
}

/** Issue once through the existing token owner; a lost result must never trigger automatic reissuance. */
export function requestProfileMigrationToken(session: SessionLike): Promise<ProfileMigrationTokenContract>;

/** Prepare the caller's token reply inside the existing issuance transaction rather than serializing after replacement commits. */
export function requestProfileMigrationToken<Result>(session: SessionLike,
    prepareResult: ProfileMigrationTokenPreparation<Result>): Promise<Result>;

/** Coordinate captured admission and locked business issuance, including any precommit transport preparation. */
export async function requestProfileMigrationToken<Result>(session: SessionLike,
    prepareResult?: ProfileMigrationTokenPreparation<Result>): Promise<Result | ProfileMigrationTokenContract> {
    requireProfileWorkflow(session, false);
    try {
        return await issueMigrationToken<Result | ProfileMigrationTokenContract>(session, prepareResult ?? (result => result));
    } catch (error) {
        if (error instanceof ApiProblem) throw error;

        // Token persistence may already have replaced the previous capability.
        throw new ApiProblem('WORKFLOW_OUTCOME_UNKNOWN');
    }
}

/**
 * Capture only scalar completion evidence from the existing operation's Session.
 * A later authoritative GET owns identity/roster display; no postcommit store
 * reload, flash save or full ORM projection can reject this completed workflow.
 */
function profileWorkflowCompletion(req: Request, destination: string, messageKey: MessageKey, redirect: string | null = null,
    session: Request['session'] = req.session):
    ProfileWorkflowCompletionContract {

    // Explicit selection/logout rotates a complete metadata pair. A transfer
    // preserves the admitted actor, including read-only stored-data fallback when a
    // stored generation is partial. Its raw context alone is not that actor's scope.
    const completeContext = session.frontendContext && session.frontendCsrfToken
        ? session.frontendContext : req.apiActor?.context ?? null;
    return {resultingContext: completeContext,
        destination, notice: {kind: 'success', messageKey}, redirect};
}

// Complete catalog messages preserve each confirmed cleanup detail without
// concatenating translated fragments or inspecting unstructured English response text.
const profileWorkflowNoticeKeys = {
    migration: {none: 'profile.migrationCompleted', 'account-deleted': 'profile.migrationCompletedAccountDeleted',
        'guest-deleted': 'profile.migrationCompletedGuestDeleted'},
    deactivation: {none: 'profile.deactivationCompleted', 'account-deleted': 'profile.deactivationCompletedAccountDeleted',
        'guest-deleted': 'profile.deactivationCompletedGuestDeleted'},
} as const satisfies Record<ProfileWorkflowNoticeKind, Record<ProfileOwnerCleanup, MessageKey>>;

/** Read the token's identity and admitted consequences on the receiver's current held Session without consuming it. */
export async function reviewPreparedIdentityProfileMigration(req: Request, token: string, locale?: string): Promise<ProfileMigrationPreviewOutcomeContract> {
    requireProfileWorkflow(req.apiActor!, true);
    try {
        return await reviewPermissionProfileTransfer(token, captureApiSessionAdmission(req), locale, presentProfileMigration);
    } catch (error) {

        // The invalid capability has its own presentation and does not clear the receiver's otherwise valid account.
        if (!(error instanceof ExpectedError) || error.cause !== 'TOKEN_INVALID') throw error;
        return {kind: 'denied', status: 401, messageKey: 'profile.invalidMigrationToken'};
    }
}

/** Confirm the receiver-visible review via the original transfer writer and its existing receipt preparation. */
export function executePreparedIdentityProfileMigration<Result>(req: Request, token: string,
    acknowledgement: NormalizedPermissionReviewAcknowledgementContract, prepareResult: ProfileWorkflowPreparation<Result>,
    locale?: string): Promise<Result> {
    return completeProfileTransfer(req, prepareCompletion => saveReviewedPermissionProfileTransfer(
        token, captureApiSessionAdmission(req), acknowledgement, prepareCompletion, locale), prepareResult);
}

/** Execute the explicit admitted transfer and return only its scalar workflow completion, with unknown later failures kept uncertain. */
export function executeIdentityProfileMigration(req: Request, token: string): Promise<ProfileWorkflowCompletionContract>;

/** Prepare a transport-specific completion while the same transfer/cleanup can still roll back; no second transfer is introduced. */
export function executeIdentityProfileMigration<Result>(req: Request, token: string, prepareResult: ProfileWorkflowPreparation<Result>): Promise<Result>;

/** Coordinate admitted transfer and precommit response preparation without rotating the recipient's Session. */
export function executeIdentityProfileMigration<Result>(req: Request, token: string,
    prepareResult?: ProfileWorkflowPreparation<Result>): Promise<Result | ProfileWorkflowCompletionContract> {
    return completeProfileTransfer<Result | ProfileWorkflowCompletionContract>(req,
        prepareCompletion => migrateProfile(req.apiActor!.auth!.user!.id, token, prepareCompletion), prepareResult ?? (completion => completion));
}

/** Prepare the original scalar completion inside either admitted transfer transaction. */
async function completeProfileTransfer<Result>(req: Request, execute: ProfileTransferExecution<Result>,
    prepareResult: ProfileWorkflowPreparation<Result>): Promise<Result> {
    requireProfileWorkflow(req.apiActor!, true);
    try {

        /** The feature invokes this while ownership, cleanup and result preparation may still roll back. */
        function prepareCompletion(cleanup: ProfileOwnerCleanup) {
            const completion = profileWorkflowCompletion(req, '/users/profile/manage', profileWorkflowNoticeKeys.migration[cleanup]);
            return prepareResult(completion);
        }
        return await execute(prepareCompletion);
    } catch (error) {

        // Current-token and locked admission rejections precede mutation. An
        // unclassified error or uncertain commit must never invite automatic replay.
        if ((error instanceof ExpectedError && error.cause === 'TOKEN_INVALID') || error instanceof ApiProblem) throw error;
        throw new ApiProblem('WORKFLOW_OUTCOME_UNKNOWN');
    }
}

/** Retain deactivation followed by ordinary remaining-profile selection, including its partial failures. */
export async function deactivateIdentityProfile(req: Request, body: ProfileDeactivationInputContract):
    Promise<ProfileWorkflowCompletionContract> {
    requireProfileWorkflow(req.apiActor!, true);
    return completeProfileDeactivation(req, () => deactivateProfile(body, req.session, 'facts'));
}

/** Preview the exact selected Profile's guarded deactivation for the prepared workflow. */
export function reviewPreparedIdentityProfileDeactivation(req: Request, body: ProfileDeactivationInputContract, locale?: string):
    Promise<NormalizedPermissionChangeReviewContract> {
    requireProfileWorkflow(req.apiActor!, true);
    return reviewPermissionProfileDeactivation(body, captureApiSessionAdmission(req), locale);
}

/** Bind confirmed consequences before detachment, retaining the original separate Session completion. */
export function deactivatePreparedIdentityProfile(req: Request, body: ProfileDeactivationInputContract,
    acknowledgement: NormalizedPermissionReviewAcknowledgementContract, locale?: string): Promise<ProfileWorkflowCompletionContract> {
    requireProfileWorkflow(req.apiActor!, true);
    const review = preparePermissionProfileDeactivationConfirmation(body, captureApiSessionAdmission(req), acknowledgement, locale);
    return completeProfileDeactivation(req, () => identityDeactivateProfile({name: body.name}, req.session, review));
}

/** Complete either admitted detach using the existing postcommit selection and delivery behavior. */
async function completeProfileDeactivation(req: Request, detach: ProfileDeactivationExecution): Promise<ProfileWorkflowCompletionContract> {
    try {

        // Confirmation validation is the shared operation's first step. Its
        // existing separate deactivation and selection commits remain unchanged.
        const cleanup = await detach();
        if (cleanup === 'account-deleted') {

            // The final User no longer exists. Retain the detached Profile and
            // finish ordinary local sign-out, without a new transaction or provider request.
            await oidc.logoutLocal(req.session);
            return profileWorkflowCompletion(req, '/', profileWorkflowNoticeKeys.deactivation[cleanup]);
        }
        await changeActiveProfile(req.session);
        return profileWorkflowCompletion(req, '/users/profile/manage', profileWorkflowNoticeKeys.deactivation[cleanup]);
    } catch (error) {

        // Only confirmation or the feature's exact pre-detach ownership denial
        // is a known rejection. A matching API code from a later phase is not.
        if (error instanceof ValidationError || isDeactivationOwnershipRejection(error)) throw error;

        // Cleanup, remaining-profile selection and local save can fail after
        // detach. Do not report those later failures as a definite rejection.
        throw new ApiProblem('WORKFLOW_OUTCOME_UNKNOWN');
    }
}

/** Complete admitted account deletion/local logout and return its scalar delivery outcome without replaying failed external delivery. */
export function deleteIdentityAccount(req: Request, body: AccountDeletionInputContract): Promise<ProfileWorkflowCompletionContract>;

/** Prepare normal and warning response variants before local deletion commits, then select only delivery evidence afterward. */
export function deleteIdentityAccount<Result>(req: Request, body: AccountDeletionInputContract,
    prepareResult: ProfileWorkflowPreparation<Result>): Promise<Result>;

/** Commit account deletion and local anonymous authority once, preparing every
 * local receipt before commit. Provider discovery and optional URL serialization
 * are guarded delivery work with a prepared warning fallback, never a second
 * business rejection, Session write or automatic replay. */
export async function deleteIdentityAccount<Result>(req: Request, body: AccountDeletionInputContract,
    prepareResult?: ProfileWorkflowPreparation<Result>): Promise<Result | ProfileWorkflowCompletionContract> {
    requireProfileWorkflow(req.apiActor!, false);
    return completeIdentityAccountDeletion(req, body, prepareResult);
}

/** Preview deletion through the account's real owner and exact current controlled Profile roster. */
export function reviewPreparedIdentityAccountDeletion(req: Request, body: AccountDeletionInputContract, locale?: string):
    Promise<NormalizedPermissionChangeReviewContract> {
    requireProfileWorkflow(req.apiActor!, false);
    return reviewPermissionAccountDeletion(body, captureApiSessionAdmission(req), locale);
}

/** Confirm the prepared deletion before handing completion to the existing identity operation. */
export function deletePreparedIdentityAccount<Result>(req: Request, body: AccountDeletionInputContract,
    acknowledgement: NormalizedPermissionReviewAcknowledgementContract, prepareResult: ProfileWorkflowPreparation<Result>,
    locale?: string): Promise<Result> {
    requireProfileWorkflow(req.apiActor!, false);
    const confirm = preparePermissionAccountDeletionConfirmation(body, captureApiSessionAdmission(req), acknowledgement, locale);
    return completeIdentityAccountDeletion(req, {username: body.username}, prepareResult, confirm) as Promise<Result>;
}

/** Coordinate original account and Session writes, current optional review, and external delivery after commit. */
async function completeIdentityAccountDeletion<Result>(req: Request, body: AccountDeletionInputContract,
    prepareResult?: ProfileWorkflowPreparation<Result>, confirm?: ProfileRemovalReviewAction<void>): Promise<Result | ProfileWorkflowCompletionContract> {
    try {

        /** Actual adapters only validate/serialize this scalar receipt; they do
         * not query, persist or change authority. Precommit failures still roll back. */
        async function prepareCompletion(completion: ProfileWorkflowCompletionContract) {
            return prepareResult ? await prepareResult(completion) : completion;
        }

        /** Prepare deletion, mail content, anonymous authority and fallbacks on
         * the original identity owner's locked Session/database connection. */
        async function prepareDeletion(manager: EntityManager, session: Request['session']) {

            // Fresh stored tokens choose external delivery only. They never bypass
            // deletion confirmation or select another account/profile to remove.
            const providerEvidence = session.tokens ? {idTokenHint: session.tokens.id_token} : null;
            const emails = await prepareAccountDeletion(body, session, manager, confirm);
            await oidc.logoutLocal(session);
            const completion = profileWorkflowCompletion(req, '/', 'profile.accountDeleted', null, session);
            const result = await prepareCompletion(completion);

            // Token-free completion retains its established delivery semantics.
            // Provider-bearing completion additionally prepares both warnings
            // before any irreversible local write becomes durable.
            const providerWarning = providerEvidence ? await prepareCompletion({...completion,
                notice: {kind: 'info', messageKey: 'profile.accountDeletedProviderUnconfirmed'}}) : result;
            const deliveryWarning = providerEvidence ? await prepareCompletion({...completion,
                notice: {kind: 'info', messageKey: 'profile.accountDeletedDeliveryUnconfirmed'}}) : result;
            return {result, completion, providerWarning, deliveryWarning, emails, providerEvidence};
        }

        /** Retain the original Account/Guest row before opening the prepared consistent permission view. */
        async function lockReviewOwner(manager: EntityManager): Promise<void> {
            const auth = req.session.auth;
            if (!await userService.lockIdentityOwner({userId: auth?.user?.id, guestId: auth?.guest?.id}, manager)) {
                throw new ApiProblem('AUTH_REQUIRED');
            }
        }
        const committed = await commitIdentityCompletion(req, req.apiActor!.context, prepareDeletion, true, undefined,
            confirm ? lockReviewOwner : undefined);
        req.session = committed.session;
        const delivered = await deliverPreparedIdentityEmails(committed.result.emails);
        if (!committed.result.providerEvidence) return committed.result.result;

        // Keep failed-mail confirmation visible locally, including the fact that
        // no external provider termination has occurred. Never replay deletion.
        if (!delivered) return committed.result.deliveryWarning;

        try {

            // Discovery follows committed local sign-out. A dynamic provider URL
            // is delivery data, so all preparation failures select the already
            // validated local warning without changing business confirmation.
            const provider = await oidc.prepareProviderLogout(committed.result.providerEvidence);
            if (provider.providerLogout) return committed.result.providerWarning;
            return await prepareCompletion({...committed.result.completion, redirect: provider.redirect});
        } catch {
            return committed.result.providerWarning;
        }
    } catch (error) {
        if (error instanceof ValidationError || error instanceof ApiProblem) throw error;
        throw new ApiProblem('WORKFLOW_OUTCOME_UNKNOWN');
    }
}
