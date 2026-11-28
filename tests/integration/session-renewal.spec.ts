/**
 * Exercises ordinary expiry renewal through the configured TypeORM Session store and real HTTP middleware.
 * A guarded database fixture supplies actual stored JSON, a held row lock and a temporary rejecting trigger.
 * Cases observe callback/HTTP completion and unchanged identity bytes; the server-owned anonymous generation
 * makes no account-admission claim, and these tests do not cover identity rotation or browser behavior.
 */

import type {SessionRenewalResponseResponseBody} from '../../src/types/tests/TestIdentityTypes';
import type {SessionData} from 'express-session';
import {afterAll, afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import express from 'express';
import session from 'express-session';
import http from 'node:http';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {Session} from '../../src/backend/modules/database/entities/session/Session';
import {createSessionStore} from '../../src/backend/modules/database/services/identity/sessionStore';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

// This file owns the shared guarded schema lifecycle; each case creates its own HTTP/store fixture.
beforeAll(async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); });
afterEach(drainIntegrationDatabaseFixtures);

/** Drain a case that outlived its framework callback before closing its datasource. */
afterAll(async () => {
    await drainIntegrationDatabaseFixtures();
    await closeIntegrationDatabase();
});

/** Exercise the real HTTP load/renew lifecycle on the guarded disposable schema.
 * Its server-owned anonymous generation makes no account/admission claim. */
async function renewalFixture() {
    const store = createSessionStore(AppDataSource.manager);
    const app = express();
    app.use(session({secret: 'session-renewal-integration-fixture', store,
        resave: false, saveUninitialized: false,
        cookie: {maxAge: 86_400_000, httpOnly: true, sameSite: 'lax'}}));

    /** Persist an anonymous server-authored generation through Express's normal end-of-response save. */
    app.post('/seed', function seedSession(req, res): void {
        req.session.auth = {};
        req.session.frontendContext = 'server-owned-renewal-generation';
        res.send(req.sessionID);
    });

    /** Complete an unchanged Session read so ordinary middleware renewal supplies the only store write. */
    app.get('/read', function readSession(_req, res): void {
        res.send('renewed-session');
    });

    // The fixture owns this listener from startup through seeding and every failure path.
    const server = http.createServer(app);

    /** Close only the listener/connections created by this fixture. */
    async function close(): Promise<void> {
        if (!server.listening) return;
        await new Promise<void>(function closeServer(resolve, reject) {
            server.close(error => { if (error) reject(error); else resolve(); });
            server.closeAllConnections();
        });
    }

    try {
        const listening = Promise.withResolvers<void>();
        server.once('error', listening.reject);
        try {
            server.listen(0, '127.0.0.1', listening.resolve);
            await listening.promise;
        } finally {
            server.off('error', listening.reject);
        }
        const address = server.address();
        if (!address || typeof address === 'string') throw new Error('The renewal fixture listener has no port.');
        const origin = `http://127.0.0.1:${address.port}`;

        // Retain the issued cookie and persisted identity for later locked renewal requests.
        const response = await fetch(`${origin}/seed`, {method: 'POST'});
        const setCookie = response.headers.get('set-cookie');
        if (!setCookie) throw new Error('The renewal fixture did not persist its cookie session.');
        return {store, origin, cookie: setCookie.split(';', 1)[0]!, setCookie,
            sessionId: await response.text(), close};
    } catch (error) {
        await close();
        throw error;
    }
}

