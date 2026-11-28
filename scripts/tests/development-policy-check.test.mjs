/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy at http://www.apache.org/licenses/LICENSE-2.0
 */

/**
 * Exercises the actual read-only engineering checker on named disposable source/Git and metadata fixtures.
 * Positive/negative inventories protect declaration, DBAL, Session, literal-comment and dedicated-family boundaries;
 * separate cases inspect index blobs, explicit readability scope and broad/focused/approval metadata modes. These
 * synthetic sources are parsed rather than executed, and fixture conversation/authority strings grant no real approval.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const script = path.join(repository, 'scripts/check-development-policy.mjs');
const policy = fs.readFileSync(path.join(repository, 'docs/policies/development-check.json'));
const developmentPolicy = fs.readFileSync(path.join(repository, 'docs/policies/DEVELOPMENT_POLICY.md'));

/**
 * Create one named OS-temporary policy workspace and optionally initialize its Git source inventory.
 * Copy current checker configuration/policy bytes and register cleanup with the test context; no maintained source
 * or branch is changed, and metadata-only cases can deliberately avoid any Git/source-parser prerequisite.
 */
function fixture(t, initializeGit = true) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'surveyor-development-policy-'));
    t.after(

        /**
         * Verify this OS-created fixture remains the exact named temporary-root child before recursive removal.
         * The after hook runs for its owning case only; unexpected path identity fails instead of selecting another cleanup target.
         */
        function removeFixture() {

            // Verify the exact OS-created directory before its recursive cleanup.
            const resolved = path.resolve(root);
            assert.equal(path.dirname(resolved), path.resolve(os.tmpdir()));
            assert.ok(path.basename(resolved).startsWith('surveyor-development-policy-'));
            fs.rmSync(resolved, {recursive: true, force: true});
        });
    if (initializeGit) execFileSync('git', ['init', '--quiet'], {cwd: root});
    write(root, 'docs/policies/development-check.json', policy);
    write(root, 'docs/policies/DEVELOPMENT_POLICY.md', developmentPolicy);
    return root;
}

/**
 * Write the explicitly supplied synthetic fixture-relative source/manifest after creating its parent directory.
 * Call sites own fixed fixture paths; this helper changes no maintained application source or actual task authorization.
 */
function write(root, file, content) {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.writeFileSync(target, content);
}

/**
 * Invoke the actual checker CLI for root and the selected mode, retaining native status/stderr and parsed JSON output.
 * Require launch completion without a signal under the fixed isolated-child test budget; missing JSON remains absent
 * rather than becoming a fabricated clean result. These fixture invocations do not launch application/database work.
 */
function run(root, args = ['--all']) {
    const result = spawnSync(process.execPath, [script, '--root', root, '--json', ...args],
        {encoding: 'utf8', timeout: 20_000});
    assert.ifError(result.error);
    assert.equal(result.signal, null);
    return {...result, report: result.stdout.trim() ? JSON.parse(result.stdout) : undefined};
}

/**
 * Populate one real Git-discovered source tree with compatible declaration imports, DBAL owners and literal controls.
 * Cover nullable/boolean/reference selectors, explicit migration/bootstrap exceptions and shadowed loaders without
 * executing synthetic source. The case's exact empty-finding oracle checks these positives together through the CLI.
 */
function writeAllowedInventory(root) {

    // accepts declaration contracts and documented DBAL/short named selectors.
    {
        write(root, 'src/types/Contract.d.ts', 'export interface Contract { id: string }');
        write(root, "src/backend/modules/database/services/allowed-0-ExampleService.ts",
                '/** Query data only; the caller owns validation. */\nexport function lookup(rows: string[]) { for (const row of rows) { return row; } }');
        write(root, "src/allowed-0-example.ts", 'export const names = (rows: string[]) => rows.map(row => row.trim());');
    }

    // keeps runtime classes and values executable while importing their declaration contracts.
    {
        write(root, 'src/types/Contract.d.ts', 'export interface Contract { id: string }');
        write(root, "src/allowed-1-module.ts", "import type {Contract} from './types/Contract';\n"
                + 'export class RuntimeError extends Error {}\nexport const value: Contract = {id: "value"};');
    }

    // accepts callable, constructor and tuple references while retaining runtime annotations.
    {
        write(root, 'src/types/RuntimeContracts.d.ts', [
                'export type Callback = (id: string) => number;',
                'export type Constructor = new () => object;',
                'export type Rank = readonly [number, number];',
            ].join('\n'));
        write(root, "src/allowed-2-runtime.ts", "import type {Callback, Constructor, Rank} from './types/RuntimeContracts';\n"
                + 'export function consume(callback: Callback, create: Constructor, rank: Rank, value: string | null) { return rank; }');
    }

    // accepts named nullable vocabularies, primitive boolean compositions and actual selectors.
    {
        write(root, 'src/types/Contract.d.ts', 'export type Variant = "detail" | "admin";\nexport interface Fields { id: string; title: string }');
        write(root, 'src/types/shared/UtilityTypes.d.ts', 'export type WithRequired<T, K extends keyof T> = T & { [P in K]-?: T[P] };');
        write(root, "src/allowed-3-references.ts", [
                "import type {Variant, Fields} from './types/Contract';",
                "import type {WithRequired, WithRequired as RequiredFields} from './types/shared/UtilityTypes';",
                'export function nullable(mode: Variant | null | undefined) { return mode; }',
                'export function primitive(value: string | number | boolean | null | undefined) { return value; }',
                'export function boolean(value: true | false | null | undefined) { return value; }',
                'export function mixedBoolean(value: number | true | false) { return value; }',
                'export function redundantBoolean(value: boolean | false | undefined) { return value; }',
                'export function select(value: Pick<Fields, ("id" | "title")>) { return value; }',
                'export function omit(value: Omit<Fields, "id" | "title">) { return value; }',
                'export function extract(value: Extract<Variant, "detail" | "admin">) { return value; }',
                'export function exclude(value: Exclude<Variant | undefined, "detail" | "admin">) { return value; }',
                'export function wrapped(value: Array<Extract<Variant, "detail" | "admin">>) { return value; }',
                'export function required(value: WithRequired<Partial<Fields>, "id" | "title">) { return value; }',
                'export function requiredAlias(value: RequiredFields<Partial<Fields>, "id" | "title">) { return value; }',
            ].join('\n'));
    }

    // does not treat error names in comments, strings or shared type contracts as DBAL imports.
    {
        write(root, "src/backend/modules/database/services/allowed-4-ExampleService.ts",
                "import type {Contract} from '../../../types/Contract';\n\n// APIError is a prohibited request error.\nexport const text = 'controller/APIError';");
    }

    // does not infer Node loader identity from a locally shadowed require name.
    {
        write(root, 'src/types/ToolContract.d.ts', 'export type ModuleLoader = (name: string) => unknown;');
        write(root, "src/backend/modules/allowed-5-feature.ts", [
                "import type {ModuleLoader} from '../../types/ToolContract';",
                'export function local(require: ModuleLoader) {',
                '    const records = require("typeorm");',
                '    return records.getRepository(User).find();',
                '}',
                'function require(name: string) { return unrelated; }',
                'const source = require("typeorm"); source.getRepository(User).save({});',
            ].join('\n'));
    }

    // allows Services, declared migration scopes, bootstrap wiring and shared type imports.
    {
        const config = JSON.parse(policy);
        const database = config.runtimeDatabaseAccess;
        write(root, config.databaseServiceDirectory + '/ExampleService.ts', [
                "import type {EntityManager} from 'typeorm';",
                'export function read(manager: EntityManager) { return manager.query("SELECT id FROM users"); }',
            ].join('\n'));
        const migration = "import type {QueryRunner} from 'typeorm';\nexport function change(runner: QueryRunner) { return runner.query('ALTER TABLE fixture ADD value int'); }";
        write(root, database.migrationDirectories[0] + '/1234567890000-Example.ts', migration);
        write(root, database.migrationHelperFiles[0], migration);
        write(root, database.dataSourceFile, "import {DataSource} from 'typeorm';\nexport const AppDataSource = new DataSource(options);\nAppDataSource.initialize();");
        write(root, 'src/backend/app.ts', [
                "import {AppDataSource} from './modules/database/dataSource';",
                "import type {ServiceResult} from './modules/database/services/ExampleService';",
                'AppDataSource.initialize();',
                'wireSessionStore(AppDataSource.manager);',
            ].join('\n'));
    }

    // recognizes an explanatory comment immediately after the opening brace.
    {
        write(root, "src/allowed-7-example.ts",
                'export function operation(value: boolean) { /* Retain the confirmed value on this path. */ if (value) { return 1; } return 0; }');
    }
    write(root, 'src/types/Contract.d.ts', 'export interface Contract { id: string }\nexport type Variant = "detail" | "admin";\nexport interface Fields { id: string; title: string }');
    write(root, 'src/selector-valid.ts', "import type {Variant, Fields} from './types/Contract';\n"
        + 'export function use(mode: Variant, data: Pick<Fields, "id" | "title">, flag: true | false, nullable: string | null) { return mode; }');
}

