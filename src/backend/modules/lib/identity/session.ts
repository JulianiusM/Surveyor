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
 * Adapts the configured Express Session store to identity transaction and response-completion use cases.
 * Read/write wrappers retain the store's expiry, serialization and error semantics. Identity completion
 * can construct a detached Session whose inner saves deliberately defer to the enclosing transaction;
 * only that owner writes the transaction-bound store before commit and adopts the result after commit. A separate
 * Profile accessor requires an existing account or Guest branch but leaves source control checks to feature
 * admission. Save callbacks here acknowledge their supplied implementation, never universally prove commit.
 */

import type {IdentitySessionSaveCallback} from '../../../../types/server/IdentityTypes';
import type {Request} from 'express';
import type {SessionData, Store} from 'express-session';
import type {TypeormStore} from 'connect-typeorm';
import type {SessionLike} from '../../../../types/server/PermissionTypes';
import {APIError} from '../errors';

/**
 * Read sessionId through the caller's configured store without replacing a request's in-memory Session.
 * Return its SessionData or undefined for the library's absent/expired/destroyed result. Operational and
 * malformed-JSON errors reject unchanged, preserving the difference between actual absence and unavailable
 * identity evidence. The caller chooses the store/transaction; this adapter does not admit another actor.
 */
export function readStoredSession(store: Pick<Store, 'get'>, sessionId: string): Promise<SessionData | undefined> {
    return new Promise(

        /**
         * Bridge this store read's callback contract to the already returned promise.
         * Invoke get once with the captured sessionId and completion callback, preserving the store's own expiry
         * and decode behavior. The executor does not retry, hydrate domain relations or assign the decoded record
         * to the request; synchronous store throws are handled by Promise construction.
         */
        function readSession(resolve, reject) {

            // Library absence includes expired/destroyed sessions. Operational and
            // malformed-JSON failures remain errors rather than identity evidence.
            store.get(sessionId,

                /**
                 * Complete the pending read from the configured store's error and optional decoded record.
                 * Reject an actual error unchanged; otherwise normalize null/undefined absence to undefined and resolve
                 * the supplied record. This callback supplies no authentication/control verdict and performs no write
                 * or request adoption, including when the store reports an expired or destroyed session.
                 */
                function finishSessionRead(error, stored) {
                    if (error) reject(error);
                    else resolve(stored ?? undefined);
                });
        });
}

/**
 * Await one write of session under sessionId through the caller's bound TypeORM Session store.
 * Call its set contract directly rather than Express response autosave. Serialization/SQL errors reject
 * so an enclosing identity transaction can roll back related writes. The callback acknowledges this store
 * operation; durable commit still belongs to the caller's transaction owner.
 */
export function writeStoredSession(store: Pick<TypeormStore, 'set'>, sessionId: string, session: Request['session']): Promise<void> {
    return new Promise(

        /**
         * Invoke the supplied bound store's set operation once and bridge its callback to this promise.
         * Use the captured sessionId and Session payload, retaining serialization and transaction semantics of
         * that exact store. This executor neither opens another connection nor triggers Express autosave;
         * synchronous throws and callback errors reject the caller's pending write.
         */
        function writeSession(resolve, reject) {

            // A transaction-bound store keeps this write atomic with the controller's
            // guest/profile writes. Serialization and SQL failures must roll them back.
            store.set(sessionId, session,

                /**
                 * Settle the pending store write from its existing completion callback.
                 * Propagate a serialization/storage error unchanged or resolve successful set completion. This step
                 * does not commit an enclosing transaction, adopt the staged identity or start another save; those
                 * effects belong to the caller that supplied the transaction-bound store.
                 */
                function finishSessionWrite(error) {
                    if (error) reject(error);
                    else resolve();
                });
        });
}

/**
 * Build an isolated Express Session from fresh locked stored evidence for a pending identity completion.
 * Use req only for Session ID/store construction, JSON-detach nested stored values, and leave the original
 * request Session untouched on rollback. Replace staged save with a nonenumerable acknowledgment so
 * inner handlers cannot persist outside the enclosing transaction. The owner writes the bound store
 * before commit and adopts only after commit; staged-save acknowledgment cannot overwrite a newer actor.
 */
export function stageIdentitySession(req: Request, stored: Pick<SessionData, 'cookie'> & Partial<SessionData>): Request['session'] {

    // createSession only constructs the Cookie/Session objects. Its detached
    // request keeps the original response's authority untouched during rollback.
    const detachedRequest = {sessionID: req.sessionID, sessionStore: req.sessionStore} as Request;

    // Isolate nested values as well: rollback must not change the middleware's
    // original cookie, identity or flash through an aliased stored object.
    req.sessionStore.createSession(detachedRequest, JSON.parse(JSON.stringify(stored)) as SessionData);
    const staged = detachedRequest.session;

    /**
     * Acknowledge an inner staged Session save without writing the configured store.
     * Invoke the optional supplied callback and return this staged Session for the existing API contract.
     * Before commit the enclosing identity owner still owes persistence; after adopted completion its write
     * has already occurred. This acknowledgment alone is never durable-commit evidence.
     */
    function deferOwnedSave(callback?: IdentitySessionSaveCallback): Request['session'] {
        callback?.();
        return staged;
    }

    // Session methods must stay out of its stored JSON. This object is never
    // adopted on rejection, and no further session mutation belongs to its reply.
    Object.defineProperty(staged, 'save', {value: deferOwnedSave, enumerable: false});
    return staged;
}

/**
 * Return the selected Profile ID from an existing account or Guest Session branch.
 * Require both a Profile object and at least one authentication branch, throwing 401 for partial/anonymous
 * state. The caller cannot select a personal target through submitted IDs. This accessor does not validate
 * UUID shape or current database control; command admission must perform those separate source checks.
 */
export function requireSessionProfileId(session: SessionLike): string {
    if (!session.profile || !(session.auth?.user || session.auth?.guest)) {
        throw new APIError('Sign in to change this setting', {}, 401);
    }

    return session.profile.id;
}

/**
 * Await the supplied Session's existing save implementation before continuing response work.
 * Bind save to that exact object and propagate its callback error; missing save completes without work.
 * Ordinary store-backed sessions thereby await their configured save, while staged identity sessions
 * intentionally acknowledge without writing. Their enclosing identity owner must still complete its
 * transaction before success/adoption; this wrapper neither creates that transaction nor proves its commit.
 */
export function persistSession(session: Request['session']): Promise<void> {

    return new Promise(

        /**
         * Bridge the supplied Session object's optional bound save method to this promise.
         * Resolve immediately when no save exists, otherwise invoke it once with the existing completion callback.
         * Preserve the object's own staging/store semantics instead of choosing another persistence path;
         * synchronous invocation errors reject through Promise construction.
         */
        function awaitSessionSave(resolve, reject) {

            // Keep callback binding on the supplied Session, including scoped staging.
            const save = session.save?.bind(session);
            if (!save) {
                resolve();
                return;
            }

            // Await this exact implementation once, preserving its completion/error semantics.
            save(

                /**
                 * Settle the waiting response adapter from its supplied save implementation's completion callback.
                 * Reject the original error or resolve acknowledgment without retrying. A configured store and a staged
                 * identity Session intentionally give this callback different persistence meaning; only the enclosing
                 * owner can decide whether its transaction has actually committed.
                 */
                function finishSessionSave(err) {

                    // The supplied save callback acknowledges its own completion, including staged no-write acknowledgment.
                    if (err) {
                        reject(err);
                        return;
                    }
                    resolve();
                });
        });
}

