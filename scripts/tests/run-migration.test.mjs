/**
 * Checks migration command completion without opening a database. Drive the wrapper against
 * simulated child-process lifecycle events and retain the real TypeORM command integration test.
 */

import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';

const script = new URL('../runMigration.ts', import.meta.url);
const program = ts.transpileModule(readFileSync(script, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, esModuleInterop: true},
}).outputText;

test('the migration wrapper reports success only for a normal zero exit', async () => {
    const cases = [
        {code: 0, status: 0},
        {code: 3, status: 3},
        {code: null, signal: 'SIGTERM', status: 1, diagnostic: /interrupted by SIGTERM/u},
        {code: null, launchError: new Error('fixture launch failure'), status: 1, diagnostic: /TypeORM process error/u},
        {code: 0, parentSignal: 'SIGINT', status: 1, diagnostic: /interrupted by SIGINT/u},
    ];
    for (const {code, signal, launchError, parentSignal, status, diagnostic} of cases) {
        const child = new EventEmitter();
        const forwardedSignals = [];
        child.kill = signal => forwardedSignals.push(signal);
        const errors = [];
        const process = Object.assign(new EventEmitter(),
            {argv: ['node', 'wrapper', 'migration:run', 'migrationDataSource.ts'], execPath: 'node', env: {}});
        const settings = {value: {initialized: true, dbType: 'mariadb', dbName: 'unconnected_fixture'}};

        // Keep command selection, error handling and signal status in the production entry.
        const require = module => {
            if (module === 'node:child_process') return {spawn: (exe, argv, options) => {
                assert.equal(exe, 'node');
                assert.deepEqual(Array.from(argv), ['--require', 'ts-node/register', 'typeorm/cli',
                    'migration:run', '-d', 'migrationDataSource.ts']);
                assert.equal(options.env.DB_NAME, 'unconnected_fixture');
                assert.equal(options.shell, undefined);
                return child;
            }};
            assert.equal(module, '../src/backend/modules/settings');
            return settings;
        };
        require.resolve = module => module;
        await runInNewContext(program, {exports: {}, require, process, console: {error: (...parts) => errors.push(parts.join(' '))}});

        // A launch error and signal have no numeric success status to propagate.
        if (launchError) child.emit('error', launchError);
        if (parentSignal) process.emit(parentSignal, parentSignal);
        assert.deepEqual(forwardedSignals, parentSignal ? [parentSignal] : []);
        assert.equal(process.exitCode, undefined);
        child.emit('close', code, signal);
        assert.equal(process.exitCode, status);
        assert.equal(process.listenerCount('SIGINT') + process.listenerCount('SIGTERM'), 0);
        if (diagnostic) assert.match(errors.join('\n'), diagnostic);
        else assert.deepEqual(errors, []);
    }
});