/**
 * Run one permitted mixed source inventory through actual parsing, adding ordinary SQL/session and template-comment controls.
 * Require no findings and retained human-review criteria, without equating syntax acceptance with semantic correctness.
 */
test('accepts compatible declaration, DBAL, loader and comment forms in one actual inventory', t => {
    const root = fixture(t);
    writeAllowedInventory(root);

    // These compatible controls formerly launched separate source parsers. Their
    // actual permitted source still participates in this all-clean CLI inventory.
    write(root, 'src/backend/modules/database/services/AllowedSqlService.ts',
        "import type {EntityManager} from 'typeorm';\nexport function read(manager: EntityManager) { return manager.sql`SELECT id FROM users`; }");
    write(root, 'src/allowed-sql.ts', 'ordinary.sql`SELECT id FROM users`;');
    write(root, 'src/allowed-session.ts', [
        'export function save(req: Request) { req.session.save(callback); }',
        'const model = {save: initial};',
        'model.save = replacement;',
        'Object.defineProperty(model, "save", {value: replacement});',
        'const text = "store.createSession and session.save = are documentation";',
    ].join('\n'));
    write(root, 'src/allowed-template-comment.ts', 'export function real(value: boolean) { if (value) {\n'
        + 'return `${ /* Preserve the displayed boolean. */ value}`; } return ""; }');
    const result = run(root);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.report.errors, []);
    assert.ok(result.report.manualReview.length > 0);
    assert.match(result.report.manualReview.join(' '), /every maintainer question.*final answer.*outstanding requests.*in full/u);
});

/**
 * Construct one investigated synthetic prepared broad manifest with no observed execution start or consumed history.
 * Its intentionally old creation time and long command estimate exercise relative admission, not an actual suite launch
 * or maintainer extension; case variants supply their own running/complete/exhausted metadata.
 */
function relativeVerificationPlan() {
    return {schemaVersion: 3, runId: 'shared-request', rootTask: 'One authorized broad phase',
        scope: 'broad-suite', batch: 'one-frozen-batch', allowanceMs: 600_000, consumedMs: 0,
        previousBroadBatches: 0, implementationFrozen: true,
        createdAt: '2000-01-01T00:00:00.000Z',
        phase: {state: 'prepared', startedAt: null, elapsedMs: 0},
        investigation: {evidence: 'Existing source/report identifies the real schema, import and reporting work.',
            estimateMs: 1_800_000, marginMs: 120_000, cleanupEstimateMs: 120_000},
        commands: [{command: 'node known-long-suite.mjs', estimateMs: 1_800_000, marginMs: 120_000}]};
}

/**
 * Write the supplied broad manifest to this owned fixture and invoke the public verification-plan mode.
 * Return native metadata-admission evidence without starting its declared command, supervising time or authenticating history.
 */
function admitVerification(root, value) {
    write(root, 'verification.json', JSON.stringify(value));
    return run(root, ['--verification-plan', path.join(root, 'verification.json')]);
}

/**
 * Admit an old synthetic prepared plan whose investigated workload exceeds its relative admission allowance.
 * Require no start/consumption, retained exact command metadata and explicit limits on authentication/command control.
 */
test('relative verification admits old prepared plans and long workloads without starting a clock', t => {
    const root = fixture(t, false);
    const plan = relativeVerificationPlan();
    const result = admitVerification(root, plan);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.report.anchor, 'actual-first-broad-command');
    assert.equal(result.report.phase.startedAt, null);
    assert.equal(result.report.consumedMs, 0);
    assert.equal(result.report.remainingMs, 600_000);
    assert.equal(result.report.mayStartBatch, true);
    assert.equal(result.report.cancelRunningCommands, false);
    assert.deepEqual(result.report.commands, plan.commands);
    assert.match(result.report.identity, /^[a-f0-9]{64}$/u);
    assert.match(result.report.limitations.join(' '), /does not authenticate maintainer approval/u);
    assert.match(result.report.limitations.join(' '), /No command is launched or cancelled/u);
});

/**
 * Supply running then complete phase evidence after declared elapsed work exhausts the allowance.
 * Require continued active-batch admission with every planned child retained, followed by no new-start/continue claim after completion.
 */
test('relative verification preserves active runs and planned child phases after allowance or estimate overrun', t => {
    const root = fixture(t, false);
    const plan = relativeVerificationPlan();
    const active = {...plan, phase: {state: 'running', startedAt: '2000-01-01T00:00:00.000Z', elapsedMs: 2_400_000},
        commands: [
            {command: 'node slow-suite.mjs', estimateMs: 900_000, marginMs: 60_000},
            {command: 'node planned-independent-suite.mjs', estimateMs: 900_000, marginMs: 60_000},
        ]};
    const result = admitVerification(root, active);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.report.remainingMs, 0);
    assert.equal(result.report.consumedMs, 2_400_000);
    assert.equal(result.report.mayStartBatch, false);
    assert.equal(result.report.mayContinueBatch, true);
    assert.equal(result.report.cancelRunningCommands, false);
    assert.deepEqual(result.report.commands, active.commands);
    assert.match(result.report.limitations.join(' '), /all declared child phases finish/u);
    const completed = admitVerification(root, {...active, phase: {...active.phase, state: 'complete'}});
    assert.equal(completed.status, 0, completed.stderr);
    assert.equal(completed.report.mayStartBatch, false);
    assert.equal(completed.report.mayContinueBatch, false);
});

/**
 * Attempt another prepared broad batch with fully consumed history, then add an exact synthetic extension payload.
 * Require the new-loop rejection and correct retained consumption/remaining allowance without authorizing an actual run.
 */
