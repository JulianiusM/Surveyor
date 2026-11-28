/**
 * Builds identity-mail links for the account and Guest flows that have already prepared a token.
 * The caller selects the route and delivery mode. Frontend continuations use the shared bounded
 * return checker, while the legacy Guest recovery form retains its configured URL resolution.
 * These operations produce presentation text and perform no identity or Session writes.
 */

import type {IdentityLinkOptions} from '../../../../types/server/IdentityTypes';
import {safeFrontendReturn} from '../../../../common/lib/frontendIdentity';
import settings from '../../settings';

/**
 * Build identity-mail destinations for the shared registration/recovery operations.
 * Frontend callers opt into their bounded return destination and encoded query value;
 * direct callers retain their established route and literal next spelling.
 */
export function identityLink(path: string, options?: IdentityLinkOptions): string {
    let next: string | undefined;

    // Browser return paths use the same bounded validation as page entry.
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
 * Build the Guest login route for a stored id and token, independently encoding both segments.
 * Callers choose their existing URL and continuation handling. This function neither validates
 * the token nor opens the link.
 */
export function guestLoginPath(guestId: string, token: string): string {
    return `/guest/${encodeURIComponent(guestId)}/login/${encodeURIComponent(token)}`;
}

/**
 * Build the existing absolute Guest recovery URL with no return destination. Use URL's relative
 * resolution against the configured root, keeping any base path and each encoded segment.
 * Guest recovery owns lookup, admission and mail delivery.
 */
export function buildGuestLink(guestId: string, token: string): string {
    const path = guestLoginPath(String(guestId), String(token)).slice(1);
    const root = settings.value.rootUrl;
    const base = root.endsWith('/') ? root : root + '/';

    return new URL(path, base).toString();
}
