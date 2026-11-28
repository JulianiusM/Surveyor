/**
 * Exercises ordinary prepared-permission batching and cache publication through the actual evaluator/compiler/cache
 * owners.
 * Controlled source and snapshot/admission I/O expose formation, actor/resource capture, maximum batch size, held
 * commit and classified per-key isolation without opening a connection.
 * Independent requests distinguish full-mask reuse, fresh point reads, failed/unavailable evidence and
 * close-with-pending-work behavior; successful publication must await the simulated commit boundary.
 * Tracked operations and released gates are drained before restoring settings/spies, so the fixture does not strand a
 * held transaction surrogate or claim actual database locking.
 */

import type {EntityManager} from 'typeorm';
import type {DatabaseManagerAction} from '../../src/types/server/UtilTypes';
import type {PermissionCompiledSourceStorage, PermissionPreparedRequest, PermissionRecipient, PermissionResourceReference} from '../../src/types/server/PermissionTypes';

import type {TestPermissionBatchFixture, TestPermissionBatchGate} from '../../src/types/tests/TestPermissionTypes';
import type {TestValueConsumer, TestVoidCallback} from '../../src/types/tests/TestTypes';
import {DataSource} from 'typeorm';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import settings from '../../src/backend/modules/settings';
import * as compilation from '../../src/backend/modules/permissions/evaluation/compilation';
import {PermissionStorageScopeError} from '../../src/backend/modules/database/errors';
import {RootIdentityScopeError} from '../../src/backend/modules/database/errors';
import {ProfileReferenceScopeError} from '../../src/backend/modules/database/errors';

/** Share only source-read and snapshot/admission spies across the hoisted module replacements. */
const source = vi.hoisted(() => ({read: vi.fn(), snapshot: vi.fn(), reserve: vi.fn()}));

/** Retain the real source module while replacing its storage read with controlled compiled packages. */
vi.mock('../../src/backend/modules/database/services/permissions/PermissionSourceService', async importOriginal => ({
    ...await importOriginal<typeof import('../../src/backend/modules/database/services/permissions/PermissionSourceService')>(),
    readCompiledPermissionSources: source.read,
}));

/** Replace snapshot/admission I/O while leaving the actual evaluator, compiler and cache in use. */
vi.mock('../../src/backend/modules/database/services/permissions/reads/reading', async importOriginal => ({
    ...await importOriginal<typeof import('../../src/backend/modules/database/services/permissions/reads/reading')>(),
    withPermissionReadSnapshot: source.snapshot,
    reservePermissionReadBatch: source.reserve,
}));
import {
    checkPermissions, closePermissionPolicyCache, getPermissionPolicyCacheStats, getPreparedPermissions,
}
    from '../../src/backend/modules/permissions/evaluation/evaluator';

const actor: PermissionRecipient = {accountKind: 'fullAccount', profileId: 'abcdef00-0000-4000-8000-000000000001'};
const otherActor: PermissionRecipient = {accountKind: 'fullAccount', profileId: 'abcdef00-0000-4000-8000-000000000002'};
const original = {permissionReadBatchSize: settings.value.permissionReadBatchSize,
    permissionReadConcurrency: settings.value.permissionReadConcurrency,
    permissionReadWaitMs: settings.value.permissionReadWaitMs,
    permissionReadQueueLimit: settings.value.permissionReadQueueLimit,
    permissionPolicyCacheTtlMs: settings.value.permissionPolicyCacheTtlMs,
    permissionPolicyCacheMaxEntries: settings.value.permissionPolicyCacheMaxEntries,
    permissionPolicyCacheMaxPendingLoads: settings.value.permissionPolicyCacheMaxPendingLoads,
    permissionPolicyCacheMaxBytes: settings.value.permissionPolicyCacheMaxBytes};
