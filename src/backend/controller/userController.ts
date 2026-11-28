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
 * Coordinates identity/Profile completion and admitted Overview projections for document and API callers.
 * Shared identity modules own credential, ownership, transfer and cleanup rules; DBAL services own
 * source locks and persistence. This controller prepares public replies and private mail before
 * commit, adopts only completed Session staging, and treats later SMTP/provider delivery separately
 * from business finality. Overview navigation never selects another acting Profile or grants access.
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
} from '../../types/shared/ApiSchemas';
import type {ProfileWorkflowWorkflowKind} from '../../types/shared/IdentityPresentationTypes';
import type {ProfileWorkflowNoticeKind, RegistrationPreparation, IdentityCompletionPreparation, IdentityCompletionFallback, DocumentFeedbackPreparation, ProfileMigrationTokenPreparation, GuestLinkData, OverviewQuery, PreparedRegistration} from '../../types/server/UserTypes';

import {Request} from 'express';
import type {EntityManager} from 'typeorm';
import {Guest} from '../modules/database/entities/user/Guest';
import type {Session} from '../modules/database/entities/session/Session';
import {Profile} from '../modules/database/entities/user/Profile';
import {User} from '../modules/database/entities/user/User';
import * as userService from '../modules/database/services/UserService';
import {
    requireNewPassword,
    requireAvailableUsername,
    resolveLoginUser,
    resolveNamedAccount,
    requirePasswordResetToken,
    requireActivationToken,
    requireGuestLoginToken
} from '../modules/identity/authentication/credentials';
import {
    requireLocalRegistrationNames,
    requireIdentityName
} from '../modules/identity/validation';
import {
    getDefaultProfile,
    selectAccountProfile
} from '../modules/identity/profiles/selection';
import {
    findOrCreateUserFromOidc
} from '../modules/identity/authentication/oidc';
import {
    deactivateProfile as identityDeactivateProfile,
    updateProfile,
    issueMigrationToken,
    migrateProfile,
    isDeactivationOwnershipRejection,
    prepareAccountDeletion,
    deliverPreparedIdentityEmails
} from '../modules/identity/profiles/lifecycle';
import mailer, {
    prepareActivationEmail, prepareGuestLinkEmail, preparePasswordResetEmail, resolveEmailRecipientName,
} from '../modules/email';
import type {PreparedIdentityEmail} from '../../types/server/EmailTypes';
import {APIError} from '../modules/lib/errors';
import {ExpectedError} from '../modules/lib/errors';
import {ValidationError} from '../modules/lib/errors';
import {
    persistSession, readStoredSession, stageIdentitySession, writeStoredSession,
} from '../modules/lib/identity/session';
import {
    readFrontendSessionMetadata, rotateFrontendSessionContext, sameFrontendSessionIdentity,
} from '../modules/lib/identity/frontendSession';
import {safeFrontendReturn} from '../../common/lib/frontendIdentity';
import type {AccountRegistrationTransactionOptions, RegistrationEmailDelivery, RegistrationReceipt, GuestRegistrationTransactionOptions, IdentityCompletionOptions, IdentityCompletionReceipt, IdentityLinkOptions, IdentityTransitionOptions, ProfileOwnerCleanup, ProfileTransferExecution, ProfileWorkflowPreparation, ProviderLogoutOutcome, ProviderLogoutPresentation, ProfileDeactivationPresentation} from '../../types/server/IdentityTypes';
import type {MessageKey} from '../../types/shared/LocalizationTypes';
import {ApiProblem} from '../modules/api/errors';
import {captureApiSessionAdmission} from '../modules/api/session';
import {reviewPermissionProfileTransfer, saveReviewedPermissionProfileTransfer} from '../modules/permissions/review/transfer';
import {preparePermissionAccountDeletionConfirmation, preparePermissionProfileDeactivationConfirmation,
    reviewPermissionAccountDeletion, reviewPermissionProfileDeactivation} from '../modules/permissions/review/controlRemoval';
