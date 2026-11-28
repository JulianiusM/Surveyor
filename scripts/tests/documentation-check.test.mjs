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
 * Exercises actual advisory documentation/context/Help diagnostics with independent synthetic source corpora.
 * Fixtures preserve real traversal, parser, profile projection, fingerprint and CLI behavior while supplying explicit
 * metadata and local files. Cases distinguish caller-held context from approval, staged links from live ownership,
 * active plans from history and whole-article localized fallback from unsafe cross-corpus borrowing. No application
 * server/database or external publication runs, and fixture policy text has no authority over the maintained repository.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {after, test} from 'node:test';
import {discoverTaskProfiles, parseDocumentationDelta, parseMetadataBlock, walkFiles} from '../check-documentation.mjs';

// Dependency-free maintainer diagnostics; never part of required application CI.
const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const script = path.join(repository, 'scripts/check-documentation.mjs');
const helpScript = path.join(repository, 'scripts/check-help-documentation.mjs');
const productionConfig = JSON.parse(fs.readFileSync(path.join(repository, 'docs/policies/documentation-check.json'), 'utf8'));
const optionalPaths = [
    'src/backend/modules/database/__index__.ts', 'tests/.env.test.local', 'tests/.env.test', '.env.e2e',
];
const metadata = `<!--
documentation-metadata
audience: test fixture
owner: documentation maintainers
status: current
last-verified: 2026-09-06
verification-baseline: fixture
verification-scope: isolated checker regression fixture
source-anchors: repository-tree
next-review: none
-->`;

/**
 * Invoke the selected actual diagnostic script with supplied argv/cwd and retain its native result.
 * Require successful launch and no signal under the isolated child budget; callers separately assert advisory status,
 * JSON shape and concrete findings instead of treating native zero alone as proof of correctness.
 */
function run(file, args = [], cwd = repository) {
    const result = spawnSync(process.execPath, [file, ...args], {cwd, encoding: 'utf8', timeout: 20000});
    assert.ifError(result.error);
    assert.equal(result.signal, null, result.stderr);
    return result;
}

/**
 * Write explicitly selected synthetic fixture content after creating its parent directory.
 * Callers own fixed fixture-relative paths; this helper does not alter maintained source, active policy or runtime Help.
 */
function write(root, name, content) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, content);
}

let baselineRoot;

/**
 * Create/cache an authored synthetic documentation tree with current checker configuration and one measured baseline.
 * Seed optional-path references, safe Help/publication declarations and a real fingerprint before registering it.
 * Cases later copy these immutable inputs, so shared preparation does not share writable case documents or report paths.
 */
function fixtureBaseline() {
    if (baselineRoot) return baselineRoot;
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'surveyor-doc-check-'));
    baselineRoot = root;
    const config = structuredClone(productionConfig);
    config.currentBaseline = 'fixture';
    config.baselines = [{id: 'fixture', sourceFingerprint: `sha256:${'0'.repeat(64)}`}];
    config.deferredStaleTerms = [];
    config.forbiddenTerms = [{id: 'fixture-stale', pattern: 'RETIRED_CONCEPT', flags: ''}];
    config.documentedPathAllowlist = optionalPaths.map(name => ({
        path: name, expectedOccurrences: 1, reason: 'Synthetic optional file', package: 'fixture',
    }));
    write(root, 'docs/policies/documentation-check.json', JSON.stringify(config));
    write(root, 'package.json', JSON.stringify({scripts: {valid: 'node -v'}}));
    write(root, 'README.md', `# Fixture\n${metadata}\n\n${optionalPaths.map(name => `\`${name}\``).join('\n')}\n`);
    write(root, 'docs/user-guide/README.md', `# Guide\n${metadata}\n\nUse [this page](README.md).\n`);
    write(root, 'src/backend/controller/helpController.ts', `const root = ['docs', 'user-guide'];\n`);
    write(root, 'src/feature.ts', 'export const fixture = "Grüße";\n');
    write(root, '.github/workflows/release.yml', 'run: cp -R docs release/docs\n');
    const fingerprint = run(script, ['--root', root, '--fingerprint']);
    assert.equal(fingerprint.status, 0, fingerprint.stderr);
    config.baselines[0].sourceFingerprint = fingerprint.stdout.trim();
    write(root, 'docs/policies/documentation-check.json', JSON.stringify(config));
    return root;
}

/**
 * Resolve and verify the exact named OS-temporary fixture child before recursive cleanup.
 * An unexpected parent/name fails the assertion instead of removing an unrelated tree; completed case/baseline hooks own invocation.
 */
function removeFixture(root) {
    const resolved = fs.realpathSync(root);
    assert.equal(path.dirname(resolved), fs.realpathSync(os.tmpdir()));
    assert.ok(path.basename(resolved).startsWith('surveyor-doc-check-'));
    fs.rmSync(resolved, {recursive: true, force: true});
}

after(() => { if (baselineRoot) removeFixture(baselineRoot); });

/**
 * Copy the cached immutable authored baseline into a fresh named per-case temporary tree.
 * Register checked cleanup with the supplied context so tests never share writable documents, baseline changes or report output.
 */
function fixture(t) {
    const baseline = fixtureBaseline();
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'surveyor-doc-check-'));
    t.after(() => removeFixture(root));
    fs.cpSync(baseline, root, {recursive: true});
    return root;
}

/**
 * Run the real structural checker for root in ordinary/strict mode with optional explicit report arguments.
 * Require an actual JSON artifact and return both native result and parsed evidence; an absent report cannot become a default pass.
 */
function inspect(root, strict = false, args = []) {
    const report = path.join(root, 'artifacts/report.json');
    const result = run(script, ['--root', root, ...(strict ? ['--strict'] : []), ...args, '--json', report]);
    assert.ok(fs.existsSync(report), result.stderr);
    return {result, report: JSON.parse(fs.readFileSync(report, 'utf8'))};
}

/**
 * Require one concrete diagnostic type from an actual strict structural report while asserting advisory zero exit.
 * Other findings may coexist, but cannot substitute for the specific ownership/reference/metadata witness selected by the case.
 */
function expectError(root, type) {
    const {result, report} = inspect(root, true);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.ok(report.errors.some(error => error.type === type), JSON.stringify(report.errors));
}

/**
 * Add one explicitly scoped synthetic current profile marker with optional authored manifest/staging fields.
 * The test metadata drives discovery only; no real task directory, caller approval or operation activation is inferred.
 */
function writeTaskProfile(root, directory, extraFields = '') {
    const fields = `activation-scope: isolated documentation review${extraFields ? `\n${extraFields}` : ''}`;
    const profileMetadata = metadata.replace('next-review: none', `next-review: none\n${fields}`);
    write(root, `${directory}/PROFILE.md`, `# Task profile\n${profileMetadata}\n`);
}

/**
 * Add synthetic governance sources to a copied fixture for isolated public context delivery tests.
 * Their prose is identity-bearing fixture data rather than maintained policy; bootstrap must work independently of
 * a matching global fingerprint or unrelated advisory report findings.
 */
function contextFixture(t) {
    const root = fixture(t);
    write(root, 'AGENTS.md', `# Agent routing\n${metadata}\nRead both current policies.\n`);
    write(root, 'docs/policies/DOCUMENTATION_POLICY.md', `# Documentation policy\n${metadata}\nDiscovery grants no approval.\n`);
    write(root, 'docs/policies/DEVELOPMENT_POLICY.md', `# Development policy\n${metadata}\nControllers own business rules.\n`);
    return root;
}

/**
 * Invoke the public context CLI with selected scope/profile/held-receipt arguments and parse actual serialized delivery.
 * Require native success while leaving reviewRequired and caller-held decision statements visible for each case's oracle.
 */
function context(root, args = []) {
    const result = run(script, ['--root', root, '--context', ...args]);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
}

/**
 * Deliver governance context while unrelated documents contain deliberate global findings.
 * Require current source identities, no selected/available profiles and no fingerprint or invented authorization.
 */
test('context bootstrap accepts no profiles and does not run the global report', t => {
    const root = contextFixture(t);
    write(root, 'docs/UNCLASSIFIED.md', '# RETIRED_CONCEPT\n[Broken](absent.md)\n');
    const report = context(root, ['--purpose', 'Inspect an ordinary feature', '--path', 'src/feature.ts']);
    assert.equal(report.state, 'current-identities');
    assert.equal(report.profiles.selectedCount, 0);
    assert.deepEqual(report.profiles.available, []);
    assert.equal(report.sources.length, 3);
    assert.ok(report.sources.every(source => source.content && /^[a-f0-9]{64}$/u.test(source.sha256)));
    assert.equal(report.sourceFingerprint, undefined);
    assert.equal(report.handoff.authorization, null);
    const listing = run(script, ['--root', root, '--profiles']);
    assert.equal(listing.status, 0, listing.stderr);
    assert.deepEqual(JSON.parse(listing.stdout).profiles, []);
});

