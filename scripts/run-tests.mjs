/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns selection and orchestration of authored test layers through their existing Node, Vitest and Playwright runners.
 * Feature/tier commands discover exact source inventories; complete execution reserves bounded worker lanes, isolates
 * runtime/cache/report outputs and preserves every native child result before report-only Vitest replay. Explicit private
 * database targets permit concurrent schema owners, otherwise resetters remain serialized. Advisory documentation results
 * retain separate verdicts. This runner schedules work; it grants no database authority or agent verification allowance.
 */

import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import {randomUUID} from 'node:crypto';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const suitePolicy = JSON.parse(fs.readFileSync(path.join(repository, 'tests/suites.json'), 'utf8'));
const testTiers = new Set(['ci', 'full']);
const browserControls = new Set(['--workers', '--retries', '--output']);

/**
 * Select one feature concern for filename using the policy's ordered basename fragments.
 * The first matching concern wins; unmatched/new files remain in infrastructure rather than disappearing from discovery.
 * This label supports selection only and does not change a file's runner layer or fixture/database requirements.
 */
export function featureForTest(filename) {

    // Ordered concerns give shared files one owner rather than duplicating them across bundles.
    const name = path.basename(filename);
    for (const [feature, fragments] of Object.entries(suitePolicy.features)) {
        if (fragments.some(fragment => name.includes(fragment))) return feature;
    }
    return 'infrastructure';
}

/**
 * Discover authored spec files beneath the four application test roots and attach explicit runner/feature/CI metadata.
 * Preserve database-free integration exceptions and exact reviewed nightly exclusions from suitePolicy. Return sorted
 * file records without importing tests or claiming runtime case counts; browser/persistence boundaries remain visible.
 */
export function testInventory() {
    const entries = [];

    /**
     * Walk one repository-relative authored test directory and append supported spec-file records.
     * Recurse into nested folders so new files retain discovery; runner assignment follows explicit path/policy boundaries,
     * while exact nightly entries affect routine CI selection without removing files from the complete inventory.
     */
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
                    : !nightlyReason;
                entries.push({path: filename, layer, feature: featureForTest(filename), ci,
                    reason: nightlyReason ?? (layer === 'e2e' && !ci ? suitePolicy.ciE2EReason : undefined)});
            }
        }
    }
    for (const directory of ['tests/unit', 'tests/frontend', 'tests/integration', 'tests/e2e']) visit(directory);
    return entries.sort((left, right) => left.path.localeCompare(right.path));
}

/**
 * Filter the authored inventory by admitted tier, optional feature/group and optional runner layers.
 * complete selects the tooling/documentation-inclusive inventory; feature selection also includes its explicit shared
 * witnesses. Invalid tier/feature/group throws before execution, and exact policy exclusions alone reduce routine CI.
 */
export function selectTests({tier = 'full', feature, group, layers, complete = false} = {}) {

    // Reject misspelled selection before it can produce a misleading successful empty run.
    if (!testTiers.has(tier)) throw new RangeError('Test tier must be ci or full');
    if (feature && !Object.hasOwn(suitePolicy.features, feature)) throw new RangeError('Unknown test feature: ' + feature);
    if (group && !Object.hasOwn(suitePolicy.groups, group)) throw new RangeError('Unknown test group: ' + group);
    return (complete ? completeTestInventory() : testInventory()).filter(entry => (tier === 'full' || entry.ci)
        && matchesRequestedScope(entry)
        && (!layers || layers.includes(entry.layer)));

    /** Preserve feature queries while letting a measured heavyweight file own a separate CI group. */
    function matchesRequestedScope(entry) {
        if (feature) return entry.feature === feature || suitePolicy.sharedFeatureFiles?.[entry.path]?.includes(feature);
        if (!group) return true;
        const override = suitePolicy.groupOverrides?.[entry.path];
        return override ? override === group : suitePolicy.groups[group].includes(entry.feature);
    }
}

/**
 * Select the required Node files from one complete tier inventory, and optionally assign one hosted shard.
 * Stable inventory positions give every file exactly one owner regardless of its feature or path. An individual
 * shard may be empty as the inventory changes. A sharded selection requires real executable tooling overall.
 */
export function selectToolingTests(selection, shard) {
    const tooling = selection.filter(entry => entry.layer === 'node-tooling' && !entry.advisory);
    if (shard === undefined) return tooling;

    // Validate the complete partition before interpreting the shard's one-based position.
    const match = /^([1-9]\d*)\/([1-9]\d*)$/u.exec(shard);
    const index = Number(match?.[1]);
    const count = Number(match?.[2]);
    if (!Number.isSafeInteger(index) || !Number.isSafeInteger(count) || index > count) {
        throw new Error('Tooling shard must be a one-based index and count, such as 1/4');
    }
    if (!tooling.length) throw new Error('No executable tooling files selected for sharding');

    // Discovery sorts the inventory by path, so isolated jobs agree on ownership without sharing state.
    return tooling.filter((_, position) => position % count === index - 1);
}

/**
 * Extend application discovery with authored Node tooling and documentation content/browser files.
 * Tag advisory entries and exact nightly tooling independently from feature/layer identity, returning one sorted workload.
 * Discovery performs no framework registration; advisory status informs result separation rather than dropping that work.
 */
export function completeTestInventory() {
    const entries = testInventory();
    const advisoryFiles = new Set(suitePolicy.advisoryToolingFiles);
    const nightlyTooling = new Set(suitePolicy.nightlyTooling);

    /**
     * Read an optional tooling/documentation root recursively and append supported test files with their actual lane.
     * Missing optional roots contribute nothing; documentation and declared advisory tooling remain visibly advisory.
     */
    function visit(directory) {
        if (!fs.existsSync(path.join(repository, directory))) return;
        for (const entry of fs.readdirSync(path.join(repository, directory), {withFileTypes: true})) {
            const filename = directory + '/' + entry.name;
            if (entry.isDirectory()) visit(filename);
            else if (entry.isFile() && (filename.endsWith('.test.mjs') || filename.endsWith('.spec.ts'))) {
                const documentation = filename.startsWith('tests/documentation/');
                const advisory = documentation || advisoryFiles.has(filename);
                entries.push({path: filename, layer: documentation
                    ? filename.includes('/browser/') ? 'documentation-browser' : 'documentation-vitest' : 'node-tooling',
                    feature: featureForTest(filename), ci: !advisory && !nightlyTooling.has(filename), advisory,
                    reason: advisory ? 'Advisory suite: included in the complete workload, never an application delivery gate.'
                        : nightlyTooling.has(filename) ? 'Complete tooling regression corpus.' : undefined});
            }
        }
    }
    visit('scripts/tests');
    visit('tests/documentation');
    return entries.sort((left, right) => left.path.localeCompare(right.path));
}