import type {IdentityReviewFence, ProfileDeactivationExecution, ProfileRemovalReviewAction} from '../../types/server/IdentityTypes';
import {buildGuestLink} from '../modules/lib/util';
import {readPermissionOverviewViews} from '../modules/permissions/delivery/discovery';
import type {ApiSessionAdmissionEvidence} from '../../types/server/ApiServerTypes';
import * as oidc from '../modules/oidc';
import settings from '../modules/settings';

import type {SessionLike} from '../../types/server/PermissionTypes';

const CREATE_TEMPLATE = 'users/register';

/** Direct creation admits an account with an active profile; a guest remains a separate identity. */
export function hasAccountProfile(session: SessionLike): boolean {
    return Boolean(session.auth?.user && session.profile);
}

/**
 * Project the established account-only admission for any feature. Adapters supply
 * their own bounded login/return URLs; this decision never depends on a browser's session guess.
 * The creation command independently repeats account admission before doing work.
 */
export function getAccountPageEntry(session: SessionLike, loginUrl: string, returnTo: string): PageEntryOutcomeContract {
    if (hasAccountProfile(session)) return {kind: 'render'};
    return {kind: 'redirect', url: `${loginUrl}?next=${encodeURIComponent(returnTo)}`,
        notice: {kind: 'info', messageKey: 'auth.accountRequired'}};
}

/**
 * Build identity-mail destinations for the shared registration/recovery operations.
 * Frontend callers opt into their bounded return destination and encoded query value;
 * direct callers retain their established route and literal next spelling.
 */
function identityLink(path: string, options?: IdentityLinkOptions): string {
    let next: string | undefined;
    if (options?.next) {
        next = options.frontend ? safeFrontendReturn(options.next) : options.next;
    }

    // The frontend option serializes its bounded return destination. Direct mail
    // retains its original literal next parameter and route contract.
    const destination = `${settings.value.rootUrl}${path}`;
    if (!next) return destination;
    const returnValue = options?.frontend ? encodeURIComponent(next) : next;
    return `${destination}?next=${returnValue}`;
}

/**
 * Validate registration fields once while retaining form diagnostic order and
 * renderer data. Stable causes let frontend adapters localize the same outcome;
 * credentials are never returned as form-error presentation data.
 */
function validateUserRegistration(body: any) {

    // Resolve the shared recipient/display name first. Form errors retain
    // only username and email; submitted credentials never become render data.
    const {username, displayname, password, password_repeat, email} = body;
    const name = resolveEmailRecipientName(typeof displayname === 'string' ? displayname : undefined, typeof username === 'string' ? username : undefined);
    const returnInfo = {username, email};

    // Required-field diagnostics precede repetition checks, preserving the established
    // rejection order for both adapters before either allocates identity records.
    if (!username || !name || !password || !password_repeat || !email) {
        throw new ValidationError(CREATE_TEMPLATE, 'Not all fields were filled out.', returnInfo);
    }

    if (password !== password_repeat) {
        throw new ValidationError(CREATE_TEMPLATE, 'Passwords do not match.', returnInfo, {cause: 'PASSWORD_MISMATCH'});
    }

    // New-credential admission follows the existing required/equality diagnostics,
    // before account lookups, hashing, tokens or notification preparation.
    requireNewPassword(password, CREATE_TEMPLATE);

    // The authored name schema also protects direct business callers. Retain
    // the established omitted/empty display-name fallback without new trimming.
    requireLocalRegistrationNames(username, typeof displayname === 'string' && displayname ? displayname : name);
    return {username, name, password, email};
}

/**
 * Prepare a frontend account, default profile and activation token in one registration
 * transaction. Signup preserves the current actor; only document completion opts
 * into an atomic staged flash write. Tokens remain inside the prepared mail owner.
 */
