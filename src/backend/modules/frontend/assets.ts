/**
 * Serves installed public frontend assets using the build's manifest and prepared compressed representations.
 * Application /app requests reuse the public containment owner and Express static semantics. Manifest
 * paths identify only eligible JS/CSS/SVG text assets; accepted available Brotli/gzip sidecars may be
 * streamed without rewriting request URLs. Identity/range fallthrough and failed-stream handling remain
 * explicit, while private documents/API responses and source-development transformation stay elsewhere.
 */

import type {RequestHandler} from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {createPublicAssets, isPublicFile} from './publicAssets';
import type {FrontendManifestEntry} from '../../../types/server/FrontendServerTypes';

/**
 * Recognize exactly one bare br and gzip token each in the supplied Accept-Encoding text.
 * Trim/lowercase comma declarations and reject duplicate or weighted declarations for either token.
 * Return a tie-preference hint only; Express still negotiates accepted encodings, exclusions and wildcard
 * quality, and this predicate neither selects a file nor interprets other header parameters.
 */
function hasUnweightedBrotliAndGzip(header: string | undefined): boolean {
    const declarations = (header ?? '').split(',').map(value => value.trim().toLowerCase());

    // Both bare tokens mean q=1. Leave weighted or duplicated declarations to
    // Express rather than reinterpret a client's explicit encoding preferences.
    for (const encoding of ['br', 'gzip']) {
        const matches = declarations.filter(value => value.split(';', 1)[0]!.trim() === encoding);
        if (matches.length !== 1 || matches[0] !== encoding) return false;
    }
    return true;
}

/**
 * Build public frontend delivery for directory using its optional installed Vite manifest.
 * Resolve the root, retain ordinary confined static delivery and collect eligible manifest JS/CSS/SVG
 * paths after rejecting normalized-path escapes or ambiguous separators. Missing manifest is allowed
 * for source development. Return the captured negotiation handler without loading private responses,
 * opening a Session or dynamically searching another installed asset release.
 */
export function createFrontendAssets(directory: string): RequestHandler {
    const root = path.resolve(directory);
    const original = createPublicAssets(root);
    const authored = new Set<string>();
    const manifestPath = path.join(root, '.vite/manifest.json');

    // Development may start before an installed build exists. Its Vite middleware
    // remains the source owner, while absent built files retain normal fallthrough.
    if (fs.existsSync(manifestPath)) {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<string,
            FrontendManifestEntry>;
        for (const chunk of Object.values(manifest)) {
            for (const filename of [chunk.file, ...chunk.css ?? [], ...chunk.assets ?? []]) {

                // Vite owns these relative paths. Reject an unexpected escaping
                // manifest rather than permitting it to widen the static root.
                const normalized = path.posix.normalize(filename);
                if (normalized !== filename || filename.includes('\\') || path.posix.isAbsolute(filename) || path.win32.isAbsolute(filename)
                    || normalized.startsWith('../')) throw new Error('Invalid frontend asset manifest path');
                if (/\.(?:js|css|svg)$/u.test(filename)) authored.add('/' + filename);
            }
        }
    }

    /**
     * Deliver one manifest-owned GET/HEAD asset using the current accepted contained representation.
     * Other paths retain ordinary static behavior; Range with accepted identity also delegates unchanged.
     * Check original/sidecar containment, negotiate available encodings and preserve the explicit bare
     * br/gzip preference. Unsupported acceptance returns 406. Compressed sendFile disables encoded-byte
     * ranges and leaves req.url unchanged; the completion callback owns unstarted fallback/error handling.
     */
    return function serveFrontendAsset(req, res, next): void {
        const pathname = req.url.split('?', 1)[0]!;

        // Encoded spellings and Range requests keep Express's original parser and
        // byte-range contract. No request path is decoded into a second file owner.
        if (!['GET', 'HEAD'].includes(req.method) || !authored.has(pathname)) {
            original(req, res, next);
            return;
        }
        res.vary('Accept-Encoding');
        if (req.headers.range && req.acceptsEncodings('identity')) {
            original(req, res, next);
            return;
        }

        const filename = path.join(root, pathname.slice(1));
        if (!fs.existsSync(filename)) { original(req, res, next); return; }
        if (!isPublicFile(root, filename)) { original(req, res, next); return; }
        const available = ['identity'];
        if (isPublicFile(root, filename + '.gz')) available.unshift('gzip');
        if (isPublicFile(root, filename + '.br')) available.unshift('br');
        let accepted = req.acceptsEncodings(...available);
        if (!accepted) { res.status(406).end(); return; }

        // Both bare br/gzip declarations have equal preference. Prefer the
        // build-prepared Brotli representation for that explicit tie;
        // higher client weights, exclusions and wildcard negotiation stay intact.
        if (accepted === 'gzip' && available.includes('br')
            && hasUnweightedBrotliAndGzip(req.headers['accept-encoding'])) accepted = 'br';
        const extension = accepted === 'br' ? '.br' : accepted === 'gzip' ? '.gz' : '';

        // A build may omit a sidecar when encoding adds bytes. Keep original files
        // usable without precompression and verify the current original still exists.
        if (!extension) {
            original(req, res, next);
            return;
        }

        res.type(path.extname(filename)).set('Content-Encoding', accepted);

        // sendFile preserves HEAD/conditional delivery without rewriting req.url.
        // A client forbidding identity receives the full negotiated encoding;
        // its Range is ignored rather than applied to a different byte sequence.
        res.sendFile(filename + extension, {acceptRanges: false},

            /**
             * Handle completion of this negotiated compressed asset stream using its original static fallback.
             * Success needs no further action. Before headers start, clear selected representation headers and
             * delegate only when identity is accepted, otherwise respond 406. After headers start, pass the error
             * to Express without attempting a second response. This callback neither retries a command nor changes source ownership.
             */
            function sentFrontendAsset(error) {
                if (!error) return;

                // A release can remove an asset between selection and streaming. Let
                // the existing static/missing-asset owner report that delivery failure.
                if (!res.headersSent) {
                    for (const header of ['Content-Encoding', 'Content-Type', 'Content-Length', 'ETag',
                        'Last-Modified', 'Accept-Ranges', 'Content-Range']) res.removeHeader(header);
                    if (!req.acceptsEncodings('identity')) { res.status(406).end(); return; }
                    original(req, res, next);
                } else next(error);
            });
    };
}
