/**
 * Generates UUIDs and opaque token candidates for server records. DBAL and feature callers use UUIDs
 * for primary columns and cryptographic hex tokens for operations that persist capability evidence.
 * Callers and storage constraints own reservation, uniqueness, expiry and authorization.
 */

import {randomBytes} from 'node:crypto';
import {v4 as uuidv4} from 'uuid';

/**
 * Return one UUID-v4 candidate through the established UUID library. Persistence constraints own
 * uniqueness; callers decide whether their operation creates a new identity or references an existing one.
 */
export function generateUniqueId(): string {
    return uuidv4();
}

/**
 * Generate the existing opaque capability candidate from thirty-two cryptographic random bytes.
 * Return lowercase hexadecimal text and propagate randomness failures. This helper stores no token,
 * sets no expiry or use limit and proves no uniqueness against saved rows; feature issuance and
 * database constraints retain those admission, lifetime and collision responsibilities.
 */
export function generateUniqueToken() {
    return randomBytes(32).toString('hex');
}
