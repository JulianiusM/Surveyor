/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/** Marks delivery that cannot confirm whether the requested operation succeeded. */

export class UnconfirmedResponseError extends Error {

    /** Keep uncertain delivery distinct from a confirmed server rejection. */
    constructor() { super('The server response did not confirm the requested operation.'); }
}
