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
 * Owns configured OIDC protocol discovery, PKCE/state preparation, callback evidence and provider logout URLs.
 * Identity business modules select local accounts and complete Session changes; verified provider
 * claims alone do not choose that local binding. Logout persists local retirement before provider
 * delivery, preserving explicit outcome callers' warning behavior without replaying local completion.
 */

import type {Request} from 'express';
import * as oidc from 'openid-client';
import type {OidcLoginEvidence, ProviderLogoutEvidence, ProviderLogoutOutcome, ProviderLogoutPresentation} from '../../../../types/server/IdentityTypes';
import {ExpectedError} from '../../lib/errors';
import {persistSession} from '../../lib/identity/session';
import {rotateFrontendSessionContext} from '../../lib/identity/frontendSession';
import settings from '../../settings';

let config: oidc.Configuration;

/** Discover the configured provider after settings initialization and retain its protocol configuration; discovery failures propagate to the caller. */
export async function initOIDC() {
    if (!settings.value.initialized) await settings.read();
    const server = new URL(settings.value.oidcIssuerBaseUrl);
    const clientId = settings.value.oidcClientId;
    const clientSecret = settings.value.oidcClientSecret;

    config = await oidc.discovery(server, clientId, clientSecret);
    return config;
}

/** Reconstruct the existing callback URL from request/proxy headers for protocol verification; application return destinations are owned separately. */
function getCurrentUrlFromRequest(req: Request) {

    // Builds the full callback URL exactly as received
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
    const host = (req.headers['x-forwarded-host'] as string) || req.get('host');
    return new URL(`${proto}://${host}${req.originalUrl || req.url}`);
}

/** Prepare a provider authorization URL with fresh session-bound PKCE and state.
 * Provider metadata selects the existing nonce compatibility path; the route
 * retains persistence and redirect ownership after this preparation succeeds. */
export async function startLogin(session: Request['session']) {
    if (!config) await initOIDC();

    const redirect_uri = settings.value.oidcRedirectUrl;
    const code_challenge_method = 'S256';

    // Per v6 example: generate a new verifier (+ maybe nonce) for each auth request
    const code_verifier = oidc.randomPKCECodeVerifier();
    const code_challenge = await oidc.calculatePKCECodeChallenge(code_verifier);

    // NEW: state for CSRF
    const state = oidc.randomState();

    // Store in session for callback verification
    session.oidc = {code_verifier, state};

    const parameters: Record<string, string> = {
        redirect_uri,
        scope: 'openid email profile',
        code_challenge,
        code_challenge_method,
        state,
    };

    // If PKCE may not be supported, also use nonce (back-compat safety)
    if (!config.serverMetadata().supportsPKCE()) {
        const nonce = oidc.randomNonce();
        session.oidc.nonce = nonce;
        parameters.nonce = nonce;
    }

    const redirectTo = oidc.buildAuthorizationUrl(config, parameters);
    return redirectTo.href;
}

/** Validate provider evidence without selecting a local account or saving authority. */
export async function exchangeCallback(req: Request): Promise<OidcLoginEvidence> {
    if (!config) await initOIDC();

    const sess = req.session.oidc;

    if (!sess?.code_verifier) {
        throw new ExpectedError('Invalid or expired login session.');
    }

    const currentUrl = getCurrentUrlFromRequest(req);

    // Exchange the authorization code for tokens (ID Token expected)
    const tokens = await oidc.authorizationCodeGrant(config, currentUrl, {
        pkceCodeVerifier: sess.code_verifier,
        expectedState: sess.state,
        expectedNonce: sess.nonce,
        idTokenExpected: true,
    });

    // tokens.claims() are the ID Token claims (already verified)
    const claims = tokens.claims()!;
    const issuer = String(config.serverMetadata().issuer);

    // Optionally fetch userinfo (sometimes includes richer profile)
    // You can skip this if ID Token already has what you need.
    let userInfo: Record<string, any> | undefined;
    if (tokens.access_token && claims.sub) {
        try {
            userInfo = await oidc.fetchUserInfo(config, tokens.access_token, claims.sub);
        } catch {

            // UserInfo may be disabled/misconfigured; proceed with ID token claims
        }
    }

    // Prefer userInfo claims if present, otherwise ID Token claims
    const identityClaims = (userInfo ?? claims) as any;

    return {issuer, identityClaims, tokens};
}

