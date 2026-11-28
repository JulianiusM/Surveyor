/**
 * Exercises the configured production Session store adapter while controlling only its asynchronous persistence
 * boundary.
 * Deferred expiry updates and soft deletions expose when completion callbacks and disconnect events fire, including
 * synchronous creation/execution failures and callback-free use.
 * Independent expectations retain the one-day expiry-only update and unchanged Session body rather than acknowledging
 * work from cookie state alone.
 * The fake manager/builder opens no database connection; physical SQL, locking and middleware Session admission retain
 * their integration witnesses.
 */

import type {TestValueCallback, TestValueFactory, TestValueConsumer, TestIdentifierRow} from '../../src/types/tests/TestTypes';
import type {EntityManager} from 'typeorm';
import {describe, expect, it, vi} from 'vitest';
import {createSessionStore} from '../../src/backend/modules/database/services/identity/sessionStore';

/**
 * Construct the configured Session store with a manager facade whose repository softDelete is the supplied callback.
 * Only that asynchronous deletion boundary is controlled; the production store retains callback/event/error behavior.
 * The helper opens no connection or schema and returns the actual store for independent completion assertions.
 */
function storeWithDeletion(remove: TestValueCallback<TestIdentifierRow, Promise<unknown>>) {
    const manager = {

        /**
         * Return the controlled repository facade used by the actual Session store's deletion operation.
         * Expose the supplied softDelete callback unchanged so cases control pending completion and rejection.
         * No repository lookup or SQL occurs here; the real configured adapter still owns callback and disconnect
         * behavior.
         */
        getRepository: () => ({softDelete: remove})} as unknown as EntityManager;
    return createSessionStore(manager);
}

/**
 * Construct the actual Session store with an observed query-builder chain ending at the supplied execute callback.
 * Return store, repository and builder observations so cases can distinguish pending SQL, exact expiry update and
 * completion/error events.
 * The facade supplies persistence timing/results only; production store configuration and lifecycle logic remain in
 * use.
 */
function storeWithRenewal(execute: TestValueFactory<Promise<unknown>>) {
    const builder = {
        update: vi.fn().mockReturnThis(),
        whereInIds: vi.fn().mockReturnThis(),
        execute: vi.fn(execute),
    };
    const repository = {createQueryBuilder: vi.fn(() => builder)};
    const manager = {

        /**
         * Return the one observed repository facade for the Session renewal fixture.
         * Preserve its real spy-backed query-builder chain and supplied execute callback for timing and argument
         * assertions.
         * The facade performs no persistence and does not acknowledge the production store's operation itself.
         */
        getRepository: () => repository} as unknown as EntityManager;
    return {store: createSessionStore(manager), repository, builder};
}

/**
 * Check the configured store's expiry-only renewal and completion/error channels with controlled persistence
 * timing.
 */
