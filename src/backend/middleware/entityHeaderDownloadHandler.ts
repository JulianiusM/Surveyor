// Controller-admitted header delivery is reusable HTTP middleware, not a route registry.
import type {EntityHeaderPathReader} from '../../types/EntityHeaderTypes';
import type {PermissionResourceType} from '../../types/PermissionPolicyTypes';
import type {RequestHandler} from 'express';
import fs from 'node:fs/promises';
import {captureApiActor} from '../modules/api/session';
import {asyncHandler} from '../modules/lib/asyncHandler';
import {APIError} from '../modules/lib/errors';
import type {SessionLike} from '../../types/PermissionTypes';
import settings from '../modules/settings';
import {resolveStoredFile} from '../modules/lib/fileCommons';
import {readPermissionHeaderPath} from '../modules/permissions/reading';

/** Normalized header transport for coherent route adoption: the same file confinement and delivery owner
 * consumes current ordinary Read. Merely constructing this adapter does not switch a legacy route. */
export function createPermissionHeaderHandler(type: PermissionResourceType): RequestHandler {
    return createHeaderHandler((id, session) => readPermissionHeaderPath({resource: {resourceType: type, resourceId: id}, session}));
}

/** Serve a domain-authorized header file with its stored MIME and private cache
 * policy. The calling domain supplies its controller read; this adapter owns
 * only application-relative file confinement and HTTP delivery. */
export function createHeaderHandler(read: EntityHeaderPathReader): RequestHandler {
    return asyncHandler(/** Read only the actor-admitted header path, constrain it
     * to configured storage, and retain distinct absent/unreadable diagnostics
     * before private file delivery. */
        async function downloadHeader(req, res) {
            const actor = await captureApiActor(req);
            const storedPath = await read(String(req.params.headerId), actor);
            // Resolve only beneath the configured header root before touching the file.
            const file = resolveStoredFile(settings.value.headerImgDir, storedPath);
            if (!file) throw new APIError('No image available', {}, 400);
            try { await fs.access(file, fs.constants.R_OK); }
            catch { throw new APIError('No image available', {}, 404); }
            res.set('Cache-Control', 'private, no-store').sendFile(file);
        });
}