test('relative verification blocks only a new exhausted broad loop and admits an exact approved relative extension', t => {
    const root = fixture(t, false);
    const plan = {...relativeVerificationPlan(), consumedMs: 600_000, previousBroadBatches: 1,
        followupReason: 'A changed source owner invalidates only this exact broad selection.'};
    const refused = admitVerification(root, plan);
    assert.equal(refused.status, 2);
    assert.match(refused.stderr, /do not start another broad batch; active runs finish and focused repair remains separate/u);
    const extension = {maintainerResponse: 'For this exact continuation, add ten minutes for the declared broad command.',
        addedAllowanceMs: 600_000, approvedCommands: plan.commands.map(command => command.command)};
    const admitted = admitVerification(root, {...plan, allowanceMs: 1_200_000, extension});
    assert.equal(admitted.status, 0, admitted.stderr);
    assert.equal(admitted.report.consumedMs, 600_000);
    assert.equal(admitted.report.remainingMs, 600_000);
    assert.equal(admitted.report.mayStartBatch, true);
});

/**
 * Vary each manifest identity/history/investigation/extension constraint independently through the real CLI.
 * Require unavailable-admission errors for malformed/retired metadata and reject mixed source-review mode before any workload can start.
 */
test('relative verification rejects obsolete deadlines, invented starts, changed scope and uninvestigated plans', t => {
    const root = fixture(t, false);
    const plan = relativeVerificationPlan();
    const invalid = [
        {...plan, schemaVersion: 2},
        {...plan, scope: 'focused'},
        {...plan, deadlineAt: '2099-01-01T00:00:00.000Z'},
        {...plan, executionStop: '2099-01-01T00:00:00.000Z'},
        {...plan, commands: [{...plan.commands[0], timeoutMs: 30_000}]},
        {...plan, phase: {...plan.phase, startedAt: '2000-01-01T00:00:00.000Z'}},
        {...plan, phase: {...plan.phase, elapsedMs: 1}},
        {...plan, phase: {state: 'running', startedAt: '2999-01-01T00:00:00.000Z', elapsedMs: 0}},
        {...plan, phase: {state: 'running', startedAt: null, elapsedMs: 0}},
        {...plan, implementationFrozen: false},
        {...plan, previousBroadBatches: 1},
        {...plan, consumedMs: -1},
        {...plan, investigation: {...plan.investigation, evidence: ''}},
        {...plan, investigation: {...plan.investigation, estimateMs: 1}},
        {...plan, commands: []},
        {...plan, batch: ''},
        {...plan, allowanceMs: 1_200_000},
        {...plan, allowanceMs: 1_200_000, extension: {maintainerResponse: 'Another command only.',
            addedAllowanceMs: 600_000, approvedCommands: ['node unrelated.mjs']}},
    ];
    for (const value of invalid) {
        const result = admitVerification(root, value);
        assert.equal(result.status, 2, JSON.stringify(value));
        assert.match(result.stderr, /Verification|verification/u);
    }
    write(root, 'verification.json', JSON.stringify(plan));
    assert.equal(run(root, ['--verification-plan', path.join(root, 'verification.json'), '--all']).status, 2);
});

/**
 * Admit the three sequential synthetic focused attempts, then submit an exhausted or inconsistent attempt ledger.
 * Require exact arithmetic and independent broad allowance semantics; no declared fixture test command is executed.
 */
test('focused repair admission validates declared attempt arithmetic and its three-try ceiling', t => {
    const root = fixture(t, false);
    const file = path.join(root, 'focused.json');
    for (const attempt of [1, 2, 3]) {
        write(root, 'focused.json', JSON.stringify({schemaVersion: 1, runId: 'shared-request',
            rootTask: 'One authorized repair', testId: 'fixture-engine / existing case', priorAttempts: attempt - 1,
            attempt, command: 'node --test --test-name-pattern="existing case" tests/case.test.mjs'}));
        const result = run(root, ['--focused-test-plan', file]);
        assert.equal(result.status, 0, result.stderr);
        assert.equal(result.report.attempt, attempt);
        assert.equal(result.report.consumesBroadAllowance, false);
        assert.match(result.report.limitations.join(' '), /Broad discovery observations.*do not consume focused tries/u);
    }
    for (const value of [{priorAttempts: 3, attempt: 4}, {priorAttempts: 2, attempt: 1}]) {
        write(root, 'focused.json', JSON.stringify({schemaVersion: 1, runId: 'shared-request',
            rootTask: 'One authorized repair', testId: 'fixture-engine / existing case',
            command: 'node one-case.mjs', ...value}));
        const result = run(root, ['--focused-test-plan', file]);
        assert.equal(result.status, 2);
        assert.match(result.stderr, /at most three/u);
    }
});

/**
 * Copy the checker outside installed dependency resolution and invoke broad/focused/approval metadata modes.
 * Require successful actual CLI evidence without source-parser loading or a Git/source inventory prerequisite.
 */
test('metadata admission modes use the real CLI without loading installed source-analysis dependencies', t => {
    const root = fixture(t, false);
    const isolated = path.join(root, 'standalone-checker.mjs');
    write(root, 'standalone-checker.mjs', fs.readFileSync(script));
    write(root, 'verification.json', JSON.stringify(relativeVerificationPlan()));
    write(root, 'focused.json', JSON.stringify({schemaVersion: 1, runId: 'shared-request',
        rootTask: 'One repair', testId: 'one case', priorAttempts: 0, attempt: 1, command: 'node one-case.mjs'}));
    write(root, 'approval.md', approvalRequest());
    for (const mode of ['verification', 'focused', 'approval']) {
        const flag = mode === 'verification' ? '--verification-plan'
            : mode === 'focused' ? '--focused-test-plan' : '--approval-request';
        const file = mode === 'approval' ? 'approval.md' : mode + '.json';
        const result = spawnSync(process.execPath, [isolated, '--root', root, '--json', flag, path.join(root, file)],
            {encoding: 'utf8', timeout: 20_000});
        assert.ifError(result.error);
        assert.equal(result.status, 0, result.stderr);
        assert.equal(JSON.parse(result.stdout).errors.length, 0);
    }
});

/**
 * Create exact TS/JS-family sibling collisions beside unrelated declaration/placement violations in one fixture.
 * Require only emitted-shadowing findings from that explicit mode, preserving all supported extension/root witnesses.
 */
test('keeps emitted-sibling-only CLI admission separate from source-rule findings', t => {
    const root = fixture(t);
    write(root, 'src/types/Contract.ts', 'export interface Contract { id: string }');
    write(root, 'tests/Hidden.d.ts', 'export interface Hidden { id: string }');

    // Real path pairs cover every emitted extension and every authored consumer
    // root. Declaration companions remain outside the emission-collision rule.
    for (const [source, emitted] of [
        ['src/value.ts', 'src/value.js'], ['tests/fixture.mts', 'tests/fixture.mjs'],
        ['scripts/tool.cts', 'scripts/tool.cjs'], ['config.ts', 'config.js'],
    ]) {
        write(root, source, 'export const value = 1;');
        write(root, emitted, 'export const stale = true;');
    }
    write(root, 'src/unrelated.js', 'export const unrelated = true;');
    write(root, 'src/types/Reference.d.ts', 'export interface Reference { id: string }');
    write(root, 'src/types/Reference.js', 'export const runtime = true;');
    const scoped = run(root, ['--emitted-siblings']);
    assert.equal(scoped.status, 1, scoped.stderr);
    assert.ok(scoped.report.errors.every(error => error.rule === 'emitted-javascript-sibling'));
    assert.deepEqual(scoped.report.errors.map(error => error.file).sort(),
        ['config.js', 'scripts/tool.cjs', 'src/value.js', 'tests/fixture.mjs']);
});

