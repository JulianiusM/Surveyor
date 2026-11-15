/**
 * Protects deliberate native Packing form and metadata admission behavior while the versioned transport retains its
 * own contract.
 * Actual preprocessing preserves whitespace, legacy unknown item fields and existing numeric/boolean coercion, with
 * independently stated errors and submitted redisplay data.
 * Metadata cases distinguish native UTF16 lengths from generated code-point limits and reject malformed structure
 * before any persistence call.
 * The suite invokes production adapters and validators with scalar fixtures; it creates no list, item, assignment or
 * database connection.
 */

import { normalizeListMetadataPatch as normalizePackingMetadataPatch } from '../../src/backend/controller/entity/properties';
import {describe, expect, it} from 'vitest';
import * as packingController from '../../src/backend/controller/packingController';
import {APIError} from '../../src/backend/modules/lib/errors';
import {ValidationError} from '../../src/backend/modules/lib/errors';
import {ApiProblem} from '../../src/backend/modules/api/errors';

import {validateApiInput} from '../../src/backend/modules/api/transport';

/**
 * Build native Packing form strings with one JSON-serialized item and explicit root/item overrides.
 * Defaults deliberately include whitespace, exponent quantity and uppercase boolean text so production preprocessing
 * owns their compatibility behavior.
 * Overrides replace the selected scalar fields; this helper performs no normalization, creation request or
 * persistence.
 */
function form(item: Record<string, unknown> = {}, root: Record<string, unknown> = {}) {
    return {title: '  Native list  ', description: '  Native description  ', event_id: '',
        items: JSON.stringify([{title: '  Tent  ', description: '', maxAssignees: '2e0', requiredByAll: 'TRUE', ...item}]), ...root};
}

/**
 * Inspect the existing native Packing creation form parser independently of versioned request schemas.
 * Serialized row fixtures retain original whitespace, Joi coercion, unknown fields and combined redisplay diagnostics.
 * No successful list creation or persistence is performed; versioned callers later share business owners through their own input boundary.
 */
describe('original native packing creation contract', () => {

    /**
     * Parse the native serialized form with an unknown legacy row field and exponent quantity/uppercase boolean text.
     * Require original whitespace and the independently expected numeric/boolean values, including a second decimal-string/false variant.
     * The actual parser retains unknown row data without executing creation or adopting metadata length limits.
     */
    it('preserves native whitespace, decimal/exponent and boolean coercion, and unknown item fields', () => {
        const parsed = packingController.preprocessCreate(form({legacyField: 'retained'}));

        // The first parser result preserves native whitespace/legacy fields; the second isolates decimal and false coercion.
        expect(parsed).toMatchObject({title: '  Native list  ', description: '  Native description  ', eventId: null,
            items: [{title: '  Tent  ', description: '', maxAssignees: 2, requiredByAll: true, legacyField: 'retained'}]});
        expect(packingController.preprocessCreate(form({maxAssignees: '1.0', requiredByAll: 'false'})).items[0])
            .toMatchObject({maxAssignees: 1, requiredByAll: false});
    });

    /**
     * Compare omitted and blank root descriptions with explicit null root and item descriptions.
     * Require the native optional blanks to normalize to null and the exact original string errors for explicit nulls.
     * Root and serialized item validation remain independently observed before any creation call.
     */
    it('keeps omitted and blank root descriptions optional while rejecting explicit null descriptions', () => {
        expect(packingController.preprocessCreate(form({}, {description: undefined})).description).toBeNull();
        expect(packingController.preprocessCreate(form({}, {description: ''})).description).toBeNull();

        // Explicit null remains a native type error independently for root and serialized row descriptions.
        expect(() => packingController.preprocessCreate(form({}, {description: null})))
            .toThrow('"description" must be a string');
        expect(() => packingController.preprocessCreate(form({description: null})))
            .toThrow('"items[0].description" must be a string');
    });

    /**
     * Use item as a supplied invalid native row override and message as its independent exact error text.
     * Require the actual parser to throw ValidationError with the native template and the unchanged submitted body for redisplay.
     * Unexpected admission deliberately throws a different class so it cannot satisfy the rejection assertions.
     */
    it.each([
        [{maxAssignees: '0x2'}, '"items[0].maxAssignees" must be a number'],
        [{maxAssignees: 0}, '"items[0].maxAssignees" must be greater than or equal to 1'],
        [{maxAssignees: 1.5}, '"items[0].maxAssignees" must be an integer'],
        [{maxAssignees: '9007199254740993'}, '"items[0].maxAssignees" must be a safe number'],
        [{requiredByAll: 'yes'}, '"items[0].requiredByAll" must be a boolean'],
        [{title: ''}, '"items[0].title" is not allowed to be empty'],
    ])('retains the native field error and submitted redisplay data for %j', (item, message) => {
        const body = form(item);

        // Observe the actual parser failure and its retained form body; unexpected acceptance cannot imitate ValidationError.
        try {
            packingController.preprocessCreate(body);
            throw new Error('Invalid native form was accepted');
        } catch (error) {
            expect(error).toBeInstanceOf(ValidationError);
            expect(error).toMatchObject({template: 'packing/packing-create', message, data: {body}});
        }
    });

    /**
     * Submit malformed item JSON, an empty row list and an invalid Event GUID to the native parser.
     * Require their literal original diagnostics, then separately prove that whitespace-only titles retain native compatibility.
     * These inputs challenge decoding and required structure without invoking versioned transport or persistence.
     */
    it('retains malformed JSON and required-row errors without trimming whitespace titles', () => {
        expect(() => packingController.preprocessCreate(form({}, {items: 'invalid json'}))).toThrow('Invalid items JSON');
        expect(() => packingController.preprocessCreate(form({}, {items: '[]'}))).toThrow('"items" must contain at least 1 items');
        expect(() => packingController.preprocessCreate(form({}, {event_id: 'invalid-guid'}))).toThrow('"event_id" must be a valid GUID');

        // Whitespace-only titles remain a separate accepted native compatibility witness.
        expect(packingController.preprocessCreate(form({title: '   '}, {title: '   '})).title).toBe('   ');
    });

    /**
     * Supply 256-character titles and 16001-character descriptions at both native root and row levels.
     * Require the parser to retain those exact values under its existing unbounded creation-string rules.
     * The separate metadata maxima must not silently narrow native creation compatibility.
     */
    it('retains the original unbounded creation strings instead of adopting metadata maxima', () => {
        const title = 'T'.repeat(256);
        const description = 'D'.repeat(16001);

        // Both root and row strings must survive actual creation preprocessing at the same explicit lengths.
        const parsed = packingController.preprocessCreate(form({title, description}, {title, description}));
        expect(parsed).toMatchObject({title, description, items: [{title, description}]});
    });

    /**
     * Combine an empty root title, missing item title and a fractional quantity below its minimum.
     * Require the exact joined native diagnostic order, including both independent quantity rule failures.
     * The expected error strings are literal and do not come from the generated API catalog.
     */
    it('keeps mixed root, required-row, scalar and multiple-rule failures in the original native schema order', () => {
        const body = form({}, {title: '', items: JSON.stringify([
                {description: '', maxAssignees: 0.5, requiredByAll: false},
            ])});

        // The literal diagnostic sequence independently protects root-before-row and multiple-rule ordering.
        expect(() => packingController.preprocessCreate(body)).toThrow([
            '"title" is not allowed to be empty',
            '"items[0].title" is required',
            '"items[0].maxAssignees" must be an integer',
            '"items[0].maxAssignees" must be greater than or equal to 1',
        ].join(', '));
    });
});

