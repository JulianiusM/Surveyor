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
 * Supplies small shared server text, token, collection and selected-row projection utilities.
 * Controllers and feature operations reuse HTML escaping, narrow email-text cleanup, actor labels,
 * legacy input/serialization handling and supplied Event/list aggregates. These helpers preserve their
 * explicit coercion/fallback contracts without loading source state or proving authority. UUID identity,
 * calendar arithmetic, maintenance jobs, invoice costs and resource cards have separate adopted owners.
 */

import {listCapacityState} from '../../../common/lib/listCapacity';
import type {IgnoredOperation} from '../../../types/server/UtilTypes';
import type {ListCounterItem, ListCounterAssignee} from '../../../types/shared/UtilityTypes';
import {Request} from 'express';
import crypto from 'node:crypto';
import settings from '../settings';
import type {EventRegistration} from '../database/entities/event/EventRegistration';
import type {ParticipantRow} from '../../../types/server/EventTypes';
import {uuidKey} from '../../../common/lib/uuid';

/**
 * Project already loaded Event registrations into the shared business participant-row contract.
 * Preserve input order and registration/Profile identity while selecting the existing Profile/account/
 * Guest name and contact fallbacks. Trim only selected names, retain date values and nullable dietary
 * absence, and perform no query or disclosure check; callers must admit the loaded relationships first.
 */
export function projectEventParticipants(rows: readonly EventRegistration[]): ParticipantRow[] {

    // Names prefer the profile's explicit name; only names are trimmed. Contact
    // and dietary absence retain their existing marker/null representation.
    return rows.map((r): ParticipantRow => ({
        id: r.id,
        profileId: r.profile.id ?? null,
        name: r.profile.name?.trim() || r.profile.user?.name?.trim() || r.profile.user?.username || r.profile.guest?.username || '—',
        email: r.profile.user?.email || r.profile.guest?.email || '—',
        arrivalDate: r.arrivalDate,
        departureDate: r.departureDate,
        dietaryChoices: r.dietaryChoices ?? null,
    }));
}

const HTML_ENTITIES: Record<string, string> = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};

/**
 * Encode the supplied plain string's five HTML-sensitive characters for text and quoted attributes.
 * Use the fixed shared entity map and return a new string without touching other characters. This
 * is context-specific HTML escaping, not script-element JSON serialization, URL admission or a decision
 * that the caller may disclose the original text.
 */
export function escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g,

        /**
         * Return the fixed HTML entity for one character selected by escapeHtml's exact match expression.
         * The caller's regex restricts character to the shared five-key map, so no arbitrary markup rule or
         * fallback is inferred. This callback performs only character substitution and does not parse HTML,
         * encode a URL or choose which input may enter a document.
         */
        function replaceCharacter(character) {return HTML_ENTITIES[character]!;});
}

/**
 * Count caller-selected list items and their supplied assignment buckets without deciding visibility.
 * Use UUID-keyed item buckets, distinguish Profile identities from legacy name fallback identities, and
 * count empty/open items through the common capacity rule. Missing names retain their existing Set
 * fallback behavior, and null capacity is not open. Features must first select applicable rows/assignees;
 * this aggregate supplies neither participation admission nor a database registration count.
 */
export function countListItems(items: readonly ListCounterItem[],
    assignees: ReadonlyMap<string, readonly ListCounterAssignee[]>) {
    const participants = new Set<string | undefined>();
    let open = 0;
    let empty = 0;

    // Features exclude Everyone rows or driver-only identities before this call.
    for (const item of items) {
        for (const assignment of assignees.get(uuidKey(item.id)) ?? []) {
            participants.add(assignment.profileId ? `p_${uuidKey(assignment.profileId)}` : assignment.name);
        }
        if (item.assignedCount === 0) empty++;
        if (listCapacityState(item.assignedCount, item.maxAssignees).open) open++;
    }
    return {participants: participants.size, open, empty};
}

/**
 * Choose the existing readable actor label from supplied Session presentation relationships.
 * Prefer Profile name, then its User username, then Guest username, otherwise use the established
 * organizer fallback. This reads no current source control and performs no normalization or escaping;
 * callers own admission and context-appropriate rendering before the label enters mail or diagnostics.
 */
export function resolveActorLabel(session: Request['session'] | undefined | null): string {
    if (session?.profile?.name) return session.profile.name;
    if (session?.profile?.user?.username) return session.profile.user.username;
    if (session?.profile?.guest?.username) return session.profile.guest.username;
    return 'an organizer';
}

/**
 * Remove characters in U+0000–U+001F and U+007F–U+009F, then trim outer whitespace.
 * Return the remaining spelling without HTML escaping, address validation or broad injection guarantees.
 * Email templates and recipient/header owners must still apply their own contextual handling; this
 * helper supplies a narrow text cleanup rather than authority to send or disclose a message.
 */
export function sanitizeForEmail(text: string): string {

    // Strip only these enumerated control ranges; contextual mail/HTML handling remains with the caller.
    return text.replace(/[\x00-\x1F\x7F-\x9F]/g, '').trim();
}

/**
 * Generate the existing opaque capability candidate from thirty-two cryptographic random bytes.
 * Return lowercase hexadecimal text and propagate randomness failures. This helper stores no token,
 * sets no expiry or use limit and proves no uniqueness against saved rows; feature issuance and
 * database constraints retain those admission, lifetime and collision responsibilities.
 */
