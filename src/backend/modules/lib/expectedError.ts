/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/** Expected business failures retain severity and optional catalog identity for every response adapter. */
import type {ExpectedErrorOptions, Severity} from '../../../types/ErrorTypes';
import type {MessageKey} from '../../../types/LocalizationTypes';

/**
 * Represents a validation or business logic error that should render
 * a non-critical error message
 *
 * @property {Severity} severity - Message severity (error - info - success)
 * @property {object} data - Contextual data to pass back to the client.
 * @property {number} status - HTTP status
 * @param {ErrorOptions} options - ErrorOptions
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
     * @param {Severity} severity - Message severity (error - info - success)
     * @param {number} status - HTTP status
     * @param {object} data - Data to re-populate the form or context.
     * @param {ErrorOptions} options - ErrorOptions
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
