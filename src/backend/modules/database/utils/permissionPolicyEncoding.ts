/**
 * Owns the physical codec for normalized permission policy storage and bounded SQL projections.
 * Exact symbolic identifiers use strict UTF-8 bytes, canonical decisions use versioned tuples, and
 * compiled vectors use little-endian unsigned words with omitted zero suffixes. ORM adapters may
 * recognize already-decoded identifiers during save-result hydration; raw readers remain strict.
 * The shared envelope grammar also serves semantic canonical reads, retaining each caller's own
 * document compatibility, diagnostic and cell-format checks.
 * The codec rejects malformed evidence without inventing an empty policy. Catalogue applicability,
 * supported-bit validation, authority and coherent writer transactions stay with permission owners.
 */
import type {PermissionExplicitValue, CanonicalPolicyDocument, StoredCanonicalPolicyDocument, StoredCanonicalPermissionCell, PermissionIdentifierKind} from '../../../../types/server/PermissionTypes';

import type {ValueTransformer} from 'typeorm';
import {TextDecoder} from 'node:util';
import {isPermissionIdentifier, PERMISSION_IDENTIFIER_LIMITS} from '../../../../common/lib/permissionIdentifiers';

/** Immutable byte format only; catalogue additions never change this storage compatibility tag. */
export const PERMISSION_POLICY_ENCODING = 'surveyor-policy-words/le32/1';

/** Physical UTF-8 capacity derives from the existing logical code-point limits, never catalogue size. */
export const PERMISSION_IDENTIFIER_BYTE_LIMITS = Object.freeze({
    capability: PERMISSION_IDENTIFIER_LIMITS.capability * 4,
    responsibility: PERMISSION_IDENTIFIER_LIMITS.responsibility * 4,
});

// Fatal decoding rejects malformed/overlong UTF-8. ignoreBOM preserves an actual U+FEFF identifier character.
const identifierDecoder = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true});

/**
 * Encode an unknown capability/responsibility identifier as exact UTF-8 bytes for the selected kind.
 * The shared logical validator enforces nonempty well-formed text and its code-point limit before
 * Buffer creation. Invalid input throws TypeError; no case, whitespace or Unicode normalization
 * changes the key, and catalogue membership is deliberately not inferred by this physical codec.
 */
export function encodePermissionIdentifier(value: unknown, kind: PermissionIdentifierKind): Buffer {
    if (!isPermissionIdentifier(value, kind)) throw new TypeError('Invalid permission identifier');
    return Buffer.from(value, 'utf8');
}

/**
 * Decode a bounded Buffer into one exact identifier of the supplied capability/responsibility kind.
 * Nonbuffers, empty/oversized bytes and logically invalid decoded identifiers throw TypeError.
 * Fatal UTF-8 decoding also rejects malformed/overlong sequences rather than creating replacement
 * characters, while an actual BOM character remains part of identity. No catalogue admission occurs.
 */
export function decodePermissionIdentifier(value: unknown, kind: PermissionIdentifierKind): string {

    // Bound physical input before decoding; replacement-character recovery would change symbolic identity.
    if (!Buffer.isBuffer(value) || value.length === 0 || value.length > PERMISSION_IDENTIFIER_BYTE_LIMITS[kind]) {
        throw new TypeError('Invalid binary permission identifier');
    }
    const identifier = identifierDecoder.decode(value);
    if (!isPermissionIdentifier(identifier, kind)) throw new TypeError('Invalid permission identifier');
    return identifier;
}

/**
 * Create the TypeORM adapter for an exact identifier kind while entity properties remain strings.
 * Writes use the strict encoder. Reads normally require strict binary decoding, but ORM save-result
 * hydration may revisit an already-decoded valid string and retain it unchanged. Raw projection
 * readers use decodePermissionIdentifier directly so malformed physical strings cannot bypass
 * the Buffer-only source boundary.
 */
