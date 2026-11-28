/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Exercises public test discovery/selection and orchestration with detached source inventories and observed Node children.
 * Native command argv, scoped environments, worker-lane overlap, drain ordering and actual report paths remain under the
 * real runner; orchestration cases replace explicit framework/build delivery with inert executables. One loader
 * consumer uses installed Vitest with inert modules to observe setup before imports. Cases protect complete scope,
 * focused preparation, advisory separation and private target/cache ownership without connecting to real databases.
 * Cleanup preserves any fixture whose possibly live descendant processes have not been confirmed drained.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {completeTestInventory, selectTests, suitePolicy, testInventory} from '../run-tests.mjs';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const temporaryRoot = fs.realpathSync(os.tmpdir());
const unconfirmedFixtureWriters = new Set();

/**
 * Create a named OS-temporary copy of the real runner/suite policy with every supported discovery root represented.
 * Seed known historical/compiler filenames plus similarly named new files to test exact selection boundaries, not application behavior.
 * Register cleanup that verifies ownership and retains fixtures whose failed outer invocation leaves drain unconfirmed.
 */
function selectionFixture(t) {
    const directory = fs.mkdtempSync(path.join(temporaryRoot, 'surveyor-test-suites-'));

    /**
     * Retire this named temporary-root child after all outer fixture invocations have confirmed process completion.
     * If descendants may remain, preserve the root with a diagnostic for managed cleanup instead of deleting live inputs.
     */
    t.after(function removeFixture() {
        const resolved = path.resolve(directory);
        assert.equal(path.dirname(resolved), temporaryRoot);
        assert.ok(path.basename(resolved).startsWith('surveyor-test-suites-'));
        if (unconfirmedFixtureWriters.has(resolved)) {

            // A failed invocation may leave grandchildren. The outer process
            // owner must prove their drain before this exact root can retire.
            t.diagnostic('Fixture retained until managed descendant drain: ' + JSON.stringify(resolved));
            return;
        }
        fs.rmSync(resolved, {recursive: true, force: true});
    });
    writeFixture(directory, 'scripts/run-tests.mjs', fs.readFileSync(path.join(repository, 'scripts/run-tests.mjs')));
    writeFixture(directory, 'tests/suites.json', JSON.stringify(suitePolicy));

    // Include every discovery root and historical/compiler/E2E names beside
    // similar new or nested files; the current policy admits these names to CI.
    for (const file of [
        'tests/unit/new-contract.spec.ts',
        'tests/unit/frontend-generation.spec.ts',
        'tests/unit/frontend-generation-added.spec.ts',
        'tests/frontend/browser/new-client.spec.ts',
        'tests/integration/new-persistence.spec.ts',
        'tests/integration/browser/new-source.spec.ts',
        'tests/e2e/frontend-finance.spec.ts',
        'tests/e2e/frontend-finance-added.spec.ts',
        'tests/e2e/nested/frontend-finance.spec.ts',
        'scripts/tests/test-suites.test.mjs',
        'scripts/tests/documentation-advisory.test.mjs',
        'tests/documentation/help-corpus.spec.ts',
        'tests/documentation/browser/help-browser.spec.ts',
    ]) writeFixture(directory, file, '// Inert inventory fixture; never executed.\n');
    return directory;
}

/**
 * Write one explicitly named synthetic fixture executable/inventory file beneath the selected directory.
 * Call sites supply fixed fixture-relative paths and content; create its parent without changing maintained test sources.
 */
function writeFixture(directory, filename, content) {
    const target = path.join(directory, filename);
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.writeFileSync(target, content);
}

/**
 * Run the actual copied orchestrator through Node argv/environment with selected caller overrides and no shell.
 * Remove inherited Node test-worker markers so selected fixture tooling files execute as external work. Return
 * native results for each oracle and retain fixture ownership when timeout/signal/launch failure leaves drain uncertain.
 */
function invoke(directory, arguments_, environment = {}) {

    // This is a fresh external CLI. Node's test driver otherwise treats its
    // later --test child as recursive and silently declines the selected files.
    const externalEnvironment = {...process.env, ...environment};
    delete externalEnvironment.NODE_TEST_CONTEXT;
    delete externalEnvironment.NODE_TEST_WORKER_ID;
    const result = spawnSync(process.execPath, [path.join(directory, 'scripts/run-tests.mjs'), ...arguments_], {
        cwd: directory, env: externalEnvironment, encoding: 'utf8', windowsHide: true, timeout: 15_000,
    });
    if (result.error || result.signal || result.status === null) unconfirmedFixtureWriters.add(path.resolve(directory));
    return result;
}

/**
 * Run installed Vitest against inert temporary specs and the actual repository environment setup file.
 * This exercises pre-import credential selection without application/database imports or replacement frameworks.
 * Native framework budgets retain their defaults; no outer agent timer interrupts an admitted child. Failed
 * process ownership retains the existing fixture root for managed cleanup instead of deleting uncertain writers.
 */
function invokeEnvironmentLoader(directory, files, environment) {
    const externalEnvironment = {...process.env, ...environment};
    delete externalEnvironment.NODE_TEST_CONTEXT;
    delete externalEnvironment.NODE_TEST_WORKER_ID;
    for (const [key, value] of Object.entries(externalEnvironment)) if (value === undefined) delete externalEnvironment[key];
    const result = spawnSync(process.execPath, [path.join(repository, 'node_modules/vitest/vitest.mjs'), 'run',
        '--config', path.join(directory, 'loader.config.mjs'), '--reporter=dot', '--fsModuleCache=false', ...files], {
        cwd: directory, env: externalEnvironment, encoding: 'utf8', windowsHide: true,
    });
    if (result.error || result.signal || result.status === null) unconfirmedFixtureWriters.add(path.resolve(directory));
    return result;
}

/**
 * Invoke public list mode with selected arguments/environment and parse its actual sorted inventory.
 * Require successful native completion before JSON decoding, preserving the production selection implementation as
 * the tested owner rather than creating a parallel fixture-only selector.
 */
function listing(directory, arguments_ = [], environment = {}) {
    const result = invoke(directory, ['list', ...arguments_], environment);
    assert.equal(result.status, 0, result.stderr || result.error?.message);
    return JSON.parse(result.stdout);
}

/**
 * Install explicit inert npm/Vitest/Playwright delivery executables that log native arguments and selected tier.
 * Vitest writes the requested blob so actual report-replay orchestration can proceed without running application tests.
 * Return the private log and environment bindings; the real runner still selects files, schedules children and reports results.
 */
function observeRunnerCommands(directory) {
    const log = path.join(directory, 'commands.jsonl');
    const observation = "import fs from 'node:fs';\n"
        + "fs.appendFileSync(process.env.SUITE_FIXTURE_LOG, JSON.stringify({phase: PHASE, tier: process.env.SURVEYOR_TEST_TIER, args: process.argv.slice(2)}) + '\\n');\n";
    const npm = path.join(directory, 'npm-fixture.mjs');
    writeFixture(directory, 'npm-fixture.mjs', observation.replace('PHASE', "'preparation'"));
    writeFixture(directory, 'node_modules/vitest/vitest.mjs', observation.replace('PHASE', "'vitest'")
        + "const blob = process.argv.find(argument => argument.startsWith('--outputFile.blob='));\n"
        + "if (blob) fs.writeFileSync(blob.slice('--outputFile.blob='.length), '{}');\n");
    writeFixture(directory, 'node_modules/@playwright/test/cli.js', observation.replace('PHASE', "'playwright'"));
    return {log, environment: {npm_execpath: npm, SUITE_FIXTURE_LOG: log}};
}

/**
 * Exercise actual Vitest setup before inert spec-module observations with invented credentials and no DB imports.
 * Exact listed/unlisted/same-basename paths share one reused worker initialized with a prior complete DDL pair.
 * Wrong-target and malformed-JSON manifests must fail before any spec side effect without echoing either secret;
 * a final absent-manifest child retains the original five-field mapping and independent DB_TYPE behavior.
 */
