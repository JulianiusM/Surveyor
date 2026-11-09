/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/** Form validation failures carry the original rendering context to the shared Express error handler. */

/**
 * Represents a validation or business logic error that should render
 * a specific template with associated data.
 *
 * @property {string} template - The view/template to render on error.
 * @property {object} data - Contextual data to pass back to the template.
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
     * @param {ErrorOptions} options - ErrorOptions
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
