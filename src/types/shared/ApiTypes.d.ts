

/**
 * Owns the shared API operation, comparison-evidence and problem-parameter contracts.
 * Server adapters bind prepared responses to a declared operation/status, while browser transport
 * and feedback consume the same generated problem and session definitions. These declarations
 * describe delivery evidence; they select no actor, grant, transaction or automatic retry behavior.
 */
import type {ApiCommandPolicyContract, ApiOperationMap, ProblemContract, SessionViewContract} from './ApiSchemas';


export type ApiObjectSchemaFragment = {
    type?: unknown;
    additionalProperties?: unknown;
    maxProperties?: unknown;
};

/**
 * Translate an admitted public problem message key with its declared parameter values to plain response wording.
 * Callers retain safe-key/parameter validation and locale selection rather than passing raw exception prose as a key.
 * The callback changes no problem code/status, exposes no private diagnostic and performs no retry or persistence.
 */
export type ProblemMessageTranslator = (messageKey: string, values: unknown) => string;

export interface ContextEvidence {
    context?: string;
    csrf?: string;
    compatibility?: string;
}

export type IdentityReplyOperation = Extract<ApiOperationId, 'loginIdentity' | 'loginGuestIdentity' | 'switchIdentityProfile' | 'logoutIdentity'>;

export type GuestIdentityReplyOperation = Extract<ApiOperationId, 'registerPackingGuest' | 'registerEventGuest' | 'registerDriversGuest'
    | 'registerSurveyGuest' | 'registerActivityGuest' | 'createPermissionLinkClaimGuest'>;

/** Transport comparisons never create or select the server-owned session identity. */
export type FrontendSessionMetadata = Pick<SessionViewContract, 'context' | 'csrfToken'>;

export type ApiProblemCode = ProblemContract['code'];

export type ApiProblemParameters<Code extends ApiProblemCode> = Extract<ProblemContract, {code: Code}>['params'];

export type ApiProblemArguments = {
    [Code in ApiProblemCode]: {} extends ApiProblemParameters<Code>
    ? [code: Code, params?: ApiProblemParameters<Code>]
    : [code: Code, params: ApiProblemParameters<Code>]
}[ApiProblemCode];

/** Api Transport contracts. */

export type ApiParameterGroups = {
    path: object;
    query: object;
    header: object;
};

export type ApiSchemaType = {
    type?: string;
};

export type ApiComparisonContext = {
    context: string;
};

export interface ApiFieldComparisonContext extends ApiComparisonContext {
    fields: Record<string, string>;
}

export type ApiUntrustedComparisonContext = {
    context?: unknown;
    fields?: unknown;
};

/**
 * Normalize one decoded but not yet validated request body at the transport's feature-owned adaptation boundary.
 * Accept and return unknown so generated closed-shape validation still decides whether the result is legal input.
 * Implementations preserve their existing omission/clearing semantics; this signature confers no command authority.
 */
export type ApiBodyNormalizer = (body: unknown) => unknown;

/**
 * Prepare one supplied operation result as an immutable validated/serialized JSON delivery receipt.
 * The callback owns response preparation only; its caller retains the operation/status, transaction and commit boundary.
 * Preparation can reject before that boundary; the signature does not authorize a later projection to reject a committed write.
 */
export type ApiJsonPreparation<Data> = (data: Data) => PreparedApiJsonResponse;

/**
 * Execute an asynchronous operation while giving its owner a callback to capture the typed data being prepared.
 * Return the operation's actual Result promise and preserve native failures; capture is not a second persistence owner.
 * The concrete caller must enforce capture/preparation/commit order, since this signature creates no transaction or retry.
 */
export type ApiCapturedExecution<Data, Result> = (capture: (data: Data) => void) => Promise<Result>;

export type ApiParameterDiagnosticCode = 'required' | 'type' | 'format';

export type ApiOperationId = keyof ApiOperationMap;

/** The operation and status select the only legal wire shape; callers cannot widen them from data. */
export type ApiSuccessStatus<Operation extends ApiOperationId> = Extract<keyof ApiOperationMap[Operation]['responses'],
    200 | 201 | 202 | 204 | 206>;

export type ApiResponseBody<Operation extends ApiOperationId, Status extends ApiSuccessStatus<Operation>> =
    ApiOperationMap[Operation]['responses'][Status] extends {content: infer Content}
    ? Content[keyof Content] : never;

/**
 * Prepare a result from exactly the generated body selected by the caller's declared operation and success status.
 * Permit synchronous or asynchronous preparation while the controller's existing transaction can still reject.
 * Result remains caller-selected delivery evidence; this callback performs no automatic send, commit or command replay.
 */
export type ApiResponsePreparer<Operation extends ApiOperationId, Status extends ApiSuccessStatus<Operation>, Result> =
    (data: ApiResponseBody<Operation, Status>) => Result | Promise<Result>;

/** Validated and serialized before a transaction commits; sending this receipt performs no new projection. */
export interface PreparedApiJsonResponse {
    readonly status: number;
    readonly mediaType: string;
    readonly locale: string;
    readonly context?: string;
    readonly json: string;
}

/** Only caller-selected receipt modes require a command to prepare HTTP bytes. */
export interface PreparedApiCommand<Result> {
    operationResult: Result;
    prepared: PreparedApiJsonResponse | undefined;
}

export interface ApiOperationContract {
    operationId: ApiOperationId;
    method: string;
    path: string;
    parameters: Array<{in: string; name: string; required?: boolean; explode?: boolean; schema: unknown}>;
    parametersValidator: string;
    requestSchema: string | null;
    requestMediaType: 'application/json' | 'multipart/form-data' | null;
    responseSchemas: Record<string, string | null>;
    responseMediaTypes: Record<string, string>;
    successStatuses: number[];
    policy: ApiCommandPolicyContract;
}

export interface ApiProblemContract {code: string; status: number; messageKey: string; paramsSchema: unknown;

    /** Authored compatibility for trusted controller APIError causes only. */
    controllerStatusOverride?: true;
}

export interface ApiContractManifest {sourceHash: string; apiCompatibility: string; operations: ApiOperationContract[]; problems: ApiProblemContract[];}

/**
 * Capture the supplied typed business result while its shared operation can still reject before commit.
 * The owning adapter may validate/serialize that result through its existing preparation path; thrown failures propagate.
 * This synchronous callback does not create a transaction, write a Session or send a response after the business boundary.
 */
export type ApiCommandPreparation<Result> = (result: Result) => void;
