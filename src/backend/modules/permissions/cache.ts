import {performance} from 'node:perf_hooks';
import type {PermissionPolicyCache, PermissionPolicyCacheOptions, PermissionPolicyCacheSettings} from '../../../types/PermissionCacheTypes';

/** Reuse complete immutable getter values for a fixed residence TTL after successful return.
 * The caller owns captured input/key identity, source coherence, validation and service admission.
 * This wrapper performs no SQL, authority calculation, writer invalidation or persistent repair. */
export function createPermissionPolicyCache<Input, Value>(options: PermissionPolicyCacheOptions<Input, Value>): PermissionPolicyCache<Input, Value> {
    const {load, isCacheable, sizeOf, scheduler} = options;
    const now = options.now ?? (() => performance.now());
    if (typeof load !== 'function' || typeof isCacheable !== 'function' || typeof sizeOf !== 'function'
        || typeof now !== 'function' || scheduler && (typeof scheduler.setInterval !== 'function'
            || typeof scheduler.clearInterval !== 'function')) {
        throw new TypeError('A policy cache requires a loader, cacheability, weight, clock and timer contract');
    }
    // Capture only owned thresholds. Later operator changes recreate the instance at its caller.
    const settings: PermissionPolicyCacheSettings = Object.freeze({
        permissionPolicyCacheTtlMs: options.settings.permissionPolicyCacheTtlMs,
        permissionPolicyCacheCleanupIntervalMs: options.settings.permissionPolicyCacheCleanupIntervalMs,
        permissionPolicyCacheMaxEntries: options.settings.permissionPolicyCacheMaxEntries,
        permissionPolicyCacheMaxBytes: options.settings.permissionPolicyCacheMaxBytes,
        permissionPolicyCacheMaxPendingLoads: options.settings.permissionPolicyCacheMaxPendingLoads,
    });
    for (const [key, value] of Object.entries(settings)) {
        if (!Number.isSafeInteger(value) || value <= 0
            || key === 'permissionPolicyCacheCleanupIntervalMs' && value > 2_147_483_647) {
            throw new RangeError(`Invalid policy cache bound: ${key}`);
        }
    }
    const entries = new Map<string, {value: Value; loadedAt: number; bytes: number}>();
    const pending = new Map<string, Promise<Value>>();
    const counts = {hits: 0, misses: 0, loads: 0, coalesced: 0, expired: 0, evicted: 0,
        oversized: 0, failures: 0, bypassed: 0, accountingErrors: 0, uncacheable: 0};
    let bytes = 0;
    let closed = false;

    /** A failed metadata clock disables reuse for this operation, preserving the normal getter. */
    function readTime(): number | undefined {
        try {
            const value = now();
            if (Number.isFinite(value)) return value;
        } catch {
            // A cache metadata failure must not turn a successful service result into unavailable.
        }
        counts.accountingErrors++;
        return undefined;
    }

    /** Remove only cache-owned storage; expiry and eviction never call the service. */
    function remove(key: string): void {
        const entry = entries.get(key);
        if (!entry) return;
        bytes -= entry.bytes;
        entries.delete(key);
    }

    /** Periodic reclamation is independent of hit-time expiry and never renews or refreshes data. */
    function purgeExpired(): number {
        const current = readTime();
        if (current === undefined) return 0;
        let removed = 0;
        for (const [key, entry] of entries) {
            if (current - entry.loadedAt >= settings.permissionPolicyCacheTtlMs) {
                remove(key);
                counts.expired++;
                removed++;
            }
        }
        return removed;
    }

    /** Publish only eligible successful values, with estimated bytes and one nonrenewing lease.
     * Metadata callbacks can reenter or close the cache, so retention is checked after them. */
    function retain(key: string, value: Value): void {
        if (closed) return;
        const loadedAt = readTime();
        if (loadedAt === undefined) return;
        let cost: number;
        try {
            if (!isCacheable(value)) {
                counts.uncacheable++;
                return;
            }
            const payloadBytes = sizeOf(value);
            if (!Number.isSafeInteger(payloadBytes) || payloadBytes < 0) throw new RangeError('Invalid cache weight');
            cost = payloadBytes + Buffer.byteLength(key, 'utf8') + 128;
            if (!Number.isSafeInteger(cost)) throw new RangeError('Invalid cache entry size');
        } catch {
            counts.accountingErrors++;
            return;
        }
        if (cost > settings.permissionPolicyCacheMaxBytes) {
            counts.oversized++;
            return;
        }
        const current = readTime();
        if (closed || current === undefined || current - loadedAt >= settings.permissionPolicyCacheTtlMs) return;
        // The row/key is pending, so there is no competing retained value under this key.
        while (entries.size >= settings.permissionPolicyCacheMaxEntries || bytes + cost > settings.permissionPolicyCacheMaxBytes) {
            remove(entries.keys().next().value!);
            counts.evicted++;
        }
        entries.set(key, {value, loadedAt, bytes: cost});
        bytes += cost;
    }

    /** Saturation bounds cache bookkeeping only; service admission/results keep their own semantics. */
    async function uncached(input: Input): Promise<Value> {
        counts.bypassed++;
        counts.loads++;
        try {
            return await load(input);
        } catch (error) {
            counts.failures++;
            throw error;
        }
    }

    /** Register the pending identity before invoking the loader synchronously.
     * This preserves admission capture timing and coalesces reentrant same-key reads. */
    function startLoad(key: string, input: Input): Promise<Value> {
        let resolve!: (value: Value | PromiseLike<Value>) => void;
        let reject!: (reason: unknown) => void;
        const promise = new Promise<Value>((accept, refuse) => { resolve = accept; reject = refuse; });
        pending.set(key, promise);
        counts.loads++;
        // Invoke now, not in a deferred .then that could observe a changed request under an old key.
        let loaded: Value | PromiseLike<Value>;
        try {
            loaded = load(input);
        } catch (error) {
            counts.failures++;
            pending.delete(key);
            reject(error);
            return promise;
        }
        void settle();
        return promise;

        /** Always settle the caller's promise and release its tracked key, including shutdown/errors. */
        async function settle(): Promise<void> {
            try {
                const value = await loaded;
                retain(key, value);
                resolve(value);
            } catch (error) {
                counts.failures++;
                reject(error);
            } finally {
                pending.delete(key);
            }
        }
    }

    /** Return an eligible fixed-age hit, coalesce its pending key or use the ordinary loader. */
    async function get(key: string, input: Input): Promise<Value> {
        if (closed) throw new Error('The policy cache is closed');
        if (typeof key !== 'string' || !key.length) throw new TypeError('A stable nonempty policy cache key is required');
        const cached = entries.get(key);
        if (cached) {
            const current = readTime();
            if (current === undefined) return uncached(input);
            if (current - cached.loadedAt < settings.permissionPolicyCacheTtlMs) {
                entries.delete(key);
                entries.set(key, cached);
                counts.hits++;
                return cached.value;
            }
            remove(key);
            counts.expired++;
        }
        counts.misses++;
        const loading = pending.get(key);
        if (loading) {
            counts.coalesced++;
            return loading;
        }
        if (pending.size >= settings.permissionPolicyCacheMaxPendingLoads) return uncached(input);
        return startLoad(key, input);
    }

    // One process timer reclaims idle expired values; it never keeps the process alive alone.
    const timer = scheduler ? scheduler.setInterval(purgeExpired, settings.permissionPolicyCacheCleanupIntervalMs)
        : setInterval(purgeExpired, settings.permissionPolicyCacheCleanupIntervalMs);
    timer.unref?.();
    return Object.freeze({get, purgeExpired, settings,
        stats: () => ({...counts, entries: entries.size, bytes, pendingLoads: pending.size, closed}),
        close() {
            if (closed) return;
            closed = true;
            if (scheduler) scheduler.clearInterval(timer);
            else clearInterval(timer as NodeJS.Timeout);
            entries.clear();
            bytes = 0;
            // Pending callers still receive the normal result/error; retain() prevents repopulation.
        }});
}
