/**
 * Owns exact symbolic identifier mechanics for permission catalogues, compilers and storage codecs.
 * Capability and responsibility values have separate Unicode code-point limits but no imposed
 * case, whitespace or punctuation grammar. Exact JSON tuple keys preserve pair identity without
 * collisions between boundaries; neither these limits nor tuple encoding bound catalogue size
 * or decide whether a declared permission is applicable to a resource.
 */

export const PERMISSION_IDENTIFIER_LIMITS = Object.freeze({capability: 96, responsibility: 24});
export const permissionLinkClaimPath = '/permission-links/claim';

/**
 * Validate an unknown exact identifier against its capability/responsibility logical limit.
 * The value must be a nonempty well-formed UTF-16 string whose Unicode code-point count fits
 * the selected kind. No normalization, trimming or symbolic grammar changes identity; a true
 * result does not mean the identifier is declared in the current permission catalogue.
 */
export function isPermissionIdentifier(value: unknown, kind: keyof typeof PERMISSION_IDENTIFIER_LIMITS): value is string {
    return typeof value === 'string' && value.length > 0 && value.isWellFormed()
        && Array.from(value).length <= PERMISSION_IDENTIFIER_LIMITS[kind];
}

/**
 * Encode the supplied capability and responsibility strings as one collision-safe exact tuple key.
 * JSON array framing distinguishes punctuation, escapes and embedded separators in either value.
 * The helper does not validate, normalize or reorder identifiers, leaving declaration and length
 * admission with callers that own those decisions.
 */
export function permissionPairKey(capability: string, responsibility: string): string {
    return JSON.stringify([capability, responsibility]);
}
