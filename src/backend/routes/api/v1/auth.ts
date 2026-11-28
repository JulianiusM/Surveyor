/**
 * Adapts generated identity/Profile API operations to the existing business and Session completion owners.
 * Captured old-context admission precedes commands; reply preparation occurs at each established commit
 * boundary and delivery adopts only committed staging. Local-login configuration, credential/mail
 * budgets and provider logout outcomes remain distinct from resource permissions and command retries.
 */

import type {
    IdentityResultContract,
    ProfileMigrationTokenContract,
    ProfileWorkflowCompletionContract,
} from '../../../../types/shared/ApiSchemas';
import type {ProfileWorkflowWorkflowKind, FrontendProfileAdministrationView} from '../../../../types/shared/IdentityPresentationTypes';
import type {IdentityLinkOptions} from '../../../../types/server/IdentityTypes';
import {Router, type Request, type Response} from 'express';
import * as profileController from '../../../controller/identity/profiles';
import * as userController from '../../../controller/identity/authentication';
import {ApiProblem} from '../../../modules/api/errors';
import {
    committedSessionView, prepareAccountRegistrationReplies, prepareIdentityReply, requireApiContext,
} from '../../../modules/api/session';
import {
    prepareValidatedJson, sendPreparedJson, sendValidatedJson, validateOperationRequest,
} from '../../../modules/api/transport';
import {asyncHandler} from '../../../modules/lib/transport/asyncHandler';
import {requestLocale} from '../../../modules/lib/transport/http';
import settings from '../../../modules/settings';
import {getIdentityAdmission} from '../../../middleware/identityAdmission';
import type {ApiOperationId} from '../../../../types/shared/ApiTypes';


const router = Router();

/** Warm Vue entry shares existing account/guest admission without executing a command. */
router.get('/profiles/workflow-entry', asyncHandler(async function getProfileWorkflowEntry(req, res) {
    await admit(req, res, 'getProfileWorkflowEntry');
    sendValidatedJson(req, res, 'getProfileWorkflowEntry', 200,
        profileController.getProfileWorkflowEntry(req.apiActor!, req.query.kind as ProfileWorkflowWorkflowKind, req.query.returnTo));
}));

/** Explicit issuance is a non-replayed command; no query refresh calls this owner. */
router.post('/profiles/migration/token', asyncHandler(async function requestProfileMigrationToken(req, res) {
    await admit(req, res, 'requestProfileMigrationToken');

    /** Prepare the public capability response while its replacement may still roll back. */
    function prepareToken(result: ProfileMigrationTokenContract) {
        return prepareValidatedJson(req, 'requestProfileMigrationToken', 200, result);
    }
    const result = await profileController.requestProfileMigrationToken(req.apiActor!, prepareToken);
    sendPreparedJson(req, res, result);
}));

/** Require the receiver's current reviewed evidence and return the existing scalar completion. */
router.post('/profiles/migration/execute', asyncHandler(async function executeIdentityProfileMigration(req, res) {
    await admit(req, res, 'executeIdentityProfileMigration');

    /** Validate and serialize before transfer/cleanup commit, leaving only HTTP delivery afterward. */
    function prepareMigration(result: ProfileWorkflowCompletionContract) {
        return prepareValidatedJson(req, 'executeIdentityProfileMigration', 200, result, result.resultingContext);
    }
    const result = await profileController.executePreparedIdentityProfileMigration(req, req.body.token, req.body.acknowledgement,
        prepareMigration, requestLocale(req));
    sendPreparedJson(req, res, result);
}));

/** Return the selected Profile's qualified deactivation consequences without changing control. */
router.post('/profiles/current/deactivation-review', asyncHandler(async function reviewIdentityProfileDeactivation(req, res) {
    await admit(req, res, 'reviewIdentityProfileDeactivation');
    const result = await profileController.reviewPreparedIdentityProfileDeactivation(req, req.body, requestLocale(req));
    sendValidatedJson(req, res, 'reviewIdentityProfileDeactivation', 200, result);
}));