/**
 * Assemble independent misplaced contracts, request-owned DBAL imports, ORM aliases, Session interception and comment-literal controls.
 * Require the complete exact rule/file/line inventory and measured coverage counts, so one broad error category cannot hide another.
 */
test('reports every compatible negative source boundary from one actual CLI inventory', t => {
    const root = fixture(t);
    write(root, 'src/types/Contract.ts', 'export interface Contract { id: string }');
    write(root, 'tests/Hidden.d.ts', 'export interface Hidden { id: string }');
    for (const [source, emitted] of [
        ['src/value.ts', 'src/value.js'], ['tests/fixture.mts', 'tests/fixture.mjs'],
        ['scripts/tool.cts', 'scripts/tool.cjs'], ['config.ts', 'config.js'],
    ]) {
        write(root, source, 'export const value = 1;');
        write(root, emitted, 'export const stale = true;');
    }
    write(root, 'src/unrelated.js', 'export const unrelated = true;');
    write(root, 'src/types/Reference.d.ts', 'export interface Reference { id: string }');
    write(root, 'src/types/Reference.js', 'export const runtime = true;');
    write(root, 'src/types/Contract.d.ts', 'export interface Contract { id: string }\nexport type Variant = "detail" | "admin";');
    write(root, 'src/module.ts', 'type Hidden = { id: string };');
    write(root, 'src/Component.vue', '<script setup lang="ts">\nconst props = defineProps<{id: string}>();\n</script>');
    write(root, 'tests/fixture.spec.ts', 'interface Fixture { id: string }');
    write(root, 'scripts/tool.ts', 'const rows: Array<{id: string}> = [];');
    write(root, 'scripts/mapped.ts', 'const flags: {[Key in "ready"]: boolean} = {ready: true};');
    write(root, 'src/literal.ts', 'export function use(mode: "detail" | "admin") { return mode as "detail" | "admin"; }');
    write(root, 'src/mixed.ts', [
        "import type {Variant} from './types/Contract';",
        'export function optional(mode: "detail" | "admin" | undefined) { return mode; }',
        'export function checkbox(value: boolean | "on" | "" | undefined) { return value; }',
        'export function interval(value: number | false) { return value; }',
        'export function nested(value: (Variant | ("detail" | "admin")) | null) { return value; }',
        'export function array(value: Array<"detail" | "admin">) { return value; }',
        'export function promise(value: Promise<"detail" | "admin">) { return value; }',
        'export function record(value: Record<"detail" | "admin", number>) { return value; }',
        'export function primitive(value: Extract<string, "detail" | "admin">) { return value; }',
        'export function definition(value: Extract<"detail" | "admin", "detail">) { return value; }',
    ].join('\n'));
    write(root, 'src/View.vue', '<script setup lang="ts">\nconst interval = shallowRef<number | false>();\n</script>');

    // Callable, constructor and tuple declarations share the same global
    // placement inventory; each syntax keeps its own exact diagnostic below.
    write(root, 'src/callbacks.ts', 'export function consume(callback: (id: string) => number, create: new () => object, rank: readonly [number, number]) { return rank; }');
    write(root, 'src/CallableView.vue', '<script setup lang="ts">\nconst complete = shallowRef<() => void>();\n</script>');
    write(root, 'tests/fixture.cts', 'const record: [string, number] = ["fixture", 1];');
    write(root, 'src/types/Fake.d.ts', 'export type Wrapper<T, Choice> = T | Choice;');
    write(root, 'src/shadow.ts', 'import type {Wrapper as Extract} from "./types/Fake";\n'
        + 'import type {Variant} from "./types/Contract";\n'
        + 'export function value(input: Extract<Variant, "detail" | "admin">) { return input; }');
    write(root, 'src/types/FakeDefault.d.ts', 'export default class Wrapper<T, Choice> { value: T | Choice }');
    write(root, 'src/shadow-default.ts', 'import type Extract from "./types/FakeDefault";\n'
        + 'import type {Variant} from "./types/Contract";\n'
        + 'export function value(input: Extract<Variant, "detail" | "admin">) { return input; }');
    write(root, 'src/shadow-namespace.ts', 'import type * as Pick from "./types/Fake";\n'
        + 'import type {Variant} from "./types/Contract";\n'
        + 'export function value(input: Pick.Wrapper<Variant, "detail" | "admin">) { return input; }');
    write(root, 'src/shadow-local.ts', [
        'import type {Variant} from "./types/Contract";',
        'export function outer() {',
        '    class Exclude<T, Choice> { value!: T | Choice; }',
        '    function value(input: Exclude<Variant, "detail" | "admin">) { return input; }',
        '    return value;',
        '}',
        'export function generic<Extract>(input: Extract<Variant, "detail" | "admin">) { return input; }',
    ].join('\n'));
    write(root, 'src/backend/modules/database/services/ExampleService.ts', [
        "import {APIError as Failure} from '../../lib/errors';",
        "import * as Problems from '../../api/problem';",
        "export {operation} from '../../../controller/packingController';",
        "const errors = require('../../lib/errors.js');",
        "type Controller = import('../../../controller/packingController');",
        "const later = import('../../api/problem');",
        "import Failure = require('../../lib/errors');",
        "const templateImport = import(`../../api/problem`);",
        "const templateRequire = require(`../../lib/errors`);",
    ].join('\n'));
    write(root, 'src/backend/controller/example.ts', [
        "import {AppDataSource as database} from '../modules/database/dataSource.js';",
        'database.getRepository(User).findOneBy({id: 1});',
        'const {manager: transactionManager} = database;',
        'const alias = transactionManager;',
        'alias.save(User, {id: 1});',
        'database.createQueryBuilder(User, "user").where("user.id = :id", {id: 1}).getOne();',
        'database.transaction(namedOperation);',
    ].join('\n'));
    write(root, 'src/backend/modules/typed-receivers.ts', [
        "import type {EntityManager as Manager, Repository as Records, QueryRunner, SelectQueryBuilder} from 'typeorm';",
        'type CurrentManager = Manager;',
        'export function managerRead(manager: CurrentManager) { const alias = manager; return alias.find(User); }',
        'export function repositoryWrite(records: Records<User>) { return records.save({id: 1}); }',
        'export function runnerRead(runner: QueryRunner) { return runner.manager.query("SELECT id FROM users"); }',
        'export function builderRead(builder: SelectQueryBuilder<User>) { return builder.getMany(); }',
        'export function picked(manager: Pick<Manager, "save">) { return manager.save(User, {}); }',
        'export function ordinary(manager: {find(value: string): string}) { return manager.find("local"); }',
        'export const input = request.query;',
        'export const local = model.save();',
    ].join('\n'));
    write(root, 'src/backend/modules/namespace-receivers.ts', [
        "import * as ORM from 'typeorm';",
        "import * as database from './database/dataSource';",
        "const {EntityManager: Manager} = require('typeorm');",
        'const manager = new Manager(database.AppDataSource); manager.delete(User, 1);',
        'database.AppDataSource.getRepository(User).delete(1);',
        'new ORM.DataSource(options);',
        'class Record extends ORM.BaseEntity {}',
        'Record.find();',
    ].join('\n'));
    write(root, 'src/backend/modules/shadowed-receivers.ts', [
        "import type {EntityManager} from 'typeorm';",
        'type Pick<T, Key> = {save(value: unknown): unknown};',
        'interface Readonly<T> {query(value: string): unknown}',
        'export function local(value: Pick<EntityManager, "save">) { return value.save({}); }',
        'export function other(value: Readonly<EntityManager>) { return value.query("ordinary text"); }',
    ].join('\n'));
    write(root, 'src/backend/modules/feature.ts', [
        "import {AppDataSource as database} from './database/dataSource';",
        "import type {EntityManager} from 'typeorm';",
        'database.sql`SELECT id FROM users WHERE id = ${1}`;',
        'export function read(manager: EntityManager) { return manager.sql`SELECT id FROM users`; }',
        'ordinary.sql`SELECT id FROM users`;',
        'const sql = ordinary.sql; sql`ordinary prose`;',
    ].join('\n'));
    const database = JSON.parse(policy).runtimeDatabaseAccess;
    write(root, 'src/backend/modules/feature/migration-helper.ts',
        "import type {QueryRunner} from 'typeorm';\nexport function read(runner: QueryRunner) { return runner.query('SELECT id FROM users'); }");
    write(root, database.dataSourceFile, [
        "import {DataSource} from 'typeorm';", 'export const AppDataSource = new DataSource(options);',
        'AppDataSource.initialize();', 'AppDataSource.getRepository(User).find();',
    ].join('\n'));
    write(root, 'src/example.ts',
        'export const operation = (rows: number[]) => rows.map(row => { return [row].map(value => { if (value) { return value; } return 0; }); });');
    write(root, 'src/accessors.ts', 'export class Draft { get value() { if (true) { return 1; } }\n'
        + 'set value(next: number) { if (next) { console.log(next); } } }');
    write(root, 'src/types/server/express.d.ts', [
        "import type {Session as ServerSession} from 'express-session';",
        'declare module "express-serve-static-core" { interface Request {',
        '    actor?: {profileId: string};',
        '    secondSession?: Request["session"];',
        '    another?: ServerSession | undefined;',
        '} }',
    ].join('\n'));
    write(root, 'src/session.ts', [
        '/** Exercise explicit Session bindings without executing them. */',
        'export function replace(req: Request, typed: Request["session"]) {',
        '',
        '    // Local aliases must not hide a second save lifecycle.',
        '    const alias = req.session;',
        '    const next = alias;',
        '    typed.save = replacement;',
        '    next["save"] = replacement;',
        '    Object.defineProperty(alias, "save", {value: replacement});',
        '    Reflect.defineProperty(typed, "save", {value: replacement});',
        '    Object.defineProperties(next, {save: {value: replacement}});',
        '    Object.assign(typed, {save: replacement});',
        '}',
    ].join('\n'));
    write(root, 'src/text.ts', 'export function text(value: boolean) { if (value) {\n'
        + 'return `${value}\n// this is displayed text\n/* also text */`; } return ""; }');
    write(root, 'src/inline.ts',
        'export function operation(value: string) { if (value) { return `${value} // not a comment`; } return ""; }');
    write(root, 'src/Example.vue', '<script lang="ts">\nfunction ordinary(value: boolean) { if (value) { return 1; } }\n</script>\n'
        + '<script setup lang="ts">\nfunction setup(value: boolean) { if (value) { return 2; } }\n</script>\n<template><p>Fixture</p></template>');

    const result = run(root);
    assert.equal(result.status, 1, result.stderr);

    // Literal diagnostic locations remain independent per fixture path. Repeated
    // same-line findings preserve distinct syntax nodes; no class can hide another.
    const expected = [
        ['declaration-files', 'src/types/Contract.ts', [1]],
        ['declaration-files', 'src/types/Reference.js', [1]],
        ['declaration-placement', 'src/types/Contract.ts', [1]],
        ['declaration-placement', 'tests/Hidden.d.ts', [1]],
        ['declaration-placement', 'src/module.ts', [1]],
        ['declaration-placement', 'src/Component.vue', [2]],
        ['declaration-placement', 'tests/fixture.spec.ts', [1]],
        ['declaration-placement', 'scripts/tool.ts', [1]],
        ['declaration-placement', 'scripts/mapped.ts', [1]],
        ['declaration-placement', 'src/literal.ts', [1, 1]],
        ['declaration-placement', 'src/mixed.ts', [2, 3, 4, 5, 6, 7, 8, 9, 10]],
        ['declaration-placement', 'src/View.vue', [2]],
        ['declaration-placement', 'src/callbacks.ts', [1, 1, 1]],
        ['declaration-placement', 'src/CallableView.vue', [2]],
        ['declaration-placement', 'tests/fixture.cts', [1]],
        ['declaration-placement', 'src/shadow.ts', [3]],
        ['declaration-placement', 'src/shadow-default.ts', [3]],
        ['declaration-placement', 'src/shadow-namespace.ts', [3]],
        ['declaration-placement', 'src/shadow-local.ts', [4, 7]],
        ['declaration-placement', 'src/backend/modules/database/services/ExampleService.ts', [5]],
        ['pure-dbal', 'src/backend/modules/database/services/ExampleService.ts', [1, 2, 3, 4, 5, 6, 7, 8, 9]],
        ['runtime-dbal-owner', 'src/backend/controller/example.ts', [2, 5, 6, 7]],
        ['runtime-dbal-owner', 'src/backend/modules/typed-receivers.ts', [3, 4, 5, 6, 7]],
        ['declaration-placement', 'src/backend/modules/typed-receivers.ts', [2, 8]],
        ['runtime-dbal-owner', 'src/backend/modules/namespace-receivers.ts', [4, 5, 6, 8]],
        ['declaration-placement', 'src/backend/modules/shadowed-receivers.ts', [2, 3]],
        ['runtime-dbal-owner', 'src/backend/modules/feature.ts', [3, 4]],
        ['runtime-dbal-owner', 'src/backend/modules/feature/migration-helper.ts', [2]],
        ['runtime-dbal-owner', database.dataSourceFile, [4]],
        ['nontrivial-comments', 'src/example.ts', [1, 1]],
        ['nested-anonymous-operation', 'src/example.ts', [1]],
        ['nontrivial-comments', 'src/accessors.ts', [1, 2]],
        ['nontrivial-comments', 'src/shadow-local.ts', [2]],
        ['request-session-owner', 'src/types/server/express.d.ts', [4, 5]],
        ['session-lifecycle-owner', 'src/session.ts', [7, 8, 9, 10, 11, 12]],
        ['nontrivial-comments', 'src/text.ts', [1]],
        ['nontrivial-comments', 'src/inline.ts', [1]],
        ['nontrivial-comments', 'src/Example.vue', [2, 5]],
        ['emitted-javascript-sibling', 'config.js', [1]],
        ['emitted-javascript-sibling', 'scripts/tool.cjs', [1]],
        ['emitted-javascript-sibling', 'src/value.js', [1]],
        ['emitted-javascript-sibling', 'tests/fixture.mjs', [1]],
    ];
    for (const [rule, file, lines] of expected) {
        assert.deepEqual(result.report.errors.filter(error => error.rule === rule && error.file === file)
            .map(error => error.line), lines, `${file} / ${rule}`);
    }
    assert.deepEqual(result.report.errors.map(error => [error.rule, error.file, error.line, error.snapshot ?? 'worktree']).sort(),
        expected.flatMap(([rule, file, lines]) => lines.map(line => [rule, file, line, 'worktree'])).sort());
    assert.equal(result.report.checkedRuntimeDatabaseSources, 7);
    assert.equal(result.report.checkedServiceSources, 1);
    assert.equal(result.report.reviewedOperations, 9);
    assert.match(result.report.runtimeDatabaseLimitations.join(' '), /not whole-program proof/u);
});

