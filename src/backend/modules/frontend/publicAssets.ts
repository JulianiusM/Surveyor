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
import type {PublicAssetTarget} from '../../../types/server/FrontendServerTypes';

/**
 * Check whether a relative path names the public root or one of its descendants on this platform.
 */
function isWithinRoot(relative: string): boolean {
    return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

/** Check lexical containment before reading the filesystem, then classify the current physical target.
 * Retain the configured root spelling so a junction at the root cannot expose another tree. An absent
 * target can fall through to another route, while inaccessible or out-of-tree targets must never be served.
 */
function checkPublicTarget(root: string, filename: string): PublicAssetTarget {
    if (!isWithinRoot(path.relative(root, filename))) return 'denied';

    // Keep the apparent and physical path checks separate: an in-tree filename
    // can point through a link into a different tree or a dependency directory.
    try {
        const relative = path.relative(root, fs.realpathSync(filename));
        const withinPublicTree = isWithinRoot(relative)
            && !relative.split(path.sep).some(segment => segment.toLowerCase() === 'node_modules');
        return withinPublicTree ? 'contained' : 'denied';
    } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        return code === 'ENOENT' || code === 'ENOTDIR' ? 'missing' : 'denied';
    }
}

/** Test the current containment of one asset or compressed representation selected by a caller. */
export function isPublicFile(directory: string, filename: string): boolean {
    return checkPublicTarget(path.resolve(directory), filename) === 'contained';
}

/**
 * Create Express static middleware for directory with physical containment checks on existing targets.
 * Retain the resolved root and ordinary static handler. The returned handler checks decoded GET/HEAD
 * paths and any implicit index before delegation. A caller may require request admission before serving a
 * contained target. Missing files and a root without an index retain fallthrough to application routes.
 */
export function createPublicAssets(directory: string, admitFile?: RequestHandler): RequestHandler {
    const root = path.resolve(directory);
    const original = express.static(root);

    /**
     * Admit one request's existing file and implicit index before the captured Express static handler runs.
     * Decode Express's parsed pathname once and retain its handling of malformed input and other methods.
     * Absent files fall through, denied files receive 404 no-store, and Express streams admitted files
     * without a URL rewrite. The public root remains a deployment-owned tree.
     */
    return function servePublicAsset(req, res, next) {

        // Use the same parsed pathname as express.static. In particular, the
        // request target can contain an origin or query outside the pathname.
        let pathname: string;
        try { pathname = decodeURIComponent(req.path); }
        catch { original(req, res, next); return; }
        if (!['GET', 'HEAD'].includes(req.method) || pathname.includes('\0')) {
            original(req, res, next);
            return;
        }
        const filename = path.resolve(root, '.' + path.sep + pathname);

        // Fall through directly for missing files. Only a verified target may
        // reach the streaming handler, even if a file appears after this check.
        const target = checkPublicTarget(root, filename);
        if (target === 'missing') { next(); return; }
        if (target === 'denied') {
            res.status(404).set('Cache-Control', 'no-store').end();
            return;
        }

        // Express may select index.html after a directory request. Check that
        // implicit filename too; validating the directory alone is insufficient.
        const index = path.join(filename, 'index.html');
        const indexTarget = checkPublicTarget(root, index);
        if (indexTarget === 'denied') {
            res.status(404).set('Cache-Control', 'no-store').end();
            return;
        }

        // The application homepage can share this mount. A public root without
        // an index must not spend asset capacity or block the homepage route.
        if (!admitFile || (filename === root && indexTarget === 'missing')) {
            original(req, res, next);
            return;
        }

        /** Hand an admitted target to Express static or forward an admission failure to the app error handler. */
        return admitFile(req, res, function serveAdmittedAsset(error?: unknown): void {

            // An admission error belongs to the app's error pipeline. Only a
            // successful callback can begin a second handler's response.
            if (error) { next(error); return; }
            original(req, res, next);
        });
    };
}
