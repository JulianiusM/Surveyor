import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import type {PermissionPair, PermissionResourceReference} from '../../src/types/PermissionPolicyTypes';
import type {PermissionEventReferenceRow} from '../../src/types/PermissionStorageTypes';
import type {SessionLike} from '../../src/types/PermissionTypes';
import type {ApiFieldComparisonContext} from '../../src/types/ApiTransportTypes';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {getRootEventColumn, getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/EntityAdminService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/policies';
import {evaluatePermissions} from '../../src/backend/modules/permissions/evaluator';
import {entityTag} from '../../src/backend/modules/api/transport';
import {changePermissionAssociation, readPermissionAssociation, readPermissionInheritance,
    replacePermissionInheritance} from '../../src/backend/modules/event/linkage';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture} from '../support/database';

const connectionUses: readonly PermissionPair[] = [
    {capability: 'connections.read', responsibility: 'use'},
    {capability: 'connections.manage', responsibility: 'use'},
];
const reading: PermissionPair = {capability: 'resource.read', responsibility: 'use'};
const description: PermissionPair = {capability: 'description.read', responsibility: 'use'};

function session(profile: Profile): SessionLike {
    return {profile, auth: {user: profile.user!}};
}

/** Real roots retain their actual owner and FK relationships; no legacy creation defaults fabricate rights. */
async function resource(type: PermissionResourceReference['resourceType'], ownerId: string, eventId?: string) {
    const row = await getRootRepository(AppDataSource.manager, type).save({id: randomUUID(), owner: {id: ownerId},
        title: `${type} confidential title`, description: 'Protected business content', startDate: '2027-06-01', endDate: '2027-06-03',
        ...(eventId ? {event: {id: eventId}} : {})});
    return {resourceType: type, resourceId: row.id} satisfies PermissionResourceReference;
}

/** Fixture policy writes use the same canonical/compiled writer and real source coordination. */
async function grant(ref: PermissionResourceReference, profileId: string, pairs: readonly PermissionPair[] = connectionUses) {
    await withLockedPermissionWrite(ref, [profileId], manager => writePermissionDecisions(manager, ref,
        {kind: 'personal', profileId}, pairs.map(pair => ({...pair, value: 'allow'}))));
}

async function eventReference(ref: PermissionResourceReference): Promise<string | null> {
    const column = getRootEventColumn(AppDataSource.manager, ref.resourceType);
    if (!column) return null;
    const row = await getRootRepository(AppDataSource.manager, ref.resourceType).createQueryBuilder('root')
        .select(`root.${column}`, 'eventId').where({id: ref.resourceId}).getRawOne<PermissionEventReferenceRow>();
    return row!.eventId;
}

