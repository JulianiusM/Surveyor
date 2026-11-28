/**
 * Exercises the real administrator search limiter, generated error classifier, locale projection and Problem validator
 * without an HTTP listener.
 * Minimal request/response fixtures expose shared per-IP admission across resource families, the exhausted limit
 * headers and German public wording.
 * The request carries a deliberately controlled context only to verify delivery metadata; it proves no real Session or
 * actor admission.
 * The actual limiter key is reset before/after the case so its in-memory counter cannot leak into another fixture.
 */

import type {TestHttpResponseDefinition} from '../../src/types/tests/TestFrontendTypes';
import type {NextFunction, Request, Response} from 'express';
import {describe, expect, it} from 'vitest';

import {searchLimiter} from '../../src/backend/middleware/adminApiFactory';
import {classifyApiError, handleApiProblem} from '../../src/backend/modules/api/problem';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {APIError} from '../../src/backend/modules/lib/errors';

/**
 * Build a minimal Express request projection for the supplied IP and full original URL.
 * A local mounted path omits the API prefix; fixed German locale methods and a controlled context let the real
 * limiter/error adapter expose delivery behavior.
 * The fixture creates no HTTP server, authenticated Session or actual captured-actor admission.
 */
function request(ip: string, originalUrl: string): Request {
    return {
        ip, originalUrl, path: '/profiles', method: 'GET', headers: {},
        app: {

            /**
             * Supply the disabled application-setting answer required by this direct middleware fixture.
             * No real Express application or proxy configuration is consulted; actual endpoint/server configuration is
             * outside this unit case.
             */
            get() { return false; }
        },

        /**
         * Return the fixture's explicit German locale only for the matching Surveyor locale header.
         * Other header lookups remain absent, so public wording is selected through the real locale owner without
         * arbitrary request metadata.
         */
        get(name: string) { return name === 'X-Surveyor-Locale' ? 'de' : undefined; },

        /**
         * Supply the German language preference for the fixture's normal language-negotiation fallback.
         * This is controlled request input, not a replacement translator, response formatter or HTTP negotiation
         * integration.
         */
        acceptsLanguages() { return ['de']; },
        apiActor: {context: 'admitted-search-context'},
    } as unknown as Request;
}

/**
 * Capture status, media type, body and normalized headers written by the real limiter/error-response path.
 * The returned Express-shaped methods retain their usual chaining and expose values for assertions without a socket or
 * substituted Problem formatter.
 * This fixture owns response observation only; the production classifier, translator and validator still decide public
 * error content.
 */
function response() {
    const result: TestHttpResponseDefinition = {headers: {}};
    const res = {
        headersSent: false,

        /**
         * Record the status chosen by the production response owner and retain Express-style chaining.
         * The fixture performs no socket write or status validation; cases assert the captured result independently.
         */
        status(code: number) { result.status = code; return this; },

        /**
         * Record the exact media type passed by the real response adapter and return this response fixture.
         * No MIME inference or actual HTTP header serialization occurs in this observation method.
         */
        type(value: string) { result.type = value; return this; },

        /**
         * Capture the body handed to send without transforming or serializing the production value.
         * Return this fixture for response chaining; the case's actual schema validator still decides whether the
         * captured Problem is valid.
         */
        send(value: unknown) { result.body = value; return this; },

        /**
         * Capture the value handed to json without substituting a generated problem or encoding bytes.
         * This preserves the caller's body object for public-field assertions and returns the same response fixture.
         */
        json(value: unknown) { result.body = value; return this; },

        /**
         * Record one named string response header under a lower-case lookup key.
         * This fixture supports the single-header setter used by the actual adapter, retains the supplied value and
         * returns itself for chaining.
         */
        set(name: string, value: string) { result.headers[name.toLowerCase()] = value; return this; },

        /**
         * Record one response-header value while normalizing its lookup key and textual scalar representation.
         * Numbers become strings as expected by header assertions; no actual HTTP output or unrelated response state
         * changes.
         */
        setHeader(name: string, value: string | number) { result.headers[name.toLowerCase()] = String(value); return this; },

        /**
         * Read the captured named response header through case-insensitive lookup.
         * An absent header returns undefined, allowing production limiter/header code to inspect only what it has
         * actually supplied.
         */
        getHeader(name: string) { return result.headers[name.toLowerCase()]; },
    } as unknown as Response;
    return {result, res};
}

