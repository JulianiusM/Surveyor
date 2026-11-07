import type {InactiveAccountCause, NewPasswordTemplate} from '../../types/IdentityTypes';
import type {ActivationLinkBuilder, IdentityTokenPreparation, ProfileCleanupPreparation} from '../../types/IdentityTypes';
import type {Request} from 'express';
import type {EntityManager} from 'typeorm';
import type {SessionLike} from '../../types/PermissionTypes';
import type {IdentityLinkOptions, PreparedOwnerCleanup, ProfileOwnerCleanup} from '../../types/IdentityTypes';
import type {PreparedIdentityEmail} from '../../types/EmailTypes';
import type {OidcClaims} from '../../types/UserTypes';
import {User} from './database/entities/user/User';
import {Guest} from './database/entities/user/Guest';
import {Profile} from './database/entities/user/Profile';
import * as userService from './database/services/UserService';
import mailer, {prepareDeletionEmail, prepareMigrationEmail, resolveEmailRecipientName} from './email';
import {ExpectedError, ValidationError} from './lib/errors';
import {ApiProblem} from './api/problem';
import {uuidKey} from './lib/util';
import {isNewPasswordValid} from '../../common/lib/frontendIdentity';
import {createTranslator} from '../../common/localization/translator';
import {contractValidator} from './api/contracts';
import settings from './settings';
import {identityNamePolicy} from '../../common/generated/passwordPolicy';
import type {IdentityTokenRow, IdentityUsernameEvidence, IdentityNameEvidence} from '../../types/IdentityTypes';

/** Preserve registration's username diagnostic on the caller's existing transaction. */
export async function requireAvailableUsername(username: string, email: string, manager?: EntityManager): Promise<void> {
    const existingUser = await userService.getUserByUsername(username, manager);
    if (existingUser) {
        throw new ValidationError('users/register', 'This username is already taken.', {username, email}, {cause: 'USERNAME_TAKEN'});
    }
}

/** Resolve credential and recovery accounts by username before falling back to email. */
export async function resolveNamedAccount(username: string, manager?: EntityManager) {
    // Recovery supplies its completion manager for both reads. Credential
    // admission retains ordinary DBAL reads before the identity lock is acquired.
    const user = await userService.getUserByUsername(username, manager);
    return user ?? await userService.getUserByEmail(username, manager);
}

/**
 * Share credential/activation diagnostics before any identity mutation. Inactive
 * login may refresh and mail an activation token before rejecting; keep that
 * established workflow outside an identity transaction that would roll it back.
 * The controller supplies link presentation without giving this owner request state.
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

/** Share reset-token diagnostics; only a locked read rechecks expiry after its wait. */
export async function requirePasswordResetToken(token: string, manager?: EntityManager, lock = false) {
    const user = await userService.verifyPasswordResetToken(token, manager, lock);
    // Ordinary queries retain their existing expiry predicate. A frontend lock can
    // wait past that query timestamp, so validate its returned expiry again.
    if (!user || lock && (!user.resetTokenExpiration || user.resetTokenExpiration <= new Date())) {
        throw new ExpectedError('Invalid or expired token', 'error', 401, {}, {cause: 'TOKEN_INVALID'});
    }
    return user;
}

/** Recheck activation expiry after its existing token lock, before completion or writes. */
export async function requireActivationToken(token: string, manager: EntityManager): Promise<User> {
    const user = await userService.verifyActivationToken(token, manager, true);
    // Lock acquisition may outlive the query's initial expiry timestamp.
    if (!user || !user.activationTokenExpiration || user.activationTokenExpiration <= new Date()) {
        throw new ExpectedError('Invalid or expired token', 'error', 401, {}, {cause: 'TOKEN_INVALID'});
    }
    return user;
}

/** Admit the saved guest capability without selecting authority from submitted profile data. */
export async function requireGuestLoginToken(guestId: string, token: string, manager?: EntityManager): Promise<Guest> {
    const guest = await userService.getGuestByToken(token, guestId, manager);
    if (!guest) {
        throw new ExpectedError('Invalid or mismatched token', 'error', 401, {}, {cause: 'TOKEN_INVALID'});
    }
    return guest;
}

