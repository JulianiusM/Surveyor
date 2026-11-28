/**
 * Supplies writer-produced inline policy columns for integration fixtures that deliberately construct physical rows.
 * The production compiler and storage-column adapter remain the only encoding implementation; this helper merely
 * combines their returned values.
 * It performs no persistence or admission and must not replace the guarded feature writer in application commands.
 * Physical identity/encoding tests use this factory to vary stored evidence while keeping canonical/compiled
 * preparation coherent.
 */

import type {PermissionResourceType, PermissionStoredDecision} from '../../src/types/server/PermissionTypes';

import {compilePermissionPolicy} from '../../src/backend/modules/permissions/evaluation/compilation';
import {permissionPreparedColumns} from '../../src/backend/modules/database/services/permissions/PermissionStorageService';

/**
 * Prepare canonical/compiled inline policy columns for an explicitly supplied resource type and optional stored cells.
 * The production compiler and storage adapter perform their normal validation and encoding; this factory writes
 * nothing and adds no permission decisions.
 * Use it only for deliberately physical integration fixtures; ordinary application commands retain the guarded feature
 * writer.
 */
export function inlinePolicyData(type: PermissionResourceType, cells: readonly PermissionStoredDecision[] = []) {
    return permissionPreparedColumns(compilePermissionPolicy(type, cells));
}
