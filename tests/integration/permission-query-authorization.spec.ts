/**
 * Exercises the prepared permission subsystem's relational authorization over actual integration database roots.
 * The same persisted local/Event policies feed detailed point reads, batch reads and the private authorized SQL
 * relation before counts, description predicates, representative grouping, ordering and pagination. Literal actor
 * grant sets, explicit last-pair failures and independent binary-word values supplement cross-path comparisons.
 * Mutable candidate inputs, composed recipients and hostile replacement filters challenge captured syntax and
 * private parameter namespaces. Historical binary encodings, duplicate logical headers and accented UUID evidence
 * cross actual conversion/refusal boundaries before target-runtime assertions; malformed frames remain runtime evidence.
 * Native fixture writers and raw corruption setup cover source semantics rather than HTTP/Session admission;
 * trusted result consumers still own each information field's required permissions and projection. Tracked drains
 * and explicit observer/schema restoration retain the existing lifetimes and per-case budgets. These cases do
 * not activate prepared authorization on legacy routes or certify cleanup paths merely by describing them.
 */

import {generateUniqueId} from '../../src/backend/modules/lib/identity/generation';
import type {TestPermissionCandidateRoots, TestPermissionDecodedWord, PermissionQueryAuthorizationGroupedTotal, PermissionQueryAuthorizationGroupedRepresentativeTotal} from '../../src/types/tests/TestPermissionTypes';
import type {TestIdentifierRow} from '../../src/types/tests/TestTypes';
import type {TestDatabaseModeRow} from '../../src/types/tests/TestMigrationTypes';
import type {PermissionAudience, PermissionCapabilityId, PermissionExplicitValue, PermissionPair, PermissionRecipient, PermissionResourceReference} from '../../src/types/server/PermissionTypes';
import {randomUUID} from 'node:crypto';
import {In, QueryFailedError, type QueryRunner} from 'typeorm';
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
import * as admin from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {replacePermissionAcceptedPairs} from '../../src/backend/modules/database/services/permissions/PermissionStorageService';
import {getMigrationColumnStorage} from '../../src/backend/modules/database/utils/migrations/columns';
import {permissionPolicySqlWord} from '../../src/backend/modules/database/utils/permissionPolicyEncoding';
import {
    checkPermissions, evaluatePermissionBatch, evaluatePermissions, withPermissionQuery, withPermissionQueryVariantsOnManager,
} from '../../src/backend/modules/permissions/evaluation/evaluator';
import {withPermissionReadSnapshot} from '../../src/backend/modules/database/services/permissions/reads/reading';
import {
    getPermissionCapabilities, isPermissionCapabilityApplicable,
} from '../../src/backend/modules/permissions/catalogue/catalogue';
import {isMandatoryPermissionPair} from '../../src/backend/modules/permissions/evaluation/resolution';
import {
    compilePermissionPolicy, PERMISSION_COMPILED_PAIRS, permissionPairIndex,
} from '../../src/backend/modules/permissions/evaluation/compilation';
import * as policies from '../../src/backend/modules/permissions/management/policies';
import {inlinePolicyData as policyData} from '../factories/permissionStorageFactory';
import {PERMISSION_RESPONSIBILITIES} from '../../src/backend/modules/permissions/catalogue/values';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';
import {expectPermissionIdentityMigrationRefusal, migratePermissionIdentityFixture} from '../support/permissionIdentityStorage';
import {snapshotMigrationDatabase} from '../support/migrationSnapshot';

const reading: PermissionPair = {capability: 'resource.read', responsibility: 'use'};
const description: PermissionPair = {capability: 'description.read', responsibility: 'use'};

/**
 * Restore the selected fixture resource columns from exact pre-change native clauses, including partial setup.
 * Every name comes from the case's finite table cohort; native snapshot clauses retain all original attributes.
 * Try every restoration before propagating failure so another fixture cannot inherit an unnoticed encoding change.
 */
async function restoreResourceFixtureColumns(runner: QueryRunner,
    before: Awaited<ReturnType<typeof snapshotMigrationDatabase>>, tables: readonly string[]): Promise<void> {
    const failures: unknown[] = [];

    // Native clauses come only from the held fixture's original schema. Keep exact spelling and verify the
    // canonical target attributes after each independent restoration, even when another restoration has failed.
    for (const name of tables) {
        try {
            const definition = before.find(table => table.name === name)?.definition;
            const clauses = definition?.split('\n').map(line => line.trim()).filter(line => line.startsWith('`resource_id` '));
            if (clauses?.length !== 1) throw new Error('Expected one original permission resource column');
            await runner.query(`ALTER TABLE ${runner.dataSource.driver.escape(name)} MODIFY ${clauses[0]!.replace(/,$/u, '')}`);
            expect(await getMigrationColumnStorage(runner, name, 'resource_id'))
                .toMatchObject({columnType: 'varchar(36)', characterSet: 'ascii', collation: 'ascii_general_ci'});
        } catch (error) {failures.push(error);}
    }
    if (failures.length) throw failures[0];
}

/**
 * Persist a genuine root of the supplied permission host for ownerId, optionally linked to eventId.
 * Use fresh UUID/title values, the fixed private description and June dates through the shared lifecycle repository,
 * then return its saved physical resource reference. This fixture bypasses creation defaults and Session admission;
 * the caller separately supplies every policy, registration and expected grant used by its scenario.
 */
async function resource(type: PermissionResourceReference['resourceType'], ownerId: string, eventId?: string) {

    // Build this case's actual root identity and optional Event relationship; later policy fixtures remain explicit.
    const root = await getRootRepository(AppDataSource.manager, type).save({id: randomUUID(), owner: {id: ownerId},
        title: randomUUID(), description: 'private needle', startDate: '2027-06-01', endDate: '2027-06-03',
        ...(eventId ? {event: {id: eventId}} : {})});
    return {resourceType: type, resourceId: root.id} satisfies PermissionResourceReference;
}

/**
 * Set one explicit cell for the supplied resource and finite audience, defaulting pair to resource Read/Use.
 * Enter the actual coordinated permission writer with no personal Profile references, then delegate sparse merge,
 * compilation and persistence to the production policy owner. Await its real transaction result; value is fixture
 * input and is not an independently computed effective permission or a current-actor authority check.
 */
async function audience(ref: PermissionResourceReference, target: PermissionAudience, value: PermissionExplicitValue, pair = reading) {
    await admin.withLockedPermissionWrite(ref, [],

        /**
         * Write the enclosing audience helper's one sparse cell on this coordinated manager.
         * Forward its actual resource, finite target and default-or-explicit pair to the production policy writer.
         * Return the real persistence promise so transaction completion and rejection remain owned by the guard.
         */
        manager => policies.writePermissionDecisions(manager, ref,
            {kind: 'audience', audience: target}, [{...pair, value}]));
}

/**
 * Set the supplied Profile's explicit cell on this resource, defaulting pair to resource Read/Use.
 * Declare profileId before the coordinated source locks, then pass its named target and submitted value through
 * the canonical/compiled writer. Await real persistence or failure without manufacturing recipient control,
 * copying another Profile's policy or resolving an expected effective decision inside the fixture helper.
 */
async function personal(ref: PermissionResourceReference, profileId: string, value: PermissionExplicitValue, pair = reading) {
    await admin.withLockedPermissionWrite(ref, [profileId],

        /**
         * Write the enclosing personal helper's named cell using the admitted coordinated manager.
         * The outer helper already declared profileId before source locking; retain that exact target and pair/value.
         * Return the real policy writer promise without opening another transaction or deriving effective authority.
         */
        manager => policies.writePermissionDecisions(manager, ref,
            {kind: 'personal', profileId}, [{...pair, value}]));
}

/**
 * Create one independent local Group granting or denying the supplied pair to profileId on this resource.
 * Declare that Profile for the coordinated writer, persist an empty compiled Group, add its actual membership,
 * then update its policy through the production merge/compiler owner. Each call creates a distinct Group so
 * same-origin aggregation and conflicts are exercised by real rows rather than a precombined test decision.
 */
