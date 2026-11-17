/**
 * Maps test connection settings before application imports. An optional private run manifest confines an existing
 * fixture DDL account to exact files on one verified target and restores ordinary credentials for every other file.
 * Configuration agreement is not proof of disposable ownership and does not provide a sandbox against test code.
 */

import path from 'node:path';
import type {
    TestDatabaseCredentials, TestDatabaseDdlManifest, TestDatabaseRole,
} from '../../src/types/tests/TestTypes';

/** Interpret Windows path spelling through its native case-insensitive identity. */
function pathKey(value: string): string {
    return process.platform === 'win32' ? value.toLowerCase() : value;
}

/** Admit only plain JSON objects with exactly the documented manifest fields. */
function objectWithKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
        && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

/** Reject empty/control-bearing target and user labels without reflecting their values into diagnostics. */
function isLabel(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0 && !/[\u0000-\u0020\u007f]/u.test(value);
}

/** Copy the private role bindings so later selection never derives the ordinary account from a promoted worker. */
function credentials(value: unknown): Readonly<TestDatabaseCredentials> {
    if (!objectWithKeys(value, ['user', 'password']) || !isLabel(value.user) || typeof value.password !== 'string') {
        throw new Error('Invalid test DDL credential binding');
    }
    return Object.freeze({user: value.user, password: value.password});
}

/** Validate the sole run-owned file inventory and target before any environment mutation. */
function manifestFor(raw: unknown, repository: string): Readonly<TestDatabaseDdlManifest> {
    if (!objectWithKeys(raw, ['version', 'repository', 'target', 'normal', 'ddl', 'files']) || raw.version !== 1
        || typeof raw.repository !== 'string' || !path.isAbsolute(raw.repository)
        || pathKey(path.resolve(raw.repository)) !== pathKey(path.resolve(repository))) {
        throw new Error('Invalid test DDL manifest repository');
    }
    const target = raw.target;
    if (!objectWithKeys(target, ['type', 'host', 'port', 'database'])
        || target.type !== 'mysql' && target.type !== 'mariadb' || !isLabel(target.host)
        || typeof target.port !== 'string' || !/^[1-9]\d{0,4}$/u.test(target.port)
        || Number(target.port) > 65535 || !isLabel(target.database) || !/test/iu.test(target.database)) {
        throw new Error('Invalid test DDL target');
    }
    const normal = credentials(raw.normal);
    const ddl = credentials(raw.ddl);
    if (normal.user === ddl.user) throw new Error('Ambiguous test DDL roles');
    if (!Array.isArray(raw.files) || raw.files.length === 0 || raw.files.some(file => typeof file !== 'string'
        || !file.startsWith('tests/integration/') || !file.endsWith('.spec.ts') || file.includes('\\')
        || file.split('/').some(part => part === '' || part === '.' || part === '..'))) {
        throw new Error('Invalid test DDL file inventory');
    }
    const files = raw.files as string[];
    if (new Set(files.map(pathKey)).size !== files.length) throw new Error('Ambiguous test DDL file inventory');
    return Object.freeze({
        version: 1,
        repository: path.resolve(repository),
        target: Object.freeze({
            type: target.type === 'mysql' ? 'mysql' : 'mariadb',
            host: target.host, port: target.port, database: target.database,
        }),
        normal, ddl, files: Object.freeze([...files]),
    });
}

/** Match one complete role; a username from one role and password from another never qualifies. */
function credentialRole(user: string | undefined, password: string | undefined,
    manifest: TestDatabaseDdlManifest): TestDatabaseRole {
    if (user === manifest.normal.user && password === manifest.normal.password) return 'normal';
    if (user === manifest.ddl.user && password === manifest.ddl.password) return 'ddl';
    throw new Error('Test database credentials do not match the DDL manifest');
}

/**
 * Apply the ordinary five-field mapping, optionally selecting an exact file's existing DDL role first.
 * With no manifest this preserves the original loader's behavior, including its independent DB_TYPE setting.
 * With a manifest all checks precede mutation; a reused worker may carry the complete previous DDL pair but is
 * always reset from the manifest's immutable normal binding when its current file is not explicitly selected.
 */
export function configureTestDatabaseEnvironment(environment: NodeJS.ProcessEnv, repository: string,
    testFile: string | undefined, rawManifest?: unknown): void {
    if (rawManifest !== undefined) {
        const manifest = manifestFor(rawManifest, repository);
        const {target} = manifest;
        if (environment.DB_TYPE !== target.type
            || environment.TEST_DB_TYPE !== undefined && environment.TEST_DB_TYPE !== target.type
            || environment.TEST_DB_HOST !== target.host || environment.TEST_DB_PORT !== target.port
            || environment.TEST_DB_NAME !== target.database
            || environment.DB_HOST !== undefined && environment.DB_HOST !== target.host
            || environment.DB_PORT !== undefined && environment.DB_PORT !== target.port
            || environment.DB_NAME !== undefined && environment.DB_NAME !== target.database) {
            throw new Error('Test database target does not match the DDL manifest');
        }
        const role = credentialRole(environment.TEST_DB_USER, environment.TEST_DB_PASSWORD, manifest);
        if (environment.DB_USER !== undefined || environment.DB_PASSWORD !== undefined) {
            if (credentialRole(environment.DB_USER, environment.DB_PASSWORD, manifest) !== role) {
                throw new Error('Ambiguous test database credential channels');
            }
        }
        if (testFile === undefined || !path.isAbsolute(testFile)) throw new Error('Missing exact test file identity');
        const relative = path.relative(manifest.repository, testFile).replace(/\\/gu, '/');
        if (!relative.startsWith('tests/') || !relative.endsWith('.spec.ts')
            || relative.split('/').some(part => part === '' || part === '.' || part === '..')) {
            throw new Error('Test file is outside the DDL manifest repository');
        }
        const selected = manifest.files.some(file => pathKey(file) === pathKey(relative)) ? manifest.ddl : manifest.normal;
        environment.TEST_DB_USER = selected.user;
        environment.TEST_DB_PASSWORD = selected.password;
    }
    environment.DB_HOST = environment.TEST_DB_HOST;
    environment.DB_PORT = environment.TEST_DB_PORT;
    environment.DB_USER = environment.TEST_DB_USER;
    environment.DB_PASSWORD = environment.TEST_DB_PASSWORD;
    environment.DB_NAME = environment.TEST_DB_NAME;
}