/** Register successful held-lock renewal and SQL-rejection cases against the same production store adapter. */
describe('ordinary Session renewal through the real store', () => {

    /**
     * Hold the actual Session row while an unchanged HTTP read reaches touch, then release it and await delivery.
     * Require renewal acknowledgement and HTTP completion after SQL, preserving JSON, soft-delete state and cookie policy.
     */
    it('waits for locked expiry SQL before completing HTTP and preserves identity JSON and cookie policy', withIntegrationDatabaseFixture(async () => {
        const fixture = await renewalFixture();
        const repository = AppDataSource.getRepository(Session);
        const runner = AppDataSource.createQueryRunner();
        let response: Promise<SessionRenewalResponseResponseBody> | undefined;
        try {

            // Leave the real stored session valid, but make advancement observable
            // without relying on millisecond differences between HTTP requests.
            await repository.update({id: fixture.sessionId}, {expiredAt: Date.now() + 300_000});
            const before = await repository.findOneByOrFail({id: fixture.sessionId});
            await runner.connect();
            await runner.startTransaction();
            await runner.manager.getRepository(Session).findOneOrFail({where: {id: fixture.sessionId},
                lock: {mode: 'pessimistic_write'}});

            const started = Promise.withResolvers<void>();
            const callbacks: unknown[] = [];
            const renew = fixture.store.touch;

            // Observe the real adapter callback while the second connection's
            // row lock holds its real SQL; do not replace any repository method.

            /** Signal touch entry and delegate to its real implementation, retaining the actual completion error. */
            vi.spyOn(fixture.store, 'touch').mockImplementation(function observeRenewal(id, data, callback): void {
                started.resolve();

                /** Record settled renewal before forwarding the same error to Express's original callback. */
                renew.call(fixture.store, id, data, function renewed(error): void {
                    callbacks.push(error);
                    callback?.(error);
                });
            });

            // Observe full response consumption separately from touch entry and its eventual callback.
            let responseFinished = false;
            response = fetch(`${fixture.origin}/read`, {headers: {cookie: fixture.cookie}}).then(async response => {
                const body = await response.text();
                responseFinished = true;
                return {response, body};
            });

            // An early request rejection or completed response must end the entry wait, not strand its success-only gate.
            await Promise.race([started.promise, response.then(() => {
                throw new Error('Renewal response completed before store touch');
            })]);
            await new Promise<void>(resolve => setImmediate(resolve));
            const pendingCallbacks = callbacks.length;
            const finishedWhileLocked = responseFinished;

            // Release the independent SQL lock before awaiting renewal and comparing durable row evidence.
            await runner.rollbackTransaction();
            const completed = await response;
            const after = await repository.findOneByOrFail({id: fixture.sessionId});

            expect(pendingCallbacks).toBe(0);
            expect(finishedWhileLocked).toBe(false);
            expect(callbacks).toEqual([undefined]);
            expect(completed.response.status).toBe(200);
            expect(completed.body).toBe('renewed-session');
            expect(completed.response.headers.get('set-cookie')).toBeNull();
            expect(fixture.setCookie).toContain('HttpOnly');
            expect(fixture.setCookie).toContain('SameSite=Lax');
            expect(Number(after.expiredAt)).toBeGreaterThan(Number(before.expiredAt) + 85_000_000);
            expect(after).toMatchObject({id: before.id, json: before.json, destroyedAt: before.destroyedAt});
        } finally {

            // Attempt every owned cleanup step even if rollback, release or listener close fails.
            try {
                try {
                    if (runner.isTransactionActive) await runner.rollbackTransaction();
                } finally {
                    await runner.release();
                }
            } finally {
                try {
                    await response?.catch(() => undefined);
                } finally {
                    try {
                        await fixture.close();
                    } finally {
                        vi.restoreAllMocks();
                    }
                }
            }
        }
    }));

    /**
     * Reject the actual expiry UPDATE with a fixture-owned trigger and observe the adapter's two failure channels.
     * Both must receive the same error once while the original stored row remains unchanged; cleanup drops the trigger.
     */
    it('reports one real SQL renewal failure and disconnect without changing the stored session', withIntegrationDatabaseFixture(async () => {
        const fixture = await renewalFixture();
        const repository = AppDataSource.getRepository(Session);
        let triggerCreated = false;
        try {
            const before = await repository.findOneByOrFail({id: fixture.sessionId});
            const table = AppDataSource.driver.escape(repository.metadata.tableName);

            // The guarded suite schema alone receives this temporary rejection.
            await AppDataSource.query(`CREATE TRIGGER reject_session_renewal BEFORE UPDATE ON ${table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Controlled renewal SQL failure'`);
            triggerCreated = true;
            const callbacks = vi.fn();
            const completed = Promise.withResolvers<unknown>();
            const disconnected = Promise.withResolvers<unknown>();
            const disconnects = vi.fn();

            /** Capture the adapter's disconnect event without substituting its SQL or callback implementation. */
            fixture.store.once('disconnect', function disconnectedStore(error): void {
                disconnects(error);
                disconnected.resolve(error);
            });

            /** Retain the actual optional callback result for identity comparison with the emitted store error. */
            fixture.store.touch(fixture.sessionId, JSON.parse(before.json) as SessionData, function renewalFailed(error): void {
                callbacks(error);
                completed.resolve(error);
            });

            // Require both independent completion channels and then reload the unchanged persistent row.
            const failure = await disconnected.promise;
            expect(await completed.promise).toBe(failure);
            expect(failure).toBeInstanceOf(Error);
            expect((failure as Error).message).toContain('Controlled renewal SQL failure');
            expect(callbacks).toHaveBeenCalledExactlyOnceWith(failure);
            expect(disconnects).toHaveBeenCalledExactlyOnceWith(failure);
            expect(await repository.findOneByOrFail({id: fixture.sessionId})).toEqual(before);
        } finally {
            try {
                if (triggerCreated) await AppDataSource.query('DROP TRIGGER reject_session_renewal');
            } finally {
                await fixture.close();
            }
        }
    }));
});