/**
 * Commit an owned baseline, exercise comment removal/global ORM checks, then stage all rule witnesses and restore current files.
 * Require index-tagged findings at exact locations with untouched worktree bytes, including Unicode and assigned-function ownership.
 */
test('finds exact staged declaration, ORM and Session violations after restoring every worktree file', t => {
    const root = fixture(t);
    const unicode = 'src/überprüfung.ts';
    const service = 'src/backend/modules/database/services/ExampleService.ts';
    const original = new Map([
        ['src/interval.ts', 'export const interval = 1000;\n'],
        ['scripts/tool.ts', 'export const name = "fixture";\n'],
        ['src/backend/modules/feature.ts', 'export const value = 1;\n'],
        ['src/types/server/express.d.ts', 'declare module "express" { interface Request { actor?: {id: string} } }'],
        ['src/owned.ts', 'export const owned = true;'],
        [unicode, '/** Preserve one path. */\nexport function action(value: boolean) { if (value) { return 1; } }\n'],
        ['src/assigned.ts', '/** Preserve one path. */\n\nexport const action =\n'
            + '    (value: boolean) => { if (value) { return 1; } return 0; };\n'],
        ['src/legacy.ts', 'export function legacy(value: boolean) { if (value) { return 1; } }\n'],
        [service, 'export const persisted = 1;\n'],
    ]);
    for (const [file, text] of original) write(root, file, text);
    execFileSync('git', ['add', '.'], {cwd: root});
    execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
        '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'Synthetic multi-rule baseline'], {cwd: root});

    // Default changed-source review ignores the untouched legacy operation.
    // Exercise declaration/assigned-function comment removal on this same Git
    // baseline; the Unicode path also checks Git's quoted filename handling.
    assert.equal(run(root, []).status, 0);
    write(root, unicode, original.get(unicode).split('\n').slice(1).join('\n'));
    write(root, 'src/assigned.ts', '\nexport const action =\n'
        + '    (value: boolean) => { if (value) { return 1; } return 0; };\n');
    const removed = run(root, []);
    assert.equal(removed.status, 1);
    assert.deepEqual(removed.report.errors.map(error => error.file).sort(), ['src/assigned.ts', unicode].sort());
    assert.equal(removed.report.reviewedOperations, 2);
    write(root, unicode, original.get(unicode));
    write(root, 'src/assigned.ts', original.get('src/assigned.ts'));

    // ORM ownership is global before staging, despite the narrow readability selection.
    const orm = 'src/backend/modules/feature.ts';
    write(root, orm, "import {AppDataSource} from './database/dataSource';\nAppDataSource.query('SELECT id FROM users');\n");
    const worktree = run(root, ['--file', 'src/owned.ts']);
    assert.equal(worktree.status, 1);
    assert.deepEqual(worktree.report.errors.map(error => [error.file, error.rule]), [[orm, 'runtime-dbal-owner']]);

    write(root, 'src/interval.ts', 'export const interval: number | false = 1000;\n');
    write(root, 'scripts/tool.ts', 'const hidden: new () => object = undefined!;\n' + original.get('scripts/tool.ts'));
    write(root, 'src/types/server/express.d.ts', 'declare module "express" { interface Request { extra?: Request["session"] } }');
    write(root, 'src/owned.ts', 'req.sessionStore.createSession(req, stored);');
    write(root, unicode, original.get(unicode).split('\n').slice(1).join('\n'));
    write(root, service, "import * as Errors from '../../lib/errors';\nexport const persisted = 1;\n");
    execFileSync('git', ['add', ...original.keys()], {cwd: root});
    for (const [file, text] of original) write(root, file, text);

    // One real index contains every rule witness, while the entire worktree is restored.
    const result = run(root, ['--file', unicode]);
    assert.equal(result.status, 1, result.stderr);
    assert.deepEqual(result.report.errors.map(error => [error.file, error.rule, error.snapshot]).sort(), [
        ['src/interval.ts', 'declaration-placement', 'index'],
        ['scripts/tool.ts', 'declaration-placement', 'index'],
        [orm, 'runtime-dbal-owner', 'index'],
        ['src/types/server/express.d.ts', 'request-session-owner', 'index'],
        ['src/owned.ts', 'session-lifecycle-owner', 'index'],
        [unicode, 'nontrivial-comments', 'index'],
        [service, 'pure-dbal', 'index'],
    ].sort());
    assert.equal(result.report.staged.checkedSources, 6);
    assert.ok(result.report.errors.every(error => error.snapshot === 'index'));
    for (const [file, text] of original) assert.equal(fs.readFileSync(path.join(root, file), 'utf8'), text, file);
});

