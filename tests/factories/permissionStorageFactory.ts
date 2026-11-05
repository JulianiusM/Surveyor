import type {PermissionResourceType} from '../../src/types/PermissionPolicyTypes';
import type {PermissionStoredDecision} from '../../src/types/PermissionStorageTypes';
import {compilePermissionPolicy} from '../../src/backend/modules/permissions/compilation';
import {permissionPreparedColumns} from '../../src/backend/modules/database/services/PermissionStorageService';

/** Real writer output for deliberately physical ORM fixtures; ordinary commands use the feature writer.
 * This does not mock metadata or persist data, and gives retained-key fixtures the same finite compiled format. */
export function inlinePolicyData(type: PermissionResourceType, cells: readonly PermissionStoredDecision[] = []) {
    return permissionPreparedColumns(compilePermissionPolicy(type, cells));
}