/**
 * Inspect native Packing metadata rejection before its actual shared persistence owner is reached.
 * Literal original diagnostics and astral-text boundaries distinguish UTF16 Joi lengths from generated code-point validation.
 * The separate generated adapter is exercised only for explicitly supplied versionedAccepts controls, without changing either contract.
 */
describe('original native packing metadata diagnostics', () => {

    /**
     * Use body and message as native metadata input and exact diagnostic, with a minimal unused persisted-identity shape.
     * Require the original APIError/status/data and reject accidental ApiProblem substitution before a DBAL operation can start.
     * For versionedAccepts controls only, separately require unchanged normalization and generated validation of astral code-point input.
     */
    it.each([
        [{title: '   '}, '"title" is not allowed to be empty', false],
        [{title: 'T'.repeat(256)}, '"title" length must be less than or equal to 255 characters long', false],
        [{title: '\u{1F600}'.repeat(128)}, '"title" length must be less than or equal to 255 characters long', true],
        [{description: 'D'.repeat(16001)}, '"description" length must be less than or equal to 16000 characters long', false],
        [{description: '\u{1F600}'.repeat(8001)}, '"description" length must be less than or equal to 16000 characters long', true],
        [{description: 42}, '"description" must be a string', false],
        [{}, '"value" must have at least 1 key', false],
        [undefined, '"value" is required', false],
        [null, '"value" must be of type object', false],
        [{title: ' ', description: false}, '"title" is not allowed to be empty. "description" must be a string', false],
    ] as const)('retains the original native diagnostic for %j without starting persistence', async (body, message, versionedAccepts) => {

        // These independently recorded literals come from the original native controller,
        // not the generated API catalog. Invalid structure is rejected before a DBAL call.
        const entity = {id: '11111111-1111-4111-8111-111111111111', title: 'Native metadata',
            ownerId: '22222222-2222-4222-8222-222222222222'};
        try {
            await packingController.updateProperties(entity, body);
            throw new Error('Invalid native metadata was accepted');
        } catch (error) {
            expect(error).toBeInstanceOf(APIError);
            expect(error).not.toBeInstanceOf(ApiProblem);
            expect(error).toMatchObject({status: 400, message, data: {}});
        }

        // Original Joi counts UTF-16 units. The separate v1 schema counts code
        // points, so the same astral boundary is accepted only by that adapter.
        if (versionedAccepts) {
            const normalized = normalizePackingMetadataPatch(body);
            expect(normalized).toEqual(body);
            expect(() => validateApiInput('updatePackingMetadata', normalized)).not.toThrow();
        }
    });

    /**
     * Send an oversized inline description through the actual native controller entry with an otherwise unused identity.
     * Require the exact original description-length APIError and empty public data before persistence can start.
     * This scalar refusal does not establish successful mutation, Session admission or generated transport behavior.
     */
    it('keeps the native inline-description diagnostic independently of its versioned transport', async () => {

        // The oversized scalar must reject at native normalization before the supplied identity could trigger a database lookup.
        await expect(packingController.updateDescription('unused-before-validation', {description: 'D'.repeat(16001)}))
            .rejects.toMatchObject({status: 400,
                message: '"description" length must be less than or equal to 16000 characters long', data: {}});
    });
});