describe('dormant guarded permission associations', () => {
    beforeAll(async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
    beforeEach(drainIntegrationDatabaseFixtures);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(async () => {
        await drainIntegrationDatabaseFixtures();
        await closeIntegrationDatabase();
    });

    it('requires independent child consent and rejects a self-authorizing optional selection atomically', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const helper = await persistIntegrationProfile();
        const event = await resource('event', helper.id);
        const child = await resource('packing', owner.id);
        const actor = session(helper);

        // Event ownership supplies no protected child ownership or independent child consent.
        await expect(changePermissionAssociation(child,
            {eventId: event.resourceId, expectedEventId: null}, actor)).rejects.toMatchObject({status: 403});
        expect(await eventReference(child)).toBeNull();
        await grant(child, helper.id);
        const baseline = await readPermissionAssociation(child, actor);
        // Newly accepted Event Read cannot supply its own current Use/Share qualification.
        await expect(changePermissionAssociation(child,
            {eventId: event.resourceId, expectedEventId: null, editToken: baseline.editToken, optionalPairs: [reading]}, actor))
            .rejects.toMatchObject({status: 403});
        expect(await eventReference(child)).toBeNull();
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(child)).toBe(0);
        expect(await changePermissionAssociation(child,
            {eventId: event.resourceId, expectedEventId: null, editToken: baseline.editToken}, actor))
            .toEqual({changed: true, eventId: event.resourceId});
        expect(await eventReference(child)).toBe(event.resourceId);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(child)).toBe(0);
    }));

    it('requires independent destination Event consent even for the protected child owner', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const eventOwner = await persistIntegrationProfile();
        const event = await resource('event', eventOwner.id);
        const child = await resource('drivers', owner.id);
        const actor = session(owner);
        const baseline = await readPermissionAssociation(child, actor);
        await expect(changePermissionAssociation(child,
            {eventId: event.resourceId, expectedEventId: null, editToken: baseline.editToken}, actor))
            .rejects.toMatchObject({status: 403});
        expect(await eventReference(child)).toBeNull();
        await grant(event, owner.id);
        await changePermissionAssociation(child,
            {eventId: event.resourceId, expectedEventId: null, editToken: baseline.editToken}, actor);
        expect(await eventReference(child)).toBe(event.resourceId);
    }));

    it('allows the deliberate broad connection exception to inspect and unlink but not replace or read content', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const helper = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const destination = await resource('event', helper.id);
        const child = await resource('activity', owner.id, event.resourceId);
        const actor = session(helper);
        await withLockedPermissionWrite(event, [], manager => writePermissionDecisions(manager, event,
            {kind: 'audience', audience: 'profile'}, connectionUses.map(pair => ({...pair, value: 'allow'}))));
        await withLockedPermissionWrite(child, [helper.id], manager => writePermissionDecisions(manager, child,
            {kind: 'personal', profileId: helper.id}, connectionUses.map(pair => ({...pair, value: 'deny'}))));
        await AppDataSource.getRepository(PermissionAcceptance).save({...child, ...reading});
        const baseline = await readPermissionAssociation(child, actor);
        expect(baseline.connection).toEqual({resource: child, title: 'activity confidential title', ownerName: owner.name,
            event: {id: event.resourceId, title: 'event confidential title'}});
        expect(baseline.connection).not.toHaveProperty('description');
        // Connection-only actors receive comparison evidence without a guessable
        // fingerprint of private optional choices, including common empty/singleton sets.
        const comparison = JSON.parse(Buffer.from(baseline.editToken.slice(6, -1), 'base64url').toString('utf8')) as ApiFieldComparisonContext;
        expect(comparison.fields.accepted).not.toBe(entityTag('field', []));
        expect(comparison.fields.accepted).not.toBe(entityTag('field', [reading]));
        expect(await evaluatePermissions({resource: child, recipient: {accountKind: 'fullAccount', profileId: helper.id},
            context: 'sourceInspection', pairs: [reading]})).toMatchObject({status: 'complete', results: [{effectiveValue: 'unavailable'}]});
        await expect(readPermissionInheritance(child, actor)).rejects.toMatchObject({status: 403});
        await expect(changePermissionAssociation(child,
            {eventId: destination.resourceId, expectedEventId: event.resourceId, editToken: baseline.editToken}, actor))
            .rejects.toMatchObject({status: 403});
        expect(await eventReference(child)).toBe(event.resourceId);
        await changePermissionAssociation(child,
            {eventId: null, expectedEventId: event.resourceId, editToken: baseline.editToken}, actor);
        expect(await eventReference(child)).toBeNull();
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(child)).toBe(0);
    }));

    it('rechecks the Event-side unlink relationship and never revives selections on A to B to A', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const first = await resource('event', owner.id);
        const second = await resource('event', owner.id);
        const child = await resource('packing', owner.id, first.resourceId);
        const actor = session(owner);
        await AppDataSource.getRepository(PermissionAcceptance).save({...child, ...reading});
        const original = await readPermissionAssociation(child, actor);
        await expect(changePermissionAssociation(child,
            {eventId: null, expectedEventId: second.resourceId, side: 'event', editToken: original.editToken}, actor))
            .rejects.toMatchObject({status: 409});
        expect(await eventReference(child)).toBe(first.resourceId);
        await changePermissionAssociation(child,
            {eventId: second.resourceId, expectedEventId: first.resourceId, editToken: original.editToken}, actor);
        const changed = await readPermissionAssociation(child, actor);
        await changePermissionAssociation(child,
            {eventId: first.resourceId, expectedEventId: second.resourceId, editToken: changed.editToken}, actor);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(child)).toBe(0);
        const current = await readPermissionAssociation(child, actor);
        await changePermissionAssociation(child,
            {eventId: null, expectedEventId: first.resourceId, side: 'event', editToken: current.editToken}, actor);
        expect(await eventReference(child)).toBeNull();
    }));

    it('uses per-pair authority for optional edits and preserves the whole save when any selection is unauthorized', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const helper = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const child = await resource('packing', owner.id, event.resourceId);
        const actor = session(helper);
        await grant(child, helper.id, [reading, {...reading, responsibility: 'share'}]);
        const baseline = await readPermissionInheritance(child, actor);
        const result = await replacePermissionInheritance(child, {optionalPairs: [reading], editToken: baseline.editToken}, actor);
        expect(result).toEqual({changed: true});
        expect(JSON.stringify({result, baseline})).not.toContain(event.resourceId);
        const fields = JSON.parse(Buffer.from(baseline.editToken.slice(6, -1), 'base64url').toString('utf8')) as ApiFieldComparisonContext;
        expect(fields.fields.association).not.toBe(entityTag('field', event.resourceId));
        const current = await readPermissionInheritance(child, actor);
        expect(current.optionalPairs).toEqual([reading]);
        // No connection Manage is required to edit a separately qualified source pair.
        await expect(readPermissionAssociation(child, actor)).rejects.toMatchObject({status: 403});
        await expect(replacePermissionInheritance(child,
            {optionalPairs: [description], editToken: current.editToken}, actor)).rejects.toMatchObject({status: 403});
        expect((await readPermissionInheritance(child, actor)).optionalPairs).toEqual([reading]);
        await expect(replacePermissionInheritance(child,
            {optionalPairs: [connectionUses[0]!], editToken: current.editToken}, actor)).rejects.toThrow('Mandatory connection Use');
    }));

    it('rejects unauthorized no-op source and optional-selection probes for linked and unlinked children', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const stranger = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const other = await resource('event', owner.id);
        const linked = await resource('packing', owner.id, event.resourceId);
        const standalone = await resource('packing', owner.id);
        const actor = session(stranger);
        for (const child of [linked, standalone]) {
            // Equal and unequal guesses must have the same admission result; no token is needed to expose
            // the former defect because an empty actual change set skipped every permission check.
            for (const eventId of [event.resourceId, other.resourceId, null]) {
                await expect(changePermissionAssociation(child, {eventId, expectedEventId: eventId}, actor))
                    .rejects.toMatchObject({status: 403});
            }
            await expect(replacePermissionInheritance(child, {optionalPairs: []}, actor)).rejects.toMatchObject({status: 403});
            await expect(replacePermissionInheritance(child, {optionalPairs: [reading]}, actor)).rejects.toMatchObject({status: 403});
        }
        await AppDataSource.getRepository(PermissionAcceptance).save({...linked, ...reading});
        // A matching nonempty selection must not become a second oracle for protected policy choices.
        await expect(replacePermissionInheritance(linked, {optionalPairs: [reading]}, actor)).rejects.toMatchObject({status: 403});
        await expect(changePermissionAssociation(linked,
            {eventId: event.resourceId, expectedEventId: event.resourceId, optionalPairs: [reading]}, actor)).rejects.toMatchObject({status: 403});
        expect(await eventReference(linked)).toBe(event.resourceId);
        expect(await eventReference(standalone)).toBeNull();
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(linked)).toBe(1);
    }));

    it('compares current whole selections and permits a changed then restored baseline without a revision counter', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const child = await resource('packing', owner.id, event.resourceId);
        const actor = session(owner);
        const original = await readPermissionInheritance(child, actor);
        await expect(replacePermissionInheritance(child, {optionalPairs: [reading]}, actor)).rejects.toMatchObject({status: 428});
        await replacePermissionInheritance(child, {optionalPairs: [reading], editToken: original.editToken}, actor);
        await expect(replacePermissionInheritance(child,
            {optionalPairs: [description], editToken: original.editToken}, actor)).rejects.toMatchObject({status: 412});
        expect((await readPermissionInheritance(child, actor)).optionalPairs).toEqual([reading]);
        const current = await readPermissionInheritance(child, actor);
        await replacePermissionInheritance(child, {optionalPairs: [], editToken: current.editToken}, actor);
        await replacePermissionInheritance(child, {optionalPairs: [description], editToken: original.editToken}, actor);
        expect((await readPermissionInheritance(child, actor)).optionalPairs).toEqual([description]);
    }));

    it('uses actual root relationship metadata instead of inventing Survey association support', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const child = await resource('survey', owner.id);
        const event = await resource('event', owner.id);
        const actor = session(owner);
        await expect(readPermissionAssociation(child, actor)).rejects.toMatchObject({status: 400});
        await expect(changePermissionAssociation(child,
            {eventId: event.resourceId, expectedEventId: null}, actor))
            .rejects.toMatchObject({status: 400});
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(child)).toBe(0);
    }));
});
