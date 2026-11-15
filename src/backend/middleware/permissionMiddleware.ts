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
 * Adapts retained Activity/Event print and download routes to the active legacy permission and stored-actor owners.
 * The optional login gate uses the same hydrated request actor as document admission and retains the established
 * account-or-guest redirect/flash path. Permission middleware converts actual loaded-resource getters into subjects
 * and admits only when one complete subject independently satisfies the requested mask and allowed parent fallback.
 * It never combines partial grants across roots, creates a permission source, mutates a policy or activates normalized
 * permission evaluation. Feature document admission, resource preloading and the final output builders remain separate.
 */

import type {PermissionSubjectGetter, EntityGetter, Subject, ErrorAdapter} from '../../types/server/PermissionTypes';
import {NextFunction, Request, Response} from 'express';
import {ExpectedError} from '../modules/lib/errors';
import {normalizeToArray} from '../modules/lib/util';
import {can} from '../modules/permissions/legacy/evaluation';
import {captureApiActor} from '../modules/api/session';

const expectedErrors: ErrorAdapter = {

    /**
     * Reject a completed legacy permission check with the retained document failure identity and wording.
     * Throw ExpectedError at severity error/status 403; no request values, failed subject or partial mask is exposed.
     * The outer document error chain owns presentation, and no alternate permission or retry follows this denial.
     */
    forbidden: () => {
        throw new ExpectedError("Not allowed", "error", 403);
    },
};

/**
 * Continue a retained output only when the captured current actor has both auth and Profile evidence.
 * Reuse captureApiActor's request-local hydrated result and existing stored-generation checks; optional serialized ORM
 * relations alone supply no substitute authority. Otherwise queue the established info flash and redirect to login.
 * A string query.next is interpolated as before, otherwise baseUrl plus path is used; this adapter adds no encoding
 * or return-target validation. Identity/login owners retain their own accepted destination handling, and actor/store
 * failure propagates instead of being converted into an anonymous redirect.
 */
export async function isLoggedIn(req: Request, res: Response, next: NextFunction) {

    // Document admission already captured this actor. Reuse it without treating
    // optional ORM relations serialized in the Session as current authority.
    const actor = await captureApiActor(req);
    if (actor.auth && actor.profile) return next();

    // Preserve the existing login prompt and raw return spelling; this adapter performs no destination admission.
    req.flash("info", "You must be logged in to access this site.");
    let nxt: string;
    if (typeof req.query.next === "string") {
        nxt = `?next=${req.query.next}`;
    } else {
        nxt = `?next=${req.baseUrl}${req.path}`;
    }
    res.redirect(`/users/login${nxt}`);
}

/**
 * Build a retained-output middleware from ordered subject getters, required legacy bits and a denial adapter.
 * For each request, capture the actual actor once, await each getter and evaluate that complete subject with can,
 * using the optional allowed parent masks unchanged. Stop on the first true result; otherwise call err.forbidden,
 * including for an empty getter list. The returned callback invokes next only on admission and propagates actor,
 * getter or source failures through its existing async path. It shares no accumulated mask, cross-request grant or transaction.
 */
function requirePermInternal(
    getSubjects: (PermissionSubjectGetter)[],
    requiredPerm: number,
    err: ErrorAdapter,
    requiredParentPerm?: number | number[],
) {

    /**
     * Evaluate the captured ordered getters for this actual request and hydrated actor before advancing next.
     * Await each whole-subject can result and stop at the first grant, without combining unsuccessful masks.
     * An empty or fully denied list invokes the captured error adapter; getter/actor/source failures retain rejection.
     */
    return async (req: Request, _res: Response, next: NextFunction) => {
        const actor = await captureApiActor(req);
        let ok = false;

        // Keep alternative roots independent: combining their masks here could
        // admit a document even when no individual subject grants its operation.
        for (const getSubject of getSubjects) {
            const subject = await getSubject(req);
            ok = await can(subject, actor, requiredPerm, requiredParentPerm)
            if (ok) break; // break early
        }

        // Denial stays with the selected adapter; only a complete grant advances the output route.
        if (!ok) {
            return err.forbidden();
        }
        next();
    };
}

/**
 * Wrap each supplied loaded-resource getter as a fresh asynchronous legacy entity-subject getter.
 * Retain array order and one closure per original getter; when admission later runs, pass its actual request and await
 * that getter's current descriptor, returning exactly kind entity plus that descriptor. This registration step reads
 * no resource and caches no row or permission; lookup failures remain actual failures rather than absent subjects.
 */
function transformEntityGetter(getEntity: EntityGetter[]) {
    const getters: (PermissionSubjectGetter)[] = [];

    // Resolve the matched request's loaded resource when admission runs; never
    // cache an entity or its authority across requests and actors.
    for (const getter of getEntity) {

        /**
         * Build the entity subject from this original getter when its actual request reaches permission admission.
         * Await the descriptor and retain it unchanged beneath kind entity; no source read happens at registration.
         * The new closure preserves getter order and failures rather than retaining a previously loaded request row.
         */
        getters.push(async (req: Request) => ({
            kind: 'entity',
            entity: (await getter(req))
        }))
    }
    return getters;
}

/**
 * Adapt one or several existing entity getters into the retained routes' complete-subject legacy permission gate.
 * Normalize the single/array input through the shared existing helper, wrap the getters and pass requiredPerm with the
 * one ExpectedError denial adapter. The internal evaluator keeps its normal same-required-bits parent fallback when
 * no alternative is supplied. This factory itself requires no Profile, opens no snapshot and grants no page or other
 * command merely because the output route has already admitted a document.
 */
export function requirePermission(getEntity: EntityGetter | EntityGetter[], requiredPerm: number) {

    // Route every getter through the same complete-subject evaluator and existing document denial identity.
    return requirePermInternal(transformEntityGetter(normalizeToArray(getEntity)), requiredPerm, expectedErrors);
}