export async function registerUserWithSession<Result>(body: any, req: Request,
    options: AccountRegistrationTransactionOptions<Result>): Promise<RegistrationReceipt<Result>> {
    const input = validateUserRegistration(body);

    /** Create the inactive account and prepare all fallible activation/completion work before commit. */
    async function createAccount(manager: EntityManager, session: Request['session']) {

        // Reuse shared validation under this transaction. Database uniqueness
        // remains authoritative when separate sessions submit the same username.
        await requireAvailableUsername(input.username, input.email, manager);
        const id = await userService.registerUser(input.username, input.name, input.password, input.email, manager);
        const token = await userService.generateActivationToken(id, manager);

        // Activation link and both message forms are private preparation data.
        // A token update, renderer or response failure rolls back both new rows.
        const activationLink = identityLink(`/users/activate/${encodeURIComponent(token)}`, options);
        const emailReceipt = prepareActivationEmail({name: input.name, address: input.email}, activationLink);
        const results = await options.prepareResult(session, manager);
        return {results, emailReceipt};
    }

    return commitRegistration(req, options.context, createAccount, Boolean(options.persistCompletion));
}

/** Select local account authority synchronously; each caller retains its original save timing. */
function applyAccountIdentity(session: Request['session'], user: User): void {
    session.auth = {user};
    session.profile = getDefaultProfile(user.profiles);
    rotateFrontendSessionContext(session);
}

/** Direct saves immediately; isolated frontend saves defer to their enclosing completion transaction. */
async function saveAccountIdentity(session: Request['session'], user: User): Promise<void> {

    // Save the validated account/default profile with one new frontend scope.
    // A staged session cannot leak into request autosave if preparation rejects.
    applyAccountIdentity(session, user);
    await persistSession(session);
}

/** Complete a validated frontend account login and its transport result in one stored-session commit. */
export async function loginUserWithSession<Result>(body: any, req: Request,
    options: IdentityCompletionOptions<Result>): Promise<IdentityCompletionReceipt<Result>> {

    // Resolve credentials/resend before locking, without mutating request authority.
    const user = await resolveLoginUser(body, token => identityLink(`/users/activate/${encodeURIComponent(token)}`, options), options);

    /** Apply shared authority mutation, then prepare completion while rollback is still possible. */
    async function prepareLogin(_manager: EntityManager, session: Request['session']): Promise<Result> {
        await saveAccountIdentity(session, user);
        return options.prepareResult(session, _manager);
    }
    return commitIdentityCompletion(req, options.context, prepareLogin, true);
}

/** Read the selected generated Overview region and its separate manager page on the admitted Session. */
export async function readOverview(query: ApiOperationMap['getOverview']['parameters']['query'], admission: ApiSessionAdmissionEvidence) {
    const region: OverviewQuery = {collection: query.collection, region: query.region, type: query.type ?? 'all', q: query.q ?? '',
        page: Number(query.page ?? 1), childPage: Number(query.childPage ?? 1), eventId: query.eventId};
    const [view] = await readPermissionOverviewViews({session: admission, queries: [region],
        accessPage: query.accessPage === undefined ? undefined : Number(query.accessPage)});
    if (!view) throw new APIError('Overview source unavailable', {}, 503);
    return view;
}

/**
 * Prepare frontend recovery's existing generic confirmation and optional token/mail
 * on the locked completion transaction. Unknown accounts stay a quiet no-op;
 * setup errors roll back, while caught SMTP failure retains normal confirmation.
 * Inactive-login resend retains its separate credential-admission ordering.
 */
export async function requestPasswordResetWithSession<Result>(username: string, req: Request,
    options: IdentityCompletionOptions<Result>): Promise<IdentityCompletionReceipt<Result>> {

    /** Reuse username-first discovery without another connection or an account-found result. */
    async function prepareRecovery(manager: EntityManager, session: Request['session']) {
        const user = await resolveNamedAccount(username, manager);
        await options.beforeIdentityMail?.(user?.email ?? username);
        let emailReceipt: PreparedIdentityEmail | null = null;
        if (user) {

            // Token persistence, recipient/templates and cached sender setup can
            // still fail here. No private link or discovery flag enters the reply.
            const token = await userService.generatePasswordResetToken(user.username, manager);
            const link = identityLink(`/users/reset-password/${encodeURIComponent(token)}`, options);
            emailReceipt = preparePasswordResetEmail({name: resolveEmailRecipientName(user.name, user.username), address: user.email}, link);
        }
        const result = await options.prepareResult(session, manager);
        return {result, emailReceipt};
    }
    const committed = await commitIdentityCompletion(req, options.context, prepareRecovery, Boolean(options.persistCompletion));

    // The operation is final. Existing SMTP catch semantics keep generic success;
    // delivery cannot reopen admission, rerender output or overwrite another actor.
    if (committed.result.emailReceipt) {
        await settleIdentityDelivery(committed.result.emailReceipt);
    }
    return Object.freeze({session: committed.session, result: committed.result.result});
}

