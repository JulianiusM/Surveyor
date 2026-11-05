import {randomUUID} from 'node:crypto';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import type {QueryRunner} from 'typeorm';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {PermissionAudiencePolicy} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../../src/backend/modules/database/entities/permissions/PermissionGroupMember';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {readCurrentPermissionAccess, readCurrentPermissionInputs, readPermissionAccess, readPermissionInputs, withLockedPermissionWrite} from '../../src/backend/modules/database/services/EntityAdminService';
import {withPermissionReadSnapshot} from '../../src/backend/modules/database/services/PermissionSourceService';
import {evaluatePermissionBatch, evaluatePermissions} from '../../src/backend/modules/permissions/evaluator';
import {withPermissionQuery} from '../../src/backend/modules/permissions/query';
import {evaluatePermissionFacts} from '../../src/backend/modules/permissions/evaluation';
import {loadPermissionSources} from '../../src/backend/modules/permissions/sources';
import {writePermissionGroupDecisions} from '../../src/backend/modules/permissions/policies';
import {permissionPairIndex} from '../../src/backend/modules/permissions/compilation';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {closeIntegrationDatabase, initializeIntegrationDatabase} from '../support/database';
import type {PermissionPair, PermissionResourceReference} from '../../src/types/PermissionPolicyTypes';
import type {PermissionQueryScope} from '../../src/types/PermissionQueryTypes';

const read: PermissionPair = {capability: 'resource.read', responsibility: 'use'};
const description: PermissionPair = {capability: 'description.read', responsibility: 'use'};
const resourceIdentityStorage = [
    {charset: 'utf8mb4', collation: 'utf8mb4_unicode_ci', aliases: true},
    {charset: 'utf8mb4', collation: 'utf8mb4_bin', aliases: false},
    {charset: 'latin1', collation: 'latin1_swedish_ci', aliases: true},
    {charset: 'ucs2', collation: 'ucs2_general_ci', aliases: true},
    {charset: 'ucs2', collation: 'ucs2_bin', aliases: false},
] as const;

/** Change only this real fixture's resource text encoding, restoring its exact physical column and rows. */
async function withAudienceResourceStorage(encoding: (typeof resourceIdentityStorage)[number],
    action: () => Promise<void>): Promise<void> {
    const runner = AppDataSource.createQueryRunner();
    try {
        await runner.connect();
        const table = runner.dataSource.driver.escape(AppDataSource.getMetadata(PermissionAudiencePolicy).tableName);
        const column = runner.dataSource.driver.escape('resource_id');
        const [before] = await runner.query(`SHOW CREATE TABLE ${table}`) as Array<Record<string, string>>;
        const definition = before!['Create Table']!.split('\n').map(line => line.trim())
            .find(line => line.startsWith(`${column} `))!.replace(/,$/, '');
        const retained = await runner.query(`SELECT * FROM ${table}`) as Array<Record<string, unknown>>;
        try {
            // MODIFY preserves preexisting policy identities and inline data. The
            // tested column is a polymorphic resource key, never a physical FK.
            await runner.query(`ALTER TABLE ${table} MODIFY ${column} char(36) CHARACTER SET ${encoding.charset} COLLATE ${encoding.collation} NOT NULL`);
            await action();
        } finally {
            await runner.query(`ALTER TABLE ${table} MODIFY ${definition}`);
            const after = await runner.query(`SELECT * FROM ${table}`) as Array<Record<string, unknown>>;
            expect(after.map(row => JSON.stringify(row)).sort()).toEqual(retained.map(row => JSON.stringify(row)).sort());
            const [restored] = await runner.query(`SHOW CREATE TABLE ${table}`) as Array<Record<string, string>>;
            expect(restored!['Create Table']!.split('\n').map(line => line.trim()).find(line => line.startsWith(`${column} `))!.replace(/,$/, ''))
                .toBe(definition);
        }
    } finally {
        await runner.release();
    }
}

/** Model a real retained text group namespace, restoring every original physical column and FK afterward. */
async function withGroupTextIds(action: (runner: QueryRunner) => Promise<void>,
    collation: 'utf8mb4_bin' | 'utf8mb4_general_ci' | 'utf8mb4_uca1400_ai_cs' | 'uca1400_ai_cs' = 'utf8mb4_bin'): Promise<void> {
    const runner = AppDataSource.createQueryRunner();
    try {
        await runner.connect();
        await runGroupTextFixture(runner, action, collation);
    } finally {
        await runner.release();
    }
}

