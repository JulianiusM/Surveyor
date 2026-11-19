/**
 * Owns identity-page presentation decisions shared by document handlers and mounted browser navigation.
 * It selects dashboard admission, local-login versus OIDC entry, safe return destinations and
 * operation-specific feedback keys. Registration/reset password criteria consume the generated
 * policy without changing secrets. These projections do not authenticate credentials or authorize
 * private reads; the server feature operations retain those decisions.
 */

import type {PageEntryOutcomeContract, SessionViewContract} from '../../types/shared/ApiSchemas';
import type {IdentityPageRequestMethod, FrontendIdentityPasswordCriteriaLengthBytes, IdentityProblemCode, FrontendIdentityOperation, IdentityLoginSettings} from '../../types/shared/IdentityPresentationTypes';

import type {MessageKey} from '../../types/shared/LocalizationTypes';

import {newPasswordPolicy} from '../generated/passwordPolicy';
import {utf8ByteLength} from './utf8';

/** Select the personal dashboard independently of the public landing route.
 * Navigation, identity fallbacks and confirmed removal delivery share this destination. */
export const frontendOverviewPath = '/users/dashboard';

/**
 * Choose dashboard render/redirect presentation from the current projected session identity.
 * An account or guest needs an activeProfile to render. Otherwise return a login redirect carrying
 * the safe returnTo destination and an authored notice key. This decision performs no private
 * dashboard reads and cannot replace their independent server authorization.
 */
export function frontendOverviewPageEntry(session: Pick<SessionViewContract, 'kind' | 'activeProfile'>,
    returnTo?: unknown): PageEntryOutcomeContract {
    if (session.kind !== 'anonymous' && session.activeProfile) return {kind: 'render'};

    // Preserve the full admitted destination, including filters and deliberate
    // anchors, through the existing Login/notice delivery owners.
    return {kind: 'redirect', url: `/users/login?next=${encodeURIComponent(safeFrontendReturn(returnTo))}`,
        notice: {kind: 'info', messageKey: 'auth.loginRequired'}};
}

/**
 * Measure the exact supplied password against the generated new-password limits.
 * The result separates minimum Unicode code-point length from maximum UTF-8 byte length so forms
 * can explain each criterion. Nothing trims or normalizes the secret, and no existing-password
 * login rule is introduced by this registration/reset measurement.
 */
export function passwordCriteria(password: string): FrontendIdentityPasswordCriteriaLengthBytes {

    // String iteration counts Unicode code points; the same neutral UTF-8 byte
    // measurement is compiled into server/browser contract validators.
    return {length: Array.from(password).length >= newPasswordPolicy.minLength,
        bytes: utf8ByteLength(password) <= newPasswordPolicy.maxUtf8Bytes};
}

/**
 * Narrow an unknown registration/reset candidate to a string satisfying both generated criteria.
 * Nonstrings fail immediately; strings must meet the code-point minimum and UTF-8 byte maximum.
 * This shared predicate leaves the original value intact and is deliberately separate from
 * authentication of existing passwords.
 */
export function isNewPasswordValid(password: unknown): password is string {
    if (typeof password !== 'string') return false;
    const criteria = passwordCriteria(password);
    return criteria.length && criteria.bytes;
}

/** API problems describe transport outcomes, while forms retain operation-specific
 * presentation. This explicit mapping never parses controller prose or exposes submitted
 * credentials. Other problems keep their existing validated API presentation. */
const identityProblemKeys: Partial<Record<FrontendIdentityOperation, Partial<Record<IdentityProblemCode, MessageKey>>>> = {
    login: {
        INVALID_CREDENTIALS: 'auth.invalidCredentials',
        ACCOUNT_INACTIVE: 'auth.accountInactive',
        ACTIVATION_RESENT: 'auth.activationResent',
    },
    register: {
        PASSWORD_MISMATCH: 'auth.registrationPasswordMismatch',
        USERNAME_TAKEN: 'api:errors.USERNAME_TAKEN',
    },
    reset: {PASSWORD_MISMATCH: 'auth.passwordMismatch', TOKEN_INVALID: 'auth.invalidToken'},
    activate: {TOKEN_INVALID: 'auth.invalidToken'},
};

/**
 * Select a safe authored feedback key for an operation and validated identity problem code.
 * The disabled-local-login case applies only to its listed local operations; remaining mappings
 * are operation-specific. Undefined means no specialized key is supplied, allowing the caller's
 * validated problem presentation to remain in charge without parsing prose or retaining credentials.
 */
