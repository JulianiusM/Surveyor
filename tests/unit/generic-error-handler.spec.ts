/**
 * Protects independent last-resort HTTP error delivery when native/API/generated projection or localization cannot
 * supply an ordinary response.
 * Controlled Express-shaped outputs capture real status/media type/headers/body while private request/error sentinels
 * must stay out of both public text and logs.
 * Cases distinguish trusted errors, parser/size/encoding failures, untrusted status shapes, owned retry delays and an
 * already-started response delegated to Express.
 * The real handler/catalog remain in use, with spies restored after cases; no socket, renderer, Session, database or
 * asset server is created.
 */

import type {TestHttpResponseDefinition} from '../../src/types/tests/TestFrontendTypes';
import type {NextFunction, Request, Response} from 'express';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {handleGenericError} from '../../src/backend/middleware/genericErrorHandler';
import {APIError} from '../../src/backend/modules/lib/errors';
import {ExpectedError} from '../../src/backend/modules/lib/errors';
import {ValidationError} from '../../src/backend/modules/lib/errors';
import {ApiProblem} from '../../src/backend/modules/api/errors';
import {validatedProblemBody} from '../../src/backend/modules/api/problem';
import * as localization from '../../src/common/localization/translator';

const privateInput = 'private-password-database-and-parser-input';

afterEach(

    /**
     * Restore every spy installed by the current last-resort error case.
     * This retires controlled logging/localization replacements before another case observes the real handler
     * boundary.
     * No application, database or pending HTTP lifecycle exists for this hook to shut down.
     */
    function restoreFailureInjection(): void {
        vi.restoreAllMocks();
    });

/**
 * Build the request/response observation fields needed by the real generic handler, with an explicit headersSent
 * condition.
 * Supply private request sentinels and German locale hints, capture delivery and next calls, and observe console
 * errors without printing the private value.
 * Return these controlled observations for independent assertions; the production handler and translator still choose
 * public output.
 */
function genericErrorFixture(headersSent = false) {

    // Prepare independent output fields and private request sentinels before invoking any real error owner.
    const output: TestHttpResponseDefinition = {headers: {}};
    const req = {method: 'POST', body: {password: privateInput}, originalUrl: `/private?token=${privateInput}`,

        /**
         * Supply the explicit German locale header hint to the production error handler.
         * Return undefined for other requested headers, leaving classification and public wording to production code.
         * This lookup neither exposes the private body sentinel nor chooses a replacement error response.
         */
        get: (name: string) => name === 'X-Surveyor-Locale' ? 'de' : undefined,

        /**
         * Supply the controlled German language preference when production fallback asks for accepted languages.
         * Return a fresh one-entry list without negotiating a locale or replacing the real translator.
         * The enclosing assertions independently inspect the actual fallback wording and private-data boundary.
         */
        acceptsLanguages: () => ['de']} as unknown as Request;

    // Capture only the actual response operations; these methods neither classify nor translate the error.
    const res = {
        headersSent,

        /**
         * Capture the status supplied by the real generic response owner and retain Express chaining.
         * This fixture performs no status classification or actual socket write.
         * Cases independently compare the observed status with the expected trusted-error boundary.
         */
        status(value: number) { output.status = value; return this; },

        /**
         * Capture the exact media type selected by last-resort delivery and return this response fixture.
         * No MIME lookup or HTTP serialization supplies a substitute result.
         * The independent response assertion requires the handler's actual text/plain boundary.
         */
        type(value: string) { output.type = value; return this; },

        /**
         * Capture one named response header and its supplied string without deriving locale, cache or retry values.
         * Retain response chaining for the real handler's normal delivery sequence.
         * Cases inspect the recorded headers independently of the handler's internal classifier.
         */
        set(name: string, value: string) { output.headers[name] = value; return this; },

        /**
         * Capture the body handed to the actual last-resort send boundary and preserve chaining.
         * This method performs no translation, escaping, private-field filtering or serialization.
         * The enclosing tests inspect the production-selected body and observed logs for private sentinels.
         */
        send(value: unknown) { output.body = value; return this; },
    } as unknown as Response;

    // Retain delegation and logging observations without printing the private sentinel.
    const next = vi.fn();
    const logs = vi.spyOn(console, 'error').mockImplementation(() => {});
    return {req, res, next, logs, output};
}

/**
 * Require the supplied capture's expected status, text/plain type, private no-store header and textual body.
 * Independently reject the private sentinel from both public output and recorded logs, and require that successful
 * fallback did not delegate to next.
 * The helper supplies no status classifier or expected wording, which remain separate case-specific assertions.
 */
function expectSafeResponse(fixture: ReturnType<typeof genericErrorFixture>, status: number): void {

    // Require the literal delivery boundary before separately checking sensitive data and delegation.
    expect(fixture.output).toMatchObject({status, type: 'text/plain', headers: {'Cache-Control': 'private, no-store'}});
    expect(typeof fixture.output.body).toBe('string');

    // Neither public output nor logged metadata may contain the independent private sentinel.
    expect(JSON.stringify(fixture.output)).not.toContain(privateInput);
    expect(JSON.stringify(fixture.logs.mock.calls)).not.toContain(privateInput);
    expect(fixture.next).not.toHaveBeenCalled();
}

/**
 * Inspect independent last-resort text delivery with real classification/localization and controlled Express-shaped observations.
 * Cases preserve trusted status/parser categories, private-data exclusion, owned retry metadata and the already-started response path.
 * Broken versioned projection or localization must not require a renderer, database Session or another public error implementation.
 */
