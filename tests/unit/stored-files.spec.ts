/**
 * Protects the existing lexical stored-file confinement contract used by configured upload roots.
 * Relative and absolute references share one resolver, including normalized internal parent segments and the
 * deliberate double-dot filename-prefix refusal.
 * Parent/sibling escape cases and absent-file/root references distinguish path admission from actual filesystem
 * existence or file-kind checks.
 * This suite performs no file creation, symlink inspection, response delivery or authorization decision.
 */

import {describe, expect, it} from 'vitest';
import path from 'node:path';
import {resolveStoredFile} from '../../src/backend/modules/lib/files/fileCommons';

/**
 * Protect configured stored-file path compatibility at the existing shared lexical resolver.
 * Cases compare actual resolved paths and literal refusal outcomes for internal normalization, parent/sibling escape and double-dot prefixes.
 * No files, symlinks, delivery handlers or permission state are created or inspected.
 */
describe('stored-file lexical confinement compatibility', () => {

    /**
     * Build an independent absolute root/header path and submit equivalent relative and absolute stored references.
     * Require the actual lexical resolver to return that path, including normalization of an internal nested parent segment.
     * Path equality proves lexical compatibility only, without observing file existence or physical containment.
     */
    it('resolves relative and absolute stored references through the same configured root', () => {
        const root = path.resolve('uploads/headers');
        const expected = path.join(root, 'header.png');

        // Equivalent spellings and an internal normalized parent segment must resolve to the independently constructed path.
        expect(resolveStoredFile('uploads/headers', 'uploads/headers/header.png')).toBe(expected);
        expect(resolveStoredFile(root, expected)).toBe(expected);
        expect(resolveStoredFile(root, path.join(root, 'nested', '..', 'header.png'))).toBe(expected);
    });

    /**
     * Submit a parent escape, a similarly prefixed sibling root and an internal double-dot filename.
     * Require null for each under the existing relative-path prefix rule, including its deliberate filename compatibility behavior.
     * The test preserves the shared guard rather than replacing it with filesystem or symlink policy.
     */
    it('retains parent/sibling rejection including the established double-dot filename prefix rule', () => {
        const root = path.resolve('uploads/headers');

        // The same lexical rule rejects real parent escape, similarly named siblings and double-dot file prefixes.
        expect(resolveStoredFile(root, path.join(root, '..', 'private.png'))).toBeNull();
        expect(resolveStoredFile(root, root + '-sibling/header.png')).toBeNull();
        expect(resolveStoredFile(root, path.join(root, '..header.png'))).toBeNull();
    });

    /**
     * Resolve both the configured directory itself and an absent-looking child path.
     * Require the actual lexical path results without checking existence, regular-file identity or permission.
     * Filesystem delivery callers retain those separate checks; this pure case creates no path on disk.
     */
    it('does not invent filesystem existence or file-kind decisions', () => {
        const root = path.resolve('uploads/headers');

        // Directory and absent-child references remain lexical results rather than invented file-kind or existence decisions.
        expect(resolveStoredFile(root, root)).toBe(root);
        expect(resolveStoredFile(root, path.join(root, 'absent.png'))).toBe(path.join(root, 'absent.png'));
    });
});
