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
 * Coordinates local-account, Guest and provider authentication for document and API callers.
 * Identity features own credential checks and selection rules, while DBAL owns account and Profile records.
 * This controller prepares account and Guest receipts through the shared Session completion operation.
 * SMTP and provider handoffs retain their caller-specific ordering and failure behavior.
 */

import type {PageEntryOutcomeContract} from '../../../types/shared/ApiSchemas';
import type {RegistrationPreparation, GuestLinkData} from '../../../types/server/UserTypes';
import {Request} from 'express';
import type {EntityManager} from 'typeorm';
import {Guest} from '../../modules/database/entities/user/Guest';
import {User} from '../../modules/database/entities/user/User';
import * as userService from '../../modules/database/services/UserService';
import {
    requireNewPassword,
    requireAvailableUsername,
    resolveLoginUser,
    resolveNamedAccount,
    requirePasswordResetToken,
    requireActivationToken,
    requireGuestLoginToken
} from '../../modules/identity/authentication/credentials';
import {
    requireLocalRegistrationNames,
    requireIdentityName
} from '../../modules/identity/validation';
import {getDefaultProfile} from '../../modules/identity/profiles/selection';
import {
    findOrCreateUserFromOidc
} from '../../modules/identity/authentication/oidcProvisioning';
import mailer, {
    prepareActivationEmail, prepareGuestLinkEmail, preparePasswordResetEmail, resolveEmailRecipientName,
} from '../../modules/email';
import type {PreparedIdentityEmail} from '../../../types/server/EmailTypes';
import {ValidationError} from '../../modules/lib/errors';
import {persistSession} from '../../modules/lib/identity/session';
import {rotateFrontendSessionContext} from '../../modules/lib/identity/frontendSession';
import type {AccountRegistrationTransactionOptions, RegistrationEmailDelivery, RegistrationReceipt, GuestRegistrationTransactionOptions, IdentityCompletionOptions, IdentityCompletionReceipt, IdentityLinkOptions, IdentityTransitionOptions, ProviderLogoutOutcome, ProviderLogoutPresentation} from '../../../types/server/IdentityTypes';
import {ApiProblem} from '../../modules/api/errors';
import {buildGuestLink, guestLoginPath, identityLink} from '../../modules/identity/authentication/links';
import * as oidc from '../../modules/identity/authentication/oidcProtocol';
import type {SessionLike} from '../../../types/server/PermissionTypes';
import {commitIdentityCompletion} from './completion';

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
        const personalLink = identityLink(guestLoginPath(guest.id, guest.token), options);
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
            ? identityLink(guestLoginPath(guest.id, guest.token), options)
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
