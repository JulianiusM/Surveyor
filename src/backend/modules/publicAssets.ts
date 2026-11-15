/**
 * Owns confined delivery of the caller-configured public filesystem tree before application Session routes.
 * Express retains ordinary static parsing, methods, conditional/range responses and missing-file fallthrough.
 * Before delivery, real file and implicit-index paths must remain inside the configured literal root
 * without entering dependency trees through symlinks/junctions. Callers choose the actual public root;
 * this owner does not classify arbitrary directories, authenticate private files or rewrite request URLs.
 */

import express from 'express';
import type {RequestHandler} from 'express';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Test whether filename's current physical target stays within the configured public directory.
 * Compare realpathSync(filename) with path.resolve(directory), deliberately retaining the configured
 * root spelling so an aliased root cannot silently become another tree. Reject escape/absolute-relative
 * paths and node_modules segments, returning false on filesystem failure. This is a containment check,
 * not source existence stability, file-type validation or authorization to choose a different public root.
 */
export function isPublicFile(directory: string, filename: string): boolean {
    try {

        // Compare the actual file with the intended root rather than resolving
        // that root into a potentially private symlink destination as well.
        const relative = path.relative(path.resolve(directory), fs.realpathSync(filename));
        return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)
            && !relative.split(path.sep).some(segment => segment.toLowerCase() === 'node_modules');
    } catch { return false; }
}

/**
 * Create Express static middleware for directory with physical containment checks on existing targets.
 * Retain the resolved root and ordinary static handler. The returned handler checks decoded GET/HEAD
 * paths and any implicit index before delegation, preserving existing fallthrough and native parser
 * diagnostics. Construction reads no request and creates no Session; callers own the public-root selection.
 */
export function createPublicAssets(directory: string): RequestHandler {
    const root = path.resolve(directory);
    const original = express.static(root);

    /**
     * Admit one request's existing file and implicit index before the captured Express static handler runs.
     * Decode pathname once; malformed URI, other methods, NUL input or absent files retain ordinary static
     * handling. Existing escaping/redirected targets receive 404 no-store, otherwise delegate without changing
     * req.url. This checks current physical paths only; Express owns streaming and later file-change errors.
     */
    return function servePublicAsset(req, res, next): void {

        // Express remains responsible for malformed URI/method diagnostics. Decode
        // only its pathname once so encoded separators receive the same root check.
        let pathname: string;
        try { pathname = decodeURIComponent(req.url.split('?', 1)[0]!); }
        catch { original(req, res, next); return; }
        if (!['GET', 'HEAD'].includes(req.method) || pathname.includes('\0')) {
            original(req, res, next);
            return;
        }
        const filename = path.resolve(root, '.' + pathname);

        // An absent target cannot disclose a file. Preserve static fallthrough
        // instead of intercepting a legitimate document/API route at this layer.
        if (!fs.existsSync(filename)) { original(req, res, next); return; }
        if (!isPublicFile(root, filename)) {
            res.status(404).set('Cache-Control', 'no-store').end();
            return;
        }

        // Express may select index.html after a directory request. Check that
        // implicit filename too; validating the directory alone is insufficient.
        const index = path.join(filename, 'index.html');
        if (fs.existsSync(index) && !isPublicFile(root, index)) {
            res.status(404).set('Cache-Control', 'no-store').end();
            return;
        }
        original(req, res, next);
    };
}