export function permissionIdentifierTransformer(kind: PermissionIdentifierKind): ValueTransformer {
    return {

        /**
         * Encode this adapter's supplied entity-facing value using its fixed identifier kind.
         * Strict logical validation runs before bytes leave the entity boundary; invalid input throws
         * rather than normalizing an exact permission key or writing replacement text.
         */
        to: value => encodePermissionIdentifier(value, kind),

        /**
         * Hydrate this adapter's supplied database result while preserving exact identifier identity.
         * Already-decoded valid strings are retained for TypeORM save-result revisits; other values
         * must pass the strict Buffer decoder. Invalid logical/physical evidence propagates an error.
         */
        from: value => {

            // ORM save-result hydration can revisit a primary key already decoded to its logical value.
            // Raw source projections still call the strict Buffer-only decoder directly.
            if (typeof value === 'string') {
                if (!isPermissionIdentifier(value, kind)) throw new TypeError('Invalid permission identifier');
                return value;
            }
            return decodePermissionIdentifier(value, kind);
        }
    };
}

/**
 * Read the shared version-one canonical envelope from an object or JSON string without cloning its cells.
 * invalidMessage supplies the caller's existing TypeError diagnostic; malformed JSON retains its native
 * SyntaxError. Only version/cells own keys are admitted, while inherited required fields retain their
 * existing behavior. rejectArrayDocument defaults to strict physical storage admission; false preserves
 * the semantic-object reader's existing compatibility with arrays carrying version/cells properties.
 * Individual cell formats, catalogue applicability and authority remain with the respective callers.
 */
export function readPermissionCanonicalEnvelope(value: unknown,
    invalidMessage = 'Invalid stored canonical permission envelope', rejectArrayDocument = true): unknown[] {

    // Parse serialized JSON once, then reject unknown envelope fields instead of discarding stored evidence.
    const document: unknown = typeof value === 'string' ? JSON.parse(value) : value;
    if (!document || typeof document !== 'object' || rejectArrayDocument && Array.isArray(document)
        || !('version' in document) || document.version !== 1 || !('cells' in document) || !Array.isArray(document.cells)
        || Object.keys(document).some(key => key !== 'version' && key !== 'cells')) {
        throw new TypeError(invalidMessage);
    }
    return document.cells;
}

/**
 * Pack the writer's canonical document into self-contained stored capability/responsibility/value tuples.
 * The envelope and each exact supported-field cell are checked; extra properties, invalid logical
 * identifiers or values outside allow/deny throw TypeError. Return a fresh versioned document
 * preserving cell order and identity. The codec neither compiles authority nor writes a row.
 */
export function storePermissionCanonical(document: CanonicalPolicyDocument): StoredCanonicalPolicyDocument {
    const cells = Array.from(readPermissionCanonicalEnvelope(document), (cell): StoredCanonicalPermissionCell => {

        // Reject extra/tracking properties rather than silently discarding evidence during persistence.
        if (!cell || typeof cell !== 'object' || Array.isArray(cell) || !('capability' in cell) || !('responsibility' in cell)
            || !('value' in cell) || !isPermissionIdentifier(cell.capability, 'capability')
            || !isPermissionIdentifier(cell.responsibility, 'responsibility') || cell.value !== 'allow' && cell.value !== 'deny'
            || Object.keys(cell).some(key => !['capability', 'responsibility', 'value'].includes(key))) {
            throw new TypeError('Invalid canonical permission cell');
        }
        return [cell.capability, cell.responsibility, cell.value as PermissionExplicitValue];
    });
    return {version: 1, cells};
}

/**
 * Unpack an unknown stored canonical document into the existing semantic cell DTO.
 * Envelope/JSON validation precedes exact three-item tuple checks for identifiers and allow/deny.
 * Malformed retained evidence throws rather than becoming an empty policy. Return fresh cells
 * in stored order; feature owners separately validate finite catalogue identity and applicability.
 */
export function readStoredPermissionCanonical(value: unknown): CanonicalPolicyDocument {
    const cells = Array.from(readPermissionCanonicalEnvelope(value), cell => {
        if (!Array.isArray(cell) || cell.length !== 3 || !isPermissionIdentifier(cell[0], 'capability')
            || !isPermissionIdentifier(cell[1], 'responsibility') || cell[2] !== 'allow' && cell[2] !== 'deny') {
            throw new TypeError('Invalid stored canonical permission tuple');
        }

        // Only the physical tuple is decoded here. The feature validates these exact finite identities.
        return {capability: cell[0], responsibility: cell[1], value: cell[2] as PermissionExplicitValue};
    });
    return {version: 1, cells};
}

/**
 * Encode a readonly logical word array as compact little-endian unsigned 32-bit bytes.
 * Nonarrays, sparse holes and values outside the integer word domain throw TypeError. Zero suffix
 * words and then zero high bytes are omitted, including the complete all-zero frame. Remaining
 * partial bytes retain the same logical words when decoded; catalogue size/layout is not chosen here.
 */
