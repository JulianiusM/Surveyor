/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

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

/** Build a detached inventory; execution contracts explicitly replace its framework delivery. */
function selectionFixture(t) {
    const directory = fs.mkdtempSync(path.join(temporaryRoot, 'surveyor-test-suites-'));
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

    // Include every discovery root, one exact reviewed exclusion and new files
    // whose names resemble excluded coverage without being that existing file.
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

/** Write only the fixture's explicitly named files, never application or maintained test inputs. */
function writeFixture(directory, filename, content) {
    const target = path.join(directory, filename);
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.writeFileSync(target, content);
}

/** Invoke public orchestration with real Node argument/environment handling and no shell. */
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

/** Read the public listing rather than importing a test-only selection implementation. */
function listing(directory, arguments_ = [], environment = {}) {
    const result = invoke(directory, ['list', ...arguments_], environment);
    assert.equal(result.status, 0, result.stderr || result.error?.message);
    return JSON.parse(result.stdout);
}

/** Observe the real process boundary while substituting only build/test executable delivery. */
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

    // Every current test belongs to one concern, and the three CI jobs together
    // cover exactly the complete CI selection without duplicated file execution.
    const bundled = Object.keys(suitePolicy.groups).flatMap(group => selectTests({tier: 'ci', group}).map(entry => entry.path));
    assert.equal(new Set(bundled).size, bundled.length);
    assert.deepEqual(bundled.sort(), selectTests({tier: 'ci'}).map(entry => entry.path).sort());
    for (const feature of Object.keys(suitePolicy.features)) {
        assert.ok(selectTests({feature}).every(entry => entry.feature === feature
            || suitePolicy.sharedFeatureFiles?.[entry.path]?.includes(feature)));
    }

    // An exclusion cannot become a forgotten/stale inventory entry. Full runs
    // retain every reviewed historical/compiler/E2E file outside ordinary CI.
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
    const result = invoke(directory, ['all', '--tier', 'ci'], {...observed.environment, SURVEYOR_TEST_TIER: 'ci'});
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
    assert.equal(execution.frameworkReports.filter(report => report.role === 'shard').length, 2);
    assert.equal(execution.frameworkReports.filter(report => report.role === 'merged').length, 1);
    const integration = execution.stages.find(stage => stage.label === 'Vitest integration-0');
    const browser = execution.stages.find(stage => stage.label === 'e2e');
    assert.ok(Date.parse(browser.startedAt) >= Date.parse(integration.finishedAt),
        'Without declared private schemas, browser resetters wait for integration completion');
});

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

