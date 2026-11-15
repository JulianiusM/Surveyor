/**
 * Exercises actual API locale negotiation, trusted native-error classification and generated public problem responses.
 * Minimal Express-shaped inputs and a capturing response expose header/cookie/language precedence, operation-specific
 * identity wording and admitted actor-context headers.
 * English/German results must retain finite machine status/code/parameters while withholding private prose, submitted
 * values and malformed runtime fields.
 * The suite uses real translators/classifiers/validators without a socket, application initializer or datasource;
 * response observation does not replace production projection.
 */

import type {FrontendApiProblemsRequestOptionsHeaderCookie, TestHttpResponseDefinition} from '../../src/types/tests/TestFrontendTypes';
import type {NextFunction, Request, Response} from 'express';
import {describe, expect, it} from 'vitest';
import {ApiProblem} from '../../src/backend/modules/api/errors';
import {declaredApiProblem, handleApiProblem} from '../../src/backend/modules/api/problem';
import {requestLocale} from '../../src/backend/modules/lib/transport/http';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {createTranslator} from '../../src/common/localization/translator';
import {APIError} from '../../src/backend/modules/lib/errors';
import {ExpectedError} from '../../src/backend/modules/lib/errors';
import {ValidationError} from '../../src/backend/modules/lib/errors';
import {frontendIdentityProblemKey} from '../../src/common/lib/frontendIdentity';

/**
 * Build only the Express request fields read by locale negotiation and public problem delivery.
 * Options supply explicit locale header/cookie/language hints and optional admitted actor-context evidence; absent
 * fields remain absent.
 * The cast creates no real HTTP request, authenticated Session or captured-actor admission.
 */
function request(options: FrontendApiProblemsRequestOptionsHeaderCookie = {}): Request {
    return {

        /**
         * Expose only the supplied explicit Surveyor locale header under its exact expected name.
         * Other header requests return undefined so production locale negotiation observes no invented request
         * metadata.
         * This fixture does not perform HTTP header parsing or translate a locale on the caller's behalf.
         */
        get: (name: string) => name === 'X-Surveyor-Locale' ? options.header : undefined,
        cookies: {surveyor_locale: options.cookie},

        /**
         * Return the supplied accepted-language sequence, or an empty list when it is absent.
         * Keep its original ordering and values so the production negotiator chooses supported languages and fallback.
         * The callback neither sanitizes malformed hints nor supplies an independent locale resolver.
         */
        acceptsLanguages: () => options.languages ?? [],
        ...(options.context ? {apiActor: {context: options.context}} : {}),
    } as unknown as Request;
}

/**
 * Invoke the actual API problem middleware for error and req while capturing status, type, headers and JSON body.
 * An unexpected next call fails instead of manufacturing a public response; the real classifier, translator and
 * generated validator own output.
 * Return captured scalar evidence without a socket or datasource, leaving independent privacy and contract assertions
 * to the case.
 */
function respond(error: unknown, req: Request) {
    const result: TestHttpResponseDefinition = {headers: {}};
    const response = {

        /**
         * Retain the status passed by the real response owner and return this fixture for Express-style chaining.
         * The method does not validate the status or write HTTP bytes.
         * Cases independently compare the captured code with the expected public diagnostic.
         */
        status(value: number) { result.status = value; return this; },

        /**
         * Retain the media type selected by the production problem response and preserve chaining.
         * No MIME inference or real header serialization occurs in this fixture.
         * The enclosing case checks the captured value against the intended problem content type.
         */
        type(value: string) { result.type = value; return this; },

        /**
         * Capture one named response header and its exact supplied string value.
         * Preserve the caller's key spelling and response chaining rather than supplying derived locale or context
         * evidence.
         * The production middleware still chooses every public header.
         */
        set(name: string, value: string) { result.headers[name] = value; return this; },

        /**
         * Capture the actual public body object handed to the response's JSON boundary.
         * Return the same fixture for chaining without transforming, validating or serializing the value.
         * Cases run the real generated validator and independent privacy assertions on this captured body.
         */
        json(value: unknown) { result.body = value; return this; },
    };

    /**
     * Fail when the supplied error unexpectedly escapes the API problem middleware.
     * These cases require that boundary to deliver a public response, so delegation cannot count as successful
     * projection.
     * The sentinel supplies no fallback body, translator or classifier result.
     */
    const next: NextFunction = () => { throw new Error('The API problem must be handled at this boundary'); };
    handleApiProblem(error, req, response as unknown as Response, next);
    return result;
}

