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

// Production services read the normal DB_* variables. Map the dedicated test
// settings before application modules are imported so integration tests use
// the same DataSource configuration path as the running application.
process.env.DB_HOST = process.env.TEST_DB_HOST;
process.env.DB_PORT = process.env.TEST_DB_PORT;
process.env.DB_USER = process.env.TEST_DB_USER;
process.env.DB_PASSWORD = process.env.TEST_DB_PASSWORD;
process.env.DB_NAME = process.env.TEST_DB_NAME;