/**
 * Discover one valid profile with an owned reference while requesting no profile selection.
 * Require its candidate body to be visible without loading the reference or treating discovery as task approval.
 */
test('context discovery delivers candidate bodies without selecting or loading their references', t => {
    const root = contextFixture(t);
    writeTaskProfile(root, 'docs/operations-review');
    fs.appendFileSync(path.join(root, 'docs/operations-review/PROFILE.md'), '\n[Working procedure](WORK.md)\n');
    const report = context(root, ['--purpose', 'An approved general task']);
    assert.equal(report.profiles.available.length, 1);
    assert.match(report.profiles.available[0].content, /Working procedure/u);
    assert.equal(report.profiles.available[0].selected, false);
    assert.equal(report.sources.length, 3);
    assert.equal(report.state, 'current-identities');
    assert.equal(report.handoff.authorization, null);
});

/**
 * Select a profile explicitly, then resume through a saved receipt carrying synthetic authorization/unresolved statements.
 * Require direct owned-reference delivery and exact preservation of caller-held scope/decisions without authenticating them.
 */
test('selected context loads owned working material and preserves caller-held handoff statements', t => {
    const root = contextFixture(t);
    const profile = 'docs/operations-review/PROFILE.md';
    writeTaskProfile(root, 'docs/operations-review');
    write(root, 'docs/operations-review/WORK.md', `# Working procedure\n${metadata}\nA scoped procedure.\n`);
    fs.appendFileSync(path.join(root, profile), '\n[Working procedure](WORK.md)\n');
    const first = context(root, ['--profile', profile, '--purpose', 'Inspect storage', '--path', 'src/']);
    assert.equal(first.profiles.selectedCount, 1);
    assert.ok(first.sources.some(source => source.path.endsWith('/WORK.md') && source.content.includes('scoped procedure')));
    first.receipt.authorization = {decision: 'caller supplied approval provenance', scope: ['src/']};
    first.receipt.unresolvedDecisions = [{decision: 'caller supplied unresolved consequence'}];
    first.receipt.selectionReasons = {[profile]: 'Caller assessed storage responsibility against the declared scope'};
    write(root, 'artifacts/context.json', JSON.stringify(first));
    const resumed = context(root, ['--expect-context', 'artifacts/context.json']);
    assert.equal(resumed.state, 'current-identities');
    assert.deepEqual(resumed.profiles.selected, [profile]);
    assert.deepEqual(resumed.handoff.authorization, first.receipt.authorization);
    assert.deepEqual(resumed.handoff.unresolvedDecisions, first.receipt.unresolvedDecisions);
    assert.deepEqual(resumed.handoff.selectionReasons, first.receipt.selectionReasons);
    assert.deepEqual(resumed.task, first.task);
});

/**
 * Mutate profile/governance/reference/manifest bytes, remove or retire the selected marker and explicitly clear scope.
 * Require distinct source/selection/scope review findings while retaining held selection until the caller explicitly changes it.
 */
test('selected profile changes and disappearance invalidate held context distinctly', t => {
    const root = contextFixture(t);
    const profile = 'docs/operations-review/PROFILE.md';
    writeTaskProfile(root, 'docs/operations-review', 'replacement-manifest: boundary.json');
    write(root, 'docs/operations-review/boundary.json', JSON.stringify({replacements: []}));
    write(root, 'docs/operations-review/WORK.md', `# Work\n${metadata}\n`);
    fs.appendFileSync(path.join(root, profile), '\n[Work](WORK.md)\n');
    const first = context(root, ['--profile', profile, '--purpose', 'An already approved request']);
    write(root, 'artifacts/context.json', JSON.stringify(first.receipt));
    fs.appendFileSync(path.join(root, profile), '\nA newly changed scoped rule.\n');
    const changed = context(root, ['--expect-context', 'artifacts/context.json']);
    assert.equal(changed.state, 'review-required');
    assert.ok(changed.reviewRequired.some(item => item.type === 'context-source-changed' && item.path === profile));
    for (const changedPath of ['AGENTS.md', 'docs/operations-review/WORK.md', 'docs/operations-review/boundary.json']) {
        fs.appendFileSync(path.join(root, changedPath), '\n');
        const resumed = context(root, ['--expect-context', 'artifacts/context.json']);
        assert.ok(resumed.reviewRequired.some(item => item.type === 'context-source-changed' && item.path === changedPath));
        assert.equal(resumed.handoff.authorization, null);
    }
    fs.unlinkSync(path.join(root, profile));
    const missing = context(root, ['--expect-context', 'artifacts/context.json']);
    assert.equal(missing.state, 'review-required');
    assert.ok(missing.reviewRequired.some(item => item.type === 'selected-profile-unavailable' && item.path === profile));
    assert.deepEqual(missing.receipt.selectedProfiles, [profile]);
    writeTaskProfile(root, 'docs/operations-review');
    fs.writeFileSync(path.join(root, profile), fs.readFileSync(path.join(root, profile), 'utf8').replace('status: current', 'status: historical'));
    assert.ok(context(root, ['--expect-context', 'artifacts/context.json']).reviewRequired
        .some(item => item.type === 'selected-profile-unavailable'));
    const changedScope = context(root, ['--expect-context', 'artifacts/context.json', '--no-profile', '--purpose', 'A different task']);
    assert.deepEqual(changedScope.profiles.selected, []);
    assert.ok(changedScope.reviewRequired.some(item => item.type === 'context-scope-changed'));
});

/**
 * Resume a receipt still carrying an unresolved review, then replace it with malformed JSON.
 * Require review-required evidence for both situations instead of laundering stale/conflicting context through fresh hashes.
 */
test('context retains unresolved freshness review and reports malformed caller evidence', t => {
    const root = contextFixture(t);
    const first = context(root);
    first.receipt.reviewRequired.push({type: 'caller-unresolved-review', message: 'Still awaiting actual review'});
    write(root, 'artifacts/context.json', JSON.stringify(first));
    assert.ok(context(root, ['--expect-context', 'artifacts/context.json']).reviewRequired
        .some(item => item.type === 'unresolved-context-review'));
    write(root, 'artifacts/context.json', '{not JSON');
    const malformed = context(root, ['--expect-context', 'artifacts/context.json']);
    assert.ok(malformed.reviewRequired.some(item => item.type === 'invalid-expected-context'));
    assert.equal(malformed.state, 'review-required');
});

/**
 * Request an escaping owned path and a profile flag outside context mode.
 * Require a contained-path review finding or explicit CLI rejection rather than implicit profile activation/report fallback.
 */
test('context rejects unsafe owned paths and does not silently use report mode for selection', t => {
    const root = contextFixture(t);
    assert.ok(context(root, ['--path', '../outside']).reviewRequired.some(item => item.type === 'invalid-context-path'));
    const result = run(script, ['--root', root, '--profile', 'docs/operations-review/PROFILE.md']);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /require --context/u);
});

/**
 * Mix current, historical, malformed, nonfile and reserved-category profile markers in actual fixture directories.
 * Require complete marked-directory inventory but only valid current task profiles, with visible role/declaration findings.
 */
test('profile declaration inventory includes invalid and inactive markers without claiming canonical owners', t => {
    const root = fixture(t);
    writeTaskProfile(root, 'docs/operations-review');
    writeTaskProfile(root, 'docs/retired-review');
    const retired = path.join(root, 'docs/retired-review/PROFILE.md');
    fs.writeFileSync(retired, fs.readFileSync(retired, 'utf8').replace('status: current', 'status: historical'));
    write(root, 'docs/broken-review/PROFILE.md', '# Unclassified marker\n');
    fs.mkdirSync(path.join(root, 'docs/non-file-review/PROFILE.md'), {recursive: true});
    writeTaskProfile(root, 'docs/features');
    const config = JSON.parse(fs.readFileSync(path.join(root, 'docs/policies/documentation-check.json'), 'utf8'));
    const discovered = discoverTaskProfiles(root, config);
    assert.deepEqual(discovered.profileDirectories, ['docs/broken-review', 'docs/features', 'docs/non-file-review',
        'docs/operations-review', 'docs/retired-review']);
    assert.deepEqual(discovered.profiles.map(profile => profile.directory), ['docs/operations-review']);
    assert.ok(discovered.errors.some(error => error.type === 'invalid-task-profile'));
    assert.ok(discovered.errors.some(error => error.type === 'task-profile-role-conflict' && error.path === 'docs/features/PROFILE.md'));
});

/**
 * On Windows, place a profile marker under a differently cased canonical category.
 * Require case-consistent role-conflict evidence and no activated temporary profile; other platforms retain their explicit skip.
 */
