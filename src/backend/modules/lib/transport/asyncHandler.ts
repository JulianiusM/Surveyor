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
 * Adapts asynchronous Express handlers and parameter loaders to the shared middleware error chain.
 * The wrappers preserve the original request, response, next callback and matched parameter value,
 * converting returned rejection into next(error) without retrying, translating or deciding a response.
 * Synchronous invocation still occurs inside Express's normal wrapper call; promise fulfillment does
 * not automatically advance middleware. Controllers and loaders retain feature admission and side effects.
 */

import type {AsyncRequestCallback, AsyncParameterCallback} from '../../../../types/server/UtilTypes';
import {NextFunction, Request, Response} from 'express';

/**
 * Wrap fn as an Express request handler that forwards its returned promise rejection to next.
 * The returned adapter passes req/res/next unchanged and invokes fn immediately, then normalizes its
 * return through Promise.resolve. Fulfillment does not call next automatically; synchronous invocation
 * throws retain Express's ordinary handling, and this owner adds no retry, status translation or admission.
 */
export function asyncHandler(fn: AsyncRequestCallback) {

    // Preserve handler arguments and completion; no business retry or translation occurs.
    return (req: Request, res: Response, next: NextFunction) =>
        Promise.resolve(fn(req, res, next)).catch(next);
}

/**
 * Wrap fn as an Express parameter loader with the same rejection handoff as request handlers.
 * Forward req/res/next and the matched id unchanged, invoke immediately, and pass returned rejection
 * to next through Promise.resolve. The loader owns parameter interpretation and subsequent admission;
 * fulfillment does not advance middleware automatically or select a different resource on failure.
 */
export function asyncParamHandler(fn: AsyncParameterCallback) {

    // The matched ID remains the loader's input, independently of later admission.
    return (req: Request, res: Response, next: NextFunction, id: any) =>
        Promise.resolve(fn(req, res, next, id)).catch(next);
}
