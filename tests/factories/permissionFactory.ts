import type {PermissionBodyCase} from '../../src/types/TestPermissionTypes';
import {PERM, toMaskFromBodyValue} from '../../src/backend/modules/lib/permissions';

export function createPermissionBodyCase(overrides: Partial<PermissionBodyCase> = {}): PermissionBodyCase {
    const baseCase: PermissionBodyCase = {
        description: 'converts a posted permission key into a permission mask',
        input: 'ACCESS_VIEW',
        expectedMask: PERM.ACCESS_VIEW,
    };

    return {
        ...baseCase,
        ...overrides,
    };
}
