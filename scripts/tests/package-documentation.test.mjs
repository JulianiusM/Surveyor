/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy at http://www.apache.org/licenses/LICENSE-2.0
 */

/**
 * Exercises the actual advisory documentation publisher on fresh synthetic policy, Help and optional-profile trees.
 * Cases compare retained canonical bytes, excluded temporary material and visible failures for owned/output/link conflicts.
 * The maintained corpus is read only for checker configuration; invocation-owned fixture paths and known links are
 * checked before cleanup, and no application build, test database or external publication participates.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';

// Exercise the real publisher, including the shared discovery import. None of
// these fixtures participates in application CI or reads the maintained corpus.
const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const script = path.join(repository, 'scripts/package-documentation.mjs');
const config = fs.readFileSync(path.join(repository, 'docs/policies/documentation-check.json'));
const metadata = `<!--
documentation-metadata
audience: maintainers
owner: documentation maintainers
status: current
last-verified: 2026-10-14
verification-baseline: docs-baseline-2026-09-06-ci-repair
verification-scope: isolated publication fixture
source-anchors: repository-tree
next-review: none
-->`;

/**
 * Write one synthetic file only after its resolved path remains beneath the supplied fresh fixture root.
 * Create required parents and preserve string/binary content exactly; escaping paths fail before any write.
 */
function write(root, relative, content) {
    const absolute = path.resolve(root, relative);
    assert.ok(absolute.startsWith(root + path.sep));
    fs.mkdirSync(path.dirname(absolute), {recursive: true});
    fs.writeFileSync(absolute, content);
}

/**
 * Create a private synthetic documentation tree and register its checked cleanup with the supplied test context.
 * Seed canonical governance/decision/general/Help bytes for each preservation oracle, retaining known directory links
 * separately so cleanup unlinks them before verifying and recursively removing only this invocation's owned root.
 */
function fixture(t) {
    const parent = path.join(repository, '.temp');
    fs.mkdirSync(parent, {recursive: true});
    const root = fs.mkdtempSync(path.join(parent, 'documentation-package-test-'));
    const links = [];

    /**
     * Unlink the fixture's exact recorded directory links, then verify its named plain child root before removal.
     * Hook failures remain test failures rather than permitting cleanup to follow a redirected outside directory.
     */
    t.after(function removeOwnedFixture() {
        for (const link of links) fs.unlinkSync(link);
        assert.ok(path.resolve(root).startsWith(path.resolve(parent) + path.sep));
        assert.ok(path.basename(root).startsWith('documentation-package-test-'));
        assert.equal(fs.lstatSync(root).isSymbolicLink(), false);
        fs.rmSync(root, {recursive: true, force: true});
    });
    write(root, 'docs/policies/documentation-check.json', config);
    write(root, 'docs/policies/RULES.md', `# Rules\n${metadata}\n`);
    write(root, 'docs/decisions/DEC-999-SAMPLE.md', `# Decision\n${metadata}\n`);
    write(root, 'docs/README.md', `# Current guides\n${metadata}\n`);
    for (const corpus of ['docs/user-guide', 'docs/user-guide/en', 'docs/user-guide/de']) {
        write(root, `${corpus}/README.md`, `# Help\n${metadata}\n`);
        write(root, `${corpus}/assets/figure.png`, Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]));
    }
    return {root, links};
}

/**
 * Add a synthetic optional profile marker and staged guide beneath the selected fixture directory.
 * Preserve configurable status to exercise current/historical exclusion without activating task instructions.
 */
function addProfile(root, directory, status = 'current') {
    const fields = metadata.replace('status: current', `status: ${status}`)
        .replace('next-review: none', 'next-review: none\nactivation-scope: fixture maintenance');
    write(root, `${directory}/PROFILE.md`, `# Optional profile\n${fields}\n`);
    write(root, `${directory}/staged/OPERATIONS.md`, '# Prospective operator guidance\n');
}

/**
 * Invoke the actual publisher against this fixture/destination and require natural successful advisory process completion.
 * Retain stdout/stderr for explicit packaged/findings/error assertions; zero exit alone does not certify a copied tree.
 * The fixed child timeout bounds this isolated CLI contract witness, independent of agent broad-run allowances.
 */
function run(root, destination = 'bundle/docs') {
    const result = spawnSync(process.execPath, [script, '--root', root, '--destination', destination], {
        encoding: 'utf8', timeout: 20000, windowsHide: true,
    });
    assert.ifError(result.error);
    assert.equal(result.signal, null);
    assert.equal(result.status, 0, result.stderr);
    return result;
}

/**
 * Compare every seeded canonical policy/decision/general/Help article and raster byte sequence with its package copy.
 * This shared oracle reads the actual publisher output rather than testing a simulated exclusion filter.
 */
