/** Run an explicitly selected TypeORM CLI operation with the application's initialized database settings.
 * This administrative wrapper forwards arguments and the child exit status; callers must verify a safe target before schema-changing commands. */

import settings from '../src/backend/modules/settings';
import {spawn} from 'node:child_process';

/** Load effective settings, transfer database inputs to the CLI datasource and propagate command completion. */
async function main() {
    try {
        if (!settings.value.initialized) await settings.read();

        // Map your CSV keys to env vars expected by dataSource.ts
        process.env.DB_TYPE = settings.value.dbType;
        process.env.DB_HOST = settings.value.dbHost || '';
        process.env.DB_PORT = String(settings.value.dbPort) || '';
        process.env.DB_USER = settings.value.dbUser || '';
        process.env.DB_PASSWORD = settings.value.dbPassword || '';
        process.env.DB_NAME = settings.value.dbName || '';

        // Now spawn the typeorm CLI migration command
        const cliArgs = process.argv.slice(2); // forward all args after script name
        const cmd = cliArgs.shift();

        const typeormProcess = spawn(
            'npx',
            ['ts-node', '--project ./tsconfig.server.json', './node_modules/typeorm/cli.js', cmd as string, '-d', ...cliArgs],
            {stdio: 'inherit', shell: true, env: process.env}
        );

        typeormProcess.on('exit', code => process.exit(code));
    } catch (err) {
        console.error('Error:', err);
        process.exit(1);
    }
}

main();