describe('configured session renewal completion', () => {

    /**
     * Hold the expiry update unresolved, then require one acknowledgement after release while preserving the
     * caller's Session JSON.
     */
    it('does not acknowledge renewal while its expiry update is pending', async () => {
        let release!: TestValueConsumer<unknown>;
        const renewal = new Promise(resolve => { release = resolve; });
        const {store, builder} = storeWithRenewal(() => renewal);

        // Existing browser sessions have an expiry cookie. Its presence must not
        // acknowledge a SQL write before that write has actually completed.
        const session = {cookie: {expires: new Date(), maxAge: 60_000}, frontendContext: 'synthetic-generation'};
        const original = JSON.stringify(session);
        const complete = vi.fn();

        // Observe the production callback separately from the deferred database result so early acknowledgement is visible.
        const settled = new Promise<void>(resolve => store.touch('synthetic-session', session, error => {
            complete(error);
            resolve();
        }));
        await Promise.resolve();
        const pendingCallbacks = complete.mock.calls.length;

        // Releasing the observed update permits completion; its query still targets only the supplied Session identity.
        release({affected: 1});
        await settled;
        await renewal;
        await Promise.resolve();
        expect(pendingCallbacks).toBe(0);
        expect(complete).toHaveBeenCalledExactlyOnceWith(undefined);
        expect(builder.whereInIds).toHaveBeenCalledExactlyOnceWith(['synthetic-session']);
        expect(builder.execute).toHaveBeenCalledOnce();
        expect(JSON.stringify(session)).toBe(original);
    });

    /**
     * Reject a held renewal and require the same failure once through both completion and disconnect, with no
     * earlier success callback.
     */
    it('reports a rejected pending update once without acknowledging success first', async () => {
        const failure = new Error('Controlled renewal failure');
        let rejectUpdate!: TestValueConsumer<Error>;
        const renewal = new Promise((_, reject) => { rejectUpdate = reject; });
        const {store} = storeWithRenewal(() => renewal);
        const complete = vi.fn();
        const disconnected = vi.fn();
        store.on('disconnect', disconnected);
        const settled = new Promise<unknown>(resolve => store.touch('synthetic-session',
            {cookie: {expires: new Date()}}, error => {
                complete(error);
                resolve(error);
            }));

        // Capture callback silence before releasing the failed persistence boundary, rather than inferring it from the final error.
        await Promise.resolve();
        const pendingCallbacks = complete.mock.calls.length;
        rejectUpdate(failure);
        expect(await settled).toBe(failure);
        expect(pendingCallbacks).toBe(0);
        expect(complete).toHaveBeenCalledExactlyOnceWith(failure);
        expect(disconnected).toHaveBeenCalledExactlyOnceWith(failure);
    });

    /**
     * For present and absent cookie expiry, assert the literal one-day database TTL and unchanged Session body
     * under a restored clock spy.
     */
    it('retains the one-day expiry-only update with either cookie expiry representation', async () => {
        const now = 1_800_000_000_000;
        const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
        try {
            for (const hasExpiry of [true, false]) {
                const {store, repository, builder} = storeWithRenewal(async () => ({affected: 1}));

                // The configured store TTL remains authoritative, even when a
                // browser cookie has a shorter remaining lifetime or no expiry.
                const session = {cookie: {expires: hasExpiry ? new Date(now + 60_000) : undefined, maxAge: 60_000},
                    frontendContext: 'synthetic-generation'};
                const original = JSON.stringify(session);
                await new Promise<void>((resolve, reject) => store.touch('synthetic-session', session, error => {
                    if (error) reject(error); else resolve();
                }));
                expect(repository.createQueryBuilder).toHaveBeenCalledExactlyOnceWith();
                expect(builder.update).toHaveBeenCalledExactlyOnceWith({expiredAt: now + 86_400_000});
                expect(builder.whereInIds).toHaveBeenCalledExactlyOnceWith(['synthetic-session']);
                expect(JSON.stringify(session)).toBe(original);
            }
        } finally {
            clock.mockRestore();
        }
    });

    /**
     * Inject a synchronous query-construction or execution failure and require asynchronous
     * completion/disconnect delivery instead of a thrown touch call.
     */
    it.each(['query creation', 'execution'])('reports synchronous %s failure through the same completion', async boundary => {
        const failure = new Error(`Controlled synchronous ${boundary} failure`);
        const {store, repository} = storeWithRenewal(() => { throw failure; });
        if (boundary === 'query creation') {
            repository.createQueryBuilder.mockImplementation(() => { throw failure; });
        }
        const complete = vi.fn();
        const disconnected = vi.fn();
        store.on('disconnect', disconnected);
        let finish!: TestValueConsumer<unknown>;
        const settled = new Promise(resolve => { finish = resolve; });

        // The adapter must capture synchronous persistence failures inside its Promise boundary before notifying both observers.
        expect(() => store.touch('synthetic-session', {cookie: {}}, error => {
            complete(error);
            finish(error);
        })).not.toThrow();
        expect(await settled).toBe(failure);
        expect(complete).toHaveBeenCalledExactlyOnceWith(failure);
        expect(disconnected).toHaveBeenCalledExactlyOnceWith(failure);
    });

    /** Omit the optional touch callback and observe the original renewal failure through disconnect alone. */
    it('retains disconnect error reporting when no completion callback was supplied', async () => {
        const failure = new Error('Controlled callback-free renewal failure');
        const {store} = storeWithRenewal(async () => { throw failure; });
        const disconnected = vi.fn();
        const settled = new Promise<unknown>(resolve => store.once('disconnect', error => {
            disconnected(error);
            resolve(error);
        }));
        store.touch('synthetic-session', {cookie: {expires: new Date()}});
        expect(await settled).toBe(failure);
        expect(disconnected).toHaveBeenCalledExactlyOnceWith(failure);
    });
});

/**
 * Exercise the configured soft-delete completion boundary without substituting Session destruction logic or
 * opening a database.
 */
describe('configured session destruction completion', () => {

    /**
     * Keep destruction unacknowledged until its deferred soft deletion settles, then require exactly one
     * successful callback.
     */
    it('does not acknowledge destruction while its soft deletion is pending', async () => {
        let release!: TestValueConsumer<unknown>;
        const deletion = new Promise(resolve => { release = resolve; });
        const store = storeWithDeletion(() => deletion);
        const complete = vi.fn();
        const settled = new Promise<void>((resolve, reject) => store.destroy('synthetic-session', error => {
            complete(error);
            if (error) reject(error); else resolve();
        }));
        await Promise.resolve();
        await Promise.resolve();
        expect(complete).not.toHaveBeenCalled();

        // Only the held soft-delete result releases completion; cookie or in-memory state is not success evidence.
        release({affected: 1});
        await settled;
        expect(complete).toHaveBeenCalledExactlyOnceWith(undefined);
    });

    /**
     * Reject the supplied multi-identity soft-delete work and require the same failure through the completion
     * result and disconnect event.
     */
    it('reports rejected deletion once through callback and the existing disconnect event', async () => {
        const failure = new Error('Controlled deletion failure');
        const store = storeWithDeletion(async () => { throw failure; });
        const disconnected = vi.fn();
        store.on('disconnect', disconnected);
        const result = await new Promise<unknown>(resolve => store.destroy(['first', 'second'], resolve));
        expect(result).toBe(failure);
        expect(disconnected).toHaveBeenCalledExactlyOnceWith(failure);
    });
});
