/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns browser request failure identities shared by transport, recovery and feature feedback.
 * Validated server rejection, invalid local input, released view ownership and uncertain delivery
 * remain different outcomes so callers preserve unfinished values and avoid replaying writes.
 * The family stores admitted evidence only; request execution and presentation remain with their owners.
 */

import type {FrontendTransportProblem as Problem} from '../../../types/browser/FrontendAppTypes';
import type {FrontendPlainMessageKey} from '../../../types/browser/FrontendUiTypes';
import type {InputDiagnostic} from '../../../types/shared/InputValidationTypes';

/**
 * Retains admitted server failure evidence for shared browser feedback and recovery.
 * A valid Problem or validated future-details contract may confirm a client-side rejection;
 * server failures remain uncertain and arbitrary transport text never becomes safe feedback.
 */
export class ApiFailure extends Error {
    readonly retryAt: number | null;
    readonly confirmedRejection: boolean;

    // Presentation can expose validated future text without granting it known-code
    // behavior or claiming that a temporary server error definitively rejected a write.
    readonly safeDetail: string | null;

    /**
     * Capture the HTTP status and already-admitted Problem or future-details evidence once.
     * retryAfter is the optional wait duration in milliseconds; detail is safe for feedback only
     * when validatedDetails is true. Compute the shared retry instant and confirmation outcome
     * without retrying a request or turning a server failure into a confirmed rejected write.
     */
    constructor(readonly status: number, readonly problem: Problem | null, readonly retryAfter: number | null = null,
        detail?: string, validatedDetails = false) {
        super(problem?.detail ?? detail ?? problem?.title ?? `HTTP ${status}`);

        // Retain only validated display text and the server's next permitted read time.
        this.retryAt = retryAfter === null ? null : Date.now() + retryAfter;
        this.safeDetail = problem?.detail ?? (validatedDetails ? detail ?? null : null);

        // HTTP status alone does not establish which operation produced a proxy/HTML
        // response. Keep safe future errors compatible without trusting arbitrary text;
        // an internal server error remains uncertain even when its envelope is valid.
        this.confirmedRejection = status < 500 && (problem !== null || validatedDetails);
    }
}

/**
 * Marks local input rejection before the browser dispatched a request.
 * The optional catalog key and structured diagnostic identify safe field feedback; internal
 * message text never establishes a server rejection or a committed operation.
 */
export class InvalidInputError extends Error {

    /**
     * Retain the optional internal message, catalog feedback key and structured field diagnostic.
     * The message explains the local failure for developers; feedback uses the admitted key/diagnostic.
     * Construction has no network effect and therefore supplies no evidence of a server outcome.
     */
    constructor(message?: string, readonly messageKey?: FrontendPlainMessageKey,
        readonly diagnostic?: InputDiagnostic) { super(message); }
}

/**
 * Marks deliberate release of a request whose original view context has ended.
 * Read recovery suppresses ordinary failure feedback for this identity instead of treating
 * intentional disposal as network failure or retrying work for a different actor.
 */
export class ObsoleteRequestError extends Error {

    /**
     * Construct the fixed view-disposal outcome with no request or actor data attached.
     * Recovery recognizes this identity to suppress feedback for a view that no longer owns the request.
     */
    constructor() { super('The request belongs to an obsolete view context.'); }
}

/**
 * Marks delivery which cannot confirm the requested operation outcome.
 * Recovery preserves submitted data and avoids automatic replay; this identity alone
 * establishes neither server rejection nor successful persistence.
 */
export class UnconfirmedResponseError extends Error {

    /**
     * Construct the fixed uncertain-delivery outcome when response evidence cannot confirm the command.
     * It carries no fabricated status or success receipt; recovery must preserve values for deliberate review.
     */
    constructor() { super('The server response did not confirm the requested operation.'); }
}