/** Select the explicit default, or the oldest saved profile, without changing the roster. */
export function getDefaultProfile(profiles: Profile[]) {
    const sortedProfiles = profiles.toSorted((a, b) => a.track.createdAt.getTime() - b.track.createdAt.getTime());
    let profile = sortedProfiles.find(p => p.defaultForOwner);
    // An owner without an explicit default retains its oldest saved profile.
    profile ??= sortedProfiles[0];
    return profile;
}

/** Resolve an account-owned profile through the caller's current persistence scope.
 * Session mutation and the transition callback remain in the controller. */
export async function selectAccountProfile(session: SessionLike, profileId?: string, manager?: EntityManager) {
    // Guest profiles belong to a separate identity and cannot use account profile
    // selection. A submitted identifier must belong to this account in the DB.
    if (!session.auth?.user) {
        throw new ExpectedError("Not logged in as user!", "error", 401);
    }

    let profile;
    if (profileId) {
        profile = await userService.getProfileById(profileId, manager);
        if (profile?.userId !== session.auth.user.id) {
            throw new ExpectedError("Invalid profile id", "error", 400, {}, {cause: 'PROFILE_SELECTION_INVALID'});
        }
    } else {
        const profiles = await userService.getProfilesForUser(session.auth.user.id, manager);
        if (profiles.length > 0) {
            profile = getDefaultProfile(profiles);
        } else {
            throw new ExpectedError("Invalid profile id", "error", 400, {}, {cause: 'PROFILE_SELECTION_INVALID'});
        }
    }
    return profile;
}

/** Admit one stored identity name through the same authored code-point rule used
 * by generated account, guest and profile request validators. Preserve its exact
 * spelling; each workflow retains its own blank-name and fallback behavior. */
export function requireIdentityName(name: unknown): void {
    // No submitted identity value enters the rejection diagnostic. The single
    // schema remains authoritative for both direct business and HTTP admission.
    if (!contractValidator('IdentityName')(name)) throw new ApiProblem('VALIDATION_FAILED');
}

/** Preserve local registration's existing form diagnostic while sharing the
 * identity-name admission used by guest registration and profile editing. */
export function requireLocalRegistrationNames(username: unknown, displayName: unknown): void {
    // Local callers retain their existing validation error/template boundary;
    // the business rule itself has one owner for all stored identity names.
    try {
        requireIdentityName(username);
        requireIdentityName(displayName);
    } catch (error) {
        if (!(error instanceof ApiProblem) || error.code !== 'VALIDATION_FAILED') throw error;
        throw new ValidationError('users/register', createTranslator('en').t('api:errors.VALIDATION_FAILED'),
            {}, {cause: 'VALIDATION_FAILED'});
    }
}

/** Fit only a newly provisioned provider's display value to the shared authored
 * storage bound. Unicode iteration preserves whole supplementary characters;
 * issuer, subject, email and username are never passed through this projection. */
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

/** Enforce the same authored new-credential rule before registration or reset can write anything. */
export function requireNewPassword(password: unknown, template: NewPasswordTemplate): asserts password is string {
    // No submitted secret, form body, trimming or normalized replacement enters
    // the diagnostic. Hashing receives exactly the validated input string.
    if (!isNewPasswordValid(password)) {
        throw new ValidationError(template,
            createTranslator('en').t('auth.passwordRequirements'),
            {}, {cause: 'VALIDATION_FAILED'});
    }
}

/** Apply the captured account/guest's ownership policy while its profile write is locked. */
export function requireCurrentProfileOwner(profile: Profile | null, actor: SessionLike): asserts profile is Profile {
    // A stale admitted profile does not authorize issuance after transfer or detachment.
    const account = actor.auth?.user;
    const guest = actor.auth?.guest;
    if (!profile || (account ? profile.userId !== account.id : !guest || !profile.guestId
        || uuidKey(profile.guestId) !== uuidKey(guest.id))) throw new ApiProblem('SESSION_CONTEXT_CHANGED');
}

/** Edit only the captured active profile on its existing completion transaction.
 * Keep exact names and default-field semantics; reject transferred ownership
 * under the shared owner/profile locks before either profile write begins. */
