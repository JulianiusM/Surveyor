/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Owns the application's shared UUID spelling, comparison, indexing and reference-order semantics.
 * Browser, database and feature callers use one exact shape to fold UUID case while retaining opaque identifiers.
 * Live UUID persistence uses canonical strings; comparison helpers do not mutate supplied rows.
 * Partial reference sequences preserve multiplicity;
 * complete reordering adds a uniqueness requirement. These operations do not validate actor control,
 * prove source existence or rewrite a stored key.
 */

import type {UuidIdentitySelector, UtilityIdentityRow} from '../../types/shared/UtilityTypes';

// This classifies the spelling for identity comparison; request admission owns
// UUID validity. Do not impose version bits or reinterpret non-UUID/opaque text.
// An explicit end guard has identical meaning in JavaScript and MariaDB PCRE;
// PCRE's dollar anchor alone also accepts a position before a final newline.
const UUID_IDENTITY_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![\s\S])/iu;

/** Share the existing UUID grammar with database candidate filtering without exposing a mutable RegExp. */
export const UUID_IDENTITY_PATTERN = UUID_IDENTITY_SHAPE.source;

/**
 * Recognize the application's exact UUID-shaped string spelling without coercion or version-bit admission.
 * Require the fixed hyphenated hexadecimal shape and true end-of-input, preserving opaque/nonstring
 * values as nonmatches. This classification supports equality/database candidate filtering; operation
 * schemas still own valid request UUID admission and current source existence/control.
 */
export function isUuidIdentity(value: unknown): value is string {
    return typeof value === 'string' && UUID_IDENTITY_SHAPE.test(value);
}

/**
 * Return the case-insensitive logical key only when id has the shared UUID spelling.
 * Lowercase recognized UUIDs, otherwise retain the original opaque text exactly, without trimming or
 * coercion. This permissive comparison key also supports retained mixed identity evidence; callers
 * admitting a real UUID for persistence use canonicalUuid so malformed values cannot become write keys.
 */
export function uuidKey(id: string): string {
    return isUuidIdentity(id) ? id.toLowerCase() : id;
}

/**
 * Admit a complete UUID identity and return its canonical lowercase persistence spelling.
 * Reject malformed and nonstring values without trimming, coercion or a UUID-version restriction.
 * Request schemas retain their existing validity rules; this shared boundary supplies canonical IDs
 * to ORM operations and browser identity keys without interpreting opaque tokens or proving authority.
 */
export function canonicalUuid(value: unknown): string {
    if (!isUuidIdentity(value)) throw new TypeError('A complete UUID identity is required');

    // Admission already proved this is UUID text; do not run the comparison helper's permissive classification again.
    return value.toLowerCase();
}

/**
 * Compare two present nonempty string references using the common UUID-aware logical key.
 * Recognized UUID case variants match, while other opaque text must match exactly; missing or empty
 * references never establish equality. This does not validate a relation or grant control, and callers
 * retain explicit nullable-field/omitted-input rules rather than treating two absences as an identity.
 */
export function sameUuid(left: string | null | undefined, right: string | null | undefined): boolean {
    return typeof left === 'string' && left.length > 0 && typeof right === 'string' && right.length > 0
        && uuidKey(left) === uuidKey(right);
}

/**
 * Index supplied loaded values by the UUID-aware result of the caller's id selector.
 * Preserve each original row/value reference and its physical spelling; a later duplicate logical key
 * replaces an earlier value under Map semantics. This does not prove uniqueness or fetch missing rows;
 * callers must choose a batch whose duplicate behavior is valid for their use case.
 */
export function indexByUuid<Value>(values: Iterable<Value>, id: UuidIdentitySelector<Value>): Map<string, Value> {
    const index = new Map<string, Value>();
    for (const value of values) index.set(uuidKey(id(value)), value);
    return index;
}

/**
 * Group supplied loaded values by their selected UUID-aware logical identity.
 * Preserve original value references and encounter order within each bucket; UUID case aliases share
 * one bucket without rewriting their saved IDs. Return a new Map/arrays without querying sources or
 * claiming that grouped rows represent current ownership, distinct people or complete relationships.
 */
export function groupByUuid<Value>(values: Iterable<Value>, id: UuidIdentitySelector<Value>): Map<string, Value[]> {
    const groups = new Map<string, Value[]>();

    // Bucket each row once; aliases share a bucket without copying or reordering rows.
    for (const value of values) {
        const key = uuidKey(id(value));
        const rows = groups.get(key) ?? [];
        rows.push(value);
        groups.set(key, rows);
    }
    return groups;
}

/**
 * Resolve the submitted id sequence against one loaded batch through the shared UUID index.
 * Return original values in submitted order with multiplicity, allowing partial sequences. Any missing
 * reference returns undefined for the whole selection rather than dropping it. Index duplicate behavior
 * remains last-value-wins; no DB read, UUID coercion or completeness/uniqueness proof is added here.
 */
export function resolveUuidReferences<Value>(ids: readonly string[], values: Iterable<Value>,
    id: UuidIdentitySelector<Value>): Value[] | undefined {
    const index = indexByUuid(values, id);
    const resolved: Value[] = [];

    // Lookup once per submitted reference; no row is copied or queried again.
    for (const reference of ids) {
        const value = index.get(uuidKey(reference));
        if (value === undefined) return undefined;
        resolved.push(value);
    }
    return resolved;
}

/**
 * Resolve ids as a complete unique ordering of the supplied loaded identity rows.
 * Require equal lengths, resolve through common UUID semantics, then reject repeated logical identities,
 * including differently cased UUID aliases. Return original rows in requested order or undefined;
 * partial-selection workflows deliberately use resolveUuidReferences instead of this stricter contract.
 */
export function resolveCompleteUuidOrder<Value extends UtilityIdentityRow>(ids: readonly string[],
    values: readonly Value[]): Value[] | undefined {
    if (ids.length !== values.length) return undefined;
    const resolved = resolveUuidReferences(ids, values, value => value.id);
    if (!resolved || new Set(resolved.map(value => uuidKey(value.id))).size !== values.length) return undefined;
    return resolved;
}
