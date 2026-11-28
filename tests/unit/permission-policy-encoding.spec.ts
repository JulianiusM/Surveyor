/**
 * Protects the shared physical permission codec used by storage writers/readers and ORM save-result hydration.
 * Exact Unicode identifiers, strict canonical tuples and compact little-endian unsigned words retain their
 * original evidence while malformed logical or raw input rejects. Independent literal text/tuple/byte fixtures
 * separate those mechanics from catalogue applicability and effective authority; the frame control covers
 * required physical fields and zero-byte storage. These pure cases persist no row, evaluate no actor or policy,
 * and leave installed-driver storage behavior to its own fixtures.
 */

import {describe, expect, it} from 'vitest';
import {
    decodePermissionIdentifier, decodePermissionWords, encodePermissionIdentifier, encodePermissionWords,
    permissionIdentifierTransformer, readStoredPermissionCanonical, storePermissionCanonical,
}
    from '../../src/backend/modules/database/utils/permissionPolicyEncoding';
import type {CanonicalPolicyDocument} from '../../src/types/server/PermissionTypes';
import {permissionCompiledFrame} from '../../src/backend/modules/database/services/permissions/PermissionStorageService';
import {PermissionCompiledStorageError} from '../../src/backend/modules/database/errors';

/**
 * Inspect the actual physical permission codec and storage-frame extractor without executing persistence or
 * effective evaluation. Independent text/tuple/byte fixtures distinguish required raw fields, exact symbolic
 * identity, strict stored representation and compact unsigned words. Catalogue applicability and supported
 * effective bits remain separate; the nine-word witness protects extension beyond an earlier size without
 * introducing a ceiling.
 */
