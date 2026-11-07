import type {TestValueConsumer, TestValueCallback} from '../../src/types/TestTypes';
import type {PermissionCacheOpenedClose, PermissionCacheStoredDecisionMember} from '../../src/types/TestPermissionTypes';
import type {PermissionPolicyCacheOptions, PermissionPolicyCacheSettings} from '../../src/types/PermissionCacheTypes';
import type {PermissionCompiledSourceStorage} from '../../src/types/PermissionCompiledTypes';
import type {PermissionPair, PermissionRecipient} from '../../src/types/PermissionPolicyTypes';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {createPermissionPolicyCache, PermissionPolicyCacheCapacityError, readPermissionCache} from '../../src/backend/modules/permissions/cache';
import {compilePermissionPolicy, prepareCompiledPermissionMask, preparedPermissionsAllow} from '../../src/backend/modules/permissions/compilation';

const opened: PermissionCacheOpenedClose[] = [];
const limits: PermissionPolicyCacheSettings = {
    permissionPolicyCacheTtlMs: 1000, permissionPolicyCacheEntryOverheadBytes: 128,
    permissionPolicyCacheMaxEntries: 8, permissionPolicyCacheMaxBytes: 4096, permissionPolicyCacheMaxPendingLoads: 2,
};

/** Hold an ordinary getter without timers or external services. */
function deferred<Value>() {
    let resolve!: TestValueConsumer<Value>;
    let reject!: TestValueConsumer<unknown>;
    const promise = new Promise<Value>((accept, refuse) => { resolve = accept; reject = refuse; });
    return {promise, resolve, reject};
}

/** Exercise timer-free retention with one explicit monotonic clock. */
function setup<Value>(load: TestValueCallback<unknown, Value | PromiseLike<Value>>,
    extra: Partial<PermissionPolicyCacheOptions<unknown, Value>> = {}) {
    let clock = 0;
    const cache = createPermissionPolicyCache({load, isCacheable: () => true, sizeOf: () => 16,
        settings: {...limits}, now: () => clock, ...extra});
    opened.push(cache);
    return {cache, at: (value: number) => { clock = value; }};
}

afterEach(() => {
    for (const cache of opened.splice(0)) cache.close();
});

