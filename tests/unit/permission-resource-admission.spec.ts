import type {PermissionResourceReference} from '../../src/types/PermissionPolicyTypes';
import {describe, expect, it} from 'vitest';
import {normalizePermissionResource} from '../../src/backend/modules/database/services/PermissionStorageService';

describe('permission resource UUID admission', () => {
    it.each(['00000000-0000-0000-0000-000000000000', 'FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF',
        'AbCdEf00-0000-4000-8000-000000000001'])('captures the same 128-bit value for %s', resourceId => {
        const input: PermissionResourceReference = {resourceType: 'packing', resourceId};
        expect(normalizePermissionResource(input)).toEqual({resourceType: 'packing', resourceId: resourceId.toLowerCase()});
        expect(input.resourceId).toBe(resourceId);
    });

    it.each([null, undefined, '', ' ', 'Opaque:resource', 1, {},
        'abcdef00-0000-4000-8000-000000000001 ', 'urn:uuid:abcdef00-0000-4000-8000-000000000001'])
    ('refuses an invalid resource identity before constructing storage predicates: %j', resourceId => {
        expect(() => normalizePermissionResource({resourceType: 'packing', resourceId} as PermissionResourceReference)).toThrow(TypeError);
    });

    it('keeps application resource kinds under their existing runtime registry', () => {
        expect(() => normalizePermissionResource({resourceType: 'invented',
            resourceId: 'abcdef00-0000-4000-8000-000000000001'} as unknown as PermissionResourceReference)).toThrow(TypeError);
    });
});