export function frontendIdentityProblemKey(operation: FrontendIdentityOperation, code: IdentityProblemCode): MessageKey | undefined {
    if (code === 'LOCAL_LOGIN_DISABLED' && ['login', 'register', 'forgot', 'reset', 'activate'].includes(operation)) {
        return 'auth.localLoginDisabled';
    }
    return identityProblemKeys[operation]?.[code];
}

/**
 * Project identity-page entry from the operation, login settings, return target and request method.
 * OIDC entry redirects only when enabled. Disabled local Login/Register GETs hand off to an
 * enabled provider or render a local configuration denial directly. Other disabled local entries
 * keep their existing outcomes, while guest/recovery/error pages render. Document and browser consumers
 * share this presentation; credential commands still enforce their own server configuration.
 */
export function frontendIdentityPageEntry(operation: FrontendIdentityOperation, login: IdentityLoginSettings,
    next?: unknown, method: IdentityPageRequestMethod = 'GET'): PageEntryOutcomeContract {

    // Explicit provider entry uses the document handler even during mounted navigation.
    if (operation === 'oidc') {

        // Mounted navigation must enter the existing document handler. That handler
        // starts the provider directly; it never applies this application redirect again.
        return login.oidcEnabled ? {kind: 'redirect', url: oidcEntryUrl(next), notice: null}
            : {kind: 'denied', status: 500, messageKey: 'auth.oidcDisabled'};
    }

    // These local-independent pages remain renderable before considering the configured handoff.
    if (login.localLoginEnabled || ['guest-login', 'recovery', 'error'].includes(operation)) return {kind: 'render'};

    // Login/Register GETs can enter an enabled provider; with both methods off the entry itself is unavailable.
    if (method === 'GET' && (operation === 'login' || operation === 'register')) {
        return login.oidcEnabled ? {kind: 'redirect', url: oidcEntryUrl(next), notice: null}
            : {kind: 'denied', status: 403, messageKey: 'auth.localLoginDisabled'};
    }
    return {kind: 'denied', status: 500, messageKey: 'auth.localLoginDisabled'};
}

/**
 * Build the canonical provider-entry URL with the supplied return target confined to application paths.
 * safeFrontendReturn selects an admitted application destination before percent serialization,
 * so GET handoff cannot choose an external host or provider callback as its completion target.
 */
function oidcEntryUrl(next: unknown): string {
    return `/users/oidc/login?next=${encodeURIComponent(safeFrontendReturn(next))}`;
}

/** These confirmed identity operations finish on a complete message instead of another form.
 * The view and document fallback must agree so no-JavaScript clients can read that outcome. */
export const frontendIdentityMessageFeedback: readonly MessageKey[] = [
    'auth.registered', 'auth.resetSent', 'auth.resetDone',
];

/** Post/redirect/get feedback contains catalog keys only, never HTML or submitted values. */
export const frontendIdentityFeedback: readonly MessageKey[] = [
    ...frontendIdentityMessageFeedback, 'auth.activated', 'auth.recoverySent', 'auth.logoutDone',
];

/**
 * Remove a fragment from the supplied URL when comparing document-visit identity.
 * Express never receives fragment state; retaining path and query lets admission and one-time
 * feedback distinguish requests while anchor movement stays within the current presentation.
 */
export function frontendDocumentUrl(url: string): string {
    return url.split('#', 1)[0];
}

/**
 * Confine an unknown completion target to the admitted application route families.
 * Reject nonstrings, controls/backslashes, foreign/protocol-relative URLs and provider callbacks,
 * falling back to the personal dashboard. Valid paths retain parsed query and fragment state.
 * URL parsing failures also fall back. This owner imposes no length limit; caller-owned transport
 * bounds remain separate, and route-family membership supplies navigation policy rather than read authority.
 */
export function safeFrontendReturn(input: unknown): string {

    // Reject textual ambiguity before URL parsing, then require an explicit same-origin path.
    const fallback = frontendOverviewPath;
    if (typeof input !== 'string' || /[\\\u0000-\u001f\u007f]/u.test(input)) return fallback;
    try {
        const base = new URL('https://surveyor.invalid');
        const target = new URL(input, base);
        if (target.origin !== base.origin || !input.startsWith('/') || input.startsWith('//')) return fallback;

        // Allow only application route families, retaining query values
        // and deliberate anchors for the admitted destination.
        if (!/^\/(?:$|message\/?$|(?:users|guest|packing|drivers|survey|activity|event|help)(?:\/|$))/iu.test(target.pathname)
            || /^\/users\/oidc\/callback(?:\/|$)/iu.test(target.pathname)) return fallback;
        return target.pathname + target.search + target.hash;
    } catch { return fallback; }
}