/**
 * Select one readability owner while introducing independent global declaration, DBAL and Session violations elsewhere.
 * Require explicit scope and unavailable-path rejection without letting scoped comments suppress repository-wide ownership rules.
 */
test('a scoped review remains explicit and cannot skip global declaration/DBAL boundaries', t => {
    const root = fixture(t);
    write(root, 'src/owned.ts', '/** Keep the supplied value. */ export function owned(value: boolean) { if (value) { return 1; } }');
    write(root, 'src/untouched.ts', 'export function old(value: boolean) { if (value) { return 1; } }');
    const args = ['--all', '--file', 'src/owned.ts'];
    const selected = run(root, args);
    assert.equal(selected.status, 0);
    assert.deepEqual(selected.report.readabilityScope, ['src/owned.ts']);
    assert.equal(run(root, ['--all', '--file', 'src/missing.ts']).status, 2);
    assert.equal(run(root, ['--all', '--file', 'src/../untouched.ts']).status, 2);
    write(root, 'src/types/Invalid.ts', 'export type Invalid = string');
    write(root, 'src/backend/modules/database/services/OutsideService.ts', "import * as Errors from '../../lib/errors';");
    write(root, 'src/other.ts', 'store["createSession"](request, stored);');
    write(root, 'src/types/server/express.d.ts',
        'declare module "express" { interface Request { extra?: Request["session"] } }');
    const blocked = run(root, args);
    assert.equal(blocked.status, 1);
    assert.deepEqual(new Set(blocked.report.errors.map(error => error.rule)),
        new Set(['declaration-files', 'declaration-placement', 'pure-dbal', 'request-session-owner', 'session-lifecycle-owner']));
});

/**
 * Remove or corrupt each required config inventory/exact exception in turn.
 * Require tool failure before an empty or malformed ownership rule could produce a misleading clean source report.
 */
test('rejects configurations that would silently disable policy boundaries', t => {
    const root = fixture(t);
    const original = JSON.parse(policy);
    const invalid = [
        {...original, declarationDirectory: undefined},
        {...original, sourceExtensions: []},
        {...original, requestOwnerDirectories: ['src/../controller']},
        {...original, classFamilyOwners: undefined},
        {...original, classFamilyOwners: {'src/../outside.ts': 'errors'}},
        {...original, classFamilyOwners: {'src/family.ts': 'arbitrary'}},
        {...original, manualReview: []},
        {...original, sessionStagingOwner: undefined},
        {...original, sessionStagingOwner: {file: 'src/backend/modules/', operation: '*'}},
        {...original, sessionStagingOwner: {...original.sessionStagingOwner, directory: 'src/'}},
        {...original, runtimeDatabaseAccess: undefined},
        {...original, runtimeDatabaseAccess: {...original.runtimeDatabaseAccess, directory: 'src/backend/modules'}},
        {...original, runtimeDatabaseAccess: {...original.runtimeDatabaseAccess, migrationDirectories: []}},
        {...original, runtimeDatabaseAccess: {...original.runtimeDatabaseAccess, migrationHelperFiles: ['src/backend/modules/database/utils']}},
    ];
    for (const config of invalid) {
        write(root, 'docs/policies/development-check.json', JSON.stringify(config));
        assert.equal(run(root).status, 2);
    }
});