/**
 * Spawn one Node child for the supplied label/arguments/environment and await its natural close.
 * Inherit output, retain monotonic/native completion evidence and append/persist a stage when execution is supplied.
 * Resolve false for launch, nonzero/signal or report-write failure without truncating another admitted lane's child.
 */
async function runNode(label, arguments_, environment, execution) {
    console.log('\nRunning ' + label);
    const began = performance.now();
    const startedAt = new Date().toISOString();

    /**
     * Own this child's completion promise until its process and inherited output have closed.
     * Launch errors are retained for the same final completion path rather than releasing capacity on an error event.
     */
    return new Promise(function ownChildCompletion(resolve) {
        let child;
        let launchError;

        /**
         * Record the native code/signal and elapsed lifetime for this child, then resolve its actual orchestration verdict.
         * A stage-persistence error is recorded as failure rather than turning a successful child exit into complete evidence.
         */
        function complete(code, signal) {
            const stage = {label, command: ['node', ...arguments_], startedAt, finishedAt: new Date().toISOString(),
                elapsedMs: Math.round(performance.now() - began), exitCode: code, signal,
                ...(launchError ? {spawnError: {code: launchError.code ?? null, message: launchError.message}} : {})};
            execution?.stages.push(stage);
            let reportFailed = false;
            if (execution) {
                try { persistExecution(execution); }
                catch (error) { stage.reportError = error.message; reportFailed = true; }
            }
            resolve(!launchError && !reportFailed && code === 0 && signal === null);
        }
        try {
            child = spawn(process.execPath, arguments_, {cwd: repository, env: environment,
                stdio: 'inherit', windowsHide: true});
        } catch (error) {
            launchError = error;
            complete(null, null);
            return;
        }

        // Node emits close after a failed spawn as well. Retain that lifetime;
        // an error event must not release a slot while a started child can write.
        child.once('error', error => { launchError = error; });
        child.once('close', complete);
    });
}

/**
 * Write the current execution receipt without its private report-path/monotonic timer fields.
 * Recompute elapsed time and create the report parent as needed; filesystem failures propagate to the caller that owns
 * the stage/lane. Persisting a receipt does not itself classify a native or advisory test result as passed.
 */
function persistExecution(execution) {
    const {reportFile, monotonicStart, ...report} = execution;
    report.elapsedMs = Math.round(performance.now() - monotonicStart);
    fs.mkdirSync(path.dirname(reportFile), {recursive: true});
    fs.writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n');
}

/**
 * Build the Node argument vector for one existing npm script using npm's supplied executable path.
 * Missing/unavailable npm invocation context throws rather than guessing a global package-manager installation.
 * The returned argv is passed directly to Node, retaining arguments without shell interpolation.
 */
function npmArguments(command) {
    const cli = process.env.npm_execpath;
    if (!cli || !fs.existsSync(cli)) throw new Error('Invoke execution through npm run test:feature, test:ci or test:all');
    return [cli, 'run', command];
}

/**
 * Parse the requested mode, tier, feature/group and prepared flag while retaining framework-specific forward arguments.
 * A double dash ends orchestration parsing; feature mode also accepts its first positional feature identity.
 * Missing selected-option values throw, while later mode validation decides which forwarded controls that workload admits.
 */
