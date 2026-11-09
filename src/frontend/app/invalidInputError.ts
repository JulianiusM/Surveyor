/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/** Input admission failure raised before a transport side effect. */
import type {FrontendPlainMessageKey} from '../../types/FrontendUiTypes';
import type {InputDiagnostic} from '../../types/InputValidationTypes';

/** Input admission failed before any network side effect was attempted.
 * Features may identify the invalid field with a typed catalog key; private
 * diagnostic text never becomes user feedback or implies a dispatched command. */
export class InvalidInputError extends Error {

    /** Retain safe field diagnostics for feedback before any request is dispatched. */
    constructor(message?: string, readonly messageKey?: FrontendPlainMessageKey,
        readonly diagnostic?: InputDiagnostic) { super(message); }
}