test('actual environment loader confines DDL credentials to exact files before module evaluation', t => {
    const directory = selectionFixture(t);
    const files = ['tests/integration/ddl-environment.spec.ts', 'tests/integration/ordinary-environment.spec.ts',
        'tests/integration/nested/ddl-environment.spec.ts'];
    const observations = path.join(directory, 'loader-observations.jsonl');
    const manifestFile = path.join(directory, 'loader-manifest.json');
    const normal = {user: 'ordinary_loader_fixture', password: 'invented-normal-loader-secret'};
    const ddl = {user: 'ddl_loader_fixture', password: 'invented-ddl-loader-secret'};
    const target = {type: 'mysql', host: '127.0.0.1', port: '13306', database: 'surveyor_owned_loader_test'};
    const manifest = {version: 1, repository: directory, target, normal, ddl, files: [files[0]]};
    writeFixture(directory, 'loader-manifest.json', JSON.stringify(manifest));
    writeFixture(directory, 'loader.config.mjs', 'export default ' + JSON.stringify({root: directory,
        test: {environment: 'node', globals: false, include: files, isolate: false, fileParallelism: false,
            maxWorkers: 1, pool: 'forks', setupFiles: [path.join(repository, 'tests/env.load.ts')]}}) + ';\n');
    const vitest = fileURLToPath(import.meta.resolve('vitest')).replaceAll('\\', '/');
    for (const file of files) {
        writeFixture(directory, file, `
import fs from 'node:fs';
import {expect, test} from ${JSON.stringify(vitest)};
const file = ${JSON.stringify(file)};
const role = process.env.LOADER_FIXTURE_MODE === 'manifest' && file === process.env.LOADER_FIXTURE_SELECTED ? 'DDL' : 'NORMAL';
const observed = {
    file, pid: process.pid,
    testUser: process.env.TEST_DB_USER === process.env['LOADER_FIXTURE_' + role + '_USER'],
    testPassword: process.env.TEST_DB_PASSWORD === process.env['LOADER_FIXTURE_' + role + '_PASSWORD'],
    user: process.env.DB_USER === process.env.TEST_DB_USER,
    password: process.env.DB_PASSWORD === process.env.TEST_DB_PASSWORD,
    host: process.env.DB_HOST === process.env.TEST_DB_HOST,
    port: process.env.DB_PORT === process.env.TEST_DB_PORT,
    database: process.env.DB_NAME === process.env.TEST_DB_NAME,
    engine: process.env.DB_TYPE === process.env.LOADER_FIXTURE_ENGINE,
};

// Module evaluation observes setup before any test body and imports no application or database code.
fs.appendFileSync(process.env.LOADER_FIXTURE_OBSERVATIONS, JSON.stringify(observed) + '\\n');
test('receives only the selected fixture role before imports', () => {
    expect(Object.values(observed).slice(2)).toEqual(Array(8).fill(true));

    // Leave a complete prior DDL pair for the reused worker; the next file must select its own role again.
    process.env.TEST_DB_USER = process.env.LOADER_FIXTURE_DDL_USER;
    process.env.DB_USER = process.env.LOADER_FIXTURE_DDL_USER;
    process.env.TEST_DB_PASSWORD = process.env.LOADER_FIXTURE_DDL_PASSWORD;
    process.env.DB_PASSWORD = process.env.LOADER_FIXTURE_DDL_PASSWORD;
});
`);
    }
    const environment = {
        DB_TYPE: target.type, TEST_DB_TYPE: target.type,
        DB_HOST: target.host, TEST_DB_HOST: target.host, DB_PORT: target.port, TEST_DB_PORT: target.port,
        DB_NAME: target.database, TEST_DB_NAME: target.database,
        DB_USER: ddl.user, TEST_DB_USER: ddl.user, DB_PASSWORD: ddl.password, TEST_DB_PASSWORD: ddl.password,
        SURVEYOR_TEST_DDL_MANIFEST: manifestFile,
        LOADER_FIXTURE_MODE: 'manifest', LOADER_FIXTURE_SELECTED: files[0], LOADER_FIXTURE_ENGINE: target.type,
        LOADER_FIXTURE_NORMAL_USER: normal.user, LOADER_FIXTURE_NORMAL_PASSWORD: normal.password,
        LOADER_FIXTURE_DDL_USER: ddl.user, LOADER_FIXTURE_DDL_PASSWORD: ddl.password,
        LOADER_FIXTURE_OBSERVATIONS: observations,
    };
    const valid = invokeEnvironmentLoader(directory, files, environment);
    assert.equal(valid.status, 0, valid.stderr || valid.stdout || valid.error?.message);
    const rows = fs.readFileSync(observations, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    assert.deepEqual(rows.map(row => row.file).sort(), [...files].sort());
    assert.equal(new Set(rows.map(row => row.pid)).size, 1, 'All three actual files must reuse the native worker');
    for (const row of rows) assert.ok(Object.values(row).slice(2).every(value => value === true));

    // A target mismatch is configuration refusal, not an unsuccessful attempt to connect to another database.
    fs.rmSync(observations);
    writeFixture(directory, 'loader-manifest.json', JSON.stringify({...manifest, target: {...target, port: '13307'}}));
    const wrong = invokeEnvironmentLoader(directory, [files[0]], environment);
    assert.notEqual(wrong.status, 0);
    assert.match(wrong.stdout + wrong.stderr, /Test database target does not match the DDL manifest/u);
    assert.equal(fs.existsSync(observations), false, 'Manifest refusal must precede spec-module effects');
    for (const secret of [normal.password, ddl.password]) assert.ok(!(wrong.stdout + wrong.stderr).includes(secret));

    // Native JSON errors may contain input excerpts. The real loader must replace them with a safe diagnostic.
    writeFixture(directory, 'loader-manifest.json', '{"password":' + JSON.stringify(ddl.password));
    const malformed = invokeEnvironmentLoader(directory, [files[0]], environment);
    assert.notEqual(malformed.status, 0);
    assert.match(malformed.stdout + malformed.stderr, /Unable to read the test DDL manifest/u);
    assert.equal(fs.existsSync(observations), false, 'Malformed input must precede spec-module effects');
    for (const secret of [normal.password, ddl.password]) assert.ok(!(malformed.stdout + malformed.stderr).includes(secret));

    // Without the optional manifest, preserve the existing TEST→DB mapping even when old DB mirrors differ.
    const ordinary = invokeEnvironmentLoader(directory, [files[1]], {...environment,
        SURVEYOR_TEST_DDL_MANIFEST: undefined, LOADER_FIXTURE_MODE: 'ordinary', LOADER_FIXTURE_ENGINE: 'mariadb',
        DB_TYPE: 'mariadb', TEST_DB_TYPE: undefined, TEST_DB_USER: normal.user, TEST_DB_PASSWORD: normal.password,
        DB_HOST: 'stale-host', DB_PORT: '9', DB_NAME: 'stale-name', DB_USER: 'stale-user', DB_PASSWORD: 'stale-password'});
    assert.equal(ordinary.status, 0, ordinary.stderr || ordinary.stdout || ordinary.error?.message);
    const [ordinaryRow] = fs.readFileSync(observations, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    assert.equal(ordinaryRow.file, files[1]);
    assert.ok(Object.values(ordinaryRow).slice(2).every(value => value === true));
});

/**
 * Inspect actual maintained inventories and selections for exact file uniqueness, feature grouping and complete advisory inclusion.
 * Require every reviewed routine exclusion to remain discoverable in full scope instead of becoming a stale forgotten policy entry.
 */
test('routine and complete selections retain every discovered case in disjoint feature bundles', () => {
    const full = testInventory();
    const paths = full.map(entry => entry.path);
    assert.equal(new Set(paths).size, paths.length);
    assert.deepEqual(selectTests().map(entry => entry.path), paths);
    const complete = completeTestInventory();
    assert.equal(new Set(complete.map(entry => entry.path)).size, complete.length);
    assert.deepEqual(selectTests({complete: true}).map(entry => entry.path), complete.map(entry => entry.path));
    assert.deepEqual(complete.filter(entry => !entry.advisory && entry.layer !== 'node-tooling').map(entry => entry.path), paths);
    assert.deepEqual(complete.filter(entry => entry.layer === 'node-tooling' && entry.advisory).map(entry => entry.path).sort(),
        [...suitePolicy.advisoryToolingFiles].sort());
    for (const layer of ['node-tooling', 'documentation-vitest', 'documentation-browser']) {
        assert.ok(complete.some(entry => entry.layer === layer), layer);
    }

    // Every current test belongs to one concern, and the configured CI groups together
    // cover exactly the complete CI selection without duplicated file execution.
    const bundled = Object.keys(suitePolicy.groups).flatMap(group => selectTests({tier: 'ci', group}).map(entry => entry.path));
    assert.equal(new Set(bundled).size, bundled.length);
    assert.deepEqual(bundled.sort(), selectTests({tier: 'ci'}).map(entry => entry.path).sort());
    for (const feature of Object.keys(suitePolicy.features)) {
        assert.ok(selectTests({feature}).every(entry => entry.feature === feature
            || suitePolicy.sharedFeatureFiles?.[entry.path]?.includes(feature)));
    }

    // Any configured exclusion must still name a discovered file retained by full
    // selection. The current policy has no nightly application exclusions.
    const ci = new Set(selectTests({tier: 'ci'}).map(entry => entry.path));
    for (const filename of Object.keys(suitePolicy.nightlyVitest)) {
        assert.ok(paths.includes(filename), filename);
        assert.equal(ci.has(filename), false, filename);
    }
    for (const filename of suitePolicy.nightlyE2E) {
        const selected = 'tests/e2e/' + filename;
        assert.ok(paths.includes(selected), selected);
        assert.equal(ci.has(selected), false, selected);
    }
});

/**
 * List a detached mixed inventory through the public CLI, adding similarly named and nested source witnesses.
 * Require explicit layer/feature/shared-file ownership, exact exclusions and rejected invalid selectors without an empty successful listing.
 */
test('public listing defaults new files to CI and keeps browser layers distinct', t => {
    const directory = selectionFixture(t);
    const ci = listing(directory, ['--tier', 'ci']);
    const selected = new Map(ci.map(entry => [entry.path, entry]));
    assert.equal(selected.has('tests/unit/frontend-generation.spec.ts'), true);
    assert.equal(selected.has('tests/e2e/frontend-finance.spec.ts'), true);
    assert.equal(selected.get('tests/unit/frontend-generation-added.spec.ts')?.layer, 'database-free');
    assert.equal(selected.get('tests/e2e/frontend-finance-added.spec.ts')?.layer, 'e2e');
    assert.equal(selected.get('tests/e2e/nested/frontend-finance.spec.ts')?.layer, 'e2e');
    assert.equal(selected.get('tests/unit/new-contract.spec.ts')?.feature, 'infrastructure');
    assert.equal(selected.get('tests/integration/new-persistence.spec.ts')?.layer, 'integration');
    assert.equal(selected.get('tests/frontend/browser/new-client.spec.ts')?.layer, 'client-browser');
    assert.equal(selected.has('tests/integration/browser/new-source.spec.ts'), true);

    const complete = listing(directory, ['--tier', 'full'], {SURVEYOR_TEST_TIER: 'ci'});
    assert.equal(complete.length, 13);
    assert.equal(complete.find(entry => entry.path.endsWith('/new-source.spec.ts'))?.layer, 'source-browser');
    assert.equal(complete.find(entry => entry.path.endsWith('/documentation-advisory.test.mjs'))?.advisory, true);
    assert.equal(complete.find(entry => entry.path.endsWith('/help-browser.spec.ts'))?.layer, 'documentation-browser');
    assert.equal(selected.get('scripts/tests/test-suites.test.mjs')?.layer, 'node-tooling');
    assert.equal(selected.has('tests/documentation/help-corpus.spec.ts'), false);
    writeFixture(directory, 'tests/unit/operational-settings.spec.ts', '// Shared SettingsStore fixture.\n');
    for (const feature of ['permissions', 'identity']) {
        assert.ok(listing(directory, ['--feature', feature]).some(entry => entry.path === 'tests/unit/operational-settings.spec.ts'), feature);
    }
    const sharedCi = Object.keys(suitePolicy.groups).flatMap(group => listing(directory, ['--tier', 'ci', '--group', group]))
        .filter(entry => entry.path === 'tests/unit/operational-settings.spec.ts');
    assert.equal(sharedCi.length, 1);

    // The same detached inventory also owns feature/bundle and invalid-input selection.
    assert.deepEqual(listing(directory, ['--feature', 'finance']).map(entry => entry.path).sort(), [
        'tests/e2e/frontend-finance-added.spec.ts', 'tests/e2e/frontend-finance.spec.ts',
        'tests/e2e/nested/frontend-finance.spec.ts',
    ]);
    const web = listing(directory, ['--group', 'web']);
    assert.ok(web.some(entry => entry.path.endsWith('/new-contract.spec.ts')));
    assert.ok(web.every(entry => ['identity', 'frontend', 'infrastructure'].includes(entry.feature)));
    for (const arguments_ of [['--tier', 'unknown'], ['--feature', 'finances'], ['--group', 'unknown'], ['--feature']]) {
        const result = invoke(directory, ['list', ...arguments_]);
        assert.notEqual(result.status, 0);
        assert.equal(result.stdout, '');
    }
});

/**
 * Observe the actual runner argv with an explicit MySQL environment and one retained engine-sensitive source witness.
 * Reject a MariaDB-labeled attempt before another child launches, keeping second-driver evidence distinct from ordinary integration work.
 */
test('MySQL compatibility uses the actual driver and retained engine witnesses in one native invocation', t => {
    const directory = selectionFixture(t);
    const observed = observeRunnerCommands(directory);
    writeFixture(directory, 'tests/integration/new-persistence.spec.ts', "// Retained [mysql] physical witness.\n");
    const result = invoke(directory, ['mysql', '--prepared'], {...observed.environment, DB_TYPE: 'mysql'});
    assert.equal(result.status, 0, result.stderr);
    const commands = fs.readFileSync(observed.log, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    assert.equal(commands.length, 1);
    assert.equal(commands[0].phase, 'vitest');
    assert.ok(commands[0].args.includes('tests/integration/new-persistence.spec.ts'));
    assert.ok(commands[0].args.includes('--testNamePattern=\\[mysql\\]'));
    assert.ok(commands[0].args.includes('--project=integration'));
    assert.ok(!commands[0].args.includes('tests/unit/new-contract.spec.ts'));

    // A mislabeled MariaDB result must not be accepted as second-engine evidence.
    const rejected = invoke(directory, ['mysql', '--prepared'], {...observed.environment, DB_TYPE: 'mariadb'});
    assert.notEqual(rejected.status, 0);
    assert.match(rejected.stderr, /explicit DB_TYPE=mysql/u);
    assert.equal(fs.readFileSync(observed.log, 'utf8').trim().split('\n').length, 1);
});

/**
 * Exercise pure, browser-inclusive and explicitly projected feature selections through observed native children.
 * Require full-tier override plus exactly the appropriate generate/build preparation and selected framework boundaries.
 */
test('complete execution overrides inherited CI selection and generates once for a pure feature', t => {
    const directory = selectionFixture(t);
    const observed = observeRunnerCommands(directory);
    const result = invoke(directory, ['feature', 'frontend', '--tier', 'full'], {
        ...observed.environment, SURVEYOR_TEST_TIER: 'ci',
    });
    assert.equal(result.status, 0, result.stderr || result.error?.message);
    const commands = fs.readFileSync(observed.log, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    assert.equal(commands.length, 2);
    assert.deepEqual(commands[0].args, ['run', 'generate']);
    assert.equal(commands[1].phase, 'vitest');
    assert.ok(commands[1].args.includes('tests/unit/frontend-generation.spec.ts'));
    assert.ok(commands.every(command => command.tier === 'full'));

    // A feature's default journey includes its actual browser layer. An explicit
    // project remains a deliberate Vitest-only selection with no browser work.
    writeFixture(directory, 'tests/frontend/browser/frontend-client.spec.ts', '// Inert browser fixture.\n');
    fs.unlinkSync(observed.log);
    const browserFeature = invoke(directory, ['feature', 'frontend', '--tier', 'full'], observed.environment);
    assert.equal(browserFeature.status, 0, browserFeature.stderr || browserFeature.error?.message);
    const browserCommands = fs.readFileSync(observed.log, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    assert.deepEqual(browserCommands.map(command => command.phase), ['preparation', 'vitest', 'playwright']);
    assert.deepEqual(browserCommands[0].args, ['run', 'build']);
    assert.ok(browserCommands[2].args.includes('tests/frontend/browser/frontend-client.spec.ts'));
    fs.unlinkSync(observed.log);
    const pure = invoke(directory, ['feature', 'frontend', '--tier', 'full', '--project', 'database-free'], observed.environment);
    assert.equal(pure.status, 0, pure.stderr || pure.error?.message);
    const pureCommands = fs.readFileSync(observed.log, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    assert.deepEqual(pureCommands.map(command => command.phase), ['preparation', 'vitest']);
    assert.deepEqual(pureCommands[0].args, ['run', 'generate']);
});

/**
 * Add an installed-renderer integration witness and compare its selected project with an explicitly pure project.
 * Require one build for the former and generation only for the latter, preserving file/project admission rather than broadening the run.
 */
test('installed-SSR integration builds once before the selected runner without changing project admission', t => {
    const directory = selectionFixture(t);
    writeFixture(directory, 'tests/integration/frontend-profile-administration.spec.ts', '// Inert SSR inventory fixture.\n');
    const observed = observeRunnerCommands(directory);
    const result = invoke(directory, ['vitest', '--tier', 'ci', '--feature', 'identity', '--project', 'integration'], observed.environment);
    assert.equal(result.status, 0, result.stderr || result.error?.message);
    const commands = fs.readFileSync(observed.log, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    assert.equal(commands.length, 2);
    assert.deepEqual(commands[0].args, ['run', 'build']);
    assert.equal(commands[1].phase, 'vitest');
    assert.ok(commands[1].args.includes('tests/integration/frontend-profile-administration.spec.ts'));
    assert.deepEqual(commands[1].args.slice(-2), ['--project', 'integration']);

    // The same inventory contains installed SSR, but an explicitly pure project
    // must not build it or admit persistence merely because another layer exists.
    fs.unlinkSync(observed.log);
    const pure = invoke(directory, ['vitest', '--tier', 'ci', '--project', 'database-free'], observed.environment);
    assert.equal(pure.status, 0, pure.stderr || pure.error?.message);
    const pureCommands = fs.readFileSync(observed.log, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    assert.deepEqual(pureCommands[0].args, ['run', 'generate']);
    assert.ok(!pureCommands[1].args.includes('tests/integration/frontend-profile-administration.spec.ts'));
    assert.deepEqual(pureCommands[1].args.slice(-2), ['--project', 'database-free']);
});

/**
 * Run complete orchestration with actual fixture verdict summaries, including a failing advisory wrapper.
 * Require full selected scope, native lane/report evidence and separate advisory-review-needed status while resetter ordering remains intact.
 */
test('whole execution includes every runner and records advisory failure without making it an application failure', t => {
    const directory = selectionFixture(t);
    const observed = observeRunnerCommands(directory);
    writeFixture(directory, 'scripts/report-documentation.mjs', `
import fs from 'node:fs';
import path from 'node:path';
const output = process.argv[process.argv.indexOf('--output-dir') + 1];
const mode = process.argv[2] === '--tool-tests' ? 'tooling' : process.argv[2].slice(2);
const failed = mode === 'tooling';
fs.mkdirSync(output, {recursive: true});
fs.writeFileSync(path.join(output, 'summary-' + mode + '.json'), JSON.stringify({advisory: true, reviewNeeded: failed,
    checks: [{name: mode + '-tests', status: failed ? 'failed' : 'clean', childExitCode: failed ? 1 : 0}]}));
process.exitCode = failed ? 17 : 0;
`);
    const environment = {...observed.environment, SURVEYOR_TEST_TIER: 'ci', SURVEYOR_DATABASE_FREE_WORKERS: undefined};
    const result = invoke(directory, ['all', '--tier', 'ci'], environment);
    assert.equal(result.status, 0, result.stderr || result.error?.message);
    const reports = fs.readdirSync(path.join(directory, 'artifacts/test-runs')).filter(file => file.endsWith('.json'))
        .map(file => JSON.parse(fs.readFileSync(path.join(directory, 'artifacts/test-runs', file), 'utf8')))
        .filter(report => report.mode === 'all');
    assert.equal(reports.length, 1);
    const [execution] = reports;
    assert.equal(execution.tier, 'full');
    assert.equal(execution.status, 'advisory-review-needed');
    assert.equal(execution.applicationStatus, 'passed');
    assert.equal(execution.advisoryStatus, 'review-needed');
    assert.equal(execution.maximumFrameworkWorkers, 4);
    assert.equal(execution.lanes.find(lane => lane.label === 'database-free').workers, 1);
    assert.equal(execution.lanes.find(lane => lane.label === 'database-free-generation').workers, 1);
    assert.equal(execution.selectedFiles.length, 13);
    assert.deepEqual(new Set(execution.selectedFiles.map(entry => entry.layer)), new Set([
        'database-free', 'integration', 'client-browser', 'source-browser', 'e2e',
        'node-tooling', 'documentation-vitest', 'documentation-browser',
    ]));
    assert.deepEqual(execution.stages.slice(0, 2).map(stage => stage.label), ['build', 'test contracts']);
    assert.ok(execution.stages.some(stage => stage.label === 'application tooling' && stage.exitCode === 0));
    assert.ok(execution.stages.some(stage => stage.label === 'advisory --tool-tests' && stage.exitCode === 17));
    assert.ok(execution.stages.every(stage => stage.elapsedMs >= 0 && stage.startedAt));
    assert.equal(execution.advisoryReports.length, 3);
    const tooling = execution.advisoryChecks.find(result => result.report.endsWith('summary-tooling.json'));
    assert.deepEqual(tooling.checks, [{name: 'tooling-tests', status: 'failed', childExitCode: 1}]);
    assert.match(tooling.toolingError, /wrapper did not complete/u);
    assert.equal(JSON.parse(fs.readFileSync(tooling.report, 'utf8')).checks[0].status, 'failed');
    assert.deepEqual(new Set(execution.advisoryChecks.flatMap(result => result.checks.map(check => check.name))),
        new Set(['tooling-tests', 'content-tests', 'browser-tests']));
    const shards = execution.frameworkReports.filter(report => report.role === 'shard');
    assert.equal(shards.length, 3);
    assert.deepEqual(shards.flatMap(report => report.expectedFiles).sort(), execution.selectedFiles
        .filter(entry => ['database-free', 'integration'].includes(entry.layer)).map(entry => entry.path).sort());
    assert.equal(execution.frameworkReports.filter(report => report.role === 'merged').length, 1);
    const integration = execution.stages.find(stage => stage.label === 'Vitest integration-0');
    const browser = execution.stages.find(stage => stage.label === 'e2e');
    assert.ok(Date.parse(browser.startedAt) >= Date.parse(integration.finishedAt),
        'Without declared private schemas, browser resetters wait for integration completion');

    // An inventory without the exact generator owner still runs its similarly
    // named neighbor ordinarily and creates no empty trailing shard.
    fs.rmSync(path.join(directory, 'tests/unit/frontend-generation.spec.ts'));
    const withoutGenerator = invoke(directory, ['all', '--prepared', '--tier', 'ci'], environment);
    assert.equal(withoutGenerator.status, 0, withoutGenerator.stderr || withoutGenerator.error?.message);
    const absent = fs.readdirSync(path.join(directory, 'artifacts/test-runs')).filter(file => file.endsWith('.json'))
        .map(file => JSON.parse(fs.readFileSync(path.join(directory, 'artifacts/test-runs', file), 'utf8')))
        .find(report => report.mode === 'all'
            && !report.selectedFiles.some(entry => entry.path === 'tests/unit/frontend-generation.spec.ts'));
    assert.ok(absent);
    assert.equal(absent.selectedFiles.length, 12);
    assert.equal(absent.maximumFrameworkWorkers, 4);
    assert.equal(absent.lanes.find(lane => lane.label === 'database-free').workers, 1);
    assert.ok(absent.selectedFiles.some(entry => entry.path === 'tests/unit/frontend-generation-added.spec.ts'));
    assert.ok(!absent.lanes.some(lane => lane.label === 'database-free-generation'));
    assert.ok(!absent.vitestAssignments.some(assignment => assignment.label === 'database-free-generation'));
    const absentShards = absent.frameworkReports.filter(report => report.role === 'shard');
    assert.equal(absentShards.length, 2);
    assert.deepEqual(absentShards.flatMap(report => report.expectedFiles).sort(), absent.selectedFiles
        .filter(entry => ['database-free', 'integration'].includes(entry.layer)).map(entry => entry.path).sort());
});

/**
 * Observe ordinary and disabled-authentication browser invocations selected by the public E2E path.
 * Require exact forwarded controls, explicit tier and nonoverlapping output/JUnit/HTML lifetimes for both configurations.
 */
test('opposite-authentication execution preserves forwarded flags and both report lifetimes', t => {
    const directory = selectionFixture(t);
    writeFixture(directory, 'tests/e2e/frontend-authentication-disabled.spec.ts', '// Inert opposite-login inventory fixture.\n');
    const log = path.join(directory, 'browser-commands.jsonl');

    // Only executable delivery is replaced. The public orchestrator still
    // chooses and serially launches each real configuration and environment.
    writeFixture(directory, 'node_modules/@playwright/test/cli.js', "const fs = require('node:fs');\n"
        + "fs.appendFileSync(process.env.SUITE_FIXTURE_LOG, JSON.stringify({args: process.argv.slice(2), tier: process.env.SURVEYOR_TEST_TIER, junit: process.env.PLAYWRIGHT_JUNIT_OUTPUT, html: process.env.PLAYWRIGHT_HTML_OUTPUT_DIR}) + '\\n');\n");
    const junit = path.join(directory, 'junit.xml');
    const html = path.join(directory, 'html');
    const result = invoke(directory, ['e2e', '--prepared', '--tier', 'ci', '--', '--workers=1', '--retries=0'], {
        SUITE_FIXTURE_LOG: log, SURVEYOR_TEST_TIER: 'full', PLAYWRIGHT_JUNIT_OUTPUT: junit, PLAYWRIGHT_HTML_OUTPUT_DIR: html,
    });
    assert.equal(result.status, 0, result.stderr || result.error?.message);
    const commands = fs.readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    assert.equal(commands.length, 2);
    assert.ok(commands[0].args.includes('playwright.config.ts'));
    assert.ok(!commands[0].args.some(argument => argument.endsWith('/frontend-authentication-disabled.spec.ts')));
    assert.ok(commands[1].args.includes('playwright.authentication-disabled.config.ts'));
    assert.ok(commands.every(command => command.tier === 'ci'));
    assert.ok(commands.every(command => command.args.includes('--workers=1') && command.args.includes('--retries=0')));
    assert.ok(commands[0].args.includes('tests/e2e/frontend-finance.spec.ts'));
    assert.ok(commands[0].args.includes('tests/e2e/nested/frontend-finance.spec.ts'));
    assert.deepEqual(commands.map(command => command.args[command.args.indexOf('--output') + 1]), [
        path.join('test-results', 'e2e'), path.join('test-results', 'authentication-disabled'),
    ]);
    assert.equal(commands[0].junit, junit);
    assert.equal(commands[1].junit, path.join(directory, 'junit-authentication-disabled.xml'));
    assert.equal(commands[0].html, html);
    assert.equal(commands[1].html, html + '-authentication-disabled');
});

/**
 * Select a browser layer whose requested feature owns no file in the detached inventory.
 * Require explicit nonzero no-tests admission failure before an empty invocation could be described as verification.
 */
test('an explicitly empty browser selection cannot report successful verification', t => {
    const directory = selectionFixture(t);
    const result = invoke(directory, ['e2e', '--prepared', '--tier', 'ci', '--feature', 'migrations']);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /No .*selected/iu);
});

/**
 * Run the complete prepared inventory through inert explicit framework delivery boundaries.
 * Require distinct browser configurations/reports/output roots and one report-only Vitest replay without rerunning native cases.
 */
test('complete orchestration preserves each browser layer and opposite-login reports', t => {
    const directory = selectionFixture(t);
    writeFixture(directory, 'tests/e2e/frontend-authentication-disabled.spec.ts', '// Inert opposite-login inventory fixture.\n');
    const observed = observeRunnerCommands(directory);
    writeFixture(directory, 'node_modules/@playwright/test/cli.js', "const fs = require('node:fs');\n"
        + "fs.appendFileSync(process.env.SUITE_FIXTURE_LOG, JSON.stringify({phase: 'browser', args: process.argv.slice(2), tier: process.env.SURVEYOR_TEST_TIER, junit: process.env.PLAYWRIGHT_JUNIT_OUTPUT, html: process.env.PLAYWRIGHT_HTML_OUTPUT_DIR, sourceManaged: process.env.SURVEYOR_MANAGED_SOURCE_TEST}) + '\\n');\n");

    // Offline tooling is another explicit executable boundary in this fixture.
    // No copied application or maintained tooling case is executed here.
    for (const file of [...suitePolicy.tooling, ...suitePolicy.nightlyTooling]) {
        writeFixture(directory, file, "import {test} from 'node:test';\ntest('inert tooling delivery', () => {});\n");
    }
    const result = invoke(directory, ['all', '--prepared', '--tier', 'full'], {
        ...observed.environment, SURVEYOR_TEST_TIER: 'ci', SURVEYOR_DATABASE_FREE_WORKERS: undefined,
        PLAYWRIGHT_JUNIT_OUTPUT: '', PLAYWRIGHT_HTML_OUTPUT_DIR: '',
    });
    assert.equal(result.status, 0, result.stderr || result.error?.message);
    const commands = fs.readFileSync(observed.log, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    const vitestCommands = commands.filter(command => command.phase === 'vitest');
    const native = vitestCommands.filter(command => !command.args.some(argument => argument.startsWith('--merge-reports=')));
    assert.equal(native.length, 3);
    assert.deepEqual(new Set(native.map(command => command.args[command.args.indexOf('--project') + 1])),
        new Set(['database-free', 'integration']));
    assert.ok(native.filter(command => command.args[command.args.indexOf('--project') + 1] === 'database-free')
        .every(command => command.args.includes('--maxWorkers=1')));
    const generation = native.filter(command => command.args.includes('tests/unit/frontend-generation.spec.ts'));
    assert.equal(generation.length, 1);
    assert.deepEqual(generation[0].args.filter(argument => argument.endsWith('.spec.ts')),
        ['tests/unit/frontend-generation.spec.ts']);
    const ordinary = native.find(command => command.args.includes('tests/unit/frontend-generation-added.spec.ts'));
    assert.ok(ordinary && ordinary !== generation[0]);
    assert.deepEqual(native.flatMap(command => command.args.filter(argument => argument.endsWith('.spec.ts'))).sort(),
        ['tests/unit/frontend-generation.spec.ts', 'tests/unit/frontend-generation-added.spec.ts',
            'tests/unit/new-contract.spec.ts', 'tests/integration/new-persistence.spec.ts'].sort());
    assert.equal(vitestCommands.filter(command => command.args.some(argument => argument.startsWith('--merge-reports='))).length, 1);
    const browser = commands.filter(command => command.phase === 'browser');
    assert.equal(browser.length, 4);
    assert.deepEqual(browser.map(command => command.args[command.args.indexOf('--config') + 1]), [
        'playwright.frontend.config.ts', 'playwright.config.ts',
        'playwright.authentication-disabled.config.ts', 'playwright.integration.config.ts',
    ]);
    assert.equal(new Set(browser.map(command => command.junit)).size, 4);
    assert.equal(new Set(browser.map(command => command.html)).size, 4);
    const outputs = browser.map(command => command.args[command.args.indexOf('--output') + 1]?.replaceAll('\\', '/'));
    assert.ok(browser.every(command => command.args.includes('--output')));
    assert.equal(new Set(outputs).size, 4);
    for (const output of outputs) {
        assert.ok(output && output !== 'test-results');
        assert.ok(outputs.every(other => other === output || !output.startsWith(other + '/')));
    }
    for (const report of browser.map(command => command.html)) {
        assert.ok(report && report !== 'playwright-report');

        // No later reporter may own a parent directory of earlier reports.
        assert.ok(browser.every(command => command.html === report || !report.startsWith(command.html + '/')));
    }
    assert.equal(browser[3].sourceManaged, '1');
    assert.ok(commands.every(command => command.tier === 'full'));
});

/**
 * Coordinate real spawned fixture children at explicit barriers while one private schema lane fails.
 * Require bounded overlap, complete file assignment, target/cache isolation, persisted ownership, child drain and no replayed tests;
 * then reject invalid target/worker admission before another framework starts or synthetic credentials enter diagnostic evidence.
 */
test('complete execution partitions private database lanes and drains every runner after one lane fails', t => {
    const directory = selectionFixture(t);
    writeFixture(directory, 'tests/e2e/frontend-authentication-disabled.spec.ts', '// Inert opposite-login file.\n');
    const names = ['lane-alpha', 'lane-beta', 'lane-gamma', 'lane-delta', 'lane-epsilon'];
    for (const name of names) writeFixture(directory, `tests/integration/${name}.spec.ts`, '// Inert integration file.\n');
    const policy = JSON.parse(fs.readFileSync(path.join(directory, 'tests/suites.json'), 'utf8'));
    policy.integrationFileCostMs = Object.fromEntries(names.map((name, index) =>
        [`tests/integration/${name}.spec.ts`, [90, 80, 70, 40, 30][index]]));
    policy.integrationUnknownFileCostMs = 25;
    writeFixture(directory, 'tests/suites.json', JSON.stringify(policy));
    const log = path.join(directory, 'parallel-events.jsonl');
    const markers = path.join(directory, 'markers');
    fs.mkdirSync(markers);

    // Only framework delivery is inert. The actual public runner owns target
    // admission, process scheduling, complete file assignment and report paths.
    const common = `
import fs from 'node:fs';
import path from 'node:path';
const args = process.argv.slice(2);
const markers = process.env.PARALLEL_FIXTURE_MARKERS;
const record = (label, event, details = {}) => fs.appendFileSync(process.env.PARALLEL_FIXTURE_LOG,
    JSON.stringify({label, event, ...details}) + '\\n');
const flag = name => fs.writeFileSync(path.join(markers, name), 'ready');
async function waitForMarkers(required = ['database-free', 'surveyor_lane_test_0', 'surveyor_lane_test_1']) {
    const began = Date.now();
    while (!required.every(name => fs.existsSync(path.join(markers, name)))) {
        if (Date.now() - began > 5000) throw new Error('The actual runner did not overlap admitted lanes: ' + required.join(', '));
        await new Promise(resolve => setTimeout(resolve, 5));
    }
}
async function aggregateSnapshot() {
    const runtime = path.dirname(process.env.SETTINGS_FILE);
    const aggregate = path.dirname(path.dirname(runtime)) + '.json';
    const began = Date.now();
    while (true) {
        try {
            return JSON.parse(fs.readFileSync(aggregate, 'utf8'));
        } catch { /* A concurrent complete JSON publication may be between truncate/write. */ }
        if (Date.now() - began > 5000) throw new Error('The actual aggregate could not be read');
        await new Promise(resolve => setTimeout(resolve, 5));
    }
}
async function recordedFailure() {
    const began = Date.now();
    while (true) {
        if ((await aggregateSnapshot()).stages.some(stage => stage.exitCode === 7)) return;
        if (Date.now() - began > 5000) throw new Error('The failed child did not reach the actual aggregate');
        await new Promise(resolve => setTimeout(resolve, 5));
    }
}
`;
    writeFixture(directory, 'node_modules/vitest/vitest.mjs', common + `
const replay = args.some(value => value.startsWith('--merge-reports='));
if (replay) {
    record('replay', 'start', {files: args.filter(value => value.endsWith('.spec.ts')),
        viteCache: process.env.SURVEYOR_VITEST_CACHE_DIR,
        moduleCache: args.find(value => value.startsWith('--fsModuleCachePath=')),
        moduleCacheMode: args.find(value => value.startsWith('--fsModuleCache=')) ?? null});
    record('replay', 'finish');
} else {
    const project = args[args.indexOf('--project') + 1];
    const files = args.filter(value => value.endsWith('.spec.ts'));
    const label = project === 'database-free'
        ? (files.length === 1 && files[0] === 'tests/unit/frontend-generation.spec.ts' ? 'database-free-generation' : project)
        : process.env.TEST_DB_NAME;
    const runtime = path.dirname(process.env.SETTINGS_FILE);
    const aggregate = await aggregateSnapshot();
    record(label, 'start', {project, files,
        database: process.env.DB_NAME, testDatabase: process.env.TEST_DB_NAME, e2eDatabase: process.env.E2E_DB_NAME,
        user: process.env.DB_USER, allTargetsLeaked: process.env.SURVEYOR_TEST_DATABASES_JSON !== undefined,
        privateSettings: process.env.SETTINGS_FILE, workers: args.find(value => value.startsWith('--maxWorkers=')),
        viteCache: process.env.SURVEYOR_VITEST_CACHE_DIR,
        moduleCache: args.find(value => value.startsWith('--fsModuleCachePath=')),
        moduleCacheMode: args.find(value => value.startsWith('--fsModuleCache=')) ?? null,
        ownershipPersisted: aggregate.ownedRuntimeDirectories.includes(runtime)});
    flag(label);
    await waitForMarkers();
    const blob = args.find(value => value.startsWith('--outputFile.blob=')).slice('--outputFile.blob='.length);
    fs.writeFileSync(blob, '{}');
    if (label === 'surveyor_lane_test_1') {
        record(label, 'finish');
        process.exitCode = 7;
    } else {
        await recordedFailure();
        record(label, 'finish', {failureRecorded: true});
    }
}
`);
    writeFixture(directory, 'node_modules/@playwright/test/cli.js', common + `
const config = args[args.indexOf('--config') + 1];
record(config, 'start', {workers: args.filter(value => value.startsWith('--workers=')),
    database: process.env.E2E_DB_NAME, allTargetsLeaked: process.env.SURVEYOR_TEST_DATABASES_JSON !== undefined,
    settings: process.env.SETTINGS_FILE, headers: process.env.E2E_HEADER_IMG_DIR, invoices: process.env.E2E_INVOICE_DIR,
    output: args[args.indexOf('--output') + 1]});
if (config === 'playwright.frontend.config.ts') {
    flag('client-browser');
    await waitForMarkers();
}
record(config, 'finish');
`);
    writeFixture(directory, 'scripts/tests/test-suites.test.mjs', common + `
record('tooling', 'start', {database: process.env.TEST_DB_NAME,
    allTargetsLeaked: process.env.SURVEYOR_TEST_DATABASES_JSON !== undefined});
flag('tooling');
await waitForMarkers(['tooling', 'tooling-peer']);
await recordedFailure();
record('tooling', 'finish', {failureRecorded: true});
`);
    writeFixture(directory, 'scripts/tests/tooling-peer.test.mjs', common + `
record('tooling-peer', 'start', {database: process.env.TEST_DB_NAME,
    allTargetsLeaked: process.env.SURVEYOR_TEST_DATABASES_JSON !== undefined});
flag('tooling-peer');
await waitForMarkers(['tooling', 'tooling-peer']);
record('tooling-peer', 'finish');
`);
    writeFixture(directory, 'scripts/report-documentation.mjs', common + `
const mode = args[0];
const output = args[args.indexOf('--output-dir') + 1];
const name = mode === '--tool-tests' ? 'tooling' : mode.slice(2);
record(mode, 'start', {database: process.env.E2E_DB_NAME,
    allTargetsLeaked: process.env.SURVEYOR_TEST_DATABASES_JSON !== undefined});
fs.mkdirSync(output, {recursive: true});
fs.writeFileSync(path.join(output, 'summary-' + name + '.json'), JSON.stringify({advisory: true,
    reviewNeeded: false, checks: [{name: name + '-tests', status: 'clean', childExitCode: 0}]}));
record(mode, 'finish');
`);
    const targets = [0, 1, 2].map(index => ({host: '127.0.0.1', port: 3306, user: 'lane_user_' + index,
        password: 'fixture-secret-' + index, database: 'surveyor_lane_test_' + index, type: 'mariadb'}));
    const environment = {SURVEYOR_TEST_DATABASES_JSON: JSON.stringify(targets),
        SURVEYOR_DATABASE_FREE_WORKERS: '2', E2E_DB_HOST: '127.0.0.1', E2E_DB_PORT: '3306',
        E2E_DB_NAME: 'surveyor_browser_test', E2E_DB_USER: 'browser_user',
        PARALLEL_FIXTURE_LOG: log, PARALLEL_FIXTURE_MARKERS: markers};
    const result = invoke(directory, ['all', '--prepared'], environment);
    assert.equal(result.status, 1, result.stderr || result.error?.message);
    assert.ok(result.stdout.indexOf('Execution report: ') >= 0
        && result.stdout.indexOf('Execution report: ') < result.stdout.indexOf('Running '),
        'The private report must be announced before a child can create runtime state');
    const events = fs.readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    const firstFinish = events.findIndex(event => event.event === 'finish');
    assert.deepEqual(new Set(events.slice(0, firstFinish).map(event => event.label)),
        new Set(['database-free', 'surveyor_lane_test_0', 'surveyor_lane_test_1']));
    assert.equal(events[firstFinish].label, 'surveyor_lane_test_1');
    assert.ok(events.findIndex(event => event.event === 'start' && event.label === 'surveyor_lane_test_2') > firstFinish,
        'The queued schema lane starts after the failed initial owner releases its reservation');

    // Observe actual child delivery rather than trusting only the reported cap.
    // The explicit two-worker shard fills the initial four-worker prefix with two schema owners.
    const active = new Map();
    let used = 0;
    let maximum = 0;
    for (const event of events) {
        if (event.event === 'start') {
            assert.ok(!active.has(event.label));
            const workers = event.project ? Number(event.workers.slice('--maxWorkers='.length)) : 1;
            active.set(event.label, workers);
            used += workers;
            maximum = Math.max(maximum, used);
            assert.ok(used <= 4, 'Observed native framework workers exceed the shared capacity');
        } else {
            assert.ok(active.has(event.label));
            used -= active.get(event.label);
            active.delete(event.label);
        }
    }
    assert.equal(maximum, 4);
    assert.equal(used, 0);
    assert.equal(active.size, 0);
    const integration = events.filter(event => event.event === 'start' && event.project === 'integration');
    assert.equal(integration.length, 3);
    const assigned = integration.flatMap(event => event.files);
    assert.equal(new Set(assigned).size, 6);
    assert.deepEqual(assigned.sort(), [...names.map(name => `tests/integration/${name}.spec.ts`), 'tests/integration/new-persistence.spec.ts'].sort());
    assert.deepEqual(integration.find(event => event.database === targets[0].database).files,
        ['tests/integration/lane-alpha.spec.ts', 'tests/integration/new-persistence.spec.ts']);
    assert.deepEqual(integration.find(event => event.database === targets[1].database).files,
        ['tests/integration/lane-beta.spec.ts', 'tests/integration/lane-epsilon.spec.ts']);
    assert.deepEqual(integration.find(event => event.database === targets[2].database).files,
        ['tests/integration/lane-gamma.spec.ts', 'tests/integration/lane-delta.spec.ts']);
    for (const event of integration) {
        assert.equal(event.database, event.testDatabase);
        assert.equal(event.database, event.e2eDatabase);
        assert.equal(event.workers, '--maxWorkers=1');
        assert.equal(event.ownershipPersisted, true);
        assert.ok(event.privateSettings.includes(path.join('runtime', 'integration-')));
    }
    const free = events.find(event => event.event === 'start' && event.project === 'database-free');
    assert.equal(free.database, 'surveyor_unconnected_test');
    assert.equal(free.testDatabase, 'surveyor_unconnected_test');
    assert.equal(free.e2eDatabase, 'surveyor_unconnected_test');
    assert.equal(free.workers, '--maxWorkers=2');
    assert.equal(free.ownershipPersisted, true);
    assert.deepEqual(free.files.sort(), ['tests/unit/frontend-generation-added.spec.ts', 'tests/unit/new-contract.spec.ts']);
    const generation = events.find(event => event.event === 'start' && event.label === 'database-free-generation');
    assert.deepEqual(generation.files, ['tests/unit/frontend-generation.spec.ts']);
    assert.equal(generation.project, 'database-free');
    assert.equal(generation.database, 'surveyor_unconnected_test');
    assert.equal(generation.testDatabase, 'surveyor_unconnected_test');
    assert.equal(generation.e2eDatabase, 'surveyor_unconnected_test');
    assert.equal(generation.workers, '--maxWorkers=2');
    assert.equal(generation.ownershipPersisted, true);
    const generationStart = events.indexOf(generation);
    for (const label of ['database-free', ...targets.map(target => target.database), 'tooling', 'tooling-peer', '--tool-tests', '--content']) {
        assert.ok(generationStart > events.findIndex(event => event.label === label && event.event === 'finish'),
            'The generator must wait for the naturally completed dependency: ' + label);
    }
    const advisoryStart = events.findIndex(event => event.label === '--tool-tests' && event.event === 'start');
    for (const label of ['tooling', 'tooling-peer']) {
        const start = events.findIndex(event => event.label === label && event.event === 'start');
        const finish = events.findIndex(event => event.label === label && event.event === 'finish');
        const sibling = label === 'tooling' ? 'tooling-peer' : 'tooling';
        assert.ok(start >= 0 && finish > start && finish < advisoryStart);
        assert.ok(finish > events.findIndex(event => event.label === sibling && event.event === 'start'));
        assert.equal(events[start].database, 'surveyor_unconnected_test');
    }
    assert.ok(events.every(event => event.allTargetsLeaked !== true));
    const browserStarts = events.filter(event => event.event === 'start' && event.label.startsWith('playwright'));
    assert.deepEqual(browserStarts.map(event => event.label), ['playwright.frontend.config.ts', 'playwright.config.ts',
        'playwright.authentication-disabled.config.ts', 'playwright.integration.config.ts']);
    assert.ok(browserStarts.every(event => event.database === 'surveyor_browser_test' && event.workers.includes('--workers=1')));
    const sourceStart = events.findIndex(event => event.label === 'playwright.integration.config.ts' && event.event === 'start');
    assert.ok(sourceStart > events.findIndex(event => event.label === 'replay' && event.event === 'finish'));
    assert.ok(sourceStart > events.findIndex(event => event.label === '--browser' && event.event === 'finish'));
    assert.ok(sourceStart > events.findIndex(event => event.label === '--content' && event.event === 'finish'));
    const generationFinish = events.findIndex(event => event.label === 'database-free-generation' && event.event === 'finish');
    assert.ok(sourceStart > generationFinish);
    assert.ok(events.findIndex(event => event.label === 'replay' && event.event === 'start') > generationFinish);
    assert.equal(events.filter(event => event.label === 'replay' && event.event === 'start').length, 1);
    assert.deepEqual(events.find(event => event.label === 'replay' && event.event === 'start').files, []);
    const cacheOwners = events.filter(event => event.event === 'start' && (event.project || event.label === 'replay'));
    assert.equal(cacheOwners.length, 6);
    assert.equal(new Set(cacheOwners.map(event => event.viteCache)).size, 6);
    assert.equal(new Set(cacheOwners.map(event => event.moduleCache)).size, 6);
    assert.ok(cacheOwners.every(event => typeof event.moduleCache === 'string'
        && event.moduleCache.startsWith('--fsModuleCachePath=') && event.moduleCache.includes('vitest-cache')));
    for (const event of cacheOwners) {
        assert.equal(event.moduleCacheMode, event.project && process.platform === 'win32' ? '--fsModuleCache=false' : null);
    }
    assert.ok(cacheOwners.every(event => event.viteCache.includes(path.join('vitest-cache', event.label === 'replay'
        ? 'replay' : event.project === 'database-free' ? event.label : 'integration-'))));
    for (const name of ['database-free', 'database-free-generation', ...targets.map(target => target.database),
        'tooling', 'tooling-peer', '--tool-tests', '--content', '--browser']) {
        assert.equal(events.filter(event => event.label === name && event.event === 'finish').length, 1, name);
    }
    for (const label of ['database-free', 'surveyor_lane_test_0', 'surveyor_lane_test_2', 'tooling']) {
        assert.equal(events.find(event => event.label === label && event.event === 'finish').failureRecorded, true,
            'A sibling must remain active until the actual failing child is recorded');
    }
    assert.equal(events[generationFinish].failureRecorded, true,
        'The trailing selected owner still runs after the earlier failure has been recorded');
    const reports = fs.readdirSync(path.join(directory, 'artifacts/test-runs')).filter(file => file.endsWith('.json'));
    assert.equal(reports.length, 1);
    const reportText = fs.readFileSync(path.join(directory, 'artifacts/test-runs', reports[0]), 'utf8');
    const report = JSON.parse(reportText);
    assert.equal(report.applicationStatus, 'failed');
    assert.equal(report.advisoryStatus, 'clean');
    assert.equal(report.maximumFrameworkWorkers, 4);
    const laneWeights = Object.fromEntries(report.lanes.map(lane => [lane.label, lane.workers]));
    assert.deepEqual(laneWeights, {'database-free': 2, 'database-free-generation': 2, 'integration-0': 1, 'integration-1': 1,
        'integration-2': 1, 'application tooling': 2, 'advisory Node and content': 1, browsers: 1, 'Vitest report replay': 1});
    for (const {startedAt} of report.lanes) {
        const active = report.lanes.filter(lane => lane.startedAt <= startedAt && startedAt < lane.finishedAt);
        assert.ok(active.reduce((count, lane) => count + lane.workers, 0) <= report.maximumFrameworkWorkers);
    }
    const toolingCommand = report.stages.find(stage => stage.label === 'application tooling').command;
    assert.ok(toolingCommand.includes('--test-concurrency=2'));
    assert.deepEqual(toolingCommand.filter(argument => argument.endsWith('.test.mjs')),
        ['scripts/tests/test-suites.test.mjs', 'scripts/tests/tooling-peer.test.mjs']);
    assert.equal(report.lanes.every(lane => lane.finishedAt && lane.status !== 'running'), true);
    assert.equal(report.ownedRuntimeDirectories.length, 5);
    assert.ok(report.ownedRuntimeDirectories.every(owner => fs.existsSync(owner)));
    const systemDirectory = report.ownedRuntimeDirectories.find(owner => path.basename(owner) === 'e2e');
    for (const browser of browserStarts.filter(event => event.label === 'playwright.config.ts'
        || event.label === 'playwright.authentication-disabled.config.ts')) {
        assert.equal(browser.settings, path.join(systemDirectory, 'settings.csv'));
        assert.equal(browser.headers, path.relative(directory, path.join(systemDirectory, 'headers')));
        assert.equal(browser.invoices, path.relative(directory, path.join(systemDirectory, 'invoices')));
    }
    assert.ok(targets.every(target => !reportText.includes(target.password)));
    const shards = report.frameworkReports.filter(item => item.role === 'shard');
    assert.equal(shards.length, 5);
    assert.deepEqual(shards.flatMap(shard => shard.expectedFiles).sort(), report.selectedFiles
        .filter(entry => ['database-free', 'integration'].includes(entry.layer)).map(entry => entry.path).sort());
    assert.deepEqual(report.vitestAssignments.find(assignment => assignment.label === 'database-free-generation'), {
        label: 'database-free-generation', files: ['tests/unit/frontend-generation.spec.ts'],
        after: ['database-free', 'integration-0', 'integration-1', 'integration-2', 'application tooling', 'advisory Node and content'],
    });
    assert.equal(report.frameworkReports.filter(item => item.role === 'merged').length, 1);
    const completedLog = fs.readFileSync(log, 'utf8');
    for (const invalid of [
        {...environment, SURVEYOR_TEST_DATABASES_JSON: JSON.stringify([targets[0], targets[0], targets[2]])},
        {...environment, SURVEYOR_TEST_DATABASES_JSON: JSON.stringify([{...targets[0], database: environment.E2E_DB_NAME}, targets[1], targets[2]])},
        {...environment, SURVEYOR_TEST_DATABASES_JSON: JSON.stringify([targets[0], {...targets[1], host: 'localhost', database: targets[0].database}, targets[2]])},
        {...environment, SURVEYOR_TEST_DATABASES_JSON: JSON.stringify([targets[0], {...targets[1], host: 'localhost', port: 3307, database: targets[0].database.toUpperCase()}, targets[2]])},
        {...environment, SURVEYOR_TEST_DATABASES_JSON: JSON.stringify([{...targets[0], host: 'localhost', port: 3307, database: environment.E2E_DB_NAME.toUpperCase()}, targets[1], targets[2]])},
        {...environment, SURVEYOR_TEST_DATABASES_JSON: JSON.stringify([targets[0], {...targets[1], host: 'localhost', port: 3307, user: targets[0].user.toUpperCase()}, targets[2]])},
        {...environment, SURVEYOR_TEST_DATABASES_JSON: JSON.stringify([{...targets[0], host: 'localhost', port: 3307, user: environment.E2E_DB_USER.toUpperCase()}, targets[1], targets[2]])},
        {...environment, SURVEYOR_TEST_DATABASES_JSON: '{"password":"fixture-secret-0"'},
        {...environment, SURVEYOR_DATABASE_FREE_WORKERS: '4'},
    ]) {
        const refused = invoke(directory, ['all', '--prepared'], invalid);
        assert.notEqual(refused.status, 0);
        assert.equal(fs.readFileSync(log, 'utf8'), completedLog, 'Invalid admission must not start another framework');
        assert.ok(targets.every(target => !refused.stderr.includes(target.password)));
    }
    const workers = invoke(directory, ['all', '--prepared', '--', '--workers=2'], environment);
    assert.notEqual(workers.status, 0);
    assert.match(workers.stderr, /one browser worker/u);
    assert.equal(fs.readFileSync(log, 'utf8'), completedLog);
});
