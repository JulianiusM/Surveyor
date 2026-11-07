import type {TestPermissionPreparedEvaluationType} from '../../src/types/TestPermissionTypes';
import type {PermissionPreparedResult} from '../../src/types/PermissionCompiledTypes';
import type {PermissionContext, PermissionPair, PermissionRecipient, PermissionResourceReference} from '../../src/types/PermissionPolicyTypes';
import type {PermissionHeaderTarget, PermissionStoredDecision} from '../../src/types/PermissionStorageTypes';
import {randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import settings from '../../src/backend/modules/settings';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {PermissionAudiencePolicy} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {readPermissionAccess, withLockedPermissionWrite} from '../../src/backend/modules/database/services/EntityAdminService';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withPermissionReadSnapshot} from '../../src/backend/modules/database/services/PermissionSourceService';
import {checkPermissions, closePermissionPolicyCache, createPermissionCheck, evaluatePermissionBatch, evaluatePermissions,
    getPermissionPolicyCacheStats, getPreparedPermissions, withPermissionQuery} from '../../src/backend/modules/permissions/evaluator';
import * as cacheBoundary from '../../src/backend/modules/permissions/cache';
import {PERMISSION_WORD_COUNT, preparedPermissionsAllow} from '../../src/backend/modules/permissions/compilation';
import * as physicalEncoding from '../../src/backend/modules/database/utils/permissionPolicyEncoding';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/policies';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {closeIntegrationDatabase, initializeIntegrationDatabase} from '../support/database';
import {pauseAfterQuery, requireQueryAttempt} from '../support/queryScheduling';

const read: PermissionPair = {capability: 'resource.read', responsibility: 'use'};
const description: PermissionPair = {capability: 'description.read', responsibility: 'use'};

/** Create genuine roots independently of later route activation and creation-default conversion. */
async function resource(type: TestPermissionPreparedEvaluationType, ownerId: string, eventId?: string): Promise<PermissionResourceReference> {
    const root = await getRootRepository(AppDataSource.manager, type).save({id: randomUUID(), owner: {id: ownerId},
        title: 'Prepared permission integration', startDate: '2027-06-01', endDate: '2027-06-03',
        ...(eventId ? {event: {id: eventId}} : {})});
    return {resourceType: type, resourceId: root.id};
}

/** Ordinary edits use the actual feature merge/compile owner on the existing locked Save transaction. */
async function policy(reference: PermissionResourceReference, target: PermissionHeaderTarget,
    cells: readonly PermissionStoredDecision[]): Promise<void> {
    await withLockedPermissionWrite(reference, target.kind === 'personal' ? [target.profileId] : [],
        manager => writePermissionDecisions(manager, reference, target, cells));
}

function complete(result: PermissionPreparedResult) {
    expect(result.status, JSON.stringify(result)).toBe('complete');
    if (result.status !== 'complete') throw new Error('Expected complete prepared permissions');
    return result.policy;
}

