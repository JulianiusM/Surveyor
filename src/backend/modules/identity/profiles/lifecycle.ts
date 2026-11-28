/**
 * Owns current Profile edits, transfer capabilities, deactivation and composed account/Guest cleanup policy.
 * Controllers supply admitted actors and completion callbacks; UserService supplies owner/Profile locks,
 * queries and transactions. Transfer and account deletion prepare notifications before commit and deliver
 * afterward, while deactivation deliberately preserves its detach-then-cleanup/mail partial failures.
 * Prepared transfer compares current consequences under its existing identity locks before moving the Profile.
 * The private weak set distinguishes only this feature's exact pre-detach ownership rejection. Session
 * staging, save/adoption and response completion remain with their existing controller/DBAL owners.
 */

import type {
    ControlledProfileAction, CurrentProfileMigrationAction, IdentityNameEvidence, IdentityTokenPreparation, IdentityUsernameEvidence, PreparedOwnerCleanup,
    ProfileCleanupPreparation, ProfileDeactivationReview, ProfileMigrationReview, ProfileMigrationReviewAction, ProfileOwnerCleanup, ProfileRemovalReviewAction,
    ReviewedProfileMigrationAction,
} from '../../../../types/server/IdentityTypes';
import type {Request} from 'express';
import type {EntityManager} from 'typeorm';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {IdentitySessionTransactionEntry} from '../../../../types/server/UserTypes';
import type {SessionLike} from '../../../../types/server/PermissionTypes';
import type {PreparedIdentityEmail} from '../../../../types/server/EmailTypes';
import {User} from '../../database/entities/user/User';
import {Guest} from '../../database/entities/user/Guest';
import {Profile} from '../../database/entities/user/Profile';
import * as userService from '../../database/services/UserService';
import mailer, {prepareDeletionEmail, prepareMigrationEmail, resolveEmailRecipientName} from '../../email';
import {APIError, ExpectedError, ValidationError} from '../../lib/errors';
import {ApiProblem} from '../../api/errors';
import {requireLockedApiSessionGeneration} from '../../api/session';
import {captureFrontendSessionIdentity} from '../../lib/identity/frontendSession';
import {isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {requireIdentityName} from '../validation';

/**
 * Require the actual locked Profile to remain controlled by the captured actor's User or Guest branch.
 * Compare User numeric identity or Guest UUID value identity, rejecting absent/transferred/detached
 * control with SESSION_CONTEXT_CHANGED. This guard assumes the caller's admitted actor and held source
 * row; stale Session Profile presentation, creator metadata or submitted IDs cannot authorize the mutation.
 */
export function requireCurrentProfileOwner(profile: Profile | null, actor: SessionLike): asserts profile is Profile {

    // A stale admitted profile does not authorize issuance after transfer or detachment.
    const account = actor.auth?.user;
    const guest = actor.auth?.guest;
    if (!profile || (account ? profile.userId !== account.id : !guest || !profile.guestId
        || uuidKey(profile.guestId) !== uuidKey(guest.id))) throw new ApiProblem('SESSION_CONTEXT_CHANGED');
}

/**
 * Edit the captured active Profile on the existing identity-completion manager after fresh ownership admission.
 * Preserve blank-name errors, exact optional name spelling and the existing default coercion. Acquire
 * owner/Profile locks through UserService, recheck control, rename before updating default, and reload
 * the saved row for Session/response preparation. The caller's common transaction owns commit/adoption,
 * so later preparation failure rolls these writes back instead of exposing a partial identity change.
 */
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

/**
 * Issue a replacement Profile-transfer capability after current captured ownership is rechecked under lock.
 * Use the shared migration/Profile transaction and call prepareResult with the generated token before
 * commit. A preparation/transaction failure rejects issuance; successful completion returns its prepared
 * result. This operation does not move the Profile or infer ownership from a submitted token/target.
 */
export async function issueMigrationToken<Result>(actor: SessionLike,
    prepareResult: IdentityTokenPreparation<Result>): Promise<Result> {

    /**
     * Generate one transfer token for the actual locked Profile after the shared current-owner guard.
     * Use the supplied manager so replacement serializes with consumption and ownership changes, then
     * prepare the caller's result inside that same transaction. No token is independently committed or
     * delivered by this callback; its enclosing owner decides successful completion.
     */
    async function issueLocked(manager: EntityManager, profile: Profile | null) {
        requireCurrentProfileOwner(profile, actor);
        const token = await userService.generateMigrationToken(profile.id, manager);
        return prepareResult({token});
    }
    return userService.withMigrationProfileTransaction(actor.profile!.id, issueLocked);
}

/**
 * Require token to remain the exact current unexpired capability on the supplied source Profile.
 * Reject absent Profile/token expiration, case-sensitive token mismatch or expiry at/before current time
 * using the established 401 diagnostic. UUID normalization never applies to this opaque secret, and
 * this pure guard neither consumes it nor proves a destination account or lock has been admitted.
 */
export function requireCurrentMigrationToken(profile: Profile | null, token: string): asserts profile is Profile {

    // Never substitute token identity normalization: these opaque capabilities are case sensitive.
    if (!profile || profile.migrationToken !== token || !profile.migrationTokenExpiration
        || profile.migrationTokenExpiration.getTime() <= Date.now()) {
        throw new ExpectedError('Invalid or mismatched token', 'error', 401, {}, {cause: 'TOKEN_INVALID'});
    }
}

/**
 * Resolve a saved transfer capability for preview or initial transfer discovery, then recheck current expiry.
 * Return the actual Profile only after the common exact-token guard succeeds. This ordinary lookup is
 * not consumption admission: transfer must repeat the check on its locked source after waiting, so a
 * preview or previously captured row cannot authorize reuse of a consumed/replaced token.
 */
export async function getProfileToMigrate(token: string): Promise<Profile> {
    const profile = await userService.verifyMigrationToken(token);
    requireCurrentMigrationToken(profile, token);
    return profile;
}

/**
 * Validate the submitted username confirmation against the existing account/Guest Session branch.
 * Preserve its form recovery/cause, reject ambiguous dual-branch sessions and require an actual principal.
 * This is a business confirmation guard before destructive work, not a database-control check or deletion;
 * the completion owner still supplies fresh locked Session and current identity-owner evidence.
 */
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

/**
 * Prepare the existing deletion notification for the supplied removed User/Guest without sending it.
 * Return no delivery when email is absent; otherwise resolve the established recipient label and prepare
 * its content before transaction completion. Preparation can fail and reject its caller; external SMTP
 * delivery is separately sequenced according to the transfer/deletion versus deactivation workflow.
 */
function deletionEmail(account: User | Guest): PreparedIdentityEmail[] {
    if (!account.email) return [];
    const name = resolveEmailRecipientName(account instanceof User ? account.name : undefined, account.username);
    return [prepareDeletionEmail({name, address: account.email}, account)];
}

/**
 * Remove a redundant former User/Guest while preserving the caller's established cleanup/mail boundary.
 * An absent owner or User retaining Profiles needs no cleanup. Transfers reuse their supplied transaction
 * and prepare mail before deletion; standalone User cleanup fences the current roster in its own transaction,
 * while standalone deactivation retains deletion-before-mail behavior. Return the cleanup classification
 * and prepared deliveries without treating a later mail error as rollback of an already committed detach.
 */
async function cleanupFormerOwner(owner: User | Guest | null | undefined, manager?: EntityManager): Promise<PreparedOwnerCleanup> {
    if (!owner) return {cleanup: 'none', emails: []};
    const formerOwner = owner;
    let emails: PreparedIdentityEmail[] = [];

    /**
     * Recheck the former owner's redundancy on the selected manager and delete only when policy permits.
     * A User with remaining Profiles is retained; a redundant User or former Guest is removed through its
     * DBAL. Only a caller-supplied transfer transaction prepares mail before deletion here, preserving
     * deactivation's later notification failure semantics. The surrounding owner supplies the identity fence.
     */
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

        /**
         * Fence standalone User cleanup before the transaction's first ordinary roster read.
         * Use the supplied manager to lock the captured owner, then let the shared redundancy operation decide
         * from fresh roster evidence. A creator that committed while this lock waited must remain visible;
         * missing accounts keep the existing idempotent deletion outcome rather than inventing new Profiles.
         */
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

/**
 * Recognize only the exact pre-detach admission rejection tagged by this feature's guard boundary.
 * Require the actual ApiProblem object to belong to the weak set; another error with the same public
 * code after mutation does not qualify. This permits the controller's known-denial classification
 * without retaining requests or mislabeling later SQL, cleanup, mail or ambiguous completion failures.
 */
export function isDeactivationOwnershipRejection(error: unknown): boolean {
    return error instanceof ApiProblem && deactivationOwnershipRejections.has(error);
}

/**
 * Validate the same deactivation input and owner before either reviewing consequences or detaching.
 * Only the prepared path adds its admitted stored Session and held view through the existing identity entry.
 */
function withProfileDeactivation<Result>(body: IdentityNameEvidence, session: SessionLike,
    operation: ControlledProfileAction<Result>, admission?: ApiSessionAdmissionEvidence): Promise<Result> {
    const {name} = body;

    /** Keep original form recovery for both stored-Session and held-Profile name checks. */
    function requireName(currentName: string | undefined): void {
        if (!name || name !== currentName) {
            throw new ValidationError('users/profile/delete', 'Invalid profile deactivation verification', {name},
                {cause: 'PROFILE_DEACTIVATION_CONFIRMATION_INVALID'});
        }
    }
    if (!admission) requireName(session.profile?.name);
    if (!session.profile) throw new ExpectedError('No active profile!', 'error', 401);

    /**
     * Recheck the captured owner and detach this actual Profile under shared owner/Profile locks.
     * Tag only the exact synchronous SESSION_CONTEXT_CHANGED guard rejection in the weak set, then rethrow.
     * SQL/transaction/later failures receive no such tag. Delegate the admitted detach to UserService on
     * this manager; the enclosing transaction still owns commit and subsequent cleanup is deliberately separate.
     */
    async function withOwnedProfile(manager: EntityManager, profile: Profile | null): Promise<Result> {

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

        // Prepared Session evidence carries only identities. Confirm the actual held name.
        if (admission) requireName(profile.name);
        return operation(manager, profile);
    }

    /** Recognize only native stored-generation denials as definite rejections before detach. */
    async function validateStoredIdentity(manager: EntityManager): Promise<void> {
        try { await requireLockedApiSessionGeneration(manager, admission!); }
        catch (error) {
            if (error instanceof ApiProblem && (error.code === 'SESSION_CONTEXT_CHANGED' || error.code === 'AUTH_REQUIRED')) {
                deactivationOwnershipRejections.add(error);
            }
            throw error;
        }
    }
    return userService.withMigrationProfileTransaction(session.profile.id, withOwnedProfile,
        {userId: session.auth?.user?.id, guestId: session.auth?.guest?.id}, undefined, admission && {
            id: admission.sessionId, validate: validateStoredIdentity,
        });
}

/** Prepare the held stored identity that both preview and deliberate confirmation must use. */
function captureRemovalAdmission(input: ApiSessionAdmissionEvidence): ApiSessionAdmissionEvidence {
    if (!input.recognized) throw new ApiProblem('AUTH_REQUIRED');
    return Object.freeze({...input, identity: captureFrontendSessionIdentity(input.identity)});
}

/** Project the exact Profile about to be detached without exposing full identity or credential rows. */
function removalProfile(profile: Profile) {
    return {id: profile.id, userId: profile.userId ?? null, guestId: profile.guestId ?? null};
}

/** Review the exact deactivation on its existing identity transaction without mutating control. */
export function reviewProfileDeactivation<Result>(body: IdentityNameEvidence, input: ApiSessionAdmissionEvidence,
    review: ProfileRemovalReviewAction<Result>): Promise<Result> {
    const admission = captureRemovalAdmission(input);
    return withProfileDeactivation(body, admission.identity,
        (manager, profile) => review(manager, [removalProfile(profile)]), admission);
}

/**
 * Compare prepared consequences before the existing detach on the held manager. Legacy callers keep
 * their original entry. After detach, cleanup, mail and controller Session reselection remain separate.
 */
export async function deactivateProfile(body: IdentityNameEvidence, session: Request['session'],
    review?: ProfileDeactivationReview): Promise<ProfileOwnerCleanup> {
    const admission = review && captureRemovalAdmission(review.admission);

    /** Use the exact Profile already checked for deactivation. Confirmation does not own the writer. */
    async function detach(manager: EntityManager, profile: Profile) {
        if (review) {

            // Only errors from the guarded confirmation are known to precede the detach.
            try { await review.confirm(manager, [removalProfile(profile)]); }
            catch (error) {
                if (error instanceof ApiProblem) deactivationOwnershipRejections.add(error);
                throw error;
            }
        }
        return userService.removeProfileFromOwner(profile.id, manager);
    }
    const previousOwner = await withProfileDeactivation(body, admission?.identity ?? session, detach, admission);

    // Only guard/detach share that commit. Existing cleanup/mail and the later
    // controller selection/local save retain their order and partial failures.
    return (await cleanupFormerOwner(previousOwner)).cleanup;
}

/**
 * Attempt every already prepared external identity delivery without rejecting a committed transfer/deletion.
 * Await each independent delivery, record false returns or thrown failures, and continue with the rest.
 * Return overall delivery success without replaying business writes, preparing content again or turning
 * post-commit SMTP failure into a claim that the identity transaction did not happen.
 */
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

/**
 * Discover the token's actual Profile and revalidate it on the original migration transaction.
 * A reviewed transfer must still have the discovered owner scope before taking any further owner lock.
 */
async function withCurrentProfileMigration<Result>(userId: number, token: string,
    operation: CurrentProfileMigrationAction<Result>, session?: IdentitySessionTransactionEntry): Promise<Result> {
    const candidate = await getProfileToMigrate(token);

    /** Interpret the held source and destination before a review or the existing business writer. */
    async function transferLocked(manager: EntityManager, profile: Profile | null): Promise<Result> {
        requireCurrentMigrationToken(profile, token);

        // The prepared entry may have waited for the Session or a former owner.
        // Refuse ownership outside the prelocked scope even if a valid token survived deactivation.
        if (session && ((candidate.userId ?? null) !== (profile.userId ?? null)
            || (candidate.guestId ?? null) !== (profile.guestId ?? null) && !sameUuid(candidate.guestId, profile.guestId))) {
            throw new ApiProblem('PRECONDITION_FAILED');
        }
        if (session && profile.userId != null && profile.guestId != null) {
            throw new APIError('Transfer Profile control unavailable', {}, 503);
        }
        const previousOwner = await userService.lockIdentityOwner(profile, manager);
        if (session && !previousOwner && (profile.userId != null || profile.guestId != null)) {
            throw new APIError('Transfer Profile control unavailable', {}, 503);
        }
        const recipient = await userService.getUserById(userId, manager);
        if (!recipient) throw new ApiProblem('AUTH_REQUIRED');
        return operation(manager, profile, previousOwner, recipient);
    }

    return userService.withMigrationProfileTransaction(candidate.id, transferLocked, candidate, userId, session);
}

/**
 * Admit the exact receiving Session and actual source before preview or confirmation. The store read
 * after the identity locks fixes the committed view used by either callback. The receiving actor's
 * currently selected Profile stays separate from the proposed controller of the transferred Profile.
 */
function withReviewedProfileMigration<Result>(token: string, input: ApiSessionAdmissionEvidence,
    operation: ReviewedProfileMigrationAction<Result>): Promise<Result> {
    const admission = Object.freeze({...input, identity: captureFrontendSessionIdentity(input.identity)});
    const account = admission.identity.auth?.user;
    const viewerId = admission.identity.profile?.id;
    if (admission.identity.auth?.guest) throw new ApiProblem(account ? 'AUTH_REQUIRED' : 'FORBIDDEN');
    if (!admission.recognized || !account || !isUuidIdentity(viewerId)) throw new ApiProblem('AUTH_REQUIRED');

    return withCurrentProfileMigration(account.id, token, async function reviewLocked(manager, profile, previousOwner, recipient) {

        // Session spelling remains exact in admission. Permission review uses the
        // persisted Profile UUID and its current, independently confirmed controller.
        const [viewer] = await userService.getProfileReferences(manager, [viewerId]);
        if (!viewer || viewer.userId !== recipient.id || viewer.guestId !== null) {
            throw new ApiProblem('SESSION_CONTEXT_CHANGED');
        }
        const facts: ProfileMigrationReview = Object.freeze({
            profile: Object.freeze({id: profile.id}),
            current: Object.freeze({id: profile.id, userId: profile.userId ?? null, guestId: profile.guestId ?? null}),
            proposed: Object.freeze({id: profile.id, userId: recipient.id, guestId: null}),
            admission,
            viewer: Object.freeze({accountKind: 'fullAccount' as const, profileId: viewer.id}),
        });

        return operation(manager, facts, profile, previousOwner, recipient);
    }, {id: admission.sessionId, validate: manager => requireLockedApiSessionGeneration(manager, admission)});
}

/**
 * Review the actual capability and receiver on one held snapshot without consuming the token.
 * A source read can outlive the capability while the row is held, so recheck expiry before returning.
 */
export function reviewProfileMigration<Result>(token: string, admission: ApiSessionAdmissionEvidence,
    review: ReviewedProfileMigrationAction<Result>): Promise<Result> {
    return withReviewedProfileMigration(token, admission, async function prepareReview(manager, facts, profile, previousOwner, recipient) {
        const result = await review(manager, facts, profile, previousOwner, recipient);
        requireCurrentMigrationToken(profile, token);
        return result;
    });
}

/** Move the admitted Profile to its destination using the existing identity workflow. */
export function migrateProfile<Result>(userId: number, token: string,
    prepareResult: ProfileCleanupPreparation<Result>): Promise<Result>;

/** Move the same Profile only after the prepared review matches the final held snapshot. */
export function migrateProfile<Result>(admission: ApiSessionAdmissionEvidence, token: string,
    prepareResult: ProfileCleanupPreparation<Result>, confirm: ProfileMigrationReviewAction<void>): Promise<Result>;

/**
 * Move the Profile and consume its capability on the original identity transaction. Prepared confirmation
 * uses one fresh view as the cutoff for consequence changes and rechecks expiry immediately before moving.
 * Both callers prepare completion before commit and attempt the existing identity deliveries after commit.
 */
export async function migrateProfile<Result>(receiver: number | ApiSessionAdmissionEvidence, token: string,
    prepareResult: ProfileCleanupPreparation<Result>, confirm?: ProfileMigrationReviewAction<void>): Promise<Result> {

    /**
     * Prepare and execute the transfer using this actual locked Profile and transaction manager.
     * Use the admitted capability, held former owner and receiving User to prepare notification content
     * before moving, then reuse composed owner cleanup and caller result preparation. Return result
     * plus deliveries to the outer commit owner; no external mail is sent while rollback remains possible.
     */
    async function transferLocked(manager: EntityManager, profile: Profile, previousOwner: User | Guest | null, recipient: User) {

        // Prepare migration content from the locked source and current recipient,
        // then retain the established detach/assign/consume DBAL operation.
        const emails = previousOwner?.email ? [prepareMigrationEmail({
            name: resolveEmailRecipientName(previousOwner instanceof User ? previousOwner.name : undefined, previousOwner.username),
            address: previousOwner.email,
        }, profile, recipient)] : [];
        await userService.moveProfileToUserTx(profile.id, recipient.id, manager);
        const cleanup = await cleanupFormerOwner(previousOwner, manager);
        emails.push(...cleanup.emails);
        const result = await prepareResult(cleanup.cleanup);
        return {result, emails};
    }

    /** Compare the admitted review on the cutoff view, then invoke the same writer before releasing the identity rows. */
    async function confirmOnSnapshot(manager: EntityManager, facts: ProfileMigrationReview, profile: Profile,
        previousOwner: User | Guest | null, recipient: User) {
        if (!confirm) throw new TypeError('Prepared Profile transfer requires a consequence check');
        await confirm(manager, facts);

        // Expiry can change while the assessment runs even though the capability row stays locked.
        requireCurrentMigrationToken(profile, token);
        return transferLocked(manager, profile, previousOwner, recipient);
    }

    // Legacy callers retain their original entry. The held stored-Session view belongs to prepared review and confirmation.
    const committed = typeof receiver === 'number'
        ? await withCurrentProfileMigration(receiver, token, transferLocked)
        : await withReviewedProfileMigration(token, receiver, confirmOnSnapshot);
    await deliverPreparedIdentityEmails(committed.emails);
    return committed.result;
}

/**
 * Delete the captured principal on the caller's existing identity-completion transaction.
 * Require exact username confirmation against fresh staged Session evidence, lock/resolve its actual
 * owner, prepare notification content, then delete User or Guest through that manager. Return prepared
 * deliveries for after commit; Session completion and any later provider handoff remain with the controller.
 */
export async function prepareAccountDeletion(body: IdentityUsernameEvidence, session: Request['session'],
    manager: EntityManager, confirm?: ProfileRemovalReviewAction<void>): Promise<PreparedIdentityEmail[]> {

    // The caller supplies fresh locked Session evidence. Provider tokens neither
    // weaken deletion confirmation nor create a second persistence boundary.
    requireAccountDeletion(body, session);
    const owner = await userService.lockIdentityOwner({userId: session.auth?.user?.id, guestId: session.auth?.guest?.id}, manager);
    if (!owner) throw new ApiProblem('AUTH_REQUIRED');
    if (confirm) {
        requireAccountDeletion(body, {auth: owner instanceof User ? {user: owner} : {guest: owner}});
        const references = await userService.readOwnedProfileReferences(manager, ownerReference(owner));
        await confirm(manager, references);
    }
    const emails = deletionEmail(owner);
    if (owner instanceof User) await userService.deleteUser(owner.id, manager);
    else await userService.deleteGuest(owner.id, manager);
    return emails;
}

/** Convert a held owner to the existing minimal Profile roster query's input. */
function ownerReference(owner: User | Guest): Pick<Profile, 'userId' | 'guestId'> {
    return owner instanceof User ? {userId: owner.id} : {guestId: owner.id};
}

/** Review the original deletion intent on a held view without removing the principal or saving a Session. */
export function reviewAccountDeletion<Result>(body: IdentityUsernameEvidence, input: ApiSessionAdmissionEvidence,
    review: ProfileRemovalReviewAction<Result>): Promise<Result> {
    const admission = captureRemovalAdmission(input);
    const session = admission.identity;
    if (session.auth?.user && session.auth.guest) throw new ApiProblem('AUTH_REQUIRED');

    /** Acquire the existing owner fence before the first consistent read. */
    async function reviewLocked(manager: EntityManager) {
        const owner = await userService.lockIdentityOwner({userId: session.auth?.user?.id, guestId: session.auth?.guest?.id}, manager);
        if (!owner) throw new ApiProblem('AUTH_REQUIRED');
        await requireLockedApiSessionGeneration(manager, admission);
        requireAccountDeletion(body, {auth: owner instanceof User ? {user: owner} : {guest: owner}});
        return review(manager, await userService.readOwnedProfileReferences(manager, ownerReference(owner)));
    }
    return userService.withIdentitySessionTransaction(admission.sessionId, reviewLocked, true);
}
