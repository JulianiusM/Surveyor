/**
 * Private contracts for account/Guest credentials, Profile ownership transitions and shared identity admission.
 * Identity feature operations prepare scalar results and mail before their existing transaction commits; controllers
 * retain Session adoption and public response delivery. These types distinguish captured transport context, provider
 * evidence and temporary rate-limit reservations from current authenticated authority. Public completion and delivery
 * vocabulary is referenced from the shared API contract rather than defined again here.
 */

import type {EmailDeliveryContract, IdentityResultContract, ProfileWorkflowCompletionContract} from '../shared/ApiSchemas';
import type {ApiProblemCode} from '../shared/ApiTypes';
import type {OidcClaims, ProfileReferenceFact} from './UserTypes';
import type {ApiSessionAdmissionEvidence} from './ApiServerTypes';
import type {Profile} from '../../backend/modules/database/entities/user/Profile';
import type {Guest} from '../../backend/modules/database/entities/user/Guest';
import type {User} from '../../backend/modules/database/entities/user/User';
import type {TokenEndpointResponse} from 'openid-client';

import type {PreparedIdentityEmail} from './EmailTypes';
import type {Request, Response} from 'express';
import type {EntityManager} from 'typeorm';
import type {MemoryStore, RateLimitRequestHandler} from 'express-rate-limit';
import type {Settings} from './SettingsTypes';
import type {SessionLike} from './PermissionTypes';
import type {SessionData} from 'express-session';

/** Detached original-spelling server identity/generation scalars; comparison does not establish current control. */
export type FrontendSessionIdentityEvidence = SessionLike & Pick<Partial<SessionData>,
    'frontendContext' | 'frontendCsrfToken'>;

/** One newly issued opaque capability passed to the caller's result preparation before issuance commits. */

export type IdentityTokenRow = {
    token: string;
};

/** Untrusted username input inspected by Profile updates; its presence does not establish identity or validity. */
export type IdentityUsernameEvidence = {
    username?: unknown;
};

/** Untrusted display-name input retained separately from account username and ownership evidence. */
export type IdentityNameEvidence = {
    name?: unknown;
};

/** Render an issued activation token into the caller-owned link; the builder neither issues nor verifies the token. */
export type ActivationLinkBuilder = (token: string) => string;

/** Prepare the transfer-token response on the locked issuance transaction; rejection prevents that issuance from committing. */
export type IdentityTokenPreparation<Result> = (result: IdentityTokenRow) => Result | Promise<Result>;

/** Prepare transfer completion from the actual former-owner cleanup outcome before the common transaction commits. */
export type ProfileCleanupPreparation<Result> = (cleanup: ProfileOwnerCleanup) => Result | Promise<Result>;

/** Complete an admitted transfer after preparing the result inside the identity transaction. */
export type ProfileTransferExecution<Result> = (prepare: ProfileCleanupPreparation<Result>) => Promise<Result>;

/**
 * Inspect the actual current capability source and destination on the existing transfer transaction.
 * Identity keeps the prior owner and mail/cleanup inputs private from the permission review.
 */
export type CurrentProfileMigrationAction<Result> = (manager: EntityManager, profile: Profile,
    previousOwner: User | Guest | null, recipient: User) => Promise<Result>;

/**
 * Current source and proposed controller preserve a single Profile UUID. The independently controlled
 * receiver Profile remains separate and supplies the only retained-own basis usable before transfer.
 */
export interface ProfileMigrationReview {
    readonly profile: Readonly<Pick<Profile, 'id'>>;
    readonly current: ProfileReferenceFact;
    readonly proposed: ProfileReferenceFact;
    readonly admission: ApiSessionAdmissionEvidence;
    readonly viewer: {readonly accountKind: 'fullAccount'; readonly profileId: string};
}

/** Prepare or verify the same private review on the original, currently locked transfer transaction. */
export type ProfileMigrationReviewAction<Result> = (manager: EntityManager, review: ProfileMigrationReview) => Promise<Result>;

/** Present separately token-admitted identity details alongside the completed receiver-qualified review. */
export type ProfileTransferReviewPresentation<Report, Result> = (profile: Profile, previousOwner: User | Guest | null, report: Report) => Result;

/** Inspect the exact Profiles held by an identity operation before it detaches their controller. */
export type ProfileRemovalReviewAction<Result> = (manager: EntityManager, profiles: readonly ProfileReferenceFact[]) => Promise<Result>;

/** Continue on the exact current Profile after the identity owner rechecks its control. */
export type ControlledProfileAction<Result> = (manager: EntityManager, profile: Profile) => Promise<Result>;