/** Confirm current deactivation consequences before using the native detach and Session completion order. */
router.post('/profiles/current/deactivate', asyncHandler(async function deactivateIdentityProfile(req, res) {
    await admit(req, res, 'deactivateIdentityProfile');
    const result = await profileController.deactivatePreparedIdentityProfile(req, req.body, req.body.acknowledgement, requestLocale(req));
    sendPreparedJson(req, res, prepareValidatedJson(req, 'deactivateIdentityProfile', 200, result, result.resultingContext));
}));

/** Return the actual account's qualified consequences before deactivating any of its Profiles. */
router.post('/account/deletion-review', asyncHandler(async function reviewIdentityAccountDeletion(req, res) {
    await admit(req, res, 'reviewIdentityAccountDeletion');
    const result = await profileController.reviewPreparedIdentityAccountDeletion(req, req.body, requestLocale(req));
    sendValidatedJson(req, res, 'reviewIdentityAccountDeletion', 200, result);
}));

/** Confirm current deletion consequences and preserve the provider-aware completion owner. */
router.delete('/account', asyncHandler(async function deleteIdentityAccount(req, res) {
    await admit(req, res, 'deleteIdentityAccount');

    /** Prepare account/local-session completion before its database and Session writes commit. */
    function prepareDeletion(result: ProfileWorkflowCompletionContract) {
        return prepareValidatedJson(req, 'deleteIdentityAccount', 200, result, result.resultingContext);
    }
    const result = await profileController.deletePreparedIdentityAccount(req, req.body, req.body.acknowledgement, prepareDeletion, requestLocale(req));
    sendPreparedJson(req, res, result);
}));

/** Reject locally configured account/password operations before their business work, without disabling guest or provider workflows. */
function requireLocalLogin(): void {
    if (!settings.value.localLoginEnabled) throw new ApiProblem('LOCAL_LOGIN_DISABLED');
}

/** Every command is admitted against the old context before any controller changes identity. */
async function admit(req: Request, res: Response, operation: ApiOperationId): Promise<void> {
    await requireApiContext(req, res);
    validateOperationRequest(req, operation);
}

/** Reply from the completed transition's own evidence, without reloading a later tab's actor. */
async function sendIdentity(req: Request, res: Response, operation: Extract<ApiOperationId, 'logoutIdentity'>,
    personalLink: string | null = null, redirect: string | null = null,
    providerLogout?: IdentityResultContract['providerLogout']): Promise<void> {

    // Provider logout currently persists its authoritative transition before its
    // receipt. A later store read belongs to another actor and cannot replace it.
    const session = committedSessionView(req);
    const result: IdentityResultContract = {session, personalLink, redirect, ...(providerLogout ? {providerLogout} : {})};
    req.apiActor = {context: session.context, auth: req.session.auth, profile: req.session.profile};
    sendValidatedJson(req, res, operation, 200, result);
}

/** Confirm validated account login only after its prepared public receipt and stored identity commit together. */
router.post('/auth/login', asyncHandler(async function loginIdentity(req, res) {
    await admit(req, res, 'loginIdentity');
    requireLocalLogin();

    // Credential validation and result preparation finish before the locked
    // identity write. Adopt only its committed detached receipt for delivery.

    /** Validate the admitted login's public projection from isolated staging before its stored identity commits. */
    function prepareLoginReply(staged: Request['session']) {
        return prepareIdentityReply(req, staged, 'loginIdentity');
    }
    const credentialAdmission = await getIdentityAdmission().login(req, res, req.body.username);
    try {
        const committed = await userController.loginUserWithSession(req.body, req,
            {frontend: true, next: req.body.next, context: req.apiActor!.context, prepareResult: prepareLoginReply,
                credentialAdmission, beforeIdentityMail: identityMailAdmission(req, res)});
        req.session = committed.session;
        await credentialAdmission.succeeded();
        sendPreparedJson(req, res, committed.result);
    } catch (error) {

        // Only the identity owner's existing invalid-credential cause spends a
        // failure reservation. Operational and later completion faults do not.
        await credentialAdmission.finish(error);
        throw error;
    } finally {
        await credentialAdmission.finish();
    }
}));

