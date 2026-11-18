/** Shared scalar rules for root metadata. Feature owners retain their object grammar, permission checks and persistence. */
import Joi from 'joi';

/** Return fresh existing title/description rules for undated, Activity and Event metadata without changing normalization or errors. */
export function basicEntityPropertyRules() {
    return {title: Joi.string().trim().min(1).max(255), description: Joi.string().max(16000).allow('', null)};
}