async function group(ref: PermissionResourceReference, profileId: string, value: PermissionExplicitValue, pair = reading) {
    await admin.withLockedPermissionWrite(ref, [profileId],

        /**
         * Persist this helper's distinct Group, actual Profile membership and explicit pair on one supplied manager.
         * Create the production empty compiled Group first, then save its member and merge its requested decision.
         * Sequential failures reject the coordinated write; no synthetic aggregate replaces the individual stored Group.
         */
        async manager => {

            // Keep Group lifetime, real membership and its compiled decision together on this coordinated writer.
            const policy = await policies.createPermissionGroup(manager, ref, 'Permission SQL group');
            await manager.getRepository(PermissionGroupMember).save({groupId: policy.id, profileId});
            await policies.writePermissionGroupDecisions(manager, ref, policy.id, [{...pair, value}]);
        });
}

/**
 * Return sorted IDs admitted by the real relational facade for this nonempty same-host fixture collection.
 * Use recipient and pairs, defaulting to resource Read/Use, with a synchronous bounded-ID candidate scope;
 * the result callback selects only actual authorized IDs. Require complete status before consuming its value,
 * throw on a failed relation and preserve genuine database ordering/rows rather than treating failure as empty.
 */
async function selected(resources: readonly PermissionResourceReference[], recipient: PermissionRecipient, pairs = [reading]) {

    // Bound candidate discovery before the semantic owner preflights sources and exposes the authorized relation.
    const result = await withPermissionQuery({resourceType: resources[0]!.resourceType, recipient, context: 'ordinary', requiredPairs: pairs},
        scope => scope.where('authorizedRoot.id IN (:...fixtureIds)', {fixtureIds: resources.map(ref => ref.resourceId)}),
        query => query.select('authorizedRoot.id', 'id').orderBy('authorizedRoot.id').getRawMany<TestIdentifierRow>());

    // A failed relation is evidence failure, not an empty collection that could accidentally satisfy an assertion.
    expect(result.status, JSON.stringify(result)).toBe('complete');
    if (result.status !== 'complete') throw new Error('Expected complete SQL authorization');
    return result.value.map(row => row.id).sort();
}

/**
 * Compare complete batch and actual SQL admission for every supplied same-host resource and requested pair.
 * Use a sorted copy of explicit expectedIds when present, otherwise derive the comparison set from actual batch
 * Allow results; callers add their own literal sets or cardinalities where independent truth is required. Compare
 * detailed point results only at directIndices, defaulting to every candidate, with the corresponding batch entry.
 * Return the expected sorted set; the audience matrix intentionally supplies representative point indices while
 * batch and SQL still cover all roots. These supplied recipient inputs do not prove HTTP or Profile-control admission.
 */
async function expectEquivalent(resources: readonly PermissionResourceReference[], recipient: PermissionRecipient, pairs = [reading],
    expectedIds?: readonly string[], directIndices = resources.map((_resource, index) => index)) {

    // Keep complete batch evidence for every candidate before comparing the actual relational result.
    const batch = await evaluatePermissionBatch({recipient, requests: resources.map(ref => ({resource: ref, context: 'ordinary', pairs}))});
    expect(batch.status).toBe('complete');
    if (batch.status !== 'complete') throw new Error('Expected complete batch authorization');
    const batchSelection = batch.entries.filter(entry => entry.results.every(result => result.effectiveValue === 'allow'))
        .map(entry => entry.resource.resourceId).sort();

    // Literal expected sets stay independent when supplied; otherwise this helper explicitly uses batch as its comparison baseline.
    const expected = expectedIds ? [...expectedIds].sort() : batchSelection;
    expect(batchSelection).toEqual(expected);
    expect(await selected(resources, recipient, pairs)).toEqual(expected);

    // Only the selected point indices are compared here; the surrounding batch/SQL checks still cover the full candidate set.
    for (const index of directIndices) {
        const ref = resources[index]!;
        const single = await evaluatePermissions({resource: ref, recipient, context: 'ordinary', pairs});
        expect(single).toEqual({status: 'complete', results: batch.entries[index]!.results});
    }
    return expected;
}