/** Bind shared mail admission to this request without retaining recipient data. */
function identityMailAdmission(req: Request, res: Response): NonNullable<IdentityLinkOptions['beforeIdentityMail']> {
    return recipient => getIdentityAdmission().mail(req, res, recipient);
}

/** Ordinary logout prepares its anonymous receipt before commit; provider sessions retain their existing owner. */
router.post('/auth/logout', asyncHandler(/** Admit the captured logout command,
 * preserving the existing truthy-token distinction between local completion and
 * provider handoff, including each owner's session and delivery ordering. */
    async function logoutIdentity(req, res) {
        await admit(req, res, 'logoutIdentity');

        // Classification follows the existing logout owner, including truthy empty
        // token objects. Account/guest kind never selects a provider workflow.
        if (!req.session.tokens) {

            /** Validate and serialize anonymous confirmation before clearing stored authority becomes final. */
            function prepareLogoutReply(staged: Request['session']) {
                return prepareIdentityReply(req, staged, 'logoutIdentity');
            }
            const committed = await userController.logoutUserWithSession(req,
                {context: req.apiActor!.context, prepareResult: prepareLogoutReply});
            req.session = committed.session;
            sendPreparedJson(req, res, committed.result);
            return;
        }

        // The explicit outcome confirms local persistence even when later provider
        // discovery or handoff preparation fails. No local identity is restored.
        const outcome = await userController.logoutUserOidc(req.session, 'outcome');

        // Local logout completes in the SPA. Only the provider's authoritative end-session URL
        // requires a full navigation; oidc.logout otherwise returns the application's own root.
        await sendIdentity(req, res, 'logoutIdentity', null,
            outcome.redirect === settings.value.rootUrl ? null : outcome.redirect, outcome.providerLogout);
    }));

/** Admit signup/mail budgets and deliver preprepared creation evidence; signup itself does not log in or replace the actor. */
router.post('/auth/register', asyncHandler(async function registerAccount(req, res) {
    await admit(req, res, 'registerAccount');
    requireLocalLogin();
    await getIdentityAdmission().signup(req, res);
    await getIdentityAdmission().mail(req, res, req.body.email);

    /** Bind the request's transport metadata to precommit signup confirmation only. */
    function prepareSignupReply() {
        return prepareAccountRegistrationReplies(req);
    }
    const committed = await userController.registerUserWithSession(req.body, req,
        {frontend: true, next: req.body.next, context: req.apiActor!.context, prepareResult: prepareSignupReply});

    // Signup does not log in or mutate the active session. Its prevalidated
    // receipt excludes tokens and cannot reload/reject another tab's identity.
    sendPreparedJson(req, res, committed.result);
}));

/** Request reset mail through the identity owner with generic known/unknown-account confirmation and separately admitted recipient work. */
router.post('/auth/forgot-password', asyncHandler(async function requestPasswordReset(req, res) {
    await admit(req, res, 'requestPasswordReset');
    requireLocalLogin();

    // Reject exhausted clients before opening the locked recovery transaction.
    const beforeIdentityMail = await getIdentityAdmission().admitMailClient(req, res);

    /** Prepare identical generic confirmation for known and unknown account requests. */
    function prepareRecoveryReply() {
        return prepareValidatedJson(req, 'requestPasswordReset', 200, {changed: true});
    }
    const committed = await userController.requestPasswordResetWithSession(req.body.username, req,
        {frontend: true, next: req.body.next, context: req.apiActor!.context, prepareResult: prepareRecoveryReply,
            beforeIdentityMail});
    sendPreparedJson(req, res, committed.result);
}));

/** Read the token's present validity without consuming it or guaranteeing its later reset command can still succeed. */
router.get('/auth/reset-password', asyncHandler(async function checkPasswordReset(req, res) {
    await admit(req, res, 'checkPasswordReset');
    requireLocalLogin();
    await getIdentityAdmission().capability(req, res);

    // The existing reset GET admits the form only after this same controller check. This
    // read neither consumes the token nor guarantees it will still be valid at submission.
    await userController.checkPasswordForgotToken(String(req.query.token));
    sendValidatedJson(req, res, 'checkPasswordReset', 200, {valid: true});
}));