const batches: TestPermissionBatchFixture[] = [];
const points: TestPermissionBatchFixture[] = [];
const operations: Promise<unknown>[] = [];
const packages = new Map<string, PermissionCompiledSourceStorage>();
let holdCommits = false;
let includeFailure: Error | undefined;

/**
 * Create one explicitly released/rejected promise boundary for source callback or simulated commit coordination.
 * Return the exact promise and its completion functions without scheduling timers, polling or computing a batching
 * result.
 * The consuming fixture and afterEach own release/drain even when assertions fail.
 */
function gate(): TestPermissionBatchGate {
    let resolve!: TestVoidCallback;
    let reject!: TestValueConsumer<unknown>;
    const promise = new Promise<void>((accept, refuse) => { resolve = accept; reject = refuse; });
    return {promise, resolve, reject};
}

/**
 * Build one actual uninitialized TypeORM manager plus controlled callback-finished and commit gates.
 * The admission facade counts include/run attempts and can fail inclusion; ordinary fixtures pre-release commit while
 * held cases release it explicitly.
 * Return the controlled I/O boundary without implementing batching, cache publication, real SQL transaction or lock
 * coordination.
 */
function snapshot(): TestPermissionBatchFixture {
    const manager = new DataSource({type: 'mysql', database: 'permission_batch_unit'}).manager;
    const callbackFinished = gate();
    const commit = gate();
    if (!holdCommits) commit.resolve();
    const fixture: TestPermissionBatchFixture = {
        manager, callbackFinished, commit, includeCalls: 0, runCalls: 0,
        admission: {

            /**
             * Count this fixture's attempted additional batch inclusion before applying the selected controlled
             * failure.
             * A configured includeFailure is rethrown without fabricating another source read or retaining a logical
             * request.
             * The production evaluator owns batch membership and its refusal handling; this method observes only the
             * admission boundary.
             */
            include() {
                fixture.includeCalls++;
                if (includeFailure) throw includeFailure;
            },
            run,
        },
    };

    /**
     * Invoke the supplied real evaluator action on this fixture's manager and signal when its callback has finished.
     * Retain the action result until the simulated commit promise succeeds; rejection signals callback completion and
     * propagates the same failure.
     * This models the source owner's completion boundary without claiming a real transaction or constructing an
     * effective result.
     */
    async function run<Value>(action: DatabaseManagerAction<Value>): Promise<Value> {
        fixture.runCalls++;
        try {
            const result = await action(manager);
            callbackFinished.resolve();
            await commit.promise;
            return result;
        } catch (error) {
            callbackFinished.resolve();
            throw error;
        }
    }
    return fixture;
}

/**
 * Register the supplied caller operation for the suite's final drain and return that same promise unchanged.
 * AfterEach releases every fixture commit gate before awaiting this tracked work.
 * No rejection is swallowed or replacement evaluation/cache result supplied by this helper.
 */
function track<Value>(operation: Promise<Value>): Promise<Value> {
    operations.push(operation);
    return operation;
}

/**
 * Serialize the resource's exact type/identifier pair as the controlled source-package lookup key.
 * The fixture does not normalize UUIDs here, allowing cases to observe the actual evaluator's captured canonical
 * requests.
 * This key names test data only and supplies no application cache identity or authority.
 */
function key(resource: PermissionResourceReference): string {
    return JSON.stringify([resource.resourceType, resource.resourceId]);
}

/**
 * Create a deterministic Packing resource request for the selected numeric fixture index, recipient and read context.
 * Register its source package using actual compiler-produced allow/deny facts; production validation, effective-mask
 * preparation and subset admission remain under test.
 * Return the request without loading storage or calculating expected batch/cache behavior.
 */