test('Windows case aliases cannot reclassify a canonical category as temporary profile material', {
    skip: process.platform !== 'win32',
}, t => {
    const root = fixture(t);
    writeTaskProfile(root, 'docs/Features');
    const config = JSON.parse(fs.readFileSync(path.join(root, 'docs/policies/documentation-check.json'), 'utf8'));
    const discovered = discoverTaskProfiles(root, config);
    assert.deepEqual(discovered.profileDirectories, ['docs/Features']);
    assert.equal(discovered.profiles.length, 0);
    assert.ok(discovered.errors.some(error => error.type === 'task-profile-role-conflict'));
});

/**
 * Inject a narrowly selected filesystem read failure while leaving real discovery and metadata logic intact.
 * Require retained temporary-directory ownership, no usable profile and an unavailable finding without disturbing canonical Help.
 */
test('unreadable profile metadata remains a finding with its temporary declaration inventory', t => {
    const root = fixture(t);
    const profile = 'docs/operations-review/PROFILE.md';
    writeTaskProfile(root, 'docs/operations-review');
    const config = JSON.parse(fs.readFileSync(path.join(root, 'docs/policies/documentation-check.json'), 'utf8'));
    const readFile = fs.readFileSync;

    // Replace only the external filesystem read failure. Production discovery,
    // metadata ownership and declaration inventory remain the actual code path;
    // this does not claim a platform ACL or release rehearsal was performed.
    t.mock.method(fs, 'readFileSync',

        /**
         * Inject an EACCES only for the exact fixture profile read and delegate every other read to the original filesystem method.
         * This isolates unavailable-metadata handling without pretending to test a platform ACL or replacing production discovery logic.
         */
        function unavailableProfileRead(filename, ...args) {
            if (filename === path.join(root, profile)) throw Object.assign(new Error('Fixture permission denied'), {code: 'EACCES'});
            return readFile.call(fs, filename, ...args);
        });
    const discovered = discoverTaskProfiles(root, config);
    assert.deepEqual(discovered.profileDirectories, ['docs/operations-review']);
    assert.equal(discovered.profiles.length, 0);
    assert.ok(discovered.errors.some(error => error.type === 'unreadable-task-profile' && error.path === profile));
    assert.equal(fs.existsSync(path.join(root, 'docs/user-guide/README.md')), true);
});

/**
 * Make one mapped delta payload unreadable through a selected filesystem mock.
 * Require the valid profile directory to remain discovered while its incomplete delta overlay is withheld with a concrete finding.
 */
test('unavailable delta payloads cannot abort the shared optional profile inventory', t => {
    const root = fixture(t);
    writeTaskProfile(root, 'docs/operations-review', 'staging-directory: staged\nreplacement-manifest: boundary.json');
    const source = 'docs/operations-review/staged/NOTES.md';
    write(root, source, `# Delta\n${metadata}\n<!-- delta:body -->Text<!-- /delta:body -->\n`);
    write(root, 'docs/operations-review/boundary.json', JSON.stringify({stagingMode: 'deltas',
        replacements: [{source, target: 'docs/ARCHITECTURE.md'}]}));
    const config = JSON.parse(fs.readFileSync(path.join(root, 'docs/policies/documentation-check.json'), 'utf8'));
    const readFile = fs.readFileSync;
    t.mock.method(fs, 'readFileSync',

        /**
         * Inject an unavailable read only for the selected owned delta payload, preserving all other filesystem operations.
         * The actual profile/manifest parser must retain directory ownership and reject the incomplete overlay rather than abort discovery.
         */
        function unavailablePayloadRead(filename, ...args) {
            if (filename === path.join(root, source)) throw Object.assign(new Error('Fixture read unavailable'), {code: 'EACCES'});
            return readFile.call(fs, filename, ...args);
        });
    const discovered = discoverTaskProfiles(root, config);
    assert.deepEqual(discovered.profileDirectories, ['docs/operations-review']);
    assert.equal(discovered.profiles.length, 1);
    assert.equal(discovered.deltasBySource.size, 0);
    assert.ok(discovered.errors.some(error => error.type === 'invalid-profile-delta' && error.path === source));
});

/**
 * Create an actual symlink/junction and excluded subtree, then compare ordinary and observed walker output.
 * Require visitor visibility of redirection without traversal, and allow a scoped visitor to reject that exact entry.
 */
test('optional walker visitor sees real redirected entries without changing default traversal', t => {
    const root = fixture(t);
    write(root, 'other-source/HIDDEN.ts', 'export const hidden = true;\n');
    write(root, 'ignored/PRIVATE.ts', 'export const excluded = true;\n');
    const redirect = path.join(root, 'src/redirected');
    fs.symlinkSync(path.join(root, 'other-source'), redirect, process.platform === 'win32' ? 'junction' : 'dir');
    const ordinary = walkFiles(root, ['ignored']);
    const entries = [];

    /**
     * Collect actual visitor path/entry/link evidence while preserving the shared walker's returned regular-file inventory.
     * No redirected directory is traversed and this observer neither changes source entries nor selects a different scanner.
     */
    function recordVisitedEntry(value) {
        entries.push({relative: value.relative, absolute: value.absolute, redirected: value.entry.isSymbolicLink()});
    }
    assert.deepEqual(walkFiles(root, ['ignored'], recordVisitedEntry), ordinary);
    assert.ok(entries.some(entry => entry.relative === 'src/redirected' && entry.absolute === redirect && entry.redirected));
    assert.equal(entries.some(entry => entry.relative.startsWith('ignored')), false);
    assert.equal(ordinary.includes('src/redirected/HIDDEN.ts'), false);

    /**
     * Reject actual symlink entries only inside this fixture's selected source subtree.
     * Other entries remain observable through the same walker, demonstrating optional scoped ownership checks without default traversal drift.
     */
    function rejectSelectedRedirection(value) {
        if (value.relative.startsWith('src/') && value.entry.isSymbolicLink()) throw new Error('Selected input is redirected');
    }
    assert.throws(() => walkFiles(root, ['ignored'], rejectSelectedRedirection), /Selected input is redirected/u);
});

/**
 * Parse original CRLF metadata/delta spans and compare exact slices, then submit malformed/nested/duplicate markers.
 * Require precise offsets for valid content and no partial block map for any ambiguous payload.
 */
test('shared parser preserves metadata and delta CRLF offsets and rejects ambiguous payloads', () => {
    const text = `# Delta\r\n${metadata.replace(/\n/gu, '\r\n')}\r\n<!-- delta:step_1 -->\r\nText.\r\n<!-- /delta:step_1 -->\r\n`;
    const header = parseMetadataBlock(text);
    assert.equal(text.slice(header.start, header.end), header.content);
    assert.equal(header.metadata.owner, 'documentation maintainers');
    const delta = parseDocumentationDelta(text);
    assert.deepEqual(delta.errors, []);
    assert.equal(delta.blocks[0].id, 'step_1');
    assert.equal(text.slice(delta.blocks[0].contentStart, delta.blocks[0].contentEnd), '\r\nText.\r\n');
    for (const malformed of [
        '<!-- delta:bad.id --><!-- /delta:bad.id -->',
        '<!-- delta:outer --><!-- delta:inner --><!-- /delta:inner --><!-- /delta:outer -->',
        '<!-- delta:same --><!-- /delta:same --><!-- delta:same --><!-- /delta:same -->',
        '<!-- /delta:stray -->', '<!-- delta:unclosed -->',
        '<!-- delta:first --><!-- /delta:different -->',
    ]) {
        const invalid = parseDocumentationDelta(malformed);
        assert.ok(invalid.errors.length, malformed);
        assert.deepEqual(invalid.blocks, []);
    }
});

/**
 * Map two owned delta payloads to future guide locations and keep outer links physically profile-relative.
 * Require staged counterpart resolution only inside payload ranges; later outer/live missing links remain findings.
 */
test('delta payload links use final destinations while outer links stay profile-local', t => {
    const root = fixture(t);
    writeTaskProfile(root, 'docs/operations-review', 'staging-directory: staged\nreplacement-manifest: boundary.json');
    const source = 'docs/operations-review/staged/ARCHITECTURE.md';
    const second = 'docs/operations-review/staged/DEVELOPMENT.md';
    write(root, 'docs/operations-review/CONTROL.md', `# Control\n${metadata}\n`);
    write(root, source, `# Architecture delta\n${metadata.replace('status: current', 'status: migration-pending')}\n` +
        '[Control](../CONTROL.md)\n<!-- delta:links -->\n[Development](DEVELOPMENT.md)\n<!-- /delta:links -->\n');
    write(root, second, `# Development delta\n${metadata}\n<!-- delta:body -->\nDevelopment content.\n<!-- /delta:body -->\n`);
    write(root, 'docs/operations-review/boundary.json', JSON.stringify({stagingMode: 'deltas', replacements: [
            {source, target: 'docs/ARCHITECTURE.md'}, {source: second, target: 'docs/DEVELOPMENT.md'},
        ]}));
    const config = JSON.parse(fs.readFileSync(path.join(root, 'docs/policies/documentation-check.json'), 'utf8'));
    const discovered = discoverTaskProfiles(root, config);
    assert.equal(discovered.replacementsBySource.size, 0);
    assert.equal(discovered.deltasBySource.size, 2);
    assert.equal(discovered.mappedTargetsBySource.size, 2);
    const report = inspect(root).report;
    assert.equal(report.summary.brokenLinks, 0, JSON.stringify(report.errors));
    assert.equal(report.summary.classificationErrors, 0, JSON.stringify(report.errors));
    assert.equal(report.summary.stagedDeltas, 2);
    fs.appendFileSync(path.join(root, source), '\n[Outer missing](DEVELOPMENT.md)\n');

    // This physical sibling exists. Removing it invalidates the map separately;
    // an unrelated outer link cannot borrow a final-location replacement.
    fs.appendFileSync(path.join(root, source), '\n[Outer final guide](../../ARCHITECTURE.md)\n');
    assert.equal(inspect(root).report.summary.brokenLinks, 1);
});