function parseArguments(arguments_) {
    const options = {mode: arguments_[0] ?? 'list', tier: 'full', prepared: false, forward: []};
    for (let index = 1; index < arguments_.length; index++) {

        // Consume only the orchestrator vocabulary, keeping runner-specific arguments together.
        const argument = arguments_[index];
        if (['--tier', '--feature', '--group', '--tooling-shard'].includes(argument)) {
            const value = arguments_[++index];
            if (!value || value.startsWith('--')) throw new Error('Missing value for ' + argument);
            if (argument === '--tooling-shard') options.toolingShard = value;
            else options[argument.slice(2)] = value;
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

/**
 * Build browser argv with a separately owned output directory for the selected layer.
 * Treat an explicit caller output as the root; complete mode additionally selects the invocation's runId and one worker.
 * Preserve other admitted controls, rejecting a missing output root instead of overlapping sequential screenshot/trace owners.
 */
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
    if (options.mode === 'all') {
        output = path.join(output, options.runId);
        arguments_.push('--workers=1');
    }
    return [...arguments_, '--output', path.join(output, layer)];
}

/**
 * Remove Playwright-only worker/retry/output controls and their values from forwarded Vitest arguments.
 * Preserve other tokens exactly for the selected framework; mixed-run admission has its own earlier validation.
 * This projection does not invent test-name filters or narrow the selected file inventory.
 */
function vitestArguments(options) {
    const result = [];
    for (let index = 0; index < options.forward.length; index++) {
        const argument = options.forward[index];
        const key = argument.split('=')[0];
        if (browserControls.has(key)) {
            if (!argument.includes('=')) index++;
        } else result.push(argument);
    }
    return result;
}

/**
 * Create a weighted reservation queue limiting concurrent framework workers to limit.
 * acquire validates each positive integer weight and resolves with one idempotent release callback when capacity fits.
 * Waiting work may pass an oversized earlier waiter when it fits; an admitted reservation remains held until its owner
 * releases after child drain. This is concurrency accounting, not a timeout or permission to interrupt tests.
 */
function createWorkerCapacity(limit) {
    let used = 0;
    const waiting = [];

    /**
     * Scan queued reservations and admit each fitting weight into the current capacity budget.
     * Remove admitted waiters before resolving them and hand out an idempotent release that returns capacity once,
     * then reconsider pending work. Unfitting waiters remain queued rather than cancelling an active owner.
     */
    function admit() {
        for (let index = 0; index < waiting.length;) {
            const next = waiting[index];
            if (used + next.weight > limit) { index++; continue; }
            waiting.splice(index, 1);
            used += next.weight;
            let released = false;
            next.resolve(() => {
                if (released) return;
                released = true;
                used -= next.weight;
                admit();
            });
        }
    }
    return {

        /**
         * Queue the requested positive integer worker weight or reject invalid/out-of-budget reservations immediately.
         * Resolve only when admit grants capacity, returning the release function owned by that exact reservation.
         */
        acquire(weight) {
            if (!Number.isInteger(weight) || weight < 1 || weight > limit) throw new RangeError('Invalid framework-worker reservation');

            /**
             * Register this promise's resolver with its requested weight, then consider currently available capacity.
             * The resolver is consumed only by admission; queueing itself does not start a framework or consume workers.
             */
            return new Promise(function queueWorkerReservation(resolve) { waiting.push({weight, resolve}); admit(); });
        }
    };
}

/**
 * Partition selected integration files greedily across count lanes using historical case/hook cost estimates.
 * Validate explicit/fallback costs, rank expensive files first with stable path ties, then place each once in the
 * lightest lane. Empty lanes are omitted; estimates deliberately exclude unresolved collection/transform overhead
 * and therefore do not promise wall-clock duration or alter any test's framework budget.
 */
function integrationPartitions(files, count) {
    const costs = suitePolicy.integrationFileCostMs ?? {};
    const fallback = suitePolicy.integrationUnknownFileCostMs ?? 30_000;
    if (typeof costs !== 'object' || costs === null || Array.isArray(costs)
        || !Number.isFinite(fallback) || fallback <= 0) throw new Error('Invalid integration scheduling estimates');

    /**
     * Attach the selected file's explicit historical cost or the policy fallback after positive-finite validation.
     * This estimate affects scheduling only; the entire file still runs through its existing framework owner.
     */
    const ranked = files.map(function estimateSelectedFile(file) {
        const cost = Object.hasOwn(costs, file.path) ? costs[file.path] : fallback;
        if (!Number.isFinite(cost) || cost <= 0) throw new Error('Invalid scheduling estimate for ' + file.path);
        return {file, cost};
    }).sort((left, right) => right.cost - left.cost || (left.file.path < right.file.path ? -1 : left.file.path > right.file.path ? 1 : 0));
    const partitions = Array.from({length: count}, (_, index) => ({index, caseHookMs: 0, files: []}));
    for (const {file, cost} of ranked) {
        const destination = partitions.reduce((best, candidate) => candidate.caseHookMs < best.caseHookMs ? candidate : best);
        destination.files.push(file);
        destination.caseHookMs += cost;
    }
    return partitions.filter(partition => partition.files.length);
}

/**
 * Parse optional externally supplied integration-target JSON and require exactly three complete, distinct target/account records.
 * Check syntax and conservative case-folded schema/account separation from each other and the explicit browser target.
 * Return normalized port strings or null when absent; no connection, privilege grant, physical-ownership proof or credential
 * reporting occurs. The caller must already own authorization for the selected disposable databases.
 */
function integrationTargets(environment) {
    const raw = environment.SURVEYOR_TEST_DATABASES_JSON;
    if (raw === undefined) return null;
    let targets;
    try { targets = JSON.parse(raw); } catch { throw new Error('SURVEYOR_TEST_DATABASES_JSON must be valid JSON'); }
    if (!Array.isArray(targets) || targets.length !== 3) throw new Error('Complete execution requires exactly three declared integration targets');
    const expected = ['database', 'host', 'password', 'port', 'type', 'user'];
    const identities = new Set();
    const accounts = new Set();
    const browserDatabase = environment.E2E_DB_NAME;
    const browserUser = environment.E2E_DB_USER;
    if (typeof browserDatabase !== 'string' || !browserDatabase || typeof browserUser !== 'string' || !browserUser)
        throw new Error('Private integration targets require explicit separate E2E_DB_NAME and E2E_DB_USER');
    const databaseNames = new Set([browserDatabase.toLowerCase()]);
    const accountNames = new Set([browserUser.toLowerCase()]);
    const browserHost = environment.E2E_DB_HOST ?? environment.DB_HOST ?? '127.0.0.1';
    const browserPort = String(environment.E2E_DB_PORT ?? environment.DB_PORT ?? '3306');

    /**
     * Validate one exact target record and reserve its logical host/port/schema/account identities for this run.
     * Reject duplicates and browser collisions before any child can reset a target; aliases are conservatively caught
     * by globally folded schema/account names, without claiming to resolve every physical server alias.
     */
    return targets.map(function admitIntegrationTarget(target) {
        if (!target || typeof target !== 'object' || Array.isArray(target)
            || JSON.stringify(Object.keys(target).sort()) !== JSON.stringify(expected)
            || typeof target.host !== 'string' || !target.host || target.host !== target.host.trim()
            || typeof target.user !== 'string' || !target.user || typeof target.password !== 'string' || !target.password
            || typeof target.database !== 'string' || !/^[A-Za-z0-9_]+$/u.test(target.database) || !/test/iu.test(target.database)
            || !['mysql', 'mariadb'].includes(target.type)
            || !/^[0-9]+$/u.test(String(target.port)) || Number(target.port) < 1 || Number(target.port) > 65535) {
            throw new Error('Invalid private integration target; expected host, port, user, password, database and type');
        }
        const identity = JSON.stringify([target.host.toLowerCase(), String(Number(target.port)), target.database]);
        const account = JSON.stringify([target.host.toLowerCase(), String(Number(target.port)), target.user]);
        const browser = JSON.stringify([browserHost.toLowerCase(), String(Number(browserPort)), browserDatabase]);
        const databaseName = target.database.toLowerCase();
        const accountName = target.user.toLowerCase();

        // Host aliases must not turn the same physical schema/account into two
        // concurrent owners. Global folded names are deliberately conservative.
        if (identities.has(identity) || accounts.has(account) || identity === browser
            || databaseNames.has(databaseName) || accountNames.has(accountName))
            throw new Error('Integration schemas/accounts must be distinct and separate from the browser target');
        identities.add(identity); accounts.add(account);
        databaseNames.add(databaseName); accountNames.add(accountName);
        return {...target, port: String(Number(target.port))};
    });
}

/**
 * Allocate one lane's settings/header/invoice paths beneath its invocation-owned report directory.
 * Record ownership before creating directories and return an environment override for both application/E2E consumers.
 * The runner retains these paths as evidence; an outer authorized cleanup owner may retire them after every child drains.
 */
function runtimeEnvironment(environment, reportDirectory, name, execution) {
    const directory = path.join(reportDirectory, 'runtime', name);
    const headers = path.join(directory, 'headers');
    const invoices = path.join(directory, 'invoices');
    execution.ownedRuntimeDirectories.push(directory);
    persistExecution(execution);
    fs.mkdirSync(headers, {recursive: true});
    fs.mkdirSync(invoices, {recursive: true});
    return {...environment, SETTINGS_FILE: path.join(directory, 'settings.csv'),
        HEADER_IMG_DIR: path.relative(repository, headers), INVOICE_DIR: path.relative(repository, invoices),
        E2E_HEADER_IMG_DIR: path.relative(repository, headers), E2E_INVOICE_DIR: path.relative(repository, invoices)};
}

/**
 * Derive private Vite and persistent Vitest module cache paths for the supplied lane label.
 * Record those directories in execution and return the Vite environment override plus module-cache argv value.
 * Frameworks create/use their own cache contents; this helper neither shares another lane's cache nor cleans it early.
 */
function privateVitestCache(label, environment, reportDirectory, execution) {
    const directory = path.join(reportDirectory, 'vitest-cache', label);
    const vite = path.join(directory, 'vite');
    const modules = path.join(directory, 'modules');
    execution.cacheDirectories.push({label, vite, modules});
    return {environment: {...environment, SURVEYOR_VITEST_CACHE_DIR: vite}, modules};
}

/**
 * Run the selected browser layer through its existing Playwright configuration and file inventory.
 * Give mixed/complete runs distinct native report/output locations, then run authentication-disabled E2E separately
 * when selected. Await each child naturally and return its verdicts; source-serving mode receives its existing managed
 * fixture flag, while actual fixture/database preparation remains owned by the chosen configuration and runner.
 */
async function runBrowserLayer(options, mode, selection, environment, execution, reportDirectory) {
    const results = [];
    const files = selection.filter(entry => entry.layer === mode && !entry.path.endsWith('/frontend-authentication-disabled.spec.ts'));
    const configuration = mode === 'e2e' ? 'playwright.config.ts'
        : mode === 'client-browser' ? 'playwright.frontend.config.ts' : 'playwright.integration.config.ts';
    const mixed = options.mode === 'all' || options.mode === 'feature';
    const browserEnvironment = {...environment, ...(mode === 'source-browser' ? {SURVEYOR_MANAGED_SOURCE_TEST: '1'} : {})};
    if (mixed) {
        const privateReports = options.mode === 'all';
        browserEnvironment.PLAYWRIGHT_JUNIT_OUTPUT = !privateReports && environment.PLAYWRIGHT_JUNIT_OUTPUT
            ? environment.PLAYWRIGHT_JUNIT_OUTPUT.replace(/(\.xml)?$/, '-' + mode + '.xml')
            : path.join(reportDirectory, mode, 'junit.xml');
        browserEnvironment.PLAYWRIGHT_HTML_OUTPUT_DIR = !privateReports && environment.PLAYWRIGHT_HTML_OUTPUT_DIR
            ? environment.PLAYWRIGHT_HTML_OUTPUT_DIR + '-' + mode : path.join(reportDirectory, mode, 'html');
        browserEnvironment.PLAYWRIGHT_JSON_OUTPUT_FILE = path.join(reportDirectory, mode + '.json');
    }
    if (files.length) {
        if (browserEnvironment.PLAYWRIGHT_JSON_OUTPUT_FILE) execution.frameworkReports.push({runner: mode, report: browserEnvironment.PLAYWRIGHT_JSON_OUTPUT_FILE});
        results.push(await runNode(mode, ['node_modules/@playwright/test/cli.js', 'test', '--config', configuration,
            ...files.map(entry => entry.path), ...browserArguments(options, mode)], browserEnvironment, execution));
    }
    const disabledOptions = unshardedAuthenticationOptions(options);
    if (mode === 'e2e' && disabledOptions && selection.some(entry => entry.path.endsWith('/frontend-authentication-disabled.spec.ts'))) {
        const disabledEnvironment = {...browserEnvironment};
        if (browserEnvironment.PLAYWRIGHT_JUNIT_OUTPUT) disabledEnvironment.PLAYWRIGHT_JUNIT_OUTPUT
            = browserEnvironment.PLAYWRIGHT_JUNIT_OUTPUT.replace(/(\.xml)?$/, '-authentication-disabled.xml');
        if (browserEnvironment.PLAYWRIGHT_HTML_OUTPUT_DIR) disabledEnvironment.PLAYWRIGHT_HTML_OUTPUT_DIR
            = browserEnvironment.PLAYWRIGHT_HTML_OUTPUT_DIR + '-authentication-disabled';
        if (browserEnvironment.PLAYWRIGHT_JSON_OUTPUT_FILE) {
            disabledEnvironment.PLAYWRIGHT_JSON_OUTPUT_FILE = path.join(reportDirectory, 'authentication-disabled.json');
            execution.frameworkReports.push({runner: 'authentication-disabled', report: disabledEnvironment.PLAYWRIGHT_JSON_OUTPUT_FILE});
        }
        results.push(await runNode('disabled authentication', ['node_modules/@playwright/test/cli.js', 'test',
            '--config', 'playwright.authentication-disabled.config.ts', ...browserArguments(disabledOptions, 'authentication-disabled')], disabledEnvironment, execution));
    }
    return results;
}

/**
 * Give the independent disabled-login configuration to the first built-browser shard.
 * Its own configuration must receive the whole selection so Playwright runs its single case exactly once.
 */
function unshardedAuthenticationOptions(options) {
    const index = options.forward.findIndex(argument => argument === '--shard' || argument.startsWith('--shard='));
    if (index < 0) return options;

    // Handle both forms of Playwright's shard flag without carrying either into the separate configuration.
    const argument = options.forward[index];
    const inline = argument.startsWith('--shard=');
    const shard = inline ? argument.slice('--shard='.length) : options.forward[index + 1];
    if (!/^1\/[1-9][0-9]*$/.test(shard ?? '')) return null;
    return {...options, forward: options.forward.filter((_, position) => position !== index && (inline || position !== index + 1))};
}

/**
 * Execute one documentation-report mode and retain its actual fresh advisory summary under a separate owner.
 * Remove an old summary before running, validate returned check verdict structure and record review-needed evidence
 * for wrapper/report failures. These outcomes never overwrite application acceptance, and missing/malformed summary
 * data is recorded as tooling error rather than silently treating the advisory wrapper's zero exit as a clean result.
 */
async function runAdvisoryMode(mode, reportRoot, environment, execution) {
    const report = path.join(reportRoot, `summary-${mode === '--tool-tests' ? 'tooling' : mode.slice(2)}.json`);
    execution.advisoryReports.push(report);
    try {
        if (fs.existsSync(report)) fs.unlinkSync(report);
        const completed = await runNode('advisory ' + mode,
            ['scripts/report-documentation.mjs', mode, '--output-dir', reportRoot], environment, execution);
        const result = JSON.parse(fs.readFileSync(report, 'utf8'));
        if (result.advisory !== true || typeof result.reviewNeeded !== 'boolean' || !Array.isArray(result.checks)
            || !result.checks.length || result.checks.some(check => !['clean', 'findings', 'failed', 'tool-error'].includes(check.status)
                || !(Number.isInteger(check.childExitCode) || check.childExitCode === null))) {
            throw new Error('Missing or malformed actual advisory check verdicts');
        }
        execution.advisoryChecks.push({report, checks: result.checks,
            reviewNeeded: !completed || result.reviewNeeded || result.checks.some(check => check.status !== 'clean' || check.childExitCode !== 0),
            ...(!completed ? {toolingError: 'The advisory wrapper did not complete successfully'} : {})});
    } catch (error) {
        execution.advisoryChecks.push({report, checks: [], reviewNeeded: true, toolingError: error.message});
    }
}

/**
 * Finalize execution from actual application child verdicts and separately collected advisory review outcomes.
 * Persist passed/failed/advisory-review-needed state and print the receipt location; only application failure sets
 * unsuccessful process status. This records orchestration evidence without certifying report completeness or behavior
 * beyond the native runners' actual outcomes.
 */
function finishExecution(execution, results) {
    execution.applicationStatus = results.some(result => !result) ? 'failed' : 'passed';
    execution.advisoryStatus = execution.advisoryChecks?.some(report => report.reviewNeeded) ? 'review-needed' : 'clean';
    execution.status = execution.applicationStatus === 'failed' ? 'failed'
        : execution.advisoryStatus === 'review-needed' ? 'advisory-review-needed' : 'passed';
    persistExecution(execution);
    console.log('Execution report: ' + execution.reportFile);
    if (execution.applicationStatus === 'failed') process.exitCode = 1;
}

/**
 * Execute the complete selected workload across bounded independent application, integration, tooling and browser lanes.
 * Isolate runtime/cache/report owners, use declared private schema targets when supplied, and otherwise serialize
 * resetters before E2E. After Vitest children drain, replay their blobs for merged reporting/coverage without reexecuting
 * cases; source-browser serving waits for all transform/cache writers. Collect all settled lane verdicts before finalizing.
 */
async function runCompleteExecution(options, selection, environment, execution, reportDirectory, targets) {

    // Bound simultaneous native work under normal workstation load. The retained browser reservation must still
    // leave room for the largest configured generator; every reservation lasts through its owner's child drain.
    const maximumFrameworkWorkers = 4;
    const capacity = createWorkerCapacity(maximumFrameworkWorkers);
    const databaseFreeWorkers = options.databaseFreeWorkers;
    const safeEnvironment = {...environment};
    delete safeEnvironment.SURVEYOR_TEST_DATABASES_JSON;
    const vitest = selection.filter(entry => ['database-free', 'integration'].includes(entry.layer));
    const freeFiles = vitest.filter(entry => entry.layer === 'database-free');
    const generationFiles = freeFiles.filter(file => file.path === 'tests/unit/frontend-generation.spec.ts');
    const ordinaryFreeFiles = freeFiles.filter(file => file.path !== 'tests/unit/frontend-generation.spec.ts');
    const partitions = integrationPartitions(vitest.filter(entry => entry.layer === 'integration'), targets?.length ?? 1);
    const toolingFiles = selectToolingTests(selection).map(entry => entry.path);
    const toolingWorkers = Math.min(toolingFiles.length, 2);
    const advisoryLayers = new Set(selection.filter(entry => entry.advisory).map(entry => entry.layer));
    const hasContentAdvisory = advisoryLayers.has('node-tooling') || advisoryLayers.has('documentation-vitest');
    const applicationToolingLabel = 'application tooling';
    const contentAdvisoryLabel = 'advisory Node and content';
    const blobDirectory = path.join(reportDirectory, 'vitest-blobs');
    fs.mkdirSync(blobDirectory, {recursive: true});
    execution.lanes = []; execution.maximumFrameworkWorkers = maximumFrameworkWorkers;
    execution.ownedRuntimeDirectories = []; execution.advisoryReports = []; execution.advisoryChecks = [];
    execution.cacheDirectories = [];

    // Windows complete runs use fresh private parents. Avoid publishing their
    // disposable module files; the existing IPC pool retains actual transforms
    // and isolation, trading the warm disk snapshot for per-module delivery.
    const inlineWindowsModules = process.platform === 'win32';
    execution.nativeModuleCacheEnabled = !inlineWindowsModules;
    execution.integrationIsolation = targets ? 'declared-separate-targets' : 'serialized-before-browser-resetters';
    execution.schedulingCostBasis = suitePolicy.integrationSchedulingCostBasis;
    execution.vitestAssignments = [{label: 'database-free', files: ordinaryFreeFiles.map(file => file.path)},
        ...partitions.map(partition => ({label: 'integration-' + partition.index, estimatedCaseHookMs: partition.caseHookMs,
            files: partition.files.map(file => file.path)})),
        ...(generationFiles.length ? [{label: 'database-free-generation', files: generationFiles.map(file => file.path),
            after: ['database-free', ...partitions.map(partition => 'integration-' + partition.index),
                ...(toolingWorkers ? [applicationToolingLabel] : []), ...(hasContentAdvisory ? [contentAdvisoryLabel] : [])]}] : [])];
    const isolated = runtimeEnvironment(safeEnvironment, reportDirectory, 'database-free', execution);
    Object.assign(isolated, {NODE_ENV: 'test', DB_HOST: '127.0.0.1', DB_PORT: '1', DB_USER: 'unconnected_fixture',
        DB_PASSWORD: 'unconnected_fixture', DB_NAME: 'surveyor_unconnected_test', TEST_DB_HOST: '127.0.0.1', TEST_DB_PORT: '1',
        TEST_DB_USER: 'unconnected_fixture', TEST_DB_PASSWORD: 'unconnected_fixture', TEST_DB_NAME: 'surveyor_unconnected_test',
        E2E_DB_HOST: '127.0.0.1', E2E_DB_PORT: '1', E2E_DB_USER: 'unconnected_fixture',
        E2E_DB_PASSWORD: 'unconnected_fixture', E2E_DB_NAME: 'surveyor_unconnected_test'});
    const reportRoot = path.join(path.dirname(execution.reportFile), path.basename(execution.reportFile, '.json') + '-advisory');

    /**
     * Reserve weight workers for action, record label/lifetime and retain the reservation until the whole action settles.
     * Capture orchestration exceptions as lane failure, then release exactly once and persist the final lane evidence.
     * Child actions own their natural-close waits; this wrapper introduces no cancellation deadline.
     */
    async function lane(label, weight, action) {
        const release = await capacity.acquire(weight);
        const record = {label, workers: weight, startedAt: new Date().toISOString(), status: 'running'};
        execution.lanes.push(record);
        try {
            persistExecution(execution);
            const passed = await action();
            record.status = passed ? 'passed' : 'failed';
            return passed;
        } catch (error) {
            record.status = 'failed'; record.orchestrationError = error.message;
            return false;
        } finally {
            record.finishedAt = new Date().toISOString();
            release(); persistExecution(execution);
        }
    }
    const blobs = [];

    /**
     * Run one selected Vitest project/file shard with its private environment, worker count, JSON/blob and coverage paths.
     * Register expected files before launch, skip an empty shard successfully and retain native completion for later merge.
     * Windows complete mode disables persistent module snapshots while preserving framework isolation/transforms.
     */
    async function runVitestLane(label, project, files, childEnvironment, workers) {
        if (!files.length) return true;
        const report = path.join(reportDirectory, label + '.json');
        const blob = path.join(blobDirectory, label + '.json');
        const cache = privateVitestCache(label, childEnvironment, reportDirectory, execution);
        blobs.push(blob);
        execution.frameworkReports.push({runner: 'vitest', kind: 'vitest', role: 'shard', report,
            expectedFiles: files.map(file => file.path)});
        persistExecution(execution);
        return runNode('Vitest ' + label, ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.config.mts',
            '--project', project, '--maxWorkers=' + workers, ...files.map(file => file.path),
            '--reporter=default', '--reporter=json', '--outputFile.json=' + report,
            '--reporter=blob', '--outputFile.blob=' + blob, '--coverage', '--fsModuleCachePath=' + cache.modules,
            ...(inlineWindowsModules ? ['--fsModuleCache=false'] : []),
            '--coverage.reportsDirectory=' + path.join(reportDirectory, 'coverage-' + label)], cache.environment, execution);
    }
    const databaseFree = lane('database-free', databaseFreeWorkers,
        () => runVitestLane('database-free', 'database-free', ordinaryFreeFiles, isolated, databaseFreeWorkers));
    const integration = partitions.map(

        /**
         * Schedule this exact integration partition as one worker reservation with its stable partition label.
         * The partition retains every assigned file once; its optional target is selected by the same lane index.
         */
        function startIntegrationPartition(partition) {
            return lane('integration-' + partition.index, 1,

                /**
                 * Build this schema lane's private runtime environment and apply its explicitly declared connection target.
                 * Apply selected target credentials only to this lane's override, then run its assigned files on one worker.
                 * No target is created or authorized here; absent target metadata preserves the legacy serialized path.
                 */
                function executeIntegrationPartition() {
                    const childEnvironment = runtimeEnvironment(safeEnvironment, reportDirectory, 'integration-' + partition.index, execution);
                    const target = targets?.[partition.index];
                    if (target) Object.assign(childEnvironment, {NODE_ENV: 'test', DB_TYPE: target.type, TEST_DB_TYPE: target.type,
                        DB_HOST: target.host, DB_PORT: target.port, DB_USER: target.user, DB_PASSWORD: target.password, DB_NAME: target.database,
                        TEST_DB_HOST: target.host, TEST_DB_PORT: target.port, TEST_DB_USER: target.user, TEST_DB_PASSWORD: target.password,
                        TEST_DB_NAME: target.database, TEST_DB_LOGGING: 'false', PERMISSION_REVIEW_DISPOSABLE_DB: target.database,
                        E2E_DB_TYPE: target.type, E2E_DB_HOST: target.host, E2E_DB_PORT: target.port,
                        E2E_DB_USER: target.user, E2E_DB_PASSWORD: target.password, E2E_DB_NAME: target.database});
                    return runVitestLane('integration-' + partition.index, 'integration', partition.files, childEnvironment, 1);
                });
        });
    const otherVitestFinished = Promise.allSettled([databaseFree, ...integration]);

    // Reserve all required Node workers together until the native parent closes.
    const requiredTooling = toolingWorkers ? lane(applicationToolingLabel, toolingWorkers,

        /**
         * Run the complete selected Node tooling inventory with native per-file isolation and one report owner.
         * The Node concurrency matches the scheduler reservation through the native parent's terminal verdict.
         */
        function executeRequiredTooling() {
            const report = path.join(reportDirectory, 'tooling.xml');
            execution.frameworkReports.push({runner: 'node-tooling', report});
            return runNode(applicationToolingLabel, ['--test', '--test-concurrency=' + toolingWorkers, '--test-reporter=tap',
                '--test-reporter-destination=stdout', '--test-reporter=junit', '--test-reporter-destination=' + report, ...toolingFiles], isolated, execution);
        }) : Promise.resolve(true);

    // Advisory work follows native closure even after test failures and uses only one reservation.
    const tooling = requiredTooling.then(

        /**
         * Run the selected advisory content checks after required Node workers release their reservation.
         * Keep one completion fence for generator and source-browser work, and retain separate advisory verdicts.
         */
        async function completeTooling(applicationPassed) {
            if (!hasContentAdvisory) return applicationPassed;
            const advisoryCompleted = await lane(contentAdvisoryLabel, 1, async () => {
                if (advisoryLayers.has('node-tooling')) await runAdvisoryMode('--tool-tests', reportRoot, isolated, execution);
                if (advisoryLayers.has('documentation-vitest')) await runAdvisoryMode('--content', reportRoot, isolated, execution);
                return true;
            });
            return applicationPassed && advisoryCompleted;
        });

    // The generator's real compiler children start after other Vitest and tooling
    // writers drain. Wait outside the reservation so dependencies retain capacity.
    const generation = generationFiles.length ? Promise.allSettled([otherVitestFinished, tooling]).then(

        /**
         * Run the selected generator owner once in its existing database-free project after its dependencies settle.
         * Preserve native budgets and configured worker count, with separate cache, coverage and blob ownership.
         * A failed earlier lane does not suppress this selected file or its eventual merged evidence.
         */
        function beginTrailingGeneration() {
            return lane('database-free-generation', databaseFreeWorkers,
                () => runVitestLane('database-free-generation', 'database-free', generationFiles, isolated, databaseFreeWorkers));
        }) : Promise.resolve(true);
    const vitestFinished = Promise.allSettled([otherVitestFinished, generation]);
    const merged = vitestFinished.then(

        /**
         * Request the report-replay lane only after all Vitest test shards have settled naturally.
         * Replay has its own reservation and reports; it consumes completed blob evidence without rerunning test cases.
         */
        function beginCompletedVitestReplay() {
            return lane('Vitest report replay', 1,

                /**
                 * Merge existing Vitest blobs and coverage with the framework's report-only mode and isolated cache.
                 * Record missing shard blobs, fail if none exist and retain failure when any expected blob is absent.
                 * Register the full expected Vitest file set before invoking replay so merged evidence has an explicit scope.
                 */
                async function replayCompletedVitestBlobs() {
                    const missing = blobs.filter(blob => !fs.existsSync(blob));
                    execution.missingVitestBlobs = missing;
                    if (!blobs.length || missing.length === blobs.length) return false;
                    const report = path.join(reportDirectory, 'vitest.json');
                    const cache = privateVitestCache('replay', safeEnvironment, reportDirectory, execution);
                    execution.frameworkReports.push({runner: 'vitest', kind: 'vitest', role: 'merged', report,
                        expectedFiles: vitest.map(file => file.path)});
                    persistExecution(execution);
                    const replayed = await runNode('Vitest report replay', ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.config.mts',
                        '--merge-reports=' + blobDirectory, '--reporter=default', '--reporter=json', '--outputFile.json=' + report,
                        '--coverage', '--fsModuleCachePath=' + cache.modules,
                        '--coverage.reportsDirectory=' + path.join(reportDirectory, 'coverage')], cache.environment, execution);
                    return replayed && !missing.length;
                });
        });
    const browsers = lane('browsers', 1,

        /**
         * Run built-client, E2E and selected advisory browser work before the managed source-browser phase.
         * Without private schema targets, await integration resetters before E2E; always drain Vitest, replay and
         * tooling cache writers before source-serving Vite starts. Return only required browser native verdicts.
         */
        async function executeBrowserLane() {
            const results = await runBrowserLayer(options, 'client-browser', selection, safeEnvironment, execution, reportDirectory);

            // Without independently declared targets, preserve the old resetter
            // serialization even if dotenv would otherwise select the same schema.
            if (!targets) await Promise.allSettled(integration);
            const systemEnvironment = runtimeEnvironment(safeEnvironment, reportDirectory, 'e2e', execution);
            results.push(...await runBrowserLayer(options, 'e2e', selection, systemEnvironment, execution, reportDirectory));
            if (advisoryLayers.has('documentation-browser')) await runAdvisoryMode('--browser', reportRoot, safeEnvironment, execution);

            // Source-serving Vite must not share live transform/cache writers with
            // the Vitest children or their no-reexecution coverage replay.
            await vitestFinished;
            await merged;
            await tooling;
            results.push(...await runBrowserLayer(options, 'source-browser', selection, safeEnvironment, execution, reportDirectory));
            return results.every(Boolean);
        });
    const completed = await Promise.allSettled([databaseFree, ...integration, generation, tooling, merged, browsers]);
    finishExecution(execution, completed.map(result => result.status === 'fulfilled' && result.value === true));
}

