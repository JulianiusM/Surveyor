/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Registers document-resource parameter admission and optional existing root preloading for Express routers.
 * Guest-flow document/header routers and retained Activity/Event exports share the exact UUID-shaped address check
 * before strict persistence lookup. Features deliberately choose whether to supply their current loader or keep all
 * existence/admission reads in the controller. A successful preload attaches that same row and any truthy loaded Event
 * to the request's resource map; it grants no visibility or command permission. JSON operation decoding, transactions,
 * parent disclosure and later document/output authorization retain their existing owners and failure order.
 */

import {NextFunction, Request, Response, Router} from 'express';
import {asyncParamHandler} from '../modules/lib/transport/asyncHandler';
import {ExpectedError} from '../modules/lib/errors';
import {isUuidIdentity} from '../modules/lib/identity/uuid';
import type {ResourceLoader} from '../../types/server/UtilTypes';

/**
 * Register param on router with this feature's optional getById loader and existing missing-root diagnostic.
 * entityType supplies the stable resource-map key and the literal not-found wording; the registration creates one
 * ExpectedError with severity error/status 404 for malformed addresses or absent loaded rows. Without a loader the
 * parameter still receives syntax admission, while the feature controller retains lookup and current authorization.
 * Registration performs no query itself and changes neither route order nor the loader's persistence scope.
 */
export function paramHandler(param: string, router: Router, getById: ResourceLoader | undefined, entityType: string) {

    // Bind one diagnostic identity to this registered feature parameter before requests arrive.
    handleParam(param, router, getById, entityType, new ExpectedError(`${entityType} not found`, 'error', 404));
}

/**
 * Install the asynchronous Express callback for the matched parameter name on the supplied router.
 * The callback forwards its actual request, response, next and id to handle with the captured optional loader, resource
 * key and error identity. asyncParamHandler retains the existing promise-rejection handoff; fulfillment advances only
 * when handle calls next. No second loader, response selection, actor capture or automatic retry is introduced here.
 */
function handleParam(param: string, router: Router, getById: ResourceLoader | undefined, entityName: string, error?: Error) {

    // Express supplies the actual matched value; the shared wrapper retains rejection handoff.
    router.param(param, asyncParamHandler(

        /**
         * Forward this parameter invocation to the captured syntax/preload owner with the exact Express arguments.
         * Await handle so loader or missing-root rejection reaches asyncParamHandler's existing next(error) path.
         * Successful advancement remains handle's decision; this callback adds no read, response or actor admission.
         */
        async (req: Request, res: Response, next: NextFunction, id: any) =>
            await handle(id, getById, entityName, req, res, next, error)
    ));
}

/**
 * Admit this matched id and optionally preload its actual root into req.resource before advancing with next.
 * Reject a value outside the shared exact UUID grammar before any getById call; with no supplied error that branch
 * instead advances unchanged. A missing loader also advances without a read. Otherwise await the one loader and use
 * the same error-or-next rule for an absent row. For a present row, preserve any resource map, assign entityName and
 * overwrite its Event entry only when the row supplies a truthy event relation; this does not clear an earlier Event
 * for an absent relation. Loader rejection propagates, and neither loading nor attachment grants downstream access.
 */
async function handle(
    id: any,
    getById: ResourceLoader | undefined,
    entityName: string,
    req: Request,
    res: Response,
    next: NextFunction,
    error?: Error,
) {

    // Document paths retain their existing 404 contract. Internal DBAL callers
    // still reject malformed UUIDs, while JSON routes keep generated decoding.
    if (!isUuidIdentity(id)) {
        if (error) throw error;
        return next();
    }

    // Syntax-only registration adds no read, preloading or transaction to flows
    // whose feature controller already owns existence and current admission.
    if (!getById) return next();

    // Only a configured loader owns existence here; its current row or failure is retained unchanged.
    let entity = undefined;
    if (id !== undefined) {
        entity = await getById(id);
    }
    if (!entity) {
        if (error) throw error;

        // Without a configured missing-root failure, leave resource state unchanged and advance.
        return next();
    }

    // Publish the same loaded row and truthy parent relation for later independently authorized handlers.
    req.resource = req.resource || {};
    req.resource[entityName] = entity;
    if (entity.event) {
        req.resource['event'] = entity.event;
    }
    return next();
}
