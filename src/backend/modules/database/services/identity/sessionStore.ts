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
 * Binds the application Session store to the supplied database manager for ordinary HTTP requests
 * and identity transactions. Renewal updates expiry, and successful destruction is acknowledged
 * after all requested soft deletions fulfill.
 * Callers supply the connection and coordinate Session admission and locking.
 */

import {TypeormStore} from 'connect-typeorm';
import type {EntityManager} from 'typeorm';
import {Session} from '../../entities/session/Session';

/**
 * Configure ordinary and transaction-bound session stores in one place. A manager
 * supplied by an existing DBAL transaction binds every store query/write to that
 * same connection; constructing a store does not perform cleanup or open a pool.
 */
export function createSessionStore(manager: EntityManager): TypeormStore {

    // These are the existing application options. Cleanup runs only on set;
    // the library remains the owner of TTL, soft-delete and JSON semantics.
    const repository = manager.getRepository(Session);
    const ttl = 60 * 60 * 24;
    const store = new TypeormStore({cleanupLimit: 2, limitSubquery: false, ttl}).connect(repository);

    /** Acknowledge ordinary renewal once, after the existing expiry update settles. */
    store.touch = function renewStoredSession(sessionId, _session, callback): void {

        // connect-typeorm 2.0.0 acknowledges expiry-cookie sessions before this
        // write, then calls back again. Keep its fixed TTL and expiry-only SQL.
        // The promise boundary also catches synchronous query-builder failures.
        void Promise.resolve().then(

            /** Update only this stored Session's expiry using the fixed TTL; the following continuation owns completion acknowledgement. */
            function updateExpiration() {
                return repository.createQueryBuilder()
                    .update({expiredAt: Date.now() + ttl * 1000})
                    .whereInIds([sessionId])
                    .execute();
            }).then(

            /** Acknowledge the settled renewal once without projecting or replacing Session JSON. */
            function renewed(): void {
                callback?.();
            },

            /** Report the same renewal failure to its optional callback and the library's disconnect channel. */
            function renewalFailed(error: unknown): void {
                callback?.(error);
                store.emit('disconnect', error);
            });
    };

    /** Complete destruction only when the same repository's soft deletion settles.
     * connect-typeorm 2.0.0 drops these promises from Promise.all, acknowledging
     * destruction early and leaking rejected deletes as unhandled rejections. */
    store.destroy = function destroyStoredSessions(sessionIds, callback): void {
        const ids = Array.isArray(sessionIds) ? sessionIds : [sessionIds];

        // Keep library soft-delete and multi-ID semantics on the caller's manager.
        // Starting from a promise also routes synchronous adapter failures here.
        const deletions = ids.map(id => Promise.resolve().then(() => repository.softDelete({id})));
        void Promise.all(deletions).then(

            /** Acknowledge successful destruction only after every requested soft deletion settles. */
            function destroyed(): void {
                callback?.();
            },

            /** Report the observed deletion failure through the existing callback/disconnect contract without claiming completed destruction. */
            function destructionFailed(error: unknown): void {

                // The factory has no custom onError; preserve the library's default
                // disconnect notification as well as its optional completion callback.
                callback?.(error);
                store.emit('disconnect', error);
            });
    };
    return store;
}
