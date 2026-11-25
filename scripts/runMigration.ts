/**
 * Owns settings-aware execution of source-checkout TypeORM administrative commands.
 * The npm typeorm entry loads the application's normal settings, maps its database values into the
 * environment expected by migrationDataSource.ts and dispatches the explicit conversion or an ordinary CLI action.
 * The operator owns target verification and schema-change authorization. This wrapper reads the same
 * settings for either path, and the selected command determines the process exit status.
 */

import settings from '../src/backend/modules/settings';
import {spawn} from 'node:child_process';

/**
 * Load one configured target and run the requested maintenance operation.
 * The explicit permission conversion admits its full argument list before loading settings. Other
 * actions use the established TypeORM CLI entry and inherit its terminal output.
 */
async function main() {
    const [cmd, ...cliArgs] = process.argv.slice(2);
    const convertPermissions = cmd === 'permission:convert';
    try {
        if (convertPermissions && cliArgs.length) throw new Error('Permission conversion does not accept arguments');
        if (!settings.value.initialized) await settings.read();
        const {dbType, dbHost, dbPort, dbUser, dbPassword, dbName} = settings.value;

        // Conversion requires the configured connection rather than the standalone datasource's defaults.
        if (convertPermissions && (dbType !== 'mysql' && dbType !== 'mariadb' || !dbHost.trim() || !dbUser.trim()
            || !dbName.trim() || !Number.isInteger(dbPort) || dbPort < 1 || dbPort > 65535)) {
            throw new Error('Permission conversion requires a complete configured database connection');
        }

        // The shared CLI datasource consumes these effective values after settings initialization.
        process.env.DB_TYPE = dbType;
        process.env.DB_HOST = dbHost || '';
        process.env.DB_PORT = String(dbPort) || '';
        process.env.DB_USER = dbUser || '';
        process.env.DB_PASSWORD = dbPassword || '';
        process.env.DB_NAME = dbName || '';

        if (convertPermissions) {
            // Load the CommonJS datasource only after the shared settings have supplied its environment.
            const {convertConfiguredPermissions} = require('./convertPermissions') as typeof import('./convertPermissions');
            const changed = await convertConfiguredPermissions();
            console.log(changed ? 'Permission conversion completed.' : 'Permission conversion is already recorded.');
            return;
        }

        // Preserve the selected action and datasource arguments at the existing TypeORM command boundary.
        const typeormProcess = spawn(
            'npx',
            ['ts-node', '--project ./tsconfig.server.json', './node_modules/typeorm/cli.js', cmd as string, '-d', ...cliArgs],
            {stdio: 'inherit', shell: true, env: process.env}
        );

        typeormProcess.on('exit', code => process.exit(code));
    } catch (err) {
        if (convertPermissions) {
            console.error(err instanceof Error ? err.message : 'Permission conversion failed.');
            process.exitCode = 1;
            return;
        }
        console.error('Error:', err);
        process.exit(1);
    }
}

main();
