import type {
    FrontendApiProblemsRequestOptionsHeaderCookie, TestHttpResponseDefinition,
} from '../../src/types/TestFrontendTypes';
import type {NextFunction, Request, Response} from 'express';
import {describe, expect, it} from 'vitest';
import {ApiProblem, declaredApiProblem, handleApiProblem} from '../../src/backend/modules/api/problem';
import {requestLocale} from '../../src/backend/modules/lib/http';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {createTranslator} from '../../src/common/localization/translator';
import {APIError} from '../../src/backend/modules/lib/apiError';
import {ExpectedError} from '../../src/backend/modules/lib/expectedError';
import {ValidationError} from '../../src/backend/modules/lib/validationError';
import {frontendIdentityProblemKey} from '../../src/common/lib/frontendIdentity';

/** Only request data used by the pure negotiation/error boundary is present; no application or database starts. */
function request(options: FrontendApiProblemsRequestOptionsHeaderCookie = {}): Request {
    return {
        get: (name: string) => name === 'X-Surveyor-Locale' ? options.header : undefined,
        cookies: {surveyor_locale: options.cookie},
        acceptsLanguages: () => options.languages ?? [],
        ...(options.context ? {apiActor: {context: options.context}} : {}),
    } as unknown as Request;
}

/** Capture the actual middleware response without replacing its translator, classifier or generated validator. */
function respond(error: unknown, req: Request) {
    const result: TestHttpResponseDefinition = {headers: {}};
    const response = {
        status(value: number) { result.status = value; return this; },
        type(value: string) { result.type = value; return this; },
        set(name: string, value: string) { result.headers[name] = value; return this; },
        json(value: unknown) { result.body = value; return this; },
    };
    const next: NextFunction = () => { throw new Error('The API problem must be handled at this boundary'); };
    handleApiProblem(error, req, response as unknown as Response, next);
    return result;
}

describe('API request locale negotiation', () => {
    it('chooses the first supported accepted language instead of falling back on the first unsupported one', () => {
        expect(requestLocale(request({languages: ['fr', 'de']}))).toBe('de');
        expect(requestLocale(request({languages: ['fr', 'de-DE', 'en']}))).toBe('de');
        expect(requestLocale(request({languages: ['en-GB', 'de']}))).toBe('en');
    });

    it('skips invalid and unsupported-script hints without turning them into a different script', () => {
        expect(requestLocale(request({languages: ['invalid locale', 'de-Qaaa', 'de-DE']}))).toBe('de');
        expect(requestLocale(request({languages: ['de-Qaaa', 'en']}))).toBe('en');
        expect(requestLocale(request({languages: ['invalid locale', 'zz-ZZ', '*']}))).toBe('en');
        expect(requestLocale(request())).toBe('en');
    });

    it('preserves explicit header then cookie precedence over accepted-language hints', () => {
        expect(requestLocale(request({header: 'de', cookie: 'en', languages: ['en']}))).toBe('de');
        expect(requestLocale(request({cookie: 'de-DE', languages: ['en']}))).toBe('de');
        expect(requestLocale(request({header: 'invalid locale', cookie: 'de', languages: ['de']}))).toBe('en');
        expect(requestLocale(request({cookie: {locale: 'de'}, languages: ['de']}))).toBe('en');
    });
});

describe('validated API problem output', () => {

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

        // The presentation owner never alters stable status/code or emits private
        // renderer values. German remains catalog-owned rather than raw exception prose.
        expect(german.t(key!)).not.toBe(nativeMessage);
        }
    });

    it('leaves unrelated and future operation/code pairs to their ordinary problem projection', () => {
        expect(frontendIdentityProblemKey('forgot', 'TOKEN_INVALID')).toBeUndefined();
        expect(frontendIdentityProblemKey('login', 'INTERNAL_ERROR')).toBeUndefined();
        expect(frontendIdentityProblemKey('reset', 'FORBIDDEN')).toBeUndefined();
    });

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
