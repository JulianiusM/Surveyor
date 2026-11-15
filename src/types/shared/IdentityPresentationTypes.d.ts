/**
 * Owns identity-page operation and Profile-workflow presentation contracts used by server and browser adapters.
 * Login configuration, admitted workflow outcomes and generated Profile projections select matching initial
 * documents and mounted forms. Credential validation, account ownership, provider evidence and Session writes
 * remain with the private identity operation owners rather than these presentation declarations.
 */

import type {
    ApiOperationMap,
    ProblemContract,
    ProfileManagementContract,
    ProfileMigrationPreviewContract,
    ProfileSettingsContract,
    SessionViewContract,
} from './ApiSchemas';
import type {FrontendResponseStatus, FrontendProfileWorkflow} from './FrontendTypes';


/** Presentation follows the operation, independently of stable API problem codes.
 * Password mismatch intentionally differs between account registration and password reset. */
export type FrontendIdentityOperation = 'login' | 'register' | 'forgot' | 'reset' | 'activate'
    | 'guest-login' | 'recovery' | 'oidc' | 'error';

/**
 * Select only the public login switches needed by shared server/browser identity-page admission.
 * Both runtimes adopt the Session shell's authored wire definitions instead of copying their boolean shape.
 * The projection contains no provider secret, credential evidence or authority to execute an identity command.
 */
export type IdentityLoginSettings = Pick<SessionViewContract['shell'], 'localLoginEnabled' | 'oidcEnabled'>;

export type ProfileAdministrationProfile = ProfileSettingsContract;

export type ProfileAdministrationProjection = ProfileAdministrationProfile | ProfileManagementContract;

export type ProfileWorkflowWorkflowKind = ApiOperationMap['getProfileWorkflowEntry']['parameters']['query']['kind'];

export type ProfileWorkflowPresentation = FrontendProfileWorkflow | ProfileMigrationPreviewContract;

export type IdentityProblemCode = ProblemContract['code'];

export type FrontendIdentityPasswordCriteriaLengthBytes = {length: boolean; bytes: boolean};

/** Identity adapters share their exact presentation vocabulary without importing browser owners. */

export type FrontendProfileAdministrationView = 'edit' | 'manage' | 'create';

export type IdentityPageRequestMethod = 'GET' | 'POST';