/**
 * Try mapping a staged delta into policy/decision/Help owners, then leave its payload unclosed.
 * Require canonical-role and malformed-delta findings instead of using a temporary overlay as active governance or runtime Help.
 */
test('delta maps preserve governance/runtime roles and reject malformed payload overlays', t => {
    const root = fixture(t);
    writeTaskProfile(root, 'docs/operations-review', 'staging-directory: staged\nreplacement-manifest: boundary.json');
    const source = 'docs/operations-review/staged/NOTES.md';
    write(root, source, `# Delta\n${metadata}\n<!-- delta:body -->\nText\n<!-- /delta:body -->\n`);
    const manifest = 'docs/operations-review/boundary.json';
    for (const target of ['docs/policies/NOTES.md', 'docs/decisions/DEC-999-NOTES.md', 'docs/user-guide/NOTES.md']) {
        write(root, manifest, JSON.stringify({stagingMode: 'deltas', replacements: [{source, target}]}));
        assert.ok(inspect(root).report.errors.some(item => ['misplaced-governance-document',
            'misplaced-decision-document', 'misplaced-user-help-document'].includes(item.type)));
    }
    write(root, source, `# Delta\n${metadata}\n<!-- delta:body -->\nUnclosed.\n`);
    expectError(root, 'invalid-profile-delta');
});

/**
 * Inspect the clean synthetic baseline before optional generated/local paths exist.
 * Require no structural findings, no accidental profile activation and exact explicit allowances for missing local outputs.
 */
test('structural reporting accepts a clean checkout without generated/local files', t => {
    const root = fixture(t);
    const {result, report} = inspect(root);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(report.summary.totalErrors, 0);
    assert.equal(report.summary.taskProfiles, 0);
    assert.equal(report.summary.profileErrors, 0);
    assert.equal(report.allowlistedMissingDocumentedPaths.length, optionalPaths.length);
});

/**
 * Create every already allowed optional/local path after recording the clean report.
 * Require unchanged fingerprint/count semantics while missing-path allowances disappear from the actual existence report.
 */
test('creating optional/generated files changes neither reference counts nor fingerprint', t => {
    const root = fixture(t);
    const before = inspect(root).report;
    for (const name of optionalPaths) write(root, name, 'synthetic local value\n');
    const {result, report} = inspect(root, true);
    assert.equal(report.mode, 'strict');
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(report.sourceFingerprint, before.sourceFingerprint);
    assert.equal(report.allowlistedMissingDocumentedPaths.length, 0);
});

/**
 * Compare a deliberately different guide projection with its clean source reference tree.
 * Require adjusted occurrence evidence and unchanged configuration, then verify ordinary live mode retains fixed expectations.
 */
test('projected path counts account for omitted and repeated references without editing configuration', t => {
    const source = fixture(t);
    const projected = fixture(t);
    const configPath = 'docs/policies/documentation-check.json';
    const sourceConfig = fs.readFileSync(path.join(source, configPath));
    const projectedConfig = fs.readFileSync(path.join(projected, configPath));

    // Assemble a different guide corpus: retain two paths, repeat one and omit
    // another. The source's fixed expectations still match its own authored text.
    write(projected, 'README.md', `# Projection\n${metadata}\n\n`
        + `${optionalPaths.slice(0, -1).map(name => `\`${name}\``).join('\n')}\n\`${optionalPaths[0]}\`\n`);
    const {result, report} = inspect(projected, true, ['--reference-root', source]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(report.summary.totalErrors, 0, JSON.stringify(report.errors));
    const projection = report.documentedPathReferenceProjection;
    assert.equal(projection.referenceRepository, source);
    assert.deepEqual(projection.counts[0], {repositoryPath: optionalPaths[0], configuredExpected: 1,
        referenceActual: 1, projectedActual: 2, projectedExpected: 2});
    assert.deepEqual(projection.counts.at(-1), {repositoryPath: optionalPaths.at(-1), configuredExpected: 1,
        referenceActual: 1, projectedActual: 0, projectedExpected: 0});
    assert.deepEqual(fs.readFileSync(path.join(source, configPath)), sourceConfig);
    assert.deepEqual(fs.readFileSync(path.join(projected, configPath)), projectedConfig);
    assert.equal(inspect(source).report.summary.totalErrors, 0);

    // The ordinary target report retains fixed counts rather than inheriting a
    // preview-only expectation after this explicitly selected projection mode.
    assert.equal(inspect(projected).report.errors.filter(

        /**
         * Recognize the specific ordinary-report generated/local path count mismatch after a projected preview.
         * Unrelated source findings cannot satisfy this fixed-expectation oracle or silently carry projection allowances into live mode.
         */
        function countDrift(error) {
            return error.type === 'documented-path-allowlist-count-mismatch';
        }).length, 2);
});

/**
 * Introduce preexisting source count drift and a separate absent target in the projected guide corpus.
 * Require both inherited mismatch evidence and the actual missing destination instead of letting projection approve either defect.
 */
test('a projected report preserves source count drift and genuinely missing target paths', t => {
    const source = fixture(t);
    const projected = fixture(t);
    fs.appendFileSync(path.join(source, 'README.md'), `\n\`${optionalPaths[0]}\`\n`);
    fs.appendFileSync(path.join(projected, 'README.md'), '\n`src/missing-projected.ts`\n');
    const {report} = inspect(projected, true, ['--reference-root', source]);
    const mismatch = report.errors.find(

        /**
         * Locate projected count evidence that retains the reference tree's preexisting configured mismatch.
         * The selected finding exposes original expectation/actual counts instead of allowing a projection to approve its own inherited drift.
         */
        function sourceCountDrift(error) {
            return error.type === 'documented-path-allowlist-count-mismatch';
        });
    assert.equal(mismatch.repositoryPath, optionalPaths[0]);
    assert.equal(mismatch.referenceExpected, 1);
    assert.equal(mismatch.referenceActual, 2);
    assert.equal(mismatch.actual - mismatch.expected, 1);
    assert.ok(report.errors.some(

        /**
         * Recognize the exact genuinely missing target path in the projected report.
         * Count-delta accounting must not suppress ordinary existence validation for an unrelated authored destination.
         */
        function missingFinalPath(error) {
            return error.type === 'missing-documented-repository-path'
                && error.repositoryPath === 'src/missing-projected.ts';
        }));
    const liveMismatch = inspect(source).report.errors.find(

        /**
         * Locate the source tree's ordinary configured-count mismatch for comparison with projected evidence.
         * This oracle checks retained source drift directly rather than trusting the preview's adjusted expectation alone.
         */
        function liveCountDrift(error) {
            return error.type === 'documented-path-allowlist-count-mismatch';
        });
    assert.equal(liveMismatch.expected, 1);
    assert.equal(liveMismatch.actual, 2);
});

/**
 * Duplicate an allowed authored path reference, then create its optional target.
 * Require the same configured-count finding in both states because existence cannot excuse reference-ledger drift.
 */
test('exact reference counts remain enforced before and after the optional file exists', t => {
    const root = fixture(t);
    fs.appendFileSync(path.join(root, 'README.md'), `\n\`${optionalPaths[0]}\`\n`);
    expectError(root, 'documented-path-allowlist-count-mismatch');
    write(root, optionalPaths[0], '// generated fixture\n');
    expectError(root, 'documented-path-allowlist-count-mismatch');
});

/**
 * Rewrite a UTF-8 fixture source with CRLF line endings under the configured text normalization.
 * Require an unchanged fingerprint and normal advisory completion without modifying baseline registration.
 */
test('LF and CRLF UTF-8 source yield the same fingerprint', t => {
    const root = fixture(t);
    const source = path.join(root, 'src/feature.ts');
    const before = inspect(root).report.sourceFingerprint;
    fs.writeFileSync(source, fs.readFileSync(source, 'utf8').replace(/\n/gu, '\r\n'));
    const {result, report} = inspect(root, true);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(report.sourceFingerprint, before);
});