export async function updateProfile(body: any, actor: SessionLike, manager: EntityManager): Promise<Profile> {
    const {name, isDefault} = body;
    // Preserve blank-name diagnostics before the shared code-point bound, and
    // permit internal omission without trimming or inventing a replacement name.
    if (name?.trim()?.length === 0) {
        throw new ValidationError('users/profile/view', 'Invalid profile name', {}, {cause: 'PROFILE_NAME_REQUIRED'});
    }
    if (name !== undefined) requireIdentityName(name);

    // The Session owner has already locked/revalidated its generation. Serialize
    // this owner's default selection with transfer/deletion before the profile,
    // then let business ownership decide whether that fresh row is still usable.
    const profile = await userService.lockProfileForOwner(actor.profile!.id, manager,
        {userId: actor.auth?.user?.id, guestId: actor.auth?.guest?.id});
    requireCurrentProfileOwner(profile, actor);

    // Retain rename-before-default ordering and the existing false/omitted
    // default coercion, using one manager rather than nested transactions.
    if (name) await userService.updateProfileName(profile.id, name, manager);
    await userService.updateProfileDefault(profile.id, !!isDefault, manager);

    // Required Session presentation and response preparation consume this saved
    // row before their common commit. A later failure rolls all these writes back.
    return (await userService.getProfileById(profile.id, manager))!;
}

/** Issue exactly once after the owning transaction has rechecked the captured principal. */
export async function issueMigrationToken<Result>(actor: SessionLike,
    prepareResult: IdentityTokenPreparation<Result>): Promise<Result> {
    /** The same lock serializes token replacement with consumption and ownership changes. */
    async function issueLocked(manager: EntityManager, profile: Profile | null) {
        requireCurrentProfileOwner(profile, actor);
        const token = await userService.generateMigrationToken(profile.id, manager);
        return prepareResult({token});
    }
    return userService.withMigrationProfileTransaction(actor.profile!.id, issueLocked);
}

/** A capability must still be current and unexpired after waiting for the transfer lock. */
export function requireCurrentMigrationToken(profile: Profile | null, token: string): asserts profile is Profile {
    // Never substitute token identity normalization: these opaque capabilities are case sensitive.
    if (!profile || profile.migrationToken !== token || !profile.migrationTokenExpiration
        || profile.migrationTokenExpiration.getTime() <= Date.now()) {
        throw new ExpectedError('Invalid or mismatched token', 'error', 401, {}, {cause: 'TOKEN_INVALID'});
    }
}

/** Resolve the same capability for preview and transfer; consumption repeats this check after locking. */
export async function getProfileToMigrate(token: string): Promise<Profile> {
    const profile = await userService.verifyMigrationToken(token);
    requireCurrentMigrationToken(profile, token);
    return profile;
}

/** Preserve account/guest deletion confirmation before any destructive write. */
export function requireAccountDeletion(body: IdentityUsernameEvidence, session: SessionLike): void {
    const {username} = body;
    if (!username || (username !== session.auth?.guest?.username && username !== session.auth?.user?.username)) {
        throw new ValidationError('users/delete-account', 'Invalid account deletion verification', {username},
            {cause: 'ACCOUNT_DELETION_CONFIRMATION_INVALID'});
    }
    if (session.auth?.guest && session.auth.user) throw new ExpectedError('Ambiguous session. Log out and try again', 'error', 500);
    const account = session.auth?.user ?? session.auth?.guest;
    if (!account) throw new ExpectedError('Invalid session. Log out and try again', 'error', 500);
}

/** Prepare a removed account's existing notification without sending during a transaction. */
function deletionEmail(account: User | Guest): PreparedIdentityEmail[] {
    if (!account.email) return [];
    const name = resolveEmailRecipientName(account instanceof User ? account.name : undefined, account.username);
    return [prepareDeletionEmail({name, address: account.email}, account)];
}

/** Remove a redundant former owner through the caller's transfer transaction or
 * a separate account-cleanup transaction after deactivation. Deactivation keeps
 * its committed detach and later mail/session completion outside that cleanup. */
