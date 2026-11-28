/**
 * Owns the dependency-free trust classification shared by the Help renderer and advisory reader.
 * It recognizes reviewed raster extensions and external URI schemes, then exposes structured
 * issues for control characters, protocol-relative destinations and unsupported schemes after
 * character-reference decoding. Callers still confine relative paths to their fixed Help source
 * and decide how to present an issue; this module does not read files or render HTML.
 */

import type {HelpUriIssue} from '../../types/shared/HelpTypes';

const SAFE_SCHEMES = new Set(['http', 'https', 'mailto', 'tel']);
const RASTER_EXTENSIONS = new Set(['.gif', '.jpeg', '.jpg', '.png', '.webp']);

/**
 * Recognize the reviewed Help raster suffixes using a case-insensitive extension comparison.
 * The supplied extension includes its leading dot. A match does not validate a filename, inspect
 * content or confine its path; those responsibilities stay with the renderer/advisory caller.
 */
export function isHelpRasterExtension(extension: string): boolean {
    return RASTER_EXTENSIONS.has(extension.toLowerCase());
}

/**
 * Recognize an explicitly allowed external-scheme prefix on the supplied href.
 * Comparison ignores case and accepts only the shared http, https, mailto and tel prefixes.
 * Callers use this fact when rewriting already-admitted links; decoding and full URI issue
 * classification remain separate, so this prefix check alone is not trusted-source admission.
 */
export function hasSafeHelpScheme(href: string): boolean {
    const lower = href.toLowerCase();
    for (const scheme of SAFE_SCHEMES) if (lower.startsWith(`${scheme}:`)) return true;
    return false;
}

/**
 * Decode supported numeric and named character references before Help URI classification.
 * The supplied destination may conceal a scheme separator or control character through HTML
 * references. Hexadecimal/decimal code points and the listed colon/tab/newline/amp names are
 * expanded in order; invalid numeric code points retain String.fromCodePoint's RangeError.
 */
function decodeReferences(value: string): string {

    // Encodings must not conceal a forbidden scheme or separator.
    return value
        .replace(/&#x([0-9a-f]+);?/giu, (_match, code: string) => String.fromCodePoint(Number.parseInt(code, 16)))
        .replace(/&#([0-9]+);?/gu, (_match, code: string) => String.fromCodePoint(Number.parseInt(code, 10)))
        .replace(/&colon;/giu, ':')
        .replace(/&tab;/giu, '\t')
        .replace(/&newline;/giu, '\n')
        .replace(/&amp;/giu, '&');
}

/**
 * Classify a Help destination after trimming and decoding its supported character references.
 * Returns a structured issue for controls, protocol-relative prefixes or a disallowed scheme,
 * otherwise null. Whitespace is removed for the scheme probe so it cannot hide a forbidden
 * prefix. Empty/relative paths remain eligible for the caller's confinement checks, and invalid
 * numeric references may still throw during decoding rather than becoming a UI error here.
 */
export function classifyHelpUri(href: string): HelpUriIssue | null {
    const decoded = decodeReferences(href.trim());
    if (/[\u0000-\u001f\u007f]/u.test(decoded)) return {kind: 'control'};

    // Whitespace cannot hide protocol-relative paths or an unsafe scheme.
    const probe = decoded.replace(/[\s\u00a0]+/gu, '');
    if (probe.startsWith('//') || probe.startsWith('\\\\')) return {kind: 'protocol-relative'};
    const scheme = /^([a-z][a-z0-9+.-]*):/iu.exec(probe)?.[1];
    if (scheme && !SAFE_SCHEMES.has(scheme.toLowerCase())) return {kind: 'scheme', scheme};
    return null;
}
