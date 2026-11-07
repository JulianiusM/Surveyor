import type {components, operations} from './api/v1';
import type {FrontendProfileWorkflow} from './FrontendTypes';

/** Presentation follows the operation, independently of stable API problem codes.
 * Password mismatch intentionally differs between account registration and password reset. */
export type FrontendIdentityOperation = 'login' | 'register' | 'forgot' | 'reset' | 'activate'
    | 'guest-login' | 'recovery' | 'oidc' | 'error';

/** Public login configuration selects the identity page journey, never credential authority. */
export interface IdentityLoginSettings {
    localLoginEnabled: boolean;
    oidcEnabled: boolean;
}

export type ProfileAdministrationProfile = components['schemas']['ProfileSettings'];

export type ProfileAdministrationProjection = ProfileAdministrationProfile | components['schemas']['ProfileManagement'];

export type ProfileWorkflowWorkflowKind = operations['getProfileWorkflowEntry']['parameters']['query']['kind'];

export type ProfileWorkflowPresentation = FrontendProfileWorkflow | components['schemas']['ProfileMigrationPreview'];

export type IdentityProblemCode = components['schemas']['Problem']['code'];

export type ProfileAdministrationPageRetireEntryProjection_entryStatus = {readonly status: number};

export type FrontendIdentityPasswordCriteriaLengthBytes = {length: boolean; bytes: boolean};

/** Identity adapters share their exact presentation vocabulary without importing browser owners. */

export type FrontendProfileAdministrationView = 'edit' | 'manage' | 'create';

export type IdentityPageRequestMethod = 'GET' | 'POST';
