/**
 * Bounds repeated reads of public frontend/Help assets and permission-admitted downloads before their feature work.
 * One process-local budget serves each group across its transports. Express uses the admitted proxy client IP and
 * groups IPv6 addresses. The counters do not identify a Session or grant file access.
 */

import rateLimit from 'express-rate-limit';
import {ApiProblem} from '../modules/api/errors';
import {handleApiProblem} from '../modules/api/problem';
import settings from '../modules/settings';

/** Let normal pages fetch asset bursts while keeping asset requests separate from private downloads. */
export const publicAssetLimiter = rateLimit({
    windowMs: settings.value.publicAssetWindowMinutes * 60_000,
    limit: settings.value.publicAssetClientLimit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: request => request.method !== 'GET' && request.method !== 'HEAD',

    /** End an exhausted asset request with the library's Retry-After and a small uncached response. */
    handler(_request, response) {
        response.status(429).set('Cache-Control', 'no-store').type('text/plain').send('Too many requests');
    },
});

/** Charge each protected binary request once across its document and versioned aliases. */
export const privateDownloadLimiter = rateLimit({
    windowMs: settings.value.privateDownloadWindowMinutes * 60_000,
    limit: settings.value.privateDownloadClientLimit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,

    /** Use the existing Problem response for temporary exhaustion without rendering a page or reading a file. */
    handler(request, response, next) {
        handleApiProblem(new ApiProblem('RATE_LIMITED'), request, response, next);
    },
});