function request(index: number, recipient: PermissionRecipient = actor,
    context: PermissionPreparedRequest['context'] = 'ordinary'): PermissionPreparedRequest {
    const resource = {resourceType: 'packing' as const,
        resourceId: `abcdef00-0000-4000-8000-${index.toString(16).padStart(12, '0')}`};
    packages.set(key(resource), {input: {resource, exists: true, ownerProfileId: null, eventId: null, acceptedPairs: [],
        policies: [{target: {kind: 'audience', audience: 'everyone'}, compiled: compilation.compilePermissionPolicy('packing', [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'description.read', responsibility: 'use', value: 'deny'},
        ]).compiled}]}, participant: false, eventSource: null});
    return {resource, recipient, context};
}

/**
 * Return the controlled compiled source packages for the exact resource references requested by production.
 * Missing package evidence throws the real PermissionStorageScopeError instead of silently returning an empty policy.
 * The manager argument is observed by surrounding cases but this boundary performs no database read or authority
 * evaluation.
 */
function readPackages(_manager: EntityManager, references: readonly PermissionResourceReference[]): PermissionCompiledSourceStorage[] {
    return references.map(reference => {
        const selected = packages.get(key(reference));
        if (!selected) throw new PermissionStorageScopeError();
        return selected;
    });
}

/** Reset cache lifetime and controlled source state, then install ordinary batching limits for each case. */
beforeEach(() => {
    closePermissionPolicyCache();
    batches.length = 0;
    points.length = 0;
    operations.length = 0;
    packages.clear();
    holdCommits = false;
    includeFailure = undefined;
    Object.assign(settings.value, {permissionReadBatchSize: 128, permissionReadQueueLimit: 4096,
        permissionPolicyCacheTtlMs: 60000, permissionPolicyCacheMaxEntries: 64,
        permissionPolicyCacheMaxPendingLoads: 64, permissionPolicyCacheMaxBytes: 1000000});
    source.read.mockReset().mockImplementation(readPackages);

    /** Record one admitted batch surrogate; the production evaluator still decides formation and membership. */
    source.reserve.mockReset().mockImplementation(() => {
        const fixture = snapshot();
        batches.push(fixture);
        return fixture.admission;
    });

    /** Run a fresh point read through its own controlled completion boundary and record the selected manager. */
    source.snapshot.mockReset().mockImplementation((action: DatabaseManagerAction<unknown>) => {
        const fixture = snapshot();
        points.push(fixture);
        return fixture.admission.run(action);
    });
});

/** Release simulated commits and drain tracked work before closing the cache and restoring settings/spies. */
afterEach(async () => {
    for (const fixture of [...batches, ...points]) fixture.commit.resolve();
    await Promise.allSettled(operations);
    closePermissionPolicyCache();
    Object.assign(settings.value, original);
    vi.restoreAllMocks();
});

