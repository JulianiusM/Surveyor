/**
 * Owns explicit server UUID generation for new application records. DBAL and feature callers request
 * candidates through the existing UUID library and supply them to ordinary string primary columns.
 * Generation does not reserve a key, query a namespace or prove authority over an existing record.
 */

import {v4 as uuidv4} from 'uuid';

/**
 * Return one UUID-v4 candidate through the established UUID library. Persistence constraints own
 * uniqueness; callers decide whether their operation creates a new identity or references an existing one.
 */
export function generateUniqueId(): string {
    return uuidv4();
}