describe('catalogue-independent permission storage codec', () => {

    /**
     * Replace each layout/Allow/Deny field of one empty physical frame with null and require the dedicated
     * storage error. Then require the complete nonnull empty frame to decode as two empty arrays at the
     * explicit zero-byte bound. This isolates physical extraction despite required schema fields; it
     * establishes no current layout identity, catalogue applicability or effective grant.
     */
    it('keeps every nullable raw field unavailable despite required storage fields', () => {
        const valid = {layout: 'surveyor-policy-words/le32/1', allow: Buffer.alloc(0), deny: Buffer.alloc(0)};

        // Vary one required physical field at a time while the other empty-frame fields remain valid.
        for (const field of ['layout', 'allow', 'deny']) {
            expect(() => permissionCompiledFrame({...valid, [field]: null}, 0), field).toThrow(PermissionCompiledStorageError);
        }

        // Retain the complete nonnull empty frame as a positive extraction control.
        expect(permissionCompiledFrame(valid, 0)).toEqual({layout: valid.layout, allow: [], deny: []});
    });

    /**
     * Inspect shared exact identifier encoding, strict Buffer decoding and the ORM adapter for
     * capability/responsibility keys. Literal case/space/Unicode/BOM/NUL values retain identity, independent
     * logical limits bound code points, and malformed input must refuse without poisoning a following valid
     * decode. The ORM alone admits already decoded valid strings during revisit; no catalogue membership, actor
     * or stored row is resolved.
     */
    describe('shared exact UTF-8 identity codec', () => {
        const kind = 'capability';

        /**
         * Encode each explicit opaque text fixture through the real capability codec and compare standard UTF-8
         * bytes independently. Require exact strict decode plus ORM write/read and already decoded string
         * revisit, preserving case, trailing space, composed/decomposed Unicode, BOM and embedded control/quote
         * text. These mechanical round trips neither normalize the key nor require it to exist in the
         * permission catalogue.
         */
        it.each(['Future.Key', 'Future.Key ', '第五责任', 'é', 'e\u0301', '\uFEFFleading', 'space \u0000 quoted\''])
        ('preserves every character and byte of %j', value => {
            const stored = encodePermissionIdentifier(value, kind);
            expect(stored).toEqual(Buffer.from(value, 'utf8'));
            expect(decodePermissionIdentifier(stored, kind)).toBe(value);

            // Inspect ORM write/read and already decoded string revisit separately from strict Buffer decoding.
            const transformer = permissionIdentifierTransformer(kind);
            expect(transformer.to(value)).toEqual(stored);
            expect(transformer.from(stored)).toBe(value);
            expect(transformer.from(value)).toBe(value);
        });

        /**
         * Use independent literal limits of 96 capability or 24 responsibility code points with a four-byte
         * emoji at every position. Require exact byte capacity and direct/ORM round trips, then refuse too many
         * ASCII code points and a Buffer beyond the physical four-bytes-per-point bound. Logical key limits are
         * separate from catalogue cardinality; validation must preserve the admitted text rather than truncate
         * it.
         */
        it.each(['capability', 'responsibility'] as const)('keeps the %s code-point capacity for four-byte characters and refuses longer logical values', kind => {
            const limit = kind === 'capability' ? 96 : 24;
            const value = '😀'.repeat(limit);
            const stored = encodePermissionIdentifier(value, kind);
            expect(stored.length).toBe(limit * 4);
            expect(decodePermissionIdentifier(stored, kind)).toBe(value);
            expect(permissionIdentifierTransformer(kind).from(value)).toBe(value);

            // Challenge logical code-point overflow independently on writer, ORM revisit and an otherwise byte-bounded Buffer.
            expect(() => encodePermissionIdentifier('x'.repeat(limit + 1), kind)).toThrow(TypeError);
            expect(() => permissionIdentifierTransformer(kind).from('x'.repeat(limit + 1))).toThrow(TypeError);
            expect(() => decodePermissionIdentifier(Buffer.from('x'.repeat(limit + 1)), kind)).toThrow(TypeError);

            // Exercise an oversized physical Buffer alongside the byte-bounded logical overflow cases above.
            expect(() => decodePermissionIdentifier(Buffer.alloc(limit * 4 + 1, 0x78), kind)).toThrow(TypeError);
        });

        /**
         * Pass each explicit illegal-byte or incomplete multibyte Buffer through both the strict decoder and
         * ORM adapter. Require TypeError rather than replacement characters, then require the same shared
         * decoder to read the following valid literal. This finite recovery witness observes ordinary
         * nonstreaming decode and creates no stored source or replacement identity.
         */
        it.each([Buffer.from([0xff]), Buffer.from([0xe2, 0x82])])
        ('refuses malformed UTF-8 rather than manufacturing an identity: %j', bytes => {
            expect(() => decodePermissionIdentifier(bytes, kind)).toThrow(TypeError);
            expect(() => permissionIdentifierTransformer(kind).from(bytes)).toThrow(TypeError);

            // A failed decode cannot leave stream state attached to the next row.
            expect(decodePermissionIdentifier(Buffer.from('valid'), kind)).toBe('valid');
        });

        /**
         * Supply null, text, a plain Uint8Array or an empty Buffer to the actual strict identifier reader.
         * Require TypeError for every supplied physical representation, including text that would otherwise be
         * a valid logical key. This raw boundary remains narrower than the ORM adapter's explicit already
         * decoded string revisit.
         */
        it.each([null, 'Future.Key', new Uint8Array([0x78]), Buffer.alloc(0)])
        ('rejects missing or non-Buffer storage: %j', value => {
            expect(() => decodePermissionIdentifier(value, kind)).toThrow(TypeError);
        });

        /**
         * Supply the empty string and an isolated high surrogate as logical identifier inputs. Require both the
         * strict writer and ORM decoded-string revisit to reject with TypeError before manufacturing
         * valid-looking bytes or text. The two literal failures preserve the shared well-formed, nonempty
         * identifier boundary without consulting catalogue declarations.
         */
        it.each(['', '\uD800'])('refuses empty or malformed writer strings: %j', value => {
            expect(() => encodePermissionIdentifier(value, kind)).toThrow(TypeError);
            expect(() => permissionIdentifierTransformer(kind).from(value)).toThrow(TypeError);
        });
    });

    /**
     * Pack two independently authored semantic cells into the exact version-one capability/responsibility/value
     * tuple literal. Decode its serialized form and require equal semantic data with a different document and
     * first-cell reference, then retain the empty writer control. This checks the physical canonical
     * representation and detachment, not permission compilation, catalogue applicability or row tracking.
     */
    it('packs self-contained identity tuples and returns detached semantic cells without tracking', () => {
        const canonical: CanonicalPolicyDocument = {version: 1, cells: [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'description.read', responsibility: 'pass', value: 'deny'},
        ]};
        const stored = storePermissionCanonical(canonical);
        expect(stored).toEqual({version: 1, cells: [['resource.read', 'use', 'allow'], ['description.read', 'pass', 'deny']]});

        // Decode the serialized tuple envelope and inspect exact semantic equality plus original document/cell detachment.
        const decoded = readStoredPermissionCanonical(JSON.stringify(stored));
        expect(decoded).toEqual(canonical);
        expect(decoded).not.toBe(canonical);
        expect(decoded.cells[0]).not.toBe(canonical.cells[0]);

        // Retain empty policy representation without introducing an explicit Inherit cell.
        expect(storePermissionCanonical({version: 1, cells: []})).toEqual({version: 1, cells: []});
    });

    /**
     * Decode and repack the explicit future capability and Unicode responsibility tuple through the actual
     * canonical codec. Require the exact original stored envelope and tuple values to survive. Mechanical
     * well-formed identity preservation does not admit an undeclared capability or responsibility into
     * effective evaluation.
     */
    it('preserves opaque future identities mechanically and leaves their applicability to the feature', () => {
        const stored = {version: 1, cells: [['future.capability', '第五责任', 'deny']]};
        expect(storePermissionCanonical(readStoredPermissionCanonical(stored))).toEqual(stored);
    });

    /**
     * Pass the explicit malformed envelope/version/cell/tuple/value or JSON input to the actual stored
     * canonical reader. Require rejection for each supplied case, including sparse cells, semantic-object
     * storage, explicit Inherit and extra tuple metadata. The preserved broad throwing assertion neither
     * selects a particular exception class nor permits malformed evidence to become an empty policy.
     */
    it.each([null, {version: 1, cells: {}}, {version: 2, cells: []}, {version: 1, cells: [], tracking: 1}, {version: 1, cells: Array(1)},
        {version: 1, cells: [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]},
        {version: 1, cells: [['resource.read', 'use', 'inherit']]},
        {version: 1, cells: [['resource.read', 'use', 'allow', 'tracking']]}, '{'])
    ('refuses malformed stored canonical data rather than omitting it: %j', value => {
        expect(() => readStoredPermissionCanonical(value)).toThrow();
    });

    /**
     * Supply a semantic writer cell containing unsupported createdAt evidence and require the real canonical
     * writer to reject it. Challenge a sparse writer cell array separately so missing cells cannot be skipped
     * during packing. Both original throwing assertions preserve refusal without silently dropping metadata or
     * partially encoding a document.
     */
    it('refuses extra writer metadata rather than silently discarding cell evidence', () => {
        const unsupported = {version: 1, cells: [{capability: 'resource.read', responsibility: 'use', value: 'allow', createdAt: 'old'}]};
        expect(() => storePermissionCanonical(unsupported as CanonicalPolicyDocument)).toThrow();

        // Sparse writer input must also reject rather than skip a missing cell.
        expect(() => storePermissionCanonical({version: 1, cells: Array(1)})).toThrow();
    });

    /**
     * Compare real word encoding/decoding with explicit independent little-endian byte and unsigned numeric
     * vectors. Protect all-zero omission, one retained low byte, full maximum unsigned words, trailing
     * zero-word removal and zero high-byte restoration in a partial final word. The codec defines physical
     * representation only; it does not interpret supported bits, layout compatibility or Allow/Deny meaning.
     */
    it('round-trips unsigned words, trims zero bytes and restores missing final bytes as zero', () => {

        // An all-zero suffix has no retained physical bytes and an empty Buffer decodes to no explicit words.
        expect(encodePermissionWords([0, 0])).toEqual(Buffer.alloc(0));
        expect(decodePermissionWords(Buffer.alloc(0))).toEqual([]);

        // A nonzero low byte survives while its zero high bytes remain omitted.
        expect(encodePermissionWords([0x80])).toEqual(Buffer.from([0x80]));

        // Compare independent multibyte unsigned expectations and partial-final-word restoration.
        expect(encodePermissionWords([0x12345678, 0xffff_ffff, 0])).toEqual(Buffer.from([0x78, 0x56, 0x34, 0x12, 0xff, 0xff, 0xff, 0xff]));
        expect(decodePermissionWords(Buffer.from([0xff, 0xff, 0xff, 0xff, 0x80]))).toEqual([0xffff_ffff, 0x80]);
    });

    /**
     * Construct nine explicit logical positions with an all-ones first word and a high bit only in the last
     * word. Require this fixture's 36 bytes and exact decoded vector, then independently decode the four-byte
     * first prefix. This extension witness protects the earlier prefix without declaring nine words or any byte
     * count a production capacity limit.
     */
    it('supports vectors beyond six words without changing the stored format or earlier words', () => {
        const words = Array<number>(9).fill(0);
        words[0] = 0xffff_ffff;
        words[8] = 0x8000_0000;

        // This nine-word fixture retains a nonzero last high byte, so its exact encoded length is thirty-six bytes.
        const bytes = encodePermissionWords(words);
        expect(bytes.length).toBe(36);
        expect(decodePermissionWords(bytes)).toEqual(words);

        // The unchanged initial four bytes must still decode to the original all-ones first word.
        expect(decodePermissionWords(bytes.subarray(0, 4))).toEqual([0xffff_ffff]);
    });

    /**
     * Unwrap each named row containing a negative, out-of-uint32, fractional or sparse logical vector. Require
     * TypeError from the actual encoder before any result bytes are returned. Named rows keep the entire vector
     * as one runner argument, including its sparse holes; no database write or catalogue validation occurs.
     */
    it.each([[-1], [0x1_0000_0000], [1.5], Array<number>(2)].map(

        /**
         * Wrap this invalid words payload in a named table row before Vitest receives it. Retain the original
         * reference so an array remains one argument and sparse holes survive the real encoder refusal
         * path. This adapter constructs no expected codec output and performs no validation itself.
         */
        words => ({words})))
    ('rejects invalid or missing words before producing persisted bytes: $words', ({words}) => {
        expect(() => encodePermissionWords(words)).toThrow(TypeError);
    });

    /**
     * Unwrap each named null, text or plain Uint8Array representation and pass it to the actual word decoder.
     * Require TypeError even where the value could otherwise be interpreted as a byte representation. No
     * coercion, catalogue projection or storage access is introduced by this finite raw-input matrix.
     */
    it.each([null, '00', new Uint8Array([0])].map(

        /**
         * Wrap each unconverted physical payload in a named value row for Vitest's case label and single input
         * argument. Preserve null, text and the plain Uint8Array for the actual decoder to inspect. This adapter
         * constructs no expected output and performs no validation or byte coercion itself.
         */
        value => ({value})))('rejects non-Buffer physical vectors: $value', ({value}) => {
        expect(() => decodePermissionWords(value)).toThrow(TypeError);
    });
});
