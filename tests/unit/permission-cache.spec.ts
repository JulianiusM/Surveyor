/**
 * Exercises ordinary complete-mask retention and fresh-read dispatch through the production permission cache.
 * An explicit test clock and manually settled promises expose expiry, slow loads, bounded capacity and ownership
 * without timers or a database.
 * Assertions distinguish unavailable/rejected loads from cacheable permission results and ensure fresh reads do not
 * borrow stale ordinary entries.
 * Each opened cache is closed after its case to release retained entries and end that fixture's cache lifetime.
 */

import type {TestValueConsumer, TestValueCallback} from '../../src/types/tests/TestTypes';
import type {PermissionCacheOpenedClose} from '../../src/types/tests/TestPermissionTypes';
import type {PermissionPolicyCacheOptions, PermissionPolicyCacheSettings} from '../../src/types/server/PermissionTypes';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {createPermissionPolicyCache, readPermissionCache} from '../../src/backend/modules/permissions/reading/cache';
import {PermissionPolicyCacheCapacityError} from '../../src/backend/modules/permissions/errors';

const opened: PermissionCacheOpenedClose[] = [];
const limits: PermissionPolicyCacheSettings = {
    permissionPolicyCacheTtlMs: 1000, permissionPolicyCacheEntryOverheadBytes: 128,
    permissionPolicyCacheMaxEntries: 8, permissionPolicyCacheMaxBytes: 4096, permissionPolicyCacheMaxPendingLoads: 2,
};

/**
 * Create one manually resolvable/rejectable promise for a controlled cache load.
 * Expose its exact completion callbacks without timers, external services or a replacement cache implementation.
 * Each consuming case owns settling the gate and awaiting pending work before normal fixture cleanup.
 */
function deferred<Value>() {
    let resolve!: TestValueConsumer<Value>;
    let reject!: TestValueConsumer<unknown>;
    const promise = new Promise<Value>((accept, refuse) => { resolve = accept; reject = refuse; });
    return {promise, resolve, reject};
}

/**
 * Create the actual policy cache with the supplied loader, ordinary limits and a manually assigned clock.
 * Apply explicit option overrides last so cases can inject cacheability, sizing, limits or metadata-clock failures.
 * Register the cache for afterEach closure and return its clock control without scheduling a timer or deriving cache
 * results.
 */
function setup<Value>(load: TestValueCallback<unknown, Value | PromiseLike<Value>>,
    extra: Partial<PermissionPolicyCacheOptions<unknown, Value>> = {}) {
    let clock = 0;
    const cache = createPermissionPolicyCache({load,

        /**
         * Allow ordinary fixture values to be retained unless the case supplies its own predicate override.
         * Return true without interpreting permission results or simulating cache admission.
         * The production cache still applies load success, TTL, entry/byte and lifecycle bounds.
         */
        isCacheable: () => true,

        /**
         * Supply the ordinary fixture's fixed payload-weight estimate for real cache accounting.
         * The production cache adds its own entry/key overhead and enforces configured byte/entry limits.
         * Cases needing invalid, oversized or reentrant metadata override this callback explicitly.
         */
        sizeOf: () => 16,
        settings: {...limits},

        /**
         * Return this fixture's currently assigned clock value to actual cache metadata operations.
         * Time advances only when the returned at control is invoked; no timer or wall-clock freshness is inferred.
         * The production cache owns expiry comparisons and completion-time dating.
         */
        now: () => clock, ...extra});
    opened.push(cache);
    return {cache,

        /**
         * Assign the fixture clock to the supplied numeric millisecond value.
         * Perform no purge, load, TTL renewal or validation so cases can observe the real cache's subsequent response.
         * The caller controls the sequence and must assert any resulting retention or expiry behavior independently.
         */
        at: (value: number) => { clock = value; }};
}

/** Close every cache opened by the case so retained values do not outlive their fixture. */
afterEach(() => {
    for (const cache of opened.splice(0)) cache.close();
});

