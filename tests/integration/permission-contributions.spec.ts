/**
 * Exercises the nonfinancial retained-own component over actual assignments, offers, roles and dietary rows.
 * Ordinary Deny does not erase saved responsibilities; independent information grants still protect
 * containing descriptions/shared text. Event narrowing supplies no parent disclosure or subject authority.
 * A physically valid cross-root assignment must refuse the whole component before returning instructions.
 * These fixtures create no notice, contribution-history table, finance calculation or live route switch.
 */

import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, describe, expect, it} from 'vitest';
import type {PermissionCell, PermissionResourceReference} from '../../src/types/server/PermissionTypes';
import type {NormalizedPermissionContributionRecordContract} from '../../src/types/shared/ApiSchemas';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';

import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {readPreparedPermissionOwnContributionPage, readPreparedPermissionOwnContributions} from '../../src/backend/controller/entity/access';
import {readPreparedEventParticipantContributions} from '../../src/backend/controller/event/event';
import {readOverview} from '../../src/backend/controller/overview';
import {readPreparedPermissionOwnInvoiceProof} from '../../src/backend/controller/event/finance';
import {rotateFrontendSessionContext} from '../../src/backend/modules/lib/identity/frontendSession';
import {persistSession} from '../../src/backend/modules/lib/identity/session';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {readPermissionOwnContributionComponent, readPermissionOwnContributions} from '../../src/backend/modules/permissions/delivery/contributions';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {DriversItem} from '../../src/backend/modules/database/entities/drivers/DriversItem';
import {DriversAssignment} from '../../src/backend/modules/database/entities/drivers/DriversAssignment';
import {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {ActivityAssignment} from '../../src/backend/modules/database/entities/activity/ActivityAssignment';
import {ActivityRole} from '../../src/backend/modules/database/entities/activity/ActivityRole';
import {ActivityAssignmentRole} from '../../src/backend/modules/database/entities/activity/ActivityAssignmentRole';
import {ActivityPlanTextField} from '../../src/backend/modules/database/entities/activity/ActivityPlanTextField';
import {EntityVisibilityPreference} from '../../src/backend/modules/database/entities/archive/EntityVisibilityPreference';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {EventRegistrationDietary} from '../../src/backend/modules/database/entities/event/EventRegistrationDietary';
import {EventInvoicePool} from '../../src/backend/modules/database/entities/event/EventInvoicePool';
import {EventInvoice} from '../../src/backend/modules/database/entities/event/EventInvoice';
import {EventInvoiceShare} from '../../src/backend/modules/database/entities/event/EventInvoiceShare';
import {EventPoolAssignment} from '../../src/backend/modules/database/entities/event/EventPoolAssignment';
import {EventPoolTakeover} from '../../src/backend/modules/database/entities/event/EventPoolTakeover';
import {EventInvoiceSurcharge} from '../../src/backend/modules/database/entities/event/EventInvoiceSurcharge';
import {deleteRegistration, withLockedRegistration} from '../../src/backend/modules/database/services/event/EventService';
import {readEventRegistrationFinanceReview} from '../../src/backend/modules/invoice/reading/contributions';
import {persistIntegrationPermissionSession, persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {observeQuery} from '../support/queryScheduling';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase, withIntegrationDatabaseFixture,
} from '../support/database';

let profiles: readonly Profile[];

/** Represent an actual seeded account/Profile pair; later source admission still verifies its current controller. */
function session(profile: Profile) {
    return {profile, auth: {user: profile.user!}};
}

/** Create a real containing root with private description and optional actual Event linkage for each source witness. */
async function root(type: PermissionResourceReference['resourceType'], owner: Profile, eventId?: string) {
    const id = randomUUID();
    const values = {id, title: `${type} retained source`, description: 'Private containing description', owner: {id: owner.id},
        ...(eventId ? {event: {id: eventId}} : {})};
    if (type === 'event') await AppDataSource.getRepository(Event).insert({...values, startDate: '2027-06-01', endDate: '2027-06-03'});
    else if (type === 'activity') await AppDataSource.getRepository(ActivityPlan).insert({...values, startDate: '2027-06-01', endDate: '2027-06-03'});
    else await getRootRepository(AppDataSource.manager, type).insert(values);
    return {resourceType: type, resourceId: id} satisfies PermissionResourceReference;
}

/** Apply explicit fixture policies through the real coordinated writer without replacing any permission result. */
async function grant(resource: PermissionResourceReference, subject: Profile, cells: readonly PermissionCell[]) {
    await withLockedPermissionWrite(resource, [subject.id], async manager => {
        await writePermissionDecisions(manager, resource, {kind: 'personal', profileId: subject.id}, cells);
    });
}

describe('nonfinancial retained-own permission component', () => {
    beforeAll(async () => {
        await withIntegrationDatabaseFixture(async () => {
            await initializeIntegrationDatabase();
            profiles = [await persistIntegrationProfile({name: 'Contribution owner'}),
                await persistIntegrationProfile({name: 'Contribution viewer'}), await persistIntegrationProfile({name: 'Hidden peer passenger'})];
        })();
    }, 300_000);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(async () => {
        await drainIntegrationDatabaseFixtures();
        await closeIntegrationDatabase();
    });

    it('pages actual Drivers places independently of their containing offers', withIntegrationDatabaseFixture(async function driverPages() {
        const [owner, viewer, peer] = profiles;
        const event = await root('event', owner!);
        const list = await root('drivers', owner!, event.resourceId);
        const repository = AppDataSource.getRepository(DriversItem);
        const rides = await repository.save([
            {id: randomUUID(), entity: {id: list.resourceId}, profile: {id: owner!.id}, title: 'Repeated saved place'},
            {id: randomUUID().toUpperCase(), entity: {id: list.resourceId}, profile: {id: viewer!.id}, title: 'Own empty offer'},
        ]);
        await AppDataSource.getRepository(DriversAssignment).insert([
            ...Array.from({length: 23}, () => ({entity: {id: list.resourceId}, item: {id: rides[0]!.id}, profile: {id: viewer!.id}})),
            {entity: {id: list.resourceId}, item: {id: rides[0]!.id}, profile: {id: peer!.id}},
        ]);

        // An owned offer and each saved place get one record, while the passenger sees no peer name.
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(viewer!));
        const query = {eventId: event.resourceId};
        const offers = await readPreparedPermissionOwnContributionPage(admission, query);
        expect(offers.records).toMatchObject([{content: {kind: 'drivers-offer', item: {itemTitle: 'Own empty offer'}, passengers: []}}]);
        const first = await readPreparedPermissionOwnContributionPage(admission, {...query, cursor: offers.nextCursor!});
        expect(first.records).toHaveLength(20);
        const second = await readPreparedPermissionOwnContributionPage(admission, {...query, cursor: first.nextCursor!});
        expect(second.records).toHaveLength(3);
        for (const {content} of [...first.records, ...second.records]) {
            expect(content).toMatchObject({kind: 'drivers-passenger', driver: owner!.name, item: {itemTitle: 'Repeated saved place'}});
            expect(JSON.stringify(content)).not.toContain(peer!.name);
        }

        // The grouped list begins with its offer and places together, then finishes that same list after the cursor.
        const groupedQuery = {...query, groupBy: 'entity', type: 'drivers'} as const;
        const grouped = await readPreparedPermissionOwnContributionPage(admission, groupedQuery);
        expect(grouped.groups).toEqual([{title: 'drivers retained source', type: 'drivers', count: 20}]);
        expect(grouped.records.map(row => row.content.kind)).toEqual(['drivers-offer', ...Array(19).fill('drivers-passenger')]);
        const continuation = await readPreparedPermissionOwnContributionPage(admission, {...groupedQuery, cursor: grouped.nextCursor!});
        expect(continuation.groups).toEqual([{title: 'drivers retained source', type: 'drivers', count: 4}]);
        expect(continuation.records.every(row => row.content.kind === 'drivers-passenger')).toBe(true);
        expect(continuation.nextCursor).toBeNull();
        expect(JSON.stringify(grouped.groups)).not.toContain(list.resourceId);
        await expect(readPreparedPermissionOwnContributionPage(admission, {...groupedQuery, q: 'event retained source'}))
            .resolves.toMatchObject({groups: [], records: [], nextCursor: null});

        // The same independently admitted Event placement applies to both source legs of this Drivers list.
        const readable = [{capability: 'resource.read', responsibility: 'use', value: 'allow'}] as const;
        await grant(list, viewer!, readable);
        await grant(event, viewer!, readable);
        const namedQuery = {...groupedQuery, groupBy: 'event', archived: 'exclude'} as const;
        const heading = [{title: 'event retained source', startDate: '2027-06-01', count: 1}];
        const named = await readPreparedPermissionOwnContributionPage(admission, namedQuery);
        expect(named.sections).toEqual(heading);
        expect(named.groups).toEqual(grouped.groups);
        expect(named.records.map(({content}) => content.kind)).toEqual(grouped.records.map(({content}) => content.kind));
        expect(named.nextCursor).toEqual(expect.any(String));
        const namedContinuation = await readPreparedPermissionOwnContributionPage(admission, {...namedQuery, cursor: named.nextCursor!});
        expect(namedContinuation.sections).toEqual(heading);
        expect(namedContinuation.groups).toEqual(continuation.groups);
        expect(namedContinuation.records.map(({content}) => content.kind)).toEqual(continuation.records.map(({content}) => content.kind));
        expect(namedContinuation.nextCursor).toBeNull();
    }));

    /** Traverse the same large Event while bounding the selected base source keys and keeping cursor scope private. */
    it('pages live own assignments inside one Event before loading their source graphs', withIntegrationDatabaseFixture(async function pagedOwnSources() {
        const [owner, viewer, peer] = profiles;
        const event = await root('event', owner!);
        const other = await root('event', owner!);
        const list = await root('packing', owner!, event.resourceId);
        const outside = await root('packing', owner!, other.resourceId);
        const items = await AppDataSource.getRepository(PackingItem).save(Array.from({length: 25}, (_, index) =>
            ({id: randomUUID(), entity: {id: index === 24 ? outside.resourceId : list.resourceId},
                title: `Own task ${index}${index < 20 ? ' search cohort' : ''}`})));
        await AppDataSource.getRepository(PackingAssignment).insert(items.map((item, index) => ({
            entity: {id: index === 24 ? outside.resourceId : list.resourceId}, item: {id: item.id}, profile: {id: viewer!.id},
        })));
        const request = await persistIntegrationPermissionSession(viewer!);
        const admission = captureApiSessionAdmission(request);
        const query = {eventId: event.resourceId};
        const sql: string[] = [];
        const observer = observeQuery(statement => { sql.push(statement); return false; });
        let first;
        let later;
        try {
            first = await readPreparedPermissionOwnContributionPage(admission, query);
            expect(first.records).toHaveLength(20);
            expect(first.nextCursor).toEqual(expect.any(String));
            later = await readPreparedPermissionOwnContributionPage(admission, {...query, cursor: first.nextCursor!});
        } finally { observer.stop(); }
        expect(later!.records).toHaveLength(4);
        expect(sql.filter(statement => /FROM .*packing_assignments.*source/iu.test(statement)))
            .toSatisfy((statements: string[]) => statements.length === 2 && statements.every(statement => /LIMIT 21/iu.test(statement)));
        expect([...first!.records, ...later!.records].map(row => row.content.kind === 'packing-assignment' ? row.content.item.itemTitle : null).sort())
            .toEqual(items.slice(0, 24).map(item => item.title).sort());
        expect([...first!.records, ...later!.records].every(row => row.context.mayOpen === false && !Object.hasOwn(row.context, 'resource'))).toBe(true);
        const searched = await readPreparedPermissionOwnContributionPage(admission, {...query, groupBy: 'entity', type: 'packing', q: 'OWN TASK 23'});
        expect(searched).toMatchObject({groups: [{title: 'packing retained source', type: 'packing', count: 1}],
            records: [{context: {ownerName: null, mayOpen: false}, content: {kind: 'packing-assignment', item: {itemTitle: 'Own task 23'}}}],
            nextCursor: null});
        await expect(readPreparedPermissionOwnContributionPage(admission, {...query, groupBy: 'entity', q: 'Private containing description'}))
            .resolves.toMatchObject({groups: [], records: [], nextCursor: null});
        const exactPage = await readPreparedPermissionOwnContributionPage(admission, {...query, groupBy: 'entity', q: 'search cohort'});
        expect(exactPage.groups).toEqual([{title: 'packing retained source', type: 'packing', count: 20}]);
        expect(exactPage.nextCursor).toBeNull();
        await getRootRepository(AppDataSource.manager, 'packing').update(list.resourceId, {archivedAt: new Date()});
        await expect(readPreparedPermissionOwnContributionPage(admission, {...query, groupBy: 'entity', archived: 'exclude'}))
            .resolves.toMatchObject({groups: [], records: [], nextCursor: null});
        await expect(readPreparedPermissionOwnContributionPage(admission, {...query, groupBy: 'entity'}))
            .resolves.toMatchObject({groups: [{title: 'packing retained source', type: 'packing', count: 20}]});
        await expect(readPreparedPermissionOwnContributionPage(admission, {...query, archived: 'exclude', cursor: first!.nextCursor!}))
            .rejects.toMatchObject({code: 'VALIDATION_FAILED'});
        await expect(readPreparedPermissionOwnContributionPage(admission, {eventId: other.resourceId, cursor: first!.nextCursor!}))
            .rejects.toMatchObject({code: 'VALIDATION_FAILED'});
        const peerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(peer!));
        await expect(readPreparedPermissionOwnContributionPage(peerAdmission, {...query, cursor: first!.nextCursor!}))
            .rejects.toMatchObject({code: 'VALIDATION_FAILED'});
        rotateFrontendSessionContext(request.session);
        await persistSession(request.session);
        await expect(readPreparedPermissionOwnContributionPage(admission, query)).rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
    }));

    /** Event grouping uses qualified placement and still serves bounded, independently retained records. */
    it('groups exact main participation Events before paging retained commitments', withIntegrationDatabaseFixture(async function eventGroupedSources() {
        const owner = profiles[0]!;
        const person = profiles[1]!;
        const joined = await root('event', owner);
        const hidden = await root('event', owner);
        const archived = await root('event', owner);
        const denied = await root('event', owner);
        const events = [joined, hidden, archived, denied];
        const titles = ['Open workshop', 'Personally hidden workshop', 'Archived workshop', 'Private workshop'];
        const lists: PermissionResourceReference[] = [];
        const readable = [{capability: 'resource.read', responsibility: 'use', value: 'allow'}] as const;
        for (const [index, event] of events.entries()) {
            await AppDataSource.getRepository(Event).update(event.resourceId, {title: titles[index]!,
                ...(event === archived ? {archivedAt: new Date('2026-11-05T12:00:00Z')} : {})});
            await AppDataSource.getRepository(EventRegistration).insert({event: {id: event.resourceId}, profile: {id: person.id},
                arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            const list = await root('packing', owner, event.resourceId);
            lists.push(list);
            await getRootRepository(AppDataSource.manager, 'packing').update(list.resourceId, {title: 'Workshop packing ' + index});
            await grant(list, person, readable);
            if (event !== denied) await grant(event, person, readable);
            else await grant(event, person, [{...readable[0], value: 'deny'}]);
            const entity = {id: list.resourceId};
            const items = Array.from({length: event === joined ? 21 : 1}, (_, number) =>
                ({id: randomUUID(), entity, title: `E1 setup ${index}-${number}`}));
            await AppDataSource.getRepository(PackingItem).insert(items);
            await AppDataSource.getRepository(PackingAssignment)
                .insert(items.map(item => ({entity, item: {id: item.id}, profile: {id: person.id}})));
        }
        await AppDataSource.getRepository(EntityVisibilityPreference).insert({entityId: hidden.resourceId, entityType: 'event',
            profile: {id: person.id}, visibility: 'HIDDEN'});
        const request = captureApiSessionAdmission(await persistIntegrationPermissionSession(person));
        const filter = {groupBy: 'event', type: 'packing', q: 'E1 setup', archived: 'exclude'} as const;
        const first = await readPreparedPermissionOwnContributionPage(request, filter);
        expect(first.sections).toEqual([{title: titles[0], startDate: '2027-06-01', count: 1}]);
        expect(first.groups).toEqual([{title: 'Workshop packing 0', type: 'packing', count: 20}]);
        expect(first.nextCursor).toEqual(expect.any(String));
        const next = await readPreparedPermissionOwnContributionPage(request, {...filter, cursor: first.nextCursor!});
        expect(next.sections).toEqual([{title: titles[0], startDate: '2027-06-01', count: 1}, {count: 2}]);
        expect(next.groups?.map(group => group.title).sort()).toEqual(['Workshop packing 0', 'Workshop packing 1', 'Workshop packing 3']);
        expect(next.nextCursor).toBeNull();
        for (const value of [...titles.slice(1), ...events.map(event => event.resourceId), ...lists.map(list => list.resourceId)]) {
            expect(JSON.stringify(next.sections)).not.toContain(value);
        }
        const included = await readPreparedPermissionOwnContributionPage(request, {...filter, archived: undefined, q: 'E1 setup 2-'});
        expect(included.groups).toEqual([{title: 'Workshop packing 2', type: 'packing', count: 1}]);
        expect(included.sections).toEqual([{count: 1}]);
        await expect(readPreparedPermissionOwnContributionPage(request, {...filter, groupBy: 'entity', cursor: first.nextCursor!}))
            .rejects.toMatchObject({code: 'VALIDATION_FAILED'});
    }));

    /** A continuation cannot replay a partially paged entity when its current Main placement changes. */
    it('restarts By Event when a paged entity leaves its admitted Event', withIntegrationDatabaseFixture(async function changedEventPlacement() {
        const owner = profiles[0]!;
        const person = await persistIntegrationProfile({name: 'Paged Event participant'});
        const readable = [{capability: 'resource.read', responsibility: 'use', value: 'allow'}] as const;
        const event = await root('event', owner);
        await grant(event, person, readable);
        const lists = [await root('packing', owner, event.resourceId), await root('packing', owner, event.resourceId)]
            .sort((left, right) => left.resourceId.localeCompare(right.resourceId));
        const names = ['Workshop supplies', 'Welcome table'];
        const supplies = Array.from({length: 21}, (_, index) => `Supply ${index + 1}`);
        for (const [index, list] of lists.entries()) {
            const entity = {id: list.resourceId};
            await getRootRepository(AppDataSource.manager, 'packing').update(list.resourceId, {title: names[index]!});
            await grant(list, person, readable);
            const items = (index === 0 ? supplies : ['Name badges']).map(title => ({id: randomUUID(), entity, title}));
            await AppDataSource.getRepository(PackingItem).insert(items);
            await AppDataSource.getRepository(PackingAssignment)
                .insert(items.map(item => ({entity, item: {id: item.id}, profile: {id: person.id}})));
        }

        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(person));
        const query = {groupBy: 'event', type: 'packing', archived: 'include'} as const;
        const eventHeading = {title: 'event retained source', startDate: '2027-06-01', count: 1};
        const first = await readPreparedPermissionOwnContributionPage(admission, query);
        expect(first.sections).toEqual([eventHeading]);
        expect(first.groups).toEqual([{title: names[0], type: 'packing', count: 20}]);
        expect(first.nextCursor).toEqual(expect.any(String));
        const stable = await readPreparedPermissionOwnContributionPage(admission, {...query, cursor: first.nextCursor!});
        expect(stable.sections).toEqual([{...eventHeading, count: 2}]);
        expect(stable.groups).toEqual(names.map(title => ({title, type: 'packing', count: 1})));

        // The other linked list keeps that exact Event named, while the first list is retained in Other.
        await AppDataSource.getRepository(EntityVisibilityPreference).insert({entityId: lists[0]!.resourceId, entityType: 'packing',
            profile: {id: person.id}, visibility: 'HIDDEN'});
        await expect(readPreparedPermissionOwnContributionPage(admission, {...query, cursor: first.nextCursor!}))
            .rejects.toMatchObject({code: 'PRECONDITION_FAILED', status: 412});

        const fresh = await readPreparedPermissionOwnContributionPage(admission, query);
        expect(fresh.sections).toEqual([eventHeading, {count: 1}]);
        expect(fresh.groups).toEqual([{title: names[1], type: 'packing', count: 1}, {title: names[0], type: 'packing', count: 19}]);
        expect(fresh.nextCursor).toEqual(expect.any(String));
        const remaining = await readPreparedPermissionOwnContributionPage(admission, {...query, cursor: fresh.nextCursor!});
        expect(remaining.sections).toEqual([{count: 1}]);
        expect(remaining.groups).toEqual([{title: names[0], type: 'packing', count: 2}]);
        expect(remaining.nextCursor).toBeNull();
        expect([...fresh.records, ...remaining.records].map(({content}) =>
            content.kind === 'packing-assignment' && content.item.itemTitle).sort()).toEqual([...supplies, 'Name badges'].sort());
    }));

    /** Compare the actual native Overview card relationship and bounded commitment grouping without an Event registration. */
    it('groups only readable main linked commitments without inventing an Event registration', withIntegrationDatabaseFixture(async function linkedOnlyEvent() {
        const owner = profiles[0]!;
        const person = await persistIntegrationProfile({name: 'Linked commitments participant'});
        const readable = [{capability: 'resource.read', responsibility: 'use', value: 'allow'}] as const;
        const denied = [{...readable[0], value: 'deny'}] as const;
        const open = await root('event', owner);
        const hidden = await root('event', owner);
        const privateParent = await root('event', owner);
        const titles = ['Main linked weekend', 'Hidden linked weekend', 'Private linked weekend'];
        for (const [index, event] of [open, hidden, privateParent].entries()) {
            await AppDataSource.getRepository(Event).update(event.resourceId, {title: titles[index]!});
            await grant(event, person, event === privateParent ? denied : readable);
        }
        await AppDataSource.getRepository(EntityVisibilityPreference).insert({entityId: hidden.resourceId, entityType: 'event',
            profile: {id: person.id}, visibility: 'HIDDEN'});

        const names = ['Open Packing list', 'Hidden-parent Packing list', 'Denied-parent Packing list', 'Private Packing list'];
        const lists: PermissionResourceReference[] = [];
        for (const [index, event] of [open, hidden, privateParent, open].entries()) {
            const list = await root('packing', owner, event.resourceId);
            lists.push(list);
            const itemId = randomUUID();
            await getRootRepository(AppDataSource.manager, 'packing').update(list.resourceId, {title: names[index]!});
            await AppDataSource.getRepository(PackingItem).insert({id: itemId, entity: {id: list.resourceId}, title: 'Set out tables'});
            await AppDataSource.getRepository(PackingAssignment).insert({entity: {id: list.resourceId}, item: {id: itemId}, profile: {id: person.id}});
            await grant(list, person, index === 3 ? denied : readable);
        }
        const plan = await root('activity', owner, open.resourceId);
        const slot = randomUUID();
        await getRootRepository(AppDataSource.manager, 'activity').update(plan.resourceId, {title: 'Open Activity plan'});
        await AppDataSource.getRepository(ActivitySlot).insert({id: slot, entity: {id: plan.resourceId}, title: 'Welcome the group', day: '2027-06-02'});
        await AppDataSource.getRepository(ActivityAssignment).insert({entity: {id: plan.resourceId}, item: {id: slot}, profile: {id: person.id}});
        await grant(plan, person, readable);

        const request = captureApiSessionAdmission(await persistIntegrationPermissionSession(person));
        const overview = await readOverview({collection: 'participant', region: 'main', type: 'all'}, request);
        expect(overview.items.some(item => item.type === 'event')).toBe(false);
        expect(overview.items.find(item => item.id === lists[0]!.resourceId)?.eventContext).toMatchObject({title: titles[0]});
        expect(overview.items.find(item => item.id === plan.resourceId)?.eventContext).toMatchObject({title: titles[0]});
        expect(overview.items.find(item => item.id === lists[2]!.resourceId)).toMatchObject({eventContext: null});
        expect(overview.items.some(item => item.id === lists[3]!.resourceId)).toBe(false);

        const page = await readPreparedPermissionOwnContributionPage(request, {groupBy: 'event', archived: 'exclude'});
        expect(page.sections).toEqual([{title: titles[0], startDate: '2027-06-01', count: 2}, {count: 3}]);
        const titlesOnPage = page.groups!.map(group => group.title);
        expect(titlesOnPage.slice(0, 2).sort()).toEqual(['Open Activity plan', names[0]].sort());
        expect(titlesOnPage.slice(2).sort()).toEqual(names.slice(1).sort());
        expect(page.nextCursor).toBeNull();
        expect(JSON.stringify(page.sections)).not.toContain(open.resourceId);
        expect(JSON.stringify(page.sections)).not.toContain(titles[1]);
        expect(JSON.stringify(page.sections)).not.toContain(titles[2]);
    }));

    /** Distinct Events can have the same name and still contain several independently admitted entity kinds. */
    it('keeps same-name Events separate while grouping their different entity kinds', withIntegrationDatabaseFixture(async function equalEventNames() {
        const owner = profiles[0]!;
        const person = await persistIntegrationProfile({name: 'Same name event participant'});
        const eventName = 'Community weekend';
        const allow = [{capability: 'resource.read', responsibility: 'use', value: 'allow'}] as const;
        const first = await root('event', owner);
        const second = await root('event', owner);
        for (const [index, event] of [first, second].entries()) {
            await AppDataSource.getRepository(Event).update(event.resourceId, {title: eventName, startDate: index ? '2027-05-31' : '2027-06-01'});
            await AppDataSource.getRepository(EventRegistration).insert({event: {id: event.resourceId}, profile: {id: person.id},
                arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            await grant(event, person, allow);
        }

        // Both linked entities qualify for ordinary participation in their own scope.
        const list = await root('packing', owner, first.resourceId);
        const plan = await root('activity', owner, second.resourceId);
        const packingId = randomUUID();
        const slotId = randomUUID();
        await AppDataSource.getRepository(PackingItem).insert({id: packingId, entity: {id: list.resourceId}, title: 'Kitchen box'});
        await AppDataSource.getRepository(PackingAssignment).insert({entity: {id: list.resourceId}, item: {id: packingId}, profile: {id: person.id}});
        await AppDataSource.getRepository(ActivitySlot).insert({id: slotId, entity: {id: plan.resourceId}, title: 'Morning welcome', day: '2027-06-02'});
        await AppDataSource.getRepository(ActivityAssignment).insert({entity: {id: plan.resourceId}, item: {id: slotId}, profile: {id: person.id}});
        await grant(list, person, allow);
        await grant(plan, person, allow);
        const request = captureApiSessionAdmission(await persistIntegrationPermissionSession(person));
        const page = await readPreparedPermissionOwnContributionPage(request, {groupBy: 'event', archived: 'exclude'});
        expect(page.sections).toEqual([
            {title: eventName, startDate: '2027-05-31', count: 2}, {title: eventName, startDate: '2027-06-01', count: 2},
        ]);
        const types = page.groups!.map(group => group.type);
        expect(types).toEqual(['activity', 'event', 'packing', 'event']);
        expect(page.nextCursor).toBeNull();
    }));

    /** Retain independently admitted placement and cross the exact dated boundary into the same saved Schedule. */
    it('uses personal placement before paging dated and unscheduled commitments', withIntegrationDatabaseFixture(async function commitmentPlacement() {
        const owner = profiles[0]!;
        const person = await persistIntegrationProfile({name: 'Commitment placement participant'});
        const readable = [{capability: 'resource.read', responsibility: 'use', value: 'allow'}] as const;
        const archivedEvent = await root('event', owner);
        const hiddenEvent = await root('event', owner);
        await AppDataSource.getRepository(Event).update(archivedEvent.resourceId, {title: 'Personally shown Event', archivedAt: new Date()});
        await AppDataSource.getRepository(Event).update(hiddenEvent.resourceId, {title: 'Personally hidden Event'});
        const shown = await root('activity', owner, archivedEvent.resourceId);
        const hidden = await root('activity', owner, hiddenEvent.resourceId);
        const packing = await root('packing', owner, archivedEvent.resourceId);
        const drivers = await root('drivers', owner, archivedEvent.resourceId);
        for (const [roots, preference] of [[[archivedEvent, shown, packing, drivers], 'SHOWN'], [[hiddenEvent, hidden], 'HIDDEN']] as const) {
            for (const reference of roots) {
                await grant(reference, person, readable);
                await AppDataSource.getRepository(EntityVisibilityPreference).insert({entityId: reference.resourceId,
                    entityType: reference.resourceType, profile: {id: person.id}, visibility: preference});
            }
        }
        const assignmentPlans = [...Array.from({length: 20}, () => shown), hidden];
        for (const [index, reference] of assignmentPlans.entries()) {
            const id = randomUUID();
            const entity = {id: reference.resourceId};
            const title = index === 20 ? 'Hidden task' : `Scheduled work ${index}`;
            await AppDataSource.getRepository(ActivitySlot).insert({id, entity, title, day: '2027-06-02', startTime: '10:00:00'});
            await AppDataSource.getRepository(ActivityAssignment).insert({entity, profile: {id: person.id}, item: {id}});
        }
        const packingItem = randomUUID();
        await AppDataSource.getRepository(PackingItem).insert({id: packingItem, entity: {id: packing.resourceId}, title: 'Bring the signs'});
        await AppDataSource.getRepository(PackingAssignment).insert({entity: {id: packing.resourceId}, item: {id: packingItem}, profile: {id: person.id}});
        await AppDataSource.getRepository(DriversItem).insert({id: randomUUID(), entity: {id: drivers.resourceId}, profile: {id: person.id}, title: 'Drive supplies'});

        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(person));
        const ordinary = await readOverview({collection: 'participant', region: 'main', type: 'all'}, admission);
        expect(ordinary.items.map(item => item.id).sort()).toEqual([shown.resourceId, packing.resourceId, drivers.resourceId].sort());
        const schedule = {scheduledFrom: '2027-06-02', archived: 'exclude'} as const;
        const first = await readPreparedPermissionOwnContributionPage(admission, schedule);
        expect(first.records).toHaveLength(20);
        expect(first.records.every(row => row.context.resource?.resourceId === shown.resourceId)).toBe(true);
        expect(first.nextCursor).toEqual(expect.any(String));
        const tail = await readPreparedPermissionOwnContributionPage(admission, {...schedule, cursor: first.nextCursor!});
        expect(tail.records.map(row => row.content.kind)).toEqual(['packing-assignment', 'drivers-offer']);
        expect(tail.unscheduledGroups).toEqual([
            {title: 'packing retained source', type: 'packing', count: 1}, {title: 'drivers retained source', type: 'drivers', count: 1},
        ]);
        expect(tail.nextCursor).toBeNull();
        await expect(readPreparedPermissionOwnContributionPage(admission, {...schedule, time: 'timed'}))
            .resolves.toMatchObject({records: first.records, nextCursor: null});
        await expect(readPreparedPermissionOwnContributionPage(admission, {...schedule, time: 'untimed'}))
            .resolves.toMatchObject({records: tail.records, unscheduledGroups: tail.unscheduledGroups, nextCursor: null});
        await expect(readPreparedPermissionOwnContributionPage(admission, {...schedule, archived: 'include', cursor: first.nextCursor!}))
            .rejects.toMatchObject({code: 'VALIDATION_FAILED'});

        const linked = {groupBy: 'event', q: 'Hidden task'} as const;
        await expect(readPreparedPermissionOwnContributionPage(admission, {...linked, groupBy: 'entity', archived: 'exclude'}))
            .resolves.toMatchObject({records: [], groups: [], nextCursor: null});
        await expect(readPreparedPermissionOwnContributionPage(admission, {...linked, groupBy: 'entity', archived: 'include'}))
            .resolves.toMatchObject({groups: [{title: 'activity retained source', type: 'activity', count: 1}], nextCursor: null});
        await expect(readPreparedPermissionOwnContributionPage(admission, {...linked, archived: 'exclude'}))
            .resolves.toMatchObject({records: [], sections: [], nextCursor: null});
        const included = await readPreparedPermissionOwnContributionPage(admission, {...linked, archived: 'include'});
        expect(included.sections).toEqual([{count: 1}]);
        expect(included.records).toMatchObject([{content: {kind: 'activity-assignment', item: {itemTitle: 'Hidden task'}}}]);
        expect(included.nextCursor).toBeNull();
        await expect(readPreparedPermissionOwnContributionPage(admission, {groupBy: 'event', type: 'packing', archived: 'exclude'}))
            .resolves.toMatchObject({sections: [{title: 'Personally shown Event', startDate: '2027-06-01', count: 1}], nextCursor: null});
    }));

    /** Walk ongoing attendance and timed assignments through one ordered, privately scoped schedule. */
    it('seeks across dated own contributions without changing all-records continuation', withIntegrationDatabaseFixture(async function scheduledOwnSources() {
        const [owner, viewer, peer] = profiles;
        const event = await root('event', owner!);
        const other = await root('event', owner!);
        const plan = await root('activity', owner!, event.resourceId);
        const otherPlan = await root('activity', owner!, other.resourceId);
        await AppDataSource.getRepository(EventRegistration).insert([
            {event: {id: event.resourceId}, profile: {id: viewer!.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'},
            {event: {id: event.resourceId}, profile: {id: viewer!.id}, arrivalDate: '2027-06-03', departureDate: '2027-06-03'},
        ]);

        // Fixture insertion order differs from the timeline, including tied times spanning its page edge.
        const tiedTitles = Array.from({length: 21}, (_, index) => 'Tied assignment ' + index);
        const slots = [
            ...tiedTitles.map(title => ({title, day: '2027-06-02', startTime: '09:30:00', planId: plan.resourceId})),
            {title: 'Earlier assignment', day: '2027-06-02', startTime: '08:30:00', planId: plan.resourceId},
            {title: 'Day only', day: '2027-06-02', startTime: null, planId: plan.resourceId},
            {title: 'Past assignment', day: '2027-06-01', startTime: null, planId: plan.resourceId},
            {title: 'End time only', day: '2027-06-02', startTime: null, endTime: '08:00:00', planId: plan.resourceId},
            {title: 'Outside Event', day: '2027-06-02', startTime: '07:00:00', planId: otherPlan.resourceId},
        ].map(({planId, ...slot}) => ({...slot, id: randomUUID(), entity: {id: planId}, description: 'Own saved instructions'}));
        // Some drivers reselect inserted slots without ordering and merge by position.
        // Write each slot and its assignment together to retain the exact issued identity.
        for (const slot of slots) {
            await AppDataSource.getRepository(ActivitySlot).insert(slot);
            await AppDataSource.getRepository(ActivityAssignment).insert({
                entity: {id: slot.entity.id}, item: {id: slot.id}, profile: {id: viewer!.id},
            });
        }
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(viewer!));
        const all = {eventId: event.resourceId};
        const query = {...all, scheduledFrom: '2027-06-02'};
        const first = await readPreparedPermissionOwnContributionPage(admission, query);
        const second = await readPreparedPermissionOwnContributionPage(admission, {...query, cursor: first.nextCursor!});
        expect(first.records).toHaveLength(20);
        expect(second.nextCursor).toBeNull();
        expect([...first.records, ...second.records].map(({content}) => {
            if (content.kind === 'activity-assignment') return content.item.itemTitle;
            return content.kind === 'event-registration' ? content.arrivalDate : content.kind;
        })).toEqual(['2027-06-01', 'End time only', 'Earlier assignment', ...tiedTitles, 'Day only', '2027-06-03']);
        expect(first.records[1]).toMatchObject({context: {mayOpen: false}, content: {item: {itemDescription: 'Own saved instructions'}}});
        expect(first.records.every(({context}) => !Object.hasOwn(context, 'resource') && !Object.hasOwn(context, 'description'))).toBe(true);

        const timedQuery = {...query, time: 'timed'} as const;
        const timed = await readPreparedPermissionOwnContributionPage(admission, timedQuery);
        const moreTimed = await readPreparedPermissionOwnContributionPage(admission, {...timedQuery, cursor: timed.nextCursor!});
        expect(timed.records).toHaveLength(20);
        expect(timed.records[0]).toMatchObject({content: {kind: 'activity-assignment', startTime: null, endTime: '08:00:00'}});
        expect(moreTimed.records.at(-1)).toMatchObject({content: {item: {itemTitle: tiedTitles.at(-1)}}});
        expect(moreTimed.nextCursor).toBeNull();
        const dateOnly = await readPreparedPermissionOwnContributionPage(admission, {...query, time: 'untimed'});
        expect(dateOnly.records.map(row => row.content.kind)).toEqual(['event-registration', 'activity-assignment', 'event-registration']);
        expect(dateOnly.records[1]).toMatchObject({content: {item: {itemTitle: 'Day only'}, startTime: null, endTime: null}});
        await expect(readPreparedPermissionOwnContributionPage(admission, {...query, time: 'untimed', cursor: timed.nextCursor!}))
            .rejects.toMatchObject({code: 'VALIDATION_FAILED'});

        // A cursor cannot cross lanes, date anchors, Event filters, or controlled Profiles.
        const oldPage = await readPreparedPermissionOwnContributionPage(admission, all);
        expect(oldPage.records[0]).toMatchObject({content: {item: {itemTitle: tiedTitles[0]}}});
        const oldNext = await readPreparedPermissionOwnContributionPage(admission, {...all, cursor: oldPage.nextCursor!});
        expect(oldNext.records.some(({content}) => content.kind === 'activity-assignment'
            && content.item.itemTitle === 'Past assignment')).toBe(true);
        await expect(readPreparedPermissionOwnContributionPage(admission, {...query, cursor: oldPage.nextCursor!}))
            .rejects.toMatchObject({code: 'VALIDATION_FAILED'});
        for (const changed of [all, {...query, scheduledFrom: '2027-06-03'}, {...query, eventId: other.resourceId}]) {
            await expect(readPreparedPermissionOwnContributionPage(admission, {...changed, cursor: first.nextCursor!}))
                .rejects.toMatchObject({code: 'VALIDATION_FAILED'});
        }
        const peerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(peer!));
        await expect(readPreparedPermissionOwnContributionPage(peerAdmission, {...query, cursor: first.nextCursor!}))
            .rejects.toMatchObject({code: 'VALIDATION_FAILED'});
        await expect(readPreparedPermissionOwnContributionPage(admission, {...query, scheduledFrom: '2027-06-31'}))
            .rejects.toMatchObject({code: 'VALIDATION_FAILED'});

        // A past slot on another plan cannot disappear behind the schedule date or Event filter when metadata is inconsistent.
        const foreignSlot = await AppDataSource.getRepository(ActivitySlot).save({
            id: randomUUID(), entity: {id: otherPlan.resourceId}, day: '2027-06-01', title: 'Wrong-root instructions',
        });
        const mismatch = await AppDataSource.getRepository(ActivityAssignment).save({
            entity: {id: plan.resourceId}, item: {id: foreignSlot.id}, profile: {id: viewer!.id},
        });
        try {
            await expect(readPreparedPermissionOwnContributionPage(admission, query)).rejects.toMatchObject({status: 503});
        } finally {
            await AppDataSource.getRepository(ActivityAssignment).delete(mismatch.id);
        }
    }));

    /** Organizer scope is one active Event row and each displayed source uses the actual coordinator's information rights. */
    it('inspects one current Event registration with constant limited coverage and independent source privacy', withIntegrationDatabaseFixture(async function oneParticipant() {
        const [owner, viewer, subject] = profiles;
        const event = await root('event', owner!);
        const other = await root('event', owner!);
        const eventRows = await AppDataSource.getRepository(EventRegistration).save([event, other].map(resource => ({
            event: {id: resource.resourceId}, profile: {id: subject!.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03',
        })));
        const sibling = await AppDataSource.getRepository(EventRegistration).save({event: {id: event.resourceId},
            profile: {id: subject!.id}, arrivalDate: '2027-06-02', departureDate: '2027-06-03'});
        await AppDataSource.getRepository(EventRegistrationDietary).save([eventRows[0]!, sibling].map((row, index) => ({
            registration: {id: row.id}, choice: 'ALLERGIES', additionalInfo: index ? 'Same Profile sibling note' : 'Exact selected registration note',
        })));
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        const participants = {capability: 'participants.read', responsibility: 'use', value: 'allow'} as const;
        const coordination = {capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'} as const;
        await grant(event, viewer!, [read, participants, coordination]);
        const visible = await root('packing', owner!, event.resourceId);
        const hidden = await root('packing', owner!, event.resourceId);
        await grant(visible, viewer!, [read, participants]);
        const items = await AppDataSource.getRepository(PackingItem).save([visible, hidden].map((resource, index) =>
            ({id: randomUUID(), entity: {id: resource.resourceId}, title: index ? 'Hidden contributor instructions' : 'Visible contributor instructions'})));
        const assignments = await AppDataSource.getRepository(PackingAssignment).save(items.map((item, index) => ({
            entity: {id: index ? hidden.resourceId : visible.resourceId}, item: {id: item.id}, profile: {id: subject!.id},
        })));
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(viewer!));
        const id = String(eventRows[0]!.id);
        const report = await readPreparedEventParticipantContributions(event.resourceId, id, admission);
        expect(report).toMatchObject({scope: 'event-participant', coverage: 'limited'});
        expect(JSON.stringify(report)).toContain('Visible contributor instructions');
        expect(JSON.stringify(report)).not.toContain('Hidden contributor instructions');
        expect(JSON.stringify(report)).not.toContain('arrivalDate');
        await grant(event, viewer!, [{...participants, value: 'inherit'},
            {capability: 'event.contacts.read', responsibility: 'use', value: 'allow'}]);
        expect(await readPreparedEventParticipantContributions(event.resourceId, id, admission)).toEqual(report);
        await grant(event, viewer!, [{capability: 'event.dietary.read', responsibility: 'use', value: 'allow'}]);

        // The selected registration ID reaches SQL before its dietary rows are hydrated.
        const hydrationParameters: (readonly unknown[])[] = [];
        const observer = observeQuery((statement, parameters) => {
            if (/FROM `event_registrations` `registration`.*JOIN `event_registration_dietary` `dietary`/iu.test(statement)) {
                hydrationParameters.push(parameters ?? []);
            }
            return false;
        });
        let dietaryReport;
        try {
            dietaryReport = await readPreparedEventParticipantContributions(event.resourceId, id, admission);
        } finally { observer.stop(); }
        expect(hydrationParameters).toEqual([expect.arrayContaining([eventRows[0]!.id])]);
        expect(hydrationParameters[0]).not.toContain(sibling.id);
        expect(JSON.stringify(dietaryReport)).toContain('Exact selected registration note');
        expect(JSON.stringify(dietaryReport)).not.toContain('Same Profile sibling note');
        await AppDataSource.getRepository(PackingAssignment).delete(assignments[1]!.id);
        expect(await readPreparedEventParticipantContributions(event.resourceId, id, admission)).toEqual(dietaryReport);
        await expect(readPreparedEventParticipantContributions(event.resourceId, String(eventRows[1]!.id), admission))
            .rejects.toMatchObject({code: 'NOT_FOUND'});
        await AppDataSource.getRepository(EventRegistration).delete(eventRows[0]!.id);
        await expect(readPreparedEventParticipantContributions(event.resourceId, id, admission))
            .rejects.toMatchObject({code: 'NOT_FOUND'});
    }));

    /** Retain all exact own instructions despite ordinary Deny, while preventing peer and independent-information leakage. */
    it('retains saved own records, empty offers and unoffered assigned roles independently of ordinary entry', withIntegrationDatabaseFixture(async () => {
        const [owner, viewer, peer] = profiles;
        const event = await root('event', owner!);
        const packing = await root('packing', owner!, event.resourceId);
        const drivers = await root('drivers', owner!, event.resourceId);
        const activity = await root('activity', owner!, event.resourceId);
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: packing.resourceId},
            profile: {id: peer!.id}, title: 'Packing instructions', description: 'Full saved packing description'});
        await AppDataSource.getRepository(PackingAssignment).save({entity: {id: packing.resourceId}, item: {id: item.id}, profile: {id: viewer!.id}});
        await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: packing.resourceId},
            profile: {id: viewer!.id}, title: 'Unassigned owned Packing item', requiredByAll: true});
        const emptyOffer = await AppDataSource.getRepository(DriversItem).save({id: randomUUID(), entity: {id: drivers.resourceId},
            profile: {id: viewer!.id}, title: 'Empty owned offer', description: 'Own offer logistics', maxAssignees: 3});
        const offer = await AppDataSource.getRepository(DriversItem).save({id: randomUUID(), entity: {id: drivers.resourceId},
            profile: {id: owner!.id}, title: 'Passenger instructions', description: 'Passenger logistics'});
        await AppDataSource.getRepository(DriversAssignment).save([viewer!, peer!].map(profile =>
            ({entity: {id: drivers.resourceId}, item: {id: offer.id}, profile: {id: profile.id}})));
        const slot = await AppDataSource.getRepository(ActivitySlot).save({id: randomUUID(), entity: {id: activity.resourceId},
            profile: {id: peer!.id}, title: 'Saved work', description: 'Full saved work instructions', day: '2027-06-02', startTime: '10:00:00', endTime: '11:00:00'});
        const assignment = await AppDataSource.getRepository(ActivityAssignment).save({entity: {id: activity.resourceId}, item: {id: slot.id}, profile: {id: viewer!.id}});
        const roles = await AppDataSource.getRepository(ActivityRole).save([
            {entity: {id: activity.resourceId}, title: 'Assigned responsibility', description: 'Full assigned role instructions', isDefault: true},
            {entity: {id: activity.resourceId}, title: 'default', description: 'Internal signup marker', isDefault: true},
        ]);
        await AppDataSource.getRepository(ActivityAssignmentRole).save(roles.map(role => ({assignment: {id: assignment.id}, role: {id: role.id}})));
        await AppDataSource.getRepository(ActivitySlot).save({id: randomUUID(), entity: {id: activity.resourceId}, profile: {id: viewer!.id}, title: 'Owned unassigned slot', day: '2027-06-02'});
        await AppDataSource.getRepository(ActivityPlanTextField).insert({id: randomUUID(), entity: {id: activity.resourceId}, title: 'Shared instructions', text: 'Independent shared text'});
        const registration = await AppDataSource.getRepository(EventRegistration).save({event: {id: event.resourceId}, profile: {id: viewer!.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await AppDataSource.getRepository(EventRegistrationDietary).save({registration: {id: registration.id}, choice: 'ALLERGIES', additionalInfo: 'Saved allergy instructions'});
        await AppDataSource.getRepository(Event).update(event.resourceId, {requireDietaryInfo: false, allowDietComment: false});
        for (const reference of [event, packing, drivers, activity]) await grant(reference, viewer!, [{capability: 'resource.read', responsibility: 'use', value: 'deny'}]);

        // Relationship-derived fields survive, but no ordinary Open, peer passenger or containing text is manufactured.
        const first = await readPermissionOwnContributionComponent(session(viewer!), event.resourceId);
        expect(first.scope).toBe('nonfinancial');
        expect(first.records).toHaveLength(5);
        expect(first.records.every(row => !row.mayOpen && !Object.hasOwn(row, 'description'))).toBe(true);
        expect(first.records.find(row => row.kind === 'drivers-offer')).toMatchObject({sourceId: emptyOffer.id, passengers: [], capacity: 3});
        expect(first.records.find(row => row.kind === 'drivers-passenger')).toMatchObject({driver: owner!.name, itemDescription: 'Passenger logistics'});
        expect(JSON.stringify(first)).not.toContain(peer!.name);
        expect(first.records.find(row => row.kind === 'activity-assignment')).toMatchObject({day: '2027-06-02', startTime: '10:00:00', endTime: '11:00:00',
            roles: expect.arrayContaining([{title: 'Assigned responsibility', description: 'Full assigned role instructions'},
                {title: 'default', description: 'Internal signup marker'}])});
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(viewer!));
        const saved = await readPreparedPermissionOwnContributionPage(admission, {eventId: event.resourceId, groupBy: 'entity', type: 'activity'});
        expect(saved.records).toMatchObject([{content: {kind: 'activity-assignment', item: {itemTitle: 'Saved work'},
            roles: [{title: 'Assigned responsibility', description: 'Full assigned role instructions'}]}}]);
        expect(JSON.stringify(saved.records)).not.toContain('Internal signup marker');
        await AppDataSource.getRepository(ActivityAssignmentRole).delete({assignment: {id: assignment.id}, role: {id: roles[0]!.id}});
        const defaultOnly = await readPreparedPermissionOwnContributionPage(admission, {eventId: event.resourceId, groupBy: 'entity', type: 'activity'});
        expect(defaultOnly.records).toMatchObject([{content: {kind: 'activity-assignment', item: {itemTitle: 'Saved work'}, roles: []}}]);
        expect(first.records.find(row => row.kind === 'event-registration')).toMatchObject({dietary: [{choice: 'ALLERGIES', additionalInfo: 'Saved allergy instructions'}]});
        expect(JSON.stringify(first)).not.toContain('Independent shared text');

        // Independent information grants add their full contents without requiring ordinary page entry.
        await grant(event, viewer!, [{capability: 'description.read', responsibility: 'use', value: 'allow'}]);
        await grant(activity, viewer!, [{capability: 'activity.sharedText.read', responsibility: 'use', value: 'allow'}]);
        const information = await readPermissionOwnContributionComponent(session(viewer!), event.resourceId);
        expect(information.records.find(row => row.kind === 'event-registration')).toMatchObject({mayOpen: false, description: 'Private containing description'});
        expect(information.records.find(row => row.kind === 'activity-assignment')).toMatchObject({mayOpen: false, sharedText: [{title: 'Shared instructions', text: 'Independent shared text'}]});
        expect(JSON.stringify(information)).not.toContain('migrationToken');
    }));

    /** A known Event only narrows actual relationships, and another Profile's controller cannot use the subject's retained basis. */
    it('narrows by actual Event without revealing its private fields or borrowing another Profile control', withIntegrationDatabaseFixture(async () => {
        const [owner, viewer, peer] = profiles;
        const event = await root('event', owner!);
        const otherEvent = await root('event', owner!);
        await AppDataSource.getRepository(Event).update(event.resourceId, {title: 'Private parent Event identity'});
        const packing = await root('packing', owner!, event.resourceId);
        const other = await root('packing', owner!, otherEvent.resourceId);
        for (const reference of [packing, other]) {
            const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: reference.resourceId}, title: 'Actual saved assignment'});
            await AppDataSource.getRepository(PackingAssignment).save({entity: {id: reference.resourceId}, item: {id: item.id}, profile: {id: viewer!.id}});
        }
        const result = await readPermissionOwnContributionComponent(session(viewer!), event.resourceId);
        expect(result.records).toHaveLength(1);
        expect(result.records[0]!.resource).toEqual(packing);
        expect(JSON.stringify(result)).not.toContain('Private parent Event identity');
        await expect(readPermissionOwnContributionComponent({profile: {id: viewer!.id}, auth: {user: peer!.user!}}, event.resourceId)).rejects.toMatchObject({status: 403});
        await expect(readPermissionOwnContributionComponent({}, event.resourceId)).rejects.toMatchObject({status: 401});
    }));

    /** Independent physical FKs can admit a wrong-root assignment; preserve that source row for whole-component refusal. */
    it('refuses mismatched own item containment before projecting filtered or unfiltered contributions', withIntegrationDatabaseFixture(async () => {
        const [owner, viewer] = profiles;
        const event = await root('event', owner!);
        const packing = await root('packing', owner!, event.resourceId);
        const foreign = await root('packing', owner!);
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: foreign.resourceId}, title: 'Foreign instructions'});
        const assignment = await AppDataSource.getRepository(PackingAssignment).save({entity: {id: packing.resourceId}, item: {id: item.id}, profile: {id: viewer!.id}});
        try {
            await expect(readPermissionOwnContributionComponent(session(viewer!))).rejects.toMatchObject({status: 503});
            await expect(readPermissionOwnContributionComponent(session(viewer!), event.resourceId)).rejects.toMatchObject({status: 503});
        } finally {
            await AppDataSource.getRepository(PackingAssignment).delete(assignment.id);
        }
        expect((await readPermissionOwnContributionComponent(session(viewer!), event.resourceId)).records).toEqual([]);
    }));

    /** Frozen beneficiary evidence survives closed-pool exclusion and later edits without exposing a payer's full balance. */
    it('retains closed beneficiary and own invoice evidence while separating pending inputs and signed own settlement', withIntegrationDatabaseFixture(async () => {
        const [owner, viewer, peer] = profiles;
        const event = await root('event', owner!);
        await grant(event, viewer!, [{capability: 'resource.read', responsibility: 'use', value: 'deny'}]);
        const registrations = await AppDataSource.getRepository(EventRegistration).save([owner!, viewer!, peer!].map(profile =>
            ({event: {id: event.resourceId}, profile: {id: profile.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'})));
        const [payer, subject, other] = registrations;
        const pool = await AppDataSource.getRepository(EventInvoicePool).save({id: randomUUID(), event: {id: event.resourceId},
            name: 'Closed responsibility', status: 'CLOSED', assignAll: false, needsRecalculation: true, calculationSnapshot: {
                version: 1, settings: {distributionMethod: 'EQUAL', description: null, isDefault: false, assignAll: false,
                    subtractPersonalInvoices: true, sendCalculationEmails: false}, externalFingerprint: '', externalRegistrationIds: [],
                assignments: [{registrationId: subject!.id, factor: 2, isExempt: false}],
                surcharges: [{registrationId: subject!.id, amount: -3, note: 'Saved rebate', subtractFromPool: true}],
                takeovers: [{payerRegistrationId: payer!.id, beneficiaryRegistrationId: subject!.id}],
                settledRegistrationIds: [subject!.id],
            }});
        await AppDataSource.getRepository(EventPoolAssignment).save({pool: {id: pool.id}, registration: {id: subject!.id}, factor: 9, isExempt: true});
        await AppDataSource.getRepository(EventPoolTakeover).save({pool: {id: pool.id}, payerRegistration: {id: other!.id}, beneficiaryRegistration: {id: subject!.id}});
        await AppDataSource.getRepository(EventInvoiceSurcharge).save({pool: {id: pool.id}, registration: {id: subject!.id},
            amount: '999.00', note: 'PRIVATE pending adjustment', subtractFromPool: false});
        await AppDataSource.getRepository(EventInvoiceShare).save({pool: {id: pool.id}, registration: {id: payer!.id},
            baseShareAmount: 42, extraAmount: 0, invoiceCreditAmount: 0, paymentCreditAmount: 0, shareAmount: 42, isPaid: false});
        const invoice = await AppDataSource.getRepository(EventInvoice).save({pool: {id: pool.id}, registration: {id: subject!.id},
            recordedByProfile: {id: owner!.id}, recordedByName: 'Original recorder', amount: '12.34', correctedAmount: '11.34',
            description: 'Original own receipt', correctedDescription: 'Corrected own receipt', status: 'CLOSED',
            proofPath: '/PRIVATE-proof-storage/receipt.pdf', proofOriginalName: 'receipt.pdf'});
        const recorderOnly = await AppDataSource.getRepository(EventInvoice).save({pool: {id: pool.id}, recordedByProfile: {id: viewer!.id},
            amount: '66.00', description: 'PRIVATE recorder-only expense', status: 'NEW'});
        const organizerPool = await AppDataSource.getRepository(EventInvoicePool).save({id: randomUUID(), event: {id: event.resourceId},
            name: 'Organizer-only participation', status: 'ORGANIZER_ONLY', assignAll: false});
        await AppDataSource.getRepository(EventPoolAssignment).save({pool: {id: organizerPool.id}, registration: {id: subject!.id}, factor: 0, isExempt: true});

        const result = await readPermissionOwnContributions(session(viewer!), event.resourceId);
        expect(result.scope).toBe('own-current-sources');
        const beneficiary = result.records.find(row => row.kind === 'financial-participation' && row.pool.id === pool.id);
        expect(beneficiary).toMatchObject({mayOpen: false, pool: {needsRecalculation: true}, membership: {basis: 'saved', factor: 2, isExempt: false},
            adjustments: [{amount: '-3.00', note: 'Saved rebate', subtractFromPool: true}], coverageKnown: true,
            settledShareNotice: {label: expect.any(String), description: expect.any(String)},
            coveredBy: {registrationId: payer!.id, name: owner!.name}, payer: null});
        expect(result.records.find(row => row.kind === 'own-invoice')).toMatchObject({sourceId: invoice.id,
            registrationId: subject!.id, canRetract: false, canClose: false,
            invoice: {amount: '12.34', correctedAmount: '11.34', recordedByName: 'Original recorder',
                proof: {eventId: event.resourceId, poolId: pool.id, invoiceId: invoice.id}}});
        expect(result.records.find(row => row.kind === 'financial-participation' && row.pool.id === organizerPool.id))
            .toMatchObject({membership: {basis: 'current', factor: 0, isExempt: true}, payer: null});
        for (const hidden of ['PRIVATE', peer!.name, '42.00', 'participantEmail', 'proofPath', 'proofUrl']) {
            expect(JSON.stringify(result)).not.toContain(hidden);
        }

        // The prepared host reads both source families through the same stored Session and keeps its Event filter private.
        const request = await persistIntegrationPermissionSession(viewer!);
        const admission = captureApiSessionAdmission(request);
        const outside = await root('packing', owner!);
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: outside.resourceId}, title: 'Outside Event'});
        await AppDataSource.getRepository(PackingAssignment).insert({entity: {id: outside.resourceId}, item: {id: item.id}, profile: {id: viewer!.id}});
        const prepared = await readPreparedPermissionOwnContributions(admission, event.resourceId);
        expect(prepared.scope).toBe('own-current-sources');
        expect(prepared.records.find(row => row.content.kind === 'own-invoice')).toMatchObject({
            context: {title: 'event retained source', ownerName: owner!.name, mayOpen: false},
            content: {invoice: {amount: '12.34', correctedAmount: '11.34', hasProof: true}},
        });
        expect(prepared.records.every(row => !Object.hasOwn(row.context, 'resource'))).toBe(true);
        for (const hidden of ['Outside Event', 'sourceId', 'proofPath', 'proofUrl', '/PRIVATE-proof-storage', 'canRetract', 'canClose']) {
            expect(JSON.stringify(prepared)).not.toContain(hidden);
        }
        const groupedFinance = await readPreparedPermissionOwnContributionPage(admission,
            {eventId: event.resourceId, groupBy: 'entity', type: 'finance', q: 'closed responsibility'});
        expect(groupedFinance.groups).toEqual([{title: 'Closed responsibility', eventTitle: 'event retained source', type: 'finance', count: 2}]);
        expect(groupedFinance.records.map(row => row.content.kind)).toEqual(['own-invoice', 'financial-participation']);
        expect(groupedFinance.records.every(row => row.context.ownerName === null && !Object.hasOwn(row.context, 'resource'))).toBe(true);
        expect(groupedFinance.nextCursor).toBeNull();
        expect(JSON.stringify(groupedFinance.groups)).not.toContain(pool.id);
        /** Ignore the randomized cursor bytes but preserve each observable page boundary and whether it has a successor. */
        async function contributionPages(): Promise<NormalizedPermissionContributionRecordContract[][]> {
            const pages: NormalizedPermissionContributionRecordContract[][] = [];
            let cursor: string | undefined;
            for (let index = 0; index < 5; index++) {
                const page = await readPreparedPermissionOwnContributionPage(admission, {eventId: event.resourceId, cursor});
                pages.push(page.records);
                cursor = page.nextCursor ?? undefined;
                if (!cursor) break;
            }
            expect(cursor).toBeUndefined();
            return pages;
        }
        const pages = await contributionPages();
        const paged = pages.flat();
        expect(paged).toHaveLength(prepared.records.length);
        expect(paged).toEqual(expect.arrayContaining(prepared.records));
        await AppDataSource.getRepository(EventInvoicePool).insert({id: randomUUID(), event: {id: event.resourceId},
            name: 'Private unrelated pool', status: 'ORGANIZER_ONLY', assignAll: false});
        expect(await contributionPages()).toEqual(pages);
        expect((await readPreparedPermissionOwnContributions(admission)).records).toEqual(expect.arrayContaining([
            expect.objectContaining({content: {kind: 'packing-assignment', item: {itemTitle: 'Outside Event', itemDescription: null}}}),
        ]));

        // Restoring resource Read enables Open independently of the retained source. Stored rotation rejects the prior request.
        await grant(event, viewer!, [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]);
        rotateFrontendSessionContext(request.session);
        await persistSession(request.session);
        await expect(readPreparedPermissionOwnContributions(admission, event.resourceId))
            .rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED', status: 409});

        // The old request generation likewise cannot open a proof from a previously delivered invoice reference.
        await expect(readPreparedPermissionOwnInvoiceProof({poolId: pool.id, invoiceId: String(invoice.id)}, admission))
            .rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED', status: 409});
        const refreshed = await readPreparedPermissionOwnContributions(captureApiSessionAdmission(request), event.resourceId);
        expect(refreshed.records.every(row => row.context.mayOpen
            && row.context.resource?.resourceId === event.resourceId)).toBe(true);

        // A corrective saved row remains distinct from coverage and keeps signed refund/settlement meaning.
        const correction = await AppDataSource.getRepository(EventInvoiceShare).save({pool: {id: pool.id}, registration: {id: subject!.id},
            baseShareAmount: 0, extraAmount: -5, invoiceCreditAmount: 0, paymentCreditAmount: 0, shareAmount: -5, isPaid: true});
        const corrected = await readPermissionOwnContributions(session(viewer!), event.resourceId);
        expect(corrected.records.find(row => row.kind === 'financial-participation' && row.sourceId === String(correction.id)))
            .toMatchObject({payer: {share: {amount: '-5.00', status: 'settled', isPaid: true, notes: [],
                coveredNames: [], settledShareNotice: {label: expect.any(String), description: expect.any(String)}},
                components: expect.arrayContaining([{key: 'shareAmount', label: expect.any(String), amount: -5}])}});

        // Open and organizer-only coverage follows actual takeover rows. Closed applied coverage uses the saved snapshot.
        const currentTakeover = await AppDataSource.getRepository(EventPoolTakeover).save({pool: {id: organizerPool.id},
            payerRegistration: {id: other!.id}, beneficiaryRegistration: {id: subject!.id}});
        const rollback = new Error('Restore cancellation fixture');
        await expect(withLockedRegistration(event.resourceId, async function compareRegistrationCascade(manager) {
            const plan = await readEventRegistrationFinanceReview(manager, event.resourceId, {kind: 'remove', registrationIds: [subject!.id]});
            const removed = plan.registrations.find(row => row.registrationId === subject!.id)!;
            expect(removed.before).toEqual(expect.arrayContaining([expect.objectContaining({kind: 'own-invoice', sourceId: invoice.id})]));
            expect(removed.proposed).toEqual([]);
            expect(plan.pools.find(row => row.poolId === pool.id)).toMatchObject({removedInvoiceIds: [invoice.id], removedShareIds: [correction.id]});
            expect(plan.pools.find(row => row.poolId === organizerPool.id)).toMatchObject({removedTakeoverIds: [currentTakeover.id]});
            const peer = plan.registrations.find(row => row.registrationId === other!.id)!;
            expect(peer.before).toMatchObject([{kind: 'financial-participation', pool: {id: organizerPool.id}}]);
            expect(peer.proposed).toEqual([]);

            // Preview never removes invoice evidence. Compare the proposal with a real writer/readback on this disposable transaction.
            const invoices = manager.getRepository(EventInvoice);
            expect(await invoices.existsBy({id: invoice.id})).toBe(true);
            expect(await deleteRegistration(event.resourceId, subject!.id, manager)).toBe(true);
            const actual = await readEventRegistrationFinanceReview(manager, event.resourceId, {kind: 'remove', registrationIds: []});
            expect(actual.registrations.some(row => row.registrationId === subject!.id)).toBe(false);
            for (const row of actual.registrations) {
                const expected = plan.registrations.find(previous => previous.registrationId === row.registrationId)!.proposed;
                expect(row.before).toHaveLength(expected.length);
                expect(row.before).toEqual(expect.arrayContaining([...expected]));
            }
            const closed = await manager.getRepository(EventInvoicePool).findOneByOrFail({id: pool.id});
            expect(closed.calculationSnapshot).toEqual(pool.calculationSnapshot);
            expect(await invoices.existsBy({id: invoice.id})).toBe(false);
            expect(await invoices.existsBy({id: recorderOnly.id})).toBe(true);
            throw rollback;
        })).rejects.toBe(rollback);
        expect(await AppDataSource.getRepository(EventInvoice).existsBy({id: invoice.id})).toBe(true);
    }));

    /** Finance grouping uses actual retained records and the independent current Event placement. */
    it('groups own invoice pools inside their admitted Events and respects personal placement', withIntegrationDatabaseFixture(async function financeEventGroups() {
        const owner = profiles[0]!;
        const person = await persistIntegrationProfile({name: 'Personal Finance grouping'});
        const shown = await root('event', owner);
        const hidden = await root('event', owner);
        const privateEvent = await root('event', owner);
        const events = AppDataSource.getRepository(Event);
        await events.update(shown.resourceId, {archivedAt: new Date('2027-01-01T12:00:00Z'), title: 'Shown trip'});
        await events.update(hidden.resourceId, {title: 'Hidden trip'});
        await events.update(privateEvent.resourceId, {title: 'Private trip'});
        const visibility = AppDataSource.getRepository(EntityVisibilityPreference);
        await visibility.insert([shown, hidden].map(event => ({entityType: 'event', entityId: event.resourceId, profile: {id: person.id},
            visibility: event === shown ? 'SHOWN' : 'HIDDEN'})));

        // Each pool belongs to its actual registration. Ordinary Event Read is independent of retained Finance.
        for (const [index, event] of [shown, hidden, privateEvent].entries()) {
            await grant(event, person, [{capability: 'resource.read', responsibility: 'use', value: event === privateEvent ? 'deny' : 'allow'}]);
            const registration = await AppDataSource.getRepository(EventRegistration).save({
                event: {id: event.resourceId}, profile: {id: person.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            const pool = await AppDataSource.getRepository(EventInvoicePool).save({id: randomUUID(), event: {id: event.resourceId},
                name: 'Travel pool ' + index, assignAll: true});
            await AppDataSource.getRepository(EventInvoice).insert({pool: {id: pool.id}, registration: {id: registration.id}, amount: '8.00', status: 'NEW'});
        }
        const request = captureApiSessionAdmission(await persistIntegrationPermissionSession(person));
        const filter = {groupBy: 'event', type: 'finance', archived: 'exclude'} as const;
        const main = await readPreparedPermissionOwnContributionPage(request, filter);
        expect(main.sections).toEqual([{title: 'Shown trip', startDate: '2027-06-01', count: 1}, {count: 1}]);
        expect(main.groups?.map(group => group.title)).toEqual(['Travel pool 0', 'Travel pool 2']);
        expect(main.records.every(row => row.content.kind === 'own-invoice' || row.content.kind === 'financial-participation')).toBe(true);
        expect(main.nextCursor).toBeNull();

        const all = await readPreparedPermissionOwnContributionPage(request, {...filter, archived: 'include'});
        expect(all.sections).toEqual([{title: 'Shown trip', startDate: '2027-06-01', count: 1}, {count: 2}]);
        expect(all.groups?.slice(1).map(group => group.title).sort()).toEqual(['Travel pool 1', 'Travel pool 2']);

        const schedule = {type: 'finance', archived: 'exclude', scheduledFrom: '2027-06-02'} as const;
        const unscheduled = await readPreparedPermissionOwnContributionPage(request, schedule);
        expect(unscheduled.unscheduledGroups?.map(group => group.title).sort()).toEqual(['Travel pool 0', 'Travel pool 2']);
        expect((await readPreparedPermissionOwnContributionPage(request, {...schedule, time: 'timed'})).records).toEqual([]);
    }));

    /** Independent physical FKs must not turn a foreign Event's financial record into a retained own result. */
    it('keeps one Finance pool contiguous across the invoice and responsibility cursor boundaries', withIntegrationDatabaseFixture(async () => {
        const [owner, viewer] = profiles;
        const event = await root('event', owner!);
        const registration = await AppDataSource.getRepository(EventRegistration).save({event: {id: event.resourceId},
            profile: {id: viewer!.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const pool = await AppDataSource.getRepository(EventInvoicePool).save({id: randomUUID().toUpperCase(), event: {id: event.resourceId},
            name: 'Mixed commitments pool', assignAll: true});
        const ownerScope = {pool: {id: pool.id}, registration: {id: registration.id}};
        await AppDataSource.getRepository(EventInvoice).insert(Array.from({length: 20}, () => ({...ownerScope, amount: '8.00', status: 'NEW' as const})));
        await AppDataSource.getRepository(EventInvoiceShare).insert(Array.from({length: 21}, () => ({...ownerScope,
            baseShareAmount: 7, extraAmount: 0, invoiceCreditAmount: 0, paymentCreditAmount: 0, shareAmount: 7, isPaid: false})));

        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(viewer!));
        const query = {eventId: event.resourceId, groupBy: 'entity', type: 'finance', q: 'mixed commitments'} as const;
        const first = await readPreparedPermissionOwnContributionPage(admission, query);
        expect(first.groups).toEqual([{title: pool.name, eventTitle: 'event retained source', type: 'finance', count: 20}]);
        expect(first.records.map(row => row.content.kind)).toEqual(Array(20).fill('own-invoice'));
        expect(first.nextCursor).toBeTypeOf('string');
        const second = await readPreparedPermissionOwnContributionPage(admission, {...query, cursor: first.nextCursor!});
        expect(second.groups).toEqual(first.groups);
        expect(second.records.map(row => row.content.kind)).toEqual(Array(20).fill('financial-participation'));
        expect(second.nextCursor).toBeTypeOf('string');
        const last = await readPreparedPermissionOwnContributionPage(admission, {...query, cursor: second.nextCursor!});
        expect(last.groups).toEqual([{title: pool.name, eventTitle: 'event retained source', type: 'finance', count: 1}]);
        expect(last.records[0]?.content.kind).toBe('financial-participation');
        expect(last.nextCursor).toBeNull();
    }));

    it('refuses cross-Event pool registration containment before any complete own projection', withIntegrationDatabaseFixture(async () => {
        const [owner, viewer] = profiles;
        const event = await root('event', owner!);
        const foreign = await root('event', owner!);
        for (const reference of [event, foreign]) await AppDataSource.getRepository(EventRegistration).save({event: {id: reference.resourceId},
            profile: {id: viewer!.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const registration = await AppDataSource.getRepository(EventRegistration).findOneByOrFail({event: {id: foreign.resourceId}, profile: {id: viewer!.id}});
        const pool = await AppDataSource.getRepository(EventInvoicePool).save({id: randomUUID(), event: {id: event.resourceId}, name: 'Actual pool', assignAll: false});
        const share = await AppDataSource.getRepository(EventInvoiceShare).save({pool: {id: pool.id}, registration: {id: registration.id},
            baseShareAmount: 1, extraAmount: 0, invoiceCreditAmount: 0, paymentCreditAmount: 0, shareAmount: 1, isPaid: false});
        try {
            await expect(readPermissionOwnContributions(session(viewer!), event.resourceId)).rejects.toMatchObject({status: 503});
        } finally {
            await AppDataSource.getRepository(EventInvoiceShare).delete(share.id);
        }
        expect((await readPermissionOwnContributions(session(viewer!), event.resourceId)).records.map(row => row.kind)).toEqual(['event-registration']);
    }));
});
