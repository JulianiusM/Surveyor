import type {PermissionExplicitValue} from '../../../../types/PermissionPolicyTypes';
import type {CanonicalPolicyDocument} from '../../../../types/PermissionCompiledTypes';
import type {StoredCanonicalPolicyDocument, StoredCanonicalPermissionCell} from '../../../../types/PermissionCompiledTypes';
import type {PermissionIdentifierKind} from '../../../../types/PermissionPolicyTypes';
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

/** Encode one exact symbolic identifier; no case, whitespace or Unicode normalization changes its identity. */
export function encodePermissionIdentifier(value: unknown, kind: PermissionIdentifierKind): Buffer {
    if (!isPermissionIdentifier(value, kind)) throw new TypeError('Invalid permission identifier');
    return Buffer.from(value, 'utf8');
}

/** Decode only bounded, valid UTF-8 bytes; corrupt storage never becomes a replacement-character identity. */
export function decodePermissionIdentifier(value: unknown, kind: PermissionIdentifierKind): string {
    if (!Buffer.isBuffer(value) || value.length === 0 || value.length > PERMISSION_IDENTIFIER_BYTE_LIMITS[kind]) {
        throw new TypeError('Invalid binary permission identifier');
    }
    const identifier = identifierDecoder.decode(value);
    if (!isPermissionIdentifier(identifier, kind)) throw new TypeError('Invalid permission identifier');
    return identifier;
}

/** Keep entity-facing identifiers as strings while native ORM persistence owns their exact binary keys. */
export function permissionIdentifierTransformer(kind: PermissionIdentifierKind): ValueTransformer {
    return {to: value => encodePermissionIdentifier(value, kind), from: value => {
        // ORM save-result hydration can revisit a primary key already decoded to its logical value.
        // Raw source projections still call the strict Buffer-only decoder directly.
        if (typeof value === 'string') {
            if (!isPermissionIdentifier(value, kind)) throw new TypeError('Invalid permission identifier');
            return value;
        }
        return decodePermissionIdentifier(value, kind);
    }};
}

/** Validate the storage envelope without interpreting catalogue applicability or compiling policy authority. */
function canonicalEnvelope(value: unknown): unknown[] {
    const document: unknown = typeof value === 'string' ? JSON.parse(value) : value;
    if (!document || typeof document !== 'object' || Array.isArray(document)
        || !('version' in document) || document.version !== 1 || !('cells' in document) || !Array.isArray(document.cells)
        || Object.keys(document).some(key => key !== 'version' && key !== 'cells')) {
        throw new TypeError('Invalid stored canonical permission envelope');
    }
    return document.cells;
}

/** Pack the writer's finite cell DTO as self-contained tuples, preserving every identity/value and its order. */
export function storePermissionCanonical(document: CanonicalPolicyDocument): StoredCanonicalPolicyDocument {
    const cells = Array.from(canonicalEnvelope(document), (cell): StoredCanonicalPermissionCell => {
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

/** Unpack persisted tuples to the existing semantic DTO; malformed retained state never becomes an empty policy. */
export function readStoredPermissionCanonical(value: unknown): CanonicalPolicyDocument {
    const cells = Array.from(canonicalEnvelope(value), cell => {
        if (!Array.isArray(cell) || cell.length !== 3 || !isPermissionIdentifier(cell[0], 'capability')
            || !isPermissionIdentifier(cell[1], 'responsibility') || cell[2] !== 'allow' && cell[2] !== 'deny') {
            throw new TypeError('Invalid stored canonical permission tuple');
        }
        // Only the physical tuple is decoded here. The feature validates these exact finite identities.
        return {capability: cell[0], responsibility: cell[1], value: cell[2] as PermissionExplicitValue};
    });
    return {version: 1, cells};
}

/** Encode unsigned logical words in little-endian bytes; a zero suffix requires no physical storage. */
export function encodePermissionWords(words: readonly number[]): Buffer {
    if (!Array.isArray(words)) throw new TypeError('Permission vectors require an array');
    for (const word of words) {
        // Iteration visits sparse holes as undefined; a missing word cannot be silently coerced to zero.
        if (!Number.isInteger(word) || word < 0 || word > 0xffff_ffff) throw new TypeError('Permission vectors require unsigned 32-bit words');
    }
    let length = words.length;
    while (length && words[length - 1] === 0) length--;
    const stored = Buffer.allocUnsafe(length * 4);
    for (let index = 0; index < length; index++) stored.writeUInt32LE(words[index]!, index * 4);
    // Trim bytes too: decoding a final partial word restores its absent high bytes as zero.
    let bytes = stored.length;
    while (bytes && stored[bytes - 1] === 0) bytes--;
    return bytes === stored.length ? stored : Buffer.from(stored.subarray(0, bytes));
}

/** Decode physical binary data only; the feature separately validates format, supported bits and overlap. */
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

/** Read one unsigned LE32 word in SQL from a trusted alias/index expression, without catalogue meaning. */
export function permissionPolicySqlWord(owner: string, kind: PermissionExplicitValue, word: number | string): string {
    if (typeof word === 'number' && (!Number.isSafeInteger(word) || word < 0)) throw new RangeError('Invalid permission word index');
    const column = `${owner}.policy_${kind}`;
    // BLOB substrings reverse bytes, so hexadecimal conversion reads the chunk as one LE32 value.
    // Empty/partial suffixes restore zero high bytes; complete-frame preflight still rejects NULL storage.
    return `CAST(COALESCE(CONV(HEX(REVERSE(SUBSTRING(${column}, (4 * (${word})) + 1, 4))), 16, 10), 0) AS UNSIGNED)`;
}

/** Validate a caller-supplied logical word extent without owning catalogue size or semantics. */
export function assertPermissionCompiledByteExtent(bytes: number): void {
    if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes % 4 !== 0) throw new RangeError('Invalid compiled permission byte extent');
}

/** Project only representable bytes before driver transfer; null remains explicit unavailable evidence.
 * Alias/parameter names are trusted statement syntax; the actual extent is bound separately by its query owner. */
export function permissionPolicySqlBytes(owner: string, kind: PermissionExplicitValue, maxParameter: string): string {
    return `CASE WHEN OCTET_LENGTH(${owner}.policy_${kind}) <= :${maxParameter}`
        + ` THEN BINARY ${owner}.policy_${kind} ELSE NULL END`;
}
