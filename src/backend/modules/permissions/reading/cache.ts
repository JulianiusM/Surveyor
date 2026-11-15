/**
 * Owns process-local reuse and coalescing of ordinary permission results, independent of permission calculation.
 * Ordinary callers supply captured input, a stable identity and an immutable result contract; this owner
 * retains that original value reference under fixed successful-load age, estimated-byte and entry limits.
 * Fresh transaction/inspection work invokes its loader directly. Pending-load capacity, LRU eviction,
 * expiry, metadata failures and shutdown are handled here without SQL, source repair, grant invalidation
 * or a timer on import. Source admission and current authority remain with the loader and its caller.
 */

import {PermissionPolicyCacheCapacityError} from '../errors';
import type {
    PermissionCacheLoadResolution,
    PermissionCacheLoadRejection,
    PermissionCacheRead,
    PermissionPolicyCache,
    PermissionPolicyCacheEntry,
    PermissionPolicyCacheOptions,
    PermissionPolicyCacheSettings
} from '../../../../types/server/PermissionTypes';
import {performance} from 'node:perf_hooks';

/**
 * Dispatch the supplied read through its declared ordinary or fresh RAM boundary.
 * Fresh mode calls its loader immediately, preserving synchronous request capture before any await,
 * and never obtains a cache identity. Ordinary mode delegates its captured key/input to the supplied
 * cache; loader failures and bounded-capacity refusals propagate through the returned promise.
 */
export async function readPermissionCache<Input, Value>(read: PermissionCacheRead<Input, Value>): Promise<Value> {

    // Invoke directly before any await: admission and detached input capture belong to the normal loader.
    if (read.mode === 'fresh') return read.load();
    return read.cache().get(read.key, read.input);
}

/**
 * Construct one bounded cache from caller-owned loading, cacheability, size and clock contracts.
 * Capture and validate positive integer settings once, then return frozen get/purge/stats/close methods.
 * Successful eligible values retain their original references rather than being cloned or frozen here;
 * the caller must make them immutable and choose coherent input/key identities. Expiry never refreshes
 * sources, and metadata failures suppress retention/reuse without replacing a successful loader result.
 */
