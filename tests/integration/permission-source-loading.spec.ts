import {randomUUID} from 'node:crypto';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {PermissionAudiencePolicy} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {PermissionAudienceDecision} from '../../src/backend/modules/database/entities/permissions/PermissionAudienceDecision';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {PermissionPersonalDecision} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalDecision';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../../src/backend/modules/database/entities/permissions/PermissionGroupMember';
import {PermissionGroupDecision} from '../../src/backend/modules/database/entities/permissions/PermissionGroupDecision';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {readPermissionInputsOnManager} from '../../src/backend/modules/database/services/EntityAdminService';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {loadPermissionSources} from '../../src/backend/modules/permissions/sources';
import {evaluatePermissionBatch, evaluatePermissions} from '../../src/backend/modules/permissions/evaluator';
import {withPermissionQuery} from '../../src/backend/modules/permissions/query';
import type {PermissionCapabilityId, PermissionRecipient, PermissionResourceReference, PermissionSourceLoad} from '../../src/types/PermissionPolicyTypes';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {createPackingItemEntity} from '../factories/integrationEntityFactory';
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
    return AppDataSource.transaction('REPEATABLE READ', manager => loadPermissionSources(resources, recipient, manager));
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
            {kind: 'groupDecision', table: 'permission_group_decisions', column: 'group_id'},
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
                        const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...target, audience: 'participant'});
                        policies.push(policy.id);
                        await AppDataSource.getRepository(PermissionAudienceDecision).save({policyId: policy.id, ...read, value: 'allow'});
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
                        const policy = await AppDataSource.getRepository(PermissionPersonalPolicy).save({...target, profile: {id: spelling(actor.id)}});
                        personalPolicies.push(policy.id);
                        await AppDataSource.getRepository(PermissionPersonalDecision).save({policyId: policy.id, ...read, value: 'allow'});
                        return target;
                    }
                    const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...target, audience: 'everyone'});
                    policies.push(policy.id);
                    await AppDataSource.getRepository(PermissionAudienceDecision).save({policyId: policy.id, ...read, value: 'allow'});
                    const group = await AppDataSource.getRepository(PermissionGroup).save({...target,
                        id: `a${randomUUID().slice(1)}`, name: 'Decision parent identity'});
                    groups.push(group.id);
                    await AppDataSource.getRepository(PermissionGroupMember).save({groupId: group.id,
                        profileId: testCase.kind === 'groupMember' ? spelling(actor.id) : actor.id});
                    await AppDataSource.getRepository(PermissionGroupDecision).save({groupId: testCase.kind === 'groupDecision' ? spelling(group.id) : group.id,
                        ...read, value: 'deny'});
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
                        if (testCase.kind === 'groupDecision') expect(await AppDataSource.getRepository(PermissionGroupDecision).countBy({groupId: groups[0]!})).toBe(0);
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
                        const allowed = uppercase && !['groupDecision', 'groupMember'].includes(testCase.kind);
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
            {...root, profile: {id: viewer.id}}, {...root, profile: {id: other.id}},
        ]);
        const audience = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...root, audience: 'guest'});
        await AppDataSource.getRepository(PermissionAudienceDecision).save({policyId: audience.id, ...read, value: 'deny'});
        const groups = await AppDataSource.getRepository(PermissionGroup).save([
            {...root, name: 'Viewer group'}, {...root, name: 'Private unrelated group'},
        ]);
        await AppDataSource.getRepository(PermissionGroupMember).save([
            {groupId: groups[0]!.id, profileId: viewer.id}, {groupId: groups[1]!.id, profileId: other.id},
        ]);
        await AppDataSource.getRepository(PermissionGroupDecision).save(groups.map(group => ({groupId: group.id, ...read, value: 'allow' as const})));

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

    it('keeps one repeatable snapshot across policy and registration changes, then reloads current facts', async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const child = await resource('packing', owner.id, event.resourceId);
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
        const old = await AppDataSource.transaction('REPEATABLE READ', async manager => {
            // Pin a real consistent read before a second connection commits both changing source families.
            await readPermissionInputsOnManager(manager, [child], viewer.id);
            await register(event.resourceId, viewer.id);
            const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...event, audience: 'profile'});
            await AppDataSource.getRepository(PermissionAudienceDecision).save({policyId: policy.id, ...read, value: 'allow'});
            return complete((await loadPermissionSources([child], recipient, manager))[0]);
        });
        expect(old.participant).toBe(false);
        expect(old.eventSource?.event.decisions).toEqual([]);
        const current = complete((await load([child], recipient))[0]);
        expect(current.participant).toBe(true);
        expect(current.eventSource?.event.decisions).toHaveLength(1);
    });

    it('preserves request order and duplicate references, but fails absent roots and malformed source decisions', async () => {
        const owner = await persistIntegrationProfile();
        const root = await resource('survey', owner.id);
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: owner.id};
        const missing = {...root, resourceId: randomUUID()};
        const result = await load([root, missing, root], recipient);
        expect(result[0]).toEqual(result[2]);
        expect(result[1]).toEqual({status: 'failed', resource: missing, reason: 'incomplete'});
        const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...root, audience: 'everyone'});
        await AppDataSource.getRepository(PermissionAudienceDecision).save({policyId: policy.id,
            capability: 'unrecognized.future.capability' as PermissionCapabilityId, responsibility: 'use', value: 'allow'});
        expect(await load([root], recipient)).toEqual([{status: 'failed', resource: root, reason: 'incomplete'}]);
        await expect(load([root], {accountKind: 'guest', profileId: ''})).rejects.toThrow();
    });

    it('returns unavailable when a complete snapshot cannot be read, with no empty-success fallback', async () => {
        const owner = await persistIntegrationProfile();
        const root = await resource('packing', owner.id);
        // No active source snapshot is an actual boundary failure, not a mocked database response.
        expect(await loadPermissionSources([root], {accountKind: 'fullAccount', profileId: owner.id}, AppDataSource.manager))
            .toEqual([{status: 'failed', resource: root, reason: 'unavailable'}]);
    });

    it('refuses a malformed case-variant stored root type that MariaDB would otherwise match and JavaScript drop', async () => {
        const owner = await persistIntegrationProfile();
        const root = await resource('packing', owner.id);
        const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...root, resourceType: 'PACKING' as 'packing', audience: 'everyone'});
        await AppDataSource.getRepository(PermissionAudienceDecision).save({policyId: policy.id, ...read, value: 'deny'});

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
            resourceType: 'packing ' as 'packing', name: 'Malformed stored group'});
        await AppDataSource.getRepository(PermissionGroupMember).save({groupId: group.id, profileId: owner.id});
        await AppDataSource.getRepository(PermissionGroupDecision).save({groupId: group.id, ...read, value: 'deny'});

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
            expect(await loadPermissionSources([reference], {accountKind: 'fullAccount', profileId: owner.id}, runner.manager))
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
        const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...root, audience: 'profile'});
        await AppDataSource.getRepository(PermissionAudienceDecision).save({policyId: policy.id, ...read, value: 'allow'});
        const direct = await evaluatePermissions(request);
        const batch = await evaluatePermissionBatch({recipient, requests: [request, request]});
        expect(direct.status).toBe('complete');
        if (direct.status !== 'complete') throw new Error('Expected direct evaluation');
        expect(batch).toEqual({status: 'complete', entries: [{resource: root, results: direct.results}, {resource: root, results: direct.results}]});
        expect(direct.results[0]?.effectiveValue).toBe('allow');

        // A later mutation forces another snapshot; the public facade has no cross-command authority cache.
        await AppDataSource.getRepository(PermissionAudienceDecision).update({policyId: policy.id, ...read}, {value: 'deny'});
        expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'unavailable', winningValue: 'deny'}]});
        const missing = {...root, resourceId: randomUUID()};
        expect(await evaluatePermissionBatch({recipient, requests: [request, {...request, resource: missing}]}))
            .toEqual({status: 'failed', resource: missing, reason: 'incomplete'});
    });
});