/** Token-page admission uses the existing verification owner and controller message;
 * TOKEN_INVALID supplies the versioned adapter's stable, private-data-free cause. */
export async function checkPasswordForgotToken(token: string) {

    // Admission and consumption share the same token diagnostic owner.
    await requirePasswordResetToken(token);
}

/** Preserve reset's mismatch-before-token check and existing renderer data. */
function validatePasswordResetInput(token: string, body: any) {
    const {password, confirmPassword} = body;
    if (password !== confirmPassword) {
        throw new ValidationError('users/reset-password', 'Passwords do not match!', {token}, {cause: 'PASSWORD_MISMATCH'});
    }

    // Reject an invalid replacement before reading or consuming its reset token.
    requireNewPassword(password, 'users/reset-password');
    return password;
}

/**
 * Consume a frontend reset capability exactly once with its prepared API/document
 * completion. The session/token locks and password update share one manager;
 * unchanged actor state needs no JSON write.
 */
export async function resetPasswordWithSession<Result>(token: string, body: any, req: Request,
    options: IdentityCompletionOptions<Result>): Promise<IdentityCompletionReceipt<Result>> {
    const password = validatePasswordResetInput(token, body);

    /** Recheck the locked capability, prepare output and update password/token before final commit. */
    async function consumeReset(manager: EntityManager, session: Request['session']): Promise<Result> {
        const user = await requirePasswordResetToken(token, manager, true);

        const result = await options.prepareResult(session, manager);
        await userService.resetPassword(user.username, password, manager);
        return result;
    }
    return commitIdentityCompletion(req, options.context, consumeReset, Boolean(options.persistCompletion));
}

/**
 * Commit a frontend token consumption with its prepared API/document completion.
 * Session and token locks share one connection. No mutable-context check,
 * flash save or token projection follows this commit, and the public receipt
 * never contains the capability.
 */
export async function activateAccountWithSession<Result>(token: string, req: Request,
    options: IdentityCompletionOptions<Result>): Promise<IdentityCompletionReceipt<Result>> {

    /** Admit the currently valid locked token and prepare feedback before either write. */
    async function activateWithinSession(manager: EntityManager, session: Request['session']): Promise<Result> {
        const user = await requireActivationToken(token, manager);

        // Preparation can still reject without consuming the token. The update
        // and optional staged document flash belong to this same final commit.
        const result = await options.prepareResult(session, manager);
        await userService.activateUser(user.id, manager);
        return result;
    }

    return commitIdentityCompletion(req, options.context, activateWithinSession, Boolean(options.persistCompletion));
}

/** Prepare configured provider login through the protocol owner; the route persists its PKCE/state and delivers the returned authorization URL. */
export async function loginUserWithOidc(session: Request['session']) {

    // Delegates to startLogin (buildAuthorizationUrl + session PKCE/nonce)
    return oidc.startLogin(session);
}

/** Complete validated provider login through the local account owner, then save identity and tokens together. */
export async function loginUserWithOidcCallback(req: Request) {

    // Protocol validation finishes before any local account or session authority changes.
    const {issuer, identityClaims, tokens} = await oidc.exchangeCallback(req);

    // Resolve the established linking/provisioning policy before changing session authority.
    const user = await findOrCreateUserFromOidc(issuer, identityClaims);
    applyAccountIdentity(req.session, user);

    // Provider tokens follow identity selection; no early save occurs through the shared synchronous helper.
    req.session.tokens = {
        id_token: tokens.id_token,
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_at: tokens.expires_at, // epoch seconds if present
        token_type: tokens.token_type,
    };

    // Clear transient OIDC artifacts
    req.session.oidc = undefined;

    // Persist once after clearing transient protocol state, retaining the original provider completion boundary.
    await persistSession(req.session);
}

