/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Exercises the actual documentation reporter against detached synthetic diagnostic/framework executables.
 * Cases distinguish findings, malformed/unavailable tools, native framework failures and naturally drained output
 * while preserving advisory process status. Workflow/package assertions keep documentation independent of application
 * prerequisites; fixture cleanup retains any directory whose spawned descendants have not been confirmed drained.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import YAML from 'yaml';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const reporter = fs.readFileSync(path.join(repository, 'scripts/report-documentation.mjs'));
const temporaryRoot = fs.realpathSync(os.tmpdir());
const unconfirmedFixtureWriters = new Set();

/**
 * Create one named OS-temporary reporter workspace with supplied structural/Help source or deliberately absent tools.
 * Copy the actual reporter/suite policy while replacing only explicit child delivery boundaries. Register cleanup
 * with t, verifying the owned root and retaining it if a failed outer invocation leaves descendant drain unconfirmed.
 */
function fixture(t, structure, help) {
    const root = fs.mkdtempSync(path.join(temporaryRoot, 'surveyor-advisory-'));

    /**
     * Remove only this exact named temporary-root child after confirmed outer invocation completion.
     * A possibly live descendant retains its fixture and a diagnostic for later managed cleanup instead of losing files.
     */
    t.after(() => {
        const resolved = path.resolve(root);
        assert.equal(path.dirname(resolved), temporaryRoot);
        assert.ok(path.basename(resolved).startsWith('surveyor-advisory-'));
        if (unconfirmedFixtureWriters.has(resolved)) {
            t.diagnostic('Fixture retained until managed descendant drain: ' + JSON.stringify(resolved));
            return;
        }
        fs.rmSync(resolved, {recursive: true, force: true});
    });
    fs.mkdirSync(path.join(root, 'scripts'));
    fs.writeFileSync(path.join(root, 'scripts/report-documentation.mjs'), reporter);
    fs.mkdirSync(path.join(root, 'tests'));
    fs.copyFileSync(path.join(repository, 'tests/suites.json'), path.join(root, 'tests/suites.json'));
    if (structure !== null) fs.writeFileSync(path.join(root, 'scripts/check-documentation.mjs'), structure);
    if (help !== null) fs.writeFileSync(path.join(root, 'scripts/check-help-documentation.mjs'), help);
    return root;
}
const findings = `import fs from 'node:fs';
const p = process.argv[process.argv.indexOf('--json') + 1];
fs.writeFileSync(p, JSON.stringify({summary:{totalErrors:1},errors:[{type:'source-baseline-mismatch'}]}));`;
const helpFindings = `console.log(JSON.stringify({ok:false,errors:[{message:'missing guide'}]}));`;
const cleanHelp = `console.log(JSON.stringify({ok:true,errors:[]}));`;

/**
 * Run the real reporter as an external Node CLI in root with selected flags and optional preload arguments.
 * Remove inherited Node test-worker identity so actual selected Node fixture children execute normally. Assert
 * successful advisory status, retain native output and mark unconfirmed process/descendant completion before failure.
 */
function run(root, flags = [], nodeArguments = []) {

    // Model a fresh CLI rather than inheriting the outer Node test worker.
    // Its real --all-tests Node child must execute each selected fixture file.
    const externalEnvironment = {...process.env};
    delete externalEnvironment.NODE_TEST_CONTEXT;
    delete externalEnvironment.NODE_TEST_WORKER_ID;
    const result = spawnSync(process.execPath, [...nodeArguments, 'scripts/report-documentation.mjs', ...flags], {
        cwd: root, env: externalEnvironment, encoding: 'utf8', windowsHide: true, timeout: 20_000,
    });
    if (result.error || result.signal || result.status === null) unconfirmedFixtureWriters.add(path.resolve(root));
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    return result;
}

/**
 * Read the actual reporter summary for this fixture/mode and return parsed JSON evidence.
 * Missing or malformed summaries throw; no fabricated default verdict can hide incomplete reporting.
 */
function report(root, mode = 'default') {
    return JSON.parse(fs.readFileSync(path.join(root, `artifacts/documentation/summary-${mode}.json`), 'utf8'));
}

/**
 * Run both actual reporter diagnostic boundaries with structured findings.
 * Require separate nonclean verdicts and retained finding data while the advisory process still succeeds.
 */
test('default: findings stay visible and both reports run without failing', t => {
    const root = fixture(t, findings, helpFindings);
    run(root);
    const result = report(root);
    assert.equal(result.advisory, true);
    assert.equal(result.reviewNeeded, true);
    assert.deepEqual(result.checks.map(check => check.status), ['findings', 'findings']);
    assert.equal(result.checks[0].errors[0].type, 'source-baseline-mismatch');
});