/**
 * Inspect the actual shared administrator search limiter and versioned Problem delivery using controlled request/response projections.
 * One fixed IP crosses Drivers and Packing paths to expose the single transport budget, with the real classifier, German wording and generated validator.
 * A controlled context witnesses response metadata only; this group authenticates no stored actor and opens no HTTP listener.
 */
describe('shared versioned administrator search rate limit', () => {

    /**
     * Reset the explicit fixture IP, then send 119 Drivers-shaped calls and one Packing-shaped call through the same real limiter.
     * Require exactly 120 admitted calls with no body, then refuse the next call with a generated-valid German RATE_LIMITED Problem.
     * Inspect the controlled context and exhausted remaining header; the existing finally resets only this same IP key.
     */
    it('shares that budget across entity families and emits a localized validated Problem', async () => {

        // Reset only this fixture IP and retain separate original feature URLs before observing the real limiter.
        const ip = '198.51.100.31';
        await searchLimiter.resetKey(ip);
        const anotherFamily = request(ip, '/api/v1/drivers-lists/selected/profiles?q=Example');
        const versioned = request(ip, '/api/v1/packing-lists/selected/profiles?q=Example');
        const {result, res} = response();
        let admitted = 0;
        const next: NextFunction =

            /**
             * Receive actual limiter admission or rejection through the middleware next callback.
             * Count only admitted calls; route a real error through the actual API Problem handler with the controlled
             * request/response.
             * The surrounding case inspects real shared-budget exhaustion and localized output instead of constructing a
             * replacement limiter verdict.
             */
            function handleSearchOutcome(error) {
                if (error) handleApiProblem(error, versioned, res, next);
                else admitted += 1;
            };

        // Keep shared-budget execution and every assertion inside the existing exact-IP cleanup finally.
        try {

            // Consume the common budget across both feature families and admit the exact final allowed call.
            for (let index = 0; index < 119; index += 1) await searchLimiter(anotherFamily, res, next);
            await searchLimiter(versioned, res, next);
            expect(admitted).toBe(120);
            expect(result.body).toBeUndefined();

            // The next same-IP call must be refused without incrementing admission.
            await searchLimiter(versioned, res, next);
            expect(admitted).toBe(120);
            expect(result.status).toBe(429);
            expect(result.type).toBe('application/problem+json');
            expect(result.body).toMatchObject({code: 'RATE_LIMITED', status: 429, params: {},
                messageKey: 'api:errors.RATE_LIMITED', detail: 'Zu viele Anfragen. Versuche es später erneut.'});

            // Validate the actual public Problem before inspecting captured context and exhausted-budget metadata.
            expect(contractValidator('Problem')(result.body)).toBe(true);
            expect(result.headers['x-surveyor-context']).toBe('admitted-search-context');
            expect(result.headers['ratelimit-remaining']).toBe('0');
        } finally {

            // Reset only the explicit IP key after success or assertion failure.
            await searchLimiter.resetKey(ip);
        }
    });

    /**
     * Compare an actual APIError carrying status 429 with an untrusted plain status-shaped object.
     * Require RATE_LIMITED/429 only for the owned error and INTERNAL_ERROR/500 for the arbitrary object.
     * This pure classifier check neither consumes the shared limiter budget nor admits an authenticated search.
     */
    it('classifies only recognized 429 error types', () => {
        expect(classifyApiError(new APIError('Private limiter details', {}, 429))).toMatchObject({code: 'RATE_LIMITED', status: 429});
        expect(classifyApiError({status: 429, message: 'Untrusted shape'})).toMatchObject({code: 'INTERNAL_ERROR', status: 500});
    });
});
