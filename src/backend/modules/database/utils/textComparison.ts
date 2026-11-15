/**
 * Owns trusted SQL-expression construction for exact logical text/UUID matching across retained encodings.
 * DBAL callers pass reviewed aliases, columns or bound-parameter expressions; actual external values
 * remain bound by their query. Exact common-encoding comparison, UUID casing and broad physical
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
 * Render a trusted UUID-valued expression as lowercased common-encoding text bytes.
 * Conversion precedes lowercasing so binary-text uppercase spellings compare with ordinary UUID
 * text consistently. This is an SQL comparison key, not UUID admission or a physical identity
 * rewrite; malformed values still require the application's authoritative UUID checks.
 */
export function sqlUuidKey(expression: string): string {
    return `BINARY LOWER(CONVERT(${expression} USING utf8mb4))`;
}

/**
 * Build UUID equality SQL from two trusted expressions using the common casing/encoding key.
 * Both sides retain the caller's original bindings and stored bytes. The helper returns only a
 * predicate; lexical validity, unambiguous row selection and admitted resource scope remain with
 * the DBAL operation that uses the comparison.
 */
export function sqlUuidEqual(left: string, right: string): string {
    return `(${sqlUuidKey(left)} = ${sqlUuidKey(right)})`;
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

/**
 * Build broad candidate-discovery SQL from a trusted stored UUID expression and lookup-key expression.
 * The physical comparison retains old collation-compatible candidates; exact UUID comparison also
 * includes legitimate binary-text casing variants. Matching this predicate is not authoritative
 * identity: the caller must validate every retained candidate before reading or changing a row.
 */
export function sqlUuidCandidate(stored: string, key: string): string {
    return `(${stored} = ${sqlCoercibleText(key)} OR ${sqlUuidEqual(stored, key)})`;
}
