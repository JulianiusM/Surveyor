/**
 * Exercises the mounted Packing multipart decoder and generated creation and sparse metadata contracts.
 * Scalar fixtures assert admitted values and public field diagnostics without a database or upload.
 */

import {describe, expect, it} from 'vitest';
import {decodeApiMultipartData, validateApiInput} from '../../src/backend/modules/api/transport';
import {normalizeListMetadataPatch} from '../../src/backend/modules/entity/properties';

/** Form one creation data part with typed item fields and narrowly overridden raw inputs. */
function creationData(item: Record<string, unknown> = {}, root: Record<string, unknown> = {}) {
    return {title: '  Packing list  ', description: '  Packing description  ', eventId: null, permissions: {policies: [], groups: []},
        items: [{title: '  Tent  ', description: '', maxAssignees: 2, requiredByAll: true, ...item}], ...root};
}

/** Apply the same closed whole-form validation after the actual multipart JSON decoder. */
function validateCreation(data: string): unknown {
    const decoded = decodeApiMultipartData({data});
    validateApiInput('createPackingList', decoded);
    return decoded;
}

describe('Packing multipart creation input', () => {
    it('preserves admitted whitespace, typed numeric values and boolean fields', () => {
        const data = creationData();
        const exponent = JSON.stringify(data).replace('"maxAssignees":2', '"maxAssignees":2e0');
        expect(validateCreation(exponent)).toEqual({data});
        const singlePlace = creationData({maxAssignees: 1.0, requiredByAll: false});
        expect(validateCreation(JSON.stringify(singlePlace))).toEqual({data: singlePlace});
    });

    it('accepts explicit null and empty descriptions and requires the submitted fields', () => {
        for (const description of [null, '']) {
            const data = creationData({description}, {description});
            expect(validateCreation(JSON.stringify(data))).toEqual({data});
        }
        const omitted = creationData({description: undefined}, {description: undefined});
        expect(() => validateCreation(JSON.stringify(omitted))).toThrow(expect.objectContaining({
            code: 'VALIDATION_FAILED',
            fieldErrors: expect.arrayContaining([expect.objectContaining({pointer: '/data/description', code: 'required'}),
                expect.objectContaining({pointer: '/data/items/0/description', code: 'required'})]),
        }));
    });

    it.each([
        [{maxAssignees: '0x2'}, '/data/items/0/maxAssignees'],
        [{maxAssignees: '2e0'}, '/data/items/0/maxAssignees'],
        [{maxAssignees: 0}, '/data/items/0/maxAssignees'],
        [{maxAssignees: 1.5}, '/data/items/0/maxAssignees'],
        [{maxAssignees: 9007199254740992}, '/data/items/0/maxAssignees'],
        [{requiredByAll: 'yes'}, '/data/items/0/requiredByAll'],
        [{title: ''}, '/data/items/0/title'],
    ])('reports the declared field for rejected row input %j', (item, pointer) => {
        expect(() => validateCreation(JSON.stringify(creationData(item)))).toThrow(expect.objectContaining({
            code: 'VALIDATION_FAILED',
            fieldErrors: expect.arrayContaining([expect.objectContaining({pointer})]),
        }));
    });

    it('rejects unknown row fields and old mask input without returning submitted keys or values', () => {
        const unknownItem = creationData({privateItemField: 'private row value'});
        const unknownRoot = creationData({}, {defaultPermissions: {public: 1}});
        for (const [data, pointer] of [[unknownItem, '/data/items/0'], [unknownRoot, '/data']] as const) {
            expect(() => validateCreation(JSON.stringify(data))).toThrow(expect.objectContaining({
                code: 'VALIDATION_FAILED', fieldErrors: [expect.objectContaining({pointer, code: 'unknown',
                    diagnostic: expect.objectContaining({rule: 'additionalProperties'})})],
            }));
        }
    });

    it('keeps malformed JSON, missing rows and invalid Event identities distinct', () => {
        expect(() => validateCreation('{private-malformed-json')).toThrow(expect.objectContaining({code: 'INVALID_JSON'}));
        for (const [input, pointer] of [[{items: []}, '/data/items'], [{eventId: 'invalid-guid'}, '/data/eventId']] as const) {
            expect(() => validateCreation(JSON.stringify(creationData({}, input)))).toThrow(expect.objectContaining({
                code: 'VALIDATION_FAILED', fieldErrors: expect.arrayContaining([expect.objectContaining({pointer})]),
            }));
        }
        const spaces = creationData({title: '   '}, {title: '   '});
        expect(validateCreation(JSON.stringify(spaces))).toEqual({data: spaces});
    });

    it('enforces the creation title and description limits at both root and item', () => {
        const title = 'T'.repeat(255);
        const description = 'D'.repeat(65535);
        const limit = creationData({title, description}, {title, description});
        expect(() => validateCreation(JSON.stringify(limit))).not.toThrow();

        const tooLong = {title: title + 'T', description: description + 'D'};
        expect(() => validateCreation(JSON.stringify(creationData(tooLong, tooLong)))).toThrow(expect.objectContaining({
            code: 'VALIDATION_FAILED',
            fieldErrors: expect.arrayContaining(['/data/title', '/data/description', '/data/items/0/title', '/data/items/0/description']
                .map(pointer => expect.objectContaining({pointer}))),
        }));
    });

    it('reports root and row problems in one failed multipart request', () => {
        const data = creationData({title: undefined, maxAssignees: 0.5}, {title: ''});
        expect(() => validateCreation(JSON.stringify(data))).toThrow(expect.objectContaining({
            code: 'VALIDATION_FAILED',
            fieldErrors: expect.arrayContaining([
                expect.objectContaining({pointer: '/data/title'}),
                expect.objectContaining({pointer: '/data/items/0/title', code: 'required'}),
                expect.objectContaining({pointer: '/data/items/0/maxAssignees',
                    diagnostic: expect.objectContaining({rule: 'type', type: 'integer', row: 1})}),
                expect.objectContaining({pointer: '/data/items/0/maxAssignees',
                    diagnostic: expect.objectContaining({rule: 'minimum', limit: 1, row: 1})}),
            ]),
        }));
    });
});

describe('Packing sparse metadata input', () => {
    it.each([
        {title: '   '},
        {title: 'T'.repeat(256)},
        {description: 'D'.repeat(16001)},
        {description: 42},
        {},
        undefined,
        null,
        {title: ' ', description: false},
    ])('rejects invalid update fields in %j', body => {
        expect(() => validateApiInput('updatePackingMetadata', normalizeListMetadataPatch(body)))
            .toThrow(expect.objectContaining({code: 'VALIDATION_FAILED', status: 400}));
    });

    it('validates title and description lengths in Unicode code points', () => {
        const body = {title: '😀'.repeat(255), description: '😀'.repeat(16000)};
        const normalized = normalizeListMetadataPatch(body);
        expect(normalized).toEqual(body);
        expect(() => validateApiInput('updatePackingMetadata', normalized)).not.toThrow();
    });

    it('independently rejects an oversized description-only update', () => {
        const body = normalizeListMetadataPatch({description: 'D'.repeat(16001)});
        expect(() => validateApiInput('updatePackingDescription', body)).toThrow(expect.objectContaining({
            code: 'VALIDATION_FAILED', status: 400,
            fieldErrors: expect.arrayContaining([expect.objectContaining({pointer: '/description'})]),
        }));
    });
});