/** Clear local authority through the existing Session owner, without contacting a provider. */
export async function logoutLocal(session: Request['session']): Promise<void> {

    // Deactivation and token-free transactional completion share this mutation.
    // The staging Session's existing deferred save keeps its actual write under the outer transaction.
    session.auth = undefined;
    session.profile = undefined;
    session.tokens = undefined;
    session.frontendAuthReturn = undefined;
    rotateFrontendSessionContext(session);
    await persistSession(session);
}

/** Persist local logout and return its configured delivery URL, preserving provider errors for ordinary callers. */
export function logout(session: Request['session']): Promise<string>;

/** Return explicit provider-delivery warning evidence after local logout, without treating remote failure as a failed local sign-out. */
export function logout(session: Request['session'], presentation: ProviderLogoutPresentation): Promise<ProviderLogoutOutcome>;

/** Persist local-first logout before provider discovery; only explicit outcome callers distinguish remote failure. */
export async function logout(session: Request['session'], presentation?: ProviderLogoutPresentation): Promise<string | ProviderLogoutOutcome> {
    const id_token_hint = session.tokens?.id_token;
    const isOidc = !!session.tokens;

    // A local save failure is never converted into confirmed sign-out.
    await logoutLocal(session);

    // Discovery remains after confirmed local persistence. The existing default
    // caller still receives provider errors, while outcome callers get a warning.
    if (isOidc) {
        try {
            const redirect = await providerLogoutRedirect(id_token_hint);
            return presentation ? {redirect} : redirect;
        } catch (error) {

            // Local identity is already durably cleared. Default callers retain
            // their existing error behavior, notably provider-bearing account deletion.
            if (!presentation) throw error;
            return {redirect: settings.value.rootUrl, providerLogout: 'unconfirmed'};
        }
    }

    return presentation ? {redirect: settings.value.rootUrl} : settings.value.rootUrl;
}

/** Build only the provider delivery destination; this owner never mutates or
 * saves local authority. Ordinary logout and committed deletion share its exact
 * configured metadata, private hint and return-URL behavior. */
async function providerLogoutRedirect(idTokenHint?: string): Promise<string> {
    if (!config) await initOIDC();
    const endSession = config.serverMetadata().end_session_endpoint;
    if (!endSession) return settings.value.rootUrl;

    // Only the configured provider metadata selects the external destination.
    // Keep the ID-token hint private; neither request logging nor local receipts
    // receive it independently of this explicit provider navigation.
    const url = new URL(endSession);
    if (idTokenHint) url.searchParams.set('id_token_hint', idTokenHint);
    url.searchParams.set('post_logout_redirect_uri', settings.value.rootUrl);
    return url.toString();
}

/** Resolve an external handoff after account/local-session deletion committed.
 * Discovery, malformed metadata and unavailable termination produce a delivery
 * warning; none can reject or replay the completed local operation. */
export async function prepareProviderLogout(evidence: ProviderLogoutEvidence): Promise<ProviderLogoutOutcome> {
    try {
        const redirect = await providerLogoutRedirect(evidence.idTokenHint);
        return redirect === settings.value.rootUrl ? {redirect, providerLogout: 'unconfirmed'} : {redirect};
    } catch {

        // The existing controller already prepared its local warning receipt.
        // No underlying provider error or private hint enters the public result.
        return {redirect: settings.value.rootUrl, providerLogout: 'unconfirmed'};
    }
}
