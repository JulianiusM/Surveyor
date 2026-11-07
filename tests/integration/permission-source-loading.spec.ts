import {randomUUID} from 'node:crypto';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {QueryFailedError, QueryResult} from 'typeorm';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {PermissionAudiencePolicy} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../../src/backend/modules/database/entities/permissions/PermissionGroupMember';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {readCompiledPermissionInputsOnManager, withLockedPermissionWrite} from '../../src/backend/modules/database/services/EntityAdminService';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {loadFullPermissionSourcesForTest} from '../keywords/permissionSourceKeywords';
import {evaluatePermissionBatch, evaluatePermissions, withPermissionQuery} from '../../src/backend/modules/permissions/evaluator';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/policies';
import {PERMISSION_MAX_COMPILED_BYTES} from '../../src/backend/modules/permissions/compilation';
import type {PermissionCompiledSourceRead, PermissionCompiledSourceTransportRow} from '../../src/types/PermissionCompiledTypes';
import settings from '../../src/backend/modules/settings';
import type {PermissionRecipient, PermissionResourceReference, PermissionSourceLoad} from '../../src/types/PermissionPolicyTypes';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {createPackingItemEntity} from '../factories/integrationEntityFactory';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {closeIntegrationDatabase, initializeIntegrationDatabase} from '../support/database';

const read = {capability: 'resource.read' as const, responsibility: 'use' as const};

/** Build real roots through their shared metadata owner, including Survey outside current operational adoption. */
async function resource(type: PermissionResourceReference['resourceType'], ownerId: string, eventId?: string, suppliedId?: string) {
    const root = await getRootRepository(AppDataSource.manager, type).save({id: suppliedId ?? randomUUID(), owner: {id: ownerId},
        title: 'Source loading', startDate: '2027-06-01', endDate: '2027-06-03', ...(eventId ? {event: {id: eventId}} : {})});
    return {resourceType: type, resourceId: root.id} satisfies PermissionResourceReference;
}

/** Keep each fixture read on the same isolation boundary expected from the production evaluator facade. */
function load(resources: readonly PermissionResourceReference[], recipient: PermissionRecipient) {
    return AppDataSource.transaction('REPEATABLE READ', manager => loadFullPermissionSourcesForTest(resources, recipient, manager));
}

/** Fail visibly at the test boundary rather than silently inspect an incomplete source result. */
function complete(result: PermissionSourceLoad | undefined) {
    expect(result?.status).toBe('complete');
    if (!result || result.status !== 'complete') throw new Error('Expected complete source facts');
    return result.facts;
}