/** Check a prepared deactivation with its captured stored Session before the existing detach. */
export interface ProfileDeactivationReview {
    readonly admission: ApiSessionAdmissionEvidence;
    readonly confirm: ProfileRemovalReviewAction<void>;
}

/** Invoke the admitted deactivation and its native former-owner cleanup. */
export type ProfileDeactivationExecution = () => Promise<ProfileOwnerCleanup>;

/** Complete a guarded held view after the identity owner has locked the Session. */
export type IdentityReviewFence = (manager: EntityManager) => Promise<void>;

/** Continue a reviewed transfer with the identity owner's actual locked source, recipient and cleanup inputs. */
export type ReviewedProfileMigrationAction<Result> = (manager: EntityManager, review: ProfileMigrationReview, profile: Profile,
    previousOwner: User | Guest | null, recipient: User) => Promise<Result>;

/** Existing shared rejection causes for a correct credential whose account still requires activation. */
export type InactiveAccountCause = Extract<ApiProblemCode, 'ACCOUNT_INACTIVE' | 'ACTIVATION_RESENT'>;

/** Existing document templates used to preserve submitted values when new-password validation rejects. */
export type NewPasswordTemplate = 'users/register' | 'users/reset-password';

/** Verified provider evidence; local account selection and session completion remain controller-owned. */
export interface OidcLoginEvidence {
    issuer: string;
    identityClaims: OidcClaims;
    tokens: TokenEndpointResponse;
}

/** Completed former-owner cleanup facts shared by transfer and deactivation.
 * Each operation retains its own approved transaction and completion boundary. */
export type ProfileOwnerCleanup = 'none' | 'account-deleted' | 'guest-deleted';

/** Opt-in semantic completion for the existing profile deactivation overload. */
export type ProfileDeactivationPresentation = 'facts';

/** Opt-in provider outcome preserves the ordinary logout string contract. */
export type ProviderLogoutPresentation = 'outcome';

/** Provider preparation follows confirmed local sign-out; absence preserves ordinary successful handoff. */
export interface ProviderLogoutOutcome {
    redirect: string;
    providerLogout?: IdentityResultContract['providerLogout'];
}

/** Private provider handoff evidence captured before committed local deletion.
 * It is never included in a public local-completion or diagnostic projection. */
export interface ProviderLogoutEvidence {
    readonly idTokenHint?: string;
}

/** Validate/serialize scalar completion without queries, writes or authority
 * changes. Business receipts are prepared before commit; a provider delivery
 * URL may be prepared afterward only with an already prepared local fallback. */
export type ProfileWorkflowPreparation<Result> = (completion: ProfileWorkflowCompletionContract) => Result | Promise<Result>;

/** Required former-owner persistence and notification preparation have completed on the supplied manager. */
export interface PreparedOwnerCleanup {
    cleanup: ProfileOwnerCleanup;
    emails: PreparedIdentityEmail[];
}

/** Select the application-owned email/link destination without accepting arbitrary route prefixes. */
export interface IdentityLinkOptions {
    frontend?: boolean;
    next?: string;
    credentialAdmission?: IdentityCredentialAdmission;

    /** Admit delivery pressure for the actual recipient before token replacement or mail preparation; rejection aborts that operation. */
    beforeIdentityMail?: IdentityMailRecipientAdmission;
}

/** Check one resolved or fallback recipient before preparing identity mail or replacing its token. */
export type IdentityMailRecipientAdmission = (recipient: string) => Promise<void>;

/** Optional transport admission check immediately before an asynchronous identity operation commits. */
export interface IdentityTransitionOptions extends IdentityLinkOptions {

    /** Recheck the captured transport generation before the transition commits, without selecting another actor. */
    beforeTransition?: () => Promise<void>;
}

/** Delivery belongs to the authored identity response; it never changes creation confirmation. */
export type RegistrationEmailDelivery = EmailDeliveryContract;

/** A controller receives the captured context, never a profile/context selected by posted fields. */
export interface IdentityTransactionOptions extends IdentityLinkOptions {
    context: string | null;
}

/** Prepare every possible delivery receipt while the guest/profile/session transaction can still roll back. */
export interface GuestRegistrationTransactionOptions<Result> extends IdentityTransactionOptions {

    /** Prepare every delivery variant from the staged Session and personal link while their common creation can still roll back. */
    prepareResult: (session: Request['session'], personalLink: string) => Record<RegistrationEmailDelivery, Result>
        | Promise<Record<RegistrationEmailDelivery, Result>>;
}

/** Prepare completion on isolated staging. Actor-preserving token/signup operations opt into
 * document feedback persistence; ordinary identity rotations always write their new authority. */
export interface IdentityCompletionOptions<Result> extends IdentityTransactionOptions {
    persistCompletion?: boolean;

