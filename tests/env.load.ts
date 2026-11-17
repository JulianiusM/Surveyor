/**
 * Loads the optional repository and test-local environment files before application modules initialize in test
 * workers.
 * Existing process values win because dotenv uses its default non-overriding behavior; missing TEST_DB fields receive
 * local fixture defaults.
 * The selected test connection fields are then copied to the normal DB fields consumed by the production datasource.
 * This is configuration preparation, not proof of disposable database ownership: schema-changing fixtures must still
 * enforce their own target guard.
 */

import path from 'node:path';
import fs from 'node:fs';
import dotenv from 'dotenv';
import {expect} from 'vitest';
import {configureTestDatabaseEnvironment} from './support/databaseEnvironment';

const rootEnv = path.resolve(process.cwd(), '.env');
if (fs.existsSync(rootEnv)) dotenv.config({path: rootEnv});

const jestEnv = path.resolve(__dirname, '.env.test');
if (fs.existsSync(jestEnv)) dotenv.config({path: jestEnv});

const jestEnvLocal = path.resolve(__dirname, '.env.test.local');
if (fs.existsSync(jestEnvLocal)) dotenv.config({path: jestEnvLocal});

process.env.TEST_DB_HOST ??= '127.0.0.1';
process.env.TEST_DB_PORT ??= '3306';
process.env.TEST_DB_USER ??= 'root';
process.env.TEST_DB_PASSWORD ??= 'password';
process.env.TEST_DB_NAME ??= 'surveyor_test';
process.env.TEST_DB_LOGGING ??= 'false';

// Only the run owner supplies this private file after checking its disposable container and schema.
// Ordinary runs retain the existing environment mapping without a manifest.
const ddlManifestFile = process.env.SURVEYOR_TEST_DDL_MANIFEST;
let ddlManifest: unknown;
if (ddlManifestFile !== undefined) {
    if (ddlManifestFile.length === 0 || !path.isAbsolute(ddlManifestFile)) {
        throw new Error('Test DDL manifest must use an absolute file path');
    }
    try {
        ddlManifest = JSON.parse(fs.readFileSync(ddlManifestFile, 'utf8'));
    } catch {

        // Native JSON errors may include input excerpts. Keep private manifest content and paths out of diagnostics.
        throw new Error('Unable to read the test DDL manifest');
    }
}
configureTestDatabaseEnvironment(process.env, process.cwd(),
    ddlManifestFile === undefined ? undefined : expect.getState().testPath, ddlManifest);
