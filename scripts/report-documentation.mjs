#!/usr/bin/env node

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
 * Owns maintainer-requested structural, Help, tooling, content and browser documentation reports.
 * The selected mode runs existing diagnostics/frameworks, retains child logs and native outcomes, and writes
 * machine/readable summaries under the chosen artifact directory. Incomplete results remain distinguishable
 * from findings and successful diagnostics. Every exit remains advisory under the documentation delivery policy.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Select one report mode and its output directory from the supplied CLI arguments.
 * Resolve output relative to this repository; unknown, incomplete or conflicting mode arguments throw.
 * This parser creates no directories and starts no diagnostic or test process.
 */
function parseOptions(args) {
    const options = {mode: 'default', output: path.join(root, 'artifacts', 'documentation')};
    const modes = new Map([
        ['--strict', 'strict'], ['--help-only', 'help'], ['--tool-tests', 'tooling'],
        ['--content', 'content'], ['--browser', 'browser'], ['--all-tests', 'all-tests'],
    ]);

    // A report has one mode; the output override changes storage without silently selecting another workload.
    for (let index = 0; index < args.length; index += 1) {
        if (modes.has(args[index]) && options.mode === 'default') {
            options.mode = modes.get(args[index]);
        } else if (args[index] === '--output-dir' && args[index + 1]) {
            options.output = path.resolve(root, args[++index]);
        } else {
            throw new Error(`Unknown or conflicting documentation report argument: ${args[index]}`);
        }
    }
    return options;
}

/**
 * Describe the existing diagnostics/framework commands and artifact paths for a selected report mode.
 * Ordinary reports combine structure and Help; explicit test modes retain their tooling/content/browser
 * runners and reporting environments. Return command metadata only, leaving execution and verdicts to runCheck.
 */
function specifications(mode, output) {

    // Explicit test modes keep their native framework reports and isolated caches under this invocation's output.
    if (mode === 'all-tests') return ['tooling', 'content', 'browser'].flatMap(kind => specifications(kind, output));
    if (mode === 'tooling') {
        const policy = JSON.parse(fs.readFileSync(path.join(root, 'tests/suites.json'), 'utf8'));
        if (!Array.isArray(policy.advisoryToolingFiles) || policy.advisoryToolingFiles.length === 0) {
            throw new Error('Advisory tooling requires its explicit nonempty file inventory');
        }
        const resultFile = path.join(output, 'tooling-results.xml');
        return [{name: 'tooling-tests', resultFile, args: ['--test', '--test-concurrency=1', '--test-reporter=tap', '--test-reporter-destination=stdout',
                '--test-reporter=junit', '--test-reporter-destination=' + resultFile, ...policy.advisoryToolingFiles]}];
    }
    if (mode === 'content') {
        const resultFile = path.join(output, 'content-results.json');
        return [{name: 'content-tests', resultFile, environment: {SURVEYOR_VITEST_CACHE_DIR: path.join(output, 'vite-cache-content')}, args: ['node_modules/vitest/vitest.mjs', 'run',
                '--config', 'tests/documentation/vitest.config.mts', '--reporter=default', '--reporter=json',
                '--outputFile.json=' + resultFile, '--fsModuleCachePath=' + path.join(output, 'module-cache-content')]}];
    }
    if (mode === 'browser') {
        const resultFile = path.join(output, 'browser-results.json');
        return [{name: 'browser-tests', resultFile, environment: {PLAYWRIGHT_JSON_OUTPUT_FILE: resultFile},
            args: ['node_modules/@playwright/test/cli.js', 'test', '--config', 'tests/documentation/playwright.config.ts',
                '--reporter=list,json', '--workers=1', '--output', path.join(output, 'browser-artifacts')]}];
    }
    const specs = [];

    // Ordinary structural and Help diagnostics remain distinct children with their own JSON evidence.
    if (mode !== 'help') {
        specs.push({name: 'structure', jsonFile: true,
            args: ['scripts/check-documentation.mjs', ...(mode === 'strict' ? ['--strict'] : [])]});
    }
    specs.push({name: 'help-authoring', jsonStdout: true, args: ['scripts/check-help-documentation.mjs']});
    return specs;
}

/**
 * Run one declared diagnostic and retain its output until the child and piped streams close naturally.
 * spec selects arguments, optional environment and expected report form; options owns the artifact directory.
 * Parse and validate fresh structural/Help diagnostic JSON when required, distinguishing findings from tool errors.
 * Framework modes classify native completion and record their resultFile paths without parsing or proving those
 * files exist. Return the native verdict and evidence locations; the outer advisory exit is a separate policy result.
 */
