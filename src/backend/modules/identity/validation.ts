/**
 * Owns identity-name admission shared by account registration, Guest creation and Profile editing.
 * The generated IdentityName validator derives from the sole authored API schema and preserves exact
 * input spelling under the shared type/Unicode code-point rule. Local registration translates that
 * same failure into its existing form diagnostic. Callers retain required/blank/fallback and uniqueness
 * policy; this owner neither writes identity rows nor chooses an actor or copies a second name shape.
 */

import {ValidationError} from '../lib/errors';
import {ApiProblem} from '../api/errors';
import {createTranslator} from '../../../common/localization/translator';
import {contractValidator} from '../api/contracts';

/**
 * Admit one stored identity name through the generated validator for the sole authored IdentityName contract.
 * Accept unknown input so type/Unicode code-point limits come from the shared API definition, preserving
 * exact spelling without trimming or replacement. Invalid values yield the stable validation problem
 * without echoing submitted text; each workflow separately owns required/blank/fallback behavior.
 */
export function requireIdentityName(name: unknown): void {

    // No submitted identity value enters the rejection diagnostic. The single
    // schema remains authoritative for both direct business and HTTP admission.
    if (!contractValidator('IdentityName')(name)) throw new ApiProblem('VALIDATION_FAILED');
}

/**
 * Apply shared identity-name admission to the submitted local username and display name.
 * Preserve local registration's template/recovery boundary by translating only the shared validation
 * problem into its established ValidationError. Other failures propagate unchanged; the function
 * does not normalize names, query availability or include submitted values in the validation message.
 */
export function requireLocalRegistrationNames(username: unknown, displayName: unknown): void {

    // Local callers retain their existing validation error/template boundary;
    // the business rule itself has one owner for all stored identity names.
    try {
        requireIdentityName(username);
        requireIdentityName(displayName);
    } catch (error) {
        if (!(error instanceof ApiProblem) || error.code !== 'VALIDATION_FAILED') throw error;
        throw new ValidationError('users/register', createTranslator('en').t('api:errors.VALIDATION_FAILED'),
            {}, {cause: 'VALIDATION_FAILED'});
    }
}