/** Preserve existing Group data and exact storage while temporarily exposing case-distinct physical owners. */
async function runGroupTextFixture(runner: QueryRunner, action: (runner: QueryRunner) => Promise<void>,
    collation: 'utf8mb4_bin' | 'utf8mb4_general_ci' | 'utf8mb4_uca1400_ai_cs' | 'uca1400_ai_cs'): Promise<void> {
    const groupTable = AppDataSource.getMetadata(PermissionGroup).tablePath;
    // Decisions live on the Group row now. Membership is the only surviving
    // child FK whose physical identity layout must follow this fixture.
    const ownerTables = [AppDataSource.getMetadata(PermissionGroupMember).tablePath];
    const tables = await runner.getTables([groupTable, ...ownerTables]);
    const groups = tables.find(table => table.name === 'permission_groups')!;
    const references = tables.flatMap(table => table.foreignKeys.filter(key => key.referencedTableName === groups.name)
        .map(key => ({table, key: key.clone()})));
    const originals = [{table: groups, column: groups.findColumnByName('id')!.clone()},
        ...references.map(({table, key}) => ({table, column: table.findColumnByName(key.columnNames[0]!)!.clone()}))];
    const changed: typeof originals = [];
    const dropped: typeof references = [];
    const definitions = new Map<string, string>();
    const retained = new Map<string, string[]>();
    // SHOW CREATE retains exact native/text attributes, including charset,
    // defaults and comments that normalized ORM metadata may omit.
    for (const table of tables) {
        const identifier = runner.dataSource.driver.escape(table.name);
        const [definition] = await runner.query(`SHOW CREATE TABLE ${identifier}`) as Array<Record<string, string>>;
        definitions.set(table.name, definition!['Create Table']!);
        const rows = await runner.query(`SELECT * FROM ${identifier}`) as Array<Record<string, unknown>>;
        retained.set(table.name, rows.map(row => JSON.stringify(row)).sort());
    }
    try {
        // Use actual metadata and matching FK storage. No ORM type mock or
        // disabled integrity check stands in for the retained physical layout.
        for (const reference of references) {
            await runner.dropForeignKey(reference.table.name, reference.key);
            dropped.push(reference);
        }
        for (const original of originals) {
            const table = runner.dataSource.driver.escape(original.table.name);
            const column = runner.dataSource.driver.escape(original.column.name);
            // TypeORM changeColumn drops/re-adds a changed physical type. MODIFY
            // instead preserves existing IDs, tracking and every unrelated row.
            await runner.query(`ALTER TABLE ${table} MODIFY ${column} varchar(36) CHARACTER SET utf8mb4 COLLATE ${collation} NOT NULL`);
            changed.push(original);
        }
        for (const {table, key} of references) await runner.createForeignKey(table.name, key);
        await action(runner);
    } finally {
        if (dropped.length) {
            // Restoring the original native/text layout requires removing the
            // temporary matching FKs before changing either side of each key.
            for (const {table, key} of dropped) {
                const current = await runner.getTable(table.name);
                const existing = current?.foreignKeys.find(candidate => candidate.name === key.name);
                if (existing) await runner.dropForeignKey(table.name, existing);
            }
            for (const original of changed.reverse()) {
                const table = runner.dataSource.driver.escape(original.table.name);
                const column = runner.dataSource.driver.escape(original.column.name);
                const definition = definitions.get(original.table.name)!.split('\n')
                    .map(line => line.trim()).find(line => line.startsWith(`${column} `))!.replace(/,$/, '');
                await runner.query(`ALTER TABLE ${table} MODIFY ${definition}`);
            }
            for (const {table, key} of dropped) await runner.createForeignKey(table.name, key);
            for (const table of tables) {
                const identifier = runner.dataSource.driver.escape(table.name);
                const rows = await runner.query(`SELECT * FROM ${identifier}`) as Array<Record<string, unknown>>;
                expect(rows.map(row => JSON.stringify(row)).sort()).toEqual(retained.get(table.name));
            }
        }
    }
}

/** Select an actually supported ai_cs layout for physical-FK identity regressions. */
async function findGroupAiCsCollation() {
    const available = await AppDataSource.query(`SELECT COLLATION_NAME AS name FROM information_schema.COLLATIONS
        WHERE COLLATION_NAME IN ('utf8mb4_uca1400_ai_cs', 'uca1400_ai_cs')`) as Array<{name: string}>;
    return (['utf8mb4_uca1400_ai_cs', 'uca1400_ai_cs'] as const).find(name => available.some(row => row.name === name));
}


