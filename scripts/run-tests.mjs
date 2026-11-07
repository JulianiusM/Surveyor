/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const suitePolicy = JSON.parse(fs.readFileSync(path.join(repository, 'tests/suites.json'), 'utf8'));

/** Assign each file to one test concern; unmatched/new files stay in the infrastructure bundle. */
export function featureForTest(filename) {
    // Ordered concerns give shared files one owner rather than duplicating them across bundles.
    const name = path.basename(filename);
    for (const [feature, fragments] of Object.entries(suitePolicy.features)) {
        if (fragments.some(fragment => name.includes(fragment))) return feature;
    }
    return 'infrastructure';
}

/** Discover authored cases only; browser and persistence layers remain explicit in the resulting inventory. */
export function testInventory() {
    const entries = [];
    /** Walk only authored test roots and assign the existing runner/fixture boundary to each file. */
    function visit(directory) {
        for (const entry of fs.readdirSync(path.join(repository, directory), {withFileTypes: true})) {
            const filename = directory + '/' + entry.name;
            if (entry.isDirectory()) visit(filename);
            else if (entry.isFile() && filename.endsWith('.spec.ts')) {
                // Persistence-free HTTP fixtures remain explicit exceptions to the integration directory.
                const layer = filename.startsWith('tests/e2e/') ? 'e2e'
                    : filename.startsWith('tests/frontend/browser/') ? 'client-browser'
                        : filename.startsWith('tests/integration/browser/') ? 'source-browser'
                            : filename.startsWith('tests/integration/') && !suitePolicy.databaseFreeIntegration.includes(filename)
                                ? 'integration' : 'database-free';
                const nightlyReason = suitePolicy.nightlyVitest[filename];
                // Exact exclusions preserve new files, including nested files with a familiar basename.
                const ci = layer === 'e2e' ? !suitePolicy.nightlyE2E.includes(filename.slice('tests/e2e/'.length))
                    : layer === 'source-browser' ? false : !nightlyReason;
                entries.push({path: filename, layer, feature: featureForTest(filename), ci,
                    reason: nightlyReason ?? (layer === 'e2e' && !ci ? suitePolicy.ciE2EReason : undefined)});
            }
        }
    }
    for (const directory of ['tests/unit', 'tests/frontend', 'tests/integration', 'tests/e2e']) visit(directory);
    return entries.sort((left, right) => left.path.localeCompare(right.path));
}

/** Selection never drops an unknown/new Vitest file; only exact reviewed nightly entries leave routine CI. */
export function selectTests({tier = 'full', feature, group, layers} = {}) {
    // Reject misspelled selection before it can produce a misleading successful empty run.
    if (!['ci', 'full'].includes(tier)) throw new RangeError('Test tier must be ci or full');
    if (feature && !Object.hasOwn(suitePolicy.features, feature)) throw new RangeError('Unknown test feature: ' + feature);
    if (group && !Object.hasOwn(suitePolicy.groups, group)) throw new RangeError('Unknown test group: ' + group);
    const features = feature ? [feature] : group ? suitePolicy.groups[group] : undefined;
    return testInventory().filter(entry => (tier === 'full' || entry.ci)
        && (!features || features.includes(entry.feature)) && (!layers || layers.includes(entry.layer)));
}

/** Run one actual tool with inherited output; failed independent stages remain failed in the aggregate result. */
async function runNode(label, arguments_, environment) {
    console.log('\nRunning ' + label);
    // Argument arrays preserve literal paths/options; no shell evaluates a forwarded test filter.
    const child = spawn(process.execPath, arguments_, {cwd: repository, env: environment,
        stdio: 'inherit', windowsHide: true});
    return new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('close', (code, signal) => resolve(code === 0 && signal === null));
    });
}

/** Npm supplies its own portable CLI path; never guess its installation layout or shell-quote user arguments. */
function npmArguments(command) {
    const cli = process.env.npm_execpath;
    if (!cli || !fs.existsSync(cli)) throw new Error('Invoke execution through npm run test:feature, test:ci or test:all');
    return [cli, 'run', command];
}

/** Parse only orchestration options; runner-specific flags are forwarded unchanged after selection. */
function parseArguments(arguments_) {
    const options = {mode: arguments_[0] ?? 'list', tier: 'full', prepared: false, forward: []};
    for (let index = 1; index < arguments_.length; index++) {
        // Consume only the orchestrator vocabulary, keeping runner-specific arguments together.
        const argument = arguments_[index];
        if (['--tier', '--feature', '--group'].includes(argument)) {
            const value = arguments_[++index];
            if (!value || value.startsWith('--')) throw new Error('Missing value for ' + argument);
            options[argument.slice(2)] = value;
        } else if (argument === '--prepared') options.prepared = true;
        else if (argument === '--') {
            options.forward.push(...arguments_.slice(index + 1));
            break;
        }
        else if (options.mode === 'feature' && !options.feature && !argument.startsWith('-')) options.feature = argument;
        else options.forward.push(argument);
    }
    return options;
}

/** Preserve screenshots/traces across sequential browser lifetimes, including an explicit caller output root. */
function browserArguments(options, layer) {
    let output = 'test-results';
    const arguments_ = [];
    for (let index = 0; index < options.forward.length; index++) {
        // Treat a caller-provided output as a root for separately owned browser lifetimes.
        const argument = options.forward[index];
        if (argument === '--output') output = options.forward[++index];
        else if (argument.startsWith('--output=')) output = argument.slice('--output='.length);
        else arguments_.push(argument);
    }
    if (!output) throw new Error('Browser output root is required');
    return [...arguments_, '--output', path.join(output, layer)];
}