/**
 * Fingerprint two binary fixture payloads that differ only in embedded CRLF/LF bytes.
 * Require distinct identities so text normalization cannot silently rewrite binary evidence.
 */
test('binary CRLF bytes are not normalized', t => {
    const root = fixture(t);
    write(root, 'src/binary.fixture', Buffer.from([0xff, 0x00, 0x0d, 0x0a]));
    const first = run(script, ['--root', root, '--fingerprint']).stdout;
    write(root, 'src/binary.fixture', Buffer.from([0xff, 0x00, 0x0a]));
    const second = run(script, ['--root', root, '--fingerprint']).stdout;
    assert.notEqual(first, second);
});

/**
 * Add configured local settings, IDE, uploads and temporary copied-source/document artifacts.
 * Require the implementation fingerprint to remain unchanged while shared traversal exclusions keep those outputs outside scope.
 */
test('local settings and IDE files are not implementation inputs', t => {
    const root = fixture(t);
    const before = inspect(root).report.sourceFingerprint;
    for (const name of ['.env', '.env.local', 'settings.csv', '.idea/workspace.xml', '.vscode/settings.json', 'uploads/sample.bin']) {
        write(root, name, 'synthetic non-source state\r\n');
    }
    write(root, '.temp/release/docs/UNVERIFIED.md', '# Temporary copy\n[Missing](missing.md)\n');
    write(root, '.temp/release/src/copied.ts', 'export const temporary = true;\n');
    const {result, report} = inspect(root, true);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(report.sourceFingerprint, before);
});

/**
 * Modify, add and remove authored fixture source across separate observations.
 * Require source-baseline mismatch findings for each operation while native structural-report status remains advisory.
 */
test('source modification, addition and removal each remain visible advisory identity changes', t => {
    const root = fixture(t);
    const original = fs.readFileSync(path.join(root, 'src/feature.ts'));
    fs.appendFileSync(path.join(root, 'src/feature.ts'), '// real source change\n');
    const {result, report} = inspect(root);
    assert.equal(result.status, 0);
    assert.ok(report.errors.some(error => error.type === 'source-baseline-mismatch'));
    fs.writeFileSync(path.join(root, 'src/feature.ts'), original);
    write(root, 'src/new-feature.ts', 'export const added = true;\n');
    expectError(root, 'source-baseline-mismatch');
    fs.unlinkSync(path.join(root, 'src/new-feature.ts'));
    fs.unlinkSync(path.join(root, 'src/feature.ts'));
    expectError(root, 'source-baseline-mismatch');
});

/**
 * Introduce missing source/path/link/script anchors, absent metadata and a stale term together.
 * Require each independent diagnostic type from the actual report rather than accepting one broad nonclean result.
 */
test('reports every independent missing-reference, metadata and stale-term finding in one corpus', t => {
    const root = fixture(t);
    const readme = path.join(root, 'README.md');
    fs.writeFileSync(readme, fs.readFileSync(readme, 'utf8').replace('source-anchors: repository-tree', 'source-anchors: src/missing.ts')
        + '\n`src/backend/modules/database/missing.ts`\n[Missing](missing.md)\n`npm run missing-script`\nRETIRED_CONCEPT\n');
    write(root, 'docs/UNVERIFIED.md', '# Unverified\n');
    const {result, report} = inspect(root, true);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    for (const type of ['missing-documented-repository-path', 'missing-source-anchor', 'broken-link',
        'missing-npm-script', 'missing-metadata', 'forbidden-stale-term']) {
        assert.ok(report.errors.some(error => error.type === type), type);
    }
});

/**
 * Compare a permitted root guide with an additional unclassified plan-looking document.
 * Require a concrete classification finding while preserving that document's exact original bytes for human resolution.
 */
test('classification accepts the policy root allowlist and reports unclassified files without deleting them', t => {
    const root = fixture(t);
    write(root, 'docs/README.md', `# Documentation\n${metadata}\n`);
    assert.equal(inspect(root).report.summary.classificationErrors, 0);
    const document = 'docs/UNAPPROVED_PLAN.md';
    const content = `# Unclassified plan\n${metadata}\n\nAwait human classification.\n`;
    write(root, document, content);
    expectError(root, 'unclassified-document');
    assert.equal(fs.readFileSync(path.join(root, document), 'utf8'), content);
});

/**
 * Place end-user prose, migration-pending material and a formal decision at incompatible physical owners.
 * Require each ownership finding without moving content or treating a profile as a canonical decision destination.
 */
test('classification reports misplaced user help, task amendments and formal decisions', t => {
    const root = fixture(t);
    write(root, 'docs/features/help/TASKS.md', `# User task\n${metadata.replace('audience: test fixture', 'audience: end users')}\n`);
    write(root, 'docs/features/packing/MIGRATION.md', `# Migration amendment\n${metadata.replace('status: current', 'status: migration-pending')}\n`);
    writeTaskProfile(root, 'docs/review-task');
    write(root, 'docs/review-task/DEC-999-SAMPLE.md', `# Formal decision\n${metadata}\n`);
    const {result, report} = inspect(root);
    assert.equal(result.status, 0);
    for (const type of ['misplaced-user-help-document', 'misplaced-migration-document', 'misplaced-decision-document']) {
        assert.ok(report.errors.some(error => error.type === type), type);
    }
});

/**
 * Inspect a concise current plan beside explicitly historical material at its physical history owner.
 * Require only the active plan to enter syntax review and preserve both current and historical source bytes unchanged.
 */
test('active plans keep concise phases while separate historical plans retain their original evidence', t => {
    const root = fixture(t);
    writeTaskProfile(root, 'docs/review-task');
    const plan = `# Current plan\n${metadata}\n\n## Current status\n\nFoundation complete; next phase awaits its existing authorization.\n\n## Planned phases\n\n### P0 — Foundation\n\nStatus: complete baseline. Preserve shared owners.\n\n### Step 1 — Review all runners\n\nStatus: in progress. Review each case, then measure the whole suite. Write the comparison output to artifacts/review.json.\n`;
    const file = 'docs/review-task/IMPLEMENTATION_PLAN.md';
    write(root, file, plan);
    const historical = `# Original plan\n${metadata.replace('status: current', 'status: historical')}\n\n## Old results\n\n| Check | Result |\n|---|---|\n| Earlier run | 25 passed |\n\nOriginal receipt: artifacts/old/receipt.json\n`;
    write(root, 'docs/review-task/history/IMPLEMENTATION_PLAN.md', historical);
    write(root, 'docs/review-task/history/original.txt', 'Unchanged original evidence: 25 passed.\n');
    const {result, report} = inspect(root, true);
    assert.equal(result.status, 0);
    assert.equal(report.advisory, true);
    assert.equal(report.summary.implementationPlans, 1);
    assert.equal(report.summary.implementationPlanErrors, 0, JSON.stringify(report.errors));
    assert.deepEqual(report.implementationPlans, [file]);
    assert.equal(fs.readFileSync(path.join(root, file), 'utf8'), plan);
    assert.equal(fs.readFileSync(path.join(root, 'docs/review-task/history/IMPLEMENTATION_PLAN.md'), 'utf8'), historical);
});

/**
 * Supply mixed result/history/specification payloads at active and misleadingly labeled plan owners.
 * Require structure/history/detail findings, including receipt-only history, while preserving source and advisory status.
 */
test('mixed plans report historical payloads and excessive detail without rewriting files or gating delivery', t => {
    const root = fixture(t);
    writeTaskProfile(root, 'docs/review-task');
    const file = 'docs/review-task/IMPLEMENTATION_PLAN.md';

    // Declaring historical status alone must not hide a mixed active-plan owner.
    const mixed = `# Mixed plan\n${metadata.replace('status: current', 'status: historical')}\n\n## Current status\n\n12 passed; receipt artifacts/run/receipt.json at 2026-11-07T12:00:00Z.\n\n## Completed review history\n\n| Check | Result |\n|---|---|\n| Old suite | 12 passed |\n\n## Planned phases\n\n### Phase 1 — Remaining work\n\n${'detail '.repeat(productionConfig.implementationPlans.maxSectionWords + 1)}\n\n\x60\x60\x60text\nold transcript\n\x60\x60\x60\n`;
    write(root, file, mixed);

    // Location alone also cannot silently exempt an actively declared plan.
    write(root, 'docs/review-task/history/IMPLEMENTATION_PLAN.md', `# Still current\n${metadata}\n\n## Results\n\n8 failed.\n`);
    const {result, report} = inspect(root, true);
    assert.equal(result.status, 0);
    assert.equal(report.advisory, true);
    for (const type of ['implementation-plan-structure', 'implementation-plan-history', 'implementation-plan-detail']) {
        assert.ok(report.errors.some(error => error.path === file && error.type === type), type);
    }
    assert.ok(report.errors.some(error => error.path === 'docs/review-task/history/IMPLEMENTATION_PLAN.md'
        && error.type === 'implementation-plan-history'));
    assert.equal(report.summary.implementationPlans, 2);
    assert.equal(fs.readFileSync(path.join(root, file), 'utf8'), mixed);

    // A receipt-only historical payload remains recognizable without a table,
    // timestamp or result count; future output paths in the positive case remain valid.
    write(root, file, `# Mixed plan\n${metadata}\n\n## Current status\n\nOriginal receipt: artifacts/run/receipt.json\n\n## Planned phases\n\n### Step 1 — Continue\n\nStatus: pending. Review the actual owner.\n`);
    assert.ok(inspect(root).report.errors.some(error => error.path === file && error.type === 'implementation-plan-history'));
});