describe('independent last-resort HTTP errors', () => {

    /**
     * Attach private message/data and invalid public parameters to one actual INTERNAL_ERROR Problem.
     * First require its real versioned projection to fail, then require the same error to produce a safe generic 500 text response.
     * The body must use actual German internal-error wording and omit the private sentinel from both output and captured logs.
     */
    it('delivers safe text even when the same API error cannot produce its versioned projection', () => {

        // Prepare one genuinely invalid versioned Problem carrying independent private sentinels.
        const fixture = genericErrorFixture();
        const error = new ApiProblem('INTERNAL_ERROR');
        Object.assign(error, {message: privateInput, data: {password: privateInput}, params: {unexpected: privateInput}});

        // This is a genuinely broken generated projection. Last-resort delivery
        // must remain independent of its parameters, schema and serialization.
        expect(() => validatedProblemBody(error, 'de')).toThrow();

        // Deliver that same error through the independent generic boundary after establishing projection failure.
        expect(() => handleGenericError(error, fixture.req, fixture.res, fixture.next as NextFunction)).not.toThrow();

        // Inspect private-safe delivery and actual German wording independently.
        expectSafeResponse(fixture, 500);
        expect(fixture.output.body).toBe(localization.createTranslator('de').t('common.internalError'));
    });

    /**
     * Supply each explicit owned error, parser category, malformed route encoding or untrusted status-shaped Error from the matrix.
     * Require the independently stated status through real generic delivery, safe private text/log capture and no delegation.
     * None of these rows may add Retry-After; the document validation row deliberately retains its historical 500 outcome.
     */
    it.each([
        ['owned forbidden operation', new APIError(privateInput, {password: privateInput}, 403), 403],
        ['expected missing document', new ExpectedError(privateInput, 'error', 404), 404],
        ['document validation failure', new ValidationError('private-template', privateInput, {password: privateInput}), 500],
        ['malformed request body', Object.assign(new SyntaxError(privateInput), {type: 'entity.parse.failed', body: privateInput}), 400],
        ['oversized request body', Object.assign(new Error(privateInput), {type: 'entity.too.large'}), 413],
        ['malformed route encoding', Object.assign(new URIError(privateInput), {status: 400}), 400],
        ['untrusted status-shaped error', Object.assign(new Error(privateInput), {status: 401}), 500],
    ] as const)('preserves the delivery boundary for %s', (_name, error, status) => {

        // Observe the supplied real error/category through a fresh controlled response without replacing classification.
        const fixture = genericErrorFixture();
        handleGenericError(error, fixture.req, fixture.res, fixture.next as NextFunction);

        // Require the independent status/privacy contract and absence of retry metadata for this row.
        expectSafeResponse(fixture, status);
        expect(fixture.output.headers['Retry-After']).toBeUndefined();
    });

    /**
     * Pass an actual APIError with status 503, explicit retryAfter 37 and private diagnostic fields to the generic handler.
     * Require safe 503 text delivery plus the exact Retry-After header string 37.
     * The retry field is selected only through this existing owned-error branch and does not expose the other diagnostic data.
     */
    it('retains an owned temporary-unavailability retry delay without exposing its diagnostic', () => {

        // Supply a trusted 503 error with an explicit retry field alongside private data.
        const fixture = genericErrorFixture();
        handleGenericError(new APIError(privateInput, {retryAfter: 37, password: privateInput}, 503),
            fixture.req, fixture.res, fixture.next as NextFunction);

        // Check safe status/body first, then the exact permitted retry header.
        expectSafeResponse(fixture, 503);
        expect(fixture.output.headers['Retry-After']).toBe('37');
    });

    /**
     * Make the actual translator factory throw once with the private sentinel while delivering an unknown Error.
     * Require generic handling to finish without throwing and retain the safe 500/cache/text boundary.
     * Its body must be the literal last-resort Request failed text, with private input absent from output and logs.
     */
    it('still finishes the response when localization itself fails', () => {

        // Prepare independent output/log observations before injecting one translator failure.
        const fixture = genericErrorFixture();
        vi.spyOn(localization, 'createTranslator').mockImplementationOnce(

            /**
             * Throw the captured private-sentinel Error for the next real translator construction only.
             * The production generic handler must catch this local wording failure and choose its fixed safe text.
             * The case hook restores this spy; no mail, renderer or database failure is simulated.
             */
            () => { throw new Error(privateInput); });

        // Require the real handler to finish and inspect its fixed final fallback text.
        expect(() => handleGenericError(new Error(privateInput), fixture.req, fixture.res, fixture.next as NextFunction)).not.toThrow();
        expectSafeResponse(fixture, 500);
        expect(fixture.output.body).toBe('Request failed');
    });

    /**
     * Mark the controlled response headers as already sent and pass one captured Error to the real generic handler.
     * Require next to receive that exact Error once while the output capture remains its untouched empty-header shape.
     * No fallback body, header or diagnostic log may be added after that early delivery delegation.
     */
    it('passes an already-started delivery failure to Express without writing another response', () => {

        // Use an already-started response and retain the exact error object for identity comparison.
        const fixture = genericErrorFixture(true);
        const error = new Error(privateInput);
        handleGenericError(error, fixture.req, fixture.res, fixture.next as NextFunction);

        // Early delegation must leave response capture and logs untouched.
        expect(fixture.next).toHaveBeenCalledExactlyOnceWith(error);
        expect(fixture.output).toEqual({headers: {}});
        expect(fixture.logs).not.toHaveBeenCalled();
    });
});
