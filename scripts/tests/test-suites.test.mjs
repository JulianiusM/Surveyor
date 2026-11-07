/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {selectTests, suitePolicy, testInventory} from '../run-tests.mjs';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const temporaryRoot = fs.realpathSync(os.tmpdir());

/** Build a detached file inventory for the actual CLI; none of these inert cases run. */
function selectionFixture(t) {
    const directory = fs.mkdtempSync(path.join(temporaryRoot, 'surveyor-test-suites-'));
    t.after(function removeFixture() {
        const resolved = path.resolve(directory);
        assert.equal(path.dirname(resolved), temporaryRoot);
        assert.ok(path.basename(resolved).startsWith('surveyor-test-suites-'));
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
    return spawnSync(process.execPath, [path.join(directory, 'scripts/run-tests.mjs'), ...arguments_], {
        cwd: directory, env: {...process.env, ...environment}, encoding: 'utf8', windowsHide: true, timeout: 15_000,
    });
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
    writeFixture(directory, 'node_modules/vitest/vitest.mjs', observation.replace('PHASE', "'vitest'"));
    return {log, environment: {npm_execpath: npm, SUITE_FIXTURE_LOG: log}};
}

test('routine and complete selections retain every discovered case in disjoint feature bundles', () => {
    const full = testInventory();
    const paths = full.map(entry => entry.path);
    assert.equal(new Set(paths).size, paths.length);
    assert.deepEqual(selectTests().map(entry => entry.path), paths);

    // Every current test belongs to one concern, and the three CI jobs together
    // cover exactly the complete CI selection without duplicated file execution.
    const bundled = Object.keys(suitePolicy.groups).flatMap(group => selectTests({tier: 'ci', group}).map(entry => entry.path));
    assert.equal(new Set(bundled).size, bundled.length);
    assert.deepEqual(bundled.sort(), selectTests({tier: 'ci'}).map(entry => entry.path).sort());
    for (const feature of Object.keys(suitePolicy.features)) {
        assert.ok(selectTests({feature}).every(entry => entry.feature === feature));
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
    assert.equal(selected.has('tests/unit/frontend-generation.spec.ts'), false);
    assert.equal(selected.has('tests/e2e/frontend-finance.spec.ts'), false);
    assert.equal(selected.get('tests/unit/frontend-generation-added.spec.ts')?.layer, 'database-free');
    assert.equal(selected.get('tests/e2e/frontend-finance-added.spec.ts')?.layer, 'e2e');
    assert.equal(selected.get('tests/e2e/nested/frontend-finance.spec.ts')?.layer, 'e2e');
    assert.equal(selected.get('tests/unit/new-contract.spec.ts')?.feature, 'infrastructure');
    assert.equal(selected.get('tests/integration/new-persistence.spec.ts')?.layer, 'integration');
    assert.equal(selected.get('tests/frontend/browser/new-client.spec.ts')?.layer, 'client-browser');
    assert.equal(selected.has('tests/integration/browser/new-source.spec.ts'), false);

    const complete = listing(directory, ['--tier', 'full'], {SURVEYOR_TEST_TIER: 'ci'});
    assert.equal(complete.length, 9);
    assert.equal(complete.find(entry => entry.path.endsWith('/new-source.spec.ts'))?.layer, 'source-browser');
});

test('public CLI selects one feature or bundle and rejects misspelled selections', t => {
    const directory = selectionFixture(t);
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
    assert.ok(!commands[0].args.includes('tests/e2e/frontend-finance.spec.ts'));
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
    assert.equal(commands[0].phase, 'vitest');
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
