import {randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import settings from '../../src/backend/modules/settings';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {PermissionAudiencePolicy} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/EntityAdminService';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withPermissionReadSnapshot} from '../../src/backend/modules/database/services/PermissionSourceService';
import {checkPermissions, closePermissionPolicyCache, createPermissionCheck, evaluatePermissionBatch, evaluatePermissions,
    getPermissionPolicyCacheStats, getPreparedPermissions} from '../../src/backend/modules/permissions/evaluator';
import {preparedPermissionsAllow} from '../../src/backend/modules/permissions/compilation';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/policies';
import type {PermissionPreparedResult} from '../../src/types/PermissionCompiledTypes';
import type {PermissionContext, PermissionPair, PermissionRecipient, PermissionResourceReference} from '../../src/types/PermissionPolicyTypes';
import type {PermissionHeaderTarget, PermissionStoredDecision} from '../../src/types/PermissionStorageTypes';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {closeIntegrationDatabase, initializeIntegrationDatabase} from '../support/database';
import {pauseAfterQuery, requireQueryAttempt} from '../support/queryScheduling';

const read: PermissionPair = {capability: 'resource.read', responsibility: 'use'};
const description: PermissionPair = {capability: 'description.read', responsibility: 'use'};

/** Create genuine roots independently of later route activation and creation-default conversion. */
async function resource(type: 'packing' | 'event', ownerId: string, eventId?: string): Promise<PermissionResourceReference> {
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
        | 'permissionReadConcurrency' | 'permissionReadQueueLimit' | 'permissionReadWaitMs'>;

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

    it('uses the normal getter when process-cache timer setup fails', async () => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const root = await resource('packing', owner.id);
        await policy(root, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'allow'}]);
        const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id},
            context: 'ordinary' as const, pairs: [read]};
        const timer = vi.spyOn(globalThis, 'setInterval').mockImplementationOnce(() => { throw new Error('Cache timer unavailable'); });
        try {
            expect(await checkPermissions(request)).toEqual({status: 'complete', allowed: true});
            expect(timer).toHaveBeenCalledTimes(1);
        } finally {
            timer.mockRestore();
        }
        expect(await checkPermissions(request)).toEqual({status: 'complete', allowed: true});
    });

    it.each(['unprepared', 'absent'] as const)('does not retain fulfilled %s source failure after the writer repairs it', async failure => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const root: PermissionResourceReference = failure === 'absent'
            ? {resourceType: 'packing', resourceId: randomUUID()} : await resource('packing', owner.id);
        if (failure === 'unprepared') await AppDataSource.getRepository(PermissionAudiencePolicy).save({...root, audience: 'everyone'});
        const request = {resource: root, recipient: {accountKind: 'fullAccount' as const, profileId: actor.id}, context: 'ordinary' as const, pairs: [read]};
        expect(await checkPermissions(request)).toEqual({status: 'failed', reason: failure === 'absent' ? 'incomplete' : 'unavailable'});
        if (failure === 'absent') await getRootRepository(AppDataSource.manager, 'packing').insert({id: root.resourceId,
            owner: {id: owner.id}, title: 'Previously absent source'});
        // Deliberate physical unprepared fixtures have no readable old frame; repairing
        // them here uses actual writer output, without making a read perform the repair.
        if (failure === 'unprepared') await AppDataSource.getRepository(PermissionAudiencePolicy).update({...root, audience: 'everyone'},
            {policyData: inlinePolicyData('packing', [{...read, value: 'allow'}])});
        else await policy(root, {kind: 'audience', audience: 'everyone'}, [{...read, value: 'allow'}]);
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
