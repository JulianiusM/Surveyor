/**
 * Exercises the permission storage boundary's pure resource-kind and UUID admission before storage predicates are
 * built.
 * Independent inputs protect nil/non-version-limited UUID values, case normalization and preservation of the caller's
 * original spelling.
 * Malformed, whitespace-suffixed and invented-kind inputs must fail through the actual production normalizer.
 * No schema, SQL, permission policy evaluation or live resource admission is established by these scalar checks.
 */

import type {PermissionResourceReference} from '../../src/types/server/PermissionTypes';
import {describe, expect, it} from 'vitest';
import {normalizePermissionResource} from '../../src/backend/modules/database/services/permissions/PermissionStorageService';

/**
 * Inspect the production storage normalizer before any resource predicate or database access is constructed.
 * Explicit valid UUID spellings retain their logical value while malformed identity or unsupported resource kind rejects.
 * These scalar checks prove no source existence, actor control, runtime grant or permission activation.
 */
describe('permission resource UUID admission', () => {

    /**
     * Pass either the nil UUID or the explicit mixed-case non-version-limited UUID through the actual resource normalizer.
     * Require the same Packing kind and lowercased UUID value without changing the supplied input object spelling.
     * The shared identity grammar classifies a complete value and does not reserve or discover a stored root.
     */
    it.each(['00000000-0000-0000-0000-000000000000',
        'AbCdEf00-0000-9000-8000-000000000001'])('captures the same 128-bit value for %s', resourceId => {

        // Retain the exact caller spelling before comparing its normalized logical value and input immutability.
        const input: PermissionResourceReference = {resourceType: 'packing', resourceId};
        expect(normalizePermissionResource(input)).toEqual({resourceType: 'packing', resourceId: resourceId.toLowerCase()});
        expect(input.resourceId).toBe(resourceId);
    });

    /**
     * Pass each explicit null, empty, opaque or trailing-space identity with the otherwise valid Packing kind.
     * Require TypeError from the actual normalizer before a storage predicate can be built.
     * The finite refusal matrix changes no input, SQL, source row or permission policy.
     */
    it.each([null, '', 'Opaque:resource', 'abcdef00-0000-4000-8000-000000000001 '])
        ('refuses an invalid resource identity before constructing storage predicates: %j', resourceId => {
            expect(() => normalizePermissionResource({resourceType: 'packing', resourceId} as PermissionResourceReference)).toThrow(TypeError);
        });

    /**
     * Supply a well-shaped literal UUID under an invented resource kind through the actual normalizer.
     * Require TypeError despite the independently valid identity spelling.
     * This isolates the existing finite application kind registry from UUID admission and performs no source lookup.
     */
    it('keeps application resource kinds under their existing runtime registry', () => {
        expect(() => normalizePermissionResource({resourceType: 'invented',
            resourceId: 'abcdef00-0000-4000-8000-000000000001'} as unknown as PermissionResourceReference)).toThrow(TypeError);
    });
});
