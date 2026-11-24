/**
 * Exercises prepared normalized Overview and Event connection discovery through actual native adapters and storage.
 * Explicit personal, direct-Group and registration fixtures separate candidate eligibility from resource Read;
 * description Read restricts search before counting, grouping and pagination, then limits returned content.
 * Readable children retain their own cards when Event context is private. Admitted parent navigation keeps the
 * real physical UUID spelling, and ordinary cards use generated presentation contracts. Connection selectors
 * require both connection Uses, expose title-only context and bind their cursor to the captured Profile/search.
 * Tracked schema/case lifetime and the selected mixed-policy predecessors retain the existing budgets. These cases cover
 * prepared native reads and generated response validation; active route adoption remains a separate responsibility.
 */

import {generateUniqueId} from '../../src/backend/modules/lib/identity/generation';
import {randomUUID} from 'node:crypto';
import {canonicalUuid} from '../../src/common/lib/uuid';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import type {PermissionStoredDecision, PermissionResourceReference, SessionLike} from '../../src/types/server/PermissionTypes';

import type {OverviewQuery} from '../../src/types/server/UserTypes';

import type {TestIdentifierRow} from '../../src/types/tests/TestTypes';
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
import {readPermissionOverview, readPermissionOverviewViews} from '../../src/backend/modules/permissions/delivery/discovery';
import {readPermissionEventConnectionChoices, readPermissionEventPickerOptions} from '../../src/backend/modules/event/reading/discovery';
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
const overviewDescriptionCase = 'keeps denied descriptions out of Overview search until the reader gains description Read';
let overviewPaginationContext: Awaited<ReturnType<typeof prepareOverviewPagination>> | undefined;

/**
 * Project the supplied persisted full-account Profile into the minimal scalar actor input consumed by native discovery.
 * Retain its actual Profile UUID and owning numeric User ID; the caller must supply a Profile with its loaded User relation.
 * Return fresh nested objects so later mutation can challenge synchronous capture without changing the source row.
 * This projection creates no stored Session, cookie, account control or resource permission; the real read owner rechecks control.
 */
function actor(profile: Profile): SessionLike {
    return {profile: {id: profile.id}, auth: {user: {id: profile.user!.id}}};
}

/**
 * Build the existing owner/main Overview navigation with empty search, all types and first parent/child pages.
 * Apply the caller's partial scalar overrides last so cases can select hidden/participant regions, search or Event navigation explicitly.
 * Return ordinary source-owned query input rather than a page result or alternate page-size rule; production capture still validates and detaches it.
 */
function navigation(overrides: Partial<OverviewQuery> = {}): OverviewQuery {
    return {collection: 'owner', region: 'main', q: '', type: 'all', page: 1, childPage: 1, ...overrides};
}

/**
 * Persist a genuine root using the supplied owner/title, resource type and optional actual Event association.
 * Canonicalize the explicit UUID when provided or the existing random default, plus the shared concealed description and fixed June dates.
 * Return the saved physical reference from the lifecycle repository; production creation admission/default selection is outside this direct fixture helper.
 */
async function root(owner: Profile, title: string, type: PermissionResourceReference['resourceType'] = 'packing', eventId?: string,
    id: string = randomUUID()): Promise<PermissionResourceReference> {

    // Persist source-owned metadata with a concealed description so later search assertions can distinguish title visibility from independently allowed description content.
    const entity = await getRootRepository(AppDataSource.manager, type).save({id: canonicalUuid(id), title, description: 'concealed-needle',
        owner: {id: canonicalUuid(owner.id)}, startDate: '2027-06-01', endDate: '2027-06-03', ...(eventId ? {event: {id: canonicalUuid(eventId)}} : {})});
    return {resourceType: type, resourceId: entity.id} satisfies PermissionResourceReference;
}

/**
 * Persist this Profile's explicit personal fixture policy for the supplied real resource.
 * Find any existing header first so replacement retains its numeric identity, then prepare canonical/compiled fields through the shared production-backed factory.
 * Return the actual saved header for later corruption/restoration assertions. This direct physical fixture write supplies no normalized command admission or expected discovery result.
 */
async function personal(resource: PermissionResourceReference, profile: Profile, cells: readonly PermissionStoredDecision[]) {
    const repository = AppDataSource.getRepository(PermissionPersonalPolicy);

    // Retain an existing personal header identity before replacing its explicit canonical/compiled fixture fields.
    const existing = await repository.findOneBy({...resource, profile: {id: profile.id}});

    // Use the single production-backed policy factory for stored fields; this fixture path does not compute discovery authority.
    return repository.save({...existing, ...resource, profile: {id: profile.id}, policyData: inlinePolicyData(resource.resourceType, cells)});
}

