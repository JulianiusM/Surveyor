/** Render common-encoding bytes for logical text comparison without changing stored evidence.
 * Callers supply trusted SQL expressions; actual values remain bound by their ORM queries.
 * Physical discovery cursors instead retain the database's original HEX keys. */
export function sqlTextBytes(expression: string): string {
    return `BINARY CONVERT(${expression} USING utf8mb4)`;
}

/** Compare logical text exactly even when its columns and bound values use different encodings. */
export function sqlTextEqual(left: string, right: string): string {
    return `(${sqlTextBytes(left)} = ${sqlTextBytes(right)})`;
}

/** Key a UUID value identically across native, text and binary intermediate expressions.
 * Convert to common text before lowercasing; binary text otherwise keeps uppercase bytes. */
export function sqlUuidKey(expression: string): string {
    return `BINARY LOWER(CONVERT(${expression} USING utf8mb4))`;
}

/** Compare UUID values; lexical validation remains with the application's UUID boundary. */
export function sqlUuidEqual(left: string, right: string): string {
    return `(${sqlUuidKey(left)} = ${sqlUuidKey(right)})`;
}

/** Transport a text expression with bound-string coercibility across retained column encodings. */
export function sqlCoercibleText(expression: string): string {

    // Quote/unquote preserves text and NULL with coercibility 4, letting the
    // compared physical column govern broad candidates. Computed UTF8/UCS2 text
    // round trips include escapes/control characters under NO_BACKSLASH_ESCAPES.
    // This is expression transport, never identity normalization or binary decoding.
    return `JSON_UNQUOTE(JSON_QUOTE(${expression}))`;
}

/** Keep old physical candidates and legitimate binary-text UUID casing before authoritative validation. */
export function sqlUuidCandidate(stored: string, key: string): string {
    return `(${stored} = ${sqlCoercibleText(key)} OR ${sqlUuidEqual(stored, key)})`;
}