describe('ordinary prepared permission evaluation', () => {
    let elapsed = 100;
    let original: Pick<typeof settings.value, 'permissionPolicyCacheTtlMs' | 'permissionPolicyCacheCleanupIntervalMs'
        | 'permissionPolicyCacheMaxEntries' | 'permissionPolicyCacheMaxBytes' | 'permissionPolicyCacheMaxPendingLoads'
        | 'permissionReadConcurrency' | 'permissionReadQueueLimit' | 'permissionReadWaitMs' | 'permissionSourceBatchSize'>;

    beforeAll(async () => {
        await initializeIntegrationDatabase();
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
    }, 300_000);
    beforeEach(() => {
        closePermissionPolicyCache();
        elapsed = 100;
        settings.value.permissionPolicyCacheTtlMs = 1000;
        // Only the monotonic clock is controlled; driver I/O and timers stay real.
        vi.spyOn(performance, 'now').mockImplementation(() => elapsed);
    });
    afterEach(() => {
        closePermissionPolicyCache();
        Object.assign(settings.value, original);
        vi.restoreAllMocks();
    });
    afterAll(closeIntegrationDatabase);

    it('routes point, detailed and relational consumers through one cache boundary while fresh results ignore retained authority', async () => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const root = await resource('packing', owner.id);
        await policy(root, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'allow'}]);
        const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id}, context: 'ordinary' as const};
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
            scope => scope.where('authorizedRoot.id = :id', {id: root.resourceId}), query => query.getCount()))
            .toEqual({status: 'complete', value: 0});
        expect(boundary.mock.calls.map(([read]) => read.mode)).toEqual([
            'ordinary', 'ordinary', 'ordinary', 'ordinary', 'fresh', 'fresh', 'fresh', 'fresh',
        ]);
        expect(getPermissionPolicyCacheStats()).toMatchObject({entries: 1, loads: 1, hits: 3});
    });

    it('loads one full mask without canonical JSON or writes, then answers different masks without SQL', async () => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const root = await resource('packing', owner.id);
        await policy(root, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'allow'}, {...description, value: 'deny'}]);
        const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id}, context: 'ordinary' as const};
        const queries = vi.spyOn(AppDataSource.logger, 'logQuery');
        try {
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
    });

    it('loads distinct ordinary misses on one committed snapshot across transport chunks and concurrent writes', async () => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const roots = await Promise.all(Array.from({length: 3}, () => resource('packing', owner.id)));
        for (const root of roots) await policy(root, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'allow'}]);
        settings.value.permissionSourceBatchSize = 1;
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: actor.id};
        const queries = vi.spyOn(AppDataSource.logger, 'logQuery');
        const isSourceRead = (sql: string) => /^\s*(SELECT|WITH)\b/i.test(sql)
            && sql.includes('compiledPolicy') && sql.includes('permission_audience_policies');
        const paused = pauseAfterQuery(isSourceRead);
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
            const sourceCalls = queries.mock.calls.filter(([sql]) => isSourceRead(sql));
            expect(sourceCalls).toHaveLength(3);
            const runners = new Set(sourceCalls.map(([, , runner]) => runner));
            expect(runners.size).toBe(1);
            const [runner] = runners;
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
    });

    it('keeps zero-queue point admission and same-key coalescing without a formation buffer', async () => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const root = await resource('packing', owner.id);
        const other = await resource('packing', owner.id);
        for (const reference of [root, other]) await policy(reference, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'allow'}]);
        settings.value.permissionReadConcurrency = 1;
        settings.value.permissionReadQueueLimit = 0;
        const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id}, context: 'ordinary' as const};
        const paused = pauseAfterQuery(sql => /^\s*(SELECT|WITH)\b/i.test(sql) && sql.includes('compiledPolicy'));
        const first = getPreparedPermissions(request);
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
    });

    it('isolates malformed stored acceptance bytes on the shared snapshot and never retains the failed mask', async () => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const roots = await Promise.all(Array.from({length: 3}, () => resource('packing', owner.id)));
        for (const root of roots) await policy(root, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'allow'}]);
        const malformed = Buffer.from([0xc3, 0x28]);
        const bad = roots[1]!;
        // Bypass only the entity transformer to reproduce corrupt retained bytes.
        // The actual ORM sends bound values; no service, query result or decoder is replaced.
        await AppDataSource.createQueryBuilder().insert().into(PermissionAcceptance).values({
            resourceType: bad.resourceType, resourceId: bad.resourceId,
            capability: () => ':malformedCapability', responsibility: 'use',
        }).setParameter('malformedCapability', malformed).updateEntity(false).execute();
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: actor.id};
        const queries = vi.spyOn(AppDataSource.logger, 'logQuery');
        try {
            const results = await Promise.all(roots.map(root => getPreparedPermissions({resource: root, recipient, context: 'ordinary'})));
            expect(results[1]).toEqual({status: 'failed', reason: 'incomplete'});
            expect(preparedPermissionsAllow(complete(results[0]!), [read])).toBe(true);
            expect(preparedPermissionsAllow(complete(results[2]!), [read])).toBe(true);
            const sourceCalls = queries.mock.calls.filter(([sql]) => /^\s*(SELECT|WITH)\b/i.test(sql)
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
        const repaired = await getPreparedPermissions({resource: bad, recipient, context: 'ordinary'});
        expect(preparedPermissionsAllow(complete(repaired), [read])).toBe(true);
        expect(getPermissionPolicyCacheStats()).toMatchObject({entries: 3, loads: 4});
    });

    it('counts a long Deny vector even when the complete Allow vector is empty', async () => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const root = await resource('event', owner.id);
        const finalPair: PermissionPair = {capability: 'event.attachments.read', responsibility: 'pass'};
        await policy(root, {kind: 'audience', audience: 'everyone'}, [{...finalPair, value: 'deny'}]);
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
    });

    it('refuses an overlong physical vector before decoding it on every read mode', async () => {
        const owner = await persistIntegrationProfile();
        const root = await resource('event', owner.id);
        const repository = AppDataSource.getRepository(PermissionAudiencePolicy);
        const policy = await repository.save({...root, audience: 'everyone',
            policyData: {...inlinePolicyData('event'), allow: Buffer.alloc(1_048_576)}});
        const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: owner.id},
            context: 'ordinary' as const};
        const decoder = vi.spyOn(physicalEncoding, 'decodePermissionWords');
        try {
            // The actual database contains the oversized value. Neither protected
            // ownership nor a valid zero prefix makes incomplete evidence usable.
            expect(await getPreparedPermissions(request)).toEqual({status: 'failed', reason: 'unavailable'});
            expect(await evaluatePermissions({...request, pairs: [read]})).toEqual({status: 'failed', reason: 'unavailable'});
            await expect(readPermissionAccess([root], PERMISSION_WORD_COUNT * 4)).rejects.toMatchObject({name: 'PermissionCompiledStorageError'});
            expect(await withPermissionQuery({resourceType: 'event', recipient: request.recipient, context: 'ordinary', requiredPairs: [read]},
                scope => scope.where('authorizedRoot.id = :id', {id: root.resourceId}), query => query.getCount()))
                .toEqual({status: 'failed', reason: 'unavailable'});
            expect(decoder.mock.calls.every(([value]) => !Buffer.isBuffer(value) || value.length <= PERMISSION_WORD_COUNT * 4)).toBe(true);
        } finally {
            decoder.mockRestore();
            await repository.remove(policy);
        }
    });

    it('binds a static requirement once while sharing ordinary hits and fresh privileged checks', async () => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const root = await resource('packing', owner.id);
        const target = {kind: 'audience' as const, audience: 'everyone' as const};
        await policy(root, target, [{...read, value: 'allow'}, {...description, value: 'deny'}]);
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
        const inspectionRequest = {...request, localPolicy: undefined};
        expect(await checker(inspectionRequest)).toEqual({status: 'complete', allowed: false});
        elapsed += 1000;
        expect(await checker(request)).toEqual({status: 'complete', allowed: false});
    });

    it('starts TTL after a slow real getter returns and refreshes committed Deny exactly at expiry', async () => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const root = await resource('packing', owner.id);
        const target = {kind: 'audience' as const, audience: 'everyone' as const};
        await policy(root, target, [{...read, value: 'allow'}]);
        const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id}, context: 'ordinary' as const};
        const pause = pauseAfterQuery(sql => /^\s*COMMIT\b/i.test(sql));
        const loading = getPreparedPermissions(request);
        try {
            await requireQueryAttempt(pause.reached, loading);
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
            elapsed = 5999;
            expect(await checkPermissions({...request, pairs: [read]})).toEqual({status: 'complete', allowed: true});
            expect(queries).not.toHaveBeenCalled();
            elapsed = 6000;
            expect(await checkPermissions({...request, pairs: [read]})).toEqual({status: 'complete', allowed: false});
            expect(queries.mock.calls.some(([sql]) => /^\s*(SELECT|WITH)\b/i.test(sql))).toBe(true);
            queries.mockClear();
            expect(await checkPermissions({...request, pairs: [read]})).toEqual({status: 'complete', allowed: false});
            expect(queries).not.toHaveBeenCalled();
        } finally {
            queries.mockRestore();
        }
    });

    it('answers ordinary reads without creating a cache-owned scheduler', async () => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const root = await resource('packing', owner.id);
        await policy(root, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'allow'}]);
        const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id},
            context: 'ordinary' as const, pairs: [read]};
        const timer = vi.spyOn(globalThis, 'setInterval').mockImplementation(() => { throw new Error('Reads must not schedule cache cleanup'); });
        try {
            expect(await checkPermissions(request)).toEqual({status: 'complete', allowed: true});
            expect(await checkPermissions(request)).toEqual({status: 'complete', allowed: true});
            expect(timer).not.toHaveBeenCalled();
            expect(getPermissionPolicyCacheStats()).toMatchObject({entries: 1, loads: 1, hits: 1});
        } finally {
            timer.mockRestore();
        }
    });

    it.each(['invalid-frame', 'absent'] as const)('does not retain fulfilled %s source failure after the writer repairs it', async failure => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const root: PermissionResourceReference = failure === 'absent'
            ? {resourceType: 'packing', resourceId: randomUUID()} : await resource('packing', owner.id);
        if (failure === 'invalid-frame') await AppDataSource.getRepository(PermissionAudiencePolicy).save({...root, audience: 'everyone',
            policyData: {...inlinePolicyData('packing'), layout: 'unsupported-policy-format'}});
        const beforeFailure = failure === 'invalid-frame'
            ? await AppDataSource.getRepository(PermissionAudiencePolicy).findOneByOrFail({...root, audience: 'everyone'}) : null;
        const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id}, context: 'ordinary' as const, pairs: [read]};
        expect(await checkPermissions(request)).toEqual({status: 'failed', reason: failure === 'absent' ? 'incomplete' : 'unavailable'});
        if (beforeFailure) expect(await AppDataSource.getRepository(PermissionAudiencePolicy).findOneByOrFail({id: beforeFailure.id}))
            .toEqual(beforeFailure);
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
    });

    it('keeps actor, resource and admitted account branches separate in ordinary cache identity', async () => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const other = await persistIntegrationProfile();
        const root = await resource('packing', owner.id);
        const independent = await resource('packing', owner.id);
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
    });

    it.each(['access', 'connection', 'retainedOwn', 'sourceInspection', 'initialClaim'] as const)
    ('bypasses ordinary cache for the privileged %s context', async context => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const root = await resource('packing', owner.id);
        const target = {kind: 'audience' as const, audience: 'everyone' as const};
        await policy(root, target, [{...read, value: 'allow'}]);
        const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id}, context: 'ordinary' as const, pairs: [read]};
        expect(await checkPermissions(request)).toEqual({status: 'complete', allowed: true});
        await policy(root, target, [{...read, value: 'deny'}]);
        expect(await checkPermissions(request)).toEqual({status: 'complete', allowed: true});
        const queries = vi.spyOn(AppDataSource.logger, 'logQuery');
        try {
            expect(await checkPermissions({...request, context})).toEqual({status: 'complete', allowed: false});
            expect(preparedPermissionsAllow(complete(await getPreparedPermissions({...request, context})), [read])).toBe(false);
            expect(queries.mock.calls.filter(([sql]) => /^\s*(SELECT|WITH)\b/i.test(sql)).length).toBeGreaterThan(1);
        } finally {
            queries.mockRestore();
        }
    });

    it.each([undefined, {kind: 'audience' as const, audience: 'everyone' as const}])
    ('bypasses ordinary cache for a structural localPolicy field %j', async localPolicy => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const root = await resource('packing', owner.id);
        const target = {kind: 'audience' as const, audience: 'everyone' as const};
        await policy(root, target, [{...read, value: 'allow'}]);
        const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id}, context: 'ordinary' as const, pairs: [read]};
        expect(await checkPermissions(request)).toEqual({status: 'complete', allowed: true});
        await policy(root, target, [{...read, value: 'deny'}]);
        const structural = {...request, localPolicy};
        expect(await checkPermissions(structural)).toEqual({status: 'complete', allowed: false});
        expect(preparedPermissionsAllow(complete(await getPreparedPermissions(structural)), [read])).toBe(false);
        expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{winningValue: 'deny'}]});
        expect(await evaluatePermissionBatch({recipient: request.recipient, requests: [request]}))
            .toMatchObject({status: 'complete', entries: [{results: [{winningValue: 'deny'}]}]});
        expect(await checkPermissions(request)).toEqual({status: 'complete', allowed: true});
    });

    it.each(['prepared', 'check'] as const)('detaches mutable caller inputs before queued %s reads and retains no extras', async facade => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const other = await persistIntegrationProfile();
        const root = await resource('packing', owner.id);
        const independent = await resource('packing', owner.id);
        await policy(root, {kind: 'personal', profileId: actor.id}, [{...read, value: 'allow'}]);
        settings.value.permissionReadConcurrency = 1;
        settings.value.permissionReadQueueLimit = 2;
        settings.value.permissionReadWaitMs = 1000;
        const entered = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        const holder = withPermissionReadSnapshot(async () => { entered.resolve(); await release.promise; });
        await entered.promise;
        const request = {resource: {...root, callerResourceMarker: 'private caller value'},
            recipient: {accountKind: 'fullAccount' as const, profileId: actor.id, callerActorMarker: 'private actor value'},
            context: 'ordinary' as PermissionContext, pairs: [{...read}], callerRequestMarker: 'private request value'};
        const loading = facade === 'prepared' ? getPreparedPermissions(request) : checkPermissions(request);
        request.resource.resourceId = independent.resourceId;
        request.recipient.profileId = other.id;
        request.context = 'access';
        request.pairs[0]!.capability = 'description.read';
        try {
            release.resolve();
            await holder;
            const result = await loading;
            if (facade === 'prepared') {
                expect(result).toMatchObject({status: 'complete', policy: {resource: root,
                    recipient: {accountKind: 'fullAccount', profileId: actor.id}}});
                expect(JSON.stringify(result)).not.toMatch(/caller|private .* value/);
            } else expect(result).toEqual({status: 'complete', allowed: true});
        } finally {
            release.resolve();
            await holder;
            await loading;
        }
        const queries = vi.spyOn(AppDataSource.logger, 'logQuery');
        try {
            expect(await checkPermissions({resource: root, recipient: {accountKind: 'fullAccount', profileId: actor.id},
                context: 'ordinary', pairs: [read]})).toEqual({status: 'complete', allowed: true});
            expect(queries).not.toHaveBeenCalled();
        } finally {
            queries.mockRestore();
        }
    });

    it('retains one coherent local/Event result through an atomic policy and participation change', async () => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const child = await resource('packing', owner.id, event.resourceId);
        await policy(event, {kind: 'audience', audience: 'participant'}, [{...read, value: 'allow'}]);
        await policy(event, {kind: 'personal', profileId: actor.id}, [{...description, value: 'allow'}]);
        await policy(child, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'deny'}, {...description, value: 'deny'}]);
        await AppDataSource.getRepository(PermissionAcceptance).insert([{...child, ...read}, {...child, ...description}]);
        const request = {resource: child, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id}, context: 'ordinary' as const};
        const old = complete(await getPreparedPermissions(request));
        expect(preparedPermissionsAllow(old, [read])).toBe(false);
        expect(preparedPermissionsAllow(old, [description])).toBe(true);

        // Old (Allow, not Participant) and new (Deny, Participant) both deny Read.
        // Reusing only an old policy with fresh registration would fabricate Allow.
        await withLockedPermissionWrite(event, [actor.id], async manager => {
            await manager.getRepository(EventRegistration).save({event: {id: event.resourceId}, profile: {id: actor.id},
                arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            await writePermissionDecisions(manager, event, {kind: 'audience', audience: 'participant'}, [{...read, value: 'deny'}]);
        });
        expect(complete(await getPreparedPermissions(request))).toBe(old);
        const detailed = await evaluatePermissions({...request, pairs: [read, description]});
        expect(detailed).toMatchObject({status: 'complete', results: [
            {effectiveValue: 'unavailable'}, {effectiveValue: 'allow', winners: [{origin: 'event', policy: {kind: 'personal', profileId: actor.id}}]},
        ]});
        elapsed += 1000;
        const fresh = complete(await getPreparedPermissions(request));
        expect(fresh).not.toBe(old);
        expect(preparedPermissionsAllow(fresh, [read])).toBe(false);
        expect(preparedPermissionsAllow(fresh, [description])).toBe(true);
    });

    it('keeps interleaved duplicate resources and UUID aliases in detailed batch order with disjoint requested pairs', async () => {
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
        const requests = [
            {resource: first, pairs: [read]},
            {resource: second, pairs: [description]},
            {resource: event, pairs: [read]},
            {resource: {...first, resourceId: first.resourceId.toUpperCase()}, pairs: [description]},
            {resource: second, pairs: [read]},
            {resource: first, pairs: [description, read]},
            {resource: {...event, resourceId: event.resourceId.toUpperCase()}, pairs: [description]},
        ].map(request => ({...request, context: 'ordinary' as const}));
        // DBAL returns each logical root once. Each caller still owns its pair
        // subset and position, even when that root is also another entry's Event.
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
    });
});
