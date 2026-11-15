/**
 * Owns provider-account resolution, configured email linking and just-in-time User/Profile provisioning.
 * An exact issuer/subject binding wins before optional provider claim changes. Explicit operator policy
 * controls email trust/rebinding, while new accounts reuse bounded display projection, username search
 * and the existing synthetic-email retry. UserService owns locked queries and provisioning transactions;
 * the controller retains provider transport and Session completion. Operator policy owns provider claim
 * trust without requiring email_verified, while issuer/subject identity retains its exact spelling.
 */

import type {EntityManager} from 'typeorm';
import type {OidcClaims} from '../../../../types/server/UserTypes';
import {User} from '../../database/entities/user/User';
import * as userService from '../../database/services/UserService';
import {ApiProblem} from '../../api/errors';
import settings from '../../settings';
import {identityNamePolicy} from '../../../../common/generated/passwordPolicy';

/**
 * Bound only a newly provisioned provider display name to the authored identity-name code-point maximum.
 * Iterate Unicode characters without splitting supplementary pairs and stop at the limit without first
 * allocating the whole claim. Return preserved-prefix spelling; issuer, subject, email and username
 * identity are never normalized through this projection, and existing stored names are not rewritten.
 */
export function projectProviderDisplayName(name: string): string {
    let projected = '';
    let length = 0;

    // Stop at the bound without first allocating every code point of a large
    // provider claim. Ordinary names keep their original exact spelling.
    for (const character of name) {
        if (length === identityNamePolicy.maxLength) break;
        projected += character;
        length++;
    }
    return projected;
}

/**
 * Choose a provider-provisioning username using the existing normalization and sequential search policy.
 * Lowercase/filter/truncate base to thirty ASCII characters (or user), test the base then numbered suffixes,
 * and finally use the existing clock suffix fallback. Database checks do not reserve a candidate;
 * constraint failure still belongs to persistence. Provider issuer/subject/email identity is not transformed here.
 */
async function toUniqueUsername(base: string): Promise<string> {

    // Normalize before any uniqueness query; all candidates share the original
    // provider provisioning policy independently of email-link permissions.
    const sanitized = base.toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 30) || 'user';
    if (!(await userService.usernameExists(sanitized))) return sanitized;

    // Retain sequential suffix selection and the existing final fallback.
    for (let i = 1; i < 10_000; i++) {
        const candidate = `${sanitized}-${i}`;
        if (!(await userService.usernameExists(candidate))) return candidate;
    }
    return `${sanitized}-${Date.now()}`;
}

/**
 * Resolve an exact issuer/subject binding, operator-enabled email link or newly provisioned provider account.
 * Existing binding wins before optional claim changes. Email linking/rebinding uses explicit configured
 * trust and locked current account evidence, without requiring email_verified. Otherwise retain the
 * existing username/display/email fallback policy and transactional Profile/account save order. This
 * feature returns a User; controller Session completion and provider transport remain separate owners.
 */
export async function findOrCreateUserFromOidc(oidcIssuer: string, claims: OidcClaims): Promise<User> {
    const {sub, email, preferred_username, name} = claims;
    const {oidcLinkByEmail: linkByEmail, oidcAllowEmailRebinding: allowEmailRebinding} = settings.value;

    // An existing issuer/subject binding remains authoritative even if later
    // provider email/name claims change or both optional linking switches are off.
    let user = await userService.findOidcAccount(oidcIssuer, sub);
    if (user) return user;

    if (linkByEmail && email) {

        /**
         * Attempt the operator-enabled provider email link against a freshly locked account on this manager.
         * Return null when no eligible account matches. Existing partial/different binding requires the separate
         * rebind opt-in before any activation/binding write; refusal exposes no account details. Persist admitted
         * issuer/subject and activation in this transaction without deriving trust from an unvalidated browser claim.
         */
        async function linkExistingAccount(manager: EntityManager): Promise<User | null> {
            const candidate = await userService.findOidcEmailAccount(email!, manager, true);
            if (!candidate) return null;

            // A partial or different binding is already identity evidence. Only
            // the separate operator opt-in permits replacing it; reject before
            // activation or binding writes, without exposing account details.
            const hasBinding = Boolean(candidate.oidcIssuer || candidate.oidcSub);
            const sameBinding = candidate.oidcIssuer === oidcIssuer && candidate.oidcSub === sub;
            if (hasBinding && !sameBinding && !allowEmailRebinding) {
                throw new ApiProblem('FORBIDDEN');
            }
            candidate.oidcIssuer = oidcIssuer;
            candidate.oidcSub = sub;
            if (candidate.isActive !== true) candidate.isActive = true;
            return userService.saveOidcAccount(candidate, manager);
        }
        user = await userService.withUserTransaction(linkExistingAccount);
        if (user) return user;
    }

    // Keep the existing new-account name, email fallback and profile/account
    // save order. Disabled email linking does not attach a matching local user.
    const baseUsername = preferred_username || (email ? email.split('@')[0] : `oidc_${sub.slice(0, 8)}`);
    const uniqueUsername = await toUniqueUsername(baseUsername);
    const displayName = projectProviderDisplayName(name || baseUsername);
    let emailToUse = email || `${sub}@no-email.local`;
    if (email) {
        const emailTaken = await userService.accountEmailExists(email);
        if (!linkByEmail || emailTaken) emailToUse = `${sub}@no-email.local`;
    }

    /**
     * Construct and persist the original related provider User/Profile records on one provisioning transaction.
     * Use the already selected unique candidate, bounded display name, email fallback and exact provider
     * binding, then save Profile before User through DBAL owners. Populate the returned relation fallback
     * when needed without another Profile write; no Session is adopted or external notification sent here.
     */
    async function provisionAccount(manager: EntityManager): Promise<User> {

        // Repository construction retains relation-copy semantics. No new
        // provider-name normalization or additional profile writes are introduced.
        const {user: newUser, profile: newProfile} = userService.prepareOidcRecords(manager, {
            username: uniqueUsername, name: displayName, email: emailToUse,
            password: null, isActive: true, oidcIssuer, oidcSub: sub,
        }, {name: displayName, defaultForOwner: true});
        const savedProfile = await userService.saveProvisionedProfile(newProfile, manager);
        const savedUser = await handleUserSaving(newUser, sub, manager);
        if (!savedUser.profiles || savedUser.profiles.length === 0) savedUser.profiles = [savedProfile];
        return savedUser;
    }
    return userService.withUserTransaction(provisionAccount);
}

/**
 * Persist the provider User and retain the established duplicate-constraint synthetic-email retry.
 * Use the optional existing manager, retry once with sub-based no-email address only for the recognized
 * duplicate code/message signals, and propagate unrelated or failed-retry errors. This does not promise
 * every uniqueness race is recoverable or alter issuer/subject/username identity to force persistence.
 */
async function handleUserSaving(user: User, sub: string, manager?: EntityManager): Promise<User> {

    // Only the original database constraint signals permit retrying with the
    // existing synthetic address; other failures retain their original outcome.
    try {
        user = await userService.saveOidcAccount(user, manager);
    } catch (error: any) {
        const message = String(error?.message || '');
        if (error?.code === 'ER_DUP_ENTRY' || error?.code === '23505' || message.includes('UNIQUE')) {
            user.email = `${sub}@no-email.local`;
            user = await userService.saveOidcAccount(user, manager);
        } else {
            throw error;
        }
    }
    return user;
}