/** Complete password/token consumption with a prepared acknowledgement, preserving the current actor rather than performing a login. */
router.post('/auth/reset-password', asyncHandler(async function resetAccountPassword(req, res) {
    await admit(req, res, 'resetAccountPassword');
    requireLocalLogin();
    await getIdentityAdmission().capability(req, res);

    /** Prepare confirmation before password/token consumption becomes final. */
    function prepareResetReply() {
        return prepareValidatedJson(req, 'resetAccountPassword', 200, {changed: true});
    }
    const committed = await userController.resetPasswordWithSession(req.body.token, req.body, req,
        {context: req.apiActor!.context, prepareResult: prepareResetReply});

    // Reset does not change the active actor or need unchanged Session JSON.
    sendPreparedJson(req, res, committed.result);
}));

/** Consume one activation token with precommit confirmation while preserving the request actor and its Session JSON. */
router.post('/auth/activate', asyncHandler(async function activateIdentity(req, res) {
    await admit(req, res, 'activateIdentity');
    requireLocalLogin();
    await getIdentityAdmission().capability(req, res);

    /** Validate and serialize completion before consuming this one-time token. */
    function prepareActivationReply() {
        return prepareValidatedJson(req, 'activateIdentity', 200, {changed: true});
    }
    const committed = await userController.activateAccountWithSession(req.body.token, req,
        {context: req.apiActor!.context, prepareResult: prepareActivationReply});

    // Activation preserves the actor and needs no session JSON write/adoption.
    // Only its prepared receipt is delivered after token consumption commits.
    sendPreparedJson(req, res, committed.result);
}));

/** Bind guest-token login to the admitted context and deliver its prevalidated identity receipt after commit. */
router.post('/auth/guest-login', asyncHandler(async function loginGuestIdentity(req, res) {
    await admit(req, res, 'loginGuestIdentity');
    await getIdentityAdmission().capability(req, res);

    // Reuse token admission on the locked connection; output failure cannot
    // rotate the original request or leak authority into Express autosave.

    /** Prepare only the guest token transition's public Session reply before its locked completion commits. */
    function prepareGuestLoginReply(staged: Request['session']) {
        return prepareIdentityReply(req, staged, 'loginGuestIdentity');
    }
    const committed = await userController.loginGuestWithSession(req.body.guestId, req.body.token, req,
        {context: req.apiActor!.context, prepareResult: prepareGuestLoginReply});
    req.session = committed.session;
    sendPreparedJson(req, res, committed.result);
}));

/** Normalize a recovery address for the existing mail workflow and return only its generic acknowledgement, without exposing matched guests. */
router.post('/auth/guest-recovery', asyncHandler(async function recoverGuestIdentity(req, res) {
    await admit(req, res, 'recoverGuestIdentity');

    // Admit the client before reading guest matches. The controller checks the
    // resolved or fallback recipient before building the recovery mail.
    const beforeIdentityMail = await getIdentityAdmission().admitMailClient(req, res);
    await userController.recoverGuestAccount(req.body.email.trim().toLowerCase(),
        {frontend: true, next: req.body.next, beforeIdentityMail});
    sendValidatedJson(req, res, 'recoverGuestIdentity', 200, {changed: true});
}));

/** Apply the explicit guest-lookup budget before delivering this operation's declared normalized-address existence result. */
router.post('/auth/guest-email-exists', asyncHandler(async function findGuestEmail(req, res) {
    await admit(req, res, 'findGuestEmail');
    await getIdentityAdmission().guestLookup(req, res);
    sendValidatedJson(req, res, 'findGuestEmail', 200, {exists: await userController.hasGuestAccountForEmail(req.body.email.trim().toLowerCase())});
}));

