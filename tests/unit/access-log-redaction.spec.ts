/**
 * Protects public access-log diagnostics while replacing bearer credentials only at their recognized URL positions.
 * The cases preserve nonsecret spelling, query punctuation, malformed encodings and nested return destinations instead
 * of normalizing the entire URL.
 * A bundled copy of the production export runs in a heap-bounded child for deeply nested header-sized input, isolating
 * memory exhaustion from the test process.
 * This is formatter behavior coverage, not an HTTP logging integration or authorization test.
 */

import {describe, expect, it} from 'vitest';
import {redactAccessLogUrl} from '../../src/backend/modules/lib/transport/http';
import {buildSync} from 'esbuild';
import {execFileSync} from 'node:child_process';

/**
 * Inspect the actual access-log URL formatter at known capability path/query positions and nested return destinations.
 * Explicit expected strings preserve harmless spelling, punctuation and malformed diagnostics while masking selected secrets.
 * One bounded child exercises the bundled public production export; no logger middleware, HTTP request or capability admission runs.
 */
describe('full access URL with in-place secret redaction', () => {

    /**
     * Pass each explicit original/expected pair through the actual public URL redactor.
     * The matrix covers Guest login, User activation/reset, provider callback, versioned reset and Event registration capability positions.
     * Require exact retained public spelling and mask placement rather than reconstructing or normalizing the whole URL.
     */
    it.each([
        ['/guest/public-id/login/private-cap?next=%2fevent%2Fid&locale=de', '/guest/public-id/login/[REDACTED]?next=%2fevent%2Fid&locale=de'],
        ['/users/reset-password/encoded%2Fcap?view=all', '/users/reset-password/[REDACTED]?view=all'],
        ['/USERS/activate/private/extra-unmatched?x=one+two', '/USERS/activate/[REDACTED]/extra-unmatched?x=one+two'],
        ['/users/oidc/callback?code=secret&state=opaque&scope=a%20b&session_state=provider',
            '/users/oidc/callback?code=[REDACTED]&state=[REDACTED]&scope=a%20b&session_state=[REDACTED]'],
        ['/api/v1/auth/reset-password?token=%73ecret&&locale=de&token=second',
            '/api/v1/auth/reset-password?token=[REDACTED]&&locale=de&token=[REDACTED]'],
        ['/event/public-id?regToken=secret&view=all#anchor', '/event/public-id?regToken=[REDACTED]&view=all#anchor'],
        ['/api/v1/events/public-id/entry?view=guest&regToken=secret', '/api/v1/events/public-id/entry?view=guest&regToken=[REDACTED]'],
        ['/api/v1/overview/contributions?q=private+shift&type=activity&q=other',
            '/api/v1/overview/contributions?q=[REDACTED]&type=activity&q=[REDACTED]'],
    ])('redacts current capability positions in %s', (original, expected) => {
        expect(redactAccessLogUrl(original)).toBe(expected);
    });

    /**
     * Supply an independently written multiply encoded return destination containing one Event registration capability.
     * Require the exact nested mask while retaining percent-escape spelling, language and ordinary query data.
     * A separate malformed-escape Guest sample must still hide its capability without losing neighboring diagnostic text.
     */
    it('preserves every nonsecret byte inside encoded nested return destinations', () => {

        // Keep original and expected encoded spellings explicit rather than deriving the mask from production logic.
        const original = '/users/login?next=%2Fusers%2Flogin%3Fnext%3D%252Fevent%252Fid%253FregToken%253Dsecret%2526q%253Dcaf%2525c3%2525a9&locale=de';
        const expected = '/users/login?next=%2Fusers%2Flogin%3Fnext%3D%252Fevent%252Fid%253FregToken%253D[REDACTED]%2526q%253Dcaf%2525c3%2525a9&locale=de';
        expect(redactAccessLogUrl(original)).toBe(expected);

        // Malformed capability escapes retain surrounding harmless raw diagnostics after the exact mask.
        expect(redactAccessLogUrl('/users/login?next=%2fguest%2fname%2flogin%2fse%ZZcret%3fq%3dkeep%2bvalue'))
            .toBe('/users/login?next=%2fguest%2fname%2flogin%2f[REDACTED]%3fq%3dkeep%2bvalue');
    });

    /**
     * Pass three explicit harmless or malformed diagnostic URL strings through the real redactor.
     * Require exact original strings, including unrelated code/state/token names, empty fields, plus spelling and percent case.
     * These fields are not global secret names; masking depends on actual recognized route/query positions.
     */
    it('retains harmless query names, punctuation, encoding and malformed URL diagnostics', () => {

        // Compare each nonsecret example directly with its untouched original spelling.
        for (const original of ['/help?code=404&state=visible&token=ordinary-label', '/api/v1/overview?q=visible+title',
            '/missing?empty=&q=caf%c3%a9&&next=%2Fusers%2Flogin%3Fq%3Da%2520b', '/malformed/%ZZ?q=kept+as+typed']) {
            expect(redactAccessLogUrl(original)).toBe(original);
        }
    });

    /**
     * Bundle the actual public production redactor export in memory, then append the exact native child exercise.
     * Its 1900 nested return prefixes challenge both ordinary and malformed capability text with independently formed expected strings.
     * Require the redacted stdout marker under the unchanged 64-MiB heap flag, 8000-ms total child timeout and 1024-byte output limit.
     */
    it('redacts a header-sized deeply nested URL inside a bounded heap without dropping diagnostics', () => {

        // Bundle the actual public production export in memory. A bounded child
        // contains memory exhaustion if per-character mappings regress, without
        // relying on a timing ratio or copying its private implementation.
        const built = buildSync({stdin: {contents: "export {redactAccessLogUrl} from './src/backend/modules/lib/transport/http';",
                resolveDir: process.cwd()}, platform: 'node', format: 'cjs', bundle: true, write: false});

        // Append two independently expected nested-capability checks to the actual bundled export without copying its private algorithm.
        const exercise = built.outputFiles[0]!.text + `
const prefix = '/x?next='.repeat(1900);
for (const token of ['private', 'malformed%ZZprivate']) {
    const original = prefix + '/users/activate/' + token + '?retained=a%2fb';
    const expected = prefix + '/users/activate/[REDACTED]?retained=a%2fb';
    if (module.exports.redactAccessLogUrl(original) !== expected) process.exit(2);
}
process.stdout.write('redacted');`;

        // Require successful exact child output while retaining all existing process resource bounds.
        expect(execFileSync(process.execPath, ['--max-old-space-size=64'],
            {input: exercise, encoding: 'utf8', timeout: 8000, maxBuffer: 1024})).toBe('redacted');
    });
});
