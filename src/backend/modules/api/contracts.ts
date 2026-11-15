/**
 * Loads the generated versioned API manifest and precompiled server validators for common transport and problem delivery.
 * Choose the packaged contract directory when its server bundle exists, otherwise the normal checkout generation directory;
 * read the manifest and require that matching local validator bundle once at module load. Operation/problem lookups expose
 * the authored metadata to request/response adapters, while schema lookup returns its existing Ajv function. Missing files,
 * malformed manifests or absent names remain implementation/startup failures. This owner compiles no schema, performs no
 * network discovery and implements no competing endpoint, problem-status or permission catalogue.
 */

import fs from 'node:fs';
import path from 'node:path';
import type {ValidateFunction} from 'ajv';
import type {ApiOperationId, ApiOperationContract, ApiProblemContract, ApiContractManifest} from '../../../types/shared/ApiTypes';

// Source execution uses the normal generated artifacts; a release uses its packaged copy.
// Neither environment compiles schemas at startup or downloads a contract from the network.
const packagedDirectory = path.resolve(__dirname, '../../../api-contracts');
const contractDirectory = fs.existsSync(path.join(packagedDirectory, 'server.cjs'))
    ? packagedDirectory : path.resolve(__dirname, '../../../../.generated/api/v1');
export const apiContract: ApiContractManifest = JSON.parse(fs.readFileSync(path.join(contractDirectory, 'operations.json'), 'utf8'));
const validators = require(path.join(contractDirectory, 'server.cjs')) as Record<string, ValidateFunction>;

/**
 * Resolve the supplied typed operation identity from the locally loaded generated manifest.
 * Return its existing parameter, media, response and policy metadata for the common transport boundary; an undeclared
 * identity throws an ordinary implementation/configuration Error. Routes choose operationId in code: this lookup neither
 * dispatches a submitted endpoint nor validates input, grants authority or compiles a replacement schema.
 */
export function operationContract(operationId: ApiOperationId): ApiOperationContract {

    // Resolve metadata from the generated catalogue; missing route bindings fail instead of inventing an operation.
    const operation = apiContract.operations.find(candidate => candidate.operationId === operationId);
    if (!operation) throw new Error(`Undeclared API operation: ${operationId}`);
    return operation;
}

/**
 * Resolve the existing precompiled Ajv validator named by schemaName in this process's selected bundle.
 * Accept either its exported validate-prefixed name or a bare schema name, adding the prefix only when absent. Return
 * that same function, whose actual invocation supplies structural admission and errors to callers; a missing name throws
 * an ordinary implementation/configuration Error. No schema compilation, fallback validator or data coercion is added here.
 */
export function contractValidator(schemaName: string): ValidateFunction {

    // Normalize only the existing export spelling, then require that exact precompiled validator to be present.
    const name = schemaName.startsWith('validate') ? schemaName : `validate${schemaName}`;
    const validator = validators[name];
    if (!validator) throw new Error(`Missing generated API validator: ${name}`);
    return validator;
}

/**
 * Resolve the supplied declared problem code's generated status, catalog key and parameter policy.
 * Return the same manifest entry for ApiProblem construction and public problem validation/delivery; missing declarations
 * throw an ordinary implementation/configuration Error. This owner translates no arbitrary exception text, emits no HTTP
 * response and does not let a feature invent a second status/message mapping from submitted input.
 */
export function problemContract(code: string): ApiProblemContract {

    // The generated manifest owns problem policy; adapters consume that same
    // declaration rather than maintaining another status/message mapping.
    const problem = apiContract.problems.find(candidate => candidate.code === code);
    if (!problem) throw new Error(`Undeclared API problem: ${code}`);

    return problem;
}