describe('complete inline permission-source projections', () => {
    beforeAll(initializeIntegrationDatabase, 300_000);
    afterAll(closeIntegrationDatabase);

    it('retains empty sources, separate numeric namespaces and every selected group cell without joining a roster', async () => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const outsider = await persistIntegrationProfile();
        const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: randomUUID()};
        await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
            title: 'Complete source projection', owner: {id: owner.id}});
        const personal = await AppDataSource.getRepository(PermissionPersonalPolicy).save({...resource, profile: {id: actor.id},
            policyData: inlinePolicyData('survey', [{...description, value: 'allow'}, {...read, responsibility: 'share', value: 'deny'}])});
        await AppDataSource.getRepository(PermissionAudiencePolicy).save({...resource, audience: 'everyone',
            policyData: inlinePolicyData('survey', [{...read, value: 'allow'}, {...description, value: 'deny'}])});
        const emptyAudience = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...resource, audience: 'participant',
            policyData: inlinePolicyData('survey')});
        await AppDataSource.getRepository(PermissionPersonalPolicy).save({...resource, profile: {id: outsider.id}, policyData: inlinePolicyData('survey')});
        const activeGroup = await AppDataSource.getRepository(PermissionGroup).save({...resource, name: 'Selected decisions',
            policyData: inlinePolicyData('survey', [{...read, value: 'deny'}, {...description, value: 'allow'}])});
        const emptyGroup = await AppDataSource.getRepository(PermissionGroup).save({...resource, name: 'Selected empty source', policyData: inlinePolicyData('survey')});
        const otherGroup = await AppDataSource.getRepository(PermissionGroup).save({...resource, name: 'Other recipient', policyData: inlinePolicyData('survey')});
        await AppDataSource.getRepository(PermissionGroupMember).insert([
            {groupId: activeGroup.id, profileId: actor.id}, {groupId: emptyGroup.id, profileId: actor.id},
            {groupId: activeGroup.id, profileId: outsider.id}, {groupId: otherGroup.id, profileId: outsider.id},
        ]);

        const [input] = await readPermissionInputs([resource], actor.id);
        // Joined rows must not multiply one policy/group per cell or reveal another Profile's source.
        expect(input!.personal).toMatchObject({id: personal.id, decisions: expect.arrayContaining([
            {...description, value: 'allow'}, {...read, responsibility: 'share', value: 'deny'},
        ])});
        expect(input!.personal!.decisions).toHaveLength(2);
        expect(input!.audiences).toHaveLength(2);
        expect(input!.audiences).toContainEqual({kind: 'audience', id: emptyAudience.id,
            target: {kind: 'audience', audience: 'participant'}, decisions: []});
        expect(input!.groups).toHaveLength(2);
        expect(input!.groups).toContainEqual({id: emptyGroup.id, decisions: []});
        expect(input!.groups.find(group => group.id === activeGroup.id)!.decisions).toHaveLength(2);
        const result = await evaluatePermissions({resource, recipient: {accountKind: 'fullAccount', profileId: actor.id},
            context: 'ordinary', pairs: [read, description]});
        expect(result).toMatchObject({status: 'complete', results: [
            {effectiveValue: 'unavailable', winningValue: 'deny'}, {effectiveValue: 'allow', winningValue: 'allow'},
        ]});
    });

    it('retains empty groups and the unique winning Deny across bounded policy transfers', async () => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: randomUUID()};
        const ids = Array.from({length: 102}, () => randomUUID());
        await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
            title: 'Bounded complete group cells', owner: {id: owner.id}});
        try {
            await AppDataSource.getRepository(PermissionGroup).insert(ids.map((id, index) => ({...resource, id, name: 'Selected source',
                policyData: inlinePolicyData('survey', index === 101 ? [] : [{...read, value: index === 100 ? 'deny' : 'allow'}])})));
            await AppDataSource.getRepository(PermissionGroupMember).insert(ids.map(groupId => ({groupId, profileId: actor.id})));
            const [input] = await readPermissionInputs([resource], actor.id);
            expect(input!.groups).toHaveLength(102);
            expect(input!.groups.reduce((total, group) => total + group.decisions.length, 0)).toBe(101);
            expect(input!.groups.find(group => group.id === ids[101])).toEqual({id: ids[101], decisions: []});
            expect(await evaluatePermissions({resource, recipient: {accountKind: 'fullAccount', profileId: actor.id},
                context: 'ordinary', pairs: [read]})).toMatchObject({status: 'complete', results: [{winningValue: 'deny',
                    effectiveValue: 'unavailable', winners: [{policy: {kind: 'group', groupId: ids[100]}}]}]});
        } finally {
            await AppDataSource.getRepository(PermissionGroup).delete(ids);
            await getRootRepository(AppDataSource.manager, 'survey').delete(resource.resourceId);
        }
    });

    it('rejects an unrequested malformed compiled word before granting protected ownership', async () => {
        const owner = await persistIntegrationProfile();
        const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: randomUUID()};
        await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
            title: 'Malformed selected source', owner: {id: owner.id}});
        const data = inlinePolicyData('survey');
        const index = permissionPairIndex({...read, responsibility: 'pass'});
        const word = index >>> 5;
        const bit = (1 << (index & 31)) >>> 0;
        const group = await AppDataSource.getRepository(PermissionGroup).save({...resource, name: 'Malformed complete evidence',
            policyData: {...data, [`allow${word}`]: bit, [`deny${word}`]: bit}});
        await AppDataSource.getRepository(PermissionGroupMember).insert({groupId: group.id, profileId: owner.id});
        // The physical columns permit conflicting bits. The reader must validate
        // every stored word, even when this pair is not requested, before owner Allow.
        const result = await evaluatePermissions({resource, recipient: {accountKind: 'fullAccount', profileId: owner.id},
            context: 'ordinary', pairs: [read]});
        expect(result).toEqual({status: 'failed', reason: 'unavailable'});
    });

    it('resolves an equivalent UUID spelling to its actual owner without borrowing a neighboring root', async () => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: `abcdef${randomUUID().slice(6)}`};
        const neighbor = {...resource, resourceId: `fedcba${resource.resourceId.slice(6)}`};
        await getRootRepository(AppDataSource.manager, 'survey').insert([
            {id: resource.resourceId, title: 'Exact UUID owner', owner: {id: owner.id}},
            {id: neighbor.resourceId, title: 'Independent neighboring owner', owner: {id: actor.id}},
        ]);
        // The joined physical-candidate guard must not change case equivalence,
        // mix owner facts between roots or fabricate authority for an absent key.
        const requests = [resource, {...resource, resourceId: resource.resourceId.toUpperCase()}, neighbor];
        const inputs = await readPermissionInputs(requests, actor.id);
        expect(inputs.map(input => input.ownerProfileId)).toEqual([owner.id, actor.id]);
        const denied = await evaluatePermissions({resource: requests[1]!, recipient: {accountKind: 'fullAccount', profileId: actor.id},
            context: 'ordinary', pairs: [read]});
        expect(denied).toMatchObject({status: 'complete', results: [{protectedOwner: false, effectiveValue: 'unavailable'}]});
        const allowed = await evaluatePermissions({resource: requests[1]!, recipient: {accountKind: 'fullAccount', profileId: owner.id},
            context: 'ordinary', pairs: [read]});
        expect(allowed).toMatchObject({status: 'complete', results: [{protectedOwner: true, effectiveValue: 'allow'}]});
    });

    it('shares one immutable Event source across children while keeping optional inspection outside ordinary reads', async () => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const recipient = {accountKind: 'fullAccount' as const, profileId: actor.id};
        const eventId = randomUUID();
        await AppDataSource.getRepository(Event).insert({id: eventId, title: 'Shared source Event',
            startDate: '2027-06-01', endDate: '2027-06-03', owner: {id: owner.id}});
        const children: PermissionResourceReference[] = [randomUUID(), randomUUID()]
            .map(resourceId => ({resourceType: 'packing', resourceId}));
        await getRootRepository(AppDataSource.manager, 'packing').insert(children.map(child => ({id: child.resourceId,
            title: 'Shared source child', owner: {id: owner.id}, event: {id: eventId}})));
        await AppDataSource.getRepository(PermissionPersonalPolicy).save({resourceType: 'event',
            resourceId: eventId, profile: {id: actor.id}, policyData: inlinePolicyData('event', [{...read, value: 'allow'}])});
        await AppDataSource.getRepository(PermissionAcceptance).insert(children.map(child => ({...child, ...read})));

        await withPermissionReadSnapshot(async manager => {
            const ordinary = await loadPermissionSources(children, recipient, manager, false);
            const inspected = await loadPermissionSources(children, recipient, manager);
            expect(ordinary.every(load => load.status === 'complete')).toBe(true);
            expect(inspected.every(load => load.status === 'complete')).toBe(true);
            if (ordinary[0]!.status !== 'complete' || ordinary[1]!.status !== 'complete' || inspected[0]!.status !== 'complete') {
                throw new Error('Expected complete shared Event evidence');
            }
            // Sharing is confined to this loaded snapshot. Deep immutability keeps
            // one child's callers from altering another child's authority evidence.
            const shared = ordinary[0]!.facts.eventSource!.event;
            expect(ordinary[1]!.facts.eventSource!.event).toBe(shared);
            expect(Object.isFrozen(shared)).toBe(true);
            expect(Object.isFrozen(shared.decisions)).toBe(true);
            expect(Object.isFrozen(shared.decisions[0])).toBe(true);
            expect(Object.isFrozen(shared.decisions[0]!.source.policy)).toBe(true);
            expect(ordinary[0]!.facts.localPolicies).toBeUndefined();
            expect(inspected[0]!.facts.localPolicies).toBeDefined();
            const withEvent = await loadPermissionSources([{resourceType: 'event', resourceId: eventId}, ...children], recipient, manager);
            if (withEvent[0]!.status !== 'complete' || withEvent[1]!.status !== 'complete') {
                throw new Error('Expected complete directly requested Event evidence');
            }
            expect(withEvent[0]!.facts).toBe(withEvent[1]!.facts.eventSource!.event);
            expect(withEvent[0]!.facts.localPolicies).toBeDefined();
            const request = {resource: children[0]!, recipient, context: 'ordinary' as const, pairs: [read],
                localPolicy: {kind: 'audience' as const, audience: 'everyone' as const}};
            expect(evaluatePermissionFacts(request, ordinary[0]!)).toEqual(evaluatePermissionFacts(request, inspected[0]!));
            expect(evaluatePermissionFacts(request, ordinary[0]!)).toMatchObject({status: 'complete',
                results: [{effectiveValue: 'allow', localSetting: {value: 'inherit'}}]});
        });
    });

    it.each(resourceIdentityStorage)('keeps complete case-aware source selection under $collation', async encoding => {
        await withAudienceResourceStorage(encoding, async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const recipient = {accountKind: 'fullAccount' as const, profileId: actor.id};
            const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: `abcdef${randomUUID().slice(6)}`};
            const headers: number[] = [];
            await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
                title: 'Physical candidate identity', owner: {id: owner.id}});
            try {
                // Uppercase and mixed-case physical policy keys force the complete
                // fallback on binary storage while CI storage can use its index.
                const everyone = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...resource,
                    resourceId: resource.resourceId.toUpperCase(), audience: 'everyone', policyData: inlinePolicyData('survey', [{...read, value: 'allow'}])});
                headers.push(everyone.id);
                const inactive = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...resource,
                    resourceId: `AbCdEf${resource.resourceId.slice(6)}`, audience: 'guest', policyData: inlinePolicyData('survey', [{...read, value: 'deny'}])});
                headers.push(inactive.id);
                const request = {resource, recipient, context: 'ordinary' as const, pairs: [read]};
                const selection = {resourceType: 'survey' as const, recipient, context: 'ordinary' as const, requiredPairs: [read]};
                const scope: PermissionQueryScope = query => query
                    .where(`${query.alias}.id = :selectedRootId`, {selectedRootId: resource.resourceId});
                expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
                expect(await withPermissionQuery(selection, scope, query => query.getCount())).toEqual({status: 'complete', value: 1});

                // An inactive policy still carries relevant malformed evidence
                // when the actual CI column admits it as a physical candidate.
                await AppDataSource.getRepository(PermissionAudiencePolicy).update(inactive.id,
                    {resourceId: `á${resource.resourceId.slice(1)}`});
                const direct = await evaluatePermissions(request);
                const relational = await withPermissionQuery(selection, scope, query => query.getCount());
                if (encoding.aliases) {
                    expect(direct).toEqual({status: 'failed', reason: 'incomplete'});
                    expect(relational).toEqual({status: 'failed', reason: 'incomplete'});
                } else {
                    expect(direct).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
                    expect(relational).toEqual({status: 'complete', value: 1});
                }
            } finally {
                if (headers.length) await AppDataSource.getRepository(PermissionAudiencePolicy).delete(headers);
                await getRootRepository(AppDataSource.manager, 'survey').delete(resource.resourceId);
            }
        });
    });

    it.each(['without cells', 'with an Allow cell'] as const)('refuses an empty physical Group ID %s before owner authority', async scope => {
        await withGroupTextIds(async () => {
            const owner = await persistIntegrationProfile();
            const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: randomUUID()};
            const recipient = {accountKind: 'fullAccount' as const, profileId: owner.id};
            await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
                title: 'Empty physical group source', owner: {id: owner.id}});
            try {
                // Retained text can represent this malformed owner and real member
                // FK. Its emptiness must not disappear behind owner Allow.
                await AppDataSource.getRepository(PermissionGroup).insert({...resource, id: '', name: 'Empty retained identity',
                    policyData: inlinePolicyData('survey', scope === 'with an Allow cell' ? [{...read, value: 'allow'}] : [])});
                await AppDataSource.getRepository(PermissionGroupMember).insert({groupId: '', profileId: owner.id});
                const direct = await evaluatePermissions({resource, recipient, context: 'ordinary', pairs: [read]});
                const relational = await withPermissionQuery({resourceType: 'survey', recipient, context: 'ordinary', requiredPairs: [read]},
                    query => query.where(`${query.alias}.id = :selectedId`, {selectedId: resource.resourceId}), query => query.getCount());
                expect.soft(direct).toEqual({status: 'failed', reason: 'incomplete'});
                expect.soft(relational).toEqual({status: 'failed', reason: 'incomplete'});
            } finally {
                await AppDataSource.getRepository(PermissionGroup).delete({id: ''});
                await getRootRepository(AppDataSource.manager, 'survey').delete(resource.resourceId);
            }
        });
    });

    it.each(['opaque:retained-group', ' '])('retains nonempty opaque Group identity %j', async groupId => {
        await withGroupTextIds(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: randomUUID()};
            const recipient = {accountKind: 'fullAccount' as const, profileId: actor.id};
            await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
                title: 'Nonempty retained group identity', owner: {id: owner.id}});
            try {
                // The correction rejects emptiness only. It must not trim or
                // invent a new UUID grammar for previously supported opaque IDs.
                await AppDataSource.getRepository(PermissionGroup).insert({...resource, id: groupId, name: 'Retained opaque identity',
                    policyData: inlinePolicyData('survey', [{...read, value: 'allow'}])});
                await AppDataSource.getRepository(PermissionGroupMember).insert({groupId, profileId: actor.id});
                expect(await evaluatePermissions({resource, recipient, context: 'ordinary', pairs: [read]}))
                    .toMatchObject({status: 'complete', results: [{effectiveValue: 'allow', protectedOwner: false,
                        winners: [{policy: {kind: 'group', groupId}}]}]});
                expect(await withPermissionQuery({resourceType: 'survey', recipient, context: 'ordinary', requiredPairs: [read]},
                    query => query.where(`${query.alias}.id = :selectedId`, {selectedId: resource.resourceId}), query => query.getCount()))
                    .toEqual({status: 'complete', value: 1});
            } finally {
                await AppDataSource.getRepository(PermissionGroup).delete({id: groupId});
                await getRootRepository(AppDataSource.manager, 'survey').delete(resource.resourceId);
            }
        });
    });

    it('keeps opaque Group case companions distinct through membership, local settings and effective Deny ties', async () => {
        await withGroupTextIds(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: randomUUID()};
            const recipient = {accountKind: 'fullAccount' as const, profileId: actor.id};
            const upper = 'opaque:Case';
            const lower = 'opaque:case';
            await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
                title: 'Distinct opaque group subjects', owner: {id: owner.id}});
            try {
                await AppDataSource.getRepository(PermissionGroup).insert([
                    {...resource, id: upper, name: 'Upper opaque source', policyData: inlinePolicyData('survey', [{...read, value: 'allow'}])},
                    {...resource, id: lower, name: 'Lower opaque source', policyData: inlinePolicyData('survey', [{...read, value: 'allow'}])},
                ]);
                await AppDataSource.getRepository(PermissionGroupMember).insert([
                    {groupId: upper, profileId: actor.id}, {groupId: lower, profileId: actor.id},
                ]);
                const request = {resource, recipient, context: 'access' as const, pairs: [read],
                    localPolicy: {kind: 'group' as const, groupId: upper}};
                const selection = {resourceType: 'survey' as const, recipient, context: 'ordinary' as const, requiredPairs: [read]};
                const scope: PermissionQueryScope = query => query.where(`${query.alias}.id = :selectedId`, {selectedId: resource.resourceId});
                expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow',
                    localSetting: {policy: {groupId: upper}, value: 'allow'}, winners: expect.arrayContaining([
                        expect.objectContaining({policy: {kind: 'group', groupId: upper}}),
                        expect.objectContaining({policy: {kind: 'group', groupId: lower}}),
                    ])}]});
                expect(await withPermissionQuery(selection, scope, query => query.getCount())).toEqual({status: 'complete', value: 1});

                // Only UUID-shaped identities have case equivalence. One opaque
                // subject's Deny remains independent of the other's local Allow.
                await withLockedPermissionWrite(resource, [], manager => writePermissionGroupDecisions(manager, resource,
                    lower, [{...read, value: 'deny'}]));
                expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'unavailable',
                    localSetting: {policy: {groupId: upper}, value: 'allow'}, winners: [{policy: {kind: 'group', groupId: lower}}]}]});
                expect(await evaluatePermissions({...request, localPolicy: {kind: 'group', groupId: lower}}))
                    .toMatchObject({status: 'complete', results: [{localSetting: {policy: {groupId: lower}, value: 'deny'}}]});
                expect(await withPermissionQuery(selection, scope, query => query.getCount())).toEqual({status: 'complete', value: 0});
            } finally {
                await AppDataSource.getRepository(PermissionGroup).delete([upper, lower]);
                await getRootRepository(AppDataSource.manager, 'survey').delete(resource.resourceId);
            }
        });
    });

    it('refuses a CI-expanded opaque Group membership FK without changing case identity', async () => {
        await withGroupTextIds(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: randomUUID()};
            const recipient = {accountKind: 'fullAccount' as const, profileId: actor.id};
            const parentId = 'opaque:Case';
            const aliasId = 'opaque:case';
            await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
                title: 'Exact opaque Group reference', owner: {id: owner.id}});
            try {
                await AppDataSource.getRepository(PermissionGroup).insert({...resource, id: parentId, name: 'Real opaque owner',
                    policyData: inlinePolicyData('survey', [{...read, value: 'allow'}])});
                await AppDataSource.getRepository(PermissionGroupMember).insert({groupId: aliasId,
                    profileId: actor.id});
                const request = {resource, recipient, context: 'ordinary' as const, pairs: [read]};
                const selection = {resourceType: 'survey' as const, recipient, context: 'ordinary' as const, requiredPairs: [read]};
                const scope: PermissionQueryScope = query => query.where(`${query.alias}.id = :selectedId`, {selectedId: resource.resourceId});
                // The physical CI FK accepts this reference. Logical opaque
                // identity must remain exact instead of borrowing its case peer.
                expect(await evaluatePermissions(request)).toEqual({status: 'failed', reason: 'incomplete'});
                expect(await withPermissionQuery(selection, scope, query => query.getCount())).toEqual({status: 'failed', reason: 'incomplete'});
                await AppDataSource.getRepository(PermissionGroupMember)
                    .update({groupId: aliasId, profileId: actor.id}, {groupId: parentId});
                expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow',
                    winners: [{policy: {kind: 'group', groupId: parentId}}]}]});
                expect(await withPermissionQuery(selection, scope, query => query.getCount())).toEqual({status: 'complete', value: 1});
            } finally {
                await AppDataSource.getRepository(PermissionGroup).delete({id: parentId});
                await getRootRepository(AppDataSource.manager, 'survey').delete(resource.resourceId);
            }
        }, 'utf8mb4_general_ci');
    });

    it('checks each ai_cs membership FK against its actual parent even when another selected UUID matches its raw text', async context => {
        const collation = await findGroupAiCsCollation();
        if (!collation) context.skip('This server has no supported accent-insensitive, case-sensitive fixture collation');
        await withGroupTextIds(async runner => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: randomUUID()};
            const recipient = {accountKind: 'fullAccount' as const, profileId: actor.id};
            const canonical = `abcdef${randomUUID().slice(6)}`;
            const uuidParent = canonical.toUpperCase();
            const opaqueParent = `á${canonical.slice(1)}`;
            const selection = {resourceType: 'survey' as const, recipient, context: 'ordinary' as const, requiredPairs: [read]};
            const scope: PermissionQueryScope = query => query.where(`${query.alias}.id = :selectedId`, {selectedId: resource.resourceId});
            await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
                title: 'Actual physical Group child witness', owner: {id: owner.id}});
            try {
                await AppDataSource.getRepository(PermissionGroup).insert([
                    {...resource, id: uuidParent, name: 'Selected UUID parent', policyData: inlinePolicyData('survey', [{...read, value: 'allow'}])},
                    {...resource, id: opaqueParent, name: 'Selected opaque parent', policyData: inlinePolicyData('survey', [{...read, value: 'deny'}])},
                ]);
                await AppDataSource.getRepository(PermissionGroupMember).insert([
                    {groupId: uuidParent, profileId: actor.id}, {groupId: canonical, profileId: actor.id},
                ]);
                // The raw lowercase UUID passes a global selected-ID set, but its
                // real ai_cs FK points to the opaque accent parent, not the UUID owner.
                // The retired decision-child equivalent is retained in migration preflight.
                expect(await runner.query(`SELECT member.group_id AS childId, parent.id AS parentId
                    FROM permission_group_members member JOIN permission_groups parent ON parent.id = member.group_id
                    WHERE BINARY member.group_id = BINARY ? AND member.profile_id = ?`, [canonical, actor.id]))
                    .toEqual([{childId: canonical, parentId: opaqueParent}]);
                await expect(readPermissionInputs([resource], actor.id)).rejects.toMatchObject({name: 'PermissionStorageScopeError'});
                await expect.soft(readPermissionAccess([resource])).rejects.toMatchObject({name: 'PermissionStorageScopeError'});
                await expect.soft(AppDataSource.transaction(manager => readCurrentPermissionAccess(manager, resource)))
                    .rejects.toMatchObject({name: 'PermissionStorageScopeError'});
                await expect.soft(AppDataSource.transaction(manager => readCurrentPermissionInputs(manager, resource, actor.id)))
                    .rejects.toMatchObject({name: 'PermissionStorageScopeError'});
                expect(await evaluatePermissions({resource, recipient, context: 'ordinary', pairs: [read]}))
                    .toEqual({status: 'failed', reason: 'incomplete'});
                expect(await withPermissionQuery(selection, scope, query => query.getCount())).toEqual({status: 'failed', reason: 'incomplete'});
                await AppDataSource.getRepository(PermissionGroupMember).update({groupId: canonical, profileId: actor.id}, {groupId: opaqueParent});
                expect(await evaluatePermissions({resource, recipient, context: 'ordinary', pairs: [read]}))
                    .toMatchObject({status: 'complete', results: [{winningValue: 'deny'}]});
                expect(await withPermissionQuery(selection, scope, query => query.getCount())).toEqual({status: 'complete', value: 0});
            } finally {
                await AppDataSource.getRepository(PermissionGroup).delete([uuidParent, opaqueParent]);
                await getRootRepository(AppDataSource.manager, 'survey').delete(resource.resourceId);
            }
        }, collation);
    }, 30_000);

    it('checks full ai_cs Group rosters against their actual parent without inspecting unrelated recipient sources', async context => {
        const collation = await findGroupAiCsCollation();
        if (!collation) context.skip('This server has no supported accent-insensitive, case-sensitive fixture collation');
        await withGroupTextIds(async runner => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const outsider = await persistIntegrationProfile();
            const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: randomUUID()};
            const recipient = {accountKind: 'fullAccount' as const, profileId: actor.id};
            const canonical = `abcdef${randomUUID().slice(6)}`;
            const uuidParent = canonical.toUpperCase();
            const opaqueParent = `á${canonical.slice(1)}`;
            await getRootRepository(AppDataSource.manager, 'survey').insert({id: resource.resourceId,
                title: 'Actual full-roster Group parent witness', owner: {id: owner.id}});
            try {
                await AppDataSource.getRepository(PermissionGroup).insert([
                    {...resource, id: uuidParent, name: 'Selected UUID parent', policyData: inlinePolicyData('survey', [{...read, value: 'allow'}])},
                    {...resource, id: opaqueParent, name: 'Selected opaque parent', policyData: inlinePolicyData('survey')},
                ]);
                await AppDataSource.getRepository(PermissionGroupMember).insert([
                    {groupId: uuidParent, profileId: actor.id}, {groupId: opaqueParent, profileId: actor.id},
                    {groupId: canonical, profileId: outsider.id},
                ]);
                expect(await runner.query(`SELECT member.group_id AS childId, parent.id AS parentId
                    FROM permission_group_members member JOIN permission_groups parent ON parent.id = member.group_id
                    WHERE member.profile_id = ?`, [outsider.id])).toEqual([{childId: canonical, parentId: opaqueParent}]);
                // Ordinary recipient reads must not inspect another member's
                // malformed binding. The explicit full roster must inspect it.
                expect(await evaluatePermissions({resource, recipient, context: 'ordinary', pairs: [read]}))
                    .toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
                expect(await withPermissionQuery({resourceType: 'survey', recipient, context: 'ordinary', requiredPairs: [read]},
                    query => query.where(`${query.alias}.id = :selectedId`, {selectedId: resource.resourceId}), query => query.getCount()))
                    .toEqual({status: 'complete', value: 1});
                await expect.soft(readPermissionAccess([resource])).rejects.toMatchObject({name: 'PermissionStorageScopeError'});
                await expect.soft(AppDataSource.transaction(manager => readCurrentPermissionAccess(manager, resource)))
                    .rejects.toMatchObject({name: 'PermissionStorageScopeError'});
                expect(await evaluatePermissions({resource, recipient: {...recipient, profileId: outsider.id}, context: 'ordinary', pairs: [read]}))
                    .toEqual({status: 'failed', reason: 'incomplete'});
                await AppDataSource.getRepository(PermissionGroupMember).update({groupId: canonical, profileId: outsider.id}, {groupId: opaqueParent});
                for (const access of [(await readPermissionAccess([resource]))[0]!,
                    await AppDataSource.transaction(manager => readCurrentPermissionAccess(manager, resource))]) {
                    expect(access.groups.find(group => group.id === opaqueParent)!.memberProfileIds).toContain(outsider.id);
                    expect(access.groups.find(group => group.id === uuidParent)!.memberProfileIds).not.toContain(outsider.id);
                }
            } finally {
                await AppDataSource.getRepository(PermissionGroup).delete([uuidParent, opaqueParent]);
                await getRootRepository(AppDataSource.manager, 'survey').delete(resource.resourceId);
            }
        }, collation);
    }, 30_000);

    it.each(['same resource', 'different selected resources', 'empty groups', 'child and Event'] as const)('refuses competing binary group spellings at %s', async scope => {
        await withGroupTextIds(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const recipient = {accountKind: 'fullAccount' as const, profileId: actor.id};
            const linked = scope === 'child and Event';
            const first: PermissionResourceReference = {resourceType: linked ? 'packing' : 'survey', resourceId: randomUUID()};
            const second = linked ? {resourceType: 'event' as const, resourceId: randomUUID()}
                : scope !== 'different selected resources' ? first : {...first, resourceId: randomUUID()};
            const resources = linked || first === second ? [first] : [first, second];
            const storedResources = linked ? [first, second] : resources;
            const groupId = `abcdef${randomUUID().slice(6)}`;
            const companion = groupId.toUpperCase();
            if (linked) {
                await AppDataSource.getRepository(Event).insert({id: second.resourceId, title: 'Binary group source Event',
                    startDate: '2027-06-01', endDate: '2027-06-03', owner: {id: owner.id}});
                const child = {id: first.resourceId, title: 'Binary group source child', owner: {id: owner.id}, event: {id: second.resourceId}};
                await getRootRepository(AppDataSource.manager, 'packing').insert(child);
            } else await getRootRepository(AppDataSource.manager, 'survey').insert(resources.map(resource => ({id: resource.resourceId,
                title: 'Scoped binary group namespace', owner: {id: owner.id}})));
            try {
                await AppDataSource.getRepository(PermissionGroup).insert([
                    {...first, id: groupId, name: 'First physical group',
                        policyData: inlinePolicyData(first.resourceType, scope === 'empty groups' ? [] : [{...read, value: 'allow'}])},
                    {...second, id: companion, name: 'Competing physical group',
                        policyData: inlinePolicyData(second.resourceType, scope === 'empty groups' ? []
                            : [{...(scope === 'same resource' ? read : description), value: 'deny'}])},
                ]);
                await AppDataSource.getRepository(PermissionGroupMember).insert([
                    {groupId, profileId: actor.id}, {groupId: companion, profileId: actor.id},
                ]);
                const requests = resources.map(resource => ({resource, context: 'ordinary' as const, pairs: [read, description]}));
                const batch = await evaluatePermissionBatch({recipient, requests});
                const relational = await withPermissionQuery({resourceType: first.resourceType, recipient, context: 'ordinary', requiredPairs: [read]},
                    query => query.where(`${query.alias}.id IN (:...selectedIds)`, {selectedIds: resources.map(resource => resource.resourceId)}),
                    query => query.getCount());
                expect.soft(batch).toMatchObject({status: 'failed', reason: 'incomplete'});
                expect.soft(relational).toEqual({status: 'failed', reason: 'incomplete'});
                await expect(readPermissionAccess(storedResources)).rejects.toMatchObject({name: 'PermissionStorageScopeError'});
                if (!linked && resources.length === 1) {
                    await expect(AppDataSource.transaction(manager => readCurrentPermissionAccess(manager, first)))
                        .rejects.toMatchObject({name: 'PermissionStorageScopeError'});
                } else if (!linked) {
                    // A companion outside this actual resource selection cannot
                    // become a global blocker or leak cells into this single root.
                    const single = await evaluatePermissions({resource: first, recipient, context: 'ordinary', pairs: [read, description]});
                    expect(single).toMatchObject({status: 'complete', results: [
                        {effectiveValue: 'allow'}, {effectiveValue: 'unavailable'},
                    ]});
                    expect(await withPermissionQuery({resourceType: 'survey', recipient, context: 'ordinary', requiredPairs: [read]},
                        query => query.where(`${query.alias}.id = :selectedId`, {selectedId: first.resourceId}), query => query.getCount()))
                        .toEqual({status: 'complete', value: 1});
                }
                // These malformed groups are not this other recipient's source.
                // The actual owner still receives complete, independent authority.
                const unaffected = {accountKind: 'fullAccount' as const, profileId: owner.id};
                expect(await evaluatePermissionBatch({recipient: unaffected, requests})).toMatchObject({status: 'complete'});
                expect(await withPermissionQuery({resourceType: first.resourceType, recipient: unaffected, context: 'ordinary', requiredPairs: [read]},
                    query => query.where(`${query.alias}.id IN (:...selectedIds)`, {selectedIds: resources.map(resource => resource.resourceId)}),
                    query => query.getCount())).toEqual({status: 'complete', value: resources.length});
            } finally {
                // Delete both physical owners before restoring native UUID storage;
                // restoration must never select a survivor or rekey retained data.
                await AppDataSource.getRepository(PermissionGroup).delete([groupId, companion]);
                for (const resource of storedResources) await getRootRepository(AppDataSource.manager, resource.resourceType).delete(resource.resourceId);
            }
        });
    }, 30_000);
});