/** Observe actual prepared-mask grouping and publication while controlling only source/admission completion. */
describe('ordinary prepared permission batching', () => {

    /** Partition ordinary misses by captured actor/account branch and keep source-inspection reads independent. */
    it('groups resources only for one captured Profile/account branch while fresh contexts keep point reads', async () => {
        const first = request(1);
        const second = request(2);
        const guest = request(3, {accountKind: 'guest', profileId: actor.profileId!});
        const other = request(4, otherActor);
        const fresh = {...first, context: 'sourceInspection' as const};
        const results = await Promise.all([first, second, guest, other, fresh].map(value => track(getPreparedPermissions(value))));
        expect(results.every(value => value.status === 'complete')).toBe(true);
        expect(source.reserve).toHaveBeenCalledTimes(3);
        expect(batches.map(value => value.includeCalls)).toEqual([1, 0, 0]);
        expect(points).toHaveLength(1);
        expect(source.read.mock.calls.map(([, resources]) => resources.length).sort()).toEqual([1, 1, 1, 2]);
        expect(source.read.mock.calls.filter(([, resources]) => resources.length === 2)[0]![1])
            .toEqual([first.resource, second.resource]);
        expect(getPermissionPolicyCacheStats()).toMatchObject({entries: 4});
    });

    /** Split five distinct misses at a two-member limit and count first reservations versus later inclusions. */
    it('closes at the configured maximum and reserves each accepted distinct key once', async () => {
        settings.value.permissionReadBatchSize = 2;
        const requests = [1, 2, 3, 4, 5].map(index => request(index));
        const results = await Promise.all(requests.map(value => track(getPreparedPermissions(value))));
        expect(results.every(value => value.status === 'complete')).toBe(true);
        expect(batches.map(value => value.includeCalls)).toEqual([1, 1, 0]);
        expect(batches.map(value => value.runCalls)).toEqual([1, 1, 1]);
        expect(source.read.mock.calls.map(([, resources]) => resources.length)).toEqual([2, 2, 1]);
    });

    /** Mutate caller-owned request objects immediately after dispatch and inspect the source's captured scalars. */
    it('captures actor and resource scalars before the formation microtask can observe caller mutations', async () => {
        const selected = request(1);
        const later = request(2, otherActor);
        const mutable = {resource: {...selected.resource},
            recipient: {accountKind: 'fullAccount' as const, profileId: actor.profileId!}, context: 'ordinary' as const};
        const pending = track(getPreparedPermissions(mutable));
        mutable.resource.resourceId = later.resource.resourceId;
        mutable.recipient.profileId = otherActor.profileId!;
        expect(await pending).toMatchObject({status: 'complete', policy: {resource: selected.resource, recipient: actor}});
        expect(source.read).toHaveBeenCalledOnce();
        expect(source.read.mock.calls[0]![1]).toEqual([selected.resource]);
        expect(source.read.mock.calls[0]![2]).toBe(actor.profileId);
    });

    /** Hold simulated commit after preparation to separate same-key full-mask coalescing from cache publication. */
    it('prepares one full mask for simultaneous case variants and different subsets, publishing only after commit', async () => {
        holdCommits = true;
        const prepare = vi.spyOn(compilation, 'prepareCompiledPermissionMask');
        const firstRequest = request(1);
        const upper = {...firstRequest, resource: {...firstRequest.resource, resourceId: firstRequest.resource.resourceId.toUpperCase()},
            recipient: {...actor, profileId: actor.profileId!.toUpperCase()} as PermissionRecipient};
        const first = track(getPreparedPermissions(upper));
        const second = track(checkPermissions({...firstRequest, pairs: [{capability: 'resource.read', responsibility: 'use'}]}));
        let settled = false;
        void first.then(() => { settled = true; });
        await batches[0]!.callbackFinished.promise;
        expect(prepare).toHaveBeenCalledOnce();
        expect(source.read).toHaveBeenCalledOnce();
        expect(source.read.mock.calls[0]![1]).toEqual([firstRequest.resource]);
        expect(source.read.mock.calls[0]![2]).toBe(actor.profileId);
        expect(settled).toBe(false);
        expect(getPermissionPolicyCacheStats()).toMatchObject({entries: 0, pendingLoads: 1});

        // A different subset joins the same pending full mask even after its source callback has finished.
        const third = track(checkPermissions({...firstRequest, pairs: [{capability: 'description.read', responsibility: 'use'}]}));
        expect(batches).toHaveLength(1);
        expect(batches[0]!.includeCalls).toBe(0);

        // Only released simulated commit permits publication; later subsets must reuse the single prepared mask.
        batches[0]!.commit.resolve();
        expect(await first).toMatchObject({status: 'complete'});
        expect(await second).toEqual({status: 'complete', allowed: true});
        expect(await third).toEqual({status: 'complete', allowed: false});
        expect(await track(checkPermissions({...firstRequest, pairs: [{capability: 'resource.read', responsibility: 'use'}]})))
            .toEqual({status: 'complete', allowed: true});
        expect(await track(checkPermissions({...firstRequest, pairs: [
            {capability: 'resource.read', responsibility: 'use'}, {capability: 'description.read', responsibility: 'use'},
        ]}))).toEqual({status: 'complete', allowed: false});
        expect(prepare).toHaveBeenCalledOnce();
        expect(source.read).toHaveBeenCalledOnce();
        expect(getPermissionPolicyCacheStats()).toMatchObject({entries: 1, pendingLoads: 0});
    });

    /** Admit a later miss after the first callback finishes and settle its separate snapshot before the first. */
    it('keeps a later arrival outside an already closed snapshot', async () => {
        holdCommits = true;
        const first = track(getPreparedPermissions(request(1)));
        await batches[0]!.callbackFinished.promise;
        const later = track(getPreparedPermissions(request(2)));
        await batches[1]!.callbackFinished.promise;
        expect(batches).toHaveLength(2);
        expect(batches.map(value => value.includeCalls)).toEqual([0, 0]);
        batches[1]!.commit.resolve();
        expect(await later).toMatchObject({status: 'complete'});
        expect(getPermissionPolicyCacheStats()).toMatchObject({entries: 1, pendingLoads: 1});
        batches[0]!.commit.resolve();
        expect(await first).toMatchObject({status: 'complete'});
    });

    /**
     * Reject the controlled commit after preparation, require unavailable evidence and retry from a new source
     * read.
     */
    it('does not cache masks from a failed commit and permits a later fresh ordinary load', async () => {
        holdCommits = true;
        const selected = request(1);
        const first = track(getPreparedPermissions(selected));
        await batches[0]!.callbackFinished.promise;
        batches[0]!.commit.reject(new Error('commit failed'));
        expect(await first).toEqual({status: 'failed', reason: 'unavailable'});
        expect(getPermissionPolicyCacheStats()).toMatchObject({entries: 0, pendingLoads: 0});
        holdCommits = false;
        expect(await track(getPreparedPermissions(selected))).toMatchObject({status: 'complete'});
        expect(source.read).toHaveBeenCalledTimes(2);
        expect(batches).toHaveLength(2);
    });

    /**
     * Corrupt one compiled package while preserving its sibling so frame validation cannot poison the whole
     * batch.
     */
    it('isolates one invalid compiled frame without a source retry or poisoning a valid sibling', async () => {
        const good = request(1);
        const invalid = request(2);
        const stored = packages.get(key(invalid.resource))!;
        packages.set(key(invalid.resource), {...stored, input: {...stored.input, policies: [{...stored.input.policies[0]!,
            compiled: {...stored.input.policies[0]!.compiled, layout: 'unknown encoding'}}]}});
        const [one, two] = await Promise.all([good, invalid].map(value => track(getPreparedPermissions(value))));
        expect(one).toMatchObject({status: 'complete'});
        expect(two).toEqual({status: 'failed', reason: 'unavailable'});
        expect(source.read).toHaveBeenCalledOnce();
        expect(getPermissionPolicyCacheStats()).toMatchObject({entries: 1});
        expect(await track(getPreparedPermissions(good))).toBe(one);
        expect(source.read).toHaveBeenCalledOnce();
    });

    /** Retry classified source failures per key on the same admitted manager, retaining only the valid sibling. */
    it.each([() => new PermissionStorageScopeError(), () => new RootIdentityScopeError(),
        () => new ProfileReferenceScopeError('ambiguous-profile')])
    ('isolates classified source defects on the same held manager: %#', async failure => {
        const good = request(1);
        const invalid = request(2);

        /**
         * Fail the combined read and the defective key, but let the healthy isolated key use its compiled
         * package.
         */
        source.read.mockImplementation((manager: EntityManager, references: readonly PermissionResourceReference[]) => {
            if (references.length > 1 || references[0]!.resourceId === invalid.resource.resourceId) throw failure();
            return readPackages(manager, references);
        });
        const [one, two] = await Promise.all([good, invalid].map(value => track(getPreparedPermissions(value))));
        expect(one).toMatchObject({status: 'complete'});
        expect(two).toEqual({status: 'failed', reason: 'incomplete'});
        expect(source.read).toHaveBeenCalledTimes(3);
        expect(source.read.mock.calls.every(([manager]) => manager === batches[0]!.manager)).toBe(true);
        expect(batches).toHaveLength(1);
        expect(batches[0]!.runCalls).toBe(1);
        expect(points).toHaveLength(0);
        expect(getPermissionPolicyCacheStats()).toMatchObject({entries: 1});
    });

    /** Use an unclassified source rejection to require one failed batch without speculative per-key retries. */
    it('does not retry SQL or connection failures as classified per-key isolation', async () => {
        source.read.mockRejectedValue(new Error('database execution failed'));
        const results = await Promise.all([request(1), request(2)].map(value => track(getPreparedPermissions(value))));
        expect(results).toEqual([{status: 'failed', reason: 'unavailable'}, {status: 'failed', reason: 'unavailable'}]);
        expect(source.read).toHaveBeenCalledOnce();
        expect(batches).toHaveLength(1);
        expect(points).toHaveLength(0);
        expect(getPermissionPolicyCacheStats()).toMatchObject({entries: 0});
    });

    /** Refuse a later member before source dispatch, then require a fresh admission when it is retried. */
    it('does not retain an additional logical member when inclusion refuses it', async () => {
        const first = track(getPreparedPermissions(request(1)));
        includeFailure = new Error('logical waiting capacity refused');
        const refused = request(2);
        expect(await track(getPreparedPermissions(refused))).toEqual({status: 'failed', reason: 'unavailable'});
        expect(await first).toMatchObject({status: 'complete'});
        expect(source.read).toHaveBeenCalledOnce();
        expect(source.read.mock.calls[0]![1]).toHaveLength(1);
        includeFailure = undefined;
        expect(await track(getPreparedPermissions(refused))).toMatchObject({status: 'complete'});
        expect(source.read).toHaveBeenCalledTimes(2);
    });

    /** Reject the initial reservation without starting source work or stranding a pending cache key. */
    it('does not retain failed first-member reservations or start their source callback', async () => {
        const selected = request(1);
        source.reserve.mockImplementationOnce(() => { throw new Error('reservation refused'); });
        expect(await track(getPreparedPermissions(selected))).toEqual({status: 'failed', reason: 'unavailable'});
        expect(source.read).not.toHaveBeenCalled();
        expect(getPermissionPolicyCacheStats()).toMatchObject({entries: 0, pendingLoads: 0});
        expect(await track(getPreparedPermissions(selected))).toMatchObject({status: 'complete'});
        expect(source.read).toHaveBeenCalledOnce();
    });

    /** Disable queued batching and observe one coalesced point read for simultaneous ordinary requests. */
    it('keeps zero-queue ordinary reads on the existing point loader with same-key coalescing', async () => {
        settings.value.permissionReadQueueLimit = 0;
        holdCommits = true;
        const selected = request(1);
        const first = track(getPreparedPermissions(selected));
        const second = track(getPreparedPermissions(selected));
        await points[0]!.callbackFinished.promise;
        expect(source.reserve).not.toHaveBeenCalled();
        expect(points).toHaveLength(1);
        expect(source.read).toHaveBeenCalledOnce();
        points[0]!.commit.resolve();
        expect(await second).toBe(await first);
    });

    /** Close during an admitted load, release its completion and verify a later cache lifetime reads again. */
    it('lets an already admitted load settle after the cache closes without retaining its result', async () => {
        holdCommits = true;
        const selected = request(1);
        const pending = track(getPreparedPermissions(selected));
        await batches[0]!.callbackFinished.promise;
        closePermissionPolicyCache();
        batches[0]!.commit.resolve();
        expect(await pending).toMatchObject({status: 'complete'});
        expect(getPermissionPolicyCacheStats()).toBeUndefined();
        holdCommits = false;
        expect(await track(getPreparedPermissions(selected))).toMatchObject({status: 'complete'});
        expect(source.read).toHaveBeenCalledTimes(2);
    });
});
