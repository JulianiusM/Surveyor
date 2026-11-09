/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/** Marks intentional request disposal when the admitted view context has ended. */

/** Intentional disposal is distinct from a failed network read and must not produce an error toast. */
export class ObsoleteRequestError extends Error {

    /** Mark a request released by its view rather than a recoverable network failure. */
    constructor() { super('The request belongs to an obsolete view context.'); }
}
