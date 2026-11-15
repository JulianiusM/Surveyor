/**
 * Reads complete fixture permission-source evidence through the production compiled-source loader.
 * Requests include every currently declared pair so integration assertions can inspect local/upstream provenance
 * without adding a second canonical-policy reader.
 * The caller supplies an already-owned manager, recipient and resources; inspection disclosure is an explicit option.
 * This helper does not open a schema, assemble effective grants independently or activate the normalized permission
 * path.
 */

import type {EntityManager} from 'typeorm';
import type {PermissionRecipient, PermissionResourceReference, PermissionSourceLoad} from '../../src/types/server/PermissionTypes';
import {PERMISSION_COMPILED_PAIRS} from '../../src/backend/modules/permissions/evaluation/compilation';
import {loadCompiledPermissionSources} from '../../src/backend/modules/permissions/reading/sources';

/**
 * Load the production compiled-source evidence for supplied resources and one explicit recipient on the caller's
 * manager.
 * Every current declared pair is requested so source tests can inspect complete local/upstream provenance;
 * includeInspection controls protected inspection evidence.
 * The loader's real success/failure representation is returned unchanged, with no independent grant evaluation, schema
 * initialization or activation.
 */
export function loadFullPermissionSourcesForTest(resources: readonly PermissionResourceReference[], recipient: PermissionRecipient,
    manager: EntityManager, includeInspection = true): Promise<readonly PermissionSourceLoad[]> {

    // The production dispatcher normally captures a consumer's finite subset. These
    // internal source fixtures deliberately inspect every declared bit and its provenance.
    const requests = resources.map(resource => ({resource, context: 'ordinary' as const, pairs: PERMISSION_COMPILED_PAIRS}));
    return loadCompiledPermissionSources(requests, recipient, manager, includeInspection);
}
