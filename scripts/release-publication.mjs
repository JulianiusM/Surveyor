/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns the release workflow's tested-source verification, archive receipt and Git publication boundary.
 * Explicit commands compare the selected CI commit/branch, permit one version-only commit and validate its tag
 * and packaged source receipt before the publication command atomically pushes both references with a lease.
 * This operator/CI entry reports failures without publishing an incomplete version; it performs no deployment.
 */


import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';
import {createHash} from 'node:crypto';

/**
 * Redact recognized HTTP password/Authorization segments and configured GitHub token values from diagnostic text.
 * Return the remaining Git context so release failures can be investigated without replacing the original cause.
 * This is the declared diagnostic filter, not discovery of arbitrary secret values elsewhere in output.
 */
function redactCredentials(diagnostic) {

    // Remove recognizable credential-bearing forms before comparing configured token literals.
    let result = diagnostic.replace(/(https?:\/\/[^\s/:@]+:)[^\s@]+(@)/gu, '$1[REDACTED]$2')
        .replace(/(authorization:\s*(?:basic|bearer)\s+)[^\s]+/giu, '$1[REDACTED]');
    for (const value of [process.env.GITHUB_TOKEN, process.env.GH_TOKEN]) {
        if (value) result = result.replaceAll(value, '[REDACTED]');
    }
    return result;
}

/**
 * Run one internally assembled Git argument list synchronously in the release checkout and trim stdout.
 * The callers choose known verification/publication operations; failures preserve the operation name and
 * sanitized stderr or process message. No shell interpolation, interactive input or automatic retry is used.
 */