/** Compare actual request-hint precedence using only the minimal fields locale negotiation reads. */
describe('API request locale negotiation', () => {

    /** Skip unsupported accepted languages while preserving the ordering of later supported regional hints. */
    it('chooses the first supported accepted language instead of falling back on the first unsupported one', () => {
        expect(requestLocale(request({languages: ['fr', 'de']}))).toBe('de');
        expect(requestLocale(request({languages: ['fr', 'de-DE', 'en']}))).toBe('de');
        expect(requestLocale(request({languages: ['en-GB', 'de']}))).toBe('en');
    });

    /**
     * Reject malformed/script-mismatched hints before selecting a later supported language or the English
     * default.
     */
    it('skips invalid and unsupported-script hints without turning them into a different script', () => {
        expect(requestLocale(request({languages: ['invalid locale', 'de-Qaaa', 'de-DE']}))).toBe('de');
        expect(requestLocale(request({languages: ['de-Qaaa', 'en']}))).toBe('en');
        expect(requestLocale(request({languages: ['invalid locale', 'zz-ZZ', '*']}))).toBe('en');
        expect(requestLocale(request())).toBe('en');
    });

    /**
     * Keep present header/cookie hints authoritative even when their invalid value selects the English
     * fallback.
     */
    it('preserves explicit header then cookie precedence over accepted-language hints', () => {
        expect(requestLocale(request({header: 'de', cookie: 'en', languages: ['en']}))).toBe('de');
        expect(requestLocale(request({cookie: 'de-DE', languages: ['en']}))).toBe('de');
        expect(requestLocale(request({header: 'invalid locale', cookie: 'de', languages: ['de']}))).toBe('en');
        expect(requestLocale(request({cookie: {locale: 'de'}, languages: ['de']}))).toBe('en');
    });
});

