/** Shared scalar rules for root metadata. Feature owners retain their object grammar, permission checks and persistence. */
import Joi from 'joi';
import type {BasicEntityPropertyPatch} from '../../../types/server/EntityTypes';

/** Return fresh existing title/description rules for undated, Activity and Event metadata without changing normalization or errors. */
export function basicEntityPropertyRules() {
    return {title: Joi.string().trim().min(1).max(255), description: Joi.string().max(16000).allow('', null)};
}

/** Apply the existing trim, clear and omission rules without validating or admitting a patch. */
export function normalizeListMetadataPatch(body: BasicEntityPropertyPatch): BasicEntityPropertyPatch;
export function normalizeListMetadataPatch(body: unknown): unknown;
export function normalizeListMetadataPatch(body: unknown): unknown {

    // Invalid transport shapes must reach the generated validator unchanged.
    if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
    const fields = {...body} as Record<string, unknown>;
    for (const [key, value] of Object.entries(fields)) if (value === undefined) delete fields[key];
    if (typeof fields.title === 'string') fields.title = fields.title.trim();
    if (fields.description === '') fields.description = null;
    return fields;
}
