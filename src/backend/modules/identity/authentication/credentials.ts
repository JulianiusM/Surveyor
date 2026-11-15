/**
 * Owns shared credential and saved-capability admission for account and Guest authentication.
 * Document/API controllers reuse username-first account lookup, password and activation/resend rules,
 * reset/activation/Guest capability checks and the authored new-password guard. UserService supplies
 * queries and optional held managers; controllers own Session staging, committed identity adoption and
 * response completion. Inactive-login activation mail retains its established pre-transition boundary,
 * and successful checks never independently change Session identity or commit the caller's transaction.
 */

import type {InactiveAccountCause, NewPasswordTemplate, ActivationLinkBuilder, IdentityLinkOptions} from '../../../../types/server/IdentityTypes';
import type {EntityManager} from 'typeorm';
import {User} from '../../database/entities/user/User';
import {Guest} from '../../database/entities/user/Guest';
import * as userService from '../../database/services/UserService';
import mailer, {resolveEmailRecipientName} from '../../email';
import {ExpectedError} from '../../lib/errors';
import {ValidationError} from '../../lib/errors';
import {isNewPasswordValid} from '../../../../common/lib/frontendIdentity';
import {createTranslator} from '../../../../common/localization/translator';

/**
 * Reject registration when username already resolves to an existing account in the supplied persistence scope.
 * Use the optional manager for the caller's existing transaction and preserve the registration template,
 * cause and safe username/email redisplay fields. This availability read does not reserve a username
 * or replace the eventual database uniqueness constraint; passwords never enter its rejection payload.
 */
export async function requireAvailableUsername(username: string, email: string, manager?: EntityManager): Promise<void> {
    const existingUser = await userService.getUserByUsername(username, manager);
    if (existingUser) {
        throw new ValidationError('users/register', 'This username is already taken.', {username, email}, {cause: 'USERNAME_TAKEN'});
    }
}

/**
 * Resolve a credential/recovery identifier by username first, then email only when no username matches.
 * Use the optional manager for both lookups so recovery completion stays in its current persistence
 * scope. Return the matching User or absence without verifying credentials, activating an account or
 * changing a Session; login admission retains its ordinary pre-lock lookup workflow.
 */
export async function resolveNamedAccount(username: string, manager?: EntityManager) {

    // Recovery supplies its completion manager for both reads. Credential
    // admission retains ordinary DBAL reads before the identity lock is acquired.
    const user = await userService.getUserByUsername(username, manager);
    return user ?? await userService.getUserByEmail(username, manager);
}

/**
 * Validate submitted username/password and return the active matching account without changing Session identity.
 * Keep missing-user and wrong-password diagnostics indistinguishable and expose only username for
 * form recovery. Optional credential/mail admission hooks run at their declared stages. An inactive
 * account may receive a refreshed activation token/email before rejection; that established side effect
 * stays outside a later identity transaction, and mail failures propagate rather than producing login success.
 */
export async function resolveLoginUser(body: any, activationLink: ActivationLinkBuilder, options?: IdentityLinkOptions) {

    // Keep credentials inside this check; rejected forms redisplay only
    // the submitted username and retain their common invalid-login diagnostic.
    const {username, password} = body;
    const returnInfo = {username};

    if (!username || !password) {
        throw new ValidationError('users/login', 'Invalid username/email or password', returnInfo, {cause: 'INVALID_CREDENTIALS'});
    }

    // Preserve username-first resolution and indistinguishable missing-user /
    // invalid-password errors.
    const user = await resolveNamedAccount(username);
    await options?.credentialAdmission?.account(user?.id ?? null);
    if (!user) {
        throw new ValidationError('users/login', 'Invalid username/email or password', returnInfo, {cause: 'INVALID_CREDENTIALS'});
    }

    const isValidPassword = await userService.verifyPassword(user.id, password);
    if (!isValidPassword) {
        throw new ValidationError('users/login', 'Invalid username/email or password', returnInfo, {cause: 'INVALID_CREDENTIALS'});
    }
    await options?.credentialAdmission?.verified();

    // Inactive login is not a Session transition. Refresh expired activation
    // mail first, then reject with the same inactive/resend cause.
    if (!user.isActive) {
        let errorMsg = 'User not activated.';
        let cause: InactiveAccountCause = 'ACCOUNT_INACTIVE';
        if ((user.activationTokenExpiration ?? new Date(0)) < new Date()) {
            await options?.beforeIdentityMail?.(user.email);
            const token = await userService.generateActivationToken(user.id);
            const link = activationLink(token);
            await mailer.sendActivationEmail({name: resolveEmailRecipientName(user.name, user.username), address: user.email}, link);
            cause = 'ACTIVATION_RESENT';
            errorMsg += ' The activation link has expired. A new one has been sent to your email account.';
        }

        throw new ValidationError('users/login', errorMsg, returnInfo, {cause});
    }

    return user;
}

