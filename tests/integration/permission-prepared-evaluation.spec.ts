/**
 * Exercises the prepared permission subsystem's shared read dispatcher and bounded ordinary complete-mask cache.
 * Real root/policy/registration storage distinguishes eventual ordinary reuse from fresh detailed, relational and
 * named-context reads. Controlled monotonic time exposes completion-based TTL; actual query observations and
 * held completed results retain coherent snapshot, batching, same-key coalescing and admission behavior.
 * Independent malformed bytes, oversized vectors, actor branches and literal result vectors challenge failed-load
 * retention, source completeness, captured private input and local/Event coherence. Helpers use shared production
 * writers/codecs instead of computing an alternative effective mask. Tracked fixture drains, cold per-case caches,
 * settings restoration and observer cleanup retain the existing test budgets; these native reads do not adopt routes.
 */

import type {TestPermissionPerformanceCall, TestPermissionPerformanceVerifier,
    TestPermissionPreparedEvaluationType} from '../../src/types/tests/TestPermissionTypes';
import type {PermissionPreparedResult, PermissionContext, PermissionPair, PermissionRecipient, PermissionResourceReference, PermissionHeaderTarget, PermissionStoredDecision} from '../../src/types/server/PermissionTypes';

import {randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import settings from '../../src/backend/modules/settings';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {APIError} from '../../src/backend/modules/lib/errors';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {
    PermissionAudiencePolicy,
} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {
    readPermissionAccess, withLockedPermissionWrite,
} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withPermissionReadSnapshot} from '../../src/backend/modules/database/services/permissions/reads/reading';
import {
    checkPermissions, closePermissionPolicyCache, createPermissionCheck, evaluatePermissionBatch,
    evaluatePermissions, getPermissionPolicyCacheStats, getPreparedPermissions, getPreparedPermissionsOnManager,
    getPreparedPermissionBatchOnManager, withPermissionQuery,
} from '../../src/backend/modules/permissions/evaluation/evaluator';
import * as cacheBoundary from '../../src/backend/modules/permissions/reading/cache';
import {permissionReadAllows, withPermissionResourceRead} from '../../src/backend/modules/permissions/reading/reading';
import {PERMISSION_WORD_COUNT, preparedPermissionsAllow} from '../../src/backend/modules/permissions/evaluation/compilation';
import * as physicalEncoding from '../../src/backend/modules/database/utils/permissionPolicyEncoding';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';
import {pauseAfterQuery, requireQueryAttempt} from '../support/queryScheduling';

const read: PermissionPair = {capability: 'resource.read', responsibility: 'use'};
const description: PermissionPair = {capability: 'description.read', responsibility: 'use'};

/**
 * Persist one genuine Packing or Event fixture root for the supplied owner and optional actual Event relationship.
 * Use a newly generated UUID, fixed title/June dates and the shared lifecycle repository, then return its saved physical reference.
 * This direct root fixture adds no creation defaults or actor-control proof; the surrounding case supplies explicit policy evidence.
 */
async function resource(type: TestPermissionPreparedEvaluationType, ownerId: string, eventId?: string): Promise<PermissionResourceReference> {

    // Persist one actual root graph before returning its saved identity; fixture policies and any source admission remain separate.
    const root = await getRootRepository(AppDataSource.manager, type).save({id: randomUUID(), owner: {id: ownerId},
        title: 'Prepared permission integration', startDate: '2027-06-01', endDate: '2027-06-03',
        ...(eventId ? {event: {id: eventId}} : {})});
    return {resourceType: type, resourceId: root.id};
}

/**
 * Write this resource's explicit fixture cells through the real canonical/compiled policy owner on a coordinated transaction.
 * Declare the target Profile reference when the target is personal, otherwise retain the existing empty Profile set before source locks.
 * Await actual persistence and propagation of failures; the helper supplies no Session admission or independently computed effective result.
 */
async function policy(reference: PermissionResourceReference, target: PermissionHeaderTarget,
    cells: readonly PermissionStoredDecision[]): Promise<void> {
    await withLockedPermissionWrite(reference, target.kind === 'personal' ? [target.profileId] : [],

        /**
         * Persist the enclosing fixture's target and cells on the supplied coordinated manager.
         * The policy helper already declared any personal Profile reference before source locking; return the actual canonical/compiled writer promise unchanged.
         * This callback adds no new transaction, request admission or test-calculated permission outcome.
         */
        manager => writePermissionDecisions(manager, reference, target, cells));
}

/**
 * Require the supplied prepared result to be complete before an assertion consumes its policy mask.
 * Include the actual result in the status diagnostic, then throw for a failed result so later assertions cannot silently use absent authority.
 * Return the original prepared policy reference unchanged, preserving identity/immutability witnesses and controlled failure distinctions.
 */
function complete(result: PermissionPreparedResult) {
    expect(result.status, JSON.stringify(result)).toBe('complete');
    if (result.status !== 'complete') throw new Error('Expected complete prepared permissions');
    return result.policy;
}

/** Summarize real elapsed samples using nearest-rank percentiles, with null for an empty sample set. */
function permissionCallLatencies(samples: readonly number[]) {
    const ordered = [...samples].sort((left, right) => left - right);
    const percentile = (rank: number) => ordered[Math.ceil(ordered.length * rank) - 1] ?? null;
    return {samples: ordered.length, p50Ms: percentile(.5), p95Ms: percentile(.95), p99Ms: percentile(.99), maxMs: ordered.at(-1) ?? null};
}

/**
 * Run all calls in bounded concurrent groups and time their actual settlement before checking their results.
 * Keep expected denials among successful outcomes. Retain every unexpected result or exception with its call
 * index and elapsed sample. Observe the real ORM statements and release that observer when the wave settles.
 */
async function measurePermissionCalls<Result>(name: string, concurrency: number, calls: readonly TestPermissionPerformanceCall<Result>[],
    verify: TestPermissionPerformanceVerifier<Result>) {
    const observations = [];
    const queries = vi.spyOn(AppDataSource.logger, 'logQuery');

    try {

        // Each group settles before the next starts. Retain results and errors without running assertions during the wave.
        for (let offset = 0; offset < calls.length; offset += concurrency) {
            observations.push(...await Promise.all(calls.slice(offset, offset + concurrency).map(

                /** Time this submitted permission call up to settlement, retaining its original result or error. */
                async function measureCall(call) {
                    const started = performance.now();
                    try {
                        const value = await call();
                        return {status: 'returned', value, elapsedMs: performance.now() - started} as const;
                    } catch (error) {
                        return {status: 'failed', error, elapsedMs: performance.now() - started} as const;
                    }
                })));
        }

        // Count the graph statement separately from transaction and root/actor admission statements.
        const compiledStatements = queries.mock.calls.filter(([sql]) => /\bcompiledRequestedRoots\b/u.test(sql)).length;
        const successful: number[] = [];
        const failures = [];

        // Match each settled result in submission order and preserve both failure kinds and their elapsed samples.
        for (const [index, observation] of observations.entries()) {
            try {
                if (observation.status === 'failed') throw observation.error;
                verify(observation.value, index);
                successful.push(observation.elapsedMs);
            } catch (error) {
                const diagnostic = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
                failures.push({call: index + 1, kind: observation.status === 'failed' ? 'call-error' : 'outcome-mismatch',
                    elapsedMs: observation.elapsedMs, diagnostic});
            }
        }
        return {name, concurrency, calls: calls.length, statements: queries.mock.calls.length, compiledStatements,
            successful: permissionCallLatencies(successful), failed: permissionCallLatencies(failures.map(failure => failure.elapsedMs)), failures};
    } finally {
        queries.mockRestore();
    }
}

