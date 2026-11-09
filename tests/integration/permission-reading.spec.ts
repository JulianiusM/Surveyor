import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import type {EntityManager} from 'typeorm';
import type {
    PermissionCell, PermissionHeaderTarget, PermissionStoredDecision, PermissionResourceReference,
    PermissionReadContext, SessionLike,
} from '../../src/types/PermissionTypes';

import type {TestIdentifierRow, TestTitledIdentifierRow} from '../../src/types/TestTypes';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {Guest} from '../../src/backend/modules/database/entities/user/Guest';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {SurveyCombination} from '../../src/backend/modules/database/entities/surveys/SurveyCombination';
import {SurveyResponse} from '../../src/backend/modules/database/entities/surveys/SurveyResponse';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {
    PermissionAudiencePolicy,
} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {getPackingSnapshotRoot} from '../../src/backend/modules/database/services/PackingService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/EntityAdminService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/policies';
import {checkPermissions} from '../../src/backend/modules/permissions/evaluator';
import {
    permissionReadAllows, readPermissionHeaderPath, withPermissionEventAttachmentRead, withPermissionResourceRead,
} from '../../src/backend/modules/permissions/reading';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {readPermissionPageEntry} from '../../src/backend/middleware/guestFlowFactory';
import {readPermissionSurveyContent, readPermissionSurveyView} from '../../src/backend/modules/survey/reading';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

const reading: PermissionStoredDecision = {capability: 'resource.read', responsibility: 'use', value: 'allow'};
const description: PermissionStoredDecision = {capability: 'description.read', responsibility: 'use', value: 'allow'};

/** Exact admitted identity scalars let capture tests mutate their own objects without changing ORM fixtures. */
function actor(profile: Profile): SessionLike {
    return {profile: {id: profile.id}, auth: {user: {id: profile.user!.id}}};
}

/** A real source root has no fabricated permissions or default conversion. */
async function root(ownerId: string, type: PermissionResourceReference['resourceType'] = 'packing', eventId?: string) {
    const entity = await getRootRepository(AppDataSource.manager, type).save({id: randomUUID(), owner: {id: ownerId},
        title: `Protected ${type}`, description: 'Private source description', startDate: '2027-06-01', endDate: '2027-06-03',
        ...(eventId ? {event: {id: eventId}} : {})});
    return {resourceType: type, resourceId: entity.id} satisfies PermissionResourceReference;
}

/** Fixture policy state uses actual normalized locks and canonical/compiled writer adoption. */
async function write(resource: PermissionResourceReference, target: PermissionHeaderTarget, changes: readonly PermissionCell[]) {
    await withLockedPermissionWrite(resource, target.kind === 'personal' ? [target.profileId] : [],
        manager => writePermissionDecisions(manager, resource, target, changes));
}

/** This actual source loader is reached only after admission, on the exact held source manager. */
async function sourceTitle(manager: EntityManager, context: PermissionReadContext): Promise<string> {
    expect(manager.queryRunner?.isTransactionActive).toBe(true);
    const row = await getRootRepository(manager, context.resource.resourceType).createQueryBuilder('loaded')
        .select('loaded.id', 'id').addSelect('loaded.title', 'title')
        .where({id: context.resource.resourceId}).getRawOne<TestTitledIdentifierRow>();
    if (!row) throw new Error('Admitted fixture source disappeared');
    return row.title;
}

