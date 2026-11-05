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

/** Express the existing UUID-case identity rule; lexical validation remains with the application UUID owner. */
export function sqlUuidEqual(left: string, right: string): string {
    return sqlTextEqual(`LOWER(${left})`, `LOWER(${right})`);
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

/** Retain physical aliases and exact/case candidates while preserving CI-column index lookup.
 * For a case-insensitive column, ordinary equality already includes ASCII UUID
 * case variants and exact opaque text. Other/unknown collations retain the caller's
 * complete fallback expression. Raw candidate identities still require validation. */
export function sqlIdentityCandidate(stored: string, key: string, exact: string): string {
    // COLLATION is a physical-column property, not a stale schema-mode cache.
    // MariaDB can fold this constant branch and use its existing composite key.
    return `(${stored} = ${sqlCoercibleText(key)} OR (COALESCE(RIGHT(COLLATION(${stored}), 3), '') <> '_ci' AND ${exact}))`;
}

/** Compare trusted native-UUID/text identity columns against known UUID keys. */
export function sqlUuidIdentityEqual(stored: string, key: string): string {
    // MariaDB's native UUID value has coercibility 5; CHAR/VARCHAR columns have
    // coercibility 2. The constant native branch leaves its primary key bare,
    // while retained text needs the application's case-only UUID comparison.
    return `((COERCIBILITY(${stored}) = 5 AND ${stored} = ${sqlCoercibleText(key)})`
        + ` OR (COERCIBILITY(${stored}) <> 5 AND ${sqlUuidEqual(stored, key)}))`;
}

/** Preserve a broad LOWER(UUID-reference) candidate on text storage while indexing native UUID columns.
 * Recipients are already validated UUIDs. Retained text keeps its original collation-expanded candidate;
 * consumers must still inspect raw IDs and reject any non-case alias before interpreting a decision. */
export function sqlUuidLowerCandidate(stored: string, key: string): string {
    // Native UUIDs have one logical spelling and cannot store accent/opaque
    // aliases. Leave that indexed field bare; only retained text needs LOWER.
    return `((COERCIBILITY(${stored}) = 5 AND ${stored} = ${key})`
        + ` OR (COERCIBILITY(${stored}) <> 5 AND LOWER(${stored}) = ${key}))`;
}

/** Compare trusted native-UUID/text identity references, preserving non-UUID text exactly.
 * Numeric keys and opaque security tokens have different contracts and must not use this helper. */
export function sqlIdentityEqual(stored: string, key: string, uuidPattern: string): string {
    // Only actual UUID spelling has case equivalence. Binary grammar matching
    // prevents a column's accent-insensitive collation from expanding that shape.
    const uuid = sqlIdentityUuidSpelling(key, uuidPattern);
    const nativeKey = sqlCoercibleText(`CASE WHEN ${uuid} THEN ${key} ELSE NULL END`);
    return `((COERCIBILITY(${stored}) = 5 AND ${stored} = ${nativeKey})`
        + ` OR (COERCIBILITY(${stored}) <> 5 AND (CASE WHEN ${uuid}`
        + ` THEN ${sqlUuidEqual(stored, key)} ELSE ${sqlTextEqual(stored, key)} END)))`;
}

/** Group logical identities by UUID case or exact opaque spelling without changing their stored evidence. */
export function sqlIdentityKey(expression: string, uuidPattern: string): string {
    // Convert to text before LOWER so even a binary intermediate retains UUID
    // letter-case equivalence; the resulting key still uses exact common bytes.
    const text = `CONVERT(${expression} USING utf8mb4)`;
    return sqlTextBytes(`CASE WHEN ${sqlIdentityUuidSpelling(text, uuidPattern)} THEN LOWER(${text}) ELSE ${text} END`);
}

/** Render the supplied shared identity grammar once for comparison and grouping. */
function sqlIdentityUuidSpelling(expression: string, uuidPattern: string): string {
    return `${sqlTextBytes(`LOWER(${expression})`)} REGEXP ${uuidPattern}`;
}
