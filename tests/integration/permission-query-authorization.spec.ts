import type {
    TestPermissionCandidateRoots, TestPermissionDecodedWord, PermissionQueryAuthorizationGroupedTotal,
    PermissionQueryAuthorizationGroupedRepresentativeTotal,
} from '../../src/types/TestPermissionTypes';
import type {TestIdentifierRow} from '../../src/types/TestTypes';
import type {TestDatabaseModeRow} from '../../src/types/TestMigrationTypes';
import type {
    PermissionAudience, PermissionCapabilityId, PermissionExplicitValue, PermissionPair, PermissionRecipient,
    PermissionResourceReference,
} from '../../src/types/PermissionTypes';
import {randomUUID} from 'node:crypto';
import {In, QueryFailedError} from 'typeorm';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {
    PermissionAudiencePolicy,
} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {
    PermissionPersonalPolicy,
} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../../src/backend/modules/database/entities/permissions/PermissionGroupMember';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import * as admin from '../../src/backend/modules/database/services/EntityAdminService';
import {replacePermissionAcceptedPairs} from '../../src/backend/modules/database/services/PermissionStorageService';
import {getMigrationColumnStorage} from '../../src/backend/modules/database/utils/migration-helper';
import {permissionPolicySqlWord} from '../../src/backend/modules/database/utils/permissionPolicyEncoding';
import {
    checkPermissions, evaluatePermissionBatch, evaluatePermissions, withPermissionQuery,
} from '../../src/backend/modules/permissions/evaluator';
import {
    getPermissionCapabilities, isPermissionCapabilityApplicable,
} from '../../src/backend/modules/permissions/catalogue';
import {isMandatoryPermissionPair} from '../../src/backend/modules/permissions/resolution';
import {
    compilePermissionPolicy, PERMISSION_COMPILED_PAIRS, permissionPairIndex,
} from '../../src/backend/modules/permissions/compilation';
import * as policies from '../../src/backend/modules/permissions/policies';
import {inlinePolicyData as policyData} from '../factories/permissionStorageFactory';
import {PERMISSION_RESPONSIBILITIES} from '../../src/backend/modules/permissions/values';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

const reading: PermissionPair = {capability: 'resource.read', responsibility: 'use'};
const description: PermissionPair = {capability: 'description.read', responsibility: 'use'};

/** Construct real source roots without invoking the later cutover or fabricating creation defaults. */
async function resource(type: PermissionResourceReference['resourceType'], ownerId: string, eventId?: string) {
    const root = await getRootRepository(AppDataSource.manager, type).save({id: randomUUID(), owner: {id: ownerId},
        title: randomUUID(), description: 'private needle', startDate: '2027-06-01', endDate: '2027-06-03',
        ...(eventId ? {event: {id: eventId}} : {})});
    return {resourceType: type, resourceId: root.id} satisfies PermissionResourceReference;
}

/** Normal fixture edits use the same current merge/compile owner as application commands. */
async function audience(ref: PermissionResourceReference, target: PermissionAudience, value: PermissionExplicitValue, pair = reading) {
    await admin.withLockedPermissionWrite(ref, [], manager => policies.writePermissionDecisions(manager, ref,
        {kind: 'audience', audience: target}, [{...pair, value}]));
}

async function personal(ref: PermissionResourceReference, profileId: string, value: PermissionExplicitValue, pair = reading) {
    await admin.withLockedPermissionWrite(ref, [profileId], manager => policies.writePermissionDecisions(manager, ref,
        {kind: 'personal', profileId}, [{...pair, value}]));
}

async function group(ref: PermissionResourceReference, profileId: string, value: PermissionExplicitValue, pair = reading) {
    await admin.withLockedPermissionWrite(ref, [profileId], async manager => {
        const policy = await policies.createPermissionGroup(manager, ref, 'Permission SQL group');
        await manager.getRepository(PermissionGroupMember).save({groupId: policy.id, profileId});
        await policies.writePermissionGroupDecisions(manager, ref, policy.id, [{...pair, value}]);
    });
}

/** Select a bounded fixture set through the production preflight and authorization query. */
async function selected(resources: readonly PermissionResourceReference[], recipient: PermissionRecipient, pairs = [reading]) {
    const result = await withPermissionQuery({resourceType: resources[0]!.resourceType, recipient, context: 'ordinary', requiredPairs: pairs},
        scope => scope.where('authorizedRoot.id IN (:...fixtureIds)', {fixtureIds: resources.map(ref => ref.resourceId)}),
        query => query.select('authorizedRoot.id', 'id').orderBy('authorizedRoot.id').getRawMany<TestIdentifierRow>());
    expect(result.status, JSON.stringify(result)).toBe('complete');
    if (result.status !== 'complete') throw new Error('Expected complete SQL authorization');
    return result.value.map(row => row.id).sort();
}

/** Require direct, batch and actual SQL to agree on the complete candidate set. */
async function expectEquivalent(resources: readonly PermissionResourceReference[], recipient: PermissionRecipient, pairs = [reading],
    expectedIds?: readonly string[], directIndices = resources.map((_resource, index) => index)) {
    const batch = await evaluatePermissionBatch({recipient, requests: resources.map(ref => ({resource: ref, context: 'ordinary', pairs}))});
    expect(batch.status).toBe('complete');
    if (batch.status !== 'complete') throw new Error('Expected complete batch authorization');
    const batchSelection = batch.entries.filter(entry => entry.results.every(result => result.effectiveValue === 'allow'))
        .map(entry => entry.resource.resourceId).sort();
    const expected = expectedIds ? [...expectedIds].sort() : batchSelection;
    expect(batchSelection).toEqual(expected);
    expect(await selected(resources, recipient, pairs)).toEqual(expected);
    for (const index of directIndices) {
        const ref = resources[index]!;
        const single = await evaluatePermissions({resource: ref, recipient, context: 'ordinary', pairs});
        expect(single).toEqual({status: 'complete', results: batch.entries[index]!.results});
    }
    return expected;
}

