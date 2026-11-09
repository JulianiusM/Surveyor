import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import type {PermissionStoredDecision, PermissionResourceReference, SessionLike} from '../../src/types/PermissionTypes';

import type {OverviewQuery} from '../../src/types/UserTypes';

import type {TestIdentifierRow} from '../../src/types/TestTypes';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {
    PermissionPersonalPolicy,
} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../../src/backend/modules/database/entities/permissions/PermissionGroupMember';
import {
    PermissionAudiencePolicy,
} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {
    EntityVisibilityPreference,
} from '../../src/backend/modules/database/entities/archive/EntityVisibilityPreference';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {readPermissionOverview, readPermissionOverviewViews} from '../../src/backend/modules/permissions/discovery';
import {readPermissionEventConnectionChoices, readPermissionEventPickerOptions} from '../../src/backend/modules/event/discovery';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {readPermissionPageEntry} from '../../src/backend/middleware/guestFlowFactory';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

const reading: PermissionStoredDecision = {capability: 'resource.read', responsibility: 'use', value: 'allow'};
const description: PermissionStoredDecision = {capability: 'description.read', responsibility: 'use', value: 'allow'};
const overviewPaginationCase = 'authorizes personal/group roots before pagination and prevents denied descriptions from influencing search';
let overviewPaginationContext: Awaited<ReturnType<typeof prepareOverviewPagination>> | undefined;

/** The actual actor owner is independently checked by the common source snapshot entry. */
function actor(profile: Profile): SessionLike {
    return {profile: {id: profile.id}, auth: {user: {id: profile.user!.id}}};
}

/** Navigation retains the existing source-owned page size and collection semantics. */
function navigation(overrides: Partial<OverviewQuery> = {}): OverviewQuery {
    return {collection: 'owner', region: 'main', q: '', type: 'all', page: 1, childPage: 1, ...overrides};
}

