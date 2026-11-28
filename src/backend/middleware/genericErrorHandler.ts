/**
 * Owns the application's final independent plain-text HTTP error delivery after API and frontend document adapters.
 * Parsing, Session admission, rendering or earlier error presentation may fail before ordinary page delivery is usable.
 * Classify only the existing application-error identities and bounded parser categories, select generic localized wording,
 * retain the narrow API 503 retry hint and emit value-free server diagnostics. This owner needs no renderer or Session
 * write and performs no feature admission. Once headers are sent it delegates the original failure rather than starting
 * another response; localization failure has its own literal fallback, while ordinary delivery failures remain native.
 */

import type {NextFunction, Request, Response} from 'express';
import {createTranslator} from '../../common/localization/translator';
import {APIError} from '../modules/lib/errors';
import {ExpectedError} from '../modules/lib/errors';
import {ValidationError} from '../modules/lib/errors';
import {requestLocale} from '../modules/lib/transport/http';
import type {RetryAfterError} from '../../types/server/ErrorTypes';

// Last-resort HTTP wording uses the existing shared catalog, independently of
// any API version's problem schema, parameter validation or wire serialization.
const statusMessages = {
    400: 'api:errors.VALIDATION_FAILED', 401: 'api:errors.AUTH_REQUIRED', 403: 'api:errors.FORBIDDEN',
    404: 'api:errors.NOT_FOUND', 413: 'api:errors.PAYLOAD_TOO_LARGE',
    415: 'api:errors.UNSUPPORTED_MEDIA_TYPE', 429: 'api:errors.RATE_LIMITED',
} as const;

/**
 * Select this final document fallback's existing HTTP status from the supplied unknown failure.
 * ExpectedError and APIError keep their own status; ValidationError deliberately retains 500. A URIError carrying exact
 * status 400 and the two existing body-parser type categories retain their bounded classifications. Everything else
 * becomes 500, so an arbitrary status-shaped object alone cannot choose the response. This classification exposes no
 * exception message/data and does not replace the versioned API Problem mapper or validate an application's status.
 */
function fallbackStatus(error: unknown): number {

    // Application errors own their status; a validation document retains its
    // historical 500 even when a separate API adapter would classify its cause.
    if (error instanceof ExpectedError || error instanceof APIError) return error.status;
    if (error instanceof ValidationError) return 500;
    if (error instanceof URIError && 'status' in error && error.status === 400) return 400;

    // Body-parser failures are transport categories. Arbitrary status-shaped
    // exceptions do not gain authority to select another HTTP outcome.
    if (error && typeof error === 'object' && 'type' in error) {
        if (error.type === 'entity.parse.failed') return 400;
        if (error.type === 'entity.too.large') return 413;
    }

    // Unknown failures get the generic server category without trusting a loose status property.
    return 500;
}

/**
 * Produce generic plain-text wording for status in this request's existing response locale.
 * Use the finite known-status catalog identities, otherwise the shared internal-error or ordinary-error identity.
 * Resolve locale and translate inside the same try boundary; failure in either returns the literal Request failed.
 * No exception text, submitted value, credential or feature recovery payload is an input to this presentation path,
 * and this helper neither changes identity nor invokes the renderer that may already have failed.
 */
function fallbackMessage(req: Request, status: number): string {
    try {

        // Status selects generic wording only; submitted values, controller prose
        // and exception details never enter this independent delivery boundary.
        const key = statusMessages[status as keyof typeof statusMessages]
            ?? (status >= 500 ? 'common.internalError' : 'common.error');
        return createTranslator(requestLocale(req)).t(key);
    } catch {

        // A broken catalog cannot recurse through the failing error renderer.
        return 'Request failed';
    }
}

/**
 * Deliver the last-resort response for the original error using req, res and the remaining Express next callback.
 * If headers are already sent, pass that same error onward and start no replacement response. Otherwise classify its
 * existing status, log only method/status/category for server failures and retain the existing Retry-After conversion
 * only for APIError status 503 carrying that property. Send generic localized text with private/no-store caching and
 * text/plain; no stack, exception message, request URL or contextual data enters this body. Response/logging failures
 * keep their native behavior, and this handler adds no Session mutation, business retry or renderer dependency.
 */
export function handleGenericError(error: unknown, req: Request, res: Response, next: NextFunction): void {

    // Once delivery started, the remaining error chain owns that same failed response.
    if (res.headersSent) return next(error);

    // Preserve recognized document statuses, including the established validation
    // document outcome. Never trust arbitrary status-shaped exception objects.
    const status = fallbackStatus(error);
    if (status >= 500) console.error('[frontend]', {method: req.method, status, category: 'DeliveryFailure'});

    // Preserve only the existing API retry hint; generic exception payloads supply no headers.
    if (status === 503 && error instanceof APIError && 'retryAfter' in error.data) {
        res.set('Retry-After', String((error.data as RetryAfterError).retryAfter));
    }

    // Plain text is intentionally independent of application assets and never
    // exposes stack traces, database details or submitted credentials.
    res.status(status).set('Cache-Control', 'private, no-store').type('text/plain').send(fallbackMessage(req, status));
}