/**
 * Remove or corrupt configured plan limits/phase syntax in turn.
 * Require explicit invalid-config findings without silently disabling active-plan review or changing delivery status.
 */
test('missing or invalid plan review configuration remains an explicit advisory finding', t => {
    const root = fixture(t);
    const file = path.join(root, 'docs/policies/documentation-check.json');
    const config = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const rules of [undefined, {...config.implementationPlans, maxSectionWords: 0},
        {...config.implementationPlans, phaseHeadingPattern: '['}]) {
        write(root, 'docs/policies/documentation-check.json', JSON.stringify({...config, implementationPlans: rules}));
        const {result, report} = inspect(root);
        assert.equal(result.status, 0);
        assert.equal(report.advisory, true);
        assert.ok(report.errors.some(error => error.type === 'invalid-implementation-plan-config'));
    }
});

/**
 * Discover valid optional profiles before any optional replacement manifest is created.
 * Require no findings/overlay or generated file, preserving absence as a normal preparation state.
 */
test('optional profiles and declared replacement manifests may be absent without findings', t => {
    const root = fixture(t);
    writeTaskProfile(root, 'docs/operations-review');
    writeTaskProfile(root, 'docs/second-review', 'replacement-manifest: missing.json');
    const {result, report} = inspect(root, true);
    assert.equal(result.status, 0);
    assert.equal(report.summary.totalErrors, 0);
    assert.equal(report.summary.taskProfiles, 2);
    assert.equal(report.summary.stagedReplacements, 0);
    assert.equal(fs.existsSync(path.join(root, 'docs/second-review/missing.json')), false);
});

/**
 * Map owned guide candidates to final paths and resolve their local references against staged counterpart bytes.
 * Require the overlay only for candidates; a later missing live-guide link must still fail independently.
 */
test('an alternate profile resolves candidate links at final locations using staged counterparts', t => {
    const root = fixture(t);
    const directory = 'docs/operations-review';
    writeTaskProfile(root, directory, 'staging-directory: candidates\nreplacement-manifest: replacements.json');
    write(root, `${directory}/candidates/architecture.md`, `# Architecture\n${metadata}\n\n[Development](DEVELOPMENT.md)\n[Project](../README.md)\n`);
    write(root, `${directory}/candidates/development.md`, `# Development\n${metadata}\n\n[Architecture](ARCHITECTURE.md)\n`);
    const entryMetadata = metadata.replace('audience: test fixture', 'audience: developers; operators; end users');
    write(root, `${directory}/candidates/PROJECT.md`, `# Project\n${entryMetadata}\n`);
    write(root, `${directory}/replacements.json`, JSON.stringify({replacements: [
            {source: `${directory}/candidates/architecture.md`, target: 'docs/ARCHITECTURE.md'},
            {source: `${directory}/candidates/development.md`, target: 'docs/DEVELOPMENT.md'},
            {source: `${directory}/candidates/PROJECT.md`, target: 'README.md'},
        ]}));
    write(root, `${directory}/NOTES.md`, `# Review notes\n${metadata}\n`);
    const {report} = inspect(root, true);
    assert.equal(report.summary.totalErrors, 0, JSON.stringify(report.errors));
    assert.equal(report.summary.taskProfiles, 1);
    assert.equal(report.summary.stagedReplacements, 3);
    assert.equal(fs.existsSync(path.join(root, 'docs/DEVELOPMENT.md')), false);

    // A future counterpart cannot make the same missing current guide usable now.
    fs.appendFileSync(path.join(root, 'README.md'), '\n[Live development guide](docs/DEVELOPMENT.md)\n');
    const live = inspect(root).report;
    assert.ok(live.errors.some(error => error.type === 'broken-link' && error.path === 'README.md'));
});

/**
 * Map prose and asset candidates into unclassified or canonical policy/decision/runtime Help owners.
 * Require each actual ownership finding, including non-Markdown assets, rather than allowing the map to reclassify source authority.
 */
test('mapped candidates cannot hide an unapproved root document or stage canonical governance and Help', t => {
    const root = fixture(t);
    const directory = 'docs/entry-review';
    writeTaskProfile(root, directory, 'replacement-manifest: replacements.json\nstaging-directory: candidates');
    const replacements = [
        {source: `${directory}/candidates/PLAN.md`, target: 'docs/UNAPPROVED_PLAN.md'},
        {source: `${directory}/candidates/DECISION.md`, target: 'docs/decisions/DEC-999-SAMPLE.md'},
        {source: `${directory}/candidates/POLICY.md`, target: 'docs/policies/EXTRA_POLICY.md'},
        {source: `${directory}/candidates/HELP.md`, target: 'docs/user-guide/TASK.md'},
        {source: `${directory}/candidates/FIGURE.png`, target: 'docs/user-guide/assets/STAGED.png'},
    ];
    for (const replacement of replacements) write(root, replacement.source, `# Candidate\n${metadata}\n`);
    write(root, `${directory}/replacements.json`, JSON.stringify({replacements}));
    const {result, report} = inspect(root);
    assert.equal(result.status, 0);
    for (const type of ['unclassified-document', 'misplaced-decision-document', 'misplaced-governance-document', 'misplaced-user-help-document']) {
        assert.ok(report.errors.some(error => error.type === type), type);
    }
    assert.ok(report.errors.some(error => error.type === 'misplaced-user-help-document'
        && error.path === `${directory}/candidates/FIGURE.png`));
});

/**
 * Provide an incomplete profile and unreadable replacement JSON in the same corpus.
 * Require explicit declaration/map findings and no selected staged replacement while retaining advisory process status.
 */
test('malformed profiles and replacement JSON remain advisory and grant no overlay', t => {
    const root = fixture(t);
    write(root, 'docs/incomplete-review/PROFILE.md', `# Incomplete profile\n${metadata}\n`);
    writeTaskProfile(root, 'docs/json-review', 'replacement-manifest: replacements.json');
    write(root, 'docs/json-review/replacements.json', '{not-json');
    const {result, report} = inspect(root);
    assert.equal(result.status, 0);
    assert.ok(report.errors.some(error => error.type === 'invalid-task-profile'));
    assert.ok(report.errors.some(error => error.type === 'invalid-profile-replacement-map'));
    assert.equal(report.summary.stagedReplacements, 0);
});

/**
 * Vary staged source/target traversal, drive-relative/stream/backslash paths and malformed records.
 * Require each unsafe map to publish no overlay, including a manifest path escaping its own profile.
 */
test('escaping and noncanonical replacement paths cannot select outside files or an overlay', t => {
    const root = fixture(t);
    const directory = 'docs/path-review';
    writeTaskProfile(root, directory, 'replacement-manifest: replacements.json\nstaging-directory: candidates');
    write(root, `${directory}/candidates/GUIDE.md`, `# Candidate\n${metadata}\n`);
    write(root, 'docs/features/OUTSIDE.md', `# Outside\n${metadata}\n`);
    const unsafeEntries = [
        {source: `${directory}/candidates/../candidates/GUIDE.md`, target: 'docs/DEVELOPMENT.md'},
        {source: 'docs/features/OUTSIDE.md', target: 'docs/DEVELOPMENT.md'},
        {source: `${directory}/candidates/GUIDE.md`, target: '../OUTSIDE.md'},
        {source: `${directory}/candidates/GUIDE.md`, target: 'C:OUTSIDE.md'},
        {source: `${directory}/candidates/GUIDE.md`, target: 'docs/DEVELOPMENT.md:stream'},
        {source: `${directory}/candidates/GUIDE.md`, target: 'docs\\DEVELOPMENT.md'},
        null,
    ];
    for (const entry of unsafeEntries) {
        write(root, `${directory}/replacements.json`, JSON.stringify({replacements: [entry]}));
        const {result, report} = inspect(root);
        assert.equal(result.status, 0);
        assert.ok(report.errors.some(error => error.type === 'invalid-profile-replacement-map'), JSON.stringify(entry));
        assert.equal(report.summary.stagedReplacements, 0);
    }

    writeTaskProfile(root, directory, 'replacement-manifest: ../outside.json');
    expectError(root, 'invalid-profile-replacement-map');
});

