/**
 * Owns the shared browser transport admission/confirmation boundary used by shell and lazy feature APIs.
 * Keep openapi-fetch's generated request surface while validating actual serialized body, URL, declared
 * parameters and policy headers before network side effects; XHR proof uploads reuse the same generated
 * contracts without reading/cloning file bytes. Responses require authored success status/content/shape
 * and current actor evidence before entering a read or confirming a command. Validated Problems alone
 * provide safe diagnostics/identity transitions, and read cancellation plus actor/resource cooldowns
 * remain separate from command uncertainty. No response cache, mirrored schema, automatic command
 * replay or browser-derived server permission is introduced by this transport.
 */


import type {ApiPathMap} from '../../../types/shared/ApiSchemas';
import {ObsoleteRequestError} from './errors';
import {ApiFailure} from './errors';
import {UnconfirmedResponseError} from './errors';
import {InvalidInputError} from './errors';
import type {FrontendDispatchRequestRecord, FrontendDispatchScopeRecord, FrontendDispatchRequestMetadata, FrontendTransportValidator as Validator, FrontendTransportProblem as Problem} from '../../../types/browser/FrontendAppTypes';
import type {FrontendAsyncOperation, FrontendBinaryResourceKind, FrontendContext, FrontendDispatchValidators, FrontendScopeReadPredicate, FrontendUploadProgress, FrontendVoidCallback, FrontendDecodedResponse, FrontendDispatchOptions, FrontendPlainMessageKey, FrontendRead, FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {ApiOperationId} from '../../../types/shared/ApiTypes';


import type {ErrorObject} from 'ajv';
import type {FrontendInputFieldProjector} from '../../../types/browser/FrontendFeedbackTypes';
import type {InputDiagnostic} from '../../../types/shared/InputValidationTypes';
import {isImageMimeType} from '../../../common/lib/fileMedia';
import createClient, {defaultBodySerializer} from 'openapi-fetch';
import {validateProblem} from '../../../../.generated/api/v1/browser/validateProblem.mjs';
import {validateSafeProblemDetails} from '../../../../.generated/api/v1/browser/validateSafeProblemDetails.mjs';
import {validateComparisonToken} from '../../../../.generated/api/v1/browser/validateComparisonToken.mjs';
import {
    apiCompatibility, loadInputValidator, operationInputs, operationPolicies,
} from '../../../../.generated/api/v1/policy.mjs';
import {decodeScalarParameter, fieldDiagnostic, fieldDiagnosticInput} from '../../../common/localization/inputValidation';

const dispatchScope = Symbol('captured request scope');
const dispatchRequest = Symbol('constructed request');

/**
 * Recognize only a validated confirmed ApiFailure rejection with status 401, 403 or 404 as read-authority withdrawal.
 * An arbitrary/proxy/HTML response with the same status is insufficient evidence and keeps ordinary
 * retained-data recovery. The feature still chooses which actual resource/query families retire;
 * this predicate performs no cleanup, identity switch, request or permission calculation itself.
 */
export function isReadDenial(error: unknown): error is ApiFailure {
    return error instanceof ApiFailure && error.confirmedRejection && [401, 403, 404].includes(error.status);
}

/**
 * Recognize a confirmed ordinary client rejection without a server deadline as terminal for automatic read retry.
 * Exclude 429 and server failures; an authored retryAt retains its own policy.
 * Explicit recovery remains possible through normal admission, and this predicate neither schedules
 * a request nor changes a draft/command's confirmed-versus-unknown outcome.
 */
export function isTerminalReadFailure(error: unknown): error is ApiFailure {
    return error instanceof ApiFailure && error.confirmedRejection && error.retryAt === null
        && error.status < 500 && error.status !== 429;
}

/**
 * Convert the generated validator's immediate errors into safe feature-visible InvalidInputError identity.
 * The field projector maps actual paths/row identities or supplies an existing message key; prefer
 * that evidence, retaining a generated structural field only as fallback. Extract safe rule/type/
 * limit metadata and special nonblank identity without exposing schema paths, payloads or raw validator
 * messages. Call before another validator invocation replaces its reusable errors array.
 */
export function generatedInputError(errors: readonly ErrorObject[] | null | undefined,
    field: FrontendInputFieldProjector): InvalidInputError {

    // Prefer feature-specific fields and their actual row/day identities. Keep
    // a generated generic field only as a fallback, without publishing raw paths.
    let fallback: InputDiagnostic | undefined;
    for (const error of errors ?? []) {
        const path = error.keyword === 'required'
            ? error.instancePath + '/' + String(error.params.missingProperty) : error.instancePath;
        const identity = field(path, error);
        if (!identity) {
            const generated = fieldDiagnostic(error);
            if (!fallback && generated) fallback = fieldDiagnosticInput(generated);
            continue;
        }

        // Some features already have clearer task-specific wording (for example
        // the Survey's required recurring choices). Keep that catalog identity.
        if (typeof identity === 'string') return new InvalidInputError(undefined, identity);
        const limit = typeof error.params.limit === 'number' ? error.params.limit : undefined;
        const type = typeof error.params.type === 'string' ? error.params.type
            : Array.isArray(error.params.type) && error.params.type.includes('integer') ? 'integer' : undefined;
        const rule = error.keyword === 'pattern' && error.params.pattern === '\\S' ? 'nonBlank' : error.keyword;
        return new InvalidInputError(undefined, undefined, {field: identity, rule, limit, type});
    }
    return new InvalidInputError(undefined, undefined, fallback);
}

/**
 * Encode the feature-selected metadata object and exact optional File into the existing multipart envelope.
 * Omit null metadata/file, serialize metadata only into data and use the supplied image/proof part
 * name, defaulting image. Generated feature/transport contracts still decide presence and validity;
 * this serializer clones no bytes, owns no draft and makes no endpoint or upload-admission choice.
 */
export function createMultipartForm(data: object | null, file: File | null, binaryPart: FrontendBinaryResourceKind = 'image'): FormData {
    const form = new FormData();

    // Header-only operations omit metadata. Each feature retains its generated
    // required/optional file contract; this owner preserves the selected bytes
    // under the declared part without creating another draft or upload policy.
    if (data !== null) form.append('data', JSON.stringify(data));
    if (file !== null) form.append(binaryPart, file);
    return form;
}

/**
 * Provide one runtime request/response boundary around the generated API client for an application or SSR request.
 * Retain only scoped read deadlines and constructor callbacks for currentness/identity loss/read
 * admission. Generated contracts validate serialized input and decoded output; feature APIs own
 * actual operations and field-specific diagnostics. Binary/proof paths reuse the same boundaries
 * without creating a response cache, second schema or automatic mutation replay mechanism.
 */
export class FrontendTransport {
    readonly client;
    private nextAllowedRead = new Map<string, number>();

    /**
     * Create the generated client with supplied fetch and actor/currentness/identity-loss/read-admission callbacks.
     * Capture each original serialized Request before caller middleware, then proxy only HTTP dispatch
     * methods through prepareDispatch without changing other members or serializers. The base uses
     * the current origin or SSR localhost fallback; no request or actor transition occurs merely
     * by constructing this application-local transport.
     */
    constructor(protected isCurrent: FrontendContext['isCurrent'],
        protected identityLost: FrontendVoidCallback, requestFetch: typeof fetch = globalThis.fetch,
        private mayRead?: FrontendScopeReadPredicate) {
        const client = createClient<ApiPathMap>({baseUrl: `${globalThis.location?.origin ?? 'http://localhost'}/api/v1`, fetch: requestFetch});
        const transport = this;

        // Capture the original serialized Request before caller middleware runs.
        // Its per-dispatch marker never enters headers, URLs or retained state.
        client.use({

        /**
         * Record the generated client's original serialized Request into this dispatch's private capture marker when supplied.
         * Run before caller middleware so the final admission hook can reject a replacement Request
         * without consuming its body stream. The symbol marker stays in local params and is never
         * serialized into HTTP headers, URLs or a retained authority store.
         */
        onRequest({request, params}) {
                const capture = (params as FrontendDispatchRequestRecord<typeof dispatchRequest>)[dispatchRequest];
                if (capture) capture.request = request;
            }});

        // Binding happens when a method is read, without loading a feature or
        // replacing the generated client's request/serialization implementation.
        this.client = new Proxy(client, {

            /**
             * Intercept only generated HTTP methods or generic request access on the client proxy.
             * Preserve all other members with Reflect.get; dispatch wrappers retain the original target/
             * method and route untouched payload options through shared admission. Accessing the property
             * does not load a feature, execute HTTP or create a second serialization implementation.
             */
            get(target, name, receiver) {
                const method = Reflect.get(target, name, receiver);
                if (typeof name !== 'string' || typeof method !== 'function'
                    || !['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD', 'TRACE', 'request'].includes(name)) return method;

                // Generic request has a separate method argument; both surfaces
                // delegate their untouched payload through one admission path.

                /**
                 * Normalize this captured generated client's HTTP method/path argument positions and await shared pre-dispatch admission.
                 * Support both named methods and generic request without changing their payload or original
                 * method receiver. Invoke the actual client once with admitted options; local validation/
                 * cancellation failure stops before fetch and never triggers automatic replay.
                 */
                return async function dispatch(...args: unknown[]) {
                    const generic = name === 'request';
                    const httpMethod = generic ? String(args[0]).toUpperCase() : name;
                    const path = String(args[generic ? 1 : 0]);
                    const options = args[generic ? 2 : 1] as FrontendDispatchOptions | undefined;
                    const guarded = await transport.prepareDispatch(httpMethod, path, options ?? {});
                    return Reflect.apply(method, target, generic ? [args[0], path, guarded] : [path, guarded]);
                };
            },
        });
    }

    /**
     * Admit one actual generated method/path/options tuple before network effects using its authored operation input contract.
     * Reject unknown operations and caller-replaced Request constructors, capture original scope and
     * recheck cancellation/current actor around lazy validator loading. Validate missing/unexpected
     * body presence, wrap the original serializer to inspect exactly its output and append a final
     * request hook after caller middleware. Return options retaining native serialization/file bytes;
     * a changed Request or invalid URL/headers/parameters remains definite local nondelivery.
     */
    private async prepareDispatch(method: string, path: string, options: FrontendDispatchOptions): Promise<FrontendDispatchOptions> {
        const contract = operationInputs.find(input => input.method === method && input.path === path);
        if (!contract) throw new InvalidInputError();

        // A replacement constructor could change bytes after serialization.
        // All application requests use the transport's native Request owner.
        if (Object.hasOwn(options, 'Request')) throw new InvalidInputError();
        const scope = (options.params?.header as FrontendDispatchScopeRecord<typeof dispatchScope> | undefined)?.[dispatchScope];

        /**
         * Fence this dispatch against an aborted optional signal or retired scope captured from the private header symbol.
         * Run before/after lazy validator loading and again at serialization/final request admission.
         * The callback throws ObsoleteRequestError for retired work without publishing server feedback
         * or treating pre-dispatch cancellation as an unknown completed command.
         */
        const check = () => {
            this.checkReadCancellation(options.signal ?? undefined);
            if (scope && !this.isCurrent(scope)) throw new ObsoleteRequestError();
        };
        check();
        const [parameters, body, headers] = await this.loadDispatchValidators(contract, check);
        check();
        if (options.body === undefined && body && !body(undefined)) throw generatedInputError(body.errors, () => undefined);
        if (!body && options.body !== undefined) throw new InvalidInputError();
        const serialize = options.bodySerializer ?? defaultBodySerializer;
        const capture: FrontendDispatchRequestMetadata = {};
        const params = {...options.params, [dispatchRequest]: capture};
        return {...options,
            params,

            /**
             * Invoke the caller's original body serializer after the dispatch currentness fence, then validate that exact output.
             * Preserve its returned JSON text or original FormData object unchanged for the generated client.
             * Validation reads metadata/presence only and never clones file bytes or replaces the caller's
             * wire serialization with a second implementation.
             */
            bodySerializer: (value, headers) => {
                check();
                const serialized = serialize(value, headers);
                this.validateSerializedBody(contract, serialized, body);
                return serialized;
            },
            middleware: [...(options.middleware ?? []), {

            /**
             * Perform final cancellation/scope and serialized parameter/header validation after caller middleware.
             * Require the same original Request object captured by the client-wide hook, rejecting replacement
             * without rereading a stream or uploaded proof. This hook runs before fetch side effects and
             * returns no fabricated server rejection or resource permission.
             */
            onRequest: ({request}) => {
                    check();

                    // Request bodies are streams. Require the original serializer's
                    // object rather than clone/read uploaded proof bytes to revalidate.
                    if (capture.request !== request) throw new InvalidInputError();
                    this.validateDispatchParameters(contract, request, parameters, headers);
                }}],
        };
    }

    /**
     * Load this operation's generated parameter, optional body and policy-header validators under repeated currentness checks.
     * Fetch and XHR use the same lazy contracts. A failed chunk load becomes a safe local loadFailed
     * InvalidInputError only after cancellation/actor retirement gets priority; no network command
     * has dispatched, so the existing draft can remain editable without unknown-delivery replay.
     */
    private async loadDispatchValidators(contract: typeof operationInputs[number], check: FrontendVoidCallback): Promise<FrontendDispatchValidators<Awaited<ReturnType<typeof loadInputValidator>>>> {
        check();
        try {
            const validators = await Promise.all([loadInputValidator(contract.parametersValidator),
            contract.bodyValidator ? loadInputValidator(contract.bodyValidator) : Promise.resolve(null),
            loadInputValidator(contract.headersValidator)]);
            check();
            return validators;
        } catch {

            // A retired chunk has not dispatched a command. Keep its draft and
            // report a definite local failure, with obsolete scope taking priority.
            check();
            throw new InvalidInputError(undefined, 'state.loadFailed');
        }
    }

    /**
     * Validate the original serialized body against this operation's generated body schema without modifying it.
     * For multipart require FormData, reject repeated parts/string stand-ins for binary parts and
     * project only filenames plus parsed data JSON using own-property-safe containers. For JSON
     * require serialized text and parse its exact omitted-undefined output. Malformed/closed-schema
     * input throws a safe local diagnostic before network dispatch; selected bytes are never read or cloned.
     */
    private validateSerializedBody(contract: typeof operationInputs[number], serialized: unknown,
        validate: Awaited<ReturnType<typeof loadInputValidator>> | null): void {
        if (!validate) return;
        let value: unknown;
        if (contract.mediaType === 'multipart/form-data') {
            if (!(serialized instanceof FormData)) throw new InvalidInputError();

            // Project only names and JSON metadata. Repeated parts and claimed
            // filenames cannot stand in for the original binary upload object.
            // Preserve special JavaScript names as submitted own properties so
            // the closed schema can reject every unexpected part consistently.
            const fields: Record<string, unknown> = Object.create(null);
            for (const [name, part] of serialized.entries()) {
                if (Object.hasOwn(fields, name)) throw new InvalidInputError();
                if (contract.binaryParts.includes(name) && typeof part === 'string') throw new InvalidInputError();
                if (typeof part !== 'string') fields[name] = part.name;
                else if (name === 'data') {
                    try { fields[name] = JSON.parse(part); } catch { throw new InvalidInputError(); }
                } else fields[name] = part;
            }
            value = fields;
        } else {

            // Validate exactly what the existing JSON serializer will send,
            // including omitted undefined fields, without changing its output.
            if (typeof serialized !== 'string') throw new InvalidInputError();
            try { value = JSON.parse(serialized); } catch { throw new InvalidInputError(); }
        }
        if (!validate(value)) throw generatedInputError(validate.errors, () => undefined);
    }

    /**
     * Validate the constructed Request's exact same-origin method/API path, declared path/query/header scalars and policy headers.
     * Match the concrete route before URI decoding, preserve repeated query occurrences for scalar
     * rejection and retain unknown names for the closed generated schema. Use null-prototype containers
     * for arbitrary submitted keys and shared scalar syntax decoding before validation. Policy-header
     * shape grants no authority, and actual conditional Event header semantics remain authored separately.
     */
    private validateDispatchParameters(contract: typeof operationInputs[number], request: Request,
        validate: Awaited<ReturnType<typeof loadInputValidator>>,
        validateHeaders: Awaited<ReturnType<typeof loadInputValidator>>): void {
        const url = new URL(request.url);
        const origin = globalThis.location?.origin ?? 'http://localhost';
        if (url.origin !== origin || request.method !== contract.method || !url.pathname.startsWith('/api/v1/')) throw new InvalidInputError();

        // Submitted query names remain ordinary data keys, including names
        // which have inherited setters on a normal JavaScript object.
        const value: Record<string, Record<string, unknown>> = {
            path: Object.create(null), query: Object.create(null), header: Object.create(null),
        };

        // Select the exact route before decoding its path/query occurrences;
        // repeated query values retain their multiplicity for scalar rejection.
        const names: string[] = [];
        const pattern = contract.path.split(/(\{[^{}]+\})/u).map(part => part.startsWith('{')
            ? (names.push(part.slice(1, -1)), '([^/]+)') : part.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('');
        const match = new RegExp('^/api/v1' + pattern + '$', 'u').exec(url.pathname);
        if (!match) throw new InvalidInputError();
        for (const [index, name] of names.entries()) {
            try { value.path![name] = decodeURIComponent(match[index + 1]!); } catch { throw new InvalidInputError(); }
        }
        for (const name of new Set(url.searchParams.keys())) {
            const values = url.searchParams.getAll(name);
            value.query![name] = values.length === 1 ? values[0] : values;
        }
        for (const parameter of contract.parameters) {

            // Header lookup is case-insensitive. Ordinary parameters use the
            // same scalar syntax decoder as the backend before schema checks.
            if (parameter.in === 'header' && request.headers.has(parameter.name)) value.header![parameter.name] = request.headers.get(parameter.name);
            const raw = value[parameter.in]![parameter.name];
            if (raw === undefined) continue;
            const decoded = decodeScalarParameter(raw, parameter.type);
            if (!decoded.valid) throw generatedInputError([{instancePath: '/' + parameter.in + '/' + parameter.name,
                schemaPath: '', keyword: 'type', params: {type: parameter.type}}], () => undefined);
            value[parameter.in]![parameter.name] = decoded.value;
        }
        if (!validate(value)) throw generatedInputError(validate.errors, () => undefined);

        // Structural policy-header validation grants no authority. Conditional
        // Event headers retain their authored optional/unbounded string shape.
        const policy = Object.fromEntries(contract.policyHeaders.filter(name => request.headers.has(name))
            .map(name => [name, request.headers.get(name)]));
        if (!validateHeaders(policy)) throw generatedInputError(validateHeaders.errors, () => undefined);
    }

    /**
     * Build locale/API compatibility plus a complete captured context/CSRF pair and optional conditional read ETag.
     * Reject a malformed half-pair locally; a sessionless scope carries neither fabricated identity
     * header. An enumerable private symbol preserves captured scope through feature spreads without
     * entering HTTP serialization. The server selects actual Session authority, and these headers
     * never turn a browser capture or comparison token into a permission grant.
     */
    headers(scope: FrontendRequestScope, etag?: string | null) {

        // Bootstrap validates this pair together. Reject a malformed internal
        // caller too, rather than submit half a stored session's evidence.
        if ((scope.context === null) !== (scope.csrfToken === null)) throw new InvalidInputError(undefined, 'state.sessionChanged');
        return {

            // Enumerable symbols survive feature header spreads while the HTTP
            // serializer only emits string names. This capture is never authority.
            [dispatchScope]: scope,
            ...(scope.context !== null ? {'X-Surveyor-Context': scope.context, 'X-CSRF-Token': scope.csrfToken!} : {}),
            'X-Surveyor-Locale': scope.locale,
            'X-Surveyor-Api-Compatibility': apiCompatibility,
            ...(etag ? {'If-None-Match': etag} : {}),
        };
    }

    /**
     * Validate a response against the optional captured actor and, when requested, locale before interpreting its body/error.
     * Retired local scope throws obsolete; an explicit foreign context triggers identityLost then
     * throws obsolete. Successful/304 stored-actor responses require a positive context header or
     * remain unconfirmed, while sessionless responses may deliberately omit it. No absent/unknown
     * error header is treated as proof of a replacement actor.
     */
    checkScope(response: Response, scope?: FrontendRequestScope, checkLocale = false): void {
        if (!scope) return;
        if (!this.isCurrent(scope, checkLocale)) throw new ObsoleteRequestError();
        const admitted = response.headers.get('X-Surveyor-Context');
        if (admitted && admitted !== scope.context) {
            this.identityLost();
            throw new ObsoleteRequestError();
        }

        // A sessionless response deliberately has no context header. An existing
        // stored scope still needs positive confirmation before a successful body
        // or conditional snapshot can enter its actor's cache.
        if (scope.context !== null && !admitted && (response.ok || response.status === 304)) throw new UnconfirmedResponseError();
    }

    /**
     * Reject a non-success response only after captured actor/locale checks, admitting safe body evidence by generated schema and matching status.
     * Known identity-loss Problem codes invoke the context callback; future/malformed codes gain no
     * identity-transition behavior. Parse Retry-After integer seconds or HTTP date into a finite
     * millisecond delay and throw ApiFailure retaining validated Problem/safe future detail only.
     * HTTP status or arbitrary network/HTML text alone never proves a rejected write.
     */
    reject(response: Response, error: unknown, scope?: FrontendRequestScope, checkLocale = false): never {
        this.checkScope(response, scope, checkLocale);
        const problem = validateProblem(error) && error.status === response.status ? error : null;
        const validatedDetails = validateSafeProblemDetails(error) && error.status === response.status;
        const detail = validatedDetails ? error.detail : undefined;

        // Known codes own identity transitions. A malformed or future error may
        // describe a rejection, but it cannot expire an otherwise current actor.
        if (problem?.code === 'AUTH_REQUIRED' || problem?.code === 'SESSION_CONTEXT_CHANGED') this.identityLost();
        const rawDelay = response.headers.get('Retry-After');
        const parsedDelay = rawDelay && /^\d+$/u.test(rawDelay) ? Number(rawDelay) * 1000
            : rawDelay ? Math.max(0, Date.parse(rawDelay) - Date.now()) : null;
        throw new ApiFailure(response.status, problem, Number.isFinite(parsedDelay) ? parsedDelay : null,
            detail, validatedDetails);
    }

    /**
     * Admit one decoded response against an authored operation, generated validator and optional captured scope/previous envelope.
     * Check cancellation first; 304 reuses only an explicitly supplied previous envelope after positive
     * scope checks. Reject HTTP failure through the shared safe boundary, and require declared nonempty
     * JSON success status/content/shape before returning data/ETag. Malformed, redirected or empty success
     * throws unconfirmed delivery rather than confirming a command or inventing a fresh read receipt.
     */
    read<T>(operationId: ApiOperationId, result: FrontendDecodedResponse, validate: Validator<T>,
        scope?: FrontendRequestScope, previous?: FrontendRead<T>, checkLocale = false): FrontendRead<T> {
        const {response, data, error, signal} = result;

        // A transport adapter can finish headers/body decoding after cancellation.
        // Retire that read before any success, identity change or error policy is
        // published outside the query cache; actor scope alone does not retire a
        // same-actor read canceled by typing, disclosure or explicit replacement.
        this.checkReadCancellation(signal);

        // A conditional read has no error body. Its retained snapshot still requires
        // positive actor confirmation before it can bypass ordinary success validation.
        if (response.status === 304 && previous) {
            this.checkScope(response, scope, checkLocale);
            return previous;
        }
        if (!response.ok) this.reject(response, error, scope, checkLocale);
        this.checkScope(response, scope, checkLocale);

        // A 204 is a valid empty HTTP response, but no frontend read/write declares an empty success body.
        // Never turn that absence (or redirected login HTML) into a successful typed command.
        if (!operationPolicies[operationId].successStatuses.includes(response.status) || response.status === 204
            || !response.headers.get('content-type')?.includes('application/json') || !validate(data)) {
            throw new UnconfirmedResponseError();
        }
        return {data, etag: response.headers.get('ETag')};
    }

    /**
     * Compose a feature-selected decoded request with the shared scoped read deadline and generated response decoder.
     * The caller supplies actual endpoint/header/query, cooldown resource key, optional AbortSignal,
     * previous conditional envelope and strict-locale choice. Return an admitted envelope or propagate
     * failure; this method caches no payload, schedules no delayed GET and dispatches no command replay.
     */
    async readJson<T>(resource: string, scope: FrontendRequestScope | undefined,
        request: FrontendAsyncOperation<FrontendDecodedResponse>,
        operationId: ApiOperationId, validate: Validator<T>, signal?: AbortSignal,
        previous?: FrontendRead<T>, checkLocale = false): Promise<FrontendRead<T>> {
        const transport = this;

        // Admission runs before the supplied request. Delivery still passes through
        // the same cancellation, actor, conditional-read and generated-shape checks.
        return this.allowedRead(resource, scope, readResponse, signal);

        /**
         * Await this feature's actual decoded request once, then attach the supplied cancellation signal before shared response admission.
         * Pass the exact operation validator, captured scope and optional previous envelope/locale rule.
         * A transport may finish decoding after abort, so read performs cancellation before publication;
         * this adapter neither retries the request nor trusts decoded data before generated validation.
         */
        async function readResponse(): Promise<FrontendRead<T>> {
            const response = await request();
            return transport.read(operationId, {...response, signal}, validate, scope, previous, checkLocale);
        }
    }

    /**
     * Run a feature-selected binary header request through the same scoped read admission/deadline owner as JSON.
     * Pass actual decoded delivery to headerImage with captured scope and optional signal.
     * The feature retains endpoint/resource key and image existence semantics; this method owns
     * no browser object URL, payload cache, extra actor or independent Retry-After clock.
     */
    async readHeaderImage(resource: string, scope: FrontendRequestScope,
        request: FrontendAsyncOperation<FrontendDecodedResponse>,
        signal?: AbortSignal): Promise<Blob> {
        const transport = this;

        // The feature selects its authorized endpoint. Binary success and failure
        // keep the established headerImage boundary after that single dispatch.
        return this.allowedRead(resource, scope, readImage, signal);

        /**
         * Await this selected binary request once and delegate Blob/status/type/actor admission to headerImage.
         * The surrounding allowedRead enforces dispatch barriers and shared deadline before execution.
         * Return the original admitted Blob without cloning bytes or constructing an object URL;
         * optional image presentation and silent recovery remain with the mounted image owner.
         */
        async function readImage(): Promise<Blob> {
            return transport.headerImage(await request(), scope, signal);
        }
    }

    /**
     * Send one feature-selected multipart proof operation with native XHR transfer progress and generated shared admission.
     * Require current scope, a safe relative destination and the actual POST multipart contract;
     * validate metadata/URL/headers before constructing the three-minute transfer. Keep native multipart
     * boundaries/file bytes, then reconstruct status/headers/parsed body for ordinary read validation.
     * Transfer end alone is not persistence confirmation; network/timeout/abort or unusable response
     * remains uncertain, and the feature retains exact input/review rather than automatic upload replay.
     */
    async uploadJson<T>(operationId: ApiOperationId, path: string, form: FormData, validate: Validator<T>,
        scope: FrontendRequestScope, progress: FrontendUploadProgress): Promise<T> {
        if (!this.isCurrent(scope)) throw new ObsoleteRequestError();
        if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\'))
            throw new InvalidInputError(undefined, 'state.uploadDestinationInvalid');
        const headers = this.headers(scope);

        // XHR bypasses the generated fetch client, so admit its same multipart
        // envelope and concrete URL before constructing the transfer object.
        const contract = operationInputs.find(input => input.operationId === operationId && input.method === 'POST');
        if (!contract || contract.mediaType !== 'multipart/form-data' || !contract.bodyValidator) throw new InvalidInputError();
        const [parameters, bodyValidator, headerValidator] = await this.loadDispatchValidators(contract, () => {
            if (!this.isCurrent(scope)) throw new ObsoleteRequestError();
        });
        this.validateSerializedBody(contract, form, bodyValidator);
        this.validateDispatchParameters(contract, new Request(`${globalThis.location?.origin ?? 'http://localhost'}/api/v1${path}`,
            {method: 'POST', headers: Object.fromEntries(Object.entries(headers))}), parameters, headerValidator);

        // XHR supplies upload progress which fetch does not expose. Do not set
        // Content-Type: the browser must retain its multipart boundary and bytes.
        const request = new XMLHttpRequest();
        request.open('POST', '/api/v1' + path);
        request.timeout = 180000;
        for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);

        await new Promise<void>(

            /**
             * Install this single XHR's byte/completion/failure callbacks and send the exact original form once.
             * Resolve only HTTP transfer delivery; network/timeout/abort rejects unconfirmed evidence, while
             * a synchronous send throw also rejects without proving server rejection. Response status/body/
             * actor confirmation remains the separate shared read boundary after this Promise settles.
             */
            function send(resolve, reject) {
                request.upload.onprogress = reportProgress;
                request.upload.onload = uploaded;
                request.onload = completed;
                request.onerror = uncertain;
                request.ontimeout = uncertain;
                request.onabort = uncertain;

                /**
                 * Forward loaded bytes and measurable total, otherwise null, from this upload's ProgressEvent.
                 * The feature owns displayed progress and still awaits generated application confirmation.
                 * No byte count changes command outcome, releases the selected proof or schedules another upload.
                 */
                function reportProgress(event: ProgressEvent): void {
                    progress(event.loaded, event.lengthComputable ? event.total : null);
                }

                /**
                 * Report transfer-end evidence with loaded/measurable-total and explicit complete true.
                 * The browser may not expose total bytes, so completion is separate from a numeric percentage.
                 * This marks bytes delivered to the transport only; it cannot confirm server validation/save,
                 * clear a draft or enable replay before the application response is admitted.
                 */
                function uploaded(event: ProgressEvent): void {
                    progress(event.loaded, event.lengthComputable ? event.total : null, true);
                }

                /**
                 * Resolve this upload's delivery Promise after the XHR load event.
                 * HTTP status, content, generated response shape and actor binding are checked afterward.
                 * Resolving transport delivery alone therefore confirms no invoice or mutation and never
                 * releases the feature's exact input/unknown-result protection by itself.
                 */
                function completed(): void { resolve(); }

                /**
                 * Reject this upload delivery on network error, timeout or abort with UnconfirmedResponseError.
                 * No usable HTTP confirmation exists for those events, so neither rejection nor successful
                 * persistence is inferred. The existing command owner retains input and deliberate review;
                 * this callback performs no retry or upload cancellation of another request.
                 */
                function uncertain(): void { reject(new UnconfirmedResponseError()); }

                // A synchronous send failure still cannot establish server rejection.
                request.send(form);
            });

        // Reconstruct the ordinary response boundary without trusting XHR's body.
        // HTML redirects, malformed JSON and foreign context cannot confirm a write.
        const responseHeaders = new Headers();
        for (const line of request.getAllResponseHeaders().trim().split(/[\r\n]+/u)) {
            const separator = line.indexOf(':');
            if (separator > 0) responseHeaders.append(line.slice(0, separator), line.slice(separator + 1).trim());
        }
        if (request.status < 200) throw new UnconfirmedResponseError();
        const response = new Response(request.responseText || null, {status: request.status, headers: responseHeaders});
        let body: unknown;
        try { body = JSON.parse(request.responseText); } catch { /* Existing read/reject owns malformed delivery. */ }
        return this.read(operationId, {response, ...(response.ok ? {data: body} : {error: body})}, validate, scope).data;
    }

    /**
     * Admit a decoded optional image only after read cancellation, HTTP failure and captured-scope checks.
     * Require status 200 and an actual Blob with an existing allowed image MIME or octet-stream type.
     * HTML/redirected/malformed success remains unconfirmed; return the original Blob without
     * copying bytes or owning its browser URL, read clock or feature permission decision.
     */
    headerImage(result: FrontendDecodedResponse, scope: FrontendRequestScope,
        signal?: AbortSignal): Blob {

        // Cancel before classifying errors so an obsolete response cannot publish
        // identity loss or a Retry-After lease into a newer image visit.
        this.checkReadCancellation(signal);
        if (!result.response.ok) this.reject(result.response, result.error, scope);
        this.checkScope(result.response, scope);

        // Preserve the existing image boundary, including octet-stream delivery.
        // HTML redirects and malformed success remain unconfirmed responses.
        if (result.response.status !== 200 || !(result.data instanceof Blob)
            || (result.data.type !== 'application/octet-stream' && !isImageMimeType(result.data.type)))
            throw new UnconfirmedResponseError();
        return result.data;
    }

    /**
     * Require the metadata read's ETag to satisfy the generated comparison-token bound and opaque nonempty strong quoted syntax.
     * Missing, malformed, weak or oversized evidence throws UnconfirmedResponseError before an
     * editor can become writable. The browser never decodes the token into authority or updates
     * a draft baseline here; features retain resource/actor scope and explicit adoption/review rules.
     */
    requireComparison(etag: string | null | undefined): asserts etag is string {

        // Missing, malformed and oversized evidence cannot make a form writable.
        if (!validateComparisonToken(etag) || typeof etag !== 'string' || !/^"[^"\r\n]+"$/u.test(etag))
            throw new UnconfirmedResponseError();
    }

    /**
     * Execute the supplied read once only after optional cancellation, captured actor/read admission and shared resource deadline.
     * Key deadlines by actor context/epoch plus the caller's resource identity, expiring old entries
     * without storing a payload. A live deadline throws 429 ApiFailure immediately rather than
     * queuing work. Recheck abort after settlement and retain a current ApiFailure's server retryAt
     * only; obsolete failures cannot impose a cooldown on a replacement visit/actor, and no command is replayed.
     */
    async allowedRead<T>(resource: string, scope: FrontendRequestScope | undefined, operation: FrontendAsyncOperation<T>,
        signal?: AbortSignal): Promise<T> {
        this.checkReadCancellation(signal);

        // Observer enabled state cannot protect explicit refetches or image reads.
        // Enforce the same session dispatch barrier here without expiring admitted commands.
        if (scope && (!this.isCurrent(scope) || this.mayRead?.(scope) === false)) throw new ObsoleteRequestError();
        const key = scope ? `${scope.context}:${scope.epoch}:${resource}` : resource;
        const now = Date.now();
        for (const [stored, deadline] of this.nextAllowedRead) if (deadline <= now) this.nextAllowedRead.delete(stored);
        const deadline = this.nextAllowedRead.get(key);
        if (deadline && deadline > now) throw new ApiFailure(429, null, deadline - now);
        try {
            const result = await operation();
            this.checkReadCancellation(signal);
            return result;
        } catch (failure) {

            // Cancellation can also occur between decoding and this promise's
            // rejection continuation. An obsolete failure owns no retry lease.
            this.checkReadCancellation(signal);
            if (failure instanceof ApiFailure && failure.retryAt !== null && (!scope || this.isCurrent(scope))) {
                this.nextAllowedRead.set(key, failure.retryAt);
            }
            throw failure;
        }
    }

    /**
     * Throw ObsoleteRequestError when the supplied optional read signal has already aborted.
     * Apply before body/error/identity publication and after asynchronous read settlement, keeping
     * same-actor cancelled visits distinct from ordinary failures. Commands omit this read-disposal
     * signal and retain their own confirmed-versus-unknown lifetime instead of losing admitted work.
     */
    private checkReadCancellation(signal?: AbortSignal): void {
        if (signal?.aborted) throw new ObsoleteRequestError();
    }

}
