/**
 * Exercises the prepared permission subsystem's real compiled-source loading against guarded disposable storage.
 * The cases keep physical root/Profile identities, Event registration, direct Group selection and child acceptance
 * separate, then compare complete source facts with detailed point/batch and selected relational authorization results.
 * Ordinary UUID, retained text/collation and deliberately malformed fixtures retain their actual database admission;
 * the transport case forwards real queries before varying only supported numeric header representations.
 * Shared schema preparation and registered case drains bound this file's lifetime. Repeatable-read cases compare
 * an already pinned snapshot with separately committed changes; no alternate policy reader, HTTP Session, active
 * legacy-route cutover or persistent source repair is supplied by these test definitions.
 */

import {generateUniqueId} from '../../src/backend/modules/lib/identity/generation';
import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {QueryFailedError, QueryResult} from 'typeorm';
import {canonicalUuid} from '../../src/common/lib/uuid';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {
    PermissionAudiencePolicy,
} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {
    PermissionPersonalPolicy,
} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../../src/backend/modules/database/entities/permissions/PermissionGroupMember';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {
    readCompiledPermissionInputsOnManager, withLockedPermissionWrite,
} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {getMigrationColumnStorage} from '../../src/backend/modules/database/utils/migrations/columns';
import {loadFullPermissionSourcesForTest} from '../keywords/permissionSourceKeywords';
import {
    evaluatePermissionBatch, evaluatePermissions, withPermissionQuery,
} from '../../src/backend/modules/permissions/evaluation/evaluator';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {PERMISSION_MAX_COMPILED_BYTES} from '../../src/backend/modules/permissions/evaluation/compilation';
import type {PermissionCompiledSourceRead, PermissionCompiledSourceTransportRow, PermissionRecipient, PermissionResourceReference, PermissionSourceLoad} from '../../src/types/server/PermissionTypes';
import settings from '../../src/backend/modules/settings';

import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {createPackingItemEntity} from '../factories/integrationEntityFactory';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

const read = {capability: 'resource.read' as const, responsibility: 'use' as const};

/**
 * Persist one genuine root for the supplied resource type and owner through the shared lifecycle repository.
 * Use the caller's supplied UUID when present, otherwise generate one; attach an Event relation only for a truthy eventId.
 * Return the saved physical root identity as a typed reference, including Survey fixtures outside current operational adoption.
 * This helper supplies common title/date data and adds no explicit source snapshot, permission or participation operation.
 */
async function resource(type: PermissionResourceReference['resourceType'], ownerId: string, eventId?: string, suppliedId?: string) {

    // Resolve the actual feature root repository and persist caller-owned identity/relations before exposing its saved reference.
    const root = await getRootRepository(AppDataSource.manager, type).save({id: suppliedId ?? randomUUID(), owner: {id: ownerId},
        title: 'Source loading', startDate: '2027-06-01', endDate: '2027-06-03', ...(eventId ? {event: {id: eventId}} : {})});
    return {resourceType: type, resourceId: root.id} satisfies PermissionResourceReference;
}

/**
 * Load complete source evidence for the ordered resources and one explicit recipient on a real repeatable-read transaction.
 * Delegate all declared-pair requests and inspection projection to the shared production-backed test keyword on that manager.
 * Return its actual ordered success/failure results after transaction completion; this helper neither caches authority nor repairs missing evidence.
 */
function load(resources: readonly PermissionResourceReference[], recipient: PermissionRecipient) {
    return AppDataSource.transaction('REPEATABLE READ',

        /**
         * Load the caller's complete requested source evidence on the actual manager supplied by this repeatable-read transaction.
         * Forward resources and recipient to the shared production-backed keyword and return its real promise unchanged.
         * The transaction owner finishes commit/rollback and release; this callback opens no second source lifetime.
         */
        manager => loadFullPermissionSourcesForTest(resources, recipient, manager));
}

/**
 * Require one possibly absent source result to be complete before an assertion consumes its facts.
 * First emit the explicit status matcher, then throw for absent/failed input so TypeScript and later assertions cannot treat it as usable evidence.
 * Return the actual source facts unchanged; no empty source, default grant or copied substitute is created.
 */
function complete(result: PermissionSourceLoad | undefined) {
    expect(result?.status).toBe('complete');
    if (!result || result.status !== 'complete') throw new Error('Expected complete source facts');
    return result.facts;
}

/**
 * Persist a real EventRegistration for the supplied Event and Profile with the fixed June arrival/departure range.
 * Use the actual registration repository so participant facts come from their proper persistence owner rather than local assignments or policy headers.
 * Await the write unchanged; the surrounding case owns actors, root lifetime and any snapshot boundary.
 */
