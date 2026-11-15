/**
 * Owns identity-test actors, credential/workflow cases, persistence observations and browser presentation evidence.
 * Real HTTP actor contracts retain request encoding, captured server cookies and bounded response observations; generated Session/Profile/login definitions remain the application source of truth.
 * Partial identity projections select only fields the scenario inspects, and frozen failure/status matrices express test coverage rather than the complete production protocol.
 * These declarations create no account, Session, credential validity or provider evidence and must remain outside production type owners.
 */

import type {EntityAdministratorInputContract, LoginInputContract, ProfileMigrationPreviewOutcomeContract, SessionViewContract} from '../shared/ApiSchemas';
import type {Response, Request} from 'express';
import type {User} from '../../backend/modules/database/entities/user/User';
import type {Profile} from '../../backend/modules/database/entities/user/Profile';

/**
 * Name the generated Session response used by identity fixtures without copying public identity or shell fields.
 */
export type TestSessionView = SessionViewContract;

/**
 * Select the actual login contract's username/password fields for configured E2E sign-in.
 * Return-destination input is intentionally excluded; the fixture neither registers an account nor defines another credential shape.
 */
export type E2ELoginCredentials = Pick<LoginInputContract, 'username' | 'password'>;

/**
 * Select account, guest and Profile witnesses for ordinary authentication workflow coverage.
 */
export type AuthenticationWorkflowsOrdinaryIdentityKind = 'account' | 'guest' | 'profile';

/**
 * Describe the cookie-retaining real HTTP actor used by Profile administration scenarios.
 * Its dispatch operation returns actual responses; the declaration grants no Session or authority.
 */
export interface FrontendProfileAdministrationHttpActor {

    /**
     * Send target through this fixture actor with the optional HTTP method, body and explicit headers.
     * The concrete actor retains server-emitted cookies, encodes JSON or URLSearchParams and returns the native Response without following redirects.
     * Callers inspect status/body and supply command evidence; this seam creates no authenticated Session merely from its declared shape.
     */
    dispatch(target: string, method?: string, body?: unknown, headers?: Record<string, string>): Promise<globalThis.Response>;
}

/**
 * Keep the concrete HTTP actor together with its most recently read canonical Session projection.
 */
export type FrontendProfileAdministrationActor = {
    agent: FrontendProfileAdministrationHttpActor;
    session: SessionViewContract;
};

/**
 * Select context, CSRF and deployment evidence directly from the actual Session contract for command-header fixtures.
 */
export type FrontendProfileAdministrationSessionProof = Pick<SessionViewContract, 'context' | 'csrfToken' | 'deployment'>;

/**
 * Capture a real document response's status, native Headers and consumed body text without following redirects.
 */
export interface FrontendProfileWorkflowsDocumentResponse {
    status: number;
    headers: Headers;
    text: string;
}

/**
 * Configure optional field encoding, origin and explicit headers for the real Profile workflow actor's request adapter.
 */
export interface FrontendProfileWorkflowsHttpSubmission {
    fields?: Record<string, string>;
    origin?: string;
    format?: 'form' | 'json';
    headers?: Record<string, string>;
}

/**
 * Expose the real Profile workflow actor's supported document and JSON requests plus signed-cookie inspection.
 * Each operation retains actual delivery outcomes; the scenario owns expectations and guarded database observations.
 */
export interface FrontendProfileWorkflowsAgent {

    /**
     * Read target through this real cookie-retaining HTTP fixture actor with optional request headers.
     * Return captured status, Headers and body text without turning an unsuccessful status into an expected result.
     * Transport/body-read failures reject; the scenario owns public content and privacy assertions.
     */
    get(target: string, headers?: Record<string, string>): Promise<FrontendProfileWorkflowsDocumentResponse>;

    /**
     * Submit string fields as form encoding to target using the optional request origin.
     * Retain this actor's actual emitted cookie and capture status/headers/text without following redirects.
     * The caller selects its expected result and must not treat a submitted field or cookie string as proof of successful identity change.
     */
    post(target: string, fields: Record<string, string>, requestOrigin?: string): Promise<FrontendProfileWorkflowsDocumentResponse>;