function git(args) {
    try {
        return execFileSync('git', args, {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim();
    } catch (error) {
        const diagnostic = error.stderr?.toString().trim() || error.message;
        throw new Error(`Release Git operation failed: ${args[0]}\n${redactCredentials(diagnostic)}`);
    }
}

/**
 * Resolve the tested revision and explicitly selected branch from the CI environment.
 * Validate their syntax and compare the actual remote branch with that revision; an advanced or mismatched
 * branch rejects before publication preparation. Return the same revision/reference for the later push lease.
 */
function releaseSource() {
    const revision = process.env.GITHUB_SHA;
    const reference = process.env.GITHUB_REF;
    if (!revision || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u.test(revision)) throw new Error('A tested commit is required');
    if (!reference?.startsWith('refs/heads/')) throw new Error('Release publication requires a selected branch');
    git(['check-ref-format', reference]);

    // Compare the remote branch, not a stale local tracking ref. The atomic push
    // repeats this comparison as a lease so an intervening advance is rejected.
    const remote = git(['ls-remote', '--exit-code', 'origin', reference]).split(/\s+/u);
    if (remote.length !== 2 || remote[1] !== reference || remote[0] !== revision) {
        throw new Error('Release branch advanced after CI; run verification again');
    }
    return {revision, reference};
}

/**
 * Verify that the release checkout still equals the selected tested source and has no tracked working changes.
 * Reuse remote-branch verification and report the confirmed revision; failure stops the caller before version
 * preparation/build. This command verifies identity and performs no version bump or Git publication itself.
 */
function verifySource() {
    const {revision} = releaseSource();
    if (git(['rev-parse', 'HEAD']) !== revision) throw new Error('Release checkout differs from the tested commit');
    git(['diff', '--quiet', 'HEAD']);
    console.log(`Verified tested release source ${revision}`);
}

/**
 * Compare file at the tested revision and current version commit as parsed package metadata.
 * Require the requested version, including the lockfile root package version when present, then compare every
 * remaining value. Formatting differences are immaterial; dependency/application changes reject the release.
 */
function assertVersionOnly(file, revision, version) {
    const before = JSON.parse(git(['show', `${revision}:${file}`]));
    const after = JSON.parse(git(['show', `HEAD:${file}`]));

    // Strip only the admitted version fields; deep comparison detects every other package change.
    if (after.version !== version) throw new Error(`${file} does not contain the requested release version`);
    delete before.version;
    delete after.version;
    if (file === 'package-lock.json' && before.packages?.[''] && after.packages?.['']) {
        if (after.packages[''].version !== version) throw new Error('Lockfile root version differs from the release');
        delete before.packages[''].version;
        delete after.packages[''].version;
    }
    if (!isDeepStrictEqual(before, after)) throw new Error(`Release bump changed more than ${file} version metadata`);
}

/**
 * Validate the locally prepared release commit/tag against the still-current tested branch.
 * Require one direct child commit containing only package version metadata, the selected version syntax,
 * a clean tracked tree and the matching tag. Return publication identities without pushing anything;
 * archive validation and actual remote publication belong to the later explicit publish operation.
 */
function preparedRelease() {
    const {revision, reference} = releaseSource();
    const version = process.env.RELEASE_VERSION;
    if (!version || !/^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/u.test(version)) throw new Error('A valid release version is required');

    // Local commit/tag creation before building is harmless; only this operation
    // may expose them. Refuse unexpected commits or uncommitted authored changes.
    if (git(['rev-parse', 'HEAD^']) !== revision) throw new Error('Release commit is not the tested commit plus one version bump');
    git(['diff', '--quiet', 'HEAD']);
    const changed = git(['diff', '--name-only', revision, 'HEAD']).split('\n');
    if (!changed.includes('package.json') || changed.some(file => !['package.json', 'package-lock.json'].includes(file))) {
        throw new Error('Release commit must contain only package version metadata');
    }
    for (const file of changed) assertVersionOnly(file, revision, version);
    const tag = `refs/tags/v${version}`;
    if (git(['rev-parse', `${tag}^{commit}`]) !== git(['rev-parse', 'HEAD'])) throw new Error('Release tag differs from the built commit');
    return {revision, reference, version, tag, buildRevision: git(['rev-parse', 'HEAD'])};
}

/**
 * Record tested revision, build revision and version in the staged release directory after validating local refs.
 * Packaging includes this operator receipt with the archive so publication can compare the archived bytes with
 * the prepared version commit. This operation writes the receipt and does not expose Git references remotely.
 */
function recordBuild() {
    const {revision, version, buildRevision} = preparedRelease();
    fs.writeFileSync(path.join('release', 'release-source.json'), JSON.stringify({testedRevision: revision, buildRevision, version}) + '\n');
}

/**
 * Publish the prepared version commit and tag only after inspecting their actual nonempty release archive.
 * Read its embedded receipt through tar, require exact tested/build/version identity and report the archive hash.
 * The final atomic Git push carries the tested-branch lease; any validation or publication failure propagates
 * instead of manufacturing success, replaying the command or deploying the application.
 */
function publishRelease() {
    const {revision, reference, version, tag, buildRevision} = preparedRelease();
    const archive = path.resolve('artifacts', `surveyor-v${version}.tar.gz`);
    if (!fs.statSync(archive, {throwIfNoEntry: false})?.isFile() || fs.statSync(archive).size === 0) {
        throw new Error('A complete nonempty release archive is required before publication');
    }

    // Inspect the actual archive, not an unarchived staging copy. A stale/wrong
    // package must not consume a public version even when local refs look valid.
    let source;
    try {
        source = JSON.parse(execFileSync('tar', ['-xOf', archive, './release-source.json'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}));
    } catch {
        throw new Error('Release archive has no readable source receipt');
    }

    // The receipt is checked before any public reference advances; Git enforces both updates together.
    if (!isDeepStrictEqual(source, {testedRevision: revision, buildRevision, version})) throw new Error('Release archive differs from the tested version commit');
    console.log(`Verified archive SHA-256 ${createHash('sha256').update(fs.readFileSync(archive)).digest('hex')}`);
    git(['push', '--atomic', `--force-with-lease=${reference}:${revision}`, 'origin', `HEAD:${reference}`, `${tag}:${tag}`]);
    console.log(`Published release ${version} from the tested source and its version-only commit`);
}

try {
    if (process.argv[2] === 'verify-source') verifySource();
    else if (process.argv[2] === 'record-build') recordBuild();
    else if (process.argv[2] === 'publish') publishRelease();
    else throw new Error('Expected verify-source, record-build or publish');
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
