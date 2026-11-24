/**
 * Prepares the real generated input-validator modules needed by selected browser behavior fixtures.
 * The operation manifest supplies parameter, header and body validator identities; setup loads a deduplicated complete
 * selection before cases run.
 * This helper owns module availability only: tests still use the production transport loader and validators rather
 * than a synthetic validation result.
 * It performs no network request, actor admission or application mutation.
 */

import type {ApiOperationId} from '../../src/types/shared/ApiTypes';
import type {NormalizedPermissionAudienceContract, NormalizedPermissionCreationContextContract} from '../../src/types/shared/ApiSchemas';
import {loadInputValidator, operationInputs} from '../../.generated/api/v1/policy.mjs';

/** Supply a small generated starter for tests of actual creation controls and multipart collection. */
export function permissionCreationFixture(resourceType: NormalizedPermissionCreationContextContract['resourceType'],
    audience: NormalizedPermissionAudienceContract = 'participant'): NormalizedPermissionCreationContextContract {
    const pair = {capability: 'resource.read', responsibility: 'use' as const};
    return {resourceType, completeness: 'complete',
        policies: [{target: {kind: 'audience', audience}, cells: [{...pair, value: 'inherit'}]}],
        pairs: [{...pair, label: 'Read', help: '', editable: true}], unresolved: [], optionalPairs: [], mandatoryPairs: []};
}

/**
 * Load the real generated parameter, header and body validators for the supplied operation IDs before behavior cases
 * start.
 * The generated manifest supplies validator names, and a set deduplicates modules shared by selected operations.
 * An unknown operation or failed lazy import rejects setup; the helper performs no validation, request dispatch or
 * application mutation.
 */
export async function prepareFrontendInputContracts(operationIds: readonly ApiOperationId[]): Promise<void> {
    const validators = new Set<string>();

    // Generated metadata owns each parameter/body/header module name. Collect
    // the complete selection before loading so an unknown operation fails setup.
    for (const operationId of operationIds) {
        const operation = operationInputs.find(input => input.operationId === operationId);
        if (!operation) throw new RangeError(`Unknown frontend fixture operation: ${operationId}`);
        validators.add(operation.parametersValidator);
        validators.add(operation.headersValidator);
        if (operation.bodyValidator) validators.add(operation.bodyValidator);
    }

    // Import through the same owner used by transport. Cases still invoke that
    // loader and real validators, including their held/rejected-load fixtures.
    await Promise.all([...validators].map(name => loadInputValidator(name)));
}