    /**
     * Submit the supplied string fields as JSON with explicit headers and optional request origin.
     * Use this actor's retained server cookie and return the actual document-response observation.
     * The method does not invent context/CSRF evidence, assert command success or retry uncertain identity delivery.
     */
    postJson(target: string, fields: Record<string, string>, headers: Record<string, string>, requestOrigin?: string): Promise<FrontendProfileWorkflowsDocumentResponse>;

    /**
     * Send the selected target a JSON PUT using supplied fields and explicit command headers.
     * Preserve the actor's server-issued cookie and capture the actual response status, headers and text.
     * The enclosing scenario owns comparison/authorization expectations and any deliberate next request after failure.
     */
    putJson(target: string, fields: Record<string, string>, headers: Record<string, string>): Promise<FrontendProfileWorkflowsDocumentResponse>;

    /**
     * Send a JSON DELETE with the supplied fields and headers through this actor's real application listener.
     * Return the captured response without following its redirect or deciding that deletion committed.
     * Current authority, atomicity and persistence remain production responsibilities exercised by the scenario.
     */
    deleteJson(target: string, fields: Record<string, string>, headers: Record<string, string>): Promise<FrontendProfileWorkflowsDocumentResponse>;

    /**
     * Send target a bodyless POST with the supplied headers and this actor's retained cookie.
     * Capture the server's status, Headers and response text rather than manufacturing an empty success receipt.
     * The caller remains responsible for command admission and interpreting an uncertain or rejected response.
     */
    postEmpty(target: string, headers: Record<string, string>): Promise<FrontendProfileWorkflowsDocumentResponse>;

    /**
     * Extract the session identifier from this actor's real signed server cookie for an explicit storage-format fixture.
     * Reject when no correctly shaped signed cookie has been emitted; this exposes no signing or Session-construction helper.
     * The consuming test owns its guarded database observation and must not infer current authority from the identifier alone.
     */
    sessionId(): string;
}

/**
 * Use the complete canonical Profile migration preview outcome behind the test-facing name.
 * Successful private previews and denied invalid-token presentations remain in the actual response union.
 * Expected privacy and current-value assertions remain independent of this declaration reference.
 */
export type FrontendProfileWorkflowsPreview = ProfileMigrationPreviewOutcomeContract;

/**
 * Retain the prepared workflow actor's username and Profile plus whichever account or guest identity the scenario created.
 */
export interface FrontendProfileWorkflowsActor {
    agent: FrontendProfileWorkflowsAgent;
    username: string;
    profileId: string;
    userId?: number;
    guestId?: string;
}

/**
 * Collect the separate account credentials and guest login handle created for a real cross-identity browser journey.
 */
export interface E2EProfileWorkflowFixture {
    account: {
        id: number;
        username: string;
        password: string;
        profileId: string;
    };
    guest: {
        id: string;
        username: string;
        profileId: string;
        loginPath: string;
    };
}

/**
 * Observe only the selected nonnull Session Profile's canonical identity in this scenario.
 * The narrow test shape assumes its prepared actor; it neither copies the full Session nor admits an anonymous actor.
 */
export type FrontendActivityAdvancedSessionActiveProfile = {
    activeProfile: Pick<NonNullable<SessionViewContract['activeProfile']>, 'id'>;
};

/**
 * Pair the native and versioned identity paths with submitted form data and independently expected error status/code/message.
 */
export type FrontendIdentityApiCasesPathApiPath = {
    path: string;
    apiPath: string;
    form: Record<string, string>;
    code: string;
    apiStatus: number;
    message: string;
};

/**
 * Capture visible reset text, computed typography, geometry, font readiness and stylesheet URLs from an actual browser page.
 * These observations support presentation comparisons without deriving expected layout from production styling.
 */
export interface IdentityResetPresentation {
    text: string;
    typography: {
        fontFamily: string;
        fontSize: string;
        fontWeight: string;
        lineHeight: string;
        letterSpacing: string;
    };
    message: {
        width: number;
        height: number;
    };
    card: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    fonts: {
        status: FontFaceSetLoadStatus;
        iconsLoaded: boolean;
    };
    stylesheets: (string | null)[];
}

/**
 * Label a captured reset presentation by native/frontend surface and selected viewport size.
 */
export type FrontendIdentityApiPresentationsSurfaceSize = {
    surface: 'native' | 'frontend';
    size: string;
    presentation: IdentityResetPresentation;
};