describe('ordinary prepared permission evaluation',

    /**
     * Register cache/dispatcher integration scenarios using actual persistence, compiled masks and source snapshot ownership.
     * Share one guarded schema while each case starts a cold cache, controlled monotonic clock and explicit policies; restore captured settings and observers afterward.
     * The cases cover eventual ordinary reuse, fresh contexts, coherent batching, structural input capture and exact source-failure behavior.
     * They do not establish current Profile control for supplied recipients or activate the prepared subsystem on legacy routes.
     */
    () => {
        let elapsed = 100;
        let original: Pick<typeof settings.value, 'permissionPolicyCacheTtlMs' | 'permissionPolicyCacheCleanupIntervalMs'
            | 'permissionPolicyCacheMaxEntries' | 'permissionPolicyCacheMaxBytes' | 'permissionPolicyCacheMaxPendingLoads'
            | 'permissionReadConcurrency' | 'permissionReadQueueLimit' | 'permissionReadWaitMs' | 'permissionSourceBatchSize'>;

        /**
         * Initialize the guarded integration schema, then capture the nine cache/admission/transport settings this suite may change.
         * Retain their actual initialized values for afterEach restoration, including TTL, cleanup interval, entry/byte/pending bounds and read queue/concurrency/wait/batch sizing.
         * This named tracked setup creates no case actor or cache result and retains the existing beforeAll budget.
         */
        async function preparePermissionCacheFixture(): Promise<void> {
            await initializeIntegrationDatabase();

            // Capture exactly the initialized settings this suite changes so every case can restore the caller's actual configuration.
            original = {
                permissionPolicyCacheTtlMs: settings.value.permissionPolicyCacheTtlMs,
                permissionPolicyCacheCleanupIntervalMs: settings.value.permissionPolicyCacheCleanupIntervalMs,
                permissionPolicyCacheMaxEntries: settings.value.permissionPolicyCacheMaxEntries,
                permissionPolicyCacheMaxBytes: settings.value.permissionPolicyCacheMaxBytes,
                permissionPolicyCacheMaxPendingLoads: settings.value.permissionPolicyCacheMaxPendingLoads,
                permissionReadConcurrency: settings.value.permissionReadConcurrency,
                permissionReadQueueLimit: settings.value.permissionReadQueueLimit,
                permissionReadWaitMs: settings.value.permissionReadWaitMs,
                permissionSourceBatchSize: settings.value.permissionSourceBatchSize,
            };
        }
        beforeAll(

            /**
             * Run the named schema/settings preparation through the existing fixture tracker before cache scenarios begin.
             * Await its actual completion under the original 300 second setup budget.
             * The hook retains initialized settings for later restoration and installs no case-specific policy or expected mask.
             */
            async () => { await withIntegrationDatabaseFixture(preparePermissionCacheFixture)(); }, 300_000);
        beforeEach(

            /**
             * Drain earlier tracked work, close the previous cache and reset the test clock to 100 with a 1000 ms ordinary TTL.
             * Observe performance.now through the controlled scalar callback while database I/O and actual timeout scheduling keep their native behavior.
             * New ordinary reads capture the intended per-case settings; no prior retained mask may satisfy this case's first load.
             */
            async () => {
                await drainIntegrationDatabaseFixtures();
                closePermissionPolicyCache();

                // Reset fixed-age metadata and force a cold per-case TTL boundary after prior tracked work/cache closure.
                elapsed = 100;
                settings.value.permissionPolicyCacheTtlMs = 1000;

                // Only the monotonic clock is controlled; driver I/O and timers stay real.
                vi.spyOn(performance, 'now').mockImplementation(

                    /**
                     * Return the current manually controlled elapsed scalar whenever cache/admission metadata reads the monotonic clock.
                     * The enclosing case can move this value across exact TTL boundaries without replacing database operations or native timeout delivery.
                     * The callback has no arguments or side effects; afterEach restores the actual performance method.
                     */
                    () => elapsed);
            });
        afterEach(

            /**
             * Drain this case's registered work before closing its cache, restoring the nine captured settings and restoring all observers.
             * Keep those existing operations sequential so later cases see their original configuration and native clock/logger/query methods.
             * This hook does not rewrite policy rows, cancel running SQL or replace each case's explicit release/child-settlement cleanup.
             */
            async () => {
                await drainIntegrationDatabaseFixtures();
                closePermissionPolicyCache();

                // Restore the captured configuration only after this case's tracked work and cache lifetime have finished.
                Object.assign(settings.value, original);
                vi.restoreAllMocks();
            });
        afterAll(

            /**
             * Drain all registered prepared-evaluation fixtures before closing the actual integration datasource.
             * Retain the existing ordered teardown after per-case cache/settings/observer cleanup.
             * No cache sweep, schema reversal or new failure recovery is introduced by this hook.
             */
            async () => {
                await drainIntegrationDatabaseFixtures();
                await closeIntegrationDatabase();
            });

        /**
         * Measure the actual compiled point, held collection and controlled-resource readers on both workload sizes.
         * The fixed source cases provide independent anonymous and identified results. Setup and oracle checks stay
         * outside the samples, and outcomes and cache reuse are checked without a machine-specific latency threshold.
         */
        it('[mysql] measures typical and stress permission calls against exact admitted outcomes', withIntegrationDatabaseFixture(async function permissionPerformance() {

            // Restore real monotonic time for both measurement and the application. The test's longer ordinary
            // cache lease keeps the matched repeat wave inside the same lease within the existing case budget.
            vi.restoreAllMocks();
            settings.value.permissionPolicyCacheTtlMs = 10_000;
            const owner = await persistIntegrationProfile();
            const profile = await persistIntegrationProfile();
            const parent = await resource('event', owner.id);
            const viewers = [
                {recipient: {accountKind: 'anonymous', profileId: null}, session: {}},
                {recipient: {accountKind: 'fullAccount', profileId: profile.id},
                    session: {profile: {id: profile.id}, auth: {user: {id: profile.user!.id}}},
                },
            ] as const;

            // Each root uses one of four fixed stored cases. Result pairs are written out separately so the
            // oracle checks an identified Personal Allow and Deny as well as Everyone and independent description.
            const scenarios = [
                {publicRead: 'allow', publicDescription: 'allow', personalRead: null, expected: [[true, true], [true, true]]},
                {publicRead: 'allow', publicDescription: 'deny', personalRead: 'deny', expected: [[true, false], [false, false]]},
                {publicRead: 'deny', publicDescription: 'allow', personalRead: 'allow', expected: [[false, true], [true, true]]},
                {publicRead: 'deny', publicDescription: 'deny', personalRead: null, expected: [[false, false], [false, false]]},
            ] as const;
            const roots = Array.from({length: 136}, (_, index) => ({
                reference: {resourceType: 'packing', resourceId: randomUUID()} as const,
                scenario: scenarios[index % scenarios.length]!,
                linked: Math.floor(index / scenarios.length) % 2 === 0,
            }));

            // Bulk-persist only fixture records through the real ORM and compiled-column factory. The timings
            // start after these owners have committed the entire synthetic corpus and the two real Profiles.
            await getRootRepository(AppDataSource.manager, 'packing').insert(roots.map(({reference, linked}) => ({
                id: reference.resourceId, title: 'Permission performance fixture', owner: {id: owner.id},
                ...(linked ? {event: {id: parent.resourceId}} : {}),
            })));
            await AppDataSource.getRepository(PermissionAudiencePolicy).insert(roots.map(({reference, scenario}) => ({
                ...reference, audience: 'everyone', policyData: inlinePolicyData('packing', [
                    {...read, value: scenario.publicRead}, {...description, value: scenario.publicDescription},
                ]),
            })));
            await AppDataSource.getRepository(PermissionPersonalPolicy).insert(roots.flatMap(({reference, scenario}) =>
                scenario.personalRead === null ? [] : [{...reference, profile: {id: profile.id}, policyData: inlinePolicyData('packing', [
                    {...read, value: scenario.personalRead},
                ])}]));

            // This marker follows fixture setup and precedes every measured permission call.
            console.info('[permission-performance-start]');
            const reports = [];
            const waveChecks = [];
            for (const {name, selection, concurrency, heldRoots} of [
                {name: 'typical', selection: roots.slice(0, 8), concurrency: 4, heldRoots: 8},
                {name: 'stress', selection: roots.slice(8), concurrency: 16, heldRoots: 16},
            ]) {
                const points = selection.flatMap(({reference, scenario}) => viewers.map(({recipient, session}, index) => ({
                    reference, recipient, session, expected: scenario.expected[index]!,
                })));

                // Submit the same point pairs twice, first on an empty ordinary cache and then immediately
                // again. The real cache counters distinguish recorded reuse from a second source load.
                closePermissionPolicyCache();
                const pointCalls = points.map(({reference, recipient}) =>

                    /** Read one ordinary point; propagate source refusal instead of treating it as a policy Deny. */
                    async function checkPoint() {
                        const result = await checkPermissions({resource: reference, recipient, context: 'ordinary', pairs: [read]});
                        if (result.status !== 'complete') throw new Error(`Point permission source ${result.reason}`);
                        return result.allowed;
                    });

                /** Check both complete ordinary Allow and Deny against the independent stored fixture case. */
                const verifyPoint = (allowed: boolean, index: number) => expect(allowed).toBe(points[index]!.expected[0]);
                const coldReport = await measurePermissionCalls(`${name}: cold point`, concurrency, pointCalls, verifyPoint);
                const cold = getPermissionPolicyCacheStats();
                const repeatReport = await measurePermissionCalls(`${name}: matching repeat`, concurrency, pointCalls, verifyPoint);
                const repeat = getPermissionPolicyCacheStats();

                // These collections use a new held snapshot for each call, even though ordinary masks are warm.
                // Compare both permission pairs for every ordered resource, across both identity branches.
                const references = selection.map(({reference}) => reference);
                const collectionViewers = Array.from({length: 4}, () => viewers).flat();
                const collectionCalls = collectionViewers.map(({recipient}) =>

                    /** Resolve the ordered collection using the actual manager, selected resources and compiled masks. */
                    async function readCollection() {
                        const result = await withPermissionReadSnapshot(manager =>
                            getPreparedPermissionBatchOnManager(manager, recipient, references));
                        if (result.status !== 'complete') throw new Error(`Collection permission source ${result.reason}`);
                        return result.policies.map(mask => [preparedPermissionsAllow(mask, [read]), preparedPermissionsAllow(mask, [description])]);
                    });
                const collectionReport = await measurePermissionCalls(`${name}: held collection`, concurrency, collectionCalls,
                    (results, index) => expect(results).toEqual(selection.map(({scenario}) => scenario.expected[index % viewers.length])));

                // Use the actual controlled-resource admission path as well. A genuine 403 is the expected
                // negative result of ordinary Read, while a missing or unavailable source stays a test failure.
                const heldPoints = points.slice(0, heldRoots * viewers.length);
                const heldCalls = heldPoints.map(({reference, session}) =>

                    /** Admit this actor and root on the real fresh snapshot, then expose only the checked pair. */
                    async function readHeldResult() {
                        try {
                            return await withPermissionResourceRead({resource: reference, session}, async (_manager, context) =>
                                [true, permissionReadAllows(context, description)]);
                        } catch (error) {
                            if (error instanceof APIError && error.status === 403 && error.message === 'Resource Read not allowed') return [false, null];
                            throw error;
                        }
                    });
                const heldReport = await measurePermissionCalls(`${name}: controlled resource`, concurrency, heldCalls,

                    /** A denied root withholds even a separately Allowed description; an admitted root exposes only allowed pairs. */
                    (result, index) => {
                        const [mayRead, mayReadDescription] = heldPoints[index]!.expected;
                        expect(result).toEqual([mayRead, mayRead ? mayReadDescription : null]);
                    });

                // Retain the deterministic work counters alongside elapsed samples for both fixture sizes.
                reports.push(coldReport, repeatReport, collectionReport, heldReport);
                waveChecks.push({name, pointCalls: pointCalls.length, selection: selection.length, cold, repeat,
                    afterFresh: getPermissionPolicyCacheStats(), coldCompiled: coldReport.compiledStatements,
                    repeatStatements: repeatReport.statements, collectionCompiled: collectionReport.compiledStatements,
                    collectionCalls: collectionCalls.length, heldCompiled: heldReport.compiledStatements, heldCalls: heldCalls.length});
            }

            // Publish every wave and its failures before asserting any timing-independent regression signals.
            const sourceBatchSize = settings.value.permissionSourceBatchSize;
            console.info('[permission-performance]', JSON.stringify({engine: AppDataSource.options.type, fixtureRoots: roots.length,
                cacheTtlMs: settings.value.permissionPolicyCacheTtlMs, readConcurrency: settings.value.permissionReadConcurrency,
                sourceBatchSize, reports, waveChecks}));
            expect(reports.flatMap(({failures}) => failures)).toEqual([]);
            for (const wave of waveChecks) {

                // A warm replay is SQL-free. Fresh readers must still reach the graph and do one source SELECT per chunk.
                expect(wave.cold, wave.name).toMatchObject({loads: wave.pointCalls, hits: 0});
                expect(wave.coldCompiled, wave.name).toBeGreaterThan(0);
                expect(wave.repeat, wave.name).toMatchObject({loads: wave.pointCalls, hits: wave.pointCalls});
                expect(wave.repeatStatements, wave.name).toBe(0);
                expect(wave.afterFresh, wave.name).toEqual(wave.repeat);
                expect(wave.collectionCompiled, wave.name).toBe(wave.collectionCalls * Math.ceil(wave.selection / sourceBatchSize));
                expect(wave.heldCompiled, wave.name).toBe(wave.heldCalls);
            }
        }));

        /**
         * Warm one real ordinary allow through prepared, dynamic-check and static-check consumers, then commit a real deny.
         * Require the old ordinary result during TTL while source inspection, detailed point/batch and relational count see fresh refusal.
         * Check the explicit ordinary/fresh dispatcher mode sequence and cache statistics, with an interval-registration prohibition that remains unused.
         * Restore the timer observer in finally; these scalar-recipient reads do not assert HTTP or current Profile-control admission.
         */
        it('routes point, detailed and relational consumers through one cache boundary while fresh results ignore retained authority', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const root = await resource('packing', owner.id);
            await policy(root, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'allow'}]);
            const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id}, context: 'ordinary' as const};
            const timer = vi.spyOn(globalThis, 'setInterval').mockImplementation(

                /**
                 * Reject any interval registration attempted by the read path while this case's explicit prohibition observer is installed.
                 * Throw the fixed diagnostic if invoked; the enclosing case separately requires that the tested reads made no interval-registration call.
                 * The surrounding finally restores setInterval; this callback does not schedule cleanup or stand for elapsed time.
                 */
                () => { throw new Error('Reads must not schedule cache cleanup'); });
            try {

                // Observe the shared ordinary/fresh dispatcher while keeping real loaders and returned policies unchanged.
                const boundary = vi.spyOn(cacheBoundary, 'readPermissionCache');
                const fixed = createPermissionCheck('packing', [read]);
                expect(preparedPermissionsAllow(complete(await getPreparedPermissions(request)), [read])).toBe(true);
                expect(await checkPermissions({...request, pairs: [read]})).toEqual({status: 'complete', allowed: true});
                expect(await fixed(request)).toEqual({status: 'complete', allowed: true});
                await policy(root, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'deny'}]);

                // A complete old ordinary result is permitted until TTL. Every other mode remains current.
                expect(await fixed(request)).toEqual({status: 'complete', allowed: true});
                expect(preparedPermissionsAllow(complete(await getPreparedPermissions({...request, context: 'sourceInspection'})), [read])).toBe(false);
                expect(await evaluatePermissions({...request, pairs: [read]})).toMatchObject({status: 'complete', results: [{effectiveValue: 'unavailable'}]});
                expect(await evaluatePermissionBatch({recipient: request.recipient, requests: [{...request, pairs: [read]}]}))
                    .toMatchObject({status: 'complete', entries: [{results: [{effectiveValue: 'unavailable'}]}]});
                expect(await withPermissionQuery({resourceType: 'packing', recipient: request.recipient, context: 'ordinary', requiredPairs: [read]},

                    /**
                     * Bound the real Packing candidate relation to the saved fixture root using its existing parameterized ID predicate.
                     * Return the captured query scope without computing an expected decision or selecting unrelated roots.
                     * The relational owner still prepares fresh complete authorization on its actual source snapshot.
                     */
                    scope => scope.where('authorizedRoot.id = :id', {id: root.resourceId}),

                    /**
                     * Count the actual authorized relation after the stored allow has been replaced by deny.
                     * Return the real getCount promise so the outer assertion observes complete zero rather than an ordinary cached allow.
                     * No SQL result or controlled source failure is manufactured by this consumer.
                     */
                    query => query.getCount()))
                    .toEqual({status: 'complete', value: 0});

                // Compare the exact facade mode sequence separately from returned values and aggregate cache statistics.
                expect(boundary.mock.calls.map(([read]) => read.mode)).toEqual([
                    'ordinary', 'ordinary', 'ordinary', 'ordinary', 'fresh', 'fresh', 'fresh', 'fresh',
                ]);
                expect(getPermissionPolicyCacheStats()).toMatchObject({entries: 1, loads: 1, hits: 3});
                expect(timer).not.toHaveBeenCalled();
            } finally { timer.mockRestore(); }
        }));

        /**
         * Load an actual complete allow/deny mask while observing SQL, requiring a real source read but no canonical JSON or modifying statements.
         * Require frozen mask/vector/envelope and failed Reflect.set poisoning attempts, then reuse the UUID alias and different finite selections without additional SQL.
         * Check frozen detached statistics and exact allowed/denied combinations; source preparation remains the single production implementation.
         */
        it('loads one full mask without canonical JSON or writes, then answers different masks without SQL', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const root = await resource('packing', owner.id);
            await policy(root, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'allow'}, {...description, value: 'deny'}]);
            const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id}, context: 'ordinary' as const};
            const queries = vi.spyOn(AppDataSource.logger, 'logQuery');
            try {

                // Capture the real full-mask load and its SQL before challenging immutability or subsequent SQL-free selections.
                const loaded = await getPreparedPermissions(request);
                const first = complete(loaded);
                const statements = queries.mock.calls.map(([sql]) => sql);
                expect(statements.some(sql => /^\s*(SELECT|WITH)\b/i.test(sql))).toBe(true);
                expect(statements.join('\n')).not.toMatch(/policy_json/i);
                expect(statements.some(sql => /^\s*(INSERT|UPDATE|DELETE|REPLACE|ALTER|CREATE|DROP)\b/i.test(sql))).toBe(false);
                expect(Object.isFrozen(first)).toBe(true);
                expect(Object.isFrozen(first.allowed)).toBe(true);

                // The cached envelope is shared too; replacing it must not poison later boolean checks.
                expect(Object.isFrozen(loaded)).toBe(true);

                // Attempt to poison the actual frozen envelope, then retain the original cached authority for later boolean checks.
                expect(Reflect.set(loaded, 'policy', {...first, allowed: first.allowed.map(() => 0xffffffff)})).toBe(false);
                expect(Reflect.set(loaded, 'status', 'failed')).toBe(false);
                queries.mockClear();

                expect(await getPreparedPermissions({...request, resource: {...root, resourceId: root.resourceId.toUpperCase()}}))
                    .toEqual({status: 'complete', policy: first});
                expect(await checkPermissions({...request, pairs: [read]})).toEqual({status: 'complete', allowed: true});
                expect(await checkPermissions({...request, pairs: [description]})).toEqual({status: 'complete', allowed: false});
                expect(await checkPermissions({...request, pairs: [read, description]})).toEqual({status: 'complete', allowed: false});
                const stats = getPermissionPolicyCacheStats();
                expect(stats).toMatchObject({entries: 1, pendingLoads: 0});
                expect(Object.isFrozen(stats)).toBe(true);
                expect(queries).not.toHaveBeenCalled();
            } finally {
                queries.mockRestore();
            }
        }));

        /**
         * Warm one ordinary mask, then change description authority and read ordered aliases through a real held manager.
         * Require fresh denied description despite the warm Allow, preserve captured duplicate positions and reject an
         * inactive manager. Commit another change independently while the read snapshot stays pinned; its point mask
         * must retain the old denial, while a later snapshot observes the new Allow without changing the process cache.
         */
        it('keeps manager-bound masks fresh, ordered and coherent without borrowing ordinary cached authority', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const first = await resource('packing', owner.id);
            const second = await resource('packing', owner.id);
            const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: actor.id};
            await policy(first, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'allow'}, {...description, value: 'allow'}]);
            await policy(second, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'allow'}, {...description, value: 'deny'}]);

            // An ordinary cached Allow must not supply a current information read after an independent writer changes it.
            expect(preparedPermissionsAllow(complete(await getPreparedPermissions({resource: first, recipient, context: 'ordinary'})), [description])).toBe(true);
            await policy(first, {kind: 'audience', audience: 'everyone'}, [{...description, value: 'deny'}]);
            const cache = getPermissionPolicyCacheStats();
            expect(() => getPreparedPermissionBatchOnManager(AppDataSource.manager, recipient, [first])).toThrow('active source snapshot');

            await withPermissionReadSnapshot(async manager => {

                // Capture aliases and duplicates before the caller mutates its own request array.
                const requested = [{...first, resourceId: first.resourceId.toUpperCase()}, {...second}, {...first}];
                const pending = getPreparedPermissionBatchOnManager(manager, recipient, requested);
                requested[0]!.resourceId = second.resourceId;
                const batch = await pending;
                expect(batch.status).toBe('complete');
                if (batch.status !== 'complete') throw new Error('Expected complete manager-bound masks');
                expect(batch.policies.map(mask => mask.resource.resourceId)).toEqual([first.resourceId, second.resourceId, first.resourceId]);
                expect(batch.policies.map(mask => preparedPermissionsAllow(mask, [read]))).toEqual([true, true, true]);
                expect(batch.policies.map(mask => preparedPermissionsAllow(mask, [description]))).toEqual([false, false, false]);
                expect(batch.policies[0]).toBe(batch.policies[2]);

                // The batch already pinned repeatable-read evidence. Another committed writer cannot change this manager's mask.
                await policy(first, {kind: 'audience', audience: 'everyone'}, [{...description, value: 'allow'}]);
                const pinned = complete(await getPreparedPermissionsOnManager(manager, {resource: first, recipient}));
                expect(preparedPermissionsAllow(pinned, [description])).toBe(false);
            });

            // A separate actual snapshot sees the committed value; neither manager-bound read touched the ordinary cache.
            await withPermissionReadSnapshot(async manager => {
                expect(preparedPermissionsAllow(complete(await getPreparedPermissionsOnManager(manager, {resource: first, recipient})), [description])).toBe(true);
            });
            expect(getPermissionPolicyCacheStats()).toEqual(cache);
        }));

        /**
         * Read a valid neighbor alongside an actual missing root and an invalid inactive-audience frame.
         * Require controlled whole-batch failure with no returned policies, even for the protected owner; valid
         * neighboring masks cannot hide corrupt unrequested source evidence. Restore
         * exact saved bytes in finally, then prove the same public manager-bound API admits repaired evidence.
         */
        it('fails the entire manager-bound mask collection for missing or corrupt complete source evidence', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const first = await resource('packing', owner.id);
            const second = await resource('packing', owner.id);
            const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: owner.id};
            const repository = AppDataSource.getRepository(PermissionAudiencePolicy);
            const malformed = await repository.save({...second, audience: 'guest', policyData: inlinePolicyData('packing')});
            const original = malformed.policyData;

            await withPermissionReadSnapshot(async manager => {
                expect(await getPreparedPermissionBatchOnManager(manager, recipient, [first, {...second, resourceId: randomUUID()}]))
                    .toEqual({status: 'failed', reason: 'incomplete'});
            });

            // An inactive Guest row still belongs to complete source evidence for this full-account owner.
            await repository.update(malformed.id, {policyData: {...original, layout: 'invalid-layout'}});
            try {
                await withPermissionReadSnapshot(async manager => {
                    expect(await getPreparedPermissionBatchOnManager(manager, recipient, [first, second]))
                        .toEqual({status: 'failed', reason: 'unavailable'});
                });
            } finally {
                await repository.update(malformed.id, {policyData: original});
            }

            // Restoration is observable through the real API rather than assuming a cleanup write repaired admission.
            await withPermissionReadSnapshot(async manager => {
                const recovered = await getPreparedPermissionBatchOnManager(manager, recipient, [first, second]);
                expect(recovered.status).toBe('complete');
                if (recovered.status !== 'complete') throw new Error('Expected restored manager-bound evidence');
                expect(recovered.policies.map(mask => preparedPermissionsAllow(mask, [read]))).toEqual([true, true]);
            });
            expect(getPermissionPolicyCacheStats()).toBeUndefined();
        }));

        /**
         * Request three distinct real roots under one recipient with transport batch size one and hold the first successfully completed compiled SELECT.
         * Commit deny writes on separate real transactions, then release the reader and require all three old allow masks from one coherent snapshot.
         * Require three source SELECTs on one runner with one START TRANSACTION/COMMIT, ordinary cache hits without SQL and a fresh inspection observing deny.
         * Finally release the hold, settle every individually retained load and restore both query observers.
         */
        it('loads distinct ordinary misses on one committed snapshot across transport chunks and concurrent writes', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const roots = await Promise.all(Array.from({length: 3}, () => resource('packing', owner.id)));
            for (const root of roots) await policy(root, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'allow'}]);

            // Force three distinct ordinary misses through separate transport chunks while preserving one admitted source snapshot.
            settings.value.permissionSourceBatchSize = 1;
            const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: actor.id};
            const queries = vi.spyOn(AppDataSource.logger, 'logQuery');

            /**
             * Recognize this schedule's actual compiled policy SELECT/WITH statements from observed SQL text.
             * Require both the compiledPolicy marker and audience-policy owner so metadata, writes and unrelated selects cannot satisfy its snapshot/count witness.
             * Return only a scheduling predicate; the real query executes before pauseAfterQuery holds its unchanged result.
             */
            const isSourceRead = (sql: string) => /^\s*(SELECT|WITH)\b/i.test(sql)
                && sql.includes('compiledPolicy') && sql.includes('permission_audience_policies');
            const paused = pauseAfterQuery(isSourceRead);

            // Retain every started logical load individually so cleanup can await all children after releasing the real query hold.
            const loads = roots.map(root => getPreparedPermissions({resource: root, recipient, context: 'ordinary'}));
            const all = Promise.all(loads);
            try {
                await requireQueryAttempt(paused.reached, all);

                // The first completed real SELECT establishes the reader's RR snapshot.
                // Writers use separate real transactions while later transport chunks are paused.
                for (const root of roots) await policy(root, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'deny'}]);
                paused.release();
                const results = await all;
                for (const result of results) expect(preparedPermissionsAllow(complete(result), [read])).toBe(true);

                // Attribute all three completed source statements to one actual runner before checking its transaction boundary.
                const sourceCalls = queries.mock.calls.filter(([sql]) => isSourceRead(sql));
                expect(sourceCalls).toHaveLength(3);
                const runners = new Set(sourceCalls.map(([, , runner]) => runner));
                expect(runners.size).toBe(1);
                const [runner] = runners;

                // Require one real START TRANSACTION/COMMIT pair for the shared reader rather than inferring snapshot coherence from identical results alone.
                const transactionSql = queries.mock.calls.filter(([, , selected]) => selected === runner).map(([sql]) => sql);
                expect(transactionSql.filter(sql => /^START TRANSACTION$/i.test(sql))).toHaveLength(1);
                expect(transactionSql.filter(sql => /^COMMIT$/i.test(sql))).toHaveLength(1);
                expect(getPermissionPolicyCacheStats()).toMatchObject({entries: 3, loads: 3});
                queries.mockClear();
                for (const root of roots) {
                    expect(await checkPermissions({resource: root, recipient, context: 'ordinary', pairs: [read]}))
                        .toEqual({status: 'complete', allowed: true});
                }
                expect(queries).not.toHaveBeenCalled();
                expect(preparedPermissionsAllow(complete(await getPreparedPermissions({resource: roots[0]!, recipient,
                    context: 'sourceInspection'})), [read])).toBe(false);
            } finally {
                paused.release();
                await Promise.allSettled(loads);
                paused.stop();
                queries.mockRestore();
            }
        }));

        /**
         * Set one active reader and zero queue slots, then start a root load plus its actor-UUID alias while holding the actual completed source query.
         * Require a different-root miss to fail unavailable before a new runner is allocated, accounting separately for the observer's retained history.
         * Release and require identical coalesced result identity, then let the different root load successfully after capacity is free.
         * Retain both started promises through the existing unconditional release/settlement cleanup.
         */
        it('keeps zero-queue point admission and same-key coalescing without a formation buffer', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const root = await resource('packing', owner.id);
            const other = await resource('packing', owner.id);
            for (const reference of [root, other]) await policy(reference, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'allow'}]);
            settings.value.permissionReadConcurrency = 1;

            // Disable formation/queue buffering under the single-reader limit so another key must refuse before new pool acquisition.
            settings.value.permissionReadQueueLimit = 0;
            const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id}, context: 'ordinary' as const};
            const paused = pauseAfterQuery(

                /**
                 * Select completed SELECT/WITH queries carrying the actual compiledPolicy marker for the zero-queue schedule.
                 * The shared helper forwards the real query before holding a matching successful result, preserving the first source read's manager and connection.
                 * This predicate neither acquires the lock nor proves completion by itself; reached comes from the shared completed-query wrapper.
                 */
                sql => /^\s*(SELECT|WITH)\b/i.test(sql) && sql.includes('compiledPolicy'));
            const first = getPreparedPermissions(request);

            // Start the same logical actor/root request under a UUID case alias and require pending-load coalescing rather than a second snapshot.
            const alias = getPreparedPermissions({...request, recipient: {...request.recipient, profileId: actor.id.toUpperCase()}});
            try {
                await requireQueryAttempt(paused.reached, Promise.all([first, alias]));
                const runners = vi.spyOn(AppDataSource, 'createQueryRunner');

                // pauseAfterQuery already owns this spy and its first real runner.
                // Compare new calls instead of mistaking that retained history for an overflow acquisition.
                const existingRunners = runners.mock.calls.length;
                expect(await getPreparedPermissions({...request, resource: other})).toEqual({status: 'failed', reason: 'unavailable'});
                expect(runners.mock.calls.length).toBe(existingRunners);
                paused.release();
                const [one, two] = await Promise.all([first, alias]);
                expect(preparedPermissionsAllow(complete(one), [read])).toBe(true);
                expect(two).toBe(one);
                expect(getPermissionPolicyCacheStats()).toMatchObject({entries: 1, coalesced: 1});
                expect(preparedPermissionsAllow(complete(await getPreparedPermissions({...request, resource: other})), [read])).toBe(true);
            } finally {
                paused.release();
                await Promise.allSettled([first, alias]);
                paused.stop();
            }
        }));

        /**
         * Insert explicitly malformed bound capability bytes into one of three genuine roots, bypassing only its entity transformer.
         * Require that root incomplete while its two neighbors allow, with one batch attempt plus three isolated source reads on the same snapshot runner.
         * Distinguish four SQL reads from three logical cache loads; require the healthy cached result to need no SQL.
         * Delete only the malformed acceptance in finally, then require a fourth logical load to recover the previously failed uncached root.
         */
        it('isolates malformed stored acceptance bytes on the shared snapshot and never retains the failed mask', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const roots = await Promise.all(Array.from({length: 3}, () => resource('packing', owner.id)));
            for (const root of roots) await policy(root, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'allow'}]);

            // Choose one actual root for invalid UTF8 acceptance while its neighbors retain valid source evidence.
            const malformed = Buffer.from([0xc3, 0x28]);
            const bad = roots[1]!;

            // Bypass only the entity transformer to reproduce corrupt retained bytes.
            // The actual ORM sends bound values; no service, query result or decoder is replaced.
            await AppDataSource.createQueryBuilder().insert().into(PermissionAcceptance).values({
                resourceType: bad.resourceType, resourceId: bad.resourceId,

                /**
                 * Return this raw INSERT's existing named parameter expression for the capability column.
                 * TypeORM treats the function result as SQL syntax, while setParameter separately binds the malformed Buffer and responsibility keeps its normal transformer.
                 * The existing updateEntity(false) avoids save-result hydration of this deliberately invalid key; no alternate decoder or unbound identity value is introduced.
                 */
                capability: () => ':malformedCapability', responsibility: 'use',
            }).setParameter('malformedCapability', malformed).updateEntity(false).execute();
            const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: actor.id};
            const queries = vi.spyOn(AppDataSource.logger, 'logQuery');
            try {

                // Read the three real roots together and retain the failed middle entry alongside both independently healthy results.
                const results = await Promise.all(roots.map(root => getPreparedPermissions({resource: root, recipient, context: 'ordinary'})));
                expect(results[1]).toEqual({status: 'failed', reason: 'incomplete'});
                expect(preparedPermissionsAllow(complete(results[0]!), [read])).toBe(true);
                expect(preparedPermissionsAllow(complete(results[2]!), [read])).toBe(true);
                const sourceCalls = queries.mock.calls.filter(

                    /**
                     * Select actual logged compiled-policy SELECT/WITH statements for the malformed-acceptance isolation witness.
                     * Require both compiledPolicy and permission_audience_policies markers while retaining each call's original QueryRunner attribution.
                     * The outer assertions distinguish one shared batch attempt plus three isolated reads from the cache's three logical loads.
                     */
                    ([sql]) => /^\s*(SELECT|WITH)\b/i.test(sql)
                        && sql.includes('compiledPolicy') && sql.includes('permission_audience_policies'));

                // One batch attempt plus three isolated reads all retain one actual snapshot.
                expect(sourceCalls).toHaveLength(4);
                expect(new Set(sourceCalls.map(([, , runner]) => runner)).size).toBe(1);
                expect(getPermissionPolicyCacheStats()).toMatchObject({entries: 2, loads: 3});
                queries.mockClear();
                expect(await checkPermissions({resource: roots[0]!, recipient, context: 'ordinary', pairs: [read]}))
                    .toEqual({status: 'complete', allowed: true});
                expect(queries).not.toHaveBeenCalled();
            } finally {
                queries.mockRestore();
                await AppDataSource.createQueryBuilder().delete().from(PermissionAcceptance)
                    .where('resource_type = :type AND resource_id = :id AND capability = :capability AND responsibility = :responsibility', {
                        type: bad.resourceType, id: bad.resourceId, capability: malformed,
                        responsibility: physicalEncoding.encodePermissionIdentifier('use', 'responsibility'),
                    }).execute();
            }

            // Reload only after the actual malformed row has been removed; failed ordinary results must leave no retained authority.
            const repaired = await getPreparedPermissions({resource: bad, recipient, context: 'ordinary'});
            expect(preparedPermissionsAllow(complete(repaired), [read])).toBe(true);
            expect(getPermissionPolicyCacheStats()).toMatchObject({entries: 3, loads: 4});
        }));

        /**
         * Persist an Event deny for the explicit high-position attachment pair and lower only the cache's estimated-byte budget to 700.
         * Require empty Allow, six-word explicit Deny and a false selected check on both actual reads.
         * Both successful masks must remain uncached as oversized, with two loads and no hits; the cache counts both independently compacted vectors.
         */
        it('counts a long Deny vector even when the complete Allow vector is empty', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const root = await resource('event', owner.id);
            const finalPair: PermissionPair = {capability: 'event.attachments.read', responsibility: 'pass'};
            await policy(root, {kind: 'audience', audience: 'everyone'}, [{...finalPair, value: 'deny'}]);

            // Apply the explicit estimated-byte threshold before the first cache is created; both compact vectors contribute to its payload cost.
            settings.value.permissionPolicyCacheMaxBytes = 700;
            const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id}, context: 'ordinary' as const};

            // Deny has a high permanent ID and Allow has no bits. Both vectors still
            // occupy the retained mask, so an oversized successful load stays uncached.
            for (let attempt = 0; attempt < 2; attempt++) {
                const result = complete(await getPreparedPermissions(request));
                expect(result.allowed).toHaveLength(0);
                expect(result.explicitDeny).toHaveLength(6);
                expect(preparedPermissionsAllow(result, [finalPair])).toBe(false);
            }
            expect(getPermissionPolicyCacheStats()).toMatchObject({entries: 0, oversized: 2, loads: 2, hits: 0});
        }));

        /**
         * Persist an actual vector one byte beyond the declared compiled extent on an Event whose supplied recipient is its persisted owner.
         * Require unavailable prepared/detailed/relational results and the protected Access storage error despite ownership and a valid zero prefix.
         * Observe that no decoder call receives an overlong Buffer, then restore the decoder and remove this exact malformed header in finally.
         * The case checks bounded physical-source admission rather than fabricating a decoded error or empty success.
         */
        it('refuses an overlong physical vector before decoding it on every read mode', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const root = await resource('event', owner.id);
            const repository = AppDataSource.getRepository(PermissionAudiencePolicy);
            const policy = await repository.save({...root, audience: 'everyone',
                policyData: {...inlinePolicyData('event'), allow: Buffer.alloc(PERMISSION_WORD_COUNT * 4 + 1)}});
            const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: owner.id},
                context: 'ordinary' as const};

            // Observe actual decoding while the DBAL's bounded projection must prevent this stored oversized Buffer from reaching it.
            const decoder = vi.spyOn(physicalEncoding, 'decodePermissionWords');
            try {

                // The actual database contains the oversized value. Neither protected
                // ownership nor a valid zero prefix makes incomplete evidence usable.
                expect(await getPreparedPermissions(request)).toEqual({status: 'failed', reason: 'unavailable'});
                expect(await evaluatePermissions({...request, pairs: [read]})).toEqual({status: 'failed', reason: 'unavailable'});
                await expect(readPermissionAccess([root], PERMISSION_WORD_COUNT * 4)).rejects.toMatchObject({name: 'PermissionCompiledStorageError'});
                expect(await withPermissionQuery({resourceType: 'event', recipient: request.recipient, context: 'ordinary', requiredPairs: [read]},

                    /**
                     * Limit the real Event candidate relation to the owner fixture whose stored compiled vector is oversized.
                     * Retain its bound ID predicate so malformed unrelated rows cannot explain this refusal.
                     * The permission-query owner must validate complete source evidence before this scope can produce an authorized result.
                     */
                    scope => scope.where('authorizedRoot.id = :id', {id: root.resourceId}),

                    /**
                     * Count a successfully authorized Event relation if source admission reaches this consumer.
                     * Return getCount unchanged; the surrounding case expects unavailable from the real oversized source before accepting a count.
                     * This callback provides no zero-success fallback or alternate decoder.
                     */
                    query => query.getCount()))
                    .toEqual({status: 'failed', reason: 'unavailable'});
                expect(decoder.mock.calls.every(([value]) => !Buffer.isBuffer(value) || value.length <= PERMISSION_WORD_COUNT * 4)).toBe(true);
            } finally {
                decoder.mockRestore();
                await repository.remove(policy);
            }
        }));

        /**
         * Create a static read checker, mutate the caller's original pair array and require the original selection to remain bound, with host mismatch rejected before SQL.
         * Commit deny and preserve the ordinary TTL hit while access and both explicitly present localPolicy variants use fresh reads.
         * Presence includes an undefined value: static/dynamic/prepared facades must all observe deny without replacing the ordinary cached mask.
         * Detailed point/batch remain current, and an exact 1000 ms clock advance finally refreshes the ordinary result.
         */
        it('binds a static requirement once while sharing ordinary hits and fresh privileged checks', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const root = await resource('packing', owner.id);
            const target = {kind: 'audience' as const, audience: 'everyone' as const};
            await policy(root, target, [{...read, value: 'allow'}, {...description, value: 'deny'}]);

            // Construct the static operation selection before mutating caller-owned pair data, keeping selection identity separate from loaded policy identity.
            const pairs = [{...read}];
            const checker = createPermissionCheck('packing', pairs);
            pairs[0]!.capability = 'description.read';
            const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id}, context: 'ordinary' as const};
            expect(await checker(request)).toEqual({status: 'complete', allowed: true});
            const queries = vi.spyOn(AppDataSource.logger, 'logQuery');
            try {
                expect(await checker(request)).toEqual({status: 'complete', allowed: true});
                await expect(checker({...request, resource: {...root, resourceType: 'event'}})).rejects.toThrow('Mismatched permission selection host');
                expect(queries).not.toHaveBeenCalled();
            } finally {
                queries.mockRestore();
            }
            await policy(root, target, [{...read, value: 'deny'}]);
            expect(await checker(request)).toEqual({status: 'complete', allowed: true});
            expect(await checker({...request, context: 'access'})).toEqual({status: 'complete', allowed: false});

            // Challenge own-field inspection presence separately from its value, including an explicitly undefined localPolicy.
            for (const localPolicy of [undefined, {kind: 'audience' as const, audience: 'everyone' as const}]) {

                // Presence, including an explicitly undefined field, selects fresh
                // inspection. It must not replace the retained ordinary result.
                const inspectionRequest = {...request, localPolicy};
                expect(await checker(inspectionRequest)).toEqual({status: 'complete', allowed: false});
                expect(await checkPermissions({...inspectionRequest, pairs: [read]})).toEqual({status: 'complete', allowed: false});
                expect(preparedPermissionsAllow(complete(await getPreparedPermissions(inspectionRequest)), [read])).toBe(false);
                expect(await checker(request)).toEqual({status: 'complete', allowed: true});
            }
            expect(await evaluatePermissions({...request, pairs: [read]})).toMatchObject({status: 'complete', results: [{winningValue: 'deny'}]});
            expect(await evaluatePermissionBatch({recipient: request.recipient, requests: [{...request, pairs: [read]}]}))
                .toMatchObject({status: 'complete', entries: [{results: [{winningValue: 'deny'}]}]});
            elapsed += 1000;
            expect(await checker(request)).toEqual({status: 'complete', allowed: false});
        }));

        /**
         * Hold the successful COMMIT response before the loader returns, move the controlled clock to 5000, release and retain the actual allow mask.
         * After a separate deny commit, require a cache hit without SQL at 5999 and a real refreshing read at 6000, followed by another SQL-free hit.
         * The database commit already completed before the hold; the case establishes cache age after loader/runner completion, not a prolonged uncommitted transaction.
         * Release/stop the query hold and settle the started load through its existing cleanup.
         */
        it('starts TTL after a slow real getter returns and refreshes committed Deny exactly at expiry', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const root = await resource('packing', owner.id);
            const target = {kind: 'audience' as const, audience: 'everyone' as const};
            await policy(root, target, [{...read, value: 'allow'}]);
            const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id}, context: 'ordinary' as const};
            const pause = pauseAfterQuery(

                /**
                 * Select the actual completed COMMIT statement before the shared wrapper returns its driver result to the loader.
                 * The database commit has already happened at this hold; the loader/runner lifetime has not yet returned for cache retention.
                 * This exposes completion-based TTL without claiming that an uncommitted database transaction remains locked during the clock jump.
                 */
                sql => /^\s*COMMIT\b/i.test(sql));
            const loading = getPreparedPermissions(request);
            try {
                await requireQueryAttempt(pause.reached, loading);

                // Move the metadata clock after the real COMMIT completed but before its held response lets the loader finish and stamp retention.
                elapsed = 5000;
                pause.release();
                expect(preparedPermissionsAllow(complete(await loading), [read])).toBe(true);
            } finally {
                pause.release();
                pause.stop();
                await loading;
            }
            await policy(root, target, [{...read, value: 'deny'}]);
            const queries = vi.spyOn(AppDataSource.logger, 'logQuery');
            try {

                // Check the final millisecond before the successful-return TTL expires without advancing age from cache hits.
                elapsed = 5999;
                expect(await checkPermissions({...request, pairs: [read]})).toEqual({status: 'complete', allowed: true});
                expect(queries).not.toHaveBeenCalled();

                // Reach the exact fixed-age expiry and require a new real read of the independently committed deny.
                elapsed = 6000;
                expect(await checkPermissions({...request, pairs: [read]})).toEqual({status: 'complete', allowed: false});
                expect(queries.mock.calls.some(([sql]) => /^\s*(SELECT|WITH)\b/i.test(sql))).toBe(true);
                queries.mockClear();
                expect(await checkPermissions({...request, pairs: [read]})).toEqual({status: 'complete', allowed: false});
                expect(queries).not.toHaveBeenCalled();
            } finally {
                queries.mockRestore();
            }
        }));

        /**
         * For the explicit absent-root or invalid-layout variant, require its exact incomplete/unavailable result and preserve any saved malformed header unchanged.
         * Create the formerly absent root when selected, then use the actual locked policy writer to repair canonical/compiled evidence.
         * Require a subsequent real source query and successful check, demonstrating that fulfilled controlled failures were not retained as ordinary authority.
         */
        it.each(['invalid-frame', 'absent'] as const)('does not retain fulfilled %s source failure after the writer repairs it', withIntegrationDatabaseFixture(async failure => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const root: PermissionResourceReference = failure === 'absent'
                ? {resourceType: 'packing', resourceId: randomUUID()} : await resource('packing', owner.id);
            if (failure === 'invalid-frame') await AppDataSource.getRepository(PermissionAudiencePolicy).save({...root, audience: 'everyone',
                policyData: {...inlinePolicyData('packing'), layout: 'unsupported-policy-format'}});

            // Retain exact malformed saved evidence before the failed read so recovery cannot silently rely on reader-side repair.
            const beforeFailure = failure === 'invalid-frame'
                ? await AppDataSource.getRepository(PermissionAudiencePolicy).findOneByOrFail({...root, audience: 'everyone'}) : null;
            const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id}, context: 'ordinary' as const, pairs: [read]};
            expect(await checkPermissions(request)).toEqual({status: 'failed', reason: failure === 'absent' ? 'incomplete' : 'unavailable'});
            if (beforeFailure) expect(await AppDataSource.getRepository(PermissionAudiencePolicy).findOneByOrFail({id: beforeFailure.id}))
                .toEqual(beforeFailure);

            // Create the missing physical root only after its incomplete read, then let the actual policy writer establish valid evidence.
            if (failure === 'absent') await getRootRepository(AppDataSource.manager, 'packing').insert({id: root.resourceId,
                owner: {id: owner.id}, title: 'Previously absent source'});

            // The explicit feature writer repairs changed policy data and its projection.
            // The failed read neither rewrites the bad frame nor retains failed authority.
            await policy(root, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'allow'}]);
            const queries = vi.spyOn(AppDataSource.logger, 'logQuery');
            try {
                expect(await checkPermissions(request)).toEqual({status: 'complete', allowed: true});
                expect(queries.mock.calls.some(([sql]) => /^\s*(SELECT|WITH)\b/i.test(sql))).toBe(true);
            } finally {
                queries.mockRestore();
            }
        }));

        /**
         * Warm a real full-account allow and separately challenge another resource and another Profile with its own personal deny.
         * Reuse the Profile spelling under the explicitly supplied guest branch and then anonymous/null identity, requiring both to remain separate from the full-account hit.
         * These are cache-key/evaluation inputs for already admitted callers; the fixture does not establish live Guest ownership or authentication.
         */
        it('keeps actor, resource and admitted account branches separate in ordinary cache identity', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const other = await persistIntegrationProfile();
            const root = await resource('packing', owner.id);
            const independent = await resource('packing', owner.id);

            // Give only the full-account branch an audience allow so actor/resource/account-kind cache collisions have distinct actual outcomes.
            await policy(root, {kind: 'audience', audience: 'fullAccount'}, [{...read, value: 'allow'}]);
            await policy(root, {kind: 'personal', profileId: other.id}, [{...read, value: 'deny'}]);
            const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id}, context: 'ordinary' as const, pairs: [read]};
            expect(await checkPermissions(request)).toEqual({status: 'complete', allowed: true});
            expect(await checkPermissions({...request, resource: independent})).toEqual({status: 'complete', allowed: false});
            expect(await checkPermissions({...request, recipient: {...request.recipient, profileId: other.id}}))
                .toEqual({status: 'complete', allowed: false});

            // The adapter receives already admitted actors. Reusing a Profile spelling
            // must still not collide across distinct supplied account-kind branches.
            expect(await checkPermissions({...request, recipient: {accountKind: 'guest', profileId: actor.id}}))
                .toEqual({status: 'complete', allowed: false});
            expect(await checkPermissions({...request, recipient: {accountKind: 'anonymous', profileId: null}}))
                .toEqual({status: 'complete', allowed: false});
        }));

        /**
         * Warm ordinary allow, commit deny and retain the old ordinary hit while iterating the five explicitly listed fresh contexts.
         * For each, require both dynamic-check and prepared reads to observe deny with actual source SELECT/WITH work.
         * The final ordinary read must still return its retained allow; this finite context matrix adds no command or credential admission.
         */
        it('bypasses ordinary cache for every named privileged context', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const root = await resource('packing', owner.id);
            const target = {kind: 'audience' as const, audience: 'everyone' as const};
            await policy(root, target, [{...read, value: 'allow'}]);
            const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id}, context: 'ordinary' as const, pairs: [read]};
            expect(await checkPermissions(request)).toEqual({status: 'complete', allowed: true});
            await policy(root, target, [{...read, value: 'deny'}]);
            expect(await checkPermissions(request)).toEqual({status: 'complete', allowed: true});

            // Exercise the five explicit nonordinary context names through fresh reads while retaining the old ordinary cache entry.
            for (const context of ['access', 'connection', 'retainedOwn', 'sourceInspection', 'initialClaim'] as const) {
                const queries = vi.spyOn(AppDataSource.logger, 'logQuery');
                try {
                    expect(await checkPermissions({...request, context})).toEqual({status: 'complete', allowed: false});
                    expect(preparedPermissionsAllow(complete(await getPreparedPermissions({...request, context})), [read])).toBe(false);
                    expect(queries.mock.calls.filter(([sql]) => /^\s*(SELECT|WITH)\b/i.test(sql)).length).toBeGreaterThan(1);
                } finally {
                    queries.mockRestore();
                }
            }
            expect(await checkPermissions(request)).toEqual({status: 'complete', allowed: true});
        }));

        /**
         * For the prepared/check facade variant, hold actual read capacity and start a request carrying private extra markers before mutating its actor/resource/context/pair inputs.
         * After release, require the original prepared identity with no private markers or the original boolean allow, then prove the original ordinary result is cached without SQL.
         * Observe holder startup failure through the arrival signal and release/settle every started child on failure.
         * Keep explicit successful outcome checks and the actual queued-read budget without adding cancellation.
         */
        it.each(['prepared', 'check'] as const)('detaches mutable caller inputs before queued %s reads and retains no extras', withIntegrationDatabaseFixture(async facade => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const other = await persistIntegrationProfile();
            const root = await resource('packing', owner.id);
            const independent = await resource('packing', owner.id);
            await policy(root, {kind: 'personal', profileId: actor.id}, [{...read, value: 'allow'}]);
            settings.value.permissionReadConcurrency = 1;

            // Reserve one held active reader and a bounded two-slot queue for the actual input-capture witness.
            settings.value.permissionReadQueueLimit = 2;
            settings.value.permissionReadWaitMs = 1000;
            const entered = Promise.withResolvers<void>();
            const release = Promise.withResolvers<void>();
            const holder = withPermissionReadSnapshot(

                /**
                 * Signal successful entry to this real admitted snapshot callback, then hold its active capacity until the explicit release resolves.
                 * Return no source facts or fabricated query result; the normal snapshot owner retains transaction/runner completion.
                 * Callback entry resolves entered; the holder observer rejects it if startup fails first.
                 */
                async () => { entered.resolve(); await release.promise; });

            void holder.catch(entered.reject);
            let loading: Promise<unknown> | undefined;
            try {

                // Await callback entry inside the owned release/settlement boundary.
                await entered.promise;

                // Attach deliberate private extra fields before the facade synchronously captures only its supported request scalars.
                const request = {resource: {...root, callerResourceMarker: 'private caller value'},
                    recipient: {accountKind: 'fullAccount' as const, profileId: actor.id, callerActorMarker: 'private actor value'},
                    context: 'ordinary' as PermissionContext, pairs: [{...read}], callerRequestMarker: 'private request value'};
                loading = facade === 'prepared' ? getPreparedPermissions(request) : checkPermissions(request);
                void loading.catch(() => undefined);

                // Retarget every caller-owned dimension after starting the queued facade; its captured request and selection must remain unchanged.
                request.resource.resourceId = independent.resourceId;
                request.recipient.profileId = other.id;
                request.context = 'access';
                request.pairs[0]!.capability = 'description.read';
                release.resolve();
                await holder;

                // Distinguish the prepared identity/privacy result from the boolean facade while requiring the same original policy outcome.
                const result = await loading;
                if (facade === 'prepared') {
                    expect(result).toMatchObject({status: 'complete', policy: {resource: root,
                            recipient: {accountKind: 'fullAccount', profileId: actor.id}}});
                    expect(JSON.stringify(result)).not.toMatch(/caller|private .* value/);
                } else expect(result).toEqual({status: 'complete', allowed: true});
            } finally {
                release.resolve();
                await Promise.allSettled([holder, ...(loading ? [loading] : [])]);
            }
            const queries = vi.spyOn(AppDataSource.logger, 'logQuery');
            try {
                expect(await checkPermissions({resource: root, recipient: {accountKind: 'fullAccount', profileId: actor.id},
                    context: 'ordinary', pairs: [read]})).toEqual({status: 'complete', allowed: true});
                expect(queries).not.toHaveBeenCalled();
            } finally {
                queries.mockRestore();
            }
        }));

        /**
         * Create a child with local denies, actual optional acceptance and Event participant/personal policies whose coherent old Read is denied while description allows.
         * Atomically register the actor and change participant Read to deny; require the ordinary object to remain the exact old complete mask during TTL.
         * Detailed fresh provenance must deny Read and retain the Event personal description winner; after expiry a distinct complete mask keeps those coherent outcomes.
         * Combining old participant allow with fresh registration would invent Read, so no cached component may be independently refreshed.
         */
        it('retains one coherent local/Event result through an atomic policy and participation change', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const event = await resource('event', owner.id);
            const child = await resource('packing', owner.id, event.resourceId);
            await policy(event, {kind: 'audience', audience: 'participant'}, [{...read, value: 'allow'}]);
            await policy(event, {kind: 'personal', profileId: actor.id}, [{...description, value: 'allow'}]);
            await policy(child, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'deny'}, {...description, value: 'deny'}]);
            await AppDataSource.getRepository(PermissionAcceptance).insert([{...child, ...read}, {...child, ...description}]);
            const request = {resource: child, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id}, context: 'ordinary' as const};

            // Retain one complete old local/Event outcome before atomically changing participation and participant policy together.
            const old = complete(await getPreparedPermissions(request));
            expect(preparedPermissionsAllow(old, [read])).toBe(false);
            expect(preparedPermissionsAllow(old, [description])).toBe(true);

            // Old (Allow, not Participant) and new (Deny, Participant) both deny Read.
            // Reusing only an old policy with fresh registration would fabricate Allow.
            await withLockedPermissionWrite(event, [actor.id],

                /**
                 * Persist the actual Event registration and participant-policy deny together on this supplied coordinated manager.
                 * The outer writer declares the actor Profile before source locks; both real writes share its atomic commit.
                 * The next detailed/expired reads must consume coherent new facts, while a retained ordinary mask remains the coherent old result.
                 */
                async manager => {
                    await manager.getRepository(EventRegistration).save({event: {id: event.resourceId}, profile: {id: actor.id},
                        arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
                    await writePermissionDecisions(manager, event, {kind: 'audience', audience: 'participant'}, [{...read, value: 'deny'}]);
                });
            expect(complete(await getPreparedPermissions(request))).toBe(old);

            // Inspect fresh complete provenance independently of the retained ordinary object after the atomic source change.
            const detailed = await evaluatePermissions({...request, pairs: [read, description]});
            expect(detailed).toMatchObject({status: 'complete', results: [
                    {effectiveValue: 'unavailable'}, {effectiveValue: 'allow', winners: [{origin: 'event', policy: {kind: 'personal', profileId: actor.id}}]},
                ]});
            elapsed += 1000;

            // After exact TTL expiry, require a distinct coherent complete mask rather than independently refreshed policy/participation pieces.
            const fresh = complete(await getPreparedPermissions(request));
            expect(fresh).not.toBe(old);
            expect(preparedPermissionsAllow(fresh, [read])).toBe(false);
            expect(preparedPermissionsAllow(fresh, [description])).toBe(true);
        }));

        /**
         * Create actual linked/standalone Packing roots and an Event with deliberately different read/description policies and optional child acceptance.
         * Request seven explicit interleaved entries, including UUID aliases and disjoint/reordered pairs on repeated roots and the shared Event.
         * Collect actual detailed point provenance in order, independently assert the literal seven-entry effective-value vector, then require complete batch equality.
         * Physical source deduplication must preserve every caller's resource spelling, pair subset, result order and scoped provenance.
         */
        it('keeps interleaved duplicate resources and UUID aliases in detailed batch order with disjoint requested pairs', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const event = await resource('event', owner.id);
            const first = await resource('packing', owner.id, event.resourceId);
            const second = await resource('packing', owner.id);
            const everyone = {kind: 'audience' as const, audience: 'everyone' as const};
            await policy(event, everyone, [{...read, value: 'allow'}, {...description, value: 'allow'}]);
            await policy(first, everyone, [{...read, value: 'allow'}, {...description, value: 'deny'}]);
            await policy(second, everyone, [{...read, value: 'deny'}, {...description, value: 'allow'}]);
            await AppDataSource.getRepository(PermissionAcceptance).insert({...first, ...description});
            const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: actor.id};

            // Keep seven caller entries explicit, including repeated logical roots with different spellings and ordered pair subsets.
            const requests = [
                {resource: first, pairs: [read]},
                {resource: second, pairs: [description]},
                {resource: event, pairs: [read]},
                {resource: {...first, resourceId: first.resourceId.toUpperCase()}, pairs: [description]},
                {resource: second, pairs: [read]},
                {resource: first, pairs: [description, read]},
                {resource: {...event, resourceId: event.resourceId.toUpperCase()}, pairs: [description]},
            ].map(request => ({...request, context: 'ordinary' as const}));

            // Physical reads may deduplicate roots/shared Event while callers retain pair subsets and position.
            // Collect actual point provenance in request order, then check an independent literal truth vector
            // before comparing the complete batch entries.
            const expected = [];
            for (const request of requests) {
                const single = await evaluatePermissions({...request, recipient});
                expect(single.status).toBe('complete');
                if (single.status !== 'complete') throw new Error('Expected complete detailed source');
                expected.push({resource: request.resource, results: single.results});
            }
            expect(expected.map(entry => entry.results.map(result => result.effectiveValue))).toEqual([
                ['allow'], ['allow'], ['allow'], ['unavailable'], ['unavailable'], ['unavailable', 'allow'], ['allow'],
            ]);
            expect(await evaluatePermissionBatch({recipient, requests})).toEqual({status: 'complete', entries: expected});
        }));
    });