/**
 * Resolve the saved reset capability using the optional manager and requested locking mode.
 * Preserve the store query's ordinary expiry predicate; when lock=true, recheck returned expiration
 * against current time after any lock wait. Invalid/expired evidence throws the established 401 token
 * diagnostic. This admission neither consumes the capability nor writes a password or Session.
 */
export async function requirePasswordResetToken(token: string, manager?: EntityManager, lock = false) {
    const user = await userService.verifyPasswordResetToken(token, manager, lock);

    // Ordinary queries retain their existing expiry predicate. A frontend lock can
    // wait past that query timestamp, so validate its returned expiry again.
    if (!user || lock && (!user.resetTokenExpiration || user.resetTokenExpiration <= new Date())) {
        throw new ExpectedError('Invalid or expired token', 'error', 401, {}, {cause: 'TOKEN_INVALID'});
    }
    return user;
}

/**
 * Resolve and lock the saved activation capability on the supplied identity-completion manager.
 * Recheck actual returned expiration after waiting for its lock, rejecting missing/expired evidence with
 * the existing 401 token diagnostic. Return the User for the admitted completion owner; this check
 * does not activate it, consume its token or independently commit the surrounding transaction.
 */
export async function requireActivationToken(token: string, manager: EntityManager): Promise<User> {
    const user = await userService.verifyActivationToken(token, manager, true);

    // Lock acquisition may outlive the query's initial expiry timestamp.
    if (!user || !user.activationTokenExpiration || user.activationTokenExpiration <= new Date()) {
        throw new ExpectedError('Invalid or expired token', 'error', 401, {}, {cause: 'TOKEN_INVALID'});
    }
    return user;
}

/**
 * Require the saved Guest capability to match both guestId and opaque token in the selected persistence scope.
 * Return the actual Guest or throw the established invalid/mismatched-token 401 diagnostic. Submitted
 * Profile data does not select the identity, and this check performs no Session replacement or Profile
 * ownership mutation; the controller owns subsequent admitted identity completion.
 */
export async function requireGuestLoginToken(guestId: string, token: string, manager?: EntityManager): Promise<Guest> {
    const guest = await userService.getGuestByToken(token, guestId, manager);
    if (!guest) {
        throw new ExpectedError('Invalid or mismatched token', 'error', 401, {}, {cause: 'TOKEN_INVALID'});
    }
    return guest;
}

/**
 * Require the submitted new password to satisfy the shared authored credential rule before a write.
 * Use the supplied registration/reset template for the existing localized validation diagnostic and
 * assert the admitted value is a string. No secret/body is echoed, trimmed or normalized, so later
 * hashing consumes exactly the submitted validated string; this guard performs no persistence.
 */
export function requireNewPassword(password: unknown, template: NewPasswordTemplate): asserts password is string {

    // No submitted secret, form body, trimming or normalized replacement enters
    // the diagnostic. Hashing receives exactly the validated input string.
    if (!isNewPasswordValid(password)) {
        throw new ValidationError(template,
            createTranslator('en').t('auth.passwordRequirements'),
            {}, {cause: 'VALIDATION_FAILED'});
    }
}