/**
 * Create cross-profile and same-profile destination collisions around an otherwise valid unaffected candidate.
 * Require duplicate findings and no arbitrary winner, preserving only independent nonconflicting overlay ownership.
 */
test('duplicate replacement destinations within and across profiles have no selected winner', t => {
    const root = fixture(t);
    const directories = ['docs/first-review', 'docs/second-review'];
    for (const directory of directories) {
        writeTaskProfile(root, directory, 'replacement-manifest: replacements.json\nstaging-directory: candidates');
        write(root, `${directory}/candidates/GUIDE.md`, `# Candidate\n${metadata}\n`);
        write(root, `${directory}/replacements.json`, JSON.stringify({replacements: [
                {source: `${directory}/candidates/GUIDE.md`, target: 'docs/DEVELOPMENT.md'},
            ]}));
    }
    const conflicting = inspect(root).report;
    assert.ok(conflicting.errors.some(error => error.type === 'duplicate-profile-replacement'));
    assert.equal(conflicting.summary.stagedReplacements, 0);

    const directory = directories[0];
    write(root, `${directory}/candidates/SECOND.md`, `# Second candidate\n${metadata}\n`);
    write(root, `${directory}/replacements.json`, JSON.stringify({replacements: [
            {source: `${directory}/candidates/GUIDE.md`, target: 'docs/ARCHITECTURE.md'},
            {source: `${directory}/candidates/SECOND.md`, target: 'docs/ARCHITECTURE.md'},
        ]}));
    const duplicate = inspect(root).report;
    assert.ok(duplicate.errors.some(error => error.type === 'duplicate-profile-replacement'));
    assert.equal(duplicate.summary.stagedReplacements, 1); // Only the unaffected second profile contributes.
});

/**
 * On Windows, resolve case-aliased staged counterparts and then repeat one physical source under another spelling.
 * Require shared lookup identity and complete conflicting-map rejection; other platforms preserve the explicit case witness skip.
 */
test('Windows case aliases share candidate, counterpart and duplicate-source keys', {skip: process.platform !== 'win32'}, t => {
    const root = fixture(t);
    const directory = 'docs/case-review';
    writeTaskProfile(root, directory, 'replacement-manifest: replacements.json\nstaging-directory: candidates');
    write(root, `${directory}/candidates/ARCHITECTURE.md`, `# Architecture\n${metadata}\n\n[Development](development.md)\n`);
    write(root, `${directory}/candidates/DEVELOPMENT.md`, `# Development\n${metadata}\n`);
    const replacements = [
        {source: `${directory}/candidates/architecture.md`, target: 'docs/ARCHITECTURE.md'},
        {source: `${directory}/candidates/DEVELOPMENT.md`, target: 'docs/DEVELOPMENT.md'},
    ];
    write(root, `${directory}/replacements.json`, JSON.stringify({replacements}));
    assert.equal(inspect(root).report.summary.totalErrors, 0);

    // The same Windows file cannot quietly become a second source owner.
    replacements.push({source: `${directory}/candidates/development.md`, target: 'docs/TESTING_GUIDE.md'});
    write(root, `${directory}/replacements.json`, JSON.stringify({replacements}));
    const {result, report} = inspect(root);
    assert.equal(result.status, 0);
    assert.ok(report.errors.some(error => error.type === 'duplicate-profile-replacement'));
    assert.equal(report.summary.stagedReplacements, 0);
});

/**
 * Add a decision claiming a retired Help source alias and inspect the actual advisory finding.
 * Require unchanged governing configuration and decision bytes so diagnostics cannot silently resolve policy conflicts.
 */
test('decision/source conflicts are reported without rewriting the policy configuration or record', t => {
    const root = fixture(t);
    const configPath = path.join(root, 'docs/policies/documentation-check.json');
    const before = fs.readFileSync(configPath, 'utf8');
    const record = 'docs/decisions/DEC-999-HELP-SOURCE.md';
    const content = `# Conflicting source decision\n${metadata}\n\nA source proposes docs/user-docs.\n`;
    write(root, record, content);
    expectError(root, 'ambiguous-user-guide-path');
    assert.equal(fs.readFileSync(configPath, 'utf8'), before);
    assert.equal(fs.readFileSync(path.join(root, record), 'utf8'), content);
});

/**
 * Build a synthetic fixed English Help corpus and actual checker dependencies in a fresh or already owned fixture tree.
 * Seed a referenced raster signature, metadata and publication comparison while optional extra prose supplies each case.
 * New roots register their own cleanup; reused structural roots keep their existing owner and retire only the legacy synthetic index.
 */
function helpFixture(t, extra = '', existingRoot) {
    const root = existingRoot ?? fs.mkdtempSync(path.join(os.tmpdir(), 'surveyor-help-check-'));
    if (!existingRoot) t.after(() => fs.rmSync(root, {recursive: true, force: true}));

    // The structural baseline's legacy synthetic index is not this corpus.
    if (existingRoot) fs.rmSync(path.join(root, 'docs/user-guide/README.md'), {force: true});
    write(root, 'scripts/check-help-documentation.mjs', fs.readFileSync(helpScript));
    write(root, 'src/common/lib/helpPolicy.ts', fs.readFileSync(path.join(repository, 'src/common/lib/helpPolicy.ts')));
    write(root, 'scripts/check-documentation.mjs', fs.readFileSync(script));
    write(root, 'docs/user-guide/en/README.md', `# Help\n${metadata}\n\n![Test diagram](assets/test.png)\n${extra}\n`);
    write(root, 'docs/user-guide/en/assets/test.png', Buffer.from('89504e470d0a1a0a', 'hex'));
    write(root, 'src/backend/controller/helpController.ts', "'docs', 'user-guide'\nvalidateTrustedHelpMarkdown\nresolveHelpAssetPath\nrenderTrustedHelpMarkdown\n");
    write(root, '.github/workflows/release.yml', 'cp -R docs release/docs\ndiff -qr docs/user-guide release/docs/user-guide\n');
    return root;
}

/**
 * Run the actual copied Help checker inside its fixture and parse its structured advisory stdout.
 * Require no stderr before returning native result/report, so unexpected execution failure cannot be mistaken for ordinary Help findings.
 */
function inspectHelp(root) {
    const result = run(path.join(root, 'scripts/check-help-documentation.mjs'), [], root);
    assert.equal(result.stderr, '', result.stderr);
    const report = JSON.parse(result.stdout);
    return {result, report};
}

/**
 * Run the copied actual Help checker on safe local/external links, literal code and a referenced packaged raster.
 * Require structured clean advisory output and the expected inspected image count without starting an HTTP application.
 */
test('help checker is parseable and accepts metadata, safe links and packaged images', t => {
    const root = helpFixture(t, '[Guide](README.md)\n[Safe](https://example.test/guide)\n`<script>literal</script>`');
    const {result, report} = inspectHelp(root);
    assert.equal(result.status, 0, result.stdout);
    assert.equal(report.ok, true);
    assert.equal(report.imagesChecked, 1);
});

for (const [name, markdown] of [
    ['raw HTML', '<script>alert(1)</script>'],
    ['JavaScript URI', '[Bad](javascript:alert)'],
    ['protocol-relative URI', '[Bad](//example.test/bad)'],
    ['control characters', '[Bad](java\tscript:alert)'],
    ['remote image', '![Bad](https://example.test/image.png)'],
    ['empty image alt text', '![](assets/test.png)'],
    ['missing image', '![Bad](assets/missing.png)'],
    ['SVG image', '![Bad](assets/untrusted.svg)'],
    ['guide outside fixed root', '[Bad](../ARCHITECTURE.md)'],
]) {

    /**
     * Run each supplied unsafe Markdown/URI/asset fixture through the actual Help checker.
     * Every declared rejection category must produce structured nonclean findings while preserving the diagnostic's advisory exit.
     */
    test(`help checker rejects ${name}`, t => {
        const {result, report} = inspectHelp(helpFixture(t, markdown));
        assert.equal(result.status, 0);
        assert.equal(report.ok, false);
        assert.ok(report.errors.length > 0);
    });
}

/**
 * Remove the owned synthetic Help corpus before invoking the real checker.
 * Require structured nonclean evidence with its defined advisory exit instead of a fabricated empty successful corpus.
 */
test('missing help root is a structured finding with an advisory exit', t => {
    const root = helpFixture(t);
    fs.rmSync(path.join(root, 'docs/user-guide'), {recursive: true});
    const {result, report} = inspectHelp(root);
    assert.equal(result.status, 0);
    assert.equal(report.ok, false);
});