/**
 * Record an observed asset URL and either its response status or request-failure diagnostic for one identity surface.
 */
export type FrontendIdentityApiAssetsSurfaceUrl = {
    surface: string;
    url: string;
    status?: number;
    failure?: string;
};

/**
 * Allow a request fixture to override the real Express body or actor Profile identifier while preserving other prepared request context.
 */
export type ApiActionFactoryCreateApiRequestOverridesBodyProfileId = {
    body?: Request['body'];
    profileId?: string;
};

/**
 * Retain partial account/Profile insertion data used by the password-reset fixture, not a public account response.
 */
export type E2eCoreFactoryCreateE2EPasswordResetAccountUserProfile = {
    user: Partial<User>;
    profile: Partial<Profile>;
};

/**
 * Select the canonical context/CSRF field types for a fixture that has already required both values.
 * NonNullable records that test precondition without creating evidence or changing the application's nullable public Session contract.
 */
export type TestSessionProof = {[Field in 'context' | 'csrfToken']: NonNullable<SessionViewContract[Field]>};

/**
 * Reuse the actual administrator-input wire shape for the mounted target/mask fixture.
 * The helper supplies test data, while server permission, target existence and comparison checks remain actual production behavior.
 */
export type FrontendAdminDraftMountSettingsProfileIdMask = EntityAdministratorInputContract;

/**
 * Observe an optional failure code without assuming every rejected value is a structured application error.
 */
export type AuthenticationWorkflowsCode = {
    code?: string;
};

/**
 * Capture either the asynchronous deactivation result or its actual failure for explicit settlement assertions.
 */
export type AuthenticationWorkflowsDeactivationValueError = {
    value?: string;
    error?: unknown;
};

/**
 * Capture either the created real Profile or the actual creation failure while observing competing workflow settlement.
 */
export type AuthenticationWorkflowsCreationValueError = {
    value?: Profile;
    error?: unknown;
};

/**
 * Retain the native renewal Response alongside its consumed body so status, headers and content can be checked independently.
 */
export type SessionRenewalResponseResponseBody = {
    response: globalThis.Response;
    body: string;
};

/**
 * Observe guest and Profile row counts around a real registration attempt to detect unintended persistence.
 */
export type E2eCoreKeywordsReadGuestRegistrationCountsForE2EGuestsProfiles = {
    guests: number;
    profiles: number;
};

/**
 * Observe account/Profile counts and activation-ready rows around account registration without predicting its transaction result.
 */
export type E2eCoreKeywordsReadAccountRegistrationCountsForE2EAccountsProfiles = {
    accounts: number;
    profiles: number;
    activationReady: number;
};

/**
 * Freeze the bad-input and forbidden statuses deliberately covered by the administration failure matrix.
 */
export type TestFrontendIdentityAdministrationStatus = 400 | 403;

/**
 * Select the validation and injected-server-failure document outcomes covered by Profile workflow scenarios.
 */
export type TestFrontendProfileWorkflowsStatus = 400 | 500;

/**
 * Select successful, cooled-down or denied discovery delivery for controlled Profile lookup scenarios.
 */
export type TestProfileDiscoveryOutcome = 'success' | 'cooldown' | 'denied';

/**
 * Select the three actual email preparation methods intercepted by credential workflow fixtures.
 */
export type TestAuthenticationWorkflowsMethod = 'prepareActivationEmail' | 'preparePasswordResetEmail' | 'prepareGuestLinkEmail';

/**
 * Select the POST and PATCH command paths exercised by the administration fixture.
 */
export type TestFrontendProfileAdministrationMethod = 'POST' | 'PATCH';

/**
 * Exercise one selected real credential workflow using the prepared username, password and token inputs.
 * Return its asynchronous completion so the enclosing fixture can retain the actual request/database lifetime.
 * The callback supplies no password-policy implementation or independent token validity decision.
 */
export type TestCredentialWorkflowExercise = (username: string, password: string, token: string) => Promise<void>;

/**
 * Choose an ordinary or absent account-contact fixture before exercising the real workflow.
 */
export type TestE2eCoreKeywordsAccountContact = 'ordinary' | 'absent';

/**
 * Keep fixture username and visible display name in their explicitly labelled tuple positions.
 */
export type TestLocalRegistrationNames = [
    username: string,
    displayName: string
];