test('an explicitly empty browser selection cannot report successful verification', t => {
    const directory = selectionFixture(t);
    const result = invoke(directory, ['e2e', '--prepared', '--tier', 'ci', '--feature', 'migrations']);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /No .*selected/iu);
});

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
        ...observed.environment, SURVEYOR_TEST_TIER: 'ci',
        PLAYWRIGHT_JUNIT_OUTPUT: '', PLAYWRIGHT_HTML_OUTPUT_DIR: '',
    });
    assert.equal(result.status, 0, result.stderr || result.error?.message);
    const commands = fs.readFileSync(observed.log, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    const vitestCommands = commands.filter(command => command.phase === 'vitest');
    const native = vitestCommands.filter(command => !command.args.some(argument => argument.startsWith('--merge-reports=')));
    assert.equal(native.length, 2);
    assert.deepEqual(new Set(native.map(command => command.args[command.args.indexOf('--project') + 1])),
        new Set(['database-free', 'integration']));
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
async function initialBarrier() {
    const required = ['database-free', 'surveyor_lane_test_0', 'surveyor_lane_test_1', 'surveyor_lane_test_2', 'tooling', 'client-browser'];
    const began = Date.now();
    while (!required.every(name => fs.existsSync(path.join(markers, name)))) {
        if (Date.now() - began > 5000) throw new Error('The actual runner did not overlap its initial admitted lanes');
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
    const label = project === 'database-free' ? project : process.env.TEST_DB_NAME;
    const runtime = path.dirname(process.env.SETTINGS_FILE);
    const aggregate = await aggregateSnapshot();
    record(label, 'start', {project, files: args.filter(value => value.endsWith('.spec.ts')),
        database: process.env.DB_NAME, testDatabase: process.env.TEST_DB_NAME, e2eDatabase: process.env.E2E_DB_NAME,
        user: process.env.DB_USER, allTargetsLeaked: process.env.SURVEYOR_TEST_DATABASES_JSON !== undefined,
        privateSettings: process.env.SETTINGS_FILE, workers: args.find(value => value.startsWith('--maxWorkers=')),
        viteCache: process.env.SURVEYOR_VITEST_CACHE_DIR,
        moduleCache: args.find(value => value.startsWith('--fsModuleCachePath=')),
        moduleCacheMode: args.find(value => value.startsWith('--fsModuleCache=')) ?? null,
        ownershipPersisted: aggregate.ownedRuntimeDirectories.includes(runtime)});
    flag(label);
    await initialBarrier();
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
    output: args[args.indexOf('--output') + 1]});
if (config === 'playwright.frontend.config.ts') {
    flag('client-browser');
    await initialBarrier();
}
record(config, 'finish');
`);
    writeFixture(directory, 'scripts/tests/test-suites.test.mjs', common + `
record('tooling', 'start', {database: process.env.TEST_DB_NAME,
    allTargetsLeaked: process.env.SURVEYOR_TEST_DATABASES_JSON !== undefined});
flag('tooling');
await initialBarrier();
await recordedFailure();
record('tooling', 'finish', {failureRecorded: true});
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
        new Set(['database-free', 'surveyor_lane_test_0', 'surveyor_lane_test_1', 'surveyor_lane_test_2', 'tooling',
            'playwright.frontend.config.ts']));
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
    assert.deepEqual(free.files.sort(), ['tests/unit/frontend-generation-added.spec.ts',
        'tests/unit/frontend-generation.spec.ts', 'tests/unit/new-contract.spec.ts']);
    assert.ok(events.every(event => event.allTargetsLeaked !== true));
    const browserStarts = events.filter(event => event.event === 'start' && event.label.startsWith('playwright'));
    assert.deepEqual(browserStarts.map(event => event.label), ['playwright.frontend.config.ts', 'playwright.config.ts',
        'playwright.authentication-disabled.config.ts', 'playwright.integration.config.ts']);
    assert.ok(browserStarts.every(event => event.database === 'surveyor_browser_test' && event.workers.includes('--workers=1')));
    const sourceStart = events.findIndex(event => event.label === 'playwright.integration.config.ts' && event.event === 'start');
    assert.ok(sourceStart > events.findIndex(event => event.label === 'replay' && event.event === 'finish'));
    assert.ok(sourceStart > events.findIndex(event => event.label === '--browser' && event.event === 'finish'));
    assert.ok(sourceStart > events.findIndex(event => event.label === '--content' && event.event === 'finish'));
    assert.equal(events.filter(event => event.label === 'replay' && event.event === 'start').length, 1);
    assert.deepEqual(events.find(event => event.label === 'replay' && event.event === 'start').files, []);
    const cacheOwners = events.filter(event => event.event === 'start' && (event.project || event.label === 'replay'));
    assert.equal(cacheOwners.length, 5);
    assert.equal(new Set(cacheOwners.map(event => event.viteCache)).size, 5);
    assert.equal(new Set(cacheOwners.map(event => event.moduleCache)).size, 5);
    assert.ok(cacheOwners.every(event => typeof event.moduleCache === 'string'
        && event.moduleCache.startsWith('--fsModuleCachePath=') && event.moduleCache.includes('vitest-cache')));
    for (const event of cacheOwners) {
        assert.equal(event.moduleCacheMode, event.project && process.platform === 'win32' ? '--fsModuleCache=false' : null);
    }
    assert.ok(cacheOwners.every(event => event.viteCache.includes(path.join('vitest-cache', event.label === 'replay'
        ? 'replay' : event.project === 'database-free' ? 'database-free' : 'integration-'))));
    for (const name of ['database-free', ...targets.map(target => target.database), 'tooling', '--tool-tests', '--content', '--browser']) {
        assert.equal(events.filter(event => event.label === name && event.event === 'finish').length, 1, name);
    }
    for (const label of ['database-free', 'surveyor_lane_test_0', 'surveyor_lane_test_2', 'tooling']) {
        assert.equal(events.find(event => event.label === label && event.event === 'finish').failureRecorded, true,
            'A sibling must remain active until the actual failing child is recorded');
    }
    const reports = fs.readdirSync(path.join(directory, 'artifacts/test-runs')).filter(file => file.endsWith('.json'));
    assert.equal(reports.length, 1);
    const reportText = fs.readFileSync(path.join(directory, 'artifacts/test-runs', reports[0]), 'utf8');
    const report = JSON.parse(reportText);
    assert.equal(report.applicationStatus, 'failed');
    assert.equal(report.advisoryStatus, 'clean');
    assert.equal(report.maximumFrameworkWorkers, 7);
    assert.ok(report.stages.find(stage => stage.label === 'application tooling').command.includes('--test-concurrency=1'));
    assert.equal(report.lanes.every(lane => lane.finishedAt && lane.status !== 'running'), true);
    assert.equal(report.ownedRuntimeDirectories.length, 4);
    assert.ok(report.ownedRuntimeDirectories.every(owner => fs.existsSync(owner)));
    assert.ok(targets.every(target => !reportText.includes(target.password)));
    assert.equal(report.frameworkReports.filter(item => item.role === 'shard').length, 4);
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