describe('permission relational authorization',

    /**
     * Register relational permission scenarios against one guarded integration schema and actual ORM/query services.
     * Exercise captured candidate construction, private authorization constraints, audience/Group/named precedence,
     * Event qualification, mandatory floors, complete masks and physical source integrity before result operations.
     * Shared drains separate tracked case work; individual cases retain their existing corruption/restoration and
     * observer lifetimes. The suite covers prepared entry points without adopting active HTTP authorization.
     */
    () => {
        beforeAll(

            /**
             * Initialize the guarded integration database through the existing tracked fixture wrapper.
             * Await schema readiness under the original 300 second setup budget before registering case-specific roots
             * or policy evidence. This hook supplies no precomputed authority result or case-specific expected IDs.
             */
            async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
        beforeEach(

            /**
             * Drain all previously registered integration fixture work before the next relational scenario begins.
             * Use the existing named drain implementation unchanged so earlier tracked promises cannot overlap this case's
             * schema/policy observations. The hook creates no candidate root and performs no additional cleanup protocol.
             */
            drainIntegrationDatabaseFixtures);
        afterEach(

            /**
             * Await the existing registered fixture drain after each relational scenario completes or rejects.
             * Retain tracked work settlement before another case starts; case-local raw runners, observers and physical
             * column restoration remain owned by their explicit existing cleanup blocks.
             */
            drainIntegrationDatabaseFixtures);
        afterAll(

            /**
             * Drain remaining registered fixtures before closing the real integration datasource.
             * Keep the existing sequential order after all case-local cleanup and per-case drains have run.
             * A drain failure still prevents the later close; this explanation does not claim independent recovery or schema reversal.
             */
            async () => {
                await drainIntegrationDatabaseFixtures();
                await closeIntegrationDatabase();
            });

        /**
         * Challenge synchronous capture of the candidate builder, ID array, Date, Buffer, recipient and required pairs.
         * Mutate them both immediately after the call and from its queued microtask, then require the first root's literal
         * result and the batch's original owner/Read facts. Separately provide an async scope and require its construction
         * error. Actual facade reads run against stored roots; no current Session or Profile-control admission is inferred.
         */
        it('snapshots synchronous candidate construction and rejects async scope callbacks', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const different = await persistIntegrationProfile();
            const first = await resource('packing', owner.id);
            const second = await resource('packing', owner.id);
            const recipient = {accountKind: 'fullAccount' as const, profileId: owner.id};
            const selection = {resourceType: 'packing' as const, context: 'ordinary' as const, requiredPairs: [reading],
                recipient};

            // Retain mutable caller-owned values so both synchronous and queued mutations can challenge private capture.
            const ids = [first.resourceId];
            const since = new Date('2000-01-01T00:00:00Z');
            const marker = Buffer.from('candidate');
            const pending = withPermissionQuery(selection,

                /**
                 * Build the first root's candidate predicates synchronously from the current IDs, Date and Buffer values.
                 * Queue a later mutation of those same caller-owned objects and this exposed builder so the enclosing case
                 * can require detached private syntax during awaited source work. This scope callback executes no SQL itself.
                 */
                scope => {
                    scope.where('authorizedRoot.id IN (:...ids)', {ids})
                        .andWhere('authorizedRoot.created_at >= :since', {since})
                        .andWhere(':marker = :expectedMarker', {marker, expectedMarker: Buffer.from('candidate')});

                    // Capturing a configuration builder cannot mutate the private scope during awaited preflight.
                    queueMicrotask(

                        /**
                         * Mutate every retained caller-owned candidate/actor/pair input after synchronous construction has returned.
                         * Replace the IDs, future-date and marker bytes, switch the Profile and requested pair, then overwrite the old
                         * scope builder. The pending facade must still use its earlier captured values; this callback changes no stored row.
                         */
                        () => {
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

            // Repeat the capture witness for batch resource, actor and pair objects, independently of the candidate builder.
            const batchRecipient = {accountKind: 'fullAccount' as const, profileId: owner.id};
            const pairs = [reading];
            const requests = [{resource: {...first}, context: 'ordinary' as const, pairs}];
            const batch = evaluatePermissionBatch({recipient: batchRecipient, requests});
            batchRecipient.profileId = different.id;
            pairs.splice(0, 1, description);
            requests[0]!.resource.resourceId = second.resourceId;
            expect(await batch).toMatchObject({status: 'complete', entries: [{resource: first,
                    results: [{capability: reading.capability, effectiveValue: 'allow', protectedOwner: true}]}]});

            // An asynchronous scope is a construction error; it must not become a late mutation of admitted candidate syntax.
            await expect(withPermissionQuery(selection,

                /**
                 * Deliberately provide an asynchronous candidate scope that resumes after one resolved promise.
                 * Its later predicate names the second root, but the facade must reject the returned thenable as an invalid
                 * construction contract. The test requires that rejection and does not interpret the callback as admitted SQL work.
                 */
                async scope => {
                    await Promise.resolve();
                    scope.where('authorizedRoot.id = :id', {id: second.resourceId});
                }, query => query.getCount())).rejects.toThrow('Permission candidate scope must be synchronous');
        }));

        /**
         * Prepare two genuine historical binary encodings. Duplicate logical audience/personal/acceptance rows
         * must refuse conversion with every source value and schema object intact; no runtime selects a survivor.
         * Convert one valid mixed-case graph before testing independent Deny origins and canonical writers.
         * Native target uniqueness prevents recreating the impossible duplicates, while exact symbolic acceptance
         * cleanup remains a runtime responsibility. Restore selected fixture columns before releasing the runner.
         */
        it.each([['utf8mb4', 'utf8mb4_bin'], ['ucs2', 'ucs2_bin']] as const)(
            'preserves %s binary UUID-case source parity and refuses duplicate logical headers or accepted pairs', withIntegrationDatabaseFixture(async (charset, collation) => {
                const owner = await persistIntegrationProfile();
                const viewer = await persistIntegrationProfile();
                const event = await resource('event', owner.id);
                const root = await getRootRepository(AppDataSource.manager, 'packing').save({id: `abcdef${randomUUID().slice(6)}`,
                    owner: {id: owner.id}, title: 'Binary permission source', event: {id: event.resourceId}});
                const ref = {resourceType: 'packing' as const, resourceId: root.id};
                const mixed = {...ref, resourceId: `AbCdEf${ref.resourceId.slice(6)}`};
                const branchRef = await resource('packing', owner.id, event.resourceId);
                const groupRef = await resource('packing', owner.id, event.resourceId);
                const inheritedRef = await resource('packing', owner.id, event.resourceId);
                const mixedBranch = {...branchRef, resourceId: branchRef.resourceId.toUpperCase()};
                const mixedGroup = {...groupRef, resourceId: groupRef.resourceId.toUpperCase()};
                const mixedInherited = {...inheritedRef, resourceId: inheritedRef.resourceId.toUpperCase()};
                const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
                const runner = AppDataSource.createQueryRunner();
                const personalIds: number[] = [];
                const audienceIds: number[] = [];
                const groupIds: string[] = [];
                const changed: string[] = [];
                try {
                    await runner.connect();
                    const before = await snapshotMigrationDatabase(runner);
                    try {

                        // Historical encoding is prepared before seeding; target readers/writers run only after actual conversion.
                        for (const name of ['permission_personal_policies', 'permission_audience_policies', 'permission_groups', 'permission_acceptances']) {
                            await runner.query(`ALTER TABLE ${runner.dataSource.driver.escape(name)} MODIFY resource_id varchar(36) CHARACTER SET ${charset} COLLATE ${collation} NOT NULL`);
                            changed.push(name);
                            expect(await getMigrationColumnStorage(runner, name, 'resource_id')).toMatchObject({characterSet: charset, collation});
                        }
                        const audiences = AppDataSource.getRepository(PermissionAudiencePolicy);
                        const namedPolicies = AppDataSource.getRepository(PermissionPersonalPolicy);
                        const acceptances = AppDataSource.getRepository(PermissionAcceptance);
                        const broad = await audiences.save({...ref, audience: 'everyone', policyData: policyData('packing', [{...reading, value: 'allow'}])});
                        audienceIds.push(broad.id);
                        const otherBroad = await audiences.save([branchRef, groupRef, inheritedRef].map(reference => ({...reference,
                            audience: 'everyone' as const, policyData: policyData('packing', [{...reading, value: 'allow'}])})));
                        audienceIds.push(...otherBroad.map(policy => policy.id));

                        // Conversion cannot choose one of two equivalent empty/ordinary audience headers.
                        const duplicateAudience = await audiences.save({...mixed, audience: 'everyone', policyData: policyData('packing')});
                        audienceIds.push(duplicateAudience.id);
                        await expectPermissionIdentityMigrationRefusal(runner);
                        expect(await audiences.countBy({id: In([broad.id, duplicateAudience.id])})).toBe(2);
                        await audiences.delete(duplicateAudience.id);

                        // Empty personal headers also retain identity; neither source may become an arbitrary winner.
                        const duplicateNamed = await namedPolicies.save([
                            {...ref, profile: {id: viewer.id}, policyData: policyData('packing')},
                            {...mixed, profile: {id: viewer.id}, policyData: policyData('packing')}]);
                        personalIds.push(...duplicateNamed.map(policy => policy.id));
                        await expectPermissionIdentityMigrationRefusal(runner);
                        expect(await namedPolicies.countBy({id: In(duplicateNamed.map(policy => policy.id))})).toBe(2);
                        await namedPolicies.delete(duplicateNamed.map(policy => policy.id));

                        // A headerless acceptance collision receives the same complete unchanged preflight refusal.
                        await acceptances.insert([{...ref, ...reading}, {...mixed, ...reading}]);
                        await expectPermissionIdentityMigrationRefusal(runner);
                        expect(await acceptances.countBy({resourceType: 'packing', resourceId: In([ref.resourceId, mixed.resourceId])})).toBe(2);
                        await acceptances.delete({resourceType: 'packing', resourceId: In([ref.resourceId, mixed.resourceId])});

                        // Seed each independent historical Deny once, then cross the real conversion boundary once.
                        const named = await namedPolicies.save({...mixed, profile: {id: viewer.id}, policyData: policyData('packing', [{...reading, value: 'deny'}])});
                        personalIds.push(named.id);
                        const branch = await audiences.save({...mixedBranch, audience: 'profile', policyData: policyData('packing', [{...reading, value: 'deny'}])});
                        audienceIds.push(branch.id);
                        const group = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), ...mixedGroup,
                            name: 'Binary direct group', policyData: policyData('packing', [{...reading, value: 'deny'}])});
                        groupIds.push(group.id);
                        await AppDataSource.getRepository(PermissionGroupMember).insert({groupId: group.id, profileId: viewer.id});
                        const eventNamed = await namedPolicies.save({...event, profile: {id: viewer.id}, policyData: policyData('event', [{...reading, value: 'deny'}])});
                        personalIds.push(eventNamed.id);
                        await acceptances.insert({...mixedInherited, ...reading});
                        await migratePermissionIdentityFixture(runner);
                        for (const name of changed) expect(await getMigrationColumnStorage(runner, name, 'resource_id'))
                            .toMatchObject({columnType: 'varchar(36)', characterSet: 'ascii', collation: 'ascii_general_ci'});

                        // Separate roots keep other Deny origins from masking a lost converted source.
                        expect(await expectEquivalent([ref], recipient)).toEqual([]);
                        await namedPolicies.delete(named.id);
                        expect(await expectEquivalent([ref], recipient)).toEqual([ref.resourceId]);
                        expect(await expectEquivalent([branchRef], recipient)).toEqual([]);
                        await audiences.delete(branch.id);
                        expect(await expectEquivalent([branchRef], recipient)).toEqual([branchRef.resourceId]);
                        expect(await expectEquivalent([groupRef], recipient)).toEqual([]);
                        await AppDataSource.getRepository(PermissionGroup).delete(group.id);
                        expect(await expectEquivalent([groupRef], recipient)).toEqual([groupRef.resourceId]);
                        expect(await expectEquivalent([inheritedRef], recipient)).toEqual([]);
                        await namedPolicies.delete(eventNamed.id);
                        expect(await expectEquivalent([inheritedRef], recipient)).toEqual([inheritedRef.resourceId]);

                        // Reuse a deleted numeric fixture ID so this unique-subject conflict cannot advance an
                        // auto-increment counter. Native target constraints refuse ambiguity before any row exists.
                        const canonicalAudienceBefore = await snapshotMigrationDatabase(runner);
                        await expect(audiences.insert({id: duplicateAudience.id, ...mixed, audience: 'everyone', policyData: policyData('packing')}))
                            .rejects.toBeInstanceOf(QueryFailedError);
                        expect(await snapshotMigrationDatabase(runner)).toEqual(canonicalAudienceBefore);
                        await admin.withLockedPermissionWrite(ref, [owner.id, viewer.id],

                            /** Exercise ensure, sparse Inherit and removal against the one canonical audience header. */
                            async manager => {
                                expect(await policies.ensurePermissionPolicy(manager, ref, {kind: 'audience', audience: 'everyone'}))
                                    .toEqual({kind: 'audience', id: broad.id});
                                await policies.writePermissionDecisions(manager, ref, {kind: 'audience', audience: 'everyone'}, [{...reading, value: 'inherit'}]);
                                await admin.removePermissionPolicy(manager, ref, {kind: 'audience', audience: 'everyone'});
                            });
                        expect(await audiences.findOneBy({id: broad.id})).toBeNull();

                        // A sole named header remains usable by all actual writers; its alias cannot create a companion.
                        const runtimeNamed = await namedPolicies.save({...ref, profile: {id: viewer.id}, policyData: policyData('packing')});
                        personalIds.push(runtimeNamed.id);
                        const canonicalNamedBefore = await snapshotMigrationDatabase(runner);
                        await expect(namedPolicies.insert({id: duplicateNamed[0]!.id, ...mixed, profile: {id: viewer.id}, policyData: policyData('packing')}))
                            .rejects.toBeInstanceOf(QueryFailedError);
                        expect(await snapshotMigrationDatabase(runner)).toEqual(canonicalNamedBefore);
                        await admin.withLockedPermissionWrite(ref, [owner.id, viewer.id],

                            /** Preserve the selected named header while the actual writer installs its local Allow. */
                            async manager => {
                                expect(await policies.ensurePermissionPolicy(manager, ref, {kind: 'personal', profileId: viewer.id}))
                                    .toEqual({kind: 'personal', id: runtimeNamed.id});
                                await policies.writePermissionDecisions(manager, ref, {kind: 'personal', profileId: viewer.id}, [{...reading, value: 'allow'}]);
                            });
                        expect(await expectEquivalent([ref], recipient)).toEqual([ref.resourceId]);
                        await admin.withLockedPermissionWrite(ref, [owner.id, viewer.id], manager =>
                            admin.removePermissionPolicy(manager, ref, {kind: 'personal', profileId: viewer.id}));
                        expect(await expectEquivalent([ref], recipient)).toEqual([]);

                        // Headerless target uniqueness is independent of exact symbolic capability validation/replacement.
                        const canonicalAcceptanceBefore = await snapshotMigrationDatabase(runner);
                        await expect(acceptances.insert({...mixedInherited, ...reading})).rejects.toBeInstanceOf(QueryFailedError);
                        expect(await snapshotMigrationDatabase(runner)).toEqual(canonicalAcceptanceBefore);
                        await acceptances.insert({...inheritedRef, capability: 'resource.read ' as PermissionCapabilityId, responsibility: 'use'});
                        await admin.withLockedPermissionWrite(inheritedRef, [owner.id, viewer.id], manager => replacePermissionAcceptedPairs(manager, inheritedRef, [reading]));
                        expect(await acceptances.findBy(inheritedRef)).toMatchObject([{resourceId: inheritedRef.resourceId, ...reading}]);
                    } finally {
                        const failures: unknown[] = [];
                        for (const remove of [
                            () => personalIds.length ? AppDataSource.getRepository(PermissionPersonalPolicy).delete(personalIds) : undefined,
                            () => audienceIds.length ? AppDataSource.getRepository(PermissionAudiencePolicy).delete(audienceIds) : undefined,
                            () => groupIds.length ? AppDataSource.getRepository(PermissionGroup).delete(groupIds) : undefined,
                            () => AppDataSource.getRepository(PermissionAcceptance).delete({resourceType: 'packing',
                                resourceId: In([ref.resourceId, mixed.resourceId, inheritedRef.resourceId, mixedInherited.resourceId])}),
                        ]) {
                            try {await remove();} catch (error) {failures.push(error);}
                        }
                        try {await restoreResourceFixtureColumns(runner, before, changed);} catch (error) {failures.push(error);}
                        if (failures.length) throw failures[0];
                    }
                } finally {await runner.release();}
            }), 60_000);

        /**
         * Create one allowed candidate, one denied candidate and an allowed root outside the scope, with duplicate join rows.
         * Reuse an internal-looking parameter name, then let the trusted consumer overwrite WHERE/OR and scope bindings
         * before count/page/group/description operations. Require the exact one-root result object and the denied point
         * result; raw description matching here tests root containment rather than automatic field-specific authorization.
         */
        it('keeps private candidate and authorization constraints through where/orWhere, parameter reuse and duplicate scope joins', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const roots = await Promise.all(Array.from({length: 3}, () => resource('packing', owner.id)));

            // Separate admitted, denied and outside-scope roots so broad result filters cannot hide a candidate-containment regression.
            const [allowed, denied, outside] = roots as TestPermissionCandidateRoots;
            await audience(allowed, 'everyone', 'allow');
            await audience(outside, 'everyone', 'allow');
            await AppDataSource.getRepository(PermissionGroup).save([{id: generateUniqueId(), ...allowed, name: 'First candidate join', policyData: policyData('packing')},
                {id: generateUniqueId(), ...allowed, name: 'Second candidate join', policyData: policyData('packing')}, {id: generateUniqueId(), ...denied, name: 'Denied candidate join', policyData: policyData('packing')}]);
            const selection = {resourceType: 'packing' as const, context: 'ordinary' as const, requiredPairs: [reading],
                recipient: {accountKind: 'anonymous' as const, profileId: null}};
            expect(await withPermissionQuery(selection,
                scope => scope.where('authorizedRoot.id = :permission0_recipient', {permission0_recipient: allowed.resourceId}),
                query => query.getCount())).toEqual({status: 'complete', value: 1});
            const result = await withPermissionQuery(selection,
                scope => scope.innerJoin('permission_groups', 'scopeGroup', 'scopeGroup.resource_id = authorizedRoot.id')
                    .where('authorizedRoot.id IN (:...ids)', {ids: [allowed.resourceId, denied.resourceId]}),

                /**
                 * Challenge the already authorized relation with replacement WHERE/OR filters and reused caller parameter names.
                 * Count denied/outside candidates, clone broad filters for count/page/group operations, then match the raw fixture
                 * description. Return those actual results for one explicit literal object; the facade protects root admission,
                 * while this trusted fixture consumer still owns its information-specific filter/projection requirements.
                 */
                async query => {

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

            // Retain the denied root's actual detailed result separately from the private-relation aggregate assertions.
            expect((await evaluatePermissions({resource: denied, recipient: selection.recipient, context: 'ordinary', pairs: [reading]})))
                .toMatchObject({status: 'complete', results: [{effectiveValue: 'unavailable'}]});
        }));

        /**
         * Use origin to corrupt either the second child's local frame or its actual associated Event frame.
         * The first root's narrow scope remains admitted, while selecting the corrupt root or both roots must return
         * unavailable before invoking its marked consumer. Remove the explicit bad policy afterward; malformed rows
         * outside the actual candidate/relationship graph are not allowed to poison an unrelated healthy scope.
         */
        it.each(['local', 'event'] as const)('isolates unrelated malformed %s input but fails when that source is in candidate scope', withIntegrationDatabaseFixture(async origin => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const firstEvent = await resource('event', owner.id);
            const secondEvent = await resource('event', owner.id);
            const first = await resource('packing', owner.id, firstEvent.resourceId);
            const second = await resource('packing', owner.id, secondEvent.resourceId);
            await audience(first, 'everyone', 'allow');

            // Corrupt exactly the selected origin of the second graph while leaving the first candidate's actual sources healthy.
            const invalidRef = origin === 'local' ? second : secondEvent;
            const invalid = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...invalidRef, audience: 'everyone',
                policyData: {...policyData(invalidRef.resourceType), layout: 'incompatible-frame'}});
            const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
            const selection = {resourceType: 'packing' as const, recipient, context: 'ordinary' as const, requiredPairs: [reading]};
            try {
                expect(await expectEquivalent([first], recipient)).toEqual([first.resourceId]);
                let callbackRan = false;
                const failed = await withPermissionQuery(selection,
                    scope => scope.where('authorizedRoot.id = :id', {id: second.resourceId}),

                    /**
                     * Mark entry into the selected malformed-source consumer, then return its real count promise if invoked.
                     * The enclosing case expects unavailable and callbackRan=false, proving complete-source refusal precedes result
                     * consumption. This callback does not itself fabricate the failure or remove the corrupt stored policy.
                     */
                    async query => {
                        callbackRan = true;
                        return query.getCount();
                    });

                // Require evidence refusal before consumer entry, then widen the candidate set to show that the same corrupt graph remains relevant.
                expect(failed).toEqual({status: 'failed', reason: 'unavailable'});
                expect(callbackRan).toBe(false);
                expect(await withPermissionQuery(selection, scope => scope.where('authorizedRoot.id IN (:...ids)',
                    {ids: [first.resourceId, second.resourceId]}), query => query.getCount())).toEqual({status: 'failed', reason: 'unavailable'});
            } finally {
                await AppDataSource.getRepository(PermissionAudiencePolicy).remove(invalid);
            }
        }));

        /**
         * Populate eight roots with everyone/Profile/guest/full-account, conflicting Group and named Allow/Deny evidence.
         * For each of the four explicit recipient branches, compare batch and SQL against the literal fixture-derived grant
         * indices; detailed point reads cover the supplied representative five indices. Require all eight roots for the real
         * owner as a separate cardinality. Actor shapes are supplied native inputs, without browser or Session admission.
         */
        it('matches direct/batch/SQL for anonymous, guest/full-account audiences, group conflicts, named and protected owner', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();

            // Persist eight distinct source combinations before assigning each actor's literal independent expected grant indices.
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

        /**
         * Link five Packing roots to one Event and accept Read while the viewer is initially unregistered.
         * Add actual registration, local participant/Group Denies and a later named Event Deny/local Allow to challenge
         * specificity and inherited-winner qualification. Test the connection-management Use floor separately from Share
         * and from conjunction with Read, retaining exact grant sets and cardinalities rather than a generic Deny rule.
         */
        it('inherits only the Event winner, applies actual registration and local equivalents, and keeps mandatory floors narrow', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const event = await resource('event', owner.id);

            // Acceptance alone does not qualify a broad Event winner; actual registration and local source specificity are tested next.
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

            // Keep the positive connection Use floor separate from Share and from conjunction with the independently resolved Read pair.
            const connection: PermissionPair = {capability: 'connections.manage', responsibility: 'use'};
            await audience(event, 'profile', 'allow', connection);
            await personal(roots[0]!, viewer.id, 'deny', connection);
            expect(await expectEquivalent(roots, recipient, [connection])).toHaveLength(5);
            expect(await expectEquivalent(roots, recipient, [{...connection, responsibility: 'share'}])).toEqual([]);
            expect(await expectEquivalent(roots, recipient, [reading, connection])).toEqual([roots[2]!.resourceId]);
        }));

        /**
         * Compare a registrant, outsider and named Profile on an Activity plan accepting the Event's broad Profile Read.
         * Show that named description Read cannot qualify the different resource Read pair, then add the exact named
         * Read and require the literal three-way result across detailed, batch, SQL and fresh compiled checks. Remove
         * actual registration and require its live revocation while the separate named recipient remains admitted.
         */
        it('limits linked Activity Read from a Profile audience to registrants or the same named Event permission', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const registrant = await persistIntegrationProfile();
            const outsider = await persistIntegrationProfile();
            const named = await persistIntegrationProfile();
            const event = await resource('event', owner.id);
            const plan = await resource('activity', owner.id, event.resourceId);

            // The three stored Profiles share the same broad Event policy while registration and exact named permission differ.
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

        /**
         * Give the Event and linked Packing root distinct persisted owners, then submit the unregistered Event owner.
         * Accepted Event Read initially grants the child, a local named Deny revokes it, and a Packing-only ordering pair
         * remains absent. Compare the actual point/batch/SQL paths without treating Event ownership as protected child
         * ownership or inventing an acceptance for an Event-inapplicable capability.
         */
        it('does not turn unregistered Event ownership into protected child ownership or child-only authority', withIntegrationDatabaseFixture(async () => {
            const childOwner = await persistIntegrationProfile();
            const eventOwner = await persistIntegrationProfile();
            const event = await resource('event', eventOwner.id);
            const child = await resource('packing', childOwner.id, event.resourceId);

            // Submitting the Event's real owner does not make that Profile the linked child's protected owner.
            const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: eventOwner.id};
            await AppDataSource.getRepository(PermissionAcceptance).save({...child, ...reading});
            expect(await expectEquivalent([child], recipient)).toEqual([child.resourceId]);
            await personal(child, eventOwner.id, 'deny');
            expect(await expectEquivalent([child], recipient)).toEqual([]);
            expect(await expectEquivalent([child], recipient, [{capability: 'packing.items.order', responsibility: 'use'}])).toEqual([]);
        }));

        /**
         * Use three linked roots accepting Read and a real Event Group membership without registration.
         * Add competing Event Groups and local participant/Group/named cells, requiring the exact changing root sets.
         * Same-origin Group Deny defeats Allow, while an explicitly equivalent local Allow can override an inherited
         * winner; the final Share request remains absent rather than inheriting an unrelated Use appointment.
         */
        it('keeps unregistered Event group qualification and local/inherited equal-position conflicts per responsibility', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const event = await resource('event', owner.id);
            const roots = await Promise.all(Array.from({length: 3}, () => resource('packing', owner.id, event.resourceId)));
            const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
            await AppDataSource.getRepository(PermissionAcceptance).save(roots.map(ref => ({...ref, ...reading})));

            // A matching Event Group qualifies inheritance without registration; local sources then test explicit equivalent positions.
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

        /**
         * Insert stored optional acceptances for both connection Read/Use and Manage/Use on one linked Packing root.
         * For each pair, combine a named Event Deny with a local everyone Allow and require the literal admitted root.
         * This finite corruption-tolerance probe checks that negative mandatory inputs do not flow through optional
         * inheritance; it does not turn the malformed optional row into a new grant or test other responsibilities.
         */
        it('never imports a negative mandatory connection input even when a stored optional row names that pair', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const event = await resource('event', owner.id);
            const child = await resource('packing', owner.id, event.resourceId);
            const connections: PermissionPair[] = ['connections.read', 'connections.manage'].map(capability =>
                ({capability: capability as PermissionCapabilityId, responsibility: 'use'}));

            // Probe both mandatory connection Use pairs with stored optional rows and upstream Deny; only the local positive result may survive.
            for (const connection of connections) {
                await AppDataSource.getRepository(PermissionAcceptance).save({...child, ...connection});
                await personal(event, viewer.id, 'deny', connection);
                await audience(child, 'everyone', 'allow', connection);
            }
            expect(await expectEquivalent([child], {accountKind: 'fullAccount', profileId: viewer.id}, connections)).toEqual([child.resourceId]);
        }));

        /**
         * Build four Surveys with only one root allowed for both required resource and description Read/Use.
         * Filter the real authorized relation by the fixed private description and fixture IDs, then count, page and group.
         * Require the exact singleton ID, representative and total so missing information permission cannot affect those
         * result operations. This consumer explicitly requests the information pair before using the description field.
         */
        it('applies authorization before description matching, counts, representative grouping and pagination', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();

            // Only one Survey receives both required information and root permissions before the result callback searches and aggregates.
            const roots = await Promise.all(Array.from({length: 4}, () => resource('survey', owner.id)));
            await audience(roots[1]!, 'everyone', 'allow');
            await audience(roots[2]!, 'everyone', 'allow');
            await audience(roots[2]!, 'everyone', 'allow', description);
            const result = await withPermissionQuery({resourceType: 'survey', recipient: {accountKind: 'fullAccount', profileId: viewer.id},
                context: 'ordinary', requiredPairs: [reading, description]}, () => {},

                /**
                 * Filter the real relation requiring both resource Read/Use and description Read/Use to the four fixture IDs.
                 * Apply the actual description predicate, then obtain count, a one-row ID page and grouped representative/total
                 * on that admitted relation. Return all three real results; the explicit single-root expectation distinguishes
                 * authorization before result operations from filtering an already paginated unauthorized collection.
                 */
                async query => {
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

        /**
         * Make the first recipient an actual Event registrant and the second the linked Packing root's actual owner.
         * Compose both selections while the consumer broadens WHERE/OR and observe their positive one-root result.
         * Delete registration and require the composed selection to become empty in both recipient orders, while the
         * second recipient still independently sees the root. These asymmetric controls exclude collapsing either private
         * Profile binding into the other and require fresh source inspection after revocation.
         */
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

            const secondRecipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: second.id};

            /** Count the same root for the supplied recipient order, retaining the hostile consumer's replaced WHERE/OR. */
            function composedCount(recipients: readonly PermissionRecipient[]) {
                return withPermissionQuery(recipients.map(recipient => ({...selection, recipient})),
                    scope => scope.where('authorizedRoot.id = :fixtureId', {fixtureId: child.resourceId}),
                    query => query.where('1 = 0').orWhere('1 = 1').getCount());
            }

            // Establish the positive conjunction before making only the first recipient lose its registration grant.
            expect(await composedCount([selection.recipient, secondRecipient])).toEqual({status: 'complete', value: 1});

            // Distinct single-recipient controls and both composition orders expose either direction of binding collapse.
            await AppDataSource.getRepository(EventRegistration).delete({event: {id: event.resourceId}, profile: {id: first.id}});
            expect(await selected([child], selection.recipient)).toEqual([]);
            expect(await selected([child], secondRecipient)).toEqual([child.resourceId]);
            expect(await composedCount([selection.recipient, secondRecipient])).toEqual({status: 'complete', value: 0});
            expect(await composedCount([secondRecipient, selection.recipient])).toEqual({status: 'complete', value: 0});
        }));

        /**
         * Inject an Event-inapplicable accepted Packing pair, then an unsupported compiled layout on a linked child.
         * Require distinct incomplete/unavailable results and preserve the actual bad layout instead of repairing it.
         * Add overlapping personal bits belonging to another Profile: the first recipient remains complete alone, while
         * the composed two-recipient selection fails unavailable. Remove only this case's explicit corruption fixtures.
         */
        it('refuses incompatible frames and module-only accepted Event inputs, preserving source data', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const event = await resource('event', owner.id);
            const child = await resource('packing', owner.id, event.resourceId);
            const selection = {resourceType: 'packing' as const, context: 'ordinary' as const, requiredPairs: [reading],
                recipient: {accountKind: 'fullAccount' as const, profileId: owner.id}};

            // Retained Event-inapplicable tuple identity is incomplete before compiled-layout availability is checked separately.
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

        /**
         * Persist the six explicit byte/word fixtures and evaluate the production physical SQL word decoder directly.
         * Compare real database values with literal unsigned expectations, including empty, one-byte, high-bit, full-uint32,
         * later partial-word and omitted-word cases; an absent joined row must decode to zero rather than SQL NULL.
         * These arbitrary bytes test transport expressions independently of semantic Survey permission applicability.
         */
        it('[mysql] decodes unsigned partial, empty and omitted binary words identically in actual database expressions', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const ref = await resource('survey', owner.id);
            const repository = AppDataSource.getRepository(PermissionAudiencePolicy);

            // These finite unsigned numeric expectations are independent of the production decoder and semantic frame applicability.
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

                // Locate each real decoded row by its saved ID and compare its numeric value with the corresponding literal byte/word oracle.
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

        /**
         * Place an inactive guest policy on the selected local root or its actual associated Event according to origin.
         * Require physical non-null constraints to reject null layout/deny writes without changing the original row, then
         * try unsupported layout, overlapping bits and an inapplicable compiled bit. Every corrupt frame must return
         * unavailable before the persisted-owner consumer runs, preserve its bytes and recover after explicit valid restoration.
         */
        it.each(['local', 'event'] as const)('checks every compiled %s word in inactive audiences before protected owner admission', withIntegrationDatabaseFixture(async origin => {
            const owner = await persistIntegrationProfile();
            const event = await resource('event', owner.id);
            const child = await resource('packing', owner.id, event.resourceId);
            const ref = origin === 'local' ? child : event;
            const valid = policyData(ref.resourceType);

            // Choose a real allocated but inapplicable bit so the corruption tests complete vocabulary beyond the requested Read pair.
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

                // Physical non-null rejection must preserve the whole stored row before semantic corruption probes begin.
                for (const field of ['policy_layout', 'policy_deny']) {
                    await expect(AppDataSource.query(`UPDATE permission_audience_policies SET \`${field}\` = ? WHERE id = ?`, [null, policy.id]))
                        .rejects.toBeInstanceOf(QueryFailedError);
                    expect(await repository.findOneByOrFail({id: policy.id})).toEqual(beforeNull);
                }

                // Every inactive corrupt payload must fail before even the persisted owner's result callback can run.
                for (const corrupt of corruptions) {
                    await repository.update(policy.id, {policyData: corrupt});
                    let entered = false;
                    expect(await withPermissionQuery(selection,
                        scope => scope.where('authorizedRoot.id = :id', {id: child.resourceId}),

                        /**
                         * Record whether an owner-protected consumer is entered while an inactive selected policy frame is corrupt.
                         * Set entered only on actual invocation and return getCount unchanged; the outer assertions require no entry
                         * and unavailable for every corruption, then verify the actual stored payload was not rewritten.
                         */
                        query => {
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

        /**
         * Keep a healthy canonical root while another root stores a policy with uppercase physical resource_type.
         * Require detailed and relational incomplete results even for its persisted owner, preserving the retained source
         * until explicit removal. Separately require the compiler to reject a trailing-space capability spelling; compiled
         * readers are not claimed to revalidate unseen canonical JSON on every request.
         */
        it('rejects case-variant physical resource types instead of turning retained decisions into absent sources', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();

            // Keep a healthy source beside the case-variant source so retained invalid identity cannot be mistaken for absence.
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

        /**
         * Request every currently applicable Activity capability/responsibility as one complete conjunction.
         * Verify actual owner admission, then a real nonowner with all Allows; deny and restore the final requested pair
         * to expose an omitted tail, and add a final-pair Group Deny. Observe actual driver SELECT/WITH statements and
         * retain the existing at-most-four bound and 120 second budget, without asserting an unbounded catalogue size.
         */
        it('supports the complete current catalogue and all responsibilities without a SQL column ceiling', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const root = await resource('activity', owner.id);

            // Request the complete applicable Activity catalogue across all responsibilities, retaining the final pair as a tail witness.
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

        /**
         * Create nine Packing roots with complete audience Allows and three real Groups whose final-pair conflict denies one root.
         * Compare single, mixed and complete masks through batch and real SQL, retaining explicit expected cardinalities
         * and offset-three/limit-five pages. Inspect generated SQL for excluded canonical/retired owners and relative
         * full-mask growth below twice the single-mask size; an outsider still sees all nine without the Group Deny.
         */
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

            // Compare narrow, mixed and complete masks on the same persisted collection and final-pair Group conflict.
            const masks = [[reading], [reading, description, pairs.at(-2)!, last], pairs];
            const sizes: number[] = [];
            for (const mask of masks) {
                const batch = await evaluatePermissionBatch({recipient, requests: roots.map(ref => ({resource: ref, context: 'ordinary', pairs: mask}))});
                expect(batch.status).toBe('complete');
                if (batch.status !== 'complete') throw new Error('Expected coherent dense batch facts');
                const expected = batch.entries.filter(entry => entry.results.every(result => result.effectiveValue === 'allow'))
                    .map(entry => entry.resource.resourceId).sort();

                // The literal nine-or-eight cardinality supplements cross-path parity before deriving the exact sorted page.
                expect(expected).toHaveLength(mask === masks[0] ? roots.length : roots.length - 1);
                expect(await withPermissionQuery({resourceType: 'packing', context: 'ordinary', recipient, requiredPairs: mask},
                    scope => scope.where('authorizedRoot.id IN (:...ids)', {ids: roots.map(ref => ref.resourceId)}),

                    /**
                     * Observe generated authorization SQL length for the current requested mask, then query its actual count/page.
                     * Require absence of canonical JSON and retired scalar-decision tables before ordering the admitted IDs with
                     * offset three and limit five. Return real row values for comparison with the complete batch-derived set;
                     * the enclosing case separately checks literal expected cardinalities and relative full-mask SQL growth.
                     */
                    async query => {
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

        /**
         * Compose resource Read and description Read selections for the same viewer on one Packing candidate.
         * Require zero while description is denied, then one after its committed Allow edit, with exactly three actual
         * SELECT/WITH statements for each fresh facade call. This checks per-call same-Profile integrity reuse across
         * masks without reusing a stale relation or conflating the two selected pair constraints.
         */
        it('shares same-recipient source inspection across masks while enforcing each selection freshly', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const root = await resource('packing', owner.id);
            const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
            await audience(root, 'everyone', 'allow');
            await audience(root, 'everyone', 'deny', description);

            // Two masks for one recipient share complete-source scope while each selected permission remains a required conjunction.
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

        /**
         * Prepare independent ordinary/description relations for one actual root and nonowner on a held snapshot.
         * Require one candidate capture and two shared integrity reads while preserving distinct output masks and
         * private candidate bindings against later input mutation and replacement filters. A later invocation must
         * observe a committed description grant, and inactive corrupt source evidence must prevent every callback.
         */
        it('shares complete source inspection across independent variants without sharing masks or later snapshots', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const root = await resource('packing', owner.id);
            const outside = await resource('packing', owner.id);
            await audience(root, 'everyone', 'allow');
            await audience(root, 'everyone', 'deny', description);
            const recipient = {accountKind: 'fullAccount' as const, profileId: viewer.id};
            const selections = [[reading], [reading, description]].map(requiredPairs => ({resourceType: 'packing' as const,
                context: 'ordinary' as const, recipient, requiredPairs}));
            let captures = 0;
            const bindings = {id: root.resourceId};
            const statements = vi.spyOn(AppDataSource.logger, 'logQuery');
            try {
                const result = await withPermissionReadSnapshot(

                /**
                 * Invoke the real variant entry on this held manager, then mutate every original selection source.
                 * Its independent result queries must retain the captured nonowner, nonempty masks and root scope.
                 */
                async function inspectCapturedVariants(manager) {
                    const pending = withPermissionQueryVariantsOnManager(manager, selections,

                        /** Capture the actual root once; later caller changes must not retarget either private relation. */
                        query => { captures++; query.where('authorizedRoot.id = :id', bindings); },

                        /** Replace outer filters and reuse a caller parameter while each independent authorization join remains intact. */
                        async queries => {
                            const ids = await queries[0]!.select('authorizedRoot.id', 'id').where('1 = 1')
                                .orWhere('authorizedRoot.id = :id', {id: outside.resourceId}).getRawMany<TestIdentifierRow>();
                            const descriptions = await queries[1]!.getCount();
                            return {ids: ids.map(row => row.id), descriptions};
                        });

                    // Capture finishes synchronously: neither protected ownership nor an empty second mask may be borrowed afterward.
                    recipient.profileId = owner.id;
                    selections[1]!.requiredPairs = [];
                    bindings.id = outside.resourceId;
                    return pending;
                });
                expect(result).toEqual({status: 'complete', value: {ids: [root.resourceId], descriptions: 0}});
                expect(captures).toBe(1);
                expect(statements.mock.calls.filter(([sql]) => /^\s*(SELECT|WITH)\b/i.test(sql))).toHaveLength(4);
            } finally {
                statements.mockRestore();
            }

            // A different invocation validates fresh committed sources instead of retaining the prior denied description mask.
            recipient.profileId = viewer.id;
            selections[1]!.requiredPairs = [reading, description];
            bindings.id = root.resourceId;
            await audience(root, 'everyone', 'allow', description);
            expect(await withPermissionReadSnapshot(manager => withPermissionQueryVariantsOnManager(manager, selections,
                query => query.where('authorizedRoot.id = :id', bindings), async queries => {
                    const read = await queries[0]!.getCount();
                    const descriptions = await queries[1]!.getCount();
                    return {read, descriptions};
                }))).toEqual({status: 'complete', value: {read: 1, descriptions: 1}});

            // Integrity covers inactive audiences as well as both requested masks, even for an otherwise readable root.
            const repository = AppDataSource.getRepository(PermissionAudiencePolicy);
            const invalid = await repository.save({...root, audience: 'guest',
                policyData: {...policyData('packing'), layout: 'invalid-variant-frame'}});
            try {
                expect(await withPermissionReadSnapshot(manager => withPermissionQueryVariantsOnManager(manager, selections,
                    query => query.where('authorizedRoot.id = :id', bindings), async () => {
                        throw new Error('Corrupt source evidence must not reach variant consumers');
                    }))).toEqual({status: 'failed', reason: 'unavailable'});
            } finally {
                await repository.remove(invalid);
            }
        }));

        /**
         * Put description Read last in the complete Packing mask, deny it locally and supply its named Event Allow.
         * Accept every applicable optional pair and require complete direct/batch/SQL admission, including an actual
         * ONLY_FULL_GROUP_BY count on the held source connection. Remove and restore only that acceptance, then set
         * named Event Deny, requiring exact revocation each time while preserving the existing 30 second budget.
         */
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
                scope => scope.where('authorizedRoot.id = :strictId', {strictId: child.resourceId}),

                /**
                 * Use the facade's held snapshot manager to count the complete accepted mask in strict SQL grouping mode.
                 * Read its actual connection sql_mode, add ONLY_FULL_GROUP_BY, and run the unchanged authorized count.
                 * The existing finally restores and rereads the original mode before returning; a restoration failure can reject
                 * instead of the earlier result/error. No second runner, fabricated SQL result or new cleanup ordering is introduced.
                 */
                async (query, manager) => {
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

            // Remove only the final accepted information pair, restore it, then deny its named Event source to challenge exact tail identity.
            const acceptance = {...child, ...description};
            await AppDataSource.getRepository(PermissionAcceptance).delete(acceptance);
            expect(await expectEquivalent([child], recipient, pairs)).toEqual([]);
            await AppDataSource.getRepository(PermissionAcceptance).save(acceptance);
            expect(await expectEquivalent([child], recipient, pairs)).toEqual([child.resourceId]);

            await personal(event, viewer.id, 'deny', description);
            expect(await expectEquivalent([child], recipient, pairs)).toEqual([]);
        }), 30_000);

        /**
         * Retain empty personal and matching Group policies beside an everyone Allow on one Packing root.
         * Require their valid empty payloads to preserve admission, then uppercase each physical resource type in turn
         * and require detailed/relational incomplete rather than treating the empty row as absent. Restore the types
         * before the final parity check and remove the case's actual personal and Group rows afterward.
         */
        it('validates empty personal headers and matching empty groups without manufacturing explicit decisions', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const child = await resource('packing', owner.id);
            const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
            const selection = {resourceType: 'packing' as const, recipient, context: 'ordinary' as const, requiredPairs: [reading]};
            await audience(child, 'everyone', 'allow');
            const personal = await AppDataSource.getRepository(PermissionPersonalPolicy).save({...child, profile: {id: viewer.id}, policyData: policyData('packing')});
            const group = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), ...child, name: 'Empty direct group', policyData: policyData('packing')});
            await AppDataSource.getRepository(PermissionGroupMember).save({groupId: group.id, profileId: viewer.id});

            // Empty personal and matching Group payloads remain real identity-bearing sources even when they contain no explicit decision.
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

        /**
         * Prepare deterministic child/Event UUIDs and genuine historical UTF8 references. Accented child-policy,
         * Event-policy and headerless-acceptance evidence each refuses conversion without changing source rows
         * or schema. Restore valid historical references, convert once, then prove ordinary canonical runtime
         * parity and native target refusal of every formerly representable accented update.
         */
        it('rejects accent-expanded resource IDs while preserving valid UUID case variants', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const id = `a${randomUUID().slice(1)}`;
            const eventId = `a${randomUUID().slice(1)}`;
            await getRootRepository(AppDataSource.manager, 'event').save({id: eventId, owner: {id: owner.id}, title: 'Exact source Event UUID',
                startDate: '2027-06-01', endDate: '2027-06-03'});
            const root = await getRootRepository(AppDataSource.manager, 'packing').save({id, owner: {id: owner.id},
                title: 'Exact resource UUID', event: {id: eventId}});
            const child = {resourceType: 'packing' as const, resourceId: root.id};
            const event = {resourceType: 'event' as const, resourceId: eventId};
            const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: viewer.id};
            const selection = {resourceType: 'packing' as const, recipient, context: 'ordinary' as const, requiredPairs: [reading]};
            const runner = AppDataSource.createQueryRunner();
            const audiences = AppDataSource.getRepository(PermissionAudiencePolicy);
            const acceptances = AppDataSource.getRepository(PermissionAcceptance);
            const policyIds: number[] = [];
            const changed: string[] = [];
            const acceptance = {...child, resourceId: root.id.toUpperCase(), ...reading};
            const accentedChild = `á${root.id.slice(1)}`;
            const accentedEvent = `á${eventId.slice(1)}`;
            try {
                await runner.connect();
                const before = await snapshotMigrationDatabase(runner);
                try {

                    // These are historical columns only. No target authorization runs before valid conversion.
                    for (const name of ['permission_audience_policies', 'permission_acceptances']) {
                        await runner.query(`ALTER TABLE ${runner.dataSource.driver.escape(name)} MODIFY resource_id varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL`);
                        changed.push(name);
                    }
                    const policy = await audiences.save({...child, resourceId: root.id.toUpperCase(), audience: 'everyone',
                        policyData: policyData('packing', [{...reading, value: 'allow'}])});
                    policyIds.push(policy.id);
                    const eventPolicy = await audiences.save({...event, resourceId: eventId.toUpperCase(), audience: 'everyone',
                        policyData: policyData('event', [{...reading, value: 'allow'}])});
                    policyIds.push(eventPolicy.id);

                    // Keep the declared primary-key tuple separate from tracking values TypeORM adds to its insert candidate.
                    await acceptances.insert({...acceptance});

                    // Child, actual associated Event and headerless source references each retain a complete refusal oracle.
                    await audiences.update(policy.id, {resourceId: accentedChild});
                    await expectPermissionIdentityMigrationRefusal(runner);
                    await audiences.update(policy.id, {resourceId: root.id.toUpperCase()});
                    await audiences.update(eventPolicy.id, {resourceId: accentedEvent});
                    await expectPermissionIdentityMigrationRefusal(runner);
                    await audiences.update(eventPolicy.id, {resourceId: eventId.toUpperCase()});
                    const changedAcceptance = await acceptances.update(acceptance, {resourceId: accentedChild});
                    expect(changedAcceptance.affected).toBe(1);
                    await expectPermissionIdentityMigrationRefusal(runner);
                    await acceptances.update({...acceptance, resourceId: accentedChild}, {resourceId: root.id.toUpperCase()});
                    await migratePermissionIdentityFixture(runner);
                    expect((await audiences.findOneByOrFail({id: policy.id})).resourceId).toBe(root.id);
                    expect((await audiences.findOneByOrFail({id: eventPolicy.id})).resourceId).toBe(eventId);
                    expect(await acceptances.findBy(child)).toMatchObject([{resourceId: root.id, ...reading}]);
                    expect(await expectEquivalent([child], recipient)).toEqual([root.id]);
                    expect(await withPermissionQuery(selection, scope => scope.where('authorizedRoot.id = :uppercaseId',
                        {uppercaseId: root.id.toUpperCase()}), query => query.getCount())).toEqual({status: 'complete', value: 1});

                    // Canonical ASCII storage refuses these invalid writes before they can alter any runtime source.
                    const canonicalBefore = await snapshotMigrationDatabase(runner);
                    for (const update of [
                        () => audiences.update(policy.id, {resourceId: accentedChild}),
                        () => audiences.update(eventPolicy.id, {resourceId: accentedEvent}),
                        () => acceptances.update({...child, ...reading}, {resourceId: accentedChild}),
                    ]) {
                        await expect(update()).rejects.toBeInstanceOf(QueryFailedError);
                        expect(await snapshotMigrationDatabase(runner)).toEqual(canonicalBefore);
                        expect(await expectEquivalent([child], recipient)).toEqual([root.id]);
                    }
                } finally {
                    try {

                        // Observe this fixture's currently representable keys before removal; an earlier failure may
                        // leave historical or canonical storage. Exact kind/ID checks retain unrelated collation aliases.
                        const fixtureResourceIds = new Set([root.id, root.id.toUpperCase(), accentedChild]);
                        const candidates = await acceptances.findBy({resourceType: 'packing', ...reading});
                        const owned = candidates.filter(row => row.resourceType === 'packing' && fixtureResourceIds.has(row.resourceId));
                        await acceptances.remove(owned);
                        if (policyIds.length) await audiences.delete(policyIds);
                    } finally {await restoreResourceFixtureColumns(runner, before, changed);}
                }
            } finally {await runner.release();}
        }), 60_000);

        /**
         * First require a fixed trusted-consumer programming error to propagate from the real relational facade.
         * Then destroy the actual integration datasource and require a subsequent source read to return controlled
         * unavailable. These are distinct failure boundaries; no empty authorized result, mocked connection or public
         * HTTP error translation stands in for the actual native callback/disconnection behavior.
         */
        it('returns controlled unavailable after losing the source connection and preserves callback errors', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const selection = {resourceType: 'packing' as const, recipient: {accountKind: 'fullAccount' as const, profileId: owner.id},
                context: 'ordinary' as const, requiredPairs: [reading]};
            await expect(withPermissionQuery(selection, () => {},

                /**
                 * Throw the fixed Consumer failure from an actually invoked trusted result callback.
                 * The enclosing expectation requires this programming error to propagate rather than become a controlled
                 * unavailable relation; the later datasource-destruction probe separately exercises infrastructure failure.
                 */
                async () => { throw new Error('Consumer failure'); })).rejects.toThrow('Consumer failure');

            // After the independent consumer-error assertion, lose the real datasource and require controlled infrastructure unavailability.
            await AppDataSource.destroy();
            expect(await withPermissionQuery(selection, () => {}, query => query.getCount())).toEqual({status: 'failed', reason: 'unavailable'});
        }));
    });