/** Preserve ordinary local/provider logout's redirect result and provider-error propagation after local persistence. */
export function logoutUserOidc(session: Request['session']): Promise<string>;

/** Expose explicit provider-delivery warning evidence while retaining the same completed local logout. */
export function logoutUserOidc(session: Request['session'], presentation: ProviderLogoutPresentation): Promise<ProviderLogoutOutcome>;

/** Coordinate local/provider logout; explicit outcome consumers distinguish only post-save provider failure. */
export async function logoutUserOidc(session: Request['session'], presentation?: ProviderLogoutPresentation): Promise<string | ProviderLogoutOutcome> {

    // Provider-bearing account deletion keeps its current string/error contract.
    return presentation ? oidc.logout(session, presentation) : oidc.logout(session);
}

/**
 * Complete only ordinary frontend logout on fresh locked session evidence. Every
 * truthy token object belongs to the existing provider workflow, including an
 * empty object; its preparation/failure ordering is deliberately untouched.
 * Anonymous authority and the prepared completion share this operation's commit.
 */
export async function logoutUserWithSession<Result>(req: Request,
    options: IdentityCompletionOptions<Result>): Promise<IdentityCompletionReceipt<Result>> {

    /** Reuse the existing logout mutation only after excluding the protected provider path under the lock. */
    async function prepareLogout(manager: EntityManager, session: Request['session']): Promise<Result> {

        // The request's earlier token-free classification is not enduring proof.
        // Abort before clearing authority if fresh stored evidence needs its provider.
        if (session.tokens) throw new ApiProblem('SESSION_CONTEXT_CHANGED');
        await logoutUserOidc(session);

        // The inner save is deferred on staging. Fallible output or document
        // notice preparation still precedes the outer owner's only durable write.
        return options.prepareResult(session, manager);
    }
    return commitIdentityCompletion(req, options.context, prepareLogout, true);
}

// Guests

/** Replace guest authority and rotate its scope identically for direct and guarded transitions. */
function setGuestIdentity(session: Request['session'], guest: Guest): void {
    session.auth = {guest};
    session.profile = guest.profile;
    rotateFrontendSessionContext(session);
}

/**
 * Resolve a private guest login token before replacing the active identity. An API
 * caller rechecks its captured context after the lookup; direct callers keep the
 * same invalid-token diagnostic and session persistence without that extra guard.
 */
export async function loginGuest(guestId: string, token: string, session: Request["session"], options?: IdentityTransitionOptions,
    manager?: EntityManager) {

    // Token verification returns the persisted guest and its profile. Submitted
    // profile identifiers never choose the identity attached to this session.
    const guest = await requireGuestLoginToken(guestId, token, manager);

    // The lookup may have yielded to another tab. Finish the optional admission
    // check before changing authority, then persist the rotated identity together.
    await options?.beforeTransition?.();
    setGuestIdentity(session, guest);
    await persistSession(session);
}

/** Reuse guest-token admission under the locked completion transaction, without a second connection. */
export async function loginGuestWithSession<Result>(guestId: string, token: string, req: Request,
    options: IdentityCompletionOptions<Result>): Promise<IdentityCompletionReceipt<Result>> {

    /** Shared validation/authority logic runs only on isolated staging until its result is ready. */
    async function prepareGuestLogin(manager: EntityManager, session: Request['session']): Promise<Result> {
        await loginGuest(guestId, token, session, undefined, manager);
        return options.prepareResult(session, manager);
    }
    return commitIdentityCompletion(req, options.context, prepareGuestLogin, true);
}

/** Admit the shared stored-name rule before guest creation, preserving the
 * existing required-name diagnostic and email normalization. */
function normalizeGuestContact(username: string, email: string | undefined): string | undefined {
    if (!username) throw new ValidationError('users/register-guest', 'Username required', {username, email});
    requireIdentityName(username);
    return email?.trim().toLowerCase();
}

/**
 * Commit a versioned guest, profile and stored session together under the original
 * session row lock. Prepare every response/mail variant before that final commit;
 * a rollback leaves request authority untouched, while later delivery cannot turn
 * completed creation into a rejection or reopen it against another tab's actor.
 */