describe('permission relational authorization', () => {
    beforeAll(async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
    beforeEach(drainIntegrationDatabaseFixtures);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(async () => {
        await drainIntegrationDatabaseFixtures();
        await closeIntegrationDatabase();
    });

    it('snapshots synchronous candidate construction and rejects async scope callbacks', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const different = await persistIntegrationProfile();
        const first = await resource('packing', owner.id);
        const second = await resource('packing', owner.id);
        const recipient = {accountKind: 'fullAccount' as const, profileId: owner.id};
        const selection = {resourceType: 'packing' as const, context: 'ordinary' as const, requiredPairs: [reading],
            recipient};
        const ids = [first.resourceId];
        const since = new Date('2000-01-01T00:00:00Z');
        const marker = Buffer.from('candidate');
        const pending = withPermissionQuery(selection, scope => {
            scope.where('authorizedRoot.id IN (:...ids)', {ids})
                .andWhere('authorizedRoot.created_at >= :since', {since})
                .andWhere(':marker = :expectedMarker', {marker, expectedMarker: Buffer.from('candidate')});

            // Capturing a configuration builder cannot mutate the private scope during awaited preflight.
            queueMicrotask(() => {
                ids.splice(0, 1, second.resourceId);
                since.setUTCFullYear(2100);
                marker.fill(0);
                recipient.profileId = different.id;
                selection.requiredPairs.splice(0, 1, description);
                scope.where('authorizedRoot.id = :id', {id: second.resourceId});
            });
        }, query => query.select('authorizedRoot.id', 'id').getRawMany<TestIdentifierRow>());

        // Caller-owned resource constraints must already be captured while the
        // read is waiting for admission/connection, not only after the scope runs.
        ids.splice(0, 1, second.resourceId);
        since.setUTCFullYear(2100);
        marker.fill(0);
        recipient.profileId = different.id;
        selection.requiredPairs.splice(0, 1, description);
        const result = await pending;
        expect(result).toEqual({status: 'complete', value: [{id: first.resourceId}]});
        const batchRecipient = {accountKind: 'fullAccount' as const, profileId: owner.id};
        const pairs = [reading];
        const requests = [{resource: {...first}, context: 'ordinary' as const, pairs}];
        const batch = evaluatePermissionBatch({recipient: batchRecipient, requests});
        batchRecipient.profileId = different.id;
        pairs.splice(0, 1, description);
        requests[0]!.resource.resourceId = second.resourceId;
        expect(await batch).toMatchObject({status: 'complete', entries: [{resource: first,
                results: [{capability: reading.capability, effectiveValue: 'allow', protectedOwner: true}]}]});
        await expect(withPermissionQuery(selection, async scope => {
            await Promise.resolve();
            scope.where('authorizedRoot.id = :id', {id: second.resourceId});
        }, query => query.getCount())).rejects.toThrow('Permission candidate scope must be synchronous');
    }));

    it.each([['utf8mb4', 'utf8mb4_bin'], ['ucs2', 'ucs2_bin']] as const)(
        'preserves %s binary UUID-case source parity and refuses duplicate logical headers or accepted pairs', withIntegrationDatabaseFixture(async (charset, collation) => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const event = await resource('event', owner.id);
            const root = await getRootRepository(AppDataSource.manager, 'packing').save({id: `abcdef${randomUUID().slice(6)}`,
                owner: {id: owner.id}, title: 'Binary permission source', event: {id: event.resourceId}});
            const ref = {resourceType: 'packing' as const, resourceId: root.id};
            const mixed = {...ref, resourceId: `AbCdEf${ref.resourceId.slice(6)}`};
            const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
            const selection = {resourceType: 'packing' as const, recipient, context: 'ordinary' as const, requiredPairs: [reading]};
            const runner = AppDataSource.createQueryRunner();
            await runner.connect();
            const originals = await Promise.all(['permission_personal_policies', 'permission_audience_policies', 'permission_groups', 'permission_acceptances']
                .map(async name => {
                    const table = (await runner.getTable(name))!;
                    const physical = await getMigrationColumnStorage(runner, name, 'resource_id');
                    if (!physical) throw new Error('Expected physical resource reference column');
                    const column = table.findColumnByName('resource_id')!.clone();

                    // ORM metadata omits charset/collation matching the server defaults;
                    // restore the actual physical attributes, not those omitted values.
                    column.charset = physical.characterSet ?? undefined;
                    column.collation = physical.collation ?? undefined;
                    return {name, table, column, physical};
                }));
            const changed: string[] = [];
            const personalIds: number[] = [];
            const audienceIds: number[] = [];
            const groupIds: string[] = [];
            const count = () => withPermissionQuery(selection,
                scope => scope.where('authorizedRoot.id = :id', {id: ref.resourceId}), query => query.getCount());
            try {

                // Native same-type changes preserve the fixture's rows and physical attributes.
                for (const {name, table, column} of originals) {
                    const binary = column.clone();
                    binary.charset = charset;
                    binary.collation = collation;
                    await runner.changeColumn(table, column, binary);
                    changed.push(name);
                    expect(await getMigrationColumnStorage(runner, name, 'resource_id')).toMatchObject({characterSet: charset, collation});
                }
                const broad = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...ref, audience: 'everyone',
                    policyData: policyData('packing', [{...reading, value: 'allow'}])});
                audienceIds.push(broad.id);

                // Each more-specific Deny must survive retained mixed-case references.
                const named = await AppDataSource.getRepository(PermissionPersonalPolicy).save({...mixed, profile: {id: viewer.id},
                    policyData: policyData('packing', [{...reading, value: 'deny'}])});
                personalIds.push(named.id);
                expect(await expectEquivalent([ref], recipient)).toEqual([]);
                await AppDataSource.getRepository(PermissionPersonalPolicy).delete(named.id);
                const branch = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...mixed, audience: 'profile',
                    policyData: policyData('packing', [{...reading, value: 'deny'}])});
                audienceIds.push(branch.id);
                expect(await expectEquivalent([ref], recipient)).toEqual([]);
                await AppDataSource.getRepository(PermissionAudiencePolicy).delete(branch.id);
                const group = await AppDataSource.getRepository(PermissionGroup).save({...mixed, name: 'Binary direct group',
                    policyData: policyData('packing', [{...reading, value: 'deny'}])});
                groupIds.push(group.id);
                await AppDataSource.getRepository(PermissionGroupMember).save({groupId: group.id, profileId: viewer.id});
                expect(await expectEquivalent([ref], recipient)).toEqual([]);
                await AppDataSource.getRepository(PermissionGroup).delete(group.id);
                await personal(event, viewer.id, 'deny');
                await AppDataSource.getRepository(PermissionAcceptance).save({...mixed, ...reading});
                expect(await expectEquivalent([ref], recipient)).toEqual([]);

                // Equivalent physical headers must fail, including empty duplicates.
                const duplicateAudience = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...mixed, audience: 'everyone', policyData: policyData('packing')});
                audienceIds.push(duplicateAudience.id);
                expect(await evaluatePermissions({resource: ref, recipient, context: 'ordinary', pairs: [reading]}))
                    .toEqual({status: 'failed', reason: 'incomplete'});
                expect(await count()).toEqual({status: 'failed', reason: 'incomplete'});
                for (const operation of [policies.ensurePermissionPolicy, admin.removePermissionPolicy]) {
                    await expect(admin.withLockedPermissionWrite(ref, [owner.id, viewer.id], async manager => {
                        await operation(manager, ref, {kind: 'audience', audience: 'everyone'});
                    })).rejects.toThrow();
                }
                await expect(admin.withLockedPermissionWrite(ref, [owner.id, viewer.id], manager =>
                    policies.writePermissionDecisions(manager, ref, {kind: 'audience', audience: 'everyone'}, [{...reading, value: 'inherit'}])))
                    .rejects.toThrow();
                expect(await AppDataSource.getRepository(PermissionAudiencePolicy).countBy({id: In([broad.id, duplicateAudience.id])})).toBe(2);
                await AppDataSource.getRepository(PermissionAudiencePolicy).delete(duplicateAudience.id);
                const duplicateNamed = await AppDataSource.getRepository(PermissionPersonalPolicy).save([
                    {...ref, profile: {id: viewer.id}, policyData: policyData('packing')},
                    {...mixed, profile: {id: viewer.id}, policyData: policyData('packing')}]);
                personalIds.push(...duplicateNamed.map(policy => policy.id));
                expect(await evaluatePermissionBatch({recipient, requests: [{resource: ref, context: 'ordinary', pairs: [reading]}]}))
                    .toEqual({status: 'failed', resource: ref, reason: 'incomplete'});
                expect(await count()).toEqual({status: 'failed', reason: 'incomplete'});
                for (const operation of [policies.ensurePermissionPolicy, admin.removePermissionPolicy]) {
                    await expect(admin.withLockedPermissionWrite(ref, [owner.id, viewer.id], async manager => {
                        await operation(manager, ref, {kind: 'personal', profileId: viewer.id});
                    })).rejects.toThrow();
                }
                await expect(admin.withLockedPermissionWrite(ref, [owner.id, viewer.id], manager =>
                    policies.writePermissionDecisions(manager, ref, {kind: 'personal', profileId: viewer.id}, [{...reading, value: 'allow'}])))
                    .rejects.toThrow();
                expect(await AppDataSource.getRepository(PermissionPersonalPolicy).countBy({id: In(duplicateNamed.map(policy => policy.id))})).toBe(2);
                await AppDataSource.getRepository(PermissionPersonalPolicy).delete(duplicateNamed.map(policy => policy.id));
                await AppDataSource.getRepository(PermissionAcceptance).save({...ref, ...reading});
                expect(await evaluatePermissions({resource: ref, recipient, context: 'ordinary', pairs: [reading]}))
                    .toEqual({status: 'failed', reason: 'incomplete'});
                expect(await count()).toEqual({status: 'failed', reason: 'incomplete'});
                await AppDataSource.getRepository(PermissionAcceptance).delete({resourceType: 'packing', resourceId: In([ref.resourceId, mixed.resourceId])});
                await AppDataSource.getRepository(PermissionAcceptance).insert([{...ref, ...reading},
                {...mixed, capability: 'resource.read ' as PermissionCapabilityId, responsibility: 'use'}]);
                await admin.withLockedPermissionWrite(ref, [owner.id, viewer.id], manager => replacePermissionAcceptedPairs(manager, ref, [reading]));
                expect(await AppDataSource.getRepository(PermissionAcceptance).findBy({resourceType: 'packing', resourceId: In([ref.resourceId, mixed.resourceId])}))
                    .toMatchObject([{resourceId: ref.resourceId, ...reading}]);
            } finally {
                if (personalIds.length) await AppDataSource.getRepository(PermissionPersonalPolicy).delete(personalIds);
                if (audienceIds.length) await AppDataSource.getRepository(PermissionAudiencePolicy).delete(audienceIds);
                if (groupIds.length) await AppDataSource.getRepository(PermissionGroup).delete(groupIds);
                await AppDataSource.getRepository(PermissionAcceptance).delete({resourceType: 'packing', resourceId: In([ref.resourceId, mixed.resourceId])});
                for (const {name, column, physical} of originals.reverse()) {
                    if (changed.includes(name)) {
                        await runner.changeColumn(name, 'resource_id', column);
                        expect(await getMigrationColumnStorage(runner, name, 'resource_id')).toEqual(physical);
                    }
                }
                await runner.release();
            }
        }), 60_000);

    it('keeps private candidate and authorization constraints through where/orWhere, parameter reuse and duplicate scope joins', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const roots = await Promise.all(Array.from({length: 3}, () => resource('packing', owner.id)));
        const [allowed, denied, outside] = roots as TestPermissionCandidateRoots;
        await audience(allowed, 'everyone', 'allow');
        await audience(outside, 'everyone', 'allow');
        await AppDataSource.getRepository(PermissionGroup).save([{...allowed, name: 'First candidate join', policyData: policyData('packing')},
        {...allowed, name: 'Second candidate join', policyData: policyData('packing')}, {...denied, name: 'Denied candidate join', policyData: policyData('packing')}]);
        const selection = {resourceType: 'packing' as const, context: 'ordinary' as const, requiredPairs: [reading],
            recipient: {accountKind: 'anonymous' as const, profileId: null}};
        expect(await withPermissionQuery(selection,
            scope => scope.where('authorizedRoot.id = :permission0_recipient', {permission0_recipient: allowed.resourceId}),
            query => query.getCount())).toEqual({status: 'complete', value: 1});
        const result = await withPermissionQuery(selection,
            scope => scope.innerJoin('permission_groups', 'scopeGroup', 'scopeGroup.resource_id = authorizedRoot.id')
                .where('authorizedRoot.id IN (:...ids)', {ids: [allowed.resourceId, denied.resourceId]}), async query => {

                    // Ordinary result filters may replace WHERE and reuse the scope's parameter name.
                    const deniedOrOutside = await query.clone().where('authorizedRoot.id IN (:...ids)',
                        {ids: [denied.resourceId, outside.resourceId]}).getCount();
                    const all = query.clone().where('1 = 0').orWhere('1 = 1');
                    const count = await all.getCount();
                    const page = await all.clone().select('authorizedRoot.id', 'id').orderBy('authorizedRoot.id').limit(1).getRawMany<TestIdentifierRow>();
                    const grouped = await all.clone().select('COUNT(*)', 'total').groupBy('authorizedRoot.description').getRawMany<PermissionQueryAuthorizationGroupedTotal>();
                    const matching = await query.clone().where('authorizedRoot.description LIKE :needle', {needle: '%needle%'}).getCount();
                    return {deniedOrOutside, count, page, grouped, matching};
                });
        expect(result).toEqual({status: 'complete', value: {deniedOrOutside: 0, count: 1,
                page: [{id: allowed.resourceId}], grouped: [{total: '1'}], matching: 1}});
        expect((await evaluatePermissions({resource: denied, recipient: selection.recipient, context: 'ordinary', pairs: [reading]})))
            .toMatchObject({status: 'complete', results: [{effectiveValue: 'unavailable'}]});
    }));

    it.each(['local', 'event'] as const)('isolates unrelated malformed %s input but fails when that source is in candidate scope', withIntegrationDatabaseFixture(async origin => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const firstEvent = await resource('event', owner.id);
        const secondEvent = await resource('event', owner.id);
        const first = await resource('packing', owner.id, firstEvent.resourceId);
        const second = await resource('packing', owner.id, secondEvent.resourceId);
        await audience(first, 'everyone', 'allow');
        const invalidRef = origin === 'local' ? second : secondEvent;
        const invalid = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...invalidRef, audience: 'everyone',
            policyData: {...policyData(invalidRef.resourceType), layout: 'incompatible-frame'}});
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
        const selection = {resourceType: 'packing' as const, recipient, context: 'ordinary' as const, requiredPairs: [reading]};
        try {
            expect(await expectEquivalent([first], recipient)).toEqual([first.resourceId]);
            let callbackRan = false;
            const failed = await withPermissionQuery(selection,
                scope => scope.where('authorizedRoot.id = :id', {id: second.resourceId}), async query => {
                    callbackRan = true;
                    return query.getCount();
                });
            expect(failed).toEqual({status: 'failed', reason: 'unavailable'});
            expect(callbackRan).toBe(false);
            expect(await withPermissionQuery(selection, scope => scope.where('authorizedRoot.id IN (:...ids)',
                {ids: [first.resourceId, second.resourceId]}), query => query.getCount())).toEqual({status: 'failed', reason: 'unavailable'});
        } finally {
            await AppDataSource.getRepository(PermissionAudiencePolicy).remove(invalid);
        }
    }));

    it('matches direct/batch/SQL for anonymous, guest/full-account audiences, group conflicts, named and protected owner', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const roots = await Promise.all(Array.from({length: 8}, () => resource('packing', owner.id)));
        await audience(roots[0]!, 'everyone', 'allow');
        await audience(roots[1]!, 'profile', 'allow');
        await audience(roots[2]!, 'guest', 'allow');
        await audience(roots[3]!, 'fullAccount', 'allow');
        await audience(roots[4]!, 'everyone', 'allow');
        await group(roots[4]!, viewer.id, 'deny');
        await group(roots[4]!, viewer.id, 'allow');
        await personal(roots[5]!, viewer.id, 'allow');
        await audience(roots[6]!, 'everyone', 'allow');
        await personal(roots[6]!, viewer.id, 'deny');

        // Literal fixture-derived grant sets prevent three implementations from
        // agreeing on the same wrong truth. Point wiring keeps representatives
        // of audience, Group conflict, personal Allow/Deny and absence; batch/SQL
        // still assert every actor/root combination.
        for (const {recipient, allowed} of [
            {recipient: {accountKind: 'anonymous', profileId: null}, allowed: [0, 4, 6]},
            {recipient: {accountKind: 'guest', profileId: viewer.id}, allowed: [0, 1, 2, 5]},
            {recipient: {accountKind: 'fullAccount', profileId: viewer.id}, allowed: [0, 1, 3, 5]},
            {recipient: {accountKind: 'fullAccount', profileId: owner.id}, allowed: [0, 1, 2, 3, 4, 5, 6, 7]},
        ] as const) {
            await expectEquivalent(roots, recipient, [reading], allowed.map(index => roots[index]!.resourceId), [0, 4, 5, 6, 7]);
        }
        expect(await selected(roots, {accountKind: 'fullAccount', profileId: owner.id})).toHaveLength(8);
    }));

    it('inherits only the Event winner, applies actual registration and local equivalents, and keeps mandatory floors narrow', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const roots = await Promise.all(Array.from({length: 5}, () => resource('packing', owner.id, event.resourceId)));
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
        await audience(event, 'everyone', 'allow');
        await AppDataSource.getRepository(PermissionAcceptance).save(roots.map(ref => ({...ref, ...reading})));
        expect(await expectEquivalent(roots, recipient)).toEqual([]);
        await AppDataSource.getRepository(EventRegistration).save({event: {id: event.resourceId}, profile: {id: viewer.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await audience(roots[0]!, 'participant', 'deny');
        await group(roots[1]!, viewer.id, 'deny');
        expect(await expectEquivalent(roots, recipient)).toHaveLength(3);
        await personal(event, viewer.id, 'deny');
        await personal(roots[2]!, viewer.id, 'allow');
        expect(await expectEquivalent(roots, recipient)).toEqual([roots[2]!.resourceId]);
        expect(await expectEquivalent(roots, {accountKind: 'anonymous', profileId: null})).toEqual([]);

        const connection: PermissionPair = {capability: 'connections.manage', responsibility: 'use'};
        await audience(event, 'profile', 'allow', connection);
        await personal(roots[0]!, viewer.id, 'deny', connection);
        expect(await expectEquivalent(roots, recipient, [connection])).toHaveLength(5);
        expect(await expectEquivalent(roots, recipient, [{...connection, responsibility: 'share'}])).toEqual([]);
        expect(await expectEquivalent(roots, recipient, [reading, connection])).toEqual([roots[2]!.resourceId]);
    }));

    it('limits linked Activity Read from a Profile audience to registrants or the same named Event permission', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const registrant = await persistIntegrationProfile();
        const outsider = await persistIntegrationProfile();
        const named = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const plan = await resource('activity', owner.id, event.resourceId);
        const recipients = [registrant, outsider, named].map(profile =>
            ({accountKind: 'fullAccount' as const, profileId: profile.id}));

        // The plan accepts Event Read but has no local audience, personal or Group
        // policies. All three Profiles have the same ordinary Event audience.
        await audience(event, 'profile', 'allow');
        await AppDataSource.getRepository(PermissionAcceptance).save({...plan, ...reading});
        const registration = await AppDataSource.getRepository(EventRegistration).save({event: {id: event.resourceId},
            profile: {id: registrant.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'});

        // A named information permission cannot qualify the broad Read winner;
        // only a named decision for that exact capability/responsibility can.
        await personal(event, named.id, 'allow', description);
        await expectEquivalent([plan], recipients[2]!, [reading], []);
        expect(await checkPermissions({resource: plan, recipient: recipients[2]!, context: 'sourceInspection', pairs: [reading]}))
            .toEqual({status: 'complete', allowed: false});
        await personal(event, named.id, 'allow');

        // Explicit expectations protect the user's three-way example across the
        // detailed point, batch, real SQL and compiled-mask paths.
        for (const [recipient, allowed] of [[recipients[0]!, true], [recipients[1]!, false], [recipients[2]!, true]] as const) {
            await expectEquivalent([plan], recipient, [reading], allowed ? [plan.resourceId] : []);
            expect(await checkPermissions({resource: plan, recipient, context: 'sourceInspection', pairs: [reading]}))
                .toEqual({status: 'complete', allowed});
        }

        // Registration is live source evidence. Fresh contexts must revoke the
        // broad inherited result while preserving the independent named grant.
        await AppDataSource.getRepository(EventRegistration).remove(registration);
        await expectEquivalent([plan], recipients[0]!, [reading], []);
        expect(await checkPermissions({resource: plan, recipient: recipients[0]!, context: 'sourceInspection', pairs: [reading]}))
            .toEqual({status: 'complete', allowed: false});
        await expectEquivalent([plan], recipients[2]!, [reading], [plan.resourceId]);
    }));

    it('does not turn unregistered Event ownership into protected child ownership or child-only authority', withIntegrationDatabaseFixture(async () => {
        const childOwner = await persistIntegrationProfile();
        const eventOwner = await persistIntegrationProfile();
        const event = await resource('event', eventOwner.id);
        const child = await resource('packing', childOwner.id, event.resourceId);
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: eventOwner.id};
        await AppDataSource.getRepository(PermissionAcceptance).save({...child, ...reading});
        expect(await expectEquivalent([child], recipient)).toEqual([child.resourceId]);
        await personal(child, eventOwner.id, 'deny');
        expect(await expectEquivalent([child], recipient)).toEqual([]);
        expect(await expectEquivalent([child], recipient, [{capability: 'packing.items.order', responsibility: 'use'}])).toEqual([]);
    }));

    it('keeps unregistered Event group qualification and local/inherited equal-position conflicts per responsibility', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const roots = await Promise.all(Array.from({length: 3}, () => resource('packing', owner.id, event.resourceId)));
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
        await AppDataSource.getRepository(PermissionAcceptance).save(roots.map(ref => ({...ref, ...reading})));
        await group(event, viewer.id, 'allow');
        await audience(roots[0]!, 'participant', 'deny');
        await group(roots[1]!, viewer.id, 'deny');
        await group(roots[2]!, viewer.id, 'allow');
        expect(await expectEquivalent(roots, recipient)).toEqual([roots[0]!.resourceId, roots[2]!.resourceId].sort());
        await group(event, viewer.id, 'deny');

        // Same-origin Event Deny defeats Event Allow; local equal-position Allow still wins.
        expect(await expectEquivalent(roots, recipient)).toEqual([roots[2]!.resourceId]);
        await personal(event, viewer.id, 'allow');
        expect(await expectEquivalent(roots, recipient)).toHaveLength(3);
        await personal(event, viewer.id, 'deny');
        await personal(roots[0]!, viewer.id, 'allow');

        // Inherited named Deny is above the local group's Allow; only a local named
        // Allow at its explicitly equivalent position can override that Event winner.
        expect(await expectEquivalent(roots, recipient)).toEqual([roots[0]!.resourceId]);

        // A management appointment neither qualifies a different Use pair nor fills other responsibilities.
        expect(await expectEquivalent(roots, recipient, [{...reading, responsibility: 'share'}])).toEqual([]);
    }));

    it('never imports a negative mandatory connection input even when a stored optional row names that pair', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const child = await resource('packing', owner.id, event.resourceId);
        const connections: PermissionPair[] = ['connections.read', 'connections.manage'].map(capability =>
            ({capability: capability as PermissionCapabilityId, responsibility: 'use'}));
        for (const connection of connections) {
            await AppDataSource.getRepository(PermissionAcceptance).save({...child, ...connection});
            await personal(event, viewer.id, 'deny', connection);
            await audience(child, 'everyone', 'allow', connection);
        }
        expect(await expectEquivalent([child], {accountKind: 'fullAccount', profileId: viewer.id}, connections)).toEqual([child.resourceId]);
    }));

    it('applies authorization before description matching, counts, representative grouping and pagination', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const roots = await Promise.all(Array.from({length: 4}, () => resource('survey', owner.id)));
        await audience(roots[1]!, 'everyone', 'allow');
        await audience(roots[2]!, 'everyone', 'allow');
        await audience(roots[2]!, 'everyone', 'allow', description);
        const result = await withPermissionQuery({resourceType: 'survey', recipient: {accountKind: 'fullAccount', profileId: viewer.id},
            context: 'ordinary', requiredPairs: [reading, description]}, () => {}, async query => {
            query.andWhere('authorizedRoot.id IN (:...ids)', {ids: roots.map(ref => ref.resourceId)})
                .andWhere('authorizedRoot.description LIKE :description', {description: '%needle%'});
            const count = await query.getCount();
            const page = await query.clone().select('authorizedRoot.id', 'id').orderBy('authorizedRoot.id').limit(1).getRawMany<TestIdentifierRow>();
            const grouped = await query.clone().select('MIN(authorizedRoot.id)', 'representative')
                .addSelect('COUNT(*)', 'total').groupBy('authorizedRoot.description').getRawMany<PermissionQueryAuthorizationGroupedRepresentativeTotal>();
            return {count, page, grouped};
        });
        expect(result).toEqual({status: 'complete', value: {count: 1, page: [{id: roots[2]!.resourceId}],
                grouped: [{representative: roots[2]!.resourceId, total: '1'}]}});
    }));

    it('namespaces two composed recipient predicates and rechecks changed sources in a fresh snapshot', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const first = await persistIntegrationProfile();
        const second = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const child = await resource('packing', owner.id, event.resourceId);
        await audience(child, 'participant', 'allow');
        await getRootRepository(AppDataSource.manager, 'packing').update(child.resourceId, {owner: {id: second.id}});
        await AppDataSource.getRepository(EventRegistration).save({event: {id: event.resourceId}, profile: {id: first.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const selection = {resourceType: 'packing' as const, context: 'ordinary' as const, requiredPairs: [reading],
            recipient: {accountKind: 'fullAccount' as const, profileId: first.id}};
        expect(await selected([child], selection.recipient)).toEqual([child.resourceId]);
        const both = await withPermissionQuery([selection, {...selection, recipient: {accountKind: 'fullAccount', profileId: second.id}}],
            scope => scope.where('authorizedRoot.id = :fixtureId', {fixtureId: child.resourceId}), query => query.where('1 = 0').orWhere('1 = 1').getCount());

        // The first viewer qualifies by registration and the second by real root
        // ownership. A shared :profileId overwritten by the second would lose the first.
        expect(both).toEqual({status: 'complete', value: 1});
        await AppDataSource.getRepository(EventRegistration).delete({event: {id: event.resourceId}, profile: {id: first.id}});
        expect(await selected([child], selection.recipient)).toEqual([]);
    }));

    it('refuses incompatible frames and module-only accepted Event inputs, preserving source data', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const child = await resource('packing', owner.id, event.resourceId);
        const selection = {resourceType: 'packing' as const, context: 'ordinary' as const, requiredPairs: [reading],
            recipient: {accountKind: 'fullAccount' as const, profileId: owner.id}};
        const invalid = await AppDataSource.getRepository(PermissionAcceptance).save({...child,
            capability: 'packing.items.order', responsibility: 'use'});
        expect(await withPermissionQuery(selection, () => {}, query => query.getCount())).toEqual({status: 'failed', reason: 'incomplete'});
        await AppDataSource.getRepository(PermissionAcceptance).remove(invalid);
        const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...child, audience: 'everyone',
            policyData: {...policyData('packing'), layout: 'unsupported-layout'}});
        expect(await withPermissionQuery(selection, () => {}, query => query.getCount())).toEqual({status: 'failed', reason: 'unavailable'});
        expect((await AppDataSource.getRepository(PermissionAudiencePolicy).findOneByOrFail({id: policy.id})).policyData.layout)
            .toBe('unsupported-layout');
        await AppDataSource.getRepository(PermissionAudiencePolicy).remove(policy);

        // A source belonging only to another recipient is not part of the first
        // recipient's completeness scope, but must be checked in a composed selection.
        const other = await persistIntegrationProfile();
        const otherPolicy = await AppDataSource.getRepository(PermissionPersonalPolicy).save({...child, profile: {id: other.id},
            policyData: {...policyData('packing'), allow: Buffer.from([1]), deny: Buffer.from([1])}});
        try {
            expect((await withPermissionQuery(selection, () => {}, query => query.getCount())).status).toBe('complete');
            expect(await withPermissionQuery([selection, {...selection, recipient: {accountKind: 'fullAccount', profileId: other.id}}],
                () => {}, query => query.getCount())).toEqual({status: 'failed', reason: 'unavailable'});
        } finally {
            await AppDataSource.getRepository(PermissionPersonalPolicy).remove(otherPolicy);
        }
    }));

    it('[mysql] decodes unsigned partial, empty and omitted binary words identically in actual database expressions', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const ref = await resource('survey', owner.id);
        const repository = AppDataSource.getRepository(PermissionAudiencePolicy);
        const cases = [
            {bytes: Buffer.alloc(0), word: 0, expected: 0},
            {bytes: Buffer.from([0x80]), word: 0, expected: 128},
            {bytes: Buffer.from([0, 0, 0, 0x80]), word: 0, expected: 0x80000000},
            {bytes: Buffer.from([0xff, 0xff, 0xff, 0xff]), word: 0, expected: 0xffffffff},
            {bytes: Buffer.from([1, 2, 3, 4, 0x80]), word: 1, expected: 128},
            {bytes: Buffer.from([0x80]), word: 8, expected: 0},
        ];
        const encoded = await repository.save(cases.map((fixture, index) => ({...ref,
            resourceId: index === 0 ? ref.resourceId : randomUUID(), audience: 'everyone' as const,
            policyData: {...policyData('survey'), allow: fixture.bytes}})));
        try {

            // An absent joined policy remains a nullable SQL projection even though
            // every physically stored policy now has a complete non-null payload.
            const absent = await repository.createQueryBuilder('source')
                .leftJoin(PermissionAudiencePolicy, 'encoded', '1 = 0')
                .select(permissionPolicySqlWord('encoded', 'allow', 0), 'word')
                .where('source.id = :id', {id: encoded[0]!.id}).getRawOne<TestPermissionDecodedWord>();
            expect(absent?.word).not.toBeNull();
            expect(Number(absent?.word)).toBe(0);

            // This checks the physical expression independently of semantic frame validity:
            // arbitrary uint32 bytes need not represent supported Survey permission bits.
            const branches = cases.map((fixture, index) => `WHEN encoded.id = :case${index} THEN ${permissionPolicySqlWord('encoded', 'allow', fixture.word)}`);
            const decoded = await repository.createQueryBuilder('encoded')
                .select(`CASE ${branches.join(' ')} ELSE NULL END`, 'word').addSelect('CAST(encoded.id AS CHAR)', 'id')
                .where('encoded.id IN (:...ids)', {ids: encoded.map(row => row.id)})
                .setParameters(Object.fromEntries(encoded.map((row, index) => [`case${index}`, row.id])))
                .getRawMany<TestIdentifierRow & TestPermissionDecodedWord>();
            expect(decoded).toHaveLength(cases.length);
            for (const [index, fixture] of cases.entries()) {
                const row = decoded.find(row => row.id === String(encoded[index]!.id));
                expect(row, `bytes=${fixture.bytes.toString('hex')} word=${fixture.word}`).toBeDefined();
                expect(row?.word).not.toBeNull();
                expect(Number(row?.word), `bytes=${fixture.bytes.toString('hex')} word=${fixture.word}`).toBe(fixture.expected);
            }
        } finally {
            await repository.remove(encoded);
        }
    }));

    it.each(['local', 'event'] as const)('checks every compiled %s word in inactive audiences before protected owner admission', withIntegrationDatabaseFixture(async origin => {
        const owner = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const child = await resource('packing', owner.id, event.resourceId);
        const ref = origin === 'local' ? child : event;
        const valid = policyData(ref.resourceType);
        const unsupported = PERMISSION_COMPILED_PAIRS.find(pair => !isPermissionCapabilityApplicable(ref.resourceType, pair.capability))!;
        const index = permissionPairIndex(unsupported);
        const invalidBits = Buffer.alloc(Math.floor(index / 8) + 1);
        invalidBits[Math.floor(index / 8)] = 1 << (index % 8);
        const corruptions = [
            {...valid, layout: 'other-layout'},
            {...valid, allow: Buffer.from([1]), deny: Buffer.from([1])},
            {...valid, allow: invalidBits},
        ];
        const repository = AppDataSource.getRepository(PermissionAudiencePolicy);
        const policy = await repository.save({...ref, audience: 'guest', policyData: valid});
        const selection = {resourceType: 'packing' as const, context: 'ordinary' as const, requiredPairs: [reading],
            recipient: {accountKind: 'fullAccount' as const, profileId: owner.id}};
        try {
            const beforeNull = await repository.findOneByOrFail({id: policy.id});
            for (const field of ['policy_layout', 'policy_deny']) {
                await expect(AppDataSource.query(`UPDATE permission_audience_policies SET \`${field}\` = ? WHERE id = ?`, [null, policy.id]))
                    .rejects.toBeInstanceOf(QueryFailedError);
                expect(await repository.findOneByOrFail({id: policy.id})).toEqual(beforeNull);
            }
            for (const corrupt of corruptions) {
                await repository.update(policy.id, {policyData: corrupt});
                let entered = false;
                expect(await withPermissionQuery(selection,
                    scope => scope.where('authorizedRoot.id = :id', {id: child.resourceId}), query => {
                        entered = true;
                        return query.getCount();
                    })).toEqual({status: 'failed', reason: 'unavailable'});
                expect(entered).toBe(false);
                expect((await repository.findOneByOrFail({id: policy.id})).policyData).toMatchObject(corrupt);
            }
            await repository.update(policy.id, {policyData: valid});
            expect(await selected([child], selection.recipient)).toEqual([child.resourceId]);
        } finally {
            await repository.remove(policy);
        }
    }));

    it('rejects case-variant physical resource types instead of turning retained decisions into absent sources', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const canonical = await resource('packing', owner.id);
        await audience(canonical, 'everyone', 'allow');
        const child = await resource('packing', owner.id);
        const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...child,
            resourceType: 'PACKING' as PermissionResourceReference['resourceType'], audience: 'everyone',
            policyData: policyData('packing', [{...reading, value: 'allow'}])});
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: owner.id};
        try {
            expect(await evaluatePermissions({resource: child, recipient, context: 'ordinary', pairs: [reading]}))
                .toEqual({status: 'failed', reason: 'incomplete'});
            expect(await withPermissionQuery({resourceType: 'packing', recipient, context: 'ordinary', requiredPairs: [reading]},
                () => {}, query => query.getCount())).toEqual({status: 'failed', reason: 'incomplete'});
        } finally {
            await AppDataSource.getRepository(PermissionAudiencePolicy).remove(policy);
        }

        // Unsupported capability spellings are rejected before a writer can publish a frame;
        // compiled readers do not pretend to validate unseen canonical JSON on every request.
        expect(() => compilePermissionPolicy('packing', [{capability: 'resource.read ' as PermissionCapabilityId,
            responsibility: 'use', value: 'allow'}])).toThrow();
    }));

    it('supports the complete current catalogue and all responsibilities without a SQL column ceiling', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const root = await resource('activity', owner.id);
        const pairs = getPermissionCapabilities('activity').flatMap(capability =>
            PERMISSION_RESPONSIBILITIES.map(responsibility => ({capability, responsibility})));
        expect(await expectEquivalent([root], {accountKind: 'fullAccount', profileId: owner.id}, pairs)).toEqual([root.resourceId]);

        // A real nonowner tests the entire conjunction, including its last chunk.
        // Protected ownership cannot hide an accidentally omitted requested pair.
        const viewer = await persistIntegrationProfile();
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
        await AppDataSource.getRepository(PermissionAudiencePolicy).save({...root, audience: 'everyone',
            policyData: policyData('activity', pairs.map(pair => ({...pair, value: 'allow'})))});
        expect(await expectEquivalent([root], recipient, pairs)).toEqual([root.resourceId]);
        const last = pairs.at(-1)!;
        await audience(root, 'everyone', 'deny', last);
        expect(await expectEquivalent([root], recipient, pairs)).toEqual([]);
        expect(await withPermissionQuery({resourceType: 'activity', recipient, context: 'ordinary', requiredPairs: pairs},
            scope => scope.where('authorizedRoot.id = :id', {id: root.resourceId}), query => query.orWhere('1 = 1').getCount()))
            .toEqual({status: 'complete', value: 0});
        await audience(root, 'everyone', 'allow', last);
        expect(await expectEquivalent([root], recipient, pairs)).toEqual([root.resourceId]);
        await group(root, viewer.id, 'deny', pairs.at(-1)!);

        // Observe real driver statements, rather than substituting source services. The query must
        // validate all sources and retain its last requested pair without a round trip per source/cell.
        const statements = vi.spyOn(AppDataSource.logger, 'logQuery');
        try {
            const result = await withPermissionQuery({resourceType: 'activity', recipient: {accountKind: 'fullAccount', profileId: viewer.id},
                context: 'ordinary', requiredPairs: pairs}, scope => scope.where('authorizedRoot.id = :id', {id: root.resourceId}),
                query => query.getCount());
            expect(result).toEqual({status: 'complete', value: 0});
            const reads = statements.mock.calls.filter(([sql]) => /^\s*(SELECT|WITH)\b/i.test(sql));
            expect(reads.length).toBeLessThanOrEqual(4);
        } finally {
            statements.mockRestore();
        }
    }), 120_000);

    it('[mysql] keeps complete compiled collection masks equivalent before counts, ordering and pages', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const outsider = await persistIntegrationProfile();

        // Nine roots leave a complete five-row page after three allowed roots,
        // including when one source is denied before pagination.
        const roots = await Promise.all(Array.from({length: 9}, () => resource('packing', owner.id)));
        const pairs = getPermissionCapabilities('packing').flatMap(capability =>
            PERMISSION_RESPONSIBILITIES.map(responsibility => ({capability, responsibility})));
        const last = pairs.at(-1)!;
        await AppDataSource.getRepository(PermissionAudiencePolicy).insert(roots.map(ref => ({...ref, audience: 'everyone' as const,
            policyData: policyData('packing', pairs.map(pair => ({...pair, value: 'allow' as const})))})));

        // Repeated same-origin Allows followed by a Deny exercise the aggregation
        // boundary with real membership rows. The final catalogue word, rather
        // than an arbitrary thousand-row density, is the independent mask boundary.
        const groups = (['allow', 'allow', 'deny'] as const).map((value, index) => ({...roots[0]!, id: randomUUID(), name: `Collection query Group ${index}`,
            policyData: policyData('packing', [{...last, value}])}));
        await AppDataSource.getRepository(PermissionGroup).insert(groups);
        await AppDataSource.getRepository(PermissionGroupMember).insert(groups.map(row => ({groupId: row.id, profileId: viewer.id})));
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
        const masks = [[reading], [reading, description, pairs.at(-2)!, last], pairs];
        const sizes: number[] = [];
        for (const mask of masks) {
            const batch = await evaluatePermissionBatch({recipient, requests: roots.map(ref => ({resource: ref, context: 'ordinary', pairs: mask}))});
            expect(batch.status).toBe('complete');
            if (batch.status !== 'complete') throw new Error('Expected coherent dense batch facts');
            const expected = batch.entries.filter(entry => entry.results.every(result => result.effectiveValue === 'allow'))
                .map(entry => entry.resource.resourceId).sort();
            expect(expected).toHaveLength(mask === masks[0] ? roots.length : roots.length - 1);
            expect(await withPermissionQuery({resourceType: 'packing', context: 'ordinary', recipient, requiredPairs: mask},
                scope => scope.where('authorizedRoot.id IN (:...ids)', {ids: roots.map(ref => ref.resourceId)}), async query => {
                    const [sql] = query.getQueryAndParameters();
                    sizes.push(Buffer.byteLength(sql));

                    // Neither canonical policies nor retired scalar decisions are part of the
                    // authorization SELECT. The complete source frame was checked beforehand.
                    expect(sql).not.toMatch(/policy_json|permission_(?:personal|audience|group)_decisions/);
                    const count = await query.getCount();
                    const page = await query.clone().select('authorizedRoot.id', 'id').orderBy('CAST(authorizedRoot.id AS CHAR)').offset(3).limit(5)
                        .getRawMany<TestIdentifierRow>();
                    return {count, ids: page.map(row => row.id)};
                })).toEqual({status: 'complete', value: {count: expected.length, ids: expected.slice(3, 8)}});
        }

        // This protects fixed word/source work: adding the complete catalogue cannot recreate
        // one full resolver graph or decision-family scan for every requested pair.
        expect(sizes[2]!).toBeLessThan(sizes[0]! * 2);
        expect(await selected(roots, {accountKind: 'fullAccount', profileId: outsider.id}, pairs)).toHaveLength(roots.length);
    }), 120_000);

    it('shares same-recipient source inspection across masks while enforcing each selection freshly', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const root = await resource('packing', owner.id);
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
        await audience(root, 'everyone', 'allow');
        await audience(root, 'everyone', 'deny', description);
        const selections = [reading, description].map(pair => ({resourceType: 'packing' as const, recipient,
            context: 'ordinary' as const, requiredPairs: [pair]}));
        const statements = vi.spyOn(AppDataSource.logger, 'logQuery');
        try {
            for (const expected of [0, 1]) {
                if (expected === 1) await audience(root, 'everyone', 'allow', description);
                statements.mockClear();
                expect(await withPermissionQuery(selections,
                    scope => scope.where('authorizedRoot.id = :id', {id: root.resourceId}), query => query.getCount()))
                    .toEqual({status: 'complete', value: expected});

                // Both masks are compiled, but their complete source scope is identical. A new
                // call still performs its own inspection and observes the committed permission edit.
                const reads = statements.mock.calls.filter(([sql]) => /^\s*(SELECT|WITH)\b/i.test(sql));
                expect(reads).toHaveLength(3);
            }
        } finally {
            statements.mockRestore();
        }
    }));

    it('keeps dense accepted pairs independent across the complete mask and observes omission and Event Deny', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const child = await resource('packing', owner.id, event.resourceId);
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
        const allPairs = getPermissionCapabilities('packing').flatMap(capability =>
            PERMISSION_RESPONSIBILITIES.map(responsibility => ({capability, responsibility})));

        // Put the accepted-only result last: a different present acceptance or an omitted final
        // requested pair must never supply this personal Event decision to the destination.
        const pairs = [...allPairs.filter(pair => pair.capability !== description.capability
            || pair.responsibility !== description.responsibility), description];
        await AppDataSource.getRepository(PermissionAudiencePolicy).save({...child, audience: 'everyone',
            policyData: policyData('packing', pairs.map(pair => ({...pair, value: 'allow'})))});
        await audience(child, 'everyone', 'deny', description);
        await AppDataSource.getRepository(PermissionAudiencePolicy).save({...event, audience: 'everyone',
            policyData: policyData('event', pairs.filter(pair => isPermissionCapabilityApplicable('event', pair.capability))
                .map(pair => ({...pair, value: 'allow'})))});
        await personal(event, viewer.id, 'allow', description);
        const accepted = pairs.filter(pair => isPermissionCapabilityApplicable('event', pair.capability) && !isMandatoryPermissionPair(pair));
        await AppDataSource.getRepository(PermissionAcceptance).save(accepted.map(pair => ({...child, ...pair})));
        expect(accepted.length).toBeGreaterThan(1);
        expect(await expectEquivalent([child], recipient, pairs)).toEqual([child.resourceId]);
        expect(await withPermissionQuery({resourceType: 'packing', recipient, context: 'ordinary', requiredPairs: pairs},
            scope => scope.where('authorizedRoot.id = :strictId', {strictId: child.resourceId}), async (query, manager) => {
                const runner = manager.queryRunner!;
                const [before] = await runner.query('SELECT @@SESSION.sql_mode AS mode') as Array<TestDatabaseModeRow>;
                const strict = [...new Set([...before!.mode.split(',').filter(Boolean), 'ONLY_FULL_GROUP_BY'])].join(',');
                try {

                    // The permission snapshot owns this connection. Exercise the full emitted
                    // authorization SQL in strict grouping mode and restore its original setting.
                    await runner.query('SET SESSION sql_mode = ?', [strict]);
                    return await query.getCount();
                } finally {
                    await runner.query('SET SESSION sql_mode = ?', [before!.mode]);
                    expect(await runner.query('SELECT @@SESSION.sql_mode AS mode')).toEqual([before]);
                }
            })).toEqual({status: 'complete', value: 1});

        const acceptance = {...child, ...description};
        await AppDataSource.getRepository(PermissionAcceptance).delete(acceptance);
        expect(await expectEquivalent([child], recipient, pairs)).toEqual([]);
        await AppDataSource.getRepository(PermissionAcceptance).save(acceptance);
        expect(await expectEquivalent([child], recipient, pairs)).toEqual([child.resourceId]);

        await personal(event, viewer.id, 'deny', description);
        expect(await expectEquivalent([child], recipient, pairs)).toEqual([]);
    }), 30_000);

    it('validates empty personal headers and matching empty groups without manufacturing explicit decisions', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const child = await resource('packing', owner.id);
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
        const selection = {resourceType: 'packing' as const, recipient, context: 'ordinary' as const, requiredPairs: [reading]};
        await audience(child, 'everyone', 'allow');
        const personal = await AppDataSource.getRepository(PermissionPersonalPolicy).save({...child, profile: {id: viewer.id}, policyData: policyData('packing')});
        const group = await AppDataSource.getRepository(PermissionGroup).save({...child, name: 'Empty direct group', policyData: policyData('packing')});
        await AppDataSource.getRepository(PermissionGroupMember).save({groupId: group.id, profileId: viewer.id});
        const malformed = 'PACKING' as PermissionResourceReference['resourceType'];
        try {
            expect(await expectEquivalent([child], recipient)).toEqual([child.resourceId]);
            await AppDataSource.getRepository(PermissionPersonalPolicy).update(personal.id, {resourceType: malformed});
            expect(await evaluatePermissions({resource: child, recipient, context: 'ordinary', pairs: [reading]}))
                .toEqual({status: 'failed', reason: 'incomplete'});
            expect(await withPermissionQuery(selection, () => {}, query => query.getCount())).toEqual({status: 'failed', reason: 'incomplete'});
            await AppDataSource.getRepository(PermissionPersonalPolicy).update(personal.id, {resourceType: 'packing'});
            await AppDataSource.getRepository(PermissionGroup).update(group.id, {resourceType: malformed});
            expect(await evaluatePermissions({resource: child, recipient, context: 'ordinary', pairs: [reading]}))
                .toEqual({status: 'failed', reason: 'incomplete'});
            expect(await withPermissionQuery(selection, () => {}, query => query.getCount())).toEqual({status: 'failed', reason: 'incomplete'});
            await AppDataSource.getRepository(PermissionGroup).update(group.id, {resourceType: 'packing'});
            expect(await expectEquivalent([child], recipient)).toEqual([child.resourceId]);
        } finally {
            await AppDataSource.getRepository(PermissionPersonalPolicy).remove(personal);
            await AppDataSource.getRepository(PermissionGroup).remove(group);
        }
    }));

    it('rejects accent-expanded resource IDs while preserving valid UUID case variants', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        let id = randomUUID();
        while (!id.includes('a')) id = randomUUID();
        let eventId = randomUUID();
        while (!eventId.includes('a')) eventId = randomUUID();
        await getRootRepository(AppDataSource.manager, 'event').save({id: eventId, owner: {id: owner.id}, title: 'Exact source Event UUID',
            startDate: '2027-06-01', endDate: '2027-06-03'});
        const root = await getRootRepository(AppDataSource.manager, 'packing').save({id, owner: {id: owner.id},
            title: 'Exact resource UUID', event: {id: eventId}});
        const child = {resourceType: 'packing' as const, resourceId: root.id};
        const event = {resourceType: 'event' as const, resourceId: eventId};
        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
        const selection = {resourceType: 'packing' as const, recipient, context: 'ordinary' as const, requiredPairs: [reading]};
        const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...child,
            resourceId: root.id.toUpperCase(), audience: 'everyone', policyData: policyData('packing', [{...reading, value: 'allow'}])});
        const eventPolicy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...event,
            resourceId: eventId.toUpperCase(), audience: 'everyone', policyData: policyData('event', [{...reading, value: 'allow'}])});
        const acceptance = {...child, resourceId: root.id.toUpperCase(), ...reading};
        try {
            expect(await expectEquivalent([child], recipient)).toEqual([root.id]);
            await AppDataSource.getRepository(PermissionAudiencePolicy).update(policy.id, {resourceId: root.id.replace('a', 'á')});
            expect(await evaluatePermissions({resource: child, recipient, context: 'ordinary', pairs: [reading]}))
                .toEqual({status: 'failed', reason: 'incomplete'});
            expect(await withPermissionQuery({resourceType: 'packing', recipient, context: 'ordinary', requiredPairs: [reading]},
                () => {}, query => query.getCount())).toEqual({status: 'failed', reason: 'incomplete'});
            await AppDataSource.getRepository(PermissionAudiencePolicy).update(policy.id, {resourceId: root.id.toUpperCase()});
            expect(await expectEquivalent([child], recipient)).toEqual([root.id]);

            // Associated Event owners follow their actual Event IDs, rather than the child ID.
            await AppDataSource.getRepository(PermissionAudiencePolicy).update(eventPolicy.id, {resourceId: eventId.replace('a', 'á')});
            expect(await evaluatePermissions({resource: child, recipient, context: 'ordinary', pairs: [reading]}))
                .toEqual({status: 'failed', reason: 'incomplete'});
            expect(await withPermissionQuery(selection, () => {}, query => query.getCount())).toEqual({status: 'failed', reason: 'incomplete'});
            await AppDataSource.getRepository(PermissionAudiencePolicy).update(eventPolicy.id, {resourceId: eventId.toUpperCase()});
            expect(await expectEquivalent([child], recipient)).toEqual([root.id]);

            // The acceptance source has no header and uses a different SQL owner alias.
            await AppDataSource.getRepository(PermissionAcceptance).save({...acceptance});
            const changedAcceptance = await AppDataSource.getRepository(PermissionAcceptance).update(acceptance,
                {resourceId: root.id.replace('a', 'á')});
            expect(changedAcceptance.affected).toBe(1);
            expect(await evaluatePermissions({resource: child, recipient, context: 'ordinary', pairs: [reading]}))
                .toEqual({status: 'failed', reason: 'incomplete'});
            expect(await withPermissionQuery(selection, () => {}, query => query.getCount())).toEqual({status: 'failed', reason: 'incomplete'});
            await AppDataSource.getRepository(PermissionAcceptance).update({...acceptance, resourceId: root.id.replace('a', 'á')},
                {resourceId: root.id.toUpperCase()});
            expect(await expectEquivalent([child], recipient)).toEqual([root.id]);
        } finally {
            await AppDataSource.getRepository(PermissionAcceptance).delete(acceptance);
            await AppDataSource.getRepository(PermissionAudiencePolicy).remove(policy);
            await AppDataSource.getRepository(PermissionAudiencePolicy).remove(eventPolicy);
        }
    }));

    it('returns controlled unavailable after losing the source connection and preserves callback errors', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const selection = {resourceType: 'packing' as const, recipient: {accountKind: 'fullAccount' as const, profileId: owner.id},
            context: 'ordinary' as const, requiredPairs: [reading]};
        await expect(withPermissionQuery(selection, () => {}, async () => { throw new Error('Consumer failure'); })).rejects.toThrow('Consumer failure');
        await AppDataSource.destroy();
        expect(await withPermissionQuery(selection, () => {}, query => query.getCount())).toEqual({status: 'failed', reason: 'unavailable'});
    }));
});