export function encodePermissionWords(words: readonly number[]): Buffer {

    // Validate every logical word before allocation so sparse/invalid arrays cannot be partially encoded.
    if (!Array.isArray(words)) throw new TypeError('Permission vectors require an array');
    for (const word of words) {

        // Iteration visits sparse holes as undefined; a missing word cannot be silently coerced to zero.
        if (!Number.isInteger(word) || word < 0 || word > 0xffff_ffff) throw new TypeError('Permission vectors require unsigned 32-bit words');
    }

    // A missing zero suffix is logically equivalent to explicit zero words, but nonzero words remain exact.
    let length = words.length;
    while (length && words[length - 1] === 0) length--;
    const stored = Buffer.allocUnsafe(length * 4);
    for (let index = 0; index < length; index++) stored.writeUInt32LE(words[index]!, index * 4);

    // Trim bytes too: decoding a final partial word restores its absent high bytes as zero.
    let bytes = stored.length;
    while (bytes && stored[bytes - 1] === 0) bytes--;
    return bytes === stored.length ? stored : Buffer.from(stored.subarray(0, bytes));
}

/**
 * Decode physical binary storage into unsigned little-endian logical words without catalogue meaning.
 * Only a Buffer is accepted; other representations throw TypeError. A final partial word receives
 * zero high bytes and an empty buffer yields an empty vector. Supported bits, version/layout,
 * Allow/Deny overlap and complete-frame admission are checked by permission readers separately.
 */
export function decodePermissionWords(value: unknown): number[] {
    if (!Buffer.isBuffer(value)) throw new TypeError('Permission vectors require binary storage');
    const words: number[] = [];
    for (let offset = 0; offset < value.length; offset += 4) {

        // Missing bytes and omitted suffix words mean zero, not a different layout or an implicit grant.
        const word = (value[offset] ?? 0) + (value[offset + 1] ?? 0) * 256
            + (value[offset + 2] ?? 0) * 65_536 + (value[offset + 3] ?? 0) * 16_777_216;
        words.push(word);
    }
    return words;
}

/**
 * Build SQL reading one little-endian word from a trusted policy owner alias and allow/deny column.
 * word may be a nonnegative safe numeric index or a trusted SQL index expression; invalid numeric
 * indices throw RangeError. Empty/partial suffix bytes read as zero. The caller still performs
 * complete-frame preflight, parameter binding and catalogue validation before interpreting grants.
 */
export function permissionPolicySqlWord(owner: string, kind: PermissionExplicitValue, word: number | string): string {
    if (typeof word === 'number' && (!Number.isSafeInteger(word) || word < 0)) throw new RangeError('Invalid permission word index');
    const column = `${owner}.policy_${kind}`;

    // BLOB substrings reverse bytes, so hexadecimal conversion reads the chunk as one LE32 value.
    // Empty/partial suffixes restore zero high bytes; complete-frame preflight still rejects NULL storage.
    return `CAST(COALESCE(CONV(HEX(REVERSE(SUBSTRING(${column}, (4 * (${word})) + 1, 4))), 16, 10), 0) AS UNSIGNED)`;
}

/**
 * Validate a caller-supplied logical compiled extent before it is used for bounded projections.
 * bytes must be a nonnegative safe integer divisible by four; otherwise throw RangeError.
 * Zero is valid. This checks word alignment and representability only, without deciding the
 * current catalogue size, required layout or whether stored evidence is available.
 */
export function assertPermissionCompiledByteExtent(bytes: number): void {
    if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes % 4 !== 0) throw new RangeError('Invalid compiled permission byte extent');
}

/**
 * Build a bounded binary projection for one trusted policy alias and allow/deny column.
 * maxParameter names the separately bound maximum byte extent; it is trusted statement syntax,
 * not an external value. Oversized or NULL storage projects NULL as explicit unavailable evidence.
 * The helper does not bind the extent, validate the complete frame or turn absence into permission.
 */
export function permissionPolicySqlBytes(owner: string, kind: PermissionExplicitValue, maxParameter: string): string {
    return `CASE WHEN OCTET_LENGTH(${owner}.policy_${kind}) <= :${maxParameter}`
        + ` THEN BINARY ${owner}.policy_${kind} ELSE NULL END`;
}