/** Compare trusted error classification and generated public response projection without an HTTP server. */
describe('validated API problem output', () => {

    /**
     * Compare the explicitly listed native identity messages with operation-specific English/German catalog
     * bindings.
     */
    it('retains every native identity operation/code message binding in both languages', () => {
        const mappings = [
            ['login', 'INVALID_CREDENTIALS', 'Invalid username/email or password'],
            ['login', 'ACCOUNT_INACTIVE', 'User not activated.'],
            ['login', 'ACTIVATION_RESENT', 'User not activated. The activation link has expired. A new one has been sent to your email account.'],
            ['register', 'PASSWORD_MISMATCH', 'Passwords do not match.'],
            ['register', 'USERNAME_TAKEN', 'This username is already taken.'],
            ['reset', 'PASSWORD_MISMATCH', 'Passwords do not match!'],
            ['reset', 'TOKEN_INVALID', 'Invalid or expired token'],
            ['activate', 'TOKEN_INVALID', 'Invalid or expired token'],
            ['login', 'LOCAL_LOGIN_DISABLED', 'Login is not enabled!'],
            ['register', 'LOCAL_LOGIN_DISABLED', 'Login is not enabled!'],
            ['forgot', 'LOCAL_LOGIN_DISABLED', 'Login is not enabled!'],
            ['reset', 'LOCAL_LOGIN_DISABLED', 'Login is not enabled!'],
            ['activate', 'LOCAL_LOGIN_DISABLED', 'Login is not enabled!'],
        ] as const;
        const english = createTranslator('en');
        const german = createTranslator('de');
        for (const [operation, code, nativeMessage] of mappings) {
            const key = frontendIdentityProblemKey(operation, code);
            expect(key).toBeDefined();
            expect(english.t(key!)).toBe(nativeMessage);

            // This mapping chooses catalog wording only. The response cases below
            // separately check public status/code, parameters and private-value omission.
            expect(german.t(key!)).not.toBe(nativeMessage);
        }
    });

    /** Require no identity-specific wording override for the listed unrelated operation/code combinations. */
    it('leaves unrelated and future operation/code pairs to their ordinary problem projection', () => {
        expect(frontendIdentityProblemKey('forgot', 'TOKEN_INVALID')).toBeUndefined();
        expect(frontendIdentityProblemKey('login', 'INTERNAL_ERROR')).toBeUndefined();
        expect(frontendIdentityProblemKey('reset', 'FORBIDDEN')).toBeUndefined();
    });

    /**
     * Project supported native identity error classes into finite public statuses without leaking renderer
     * prose.
     */
    it.each([
        ['INVALID_CREDENTIALS', 401], ['ACCOUNT_INACTIVE', 403], ['ACTIVATION_RESENT', 403],
        ['USERNAME_TAKEN', 409], ['PASSWORD_MISMATCH', 400], ['TOKEN_INVALID', 401],
    ] as const)('preserves controller-owned %s identity distinctions with a localized contract', (code, status) => {
        const error = code === 'TOKEN_INVALID'
            ? new ExpectedError('Private native renderer message', 'error', 401, {}, {cause: code})
            : new ValidationError('users/login', 'Private native renderer message', {}, {cause: code});
        const result = respond(error, request({header: 'de', context: 'old-context'}));
        expect(result.status).toBe(status);
        expect(result.body).toMatchObject({code, status, params: {}});
        expect(contractValidator('Problem')(result.body)).toBe(true);
        expect(JSON.stringify(result.body)).not.toContain('Private native');
        expect(result.headers['X-Surveyor-Context']).toBe('old-context');
    });

    /**
     * Contrast untrusted code-shaped errors with the explicit native classes/statuses admitted by
     * classification.
     */
    it('does not trust an unexpected exception merely because it claims an identity cause', () => {
        for (const error of [new Error('Private details', {cause: 'INVALID_CREDENTIALS'}), new Error('SQL password=private-secret')]) {
            const result = respond(error, request({cookie: 'de'}));
            expect(result.status).toBe(500);
            expect(contractValidator('Problem')(result.body)).toBe(true);
            expect(result.body).toMatchObject({code: 'INTERNAL_ERROR', params: {},
                detail: createTranslator('de').t('api:errors.INTERNAL_ERROR')});
            expect(JSON.stringify(result.body)).not.toMatch(/Private details|private-secret/u);
        }
        for (const error of [
            new Error('Private text', {cause: 'ACTIVITY_FULL'}), {status: 409, cause: 'ACTIVITY_FULL'},
            new APIError('Private text', {}, 400, {cause: 'ACTIVITY_FULL'}),
            new APIError('Private text', {}, 409, {cause: 'FUTURE_ACTIVITY_REASON'}),
            new ValidationError('native', 'PRIVATE_DETAILS', {}, {cause: 'EVENT_FULL'}),
            new Error('PRIVATE_DETAILS', {cause: 'PROFILE_NAME_REQUIRED'}), {cause: 'PROFILE_NAME_REQUIRED', status: 400},
        ]) expect(declaredApiProblem(error)).toBeNull();
        expect(declaredApiProblem(new ValidationError('native', 'PRIVATE_DETAILS', {}, {cause: 'PROFILE_NAME_REQUIRED'})))
            .toMatchObject({code: 'PROFILE_NAME_REQUIRED', status: 400, params: {}});
        const profile = new ExpectedError('Private account/profile details', 'error', 400,
            {accountId: 'private-account'}, {cause: 'PROFILE_SELECTION_INVALID'});
        const response = respond(profile, request({header: 'de'}));
        expect(response.body).toMatchObject({code: 'PROFILE_SELECTION_INVALID', status: 400, params: {}});
        expect(JSON.stringify(response.body)).not.toContain('private-account');
        expect(JSON.stringify(response.body)).not.toContain(profile.message);
    });

    /**
     * Compare valid problem parameters/details and capture localized privacy/context headers from the real
     * responder.
     */
    it('retains a valid localized problem and its admitted context', () => {
        for (const [problem, code, detail, params] of [
            [new ApiProblem('PACKING_ITEM_FULL', {itemId: 'd506d78a-e2d7-4be9-bc95-04d83bbd22ec'}), 'PACKING_ITEM_FULL',
                'This packing item is already fully assigned', {itemId: 'd506d78a-e2d7-4be9-bc95-04d83bbd22ec'}],
            [new ApiProblem('ENTITY_CONTEXT_CHANGED'), 'ENTITY_CONTEXT_CHANGED', 'The linked event changed. Reload and try again.', {}],
        ] as const) {
            const english = respond(problem, request({header: 'en'}));
            expect(english.body).toMatchObject({code, status: 409, messageKey: `api:errors.${code}`, detail, params});
            expect(contractValidator('Problem')(english.body)).toBe(true);
        }
        const result = respond(new ApiProblem('PACKING_ITEM_FULL', {itemId: 'd506d78a-e2d7-4be9-bc95-04d83bbd22ec'}),
            request({languages: ['fr', 'de'], context: 'admitted-context'}));
        expect(result.status).toBe(409);
        expect(result.type).toBe('application/problem+json');
        expect(result.headers).toMatchObject({'Content-Language': 'de', 'X-Surveyor-Context': 'admitted-context',
            'Cache-Control': 'private, no-store'});
        expect(contractValidator('Problem')(result.body)).toBe(true);
        expect(result.body).toMatchObject({code: 'PACKING_ITEM_FULL', status: 409,
            detail: createTranslator('de').t('api:errors.PACKING_ITEM_FULL', {itemId: 'd506d78a-e2d7-4be9-bc95-04d83bbd22ec'})});
    });

    /**
     * Corrupt a constructed problem so translation/schema guards must replace it with one safe internal
     * response.
     */
    it.each([
        {itemId: 'private-invalid-uuid'},
        {itemId: 42, privateNote: 'private-invalid-parameter'},
    ])('replaces malformed problem parameters with a validated localized internal error: %j', params => {
        const problem = new ApiProblem('PACKING_ITEM_FULL', {itemId: 'd506d78a-e2d7-4be9-bc95-04d83bbd22ec'});

        // Simulate a malformed runtime caller after construction. One case reaches Ajv; the other
        // fails the translation argument guard. Both must produce the same safe wire contract.
        Object.defineProperty(problem, 'params', {value: params});
        problem.message = 'Private implementation details';
        problem.fieldErrors = [{pointer: '/private-field', code: 'invalid'}];
        const result = respond(problem, request({header: 'de', context: 'admitted-context'}));
        expect(result.status).toBe(500);
        expect(result.type).toBe('application/problem+json');
        expect(result.headers).toMatchObject({'Content-Language': 'de', 'X-Surveyor-Context': 'admitted-context',
            'Cache-Control': 'private, no-store'});
        expect(contractValidator('Problem')(result.body)).toBe(true);
        expect(result.body).toMatchObject({code: 'INTERNAL_ERROR', status: 500, messageKey: 'api:errors.INTERNAL_ERROR',
            params: {}, requestId: expect.any(String), detail: createTranslator('de').t('api:errors.INTERNAL_ERROR')});
        expect(JSON.stringify(result.body)).not.toMatch(/private|Private/);
        expect(result.body).not.toHaveProperty('fieldErrors');
    });

});