async function cleanupFormerOwner(owner: User | Guest | null | undefined, manager?: EntityManager): Promise<PreparedOwnerCleanup> {
    if (!owner) return {cleanup: 'none', emails: []};
    const formerOwner = owner;
    let emails: PreparedIdentityEmail[] = [];

    /** Decide redundancy and delete on one supplied connection, preserving each caller's mail boundary. */
    async function deleteRedundantOwner(operationManager?: EntityManager): Promise<boolean> {
        // A transfer already holds its owner fence. Standalone account cleanup
        // acquires the same fence before this fresh roster read below.
        if (formerOwner instanceof User && (await userService.getProfilesForUser(formerOwner.id, operationManager)).length !== 0) {
            return false;
        }
        // Only the original transfer caller prepares mail before deletion.
        // Supplying a cleanup manager must not change deactivation's later mail failure semantics.
        if (manager) emails = deletionEmail(formerOwner);
        if (formerOwner instanceof User) await userService.deleteUser(formerOwner.id, operationManager);
        else await userService.deleteGuest(formerOwner.id, operationManager);
        return true;
    }

    let deleted: boolean;
    if (!manager && formerOwner instanceof User) {
        const userId = formerOwner.id;
        /** Serialize only the cleanup decision with existing Profile foreign-key insertion locks. */
        async function cleanupLocked(operationManager: EntityManager): Promise<boolean> {
            // If creation committed first, the roster includes its new profile.
            // If cleanup wins, deletion prevents a later insert from reporting success.
            // Take this lock before the transaction's first ordinary read: default
            // repeatable-read must capture a creator that committed while the lock waited.
            // A missing account retains the existing idempotent deletion outcome.
            await userService.lockIdentityOwner({userId}, operationManager);
            return deleteRedundantOwner(operationManager);
        }
        deleted = await userService.withUserTransaction(cleanupLocked);
    } else {
        deleted = await deleteRedundantOwner(manager);
    }
    if (!deleted) return {cleanup: 'none', emails: []};

    // Deactivation still deletes before preparing/sending mail. A later delivery
    // failure cannot roll back its earlier detach or this completed cleanup.
    if (!manager && formerOwner.email) {
        await mailer.sendDeletionEmail({name: resolveEmailRecipientName(formerOwner instanceof User ? formerOwner.name : undefined, formerOwner.username),
            address: formerOwner.email}, formerOwner);
    }
    return {cleanup: formerOwner instanceof User ? 'account-deleted' : 'guest-deleted', emails};
}

// Only the exact shared-guard rejection before detach may remain a known denial.
// Weak membership retains neither a request nor a growing failed-operation log.
const deactivationOwnershipRejections = new WeakSet<ApiProblem>();

/** Recognize only this feature's pre-detach ownership rejection, never another
 * failure which happens to carry the same public API code after mutation. */
export function isDeactivationOwnershipRejection(error: unknown): boolean {
    return error instanceof ApiProblem && deactivationOwnershipRejections.has(error);
}

/** Detach the selected profile, preserving its domain rows and deactivation's existing partial failures. */
export async function deactivateProfile(body: IdentityNameEvidence, session: Request['session']): Promise<ProfileOwnerCleanup> {
    const {name} = body;
    if (!name || name !== session.profile?.name) {
        throw new ValidationError('users/profile/delete', 'Invalid profile deactivation verification', {name},
            {cause: 'PROFILE_DEACTIVATION_CONFIRMATION_INVALID'});
    }
    if (!session.profile) throw new ExpectedError('No active profile!', 'error', 401);

    /** Recheck captured ownership and detach under the same owner/Profile locks. */
    async function detachOwnedProfile(manager: EntityManager, profile: Profile | null) {
        // Tag only the synchronous business guard's own expected rejection.
        // SQL, transaction and later cleanup failures never acquire this identity.
        try {
            requireCurrentProfileOwner(profile, session);
        } catch (error) {
            if (error instanceof ApiProblem && error.code === 'SESSION_CONTEXT_CHANGED') {
                deactivationOwnershipRejections.add(error);
            }
            throw error;
        }
        return userService.removeProfileFromOwner(profile.id, manager);
    }
    const previousOwner = await userService.withMigrationProfileTransaction(session.profile.id, detachOwnedProfile,
        {userId: session.auth?.user?.id, guestId: session.auth?.guest?.id});

    // Only guard/detach share that commit. Existing cleanup/mail and the later
    // controller selection/local save retain their order and partial failures.
    return (await cleanupFormerOwner(previousOwner)).cleanup;
}