/** Shared profile ownership rules and prepared presentation complete before the stored actor rotates. */
router.put('/auth/profile', asyncHandler(async function switchIdentityProfile(req, res) {
    await admit(req, res, 'switchIdentityProfile');

    // Profile ownership, public projection and the stored rotation share one
    // completion; there is no postcommit mutable-actor read or second save.

    /** Validate the chosen owned Profile's public Session projection before its rotation becomes durable. */
    function prepareProfileReply(staged: Request['session']) {
        return prepareIdentityReply(req, staged, 'switchIdentityProfile');
    }
    const committed = await profileController.changeActiveProfileWithSession(req.body.profileId, req,
        {context: req.apiActor!.context, prepareResult: prepareProfileReply});
    req.session = committed.session;
    sendPreparedJson(req, res, committed.result);
}));

/** Account-only navigation redirects a valid guest without treating it as lost identity. */
router.get('/profiles/entry', asyncHandler(async function getProfileAdministrationEntry(req, res) {
    await admit(req, res, 'getProfileAdministrationEntry');
    const view = req.query.view as FrontendProfileAdministrationView;
    sendValidatedJson(req, res, 'getProfileAdministrationEntry', 200,
        profileController.getProfileAdministrationEntry(req.apiActor!, view, req.query.returnTo));
}));

/** Return the exact token-admitted identity and current receiver-qualified review without changing Profile control. */
router.post('/profiles/migration/preview', asyncHandler(async function previewIdentityProfileMigration(req, res) {
    await admit(req, res, 'previewIdentityProfileMigration');

    // The token stays in the no-store body. Confirmation separately rechecks the held review before the native writer.
    sendValidatedJson(req, res, 'previewIdentityProfileMigration', 200,
        await profileController.reviewPreparedIdentityProfileMigration(req, req.body.token, requestLocale(req)));
}));

/** Read settings through the business owner's current profile ownership check. */
router.get('/profiles/current', asyncHandler(async function getIdentityProfile(req, res) {
    await admit(req, res, 'getIdentityProfile');
    sendValidatedJson(req, res, 'getIdentityProfile', 200, await profileController.getIdentityProfile(req.apiActor!));
}));

/** Only full accounts have a managed roster; guest editing remains a separate current-profile view. */
router.get('/profiles', asyncHandler(async function getIdentityProfiles(req, res) {
    await admit(req, res, 'getIdentityProfiles');
    sendValidatedJson(req, res, 'getIdentityProfiles', 200, await profileController.getIdentityProfiles(req.apiActor!));
}));

/** Complete current-profile fields and their Session view before delivering the acknowledgement. */
router.patch('/profiles/current', asyncHandler(async function updateIdentityProfile(req, res) {
    await admit(req, res, 'updateIdentityProfile');

    // Admission captures current ownership. Profile selection remains server-owned;
    // no submitted ID or later mutable-context read can change the acting profile.
    if (!req.apiActor!.profile) throw new ApiProblem('AUTH_REQUIRED');

    /** Validate and serialize the existing reply before profile/Session completion commits. */
    function prepareProfileEdit() {
        return prepareValidatedJson(req, 'updateIdentityProfile', 200, {changed: true});
    }
    const completed = await profileController.updateProfileWithSession(req.body, req,
        {context: req.apiActor!.context, prepareResult: prepareProfileEdit});

    // Adopt only committed staged authority. Delivery performs no new Session
    // read/write, while the client refreshes display separately after confirmation.
    req.session = completed.session;
    sendPreparedJson(req, res, completed.result);
}));

/** Add a profile through the existing account operation without selecting it. */
router.post('/profiles', asyncHandler(async function createIdentityProfile(req, res) {
    await admit(req, res, 'createIdentityProfile');

    // Mirror existing account admission using the captured actor. Neither the
    // request body nor response preparation introduces another business owner.
    const user = req.apiActor!.auth?.user;
    if (!user) throw new ApiProblem(req.apiActor!.auth?.guest ? 'FORBIDDEN' : 'AUTH_REQUIRED');
    const reply = prepareValidatedJson(req, 'createIdentityProfile', 200, {changed: true});
    await profileController.createProfile(req.body, user.id);
    sendPreparedJson(req, res, reply);
}));

export default router;