/**
 * Validate the requested mode/selection, prepare generated/build/test contracts when needed and execute its runner path.
 * List mode only prints inventory; complete mode forces full scope, rejects narrowing controls and creates unique receipt
 * ownership before workload launch. Focused modes retain selected framework flags and explicit MySQL witnesses. Every
 * child result reaches the same final receipt, while prerequisite failure is recorded before any dependent tests start.
 */
async function main(arguments_) {
    const options = parseArguments(arguments_);
    if (!testTiers.has(options.tier)) throw new RangeError('Test tier must be ci or full');
    if (options.toolingShard !== undefined && (options.mode !== 'tooling' || options.feature || options.group || options.forward.length)) {
        throw new Error('Tooling shards require the complete tooling selection for one tier');
    }

    // A complete run cannot inherit or explicitly select a smaller CI tier.
    if (options.mode === 'all') options.tier = 'full';
    const inventory = selectTests({...options, complete: ['list', 'all', 'feature', 'tooling'].includes(options.mode)})
        .filter(entry => options.mode !== 'mysql' || entry.layer === 'integration'
            && fs.readFileSync(path.join(repository, entry.path), 'utf8').includes('[mysql]'));
    const selection = options.mode === 'tooling' ? selectToolingTests(inventory, options.toolingShard) : inventory;
    if (options.mode === 'mysql' && process.env.DB_TYPE !== 'mysql') {
        throw new Error('MySQL compatibility requires explicit DB_TYPE=mysql');
    }
    const environment = {...process.env, SURVEYOR_TEST_TIER: options.tier};
    const targets = options.mode === 'all' ? integrationTargets(environment) : null;
    delete environment.SURVEYOR_TEST_DATABASES_JSON;
    if (options.mode === 'all') {
        const workers = environment.SURVEYOR_DATABASE_FREE_WORKERS ?? '1';
        if (!['1', '2', '3'].includes(workers)) throw new Error('SURVEYOR_DATABASE_FREE_WORKERS must explicitly be 1, 2 or 3');
        options.databaseFreeWorkers = Number(workers);
    }
    if (options.mode === 'list') {
        console.log(JSON.stringify(selection, null, 2));
        return;
    }
    if (!['feature', 'vitest', 'mysql', 'all', 'e2e', 'client-browser', 'source-browser', 'tooling'].includes(options.mode)) {
        throw new Error('Unknown test mode: ' + options.mode);
    }
    const projects = [];

    // Narrow discovery before deciding whether this selection needs installed SSR preparation.
    for (let index = 0; index < options.forward.length; index++) {
        const argument = options.forward[index];
        if (argument === '--project') projects.push(options.forward[++index]);
        else if (argument.startsWith('--project=')) projects.push(argument.slice('--project='.length));
    }
    if (options.mode === 'all' && (options.feature || options.group || projects.length)) {
        throw new Error('A whole run cannot narrow features, groups or projects; use a feature or layer command.');
    }
    if (options.mode === 'all' || options.mode === 'feature' && projects.length === 0) {

        // Reject mixed-run filters before preparation or any test starts. An
        // aggregate named whole must never quietly report a smaller selection.
        for (let index = 0; index < options.forward.length; index++) {
            const argument = options.forward[index];
            if (!browserControls.has(argument.split('=')[0])) {
                throw new Error('Mixed runs accept browser worker/retry/output controls; select a Vitest project for runner-specific flags.');
            }
            const value = argument.includes('=') ? argument.slice(argument.indexOf('=') + 1) : options.forward[++index];
            if (!value || value.startsWith('--')) throw new Error('Missing browser control value');
        }
    }
    if (options.mode === 'all') {
        for (let index = 0; index < options.forward.length; index++) {
            const argument = options.forward[index];
            const key = argument.split('=')[0];
            const value = argument.includes('=') ? argument.slice(argument.indexOf('=') + 1) : options.forward[++index];
            if (key === '--workers' && value !== '1') throw new Error('Complete execution owns one browser worker; use a browser-layer command for other worker counts.');
        }
    }
    const browserLayer = ['e2e', 'client-browser', 'source-browser'].includes(options.mode) ? options.mode : undefined;
    if (browserLayer && !selection.some(entry => entry.layer === browserLayer)) {
        throw new Error('No tests selected for ' + browserLayer);
    }
    const vitest = selection.filter(entry => ['database-free', 'integration'].includes(entry.layer)
        && (!projects.length || projects.includes(entry.layer)));
    if (['feature', 'vitest', 'all'].includes(options.mode) && !vitest.length) throw new Error('No Vitest files selected');
    const needsRenderer = vitest.some(entry => /frontend-profile-(administration|workflows)\.spec\.ts$/.test(entry.path));
    const featureBrowsers = options.mode === 'feature' && projects.length === 0;
    const execution = {mode: options.mode, tier: options.tier, status: 'running', startedAt: new Date().toISOString(),
        ...(options.toolingShard ? {toolingShard: options.toolingShard} : {}),
        monotonicStart: performance.now(), reportFile: path.join(repository, 'artifacts', 'test-runs', `${options.mode}-${randomUUID()}.json`),
        selectedFiles: selection.map(entry => ({path: entry.path, layer: entry.layer, advisory: entry.advisory === true})), stages: [], frameworkReports: []};
    const reportDirectory = path.join(path.dirname(execution.reportFile), path.basename(execution.reportFile, '.json'));
    if (options.mode === 'all') options.runId = path.basename(execution.reportFile, '.json');
    fs.mkdirSync(reportDirectory, {recursive: true});
    persistExecution(execution);
    console.log('Execution report: ' + execution.reportFile);

    // One build supplies every installed-server/browser phase; focused pure features only need generation.
    if (!options.prepared && !['tooling'].includes(options.mode)) {
        const command = options.mode === 'all' || featureBrowsers && selection.some(entry => ['e2e', 'client-browser', 'source-browser'].includes(entry.layer))
            || ['e2e', 'client-browser', 'source-browser'].includes(options.mode)
            || needsRenderer ? 'build' : 'generate';
        if (!await runNode(command, npmArguments(command), environment, execution)) {
            execution.status = 'prerequisite-failed'; persistExecution(execution); process.exitCode = 1; return;
        }
        if (options.mode === 'all' && !await runNode('test contracts', [...npmArguments('typecheck:tests'), '--ignore-scripts'], environment, execution)) {
            execution.status = 'prerequisite-failed'; persistExecution(execution); process.exitCode = 1; return;
        }
    }
    if (options.mode === 'all') {
        await runCompleteExecution(options, selection, environment, execution, reportDirectory, targets);
        return;
    }
    const results = [];
    if (options.mode === 'mysql') {

        // Run the same retained engine-sensitive cases on the second driver.
        // The complete first-engine run still exercises every case in these files.
        if (!selection.length) throw new Error('No MySQL compatibility witnesses selected');
        execution.testNamePattern = '\\[mysql\\]';
        execution.cacheDirectories = [];
        const cache = privateVitestCache('mysql', environment, reportDirectory, execution);
        const inlineWindowsModules = process.platform === 'win32';
        execution.nativeModuleCacheEnabled = !inlineWindowsModules;
        persistExecution(execution);

        // Match complete-run cache ownership and Windows IPC delivery while retaining native persistent caching elsewhere.
        results.push(await runNode('MySQL compatibility', ['node_modules/vitest/vitest.mjs', 'run', '--config',
            'vitest.config.mts', '--project=integration', ...selection.map(entry => entry.path),
            '--testNamePattern=\\[mysql\\]', ...vitestArguments(options), '--fsModuleCachePath=' + cache.modules,
            ...(inlineWindowsModules ? ['--fsModuleCache=false'] : [])], cache.environment, execution));
    }
    if (['feature', 'vitest', 'all'].includes(options.mode)) {
        const report = path.join(reportDirectory, 'vitest.json');
        const diagnostics = options.mode === 'all' || featureBrowsers
            ? ['--reporter=default', '--reporter=json', '--outputFile.json=' + report] : [];
        if (diagnostics.length) execution.frameworkReports.push({runner: 'vitest', report});
        const coverage = options.mode === 'all'
            ? ['--coverage', '--coverage.reportsDirectory=' + path.join(reportDirectory, 'coverage')] : [];
        results.push(await runNode('Vitest ' + options.tier, ['node_modules/vitest/vitest.mjs', 'run', '--config',
            'vitest.config.mts', ...vitest.map(entry => entry.path), ...diagnostics, ...coverage, ...vitestArguments(options)], environment, execution));
    }
    const browserModes = options.mode === 'all' || featureBrowsers ? ['client-browser', 'e2e', 'source-browser']
        : ['e2e', 'client-browser', 'source-browser'].includes(options.mode) ? [options.mode] : [];
    for (const mode of browserModes) {
        results.push(...await runBrowserLayer(options, mode, selection, environment, execution, reportDirectory));
    }
    if (['tooling', 'all'].includes(options.mode) || featureBrowsers) {
        const files = selectToolingTests(selection).map(entry => entry.path);
        if (files.length) {
            const report = path.join(reportDirectory, 'tooling.xml');
            execution.frameworkReports.push({runner: 'node-tooling', report});
            results.push(await runNode('application tooling', ['--test', '--test-reporter=tap', '--test-reporter-destination=stdout',
                '--test-reporter=junit', '--test-reporter-destination=' + report, ...files], environment, execution));
        }
    }
    if (options.mode === 'all' || featureBrowsers) {
        const layers = new Set(selection.filter(entry => entry.advisory).map(entry => entry.layer));
        const modes = [layers.has('node-tooling') && '--tool-tests', layers.has('documentation-vitest') && '--content',
            layers.has('documentation-browser') && '--browser'].filter(Boolean);
        const reportRoot = path.join(path.dirname(execution.reportFile), path.basename(execution.reportFile, '.json') + '-advisory');
        execution.advisoryReports = []; execution.advisoryChecks = [];
        for (const mode of modes.length === 3 ? ['--all-tests'] : modes) await runAdvisoryMode(mode, reportRoot, environment, execution);
    }
    finishExecution(execution, results);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main(process.argv.slice(2)).catch(error => { console.error(error); process.exitCode = 1; });
}