/** SMTP delivery cannot reject a committed transfer or deletion or cause an automatic replay. */
export async function deliverPreparedIdentityEmails(emails: PreparedIdentityEmail[]): Promise<boolean> {
    // All recipient/template/result work already completed. Each external delivery is independent.
    let delivered = true;
    for (const email of emails) {
        try {
            if (!await email.deliver()) delivered = false;
        } catch {
            delivered = false;
        }
    }
    return delivered;
}

/** Consume a current capability, clean up its former owner and prepare completion before one commit. */
export async function migrateProfile<Result>(userId: number, token: string,
    prepareResult: ProfileCleanupPreparation<Result>): Promise<Result> {
    const candidate = await getProfileToMigrate(token);

    /** The DBAL owns locks/transaction; this feature owns capability, cleanup and notification policy. */
    async function transferLocked(manager: EntityManager, profile: Profile | null) {
        requireCurrentMigrationToken(profile, token);
        const previousOwner = await userService.lockIdentityOwner(profile, manager);
        const recipient = await userService.getUserById(userId, manager);
        if (!recipient) throw new ApiProblem('AUTH_REQUIRED');

        // Prepare migration content from the locked source and current recipient,
        // then retain the established detach/assign/consume DBAL operation.
        const emails = previousOwner?.email ? [prepareMigrationEmail({
            name: resolveEmailRecipientName(previousOwner instanceof User ? previousOwner.name : undefined, previousOwner.username),
            address: previousOwner.email,
        }, profile, recipient)] : [];
        await userService.moveProfileToUserTx(profile.id, userId, manager);
        const cleanup = await cleanupFormerOwner(previousOwner, manager);
        emails.push(...cleanup.emails);
        const result = await prepareResult(cleanup.cleanup);
        return {result, emails};
    }

    const committed = await userService.withMigrationProfileTransaction(candidate.id, transferLocked, candidate, userId);
    await deliverPreparedIdentityEmails(committed.emails);
    return committed.result;
}

/** Delete the captured principal on the identity completion's existing
 * transaction; notification preparation precedes deletion and Session completion
 * stays with its owner, independently of a later external provider handoff. */
export async function prepareAccountDeletion(body: IdentityUsernameEvidence, session: Request['session'],
    manager: EntityManager): Promise<PreparedIdentityEmail[]> {
    // The caller supplies fresh locked Session evidence. Provider tokens neither
    // weaken deletion confirmation nor create a second persistence boundary.
    requireAccountDeletion(body, session);
    const owner = await userService.lockIdentityOwner({userId: session.auth?.user?.id, guestId: session.auth?.guest?.id}, manager);
    if (!owner) throw new ApiProblem('AUTH_REQUIRED');
    const emails = deletionEmail(owner);
    if (owner instanceof User) await userService.deleteUser(owner.id, manager);
    else await userService.deleteGuest(owner.id, manager);
    return emails;
}

/** Preserve provider username normalization, sequential suffix selection and final clock-based fallback. */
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

/** Resolve provider identity through its exact binding, operator-enabled email
 * linking, or the unchanged JIT provisioning path. The operator owns provider
 * email trust; this operation does not require an email_verified claim. */
export async function findOrCreateUserFromOidc(oidcIssuer: string, claims: OidcClaims): Promise<User> {
    const {sub, email, preferred_username, name} = claims;
    const {oidcLinkByEmail: linkByEmail, oidcAllowEmailRebinding: allowEmailRebinding} = settings.value;

    // An existing issuer/subject binding remains authoritative even if later
    // provider email/name claims change or both optional linking switches are off.
    let user = await userService.findOidcAccount(oidcIssuer, sub);
    if (user) return user;

    if (linkByEmail && email) {
        /** Decide against the fresh account row while DBAL retains its write fence. */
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

    /** Persist the original related records on the existing provisioning transaction. */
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

/** Retain the original duplicate-constraint email fallback on the provisioning transaction. */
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