async function runCheck(spec, options) {
    const stem = `${options.mode}-${spec.name}`;
    const jsonPath = path.join(options.output, `${stem}.json`);
    const args = [...spec.args, ...(spec.jsonFile ? ['--json', jsonPath] : [])];

    // Never mistake the output of a previous invocation for a crashed check.
    if (spec.jsonFile && fs.existsSync(jsonPath)) fs.unlinkSync(jsonPath);

    // A suite owns its framework budgets. Reporting waits for the child and all
    // piped output to close; an agent allowance never truncates an active run.
    // Stream ordinary suite output instead of imposing a buffered-output limit.
    const log = fs.openSync(path.join(options.output, `${stem}.log`), 'w');
    let stdout = '';
    let outputError = null;
    let childError = null;

    /**
     * Stream one child-output chunk to the current log and terminal, optionally retaining JSON stdout.
     * Log-write failure is remembered for the final tool-error classification while child output continues;
     * stderr is never mixed into the buffer used to decode a stdout JSON report.
     */
    function record(chunk, diagnosticStdout = false) {
        if (diagnosticStdout) stdout += chunk;
        try { fs.writeSync(log, chunk); } catch (error) { outputError ??= error; }
        process.stdout.write(chunk);
    }
    process.stdout.write(`\n--- ${spec.name} (advisory) ---\n`);
    let result;
    try {
        const child = spawn(process.execPath, args, {cwd: root, windowsHide: true,
            env: {...process.env, ...spec.environment}, stdio: ['ignore', 'pipe', 'pipe']});
        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');
        child.stdout.on('data', chunk => record(chunk, spec.jsonStdout));
        child.stderr.on('data', chunk => record(chunk));
        child.on('error', error => { childError = error; });
        result = await new Promise(resolve => child.once('close', (status, signal) => resolve({status, signal})));
        if (childError) record(childError.message + '\n');
    } finally {

        // Never retire the log while its child may still be writing.
        fs.closeSync(log);
    }
    process.stdout.write('\n');
    let diagnostic = null;
    let reportError = null;

    // Decode only fresh output and require the advertised report shape before interpreting findings.
    if (spec.jsonFile || spec.jsonStdout) {
        try {
            diagnostic = JSON.parse(spec.jsonFile ? fs.readFileSync(jsonPath, 'utf8') : stdout);
            if (!diagnostic || !Array.isArray(diagnostic.errors)
                || (spec.jsonFile && !Number.isInteger(diagnostic.summary?.totalErrors))
                || (spec.jsonStdout && typeof diagnostic.ok !== 'boolean')) {
                throw new Error('Diagnostic output does not match the expected report structure');
            }
            if (spec.jsonStdout) fs.writeFileSync(jsonPath, JSON.stringify(diagnostic, null, 2) + '\n');
        } catch (error) {
            reportError = error.message;
        }
    }

    // A missing runner, malformed report or abnormal child is an execution error even when no findings were parsed.
    const errors = diagnostic?.errors ?? [];
    const findingCount = diagnostic?.summary?.totalErrors ?? errors.length;
    const missingRunner = args[0] !== '--test' && !fs.existsSync(path.resolve(root, args[0]));
    const couldNotRun = Boolean(childError || outputError || result.signal || reportError || missingRunner);
    const status = couldNotRun ? 'tool-error'
        : result.status !== 0 ? (diagnostic ? 'tool-error' : 'failed')
            : findingCount > 0 || diagnostic?.ok === false ? 'findings' : 'clean';
    return {
        name: spec.name, command: ['node', ...args], status,
        childExitCode: result.status, signal: result.signal, findingCount,
        errors, toolingError: childError?.message ?? outputError?.message ?? reportError
            ?? (missingRunner ? `Local runner is unavailable: ${args[0]}` : null),
        log: `${stem}.log`,
        ...(spec.resultFile ? {resultFile: spec.resultFile} : {}),
    };
}

/**
 * Execute the requested report specifications sequentially and publish their JSON/Markdown summaries.
 * Each returned child verdict remains visible even when an earlier check failed; the summary marks any
 * nonclean result for review. Setup/write exceptions reach the outer advisory failure handler rather than
 * claiming a completed summary, and no application build/test prerequisite is introduced.
 */
async function main() {
    const options = parseOptions(process.argv.slice(2));
    fs.mkdirSync(options.output, {recursive: true});
    const checks = [];
    for (const spec of specifications(options.mode, options.output)) checks.push(await runCheck(spec, options));

    // Summaries retain each native verdict; the advisory process exit does not erase failure evidence.
    const report = {
        advisory: true, mode: options.mode,
        reviewNeeded: checks.some(check => check.status !== 'clean'),
        checks,
    };
    fs.writeFileSync(path.join(options.output, `summary-${options.mode}.json`), JSON.stringify(report, null, 2) + '\n');
    const summary = [
        '# Documentation report — advisory only', '',
        'These results never block CI, builds, merges, releases, or deployment.', '',
        '| Check | Result | Child exit | Findings |', '|---|---|---:|---:|',
        ...checks.map(check => `| ${check.name} | ${check.status} | ${check.childExitCode ?? 'unavailable'} | ${check.findingCount} |`),
        '', 'Read the per-check logs and JSON for findings or execution errors. Exit 0 does not mean the documentation is correct.', '',
    ].join('\n');
    fs.writeFileSync(path.join(options.output, `summary-${options.mode}.md`), summary);
    console.log(`\n${summary}\nReports: ${options.output}`);
}

try {
    await main();
} catch (error) {
    console.error(`Documentation reporting could not complete (advisory): ${error.message}`);
} finally {

    // Also covers configuration/IO failures and broken diagnostic scripts.
    process.exitCode = 0;
}