/** Separate fresh dispatch from ordinary reuse using explicit source completions and an assigned clock. */
describe('ordinary complete policy TTL reuse', () => {

    /** Capture each fresh invocation before caller mutation while leaving the ordinary retained value intact. */
    it('captures fresh loaders synchronously without coalescing or changing an ordinary cached result', async () => {
        const f = setup(() => 'retained ordinary value');
        await f.cache.get('scope', null);
        let current = 'fresh original';
        let calls = 0;

        /**
         * Count a fresh-read loader invocation and capture its current scalar in an already resolved promise.
         * The case changes that scalar between calls to require synchronous capture without ordinary-cache coalescing.
         * This boundary returns no retained cache entry and calculates no effective permission.
         */
        const load = () => { calls++; return Promise.resolve(current); };
        const first = readPermissionCache({mode: 'fresh', load});
        current = 'fresh changed';
        const second = readPermissionCache({mode: 'fresh', load});
        expect(calls).toBe(2);
        expect(await first).toBe('fresh original');
        expect(await second).toBe('fresh changed');
        expect(await f.cache.get('scope', null)).toBe('retained ordinary value');
        expect(f.cache.stats()).toMatchObject({entries: 1, loads: 1, hits: 1});
    });

    /** Preserve the originating rejection in both fresh loading and ordinary-cache acquisition failure. */
    it('preserves fresh rejection identity and refuses untracked ordinary work when setup fails', async () => {
        const failure = new Error('fresh loader failure');
        await expect(readPermissionCache({mode: 'fresh',

            /**
             * Reject the selected fresh read with the exact case-owned failure object.
             * The actual read dispatcher must preserve rejection identity rather than treating failure as cacheable
             * evidence.
             * No ordinary cache, retry or replacement permission result is supplied here.
             */
            load: () => Promise.reject(failure)})).rejects.toBe(failure);
        await expect(readPermissionCache({mode: 'ordinary',

            /**
             * Throw the controlled ordinary-cache setup failure before a tracked load can begin.
             * The real dispatcher must reject that original failure without starting unowned fallback work.
             * This sentinel supplies no cache instance or fabricated ordinary result.
             */
            cache: () => { throw failure; },
            key: 'scope', input: null})).rejects.toBe(failure);
    });

    /**
     * Use the supplied successful value to distinguish a cache hit from replacement at the absolute TTL
     * boundary.
     */
    it.each([true])('keeps a complete %s result until absolute expiry without renewal', async allowed => {
        let stored = allowed;
        const f = setup(() => stored);
        expect(await f.cache.get('actor:root', null)).toBe(allowed);
        f.at(10); stored = !allowed;
        f.at(999);
        expect(await f.cache.get('actor:root', null)).toBe(allowed);
        f.at(1000);
        expect(await f.cache.get('actor:root', null)).toBe(!allowed);
        expect(f.cache.stats()).toMatchObject({hits: 1, loads: 2, expired: 1});
    });

    /** Hold source completion while advancing the clock, then measure expiry from the returned result. */
    it('dates a slow successful load on return rather than promising snapshot-age freshness', async () => {
        const held = deferred<boolean>();
        let stored = true;
        let first = true;
        const f = setup(() => { if (first) { first = false; return held.promise; } return stored; });
        const loading = f.cache.get('p', null);
        f.at(10); stored = false;
        f.at(2000); held.resolve(true);
        expect(await loading).toBe(true);
        f.at(2999);
        expect(await f.cache.get('p', null)).toBe(true);
        f.at(3000);
        expect(await f.cache.get('p', null)).toBe(false);
    });

    /** Share one pending failed result among concurrent callers, then require another load instead of retention. */
    it('does not retain fulfilled failed evidence, including concurrent callers', async () => {
        let stored = {status: 'failed', allowed: false};
        const f = setup(() => stored, {

            /**
             * Retain only values whose controlled status is complete in this unavailable-evidence case.
             * Reject failed evidence from retention while returning the original load value to its concurrent callers.
             * The production cache still owns coalescing and later successful reload behavior.
             */
            isCacheable: value => value.status === 'complete'});
        const first = f.cache.get('p', null);
        const second = f.cache.get('p', null);
        expect(await first).toBe(stored);
        expect(await second).toBe(stored);
        expect(f.cache.stats()).toMatchObject({entries: 0, loads: 1, coalesced: 1, uncacheable: 1});
        stored = {status: 'complete', allowed: true};
        expect(await f.cache.get('p', null)).toBe(stored);
        expect(f.cache.stats()).toMatchObject({entries: 1, loads: 2});
    });

    /** Keep thrown and rejected source errors distinct from cached values and release capacity for recovery. */
    it('preserves synchronous and asynchronous loader errors and permits the next fresh read', async () => {
        const failure = new Error('ordinary service refused');

        /**
         * Select a controlled synchronous failure, rejection or successful fallback from the supplied loader
         * input.
         */
        const f = setup(input => {
            if (input === 'sync') throw failure;
            if (input === 'async') return Promise.reject(failure);
            return 'valid';
        });
        await expect(f.cache.get('p', 'sync')).rejects.toBe(failure);
        await expect(f.cache.get('p', 'async')).rejects.toBe(failure);
        expect(f.cache.stats()).toMatchObject({entries: 0, pendingLoads: 0, failures: 2});
        expect(await f.cache.get('p', null)).toBe('valid');
    });

    /** Reenter the same key during loading to witness pending registration and capture input before mutation. */
    it('invokes the loader synchronously after registering the pending key', async () => {
        const input = {actorId: 'actorA', rootId: 'rootA'};
        let observed: string | undefined;
        let reentrant: Promise<string> | undefined;

        /** Capture the current input and reenter the same key before returning the captured source value. */
        const f = setup(() => {
            observed = input.actorId + ':' + input.rootId;
            reentrant = f.cache.get('actorA:rootA', input);
            return observed;
        });
        const loading = f.cache.get('actorA:rootA', input);
        expect(observed).toBe('actorA:rootA');
        input.actorId = 'actorB'; input.rootId = 'rootB';
        expect(await loading).toBe('actorA:rootA');
        expect(await reentrant).toBe('actorA:rootA');
        expect(f.cache.stats()).toMatchObject({loads: 1, coalesced: 1});
    });

    /** Keep the explicitly supplied generic keys independent, including opaque case distinctions. */
    it('keeps actor/account/resource namespaces and opaque case identities exact as supplied', async () => {
        const f = setup(input => input);
        const keys = ['different', 'opaque:Case', 'opaque:case'];
        for (const key of keys) expect(await f.cache.get(key, key)).toBe(key);
        for (const key of keys) expect(await f.cache.get(key, 'different input')).toBe(key);
        expect(f.cache.stats()).toMatchObject({loads: keys.length, hits: keys.length});
    });

});