export async function registerGuestWithSession<Result>(username: string, email: string | undefined,
    req: Request, options: GuestRegistrationTransactionOptions<Result>): Promise<RegistrationReceipt<Result>> {
    const normalizedEmail = normalizeGuestContact(username, email);

    /** Create the guest on the shared locked transaction and prepare its private completion. */
    async function createGuestRegistration(manager: EntityManager, session: Request['session']) {
        const guest = await userService.createGuest(username, normalizedEmail, manager);
        setGuestIdentity(session, guest);

        // Token/link projection, every validated serialized API outcome and both
        // email renderings can still fail here and roll back all new records.
        const personalLink = identityLink(`/guest/${encodeURIComponent(guest.id)}/login/${encodeURIComponent(guest.token)}`, options);
        const results = await options.prepareResult(session, personalLink);
        const emailReceipt = normalizedEmail ? prepareGuestLinkEmail({
            name: resolveEmailRecipientName(guest.username, guest.profile?.name), address: normalizedEmail,
        }, personalLink) : null;

        return {results, emailReceipt};
    }

    return commitRegistration(req, options.context, createGuestRegistration, true);
}

/**
 * Share registration's captured-context admission, isolated staging and commit
 * finality. Feature callbacks own their records and response/mail preparation;
 * DBAL owns the session lock and transaction, while SMTP remains postcommit delivery.
 */
async function commitRegistration<Result>(req: Request, context: string | null,
    prepare: RegistrationPreparation<Result>,
    persistSessionState: boolean): Promise<RegistrationReceipt<Result>> {

    // The shared owner finishes all locked persistence before external mail can
    // run. Registration's variant selection is a delivery outcome only.
    const completed = await commitIdentityCompletion(req, context, prepare, persistSessionState);
    const committed = completed.result;

    let emailDelivery: RegistrationEmailDelivery = 'not-requested';
    if (committed.emailReceipt) {
        emailDelivery = await settleIdentityDelivery(committed.emailReceipt) ? 'sent' : 'failed';
    }
    return Object.freeze({session: completed.session, result: committed.results[emailDelivery], emailDelivery});
}

/** A prepared SMTP receipt can report failure after commit, never reject or replay its finished business operation. */
async function settleIdentityDelivery(receipt: PreparedIdentityEmail): Promise<boolean> {

    // Setup, persistence and result validation have already finished. Catch only
    // this opaque external boundary, including an unexpected delivery rejection.
    try { return await receipt.deliver(); }
    catch { return false; }
}

/**
 * Prepare a captured frontend identity operation on fresh locked session evidence.
 * Callbacks own business checks and completion data; DBAL owns the transaction.
 * Original request authority stays untouched until a successful adapter adopts
 * the receipt, preventing Express autosave from leaking rolled-back state.
 */