describe('normalized ordinary resource reading foundation', () => {
    beforeAll(async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
    beforeEach(drainIntegrationDatabaseFixtures);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

    it('requires current Read for actual Event header paths, separately from edit authority and missing bytes', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const editor = await persistIntegrationProfile();
        const event = await root(owner.id, 'event');
        const request = {resource: event, session: actor(editor)};
        await getRootRepository(AppDataSource.manager, 'event').update(event.resourceId, {headerImg: 'private-event-header.png'});
        await write(event, {kind: 'personal', profileId: editor.id}, [
            {capability: 'resource.header.edit', responsibility: 'use', value: 'allow'}]);
        await expect(readPermissionHeaderPath(request)).rejects.toMatchObject({status: 403});
        await write(event, {kind: 'audience', audience: 'everyone'}, [reading]);
        expect(await readPermissionHeaderPath({resource: event, session: {}})).toBe('private-event-header.png');
        await write(event, {kind: 'personal', profileId: editor.id}, [{...reading, value: 'deny'}]);
        await expect(readPermissionHeaderPath(request)).rejects.toMatchObject({status: 403});
        await getRootRepository(AppDataSource.manager, 'event').update(event.resourceId, {headerImg: null});
        await expect(readPermissionHeaderPath({resource: event, session: {}})).rejects.toMatchObject({status: 404});
    }));

    it('uses current ordinary Read for shared page entry without a standalone Profile or registration shortcut', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const visitor = await persistIntegrationProfile();
        const event = await root(owner.id, 'event');
        const plan = await root(owner.id, 'activity', event.resourceId);
        const standalone = await root(owner.id, 'packing');
        await AppDataSource.getRepository(EventRegistration).save({event: {id: event.resourceId}, profile: {id: visitor.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        for (const resource of [standalone, plan]) {
            expect(await readPermissionPageEntry(resource, actor(visitor))).toEqual({entry: {
                kind: 'denied', status: 403, messageKey: 'api:errors.FORBIDDEN'}, guest: null});
        }
        await write(standalone, {kind: 'audience', audience: 'everyone'}, [reading]);
        expect(await readPermissionPageEntry(standalone, {})).toEqual({entry: {kind: 'render'}, guest: null});
        expect(await readPermissionPageEntry({...standalone, resourceId: randomUUID()}, {})).toEqual({entry: {
            kind: 'denied', status: 404, messageKey: 'packing.notFound'}, guest: null});
    }));

    it('gates actual source callbacks on Read and captures the resource and controller before waiting', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const outsider = await persistIntegrationProfile();
        const resource = await root(owner.id, 'survey');
        const other = await root(outsider.id, 'survey');
        let calls = 0;
        await expect(withPermissionResourceRead({resource, session: actor(outsider)}, async manager => {
            calls++;
            return manager.queryRunner?.isTransactionActive;
        })).rejects.toMatchObject({status: 403});
        expect(calls).toBe(0);

        const request = {resource: {...resource}, session: actor(owner)};
        const pending = withPermissionResourceRead(request, async (manager, context) => {
            expect(Object.keys(context).sort()).toEqual(['allowedPairs', 'recipient', 'resource']);
            expect(permissionReadAllows(context, reading)).toBe(true);
            expect(Object.isFrozen(context.allowedPairs)).toBe(true);
            expect(context.recipient.profileId).toBe(owner.id);
            return sourceTitle(manager, context);
        });
        request.resource.resourceId = other.resourceId;
        request.session.profile!.id = outsider.id;
        request.session.auth!.user!.id = outsider.user!.id;
        expect(await pending).toBe('Protected survey');

        const combination = await AppDataSource.getRepository(SurveyCombination).save({entity: {id: resource.resourceId},
            title: 'Last Monday', weekday: 'MON', nthWeek: 'LAST'});
        await AppDataSource.getRepository(SurveyResponse).save({entity: {id: resource.resourceId}, item: {id: combination.id},
            profile: {id: outsider.id}, answer: 'maybe'});

        // Actual response participation is no ordinary-entry shortcut, and structural Read invents no ballot output.
        await expect(readPermissionSurveyContent(resource.resourceId, actor(outsider))).rejects.toMatchObject({status: 403});
        await write(resource, {kind: 'audience', audience: 'everyone'}, [reading]);
        const structure = await readPermissionSurveyContent(resource.resourceId, {});
        expect(structure).toEqual({resource, title: 'Protected survey',
            combinations: [{id: combination.id, weekday: 'MON', nthWeek: 'LAST'}]});
        expect(Object.hasOwn(structure, 'responses')).toBe(false);
        expect(Object.hasOwn(structure, 'ownAnswers')).toBe(false);
        expect(JSON.stringify(structure)).not.toContain(outsider.id);
        const ordinaryView = await readPermissionSurveyView(resource.resourceId, {});
        expect(contractValidator('SurveyView')(ordinaryView)).toBe(true);
        expect(ordinaryView.combinations).toEqual([{id: String(combination.id), weekday: 'MON', nthWeek: 'LAST'}]);
        for (const field of ['description', 'responses', 'ownAnswers', 'profileName', 'capabilities']) {
            expect(Object.hasOwn(ordinaryView, field)).toBe(false);
        }
        expect(JSON.stringify(ordinaryView)).not.toContain(outsider.id);
        expect((await readPermissionSurveyContent(resource.resourceId, actor(owner))).description).toBe('Private source description');
    }));

    it('reads linked content for a real registrant or same-pair named recipient while keeping the broad nonregistrant out', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const outsider = await persistIntegrationProfile();
        const named = await persistIntegrationProfile();
        const guest = await AppDataSource.getRepository(Guest).save({id: randomUUID(), username: 'P5 registered guest', token: randomUUID()});
        const registrant = await AppDataSource.getRepository(Profile).save({id: randomUUID(), name: 'Registered guest', guest});
        const event = await root(owner.id, 'event');
        const plan = await root(owner.id, 'activity', event.resourceId);
        await write(event, {kind: 'audience', audience: 'profile'}, [reading]);
        await AppDataSource.getRepository(PermissionAcceptance).save({...plan, capability: reading.capability, responsibility: reading.responsibility});
        await AppDataSource.getRepository(EventRegistration).save({event: {id: event.resourceId}, profile: {id: registrant.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        expect(await withPermissionResourceRead({resource: plan, session: {profile: {id: registrant.id}, auth: {guest}}}, sourceTitle))
            .toBe('Protected activity');
        await expect(withPermissionResourceRead({resource: plan, session: actor(outsider)}, sourceTitle)).rejects.toMatchObject({status: 403});
        await write(event, {kind: 'personal', profileId: named.id}, [description]);
        await expect(withPermissionResourceRead({resource: plan, session: actor(named)}, sourceTitle)).rejects.toMatchObject({status: 403});
        await write(event, {kind: 'personal', profileId: named.id}, [reading]);
        expect(await withPermissionResourceRead({resource: plan, session: actor(named)}, sourceTitle)).toBe('Protected activity');

        // A readable child does not need ordinary parent Read. The named local source remains independent.
        await write(plan, {kind: 'personal', profileId: outsider.id}, [reading]);
        await write(event, {kind: 'personal', profileId: outsider.id}, [{...reading, value: 'deny'}]);
        expect(await withPermissionResourceRead({resource: plan, session: actor(outsider)}, sourceTitle)).toBe('Protected activity');
    }));

    it('retains the actual stored UUID spelling for downstream prepared source readers', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const suppliedId = `ABCDEF${randomUUID().slice(6).toUpperCase()}`;
        await getRootRepository(AppDataSource.manager, 'packing').save({id: suppliedId, owner: {id: owner.id}, title: 'Physical source key'});
        const actual = await getRootRepository(AppDataSource.manager, 'packing').createQueryBuilder('physical')
            .select('physical.id', 'id').where({id: suppliedId}).getRawOne<TestIdentifierRow>();
        expect(actual).toBeDefined();
        const title = await withPermissionResourceRead({resource: {resourceType: 'packing', resourceId: suppliedId.toLowerCase()},
            session: actor(owner)}, async (manager, context) => {

            // Native MariaDB UUID storage canonicalizes case; retained MySQL text keeps the uppercase spelling.
            // Exact equality to independently read storage proves propagation without altering any schema.
            expect(context.resource.resourceId).toBe(actual!.id);
            const source = await getPackingSnapshotRoot(manager, context.resource.resourceId);
            expect(source?.id).toBe(actual!.id);
            return source?.title;
        });
        expect(title).toBe('Physical source key');
    }));

    it('admits anonymous Everyone Read but rejects partial and foreign control instead of borrowing that audience', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const other = await persistIntegrationProfile();
        const resource = await root(owner.id);
        await expect(withPermissionResourceRead({resource, session: {}}, sourceTitle)).rejects.toMatchObject({status: 403});
        await write(resource, {kind: 'audience', audience: 'everyone'}, [reading]);
        expect(await withPermissionResourceRead({resource, session: {}}, sourceTitle)).toBe('Protected packing');
        await expect(withPermissionResourceRead({resource, session: {profile: {id: owner.id}}}, sourceTitle)).rejects.toMatchObject({status: 401});
        await expect(withPermissionResourceRead({resource, session: {profile: {id: owner.id}, auth: {user: other.user!}}}, sourceTitle))
            .rejects.toMatchObject({status: 403});
    }));

    it('requires Event Read, ordinary card display and actual child Read independently without registration', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const event = await root(owner.id, 'event');
        const child = await root(owner.id, 'packing', event.resourceId);
        const elsewhere = await root(owner.id, 'event');
        const request = {resource: event, session: actor(viewer)};
        const target = {kind: 'personal' as const, profileId: viewer.id};
        const display: PermissionCell = {capability: 'event.attachments.read', responsibility: 'use', value: 'allow'};
        let calls = 0;

        /** Real source content is loaded only after all three independently checked gates. */
        async function attachmentTitle(manager: EntityManager, context: PermissionReadContext): Promise<string> {
            calls++;
            expect(context.resource).toEqual(child);
            return sourceTitle(manager, context);
        }
        await write(event, target, [reading]);
        await write(child, target, [reading]);
        await expect(withPermissionEventAttachmentRead(request, child, attachmentTitle)).rejects.toMatchObject({status: 403});
        expect(calls).toBe(0);
        await write(event, target, [display, {...reading, value: 'deny'}]);
        await expect(withPermissionEventAttachmentRead(request, child, attachmentTitle)).rejects.toMatchObject({status: 403});
        expect(calls).toBe(0);
        await write(event, target, [reading]);
        await write(child, target, [{...reading, value: 'deny'}]);
        await expect(withPermissionEventAttachmentRead(request, child, attachmentTitle)).rejects.toMatchObject({status: 403});
        expect(calls).toBe(0);
        await write(child, target, [reading]);
        expect(await withPermissionEventAttachmentRead(request, child, attachmentTitle)).toBe('Protected packing');
        expect(calls).toBe(1);
        await write(elsewhere, target, [reading, display]);
        await expect(withPermissionEventAttachmentRead({resource: elsewhere, session: actor(viewer)}, child, attachmentTitle))
            .rejects.toMatchObject({status: 404});
        expect(calls).toBe(1);
        expect(await AppDataSource.getRepository(EventRegistration).countBy({event: {id: event.resourceId}, profile: {id: viewer.id}})).toBe(0);
    }));

    it('keeps missing, denied and unavailable sources distinct and never loads output from an old ordinary cache', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const resource = await root(owner.id);
        let calls = 0;
        await expect(withPermissionResourceRead({resource: {...resource, resourceId: randomUUID()}, session: actor(owner)}, async () => {
            calls++;
        })).rejects.toMatchObject({status: 404});
        expect(calls).toBe(0);
        await write(resource, {kind: 'personal', profileId: viewer.id}, [reading]);
        expect(await checkPermissions({resource, recipient: {accountKind: 'fullAccount', profileId: viewer.id},
            context: 'ordinary', pairs: [reading]})).toEqual({status: 'complete', allowed: true});
        await write(resource, {kind: 'personal', profileId: viewer.id}, [{...reading, value: 'deny'}]);
        await expect(withPermissionResourceRead({resource, session: actor(viewer)}, sourceTitle)).rejects.toMatchObject({status: 403});

        const repository = AppDataSource.getRepository(PermissionAudiencePolicy);
        const data = inlinePolicyData(resource.resourceType, [reading]);
        const policy = await repository.save({...resource, audience: 'everyone', policyData: data});
        try {
            await repository.update(policy.id, {policyData: {...data, allow: Buffer.from([1]), deny: Buffer.from([1])}});
            await expect(withPermissionResourceRead({resource, session: actor(owner)}, async () => { calls++; }))
                .rejects.toMatchObject({status: 503});
            expect(calls).toBe(0);
        } finally {
            await repository.update(policy.id, {policyData: data});
        }
    }));
});