/**
 * Create a genuine direct local Group policy for the supplied resource and explicit fixture cells.
 * Prepare canonical/compiled fields through the common factory, then persist this Profile's actual Group membership.
 * Empty cells deliberately retain eligibility without ordinary Read; effective permission and final discovery projection remain production read responsibilities.
 */
async function group(resource: PermissionResourceReference, profile: Profile, cells: readonly PermissionStoredDecision[]) {
    const policy = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), ...resource, name: 'Discovery group',
        policyData: inlinePolicyData(resource.resourceType, cells)});

    // Persist real direct membership independently from the Group policy cells, including an intentionally empty policy.
    await AppDataSource.getRepository(PermissionGroupMember).save({groupId: policy.id, profileId: profile.id});
}

/**
 * Prepare a fresh mixed-policy predecessor before the selected pagination or description-search case.
 * Persist independent owner/reader accounts, one read-denied personal root and one empty-Group root, then twenty-five allowed roots in explicit title order.
 * The final allowed root uses a direct Group while the first twenty-four use personal headers, preserving both candidate paths across the page boundary.
 * Return the reader and saved allowed references; actual permission filtering/counts/search remain with production discovery.
 */
async function prepareOverviewPagination() {
    const owner = await persistIntegrationProfile();
    const reader = await persistIntegrationProfile();

    // Keep read-denied personal and empty-Group roots as eligible negative controls ahead of the allowed titles.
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

describe('staged normalized overview discovery',

    /**
     * Register prepared discovery scenarios over real actor admission, permission relations and bounded source-owned Overview/selector queries.
     * Share guarded schema and tracked case drains. Prepare the larger predecessor only for the selected pagination or description-search case.
     * The cases distinguish membership, ordinary/description Read, parent disclosure, private visibility and title-only connection authority.
     * They invoke native adapters and response validators rather than installing route adoption or supplying an independent discovery implementation.
     */
    () => {
        beforeAll(

            /**
             * Initialize the guarded disposable integration schema through the existing fixture tracker before discovery fixtures are created.
             * Await its actual preparation under the original 300 second hook budget.
             * This hook supplies no actor, permission header or case-specific pagination result.
             */
            async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
        beforeEach(

            /**
             * Drain prior registered work and clear the retained pagination predecessor before this Vitest task begins.
             * Match the exact pagination or description-search case before preparing its separate real mixed-policy roots.
             * Preserve the existing hook/case budgets and fixture ownership without moving setup into timed assertions or reusing another case's context.
             */
            async ({task}) => {
                await drainIntegrationDatabaseFixtures();

                // Clear the preceding case's retained predecessor after its registered work has drained.
                overviewPaginationContext = undefined;

                // Track preparation through hook failure, and keep the actual reader/search budget unchanged.
                if (task.name === overviewPaginationCase || task.name === overviewDescriptionCase) {
                    overviewPaginationContext = await withIntegrationDatabaseFixture(prepareOverviewPagination)();
                }
            });
        afterEach(drainIntegrationDatabaseFixtures);
        afterAll(

            /**
             * Drain all registered discovery fixture callbacks before closing the actual integration datasource.
             * Keep the existing sequential teardown and let the shared owner handle outstanding registered work and connection lifetime.
             * This hook adds no schema reversal, query substitution or case-specific source repair.
             */
            async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

        /**
         * Persist actual Events with two mandatory connection Uses, including a deny control and literal wildcard title, without ordinary resource Read.
         * Require bounded title-only choices, escaped literal search, denied ordinary page entry, anonymous refusal and the generated picker envelope with independently selected context.
         * Reject the explicit date/archive filters, then create enough allowed Events for a twenty-five-row page plus one terminal lookahead result.
         * Require Profile/search-bound cursor refusal on changed input; real query/filter/cursor owners supply every returned value.
         */
        it('searches only authorized connection titles without ordinary Read or hidden description/calendar predicates', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const reader = await persistIntegrationProfile();
            const hidden = await root(owner, 'A denied connection', 'event');
            const allowed = await root(owner, 'B visible connection', 'event');
            const literal = await root(owner, 'C literal%_! connection', 'event');

            // Keep both mandatory connection Uses explicit so allowing just one cannot make the denied Event selectable.
            const uses: PermissionStoredDecision[] = [
                {capability: 'connections.read', responsibility: 'use', value: 'allow'},
                {capability: 'connections.manage', responsibility: 'use', value: 'allow'}];
            await personal(hidden, reader, [uses[0]!, {...uses[1]!, value: 'deny'}]);
            await personal(allowed, reader, uses);
            await personal(literal, reader, uses);

            // Read actual title-only choices under the minimal admitted actor while ordinary Event Read remains independently denied.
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

            // Compare the actual first twenty-five choices with one remaining terminal row, then challenge search and Profile cursor binding.
            const firstPage = await readPermissionEventPickerOptions({}, identity);
            expect(firstPage.items).toHaveLength(25);
            expect(firstPage.nextCursor).toEqual(expect.any(String));
            const lastPage = await readPermissionEventPickerOptions({cursor: firstPage.nextCursor}, identity);
            expect(lastPage.items.map(item => item.title)).toEqual(['D paged 23']);
            expect(lastPage.nextCursor).toBeNull();
            await expect(readPermissionEventPickerOptions({q: 'changed', cursor: firstPage.nextCursor}, identity)).rejects.toMatchObject({status: 400});
            await expect(readPermissionEventPickerOptions({cursor: firstPage.nextCursor}, actor(owner))).rejects.toMatchObject({status: 400});
        }));

        /**
         * Consume the exact tracked predecessor prepared for this shared named case and require authorization before its twenty-four-card page limit.
         * Twenty-five readable roots must determine all counts; the denied personal and empty-Group candidates must not consume a slot, and page two must contain the Group-backed final root.
         * Require descriptions and each raw lifecycle/source key absent. The separately named case proves description-search privacy on the same fixture shape.
         */
        it(overviewPaginationCase, withIntegrationDatabaseFixture(async () => {

            // Require the exact named hook predecessor before making any page/search assertions; no result is fabricated when setup is absent.
            if (!overviewPaginationContext) throw new Error('Overview pagination predecessor was not prepared');
            const {reader, resources} = overviewPaginationContext;
            const session = actor(reader);
            const statements = vi.spyOn(AppDataSource.logger, 'logQuery');
            let first: Awaited<ReturnType<typeof readPermissionOverview>>[number];
            try {
                [first] = await readPermissionOverview({session, queries: [navigation()]});

                // Each normalized host validates its complete source family once for its card, description and Access relations.
                // Survey reaches Overview through its native owner and has no compiled source probe.
                const normalizedHosts = ['activity', 'packing', 'drivers', 'event'] as const;
                const sourceProbes = statements.mock.calls.map(([sql]) => sql).filter(sql => sql.includes('MAX(f.invalidCompiled)'));
                expect(sourceProbes).toHaveLength(normalizedHosts.length);
                const driver = AppDataSource.driver;
                for (const host of normalizedHosts) {
                    const table = getRootRepository(AppDataSource.manager, host).metadata.tableName;
                    const root = `${driver.escape(table)} ${driver.escape('scopeRoot')}`;
                    expect(sourceProbes.filter(sql => sql.includes(root)), host).toHaveLength(1);
                }
            } finally {
                statements.mockRestore();
            }
            expect(first).toMatchObject({collectionTotal: 25, regionTotal: 25, matchingTotal: 25, cardTotal: 25, pageSize: 24});
            expect(first.items.map(item => item.title)).toEqual(Array.from({length: 24}, (_, index) => `Visible ${String(index).padStart(2, '0')}`));
            expect(first.items.every(item => !Object.hasOwn(item, 'description'))).toBe(true);
            for (const key of ['archiveSnapshot', 'contextEvents', 'visibility']) expect(Object.hasOwn(first, key)).toBe(false);

            // The second page must expose the independently allowed Group-backed root that follows the twenty-four personal roots.
            const [second] = await readPermissionOverview({session, queries: [navigation({page: 2})]});
            expect(second.items.map(item => item.id)).toEqual([resources[24]!.resourceId]);
        }));

        /** Check search privacy before and after one actual Personal policy change across the same wide candidate shape. */
        it(overviewDescriptionCase, withIntegrationDatabaseFixture(async () => {
            if (!overviewPaginationContext) throw new Error('Overview description-search predecessor was not prepared');
            const {reader, resources} = overviewPaginationContext;
            const session = actor(reader);

            // A concealed description cannot influence matching until its own Read is explicitly present on the selected root.
            const [hiddenMatch] = await readPermissionOverview({session, queries: [navigation({q: 'concealed-needle'})]});
            expect(hiddenMatch).toMatchObject({collectionTotal: 25, matchingTotal: 0, cardTotal: 0, items: []});

            // Replace exactly one real header with description Read and require only that root to become searchable by the concealed text.
            await personal(resources[0]!, reader, [reading, description]);
            const [allowedMatch] = await readPermissionOverview({session, queries: [navigation({q: 'concealed-needle'})]});
            expect(allowedMatch).toMatchObject({matchingTotal: 1, cardTotal: 1});
            expect(allowedMatch.items).toHaveLength(1);
            expect(allowedMatch.items[0]).toMatchObject({id: resources[0]!.resourceId, description: 'concealed-needle'});
        }));

        /**
         * Persist an uppercase-requested Event and independently observe its saved physical key before creating readable Packing/Drivers children under a denied parent.
         * Require both child cards with cleared parent navigation and no private parent identity/title/context; validate the generated region and its explicit capability/archive omissions.
         * Grant the Event its own Read, then require one grouped parent card with two children and selected-child navigation retaining the actual saved Event spelling.
         * Description remains absent in these fixtures, and the ordinary unarchived wire cards acquire no fabricated capability or inherited-archive fields.
         */
        it('keeps an independently readable child when its parent is private and groups only independently readable eligible parents', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const reader = await persistIntegrationProfile();
            const requestedEventId = randomUUID().toUpperCase();
            const suppliedEvent = await root(owner, 'Private Event title', 'event', undefined, requestedEventId);

            // Direct fixture writes use the shared canonical admission. Observe the physical key independently
            // while retaining the original uppercase navigation input for the actual page read below.
            const storedEvent = await getRootRepository(AppDataSource.manager, 'event').createQueryBuilder('storedEvent')
                .select('storedEvent.id', 'id').where({id: suppliedEvent.resourceId}).getRawOne<TestIdentifierRow>();
            if (!storedEvent) throw new Error('Actual uppercase Event fixture missing');
            expect(storedEvent.id).toBe(canonicalUuid(requestedEventId));
            const event = {...suppliedEvent, resourceId: storedEvent.id};

            // Give each child its own Read while explicitly denying the actual Event parent, retaining their independent disclosure boundary.
            const first = await root(owner, 'Readable child one', 'packing', event.resourceId);
            const second = await root(owner, 'Readable child two', 'drivers', event.resourceId);

            // These fresh resource/reader pairs have no headers to replace; seed their policies in one ORM batch.
            await AppDataSource.getRepository(PermissionPersonalPolicy).save([
                {...first, profile: {id: reader.id}, policyData: inlinePolicyData(first.resourceType, [reading])},
                {...second, profile: {id: reader.id}, policyData: inlinePolicyData(second.resourceType, [reading])},
                {...event, profile: {id: reader.id}, policyData: inlinePolicyData(event.resourceType, [{...reading, value: 'deny'}])},
            ]);
            const session = actor(reader);

            // Treat unreadable parent selection as ordinary child discovery without returning its filter value, identity or title.
            const [privateParent] = await readPermissionOverview({session, queries: [navigation({eventId: event.resourceId})]});
            expect(privateParent).toMatchObject({collectionTotal: 2, cardTotal: 2});
            expect(privateParent.query.eventId).toBeUndefined();
            expect(privateParent.event).toBeUndefined();
            expect(privateParent.items.map(item => item.id).sort()).toEqual([first.resourceId, second.resourceId].sort());
            for (const item of privateParent.items) {
                expect(Object.hasOwn(item, 'eventId')).toBe(false);
                expect(Object.hasOwn(item, 'eventContext')).toBe(false);
            }

            // Inspect the complete serialized ordinary result as well as card fields so no private parent identity or title remains in navigation.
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

            // Only the private parent's lifecycle changes. Independently readable children must retain their placement and counts.
            await getRootRepository(AppDataSource.manager, 'event').update(event.resourceId, {archivedAt: new Date()});
            const [privateArchiveMain, privateArchiveHidden] = await readPermissionOverviewViews({session,
                queries: [navigation(), navigation({region: 'hidden'})]});
            expect(privateArchiveMain).toMatchObject({totalEntities: 2, hiddenEntities: 0, totalCards: 2});
            expect(privateArchiveMain!.items.map(item => item.id).sort()).toEqual([first.resourceId, second.resourceId].sort());
            expect(privateArchiveHidden).toMatchObject({totalCards: 0, items: []});

            // Once the parent becomes readable, the ordinary inherited placement is visible again.
            await personal(event, reader, [reading]);
            const [readableArchive] = await readPermissionOverviewViews({session, queries: [navigation({region: 'hidden'})]});
            expect(readableArchive).toMatchObject({hiddenEntities: 3, totalCards: 1});
            await getRootRepository(AppDataSource.manager, 'event').update(event.resourceId, {archivedAt: null});

            // Read the independently admitted Event as the single representative of its two eligible children.
            const [grouped] = await readPermissionOverview({session, queries: [navigation()]});
            expect(grouped).toMatchObject({collectionTotal: 3, matchingTotal: 3, cardTotal: 1});
            expect(grouped.items).toHaveLength(1);
            expect(grouped.items[0]).toMatchObject({id: event.resourceId, overview: {total: 2, matching: 2}});

            // Resolve the original uppercase navigation alias to the separately observed physical parent key on the actual child page.
            const [children] = await readPermissionOverview({session, queries: [navigation({eventId: requestedEventId})]});
            expect(children).toMatchObject({childTotal: 2, event: {id: event.resourceId}});
            expect(children.query.eventId).toBe(storedEvent.id);
            expect(children.items.every(item => item.eventContext?.title === 'Private Event title')).toBe(true);
            expect(children.items.every(item => !Object.hasOwn(item, 'description'))).toBe(true);
        }), 10_000);

        /**
         * Show Access-only navigation for a genuine Group manager without ordinary Read. A Group without
         * management qualifies for neither this entry nor an ordinary card. Ordinary search and counts
         * must remain independent, and the title-only entry supplies no other saved content.
         */
        it('prepares bounded Access-only Overview entries without widening ordinary cards', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const manager = await persistIntegrationProfile();
            const managementOnly = await root(owner, 'Qualified permission manager');
            const ordinary = await root(owner, 'Ordinary content');
            const unqualified = await root(owner, 'Empty group');
            const sharing = {...description, responsibility: 'share', value: 'allow'} as const;
            await group(managementOnly, manager, [sharing]);
            await group(ordinary, manager, [reading, sharing]);
            await group(unqualified, manager, []);
            const session = actor(manager);

            // The ordinary result contains only the readable card. The Access panel has the exact manager candidate.
            const [overview] = await readPermissionOverviewViews({session, queries: [navigation()]});
            expect(contractValidator('OverviewRegion')(overview)).toBe(true);
            expect(overview).toMatchObject({totalEntities: 1, totalCards: 1,
                accessPagination: {page: 1, hasPrevious: false, hasNext: false},
                accessEntries: [{resource: managementOnly, title: 'Qualified permission manager'}]});
            expect(overview!.items.map(item => item.id)).toEqual([ordinary.resourceId]);
            expect(JSON.stringify(overview)).not.toContain(unqualified.resourceId);

            // Unreadable descriptions do not grant a search hit in either result.
            const [hiddenSearch] = await readPermissionOverviewViews({session, queries: [navigation({q: 'concealed-needle'})]});
            expect(hiddenSearch).toMatchObject({totalCards: 0, accessEntries: []});
        }));

        /**
         * Traverse repeated titles on an independent bounded Access pager. A literal exact-title search
         * cannot separate these fixtures. Public ordinary Read and a named management Deny exclude
         * their respective control roots before the Access page offset and one-row lookahead.
         */
        it('pages Access-only entries across duplicate titles without counting ordinary or denied roots', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const manager = await persistIntegrationProfile();
            const title = 'An identical title';
            const eligible = Array.from({length: 26}, () => randomUUID()).sort();
            const denied = randomUUID();
            const publicRoot = randomUUID();

            // Batch fixture writes retain real personal policies, public audience Read and stable physical rows.
            await getRootRepository(AppDataSource.manager, 'packing').insert([...eligible, denied, publicRoot]
                .map(id => ({id, title, owner: {id: owner.id}})));
            const share = {capability: 'resource.read', responsibility: 'share'} as const;
            await AppDataSource.getRepository(PermissionPersonalPolicy).insert([...eligible, denied, publicRoot].map(resourceId => ({
                resourceType: 'packing', resourceId, profile: {id: manager.id},
                policyData: inlinePolicyData('packing', [{...share, value: resourceId === denied ? 'deny' : 'allow'}]),
            })));
            await AppDataSource.getRepository(PermissionAudiencePolicy).insert({resourceType: 'packing', resourceId: publicRoot,
                audience: 'everyone', policyData: inlinePolicyData('packing', [reading])});

            // Ordinary cards independently clamp at one page. Access changes only its own offset, entries and navigation facts.
            const session = actor(manager);
            const queries = [navigation({type: 'packing', q: title})];
            const [first] = await readPermissionOverviewViews({session, queries});
            const [second] = await readPermissionOverviewViews({session, queries, accessPage: 2});
            expect(contractValidator('OverviewRegion')(first)).toBe(true);
            expect(contractValidator('OverviewRegion')(second)).toBe(true);
            expect(first).toMatchObject({page: 1, totalEntities: 1, totalCards: 1, hasNext: false,
                accessPagination: {page: 1, hasPrevious: false, hasNext: true}});
            expect(second).toMatchObject({page: 1, totalEntities: 1, totalCards: 1, hasNext: false,
                accessPagination: {page: 2, hasPrevious: true, hasNext: false}});
            expect(first!.items.map(item => item.id)).toEqual([publicRoot]);
            expect(second!.items).toEqual(first!.items);
            expect(first!.accessEntries!.map(entry => entry.resource.resourceId)).toEqual(eligible.slice(0, 24));
            expect(second!.accessEntries!.map(entry => entry.resource.resourceId)).toEqual(eligible.slice(24));
        }));

        /**
         * Register the actual reader for an Event and persist that Profile's HIDDEN preference before any participant Read exists.
         * Require no discovery result from eligibility/preference alone, then add the real participant-audience Read policy.
         * Require hidden counts and one hidden-region card while the main region remains empty; private placement neither grants description Read nor becomes a resource grant.
         */
        it('keeps participation as eligibility and preserves private placement without promoting preferences to Read', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const reader = await persistIntegrationProfile();
            const event = await root(owner, 'Registered Event', 'event');

            // Persist actual registration eligibility and private placement before introducing any policy that grants the Event Read.
            await AppDataSource.getRepository(EventRegistration).save({event: {id: event.resourceId}, profile: {id: reader.id},
                arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            await AppDataSource.getRepository(EntityVisibilityPreference).save({entityType: 'event', entityId: event.resourceId,
                profile: {id: reader.id}, visibility: 'HIDDEN'});
            const session = actor(reader);
            const [denied] = await readPermissionOverview({session, queries: [navigation({collection: 'participant', region: 'hidden'})]});
            expect(denied).toMatchObject({collectionTotal: 0, hiddenTotal: 0, items: []});

            // Only this actual participant-audience policy admits the registered Event; its existing HIDDEN placement still selects the private region.
            await AppDataSource.getRepository(PermissionAudiencePolicy).save({...event, audience: 'participant', policyData: inlinePolicyData('event', [reading])});
            const [main, hidden] = await readPermissionOverview({session, queries: [navigation({collection: 'participant'}),
                navigation({collection: 'participant', region: 'hidden'})]});
            expect(main).toMatchObject({collectionTotal: 1, hiddenTotal: 1, regionTotal: 0, items: []});
            expect(hidden.items).toMatchObject([{id: event.resourceId, visibility: 'hidden', overviewHidden: true}]);
            expect(hidden.items[0]).not.toHaveProperty('description');
        }));

        /**
         * Start native discovery with a reader/navigation input, mutate both caller objects immediately, and require the captured original query/actor result.
         * Challenge foreign-account Profile control and missing identity separately with their explicit 403/401 outcomes.
         * Corrupt one selected policy layout and require 503 despite local Read, restoring its real policy data in finally.
         * Finally retain only named Event Read plus child acceptance and require the nonparticipant's collection to contain that Event alone, with no invented child membership.
         */
        it('captures navigation/control and refuses incomplete selected sources instead of returning an empty result', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const reader = await persistIntegrationProfile();
            const event = await root(owner, 'Inherited Event', 'event');
            const packing = await root(owner, 'Inherited Packing', 'packing', event.resourceId);
            const policy = await personal(packing, reader, [reading]);
            const session = actor(reader);
            const query = navigation();

            // Start real native discovery before mutating both caller navigation and actor objects, exposing the synchronous-capture boundary.
            const pending = readPermissionOverview({session, queries: [query]});
            query.q = 'no-result';
            query.page = 2;
            session.profile!.id = owner.id;
            session.auth!.user!.id = owner.user!.id;

            // Require the saved reader's original result and query, then reject mismatched account control and completely absent identity independently.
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