/** Persist a genuine registration; neither a policy header nor a local assignment substitutes for it. */
async function register(eventId: string, profileId: string) {
    await AppDataSource.getRepository(EventRegistration).save({event: {id: eventId}, profile: {id: profileId},
        arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
}

/** Read actual physical protection; TypeScript UUID annotations do not describe retained text schemas. */
async function hasNativeUuidColumn(tableName: string, columnName: string): Promise<boolean> {
    const runner = AppDataSource.createQueryRunner();
    try {
        const table = await runner.getTable(tableName);
        const column = table?.findColumnByName(columnName);
        if (!column) throw new Error('Expected identity fixture column');
        return column.type === 'uuid';
    } finally {
        await runner.release();
    }
}

describe('complete permission source loading', () => {
    beforeAll(initializeIntegrationDatabase, 300_000);
    afterAll(closeIntegrationDatabase);

    it('keeps owner, personal, Event and membership identity matching equivalent without expanding UUID aliases', async () => {
        const original = await persistIntegrationProfile();
        const actor = await AppDataSource.getRepository(Profile).save({id: `a${randomUUID().slice(1)}`,
            name: 'Identity comparison viewer', user: {id: original.user!.id}});
        const owner = await persistIntegrationProfile();
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: actor.id};
        const cases = [
            {kind: 'owner', table: 'packing_lists', column: 'owner_id'},
            {kind: 'eventOwner', table: 'events', column: 'owner_id'},
            {kind: 'personal', table: 'permission_personal_policies', column: 'profile_id'},
            {kind: 'eventReference', table: 'packing_lists', column: 'event_id'},
            {kind: 'groupMember', table: 'permission_group_members', column: 'profile_id'},
            {kind: 'registration', table: 'event_registrations', column: 'profile_id'},
        ] as const;

        // Run before deliberately malformed later fixtures: each SQL completeness scope sees only its own case.
        for (const uppercase of [false, true]) {
            for (const testCase of cases) {
                const roots: PermissionResourceReference[] = [];
                const attemptedRoots: PermissionResourceReference[] = [];
                const expectedOwners = new Map<string, string>();
                const policies: number[] = [];
                const personalPolicies: number[] = [];
                const groups: string[] = [];
                const spelling = (value: string) => uppercase ? value.toUpperCase() : `á${value.slice(1)}`;

                /** Retain exact fixture roots for cleanup, including failed native-UUID input paths. */
                async function createRoot(type: PermissionResourceReference['resourceType'], ownerId: string, eventId?: string) {
                    const suppliedId = `a${randomUUID().slice(1)}`;
                    attemptedRoots.push({resourceType: type, resourceId: suppliedId});
                    const reference = await resource(type, ownerId, eventId, suppliedId);
                    roots.push(reference);
                    expectedOwners.set(reference.resourceId, ownerId.toLowerCase());
                    return reference;
                }

                /** Construct one actual FK/source boundary; no service or database result is mocked. */
                async function prepare(): Promise<PermissionResourceReference> {
                    if (testCase.kind === 'owner') return createRoot('packing', spelling(actor.id));
                    if (testCase.kind === 'registration') {
                        const event = await createRoot('event', owner.id);
                        const target = await createRoot('packing', owner.id, event.resourceId);
                        const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...target, audience: 'participant',
                            policyData: inlinePolicyData('packing', [{...read, value: 'allow'}])});
                        policies.push(policy.id);
                        await register(event.resourceId, spelling(actor.id));
                        return target;
                    }
                    if (testCase.kind === 'eventOwner' || testCase.kind === 'eventReference') {
                        const event = await createRoot('event', testCase.kind === 'eventOwner' ? spelling(actor.id) : actor.id);
                        const target = await createRoot('packing', owner.id,
                            testCase.kind === 'eventReference' ? spelling(event.resourceId) : event.resourceId);
                        await AppDataSource.getRepository(PermissionAcceptance).save({...target, ...read});
                        return target;
                    }
                    const target = await createRoot('packing', owner.id);
                    if (testCase.kind === 'personal') {
                        const policy = await AppDataSource.getRepository(PermissionPersonalPolicy).save({...target, profile: {id: spelling(actor.id)},
                            policyData: inlinePolicyData('packing', [{...read, value: 'allow'}])});
                        personalPolicies.push(policy.id);
                        return target;
                    }
                    const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...target, audience: 'everyone',
                        policyData: inlinePolicyData('packing', [{...read, value: 'allow'}])});
                    policies.push(policy.id);
                    const group = await AppDataSource.getRepository(PermissionGroup).save({...target,
                        id: `a${randomUUID().slice(1)}`, name: 'Policy parent identity',
                        policyData: inlinePolicyData('packing', [{...read, value: 'deny'}])});
                    groups.push(group.id);
                    await AppDataSource.getRepository(PermissionGroupMember).save({groupId: group.id,
                        profileId: testCase.kind === 'groupMember' ? spelling(actor.id) : actor.id});
                    return target;
                }

                try {
                    // Native UUID storage rejects malformed accents itself; retained text storage needs read parity.
                    if (!uppercase && await hasNativeUuidColumn(testCase.table, testCase.column)) {
                        const rejectedWrite = prepare();
                        await expect(rejectedWrite).rejects.toMatchObject({name: 'QueryFailedError'});
                        await expect(rejectedWrite).rejects.toThrow(/uuid/i);

                        // Check the exact failed root is absent and every legitimate setup parent remains intact.
                        for (const attempted of attemptedRoots) {
                            const saved = roots.some(reference => reference.resourceId === attempted.resourceId);
                            expect(await getRootRepository(AppDataSource.manager, attempted.resourceType).countBy({id: attempted.resourceId}))
                                .toBe(saved ? 1 : 0);
                        }
                        for (const reference of roots) {
                            expect(await getRootRepository(AppDataSource.manager, reference.resourceType).findOneByOrFail({id: reference.resourceId}))
                                .toMatchObject({id: reference.resourceId, ownerId: expectedOwners.get(reference.resourceId), title: 'Source loading'});
                        }
                        if (testCase.kind === 'personal') expect(await AppDataSource.getRepository(PermissionPersonalPolicy).countBy(roots[0]!)).toBe(0);
                        if (testCase.kind === 'groupMember') expect(await AppDataSource.getRepository(PermissionGroupMember).countBy({groupId: groups[0]!})).toBe(0);
                        if (testCase.kind === 'registration') expect(await AppDataSource.getRepository(EventRegistration).countBy({event: {id: roots[0]!.resourceId}})).toBe(0);
                        expect(await AppDataSource.getRepository(Profile).findOneByOrFail({id: actor.id}))
                            .toMatchObject({id: actor.id, name: 'Identity comparison viewer'});
                        continue;
                    }
                    const target = await prepare();
                    const request = {resource: target, recipient, context: 'ordinary' as const, pairs: [read]};
                    const direct = await evaluatePermissions(request);
                    const batch = await evaluatePermissionBatch({recipient, requests: [request]});
                    const sql = await withPermissionQuery({resourceType: 'packing', recipient, context: 'ordinary', requiredPairs: [read]},
                        scope => scope.where(`${scope.alias}.id = :identityProbeId`, {identityProbeId: target.resourceId}), query => query.getCount());
                    const incomplete = !uppercase;
                    if (incomplete) {
                        expect(direct).toEqual({status: 'failed', reason: 'incomplete'});
                        expect(batch).toEqual({status: 'failed', resource: target, reason: 'incomplete'});
                        expect(sql).toEqual({status: 'failed', reason: 'incomplete'});
                    } else {
                        const allowed = uppercase && testCase.kind !== 'groupMember';
                        expect(direct).toMatchObject({status: 'complete', results: [{effectiveValue: allowed ? 'allow' : 'unavailable'}]});
                        expect(batch).toMatchObject({status: 'complete', entries: [{results: [{effectiveValue: allowed ? 'allow' : 'unavailable'}]}]});
                        expect(sql).toEqual({status: 'complete', value: allowed ? 1 : 0});
                    }
                } finally {
                    // Remove only this case's rows before the next complete SQL source scan.
                    for (const id of groups) await AppDataSource.getRepository(PermissionGroup).delete({id});
                    for (const id of policies) await AppDataSource.getRepository(PermissionAudiencePolicy).delete({id});
                    for (const id of personalPolicies) await AppDataSource.getRepository(PermissionPersonalPolicy).delete({id});
                    for (const reference of roots) await AppDataSource.getRepository(PermissionAcceptance).delete(reference);
                    for (const reference of roots.reverse()) await getRootRepository(AppDataSource.manager, reference.resourceType).delete(reference.resourceId);
                }
            }
        }
    }, 60_000);

    it('loads only the recipient personal/groups but retains inactive audiences and empty local scopes', async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const other = await persistIntegrationProfile();
        const root = await resource('packing', owner.id);
        await AppDataSource.getRepository(PermissionPersonalPolicy).save([
            {...root, profile: {id: viewer.id}, policyData: inlinePolicyData('packing')},
            {...root, profile: {id: other.id}, policyData: inlinePolicyData('packing')},
        ]);
        await AppDataSource.getRepository(PermissionAudiencePolicy).save({...root, audience: 'guest',
            policyData: inlinePolicyData('packing', [{...read, value: 'deny'}])});
        const groups = await AppDataSource.getRepository(PermissionGroup).save([
            {...root, name: 'Viewer group', policyData: inlinePolicyData('packing', [{...read, value: 'allow'}])},
            {...root, name: 'Private unrelated group', policyData: inlinePolicyData('packing', [{...read, value: 'allow'}])},
        ]);
        await AppDataSource.getRepository(PermissionGroupMember).save([
            {groupId: groups[0]!.id, profileId: viewer.id}, {groupId: groups[1]!.id, profileId: other.id},
        ]);

        const facts = complete((await load([root], {accountKind: 'fullAccount', profileId: viewer.id}))[0]);
        expect(facts).toMatchObject({ownerProfileId: owner.id, participant: false, personalHeaderExists: true,
            directGroupIds: [groups[0]!.id], eventSource: null});
        expect(facts.decisions).toHaveLength(2);
        expect(facts.decisions).toContainEqual(expect.objectContaining({value: 'deny', source: expect.objectContaining({policy: {kind: 'audience', audience: 'guest'}})}));
        expect(facts.localPolicies).toContainEqual({policy: {kind: 'personal', profileId: viewer.id}, decisions: []});
        expect(JSON.stringify(facts)).not.toContain(other.id);
        expect(JSON.stringify(facts)).not.toContain('Private unrelated group');
        expect(JSON.stringify(facts)).not.toContain(groups[1]!.id);
    });

    it('uses D03 Event registration for each actual linked host and never for standalone or Survey roots', async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const linked = await Promise.all((['packing', 'drivers', 'activity'] as const)
            .map(type => resource(type, owner.id, event.resourceId)));
        const standalone = await resource('packing', owner.id);
        const survey = await resource('survey', owner.id);
        await register(event.resourceId, viewer.id);

        const facts = (await load([event, ...linked, standalone, survey], {accountKind: 'fullAccount', profileId: viewer.id})).map(complete);
        expect(facts.map(fact => fact.participant)).toEqual([true, true, true, true, false, false]);
        for (const child of facts.slice(1, 4)) {
            expect(child.eventSource?.event).toMatchObject({resource: event, participant: true});
            expect(child.eventSource?.acceptedPairs).toEqual([]);
        }
        const anonymous = (await load([event, ...linked], {accountKind: 'anonymous', profileId: null})).map(complete);
        expect(anonymous.every(fact => !fact.participant && !fact.eventSource?.event.participant)).toBe(true);
    });

    it('keeps child ownership and local assignments separate from Participant and Event ownership', async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const event = await resource('event', viewer.id);
        const child = await resource('packing', owner.id, event.resourceId);
        const item = await AppDataSource.getRepository(PackingItem).save({...createPackingItemEntity(),
            entity: {id: child.resourceId}, profile: {id: viewer.id}});
        await AppDataSource.getRepository(PackingAssignment).save({entity: {id: child.resourceId}, item: {id: item.id}, profile: {id: viewer.id}});
        const facts = complete((await load([child], {accountKind: 'fullAccount', profileId: viewer.id}))[0]);
        expect(facts.participant).toBe(false);
        expect(facts.ownerProfileId).toBe(owner.id);
        expect(facts.eventSource?.event).toMatchObject({ownerProfileId: viewer.id, participant: false});
    });

    it('returns optional exact-pair selection only from the actual child association', async () => {
        const owner = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const child = await resource('packing', owner.id, event.resourceId);
        await AppDataSource.getRepository(PermissionAcceptance).save({...child, ...read});
        const facts = complete((await load([child], {accountKind: 'fullAccount', profileId: owner.id}))[0]);
        expect(facts.eventSource?.acceptedPairs).toEqual([read]);
        expect(facts.eventSource?.event.eventSource).toBeNull();
    });

    it('keeps numeric shared Event headers stable across mixed-root and single-root transport chunks', async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
        const event = await resource('event', owner.id);
        const description = {capability: 'description.read', responsibility: 'use'} as const;
        const everyone = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...event, audience: 'everyone',
            policyData: inlinePolicyData('event', [{...read, value: 'allow'}, {...description, value: 'allow'}])});
        const personal = await AppDataSource.getRepository(PermissionPersonalPolicy).save({...event, profile: {id: viewer.id},
            policyData: inlinePolicyData('event', [{...description, value: 'deny'}])});
        const expectedHeaders = new Map<string, Set<string>>([
            ['audience', new Set([String(everyone.id)])], ['personal', new Set([String(personal.id)])],
        ]);
        const group = await AppDataSource.getRepository(PermissionGroup).save({...event, name: 'Shared Event group',
            policyData: inlinePolicyData('event', [{...description, value: 'allow'}])});
        await AppDataSource.getRepository(PermissionGroupMember).save({groupId: group.id, profileId: viewer.id});

        // One reference per host forms a mixed first chunk. A smaller configured
        // transport page exercises the same boundary without a hundred Root writes.
        // The explicit shared Event tail repeats both numeric header identities.
        const types = ['packing', 'drivers', 'activity', 'survey', 'event'] as const;
        const references: PermissionResourceReference[] = [];
        for (const type of types) {
            const reference = await resource(type, owner.id,
                type === 'packing' || type === 'drivers' || type === 'activity' ? event.resourceId : undefined);
            references.push(reference);
            const header = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...reference, audience: 'everyone',
                policyData: inlinePolicyData(type, [{...read, value: 'allow'}])});
            expectedHeaders.get('audience')!.add(String(header.id));
        }
        references.push(event);

        const chunkHeaders: PermissionCompiledSourceTransportRow[][] = [];
        const originalBatchSize = settings.value.permissionSourceBatchSize;
        settings.value.permissionSourceBatchSize = types.length;
        let stored: PermissionCompiledSourceRead;
        try {
            stored = await AppDataSource.transaction('REPEATABLE READ', async manager => {
                const runner = manager.queryRunner!;
                const originalQuery = runner.query;
                runner.query = async (...args: Parameters<typeof runner.query>) => {
                    const result = await originalQuery.apply(runner, args);
                    if (args[0].includes('compiledReadSeed')) {
                        expect(result).toBeInstanceOf(QueryResult);
                        const rows = (result as QueryResult).records as PermissionCompiledSourceTransportRow[];
                        for (const row of rows) {
                            if (row.kind === 'personal' || row.kind === 'audience') {
                                expect(String(row.policyId)).toMatch(/^-?(0|[1-9][0-9]*)$/);
                                expect(expectedHeaders.get(row.kind)!.has(String(row.policyId)), 'Raw header identity must equal a persisted INT key').toBe(true);
                            } else expect(row.policyId).toBeNull();
                        }
                        chunkHeaders.push(rows.filter(row => row.kind === 'personal' || row.kind === 'audience'));
                        // Exercise both supported raw representations even when a driver chooses only one.
                        // The exact persisted-ID oracle above establishes safe conversion before injection.
                        (result as QueryResult).records = rows.map(row => ({...row, policyId: row.policyId === null ? null
                            : chunkHeaders.length === 1 ? String(row.policyId) : Number(row.policyId)}));
                    }
                    return result;
                };
                try { return await readCompiledPermissionInputsOnManager(manager, references, viewer.id, PERMISSION_MAX_COMPILED_BYTES); }
                finally { runner.query = originalQuery; }
            });
        } finally { settings.value.permissionSourceBatchSize = originalBatchSize; }
        expect(chunkHeaders).toHaveLength(2);
        for (const rows of chunkHeaders) {
            expect(rows.filter(row => row.kind === 'audience' && String(row.policyId) === String(everyone.id))).toHaveLength(1);
            expect(rows.filter(row => row.kind === 'personal' && String(row.policyId) === String(personal.id))).toHaveLength(1);
        }
        const storedEvent = stored.inputs.find(input => input.resource.resourceType === 'event' && input.resource.resourceId === event.resourceId)!;
        expect(stored.inputs).toHaveLength(types.length + 1);
        expect(storedEvent.policies.map(policy => policy.target)).toEqual(expect.arrayContaining([
            {kind: 'audience', audience: 'everyone'}, {kind: 'personal', profileId: viewer.id}, {kind: 'group', groupId: group.id},
        ]));
        expect(storedEvent.policies).toHaveLength(3);

        const requests = references.map(reference => ({resource: reference, context: 'ordinary' as const, pairs: [read, description]}));
        const batch = await evaluatePermissionBatch({recipient, requests});
        expect(batch.status).toBe('complete');
        if (batch.status !== 'complete') throw new Error('Expected the complete mixed-host batch across both transport chunks');
        expect(batch.entries).toHaveLength(types.length + 1);
        for (const [index, request] of requests.entries()) {
            expect(batch.entries[index]!.resource).toEqual(request.resource);
            expect(batch.entries[index]!.results.map(result => result.effectiveValue)).toEqual(['allow', 'unavailable']);
        }
        // Point/batch wiring is witnessed by an associated child, an independent
        // host and the repeated Event in the tail; ordering above covers every entry.
        for (const index of [0, types.indexOf('survey'), requests.length - 1]) {
            expect(await evaluatePermissions({...requests[index]!, recipient}))
                .toEqual({status: 'complete', results: batch.entries[index]!.results});
        }
    }, 60_000);

    it('refuses malformed or out-of-range raw numeric header identities at the source boundary', async () => {
        const owner = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const header = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...event, audience: 'everyone',
            policyData: inlinePolicyData('event', [{...read, value: 'allow'}])});
        const invalidIds = ['1.0', '+1', '01', '-0', ' 1', '1e2', '2147483648', '-2147483649', '9007199254740993',
            Number.NaN, 1.5, 2_147_483_648, null];
        await AppDataSource.transaction('REPEATABLE READ', async manager => {
            const runner = manager.queryRunner!;
            const originalQuery = runner.query;
            try {
                for (const invalidId of invalidIds) {
                    runner.query = async (...args: Parameters<typeof runner.query>) => {
                        const result = await originalQuery.apply(runner, args);
                        if (args[0].includes('compiledReadSeed')) {
                            expect(result).toBeInstanceOf(QueryResult);
                            const rows = (result as QueryResult).records as PermissionCompiledSourceTransportRow[];
                            expect(rows.some(row => row.kind === 'audience')).toBe(true);
                            // Replace transport evidence only; the real query, stored INT and held snapshot remain intact.
                            (result as QueryResult).records = rows.map(row => row.kind === 'audience'
                                ? {...row, policyId: invalidId} : row);
                        }
                        return result;
                    };
                    await expect(readCompiledPermissionInputsOnManager(manager, [event], owner.id, PERMISSION_MAX_COMPILED_BYTES))
                        .rejects.toMatchObject({name: 'PermissionStorageScopeError'});
                }
            } finally { runner.query = originalQuery; }
        });
        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).findOneByOrFail({id: header.id}))
            .toMatchObject({id: header.id, audience: 'everyone'});
    });

    it('keeps one repeatable snapshot across policy and registration changes, then reloads current facts', async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const child = await resource('packing', owner.id, event.resourceId);
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
        const old = await AppDataSource.transaction('REPEATABLE READ', async manager => {
            // Pin a real consistent read before a second connection commits both changing source families.
            await loadFullPermissionSourcesForTest([child], recipient, manager);
            await register(event.resourceId, viewer.id);
            await withLockedPermissionWrite(event, [], writer => writePermissionDecisions(writer, event,
                {kind: 'audience', audience: 'profile'}, [{...read, value: 'allow'}]));
            return complete((await loadFullPermissionSourcesForTest([child], recipient, manager))[0]);
        });
        expect(old.participant).toBe(false);
        expect(old.eventSource?.event.decisions).toEqual([]);
        const current = complete((await load([child], recipient))[0]);
        expect(current.participant).toBe(true);
        expect(current.eventSource?.event.decisions).toHaveLength(1);
    });

    it('preserves request order and duplicate references, but fails absent roots and unavailable source frames', async () => {
        const owner = await persistIntegrationProfile();
        const root = await resource('survey', owner.id);
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: owner.id};
        const missing = {...root, resourceId: randomUUID()};
        const result = await load([root, missing, root], recipient);
        expect(result[0]).toEqual(result[2]);
        expect(result[1]).toEqual({status: 'failed', resource: missing, reason: 'incomplete'});
        const data = inlinePolicyData('survey');
        const repository = AppDataSource.getRepository(PermissionAudiencePolicy);
        const policy = await repository.save({...root, audience: 'everyone', policyData: data});
        const beforeNull = await repository.findOneByOrFail({id: policy.id});
        await expect(AppDataSource.query('UPDATE permission_audience_policies SET policy_allow = ? WHERE id = ?', [null, policy.id]))
            .rejects.toBeInstanceOf(QueryFailedError);
        expect(await repository.findOneByOrFail({id: policy.id})).toEqual(beforeNull);
        // Required fields prevent a NULL placeholder. Non-NULL overlapping vectors
        // still remain unavailable evidence and readers must never repair them.
        await repository.update(policy.id, {policyData: {...data, allow: Buffer.from([1]), deny: Buffer.from([1])}});
        const corrupt = await repository.findOneByOrFail({id: policy.id});
        expect(await load([root], recipient)).toEqual([{status: 'failed', resource: root, reason: 'unavailable'}]);
        expect(await repository.findOneByOrFail({id: policy.id})).toEqual(corrupt);
        await expect(load([root], {accountKind: 'guest', profileId: ''})).rejects.toThrow();
    });

    it('returns unavailable when a complete snapshot cannot be read, with no empty-success fallback', async () => {
        const owner = await persistIntegrationProfile();
        const root = await resource('packing', owner.id);
        // No active source snapshot is an actual boundary failure, not a mocked database response.
        expect(await loadFullPermissionSourcesForTest([root], {accountKind: 'fullAccount', profileId: owner.id}, AppDataSource.manager))
            .toEqual([{status: 'failed', resource: root, reason: 'unavailable'}]);
    });

    it('refuses a malformed case-variant stored root type that MariaDB would otherwise match and JavaScript drop', async () => {
        const owner = await persistIntegrationProfile();
        const root = await resource('packing', owner.id);
        await AppDataSource.getRepository(PermissionAudiencePolicy).save({...root, resourceType: 'PACKING' as 'packing', audience: 'everyone',
            policyData: inlinePolicyData('packing', [{...read, value: 'deny'}])});

        // The actual disposable column collation admits this match. Source completeness must reject
        // its malformed stored identity before exact JavaScript grouping can silently discard the Deny.
        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).countBy(root)).toBe(1);
        const result = await load([root], {accountKind: 'fullAccount', profileId: owner.id});
        expect(result).toEqual([{status: 'failed', resource: root, reason: 'incomplete'}]);
        expect(await evaluatePermissions({resource: root, recipient: {accountKind: 'fullAccount', profileId: owner.id},
            context: 'ordinary', pairs: [read]})).toEqual({status: 'failed', reason: 'incomplete'});
    });

    it('refuses a collation-matched trailing-space group identity before recipient-only grouping', async () => {
        const owner = await persistIntegrationProfile();
        const root = await resource('packing', owner.id);
        const group = await AppDataSource.getRepository(PermissionGroup).save({...root,
            resourceType: 'packing ' as 'packing', name: 'Malformed stored group',
            policyData: inlinePolicyData('packing', [{...read, value: 'deny'}])});
        await AppDataSource.getRepository(PermissionGroupMember).save({groupId: group.id, profileId: owner.id});

        // SQL text equality ignores this trailing space, while the application identity is exact.
        expect(await AppDataSource.getRepository(PermissionGroup).countBy(root)).toBe(1);
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: owner.id};
        expect(await load([root], recipient)).toEqual([{status: 'failed', resource: root, reason: 'incomplete'}]);
        expect(await evaluatePermissionBatch({recipient, requests: [{resource: root, context: 'ordinary', pairs: [read]}]}))
            .toEqual({status: 'failed', resource: root, reason: 'incomplete'});
    });

    it('fails a dangling actual Event source instead of silently treating inheritance as absent', async () => {
        const owner = await persistIntegrationProfile();
        const runner = AppDataSource.createQueryRunner();
        await runner.connect();
        try {
            // Construct corruption only on this guarded disposable connection, then roll it back.
            await runner.query('SET FOREIGN_KEY_CHECKS = 0');
            await runner.startTransaction('REPEATABLE READ');
            const values = {id: randomUUID(), owner: {id: owner.id}, title: 'Dangling source', event: {id: randomUUID()}};
            const root = await getRootRepository(runner.manager, 'packing').save(values);
            const reference = {resourceType: 'packing' as const, resourceId: root.id};
            expect(await loadFullPermissionSourcesForTest([reference], {accountKind: 'fullAccount', profileId: owner.id}, runner.manager))
                .toEqual([{status: 'failed', resource: reference, reason: 'incomplete'}]);
        } finally {
            if (runner.isTransactionActive) await runner.rollbackTransaction();
            await runner.query('SET FOREIGN_KEY_CHECKS = 1');
            await runner.release();
        }
    });

    it('shares direct/batch results and rejects an incomplete whole batch without caching earlier authority', async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const root = await resource('packing', owner.id);
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
        const request = {resource: root, recipient, context: 'ordinary' as const, pairs: [read]};
        await withLockedPermissionWrite(root, [], manager => writePermissionDecisions(manager, root,
            {kind: 'audience', audience: 'profile'}, [{...read, value: 'allow'}]));
        const direct = await evaluatePermissions(request);
        const batch = await evaluatePermissionBatch({recipient, requests: [request, request]});
        expect(direct.status).toBe('complete');
        if (direct.status !== 'complete') throw new Error('Expected direct evaluation');
        expect(batch).toEqual({status: 'complete', entries: [{resource: root, results: direct.results}, {resource: root, results: direct.results}]});
        expect(direct.results[0]?.effectiveValue).toBe('allow');

        // Detailed direct/batch APIs keep fresh provenance and bypass the ordinary prepared-mask TTL cache.
        await withLockedPermissionWrite(root, [], manager => writePermissionDecisions(manager, root,
            {kind: 'audience', audience: 'profile'}, [{...read, value: 'deny'}]));
        expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'unavailable', winningValue: 'deny'}]});
        const missing = {...root, resourceId: randomUUID()};
        expect(await evaluatePermissionBatch({recipient, requests: [request, {...request, resource: missing}]}))
            .toEqual({status: 'failed', resource: missing, reason: 'incomplete'});
    });
});