describe('ordinary complete policy TTL reuse', () => {
    it('captures fresh loaders synchronously without coalescing or changing an ordinary cached result', async () => {
        const f = setup(() => 'retained ordinary value');
        await f.cache.get('scope', null);
        let current = 'fresh original';
        let calls = 0;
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

    it('preserves fresh rejection identity and refuses untracked ordinary work when setup fails', async () => {
        const failure = new Error('fresh loader failure');
        await expect(readPermissionCache({mode: 'fresh', load: () => Promise.reject(failure)})).rejects.toBe(failure);
        await expect(readPermissionCache({mode: 'ordinary', cache: () => { throw failure; },
            key: 'scope', input: null})).rejects.toBe(failure);
    });

    it.each([true, false])('keeps a complete %s result until absolute expiry without renewal', async allowed => {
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

    it('retains a coherent complete value instead of mixing old policy with newly changed membership', async () => {
        let stored: Readonly<PermissionCacheStoredDecisionMember> = Object.freeze({decision: 'allow', member: false});
        const f = setup(() => stored);
        const old = await f.cache.get('scope', null);
        stored = Object.freeze({decision: 'deny', member: true});
        f.at(10);
        expect(await f.cache.get('scope', null)).toBe(old);
        expect(old.decision === 'allow' && old.member).toBe(false);
        f.at(1000);
        expect(await f.cache.get('scope', null)).toBe(stored);
    });

    it('does not retain fulfilled failed evidence, including concurrent callers', async () => {
        let stored = {status: 'failed', allowed: false};
        const f = setup(() => stored, {isCacheable: value => value.status === 'complete'});
        const first = f.cache.get('p', null);
        const second = f.cache.get('p', null);
        expect(await first).toBe(stored);
        expect(await second).toBe(stored);
        expect(f.cache.stats()).toMatchObject({entries: 0, loads: 1, coalesced: 1, uncacheable: 1});
        stored = {status: 'complete', allowed: true};
        expect(await f.cache.get('p', null)).toBe(stored);
        expect(f.cache.stats()).toMatchObject({entries: 1, loads: 2});
    });

    it('preserves synchronous and asynchronous loader errors and permits the next fresh read', async () => {
        const failure = new Error('ordinary service refused');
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

    it('invokes the loader synchronously after registering the pending key', async () => {
        const input = {actorId: 'actorA', rootId: 'rootA'};
        let observed: string | undefined;
        let reentrant: Promise<string> | undefined;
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

    it('keeps actor/account/resource namespaces and opaque case identities exact as supplied', async () => {
        const f = setup(input => input);
        const keys = ['full:actorA:rootA', 'guest:actorA:rootA', 'full:actorB:rootA',
            'full:actorA:rootB', 'opaque:Case', 'opaque:case'];
        for (const key of keys) expect(await f.cache.get(key, key)).toBe(key);
        for (const key of keys) expect(await f.cache.get(key, 'different input')).toBe(key);
        expect(f.cache.stats()).toMatchObject({loads: keys.length, hits: keys.length});
    });

    it('calculates a complete actor/entity mask once for simultaneous and repeated different subsets', async () => {
        const read: PermissionPair = {capability: 'resource.read', responsibility: 'use'};
        const share: PermissionPair = {capability: 'resource.read', responsibility: 'share'};
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: 'abcdef00-0000-4000-8000-000000000001'};
        const source: PermissionCompiledSourceStorage = {participant: false, eventSource: null, input: {
            resource: {resourceType: 'packing', resourceId: 'abcdef00-0000-4000-8000-000000000002'},
            exists: true, ownerProfileId: 'abcdef00-0000-4000-8000-000000000003', eventId: null,
            acceptedPairs: [], policies: [{target: {kind: 'audience', audience: 'everyone'},
                compiled: compilePermissionPolicy('packing', [{...read, value: 'allow'}, {...share, value: 'deny'}]).compiled}],
        }};
        const held = deferred<void>();
        const calculate = vi.fn(() => prepareCompiledPermissionMask(source, recipient));
        const load = vi.fn(() => {
            const policy = calculate();
            return held.promise.then(() => policy);
        });
        const f = setup(load);
        const first = f.cache.get('same-actor-and-entity', [read]);
        const second = f.cache.get('same-actor-and-entity', [share]);
        expect(load).toHaveBeenCalledOnce();
        expect(calculate).toHaveBeenCalledOnce();
        held.resolve();
        const [one, two] = await Promise.all([first, second]);
        expect(one).toBe(two);
        expect(preparedPermissionsAllow(one, [read])).toBe(true);
        expect(preparedPermissionsAllow(two, [share])).toBe(false);
        const third = await f.cache.get('same-actor-and-entity', [read, share]);
        expect(third).toBe(one);
        expect(preparedPermissionsAllow(third, [read, share])).toBe(false);
        expect(load).toHaveBeenCalledOnce();
        expect(calculate).toHaveBeenCalledOnce();
    });
});

describe('cache retention and normal-service boundaries', () => {
    it('coalesces tracked keys at capacity and refuses distinct overflow without invoking its loader', async () => {
        const held = deferred<string>();
        const load = vi.fn(() => held.promise);
        const f = setup(load, {settings: {...limits, permissionPolicyCacheMaxPendingLoads: 1}});
        const first = f.cache.get('held', 'held');
        const second = f.cache.get('held', 'held');
        await expect(f.cache.get('overflow', null)).rejects.toBeInstanceOf(PermissionPolicyCacheCapacityError);
        await expect(f.cache.get('overflow', null)).rejects.toBeInstanceOf(PermissionPolicyCacheCapacityError);
        expect(load).toHaveBeenCalledOnce();
        expect(f.cache.stats()).toMatchObject({pendingLoads: 1, entries: 0, refused: 2, coalesced: 1});
        held.resolve('held value');
        expect(await Promise.all([first, second])).toEqual(['held value', 'held value']);
        expect(f.cache.stats().pendingLoads).toBe(0);
    });

    it.each([
        {permissionPolicyCacheMaxEntries: 2, permissionPolicyCacheMaxBytes: 4096},
        {permissionPolicyCacheMaxEntries: 8, permissionPolicyCacheMaxBytes: 300},
    ])('evicts least recently used values within both limits: %j', async bounds => {
        const calls = new Map<unknown, number>();
        const f = setup(input => { calls.set(input, (calls.get(input) ?? 0) + 1); return input; },
            {settings: {...limits, ...bounds}, sizeOf: () => 0});
        await f.cache.get('a', 'a'); await f.cache.get('b', 'b');
        await f.cache.get('a', 'a'); await f.cache.get('c', 'c');
        expect(f.cache.stats().entries).toBe(2);
        await f.cache.get('b', 'b');
        expect(calls.get('b')).toBe(2);
        expect(f.cache.stats().bytes).toBeLessThanOrEqual(bounds.permissionPolicyCacheMaxBytes);
        expect(f.cache.stats().entries).toBeLessThanOrEqual(bounds.permissionPolicyCacheMaxEntries);
    });

    it('returns oversized successful values without retention', async () => {
        const value = Object.freeze({allowed: true});
        const f = setup(() => value, {sizeOf: () => 5000});
        expect(await f.cache.get('p', null)).toBe(value);
        expect(await f.cache.get('p', null)).toBe(value);
        expect(f.cache.stats()).toMatchObject({entries: 0, bytes: 0, oversized: 2, loads: 2});
    });

    it.each([NaN, -1, Infinity, Number.MAX_SAFE_INTEGER])('does not reject a successful load for invalid weight %s', async weight => {
        const f = setup(() => true, {sizeOf: () => weight});
        expect(await f.cache.get('p', null)).toBe(true);
        expect(f.cache.stats()).toMatchObject({entries: 0, accountingErrors: 1});
    });

    it('bypasses throwing weight/cacheability metadata but preserves errors from the real loader', async () => {
        const f = setup(() => true, {sizeOf: () => { throw new Error('weight failed'); }});
        expect(await f.cache.get('p', null)).toBe(true);
        const g = setup(() => true, {isCacheable: () => { throw new Error('predicate failed'); }});
        expect(await g.cache.get('p', null)).toBe(true);
        expect(f.cache.stats().accountingErrors).toBe(1);
        expect(g.cache.stats().accountingErrors).toBe(1);
    });

    it('reclaims expired RAM only when its shared job calls purge, without loading or calculating', async () => {
        const f = setup(() => 'value');
        await f.cache.get('p', null);
        f.at(1000);
        expect(f.cache.stats().entries).toBe(1);
        expect(f.cache.purgeExpired()).toBe(1);
        expect(f.cache.stats()).toMatchObject({entries: 0, bytes: 0, loads: 1});
        f.cache.close(); f.cache.close();
    });

    it('never retains results after close, including a pending service and reentrant weighing', async () => {
        const held = deferred<string>();
        const f = setup(() => held.promise);
        const pending = f.cache.get('p', null);
        f.cache.close(); held.resolve('normal result');
        expect(await pending).toBe('normal result');
        expect(f.cache.stats()).toMatchObject({entries: 0, bytes: 0, pendingLoads: 0});
        await expect(f.cache.get('p', null)).rejects.toThrow('closed');
        const g = setup(() => 'normal result', {sizeOf: () => { g.cache.close(); return 1; }});
        expect(await g.cache.get('p', null)).toBe('normal result');
        expect(g.cache.stats()).toMatchObject({entries: 0, bytes: 0});
    });

    it('does not retain a value whose new lease expires during metadata accounting', async () => {
        const f = setup(() => true, {sizeOf: () => { f.at(1000); return 1; }});
        expect(await f.cache.get('p', null)).toBe(true);
        expect(f.cache.stats().entries).toBe(0);
    });

    it('preserves successful loads if an injected metadata clock fails', async () => {
        const f = setup(() => true, {now: () => { throw new Error('clock failed'); }});
        expect(await f.cache.get('p', null)).toBe(true);
        expect(f.cache.purgeExpired()).toBe(0);
        expect(f.cache.stats()).toMatchObject({entries: 0, accountingErrors: 2});
    });

    it('coalesces replacement loads when a failed clock prevents reusing a retained value', async () => {
        let failedClock = false;
        const held = deferred<boolean>();
        const load = vi.fn().mockReturnValueOnce(true).mockReturnValue(held.promise);
        const f = setup(load, {now: () => {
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