/** Keep source success separate from bounded retention, metadata faults and cache lifetime. */
describe('cache retention and normal-service boundaries', () => {

    /** Fill pending capacity, reuse an admitted key and reject distinct overflow before its loader executes. */
    it('coalesces tracked keys at capacity and refuses distinct overflow without invoking its loader', async () => {
        const held = deferred<string>();
        const load = vi.fn(() => held.promise);
        const f = setup(load, {settings: {...limits, permissionPolicyCacheMaxPendingLoads: 1}});
        const first = f.cache.get('held', 'held');
        const second = f.cache.get('held', 'held');
        await expect(f.cache.get('overflow', null)).rejects.toBeInstanceOf(PermissionPolicyCacheCapacityError);
        expect(load).toHaveBeenCalledOnce();
        expect(f.cache.stats()).toMatchObject({pendingLoads: 1, entries: 0, refused: 1, coalesced: 1});
        held.resolve('held value');
        expect(await Promise.all([first, second])).toEqual(['held value', 'held value']);
        expect(f.cache.stats().pendingLoads).toBe(0);
    });

    /**
     * Exercise entry and byte limits with the same access order so eviction selects the least recently used
     * key.
     */
    it.each([
        {permissionPolicyCacheMaxEntries: 2, permissionPolicyCacheMaxBytes: 4096},
        {permissionPolicyCacheMaxEntries: 8, permissionPolicyCacheMaxBytes: 300},
    ])('evicts least recently used values within both limits: %j', async bounds => {
        const calls = new Map<unknown, number>();
        const f = setup(input => { calls.set(input, (calls.get(input) ?? 0) + 1); return input; },
            {settings: {...limits, ...bounds},

                /**
                 * Supply zero payload weight while entry/key overhead and independently selected cache bounds remain real.
                 * This isolates least-recent-use eviction under entry-count or byte limits without replacing their
                 * accounting.
                 * The callback neither deletes entries nor chooses which key survives.
                 */
                sizeOf: () => 0});
        await f.cache.get('a', 'a'); await f.cache.get('b', 'b');
        await f.cache.get('a', 'a'); await f.cache.get('c', 'c');
        expect(f.cache.stats().entries).toBe(2);
        await f.cache.get('b', 'b');
        expect(calls.get('b')).toBe(2);
        expect(f.cache.stats().bytes).toBeLessThanOrEqual(bounds.permissionPolicyCacheMaxBytes);
        expect(f.cache.stats().entries).toBeLessThanOrEqual(bounds.permissionPolicyCacheMaxEntries);
    });

    /** Return the oversized source value while requiring a later request to load it again. */
    it('returns oversized successful values without retention', async () => {
        const value = Object.freeze({allowed: true});
        const f = setup(() => value, {

            /**
             * Report an oversized payload weight for this otherwise successful immutable load value.
             * The actual cache must return the value while refusing retention under its configured byte maximum.
             * This metadata callback changes no loaded object or service success outcome.
             */
            sizeOf: () => 5000});
        expect(await f.cache.get('p', null)).toBe(value);
        expect(await f.cache.get('p', null)).toBe(value);
        expect(f.cache.stats()).toMatchObject({entries: 0, bytes: 0, oversized: 2, loads: 2});
    });

    /** Treat each unusable weight as a retention failure while preserving the successful source result. */
    it.each([NaN, -1, Number.MAX_SAFE_INTEGER])('does not reject a successful load for invalid weight %s', async weight => {
        const f = setup(() => true, {

            /**
             * Return the selected invalid weight from the parameterized accounting case.
             * NaN, negative and excessive estimates must affect retention/accounting only, preserving the successful load
             * result.
             * The production cache, not this callback, classifies the invalid estimate.
             */
            sizeOf: () => weight});
        expect(await f.cache.get('p', null)).toBe(true);
        expect(f.cache.stats()).toMatchObject({entries: 0, accountingErrors: 1});
    });

    /** Contrast metadata exceptions after source success with an actual source rejection. */
    it('bypasses throwing weight/cacheability metadata but preserves errors from the real loader', async () => {
        const f = setup(() => true, {

            /**
             * Throw a controlled sizing-metadata failure after an ordinary successful load.
             * The actual cache must expose its accounting error while preserving that service result.
             * No loader error, retained entry or fallback value is fabricated by the callback.
             */
            sizeOf: () => { throw new Error('weight failed'); }});
        expect(await f.cache.get('p', null)).toBe(true);
        const g = setup(() => true, {

            /**
             * Throw the controlled cacheability-metadata failure for this separate successful-load fixture.
             * The actual cache must bypass retention rather than convert the service success into rejection.
             * This callback does not invoke the loader, retry it or choose a replacement permission value.
             */
            isCacheable: () => { throw new Error('predicate failed'); }});
        expect(await g.cache.get('p', null)).toBe(true);
        expect(f.cache.stats().accountingErrors).toBe(1);
        expect(g.cache.stats().accountingErrors).toBe(1);
    });

    /** Invoke purge directly after expiry to observe memory reclamation without running the cleanup job. */
    it('reclaims expired RAM only when its shared job calls purge, without loading or calculating', async () => {
        const f = setup(() => 'value');
        await f.cache.get('p', null);
        f.at(1000);
        expect(f.cache.stats().entries).toBe(1);
        expect(f.cache.purgeExpired()).toBe(1);
        expect(f.cache.stats()).toMatchObject({entries: 0, bytes: 0, loads: 1});
        f.cache.close(); f.cache.close();
    });

    /** Close during pending loading and sizing to preserve admitted completion while preventing later retention. */
    it('never retains results after close, including a pending service and reentrant weighing', async () => {
        const held = deferred<string>();
        const f = setup(() => held.promise);
        const pending = f.cache.get('p', null);
        f.cache.close(); held.resolve('normal result');
        expect(await pending).toBe('normal result');
        expect(f.cache.stats()).toMatchObject({entries: 0, bytes: 0, pendingLoads: 0});
        await expect(f.cache.get('p', null)).rejects.toThrow('closed');
        const g = setup(() => 'normal result', {

            /**
             * Close this actual cache reentrantly during successful-value accounting, then return a small weight.
             * The cache must retain its closed lifecycle and refuse storing the just-loaded value while still returning
             * it.
             * The callback models the reentrant boundary without canceling the original successful service.
             */
            sizeOf: () => { g.cache.close(); return 1; }});
        expect(await g.cache.get('p', null)).toBe('normal result');
        expect(g.cache.stats()).toMatchObject({entries: 0, bytes: 0});
    });

    /**
     * Advance the clock inside weighing so a value already expired at publication cannot enter retained
     * storage.
     */
    it('does not retain a value whose new lease expires during metadata accounting', async () => {
        const f = setup(() => true, {

            /**
             * Advance this fixture's clock to the newly dated lease's expiry during metadata accounting.
             * Return a small weight so the actual cache must notice that time, rather than size alone, prevents retention.
             * No entry is purged or manually inserted by this controlled callback.
             */
            sizeOf: () => { f.at(1000); return 1; }});
        expect(await f.cache.get('p', null)).toBe(true);
        expect(f.cache.stats().entries).toBe(0);
    });

    /**
     * Fail the injected clock during retention and purge while keeping source success and error accounting
     * visible.
     */
    it('preserves successful loads if an injected metadata clock fails', async () => {
        const f = setup(() => true, {

            /**
             * Throw the controlled metadata-clock failure whenever actual cache accounting or purge reads time.
             * The successful service result must remain available even though retention cannot establish a valid lease.
             * The case independently inspects empty storage and accounting-error counts.
             */
            now: () => { throw new Error('clock failed'); }});
        expect(await f.cache.get('p', null)).toBe(true);
        expect(f.cache.purgeExpired()).toBe(0);
        expect(f.cache.stats()).toMatchObject({entries: 0, accountingErrors: 2});
    });

    /** Make retained freshness unknowable, then hold its replacement to witness ordinary pending coalescing. */
    it('coalesces replacement loads when a failed clock prevents reusing a retained value', async () => {
        let failedClock = false;
        const held = deferred<boolean>();
        const load = vi.fn().mockReturnValueOnce(true).mockReturnValue(held.promise);
        const f = setup(load, {

            /**
             * Return a stable zero clock until the case enables a controlled operational time failure.
             * After that switch throw so retained-value reuse fails while replacement loads still exercise real key
             * coalescing.
             * The callback supplies no expiry verdict, load result or cache entry.
             */
            now: () => {
                if (failedClock) throw new Error('clock failed');
                return 0;
            }});
        expect(await f.cache.get('same-key', null)).toBe(true);
        failedClock = true;
        const first = f.cache.get('same-key', null);
        const second = f.cache.get('same-key', null);
        expect(load).toHaveBeenCalledTimes(2);
        expect(f.cache.stats()).toMatchObject({pendingLoads: 1, coalesced: 1, expired: 0});
        held.resolve(false);
        expect(await Promise.all([first, second])).toEqual([false, false]);
    });
});