/** Real feature roots carry no synthetic normal grants; target fixture policies are explicit below. */
async function root(owner: Profile, title: string, type: PermissionResourceReference['resourceType'] = 'packing', eventId?: string,
    id: string = randomUUID()): Promise<PermissionResourceReference> {
    const entity = await getRootRepository(AppDataSource.manager, type).save({id, title, description: 'concealed-needle',
        owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03', ...(eventId ? {event: {id: eventId}} : {})});
    return {resourceType: type, resourceId: entity.id} satisfies PermissionResourceReference;
}

/** Physical fixtures retain the current canonical compiler and complete FK-backed personal source. */
async function personal(resource: PermissionResourceReference, profile: Profile, cells: readonly PermissionStoredDecision[]) {
    const repository = AppDataSource.getRepository(PermissionPersonalPolicy);
    const existing = await repository.findOneBy({...resource, profile: {id: profile.id}});
    return repository.save({...existing, ...resource, profile: {id: profile.id}, policyData: inlinePolicyData(resource.resourceType, cells)});
}

/** Direct group membership is discoverable even when its empty policy grants no ordinary Read. */
async function group(resource: PermissionResourceReference, profile: Profile, cells: readonly PermissionStoredDecision[]) {
    const policy = await AppDataSource.getRepository(PermissionGroup).save({...resource, name: 'Discovery group',
        policyData: inlinePolicyData(resource.resourceType, cells)});
    await AppDataSource.getRepository(PermissionGroupMember).save({groupId: policy.id, profileId: profile.id});
}

/** Build the complete mixed-policy predecessor separately from the timed discovery/search assertions. */
async function prepareOverviewPagination() {
    const owner = await persistIntegrationProfile();
    const reader = await persistIntegrationProfile();
    const denied = await root(owner, 'A denied personal card');
    const emptyGroup = await root(owner, 'A empty group card');
    await personal(denied, reader, [{...reading, value: 'deny'}, description]);
    await group(emptyGroup, reader, []);

    // Retain all twenty-five allowed roots and both actual personal/group source paths across the page boundary.
    const resources: PermissionResourceReference[] = [];
    for (let index = 0; index < 25; index++) {
        const resource = await root(owner, `Visible ${String(index).padStart(2, '0')}`);
        resources.push(resource);
        if (index === 24) await group(resource, reader, [reading]);
        else await personal(resource, reader, [reading]);
    }
    return {reader, resources};
}

describe('staged normalized overview discovery', () => {
    beforeAll(async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
    beforeEach(async ({task}) => {
        await drainIntegrationDatabaseFixtures();
        overviewPaginationContext = undefined;

        // Track preparation through hook failure, and keep the actual reader/search budget unchanged.
        if (task.name === overviewPaginationCase) {
            overviewPaginationContext = await withIntegrationDatabaseFixture(prepareOverviewPagination)();
        }
    });
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

    it('searches only authorized connection titles without ordinary Read or hidden description/calendar predicates', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const reader = await persistIntegrationProfile();
        const hidden = await root(owner, 'A denied connection', 'event');
        const allowed = await root(owner, 'B visible connection', 'event');
        const literal = await root(owner, 'C literal%_! connection', 'event');
        const uses: PermissionStoredDecision[] = [
            {capability: 'connections.read', responsibility: 'use', value: 'allow'},
            {capability: 'connections.manage', responsibility: 'use', value: 'allow'}];
        await personal(hidden, reader, [uses[0]!, {...uses[1]!, value: 'deny'}]);
        await personal(allowed, reader, uses);
        await personal(literal, reader, uses);
        const identity = actor(reader);
        expect(await readPermissionEventConnectionChoices(identity, '', 1)).toEqual([
            {resource: allowed, title: 'B visible connection', ownerName: owner.name, event: null}]);
        expect(await readPermissionEventConnectionChoices(identity, 'concealed-needle')).toEqual([]);
        expect(await readPermissionEventConnectionChoices(identity, 'visible')).toHaveLength(1);
        expect(await readPermissionEventConnectionChoices(identity, '%_!')).toEqual([
            {resource: literal, title: 'C literal%_! connection', ownerName: owner.name, event: null}]);
        expect(await readPermissionPageEntry(allowed, identity)).toMatchObject({entry: {kind: 'denied', status: 403}});
        await expect(readPermissionEventConnectionChoices({}, '')).rejects.toMatchObject({status: 401});

        // Actual selector output exposes only connection metadata; private filter predicates are unavailable.
        const options = await readPermissionEventPickerOptions({q: 'visible', selectedId: literal.resourceId.toUpperCase()}, identity);
        expect(contractValidator('EventPickerOptions')(options)).toBe(true);
        expect(options).toEqual({items: [{id: allowed.resourceId, title: 'B visible connection'}],
            selected: {id: literal.resourceId, title: 'C literal%_! connection'}, nextCursor: null, supportsDetailFilters: false});
        expect(() => readPermissionEventPickerOptions({from: '2027-06-01'}, identity))
            .toThrowError(expect.objectContaining({status: 400}));
        expect(() => readPermissionEventPickerOptions({archive: 'archived'}, identity))
            .toThrowError(expect.objectContaining({status: 400}));

        // One authorized lookahead distinguishes a full page from a terminal page without using hidden metadata.
        for (let index = 0; index < 24; index++) {
            const extra = await root(owner, `D paged ${String(index).padStart(2, '0')}`, 'event');
            await personal(extra, reader, uses);
        }
        const firstPage = await readPermissionEventPickerOptions({}, identity);
        expect(firstPage.items).toHaveLength(25);
        expect(firstPage.nextCursor).toEqual(expect.any(String));
        const lastPage = await readPermissionEventPickerOptions({cursor: firstPage.nextCursor}, identity);
        expect(lastPage.items.map(item => item.title)).toEqual(['D paged 23']);
        expect(lastPage.nextCursor).toBeNull();
        await expect(readPermissionEventPickerOptions({q: 'changed', cursor: firstPage.nextCursor}, identity)).rejects.toMatchObject({status: 400});
        await expect(readPermissionEventPickerOptions({cursor: firstPage.nextCursor}, actor(owner))).rejects.toMatchObject({status: 400});
    }));

    it(overviewPaginationCase, withIntegrationDatabaseFixture(async () => {
        if (!overviewPaginationContext) throw new Error('Overview pagination predecessor was not prepared');
        const {reader, resources} = overviewPaginationContext;
        const session = actor(reader);
        const [first] = await readPermissionOverview({session, queries: [navigation()]});
        expect(first).toMatchObject({collectionTotal: 25, regionTotal: 25, matchingTotal: 25, cardTotal: 25, pageSize: 24});
        expect(first.items.map(item => item.title)).toEqual(Array.from({length: 24}, (_, index) => `Visible ${String(index).padStart(2, '0')}`));
        expect(first.items.every(item => !Object.hasOwn(item, 'description'))).toBe(true);
        expect(Object.keys(first)).not.toEqual(expect.arrayContaining(['archiveSnapshot', 'contextEvents', 'visibility']));

        const [second] = await readPermissionOverview({session, queries: [navigation({page: 2})]});
        expect(second.items.map(item => item.id)).toEqual([resources[24]!.resourceId]);
        const [hiddenMatch] = await readPermissionOverview({session, queries: [navigation({q: 'concealed-needle'})]});
        expect(hiddenMatch).toMatchObject({collectionTotal: 25, matchingTotal: 0, cardTotal: 0, items: []});
        await personal(resources[0]!, reader, [reading, description]);
        const [allowedMatch] = await readPermissionOverview({session, queries: [navigation({q: 'concealed-needle'})]});
        expect(allowedMatch).toMatchObject({matchingTotal: 1, cardTotal: 1});
        expect(allowedMatch.items).toHaveLength(1);
        expect(allowedMatch.items[0]).toMatchObject({id: resources[0]!.resourceId, description: 'concealed-needle'});
    }));

    it('keeps an independently readable child when its parent is private and groups only independently readable eligible parents', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const reader = await persistIntegrationProfile();
        const requestedEventId = randomUUID().toUpperCase();
        const suppliedEvent = await root(owner, 'Private Event title', 'event', undefined, requestedEventId);

        // Native MariaDB UUIDs canonicalize; retained MySQL text IDs keep the inserted uppercase spelling.
        // Observe the physical key independently and require selected navigation to propagate that exact key.
        const storedEvent = await getRootRepository(AppDataSource.manager, 'event').createQueryBuilder('storedEvent')
            .select('storedEvent.id', 'id').where({id: suppliedEvent.resourceId}).getRawOne<TestIdentifierRow>();
        if (!storedEvent) throw new Error('Actual uppercase Event fixture missing');
        const event = {...suppliedEvent, resourceId: storedEvent.id};
        const first = await root(owner, 'Readable child one', 'packing', event.resourceId);
        const second = await root(owner, 'Readable child two', 'drivers', event.resourceId);
        await personal(first, reader, [reading]);
        await personal(second, reader, [reading]);
        await personal(event, reader, [{...reading, value: 'deny'}]);
        const session = actor(reader);
        const [privateParent] = await readPermissionOverview({session, queries: [navigation({eventId: event.resourceId})]});
        expect(privateParent).toMatchObject({collectionTotal: 2, cardTotal: 2});
        expect(privateParent.query.eventId).toBeUndefined();
        expect(privateParent.event).toBeUndefined();
        expect(privateParent.items.map(item => item.id).sort()).toEqual([first.resourceId, second.resourceId].sort());
        for (const item of privateParent.items) {
            expect(Object.hasOwn(item, 'eventId')).toBe(false);
            expect(Object.hasOwn(item, 'eventContext')).toBe(false);
        }
        expect(JSON.stringify(privateParent)).not.toContain(event.resourceId);
        expect(JSON.stringify(privateParent)).not.toContain('Private Event title');

        // The same admitted relation now reaches the actual renderer schema, without false management or
        // private inherited archive facts being inserted to satisfy a legacy mandatory field.
        const [ordinaryRegion] = await readPermissionOverviewViews({session, queries: [navigation()]});
        expect(contractValidator('OverviewRegion')(ordinaryRegion)).toBe(true);
        expect(ordinaryRegion.items.map(item => item.id).sort()).toEqual([first.resourceId, second.resourceId].sort());
        expect(ordinaryRegion.items.every(item => !Object.hasOwn(item, 'capabilities')
            && !Object.hasOwn(item, 'inheritedArchived') && !Object.hasOwn(item, 'archived'))).toBe(true);
        expect(JSON.stringify(ordinaryRegion)).not.toContain(event.resourceId);

        await personal(event, reader, [reading]);
        const [grouped] = await readPermissionOverview({session, queries: [navigation()]});
        expect(grouped).toMatchObject({collectionTotal: 3, matchingTotal: 3, cardTotal: 1});
        expect(grouped.items).toHaveLength(1);
        expect(grouped.items[0]).toMatchObject({id: event.resourceId, overview: {total: 2, matching: 2}});
        const [children] = await readPermissionOverview({session, queries: [navigation({eventId: requestedEventId})]});
        expect(children).toMatchObject({childTotal: 2, event: {id: event.resourceId}});
        expect(children.query.eventId).toBe(storedEvent.id);
        expect(children.items.every(item => item.eventContext?.title === 'Private Event title')).toBe(true);
        expect(children.items.every(item => !Object.hasOwn(item, 'description'))).toBe(true);
    }));

    it('keeps participation as eligibility and preserves private placement without promoting preferences to Read', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const reader = await persistIntegrationProfile();
        const event = await root(owner, 'Registered Event', 'event');
        await AppDataSource.getRepository(EventRegistration).save({event: {id: event.resourceId}, profile: {id: reader.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await AppDataSource.getRepository(EntityVisibilityPreference).save({entityType: 'event', entityId: event.resourceId,
            profile: {id: reader.id}, visibility: 'HIDDEN'});
        const session = actor(reader);
        const [denied] = await readPermissionOverview({session, queries: [navigation({collection: 'participant', region: 'hidden'})]});
        expect(denied).toMatchObject({collectionTotal: 0, hiddenTotal: 0, items: []});
        await AppDataSource.getRepository(PermissionAudiencePolicy).save({...event, audience: 'participant', policyData: inlinePolicyData('event', [reading])});
        const [main, hidden] = await readPermissionOverview({session, queries: [navigation({collection: 'participant'}),
            navigation({collection: 'participant', region: 'hidden'})]});
        expect(main).toMatchObject({collectionTotal: 1, hiddenTotal: 1, regionTotal: 0, items: []});
        expect(hidden.items).toMatchObject([{id: event.resourceId, visibility: 'hidden', overviewHidden: true}]);
        expect(hidden.items[0]).not.toHaveProperty('description');
    }));

    it('captures navigation/control and refuses incomplete selected sources instead of returning an empty result', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const reader = await persistIntegrationProfile();
        const event = await root(owner, 'Inherited Event', 'event');
        const packing = await root(owner, 'Inherited Packing', 'packing', event.resourceId);
        const policy = await personal(packing, reader, [reading]);
        const session = actor(reader);
        const query = navigation();
        const pending = readPermissionOverview({session, queries: [query]});
        query.q = 'no-result';
        query.page = 2;
        session.profile!.id = owner.id;
        session.auth!.user!.id = owner.user!.id;
        const [captured] = await pending;
        expect(captured.items.map(item => item.id)).toEqual([packing.resourceId]);
        expect(captured.query).toMatchObject({q: '', page: 1});
        await expect(readPermissionOverview({session: {profile: {id: reader.id}, auth: {user: {id: owner.user!.id}}}, queries: [navigation()]}))
            .rejects.toMatchObject({status: 403});
        await expect(readPermissionOverview({session: {}, queries: [navigation()]})).rejects.toMatchObject({status: 401});

        // Integrity must fail even when the locally allowed pair would otherwise win.
        await AppDataSource.getRepository(PermissionPersonalPolicy).update(policy.id, {policyData: {...policy.policyData, layout: 'invalid-fixture-layout'}});
        try {
            await expect(readPermissionOverview({session: actor(reader), queries: [navigation()]})).rejects.toMatchObject({status: 503});
        } finally {
            await AppDataSource.getRepository(PermissionPersonalPolicy).update(policy.id, {policyData: policy.policyData});
        }

        // A named Event source alone never adds a linked child to a nonparticipant's discovery candidates.
        await AppDataSource.getRepository(PermissionPersonalPolicy).delete(policy.id);
        await personal(event, reader, [reading]);
        await AppDataSource.getRepository(PermissionAcceptance).save({...packing, capability: reading.capability, responsibility: reading.responsibility});
        const [eventOnly] = await readPermissionOverview({session: actor(reader), queries: [navigation()]});
        expect(eventOnly.collectionTotal).toBe(1);
        expect(eventOnly.items.map(item => item.id)).toEqual([event.resourceId]);
        expect(eventOnly.items[0]!.overview?.total ?? 0).toBe(0);
    }));
});
