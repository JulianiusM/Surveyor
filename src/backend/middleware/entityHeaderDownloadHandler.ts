/**
 * Adapts an admitted feature header-path reader to the existing private binary HTTP delivery boundary.
 * Current guest-flow routers inject their real controller read; the normalized permission adapter prepares ordinary-Read
 * adoption without switching any route. Both use captured current actor evidence, the shared working-directory lexical
 * stored-file guard and a readability check before Express sendFile. Feature readers retain resource admission and stored
 * path ownership; this middleware adds no image write, grant, MIME catalogue, physical realpath/symlink proof or transaction.
 */

import type {EntityHeaderPathReader, EntityHeaderRequestPathReader} from '../../types/server/EntityTypes';
import type {PermissionResourceType} from '../../types/server/PermissionTypes';
import type {RequestHandler} from 'express';
import fs from 'node:fs/promises';
import {captureApiActor, captureApiSessionAdmission} from '../modules/api/session';
import {asyncHandler} from '../modules/lib/transport/asyncHandler';
import {APIError} from '../modules/lib/errors';

import settings from '../modules/settings';
import {resolveStoredFile} from '../modules/lib/files/fileCommons';
import {ordinaryPermissionSession, readPermissionHeaderPath} from '../modules/permissions/reading/reading';

/**
 * Construct header delivery for the supplied normalized permission resource type.
 * Adapt each headerId/current actor to the shared readPermissionHeaderPath resource request, whose ordinary Read owner
 * admits its original stored Session and internal path on the held source. Reuse the common confinement and HTTP delivery;
 * constructing this adapter alone does not register a route or replace any active legacy feature reader.
 */
export function createPermissionHeaderHandler(type: PermissionResourceType): RequestHandler {

    // Bind the original Session to the shared ordinary-Read owner before transport actor hydration can wait.
    return createHeaderDelivery(

        /**
         * Read this resource type's internal header path for the matched id and captured current actor.
         * The shared normalized reader retains ordinary Read and source-completeness admission.
         * Return its path or real failure without registering a route or supplying an editing grant.
         */
        async (id, req) => {
            const admission = captureApiSessionAdmission(req);
            const actor = await captureApiActor(req);
            return readPermissionHeaderPath({resource: {resourceType: type, resourceId: id},
                session: ordinaryPermissionSession(actor, admission)});
        });
}

/**
 * Create one Express handler around the supplied asynchronous domain-authorized stored-path read.
 * The reader receives the matched headerId and actual captured actor and retains its own absence/denial diagnostics.
 * Delivery then applies the existing lexical configured-directory guard, maps failed readability to 404 and streams the
 * file privately with Express's ordinary filename-derived content handling. This adapter performs no image mutation,
 * content sniffing, realpath/symlink validation or additional controller authorization.
 */
export function createHeaderHandler(read: EntityHeaderPathReader): RequestHandler {
    return createHeaderDelivery(async (id, req) => read(id, await captureApiActor(req)));
}

/** Deliver the path supplied by the request-specific admission callback through the common confined binary transport. */
function createHeaderDelivery(read: EntityHeaderRequestPathReader): RequestHandler {

    // Keep domain reading inside the normal asynchronous Express rejection boundary before any file delivery.
    return asyncHandler(

        /**
         * Deliver the matched header only after current actor capture and the injected feature read succeed.
         * Convert headerId to its existing string input, then resolve the returned stored path under configured header storage.
         * A rejected lexical path yields the existing 400; any failed R_OK check becomes the existing 404. Set private no-store
         * before Express sendFile; later stream/filesystem errors retain Express's normal error path. The access check neither
         * locks the file nor proves its physical containment, and this callback writes no bytes or database relation.
         */
        async function downloadHeader(req, res) {

            // The domain reader owns admission; no stored path reaches file resolution before that read succeeds.
            const storedPath = await read(String(req.params.headerId), req);

            // Apply the shared lexical working-directory guard before touching the returned file path.
            const file = resolveStoredFile(settings.value.headerImgDir, storedPath);
            if (!file) throw new APIError('No image available', {}, 400);

            // Preserve the existing unavailable-file diagnostic; this access check acquires no lock on later streaming.
            try { await fs.access(file, fs.constants.R_OK); }
            catch { throw new APIError('No image available', {}, 404); }

            // Private noncached delivery leaves MIME inference and subsequent stream failures with Express sendFile.
            res.set('Cache-Control', 'private, no-store').sendFile(file);
        });
}