function assertCanonicalBytes(root) {
    for (const relative of ['policies/documentation-check.json', 'policies/RULES.md',
        'decisions/DEC-999-SAMPLE.md', 'README.md', 'user-guide/README.md',
        'user-guide/assets/figure.png', 'user-guide/en/README.md', 'user-guide/en/assets/figure.png',
        'user-guide/de/README.md', 'user-guide/de/assets/figure.png']) {
        assert.deepEqual(fs.readFileSync(path.join(root, 'bundle/docs', relative)),
            fs.readFileSync(path.join(root, 'docs', relative)), relative);
    }
}

/**
 * Package an ordinary corpus with no optional profiles and require an empty exclusion inventory.
 * Compare actual canonical output bytes so missing profile declarations cannot suppress maintained documentation.
 */
test('no optional profiles preserves ordinary guides, active governance and every runtime Help corpus', function absentProfiles(t) {
    const {root} = fixture(t);
    const result = run(root);
    const report = JSON.parse(result.stdout);
    assert.equal(report.status, 'packaged');
    assert.deepEqual(report.excludedProfiles, []);
    assertCanonicalBytes(root);
});

/**
 * Add current, historical and malformed profile markers, then inspect the actual package and discovery findings.
 * All marked temporary trees must be absent while every canonical source byte survives unchanged.
 */
test('current, historical and malformed optional profile working directories are excluded', function temporaryProfiles(t) {
    const {root} = fixture(t);
    addProfile(root, 'docs/first-task');
    addProfile(root, 'docs/retired-task', 'historical');
    write(root, 'docs/incomplete-task/PROFILE.md', '# Incomplete declaration\n');
    write(root, 'docs/incomplete-task/staged/README.md', '# Future guidance\n');
    const report = JSON.parse(run(root).stdout);
    assert.equal(report.status, 'findings');
    assert.deepEqual(report.excludedProfiles.sort(), ['docs/first-task', 'docs/incomplete-task', 'docs/retired-task']);
    for (const directory of ['first-task', 'incomplete-task', 'retired-task']) {
        assert.equal(fs.existsSync(path.join(root, 'bundle/docs', directory)), false);
    }
    assertCanonicalBytes(root);
});

/**
 * Place conflicting markers at reserved policy/Help owners and a Windows case alias where applicable.
 * Require visible role-conflict findings with no exclusions and preserved canonical bytes, rather than trusting marker intent.
 */
test('a conflicting profile marker cannot suppress a canonical policy or runtime Help owner', function reservedOwners(t) {
    const {root} = fixture(t);
    addProfile(root, 'docs/policies');
    addProfile(root, 'docs/user-guide');
    if (process.platform === 'win32') {

        // Preserve a physical Windows casing witness in this same canonical-owner fixture.
        addProfile(root, 'docs/Features');
        write(root, 'docs/Features/reference.md', '# Durable feature reference\n');
    }
    const report = JSON.parse(run(root).stdout);
    assert.equal(report.status, 'findings');
    assert.deepEqual(report.excludedProfiles, []);

    /**
     * Recognize the specific canonical-owner classification failure in actual discovery findings.
     * Other findings cannot satisfy this required conflict oracle merely because the report is nonclean.
     */
    assert.ok(report.findings.some(function reservedProfileFinding(finding) {
        return finding.type === 'task-profile-role-conflict';
    }));
    assertCanonicalBytes(root);
    if (process.platform === 'win32') {
        assert.deepEqual(fs.readFileSync(path.join(root, 'bundle/docs/Features/reference.md')),
            fs.readFileSync(path.join(root, 'docs/Features/reference.md')));
    }
});

/**
 * Attempt publication over an existing package and into maintained docs, retaining their original bytes.
 * Require visible advisory errors and absence of the rejected child destination without interpreting zero exit as success.
 */
test('existing output and maintained docs destinations are untouched with visible advisory errors', function preservedDestinations(t) {
    const {root} = fixture(t);
    write(root, 'bundle/docs/owned.txt', 'original output');
    assert.match(run(root).stderr, /already exists/);
    assert.equal(fs.readFileSync(path.join(root, 'bundle/docs/owned.txt'), 'utf8'), 'original output');
    const original = fs.readFileSync(path.join(root, 'docs/README.md'));
    assert.match(run(root, 'docs/copied').stderr, /separate from maintained/);
    assert.deepEqual(fs.readFileSync(path.join(root, 'docs/README.md')), original);
    assert.equal(fs.existsSync(path.join(root, 'docs/copied')), false);
});

/**
 * Redirect the selected output parent through a fixture-owned symlink/junction and run the actual publisher.
 * Require rejection before the target directory receives content; the cleanup hook separately unlinks the known link.
 */
test('redirected output ancestors are rejected before any copy', function redirectedDestination(t) {
    const {root, links} = fixture(t);
    const outside = path.join(root, 'other-output');
    fs.mkdirSync(outside);
    const link = path.join(root, 'bundle');
    fs.symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
    links.push(link);
    assert.match(run(root).stderr, /Redirected packaging path/);
    assert.deepEqual(fs.readdirSync(outside), []);
});
