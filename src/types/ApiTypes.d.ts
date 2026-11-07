import type {ApiOperationId} from './ApiTransportTypes';
import type {SessionLike} from './PermissionTypes';
import type {components} from './api/v1';

export type ApiObjectSchemaFragment = {
    type?: unknown;
    additionalProperties?: unknown;
    maxProperties?: unknown;
};

export type ProblemMessageTranslator = (messageKey: string, values: unknown) => string;

export interface ContextEvidence {
    context?: string;
    csrf?: string;
    compatibility?: string;
}

export type IdentityReplyOperation = Extract<ApiOperationId, 'loginIdentity' | 'loginGuestIdentity' | 'switchIdentityProfile' | 'logoutIdentity'>;

export type GuestIdentityReplyOperation = Extract<ApiOperationId, 'registerPackingGuest' | 'registerEventGuest' | 'registerDriversGuest' | 'registerSurveyGuest' | 'registerActivityGuest'>;

/** Identity admitted once for a request. It is never replaced midway through a command. */
export interface ApiActor extends SessionLike {
    context: string | null;
}

/** Transport comparisons never create or select the server-owned session identity. */
export interface FrontendSessionMetadata {
    context: string | null;
    csrfToken: string | null;
}

export type ApiProblemCode = components['schemas']['Problem']['code'];

export type ApiProblemParameters<Code extends ApiProblemCode> = Extract<components['schemas']['Problem'], {code: Code}>['params'];

export type ApiProblemArguments = {
    [Code in ApiProblemCode]: {} extends ApiProblemParameters<Code>
    ? [code: Code, params?: ApiProblemParameters<Code>]
    : [code: Code, params: ApiProblemParameters<Code>]
}[ApiProblemCode];