/**
 * Place synthetic construction/save staging at its configured top-level owner, then vary operation and file identity.
 * Require only the exact existing exception to pass; neighboring helpers/routes retain both lifecycle findings.
 */
test('keeps isolated Session construction and save deferral with the exact existing identity operation', t => {
    const root = fixture(t);
    const owner = JSON.parse(policy).sessionStagingOwner;
    const accepted = '/** Stage only the owning explicit identity transaction. */\n'
        + `export function ${owner.operation}(req: Request, stored: unknown) {\n`
        + '\n    // Keep rollback state separate until the controller commits.\n'
        + '    const staging = {sessionID: req.sessionID, sessionStore: req.sessionStore};\n'
        + '    req.sessionStore.createSession(staging, stored);\n'
        + '    const staged = staging.session;\n'
        + '    Object.defineProperty(staged, "save", {value: function acknowledge() { return staged; }});\n'
        + '    return staged;\n}';
    write(root, owner.file, accepted);
    assert.equal(run(root).status, 0);

    // Sharing its file does not give an ordinary admission helper that exception.
    write(root, owner.file, accepted.replace(owner.operation, 'admitSession'));
    const rejected = run(root);
    assert.equal(rejected.status, 1);
    assert.equal(rejected.report.errors.filter(error => error.rule === 'session-lifecycle-owner').length, 2);
    write(root, owner.file, accepted);
    write(root, 'src/backend/routes/example.ts', accepted);
    assert.equal(run(root).report.errors.filter(error => error.rule === 'session-lifecycle-owner').length, 2);
});

/**
 * Construct synthetic ordered explanation/question text with the supplied visible request identifier.
 * The text exercises formatting, links and simultaneous-request separation only; its apparent approval wording is fixture
 * data and conveys no actual maintainer authorization for repository work.
 */
function approvalRequest(id = 'R1') {
    return `**${id} — Bounded fixture decision**\n\n`
        + '**Reason:** A visitor encounters the recorded behavior.\n'
        + '**What is to be changed:** Change this one named outcome for that visitor.\n'
        + '**How it is to be changed:** The existing owner supplies the bounded result.\n'
        + '**Implications:** The visitor sees the stated compatibility consequence.\n'
        + '**Prior decisions and requirements:** This resolves the identified design conflict.\n'
        + '**History:** The old choice and new finding are distinguished.\n\n'
        + `Do you approve ${id}, this bounded decision? `
        + '[Required approval rule](docs/policies/DEVELOPMENT_POLICY.md#required-change-explanation-2026-10-13)\n';
}

/**
 * Submit synthetic single/multiple explanations plus supported Markdown label spellings to public preflight.
 * Require structural acceptance with explicit no-approval/channel-proof limitations rather than treating the fixture question as authority.
 */
test('approval preflight reads policy labels and accepts clear single and distinct multiple request structures', t => {
    const root = fixture(t, false);
    const file = 'request.txt';
    const args = ['--approval-request', path.join(root, file)];
    write(root, file, approvalRequest());
    const single = run(root, args);
    assert.equal(single.status, 0);
    assert.equal(single.report.mode, 'approval-request');
    assert.equal(single.report.checkedRequests, 1);
    assert.match(single.report.limitations.join(' '), /cannot establish.*approval/u);
    assert.match(single.report.limitations.join(' '), /every outstanding question.*final answer.*cannot verify conversation channels/u);
    write(root, file, approvalRequest() + '\n' + approvalRequest('R2'));
    assert.equal(run(root, args).status, 0);

    // Ordinary Markdown/plain label variants use the same authoritative words.
    write(root, file, approvalRequest().replaceAll(/\*\*([^*]+):\*\*/gu, '**$1**:'));
    assert.equal(run(root, args).status, 0);
    write(root, file, approvalRequest().replaceAll('**', ''));
    assert.equal(run(root, args).status, 0);
});

/**
 * Reuse explanation-label words in later policy headings while varying the actual authoritative section.
 * Require later text neither expands nor rescues its six fields, and malformed governing structure makes preflight unavailable.
 */
test('approval preflight isolates authoritative fields from later policy sections', t => {
    const root = fixture(t, false);
    const file = 'request.txt';
    const args = ['--approval-request', path.join(root, file)];
    const valid = approvalRequest();
    const explanation = [
        '### Required change explanation (2026-10-13)',
        '- **Reason:** Describe the observed problem.',
        '- **What is to be changed:** Define the requested outcome.',
        '- **How it is to be changed:** Identify its existing owner.',
        '- **Implications:** Explain the consequences.',
        '- **Prior decisions and requirements:** Identify the governing choices.',
        '#### Supporting explanation',
        'This deeper heading remains part of the required explanation.',
        '- **History:** Distinguish prior approval from this finding.',
        '',
    ].join('\n');

    // A separate policy section may reuse field words or introduce new labels;
    // none can add to, replace or rescue this section's required six fields.
    const later = '\n- **Reason:** An unrelated decision.\n- **Another label:** Its own scope.\n- **History:** Separate history.\n';
    for (const heading of ['#', '##', '###']) {
        write(root, 'docs/policies/DEVELOPMENT_POLICY.md', `${explanation}\n${heading} Later decisions${later}\n## Implementation principles\n`);
        write(root, file, valid);
        assert.equal(run(root, args).status, 0);
        for (const invalid of [valid.replace(/^\*\*History:.*\n/mu, ''),
        valid.replace('**What is to be changed:**', '**Scope:**')]) {
            write(root, file, invalid);
            assert.equal(run(root, args).status, 1);
        }
    }

    // Broken authoritative content still makes preflight unavailable, even if
    // later sections contain labels that could otherwise conceal the omission.
    write(root, file, valid);
    for (const invalid of [explanation.replace(/^- \*\*History:.*\n/mu, ''),
    explanation.replace('- **Reason:**', '- **Rationale:**'),
    explanation.replace('### Required change explanation (2026-10-13)', '### Other explanation')]) {
        write(root, 'docs/policies/DEVELOPMENT_POLICY.md', `${invalid}\n### Later decisions${later}\n## Implementation principles\n`);
        const result = run(root, args);
        assert.equal(result.status, 2);
        assert.match(result.stderr, /Cannot identify the six authoritative approval labels/u);
    }
});

/**
 * Remove or corrupt one required explanation/question/link component per fixture variant.
 * Require only approval-format findings and an unsuccessful structural verdict without inspecting application behavior.
 */
test('approval preflight rejects omissions, order changes, empty fields and missing question or rule link', t => {
    const root = fixture(t, false);
    const file = 'request.txt';
    const args = ['--approval-request', path.join(root, file)];
    const valid = approvalRequest();
    const invalid = [
        'May I keep bootstrap initialization?',
        valid.replace(/^\*\*Implications:.*\n/mu, ''),
        valid.replace('**What is to be changed:**', '**How it is to be changed:**'),
        valid.replace('**Reason:** A visitor encounters the recorded behavior.', '**Reason:**'),
        valid.replace('**History:** The old choice and new finding are distinguished.', '**History:**'),
        valid.replace(/Do you approve[^\n]+/u, ''),
        valid.replace(/\[Required approval rule\]\([^\)]+\)/u, ''),
    ];
    for (const text of invalid) {
        write(root, file, text);
        const result = run(root, args);
        assert.equal(result.status, 1);
        assert.ok(result.report.errors.every(error => error.rule === 'approval-request-format'));
    }
});

