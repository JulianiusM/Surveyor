
/**
 * Projects installed frontend build identity and authored API compatibility for Session/bootstrap admission.
 * Source development reports the established development marker. Installed mode hashes the current
 * packaged/build manifest and caches that projection, independently of the explicit API compatibility
 * family from generated contracts. Commands use the compatibility predicate under their own header/
 * actor admission; neither build fingerprints nor omitted optional evidence grant business authority.
 */

import type {DeploymentViewContract} from '../../../types/shared/ApiSchemas';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';

import {apiContract} from './contracts';

/** Change this family only for incompatible wire semantics, independently of asset fingerprints. */
export const apiCompatibility = apiContract.apiCompatibility;

let installed: DeploymentViewContract | undefined;

/**
 * Return the public build/compatibility projection for the current server process.
 * Reuse an installed cached value; explicit nonproduction source development returns the development
 * marker without reading a manifest. Otherwise select the packaged manifest or existing dist fallback,
 * hash its actual bytes to the established 24-character build ID and cache the result. Read failures
 * propagate, and this function does not discover old releases or change the authored compatibility family.
 */
export function deploymentView(): DeploymentViewContract {

    // Reuse an installed projection; explicit source development reports its existing marker without a manifest read.
    if (installed) return installed;
    if (process.env.SURVEYOR_FRONTEND_DEV === '1' && process.env.NODE_ENV !== 'production') {
        return {buildId: 'development', apiCompatibility};
    }

    // Select only the normal packaged manifest or this checkout's built output, independently of the working directory.
    const packaged = path.resolve(__dirname, '../../../public/app/.vite/manifest.json');
    const manifest = fs.existsSync(packaged) ? packaged : path.resolve(__dirname, '../../../../dist/public/app/.vite/manifest.json');

    // Only the installed release is read. No old asset directory or operator-managed retention is needed.
    installed = {buildId: createHash('sha256').update(fs.readFileSync(manifest)).digest('hex').slice(0, 24), apiCompatibility};
    return installed;
}

/**
 * Compare an optional supplied API compatibility header with the generated family's exact string.
 * Undefined remains acceptable here because callers independently decide when evidence is mandatory.
 * Return a boolean without coercion, build-ID comparison, Session changes or permission admission;
 * anonymous/browser command paths retain their separate required-header and origin checks.
 */
export function compatibleApiClient(value: string | undefined): boolean {
    return value === undefined || value === apiCompatibility;
}
