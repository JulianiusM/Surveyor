/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns the shared request-error family used by feature operations and HTTP response adapters.
 * Validation failures retain form recovery, expected failures retain display severity, and API failures
 * retain structured status/context. Upload admission failures keep their distinct validator identity.
 * These classes describe outcomes; controllers and response adapters decide delivery and localization.
 */

import type {ExpectedErrorOptions, Severity} from '../../../types/server/ErrorTypes';
import type {MessageKey} from '../../../types/shared/LocalizationTypes';

/**
 * Represents a feature/request rejection with an admitted HTTP status and contextual payload.
 * The JSON and document error adapters classify it without exposing arbitrary exception details.
 * Constructors retain caller-owned data; they do not authorize the rejected operation.
 */
export class APIError extends Error {
    data: object;
    status: number;

    /**
     * Capture a request failure and its response context for the JSON error adapter.
     *
     * @param {string} message - Error message to display.
     * @param {object} data - Data to re-populate the form or context.
     * @param {number} status - HTTP status
     * @param {ErrorOptions} options - Optional original cause retained for trusted classification and diagnostics.
     */
    constructor(message: string, data: object = {}, status: number = 500, options?: ErrorOptions) {
        super(message, options);

        // Retain the admitted response payload and status for the shared error adapter.
        this.name = 'APIError';
        this.data = data;
        this.status = status;

        // Start diagnostics at the caller which raised the failure.
        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, this.constructor);
        }
    }
}

/**
 * Represents a recoverable validation or business rejection with severity and response context.
 * A supplied localization key remains available across language changes; literal text and status
 * retain their existing contract for the shared document/API adapters.
 */
export class ExpectedError extends Error {
    data: object;
    severity: Severity;
    status: number;

    /** Optional localization identity; the existing literal message remains the contract. */
    readonly messageKey?: MessageKey;

    /**
     * Retain a recoverable business failure's display severity and response context.
     *
     * @param {string} message - Error message to display.
     * @param {Severity} severity - Display category: error, info or warning; defaults to error.
     * @param {number} status - HTTP status
     * @param {object} data - Data to re-populate the form or context.
     * @param {ExpectedErrorOptions} options - Optional cause and catalog key; the key supports localized recovery.
     */
    constructor(message: string, severity: Severity = 'error', status: number = 400, data: object = {}, options?: ExpectedErrorOptions) {
        super(message, options);

        // Preserve the business failure's severity, response status and context together.
        this.name = 'ExpectedError';
        this.severity = severity;
        this.data = data;
        this.status = status;

        // Callers which already own a catalog message can retain it across a
        // client language change without another prose-to-error mapping table.
        this.messageKey = options?.messageKey;

        // Start diagnostics at the feature operation which raised the failure.
        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, this.constructor);
        }
    }
}

/**
 * Represents a form rejection together with the destination and submitted recovery data.
 * The owning response adapter decides how the template/context is rendered; this class preserves
 * the original error cause and never performs rendering, persistence or a second submission.
 */
export class ValidationError extends Error {
    data: object;
    template: string;

    /**
     * Capture the form destination and submitted values needed for validation recovery.
     *
     * @param {string} template - Template name or identifier for rendering.
     * @param {string} message - Error message to display.
     * @param {object} data - Data to re-populate the form or context.
     * @param {ErrorOptions} options - Optional original cause retained without performing another submission.
     */
    constructor(template: string, message: string, data: object = {}, options?: ErrorOptions) {
        super(message, options);

        // Keep the caller's form context available for validation recovery.
        this.name = 'ValidationError';
        this.template = template;
        this.data = data;

        // Start diagnostics at the caller which raised the failure.
        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, this.constructor);
        }
    }
}

/**
 * Identifies rejection of uploaded media by the existing file admission policy.
 * The standard Error message records the validator reason internally; transport adapters classify
 * this identity without treating unrelated filesystem or programmer errors as input rejection.
 */
export class UploadRejectionError extends Error {}