/**
 * Combine requests with duplicate/case-aliased/missing identities or questions omitting their own identifier.
 * Require rejection so neighboring explanation text cannot satisfy another independent decision's presentation requirements.
 */
test('simultaneous approval requests need distinct identifiers repeated in their own questions', t => {
    const root = fixture(t, false);
    const file = 'request.txt';
    const args = ['--approval-request', path.join(root, file)];
    const invalid = [
        approvalRequest() + '\n' + approvalRequest(),
        approvalRequest() + '\n' + approvalRequest('r1'),
        approvalRequest() + '\n' + approvalRequest('R2').replace('Do you approve R2,', 'Do you approve this,'),
        approvalRequest() + '\n' + approvalRequest('R2').replace('**R2 — Bounded fixture decision**\n', ''),
    ];
    for (const text of invalid) {
        write(root, file, text);
        assert.equal(run(root, args).status, 1);
    }
});

/**
 * Keep an unrelated source violation while checking a valid standalone request, then mix modes or remove/corrupt request bytes.
 * Require independent structural acceptance and explicit unavailable-input failures without silently entering source-review mode.
 */
test('approval preflight is independent of source checks and rejects mixed or unavailable inputs', t => {
    const root = fixture(t, false);
    const file = 'request.txt';
    const args = ['--approval-request', path.join(root, file)];
    write(root, file, approvalRequest());
    write(root, 'src/types/Invalid.ts', 'export const invalid = true;');
    assert.equal(run(root, args).status, 0);
    assert.equal(run(root, [...args, '--all']).status, 2);
    assert.equal(run(root, ['--approval-request', path.join(root, 'absent.txt')]).status, 2);
    fs.writeFileSync(path.join(root, file), Buffer.from([0xc3, 0x28]));
    assert.equal(run(root, args).status, 2);
});

/**
 * Submit an ignore-style unknown flag, invalid source syntax and a missing policy configuration.
 * Require unavailable-tool status rather than reduced inspection scope or a clean report.
 */
test('fails closed for unsupported options, unavailable configuration and malformed source', t => {
    const root = fixture(t);
    assert.equal(run(root, ['--ignore-findings']).status, 2);
    write(root, 'src/example.ts', 'export function broken( {');
    assert.equal(run(root).status, 2);
    fs.unlinkSync(path.join(root, 'docs/policies/development-check.json'));
    assert.equal(run(root).status, 2);
});

/**
 * Create real spacing/owner/opaque-reference violations alongside comment-like string/template controls.
 * Require exact observable findings while literal data, inline trivia and continued prose blocks remain unaffected.
 */
test('layout checks actual comments and class owners while ignoring strings and template content', t => {
    const root = fixture(t);

    // Each bad source violates a distinct observable rule; ordinary literal data is a control.
    write(root, 'src/bad-comments.ts', 'export const before = 1;\n// Explain the next operation.\nexport const after = 2;');
    write(root, 'src/bad-carriage-return.ts', 'export const before = 1;\r// Explain the next operation.\rexport const after = 2;');
    write(root, 'src/bad-owner.ts', 'export class First {}\nexport class Second {}');
    write(root, 'scripts/bad-reference.mjs', '// Implements C51.\nexport const value = 1;');
    write(root, 'src/literal-control.ts', [
        'export const text = `// Implements C51.',
        'class First {}',
        'class Second {}`;',
        '/** Inline block trivia may precede an ordinary statement. */ export const inline = 1;',
        '',
        '// One full-line explanation can continue',
        '// on a second adjacent prose line.',
        'export const after = 2;',
    ].join('\n'));
    const result = run(root);
    assert.equal(result.status, 1, result.stderr);
    assert.deepEqual(result.report.errors.map(error => error.rule).sort(),
        ['comment-block-spacing', 'comment-block-spacing', 'implementation-owner', 'opaque-requirement-reference'].sort());
    assert.equal(result.report.errors.some(error => error.file === 'src/literal-control.ts'), false);
});

/**
 * Use actual configured metadata/error owners as positive controls, then add mixed operations, effects, shadowed globals and cycles.
 * Require a separate ownership finding for every rejected source, including computed/initialized metadata and arbitrary same-named owners.
 */
test('dedicated class families accept mundane declarations and reject mixed, substantial or unowned implementations', t => {
    const root = fixture(t);
    const config = JSON.parse(policy);

    // Extra synthetic destinations verify that explicit ownership alone cannot waive declaration shape.
    config.classFamilyOwners['src/metadata-mixed.ts'] = 'metadata';
    config.classFamilyOwners['src/metadata-static.ts'] = 'metadata';
    write(root, 'docs/policies/development-check.json', JSON.stringify(config));

    // These controls use actual configured owners and retain separate native inheritance targets.
    write(root, 'src/backend/modules/database/entities/abstract/tracking.ts', [
        'export abstract class Tracked { createdAt!: Date; }',
        'export abstract class Identified extends Tracked { id!: string; }',
    ].join('\n'));
    write(root, 'src/backend/modules/lib/errors.ts', [
        'export class RequestError extends Error {',
        '    constructor(message: string) { super(message); this.name = "RequestError"; }',
        '}',
        'export class UploadError extends RequestError {}',
    ].join('\n'));

    // A family destination alone does not admit unrelated functions, methods or constructor effects.
    const rejected = [
        ['src/backend/modules/permissions/errors.ts',
            'export class First extends Error {}\nexport class Second extends Error {}\nexport function unrelated() { return 1; }'],
        ['src/backend/modules/database/errors.ts',
            'export class First extends Error { save() { return 1; } }\nexport class Second extends Error {}'],
        ['src/frontend/app/transport/errors.ts',
            'export class First extends Error { constructor() { super("failure"); persist(); } }\nexport class Second extends Error {}'],
        ['src/backend/modules/database/entities/abstract/resources.ts',
            'export abstract class First { field = persist(); }\nexport abstract class Second {}'],
        ['src/backend/modules/help/errors.ts',
            'import {Error} from "custom-errors";\nexport class First extends Error {}\nexport class Second extends Error {}'],
        ['src/backend/modules/activity/recommendations/errors.ts',
            'export class First extends Second {}\nexport class Second extends First {}'],
        ['src/frontend/features/activity/recommendations/errors.ts',
            'export class First extends Error { constructor(Date: unknown) { super("failure"); Date.now(); } }\nexport class Second extends Error {}'],
        ['src/backend/modules/database/entities/abstract/permissions.ts',
            'export abstract class First extends acquireBase() {}\nexport abstract class Second {}'],
        ['src/backend/modules/database/entities/abstract/profiles.ts',
            'export abstract class First { [install()]!: string; }\nexport abstract class Second {}'],
        ['src/metadata-mixed.ts',
            'export abstract class First {}\nexport abstract class Second {}\nexport function unrelated() { return 1; }'],
        ['src/metadata-static.ts',
            'export abstract class First { static { install(); } }\nexport abstract class Second {}'],
        ['src/arbitrary/errors.ts',
            'export class First extends Error {}\nexport class Second extends Error {}'],
    ];
    for (const [file, content] of rejected) write(root, file, content);
    const result = run(root);

    // Every rejected source must have its own ownership finding; the two valid families stay accepted.
    assert.equal(result.status, 1, result.stderr);
    assert.deepEqual(result.report.errors.map(error => [error.file, error.rule]).sort(),
        rejected.map(([file]) => [file, 'implementation-owner']).sort());
});
