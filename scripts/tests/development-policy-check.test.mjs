/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy at http://www.apache.org/licenses/LICENSE-2.0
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

/** Each fixture owns a disposable tree; source-inventory cases also initialize Git. */
function fixture(t, initializeGit = true) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'surveyor-development-policy-'));
    t.after(function removeFixture() {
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

/** Write only explicitly named synthetic production sources into the owned fixture. */
function write(root, file, content) {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.writeFileSync(target, content);
}

/** Exercise actual CLI status and structured findings, including unavailable prerequisites. */
function run(root, args = ['--all']) {
    const result = spawnSync(process.execPath, [script, '--root', root, '--json', ...args],
        {encoding: 'utf8', timeout: 20_000});
    assert.ifError(result.error);
    assert.equal(result.signal, null);
    return {...result, report: result.stdout.trim() ? JSON.parse(result.stdout) : undefined};
}

test('accepts declaration contracts and documented DBAL/short named selectors', t => {
    const root = fixture(t);
    write(root, 'src/types/Contract.d.ts', 'export interface Contract { id: string }');
    write(root, 'src/backend/modules/database/services/ExampleService.ts',
        '/** Query data only; the caller owns validation. */\nexport function lookup(rows: string[]) { for (const row of rows) { return row; } }');
    write(root, 'src/example.ts', 'export const names = (rows: string[]) => rows.map(row => row.trim());');
    const result = run(root);
    assert.equal(result.status, 0);
    assert.equal(result.report.errors.length, 0);
    assert.ok(result.report.manualReview.length > 0);
    assert.match(result.report.manualReview.join(' '), /every maintainer question.*final answer.*outstanding requests.*in full/u);
});

/** The broad phase starts at actual execution, independently of how old its prepared plan is. */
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

/** Exercise the public admission CLI against one owned JSON input. */
function admitVerification(root, value) {
    write(root, 'verification.json', JSON.stringify(value));
    return run(root, ['--verification-plan', path.join(root, 'verification.json')]);
}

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

test('focused repair admission retains three actual tries without charging broad discovery or resetting on source edits', t => {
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
        // A source edit cannot turn the caller's next actual invocation back into its first attempt.
        write(root, 'src/owner.ts', 'export const version = ' + attempt + ';');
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

test('rejects executable files in src/types', t => {
    const root = fixture(t);
    write(root, 'src/types/Contract.ts', 'export interface Contract { id: string }');
    const result = run(root);
    assert.equal(result.status, 1);
    assert.ok(result.report.errors.some(error => error.rule === 'declaration-files'));
});

test('rejects type-only contracts outside declaration owners across source, Vue, tests and tooling', t => {
    const root = fixture(t);
    write(root, 'src/types/Contract.d.ts', 'export interface Contract { id: string }');
    write(root, 'src/module.ts', 'type Hidden = { id: string };');
    write(root, 'src/Component.vue', '<script setup lang="ts">\nconst props = defineProps<{id: string}>();\n</script>');
    write(root, 'tests/fixture.spec.ts', 'interface Fixture { id: string }');
    write(root, 'scripts/tool.ts', 'const rows: Array<{id: string}> = [];');
    write(root, 'scripts/mapped.ts', 'const flags: {[Key in "ready"]: boolean} = {ready: true};');
    const result = run(root);
    assert.equal(result.status, 1);
    assert.deepEqual(result.report.errors.filter(error => error.rule === 'declaration-placement')
        .map(error => error.file).sort(), ['scripts/mapped.ts', 'scripts/tool.ts', 'src/Component.vue', 'src/module.ts', 'tests/fixture.spec.ts']);
});

test('keeps runtime classes and values executable while importing their declaration contracts', t => {
    const root = fixture(t);
    write(root, 'src/types/Contract.d.ts', 'export interface Contract { id: string }');
    write(root, 'src/module.ts', "import type {Contract} from './types/Contract';\n"
        + 'export class RuntimeError extends Error {}\nexport const value: Contract = {id: "value"};');
    assert.equal(run(root).status, 0);
});

test('rejects inline callable, constructor and tuple contracts without treating runtime functions as declarations', t => {
    const root = fixture(t);
    write(root, 'src/runtime.ts', 'export const value = 1;');
    // A scoped changed-source review compares against HEAD; keep the selected
    // runtime file committed while introducing violations elsewhere afterwards.
    execFileSync('git', ['add', '.'], {cwd: root});
    execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
        '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'Synthetic scoped baseline'], {cwd: root});
    write(root, 'src/callbacks.ts', 'export function consume(callback: (id: string) => number, create: new () => object, rank: readonly [number, number]) { return rank; }');
    write(root, 'src/View.vue', '<script setup lang="ts">\nconst complete = shallowRef<() => void>();\n</script>');
    write(root, 'tests/fixture.cts', 'const record: [string, number] = ["fixture", 1];');
    const result = run(root, ['--file', 'src/runtime.ts']);
    assert.equal(result.status, 1, result.stderr);
    const contracts = result.report.errors.filter(error => error.rule === 'declaration-placement');
    assert.equal(contracts.filter(error => error.file === 'src/callbacks.ts').length, 3);
    assert.equal(contracts.filter(error => error.file === 'src/View.vue').length, 1);
    assert.equal(contracts.filter(error => error.file === 'tests/fixture.cts').length, 1);
    assert.equal(contracts.length, 5);
});

test('accepts callable, constructor and tuple references while retaining runtime annotations', t => {
    const root = fixture(t);
    write(root, 'src/types/RuntimeContracts.d.ts', [
        'export type Callback = (id: string) => number;',
        'export type Constructor = new () => object;',
        'export type Rank = readonly [number, number];',
    ].join('\n'));
    write(root, 'src/runtime.ts', "import type {Callback, Constructor, Rank} from './types/RuntimeContracts';\n"
        + 'export function consume(callback: Callback, create: Constructor, rank: Rank, value: string | null) { return rank; }');
    assert.equal(run(root).status, 0);
});

test('distinguishes new literal vocabularies from selectors over an existing declaration', t => {
    const root = fixture(t);
    write(root, 'src/types/Contract.d.ts', 'export type Variant = "detail" | "admin";\nexport interface Fields { id: string; title: string }');
    write(root, 'src/valid.ts', "import type {Variant, Fields} from './types/Contract';\n"
        + 'export function use(mode: Variant, data: Pick<Fields, "id" | "title">, flag: true | false, nullable: string | null) { return mode; }');
    assert.equal(run(root).status, 0);
    write(root, 'src/invalid.ts', 'export function use(mode: "detail" | "admin") { return mode as "detail" | "admin"; }');
    const result = run(root);
    assert.equal(result.status, 1);
    assert.equal(result.report.errors.filter(error => error.rule === 'declaration-placement').length, 2);
});

test('rejects mixed literal choices and sentinels even inside generic wrappers', t => {
    const root = fixture(t);
    write(root, 'src/types/Contract.d.ts', 'export type Variant = "detail" | "admin";');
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
    const result = run(root);
    assert.equal(result.status, 1, result.stderr);
    const contracts = result.report.errors.filter(error => error.rule === 'declaration-placement');
    assert.deepEqual(contracts.filter(error => error.file === 'src/mixed.ts').map(error => error.line), [2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.deepEqual(contracts.filter(error => error.file === 'src/View.vue').map(error => error.line), [2]);
    assert.deepEqual(contracts.filter(error => error.file === 'src/shadow.ts').map(error => error.line), [3]);
    assert.deepEqual(contracts.filter(error => error.file === 'src/shadow-default.ts').map(error => error.line), [3]);
    assert.deepEqual(contracts.filter(error => error.file === 'src/shadow-namespace.ts').map(error => error.line), [3]);
    assert.deepEqual(contracts.filter(error => error.file === 'src/shadow-local.ts').map(error => error.line), [4, 7]);
    assert.equal(contracts.length, 15);
});

test('accepts named nullable vocabularies, primitive boolean compositions and actual selectors', t => {
    const root = fixture(t);
    write(root, 'src/types/Contract.d.ts', 'export type Variant = "detail" | "admin";\nexport interface Fields { id: string; title: string }');
    write(root, 'src/types/UtilTypes.d.ts', 'export type WithRequired<T, K extends keyof T> = T & { [P in K]-?: T[P] };');
    write(root, 'src/references.ts', [
        "import type {Variant, Fields} from './types/Contract';",
        "import type {WithRequired, WithRequired as RequiredFields} from './types/UtilTypes';",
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
    const result = run(root);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.report.errors, []);
});

test('finds a staged mixed sentinel after its worktree source is restored', t => {
    const root = fixture(t);
    const file = 'src/interval.ts';
    const original = 'export const interval = 1000;\n';
    write(root, file, original);
    execFileSync('git', ['add', '.'], {cwd: root});
    execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
        '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'Synthetic mixed sentinel baseline'], {cwd: root});
    write(root, file, 'export const interval: number | false = 1000;\n');
    execFileSync('git', ['add', file], {cwd: root});
    write(root, file, original);
    const result = run(root);
    assert.equal(result.status, 1, result.stderr);
    assert.deepEqual(result.report.errors.map(error => ({file: error.file, line: error.line, rule: error.rule, snapshot: error.snapshot})),
        [{file, line: 1, rule: 'declaration-placement', snapshot: 'index'}]);
});

test('rejects a declaration file placed outside its src/types owner', t => {
    const root = fixture(t);
    write(root, 'tests/Hidden.d.ts', 'export interface Hidden { id: string }');
    const result = run(root);
    assert.equal(result.status, 1);
    assert.equal(result.report.errors[0].rule, 'declaration-placement');
    assert.equal(result.report.errors[0].file, 'tests/Hidden.d.ts');
});

test('rejects a staged tooling contract even after its worktree content is restored', t => {
    const root = fixture(t);
    const file = 'scripts/tool.ts';
    const original = 'export const name = "fixture";\n';
    write(root, file, original);
    execFileSync('git', ['add', '.'], {cwd: root});
    execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
        '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'Synthetic declaration baseline'], {cwd: root});
    write(root, file, 'const hidden: new () => object = undefined!;\n' + original);
    execFileSync('git', ['add', file], {cwd: root});
    write(root, file, original);
    const result = run(root, []);
    assert.equal(result.status, 1);
    assert.deepEqual(result.report.errors.map(error => ({file: error.file, rule: error.rule, snapshot: error.snapshot})),
        [{file, rule: 'declaration-placement', snapshot: 'index'}]);
});

test('recognizes aliased, namespace, re-export and dynamic request dependencies in DBAL', t => {
    const root = fixture(t);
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
    const result = run(root);
    assert.equal(result.status, 1);
    assert.equal(result.report.errors.filter(error => error.rule === 'pure-dbal').length, 9);
});

test('does not treat error names in comments, strings or shared type contracts as DBAL imports', t => {
    const root = fixture(t);
    write(root, 'src/backend/modules/database/services/ExampleService.ts',
        "import type {Contract} from '../../../types/Contract';\n// APIError is a prohibited request error.\nexport const text = 'controller/APIError';");
    assert.equal(run(root).status, 0);
});

test('keeps canonical datasource repository, builder and transaction operations inside Services', t => {
    const root = fixture(t);
    const file = 'src/backend/controller/example.ts';
    write(root, file, [
        "import {AppDataSource as database} from '../modules/database/dataSource.js';",
        'database.getRepository(User).findOneBy({id: 1});',
        'const {manager: transactionManager} = database;',
        'const alias = transactionManager;',
        'alias.save(User, {id: 1});',
        'database.createQueryBuilder(User, "user").where("user.id = :id", {id: 1}).getOne();',
        'database.transaction(namedOperation);',
    ].join('\n'));
    const result = run(root);
    assert.equal(result.status, 1);
    assert.deepEqual(result.report.errors.map(error => [error.rule, error.line]),
        [2, 5, 6, 7].map(line => ['runtime-dbal-owner', line]));
    assert.equal(result.report.checkedRuntimeDatabaseSources, 1);
    assert.match(result.report.runtimeDatabaseLimitations.join(' '), /not whole-program proof/u);
});

test('recognizes typed manager, repository, runner and builder aliases without guessing receiver names', t => {
    const root = fixture(t);
    write(root, 'src/backend/modules/feature.ts', [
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
    const result = run(root);
    assert.equal(result.status, 1);
    assert.deepEqual(result.report.errors.filter(error => error.rule === 'runtime-dbal-owner')
        .map(error => error.line), [3, 4, 5, 6, 7]);
    // These deliberate local aliases/shapes also exercise the independent placement rule.
    assert.deepEqual(result.report.errors.filter(error => error.rule === 'declaration-placement')
        .map(error => error.line), [2, 8]);
});

test('recognizes explicit namespace, literal require and ActiveRecord operations', t => {
    const root = fixture(t);
    write(root, 'src/backend/modules/feature.ts', [
        "import * as ORM from 'typeorm';",
        "import * as database from './database/dataSource';",
        "const {EntityManager: Manager} = require('typeorm');",
        'const manager = new Manager(database.AppDataSource); manager.delete(User, 1);',
        'database.AppDataSource.getRepository(User).delete(1);',
        'new ORM.DataSource(options);',
        'class Record extends ORM.BaseEntity {}',
        'Record.find();',
    ].join('\n'));
    const result = run(root);
    assert.equal(result.status, 1);
    assert.deepEqual(result.report.errors.map(error => error.line), [4, 5, 6, 8]);
});

test('does not infer Node loader identity from a locally shadowed require name', t => {
    const root = fixture(t);
    write(root, 'src/types/ToolContract.d.ts', 'export type ModuleLoader = (name: string) => unknown;');
    write(root, 'src/backend/modules/feature.ts', [
        "import type {ModuleLoader} from '../../types/ToolContract';",
        'export function local(require: ModuleLoader) {',
        '    const records = require("typeorm");',
        '    return records.getRepository(User).find();',
        '}',
        'function require(name: string) { return unrelated; }',
        'const source = require("typeorm"); source.getRepository(User).save({});',
    ].join('\n'));
    assert.equal(run(root).status, 0);
});

test('does not infer ORM receivers through locally shadowed generic utility names', t => {
    const root = fixture(t);
    write(root, 'src/backend/modules/feature.ts', [
        "import type {EntityManager} from 'typeorm';",
        'type Pick<T, Key> = {save(value: unknown): unknown};',
        'interface Readonly<T> {query(value: string): unknown}',
        'export function local(value: Pick<EntityManager, "save">) { return value.save({}); }',
        'export function other(value: Readonly<EntityManager>) { return value.query("ordinary text"); }',
    ].join('\n'));
    const result = run(root);
    assert.equal(result.status, 1);
    assert.equal(result.report.errors.length, 2);
    assert.ok(result.report.errors.every(error => error.rule === 'declaration-placement'));
});

test('recognizes TypeORM sql tags without treating unrelated tags or SQL contents as ownership evidence', t => {
    const root = fixture(t);
    write(root, 'src/backend/modules/feature.ts', [
        "import {AppDataSource as database} from './database/dataSource';",
        "import type {EntityManager} from 'typeorm';",
        'database.sql`SELECT id FROM users WHERE id = ${1}`;',
        'export function read(manager: EntityManager) { return manager.sql`SELECT id FROM users`; }',
        'ordinary.sql`SELECT id FROM users`;',
        'const sql = ordinary.sql; sql`ordinary prose`;',
    ].join('\n'));
    const result = run(root);
    assert.equal(result.status, 1);
    assert.deepEqual(result.report.errors.map(error => [error.rule, error.line]),
        [['runtime-dbal-owner', 3], ['runtime-dbal-owner', 4]]);
    write(root, 'src/backend/modules/database/services/ExampleService.ts',
        "import type {EntityManager} from 'typeorm';\nexport function read(manager: EntityManager) { return manager.sql`SELECT id FROM users`; }");
    write(root, 'src/backend/modules/feature.ts', 'ordinary.sql`SELECT id FROM users`;');
    assert.equal(run(root).status, 0);
});

test('allows Services, declared migration scopes, bootstrap wiring and shared type imports', t => {
    const root = fixture(t);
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
    assert.equal(run(root).status, 0);
});

test('does not give copied migration helpers or bootstrap CRUD a blanket exemption', t => {
    const root = fixture(t);
    const database = JSON.parse(policy).runtimeDatabaseAccess;
    write(root, 'src/backend/modules/feature/migration-helper.ts',
        "import type {QueryRunner} from 'typeorm';\nexport function read(runner: QueryRunner) { return runner.query('SELECT id FROM users'); }");
    write(root, database.dataSourceFile, [
        "import {DataSource} from 'typeorm';", 'export const AppDataSource = new DataSource(options);',
        'AppDataSource.initialize();', 'AppDataSource.getRepository(User).find();',
    ].join('\n'));
    const result = run(root);
    assert.equal(result.status, 1);
    assert.equal(result.report.errors.length, 2);
    assert.ok(result.report.errors.every(error => error.rule === 'runtime-dbal-owner'));
});

test('runtime ORM ownership stays global and separately checks restored staged violations', t => {
    const root = fixture(t);
    const file = 'src/backend/modules/feature.ts';
    const original = 'export const value = 1;\n';
    write(root, file, original);
    write(root, 'src/owned.ts', original);
    execFileSync('git', ['add', '.'], {cwd: root});
    execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
        '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'Synthetic runtime ORM boundary baseline'], {cwd: root});
    write(root, file, "import {AppDataSource} from './database/dataSource';\nAppDataSource.query('SELECT id FROM users');\n");
    assert.equal(run(root, ['--file', 'src/owned.ts']).report.errors[0].rule, 'runtime-dbal-owner');
    execFileSync('git', ['add', file], {cwd: root});
    write(root, file, original);
    const result = run(root, ['--file', 'src/owned.ts']);
    assert.equal(result.status, 1);
    assert.equal(result.report.errors.length, 1);
    assert.equal(result.report.errors[0].snapshot, 'index');
    assert.equal(result.report.errors[0].rule, 'runtime-dbal-owner');
});

test('reports uncommented control-flow blocks and nested complex anonymous operations', t => {
    const root = fixture(t);
    write(root, 'src/example.ts',
        'export const operation = (rows: number[]) => rows.map(row => { return [row].map(value => { if (value) { return value; } return 0; }); });');
    const result = run(root);
    assert.equal(result.status, 1);
    assert.ok(result.report.errors.some(error => error.rule === 'nontrivial-comments'));
    assert.ok(result.report.errors.some(error => error.rule === 'nested-anonymous-operation'));
});

test('template text cannot impersonate explanatory code comments', t => {
    const root = fixture(t);
    write(root, 'src/example.ts',
        'export function operation(value: string) { if (value) { return `${value} // not a comment`; } return ""; }');
    const result = run(root);
    assert.equal(result.status, 1);
    assert.equal(result.report.errors[0].rule, 'nontrivial-comments');
});

test('recognizes an explanatory comment immediately after the opening brace', t => {
    const root = fixture(t);
    write(root, 'src/example.ts',
        'export function operation(value: boolean) { /* Retain the confirmed value on this path. */ if (value) { return 1; } return 0; }');
    assert.equal(run(root).status, 0);
});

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
    const blocked = run(root, args);
    assert.equal(blocked.status, 1);
    assert.deepEqual(new Set(blocked.report.errors.map(error => error.rule)),
        new Set(['declaration-files', 'declaration-placement', 'pure-dbal']));
});

test('default mode detects a removed contract comment but preserves untouched legacy methods', t => {
    const root = fixture(t);
    write(root, 'src/owned.ts', '/** Preserve one path. */\nexport function owned(value: boolean) { if (value) { return 1; } }\n');
    write(root, 'src/legacy.ts', 'export function legacy(value: boolean) { if (value) { return 1; } }\n');
    execFileSync('git', ['add', '.'], {cwd: root});
    execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
        '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'Synthetic checker baseline'], {cwd: root});
    assert.equal(run(root, []).status, 0);

    write(root, 'src/owned.ts', 'export function owned(value: boolean) { if (value) { return 1; } }\n');
    const removed = run(root, []);
    assert.equal(removed.status, 1);
    assert.deepEqual(removed.report.errors.map(error => error.file), ['src/owned.ts']);

    // A staged violation remains visible even when the worktree has no unstaged diff.
    execFileSync('git', ['add', 'src/owned.ts'], {cwd: root});
    assert.equal(run(root, []).status, 1);
});

test('default mode includes an assigned operation contract before a multiline arrow', t => {
    const root = fixture(t);
    write(root, 'src/owned.ts', '/** Preserve one path. */\n\nexport const action =\n'
        + '    (value: boolean) => { if (value) { return 1; } return 0; };\n');
    execFileSync('git', ['add', '.'], {cwd: root});
    execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
        '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'Synthetic assigned-operation baseline'], {cwd: root});
    write(root, 'src/owned.ts', '\nexport const action =\n'
        + '    (value: boolean) => { if (value) { return 1; } return 0; };\n');
    const result = run(root, []);
    assert.equal(result.status, 1);
    assert.equal(result.report.errors[0].rule, 'nontrivial-comments');
    assert.equal(result.report.reviewedOperations, 1);
});

test('rejects configurations that would silently disable policy boundaries', t => {
    const root = fixture(t);
    const original = JSON.parse(policy);
    const invalid = [
        {...original, declarationDirectory: undefined},
        {...original, sourceExtensions: []},
        {...original, requestOwnerDirectories: ['src/../controller']},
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

test('keeps isolated Session construction and save deferral with the exact existing identity operation', t => {
    const root = fixture(t);
    const owner = JSON.parse(policy).sessionStagingOwner;
    const accepted = '/** Stage only the owning explicit identity transaction. */\n'
        + `export function ${owner.operation}(req: Request, stored: unknown) {\n`
        + '    // Keep rollback state separate until the controller commits.\n'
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

test('rejects extra Express request Session contracts without banning immutable actor data', t => {
    const root = fixture(t);
    write(root, 'src/types/express.d.ts', [
        "import type {Session as ServerSession} from 'express-session';",
        'declare module "express-serve-static-core" { interface Request {',
        '    actor?: {profileId: string};',
        '    secondSession?: Request["session"];',
        '    another?: ServerSession | undefined;',
        '} }',
    ].join('\n'));
    const result = run(root);
    assert.equal(result.status, 1);
    assert.deepEqual(result.report.errors.map(error => error.rule), ['request-session-owner', 'request-session-owner']);
    assert.deepEqual(result.report.errors.map(error => error.line), [4, 5]);
});

test('recognizes typed and assigned Session save overrides while ordinary saves remain library-owned', t => {
    const root = fixture(t);
    write(root, 'src/session.ts', [
        '/** Exercise explicit Session bindings without executing them. */',
        'export function replace(req: Request, typed: Request["session"]) {',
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
    const result = run(root);
    assert.equal(result.status, 1);
    assert.equal(result.report.errors.filter(error => error.rule === 'session-lifecycle-owner').length, 6);
    write(root, 'src/session.ts', [
        'export function save(req: Request) { req.session.save(callback); }',
        'const model = {save: initial};',
        'model.save = replacement;',
        'Object.defineProperty(model, "save", {value: replacement});',
        'const text = "store.createSession and session.save = are documentation";',
    ].join('\n'));
    assert.equal(run(root).status, 0);
});

test('session ownership is global even outside a selected readability file', t => {
    const root = fixture(t);
    write(root, 'src/owned.ts', 'export const owned = true;');
    write(root, 'src/other.ts', 'store["createSession"](request, stored);');
    write(root, 'src/types/express.d.ts',
        'declare module "express" { interface Request { extra?: Request["session"] } }');
    const result = run(root, ['--all', '--file', 'src/owned.ts']);
    assert.equal(result.status, 1);
    assert.deepEqual(new Set(result.report.errors.map(error => error.rule)), new Set(['request-session-owner', 'session-lifecycle-owner']));
});

test('staged session ownership violations remain visible after the worktree is restored', t => {
    const root = fixture(t);
    const contract = 'src/types/express.d.ts';
    const operation = 'src/owned.ts';
    const originalContract = 'declare module "express" { interface Request { actor?: {id: string} } }';
    const originalOperation = 'export const owned = true;';
    write(root, contract, originalContract);
    write(root, operation, originalOperation);
    execFileSync('git', ['add', '.'], {cwd: root});
    execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
        '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'Synthetic single Session baseline'], {cwd: root});
    write(root, contract, 'declare module "express" { interface Request { extra?: Request["session"] } }');
    write(root, operation, 'req.sessionStore.createSession(req, stored);');
    execFileSync('git', ['add', contract, operation], {cwd: root});
    write(root, contract, originalContract);
    write(root, operation, originalOperation);

    const result = run(root, []);
    assert.equal(result.status, 1);
    assert.equal(result.report.errors.length, 2);
    assert.ok(result.report.errors.every(error => error.snapshot === 'index'));
    assert.deepEqual(new Set(result.report.errors.map(error => error.rule)), new Set(['request-session-owner', 'session-lifecycle-owner']));
    assert.equal(fs.readFileSync(path.join(root, operation), 'utf8'), originalOperation);
});

/** Synthetic conversation text exercises format only; it grants no real task approval. */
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

test('approval preflight reads policy labels and accepts clear single and distinct multiple request structures', t => {
    const root = fixture(t, false);
    const file = 'request.txt';
    const args = ['--approval-request', path.join(root, file)];
    write(root, file, approvalRequest());
    const single = run(root, args);
    assert.equal(single.status, 0);
    assert.equal(single.report.mode, 'approval-request');
    assert.equal(single.report.checkedRequests, 1);
    assert.equal(single.report.limitations.length, 3);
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

test('real comments in a template substitution remain valid while multiline template text does not', t => {
    const root = fixture(t);
    write(root, 'src/real.ts', 'export function real(value: boolean) { if (value) {\n'
        + 'return `${ /* Preserve the displayed boolean. */ value}`; } return ""; }');
    assert.equal(run(root).status, 0);
    write(root, 'src/text.ts', 'export function text(value: boolean) { if (value) {\n'
        + 'return `${value}\n// this is displayed text\n/* also text */`; } return ""; }');
    const result = run(root);
    assert.equal(result.status, 1);
    assert.deepEqual(result.report.errors.map(error => error.file), ['src/text.ts']);
});

test('checks both real Vue script blocks and preserves source line numbers', t => {
    const root = fixture(t);
    write(root, 'src/Example.vue', '<script lang="ts">\nfunction ordinary(value: boolean) { if (value) { return 1; } }\n</script>\n'
        + '<script setup lang="ts">\nfunction setup(value: boolean) { if (value) { return 2; } }\n</script>\n<template><p>Fixture</p></template>');
    const result = run(root);
    assert.equal(result.status, 1);
    assert.deepEqual(result.report.errors.map(error => error.line), [2, 5]);
});

test('inspects staged comments and dependencies even when the worktree is restored to HEAD', t => {
    const root = fixture(t);
    const file = 'src/owned.ts';
    const service = 'src/backend/modules/database/services/ExampleService.ts';
    const original = '/** Preserve the admitted value. */\nexport function action(value: boolean) { if (value) { return 1; } }\n';
    write(root, file, original);
    write(root, service, 'export const persisted = 1;\n');
    execFileSync('git', ['add', '.'], {cwd: root});
    execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
        '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'Synthetic staged-snapshot baseline'], {cwd: root});
    write(root, file, original.split('\n').slice(1).join('\n'));
    write(root, service, "import * as Errors from '../../lib/errors';\nexport const persisted = 1;\n");
    execFileSync('git', ['add', file, service], {cwd: root});
    write(root, file, original);
    write(root, service, 'export const persisted = 1;\n');

    const result = run(root, []);
    assert.equal(result.status, 1);
    assert.equal(result.report.staged.checkedSources, 2);
    assert.deepEqual(new Set(result.report.errors.map(error => error.rule)), new Set(['nontrivial-comments', 'pure-dbal']));
    assert.ok(result.report.errors.every(error => error.snapshot === 'index'));
    assert.equal(fs.readFileSync(path.join(root, file), 'utf8'), original);
});

test('supports changed Unicode filenames without interpreting Git octal escapes as JSON', t => {
    const root = fixture(t);
    const file = 'src/überprüfung.ts';
    write(root, file, '/** Preserve one path. */\nexport function action(value: boolean) { if (value) { return 1; } }\n');
    execFileSync('git', ['add', '.'], {cwd: root});
    execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
        '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'Synthetic Unicode baseline'], {cwd: root});
    write(root, file, 'export function action(value: boolean) { if (value) { return 1; } }\n');
    const result = run(root, []);
    assert.equal(result.status, 1);
    assert.equal(result.report.errors[0].file, file);
});

test('includes executable getters and setters but keeps their named contracts', t => {
    const root = fixture(t);
    write(root, 'src/example.ts', 'export class Draft { get value() { if (true) { return 1; } }\n'
        + 'set value(next: number) { if (next) { console.log(next); } } }');
    const result = run(root);
    assert.equal(result.status, 1);
    assert.equal(result.report.reviewedOperations, 2);
    assert.equal(result.report.errors.length, 2);
    assert.ok(result.report.errors.every(error => error.rule === 'nontrivial-comments'));
});

test('fails closed for unsupported options, unavailable configuration and malformed source', t => {
    const root = fixture(t);
    assert.equal(run(root, ['--ignore-findings']).status, 2);
    write(root, 'src/example.ts', 'export function broken( {');
    assert.equal(run(root).status, 2);
    fs.unlinkSync(path.join(root, 'docs/policies/development-check.json'));
    assert.equal(run(root).status, 2);
});
