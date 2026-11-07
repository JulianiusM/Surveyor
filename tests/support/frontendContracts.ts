import type {ApiOperationId} from '../../src/types/ApiTransportTypes';
import {loadInputValidator, operationInputs} from '../../.generated/api/v1/policy.mjs';

/** Prepare only selected operations' real input modules before behavior cases begin.
 * This owns module availability, never validation, requests or application state. */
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