/** Execute explicit tiers through the existing runners; full/nightly overrides any inherited CI selection. */
async function main(arguments_) {
    const options = parseArguments(arguments_);
    const selection = selectTests(options);
    const environment = {...process.env, SURVEYOR_TEST_TIER: options.tier};
    if (options.mode === 'list') {
        console.log(JSON.stringify(selection, null, 2));
        return;
    }
    if (!['feature', 'vitest', 'all', 'e2e', 'client-browser', 'source-browser', 'tooling'].includes(options.mode)) {
        throw new Error('Unknown test mode: ' + options.mode);
    }
    const projects = [];
    // Narrow discovery before deciding whether this selection needs installed SSR preparation.
    for (let index = 0; index < options.forward.length; index++) {
        const argument = options.forward[index];
        if (argument === '--project') projects.push(options.forward[++index]);
        else if (argument.startsWith('--project=')) projects.push(argument.slice('--project='.length));
    }
    const browserLayer = ['e2e', 'client-browser', 'source-browser'].includes(options.mode) ? options.mode : undefined;
    if (browserLayer && !selection.some(entry => entry.layer === browserLayer)) {
        throw new Error('No tests selected for ' + browserLayer);
    }
    const vitest = selection.filter(entry => ['database-free', 'integration'].includes(entry.layer)
        && (!projects.length || projects.includes(entry.layer)));
    if (['feature', 'vitest', 'all'].includes(options.mode) && !vitest.length) throw new Error('No Vitest files selected');
    const needsRenderer = vitest.some(entry => /frontend-profile-(administration|workflows)\.spec\.ts$/.test(entry.path));
    // One build supplies every installed-server/browser phase; focused pure features only need generation.
    if (!options.prepared && !['tooling'].includes(options.mode)) {
        const command = options.mode === 'all' || ['e2e', 'client-browser', 'source-browser'].includes(options.mode)
            || needsRenderer ? 'build' : 'generate';
        if (!await runNode(command, npmArguments(command), environment)) { process.exitCode = 1; return; }
    }
    const results = [];
    if (['feature', 'vitest', 'all'].includes(options.mode)) {
        results.push(await runNode('Vitest ' + options.tier, ['node_modules/vitest/vitest.mjs', 'run', '--config',
            'vitest.config.mts', ...vitest.map(entry => entry.path), ...options.forward], environment));
    }
    const browserModes = options.mode === 'all' ? ['client-browser', 'e2e', 'source-browser']
        : ['e2e', 'client-browser', 'source-browser'].includes(options.mode) ? [options.mode] : [];
    for (const mode of browserModes) {
        const files = selection.filter(entry => entry.layer === mode && !entry.path.endsWith('/frontend-authentication-disabled.spec.ts'));
        const configuration = mode === 'e2e' ? 'playwright.config.ts'
            : mode === 'client-browser' ? 'playwright.frontend.config.ts' : 'playwright.integration.config.ts';
        const browserEnvironment = {...environment, ...(mode === 'source-browser' ? {SURVEYOR_MANAGED_SOURCE_TEST: '1'} : {})};
        if (options.mode === 'all') {
            // Aggregate runs preserve each layer's diagnostics, including default HTML roots.
            browserEnvironment.PLAYWRIGHT_JUNIT_OUTPUT = environment.PLAYWRIGHT_JUNIT_OUTPUT
                ? environment.PLAYWRIGHT_JUNIT_OUTPUT.replace(/(\.xml)?$/, '-' + mode + '.xml')
                : 'artifacts/test-runs/' + mode + '/junit.xml';
            browserEnvironment.PLAYWRIGHT_HTML_OUTPUT_DIR = environment.PLAYWRIGHT_HTML_OUTPUT_DIR
                ? environment.PLAYWRIGHT_HTML_OUTPUT_DIR + '-' + mode : 'playwright-report/' + mode;
        }
        if (files.length) results.push(await runNode(mode, ['node_modules/@playwright/test/cli.js', 'test', '--config',
            configuration, ...files.map(entry => entry.path), ...browserArguments(options, mode)],
            browserEnvironment));
        // Opposite login configuration owns a separate sequential server/schema lifetime.
        if (mode === 'e2e' && selection.some(entry => entry.path.endsWith('/frontend-authentication-disabled.spec.ts'))) {
            const disabledEnvironment = {...browserEnvironment};
            // Preserve both server lifetimes' reports instead of overwriting ordinary E2E evidence.
            if (browserEnvironment.PLAYWRIGHT_JUNIT_OUTPUT) disabledEnvironment.PLAYWRIGHT_JUNIT_OUTPUT
                = browserEnvironment.PLAYWRIGHT_JUNIT_OUTPUT.replace(/(\.xml)?$/, '-authentication-disabled.xml');
            if (browserEnvironment.PLAYWRIGHT_HTML_OUTPUT_DIR) disabledEnvironment.PLAYWRIGHT_HTML_OUTPUT_DIR
                = browserEnvironment.PLAYWRIGHT_HTML_OUTPUT_DIR + '-authentication-disabled';
            results.push(await runNode('disabled authentication', ['node_modules/@playwright/test/cli.js',
                'test', '--config', 'playwright.authentication-disabled.config.ts', ...browserArguments(options, 'authentication-disabled')], disabledEnvironment));
        }
    }
    if (['tooling', 'all'].includes(options.mode)) {
        const files = [...suitePolicy.tooling, ...(options.tier === 'full' ? suitePolicy.nightlyTooling : [])];
        results.push(await runNode('application tooling', ['--test', ...files], environment));
    }
    if (results.some(result => !result)) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main(process.argv.slice(2)).catch(error => { console.error(error); process.exitCode = 1; });
}
