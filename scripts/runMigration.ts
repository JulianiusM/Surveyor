/**
 * Owns settings-aware execution of source-checkout TypeORM administrative commands.
 * The npm typeorm entry loads the application's normal settings, maps its database values into the
 * environment expected by migrationDataSource.ts, then forwards the selected CLI action and datasource.
 * Command completion determines this process's exit status. The operator owns target verification and
 * schema-change authorization; this wrapper neither selects a disposable schema nor opens the HTTP app.
 */

import settings from '../src/backend/modules/settings';
import {spawn} from 'node:child_process';

/**
 * Execute the TypeORM action selected by this invocation's command-line arguments.
 * Initialize settings once, transfer the effective connection fields to the child environment and inherit
 * its terminal output. Only a normal zero exit reports success. Report launch errors and interruptions
 * so an operator can inspect the target before continuing an incomplete migration.
 */
async function main() {
    try {
        if (!settings.value.initialized) await settings.read();

        // The CLI datasource consumes these effective values instead of loading a second settings store.
        process.env.DB_TYPE = settings.value.dbType;
        process.env.DB_HOST = settings.value.dbHost || '';
        process.env.DB_PORT = String(settings.value.dbPort) || '';
        process.env.DB_USER = settings.value.dbUser || '';
        process.env.DB_PASSWORD = settings.value.dbPassword || '';
        process.env.DB_NAME = settings.value.dbName || '';

        // Preserve the selected action and datasource arguments at the existing TypeORM command boundary.
        const cliArgs = process.argv.slice(2);
        const cmd = cliArgs.shift();
        if (!cmd) throw new Error('A TypeORM command is required');

        // Invoke the installed CLI directly so the observed process is the TypeORM process.
        const typeormProcess = spawn(
            process.execPath,
            ['--require', require.resolve('ts-node/register'), require.resolve('typeorm/cli'), cmd, '-d', ...cliArgs],
            {stdio: 'inherit', env: {...process.env, TS_NODE_PROJECT: './tsconfig.server.json'}}
        );

        let interrupted = false;

        /** Forward a parent interruption and keep waiting for the child to stop writing. */
        function interrupt(signal: NodeJS.Signals): void {
            if (interrupted) return;
            interrupted = true;
            console.error(`TypeORM was interrupted by ${signal}. Inspect migration state before continuing.`);
            typeormProcess.kill(signal);
        }

        process.on('SIGINT', interrupt);
        process.on('SIGTERM', interrupt);

        // A launch failure emits an error before the terminal close event.
        let childError = false;
        typeormProcess.once('error', error => {
            childError = true;
            console.error('TypeORM process error:', error.message);
        });

        // Wait for closure in both ordinary and interrupted runs before publishing the result.
        typeormProcess.once('close', (code, signal) => {
            process.off('SIGINT', interrupt);
            process.off('SIGTERM', interrupt);
            if (signal && !interrupted) console.error(`TypeORM was interrupted by ${signal}. Inspect migration state before continuing.`);
            process.exitCode = interrupted || childError ? 1 : code ?? 1;
        });
    } catch (err) {
        console.error('Error:', err);
        process.exitCode = 1;
    }
}

main();