/**
 * Add one local raster file that no maintained fixture article references.
 * Require the actual unused-asset finding without deleting or automatically classifying the file.
 */
test('unreferenced help assets remain visible findings', t => {
    const root = helpFixture(t);
    write(root, 'docs/user-guide/en/assets/unused.png', Buffer.from([1]));
    const {result, report} = inspectHelp(root);
    assert.equal(result.status, 0);
    assert.ok(report.errors.some(error => error.message.includes('not referenced')));
});

/**
 * Provide English articles/assets and incomplete translated article/figure references.
 * Require every corpus to be scanned, explicit complete-article fallback warnings and English asset counts owned only by English prose.
 */
test('help report scans each corpus and discloses whole-article English fallback without borrowing figures', t => {
    const root = helpFixture(t);
    write(root, 'docs/user-guide/en/README.md', `# English Help\n${metadata}\n\n![English figure](assets/test.png)\n`);
    write(root, 'docs/user-guide/en/TASK.md', `# English task\n${metadata}\n\nTake an item.\n`);
    write(root, 'docs/user-guide/de/README.md', `# Hilfe\n${metadata}\n\n[Aufgabe](TASK.md)\n![Abbildung](assets/test.png)\n`);
    const {result, report} = inspectHelp(root);
    assert.equal(result.status, 0);
    assert.equal(report.ok, true, JSON.stringify(report.errors));
    assert.equal(report.markdownFiles, 3);
    assert.deepEqual(report.corpora.map(corpus => corpus.directory), ['docs/user-guide/de', 'docs/user-guide/en']);
    assert.ok(report.warnings.some(warning => warning.message.includes('TASK.md')));
    assert.ok(report.warnings.some(warning => warning.message.includes('assets/test.png')));
    assert.ok(report.warnings.some(warning => warning.message.includes('complete article must fall back')));
    assert.equal(report.referencedAssets['docs/user-guide/en/assets/test.png'], 1);
});

/**
 * Add conflicting locale hints across article, inline/full-size figure, root, search and explicit topic links.
 * Require each local same-language policy finding, including duplicate locale parameters, rather than accepting passive fallback.
 */
test('localized article and figure queries cannot reference another language', t => {
    const root = helpFixture(t);
    write(root, 'docs/user-guide/en/README.md', `# Help\n${metadata}\n`);
    write(root, 'docs/user-guide/de/README.md', `# Hilfe\n${metadata}\n\n[Weiter](README.md?locale=en)\n![Abbildung](assets/test.png?locale=de&locale=en)\n[Vollbild](/help/assets/test.png?locale=en)\n[Index](/help?locale=en)\n[Suche](/help?search=1&q=task&locale=en)\n[Artikel](/help/packing_lists?locale=en)\n`);
    write(root, 'docs/user-guide/de/assets/test.png', Buffer.from([1]));
    const {result, report} = inspectHelp(root);
    assert.equal(result.status, 0);
    assert.equal(report.ok, false);
    assert.equal(report.errors.filter(error => error.message.includes('retain their own language')).length, 6);
});

/**
 * First resolve regional hints to their existing base corpus, then add a separately supported regional catalog and unsupported tag.
 * Require the first same-corpus references to pass and later distinct/unsupported source selections to fail explicitly.
 */
test('same-corpus regional hints remain valid while unsupported or distinct catalog hints reject', t => {
    const root = helpFixture(t);
    write(root, 'docs/user-guide/en/README.md', `# Help\n${metadata}\n\n[Index](/help?locale=en-US)\n![Figure](assets/test.png?locale=en-US)\n`);
    write(root, 'docs/user-guide/en/assets/test.png', Buffer.from([1]));
    write(root, 'docs/user-guide/de/README.md', `# Hilfe\n${metadata}\n\n[Index](/help?locale=de-DE)\n![Abbildung](assets/test.png?locale=de-DE)\n`);
    write(root, 'docs/user-guide/de/assets/test.png', Buffer.from([1]));
    const valid = inspectHelp(root).report;
    assert.equal(valid.ok, true, JSON.stringify(valid.errors));

    // A supported regional catalog is its own source even before its Help exists;
    // an unsupported tag must not pass merely because passive negotiation uses EN.
    write(root, 'src/common/locales/en-US.json', '{}');
    write(root, 'docs/user-guide/en/README.md', `# Help\n${metadata}\n\n[Regional](/help?locale=en-US)\n[Autre](/help?locale=fr)\n![Figure](assets/test.png)\n`);
    const invalid = inspectHelp(root).report;
    assert.equal(invalid.errors.filter(error => error.message.includes('retain their own language')).length, 2);
});

/**
 * Put raw HTML, outside-guide and cross-language asset traversal into translated prose with English content available.
 * Require concrete trust/source findings rather than hiding malformed translation behind English fallback.
 */
test('unsafe localized content and cross-corpus traversal remain findings even when English exists', t => {
    const root = helpFixture(t);
    write(root, 'docs/user-guide/en/README.md', `# English Help\n${metadata}\n`);
    write(root, 'docs/user-guide/en/assets/english.png', Buffer.from([1]));
    write(root, 'docs/user-guide/de/README.md', `# Hilfe\n${metadata}\n\n<script>unsafe()</script>\n[Andere](../README.md)\n[Vollbild](../en/assets/english.png)\n`);
    const {result, report} = inspectHelp(root);
    assert.equal(result.status, 0);
    assert.equal(report.ok, false);
    assert.ok(report.errors.some(error => error.file === 'docs/user-guide/de/README.md' && error.message.includes('Raw HTML')));
    assert.ok(report.errors.some(error => error.file === 'docs/user-guide/de/README.md' && error.message.includes('maintained guide')));
    assert.ok(report.errors.some(error => error.file === 'docs/user-guide/de/README.md' && error.message.includes('local packaged asset')));
});

/**
 * Replace a translated topic and asset directory with incompatible physical entry kinds.
 * Require regular-file/directory findings and no absent-topic fallback warning for the present malformed source.
 */
test('malformed localized entries remain findings rather than silently borrowing English', t => {
    const root = helpFixture(t);
    write(root, 'docs/user-guide/en/TASK.md', `# English task\n${metadata}\n`);
    write(root, 'docs/user-guide/de/README.md', `# Hilfe\n${metadata}\n\n[Aufgabe](TASK.md)\n`);
    fs.mkdirSync(path.join(root, 'docs/user-guide/de/TASK.md'));
    write(root, 'docs/user-guide/de/assets', 'Invalid asset directory');
    const {result, report} = inspectHelp(root);
    assert.equal(result.status, 0);
    assert.equal(report.ok, false);
    assert.ok(report.errors.some(error => error.file === 'docs/user-guide/de/TASK.md' && error.message.includes('regular files')));
    assert.ok(report.errors.some(error => error.file === 'docs/user-guide/de/assets' && error.message.includes('regular directory')));
    assert.ok(!report.warnings.some(warning => warning.message.includes('TASK.md')));
});

/**
 * Vary actual publisher presence, destination spelling, whole-doc versus Help-only copy and canonical comparison declaration.
 * Require structural publication wiring and independent exact Help comparison without executing packaging or certifying runtime copied bytes.
 */
test('Help publication accepts the real publisher declaration and still requires canonical byte comparison', t => {
    const root = helpFixture(t, '', fixture(t));
    const packageData = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    write(root, 'package.json', JSON.stringify({...packageData, type: 'module'}));
    const publish = 'node scripts/package-documentation.mjs --destination release/docs';
    const compare = 'diff -qr docs/user-guide release/docs/user-guide';
    write(root, '.github/workflows/release.yml', `${publish}\n${compare}\n`);
    assert.ok(inspectHelp(root).report.errors.some(error => error.message.includes('declare maintained documentation copying')));
    expectError(root, 'release-missing-user-guides');
    write(root, 'scripts/package-documentation.mjs', fs.readFileSync(path.join(repository, 'scripts/package-documentation.mjs')));
    assert.equal(inspectHelp(root).report.ok, true);
    assert.equal(inspect(root).report.errors.some(error => error.type === 'release-missing-user-guides'), false);
    write(root, '.github/workflows/release.yml', `node scripts/package-documentation.mjs --destination other/docs\n${compare}\n`);
    expectError(root, 'release-missing-user-guides');
    write(root, '.github/workflows/release.yml', 'cp -R docs release/docs\ndiff -qr docs/user-docs release/docs/user-docs\n');
    assert.ok(inspectHelp(root).report.errors.some(error => error.message.includes(compare)));
    write(root, '.github/workflows/release.yml', `${publish}\n`);
    assert.ok(inspectHelp(root).report.errors.some(error => error.message.includes(compare)));
    write(root, '.github/workflows/release.yml', `cp -R docs/user-guide release/docs/user-guide\n${compare}\n`);
    assert.ok(inspectHelp(root).report.errors.some(error => error.message.includes('declare maintained documentation copying')));
});