export function createPermissionPolicyCache<Input, Value>(options: PermissionPolicyCacheOptions<Input, Value>): PermissionPolicyCache<Input, Value> {

    // Validate behavioral callbacks separately from captured scalar bounds before allocating reusable state.
    const {load, isCacheable, sizeOf} = options;
    const now = options.now ?? (() => performance.now());
    if (typeof load !== 'function' || typeof isCacheable !== 'function' || typeof sizeOf !== 'function'
        || typeof now !== 'function') {
        throw new TypeError('A policy cache requires a loader, cacheability, weight and clock contract');
    }

    // Capture only owned thresholds. Configuration changes take effect after the documented process restart.
    const settings: PermissionPolicyCacheSettings = Object.freeze({
        permissionPolicyCacheTtlMs: options.settings.permissionPolicyCacheTtlMs,
        permissionPolicyCacheMaxEntries: options.settings.permissionPolicyCacheMaxEntries,
        permissionPolicyCacheMaxBytes: options.settings.permissionPolicyCacheMaxBytes,
        permissionPolicyCacheMaxPendingLoads: options.settings.permissionPolicyCacheMaxPendingLoads,
        permissionPolicyCacheEntryOverheadBytes: options.settings.permissionPolicyCacheEntryOverheadBytes,
    });
    for (const [key, value] of Object.entries(settings)) {
        if (!Number.isSafeInteger(value) || value <= 0) {
            throw new RangeError(`Invalid policy cache bound: ${key}`);
        }
    }

    // Retained values and in-flight identities have different lifetimes and independent capacity limits.
    const entries = new Map<string, PermissionPolicyCacheEntry<Value>>();
    const pending = new Map<string, Promise<Value>>();
    const counts = {hits: 0, misses: 0, loads: 0, coalesced: 0, expired: 0, evicted: 0,
        oversized: 0, failures: 0, refused: 0, accountingErrors: 0, uncacheable: 0};
    let bytes = 0;
    let closed = false;

    /**
     * Read the configured monotonic-age clock for cache metadata, returning undefined when unusable.
     * Finite clock results support expiry/accounting; exceptions or nonfinite values increment the metadata
     * error counter. This failure disables the affected retention/hit decision while leaving source loading
     * and its original success/error outcome available to the caller.
     */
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

    /**
     * Release the retained entry identified by key and subtract its recorded estimated byte cost.
     * An absent key is a no-op. This operation changes only cache-owned bookkeeping: it neither cancels
     * pending work nor calls the source loader, and callers separately classify expiry versus LRU eviction.
     */
    function remove(key: string): void {
        const entry = entries.get(key);
        if (!entry) return;
        bytes -= entry.bytes;
        entries.delete(key);
    }

    /**
     * Reclaim retained entries whose fixed successful-load age has reached the configured TTL.
     * Return the number removed and update expiry/accounting counters; a failed metadata clock returns zero.
     * This explicit sweep neither starts a timer nor loads replacements or extends any entry's residence.
     */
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

    /**
     * Consider the successful value for retention under key using the configured eligibility and size callbacks.
     * Compute payload, UTF-8 key and entry overhead estimates, reject invalid/oversized accounting, then evict
     * oldest retained entries until both entry and byte bounds permit publication. Recheck age and closure
     * after caller callbacks because they can reenter or close the cache. Failure here leaves source success intact.
     */
    function retain(key: string, value: Value): void {
        if (closed) return;
        const loadedAt = readTime();
        if (loadedAt === undefined) return;
        let cost: number;

        // Eligibility/weight are caller callbacks; metadata faults suppress retention without failing the source result.
        try {
            if (!isCacheable(value)) {
                counts.uncacheable++;
                return;
            }
            const payloadBytes = sizeOf(value);
            if (!Number.isSafeInteger(payloadBytes) || payloadBytes < 0) throw new RangeError('Invalid cache weight');
            cost = payloadBytes + Buffer.byteLength(key, 'utf8') + settings.permissionPolicyCacheEntryOverheadBytes;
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

    /**
     * Register a pending promise under key before synchronously invoking load with captured input.
     * The preinstalled identity coalesces a reentrant same-key read while preserving the loader's admission
     * capture timing. Synchronous throws release that pending identity and reject the original promise;
     * asynchronous outcomes are completed by settle, with eligible success retained only while still open.
     */
    function startLoad(key: string, input: Input): Promise<Value> {
        let resolve!: PermissionCacheLoadResolution<Value>;
        let reject!: PermissionCacheLoadRejection;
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

        /**
         * Complete the already registered caller promise from this load's captured value or thenable.
         * Successful loading may retain the original value, then resolves it; rejected loading increments failures
         * and rejects with the original error. Always release the tracked pending key, including cache shutdown,
         * so completion cannot strand capacity and close cannot prevent existing callers from settling.
         */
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

    /**
     * Return a fixed-age retained hit or one bounded tracked source load for the nonempty key and captured input.
     * Refuse closed caches and invalid keys. A fresh hit moves to the LRU tail without renewing loadedAt;
     * expired/unusable-age entries are discarded. Misses join an existing same-key promise before checking
     * pending capacity; a new load beyond that bound throws the dedicated capacity error rather than running untracked.
     */
    async function get(key: string, input: Input): Promise<Value> {
        if (closed) throw new Error('The policy cache is closed');
        if (typeof key !== 'string' || !key.length) throw new TypeError('A stable nonempty policy cache key is required');

        // A hit changes eviction recency only; successful-load time remains the fixed expiry origin.
        const cached = entries.get(key);
        if (cached) {
            const current = readTime();
            if (current !== undefined && current - cached.loadedAt < settings.permissionPolicyCacheTtlMs) {
                entries.delete(key);
                entries.set(key, cached);
                counts.hits++;
                return cached.value;
            }
            remove(key);
            if (current !== undefined) counts.expired++;
        }

        // Join a tracked same-key load before refusing new work at the independent pending bound.
        counts.misses++;
        const loading = pending.get(key);
        if (loading) {
            counts.coalesced++;
            return loading;
        }
        if (pending.size >= settings.permissionPolicyCacheMaxPendingLoads) {
            counts.refused++;
            throw new PermissionPolicyCacheCapacityError();
        }
        return startLoad(key, input);
    }


    // Expose bookkeeping snapshots and lifecycle controls without exposing the maps or scheduling a sweep.
    return Object.freeze({get, purgeExpired, settings,

        /**
         * Return a detached snapshot of counters, retained entry/byte estimates, pending count and closure state.
         * The snapshot exposes cache bookkeeping for diagnostics without handing callers the mutable maps or
         * counter object. Reading statistics performs no expiry sweep, source access or retention renewal.
         */
        stats: () => ({...counts, entries: entries.size, bytes, pendingLoads: pending.size, closed}),

        /**
         * Permanently close this cache and release all retained entries and estimated byte accounting.
         * Repeated closure is harmless and later get calls refuse. Already pending callers keep their original
         * loader promises and still receive success/error; the closed check prevents their completion from
         * repopulating retained storage. No loader cancellation, persistent write or timer cleanup is implied.
         */
        close() {
            if (closed) return;
            closed = true;
            entries.clear();
            bytes = 0;

            // Pending callers still receive the normal result/error; retain() prevents repopulation.
        }});
}
