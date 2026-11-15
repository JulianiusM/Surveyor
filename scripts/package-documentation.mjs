#!/usr/bin/env node

/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy at http://www.apache.org/licenses/LICENSE-2.0
 */

/**
 * Owns the release workflow's advisory copy of maintained documentation into a fresh package directory.
 * Shared profile discovery identifies temporary task trees to omit while canonical guides, rules and runtime
 * Help retain their existing source owners. Staged copy/rename publishes a completed tree after freshness checks; errors remain
 * visible without changing application delivery, applying task instructions or rewriting documentation sources.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {fileURLToPath} from 'node:url';
import {discoverTaskProfiles, repositoryPathKey} from './check-documentation.mjs';

/**
 * Resolve the explicitly supplied root/destination options for one publication attempt.
 * Only those two path flags are accepted, and relative destinations resolve against the selected root.
 * Return normalized paths without creating them; destination safety and freshness are checked separately.
 */
function readOptions(argumentsList) {
    const options = {root: process.cwd(), destination: 'release/docs'};

    // Resolve path values only after recognizing their owning flags; no positional publication target is inferred.
    for (let index = 0; index < argumentsList.length; index += 1) {
        const argument = argumentsList[index];
        if (argument !== '--root' && argument !== '--destination') throw new Error(`Unknown argument: ${argument}`);
        const value = argumentsList[++index];
        if (!value) throw new Error(`${argument} requires a path`);
        options[argument.slice(2)] = value;
    }
    options.root = path.resolve(options.root);
    options.destination = path.resolve(options.root, options.destination);
    return options;
}

/**
 * Inspect existing ancestors of an absolute source/output path for symbolic-link redirection.
 * Stop at the first nonexistent component; later directory creation belongs to the caller after validation.
 * A detected link throws before copying or cleanup can follow it, and this inspection mutates no path.
 */
function assertPlainPath(absolute) {
    const filesystemRoot = path.parse(absolute).root;
    let current = filesystemRoot;
    for (const component of path.relative(filesystemRoot, absolute).split(path.sep)) {
        current = path.join(current, component);
        if (!fs.existsSync(current)) break;
        if (fs.lstatSync(current).isSymbolicLink()) throw new Error(`Redirected packaging path: ${current}`);
    }
}

/**
 * Require the selected destination to be a fresh contained path outside maintained docs and Git metadata.
 * Check lexical ownership and existing source/output ancestors before any mkdir or copy. An existing or
 * redirected destination rejects this attempt instead of overwriting another package or changing sources.
 */
function validateDestination(options) {

    // Lexical containment is checked separately from existing ancestor links and output freshness.
    const relative = path.relative(options.root, options.destination);
    if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
        throw new Error('Documentation destination must stay inside its workspace');
    }
    const owner = relative.split(path.sep)[0].toLowerCase();
    if (owner === 'docs' || owner === '.git') throw new Error('Documentation destination must be separate from maintained files');
    assertPlainPath(options.root);
    assertPlainPath(options.destination);
    if (fs.existsSync(options.destination)) throw new Error('Documentation destination already exists; existing content is preserved');
}

/**
 * Select temporary task directories from the shared discovery result using policy-owned canonical categories.
 * Inactive/malformed profile markers still identify temporary publication material; a canonical category is
 * retained even when a marker tries to reclassify it. Discovery findings remain available to the report owner.
 */
function publicationExclusions(config, discovery) {
    if (!Array.isArray(discovery.profileDirectories)) throw new Error('Profile declaration inventory is unavailable');
    const permanentDirectories = new Set(Object.values(config.documentClassification?.categories ?? {})
        .map(repositoryPathKey));
    const exclusions = [];

    // Canonical categories outrank profile classification so a marker cannot suppress maintained guides.
    for (const directory of discovery.profileDirectories) {
        if (!permanentDirectories.has(repositoryPathKey(directory))) exclusions.push(directory);
    }
    return exclusions;
}

/**
 * Copy the maintained source into an invocation-owned staging directory with the declared task-tree exclusions.
 * Preserve retained content and symlink representation, recheck destination freshness after copying, then rename
 * the completed docs tree into place. Outputs observed at either freshness check reject the attempt; the check
 * and rename are separate filesystem operations. Finally retire only this checked temporary directory without
 * rewriting source files.
 */
function copyDocumentation(options, source, exclusions) {

    // A private staging directory keeps partial copies out of the requested final destination.
    const destinationParent = path.dirname(options.destination);
    fs.mkdirSync(destinationParent, {recursive: true});
    const temporary = fs.mkdtempSync(path.join(destinationParent, '.documentation-package-'));
    const copied = path.join(temporary, 'docs');


    /**
     * Admit one copy candidate unless its repository-relative path belongs to an excluded task tree.
     * Exact directory or descendant matches are excluded together; other canonical content uses ordinary copying.
     */
    function includePublishedPath(absolute) {
        const relative = path.relative(options.root, absolute).split(path.sep).join('/');
        for (const directory of exclusions) {
            if (relative === directory || relative.startsWith(`${directory}/`)) return false;
        }
        return true;
    }

    try {
        fs.cpSync(source, copied, {recursive: true, dereference: false, filter: includePublishedPath});

        // Recheck after the copy: concurrent output creation must not be replaced.
        assertPlainPath(options.destination);
        if (fs.existsSync(options.destination)) throw new Error('Documentation destination changed while packaging');
        fs.renameSync(copied, options.destination);
    } finally {

        // This one freshly allocated directory is owned by this invocation.
        const relative = path.relative(destinationParent, temporary);
        if (!relative.startsWith('.documentation-package-') || relative.includes(path.sep)) {
            throw new Error('Temporary documentation directory escaped its owner');
        }
        assertPlainPath(temporary);
        fs.rmSync(temporary, {recursive: true, force: true});
    }
}

/**
 * Run one explicit documentation-copy attempt and report packaged, unavailable or incomplete advisory evidence.
 * Read current classification/profile declarations before copying; retain discovery findings in the result.
 * The outer catch/finally exposes failures while keeping this optional publication step's exit status zero.
 */
function main() {
    try {
        const options = readOptions(process.argv.slice(2));
        validateDestination(options);
        const source = path.join(options.root, 'docs');
        if (!fs.existsSync(source)) {
            console.log(JSON.stringify({advisory: true, status: 'unavailable', message: 'Documentation source is absent'}));
            return;
        }
        assertPlainPath(source);

        // Publication reads profile declarations for exclusion only; it never activates their task instructions.
        const config = JSON.parse(fs.readFileSync(path.join(source, 'policies/documentation-check.json'), 'utf8'));
        const discovery = discoverTaskProfiles(options.root, config);
        const exclusions = publicationExclusions(config, discovery);
        copyDocumentation(options, source, exclusions);
        console.log(JSON.stringify({advisory: true, status: discovery.errors.length ? 'findings' : 'packaged',
            destination: options.destination, excludedProfiles: exclusions, findings: discovery.errors}));
    } catch (error) {
        console.error(`Documentation packaging incomplete (advisory): ${error.message}`);
    } finally {
        process.exitCode = 0;
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