/**
 * Break the structural checker, then remove both selected diagnostic executables.
 * Require tool-error evidence for unavailable/broken work while preserving execution of the independent clean Help check.
 */
test('checker syntax failure is reported and does not skip the next check', t => {
    const root = fixture(t, 'export const = ;', cleanHelp);
    run(root);
    assert.deepEqual(report(root).checks.map(check => check.status), ['tool-error', 'clean']);
    assert.notEqual(report(root).checks[0].childExitCode, 0);
    fs.unlinkSync(path.join(root, 'scripts/check-documentation.mjs'));
    fs.unlinkSync(path.join(root, 'scripts/check-help-documentation.mjs'));
    run(root);
    assert.ok(report(root).checks.every(check => check.status === 'tool-error'));
});

/**
 * First create a clean structural report, then crash that checker on a later invocation.
 * The reporter must retire stale JSON and classify incomplete current execution rather than reuse its earlier pass.
 */
test('failed report does not reuse a stale passing JSON file', t => {
    const cleanStructure = `import fs from 'node:fs';
fs.writeFileSync(process.argv[process.argv.indexOf('--json') + 1], JSON.stringify({summary:{totalErrors:0},errors:[]}));`;
    const root = fixture(t, cleanStructure, cleanHelp);
    run(root);
    assert.equal(report(root).checks[0].status, 'clean');
    fs.writeFileSync(path.join(root, 'scripts/check-documentation.mjs'), 'throw new Error("broken checker");');
    run(root);
    assert.equal(report(root).checks[0].status, 'tool-error');
});

/**
 * Select an existing plain file as the report directory so setup cannot complete.
 * Require visible advisory failure wording while retaining the wrapper's defined zero process status.
 */
test('unwritable report destination is visible without a failing exit', t => {
    const root = fixture(t, findings, cleanHelp);
    fs.writeFileSync(path.join(root, 'not-a-directory'), 'fixture');
    const result = run(root, ['--output-dir', 'not-a-directory']);
    assert.match(result.stderr, /could not complete.*advisory/);
});

/**
 * Supply actual failing content/browser fixture executables and observable Node tooling children.
 * Require every complete-report mode to run once with its native verdict, including executed tooling evidence and advisory status.
 */
test('content runner failures remain reported, not prerequisite failures', t => {
    const root = fixture(t, findings, cleanHelp);
    fs.mkdirSync(path.join(root, 'node_modules/vitest'), {recursive: true});
    fs.writeFileSync(path.join(root, 'node_modules/vitest/vitest.mjs'), 'console.error("content assertion failed"); process.exit(1);');
    run(root, ['--content']);
    assert.equal(report(root, 'content').checks[0].status, 'failed');
    assert.equal(report(root, 'content').checks[0].childExitCode, 1);

    // Whole-workload reporting sequences the same real runner boundaries once
    // each and retains advisory failures without a delivery-gate exit.
    const policy = JSON.parse(fs.readFileSync(path.join(root, 'tests/suites.json'), 'utf8'));
    for (const [index, file] of policy.advisoryToolingFiles.entries()) {
        fs.mkdirSync(path.dirname(path.join(root, file)), {recursive: true});
        fs.writeFileSync(path.join(root, file), "import fs from 'node:fs';\n"
            + "fs.writeFileSync('tooling-completed-" + index + "', 'executed');\n");
    }
    fs.mkdirSync(path.join(root, 'node_modules/@playwright/test'), {recursive: true});
    fs.writeFileSync(path.join(root, 'node_modules/@playwright/test/cli.js'), 'process.exitCode = 1;');
    run(root, ['--all-tests']);
    for (const [index] of policy.advisoryToolingFiles.entries()) {
        assert.equal(fs.readFileSync(path.join(root, 'tooling-completed-' + index), 'utf8'), 'executed');
    }
    const complete = report(root, 'all-tests');
    assert.equal(complete.advisory, true);
    assert.deepEqual(complete.checks.map(check => [check.name, check.status]), [
        ['tooling-tests', 'clean'], ['content-tests', 'failed'], ['browser-tests', 'failed'],
    ]);
});

/**
 * Run the selected browser reporting mode with a fixture framework that exits unsuccessfully.
 * Require its recorded failed native outcome instead of hiding it as an application prerequisite or wrapper failure.
 */