async function commitIdentityCompletion<Result>(req: Request, context: string | null,
    prepare: IdentityCompletionPreparation<Result>,
    persistSessionState: boolean, superseded?: IdentityCompletionFallback<Result>, reviewFence?: IdentityReviewFence): Promise<IdentityCompletionReceipt<Result>> {
    const sessionId = req.sessionID;

    /** Feedback may be omitted, but its old request must never autosave over a newer identity. */
    function rejectOrOmitSuperseded(): IdentityCompletionReceipt<Result> {

        // Identity commands still reject before business writes. Only the approved
        // feedback caller supplies this no-op result; never adopt the newer actor.
        if (!superseded) throw new ApiProblem('SESSION_CONTEXT_CHANGED');
        return Object.freeze({session: stageIdentitySession(req, req.session), result: superseded()});
    }

    /** Keep every prepared write and optional completion session on the locked connection. */
    async function prepareLocked(manager: EntityManager, lockedSession: Session | null) {

        // Prepared account review holds the same owner fence before opening the consistent view.
        if (reviewFence && lockedSession) await reviewFence(manager);

        // The library remains the owner of expiry, destroyed-row and JSON
        // semantics. Recognized sessions must retain their captured authority;
        // absence is allowed only for an admitted, uninitialized server candidate.
        const store = userService.createSessionStore(manager);
        const stored = await readStoredSession(store, sessionId);
        if (stored) {
            if (!lockedSession || !sameFrontendSessionIdentity(req.session, stored)
                || readFrontendSessionMetadata(stored, sessionId).context !== context) return rejectOrOmitSuperseded();
        } else {

            // A login/guest creation can be the browser's first session-changing
            // action. No empty row is saved before credential/business validation.
            // Previously observed, expired or destroyed authority cannot use this path.
            const original = req.session;
            if (lockedSession || req.apiSessionStored !== false || context !== null || original.auth || original.profile
                || original.tokens || original.oidc || original.frontendContext || original.frontendCsrfToken) {
                return rejectOrOmitSuperseded();
            }
        }

        // No staged authority/completion reaches request autosave on rollback.
        // Account API signup has no identity change and needs no session write.
        // Capture before staging: Cookie construction and flash consumption can
        // share nested objects with this decoded store value. Compare snapshots,
        // never two aliases after preparation has already mutated them.
        const original = stored ?? req.session;
        const originalJson = persistSessionState ? JSON.stringify(original) : undefined;
        const session = stageIdentitySession(req, original);
        const result = await prepare(manager, session);
        if (persistSessionState && JSON.stringify(session) !== originalJson) {
            await writeStoredSession(store, sessionId, session);
        }
        return Object.freeze({session, result});
    }

    // Serialization, SQL and ambiguous commit errors propagate unchanged. Only
    // an actually completed transaction may acknowledge registration success.
    return userService.withIdentitySessionTransaction(sessionId, prepareLocked, !!reviewFence);
}

/**
 * Complete document feedback on its originating generation using the existing
 * locked Session owner. Superseded feedback is omitted without changing captured
 * authority; both committed consumption and omission seal later response saves.
 */
export async function completeDocumentFeedback<Result>(req: Request,
    prepare: DocumentFeedbackPreparation<Result>): Promise<Result | undefined> {

    // For expiry feedback this is the completed logout's generation, rather than
    // the earlier captured actor. Nothing reloads or adopts another tab's actor.
    const context = readFrontendSessionMetadata(req.session, req.sessionID).context;

    /** Apply this document's feedback callback only to isolated staging on the already locked completion connection. */
    async function prepareFeedback(_manager: EntityManager, session: Request['session']): Promise<Result | undefined> {
        return prepare(session);
    }
    const completed = await commitIdentityCompletion(req, context, prepareFeedback, true, () => undefined);

    // The same staged save acknowledgement prevents Express from writing an old
    // full snapshot after this transaction or after another identity has won.
    req.session = completed.session;
    return completed.result;
}

/**
 * Deliver every matching guest's existing recovery link through the selected
 * direct or bounded frontend destination. An unknown email remains a quiet no-op; this
 * operation neither creates identities nor exposes recovery tokens in its reply.
 */
export async function recoverGuestAccount(email: string, options?: IdentityLinkOptions) {

    // Resolve persisted matches once, then build each private link through its
    // established destination owner. The email owns those links, not an API DTO.
    const guests = await userService.getGuestByEmail(email);
    await options?.beforeIdentityMail?.(guests[0]?.email ?? email);
    const guestLinkData: GuestLinkData[] = [];
    for (let guest of guests) {
        const link = options?.frontend
            ? identityLink(`/guest/${encodeURIComponent(guest.id)}/login/${encodeURIComponent(guest.token)}`, options)
            : buildGuestLink(guest.id, guest.token);
        guestLinkData.push({...guest, link});
    }

    // Mail only when matches exist, while the requesting surface keeps the same
    // public confirmation for known and unknown addresses.
    if (guestLinkData.length > 0) {
        const recipientNames = [...new Set(guestLinkData.map(guest => resolveEmailRecipientName(guest.username, guest.profile?.name)))].filter(Boolean).join(' / ');
        await mailer.sendGuestRecoveryEmail({name: recipientNames, address: email}, guestLinkData);
    }
}

/** Return only whether the existing normalized-address lookup has a match; transport callers separately own lookup budgets and public disclosure. */
export async function hasGuestAccountForEmail(email: string) {
    const guests = await userService.getGuestByEmail(email);
    return guests.length > 0;
}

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
