import {describe, expect, it} from 'vitest';
import {
    decodePermissionIdentifier, decodePermissionWords, encodePermissionIdentifier, encodePermissionWords,
    permissionIdentifierTransformer, readStoredPermissionCanonical, storePermissionCanonical,
}
    from '../../src/backend/modules/database/utils/permissionPolicyEncoding';
import type {CanonicalPolicyDocument} from '../../src/types/PermissionTypes';
import {permissionCompiledFrame} from '../../src/backend/modules/database/services/PermissionStorageService';
import {
    PermissionCompiledStorageError,
} from '../../src/backend/modules/database/services/PermissionCompiledStorageError';

describe('catalogue-independent permission storage codec', () => {
    it('keeps every nullable raw field unavailable despite required storage fields', () => {
        const valid = {layout: 'surveyor-policy-words/le32/1', allow: Buffer.alloc(0), deny: Buffer.alloc(0)};
        for (const field of ['layout', 'allow', 'deny']) {
            expect(() => permissionCompiledFrame({...valid, [field]: null}, 0), field).toThrow(PermissionCompiledStorageError);
        }
        expect(permissionCompiledFrame(valid, 0)).toEqual({layout: valid.layout, allow: [], deny: []});
    });

    describe('shared exact UTF-8 identity codec', () => {
        const kind = 'capability';
        it.each(['Future.Key', 'Future.Key ', '第五责任', 'é', 'e\u0301', '\uFEFFleading', 'space \u0000 quoted\''])
        ('preserves every character and byte of %j', value => {
            const stored = encodePermissionIdentifier(value, kind);
            expect(stored).toEqual(Buffer.from(value, 'utf8'));
            expect(decodePermissionIdentifier(stored, kind)).toBe(value);
            const transformer = permissionIdentifierTransformer(kind);
            expect(transformer.to(value)).toEqual(stored);
            expect(transformer.from(stored)).toBe(value);
            expect(transformer.from(value)).toBe(value);
        });

        it.each(['capability', 'responsibility'] as const)('keeps the %s code-point capacity for four-byte characters and refuses longer logical values', kind => {
            const limit = kind === 'capability' ? 96 : 24;
            const value = '😀'.repeat(limit);
            const stored = encodePermissionIdentifier(value, kind);
            expect(stored.length).toBe(limit * 4);
            expect(decodePermissionIdentifier(stored, kind)).toBe(value);
            expect(permissionIdentifierTransformer(kind).from(value)).toBe(value);
            expect(() => encodePermissionIdentifier('x'.repeat(limit + 1), kind)).toThrow(TypeError);
            expect(() => permissionIdentifierTransformer(kind).from('x'.repeat(limit + 1))).toThrow(TypeError);
            expect(() => decodePermissionIdentifier(Buffer.from('x'.repeat(limit + 1)), kind)).toThrow(TypeError);
            expect(() => decodePermissionIdentifier(Buffer.alloc(limit * 4 + 1, 0x78), kind)).toThrow(TypeError);
        });

        it.each([Buffer.from([0xff]), Buffer.from([0xe2, 0x82])])
        ('refuses malformed UTF-8 rather than manufacturing an identity: %j', bytes => {
            expect(() => decodePermissionIdentifier(bytes, kind)).toThrow(TypeError);
            expect(() => permissionIdentifierTransformer(kind).from(bytes)).toThrow(TypeError);

            // A failed decode cannot leave stream state attached to the next row.
            expect(decodePermissionIdentifier(Buffer.from('valid'), kind)).toBe('valid');
        });

        it.each([null, 'Future.Key', new Uint8Array([0x78]), Buffer.alloc(0)])
        ('rejects missing or non-Buffer storage: %j', value => {
            expect(() => decodePermissionIdentifier(value, kind)).toThrow(TypeError);
        });

        it.each(['', '\uD800'])('refuses empty or malformed writer strings: %j', value => {
            expect(() => encodePermissionIdentifier(value, kind)).toThrow(TypeError);
            expect(() => permissionIdentifierTransformer(kind).from(value)).toThrow(TypeError);
        });
    });

    it('packs self-contained identity tuples and returns detached semantic cells without tracking', () => {
        const canonical: CanonicalPolicyDocument = {version: 1, cells: [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'description.read', responsibility: 'pass', value: 'deny'},
        ]};
        const stored = storePermissionCanonical(canonical);
        expect(stored).toEqual({version: 1, cells: [['resource.read', 'use', 'allow'], ['description.read', 'pass', 'deny']]});
        const decoded = readStoredPermissionCanonical(JSON.stringify(stored));
        expect(decoded).toEqual(canonical);
        expect(decoded).not.toBe(canonical);
        expect(decoded.cells[0]).not.toBe(canonical.cells[0]);
        expect(storePermissionCanonical({version: 1, cells: []})).toEqual({version: 1, cells: []});
    });

    it('preserves opaque future identities mechanically and leaves their applicability to the feature', () => {
        const stored = {version: 1, cells: [['future.capability', '第五责任', 'deny']]};
        expect(storePermissionCanonical(readStoredPermissionCanonical(stored))).toEqual(stored);
    });

    it.each([null, {version: 1, cells: {}}, {version: 2, cells: []}, {version: 1, cells: [], tracking: 1}, {version: 1, cells: Array(1)},
        {version: 1, cells: [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]},
        {version: 1, cells: [['resource.read', 'use', 'inherit']]},
        {version: 1, cells: [['resource.read', 'use', 'allow', 'tracking']]}, '{'])
    ('refuses malformed stored canonical data rather than omitting it: %j', value => {
        expect(() => readStoredPermissionCanonical(value)).toThrow();
    });

    it('refuses extra writer metadata rather than silently discarding cell evidence', () => {
        const unsupported = {version: 1, cells: [{capability: 'resource.read', responsibility: 'use', value: 'allow', createdAt: 'old'}]};
        expect(() => storePermissionCanonical(unsupported as CanonicalPolicyDocument)).toThrow();
        expect(() => storePermissionCanonical({version: 1, cells: Array(1)})).toThrow();
    });

    it('round-trips unsigned words, trims zero bytes and restores missing final bytes as zero', () => {
        expect(encodePermissionWords([0, 0])).toEqual(Buffer.alloc(0));
        expect(decodePermissionWords(Buffer.alloc(0))).toEqual([]);
        expect(encodePermissionWords([0x80])).toEqual(Buffer.from([0x80]));
        expect(encodePermissionWords([0x12345678, 0xffff_ffff, 0])).toEqual(Buffer.from([0x78, 0x56, 0x34, 0x12, 0xff, 0xff, 0xff, 0xff]));
        expect(decodePermissionWords(Buffer.from([0xff, 0xff, 0xff, 0xff, 0x80]))).toEqual([0xffff_ffff, 0x80]);
    });

    it('supports vectors beyond six words without changing the stored format or earlier words', () => {
        const words = Array<number>(9).fill(0);
        words[0] = 0xffff_ffff;
        words[8] = 0x8000_0000;
        const bytes = encodePermissionWords(words);
        expect(bytes.length).toBe(36);
        expect(decodePermissionWords(bytes)).toEqual(words);
        expect(decodePermissionWords(bytes.subarray(0, 4))).toEqual([0xffff_ffff]);
    });

    it.each([[-1], [0x1_0000_0000], [1.5], Array<number>(2)].map(words => ({words})))
    ('rejects invalid or missing words before producing persisted bytes: $words', ({words}) => {
        expect(() => encodePermissionWords(words)).toThrow(TypeError);
    });

    it.each([null, '00', new Uint8Array([0])].map(value => ({value})))('rejects non-Buffer physical vectors: $value', ({value}) => {
        expect(() => decodePermissionWords(value)).toThrow(TypeError);
    });
});
