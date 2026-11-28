/**
 * Owns trusted SQL-expression construction for exact logical text matching across retained encodings.
 * DBAL callers pass reviewed aliases, columns or bound-parameter expressions; actual external values
 * remain bound by their query. Exact common-encoding comparison and broad physical
 * candidate discovery remain distinct so a candidate cannot silently become authoritative identity.
 * These helpers return SQL text without querying, rewriting stored bytes or validating UUID syntax.
 */

/**
 * Render the trusted expression as UTF-8 text bytes for exact logical comparison.
 * The caller supplies SQL syntax rather than a raw external value, which must remain a bound
 * parameter. Conversion changes comparison coordinates only; it does not normalize case/Unicode
 * or replace the original physical HEX keys used by discovery cursors.
 */
export function sqlTextBytes(expression: string): string {
    return `BINARY CONVERT(${expression} USING utf8mb4)`;
}

/**
 * Build exact equality SQL for two trusted expressions after common UTF-8 byte conversion.
 * left/right may refer to columns or bound values with different retained encodings. The returned
 * predicate supplies logical equality without changing their stored evidence, escaping identifiers
 * or executing a query; callers retain parameter binding and scope validation.
 */
export function sqlTextEqual(left: string, right: string): string {
    return `(${sqlTextBytes(left)} = ${sqlTextBytes(right)})`;
}

/**
 * Transport a trusted text expression through JSON quote/unquote with bound-string coercibility.
 * The returned expression preserves logical text/NULL while letting a retained physical column
 * govern broad candidate comparison, including escaped/control characters. This does not decode
 * binary identity or normalize text, and the caller still binds actual values separately.
 */
export function sqlCoercibleText(expression: string): string {

    // Quote/unquote preserves text and NULL with coercibility 4, letting the
    // compared physical column govern broad candidates. Computed UTF8/UCS2 text
    // round trips include escapes/control characters under NO_BACKSLASH_ESCAPES.
    // This is expression transport, never identity normalization or binary decoding.
    return `JSON_UNQUOTE(JSON_QUOTE(${expression}))`;
}

/** Bind the literal lower-case search shared by Overview collections and saved commitments. */
export function overviewSearchPattern(text: string): string {
    return `%${text.toLowerCase().replace(/[!%_]/g, '!$&')}%`;
}
