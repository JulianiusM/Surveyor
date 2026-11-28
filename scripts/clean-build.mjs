/**
 * Owns the full build's cleanup of this checkout's generated dist tree.
 * Removing that fixed output before assembly prevents retired routes, views and browser assets from
 * surviving into a release. Partial build commands retain their own output ownership; this entry point
 * accepts no caller-selected deletion path and touches neither authored source nor application data.
 */

import {rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname, relative, resolve} from 'node:path';

/**
 * Derive the repository dist directory from this script and remove that generated tree.
 * The lexical containment assertion precedes recursive removal; filesystem failures propagate to the build.
 * There are no command-line target arguments, and no replacement output is published by this operation.
 */
async function cleanBuild() {

    // Derive the fixed output from this script, never the caller's working directory or input.
    const repository = resolve(dirname(fileURLToPath(import.meta.url)), '..');
    const output = resolve(repository, 'dist');
    if (relative(repository, output) !== 'dist') throw new Error('Build output must be the repository dist directory.');

    // Partial build commands retain their distinct outputs; only the full build invokes this cleanup.
    await rm(output, {recursive: true, force: true});
}

await cleanBuild();