test('browser runner failures remain reported, not prerequisite failures', t => {
    const root = fixture(t, findings, cleanHelp);
    fs.mkdirSync(path.join(root, 'node_modules/@playwright/test'), {recursive: true});
    fs.writeFileSync(path.join(root, 'node_modules/@playwright/test/cli.js'), 'process.exit(1);');
    run(root, ['--browser']);
    assert.equal(report(root, 'browser').checks[0].status, 'failed');
});

/**
 * Use a delayed fixture child and a preload that would shrink any configured outer subprocess timeout.
 * Require durable child completion and full Unicode stdout/stderr tails, proving natural drain through the actual reporter boundary.
 */
test('advisory suites finish their child work and retain the output tail without an outer cutoff', t => {
    const root = fixture(t, findings, cleanHelp);
    const runner = path.join(root, 'node_modules/vitest');
    fs.mkdirSync(runner, {recursive: true});
    fs.writeFileSync(path.join(runner, 'vitest.mjs'), `
import fs from 'node:fs';
process.stdout.write('suite started\\n');
process.stderr.write('fixture diagnostic\\n');
setTimeout(() => {
    fs.writeFileSync('child-completed', 'complete');
    process.stdout.write('suite completed: \\u00e9\\n');
}, 40);
`);
    const preload = path.join(root, 'shorten-configured-cutoffs.cjs');
    fs.writeFileSync(preload, `
const childProcess = require('node:child_process');
for (const name of ['spawn', 'spawnSync']) {
    const original = childProcess[name];
    childProcess[name] = function (command, args, options) {
        const configured = Number.isFinite(options?.timeout) && options.timeout > 0;
        return original(command, args, configured ? {...options, timeout: 1} : options);
    };
}
require('node:module').syncBuiltinESMExports();
`);
    const result = run(root, ['--content'], ['--require', preload]);
    assert.equal(fs.readFileSync(path.join(root, 'child-completed'), 'utf8'), 'complete');
    const check = report(root, 'content').checks[0];
    assert.equal(check.status, 'clean');
    assert.equal(check.childExitCode, 0);
    assert.equal(check.signal, null);
    const log = fs.readFileSync(path.join(root, 'artifacts/documentation', check.log), 'utf8');
    assert.match(log, /suite started/);
    assert.match(log, /fixture diagnostic/);
    assert.match(log, /suite completed: é/);
    assert.match(result.stdout, /suite completed: é/);
});

/**
 * Inspect maintained workflow/package wiring without executing CI.
 * Require advisory complete work to remain independently declared and absent from application prerequisite dependencies/scripts.
 */
test('application CI keeps complete advisory work independent from delivery prerequisites', () => {
    const ci = fs.readFileSync(path.join(repository, '.github/workflows/ci.yml'), 'utf8');
    const jobs = YAML.parse(ci).jobs;
    const advisory = jobs.advisory;
    assert.equal(advisory['continue-on-error'], true);
    assert.equal(advisory.if, undefined);
    assert.ok(advisory.steps.some(step => step.run?.includes('npm run docs:test:all')));
    for (const [name, job] of Object.entries(jobs)) {
        if (name === 'advisory') continue;
        assert.ok(![job.needs].flat().includes('advisory'), name);
        assert.doesNotMatch(job.steps?.map(step => step.run ?? '').join('\n') ?? '',
            /npm run docs:|node --test scripts\/tests\/documentation|report-documentation\.mjs/);
    }
    const pkg = JSON.parse(fs.readFileSync(path.join(repository, 'package.json'), 'utf8'));
    for (const [name, command] of Object.entries(pkg.scripts)) {
        if (/^(?:prebuild|build|pretest|test:ci|prestart|start|prepublishOnly|prepare|release)$/u.test(name)) {
            assert.doesNotMatch(command, /docs:|check-documentation|report-documentation/);
        }
    }
});

/**
 * Select content reporting with no installed fixture runner executable.
 * Require unavailable tool-error evidence rather than pretending a real content assertion ran and failed.
 */
test('an unavailable optional content runner is not reported as an executed test failure', t => {
    const root = fixture(t, findings, cleanHelp);
    run(root, ['--content']);
    const result = report(root, 'content');
    assert.equal(result.checks[0].status, 'tool-error');
    assert.match(result.checks[0].toolingError, /unavailable/);
});

/**
 * Supply a Help checker that prints JSON without the advertised diagnostic shape.
 * Require tool-error classification despite successful native exit, preserving report completeness as separate evidence.
 */
test('malformed diagnostic JSON is incomplete execution, never a clean report', t => {
    const root = fixture(t, findings, 'console.log("{}");');
    run(root);
    assert.equal(report(root).checks[1].status, 'tool-error');
});