export function generateUniqueToken() {
    return crypto.randomBytes(32).toString('hex');
}

/**
 * Convert n through Number and clamp a finite result between one and the supplied max.
 * Nonfinite conversion returns def unchanged. Preserve fractional values and the caller's configured
 * bounds rather than rounding or independently validating def/max. This helper supplies the existing
 * query-input fallback; feature owners still decide acceptable limits and authorized source selection.
 */
export function coerceLimit(n: any, def = 10, max = 25) {
    const v = Number(n);
    if (!Number.isFinite(v)) return def;
    return Math.min(Math.max(v, 1), max);
}

/**
 * Project an email-like string into the existing partially masked diagnostic/display spelling.
 * Absent input returns empty text; without a domain, keep the existing final-character pattern, otherwise
 * retain limited local/domain prefix and suffix pieces. This performs no email validation or irreversible
 * anonymization, so callers still own whether any recipient information may be disclosed.
 */
export function maskEmail(email?: string | null) {
    if (!email) return '';
    const [user, domain] = email.split('@');
    if (!domain) return email.replace(/.(?=.{2})/g, '*');
    const u = user.length <= 2 ? user[0] + '*' : user.slice(0, 2) + '***';
    const parts = domain.split('.');
    const d0 = parts[0] || '';
    const d = (d0.slice(0, 1) || '*') + '***' + (parts.length > 1 ? '.' + parts.slice(1).join('.') : '');
    return `${u}@${d}`;
}

/**
 * Read the named existing resource slot from the supplied Express request.
 * Return undefined when the request has no resource bag, otherwise preserve that slot's original value.
 * This accessor loads nothing and performs no type, identity or authorization check; parameter loaders
 * and feature admission remain responsible for the resource context already attached to the request.
 */
export function getResource(req: Request, entityName: string) {
    return req.resource ? req.resource[entityName] : undefined;
}

/**
 * Await the supplied best-effort operation and preserve its warning-only failure contract.
 * Return the operation's success value; on failure log the original error and resolve undefined instead
 * of retrying or rethrowing. The caller must deliberately choose this boundary and own recovery/authority;
 * it supplies no confirmed completion when the ignored side effect failed.
 */
export async function ignoreException(fct: IgnoredOperation) {

    // Recovery belongs to the caller; this boundary neither retries nor rethrows.
    try {
        return await fct();
    } catch (err) {
        console.warn(err);
    }
}

/**
 * Project Map values into the existing tagged dataType/value JSON serialization shape.
 * For a Map return its entries array, preserving their encounter order; every other value passes through
 * unchanged. key is retained for JSON.stringify's callback signature. This helper neither revives that
 * shape on decode nor admits private values for disclosure or handles arbitrary circular object graphs.
 */
export function jsonReplacer(key: any, value: any) {
    if (value instanceof Map) {
        return {
            dataType: 'Map',
            value: Array.from(value.entries()),
        };
    } else {
        return value;
    }
}

/**
 * Build the existing absolute Guest recovery/login capability URL from guestId and token.
 * Encode each path segment independently and resolve it against the initialized rootUrl with its
 * existing trailing-slash handling. Return presentation text without validating the capability or storing
 * it; callers own issuance, disclosure, redirect admission and when a prepared link may be delivered.
 */
export function buildGuestLink(guestId: string, token: string) {

    // Construct the path segments and ensure proper encoding
    const pathSegments = ['guest', guestId, 'login', token]
        .map(segment => encodeURIComponent(String(segment)))
        .join('/');

    // Ensure rootUrl ends with a slash
    let base = settings.value.rootUrl;
    base = base.endsWith('/') ? base : base + '/';
    return new URL(pathSegments, base).toString();
}

/**
 * Retain the existing ASCII search-pattern filter used before caller-owned queries.
 * The expression requires its declared three-character minimum and keeps ordinary JavaScript anchor
 * behavior. It supplies neither SQL parameter binding, query authorization nor a runtime cost guarantee.
 */
export const SQL_ALLOW_LIST = /^[a-z0-9._+\-@ ]{3,}$/i;

/**
 * Return a copy of a with values from b appended only when no current result satisfies predicate.
 * Invoke predicate with the candidate from b first and an existing result second, defaulting to strict
 * equality. Preserve existing duplicates/order in a and original element references; this is a collection
 * merge, not deep cloning, sorting or authority to reconcile conflicting persisted records.
 */
export function merge<A>(a: A[], b: A[], predicate = (a: A, b: A) => a === b) {
    const c = [...a]; // copy to avoid side effects

    // add all items from B to copy C if they're not already present
    b.forEach((bItem) => (c.some((cItem) => predicate(bItem, cItem)) ? null : c.push(bItem)))
    return c;
}

/**
 * Preserve an array input, wrap one truthy scalar or return the caller's supplied fallback array.
 * Keep original array/fallback references and the legacy false/zero/empty/null absence behavior.
 * This does not clone members, filter element shapes or validate request multiplicity; callers own
 * whether a truthy singleton or the existing fallback is appropriate for their decoded input contract.
 */
export function normalizeToArray<A>(thing: A | A[], fallback: A[] = []) {

    // Preserve the original reference and false/zero absence semantics for legacy callers.
    let arr: A[] = fallback;
    if (Array.isArray(thing)) {
        arr = thing;
    } else if (thing) {
        arr = [thing];
    }

    return arr;
}
