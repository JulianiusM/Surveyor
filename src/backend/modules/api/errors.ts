/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns the versioned API problem error and its catalog translation boundary.
 * Feature and transport adapters construct this identity from generated problem declarations;
 * the response owner validates and delivers the public envelope in the request language.
 * The family retains machine code/parameters without performing HTTP delivery or database access.
 */


import type {FieldErrorContract} from '../../../types/shared/ApiSchemas';
import type {ApiProblemCode, ApiProblemParameters, ApiProblemArguments, ProblemMessageTranslator} from '../../../types/shared/ApiTypes';

import {createTranslator} from '../../../common/localization/translator';
import {APIError} from '../lib/errors';
import {problemContract} from './contracts';

/**
 * Represents a declared machine problem while retaining the shared request-error status contract.
 * The code-specific parameters and optional safe field errors are validated again before delivery;
 * arbitrary controller text and rendering data never become public API evidence through this class.
 */
export class ApiProblem extends APIError {
    readonly code: ApiProblemCode;
    readonly params: ApiProblemParameters<ApiProblemCode>;
    fieldErrors?: FieldErrorContract[];


    /**
     * Capture one authored problem code and its code-specific parameters.
     * The generated contract selects the status and catalog key; English supplies the inherited
     * diagnostic message while delivery translates the retained code/parameters for the request.
     * Unknown contract codes or unusable translation evidence fail construction rather than invent a reply.
     */
    constructor(...args: ApiProblemArguments) {

        // Resolve status and diagnostic wording from the one generated problem contract.
        const [code, params = {}] = args;
        const contract = problemContract(code);
        super(translateProblem(contract.messageKey, params, 'en'), {}, contract.status);

        // Preserve machine evidence for later localized and schema-validated delivery.
        this.code = code;
        this.params = params;
    }
}

/**
 * Translate an authored problem catalog key and its already-admitted parameters for one locale.
 * Error construction uses English diagnostics; the response owner uses the actual request locale.
 * Exact code/parameter compatibility remains enforced by the generated response validator.
 */
export function translateProblem(key: string, params: unknown, locale: string): string {
    const translator = createTranslator(locale).t as ProblemMessageTranslator;
    return translator(key, params);
}
