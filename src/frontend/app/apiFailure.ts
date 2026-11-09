/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/** Validated server rejection evidence shared by transport, recovery and feature feedback. */
import type {FrontendTransportProblem as Problem} from '../../types/FrontendAppTypes';

/** Only a validated error representation confirms a rejection. A newer Problem can use
 * the generated common-details contract, while unusable responses retain uncertainty. */
export class ApiFailure extends Error {
    readonly retryAt: number | null;
    readonly confirmedRejection: boolean;

    // Presentation can expose validated future text without granting it known-code
    // behavior or claiming that a temporary server error definitively rejected a write.
    readonly safeDetail: string | null;

    /** Capture validated rejection evidence once so feedback and recovery use the same result. */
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
