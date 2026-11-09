/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/** Structured request failures preserve status and payload for the shared JSON error handler. */

/**
 * Represents a validation or business logic error that should return
 * some data as JSON
 *
 * @property {object} data - Contextual data to pass back to the client.
 * @property {number} status - HTTP status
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
     * @param {ErrorOptions} options - ErrorOptions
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
