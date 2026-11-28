/**
 * Owns the application's API-version routing inventory and matching early-error dispatch.
 * The Express app mounts this router and its later error adapter at /api. Register each existing version's router and
 * problem handler together so errors raised before ordinary routing, including body-parser failures, use that same
 * version's wire boundary. The current version owns its endpoints/Problem envelope; unsupported version paths continue
 * through the application fallback without being reinterpreted as v1. This owner performs no feature admission or mutation.
 */

import {Router, type ErrorRequestHandler} from 'express';
import v1Router from './api/v1';
import {handleApiProblem} from '../modules/api/problem';

const router = Router();

// One version inventory wires normal routing and errors raised before a router
// can run, such as body-parser failures. The application root knows no version.
const versions = [{path: '/v1', router: v1Router, error: handleApiProblem}];
for (const version of versions) router.use(version.path, version.router);

/**
 * Forward an early API error to the handler registered for its actual API-relative version segment.
 * Use req.path, excluding query text, with the current case-insensitive exact-segment/prefix comparison. If no registered
 * version matches, pass the same error to next rather than manufacturing a v1 Problem. Otherwise return that version
 * handler's own completion with unchanged req/res/next, leaving classification, localization and delivery to that owner.
 */
export const handleApiError: ErrorRequestHandler = function handleApiError(error, req, res, next) {

    // Do not interpret an unsupported version as v1 or change its established
    // application fallback. Supported versions retain their own error contract.
    // Match the existing Express routers' case-insensitive path semantics as
    // well as exact segment boundaries; query text never selects a version.
    const pathname = req.path.toLowerCase();
    const version = versions.find(candidate => pathname === candidate.path || pathname.startsWith(candidate.path + '/'));
    if (!version) return next(error);

    // Preserve the selected handler's own completion; it retains classification, response and failure handling.
    return version.error(error, req, res, next);
};

export default router;
