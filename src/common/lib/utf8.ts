/**
 * Owns UTF-8 byte measurement shared by new-password runtime policy and generated validators.
 * The server and browser count the same entered text through the standard TextEncoder encoding,
 * including whitespace and Unicode. Measurement supplies one policy fact; it does not normalize
 * the secret, enforce character categories or perform password hashing.
 */

/**
 * Return the standard UTF-8 byte length of the exact supplied string in either runtime.
 * TextEncoder supplies identical encoding semantics for password policy and generated validators,
 * including its handling of malformed UTF-16. The input is not trimmed, normalized or hashed;
 * callers interpret this byte count against their own admitted limit.
 */
export function utf8ByteLength(value: string): number {

    // TextEncoder is available in both supported runtimes. No trimming, Unicode
    // normalization, hashing or character-category policy belongs to this measurement.
    return new TextEncoder().encode(value).byteLength;
}
