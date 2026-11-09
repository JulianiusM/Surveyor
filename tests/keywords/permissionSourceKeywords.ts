import type {EntityManager} from 'typeorm';
import type {
    PermissionRecipient, PermissionResourceReference, PermissionSourceLoad,
} from '../../src/types/PermissionTypes';
import {PERMISSION_COMPILED_PAIRS} from '../../src/backend/modules/permissions/compilation';
import {loadCompiledPermissionSources} from '../../src/backend/modules/permissions/sources';

/** Observe complete fixture source facts through the same compiled loader used by the evaluator.
 * Supplying all declared pairs retains local and upstream assertions without a second canonical reader. */
export function loadFullPermissionSourcesForTest(resources: readonly PermissionResourceReference[], recipient: PermissionRecipient,
    manager: EntityManager, includeInspection = true): Promise<readonly PermissionSourceLoad[]> {

    // The production dispatcher normally captures a consumer's finite subset. These
    // internal source fixtures deliberately inspect every declared bit and its provenance.
    const requests = resources.map(resource => ({resource, context: 'ordinary' as const, pairs: PERMISSION_COMPILED_PAIRS}));
    return loadCompiledPermissionSources(requests, recipient, manager, includeInspection);
}
