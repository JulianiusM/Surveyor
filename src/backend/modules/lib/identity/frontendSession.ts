/**
 * Projects browser identity-generation metadata without turning presentation transport into authority.
 * Stored complete context/CSRF pairs are reused, legacy authenticated sessions derive a read-only pair
 * bound to server Session/identity evidence, and explicit identity transitions rotate both random values.
 * Generation-scoped Guest-link flash decoding prevents another identity's recovery link entering a new
 * document. These helpers do not save/adopt Sessions or prove current domain control; admission owners
 * validate stored identities before projection and transaction owners persist explicit rotations.
 */

import type {FrontendSessionDerivationLabel, FrontendSessionIdentityEvidence} from '../../../../types/server/IdentityTypes';
import {createHmac, randomBytes} from 'node:crypto';
import type {Request} from 'express';
import type {SessionData} from 'express-session';
import type {FrontendSessionMetadata} from '../../../../types/shared/ApiTypes';
import type {FrontendGuestLinkHandoff} from '../../../../types/shared/FrontendTypes';
import settings from '../../settings';

/**
 * Decode one untyped Guest-link flash value only for the supplied committed identity context.
 * Require a JSON string containing that exact context and a string personalLink, then return a detached
 * handoff value. Malformed JSON, legacy unscoped strings and mismatched identities yield undefined;
 * this decoder neither consumes flash nor validates/opens the recovery link or supplies document authority.
 */
export function readGuestLinkHandoff(value: unknown, context: string): FrontendGuestLinkHandoff | undefined {
    if (typeof value !== 'string') return;
    try {

        // Flash storage is untyped. Preserve the existing actor-global first-GET
        // feedback while requiring this link's committed identity context.
        const data = JSON.parse(value) as Partial<FrontendGuestLinkHandoff> | null;
        if (!data || data.context !== context || typeof data.personalLink !== 'string') return;
        return {context, personalLink: data.personalLink};
    } catch {

        // A legacy or damaged flash is not document authority or an error state.
        return;
    }
}

/**
 * Compare only the supplied server Session identity and generation scalars by exact equality.
 * Check User ID, Guest ID, selected Profile ID, frontend context and CSRF token; feedback/display changes
 * do not count as an actor transition. This does not normalize IDs or validate source ownership and
 * must not be used with browser identity claims as if they were authenticated Session records.
 */
export function sameFrontendSessionIdentity(left: FrontendSessionIdentityEvidence, right: FrontendSessionIdentityEvidence): boolean {

    // IDs come from server-loaded session records. Serialized ORM relations and
    // browser-supplied profile/context claims are never inputs to this comparison.
    return left.auth?.user?.id === right.auth?.user?.id && left.auth?.guest?.id === right.auth?.guest?.id
        && left.profile?.id === right.profile?.id && left.frontendContext === right.frontendContext
        && left.frontendCsrfToken === right.frontendCsrfToken;
}

/** Capture only original server identity/generation scalars without normalizing UUID spelling or retaining mutable ORM graphs. */
export function captureFrontendSessionIdentity(session: FrontendSessionIdentityEvidence): FrontendSessionIdentityEvidence {

    // Exact Session comparison deliberately differs from business UUID identity.
    // Freeze each selected container so a queued operation retains its admitted generation.
    const user = session.auth?.user ? Object.freeze({id: session.auth.user.id}) : session.auth?.user;
    const guest = session.auth?.guest ? Object.freeze({id: session.auth.guest.id}) : session.auth?.guest;
    const profile = session.profile ? Object.freeze({id: session.profile.id}) : session.profile;
    return Object.freeze({auth: session.auth ? Object.freeze({user, guest}) : undefined, profile,
        frontendContext: session.frontendContext, frontendCsrfToken: session.frontendCsrfToken});
}

/**
 * Project context/CSRF metadata for a source-admitted Session without initializing or saving it.
 * Reuse a complete stored pair first. Otherwise return nulls without a principal, or derive a separated
 * HMAC pair from the server-only Session ID, account branch, principal/Profile and known generation.
 * The caller owns stored-identity validation; a derived public context is neither a credential nor a
 * substitute for its independently labeled CSRF value. Settings/crypto errors propagate without a fallback.
 */
export function readFrontendSessionMetadata(session: Partial<SessionData>, sessionId: string): FrontendSessionMetadata {

    // Existing complete generations remain byte-for-byte compatible. Explicit
    // identity transitions keep rotating and persisting their ordinary random pair.
    if (session.frontendContext && session.frontendCsrfToken) {
        return {context: session.frontendContext, csrfToken: session.frontendCsrfToken};
    }
    const principal = session.auth?.user ?? session.auth?.guest;
    if (!principal) return {context: null, csrfToken: null};

    // An authenticated session may lack explicit generation fields. Bind derived
    // metadata to server-only SID, canonical identity/profile and any known generation;
    // separate labels prevent a public context from serving as its CSRF token.
    const binding = ['surveyor.frontend.legacy.v1', session.auth?.user ? 'account' : 'guest',
        String(principal.id), session.profile?.id ?? null, sessionId, session.frontendContext ?? null];

    /**
     * Derive one labeled legacy transport value from this captured server Session binding.
     * Use the configured session secret and SHA-256 HMAC over the label plus identity/generation tuple,
     * returning base64url text. Distinct context/CSRF labels keep the public context from serving as its
     * CSRF token; the derivation performs no Session mutation, persistence or source-control lookup.
     */
    function derive(label: FrontendSessionDerivationLabel): string {
        return createHmac('sha256', settings.value.sessionSecret)
            .update(JSON.stringify([label, binding])).digest('base64url');
    }
    return {context: derive('context'), csrfToken: derive('csrf')};
}

/**
 * Replace both frontend generation values on the supplied mutable Session with fresh random tokens.
 * Allocate independent 32-byte base64url context and CSRF values for every explicit identity transition,
 * including a switch away and back, so other tabs can detect stale generations. This mutates only memory;
 * the caller owns transactional persistence/adoption, and context still grants no business authority.
 */
export function rotateFrontendSessionContext(session: Request['session']): void {

    // Both values change together in memory; the identity completion owner persists/adopts the resulting Session.
    session.frontendContext = randomBytes(32).toString('base64url');
    session.frontendCsrfToken = randomBytes(32).toString('base64url');
}