async function register(eventId: string, profileId: string) {
    await AppDataSource.getRepository(EventRegistration).save({event: {id: eventId}, profile: {id: profileId},
        arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
}

describe('complete permission source loading',

    /**
     * Register source-loading scenarios over the actual compiled persistence reader and detailed authorization facades.
     * Share guarded schema initialization and drain registered work before/after each case; each case callback creates the identities and graph needed by its assertions.
     * The definitions cover identity qualification, Event association, transport decoding, snapshot freshness and controlled incomplete/unavailable failures.
     * They do not adopt the dormant normalized model into active legacy routes or execute an alternate canonical-policy reader.
     */
    () => {
        beforeAll(

            /**
             * Initialize the guarded integration schema through the existing fixture tracker before source fixtures are created.
             * Await the real initializer under the existing 300 second setup budget so timeout ownership remains with the shared tracker.
             * No case-specific root, historical collation or substitute query result is installed by this hook.
             */
            async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
        beforeEach(drainIntegrationDatabaseFixtures);
        afterEach(drainIntegrationDatabaseFixtures);
        afterAll(

            /**
             * Drain every registered source-loading fixture before closing the actual integration datasource.
             * Await the shared tracker's actual registered-work completion before requesting datasource closure; no extra cancellation or retry is introduced.
             * Case-owned column/query/settings restoration remains in each actual case; this hook performs no additional schema repair.
             */
            async () => {
                await drainIntegrationDatabaseFixtures();
                await closeIntegrationDatabase();
            });

        /**
         * Exercise six actual identity-source boundaries with uppercase caller aliases and deliberately accented writes.
         * Canonical ASCII storage must reject every accented write without partial root/source rows or damaged setup parents.
         * Canonicalize positive fixture writes, then require uppercase point/batch and relational inputs to retain attribution and the Group deny's unavailable outcome.
         * Keep exact successful/attempted root evidence and remove this iteration's policy/Group/acceptance/root rows before the next source scan.
         */
        it('keeps owner, personal, Event and membership identity matching equivalent without expanding UUID aliases', withIntegrationDatabaseFixture(async () => {
            const original = await persistIntegrationProfile();
            const actor = await AppDataSource.getRepository(Profile).save({id: `a${randomUUID().slice(1)}`,
                name: 'Identity comparison viewer', user: {id: original.user!.id}});
            const owner = await persistIntegrationProfile();
            const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: actor.id};

            // Keep six independently stored identity boundaries explicit so the same spelling challenge reaches each real owner.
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

                    /**
                     * Admit this iteration's uppercase UUID through the shared utility before a direct ORM write, or retain a deliberately accented rejected value.
                     * Positive fixture storage stays canonical; independent uppercase read inputs below exercise caller alias admission.
                     * The accented form reaches actual native storage unchanged so its rejection cannot be mistaken for a test-side validation failure.
                     */
                    const spelling = (value: string) => uppercase ? canonicalUuid(value.toUpperCase()) : `á${value.slice(1)}`;

                    /**
                     * Persist and account for one actual root in the current identity-matrix fixture.
                     * Record its supplied UUID before awaiting creation so a native refusal can still be checked for absence; retain successful references and canonical expected owners.
                     * Return the genuine saved reference for subsequent source setup, with the surrounding finally deleting successful roots in reverse dependency order.
                     */
                    async function createRoot(type: PermissionResourceReference['resourceType'], ownerId: string, eventId?: string) {

                        // Track the attempted identity before the real INSERT, retaining both absent failed roots and surviving setup parents for assertions.
                        const suppliedId = `a${randomUUID().slice(1)}`;
                        attemptedRoots.push({resourceType: type, resourceId: suppliedId});
                        const reference = await resource(type, ownerId, eventId, suppliedId);
                        roots.push(reference);
                        expectedOwners.set(reference.resourceId, canonicalUuid(ownerId));
                        return reference;
                    }

                    /**
                     * Build the current identity-matrix variant using actual root, registration, policy or direct-membership persistence.
                     * Vary only the selected owner/Event owner, personal Profile, associated Event, Group member or registration identity through this iteration's admission function.
                     * Track created roots and policy/Group keys for exact failure evidence and cleanup; return the target Packing reference when preparation succeeds.
                     * Database FK/ASCII admission is retained, and no service result or expected permission decision is mocked.
                     */
                    async function prepare(): Promise<PermissionResourceReference> {

                        // Construct only the selected rejected/canonical source boundary; independent root/actor relations remain genuine database evidence.
                        if (testCase.kind === 'owner') return createRoot('packing', spelling(actor.id));

                        // Let the participant audience depend on one actual EventRegistration whose Profile identity carries this iteration's challenge.
                        if (testCase.kind === 'registration') {
                            const event = await createRoot('event', owner.id);
                            const target = await createRoot('packing', owner.id, event.resourceId);
                            const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...target, audience: 'participant',
                                policyData: inlinePolicyData('packing', [{...read, value: 'allow'}])});
                            policies.push(policy.id);
                            await register(event.resourceId, spelling(actor.id));
                            return target;
                        }

                        // Challenge either the Event owner or child Event FK while retaining actual child acceptance for the requested pair.
                        if (testCase.kind === 'eventOwner' || testCase.kind === 'eventReference') {
                            const event = await createRoot('event', testCase.kind === 'eventOwner' ? spelling(actor.id) : actor.id);
                            const target = await createRoot('packing', owner.id,
                                testCase.kind === 'eventReference' ? spelling(event.resourceId) : event.resourceId);
                            await AppDataSource.getRepository(PermissionAcceptance).save({...target, ...read});
                            return target;
                        }
                        const target = await createRoot('packing', owner.id);

                        // Place the challenged Profile identity on the real personal allow header, retaining its generated numeric key for cleanup.
                        if (testCase.kind === 'personal') {
                            const policy = await AppDataSource.getRepository(PermissionPersonalPolicy).save({...target, profile: {id: spelling(actor.id)},
                                policyData: inlinePolicyData('packing', [{...read, value: 'allow'}])});
                            personalPolicies.push(policy.id);
                            return target;
                        }
                        const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...target, audience: 'everyone',
                            policyData: inlinePolicyData('packing', [{...read, value: 'allow'}])});
                        policies.push(policy.id);

                        // A real direct Group deny must stay applicable to uppercase caller aliases; accented membership cannot enter canonical storage.
                        const group = await AppDataSource.getRepository(PermissionGroup).save({...target,
                            id: `a${randomUUID().slice(1)}`, name: 'Policy parent identity',
                            policyData: inlinePolicyData('packing', [{...read, value: 'deny'}])});
                        groups.push(group.id);

                        // Insert this new membership without a composite-key lookup, so malformed Profile text reaches the column's actual write admission.
                        await AppDataSource.getRepository(PermissionGroupMember).insert({groupId: group.id,
                            profileId: testCase.kind === 'groupMember' ? spelling(actor.id) : actor.id});
                        return target;
                    }

                    /**
                     * Check the exact attempted roots and actor after this iteration's real persistence succeeds or rejects.
                     * Failed inserts must leave no root, while legitimate setup parents retain their canonical owner and title.
                     * These observations share no source evaluator and never repair the fixture before evidence is checked.
                     */
                    async function expectRootEvidence(): Promise<void> {
                        for (const attempted of attemptedRoots) {
                            const saved = roots.some(reference => reference.resourceId === attempted.resourceId);
                            expect(await getRootRepository(AppDataSource.manager, attempted.resourceType).countBy({id: attempted.resourceId}))
                                .toBe(saved ? 1 : 0);
                        }
                        for (const reference of roots) {
                            expect(await getRootRepository(AppDataSource.manager, reference.resourceType).findOneByOrFail({id: reference.resourceId}))
                                .toMatchObject({id: canonicalUuid(reference.resourceId), ownerId: expectedOwners.get(reference.resourceId), title: 'Source loading'});
                        }
                        expect(await AppDataSource.getRepository(Profile).findOneByOrFail({id: actor.id}))
                            .toMatchObject({id: canonicalUuid(actor.id), name: 'Identity comparison viewer'});
                    }

                    try {

                        // Every UUID column uses canonical ASCII storage. Check each selected rejected boundary independently, without skipping later source families.
                        if (!uppercase) {
                            const rejectedWrite = prepare();
                            await expect(rejectedWrite, `Native ASCII UUID rejection at ${testCase.table}.${testCase.column}`)
                                .rejects.toBeInstanceOf(QueryFailedError);
                            await expect(rejectedWrite).rejects.toMatchObject({driverError: {errno: 1366}});
                            await expectRootEvidence();
                            if (testCase.kind === 'personal') expect(await AppDataSource.getRepository(PermissionPersonalPolicy).countBy(roots[0]!)).toBe(0);
                            if (testCase.kind === 'groupMember') expect(await AppDataSource.getRepository(PermissionGroupMember).countBy({groupId: groups[0]!})).toBe(0);
                            if (testCase.kind === 'registration') expect(await AppDataSource.getRepository(EventRegistration).countBy({event: {id: roots[0]!.resourceId}})).toBe(0);
                            continue;
                        }

                        // Read actual stored scalar identities before testing aliases, so case-insensitive SQL alone cannot conceal noncanonical fixture writes.
                        const target = await prepare();
                        await expectRootEvidence();
                        if (testCase.kind === 'eventOwner' || testCase.kind === 'eventReference' || testCase.kind === 'registration') {
                            expect(await getRootRepository(AppDataSource.manager, 'packing').findOneByOrFail({id: target.resourceId}))
                                .toMatchObject({eventId: canonicalUuid(roots[0]!.resourceId)});
                        }
                        if (testCase.kind === 'personal') {
                            expect(await AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail({id: personalPolicies[0]!}))
                                .toMatchObject({profileId: canonicalUuid(actor.id)});
                        }
                        if (testCase.kind === 'groupMember') {
                            expect(await AppDataSource.getRepository(PermissionGroupMember).findOneByOrFail({groupId: groups[0]!, profileId: actor.id}))
                                .toMatchObject({groupId: canonicalUuid(groups[0]!), profileId: canonicalUuid(actor.id)});
                        }
                        if (testCase.kind === 'registration') {
                            expect(await AppDataSource.getRepository(EventRegistration).findOneByOrFail({event: {id: roots[0]!.resourceId}, profile: {id: actor.id}}))
                                .toMatchObject({eventId: canonicalUuid(roots[0]!.resourceId), profileId: canonicalUuid(actor.id)});
                        }

                        // Caller aliases remain supported at every public read boundary while the ORM receives only canonical fixture identities.
                        const aliasedResource = {...target, resourceId: target.resourceId.toUpperCase()};
                        const aliasedRecipient: PermissionRecipient = {...recipient, profileId: actor.id.toUpperCase()};
                        const request = {resource: aliasedResource, recipient: aliasedRecipient, context: 'ordinary' as const, pairs: [read]};
                        const direct = await evaluatePermissions(request);
                        const batch = await evaluatePermissionBatch({recipient: aliasedRecipient, requests: [request]});
                        const sql = await withPermissionQuery({resourceType: 'packing', recipient: aliasedRecipient, context: 'ordinary', requiredPairs: [read]},

                            /**
                             * Bound the real Packing candidate relation to the current fixture's exact target ID using a parameterized predicate.
                             * Return the configured scope from its actual alias rather than computing expected authority or broadening to unrelated roots.
                             * The permission-query owner retains snapshot, complete-source validation and authorized-relation construction.
                             */
                            scope => scope.where(`${scope.alias}.id = :identityProbeId`, {identityProbeId: aliasedResource.resourceId}),

                            /**
                             * Count the actual relation after permission-query authorization has applied its required read pair.
                             * Return getCount's real database promise so the surrounding matrix can compare complete zero/one results with controlled failures.
                             * This consumer neither supplies an expected count nor catches unavailable/incomplete source evidence.
                             */
                            query => query.getCount());

                        // An applicable direct Group Deny defeats the Everyone Allow; all five other actual attribution paths retain their independent Allow.
                        const allowed = testCase.kind !== 'groupMember';
                        expect(direct).toMatchObject({status: 'complete', results: [{effectiveValue: allowed ? 'allow' : 'unavailable'}]});
                        expect(batch).toMatchObject({status: 'complete', entries: [{results: [{effectiveValue: allowed ? 'allow' : 'unavailable'}]}]});
                        expect(sql).toEqual({status: 'complete', value: allowed ? 1 : 0});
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
        }), 60_000);

        /**
         * Persist one real Event registration and linked Packing, Drivers and Activity roots alongside standalone Packing and Survey.
         * Require participant facts only for the Event and its three actual linked hosts, including correct shared Event evidence and empty accepted pairs.
         * Repeat the Event/linked read anonymously and require absent participation; Survey does not gain invented Event linkage.
         */
        it('uses D03 Event registration for each actual linked host and never for standalone or Survey roots', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const event = await resource('event', owner.id);

            // Create all three relationship-capable hosts under the same real Event and retain standalone/Survey controls outside that association.
            const linked = await Promise.all((['packing', 'drivers', 'activity'] as const)
                .map(type => resource(type, owner.id, event.resourceId)));
            const standalone = await resource('packing', owner.id);
            const survey = await resource('survey', owner.id);
            await register(event.resourceId, viewer.id);

            // Assert registration-derived participation in request order and verify linked Event provenance separately from local acceptance.
            const facts = (await load([event, ...linked, standalone, survey], {accountKind: 'fullAccount', profileId: viewer.id})).map(complete);
            expect(facts.map(fact => fact.participant)).toEqual([true, true, true, true, false, false]);
            for (const child of facts.slice(1, 4)) {
                expect(child.eventSource?.event).toMatchObject({resource: event, participant: true});
                expect(child.eventSource?.acceptedPairs).toEqual([]);
            }

            // Repeat the same physical associated roots without an actor so registration cannot become anonymous participation.
            const anonymous = (await load([event, ...linked], {accountKind: 'anonymous', profileId: null})).map(complete);
            expect(anonymous.every(fact => !fact.participant && !fact.eventSource?.event.participant)).toBe(true);
        }));

        /**
         * Give the viewer real ownership of an Event plus local Packing item attribution and assignment under another owner's linked child.
         * Load the child and require its owner to remain the actual child owner, its Event owner to remain the viewer and participation to remain false.
         * This separates registration-based participant facts from both ownership and real local assignment evidence.
         */
        it('keeps child ownership and local assignments separate from Participant and Event ownership', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const event = await resource('event', viewer.id);
            const child = await resource('packing', owner.id, event.resourceId);

            // Persist both real item attribution and assignment as negative controls for registration-based participant facts.
            const item = await AppDataSource.getRepository(PackingItem).save({...createPackingItemEntity(),
                entity: {id: child.resourceId}, profile: {id: viewer.id}});
            await AppDataSource.getRepository(PackingAssignment).save({entity: {id: child.resourceId}, item: {id: item.id}, profile: {id: viewer.id}});

            // Read the actual child and upstream owners without converting either ownership or local membership into participation.
            const facts = complete((await load([child], {accountKind: 'fullAccount', profileId: viewer.id}))[0]);
            expect(facts.participant).toBe(false);
            expect(facts.ownerProfileId).toBe(owner.id);
            expect(facts.eventSource?.event).toMatchObject({ownerProfileId: viewer.id, participant: false});
        }));

        /**
         * Persist one exact read-pair acceptance on a genuine Event-linked Packing child.
         * Load actual complete child facts and require that pair on the local association while the upstream Event has no further Event source.
         * The test checks stored association selection rather than inferring acceptance from an Event policy or recursive inheritance.
         */
        it('returns optional exact-pair selection only from the actual child association', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const event = await resource('event', owner.id);
            const child = await resource('packing', owner.id, event.resourceId);

            // Keep optional pair acceptance on the actual child association; the Event source remains a nonrecursive independent root.
            await AppDataSource.getRepository(PermissionAcceptance).save({...child, ...read});
            const facts = complete((await load([child], {accountKind: 'fullAccount', profileId: owner.id}))[0]);
            expect(facts.eventSource?.acceptedPairs).toEqual([read]);
            expect(facts.eventSource?.event.eventSource).toBeNull();
        }));

        /**
         * Persist actual audience, personal and Group Event headers plus five host roots and a repeated Event tail.
         * Lower only the configured transport page size, forward real queries and independently validate every numeric header against persisted keys before injecting string then number forms.
         * Require two chunks to retain the same Event header identities, one three-policy Event projection and ordered complete results for every request.
         * Compare detailed point results for an associated child, Survey and the repeated Event; restore query method and batch size through their existing finally boundaries.
         */
        it('keeps numeric shared Event headers stable across mixed-root and single-root transport chunks', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
            const event = await resource('event', owner.id);
            const description = {capability: 'description.read', responsibility: 'use'} as const;
            const everyone = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...event, audience: 'everyone',
                policyData: inlinePolicyData('event', [{...read, value: 'allow'}, {...description, value: 'allow'}])});
            const personal = await AppDataSource.getRepository(PermissionPersonalPolicy).save({...event, profile: {id: viewer.id},
                policyData: inlinePolicyData('event', [{...description, value: 'deny'}])});

            // Build an independent persisted-key oracle before observing or rewriting any raw driver header representation.
            const expectedHeaders = new Map<string, Set<string>>([
                ['audience', new Set([String(everyone.id)])], ['personal', new Set([String(personal.id)])],
            ]);
            const group = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), ...event, name: 'Shared Event group',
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

            // Retain actual returned chunk headers and the original batch-size setting before the bounded transport experiment.
            const chunkHeaders: PermissionCompiledSourceTransportRow[][] = [];
            const originalBatchSize = settings.value.permissionSourceBatchSize;
            settings.value.permissionSourceBatchSize = types.length;
            let stored: PermissionCompiledSourceRead;
            try {
                stored = await AppDataSource.transaction('REPEATABLE READ',

                    /**
                     * Read the mixed-root compiled transport on one actual repeatable-read manager while temporarily observing its QueryRunner.
                     * Forward every real query, inspect persisted numeric policy identities and vary only their supported string/number result representation.
                     * Restore the runner's original query method in finally, then return the real compiled projection; the outer finally restores batch-size settings.
                     */
                    async manager => {
                        const runner = manager.queryRunner!;

                        // Keep the transaction runner and original query method so the observer can forward every real dispatch and restore its receiver-owned method.
                        const originalQuery = runner.query;

                        /**
                         * Forward each query with its original runner receiver and complete argument list before inspecting its actual result.
                         * For compiled graph results, validate numeric audience/personal header identities against independently persisted keys, retain each raw chunk and vary only supported string/number policyId forms.
                         * Return the forwarded result, retaining the compiled query's original QueryResult container; the enclosing finally restores this temporary observer.
                         * No SQL or database failure outcome is substituted by this observer.
                         */
                        runner.query = async (...args: Parameters<typeof runner.query>) => {

                            // Obtain the actual driver result before selecting the compiled transport observation path.
                            const result = await originalQuery.apply(runner, args);

                            if (args[0].includes('compiledRequestedRoots')) {
                                expect(result).toBeInstanceOf(QueryResult);

                                // Inspect only the compiled graph query results and prove each audience/personal header equals an actual persisted signed-integer identity.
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

            // Check actual chunk count and repeated Event header identity after query/settings restoration, before consuming the compiled projection.
            expect(chunkHeaders).toHaveLength(2);
            for (const rows of chunkHeaders) {
                expect(rows.filter(row => row.kind === 'audience' && String(row.policyId) === String(everyone.id))).toHaveLength(1);
                expect(rows.filter(row => row.kind === 'personal' && String(row.policyId) === String(personal.id))).toHaveLength(1);
            }

            // Require one complete Event policy projection with genuine audience, personal and selected direct-Group targets.
            const storedEvent = stored.inputs.find(input => input.resource.resourceType === 'event' && input.resource.resourceId === event.resourceId)!;
            expect(stored.inputs).toHaveLength(types.length + 1);
            expect(storedEvent.policies.map(policy => policy.target)).toEqual(expect.arrayContaining([
                {kind: 'audience', audience: 'everyone'}, {kind: 'personal', profileId: viewer.id}, {kind: 'group', groupId: group.id},
            ]));
            expect(storedEvent.policies).toHaveLength(3);

            // Compare ordered detailed batch decisions for every original reference, including the repeated Event tail.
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
        }), 60_000);

        /**
         * Pin a real repeatable-read child source snapshot, then commit registration and Event profile-audience policy changes on independent writes.
         * Require the retained snapshot to keep its original nonparticipant/empty-Event-decision facts.
         * Open a new source read and require current participation plus exactly one Event decision, preserving actual transaction isolation rather than substituting facts.
         */
        it('keeps one repeatable snapshot across policy and registration changes, then reloads current facts', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const event = await resource('event', owner.id);
            const child = await resource('packing', owner.id, event.resourceId);
            const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};

            // Own an old consistent source snapshot while separate committed writers change registration and policy evidence.
            const old = await AppDataSource.transaction('REPEATABLE READ',

                /**
                 * Pin this manager's original consistent source read before separately committing registration and Event policy changes.
                 * Reload the same child on the retained manager and return its complete original facts, proving the old snapshot does not borrow current state.
                 * The surrounding case opens a fresh source lifetime afterward to assert the independently committed participant and policy changes.
                 */
                async manager => {

                    // Pin a real consistent read before a second connection commits both changing source families.
                    await loadFullPermissionSourcesForTest([child], recipient, manager);
                    await register(event.resourceId, viewer.id);
                    await withLockedPermissionWrite(event, [],

                        /**
                         * Persist the Event's actual profile-audience allow decision on the locked writer supplied by the normalized Save owner.
                         * Return the real policy-write promise so this separate transaction commits before the retained old snapshot is read again.
                         * The callback owns no alternative lock, permission evaluator or synthetic source facts.
                         */
                        writer => writePermissionDecisions(writer, event,
                            {kind: 'audience', audience: 'profile'}, [{...read, value: 'allow'}]));
                    return complete((await loadFullPermissionSourcesForTest([child], recipient, manager))[0]);
                });

            // Compare retained old facts first, then open a fresh source transaction to observe the independently committed changes.
            expect(old.participant).toBe(false);
            expect(old.eventSource?.event.decisions).toEqual([]);
            const current = complete((await load([child], recipient))[0]);
            expect(current.participant).toBe(true);
            expect(current.eventSource?.event.decisions).toHaveLength(1);
        }));

        /**
         * Load an actual Survey, an absent identity and the repeated Survey; require duplicate equality and an incomplete result in the original missing slot.
         * Require actual NOT NULL storage to reject a null compiled vector without row change, then persist overlapping allow/deny bits and require unavailable evidence without repair.
         * An invalid empty guest Profile must reject structurally rather than become a complete anonymous source.
         */
        it('preserves request order and duplicate references, but fails absent roots and unavailable source frames', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const root = await resource('survey', owner.id);
            const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: owner.id};

            // Preserve duplicate request slots around a genuinely absent root and require an explicit incomplete result at its original index.
            const missing = {...root, resourceId: randomUUID()};
            const result = await load([root, missing, root], recipient);
            expect(result[0]).toEqual(result[2]);
            expect(result[1]).toEqual({status: 'failed', resource: missing, reason: 'incomplete'});
            const data = inlinePolicyData('survey');
            const repository = AppDataSource.getRepository(PermissionAudiencePolicy);
            const policy = await repository.save({...root, audience: 'everyone', policyData: data});

            // Capture the exact valid policy row before native NOT NULL enforcement rejects a null compiled vector.
            const beforeNull = await repository.findOneByOrFail({id: policy.id});
            await expect(AppDataSource.query('UPDATE permission_audience_policies SET policy_allow = ? WHERE id = ?', [null, policy.id]))
                .rejects.toBeInstanceOf(QueryFailedError);
            expect(await repository.findOneByOrFail({id: policy.id})).toEqual(beforeNull);

            // Required fields prevent a NULL placeholder. Non-NULL overlapping vectors
            // still remain unavailable evidence and readers must never repair them.
            await repository.update(policy.id, {policyData: {...data, allow: Buffer.from([1]), deny: Buffer.from([1])}});

            // Retain the malformed overlapping vectors as saved evidence and require unavailable reads to leave them unchanged.
            const corrupt = await repository.findOneByOrFail({id: policy.id});
            expect(await load([root], recipient)).toEqual([{status: 'failed', resource: root, reason: 'unavailable'}]);
            expect(await repository.findOneByOrFail({id: policy.id})).toEqual(corrupt);
            await expect(load([root], {accountKind: 'guest', profileId: ''})).rejects.toThrow();
        }));

        /**
         * Pass the ordinary datasource manager, which owns no active source transaction, to the actual complete-source keyword.
         * Require a controlled unavailable result for the real Packing root instead of accepting an empty or synthesized successful frame.
         * No database response is mocked, and this case does not assert failure of a properly admitted snapshot.
         */
        it('returns unavailable when a complete snapshot cannot be read, with no empty-success fallback', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const root = await resource('packing', owner.id);

            // No active source snapshot is an actual boundary failure, not a mocked database response.
            expect(await loadFullPermissionSourcesForTest([root], {accountKind: 'fullAccount', profileId: owner.id}, AppDataSource.manager))
                .toEqual([{status: 'failed', resource: root, reason: 'unavailable'}]);
        }));

        /**
         * Persist an actual uppercase PACKING policy identity and first prove the fixture's physical comparison matches its canonical root.
         * Require both complete-source loading and detailed point evaluation to classify that malformed stored namespace as incomplete.
         * The deny must not disappear through exact JavaScript grouping after collation-based SQL selection.
         */
        it('refuses a malformed case-variant stored root type that MariaDB would otherwise match and JavaScript drop', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const root = await resource('packing', owner.id);

            // Persist an invalid stored namespace spelling that the real fixture collation still matches, exposing SQL/JavaScript grouping differences.
            await AppDataSource.getRepository(PermissionAudiencePolicy).save({...root, resourceType: 'PACKING' as 'packing', audience: 'everyone',
                policyData: inlinePolicyData('packing', [{...read, value: 'deny'}])});

            // The actual disposable column collation admits this match. Source completeness must reject
            // its malformed stored identity before exact JavaScript grouping can silently discard the Deny.
            expect(await AppDataSource.getRepository(PermissionAudiencePolicy).countBy(root)).toBe(1);
            const result = await load([root], {accountKind: 'fullAccount', profileId: owner.id});
            expect(result).toEqual([{status: 'failed', resource: root, reason: 'incomplete'}]);
            expect(await evaluatePermissions({resource: root, recipient: {accountKind: 'fullAccount', profileId: owner.id},
                context: 'ordinary', pairs: [read]})).toEqual({status: 'failed', reason: 'incomplete'});
        }));

        /**
         * Establish an actual accent-insensitive retained resource-ID column and store one malformed UUID alias.
         * Prove SQL selected that policy, then require the compiled raw boundary and detailed reader to classify
         * its identity defect as incomplete rather than infrastructure unavailability or an absent policy.
         * Delete only this fixture's malformed row and restore the exact native original column clause on every exit.
         */
        it('keeps a malformed collation-selected policy UUID incomplete after native batch selection', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const root = await resource('packing', owner.id, undefined, `abcdef${randomUUID().slice(6)}`);
            const accented = root.resourceId.replace('a', 'á');
            const repository = AppDataSource.getRepository(PermissionAudiencePolicy);
            const runner = AppDataSource.createQueryRunner();
            await runner.connect();
            try {
                const table = (await runner.getTable('permission_audience_policies'))!;
                const physical = await getMigrationColumnStorage(runner, table.name, 'resource_id');
                if (!physical) throw new Error('Expected physical permission resource ID column');

                // Keep immutable native DDL before TypeORM updates its table/column cache during fixture alteration.
                const identifier = runner.dataSource.driver.escape(table.name);
                const definitions = await runner.query(`SHOW CREATE TABLE ${identifier}`) as Array<Record<string, string>>;
                const clauses = definitions[0]!['Create Table'].split('\n').map(line => line.trim())
                    .filter(line => line.startsWith('`resource_id` '));
                if (clauses.length !== 1) throw new Error('Expected one original permission resource ID clause');
                const originalClause = clauses[0]!.replace(/,$/u, '');
                const original = table.findColumnByName('resource_id')!.clone();
                original.charset = physical.characterSet ?? undefined;
                original.collation = physical.collation ?? undefined;
                const retained = original.clone();
                retained.charset = 'utf8mb4';
                retained.collation = 'utf8mb4_unicode_ci';
                try {
                    await runner.changeColumn(table, original, retained);
                    try {
                        await repository.insert({...root, resourceId: accented, audience: 'everyone',
                            policyData: inlinePolicyData('packing', [{...read, value: 'deny'}])});

                        // The real permissive column selects the alias; caller-side validation cannot supply this refusal.
                        expect(await repository.countBy(root)).toBe(1);
                        const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: owner.id};
                        expect(await load([root], recipient)).toEqual([{status: 'failed', resource: root, reason: 'incomplete'}]);
                        expect(await evaluatePermissions({resource: root, recipient, context: 'ordinary', pairs: [read]}))
                            .toEqual({status: 'failed', reason: 'incomplete'});
                    } finally {

                        // This unique root/audience owns only the deliberately malformed fixture row.
                        await repository.delete({...root, resourceId: accented, audience: 'everyone'});
                    }
                } finally {

                    // Replay only this captured column definition; cached TypeORM metadata is not restoration evidence.
                    await runner.query(`ALTER TABLE ${identifier} MODIFY ${originalClause}`);
                    expect(await getMigrationColumnStorage(runner, table.name, 'resource_id')).toEqual(physical);
                }
            } finally {
                await runner.release();
            }
        }));

        /**
         * Capture the real Group resource-type column and physical charset/collation, then temporarily establish a PAD SPACE comparison.
         * Persist a genuine direct Group/member with a padded resource type and prove SQL equality selects it before requiring source/batch incompleteness.
         * Restore the original column and exact physical attributes in the inner finally; the outer finally still attempts the separately held runner's release.
         */
        it('refuses a collation-matched trailing-space group identity before recipient-only grouping', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const root = await resource('packing', owner.id);
            const runner = AppDataSource.createQueryRunner();
            await runner.connect();
            try {
                const table = (await runner.getTable('permission_groups'))!;

                // Capture actual physical charset/collation alongside driver metadata before the temporary PAD SPACE fixture changes either attribute.
                const physical = await getMigrationColumnStorage(runner, 'permission_groups', 'resource_type');
                if (!physical) throw new Error('Expected physical group resource type column');
                const original = table.findColumnByName('resource_type')!.clone();

                // Driver metadata can omit default character attributes. Keep their
                // physical values so restoration preserves the actual fixture schema.
                original.charset = physical.characterSet ?? undefined;
                original.collation = physical.collation ?? undefined;
                const padded = original.clone();
                padded.charset = 'utf8mb4';
                padded.collation = 'utf8mb4_unicode_ci';

                // Establish the same real PAD SPACE collision on both supported engines;
                // a server's NO PAD default would otherwise remove the adverse case.
                try {
                    await runner.changeColumn(table, original, padded);
                    expect(await getMigrationColumnStorage(runner, 'permission_groups', 'resource_type'))
                        .toMatchObject({characterSet: 'utf8mb4', collation: 'utf8mb4_unicode_ci'});

                    // Insert the padded Group and genuine member only after the physical PAD SPACE boundary has been established and checked.
                    const group = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), ...root,
                        resourceType: 'packing ' as 'packing', name: 'Malformed stored group',
                        policyData: inlinePolicyData('packing', [{...read, value: 'deny'}])});
                    await AppDataSource.getRepository(PermissionGroupMember).save({groupId: group.id, profileId: owner.id});

                    // SQL equality now matches the trailing space; exact source admission
                    // must reject the stored identity before recipient-only grouping.
                    expect(await AppDataSource.getRepository(PermissionGroup).countBy(root)).toBe(1);
                    const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: owner.id};
                    expect(await load([root], recipient)).toEqual([{status: 'failed', resource: root, reason: 'incomplete'}]);
                    expect(await evaluatePermissionBatch({recipient, requests: [{resource: root, context: 'ordinary', pairs: [read]}]}))
                        .toEqual({status: 'failed', resource: root, reason: 'incomplete'});
                } finally {

                    // Restore the original physical column before the outer release-finally; verify exact charset/collation rather than relying on driver defaults.
                    await runner.changeColumn('permission_groups', 'resource_type', original);
                    expect(await getMigrationColumnStorage(runner, 'permission_groups', 'resource_type')).toEqual(physical);
                }
            } finally {
                await runner.release();
            }
        }));

        /**
         * Disable FK checking only on a guarded owned connection and insert a genuine Packing root referencing an absent Event inside a repeatable-read transaction.
         * Require complete-source loading on that same manager to report incomplete evidence rather than silently omit inheritance.
         * Attempt rollback, FK restoration after its disable attempt, and runner release through independent cleanup boundaries.
         */
        it('fails a dangling actual Event source instead of silently treating inheritance as absent', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const runner = AppDataSource.createQueryRunner();
            let restoreForeignKeys = false;
            try {
                await runner.connect();

                // Construct corruption only on this guarded disposable connection, then roll it back.
                restoreForeignKeys = true;
                await runner.query('SET FOREIGN_KEY_CHECKS = 0');
                await runner.startTransaction('REPEATABLE READ');

                // Create only this transaction's dangling Event reference while its owned connection has FK checks disabled.
                const values = {id: randomUUID(), owner: {id: owner.id}, title: 'Dangling source', event: {id: randomUUID()}};
                const root = await getRootRepository(runner.manager, 'packing').save(values);
                const reference = {resourceType: 'packing' as const, resourceId: root.id};
                expect(await loadFullPermissionSourcesForTest([reference], {accountKind: 'fullAccount', profileId: owner.id}, runner.manager))
                    .toEqual([{status: 'failed', resource: reference, reason: 'incomplete'}]);
            } finally {

                // Attempt each owned cleanup stage even when rollback or connection-setting restoration rejects.
                try {
                    if (runner.isTransactionActive) await runner.rollbackTransaction();
                } finally {
                    try {
                        if (restoreForeignKeys) await runner.query('SET FOREIGN_KEY_CHECKS = 1');
                    } finally {
                        await runner.release();
                    }
                }
            }
        }));

        /**
         * Persist a real allow policy, then compare detailed point output with two ordered duplicate batch entries for the same nonowner recipient.
         * Commit an actual deny and require the next detailed read to report fresh unavailable/deny provenance instead of ordinary prepared-mask cache reuse.
         * Adding an absent root must fail the whole requested batch with that exact missing resource, retaining no partial-success authority result.
         */
        it('shares direct/batch results and rejects an incomplete whole batch without caching earlier authority', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const root = await resource('packing', owner.id);
            const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
            const request = {resource: root, recipient, context: 'ordinary' as const, pairs: [read]};
            await withLockedPermissionWrite(root, [],

                /**
                 * Persist the initial profile-audience read allow for this real Packing root on its supplied locked writer.
                 * Return actual policy persistence unchanged so later direct and duplicate batch reads observe committed source evidence.
                 * The surrounding test supplies the exact recipient and expected decision rather than relying on this callback to infer authority.
                 */
                manager => writePermissionDecisions(manager, root,
                    {kind: 'audience', audience: 'profile'}, [{...read, value: 'allow'}]));

            // Compare a real detailed point result with ordered duplicate batch results after the initial allow write commits.
            const direct = await evaluatePermissions(request);
            const batch = await evaluatePermissionBatch({recipient, requests: [request, request]});
            expect(direct.status).toBe('complete');
            if (direct.status !== 'complete') throw new Error('Expected direct evaluation');
            expect(batch).toEqual({status: 'complete', entries: [{resource: root, results: direct.results}, {resource: root, results: direct.results}]});
            expect(direct.results[0]?.effectiveValue).toBe('allow');

            // Detailed direct/batch APIs keep fresh provenance and bypass the ordinary prepared-mask TTL cache.
            await withLockedPermissionWrite(root, [],

                /**
                 * Replace this root's profile-audience read decision with an actual persisted deny on the supplied locked writer.
                 * Return the real write promise before the next detailed read, retaining the independent fresh-source versus ordinary cache boundary.
                 * No cached mask is altered or fabricated inside the fixture writer.
                 */
                manager => writePermissionDecisions(manager, root,
                    {kind: 'audience', audience: 'profile'}, [{...read, value: 'deny'}]));
            expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'unavailable', winningValue: 'deny'}]});
            const missing = {...root, resourceId: randomUUID()};
            expect(await evaluatePermissionBatch({recipient, requests: [request, {...request, resource: missing}]}))
                .toEqual({status: 'failed', resource: missing, reason: 'incomplete'});
        }));
    });