    /** Prepare the caller's completion on the supplied transaction and isolated Session; rejection prevents commit. */
    prepareResult: (session: Request['session'], manager: EntityManager) => Result | Promise<Result>;
}

/** Signup prepares all delivery variants through the same captured completion owner. */
export type AccountRegistrationTransactionOptions<Result> = IdentityCompletionOptions<Record<RegistrationEmailDelivery, Result>>;

/** The locked operation and any required document completion have already committed together. */
export interface IdentityCompletionReceipt<Result> {
    readonly session: Request['session'];
    readonly result: Result;
}

/** The transaction has committed; session adoption and mail delivery cannot reopen creation admission. */
export interface RegistrationReceipt<Result> {
    readonly session: Request['session'];
    readonly result: Result;
    readonly emailDelivery: RegistrationEmailDelivery;
}

/** One process-owned installed limiter, its expiring counter store and transient request-to-key bindings. */

export type AdmissionRule = {
    store: MemoryStore;
    handler: RateLimitRequestHandler;
    keys: WeakMap<Request, string>;
};

/** A single tentative failed-credential increment; only its original counter window may be released. */
export type FailureReservation = {

    /** Release this lease at most once, without decrementing attempts in a successor window. */
    release(): Promise<void>;
};

/** Preserve Express Session save completion, forwarding its optional persistence error without a second response owner. */
export type IdentitySessionSaveCallback = (error?: unknown) => void;

/** Separate HMAC derivation purposes so the public context value cannot be reused as the CSRF token. */
export type FrontendSessionDerivationLabel = 'context' | 'csrf';

/** A single credential check owns tentative failure reservations until verification. */
export interface IdentityCredentialAdmission {

    /** Reserve account-level failure pressure after resolution; null uses the submitted unknown-identifier bucket. */
    account(accountId: number | null): Promise<void>;

    /** Mark valid credentials and release their tentative failure reservations even if later activation rejects. */
    verified(): Promise<void>;
}

/** Only confirmed login clears the account budget; client failures survive it. */
export interface IdentityLoginAdmission extends IdentityCredentialAdmission {

    /** After confirmed login, reset the admitted account's failure budget while retaining client history. */
    succeeded(): Promise<void>;

    /** Settle this check once; preserve actual invalid-credential failures and release operational/admission failures. */
    finish(error?: unknown): Promise<void>;
}

/** Immutable-input vocabulary selected from the existing settings owner for the process's identity limiters. */
export type IdentityAdmissionLimits = Pick<Settings,
    'authLoginClientLimit' | 'authLoginFailureClientLimit' | 'authLoginAccountLimit' | 'authLoginWindowMinutes'
    | 'authSignupClientLimit' | 'authSignupWindowMinutes' | 'authGuestCreationClientLimit' | 'authGuestCreationWindowMinutes'
    | 'authMailClientLimit' | 'authMailClientWindowMinutes' | 'authMailRecipientLimit' | 'authMailRecipientWindowMinutes'
    | 'authGuestLookupClientLimit' | 'authGuestLookupWindowMinutes'
    | 'authCapabilityClientLimit' | 'authCapabilityWindowMinutes' | 'authOidcClientLimit' | 'authOidcWindowMinutes'>;

/** Shared HTTP budgets do not own credentials, identity writes or session state. */
export interface IdentityAdmission {

    /** Admit client login work and return one credential-check reservation owner; the submitted identifier establishes no account existence or ownership. */
    login(request: Request, response: Response, submittedIdentifier: string): Promise<IdentityLoginAdmission>;

    /** Apply the configured account-signup client budget before creation work; no account is created here. */
    signup(request: Request, response: Response): Promise<void>;

    /** Apply the separate Guest-creation client budget before the existing Guest workflow runs. */
    guestCreation(request: Request, response: Response): Promise<void>;

    /** Admit the mail client before lookup and return the recipient check for the same request. */
    admitMailClient(request: Request, response: Response): Promise<IdentityMailRecipientAdmission>;

    /** Apply client and opaque normalized-recipient delivery budgets before identity mail/token replacement. */
    mail(request: Request, response: Response, recipient: string): Promise<void>;

    /** Apply the client Guest-lookup budget without resolving or disclosing any Guest identity. */
    guestLookup(request: Request, response: Response): Promise<void>;

    /** Admit password reset, activation or guest-login capability work without inspecting a token or changing identity. */
    capability(request: Request, response: Response): Promise<void>;

    /** Admit OIDC initiation or callback work before provider or Session changes using its separate client budget. */
    oidc(request: Request, response: Response): Promise<void>;

    /** Shut down this owner's installed expiry timers; no alternate counter or cleanup job is created. */
    dispose(): void;
}
