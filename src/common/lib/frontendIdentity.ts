import type {IdentityPageRequestMethod} from '../../types/IdentityPresentationTypes';
import type {
    FrontendIdentityPasswordCriteriaLengthBytes,
    IdentityProblemCode,
    FrontendIdentityOperation,
    IdentityLoginSettings
} from '../../types/IdentityPresentationTypes';
import type {MessageKey} from '../../types/LocalizationTypes';
import type {components} from '../../types/api/v1';
import {newPasswordPolicy} from '../generated/passwordPolicy';
import {utf8ByteLength} from './utf8';

/** Select the personal dashboard independently of the public landing route.
 * Navigation, identity fallbacks and confirmed removal delivery share this destination. */
export const frontendOverviewPath = '/users/dashboard';

/** Apply Dashboard's account-or-guest profile admission using the current
 * server-projected identity. This is presentation only: private Overview reads
 * retain their independent server authorization and never run for this redirect. */
export function frontendOverviewPageEntry(session: Pick<components['schemas']['SessionView'], 'kind' | 'activeProfile'>,
    returnTo?: unknown): components['schemas']['PageEntryOutcome'] {
    if (session.kind !== 'anonymous' && session.activeProfile) return {kind: 'render'};
    // Preserve the full bounded destination, including filters and deliberate
    // anchors, through the existing Login/notice delivery owners.
    return {kind: 'redirect', url: `/users/login?next=${encodeURIComponent(safeFrontendReturn(returnTo))}`,
        notice: {kind: 'info', messageKey: 'auth.loginRequired'}};
}

/** Evaluate the authored new-password limits without altering the exact entered secret. */
export function passwordCriteria(password: string): FrontendIdentityPasswordCriteriaLengthBytes {
    // String iteration counts Unicode code points; the same neutral UTF-8 byte
    // measurement is compiled into server/browser contract validators.
    return {length: Array.from(password).length >= newPasswordPolicy.minLength,
        bytes: utf8ByteLength(password) <= newPasswordPolicy.maxUtf8Bytes};
}

/** Shared registration/reset admission; existing-password login deliberately does not consume this rule. */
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

/** Select only a known operation/code pair. Browser consumers first validate the
 * Problem; controllers supply their own authored operation/cause. Safe future
 * problems retain the server's bounded detail instead of using this projection. */
export function frontendIdentityProblemKey(operation: FrontendIdentityOperation, code: IdentityProblemCode): MessageKey | undefined {
    if (code === 'LOCAL_LOGIN_DISABLED' && ['login', 'register', 'forgot', 'reset', 'activate'].includes(operation)) {
        return 'auth.localLoginDisabled';
    }
    return identityProblemKeys[operation]?.[code];
}

/**
 * Project the existing configuration journey independently of API problem statuses.
 * Login/Register GET always enters OIDC when local login is disabled, even if that provider
 * subsequently denies entry. Other disabled local page admissions finish on
 * Error 500; an explicit POST admission request has the same result. Documents and mounted navigation share these exact outcomes;
 * credential commands still enforce their own server setting and retain authored API 403.
 */
export function frontendIdentityPageEntry(operation: FrontendIdentityOperation, login: IdentityLoginSettings,
    next?: unknown, method: IdentityPageRequestMethod = 'GET'): components['schemas']['PageEntryOutcome'] {
    if (operation === 'oidc') {
        // Mounted navigation must enter the existing document handler. That handler
        // starts the provider directly; it never applies this application redirect again.
        return login.oidcEnabled ? {kind: 'redirect', url: oidcEntryUrl(next), notice: null}
            : {kind: 'denied', status: 500, messageKey: 'auth.oidcDisabled'};
    }
    if (login.localLoginEnabled || ['guest-login', 'recovery', 'error'].includes(operation)) return {kind: 'render'};
    if (method === 'GET' && (operation === 'login' || operation === 'register')) {
        return {kind: 'redirect', url: oidcEntryUrl(next), notice: null};
    }
    return {kind: 'denied', status: 500, messageKey: 'auth.localLoginDisabled'};
}

/** Keep the provider handoff and its bounded return serialization in one owner. */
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

/** A fragment selects content in the current document and is never sent to Express.
 * Admission, confirmed messages and transient flashes share this visit boundary;
 * a changed path/query is a new request, while anchor movement retains presentation. */
export function frontendDocumentUrl(url: string): string {
    return url.split('#', 1)[0];
}

/** Keep identity completion inside canonical application pages.
 * API, static assets and provider callbacks cannot become return targets. */
export function safeFrontendReturn(input: unknown): string {
    const fallback = frontendOverviewPath;
    if (typeof input !== 'string' || /[\\\u0000-\u001f\u007f]/u.test(input)) return fallback;
    try {
        const base = new URL('https://surveyor.invalid');
        const target = new URL(input, base);
        if (target.origin !== base.origin || !input.startsWith('/') || input.startsWith('//')) return fallback;
        // Allow only application route families, retaining bounded query values
        // and deliberate anchors for the admitted destination.
        if (!/^\/(?:$|message\/?$|(?:users|guest|packing|drivers|survey|activity|event|help)(?:\/|$))/iu.test(target.pathname)
            || /^\/users\/oidc\/callback(?:\/|$)/iu.test(target.pathname)) return fallback;
        return target.pathname + target.search + target.hash;
    } catch { return fallback; }
}
