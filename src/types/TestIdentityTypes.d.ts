import type {components, operations} from './api/v1';
import type {Response, Request} from 'express';
import type {User} from '../backend/modules/database/entities/user/User';
import type {Profile} from '../backend/modules/database/entities/user/Profile';

/** Test-only identity fixtures and expected results; production declarations stay at their domain owners. */
export type TestSessionView = components['schemas']['SessionView'];

export interface E2ELoginCredentials {
    username: string;
    password: string;
}

export interface PasswordCase {
    description: string;
    password: string;
    repeat: string;
    valid: boolean;
    repeatValid: boolean;
}

export type AuthenticationWorkflowsOrdinaryIdentityKind = 'account' | 'guest' | 'profile';

export interface FrontendProfileAdministrationHttpActor {
    dispatch(target: string, method?: string, body?: unknown, headers?: Record<string, string>): Promise<globalThis.Response>;
}

export type FrontendProfileAdministrationActor = {
    agent: FrontendProfileAdministrationHttpActor;
    session: components['schemas']['SessionView'];
};

export type FrontendProfileAdministrationSessionProof = Pick<components['schemas']['SessionView'], 'context' | 'csrfToken' | 'deployment'>;

export interface FrontendProfileWorkflowsDocumentResponse {
    status: number;
    headers: Headers;
    text: string;
}

export interface FrontendProfileWorkflowsHttpSubmission {
    fields?: Record<string, string>;
    origin?: string;
    format?: 'form' | 'json';
    headers?: Record<string, string>;
}

export interface FrontendProfileWorkflowsAgent {
    get(target: string, headers?: Record<string, string>): Promise<FrontendProfileWorkflowsDocumentResponse>;
    post(target: string, fields: Record<string, string>, requestOrigin?: string): Promise<FrontendProfileWorkflowsDocumentResponse>;
    postJson(target: string, fields: Record<string, string>, headers: Record<string, string>, requestOrigin?: string): Promise<FrontendProfileWorkflowsDocumentResponse>;
    putJson(target: string, fields: Record<string, string>, headers: Record<string, string>): Promise<FrontendProfileWorkflowsDocumentResponse>;
    deleteJson(target: string, fields: Record<string, string>, headers: Record<string, string>): Promise<FrontendProfileWorkflowsDocumentResponse>;
    postEmpty(target: string, headers: Record<string, string>): Promise<FrontendProfileWorkflowsDocumentResponse>;
    sessionId(): string;
}

export type FrontendProfileWorkflowsPreview = operations['previewIdentityProfileMigration']['responses'][200]['content']['application/json'];

export interface FrontendProfileWorkflowsActor {
    agent: FrontendProfileWorkflowsAgent;
    username: string;
    profileId: string;
    userId?: number;
    guestId?: string;
}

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

export type FrontendActivityAdvancedSessionActiveProfile = {
    activeProfile: {
        id: string;
    };
};

export type FrontendIdentityApiCasesPathApiPath = {
    path: string;
    apiPath: string;
    form: Record<string, string>;
    code: string;
    apiStatus: number;
    message: string;
};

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

export type FrontendIdentityApiPresentationsSurfaceSize = {
    surface: 'native' | 'frontend';
    size: string;
    presentation: IdentityResetPresentation;
};

export type FrontendIdentityApiAssetsSurfaceUrl = {
    surface: string;
    url: string;
    status?: number;
    failure?: string;
};

export type ApiActionFactoryCreateApiRequestOverridesBodyProfileId = {
    body?: Request['body'];
    profileId?: string;
};

export type E2eCoreFactoryCreateE2EPasswordResetAccountUserProfile = {
    user: Partial<User>;
    profile: Partial<Profile>;
};

export type TestSessionProof = {
    context: string;
    csrfToken: string;
};

export type FrontendAdminDraftMountSettingsProfileIdMask = {
    profileId: string;
    mask: number;
};

export type AuthenticationWorkflowsCode = {
    code?: string;
};

export type AuthenticationWorkflowsDeactivationValueError = {
    value?: string;
    error?: unknown;
};

export type AuthenticationWorkflowsCreationValueError = {
    value?: Profile;
    error?: unknown;
};

export type SessionRenewalResponseResponseBody = {
    response: globalThis.Response;
    body: string;
};

export type E2eCoreKeywordsReadGuestRegistrationCountsForE2EGuestsProfiles = {
    guests: number;
    profiles: number;
};

export type E2eCoreKeywordsReadAccountRegistrationCountsForE2EAccountsProfiles = {
    accounts: number;
    profiles: number;
    activationReady: number;
};

export type TestFrontendIdentityAdministrationStatus = 400 | 403;

export type TestFrontendProfileWorkflowsStatus = 400 | 500;

export type TestProfileDiscoveryOutcome = 'success' | 'cooldown' | 'denied';

export type TestAuthenticationWorkflowsMethod = 'prepareActivationEmail' | 'preparePasswordResetEmail' | 'prepareGuestLinkEmail';

export type TestFrontendProfileAdministrationMethod = 'POST' | 'PATCH';

export type TestCredentialWorkflowExercise = (username: string, password: string, token: string) => Promise<void>;

export type TestE2eCoreKeywordsAccountContact = 'ordinary' | 'absent';

export type TestLocalRegistrationNames = [
    username: string,
    displayName: string
];
