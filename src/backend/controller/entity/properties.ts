/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Normalizes the shared title and description patch for root settings callers, and projects whether
 * the viewer meets the account prerequisite for Duplicate. Feature controllers and modules retain
 * their authorization, lock and write responsibilities.
 */

import type {BasicEntityPropertyPatch} from '../../../types/server/EntityTypes';
import Joi from 'joi';
import {basicEntityPropertyRules} from '../../modules/entity/properties';
import {APIError} from '../../modules/lib/errors';
import type {SessionLike} from '../../../types/server/PermissionTypes';

/** Preserve the current Duplicate grant while explaining its independent full-account creation prerequisite. */
export function entityDuplicateAvailability(granted: boolean, session: SessionLike) {
    const fullAccount = Boolean(session.auth?.user);
    return {duplicate: granted && fullAccount, ...(granted && !fullAccount ? {duplicateRequiresAccount: true as const} : {})};
}

/**
 * Validate and normalize a title/description patch for the otherwise undated root features. Require at least one
 * recognized field and reject unknown keys using the shared scalar rules. Preserve aggregated Joi failure text
 * while attaching only the first applicable value-free title/description cause to the existing 400 APIError. On
 * success, convert empty description to null and return the validated patch; actor admission and saving occur
 * elsewhere.
 */
export function normalizeBasicProperties(body: unknown): BasicEntityPropertyPatch {

    // Require a nonempty recognized patch before mapping any authored-field validation cause.
    const schema = Joi.object(basicEntityPropertyRules())
        .min(1).unknown(false).required();
    const {value, error} = schema.validate(body, {abortEarly: false});
    if (error) {

        // Preserve shared validation while identifying only the authored field
        // and rule for an actionable, value-free versioned explanation.
        const detail = error.details[0];
        let cause: string | undefined;
        if (detail?.path[0] === 'title') cause = 'ENTITY_TITLE_INVALID';
        else if (detail?.path[0] === 'description' && detail.type === 'string.max') cause = 'ENTITY_DESCRIPTION_TOO_LONG';
        throw new APIError(error.message, {}, 400, {cause});
    }

    // An admitted empty description is an explicit clear; omission keeps the stored field unchanged at the writer.
    if (value.description === '') value.description = null;
    return value;
}
